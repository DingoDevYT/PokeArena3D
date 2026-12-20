/* Procedural clips for models that ship without animations (most Pokemon-3D-api models: Game Freak rigs with the
   standard bone names - Hips/Waist, Spine1..n, Neck, Head, Jaw, L/R Thigh-Leg-Foot-Toe, L/R Shoulder-Arm-ForeArm-Hand,
   Tail1..n, Ears, Feelers, Wings, Tentacles - or the skeleton autoRig.ts fits to a static mesh).
   Motion follows the species' archetype (tools/build-roster.mjs: PokeAPI body shape + types):
     biped / quad  - leg gait (quads trot, front legs half a cycle off), heavy bodies stomp slower and sway
     flyer         - hovers on wingbeats, pitches into flight, dives at the target
     buzz          - insect wings: fast small beats, body steady
     serpent       - a travelling S-wave down the body, head held level; coils back and strikes
     fish          - swims in the air: tail-led wave, fins paddling, darts
     bounce        - ball bodies hop with squash on landing and stretch in the air
     blob          - oozes: squash-stretch surges, wobble
     floater       - ghosts / psychic / magnets: drift and bob, arms trailing
     tentacle      - tentacles ripple round the body
   Every motion is a rotation about a MODEL axis (X = side, so pitch; Y = up, so yaw; Z = forward, so roll), converted into
   each bone's own frame from its rest pose, so limbs swing the right way whatever axes the rig's bones use. Side-to-side
   bends use yaw on bones lying along the body and roll on upright ones. Clips get the game's names: Idle, Walk_Loop,
   Run_Loop, Attack_Physical, Attack_Special, Roar, Hurt, Faint, Sleep. */
import { AnimationClip, Bone, Box3, Matrix3, Matrix4, Object3D, Quaternion, QuaternionKeyframeTrack, SkinnedMesh, Vector3, VectorKeyframeTrack } from 'three/webgpu';
import type { Arch } from './autoRig';

export interface ArchInfo { arch?: Arch; heavy?: boolean; float?: boolean }
type Role = 'hips' | 'spine' | 'neck' | 'head' | 'jaw' | 'thigh' | 'shin' | 'shoulder' | 'arm' | 'forearm' | 'tail' | 'ear' | 'wing' | 'tentacle' | 'feeler';
interface RB { bone: Bone; role: Role; side: number; chain: number; qL: Quaternion; qW: Quaternion; front: boolean; base: Ang; k: number; vert: boolean; s: number; rad: number }

const AX = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const ROLE: [RegExp, Role][] = [
  [/^(hips?|waist|pelvis|root_?hip)$/, 'hips'], [/^(spine|chest|torso|body)\d*$/, 'spine'], [/^neck\d*$/, 'neck'], [/^head\d*$/, 'head'],
  [/^(jaw|mouth|lowerjaw)\d*$/, 'jaw'], [/^(thigh|upleg|legupper|hipjoint)\d*$/, 'thigh'], [/^(leg|calf|shin|knee|lowerleg)\d*$/, 'shin'],
  [/^(shoulder|clavicle|collar)\d*$/, 'shoulder'], [/^(arm|upperarm)\d*$/, 'arm'], [/^(forearm|lowerarm|elbow)\d*$/, 'forearm'],
  [/tail/, 'tail'], [/^ear/, 'ear'], [/wing/, 'wing'], [/^tentacle/, 'tentacle'], [/(feeler|hair|tentacle|antenna|fin|leaf|petal|vine|ribbon|horn|crest|mane|flame)/, 'feeler'],
];

/** Game Freak names with Sketchfab's suffixes stripped: "LThigh_23" -> side L, "thigh" */
function parseName(n: string): { base: string; lr: number } {
  let s = n.replace(/^.*[:|]/, '').replace(/^[\d\s_]+/, '').replace(/_?\d+$/, '').replace(/_end$/i, '');
  let lr = 0;
  const m = /^([LR])(?=[A-Z])/.exec(s) ?? /^(Left|Right)/.exec(s) ?? /[_.]([LR])$/.exec(s);
  if (m) { lr = m[1][0] === 'L' ? 1 : -1; s = s.replace(m[0], ''); }
  return { base: s.toLowerCase().replace(/[^a-z0-9]/g, ''), lr };
}

export interface ProcRig { H: number; bones: RB[]; quad: boolean; wings: boolean; serpent: boolean; blob: boolean; hips?: Bone; hipsUp: Vector3; hipsH: number; upAxis: number; arch: Arch; heavy: boolean; flapArms: boolean; gen: boolean }

export function buildRig(scene: Object3D, info: ArchInfo = {}): ProcRig | null {
  let skel: Bone[] = [];
  scene.traverse((o) => { const s = o as SkinnedMesh; if (s.isSkinnedMesh && s.skeleton.bones.length > skel.length) skel = s.skeleton.bones; });
  if (skel.length < 3) return null;
  scene.updateMatrixWorld(true);
  const gen = !!scene.userData.autoRig;
  const inv = new Matrix4().copy(scene.matrixWorld).invert(), invQ = new Quaternion().setFromRotationMatrix(inv);
  const box = new Box3().setFromObject(scene, true), H = Math.max(1e-3, box.max.y - box.min.y), y0 = box.min.y;
  const pos = (b: Bone) => b.getWorldPosition(new Vector3()).applyMatrix4(inv);
  const bones: RB[] = [];
  const roleOf = new Map<Bone, Role>();
  for (const b of skel) {
    const { base } = parseName(b.name);
    const hit = ROLE.find(([re]) => re.test(base));
    if (hit) roleOf.set(b, hit[1]);
  }
  if (![...roleOf.values()].some((r) => r === 'thigh' || r === 'arm' || r === 'spine' || r === 'tail' || r === 'head')) {
    // no Game Freak names (Kakuna's 'Bone.003'...): roles from where each bone sits. Up the middle = spine, top = head,
    // low and out to the side = legs, mid and out = arms, behind = tail.
    roleOf.clear();
    const ps = new Map(skel.map((b) => [b, pos(b)]));
    const zsorted = [...ps.values()].map((v) => v.z).sort((a, b) => a - b), zLo = zsorted[Math.floor(zsorted.length * 0.15)];
    const top = skel.reduce((a, b) => (ps.get(b)!.y > ps.get(a)!.y ? b : a));
    for (const b of skel) {
      const p = ps.get(b)!, y = (p.y - y0) / H, side = Math.abs(p.x) / H;
      roleOf.set(b, b === top ? 'head' : side > 0.12 ? (y < 0.35 ? 'thigh' : 'arm') : p.z < zLo && y < 0.6 ? 'tail' : 'spine');
    }
  }
  const arch: Arch = info.arch ?? 'biped';
  // hands / feet tell a quadruped (front legs on the ground) from a biped (arms up)
  let handY = Infinity;
  for (const b of skel) if (/^(hand|finger|claw)/.test(parseName(b.name).base)) handY = Math.min(handY, (pos(b).y - y0) / H);
  const roles = [...roleOf.values()], hasThigh = roles.includes('thigh');
  const quad = (hasThigh && handY < 0.22) || (arch === 'quad' && (hasThigh || roles.includes('arm')));
  const zs = skel.map((b) => pos(b).z).sort((a, b) => a - b), zMid = zs[zs.length >> 1];
  const hipsB = skel.find((b) => roleOf.get(b) === 'hips') ?? skel.find((b) => roleOf.get(b) === 'spine'), hp = hipsB ? pos(hipsB) : new Vector3();
  for (const b of skel) {
    const role = roleOf.get(b);
    if (!role) continue;
    // chain index: how many same-role ancestors (tail1 = 0, tail2 = 1, ...)
    let chain = 0; for (let p = b.parent; p && roleOf.get(p as Bone) === role; p = p.parent) chain++;
    const p = pos(b), { lr } = parseName(b.name);
    const side = Math.abs(p.x) > 0.015 * H ? Math.sign(p.x) : lr;
    const qW = b.getWorldQuaternion(new Quaternion()).premultiply(invQ);
    // which way the bone runs: to its first child, else on from its parent
    const kid = b.children.find((c) => (c as Bone).isBone) as Bone | undefined;
    const dir = kid ? pos(kid).sub(p) : b.parent && (b.parent as Bone).isBone ? p.clone().sub(pos(b.parent as Bone)) : new Vector3(0, 1, 0);
    const vert = dir.lengthSq() < 1e-12 || Math.abs(dir.normalize().y) > 0.6;
    bones.push({ bone: b, role, side, chain, qL: b.quaternion.clone(), qW, front: p.z > zMid, base: [0, 0, 0], k: 1, vert, s: 0, rad: Math.atan2(p.z - hp.z, p.x - hp.x) });
  }
  // a bend is shared down a chain: Arbok's nine spine bones (or a 13-bone tail) each taking a full share curl into a ball
  const len = new Map<Role, number>();
  for (const r of bones) len.set(r.role, Math.max(len.get(r.role) ?? 0, r.chain + 1));
  const share: Partial<Record<Role, number>> = { spine: 2, neck: 1, tail: 3, feeler: 2, ear: 2 };
  for (const r of bones) { const want = share[r.role]; if (want) r.k = want / Math.max(want, len.get(r.role)!); }
  // position along the body for travelling waves: tail tip negative, head positive
  const nSp = len.get('spine') ?? 0, nNk = len.get('neck') ?? 0;
  for (const r of bones) r.s = r.role === 'tail' ? -(r.chain + 1) : r.role === 'spine' ? r.chain : r.role === 'neck' ? nSp + r.chain : r.role === 'head' ? nSp + nNk + r.chain : r.role === 'hips' ? -0.5 : 0;
  // Bind poses are not resting poses. A snake / caterpillar rig (Ekans, Arbok, Caterpie, Weedle) is a vertical pole: lay
  // the tail chain down behind and raise the front like a cobra. A biped's T-pose arms come down to the sides.
  const size = box.getSize(new Vector3());
  const serpent = !gen && size.y > 2.4 * Math.max(size.x, size.z) && bones.some((r) => r.role === 'tail');
  const wings = bones.some((r) => r.role === 'wing'), flapArms = (arch === 'flyer' || arch === 'buzz') && !wings && !quad;
  for (const r of bones) {
    if (serpent && r.role === 'tail') { r.base = r.chain ? [0.06, 0.22 * Math.sin(r.chain * 0.9), 0] : [1.45, 0, 0]; r.vert = false; }
    if (serpent && r.role === 'spine') r.base = [r.chain ? -0.05 : 0.2, 0, 0];
    // a snake / eel lying along the floor (fitted rig): lift the front off the ground, head level
    if (gen && arch === 'serpent' && !r.vert && r.role === 'neck') r.base = [-0.35, 0, 0];
    if (gen && arch === 'serpent' && !r.vert && r.role === 'head') r.base = [0.3, 0, 0];
    if (!quad && !flapArms && r.role === 'arm' && !r.chain) {
      const kid = r.bone.children.find((c) => (c as Bone).isBone) as Bone | undefined;
      if (kid) {
        const d = pos(kid).sub(pos(r.bone)), elev = Math.asin(Math.max(-1, Math.min(1, d.y / Math.max(1e-6, d.length()))));
        if (elev > -0.5 && Math.abs(d.x) > Math.abs(d.z)) r.base = [0, 0, -Math.sign(d.x) * (gen ? Math.min(0.7, elev + 0.6) : Math.min(1.1, elev + 0.9))];
      }
    }
  }
  const hipsRB = bones.find((r) => r.role === 'hips') ?? bones.find((r) => r.role === 'spine' && r.chain === 0);
  let hipsUp = new Vector3(0, 0, 0), hipsH = 0, upAxis = 1;
  if (hipsRB?.bone.parent) {
    // a model-space "up" step, expressed in the hips' parent space (positions there carry the rig's scale)
    const pInv = new Matrix4().copy(hipsRB.bone.parent.matrixWorld).invert().multiply(scene.matrixWorld);
    hipsUp = new Vector3(0, H, 0).applyMatrix3(new Matrix3().setFromMatrix4(pInv));
    hipsH = (pos(hipsRB.bone).y - y0) / H;
    // the hips' local axis closest to model up (squash scales along it)
    let best = -1;
    for (let k = 0; k < 3; k++) { const a = [AX.x, AX.y, AX.z][k].clone().applyQuaternion(hipsRB.qW); if (Math.abs(a.y) > best) { best = Math.abs(a.y); upAxis = k; } }
  }
  // a fitted rig with no legs found on a walker: the body itself waddles, breathes and lunges harder
  const blob = gen && !hasThigh && (arch === 'biped' || arch === 'quad');
  return { H, bones, quad, wings, serpent, blob, hips: hipsRB?.bone, hipsUp, hipsH, upAxis, arch, heavy: !!info.heavy, flapArms, gen };
}

/* ---------- poses: per bone, angles about the model axes (pitch x, yaw y, roll z) at time t ---------- */
type Ang = [number, number, number];
type PoseFn = (r: RB, t: number) => Ang | null;
interface RootFx { y?: number; s?: [number, number, number] }   // y in body heights; s = scale [side, up, forward]
type RootFn = (t: number) => RootFx;
const TAU = Math.PI * 2;
const sm = (k: number) => k * k * (3 - 2 * k);
/** piecewise smooth curve through (time, value) keys */
const curve = (keys: [number, number][]) => (t: number) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1] = keys[i]; return v0 + (v1 - v0) * sm((t - t0) / (t1 - t0)); }
  return keys[keys.length - 1][1];
};
/** side-to-side bend: yaw for bones lying along the body, roll for upright ones */
const lat = (r: RB, a: number, pitch = 0): Ang => (r.vert ? [pitch, 0, a] : [pitch, a, 0]);
/** a tentacle swings out from the body's axis */
const flare = (r: RB, a0: number): Ang => { const a = Math.max(-0.02, a0); return [-a * Math.sin(r.rad), 0, a * Math.cos(r.rad)]; };
const wingLike = (rig: ProcRig, r: RB) => r.role === 'wing' || (rig.flapArms && (r.role === 'arm' || r.role === 'forearm' || r.role === 'shoulder'));
const body = (r: RB) => r.role === 'spine' || r.role === 'neck' || r.role === 'head' || r.role === 'tail';

function gait(rig: ProcRig, T: number, A0: number, run: boolean): PoseFn {
  const w = TAU / T, hv = rig.heavy ? 1 : 0, A = A0 * (rig.gen ? 0.8 : 1);
  return (r, t) => {
    const ph = w * t, legPh = (lr: number, front: boolean) => ph + (lr > 0 ? 0 : Math.PI) + (rig.quad && front ? Math.PI : 0);
    switch (r.role) {
      case 'thigh': return r.chain ? null : [A * Math.sin(legPh(r.side, false)), 0, 0];
      case 'shin': return r.chain ? null : [0.55 * A * Math.max(0, -Math.cos(legPh(r.side, false))) + 0.1 * A, 0, 0];
      case 'shoulder': return rig.quad ? [0.4 * A * Math.sin(legPh(r.side, true)), 0, 0] : [0, 0, 0];
      case 'arm': return rig.quad ? [0.7 * A * Math.sin(legPh(r.side, true)), 0, 0] : r.chain ? null : [-0.6 * A * Math.sin(legPh(r.side, false)), 0, -r.side * 0.12];
      case 'forearm': return rig.quad ? [0.5 * A * Math.max(0, -Math.cos(legPh(r.side, true))), 0, 0] : [-0.25 * A, 0, 0];
      case 'spine': return rig.blob ? [(run ? 0.08 : 0.03) + 0.05 * Math.sin(2 * ph), 0.05 * Math.sin(ph), (run ? 0.1 : 0.07) * Math.sin(ph)]
        : lat(r, 0.05 * hv * Math.sin(ph), (run ? 0.06 : 0.02) + 0.03 * Math.sin(2 * ph));
      case 'neck': case 'head': return [-0.03 * Math.sin(2 * ph) - (run ? 0.04 : 0), -0.03 * Math.sin(ph), 0];
      case 'tail': return lat(r, 0.12 * Math.sin(ph - r.chain * 0.6) * (run ? 1.3 : 1), 0.04 * Math.sin(2 * ph - r.chain * 0.5));
      case 'ear': case 'feeler': return [0.08 * Math.sin(2 * ph + r.chain * 0.7), 0, 0];
      case 'tentacle': return flare(r, 0.1 + 0.12 * Math.sin(ph + r.rad));
      case 'wing': return r.chain ? [0, 0, r.side * 0.15 * Math.sin(2 * ph - 0.6)] : [0, 0, r.side * (run ? 0.55 : 0.35) * Math.sin(2 * ph)];
      default: return null;
    }
  };
}

function idle(rig: ProcRig, T: number, sleep = false): PoseFn {
  const w = TAU / T;
  return (r, t) => {
    const s = Math.sin(w * t), c = Math.cos(w * t);
    const droop = sleep ? 1 : 0;
    switch (r.role) {
      case 'spine': return [(rig.blob ? 0.04 : 0.025) * s + 0.12 * droop, 0, rig.blob ? 0.02 * Math.sin(w * t * 0.5) : 0];
      case 'neck': return [0.03 * Math.sin(w * t - 0.6) + 0.2 * droop, 0, 0];
      case 'head': return [0.04 * Math.sin(w * t - 1) + 0.25 * droop, 0.05 * Math.sin(w * t * 0.5), 0];
      case 'jaw': return [0, 0, 0];
      case 'arm': return rig.quad ? null : [0.04 * c, 0, -r.side * (0.05 + 0.03 * s)];
      case 'forearm': return rig.quad ? null : [-0.08, 0, 0];
      case 'thigh': return [0.02 * s, 0, 0];
      case 'tail': return lat(r, 0.1 * Math.sin(w * t - r.chain * 0.6) * (sleep ? 0.3 : 1), 0.03 * c);
      case 'ear': case 'feeler': return [0.06 * Math.sin(w * t * 1.5 + r.chain * 0.8), 0, 0];
      case 'tentacle': return flare(r, 0.08 + 0.05 * Math.sin(w * t * 2 + r.rad));
      case 'wing': return [0, 0, r.side * (rig.wings && !rig.quad && !sleep ? 0.22 : 0.05) * Math.sin(w * t * 2 - r.chain * 0.5)];
      default: return null;
    }
  };
}

/* ---------- the other archetypes' locomotion: [pose, root motion] for idle (n = 1 cycle base), walk, run, sleep ---------- */
type Loco = { fn: PoseFn; root?: RootFn };

/** wingbeats: n beats per clip, A = beat size, lean = pitch into flight */
function fly(rig: ProcRig, T: number, n: number, A0: number, lean: number, buzz: boolean, sleep = false): Loco {
  const w = TAU / T, A = A0 * (rig.gen ? 0.6 : 1);
  const fn: PoseFn = (r, t) => {
    const fp = w * n * t;
    if (wingLike(rig, r)) {
      const outer = r.chain > 0 || r.role === 'forearm', lag = (r.chain + (r.role === 'forearm' ? 1 : 0)) * 0.6;
      if (sleep) return [0, 0, r.side * (outer ? 0.04 : -0.1 + 0.05 * Math.sin(w * t))];
      return [0, 0, r.side * ((outer ? 0 : buzz ? 0.3 : 0.12) + A * (outer ? 0.45 : r.role === 'shoulder' ? 0.4 : 1) * Math.sin(fp - lag))];
    }
    const bob = buzz ? 0 : Math.sin(fp + Math.PI);
    switch (r.role) {
      case 'spine': return [lean + 0.03 * bob + (sleep ? 0.1 : 0), 0, 0];
      case 'neck': case 'head': return [-lean * 0.5 - 0.025 * bob + 0.03 * Math.sin(w * t), 0.04 * Math.sin(w * t), 0];
      case 'thigh': return r.chain || rig.quad ? null : [0.5, 0, 0];   // legs tucked under
      case 'shin': return r.chain || rig.quad ? null : [0.45, 0, 0];
      case 'arm': return rig.quad ? null : [0.1, 0, -r.side * 0.05];
      case 'tail': return lat(r, 0.06 * Math.sin(w * t - r.chain * 0.6), 0.06 * Math.sin(fp - 1 - r.chain * 0.5) * (buzz ? 0.2 : 1));
      case 'ear': case 'feeler': return [0.08 * Math.sin(fp - r.chain), 0, 0];
      case 'tentacle': return flare(r, 0.1 + 0.06 * Math.sin(w * t * 2 + r.rad));
      default: return null;
    }
  };
  return { fn, root: (t) => ({ y: buzz || sleep ? 0.02 * Math.sin(w * t) : 0.025 * Math.sin(w * n * t - 1.2) }) };
}

/** drifting floaters (ghosts, magnets, balloons): bob, lean into travel, arms trailing */
function drift(rig: ProcRig, T: number, lean: number, trail: number, bob: number, sleep = false): Loco {
  const w = TAU / T;
  const fn: PoseFn = (r, t) => {
    const ph = w * t;
    switch (r.role) {
      case 'spine': return lat(r, 0.04 * Math.sin(ph + 1 + r.s * 0.5), lean + 0.03 * Math.sin(ph) + (sleep ? 0.12 : 0));
      case 'neck': case 'head': return [-lean * 0.4 + 0.03 * Math.sin(ph - 0.8) + (sleep ? 0.2 : 0), 0.04 * Math.sin(ph), 0];
      case 'arm': return rig.quad || r.chain ? null : [trail + 0.12 * Math.sin(ph + r.side), 0, r.side * (0.1 + 0.06 * Math.sin(2 * ph))];
      case 'forearm': return rig.quad ? null : [0.1 + trail * 0.5 + 0.08 * Math.sin(2 * ph + r.side), 0, 0];
      case 'thigh': return r.chain ? null : [0.15 + trail * 0.5 + 0.08 * Math.sin(ph + r.side), 0, 0];   // legs dangle
      case 'shin': return r.chain ? null : [0.2, 0, 0];
      case 'tail': case 'feeler': case 'ear': return lat(r, 0.15 * Math.sin(ph - r.chain * 0.8), 0.05 * Math.sin(2 * ph - r.chain));
      case 'wing': return [0, 0, r.side * 0.15 * Math.sin(2 * ph)];
      case 'tentacle': return flare(r, 0.12 + trail * 0.3 + 0.08 * Math.sin(2 * ph + r.rad));
      default: return null;
    }
  };
  return { fn, root: (t) => ({ y: (sleep ? -0.03 : 0) + bob * Math.sin(w * t) }) };
}

/** swimmers and slitherers: a wave travelling from head to tail, n cycles per clip */
function swim(rig: ProcRig, T: number, n: number, A: number, fish: boolean): Loco {
  const w = TAU / T;
  const fn: PoseFn = (r, t) => {
    const ph = w * n * t;
    if (body(r)) {
      const wave = Math.sin(ph + r.s * (fish ? 0.9 : 0.8));
      const k = r.role === 'tail' ? (fish ? 1 + 0.25 * r.chain : 0.9) : r.role === 'spine' ? (fish ? 0.35 : 0.7) : r.role === 'neck' ? (fish ? 0.2 : 0.5) : -0.35;
      const share = Math.max(0.45, r.k) / r.k;   // a travelling wave doesn't sum like a curl: long chains (Ekans' 13 tail bones) keep a fair bend per joint
      return lat(r, A * k * wave * share, fish ? 0.03 * Math.sin(ph + r.s) : 0);
    }
    switch (r.role) {
      case 'wing': case 'arm': return r.chain ? null : [0, 0, r.side * 0.25 * Math.sin(2 * ph + r.side)];   // fins paddle
      case 'forearm': return [0, 0, r.side * 0.15 * Math.sin(2 * ph - 0.6)];
      case 'feeler': case 'ear': return [0.15 * Math.sin(2 * ph - r.chain * 0.7), 0, 0];
      case 'thigh': return r.chain ? null : [0.12 * Math.sin(ph + r.side), 0, 0];
      case 'tentacle': return flare(r, 0.1 + 0.08 * Math.sin(ph + r.rad));
      case 'jaw': return [0.04 + 0.04 * Math.sin(2 * ph), 0, 0];
      default: return null;
    }
  };
  return { fn, root: fish ? (t) => ({ y: 0.025 * Math.sin(w * t) }) : undefined };
}

/** hops: n per clip, h = height (body heights); squash on landing, stretch in the air */
function hop(rig: ProcRig, T: number, n: number, h: number, lean: number): Loco {
  const phase = (t: number) => ((n * t) / T) % 1;
  const arc = (t: number) => Math.sin(Math.PI * phase(t)), land = (t: number) => { const p = phase(t); return Math.max(0, 1 - Math.min(p, 1 - p) / 0.15) ** 2; };
  const fn: PoseFn = (r, t) => {
    const a = arc(t), c = land(t);
    switch (r.role) {
      case 'spine': return [lean * a - 0.05 * c, 0, 0];
      case 'neck': case 'head': return [-lean * 0.4 * a + 0.06 * c, 0, 0];
      case 'arm': return r.chain ? null : [0, 0, r.side * (0.35 * a - 0.1 * c)];
      case 'thigh': return r.chain ? null : [-0.3 * a, 0, 0];
      case 'shin': return r.chain ? null : [0.45 * a, 0, 0];
      case 'ear': case 'feeler': return [-0.25 * a + 0.2 * c, 0, 0];
      case 'tail': return lat(r, 0, 0.25 * a - 0.1 * c);
      case 'wing': return [0, 0, r.side * 0.4 * a];
      case 'tentacle': return flare(r, 0.1 + 0.25 * c - 0.1 * a);
      default: return null;
    }
  };
  return { fn, root: (t) => { const a = arc(t), c = land(t); return { y: h * a, s: [1 + 0.12 * c - 0.03 * a, 1 - 0.22 * c + 0.08 * a, 1 + 0.12 * c - 0.03 * a] }; } };
}

/** blobs ooze: n surges per clip (squash then stretch), wobble side to side */
function ooze(rig: ProcRig, T: number, n: number, S: number, lean: number): Loco {
  const w = TAU / T;
  const fn: PoseFn = (r, t) => {
    const ph = w * t, su = Math.sin(w * n * t);
    switch (r.role) {
      case 'spine': case 'neck': return lat(r, 0.04 * Math.sin(ph + r.s * 0.7), (lean + S * 0.8 * Math.sin(w * n * t + 1)) * (r.role === 'spine' && !r.chain ? 0.3 : 1));
      case 'head': return lat(r, -0.03 * Math.sin(ph), -lean * 0.5);
      case 'arm': return r.chain ? null : [lean > 0 ? 0.3 * Math.sin(ph + (r.side > 0 ? 0 : Math.PI)) : 0.05 * Math.sin(ph), 0, r.side * (0.08 + 0.05 * su)];
      case 'tail': case 'feeler': case 'ear': return lat(r, 0.1 * Math.sin(ph - r.chain * 0.7));
      case 'tentacle': return flare(r, 0.1 + 0.1 * su);
      default: return null;
    }
  };
  return { fn, root: (t) => { const su = Math.sin(w * n * t); return { s: [1 - S * 0.5 * su, 1 + S * su, 1 - S * 0.5 * su] }; } };
}

/** tentacles ripple round the body (phase by angle), n cycles per clip */
function ripple(rig: ProcRig, T: number, n: number, A: number, lean: number, bob: number): Loco {
  const w = TAU / T;
  const fn: PoseFn = (r, t) => {
    const ph = w * n * t;
    switch (r.role) {
      case 'tentacle': return flare(r, (0.12 + A * Math.sin(ph + r.rad - r.chain * 0.7)) * (r.chain ? 0.6 : 1));
      case 'feeler': return lat(r, A * 0.8 * Math.sin(ph - r.chain * 0.7), 0.1 * Math.sin(ph + r.side));
      case 'spine': return lat(r, 0.03 * Math.sin(w * t), lean + 0.03 * Math.sin(ph));
      case 'neck': case 'head': return [-lean * 0.4 + 0.03 * Math.sin(ph - 1), 0, 0];
      case 'arm': return r.chain ? null : [0.15 * Math.sin(ph + r.side), 0, r.side * 0.1];
      default: return null;
    }
  };
  return { fn, root: (t) => ({ y: bob * Math.sin(w * t) }) };
}

/** one-shot actions: key curves for a few channels, applied per role, with each archetype's flavour */
type Kind = 'phys' | 'spec' | 'roar' | 'hurt' | 'faint';
const DUR: Record<Kind, number> = { phys: 1.1, spec: 1.3, roar: 1.8, hurt: 0.5, faint: 1.4 };
function action(rig: ProcRig, kind: Kind): Loco {
  const K = {
    phys: { spine: [[0, 0], [0.35, -0.22], [0.55, 0.32], [0.8, 0.2], [1.1, 0]], head: [[0, 0], [0.35, -0.15], [0.55, 0.22], [1.1, 0]], arm: [[0, 0], [0.35, 0.6], [0.55, -1.3], [0.8, -0.9], [1.1, 0]], jaw: [[0, 0], [0.45, 0.1], [0.55, 0.35], [0.8, 0.2], [1.1, 0]], leg: [[0, 0], [0.35, 0.15], [0.55, -0.25], [1.1, 0]], spread: [[0, 0], [1.1, 0]], tail: [[0, 0], [0.35, -0.3], [0.55, 0.35], [1.1, 0]], wing: [[0, 0.1], [0.18, 0.7], [0.32, -0.15], [0.45, 0.6], [0.55, -0.4], [0.8, -0.3], [1.1, 0.1]], y: [[0, 0], [0.35, 0.07], [0.55, -0.04], [1.1, 0]] },
    spec: { spine: [[0, 0], [0.45, -0.28], [0.65, 0.18], [0.95, 0.12], [1.3, 0]], head: [[0, 0], [0.45, -0.3], [0.65, 0.3], [0.95, 0.25], [1.3, 0]], arm: [[0, 0], [0.45, 0.3], [0.65, -0.9], [0.95, -0.8], [1.3, 0]], jaw: [[0, 0], [0.5, 0.15], [0.65, 0.5], [0.95, 0.45], [1.3, 0]], leg: [[0, 0], [0.45, 0.1], [0.65, -0.12], [1.3, 0]], spread: [[0, 0], [0.45, 0.55], [0.65, 0.35], [1.3, 0]], tail: [[0, 0], [0.45, 0.25], [0.65, -0.2], [1.3, 0]], wing: [[0, 0.1], [0.45, 0.85], [0.6, 0.6], [0.75, 0.85], [0.95, 0.6], [1.3, 0.1]], y: [[0, 0], [0.45, 0.06], [0.95, 0.05], [1.3, 0]] },
    roar: { spine: [[0, 0], [0.35, -0.3], [0.6, -0.12], [1.4, -0.1], [1.8, 0]], head: [[0, 0], [0.35, -0.45], [0.6, -0.3], [1.4, -0.3], [1.8, 0]], arm: [[0, 0], [0.4, -0.4], [1.4, -0.35], [1.8, 0]], jaw: [[0, 0], [0.4, 0.6], [1.4, 0.55], [1.8, 0]], leg: [[0, 0], [1.8, 0]], spread: [[0, 0], [0.4, 0.5], [1.4, 0.45], [1.8, 0]], tail: [[0, 0], [0.4, -0.4], [1.4, -0.35], [1.8, 0]], wing: [[0, 0.1], [0.4, 0.9], [1.4, 0.85], [1.8, 0.1]], y: [[0, 0], [0.4, 0.05], [1.4, 0.05], [1.8, 0]] },
    hurt: { spine: [[0, 0], [0.08, -0.32], [0.25, -0.12], [0.5, 0]], head: [[0, 0], [0.08, -0.35], [0.25, -0.1], [0.5, 0]], arm: [[0, 0], [0.08, 0.4], [0.5, 0]], jaw: [[0, 0], [0.08, 0.3], [0.5, 0]], leg: [[0, 0], [0.08, 0.12], [0.5, 0]], spread: [[0, 0], [0.08, 0.35], [0.5, 0]], tail: [[0, 0], [0.08, 0.3], [0.5, 0]], wing: [[0, 0.1], [0.08, 0.8], [0.5, 0.1]], y: [[0, 0], [0.08, -0.03], [0.5, 0]] },
    faint: { spine: [[0, 0], [0.3, -0.15], [1.0, 0.2], [1.4, 0.22]], head: [[0, 0], [0.3, -0.2], [1.0, 0.35], [1.4, 0.38]], arm: [[0, 0], [0.3, 0.2], [1.0, 0.3], [1.4, 0.3]], jaw: [[0, 0], [0.3, 0.3], [1.4, 0.15]], leg: [[0, 0], [1.0, 0.18], [1.4, 0.2]], spread: [[0, 0], [0.3, 0.2], [1.4, 0.1]], tail: [[0, 0], [1.4, 0]], wing: [[0, 0.1], [0.3, 0.4], [1.0, -0.2], [1.4, -0.25]], y: [[0, 0], [1.0, -0.05], [1.4, -0.06]] },
  }[kind] as unknown as Record<string, [number, number][]>;
  const c = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, curve(v)])) as Record<string, (t: number) => number>;
  const A = rig.arch, snake = A === 'serpent', fish = A === 'fish', air = A === 'flyer' || A === 'buzz' || A === 'floater' || A === 'fish';
  const gain = snake ? 1.6 : rig.blob || A === 'blob' || A === 'bounce' ? 1.3 : 1;
  const squat = rig.blob || A === 'blob' || A === 'bounce' || A === 'floater' || A === 'tentacle';
  const stub = rig.blob || A === 'blob' || A === 'bounce' ? 0.35 : 1;   // a blob's nubs: a big swing tears the body
  const raw: PoseFn = (r, t) => {
    if (wingLike(rig, r)) return [0, 0, r.side * c.wing(t) * (r.chain || r.role === 'forearm' ? 0.4 : 1)];
    switch (r.role) {
      case 'hips': return null;
      case 'spine': return snake || fish ? lat(r, (fish ? 0.25 : 0.1) * c.tail(t), c.spine(t) * 0.5 * gain) : [c.spine(t) * 0.5 * gain * (squat && !r.chain ? 0.3 : 1), 0, 0];
      case 'neck': return [c.head(t) * 0.5 * gain, 0, 0];
      case 'head': return [c.head(t) * 0.6 * (snake ? 0.5 : 1), 0, 0];
      case 'jaw': return [c.jaw(t), 0, 0];
      case 'shoulder': case 'arm': return rig.quad ? [r.role === 'arm' ? c.leg(t) * 0.8 : 0, 0, 0] : r.chain ? null : [c.arm(t) * (r.role === 'shoulder' ? 0.3 : 1) * stub, 0, -r.side * c.spread(t) * stub];
      case 'forearm': return rig.quad ? null : [c.arm(t) * 0.3 * stub, 0, 0];
      case 'thigh': return r.chain ? null : A === 'flyer' && kind === 'phys' ? [c.arm(t) * 0.35 + 0.3, 0, 0] : [c.leg(t), 0, 0];   // a flyer's talons swing forward
      case 'shin': return r.chain ? null : [-c.leg(t) * 0.6, 0, 0];
      case 'tail': return lat(r, c.tail(t) * (r.chain ? 0.4 : 0.8) * (fish || snake ? 1.5 : 1));
      case 'ear': case 'feeler': return [c.spread(t) * 0.4, 0, 0];
      case 'tentacle': return flare(r, kind === 'phys' ? 0.35 * c.arm(t) : kind === 'faint' ? 1.5 * c.leg(t) : 0.8 * c.spread(t));
      default: return null;
    }
  };
  // a body lying along the floor (snakes, fish, fitted horizontal rigs): pitching its front forward would drive the head
  // into the ground - it rears back for the wind-up and comes down level
  const fn: PoseFn = (r, t) => {
    const a = raw(r, t);
    if (a && !r.vert && (r.role === 'spine' || r.role === 'neck' || r.role === 'head')) a[0] = Math.min(a[0], snake || fish ? 0.05 : 0.12);
    return a;
  };
  // squashy bodies: crouch into the blow, puff up for a special, flatten when they faint
  const squash = A === 'bounce' || A === 'blob';
  const S = {
    phys: curve([[0, 1], [0.3, 0.78], [0.5, 1.15], [0.62, 0.75], [0.85, 1.05], [1.1, 1]]),
    spec: curve([[0, 1], [0.35, 0.85], [0.6, 1.12], [0.95, 1.1], [1.3, 1]]),
    roar: curve([[0, 1], [0.4, 1.1], [1.4, 1.08], [1.8, 1]]),
    hurt: curve([[0, 1], [0.08, 0.8], [0.22, 1.08], [0.5, 1]]),
    faint: curve([[0, 1], [0.3, 1.08], [1.0, 0.68], [1.4, 0.65]]),
  }[kind];
  const hopY = kind === 'phys' && A === 'bounce' ? curve([[0, 0], [0.3, 0], [0.5, 0.28], [0.62, 0], [1.1, 0]]) : null;
  const root: RootFn = (t) => {
    const y = (air ? c.y(t) : kind === 'faint' ? c.y(t) : 0) + (hopY ? hopY(t) : 0);
    if (!squash) return { y };
    const sy = S(t), sx = kind === 'spec' || kind === 'roar' ? sy : 1 / Math.sqrt(Math.max(0.3, sy));   // puff up evenly; squash keeps volume
    return { y, s: [sx, sy, sx] };
  };
  return { fn, root };
}

const qa = new Quaternion(), tv = new Vector3();
function toClip(rig: ProcRig, name: string, T: number, { fn, root }: Loco, fps = 24): AnimationClip {
  const N = Math.max(8, Math.round(T * fps)), times = Array.from({ length: N + 1 }, (_, i) => (i / N) * T);
  const tracks = [];
  for (const r of rig.bones) {
    const hasBase = r.base.some((v) => v !== 0);
    if (!fn(r, 0) && !fn(r, T * 0.37) && !hasBase) continue;
    // model axes expressed in this bone's rest frame
    const qInv = r.qW.clone().invert();
    const ax = [AX.x, AX.y, AX.z].map((a) => tv.copy(a).applyQuaternion(qInv).normalize().clone());
    const vals: number[] = [];
    for (const t of times) {
      const f = fn(r, t), a: Ang = [(f?.[0] ?? 0) * r.k + r.base[0], (f?.[1] ?? 0) * r.k + r.base[1], (f?.[2] ?? 0) * r.k + r.base[2]];
      const q = r.qL.clone();
      for (let k = 0; k < 3; k++) if (a[k]) q.multiply(qa.setFromAxisAngle(ax[k], a[k]));
      vals.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new QuaternionKeyframeTrack(`${r.bone.name}.quaternion`, times, vals));
  }
  if (root && rig.hips && rig.hipsUp.lengthSq() > 0) {
    const p0 = rig.hips.position, s0 = rig.hips.scale, pv: number[] = [], sv: number[] = [];
    let scaled = false;
    for (const t of times) {
      const fx = root(t), s = fx.s ?? [1, 1, 1];
      // scaling about the hips lifts the feet: drop the hips by what the squash takes off below them
      const k = (fx.y ?? 0) - rig.hipsH * (1 - s[1]);
      pv.push(p0.x + rig.hipsUp.x * k, p0.y + rig.hipsUp.y * k, p0.z + rig.hipsUp.z * k);
      if (fx.s) scaled = true;
      const local = [s[0], s[0], s[0]]; local[rig.upAxis] = s[1];   // side and forward always match
      sv.push(s0.x * local[0], s0.y * local[1], s0.z * local[2]);
    }
    tracks.push(new VectorKeyframeTrack(`${rig.hips.name}.position`, times, pv));
    if (scaled) tracks.push(new VectorKeyframeTrack(`${rig.hips.name}.scale`, times, sv));
  }
  return new AnimationClip(name, T, tracks);
}

/** Generated clips for a model with none of its own, named for the game and moving like its archetype. [] if the rig
 *  isn't readable. */
export function procClips(scene: Object3D, info: ArchInfo = {}): AnimationClip[] {
  const rig = buildRig(scene, info);
  if (!rig) return [];
  const A = rig.arch, hv = rig.heavy && (A === 'biped' || A === 'quad');
  const walkT = hv ? 1.15 : 0.9, runT = hv ? 0.72 : 0.55, amp = hv ? 0.85 : 1;
  // two footfalls per cycle; heavy bodies come down harder
  const bobs = (k: number, T: number): RootFn => (t) => ({ y: k * (hv ? 1.5 : 1) * Math.cos((t / T) * TAU * 2) });
  let loco: Record<'idle' | 'walk' | 'run' | 'sleep', [number, Loco]>;
  let fps = 24;
  switch (A) {
    case 'flyer': loco = { idle: [2.4, fly(rig, 2.4, 5, 0.55, 0.04, false)], walk: [0.9, fly(rig, 0.9, 2, 0.6, 0.15, false)], run: [0.55, fly(rig, 0.55, 2, 0.65, 0.28, false)], sleep: [3.2, fly(rig, 3.2, 2, 0, 0.1, false, true)] }; break;
    case 'buzz': fps = 60; loco = { idle: [2.4, fly(rig, 2.4, 22, 0.35, 0.03, true)], walk: [0.9, fly(rig, 0.9, 9, 0.38, 0.15, true)], run: [0.55, fly(rig, 0.55, 7, 0.4, 0.25, true)], sleep: [3.2, fly(rig, 3.2, 2, 0, 0.1, true, true)] }; break;
    case 'floater': loco = { idle: [2.4, drift(rig, 2.4, 0, 0, 0.03)], walk: [0.9, drift(rig, 0.9, 0.15, 0.35, 0.02)], run: [0.55, drift(rig, 0.55, 0.28, 0.6, 0.015)], sleep: [3.2, drift(rig, 3.2, 0, 0, 0.015, true)] }; break;
    case 'fish': loco = { idle: [2.4, swim(rig, 2.4, 2, 0.12, true)], walk: [0.9, swim(rig, 0.9, 2, 0.28, true)], run: [0.55, swim(rig, 0.55, 2, 0.36, true)], sleep: [3.2, swim(rig, 3.2, 1, 0.06, true)] }; break;
    case 'serpent': loco = { idle: [2.4, swim(rig, 2.4, 1, 0.08, false)], walk: [1.1, swim(rig, 1.1, 1, 0.28, false)], run: [0.7, swim(rig, 0.7, 1, 0.36, false)], sleep: [3.2, swim(rig, 3.2, 1, 0.04, false)] }; break;
    case 'bounce': loco = { idle: [2.4, ooze(rig, 2.4, 2, 0.035, 0)], walk: [0.9, hop(rig, 0.9, 2, 0.12, 0.1)], run: [0.55, hop(rig, 0.55, 2, 0.15, 0.18)], sleep: [3.2, ooze(rig, 3.2, 1, 0.025, 0)] }; break;
    case 'blob': loco = { idle: [2.4, ooze(rig, 2.4, 1, 0.04, 0)], walk: [0.9, ooze(rig, 0.9, 2, 0.08, 0.1)], run: [0.55, ooze(rig, 0.55, 2, 0.11, 0.2)], sleep: [3.2, ooze(rig, 3.2, 1, 0.025, 0.08)] }; break;
    case 'tentacle': { const b = info.float ? 0.03 : 0.008; loco = { idle: [2.4, ripple(rig, 2.4, 2, 0.08, 0, b)], walk: [0.9, ripple(rig, 0.9, 2, 0.22, 0.1, b * 0.7)], run: [0.55, ripple(rig, 0.55, 2, 0.3, 0.18, b * 0.5)], sleep: [3.2, ripple(rig, 3.2, 1, 0.04, 0.05, b * 0.5)] }; break; }
    default: loco = {
      idle: [2.4, { fn: idle(rig, 2.4), root: (t) => ({ y: 0.006 * Math.sin((t / 2.4) * TAU) }) }],
      walk: [walkT, { fn: gait(rig, walkT, 0.5 * amp, false), root: bobs(0.02, walkT) }],
      run: [runT, { fn: gait(rig, runT, 0.72 * amp, true), root: bobs(0.04, runT) }],
      sleep: [3.2, { fn: idle(rig, 3.2, true), root: (t) => ({ y: -0.04 + 0.006 * Math.sin((t / 3.2) * TAU) }) }],
    };
  }
  const out = [
    toClip(rig, 'Idle', loco.idle[0], loco.idle[1], fps),
    toClip(rig, 'Walk_Loop', loco.walk[0], loco.walk[1], fps),
    toClip(rig, 'Run_Loop', loco.run[0], loco.run[1], fps),
    toClip(rig, 'Attack_Physical', DUR.phys, action(rig, 'phys')),
    toClip(rig, 'Attack_Special', DUR.spec, action(rig, 'spec')),
    toClip(rig, 'Roar', DUR.roar, action(rig, 'roar')),
    toClip(rig, 'Hurt', DUR.hurt, action(rig, 'hurt')),
    toClip(rig, 'Faint', DUR.faint, action(rig, 'faint')),
    toClip(rig, 'Sleep', loco.sleep[0], loco.sleep[1], fps),
  ];
  for (const c of out) c.userData = { procedural: true, quad: rig.quad, arch: A };
  return out;
}
