// Spoken directions. The words are worked out here without making any noise, so they can be tested on their own; say() makes the noise.
import { prefs } from './store.js';

const Y = .9144, MI = 1609.344;
export const far = m => { const y = m / Y; if (m > MI * 1.4) return `${Math.round(m / MI * 2) / 2} miles`.replace('.5', ' and a half').replace(/^1 miles/, '1 mile'); if (m > MI * .88) return '1 mile'; if (m > MI * .62) return 'three quarters of a mile'; if (m > MI * .38) return 'half a mile'; if (m > MI * .235) return 'a quarter of a mile'; return `${Math.max(50, Math.round(y / 50) * 50)} yards`; };
// "A723" reads better as "A 7 2 3", and the map shortens some words
export const speak = n => String(n || '').replace(/\b([ABM])(\d+)(\(M\))?\b/g, (_, a, d, m) => `${a} ${d.length > 2 ? d.split('').join(' ') : d}${m ? ' M' : ''}`).replace(/\bRd\b/g, 'Road').replace(/(\w) St\b\.?/g, '$1 Street').replace(/\bAve?\b/g, 'Avenue').replace(/\bCres\b/g, 'Crescent').replace(/\bSt\b\.?/g, 'Saint').replace(/;.*$/, '');
const nth = n => ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'][n] || `number ${n}`;
export function order(t) { // one turn in words
  const nm = speak(t.name), into = nm ? (t.stay ? `, staying on ${nm}` : `, ${/^[AMB] \d/.test(nm) ? 'onto the' : 'into'} ${nm}`) : '';
  if (t.n) return `at the roundabout, take the ${nth(t.n)} exit${into}`;
  const k = { l: 'turn left', r: 'turn right', sl: 'keep left', sr: 'keep right', hl: 'turn sharp left', hr: 'turn sharp right', u: 'turn round when it is safe', rl: 'at the roundabout, turn left', rs: 'at the roundabout, go straight on', rr: 'at the roundabout, turn right', ru: t.back ? 'at the roundabout, go right round and back the way you came' : 'at the roundabout, go nearly all the way round' }[t.k];
  if (t.k === 'm') return `join the ${nm || 'motorway'}`; if (t.k === 'x') return `leave here${nm ? ` for ${/^[AMB] \d/.test(nm) ? 'the ' : ''}${nm}` : ''}`; return k ? k + into : '';
}
const Cap = s => s[0].toUpperCase() + s.slice(1);

// Give it what the driving screen knows, several times a second; it gives back what to say now, or nothing.
export class Talker {
  constructor({ div = null, practice = false, dead = false } = {}) { this.dead = dead; this.said = new Set(); this.div = div; this.practice = practice; this.off = 0; this.s = null; }
  once(k) { if (this.said.has(k)) return false; this.said.add(k); return true; }
  // i: Drive.info(), d: the Drive, re: what the search for a way back is saying, now: milliseconds
  next(i, d, re = '', now = Date.now()) {
    if (d.reverse || d.paused) return null; if (this.s != null && d.on && d.s < this.s - 60) this.said.clear(); if (d.on) this.s = d.s; const v = Math.max(d.v, 4), fast = this.practice ? Math.max(1, d.rate || 1) : 1;
    if (i.finished) return this.once('end') ? { t: this.dead ? 'You have arrived.' : 'End of the route.', p: 1 } : null;
    const w = i.warn; if (w && w.level !== 'na' && w.level !== 'ok' && i.warnIn < Math.max(350, v * 22) && this.once(`w${w.t}${w.v}${w.p}`)) return { t: `${w.level === 'no' ? 'Warning. ' : 'Careful. '}${{ no: { h: 'Low bridge ahead, too low for this bus', w: 'Narrow road ahead, too narrow for this bus', g: 'Weight limit ahead. This bus is too heavy' }, tight: { h: 'Low bridge ahead, very tight', w: 'Narrow road ahead, very tight', g: 'Weight limit ahead' } }[w.level][w.t]}. ${Cap(far(i.warnIn))}.`, p: 2 };
    const c = i.cam; if (c && i.camIn < Math.max(260, v * 18) && (i.turnIn == null || !i.turn || i.turnIn > Math.max(90, v * 9) || i.camIn < 90) && this.once(`c${c.z || c.p}`)) return { t: `${{ van: 'Camera vans use this road', avg: 'Average speed cameras here' }[c.k] || `Speed camera in ${far(i.camIn)}`}.${c.v ? ` The limit is ${c.v}.` : ''}`, p: 1 };
    if (i.on) {
      if (this.off) { const was = this.off; this.off = 0; for (const k of [...this.said]) if (k[0] === 'd') this.said.delete(k); if (was > 1) return { t: 'Back on the route.', p: 1 }; }
      const D = this.div; if (D && D.a != null) { if (this.once('div0')) return { t: `There is a diversion on this route today.${D.why ? ` ${speak(D.why)}.` : ''}`, p: 1 }; if (d.s > D.a - Math.max(300, v * 20) && d.s < D.a && this.once('div1')) return { t: 'Diversion coming up. Do not go your usual way.', p: 1 }; if (d.s > D.b + 10 && d.s < D.b + 300 && this.once('div2')) return { t: 'End of the diversion. Back on the normal route.', p: 0 }; }
      return this.turn(i.turn, i.turnIn, i.then, 'r', v, fast);
    }
    if (!i.joined) return i.way ? this.turn(i.way.turn, i.way.turnIn, i.way.then, 'd' + this.leg(d.way), v, fast) : null;
    if (!this.off) { this.off = 1; this.at = now; return null; } if (this.off === 1 && now - this.at > 1500) { this.off = 2; return { t: 'You are off the route.', p: 1 }; } if (this.off < 2) return null;
    if (i.way) { const g = this.leg(d.way), first = this.once('d0' + g), t = this.turn(i.way.turn, i.way.turnIn, i.way.then, 'd' + g, v, fast); if (first) return { t: `Here is the way back.${t ? ' ' + t.t : ' Carry straight on.'}`, p: 1 }; return t; }
    if (re && !/^Finding/.test(re) && this.once('d?' + re)) return { t: re.replace('so it will not guess a way back', 'so I will not guess a way back'), p: 1 }; return null;
  }
  leg(w) { if (this.w !== w) { this.w = w; this.g = (this.g || 0) + 1; } return this.g; }
  turn(t, m, then, pre, v, fast) {
    if (!t || t.k === 's' || m == null) return null; const o = order(t); if (!o) return null; const k = pre + Math.round(t.s), big = /^[mx]$/.test(t.k) || v > 20, near = Math.max(45, v * 4.5) * Math.min(2, fast), early = (big ? 805 : v > 11 ? 320 : 185) * (fast > 2 ? 1.5 : 1);
    const and = then && then.k !== 's' && order(then) ? `, then ${order(then).split(',')[0] === 'at the roundabout' ? order(then).split(',').slice(0, 2).join(',') : order(then).split(',')[0]}` : '';
    if (m <= near) { this.said.add(k + 'a'); return m > -5 && this.once(k + 'b') ? { t: Cap(o) + and + '.', p: 1 } : null; }
    if (fast < 5 && m <= early && m > near + v * 5 && this.once(k + 'a')) return { t: `In ${far(m)}, ${o}.`, p: 0 }; return null;
  }
}

// ---- the noise
const S = () => window.speechSynthesis; let voice = null, ready = false, busy = 0;
export const canTalk = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
export const talking = () => canTalk() && prefs.get('voice', true);
export function setTalking(on) { prefs.set('voice', !!on); if (!on) hush(); }
export function hush() { try { S().cancel(); } catch { } busy = 0; }
function pick() { const l = S().getVoices().filter(v => /^en[-_]/i.test(v.lang)), gb = l.filter(v => /GB/i.test(v.lang)); return voice = gb.find(v => v.localService && v.default) || gb.find(v => v.localService) || gb[0] || l.find(v => v.localService) || l[0] || null; }
export function wake() { // phones only allow speech once somebody has tapped the screen
  if (!canTalk() || ready) return; ready = true; try { pick(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; S().speak(u); } catch { }
}
// p: 0 can be dropped, 1 replaces whatever is being said, 2 is a warning and is never cut short
export function say(x) {
  if (!x || !talking()) return; const now = Date.now(); if (now < busy && (busyP === 2 || x.p === 0)) { if (x.p === 0) return; } else if (S().speaking) hush(); if (!voice) pick();
  const u = new SpeechSynthesisUtterance(x.t); if (voice) u.voice = voice; u.lang = voice ? voice.lang : 'en-GB'; u.rate = 1; u.volume = 1; busyP = x.p; busy = now + 900 + x.t.length * 65; u.onend = () => { busy = 0; }; keep = u; setTimeout(() => { try { S().resume(); S().speak(u); } catch { } }, 70);
}
let busyP = 0, keep = null; // held on to, or some browsers forget to finish
if (canTalk()) { try { S().addEventListener && S().addEventListener('voiceschanged', pick); } catch { } addEventListener('click', wake, { capture: true, once: true }); }
