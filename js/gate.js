// No location, no app. The first thing anybody sees until the phone lets it know where the bus is.
import { $, h, fill, icon } from './ui.js';
import { blind, render, clearMap, iOS } from './main.js'; // used only once things are running: this file is read before that one
import { prefs } from './store.js';
import * as Hud from './hud.js';

const PREVIEW = !!window.JMB_PREVIEW, panel = $('#panel'), bumper = $('#bumper'), ANDROID = /Android/.test(navigator.userAgent), OPEN = ['install', 'setup', 'locate'];
let on = PREVIEW, state = 'ask', tries = 0, busy = false; // ask: not asked yet; off: said no; lost: allowed, but the phone's own location looks switched off
const allowed = async () => { try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return ''; } };
export const shut = name => !on && !OPEN.includes(name);
const set = (ok, s = '') => { const was = on; on = ok; if (s) state = s; if (ok) prefs.set('locOk', 1); if (Hud.driving()) return; if (ok !== was || document.body.dataset.view === 'locate') render(); };
export const turnedOn = () => set(true);
export function ask() { // the phone puts its own question up; this waits for the answer
  if (busy) return; if (!navigator.geolocation) return set(false, 'none'); busy = true; if (document.body.dataset.view === 'locate') paint();
  navigator.geolocation.getCurrentPosition(() => { busy = false; set(true); }, async e => { const p = await allowed(); busy = false; tries++; if (e.code === 1 || p === 'denied') return set(false, 'off'); if (e.code === 3 && p !== 'prompt') return set(true); set(false, 'lost'); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60e3 });
}
// when the app opens, and every time somebody comes back to it
export async function start() {
  if (PREVIEW) return; const p = await allowed(); if (p === 'granted') { on = true; navigator.geolocation.getCurrentPosition(() => { }, e => { if (e.code === 2) { tries++; set(false, 'lost'); } }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60e3 }); } else if (p === 'denied') state = 'off';
}
document.addEventListener('visibilitychange', async () => { if (document.hidden || PREVIEW || busy) return; const p = await allowed(); if (p === 'denied') { if (on) set(false, 'off'); } else if (p === 'granted' && !on) ask(); });
let box = null, asked = false;
const step = (n, t, s) => h('li', {}, h('b', {}, `${n}. ${t}`), s ? h('small', {}, s) : null);
function paint() {
  const key = (prefs.get('gh') || {}).key, how = state === 'off' ? (iOS ? [['Open Settings on your phone', 'Then Privacy and Security, then Location Services.'], ['Switch Location Services on'], ['Tap Safari Websites', 'Pick While Using the App.'], ['Close this app and open it again', 'Tap Allow when it asks.']] : ANDROID ? [['Press and hold the JMB Driver icon', 'Then tap App info. If you use Chrome, hold the Chrome icon.'], ['Tap Permissions, then Location'], ['Tap Allow only while using the app'], ['Come back here']] : [['Click the padlock beside the web address'], ['Set Location to Allow'], ['Load the page again']]) : state === 'lost' ? [['Swipe down from the top of the screen'], ['Tap Location so that it is lit up'], ['Come back here']] : null;
  fill(box, h('div', { class: 'gatepin' }, icon('here', 74, 2.2)), h('h2', {}, state === 'none' ? 'This device has no location' : state === 'ask' ? 'Turn on location to use the app' : 'Location is switched off'), h('p', { class: 'big' }, state === 'none' ? 'Use a phone or tablet that has it.' : state === 'ask' ? 'Your phone will ask. Tap Allow, or Allow While Using App.' : 'The app will not open without it. Do this, then tap Try again.'), how ? h('ol', { class: 'gatesteps' }, how.map((x, i) => step(i + 1, ...x))) : null,
    state === 'none' ? null : h('button', { class: 'btn main', disabled: busy, onclick: ask }, icon('here', 24), busy ? 'Checking' : state === 'ask' ? 'Turn on location' : 'Try again'), h('p', { class: 'hint' }, 'It is for showing the bus on the map and finding your way. The office cannot see where you are.'),
    state === 'lost' && tries > 1 ? h('button', { class: 'btn quiet', onclick: turnedOn }, 'It is on, there is just no signal here') : null, key && state !== 'ask' ? h('button', { class: 'btn quiet', onclick: turnedOn }, 'Office: carry on without it') : null);
}
export function locate() { clearMap(); blind('Location', 'Needed before you start', '', false); bumper.className = 'none'; box = h('div', { class: 'pad gate' }); panel.append(box); paint(); if (state === 'ask' && !asked && prefs.get('locOk')) { asked = true; ask(); } } // allowed before: iPhones forget, so just ask again
