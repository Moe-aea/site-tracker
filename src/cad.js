// Draws CAD layouts as map tiles and finds the item under a tap.
import L from 'leaflet'; import Flatbush from 'flatbush'; import { toLL, merc, EARTH } from './geo.js';
const sets = new Map(); // discipline id -> prepared geometry
export function prepare(disc, geo) {
  const { crs, unit } = disc.file, conv = (x, y) => merc(toLL(crs, x * unit, y * unit));
  const items = geo.items.filter(i => !i.gone).map(it => {
    let x0 = 1/0, y0 = 1/0, x1 = -1/0, y1 = -1/0;
    const paths = it.g.map(({ p, c }) => { const o = new Float64Array(p.length); for (let k = 0; k < p.length; k += 2) { const [x, y] = conv(p[k], p[k+1]); o[k] = x; o[k+1] = y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { p: o, c }; });
    return { no: it.no, l: it.l, block: !!it.b, paths, bb: [x0, y0, x1, y1] };
  });
  const texts = geo.texts.map(t => {
    const [x, y] = conv(t.x, t.y), h = t.h * unit / (EARTH * Math.cos(toLL(crs, t.x * unit, t.y * unit).lat * Math.PI / 180)), w = h * Math.max(1, t.s.length);
    return { ...t, x, y, h, bb: [x - w, y - w, x + w, y + w] };
  });
  const idx = a => { if (!a.length) return null; const f = new Flatbush(a.length); a.forEach(i => f.add(...i.bb)); f.finish(); return f; };
  const set = { items, texts, fi: idx(items), ft: idx(texts), byNo: new Map(items.map(i => [i.no, i])) };
  sets.set(disc.id, set); return set;
}
export const drop = id => sets.delete(id);
export const clear = () => sets.clear();
export const shape = (id, no) => sets.get(id)?.byNo.get(no);
export function bounds(ids) { const b = [1/0, 1/0, -1/0, -1/0]; for (const id of ids) { const f = sets.get(id)?.fi; if (f) { b[0] = Math.min(b[0], f.minX); b[1] = Math.min(b[1], f.minY); b[2] = Math.max(b[2], f.maxX); b[3] = Math.max(b[3], f.maxY); } } return b[0] < 1/0 ? b : null; }

export const CadLayer = L.GridLayer.extend({
  createTile(c) {
    const cv = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1), S = 256; cv.width = cv.height = S * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr); g.lineJoin = 'round';
    const k = S * 2 ** c.z, ox = c.x * S, oy = c.y * S, m = 6 / k, q = [c.x * S / k - m, c.y * S / k - m, (c.x + 1) * S / k + m, (c.y + 1) * S / k + m];
    for (const d of this.options.disciplines()) {
      const s = sets.get(d.id); if (!s || !d.showCad) continue;
      g.strokeStyle = g.fillStyle = d.color; g.lineWidth = c.z >= 19 ? 2 : 1.3; g.beginPath();
      if (s.fi) for (const n of s.fi.search(...q)) {
        const it = s.items[n]; if (d.hide?.[it.l]) continue;
        for (const { p } of it.paths) {
          if (p.length === 2) { const x = p[0]*k-ox, y = p[1]*k-oy; g.moveTo(x+3, y); g.arc(x, y, 3, 0, 7); continue; }
          g.moveTo(p[0]*k-ox, p[1]*k-oy); for (let j = 2; j < p.length; j += 2) g.lineTo(p[j]*k-ox, p[j+1]*k-oy);
        }
      }
      if (this.options.halo) { const w = g.lineWidth; g.lineWidth = w + 3.5; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(); g.lineWidth = w; g.strokeStyle = d.color; }
      g.stroke();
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
export function hit(discs, ll, zoom, tol = 14) {
  const [x, y] = merc(ll), r = tol / (256 * 2 ** zoom), edge = [], within = [];
  for (const d of discs) {
    const s = sets.get(d.id); if (!s?.fi || !d.showCad) continue;
    for (const n of s.fi.search(x - r, y - r, x + r, y + r)) {
      const it = s.items[n]; if (d.hide?.[it.l]) continue; let best = 1/0, inn = false;
      for (const { p, c } of it.paths) {
        if (p.length === 2) best = Math.min(best, Math.hypot(p[0]-x, p[1]-y));
        for (let j = 2; j < p.length; j += 2) { const ax = p[j-2], ay = p[j-1], dx = p[j]-ax, dy = p[j+1]-ay, u = Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy || 1))); best = Math.min(best, Math.hypot(ax+u*dx-x, ay+u*dy-y)); }
        if (c && inside(p, x, y)) inn = true;
      }
      const e = { did: d.id, no: it.no, d: best };
      if (inn) within.push({ ...e, area: (it.bb[2]-it.bb[0]) * (it.bb[3]-it.bb[1]) }); else if (best <= r) edge.push(e);
    }
  }
  // Inside a small closed symbol beats a line passing nearby; large enclosing areas come last.
  const small = within.filter(w => w.area < (r * 6) ** 2 || w.d <= r).sort((a, b) => a.area - b.area), big = within.filter(w => !small.includes(w)).sort((a, b) => a.area - b.area);
  const near = [...small, ...edge.sort((a, b) => a.d - b.d)]; return (near.length ? near : big).slice(0, 8);
}
export function nearestText(did, no) { // a suggestion only, never applied without the user
  const s = sets.get(did), it = s?.byNo.get(no); if (!it || !s.texts.length) return null;
  const cx = (it.bb[0]+it.bb[2])/2, cy = (it.bb[1]+it.bb[3])/2; let b = null, bd = 1/0;
  for (const t of s.texts) { const d = Math.hypot(t.x-cx, t.y-cy); if (d < bd) { bd = d; b = t; } }
  return { s: b.s, m: bd * EARTH * Math.cos((2 * Math.atan(Math.exp((.5 - cy) * 2 * Math.PI)) - Math.PI / 2)) };
}
