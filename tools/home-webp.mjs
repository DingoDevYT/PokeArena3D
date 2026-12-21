// HOME texture sheets to lossless WebP (same pixels, ~60% smaller) and the bindings (public/models/*_home.json) repointed.
// Run after any new HOME bake (fetch-home writes PNG).   node tools/home-webp.mjs
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const ROOT = path.resolve(import.meta.dirname, '..'), HOME = path.join(ROOT, 'public/models/home'), MODELS = path.join(ROOT, 'public/models');
let a = 0, b = 0, n = 0;
const pngs = fs.readdirSync(HOME, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => fs.readdirSync(path.join(HOME, d.name)).filter((f) => f.endsWith('.png')).map((f) => path.join(HOME, d.name, f)));
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (next < pngs.length) { const f = pngs[next++]; const out = f.replace(/\.png$/, '.webp'); const buf = await sharp(f).webp({ lossless: true, effort: 6 }).toBuffer(); a += fs.statSync(f).size; b += buf.length; fs.writeFileSync(out, buf); fs.unlinkSync(f); n++; } }));
let j = 0;
for (const f of fs.readdirSync(MODELS).filter((f) => /_home\.json$/.test(f))) { const p = path.join(MODELS, f), t = fs.readFileSync(p, 'utf8'); const u = t.replace(/(models\/home\/[^"]+)\.png"/g, '$1.webp"'); if (u !== t) { fs.writeFileSync(p, u); j++; } }
console.log(`${n} sheets: ${(a / 1e6).toFixed(0)} MB -> ${(b / 1e6).toFixed(0)} MB; ${j} bindings repointed`);
