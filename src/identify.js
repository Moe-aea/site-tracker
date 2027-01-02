// Works out what an item is, and which named structures a pipe runs between. Layer meanings are suggestions until the user confirms them on import.
export const NOTE = 'Drawing note';
export const KINDS = ['Manhole', 'Catch basin', 'Gully', 'Pipe', 'Force main', 'Gully connection', 'Chamber', 'Tank', 'Pump', 'End cap', 'Valve', 'Hydrant', 'Duct', 'Kerb', 'Road', 'Light pole', 'Other', NOTE];
const words = s => ' ' + String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
const RULES = [[/ (MH|MTMH|MANHOLE|MANHOLES) /, 'Manhole'], [/ (CB|CATCH|CATCHPIT|ICH) /, 'Catch basin'], [/ (GC) /, 'Gully connection'], [/ (GULLY|GULLIES|GL) /, 'Gully'], [/ (VALVE|GV) /, 'Valve'], [/ (HYDRANT|FH) /, 'Hydrant'], [/ (LIGHT|POLE|LP) /, 'Light pole'], [/ (HTANK|TANK) /, 'Tank'], [/ (PUMP|PU) /, 'Pump'], [/ (END CAP) /, 'End cap'], [/ (CHAMBER) /, 'Chamber'], [/ (DUCT|DUCTS) /, 'Duct'], [/ (KERB) /, 'Kerb'], [/ (PIPE|MAIN) /, 'Pipe']];
const NOTES = / (ATT|TEXT|FLOW|GRID|PROF|TABLE|DIM|DEFPOINTS|VIEWPORT|HP|18TEXT|70TEXT) |TEXT /;
const match = s => { const w = words(s); for (const [re, k] of RULES) if (re.test(w)) return k; return ''; };
// What the item's own tag or block says: explicit, so it wins over the layer.
const own = it => (it.b && !it.b.startsWith('*') ? match(it.b) : '') || (it.nt ? (/^G[-_ ]?NO/i.test(it.nt) ? 'Gully' : match(it.nt)) : '');
export function guessLayer(name, items) {
  if (NOTES.test(words(name))) return NOTE;
  const k = match(name); if (k) return k;
  const open = items.filter(i => !i.b && !i.g[0].c).length; if (open > items.length * .7 && / (SGW|SW|SEW|FS|STORM|DRAIN|WATER|PW|TSE) /.test(words(name))) return 'Pipe';
  const c = {}; for (const i of items) { const o = own(i); if (o) c[o] = (c[o] || 0) + 1; } const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return top && top[1] > items.length / 2 ? top[0] : 'Other';
}
export const kindOf = (it, kinds) => { const l = kinds?.[it.l]; if (l === NOTE && !it.n) return NOTE; if (/FORCE MAIN/i.test(it.sz || '')) return 'Force main'; return own(it) || (l && l !== 'Other' && l !== NOTE ? l : ''); };
const LINE = new Set(['Pipe', 'Force main', 'Gully connection', 'Duct']);
// Ends are matched only to named structures within 1.2 m of the line's end point.
export function connect(items, unit, kinds) {
  const T = 1.2 / unit, grid = new Map(), cell = (x, y) => Math.floor(x / T) + '|' + Math.floor(y / T), out = new Map();
  for (const i of items) if (i.n && !i.gone && (i.b || i.g[0].c)) { const k = cell(...i.a); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); }
  if (!grid.size) return out;
  const at = (x, y) => { let b = null, d = T; const cx = Math.floor(x / T), cy = Math.floor(y / T); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const i of grid.get((cx + a) + '|' + (cy + c)) || []) { const q = Math.hypot(i.a[0] - x, i.a[1] - y); if (q <= d) { d = q; b = i; } } return b; };
  for (const i of items) { if (i.n || i.gone || i.b || i.g[0].c || !LINE.has(kindOf(i, kinds))) continue; const p = i.g[0].p, a = at(p[0], p[1]), b = at(p[p.length - 2], p[p.length - 1]); if (a || b) out.set(i.no, [a, b === a ? null : b]); }
  return out;
}
