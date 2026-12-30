// A poster for the depot wall: scan the code, get the app. Drawn as a picture so it can be printed or sent.
import { qrcode } from '../lib/qrcode.js';

export async function poster(url) {
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), show = 'Rubik, "Arial Rounded MT Bold", sans-serif', text = '"Atkinson Hyperlegible Next", Verdana, sans-serif';
  try { await Promise.all([`500 100px ${show}`, `italic 900 60px ${show}`, `650 50px ${text}`].map(f => document.fonts.load(f, 'JMB Driver'))); } catch { }
  const fit = (t, f, s, max) => { do { x.font = f.replace('$', s); s -= 2; } while (x.measureText(t).width > max && s > 18); }, say = (t, px, y) => x.fillText(t, px, y);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#050505'; x.fillRect(0, 0, W, 300); let p = 0; for (const [k, w] of [['#652d92', .42], ['#f852a2', .08], ['#fb96ca', .04], ['#b4ce49', .06], ['#32b44a', .4]]) { x.fillStyle = k; x.fillRect(p * W, 300, w * W + 1, 24); p += w; }
  x.fillStyle = '#fdf8e8'; x.textBaseline = 'alphabetic'; x.font = `500 128px ${show}`; say('JMB Driver', 84, 170); x.fillStyle = '#d9d4c4'; x.font = `500 50px ${text}`; say('The route satnav for our buses', 88, 244);
  const img = new Image(); img.src = new URL('../icons/logo.png', import.meta.url).href; try { await img.decode(); x.drawImage(img, W - 84 - 400, 376, 400, 400 * 279 / 640); } catch { }
  x.fillStyle = '#1b1026'; x.font = `500 74px ${show}`; say('Get it on', 84, 450); say('your phone', 84, 534);
  const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(), S = Math.floor(660 / n), w = S * n, ox = Math.round((W - w) / 2), oy = 586; x.fillStyle = '#000'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(ox + k * S, oy + r * S, S, S);
  const Y = oy + w + 84; [['1', 'Point your phone camera at the code'], ['2', 'Tap the link that pops up'], ['3', 'Follow the steps on the screen']].forEach(([a, t], i) => { const y = Y + i * 78; x.fillStyle = '#14692b'; x.beginPath(); x.arc(118, y - 16, 32, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = `800 40px ${text}`; x.textAlign = 'center'; say(a, 118, y - 1); x.textAlign = 'left'; x.fillStyle = '#1b1026'; fit(t, `650 $px ${text}`, 50, W - 270); say(t, 176, y); });
  x.fillStyle = '#574e60'; const u = url.replace(/^https?:\/\//, '').replace(/\/$/, ''); fit(u, `500 $px ${text}`, 42, W - 168); say(u, 84, Y + 246);
  x.fillStyle = '#32b44a'; x.fillRect(0, H - 128, W, 128); const g = [[84, '#fb96ca'], [104, '#f852a2'], [130, '#652d92']]; g.forEach(([l, k], i) => { x.fillStyle = k; x.beginPath(); x.moveTo(l + 34, H - 108); x.lineTo(W - 84 + (i === 2 ? 0 : -40), H - 108); x.lineTo(W - 118 + (i === 2 ? 0 : -40), H - 20); x.lineTo(l, H - 20); x.fill(); });
  x.fillStyle = '#fff'; fit('Free for iPhone, Android, PC and Mac', `italic 900 $px ${show}`, 50, W - 380); x.textAlign = 'center'; say('Free for iPhone, Android, PC and Mac', W / 2 + 26, H - 46); return c;
}
