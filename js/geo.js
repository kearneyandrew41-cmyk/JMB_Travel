// Distances, bearings, route lines and turn finding. Positions are [lon, lat]; lengths are metres.
const RAD = Math.PI / 180;
export const YD = 0.9144, MI = 1609.344;

export function dist(a, b) {
  const x = (b[0] - a[0]) * RAD * Math.cos((a[1] + b[1]) / 2 * RAD), y = (b[1] - a[1]) * RAD;
  return Math.sqrt(x * x + y * y) * 6371008.8;
}
export function bearing(a, b) {
  const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), y = b[1] - a[1];
  return (Math.atan2(x, y) / RAD + 360) % 360;
}
// signed smallest turn from b to a, -180..180
export const turn = (a, b) => ((a - b + 540) % 360) - 180;
export function move(p, brg, m) {
  const d = m / 6371008.8 / RAD;
  return [p[0] + d * Math.sin(brg * RAD) / Math.cos(p[1] * RAD), p[1] + d * Math.cos(brg * RAD)];
}

export function decode(str, prec = 5) {
  const f = 10 ** prec, out = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, s = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { lat += next(); lon += next(); out.push([lon / f, lat / f]); }
  return out;
}
export function encode(pts, prec = 5) {
  const f = 10 ** prec; let out = '', la = 0, lo = 0;
  const put = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const p of pts) { const a = Math.round(p[1] * f), o = Math.round(p[0] * f); put(a - la); put(o - lo); la = a; lo = o; }
  return out;
}

// Drop points that add nothing (Douglas-Peucker, tolerance in metres)
export function simplify(pts, tol = 1.5) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const kx = Math.cos(pts[0][1] * RAD) * 111195, ky = 111195, st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let m = 0, k = -1;
    const ax = pts[a][0] * kx, ay = pts[a][1] * ky, dx = pts[b][0] * kx - ax, dy = pts[b][1] * ky - ay, l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * kx - ax, py = pts[i][1] * ky - ay, t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > m) { m = d; k = i; }
    }
    if (m > tol * tol) { keep[k] = 1; st.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export class Line {
  constructor(pts) {
    this.pts = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    const p = this.pts, n = p.length;
    this.lat0 = n ? p[n >> 1][1] : 55.8; this.lon0 = n ? p[n >> 1][0] : -4;
    this.kx = Math.cos(this.lat0 * RAD) * 111195; this.ky = 111195;
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.cum = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = (p[i][0] - this.lon0) * this.kx; this.y[i] = (p[i][1] - this.lat0) * this.ky;
      if (i) this.cum[i] = this.cum[i - 1] + dist(p[i - 1], p[i]);
    }
    this.len = n ? this.cum[n - 1] : 0;
  }
  seg(s) { // index of the segment holding distance s
    let a = 0, b = this.cum.length - 2; if (b < 0) return 0;
    while (a < b) { const m = (a + b + 1) >> 1; if (this.cum[m] <= s) a = m; else b = m - 1; }
    return a;
  }
  at(s) {
    const p = this.pts; if (p.length < 2) return p[0] || [this.lon0, this.lat0];
    s = Math.max(0, Math.min(this.len, s)); const i = this.seg(s), l = this.cum[i + 1] - this.cum[i], t = l ? (s - this.cum[i]) / l : 0;
    return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t];
  }
  heading(s, back = 6, fwd = 14) {
    const a = this.at(s - back), b = this.at(s + fwd);
    if (dist(a, b) < 0.5) { const i = this.seg(s); return bearing(this.pts[i], this.pts[Math.min(i + 1, this.pts.length - 1)]); }
    return bearing(a, b);
  }
  // closest point on the line, optionally only between two distances
  nearest(q, from = 0, to = Infinity, head = null) {
    const px = (q[0] - this.lon0) * this.kx, py = (q[1] - this.lat0) * this.ky; let best = { d: Infinity, s: 0, cost: Infinity };
    const i0 = this.seg(Math.max(0, from)), i1 = Math.min(this.pts.length - 2, to === Infinity ? 1e9 : this.seg(Math.min(to, this.len)));
    for (let i = i0; i <= i1; i++) {
      const dx = this.x[i + 1] - this.x[i], dy = this.y[i + 1] - this.y[i], l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - this.x[i]) * dx + (py - this.y[i]) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const c0 = this.cum[i], cl = this.cum[i + 1] - c0; if (cl > 0) { if (c0 + t * cl < from) t = Math.min(1, (from - c0) / cl); if (c0 + t * cl > to) t = Math.max(0, (to - c0) / cl); } // never outside the stretch that was asked about
      const d = Math.hypot(px - this.x[i] - t * dx, py - this.y[i] - t * dy);
      if (d > best.cost) continue;
      let cost = d;
      if (head != null) { const h = Math.atan2(dx, dy) / RAD; cost += Math.max(0, Math.abs(turn(head, h)) - 35) * 0.6; }
      if (cost < best.cost) best = { d, cost, s: this.cum[i] + t * (this.cum[i + 1] - this.cum[i]) };
    }
    best.s = Math.max(from, Math.min(to, best.s)); best.p = this.at(best.s); return best;
  }
  slice(a, b) {
    a = Math.max(0, a); b = Math.min(this.len, b); if (b <= a) return [this.at(a), this.at(a)];
    const out = [this.at(a)], i0 = this.seg(a) + 1;
    for (let i = i0; i < this.pts.length && this.cum[i] < b - 0.01; i++) if (this.cum[i] > a + 0.01) out.push(this.pts[i]);
    out.push(this.at(b)); return out;
  }
  bounds() {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of this.pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }
    return b;
  }
}

// Road planners sometimes say turn round on a kink in a bus station. Only true if the line really comes back on itself there.
export function doublesBack(l, m) { for (let s = Math.max(0, m - 30); s < Math.min(l.len, m + 30); s += 4) if (Math.abs(turn(l.heading(Math.min(l.len, s + 8), 0, 6), l.heading(Math.max(0, s - 8), 6, 0))) > 135) return true; return false; }
// Work out the turns from the shape of the line alone. Used for routes that were drawn, recorded or imported.
// Returns [metres along, kind, road name] rows: l r (turn), sl sr (bear), hl hr (sharp), u, rl rs rr ru (roundabouts)
export function findTurns(line) {
  const step = 4, n = Math.floor(line.len / step), out = []; if (n < 12) return out;
  const h = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) h[i] = bearing(line.at(i * step - 7), line.at(i * step + 7));
  const rate = i => turn(h[Math.min(n, i + 2)], h[Math.max(0, i - 2)]); // change over 16 m
  const bends = [];
  for (let i = 2; i < n - 2; i++) {
    if (Math.abs(rate(i)) < 13) continue;
    const sign = Math.sign(rate(i)); let j = i;
    while (j < n - 2 && Math.sign(rate(j)) === sign && Math.abs(rate(j)) > 7) j++;
    const net = turn(h[Math.min(n, j + 2)], h[Math.max(0, i - 3)]);
    if (Math.abs(net) > 14) bends.push({ a: i * step, b: j * step, net });
    i = Math.max(i, j);
  }
  for (let i = 0; i < bends.length; i++) {
    const g = [bends[i]];
    while (i + 1 < bends.length && bends[i + 1].a - g[g.length - 1].b < 32 && bends[i + 1].b - g[0].a < 190) g.push(bends[++i]);
    const net = turn(line.heading(g[g.length - 1].b + 14, 4, 12), line.heading(Math.max(0, g[0].a - 14), 12, 4));
    // left, then round to the right, then left again: a roundabout
    const rb = g.length >= 3 && g[0].net < -14 && g.some(x => x.net > 38) && g[g.length - 1].net < -12;
    const abs = Math.abs(net), side = net < 0 ? 'l' : 'r'; let k;
    if (rb) k = abs > 150 ? 'ru' : abs < 42 ? 'rs' : 'r' + side;
    else if (abs < 32) continue;
    else k = abs < 48 ? 's' + side : abs < 128 ? side : abs < 165 ? 'h' + side : 'u';
    out.push([Math.round(g[0].a), k, '']);
  }
  return out;
}

export const milesText = m => m < 160 ? `${Math.max(0, Math.round(m / YD / 10) * 10)} yd` : m < 804 ? `${Math.round(m / YD / 50) * 50} yd` : m < 16093 ? `${(m / MI).toFixed(1)} mi` : `${Math.round(m / MI)} mi`;
export const inBox = (p, b, pad = 0) => p[0] >= b[0] - pad && p[0] <= b[2] + pad && p[1] >= b[1] - pad && p[1] <= b[3] + pad;
