// Carries item IDs from the current file to its replacement. Conservative: an uncertain item is reported, never guessed.
import { toLL, dist } from './geo.js';
const plen = it => { let L = 0; for (const { p } of it.g) for (let k = 2; k < p.length; k += 2) L += Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]); return L; };
export function matchItems(oldItems, oldFile, newItems, newFile) {
  const prep = (items, f) => items.map(it => {
    const p = it.g[0].p, ll = (x, y) => toLL(f.crs, x * f.unit, y * f.unit);
    return { it, ll: ll(...it.a), s: ll(p[0], p[1]), e: ll(p[p.length-2], p[p.length-1]), len: plen(it) * f.unit, key: it.t + '|' + (it.b || '') + '|' + it.l };
  });
  const O = prep(oldItems, oldFile), N = prep(newItems, newFile), pair = new Map(), used = new Set();
  const link = (n, o, how) => { pair.set(n, { o, how, moved: dist(n.ll, o.ll) }); used.add(o); };
  const clash = (n, o) => n.it.n && o.it.n && n.it.n !== o.it.n;
  const index = (list, f, free) => { const m = new Map(); for (const v of list) { if (!free(v)) continue; const k = f(v); if (k == null) continue; m.has(k) ? m.get(k).push(v) : m.set(k, [v]); } return m; };
  const freeN = n => !pair.has(n), freeO = o => !used.has(o);
  // 1. Same CAD name, unique in both files (within the layer, then anywhere).
  for (const f of [v => v.it.n ? v.it.n + '|' + v.it.l : null, v => v.it.n || null]) {
    const a = index(O, f, freeO), b = index(N, f, freeN);
    for (const [k, n] of b) if (n.length === 1 && a.get(k)?.length === 1) link(n[0], a.get(k)[0], 'name');
  }
  // 2. Same type, layer, place and size.
  const C = 1e-6, cell = v => [Math.round(v.ll.lat / C), Math.round(v.ll.lng / C)];
  const g = index(O, o => { const c = cell(o); return o.key + '|' + c[0] + '|' + c[1]; }, freeO);
  for (const n of N) {
    if (!freeN(n)) continue; const c = cell(n), cand = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of g.get(n.key + '|' + (c[0]+i) + '|' + (c[1]+j)) || [])
      if (freeO(o) && dist(n.ll, o.ll) < .05 && Math.abs(n.len - o.len) <= .05 + .001 * o.len && (!clash(n, o) || (n.it.h && n.it.h === o.it.h))) cand.push(o);
    if (cand.length) link(n, cand.find(o => o.it.h === n.it.h) || cand[0], clash(n, cand.find(o => o.it.h === n.it.h) || cand[0]) ? 'renamed' : 'geometry');
  }
  // 3. Same CAD handle, type and layer, and either close by or sharing an end point.
  const h = index(O, o => o.it.h ? o.key + '|' + o.it.h : null, freeO);
  for (const n of N) {
    if (!freeN(n) || !n.it.h) continue; const o = (h.get(n.key + '|' + n.it.h) || []).find(freeO);
    if (!o || clash(n, o)) continue;
    if (dist(n.ll, o.ll) <= 1 || (n.it.g[0].p.length > 2 && Math.min(dist(n.s, o.s), dist(n.e, o.e)) < .05)) link(n, o, 'handle');
  }
  return { pairs: N.map(n => { const p = pair.get(n); return p ? { neu: n.it, old: p.o.it, how: p.how, moved: p.moved } : { neu: n.it }; }), gone: O.filter(freeO).map(o => o.it) };
}
// Applies a match: keeps IDs, numbers new items onward, and retains removed items so records still have something to point to.
export function applyMatch(m, disc, revision) {
  let next = disc.next || 1; const items = [], s = { kept: 0, moved: [], added: 0, renamed: [], removed: [] };
  for (const p of m.pairs) {
    if (p.old) {
      p.neu.no = p.old.no; s.kept++;
      if (p.moved > .05) s.moved.push({ no: p.old.no, m: p.moved }); if (p.how === 'renamed') s.renamed.push({ no: p.old.no, from: p.old.n, to: p.neu.n });
    } else { p.neu.no = next++; s.added++; }
    items.push(p.neu);
  }
  for (const o of m.gone) { if (!o.gone) s.removed.push(o.no); items.push({ ...o, gone: o.gone || revision }); }
  return { items, next, summary: s };
}
