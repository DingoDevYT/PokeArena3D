import { Quaternion, Vector3, type Bone } from 'three/webgpu';
import POSE_DATA from './poses.json';

/* The poses the customiser shows until real clips exist (README §4: stopgap clips need the user's OK, native ones need
   their Let's Go dump). The rig rests in a T-pose with palms down; the relaxed pose lowers the arms to the sides, a
   little forward, with soft elbows, loose wrists and curled fingers, as Let's Go's own idle stands. The six test poses
   (Phase 1 QA: no hole at a body border, no body through clothes) start from it: arms raised, arms crossed, a crouch, a
   stride, a reach and a twist. The turns live in poses.json, which tools/build-avatar.mjs reads too: it hides a body
   triangle only where its garment covers it in every one of these poses. Every turn is about an axis of the T-pose
   world (Y up, the trainer facing +Z, its left on +X), applied in the bone's own frame so a child turns with its
   parent. `spread` (degrees) holds the arms out over a wide robe or cape. */

/** 'bind': the rig's own T-pose (QA only: the parts as they were built, no pose applied) */
export type TestPose = 'bind' | 'relaxed' | 'raised' | 'crossed' | 'crouch' | 'stride' | 'reach' | 'twist';
export const TEST_POSES: TestPose[] = ['raised', 'crossed', 'crouch', 'stride', 'reach', 'twist'];
export const POSE_NAMES: Record<TestPose, string> = { bind: 'Bind pose', relaxed: 'Relaxed', raised: 'Arms raised', crossed: 'Arms crossed', crouch: 'Crouch', stride: 'Stride', reach: 'Reach', twist: 'Twist' };

type RawTurn = [string, 'X' | 'Y' | 'Z', number, ...string[]];
interface RawPose { turns: RawTurn[]; rest?: string[]; drop?: number }
const DATA = POSE_DATA as unknown as Record<TestPose, RawPose>;
const AXIS = { X: new Vector3(1, 0, 0), Y: new Vector3(0, 1, 0), Z: new Vector3(0, 0, 1) };
/** '*Name' is both sides: the left as written, the right mirrored (Y and Z turns negated) */
const sides = (bone: string) => (bone.startsWith('*') ? [['L', 1], ['R', -1]].map(([s, k]) => [`${s}${bone.slice(1)}`, k as number] as const) : [[bone, 1] as const]);

const q = new Quaternion(), wq = new Quaternion(), ax = new Vector3();
function turn(bones: Map<string, Bone>, restWorld: Map<string, Quaternion>, turns: RawTurn[], spread: number) {
  for (const [bone, axis, deg0, opt] of turns) {
    for (const [name, k] of sides(bone)) {
      const b = bones.get(name), rw = restWorld.get(name);
      if (!b || !rw) continue;
      const deg = (deg0 + (opt === 'spread' ? spread : 0)) * (axis === 'X' ? 1 : k);
      ax.copy(AXIS[axis]).applyQuaternion(wq.copy(rw).invert());   // that world axis in the bone's rest frame
      b.quaternion.multiply(q.setFromAxisAngle(ax, (deg * Math.PI) / 180));
    }
  }
}
/** Pose the rig. restWorld: each bone's world rotation in the rest (T) pose, by name. */
export function relaxedPose(bones: Map<string, Bone>, restWorld: Map<string, Quaternion>, spread = 0) {
  turn(bones, restWorld, DATA.relaxed.turns, spread);
}
/** The relaxed pose plus one of the test poses (its body drop goes on Waist) */
export function testPose(bones: Map<string, Bone>, restWorld: Map<string, Quaternion>, pose: TestPose, spread = 0) {
  if (pose === 'bind') return;
  const before = new Map([...bones].map(([n, b]) => [n, b.quaternion.clone()]));
  relaxedPose(bones, restWorld, spread);
  if (pose === 'relaxed') return;
  const P = DATA[pose];
  for (const r of P.rest ?? []) for (const [n] of sides(r)) { const b = bones.get(n), q0 = before.get(n); if (b && q0) b.quaternion.copy(q0); }
  turn(bones, restWorld, P.turns, 0);
  if (P.drop) bones.get('Waist')?.position.addScaledVector(AXIS.Y, -P.drop);
}
