/* The sound bank (docs/improve/audio-audit.md §4.6, §7.2; PLAN AU1 item 2): every sound effect, cry and UI sound as a decoded
   AudioBuffer, ready to start the moment it is called.
   - fetch + decodeAudioData, 6 at a time (a sound a voice is waiting for jumps the queue);
   - mono: every file is downmixed to 0.5 (L + R), because 280 of the 684 move rips and the UI blip are one-channel (the DS
     battle screen's panning), which played them in one ear only (audit F1); voices.ts pans the mono buffer itself;
   - trimmed: the buffer starts 4 ms before its first sample above -50 dBFS and ends 20 ms after its last above -60 dBFS (the
     hit sounds open on 94 ms of silence: audit F2), measured on the decoded buffer itself, so it holds in every browser;
   - pre-gain: src/data/audio-meta.json (tools/audio-meta.mjs) brings each file to the -10 LUFS reference on the same mono
     downmix, so a hard-panned file doesn't lose 6 dB and engine.ts CAL places whole categories;
   - an LRU byte budget (64 MB, or 24 MB with deviceMemory <= 4): the generic sounds are pinned, a battle's set is the most
     recently used, older battles' sounds go first; leaving a fight releases its set at once (release(), install.ts);
   - exists(src): the manifest (the files audio-meta.json lists, the tracks music.json lists), so AUDIO.move can report a
     missing file and the sim's fallback runs (audit F6). */
import META from '../data/audio-meta.json';
import TRACKS from '../data/music.json';
import { ac } from './engine';

export type Entry = {
  /** mono, trimmed */
  buf: AudioBuffer;
  /** linear pre-gain to the reference */
  gain: number;
  /** ms cut from the front (what the element fallback skips too) */
  lead: number;
  bytes: number;
  used: number;
  pin: boolean;
};
type Meta = [g: number, lead: number, end: number, ch: number];
const DIRS = (META as unknown as { dirs: Record<string, { ext: string; files: Record<string, Meta> }> }).dirs;
const MUSIC = (TRACKS as unknown as { tracks: Record<string, unknown> }).tracks;

/** a path the game uses ('assets/sfx-move/_hit.mp3', maybe './'-prefixed) -> its audio-meta.json row, or undefined */
export function meta(src: string): Meta | undefined {
  const m = /^(?:\.\/)?assets\/([^/]+)\/(.+)$/.exec(src);
  const d = m && DIRS[m[1]];
  if (!d) return undefined;
  const rest = m[2];
  return d.files[rest.endsWith(d.ext) ? rest.slice(0, -d.ext.length) : rest];
}
/** the manifest: false for a file the measured folders don't hold (a 404 waiting to happen); true for anything else that
 *  isn't measured (another folder, a synth) */
export function exists(src: string) {
  if (!src) return false;
  if (src.startsWith('synth:')) return true;
  const m = /^(?:\.\/)?assets\/([^/]+)\//.exec(src);
  if (m && DIRS[m[1]]) return !!meta(src);
  if (m && m[1] === 'music') return src.replace(/^\.\//, '') in MUSIC;
  return true;
}

const entries = new Map<string, Entry>();
const pending = new Map<string, Promise<Entry | null>>();
const failed = new Set<string>();
let total = 0;
const lowMem = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
export const budget = (lowMem ? 24 : 64) * 1024 * 1024;
export const stats = { get bytes() { return total; }, get count() { return entries.size; }, budget, get pending() { return pending.size; }, get failed() { return failed.size; } };

/** a decoded entry, marked used (or undefined: not decoded yet) */
export function get(src: string): Entry | undefined {
  const e = entries.get(src);
  if (e) e.used = performance.now();
  return e;
}

// ---- decode queue: 6 at a time; urgent loads (a voice waiting) go to the front
const queue: (() => void)[] = [];
let running = 0;
function slot<T>(fn: () => Promise<T>, urgent: boolean): Promise<T> {
  return new Promise<T>((res, rej) => {
    const run = () => { running++; fn().then(res, rej).finally(() => { running--; queue.shift()?.(); }); };
    if (running < 6) run(); else if (urgent) queue.unshift(run); else queue.push(run);
  });
}

const T50 = 10 ** (-50 / 20), T60 = 10 ** (-60 / 20);
/** the decoded file -> a mono buffer from 4 ms before its first sound to 20 ms after its last */
function monoTrim(raw: AudioBuffer) {
  const n = raw.length, ch = raw.numberOfChannels, sr = raw.sampleRate;
  const L = raw.getChannelData(0), R = ch > 1 ? raw.getChannelData(1) : null;
  const at = R ? (i: number) => 0.5 * (L[i] + R[i]) : (i: number) => L[i];
  let a = 0; while (a < n && Math.abs(at(a)) <= T50) a++;
  let z = n - 1; while (z > a && Math.abs(at(z)) <= T60) z--;
  if (a >= n) { a = 0; z = Math.min(n - 1, 128); } // silent file: keep a sliver so it still "plays"
  const s = Math.max(0, a - Math.round(0.004 * sr)), e = Math.min(n, z + 1 + Math.round(0.02 * sr));
  const buf = new AudioBuffer({ numberOfChannels: 1, length: Math.max(1, e - s), sampleRate: sr }), d = buf.getChannelData(0);
  if (R) for (let i = s; i < e; i++) d[i - s] = 0.5 * (L[i] + R[i]);
  else d.set(L.subarray(s, e));
  return { buf, lead: (s / sr) * 1000 };
}

/** decode src (once; later calls share the same promise). null when it can't be fetched or decoded. */
export function load(src: string, urgent = false, pin = false): Promise<Entry | null> {
  const e = entries.get(src);
  if (e) { e.used = performance.now(); if (pin) e.pin = true; return Promise.resolve(e); }
  if (failed.has(src) || !exists(src) || src.startsWith('synth:')) return Promise.resolve(null);
  let p = pending.get(src);
  if (!p) {
    p = slot(async () => {
      const r = await fetch(src);
      if (!r.ok) throw new Error(`${r.status} ${src}`);
      const raw = await ac.decodeAudioData(await r.arrayBuffer());
      const { buf, lead } = monoTrim(raw), m = meta(src);
      const ent: Entry = { buf, gain: 10 ** ((m?.[0] ?? 0) / 20), lead, bytes: buf.length * 4, used: performance.now(), pin };
      entries.set(src, ent);
      total += ent.bytes;
      evict();
      return ent;
    }, urgent).catch(() => { failed.add(src); return null; }).finally(() => pending.delete(src));
    pending.set(src, p);
  } else if (pin) p.then((x) => { if (x) x.pin = true; });
  return p;
}

/** decode every src in the list (the battle set, the generic sounds); resolves when all are in (or failed) */
export function preload(srcs: Iterable<string>, pin = false) {
  return Promise.all([...new Set(srcs)].filter(Boolean).map((s) => load(s, false, pin)));
}

/** let these go (a fight's set, when the fight is left: audit §4.6), pinned ones excepted; a voice still playing one keeps
 *  its buffer until it ends, and a later call decodes it again */
export function release(srcs: Iterable<string>) {
  for (const s of srcs) { const e = entries.get(s); if (e && !e.pin) { entries.delete(s); total -= e.bytes; } }
}

/** over budget: drop the least recently used unpinned buffers (a voice still playing one keeps it alive until it ends) */
function evict() {
  if (total <= budget) return;
  const list = [...entries.entries()].filter(([, e]) => !e.pin).sort((a, b) => a[1].used - b[1].used);
  for (const [k, e] of list) {
    if (total <= budget * 0.9) break;
    entries.delete(k); total -= e.bytes;
  }
}
