// Draws CAD layouts as map tiles and finds the item under a tap.
import L from 'leaflet'; import Flatbush from 'flatbush'; import { toLL, merc, EARTH } from './geo.js';
const sets = new Map(); // discipline id -> prepared geometry
export function prepare(disc, geo, note = () => false) {
  const { crs, unit } = disc.file, conv = (x, y) => merc(toLL(crs, x * unit, y * unit));
  const items = geo.items.filter(i => !i.gone).map(it => {
    let x0 = 1/0, y0 = 1/0, x1 = -1/0, y1 = -1/0;
    const paths = it.g.map(({ p, c, f }) => { const o = new Float64Array(p.length); for (let k = 0; k < p.length; k += 2) { const [x, y] = conv(p[k], p[k+1]); o[k] = x; o[k+1] = y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { p: o, c, f }; });
    return { no: it.no, l: it.l, note: note(it), paths, bb: [x0, y0, x1, y1] };
  }).filter(i => i.bb.every(Number.isFinite));
  const texts = geo.texts.map(t => {
    const [x, y] = conv(t.x, t.y), h = t.h * unit / (EARTH * Math.cos(toLL(crs, t.x * unit, t.y * unit).lat * Math.PI / 180)), w = h * Math.max(1, t.s.length);
    return { ...t, x, y, h, bb: [x - w, y - w, x + w, y + w] };
  }).filter(i => i.bb.every(Number.isFinite));
  const lines = (geo.notes || []).map(({ p, l }) => { const o = new Float64Array(p.length); let b = [1/0, 1/0, -1/0, -1/0]; for (let k = 0; k < p.length; k += 2) { const [x, y] = conv(p[k], p[k+1]); o[k] = x; o[k+1] = y; b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; } return { p: o, l, bb: b }; }).filter(i => i.bb.every(Number.isFinite));
  const idx = a => { if (!a.length) return null; const f = new Flatbush(a.length); a.forEach(i => f.add(...i.bb)); f.finish(); return f; };
  // The main body of the drawing, ignoring a few stray objects far away.
  const real = items.filter(i => !i.note), use = real.length ? real : items, at = (k, f) => { const v = use.map(i => i.bb[k]).sort((a, b) => a - b); return v[Math.round((v.length - 1) * f)]; }, t = use.length > 100 ? .01 : 0;
  const core = use.length ? [at(0, t), at(1, t), at(2, 1 - t), at(3, 1 - t)] : null;
  const set = { core, lines, fl: idx(lines), items, texts, fi: idx(items), ft: idx(texts), byNo: new Map(items.map(i => [i.no, i])) };
  sets.set(disc.id, set); return set;
}
export const drop = id => sets.delete(id);
export const clear = () => sets.clear();
export const shape = (id, no) => sets.get(id)?.byNo.get(no);
export function bounds(ids) { const b = [1/0, 1/0, -1/0, -1/0]; for (const id of ids) { const f = sets.get(id)?.core; if (f) { b[0] = Math.min(b[0], f[0]); b[1] = Math.min(b[1], f[1]); b[2] = Math.max(b[2], f[2]); b[3] = Math.max(b[3], f[3]); } } return b[0] < 1/0 ? b : null; }

export const CadLayer = L.GridLayer.extend({
  createTile(c) {
    const cv = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1), S = 256; cv.width = cv.height = S * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr); g.lineJoin = 'round';
    const k = S * 2 ** c.z, ox = c.x * S, oy = c.y * S, m = 6 / k, q = [c.x * S / k - m, c.y * S / k - m, (c.x + 1) * S / k + m, (c.y + 1) * S / k + m];
    for (const d of this.options.disciplines()) {
      const s = sets.get(d.id); if (!s || !d.showCad) continue;
      g.strokeStyle = g.fillStyle = d.color; g.lineWidth = c.z >= 19 ? 2 : 1.3; const solid = [];
      if (s.fl && c.z >= 19) { g.save(); g.lineWidth = 1; g.globalAlpha = .6; if (this.options.halo) g.strokeStyle = '#fff'; g.beginPath(); for (const n of s.fl.search(...q)) { const { p, l } = s.lines[n]; if (d.hide?.[l]) continue; g.moveTo(p[0]*k-ox, p[1]*k-oy); for (let j = 2; j < p.length; j += 2) g.lineTo(p[j]*k-ox, p[j+1]*k-oy); } g.stroke(); g.restore(); }
      if (s.fi) {
        const show = [], halo = this.options.halo, w = g.lineWidth;
        for (const n of s.fi.search(...q)) {
          const it = s.items[n]; if (d.hide?.[it.l]) continue; const size = Math.max(it.bb[2] - it.bb[0], it.bb[3] - it.bb[1]) * k;
          if (size < 2 && it.paths[0].p.length > 2) { g.fillRect(it.bb[0]*k-ox-.8, it.bb[1]*k-oy-.8, 1.6, 1.6); continue; } // too small to see its shape
          show.push(it); for (const { p, f } of it.paths) if (f) solid.push([p, it.bb]);
        }
        // Short batches: one path holding thousands of lines is very slow to draw.
        const pass = () => { for (let i = 0; i < show.length; i += 60) { g.beginPath(); for (const it of show.slice(i, i + 60)) for (const { p } of it.paths) {
          if (p.length === 2) { const x = p[0]*k-ox, y = p[1]*k-oy; g.moveTo(x+3, y); g.arc(x, y, 3, 0, 7); continue; }
          g.moveTo(p[0]*k-ox, p[1]*k-oy); for (let j = 2; j < p.length; j += 2) g.lineTo(p[j]*k-ox, p[j+1]*k-oy);
        } g.stroke(); } };
        if (halo) { g.lineWidth = w + 3; g.strokeStyle = 'rgba(255,255,255,.9)'; pass(); g.lineWidth = w; g.strokeStyle = d.color; }
        pass();
      }
      for (const [p, bb] of solid) { g.globalAlpha = (bb[2] - bb[0]) * EARTH < 8 ? .8 : .12; g.beginPath(); g.moveTo(p[0]*k-ox, p[1]*k-oy); for (let j = 2; j < p.length; j += 2) g.lineTo(p[j]*k-ox, p[j+1]*k-oy); g.fill(); } g.globalAlpha = 1;
      if (s.ft) for (const n of s.ft.search(...q)) {
        const t = s.texts[n], px = t.h * k; if (px < 7 || d.hide?.[t.l]) continue;
        g.save(); g.translate(t.x*k-ox, t.y*k-oy); g.rotate(-t.r); g.font = `${px * 1.25}px system-ui, sans-serif`; g.textAlign = ['left', 'center', 'right'][t.a]; g.textBaseline = { t: 'top', m: 'middle', b: 'alphabetic' }[t.v];
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.strokeText(t.s, 0, 0); g.fillText(t.s, 0, 0); g.restore();
      }
    }
    return cv;
  }
});
const inside = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i+1] > y) !== (p[j+1] > y) && x < (p[j]-p[i]) * (y-p[i+1]) / (p[j+1]-p[i+1]) + p[i]) r = !r; return r; };
// Everything under a finger, best first. Distances are in screen pixels. A structure (small closed shape or symbol) is preferred
// to the pipes that end at it; a pipe comes first only when it is clearly nearer. Large areas come last.
export function hit(discs, ll, zoom, tol = 16) {
  const [x, y] = merc(ll), px = 1 / (256 * 2 ** zoom), r = tol * px, near = [], big = [];
  for (const d of discs) {
    const s = sets.get(d.id); if (!s?.fi || !d.showCad) continue;
    for (const n of s.fi.search(x - r, y - r, x + r, y + r)) {
      const it = s.items[n]; if (it.note || d.hide?.[it.l]) continue; let best = 1/0, inn = false, shut = false;
      for (const { p, c } of it.paths) {
        if (p.length === 2) { best = Math.min(best, Math.hypot(p[0]-x, p[1]-y)); shut = true; }
        for (let j = 2; j < p.length; j += 2) { const ax = p[j-2], ay = p[j-1], dx = p[j]-ax, dy = p[j+1]-ay, u = Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy || 1))); best = Math.min(best, Math.hypot(ax+u*dx-x, ay+u*dy-y)); }
        if (c) { shut = true; if (inside(p, x, y)) inn = true; }
      }
      if (!inn && best > r) continue;
      const w = it.bb[2]-it.bb[0], g = it.bb[3]-it.bb[1], st = shut && Math.max(w, g) * EARTH < 15, e = { did: d.id, no: it.no, st, d: (inn && st ? 0 : best) / px, mid: Math.hypot((it.bb[0]+it.bb[2])/2-x, (it.bb[1]+it.bb[3])/2-y) / px };
      if (inn && !st && best > r) big.push({ ...e, area: w * g }); else near.push({ ...e, s: e.d + (st ? 0 : 9) });
    }
  }
  return near.length ? near.sort((a, b) => a.s - b.s || a.mid - b.mid).slice(0, 12) : big.sort((a, b) => a.area - b.area).slice(0, 8);
}
// The one item clearly meant by the tap, or null when two are about equally close.
export function pick(hits, named) {
  const a = hits[0]; if (!a || hits.length === 1) return a || null; const n = named(a);
  if (a.st && !n) { const b = hits.find(h => h.st && named(h)); if (b && b.s - a.s < 6) return pick([b, ...hits.filter(h => h !== b)], named); }
  const rival = hits.slice(1).find(h => h.st === a.st && (!n || named(h) || !a.st)); if (!rival) return a;
  return (a.st && a.d === 0 ? (rival.d > 0 || rival.mid - a.mid > 4) : rival.s - a.s >= 4) ? a : null;
}
// Drawing labels lettered along a line, beside its longest part (for example a size or length). Shown as text only.
export function lineTexts(did, no) {
  const s = sets.get(did), p = s?.byNo.get(no)?.paths[0].p; if (!p || p.length < 4 || !s.ft) return [];
  let best = 0, bl = 0; for (let k = 2; k < p.length; k += 2) { const d = Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]); if (d > bl) { bl = d; best = k; } } if (!bl) return [];
  const ax = p[best-2], ay = p[best-1], dx = (p[best]-ax)/bl, dy = (p[best+1]-ay)/bl, mx = ax+dx*bl/2, my = ay+dy*bl/2, a = Math.atan2(-dy, dx), r = Math.max(bl/2, 4/EARTH), out = [];
  for (const n of s.ft.search(mx-r, my-r, mx+r, my+r)) { const t = s.texts[n], off = Math.abs((t.x-ax)*dy-(t.y-ay)*dx), along = Math.abs((t.x-mx)*dx+(t.y-my)*dy); if (off < t.h*2.2 && along < Math.max(bl/2, t.h*3) && Math.abs(Math.sin(t.r-a)) < .06) out.push([along, t.s]); }
  return [...new Set(out.sort((x, y) => x[0]-y[0]).map(x => x[1]))].slice(0, 3);
}
export function nearestText(did, no) { // a suggestion only, never applied without the user
  const s = sets.get(did), it = s?.byNo.get(no); if (!it || !s.texts.length) return null;
  const cx = (it.bb[0]+it.bb[2])/2, cy = (it.bb[1]+it.bb[3])/2; let b = null, bd = 1/0;
  for (const t of s.texts) { const d = Math.hypot(t.x-cx, t.y-cy); if (d < bd) { bd = d; b = t; } }
  return { s: b.s, m: bd * EARTH * Math.cos((2 * Math.atan(Math.exp((.5 - cy) * 2 * Math.PI)) - Math.PI / 2)) };
}
