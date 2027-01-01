// Messages about the app: drivers write them in More, they land in the office's letterbox, and only the office's phone can read them.
import { h, fill, icon, toast, sheet, ask, field } from './ui.js';
import { app, go, render, iOS, PREVIEW } from './main.js';
import { prefs, kv } from './store.js';
import * as Hud from './hud.js';

const BOX = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8131' : 'https://jmb-letterbox.jmb-driver.workers.dev';
export const ready = !!BOX && !PREVIEW;
const Name = s => { const n = s.trim().replace(/\s+/g, ' '); return n ? n[0].toUpperCase() + n.slice(1) : ''; }, rand = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
async function call(method, path, body, key) { // gives the answer, or throws with .status (0 is no internet)
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); let r; try { r = await fetch(BOX + path, { method, cache: 'no-store', signal: c.signal, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: 'Bearer ' + key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { throw Object.assign(new Error('No internet'), { status: 0 }); } finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'That did not work'), { status: r.status }); return j;
}

// ---- the driver's side
export const driverPart = () => !ready ? null : h('section', { class: 'pad' }, h('h2', {}, 'Got a problem?'), h('p', {}, 'Send a message about the app to management.'), h('button', { class: 'btn', onclick: write }, icon('send', 22), 'Write a message'));
export function write() {
  const first = prefs.get('name', ''), last = prefs.get('last', ''), msg = h('p', { class: 'err', role: 'alert' }), t = h('textarea', { rows: 5, maxlength: 600, placeholder: 'What is wrong, and where?' }, prefs.get('unsent', '')), f = h('input', { value: first, autocomplete: 'given-name', autocapitalize: 'words', maxlength: 24 }), l = h('input', { value: last, autocomplete: 'family-name', autocapitalize: 'words', maxlength: 30, placeholder: 'Second name' });
  t.addEventListener('input', () => prefs.set('unsent', t.value)); const b = h('button', { class: 'btn main' }, icon('send', 22), 'Send');
  const close = sheet('Got a problem?', h('form', { onsubmit: async e => {
    e.preventDefault(); const F = Name(f.value), L = Name(l.value), x = t.value.trim(); if (F.length < 2) { msg.textContent = 'Type your first name.'; return f.focus(); } if (L.length < 2) { msg.textContent = 'Type your second name, so management know who it is.'; return l.focus(); } if (x.length < 3) { msg.textContent = 'Write what the problem is first.'; return t.focus(); }
    prefs.set('name', F); prefs.set('last', L); b.disabled = true; msg.textContent = ''; const u = app.unit, m = { id: 'm' + rand(15), first: F, last: L, text: x, bus: u ? `${u.n}, ${u.r}` : '', ver: await version(), phone: iOS ? 'iPhone or iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer' }; await kv.set('outbox', [...(await kv.get('outbox') || []), m]); prefs.del('unsent'); const left = await flush(); close(); toast(left ? `Thanks ${F}. No signal, so it will send by itself later.` : `Sent. Thanks ${F}.`, 5000);
  } }, last ? h('p', {}, `From ${first} ${last}. `, h('button', { type: 'button', class: 'link', onclick: () => { close(); go('hello', { again: true }); } }, 'Not you?')) : [first ? null : field('Your first name', f), field(first ? `Your second name, ${first}` : 'Your second name', l, 'So management know who it is from. It only asks once.')], field('What is the problem?', t, 'Only management sees it. Your bus number and kind of phone go with it.'), msg, h('div', { class: 'row' }, b)));
}
const version = async () => { try { return (await caches.keys()).find(k => /^jmb-\d+$/.test(k)) || ''; } catch { return ''; } };
let going = null;
export const flush = () => going || (going = (async () => { // send whatever is waiting on this phone. Gives how many still are
  if (!ready) return 0; let left = await kv.get('outbox') || []; for (const m of left.slice()) { try { await call('POST', '/msg', m); } catch (e) { if (e.status !== 400 && e.status !== 413) break; } left = (await kv.get('outbox') || []).filter(x => x.id !== m.id); await kv.set('outbox', left); } return left.length;
})().finally(() => { going = null; }));

// ---- the office's side. One phone has it, the one it was turned on with
const key = () => prefs.get('boxkey', ''), when = at => { const d = new Date(at), n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
const fingerprint = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jmb-letterbox:' + k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const CAN = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let list = null, pings = null, state = '', timer = 0, painted = null;
async function join() { // tell the letterbox where to ping this phone
  if (!CAN || Notification.permission !== 'granted') return; try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!s) { pings = 0; return; } const j = s.toJSON(); await call('POST', '/sub', { endpoint: j.endpoint, keys: j.keys }, key()); pings = 1; } catch { }
}
function waitIn(n = 0) { // just turned on: the letterbox can take a few minutes to hear about it, so keep asking, whatever screen is open
  clearTimeout(timer); if (n > 80) return; timer = setTimeout(async () => { if (await check()) { if (state !== 'on') return waitIn(n + 1); await join(); painted && painted(); } else waitIn(n + 1); }, 15000);
}
export async function check(quiet) { // fetch the messages. Gives false if the letterbox does not know this phone yet
  if (!ready || !key()) return false; const old = list || await kv.get('inbox') || []; list = old; try { const r = await call('GET', '/msgs', null, key()), had = new Set(old.map(m => m.id)); pings = r.pings; list = r.msgs.map(m => ({ ...m, unread: had.has(m.id) ? !!(old.find(x => x.id === m.id) || {}).unread : m.at > r.seen })); await kv.set('inbox', list); state = 'on'; if (quiet) { const n = list.filter(m => !had.has(m.id) && m.unread); if (n.length && !Hud.driving()) toast(n.length === 1 ? `New message from ${n[0].first} ${n[0].last}. It is in Admin.` : `${n.length} new messages from drivers. They are in Admin.`, 6000); } return true; } catch (e) { if (e.status === 403) state = 'wait'; else if (state !== 'on') state = 'off'; return e.status !== 403; }
}
export function officePart(enrol) { // enrol(fingerprint) puts this phone's fingerprint beside the app, which only the office's GitHub key can do
  if (!ready) return null; const box = h('section', { class: 'pad letters' }), title = n => h('h2', {}, 'Messages from drivers', n ? h('span', { class: 'count' }, String(n)) : null); let reg = null, vapid = null;
  if (CAN) { navigator.serviceWorker.ready.then(r => { reg = r; }); call('GET', '/key').then(r => { vapid = r.key; }).catch(() => { }); }
  const paint = () => {
    if (!key()) return fill(box, title(), h('p', {}, 'Drivers can message you about the app from More. Turn this on and they land here, with a notification on this phone and nobody else\'s.'), h('button', { class: 'btn main', onclick: e => on(e.currentTarget) }, icon('check', 22), 'Turn it on'));
    const l = list || [], n = l.filter(m => m.unread).length; fill(box, title(n), state === 'wait' ? h('p', {}, 'Turning on. It can take five minutes. You can leave this screen.') : null, l.length ? h('div', { class: 'mini' }, l.map(m => h('button', { class: m.unread ? 'new' : '', onclick: () => read(m) }, icon('send', 24), h('span', {}, `${m.first} ${m.last}`, h('small', { class: 'snip' }, m.text), h('small', {}, when(m.at))), icon('next', 20)))) : state === 'wait' ? null : h('p', {}, state === 'off' ? 'No internet, so it cannot look for messages just now.' : 'Nothing yet.'),
      state === 'on' && !pings && CAN ? h('button', { class: 'btn main', onclick: e => on(e.currentTarget) }, icon('sound', 22), 'Turn on notifications') : null, state === 'on' && pings ? h('button', { class: 'btn', onclick: async () => { try { const r = await call('POST', '/test', {}, key()); toast(r.sent ? 'Sent. It should pop up in a few seconds.' : 'It did not go. Turn notifications on again.'); if (!r.sent) { pings = 0; paint(); } } catch { toast('No internet. Try again when you have a signal.'); } } }, icon('sound', 22), 'Try a notification') : null, h('p', { class: 'hint' }, 'They clear themselves after six months.'));
  };
  const look = async () => { if (!key()) return; const known = await check(); if (!box.isConnected) return; paint(); if (!known) waitIn(); else if (state === 'on') { const last = list[0] ? list[0].at : 0; if (last) call('POST', '/seen', { at: last }, key()).catch(() => { }); try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch { } await join(); if (box.isConnected) paint(); } }; painted = () => { if (box.isConnected) look(); };
  const read = m => { if (m.unread) { m.unread = false; kv.set('inbox', list); paint(); } const close = sheet(`${m.first} ${m.last}`, [h('p', { class: 'letter' }, m.text), h('p', { class: 'hint' }, [when(m.at), m.bus && `Bus ${m.bus}`, m.phone, m.ver && `Version ${m.ver.replace('jmb-', '')}`].filter(Boolean).join('. ') + '.'), h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => close() }, 'Done'), h('button', { class: 'btn', onclick: async () => { if (!await ask('Delete this message?', 'It goes for good.', 'Delete', 'Keep it', true)) return; try { await call('DELETE', '/msg/' + encodeURIComponent(m.id), null, key()); list = list.filter(x => x !== m); await kv.set('inbox', list); close(); paint(); } catch { toast('No internet. Try again when you have a signal.'); } } }, icon('trash', 20), 'Delete'))]); };
  async function on(b) { // the phone only asks about notifications straight from a tap, so that comes first
    let asked = null; if (CAN && reg && vapid) asked = reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapid }).catch(async e => { if (e.name !== 'InvalidStateError') throw e; const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapid }); });
    b.disabled = true; let why = CAN ? reg && vapid ? '' : 'It is not ready yet. Check the internet, then tap it again.' : 'This phone cannot do notifications here. Open JMB Driver from its icon on your home screen, and have the phone up to date.'; if (asked) await asked.catch(e => { why = Notification.permission === 'denied' ? iOS ? 'Notifications are switched off for the app. Go to Settings, Notifications, JMB Driver, and allow them.' : 'Notifications are switched off for the app. Allow them in the phone\'s settings.' : `Notifications did not turn on (${e.message || e.name}). Try again.`; });
    if (!key()) { const k = rand(32); try { await enrol(await fingerprint(k)); } catch (e) { b.disabled = false; return sheet('That did not turn on', h('p', {}, e.message)); } prefs.set('boxkey', k); state = 'wait'; } await join(); if (!box.isConnected) return; paint(); if (why) sheet('Messages are on, notifications are not', h('p', {}, why)); look();
  }
  paint(); if (key()) kv.get('inbox').then(x => { if (!list && x) { list = x; paint(); } look(); }); return box;
}

// ---- in the background: send what is waiting, and look for new ones on the office's phone
const tick = () => { if (document.hidden) return; flush().catch(() => { }); if (key() && document.body.dataset.view !== 'admin') check(true).then(yes => { if (!yes) waitIn(); else if (state === 'on' && !pings) join(); }).catch(() => { }); };
if (ready) {
  setTimeout(tick, 5000); addEventListener('online', tick); document.addEventListener('visibilitychange', tick); setInterval(tick, 10 * 60e3);
  const open = () => { if (!Hud.driving()) go('admin'); }; if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.go === 'messages') open(); });
  const tapped = () => { if (location.hash !== '#messages') return false; history.replaceState(history.state, '', location.pathname + location.search); open(); return true; }; addEventListener('hashchange', tapped); const t = setInterval(() => { if (document.body.classList.contains('up')) { clearInterval(t); setTimeout(tapped, 60); } }, 80);
}
