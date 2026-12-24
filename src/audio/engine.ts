/* The audio engine (docs/improve/audio-audit.md §4.1, §4.2, §4.8, §7.1; docs/improve/PLAN.md AU1 item 1): one AudioContext,
   the bus graph, the master limiter, the music duck and low-pass, the slider law, AUDIO.vol checked every frame and the
   gesture unlock. bank.ts decodes into it, voices.ts plays into its buses, music.ts plays into its music input.

     voice (mono) -> gain -> StereoPanner -> [low-pass] -> hits | moves | status | demo -> sfx ┐
                                                        cry | ui | amb | stinger ───────────┼-> master -> limiter -> trim
     music tracks (stereo) -> duck -> low-pass -> music ─────────────────────────────────────┘     -> safety clip -> out

   Levels (audit §4.2), at default sliders, are set by CAL: every sound file carries a pre-gain to a momentary-loudness
   maximum of -10 LUFS on its mono downmix (src/data/audio-meta.json), so a category's constant places all of its files at
   once; music tracks are trimmed to -14 LUFS integrated (src/data/music.json) and the music bus puts the bed at -23. */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const ZS: { bus?: AudioNode } | undefined; // za-theme.js K2: the UI sound bus, when that lands

export type Cat = 'hits' | 'moves' | 'status' | 'cry' | 'ui' | 'amb' | 'stinger';

export const db = (d: number) => (d <= -90 ? 0 : 10 ** (d / 20));
/** the slider law (audit §4.8): 0..1 (a 0-10 meter / 10) -> 30 log10(v) dB, so 0.5 is -9 dB and 0.7 is -4.6 dB; 0 is silent */
export const slider = (v: number) => (v <= 0 ? 0 : db(30 * Math.log10(Math.min(1, v))));
/** the defaults a missing or broken AUDIO.vol value falls back to (audit §4.8); cries follow SFX until they have their own */
export const VOL_DEFAULT = { master: 1, music: 0.7, sfx: 0.8 };

/** dB per category at default sliders, for a file pre-gained to M max -10 LUFS and played at its usual call volume, tuned
 *  with the meter on 60 s CPU fights (audit §8). Hits sit at the audit's level (§4.2: a tier-2 hit M max -15 at your own
 *  Pokemon; -18 / -15 / -13 / -12 by tier, hooks.ts) and lose at most 3 dB to distance (voices.ts HIT_FLOOR), so the hits you
 *  land on the foe stay about 4-5 LU over the -23 bed from 17 to 44 m (a tier-2 hit there measured M max -17.2 to -18.1).
 *  The rest of the fight sits 2.5 dB under the audit's starting points (moves at 0.8 on M max -14, status -17, send-out
 *  cries -15): two hard CPUs keep several long move sounds going at once, and at those levels the limiter pulled > 1 dB 40%
 *  of the time. So moves -16.5, status -19.5, send-out cries -18.5 (faint -16.5; attack shouts -22: voices.ts SHOUT_DB).
 *  Measured so (Shore and Tower, 60 s each): the mix -13.8 / -14.1 LUFS, true peak -1.8 / -1.7 dBTP, the limiter > 1 dB in
 *  18% of frames. The UI blip stays at -20 (it has to read over a fight). */
export const CAL: Record<Cat, number> = { hits: -2.1, moves: -1.7, status: -2.2, cry: -0.5, ui: -0.7, amb: 0, stinger: 0 };
/** music: tracks trimmed to -14 LUFS, then this, then the slider (0.7: -4.6 dB) puts the bed at -23 LUFS (the audit's -22 ±2,
 *  a dB down so the hits clear it without raising the peaks the limiter has to catch) */
export const MUSIC_REF = -14, MUSIC_CAL = -4.4;
/** the title demo's battle sounds (audit F8): this far under a real fight */
export const DEMO_DB = -12;
/** the master limiter (PLAN AU1): -3 dB threshold, hard knee, 20:1, 2 ms attack, 120 ms release */
const LIM = { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.12 };

export let ac: AudioContext;
/** the buses voices and tracks connect to */
export const bus = {} as Record<'sfx' | 'hits' | 'moves' | 'status' | 'demo' | 'cry' | 'ui' | 'amb' | 'stinger' | 'master', GainNode>;
/** music: tracks connect to musicIn (the duck), then the low-pass, then the music bus */
export let musicIn: GainNode;
let musicLP: BiquadFilterNode;
let musicBus: GainNode;
/** after the limiter: the engine's output (a recorder for measurements taps it here, as does music for a stem) */
export let out: GainNode;
export let limiter: DynamicsCompressorNode;
export let musicOut: GainNode;

/** AUDIO.vol, validated (finite, 0..1; a numeric string is read as its number, anything else falls back to the default) */
export const vol = { master: 1, music: VOL_DEFAULT.music, sfx: VOL_DEFAULT.sfx, cry: VOL_DEFAULT.sfx };

export function initEngine() {
  const A = AUDIO as any;
  // one context for the whole game: K2's (za-theme.js) if it made one first, else ours, published for it to share
  ac = A.ac instanceof AudioContext ? A.ac : new AudioContext({ latencyHint: 'interactive' });
  A.ac = ac;
  const g = (to: AudioNode, gain = 1) => { const n = new GainNode(ac, { gain }); n.connect(to); return n; };
  out = new GainNode(ac);
  out.connect(ac.destination);
  limiter = new DynamicsCompressorNode(ac, LIM);
  // the Web Audio compressor adds makeup gain of its own (spec: (1 / curve(1))^0.6, +1.7 dB here): taken back off, so quiet
  // passages play at unity. Its detector needs ~2 ms to catch a hard transient, so a safety clipper follows: straight up to
  // -3 dBFS, then a tanh knee to a -1.2 dBFS ceiling (4x oversampled), so the output's true peak stays under -1 dBTP
  const makeup = Math.pow(1 / db(LIM.threshold - LIM.threshold / LIM.ratio), 0.6);
  const N = 2049, curve = new Float32Array(N), a = db(-3), c = db(-1.2);
  for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, m = Math.abs(x); curve[i] = m <= a ? x : Math.sign(x) * (a + (c - a) * Math.tanh((m - a) / (c - a))); }
  const clip = new WaveShaperNode(ac, { curve, oversample: '4x' });
  clip.connect(out);
  limiter.connect(g(clip, 1 / makeup));
  bus.master = g(limiter);
  bus.sfx = g(bus.master);
  bus.hits = g(bus.sfx); bus.moves = g(bus.sfx); bus.status = g(bus.sfx); bus.demo = g(bus.sfx, db(DEMO_DB));
  bus.cry = g(bus.master); bus.ui = g(bus.master); bus.amb = g(bus.master); bus.stinger = g(bus.master);
  musicBus = g(bus.master);
  musicOut = musicBus;
  musicLP = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 22000, Q: 0.707 });
  musicLP.connect(musicBus);
  musicIn = g(musicLP);
  adoptUiBus();
  // the gesture unlock: browsers start the context suspended until the page gets a click, key or touch (a gamepad press
  // isn't one: AUDIO.locked tells the title to ask for one, audit F9)
  const unlock = () => { if (ac.state === 'suspended') ac.resume().catch(() => {}); };
  for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchend']) addEventListener(ev, unlock, true);
  tick();
}

/** the context can't play yet (no click, key or touch on the page so far) */
export const locked = () => !ac || ac.state !== 'running';

// ---- volume: AUDIO.vol is read every frame (?mute reassigns the whole object; Settings writes it; STORE may hold junk)
function fix(v: any, k: string, d: number) {
  let x = v[k];
  if (typeof x === 'string' && x.trim() !== '') x = Number(x);
  x = typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d;
  if (v[k] !== x) v[k] = x;
  return x as number;
}
function readVol() {
  const A = AUDIO as any;
  if (!A.vol || typeof A.vol !== 'object') A.vol = { ...VOL_DEFAULT };
  const v = A.vol;
  vol.master = fix(v, 'master', VOL_DEFAULT.master);
  vol.music = fix(v, 'music', VOL_DEFAULT.music);
  vol.sfx = fix(v, 'sfx', VOL_DEFAULT.sfx);
  vol.cry = v.cry === undefined ? vol.sfx : fix(v, 'cry', vol.sfx);
}
const set = (n: GainNode, v: number, tc = 0.03) => {
  const o = n as GainNode & { _v?: number };
  if (o._v !== undefined && Math.abs(o._v - v) < 1e-5) return;
  if (o._v === undefined) n.gain.value = v; else n.gain.setTargetAtTime(v, ac.currentTime, tc);
  o._v = v;
};

/** every frame (install.ts runs it after PRE_UPDATE): the sliders onto the buses, K2's UI bus adopted when it appears */
export function tick() {
  readVol();
  const sfx = slider(vol.sfx);
  set(bus.master, muted ? 0 : slider(vol.master));
  set(bus.sfx, sfx); set(bus.ui, sfx); set(bus.amb, sfx);
  set(bus.cry, slider(vol.cry));
  set(musicBus, slider(vol.music) * db(MUSIC_CAL));
  set(bus.stinger, slider(vol.music));
  adoptUiBus();
}

/** K2's UI voices play into ZS.bus (za-theme.js): routed into the engine's UI bus, so the sliders and the limiter cover them */
let adopted: AudioNode | null = null;
function adoptUiBus() {
  const z = (typeof ZS !== 'undefined' ? ZS : undefined) ?? (window as any).ZS;
  if (z && typeof z === 'object' && !z.bus) z.bus = bus.ui;
  const b = z?.bus as AudioNode | undefined;
  if (!b || b === adopted || b === bus.ui || b.context !== ac) return;
  try { b.disconnect(); } catch { /* not connected */ }
  b.connect(bus.ui);
  adopted = b;
}
// with no K2 yet, the UI bus is ours, published where K2 will look for it (PLAN §1.4: "AU1 creates them")
export function publishUiBus() {
  if (typeof ZS === 'undefined' && !(window as any).ZS) (window as any).ZS = { bus: bus.ui };
}

/** M in a fight (AU2's director): everything off at the master, until M again (this session only) */
export let muted = false;
export function setMuted(on: boolean) { muted = on; if (bus.master) set(bus.master, on ? 0 : slider(vol.master)); }

// ---- music ducks (audit §4.3; AU2's director drives them from synced state): each named duck holds a level and a low-pass;
// the music plays at the sum of the levels (at most -60) under the lowest of the low-passes. A change that takes the music
// down moves at its attack, one that lets it back up at its release (time constant = the time / 3: setTargetAtTime is ~95% of
// the way there by then). Several changes in one frame go out as one: duckSet() each, then duckCommit().
type Duck = { db: number; lp: number };
const ducks = new Map<string, Duck>();
const PRESET: Record<string, Duck> = { pause: { db: -8, lp: 1200 }, mega: { db: -12, lp: 22000 }, ko: { db: -10, lp: 700 } };
let duckSum = 0, duckLp = 22000, tcDown = 0, tcUp = 0;
/** hold (dB < 0) or let go (0) one duck; nothing moves until duckCommit() */
export function duckSet(name: string, dB: number, lp = 22000, attack = 0.2, release = 0.3) {
  const was = ducks.get(name);
  if (dB < 0) {
    if (was && was.db === dB && was.lp === lp) return;
    if (!was || dB < was.db || lp < was.lp) tcDown = tcDown ? Math.min(tcDown, attack / 3) : attack / 3;
    if (was && (dB > was.db || lp > was.lp)) tcUp = Math.max(tcUp, release / 3);
    ducks.set(name, { db: dB, lp });
  } else if (was) { ducks.delete(name); tcUp = Math.max(tcUp, release / 3); }
}
export function duckCommit() {
  if (!ac || (!tcDown && !tcUp)) return;
  let sum = 0, lp = 22000;
  for (const d of ducks.values()) { sum += d.db; lp = Math.min(lp, d.lp); }
  sum = Math.max(-60, sum);
  const t = ac.currentTime, tcG = sum < duckSum ? tcDown || tcUp : tcUp || tcDown, tcF = lp < duckLp ? tcDown || tcUp : tcUp || tcDown;
  if (sum !== duckSum) musicIn.gain.setTargetAtTime(db(sum), t, Math.max(0.003, tcG));
  if (lp !== duckLp) musicLP.frequency.setTargetAtTime(lp, t, Math.max(0.003, tcF));
  duckSum = sum; duckLp = lp; tcDown = tcUp = 0;
}
/** AUDIO.duck(name, on | dB, { attack, release, lp }): on (true or a dB below 0) holds the duck; off (false or 0) lets it go */
export function duck(name: string, amount: boolean | number, o: { attack?: number; release?: number; lp?: number } = {}) {
  if (!ac) return;
  const on = amount === true || (typeof amount === 'number' && amount < 0);
  duckSet(name, on ? (typeof amount === 'number' ? amount : PRESET[name]?.db ?? -6) : 0, o.lp ?? PRESET[name]?.lp ?? 22000, o.attack ?? 0.2, o.release ?? 0.3);
  duckCommit();
}
export const duckList = () => [...ducks.entries()];
/** the music duck's level now (dB, the gain param's current value) and its low-pass (Hz) */
export const duckNow = () => ({ db: +(20 * Math.log10(Math.max(1e-6, musicIn.gain.value))).toFixed(2), lp: Math.round(musicLP.frequency.value) });
