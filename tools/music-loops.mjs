// Finds each music track's loop and loudness and writes src/data/music.json, which src/audio/music.ts plays from
// (docs/improve/audio-audit.md §5.1). Needs ffmpeg on PATH. Run it on any new or changed track.
//   node tools/music-loops.mjs            print the table
//   node tools/music-loops.mjs --write    also write src/data/music.json (entries with "manual": true are kept as they are)
// How: the battle rips are "intro + 2 loops + fade". A 10 ms log-energy envelope is autocorrelated over 15-100 s lags for
// the loop length L; L is then refined on the waveform itself (0.75 s windows across the repeat, cross-correlated at 4.4 kHz
// within 15 ms, then at the full rate within 0.5 ms, parabolic peak), and the median taken over the windows that correlate
// above 0.85 (the windows agree to about 1 µs, so L is written to the µs: rounding it to the ms, as an earlier version did,
// moved the seam 10-18 samples and left a click every loop). The repeat starts at the first window that keeps correlating;
// loopStart sits 1 s inside it (so a decoder offset between browsers, at most one MP3 frame, can't break the seam: only L has
// to be exact) and loopEnd = loopStart + L. Buffer tracks carry L in music.json, so tools/audio-check.mjs can hold loopEnd to it.
// A track with no repeat (correlation under 0.85) loops whole, from its first sound to where its ending fade starts, with a
// crossfade (0.3 s at least: a media element's start-up has to hide in it); the menu tracks (MUSIC in public/ui/world3d.js)
// stream through a media element and keep their position.
// Integrated loudness and true peak come from ffmpeg's ebur128; music.ts trims every track to the -14 LUFS reference.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..'), DIR = path.join(ROOT, 'public/assets/music'), OUT = path.join(ROOT, 'src/data/music.json');
const SR = 44100, WRITE = process.argv.includes('--write');

function decodeMono(file, sr = SR) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(sr), '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1']);
    const out = []; p.stdout.on('data', (d) => out.push(d)); p.on('error', rej);
    p.on('close', (c) => { if (c) return rej(new Error('ffmpeg failed: ' + file)); const b = Buffer.concat(out); res(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))); });
  });
}
/** integrated loudness (LUFS) and true peak (dBTP) of the file as it is (stereo), from ffmpeg's ebur128 summary on stderr */
function ebur(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stderr ?? '';
  const sum = r.slice(r.lastIndexOf('Summary:'));
  return { lufs: +(sum.match(/I:\s*(-?[\d.]+) LUFS/) ?? [])[1], tp: +(sum.match(/Peak:\s*(-?[\d.]+) dBFS/) ?? [])[1] };
}

/** normalised correlation of x[a..a+n) and x[b..b+n) */
function ncc(x, a, b, n) {
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const p = x[a + i], q = x[b + i]; sab += p * q; saa += p * p; sbb += q * q; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}
/** best lag in [lo, hi] (samples) for window a against a + lag, with a parabolic sub-sample peak */
function bestLag(x, a, n, lo, hi, step = 1) {
  let best = -2, bl = lo;
  const c = [];
  for (let L = lo; L <= hi; L += step) { const v = a + L + n <= x.length ? ncc(x, a, a + L, n) : -2; c.push(v); if (v > best) { best = v; bl = L; } }
  const k = (bl - lo) / step;
  let off = 0;
  if (k > 0 && k < c.length - 1) { const y0 = c[k - 1], y1 = c[k], y2 = c[k + 1], d = y0 - 2 * y1 + y2; if (d < 0) off = (0.5 * (y0 - y2)) / d; }
  return { lag: bl + off * step, corr: best };
}

/** onset strength every 10 ms: the rise of the log energy (half-wave rectified) */
function envelope(x, sr, hop = 0.01) {
  const H = Math.round(sr * hop), n = Math.floor(x.length / H), e = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < H; j++) { const v = x[i * H + j]; s += v * v; } const l = Math.log10(s / H + 1e-9); e[i] = Math.max(0, l - prev); prev = l; }
  return e;
}
/** loop-length candidates from the envelope's autocorrelation (lags 15..110 s): its strongest local peaks, best first */
function coarseLoops(env, dur, k = 40) {
  // the second pass may stop short of a full loop (sm-trainer: an 81 s loop in a 129 s file), so lags run up to 25 s from the end
  const lo = 1500, hi = Math.min(11000, Math.floor((dur - 25) * 100)), c = new Float32Array(hi + 2);
  for (let L = lo; L <= hi; L++) {
    const n = env.length - L; if (n < 1000) break;
    let sa = 0, sb = 0; for (let i = 0; i < n; i++) { sa += env[i]; sb += env[i + L]; }
    const ma = sa / n, mb = sb / n; let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < n; i++) { const p = env[i] - ma, q = env[i + L] - mb; ab += p * q; aa += p * p; bb += q * q; }
    c[L] = ab / Math.sqrt(aa * bb + 1e-12);
  }
  const peaks = [];
  for (let L = lo + 1; L < hi; L++) if (c[L] > c[L - 1] && c[L] >= c[L + 1]) peaks.push({ L: L / 100, corr: c[L] });
  peaks.sort((p, q) => q.corr - p.corr);
  const out = [];
  for (const p of peaks) { if (out.every((o) => Math.abs(o.L - p.L) > 0.5)) out.push(p); if (out.length >= k) break; }
  return out;
}

async function analyse(name) {
  const file = path.join(DIR, name), x = await decodeMono(file), dur = x.length / SR;
  const { lufs, tp } = ebur(file);
  // first sound, and where the ending fade starts (the last point the 0.5 s RMS is within 6 dB of the track's loud level)
  let a = 0; while (a < x.length && Math.abs(x[a]) <= 10 ** (-50 / 20)) a++;
  const env50 = []; const B = SR / 2; for (let i = 0; i + B <= x.length; i += B) { let s = 0; for (let j = 0; j < B; j++) s += x[i + j] * x[i + j]; env50.push(10 * Math.log10(s / B + 1e-12)); }
  const loud = [...env50].sort((p, q) => p - q)[Math.floor(env50.length * 0.75)];
  let f = env50.length - 1; while (f > 0 && env50[f] < loud - 6) f--;
  const fadeAt = +((f + 1) * 0.5).toFixed(1);
  const out = { name, dur: +dur.toFixed(2), lufs, tp, lead: +(a / SR).toFixed(3), fadeAt };
  const W = Math.round(0.75 * SR), dec = 10, xd = new Float32Array(Math.floor(x.length / dec));
  for (let i = 0; i < xd.length; i++) { let s = 0; for (let j = 0; j < dec; j++) s += x[i * dec + j]; xd[i] = s / dec; }
  // the waveform check of a candidate length: 0.75 s windows (every `every` of them) over the region both copies cover
  const check = (Lsec, every = 1) => {
    const Lc = Math.round(Lsec * SR), lags = [];
    for (let t = Math.round(2 * SR); t + Lc + W + SR < x.length; t += W * every) {
      const r1 = bestLag(xd, Math.floor(t / dec), Math.floor(W / dec), Math.floor((Lc - 0.015 * SR) / dec), Math.ceil((Lc + 0.015 * SR) / dec));
      if (r1.corr < 0.6) continue;
      const L1 = Math.round(r1.lag * dec), r2 = bestLag(x, t, W, L1 - 22, L1 + 22);
      if (r2.corr > 0.85) lags.push({ t: t / SR, L: r2.lag / SR, c: r2.corr });
    }
    return lags;
  };
  const cands = coarseLoops(envelope(x, SR), dur);
  out.coarse = cands[0] ?? { L: 0, corr: 0 };
  // every candidate gets a quick look (every 4th window); the one the most windows confirm is measured in full
  let bestC = null, bestN = 0;
  for (const c of cands) { const n = check(c.L, 4).length; if (n > bestN) { bestN = n; bestC = c; } }
  const lags = bestC && bestN >= 3 ? check(bestC.L) : [];
  if (lags.length < 8) return { ...out, loop: null, windows: lags.length };
  const Ls = lags.map((l) => l.L).sort((p, q) => p - q), L = Ls[Ls.length >> 1];
  const spread = (Ls[Math.floor(Ls.length * 0.9)] - Ls[Math.floor(Ls.length * 0.1)]) * 1000;
  // where the repeat starts: the first quarter-second step from which 0.75 s windows keep correlating at L (8 in a row)
  const Ln = L * SR; let from = null;
  for (let t = 0; t + Ln + W < x.length; t += SR / 4) {
    let ok = true;
    for (let k = 0; k < 8 && ok; k++) { const s = Math.round(t + k * W); if (s + Ln + W >= x.length || ncc(x, s, Math.round(s + Ln), W) < 0.85) ok = false; }
    if (ok) { from = t / SR; break; }
  }
  if (from === null) return { ...out, loop: null, windows: lags.length };
  const loopStart = +(from + 1).toFixed(3), Lus = +L.toFixed(6);
  return { ...out, loop: { L: Lus, from: +from.toFixed(2), loopStart, loopEnd: +(loopStart + Lus).toFixed(6), windows: lags.length, spreadMs: +spread.toFixed(3), medCorr: +lags.map((l) => l.c).sort((p, q) => p - q)[lags.length >> 1].toFixed(3) } };
}

const musicLine = fs.readFileSync(path.join(ROOT, 'public/ui/world3d.js'), 'utf8').match(/^window\.MUSIC = (\{.*\});$/m)?.[1] ?? '';
const menu = new Set([...musicLine.matchAll(/'(assets\/music\/[^']+)'/g)].map((m) => m[1]));
const names = fs.readdirSync(DIR).filter((f) => /\.(mp3|ogg)$/.test(f)).sort();
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { tracks: {} };
const tracks = {};
for (const name of names) {
  const r = await analyse(name), src = `assets/music/${name}`;
  const lp = r.loop;
  console.log(`${name.padEnd(26)} ${String(r.dur).padStart(6)} s  ${String(r.lufs).padStart(5)} LUFS  tp ${String(r.tp).padStart(4)}  lead ${r.lead.toFixed(3)}  fade ${r.fadeAt}  ` +
    (lp ? `L ${lp.L.toFixed(6)} (from ${lp.from}; ${lp.windows} windows, med ${lp.medCorr}, p10-p90 ${lp.spreadMs} ms) -> ${lp.loopStart.toFixed(3)}..${lp.loopEnd.toFixed(6)}` : `no repeat (coarse ${r.coarse.L} s, corr ${r.coarse.corr.toFixed(2)})`));
  if (prev.tracks?.[src]?.manual) { tracks[src] = prev.tracks[src]; continue; }
  const isMenu = menu.has(src), faded = r.fadeAt < r.dur - 1;
  tracks[src] = lp && !isMenu
    ? { lufs: r.lufs, tp: r.tp, kind: 'buffer', loopStart: lp.loopStart, loopEnd: lp.loopEnd, L: lp.L, dur: r.dur }
    : { lufs: r.lufs, tp: r.tp, kind: 'element', loopStart: r.lead, loopEnd: faded ? r.fadeAt : r.dur, xfade: faded ? 1.5 : 0.3, dur: r.dur };
}
if (WRITE) {
  const json = JSON.stringify({ ref: -14, tracks }, null, 1).replace(/\n\s+"(lufs|tp|kind|loopStart|loopEnd|L|xfade|dur|manual)"/g, ' "$1"').replace(/\n\s+\}/g, ' }');
  fs.writeFileSync(OUT, json + '\n');
  console.log('wrote', path.relative(ROOT, OUT));
}
