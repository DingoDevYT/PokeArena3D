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
     bed at -23. A change of track is a short fade, not a cut (AU2's director adds the real crossfades and ducks).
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
  readonly playing: boolean; readonly ended: boolean;
  play(fade: number, from?: number): void;
  pause(fade: number): void;
  time(): number;
  seek(t: number): void;
  tick(): void;
}

const ramp = (p: AudioParam, to: number, fade: number) => {
  const t = ac.currentTime;
  p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
  p.linearRampToValueAtTime(to, t + Math.max(0.005, fade));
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
  constructor(public src: string, public info: Info) { this.out = new GainNode(ac, { gain: 0 }); this.out.connect(musicIn); }
  get playing() { return this.failed ? this.failed.playing : this.want; }
  get ended() { return false; }
  /** it holds its decoded buffer (only while it plays) */
  get holds() { return !!this.buf; }
  private trim() { return db(MUSIC_REF - this.info.lufs); }
  play(fade: number, from = 0) {
    if (this.failed) return this.failed.play(fade, from);
    this.want = true;
    decode(this.src, this.info).then((b) => {
      if (!this.want || this.node) return;
      if (!b) { this.failed = new ElementTrack(this.src, this.info, this.out); this.failed.play(fade, from); return; }
      this.buf = b; this.start(from, fade);
    });
  }
  private start(from: number, fade: number) {
    const b = this.buf!;
    const [ls, le] = loopFrames(this.info, b.sampleRate, b.length);
    const s = new AudioBufferSourceNode(ac, { buffer: b, loop: true, loopStart: ls, loopEnd: le });
    s.connect(this.out);
    const at = ac.currentTime + 0.02;
    s.start(at, Math.min(from, b.duration - 0.01));
    this.node = s; this.from = from; this.t0 = at; this.ls = ls; this.le = le;
    this.out.gain.cancelScheduledValues(ac.currentTime);
    this.out.gain.setValueAtTime(0, ac.currentTime);
    this.out.gain.linearRampToValueAtTime(this.trim(), at + Math.max(0.005, fade));
  }
  pause(fade: number) {
    if (this.failed) return this.failed.pause(fade);
    this.want = false;
    const s = this.node; this.node = null;
    // the source keeps the buffer until it has stopped; the track lets go of it now, so a stopped track holds nothing
    // (play() gets it back from the cache, or decodes it again)
    this.buf = null;
    ramp(this.out.gain, 0, fade);
    if (s) try { s.stop(ac.currentTime + fade + 0.01); } catch { /* stopped */ }
  }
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
  private trim() { return db(MUSIC_REF - (this.info?.lufs ?? MUSIC_REF)); }
  play(fade: number, from?: number) {
    this.want = true;
    if (locked()) return; // started by the unlock (onUnlock)
    const e = this.el(this.cur);
    // where it was asked to start, else where it was left, else at its first sound (pmdo-shop opens on 0.5 s of silence,
    // which played as dead air every time Teams opened: audit F5)
    e.a.currentTime = from ?? (this.pos || this.info?.loopStart || 0);
    e.g.gain.cancelScheduledValues(ac.currentTime); e.g.gain.value = 1;
    e.a.play().catch(() => {});
    ramp(this.out.gain, this.trim(), fade);
  }
  pause(fade: number) {
    this.want = false;
    const e = this.els[this.cur];
    if (!e) return;
    this.pos = e.a.currentTime;
    ramp(this.out.gain, 0, fade);
    setTimeout(() => { if (this.want) return; e.a.pause(); this.drop(1 - this.cur); }, fade * 1000 + 30);
    this.phase = 'idle';
  }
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

/** AUDIO.playMusic */
export function play(src: string) {
  src = src || '';
  const k = key(src);
  if (cur && cur.src === k) { if (cur.ended) cur.play(0.05, 0); else if (!cur.playing) cur.play(0.05); return; }
  if (cur) cur.pause(0.06);
  (AUDIO as any).musicSrc = src;
  cur = null;
  if (!src) { prune(); return; }
  let t = tracks.get(k);
  if (!t) { t = make(k); tracks.set(k, t); }
  cur = t;
  if (upcoming === k) upcoming = '';
  prune();
  // a battle track starts from its top every time it is picked (audit §5.2); a menu track comes back to where it was
  t.play(0.05, isMenu(k) ? undefined : 0);
}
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
}
export function onUnlock() { if (cur instanceof ElementTrack) cur.resume(); }

/** AUDIO.music */
export const facade = {
  get paused() { return locked() || !cur || !cur.playing; },
  play() { if (ac.state === 'suspended') ac.resume().catch(() => {}); if (cur && !cur.playing) cur.play(0.05); return Promise.resolve(); },
  pause() { cur?.pause(0.06); },
  get volume() { return (AUDIO as any).vol?.music ?? 0; },
  set volume(_v: number) { /* the music bus follows AUDIO.vol.music */ },
  get currentTime() { return cur ? cur.time() : 0; },
  /** dev: jump the track to t s (the loop test seeks to loopEnd - 3) */
  seek(t: number) { cur?.seek(t); },
  get src() { return cur?.src ?? ''; },
  get info() { return cur?.info; },
};
