import 'leaflet/dist/leaflet.css'; import './style.css'; import L from 'leaflet';
import * as db from './db.js'; import * as cad from './cad.js'; import { h, $, toast, guard, dialog, confirmBox, pickFile, field, opts, saveFile } from './ui.js';
import { CRS, UNITS, INSUNITS, toLL, fromLL, unmerc, inQatar, dist, extent } from './geo.js';
import { matchItems, applyMatch } from './match.js'; import { gps, readPhoto } from './photo.js'; import { makeBackup, readBackup } from './backup.js';
import { decodeDxf, parseDxf } from './dxf.js'; import { sign, icon, pinSvg, scene } from './signs.js'; import { KINDS, NOTE, guessLayer, kindOf, connect } from './identify.js'; import { importLog, importList } from './import.js'; import DxfWorker from './dxf.worker.js?worker&inline';
import sSW from '../samples/SAMPLE-Storm-Water-RevA.dxf?raw'; import sPW from '../samples/SAMPLE-Potable-Water-RevA.dxf?raw'; import sRD from '../samples/SAMPLE-Roads-RevA.dxf?raw';

const DOC_TYPES = ['MIR', 'Shop drawing', 'INR', 'Register', 'Other'], REC_TYPES = ['Observation', 'NCR'];
const COLORS = ['#1c7c3c', '#1d5fc4', '#4d4d4d', '#a3341f', '#7a3fa0', '#b06a00', '#00808a', '#b0307a'];
const S = { projects: [], discs: [], recs: [], docs: [], names: new Map(), geo: new Map(), meta: {}, pid: null, tab: 'map', list: { st: 'All', did: '', type: '', q: '' }, docq: '', pinSt: { Open: true, Overdue: true, Closed: true } };
let map, base, cadLayer, pins, sel, me, formOpen = null;
const uid = () => crypto.randomUUID(), now = () => new Date().toISOString();
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const project = () => S.projects.find(p => p.id === S.pid);
const discs = () => S.discs.filter(d => d.pid === S.pid), recs = () => S.recs.filter(r => r.pid === S.pid), docs = () => S.docs.filter(d => d.pid === S.pid);
const disc = id => S.discs.find(d => d.id === id);
const status = r => r.status === 'Closed' ? 'Closed' : r.due && r.due < today() ? 'Overdue' : 'Open';
const fd = s => s ? new Date(s.length === 10 ? s + 'T00:00' : s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const fdt = s => s?.length === 10 ? fd(s) : s ? new Date(s).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const badge = s => h('span.st', sign(s), s);
const wide = () => matchMedia('(min-width:1180px)').matches;
const due = r => { if (r.status === 'Closed') return h('span', r.closed ? 'Closed ' + fd(r.closed) : 'Closed'); if (!r.due) return h('span', 'No due date'); const n = Math.round((Date.parse(r.due) - Date.parse(today())) / 864e5), d = Math.abs(n) === 1 ? '1 day' : Math.abs(n) + ' days'; return h('span.due' + (n < 0 ? '.late' : ''), n < 0 ? `${d} overdue` : n === 0 ? 'Due today' : `Due in ${d}`); };
const sw = d => h('span.sw', { style: `background:${d?.color || '#999'}` });
const meta = async (k, v) => { S.meta[k] = v; await db.put('meta', { id: k, v }); };

// ---------- items ----------
const code = (did, no) => `${disc(did)?.code || '?'}-${String(no).padStart(5, '0')}`;
function info(did, no) {
  const d = disc(did), it = S.geo.get(did)?.idx.get(no); if (!d || !it) return null;
  const own = S.names.get(did + '/' + no), dup = it.n && !own ? S.geo.get(did).dup.get(it.n) > 1 : false;
  const kd = kindOf(it, d.kinds), ends = S.geo.get(did).conn.get(no), en = x => S.names.get(did + '/' + x.no) || x.n, desc = ends ? `${kd} ${ends[0] && ends[1] ? `${en(ends[0])} to ${en(ends[1])}` : 'at ' + en(ends[0] || ends[1])}` : '', full = it.ln ? `Line ${it.ln}${ends?.[0] && ends[1] ? `, ${en(ends[0])} to ${en(ends[1])}` : ''}` : desc;
  return { d, it, no, kd, ends, desc: full, code: code(did, no), name: own || it.n || '', src: own ? 'Entered by you' : it.n ? `CAD ${it.nl ? 'label' : 'attribute'} ${it.nt.replace(/:$/, '')}` : it.ln ? 'Line name written along the pipe' : 'No name in CAD', cadUnnamed: !it.n, dup, crs: d.file.crs, e: it.a[0] * d.file.unit, n: it.a[1] * d.file.unit };
}
const snap = (did, no) => { const i = info(did, no); return { did, no, code: i.code, name: i.name || i.desc || (i.kd && `${i.kd} (no name in CAD)`), crs: i.crs, e: i.e, n: i.n }; };
const label = i => i.name || i.desc || (i.kd ? `${i.kd} without a name` : i.it ? `${i.it.b ? 'Symbol' : i.it.g[0].c ? 'Shape' : 'Line'} on layer ${i.it.l}` : 'Unnamed item'), kind = it => it.b ? `Block ${it.b}` : it.t.charAt(0) + it.t.slice(1).toLowerCase();
const has = (x, did, no) => x.items.some(i => i.did === did && i.no === no);
const addGeo = (id, g) => { const dup = new Map(); for (const i of g.items) if (i.n && !i.gone) dup.set(i.n, (dup.get(i.n) || 0) + 1); S.geo.set(id, { ...g, idx: new Map(g.items.map(i => [i.no, i])), dup, conn: new Map() }); const d = disc(id); if (d?.file) { S.geo.get(id).conn = connect(g.items, d.file.unit, d.kinds); cad.prepare(d, g, i => kindOf(i, d.kinds) === NOTE); } };
// Drawings stored by early versions of the app lack manhole shapes, number labels and layer types. The DXF itself is not kept, so it must be chosen again.
const READER = 2, stale = d => !!d.file && S.geo.get(d.id)?.reader !== READER; // raise READER when the DXF reader learns something that needs a fresh read
const staleCard = d => h('div.flag.stale', h('b', `The ${d.name} drawing must be read again`), h('div', 'It was stored by an older version of this app, so manholes, names, pipe sizes or line names are missing. Your records are kept.'), h('button.primary', { onclick: guard(() => importDxf(d)) }, 'Choose the DXF file'));
const isTag = i => i.at && i.g.every(q => q.p.length === 2);
const real = (d, i) => !i.gone && kindOf(i, d.kinds) !== NOTE;

// ---------- load / render ----------
async function load() {
  const [p, d, g, r, o, n, m] = await Promise.all(['projects', 'disciplines', 'geometry', 'records', 'documents', 'names', 'meta'].map(db.all));
  Object.assign(S, { projects: p, discs: d, recs: r, docs: o }); S.names = new Map(n.map(x => [x.id, x.name])); S.meta = Object.fromEntries(m.map(x => [x.id, x.v]));
  S.geo.clear(); cad.clear(); g.forEach(x => addGeo(x.id, x)); S.pid = p.find(x => x.id === S.meta.project)?.id || p[0]?.id || null;
}
function render() {
  $('#nav').replaceChildren(...[['map', 'Map'], ['records', 'Records'], ['docs', 'Documents'], ['project', 'Project']].map(([k, t]) => h('button' + (S.tab === k ? '.on' : ''), { onclick: () => go(k), 'aria-current': S.tab === k ? 'page' : null }, icon(k), t)));
  $('#tools').replaceChildren(...(S.pid ? [h('button.find', { onclick: () => pickItem('Find an item', i => selectItem(i.d.id, i.no, true)), 'aria-label': 'Find item' }, icon('find'), 'Find an item'), h('button.icon', { onclick: layersSheet, 'aria-label': 'Layers', title: 'Layers' }, icon('layers')), h('button.icon', { onclick: guard(locate), 'aria-label': 'My location', title: 'My location' }, icon('locate')), h('button.icon' + (baseKind() === 'satellite' ? '.on' : ''), { 'aria-label': 'Satellite view', title: 'Satellite view', 'aria-pressed': String(baseKind() === 'satellite'), onclick: guard(async e => { const on = baseKind() !== 'satellite', b = e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); await useBase(on ? 'satellite' : 'street'); }) }, icon('globe')), strip(), ...discs().filter(stale).map(staleCard)] : []));
  const v = $('#view'), show = S.tab !== 'map' || !S.pid, was = $('main').className; v.hidden = !show; v.className = S.pid ? '' : 'cover'; $('main').className = show && S.pid ? 'split' : ''; if (was !== $('main').className) map.invalidateSize({ animate: false }); if (show) { const y = v.scrollTop; v.replaceChildren(...[].concat(!S.pid ? welcome() : S.tab === 'records' ? recordsView() : S.tab === 'docs' ? docsView() : projectView()).flat(9).filter(Boolean)); v.scrollTop = y; }
  drawPins(); cadLayer.redraw();
}
// Quick switches on the map: each shows or hides a discipline's layout and pins together.
const shown = d => d.showCad || d.showPins !== false;
function strip() { return h('div.strip', discs().map(d => h('button', { 'aria-pressed': String(shown(d)), 'aria-label': `Show ${d.name}`, onclick: guard(async () => { d.showCad = d.showPins = !shown(d); await db.put('disciplines', d); refreshStrip(); drawPins(); cadLayer.redraw(); }) }, sw(d), d.name))); }
const refreshStrip = () => { const o = $('.strip'); if (o) { const x = o.scrollLeft, n = strip(); o.replaceWith(n); n.scrollLeft = x; } };
async function go(tab) { if (!await closeSheet()) return; S.tab = tab; $('#view').scrollTop = 0; render(); if (tab === 'map') map.invalidateSize(); }
function sheet(title, ...body) { formOpen = null; const s = $('#sheet'); s.className = /^(New|Edit) /.test(title) ? 'form' : ''; s.replaceChildren(h('header', h('h2', title), h('button.icon', { onclick: closeSheet, 'aria-label': 'Close' }, icon('close'))), ...body.flat(9).filter(Boolean)); s.hidden = false; s.scrollTop = 0; }
async function closeSheet() { if (formOpen?.dirty && !await confirmBox('Discard this entry?', 'What you entered has not been saved.', 'Discard', 'danger')) return false; formOpen = null; $('#sheet').hidden = true; clearSel(); return true; }
const clearSel = () => { sel?.remove(); sel = null; };
const fit = ids => { const b = cad.bounds(ids); if (b) { map.invalidateSize(); map.fitBounds([unmerc(b[0], b[1]), unmerc(b[2], b[3])], { padding: [40, 40], maxZoom: 20 }); } };

// ---------- map ----------
function initMap() {
  map = L.map('map', { zoomControl: false, maxZoom: 24, minZoom: 5 }).setView([25.3, 51.2], 9);
  L.control.zoom({ position: 'bottomleft' }).addTo(map); L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map); map.attributionControl.setPrefix(false);
  cadLayer = new cad.CadLayer({ disciplines: discs, maxZoom: 24, noWrap: true, zIndex: 5 }).addTo(map); pins = L.layerGroup().addTo(map);
  map.on('click', guard(async e => {
    if (!S.pid || !$('#pinbar').hidden) return; if (!await closeSheet()) return;
    const hits = cad.hit(discs(), e.latlng, map.getZoom()), ll = { lat: e.latlng.lat, lng: e.latlng.lng };
    const top = cad.pick(hits, x => !!info(x.did, x.no).name); if (top) return selectItem(top.did, top.no, false, ll, hits.filter(x => x !== top));
    if (hits.length) return sheet('Which item?', h('p.mute', 'These are about equally close to where you tapped, nearest first.'), map.getZoom() < 20 && h('button', { onclick: guard(async () => { await closeSheet(); map.setView(ll, Math.min(21, Math.max(20, map.getZoom() + 2))); }) }, 'Zoom in here'), h('ul.list', hits.map(x => info(x.did, x.no)).map(i => itemRow(i, () => selectItem(i.d.id, i.no, false, ll)))), h('p', h('button', { onclick: () => recordForm(null, { ll }) }, 'Add record here without an item')));
    sel = L.circleMarker(ll, { radius: 7, color: '#0b7285', weight: 3 }).addTo(map);
    sheet('Selected point', coordsDl(ll), earth(ll), h('p.mute', 'No CAD item at this point.'), h('button.primary', { onclick: () => recordForm(null, { ll }) }, 'Add record here'));
  }));
}
const SAT_ZOOM = 19, SAT = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false', baseKind = () => S.meta.base || 'satellite';
// Where the closest imagery does not exist, the next coarser picture is enlarged instead of leaving a gap.
const Imagery = L.TileLayer.extend({
  createTile(c, done) {
    const box = h('div'), img = h('img', { alt: '' }), S0 = this.getTileSize().x, z0 = this._getZoomForUrl(); let up = 0; box.style.overflow = 'hidden'; img.style.position = 'absolute';
    const url = () => L.Util.template(this._url, { z: z0 - up, x: c.x >> up, y: c.y >> up }), go = () => { const k = 2 ** up; img.style.width = img.style.height = S0 * k + 'px'; img.style.left = -(c.x % k) * S0 + 'px'; img.style.top = -(c.y % k) * S0 + 'px'; img.src = url(); };
    img.onload = () => done(null, box); img.onerror = () => { if (up < 4 && navigator.onLine) { up++; go(); } else { img.remove(); done(new Error('No imagery'), box); } };
    box.append(img); go(); return box;
  },
  _abortLoading() {}, _onTileRemove() {}
});
const useBase = async k => { await meta('base', k); setBase(); };
const earth = ll => h('p', h('a.ext', { href: `https://earth.google.com/web/search/${ll.lat.toFixed(7)},${ll.lng.toFixed(7)}`, target: '_blank', rel: 'noopener noreferrer' }, icon('globe'), 'Open in Google Earth'), h('small', 'Sends only this position to Google.'));
function setBase() {
  base?.remove(); base = null; const b = baseKind(), c = S.meta.baseUrl;
  if (b === 'street') base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 24, attribution: '© OpenStreetMap contributors', referrerPolicy: 'strict-origin-when-cross-origin' });
  if (b === 'satellite') base = new Imagery(SAT, { maxNativeZoom: SAT_ZOOM, maxZoom: 24, attribution: 'Powered by Esri. Sources: Esri, Vantor, Earthstar Geographics, and the GIS User Community' });
  if (cadLayer.options.halo !== (b === 'satellite')) { cadLayer.options.halo = b === 'satellite'; cadLayer.redraw(); }
  if (b === 'custom' && c?.url) base = L.tileLayer(c.url, { maxNativeZoom: 19, maxZoom: 24, attribution: c.attr ? h('i', c.attr).innerHTML : '' });
  base?.setZIndex(1).addTo(map);
}
const grid = ll => ll && project()?.crs ? { ...fromLL(project().crs, ll), crs: project().crs } : null;
function coordsDl(ll, extra = []) { if (!ll) return h('p.mute', 'No position yet, so this record has no pin on the map.'); const g = grid(ll); return h('dl', extra, g && [h('dt', 'Easting'), h('dd', g.e.toFixed(3)), h('dt', 'Northing'), h('dd', g.n.toFixed(3)), h('dt', 'Grid'), h('dd', CRS[g.crs])], h('dt', 'Lat, long'), h('dd', `${ll.lat.toFixed(7)}, ${ll.lng.toFixed(7)}`)); }
function drawPins() {
  pins.clearLayers(); if (!S.pid) return;
  for (const r of recs()) {
    const st = status(r); if (!r.ll || !S.pinSt[st] || (r.did && disc(r.did)?.showPins === false)) continue;
    L.marker(r.ll, { icon: L.divIcon({ className: '', html: `<div class="pin ${st}">${pinSvg(st)}</div>`, iconSize: [0, 0] }), title: `${r.no} ${st}`, alt: `${r.no} ${st}` }).on('click', guard(async () => { if ($('#pinbar').hidden && await closeSheet()) recordSheet(r.id); })).addTo(pins);
  }
}
async function locate() {
  toast('Getting your location…'); const g = await gps(); if (g.lat == null) return toast(g.note, true); me?.remove();
  me = L.layerGroup([L.circle(g, { radius: g.acc, weight: 1, color: '#1d5fc4', interactive: false }), L.circleMarker(g, { radius: 7, color: '#fff', weight: 3, fillColor: '#1d5fc4', fillOpacity: 1, interactive: false })]).addTo(map); map.setView(g, Math.max(18, map.getZoom())); toast(`Location accurate to about ${g.acc} m`);
}
function layersSheet() {
  const save = guard(async d => { await db.put('disciplines', d); refreshStrip(); drawPins(); cadLayer.redraw(); });
  const set = guard(async (k, f) => { for (const d of discs()) d[k] = f(d); await db.write(discs().map(d => ['disciplines', 'put', d])); layersSheet(); refreshStrip(); drawPins(); cadLayer.redraw(); });
  const b = baseKind();
  sheet('Layers', h('h3', 'Disciplines'), !discs().length && h('p', 'No disciplines yet. Add them under Project.'),
    discs().length > 0 && h('div.chips', h('button', { onclick: async () => { await set('showCad', () => true); await set('showPins', () => true); } }, 'Show all'), h('button', { onclick: async () => { await set('showCad', () => false); await set('showPins', () => false); } }, 'Hide all')),
    discs().map(d => h('div.disc', h('div.row', h('span.nm.grow', sw(d), d.name), h('button', { onclick: async () => { await set('showCad', x => x.id === d.id); await set('showPins', x => x.id === d.id); } }, 'Only this')),
      h('div.row', h('label.check.grow', h('input', { type: 'checkbox', checked: d.showCad, disabled: !d.file, onchange: e => { d.showCad = e.target.checked; save(d); } }), d.file ? `Layout (Rev ${d.file.rev || '–'})` : 'No file yet'), h('label.check.grow', h('input', { type: 'checkbox', checked: d.showPins !== false, onchange: e => { d.showPins = e.target.checked; save(d); } }), 'Pins')),
      d.file && h('details', h('summary', 'CAD layers'), Object.keys(S.geo.get(d.id)?.layers || {}).sort().map(l => h('label.check', h('input', { type: 'checkbox', checked: !d.hide?.[l], onchange: e => { d.hide = { ...d.hide, [l]: !e.target.checked }; save(d); } }), l))))),
    h('h3', 'Pins by status'), h('div.row', Object.keys(S.pinSt).map(k => h('label.check', h('input', { type: 'checkbox', checked: S.pinSt[k], onchange: e => { S.pinSt[k] = e.target.checked; drawPins(); } }), badge(k)))),
    h('h3', 'Base map'), h('select', { value: b, 'aria-label': 'Base map', onchange: guard(async e => { await useBase(e.target.value); render(); layersSheet(); }) }, opts([['street', 'Street map (OpenStreetMap)'], ['satellite', 'Satellite (Esri World Imagery)'], ['none', 'None'], ['custom', 'Other tile service']])),
    h('small', 'The map service sees which area you are viewing. It never receives your drawings, records or photos. Choose None to send nothing.'),
    b === 'satellite' && h('p.mute', 'Pictures may be months or years old and can sit a few metres off. Use them to find your way, not to measure or set out.'),
    b === 'custom' && (() => { const u = h('input', { value: S.meta.baseUrl?.url || '', placeholder: 'https://…/{z}/{x}/{y}.png' }), a = h('input', { value: S.meta.baseUrl?.attr || '' }); return h('div', field('Tile address', u, 'Check that the provider’s terms and price suit you before using it.'), field('Credit line', a), h('button', { onclick: guard(async () => { if (!/^https:\/\/.+\{z\}/.test(u.value)) throw new Error('Enter an https address containing {z}, {x} and {y}.'); await meta('baseUrl', { url: u.value.trim(), attr: a.value.trim() }); setBase(); toast('Base map updated'); }) }, 'Apply')); })());
}

// ---------- items ----------
function itemRow(i, f) { return h('li', h('button.item', { onclick: f }, sw(i.d), h('span.t', h('b', label(i)), h('small', `${i.kd ? i.kd + ', ' : ''}${i.it.sz ? i.it.sz + ', ' : ''}${i.code}, layer ${i.it.l}`), i.it.gone && h('small', 'Not in the current file')))); }
function pickItem(title, f, note) {
  const q = h('input', { type: 'search', placeholder: 'Number, type (e.g. manhole), item ID or layer', 'aria-label': 'Search items' }), un = h('input', { type: 'checkbox' }), out = h('ul.list'), n = h('p.mute');
  const run = () => { const t = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), r = [[], []]; let c = 0; for (const d of discs()) for (const it of S.geo.get(d.id)?.items || []) { if (!real(d, it)) continue; const nm = S.names.get(d.id + '/' + it.no) || it.n || ''; if (un.checked && nm) continue; const hay = `${nm} ${it.ln ? 'line ' + it.ln : ''} ${it.sz || ''} ${kindOf(it, d.kinds)} ${(S.geo.get(d.id).conn.get(it.no) || []).map(e => e?.n || '').join(' ')} ${d.code}-${String(it.no).padStart(5, '0')} ${it.l} ${it.b || ''}`.toLowerCase(); if (!t.every(w => hay.includes(w))) continue; c++; const k = nm && t.some(w => nm.toLowerCase().includes(w)) ? 0 : 1; if (r[k].length < 60) r[k].push([d.id, it.no, nm.length]); }
    r[0].sort((a, b) => a[2] - b[2]);
    n.textContent = c ? `${c} item${c === 1 ? '' : 's'}${c > 60 ? ', first 60 shown. Type to narrow down.' : ''}` : 'No items found.'; out.replaceChildren(...r.flat().slice(0, 60).map(x => info(x[0], x[1])).map(i => itemRow(i, () => { x.close(); f(i); }))); };
  q.oninput = run; un.onchange = run; const x = dialog(title, [note && h('p', note), q, h('label.check', un, 'Only items without a name'), n, out]); run(); q.focus();
}
function selectItem(did, no, zoom, ll, also = []) {
  const i = info(did, no); if (!i) return toast('That item is no longer available.', true); clearSel(); const s = cad.shape(did, no);
  if (S.tab !== 'map' && !wide()) { S.tab = 'map'; render(); map.invalidateSize(); }
  if (s) { const g = L.featureGroup(s.paths.map(({ p }) => { const a = []; for (let k = 0; k < p.length; k += 2) a.push(unmerc(p[k], p[k+1])); return a.length === 1 ? L.circleMarker(a[0], { radius: 9, color: '#e0148a', weight: 4, interactive: false }) : L.polyline(a, { color: '#e0148a', weight: 6, opacity: .75, interactive: false }); })); sel = g.addTo(map); }
  const at = toLL(i.crs, i.e, i.n); if (zoom) map.fitBounds(sel ? sel.getBounds() : L.latLngBounds([at, at]), { maxZoom: 21, paddingTopLeft: [40, 40], paddingBottomRight: innerWidth >= 820 ? [460, 40] : [40, innerHeight * .58] });
  const start = photo => recordForm(null, { ll: ll || at, item: { did, no }, photo });
  const lt = cad.lineTexts(did, no), near = !i.name && !i.desc && cad.nearestText(did, no), r = recs().filter(x => has(x, did, no)), o = docs().filter(x => has(x, did, no));
  const rename = val => { const inp = h('input', { value: val ?? i.name }); dialog('Item name', [i.it.n && h('p', `Name in CAD: ${i.it.n}`), field('Name', inp, 'Kept when the drawing is revised. Leave empty to use the CAD name.')], [['Save', async () => { const id = did + '/' + no, v = inp.value.trim(); if (v && v !== i.it.n) { await db.put('names', { id, name: v }); S.names.set(id, v); } else { await db.write([['names', 'del', id]]); S.names.delete(id); } selectItem(did, no, false, ll); }, 'primary']]); };
  sheet(label(i),
        i.it.gone && h('div.flag.bad', `This item was not found in Rev ${i.it.gone}. Its last known position is shown and its records are kept.`),
    keyFacts(i), stale(i.d) ? staleCard(i.d) : !i.kd && h('div.flag', h('b', `The app does not know what layer ${i.it.l} contains.`), h('div', h('button.link', { onclick: () => layerTypes(i.d, () => selectItem(did, no, false, ll)) }, 'Say what this layer is…'))),
    i.cadUnnamed && !i.it.ln && !stale(i.d) && h('div.flag', i.desc ? 'No line name is written on this one in the drawing, so it is described by the structures at its ends.' : h('b', 'The CAD file gives no name for this item.'), near && near.m < 15 && h('div', `Nearest label in the drawing: “${near.s}”, ${near.m.toFixed(1)} m away. `, h('button.link', { onclick: () => rename(near.s) }, 'Use this as the name…'))),
    i.dup && h('div.flag', 'Another item in this file has the same CAD name. Use the item ID to tell them apart.'),
    h('div.acts', h('button.primary.go', { onclick: guard(() => start('camera')) }, icon('camera'), 'Take photo'), h('button', { onclick: () => start() }, 'Add record'), h('button', { onclick: () => linkSheet(did, no) }, 'Link a document')),
    h('h3', 'Show related'), relatedList(r, o),
    h('h3', 'Item details'), h('dl', h('dt', 'Item ID'), h('dd', i.code), h('dt', 'Type'), h('dd', i.kd || 'Not identified'), i.ends && i.ends.filter(Boolean).map((e, k) => [h('dt', k ? 'And' : 'Connects'), h('dd', h('button.link', { onclick: () => selectItem(did, e.no, true) }, S.names.get(did + '/' + e.no) || e.n))]), lineFacts(i), !i.it.sz && !i.it.ln && !i.it.len && lt.length > 0 && [h('dt', 'Label on drawing'), h('dd', lt.join(', '))], h('dt', 'Discipline'), h('dd', i.d.name), h('dt', 'Name source'), h('dd', i.src), h('dt', 'CAD type'), h('dd', kind(i.it)), h('dt', 'CAD layer'), h('dd', i.it.l), h('dt', 'Easting'), h('dd', i.e.toFixed(3)), h('dt', 'Northing'), h('dd', i.n.toFixed(3)), h('dt', 'Grid'), h('dd', CRS[i.crs]), h('dt', 'File revision'), h('dd', i.d.file.rev || '–'), Object.entries(i.it.at || {}).map(([k, v]) => { const m = /^([A-Za-z .]{1,14}):\s*(.+)$/.exec(v); return [h('dt', m ? m[1] : k.replace(/:$/, '')), h('dd', m ? m[2] : v)]; })),
    h('p.mute', i.it.b && !i.it.ac ? 'Coordinates are the block insertion point.' : 'Coordinates are the mid-point of a line or the centre of a closed shape.'), also.length > 0 && [h('h3', 'Also at this point'), h('ul.list', also.map(x => info(x.did, x.no)).map(o => itemRow(o, () => selectItem(o.d.id, o.no, false, ll))))], earth(at), h('button', { onclick: () => rename() }, i.name ? 'Change name' : 'Enter a name'));
  const s0 = $('#sheet'), hd = s0.querySelector('header'); s0.className = 'sign'; hd.replaceChildren(h('div.plate' + (i.name || i.desc ? '' : '.none') + (label(i).length > 18 ? '.long' : ''), h('div', hd.querySelector('h2'), h('p', `${i.kd && (!i.desc || i.it.ln) ? i.kd + (i.it.sz ? ' ' + i.it.sz : '') + ', ' : i.it.sz ? i.it.sz + ', ' : ''}${i.code}, ${i.d.name}`)), hd.querySelector('button')));
}
// What the drawing writes along a line, with its drawn length and end coordinates.
function lineFacts({ it, d }) {
  const p = it.g[0].p; if (it.b || it.g[0].c || p.length < 4) return null; const u = d.file.unit, m = p.length; let L = 0; for (let k = 2; k < m; k += 2) L += Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]); L *= u;
  const row = (k, v) => v && [h('dt', k), h('dd', v)], en = k => `E ${(p[k] * u).toFixed(3)}, N ${(p[k+1] * u).toFixed(3)}`;
  return [row('Line name', it.ln), row('Size and material', it.sz), row('Trench', it.tr), row('Length written', it.len && `${it.len.replace(/^L\s*=\s*/i, '')}${it.lv ? ' (same as drawn)' : ', differs from the drawn length, check'}`), row('Length drawn', `${L.toFixed(3)} m`), row('Start', en(0)), row('End', en(m - 2))];
}
// The facts needed on site, straight under the name: levels for a structure, size and length for a line, and coordinates.
function keyFacts(i) {
  const { it } = i, lv = Object.entries(it.at || {}).filter(([k, v]) => v !== it.n && /\b(CL|IL|GL)\b/i.test(k + ' ' + v)).map(([k, v]) => /^[A-Za-z .]+:/.test(v) ? v.replace(/:\s*/, ' ') : `${k.replace(/:$/, '')} ${v}`), a = [it.sz, it.len && `L ${it.len.replace(/^L\s*=\s*/i, '')}`, it.tr, ...lv].filter(Boolean);
  return h('p.facts', a.length > 0 && h('b', a.join(', ')), h('span', `E ${i.e.toFixed(3)}, N ${i.n.toFixed(3)}`));
}
function relatedList(r, o) {
  if (!r.length && !o.length) return h('div.flag.plain', 'No records are linked to this item.');
  const none = t => h('p.mute', t); const g = Object.groupBy ? Object.groupBy(o, x => x.type) : o.reduce((a, x) => ((a[x.type] ||= []).push(x), a), {});
  return h('div', h('b', 'Observations and NCRs'), r.length ? h('ul.list', r.map(recRow)) : none('None linked.'), DOC_TYPES.map(t => g[t] ? [h('b', t + (t.endsWith('r') && t !== 'INR' && t !== 'MIR' ? 's' : '')), h('ul.list', g[t].map(docRow))] : null), !o.length && [h('b', 'Documents'), none('None linked.')]);
}
function linkSheet(did, no) {
  const i = info(did, no), q = h('input', { type: 'search', placeholder: 'Search your records and documents', 'aria-label': 'Search' }), out = h('ul.list');
  const link = guard(async (s, x) => { x.items.push(snap(did, no)); x.updated = now(); await db.put(s, x); d.close(); toast('Linked'); selectItem(did, no); });
  const run = () => { const t = q.value.toLowerCase(), f = x => !has(x, did, no) && JSON.stringify([x.no, x.type, x.ref, x.title, x.desc]).toLowerCase().includes(t); const a = [...docs().filter(f).map(x => ['documents', x]), ...recs().filter(f).map(x => ['records', x])].slice(0, 60);
    out.replaceChildren(...(a.length ? a.map(([s, x]) => h('li', h('button.item', { onclick: () => link(s, x) }, h('span.t', h('b', `${x.type} ${x.ref || x.no || ''}${x.rev ? ' Rev ' + x.rev : ''}`), h('small', x.title || x.desc || ''))))) : [h('li', h('p.mute', 'Nothing to link yet.'))])); };
  q.oninput = run; const d = dialog(`Link to ${label(i)} (${i.code})`, [h('button.primary', { onclick: () => { d.close(); docForm(null, { did, no }); } }, 'New document (MIR, shop drawing, INR…)'), h('h3', 'Or link an existing one'), q, out]); run();
}
function itemsEditor(x, onChange) { // editable list of linked items on a form
  const box = h('div'), run = () => box.replaceChildren(h('ul.list', x.items.map((s, k) => { const i = info(s.did, s.no); return h('li.row', h('span.grow', h('b', i ? label(i) : s.name || 'Unnamed item'), h('br'), h('small', s.code, i?.it.gone ? ', not in the current file' : '')), h('button.icon', { 'aria-label': `Unlink ${s.code}`, onclick: () => { x.items.splice(k, 1); onChange(); run(); } }, icon('close'))); })), !x.items.length && h('p.mute', 'No item linked.'), h('button', { onclick: () => pickItem('Link an item', i => { if (!has(x, i.d.id, i.no)) x.items.push(snap(i.d.id, i.no)); onChange(); run(); }) }, 'Link an item…')); run(); return box;
}
const itemLinks = x => x.items.length ? h('ul.list', x.items.map(s => { const i = info(s.did, s.no); return i ? itemRow(i, () => selectItem(s.did, s.no, true)) : h('li', `${s.code} ${s.name} (discipline deleted)`); })) : h('p.mute', 'No item linked.');

const fromLog = x => x.log && [h('h3', 'From your log'), h('dl', h('dt', 'File'), h('dd', `${x.log.file}, row ${x.log.row}`), Object.entries(x.log.x || {}).map(([k, v]) => [h('dt', k), h('dd', v)]))];
const app = { S, discs, recs, docs, project, info, snap, label, real, pickItem, meta, confirmBox, DOC_TYPES, done(k, msg) { S.tab = k === 'record' ? 'records' : k === 'document' ? 'docs' : S.tab; $('#sheet').hidden = true; render(); toast(msg); } };
// ---------- records ----------
const recRow = r => h('li', h('button.item', { onclick: guard(async () => { if (await closeSheet()) recordSheet(r.id); }) }, sign(status(r)), h('span.t', h('b', r.desc || 'No description'), h('small', `${r.no} ${r.type}${r.ref ? ', ' + r.ref : ''}, ${disc(r.did)?.name || 'no discipline'}`), h('small', r.party || 'No responsible party', r.ll ? '' : ', no pin yet', r.photos.length ? `, ${r.photos.length} photo${r.photos.length > 1 ? 's' : ''}` : ''), h('small', h('span', { hidden: true }, status(r)), due(r)))));
function photoFig(p, blob, pinLL, extra) {
  const url = URL.createObjectURL(blob), g = p.gps || {};
  const more = () => dialog('Photo', [h('img.big', { src: url, alt: '' }), h('dl', h('dt', 'Date and time'), h('dd', `${fdt(p.at)} (${p.atSrc})`), p.item && [h('dt', 'Item'), h('dd', `${p.item.name || 'Unnamed item'} (${p.item.code})`), h('dt', 'Discipline'), h('dd', p.item.disc), h('dt', 'Item coordinates'), h('dd', `E ${p.item.e.toFixed(3)}, N ${p.item.n.toFixed(3)}`)], h('dt', 'Device GPS'), h('dd', g.lat != null ? `${g.lat.toFixed(7)}, ${g.lng.toFixed(7)}${g.acc != null ? ` ± ${g.acc} m` : ''}` : g.note || 'Not recorded'), g.lat != null && pinLL && [h('dt', 'GPS to pin'), h('dd', `${dist(g, pinLL).toFixed(0)} m`)])]);
  return h('figure', h('img', { src: url, alt: `Photo ${fdt(p.at)}`, onclick: more }), h('figcaption', fdt(p.at), h('br'), g.lat != null ? (g.acc != null ? `GPS ± ${g.acc} m` : 'GPS from photo') : 'No GPS'), extra);
}
async function recordSheet(id) {
  const r = S.recs.find(x => x.id === id); if (!r) return; if (r.ll && S.tab !== 'map' && wide()) map.setView(r.ll, Math.max(19, map.getZoom()), { animate: false }).panBy([180, 0], { animate: false }); const blobs = await Promise.all(r.photos.map(p => db.get('photos', p.id)));
  sheet(`${r.no} ${r.type}`, h('p', badge(status(r)), r.ref && ` ${r.ref}`), h('p', { style: 'white-space:pre-wrap' }, r.desc || 'No description'),
    h('dl', h('dt', 'Discipline'), h('dd', disc(r.did)?.name || 'Not set'), h('dt', 'Responsible'), h('dd', r.party || 'Not set'), h('dt', 'Due date'), h('dd', r.due ? fd(r.due) : 'Not set'), h('dt', r.log ? 'Date raised' : 'Created'), h('dd', fdt(r.created) || 'Not in the log'), r.closed && [h('dt', 'Closed'), h('dd', fdt(r.closed))], r.remarks && [h('dt', 'Closing remarks'), h('dd', r.remarks)]),
    h('div.row', h('button.primary', { onclick: () => recordForm(r) }, 'Edit'), h('button', { onclick: guard(() => setClosed(r)) }, r.status === 'Closed' ? 'Reopen' : 'Close out…'), r.ll && S.tab !== 'map' && !wide() && h('button', { onclick: () => { S.tab = 'map'; render(); map.invalidateSize(); map.setView(r.ll, 20); recordSheet(id); } }, 'Show on map')),
    h('h3', 'Photos'), r.photos.length ? h('div.photos', r.photos.map((p, k) => blobs[k] ? photoFig(p, blobs[k].blob, r.ll) : h('p', 'Photo missing'))) : h('p.mute', 'No photos.'), h('h3', 'Linked items'), itemLinks(r), h('h3', 'Pin position'), coordsDl(r.ll), r.ll && earth(r.ll), fromLog(r),
    h('button.danger', { onclick: guard(async () => { if (!await confirmBox(`Delete ${r.no}?`, 'The record and its photos will be permanently deleted from this device.', 'Delete', 'danger')) return; await db.write([['records', 'del', r.id], ...r.photos.map(p => ['photos', 'del', p.id])]); S.recs = S.recs.filter(x => x !== r); $('#sheet').hidden = true; render(); toast(`${r.no} deleted`); }) }, 'Delete record'));
}
async function setClosed(r) {
  const save = async c => { Object.assign(r, c, { updated: now() }); await db.put('records', r); render(); recordSheet(r.id); };
  if (r.status === 'Closed') return save({ status: 'Open', closed: null });
  const t = h('textarea', { value: r.remarks || '' }); dialog(`Close ${r.no}`, field('Closing remarks', t, 'Optional'), [['Close record', () => save({ status: 'Closed', closed: now(), remarks: t.value.trim() }), 'primary']]);
}
function recordForm(r, init = {}) {
  const isNew = !r, x = r ? structuredClone(r) : { id: uid(), pid: S.pid, type: 'Observation', ref: '', desc: '', did: init.item?.did || '', party: '', due: '', status: 'Open', ll: init.ll, items: init.item ? [snap(init.item.did, init.item.no)] : [], photos: [], created: now() };
  const st = { dirty: false }, fresh = new Map(), removed = [], touch = () => { st.dirty = true; }, inp = (k, el) => { el.value = x[k] ?? ''; el.addEventListener('input', () => { x[k] = el.value; touch(); }); return el; };
  const ph = h('div.photos'), pos = h('div'); const drawPos = () => pos.replaceChildren(coordsDl(x.ll));
  const drawPh = async () => { const a = await Promise.all(x.photos.map(async p => [p, fresh.get(p.id) || (await db.get('photos', p.id))?.blob])); ph.replaceChildren(...a.filter(q => q[1]).map(([p, b]) => photoFig(p, b, x.ll, h('button.link.danger', { onclick: () => { x.photos = x.photos.filter(q => q !== p); if (!fresh.delete(p.id)) removed.push(p.id); touch(); drawPh(); } }, 'Remove')))); };
  const waits = new Set();
  const add = guard(async live => {
    const files = await pickFile('image/*', live ? { capture: 'environment' } : { multiple: true });
    for (const f of files) {
      const p = await readPhoto(f, live, S.meta.fullPhotos), s = x.items[0], i = s && info(s.did, s.no);
      const { blob, live: isLive, ...m } = p; m.item = i ? { ...snap(s.did, s.no), disc: i.d.name } : null; fresh.set(m.id, blob); x.photos.push(m); touch();
      if (isLive) { const w = gps().then(g => { m.gps = g; waits.delete(w); drawPh(); }); waits.add(w); } await drawPh();
    }
  });
  const save = h('button.primary', { onclick: guard(async () => {
    save.disabled = true; try {
      if (waits.size) { save.textContent = 'Waiting for GPS…'; await Promise.all(waits); }
      if (!x.desc.trim() && !x.photos.length) throw new Error('Add a description or a photo first.');
      x.desc = x.desc.trim(); x.party = x.party.trim(); x.ref = x.ref.trim(); x.updated = now();
      const ops = [['records', 'put', x], ...[...fresh].map(([id, blob]) => ['photos', 'put', { id, blob }]), ...removed.map(id => ['photos', 'del', id])];
      if (isNew) { const p = { ...project(), seq: (project().seq || 0) + 1 }; x.no = 'R-' + String(p.seq).padStart(4, '0'); ops.push(['projects', 'put', p]); await db.write(ops); S.projects = S.projects.map(q => q.id === p.id ? p : q); S.recs.push(x); }
      else { await db.write(ops); S.recs = S.recs.map(q => q.id === x.id ? x : q); }
      clearSel(); render(); toast(`${x.no} saved`); recordSheet(x.id);
    } finally { save.disabled = false; save.textContent = 'Save record'; }
  }) }, 'Save record');
  const parties = [...new Set(recs().map(q => q.party).filter(Boolean))], s0 = x.items[0], i0 = isNew && s0 && info(s0.did, s0.no);
  sheet(isNew ? 'New record' : `Edit ${x.no}`, i0 && h('div.flag.ok', h('b', 'Filled in from the selected item: '), `${label(i0)}, ${i0.code}, ${i0.d.name}, E ${i0.e.toFixed(3)}, N ${i0.n.toFixed(3)}`),
    h('h3', 'Photos'), ph, h('div.acts', h('button.go', { onclick: () => add(true) }, icon('camera'), 'Take photo'), h('button', { onclick: () => add(false) }, 'Choose existing')),
    h('div.two', field('Type', inp('type', h('select', opts(REC_TYPES)))), field('Reference no.', inp('ref', h('input')))),
    field('Description', inp('desc', h('textarea'))), field('Discipline', inp('did', h('select', { 'data-did': true }, opts(discs().map(d => [d.id, d.name]), 'Not set')))),
    field('Responsible party', inp('party', h('input', { list: 'parties' }))), h('datalist', { id: 'parties' }, parties.map(p => h('option', { value: p }))),
    field('Due date', inp('due', h('input', { type: 'date' })), 'You decide this. Without a date, a record never shows as overdue.'),
    h('h3', 'Linked items'), itemsEditor(x, () => { touch(); const s = x.items[0]; if (!x.ll && s) { const { lat, lng } = toLL(s.crs, s.e, s.n); x.ll = { lat, lng }; if (!x.did) { x.did = s.did; $('#sheet select[data-did]').value = s.did; } drawPos(); } }), h('h3', 'Pin position'), pos, h('button', { onclick: () => movePin(x.ll || map.getCenter(), ll => { x.ll = ll; touch(); drawPos(); drawPh(); }) }, x.ll ? 'Adjust pin on map' : 'Place pin on map'), h('div.save', save));
  formOpen = st; drawPos(); drawPh(); if (init.photo) add(true);
}
function movePin(ll, done) {
  const tab = S.tab; $('#sheet').hidden = true; $('#view').hidden = true; $('main').className = ''; S.tab = 'map'; map.invalidateSize(); map.setView(ll, Math.max(map.getZoom(), 19), { animate: false });
  const m = L.marker(ll, { draggable: true, autoPan: true, icon: L.divIcon({ className: '', html: `<div class="pin move">${pinSvg('move')}</div>`, iconSize: [0, 0] }), zIndexOffset: 9999 }).addTo(map), tap = e => m.setLatLng(e.latlng); map.on('click', tap); pins.remove();
  const end = ok => { map.off('click', tap); const p = m.getLatLng(); m.remove(); pins.addTo(map); $('#pinbar').hidden = true; S.tab = tab; $('#view').hidden = tab === 'map'; if (tab !== 'map') $('main').className = 'split'; map.invalidateSize({ animate: false }); $('#sheet').hidden = false; if (ok) done({ lat: p.lat, lng: p.lng }); };
  $('#pinbar').replaceChildren(h('div.row', h('span.grow', 'Drag the pin, or tap the correct position.'), h('button', { onclick: () => end(false) }, 'Cancel'), h('button.primary', { onclick: () => end(true) }, 'Use this position'))); $('#pinbar').hidden = false;
}
function filtered() { const f = S.list, q = f.q.toLowerCase(); return recs().filter(r => (f.st === 'All' || status(r) === f.st) && (!f.did || r.did === f.did) && (!f.type || r.type === f.type) && (!q || [r.no, r.ref, r.desc, r.party, ...r.items.flatMap(i => [i.name, i.code, info(i.did, i.no)?.name])].join(' ').toLowerCase().includes(q))).sort((a, b) => ({ Overdue: 0, Open: 1, Closed: 2 }[status(a)] - { Overdue: 0, Open: 1, Closed: 2 }[status(b)]) || (a.due || '9').localeCompare(b.due || '9') || a.no.localeCompare(b.no)); }
function recordsView() {
  const f = S.list, n = s => recs().filter(r => status(r) === s).length, out = h('ul.list'), cnt = h('p.mute');
  const run = () => { const a = filtered(); cnt.textContent = `${a.length} of ${recs().length} records`; out.replaceChildren(...a.map(recRow)); if (!recs().length) out.replaceChildren(h('li', h('p', 'No records yet. On the map, tap an item or a location to add one. Or import a log from Excel.'))); };
  const chips = h('div.signs'), dc = () => chips.replaceChildren(...['All', 'Overdue', 'Open', 'Closed'].map(s => h('button' + (f.st === s ? '.on' : ''), { 'aria-label': `${s} ${s === 'All' ? recs().length : n(s)}`, 'aria-pressed': String(f.st === s), onclick: () => { f.st = s; dc(); run(); } }, h('span.n', s !== 'All' && sign(s), h('span', s === 'All' ? recs().length : n(s))), s))); dc(); run();
  return [h('div.row', h('h1.grow', 'Records'), h('button', { onclick: guard(() => importLog(app)) }, 'Import log'), h('button', { onclick: guard(() => exportXlsx(filtered())) }, 'Export to Excel')), chips,
    h('div.two', h('select', { value: f.did, 'aria-label': 'Discipline', onchange: e => { f.did = e.target.value; run(); } }, opts(discs().map(d => [d.id, d.name]), 'All disciplines')), h('select', { value: f.type, 'aria-label': 'Type', onchange: e => { f.type = e.target.value; run(); } }, opts(REC_TYPES, 'All types'))),
    h('p', h('input', { type: 'search', value: f.q, placeholder: 'Search description, number, party or item', 'aria-label': 'Search records', oninput: e => { f.q = e.target.value; run(); } })), cnt, out];
}
async function exportXlsx(list) {
  toast('Preparing Excel file…'); const { buildXlsx } = await import('./xlsx.js'); const nm = x => x.items.map(s => info(s.did, s.no)?.name || s.name || 'Unnamed').join(', '), ids = x => x.items.map(s => s.code).join(', ');
  const links = new Map(); for (const x of [...list, ...docs()]) for (const s of x.items) { const k = s.did + '/' + s.no; links.has(k) ? links.get(k).l.push(x) : links.set(k, { s, l: [x] }); }
  const blob = await buildXlsx({ project: project(), crsName: CRS[project().crs],
    records: list.map(r => { const g = grid(r.ll); return { ...r, st: status(r), disc: disc(r.did)?.name || '', ids: ids(r), names: nm(r), e: g?.e, n: g?.n, lat: r.ll?.lat, lng: r.ll?.lng, ph: r.photos.length, photoRows: r.photos.map(p => ({ rec: r.no, name: p.name, at: p.at, src: p.atSrc, id: p.item?.code, iname: p.item?.name, ie: p.item?.e, in: p.item?.n, glat: p.gps?.lat, glng: p.gps?.lng, acc: p.gps?.acc, note: p.gps?.note })) }; }),
    documents: docs().map(d => ({ ...d, ids: ids(d), names: nm(d) })),
    items: [...links.values()].flatMap(({ s, l }) => { const i = info(s.did, s.no); return l.map(x => ({ id: s.code, name: i?.name || s.name || 'Unnamed', src: i?.src, disc: i?.d.name, layer: i?.it.l, e: i?.e ?? s.e, n: i?.n ?? s.n, grid: CRS[i?.crs || s.crs], kind: x.type, num: x.no ? [x.no, x.ref].filter(Boolean).join(' / ') : x.ref + (x.rev ? ' Rev ' + x.rev : ''), st: x.no ? status(x) : x.status, cur: !i ? 'Discipline deleted' : i.it.gone ? `Not found in Rev ${i.it.gone}` : 'Yes' })); }) });
  saveFile(blob, `${project().name.replace(/[^\w-]+/g, '_')}_records_${today()}.xlsx`);
}

// ---------- documents ----------
const docRow = d => h('li', h('button.item', { onclick: guard(async () => { if (await closeSheet()) docSheet(d.id); }) }, h('span.t', h('b', `${d.type} ${d.ref}${d.rev ? ' Rev ' + d.rev : ''}`), d.title && h('span', d.title), h('small', `${d.items.length ? d.items.length + ' linked item' + (d.items.length > 1 ? 's' : '') : 'Not linked to an item'}${d.date ? ', ' + fd(d.date) : ''}`), d.comments && h('small', 'Has consultant comments')), h('span', h('span.tag', d.status || 'No status'))));
function docSheet(id) {
  const d = S.docs.find(x => x.id === id); if (!d) return;
  sheet(`${d.type} ${d.ref}`, h('p', h('span.tag', d.status || 'Status not set')), h('dl', h('dt', 'Title'), h('dd', d.title || '–'), h('dt', 'Revision'), h('dd', d.rev || '–'), h('dt', 'Date'), h('dd', fd(d.date) || '–'), h('dt', 'File kept at'), h('dd', d.where || '–')), h('h3', 'Consultant comments'), h('p', { style: 'white-space:pre-wrap' }, d.comments || 'None entered.'), h('h3', 'Linked items'), itemLinks(d), fromLog(d),
    h('div.row', h('button.primary', { onclick: () => docForm(d) }, 'Edit'), h('button.danger', { onclick: guard(async () => { if (!await confirmBox(`Delete ${d.type} ${d.ref}?`, 'This removes the entry and its links from this device.', 'Delete', 'danger')) return; await db.write([['documents', 'del', d.id]]); S.docs = S.docs.filter(x => x !== d); $('#sheet').hidden = true; render(); }) }, 'Delete')));
}
function docForm(d, item) {
  const x = d ? structuredClone(d) : { id: uid(), pid: S.pid, type: 'MIR', ref: '', rev: '', title: '', status: '', date: '', comments: '', where: '', items: item ? [snap(item.did, item.no)] : [], created: now() }, st = { dirty: false }, touch = () => { st.dirty = true; };
  const inp = (k, el) => { el.value = x[k] ?? ''; el.addEventListener('input', () => { x[k] = el.value; touch(); }); return el; }, seen = [...new Set(docs().map(q => q.status).filter(Boolean))];
  sheet(d ? 'Edit document' : 'New document', field('Type', inp('type', h('select', opts(DOC_TYPES)))), h('div.two', field('Reference no.', inp('ref', h('input'))), field('Revision', inp('rev', h('input')))), field('Title', inp('title', h('input'))),
    h('div.two', field('Status', inp('status', h('input', { list: 'dst' })), 'As written in your log'), field('Date', inp('date', h('input', { type: 'date' })))), h('datalist', { id: 'dst' }, seen.map(s => h('option', { value: s }))), field('Consultant comments', inp('comments', h('textarea'))), field('Where the file is kept', inp('where', h('input')), 'Folder or link, for your reference'), h('h3', 'Linked items'), itemsEditor(x, touch),
    h('p', h('button.primary', { onclick: guard(async () => { x.ref = x.ref.trim(); if (!x.ref) throw new Error('Enter the reference number.'); if (docs().some(q => q.id !== x.id && q.type === x.type && q.ref === x.ref && q.rev === x.rev)) throw new Error('This document and revision is already in your list.'); x.updated = now(); await db.put('documents', x); S.docs = [...S.docs.filter(q => q.id !== x.id), x]; formOpen = null; render(); toast('Document saved'); item ? selectItem(item.did, item.no) : docSheet(x.id); }) }, 'Save document'))); formOpen = st;
}
function docsView() {
  const out = h('ul.list'), run = () => { const q = S.docq.toLowerCase(), a = docs().filter(d => [d.type, d.ref, d.title, d.status, d.comments, ...d.items.map(i => i.code + i.name)].join(' ').toLowerCase().includes(q)).sort((a, b) => a.type.localeCompare(b.type) || a.ref.localeCompare(b.ref)); out.replaceChildren(...(a.length ? a.map(docRow) : [h('li', h('p', docs().length ? 'No documents match.' : 'No documents yet. Add an MIR, shop drawing, INR or register entry and link it to map items.'))])); }; run();
  return [h('div.row', h('h1.grow', 'Documents'), h('button', { onclick: guard(() => importLog(app)) }, 'Import log'), h('button.primary', { onclick: () => docForm() }, 'Add document')), h('p', h('input', { type: 'search', value: S.docq, placeholder: 'Search documents', 'aria-label': 'Search documents', oninput: e => { S.docq = e.target.value; run(); } })), out];
}

// ---------- project ----------
const hiddenTypes = s => Object.entries(s || {}).filter(([k]) => !k.startsWith('note block')); // those keep their text on the map
const switchTo = async id => { S.pid = id; await meta('project', id); Object.assign(S.list, { st: 'All', did: '', type: '', q: '' }); me?.remove(); render(); fit(discs().map(d => d.id)); };
const newProject = () => { const n = h('input'); dialog('New project', field('Project name', n), [['Create', async () => { if (!n.value.trim()) throw new Error('Enter a project name.'); const p = { id: uid(), name: n.value.trim(), crs: null, seq: 0, created: now() }; await db.put('projects', p); S.projects.push(p); S.tab = 'project'; await switchTo(p.id); }, 'primary']]); };
function welcome() { return h('div.hero', scene(), h('div.say', h('h1', 'Site Tracker'), h('p', 'Pin observations and NCRs to your CAD layouts, and see every MIR, shop drawing and INR for an item. Everything stays on this device.'), h('div.acts', h('button.primary', { onclick: guard(loadSample) }, 'Try the sample project'), h('button', { onclick: newProject }, 'New project'), h('button', { onclick: guard(restore) }, 'Restore a backup')))); }
function projectView() {
  const p = project();
  return [h('div.row', h('h1.grow', p.name), h('button', { onclick: newProject }, 'New project')), p.sample && h('div.flag', 'Sample project. The layout, records and references are fictional.'),
    S.projects.length > 1 && field('Switch project', h('select', { value: p.id, onchange: e => guard(switchTo)(e.target.value) }, opts(S.projects.map(q => [q.id, q.name])))),
    h('div.row', h('h3.grow', 'Disciplines and base files'), h('button', { onclick: () => discForm() }, 'Add discipline')), !discs().length && h('p', 'Add a discipline, then import its DXF file.'),
    discs().map(d => { const g = S.geo.get(d.id), live = g?.items.filter(i => real(d, i)) || [], un = live.filter(i => !i.n && !i.ln && !g.conn.get(i.no) && !S.names.get(d.id + '/' + i.no)).length, sk = hiddenTypes(d.file?.skipped);
      return h('div.disc', h('div.row', h('span.nm.grow', sw(d), `${d.name} (${d.code})`), h('button', { onclick: () => discForm(d) }, 'Edit'), d.file && h('button', { onclick: () => layerTypes(d) }, 'Layer types'), h('button' + (d.file ? '' : '.primary'), { onclick: guard(() => importDxf(d)) }, d.file ? 'Replace file' : 'Import DXF')),
        d.file ? h('div', stale(d) && staleCard(d), h('p', `Rev ${d.file.rev || '–'}, imported ${fd(d.file.at)}. ${live.length} items.`), h('small', d.file.name, h('br'), `${CRS[d.file.crs]}, ${UNITS[d.file.unit].toLowerCase()}`), un > 0 && h('div.flag', `${un} item${un > 1 ? 's have' : ' has'} no name in the CAD file.`), sk.length > 0 && h('div.flag', 'Not shown from this file: ' + sk.map(([k, v]) => `${v} × ${k}`).join(', ')), d.history?.length > 0 && h('details', h('summary', 'Revision history'), h('ul', d.history.map(q => h('li', `Rev ${q.rev || '–'}, ${q.name}, ${fd(q.at)}`))))) : h('p.mute', 'No base file.')); }),
    h('h3', 'Backup'), h('p', S.meta.lastBackup ? `Last backup: ${fdt(S.meta.lastBackup)}.` : 'No backup made on this device yet.', ' Data exists only in this browser, so clearing browser data or losing the device loses it. Keep backups somewhere else.'),
    h('div.row', h('button.primary', { onclick: guard(async () => { toast('Preparing backup…'); saveFile(await makeBackup(), `site-tracker-backup_${today()}.zip`, () => meta('lastBackup', now()).then(render)); }) }, 'Back up everything'), h('button', { onclick: guard(restore) }, 'Restore a backup'), h('button', { onclick: guard(() => exportXlsx(recs())) }, 'Export to Excel')),
    importList(app),
    h('h3', 'Photos'), h('label.check', h('input', { type: 'checkbox', checked: S.meta.fullPhotos, onchange: e => guard(meta)('fullPhotos', e.target.checked) }), 'Keep photos at full size'), h('small', 'Off: photos are reduced to 2048 pixels to save space.'),
    h('small', `App version ${__VER__}`),
    h('h3', 'Delete'), h('button.danger', { onclick: guard(async () => { if (!await confirmBox(`Delete “${p.name}”?`, `This permanently deletes ${recs().length} records, ${docs().length} documents and all base files of this project from this device.`, 'Delete project', 'danger')) return; await db.write([['projects', 'del', p.id], ...discs().flatMap(d => [['disciplines', 'del', d.id], ['geometry', 'del', d.id], ...[...S.names.keys()].filter(k => k.startsWith(d.id)).map(k => ['names', 'del', k])]), ...recs().flatMap(r => [['records', 'del', r.id], ...r.photos.map(q => ['photos', 'del', q.id])]), ...docs().map(d => ['documents', 'del', d.id])]); await load(); render(); }) }, 'Delete this project')];
}
function discForm(d) {
  const n = h('input', { value: d?.name || '' }), c = h('input', { value: d?.code || '', maxlength: 5, style: 'text-transform:uppercase', disabled: !!d }), k = h('input', { type: 'color', value: d?.color || COLORS[discs().length % COLORS.length] });
  dialog(d ? 'Edit discipline' : 'Add discipline', [field('Name', n), h('div.two', field('Short code', c, d ? 'Fixed, because item IDs use it' : 'Used in item IDs, e.g. SW'), field('Colour on map', k))], [['Save', async () => {
    const C = c.value.trim().toUpperCase(); if (!n.value.trim() || !/^[A-Z0-9]{1,5}$/.test(C)) throw new Error('Enter a name and a short code of 1 to 5 letters or numbers.'); if (!d && discs().some(q => q.code === C)) throw new Error('That short code is already used.');
    const x = d || { id: uid(), pid: S.pid, code: C, showCad: true, showPins: true, hide: {}, next: 1, history: [] }; x.name = n.value.trim(); x.color = k.value; await db.put('disciplines', x); if (!d) S.discs.push(x); render(); }, 'primary']]);
}
// One row per CAD layer with a suggested meaning; returns the user's choices.
function typeRows(items, now = {}) {
  const by = {}; for (const i of items) if (!i.gone) (by[i.l] ||= []).push(i); const pick = {};
  const el = h('div', Object.keys(by).sort((a, b) => by[b].length - by[a].length).map(l => { pick[l] = h('select', { value: now[l] || guessLayer(l, by[l]), 'aria-label': `Type of layer ${l}` }, opts(KINDS)); return h('div.lt', h('span', h('b', l), h('small', `${by[l].length} item${by[l].length > 1 ? 's' : ''}`)), pick[l]); }));
  return { el, get: () => Object.fromEntries(Object.entries(pick).map(([l, s]) => [l, s.value])) };
}
function layerTypes(d, then) { const g = S.geo.get(d.id), t = typeRows(g.items, d.kinds); dialog(`Layer types, ${d.name}`, [h('p', `Say what each CAD layer contains. “${NOTE}” is drawn but cannot be selected.`), t.el], [['Save types', async () => { d.kinds = t.get(); await db.put('disciplines', d); addGeo(d.id, g); render(); toast('Layer types saved'); then?.(); }, 'primary']]); }
const parse = async (file, onP) => { const buf = await file.arrayBuffer(); return new Promise((ok, no) => { const w = new DxfWorker(); w.onmessage = ({ data }) => { if (data.p != null) return onP?.(data.p); w.terminate(); data.err ? no(new Error(data.err)) : ok(data.ok); }; w.onerror = () => { w.terminate(); setTimeout(async () => { try { ok(parseDxf(decodeDxf(await file.arrayBuffer()), onP)); } catch (e) { no(e); } }, 50); }; w.postMessage(buf, [buf]); }); }; // some browsers block workers for files opened from disk: read on the page instead
async function commitFile(d, dxf, file, match, kinds) { // writes geometry and discipline together, so a failure leaves the old revision intact
  const a = applyMatch(match, d, file.rev || file.name), old = d.file;
  if (old && (old.crs !== file.crs || old.unit !== file.unit)) for (const it of a.items) if (it.gone) { const cv = (x, y) => { const q = fromLL(file.crs, toLL(old.crs, x * old.unit, y * old.unit)); return [q.e / file.unit, q.n / file.unit]; }; it.a = cv(...it.a); it.g = it.g.map(({ p, c }) => { const o = []; for (let k = 0; k < p.length; k += 2) o.push(...cv(p[k], p[k+1])); return { p: o, c }; }); }
  // Bare number labels from an earlier import now belong to their symbol; keep one only if a record points to it.
  a.items = a.items.filter(i => !(i.gone && isTag(i) && ![...recs(), ...docs()].some(x => has(x, d.id, i.no))));
  const hide = { ...d.hide }; for (const [l, v] of Object.entries(dxf.layers)) if (!(l in hide) && v.off) hide[l] = true;
  const nd = { ...d, next: a.next, hide, kinds, showCad: true, history: old ? [...(d.history || []), old] : d.history || [], file: { ...file, at: now(), skipped: dxf.skipped } }, geo = { id: d.id, items: a.items, texts: dxf.texts, notes: dxf.notes, layers: dxf.layers, reader: READER }, p = project().crs ? null : { ...project(), crs: file.crs };
  await db.write([['disciplines', 'put', nd], ['geometry', 'put', geo], ...(p ? [['projects', 'put', p]] : [])]);
  S.discs = S.discs.map(q => q.id === d.id ? nd : q); if (p) S.projects = S.projects.map(q => q.id === p.id ? p : q); addGeo(d.id, geo); a.summary.removed = a.summary.removed.filter(n => S.geo.get(d.id).idx.has(n)); return a.summary;
}
async function importDxf(d) {
  const [f] = await pickFile('.dxf,.dwg'); if (!f) return; toast('Reading drawing…'); const dxf = await parse(f, p => toast(`Reading drawing… ${p}%`)); toast('Drawing read');
  if (!dxf.items.length) throw new Error('No selectable items were found in this file’s model space.');
  const old = d.file, ex = extent(dxf.items), r = v => v.map(n => n.toLocaleString('en', { maximumFractionDigits: 2 })).join(' to '), crs = h('select', opts(Object.entries(CRS), 'Choose…')), unit = h('select', opts(Object.entries(UNITS), 'Choose…')), rev = h('input'), out = h('div'), nn = dxf.items.filter(i => i.n).length, types = typeRows(dxf.items, d.kinds); let m = null;
  const check = () => { m = null; if (!crs.value || !unit.value) return out.replaceChildren(); const file = { crs: crs.value, unit: +unit.value }, ll = toLL(file.crs, ex.mid[0] * file.unit, ex.mid[1] * file.unit), ok = Number.isFinite(ll.lat) && inQatar(ll), parts = [ok ? h('div.flag.ok', `With these settings the drawing falls in Qatar, near ${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}. Check it against the base map after import.`) : h('div.flag.bad', 'With these settings the drawing does not fall in Qatar. The coordinate system or units are probably wrong, or the drawing uses local coordinates.')];
    if (Number.isFinite(ll.lat)) { m = matchItems(old ? S.geo.get(d.id).items : [], old || file, dxf.items, file); if (old) { const gone = m.gone.filter(i => !i.gone && (!isTag(i) || [...recs(), ...docs()].some(x => has(x, d.id, i.no)))), hit = gone.filter(i => [...recs(), ...docs()].some(x => has(x, d.id, i.no))), mv = m.pairs.filter(p => p.moved > .05).length, k = m.pairs.filter(p => p.old).length;
      parts.push(h('div.flag', h('b', 'Compared with the current file: '), `${k} items keep their ID (${mv} moved), ${m.pairs.length - k} new, ${gone.length} no longer in the drawing.`, h('br'), 'All records, photos and pins stay where they are.'), hit.length > 0 && h('div.flag.bad', h('b', 'Items with linked records that are not in the new file: '), hit.map(i => `${label(info(d.id, i.no))} (${code(d.id, i.no)})`).join(', '), '. Their records are kept and flagged so you can relink them.')); } }
    out.replaceChildren(...parts.filter(Boolean)); };
  if (old && old.name.toLowerCase() === f.name.toLowerCase()) { crs.value = old.crs; unit.value = old.unit; rev.value = old.rev || ''; check(); } // same file again: keep what the user confirmed for it
  crs.onchange = unit.onchange = check;
  dialog(old ? `Replace ${d.name} file` : `Import ${d.name} file`, [h('dl', h('dt', 'File'), h('dd', f.name), h('dt', 'Items'), h('dd', `${dxf.items.length.toLocaleString('en')}, of which ${nn.toLocaleString('en')} have a number or name`), h('dt', 'X range'), h('dd', r(ex.x)), h('dt', 'Y range'), h('dd', r(ex.y)), h('dt', 'Units in file'), h('dd', INSUNITS[dxf.insunits] || 'Not stated')),
    hiddenTypes(dxf.skipped).length > 0 && h('div.flag', 'Cannot be shown: ' + hiddenTypes(dxf.skipped).map(([k, v]) => `${v} × ${k}`).join(', ')), field('Revision', rev, old ? `Current: Rev ${old.rev || '–'}` : null),
    field('Coordinate system', crs, 'Confirm from the drawing notes or the surveyor.' + (old ? ` The current file uses ${CRS[old.crs]}.` : '')), field('Drawing units', unit), out, h('h3', 'What each layer contains'), h('p.mute', `These are suggestions from the layer and block names. Correct any that are wrong. “${NOTE}” is drawn but cannot be selected.`), types.el],
    [['Import', async () => { if (!m) throw new Error('Choose a coordinate system and units that place the drawing on the map.'); const s = await commitFile(d, dxf, { name: f.name, rev: rev.value.trim(), crs: crs.value, unit: +unit.value }, m, types.get()); S.tab = 'map'; render(); fit([d.id]); toast(old ? `Replaced. ${s.kept} items kept their ID, ${s.added} new, ${s.removed.length} removed.` : `${s.added} items imported`); }, 'primary']]);
}
async function restore() {
  const [f] = await pickFile('.zip,application/zip'); if (!f) return; const { info: b, ops } = await readBackup(f), n = S.recs.length;
  if (!await confirmBox('Restore this backup?', `Made ${fdt(b.at)}: ${b.counts.projects} projects, ${b.counts.records} records, ${b.counts.documents} documents, ${b.counts.photos} photos. It replaces everything now on this device${n ? ` (${n} records in ${S.projects.length} projects)` : ''}. It does not merge.`, 'Replace and restore', n ? 'danger' : 'primary')) return;
  await db.write(ops); $('#sheet').hidden = true; formOpen = null; clearSel(); await load(); render(); fit(discs().map(d => d.id)); toast('Backup restored');
}
async function loadSample() {
  toast('Loading sample…'); const p = { id: uid(), name: 'Sample project (fictional)', sample: true, crs: 'EPSG:2932', seq: 4, created: now() }; await db.put('projects', p); S.projects.push(p); S.pid = p.id; await meta('project', p.id); const D = {};
  for (const [n, c, raw, k] of [['Storm water', 'SW', sSW, 0], ['Potable water', 'PW', sPW, 1], ['Roads', 'RD', sRD, 2]]) {
    const d = { id: uid(), pid: p.id, code: c, name: n, color: COLORS[k], showCad: true, showPins: true, hide: {}, next: 1, history: [] }; S.discs.push(d); await db.put('disciplines', d); const dxf = await parse(new Blob([raw])), file = { name: `SAMPLE-${n.replace(' ', '-')}-RevA.dxf`, rev: 'A', crs: 'EPSG:2932', unit: 1 }; await commitFile(d, dxf, file, matchItems([], file, dxf.items, file), Object.fromEntries(Object.keys(dxf.layers).map(l => [l, dxf.items.filter(i => i.l === l)]).filter(x => x[1].length).map(([l, a]) => [l, guessLayer(l, a)]))); D[c] = { id: d.id, f: q => S.geo.get(d.id).items.find(i => i.n === q).no };
  }
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }, rec = (k, type, c, item, desc, party, due, st) => { const s = snap(D[c].id, D[c].f(item)); return { id: uid(), pid: p.id, no: 'R-000' + k, type, ref: '', desc, did: D[c].id, party, due, status: st, closed: st === 'Closed' ? now() : null, remarks: '', ll: toLL(s.crs, s.e, s.n), items: [s], photos: [], created: now() }; };
  const R = [rec(1, 'Observation', 'SW', 'SW-MH-02', 'Sample: debris inside manhole, to be cleaned.', 'Sample Subcontractor A', day(5), 'Open'), rec(2, 'NCR', 'SW', 'SW-MH-05', 'Sample: cover frame damaged.', 'Sample Subcontractor A', day(-3), 'Open'), rec(3, 'Observation', 'PW', 'GV-02', 'Sample: valve marker missing.', 'Sample Subcontractor B', '', 'Open'), rec(4, 'Observation', 'RD', 'LP-04', 'Sample: temporary barrier reinstated.', 'Sample Subcontractor C', day(-10), 'Closed')];
  const doc = (type, ref, rev, title, st, comments, items) => ({ id: uid(), pid: p.id, type, ref, rev, title, status: st, date: day(-14), comments, where: '', items: items.map(([c, n]) => snap(D[c].id, D[c].f(n))), created: now() });
  const O = [doc('MIR', 'SAMPLE-MIR-001', '0', 'Sample manhole covers delivery', 'Sample status', '', [['SW', 'SW-MH-05'], ['SW', 'SW-MH-06']]), doc('Shop drawing', 'SAMPLE-SD-010', 'B', 'Sample manhole details', 'Sample status', '', [['SW', 'SW-MH-05']]), doc('INR', 'SAMPLE-INR-004', '0', 'Sample inspection of manhole', 'Sample status', 'Sample comment: clean the base before re-inspection.', [['SW', 'SW-MH-05']])];
  await db.write([...R.map(r => ['records', 'put', r]), ...O.map(d => ['documents', 'put', d])]); S.recs.push(...R); S.docs.push(...O); S.tab = 'map'; render(); fit(discs().map(d => d.id)); toast('Sample project loaded');
}

// ---------- start ----------
(async () => {
  await db.open(); initMap(); await load(); setBase(); render(); fit(discs().map(d => d.id));
  if (!db.persistent) { $('#banner').hidden = false; $('#banner').textContent = 'Preview only: this window does not allow storage, so nothing you enter will be saved. Open the app in a normal browser window.'; }
  db.onOtherTab(async () => { if (!formOpen) { await load(); render(); } });
  addEventListener('beforeunload', e => { if (formOpen?.dirty) e.preventDefault(); });
  // When a new version takes over, load it at once unless something is being entered.
  if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!formOpen && !document.querySelector('dialog')) location.reload(); else toast('The app was updated. Close and reopen it when you have finished.'); }, { once: true });
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('./sw.js').catch(() => {});
})();
