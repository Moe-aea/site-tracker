// All data lives in this browser's IndexedDB. If that is unavailable the app runs in memory and says so.
export const STORES = ['projects', 'disciplines', 'geometry', 'records', 'documents', 'names', 'photos', 'meta'];
let db = null; const mem = Object.fromEntries(STORES.map(s => [s, new Map()]));
export let persistent = false;
const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('site-tracker') : null;
export const onOtherTab = f => { if (ch) ch.onmessage = f; };
export async function open() {
  try {
    db = await new Promise((ok, no) => { const r = indexedDB.open('site-tracker', 1); r.onupgradeneeded = () => STORES.forEach(s => r.result.createObjectStore(s, { keyPath: 'id' })); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    db.onversionchange = () => db.close(); persistent = true; navigator.storage?.persist?.();
  } catch { db = null; }
}
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export const all = s => db ? req(db.transaction(s).objectStore(s).getAll()) : Promise.resolve([...mem[s].values()]);
export const keys = s => db ? req(db.transaction(s).objectStore(s).getAllKeys()) : Promise.resolve([...mem[s].keys()]);
export const get = (s, id) => db ? req(db.transaction(s).objectStore(s).get(id)) : Promise.resolve(mem[s].get(id));
// ops: [store, 'put'|'del'|'clear', value] — all succeed or none do.
export function write(ops) {
  if (!db) { for (const [s, op, v] of ops) op === 'put' ? mem[s].set(v.id, structuredClone(v)) : op === 'del' ? mem[s].delete(v) : mem[s].clear(); return Promise.resolve(); }
  if (!ops.length) return Promise.resolve();
  return new Promise((ok, no) => {
    const t = db.transaction([...new Set(ops.map(o => o[0]))], 'readwrite');
    t.oncomplete = () => { ch?.postMessage(1); ok(); }; t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Save was cancelled'));
    try { for (const [s, op, v] of ops) { const o = t.objectStore(s); op === 'put' ? o.put(v) : op === 'del' ? o.delete(v) : o.clear(); } } catch (e) { t.abort(); no(e); }
  });
}
export const put = (s, v) => write([[s, 'put', v]]);
