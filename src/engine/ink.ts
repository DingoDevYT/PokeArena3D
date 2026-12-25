import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Matrix3, Matrix4, Mesh, MeshBasicNodeMaterial, Object3D, ShadowBaseNode, Skeleton, SkinnedMesh, ToonOutlinePassNode, Vector3, type Bone, type Camera, type Color, type InterleavedBufferAttribute, type Material, type Scene } from 'three/webgpu';
import { nodeObject } from 'three/tsl';

/* The bodies' ink outlines and shadow-map draws, with far fewer draw calls and the same pixels (renderer.ts view(); PF4).

   three's toonOutlinePass draws every toon mesh twice: a back-face hull pushed out along the normal in the ink colour, then
   the mesh; and the sun's shadow map draws every caster once more. A body is many meshes (an avatar trainer 7-9 parts, a
   Pokemon 4-12): its ink was 58 of the town green's 332 draws and 24 of a battle's 150, its shadow 28 more of the battle's.
   Here every opaque skinned part of one rig (one body) is inked by ONE draw, and drawn into the shadow map by one per side:
   its parts merged into one geometry, skinned by the body's own bones, drawn once the opaque list is down.
   - The same triangles. Each vertex keeps its position, normal and skin weights; the merged mesh copies the body's world,
     bind and bone matrices, so the shaders do the same arithmetic on the same numbers (bit-identical when the parts share
     their bind pose, as every body here does). Parts bound with different inverse bind matrices (HOME Pokemon) get a
     skeleton of their own over the same bones: the same products, the same matrices.
   - The same set. Only the parts three drew this frame are merged (a culled or hidden part, Blastoise's cannons, an eye
     that casts no shadow): each subset of a body's parts is its own small index buffer over the shared vertices (a
     variant), made the first time that subset shows and kept. Variants share their shaders, so a new one builds nothing.
   - The ink: the hulls go down after the opaque meshes instead of right before each one. A hull behind its own body fails
     the depth test where it used to be painted over, so the picture is the same but for exact depth ties, which now go to
     the hull: a few single pixels on body edges per frame (reports/pf4). Transparent toon meshes (glass, a body's fade
     twins) keep their outline right before them, as three draws it; so do props, instanced, morphing and multi-material
     meshes, and anything masked (world/lens.ts) or moved by a positionNode (its own outline material).
   - The shadow map holds the nearest depth, whatever the order: exact. Merged: opaque parts with no alpha test, alpha or
     displacement map, mask, depth or position node; one draw per shadow face (a DoubleSide part draws both faces, a
     FrontSide one its backs), with a plain material of that face (with no alpha test a part's map changes nothing in the
     depth, so the merged draw skips it: the cheapest shadow shader).
   - The end of the opaque list is a sentinel: an invisible mesh sorted after every opaque item (the largest group and
     render order), put in the scene for the pass's render only, never drawn. three hands it to the render-object function
     of the view and of the shadow map (rendered inside the view's render) like any other item; the merged draws go there.
   - Disposal: a part's 'dispose' event (toon.ts releaseDraws, when a body is thrown away) frees its body's merged geometry
     and drops the variants' render objects. A part added to a body later (the creator swapping a hat) rebuilds the body
     once; a body that keeps changing (32 rebuilds) is drawn part by part from then on.
   `merge = false` is three's own pass and shadow map, untouched (the A/B switch: R3D.battle.view.ink, ?perf=no-inkmerge). */

type DrawFn = (object: Object3D, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: unknown, lightsNode: unknown, clippingContext: unknown, passId?: string) => void;
interface Draws { getRenderObjectFunction(): DrawFn | null; setRenderObjectFunction(f: DrawFn | null): void; renderObject: DrawFn }
type Attr = BufferAttribute | InterleavedBufferAttribute;
type TypedArray = Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array;
type Mat = Material & {
  isMeshToonMaterial?: boolean; isMeshToonNodeMaterial?: boolean; wireframe?: boolean; alphaMap?: unknown; displacementMap?: unknown; shadowSide?: number | null;
  castShadowNode?: unknown; maskShadowNode?: unknown; maskNode?: unknown; depthNode?: unknown; castShadowPositionNode?: unknown; positionNode?: unknown;
};
type Pass = { _outlineMaterial: Material; _getOutlineMaterial(m: Material): Material };

const isToon = (m: Mat) => !!(m.isMeshToonMaterial || m.isMeshToonNodeMaterial);
/** a material whose shadow-map draw is plain depth: no alpha test, no maps or nodes that move or cut it */
const plainShadow = (m: Mat) => !m.transparent && !(m.alphaTest > 0) && !m.alphaMap && !m.displacementMap && !m.castShadowNode && !m.maskShadowNode
  && !m.maskNode && !m.depthNode && !m.castShadowPositionNode && !m.positionNode && !m.wireframe;
const BIG = 2 ** 52;
/** body subsets (index buffers) kept per body; past this, a new subset is drawn part by part */
const MAX_VARIANTS = 32;
/** rebuilds for a new part per rig before it is drawn part by part for good (the creator adds parts; a rebuild is < 1 ms) */
const MAX_REBUILDS = 32;
const NOOP_SHADOW = Object3D.prototype.onBeforeShadow, NOOP_SHADOW_AFTER = Object3D.prototype.onAfterShadow;
/** the face a material's shadow-map draw keeps (three's Renderer: its shadowSide, else the other side of a one-sided one) */
const shadowFace = (m: Mat) => (m.shadowSide ?? (m.side === FrontSide ? BackSide : m.side === BackSide ? FrontSide : DoubleSide)) as number;
/** a merged shadow draw's material: nothing but the face (no map: its depth is the parts', its shader the cheapest) */
const plainMats = new Map<number, Material>();
function plainFor(face: number) {
  let m = plainMats.get(face);
  if (!m) { m = new MeshBasicNodeMaterial(); m.shadowSide = face as typeof m.shadowSide; m.name = 'ink:shadow'; plainMats.set(face, m); }
  return m;
}

const arrOf = (a: Attr) => ((a as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as InterleavedBufferAttribute).data.array : (a as BufferAttribute).array) as TypedArray;
/** the stored (not normalised) k-th component of item i */
function rawAt(a: Attr, i: number, k: number) {
  if ((a as InterleavedBufferAttribute).isInterleavedBufferAttribute) { const ia = a as InterleavedBufferAttribute; return ia.data.array[i * ia.data.stride + ia.offset + k] as number; }
  return (a as BufferAttribute).array[i * a.itemSize + k] as number;
}
const getters = ['getX', 'getY', 'getZ', 'getW'] as const;

/** the topmost bone above a skeleton's first bone: one per rig, shared by every part bound to it */
function rigOf(s: Skeleton | undefined): Object3D | null {
  let b = s?.bones[0] as Object3D | undefined;
  if (!b) return null;
  while (b.parent && (b.parent as Bone).isBone) b = b.parent;
  return b;
}

/** a mesh that can join its body's draws: skinned (attached), one material, no morphs, the attributes they read */
function mergeable(m: SkinnedMesh) {
  const g = m.geometry, a = g.attributes;
  return !!(m.isSkinnedMesh && m.skeleton && m.bindMode === 'attached' && !Array.isArray(m.material) && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh
    && a.position && a.normal && a.skinIndex && a.skinWeight && a.skinIndex.itemSize === 4 && a.skinWeight.itemSize === 4
    && !g.morphAttributes.position?.length && !g.morphAttributes.normal?.length);
}

class Body {
  dead = false;
  /** the gather (InkPassNode.gather) it was last seen in, and its groups there (indices into that gather's groups) */
  frame = -1;
  present: number[] = [];
  readonly index = new Map<SkinnedMesh, number>();
  readonly geos: BufferGeometry[];
  private readonly attrs: Record<string, BufferAttribute> = {};
  private readonly lists: Uint32Array[] = [];
  private readonly total: number;
  private readonly bind = new Matrix4();
  private readonly skeleton: Skeleton;
  private readonly ownSkeleton: boolean;
  private readonly variants = new Map<number | string, SkinnedMesh>();
  private readonly onDispose = () => this.dispose();

  constructor(readonly rig: Object3D, readonly members: SkinnedMesh[], private readonly ink: Material, private readonly bodies: WeakMap<Object3D, Body | null>) {
    members.forEach((m, i) => this.index.set(m, i));
    this.geos = members.map((m) => m.geometry);
    const ref = members[0];
    this.bind.copy(ref.bindMatrix);
    // the bones: the first part's skeleton when every part's bone and inverse bind matrix is one of its own (the trainers,
    // one skeleton for all), else one over every distinct (bone, inverse) pair (HOME parts bind the same bones differently)
    const bones: Bone[] = [], inv: Matrix4[] = [];
    const remap = members.map((m) => {
      const s = m.skeleton, r = new Uint32Array(s.bones.length);
      for (let j = 0; j < s.bones.length; j++) {
        const b = s.bones[j], bi = s.boneInverses[j];
        let k = 0;
        for (; k < bones.length; k++) if (bones[k] === b && inv[k].equals(bi)) break;
        if (k === bones.length) { bones.push(b); inv.push(bi); }
        r[j] = k;
      }
      return r;
    });
    const rs = ref.skeleton;
    this.ownSkeleton = !(bones.length === rs.bones.length && bones.every((b, k) => b === rs.bones[k] && inv[k].equals(rs.boneInverses[k])));
    this.skeleton = this.ownSkeleton ? new Skeleton(bones, inv.map((m) => m.clone())) : rs;
    // parts bound with another bind matrix are moved into the first's bind space (none here: all share it)
    const invBind = new Matrix4().copy(this.bind).invert();
    const xf = members.map((m) => (m.bindMatrix.equals(this.bind) ? null : new Matrix4().multiplyMatrices(invBind, m.bindMatrix)));
    const counts = members.map((m) => m.geometry.attributes.position.count);
    this.total = counts.reduce((a, b) => a + b, 0);
    const base: number[] = [];
    counts.reduce((a, c, i) => { base[i] = a; return a + c; }, 0);
    this.attrs.position = this.merge('position', base, xf, 1);
    this.attrs.normal = this.merge('normal', base, xf, 0);
    this.attrs.skinWeight = this.merge('skinWeight', base, null, -1);
    // bone indices into the merged skeleton
    const si = new (bones.length > 65535 ? Uint32Array : Uint16Array)(this.total * 4);
    members.forEach((m, i) => {
      const a = m.geometry.attributes.skinIndex as Attr, r = remap[i], o = base[i] * 4;
      for (let v = 0; v < counts[i]; v++) for (let k = 0; k < 4; k++) si[o + v * 4 + k] = r[rawAt(a, v, k)] ?? 0;
    });
    this.attrs.skinIndex = new BufferAttribute(si, 4);
    // each part's triangles (its draw range), indices into the merged vertices
    members.forEach((m, i) => {
      const g = m.geometry, dr = g.drawRange, ix = g.index, n = ix ? ix.count : counts[i];
      const s = Math.min(n, dr.start), e = Math.min(n, dr.start + dr.count), L = new Uint32Array(Math.max(0, e - s));
      for (let j = 0; j < L.length; j++) L[j] = (ix ? (ix.array[s + j] as number) : s + j) + base[i];
      this.lists.push(L);
    });
    for (const m of members) { m.addEventListener('dispose', this.onDispose); bodies.set(m, this); }
  }

  /** one attribute over every part: the parts' own array type when they agree and nothing moves (bit-exact), else floats;
   *  w is the homogeneous coordinate for a move (1 a point, 0 a direction, -1 never moved) */
  private merge(name: string, base: number[], xf: (Matrix4 | null)[] | null, w: number) {
    const src = this.members.map((m) => m.geometry.getAttribute(name) as Attr), a0 = src[0], n = a0.itemSize;
    const C = arrOf(a0).constructor as new (len: number) => TypedArray;
    const same = src.every((a) => a.itemSize === n && arrOf(a).constructor === C && a.normalized === a0.normalized) && !xf?.some((x) => x);
    if (same) {
      const out = new C(this.total * n);
      src.forEach((a, i) => {
        const o = base[i] * n;
        if (!(a as InterleavedBufferAttribute).isInterleavedBufferAttribute) out.set((a as BufferAttribute).array.subarray(0, a.count * n) as TypedArray, o);
        else for (let v = 0; v < a.count; v++) for (let k = 0; k < n; k++) out[o + v * n + k] = rawAt(a, v, k);
      });
      return new BufferAttribute(out, n, a0.normalized);
    }
    const out = new Float32Array(this.total * n), t = new Vector3(), m3 = new Matrix3();
    src.forEach((a, i) => {
      const o = base[i] * n, x = xf?.[i];
      if (x && w === 0) m3.setFromMatrix4(x);
      for (let v = 0; v < a.count; v++) {
        for (let k = 0; k < n; k++) out[o + v * n + k] = (a as BufferAttribute)[getters[k]](v);
        if (x && n >= 3) {
          t.set(out[o + v * n], out[o + v * n + 1], out[o + v * n + 2]);
          if (w === 1) t.applyMatrix4(x); else t.applyMatrix3(m3);
          out[o + v * n] = t.x; out[o + v * n + 1] = t.y; out[o + v * n + 2] = t.z;
        }
      }
    });
    return new BufferAttribute(out, n, false);
  }

  /** the merged mesh of parts p (indices into members), placed for this frame; null past MAX_VARIANTS */
  variant(p: number[]): SkinnedMesh | null {
    p.sort((a, b) => a - b);
    const key: number | string = this.members.length <= 30 ? p.reduce((k, i) => k | (1 << i), 0) : p.join(',');
    let v = this.variants.get(key);
    if (!v) {
      if (this.variants.size >= MAX_VARIANTS) return null;
      let len = 0;
      for (const i of p) len += this.lists[i].length;
      const idx = new (this.total > 65535 ? Uint32Array : Uint16Array)(len);
      let o = 0;
      for (const i of p) { idx.set(this.lists[i], o); o += this.lists[i].length; }
      const g = new BufferGeometry();
      for (const k in this.attrs) g.setAttribute(k, this.attrs[k]);
      g.setIndex(new BufferAttribute(idx, 1));
      v = new SkinnedMesh(g, this.ink);
      v.name = 'ink:' + (this.members[0].name || 'body');
      v.skeleton = this.skeleton;
      v.bindMatrix.copy(this.bind);
      v.matrixAutoUpdate = false; v.matrixWorldAutoUpdate = false; v.frustumCulled = false;
      v.castShadow = false; v.receiveShadow = this.members[0].receiveShadow;   // part of three's shader key: the parts' own
      this.variants.set(key, v);
    }
    // the world and bind inverse of a part three drew this frame (every part shares them)
    const ref = this.members[p[0]];
    v.matrixWorld.copy(ref.matrixWorld);
    v.bindMatrixInverse.copy(ref.bindMatrixInverse);
    return v;
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    for (const m of this.members) { m.removeEventListener('dispose', this.onDispose); if (this.bodies.get(m) === this) this.bodies.delete(m); }
    if (this.bodies.get(this.rig) === this) this.bodies.delete(this.rig);
    for (const v of this.variants.values()) { (v as unknown as { dispatchEvent(e: { type: 'dispose' }): void }).dispatchEvent({ type: 'dispose' }); v.geometry.dispose(); }
    this.variants.clear();
    if (this.ownSkeleton) this.skeleton.dispose();
  }
}

type Pending = { mesh: SkinnedMesh; body: Body; material: Material; key: number };
type Gathered = { body: Body; key: number; p: number[]; material: Material };

/** the view's pass rendering now: its sentinel is in its scene, and the shadow map drawn inside its render merges too */
let ACTIVE: InkPassNode | null = null;

export class InkPassNode extends ToonOutlinePassNode {
  /** false: three's own pass and shadow map (every toon mesh inked by a draw of its own right before it, every caster drawn) */
  merge = true;
  /** false (with merge on): the shadow map drawn part by part as three does, the ink still merged (A/B of the shadow alone) */
  shadows = true;
  /** the last render's draws: merged ink and the parts it inked, parts inked one by one; merged shadow draws and their parts */
  readonly stats = { merged: 0, parts: 0, single: 0, shadowMerged: 0, shadowParts: 0 };
  /** mesh -> its body (null: drawn on its own), and rig root -> its body */
  private readonly inkBodies = new WeakMap<Object3D, Body | null>();
  private readonly inkRebuilt = new WeakMap<Object3D, number>();
  private readonly inkSentinel = new Group();
  private readonly inkMark: Mesh;
  private readonly inkPending: Pending[] = [];
  private readonly shadowPending: Pending[] = [];
  private inkRenderer: Draws | null = null;
  private inkLights: unknown = null;
  private inkClip: unknown = null;
  private shadowArgs: [unknown, unknown, string | undefined] = [null, null, undefined];
  private inkFrame = 0;

  constructor(scene: Scene, camera: Camera, color: Color, thickness: number, alpha: number) {
    super(scene, camera, nodeObject(color) as never, nodeObject(thickness) as never, nodeObject(alpha) as never);
    // the end of the opaque list: the largest group order and render order, never culled, every layer, no shadow
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    g.computeBoundingSphere();
    this.inkMark = new Mesh(g, (this as unknown as Pass)._outlineMaterial);
    this.inkMark.name = 'ink:sentinel';
    for (const o of [this.inkSentinel, this.inkMark]) { o.renderOrder = BIG; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; o.layers.enableAll(); }
    this.inkSentinel.add(this.inkMark);
  }

  /** the view's render-object function while merging: the ink of body parts gathered, everything else as three draws it */
  private readonly inkDraw: DrawFn = (object, sc, camera, geometry, material, group, lightsNode, clippingContext) => {
    const renderer = this.inkRenderer!;
    if (object === this.inkMark) { this.flushInk(renderer, sc, camera); return; }
    const m = material as Mat;
    // no ink under a see-through body part (Reuniclus' gel, glass, wing films): its opaque hull showed through it and blacked
    // the part out. The head-cam (portrait.ts) skips them the same way
    if (isToon(m) && m.wireframe === false && !m.userData.baseTransparent) {
      const pass = this as unknown as Pass, ink = pass._getOutlineMaterial(material);
      const body = ink === pass._outlineMaterial && !m.transparent && group == null && sc === this.scene ? this.bodyOf(object as SkinnedMesh) : null;
      if (body) { this.pend(this.inkPending, object as SkinnedMesh, body, material, 0); this.inkLights = lightsNode; this.inkClip = clippingContext; }
      else { renderer.renderObject(object, sc, camera, geometry, ink, group, lightsNode, clippingContext); this.stats.single++; }
    }
    renderer.renderObject(object, sc, camera, geometry, material, group, lightsNode, clippingContext);
  };
  /** pending entries, reused frame to frame (no garbage per draw) */
  private readonly pool: Pending[] = [];
  private pend(list: Pending[], mesh: SkinnedMesh, body: Body, material: Material, key: number) {
    const e = this.pool.pop() ?? ({} as Pending);
    e.mesh = mesh; e.body = body; e.material = material; e.key = key;
    list.push(e);
  }

  updateBefore(frame: unknown) {
    if (!this.merge) return super.updateBefore(frame as never);
    const renderer = (frame as { renderer: Draws }).renderer;
    const scene = this.scene as Scene, prev = renderer.getRenderObjectFunction(), prevActive = ACTIVE;
    const st = this.stats; st.merged = st.parts = st.single = st.shadowMerged = st.shadowParts = 0;
    this.inkPending.length = this.shadowPending.length = 0;
    this.inkRenderer = renderer;
    renderer.setRenderObjectFunction(this.inkDraw);
    scene.add(this.inkSentinel);
    ACTIVE = this;
    try {
      // PassNode's render (ToonOutlinePassNode's own would set its own function over this one)
      (Object.getPrototypeOf(ToonOutlinePassNode.prototype) as { updateBefore(f: unknown): void }).updateBefore.call(this, frame);
    } finally {
      ACTIVE = prevActive;
      renderer.setRenderObjectFunction(prev);
      scene.remove(this.inkSentinel);
      this.inkPending.length = this.shadowPending.length = 0;
      this.inkRenderer = this.inkLights = this.inkClip = this.shadowArgs[0] = this.shadowArgs[1] = null;
    }
  }

  /** the shadow map's render-object function while this pass renders (ShadowBaseNode patch below): body parts gathered, the
   *  rest drawn by three's own (`base`) */
  shadowDraw(base: DrawFn, object: Object3D, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: unknown, lightsNode: unknown, clippingContext: unknown, passId?: string) {
    const renderer = this.inkRenderer;
    if (renderer && scene === this.scene) {
      if (object === this.inkMark) { this.flushShadow(renderer, scene, camera); return; }
      const m = material as Mat;
      if (object.castShadow && group == null && plainShadow(m) && object.onBeforeShadow === NOOP_SHADOW && object.onAfterShadow === NOOP_SHADOW_AFTER) {
        const body = this.bodyOf(object as SkinnedMesh);
        if (body) {
          this.pend(this.shadowPending, object as SkinnedMesh, body, material, shadowFace(m));
          this.shadowArgs[0] = lightsNode; this.shadowArgs[1] = clippingContext; this.shadowArgs[2] = passId;
          return;
        }
      }
    }
    base(object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId);
  }

  /** the body a mesh joins (built the first time one of its parts is drawn), or null: drawn on its own */
  private bodyOf(mesh: SkinnedMesh): Body | null {
    let b = this.inkBodies.get(mesh);
    if (b === undefined) {
      if (!mesh.isSkinnedMesh || !mergeable(mesh)) { this.inkBodies.set(mesh, null); return null; }
      const rig = rigOf(mesh.skeleton);
      if (!rig) { this.inkBodies.set(mesh, null); return null; }
      const old = this.inkBodies.get(rig);
      if (old === null) { this.inkBodies.set(mesh, null); return null; }
      // a rig not seen before (or freed): build its body; a part the live body doesn't have yet: rebuild it with every part
      if (old) {
        const n = (this.inkRebuilt.get(rig) ?? 0) + 1;
        this.inkRebuilt.set(rig, n);
        old.dispose();
        if (n > MAX_REBUILDS) { this.inkBodies.set(rig, null); this.inkBodies.set(mesh, null); return null; }
      }
      b = this.makeBody(mesh, rig, old ?? null);
      if (!b) this.inkBodies.set(mesh, null);
    } else if (b && b.geos[b.index.get(mesh)!] !== mesh.geometry) {
      // a part's geometry was swapped: rebuild once it is seen
      this.inkBodies.delete(mesh);
      return this.bodyOf(mesh);
    }
    return b ?? null;
  }

  /** every mergeable part bound to rig under the lowest node holding it and the parts, as one body (the ones that are drawn
   *  without ink, a trainer's eyes, still join its shadow draw) */
  private makeBody(mesh: SkinnedMesh, rig: Object3D, old: Body | null): Body | null {
    const keep = (old?.members ?? []).filter((m) => m !== mesh);
    let top: Object3D | null = rig;
    for (const m of [mesh, ...keep]) {
      const up = new Set<Object3D>();
      for (let o: Object3D | null = m; o; o = o.parent) up.add(o);
      while (top && !up.has(top)) top = top.parent;
      if (!top) break;
    }
    if (!top) return null;
    const parts: SkinnedMesh[] = [];
    top.traverse((o) => {
      const s = o as SkinnedMesh;
      if (s.isSkinnedMesh && mergeable(s) && rigOf(s.skeleton) === rig && this.inkBodies.get(s) !== null) parts.push(s);
    });
    if (!parts.includes(mesh)) parts.unshift(mesh);
    const b = new Body(rig, parts, (this as unknown as Pass)._outlineMaterial, this.inkBodies);
    this.inkBodies.set(rig, b);
    return b;
  }

  /** the parts gathered this pass, by body (and key: the shadow side), each group drawn by `draw`; a part whose body went (a
   *  rebuild after it was gathered) is in the new one, else it goes to `solo` */
  private gather(list: Pending[], groups: Gathered[], draw: (body: Body, p: number[], material: Material, key: number) => void, solo: (e: Pending) => void) {
    const f = ++this.inkFrame;
    let n = 0;
    for (const e of list) {
      const body = e.body.dead ? this.inkBodies.get(e.mesh) : e.body;
      if (!body || body.dead || !body.index.has(e.mesh)) { solo(e); continue; }
      if (body.frame !== f) { body.frame = f; body.present.length = 0; }
      // body.present: the groups of this body this pass, as indices into `groups` (reused frame to frame)
      let g = -1;
      for (const k of body.present) if (groups[k].key === e.key) { g = k; break; }
      if (g < 0) {
        g = n++;
        const G = (groups[g] ??= { body, key: 0, p: [], material: e.material });
        G.body = body; G.key = e.key; G.material = e.material; G.p.length = 0;
        body.present.push(g);
      }
      groups[g].p.push(body.index.get(e.mesh)!);
    }
    for (let i = 0; i < n; i++) { const G = groups[i]; draw(G.body, G.p, G.material, G.key); G.body = G.material = null as never; }
    for (const e of list) { e.mesh = e.body = e.material = null as never; this.pool.push(e); }   // (holding nothing: a freed body can go)
    list.length = 0;
  }
  private readonly inkGroups: Gathered[] = [];
  private readonly shadowGroups: Gathered[] = [];

  /** the end of the opaque list: each body's parts drawn this frame, inked by one draw */
  private flushInk(renderer: Draws, scene: Scene, camera: Camera) {
    const ink = (this as unknown as Pass)._outlineMaterial, st = this.stats, L = this.inkLights, C = this.inkClip;
    this.gather(this.inkPending, this.inkGroups, (body, p) => {
      const v = body.variant(p);
      if (v) { renderer.renderObject(v, scene, camera, v.geometry, ink, null, L, C); st.merged++; st.parts += p.length; }
      else for (const i of p) { const m = body.members[i]; renderer.renderObject(m, scene, camera, m.geometry, ink, null, L, C); st.single++; }
    }, (e) => { renderer.renderObject(e.mesh, scene, camera, e.mesh.geometry, ink, null, L, C); st.single++; });
  }

  /** the end of the shadow map's opaque list: each body's casters, one draw per shadow side */
  private flushShadow(renderer: Draws, scene: Scene, camera: Camera) {
    const st = this.stats, [L, C, P] = this.shadowArgs;
    this.gather(this.shadowPending, this.shadowGroups, (body, p, _material, face) => {
      const v = body.variant(p);
      if (v) { renderer.renderObject(v, scene, camera, v.geometry, plainFor(face), null, L, C, P); st.shadowMerged++; st.shadowParts += p.length; }
      else for (const i of p) { const m = body.members[i]; renderer.renderObject(m, scene, camera, m.geometry, m.material as Material, null, L, C, P); }
    }, (e) => renderer.renderObject(e.mesh, scene, camera, e.mesh.geometry, e.material, null, L, C, P));
  }
}

/* The shadow map's render-object function, while a merging InkPassNode renders: its body parts are gathered for one draw
   each (InkPassNode.shadowDraw). Outside that render, three's own. */
{
  const proto = ShadowBaseNode.prototype as unknown as { getShadowRenderObjectFunction(renderer: unknown, shadow?: unknown): DrawFn; inkMerged?: boolean };
  const get0 = proto.getShadowRenderObjectFunction;
  if (typeof get0 === 'function' && !proto.inkMerged) {
    const wrapped = new WeakMap<DrawFn, DrawFn>();
    proto.getShadowRenderObjectFunction = function (this: unknown, renderer: unknown, shadow?: unknown) {
      const base = get0.call(this, renderer, shadow);
      if (!ACTIVE?.merge || !ACTIVE.shadows) return base;
      let w = wrapped.get(base);
      if (!w) {
        w = (object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId) => {
          const a = ACTIVE;
          if (a?.merge && a.shadows) a.shadowDraw(base, object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId);
          else base(object, scene, camera, geometry, material, group, lightsNode, clippingContext, passId);
        };
        wrapped.set(base, w);
      }
      return w;
    };
    proto.inkMerged = true;
  }
}

/** renderer.ts view()'s scene pass: toonOutlinePass with one ink and one shadow draw per body (see above) */
export const inkPass = (scene: Scene, camera: Camera, color: Color, thickness: number, alpha = 1) => new InkPassNode(scene, camera, color, thickness, alpha);
