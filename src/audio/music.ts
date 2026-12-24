/* Music (docs/improve/audio-audit.md §5.1, §7.4; PLAN AU1 item 6). AUDIO.playMusic(src) keeps the 2D game's contract: the
   same src again resumes it, '' stops the music, AUDIO.musicSrc says what is on (render.js reads it every frame for Flowery).
   - Battle tracks are "intro + 2 loops + fade" rips: they decode to an AudioBuffer cut 0.5 s past their loop and loop
     sample-exactly between the points tools/music-loops.mjs measured (src/data/music.json), so a long fight never hears the
     fade and the intro again (audit F5). The loop length L is measured to the µs; the start sits inside the verified repeat.
     Both points land on whole sample frames of the decoded buffer, so the seam is off by at most half a sample, and the
     last 10 ms before the loop's end blend into the 10 ms before its start, so the waveform runs on across the seam.
     A decoded track lives only while it plays or waits for its fight (audit §9: one 20-36 MB buffer, one more around a
     change): a track that stops lets go of it.
   - Menu tracks, and the two long ones without a repeat (spl-elite4, flower-man), stream through a media element routed into
     the music bus, and loop whole on their points with a crossfade (spl-elite4: 1.5 s over its last bars into its first
     sound, audit §5.1). A menu track keeps its place when another track takes over and comes back to it; a battle track
     starts from its top every time (audit §5.2). A phone with deviceMemory <= 4 streams every track this way.
   - Every track is trimmed to -14 LUFS (music.json's integrated loudness), so menu -> battle is level; engine.ts puts the
     bed at -23. A change of track is a crossfade by the scene flow's rules (play(), PLAN AU2); the director (director.ts)
     holds the music on the loading screen and after a fight, lays the results bed and drives the ducks.
   - AUDIO.music is a facade: its volume setter does nothing (the music bus follows AUDIO.vol.music, audit §4.8), and its
     paused / play() still let core.js unlockAudio() start the music on the first key or click. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import TRACKS from '../data/music.json';
import { ac, db, musicIn, MUSIC_REF, locked } from './engine';

/** a track's music.json entry; L: a buffer track's measured loop length (loopEnd - loopStart, held to it by audio-check) */
export type Info = { lufs: number; tp?: number; kind: 'buffer' | 'element'; loopStart: number; loopEnd: number; L?: number; xfade?: number; dur: number };
const INFO = (TRACKS as unknown as { tracks: Record<string, Info> }).tracks;
/** a phone with 4 GB or less: the same line bank.ts draws for its smaller budget */
const lowMem = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
const key = (src: string) => src.replace(/^\.\//, '');
export const info = (src: string): Info | undefined => INFO[key(src)];
/** the menu tracks (MUSIC in public/ui/world3d.js) keep their place between visits; every other track is a battle track */
const isMenu = (k: string) => Object.values(((window as any).MUSIC ?? {}) as Record<string, unknown>).some((m) => typeof m === 'string' && key(m) === k);

interface Track {
  src: string; info: Info | undefined; out: GainNode;
  /** a level on top of the trim (the results bed plays its track at -6 dB) */
  lv: number;
  readonly playing: boolean; readonly ended: boolean;
  /** ep: an equal-power fade (a crossfade's half), else linear */
  play(fade: number, from?: number, ep?: boolean): void;
  pause(fade: number, ep?: boolean): void;
  /** to `lv` over fade s, if it plays */
  level(lv: number, fade: number): void;
  time(): number;
  seek(t: number): void;
  tick(): void;
}

/** dev (AUDIO.debug.musicOps()): the last 60 track operations, [context time, what, track] */
const opLog: [number, string, string][] = [];
const op = (what: string, src: string) => { opLog.push([+ac.currentTime.toFixed(3), what, src.slice(src.lastIndexOf('/') + 1)]); if (opLog.length > 60) opLog.shift(); };
export const ops = () => opLog.slice();

/** p from where it is now to `to` over fade s: linear, or (ep) the equal-power shape, sin up / cos down, in 8 linear steps (a
 *  crossfade of two uncorrelated tracks then keeps its power: sin^2 + cos^2 = 1); setValueCurveAtTime can't be cut short cleanly */
const ramp = (p: AudioParam, to: number, fade: number, ep = false, from0?: number) => {
  const t = ac.currentTime, from = from0 ?? p.value;
  p.cancelScheduledValues(t); p.setValueAtTime(from, t);
  fade = Math.max(0.005, fade);
  if (!ep || fade < 0.05) { p.linearRampToValueAtTime(to, t + fade); return; }
  for (let i = 1; i <= 8; i++) { const u = i / 8, k = to > from ? Math.sin((u * Math.PI) / 2) : 1 - Math.cos((u * Math.PI) / 2); p.linearRampToValueAtTime(from + (to - from) * k, t + fade * u); }
};

/** A buffer track's loop on whole sample frames of its decoded buffer (sample rate sr, n frames long): loopStart rounded to a
 *  frame, loopEnd the measured length L (rounded to a frame) after it. The seam is then off by at most half a sample, and the
 *  source plays the decoded samples as they are: with fractional loop points Chromium reads every sample after the first wrap
 *  through linear interpolation, which takes up to 2 dB off at 10 kHz. [loopStart, loopEnd] in s. */
export function loopFrames(i: Info, sr: number, n: number): [number, number] {
  const f0 = Math.round(i.loopStart * sr), f1 = Math.min(n, f0 + Math.round((i.L ?? i.loopEnd - i.loopStart) * sr));
  return [f0 / sr, f1 / sr];
}

// ---- decoded battle tracks. The cache holds at most two: the track playing and the one the loading screen decoded for the
// next fight (prune() lets every other go). A BufferTrack holds its buffer only while it plays (pause() drops it), so once
// a track has stopped and been pruned nothing keeps it.
const bufs = new Map<string, Promise<AudioBuffer | null>>();
/** the track preload() decoded for the fight being loaded, until that fight plays it */
let upcoming = '';
function prune() { for (const k of [...bufs.keys()]) if (k !== cur?.src && k !== upcoming) bufs.delete(k); }
/** SEAM s before the loop's end blend into the same span before its start. The rips' two passes are not copies of each other
 *  (they differ by -12 to -16 dB: the mix moves a little between passes), so even an exact jump leaves a waveform step;
 *  blended, the seam continues the waveform it jumps to. */
const SEAM = 0.01;
/** the decoded file -> what the loop plays: 0 .. loopEnd + 0.5 s, the seam blended */
export function prepare(raw: AudioBuffer, i: Info) {
  const sr = raw.sampleRate, n = Math.min(raw.length, Math.ceil((i.loopEnd + 0.5) * sr));
  const [ls, le] = loopFrames(i, sr, n), f0 = Math.round(ls * sr), f1 = Math.round(le * sr), N = Math.min(f0, Math.round(SEAM * sr));
  const b = new AudioBuffer({ numberOfChannels: raw.numberOfChannels, length: n, sampleRate: sr });
  for (let c = 0; c < raw.numberOfChannels; c++) {
    b.copyToChannel(raw.getChannelData(c).subarray(0, n), c);
    const d = b.getChannelData(c); // the new buffer's own samples (nothing plays it yet)
    for (let j = 0; j < N; j++) { const w = (j + 1) / N; d[f1 - N + j] = (1 - w) * d[f1 - N + j] + w * d[f0 - N + j]; }
  }
  return b;
}
function decode(src: string, i: Info) {
  let p = bufs.get(src);
  if (!p) {
    p = fetch(src).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((ab) => ac.decodeAudioData(ab))
      .then((raw) => prepare(raw, i))
      .catch(() => null);
    bufs.set(src, p);
  }
  return p;
}

class BufferTrack implements Track {
  out: GainNode;
  private node: AudioBufferSourceNode | null = null;
  private buf: AudioBuffer | null = null;
  private t0 = 0;      // context time position 0 would have played at
  private from = 0;    // where the current node started in the file
  private ls = 0;      // the loop the node plays, s (on whole frames of the buffer)
  private le = 0;
  private want = false;
  private failed: ElementTrack | null = null;
  lv = 1;
  constructor(public src: string, public info: Info) { this.out = new GainNode(ac, { gain: 0 }); this.out.connect(musicIn); }
  get playing() { return this.failed ? this.failed.playing : this.want; }
  get ended() { return false; }
  /** it holds its decoded buffer (only while it plays) */
  get holds() { return !!this.buf; }
  private trim() { return db(MUSIC_REF - this.info.lufs) * this.lv; }
  play(fade: number, from = 0, ep = false) {
    if (this.failed) return this.failed.play(fade, from, ep);
    this.want = true;
    op(`play ${fade} from ${from}`, this.src);
    decode(this.src, this.info).then((b) => {
      op(`decoded want=${this.want} node=${!!this.node} buf=${!!b}`, this.src);
      if (!this.want || this.node) return;
      if (!b) { this.failed = new ElementTrack(this.src, this.info, this.out); this.failed.lv = this.lv; this.failed.play(fade, from, ep); return; }
      this.buf = b; this.start(from, fade, ep);
    });
  }
  private start(from: number, fade: number, ep = false) {
    const b = this.buf!;
    const [ls, le] = loopFrames(this.info, b.sampleRate, b.length);
    const s = new AudioBufferSourceNode(ac, { buffer: b, loop: true, loopStart: ls, loopEnd: le });
    s.connect(this.out);
    const at = ac.currentTime + 0.02;
    s.start(at, Math.min(from, b.duration - 0.01));
    this.node = s; this.from = from; this.t0 = at; this.ls = ls; this.le = le;
    if (ep && fade >= 0.05) { ramp(this.out.gain, this.trim(), fade + 0.02, true, 0); return; }
    this.out.gain.cancelScheduledValues(ac.currentTime);
    this.out.gain.setValueAtTime(0, ac.currentTime);
    this.out.gain.linearRampToValueAtTime(this.trim(), at + Math.max(0.005, fade));
  }
  pause(fade: number, ep = false) {
    if (this.failed) return this.failed.pause(fade, ep);
    op(`pause ${fade}`, this.src);
    this.want = false;
    const s = this.node; this.node = null;
    // the source keeps the buffer until it has stopped; the track lets go of it now, so a stopped track holds nothing
    // (play() gets it back from the cache, or decodes it again)
    this.buf = null;
    ramp(this.out.gain, 0, fade, ep);
    if (s) try { s.stop(ac.currentTime + fade + 0.01); } catch { /* stopped */ }
  }
  level(lv: number, fade: number) { this.lv = lv; if (this.failed) return this.failed.level(lv, fade); if (this.node) ramp(this.out.gain, this.trim(), fade); }
  /** where in the file it is now (inside the loop once it has wrapped) */
  time() {
    if (this.failed) return this.failed.time();
    if (!this.node) return 0;
    const p = this.from + Math.max(0, ac.currentTime - this.t0), len = this.le - this.ls;
    return p < this.le ? p : this.ls + ((p - this.ls) % len);
  }
  seek(t: number) { if (this.failed) return this.failed.seek(t); if (!this.buf) return; const s = this.node; this.node = null; if (s) try { s.stop(); } catch { /* */ } this.start(t, 0.005); }
  tick() { this.failed?.tick(); }
}

class ElementTrack implements Track {
  out: GainNode;
  private els: { a: HTMLAudioElement; g: GainNode }[] = [];
  private cur = 0;
  private want = false;
  /** the loop: idle; pre-roll (the partner started silently, waiting until it really plays); crossfading until xfadeT */
  private phase: 'idle' | 'preroll' | 'xfade' = 'idle';
  private xfadeT = -1;
  private pos = 0;        // where it was paused
  constructor(public src: string, public info: Info | undefined, out?: GainNode) {
    this.out = out ?? new GainNode(ac, { gain: 0 });
    if (!out) this.out.connect(musicIn);
  }
  get playing() { return this.want; }
  get ended() { const e = this.els[this.cur]?.a; return !!e && e.ended && !e.loop; }
  /** slot i's element (made on first use): the one playing, and its loop partner, made ~10 s before it is needed and let go
   *  when the track pauses, so a session holds at most one partner (each element buffers its own copy of the file) */
  private el(i: number) {
    let s = this.els[i];
    if (!s) {
      const a = new Audio(this.src);
      a.preload = 'auto';
      a.loop = true; // with no frames running (a hidden tab) it still loops, from 0
      const g = new GainNode(ac, { gain: 0 });
      ac.createMediaElementSource(a).connect(g).connect(this.out);
      s = this.els[i] = { a, g };
    }
    return s;
  }
  private drop(i: number) {
    const s = this.els[i];
    if (!s) return;
    s.a.pause(); s.a.removeAttribute('src'); s.a.load();
    s.g.disconnect();
    this.els[i] = undefined as unknown as { a: HTMLAudioElement; g: GainNode };
  }
  lv = 1;
  private trim() { return db(MUSIC_REF - (this.info?.lufs ?? MUSIC_REF)) * this.lv; }
  play(fade: number, from?: number, ep = false) {
    this.want = true;
    op(`play ${fade} from ${from}`, this.src);
    if (locked()) return; // started by the unlock (onUnlock)
    const e = this.el(this.cur);
    // where it was asked to start, else where it was left, else at its first sound (pmdo-shop opens on 0.5 s of silence,
    // which played as dead air every time Teams opened: audit F5). One still sounding (asked back while it fades out) just
    // turns round, with no seek
    if (from !== undefined || e.a.paused) e.a.currentTime = from ?? (this.pos || this.info?.loopStart || 0);
    e.g.gain.cancelScheduledValues(ac.currentTime); e.g.gain.value = 1;
    const go = () => { if (this.want) ramp(this.out.gain, this.trim(), fade, ep); };
    // an element that can't play yet (a first visit: the file still loading) fades in from when it starts, not before it
    // (its fade used to finish in silence, then the track popped in at full level)
    if (e.a.readyState >= 3 || !e.a.paused) go();
    else { ramp(this.out.gain, 0, 0.01); e.a.addEventListener('playing', go, { once: true }); }
    e.a.play().catch(() => {});
  }
  pause(fade: number, ep = false) {
    op(`pause ${fade}`, this.src);
    this.want = false;
    const e = this.els[this.cur];
    if (!e) return;
    this.pos = e.a.currentTime;
    ramp(this.out.gain, 0, fade, ep);
    setTimeout(() => { if (this.want) return; e.a.pause(); this.drop(1 - this.cur); }, fade * 1000 + 30);
    this.phase = 'idle';
  }
  level(lv: number, fade: number) { this.lv = lv; if (this.want && !locked()) ramp(this.out.gain, this.trim(), fade); }
  time() { return this.els[this.cur]?.a.currentTime ?? 0; }
  seek(t: number) { const e = this.els[this.cur]; if (e) e.a.currentTime = t; }
  /** The loop, on two elements. A media element takes 20-100 ms to really start, so near loopEnd the partner starts silently
   *  (from up to 0.3 s before loopStart when the file has a lead-in there to spend), and the equal-power crossfade (at
   *  least 0.3 s) begins only once the partner is playing at loopStart, or when the outgoing one is about to run out. */
  tick() {
    if (!this.want || locked()) return;
    const e = this.els[this.cur];
    if (!e) return;
    const i = this.info, d = e.a.duration, end = Math.min(i?.loopEnd ?? Infinity, Number.isFinite(d) ? d : Infinity), start = i?.loopStart ?? 0;
    const xf = Math.max(0.3, i?.xfade ?? 0.3), pre = Math.min(start, 0.3), t = ac.currentTime, nx = this.els[1 - this.cur];
    if (this.phase === 'xfade') {
      if (t >= this.xfadeT) { nx?.a.pause(); this.phase = 'idle'; }
      return;
    }
    if (this.phase === 'preroll') {
      if (nx.a.currentTime >= Math.max(start, start - pre + 0.015) || e.a.currentTime >= end - 0.03) {
        const N = 32, up = new Float32Array(N), down = new Float32Array(N);
        for (let k = 0; k < N; k++) { const u = k / (N - 1); up[k] = Math.sin((u * Math.PI) / 2); down[k] = Math.cos((u * Math.PI) / 2); }
        nx.g.gain.cancelScheduledValues(t); e.g.gain.cancelScheduledValues(t);
        nx.g.gain.setValueCurveAtTime(up, t, xf); e.g.gain.setValueCurveAtTime(down, t, xf);
        this.cur = 1 - this.cur; this.phase = 'xfade'; this.xfadeT = t + xf + 0.02;
      }
      return;
    }
    if (!Number.isFinite(end) || e.a.paused) return;
    if (e.a.currentTime >= end - xf - pre - 10) this.el(1 - this.cur); // the partner starts buffering
    if (e.a.currentTime < end - xf - pre - 0.06) return;
    const p = this.el(1 - this.cur);
    p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(0, t);
    p.a.currentTime = start - pre;
    p.a.play().catch(() => {});
    this.phase = 'preroll';
  }
  /** the context just unlocked: start what was asked for */
  resume() { if (this.want) this.play(0.3); }
}

const tracks = new Map<string, Track>();
let cur: Track | null = null;

function make(src: string): Track {
  const i = info(src);
  return i && i.kind === 'buffer' && !lowMem ? new BufferTrack(src, i) : new ElementTrack(src, i && i.kind === 'buffer' ? { ...i, xfade: 0.12 } : i);
}

/** Flowery's own track (render.js FLOWERY_MUSIC): it takes over a fight with a 1.0 s crossfade (audit §5.2) */
const FLOWERY = 'assets/music/flower-man.mp3';
/** the director paused the music on purpose (the loading screen, the results): a key or click (core.js unlockAudio) mustn't
 *  start it again; the next playMusic clears it */
let held = false;
/** the results bed: a menu track under the results at -6 dB, not the music proper (musicSrc stays the fight's) */
let bedT: Track | null = null;
/** the director's veto: playMusic(src) is ignored while it says so (Settings opened from the pause keeps the fight's music) */
let guard: ((src: string) => boolean) | null = null;
export function setGuard(g: (src: string) => boolean) { guard = g; }

/** AUDIO.playMusic. The scene flow (audit §5.2): menu <-> menu (Menu <-> Teams) an equal-power crossfade over 0.8 s, each menu
 *  track coming back where it left off; into Flowery's track 1.0 s both ways; a battle track in at its top over 50 ms (its
 *  intro under 3, 2, 1) while the one before goes over 0.4 s; out of a fight to a menu track 0.4 s out, 0.8 s in. */
export function play(src: string) {
  src = src || '';
  const k = key(src), menu = isMenu(k);
  op(`playMusic${guard?.(k) ? ' (vetoed)' : ''}`, k);
  if (guard?.(k)) return;
  plays++;
  // the results bed is this track: it becomes the music, rising to full over 0.8 s (audit §5.2 Results -> Setup)
  if (bedT && bedT.src === k) {
    if (cur && cur !== bedT && cur.playing) cur.pause(0.4);
    cur = bedT; bedT = null; held = false;
    (AUDIO as any).musicSrc = src;
    cur.level(1, 0.8);
    prune();
    return;
  }
  if (bedT) bedOff(0.4);
  if (cur && cur.src === k) {
    held = false;
    // the same track again: a menu track resumes where it was (0.8 s in), a battle track starts from its top (a Rematch)
    if (cur.ended) cur.play(0.05, 0); else if (!cur.playing) { if (menu) cur.play(0.8, undefined, true); else cur.play(0.05, 0); }
    return;
  }
  const fl = k === FLOWERY, from = cur?.src ?? '', both = menu && !!from && isMenu(from);
  if (cur) cur.pause(fl ? 1 : both ? 0.8 : 0.4, fl || both);
  (AUDIO as any).musicSrc = src;
  cur = null; held = false;
  if (!src) { prune(); return; }
  let t = tracks.get(k);
  if (!t) { t = make(k); tracks.set(k, t); }
  cur = t;
  t.lv = 1;
  if (upcoming === k) upcoming = '';
  prune();
  // a battle track starts from its top every time it is picked (audit §5.2); a menu track comes back to where it was
  if (fl) t.play(1, 0, true); else if (menu) t.play(0.8, undefined, true); else t.play(0.05, 0);
}
/** playMusic calls so far (the director tells a Restart, which asks for no music, from a Rematch, which does) */
let plays = 0;
export const playCount = () => plays;
/** the director: the music out over fade s and held there (Setup -> Loading 0.6 s; after B.over's fade), keeping its place */
export function fadeOut(fade: number) { op(`fadeOut ${fade}`, cur?.src ?? ''); if (cur?.playing) cur.pause(fade); held = true; }
/** the director: the battle track from its top again (a Restart from the pause, which doesn't ask for music) */
export function restart() {
  const t = cur;
  if (!t || !t.playing || isMenu(t.src)) return;
  op('restart', t.src);
  // out over 50 ms, then in from the top once that has finished (both go through the track's one gain)
  t.pause(0.05);
  setTimeout(() => { if (cur === t && !t.playing) t.play(0.05, 0); }, 70);
}
/** the director: the results bed, `src` at lv (linear) in over fade s, under the fight's (silent) track */
export function bed(src: string, lv: number, fade: number) {
  const k = key(src);
  if (!k || (bedT && bedT.src === k)) return;
  if (bedT) bedOff(0.4);
  let t = tracks.get(k);
  if (!t) { t = make(k); tracks.set(k, t); }
  if (t === cur) { cur.level(lv, fade); return; }
  bedT = t; t.lv = lv;
  t.play(fade, isMenu(k) ? undefined : 0, true);
}
export function bedOff(fade: number) { const t = bedT; bedT = null; if (t && t !== cur) t.pause(fade); }
/** what the director needs to know: the track playing (key) and whether it's a menu track; the bed's */
export const state = () => ({ src: cur?.src ?? '', playing: !!cur?.playing, menu: !!cur && isMenu(cur.src), held, bed: bedT?.src ?? '', time: cur ? cur.time() : 0 });
/** decode a battle track ahead (the loading screen); it is kept for that fight, and the last fight's goes */
export function preload(src: string | undefined) {
  const i = src ? info(src) : undefined;
  if (!i || i.kind !== 'buffer' || lowMem) return Promise.resolve();
  upcoming = key(src!);
  prune();
  return decode(upcoming, i).then(() => undefined);
}
/** the fight is over and left (install.ts): a track decoded for it that never played goes too */
export function release() { upcoming = ''; prune(); }
/** dev (AUDIO.debug.music()): the decoded tracks the cache holds, the one waiting for its fight, the tracks holding a buffer */
export const cached = () => ({ bufs: [...bufs.keys()], upcoming, held: [...tracks.values()].filter((t) => t instanceof BufferTrack && t.holds).map((t) => t.src) });
export function tick() {
  cur?.tick();
  bedT?.tick();
}
/** the context runs (its first unlock, or back from a hidden tab): start what was asked for while it couldn't */
export function onUnlock() { if (cur instanceof ElementTrack) cur.resume(); if (bedT instanceof ElementTrack) bedT.resume(); }

/** AUDIO.music */
export const facade = {
  get paused() { return locked() || !cur || (!cur.playing && !held); },
  play() { if (ac.state === 'suspended') ac.resume().catch(() => {}); if (cur && !cur.playing && !held) cur.play(0.05); return Promise.resolve(); },
  pause() { cur?.pause(0.06); },
  get volume() { return (AUDIO as any).vol?.music ?? 0; },
  set volume(_v: number) { /* the music bus follows AUDIO.vol.music */ },
  get currentTime() { return cur ? cur.time() : 0; },
  /** dev: jump the track to t s (the loop test seeks to loopEnd - 3) */
  seek(t: number) { cur?.seek(t); },
  get src() { return cur?.src ?? ''; },
  get info() { return cur?.info; },
};
