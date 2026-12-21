// Re-encode the textures inside GLBs as WebP (EXT_texture_webp; three's GLTFLoader reads it), capped at 1024 px.
// Geometry, attributes, materials and animation are left exactly as they are.
//   node tools/webp-glb.mjs <glb files...>
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
let before = 0, after = 0;
for (const f of process.argv.slice(2)) {
  const s0 = fs.statSync(f).size;
  const doc = await io.read(f);
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90, resize: [1024, 1024] }));
  const out = await io.writeBinary(doc);
  if (out.length < s0) { for (let k = 0; ; k++) { try { fs.writeFileSync(f, out); break; } catch (e) { if (k > 20) throw e; await new Promise((r) => setTimeout(r, 250)); } } before += s0; after += out.length; }
}
console.log(`${process.argv.length - 2} files: ${(before / 1e6).toFixed(0)} MB -> ${(after / 1e6).toFixed(0)} MB (only files that shrank are rewritten)`);
