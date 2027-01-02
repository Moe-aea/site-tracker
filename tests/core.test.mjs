import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { decodeDxf, parseDxf } from '../src/dxf.js'; import { guessLayer, kindOf, connect } from '../src/identify.js'; import { readLog, findHeader, guessMap, toDate, ambiguous, buildIndex, findItems } from '../src/logs.js'; import ExcelJS from 'exceljs'; import { matchItems, applyMatch } from '../src/match.js'; import { toLL, fromLL, dist } from '../src/geo.js';
const load = f => parseDxf(decodeDxf(fs.readFileSync(new URL(f, import.meta.url))));
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} vs ${b}`);
test('QND95 agrees with PROJ/EPSG:2932', () => { const l = toLL('EPSG:2932', 215000, 395000); assert.ok(dist(l, { lng: 51.364858571240056, lat: 25.308241947812597 }) < .01); const b = fromLL('EPSG:2932', l); near(b.e, 215000, 1e-3); near(b.n, 395000, 1e-3); });
test('Qatar 1974 agrees with PROJ/EPSG:28600', () => assert.ok(dist(toLL('EPSG:28600', 215000, 395000), { lng: 51.364857210002214, lat: 25.308241297026257 }) < .01));
test('storm water sample', () => {
  const d = load('../samples/SAMPLE-Storm-Water-RevA.dxf'); assert.equal(d.insunits, 6); assert.equal(d.items.length, 22);
  const mh = d.items.filter(i => i.b === 'SW_MH'); assert.equal(mh.length, 8); assert.equal(mh.filter(i => !i.n).length, 1); assert.equal(mh[0].n, 'SW-MH-01'); assert.deepEqual(mh[1].a, [215045, 395012]);
});
const file = { crs: 'EPSG:2932', unit: 1 };
test('revision keeps IDs', () => {
  const a = load('../samples/SAMPLE-Storm-Water-RevA.dxf').items, b = load('../samples/SAMPLE-Storm-Water-RevB.dxf').items;
  const A = applyMatch(matchItems([], file, a, file), {}, 'A'), id = n => A.items.find(i => i.n === n).no;
  const was = id('SW-MH-05'), gone = id('SW-MH-08'), blank = A.items.find(i => i.b && !i.n).no;
  const B = applyMatch(matchItems(A.items, file, b, file), { next: A.next }, 'B');
  assert.equal(B.items.find(i => i.n === 'SW-MH-05').no, was); assert.ok(B.summary.moved.some(m => m.no === was && Math.abs(m.m - 3) < .02));
  assert.ok(B.summary.removed.includes(gone)); assert.equal(B.items.find(i => i.no === gone).gone, 'B'); assert.equal(B.items.find(i => i.b && !i.n && !i.gone).no, blank);
  assert.ok(B.items.find(i => i.n === 'SW-MH-09').no >= A.next); assert.equal(new Set(B.items.map(i => i.no)).size, B.items.length);
  const C = applyMatch(matchItems(B.items, file, load('../samples/SAMPLE-Storm-Water-RevA.dxf').items, file), { next: B.next }, 'C'); assert.equal(C.items.find(i => i.n === 'SW-MH-08').no, gone); assert.ok(!C.items.find(i => i.no === gone).gone);
});
test('entity geometry matches ezdxf', () => {
  const d = load('./entities.dxf'), ref = JSON.parse(fs.readFileSync(new URL('./entities.json', import.meta.url)));
  for (const r of ref) { const it = d.items.find(i => i.h === r.h); assert.ok(it, r.t); const p = it.g.flatMap(g => g.p), xs = p.filter((_, i) => !(i % 2)), ys = p.filter((_, i) => i % 2);
    [[Math.min(...xs), r.b[0]], [Math.min(...ys), r.b[1]], [Math.max(...xs), r.b[2]], [Math.max(...ys), r.b[3]]].forEach(([x, y]) => assert.ok(Math.abs(x - y) < .06, `${r.t} ${r.h}: ${x} vs ${y}`)); }
  assert.ok(!d.skipped.HATCH); assert.ok(d.texts.some(t => t.s === 'غرفة تفتيش')); assert.ok(d.texts.some(t => t.s === 'Line one two'));
});
test('separate number labels name their symbols, and pipes know their ends', () => {
  const d = load('./entities.dxf'); d.items.forEach((i, k) => { i.no = k + 1; }); const by = n => d.items.filter(i => i.n === n);
  for (const n of ['MH/0', 'MH/40', 'G/20']) assert.equal(by(n).length, 1, n); assert.equal(by('MH/40')[0].t, 'HATCH'); assert.equal(by('G/20')[0].b, 'SINGLE GULLY'); near(by('G/20')[0].a[0], 20, .001); near(by('G/20')[0].a[1], 103, .001);
  const L = {}; for (const i of d.items) (L[i.l] ||= []).push(i); const K = Object.fromEntries(Object.entries(L).map(([l, a]) => [l, guessLayer(l, a)])); assert.equal(K.X_SW_MH, 'Manhole'); assert.equal(K.X_SW_GL, 'Gully'); assert.equal(K.X_SW, 'Pipe'); assert.equal(K.X_SW_GC, 'Gully connection');
  const c = connect(d.items, 1, K), p = d.items.find(i => i.l === 'X_SW'); assert.deepEqual(c.get(p.no).map(e => e.n), ['MH/0', 'MH/40']); assert.equal(kindOf(by('G/20')[0], K), 'Gully'); assert.equal(d.notes.length, 2);
  assert.equal(p.ln, 'MH/0'); assert.equal(p.sz, '300Ø (HDPE)'); assert.equal(p.len, 'L=40.000m'); assert.equal(p.lv, 1); assert.equal(d.items.filter(i => i.ln || i.len).length, 1); // a length with no line beside it is not attached
});
test('a cut-off file is refused', () => { const b = fs.readFileSync(new URL('../samples/SAMPLE-Storm-Water-RevA.dxf', import.meta.url)); assert.throws(() => parseDxf(decodeDxf(b.subarray(0, b.lastIndexOf('INSERT')))), /incomplete/); });
test('log dates are read exactly, and unclear ones are never guessed', () => {
  assert.equal(toDate(new Date('2026-04-03T00:00:00Z')), '2026-04-03'); assert.equal(toDate(46115), '2026-04-03'); assert.equal(toDate('3-Apr-26'), '2026-04-03'); assert.equal(toDate('3rd April 2026'), '2026-04-03'); assert.equal(toDate('25/04/2026'), '2026-04-25');
  assert.equal(toDate('03/04/2026'), null); assert.ok(ambiguous('03/04/2026')); assert.equal(toDate('03/04/2026', 'dmy'), '2026-04-03'); assert.equal(toDate('03/04/2026', 'mdy'), '2026-03-04'); assert.equal(toDate('31/02/2026'), null); assert.equal(toDate('soon'), null); assert.equal(toDate('N/A'), '');
});
test('log rows match items by full number; partial and repeated numbers are only offered', () => {
  const I = buildIndex([{ did: 'a', no: 1, name: 'X1/SW/MH/2A/1' }, { did: 'a', no: 2, name: 'SW-MH-05' }, { did: 'a', no: 3, name: 'S-G24' }, { did: 'a', no: 4, name: 'S-G24' }, { did: 'b', no: 1, name: 'C40' }, { did: 'a', no: 5, name: 'SW-MH-06' }]), f = (c, d = '', did) => findItems(c, d, I, did).hits.map(q => [q.exact, q.cands.map(x => x.no).join()]);
  assert.deepEqual(f('sw mh 05'), [[true, '2']]); assert.deepEqual(f('', 'Frame damaged at SW_MH-05.'), [[true, '2']]); assert.deepEqual(f('MH/2A/1'), [[false, '1']]); assert.deepEqual(f('S-G24'), [[false, '3,4']]);
  assert.deepEqual(f('', 'poured with C40 concrete'), [[false, '1']]); assert.deepEqual(f('', 'work at 5 m, 24 no.'), []); assert.deepEqual(f('SW-MH-050'), []); assert.deepEqual(f('SW-MH-05/SW-MH-06'), [[true, '2'], [true, '5']]); assert.deepEqual(f('SW-MH-05', '', 'b'), [[false, '2']]); assert.ok(findItems('SW-MH-05 to SW-MH-06', '', I).range);
});
test('Excel and CSV logs are read, with the heading row found below titles', async () => {
  const wb = new ExcelJS.Workbook(), w = wb.addWorksheet('NCR'); w.addRow(['NCR LOG']); w.mergeCells('A1:E1'); w.addRow([]); w.addRow(['NCR No.', 'Description', 'Location', 'Date Issued', 'Status']); w.addRow(['N-1', { richText: [{ text: 'bro' }, { text: 'ken' }] }, 'SW-MH-05', new Date('2026-04-03T00:00:00Z'), { formula: '"Open"', result: 'Open' }]);
  const [s] = await readLog(new Blob([await wb.xlsx.writeBuffer()])); assert.equal(findHeader(s.rows), 2); assert.deepEqual(guessMap(s.rows[2], 'record'), { ref: 0, created: 3, status: 4, desc: 1, item: 2 }); assert.equal(s.rows[3][1], 'broken'); assert.equal(s.rows[3][4], 'Open'); assert.equal(toDate(s.rows[3][3]), '2026-04-03');
  const [c] = await readLog(new Blob(['MIR No;Title;Rev\n"M;1";"a ""b""\nc";0\n'])); assert.deepEqual(c.rows.slice(0, 2), [['MIR No', 'Title', 'Rev'], ['M;1', 'a "b"\nc', '0']]); await assert.rejects(readLog(new Blob([new Uint8Array([0xD0, 0xCF, 1, 2])])), /old .xls/);
});
test('rejects DWG', () => assert.throws(() => decodeDxf(new TextEncoder().encode('AC1032xxxx')), /DWG/));
