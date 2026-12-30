// The map itself: a starter road map that ships with the app, the full OpenStreetMap map when there is
// signal, and a saved copy of that full map for driving with no signal at all.
import { gunzipSync } from '../lib/fflate.js';
import { tileDb, kv } from './store.js';

const LIVE = 'https://tiles.openfreemap.org/planet/latest/'; // free, no key, OpenStreetMap data
export const AREA = [-4.42, 55.615, -3.68, 56.01];
const Z0 = 6, Z1 = 14;

let starter = null, starterP = null, deadUntil = globalThis.JMB_PREVIEW ? Infinity : 0;
export const state = { live: null }; // null = not tried, true / false = last result

async function loadStarter() {
  if (!starterP) starterP = (async () => {
    const at = f => new URL('../map/' + f, import.meta.url); let r = globalThis.JMB_PREVIEW ? null : await fetch(at('starter.bin')).catch(() => null), buf;
    if (r && r.ok) buf = await r.arrayBuffer(); else { r = await fetch(at('starter.json')); if (!r.ok) throw new Error('starter map ' + r.status); const s = atob((await r.json()).data); buf = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) buf[i] = s.charCodeAt(i); buf = buf.buffer; } // some hosts only pass on text files
    const n = new DataView(buf).getUint32(0, true);
    starter = { ...JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), bytes: new Uint8Array(buf, 4 + n) };
    return starter;
  })().catch(e => { starterP = null; throw e; });
  return starterP;
}
const pick = ([o, l]) => gunzipSync(starter.bytes.subarray(o, o + l));
const own = u8 => u8.buffer.byteLength === u8.byteLength ? u8.buffer : u8.slice().buffer;
function unpack(b) { const u = new Uint8Array(b); return u[0] === 0x1f && u[1] === 0x8b ? own(gunzipSync(u)) : b; }

async function squash(buf) {
  if (typeof CompressionStream === 'undefined') return buf;
  try { return await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); } catch { return buf; }
}
async function live(z, x, y, signal, wait = 9000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), wait);
  if (signal) signal.addEventListener('abort', () => c.abort(), { once: true });
  try {
    const r = await fetch(`${LIVE}${z}/${x}/${y}.pbf`, { signal: c.signal });
    if (r.status === 404 || r.status === 204) return new ArrayBuffer(0);
    if (!r.ok) throw new Error('map ' + r.status);
    return await r.arrayBuffer();
  } finally { clearTimeout(t); }
}

export async function getTile(z, x, y, signal) {
  const k = `${z}/${x}/${y}`, saved = await tileDb.get(k);
  if (saved) return unpack(saved);
  if (Date.now() > deadUntil && navigator.onLine !== false) {
    try {
      const b = await live(z, x, y, signal); state.live = true;
      squash(b).then(s => tileDb.set(k, s)).catch(() => { });
      return b;
    } catch (e) {
      if (signal && signal.aborted) throw e;
      state.live = false; deadUntil = Date.now() + 20000;
    }
  }
  await loadStarter();
  if (starter.tiles[k]) return own(pick(starter.tiles[k]));
  return null;
}

const NOGLYPH = f => { // an empty range, so a missing character never breaks a label
  const n = new TextEncoder().encode(f.name), r = new TextEncoder().encode(f.range);
  const inner = [10, n.length, ...n, 18, r.length, ...r]; return new Uint8Array([10, inner.length, ...inner]).buffer;
};
export function register(maplibregl) {
  maplibregl.addProtocol('jmb', async (req, abort) => {
    const p = decodeURIComponent(req.url.slice(6)).split('/');
    if (p[0] === 'font') {
      const name = p[1].split(',')[0], range = p[2].replace('.pbf', ''); await loadStarter();
      const g = starter.glyphs[`${name}/${range}`]; return { data: g ? own(pick(g)) : NOGLYPH({ name, range }) };
    }
    const d = await getTile(+p[1], +p[2], +p[3], abort && abort.signal);
    if (!d) throw new Error('no tile');
    return { data: d };
  });
}

// ---- keeping a full copy on the phone
const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z); };
export function wanted(lines = []) {
  const s = new Set(), add = (z, x, y) => s.add(`${z}/${x}/${y}`);
  const box = (b, a, c) => { for (let z = a; z <= c; z++) for (let x = tx(b[0], z); x <= tx(b[2], z); x++) for (let y = ty(b[3], z); y <= ty(b[1], z); y++) add(z, x, y); };
  box(AREA, Z0, Z1);
  for (const l of lines) { // any route that runs outside the usual area
    for (const p of l) if (p[0] < AREA[0] || p[0] > AREA[2] || p[1] < AREA[1] || p[1] > AREA[3]) box([p[0] - 0.015, p[1] - 0.009, p[0] + 0.015, p[1] + 0.009], 9, Z1);
  }
  return [...s];
}
export async function savedCount(list) { const have = new Set(await tileDb.keys()); return { have, missing: list.filter(k => !have.has(k)) }; }

export const job = { on: false, done: 0, total: 0, bytes: 0, error: '' };
export async function saveMap(lines, tick, fresh = false) {
  if (job.on) return; job.on = true; job.error = '';
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
    const list = wanted(lines), { missing } = fresh ? { missing: list } : await savedCount(list);
    missing.sort((a, b) => parseInt(a) - parseInt(b)); job.total = list.length; job.done = list.length - missing.length; job.bytes = 0; tick(job);
    let i = 0, fails = 0;
    const worker = async () => {
      while (i < missing.length && job.on) {
        const k = missing[i++], [z, x, y] = k.split('/').map(Number);
        try {
          const b = await live(z, x, y, null, 20000), s = await squash(b);
          if (!await tileDb.set(k, s)) throw new Error('full');
          job.bytes += s.byteLength; job.done++; fails = 0;
        } catch (e) {
          if (e.message === 'full') { job.error = 'This device is out of space.'; job.on = false; break; }
          if (++fails > 12) { job.error = 'Lost the internet part way. What it has so far is kept.'; job.on = false; break; }
          missing.push(k); await new Promise(r => setTimeout(r, 700));
        }
        if (job.done % 5 === 0 || job.done === job.total) tick(job);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (job.done >= job.total) await kv.set('mapSaved', { at: Date.now(), n: job.total });
  } finally { job.on = false; tick(job); }
}
export const stopSaving = () => { job.on = false; };
export async function forgetMap() { await tileDb.clear(); await kv.del('mapSaved'); }
