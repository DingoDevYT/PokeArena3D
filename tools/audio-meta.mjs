// Measures every sound effect, cry and PMD sound under public/assets/{sfx,sfx-move,cry} and writes src/data/audio-meta.json,
// which src/audio/bank.ts reads (docs/improve/audio-audit.md §4.2, §4.6, §7.10). Needs ffmpeg on PATH. Re-run it after any
// sound file is added, removed or replaced (node tools/audio-check.mjs fails while it is stale).
//   node tools/audio-meta.mjs [--jobs 10] [--only sfx-move/_hit.mp3,...]   (--only prints those files and writes nothing)
// Per file, measured on the mono downmix 0.5 * (L + R) at 48 kHz (what bank.ts plays):
//   g     pre-gain, dB: brings the momentary-loudness maximum (BS.1770 K-weighting, 400 ms windows every 100 ms) to the
//         -10 LUFS reference; files under 0.4 s use their RMS + 2 dB instead. Clamped to -10..+14 dB.
//   lead  ms before the first sample above -50 dBFS, minus 4 ms (the silence bank.ts skips)
//   end   ms to the last sample above -60 dBFS, plus 20 ms
//   ch    0 both channels live (or mono), 1 left only, 2 right only (the other at least 40 dB down: the Gen 5 rips' DS panning)
// Stored as { dirs: { <dir>: { ext, files: { <name, without ext when it is the dir's ext>: [g, lead, end, ch] } } } }.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..'), ASSETS = path.join(ROOT, 'public/assets');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const JOBS = +arg('--jobs', 10), ONLY = arg('--only', '');
const DIRS = { 'sfx-move': '.mp3', cry: '.mp3', sfx: '.ogg' };
const SR = 48000, REF = -10, GMIN = -10, GMAX = 14;

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, r));
    else if (/\.(mp3|ogg|wav|m4a)$/i.test(e.name)) out.push(r);
  }
  return out;
}

/** decode to 48 kHz float, native channel count: { ch, data: Float32Array interleaved } */
function decode(file) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-map', '0:a:0', '-ar', String(SR), '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1']);
    const out = [], err = [];
    p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => err.push(d));
    p.on('error', rej);
    p.on('close', (code) => {
      const log = Buffer.concat(err).toString();
      if (code !== 0) return rej(new Error(`ffmpeg ${code}: ${file}\n${log.slice(-400)}`));
      // the output stream's line: "Stream #0:0: Audio: pcm_f32le, 48000 Hz, stereo, flt, ..."
      const m = log.split('\n').filter((l) => /Audio: pcm_f32le/.test(l)).pop() ?? '';
      const ch = /\bmono\b|1 channels/.test(m) ? 1 : /\bstereo\b|2 channels/.test(m) ? 2 : +((m.match(/(\d+) channels/) ?? [])[1] ?? 2);
      const b = Buffer.concat(out);
      res({ ch, data: new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2) });
    });
  });
}

/** BS.1770 K-weighting at 48 kHz (the pre-filter shelf, then the RLB high-pass), in place */
function kweight(x) {
  const st = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], [1, -2, 1, -1.99004745483398, 0.99007225036621]];
  for (const [b0, b1, b2, a1, a2] of st) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  }
  return x;
}
/** the momentary-loudness maximum (400 ms windows ending every 100 ms, the signal taken as silent before it starts) */
function mMax(mono) {
  const k = kweight(Float32Array.from(mono)), W = SR * 0.4, H = SR * 0.1;
  const sq = new Float64Array(k.length + 1);
  for (let i = 0; i < k.length; i++) sq[i + 1] = sq[i] + k[i] * k[i];
  let best = -Infinity;
  for (let e = H; e <= k.length + H - 1; e += H) {
    const end = Math.min(e, k.length), s = Math.max(0, e - W), ms = (sq[end] - sq[s]) / W;
    if (ms > 0) best = Math.max(best, -0.691 + 10 * Math.log10(ms));
  }
  return best;
}

function measure(rel, { ch, data }) {
  const n = data.length / ch, mono = new Float32Array(n);
  let sL = 0, sR = 0;
  for (let i = 0; i < n; i++) {
    const L = data[i * ch], R = ch > 1 ? data[i * ch + 1] : L;
    mono[i] = ch > 1 ? 0.5 * (L + R) : L; sL += L * L; sR += R * R;
  }
  const dbL = 10 * Math.log10(sL / n + 1e-20), dbR = 10 * Math.log10(sR / n + 1e-20);
  const silent = ch > 1 && Math.abs(dbL - dbR) >= 40 ? (dbL > dbR ? 1 : 2) : 0;
  const t50 = 10 ** (-50 / 20), t60 = 10 ** (-60 / 20);
  let a = 0; while (a < n && Math.abs(mono[a]) <= t50) a++;
  let z = n - 1; while (z > 0 && Math.abs(mono[z]) <= t60) z--;
  const dur = (n / SR) * 1000, lead = a >= n ? 0 : Math.max(0, Math.round((a / SR) * 1000 - 4)), end = Math.min(Math.round(dur), Math.round(((z + 1) / SR) * 1000 + 20));
  let ss = 0; const lo = Math.round((lead / 1000) * SR), hi = Math.max(lo + 1, Math.round((end / 1000) * SR));
  for (let i = lo; i < hi && i < n; i++) ss += mono[i] * mono[i];
  const rms = 10 * Math.log10(ss / Math.max(1, Math.min(hi, n) - lo) + 1e-20);
  const mm = mMax(mono), short = dur < 400, refLevel = short || !Number.isFinite(mm) ? rms + 2 : mm;
  const g = Math.min(GMAX, Math.max(GMIN, REF - refLevel));
  return { rel, ch, dur: Math.round(dur), mMax: +mm.toFixed(1), rms: +rms.toFixed(1), lead, end: Math.max(end, lead + 1), silent, g: +g.toFixed(1), clamped: g !== REF - refLevel };
}

async function pool(items, fn, n) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

const files = [];
for (const d of Object.keys(DIRS)) for (const r of walk(path.join(ASSETS, d))) files.push(`${d}/${r}`);
const list = ONLY ? ONLY.split(',') : files;
let done = 0;
const res = await pool(list, async (rel) => {
  const m = measure(rel, await decode(path.join(ASSETS, rel)));
  if (++done % 200 === 0) process.stderr.write(`  ${done}/${list.length}\n`);
  return m;
}, JOBS);

if (ONLY) { for (const r of res) console.log(JSON.stringify(r)); process.exit(0); }

const dirs = {};
for (const [d, ext] of Object.entries(DIRS)) dirs[d] = { ext, files: {} };
for (const r of res) {
  const d = r.rel.slice(0, r.rel.indexOf('/')), rest = r.rel.slice(d.length + 1), ext = DIRS[d];
  dirs[d].files[rest.endsWith(ext) ? rest.slice(0, -ext.length) : rest] = [r.g, r.lead, r.end, r.silent];
}
for (const d of Object.values(dirs)) d.files = Object.fromEntries(Object.entries(d.files).sort(([a], [b]) => (a < b ? -1 : 1)));
const json = JSON.stringify({ ref: REF, dirs }).replace(/\],"/g, '],\n"');
fs.writeFileSync(path.join(ROOT, 'src/data/audio-meta.json'), json + '\n');
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
for (const d of Object.keys(DIRS)) {
  const rs = res.filter((r) => r.rel.startsWith(d + '/')), mm = rs.map((r) => r.mMax).filter(Number.isFinite).sort((a, b) => a - b), ld = rs.map((r) => r.lead).sort((a, b) => a - b);
  console.log(`${d}: ${rs.length} files; M max p5/p50/p95 ${q(mm, 0.05)} / ${q(mm, 0.5)} / ${q(mm, 0.95)} LUFS; lead p50 ${q(ld, 0.5)} ms, >= 80 ms: ${ld.filter((v) => v >= 80).length}; one channel only: ${rs.filter((r) => r.silent).length} (left ${rs.filter((r) => r.silent === 1).length}, right ${rs.filter((r) => r.silent === 2).length}); gain clamped: ${rs.filter((r) => r.clamped).map((r) => r.rel.slice(d.length + 1)).join(' ') || 'none'}`);
}
console.log(`src/data/audio-meta.json: ${res.length} files, ${(json.length / 1024).toFixed(1)} KB`);
