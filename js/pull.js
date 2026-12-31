// A diversion in the making, one direction of it: the normal line, what somebody has drawn over it with a finger, and the roads that turned out to be.
import { Line, dist, decode, encode, simplify, turn, bearing, findTurns, doublesBack } from './geo.js';
import { changed, bend, meets } from './data.js';
import { VALHALLA, COSTING, readTrip } from './sync.js';

const len = pts => pts.reduce((n, p, i) => i ? n + dist(pts[i - 1], p) : 0, 0), hold = (x, a, b) => Math.max(a, Math.min(b, x)), tidy = pts => pts.filter((p, i, z) => !i || dist(p, z[i - 1]) > .3);
export class Way {
  constructor(v) { this.v = v; this.base = new Line(decode(v.line)); this.own = v.man || findTurns(this.base).map(t => [Math.round(t[0]), t[1], t[2] || '']); this.clear(); }
  clear() { this.way = null; this.add = []; this.ink = null; this.last = null; this.memo = null; } // ink: drawn, but not back on the route yet, as {pts, r: how near counts as touching at each end, which depends on how far in the map was}. last: the drawing the line was made from, to have another go at it
  keep() { return { way: this.way, add: this.add.slice(), ink: this.ink, last: this.last }; }
  back(k) { Object.assign(this, { ...k, add: k.add.slice(), memo: null }); }
  touch() { this.memo = null; }
  // open one that is already in the book
  load(w) { this.clear(); this.way = { path: w.path, was: w.was, man: w.man || findTurns(new Line(w.path)).map(t => [Math.round(t[0]), t[1], t[2] || '']) }; this.add = (w.add || []).map(s => s.slice()); }
  // The finished thing, or null if it is the normal route: way is what goes in the book, line the whole run with it in, shut the stretch of the normal line it replaces, open the same stretch on the new line
  out() {
    if (!this.way) return null; if (this.memo) return this.memo; const b = this.base, w = this.way, L = new Line(w.path), at = meets(b, L, w.was); if (!at) return null; const a = at.a.s, z = at.b.s;
    const line = new Line(tidy([...b.slice(0, a), ...w.path, ...b.slice(z, b.len)])), c = changed(b, line); if (!c) return null; const more = L.len - (z - a), man = [...this.own.filter(m => m[0] < a - 15), ...w.man.map(m => [a + m[0], ...m.slice(1)]), ...this.own.filter(m => m[0] > z + 15).map(m => [m[0] + more, ...m.slice(1)])];
    return this.memo = { way: { ...w, ...(this.add.length ? { add: this.add } : {}) }, line, man, more, shut: [c.a, c.b], open: [c.a, line.len - (b.len - c.b)] };
  }
  missed() { const o = this.out(), x = o && bend(this.v, o.way); return x ? x.missed : o ? null : []; }
  back2() { const o = this.out(); if (!o) return false; const l = new Line(o.way.path), rounds = o.way.man.filter(m => m[1] === 'ru').map(m => m[0]); for (let s = 15; s < l.len - 15; s += 10) if (Math.abs(turn(bearing(l.at(s), l.at(s + 14)), bearing(l.at(s - 14), l.at(s)))) > 160 && !rounds.some(m => s > m - 25 && s < m + 90)) return true; return false; } // right round a roundabout is not turning in the road
  // ---- where a drawing touches the route. Every place within r of p: on the line as it stands, or on the stretch it no longer uses. pos is how far along the normal route that is
  spots(p, r) {
    const o = this.out(), b = this.base, got = [], scan = (L, man, lo, hi, pos) => { let last = null; for (let s = lo; s < hi; s += 120) { const n = L.nearest(p, s, Math.min(hi, s + 120)); if (n.d > r) { last = null; continue; } const x = { L, man, s: n.s, d: n.d, pos: pos(n.s) }; if (last && x.s - last.s < 130) { if (x.d < last.d) Object.assign(last, x); } else got.push(last = x); } };
    if (!o) scan(b, this.own, 0, b.len, s => s); else { const [a, z] = o.shut, [f, g] = o.open; scan(o.line, o.man, 0, o.line.len, s => s < f ? s : s > g ? z + s - g : a + (s - f) / Math.max(1, g - f) * (z - a)); scan(b, this.own, a, z, s => s); } return got;
  }
  // Which end of a drawing is the start. Drawn the wrong way round is fine, it is the bus that has to go the right way
  join(ink, r, r2 = r) {
    const A = this.spots(ink[0], r), Z = this.spots(ink[ink.length - 1], r2), long = len(ink); let best = null;
    for (const a of A) for (const z of Z) { const gap = z.pos - a.pos, loop = gap < 0 && gap > -25 && long > 150, c = a.d + z.d + Math.abs(gap) * .03 + (gap < 0 ? loop ? 12 : 25 : 0); if (!best || c < best.c) best = { c, flip: gap < 0 && !loop, from: gap < 0 ? z : a, to: gap < 0 ? a : z }; }
    return { start: !!A.length, end: !!Z.length, best };
  }
  // carry on a drawing with the next stroke, whichever end it was picked up from
  static link(old, more, r) {
    if (!old) return { pts: more, r: [r, r] }; const ink = old.pts, a = ink[0], z = ink[ink.length - 1], p = more[0], q = more[more.length - 1], rev = l => l.slice().reverse(), d = [dist(z, p), dist(z, q) + r, dist(a, q) + r, dist(a, p) + r], k = d.indexOf(Math.min(...d)); let one = ink, two = more; if (k === 1) two = rev(more); if (k === 2) { one = more; two = ink; } if (k === 3) { one = rev(more); two = ink; }
    const L = new Line(one), end = L.nearest(two[0], Math.max(0, L.len - r * 3), L.len), all = L.nearest(two[0]), n = end.d < r * .5 || end.d <= all.d + r * .2 ? end : all; return { pts: [...(n.d < r ? L.slice(0, Math.max(1, n.s)) : one), ...two], r: k < 2 ? [old.r[0], r] : [r, old.r[1]] }; // started a bit before where the last one stopped
  }
  // ---- put a drawing on the roads and into the line. how: 'roads' or 'drawn'. Gives 'ok', 'same', 'apart' or 'stale'; last.note says what to tell them
  async draw(ink, o, how = 'roads', wide) {
    const I = Array.isArray(ink) ? { pts: ink, r: [o.touch, o.touch] } : wide ? { pts: ink.pts, r: [wide, wide] } : ink, j = this.join(I.pts, ...I.r); if (!j.best) return 'apart'; const { from, to, flip } = j.best, was = { way: this.way, add: this.add.slice() }, way = flip ? I.pts.slice().reverse() : I.pts, line = smooth(way, o.reach * .7);
    let got = null; if (how === 'roads') { got = await match(line, lead(from, o.reach, -1), lead(to, o.reach, 1), { ...o, loose: !!wide }); if (o.signal && o.signal.aborted) return 'stale'; }
    const res = this.put(from, to, got && got.pts ? got : freehand(way, from, to, o.reach)); this.ink = null; this.last = { ink: I, was, reach: o.reach, note: how === 'drawn' ? 'drawn' : typeof got === 'string' ? got : got.note || '' }; return res;
  }
  async again(o, how) { const l = this.last, k = this.keep(); this.back({ ...l.was, ink: null, last: null }); const r = await this.draw(l.ink, { ...o, reach: l.reach }, how); if (r === 'apart' || r === 'stale') this.back(k); else if (l.copied && this.last) this.last.copied = true; return r; }
  put(from, to, g) { // the line up to where it leaves, the new roads, and the line again from where it is back on
    const b = this.base, P = g.pts, L0 = from.L, L1 = to.L, n = len(P), a = g.free ? g.c0 : Math.min(g.c0, L0.nearest(P[0], g.c0 - 60, g.c0 + 5).s), z = g.free ? g.c1 : Math.max(g.c1, L1.nearest(P[P.length - 1], g.c1 - 5, g.c1 + 60).s); // the planner's road can start or finish a few yards along, so never step back to meet it
    const full = new Line(tidy([...L0.slice(0, a), ...P, ...L1.slice(z, L1.len)])), c = changed(b, full); this.memo = null; if (!c || hugs(b, c)) { this.way = null; this.add = []; return 'same'; }
    let man = [...from.man.filter(m => m[0] < a - 6), ...g.man.map(m => [a + m[0], ...m.slice(1)]), ...to.man.filter(m => m[0] > z + 6).map(m => [m[0] + a + n - z, ...m.slice(1)])];
    for (const t of findTurns(full)) if ((g.free ? t[0] > a - 25 && t[0] < a + n + 25 : Math.abs(t[0] - a) < 25 || Math.abs(t[0] - a - n) < 25) && !man.some(m => Math.abs(m[0] - t[0]) < 38)) man.push([t[0], t[1], '']); // a turn right on the seam falls between two answers
    man = man.filter(m => m[0] >= c.s && m[0] <= c.e && (m[1] !== 'u' || doublesBack(full, m[0]))).sort((x, y) => x[0] - y[0]).map(m => [Math.round(m[0] - c.s), ...m.slice(1)]).filter((m, i, l) => !i || m[0] - l[i - 1][0] > 4 || m[1] !== l[i - 1][1]);
    const path = ease(b, c.path), L = new Line(path); this.way = { path, was: c.was, man }; this.add = this.add.filter(s => L.nearest([s[1], s[2]]).d < 40); return this.out() ? 'ok' : 'same';
  }
  // ---- the same roads the other way round, from what the other direction does
  async copy(o, x) {
    const t = o.out(); if (!t) return 'apart'; const ink = t.line.slice(...t.open).reverse(), j = this.join(ink, 45).best; if (!j || j.flip || j.to.pos - j.from.pos < 5 || j.to.pos - j.from.pos > (t.shut[1] - t.shut[0]) * 1.8 + 400) return 'apart';
    const was = { way: this.way, add: this.add.slice() }, near = { ...x, reach: 14, tol: 48 }, a = lead(j.from, 14, -1), z = lead(j.to, 14, 1); let got = await match(ink, a, z, near, true), note = ''; if (x.signal && x.signal.aborted) return 'stale'; if (typeof got === 'string') { if (got === 'signal') return got; got = await round(ink, a, z, near, this.base, j); note = 'oneway back'; if (typeof got === 'string') return got; }
    this.add = []; const res = this.put(j.from, j.to, got); this.ink = null; this.last = { ink: { pts: ink, r: [45, 45] }, was, reach: 14, note, copied: true }; return res;
  }
}
// The last bit of the route before the drawing starts, or the first bit after it ends, so that the road finder knows which way the bus is facing. The last few yards are left out: that is where fingers start late or early
function lead(x, reach, dir) { const far = dir < 0 ? Math.max(0, x.s - 160) : Math.min(x.L.len, x.s + 160), gap = Math.min(reach * 1.2, Math.abs(x.s - far) / 2), l = dir < 0 ? [far, x.s - gap] : [x.s + gap, far]; return { at: far, pts: l[1] - l[0] > 5 ? even(x.L, 25, ...l) : [], head: x.L.heading(far, 14, 14), end: x.L.at(far) }; }
function even(L, step, a = 0, b = L.len) { const n = Math.max(1, Math.round((b - a) / step)), out = []; for (let i = 0; i <= n; i++) out.push(L.at(a + (b - a) * i / n)); return out; }
function smooth(pts, w) { // take the shake out of a finger
  const L = new Line(tidy(pts)), step = Math.max(4, w / 2); if (L.len < w * 2) return tidy(pts); const p = even(L, step), k = 2; return p.map((q, i) => { const r = Math.min(k, i, p.length - 1 - i), l = p.slice(i - r, i + r + 1); return [l.reduce((n, x) => n + x[0], 0) / l.length, l.reduce((n, x) => n + x[1], 0) / l.length]; });
}
// a corner cut a few feet differently is still the normal route
const hugs = (b, c) => { const L = new Line(c.path); if (Math.abs(L.len - c.was) > 20) return false; for (let s = 0; s <= L.len; s += 6) if (b.nearest(L.at(s), Math.max(0, c.a - 130), Math.min(b.len, c.b + 60)).d > 12) return false; return true; };
// Just as it was drawn, for a road that is not on the map. The bits traced along the route itself come off, so it leaves and joins cleanly
function freehand(ink, from, to, reach) {
  let l = smooth(ink, reach), s = from.s, z = to.s; const near = reach * .8; while (l.length > 2) { const n = from.L.nearest(l[0], s, s + 60); if (n.d > near) break; s = n.s; l = l.slice(1); } while (l.length > 2) { const n = to.L.nearest(l[l.length - 1], Math.max(0, z - 60), z); if (n.d > near) break; z = n.s; l = l.slice(0, -1); }
  return { pts: [from.L.at(s), ...simplify(l, reach * .3), to.L.at(z)], man: [], c0: s, c1: z, free: true };
}
// Which roads did they mean? Lay the drawing over the map. If that wanders off, go by way of points along it. If only a road the wrong way round fits, use it and say so. Gives the roads, or a word for why not.
async function match(ink, a, z, o, legal) {
  const guide = tidy([...a.pts, ...ink, ...z.pts]), G = new Line(guide), tol = o.tol || hold(o.reach * 2, 36, 110), I = new Line(ink); let said = 'none';
  const judge = t => { if (!t || t.pts.length < 2) return null; const L = new Line(t.pts); let off = 0, at = 0; for (let s = 0; s <= G.len; s += 12) { const d = L.nearest(G.at(s)).d; if (d > off) { off = d; at = s; } } for (let s = 0; s <= L.len; s += 12) off = Math.max(off, G.nearest(L.at(s)).d); return { ...t, off, at, ok: off <= tol && L.len < G.len * 1.3 + 120 && L.len > G.len * .7 - 100 && dist(t.pts[0], guide[0]) < 45 + o.reach && dist(t.pts[t.pts.length - 1], guide[guide.length - 1]) < 45 + o.reach }; };
  const done = (t, note) => ({ pts: t.pts, man: t.man, note, c0: a.at, c1: z.at }), bus = COSTING.costing_options.bus, shape = encode(even(G, hold(o.reach * .8, 10, 25)), 6);
  const trace = async free => { const r = await post('trace_route', { ...COSTING, ...(free ? { costing_options: { bus: { ...bus, ignore_oneways: true, ignore_access: true, ignore_restrictions: true } } } : {}), encoded_polyline: shape, shape_match: 'map_snap', trace_options: { search_radius: Math.round(hold(o.reach * 2, 35, 100)), gps_accuracy: Math.round(hold(o.reach * .7, 8, 50)), turn_penalty_factor: 200 } }, o); if (r === 'signal') said = r; return r && r !== 'signal' ? judge(readTrip(r)) : null; };
  if (o.loose) { const at = [...mids(ink, hold(o.reach * .7, 12, 40)), Math.max(0, I.len - 4)], r = await follow([a.end, ...at.map(s => I.at(s)), z.end], a.head, z.head, o); if (typeof r === 'string') return r === 'signal' || r === 'stale' ? r : 'off'; const L = new Line(r.pts); for (let s = 0; s <= I.len; s += 12) if (L.nearest(I.at(s)).d > tol) return 'off'; return done(r, ''); } // stopped short of the route: the road finder fills in the rest
  let t = await trace(); if (t && t.ok) return done(t, ''); if (said === 'signal') return said; if (o.signal && o.signal.aborted) return 'stale';
  const pins = mids(ink, hold(o.reach * .7, 12, 40)); let was = Infinity; for (let k = 0; k < 4; k++) { const r = await follow([a.end, ...pins.map(s => I.at(s)), z.end], a.head, z.head, o); if (r === 'signal' || r === 'stale') return r; if (typeof r === 'string') break; const q = judge(r); if (q && q.ok) return done(q, ''); if (!q || q.off > was - 15) break; was = q.off; const s = I.nearest(G.at(q.at)).s; if (pins.some(x => Math.abs(x - s) < 30)) break; pins.push(s); pins.sort((x, y) => x - y); }
  if (legal) return 'off'; t = await trace(true); if (o.signal && o.signal.aborted) return 'stale'; if (said === 'signal') return said; return t && t.ok ? done(t, 'oneway') : 'off';
}
// a point in the middle of each straight bit of a drawing, well away from the corners
function mids(ink, tol) { const L = new Line(ink), c = [0]; for (const p of simplify(ink, tol).slice(1)) c.push(L.nearest(p, c[c.length - 1], L.len).s); const out = []; for (let i = 1; i < c.length; i++) if (c[i] - c[i - 1] > 60) out.push((c[i] + c[i - 1]) / 2); if (!out.length) out.push(L.len / 2); return out.length > 14 ? mids(ink, tol * 1.6) : out; }
// The way back when some of it is one way: as near as the roads allow. A point on a one-way street can send the bus round the block, so take off the ones that do.
async function round(ink, a, z, o, base, j) {
  const I = new Line(ink), want = I.len * 1.1 + 200 + dist(a.end, ink[0]) + dist(z.end, ink[ink.length - 1]); let far = null; for (let s = j.from.pos; s <= j.to.pos; s += 15) { const p = base.at(s), d = I.nearest(p).d; if (!far || d > far.d) far = { p, d }; } const no = far && far.d > 40 ? [far.p] : []; // keep off the road that is shut
  let pins = mids(ink, 20).map(s => I.at(s)); const go = l => follow([a.end, ...l, z.end], a.head, z.head, { ...o, reach: 35, no }); let now = await go(pins); if (typeof now === 'string') return now;
  for (let k = 0; k < 5 && pins.length > 1; k++) { const L = new Line(now.pts); if (L.len <= want) break; const at = [0]; for (const p of pins) at.push(L.nearest(p, at[at.length - 1], L.len).s); at.push(L.len); const nodes = [a.end, ...pins, z.end]; let worst = -1, w = 60; pins.forEach((_, i) => { const x = at[i + 2] - at[i] - dist(nodes[i], nodes[i + 2]); if (x > w) { w = x; worst = i; } }); if (worst < 0) break; const less = pins.filter((_, i) => i !== worst), r = await go(less); if (r === 'stale' || r === 'signal') return r; if (typeof r === 'string' || len(r.pts) > L.len - 60) break; pins = less; now = r; }
  return { ...now, c0: a.at, c1: z.at };
}
// Two maps of the same road can lie a few feet apart. Slide from one to the other over the first and last few yards so there is no kink.
function ease(base, path) {
  const one = p => { const L = new Line(p), q = base.nearest(p[0]).p, off = [q[0] - p[0][0], q[1] - p[0][1]]; if (dist(q, p[0]) < .5 || L.len < 90) return p; const out = []; for (let s = 0; s < 45; s += 5) { const c = L.at(s), k = 1 - s / 45; out.push([c[0] + off[0] * k, c[1] + off[1] * k]); } return out.concat(L.slice(45, L.len)); };
  return one(one(path).slice().reverse()).slice().reverse().map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
}
// Ask the road planner for a way through some points. Which bus fits is for the screen to say.
async function follow(nodes, h0, h1, o) {
  const n = nodes.length - 1, at = (p, i, heads) => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6), type: i && i < n ? 'through' : 'break', radius: i && i < n ? Math.round(o.reach || 25) : 12, ...(heads && (!i || i === n) ? { heading: Math.round(i ? h1 : h0) % 360, heading_tolerance: 50 } : {}) }), crow = len(nodes); let best = null, said = 'none';
  for (const heads of [true, false]) {
    const r = await post('route', { ...COSTING, locations: nodes.map((p, i) => at(p, i, heads)), ...(o.no && o.no.length ? { exclude_locations: o.no.map(p => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6) })) } : {}) }, o); if (o.signal && o.signal.aborted) return 'stale'; if (r === 'signal') return r; if (!r) continue;
    const w = readTrip(r); if (w.pts.length < 2) continue; const L = new Line(w.pts); if (L.len > crow * 6 + 900) { said = 'far'; continue; } if (dist(w.pts[0], nodes[0]) > 30 || dist(w.pts[w.pts.length - 1], nodes[n]) > 30) continue; // it started from some other road
    const off = Math.max(0, ...nodes.slice(1, -1).map(p => L.nearest(p).d)); if (off <= Math.max(35, (o.reach || 25) + 15)) return w; if (!best || off < best.off) best = { ...w, off };
  }
  return best && best.off < Math.max(120, (o.reach || 25) * 3) ? best : said;
}
async function post(what, body, o) { // the answer, null if there is no such way, or 'signal'
  const get = o.get || ((...a) => fetch(...a)); try {
    for (let k = 0; ; k++) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 9000), stop = () => c.abort(); if (o.signal) { if (o.signal.aborted) return 'signal'; o.signal.addEventListener('abort', stop); }
      const go = headers => get(VALHALLA + what, { method: 'POST', body: JSON.stringify(body), headers, signal: c.signal }); let r;
      try { try { r = await go({ 'Content-Type': 'application/json', 'X-Client-Id': 'jmb-driver-route-builder' }); } catch (e) { if (e.name === 'AbortError') throw e; r = await go({}); } if (r.status === 429 || r.status >= 500) { if (k > 1) return 'signal'; } else return r.ok ? (await r.json()).trip || null : null; } finally { clearTimeout(t); if (o.signal) o.signal.removeEventListener('abort', stop); }
      await new Promise(f => setTimeout(f, 1200 * (k + 1)));
    }
  } catch { return 'signal'; }
}
// put together what goes in the book: the first direction where it has always been, the other one beside it
export function pack(old, ways) { const p = { ...old }; for (const k of ['path', 'was', 'man', 'via', 'no', 'add', 'more', 'fix']) delete p[k]; Object.assign(p, ways[0]); if (ways.length > 1) p.more = ways.slice(1); return p; }
