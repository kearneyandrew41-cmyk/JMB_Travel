// Reads the lines out of one layer of a map tile, to find the name of the road after a turn.
export function readLines(buf, want) {
  const b = new Uint8Array(buf), td = new TextDecoder(); let i = 0;
  const vi = () => { let r = 0, s = 1, c; do { c = b[i++]; r += (c & 127) * s; s *= 128; } while (c > 127); return r; };
  const skip = t => { if (t === 0) vi(); else if (t === 1) i += 8; else if (t === 2) { const n = vi(); i += n; } else if (t === 5) i += 4; };
  const out = [];
  while (i < b.length) {
    const tag = vi(); if (tag >> 3 !== 3) { skip(tag & 7); continue; }
    const end = vi() + i; let name = '', extent = 4096; const feats = [], keys = [], vals = [];
    while (i < end) {
      const t = vi(), f = t >> 3;
      if (f === 1) { const n = vi(); name = td.decode(b.subarray(i, i + n)); i += n; if (name !== want) { i = end; break; } }
      else if (f === 2) { const n = vi(); feats.push([i, i + n]); i += n; }
      else if (f === 3) { const n = vi(); keys.push(td.decode(b.subarray(i, i + n))); i += n; }
      else if (f === 4) { const e = vi() + i; let v = null; while (i < e) { const k = vi(); if (k >> 3 === 1) { const n = vi(); v = td.decode(b.subarray(i, i + n)); i += n; } else if (k >> 3 >= 4) v = vi(); else skip(k & 7); } vals.push(v); }
      else if (f === 5) extent = vi(); else skip(t & 7);
    }
    if (name !== want) { i = end; continue; }
    for (const [a, z] of feats) {
      i = a; const props = {}, lines = []; let type = 0;
      while (i < z) {
        const t = vi(), f = t >> 3;
        if (f === 2) { const e = vi() + i; while (i < e) { const k = vi(), v = vi(); props[keys[k]] = vals[v]; } }
        else if (f === 3) type = vi();
        else if (f === 4) {
          const e = vi() + i; let x = 0, y = 0, cur = null;
          while (i < e) { const c = vi(), op = c & 7, n = c >> 3; if (op === 7) continue; for (let q = 0; q < n; q++) { const dx = vi(), dy = vi(); x += dx % 2 ? -(dx + 1) / 2 : dx / 2; y += dy % 2 ? -(dy + 1) / 2 : dy / 2; if (op === 1) { cur = []; lines.push(cur); } cur.push([x / extent, y / extent]); } }
        } else skip(t & 7);
      }
      if (type === 2) out.push({ props, lines });
    }
    i = end;
  }
  return out;
}
