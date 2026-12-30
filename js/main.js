// Screens: pick a route, pick a direction, pick a time, drive
import { $, h, fill, icon, toast, sheet, ask, seg, plate, field } from './ui.js';
import { prefs, kv } from './store.js';
import * as B from './data.js';
import * as M from './mapview.js';
import * as Hud from './hud.js';
import { prepare, onRoute } from './drive.js';
import { decode, milesText, MI } from './geo.js';
import { KIND, camKind, label, signEl, check } from './signs.js';
import { busPick, busOf, sizes } from './fleet.js';
import { saveMap, stopSaving, job, wanted, savedCount, state as net } from './tiles.js';
import { say, hush, talking, setTalking, canTalk } from './voice.js';
import { getAll, getButton, missing, quietLimits } from './load.js';

export const PREVIEW = !!window.JMB_PREVIEW;
export const app = { ds: B.blank(), draft: false, bus: busOf(prefs.get('bus', 'single')) };
const panel = $('#panel'), blindEl = $('#blind'), bumper = $('#bumper');

// ---- the destination display at the top always says what is picked
export function blind(main, sub = '', num = '', back = true) {
  fill(blindEl, back ? h('button', { class: 'b-back', 'aria-label': 'Back', onclick: () => goBack() }, icon('back', 34, 3)) : null, h('div', { class: 'b-text' }, h('h1', {}, main), sub ? h('p', {}, sub) : null), num ? h('div', { class: 'b-num' }, num) : null);
}
function nav(on) {
  bumper.className = 'nav'; const b = (id, ic, t, f) => h('button', { 'aria-current': on === id ? 'page' : null, onclick: f }, icon(ic, 28), h('span', {}, t));
  fill(bumper, b('home', 'bus', 'Routes', () => go('home')), b('map', 'map', 'Map', () => go('map')), b('more', 'more', 'More', () => go('more')));
}
export function action(label1, fn, second) { bumper.className = 'act'; fill(bumper, second || null, h('button', { class: 'start', onclick: fn }, h('span', {}, label1))); }

// ---- moving between screens
const screens = {}; export const screen = (n, f) => { screens[n] = f; }; let stack = [];
export function go(name, arg, replace) {
  if (name === 'home') stack = []; const top = { name, arg }; if (replace) stack[stack.length - 1] = top; else { stack.push(top); try { history.pushState({ d: stack.length }, ''); } catch { } } render();
}
export function goBack() { if (Hud.driving()) return Hud.end(); if (stack.length > 1) { stack.pop(); render(); } else if (!stack.length || stack[0].name !== 'home') go('home'); }
window.addEventListener('popstate', () => { const o = $('.sheet-back'); if (o) { o.querySelector('header button').click(); try { history.pushState({}, ''); } catch { } return; } if (stack.length > 1 || Hud.driving()) goBack(); });
let leave = null; export const onLeave = f => { leave = f; };
export function render(keepScroll) {
  if (leave) { const f = leave; leave = null; f(); } sizes(app.ds); const t = stack[stack.length - 1] || { name: 'home' }; document.body.dataset.view = t.name; const y = panel.scrollTop; panel.replaceChildren(); bumper.replaceChildren(); M.depots(app.ds.settings && app.ds.settings.depots); (screens[t.name] || screens.home)(t.arg || {}); panel.scrollTop = keepScroll ? y : 0;
}
export const clearMap = () => { for (const k of ['route', 'stops', 'signs', 'network', 'shut', 'draft', 'draftpts', 'guide', 'turn', 'done', 'ahead', 'arrows']) M.setData(k, null); };
const wide = () => innerWidth >= 900;
export function clearView(el) { // tell the map what is covering it; false if there is no room to see it
  if (wide()) { M.room(); return true; } const top = blindEl.offsetHeight + 7, r = el && el.getBoundingClientRect(), bottom = Math.max(0, innerHeight - (r ? r.top : innerHeight)); if (innerHeight - top - bottom < 90) { M.room(); return false; } M.room({ top, bottom }); return true;
}
const mapReady = M.start($('#map')).catch(e => { $('#map').append(h('p', { class: 'nomap' }, M.failed || 'The map could not load.')); });

// ---- home
const lineOf = r => r.name.replace(/\s+-\s+/, ' to ');
const when = s => B.day0(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
function row(r) {
  const ok = B.ready(r), now = new Date(), t = B.iso(now), nx = r.due && r.due <= t ? null : B.nextTimes(r, now) || (r.due && B.day0(r.due) - now < 21 * 864e5 ? r.due : null), says = B.stage(r, t) === 'soon' ? `Starts ${when(r.from)}` : r.to && B.day0(r.to) - now < 21 * 864e5 ? `Last day ${when(r.to)}` : nx ? `New times from ${when(nx)}` : '', tail = says; return h('button', { class: 'route' + (ok ? '' : ' off'), onclick: () => go('way', { num: r.num }) }, plate(r.num), h('span', { class: 'r-name' }, h('b', {}, lineOf(r)), tail ? h('small', {}, tail) : null), icon('next', 24));
}
screen('home', () => {
  clearMap(); const now = new Date(); blind('Choose your route', now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), '', false); nav('home');
  const list = B.sortRoutes(app.ds.routes.filter(r => !r.hidden && B.stage(r, B.iso(now)) !== 'gone')), box = h('div', { class: 'routes' }), q = h('input', { type: 'search', id: 'find', placeholder: 'Route number or place', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Find a route' });
  const paint = () => { const s = q.value.trim().toLowerCase(), hit = list.filter(r => !s || r.num.toLowerCase().startsWith(s) || (s.length > 1 && (r.name + ' ' + r.dirs.map(d => d.to + ' ' + d.vars.flatMap(v => (v.stops || []).map(x => x[0])).join(' ')).join(' ')).toLowerCase().includes(s))); const on = hit.filter(B.ready), off = hit.filter(r => !B.ready(r)); fill(box, hit.length ? [on.map(row), off.length ? h('h2', { class: 'waiting' }, on.length ? 'Not in the app yet' : 'Nothing is loaded yet') : null, off.map(row)] : h('p', { class: 'none' }, `Nothing matches "${q.value}". Try the route number.`)); }; q.addEventListener('input', paint); paint();
  const last = prefs.get('last'), lr = last && list.find(r => r.num === last.num), ld = lr && lr.dirs.find(d => d.id === last.dir);
  panel.append(h('div', { class: 'brand' }, h('img', { src: new URL('../icons/logo.png', import.meta.url).href, alt: 'JMB Travel', width: 640, height: 279 }), h('span', {}, B.hm(now.getHours() * 60 + now.getMinutes()))),
    board(), ...cards(), h('div', { class: 'pad' }, h('label', { class: 'find', for: 'find' }, icon('search', 24), q), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => go('dead', {}) }, icon('road', 22), 'Dead run'))),
    ld ? h('button', { class: 'route last', onclick: () => { go('way', { num: lr.num }); go('ready', { num: lr.num, dir: ld.id }); } }, plate(lr.num), h('span', { class: 'r-name' }, h('small', {}, 'Last time'), h('b', {}, 'To ' + ld.to)), icon('next', 24)) : '', box);
});
// ---- diversions, first thing on the front page
const short = s => B.day0(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const brief = s => B.day0(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
function board() {
  const l = B.board(app.ds); if (!l.length) return ''; const on = l.filter(x => x.now).length, row = x => h('button', { class: 'dv' + (x.now ? ' now' : ''), onclick: () => diversion(x) }, h('span', { class: 'dv-n' }, x.nums.slice(0, 3).map(n => plate(n, 'sm')), x.nums.length > 3 ? h('small', {}, `and ${x.nums.length - 3} more`) : null), h('span', { class: 'dv-t' }, h('small', {}, x.now ? (x.to ? `In place until ${brief(x.to)}` : 'In place now') : `Starts ${brief(x.from)}`), h('b', {}, x.why || 'Diversion')), icon('next', 22));
  const show = l.slice(0, Math.max(3, on)), rest = l.slice(show.length); return h('section', { class: 'board', 'aria-label': 'Diversions' }, h('h2', {}, icon('road', 24), 'Diversions'), show.map(row), rest.length ? h('button', { class: 'btn', onclick: e => { const b = e.currentTarget; b.replaceWith(...rest.map(row)); } }, `See ${rest.length} more`) : null);
}
function diversion(x) {
  const gone = [...new Set(x.where.flatMap(w => w.missed))], close = sheet('Diversion', [h('p', { class: 'big' }, x.why || 'The route has changed for now'), h('p', {}, x.now ? 'In place now' : `Starts ${short(x.from)}`, x.to ? (x.to === x.from ? '. One day only.' : `, last day ${short(x.to)}.`) : ', until further notice.'), x.note ? h('p', {}, x.note) : null, gone.length ? [h('h2', {}, 'Stops it misses'), h('ul', {}, gone.map(n => h('li', {}, n)))] : null,
    x.where.length ? [h('h2', {}, 'See the way round'), h('div', { class: 'mini' }, x.where.map(w => h('button', { onclick: () => { close(); go('ready', { num: w.num, dir: w.dir, ...(x.now ? {} : { date: x.from }) }); } }, plate(w.num, 'sm'), h('span', {}, 'To ' + w.to), icon('next', 20))))] : h('p', { class: 'hint' }, 'That route is not on this phone yet.')]);
}
function cards() {
  const c = [], t = new Date(); if (PREVIEW) c.push(h('div', { class: 'note' }, h('b', {}, 'Preview.'), ` ${app.ds.routes.filter(r => !r.hidden && B.ready(r)).length} routes are ready to try. The bridge signs are examples, not real ones. GPS, the full map and the other routes come on once the app is on its own web address.`));
  for (const n of B.noticesFor(app.ds, null, t)) c.push(h('div', { class: 'note warn' }, icon('warn', 26), h('span', {}, n.routes && n.routes.length ? h('b', {}, n.routes.join(', ') + ': ') : null, n.text)));
  if (app.draft) c.push(h('button', { class: 'note tap', onclick: () => go('admin') }, icon('send', 24), h('span', {}, h('b', {}, 'You have changes the drivers do not have yet.'), ' Tap to send them.')));
  const gone = PREVIEW ? [] : missing(); if (gone.length) c.push(h('button', { class: 'note tap', onclick: getAll }, icon('bus', 26), h('span', {}, h('b', {}, 'Get all routes.'), ` ${gone.length} ${gone.length === 1 ? 'is' : 'are'} not on this phone yet. Takes a few minutes, best on Wi-Fi.`)));
  const first = !PREVIEW && canInstall() && !prefs.get('noInstall'); if (first) c.push(h('button', { class: 'note tap', onclick: install }, icon('phone', 26), h('span', {}, h('b', {}, 'Put this app on your home screen'), ' so it opens like any other app.')));
  if (job.on) { // the map is still coming down: say how far it has got
    const n = h('div', { class: 'note flat' }), say = () => fill(n, h('b', {}, `Saving the map: ${job.total ? Math.floor(job.done / job.total * 100) : 0}%. `), 'Keep the app open until it is done.'); say(); c.push(n); const t = setInterval(() => { if (!n.isConnected || !job.on) { clearInterval(t); if (n.isConnected) mapState().then(() => render(true)); return; } say(); }, 800); }
  if (!PREVIEW && !first && app.mapSaved === false && !job.on) c.push(h('button', { class: 'note tap', onclick: () => go('more', { focus: 'map' }) }, icon('save', 26), h('span', {}, h('b', {}, 'Save the full map'), ' so it works with no signal. Best on Wi-Fi.')));
  return c;
}

// ---- which way
const R = n => app.ds.routes.find(r => r.num === n);
screen('way', ({ num }) => {
  const r = R(num); if (!r) return go('home'); const dirs = r.dirs.filter(d => d.vars.some(v => v.line)); clearMap(); blind(dirs.length ? 'Which way?' : lineOf(r), dirs.length ? lineOf(r) : '', r.num);
  if (!dirs.length) { nav('home'); panel.append(h('div', { class: 'pad' }, h('h2', {}, 'This route is not loaded yet'), h('p', {}, PREVIEW ? 'The preview cannot reach the timetable service. Once the app is on its own web address, Admin fetches every JMB route in one go.' : 'Get every JMB route on to this phone in one go. It takes a few minutes, so do it on Wi-Fi before you set off.'), PREVIEW ? null : h('div', { class: 'row' }, getButton(true)))); return; }
  nav('home'); panel.append(h('div', { class: 'ways' }, dirs.map((d, i) => h('button', { class: 'way ' + (i ? 'two' : 'one'), onclick: () => go('ready', { num, dir: d.id }) }, h('span', {}, h('small', {}, 'To'), h('b', {}, d.to), h('em', {}, 'from ' + d.from)), icon(i ? 'left' : 'right', 54, 2.6)))));
  M.setData('network', { type: 'FeatureCollection', features: dirs.flatMap(d => d.vars.filter(v => v.line && !v.div).map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: decode(v.line) } }))) });
  mapReady.then(() => { M.room(); if (wide()) M.fit(prepare(B.usual(dirs[0])).line.bounds(), 60); });
});

// ---- ready to go
// open on a journey that does the whole route, not a short one that starts or stops half way
function whole(js, i) { const n = new Map(); for (const j of js) n.set(j.v, (n.get(j.v) || 0) + 1); const top = [...n].sort((a, b) => b[1] - a[1] || (b[0].len || 0) - (a[0].len || 0))[0][0].len || 0; if ((js[i].v.len || 0) >= top * .75) return i; const k = js.findIndex((j, n) => n >= i && (j.v.len || 0) >= top * .75); return k < 0 ? i : k; }
function pickTrip(js, date) { if (!js.length) return -1; const n = new Date(); if (B.iso(date) !== B.iso(n)) return whole(js, 0); const m = n.getHours() * 60 + n.getMinutes(), i = js.findIndex(j => j.start >= m - 12); return whole(js, i < 0 ? js.length - 1 : i); }
screen('ready', a => {
  const r = R(a.num), dir = r && r.dirs.find(d => d.id === a.dir); if (!dir) return go('home'); const today = new Date(), date = a.date ? B.day0(a.date) : today, js = B.journeys(app.ds, dir, date, r);
  if (a.i == null || a.i >= js.length) { a.i = pickTrip(js, date); a.auto = 1; } const j0 = a.anyway ? null : js[a.i], open = !!(a.normal && j0 && j0.v.div), j = open ? { ...j0, v: j0.base, prof: j0.own } : j0, v = j ? j.v : a.anyway || B.usual(dir, date); prefs.set('last', { num: r.num, dir: dir.id });
  const run = prepare(v), haz = onRoute(run, app.ds.hazards).filter(x => check(x, app.bus) !== 'na'), isToday = B.iso(date) === B.iso(today), again = o => { if (o.i != null) a.auto = 0; Object.assign(a, o); render(true); };
  const dest = v.dest ? v.dest : /^To /.test(v.name) ? v.name.slice(3) : dir.to; blind(dest, j ? `Leaves ${B.hm(j.start)}${/^From /.test(v.name) ? ' f' + v.name.slice(1) : ''}` : 'from ' + dir.from, r.num);
  const box = h('div', { class: 'pad ready' }); panel.append(box); const out = [];
  for (const n of B.noticesFor(app.ds, r.num, date)) if (n.routes && n.routes.length && (!n.way || n.way === dir.id)) out.push(h('div', { class: 'note warn flat' }, icon('warn', 26), h('span', {}, n.text)));
  if (v.div) out.push(h('div', { class: 'note warn flat' }, icon('warn', 26), h('span', {}, h('b', {}, 'Diversion. '), `${v.div.why || 'The route has changed for now'}${v.div.to ? ', until ' + B.day0(v.div.to).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : ''}.`, (() => { const b0 = dir.vars.find(x => x.id === v.div.of), have = new Set((v.stops || []).map(s => s[4] || s[0])), gone = b0 ? (b0.stops || []).filter(s => !have.has(s[4] || s[0])).map(s => s[0]) : []; return gone.length ? ` Stops missed: ${gone.join('; ')}.` : ''; })(), v.div.note ? ' ' + v.div.note : '', j ? h('button', { class: 'btn', onclick: () => again({ normal: true }) }, 'Road open? Use the normal route') : null)));
  if (open) out.push(h('div', { class: 'note warn flat' }, icon('warn', 26), h('span', {}, h('b', {}, 'Normal route picked. '), `There is a diversion planned here${j0.v.div.why ? ': ' + j0.v.div.why : ''}. If the signs are up, follow them.`, h('button', { class: 'btn', onclick: () => again({ normal: false }) }, 'Use the diversion'))));
  // what is about to change
  const t0 = B.iso(date), life = B.stage(r, t0), nx = B.nextTimes(r, date); if (life === 'soon') out.push(h('div', { class: 'note flat' }, h('b', {}, `Starts ${when(r.from)}. `), 'Pick that day to see its times.')); else if (life === 'gone') out.push(h('div', { class: 'note warn flat' }, icon('warn', 26), h('span', {}, `This route finished on ${when(r.to)}.`)));
  else if (r.due && r.due <= t0) out.push(h('div', { class: 'note warn flat' }, icon('warn', 26), h('span', {}, h('b', {}, `The times changed on ${when(r.due)}. `), 'The new ones are not in the app yet, so check your board.'))); else if (nx || r.due) out.push(h('div', { class: 'note flat' }, h('b', {}, `New times from ${when(nx || r.due)}.`), nx ? ' Tap Another day to see them.' : ''));
  // time
  const dayName = isToday ? 'today' : date.toLocaleDateString('en-GB', { weekday: 'long' });
  if (js.length && !a.anyway) {
    out.push(h('h2', {}, 'What time do you leave?'), h('div', { class: 'step' }, h('button', { 'aria-label': 'Earlier', disabled: a.i <= 0, onclick: () => again({ i: a.i - 1 }) }, icon('back', 40, 3)), h('div', {}, h('b', {}, B.hm(j.start)), h('span', {}, isToday && j.start < today.getHours() * 60 + today.getMinutes() - 12 ? 'Already gone today' : j.end != null ? `Arrives ${B.hm(j.end)}` : '')), h('button', { 'aria-label': 'Later', disabled: a.i >= js.length - 1, onclick: () => again({ i: a.i + 1 }) }, icon('next', 40, 3))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => times(js, a.i, i => again({ i })) }, icon('clock', 22), 'All times'), h('button', { class: 'btn', onclick: () => days(date, d => again({ date: d, i: null })) }, isToday ? 'Another day' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }))));
  } else if (!a.anyway) out.push(h('h2', {}, `No journeys ${isToday ? 'today' : 'on ' + dayName}`), h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => days(date, d => again({ date: d, i: null })) }, 'Pick another day'), h('button', { class: 'btn', onclick: () => again({ anyway: v }) }, 'Show the route anyway')));
  if (r.sample && !v.own) out.push(h('p', { class: 'hint' }, r.src === 'admin' ? `Times from ${r.sample}.` : `Sample times from ${r.sample}. Loading routes in Admin brings in every day.`));
  // versions
  const vs = B.versionsOn(dir, date).filter(x => x.line); if (vs.length > 1) out.push(h('h2', {}, 'Version of the route'), h('div', { class: 'vers' }, vs.map(x => { const mine = js.map((q, i) => [q, i]).filter(([q]) => q.base === x), on = j ? j.base === x : v === x, t = mine.map(([q]) => B.hm(q.start)); return h('button', { 'aria-pressed': String(on), onclick: () => { if (!mine.length) return again({ anyway: x }); const m = j ? j.start : 0, best = mine.reduce((p, c) => Math.abs(c[0].start - m) < Math.abs(p[0].start - m) ? c : p); again({ i: best[1], anyway: null }); } }, h('b', {}, x.name), h('span', {}, [x.note, t.length ? (t.length > 5 ? `${t.length} journeys ${dayName}` : t.join(', ')) : `Not ${dayName}`].filter(Boolean).join('. '))); })));
  // bus
  out.push(h('h2', {}, 'Your bus'), ...busPick(app.bus, b => { app.bus = b; render(true); }));
  // watch out for
  const bad = haz.filter(x => check(x, app.bus) === 'no'); out.push(h('h2', {}, haz.length ? 'Look out for' : 'Bridges and limits'), haz.length ? h('ul', { class: 'look' }, haz.slice().sort((x, y) => x.s - y.s).map(x => { const l = check(x, app.bus); return h('li', { class: l }, signEl(x, l, 54), h('span', {}, h('b', {}, l === 'no' ? (x.t === 'h' ? 'Too low for this bus' : x.t === 'w' ? 'Too narrow for this bus' : 'Over the weight limit') : KIND[x.t] + (l === 'tight' ? ', very tight' : '')), h('span', {}, `${label(x)}${x.n ? ', ' + x.n : ''}. ${milesText(x.s)} in.`))); })) : h('p', { class: 'hint' }, app.ds.hazards.length ? 'None marked on this route. Not every sign is on the map, so always read the road.' : 'Bridge and limit signs have not been loaded yet. Always read the road.'));
  const eyes = onRoute(run, app.ds.cams || [], 32), names = [...new Set(eyes.map(c => c.n || 'one with no name on the map'))]; if (eyes.length) out.push(h('div', { class: 'cams' }, signEl({ t: 'c', v: eyes[0].v }, 'ok', 44), h('p', {}, h('b', {}, `${names.length} speed camera${names.length > 1 ? 's' : ''} on this route. `), names.join('; ') + '.')));
  const st = run.stops, len = run.line.len / MI, mm = j && j.prof ? j.prof[j.prof.length - 1] : v.prof && v.prof[0] ? v.prof[0].at(-1) : null;
  out.push(h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => stopsList(r, { to: dest }, run, j) }, icon('list', 22), `${st.length} stops`), h('button', { class: 'btn', onclick: () => { const o = r.dirs.find(d => d !== dir && d.vars.some(x => x.line)); if (o) go('ready', { num: r.num, dir: o.id, date: a.date }, true); else toast('This route only runs one way.'); } }, icon('swap', 22), 'Other way'), v.line ? h('button', { class: 'btn', onclick: () => go('dead', { to: { ...B.startOf(v), num: r.num, dir: dir.id, to: dir.to } }) }, icon('road', 22), 'Dead run to the start') : null), h('p', { class: 'hint' }, `${len.toFixed(1)} miles${mm ? `, about ${mm} minutes` : ''}.${v.rough ? ' ' + v.rough : ''}`)); box.append(...out);
  const start = async practice => {
    if (bad.length && !await ask('This bus does not fit', `${bad.map(x => `${KIND[x.t]} ${label(x)}${x.n ? ' at ' + x.n : ''}`).join('. ')}. The map says your ${app.bus.say} cannot pass. Check with the office before you go.`, 'Carry on anyway', 'Go back', true)) return;
    if (!practice && !prefs.get('safe')) { if (!await ask('Before you set off', 'Fix the phone or tablet in its cradle and set the route while parked. Road signs, closures and your training always come before this app.', 'I understand')) return; prefs.set('safe', 1); }
    const t = j ? { start: j.start, prof: j.prof } : null, back = () => { go('ready', { ...a }, true); }; await mapReady; Hud.begin({ run, route: r, dir: { ...dir, to: dest }, trip: t, v, haz: app.ds.hazards, cams: app.ds.cams, bus: app.bus, practice, contact: app.ds.settings.contact, onopen: v.div && j ? () => { Hud.end(false); a.normal = true; go('ready', { ...a }, true); toast('Tap Start and it picks up from where you are.'); } : null, onend: back, ondead: () => go('dead', { from: { kind: 'here', n: 'where you are now' } }), onswap: r.dirs.length > 1 ? () => { const o = r.dirs.find(d => d.id !== dir.id); stack[stack.length - 1] = { name: 'ready', arg: { num: r.num, dir: o.id } }; Hud.end(false); render(); } : null });
  };
  action(PREVIEW ? 'Practice drive' : 'Start', () => start(PREVIEW), PREVIEW ? null : h('button', { class: 'prac', onclick: () => start(true) }, icon('eye', 26), h('span', {}, 'Practise')));
  M.setData('network', null); M.setData('route', M.lineFc(run.line.pts)); M.setData('stops', M.stopsFc(run)); M.setData('signs', M.signsFc(app.ds.hazards.concat(app.ds.cams || []), app.bus));
  mapReady.then(() => { if (document.body.dataset.view !== 'ready') return; if (clearView(panel)) M.fit(run.line.bounds(), wide() ? 60 : 24, { duration: a.fitted === v ? 0 : 700 }); a.fitted = v; });
});
function times(js, on, pick) { const by = new Map(); js.forEach((j, i) => { const k = Math.floor(j.start / 60) % 24; if (!by.has(k)) by.set(k, []); by.get(k).push([j, i]); }); const many = new Set(js.map(j => j.base)).size > 1; let cur; const close = sheet('All times', [...by].map(([k, l]) => h('div', { class: 'hour' }, l.map(([j, i]) => { const b = h('button', { 'aria-pressed': String(i === on), onclick: () => { close(); pick(i); } }, h('b', {}, B.hm(j.start)), many ? h('small', {}, j.v.name) : null); if (i === on) cur = b; return b; })))); if (cur) cur.scrollIntoView({ block: 'center' }); }
function days(date, pick) { const t = new Date(), close = sheet('Which day?', [h('div', { class: 'days' }, Array.from({ length: 14 }, (_, i) => { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i, 12); return h('button', { 'aria-pressed': String(B.iso(d) === B.iso(date)), onclick: () => { close(); pick(i ? B.iso(d) : null); } }, h('b', {}, i ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : 'Today'), h('small', {}, d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))); })), field('Or another date', h('input', { type: 'date', min: B.iso(t), onchange: e => { const v = e.target.value; if (v < B.iso(t)) return; close(); pick(v === B.iso(t) ? null : v); } }))]); }
function stopsList(r, dir, run, j) { sheet(`${r.num} to ${dir.to}`, h('ol', { class: 'stops' }, run.stops.map(s => h('li', {}, h('span', { class: 't' }, j && j.prof ? B.hm(j.start + j.prof[s.i]) : ''), h('span', {}, s.n))))); }

// ---- the whole map
screen('map', () => {
  clearMap(); blind('Bridges and cameras', 'Tap a sign to see what it is', '', false); nav('map'); const on = { h: true, w: true, g: true, c: true, ...prefs.get('kinds', {}) }, ds = app.ds, all = ds.hazards.concat(ds.cams || []);
  const paint = () => M.setData('signs', M.signsFc(all.filter(x => on[x.t]), app.bus, true)); M.setData('network', { type: 'FeatureCollection', features: ds.routes.filter(r => !r.hidden).flatMap(r => r.dirs.slice(0, 1).flatMap(d => d.vars.filter(v => v.line && !v.div).map(v => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: decode(v.line) } })))) }); paint();
  const chip = (k, t, z) => h('button', { class: 'chip', 'aria-pressed': String(!!on[k]), onclick: e => { on[k] = !on[k]; prefs.set('kinds', on); e.currentTarget.setAttribute('aria-pressed', String(on[k])); paint(); } }, signEl(z, 'ok', 34), t);
  panel.append(h('div', { class: 'chips' }, chip('h', 'Low bridges', { t: 'h', v: 4.4196, o: "14'6\"" }), chip('w', 'Width', { t: 'w', v: 2.0 }), chip('g', 'Weight', { t: 'g', v: 7.5 }), chip('c', 'Cameras', { t: 'c', v: 30 })), ds.hazards.length ? '' : h('p', { class: 'float' }, 'No signs loaded yet. They come by themselves when there is internet.'));
  const find = h('button', { class: 'tool find-me', 'aria-label': 'Show where I am', onclick: () => { if (!navigator.geolocation) return toast('This device has no location.'); navigator.geolocation.getCurrentPosition(p => { const m = M.get(); m && m.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 15.5 }); }, () => toast(PREVIEW ? 'GPS is not available in the preview.' : 'Could not get your location.')); } }, icon('here', 30)), tilt = h('button', { class: 'tool txt', 'aria-label': 'Tilt the map', onclick: () => { const m = M.get(); m && m.easeTo({ pitch: m.getPitch() > 10 ? 0 : 58, duration: 600 }); } }, '3D'); panel.append(h('div', { class: 'maptools' }, tilt, find));
  mapReady.then(() => { const m = M.get(); if (!m) return; M.room(); const tap = e => { const x = M.near(e.point, all.filter(q => on[q.t])); if (x) return hazard(x); const d = M.near(e.point, (ds.settings.depots || []).map(q => ({ ...q, p: q.yard && q.yard.length ? [q.yard.reduce((s, y) => s + y[0], 0) / q.yard.length, q.yard.reduce((s, y) => s + y[1], 0) / q.yard.length] : q.p })), 44); if (d) { const close = sheet(d.n, h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => { close(); go('dead', { from: { kind: 'here', n: 'where you are now' }, to: { id: 'depot:' + d.id, n: d.n, p: (ds.settings.depots.find(q => q.id === d.id) || d).p, kind: 'depot' } }); } }, icon('road', 22), 'Dead run to here'))); } }; m.on('click', tap); onLeave(() => m.off('click', tap)); if (!wide()) m.easeTo({ center: [-4.09, 55.80], zoom: 10.6, pitch: 0, bearing: 0, duration: 500 }); });
});
export function hazard(x) { if (x.t === 'c') return sheet(camKind(x), h('div', { class: 'haz' }, signEl(x, 'ok', 96), h('div', {}, h('p', { class: 'big' }, label(x)), x.n ? h('p', {}, x.n) : null, h('p', {}, x.k === 'van' ? 'A camera van parks here some days.' : x.k === 'avg' ? 'They time you from one end of the road to the other.' : 'A camera on a post.'), h('p', { class: 'hint' }, x.off ? 'From the Safety Cameras Scotland list.' : x.mine ? 'Added by the office.' : 'From OpenStreetMap. It may have been switched off since.')))); const l = check(x, app.bus); sheet(KIND[x.t], h('div', { class: 'haz' }, signEl(x, l, 96), h('div', {}, h('p', { class: 'big' }, label(x)), x.n ? h('p', {}, x.n) : null, h('p', {}, l === 'no' ? `Your ${app.bus.say} does not fit.` : l === 'tight' ? `Very tight for your ${app.bus.say}.` : l === 'na' ? (x.soft ? 'There is no bridge marked here, so this is the lorry sign and not for buses. If you ever see a weak bridge sign, that one counts for everybody.' : 'Applies to lorries, not buses.') : `Your ${app.bus.say} fits.`), h('p', { class: 'hint' }, x.ex ? 'An example for this preview. It is not a real limit.' : x.mine ? 'Added by the office.' : 'From OpenStreetMap. Trust the sign on the road if it is different.')))); }

// ---- more
export const inst = { offer: null, done: false, changed: () => { } }; // the browser's own offer to install, kept until it is wanted
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst.offer = e; inst.changed(); if (document.body.dataset.view === 'home') render(true); });
window.addEventListener('appinstalled', () => { inst.offer = null; inst.done = true; inst.changed(); });
export const isApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canInstall = () => !isApp() && (inst.offer || iOS);
const install = () => isApp() ? toast('It is already installed.') : go('install');
// saving the full map, used in More and in the first set-up
export function mapPanel(box, short) {
  const draw = () => { const p = job.total ? Math.floor(job.done / job.total * 100) : 0; fill(box, PREVIEW ? h('p', { class: 'hint' }, 'The preview carries a roads-only map. The full map, with buildings, water and street names, downloads once the app is on its own web address.') : job.on ? [h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': p, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: `width:${p}%` })), h('p', {}, `${p}% saved. Keep the app open.`), short ? null : h('button', { class: 'btn', onclick: () => stopSaving() }, 'Stop')] : short && app.mapSaved ? h('p', { class: 'ok' }, icon('check', 26, 3), 'Saved. It works with no signal.') : [h('p', {}, app.mapSaved ? `The full map is saved on this device${app.mapAt ? ' (' + new Date(app.mapAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ')' : ''}. It works with no signal.` : short ? 'So it works with no signal. Do this on Wi-Fi.' : 'Save the full map once, on Wi-Fi, and it works with no signal at all. Until then a simple road map is built in.'), job.error ? h('p', { class: 'err' }, job.error) : null, h('button', { class: 'btn ' + (app.mapSaved ? '' : 'main'), onclick: () => { saveMap(B.allLines(app.ds), j => { if (box.isConnected) draw(); if (!j.on) mapState().then(() => box.isConnected && draw()); }, app.mapSaved); } }, icon('save', 22), app.mapSaved ? 'Get a fresh copy' : short ? 'Save the map' : 'Save the full map')]); }; draw(); if (job.on) { const t = setInterval(() => { if (!box.isConnected || !job.on) clearInterval(t); if (box.isConnected) draw(); }, 700); }
}
screen('more', ({ focus }) => {
  clearMap(); blind('More', 'Settings and help', '', false); nav('more'); const sec = (t, ...k) => h('section', { class: 'pad' }, h('h2', {}, t), ...k), mapBox = h('div', { id: 'mapbox' });
  mapPanel(mapBox);
  panel.append(sec('Help', h('button', { class: 'btn', onclick: help }, icon('info', 22), 'How to use it')), sec('Map for no signal', mapBox), canTalk() ? sec('Voice', h('p', {}, 'Says the turns, diversions, wrong turns and any bridge the bus will not fit under. It does not call out stops.'), seg('Voice', [[true, 'On'], [false, 'Off']], talking(), v => setTalking(v)), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { const was = talking(); if (!was) return toast('Turn the voice on first.'); say({ t: 'In 200 yards, turn left into Main Street.', p: 1 }); } }, icon('sound', 22), 'Hear it')), h('p', { class: 'hint' }, 'Hear nothing? Turn the volume up, and switch the phone off silent.')) : '', sec('Screen', h('p', { class: 'lab' }, 'Day or night'), seg('Day or night', [['auto', 'Auto'], ['day', 'Day'], ['night', 'Night']], prefs.get('light', 'auto'), v => { prefs.set('light', v); M.relight(); }), h('p', { class: 'lab' }, 'Size of the writing'), seg('Size of the writing', [[1, 'Normal'], [1.15, 'Large'], [1.32, 'Largest']], prefs.get('text', 1), v => { prefs.set('text', v); size(); M.relight(true); }), h('p', { class: 'lab' }, 'Buildings'), seg('Buildings', [[false, '3D'], [true, 'Flat, for older phones']], prefs.get('flat', false), v => { prefs.set('flat', v); M.relight(true); })),
    sec('Routes', h('p', {}, app.ds.published ? `Route book ${app.ds.version}, ${new Date(app.ds.published).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''), h('button', { class: 'btn', onclick: e => refresh(true) }, icon('refresh', 22), 'Check for new routes'), !PREVIEW && (app.ds.local || missing().length) ? [h('p', {}, app.ds.local && app.ds.built ? `Last loaded on this phone ${new Date(app.ds.built).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.` : 'Some routes are not on this phone yet. This fetches every one. Takes a few minutes, best on Wi-Fi.'), getButton()] : null),
    PREVIEW ? '' : sec('This device', h('div', { class: 'row' }, h('button', { class: 'btn', onclick: install }, icon('phone', 22), isApp() ? 'Installed' : 'Put it on the home screen'), h('button', { class: 'btn', onclick: () => go('setup') }, icon('check', 22), 'Set up again'))),
    sec('Office only', h('p', {}, 'Routes, times, diversions, notices, bridges, depots and dead runs are all changed in here. It is locked.'), h('button', { class: 'btn', onclick: () => go('admin') }, icon('lock', 22), 'Admin')),
    sec('About', h('p', {}, 'Made for JMB Travel drivers. It is an aid, not an instruction: road signs, closures and your training always come first. Not every low bridge or limit is on the map.'), h('p', { class: 'hint' }, 'Map © OpenStreetMap contributors, by OpenFreeMap and OpenMapTiles. Contains OS data © Crown copyright and database right. Journeys from bustimes.org, Traveline and the Bus Open Data Service, Open Government Licence. Roads by Valhalla (FOSSGIS). Place names from GeoNames. Drawn with MapLibre.'))); if (focus === 'map') mapBox.scrollIntoView({ block: 'center' });
});
function help() { sheet('How to use it', [h('ol', { class: 'how' }, ['Tap your route number.', 'Tap the way you are going.', 'Check the time you leave and the kind of bus. The app picks the right version of the route for that time.', 'Tap Start. Follow the thick line.'].map(t => h('li', {}, t))), h('p', {}, 'Plus and minus change how close the map is. 3D tilts it or lays it flat. If you move the map with your finger, it comes back to the bus by itself.'), h('p', {}, 'Practise runs the route on the screen without driving, so you can learn it at home.'), h('p', {}, 'If you take a wrong turn it looks for a way back that your bus fits down, as long as there is internet.'), h('p', {}, 'Red signs are limits your bus is over. Amber is very tight. White ones are fine.')]); }
export const size = () => { document.documentElement.style.fontSize = 100 * prefs.get('text', 1) + '%'; };
async function mapState() { if (PREVIEW) return; const s = await kv.get('mapSaved'); app.mapSaved = !!s; app.mapAt = s && s.at; }

// ---- new route books
export async function refresh(say) {
  if (PREVIEW) { if (say) toast('The preview has the newest copy.'); return; } try { const d = await B.checkForNew(); if (d) { if (app.draft && d.hand && d.hand === app.ds.hand) { await B.dropDraft(); app.draft = false; } if (app.draft) { const n = B.adopt(app.ds, d); if (n) { await B.saveDraft(app.ds); toast('Corrected routes added to yours.'); if (!Hud.driving() && ['home', 'more'].includes(document.body.dataset.view)) render(true); } else if (say) toast('New routes are out, but you have changes of your own waiting in Admin.'); return; } app.ds = d; toast('Routes updated.'); if (!Hud.driving() && ['home', 'more'].includes(document.body.dataset.view)) render(true); } else if (say) toast('You have the newest routes.'); } catch { if (say) toast('No internet. You can keep using the routes you have.'); }
}
let away = 0; setTimeout(quietLimits, 6000);
document.addEventListener('visibilitychange', () => { // coming back after a while: right clock, next journey, newest routes
  if (document.hidden) { away = Date.now(); return; } if (Hud.driving() || Date.now() - away < 3 * 60e3) return;
  const t = stack[stack.length - 1]; if (t && ['home', 'ready'].includes(t.name) && !$('.sheet-back')) { if (t.arg && t.arg.auto) t.arg.i = null; render(true); } M.relight(); refresh(false);
});
async function newerPreview() { // a corrected preview replaces the copy on this phone, but keeps whatever was changed in Admin
  try {
    const d = await (await fetch(new URL('../data/jmb-data.json', import.meta.url))).json(); if (!B.isBook(d) || (d.version || 0) <= (app.ds.version || 0)) return; if (!app.draft) { app.ds = d; return B.saveBook(d); }
    const { merge } = await import('./sync.js'), own = (app.ds.hazards || []).filter(x => x.mine); app.ds = { ...merge(app.ds, { routes: d.routes, cals: d.cals || [], from: d.from }), version: d.version, hazards: own.concat(d.hazards || []) }; await B.saveDraft(app.ds);
  } catch (e) { console.warn(e); }
}
async function boot() {
  size(); try { const b = await B.loadBook(); app.ds = b.ds; app.draft = b.draft; if (b.draft && !PREVIEW && !prefs.get('gh', {}).key) { await B.dropDraft(); const c = await B.loadBook(); app.ds = c.ds; app.draft = false; } } catch (e) { console.warn(e); toast('Could not open the route book. Connect to the internet and open the app again.', 9000); }
  if (PREVIEW) await newerPreview(); await mapState(); const was = window.claude && window.claude.hot && window.claude.hot.data && window.claude.hot.data.stack; if (Array.isArray(was) && was.length && was.every(s => screens[s.name])) { stack = was; render(); } else { const f = PREVIEW ? null : await import('./setup.js').then(x => x.first()).catch(() => null); if (f) { stack = [{ name: 'home', arg: null }]; go(f); } else go('home', null); } try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => ({ stack: stack.filter(s => ['home', 'way', 'ready', 'map', 'more'].includes(s.name)) })); } catch { } document.body.classList.add('up'); refresh(false); setInterval(() => { if (!document.hidden) { refresh(false); M.relight(); } }, 20 * 60e3); setInterval(() => { M.relight(); const c = $('.brand span'); if (c) { const n = new Date(); c.textContent = B.hm(n.getHours() * 60 + n.getMinutes()); } }, 20000);
  if (!PREVIEW && 'serviceWorker' in navigator) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).then(r => { r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller && !Hud.driving()) toast('The app has been updated. It takes effect next time you open it.'); }); }); }).catch(() => { });
}
boot(); import('./deadrun.js').catch(e => console.warn('deadrun', e)); import('./admin.js').catch(e => console.warn('admin', e)); import('./setup.js').catch(e => console.warn('setup', e));
