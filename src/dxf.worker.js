import { decodeDxf, parseDxf } from './dxf.js';
onmessage = e => {
  try { postMessage({ ok: parseDxf(decodeDxf(e.data), p => postMessage({ p })) }); }
  catch (err) { postMessage({ err: err.message || String(err) }); }
};
