// First time only: getting the app on to the phone, then getting the phone ready to drive.
import { $, h, fill, icon, toast, seg } from './ui.js';
import { app, screen, go, blind, action, render, clearMap, size, isApp, iOS, inst, mapPanel } from './main.js';
import { prefs } from './store.js';
import * as M from './mapview.js';
import { job } from './tiles.js';
import { turnedOn } from './gate.js';

const panel = $('#panel'), bumper = $('#bumper'), UA = navigator.userAgent, ANDROID = /Android/.test(UA), MAC = /Mac/.test(UA) && !iOS, SAFARI = /Safari/.test(UA) && !/Chrome|Chromium|CriOS|Edg|FxiOS/.test(UA);
// links opened inside Facebook, Messenger and the like cannot be installed from there
const BOXED = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|Line\/|TikTok|musical_ly|GSA\//.test(UA) || (ANDROID && /; wv\)/.test(UA));
export const first = () => isApp() ? (prefs.get('setup') ? null : 'setup') : prefs.get('noInstall') ? null : 'install';
const link = () => location.origin + location.pathname.replace(/index\.html$/, '');
const shot = (n, pic, t, s) => h('li', {}, h('div', { class: 'pic', 'aria-hidden': 'true' }, pic), h('div', {}, h('b', {}, `${n}. ${t}`), s ? h('small', {}, s) : null));
const row = (ic, t) => h('span', { class: 'mock' }, t, icon(ic, 26));

screen('install', () => {
  clearMap(); blind('Get the app', 'Free, and it takes a minute', '', false); bumper.className = 'none'; bumper.replaceChildren(); if (isApp()) return go('home');
  const box = h('div', { class: 'pad inst' }), later = h('button', { class: 'btn quiet', onclick: () => { prefs.set('noInstall', 1); go('home'); } }, 'Use it here without installing'); panel.append(h('div', { class: 'brand' }, h('img', { src: new URL('../icons/logo.png', import.meta.url).href, alt: 'JMB Travel', width: 640, height: 279 })), box);
  const done = () => fill(box, h('h2', {}, 'That is it installed'), h('p', { class: 'big' }, 'Close this page and open JMB Driver from your home screen.'), h('img', { class: 'appicon', src: new URL('../icons/icon-192.png', import.meta.url).href, alt: 'The JMB Driver icon', width: 96, height: 96 }));
  if (inst.done) return done();
  if (BOXED) {
    const chrome = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`; fill(box, h('h2', {}, `Open it in ${iOS ? 'Safari' : 'Chrome'} first`), h('p', {}, 'This page is open inside another app, and that cannot install it.'), iOS ? h('ol', { class: 'shots' }, shot(1, icon('dots', 34), 'Tap the three dots, or the Share button', 'At the top or bottom of the screen.'), shot(2, row('here', 'Open in Safari'), 'Tap Open in Safari', 'Or Open in browser.')) : h('a', { class: 'btn main', href: chrome }, 'Open in Chrome'), h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(link()); toast('Copied. Paste it into Safari or Chrome.'); } catch { toast(link(), 9000); } } }, icon('copy', 22), 'Copy the link'), later); return;
  }
  if (iOS) { fill(box, h('ol', { class: 'shots' }, shot(1, icon('share', 40), 'Tap the Share button', 'It looks like this. Cannot see it? Tap the three dots first.'), shot(2, row('addhome', 'Add to Home Screen'), 'Tap Add to Home Screen', 'Slide the list up if it is not showing.'), shot(3, h('span', { class: 'mock blue' }, 'Add'), 'Tap Add', 'JMB Driver lands beside your other apps. Open it from there.')), later); return; }
  const hand = ANDROID ? h('ol', { class: 'shots' }, shot(1, icon('dotsv', 40), 'Tap the three dots', 'At the top right of the screen.'), shot(2, row('addhome', 'Install app'), 'Tap Install app', 'On some phones it says Add to Home screen.')) : MAC && SAFARI ? h('ol', { class: 'shots' }, shot(1, h('span', { class: 'mock' }, 'File'), 'Click File', 'In the bar at the very top of the screen.'), shot(2, h('span', { class: 'mock' }, 'Add to Dock'), 'Click Add to Dock', 'JMB Driver opens like any other app.')) : /Firefox/.test(UA) ? h('p', { class: 'big' }, 'Open this page in Chrome or Edge to install it.') : h('ol', { class: 'shots' }, shot(1, icon('save', 36), 'Click the install icon', 'At the right-hand end of the address bar.'), shot(2, h('span', { class: 'mock blue' }, 'Install'), 'Click Install', 'JMB Driver opens like any other app.'));
  if (MAC && SAFARI || /Firefox/.test(UA)) { fill(box, hand, later); return; }
  const more = h('div', { hidden: true }, h('h2', {}, 'Do it this way instead'), hand), wait = async () => { for (let i = 0; i < 12 && !inst.offer; i++) await new Promise(r => setTimeout(r, 250)); };
  fill(box, h('p', { class: 'big' }, `Tap Install at the bottom${ANDROID ? '' : ' of this panel'}, then Install again.`), more, later); inst.changed = () => { if (inst.done && document.body.dataset.view === 'install') { bumper.className = 'none'; done(); } };
  action('Install', async () => { if (!inst.offer) { toast('One moment'); await wait(); } if (!inst.offer) { more.hidden = false; more.scrollIntoView({ block: 'center' }); return toast(ANDROID ? 'Use the three dots at the top right instead.' : 'Use the install icon in the address bar instead.'); } const o = inst.offer; o.prompt(); const c = await o.userChoice.catch(() => ({})); inst.offer = null; if (c.outcome === 'accepted') { inst.done = true; bumper.className = 'none'; done(); } else more.hidden = false; });
});

screen('setup', () => {
  clearMap(); blind('Get set up', 'Three quick things, then you are ready', '', false); const place = h('div', {}), map = h('div', { id: 'mapbox' }), ok = t => h('p', { class: 'ok' }, icon('check', 26, 3), t);
  const loc = (st, why) => fill(place, st === 'on' ? ok('It can see where the bus is.') : [h('p', {}, 'Your phone will ask. Tap Allow, or Allow While Using App.'), why ? h('p', { class: 'err' }, why) : null, h('button', { class: 'btn main', onclick: () => { if (!navigator.geolocation) return loc('', 'This device has no location.'); navigator.geolocation.getCurrentPosition(() => { turnedOn(); loc('on'); }, e => loc('', e.code === 1 ? (iOS ? 'It is switched off for this app. Go to Settings, Privacy and Security, Location Services, and allow it for Safari Websites.' : 'It is switched off for this app. Press and hold the JMB Driver icon, tap App info, then Permissions, and allow Location.') : 'No position yet. Try again near a window or outside.'), { enableHighAccuracy: true, timeout: 20000 }); } }, icon('here', 22), 'Turn on location')]);
  loc(prefs.get('locOk') ? 'on' : ''); if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') loc('on'); }).catch(() => { });
  const part = (t, ...k) => h('section', { class: 'pad' }, h('h2', {}, t), ...k); panel.append(part('How big do you want the writing?', seg('Size of the writing', [[1, 'Normal'], [1.15, 'Large'], [1.32, 'Largest']], prefs.get('text', 1), v => { prefs.set('text', v); size(); M.relight(true); })), part('Show where the bus is', place), part('Save the map', map)); mapPanel(map, true);
  action('Ready', () => { prefs.set('setup', 1); go('home'); });
});

// Who is driving? It stays on this phone.
screen('hello', ({ again } = {}) => {
  clearMap(); blind(again ? 'Your name' : 'Welcome to JMB Driver', again ? '' : 'Just the once', '', !!again); bumper.className = 'none';
  const i = h('input', { id: 'myname', value: prefs.get('name', ''), autocomplete: 'given-name', autocapitalize: 'words', maxlength: 24, placeholder: 'First name' }), two = again && prefs.get('last') ? h('input', { value: prefs.get('last'), autocomplete: 'family-name', autocapitalize: 'words', maxlength: 30, placeholder: 'Second name', 'aria-label': 'Second name' }) : null, msg = h('p', { class: 'err', role: 'alert' });
  panel.append(h('form', { class: 'pad gate hello', onsubmit: e => { e.preventDefault(); const n = i.value.trim().replace(/\s+/g, ' '); if (n.length < 2) { msg.textContent = 'Type your name first.'; i.focus(); return; } prefs.set('name', n[0].toUpperCase() + n.slice(1)); if (two) { const l = two.value.trim().replace(/\s+/g, ' '); if (l) prefs.set('last', l[0].toUpperCase() + l.slice(1)); else prefs.del('last'); } i.blur(); if (again) toast(`Hi ${prefs.get('name')}`); go('home'); } }, h('h2', {}, 'What is your name?'), i, two, msg, h('button', { class: 'btn main' }, 'That is me'))); if (again) i.focus();
});
