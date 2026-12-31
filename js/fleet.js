// The buses: what to choose from, how big each one is, and the little bus that drives along the map
import { h, fill, icon, sheet } from './ui.js';
import { BUSES, high } from './signs.js';
import { prefs } from './store.js';

const G = '#33a04a', GD = '#1f7a34', P = '#652d92', K = '#101418', W = '#f4f6f5', R = '#d3101f';
// w, l, h: the size on the screen. The shapes are squashed a bit so they are easy to make out.
const SHAPE = {
  single: { w: 38, l: 96, h: 33, body: G, roof: '#dfe4e1', edge: G, decks: 1 }, double: { w: 38, l: 92, h: 55, body: G, roof: '#dfe4e1', edge: G, decks: 2 },
  solo: { w: 35, l: 72, h: 31, body: G, roof: G, edge: GD, decks: 1 }, mini: { w: 30, l: 66, h: 29, body: G, roof: G, edge: GD, decks: 1, van: 1 }, coach: { w: 38, l: 102, h: 40, body: W, roof: W, edge: '#cfd5d2', decks: 1, coach: 1 },
};
const svg = (w, h2, k) => `<svg viewBox="0 0 ${w} ${h2}" width="${w}" height="${h2}" aria-hidden="true">${k}</svg>`, r = (x, y, w, h2, f, rx = 0, o = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h2}" rx="${rx}" fill="${f}" ${o}/>`;
const logo = (x, y, s, f = '#fff') => `<text x="${x}" y="${y}" font-family="Rubik,Arial,sans-serif" font-style="italic" font-weight="700" font-size="${s}" text-anchor="middle" fill="${f}">JMB</text>`;
function faces(g) {
  const s = SHAPE[g], { w, l, h: t } = s, up = s.decks === 2;
  const roof = r(0, 0, w, l, s.edge, 6) + r(3, 3, w - 6, l - 6, s.roof, 4) + r(4, 1.5, w - 8, s.van ? 15 : 7, K, 3) + (s.van ? r(3, 0, w - 6, 6, s.body, 3) : '') + (s.coach ? `<path d="M3 ${l * .62}L${w - 3} ${l * .5}V${l * .62}L3 ${l * .74}z" fill="${G}"/><path d="M3 ${l * .74}L${w - 3} ${l * .62}V${l * .69}L3 ${l * .81}z" fill="${P}"/>` : r(w * .2, l * .72, w * .6, l * .15, '#aeb7b2', 3)) + `<path d="M${w / 2} ${l * .24}l${w * .24} ${w * .3}l${-w * .24} ${-w * .11}l${-w * .24} ${w * .11}z" fill="${s.coach ? P : s.roof === G ? '#fff' : P}"/>`;
  const wy = t * (up ? .1 : .13), wh = t * (up ? .25 : .36), back = r(0, 0, w, t, s.coach ? '#e3e8e5' : GD, 3) + r(4, wy, w - 8, wh, K, 2) + (up ? r(5, t * .47, w - 10, t * .15, K, 2) : '') + `<path d="M${w * .12} ${t * (up ? .68 : .56)}H${w * .88}L${w * .66} ${t * .86}H${w * .34}z" fill="${P}"/>` + logo(w / 2, t * (up ? .795 : .775), up ? 8.5 : 8) + r(1.500, t * .66, 3.500, t * .2, R, 1) + r(w - 5, t * .66, 3.500, t * .2, R, 1) + r(0, t - 3.500, w, 3.500, '#20262a', 1);
  const front = r(0, 0, w, t, s.coach ? W : G, 3) + r(2.500, 2.500, w - 5, t * (up ? .33 : .56), K, 3) + (up ? r(2.500, t * .42, w - 5, t * .3, K, 3) : '') + `<path d="M${w * .16} ${t * (up ? .75 : .64)}H${w * .84}L${w * .64} ${t * .9}H${w * .36}z" fill="${P}"/>` + logo(w / 2, t * (up ? .865 : .85), 7.5) + r(2, t * .74, 5, 3.500, '#fff6c9', 1.500) + r(w - 7, t * .74, 5, 3.500, '#fff6c9', 1.500) + r(0, t - 3, w, 3, '#20262a', 1);
  const panes = (y, h2, n) => Array.from({ length: n }, (_, i) => r(4 + i * (l - 8) / n, y, (l - 8) / n - 1.500, h2, K, 1.500)).join(''), side = r(0, 0, l, t, s.body, 2) + (up ? panes(t * .1, t * .24, 7) + panes(t * .46, t * .24, 6) : panes(t * .15, t * (s.coach ? .4 : .42), s.van ? 4 : 6)) + (s.coach ? `<path d="M0 ${t * .66}H${l}V${t * .78}H0z" fill="${G}"/><path d="M0 ${t * .78}H${l}V${t * .84}H0z" fill="${P}"/>` : r(0, t * .74, l, t * .07, P)) + r(0, t - 3, l, 3, '#20262a') + `<circle cx="${l * .2}" cy="${t - 3}" r="5" fill="#0b0d0f"/><circle cx="${l * .8}" cy="${t - 3}" r="5" fill="#0b0d0f"/>`;
  return { roof, back, front, side };
}
// A box folded up out of flat pictures. The map tilts and turns the ground it stands on, so it is seen from above in 2D and from behind in 3D.
export function model(g) {
  const s = SHAPE[g] || SHAPE.single, { w, l, h: t } = s, f = faces(SHAPE[g] ? g : 'single'), at = (cls, x, k, W2, H2) => { const e = h('i', { class: cls, style: `width:${W2}px;height:${H2}px;transform:${x}` }); e.innerHTML = svg(W2, H2, k); return e; };
  return h('span', { class: 'bus3', style: `width:${w}px;height:${l}px;margin:${-l / 2}px 0 0 ${-w / 2}px` }, h('i', { class: 'ground', style: `width:${w + 10}px;height:${l + 10}px;left:-5px;top:-5px` }),
    at('', `translate3d(${w}px,0,${t}px) rotateZ(180deg) rotateX(-90deg)`, f.front, w, t), at('', `translate3d(0,0,${t}px) rotateZ(90deg) rotateX(-90deg)`, f.side, l, t), at('', `translate3d(${w}px,${l}px,${t}px) rotateZ(-90deg) rotateX(-90deg)`, f.side, l, t), at('', `translate3d(0,${l}px,${t}px) rotateX(-90deg)`, f.back, w, t), at('', `translateZ(${t}px)`, f.roof, w, l));
}
export const puck = bus => h('div', { class: 'puck' }, model(bus.g));

// ---- choosing one
const KINDS = [['single', 'Single deck'], ['double', 'Double deck'], ['solo', 'Solo'], ['mini', 'Sprinter'], ['coach', 'Coach']];
export const busOf = id => BUSES.find(b => b.id === id) || BUSES[0];
export function busPick(now, pick) { // now: the bus chosen; pick is given the new one
  const l = BUSES.filter(b => b.g === now.g), sel = l.length > 1 ? h('select', { id: 'whichbus', 'aria-label': now.g === 'coach' ? 'Which coach' : 'Which double deck', onchange: e => set(busOf(e.target.value)) }, l.map(b => h('option', { value: b.id, selected: b === now }, `${b.sub}, ${high(b)} high`))) : null;
  const set = b => { prefs.set('bus', b.id); prefs.set('of' + b.g, b.id); pick(b); };
  return [h('div', { class: 'buses', role: 'group', 'aria-label': 'Your bus' }, KINDS.map(([g, t]) => { const b = g === now.g ? now : busOf(prefs.get('of' + g) || (BUSES.find(x => x.g === g) || {}).id); return h('button', { type: 'button', 'aria-pressed': String(g === now.g), onclick: () => set(b.g === g ? b : BUSES.find(x => x.g === g)) }, h('span', { class: 'stand' }, h('span', { class: 'turned' }, model(g))), h('b', {}, t), h('small', {}, high(b))); })), sel ? h('div', { class: 'field which' }, h('label', { for: 'whichbus' }, now.g === 'coach' ? 'Which coach?' : 'Which double deck?'), sel) : null].filter(Boolean);
}
// ---- by fleet number: what is painted on the bus says how high it is
export const fleetOf = ds => ds && ds.settings && ds.settings.fleet || [];
export const unitOf = (ds, n) => fleetOf(ds).find(x => x.n === n) || null;
export const badge = u => h('span', { class: 'fleetno' + (u.o ? ' spt' : busOf(u.b).g === 'coach' ? ' white' : '') }, String(u.n));
const what = b => `${b.g === 'coach' ? (b.id === 'coach' ? 'Coach' : b.name + ' coach') : b.g === 'double' ? `Double deck, ${b.name}` : b.name}, ${high(b)} high`;
export const row = (u, ...k) => [badge(u), h('span', { class: 'u-t' }, h('b', { class: 'reg' }, u.r), h('small', {}, what(busOf(u.b)))), ...k];
// The drop down: regs first, because that is what everybody knows them by, with the fleet number after. It lies over
// whatever it is given, so a tap anywhere on that opens the phone's own list.
const GROUPS = [['single', 'Single decks'], ['double', 'Double decks'], ['solo', 'Solos'], ['mini', 'Sprinters'], ['coach', 'Coaches']], abc = (a, b) => a.r < b.r ? -1 : 1;
const take = (app, u, done) => { app.unit = u; app.bus = busOf(u.b); prefs.set('unit', { n: u.n, at: Date.now() }); prefs.set('bus', u.b); done(); };
function drop(app, face, done) {
  const list = fleetOf(app.ds), s = h('select', { class: 'cover', 'aria-label': 'Your bus', onchange: () => { const v = s.value; if (v === 'other') { s.value = app.unit ? String(app.unit.n) : ''; return otherBus(app, done); } const u = unitOf(app.ds, +v); if (u) take(app, u, done); } },
    h('option', { value: '', disabled: true, selected: !app.unit }, 'Pick your reg'), GROUPS.map(([g, t]) => { const l = list.filter(u => busOf(u.b).g === g).sort(abc); return l.length ? h('optgroup', { label: t }, l.map(u => h('option', { value: String(u.n), selected: app.unit === u }, `${u.r}  (${u.n})`))) : null; }), h('optgroup', { label: 'Something else' }, h('option', { value: 'other' }, 'My bus is not on the list')));
  return h('div', { class: 'mybus' }, face, icon('down', 26), s);
}
function otherBus(app, done) {
  const box = h('div', {}), show = () => fill(box, busPick(app.bus, b => { app.bus = b; show(); }), h('button', { type: 'button', class: 'btn main wide', onclick: () => { close(); app.unit = null; prefs.set('unit', { n: 0, at: Date.now() }); done(); } }, 'Use this one')), close = sheet('What kind of bus is it?', box); show();
}
const blank = () => [h('span', { class: 'fleetno' }, '?'), h('span', { class: 'u-t' }, h('b', {}, 'Pick your reg'), h('small', {}, 'Tap to see the list'))];
export function askBus(app, title, done, again = true) { // done is called once there is an answer
  const u = again && app.unit, end = () => { close(); done(); }, close = sheet(title, h('div', { class: 'askbus' }, u ? [h('p', { class: 'lab' }, 'Same as last time?'), h('button', { type: 'button', class: 'mybus same', onclick: () => take(app, u, end) }, row(u, icon('next', 26))), h('p', { class: 'lab' }, 'Or a different one')] : null, drop(app, blank(), end)));
}
// picked today? A bus left over from yesterday does not count.
export const picked = app => { if (!fleetOf(app.ds).length) return true; const u = prefs.get('unit'); return !!u && Date.now() - u.at < 9 * 3600e3 && (!u.n || !!app.unit); };
export function busCard(app, done) { // what goes under "Your bus"
  if (!fleetOf(app.ds).length) return busPick(app.bus, b => { app.bus = b; done(); }); const u = app.unit;
  return [drop(app, u ? row(u) : prefs.get('unit') ? [h('span', { class: 'fleetno white' }, '?'), h('span', { class: 'u-t' }, h('b', {}, app.bus.name), h('small', {}, `Not on the list, ${high(app.bus)} high`))] : blank(), done)];
}
// the office can put its own figures in, off the plate in the cab
const MADE = JSON.parse(JSON.stringify(BUSES)); let last = null;
export function sizes(ds) { const o = ds && ds.settings && ds.settings.buses || {}, k = JSON.stringify(o); if (k === last) return; last = k; BUSES.forEach((b, i) => Object.assign(b, MADE[i], o[b.id] || {})); }
// the office may have changed what a number is, so look it up again
export function sync(app) { sizes(app.ds); const k = prefs.get('unit'); app.unit = k && k.n ? unitOf(app.ds, k.n) : null; if (app.unit) app.bus = busOf(app.unit.b); }
export const made = id => MADE.find(b => b.id === id);
