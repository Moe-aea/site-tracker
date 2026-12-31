// Reads site logs (Excel or CSV) and suggests which map items each row is about. Nothing here saves anything.
export const FIELDS = {
  record: [['ref', 'Reference no.', /\b(ncr|obs|observation|ref|reference|report|sor|serial|sr|s)\b.*\b(no|number|ref|id)\b|^ref(erence)?$|^(ncr|no|id)$/], ['created', 'Date raised', /date.*(rais|issu|open|observ|identif)|(rais|issu|open|observ).*date|^date$/], ['due', 'Due date', /\b(due|target)\b|(required|planned).*(date|by|clos)/], ['closed', 'Date closed', /clos.*date|date.*clos|^closed( on)?$/], ['status', 'Status', /\bstatus\b/], ['desc', 'Description', /desc|detail|finding|non ?conform|subject|title|^observation$/], ['item', 'Item or location', /location|chainage|area|structure|manhole|element|asset|\bmh\b|^items?$|item (id|name|ref)/], ['party', 'Responsible party', /respons|contractor|action by|issued to|assigned/], ['remarks', 'Closing remarks', /remark|comment|corrective/], ['disc', 'Discipline', /discipline|trade/], ['e', 'Easting', /^e$|easting/], ['n', 'Northing', /^n$|northing/]],
  document: [['ref', 'Reference no.', /\b(mir|inr|drawing|dwg|doc|document|submittal|transmittal|ref|reference|serial|sr)\b.*\b(no|number|ref|id)\b|^ref(erence)?$|^(mir|inr|no|id)$/], ['rev', 'Revision', /^rev/], ['date', 'Date', /\bdate\b/], ['status', 'Status', /\bstatus\b|\bcode\b/], ['title', 'Title', /title|desc|subject|material/], ['item', 'Item or location', /location|chainage|area|structure|manhole|element|asset|\bmh\b|^items?$|item (id|name|ref)/], ['comments', 'Consultant comments', /comment|remark/], ['where', 'Where the file is kept', /link|path|folder|file/], ['disc', 'Discipline', /discipline|trade/]]
};
const iso = d => d.toISOString().slice(0, 10), head = s => txt(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const txt = v => v == null ? '' : v instanceof Date ? (isNaN(v) ? '' : iso(v)) : String(v).trim();
const cell = v => { // the value a person sees in the cell
  if (v == null || v instanceof Date || typeof v !== 'object') return v ?? ''; if (v.richText) return v.richText.map(r => r.text).join('');
  if ('result' in v || 'formula' in v || 'sharedFormula' in v) return cell(v.result); if ('text' in v) return cell(v.text); return '';
};
export function parseCsv(s) {
  s = s.replace(/^\uFEFF/, ''); const l0 = s.slice(0, s.search(/[\r\n]|$/)), sep = [',', ';', '\t'].sort((a, b) => l0.split(b).length - l0.split(a).length)[0], rows = [[]]; let f = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c !== '"') f += c; else if (s[i + 1] === '"') { f += c; i++; } else q = false; } else if (c === '"' && !f) q = true; else if (c === sep) { rows.at(-1).push(f); f = ''; } else if (c === '\n') { rows.at(-1).push(f); f = ''; rows.push([]); } else if (c !== '\r') f += c; }
  if (f || rows.at(-1).length) rows.at(-1).push(f); return rows;
}
// Returns sheets as rows of cells; rows[0] is Excel row 1.
export async function readLog(file) {
  const buf = await file.arrayBuffer(), u = new Uint8Array(buf);
  if (u[0] === 0xD0 && u[1] === 0xCF) throw new Error('This is an old .xls file or it has a password. In Excel, use Save As, choose “Excel Workbook (.xlsx)” with no password, then import that file.');
  let sheets;
  if (u[0] === 0x50 && u[1] === 0x4B) {
    const X = (await import('exceljs/dist/exceljs.min.js')).default, wb = new X.Workbook(); try { await wb.xlsx.load(buf); } catch (e) { console.warn(e); throw new Error('This Excel file could not be read. Try saving the sheet as CSV and import that.'); }
    sheets = wb.worksheets.map(w => { const rows = []; w.eachRow((r, n) => { const a = []; r.eachCell((c, k) => { a[k - 1] = cell(c.value); }); rows[n - 1] = a; }); return { name: w.name, rows: Array.from(rows, r => Array.from(r || [], v => v ?? '')) }; });
  } else { let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { s = new TextDecoder('windows-1252').decode(u); } if (s.includes('\0')) throw new Error('Choose an Excel (.xlsx) or CSV file.'); sheets = [{ name: file.name, rows: parseCsv(s) }]; }
  sheets = sheets.filter(s => s.rows.some(r => r.some(txt))); if (!sheets.length) throw new Error('This file has no rows.'); return sheets;
}
export function findHeader(rows) {
  let best = 0, top = 0; const F = [...FIELDS.record, ...FIELDS.document];
  rows.slice(0, 40).forEach((r, i) => { const u = [...new Set(r.map(head).filter(x => x && x.length < 50))], n = u.filter(x => F.some(f => f[2].test(x))).length * 3 + u.length; if (n > top) { top = n; best = i; } }); return best;
}
export function guessMap(headers, kind, saved = {}) {
  const m = {}, used = new Set(), H = headers.map(head), take = (f, i) => { if (i >= 0) { m[f] = i; used.add(i); } };
  for (const [f] of FIELDS[kind]) if (f in saved) take(f, saved[f] ? H.findIndex((x, i) => x && x === saved[f] && !used.has(i)) : -1);
  for (const [f, , re] of FIELDS[kind]) if (!(f in saved)) take(f, H.findIndex((x, i) => x && !used.has(i) && re.test(x))); return m;
}
export const headKey = head;
// ---------- dates ----------
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ymd = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === +d && y > 1990 && y < 2100 ? iso(t) : null; };
const NUM = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?:\s.*)?$/;
export const ambiguous = v => { const q = typeof v === 'string' && NUM.exec(v.trim()); return !!q && +q[1] <= 12 && +q[2] <= 12 && +q[1] !== +q[2]; };
// '' = empty cell, null = could not be read as a date
export function toDate(v, order) {
  if (v instanceof Date) return isNaN(v) ? null : iso(v); if (typeof v === 'number') return v > 32000 && v < 73000 ? iso(new Date(Math.round((v - 25569) * 864e5))) : null;
  const s = txt(v); if (!s || /^(-+|–|n\/?a|nil|tbc|tba)$/i.test(s)) return ''; let q;
  if ((q = /^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:[T\s].*)?$/.exec(s))) return ymd(q[1], q[2], q[3]);
  if ((q = NUM.exec(s))) { const a = +q[1], b = +q[2]; return a > 12 ? ymd(q[3], b, a) : b > 12 ? ymd(q[3], a, b) : a === b ? ymd(q[3], a, b) : order === 'dmy' ? ymd(q[3], b, a) : order === 'mdy' ? ymd(q[3], a, b) : null; }
  if ((q = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.]*([a-z]{3})[a-z]*[\s\-\/.,]*(\d{4}|\d{2})(?:\s.*)?$/i.exec(s))) { const m = MON.indexOf(q[2].toLowerCase()) + 1; return m ? ymd(q[3], m, q[1]) : null; }
  if ((q = /^([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(s))) { const m = MON.indexOf(q[1].toLowerCase()) + 1; return m ? ymd(q[3], m, q[2]) : null; } return null;
}
// ---------- matching ----------
export const canon = s => txt(s).toUpperCase().replace(/[\s_\-\/.\\]+/g, '/').replace(/^\/|\/$/g, '');
const tag = s => /[A-Z]/.test(s) && /\d/.test(s), GRADE = /^(C|K|M|DN|PN|T|Y|H|B|S|R)\d{1,4}$/; // could equally be a concrete grade, pipe size or bar mark
export function buildIndex(items) { // items: {did, no, name}
  const full = new Map(), tail = new Map(), add = (m, k, i) => m.has(k) ? m.get(k).push(i) : m.set(k, [i]);
  for (const i of items) { const c = canon(i.name); if (!c) continue; add(full, c, i); const p = c.split('/'); for (let k = 1; k < p.length; k++) { const t = p.slice(k).join('/'); if (tag(t)) add(tail, t, i); } } return { full, tail };
}
// Whole-number matches are "exact". A number that is only the end of a longer one, or is used by several items, is only ever offered as a choice.
export function findItems(cellText, desc, idx, did) {
  const hits = [], seen = new Set(), put = (word, list, exact) => { const own = did ? list.filter(i => i.did === did) : list, c = own.length ? own : list; if (did && !own.length) exact = false; const k = canon(word); if (seen.has(k)) return; seen.add(k); hits.push(c.length > 8 ? { word, cands: [], many: c.length } : { word, cands: c, exact: exact && c.length === 1, dup: exact && c.length > 1 }); };
  const scan = (raw, loose) => {
    if (loose && idx.full.has(canon(raw))) return put(txt(raw), idx.full.get(canon(raw)), true);
    const w = txt(raw).split(/[\s,;:&+()\[\]"'|]+/).map(x => x.replace(/^[.\-\/]+|[.\-\/]+$/g, '')).filter(Boolean);
    const one = x => { const c = canon(x); if (!tag(c)) return false; if (idx.full.has(c)) { put(x, idx.full.get(c), loose || !GRADE.test(c)); return true; } if (idx.tail.has(c) && (c.includes('/') || loose)) { put(x, idx.tail.get(c), false); return true; } return false; };
    for (let i = 0; i < w.length; i++) { let n = 0; for (const len of [3, 2]) { const s = w.slice(i, i + len); if (s.length === len && tag(canon(s.join(' '))) && idx.full.has(canon(s.join(' '))) && one(s.join(' '))) { n = len; break; } } if (n) { i += n - 1; continue; } if (!one(w[i]) && w[i].includes('/')) w[i].split('/').forEach(one); }
  };
  scan(cellText, true); scan(desc, false);
  return { hits, range: hits.length > 1 && /\b(to|till|until|thru|through|between)\b|\s[-–]\s|~/i.test(txt(cellText) + ' ' + txt(desc)) };
}
export const guessStatus = s => /^(open|opened|pending|in progress|not closed)$/i.test(s) ? (/^open/i.test(s) ? 'Open' : '') : /^closed?( ?out)?$/i.test(s) ? 'Closed' : '';
export const guessType = s => { const w = ' ' + head(s).toUpperCase() + ' '; return / NCRS? /.test(w) ? 'NCR' : / (OBS|OBSERVATIONS?|SORS?) /.test(w) ? 'Observation' : / MIRS? /.test(w) ? 'MIR' : / (SHOP DRAWINGS?|SD) /.test(w) ? 'Shop drawing' : / INRS? /.test(w) ? 'INR' : ''; };
