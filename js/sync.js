// Builds the route book from open data:
//   bustimes.org API  - every JMB journey, its stops and times (Traveline / Bus Open Data, Open Government Licence)
//   FOSSGIS Valhalla  - puts each version of a route on the right roads for a bus, with turn names
//   OpenStreetMap     - height, width and weight limits
// It runs on the admin's own phone or computer; drivers only ever download the finished book.
import { decode, encode, simplify, dist, Line, turn, bearing, doublesBack } from './geo.js';
import { metres, tonnes } from './signs.js';
import { iso, signature, checkedLines, useChecked, patchLine, rename, strip, unbinned } from './data.js';

export const OPERATOR = 'NJMT'; // JMB Travel's national operator code
export const VALHALLA = 'https://valhalla1.openstreetmap.de/'; const API = 'https://bustimes.org/api/', OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function tools(over = {}) { return { fetch: (...a) => fetch(...a), wait: sleep, today: new Date(), days: 28, lanes: 4, log: () => { }, stop: () => false, roadWait: 1100, ...over }; }

async function getJson(T, url, tries = 4) {
  for (let n = 1; ; n++) {
    if (T.stop()) throw new Error('Stopped');
    try {
      const r = await T.fetch(url, { headers: { Accept: 'application/json' } });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) throw new Error('busy ' + r.status);
      if (!r.ok) throw Object.assign(new Error(`bustimes.org said no (${r.status})`), { fatal: true });
      return await r.json();
    } catch (e) { if (e.fatal || n >= tries) throw e.fatal ? e : new Error('Could not reach bustimes.org. Check the internet and try again.'); await T.wait(900 * n * n); }
  }
}
async function pages(T, url) { const out = []; while (url) { const d = await getJson(T, url); if (!d) break; out.push(...(d.results || [])); url = d.next ? d.next.replace(/^http:/, 'https:') : null; } return out; }
async function lanes(T, items, n, fn) { let i = 0; const go = async () => { while (i < items.length) { if (T.stop()) throw new Error('Stopped'); const k = i++; await fn(items[k], k); } }; await Promise.all(Array.from({ length: Math.min(n, items.length) }, go)); }

export const mins = t => { if (t == null) return null; const m = String(t).match(/^(?:(\d+) )?(\d+):(\d+)/); return m ? (+m[1] || 0) * 1440 + +m[2] * 60 + +m[3] : null; };
// days when buses rarely run the normal timetable, left out when working out the usual week
const odd = d => { const m = d.getMonth() + 1, n = d.getDate(); if ((m === 12 && n >= 24) || (m === 1 && n <= 4) || (m === 11 && n === 30)) return true; const y = d.getFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, q = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114, e = new Date(y, Math.floor(q / 31) - 1, q % 31 + 1, 12); const g = Math.round((new Date(y, m - 1, n, 12) - e) / 864e5); return g === -2 || g === 1; };

const place = n => (n.split(',')[0] || n).replace(/\s*\((?:at|opp|before|after|near|adj|stance|stand|outside|on)\b.*$/i, '').trim();
const tidy = n => n.replace(/\b(st|st\.) johns\b/i, 'St Johns').replace(/\s+/g, ' ').trim();

// ---- 1. journeys
export async function pull(T) {
  T.log(0, 'Finding JMB routes');
  const services = (await pages(T, `${API}services/?operator=${OPERATOR}&limit=100`)).filter(s => !s.mode || s.mode === 'bus' || s.mode === 'coach');
  if (!services.length) throw new Error('bustimes.org has no JMB routes at the moment.');
  const dates = Array.from({ length: T.days }, (_, i) => new Date(T.today.getFullYear(), T.today.getMonth(), T.today.getDate() + i, 12)), trips = new Map(); let done = 0;
  const note = (list, i) => { for (const t of list) { const id = t.service && t.service.id; if (!id) continue; let r = trips.get(t.id); if (!r) trips.set(t.id, r = { id: t.id, sid: id, start: mins(t.start), end: mins(t.end), head: t.headsign || '', on: new Set() }); r.on.add(i); } };
  await lanes(T, dates, T.lanes, async (d, i) => { note(await pages(T, `${API}trips/?operator=${OPERATOR}&date=${iso(d)}`), i); T.log(.02 + .13 * ++done / dates.length, `Checking days: ${done} of ${dates.length}`); });
  const seen = new Set([...trips.values()].map(t => t.sid)), lost = services.filter(s => !seen.has(s.id)); done = 0;
  await lanes(T, lost.flatMap(s => dates.slice(0, 14).map((d, i) => [s, d, i])), T.lanes, async ([s, d, i]) => { note(await pages(T, `${API}trips/?service=${s.id}&date=${iso(d)}`), i); done++; });
  const want = [...trips.values()].filter(t => services.some(s => s.id === t.sid)); done = 0;
  await lanes(T, want, T.lanes, async t => {
    const d = await getJson(T, `${API}trips/${t.id}/`); done++; if (done % 5 === 0 || done === want.length) T.log(.15 + .45 * done / want.length, `Reading journeys: ${done} of ${want.length}`);
    const rows = d && d.times ? d.times.filter(x => x.stop && x.stop.location) : []; if (rows.length < 2) return; t.head = d.headsign || t.head;
    let last = null; t.stops = rows.map((x, i) => { let m = mins(i ? x.aimed_arrival_time || x.aimed_departure_time : x.aimed_departure_time || x.aimed_arrival_time); if (m != null && last != null) { while (m < last - 720) m += 1440; if (m < last) m = last; } if (m != null) last = m; return { c: x.stop.atco_code || x.stop.location.join(), n: tidy(x.stop.name || 'Bus stop'), p: x.stop.location.map(Number), b: x.stop.bearing, m, track: i && x.track && x.track.length > 1 ? x.track : null }; });
    // fill any stop that has no time of its own
    const S = t.stops, base = S.find(q => q.m != null); if (!base) { S.length = 0; return; } if (S[0].m == null) S[0].m = t.start != null ? t.start % 1440 : base.m;
    for (let i = 1; i < S.length; i++) if (S[i].m == null) { let j = i; while (j < S.length && S[j].m == null) j++; const a = S[i - 1].m, z = j < S.length ? S[j].m : a; for (let k = i; k < j; k++) S[k].m = a + (z - a) * (k - i + 1) / (j - i + 1); }
  });
  return { services, dates, trips: want.filter(t => t.stops && t.stops.length > 1) };
}

// ---- 2. versions of each route
export function sameWay(a, ref) { // does stop list a run the same way as ref?
  let s = 0, prev = null, hits = 0; for (const x of a) { let bi = -1, bd = 380; ref.forEach((y, i) => { const d = dist(x.p, y.p); if (d < bd) { bd = d; bi = i; } }); if (bi < 0) continue; hits++; if (prev != null && bi !== prev) s += Math.sign(bi - prev); prev = bi; }
  if (hits >= 3 && s) return s > 0; const v = l => [l[l.length - 1].p[0] - l[0].p[0], l[l.length - 1].p[1] - l[0].p[1]], p = v(a), q = v(ref); return p[0] * q[0] * .31 + p[1] * q[1] >= 0;
}
export function describe(stops, main) {
  const f = place(stops[0].n), l = place(stops[stops.length - 1].n), mf = place(main[0].n), ml = place(main[main.length - 1].n), has = new Set(main.map(s => s.c)), mine = new Set(stops.map(s => s.c)), loc = a => [...new Set(a.map(s => place(s.n)))];
  const extra = loc(stops.filter(s => !has.has(s.c))).filter(x => !loc(main).includes(x)), miss = loc(main.filter(s => !mine.has(s.c))).filter(x => !loc(stops).includes(x)), bits = []; let name = '';
  const sameStart = stops[0].c === main[0].c || f === mf, sameEnd = stops[stops.length - 1].c === main[main.length - 1].c || l === ml;
  if (!sameEnd) { name = 'To ' + l; bits.push('Finishes at ' + stops[stops.length - 1].n); } if (!sameStart) { name = name || 'From ' + f; bits.push('Starts at ' + stops[0].n); }
  if (extra.length) { if (!name) name = 'Via ' + extra.slice(0, 2).join(' and '); bits.push('Goes by ' + extra.slice(0, 4).join(', ')); }
  if (miss.length && sameStart && sameEnd) { if (!name) name = 'Misses ' + miss.slice(0, 2).join(' and '); bits.push('Does not serve ' + miss.slice(0, 4).join(', ')); }
  if (!name) { const plus = stops.filter(s => !has.has(s.c)).length, less = main.filter(s => !mine.has(s.c)).length; name = plus ? 'Extra stops' : 'Fewer stops'; const d = plus ? stops.find(s => !has.has(s.c)) : main.find(s => !mine.has(s.c)); if (d) bits.push((plus ? 'Also serves ' : 'Misses ') + d.n); if (!plus && !less) name = 'Other version'; }
  return { name, note: bits.join('. ') };
}
// Did this route's timetable change part-way through? Gives the day number the new one starts on.
export function changeDay(dates, normal, list) {
  const kind = d => { const w = (d.getDay() + 6) % 7; return w < 5 ? 0 : w - 4; }, key = t => t.start + '|' + t.stops[0].c + '|' + t.stops[t.stops.length - 1].c, like = (a, b) => { let n = 0; for (const x of b) if (a.has(x)) n++; return n / Math.max(a.size, b.size, 1); }; let old = -1, neu = Infinity, real = false;
  for (const k of [0, 1, 2]) { const idx = dates.map((d, i) => i).filter(i => normal[i] && kind(dates[i]) === k), S = idx.map(i => new Set(list.filter(t => t.on.has(i)).map(key))); for (let j = idx.length - 1; j > 0; j--) { const a = S[j - 1], b = S[j]; if (!b.size || like(a, b) >= .6 || like(S.filter(p => p.size).pop(), b) < .6 || S.slice(0, j - 1).some(p => p.size && like(p, b) >= .6)) continue; if (k || idx.length - j >= 2) { old = Math.max(old, idx[j - 1]); neu = Math.min(neu, idx[j]); if (a.size) real = true; } break; } }
  return neu < Infinity && old < neu ? { day: old + 1, real } : null;
}
export function arrange({ services, dates, trips }) {
  const cals = [], calKey = new Map(), normal = dates.map(d => !odd(d)), useNormal = [0, 1, 2, 3, 4, 5, 6].map(k => dates.some((d, i) => normal[i] && (d.getDay() + 6) % 7 === k));
  const cal = (on, since = 0) => { // since: only count days from the newest timetable towards the usual week
    const bits = dates.map((_, i) => on.has(i) ? '1' : '0').join(''), ck = bits + '|' + since; if (calKey.has(ck)) return calKey.get(ck); let m = 0;
    for (let k = 0; k < 7; k++) { let idx = dates.map((d, i) => i).filter(i => (dates[i].getDay() + 6) % 7 === k && (normal[i] || !useNormal[k])); const newer = idx.filter(i => i >= since); if (newer.length) idx = newer; const hit = idx.filter(i => on.has(i)).length; if (idx.length && hit / idx.length >= .34) m |= 1 << k; }
    cals.push({ m, on: bits }); calKey.set(ck, cals.length - 1); return cals.length - 1;
  };
  const routes = [];
  for (const s of services) {
    const ch = changeDay(dates, normal, trips.filter(t => t.sid === s.id)), since = ch ? ch.day : 0;
    const pats = new Map(); for (const t of trips) if (t.sid === s.id) { const k = t.stops.map(x => x.c).join('>'); if (!pats.has(k)) pats.set(k, { stops: t.stops, trips: [], w: 0, tracks: t.stops.map(x => x.track) }); const p = pats.get(k); p.trips.push(t); p.w += t.on.size; t.stops.forEach((x, i) => { if (!p.tracks[i] && x.track) p.tracks[i] = x.track; }); }
    const list = [...pats.values()].sort((a, b) => b.w - a.w || b.stops.length - a.stops.length), dirs = []; if (!list.length) { routes.push({ id: s.line_name, num: s.line_name, name: s.description || '', src: 'bustimes', dirs: [] }); continue; }
    const A = [], B = []; for (const p of list) (sameWay(p.stops, list[0].stops) ? A : B).push(p);
    for (const g of [A, B]) {
      if (!g.length) continue; const id = dirs.length ? 'b' : 'a', heads = new Map(); for (const p of g) for (const t of p.trips) { const h = (t.head || place(p.stops[p.stops.length - 1].n)).trim(); heads.set(h, (heads.get(h) || 0) + t.on.size); }
      const top = [...heads].sort((a, b) => b[1] - a[1]), to = top.length > 1 && top[1][1] > top[0][1] * .12 ? `${top[0][0]} or ${top[1][0]}` : top[0][0], used = new Set();
      dirs.push({ id, to, from: place(g[0].stops[0].n), vars: g.map((p, i) => {
        const profs = [], pk = new Map(), rows = []; for (const t of p.trips) { const o = t.stops.map(x => Math.round(x.m - t.stops[0].m)), k = o.join(); if (!pk.has(k)) { pk.set(k, profs.length); profs.push(o); } const st = Math.round(t.stops[0].m), row = [st % 1440, pk.get(k), cal(t.on, since)]; if (!rows.some(r => r[0] === row[0] && r[2] === row[2])) rows.push(row); }
        let d = i ? describe(p.stops, g[0].stops) : { name: 'Normal route', note: '' }; if (used.has(d.name)) d = { ...d, name: `${d.name} (${[...'BCDEFGH'][used.size - 1] || i})` }; used.add(d.name);
        return { id: `${s.line_name}${id}${i + 1}`, name: d.name, note: d.note, sig: signature(p.stops.map(x => x.c)), prof: profs, trips: rows.sort((a, b) => a[0] - b[0]), raw: p };
      }) });
    }
    for (const d of dirs) { const o = d.vars.slice(1); if (o.some(v => /^To /.test(v.name))) d.vars[0].name = 'To ' + place(d.vars[0].raw.stops[d.vars[0].raw.stops.length - 1].n); else if (o.some(v => /^From /.test(v.name))) d.vars[0].name = 'From ' + place(d.vars[0].raw.stops[0].n); }
    if (dirs.length === 2) { dirs[0].from = dirs[1].to.split(' or ')[0].length > 3 ? dirs[1].to : dirs[0].from; dirs[1].from = dirs[0].to; }
    routes.push({ id: s.line_name, num: s.line_name, name: s.description || `${dirs[0].from} - ${dirs[0].to}`, src: 'bustimes', ...(ch && ch.real && since ? { next: iso(dates[since]) } : {}), dirs });
  }
  return { routes, cals, from: iso(dates[0]) };
}

// ---- 3. on to the roads
const KINDS = { 9: 'sr', 10: 'r', 11: 'hr', 12: 'u', 13: 'u', 14: 'hl', 15: 'l', 16: 'sl', 18: 'x', 19: 'x', 20: 'x', 21: 'x', 23: 'sr', 24: 'sl', 25: 'm', 37: 'm', 38: 'm' };
async function road(T, path, body) {
  const url = VALHALLA + path, go = h => T.fetch(url, { method: 'POST', body: JSON.stringify(body), headers: h });
  for (let n = 0; n < 3; n++) {
    if (T.stop()) throw new Error('Stopped'); await T.wait(T.roadWait);
    try { let r; try { r = await go({ 'Content-Type': 'application/json', 'X-Client-Id': 'jmb-driver-route-builder' }); } catch { r = await go({}); } if (r.status === 429 || r.status >= 500) { await T.wait(2500 * (n + 1)); continue; } if (!r.ok) return null; return await r.json(); } catch (e) { if (e.message === 'Stopped') throw e; await T.wait(1500); }
  }
  return null;
}
export const COSTING = { costing: 'bus', costing_options: { bus: { height: 3.2, width: 2.55, service_penalty: 5, service_factor: 1, maneuver_penalty: 5, use_living_streets: .6, private_access_penalty: 60 } }, units: 'miles', language: 'en-GB' };
export function readTrip(trip) { // several legs into one line with turns at their distance along it
  let pts = [], man = [], len = 0;
  for (const leg of trip.legs || []) {
    const p = decode(leg.shape, 6), cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + dist(p[i - 1], p[i])); const L = leg.maneuvers || [];
    L.forEach((m, i) => {
      const names = m.begin_street_names || m.street_names || [], nm = names.find(x => !/^[ABM]\d/.test(x)) || names[0] || '', at = len + cum[Math.min(m.begin_shape_index, cum.length - 1)]; let k = KINDS[m.type];
      if (m.type === 26) { const ex = L[i + 1] && L[i + 1].type === 27 ? L[i + 1] : null, a = p[Math.max(0, m.begin_shape_index - 2)], b = p[m.begin_shape_index], e = ex ? ex.begin_shape_index : m.end_shape_index, c = p[Math.min(p.length - 1, e)], d2 = p[Math.min(p.length - 1, e + 2)], t = turn(bearing(c, d2), bearing(a, b)); k = Math.abs(t) > 152 ? 'ru' : t < -42 ? 'rl' : t > 42 ? 'rr' : 'rs'; const n2 = ex ? ex.begin_street_names || ex.street_names || [] : names; man.push([at, k, n2.find(x => !/^[ABM]\d/.test(x)) || n2[0] || '', m.roundabout_exit_count || 0]); return; }
      if (k) man.push([at, k, k === 'm' || k === 'x' ? (names.find(x => /^[AM]\d/.test(x)) || nm) : nm]);
    });
    pts.push(...(pts.length ? p.slice(1) : p)); len += cum[cum.length - 1];
  }
  return { pts, man };
}
export function placeStops(line, stops) { // each stop at its place along the line, in order, even where the line doubles back
  let from = 0; return stops.map((s, i) => { const left = stops.length - 1 - i; if (!i) { const a = line.nearest(s.p, 0, 400); from = a.d < 90 ? a.s : 0; return from; } if (!left) return line.len;
    const crow = dist(stops[i - 1].p, s.p); let best = null; for (let w = crow + 160; ; w = w * 1.8 + 150) { const q = line.nearest(s.p, from + Math.max(0, crow * .55 - 20), Math.min(line.len, from + w)); if (!best || q.d < best.d - 6) best = q; if (best.d < 38 || w > crow * 7 + 2500) break; } from = Math.max(from, best.s); return from; });
}
export function finish(v, pts, man) {
  const slim = simplify(pts, 1.2), full = new Line(pts), line = new Line(slim), k = line.len / (full.len || 1), raw = v.raw.stops, at = placeStops(line, raw);
  v.line = encode(slim); v.len = Math.round(new Line(decode(v.line)).len); v.stops = raw.map((s, i) => [s.n, +s.p[0].toFixed(5), +s.p[1].toFixed(5), Math.round(at[i]), s.c]);
  const o = strange(line, v.stops); if (o) v.look = o;
  if (man) { const m = man.filter(x => x[0] * k > 8 && x[0] * k < line.len - 4 && (x[1] !== 'u' || doublesBack(line, x[0] * k))).map(x => [Math.round(x[0] * k), x[1], x[2] || '', ...(x[3] ? [x[3]] : [])]); v.man = m; } delete v.raw; return v;
}
const dense = (pts, gap = 90) => pts.flatMap((p, i) => { if (!i) return [p]; const a = pts[i - 1], n = Math.floor(dist(a, p) / gap), o = []; for (let k = 1; k <= n; k++) o.push([a[0] + (p[0] - a[0]) * k / (n + 1), a[1] + (p[1] - a[1]) * k / (n + 1)]); o.push(p); return o; }); // long straights need points in between for the matching
async function routeVia(T, stops, opt = {}) { // stop to stop on roads a bus may use
  const out = { legs: [] }; for (let i = 0; i < stops.length - 1; i += 17) {
    const part = stops.slice(i, i + 18), last = part.length - 1; const loc = (s, j) => ({ lat: s.p[1], lon: s.p[0], type: j && j < last ? 'break_through' : 'break', radius: 12, preferred_side: s.b != null || opt.kerb ? 'same' : 'either', ...(s.b != null ? { heading: s.b, heading_tolerance: 60 } : {}) });
    let r = await road(T, 'route', { ...COSTING, locations: part.map(loc) }); if (!r || !r.trip) r = await road(T, 'route', { ...COSTING, locations: part.map((s, j) => ({ lat: s.p[1], lon: s.p[0], type: j && j < last ? 'through' : 'break', radius: 30 })) }); if (!r || !r.trip) return null; out.legs.push(...r.trip.legs);
  } return out;
}
export async function snapPath(T, pts) { return routeVia(T, pts.map(p => ({ p }))).then(t => t ? readTrip(t) : null); } // used by the route editor
// A stop recorded as facing against both the way in and the way out is recorded wrongly, so do not steer by it.
// (Motherwell's Muir Street stop is one: it sent the X5 round the one-way system backwards.)
// Only stops close by count: one kilometres away says nothing about which way the bus faces here.
export const believe = st => st.map((s, i) => { if (s.b == null) return s; const w = [[st[i - 1], s], [s, st[i + 1]]].filter(([a, b]) => { if (!a || !b) return false; const d = dist(a.p, b.p); return d > 25 && d < 900; }).map(([a, b]) => Math.abs(turn(bearing(a.p, b.p), s.b))); return w.length && Math.min(...w) > (w.length === 2 ? 100 : 125) ? { ...s, b: null } : s; });
// Things a bus rarely does, worth a look by someone who knows the road. stops: [name, lon, lat, metres along]
export function strange(line, stops) { const s = oddBit(line, stops); return s && `Have a look after ${stops[s[0]][0]}. ${s[1]}`; }
function oddBit(line, stops) { // [number of the stop before it, what is odd]
  for (let i = 1; i < stops.length; i++) { const a = stops[i - 1], b = stops[i], along = b[3] - a[3]; if (along > dist([a[1], a[2]], [b[1], b[2]]) * 2.6 + 500) return [i - 1, 'It goes a long way round.']; }
  const P = [], H = []; for (let s = 0; s <= line.len; s += 10) { P.push(line.at(s)); H.push(line.heading(s)); }
  for (let i = 0, run = 0; i < P.length; i += 2) { let hit = false; for (let k = i + 15; k < Math.min(P.length, i + 220) && !hit; k++) hit = Math.abs(P[k][1] - P[i][1]) < 1e-4 && Math.abs(turn(H[k], H[i])) < 25 && dist(P[k], P[i]) < 8; run = hit ? run + 1 : 0; if (run === 5) { let k = 0; stops.forEach((x, q) => { if (x[3] <= i * 10) k = q; }); return [k, 'It uses the same road twice.']; } } return null;
}
// A stop recorded just past the turning the bus takes can send the line round the block to reach it. (Bellshill town
// centre did that to the 5.) If leaving out one stop by the odd bit takes the loop away, and the line still goes by that stop, use that.
async function unloop(T, st, pts, man) {
  const see = p => { const l = new Line(p), at = placeStops(l, st); return [l, oddBit(l, st.map((s, i) => [s.n, s.p[0], s.p[1], at[i]]))]; }; let [line, odd] = see(pts);
  for (let go = 0; odd && go < 3; go++) { let best = null; for (let k = Math.max(1, odd[0]); k <= Math.min(st.length - 2, odd[0] + 2); k++) { const r = await routeVia(T, st.filter((_, i) => i !== k)); if (!r) continue; const m = readTrip(r), l = new Line(m.pts); if (l.len < line.len - 120 && l.nearest(st[k].p).d < 45 && (!best || l.len < best.l.len)) best = { m, l }; } if (!best) break; pts = best.m.pts; man = best.m.man; [line, odd] = see(pts); }
  return { pts, man };
}
export async function toRoads(T, v) {
  const st = believe(v.raw.stops), tr = v.raw.tracks, have = tr.filter(Boolean).length; let pts = null;
  if (have >= (st.length - 1) * .98) { pts = []; tr.forEach((t, i) => { const p = t || (i ? [st[i - 1].p, st[i].p] : []); for (const q of p) if (!pts.length || dist(pts[pts.length - 1], q) > .5) pts.push([+q[0], +q[1]]); }); }
  if (pts && pts.length > st.length * 1.6) { // published line: match it to the map to pick up the turns
    const slim = dense(simplify(pts, 2)), r = await road(T, 'trace_route', { ...COSTING, encoded_polyline: encode(slim, 6), shape_match: 'map_snap', trace_options: { search_radius: 35, gps_accuracy: 12 }, directions_type: 'maneuvers' });
    if (r && r.trip) { const m = readTrip(r.trip), a = new Line(pts), b = new Line(m.pts); let off = 0; for (let s = 0; s < a.len; s += 150) off = Math.max(off, b.nearest(a.at(s)).d); if (Math.abs(a.len - b.len) < a.len * .03 + 120 && off < 60) return finish(v, m.pts, m.man); } return finish(v, pts, null);
  }
  const r = await routeVia(T, st); if (r) { const m0 = readTrip(r), m = await unloop(T, st, m0.pts, m0.man), len = new Line(m.pts).len, crow = st.reduce((n, s, i) => i ? n + dist(st[i - 1].p, s.p) : 0, 0); if (len < crow * 2.2 + 800) return finish(v, m.pts, m.man); v.rough = 'Check this one: the roads between stops look too long.'; return finish(v, m.pts, m.man); }
  v.rough = 'Straight lines between stops. Redraw it in Admin.'; return finish(v, st.map(s => s.p), null);
}

// ---- 4. bridges and limits
const RD = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|busway';
export const query = b => { const x = `(${[b[1], b[0], b[3], b[2]].map(n => n.toFixed(3)).join(',')})`; return `[out:json][timeout:120];(way[highway~"^(${RD})$"][~"^max(height|width|weight|weightrating)(:physical|:hgv)?$"~"."]${x};);out tags geom;node[highway=speed_camera]${x};out;`; };
// speed cameras: the spots on the map, once each
export function cameras(els) {
  const out = []; for (const e of els) { const t = e.tags || {}; if (t.highway !== 'speed_camera' || e.lat == null) continue; const m = String(t.maxspeed || '').match(/^(\d+)\s*mph/i), p = [+(+e.lon).toFixed(5), +(+e.lat).toFixed(5)], was = out.find(o => dist(o.p, p) < 45); if (was) { if (!was.v && m) was.v = +m[1]; continue; } out.push({ t: 'c', ...(m ? { v: +m[1] } : {}), k: 'fixed', p, ...(t.name || t.ref ? { n: t.name || t.ref } : {}) }); } return out;
}
// the official ones and the office's own stay; the map fills in the rest
export const mergeCams = (old, neu) => { const keep = (old.cams || []).filter(c => c.mine || c.off); return keep.concat(unbinned(old, neu || []).filter(c => !keep.some(k => dist(k.p, c.p) < 150))); };
export function limits(els) {
  const raw = [];
  for (const e of els) {
    const t = e.tags || {}, g = (e.geometry || []).filter(Boolean).map(p => [p.lon, p.lat]); if (!g.length || /^(parking_aisle|driveway|drive-through|alley)$/.test(t.service || '') || /^(private|no)$/.test(t.access || '') && !/yes|designated/.test((t.bus || '') + (t.psv || ''))) continue;
    const l = new Line(g), mid = g.length > 1 ? l.at(l.len / 2) : g[0], b = g.length > 1 ? Math.round(l.heading(l.len / 2, 15, 15)) : null, n = t.name || t.ref || '', add = (k, v, o, x = {}) => raw.push({ t: k, v: +v.toFixed(2), ...(o ? { o } : {}), p: mid.map(c => +c.toFixed(5)), ...(b != null ? { b } : {}), ...(n ? { n } : {}), ...(t.highway === 'service' ? { minor: 1 } : {}), ...x });
    const h = metres(t.maxheight) || metres(t['maxheight:physical']); if (h && h.v >= 1.5 && h.v < 7) add('h', h.v, h.o); const w = metres(t.maxwidth) || metres(t['maxwidth:physical']); if (w && w.v >= 1.2 && w.v < 6) add('w', w.v, w.o);
    const all = tonnes(t.maxweight) || tonnes(t.maxweightrating), hgv = tonnes(t['maxweight:hgv']) || tonnes(t['maxweightrating:hgv']); const psv = tonnes(t['maxweight:bus']) || tonnes(t['maxweight:psv']), bridge = (t.bridge && t.bridge !== 'no') || /\bbridge\b/i.test(n);
    // Two signs look alike in the data. The lorry one is there for the neighbours and does not count for a bus; the weak bridge one counts for everybody. Only a bridge gets the second kind.
    if (psv && psv < 45) add('g', psv, null, { br: 1 }); else if (all && all < 45) add('g', all, null, /yes|designated/.test((t.bus || '') + (t.psv || '')) || (!bridge && t.hgv === 'no') ? { hgv: 1 } : bridge ? { br: 1 } : { soft: 1 }); else if (hgv && hgv < 45) add('g', hgv, null, { hgv: 1 });
  }
  const out = []; for (const h of raw.sort((a, b) => a.v - b.v)) { if (out.some(o => o.t === h.t && Math.abs(o.v - h.v) < .06 && !!o.hgv === !!h.hgv && !!o.br === !!h.br && dist(o.p, h.p) < 45 && (o.b == null || h.b == null || Math.min(Math.abs(turn(o.b, h.b)), 180 - Math.abs(turn(o.b, h.b))) < 35))) continue; out.push(h); } return out;
}
export async function pullLimits(T, box) {
  T.log(.95, 'Finding low bridges, width and weight limits');
  for (const url of OVERPASS) for (let n = 0; n < 2; n++) { try { const r = await T.fetch(url, { method: 'POST', body: new URLSearchParams({ data: query(box) }) }); if (r.ok) { const d = await r.json(); if (d.elements && !(d.remark && /error|timed out/i.test(d.remark))) return Object.assign(limits(d.elements), { cams: cameras(d.elements) }); } } catch (e) { if (e.message === 'Stopped') throw e; } await T.wait(3000); }
  return null;
}

// ---- all of it, keeping whatever the admin has added or changed
export function merge(old, neu, today = new Date()) {
  const mine = r => r.mine || r.dirs.some(d => d.vars.some(v => v.mine || v.div)), t = iso(today), calOf = i => { const c = (old.cals || [])[i] || { m: 127 }, k = neu.cals.findIndex(x => !x.on && x.m === c.m && (x.sch || 0) === (c.sch || 0)); if (k >= 0) return k; neu.cals.push({ m: c.m, ...(c.sch ? { sch: c.sch } : {}) }); return neu.cals.length - 1; }, bring = v => ({ ...v, trips: (v.trips || []).map(x => [x[0], x[1], calOf(x[2])]) });
  const out = neu.routes.map(r => {
    const o = old.routes.find(x => x.num === r.num); if (!o) return r; if (o.hidden) r.hidden = true; if (o.from) r.from = o.from; if (o.to) r.to = o.to; if (o.hist) r.hist = true;
    if (o.due && o.due > t && !(r.next && Math.abs(new Date(r.next) - new Date(o.due)) < 4 * 864e5)) r.due = o.due; if (!mine(o)) return r;
    for (const od of o.dirs) {
      const nd = r.dirs.find(d => d.to === od.to) || r.dirs.find(d => d.id === od.id); if (!nd) { const keep = od.vars.filter(v => v.mine); if (keep.length) r.dirs.push({ ...od, vars: keep.map(bring) }); continue; }
      for (const ov of od.vars) {
        if (!ov.mine && !ov.div) continue; const i = nd.vars.findIndex(v => ov.sig && v.sig === ov.sig && !ov.div);
        if (i >= 0) { const nv = nd.vars[i]; nd.vars[i] = { ...ov, id: nv.id, prof: nv.prof, trips: nv.trips }; continue; }
        const w = bring(ov); if (w.div) { const b = od.vars.find(v => v.id === w.div.of), m = b && nd.vars.find(v => b.sig ? v.sig === b.sig : v.id === b.id); if (!m) continue; w.div = { ...w.div, of: m.id }; } if (nd.vars.some(v => v.id === w.id)) w.id += 'm'; nd.vars.push(w);
      }
    } return r;
  });
  for (const o of old.routes) if ((mine(o) || o.hist) && !out.some(r => r.num === o.num)) out.push({ ...o, dirs: o.dirs.map(d => ({ ...d, vars: d.vars.map(bring) })) });
  return { ...old, routes: out, cals: neu.cals, from: neu.from };
}
export async function build(T, old, area) {
  strip(old); // diverted copies are made again afterwards
  const data = await pull(T), neu = arrange(data), vars = neu.routes.flatMap(r => r.dirs.flatMap(d => d.vars)), num = new Map(neu.routes.flatMap(r => r.dirs.flatMap(d => d.vars.map(v => [v, r.num])))), known = checkedLines(old); let n = 0;
  for (const v of vars) { T.log(.6 + .34 * n / vars.length, `Putting routes on the map: ${n + 1} of ${vars.length}`); const lines = old.routes.flatMap(r => r.dirs.flatMap(d => d.vars)).filter(o => o.sig && o.sig === v.sig && o.line && !o.rough && !o.div), keep = lines.find(o => o.fix) || lines[0]; if (keep) { v.line = keep.line; v.len = keep.len; v.stops = keep.stops; if (keep.man) v.man = keep.man; if (keep.look) v.look = keep.look; if (keep.fix) v.fix = keep.fix; if (keep.bent) v.bent = keep.bent; delete v.raw; } else if (useChecked(known, num.get(v), v, v.raw.stops.map(s => [s.n, +s.p[0].toFixed(5), +s.p[1].toFixed(5), 0, s.c]))) delete v.raw; else await toRoads(T, v); patchLine(old, v); n++; }
  const ds = merge(old, neu, T.today); rename(ds); const haz = await pullLimits(T, area), own = (old.hazards || []).filter(h => h.mine); ds.hazards = haz ? own.concat(unbinned(old, haz)) : old.hazards || []; const cams = haz ? mergeCams(old, haz.cams) : old.cams; if (cams && cams.length) ds.cams = cams; ds.built = new Date().toISOString(); T.log(1, 'Done');
  return { ds, summary: { routes: neu.routes.length, versions: vars.length, journeys: data.trips.length, limits: haz ? haz.length : null, changes: neu.routes.filter(r => r.next).map(r => `${r.num}, from ${new Date(r.next + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`), kept: ds.routes.filter(r => neu.routes.some(n => n.num === r.num && n.dirs.length) && r.dirs.some(d => d.vars.some(v => v.own && (!v.to || v.to >= iso(T.today))))).map(r => r.num), rough: ds.routes.flatMap(r => r.dirs.flatMap(d => d.vars.filter(v => v.rough || v.look).map(v => `${r.num} to ${d.to}: ${v.name}`))) } };
}
