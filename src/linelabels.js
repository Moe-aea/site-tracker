// Reads what is lettered along a pipe (line name, size and material, length, trench) and ties it to the right line.
// A written length that equals the drawn length proves which line a label belongs to; the other texts stacked with it follow.
import Flatbush from 'flatbush';
const LEN = /^(?:L\s*=\s*)?(\d+(?:\.\d+)?)\s*m$/i, NAME = /^(?:LINE\s+)+(\S.*)$/i, TRENCH = /TRENCH/i, SIZE = /\d\s*Ø|Ø\s*\d|\bDIA\b|FORCE MAIN|\b(HDPE|U?PVC|GRP|VC|RCP|RCJP|DI)\b/i;
const kind = s => s.length > 70 ? '' : LEN.test(s) ? 'len' : NAME.test(s) && /\d/.test(s) ? 'ln' : TRENCH.test(s) ? 'tr' : SIZE.test(s) && /\d/.test(s) ? 'sz' : '';
const tidy = s => s.replace(/\s*\/\s*/g, '/').replace(/\/$/, '').trim();
export function labelLines(items, texts, metre) { // metre: drawing units in one metre
  const T = texts.map(t => ({ ...t, k: kind(t.s) })).filter(t => t.k && Number.isFinite(t.x + t.y)), lines = items.filter(i => !i.b && !i.n && !i.g[0].c && i.g[0].p.length >= 4), seg = []; if (!T.length || !lines.length) return;
  for (const i of lines) { const p = i.g[0].p, parts = []; let L = 0; for (let k = 2; k < p.length; k += 2) { const q = Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]); L += q; if (q) parts.push([p[k-2], p[k-1], (p[k]-p[k-2])/q, (p[k+1]-p[k-1])/q, q]); } for (const s of parts) seg.push({ i, s, L }); }
  if (!seg.length) return; const F = new Flatbush(seg.length); for (const { s: [x, y, a, b, q] } of seg) F.add(Math.min(x, x+a*q), Math.min(y, y+b*q), Math.max(x, x+a*q), Math.max(y, y+b*q)); F.finish();
  // Lines running beside a text in the same direction, nearest first. o: distance off the line, out: distance past its end.
  const beside = (t, R) => { const m = new Map(), r = R * t.h; for (const n of F.search(t.x-r, t.y-r, t.x+r, t.y+r)) { const { i, L, s: [x, y, a, b, q] } = seg[n], u = (t.x-x)*a + (t.y-y)*b, o = Math.abs((t.x-x)*b - (t.y-y)*a), out = Math.max(0, -u, u-q), e = { i, L, o, out, d: o + out }; if (e.d > r || Math.abs(Math.sin(t.r)*a - Math.cos(t.r)*b) > .1) continue; if (!m.has(i) || m.get(i).d > e.d) m.set(i, e); } return [...m.values()].sort((p, q) => p.d - q.d); };
  const got = new Map(), fits = [], lens = T.filter(t => t.k === 'len');
  for (const t of lens) { t.v = +LEN.exec(t.s)[1]; for (const c of beside(t, 8)) if (Math.abs(c.L / metre - t.v) < .015) fits.push([c.d / t.h, t, c.i]); }
  for (const [, t, i] of fits.sort((a, b) => a[0] - b[0])) if (!t.to && !got.has(i)) { t.to = i; got.set(i, t); i.len = t.s; i.lv = 1; }
  const clear = (t, skip) => { const c = beside(t, 4.5).filter(c => c.out < t.h && !skip(c)); return c[0] && (!c[1] || c[1].d - c[0].d > .8 * t.h) ? c[0] : null; };
  for (const t of lens) if (!t.to) { const c = clear(t, c => got.has(c.i) || c.L / metre < t.v * .5); if (c) { t.to = c.i; got.set(c.i, t); c.i.len = t.s; } }
  const LF = lens.length ? new Flatbush(lens.length) : null; if (LF) { for (const t of lens) LF.add(t.x, t.y, t.x, t.y); LF.finish(); }
  for (const t of T) if (t.k !== 'len') {
    let best = null, bd = 1/0; const r = 7 * t.h; if (LF) for (const n of LF.search(t.x-r, t.y-r, t.x+r, t.y+r)) { const q = lens[n], dx = q.x-t.x, dy = q.y-t.y, al = Math.abs(dx*Math.cos(t.r)+dy*Math.sin(t.r)), of = Math.abs(dx*Math.sin(t.r)-dy*Math.cos(t.r)); if (al < 2 * t.h && Math.abs(Math.sin(q.r-t.r)) < .03 && of < bd) { bd = of; best = q; } }
    const i = best ? best.to : clear(t, () => false)?.i, v = t.k === 'ln' ? tidy(NAME.exec(t.s)[1]) : t.s.trim(); if (i && !i[t.k]) i[t.k] = v; }
}
