// Everything the app remembers on this device. Falls back to memory if the browser refuses storage.
const NAME = 'jmb-driver';
let dbp = null;
const mem = { kv: new Map(), tiles: new Map() };

function open() {
  if (!dbp) dbp = new Promise(res => {
    let done = false; const end = v => { if (!done) { done = true; res(v); } };
    try {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('tiles'); };
      r.onsuccess = () => end(r.result); r.onerror = () => end(null); r.onblocked = () => end(null);
      setTimeout(() => end(null), 4000);
    } catch { end(null); }
  });
  return dbp;
}
async function run(store, mode, fn) {
  const db = await open(); if (!db) return undefined;
  return new Promise((res, rej) => {
    let out; const t = db.transaction(store, mode); const r = fn(t.objectStore(store));
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error || new Error('storage'));
  });
}
const table = name => ({
  async get(k) { try { const v = await run(name, 'readonly', s => s.get(k)); return v === undefined ? mem[name].get(k) : v; } catch { return mem[name].get(k); } },
  async set(k, v) { try { if (await open()) { await run(name, 'readwrite', s => s.put(v, k)); return true; } } catch (e) { mem[name].set(k, v); return false; } mem[name].set(k, v); return false; },
  async del(k) { mem[name].delete(k); try { await run(name, 'readwrite', s => s.delete(k)); } catch { } },
  async keys() { try { const v = await run(name, 'readonly', s => s.getAllKeys()); return v ? v.concat([...mem[name].keys()]) : [...mem[name].keys()]; } catch { return [...mem[name].keys()]; } },
  async clear() { mem[name].clear(); try { await run(name, 'readwrite', s => s.clear()); } catch { } },
});
export const kv = table('kv');
export const tileDb = table('tiles');

// small choices (bus type, text size, last route)
const PK = 'jmb-prefs'; let p = {};
try { p = JSON.parse(localStorage.getItem(PK) || '{}') || {}; } catch { }
export const prefs = {
  get: (k, d) => (k in p ? p[k] : d),
  set(k, v) { p[k] = v; try { localStorage.setItem(PK, JSON.stringify(p)); } catch { } },
  del(k) { delete p[k]; try { localStorage.setItem(PK, JSON.stringify(p)); } catch { } },
};
