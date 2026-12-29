// Status is shown as a road sign: shape carries the meaning, colour supports it.
const FACE = {
  Overdue: '<path d="M12.2 2h11.6L33 11.2v11.6L23.8 32H12.2L3 22.8V11.2z" fill="#cf1f1a" stroke="#fff" stroke-width="2"/><path d="M18 9v10" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="18" cy="25" r="2.4" fill="#fff"/>',
  Open: '<rect x="6.2" y="5.2" width="23.6" height="23.6" rx="3" transform="rotate(45 18 17)" fill="#ffc71f" stroke="#1d2227" stroke-width="2"/><circle cx="18" cy="17" r="4.2" fill="#1d2227"/>',
  Closed: '<circle cx="18" cy="17" r="15" fill="#12743b" stroke="#fff" stroke-width="2"/><path d="M11 17.5l5 5 9-10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  move: '<rect x="3" y="2" width="30" height="30" rx="5" fill="#0b4ea2" stroke="#fff" stroke-width="2"/><path d="M18 8v18M9 17h18M15 11l3-3 3 3M15 23l3 3 3-3M12 14l-3 3 3 3M24 14l3 3-3 3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
};
const POST = '<path d="M18 30v20" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M18 30v20" stroke="#1d2227" stroke-width="3" stroke-linecap="round"/>';
export const pinSvg = k => `<svg viewBox="0 0 36 52" aria-hidden="true">${POST}${FACE[k]}</svg>`;
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; }; // fixed drawings only, never user text
export const sign = k => make(`<svg class="sg" viewBox="0 0 36 34" aria-hidden="true">${FACE[k]}</svg>`);
const ICON = {
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', records: '<path d="M12 21v-7M12 2l6 6-6 6-6-6zM8 21h8"/>', docs: '<path d="M6 2h8l4 4v16H6zM14 2v4h4M9 12h6M9 16h6"/>', project: '<path d="M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9z"/>', layers: '<path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>', find: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', locate: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', close: '<path d="M5 5l14 14M19 5L5 19"/>', camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>'
};
export const icon = k => make(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`);
const post = (x, y, s, k) => `<g transform="translate(${x} ${y}) scale(${s}) translate(-18 -50)"><path d="M18 50l26 5" stroke="#0008" stroke-width="3" stroke-linecap="round"/>${POST}${FACE[k]}</g>`;
// A junction seen from above, drawn as a layout, with the three status signs standing on it.
export const scene = () => make(`<svg class="scene" viewBox="0 0 720 560" preserveAspectRatio="xMinYMid slice" role="img" aria-label="Status signs standing on a road layout">
<rect width="720" height="560" fill="#0b4ea2"/><path d="M-20 250L740 150V330L470 366 540 580H290L262 393-20 430z" fill="#083a7a"/>
<g fill="none" stroke="#fff" stroke-width="4"><path d="M-20 250L740 150M-20 430L232 397Q260 393 264 420L286 580M740 330L494 362Q466 366 474 392L534 580"/><path d="M-20 340L740 240M366 384L412 580" stroke="#ffc71f" stroke-width="7" stroke-dasharray="44 30"/></g>
<g fill="none" stroke="#7fb0ea" stroke-width="4"><path d="M-20 205L740 105"/><path d="M-20 480L240 446M560 404L740 380"/></g><g fill="#0b4ea2" stroke="#7fb0ea" stroke-width="4"><circle cx="110" cy="188" r="13"/><circle cx="262" cy="168" r="13"/><circle cx="425" cy="146" r="13"/><circle cx="120" cy="462" r="13"/><circle cx="640" cy="393" r="13"/></g>
${post(425, 148, 2.1, 'Closed')}${post(262, 170, 2.5, 'Open')}${post(122, 464, 4.6, 'Overdue')}</svg>`);
