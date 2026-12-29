import exifr from 'exifr/dist/lite.esm.js';
export function gps() {
  return new Promise(ok => {
    if (!navigator.geolocation) return ok({ note: 'Device location is not available' });
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: new Date(p.timestamp).toISOString() }),
      e => ok({ note: e.code === 1 ? 'Location permission was not given' : 'No GPS fix was obtained' }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  });
}
async function reduce(file, max) {
  try { const b = await createImageBitmap(file), k = Math.min(1, max / Math.max(b.width, b.height)); if (k === 1 && file.size < 1.5e6) return file;
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
    return await new Promise(ok => c.toBlob(x => ok(x || file), 'image/jpeg', .85)); } catch { return file; }
}
// live: taken now with the camera, so device GPS applies. Gallery photos never get the current position.
export async function readPhoto(file, live, full) {
  if (live && Date.now() - file.lastModified > 120000) live = false; // a computer offers old files here
  let at = new Date(file.lastModified), src = 'file date', g = null;
  if (live) { at = new Date(); src = 'device clock'; }
  else {
    try { const x = await exifr.parse(file, { pick: ['DateTimeOriginal'], gps: false }); if (x?.DateTimeOriginal instanceof Date && !isNaN(x.DateTimeOriginal)) { at = x.DateTimeOriginal; src = 'photo metadata'; } } catch {}
    try { const x = await exifr.gps(file); if (x && Number.isFinite(x.latitude)) g = { lat: x.latitude, lng: x.longitude, note: 'From photo metadata; accuracy not recorded' }; } catch {}
  }
  return { id: crypto.randomUUID(), name: file.name, at: at.toISOString(), atSrc: src, gps: live ? null : g || { note: 'Existing photo: device GPS not applied' }, live, blob: full ? file : await reduce(file, 2048) };
}
