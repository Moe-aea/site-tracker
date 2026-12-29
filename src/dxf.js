// DXF reader: text -> selectable items + annotation text. Coordinates stay in the file's own units.
export function decodeDxf(buf) {
  const u8 = new Uint8Array(buf);
  const head = new TextDecoder('latin1').decode(u8.subarray(0, 20000));
  if (head.startsWith('AC10')) throw new Error('This is a DWG file. In your CAD software use Save As → DXF (ASCII), then import that.');
  if (head.startsWith('AutoCAD Binary DXF')) throw new Error('This is a binary DXF. Please save it again as an ASCII DXF.');
  const ver = /\$ACADVER\s+1\s+(AC\d+)/.exec(head)?.[1] || '';
  const cp = /\$DWGCODEPAGE\s+3\s+ANSI_(\d+)/i.exec(head)?.[1];
  let enc = 'utf-8';
  if (ver < 'AC1021') enc = cp ? 'windows-' + cp : 'windows-1252';
  let dec; try { dec = new TextDecoder(enc); } catch { dec = new TextDecoder('windows-1252'); }
  return dec.decode(u8);
}

const D2R = Math.PI / 180;
const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
const uni = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const plain = s => uni(s).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '').trim();
const mplain = s => plain(uni(s).replace(/\\P/g, ' ').replace(/\\S([^;^/#]*)[\^/#]([^;]*);/g, '$1/$2').replace(/\\[ACcFfHQTWp][^;\\]*;/g, '').replace(/\\[LlOoKk~]/g, ' ').replace(/\\([{}\\])/g, '$1').replace(/[{}]/g, '')).replace(/\s+/g, ' ');

function arcPts(cx, cy, r, a0, a1) {
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / (7.5 * D2R))), out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  return out;
}
function bulged(v, closed) { // v: [x,y,bulge]
  const out = []; if (!v.length) return out;
  const n = v.length, segs = closed ? n : n - 1;
  out.push(v[0][0], v[0][1]);
  for (let i = 0; i < segs; i++) {
    const [x0, y0, b] = v[i], [x1, y1] = v[(i + 1) % n];
    if (b) {
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (d > 0) {
        const r = d * (1 + b * b) / (4 * b); // signed
        const h = r - b * d / 2, ux = (x1 - x0) / d, uy = (y1 - y0) / d; // centre is left of the chord for positive bulge
        const cx = (x0 + x1) / 2 - uy * h, cy = (y0 + y1) / 2 + ux * h;
        const a0 = Math.atan2(y0 - cy, x0 - cx), p = arcPts(cx, cy, Math.abs(r), a0, a0 + 4 * Math.atan(b));
        for (let k = 2; k < p.length - 2; k++) out.push(p[k]);
      }
    }
    out.push(x1, y1);
  }
  return out;
}
function spline(deg, knots, cp, w) {
  const n = cp.length - 1, lo = knots[deg], hi = knots[n + 1], out = [], steps = Math.min(400, Math.max(16, n * 6));
  for (let s = 0; s <= steps; s++) {
    const u = lo + (hi - lo) * s / steps; let k = deg;
    while (k < n && u >= knots[k + 1]) k++;
    const d = []; for (let j = 0; j <= deg; j++) { const i = j + k - deg, q = w[i] ?? 1; d.push([cp[i][0] * q, cp[i][1] * q, q]); }
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
      const i = j + k - deg, den = knots[i + deg - r + 1] - knots[i], a = den ? (u - knots[i]) / den : 0;
      for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
    }
    out.push(d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]);
  }
  return out;
}

const first = (e, c, def) => { for (const p of e.g) if (p[0] === c) return p[1]; return def; };
const num = (e, c, def = 0) => { const v = first(e, c); const f = v === undefined ? def : parseFloat(v); return Number.isFinite(f) ? f : def; };
const all = (e, c) => e.g.filter(p => p[0] === c).map(p => parseFloat(p[1]));
// Attribute tags accepted as an item's name, best first.
const TAGS = [/^(NAME|ID|ITEM_?ID|ASSET_?ID|TAG|MARK|LABEL)$/i, /(NAME|_?ID|TAG|MARK|LABEL)$/i, /(^|_)(NO|NUM|NUMBER|REF)\.?$/i];

export function parseDxf(text, onProgress = () => {}) {
  const lines = text.split(/\r\n|\n|\r/), N = lines.length - 1;
  let i = 0;
  const code = () => parseInt(lines[i], 10);
  const val = () => lines[i + 1];
  if (!/SECTION/.test(text.slice(0, 5000))) throw new Error('This does not look like a DXF file.');
  const readEnt = () => { // positioned on a 0-code
    const e = { type: val().trim(), g: [] }; i += 2;
    while (i < N && code() !== 0) { e.g.push([code(), lines[i + 1]]); i += 2; }
    return e;
  };
  const readEntities = stop => {
    const list = [];
    while (i < N) {
      if (stop.includes(val().trim())) break;
      const e = readEnt();
      if (e.type === 'POLYLINE' || (e.type === 'INSERT' && num(e, 66) === 1)) {
        e.kids = [];
        while (i < N && val().trim() !== 'SEQEND' && ['VERTEX', 'ATTRIB'].includes(val().trim())) e.kids.push(readEnt());
        if (i < N && val().trim() === 'SEQEND') readEnt();
      }
      list.push(e);
      if (list.length % 5000 === 0) onProgress(Math.round(100 * i / N));
    }
    return list;
  };
  let insunits = null, ents = [], sawEntities = false; const layers = {}, blocks = {};
  while (i < N) {
    if (code() === 0 && val().trim() === 'SECTION') {
      i += 2; const name = val().trim(); i += 2;
      if (name === 'HEADER') {
        while (i < N && !(code() === 0)) { if (code() === 9 && val().trim() === '$INSUNITS') { insunits = parseInt(lines[i + 3], 10); } i += 2; }
      } else if (name === 'TABLES') {
        while (i < N && val().trim() !== 'ENDSEC') {
          if (code() === 0 && val().trim() === 'LAYER') { const e = readEnt(); layers[uni(first(e, 2, '0'))] = { off: num(e, 62, 7) < 0 || !!(num(e, 70) & 1) }; }
          else i += 2;
        }
      } else if (name === 'BLOCKS') {
        while (i < N && val().trim() !== 'ENDSEC') {
          if (code() === 0 && val().trim() === 'BLOCK') {
            const b = readEnt(); b.ents = readEntities(['ENDBLK', 'ENDSEC']); blocks[first(b, 2, '').toUpperCase()] = b;
          } else i += 2;
        }
      } else if (name === 'ENTITIES') { sawEntities = true; ents = readEntities(['ENDSEC']); }
    } else i += 2;
  }
  if (!sawEntities) throw new Error('No drawing entities section was found in this DXF.');

  const skipped = {}, items = [], texts = [];
  const skip = t => { skipped[t] = (skipped[t] || 0) + 1; };
  const tf = (M, p) => { const o = new Array(p.length); for (let k = 0; k < p.length; k += 2) { o[k] = M[0]*p[k]+M[2]*p[k+1]+M[4]; o[k+1] = M[1]*p[k]+M[3]*p[k+1]+M[5]; } return o; };
  const ocs = (e, M) => num(e, 230, 1) < 0 ? mul(M, [-1, 0, 0, 1, 0, 0]) : M;
  const addText = (e, M, layer, attr) => {
    const m = e.type === 'MTEXT' ? M : ocs(e, M), isM = e.type === 'MTEXT';
    const s = isM ? mplain(e.g.filter(p => p[0] === 3).map(p => p[1]).join('') + first(e, 1, '')) : plain(first(e, 1, ''));
    if (!s) return;
    let x = num(e, 10), y = num(e, 20); const j = num(e, 72);
    if (!isM && (j || num(e, attr ? 74 : 73)) && first(e, 11) !== undefined && j !== 3 && j !== 5) { x = num(e, 11); y = num(e, 21); }
    let rot = num(e, 50) * D2R; if (isM && first(e, 11) !== undefined) rot = Math.atan2(num(e, 21), num(e, 11));
    const p = tf(m, [x, y]), dx = m[0]*Math.cos(rot)+m[2]*Math.sin(rot), dy = m[1]*Math.cos(rot)+m[3]*Math.sin(rot);
    const at = isM ? num(e, 71, 1) : 0;
    texts.push({ s, x: p[0], y: p[1], h: num(e, 40, 1) * Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2])), r: Math.atan2(dy, dx), l: layer,
      a: isM ? (at - 1) % 3 : (j === 1 || j === 4 ? 1 : j === 2 ? 2 : 0), v: isM ? (at <= 3 ? 't' : at <= 6 ? 'm' : 'b') : (num(e, attr ? 74 : 73) === 2 || j === 4 ? 'm' : num(e, attr ? 74 : 73) === 3 ? 't' : 'b') });
  };
  // Returns [{p:[x,y,...], c:closed}] or null when the type is not drawable here.
  function geom(e, M, depth, layer) {
    const m = ocs(e, M);
    switch (e.type) {
      case 'LINE': return [{ p: tf(M, [num(e, 10), num(e, 20), num(e, 11), num(e, 21)]) }];
      case 'POINT': return [{ p: tf(M, [num(e, 10), num(e, 20)]) }];
      case 'CIRCLE': return [{ p: tf(m, arcPts(num(e, 10), num(e, 20), num(e, 40), 0, 2 * Math.PI)), c: 1 }];
      case 'ARC': { const a = num(e, 50) * D2R; let b = num(e, 51) * D2R; if (b <= a) b += 2 * Math.PI; return [{ p: tf(m, arcPts(num(e, 10), num(e, 20), num(e, 40), a, b)) }]; }
      case 'ELLIPSE': {
        const cx = num(e, 10), cy = num(e, 20), ax = num(e, 11), ay = num(e, 21), k = num(e, 40, 1) * (num(e, 230, 1) < 0 ? -1 : 1), a = num(e, 41); let b = num(e, 42, 2 * Math.PI); if (b <= a) b += 2 * Math.PI;
        const q = arcPts(0, 0, 1, a, b); return [{ p: tf(mul(M, [ax, ay, -ay * k, ax * k, cx, cy]), q), c: b - a > 6.283 ? 1 : 0 }];
      }
      case 'LWPOLYLINE': {
        const v = []; for (const [c, s] of e.g) { if (c === 10) v.push([parseFloat(s), 0, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = parseFloat(s); else if (c === 42 && v.length) v[v.length - 1][2] = parseFloat(s); }
        const c = num(e, 70) & 1; return v.length ? [{ p: tf(m, bulged(v, c)), c }] : [];
      }
      case 'POLYLINE': {
        const f = num(e, 70); if (f & 80) return null; // meshes
        const v = e.kids.filter(k => !(num(k, 70) & 16)).map(k => [num(k, 10), num(k, 20), num(k, 42)]), c = f & 1;
        return v.length ? [{ p: tf(f & 8 ? M : m, bulged(v, c)), c }] : [];
      }
      case 'SPLINE': {
        const xs = all(e, 10), ys = all(e, 20), kn = all(e, 40), deg = num(e, 71, 3);
        if (xs.length > deg && kn.length === xs.length + deg + 1) return [{ p: tf(M, spline(deg, kn, xs.map((x, k) => [x, ys[k]]), all(e, 41))), c: num(e, 70) & 1 }];
        const fx = all(e, 11), fy = all(e, 21); return fx.length > 1 ? [{ p: tf(M, fx.flatMap((x, k) => [x, fy[k]])) }] : null;
      }
      case 'SOLID': case '3DFACE': case 'TRACE': {
        const q = [10, 11, 12, 13].filter(c => first(e, c) !== undefined).map(c => [num(e, c), num(e, c + 10)]);
        if (e.type !== '3DFACE' && q.length === 4) [q[2], q[3]] = [q[3], q[2]]; q.push(q[0]); return [{ p: tf(e.type === '3DFACE' ? M : m, q.flat()), c: 1 }];
      }
      case 'INSERT': {
        const b = blocks[first(e, 2, '').toUpperCase()]; if (!b) { skip('INSERT (block missing)'); return []; }
        if (depth > 8) return [];
        if (num(b, 70) & 12 && !b.ents.length) { skip('XREF (not bound)'); return []; }
        const out = [], a = num(e, 50) * D2R, sx = num(e, 41, 1), sy = num(e, 42, 1), co = Math.cos(a), si = Math.sin(a);
        const cols = Math.min(200, Math.max(1, num(e, 70, 1))), rows = Math.min(200, Math.max(1, num(e, 71, 1)));
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
          const ox = c * num(e, 44), oy = r * num(e, 45);
          const T = mul(mul(m, [co, si, -si, co, num(e, 10) + ox * co - oy * si, num(e, 20) + ox * si + oy * co]), mul([sx, 0, 0, sy, 0, 0], [1, 0, 0, 1, -num(b, 10), -num(b, 20)]));
          for (const k of b.ents) {
            if (k.type === 'ATTDEF' || num(k, 60)) continue;
            if (k.type === 'TEXT' || k.type === 'MTEXT') { addText(k, T, layer); continue; }
            const g = geom(k, T, depth + 1, layer); if (g) out.push(...g); else skip(k.type + ' (inside block)');
          }
        }
        for (const k of e.kids || []) if (!(num(k, 70) & 1)) addText(k, M, layer, true);
        return out;
      }
      default: return null;
    }
  }
  for (const e of ents) {
    if (num(e, 67) === 1 || num(e, 60)) continue; // paper space / invisible
    const l = uni(first(e, 8, '0'));
    if (e.type === 'TEXT' || e.type === 'MTEXT') { addText(e, I, l); continue; }
    const g = geom(e, I, 0, l);
    if (!g) { skip(e.type); continue; }
    const paths = g.filter(q => q.p.length && q.p.every(Number.isFinite));
    let a;
    if (e.type === 'INSERT') a = tf(ocs(e, I), [num(e, 10), num(e, 20)]);
    if (!paths.length) { if (e.type !== 'INSERT' || !blocks[first(e, 2, '').toUpperCase()]?.ents.length) continue; paths.push({ p: a }); }
    a ||= anchor(paths[0]);
    const it = { t: e.type, l, h: first(e, 5, '').trim(), a, g: paths };
    if (e.type === 'INSERT') {
      it.b = first(e, 2, '');
      const at = {}; for (const k of e.kids || []) { const v = plain(first(k, 1, '')); if (v) at[first(k, 2, '')] = v; }
      const tags = Object.keys(at); if (tags.length) it.at = at;
      let tag; for (const re of TAGS) if ((tag = tags.find(t => re.test(t)))) break;
      if (tag) { it.n = at[tag]; it.nt = tag; }
    }
    items.push(it);
  }
  for (const it of items) if (!layers[it.l]) layers[it.l] = { off: false };
  return { insunits, layers, items, texts, skipped };
}

function anchor({ p, c }) { // centre of closed shapes, mid-length of open ones
  if (c) { let x0 = 1/0, x1 = -1/0, y0 = 1/0, y1 = -1/0; for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k+1]); y1 = Math.max(y1, p[k+1]); } return [(x0+x1)/2, (y0+y1)/2]; }
  let L = 0; for (let k = 2; k < p.length; k += 2) L += Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]);
  let r = L / 2; for (let k = 2; k < p.length; k += 2) { const d = Math.hypot(p[k]-p[k-2], p[k+1]-p[k-1]); if (d && r <= d) return [p[k-2]+(p[k]-p[k-2])*r/d, p[k-1]+(p[k+1]-p[k-1])*r/d]; r -= d; }
  return [p[0], p[1]];
}
