import { Zip, ZipPassThrough, ZipDeflate, unzipSync, strToU8, strFromU8 } from 'fflate'; import * as db from './db.js';
const TABLES = ['projects', 'disciplines', 'geometry', 'records', 'documents', 'names'];
export async function makeBackup() {
  const parts = []; let end, bad; const done = new Promise((ok, no) => { end = ok; bad = no; });
  const z = new Zip((e, c, last) => { if (e) bad(e); else { parts.push(c); if (last) end(); } });
  const add = (n, u8, pack) => { const f = pack ? new ZipDeflate(n, { level: 6 }) : new ZipPassThrough(n); z.add(f); f.push(u8, true); };
  const counts = {};
  for (const t of TABLES) { const v = await db.all(t); counts[t] = v.length; add(t + '.json', strToU8(JSON.stringify(v)), true); }
  const ids = await db.keys('photos'); counts.photos = ids.length; const index = [];
  for (const id of ids) { const p = await db.get('photos', id); index.push({ id, type: p.blob.type }); add('photos/' + id, new Uint8Array(await p.blob.arrayBuffer())); }
  add('photos.json', strToU8(JSON.stringify(index)), true);
  add('backup.json', strToU8(JSON.stringify({ app: 'site-tracker', version: 1, at: new Date().toISOString(), counts })), true);
  z.end(); await done; return new Blob(parts, { type: 'application/zip' });
}
export async function readBackup(file) {
  let z; try { z = unzipSync(new Uint8Array(await file.arrayBuffer())); } catch { throw new Error('This file is not a readable backup. Your current data has not been changed.'); }
  const j = n => { if (!z[n]) throw new Error(`The backup is incomplete (${n} is missing). Your current data has not been changed.`); return JSON.parse(strFromU8(z[n])); };
  const info = j('backup.json'); if (info.app !== 'site-tracker') throw new Error('This is not a Site Tracker backup.'); if (info.version > 1) throw new Error('This backup was made by a newer version of the app.');
  const ops = [];
  for (const t of TABLES) { const v = j(t + '.json'); if (!Array.isArray(v) || v.length !== info.counts[t]) throw new Error('The backup is damaged. Your current data has not been changed.'); ops.push([t, 'clear'], ...v.map(x => [t, 'put', x])); }
  ops.push(['photos', 'clear']); const ph = j('photos.json'); if (ph.length !== info.counts.photos) throw new Error('The backup is damaged. Your current data has not been changed.');
  for (const p of ph) { const b = z['photos/' + p.id]; if (!b) throw new Error('A photo is missing from the backup. Your current data has not been changed.'); ops.push(['photos', 'put', { id: p.id, blob: new Blob([b], { type: p.type }) }]); }
  return { info, ops };
}
