// A diversion in the making, one direction of it: the normal line, the pins somebody has pulled it to, and the roads between them.
import { Line, dist, decode, turn, bearing, findTurns, doublesBack } from './geo.js';
import { changed, bend } from './data.js';
import { VALHALLA, COSTING, readTrip } from './sync.js';

const todo = () => ({ pts: null, man: [], todo: true }), len = pts => pts.reduce((n, p, i) => i ? n + dist(pts[i - 1], p) : 0, 0);
export class Way {
  constructor(v) { this.v = v; this.base = new Line(decode(v.line)); this.add = []; this.src = null; this.clear(); }
  clear() { this.on = this.fresh = false; this.A = this.B = 0; this.pins = []; this.legs = []; this.no = []; this.touch(); } // no: spots on the normal line the bus must keep off, because that is where it was pulled away from
  touch() { this.src = null; this.memo = null; }
  keep() { return { on: this.on, A: this.A, B: this.B, pins: this.pins.slice(), legs: this.legs.slice(), add: this.add.slice(), no: this.no.slice(), fresh: this.fresh, src: this.src }; }
  back(k) { Object.assign(this, { ...k, pins: k.pins.slice(), legs: k.legs.slice(), add: k.add.slice(), no: k.no.slice(), memo: null }); }
  // open one that is already in the book
  load(w) {
    const b = this.base, L = new Line(w.path), a = b.nearest(w.path[0], 0, Infinity, L.heading(0, 0, 18)), z = b.nearest(w.path[w.path.length - 1], a.s + 5, a.s + w.was * 1.4 + 300), man = w.man || findTurns(L).map(t => [Math.round(t[0]), t[1], t[2] || '']);
    let at = w.via && w.via.length ? [] : null; if (at) for (const p of w.via) at.push(L.nearest(p, at.length ? at[at.length - 1] + 5 : 5, L.len - 5).s); else { at = []; const t = man.map(m => m[0]).filter(x => x > 40 && x < L.len - 10); for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > 90) at.push((t[i] + t[i - 1]) / 2); if (!at.length) at = [L.len / 2]; }
    Object.assign(this, { on: true, A: a.s, B: z.s, fresh: false, pins: at.map(s => L.at(s)), no: (w.no || []).slice(), add: (w.add || []).map(s => s.slice()) }); const cut = [0, ...at, L.len]; this.legs = cut.slice(1).map((e, i) => ({ pts: L.slice(cut[i], e), man: man.filter(m => m[0] >= cut[i] && m[0] < e).map(m => [m[0] - cut[i], ...m.slice(1)]) })); this.src = w; this.memo = null;
  }
  node(i) { return i === 0 ? this.base.at(this.A) : i > this.pins.length ? this.base.at(this.B) : this.pins[i - 1]; }
  raw() { return this.legs.flatMap((l, i) => { const p = l.pts || [this.node(i), this.node(i + 1)]; return i ? p.slice(1) : p; }); } // what to draw while it is moving
  waiting() { return this.legs.some(l => l.todo); }
  // ---- the pulls. Each one marks the roads either side of it to be found again.
  begin(s, p) { this.touch(); this.on = this.fresh = true; this.from = s; this.no = [this.base.at(s)]; this.pins = [p]; this.legs = [todo(), todo()]; this.reach(p); }
  reach(p, k = 1) { const w = Math.min(6000, (260 + dist(this.base.at(this.from), p) * 1.5) * k); this.A = Math.max(0, this.from - w); this.B = Math.min(this.base.len, this.from + w); }
  insert(i, p) { this.touch(); this.pins.splice(i, 0, p); this.legs.splice(i, 1, todo(), todo()); }
  outside(s, p) { this.no.push(this.base.at(s)); const o = this.shut(); if (s < o[0]) { this.insert(0, p); this.A = Math.max(0, Math.min(this.A, s - 500)); return 0; } this.insert(this.pins.length, p); this.B = Math.min(this.base.len, Math.max(this.B, s + 500)); return this.pins.length - 1; }
  move(i, p) { this.touch(); this.pins[i] = p; this.legs[i] = todo(); this.legs[i + 1] = todo(); }
  drop(i) { this.touch(); this.pins.splice(i, 1); this.legs.splice(i, 2, todo()); if (!this.pins.length) { const k = this.add; this.clear(); this.add = k; } }
  shutAt(i, s) { this.touch(); if (s == null) this.no.splice(i, 1); else this.no[i] = this.base.at(s); this.legs = this.legs.map(todo); }
  end(which, s) { this.touch(); if (which === 'start') { this.A = Math.max(0, Math.min(s, this.B - 40)); this.legs[0] = todo(); } else { this.B = Math.min(this.base.len, Math.max(s, this.A + 40)); this.legs[this.legs.length - 1] = todo(); } }
  // ---- the finished thing: the new roads from just before the bus turns off to just after it is back on, or null if nothing is different
  out() {
    if (!this.on) return null; if (this.memo) return this.memo; if (this.waiting()) return null; const b = this.base, way = this.legs.flatMap((l, i) => i ? l.pts.slice(1) : l.pts), W = new Line(way);
    const A = Math.min(this.A, b.nearest(way[0], this.A - 60, this.A + 5).s), B = Math.max(this.B, b.nearest(way[way.length - 1], this.B - 5, this.B + 60).s); // the planner's road can start or finish a few yards along, so never step back to meet it
    const full = new Line([...b.slice(0, A), ...way, ...b.slice(B, b.len)].filter((p, i, z) => !i || dist(p, z[i - 1]) > .3)), c = changed(b, full); if (!c) return null;
    let man; if (this.src && this.src.man) man = null; else {
      const own = this.v.man || findTurns(b).map(t => [Math.round(t[0]), t[1], t[2] || '']); man = own.filter(m => m[0] < A - 6).map(m => m.slice()); let at = A; const joins = [];
      this.legs.forEach((l, i) => { const n = len(l.pts); for (const m of l.man) man.push([at + m[0], ...m.slice(1)]); at += n; if (i < this.legs.length - 1 || l.free) joins.push([at, l.free ? n + 20 : 25]); }); const add = at - B; for (const m of own) if (m[0] > B + 6) man.push([m[0] + add, ...m.slice(1)]);
      for (const t of findTurns(full)) if (joins.some(([s, r]) => t[0] > s - r && t[0] < s + 25) && !man.some(m => Math.abs(m[0] - t[0]) < 38)) man.push([t[0], t[1], '']); // a turn right on a pin falls between two answers
      man = man.filter(m => m[0] >= c.s && m[0] <= c.e && (m[1] !== 'u' || doublesBack(full, m[0]))).sort((x, y) => x[0] - y[0]).map(m => [Math.round(m[0] - c.s), ...m.slice(1)]).filter((m, i, z) => !i || m[0] - z[i - 1][0] > 4 || m[1] !== z[i - 1][1]);
    }
    const path = ease(b, c.path), o = this.src ? this.src : { path, was: c.was, man, via: this.pins.map(p => p.map(x => +x.toFixed(5))) }; const keep = { path: o.path, was: o.was, ...(o.man ? { man: o.man } : {}), ...(o.via ? { via: o.via } : {}), ...(this.no.length ? { no: this.no.map(p => p.map(x => +x.toFixed(5))) } : {}), ...(this.add.length ? { add: this.add } : {}) };
    return this.memo = { way: keep, shut: [c.a, c.b], len: new Line(keep.path).len, more: W.len - (B - A) };
  }
  shut() { const o = this.memo || this.out(); return o ? o.shut : [this.A, this.B]; }
  ends() { const o = this.out(); return o ? o.shut.map(s => this.base.at(s)) : null; }
  missed() { const o = this.out(), x = o && bend(this.v, o.way); return x ? x.missed : o ? null : []; }
  back2() { const o = this.out(); if (!o) return false; const l = new Line(o.way.path), rounds = (o.way.man || []).filter(m => m[1] === 'ru').map(m => m[0]); for (let s = 15; s < l.len - 15; s += 10) if (Math.abs(turn(bearing(l.at(s), l.at(s + 14)), bearing(l.at(s - 14), l.at(s)))) > 160 && !rounds.some(m => s > m - 25 && s < m + 90)) return true; return false; } // right round a roundabout is not turning in the road
  // the same roads the other way round, from the other direction's pins
  mirror(o) {
    const x = o.out(); if (!x) return false; const [p, q] = x.shut.map(s => o.base.at(s)), a = this.base.nearest(q, 0, Infinity, (o.base.heading(x.shut[1]) + 180) % 360), b = this.base.nearest(p, a.s + 10, Infinity, (o.base.heading(x.shut[0]) + 180) % 360); if (a.d > 45 || b.d > 45 || b.s - a.s < 20 || b.s - a.s > (x.shut[1] - x.shut[0]) * 1.8 + 400) return false;
    this.touch(); this.on = true; this.A = Math.max(0, a.s - 90); this.B = Math.min(this.base.len, b.s + 90); this.pins = o.pins.slice().reverse(); this.legs = [...this.pins.map(todo), todo()]; this.add = []; this.fresh = false; this.no = o.no.map(p => this.base.nearest(p)).filter(n => n.d < 45 && n.s > this.A && n.s < this.B).map(n => n.p); return true;
  }
  // ---- find the roads for everything that has moved. Gives 'ok', 'none', 'signal' or 'stale'
  async find(o) { // {get, bus, reach, signal, hold: the pin still under the finger}
    for (let i = 0; i < this.legs.length; i++) {
      if (!this.legs[i].todo) continue; let j = i; while (this.legs[j + 1] && this.legs[j + 1].todo) j++; const nodes = []; for (let k = i; k <= j + 1; k++) nodes.push(this.node(k));
      const before = this.legs[i - 1], after = this.legs[j + 1], h0 = i ? tail(before.pts) : this.base.heading(this.A, 14, 14), h1 = after ? head(after.pts) : this.base.heading(this.B, 14, 14), r = await follow(nodes, h0, h1, { ...o, no: this.no }); if (o.signal && o.signal.aborted) return 'stale'; if (typeof r === 'string') return r;
      const L = new Line(r.pts), at = [0]; for (let k = 1; k < nodes.length - 1; k++) at.push(L.nearest(nodes[k], at[k - 1] + 1, L.len - 1).s); at.push(L.len);
      for (let k = i; k <= j; k++) { const a = at[k - i], b = at[k - i + 1]; this.legs[k] = { pts: L.slice(a, b), man: r.man.filter(m => m[0] >= a && m[0] < b).map(m => [m[0] - a, ...m.slice(1)]) }; if (k < j && o.hold !== k) this.pins[k] = L.at(b); } this.memo = null; i = j;
    } return 'ok';
  }
  clearOf() { const o = this.out(); if (!o) return false; const L = new Line(o.way.path); return this.no.every(p => L.nearest(p).d > 6); }
  // The same, but if the closed road cuts off the place it started from, start further back and finish further on
  async seek(o) {
    let res = 'none'; const far = this.fresh ? [1, 2.4, 5] : [0, 700, 1800], A = this.A, B = this.B;
    for (const k of far) { if (this.fresh) this.reach(this.pins[0], k); else if (k) { this.A = Math.max(0, A - k); this.B = Math.min(this.base.len, B + k); } if (k !== far[0]) { this.legs[0] = todo(); this.legs[this.legs.length - 1] = todo(); this.memo = null; } res = await this.find(o); if (res === 'signal' || res === 'stale') return res; if (res === 'ok' && (!this.fresh && !this.no.length || this.clearOf())) { this.fresh = false; return res; } if (!this.no.length) break; }
    if (this.fresh) { this.no = []; this.reach(this.pins[0]); this.legs = this.legs.map(todo); this.memo = null; res = await this.find(o); if (res === 'ok') this.fresh = false; } return res;
  }
  settle() { this.pins.forEach((p, i) => { if (this.legs[i] && this.legs[i].pts) this.pins[i] = this.legs[i].pts[this.legs[i].pts.length - 1]; }); this.memo = null; } // the pin hops on to the road
  // One-way streets can make a copied pin send the bus round the block. Take off the ones that do.
  async easeOff(o, want) {
    for (let n = 0; n < 4 && this.pins.length > 1; n++) {
      const now = this.legs.reduce((t, l) => t + len(l.pts), 0); if (now <= want) return; let worst = -1, w = 60; this.pins.forEach((p, i) => { const x = len(this.legs[i].pts) + len(this.legs[i + 1].pts) - dist(this.node(i), this.node(i + 2)); if (x > w) { w = x; worst = i; } }); if (worst < 0) return;
      const k = this.keep(); this.drop(worst); if (await this.find(o) !== 'ok' || this.legs.reduce((t, l) => t + len(l.pts), 0) > now - 60 || !this.out()) { this.back(k); return; }
    }
  }
  straight(i) { for (const k of [i, i + 1]) if (this.legs[k] && this.legs[k].todo) this.legs[k] = { pts: [this.node(k), this.node(k + 1)], man: [], free: true }; this.memo = null; }
}
const tail = pts => { const l = new Line(pts); return l.heading(l.len, 16, 0); }, head = pts => new Line(pts).heading(0, 0, 16);
// Two maps of the same road can lie a few feet apart. Slide from one to the other over the first and last few yards so there is no kink.
function ease(base, path) {
  const one = p => { const L = new Line(p), q = base.nearest(p[0]).p, off = [q[0] - p[0][0], q[1] - p[0][1]]; if (dist(q, p[0]) < .5 || L.len < 90) return p; const out = []; for (let s = 0; s < 45; s += 5) { const c = L.at(s), k = 1 - s / 45; out.push([c[0] + off[0] * k, c[1] + off[1] * k]); } return out.concat(L.slice(45, L.len)); };
  return one(one(path).slice().reverse()).slice().reverse().map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
}
// Ask the road planner for a way through the pins. The biggest bus first; if a pin sits on a road that bus does not fit, follow it anyway and the screen says so.
async function follow(nodes, h0, h1, o) {
  const n = nodes.length - 1, at = (p, i, heads) => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6), type: i && i < n ? 'through' : 'break', radius: i && i < n ? Math.round(o.reach || 25) : 12, ...(heads && (!i || i === n) ? { heading: Math.round(i ? h1 : h0) % 360, heading_tolerance: 50 } : {}) });
  const b = o.bus, big = b && { ...COSTING.costing_options.bus, height: +(b.h + .1).toFixed(2), width: b.w, weight: b.t }, crow = len(nodes); let best = null, said = 'none';
  for (const [opt, heads] of [[big, true], [null, true], [null, false]].filter(x => x[0] !== undefined)) {
    let r; try { r = await post({ ...COSTING, ...(opt ? { costing_options: { bus: opt } } : {}), locations: nodes.map((p, i) => at(p, i, heads)), ...(o.no && o.no.length ? { exclude_locations: o.no.map(p => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6) })) } : {}) }, o); } catch (e) { if (o.signal && o.signal.aborted) return 'stale'; return 'signal'; }
    if (r === 'signal') return 'signal'; if (!r) continue; const w = readTrip(r); if (w.pts.length < 2) continue; const L = new Line(w.pts); if (L.len > crow * 6 + 900) { said = 'far'; continue; } if (dist(w.pts[0], nodes[0]) > 30 || dist(w.pts[w.pts.length - 1], nodes[n]) > 30) continue; // it started from some other road
    const off = Math.max(0, ...nodes.slice(1, -1).map(p => L.nearest(p).d)), ok = off <= Math.max(35, (o.reach || 25) + 15); if (!best || off < best.off - 10) best = { ...w, off }; if (ok) return w; }
  return best && best.off < Math.max(120, (o.reach || 25) * 3) ? best : said;
}
async function post(body, o) {
  const get = o.get || ((...a) => fetch(...a)); for (let k = 0; ; k++) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9000), stop = () => c.abort(); if (o.signal) { if (o.signal.aborted) throw new Error('stopped'); o.signal.addEventListener('abort', stop); }
    const go = headers => get(VALHALLA + 'route', { method: 'POST', body: JSON.stringify(body), headers, signal: c.signal }); let r;
    try { try { r = await go({ 'Content-Type': 'application/json', 'X-Client-Id': 'jmb-driver-route-builder' }); } catch (e) { if (e.name === 'AbortError') throw e; r = await go({}); } if (r.status === 429 || r.status >= 500) { if (k > 1) return 'signal'; } else return r.ok ? (await r.json()).trip || null : null; } finally { clearTimeout(t); if (o.signal) o.signal.removeEventListener('abort', stop); }
    await new Promise(f => setTimeout(f, 1200 * (k + 1)));
  }
}
// put together what goes in the book: the first direction where it has always been, the other one beside it
export function pack(old, ways) { const p = { ...old }; for (const k of ['path', 'was', 'man', 'via', 'no', 'add', 'more', 'fix']) delete p[k]; Object.assign(p, ways[0]); if (ways.length > 1) p.more = ways.slice(1); return p; }
