// Small building blocks for the screens
export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, at = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); return e;
}
export const fill = (el, ...kids) => { el.replaceChildren(...kids.flat(9).filter(c => c != null && c !== false).map(c => c.nodeType ? c : document.createTextNode(c))); return el; };

const P = {
  share: 'M8.500 9.500H6v11h12v-11h-2.500M12 15V3.500M8 7.200L12 3.200l4 4', addhome: 'M6.500 3.500h11a3 3 0 013 3v11a3 3 0 01-3 3h-11a3 3 0 01-3-3v-11a3 3 0 013-3zM12 8v8M8 12h8', dots: 'M5 12h.02M12 12h.02M19 12h.02', dotsv: 'M12 5v.02M12 12v.02M12 19v.02',
  down: 'M5 9l7 7 7-7', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', left: 'M20 12H5M11 6l-6 6 6 6', right: 'M4 12h15M13 6l6 6-6 6', swap: 'M7 4v15M3.5 15.5L7 19l3.5-3.5M17 20V5M13.5 8.5L17 5l3.5 3.5',
  bus: 'M5 17V6.5C5 4.6 8 4 12 4s7 .6 7 2.5V17M5 12h14M4 17h16v1.5H4zM7 18.500v2M17 18.500v2M8 15h.01M16 15h.01', map: 'M9 4L3.500 6.500v13L9 17l6 3 5.500-2.500v-13L15 7 9 4zM9 4v13M15 7v13', more: 'M4 7h16M4 12h16M4 17h16', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9L12 3zM4 7.500l8 4.500 8-4.500M12 12v9', here: 'M12 3l7 17-7-4-7 4 7-17z', search: 'M10.500 17a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM15.500 15.500L20 20', x: 'M6 6l12 12M18 6L6 18', stop: 'M7 7h10v10H7z', play: 'M8 5.500v13l10.500-6.500L8 5.500z', pause: 'M8 6v12M16 6v12', list: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01',
  save: 'M12 4v11M7 10.500l5 5 5-5M5 20h14', check: 'M5 12.500l4.500 4.500L19 7.500', warn: 'M12 4l9 16H3L12 4zM12 10v4.500M12 17.200v.1', sun: 'M12 16.500a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400', moon: 'M19.500 14.500A8 8 0 119.500 4.500a6.500 6.500 0 0010 10z',
  phone: 'M8 3h8a1.500 1.500 0 011.500 1.500v15A1.500 1.500 0 0116 21H8a1.500 1.500 0 01-1.500-1.500v-15A1.500 1.500 0 018 3zM11 18h2', lock: 'M6.500 11h11v9h-11zM8.500 11V8a3.500 3.500 0 017 0v3', send: 'M4 12l16-7-6 15-3-6-7-2z', pen: 'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3', trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13', undo: 'M9 7L4.500 11.500 9 16M4.500 11.500H14a5 5 0 010 10h-2', rec: 'M12 17a5 5 0 100-10 5 5 0 000 10z', refresh: 'M19 8a8 8 0 10.900 6M19.500 3.500V8H15', copy: 'M8 8h11v12H8zM5 16V4h11', info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.500M12 7.600v.1', clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5.500l3.500 2', sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4zM15.500 9a4 4 0 010 6M18 6.500a7.500 7.500 0 010 11', mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4zM16 9.500l5 5M21 9.500l-5 5', skip: 'M5 6v12l8-6-8-6zM17 6v12', skipback: 'M19 6v12l-8-6 8-6zM7 6v12', rewind: 'M12 6v12l-8-6 8-6zM20.500 6v12l-8-6 8-6z', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 100-6 3 3 0 000 6z', road: 'M8 3L4 21M16 3l4 18M12 4v3M12 10.500v3M12 17v3', height: 'M5 3h14M5 21h14M12 6v12M8.500 9.500L12 6l3.500 3.500M8.500 14.500L12 18l3.500-3.500',
};
export function icon(n, size = 28, sw = 2.3) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true'); s.classList.add('ic'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[n] || P.info); p.setAttribute('fill', n === 'here' || n === 'play' || n === 'rec' || n === 'stop' ? 'currentColor' : 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', sw); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); s.append(p); return s; }

// The big turn arrows. Drawn as a shaft plus a head, like a road sign.
const T = {
  s: ['M32 58V16', [32, 6, 0]], l: ['M42 58V34a10 10 0 00-10-10H20', [9, 24, -90]], r: ['M22 58V34a10 10 0 0110-10h12', [55, 24, 90]], sl: ['M36 58V40L23 23', [16, 13, -40]], sr: ['M28 58V40l13-17', [48, 13, 40]],
  hl: ['M44 58V18a8 8 0 00-14-5L21 38', [17, 50, -160]], hr: ['M20 58V18a8 8 0 0114-5l9 25', [47, 50, 160]], u: ['M46 58V24a13 13 0 00-26 0v16', [20, 52, 180]],
};
export function turnIcon(k, size = 64) {
  const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'); s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  const add = (t, a) => { const e = document.createElementNS(N, t); for (const q in a) e.setAttribute(q, a[q]); s.append(e); }, line = (d, o = 1) => add('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 8, 'stroke-linejoin': 'round', 'stroke-linecap': 'butt', opacity: o }), head = ([x, y, r]) => add('path', { d: 'M0 0L13 17H-13Z', transform: `translate(${x} ${y}) rotate(${r})`, fill: 'currentColor' });
  if (k && k.length === 2 && k[0] === 'r' && 'lrsu'.includes(k[1])) { // roundabout, clockwise from the bottom
    const c = [32, 31], R = 13, end = { l: 180, s: 270, r: 0, u: 60 }[k[1]], pt = (a, q) => [c[0] + q * Math.cos(a * Math.PI / 180), c[1] + q * Math.sin(a * Math.PI / 180)];
    add('circle', { cx: c[0], cy: c[1], r: R, fill: 'none', stroke: 'currentColor', 'stroke-width': 8, opacity: .32 }); const a = pt(90, R), b = pt(end, R), span = (end - 90 + 360) % 360; line(`M32 62V${a[1]}`); line(`M${a} A${R} ${R} 0 ${span > 180 ? 1 : 0} 1 ${b}`); const o = pt(end, R + 5), tip = pt(end, R + 18); line(`M${b}L${o}`); head([tip[0], tip[1], end + 90]); return s;
  }
  if (k === 'm') { line('M22 58V40l10-12V16'); head([32, 5, 0]); line('M42 58V12', .32); return s; } if (k === 'x') { line('M38 58V6', .32); line('M38 58V44L25 28'); head([17, 17, -40]); return s; }
  const t = T[k] || T.s; line(t[0]); head(t[1]); return s;
}
export const turnText = { l: 'Turn left', r: 'Turn right', sl: 'Keep left', sr: 'Keep right', hl: 'Sharp left', hr: 'Sharp right', u: 'Turn round', rl: 'Roundabout, go left', rs: 'Roundabout, straight on', rr: 'Roundabout, go right', ru: 'Roundabout, back the way', m: 'Join', x: 'Leave for', s: 'Straight on' };

let tt; export function toast(msg, ms = 3800) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }

// A panel that slides over the screen. Returns a close function.
export function sheet(title, body, { wide = false, onclose } = {}) {
  const prev = document.activeElement, root = h('div', { class: 'sheet-back' }), close = v => { if (!root.isConnected) return; root.remove(); document.removeEventListener('keydown', key); if (prev && prev.isConnected) prev.focus({ preventScroll: true }); if (onclose) onclose(v); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; const box = h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button', { class: 'round', 'aria-label': 'Close', onclick: () => close() }, icon('x'))), h('div', { class: 'sheet-body' }, body));
  root.append(box); root.addEventListener('click', e => { if (e.target === root) close(); }); document.addEventListener('keydown', key); document.body.append(root); const f = box.querySelector('button'); f && f.focus({ preventScroll: true }); return close;
}
export const ask = (title, text, yes, no = 'Cancel', danger = false) => new Promise(res => { let ans = false; const close = sheet(title, [h('p', {}, text), h('div', { class: 'row' }, h('button', { class: 'btn ' + (danger ? 'bad' : 'main'), onclick: () => { ans = true; close(); } }, yes), h('button', { class: 'btn', onclick: () => close() }, no))], { onclose: () => res(ans) }); });
export const seg = (name, opts, val, on) => { const w = h('div', { class: 'seg', role: 'group', 'aria-label': name }); for (const [v, t, s] of opts) w.append(h('button', { type: 'button', 'aria-pressed': String(v === val), onclick: e => { w.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); on(v); } }, h('b', {}, t), s ? h('small', {}, s) : null)); return w; };
export const field = (label, el, hint) => { el.id = el.id || 'f' + Math.random().toString(36).slice(2, 8); return h('div', { class: 'field' }, h('label', { for: el.id }, label), el, hint ? h('small', {}, hint) : null); };
export function download(name, text, type = 'application/json') { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
// routes run for SPT carry an orange streak; everything else is JMB's own and stays in JMB colours
const SPT = new Set(['13', '19A', '31B', '93', '193', '147', '226', '247', '329', '399', '447', '447A']);
export const plate = (num, cls = '') => h('span', { class: `plate ${/^x/i.test(num) ? 'fast' : SPT.has(String(num).toUpperCase()) ? 'spt' : ''} ${String(num).length > (/old/.test(cls) ? 2 : 3) ? 'long' : ''} ${cls}` }, h('b', {}, num));
