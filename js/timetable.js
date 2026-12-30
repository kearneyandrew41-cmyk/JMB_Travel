// Timetables: reading ones that were typed, pasted or copied from a photo, and turning them into journeys.
// No screen code in here, so it can be tested on its own.
import { Line, decode, encode, dist } from './geo.js';
import { hm, mask, versionsOn } from './data.js';
import { describe } from './sync.js';

// ---- reading
// "07:15", "7.15", "0715", "715", "7.15pm" to minutes after midnight
export function clock(w) {
  const m = String(w == null ? '' : w).trim().match(/^(\d{1,2})(?:[:.](\d{2})(?::\d{2})?|(\d{2}))\s?([ap]m)?[a-z*#†]{0,2}$/i); if (!m) return null;
  let h = +m[1]; const n = +(m[2] || m[3]); if (n > 59 || h > 28) return null; if (m[4]) { h = h % 12 + (/p/i.test(m[4]) ? 12 : 0); } return h * 60 + n;
}
const DAY = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export function daysIn(s) { // "Monday to Friday", "Sat & Sun", "Fridays only", "Daily" to a set of days, or null
  const t = s.toLowerCase(); const sch = /school\s*holiday|non[- ]?school|nsch/.test(t) ? 2 : /school\s*day|schooldays|term[- ]?time|\bsch\b/.test(t) ? 1 : 0;
  if (/\bdaily\b|every\s*day|seven days|7 days/.test(t)) return { m: 127, sch }; if (/\bweekdays?\b|\bm\s*-\s*f\b|\bmf\b/.test(t)) return { m: 31, sch }; if (/\bweekends?\b/.test(t)) return { m: 96, sch };
  const hit = [...t.matchAll(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*/g)].map(x => ({ d: DAY.indexOf(x[1]), at: x.index, end: x.index + x[0].length })); if (!hit.length) return sch ? { m: 31, sch } : null;
  let m = 0; hit.forEach((x, i) => { m |= 1 << x.d; const p = hit[i - 1]; if (p && /^\s*(to|-|–|—|until|till|thru|through)\s*$/.test(t.slice(p.end, x.at))) for (let k = p.d; k !== x.d; k = (k + 1) % 7) m |= 1 << k; }); return { m, sch };
}
const FILL = /^(then|and|at|these|the|same|mins?|minutes?|past|each|every|hour|until|till|to|approx|approximately|about)[.,:]?$/i, GAP = /^(?:[-–—.·…~_=]+|x|n\/a)$/i;
const NOTIME = /^(service|route|bus|journey|operator|notes?|codes?|days?|no|number|vehicle)\b/i;
function items(tok, short) { // one cell
  if (tok === '' || GAP.test(tok)) return null; if (/^[\doOlI]{1,2}[:.]?[\doOlI]{2}$/.test(tok) && /\d.*\d/.test(tok)) tok = tok.replace(/[oO]/g, '0').replace(/[lI]/g, '1'); const e = tok.match(/^⟦E(\d+)⟧$/); if (e) return { every: +e[1] }; if (/^:?\d{2}$/.test(tok)) return { m: +tok.replace(':', '') };
  if (/^\d{3}$/.test(tok) && !short) return undefined; const c = clock(tok); return c == null ? undefined : c;
}
const phrases = l => l.replace(/(?:(?:and|then)\s+)?(?:at\s+least\s+)?(?:every\s+(\d{1,3})\s*(?:mins?|minutes?)?\.?|(every\s+hour|hourly)|(every\s+half[- ]?hour|half[- ]?hourly))(?:\s*(?:until|till))?/gi, (_, n, h, f) => ` ⟦E${n || (h ? 60 : f ? 30 : 0)}⟧ `);

// Text to sections: { head, days, rows: [name], cols: [[minutes or null]], codes, guessed, open }
export function readTimetable(text) {
  const short = !/(^|[\s|,])(0\d{3}|\d{1,2}[:.]\d{2})(?=$|[\s|,a-z*#])/im.test(text), out = []; let cur = null, head = '', days = null, names = [], codes = null;
  const begin = () => { cur = { head, days, raw: [], codes }; out.push(cur); }, fresh = () => { if (cur && cur.raw.length) cur = null; names = []; codes = null; };
  for (let line of text.replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n')) {
    line = phrases(line.replace(/,(?=\s*(?:\d{1,2}[:.]?\d{2}\b|,|$))/g, '\t').replace(/^\s*\|/, '').replace(/\|\s*$/, '')); if (!line.trim() || /^[\s|:+=-]+$/.test(line)) continue;
    const strict = (line.match(/[\t|]/g) || []).length > 1; let name, cells;
    if (strict) { const p = line.split(/[\t|]/).map(x => x.trim().replace(/^"|"$/g, '')); name = p[0]; cells = p.slice(1).flatMap(c => { const v = items(c, short); if (v !== undefined) return [v]; const w = c.split(/\s+/); if (w.every(x => FILL.test(x) || /^:?\d{2}$/.test(x))) return w.filter(x => /^:?\d{2}$/.test(x)).map(x => ({ m: +x.replace(':', '') })).concat(w.some(x => /\d/.test(x)) ? [] : [{ skip: 1 }]); const q = w.map(x => items(x, short)); return q.every(x => x !== undefined) ? q : [{ skip: 1 }]; }); if (clock(name) != null && !NOTIME.test(name)) { cells.unshift(clock(name)); name = ''; } }
    else { const w = line.trim().split(/\s+/); let i = w.length; while (i > 0 && (items(w[i - 1], short) !== undefined || FILL.test(w[i - 1]))) i--; while (i < w.length) { const v = items(w[i], short); if (v === undefined || (v && v.m != null)) i++; else break; } name = w.slice(0, i).join(' '); cells = w.slice(i).map(x => items(x, short)).filter(x => x !== undefined); }
    const real = cells.filter(c => typeof c === 'number').length;
    if (NOTIME.test(name.trim())) { const k = line.replace(/⟦E\d+⟧/g, ' ').split(/[\s|]+/).filter(x => /^[a-z]{0,2}\d{1,3}[a-z]?$/i.test(x)); if (k.length && /^(service|route|no|number|bus)/i.test(name.trim())) { if (cur && cur.raw.length) cur = null; codes = k.map(x => x.toUpperCase()); if (cur) cur.codes = codes; } continue; }
    if (!real && !cells.some(c => c && (c.every || c.m != null))) {
      const d = daysIn(line); if (d && !/school\b(?!\s*(day|hol))/i.test(line)) { fresh(); days = d; const rest = line.replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b(to|and|daily|only|weekdays?|weekends?|school|days?|holidays?|including|inclusive|public)\b|[-–&,.:()]/gi, ' ').trim(); if (rest.length > 5) head = line.trim(); continue; }
      if (/^\s*(to|towards|from|outbound|inbound)\b/i.test(line) || /\S\s+(to|–|—|-)\s+\S/i.test(line)) { fresh(); head = line.trim(); continue; }
      if (cur && cur.raw.length && !cells.length) { if (line.trim().length > 60) continue; cur = null; } names.push(line.trim().replace(/[.\s:]+$/, '')); continue;
    }
    if (!cur) begin(); if (!name.trim() && names.length) { cur.pend = cur.pend || names; names = []; }
    cur.raw.push({ name: name.trim().replace(/\s+(arr|dep|arrive|depart|a|d)\.?$/i, '').replace(/[.\s:]+$/, ''), cells, strict });
  }
  return out.map(shape).filter(s => s && s.cols.length);
}
function shape(s) {
  let R = s.raw; const bare = R.every(r => !r.name); if (s.pend && bare && s.pend.length >= R.length) R.forEach((r, i) => { r.name = s.pend[s.pend.length - R.length + i]; });
  if (R.every(r => !r.name)) R = [{ name: '', cells: R.flatMap(r => r.cells) }];
  // "then every 20 minutes until": remember where it sits, then take it out of the columns
  const every = new Map(); if (R.some(r => r.strict)) { const n = Math.max(...R.map(r => r.cells.length)); for (let c = n - 1; c >= 0; c--) { const v = R.map(r => r.cells[c]), e = v.find(x => x && x.every); if (e || (v.some(x => x && x.skip) && !v.some(x => typeof x === 'number' || (x && x.m != null)))) { R.forEach(r => { if (c < r.cells.length) r.cells.splice(c, 1); }); if (e) every.set(c, e.every); const up = [...every].filter(([k]) => k > c); for (const [k] of up) every.delete(k); for (const [k, x] of up) every.set(k - 1, x); } } R.forEach(r => { r.cells = r.cells.map(x => x && x.skip ? null : x); while (r.cells.length < n) r.cells.push(null); }); }
  else for (const r of R) { const o = []; for (const x of r.cells) { if (x && x.every) { if (!every.has(o.length)) every.set(o.length, x.every); } else o.push(x); } r.cells = o; }
  const W = Math.max(...R.map(r => r.cells.length)); let guessed = 0; if (R.some(r => r.strict)) { let w = W; while (w && R.every(r => r.cells[w - 1] == null)) w--; R.forEach(r => { r.cells.length = w; }); }
  // rows that lost their blanks on the way: slot each time under the journey it fits best
  else { const first = R.find(r => r.cells.length === W), last = first.cells.map(x => typeof x === 'number' ? x : null), at = R.indexOf(first); const slot = (r, dir) => { if (r.cells.length === W) { r.cells.forEach((x, c) => { if (typeof x === 'number') last[c] = x; }); return; } guessed++; const k = r.cells.length, D = Array.from({ length: k + 1 }, () => new Array(W + 1).fill(Infinity)), T = D.map(a => a.slice()); D[0].fill(0); for (let i = 1; i <= k; i++) for (let c = i; c <= W; c++) { const x = r.cells[i - 1], g = typeof x === 'number' && last[c - 1] != null ? (x - last[c - 1]) * dir : 5, cost = g < 0 ? 400 - g : g, take = D[i - 1][c - 1] + cost; D[i][c] = Math.min(D[i][c - 1], take); T[i][c] = take <= D[i][c - 1] ? 1 : 0; } const o = new Array(W).fill(null); for (let i = k, c = W; i > 0; c--) if (T[i][c]) { o[c - 1] = r.cells[i - 1]; i--; } r.cells = o; o.forEach((x, c) => { if (typeof x === 'number') last[c] = x; }); };
    for (let i = at; i < R.length; i++) slot(R[i], 1); first.cells.forEach((x, c) => { last[c] = typeof x === 'number' ? x : null; }); for (let i = at - 1; i >= 0; i--) slot(R[i], -1); }
  const n = R[0].cells.length; let cols = Array.from({ length: n }, (_, c) => R.map(r => r.cells[c] === undefined ? null : r.cells[c])), codes = s.codes && s.codes.length === n ? s.codes : null, open = 0;
  const lead = c => c.findIndex(x => typeof x === 'number'), done = [], tag = []; const put = (c, k) => { done.push(c); tag.push(codes ? codes[k] : null); };
  for (let c = 0; c < cols.length; c++) {
    if (every.has(c)) { const a = cols[c - 1], z = cols[c], k = a ? lead(a) : -1, step = every.get(c); if (!a || k < 0 || !z || typeof z[k] !== 'number') open++; else { const end = z[k] < a[k] ? z[k] + 1440 : z[k]; for (let t = step; a[k] + t < end - 1 && t < 1440; t += step) put(a.map(x => typeof x === 'number' ? x + t : null), c - 1); } }
    if (cols[c].some(x => x && x.m != null)) { // minutes past each hour, between the last full column and the next one
      let g = c; while (g < cols.length && cols[g].some(x => x && x.m != null)) g++; const a = cols[c - 1], z = cols[g], k = a ? a.findIndex((x, i) => typeof x === 'number' && cols[c][i] && cols[c][i].m != null) : -1;
      if (!a || !z || k < 0 || typeof z[k] !== 'number') open++; else { const end = z[k] < a[k] ? z[k] + 1440 : z[k]; for (let h = Math.floor(a[k] / 60) * 60; h < end; h += 60) for (let q = c; q < g; q++) { const f = cols[q][k]; if (!f || f.m == null) continue; const t = h + f.m; if (t <= a[k] || t >= end) continue; put(cols[q].map((x, i) => { if (i === k) return t; if (!x || x.m == null) return null; const base = typeof a[i] === 'number' ? a[i] - a[k] : (i - k) * 3; let o = x.m - f.m; while (o < base - 30) o += 60; while (o > base + 30) o -= 60; return t + o; }), q); } }
      c = g - 1; continue;
    }
    put(cols[c], c);
  }
  cols = done; codes = tag.some(Boolean) ? tag : null; let prev = null;
  cols.forEach(c => { let l = null; c.forEach((x, i) => { if (typeof x !== 'number') { c[i] = null; return; } if (l != null && x < l - 720) x += 1440; c[i] = x; l = x; }); const k = lead(c); if (k >= 0) { if (prev != null && c[k] < prev - 720) c.forEach((x, i) => { if (x != null) c[i] = x + 1440; }); prev = Math.max(prev || 0, c[k]); } });
  const keep = cols.map((c, i) => [c, i]).filter(([c]) => c.some(x => x != null)); return { head: s.head, days: s.days, rows: R.map(r => r.name), cols: keep.map(x => x[0]), codes: codes && keep.map(x => codes[x[1]]), guessed, open };
}

// ---- matching names to stops
const LONG = { rd: 'road', st: 'street', str: 'street', stn: 'station', sta: 'station', hosp: 'hospital', ctr: 'centre', center: 'centre', tce: 'terrace', terr: 'terrace', cres: 'crescent', av: 'avenue', ave: 'avenue', dr: 'drive', pl: 'place', sq: 'square', gdns: 'gardens', est: 'estate', bs: 'bus station', tc: 'town centre', uni: 'university' };
const DULL = new Set(['opp', 'opposite', 'at', 'after', 'before', 'near', 'the', 'of', 'and', 'on', 'in', 'arr', 'dep', 'stance', 'stop', 'adj', 'nr', 'outside', 'via', 'a', 'd', 's']), WEAK = new Set(['road', 'street', 'station', 'bus', 'terrace', 'avenue', 'crescent', 'drive', 'place', 'centre', 'town', 'court', 'gardens']);
export const words = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => LONG[w] || w).join(' ').split(' ').filter(w => w && !DULL.has(w));
const same = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));
export function alike(name, other) { const a = words(name), b = words(other); if (!a.length || !b.length) return 0; const w = x => WEAK.has(x) ? .5 : 1, tot = l => l.reduce((n, x) => n + w(x), 0), hit = a.reduce((n, x) => n + (b.some(y => same(x, y)) ? w(x) : 0), 0); return hit / tot(a) + .08 * hit / tot(b) + (hit === tot(a) && /bus station|interchange/i.test(other) ? .1 : 0); }
// Which stop is each row? Keeps them in order. off: minutes after the first row, prof: usual minutes at each stop
export function matchRows(names, stops, { off, prof, from = '', to = '' } = {}) {
  const n = names.length, m = stops.length, S = names.map((nm, i) => stops.map((s, j) => { const a = alike(nm, s[0]); return a < .5 ? -1 : a - (off && off[i] != null && prof ? Math.min(.3, .015 * Math.abs(prof[j] - off[i])) : 0); })), D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), T = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) { let b = D[i - 1][j], t = 1; if (D[i][j - 1] > b) { b = D[i][j - 1]; t = 2; } if (S[i - 1][j - 1] > 0 && D[i - 1][j - 1] + S[i - 1][j - 1] > b) { b = D[i - 1][j - 1] + S[i - 1][j - 1]; t = 3; } D[i][j] = b; T[i][j] = t; }
  const out = new Array(n).fill(-1); for (let i = n, j = m; i > 0 && j > 0;) { const t = T[i][j]; if (t === 3) { out[i - 1] = j - 1; i--; j--; } else if (t === 2) j--; else i--; }
  // the first and last rows are the two ends unless they clearly name a stop further along
  const sure = (i, j) => j >= 0 && alike(names[i], stops[j][0]) >= .99 && stops.filter(s => alike(names[i], s[0]) >= .99).length === 1; const e = words(from), z = words(to), end = (i, l) => words(names[i]).some(x => !WEAK.has(x) && l.some(y => same(x, y)));
  if (n && m && out[0] !== 0 && (!names[0] || out[0] < 0 || end(0, e) || !sure(0, out[0]))) { if (!out.includes(0)) out[0] = 0; } if (n > 1 && out[n - 1] !== m - 1 && (out[n - 1] < 0 || end(n - 1, z) || !sure(n - 1, out[n - 1]))) { if (!out.includes(m - 1)) out[n - 1] = m - 1; }
  for (let i = 1; i < n; i++) if (out[i] >= 0 && out.slice(0, i).some(x => x >= out[i])) out[i] = -1; return out;
}

// ---- a direction as a grid: timing points down the side, one column for each journey
const sameStop = (a, b) => a[4] && b[4] ? a[4] === b[4] : a[0] === b[0] && dist([a[1], a[2]], [b[1], b[2]]) < 40;
export function timingPoints(stops, max = 9) {
  const n = stops.length; if (n <= max + 1) return stops.map((_, i) => i); const key = /bus station|rail|station|hospital|town centre|shopping/i, place = s => s[0].split(',')[0].replace(/\s*\(.*/, '').trim(), p = [0];
  for (let i = 1; i < n - 1; i++) if (key.test(stops[i][0]) || place(stops[i]) !== place(stops[i - 1])) p.push(i); p.push(n - 1);
  while (p.length > max) { let k = 1, g = Infinity; for (let i = 1; i < p.length - 1; i++) { const w = (stops[p[i + 1]][3] - stops[p[i - 1]][3]) * (key.test(stops[p[i]][0]) ? 4 : 1); if (w < g) { g = w; k = i; } } p.splice(k, 1); } return p;
}
const usualProf = v => { const p = v.prof && v.prof[0]; return p && p.length === v.stops.length && p[p.length - 1] ? p : v.stops.map(s => s[3] / 400); };
export function roadsOf(vars, live = vars) { // versions that are only a shorter run along a longer one share its road
  const out = []; for (const v of vars.filter(x => !x.div && x.line && (x.stops || []).length > 1).sort((a, b) => b.stops.length - a.stops.length || live.includes(b) - live.includes(a) || (b.trips || []).length - (a.trips || []).length)) { let at = 0; const r = out.find(o => { at = o.v.stops.findIndex(s => sameStop(s, v.stops[0])); return at >= 0 && v.stops.every((s, i) => o.v.stops[at + i] && sameStop(o.v.stops[at + i], s)); }); if (r) r.parts.push({ v, at }); else out.push({ v, parts: [{ v, at: 0 }] }); }
  return out.map(r => { const t = new Set(); for (const { v, at } of r.parts) { if (v.tp) for (const i of v.tp) t.add(at + i); t.add(at); t.add(at + v.stops.length - 1); } if (!r.parts.some(p => p.v.tp)) for (const i of timingPoints(r.v.stops)) t.add(i); return { v: r.v, parts: r.parts, stops: r.v.stops, prof: usualProf(r.v), tps: [...t].sort((a, b) => a - b), days: [] }; });
}
export const day = (road, m, sch = 0) => { let d = road.days.find(x => x.m === m && x.sch === sch); if (!d) { d = { m, sch, cols: [] }; road.days.push(d); road.days.sort((a, b) => a.sch - b.sch || order(a.m) - order(b.m)); } return d; };
const order = m => m === 31 ? 0 : m === 32 ? 50 : m === 64 ? 60 : 10 + m / 10;
export function gridOf(ds, dir, date, all = false) { // all: also offer roads that have no journeys on that day
  const live = versionsOn(dir, date), roads = roadsOf(all ? [...new Set([...live, ...dir.vars.filter(v => !v.div)])] : live, live); for (const r of roads) {
    for (const [m, s] of [[31, 0], [32, 0], [64, 0]]) day(r, m, s);
    for (const { v, at } of r.parts) if (live.includes(v)) for (const t of v.trips || []) { const m = mask(ds, t), c = (ds.cals || [])[t[2]] || {}, sch = c.sch || 0, p = v.prof[Math.min(t[1], v.prof.length - 1)] || usualProf(v), col = {}; for (const k of r.tps) if (k >= at && k < at + v.stops.length) col[k] = t[0] + Math.round(p[k - at]); const w = m & 31; for (const q of [w, m & 32, m & 64]) if (q) day(r, q, sch).cols.push({ ...col }); }
    for (const d of r.days) tidy(d);
  } return roads;
}
export const startOf = c => c[Math.min(...Object.keys(c).map(Number))]; export const tidy = d => { d.cols.sort((a, b) => startOf(a) - startOf(b)); return d; };
export const cloneCol = (c, by = 0) => Object.fromEntries(Object.entries(c).map(([k, t]) => [k, t + by]));

// minutes at every stop between the first and last time given
export function spread(road, col) {
  const k = Object.keys(col).map(Number).sort((a, b) => a - b), P = road.prof, S = road.stops, out = []; let j = 0;
  for (let i = k[0]; i <= k[k.length - 1]; i++) { while (j < k.length - 2 && k[j + 1] < i) j++; const a = k[j], b = k[Math.min(j + 1, k.length - 1)]; if (col[i] != null) { out.push(col[i]); continue; } const f = P[b] > P[a] ? (P[i] - P[a]) / (P[b] - P[a]) : (S[i][3] - S[a][3]) / Math.max(1, S[b][3] - S[a][3]); out.push(col[a] + (col[b] - col[a]) * f); } return { at: k[0], t: out };
}
export function addPoint(road, i) { if (road.tps.includes(i)) return; for (const d of road.days) for (const c of d.cols) { const k = Object.keys(c).map(Number), a = Math.min(...k), b = Math.max(...k); if (i > a && i < b) c[i] = Math.round(spread(road, c).t[i - a]); } road.tps = [...road.tps, i].sort((x, y) => x - y); }
export function dropPoint(road, i) { road.tps = road.tps.filter(x => x !== i); for (const d of road.days) { for (const c of d.cols) delete c[i]; d.cols = d.cols.filter(c => Object.keys(c).length > 1); } }
// after a paste, show the timing points that timetable uses, plus any place where a bus starts or finishes
export function onlyPoints(road, keep) { const k = new Set([...keep, 0, road.stops.length - 1]); for (const d of road.days) for (const c of d.cols) { const q = Object.keys(c).map(Number); k.add(Math.min(...q)); k.add(Math.max(...q)); } for (const i of road.tps.slice()) if (!k.has(i)) dropPoint(road, i); }
// a new journey that starts at t, with the running times of the journey nearest to it
export function newColumn(road, d, t) { const full = c => c[0] != null && c[road.stops.length - 1] != null, near = l => l.filter(full).sort((a, b) => Math.abs(startOf(a) - t) - Math.abs(startOf(b) - t))[0], m = near(d.cols) || near(road.days.flatMap(x => x.cols)); if (m) return cloneCol(m, t - startOf(m)); return Object.fromEntries(road.tps.map(k => [k, t + Math.round(road.prof[k])])); }
export function faults(road, d) { // journeys that go backwards or are impossibly quick
  const out = []; d.cols.forEach((c, n) => { const k = Object.keys(c).map(Number).sort((a, b) => a - b); if (k.length < 2) { out.push({ n, k: k[0], why: 'needs at least two times' }); return; } for (let i = 1; i < k.length; i++) { const g = c[k[i]] - c[k[i - 1]], km = (road.stops[k[i]][3] - road.stops[k[i - 1]][3]) / 1000; if (g < 0) out.push({ n, k: k[i], why: `is before ${road.stops[k[i - 1]][0]}` }); else if (km > 1.5 && km / ((g + 1) / 60) > 105) out.push({ n, k: k[i], why: 'is too soon after the stop before it' }); else if (g > 150) out.push({ n, k: k[i], why: 'is a long time after the stop before it' }); } }); return out;
}

// ---- grid back to versions with dates
const calFor = (ds, m, sch) => { ds.cals = ds.cals || []; let i = ds.cals.findIndex(c => c.m === m && !c.on && (c.sch || 0) === sch); if (i < 0) { ds.cals.push(sch ? { m, sch } : { m }); i = ds.cals.length - 1; } return i; };
export function cut(v, a, b) { // the part of a version between two of its stops
  if (a === 0 && b === v.stops.length - 1) return { line: v.line, len: v.len, stops: v.stops.map(s => s.slice()), ...(v.man ? { man: v.man.map(m => m.slice()) } : {}) };
  const L = new Line(decode(v.line)), k = v.len ? L.len / v.len : 1, x = v.stops[a][3], y = v.stops[b][3], pts = L.slice(x * k, y * k), len = new Line(pts).len; return { line: encode(pts), len: Math.round(len), stops: v.stops.slice(a, b + 1).map(s => { const o = s.slice(); o[3] = Math.round(s[3] - x); return o; }), ...(v.man ? { man: v.man.filter(m => m[0] > x + 10 && m[0] < y - 5).map(m => { const o = m.slice(); o[0] = Math.round(m[0] - x); return o; }) } : {}) };
}
export function versionsFrom(ds, num, dir, roads, { own, from, to = '' }) {
  const out = []; for (const r of roads) {
    const groups = new Map(), any = r.days.some(d => d.cols.length), n = r.stops.length;
    for (const d of r.days) { const cal = calFor(ds, d.m, d.sch); for (const c of d.cols) { const { at, t } = spread(r, c), end = at + t.length - 1, key = at + '-' + end; if (!groups.has(key)) groups.set(key, { at, end, profs: [], pk: new Map(), trips: new Map() }); const g = groups.get(key), p = t.map(x => Math.max(0, Math.round(x - t[0]))); for (let i = 1; i < p.length; i++) p[i] = Math.max(p[i], p[i - 1]); const s = p.join(); if (!g.pk.has(s)) { g.pk.set(s, g.profs.length); g.profs.push(p); } const st = ((Math.round(t[0]) % 1440) + 1440) % 1440, tk = st + '|' + g.pk.get(s) + '|' + d.sch; if (g.trips.has(tk)) g.trips.get(tk).m |= d.m; else g.trips.set(tk, { st, p: g.pk.get(s), m: d.m, sch: d.sch }); void cal; } }
    if (!any && !out.length && roads.length === 1) groups.set('0', { at: 0, end: n - 1, profs: [r.prof.map(Math.round)], trips: new Map() });
    const main = r.stops.map(s => ({ c: s[4] || s[0] + s[1], n: s[0] })), L = [...groups.values()].sort((a, b) => b.trips.size - a.trips.size);
    for (const g of L) { const whole = g.at === 0 && g.end === n - 1, what = whole ? { name: r.v.div ? 'Normal route' : r.v.name || 'Normal route', note: r.v.note || '' } : describe(main.slice(g.at, g.end + 1), main); out.push({ id: `${num}${dir.id}${own}${out.length + 1}`, name: what.name, note: what.note, mine: true, own, ...(from ? { from } : {}), ...(to ? { to } : {}), ...cut(r.v, g.at, g.end), prof: g.profs, tp: r.tps.filter(k => k >= g.at && k <= g.end).map(k => k - g.at), trips: [...g.trips.values()].sort((a, b) => a.st - b.st).map(t => [t.st, t.p, calFor(ds, t.m, t.sch)]) }); }
  }
  return out;
}

// ---- the whole timetable as text: good for a spreadsheet, or for sending to someone to change
export const dayName = d => (d.m === 31 ? 'Monday to Friday' : d.m === 32 ? 'Saturday' : d.m === 64 ? 'Sunday' : DAY.map((x, i) => d.m >> i & 1 ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i] : null).filter(Boolean).join(', ')) + (d.sch === 1 ? ', school days' : d.sch === 2 ? ', school holidays' : '');
export function asText(title, dirs) { const L = [title, '']; for (const { to, roads } of dirs) for (const r of roads) for (const d of r.days) { if (!d.cols.length) continue; L.push('To ' + to + (roads.length > 1 ? ` (${r.v.name})` : ''), dayName(d)); for (const k of r.tps) L.push([r.stops[k][0], ...d.cols.map(c => c[k] == null ? '-' : hm(c[k]))].join('\t')); L.push(''); } return L.join('\n'); }
export function whichDir(head, dirs) { // "To Glasgow" or "Hamilton - Glasgow" to a direction number, or -1
  if (!head) return -1; const p = head.split(/\s+(?:to|–|—|-)\s+|^\s*(?:to|towards)\s+/i).filter(x => x && x.trim()), last = p[p.length - 1] || '', first = p.length > 1 ? p[0] : '', sc = dirs.map(d => alike(last, d.to) * 1.2 + (first ? alike(first, d.from || '') : 0) - (first ? alike(first, d.to) * .5 : 0)), b = Math.max(...sc); if (b >= .6 && sc.filter(x => x > b - .1).length === 1) return sc.indexOf(b); if (/^\s*outbound/i.test(head)) return 0; if (/^\s*inbound/i.test(head) && dirs.length > 1) return 1; return -1;
}
