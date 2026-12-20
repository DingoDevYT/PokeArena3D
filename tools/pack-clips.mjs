// Pack HOME clip JSON (tools/fetch-home.mjs -> public/models/NNN_home_gf.json, ~1.3 MB each, 940 MB in all) into a
// compact binary (NNN_home_gf.bin, ~8x smaller) so the game fits one GitHub Pages site. Lossless where it matters:
//   - a track that never changes keeps one key (two thirds of HOME tracks: bones the clip doesn't move)
//   - evenly spaced keys store t0 + step instead of a times array
//   - values are 16-bit, quantized per component between that component's min and max (a quaternion range of 2 is
//     3e-5 a step; positions scale with their own range)
// Layout: 'GFC1' | uint32 metaLength | meta JSON (utf-8) | padding to 4 | data. anim/gameFreakClips.ts reads it.
//   node tools/pack-clips.mjs [--delete]   (every public/models/*_home_gf.json; --delete removes the JSON after)
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(import.meta.dirname, '../public/models');
const del = process.argv.includes('--delete');
let before = 0, after = 0, n = 0;
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('_home_gf.json'))) {
  const src = path.join(DIR, f), clips = JSON.parse(fs.readFileSync(src, 'utf8'));
  const chunks = []; let off = 0;
  // every block starts on a 4-byte boundary (Float32Array views need it)
  const push = (buf) => { const o = off, pad = (4 - (buf.byteLength % 4)) % 4; chunks.push(buf); if (pad) chunks.push(new ArrayBuffer(pad)); off += buf.byteLength + pad; return o; };
  const meta = clips.map((c) => ({
    ...c, tracks: c.tracks.map((t) => {
      const keys = t.times.length, stride = t.values.length / keys, out = { name: t.name, type: t.type, stride };
      let still = true;
      for (let i = stride; i < t.values.length && still; i++) if (Math.abs(t.values[i] - t.values[i % stride]) > 1e-5) still = false;
      if (still) return { ...out, times: [t.times[0] ?? 0], values: t.values.slice(0, stride) };
      const t0 = t.times[0], dt = keys > 1 ? (t.times[keys - 1] - t0) / (keys - 1) : 0;
      if (t.times.every((x, i) => Math.abs(x - (t0 + i * dt)) < 1e-4)) Object.assign(out, { n: keys, t0, dt });
      else Object.assign(out, { n: keys, timesAt: push(Float32Array.from(t.times).buffer) });
      const min = [], max = [];
      for (let k = 0; k < stride; k++) { let lo = Infinity, hi = -Infinity; for (let i = k; i < t.values.length; i += stride) { lo = Math.min(lo, t.values[i]); hi = Math.max(hi, t.values[i]); } min.push(lo); max.push(hi); }
      const q = new Uint16Array(t.values.length);
      for (let i = 0; i < t.values.length; i++) { const k = i % stride, r = max[k] - min[k]; q[i] = r > 0 ? Math.round(((t.values[i] - min[k]) / r) * 65535) : 0; }
      return Object.assign(out, { min, max, valuesAt: push(q.buffer) });
    }),
  }));
  const head = Buffer.from(JSON.stringify(meta), 'utf8'), pad = (4 - ((8 + head.length) % 4)) % 4;
  const top = Buffer.alloc(8); top.write('GFC1', 0, 'latin1'); top.writeUInt32LE(head.length, 4);
  const bin = Buffer.concat([top, head, Buffer.alloc(pad), ...chunks.map((c) => Buffer.from(c))]);
  fs.writeFileSync(src.replace(/\.json$/, '.bin'), bin);
  before += fs.statSync(src).size; after += bin.length; n++;
  if (del) fs.rmSync(src);
}
console.log(`${n} files: ${(before / 1e6).toFixed(0)} MB -> ${(after / 1e6).toFixed(0)} MB`);
