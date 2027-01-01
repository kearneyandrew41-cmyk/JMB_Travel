// Road signs for the map and the lists. Drawn here, so they are sharp on any screen and need no picture files.
// Sizes are the makers' own where they give them, rounded up. h, w and L in metres, t is the most it may weigh full.
export const BUSES = [
  { id: 'single', g: 'single', name: 'Single deck', say: 'single deck', h: 3.2, w: 2.55, t: 19, L: 12.9 },
  { id: 'double', g: 'double', name: 'Gemini', say: 'double deck', sub: 'Gemini or other two axle', h: 4.4, w: 2.55, t: 19.5, L: 11.5 },
  { id: 'evoseti', g: 'double', name: 'EvoSeti', say: 'EvoSeti', sub: 'EvoSeti, three axles', h: 4.35, w: 2.55, t: 24.75, L: 12.8 },
  { id: 'solo', g: 'solo', name: 'Optare Solo', say: 'Solo', h: 2.9, w: 2.5, t: 11.3, L: 10 },
  { id: 'mini', g: 'mini', name: 'Sprinter', say: 'Sprinter', h: 2.9, w: 2.2, t: 5.5, L: 7.4 },
  { id: 'levante', g: 'coach', name: 'Levante', say: 'Levante', sub: 'Levante', h: 3.7, w: 2.55, t: 26, L: 14.2 },
  { id: 'neoplan', g: 'coach', name: 'Neoplan', say: 'Neoplan', sub: 'Neoplan', h: 3.85, w: 2.55, t: 24, L: 13.9 },
  { id: 'sunsundegui', g: 'coach', name: 'Sunsundegui', say: 'Sunsundegui', sub: 'Sunsundegui', h: 3.7, w: 2.55, t: 19.5, L: 13.2 },
  { id: 'plaxton', g: 'coach', name: 'Plaxton Volvo', say: 'Plaxton', sub: 'Plaxton Volvo', h: 3.7, w: 2.55, t: 19.5, L: 12.8 },
  { id: 'coach', g: 'coach', name: 'Other coach', say: 'coach', sub: 'Another kind', h: 3.85, w: 2.55, t: 26, L: 14.2 },
];
export const ftin = m => { let i = Math.floor(m / 0.0254 + 0.05); return `${Math.floor(i / 12)}'${i % 12}"`; };
export const high = b => { const i = Math.ceil(b.h / 0.0254 - .35); return `${Math.floor(i / 12)}'${i % 12}"`; }; // a bus is rounded up, a bridge is rounded down
export const KIND = { h: 'Low bridge', w: 'Narrow road', g: 'Weight limit', c: 'Speed camera' };
export const camKind = c => ({ van: 'Camera van spot', avg: 'Average speed cameras' })[c.k] || 'Speed camera';

// Can this bus get through? 'no' = over the limit, 'tight' = inside the margin, 'ok' = clear, 'na' = lorries only
// `been`: the height of the tallest bus JMB has had through it, whatever the map says. That bus still gets told it is tight
export function check(hz, bus) {
  if (hz.t === 'c') return 'ok';
  if (hz.t === 'g') return hz.hgv || hz.soft ? 'na' : bus.t > hz.v ? 'no' : bus.t > hz.v - 0.5 ? 'tight' : 'ok';
  const need = hz.t === 'h' ? bus.h : bus.w, gap = hz.v - need;
  return gap <= 0 ? (hz.been >= need ? 'tight' : 'no') : gap < (hz.t === 'h' ? 0.15 : 0.1) ? 'tight' : 'ok';
}
export function label(hz) {
  if (hz.t === 'c') return hz.v ? `${hz.v} mph` : 'Limit not known';
  if (hz.t === 'g') return `${+hz.v.toFixed(1)} tonnes${hz.hgv ? ' (lorries only)' : hz.soft ? ' (lorry limit)' : ''}`;
  return `${hz.o || ftin(hz.v)} (${hz.v.toFixed(1)} m)`;
}

const FONT = '"Rubik","Arial Narrow",Arial,sans-serif';
export function draw(ctx, S, hz, level) { // S = size in pixels; level: ok, tight, no, na
  const c = S / 2, hot = level === 'no', R = S * 0.46; ctx.clearRect(0, 0, S, S); ctx.save();
  ctx.lineJoin = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (hz.t === 'n') { // notice: amber triangle
    ctx.beginPath(); ctx.moveTo(c, S * 0.07); ctx.lineTo(S * 0.95, S * 0.88); ctx.lineTo(S * 0.05, S * 0.88); ctx.closePath();
    ctx.fillStyle = '#ffc400'; ctx.strokeStyle = '#17120a'; ctx.lineWidth = S * 0.07; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#17120a'; ctx.font = `700 ${S * 0.52}px ${FONT}`; ctx.fillText('!', c, S * 0.62); ctx.restore(); return;
  }
  if (hz.t === 'c') { // speed camera: a yellow box with a camera on it and the limit underneath
    const rr = (x, y, w, h, q) => { ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q); ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath(); }, up = hz.v ? 0 : S * .14;
    rr(S * .06, S * .06, S * .88, S * .88, S * .17); ctx.fillStyle = '#17120a'; ctx.fill(); rr(S * .115, S * .115, S * .77, S * .77, S * .12); ctx.fillStyle = level === 'no' ? '#fff' : '#ffc400'; ctx.fill(); ctx.fillStyle = level === 'no' ? '#c40d1c' : '#17120a';
    rr(S * .24, S * .25 + up, S * .36, S * .24, S * .04); ctx.fill(); ctx.beginPath(); ctx.moveTo(S * .62, S * .33 + up); ctx.lineTo(S * .77, S * .26 + up); ctx.lineTo(S * .77, S * .48 + up); ctx.lineTo(S * .62, S * .41 + up); ctx.closePath(); ctx.fill(); if (hz.v) { ctx.font = `700 ${S * .32}px ${FONT}`; ctx.fillText(String(hz.v), c, S * .69); } ctx.restore(); return;
  }
  ctx.beginPath(); ctx.arc(c, c, R + S * 0.03, 0, 7); ctx.fillStyle = hot ? '#fff' : level === 'tight' ? '#ffc400' : '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.fillStyle = '#d3101f'; ctx.fill();
  if (!hot) { ctx.beginPath(); ctx.arc(c, c, R - S * 0.085, 0, 7); ctx.fillStyle = level === 'tight' ? '#fff3c4' : '#fff'; ctx.fill(); }
  const ink = hot ? '#fff' : '#111'; ctx.fillStyle = ink;
  const tri = (x, y, w, h, dir) => { ctx.beginPath(); if (dir === 'd') { ctx.moveTo(x - w, y); ctx.lineTo(x + w, y); ctx.lineTo(x, y + h); } if (dir === 'u') { ctx.moveTo(x - w, y); ctx.lineTo(x + w, y); ctx.lineTo(x, y - h); } if (dir === 'r') { ctx.moveTo(x, y - w); ctx.lineTo(x, y + w); ctx.lineTo(x + h, y); } if (dir === 'l') { ctx.moveTo(x, y - w); ctx.lineTo(x, y + w); ctx.lineTo(x - h, y); } ctx.closePath(); ctx.fill(); };
  const fit = (t, y, px, maxw) => { let f = px; do { ctx.font = `700 ${f}px ${FONT}`; f -= S * 0.01; } while (ctx.measureText(t).width > maxw && f > S * 0.1); ctx.fillText(t, c, y); };
  if (hz.t === 'h') {
    tri(c, S * 0.165, S * 0.085, S * 0.11, 'd'); tri(c, S * 0.835, S * 0.085, S * 0.11, 'u');
    fit(hz.o || ftin(hz.v), S * 0.44, S * 0.27, S * 0.7); fit(hz.v.toFixed(1) + 'm', S * 0.63, S * 0.165, S * 0.6);
  } else if (hz.t === 'w') {
    tri(S * 0.155, c, S * 0.085, S * 0.1, 'r'); tri(S * 0.845, c, S * 0.085, S * 0.1, 'l');
    fit(hz.o || ftin(hz.v), S * 0.42, S * 0.25, S * 0.5); fit(hz.v.toFixed(1) + 'm', S * 0.61, S * 0.17, S * 0.46);
  } else {
    const t = `${+hz.v.toFixed(1)}T`;
    if (hz.hgv) { // small lorry over the figure
      const y = S * 0.36, u = S * 0.05; ctx.fillRect(c - u * 3.6, y - u * 2, u * 4.6, u * 3); ctx.fillRect(c + u * 1.3, y - u, u * 2.2, u * 2);
      ctx.beginPath(); ctx.arc(c - u * 2.2, y + u * 1.5, u * .8, 0, 7); ctx.arc(c + u * 2.3, y + u * 1.5, u * .8, 0, 7); ctx.fill(); fit(t, S * 0.63, S * 0.25, S * 0.6);
    } else fit(t, S * 0.515, S * 0.34, S * 0.72);
  }
  ctx.restore();
}
export const iconId = (hz, level) => `sg|${hz.t}|${hz.v || 0}|${hz.o || ''}|${hz.hgv ? 1 : 0}|${level}`;
export function iconFrom(id) {
  const [, t, v, o, h, level] = id.split('|'), S = 104, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d', { willReadFrequently: true }); draw(x, S, { t, v: +v, o: o || undefined, hgv: h === '1' }, level); return x.getImageData(0, 0, S, S);
}
export function signEl(hz, level, px = 56) {
  const cv = document.createElement('canvas'), d = Math.min(3, window.devicePixelRatio || 1); cv.width = cv.height = Math.round(px * d); cv.style.cssText = `width:${px}px;height:${px}px;flex:none`;
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', hz.t === 'n' ? 'Notice' : `${KIND[hz.t]} ${label(hz)}`); draw(cv.getContext('2d'), cv.width, hz, level); return cv;
}

// OpenStreetMap writes limits in many ways: 4.4, "4.4 m", 14'6", 14-6, 7.5 t, 18000 kg
export function metres(s) {
  if (!s) return null; s = String(s).trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"');
  let m = s.match(/^(\d+)\s*(?:'|ft|feet)\s*-?\s*(\d+(?:\.\d+)?)?\s*(?:"|in|'')?/); if (m) return { v: (+m[1] + (+m[2] || 0) / 12) * 0.3048, o: `${m[1]}'${Math.round(+m[2] || 0)}"` };
  m = s.match(/^(\d+(?:\.\d+)?)\s*(m|cm)?$/); if (m) { const v = +m[1] * (m[2] === 'cm' ? 0.01 : 1); return { v }; }
  return null;
}
export function tonnes(s) {
  if (!s) return null; const m = String(s).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(t|tonnes?|kg|lt|st)?/); if (!m) return null;
  return +m[1] * (m[2] === 'kg' ? 0.001 : m[2] === 'lt' ? 1.016 : 1);
}
