import { icon } from './signs.js';
export function h(tag, props, ...kids) {
  const [t, ...c] = tag.split('.'), e = document.createElement(t || 'div'); if (c.length) e.className = c.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked') e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); 
  if (props && t === 'select' && props.value != null) e.value = props.value; return e;
}
export const $ = s => document.querySelector(s);
let tt; export function toast(m, bad) { const t = $('#toast'); t.textContent = m; try { t.popover = 'manual'; t.hidePopover(); t.showPopover(); } catch {} t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => (t.className = ''), bad ? 7000 : 3500); }
export const guard = f => async (...a) => { try { return await f(...a); } catch (e) { console.warn(e); toast(e?.name === 'QuotaExceededError' ? 'This device is out of storage. Nothing was saved. Free some space and try again.' : e.message || String(e), true); } };
export function dialog(title, body, buttons = []) {
  const d = h('dialog', { 'aria-label': title }); const close = () => { d.close(); d.remove(); };
  d.append(h('header', h('h2', title), h('button.icon', { onclick: close, 'aria-label': 'Close' }, icon('close'))), h('div.body', body), ...(buttons.length ? [h('footer', buttons.map(([t, f, c]) => h('button' + (c ? '.' + c : ''), { onclick: guard(async () => { if (await f?.() !== false) close(); }) }, t)))] : []));
  d.addEventListener('cancel', e => { e.preventDefault(); close(); }); document.body.append(d); d.showModal(); return { d, close };
}
export const confirmBox = (title, msg, yes, cls = 'primary') => new Promise(ok => { const x = dialog(title, h('p', msg), [['Cancel', () => ok(false)], [yes, () => ok(true), cls]]); x.d.addEventListener('close', () => ok(false)); });
export const pickFile = (accept, opts = {}) => new Promise(ok => { const i = h('input', { type: 'file', accept, multiple: opts.multiple, capture: opts.capture, style: 'display:none' }); i.onchange = () => { ok([...i.files]); i.remove(); }; i.oncancel = () => { ok([]); i.remove(); }; document.body.append(i); i.click(); });
export const field = (label, input, hint) => h('label.field', h('span', label), input, hint && h('small', hint));
export const opts = (list, ph) => [ph != null && h('option', { value: '' }, ph), ...list.map(o => Array.isArray(o) ? h('option', { value: o[0] }, o[1]) : h('option', { value: o }, o))];
export function saveFile(blob, name, done) {
  const file = new File([blob], name, { type: blob.type }), kb = blob.size > 1e6 ? (blob.size / 1e6).toFixed(1) + ' MB' : Math.ceil(blob.size / 1e3) + ' kB';
  const dl = () => { const u = URL.createObjectURL(blob), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); done?.(); };
  const b = [['Save file', dl, 'primary']]; if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) b.unshift(['Share or save to…', async () => { try { await navigator.share({ files: [file] }); done?.(); } catch (e) { if (e.name !== 'AbortError') dl(); else return false; } }]);
  dialog('File ready', h('p', h('b', name), h('br'), kb), b);
}
