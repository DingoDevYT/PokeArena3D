/* installAudio(): the engine takes over the 2D game's AUDIO (public/ui/core.js) in place (docs/improve/audio-audit.md §4.7,
   §7.7; PLAN AU1 item 4). src/main.ts calls it after createR3D, before BOOT. Only over http(s) (Web Audio can't fetch on
   file://); ?oldaudio skips it, for A/B listening against the original element player.
   - AUDIO.play(src, vol, rate, x) stays the one forwarded path: netsync's host wrapper and teambuilder's pvMuted both swap
     that property, and move / gen / sfx / cry still call this.play, so both keep intercepting every sim sound.
   - AUDIO.fx(src, { vol, rate, x, at, bus }) is the local path for presentation sounds the 3D layer derives from synced
     state on each client (the Mega cinematic, AU2's director): never forwarded, so a guest never hears them twice.
   - 'synth:thump' / 'synth:tick' are sources the engine synthesises; they travel like files.
   - A guest skips a forwarded sound it played itself in the last 400 ms (audit F11).
   - gen('slp') plays the PMD sleep sound (no generic existed, so falling asleep was silent); move(id) reports a file the
     manifest doesn't have as missing, so the sim's PMD fallback runs (audit F6).
   - R3D.load also decodes the battle's sounds: both teams' cries, the moves' sounds, the generic and cue sounds, the weather
     sound and the battle track, so the first of each plays on time (audit F9). They fill the last 15% of the loading bar;
     the track's part of the wait is capped at 2 s (it starts late if its decode lands later) and the whole of it at 8 s.
   - Leaving a fight (a scene that is neither the battle, its loading screen nor the title's bouts comes up) lets its sounds
     go, the ones the cache pins excepted (audit §4.6).
   - AUDIO.music / playMusic / musicSrc: music.ts. AUDIO.duck / locked / preload / panFor / bank / debug: the rest.
   - AU2's director (director.ts) ticks after the rest each frame: the ducks, the scene flow's holds and the results bed, the
     stingers and the battle cues, all local; AUDIO.muted is its M key's mute. */
/* eslint-disable @typescript-eslint/no-explicit-any, prefer-rest-params */
import { initEngine, ac, locked, duck, duckList, duckNow, tick as engineTick, publishUiBus, VOL_DEFAULT, out, musicOut, limiter, vol as volNow, muted, setMuted, type Cat } from './engine';
import * as bank from './bank';
import * as voices from './voices';
import * as music from './music';
import * as synthKit from './synth';
import { installHooks, CUE_SFX, HOOK_SFX } from './hooks';
import { installDirector, tick as directorTick, debug as directorDebug, DIR_SFX, ambienceFor } from './director';

declare const TitleScene: object | undefined;

/** generic sounds the sim asks for that MOVE_SFX.generic lacks */
const GEN_ALIAS: Record<string, string> = { slp: CUE_SFX.sleep };
/** a fight is on screen or on its way: the battle, its loading screen (the one scene with a load bar, `frac`: ui.js
 *  LoadingScene, which za-theme.js wraps), or the title's CPU bouts */
const inFight = (s: any) => !!s && typeof s === 'object' && (!!s.battle || 'frac' in s || (typeof TitleScene !== 'undefined' && s === TitleScene));
const WEATHER_MOVE: Record<string, string> = { rain: 'raindance', sun: 'sunnyday', sand: 'sandstorm', hail: 'hail', snow: 'snowscape' };

/** The sounds a fight can play (audit §4.6): both teams' cries (a Mega's base form), each move's sound (or its PMD
 *  fallback) and voice, the weather's. The generic and cue sounds are pinned at boot. */
export function battleSet(cfg: any): string[] {
  const W = window as any, D = W.DEX, MS = W.MOVE_SFX, VX = W.VFX, MB = W.MOVE_BEHAVIOUR, set = new Set<string>();
  for (const side of [cfg?.player, cfg?.cpu]) for (const t of side?.team ?? []) {
    const id = toId(t.species ?? ''), sp = D?.species?.[id];
    if (id && id !== 'flowery') set.add(`assets/cry/${sp?.isMega ? sp.baseSpecies : id}.mp3`);
    for (const mv of t.moves ?? []) {
      const m = toId(mv), s = MS?.moves?.[m];
      if (s && bank.exists(s)) set.add(s);
      else { const p = VX?.sounds?.[D?.moves?.[m]?.fx?.sound]; if (p) set.add(p); }
      const v = MB?.[m]?.voice;
      if (v) for (const x of ([] as string[]).concat(v)) set.add(x);
    }
  }
  const wm = WEATHER_MOVE[String(cfg?.weather ?? '')], ws = wm && MS?.moves?.[wm];
  if (ws) set.add(ws);
  // the arena's ambience (AU2's director)
  for (const s of ambienceFor(cfg?.arena?.id)) set.add(s);
  return [...set].filter((s) => bank.exists(s));
}

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))]);

export function installAudio() {
  if (!/^https?:$/.test(location.protocol) || new URLSearchParams(location.search).has('oldaudio') || typeof AUDIO === 'undefined') return;
  const A = AUDIO as any, W = window as any;
  initEngine();
  publishUiBus();
  // the new defaults (audit §4.8; a saved STORE 'vol' overrides them at boot, ?mute still zeroes them)
  if (A.vol && typeof A.vol === 'object') Object.assign(A.vol, VOL_DEFAULT);

  // ---- the miss fallback: a media element (mono through a downmix node, the file's lead skipped), at most 2 per file
  const els = new Map<string, { a: HTMLAudioElement; mono: GainNode; used: number }[]>();
  let nEls = 0;
  function element(src: string, rate: number) {
    let list = els.get(src);
    if (!list) els.set(src, (list = []));
    let it = list.find((i) => i.a.paused || i.a.ended);
    if (!it) {
      if (list.length >= 2) return null;
      if (nEls >= 16) return null;
      const a = new Audio(src);
      a.preload = 'auto';
      const mono = new GainNode(ac, { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
      ac.createMediaElementSource(a).connect(mono);
      it = { a, mono, used: 0 };
      list.push(it); nEls++;
    }
    it.used = performance.now();
    try { it.mono.disconnect(); } catch { /* fresh */ }
    const m = bank.meta(src);
    it.a.preservesPitch = false;
    it.a.playbackRate = rate;
    try { it.a.currentTime = (m?.[1] ?? 0) / 1000; } catch { /* not loaded yet */ }
    it.a.play().catch(() => {});
    return { el: it.a, in: it.mono, dur: m ? (m[2] - m[1]) / 1000 : 3, pre: 10 ** ((m?.[0] ?? 0) / 20) };
  }

  // ---- synthesised sources (they travel through netsync as 'synth:<name>')
  function synth(src: string, rate: number) {
    const name = src.slice(6);
    if (name === 'thump') return (t: number) => {
      // a sub thump (game-feel 4.18): a sine falling 70 -> 42 Hz, 4 ms attack, gone in ~0.15 s
      const o = new OscillatorNode(ac, { type: 'sine', frequency: 70 * rate }), g = new GainNode(ac, { gain: 0 });
      o.frequency.setValueAtTime(70 * rate, t); o.frequency.exponentialRampToValueAtTime(42 * rate, t + 0.09);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.004); g.gain.setTargetAtTime(0, t + 0.004, 0.03);
      o.connect(g);
      return { node: o, out: g, dur: 0.16 };
    };
    if (name === 'tick') return (t: number) => {
      // the hit-confirm tick (game-feel 4.4): 2.6 kHz, 25 ms
      const o = new OscillatorNode(ac, { type: 'sine', frequency: 2600 * rate }), g = new GainNode(ac, { gain: 0 });
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.002); g.gain.setTargetAtTime(0, t + 0.004, 0.006);
      o.connect(g);
      return { node: o, out: g, dur: 0.04 };
    };
    return null;
  }

  type Opt = { cat?: Cat; prio?: number; at?: number; pan?: number };
  /** play src now (or `at` s from now) through a voice; a sound not decoded yet starts from an element and decodes for next
   *  time; while the context is locked nothing plays (as with the element player before a click) */
  function sound(src: string, vol: number, rate: number, x: number | undefined, o: Opt = {}) {
    if (!src || typeof src !== 'string') return null;
    if (src.startsWith('synth:')) {
      const s = synth(src, rate);
      return s && !locked() ? voices.start({ src, vol, rate: 1, x, synth: s, pre: 1, ...o }) : null;
    }
    const e = bank.get(src);
    if (locked()) { if (!e) bank.load(src); return null; }
    if (e) return voices.start({ src, vol, rate, x, buf: e.buf, pre: e.gain, ...o });
    if (!bank.exists(src)) return null;
    bank.load(src, true);
    const el = element(src, rate);
    return el ? voices.start({ src, vol, rate, x, el, pre: el.pre, ...o }) : null;
  }

  // ---- online: a guest skips a forwarded sound it played itself a moment ago (netsync's applyFx replays the host's)
  let fwd = false;
  const localAt = new Map<string, number>();
  const guest = () => typeof B !== 'undefined' && !!B?.guest;
  if (typeof NETSYNC !== 'undefined' && typeof NETSYNC?.applyFx === 'function') {
    const f0 = NETSYNC.applyFx;
    NETSYNC.applyFx = function (this: unknown) { fwd = true; try { return f0.apply(this, arguments); } finally { fwd = false; } };
  }

  const dbg = {
    /** set true to log every play: performance.now(), the context time asked and the start time given, latencies */
    log: false,
    events: [] as unknown[],
    voices: voices.list,
    ducks: duckList,
    get count() { return voices.count(); },
    /** the engine's output after the limiter, and the music bus (recorders tap these for measurements) */
    get out() { return out; }, get musicOut() { return musicOut; }, get limiter() { return limiter; },
    get vol() { return { ...volNow }; },
    /** the sounds of the fight loaded or on (released when it is left), and what the music cache holds */
    fight: () => [...fightSrcs],
    music: music.cached,
    /** AU2: the director's state and cost, the music duck's level now, the synth builders (to render offline) */
    director: directorDebug,
    musicOps: music.ops,
    duckNow,
    synth: synthKit,
  };
  const note = (src: string, v: voices.Voice | null) => {
    if (!dbg.log) return;
    dbg.events.push({ t: performance.now(), src, ctx: ac.currentTime, start: v?.t0 ?? null, base: ac.baseLatency, out: ac.outputLatency ?? 0, cached: !!bank.get(src) });
    if (dbg.events.length > 500) dbg.events.splice(0, 100);
  };

  A.play = function (src: string, vol?: number | null, rate?: number | null, x?: number | null) {
    if (guest()) {
      const now = performance.now();
      if (fwd) { const t = localAt.get(src); if (t !== undefined && now - t < 400) return; }
      else localAt.set(src, now);
    }
    note(src, sound(src, vol ?? 1, rate ?? 1, x ?? undefined));
  };
  A.fx = function (src: string, o: { vol?: number; rate?: number; x?: number; at?: number; bus?: Cat; pan?: number } = {}) {
    if (guest()) localAt.set(src, performance.now());
    const v = sound(src, o.vol ?? 1, o.rate ?? 1, o.x, { cat: o.bus, at: o.at, pan: o.pan });
    note(src, v);
    return v ? { stop: (fade = 0.05) => { v.g.gain.setTargetAtTime(0, ac.currentTime, fade / 3); try { v.node?.stop(ac.currentTime + fade * 2); } catch { /* */ } } } : null;
  };
  // these keep calling this.play, so netsync's forwarding wrapper and teambuilder's pvMuted still catch them
  A.sfx = function (this: any, name: string, vol?: number, x?: number) { const s = W.VFX?.sounds?.[name]; if (s) this.play(s, vol, 1, x); };
  A.move = function (this: any, id: string, vol?: number, x?: number) { const s = W.MOVE_SFX?.moves?.[id]; if (s && bank.exists(s)) { this.play(s, vol, 1, x); return true; } return false; };
  A.gen = function (this: any, k: string, vol?: number, x?: number) { const s = W.MOVE_SFX?.generic?.[k] ?? GEN_ALIAS[k]; if (s) this.play(s, vol, 1, x); return !!s; };
  A.cry = function (this: any, id: string, vol = 0.8, x?: number, rate = 1) { if (id === 'flowery') return; this.play(`assets/cry/${id}.mp3`, vol, rate, x); };
  A.playMusic = (src: string) => music.play(src);
  Object.defineProperty(A, 'music', { get: () => music.facade, set: () => {}, configurable: true, enumerable: true });
  Object.defineProperty(A, 'locked', { get: locked, configurable: true, enumerable: true });
  A.duck = duck;
  Object.defineProperty(A, 'muted', { get: () => muted, set: (v: unknown) => setMuted(!!v), configurable: true, enumerable: true });
  A.preload = (srcs: Iterable<string>) => bank.preload(srcs);
  A.panFor = (x?: number) => voices.panAt(x);
  A.bank = { budget: bank.budget, get bytes() { return bank.stats.bytes; }, get count() { return bank.stats.count; }, get pending() { return bank.stats.pending; }, get failed() { return bank.stats.failed; }, get: (s: string) => bank.get(s), exists: bank.exists, meta: bank.meta };
  A.debug = dbg;

  // the sim's battle calls (hooks.ts), after za-theme.js has installed its own overrides (index.html loads it first)
  installHooks();
  // AU2's director: its sounds are local (sound(), not A.fx: a guest's dedupe of the host's forwarded sounds stays untouched)
  installDirector((src, vol, rate, x, o) => sound(src, vol, rate, x, o));

  // ---- each fight's sounds (every set R3D.load decoded since the last release), let go when the fight is left
  const fightSrcs = new Set<string>();
  let lastScene: unknown = null;
  function leaveCheck() {
    const sc = typeof SCENE !== 'undefined' ? SCENE : null;
    if (sc === lastScene) return;
    lastScene = sc;
    if (inFight(sc)) return;
    if (fightSrcs.size) { bank.release(fightSrcs); fightSrcs.clear(); }
    music.release();
  }

  // every frame, after PRE_UPDATE (so it runs under the test harness's stepped frames too)
  const pre = W.PRE_UPDATE as ((dt: number) => void) | undefined;
  W.PRE_UPDATE = (dt: number) => {
    pre?.(dt);
    try { engineTick(); voices.tick(dt); music.tick(); directorTick(dt); leaveCheck(); } catch (e) { console.error(e); }
  };
  ac.addEventListener('statechange', () => { if (ac.state === 'running') music.onUnlock(); });

  // decode ahead: the generic and cue sounds now (pinned), each fight's set while its loading screen is up
  bank.preload([...Object.values((W.MOVE_SFX?.generic ?? {}) as Record<string, string>), ...Object.values(CUE_SFX), ...DIR_SFX, ...HOOK_SFX], true);
  const R = W.R3D;
  if (R && typeof R.load === 'function') {
    const load0 = R.load;
    R.load = (cfg: any, p?: (f: number) => void) => {
      // LoadingScene's bar reads only this progress: the 3D load fills 85% of it, the fight's sounds and its track the rest
      const set = battleSet(cfg), total = set.length + 1;
      for (const s of set) fightSrcs.add(s);
      let f3 = 0, n = 0;
      const report = () => p?.(0.85 * f3 + 0.15 * Math.min(1, n / total));
      const one = () => { n++; report(); };
      const audio = Promise.all([...set.map((s) => bank.load(s).then(one)), withTimeout(music.preload(cfg?.music), 2000).then(one)]);
      return Promise.all([load0(cfg, (f: number) => { f3 = f; report(); }), withTimeout(audio, 8000)])
        .then(([v]) => { f3 = 1; n = total; report(); return v; });
    };
  }
}
