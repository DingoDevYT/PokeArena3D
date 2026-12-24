import { BufferAttribute, DataTexture, ImageBitmapLoader, RGBAFormat, SRGBColorSpace, Texture, type AnimationClip, type Bone, type BufferGeometry, type Matrix4, type Object3D, type Quaternion, type SkinnedMesh, type Vector3 } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { AvatarIndex, PartDef } from './types';

/* Loading for the customiser: public/avatar/index.json, the part meshes and their textures. One promise per file, so
   any number of trainers share one download, one decoded geometry and one image per texture. */

const ROOT = `${import.meta.env.BASE_URL}avatar/`;
let indexP: Promise<AvatarIndex> | null = null;
let indexV: AvatarIndex | null = null;
const byId = new Map<string, PartDef>();

export function loadAvatarIndex(): Promise<AvatarIndex> {
  return (indexP ??= fetch(`${ROOT}index.json`).then(async (r) => {
    if (!r.ok) throw new Error(`avatar index: ${r.status}`);
    // a missing file comes back as the dev server's HTML page, not a 404
    const ix = (await r.json().catch(() => { throw new Error('avatar index: public/avatar/index.json is missing'); })) as AvatarIndex;
    for (const p of ix.parts) byId.set(p.id, p);
    indexV = ix;
    return ix;
  }).catch((e) => { indexP = null; throw e; }));
}
/** The index once loaded (null before). */
export const avatarIndex = () => indexV;
export const partById = (id: string | null | undefined) => (id ? byId.get(id) : undefined);

/** One joint of a part's skin, as the part file has it: its rest relative to its parent and its inverse bind. */
export interface PartJoint { name: string; parent: string | null; position: Vector3; quaternion: Quaternion; scale: Vector3; ibm: Matrix4 }
/** A part mesh ready for any trainer: shared geometry with skinIndex already in avatar-skeleton order. */
export interface PreparedMesh {
  id: string;
  /** strong: each vertex's strongest joint (an index into joints; the builder writes weights strongest first) */
  prims: { geometry: BufferGeometry; name: string; userData: Record<string, unknown>; strong: Uint16Array }[];
  joints: PartJoint[];   // the part's skin joints (rig joints and the chain bones it brings)
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const meshes = new Map<string, Promise<PreparedMesh>>();

/** Load and prepare mesh/<id>.glb. chainBase: where this part's own bones start in the skeleton (its slot's range). */
export function loadMesh(id: string, ix: AvatarIndex, chainBase: number): Promise<PreparedMesh> {
  const key = `${id}@${chainBase}`;
  let p = meshes.get(key);
  if (!p) {
    p = loader.loadAsync(`${ROOT}mesh/${id}.glb`).then((g) => prepare(id, g.scene, ix, chainBase));
    p.catch(() => meshes.delete(key));
    meshes.set(key, p);
  }
  return p;
}

function prepare(id: string, scene: Object3D, ix: AvatarIndex, chainBase: number): PreparedMesh {
  const sms: SkinnedMesh[] = [];
  scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) sms.push(o as SkinnedMesh); });
  if (!sms.length) throw new Error(`avatar mesh ${id}: no skinned mesh`);
  const sk = sms[0].skeleton;
  const rigIndex = new Map(ix.rig.joints.map((j, i) => [j.n, i]));
  // part-local joint -> avatar skeleton slot: rig joints keep their rig index, the part's own bones take its range
  let k = 0;
  const slot = sk.bones.map((b) => rigIndex.get(b.name) ?? chainBase + k++);
  // the file keeps the rig's hierarchy, but a rig joint the part isn't weighted to loads as a plain node, not a Bone:
  // the parent is known by name either way
  const joints: PartJoint[] = sk.bones.map((b: Bone, i) => ({
    name: b.name, parent: b.parent?.name || null,
    position: b.position.clone(), quaternion: b.quaternion.clone(), scale: b.scale.clone(), ibm: sk.boneInverses[i].clone(),
  }));
  const prims = sms.map((sm) => {
    const geo = sm.geometry, src = geo.getAttribute('skinIndex');
    const out = new Uint16Array(src.count * 4), strong = new Uint16Array(src.count);
    for (let i = 0; i < src.count; i++) { strong[i] = src.getComponent(i, 0); for (let c = 0; c < 4; c++) out[i * 4 + c] = slot[src.getComponent(i, c)] ?? 0; }
    geo.setAttribute('skinIndex', new BufferAttribute(out, 4));
    const m = (Array.isArray(sm.material) ? sm.material[0] : sm.material);
    return { geometry: geo, name: m.name, userData: { ...m.userData }, strong };
  });
  return { id, prims, joints };
}

/** Set by the host (the lab, later the battle): uploads a texture to the GPU as soon as a trainer has loaded it, so the
 *  frame that first draws it doesn't pay for the upload. Images decode off the main thread (ImageBitmap). */
export const avatarGPU: { upload?: (t: Texture) => void } = {};
const texLoader = new ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none' });
const textures = new Map<string, Promise<Texture>>();
/** tex/<id>.webp as a glTF-convention texture (sRGB, no flip). Shared: clone it to move its offset per trainer. */
export function loadTex(id: string): Promise<Texture> { return loadImage(`tex/${id}`, id, true); }
/** mask/<id>.webp: a dye mask (data, not colour: read as it is stored). Shared like textures. */
export function loadMask(id: string): Promise<Texture> { return loadImage(`mask/${id}`, `mask:${id}`, false); }
function loadImage(file: string, key: string, colour: boolean): Promise<Texture> {
  let p = textures.get(key);
  if (!p) {
    p = texLoader.loadAsync(`${ROOT}${file}.webp`).then((bmp) => {
      const t = new Texture(bmp as ImageBitmap);
      if (colour) t.colorSpace = SRGBColorSpace;
      t.flipY = false; t.anisotropy = 8; t.name = key; t.needsUpdate = true;
      return t;
    });
    p.catch(() => textures.delete(key));
    textures.set(key, p);
  }
  return p;
}
/** the 1x1 mask of a part worn as painted (black: no dye), shared by every trainer */
let noMask: Texture | null = null;
export function blankMask(): Texture {
  if (!noMask) { noMask = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat); noMask.needsUpdate = true; noMask.name = 'mask:none'; }
  return noMask;
}
/** The clip set for the rig (index.clips: clips.glb, tools/avatar/clips.mjs), shared by every trainer; [] without one. */
let clipsP: Promise<AnimationClip[]> | null = null;
export function loadAvatarClips(ix: AvatarIndex): Promise<AnimationClip[]> {
  if (!ix.clips) return Promise.resolve([]);
  return (clipsP ??= loader.loadAsync(`${ROOT}${ix.clips}`).then((g) => g.animations, (e) => { clipsP = null; console.warn('[avatar] clips', e); return []; }));
}

/** thumb/<id>.webp: the item's tile, baked in the lab (null while it hasn't been) */
export const thumbURL = (id: string) => `${ROOT}thumb/${id}.webp`;
