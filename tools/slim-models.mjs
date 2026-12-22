// Slim the battle models: drop redundant animation keyframes (resample) and re-encode with meshopt.
// The p3d / sv GLBs are mostly animation data (textures are already small WebP): a 11 MB model came out at 4 MB.
//   node tools/slim-models.mjs [--level medium|high] [--dry] [--out dir] file-or-dir...
// Writes in place (or into --out) only when the result is at least 8% smaller.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { meshopt, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const level = opt('--level', 'lossless'), out = opt('--out', ''), dry = flag('--dry');
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const files = args.flatMap((p) => statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('.glb')).map((f) => join(p, f)) : [p]);
let before = 0, after = 0, n = 0;
for (const f of files) {
  const size = statSync(f).size;
  try {
    const doc = await io.read(f);
    // lossless (default): only redundant keyframes go, geometry and UVs stay bit-exact (the eye-atlas detection
    // compares UV spans against hard thresholds), the buffers are re-compressed without lossy filters
    if (level === 'lossless') {
      await doc.transform(resample({ tolerance: 1e-4 }));
      doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    } else await doc.transform(resample({ tolerance: 1e-4 }), meshopt({ encoder: MeshoptEncoder, level }));
    const bytes = await io.writeBinary(doc);
    const keep = bytes.length < size * 0.92;
    before += size; after += keep ? bytes.length : size;
    if (keep) { n++; if (!dry) { const to = out ? join(out, basename(f)) : f; if (out) mkdirSync(out, { recursive: true }); writeFileSync(to, bytes); } }
    console.log(`${keep ? 'slim' : 'keep'} ${basename(f)} ${(size / 1e6).toFixed(2)} -> ${(bytes.length / 1e6).toFixed(2)} MB`);
  } catch (e) { before += size; after += size; console.log(`FAIL ${basename(f)} ${e.message}`); }
}
console.log(`${n}/${files.length} slimmed: ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB`);
