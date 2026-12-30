// Getting every JMB route from open data. The office uses it from Admin and the result waits to be sent; a driver
// uses it from the home page or More and the result stays on that phone.
import { h, icon, sheet, toast } from './ui.js';
import { app, render, PREVIEW } from './main.js';
import * as B from './data.js';
import { build, tools, pullLimits, mergeCams } from './sync.js';
import { AREA } from './tiles.js';

const clone = o => JSON.parse(JSON.stringify(o));
export function progress(title) {
  let stop = false, lock = null; const bar = h('i'), t = h('p', { role: 'status' }, 'Starting'); try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { lock = l; if (stop) free(); }, () => { }); } catch { } // a phone that goes to sleep stops half way
  const free = () => { try { lock && lock.release(); } catch { } lock = null; }, close = sheet(title, [h('div', { class: 'bar' }, bar), t, h('p', { class: 'hint' }, 'Keep this screen open until it finishes.'), h('button', { class: 'btn', onclick: () => { stop = true; t.textContent = 'Stopping'; } }, 'Stop')], { onclose: () => { stop = true; free(); } });
  return { log: (p, m) => { bar.style.width = Math.round(p * 100) + '%'; t.textContent = m; }, stop: () => stop, close };
}
export const bounds = () => { const b = AREA.slice(); for (const l of B.allLines(app.ds)) for (const p of l) { b[0] = Math.min(b[0], p[0] - .01); b[1] = Math.min(b[1], p[1] - .01); b[2] = Math.max(b[2], p[0] + .01); b[3] = Math.max(b[3], p[1] + .01); } return b; };
// A phone with no bridges on it fetches them by itself, without asking. They matter more than anything else in here.
let trying = false;
export async function quietLimits() {
  if (PREVIEW || trying || app.ds.hazards.length || !app.ds.routes.length) return; trying = true; const book = app.ds;
  try { const x = await pullLimits(tools(), bounds()); if (x && x.length && app.ds === book && !book.hazards.length) { book.hazards = x; if (x.cams) book.cams = mergeCams(book, x.cams); B.settle(book); await (app.draft ? B.saveDraft(book) : B.saveBook(book)); if (['home', 'ready', 'map'].includes(document.body.dataset.view)) render(true); } } catch (e) { console.warn('limits', e); } trying = false; if (!app.ds.hazards.length) setTimeout(quietLimits, 10 * 60e3);
}
export const missing = () => { const t = B.iso(new Date()); return app.ds.routes.filter(r => !r.hidden && B.stage(r, t) !== 'gone' && !B.ready(r)); };
// keep(ds) stores the result; done(summary) says what happened
export async function loadAll(keep, done) {
  if (PREVIEW) return sheet('Not in the preview', h('p', {}, 'The preview is sealed off from the internet, so it cannot fetch timetables. On its own web address this button loads all the JMB routes.')); const p = progress('Loading every JMB route');
  try { const { ds, summary } = await build(tools({ log: p.log, stop: p.stop }), clone(app.ds), bounds()); B.applyDivs(ds); await keep(ds); p.close(); render(); done(summary); }
  catch (e) { const st = p.stop(); p.close(); if (e.message !== 'Stopped') sheet('That did not finish', h('p', {}, `${e.message} Nothing has changed.`)); else if (st) toast('Stopped. Nothing has changed.'); }
}
// the driver's button
export const getAll = () => loadAll(async ds => { if (app.draft) { app.ds = ds; return B.saveDraft(ds); } ds.local = true; app.ds = ds; await B.saveBook(ds); }, s => {
  const left = missing().map(r => r.num); sheet('Routes loaded', [h('p', {}, `${app.ds.routes.filter(B.ready).length} routes are on this phone now, and they work with no signal.`), left.length ? h('p', {}, `No journeys were found for ${left.join(', ')} in the next four weeks.`) : null, s.limits == null ? h('p', { class: 'err' }, 'The bridge service was busy, so some bridges and limits may be missing. Try again later, and go by the road signs.') : null]);
});
export const getButton = main => h('button', { class: 'btn' + (main ? ' main' : ''), onclick: getAll }, icon('save', 22), app.ds.local ? 'Update all routes' : 'Get all routes');
