// Import a log: choose columns, check the suggested map items, then save in one step.
import * as db from './db.js'; import { h, toast, guard, dialog, pickFile, field, opts } from './ui.js'; import { CRS, toLL, inQatar } from './geo.js';
import { FIELDS, readLog, findHeader, guessMap, headKey, txt, toDate, ambiguous, buildIndex, findItems, guessStatus, guessType } from './logs.js';
const uid = () => crypto.randomUUID(), now = () => new Date().toISOString(), RECS = ['Observation', 'NCR'], plural = (n, s, p = s + 's') => `${n.toLocaleString('en')} ${n === 1 ? s : p}`;
export async function importLog(app) {
  const { S } = app, [file] = await pickFile('.xlsx,.xlsm,.csv,.xls,text/csv'); if (!file) return; toast('Reading log…');
  const sheets = await readLog(file), saved = S.meta.logMaps || {}, st = { si: Math.max(0, sheets.findIndex(s => guessType(s.name))), type: '', order: '', did: '', again: 'skip', stat: {} };
  const kind = () => RECS.includes(st.type) ? 'record' : 'document', rows = () => sheets[st.si].rows, body = h('div'), F = () => FIELDS[kind()];
  const setSheet = i => { st.si = i; st.type = guessType(sheets[i].name) || guessType(file.name); st.hr = findHeader(rows()); setMap(); };
  const setMap = () => { st.heads = Array.from({ length: Math.max(...rows().map(r => r.length)) }, (_, k) => txt(rows()[st.hr][k])); st.map = st.type ? guessMap(st.heads, kind(), saved[st.type]?.map) : {}; st.stat = {}; };
  const data = () => rows().map((c, k) => ({ c, row: k + 1 })).slice(st.hr + 1), get = (r, f) => st.map[f] == null ? '' : r.c[st.map[f]] ?? '';
  const dateF = () => F().map(f => f[0]).filter(f => ['created', 'due', 'closed', 'date'].includes(f) && st.map[f] != null);
  const useful = r => txt(get(r, 'ref')) || txt(get(r, 'desc')) || txt(get(r, 'title'));
  const draw = () => {
    const sel = (v, list, f, ph, a) => h('select', { value: v ?? '', onchange: e => { f(e.target.value); draw(); }, 'aria-label': a }, opts(list, ph)), smp = k => { const v = data().map(r => txt(r.c[k])).find(Boolean); return v ? `e.g. ${v.slice(0, 60)}` : 'This column is empty'; };
    const cols = st.heads.map((x, k) => [String(k), x || `Column ${k + 1}`]).filter((x, k) => st.heads[k] || data().some(r => txt(r.c[k])));
    const amb = st.type && data().some(r => dateF().some(f => ambiguous(get(r, f)))); st.amb = amb; let vals = [];
    if (st.type && kind() === 'record') { const c = new Map(); for (const r of data()) if (useful(r)) { const s = st.map.status == null ? '(no status column)' : txt(get(r, 'status')) || '(blank)'; c.set(s, (c.get(s) || 0) + 1); } vals = [...c]; for (const [s] of vals) st.stat[s] ??= saved[st.type]?.stat?.[s] || guessStatus(s); }
    body.replaceChildren(...[
      sheets.length > 1 && field('Sheet', sel(st.si, sheets.map((s, k) => [String(k), s.name]), v => setSheet(+v))),
      field('What is this a log of?', sel(st.type, [...RECS, ...app.DOC_TYPES], v => { st.type = v; setMap(); }, 'Choose…')),
      field('Row with the column headings', sel(st.hr, rows().slice(0, 60).map((r, k) => [String(k), `Row ${k + 1}: ${r.map(txt).filter(Boolean).slice(0, 4).join(' | ').slice(0, 70) || '(empty)'}`]), v => { st.hr = +v; setMap(); })),
      ...(st.type ? [h('h3', 'Match your columns'), h('p.mute', 'These are suggestions from your headings. Correct any that are wrong. Columns you do not use here are kept with each entry as notes.'),
        F().map(([f, name]) => h('div.lt', h('span', h('b', name), h('small', st.map[f] == null ? (f === 'item' ? 'Used to find the item on the map' : 'Not used') : smp(st.map[f]))), sel(st.map[f], cols, v => { v === '' ? delete st.map[f] : (st.map[f] = +v); if (f === 'status') st.stat = {}; }, 'Not in my log', name + ' column'))),
        (st.map.e != null || st.map.n != null) && h('div.flag.plain', app.project().crs ? `Coordinates will be read as ${CRS[app.project().crs]}, in metres. If your log uses another grid, set Easting and Northing to “Not in my log”.` : 'Import a drawing first if you want pins from these coordinates. The project has no coordinate system yet.'),
        amb && field('Dates such as 03/04/2026 in this log are', sel(st.order, [['dmy', 'Day first (3 April)'], ['mdy', 'Month first (4 March)']], v => { st.order = v; }, 'Choose…')),
        vals.length > 0 && [h('h3', 'What each status means'), vals.slice(0, 60).map(([s, n]) => h('div.lt', h('span', h('b', s), h('small', plural(n, 'row'))), sel(st.stat[s], ['Open', 'Closed'], v => { st.stat[s] = v; }, 'Choose…', `Status ${s}`))), h('small', 'Overdue is worked out from the due date.')],
        app.discs().length > 0 && field('Discipline', sel(st.did, app.discs().map(d => [d.id, d.name]), v => { st.did = v; }, 'Take it from the log or the linked item')),
        field('Entries already in the app', sel(st.again, [['skip', 'Leave them as they are'], ['update', 'Update them from this log']], v => { st.again = v; }), 'Recognised by type and reference number.')] : [])].flat(9).filter(Boolean));
  };
  setSheet(st.si); draw();
  const w = dialog('Import a log', [h('p', h('b', file.name), h('br'), h('small', 'The file is read on this device only.')), body], [['Check matches', () => {
    if (!st.type) throw new Error('Choose what this is a log of.'); if (st.map.ref == null && (kind() === 'document' || st.map.desc == null)) throw new Error('Choose the reference number column.');
    if (st.amb && !st.order) throw new Error('Choose how dates are written in this log.'); if (kind() === 'record' && Object.entries(st.stat).some(x => !x[1])) throw new Error('Choose Open or Closed for each status.');
    if (new Set(Object.values(st.map)).size < Object.keys(st.map).length) throw new Error('One column is used twice. Choose a different column for one of them.');
    review(); return false;
  }, 'primary']]);
  function review() {
    const K = kind(), all = [], byName = new Map(), pipes = new Map();
    for (const d of app.discs()) { const g = S.geo.get(d.id); if (!g) continue; for (const it of g.items) { if (!app.real(d, it)) continue; const name = S.names.get(d.id + '/' + it.no) || it.n; if (name) all.push({ did: d.id, no: it.no, name }); const e = g.conn.get(it.no); if (e?.[0] && e[1]) pipes.set([d.id, ...[e[0].no, e[1].no].sort((a, b) => a - b)].join('/'), it.no); } byName.set(d.name.toLowerCase(), d.id); byName.set(d.code.toLowerCase(), d.id); }
    const idx = buildIndex(all), was = (K === 'record' ? app.recs() : app.docs()).filter(x => x.type === st.type), taken = new Set(), out = [], bad = { left: 0, blank: 0, date: [], disc: new Set(), pos: 0, join: 0 }, file_ = new Map();
    for (const r of data()) {
      if (!r.c.some(txt)) continue; const ref = txt(get(r, 'ref')); if (!useful(r) || (K === 'document' && !ref)) { bad.left++; continue; }
      const dt = f => { const v = toDate(get(r, f), st.order); if (v === null) { bad.date.push(`row ${r.row}: “${txt(get(r, f))}”`); return ''; } return v; }, dn = txt(get(r, 'disc')), rowDid = byName.get(dn.toLowerCase()); if (dn && !rowDid) bad.disc.add(dn); const did = rowDid || st.did;
      const x = K === 'record' ? { ref, desc: txt(get(r, 'desc')), party: txt(get(r, 'party')), due: dt('due'), created: dt('created'), closed: dt('closed'), remarks: txt(get(r, 'remarks')), status: st.stat[st.map.status == null ? '(no status column)' : txt(get(r, 'status')) || '(blank)'] } : { ref, rev: txt(get(r, 'rev')), title: txt(get(r, 'title')), status: txt(get(r, 'status')), date: dt('date'), comments: txt(get(r, 'comments')), where: txt(get(r, 'where')) };
      if (K === 'record' && x.status !== 'Closed') x.closed = '';
      const same = was.filter(q => !taken.has(q.id) && q.ref === ref && (K === 'record' ? ref || q.desc === x.desc : q.rev === x.rev)), old = same.find(q => q.desc === x.desc) || same[0]; if (old) taken.add(old.id);
      const used = new Set(Object.values(st.map)), extra = {}; st.heads.forEach((n, k) => { const v = txt(r.c[k]); if (v && (!used.has(k) || k === st.map.item || k === st.map.status || k === st.map.disc)) extra[n || `Column ${k + 1}`] = v; });
      let ll = null; const e = parseFloat(txt(get(r, 'e')).replace(/,/g, '')), n = parseFloat(txt(get(r, 'n')).replace(/,/g, '')); if (e && n && app.project().crs) { const p = toLL(app.project().crs, e, n); if (inQatar(p)) ll = { lat: p.lat, lng: p.lng }; else bad.pos++; }
      const m = findItems(get(r, 'item'), K === 'record' ? x.desc : x.title, idx, did), pick = new Map(), offer = [];
      for (const q of m.hits) for (const c of q.cands) { const k = c.did + '/' + c.no; if (offer.some(o => o.k === k)) continue; offer.push({ k, ...c, why: q.exact ? '' : q.dup ? `${q.cands.length} items on the drawing have this number` : `The log says “${q.word}”` }); if (q.exact) pick.set(k, c); }
      if (m.hits.length > 1 && offer.length < 12) for (const a of [...offer]) for (const b of [...offer]) { const no = a.did === b.did && a.no < b.no && pipes.get([a.did, a.no, b.no].join('/')); if (no) offer.push({ k: a.did + '/' + no, did: a.did, no, why: 'Runs between two items in this row' }); }
      if (old) for (const s of old.items) pick.delete(s.did + '/' + s.no);
      const o = { row: r.row, x, did, old, ll, extra, pick, offer, range: m.range, many: m.hits.find(q => q.many), loc: txt(get(r, 'item')) };
      if (K === 'document') { const key = JSON.stringify([ref, x.rev]), f = file_.get(key); if (f) { bad.join++; for (const t of ['title', 'comments']) if (x[t] && !f.x[t].includes(x[t])) f.x[t] += (f.x[t] ? '\n' : '') + x[t]; pick.forEach((v, q) => f.pick.set(q, v)); offer.forEach(q => f.offer.some(z => z.k === q.k) || f.offer.push(q)); f.loc = [...new Set([f.loc, o.loc].filter(Boolean))].join('; '); f.old ||= old; continue; } file_.set(key, o); }
      out.push(o);
    }
    const live = out.filter(o => !o.old || st.again === 'update'), ask = live.filter(o => (o.offer.some(q => !o.pick.has(q.k)) || o.many || o.range) && !(o.old && !o.offer.length)), a = new Set(ask), good = live.filter(o => !a.has(o) && o.pick.size), none = live.filter(o => !a.has(o) && !o.pick.size), cnt = h('p');
    const count = () => { const n = live.filter(o => o.pick.size).length; cnt.textContent = `${plural(live.length, 'row')} will be ${st.again === 'update' && out.some(o => o.old) ? 'imported or updated' : 'imported'}. ${plural(n, 'row')} will be linked to map items.`; };
    const row = o => { const li = h('li.imp'), fill = () => li.replaceChildren(h('b', [o.x.ref, o.x.rev && 'Rev ' + o.x.rev].filter(Boolean).join(' ') || `Row ${o.row}`), o.old ? h('small', 'Already in the app, will be updated') : '', h('span', (o.x.desc || o.x.title || '').slice(0, 160)), o.loc ? h('small', `Location in log: ${o.loc}`) : '', o.range ? h('small', 'This may be a range. Only the numbers written in the row are matched, not those between.') : '', o.many ? h('small', `“${o.many.word}” fits ${o.many.many} items, too many to list. Use Choose item.`) : '',
        ...o.offer.map(q => { const i = app.info(q.did, q.no); return h('label.check', h('input', { type: 'checkbox', checked: o.pick.has(q.k), onchange: e => { e.target.checked ? o.pick.set(q.k, q) : o.pick.delete(q.k); count(); } }), h('span', app.label(i), h('small', [i.kd, i.code, q.why].filter(Boolean).join(', ')))); }),
        h('button.link', { onclick: () => app.pickItem('Link an item', i => { const k = i.d.id + '/' + i.no, q = { k, did: i.d.id, no: i.no, why: 'Chosen by you' }; if (!o.offer.some(z => z.k === k)) o.offer.push(q); o.pick.set(k, q); count(); fill(); }, `${o.x.ref} ${o.loc || (o.x.desc || o.x.title || '').slice(0, 120)}`) }, 'Choose item…')); fill(); return li; };
    const group = (t, note, l, open) => { if (!l.length) return null; const ul = h('ul.list'), more = h('button', { onclick: () => add() }); let k = 0; const add = () => { ul.append(...l.slice(k, k += 50).map(row)); more.hidden = k >= l.length; more.textContent = `Show more (${l.length - k} left)`; }; const d = h('details', { open }, h('summary', `${t} (${l.length})`), h('p.mute', note), ul, more); if (open) add(); else d.addEventListener('toggle', () => { if (d.open && !k) add(); }); return d; };
    const skipped = out.length - live.length, warn = [skipped && `${plural(skipped, 'row')} already in the app, left as they are.`, bad.left && `${plural(bad.left, 'row')} left out: no reference number${K === 'record' ? ' or description' : ''}.`, bad.join && `${plural(bad.join, 'row')} repeat a reference and revision in this log, so they are combined into one entry.`, bad.date.length && `${plural(bad.date.length, 'date')} could not be read and will be blank: ${bad.date.slice(0, 4).join(', ')}${bad.date.length > 4 ? '…' : ''}`, bad.disc.size && `Discipline not in this project: ${[...bad.disc].slice(0, 5).join(', ')}.`, bad.pos && `${plural(bad.pos, 'row')} with coordinates outside Qatar, not used.`].filter(Boolean); count();
    const v = dialog('Check the matches', [cnt, warn.length > 0 && h('div.flag', warn.map(t => h('div', t))), !all.length && h('div.flag.plain', 'No named items on the map yet, so nothing can be matched. You can import now and link items later.'),
      group('Need your choice', 'Tick the correct item. Nothing here is linked unless you tick it.', ask, true), group('Number matches one item', 'Ticked because the full number in your log is on exactly one item. Untick any that are wrong.', good, !ask.length), group('No item found', K === 'record' ? 'These are imported without a pin unless you choose an item. You can add one later.' : 'These are imported without a link unless you choose an item.', none, !ask.length && !good.length)],
      [['Back', null], ['Import', async () => {
        if (!live.length) throw new Error('There is nothing new to import.'); const batch = uid(), at = now(), ops = [], add = [], upd = [], p = { ...app.project() };
        for (const o of live) {
          const items = [...o.pick.values()].map(c => app.snap(c.did, c.no)), s = items[0], pin = o.ll || (s ? (({ lat, lng }) => ({ lat, lng }))(toLL(s.crs, s.e, s.n)) : null), log = { batch, file: file.name, sheet: sheets[st.si].name, row: o.row, at, x: o.extra };
          if (o.old) { const q = structuredClone(o.old); for (const [k, val] of Object.entries(o.x)) if (val && (k !== 'status' || K === 'document' || st.map.status != null)) q[k] = val; if (K === 'record' && q.status !== 'Closed') q.closed = null; for (const i of items) if (!q.items.some(z => z.did === i.did && z.no === i.no)) q.items.push(i); if (K === 'record') { q.ll ||= pin; q.did ||= o.did || s?.did || ''; } q.log = { ...log, batch: q.log?.batch }; q.updated = at; upd.push(q); continue; }
          const base = { id: uid(), pid: S.pid, type: st.type, ...o.x, items, log }; if (K === 'record') { p.seq = (p.seq || 0) + 1; Object.assign(base, { no: 'R-' + String(p.seq).padStart(4, '0'), did: o.did || s?.did || '', ll: pin, photos: [], closed: o.x.closed || null }); } else base.created = at; add.push(base);
        }
        const store = K === 'record' ? 'records' : 'documents'; ops.push(...[...add, ...upd].map(x => [store, 'put', x])); if (K === 'record') ops.push(['projects', 'put', p]); await db.write(ops);
        const list = K === 'record' ? 'recs' : 'docs', u = new Map(upd.map(x => [x.id, x])); S[list] = [...S[list].map(x => u.get(x.id) || x), ...add]; S.projects = S.projects.map(q => q.id === p.id ? p : q);
        await app.meta('logMaps', { ...saved, [st.type]: { map: Object.fromEntries(F().map(([f]) => [f, st.map[f] == null ? '' : headKey(st.heads[st.map[f]])])), stat: st.stat } });
        w.close(); app.done(K, `${plural(add.length, 'entry', 'entries')} added${upd.length ? `, ${upd.length} updated` : ''}`);
      }, 'primary']]); v.d.classList.add('tall');
  }
}
// Imports made on this device, so a wrong one can be taken out again.
export function importList(app) {
  const g = new Map(); for (const x of [...app.recs(), ...app.docs()]) if (x.log?.batch) { const b = g.get(x.log.batch) || { log: x.log, l: [] }; b.l.push(x); g.set(x.log.batch, b); } if (!g.size) return null;
  return [h('h3', 'Imported logs'), h('ul.list', [...g.values()].map(({ log, l }) => h('li.row', h('span.grow', h('b', log.file), h('br'), h('small', `${plural(l.length, 'entry', 'entries')}, ${new Date(log.at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`)), h('button.danger', { onclick: guard(async () => {
    const del = l.filter(x => !x.updated && !x.photos?.length), keep = l.length - del.length; if (!del.length) throw new Error('Every entry from this import has been changed since, so none can be removed together.');
    if (!await app.confirmBox('Remove this import?', `${plural(del.length, 'entry', 'entries')} from “${log.file}” will be permanently deleted from this device.${keep ? ` ${plural(keep, 'entry', 'entries')} changed since the import will stay.` : ''}`, 'Remove', 'danger')) return;
    const ids = new Set(del.map(x => x.id)); await db.write(del.map(x => [x.no ? 'records' : 'documents', 'del', x.id])); app.S.recs = app.S.recs.filter(x => !ids.has(x.id)); app.S.docs = app.S.docs.filter(x => !ids.has(x.id)); app.done('', 'Import removed');
  }) }, 'Remove'))))];
}
