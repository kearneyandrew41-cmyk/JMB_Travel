// The driving screen
import { h, $, fill, icon, turnIcon, turnText, sheet, toast, ask, seg } from './ui.js';
import * as M from './mapview.js';
import { Drive, nameTurns } from './drive.js';
import { milesText, turn, dist } from './geo.js';
import { KIND, camKind, label, signEl, high } from './signs.js';
import { puck } from './fleet.js';
import { hm } from './data.js';
import { prefs } from './store.js';
import { getTile } from './tiles.js';
import { wayBack, aim } from './reroute.js';
import { Talker, say, hush, talking, setTalking, canTalk } from './voice.js';

export const ZOOMS = [['Very close', 18.2], ['Close', 17.3], ['Normal', 16.4], ['Far', 15.2], ['Very far', 13.8], ['Whole route', 0]];
let S = null; // the drive in progress

// ---- keep the screen awake
import { webm, mp4 } from '../lib/awake.js';
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let lock = null, vid = null;
async function awake(on) {
  try { if (on) lock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; else if (lock) { await lock.release(); lock = null; } } catch { lock = null; }
  if (!on) { if (vid) { vid.pause(); vid.remove(); vid = null; } return; }
  if (lock && !APPLE) return; // iPhones before iOS 18.4 say yes to the line above and then sleep anyway when the app is on the home screen, so they get the silent clip too
  try {
    if (!vid) { vid = document.createElement('video'); vid.setAttribute('playsinline', ''); vid.setAttribute('title', 'JMB Driver'); vid.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none'; for (const [t, s] of [['webm', webm], ['mp4', mp4]]) { const e = document.createElement('source'); e.type = 'video/' + t; e.src = s; vid.append(e); } vid.addEventListener('timeupdate', () => { if (vid && vid.currentTime > .5) vid.currentTime = Math.random() * .3; }); vid.addEventListener('ended', () => { if (vid) vid.play().catch(() => { }); }); document.body.append(vid); }
    await vid.play();
  } catch { }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) awake(true); });


export function begin(o) { // {run, route, dir, trip, v, haz, bus, practice, contact, onend}
  if (S) end(false); const map = M.get(), d = new Drive({ run: o.run, trip: o.trip, hazards: o.haz, cams: o.cams || [], bus: o.bus, practice: o.practice }); d.rate = o.practice ? prefs.get('rate', 2) : 1;
  S = { ...o, d, zi: Math.min(prefs.get('zoom', 2), 4), tilt: prefs.get('tilt', true), follow: false, last: performance.now(), nextI: -2, shownTurn: null, dz: 0, t0: Date.now() };
  S.talk = new Talker({ dead: !!o.dead, div: o.v && o.v.div, practice: o.practice }); document.body.dataset.view = 'drive'; draw(); awake(true);
  const run = o.run; M.setData('route', M.lineFc(run.line.pts)); M.setData('done', null); M.setData('ahead', M.lineFc(run.line.slice(0, 1800))); M.setData('stops', M.stopsFc(run, 0)); M.setData('network', null); M.setData('guide', null); M.setData('turn', null); M.setData('signs', M.signsFc(o.haz.concat(o.cams || []), o.bus)); M.show('route-arrows', false);
  arrows(0);
  if (map) {
    S.puck = new window.maplibregl.Marker({ element: puck(o.bus), rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true }).setLngLat(d.pos).setRotation(d.brg).addTo(map);
    S.bind = [['dragstart', free], ['rotatestart', free], ['pitchstart', free], ['zoomstart', e => { if (e.originalEvent) { S.z0 = map.getZoom(); free(e); } }], ['zoomend', e => { if (e.originalEvent && S && S.z0 != null) { S.dz = Math.max(-5, Math.min(3, map.getZoom() - zoomOf())); S.z0 = null; S.zoomed = true; tag(); back(900); } }], ['dragend', e => { if (e.originalEvent && S && !S.zoomed) back(14000); if (S) S.zoomed = false; }], ['rotateend', e => { if (e.originalEvent) back(14000); }], ['click', e => { const x = M.near(e.point, o.haz); if (x) toast(`${KIND[x.t] || 'Notice'}: ${label(x)}${x.n ? ', ' + x.n : ''}`); }]];
    for (const [k, f] of S.bind) map.on(k, f); map.stop(); const c = cam(); map.easeTo({ ...c, duration: 1300, essential: true }); setTimeout(() => { if (S) { S.follow = true; S.last = performance.now(); } }, 1320);
  } else S.follow = false;
  if (!o.practice) gps(); S.raf = requestAnimationFrame(loop); S.iv = setInterval(tick, 250); tick();
  nameTurns(run, getTile).then(() => { if (S) S.shownTurn = null; }).catch(() => { });
}
function free(e) { if (!S || !e.originalEvent) return; S.follow = false; clearTimeout(S.bk); $('#recentre').hidden = false; }
function back(ms) { clearTimeout(S.bk); S.bk = setTimeout(recentre, ms); }
function recentre() { if (!S) return; clearTimeout(S.bk); $('#recentre').hidden = true; const m = M.get(); if (!m || S.zi === 5) return whole(); m.stop(); m.easeTo({ ...cam(), duration: 650, essential: true }); setTimeout(() => { if (S) S.follow = true; }, 660); }

export function end(ask1 = true) {
  if (!S) return; const o = S, map = M.get(); cancelAnimationFrame(S.raf); clearInterval(S.iv); clearTimeout(S.bk); if (S.watch != null) navigator.geolocation.clearWatch(S.watch); if (S.bind && map) for (const [k, f] of S.bind) map.off(k, f); if (S.puck) S.puck.remove(); S = null; hush(); awake(false); $('#hud').replaceChildren(); for (const k of ['turn', 'guide', 'done', 'ahead', 'arrows']) M.setData(k, null); M.show('route-arrows', true); if (map) { map.stop(); map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); } if (o.onend) o.onend(ask1);
}
export const driving = () => !!S;

// ---- GPS
function gps() {
  if (!navigator.geolocation) return noGps(0); const o = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
  S.watch = navigator.geolocation.watchPosition(p => { if (!S) return; S.gpsBad = false; S.gpsAt = Date.now(); const c = p.coords; S.d.feed({ p: [c.longitude, c.latitude], acc: c.accuracy, v: c.speed, head: c.heading, t: Date.now() }); if (!S.got) { S.got = true; tick(); } }, e => { if (S) noGps(e.code); }, o);
}
function noGps(code) {
  if (!S) return; S.gpsBad = true; if (code === 1 || code === 0) { if (S.told) return; S.told = true; const o = S;
    const close = sheet('Location is switched off', [h('p', {}, code === 1 ? 'The app needs to see where the bus is. On iPhone: Settings, Privacy and Security, Location Services, then allow it for this app or Safari. On Android: press and hold the app, App info, Permissions, Location.' : 'This device has no location.'), h('p', {}, 'You can still practise this route.'), h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => { close(); const k = { ...o }; end(false); begin({ ...k, practice: true }); } }, 'Practice drive'), h('button', { class: 'btn', onclick: () => { close(); end(); } }, 'Go back'))]); }
}

// ---- camera
const zoomOf = () => { const z = ZOOMS[Math.min(S.zi, 4)][1], fast = Math.max(0, Math.min(1, (S.d.v - 14) / 13)); return z - fast * (S.zi < 3 ? .8 : .3); };
const sideways = () => innerWidth > innerHeight && innerWidth >= 640;
function pad() { // keep the bus low in the part of the map that is not covered
  const t = innerHeight; if (sideways()) return { left: Math.min(innerWidth * .4, 420), right: 0, top: t * .42, bottom: 0 };
  const up = S.topH || 110, low = S.botH || 240, v = Math.max(80, t - up - low); return { top: up + v * .42, bottom: low, left: 0, right: 0 };
}
function cam() { const z = zoomOf() + S.dz; return { center: S.d.pos, bearing: S.d.brg, pitch: S.tilt ? (z > 16.8 ? 62 : z > 14.8 ? 58 : 46) : 0, zoom: z, padding: pad() }; }
function whole() { const m = M.get(); if (!m) return; S.follow = false; clearTimeout(S.bk); $('#recentre').hidden = true; m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); M.fit(S.run.line.bounds(), sideways() ? { left: Math.min(innerWidth * .4, 420) + 30, right: 90, top: 40, bottom: 40 } : { top: (S.topH || 110) + 30, bottom: (S.botH || 240) + 30, left: 34, right: 88 }, { duration: 900 }); }
function loop(now) {
  if (!S) return; S.raf = requestAnimationFrame(loop); const dt = (now - S.last) / 1000; if (dt < .012) return; S.last = now; const d = S.d; d.frame(dt, Date.now());
  if (S.puck) S.puck.setLngLat(d.pos).setRotation(d.brg);
  if (S.follow && M.get()) { const c = cam(), p = S.c || c; const k = 1 - Math.exp(-Math.min(.2, dt) * 2.6); c.zoom = p.zoom + (c.zoom - p.zoom) * k; c.pitch = p.pitch + (c.pitch - p.pitch) * k; c.padding = { ...c.padding, top: p.padding.top + (c.padding.top - p.padding.top) * k, bottom: p.padding.bottom + (c.padding.bottom - p.padding.bottom) * k }; S.c = c; M.get().jumpTo(c); } else S.c = null;
}
function setZoom(i) { S.zi = Math.max(0, Math.min(5, i)); S.dz = 0; if (S.zi < 5) { prefs.set('zoom', S.zi); if (!S.follow) recentre(); } else whole(); tag(); }
function tag() { const t = $('#zname'); if (t) t.textContent = Math.abs(S.dz) > .25 && S.zi < 5 ? 'My zoom' : ZOOMS[S.zi][0]; }

// ---- what the driver sees
function draw() {
  const o = S; fill($('#hud'),
    h('div', { class: 'h-top' }, h('div', { id: 'h-turn', class: 'h-turn' }), h('div', { id: 'h-warn', hidden: true }), h('div', { id: 'h-cam', class: 'h-cam', hidden: true })),
    h('div', { class: 'h-tools' }, h('button', { class: 'tool', 'aria-label': 'Zoom in', onclick: () => setZoom(S.zi - 1) }, icon('plus', 34, 3)), h('span', { id: 'zname', 'aria-live': 'polite' }, ZOOMS[S.zi][0]), h('button', { class: 'tool', 'aria-label': 'Zoom out', onclick: () => setZoom(S.zi + 1) }, icon('minus', 34, 3)),
      h('button', { class: 'tool txt', id: 'tilt', 'aria-label': 'Tilt the map', 'aria-pressed': String(S.tilt), onclick: e => { S.tilt = !S.tilt; prefs.set('tilt', S.tilt); e.currentTarget.setAttribute('aria-pressed', String(S.tilt)); fill(e.currentTarget, S.tilt ? '3D' : 'Flat'); if (!S.follow && S.zi < 5) recentre(); } }, S.tilt ? '3D' : 'Flat'), canTalk() ? h('button', { class: 'tool', id: 'voice', onclick: () => { setTalking(!talking()); voiceBtn(); toast(talking() ? 'Voice on' : 'Voice off'); } }) : null),
    h('div', { class: 'h-bottom' }, h('div', { class: 'h-re' }, h('button', { id: 'recentre', class: 'btn main', hidden: true, onclick: () => { if (S.zi === 5) setZoom(prefs.get('zoom', 2)); else { S.dz = 0; tag(); recentre(); } } }, icon('here', 24), 'Back to the bus')),
      o.practice ? h('div', { class: 'h-prac' }, h('button', { class: 'btn', id: 'p-rew', 'aria-label': 'Rewind. Tap to go back a stop, hold to run back fast', onpointerdown: rewindOn, onpointerup: rewindOff, onpointercancel: rewindOff, onclick: e => { if (!e.detail) backStop(); }, oncontextmenu: e => e.preventDefault() }), h('button', { class: 'btn', id: 'p-back', onclick: reverse }), h('button', { class: 'btn', id: 'p-pause', onclick: () => { S.d.paused = !S.d.paused; prac(); } }), h('button', { class: 'btn', onclick: e => { const R = [1, 2, 5, 10], r = R[(R.indexOf(S.d.rate) + 1) % 4]; S.d.rate = r; prefs.set('rate', r); fill(e.currentTarget, h('b', {}, `×${r}`), h('span', {}, 'Speed')); } }, h('b', {}, `×${S.d.rate}`), h('span', {}, 'Speed')), h('button', { class: 'btn', id: 'p-skip', onclick: skip })) : null,
      h('div', { class: 'h-next' }, h('button', { class: 'h-stop', 'aria-label': 'See all stops', onclick: () => S.dead || stops() }, h('span', { class: 'lab', id: 'n-lab' }, 'Next stop'), h('b', { id: 'n-name' }, ' '), h('span', { class: 'sub' }, h('span', { id: 'n-in' }), h('span', { id: 'n-due' }))),
        h('div', { class: 'h-row' }, h('span', { class: 'mph' }, h('b', { id: 'mph' }, '0'), 'mph'), h('span', { id: 'late', class: 'late' }), h('button', { class: 'btn end', onclick: menu }, 'Menu')))));
  voiceBtn(); if (o.practice) prac(); if (watchSize) { watchSize.disconnect(); watchSize.observe($('.h-bottom')); }
}
function jump(s) { const d = S.d; d.s = Math.max(0, Math.min(d.line.len, s - 1)); if (d.trip) { const u = d.due(d.s); if (u != null) d.clock = d.trip.start * 60 + u; } d.pos = d.line.at(d.s); d.brg = d.line.heading(d.s); d.finished = false; S.done = false; S.sAt = null; if (S.practice) prac(); tick(); if (S.zi < 5) recentre(); }
function stops() {
  const i = S.d.info(nowSec()), st = S.run.stops, pr = S.trip && S.trip.prof && S.trip.prof.length === st.length ? S.trip.prof : null; let cur;
  const close = sheet(`${S.route.num} to ${S.dir.to}`, h('ol', { class: 'stops' }, st.map(s => { const li = h('li', { class: s.s < S.d.s - 4 ? 'past' : i.stop && s.i === i.stop.i ? 'now' : '' }, h('span', { class: 't' }, pr ? hm(S.trip.start + pr[s.i]) : ''), S.practice ? h('button', { class: 'link', onclick: () => { close(); jump(s.s); } }, s.n) : h('span', {}, s.n)); if (i.stop && s.i === i.stop.i) cur = li; return li; }))); if (cur) cur.scrollIntoView({ block: 'center' });
}
function menu() {
  const close = sheet('Menu', [S.dead ? null : h('button', { class: 'line', onclick: () => { close(); stops(); } }, icon('list'), 'See every stop'), S.onswap ? h('button', { class: 'line', onclick: () => { close(); S.onswap && S.onswap(); } }, icon('swap'), 'Change direction') : null, S.onopen ? h('button', { class: 'line', onclick: () => { close(); S.onopen(); } }, icon('road'), 'Road is open, use the normal route') : null, canTalk() ? h('button', { class: 'line', onclick: () => { close(); setTalking(!talking()); voiceBtn(); toast(talking() ? 'Voice on' : 'Voice off'); } }, icon(talking() ? 'mute' : 'sound'), talking() ? 'Turn the voice off' : 'Turn the voice on') : null, S.practice ? null : h('button', { class: 'line', onclick: () => { close(); report(); } }, icon('warn'), 'Report a problem here'), h('button', { class: 'line bad', onclick: () => { close(); end(); } }, icon('stop'), S.practice ? 'End practice' : 'End route')]);
}
function report() {
  const p = S.d.pos, what = ['Road closed', 'Low branches', 'Route is wrong here', 'Missing low bridge or limit', 'Something else'], where = `https://www.openstreetmap.org/?mlat=${p[1].toFixed(5)}&mlon=${p[0].toFixed(5)}#map=17/${p[1].toFixed(5)}/${p[0].toFixed(5)}`, S1 = S;
  const send = async w => { const t = `JMB Driver: ${w}. Route ${S1.route.num} to ${S1.dir.to}, near ${(S1.d.info(0).stop || {}).n || ''}.${prefs.get('name') ? ` From ${prefs.get('name')}.` : ''} ${where}`; close(); try { if (navigator.share) { await navigator.share({ text: t }); return; } } catch (e) { if (e.name === 'AbortError') return; } const c = S1.contact || ''; if (/^\+?[\d ]{7,}$/.test(c)) location.href = `sms:${c.replace(/ /g, '')}?&body=${encodeURIComponent(t)}`; else if (/@/.test(c)) location.href = `mailto:${c}?subject=${encodeURIComponent('JMB Driver report')}&body=${encodeURIComponent(t)}`; else { try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into a message to the office.'); } catch { sheet('Send this to the office', h('p', { class: 'copy' }, t)); } } };
  const close = sheet('What is wrong?', what.map(w => h('button', { class: 'line', onclick: () => send(w) }, w)));
}
const watchSize = window.ResizeObserver ? new ResizeObserver(l => { for (const e of l) document.documentElement.style.setProperty('--hb', e.target.offsetHeight + 'px'); }) : null;
const nowSec = () => { const n = new Date(); return n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds(); };
const set = (id, t) => { const e = document.getElementById(id); if (e && e.textContent !== t) e.textContent = t; };
function arrows(s) { const l = S.run.line, f = []; const gap = 70; for (let a = Math.ceil((s + 22) / gap) * gap; a < Math.min(l.len, s + 1800); a += gap) f.push({ type: 'Feature', properties: { b: l.heading(a, 8, 8) }, geometry: { type: 'Point', coordinates: l.at(a) } }); M.setData('arrows', { type: 'FeatureCollection', features: f }); }

function turnCard(t, dIn, then, over) {
  const via = t.name ? ` ${t.k === 'm' ? '' : t.k === 'x' ? '' : t.stay ? 'to stay on ' : t.k === 's' || t.k === 'rs' ? 'on ' : 'into '}${t.name}` : '', nth = t.n ? `Roundabout, ${t.n}${['', 'st', 'nd', 'rd'][t.n] || 'th'} exit` : t.k === 'ru' && !t.back ? 'Roundabout, nearly all the way round' : turnText[t.k];
  return { key: `t${t.s}|${milesText(dIn)}|${then ? 1 : 0}`, body: [turnIcon(t.k, 68), h('div', {}, over ? h('small', {}, over) : null, h('b', {}, dIn < 18 ? 'Now' : milesText(dIn)), h('span', {}, /^[mx]$/.test(t.k) ? turnText[t.k] + (t.name ? ' the ' + t.name.replace(/^the /i, '') : ' the motorway') : nth + (t.n && t.name ? ', ' + t.name : via))), then ? h('div', { class: 'then' }, 'then', turnIcon(then.k, 34)) : null] };
}
// Off the route: ask for a way back. Only ever shows one that this bus fits down.
const WHY = { signal: 'No internet here, so follow the arrow and the road signs.', none: 'No safe way back found for this bus. Stop somewhere safe and check.', limits: 'Low bridges are not on this phone yet, so it will not guess a way back.' };
async function redirect(i) {
  if (S.practice || !S.got) return; const d = S.d, r = S.re || (S.re = { tries: 0, since: 0, at: 0, say: '' }), now = Date.now(); if (i.on || i.finished) { if (i.on && r.since) { if (!r.good) r.good = now; if (now - r.good > 20000) S.re = null; r.say = ''; } r.since = 0; return; } r.good = 0; if (!r.since) r.since = now;
  if (d.way || r.busy || !d.fix || d.fix.acc > 60 || now - r.since < 2500 || now - r.at < Math.min(45000, 8000 * Math.max(1, r.tries - 1))) return; const far = i.backIn || 0; if (far < 45 && d.v < 2) return; if (far > 40000) return;
  const me = S, t = S.trip, sec = nowSec(), a = aim(d, r.tries, !!t && sec < t.start * 60 + 120); r.busy = true; r.at = now; r.say = 'Finding a way back';
  const moving = d.v > 2 && d.head != null, x = await wayBack({ from: d.fix.p, head: moving ? d.head : null, to: d.line.at(a.s), toHead: d.line.heading(a.s, 10, 10), bus: S.bus, hazards: S.haz }).catch(() => ({ why: 'signal' })); r.busy = false; if (S !== me) return; r.tries++;
  if (x.way) { r.say = ''; d.setWay(x.way); if (d.way) { nameTurns({ line: x.way.line, turns: x.way.turns }, getTile).catch(() => { }); if (navigator.vibrate) try { navigator.vibrate(120); } catch { } } } else r.say = WHY[x.why] || WHY.none; S.shownTurn = null;
}
function reverse(e) { const d = S.d; d.reverse = !d.reverse; d.paused = false; d.v = 0; d.finished = false; S.done = false; prac(); }
function prac() { // the practice buttons always say what a tap will do
  const d = S.d, b = (id, ic, t) => { const e = $('#' + id); if (e && e.dataset.t !== t) { e.dataset.t = t; fill(e, icon(ic, 24), h('span', {}, t)); } }; b('p-rew', 'rewind', 'Rewind'); b('p-back', d.reverse ? 'right' : 'left', d.reverse ? 'Forward' : 'Reverse'); b('p-pause', d.paused ? 'play' : 'pause', d.paused ? 'Go' : 'Pause'); b('p-skip', 'skip', 'Next stop'); S.pk = d.paused + '|' + d.reverse;
}
function voiceBtn() { const e = $('#voice'); if (!e) return; const on = talking(); e.setAttribute('aria-pressed', String(on)); e.setAttribute('aria-label', on ? 'Turn the voice off' : 'Turn the voice on'); fill(e, icon(on ? 'sound' : 'mute', 32)); }
function skip() { const s = S.d.info(0).stop; S.d.reverse = false; if (s) jump(s.s); }
// Rewind: a tap goes back to the stop before, holding it runs the bus backwards fast until it is let go
function backStop() { const d = S.d, st = S.run.stops, s = st.filter(x => x.s < d.s - 25).pop(); d.reverse = false; jump(s ? s.s : 0); }
let held = null;
function rewindOn(e) { const d = S.d; rewindOff(true); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { } held = { d, was: d.paused, rate: d.rate, on: false, t: setTimeout(() => { held.on = true; d.paused = false; d.finished = false; S.done = false; d.reverse = true; d.rate = 12; }, 320) }; }
function rewindOff(e) { const w = held; held = null; if (!w) return; clearTimeout(w.t); if (w.on) { w.d.rate = w.rate; w.d.reverse = false; w.d.v = 0; w.d.paused = w.was; if (S && S.d === w.d) prac(); } else if (e !== true && e && e.type === 'pointerup' && S && S.d === w.d) backStop(); }

function tick() {
  if (!S) return; S.topH = $('.h-top').offsetHeight; S.botH = $('.h-bottom').offsetHeight - ($('.h-re').offsetHeight || 0); { const e = $('#hud'), av = innerHeight - S.topH - S.botH, side = sideways(), r = side ? '' : av < 215 ? 'tiny' : av < 285 ? 'tight' : ''; if (e.dataset.room !== r) e.dataset.room = r; const mid = side ? '' : Math.round(S.topH + av / 2) + 'px'; if (S.mid !== mid) { S.mid = mid; $('.h-tools').style.top = mid; } } const d = S.d, i = d.info(nowSec()), l = S.run.line;
  if (S.practice && S.pk !== d.paused + '|' + d.reverse) prac(); // it stops itself at the start
  // the line: grey behind, bright ahead
  if (i.on && (S.sAt == null || Math.abs(d.s - S.sAt) > 14)) { S.sAt = d.s; M.setData('done', M.lineFc(l.slice(Math.max(0, d.s - 7000), d.s))); M.setData('ahead', M.lineFc(l.slice(d.s, d.s + 1800))); arrows(d.s); }
  if (i.stop && i.stop.i !== S.nextI) { S.nextI = i.stop.i; M.setData('stops', M.stopsFc(S.run, i.stop.i)); }
  // turn card
  const top = $('#h-turn'); let key, body, cls = '';
  if (!S.practice && !S.got) { key = 'gps' + (S.gpsBad ? 1 : 0); body = [h('div', { class: 'spin' }), h('div', {}, h('b', {}, S.gpsBad ? 'No GPS signal' : 'Finding the bus'), h('span', {}, S.gpsBad ? 'Move clear of buildings' : 'This takes a few seconds'))]; cls = 'wait'; }
  else if (i.finished) { key = 'end'; body = [icon('check', 54, 3), h('div', {}, h('b', {}, S.dead ? 'You are there' : 'End of route'), h('span', {}, i.stop ? i.stop.n : ''))]; }
  else if (!i.on && i.way && i.way.turn && i.way.turnIn < 1500) { const c = turnCard(i.way.turn, i.way.turnIn, i.way.then, 'Back to the route'); key = 'w' + c.key; body = c.body; cls = 'detour'; }
  else if (!i.on && i.way) { key = 'wo' + milesText(i.way.left); body = [turnIcon('s', 60), h('div', {}, h('small', {}, 'Back to the route'), h('b', {}, milesText(i.way.left)), h('span', {}, 'Carry straight on'))]; cls = 'detour'; }
  else if (!i.on) { const say = S.re && S.re.say || ''; const far = i.backIn || 0; key = 'off' + say + Math.round(far / 20) + Math.round(turn(i.backBrg || 0, d.brg) / 15); const a = turnIcon('s', 60); a.style.transform = `rotate(${Math.round(turn(i.backBrg || 0, d.brg))}deg)`; cls = 'off'; body = [a, h('div', {}, h('b', {}, i.joined ? 'Off route' : 'Head to the route'), h('span', {}, `The route is ${milesText(far)} away`), say ? h('small', {}, say) : null)]; }
  else if (i.turn && i.turnIn < 1500) { const c = turnCard(i.turn, i.turnIn, i.then); key = c.key; body = c.body; }
  else { const to = i.turn ? i.turnIn : i.left; key = 'on' + milesText(to); body = [turnIcon('s', 60), h('div', {}, h('b', {}, milesText(to)), h('span', {}, i.turn ? 'Carry straight on' : 'Carry on to the end'))]; }
  if (key !== S.shownTurn) { S.shownTurn = key; top.className = 'h-turn ' + cls; fill(top, body); }
  // arrow on the road at the next turn
  const tk = i.on && i.turn && i.turnIn < 420 && !/^[ms]$/.test(i.turn.k) ? i.turn.s : null; if (tk !== S.arrowAt) { S.arrowAt = tk; if (tk == null) M.setData('turn', null); else { const rb = i.turn.k.length === 2 && i.turn.k[0] === 'r', a = tk - 16, b = Math.min(l.len, tk + (rb ? 74 : 26)); M.setData('turn', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.slice(a, b) } }, { type: 'Feature', properties: { b: l.heading(b, 8, 1) }, geometry: { type: 'Point', coordinates: l.at(b) } }] }); } }
  // warnings
  const w = i.warn, we = $('#h-warn'), wk = w ? `${w.t}${w.v}${w.level}${milesText(i.warnIn)}` : ''; if (wk !== S.warnK) { S.warnK = wk; we.hidden = !w; if (w) { we.className = 'h-warn ' + w.level; const lead = { no: { h: 'Too low for this bus', w: 'Too narrow for this bus', g: 'Bus is over the weight limit' }, tight: { h: 'Low bridge, very tight', w: 'Narrow, very tight', g: 'Close to the weight limit' }, ok: { h: 'Low bridge', w: 'Narrow road', g: 'Weight limit' } }[w.level][w.t]; fill(we, signEl(w, w.level, 66), h('div', {}, h('b', {}, w.ex ? 'Example: ' + lead[0].toLowerCase() + lead.slice(1) : lead), h('span', {}, `${milesText(i.warnIn)}. ${label(w)}${w.level === 'ok' ? '. This bus fits.' : w.t === 'h' ? `. Bus is ${high(S.bus)}` : ''}`))); } }
  const cm = i.cam, ce = $('#h-cam'), fast = cm && cm.v && i.mph > cm.v + 1.5, ck = cm ? `${cm.p}${fast ? 1 : 0}${milesText(i.camIn)}` : ''; if (ck !== S.camK) { S.camK = ck; ce.hidden = !cm; if (cm) { ce.className = 'h-cam' + (fast ? ' fast' : ''); fill(ce, signEl({ t: 'c', v: cm.v }, fast ? 'no' : 'ok', 50), h('div', {}, h('b', {}, fast ? 'Slow down' : camKind(cm)), h('span', {}, i.camIn < 25 ? 'Here' : milesText(i.camIn)))); } }
  // out loud
  if (S.practice || S.got) { const x = S.talk.next(i, d, S.re && S.re.say || ''); if (x) say(x); }
  // way back to the route: a proper one down roads the bus fits, or a dotted line pointing at it until there is one
  redirect(i); const wk2 = !i.on && d.way ? d.way : null; if (wk2) { if (S.wayOn !== wk2 || Math.abs(wk2.s - S.wayAt) > 14) { M.setData('ahead', M.lineFc(wk2.line.slice(wk2.s, wk2.line.len))); M.setData('arrows', null); S.wayAt = wk2.s; } if (S.guide) { S.guide = false; M.setData('guide', null); } } else if (S.wayOn) { S.sAt = null; M.setData('ahead', null); } S.wayOn = wk2; if (wk2) { /* drawn above */ } else if (!i.on && i.back && d.fix) { M.setData('guide', M.lineFc([d.fix.p, i.back])); S.guide = true; } else if (S.guide) { S.guide = false; M.setData('guide', null); }
  // next stop panel
  set('n-lab', i.finished ? 'Finished' : S.dead ? 'Dead run to' : i.stop && i.stop.i === 0 ? 'Start at' : i.last ? 'Last stop' : 'Next stop'); set('n-name', i.stop ? i.stop.n : ''); set('n-in', i.on && !i.finished && i.stop ? milesText(i.stopIn) : ''); set('n-due', i.due != null ? `Due ${hm(i.due)}` : ''); set('mph', String(Math.round(i.mph)));
  const e = $('#late'); if (i.late == null || i.finished) { set('late', S.practice ? 'Practice' : ''); e.className = 'late' + (S.practice ? ' prac' : ''); } else { set('late', i.late === 0 ? 'On time' : i.late > 0 ? `${i.late} min late` : `${-i.late} min early`); e.className = 'late ' + (i.late === 0 ? 'good' : i.late < 0 ? 'early' : i.late > 5 ? 'bad' : 'some'); }
  if (!S.practice && S.got && Date.now() - S.gpsAt > 12000 && !S.lost) { S.lost = true; toast('Lost the GPS signal. The map will catch up when it comes back.', 6000); } else if (S.lost && Date.now() - S.gpsAt < 3000) S.lost = false;
  if (i.finished && !S.done) { S.done = true; const o = S; const close = sheet('You have reached the end', [h('p', {}, `${o.route.num} to ${o.dir.to} is finished.`), h('div', { class: 'row' }, o.onswap ? h('button', { class: 'btn main', onclick: () => { close(); o.onswap(); } }, icon('swap', 22), 'Do the return trip') : null, o.onnext ? h('button', { class: 'btn main', onclick: () => { close(); o.onnext.f(); } }, icon('bus', 22), o.onnext.t) : null, o.ondead ? h('button', { class: 'btn', onclick: () => { close(); if (S === o) end(false); o.ondead(); } }, icon('road', 22), 'Dead run from here') : null, h('button', { class: 'btn', onclick: () => { close(); if (S === o) end(); } }, 'Finish'))]); }
}
export const _peek = () => S;
