import { Box3, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, type BufferGeometry, type Material } from 'three/webgpu';
import { loadPack, markShared, type Prop } from './props';

/* Pre-baked asset packs (tools/bake-city.mjs, tools/bake-arena-props.mjs): one root node per asset named "prop_<name>", geometry already
   in metres with the footprint centred and the base on y = 0 (kit pieces keep their own pivots). Materials keep the pack's textures;
   `tune` lets an arena regrade them (warm tint, emissive windows ...). The result is a Prop map, so props.ts' instanceProps /
   propObject and kit.ts' ownCopy / solids work on it unchanged. A pack is parsed once a session (props.ts loadPack, perf-audit
   P12): its geometries and textures are shared by every arena built from it, the materials are each build's own. */
export type AssetTune = (mat: MeshStandardNodeMaterial, source: MeshStandardMaterial, asset: string) => Material | void;

type PackAsset = { name: string; parts: { geometry: BufferGeometry; src: MeshStandardMaterial }[]; box: Box3 };
const assetPacks = new Map<string, Promise<PackAsset[]>>();
function parseAssets(scene: Group): PackAsset[] {
  const out: PackAsset[] = [];
  for (const root of scene.children) {
    const name = root.name.replace(/^prop_/, '');
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const parts: PackAsset['parts'] = [];
    const box = new Box3();
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      const src = mesh.material as MeshStandardMaterial;
      markShared(geometry, src.map, src.normalMap, src.emissiveMap);
      parts.push({ geometry, src });
    });
    out.push({ name, parts, box });
  }
  return out;
}

export async function loadAssets(url: string, tune?: AssetTune): Promise<Map<string, Prop>> {
  const pack = await loadPack(assetPacks, url, parseAssets);
  const mats = new Map<Material, Material>();
  const out = new Map<string, Prop>();
  for (const pa of pack) {
    const parts = pa.parts.map(({ geometry, src }) => {
      let material = mats.get(src);
      if (!material) {
        const nm = new MeshStandardNodeMaterial({
          color: src.color, map: src.map, normalMap: src.normalMap, roughness: src.roughness, metalness: src.metalness, emissive: src.emissive, emissiveMap: src.emissiveMap,
          emissiveIntensity: src.emissiveIntensity, side: src.side, transparent: src.transparent, opacity: src.opacity, alphaTest: src.alphaTest, vertexColors: src.vertexColors,
        });
        nm.name = src.name;
        material = tune?.(nm, src, pa.name) ?? nm;
        mats.set(src, material);
      }
      return { geometry, material };
    });
    out.set(pa.name, { name: pa.name, parts, box: pa.box.clone() });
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
