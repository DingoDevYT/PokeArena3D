/* Voices (docs/improve/audio-audit.md §4.4, §4.5, §7.3; PLAN AU1 item 3): every sound that plays is a voice here.
   - caps: 32 at once (SFX 20, cries 4, UI 4, ambience 4), at most 3 of one file; a full pool steals its lowest-priority
     voice (UI 5 > KO, faint, Mega 4 > hit 3 > move 2 > attack shout 1 > ambience 0; the oldest of equals) with a 15 ms fade,
     or drops the newcomer if everything playing outranks it;
   - dedupe: the same file again from the same fighter within 35 ms merges into the voice already playing (+1.5 dB, at most
     +3) instead of stacking a comb-filtered copy (multi-hits, spread ticks, a netsync burst: audit F8). The other fighter's
     copy keeps its own voice and place (a mirror match's two send-out cries, both sides firing the same move);
   - one cry per side: a new cry fades that side's last one out in 60 ms;
   - space (audit §4.5): the listener is your Pokemon, facing the way the camera looks. A sound the sim placed at a fighter's
     x pans by its offset across the view (8 m to full, at most 0.65), falls off with distance (1 / (1 + 0.035 (d - 5))),
     loses its top end through the air (20 kHz -> 5 kHz between 15 and 45 m) and is 2 dB down and under 9 kHz behind you.
     A hit falls off to -3 dB at most (HIT_FLOOR): the hits you land happen at the foe, 17 m away in a typical exchange and
     44 m at the opening, and must stay clearly over the music there (audit §8: "hits clearly above the bed").
     Your own Pokemon's sounds sit centred and full. Voices longer than 0.6 s follow their fighter at 30 Hz.
   Every voice is mono and goes through a StereoPanner, so a centred voice keeps the loudness bank.ts measured. */
import type { Battle3D } from '../battle/battle3d';
import { ac, bus, db, CAL, type Cat } from './engine';

declare const TitleScene: object | undefined;

export type Pool = 'sfx' | 'cry' | 'ui' | 'amb';
const CAPS: Record<Pool, number> = { sfx: 20, cry: 4, ui: 4, amb: 4 };
/** an attack shout (fireMove's cry) sits this far under the other cries (audit §4.2: shouts -19 against send-outs' -15; the
 *  sim calls them only 0.8 dB apart), so a move's own sound stays in front of it */
const SHOUT_DB = -2.5;
/** the most distance takes off a hit (the 'hits' category: the hit sound and its thump) */
const HIT_FLOOR = db(-3);
const POOL: Record<Cat, Pool> = { hits: 'sfx', moves: 'sfx', status: 'sfx', cry: 'cry', ui: 'ui', amb: 'amb', stinger: 'ui' };

export interface Voice {
  id: number; src: string; cat: Cat; pool: Pool; prio: number;
  /** context time it started, and when it ends */
  t0: number; end: number;
  /** the fighter it belongs to (-1: none, not spatial) */
  side: number;
  /** linear gain before space: pre-gain x call volume x category, and the dedupe boost on top (dB) */
  base: number; boost: number;
  node: AudioScheduledSourceNode | null; el?: HTMLMediaElement;
  g: GainNode; pan: StereoPannerNode; lp: BiquadFilterNode | null;
  dead: boolean;
}
const active: Voice[] = [];
let nextId = 1;

type R3DLike = { battle?: Battle3D };
const r3d = () => (window as unknown as { R3D?: R3DLike }).R3D;

/** the battle shows a fight (its fighters are on screen) */
function view() {
  const b = r3d()?.battle;
  return b && b.ready && typeof B !== 'undefined' && B && b.mons.length === B.sides.length ? b : null;
}
/** the side the sim's x belongs to: the fighter within 2.5 px of it (a guest gets x rounded), else -1 */
export function sideAt(x: number | undefined | null) {
  if (x === undefined || x === null || !Number.isFinite(x) || typeof B === 'undefined' || !B?.sides || !view()) return -1;
  let best = -1, bd = 2.5;
  for (let i = 0; i < B.sides.length; i++) { const e = B.sides[i]?.ent; const d = e ? Math.abs(e.x - x) : 99; if (d <= bd) { bd = d; best = i; } }
  return best;
}
const out = { pan: 0, gain: 1, lp: 22000 };
/** where side's fighter sits for your ears: pan -1..1, gain, low-pass Hz (a hit's gain floored at HIT_FLOOR) */
export function spatial(side: number, cat?: Cat) {
  out.pan = 0; out.gain = 1; out.lp = 22000;
  const b = view();
  if (side < 0 || !b) return out;
  const me = b.mons[b.me], src = b.mons[side];
  if (!me || !src || src === me) return out;
  const L = me.root.position, P = src.root.position, yaw = b.camera.yaw;
  const dx = P.x - L.x, dz = P.z - L.z, d = Math.hypot(dx, dz);
  // camera right = (-cos yaw, 0, sin yaw), forward = (sin yaw, 0, cos yaw) (camera.ts)
  out.pan = Math.max(-1, Math.min(1, (dx * -Math.cos(yaw) + dz * Math.sin(yaw)) / 8)) * 0.65;
  out.gain = 1 / (1 + 0.035 * Math.max(0, d - 5));
  if (cat === 'hits') out.gain = Math.max(out.gain, HIT_FLOOR);
  out.lp = d < 15 ? 22000 : 20000 - 15000 * Math.min(1, (d - 15) / 30);
  if (dx * Math.sin(yaw) + dz * Math.cos(yaw) < -1) { out.gain *= db(-2); out.lp = Math.min(out.lp, 9000); }
  return out;
}
/** the title's CPU bout (and its first send-outs, before B.demo is set) */
export const demo = () => (typeof B !== 'undefined' && !!B?.demo) || (typeof TitleScene !== 'undefined' && typeof SCENE !== 'undefined' && SCENE === TitleScene);

/** priority from the file and how it is called (the same on a guest, which gets [src, vol, rate, x] only) */
export function classify(src: string, vol: number, rate: number): { cat: Cat; prio: number } {
  if (src.startsWith('synth:')) return src === 'synth:tick' ? { cat: 'ui', prio: 5 } : { cat: 'hits', prio: 3 };
  if (src.includes('assets/cry/')) {
    // attack shouts: fireMove's cry, pitched by the move (rate != 1) at 0.5 (send-out 0.55, faint 0.7, Mega 0.9)
    const shout = Math.abs(rate - 1) > 0.001 || Math.abs(vol - 0.5) < 0.001;
    return { cat: 'cry', prio: shout ? 1 : 4 };
  }
  const f = src.slice(src.lastIndexOf('/') + 1);
  if (src.includes('assets/music/')) return { cat: 'stinger', prio: 5 };
  if (/^_uiBlip\./.test(f)) return { cat: 'ui', prio: 5 };
  if (/^_hit(Super|Weak)?\./.test(f)) return { cat: 'hits', prio: 3 };
  if (/^_faint\./.test(f) || /^mega-evolve\./.test(f)) return { cat: f.startsWith('_') ? 'status' : 'moves', prio: 4 };
  if (/^_(brn|par|psn|frz|statUp|statDown|heal|recall)\./.test(f) || f === 'DUN_Sleep.ogg') return { cat: 'status', prio: 2 };
  return { cat: 'moves', prio: 2 };
}

function kill(v: Voice, fade: number) {
  if (v.dead) return;
  v.dead = true;
  const t = ac.currentTime;
  v.g.gain.cancelScheduledValues(t);
  v.g.gain.setValueAtTime(v.g.gain.value, t);
  v.g.gain.linearRampToValueAtTime(0, t + fade);
  try { v.node?.stop(t + fade + 0.01); } catch { /* already stopped */ }
  if (v.el) setTimeout(() => v.el!.pause(), (fade + 0.02) * 1000);
}
function sweep() {
  const t = ac.currentTime;
  for (let i = active.length - 1; i >= 0; i--) { const v = active[i]; if (v.dead || t > v.end + 0.05) { v.dead = true; active.splice(i, 1); } }
}

export interface StartOpts {
  src: string; vol: number; rate: number; x?: number;
  /** what plays: a decoded buffer (bank), a synth built for start time t (its envelope is scheduled from t), or a media
   *  element (the miss fallback) */
  buf?: AudioBuffer; synth?: (t: number) => { node: AudioScheduledSourceNode; out: AudioNode; dur: number }; el?: { el: HTMLMediaElement; in: AudioNode; dur: number };
  /** linear pre-gain of the file */
  pre: number;
  /** override the category from classify() (AUDIO.fx's bus option) */
  cat?: Cat; prio?: number;
  /** start this many seconds from now */
  at?: number;
  /** a fixed pan (-1..1) instead of a place: the director's ambience across the arena (no fighter, no distance) */
  pan?: number;
}

/** Start a voice. Returns it, or null when it was merged into one already playing or outranked by a full pool. */
export function start(o: StartOpts): Voice | null {
  sweep();
  const c = classify(o.src, o.vol, o.rate), cat = o.cat ?? c.cat, prio = o.prio ?? c.prio, pool = POOL[cat], t = ac.currentTime + Math.max(0, o.at ?? 0);
  // the title's bouts keep their attack shouts to themselves (PLAN AU2 item 10: the demo bus, shouts off)
  if (cat === 'cry' && prio === 1 && demo()) return null;
  const side = o.pan === undefined ? sideAt(o.x) : -1;
  // the same file again from the same fighter within 35 ms: one louder voice, not a stack (the other fighter's copy is its
  // own sound, in its own place)
  let same = 0, oldest: Voice | null = null, newest: Voice | null = null;
  for (const v of active) if (!v.dead && v.src === o.src) { same++; if (!oldest || v.t0 < oldest.t0) oldest = v; if (v.side === side && (!newest || v.t0 > newest.t0)) newest = v; }
  if (newest && Math.abs(t - newest.t0) < 0.035) {
    if (newest.boost < 3) { newest.boost = Math.min(3, newest.boost + 1.5); newest.g.gain.setTargetAtTime(newest.base * db(newest.boost) * spaceGain(newest), ac.currentTime, 0.005); }
    return null;
  }
  if (same >= 3 && oldest) kill(oldest, 0.015);
  // a full pool: steal its lowest-priority voice (oldest first), unless everything in it outranks this one
  let n = 0, victim: Voice | null = null;
  for (const v of active) if (!v.dead && v.pool === pool) { n++; if (!victim || v.prio < victim.prio || (v.prio === victim.prio && v.t0 < victim.t0)) victim = v; }
  if (n >= CAPS[pool]) { if (!victim || victim.prio > prio) return null; kill(victim, 0.015); }
  // one cry per side
  if (cat === 'cry' && side >= 0) for (const v of active) if (!v.dead && v.cat === 'cry' && v.side === side) kill(v, 0.06);

  const base = o.pre * Math.max(0, Math.min(4, o.vol)) * db(CAL[cat] + (cat === 'cry' && prio === 1 ? SHOUT_DB : 0));
  const sp = spatial(side, cat);
  const g = new GainNode(ac, { gain: base * sp.gain }), pan = new StereoPannerNode(ac, { pan: o.pan === undefined ? sp.pan : Math.max(-1, Math.min(1, o.pan)) });
  let lp: BiquadFilterNode | null = null;
  g.connect(pan);
  if (side >= 0) { lp = new BiquadFilterNode(ac, { type: 'lowpass', frequency: sp.lp, Q: 0.707 }); pan.connect(lp); }
  (lp ?? pan).connect(demo() && cat !== 'ui' ? bus.demo : bus[cat]);
  const v: Voice = { id: nextId++, src: o.src, cat, pool, prio, t0: t, end: t, side, base, boost: 0, node: null, g, pan, lp, dead: false };
  const rate = Math.max(0.25, Math.min(4, o.rate || 1));
  if (o.buf) {
    const s = new AudioBufferSourceNode(ac, { buffer: o.buf, playbackRate: rate });
    s.connect(g); s.start(t);
    v.node = s; v.end = t + o.buf.duration / rate;
  } else if (o.synth) {
    const s = o.synth(t);
    s.out.connect(g); s.node.start(t); s.node.stop(t + s.dur);
    v.node = s.node; v.end = t + s.dur;
  } else if (o.el) {
    o.el.in.connect(g);
    v.el = o.el.el; v.end = t + o.el.dur / rate;
  }
  const done = () => { v.dead = true; try { g.disconnect(); pan.disconnect(); lp?.disconnect(); } catch { /* gone */ } };
  if (v.node) v.node.onended = done;
  else if (v.el) v.el.addEventListener('ended', done, { once: true });
  active.push(v);
  return v;
}
function spaceGain(v: Voice) { return v.side >= 0 ? spatial(v.side, v.cat).gain : 1; }

let acc = 0;
/** every frame: voices longer than 0.6 s that belong to a fighter follow it, 30 times a second */
export function tick(dt: number) {
  acc += dt;
  if (acc < 1 / 30) return;
  acc = 0;
  sweep();
  const t = ac.currentTime;
  for (const v of active) {
    if (v.dead || v.side < 0 || v.end - v.t0 <= 0.6) continue;
    const sp = spatial(v.side, v.cat);
    v.pan.pan.setTargetAtTime(sp.pan, t, 0.03);
    v.g.gain.setTargetAtTime(v.base * db(v.boost) * sp.gain, t, 0.03);
    v.lp?.frequency.setTargetAtTime(sp.lp, t, 0.03);
  }
}

/** the pan a sound at sim x gets now (AUDIO.panFor) */
export const panAt = (x?: number) => spatial(sideAt(x)).pan;
/** what is playing (AUDIO.debug.voices()) */
export function list() {
  sweep();
  return active.filter((v) => !v.dead).map((v) => ({ id: v.id, src: v.src, cat: v.cat, prio: v.prio, side: v.side, pan: +v.pan.pan.value.toFixed(3), gain: +v.g.gain.value.toFixed(4), age: +(ac.currentTime - v.t0).toFixed(3), left: +(v.end - ac.currentTime).toFixed(3), boost: v.boost }));
}
export const count = () => { sweep(); return active.length; };
/** the director's per-frame look (no allocation): cries sounding (send-outs, faints: not attack shouts), and hit or move
 *  voices sounding above -20 dB (audit §4.3's density duck) */
const BUSY = { cries: 0, dense: 0 }, DENSE = db(-20);
export function busy() {
  const t = ac.currentTime;
  BUSY.cries = BUSY.dense = 0;
  for (const v of active) {
    if (v.dead || t < v.t0 || t > v.end) continue;
    if (v.cat === 'cry') { if (v.prio >= 4) BUSY.cries++; }
    else if ((v.cat === 'hits' || v.cat === 'moves') && v.g.gain.value >= DENSE) BUSY.dense++;
  }
  return BUSY;
}
/** stop everything (leaving the game, tests) */
export function stopAll(fade = 0.05) { for (const v of active) kill(v, fade); }
