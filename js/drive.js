// The satnav brain: works out where the bus is on its route, what is next, and what to warn about.
// No drawing in here, so it can be tested on its own.
import { Line, decode, dist, bearing, turn, move, findTurns, MI } from './geo.js';
import { check } from './signs.js';
import { readLines } from './mvt.js';

export function prepare(v) {
  const line = new Line(decode(v.line)), k = v.len ? line.len / v.len : 1;
  const stops = (v.stops || []).map((s, i) => ({ i, n: s[0], p: [s[1], s[2]], s: Math.min(line.len, s[3] * k), c: s[4] }));
  const turns = (v.man ? v.man.map(m => [m[0] * k, m[1], m[2] || '', m[3]]) : findTurns(line)).map((m, i, l) => ({ s: m[0], k: m[1], name: m[2], n: m[3] || 0, stay: !!m[2] && i > 0 && l[i - 1][2] === m[2] }));
  // right round a roundabout: does it go back along the same road, or off at the last exit before it?
  for (const t of turns) if (t.k === 'ru' && t.s > 60) { const a = line.at(t.s - 60); for (let s = t.s + 60; s < t.s + 420 && !t.back; s += 15) t.back = dist(line.at(s), a) < 18; }
  return { v, line, stops, turns, named: false };
}

// Limits that sit on the route itself (a bridge over the top of it, or a road crossing under, does not count)
export function onRoute(run, hazards, wide = 15) {
  const b = run.line.bounds(), out = [];
  for (const h of hazards) {
    if (h.p[0] < b[0] - .001 || h.p[0] > b[2] + .001 || h.p[1] < b[1] - .001 || h.p[1] > b[3] + .001) continue;
    let from = 0; // a route can pass the same place twice
    for (let n = 0; n < 4; n++) {
      const q = run.line.nearest(h.p, from); if (q.d > wide) break;
      let ok = true; if (h.b != null) { const a = Math.abs(turn(run.line.heading(q.s, 12, 12), h.b)) % 180; ok = Math.min(a, 180 - a) < 38; }
      if (ok) out.push({ ...h, s: q.s }); from = q.s + 250; if (from > run.line.len) break;
    }
  }
  return out.sort((a, b2) => a.s - b2.s);
}

// Fill in missing road names from the map
export async function nameTurns(run, getTile) {
  if (run.named) return; run.named = true; const cache = new Map();
  for (const t of run.turns) {
    if (t.name) continue; const s = Math.min(run.line.len, t.s + (t.k[0] === 'r' && t.k.length === 2 ? 95 : 42)), p = run.line.at(s), h = run.line.heading(s, 14, 14);
    const n = 2 ** 14, fx = (p[0] + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(p[1] * Math.PI / 180)) / Math.PI) / 2 * n, x = Math.floor(fx), y = Math.floor(fy), key = x + '/' + y;
    if (!cache.has(key)) cache.set(key, (async () => { try { const b = await getTile(14, x, y); return b ? readLines(b, 'transportation_name') : []; } catch { return []; } })());
    const m = 40075017 * Math.cos(p[1] * Math.PI / 180) / n, qx = fx - x, qy = fy - y; let best = null;
    for (const f of await cache.get(key)) {
      const nm = f.props.name || f.props['name:latin'] || f.props.ref; if (!nm || /^(path|track|rail|ferry)$/.test(f.props.class)) continue;
      for (const l of f.lines) for (let i = 1; i < l.length; i++) {
        const [ax, ay] = l[i - 1], [bx, by] = l[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (!l2) continue;
        const u = Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / l2)), d = Math.hypot(qx - ax - u * dx, qy - ay - u * dy) * m;
        if (d > 16 || (best && d > best.d)) continue;
        const a = Math.abs(turn(Math.atan2(dx, -dy) * 180 / Math.PI, h)) % 180; if (Math.min(a, 180 - a) > 28) continue; best = { d, nm };
      }
    }
    if (best) t.name = best.nm;
  }
}

// Inside a bus station the stance can change and buses go round it all sorts of ways, so nobody is off route in there. Buchanan is twice the size of the rest
const STATION = /\bbus (station|stance)s?\b|town centre stances/i, stations = run => run.stops.filter(s => STATION.test(s.n)).map(s => ({ s: s.s, p: s.p, r: /buchanan/i.test(s.n) ? 180 : 90, first: s.i === 0, last: s.i === run.stops.length - 1 }));
export class Drive {
  constructor({ run, trip = null, hazards = [], cams = [], bus, practice = false, from = 0 }) {
    Object.assign(this, { run, line: run.line, trip, bus, practice });
    this.all = hazards; this.haz = onRoute(run, hazards).map(h => ({ ...h, level: check(h, bus) })); this.eyes = cams; this.cams = onRoute(run, cams, 32);
    this.s = from; this.v = 0; this.on = practice; this.joined = practice; this.miss = 0; this.seen = 0; this.jump = 0;
    this.yards = stations(run); this.still = 0; this.fix = null; this.pos = this.line.at(from); this.brg = this.line.heading(from); this.rate = 1; this.paused = false;
    this.clock = trip ? trip.start * 60 : null; this.finished = false; this.way = null; this.reverse = false;
    if (practice) this.plan = this.speeds();
  }
  // ---- timetable
  due(s) { // seconds after departure the bus should be at distance s
    if (!this.trip || !this.trip.prof) return null; const st = this.run.stops, pr = this.trip.prof; if (st.length < 2 || pr.length !== st.length) return null;
    let i = 1; while (i < st.length - 1 && st[i].s < s) i++;
    const a = st[i - 1], b = st[i], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 1; return (pr[i - 1] + (pr[i] - pr[i - 1]) * t) * 60;
  }
  late(nowSec) { // + late, - early, in minutes
    const d = this.due(this.s); if (d == null || !this.on) return null; let now = this.practice ? this.clock : nowSec; if (now == null) return null;
    let x = now - (this.trip.start * 60 + d); if (x < -43200) x += 86400; if (x > 43200) x -= 86400; const m = x / 60; if (Math.abs(m) > 90) return null; // a different journey from the one picked
    // times are published to the minute, so a bus at 07:22:50 is still on time for 07:22
    return m >= 1 ? Math.floor(m) : m <= -0.5 ? Math.round(m) || -1 : 0;
  }
  // ---- practice drive
  speeds() {
    const st = this.run.stops, pr = this.trip && this.trip.prof, L = this.line.len, out = [];
    for (let s = 0; s <= L + 50; s += 50) {
      let v = 12; if (pr && st.length > 2) { const a = this.due(Math.max(0, s - 1100)), b = this.due(Math.min(L, s + 1100)), d = Math.min(L, s + 1100) - Math.max(0, s - 1100); v = d / Math.max(45, b - a) * 1.12; }
      out.push(Math.max(6.5, Math.min(27.5, v)));
    }
    return out;
  }
  practiceStep(dt) {
    if (this.paused) { this.v += (0 - this.v) * Math.min(1, dt * 3); return; }
    const d = dt * this.rate; if (this.reverse) { this.v += Math.max(-3.2 * d, Math.min(1.5 * d, this.plan[Math.min(this.plan.length - 1, Math.floor(this.s / 50))] - this.v)); this.s = Math.max(0, this.s - this.v * d); this.finished = false; if (this.clock != null) { const u = this.due(this.s); this.clock = u == null ? this.clock - d : this.trip.start * 60 + u; } if (this.s <= 0) { this.v = 0; this.reverse = false; this.paused = true; } return; }
    let want = this.plan[Math.min(this.plan.length - 1, Math.floor(this.s / 50))];
    for (const t of this.run.turns) { const g = t.s - this.s; if (g < -14) continue; if (g > 160) break; if (/^(l|r|h.|u|r.)$/.test(t.k)) want = Math.min(want, Math.max(t.k[0] === 'r' && t.k.length > 1 ? 8 : 6, Math.sqrt(Math.max(0, g) * 2.4) + 5.5)); }
    const due = this.due(this.s); if (due != null) want *= Math.max(.6, Math.min(1.3, 1 + (this.clock - this.trip.start * 60 - due) / 60 * .16)); // ease off if early, press on if late
    want = Math.min(want, 29, Math.sqrt(Math.max(0, this.line.len - this.s) * 2) + 1.5);
    this.v += Math.max(-3.2 * d, Math.min(1.5 * d, want - this.v)); this.v = Math.max(0, this.v);
    this.s = Math.min(this.line.len, this.s + this.v * d); if (this.clock != null) this.clock += d;
    if (this.line.len - this.s < 4) { this.finished = true; this.v = 0; }
  }
  // ---- a new GPS reading: {p:[lon,lat], acc, v, head, t}
  feed(f) {
    if (this.practice) return; const last = this.fix; if (last && f.t <= last.t) return;
    if (f.acc > 120 && last && f.t - last.t < 8000) return;
    const dt = last ? Math.min(12, (f.t - last.t) / 1000) : 1, gone = last ? dist(last.p, f.p) : 0;
    let v = f.v; if (v == null || !(v >= 0)) v = last ? gone / dt : 0; v = Math.min(42, v); this.v = last ? this.v + (v - this.v) * .65 : v;
    let head = v > 1.8 && f.head != null && f.head >= 0 ? f.head : gone > 7 ? bearing(last.p, f.p) : this.head; this.head = head;
    this.fix = { ...f, v, head }; this.t0 = f.t;
    const mv = v > 1.8 && head != null, tol = 26 + Math.min(34, f.acc || 12), agree = h => !mv || Math.abs(turn(this.line.heading(h.s), head)) < 70; let hit = null;
    if (this.joined) { hit = this.line.nearest(f.p, this.sf - 45, this.sf + 110 + v * dt * 2.4, mv ? head : null); if (hit.d > tol || (!agree(hit) && hit.d > 12)) hit = null; }
    if (!hit) {
      let h = this.line.nearest(f.p, 0, 450, mv ? head : null); if (this.joined || h.d > tol || !agree(h)) h = this.line.nearest(f.p, 0, Infinity, mv ? head : null);
      if (h.d <= tol && agree(h)) { this.jump = this.lastJump != null && Math.abs(h.s - this.lastJump) < 60 + v * dt * 3 ? this.jump + 1 : 1; this.lastJump = h.s; if (!this.joined || this.jump >= 3) { hit = h; this.s = h.s; this.jump = 0; } }
    }
    if (hit) { this.sf = hit.s; if (!this.on) { this.on = true; if (Math.abs(this.s - hit.s) > 25) this.s = hit.s; } this.joined = true; this.miss = 0; if (hit.s > this.seen) this.seen = hit.s; }
    const at = this.yards.find(y => dist(y.p, f.p) < y.r && (this.joined ? Math.abs(y.s - this.sf) < y.r * 1.5 : y.first)); this.still = v < 1 ? this.still + 1 : 0;
    if (!hit && at) { if (!this.joined) { this.joined = true; this.sf = this.s = at.s; } this.on = true; this.miss = 0; }
    else if (!hit) { this.miss++; if (this.miss >= 3 || !this.joined) this.on = false; }
    if (this.on) this.way = null; else if (this.way) { const w = this.way, q = w.line.nearest(f.p, Math.max(0, w.s - 40), w.s + 140 + v * dt * 2.4, mv ? head : null); if (q.d <= tol + 6 && (!mv || Math.abs(turn(w.line.heading(q.s), head)) < 75 || q.d < 12)) { w.s = q.s; w.miss = 0; } else if (++w.miss >= 4) this.way = null; } // left the way back as well: look for another
    const end = this.line.len - (this.sf || 0), home = at && at.last; if (this.on && v < 2.5 && this.seen > this.line.len * .5 && (end < 30 || home && this.still > 8 && end < at.r * 1.35)) this.finished = true; else if (end > 80 && !home) this.finished = false; // parked on another stance is finished too
  }
  setWay(w) { if (!this.on) this.way = { ...w, s: 0, miss: 0 }; }
  // ---- every screen refresh
  frame(dt, now) {
    dt = Math.min(.25, dt);
    if (this.practice) this.practiceStep(dt);
    else if (this.fix) {
      const age = Math.min(2.6, Math.max(0, (now - this.t0) / 1000)), v = this.v < .6 ? 0 : this.v;
      if (this.on) { const to = Math.min(this.line.len, this.sf + v * age), gap = to - this.s; if (gap < -45 || gap > 160) this.s = to; else this.s = Math.max(gap < -6 ? this.s - 8 * dt : this.s, this.s + v * dt + gap * Math.min(1, dt * 1.5)); this.s = Math.max(0, Math.min(this.line.len, this.s)); }
    }
    let p, h;
    if (this.on) { p = this.line.at(this.s); h = this.line.heading(this.s, 7, 10 + this.v * .9); }
    else if (this.fix) { const age = Math.min(1.6, Math.max(0, (now - this.t0) / 1000)), q = move(this.fix.p, this.head || 0, this.v > 1 ? this.v * age : 0), k = Math.min(1, dt * 3.2); p = dist(this.pos, q) > 250 ? q : [this.pos[0] + (q[0] - this.pos[0]) * k, this.pos[1] + (q[1] - this.pos[1]) * k]; h = this.head == null ? this.brg : this.head; }
    else { p = this.pos; h = this.brg; }
    if (this.on && dist(this.pos, p) < 60 && !this.practice) { const k = Math.min(1, dt * 7); p = [this.pos[0] + (p[0] - this.pos[0]) * k, this.pos[1] + (p[1] - this.pos[1]) * k]; }
    this.pos = p; this.brg = (this.brg + turn(h, this.brg) * (1 - Math.exp(-dt * (this.practice ? Math.min(6, 2.4 * Math.sqrt(this.rate)) : 2.4))) + 360) % 360;
  }
  // ---- what to show
  info(nowSec) {
    const st = this.run.stops, s = this.s, o = { on: this.on, joined: this.joined, mph: this.v * 3600 / MI, left: this.line.len - s, finished: this.finished, late: this.late(nowSec) };
    o.stop = st.find(x => x.s > s + (x.i === 0 ? -12 : 4)) || st[st.length - 1] || null; if (o.stop) { o.stopIn = Math.max(0, o.stop.s - s); o.last = o.stop.i === st.length - 1; if (this.trip && this.trip.prof && this.trip.prof.length === st.length) o.due = this.trip.start + this.trip.prof[o.stop.i]; }
    const i = this.run.turns.findIndex(t => t.s > s - 5); if (i >= 0) { o.turn = this.run.turns[i]; o.turnIn = Math.max(0, o.turn.s - s); const n = this.run.turns[i + 1]; if (n && n.s - o.turn.s < 130) o.then = n; }
    if (this.on) { const far = Math.max(400, this.v * 22), c = this.cams.find(x => x.s > s - 12 && x.s - s < far); if (c) { o.cam = c; o.camIn = Math.max(0, c.s - s); } } else if (this.fix && this.head != null) { let c = null; for (const x of this.eyes) { const d = dist(this.fix.p, x.p); if (d < 400 && (!c || d < o.camIn) && Math.abs(turn(bearing(this.fix.p, x.p), this.head)) < 28) { c = o.cam = x; o.camIn = d; } } }
    if (this.on) { const reach = this.v > 17 ? 1700 : 850; o.warn = this.haz.filter(h => h.s > s - 14 && h.s - s < reach && h.level !== 'na' && (h.level !== 'ok' || h.s - s < 420)).sort((a, b) => (b.level === 'no') - (a.level === 'no') || a.s - b.s)[0] || null; if (o.warn) o.warnIn = Math.max(0, o.warn.s - s); }
    else if (this.fix) {
      const n = this.line.nearest(this.fix.p, this.joined ? Math.max(0, this.seen - 300) : 0, Infinity); o.back = n.p; o.backIn = dist(this.fix.p, n.p); o.backBrg = bearing(this.fix.p, n.p);
      let best = null; for (const h of this.all) { const d = dist(this.fix.p, h.p); if (d > 550) continue; const l = check(h, this.bus); if (l !== 'no' && l !== 'tight') continue; if (this.head != null && this.v > 1.5 && Math.abs(turn(bearing(this.fix.p, h.p), this.head)) > 48 && d > 45) continue; if (!best || d < best.d) best = { ...h, d, level: l }; }
      const w = this.way; if (w) { const i = w.turns.findIndex(t => t.s > w.s - 5), t = w.turns[i], n = w.turns[i + 1]; o.way = { left: Math.max(0, w.line.len - w.s), ...(i >= 0 ? { turn: t, turnIn: Math.max(0, t.s - w.s) } : {}), ...(i >= 0 && n && n.s - t.s < 130 ? { then: n } : {}) }; if (!best) { const z = w.haz.find(h => h.s > w.s - 14 && h.s - w.s < 420 && h.level !== 'na'); if (z) best = { ...z, d: Math.max(0, z.s - w.s) }; } }
      if (best) { o.warn = best; o.warnIn = best.d; }
    }
    return o;
  }
}
