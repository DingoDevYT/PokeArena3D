// Moves the customiser's item tiles into public/avatar/thumb/ (docs/customiser/README.md Phase 1: "every grid tile has a
// name and a picture"). The tiles are rendered by the game's own renderer in lab.html?avatar (window.avatarLab.bakeThumbs(),
// which saves 128 px WebP files into reports/avatar-thumbs/ through the dev server); this re-encodes them at 112 px and
// copies them in, one per part of public/avatar/index.json. Parts without a tile are listed; tiles of parts that no
// longer exist are left out.
//   node tools/avatar/thumbs.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC = path.join(ROOT, 'reports/avatar-thumbs'), DST = path.join(ROOT, 'public/avatar/thumb');
const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/avatar/index.json'), 'utf8'));
fs.mkdirSync(DST, { recursive: true });
let n = 0, bytes = 0;
const missing = [];
for (const p of ix.parts) {
  const f = path.join(SRC, `${p.id}.webp`);
  if (!fs.existsSync(f)) { missing.push(p.id); continue; }
  const buf = await sharp(f).resize(112, 112, { kernel: 'lanczos3' }).webp({ quality: 80, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(DST, `${p.id}.webp`), buf);
  n++; bytes += buf.length;
}
const ids = new Set(ix.parts.map((p) => p.id));
for (const f of fs.readdirSync(DST)) if (!ids.has(f.replace(/\.webp$/, ''))) fs.rmSync(path.join(DST, f));
console.log(`thumbs: ${n} tiles, ${(bytes / 1024).toFixed(0)} KB${missing.length ? `; missing ${missing.length}: ${missing.join(' ')}` : ''}`);
