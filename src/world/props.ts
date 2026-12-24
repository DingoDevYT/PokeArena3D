import {
  Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial,
  Object3D, Quaternion, Vector3, type Material, type Node, type Texture,
} from 'three/webgpu';
import {
  attribute, color, float, fract, luminance, mix, mx_noise_float, mx_worley_noise_float, normalViewGeometry, normalWorld, positionWorld, step, saturation, smoothstep,
  texture, vec3, vec4,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
export interface Placement { name: string; x: number; z: number; rot: number; scale: number; tint?: number }
import { swayNode, withWind } from './wind';
import { withTimeout } from '../engine/timeout';

const hex = (h: string) => color(new Color(h));

export interface Part { geometry: BufferGeometry; material: Material }
export interface Prop { name: string; parts: Part[]; box: Box3 }

/* Pack files (props.glb here, assets.ts' packs) are downloaded and parsed once a session (perf-audit P12: every arena build
   fetched and re-parsed 3.7 + 1.9 MB, 100-250 ms of main thread, at each title-demo swap). Their geometries and textures are
   shared by every arena built from them; each build makes its own materials (each arena grades them, and the near-lens mask
   and the hit flash change them). kit.ts done().dispose leaves what is shared. */
const SHARED = new WeakSet<object>();
/** a cached pack's geometry, one of its buffers or textures: shared by arenas, never disposed with one */
export const isShared = (o: object | null | undefined) => !!o && SHARED.has(o);
export function markShared(g: BufferGeometry, ...textures: (Texture | null | undefined)[]) {
  g.userData.shared = true; SHARED.add(g);
  for (const a of Object.values(g.attributes)) SHARED.add(a);
  if (g.index) SHARED.add(g.index);
  for (const t of textures) if (t) SHARED.add(t);
}
const packLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);   // tools/slim-models.mjs: meshopt, lossless
/** A pack's glTF, parsed by `parse` once per url and kept for the session. A stall rejects (each chunk that arrives restarts the
 *  clock) into the arena's fallback floor (bug-audit B06); a failed pack is asked again next time. */
export function loadPack<T>(cache: Map<string, Promise<T>>, url: string, parse: (scene: Group) => T): Promise<T> {
  let p = cache.get(url);
  if (!p) {
    p = withTimeout((kick) => packLoader.loadAsync(url, kick), 30000, url).then((g) => parse(g.scene));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

/* props.glb (art/quaternius/bake-world.mjs): one root node per prop, named after its source file.
   Each prop is flattened to (geometry baked in prop space, art-directed material) parts, ready to instance. */
/** Art-direction variants of the same kit: each arena grades the shared materials toward its own palette. */
export type Variant = 'grove' | 'shore' | 'ember' | 'snow' | 'plaza';

type PackProp = { name: string; parts: { geometry: BufferGeometry; src: MeshStandardMaterial }[]; box: Box3 };
const propPacks = new Map<string, Promise<PackProp[]>>();
function parseProps(scene: Group): PackProp[] {
  const out: PackProp[] = [];
  for (const root of [...scene.children]) {
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const name = root.name.replace(/^prop_/, '');
    const parts: PackProp['parts'] = [];
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      const src = mesh.material as MeshStandardMaterial;
      if (isFoliage(src.name)) sphericalNormals(geometry);
      heightAttribute(geometry);
      parts.push({ geometry, src });
    });
    // Pivot = footprint centre at the base, so instances rotate in place and sit on the ground.
    const box = new Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
    const c = box.getCenter(new Vector3());
    for (const p of parts) { p.geometry.translate(-c.x, -box.min.y, -c.z); p.geometry.computeBoundingBox(); }
    box.translate(new Vector3(-c.x, -box.min.y, -c.z));
    // the house's Grey (artMaterial names it Grey@art) is split into roof, trim, deck and footing
    if (name.startsWith('House')) for (const p of parts) if (p.src.name === 'Grey') classifyIslands(p.geometry, box.max.y);
    for (const p of parts) markShared(p.geometry, p.src.map, p.src.normalMap);
    out.push({ name, parts, box });
  }
  return out;
}

export async function loadProps(url: string, variant: Variant = 'grove') {
  const pack = await loadPack(propPacks, url, parseProps);
  const shared = new Map<Material, Material>();
  const props = new Map<string, Prop>();
  for (const pp of pack) {
    const parts = pp.parts.map(({ geometry, src }) => {
      // Flat-coloured building materials are re-art-directed per prop; textured nature materials are shared.
      const key = src.map ? src : undefined;
      const material = (key && shared.get(key)) ?? artMaterial(src, pp.name, variant);
      if (key) shared.set(key, material);
      return { geometry, material };
    });
    props.set(pp.name, { name: pp.name, parts, box: pp.box.clone() });
  }
  return props;
}

const isFoliage = (name: string) => /^Leaves|^Leaf/.test(name);

/* The house's "Grey" material covers roof shingles, window/door frames, the porch deck and the footing. Split it by
   connected pieces (welded by position): mostly-sloped pieces are roof, low flat pieces are deck or footing, the rest
   is trim. Writes a per-vertex 'part' attribute: 0 roof, 1 trim, 2 deck, 3 footing. */
function classifyIslands(g: BufferGeometry, height: number) {
  const pos = g.attributes.position, idx = g.index;
  const tri = idx ? idx.count / 3 : pos.count / 3, vi = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  const q = height * 1e-4, key = (i: number) => `${Math.round(pos.getX(i) / q)},${Math.round(pos.getY(i) / q)},${Math.round(pos.getZ(i) / q)}`;
  const ids = new Map<string, number>(), vid = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) { const k = key(i); if (!ids.has(k)) ids.set(k, ids.size); vid[i] = ids.get(k)!; }
  const parent = Int32Array.from({ length: ids.size }, (_, i) => i);
  const find = (a: number): number => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  for (let t = 0; t < tri; t++) { const a = find(vid[vi(t, 0)]); parent[find(vid[vi(t, 1)])] = a; parent[find(vid[vi(t, 2)])] = a; }
  const stats = new Map<number, { area: number; slope: number; up: number; minY: number; maxY: number }>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(pos, vi(t, 0)); b.fromBufferAttribute(pos, vi(t, 1)); c.fromBufferAttribute(pos, vi(t, 2));
    n.subVectors(b, a).cross(c.clone().sub(a));
    const area = n.length() / 2, ny = Math.abs(n.normalize().y);
    const r = find(vid[vi(t, 0)]);
    const st = stats.get(r) ?? stats.set(r, { area: 0, slope: 0, up: 0, minY: Infinity, maxY: -Infinity }).get(r)!;
    st.area += area;
    if (ny > 0.2 && ny < 0.97) st.slope += area;
    if (ny >= 0.97) st.up += area;
    st.minY = Math.min(st.minY, a.y, b.y, c.y); st.maxY = Math.max(st.maxY, a.y, b.y, c.y);
  }
  const kind = new Map<number, number>();
  for (const [r, st] of stats) {
    kind.set(r, st.slope > st.area * 0.25 ? 0
      : st.maxY < height * 0.06 && st.minY < height * 0.01 ? 3
      : st.up > st.area * 0.4 && st.maxY < height * 0.16 ? 2
      : 1);
  }
  const part = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) part[i] = kind.get(find(vid[i]))!;
  g.setAttribute('part', new BufferAttribute(part, 1));
}

/** Per-vertex 0..1 height within the part, so one shared material can shade every variant bottom-to-top. */
function heightAttribute(g: BufferGeometry) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!, p = g.attributes.position, h = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) h[i] = (p.getY(i) - min.y) / Math.max(1e-3, max.y - min.y);
  g.setAttribute('h01', new BufferAttribute(h, 1));
}

/* Stylised canopy shading: bend leaf-card normals towards "away from the canopy centre" so a tree lights like one soft
   blob (bright crown, shaded underside) instead of hundreds of noisy cards. */
function sphericalNormals(g: BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!, c = b.getCenter(new Vector3());
  c.y -= (b.max.y - b.min.y) * 0.12;
  const p = g.attributes.position, n = g.attributes.normal, v = new Vector3(), w = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c).normalize();
    w.fromBufferAttribute(n, i);
    v.lerp(w, 0.18).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
}

// ------------------------------------------------------------------------------------------------
// Art direction: every source material is rebuilt as a node material in the warm, saturated palette.
// ------------------------------------------------------------------------------------------------
function artMaterial(src: MeshStandardMaterial, prop: string, variant: Variant): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  m.name = `${src.name}@art`;
  const map = src.map as Texture | null;
  const tex = map ? texture(map) : undefined;
  const cutout = () => { m.alphaTest = 0.45; m.alphaToCoverage = true; m.side = DoubleSide; m.transparent = false; m.depthWrite = true; };
  // Every cutout material is foliage: it sways in the shared breeze (instances get a per-root 'wind' attribute).
  const sway = (flex: number) => { m.positionNode = swayNode(flex); m.userData.wind = true; };
  const h01 = attribute<'float'>('h01', 'float');

  switch (src.name) {
    case 'Leaves_NormalTree': { // round autumn canopies: deep red-orange underneath, apricot crown
      cutout();
      const l = luminance(tex!.rgb);
      const t = smoothstep(0.1, 0.95, h01.mul(0.75).add(l.mul(0.6)).sub(0.15));
      const c = variant === 'plaza' ? mix(mix(hex('#2f6f34'), hex('#5fa645'), smoothstep(0, 0.55, t)), hex('#b5dc6a'), smoothstep(0.55, 1, t)) : mix(mix(hex('#b0532c'), hex('#e3873d'), smoothstep(0, 0.55, t)), hex('#f8c46f'), smoothstep(0.55, 1, t));
      m.colorNode = vec4(c, tex!.a);
      m.normalNode = normalViewGeometry; // keep the spherical normals on both faces
      m.roughness = 1;
      sway(1);
      break;
    }
    case 'Leaves_Pine': { // tall stylised pines: deep teal-green with lighter, warmer tips
      cutout();
      const l = luminance(tex!.rgb);
      const t = smoothstep(0.0, 1.0, h01.mul(0.55).add(l.mul(0.9)).sub(0.1));
      let pc: Node<'vec3'> = mix(hex('#24603f'), hex('#79b85c'), t);
      if (variant === 'snow') pc = mix(mix(hex('#1f4a4a'), hex('#4f8a78'), t), hex('#eef6ff'), smoothstep(-0.15, 0.4, h01.mul(0.6).add(l.mul(0.8)).sub(0.2)).mul(0.96));
      else if (variant === 'ember') pc = mix(hex('#3a3020'), hex('#8c6a2c'), t);
      m.colorNode = vec4(pc, tex!.a);
      m.normalNode = normalViewGeometry;
      m.roughness = 1;
      sway(0.8);
      break;
    }
    case 'Leaves_TwistedTree': { // bushes: lush green blobs
      cutout();
      const bt = smoothstep(0.05, 0.95, h01);
      m.colorNode = vec4(variant === 'shore' ? mix(hex('#5f8a3a'), hex('#c3c764'), bt) : variant === 'snow' ? mix(hex('#4d6e68'), hex('#dfeef5'), bt.mul(0.9)) : variant === 'ember' ? mix(hex('#4a3a24'), hex('#b0702c'), bt) : mix(hex('#2f7a2c'), hex('#8ccc48'), bt), tex!.a);
      m.normalNode = normalViewGeometry;
      sway(1);
      break;
    }
    case 'Leaves': // shared atlas: broad tropical leaves, ferns, clover — keep painted detail, push saturation + warmth
    case 'Grass':
    case 'Flowers': {
      cutout();
      const warm = vec3(1.04, 1.06, 0.82);
      let base: Node<'vec3'> = saturation(tex!.rgb, src.name === 'Flowers' ? 1.1 : 1.05).mul(warm);
      if (variant === 'shore') base = base.mul(vec3(1.25, 1.08, 0.62));
      else if (variant === 'snow') base = mix(base, vec3(0.86, 0.93, 0.97).mul(luminance(base).add(0.5)), 0.55);
      else if (variant === 'ember') base = base.mul(vec3(1.2, 0.75, 0.4));
      const lift = src.name === 'Flowers' ? float(1) : mix(float(0.78), float(1.12), h01);
      m.colorNode = vec4(base.mul(lift), tex!.a);
      sway(src.name === 'Grass' ? 1.3 : 1);
      break;
    }
    case 'Bark_DeadTree':
    case 'Bark_TwistedTree':
    case 'Bark_NormalTree': { // warm grey-brown bark: keep the painted grain, drop the source's red cast
      const bl = smoothstep(0.08, 0.5, luminance(tex!.rgb));
      m.colorNode = variant === 'shore' ? mix(hex('#8f7f6c'), hex('#e6d9c2'), bl) : variant === 'snow' ? mix(hex('#4a4a56'), hex('#a9a9b6'), bl) : variant === 'ember' ? mix(hex('#17110f'), hex('#4d3a30'), bl) : mix(hex('#4a3226'), hex('#a27b5c'), bl);
      m.userData.bark = { map, normalMap: src.normalMap }; // reused by procedural logs and stumps
      m.normalMap = src.normalMap; m.normalScale.set(0.6, 0.6);
      break;
    }
    case 'Rocks':
    case 'PathRocks': { // clean painterly stone, no moss: cool lavender-grey underneath to warm pale-grey tops
      const l = luminance(tex!.rgb);
      const t = smoothstep(0.1, 0.8, l.mul(0.7).add(h01.mul(0.5)));
      let rc: Node<'vec3'> = src.name === 'Rocks' ? mix(hex('#5d5a6b'), hex('#bab3ab'), t) : mix(hex('#6a6170'), hex('#a39890'), t);
      if (variant === 'shore') rc = mix(mix(hex('#6b5a52'), hex('#d9c3a0'), t), hex('#3f4a44'), smoothstep(0.22, 0.0, h01).mul(0.55));
      else if (variant === 'snow') rc = mix(mix(hex('#4c5666'), hex('#aab6c6'), t), hex('#f4f9ff'), smoothstep(0.5, 0.82, normalWorld.y).mul(0.95));
      else if (variant === 'ember') {
        const crack = smoothstep(0.1, 0.0, mx_worley_noise_float(positionWorld.mul(1.7)).sub(0.04));
        rc = mix(mix(hex('#17151c'), hex('#4b4350'), t), hex('#ff6a1c'), crack.mul(smoothstep(0.65, 0.1, h01)).mul(0.9));
      }
      m.colorNode = rc;
      m.roughness = 0.85;
      break;
    }
    case 'Mushrooms':
      m.map = map;
      break;
    default:
      return flatMaterial(src, prop, m, variant);
  }
  return m;
}

/** Painted boards: base colour with per-board grain and dark seams every `board` metres along `along` (default world y). */
export const plank = (base: string, dark: string, board = 0.22, along: Node<'float'> = positionWorld.y) => {
  const y = along.div(board);
  const seam = smoothstep(0.0, 0.08, fract(y)).mul(smoothstep(1.0, 0.9, fract(y)));
  const grain = mx_noise_float(vec3(positionWorld.x.mul(0.8), y.floor().mul(3.1), positionWorld.z.mul(0.8))).mul(0.5).add(0.5);
  return mix(hex(dark), mix(hex(base), hex(base).mul(1.12), grain), seam);
};

/* Flat-shaded Quaternius buildings: recoloured per prop, with procedural wood siding so the farmhouse reads as timber. */
function flatMaterial(src: MeshStandardMaterial, prop: string, m: MeshStandardNodeMaterial, variant: Variant = 'grove'): Material {
  const name = src.name;
  if (prop.startsWith('House')) {
    if (name === 'Grey') {
      // Pieces classified at load (classifyIslands): roof shingles, trim, porch deck, stone footing.
      const part = attribute<'float'>('part', 'float');
      const is = (k: number) => step(k - 0.5, part).mul(step(part, k + 0.5));
      const shingle = mx_noise_float(vec3(positionWorld.mul(1.7))).mul(0.06);
      let c = hex('#3b8d99').mul(shingle.add(1)).mul(is(0));                                            // teal roof
      c = c.add(hex('#efe2c8').mul(is(1)));                                                              // cream trim
      c = c.add(plank('#a8724a', '#6e4228', 0.16, positionWorld.x).mul(is(2)));                          // porch deck
      const footing = mix(hex('#958a84'), plank('#a8724a', '#6e4228', 0.16, positionWorld.x), step(0.9, normalWorld.y));
      m.colorNode = c.add(footing.mul(is(3)));                                                          // stone footing, deck boards on top
      m.roughness = 0.8;
    }
    else if (name === 'White') m.colorNode = plank('#b98354', '#6e4228');                         // timber siding
    else if (name === 'Brown') m.colorNode = hex('#7b4b2e');                                       // posts, rails
    else if (name === 'DarkGrey') { m.colorNode = hex('#2c4650'); m.roughness = 0.35; }          // window glass
    else m.color = src.color;
    return m;
  }
  if (prop.startsWith('Fence')) { m.colorNode = variant === 'shore' ? plank('#e0cfae', '#9d8862', 0.18) : variant === 'snow' ? plank('#b7c0cc', '#6a7686', 0.18) : variant === 'ember' ? plank('#3a2f2c', '#1c1514', 0.18) : plank('#a8754c', '#74492e', 0.18); return m; }
  const recolor: Record<string, string> = {
    White: '#f1e6d2', LightRed: '#d0573a', DarkRed: '#a23d2b', RoofBlack: '#2f8796', Brown: '#9a6038', Grey: '#9c9aa3', DarkGrey: '#545460', Black: '#2a2a30',
  };
  m.color = new Color(recolor[name] ?? `#${src.color.getHexString()}`);
  return m;
}

// ------------------------------------------------------------------------------------------------
// Instancing: one InstancedMesh per prop part, sharing a list of placements.
// ------------------------------------------------------------------------------------------------
const TINTS = ['#ffffff', '#ffe2c4', '#ffd0a6', '#fff2d8', '#ffc69a'].map((h) => new Color(h));
/** a prop group whose tallest copy stands under this (m) casts no shadow: path stones, ferns, mushrooms and small plants put
 *  a speck on the floor they stand on, for a whole instanced draw in the shadow pass (perf-audit P8) */
const SHADOW_MIN = 0.35;

export function instanceProps(props: Map<string, Prop>, list: Placement[], heightAt: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'props';
  const byName = new Map<string, Placement[]>();
  for (const p of list) (byName.get(p.name) ?? byName.set(p.name, []).get(p.name)!).push(p);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), t = new Vector3(), e = new Euler();
  for (const [name, items] of byName) {
    const prop = props.get(name);
    if (!prop) { console.warn(`world: no prop "${name}"`); continue; }
    const ys = items.map((it) => heightAt(it.x, it.z) - 0.02 * it.scale);
    let top = 0;
    for (const it of items) top = Math.max(top, prop.box.max.y * it.scale);
    for (const part of prop.parts) {
      const geo = part.material.userData.wind ? withWind(part.geometry, items.map((it, i) => [it.x, ys[i], it.z, prop.box.max.y * it.scale])) : part.geometry;
      const im = new InstancedMesh(geo, part.material, items.length);
      im.name = `${name}`;
      items.forEach((it, i) => {
        q.setFromEuler(e.set(0, it.rot, 0));
        t.set(it.x, ys[i], it.z);
        im.setMatrixAt(i, m.compose(t, q, s.setScalar(it.scale)));
        if (it.tint !== undefined && isFoliage(part.material.name)) im.setColorAt(i, TINTS[it.tint % TINTS.length]);
      });
      im.castShadow = top >= SHADOW_MIN && !/^(Pebble|Grass|Clover|Tall_Grass|Flower)/.test(name);
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }
  return group;
}

/** A single (non-instanced) copy of a prop, scaled so its footprint is `width` metres wide. */
export function propObject(prop: Prop, width?: number) {
  const root = new Object3D();
  for (const part of prop.parts) {
    const mesh = new Mesh(part.geometry, part.material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  const size = prop.box.getSize(new Vector3());
  const k = width ? width / Math.max(size.x, size.z) : 1;
  root.scale.setScalar(k);
  root.position.y = -prop.box.min.y * k;
  const wrap = new Group();
  wrap.add(root);
  return wrap;
}
