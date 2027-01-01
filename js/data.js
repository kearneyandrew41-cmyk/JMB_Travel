// The route book: what is in it, which journeys run on which day, and getting new copies.
import { kv } from './store.js';
import { decode, encode, dist, Line, turn, findTurns } from './geo.js';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const wd = d => (d.getDay() + 6) % 7;
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const day0 = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const hm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export function maskText(m) {
  if (m === 127) return 'Every day'; if (m === 31) return 'Monday to Friday'; if (m === 63) return 'Monday to Saturday'; if (m === 32) return 'Saturday'; if (m === 64) return 'Sunday'; if (m === 96) return 'Saturday and Sunday';
  return DAYS.filter((_, i) => m >> i & 1).join(', ') || 'Special days only';
}

export const blank = () => ({ format: 1, version: 0, published: '', by: '', routes: [], cals: [], hazards: [], notices: [], settings: {} });

// Does this journey run on this date? Exact dates win while they last, then the usual week.
export const holiday = (ds, date) => { const t = iso(date); return ((ds.settings && ds.settings.holidays) || []).some(x => x[0] <= t && (x[1] || x[0]) >= t); };
export function runsOn(ds, trip, date) {
  const c = ds.cals && ds.cals[trip[2]]; if (!c) return true; if (c.sch && (c.sch === 2) !== holiday(ds, date)) return false;
  if (c.on && ds.from) { const i = Math.round((day0(iso(date)) - day0(ds.from)) / 864e5); if (i >= 0 && i < c.on.length) return c.on[i] === '1'; }
  return !!(c.m >> wd(date) & 1);
}
export const mask = (ds, trip) => { const c = ds.cals && ds.cals[trip[2]]; return c ? c.m : 127; };

// a diversion belongs to one version, and to any other version that runs on exactly the same line
export function activeDiversion(dir, v, date) { const t = iso(date); return dir.vars.find(x => { if (!x.div || x.div.from > t || (x.div.to && x.div.to < t)) return false; if (x.div.of === v.id) return true; const b = dir.vars.find(y => y.id === x.div.of); return !!b && !!b.line && b.line === v.line; }) || null; }
function onDiversion(v, dv, p) { // the usual minutes, moved on to the diversion's stops
  const at = new Map((v.stops || []).map((s, i) => [s[4] || s[0], p[i]])), tot = p[p.length - 1] || 1, len = dv.len || 1; let last = 0; return (dv.stops || []).map((s, i) => { const m = at.get(s[4] || s[0]); return last = Math.max(last, m != null ? m : i ? Math.round(s[3] / len * tot) : 0); });
}
// Versions can have a first and a last day. A timetable typed in by the office beats the loaded one for as
// long as it lasts, and the newest typed one beats an older one.
export const liveOn = (v, t) => (!v.from || v.from <= t) && (!v.to || v.to >= t);
export function versionsOn(dir, date) {
  const t = iso(date), base = dir.vars.filter(v => !v.div && liveOn(v, t)), own = base.filter(v => v.own); if (!own.length) return base;
  const top = own.reduce((a, b) => (b.from || '') > (a.from || '') || ((b.from || '') === (a.from || '') && b.own > a.own) ? b : a).own; return own.filter(v => v.own === top);
}
// the next typed timetable to start after this date, within so many days
export function nextTimes(r, date, within = 21) { const t = iso(date), end = iso(new Date(date.getFullYear(), date.getMonth(), date.getDate() + within, 12)), l = r.dirs.flatMap(d => d.vars.filter(v => v.own && v.from > t && v.from <= end).map(v => v.from)).concat(r.next && r.next > t && r.next <= end ? [r.next] : []); return l.sort()[0] || null; }
// where a route is in its life: 'soon' before its first day, 'gone' after its last
export const historic = r => !!(r.old || r.hist);
export const past = (r, t = iso(new Date())) => !!r.old || !!(r.hist && r.to && r.to < t); // `hist` sits under Historic but keeps its times and Start button until its last day; `old` has neither
export const stage = (r, t) => r.to && r.to < t ? 'gone' : r.from && r.from > t ? 'soon' : 'on';
// every journey in this direction on this date, in time order
export function journeys(ds, dir, date, r = null) {
  const out = []; if (r && (stage(r, iso(date)) !== 'on' || past(r, iso(date)))) return out;
  for (const v of versionsOn(dir, date)) for (const t of v.trips || []) if (runsOn(ds, t, date)) { const dv = activeDiversion(dir, v, date), use = dv || v, own = v.prof && v.prof[Math.min(t[1], v.prof.length - 1)], prof = dv && own ? onDiversion(v, dv, own) : own; out.push({ start: t[0], end: prof ? t[0] + prof[prof.length - 1] : null, v: use, base: v, prof, own, t }); }
  return out.sort((a, b) => a.start - b.start || (b.v.stops || []).length - (a.v.stops || []).length);
}
export const ready = r => r.dirs.some(d => d.vars.some(v => v.line));
const most = l => l.filter(v => v.line).sort((a, b) => (b.trips || []).length - (a.trips || []).length)[0];
export const usual = (dir, date = new Date()) => most(versionsOn(dir, date)) || most(dir.vars.filter(v => !v.div)) || dir.vars[0];
export const startOf = v => { const l = new Line(decode(v.line)), s = v.stops && v.stops[0]; return { n: s ? s[0] : 'the start', p: l.at(8), head: l.heading(8, 6, 20), kind: 'start' }; };
export const endOf = v => { const l = new Line(decode(v.line)), s = v.stops && v.stops.at(-1); return { n: s ? s[0] : 'the end', p: l.at(l.len - 6), kind: 'end' }; };
export const allLines = ds => ds.routes.flatMap(r => r.dirs.flatMap(d => d.vars.filter(v => v.line).map(v => decode(v.line))));
export function noticesFor(ds, num, date) { const t = iso(date); return (ds.notices || []).filter(n => (!n.from || n.from <= t) && (!n.to || n.to >= t) && (!n.routes || !n.routes.length || !num || n.routes.includes(num))); }
export function sortRoutes(rs) { const k = r => { const m = r.num.match(/^([A-Z]*)(\d*)(.*)$/i); return [m[1].toUpperCase() === 'X' ? 0 : m[1] ? 2 : 1, +m[2] || 0, m[1] + m[3]]; }; return rs.slice().sort((a, b) => { const x = k(a), y = k(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : 1); }); }
export const signature = codes => { let h = 5381; for (const c of codes.join('>')) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36) + codes.length; };

// ---- lines somebody at JMB has checked. They carry `fix`, the day they were put right, and beat any line worked out by the loader.
export function checkedLines(ds) { // by stop list, and stop to stop for the shorter versions of the same route
  const whole = new Map(), legs = new Map(); for (const r of ds.routes) for (const d of r.dirs) for (const v of d.vars) {
    if (!v.fix || !v.line || v.div) continue; const s = v.stops; if (v.sig) whole.set(v.sig, v); const l = new Line(decode(v.line));
    for (let i = 1; i < s.length; i++) { const k = r.num + '|' + s[i - 1][4] + '>' + s[i][4], a = s[i - 1][3], b = Math.min(s[i][3], l.len); if (!legs.has(k) && b > a) legs.set(k, { pts: l.slice(a, b), len: b - a, fix: v.fix, man: (v.man || []).filter(m => m[0] >= a && m[0] < b).map(m => [m[0] - a, ...m.slice(1)]) }); }
  } return { whole, legs };
}
export function useChecked(known, num, v, stops) { // stops: [name, lon, lat, , code]. True if the line could be made from checked ones
  const w = known.whole.get(v.sig); if (w) { Object.assign(v, { line: w.line, len: w.len, stops: w.stops, man: w.man || [], fix: w.fix }); delete v.look; delete v.rough; return true; }
  const L = []; for (let i = 1; i < stops.length; i++) { const g = known.legs.get(num + '|' + stops[i - 1][4] + '>' + stops[i][4]); if (!g) return false; L.push(g); } if (!L.length) return false;
  let at = 0; const pts = [], man = [], row = [[stops[0][0], stops[0][1], stops[0][2], 0, stops[0][4]]]; L.forEach((g, i) => { pts.push(...(i ? g.pts.slice(1) : g.pts)); for (const m of g.man) if (at + m[0] > 8) man.push([Math.round(at + m[0]), ...m.slice(1)]); at += g.len; const s = stops[i + 1]; row.push([s[0], s[1], s[2], Math.round(at), s[4]]); });
  Object.assign(v, { line: encode(pts), stops: row, man, fix: L[0].fix }); v.len = Math.round(new Line(decode(v.line)).len); delete v.look; delete v.rough; return true;
}
// Places the office calls something else: 42 to Netherton is shown as Wishaw Hospital.
export function rename(ds) { let n = 0; for (const x of ds.names || []) for (const r of ds.routes) if (r.num === x.num) for (const d of r.dirs) { if (x.stop) { for (const v of d.vars) for (const s of v.stops || []) if (s[4] === x.stop && s[0] !== x.now) { s[0] = x.now; n++; } continue; } const put = (o, k) => { const t = o[k] && o[k].replace(new RegExp('\\b' + x.was + '\\b', 'gi'), x.now); if (t && t !== o[k]) { o[k] = t; n++; } }; put(d, 'to'); put(d, 'from'); for (const v of d.vars) put(v, 'name'); } return n; }
// Short stretches put right by hand, for any route serving a stop: the line leaves at the first point, follows the path and rejoins at the last.
export function patchLine(ds, v) {
  if (!v.line || !v.stops || v.fix || v.mine || v.div) return false; let hit = false;
  for (const p of ds.patches || []) {
    if ((v.bent || []).includes(p.id) || !v.stops.some(s => s[4] === p.stop) || p.last && v.stops.at(-1)[4] !== p.stop) continue; // last: only journeys that finish there
    const near = v.stops.find(s => s[4] === p.stop)[3], l = new Line(decode(v.line)), a = l.nearest(p.path[0], Math.max(0, near - 250), Math.min(l.len, near + 250)); if (a.d > 20) continue;
    const b = p.last ? { s: l.len, d: 0 } : l.nearest(p.path[p.path.length - 1], a.s, Math.min(l.len, a.s + 400)); if (b.d > 20 || b.s - a.s > 400 || b.s - a.s < 20) continue;
    const way = new Line(p.path), add = way.len - (b.s - a.s), pts = [...l.slice(0, a.s).slice(0, -1), ...p.path, ...l.slice(b.s, l.len).slice(1)], put = m => m <= a.s ? m : m >= b.s ? m + add : null;
    v.stops = v.stops.map(s => { const m = s[4] === p.stop ? null : put(s[3]); return [s[0], s[1], s[2], Math.round(m == null ? a.s + (p.at != null && s[4] === p.stop ? p.at : way.nearest([s[1], s[2]]).s) : m), s[4]]; });
    v.man = [...(v.man || []).filter(m => m[0] < a.s - 12), ...p.man.map(m => [Math.round(a.s + m[0]), ...m.slice(1)]), ...(v.man || []).filter(m => m[0] > b.s + 12).map(m => [Math.round(m[0] + add), ...m.slice(1)])];
    v.line = encode(pts); v.len = Math.round(new Line(decode(v.line)).len); v.bent = [...(v.bent || []), p.id]; delete v.look; hit = true;
  } return hit;
}
// Bring corrected lines from the sent-out book into unsent work on this device, without touching anything drawn or typed here.
// ---- diversions: one entry in the book says which roads to use instead, and between which days. Every version of the routes it names
// that runs along the closed stretch, in that direction, gets its own diverted copy. Nothing is lost when it ends.
export const strip = ds => { for (const r of ds.routes) for (const d of r.dirs) if (d.vars.some(v => v.auto)) d.vars = d.vars.filter(v => !v.auto); return ds; };
// Where a diversion leaves a line and joins it again. A route can pass the same place twice, so try every pass and take the one that fits best
export function meets(l, way, was) {
  const P = way.at(0), L = way.at(way.len), head = way.heading(0, 0, 18); if (l.nearest(P).d > 18) return null; let best = null;
  for (let s = 0; s < l.len; s += 150) { const a = l.nearest(P, s, Math.min(l.len, s + 150), head); if (a.d > 18 || Math.abs(turn(l.heading(a.s, 12, 8), head)) > 50) continue; const b = l.nearest(L, a.s + 5, a.s + was * 1.4 + 300), cut = b.s - a.s; if (b.d > 18 || Math.abs(cut - was) > Math.max(150, was * .35)) continue; const c = a.d + b.d + Math.abs(cut - was); if (!best || c < best.c) best = { a, b, cut, c }; }
  return best;
}
export function bend(v, p) {
  if (!v.line || v.div) return null; const l = new Line(decode(v.line)), way = new Line(p.path), at = meets(l, way, p.was); if (!at) return null; const { a, b, cut } = at;
  const raw = [...l.slice(0, a.s).slice(0, -1), ...p.path, ...l.slice(b.s, l.len).slice(1)].filter((q, i, z) => !i || dist(q, z[i - 1]) > .4), line = encode(raw), n = new Line(decode(line)), add = way.len - cut, stops = [], missed = [];
  for (const s of v.stops || []) { if (s[3] <= a.s + 5) { stops.push(s.slice()); continue; } if (s[3] >= b.s - 5) { const c = s.slice(); c[3] = Math.min(Math.round(s[3] + add), Math.round(n.len)); stops.push(c); continue; } const q = way.nearest([s[1], s[2]]); if (q.d < 14) stops.push([s[0], s[1], s[2], Math.round(a.s + q.s), s[4]]); else missed.push(s[0]); }
  for (const s of p.add || []) stops.push([s[0], s[1], s[2], Math.round(a.s + way.nearest([s[1], s[2]]).s), '']); stops.sort((x, y) => x[3] - y[3]); if (stops.length < 2) return null;
  const own = v.man || findTurns(l).map(t => [Math.round(t[0]), t[1], t[2] || '']), mid = p.man ? p.man.map(m => [Math.round(a.s + m[0]), ...m.slice(1)]) : findTurns(n).filter(t => t[0] > a.s - 15 && t[0] < a.s + way.len + 15).map(t => [Math.round(t[0]), t[1], t[2] || '']);
  return { line, len: Math.round(n.len), stops, man: [...own.filter(m => m[0] < a.s - 15), ...mid, ...own.filter(m => m[0] > b.s + 15).map(m => [Math.round(m[0] + add), ...m.slice(1)])], a: Math.round(a.s), b: Math.round(a.s + way.len), missed };
}
// ---- weight limits. A limit with no bridge under it is the lorry sign, so it is no reason to warn a bus. The planner still keeps off those
// roads if it can, in case one is a weak bridge nobody has marked, unless JMB's own routes already go down them.
export function settle(ds) {
  const soft = []; for (const h of ds.hazards || []) { if (h.t !== 'g' || h.mine || h.hgv) continue; if (!h.br && !h.soft) { if (/\bbridge\b/i.test(h.n || '')) h.br = 1; else h.soft = 1; } if (h.soft) { delete h.ours; soft.push(h); } } if (!soft.length) return;
  for (const r of ds.routes) for (const d of r.dirs) for (const v of d.vars) { if (!v.line || v.auto) continue; let l = null, b = null; for (const h of soft) { if (h.ours) continue; if (!l) { l = new Line(decode(v.line)); b = l.bounds(); } if (h.p[0] < b[0] - .001 || h.p[0] > b[2] + .001 || h.p[1] < b[1] - .001 || h.p[1] > b[3] + .001) continue; const q = l.nearest(h.p); if (q.d < 15 && (h.b == null || Math.abs(Math.sin((l.heading(q.s, 12, 12) - h.b) * Math.PI / 180)) < .62)) h.ours = 1; } }
}
// signs the office has taken off or corrected stay that way when the list is fetched again
export const bin = (ds, h) => { if (!h.mine) ds.binned = (ds.binned || []).concat([[h.t, h.p[0], h.p[1]]]); };
export const unbinned = (ds, list) => { const g = ds.binned || []; return g.length ? list.filter(h => !g.some(q => q[0] === h.t && dist([q[1], q[2]], h.p) < 30)) : list; };
// a diversion can hold both directions: the first is written straight on it, the way back goes in more
export const waysOf = p => [...(p.path ? [p] : []), ...(p.more || [])];
export function applyDivs(ds, today = iso(new Date())) {
  strip(ds); settle(ds); let n = 0; for (const p of ds.divs || []) { if (p.to && p.to < today) continue; for (const r of ds.routes) if (p.nums.includes(r.num)) for (const d of r.dirs) for (const v of d.vars.slice()) { let x = null, way = 0; for (const w of waysOf(p)) { x = bend(v, w); if (x) break; way++; } if (!x) continue; d.vars.push({ id: `${v.id}~${p.id}`, auto: p.id, name: 'Diversion: ' + v.name, note: '', prof: [], trips: [], line: x.line, len: x.len, stops: x.stops, man: x.man, div: { of: v.id, from: p.from, to: p.to || '', why: p.why || '', ...(p.note ? { note: p.note } : {}), way, a: x.a, b: x.b } }); n++; } } return n;
}
// what the front page shows: diversions in place today, then the ones coming up
export function board(ds, today = iso(new Date()), ahead = 30) {
  const last = iso(new Date(day0(today).getTime() + ahead * 864e5)), out = [], gone = (d, v) => { const o = d.vars.find(x => x.id === v.div.of), have = new Set((v.stops || []).map(s => s[4] || s[0])); return o ? (o.stops || []).filter(s => !have.has(s[4] || s[0])).map(s => s[0]) : []; };
  for (const p of ds.divs || []) { if ((p.to && p.to < today) || p.from > last) continue; const where = []; for (const r of ds.routes) if (!r.hidden) for (const d of r.dirs) { const vs = d.vars.filter(v => v.auto === p.id); if (vs.length) where.push({ num: r.num, dir: d.id, to: d.to, missed: [...new Set(vs.flatMap(v => gone(d, v)))] }); } out.push({ id: p.id, nums: p.nums, from: p.from, to: p.to || '', why: p.why || '', note: p.note || '', now: p.from <= today, where }); }
  return out.sort((a, b) => b.now - a.now || (a.now ? (a.to || '9') < (b.to || '9') : a.from < b.from) * -2 + 1);
}
// what is different between a normal line and one drawn over it: the new roads, and how much of the old line they replace
export function changed(base, line) {
  const walk = back => { let q = back ? base.len : 0; const L = line.len; for (let k = 0; k < L; k += 4) { const p = line.at(back ? L - k : k), on = r => back ? base.nearest(p, q - r, q + 2) : base.nearest(p, q - 2, q + r), y = on(11), z = y.d < 3 ? y : on(60); /* never back the way it came, or a stretch driven the other way counts as the same road */ if (z.d > 7) return [back ? L - k : k, q]; q = z.s; } return null; };
  let f = walk(false); const t = walk(true); if (!f || !t) return null; if (t[1] < f[1] + 10) f = [Math.max(0, t[1] - 20), Math.max(0, t[1] - 20)]; /* comes back on before the place it left: the whole loop is part of it */ const s = Math.max(0, f[0] - 110), e = Math.min(line.len, t[0] + 25); if (e - s < 20) return null; const path = line.slice(s, e).map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]), bs = base.nearest(path[0], f[1] - 150, f[1] + 10).s, be = base.nearest(path[path.length - 1], Math.max(bs, t[1] - 10), t[1] + 60).s; return { path, was: Math.round(be - bs), s, e, a: f[1], b: t[1] }; // s and e: where it sits on the new line; a and b: where the old one is left and joined
}
// diversions and notices that came with a newer book join the ones on this device
export function adopt(ds, pub) {
  let n = adoptLines(ds, pub); if (!ds.cams && pub.cams) { ds.cams = pub.cams; n++; } const have = ds.divs = ds.divs || [], got = ds.got = ds.got || [];
  for (const p of pub.divs || []) { if (!p.fix || got.includes(p.id + p.fix)) continue; got.push(p.id + p.fix); const i = have.findIndex(x => x.id === p.id); if (i < 0) have.push(p); else have[i] = p; n++; }
  for (const x of pub.notices || []) { if (!x.fix || got.includes(x.id + x.fix)) continue; got.push(x.id + x.fix); ds.notices = (ds.notices || []).filter(q => q.id !== x.id).concat(x); n++; }
  if (pub.settings && pub.settings.depots && (pub.settings.fix ? !got.includes('depots' + pub.settings.fix) : !(ds.settings && ds.settings.depots))) { if (pub.settings.fix) got.push('depots' + pub.settings.fix); ds.settings = { ...ds.settings, depots: pub.settings.depots }; n++; }
  if (!have.length) delete ds.divs; if (!got.length) delete ds.got; applyDivs(ds); return n;
}
function adoptLines(ds, pub) {
  const known = checkedLines(pub); let n = 0; if (pub.patches) ds.patches = pub.patches; if (pub.names) { ds.names = pub.names; n += rename(ds); } for (const r of ds.routes) for (const d of r.dirs) for (const v of d.vars) if (patchLine(ds, v)) n++; if (!known.whole.size && !known.legs.size) return n;
  const cal = i => { const c = (pub.cals || [])[i] || { m: 127 }; let k = ds.cals.findIndex(x => !x.on && !c.on && x.m === c.m && (x.sch || 0) === (c.sch || 0)); if (k < 0) { ds.cals.push({ m: c.m, ...(c.sch ? { sch: c.sch } : {}) }); k = ds.cals.length - 1; } return k; }, bring = v => ({ ...v, trips: (v.trips || []).map(t => [t[0], t[1], cal(t[2])]) }), own = v => v.mine || v.own || v.div;
  for (const p of pub.routes) {
    const r = ds.routes.find(x => x.num === p.num), dirs = () => p.dirs.map(d => ({ ...d, vars: d.vars.map(bring) })); if (r && p.to && !r.to) { r.to = p.to; n++; } if (r && p.hist && !r.hist) { r.hist = true; n++; } if (!p.dirs.some(d => d.vars.some(v => v.fix))) continue;
    if (!r) { ds.routes.push({ ...p, dirs: dirs() }); n++; continue; } if (!r.dirs.length) { r.dirs = dirs(); if (p.sample) r.sample = p.sample; n++; continue; }
    if (p.src === 'admin' && r.src === 'admin' && p.rev && (r.rev || '') < p.rev && !r.dirs.some(d => d.vars.some(own))) { const i = ds.routes.indexOf(r); ds.routes[i] = { ...p, dirs: dirs(), ...(r.hidden ? { hidden: true } : {}) }; n++; continue; }
    if (p.src === 'admin') { for (const d of p.dirs) for (const v of d.vars) { const rd = r.dirs.find(x => x.id === d.id), i = rd ? rd.vars.findIndex(x => x.id === v.id) : -1; if (v.fix && i >= 0 && !own(rd.vars[i]) && (rd.vars[i].fix || '') < v.fix) { rd.vars[i] = bring(v); n++; } } continue; }
    // timetables typed in at the office for a later date go in beside the loaded ones, in the direction that finishes at the same place
    const end = d => { const v = d.vars.find(x => !x.own && x.stops) || d.vars[0], s = v && v.stops && v.stops.at(-1); return s && [s[1], s[2]]; };
    for (const d of p.dirs) for (const v of d.vars) { if (!v.own || !v.fix) continue; const e = end(d), rd = r.dirs.filter(end).sort((a, b) => dist(end(a), e) - dist(end(b), e))[0]; if (!rd) continue; const i = rd.vars.findIndex(x => x.id === v.id); if (i < 0) rd.vars.push(bring(v)); else if ((rd.vars[i].fix || '') < v.fix) rd.vars[i] = bring(v); else continue; n++; }
    for (const d of r.dirs) for (const v of d.vars) { if (own(v) || !v.line || !v.stops) continue; const was = v.line; if (useChecked(known, r.num, v, v.stops) && v.line !== was) n++; }
  } return n;
}

// ---- copies: 'book' is what drivers get, 'draft' is the admin's unsent work on this device
const HERE = new URL('../data/jmb-data.json', import.meta.url).href;
const good = d => d && d.format === 1 && Array.isArray(d.routes);
export async function loadBook() {
  const draft = await kv.get('draft'), saved = await kv.get('book');
  if (good(draft)) { try { if (good(saved) && adopt(draft, saved)) await kv.set('draft', draft); } catch (e) { console.warn(e); } applyDivs(draft); return { ds: draft, draft: true }; } // corrections that came in under an older copy of the app
  if (good(saved)) { applyDivs(saved); return { ds: saved, draft: false }; }
  const r = await fetch(HERE); const d = await r.json(); if (!good(d)) throw new Error('The route book is damaged.'); applyDivs(d); await kv.set('book', d); return { ds: d, draft: false };
}
// returns the new book if a newer one has been sent out
export async function checkForNew() {
  const r = await fetch(HERE + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('No answer (' + r.status + ')');
  const d = await r.json(); if (!good(d)) throw new Error('The new route book is damaged.');
  const have = await kv.get('book'); if (good(have) && (have.version || 0) >= (d.version || 0)) return null; if (good(have) && have.local) fillIn(d, have); if (good(have) && !d.hazards.length) d.hazards = have.hazards || []; if (good(have) && !d.cams && have.cams) d.cams = have.cams; applyDivs(d); await kv.set('book', d); return d;
}
// A driver who fetched every route keeps the ones the office has not sent yet. What the office sends always wins.
export function fillIn(d, have) {
  const cals = d.cals = d.cals || [], exact = cals.some(c => c.on), gap = d.from && have.from ? Math.round((day0(d.from) - day0(have.from)) / 864e5) : 0; if (!exact) d.from = have.from; let n = 0;
  const seen = new Map(), cal = i => { if (seen.has(i)) return seen.get(i); const c = { ...((have.cals || [])[i] || { m: 127 }) }; if (c.on && exact && gap) { if (gap > 0) c.on = c.on.slice(gap); else delete c.on; if (!c.on) delete c.on; } cals.push(c); seen.set(i, cals.length - 1); return cals.length - 1; };
  for (const r of d.routes) { if (r.dirs.length) continue; const o = have.routes.find(x => x.num === r.num); if (!o || !o.dirs.length) continue; r.dirs = JSON.parse(JSON.stringify(o.dirs)); for (const x of r.dirs) for (const v of x.vars) v.trips = (v.trips || []).map(t => [t[0], t[1], cal(t[2])]); n++; }
  if (n) { rename(d); for (const r of d.routes) for (const x of r.dirs) for (const v of x.vars) patchLine(d, v); d.local = true; d.built = have.built; } if (!(d.hazards || []).length) d.hazards = have.hazards || []; return n;
}
export const saveDraft = d => kv.set('draft', d);
export const dropDraft = () => kv.del('draft');
export const saveBook = d => kv.set('book', d);
export { good as isBook };
