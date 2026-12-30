// One map, shared by every screen
import { style, picture } from './style.js';
import { register, AREA } from './tiles.js';
import { iconFrom, iconId, check } from './signs.js';
import { prefs } from './store.js';
import { Line, dist } from './geo.js';

const CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a>. Contains OS data © Crown copyright and database right';
const EMPTY = { type: 'FeatureCollection', features: [] };
const keep = {}; let map = null, night = false, readyP = null;
export let failed = '';
export const get = () => map;

// is it dark outside in Lanarkshire?
export function darkNow(d = new Date(), lat = 55.8, lon = -4.1) {
  const r = Math.PI / 180, n = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5), b = 2 * Math.PI * (n - 81) / 364, dec = 23.45 * r * Math.sin(b), eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b), noon = 720 - 4 * lon - eq, c = (Math.sin(-3 * r) - Math.sin(lat * r) * Math.sin(dec)) / (Math.cos(lat * r) * Math.cos(dec)), half = Math.acos(Math.max(-1, Math.min(1, c))) / r * 4, m = d.getUTCHours() * 60 + d.getUTCMinutes(); return m < noon - half || m > noon + half;
}
export const wantNight = () => { const p = prefs.get('light', 'auto'); return p === 'night' || (p === 'auto' && darkNow()); };
const opts = () => ({ flat: prefs.get('flat', false), text: prefs.get('text', 1) > 1 ? 1.15 : 1, credit: CREDIT });

export function start(el) {
  if (readyP) return readyP;
  readyP = new Promise((res, rej) => {
    const gl = window.maplibregl; if (!gl) { failed = 'The map could not load.'; return rej(new Error(failed)); }
    register(gl); night = wantNight(); document.documentElement.dataset.light = night ? 'night' : 'day';
    try {
      map = new gl.Map({ container: el, style: style(night, opts()), bounds: [[-4.30, 55.73], [-3.85, 55.90]], fitBoundsOptions: { padding: 20 }, minZoom: 7.5, maxZoom: 19.5, maxPitch: 70, maxBounds: [[AREA[0] - 1.2, AREA[1] - .7], [AREA[2] + 1.2, AREA[3] + .7]], attributionControl: false, pixelRatio: Math.min(window.devicePixelRatio || 1, 2), fadeDuration: 180, dragRotate: true, touchPitch: true, pitchWithRotate: true, refreshExpiredTiles: false, maxTileCacheZoomLevels: 4 });
    } catch (e) { failed = 'This device cannot draw the map. Try updating its browser.'; return rej(e); }
    map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-left');
    map.on('styleimagemissing', e => {
      if (map.hasImage(e.id)) return; const p = picture(e.id, night); if (p) return map.addImage(e.id, p.img, p.opt); if (e.id.startsWith('sg|')) map.addImage(e.id, iconFrom(e.id), { pixelRatio: 2.4 });
    });
    map.on('error', e => { const m = e && e.error && e.error.message || ''; if (/no tile|map \d|abort|fetch|load failed/i.test(m)) return; console.warn('map', m); });
    map.once('load', () => { for (const k in keep) push(k); res(map); const c = document.querySelector('.maplibregl-ctrl-attrib'); if (c) c.classList.remove('maplibregl-compact-show'); });
  });
  return readyP;
}
function push(k) { const s = map && map.getSource(k); if (s) s.setData(keep[k]); }
export function setData(k, d) { keep[k] = d || EMPTY; if (map && map.isStyleLoaded !== undefined) push(k); }
export function show(id, on) { if (map && map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); hidden[id] = !on; } const hidden = {};
export function relight(force) {
  const n = wantNight(); if (n === night && !force) return; night = n; document.documentElement.dataset.light = n ? 'night' : 'day'; if (!map) return;
  map.once('style.load', again); map.setStyle(style(n, opts()), { diff: false });
}
function again() { for (const k in keep) push(k); for (const id in hidden) if (hidden[id] && map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); }
export const isNight = () => night;

export const lineFc = (pts, props = {}) => ({ type: 'FeatureCollection', features: pts && pts.length > 1 ? [{ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: pts } }] : [] });
export function stopsFc(run, next = -1) { const n = run.stops.length; return { type: 'FeatureCollection', features: run.stops.map(s => ({ type: 'Feature', properties: { n: s.n, i: s.i, next: s.i === next, end: s.i === 0 || s.i === n - 1 }, geometry: { type: 'Point', coordinates: run.line.at(s.s) } })) }; }
// limits that do not apply to a bus are left off, except where all of them are asked for
export function signsFc(list, bus, all) { return { type: 'FeatureCollection', features: list.filter(h => all || h.t === 'n' || check(h, bus) !== 'na').map((h, i) => { const l = h.t === 'n' ? 'ok' : check(h, bus), hot = l === 'no' || h.t === 'n'; return { type: 'Feature', properties: { icon: iconId(h, l), hot, i }, geometry: { type: 'Point', coordinates: h.p } }; }) }; }
// where the buses live: a badge, and the yard in see-through green. It stays on whatever the screen is showing.
let yards = null; const mid = y => { const l = new Line(y.concat([y[0]])).bounds(); return [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2]; };
export function depots(list) { list = list || []; if (list === yards) return; yards = list; setData('depot', { type: 'FeatureCollection', features: list.flatMap(d => { const y = d.yard && d.yard.length > 2 ? d.yard : null; return [...(y ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [y.concat([y[0]])] } }] : []), { type: 'Feature', properties: { n: d.n }, geometry: { type: 'Point', coordinates: y ? mid(y) : d.p } }]; }) }); }
// how much of the map is hidden behind panels, so the middle of the map is the middle of what you can see
export function room(p) { if (map) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0, ...(p || {}) }); }
export function fit(b, pad, o = {}) { if (!map) return; map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad, maxZoom: 16, duration: 700, pitch: 0, bearing: 0, ...o }); }
export const near = (pt, list, px = 34) => { if (!map) return null; let best = null; for (const h of list) { const q = map.project(h.p), d = Math.hypot(q.x - pt.x, q.y - pt.y); if (d < px && (!best || d < best.d)) best = { d, h }; } return best && best.h; };
export { Line, dist };
