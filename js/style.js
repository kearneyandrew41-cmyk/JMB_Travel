// The look of the map, day and night. Layer names follow the OpenMapTiles layout, so the same style
// draws the starter map, the live map and the saved map.
const DAY = {
  land: '#edf2e4', town: '#f1efec', works: '#e9e6e6', wood: '#cbe2bb', grass: '#dcebc9', water: '#a6d2f1', build: '#e2ddd8', buildEdge: '#cfc8c1', wall: '#e6e1db',
  mw: '#79a3dc', mwE: '#4d78b4', a: '#f6d47c', aE: '#c79b34', b: '#fbeab4', bE: '#cdb673', road: '#ffffff', roadE: '#cbc7c1', small: '#ffffff', smallE: '#dcd8d2', path: '#cfc8be', rail: '#a8a29b',
  text: '#23201d', halo: '#ffffff', place: '#1c1026', suburb: '#5b5363', shieldMw: '#1f5fae',
  route: '#652d92', routeNext: '#7d3bb3', done: '#b9aec4', casing: '#ffffff', arrow: '#ffffff', stop: '#ffffff', stopEdge: '#652d92', stopText: '#3c1a59', turn: '#1b1026', turnEdge: '#ffffff',
};
const NIGHT = {
  land: '#141a17', town: '#1a1e20', works: '#1d2123', wood: '#17241a', grass: '#18211a', water: '#0d2b42', build: '#23292d', buildEdge: '#2d3439', wall: '#2a3136',
  mw: '#3c608f', mwE: '#0f1a28', a: '#6d5b2b', aE: '#1b170c', b: '#4b4533', bE: '#16140f', road: '#3a4248', roadE: '#101416', small: '#323a40', smallE: '#101416', path: '#2b3236', rail: '#3b4247',
  text: '#dfe6e9', halo: '#101416', place: '#ffffff', suburb: '#a9b4ba', shieldMw: '#2f6bb5',
  route: '#b9dc3f', routeNext: '#d0f04e', done: '#4d5742', casing: '#0c1108', arrow: '#1a2606', stop: '#141a17', stopEdge: '#d0f04e', stopText: '#eaf7c0', turn: '#ffffff', turnEdge: '#0c1108',
};
export const palette = night => night ? NIGHT : DAY;

const w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
const isC = (...c) => ['match', ['get', 'class'], c, true, false];
const ramp = ['==', ['coalesce', ['get', 'ramp'], 0], 1];

export function style(night, opt = {}) {
  const c = palette(night), base = 'base', L = [];
  const add = (id, type, sl, extra) => L.push({ id, type, source: base, 'source-layer': sl, ...extra });
  L.push({ id: 'land', type: 'background', paint: { 'background-color': c.land } });
  add('town', 'fill', 'landuse', { filter: isC('residential', 'suburb', 'neighbourhood'), paint: { 'fill-color': c.town } });
  add('works', 'fill', 'landuse', { filter: isC('commercial', 'industrial', 'retail', 'railway', 'school', 'college', 'university', 'hospital'), paint: { 'fill-color': c.works } });
  add('wood', 'fill', 'landcover', { filter: isC('wood', 'forest'), paint: { 'fill-color': c.wood, 'fill-opacity': 0.8 } });
  add('grass', 'fill', 'landcover', { filter: isC('grass', 'park', 'garden'), paint: { 'fill-color': c.grass, 'fill-opacity': 0.8 } });
  add('park', 'fill', 'park', { paint: { 'fill-color': c.grass, 'fill-opacity': 0.7 } });
  add('pitch', 'fill', 'landuse', { filter: isC('pitch', 'stadium', 'cemetery', 'playground'), paint: { 'fill-color': c.grass } });
  add('water', 'fill', 'water', { filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c.water } });
  add('stream', 'line', 'waterway', { minzoom: 11, filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': c.water, 'line-width': w(11, 0.6, 16, 5) } });
  add('building', 'fill', 'building', { minzoom: 14, maxzoom: opt.flat ? 24 : 15.3, paint: { 'fill-color': c.build, 'fill-outline-color': c.buildEdge, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 1] } });
  add('rail', 'line', 'transportation', { minzoom: 11, filter: isC('rail', 'transit'), paint: { 'line-color': c.rail, 'line-width': w(11, 0.6, 17, 3), 'line-dasharray': [4, 2] } });
  const roads = [ // class filter, min zoom, casing, fill, width stops
    ['path', isC('path', 'track'), 15, null, c.path, [15, 0.8, 18, 3]],
    ['service', isC('service', 'track'), 14, c.smallE, c.small, [14, 0.8, 16, 3.4, 18, 10]],
    ['minor', isC('minor', 'minor_construction', 'busway', 'bus_guideway', 'raceway'), 12.6, c.roadE, c.road, [12.6, 0.7, 14, 2.6, 16, 9, 18, 26]],
    ['tertiary', isC('tertiary'), 10.6, c.roadE, c.road, [10.6, 0.7, 13, 2.8, 16, 11, 18, 30]],
    ['secondary', isC('secondary'), 9.4, c.bE, c.b, [9.4, 0.8, 13, 3.6, 16, 13, 18, 34]],
    ['primary', isC('primary', 'trunk'), 7, c.aE, c.a, [7, 0.7, 11, 2.4, 13, 4.6, 16, 15, 18, 38]],
    ['motorway', isC('motorway'), 5, c.mwE, c.mw, [5, 0.8, 9, 2, 12, 4.6, 14, 8, 16, 17, 18, 42]],
  ];
  const scale = (st, k, plus = 0) => w(...st.flatMap((v, i) => i % 2 ? [['*', ['case', ramp, 0.62, 1], v * k + plus]] : [v]));
  for (const [id, f, mz, edge, , st] of roads) if (edge) add(id + '-edge', 'line', 'transportation', { minzoom: Math.max(mz, id === 'motorway' ? 7 : 11.5), filter: f, layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': edge, 'line-width': scale(st, 1.06, 1.5), 'line-opacity': ['match', ['get', 'brunnel'], 'tunnel', 0.35, 1] } });
  for (const [id, f, mz, , fill, st] of roads) add(id, 'line', 'transportation', { minzoom: mz, filter: f, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': fill, 'line-width': scale(st, 1), 'line-opacity': ['match', ['get', 'brunnel'], 'tunnel', 0.5, 1] } });
  if (!opt.flat) add('building3d', 'fill-extrusion', 'building', {
    minzoom: 15, filter: ['!=', ['get', 'hide_3d'], true], paint: {
      'fill-extrusion-color': c.wall, 'fill-extrusion-opacity': night ? 0.75 : 0.6, 'fill-extrusion-vertical-gradient': true,
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.6, ['min', ['coalesce', ['get', 'render_height'], 6], 60]], 'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.6, ['coalesce', ['get', 'render_min_height'], 0]],
    },
  });
  // --- the app's own layers sit here: route, stops, next turn
  const none = { type: 'FeatureCollection', features: [] }, own = {};
  for (const s of ['depot', 'stops', 'signs', 'turn', 'shut', 'draft', 'draftpts', 'guide', 'network', 'done', 'ahead', 'arrows']) own[s] = { type: 'geojson', data: none };
  own.route = { type: 'geojson', data: none, lineMetrics: true, tolerance: 0.15 };
  const o = (id, type, source, extra) => L.push({ id, type, source, ...extra });
  const rw = k => w(9, 3.4 * k, 12, 5.4 * k, 14, 9 * k, 16, 16 * k, 18, 32 * k, 20, 56 * k);
  o('network-line', 'line', 'network', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.route, 'line-width': w(9, 1.6, 13, 3.4, 17, 8), 'line-opacity': 0.5 } });
  o('depot-fill', 'fill', 'depot', { minzoom: 11, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#32b44a', 'fill-opacity': night ? .3 : .28 } });
  o('depot-edge', 'line', 'depot', { minzoom: 11, filter: ['==', ['geometry-type'], 'Polygon'], layout: { 'line-join': 'round' }, paint: { 'line-color': night ? '#6fe085' : '#14692b', 'line-opacity': .75, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, 3] } });
  o('route-edge', 'line', 'route', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': rw(1.42) } });
  o('route-line', 'line', 'route', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.route, 'line-width': rw(1) } });
  o('shut-line', 'line', 'shut', { layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': night ? '#59616b' : '#aaa3b5', 'line-width': rw(1.06) } });
  o('shut-dash', 'line', 'shut', { layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': night ? '#2b3036' : '#ffffff', 'line-width': rw(.5), 'line-dasharray': [1.6, 1.6] } });
  o('done-line', 'line', 'done', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.done, 'line-width': rw(1.02) } });
  o('ahead-edge', 'line', 'ahead', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': rw(1.42) } });
  o('ahead-line', 'line', 'ahead', { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.routeNext, 'line-width': rw(1.04) } });
  o('arrow-pts', 'symbol', 'arrows', { minzoom: 14, layout: { 'icon-image': 'chevron', 'icon-size': ['interpolate', ['exponential', 1.5], ['zoom'], 14, 0.36, 16, 0.62, 18, 1.25], 'icon-rotate': ['-', ['get', 'b'], 90], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map' } });
  o('route-arrows', 'symbol', 'route', { minzoom: 13, layout: { 'symbol-placement': 'line', 'symbol-spacing': 95, 'icon-image': 'chevron', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.4, 16, 0.62, 18, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-keep-upright': false } });
  o('guide-line', 'line', 'guide', { layout: { 'line-cap': 'round' }, paint: { 'line-color': night ? '#ff9ccb' : '#c4176f', 'line-width': 5, 'line-dasharray': [0.2, 1.9] } });
  o('stop-dot', 'circle', 'stops', { minzoom: 11.5, paint: { 'circle-pitch-alignment': 'map', 'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], 11.5, ['case', ['get', 'end'], 6, 1.8], 14, ['case', ['get', 'end'], 8, 4], 17, ['case', ['get', 'next'], 13, 9], 19, ['case', ['get', 'next'], 24, 17]], 'circle-color': ['case', ['get', 'next'], '#f852a2', c.stop], 'circle-stroke-color': c.stopEdge, 'circle-opacity': ['case', ['==', ['get', 'gone'], true], .3, 1], 'circle-stroke-opacity': ['case', ['==', ['get', 'gone'], true], .3, 1], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.2, 14, 2.4, 17, 4] } });
  o('turn-edge', 'line', 'turn', { minzoom: 14, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': c.turnEdge, 'line-width': rw(0.86) } });
  o('turn-line', 'line', 'turn', { minzoom: 14, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': c.turn, 'line-width': rw(0.56) } });
  o('turn-head', 'symbol', 'turn', { minzoom: 14, filter: ['==', ['geometry-type'], 'Point'], layout: { 'icon-image': 'turnhead', 'icon-size': ['interpolate', ['exponential', 1.5], ['zoom'], 14, 0.34, 16, 0.6, 18, 1.15], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  const pull = ['has', 'dir'], held = k => ['case', ['==', ['get', 'wait'], true], .5, k];
  o('pull-edge', 'line', 'draft', { filter: pull, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': rw(1.5), 'line-opacity': held(1) } });
  o('pull-line', 'line', 'draft', { filter: pull, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d81b78', 'line-width': rw(1.08), 'line-opacity': held(1) } });
  o('pull-arrows', 'symbol', 'draft', { filter: ['all', pull, ['!=', ['get', 'wait'], true]], minzoom: 13, layout: { 'symbol-placement': 'line', 'symbol-spacing': 95, 'icon-image': 'chevron', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.4, 16, 0.62, 18, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-keep-upright': false } });
  o('draft-edge', 'line', 'draft', { filter: ['!', pull], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 11 } });
  o('draft-line', 'line', 'draft', { filter: ['!', pull], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d81b78', 'line-width': 7 } });
  o('draft-pt', 'circle', 'draftpts', { paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.5, ['case', ['has', 'pin'], ['case', ['get', 'on'], 14, 7], ['has', 'end'], 6, ['has', 'no'], 7, ['get', 'on'], 11, 8], 14, ['case', ['has', 'pin'], ['case', ['get', 'on'], 16, 11], ['has', 'end'], 9, ['has', 'no'], ['case', ['get', 'on'], 13, 10], ['get', 'on'], 11, 8]], 'circle-color': ['case', ['any', ['get', 'stop'], ['has', 'pin']], '#ffffff', ['has', 'end'], '#652d92', ['has', 'no'], '#c8102e', '#d81b78'], 'circle-stroke-color': ['case', ['get', 'stop'], '#652d92', ['has', 'pin'], '#d81b78', '#ffffff'], 'circle-stroke-width': ['case', ['has', 'pin'], 5, 3.5] } });
  // --- words
  const txt = (size, bold, col = c.text, halo = 1.6) => [{ 'text-font': [bold ? 'JMB Bold' : 'JMB Medium'], 'text-size': size }, { 'text-color': col, 'text-halo-color': c.halo, 'text-halo-width': halo }];
  { const [l, p] = txt(15 * (opt.text || 1), true, night ? '#ffffff' : '#652d92', 2.4); o('draft-name', 'symbol', 'draftpts', { filter: ['has', 't'], minzoom: 12.5, layout: { ...l, 'text-field': ['get', 't'], 'text-anchor': ['case', ['has', 'low'], 'top', 'bottom'], 'text-offset': ['case', ['has', 'low'], ['literal', [0, .8]], ['literal', [0, -.8]]], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { ...p, 'text-color': ['case', ['has', 'no'], night ? '#ff8a8a' : '#b00d24', p['text-color']] } }); }
  const name = ['coalesce', ['get', 'name'], ['get', 'name:latin'], '']; const big = opt.text || 1;
  { const [l, p] = txt(['interpolate', ['linear'], ['zoom'], 13, 11.5 * big, 16, 14.5 * big, 18, 19 * big], false);
    add('road-name', 'symbol', 'transportation_name', { minzoom: 12.8, filter: ['all', ['has', 'name'], ['!', isC('path', 'track', 'rail', 'ferry', 'service')]], layout: { ...l, 'symbol-placement': 'line', 'text-field': name, 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport', 'symbol-spacing': 280, 'text-max-angle': 35, 'text-padding': 4 }, paint: p }); }
  { const shield = cl => ({ 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'ref'], 'text-font': ['JMB Bold'], 'text-size': 13 * big, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'icon-image': cl, 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 2, 5], 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'text-padding': 12 });
    const ok = ['all', ['has', 'ref'], ['<=', ['length', ['to-string', ['get', 'ref']]], 7]];
    add('ref-b', 'symbol', 'transportation_name', { minzoom: 11.5, filter: ['all', ok, isC('secondary')], layout: shield('sh-b'), paint: { 'text-color': '#1b1b1b' } });
    add('ref-a', 'symbol', 'transportation_name', { minzoom: 9.5, filter: ['all', ok, isC('primary', 'trunk')], layout: shield('sh-a'), paint: { 'text-color': '#ffe04a' } });
    add('ref-m', 'symbol', 'transportation_name', { minzoom: 7, filter: ['all', ok, isC('motorway')], layout: shield('sh-m'), paint: { 'text-color': '#ffffff' } }); }
  { const [l, p] = txt(['interpolate', ['linear'], ['zoom'], 15, 12 * big, 18, 17 * big], true, c.stopText, 2);
    o('stop-name', 'symbol', 'stops', { minzoom: 15.2, layout: { ...l, 'text-field': ['get', 'n'], 'text-anchor': 'left', 'text-offset': [1.1, 0], 'text-justify': 'left', 'text-max-width': 11, 'text-optional': true, 'symbol-sort-key': ['case', ['get', 'next'], 0, 1] }, paint: p }); }
  { const [l, p] = txt(['interpolate', ['linear'], ['zoom'], 11, 11 * big, 14, 15 * big], false, c.suburb);
    add('suburb', 'symbol', 'place', { minzoom: 11, maxzoom: 16, filter: isC('suburb', 'quarter', 'neighbourhood', 'hamlet', 'village'), layout: { ...l, 'text-field': name, 'text-max-width': 8, 'text-padding': 8 }, paint: p }); }
  { const [l, p] = txt(['interpolate', ['linear'], ['zoom'], 8, ['match', ['get', 'class'], 'city', 16 * big, 11.5 * big], 13, ['match', ['get', 'class'], 'city', 24 * big, 18 * big]], true, c.place, 2);
    add('town-name', 'symbol', 'place', { minzoom: 7, maxzoom: 15, filter: isC('city', 'town'), layout: { ...l, 'text-field': name, 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 9], 'text-padding': 6 }, paint: p }); }
  { const [l, p] = txt(['interpolate', ['linear'], ['zoom'], 11, 12 * big, 16, 16 * big], true, night ? '#a5f0b3' : '#0d4f1f', 2.2);
    o('depot-pin', 'symbol', 'depot', { minzoom: 8.5, filter: ['==', ['geometry-type'], 'Point'], layout: { ...l, 'icon-image': 'depot', 'icon-size': ['interpolate', ['linear'], ['zoom'], 8.5, .42, 12, .62, 16, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['step', ['zoom'], '', 11.5, ['get', 'n']], 'text-anchor': 'top', 'text-offset': [0, 1.45], 'text-max-width': 9, 'text-optional': true }, paint: p }); }
  o('signs', 'symbol', 'signs', { minzoom: 10, layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'hot'], 0.55, 0.3], 13, ['case', ['get', 'hot'], 0.8, 0.5], 16, ['case', ['get', 'hot'], 1.15, 0.85], 18, ['case', ['get', 'hot'], 1.4, 1.1]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-anchor': 'center', 'symbol-sort-key': ['case', ['get', 'hot'], 2, 1] } });
  return { version: 8, glyphs: 'jmb://font/{fontstack}/{range}.pbf', sources: { base: { type: 'vector', tiles: ['jmb://tile/{z}/{x}/{y}'], minzoom: 6, maxzoom: 14, attribution: opt.credit || '' }, ...own }, layers: L, transition: { duration: 0 } };
}

// small pictures the style asks for
export function picture(id, night) {
  const c = palette(night), cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true });
  if (id === 'chevron') { cv.width = cv.height = 48; x.strokeStyle = c.arrow; x.lineWidth = 7; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(16, 10); x.lineTo(32, 24); x.lineTo(16, 38); x.stroke(); return { img: x.getImageData(0, 0, 48, 48), opt: { pixelRatio: 2 } }; }
  if (id === 'turnhead') { cv.width = cv.height = 96; x.fillStyle = c.turn; x.strokeStyle = c.turnEdge; x.lineWidth = 7; x.lineJoin = 'round'; x.beginPath(); x.moveTo(48, 10); x.lineTo(84, 62); x.lineTo(12, 62); x.closePath(); x.stroke(); x.fill(); return { img: x.getImageData(0, 0, 96, 96), opt: { pixelRatio: 2 } }; }
  if (id === 'depot') { // a bus in a green badge
    cv.width = cv.height = 88; const rr = (a, b, w, k, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + k, r); x.arcTo(a + w, b + k, a, b + k, r); x.arcTo(a, b + k, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    rr(4, 4, 80, 80, 20); x.fillStyle = '#14692b'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); x.fillStyle = '#fff'; rr(23, 18, 42, 46, 8); x.fill(); x.fillRect(27, 60, 9, 11); x.fillRect(52, 60, 9, 11); x.fillStyle = '#14692b'; rr(28, 24, 32, 19, 3); x.fill(); for (const q of [32, 56]) { x.beginPath(); x.arc(q, 53, 3.6, 0, 7); x.fill(); }
    return { img: x.getImageData(0, 0, 88, 88), opt: { pixelRatio: 2 } };
  }
  if (id.startsWith('sh-')) { // road number plates that stretch to fit
    const f = { 'sh-m': [c.shieldMw, '#ffffff'], 'sh-a': ['#0b6b3a', '#ffffff'], 'sh-b': ['#ffffff', '#4a4a4a'] }[id]; cv.width = cv.height = 40; const r = 9, b = 3;
    x.beginPath(); x.moveTo(b + r, b); x.arcTo(40 - b, b, 40 - b, 40 - b, r); x.arcTo(40 - b, 40 - b, b, 40 - b, r); x.arcTo(b, 40 - b, b, b, r); x.arcTo(b, b, 40 - b, b, r); x.closePath(); x.fillStyle = f[0]; x.fill(); x.strokeStyle = f[1]; x.lineWidth = 2.5; x.stroke();
    return { img: x.getImageData(0, 0, 40, 40), opt: { pixelRatio: 2, stretchX: [[14, 26]], stretchY: [[14, 26]], content: [6, 6, 34, 34] } };
  }
  return null;
}
