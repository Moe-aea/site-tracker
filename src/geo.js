import proj4 from 'proj4';
// Definitions from the EPSG registry, including the published datum shifts to WGS 84.
const GRID = '+proj=tmerc +lat_0=24.45 +lon_0=51.2166666666667 +k=0.99999 +x_0=200000 +y_0=300000 +ellps=intl +units=m +no_defs ';
proj4.defs('EPSG:2932', GRID + '+towgs84=-119.4248,-303.65872,-11.00061,1.164298,0.174458,1.096259,3.657065');
proj4.defs('EPSG:28600', GRID + '+towgs84=-128.033,-283.697,21.052');
proj4.defs('EPSG:32639', '+proj=utm +zone=39 +datum=WGS84 +units=m +no_defs');
export const CRS = {
  'EPSG:2932': 'QND95 / Qatar National Grid (EPSG:2932)',
  'EPSG:28600': 'Qatar 1974 / Qatar National Grid (EPSG:28600)',
  'EPSG:32639': 'WGS 84 / UTM zone 39N (EPSG:32639)'
};
export const UNITS = { 1: 'Metres', 0.001: 'Millimetres', 0.01: 'Centimetres', 1000: 'Kilometres', 0.3048: 'Feet' };
export const INSUNITS = { 1: 'inches', 2: 'feet', 4: 'millimetres', 5: 'centimetres', 6: 'metres', 7: 'kilometres' };
const cache = {};
const tr = crs => cache[crs] ||= proj4(crs, 'EPSG:4326');
export const toLL = (crs, e, n) => { const [lng, lat] = tr(crs).forward([e, n]); return { lat, lng }; };
export const fromLL = (crs, ll) => { const [e, n] = tr(crs).inverse([ll.lng, ll.lat]); return { e, n }; };
export const merc = ll => { const s = Math.sin(ll.lat * Math.PI / 180); return [ll.lng / 360 + .5, .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
export const unmerc = (x, y) => ({ lng: (x - .5) * 360, lat: 360 / Math.PI * Math.atan(Math.exp((.5 - y) * 2 * Math.PI)) - 90 });
export const EARTH = 40075016.68557849;
export const dist = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371008.8; };
export const inQatar = ll => ll.lat > 24.4 && ll.lat < 26.3 && ll.lng > 50.65 && ll.lng < 51.75;
export function extent(items) {
  const xs = items.map(i => i.a[0]).sort((a, b) => a - b), ys = items.map(i => i.a[1]).sort((a, b) => a - b), q = (v, f) => v[Math.floor((v.length - 1) * f)];
  return { x: [xs[0], xs[xs.length - 1]], y: [ys[0], ys[ys.length - 1]], mid: [q(xs, .5), q(ys, .5)] };
}
