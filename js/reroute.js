// Taken a wrong turn: find a way back that this bus fits down, or say there is not one. Never guesses.
import { Line, dist, bearing, turn } from './geo.js';
import { check } from './signs.js';
import { onRoute } from './drive.js';
import { readTrip, VALHALLA } from './sync.js';

const LONG = { single: 12, double: 11, mini: 8 };
export const fits = (h, bus) => { if (h.t === 'g' && h.soft) return !!h.ours || bus.t <= h.v; const l = check(h, bus); return l === 'ok' || l === 'na'; }; // on a road the driver does not know, very tight counts as no
export function ask(o, avoid) {
  const at = (p, head, t) => ({ lat: +p[1].toFixed(6), lon: +p[0].toFixed(6), type: 'break', ...(head == null ? {} : { heading: (Math.round(head) + 360) % 360, heading_tolerance: t }) }), b = o.bus;
  return { locations: [at(o.from, o.head, 50), at(o.to, o.toHead, 60)], costing: 'bus', costing_options: { bus: { height: +(b.h + .15).toFixed(2), width: +(b.w + .1).toFixed(2), weight: b.t, length: LONG[b.id] || 12, service_penalty: 120, service_factor: 4, maneuver_penalty: 10, use_living_streets: 0, use_tracks: 0, private_access_penalty: 3000 } }, ...(avoid.length ? { exclude_locations: avoid.map(p => ({ lat: p[1], lon: p[0] })) } : {}), alternates: 2, units: 'miles', language: 'en-GB' };
}
// o: {from, head, to, toHead, bus, hazards, get}. Gives {way:{line, turns, haz}} or {why:'signal'|'limits'|'none'}
export async function wayBack(o) {
  if (!(o.hazards || []).length) return { why: 'limits' }; // no list of bridges on this phone, so nothing to check a road against
  const get = o.get || ((...a) => fetch(...a)), gap = dist(o.from, o.to), reach = o.long ? Math.max(1500, gap * .2) : Math.max(2500, gap * 1.5), crow = new Line([o.from, o.to]), bad = o.hazards.filter(h => !fits(h, o.bus)), avoid = bad.map(h => [o.long ? crow.nearest(h.p).d : dist(o.from, h.p), h.p]).filter(x => x[0] < reach).sort((a, b) => a[0] - b[0]).slice(0, 30).map(x => x[1]);
  for (let n = 0; n < (o.long ? 6 : 3); n++) {
    const go = async headers => { const c = new AbortController(), t = setTimeout(() => c.abort(), o.long ? 20000 : 9000); try { return await get(VALHALLA + 'route', { method: 'POST', body: JSON.stringify(ask(o, avoid)), headers, signal: c.signal }); } finally { clearTimeout(t); } };
    let r; try { try { r = await go({ 'Content-Type': 'application/json', 'X-Client-Id': 'jmb-driver-route-builder' }); } catch (e) { if (e.name === 'AbortError') throw e; r = await go({}); } } catch { return { why: 'signal' }; }
    if (r.status === 429 || r.status >= 500) return { why: 'signal' }; if (!r.ok) return { why: 'none' }; let d; try { d = await r.json(); } catch { return { why: 'signal' }; }
    const trips = [d.trip, ...(d.alternates || []).map(a => a.trip)].filter(Boolean); let more = false;
    for (const t of trips) {
      const w = readTrip(t); if (w.pts.length < 2) continue; const line = new Line(w.pts), haz = onRoute({ line }, o.hazards).map(h => ({ ...h, level: check(h, o.bus) })), no = haz.filter(h => !fits(h, o.bus));
      if (no.length) { for (const h of no) if (!avoid.some(p => dist(p, h.p) < 5) && avoid.length < 45) { avoid.push(h.p); more = true; } continue; }
      if (w.man.some(m => m[1] === 'u') || doubles(line)) continue; // a bus cannot turn round in the road
      return { way: { line, haz, secs: t.summary && t.summary.time || 0, turns: w.man.map((m, i, l) => ({ s: m[0], k: m[1], name: m[2] || '', n: m[3] || 0, stay: !!m[2] && i > 0 && l[i - 1][2] === m[2] })) } };
    }
    if (!more) return { why: 'none' }; await new Promise(f => setTimeout(f, 1100));
  }
  return { why: 'none' };
}
// comes back on itself within a few yards, which is a turn in the road however it is described
function doubles(l) { for (let s = 15; s < l.len - 15; s += 10) if (Math.abs(turn(bearing(l.at(s), l.at(s + 14)), bearing(l.at(s - 14), l.at(s)))) > 160) return true; return false; }
// where to aim for: the next stop still to do, or a bit further up the route if that stop is miles off
export function aim(d, tries, startSoon) {
  const st = d.run.stops, L = d.line; if (!d.joined) { if (startSoon && st.length) return { s: Math.max(8, st[0].s) }; const n = L.nearest(d.fix.p, 0, Infinity); return { s: Math.min(L.len - 5, n.s + 30) }; }
  const next = st.filter(x => x.s > d.seen + 40), t = next[Math.min(next.length - 1, Math.floor(tries / 2))]; return { s: Math.min(L.len - 5, t ? t.s : L.len - 5, d.seen + 1500 + Math.floor(tries / 2) * 1000) };
}
