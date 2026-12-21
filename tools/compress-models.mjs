// Shrink the model files the game ships so the build fits GitHub Pages (1 GB): drop clips the game never plays,
// quantize skin weights / joints / normals / tangents (positions and UVs stay float, so HOME's UV-transform bindings and
// the height fits are untouched), resample redundant animation keys, then meshopt-compress (EXT_meshopt_compression;
// models.ts gives GLTFLoader three's MeshoptDecoder). Originals are copied to tools/src/model-backup first, once.
//   node tools/compress-models.mjs <glb files...>      (paths under public/models)
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';

const ROOT = path.resolve(import.meta.dirname, '..'), BACKUP = path.join(ROOT, 'tools/src/model-backup');
// clips the game plays (models.ts GAME_CLIPS for Trinity names; SV files are already named for the game)
const TRINITY = [/_battlewait01_loop$/, /_defaultwait01_loop$/, /_walk01_loop$/, /_run01_loop$/, /_attack0[12]$/, /_rangeattack01$/, /_rangeattack02_(start|loop|end)$/, /_roar01$/, /_damage01$/, /_stun01_loop$/, /_down01_(start|loop)$/, /_sleep01_loop$/, /_glad01$/, /_eye01$/];
const GAME = /^(Idle|Wait|Walk_Loop|Run_Loop|Attack_Physical2?|Attack_Special|Special_(Start|Loop|End)|Roar|Hurt|Stun|Faint|Down_Loop|Sleep|Happy|Blink)$/;
const keepClip = (n) => GAME.test(n) || TRINITY.some((r) => r.test(n));

await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});

let before = 0, after = 0;
for (const f of process.argv.slice(2)) {
  const abs = path.resolve(f), rel = path.relative(path.join(ROOT, 'public'), abs), bak = path.join(BACKUP, rel);
  if (!fs.existsSync(bak)) { fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.copyFileSync(abs, bak); }
  const doc = await io.read(bak);
  for (const a of doc.getRoot().listAnimations()) if (!keepClip(a.getName())) a.dispose();
  // draco in, meshopt out: drop the draco extension so the writer doesn't re-encode with it
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
  await doc.transform(
    // never dedup MATERIALS: HOME / original rigs bind textures by material name, and their materials are all blank
    // (identical) until models.ts binds them, so a material dedup collapses every part onto one name (one texture)
    // keepAttributes: HOME materials carry no textures until models.ts binds them, so prune would think TEXCOORD_n unused
    // and strip every UV (each part then samples one texel: flat colours, Blastoise's blue shell)
    prune({ keepAttributes: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE, PropertyType.SKIN] }), resample(),
    quantize({ pattern: /^(NORMAL|TANGENT|JOINTS_\d|WEIGHTS_\d)$/, quantizeNormal: 10 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const out = await io.writeBinary(doc);
  // a dev server streaming the file can hold it open for a moment (Windows: UNKNOWN / EBUSY): retry
  for (let k = 0; ; k++) { try { fs.writeFileSync(abs, out); break; } catch (e) { if (k > 20) throw e; await new Promise((r) => setTimeout(r, 250)); } }
  const s0 = fs.statSync(bak).size; before += s0; after += out.length;
  if (process.argv.length < 8) console.log(rel, (s0 / 1e6).toFixed(2), '->', (out.length / 1e6).toFixed(2), 'MB');
}
console.log(`${process.argv.length - 2} files: ${(before / 1e6).toFixed(0)} MB -> ${(after / 1e6).toFixed(0)} MB`);
