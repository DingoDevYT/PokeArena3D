// Source-engine VTF -> PNG (the full-size mip of frame 0; DXT1 / DXT5 / BGRA8888 / BGR888 / RGBA8888).
//   node tools/vtf2png.mjs <in.vtf> <out.png>
import fs from 'node:fs';
import zlib from 'node:zlib';

const [src, out] = process.argv.slice(2);
const b = fs.readFileSync(src);
if (b.toString('latin1', 0, 4) !== 'VTF\0') throw new Error('not a VTF');
const w = b.readUInt16LE(16), h = b.readUInt16LE(18), fmt = b.readInt32LE(52);
const FMT = { 0: ['rgba', 4], 2: ['rgb', 3], 3: ['bgr', 3], 12: ['bgra', 4], 13: ['dxt1', 0.5], 15: ['dxt5', 1] };
const [kind, bpp] = FMT[fmt] ?? (() => { throw new Error('format ' + fmt); })();
const blocks = Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4));
const size = kind === 'dxt1' ? blocks * 8 : kind === 'dxt5' ? blocks * 16 : w * h * bpp;
const d = b.subarray(b.length - size);   // mips run smallest -> largest: the full-size image is last
const px = Buffer.alloc(w * h * 4);

const c565 = (v) => [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31];
function colorBlock(o, bx, by, dxt1) {
  const a = d.readUInt16LE(o), c = d.readUInt16LE(o + 2), A = c565(a), C = c565(c);
  const pal = [A, C], four = !dxt1 || a > c;
  pal.push(four ? A.map((x, i) => (2 * x + C[i]) / 3) : A.map((x, i) => (x + C[i]) / 2));
  pal.push(four ? A.map((x, i) => (x + 2 * C[i]) / 3) : [0, 0, 0]);
  const bits = d.readUInt32LE(o + 4);
  for (let i = 0; i < 16; i++) {
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x >= w || y >= h) continue;
    const k = (bits >> (2 * i)) & 3, p = (y * w + x) * 4;
    px[p] = pal[k][0]; px[p + 1] = pal[k][1]; px[p + 2] = pal[k][2];
    px[p + 3] = dxt1 && !four && k === 3 ? 0 : 255;
  }
}
function alphaBlock(o, bx, by) {
  const a0 = d[o], a1 = d[o + 1], pal = [a0, a1];
  for (let i = 1; i <= (a0 > a1 ? 6 : 4); i++) pal.push(a0 > a1 ? ((7 - i) * a0 + i * a1) / 7 : ((5 - i) * a0 + i * a1) / 5);
  if (a0 <= a1) pal.push(0, 255);
  let bits = 0n; for (let i = 0; i < 6; i++) bits |= BigInt(d[o + 2 + i]) << BigInt(8 * i);
  for (let i = 0; i < 16; i++) {
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x < w && y < h) px[(y * w + x) * 4 + 3] = pal[Number((bits >> BigInt(3 * i)) & 7n)];
  }
}
if (kind === 'dxt1' || kind === 'dxt5') {
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    if (kind === 'dxt5') { colorBlock(o + 8, bx, by, false); alphaBlock(o, bx, by); o += 16; } else { colorBlock(o, bx, by, true); o += 8; }
  }
} else {
  for (let i = 0; i < w * h; i++) {
    const s = i * bpp, p = i * 4;
    const [r, g, bl] = kind === 'bgra' || kind === 'bgr' ? [d[s + 2], d[s + 1], d[s]] : [d[s], d[s + 1], d[s + 2]];
    px[p] = r; px[p + 1] = g; px[p + 2] = bl; px[p + 3] = bpp === 4 ? d[s + 3] : 255;
  }
}

// PNG (RGBA8, no filter)
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(t), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
const raw = Buffer.alloc(h * (w * 4 + 1));
for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(out, w + 'x' + h, kind);
