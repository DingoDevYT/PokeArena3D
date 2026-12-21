import { Box3, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, type Material } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Prop } from './props';

/* Pre-baked asset packs (tools/bake-city.mjs, tools/bake-arena-props.mjs): one root node per asset named "prop_<name>", geometry already
   in metres with the footprint centred and the base on y = 0 (kit pieces keep their own pivots). Materials keep the pack's textures;
   `tune` lets an arena regrade them (warm tint, emissive windows ...). The result is a Prop map, so props.ts' instanceProps /
   propObject and kit.ts' ownCopy / solids work on it unchanged. */
export type AssetTune = (mat: MeshStandardNodeMaterial, source: MeshStandardMaterial, asset: string) => Material | void;

export async function loadAssets(url: string, tune?: AssetTune): Promise<Map<string, Prop>> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const mats = new Map<Material, Material>();
  const out = new Map<string, Prop>();
  for (const root of gltf.scene.children) {
    const name = root.name.replace(/^prop_/, '');
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const parts: Prop['parts'] = [];
    const box = new Box3();
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      const src = mesh.material as MeshStandardMaterial;
      let material = mats.get(src);
      if (!material) {
        const nm = new MeshStandardNodeMaterial({
          color: src.color, map: src.map, normalMap: src.normalMap, roughness: src.roughness, metalness: src.metalness, emissive: src.emissive, emissiveMap: src.emissiveMap,
          emissiveIntensity: src.emissiveIntensity, side: src.side, transparent: src.transparent, opacity: src.opacity, alphaTest: src.alphaTest, vertexColors: src.vertexColors,
        });
        nm.name = src.name;
        material = tune?.(nm, src, name) ?? nm;
        mats.set(src, material);
      }
      parts.push({ geometry, material });
    });
    out.set(name, { name, parts, box });
  }
  return out;
}

/** One InstancedMesh per part of `prop`, one instance per matrix. */
export function instanceMatrices(prop: Prop, mats: Matrix4[], o: { shadow?: boolean; receive?: boolean } = {}) {
  const g = new Group(); g.name = prop.name;
  for (const part of prop.parts) {
    const im = new InstancedMesh(part.geometry, part.material, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = o.shadow ?? true; im.receiveShadow = o.receive ?? true; im.frustumCulled = false; im.name = prop.name;
    g.add(im);
  }
  return g;
}
