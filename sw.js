// Keeps the whole app on the device so it opens with no signal.
// Change VERSION whenever any file of the app changes; new route books do not need it.
const VERSION = 'jmb-26';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'lib/maplibre-gl.js', 'lib/maplibre-gl.css', 'lib/fflate.js', 'lib/qrcode.js', 'lib/awake.js',
  'js/main.js', 'js/ui.js', 'js/store.js', 'js/data.js', 'js/geo.js', 'js/mvt.js', 'js/tiles.js', 'js/style.js', 'js/signs.js', 'js/mapview.js', 'js/drive.js', 'js/hud.js', 'js/admin.js', 'js/diverts.js', 'js/pull.js', 'js/fleet.js', 'js/gate.js', 'js/inbox.js', 'js/load.js', 'js/reroute.js', 'js/voice.js', 'js/deadrun.js', 'js/times.js', 'js/setup.js', 'js/poster.js', 'js/timetable.js', 'js/sync.js',
  'map/starter.bin', 'data/jmb-data.json', 'icons/logo.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'fonts/rubik-latin-900-italic.woff2', 'fonts/rubik-latin-700-italic.woff2', 'fonts/rubik-latin-500-normal.woff2', 'fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION); await Promise.all(FILES.map(async f => { const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok) throw new Error(f); await c.put(f, r); })); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k); await self.clients.claim(); })()));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('/data/jmb-data.json')) { // newest route book if there is signal, the last one if not
    e.respondWith((async () => { const c = await caches.open(VERSION), key = 'data/jmb-data.json'; try { const r = await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))]); if (r.ok) { c.put(key, r.clone()); return r; } throw new Error('bad'); } catch (x) { return (await c.match(key)) || Response.error(); } })()); return;
  }
  e.respondWith((async () => { const c = await caches.open(VERSION), hit = await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }); if (hit) return hit; return fetch(e.request); })());
});

// A driver has sent the office a message. Only the phone it was turned on with ever gets one of these, and the phone insists that every one is shown.
self.addEventListener('push', e => { let d = {}; try { d = e.data.json(); } catch { } e.waitUntil(Promise.all([self.registration.showNotification(d.test ? 'JMB Driver' : d.t ? `Message from ${d.t}` : 'Message from a driver', { body: d.b || 'Open the app to read it.', tag: d.id || 'jmb-test', icon: 'icons/icon-192.png', data: { go: 'messages' } }), d.n && navigator.setAppBadge ? navigator.setAppBadge(d.n).catch(() => { }) : null])); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => { const w = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0]; if (!w) return self.clients.openWindow('./#messages'); w.postMessage({ go: 'messages' }); return w.focus(); })()); });
