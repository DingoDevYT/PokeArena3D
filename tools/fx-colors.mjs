// Effect-material colours from the raw HOME materials (tools/src/home/<dex>/mat/*.mat, Unity YAML): the fire / smoke blend
// shader's _BaseColor (the flame's body) and _LayerColor (its hot core), per species and material. The noise textures
// and scroll curves those shaders animate were never exported; src/engine/fxmat.ts redraws them procedurally in these
// colours.   node tools/fx-colors.mjs  ->  src/data/fx-colors.json
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), SRC = path.join(ROOT, 'tools/src/home'), out = {};
const col = (t, k) => { const m = t.match(new RegExp(`${k}: \\{r: ([\\d.e-]+), g: ([\\d.e-]+), b: ([\\d.e-]+)`)); return m ? [+(+m[1]).toFixed(3), +(+m[2]).toFixed(3), +(+m[3]).toFixed(3)] : null; };
for (const d of fs.readdirSync(SRC)) {
  const md = path.join(SRC, d, 'mat');
  if (!fs.existsSync(md)) continue;
  for (const f of fs.readdirSync(md)) {
    if (!f.endsWith('.mat')) continue;
    const t = fs.readFileSync(path.join(md, f), 'utf8');
    if (!/_Blend0Tex/.test(t)) continue;   // the blend (effect) shader
    const base = col(t, '_BaseColor'), layer = col(t, '_LayerColor');
    if (!base || !layer) continue;
    (out[d] ??= {})[f.replace(/^pm\d+_\d+_\d+-/, '').replace(/\.mat$/, '')] = { base, layer };
  }
}
fs.writeFileSync(path.join(ROOT, 'src/data/fx-colors.json'), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length, 'species:', Object.entries(out).map(([d, m]) => `${d}(${Object.keys(m).length})`).join(' '));
