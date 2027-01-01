// Dead runs: driving empty from the depot to a start point, between routes, or home again, down roads the bus fits.
import { $, h, fill, icon, toast, sheet, plate, field } from './ui.js';
import { app, screen, go, blind, action, render, clearMap, clearView, PREVIEW } from './main.js';
import { prefs, kv } from './store.js';
import * as B from './data.js';
import * as M from './mapview.js';
import * as Hud from './hud.js';
import { Line, decode, encode, simplify, dist, milesText, MI } from './geo.js';
import { busCard, askBus, picked } from './fleet.js';
import { BUSES, KIND, label, signEl, check } from './signs.js';
import { onRoute } from './drive.js';
import { wayBack, fits } from './reroute.js';
import { bounds, progress } from './load.js';

const panel = $('#panel');
const top = k => Math.max(...BUSES.map(b => b[k])); export const ANY = { ...BUSES[1], id: 'any', get h() { return top('h'); }, get w() { return top('w'); }, get t() { return top('t'); }, get L() { return top('L'); } }; // the biggest of everything, so one stored run does for every bus
const pk = x => x.id || `${x.p[0].toFixed(4)},${x.p[1].toFixed(4)}`, key = (a, b) => pk(a) + '>' + pk(b);
export const depots = () => (app.ds.settings.depots || []).map(d => ({ id: 'depot:' + d.id, n: d.n, p: d.p, kind: 'depot' }));
const { startOf, endOf } = B;
function ends(which) { // the first or last stop of every way of every route
  const t = B.iso(new Date()), out = []; for (const r of B.sortRoutes(app.ds.routes)) if (!r.hidden && !B.past(r) && B.stage(r, t) !== 'gone') for (const d of r.dirs) { const v = B.usual(d); if (v && v.line) out.push({ ...(which === 'start' ? startOf(v) : endOf(v)), num: r.num, dir: d.id, to: d.to }); } return out;
}
// a stored or fetched run, checked again against the bridges as they are known today
function pack(w) { const slim = new Line(simplify(w.line.pts, 1.5)), k = slim.len / (w.line.len || 1); return { l: encode(slim.pts), m: w.turns.map(t => [Math.round(t.s * k), t.k, t.name, t.n || 0]), s: Math.round(w.secs || 0) }; }
export function unpack(x, bus) {
  const line = new Line(decode(x.l)), haz = onRoute({ line }, app.ds.hazards).map(q => ({ ...q, level: check(q, bus) })); if (!app.ds.hazards.length || haz.some(q => !fits(q, bus))) return null;
  return { line, haz, secs: x.s, turns: x.m.map((m, i, l) => ({ s: m[0], k: m[1], name: m[2] || '', n: m[3] || 0, stay: !!m[2] && i > 0 && l[i - 1][2] === m[2] })) };
}
export async function plan(from, to, bus) {
  const k = key(from, to), own = 'dead:' + k + ':' + bus.id, saved = from.kind === 'here' ? null : await kv.get(own), ready = (app.ds.dead || {})[k];
  const r = await wayBack({ from: from.p, head: null, to: to.p, toHead: to.head == null ? null : to.head, bus, hazards: app.ds.hazards, long: true }); if (r.way) { if (from.kind !== 'here') await kv.set(own, pack(r.way)); return { way: r.way }; }
  if (r.why === 'signal') for (const x of [saved, ready]) { const w = x && unpack(x, bus); if (w) return { way: w, stored: true }; } return { why: r.why };
}
const WHY = { signal: 'No internet, and this one is not saved on the phone. Try again when you have a signal.', none: 'No way found that this bus fits down. Ask the office before you set off.', limits: 'Low bridges are not on this phone yet, so it will not plan a dead run. They come by themselves when there is internet.' };
const outside = l => { const b = bounds(), q = l.bounds(); return q[0] < b[0] || q[1] < b[1] || q[2] > b[2] || q[3] > b[3]; };

// ---- choosing where from and where to
function choose(title, first, pick) {
  const q = h('input', { type: 'search', placeholder: 'Route number or place', autocomplete: 'off', 'aria-label': 'Find a place' }), box = h('div', { class: 'mini' }), st = ends(first), other = ends(first === 'start' ? 'end' : 'start');
  const line = (ic, t, s, x) => h('button', { onclick: () => { close(); pick(x); } }, ic, h('span', {}, t, s ? h('small', {}, s) : null), icon('next', 20)), of = x => line(plate(x.num, 'sm'), x.n, `${x.kind === 'start' ? 'Start' : 'End'} of the ${x.num} to ${x.to}`, x);
  const paint = () => {
    const s = q.value.trim().toLowerCase(), hit = x => !s || x.num.toLowerCase().startsWith(s) || s.length > 1 && (x.n + ' ' + x.to).toLowerCase().includes(s); let stops = [];
    if (s.length > 2) { const seen = new Set([...st, ...other].map(x => x.n)); for (const r of app.ds.routes) for (const d of r.dirs) for (const v of d.vars) for (const x of v.stops || []) if (stops.length < 25 && !seen.has(x[0]) && x[0].toLowerCase().includes(s)) { seen.add(x[0]); stops.push({ n: x[0], p: [x[1], x[2]], kind: 'stop' }); } }
    fill(box, s ? null : line(icon('here', 26), 'Where I am now', '', { kind: 'here', n: 'where you are now' }), depots().filter(d => !s || d.n.toLowerCase().includes(s)).map(d => line(icon('bus', 26), d.n, '', d)), st.filter(hit).map(of), s ? other.filter(hit).map(of) : null, stops.map(x => line(icon('here', 26), x.n, '', x)));
  }; q.addEventListener('input', paint); paint(); const close = sheet(title, [h('label', { class: 'find' }, icon('search', 24), q), box]);
}
const here = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok([p.coords.longitude, p.coords.latitude]), e => no(new Error(e.code === 1 ? 'Location is switched off for this app.' : 'No position yet. Try outside or near a window.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 }) : no(new Error('This device has no location.')));

screen('dead', a => {
  a.from = a.from || depots()[0] || { kind: 'here', n: 'where you are now' }; clearMap(); blind('Dead run', 'Driving empty, clear of low bridges'); const box = h('div', { class: 'pad ready' }), again = o => { Object.assign(a, { res: null, why: '' }, o); render(true); }, cap = s => s[0].toUpperCase() + s.slice(1); panel.append(box);
  const spot = (lab, x, title, first, k) => h('button', { class: 'route', onclick: () => choose(title, first, v => again({ [k]: v })) }, h('span', { class: 'r-name' }, h('small', {}, lab), h('b', {}, x ? cap(x.n) : 'Tap to choose'), x && x.num ? h('small', {}, `${x.kind === 'start' ? 'Start' : 'End'} of the ${x.num} to ${x.to}`) : null), icon('next', 24)), w = a.res;
  const out = [spot('From', a.from, 'Where from?', 'end', 'from'), spot('To', a.to, 'Where to?', 'start', 'to'), a.to && a.to.kind !== 'here' ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => again({ from: { ...a.to }, to: a.from }) }, icon('swap', 22), 'Swap them')) : null, h('h2', {}, 'Your bus'), ...busCard(app, () => again({}))];
  if (a.why) out.unshift(h('p', { class: 'err', role: 'alert' }, a.why));
  if (w) {
    const names = w.turns.map(t => t.name).filter((n, i, l) => n && l.indexOf(n) === i), near = w.haz.filter(x => x.level === 'ok'); out.unshift(h('h2', {}, `${(w.line.len / MI).toFixed(1)} miles${w.secs ? `, about ${Math.max(1, Math.round(w.secs / 60))} minutes` : ''}`), names.length ? h('p', {}, 'By ' + names.slice(0, 9).join(', ') + (names.length > 9 ? ' and more' : '') + '.') : null, a.stored ? h('p', { class: 'hint' }, 'No internet, so this is the one saved on the phone.') : null, outside(w.line) ? h('p', { class: 'err' }, 'Part of this is outside the area the app has low bridges for. Take extra care there.') : null,
      near.length ? [h('h2', {}, 'On the way'), h('ul', { class: 'look' }, near.map(x => h('li', { class: 'ok' }, signEl(x, 'ok', 54), h('span', {}, h('b', {}, KIND[x.t] + ', this bus fits'), h('span', {}, `${label(x)}${x.n ? ', ' + x.n : ''}. ${milesText(x.s)} in.`)))))] : null, h('p', { class: 'hint' }, 'Checked against the bridges and limits the app knows about. Not every one is on the map, so always read the road.'));
  } box.append(...out.flat().filter(Boolean));
  if (!w) return action(a.busy ? 'Looking' : 'Plan it', async () => {
    if (a.busy) return; if (!a.to) return toast('Choose where you are going first.'); if (!picked(app)) return askBus(app, 'Which bus are you in today?', () => again({})); if (PREVIEW) return toast('This needs the live app.'); a.busy = true; a.why = ''; render(true); const me = a; let r;
    try { const f = { ...a.from }, t = { ...a.to }; if (f.kind === 'here') f.p = await here(); if (t.kind === 'here') t.p = await here(); r = dist(f.p, t.p) < 60 ? { why: 'x', msg: 'You are already there.' } : await plan(f, t, app.bus); } catch (e) { r = { why: 'x', msg: e.message }; }
    me.busy = false; me.res = r.way || null; me.stored = !!r.stored; me.why = r.way ? '' : r.msg || WHY[r.why]; me.fitted = false; if (document.body.dataset.view === 'dead') render(true);
  });
  const run = { v: {}, line: w.line, turns: w.turns.map(t => ({ ...t })), stops: [{ i: 0, n: cap(a.to.n), p: w.line.at(w.line.len), s: w.line.len, c: '' }], named: false };
  const start = async practice => { if (!practice && !prefs.get('safe')) { const { ask } = await import('./ui.js'); if (!await ask('Before you set off', 'Fix the phone or tablet in its cradle and set the route while parked. Road signs, closures and your training always come before this app.', 'I understand')) return; prefs.set('safe', 1); } Hud.begin({ run, dead: true, route: { num: 'Dead run' }, dir: { to: a.to.n }, trip: null, v: {}, haz: app.ds.hazards, cams: app.ds.cams, bus: app.bus, practice, contact: app.ds.settings.contact, onend: () => go('dead', { ...a, fitted: false }, true), onnext: a.to.num && a.to.kind === 'start' ? { t: `Open the ${a.to.num}`, f: () => { Hud.end(false); go('ready', { num: a.to.num, dir: a.to.dir }, true); } } : null }); };
  action('Start', () => start(false), h('button', { class: 'prac', onclick: () => start(true) }, icon('eye', 26), h('span', {}, 'Practise')));
  M.setData('route', M.lineFc(w.line.pts)); M.setData('stops', M.stopsFc(run)); M.setData('signs', M.signsFc(app.ds.hazards.concat(app.ds.cams || []), app.bus)); if (clearView(panel) && !a.fitted) M.fit(w.line.bounds(), innerWidth >= 900 ? 60 : 24, { duration: 700 }); a.fitted = true;
});

// ---- office: work out the usual ones once, so they go out with the routes and need no internet
export async function prepareAll(log, stop) {
  const D = depots(), S = new Map(), E = new Map(); for (const x of ends('start')) S.set(pk(x), x); for (const x of ends('end')) E.set(pk(x), x); const jobs = D.flatMap(d => [...[...S.values()].map(x => [d, x]), ...[...E.values()].map(x => [x, d])]).filter(([a, b]) => dist(a.p, b.p) > 60), dead = {}, none = []; let miss = 0;
  for (let i = 0; i < jobs.length; i++) {
    if (stop()) throw new Error('Stopped'); const [a, b] = jobs[i]; log(i / jobs.length, `${i + 1} of ${jobs.length}: ${a.n} to ${b.n}`); let r; for (let n = 0; n < 3; n++) { r = await wayBack({ from: a.p, head: null, to: b.p, toHead: b.head == null ? null : b.head, bus: ANY, hazards: app.ds.hazards, long: true }); if (r.why !== 'signal') break; await new Promise(f => setTimeout(f, 2500 * (n + 1))); }
    if (r.way) { dead[key(a, b)] = pack(r.way); miss = 0; } else if (r.why === 'limits') throw new Error('Low bridges are not loaded yet. Load all routes first.'); else if (r.why === 'signal') { if (++miss > 2) throw new Error('The road service is not answering. Try again later.'); } else none.push(`${a.n} to ${b.n}`); await new Promise(f => setTimeout(f, 1100));
  } return { dead, none, n: Object.keys(dead).length };
}
