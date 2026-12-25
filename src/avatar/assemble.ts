import { AnimationClip, AnimationMixer, Bone, BufferAttribute, BufferGeometry, Color, FrontSide, Group, LoopOnce, LoopRepeat, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3, type AnimationAction, type Material, type Mesh, type Object3D, type Texture } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { releaseDraws, toonifyCharacter, type AvatarDye, type ToonFx } from '../engine/toon';
import { AvatarFace } from './face';
import { Axes, applyAlong, applyMoves, clipHair, hairChains, hidesOf, inwardOf, movesOf, pullUnder, visibleIndex } from './fit';
import { avatarGPU, blankMask, loadAvatarClips, loadAvatarIndex, loadMask, loadMesh, loadTex, partById, type PreparedMesh } from './index';
import { resolveLook } from './look';
import { testPose, type TestPose } from './pose';
import type { AvatarIndex, HatClip, Look, MatDef, PartDef, Slot } from './types';

/* One customised trainer: the gf-teen-1 rig (82 joints, Let's Go names, metres) and the parts a look names, all bound to
   ONE skeleton of fixed size (index.rig.cap): rig joints first, then a range per kind of part that brings its own bones
   (hair, bag, top and bottom chains, hat). Every part shares one vertex layout and one bone count, so a material can move
   from one part to another and keep its compiled shaders: each trainer keeps a pool of toon materials by kind (inked
   cloth and skin, NPC eyes, player eyes with the iris layer). Equipping a part takes materials from the pool and sets
   their textures, dye masks and dye references; a design or colour change on the same mesh only swaps those. Nothing new
   compiles after the first frame, which also warms every kind the trainer may need (the pool's spare materials ride
   along at zero scale once).
   Phase 1: the full base body loses the triangles its clothes cover (a per-trainer index), every worn layer sits inside
   the one over it and hair inside the hat's crown (per-trainer copies of the moved positions, fit.ts), and the dye
   colours (skin, hair, eyes) are three HSV uniforms shared by all of the trainer's materials.
   Clips: create(look, { clips: true }) (the battle's trainer, the Profile's turntable) loads index.clips, the stopgap set
   retargeted from Quaternius' libraries (tools/build-trainers.py --rig gf, tools/avatar/clips.mjs) under the Masters
   trainers' names, and play() runs them; the native Let's Go clips can replace the file later with no change here. The
   set also walks: setLocomotion(speed) lays walk / run / sprint over them by ground speed (the adventure's walker).
   Without clips (the lab, its QA poses) the trainer stands in a relaxed pose set by bone rotations (pose.ts, which also
   holds the six test poses). */

const SLOT_KEYS: Slot[] = ['body', 'face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'];
const _q = new Quaternion(), _q2 = new Quaternion(), _ax = new Vector3(), _m = new Matrix4(), _v = new Vector3(), _w = new Vector3(), _c = new Vector3();
type FadeFx = ToonFx & { meshes?: Mesh[] };
type Kind = 'ink' | 'eye' | 'iris';
interface PoolMat { mat: Material & { map: Texture | null }; fx: ToonFx; kind: Kind; key: string; dye: AvatarDye }
interface Tex { maps: Texture[]; irises: (Texture | null)[]; masks: (Texture | null)[]; irisMasks: (Texture | null)[] }
/** an eye sheet and its mask, already this trainer's own copies (made and uploaded while the look loads) */
const EYE_COPIED = new WeakSet<Texture>();
interface Worn {
  def: PartDef; key: string;
  meshes: SkinnedMesh[]; mats: PoolMat[]; prims: number[];       // drawn primitives (hidden ones get no mesh)
  /** per drawn primitive: this trainer's own geometry (moved positions, the body's visible index), made the first time
   *  the part needs fitting and then updated in place; disposed when the part comes off */
  own: (BufferGeometry | null)[];
  prep: PreparedMesh;
  joints: PreparedMesh['joints']; chain: Bone[]; base: number;   // its own bones and where they sit in the skeleton
  eyes: { t: Texture; rows: number }[];                          // this trainer's copies of the eye sheets and masks (blink offsets)
  face?: Map<string, { p: Vector3; q: Quaternion; ibm: Matrix4 }>;  // a face's jaw / lip rests
}

/** A locomotion loop: its ground speed (rig metres a second) and the phase its left foot is furthest forward (clip extras,
 *  written by tools/avatar/clips.mjs), on its own copy of the clip so the locomotion layer and play() never share an action */
interface LocoClip { name: string; clip: AnimationClip; speed: number; lead: number; dur: number }
export const LOCO_CLIPS = ['walk', 'run', 'sprint'];
const locoCopies = new WeakMap<AnimationClip, AnimationClip>();
function locoClips(clips: AnimationClip[]): LocoClip[] {
  const out: LocoClip[] = [];
  for (const c of clips) {
    const u = c.userData as { speed?: number; lead?: number };
    if (!LOCO_CLIPS.includes(c.name) || !((u.speed ?? 0) > 0)) continue;
    let copy = locoCopies.get(c);
    if (!copy) { copy = new AnimationClip(`${c.name}:loco`, c.duration, c.tracks, c.blendMode); copy.userData = c.userData; locoCopies.set(c, copy); }
    out.push({ name: c.name, clip: copy, speed: u.speed!, lead: u.lead ?? 0, dur: c.duration });
  }
  return out.sort((a, b) => a.speed - b.speed);
}

const texKey = (d: PartDef) => d.mats.map((m) => m.t + (m.eye?.iris ? `+${m.eye.iris}` : '')).join(',');
const kindOf = (m: MatDef): Kind => (m.eye ? (m.eye.iris ? 'iris' : 'eye') : 'ink');
/** the Let's Go eye record the iris layer reads (where the iris sits on the sheet); the builder writes one per eye mesh */
const gfbOf = (pr: PreparedMesh['prims'][number]) => (typeof pr.userData.gfb === 'string' ? pr.userData.gfb : '');

/** #rrggbb -> hue, saturation, value of the linear colour (hue 0..1), as the toon shader's dye reads them */
export function hsvOf(hex: string, out = new Vector3()) {
  const c = new Color(hex), mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), d = mx - mn;
  let h = 0;
  if (d > 1e-6) { h = mx === c.r ? ((c.g - c.b) / d) % 6 : mx === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4; h /= 6; if (h < 0) h += 1; }
  return out.set(h, mx > 0 ? d / mx : 0, mx);
}

export class AvatarBody {
  readonly root = new Group();
  readonly bones = new Map<string, Bone>();
  readonly skeleton: Skeleton;
  /** one flash / tint / rim / fade set for the whole trainer; every material's own uniforms follow it each update() */
  readonly fx: ToonFx;
  readonly face = new AvatarFace();
  /** rest height in metres (the default look, cap included), before any battle scale */
  readonly height: number;
  /** the clip slot: empty until clips for this skeleton exist (index.clips) */
  readonly clips: AnimationClip[] = [];
  look: Look;
  /** the pose shown (until clips exist): relaxed, or one of the six test poses */
  posed: TestPose = 'relaxed';
  /** the dye colours (skin, hair, iris) as HSV: shared by every material of this trainer */
  private dyeT = [uniform(new Vector3()), uniform(new Vector3()), uniform(new Vector3())];
  private rig: Bone[];
  private restLocal: { p: Vector3; q: Quaternion }[];
  private restWorld = new Map<string, Quaternion>();
  private faceSet = new Set<string>();
  private worn = new Map<Slot, Worn>();
  private spare = new Bone();
  private queue: Promise<void> = Promise.resolve();
  private ticket = 0;
  private disposed = false;
  private pool = new Map<string, PoolMat[]>();       // free materials by kind key
  private allMats: PoolMat[] = [];                    // every material this trainer made (their fx follow this.fx)
  private trash: { t: Texture; frames: number }[] = [];   // eye-sheet copies to drop once no frame can still draw them
  private warm: { meshes: SkinnedMesh[]; mats: PoolMat[]; frames: number } | null = null;
  private axes: Axes;
  /** what the layers were last fitted for (the body and every worn mesh) */
  private fitKey = '';
  /** how long the last swap took on the main thread, once everything had loaded (ms) */
  swapMs = 0;
  /** what the last relayer() did (QA): points moved per part, body triangles hidden */
  fitStats: Record<string, number> = {};

  private constructor(readonly ix: AvatarIndex) {
    this.root.name = 'avatar';
    this.rig = ix.rig.joints.map((j) => { const b = new Bone(); b.name = j.n; b.position.fromArray(j.t); b.quaternion.fromArray(j.r); if (j.face) this.faceSet.add(j.n); return b; });
    ix.rig.joints.forEach((j, i) => (j.p < 0 ? this.root : this.rig[j.p]).add(this.rig[i]));
    for (const b of this.rig) this.bones.set(b.name, b);
    this.restLocal = this.rig.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() }));
    this.spare.name = '_spare'; this.root.add(this.spare);
    this.root.updateMatrixWorld(true);
    for (const b of this.rig) this.restWorld.set(b.name, b.getWorldQuaternion(new Quaternion()));
    // the sway's rest: the knees and ankles seen from the pelvis, and the trainer's side-to-side axis in the pelvis' frame
    const hips = this.bones.get('Hips');
    if (hips) {
      _m.copy(hips.matrixWorld).invert();
      this.swayRest = {
        axis: new Vector3(1, 0, 0).applyQuaternion(this.restWorld.get('Hips')!.clone().invert()),
        pts: ['LLeg', 'RLeg', 'LFoot', 'RFoot'].filter((n) => this.bones.has(n)).map((n) => [n, new Vector3().setFromMatrixPosition(this.bones.get(n)!.matrixWorld).applyMatrix4(_m)]),
      };
    }
    const bones = new Array<Bone>(ix.rig.cap).fill(this.spare), inverses = bones.map(() => new Matrix4());
    this.rig.forEach((b, i) => { bones[i] = b; inverses[i].copy(b.matrixWorld).invert(); });
    this.skeleton = new Skeleton(bones, inverses);
    this.fx = { flash: uniform(0), tint: uniform(new Color(0, 0, 0)), tintAmt: uniform(0), rim: uniform(new Color(1, 0.97, 0.9)), rimAmt: uniform(0.32), fade: uniform(1) };
    this.height = ix.rig.height;
    this.look = ix.defaultLook;
    this.axes = new Axes(ix);
  }

  /** A trainer wearing `look` (resolved against the index), with every part loaded and the pool warmed: its first
   *  rendered frame compiles every material kind any look can need, so later equips compile nothing. */
  static async create(look?: Look, opts: { clips?: boolean } = {}): Promise<AvatarBody> {
    const ix = await loadAvatarIndex();
    const a = new AvatarBody(ix);
    const [, clips] = await Promise.all([a.setLook(look ?? ix.defaultLook), opts.clips ? loadAvatarClips(ix) : Promise.resolve([])]);
    await a.warmPool();
    a.useClips(clips);
    return a;
  }

  /** Wear a look. Everything new loads first, then the swap happens in one go (no frame with half a trainer). Calls
   *  queue; a newer call supersedes an older one still loading. `prefer`: the slot changed last wins a clash. */
  setLook(raw: Look, prefer?: Slot): Promise<void> {
    const t = ++this.ticket;
    this.queue = this.queue.then(() => (t === this.ticket && !this.disposed ? this.apply(raw, prefer) : undefined)).catch((e) => console.error('[avatar]', e));
    return this.queue;
  }

  /** Show the relaxed pose or one of the test poses */
  setPose(p: TestPose) { this.posed = p; this.pose(); }

  private async apply(raw: Look, prefer?: Slot) {
    const look = resolveLook(raw, this.ix, prefer);
    const want = new Map<Slot, PartDef | undefined>([
      ['body', partById(`body.${look.body}`)], ['face', partById(look.face)], ['hair', partById(look.hair)], ['hat', partById(look.hat)],
      ['top', partById(look.top)], ['bottom', partById(look.bottom)], ['shoes', partById(look.shoes)], ['bag', partById(look.bag)],
    ]);
    type Plan = { op: 'keep' | 'off' } | { op: 'tex'; d: PartDef; key: string; tex: Tex } | { op: 'new'; d: PartDef; key: string; tex: Tex; mesh: PreparedMesh };
    const plans: Plan[] = await Promise.all(SLOT_KEYS.map(async (k): Promise<Plan> => {
      const d = want.get(k), cur = this.worn.get(k);
      if (!d) return { op: 'off' };
      const key = texKey(d);
      if (cur && cur.def.id === d.id && cur.key === key) return { op: 'keep' };
      const tex = await this.textures(d);
      if (cur && cur.def.mesh === d.mesh) return { op: 'tex', d, key, tex };
      return { op: 'new', d, key, tex, mesh: await loadMesh(d.mesh, this.ix, d.chain ? this.ix.rig.chainBase[d.chain] : 0) };
    }));
    if (this.disposed) {   // the eye copies made for this look go with it
      for (const p of plans) if (p.op === 'tex' || p.op === 'new') for (const t of [...p.tex.maps, ...p.tex.masks]) if (t && EYE_COPIED.has(t)) t.dispose();
      return;
    }
    const t0 = performance.now();
    // everything is loaded: swap in one go. Every leaving part goes back to the pool first, then the new ones take
    SLOT_KEYS.forEach((k, i) => { const p = plans[i]; if (p.op === 'off' || p.op === 'new') this.unwear(k); });
    SLOT_KEYS.forEach((k, i) => {
      const p = plans[i];
      if (p.op === 'tex') this.retexture(this.worn.get(k)!, p.d, p.key, p.tex);
      else if (p.op === 'new') this.install(k, this.make(p.d, p.key, p.mesh, p.tex));
    });
    this.look = look;
    this.colour(look);
    // a colour change alone leaves every fit as it was: only a change of what is worn re-fits the layers
    const fitKey = [look.body, ...SLOT_KEYS.map((k) => this.worn.get(k)?.def.mesh ?? '-')].join('|');
    if (fitKey !== this.fitKey) { this.fitKey = fitKey; this.relayer(); }
    this.pose();
    this.face.set([...this.worn.values()].flatMap((w) => w.eyes));
    this.syncFades();
    this.swapMs = performance.now() - t0;
  }

  private async textures(def: PartDef): Promise<Tex> {
    const [maps, irises, masks, irisMasks] = await Promise.all([
      Promise.all(def.mats.map((m) => loadTex(m.t))),
      Promise.all(def.mats.map((m) => (m.eye?.iris ? loadTex(m.eye.iris) : Promise.resolve(null)))),
      Promise.all(def.mats.map((m) => (m.m ? loadMask(m.m) : Promise.resolve(null)))),
      Promise.all(def.mats.map((m) => (m.eye?.irisMask ? loadMask(m.eye.irisMask) : Promise.resolve(null)))),
    ]);
    // upload what is drawn as it is (an eye sheet and its mask are drawn through this trainer's copies, uploaded when made)
    def.mats.forEach((m, i) => {
      if (m.show === false) return;
      if (!m.eye) { avatarGPU.upload?.(maps[i]); if (masks[i]) avatarGPU.upload?.(masks[i]!); }
      if (irises[i]) avatarGPU.upload?.(irises[i]!);
      if (irisMasks[i]) avatarGPU.upload?.(irisMasks[i]!);
      // this trainer's copies of an eye sheet and its mask, made now so their upload isn't part of the swap's frame
      if (m.eye) { maps[i] = this.eyeCopy(maps[i]); EYE_COPIED.add(maps[i]); if (masks[i]) { masks[i] = this.eyeCopy(masks[i]!); EYE_COPIED.add(masks[i]!); } }
    });
    return { maps, irises, masks, irisMasks };
  }

  // ---- the material pool
  private take(kind: Kind, key: string, map: Texture, iris: Texture | null, gfb: string): PoolMat {
    let free = this.pool.get(key)?.pop();
    // one still warming up (on stage at zero scale) is taken back rather than a new one made
    const w = this.warm, wi = free || !w ? -1 : w.mats.findIndex((m) => m.key === key);
    if (w && wi >= 0) { free = w.mats.splice(wi, 1)[0]; const sm = w.meshes.splice(wi, 1)[0]; sm.removeFromParent(); releaseDraws(sm); }
    if (free) { this.setMap(free, map); if (iris) this.setIris(free, iris); return free; }
    // a new one, made by the shared toon path: a throwaway standard material carrying the map (and the iris layer and
    // its eye record, which toonifyCharacter reads, and the dye) becomes a cel material with its own fx uniforms
    const src = new MeshStandardMaterial({ map, side: FrontSide, metalness: 0, roughness: 1 });
    const dye: AvatarDye = {
      mask: blankMask(), ref: [uniform(new Vector3()), uniform(new Vector3()), uniform(new Vector3())], gMode: uniform(0), bMode: uniform(0), target: [this.dyeT[0], this.dyeT[1], this.dyeT[2]], flat: uniform(0),
      ...(kind === 'iris' ? { iris: { mask: blankMask(), ref: uniform(new Vector3()) } } : {}),
    };
    src.userData.avatarDye = dye;
    if (kind === 'iris') { src.userData.iris = iris; src.userData.gfb = gfb; }
    const holder = new Group(), m = new SkinnedMesh(undefined, src);
    holder.add(m);
    const fx = toonifyCharacter(holder);
    const mat = m.material as PoolMat['mat'];
    // eyes: no ink hull (the outline pass skips materials that aren't flagged toon, as trainer.ts's fade twins do); the
    // face's own outline still rings the head
    if (kind !== 'ink') (mat as { isMeshToonNodeMaterial?: boolean }).isMeshToonNodeMaterial = false;
    src.dispose();
    const pm: PoolMat = { mat, fx, kind, key, dye };
    this.allMats.push(pm);
    return pm;
  }
  private give(pm: PoolMat) { let a = this.pool.get(pm.key); if (!a) this.pool.set(pm.key, (a = [])); a.push(pm); }
  private setMap(pm: PoolMat, t: Texture) {
    const old = pm.mat.map;
    if (old === t) return;
    pm.mat.map = t;
    if (old && old.userData.avatarCopy) this.trash.push({ t: old, frames: 3 });
  }
  private setIris(pm: PoolMat, t: Texture) { const n = pm.mat.userData.irisNode as { value: Texture } | undefined; if (n) n.value = t; }
  /** a material's dye: its mask (or none) and each channel's painted colour */
  private setDye(pm: PoolMat, md: MatDef, mask: Texture | null, irisMask: Texture | null) {
    const D = pm.dye, node = D.maskNode;
    if (node && node.value !== mask) {
      const old = node.value;
      node.value = mask ?? blankMask();
      if (old?.userData.avatarCopy) this.trash.push({ t: old, frames: 3 });
    }
    for (let k = 0; k < 3; k++) { const r = md.ref?.[k]; if (r) hsvOf(r, D.ref[k].value as Vector3); else (D.ref[k].value as Vector3).set(0, 0, 1); }
    D.gMode.value = md.g === 'fringe' || md.g === 'scalp' ? 1 : 0;
    D.bMode.value = md.b === 'shadow' ? 1 : 0;
    if (D.irisMaskNode) D.irisMaskNode.value = irisMask ?? blankMask();
    if (D.iris) { if (md.eye?.irisRef) hsvOf(md.eye.irisRef, D.iris.ref.value as Vector3); else (D.iris.ref.value as Vector3).set(0, 0, 1); }
  }
  /** this trainer's own copy of an eye sheet (or its mask): the blink moves its offset (uploaded at once) */
  private eyeCopy(t: Texture) { const c = t.clone(); c.userData = { avatarCopy: true }; c.needsUpdate = true; avatarGPU.upload?.(c); return c; }

  private make(def: PartDef, key: string, mesh: PreparedMesh, tex: Tex): Worn {
    const meshes: SkinnedMesh[] = [], mats: PoolMat[] = [], prims: number[] = [], eyes: Worn['eyes'] = [];
    mesh.prims.forEach((pr, i) => {
      const md = def.mats[i] ?? def.mats[0];
      if (md.show === false) return;   // the mouth interior and teeth: hidden until face clips exist (MatDef.show)
      const kind = kindOf(md), gfb = kind === 'iris' ? gfbOf(pr) : '';
      let map = tex.maps[i], mask = tex.masks[i];
      if (md.eye) { if (!EYE_COPIED.has(map)) map = this.eyeCopy(map); eyes.push({ t: map, rows: md.eye.rows }); if (mask) { if (!EYE_COPIED.has(mask)) mask = this.eyeCopy(mask); eyes.push({ t: mask, rows: md.eye.rows }); } }
      const pm = this.take(kind, `${kind}|${gfb}`, map, tex.irises[i], gfb);
      this.setDye(pm, md, mask, tex.irisMasks[i]);
      // single-sided, as Game Freak draws them: the rips model insides explicitly (Agatha's skirt lining), and drawing
      // those two-sided puts the lining over the skirt
      const sm = new SkinnedMesh(pr.geometry, pm.mat);
      sm.name = def.id;
      sm.castShadow = true; sm.receiveShadow = false;   // as toonifyCharacter sets a body: self-shadow reads as dirt
      sm.frustumCulled = false;   // skinned bounds lie, and a trainer is one small thing
      meshes.push(sm); mats.push(pm); prims.push(i);
    });
    const chain: Bone[] = [];
    let face: Worn['face'];
    for (const j of mesh.joints) {
      if (this.bones.has(j.name)) {
        if (def.slot === 'face' && this.faceSet.has(j.name)) (face ??= new Map()).set(j.name, { p: j.position.clone(), q: j.quaternion.clone(), ibm: j.ibm.clone() });
        continue;
      }
      const b = new Bone(); b.name = j.name; b.position.copy(j.position); b.quaternion.copy(j.quaternion); b.scale.copy(j.scale);
      chain.push(b);
    }
    return { def, key, meshes, mats, prims, own: meshes.map(() => null), prep: mesh, joints: mesh.joints, chain, base: def.chain ? this.ix.rig.chainBase[def.chain] : 0, eyes, face };
  }

  /** Same mesh, other textures (a design): the meshes and materials stay. */
  private retexture(w: Worn, def: PartDef, key: string, tex: Tex) {
    w.eyes = [];
    w.meshes.forEach((sm, k) => {
      const i = w.prims[k], md = def.mats[i] ?? def.mats[0], pm = w.mats[k];
      let map = tex.maps[i], mask = tex.masks[i];
      if (md.eye) { if (!EYE_COPIED.has(map)) map = this.eyeCopy(map); w.eyes.push({ t: map, rows: md.eye.rows }); if (mask) { if (!EYE_COPIED.has(mask)) mask = this.eyeCopy(mask); w.eyes.push({ t: mask, rows: md.eye.rows }); } }
      this.setMap(pm, map);
      if (tex.irises[i]) this.setIris(pm, tex.irises[i]!);
      this.setDye(pm, md, mask, tex.irisMasks[i]);
      sm.name = def.id;
    });
    w.def = def; w.key = key;
  }

  private install(slot: Slot, w: Worn) {
    // the part's own bones take its range of the skeleton, under their rig (or chain) parents
    let k = 0;
    const local = new Map(w.chain.map((b) => [b.name, b]));
    for (const j of w.joints) {
      const b = local.get(j.name);
      if (!b) continue;
      const parent = local.get(j.parent ?? '') ?? this.bones.get(j.parent ?? '');
      if (!parent) console.warn(`[avatar] ${w.def.id}: ${j.name} has no parent ${j.parent}`);
      (parent ?? this.root).add(b);
      this.skeleton.bones[w.base + k] = b; this.skeleton.boneInverses[w.base + k].copy(j.ibm); k++;
    }
    if (w.face) for (const [n, f] of w.face) { const i = this.rig.findIndex((b) => b.name === n); this.skeleton.boneInverses[i].copy(f.ibm); }
    for (const sm of w.meshes) { this.root.add(sm); sm.bind(this.skeleton, new Matrix4()); }
    this.worn.set(slot, w);
    this.findSways();
  }

  private unwear(slot: Slot) {
    const w = this.worn.get(slot);
    if (!w) return;
    this.worn.delete(slot);
    this.findSways();
    for (let k = 0; k < w.chain.length; k++) { this.skeleton.bones[w.base + k] = this.spare; this.skeleton.boneInverses[w.base + k].identity(); }
    // its meshes are never worn again: their draws go too (the ink and shadow passes' as well: toon.ts releaseDraws)
    for (const sm of w.meshes) { sm.removeFromParent(); releaseDraws(sm); }
    for (const b of w.chain) b.removeFromParent();
    // the materials go back to the pool (their shaders stay compiled); its eye-sheet copies are dropped a few frames on
    w.mats.forEach((pm) => this.give(pm));
    this.dropOwn(w);
  }
  /** A worn primitive's own geometry: the shared (cached) attributes, its own copy of the positions and of the index. */
  private ownGeo(w: Worn, k: number, base: BufferGeometry): BufferGeometry {
    let g = w.own[k];
    if (g) return g;
    g = new BufferGeometry();
    for (const [name, a] of Object.entries(base.attributes)) if (name !== 'position') g.setAttribute(name, a);
    g.setAttribute('position', new BufferAttribute(new Float32Array(base.getAttribute('position').count * 3), 3));
    if (base.index) { const a = base.index.array; g.setIndex(new BufferAttribute(a instanceof Uint32Array ? new Uint32Array(a.length) : new Uint16Array(a.length), 1)); }
    g.name = `${w.def.id}#own`;
    w.own[k] = g;
    return g;
  }
  /** Free a part's own geometries: only what is its own (the shared attributes are taken off first, so disposing it
   *  doesn't drop the cached geometry's GPU buffers that other trainers draw). */
  private dropOwn(w: Worn) {
    w.own.forEach((g, k) => {
      if (!g) return;
      const sm = w.meshes[k];
      if (sm && sm.geometry === g) sm.geometry = w.prep.prims[w.prims[k]].geometry;
      for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
      g.dispose();
    });
    w.own = w.own.map(() => null);
  }

  /** the three dye colours, and whether the face keeps the fringe (and brim) shadow its sheet paints */
  private colour(look: Look) {
    hsvOf(look.skin, this.dyeT[0].value as Vector3); hsvOf(look.hairColour, this.dyeT[1].value as Vector3); hsvOf(look.iris, this.dyeT[2].value as Vector3);
    const face = this.worn.get('face');
    if (!face) return;
    const sh = face.def.shade, own = !!sh && sh.hair.includes(look.hair ?? '') && (!sh.hat || sh.hat.includes(look.hat ?? ''));
    face.mats.forEach((pm, k) => {
      const md = face.def.mats[face.prims[k]];
      pm.dye.flat.value = own ? 0 : 1;
      // the scalp a face sheet paints with its own hair: that hair's colour with its own hair, plain skin with another
      if (md?.g === 'scalp') pm.dye.gMode.value = own ? 0 : 1;
    });
  }

  /**
   * Fit the worn parts together (fit.ts): the body without the triangles its clothes cover, each inner layer moved in
   * under the outer one wherever they overlap, hair moved in under the hat's crown. Parts with nothing to move share
   * their cached geometry; the others draw a per-trainer copy of their positions (and the body its own index).
   */
  private relayer() {
    const w = (s: Slot) => this.worn.get(s), ix = this.ix, body = this.look.body, stats: Record<string, number> = {};
    const garments = (['top', 'bottom', 'shoes'] as Slot[]).map(w).filter((x): x is Worn => !!x);
    // inner -> outer pairs that may overlap (the builder stored only the pairs that do)
    const outers = new Map<Slot, Slot[]>([['top', ['bottom', 'bag', 'hair']], ['bottom', ['top', 'shoes']], ['shoes', ['bottom']], ['hair', ['bag']]]);
    for (const [slot, part] of this.worn) {
      let moves: ReturnType<typeof movesOf>[] = [];
      if (slot === 'body') moves = garments.map((g) => movesOf(ix, `${g.def.mesh}|${part.def.mesh}`));
      else for (const o of outers.get(slot) ?? []) { const ow = w(o); if (ow) moves.push(movesOf(ix, `${ow.def.mesh}|${part.def.mesh}`)); }
      const hat = slot === 'hair' ? w('hat') : undefined, clip = hat?.def.clip ? ix.hats[hat.def.clip] : undefined;
      // a face's scalp cap stays under the worn hair (4 mm) and the hat's crown (6 mm: the hair under it sits 3 mm in)
      const hatW = w('hat'), hairW = w('hair');
      const capMaps: [HatClip, number][] = [];
      if (slot === 'face' && part.def.cap) {
        const hm = hairW ? ix.hairs?.[hairW.def.mesh] : undefined, cm = hatW?.def.clip ? ix.hats[hatW.def.clip] : undefined;
        if (hm) capMaps.push([hm, 0.004]);
        if (cm) capMaps.push([cm, 0.006]);
      }
      let moved = 0;
      part.meshes.forEach((sm, k) => {
        const pi = part.prims[k], pr = part.prep.prims[pi], base = pr.geometry;
        const ms = moves.map((m) => m?.[pi]).filter((m): m is NonNullable<typeof m> => !!m && m.idx.length > 0);
        const hide = slot === 'body' ? garments.map((g) => hidesOf(ix, g.def.mesh, body)).filter((b): b is Uint8Array => !!b) : [];
        const cap = part.def.cap && part.def.cap.prim === pi ? part.def.cap : null, caps = cap ? capMaps : [];
        if (slot === 'body' && base.index) sm.userData.baseIndex = base.index.array;
        if (!ms.length && !clip && !hide.length && !caps.length) {
          if (sm.geometry !== base) sm.geometry = base;
          // nothing to fit any more: its own copy goes (shared attributes off first, so their GPU buffers stay)
          const g = part.own[k];
          if (g) { for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name); g.dispose(); part.own[k] = null; }
          return;
        }
        // this trainer's own copy, updated in place (no new buffers: only the changed data goes up)
        const geo = this.ownGeo(part, k, base);
        const pa = geo.getAttribute('position') as BufferAttribute, pos = pa.array as Float32Array, src = base.getAttribute('position');
        if (src.array instanceof Float32Array && !(src as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && src.itemSize === 3) pos.set(src.array);
        else for (let i = 0; i < src.count; i++) { pos[i * 3] = src.getX(i); pos[i * 3 + 1] = src.getY(i); pos[i * 3 + 2] = src.getZ(i); }
        if (ms.length) {
          if (slot === 'body') moved += applyAlong(pos, ms, inwardOf(base));
          else { const jn = part.prep.joints; moved += applyMoves(pos, ms, (i) => jn[pr.strong[i]]?.name ?? '', this.axes); }
        }
        if (clip) moved += clipHair(pos, clip, this.axes.headC, hairChains(part.prep, pi, (n) => this.bones.has(n)));
        for (const [map, margin] of caps) moved += pullUnder(pos, cap!.from, map, this.axes.headC, margin);
        pa.needsUpdate = true;
        if (base.index && geo.index) {
          const out = geo.index.array as Uint16Array | Uint32Array;
          const n = hide.length ? visibleIndex(base.index.array, hide, out) : (out.set(base.index.array as Uint16Array), base.index.count);
          if (hide.length) stats.hidden = (base.index.count - n) / 3;
          geo.setDrawRange(0, n);
          geo.index.needsUpdate = true;
        }
        if (sm.geometry !== geo) sm.geometry = geo;
      });
      if (moved) stats[slot] = moved;
    }
    this.fitStats = stats;
  }

  /** Make sure the pool holds every kind a look can need (as many inked materials as the busiest look draws, one NPC
   *  eye, one player eye with its iris layer), and put the spare ones on stage at zero scale for the next few frames:
   *  they compile with the trainer's first frame instead of on a later equip. */
  private async warmPool() {
    const T = this.ix.parts, shown = (p: PartDef, k: Kind) => p.mats.filter((m) => m.show !== false && kindOf(m) === k).length;
    const most = (slot: Slot, k: Kind) => Math.max(0, ...T.filter((p) => p.slot === slot).map((p) => shown(p, k)));
    const inks = SLOT_KEYS.reduce((s, k) => s + most(k, 'ink'), 0);
    const geo = [...this.worn.values()][0]?.meshes[0]?.geometry;
    if (!geo || this.disposed) return;
    const inUse = (k: Kind) => [...this.worn.values()].reduce((s, w) => s + w.mats.filter((m) => m.kind === k).length, 0);
    const need: { kind: Kind; part?: PartDef }[] = [];
    for (let i = inUse('ink'); i < inks; i++) need.push({ kind: 'ink' });
    for (const k of ['eye', 'iris'] as Kind[]) if (!inUse(k)) need.push({ kind: k, part: T.find((p) => p.slot === 'face' && p.mats.some((m) => m.show !== false && kindOf(m) === k)) });
    const mats: PoolMat[] = [], meshes: SkinnedMesh[] = [];
    for (const n of need) {
      let map: Texture, iris: Texture | null = null, gfb = '';
      if (n.part) {
        const i = n.part.mats.findIndex((m) => kindOf(m) === n.kind), md = n.part.mats[i];
        const pm = await loadMesh(n.part.mesh, this.ix, 0);
        map = this.eyeCopy(await loadTex(md.t));
        if (n.kind === 'iris') { iris = await loadTex(md.eye!.iris!); gfb = gfbOf(pm.prims[i]); }
      } else map = (this.worn.get('body') ?? [...this.worn.values()][0]).mats[0].mat.map!;
      if (this.disposed) return;
      const pm = this.take(n.kind, `${n.kind}|${gfb}`, map, iris, gfb);
      const sm = new SkinnedMesh(geo, pm.mat);
      sm.scale.setScalar(0); sm.frustumCulled = false; sm.castShadow = true; sm.receiveShadow = false;
      this.root.add(sm); sm.bind(this.skeleton, new Matrix4());
      mats.push(pm); meshes.push(sm);
    }
    if (meshes.length) this.warm = { meshes, mats, frames: 3 };
  }

  /** Rest, then the face's own jaw and lip rests, then the pose (arms out over a wide robe or cape). */
  private pose() {
    this.rig.forEach((b, i) => { b.position.copy(this.restLocal[i].p); b.quaternion.copy(this.restLocal[i].q); });
    const f = this.worn.get('face')?.face;
    if (f) for (const [n, r] of f) { const b = this.bones.get(n)!; b.position.copy(r.p); b.quaternion.copy(r.q); }
    testPose(this.bones, this.restWorld, this.posed, this.spread);
    this.root.updateMatrixWorld(true);
    if (this.sways.length) { this.sway(0); this.root.updateMatrixWorld(true); }
  }

  // ---- sway: a long cape or long hair down the back swings back out of the legs' way. Its points below the hips ride on
  // the part's own '<id>_Sway' bone, made at the pelvis (tools/build-avatar.mjs followLegs); this turns that bone back about
  // the pelvis' side-to-side axis as far as the knee or ankle that reaches furthest behind its rest. A cheap procedural
  // lag: quick to swing out, slower to settle back. No simulation.
  private sways: Bone[] = [];
  private swayA = 0;
  private swayRest: { axis: Vector3; pts: [string, Vector3][] } | null = null;
  private findSways() { this.sways = [...this.worn.values()].flatMap((x) => x.chain.filter((b) => b.name.endsWith('_Sway'))); }
  /** dt 0: at once (a held pose, a QA frame) */
  private sway(dt: number) {
    const hips = this.bones.get('Hips'), R = this.swayRest;
    if (!this.sways.length || !hips || !R) return;
    _m.copy(hips.matrixWorld).invert();
    let a = 0;
    for (const [n, r] of R.pts) {
      _v.setFromMatrixPosition(this.bones.get(n)!.matrixWorld).applyMatrix4(_m);
      _v.addScaledVector(R.axis, -_v.dot(R.axis)); _w.copy(r).addScaledVector(R.axis, -r.dot(R.axis));
      a = Math.max(a, Math.atan2(_c.crossVectors(_w, _v).dot(R.axis), _w.dot(_v)));   // + is back
    }
    this.swayA += (a - this.swayA) * (dt <= 0 ? 1 : 1 - Math.exp(-dt * (a > this.swayA ? 24 : 5)));
    _q.setFromAxisAngle(R.axis, this.swayA);
    for (const b of this.sways) b.quaternion.copy(_q);
  }

  private syncFades() { (this.fx as FadeFx).meshes = [...this.worn.values()].flatMap((w) => w.meshes); }

  /** A rig joint or locator: CamTgtHead / CamTgtBust / CamTgtBody / CamTgtFoot for framing, loc_ob_ball for the throw. */
  locator(name: string) { return this.bones.get(name); }

  /** the parts worn now, by slot */
  get parts() { return new Map([...this.worn].map(([k, w]) => [k, w.def])); }
  /** the drawn meshes of a slot (QA) */
  meshesOf(slot: Slot) { return this.worn.get(slot)?.meshes ?? []; }
  /** triangles drawn */
  get tris() { let n = 0; for (const w of this.worn.values()) for (const sm of w.meshes) if (sm.visible) n += Math.min(sm.geometry.index?.count ?? 0, sm.geometry.drawRange.count) / 3; return n; }
  /** draw calls (primitives drawn) */
  get prims() { let n = 0; for (const w of this.worn.values()) n += w.meshes.filter((m) => m.visible).length; return n; }
  /** materials this trainer owns (in use and spare): each compiled once */
  get materials() { return this.allMats.length; }

  // ---- clips: the Masters trainers' names (idle, idle_fold, throw, command, flinch, cheer, yes, sad) on this skeleton,
  // plus the adventure's walk, run, sprint (the locomotion layer below) and talk (an NPC's talking idle)
  private mixer: AnimationMixer | null = null;
  private actions = new Map<string, AnimationAction>();
  private cur?: AnimationAction;
  private once = false;
  /** the clip a one-shot hands back to (the battle sets cheer / sad at the end) */
  rest = 'idle';
  /** the clip playing ('' before any) */
  current = '';
  /** Give this trainer a clip set (loadAvatarClips: the stopgap clips, later the native Let's Go ones, same names). It
   *  starts on its idle. Without one it stands in the relaxed pose and play() does nothing. */
  useClips(clips: AnimationClip[]) {
    if (this.mixer || !clips.length) return;
    this.clips.push(...clips);
    this.mixer = new AnimationMixer(this.root);
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
    const gaits = locoClips(clips);
    if (gaits.length) this.loco = { set: gaits.map((g) => ({ ...g, a: this.mixer!.clipAction(g.clip) })), want: 0, s: 0, w: 0, phase: 0, on: false };
    this.mixer.addEventListener('finished', (e) => { if (e.action === this.cur && this.once) this.play(this.rest, false, 0.35); });
    this.play(this.rest, false, 0);
    this.mixer.update(Math.random() * 2);   // two of them side by side don't breathe in step
  }
  /** a clip of that name is loaded */
  hasClip(name: string) { return this.actions.has(name); }
  /** QA (lab.html?avatar's sweep): hold the pose `clip` has `t` seconds in, as a trainer playing it stands: the bones the
   *  clip keys follow it, the rest keep the relaxed pose, and a wide top holds the arms out. Its own mixer, so it works
   *  on a trainer made without clips; the next setPose() or setLook() puts the test pose back. */
  sampleClip(clip: AnimationClip, t: number) {
    this.posed = 'relaxed'; this.pose();
    const S = (this.sampler ??= { mixer: new AnimationMixer(this.root), acts: new Map() });
    S.mixer.stopAllAction();
    let a = S.acts.get(clip);
    if (!a) S.acts.set(clip, (a = S.mixer.clipAction(clip)));
    a.reset(); a.setLoop(LoopRepeat, Infinity); a.play(); a.time = ((t % clip.duration) + clip.duration) % clip.duration;
    S.mixer.update(0);
    this.spreadArms();
    this.root.updateMatrixWorld(true);
    if (this.sways.length) { this.sway(0); this.root.updateMatrixWorld(true); }
  }
  private sampler: { mixer: AnimationMixer; acts: Map<AnimationClip, AnimationAction> } | null = null;

  // ---- locomotion: walk, run and sprint (clips.glb, tools/avatar/clips.mjs) blended by ground speed over whatever play()
  // runs, all three on one phase (left foot forward at 0), so the feet stay planted at any speed between the clips' own
  private loco: { set: (LocoClip & { a: AnimationAction })[]; want: number; s: number; w: number; phase: number; on: boolean } | null = null;
  /** Move at `speed`: world metres a second over the ground (the scale of this body and its parents is taken out). Call
   *  it every frame before update(), 0 when standing. Walk, run and sprint blend by speed, played at the pace their feet
   *  need; below a slow walk it eases into whatever play() runs (idle, talk...), which takes over again at a stop. False
   *  when the clip set has no locomotion (an older clips.glb, or none yet): the caller keeps its own gait. */
  setLocomotion(speed: number): boolean {
    if (!this.loco) return false;
    let k = 1;
    for (let o: Object3D | null = this.root; o; o = o.parent) k *= o.scale.y;
    this.loco.want = Math.max(0, speed) / (k || 1);
    return true;
  }
  /** how far into locomotion the body is (0 standing, 1 walking or running) */
  get moving() { return this.loco?.w ?? 0; }
  private stepLoco(dt: number) {
    const L = this.loco;
    if (!L) return;
    L.s += (L.want - L.s) * Math.min(1, dt * 12);
    if (L.want === 0 && L.s < 1e-3) L.s = 0;
    const set = L.set, v0 = set[0].speed;
    // in from a slow walk: fully walking by a third of the walk's own speed
    const target = Math.min(1, L.s / (0.35 * v0));
    L.w += (target - L.w) * Math.min(1, dt * 10);
    if (target === 0 && L.w < 0.01) {
      L.w = 0;
      if (L.on) { for (const g of set) g.a.stop(); for (const a of this.actions.values()) a.weight = 1; L.on = false; }
      return;
    }
    if (!L.on) { for (const g of set) { g.a.reset(); g.a.setLoop(LoopRepeat, Infinity); g.a.timeScale = 0; g.a.weight = 0; g.a.play(); } L.on = true; }
    let i = 0;
    while (i < set.length - 1 && L.s > set[i + 1].speed) i++;
    const A = set[i], B = set[Math.min(i + 1, set.length - 1)];
    const t = A === B ? 0 : Math.min(1, Math.max(0, (L.s - A.speed) / (B.speed - A.speed)));
    // ground one cycle covers; slower than a walk or faster than a sprint, the pace stops following (half to 1.4 times)
    const cyc = A.speed * A.dur + (B.speed * B.dur - A.speed * A.dur) * t;
    const pace = Math.min(Math.max(L.s, 0.5 * v0), 1.4 * set[set.length - 1].speed);
    L.phase = (L.phase + (dt * pace) / cyc) % 1;
    for (const g of set) {
      g.a.weight = L.w * (g === A ? (A === B ? 1 : 1 - t) : g === B ? t : 0);
      g.a.time = ((L.phase + g.lead) % 1) * g.dur;
    }
    for (const a of this.actions.values()) a.weight = 1 - L.w;
  }
  /** how far the arms hold out (degrees): the wider of the top's and the bottom's spread (a robe, a cape, a wide skirt the
   *  hands would pass through; tools/build-avatar.mjs measures it) */
  get spread() { return Math.max(partById(this.look.top)?.spread ?? 0, partById(this.look.bottom)?.spread ?? 0); }
  /** a wide garment holds the clip's arms out by its spread, as the relaxed pose does */
  private spreadArms() {
    const deg = this.spread;
    if (!deg) return;
    this.root.updateMatrixWorld(true);
    // about the trainer's own forward axis (its root's Z), whichever way the trainer faces
    const rootQ = this.root.getWorldQuaternion(_q2).invert();
    for (const [side, k] of [['L', 1], ['R', -1]] as const) {
      const b = this.bones.get(`${side}Arm`), p = b?.parent;
      if (!b || !p) continue;
      _ax.set(0, 0, 1).applyQuaternion(p.getWorldQuaternion(_q).premultiply(rootQ).invert());
      b.quaternion.premultiply(_q.setFromAxisAngle(_ax, (k * deg * Math.PI) / 180));
    }
  }
  /** Play a clip: looping, or once and back to `rest`. False when there is no such clip (no clip set yet: TODO, the
   *  stopgap or the native Let's Go clips fill index.clips). */
  play(name: string, once = false, fade = 0.2): boolean {
    const a = this.actions.get(name);
    if (!a) return false;
    if (a === this.cur && !once) return true;
    a.reset();
    a.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1);
    if (this.cur && this.cur !== a && fade > 0) a.crossFadeFrom(this.cur, fade, false);
    else if (this.cur && this.cur !== a) this.cur.stop();
    a.play();
    this.cur = a; this.once = once; this.current = name;
    return true;
  }
  /** a one-shot still in its first `k` of its length */
  busy(k = 0.75) { return this.once && !!this.cur && this.cur.time < this.cur.getClip().duration * k; }

  update(dt: number) {
    if (this.mixer) {
      this.stepLoco(dt); this.mixer.update(dt); this.spreadArms(); this.root.updateMatrixWorld(true);
      if (this.sways.length) { this.sway(dt); this.root.updateMatrixWorld(true); }
    }
    this.face.update(dt);
    const m = this.fx;
    for (const { fx: f } of this.allMats) {
      f.flash.value = m.flash.value; f.tintAmt.value = m.tintAmt.value; f.rimAmt.value = m.rimAmt.value; f.fade.value = m.fade.value;
      f.tint.value.copy(m.tint.value); f.rim.value.copy(m.rim.value);
    }
    // a fade twin (toon.ts setFade) keeps the texture its material had when it was made: follow the material's
    for (const w of this.worn.values()) for (const sm of w.meshes) {
      const u = sm.userData as { fadeMat?: Material & { map?: Texture | null }; solidMat?: Material & { map?: Texture | null } };
      const solid = (sm.material === u.fadeMat ? u.solidMat : sm.material) as { map?: Texture | null } | undefined;
      if (u.fadeMat && solid && u.fadeMat.map !== solid.map) u.fadeMat.map = solid.map ?? null;
    }
    if (this.warm && --this.warm.frames <= 0) {
      for (const sm of this.warm.meshes) { sm.removeFromParent(); releaseDraws(sm); }
      for (const pm of this.warm.mats) this.give(pm);
      this.warm = null;
    }
    for (let i = this.trash.length - 1; i >= 0; i--) if (--this.trash[i].frames <= 0) { this.trash[i].t.dispose(); this.trash.splice(i, 1); }
  }

  dispose() {
    this.disposed = true;
    if (this.mixer) { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root); }
    this.loco = null;
    for (const k of [...this.worn.keys()]) this.unwear(k);
    if (this.warm) for (const sm of this.warm.meshes) { sm.removeFromParent(); releaseDraws(sm); }
    for (const pm of this.allMats) {
      if (pm.mat.map?.userData.avatarCopy) pm.mat.map.dispose();
      if (pm.dye.maskNode?.value.userData.avatarCopy) pm.dye.maskNode.value.dispose();
      pm.mat.dispose();
    }
    for (const { t } of this.trash) t.dispose();
    this.allMats = []; this.pool.clear(); this.trash = [];
    this.root.removeFromParent();
  }
}
