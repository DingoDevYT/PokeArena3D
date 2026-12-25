import { Group, Quaternion, Vector3, type Bone, type Object3D } from 'three/webgpu';
import { AvatarTrainer } from '../battle/trainer';
import { characterLook } from '../avatar/presets';
import type { Look } from '../avatar/types';
import { spawnModel, disposeModel, type Model } from '../engine/models';
import { prepFade, setFade } from '../engine/toon';
import * as M from './map';

/* The people and Pokemon of the slice: the walker (the player's own trainer from the creator, STORE avatar3d), the townsfolk
   (the creator's generic presets, never a named character's face: docs/adventure/04 §3.2 rule 1), the partners in the pen and the
   lead walking at heel. People stand 2.2 m, as in a fight (the Let's Go teen rig x 1.15 x TRAINER_SCALE 1.4), so a Pokemon next
   to its trainer has the battle's proportions. The avatar has no walk clip yet (its clip set is the trainers' eight: idle, throw,
   command...): Gait lays a procedural walk and run over its idle, swinging the thighs, knees, arms and spine in phase with the
   distance covered (06 C10's AvatarAnimator, in miniature). */

export const PERSON_SCALE = 1.4;

const AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0);
const _q = new Quaternion(), _pq = new Quaternion(), _rq = new Quaternion(), _ax = new Vector3();
/** turn bone b by ang about an axis given in the avatar's own frame (x its left, y up, z forward) */
function turn(b: Bone | undefined, axis: Vector3, ang: number, rootQ: Quaternion) {
  const p = b?.parent;
  if (!b || !p || !ang) return;
  p.getWorldQuaternion(_pq);
  _ax.copy(axis).applyQuaternion(rootQ).applyQuaternion(_pq.invert());
  b.quaternion.premultiply(_q.setFromAxisAngle(_ax, ang));
}

/** a procedural gait over an AvatarBody's idle clip */
export class Gait {
  phase = 0;
  k = 0;
  private saved = new Map<Bone, Quaternion>();
  private bones: Map<string, Bone>;
  constructor(private t: AvatarTrainer) { this.bones = t.av.bones; }
  /** before the clip runs: the bones the last frame turned are put back, so an unkeyed bone never drifts */
  restore() { for (const [b, q] of this.saved) b.quaternion.copy(q); }
  /** after the clip: speed in m/s; returns the body's bob (m) */
  apply(dt: number, speed: number) {
    const want = Math.min(1.35, speed / 4.5);
    this.k += (want - this.k) * Math.min(1, dt * 10);
    const k = this.k, B = this.bones, root = this.t.av.root;
    const cycle = 1.15 + 0.3 * Math.max(speed, 1);
    this.phase = (this.phase + (speed * dt) / cycle * Math.PI * 2) % (Math.PI * 2);
    if (k < 0.01) { this.saved.clear(); return 0; }
    const names = ['Spine1', 'Spine2', 'LThigh', 'RThigh', 'LLeg', 'RLeg', 'LArm', 'RArm', 'LForeArm', 'RForeArm', 'LFoot', 'RFoot'];
    for (const n of names) { const b = B.get(n); if (b) { const q = this.saved.get(b); if (q) q.copy(b.quaternion); else this.saved.set(b, b.quaternion.clone()); } }
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(_rq);
    const s = Math.sin(this.phase), c = Math.cos(this.phase), run = Math.min(1, Math.max(0, (speed - 2) / 2.5));
    const leg = (0.32 + 0.28 * run) * Math.min(1, k * 1.4), arm = (0.22 + 0.3 * run) * Math.min(1, k * 1.4);
    turn(B.get('Spine1'), AX, (0.05 + 0.13 * run) * Math.min(1, k), _rq);
    turn(B.get('Spine2'), AY, s * 0.1 * k, _rq);
    turn(B.get('LThigh'), AX, -s * leg, _rq);
    turn(B.get('RThigh'), AX, s * leg, _rq);
    turn(B.get('LLeg'), AX, (0.12 + Math.max(0, c) * (0.55 + 0.7 * run)) * Math.min(1, k * 1.4), _rq);
    turn(B.get('RLeg'), AX, (0.12 + Math.max(0, -c) * (0.55 + 0.7 * run)) * Math.min(1, k * 1.4), _rq);
    turn(B.get('LFoot'), AX, -Math.max(0, c) * 0.25 * k, _rq);
    turn(B.get('RFoot'), AX, -Math.max(0, -c) * 0.25 * k, _rq);
    turn(B.get('LArm'), AX, s * arm, _rq);
    turn(B.get('RArm'), AX, -s * arm, _rq);
    turn(B.get('LForeArm'), AX, -(0.25 + 0.55 * run) * Math.min(1, k * 1.4), _rq);
    turn(B.get('RForeArm'), AX, -(0.25 + 0.55 * run) * Math.min(1, k * 1.4), _rq);
    root.updateMatrixWorld(true);
    return (Math.abs(c) - 0.6) * 0.07 * Math.min(1, k);
  }
}

/** A person in the world: the creator's avatar in a look, placed and facing, with an optional gait. */
export class Person {
  readonly root = new Group();
  body?: AvatarTrainer;
  gait?: Gait;
  x = 0; z = 0; y = 0; yaw = 0; wantYaw: number | null = null;
  speed = 0;
  /** the walker's own feet height (a hop, a fall, a raised floor), or null: on the ground */
  yAir: number | null = null;
  rest = 'idle';
  /** not in the world now (story.ts's flags put them elsewhere, or nowhere) */
  hidden = false;
  /** a script's fade (0..1), on top of the lens fade */
  fadeK = 1;
  /** which ground they stand on (index.ts draws and moves only the walker's zone) */
  zone: M.Zone = 'over';
  private ready: Promise<this>;
  constructor(look: Look | Promise<Look> | undefined, parent: Object3D, readonly name = 'person') {
    parent.add(this.root);
    this.ready = Promise.resolve(look).then((l) => AvatarTrainer.spawn(l)).then((b) => {
      this.body = b; b.root.scale.setScalar(PERSON_SCALE);
      this.root.add(b.root);
      this.gait = new Gait(b);
      b.play(this.rest, false, 0);
      return this;
    });
    this.ready.catch((e) => console.warn('[adventure] person', name, e));
  }
  load() { return this.ready; }
  at(x: number, z: number, yaw = this.yaw) { this.x = x; this.z = z; this.yaw = yaw; return this; }
  get height() { return (this.body?.height ?? 1.58) * PERSON_SCALE; }
  /** world point over the head (emotes, name tags) */
  head(out = new Vector3()) { return out.set(this.x, this.y + this.height + 0.25, this.z); }
  play(clip: string, once = false) { this.body?.play(clip, once, 0.2); }
  /** in a conversation: the avatar's 'talk' idle while it lasts (where the clip set has one), back to its rest after */
  talking = false;
  talk(on: boolean) {
    const b = this.body; if (!b || on === this.talking) return;
    if (on && !b.av.hasClip('talk')) return;
    this.talking = on;
    if (on) { if (b.current === b.rest || b.current === 'idle' || b.current === 'idle_fold') b.play('talk', false, 0.3); }
    else if (b.current === 'talk') b.play(this.rest, false, 0.35);
  }
  update(dt: number) {
    if (this.wantYaw !== null) {
      let d = this.wantYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 10);
      if (Math.abs(d) < 0.01) this.yaw = this.wantYaw;
    }
    // (the walker's feet come from index.ts's hop and fall, yAir; everyone else stands on the ground)
    this.y = this.yAir ?? settle(this.y, M.standY(this.x, this.z), dt);
    const b = this.body;
    if (!b) return;
    // the avatar's own walk, run and sprint clips by ground speed (clips.glb); an older clip set has none: the procedural Gait then
    const real = b.setLocomotion(this.speed);
    if (!real) this.gait?.restore();
    b.update(dt);
    const bob = real ? 0 : this.gait ? this.gait.apply(dt, this.speed) : 0;
    this.root.position.set(this.x, this.y + Math.max(0, bob), this.z);
    this.root.rotation.y = this.yaw;
  }
  /** turn to face a point */
  face(x: number, z: number) { this.wantYaw = Math.atan2(x - this.x, z - this.z); }
  fade(v: number) { if (this.body) { setFade(this.body.fx, v); this.body.root.visible = v > 0.02; } }
  dispose() { this.body?.dispose(); this.root.removeFromParent(); }
}

/** feet on the ground: a step up or down (the grotto stair's treads, a kerb) eases over a few frames; a big change (a warp) snaps */
function settle(y: number, want: number, dt: number) { return Math.abs(want - y) > 1.2 || dt <= 0 ? want : y + (want - y) * Math.min(1, dt * 14); }

/** a townsperson: one of the creator's generic presets, with its colours changed */
export function presetLook(id: string, dye: Record<string, string | null> = {}): Promise<Look> {
  return characterLook(id).then((l) => ({ ...l, ...dye }) as Look);
}

/** A Pokemon in the world: idle, walking or running by its speed, blinking */
export class Mon {
  readonly root = new Group();
  model?: Model;
  x = 0; z = 0; y = 0; yaw = 0; speed = 0;
  /** a clip held whatever the speed (Slowbro's sleep), when the body has it */
  pose = '';
  /** not in the world now */
  hidden = false;
  zone: M.Zone = 'over';
  private clip = '';
  private ready: Promise<this>;
  constructor(readonly id: string, parent: Object3D) {
    parent.add(this.root);
    this.ready = spawnModel(id).then((m) => {
      this.model = m; this.root.add(m.root);
      try { m.eyes.bind(m.anim); } catch { /* atlas faces only */ }
      return this;
    });
    this.ready.catch((e) => console.warn('[adventure] mon', id, e));
  }
  load() { return this.ready; }
  at(x: number, z: number, yaw = this.yaw) { this.x = x; this.z = z; this.yaw = yaw; return this; }
  get height() { return this.model?.height ?? 1; }
  head(out = new Vector3()) { return out.set(this.x, this.y + this.height + 0.3, this.z); }
  update(dt: number) {
    const m = this.model;
    this.y = settle(this.y, M.standY(this.x, this.z) + (m?.flying ? 0.4 : 0), dt);
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    if (!m) return;
    const A = m.anim, want = this.pose && A.actions.has(this.pose) ? this.pose : this.speed > 3.2 && A.actions.has('Run_Loop') ? 'Run_Loop' : this.speed > 0.25 && A.actions.has('Walk_Loop') ? 'Walk_Loop' : A.idleName ?? 'Idle';
    if (want !== this.clip) { this.clip = want; A.play(want, 0.2); }
    A.update(dt);
    try { m.eyes.update(dt); } catch { /* no face */ }
  }
  /** a one-shot (Roar when chosen) */
  roar() { const A = this.model?.anim; if (A?.actions.has('Roar')) { A.play('Roar', 0.1); this.clip = 'Roar'; } }
  /** see-through (the lens fade: a body at the camera, or between it and who it looks at); 0 hides it */
  fade(v: number) { const m = this.model; if (!m) return; setFade(m.fx, v); m.root.visible = v > 0.02; }
  /** its blended twins built now (a load screen), so its first fade doesn't stall */
  prepFade() { if (this.model) prepFade(this.model.fx); }
  dispose() { if (this.model) disposeModel(this.model); this.root.removeFromParent(); }
}

/** The lead at heel: trails the walker by `gap`, catches up at its speed, turns as it goes. */
export class Follower {
  mon: Mon | null = null;
  /** a talk shot is on: the lead stands here (beside the walker, out of the lens's way) and looks at `look`, instead of trailing */
  park: { x: number; z: number; look: M.XZ } | null = null;
  private trail: M.XZ[] = [];
  constructor(private parent: Object3D) {}
  set(id: string | null, x: number, z: number) {
    if (this.mon?.id === id) return;
    this.mon?.dispose(); this.mon = null;
    if (id) { this.mon = new Mon(id, this.parent).at(x, z); this.trail = []; }
  }
  /** the walker went through a door: the lead comes out of it just behind */
  warp(x: number, z: number, zone: M.Zone) { if (!this.mon) return; this.mon.at(x, z); this.mon.zone = zone; this.mon.y = M.standY(x, z); this.trail = []; }
  /** take a body already in the world (the partner leaves the pen at heel) */
  adopt(m: Mon) { if (this.mon && this.mon !== m) this.mon.dispose(); this.mon = m; this.trail = []; }
  update(dt: number, lx: number, lz: number, solids: M.Circle[]) {
    const m = this.mon;
    if (!m) return;
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(lx - last.x, lz - last.z) > 0.35) this.trail.push({ x: lx, z: lz });
    if (this.trail.length > 40) this.trail.shift();
    const gap = 1.6 + (m.model?.radius ?? 0.4);
    // the point on the walker's trail `gap` metres back
    let tx = m.x, tz = m.z, d = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      const a = this.trail[i], b = this.trail[i - 1], s = Math.hypot(a.x - b.x, a.z - b.z);
      if (d + s >= gap) { const k = (gap - d) / s; tx = a.x + (b.x - a.x) * k; tz = a.z + (b.z - a.z) * k; d = gap; break; }
      d += s; tx = b.x; tz = b.z;
    }
    const P = this.park;
    if (P) { tx = P.x; tz = P.z; }
    const far = Math.hypot(lx - m.x, lz - m.z);
    // left behind (a warp, a blackout): it comes along, set down clear of anything solid (the trail may run over a raised floor)
    if (far > 14) { const q = M.moveWalker({ x: tx, z: tz }, 0, 0, 0.35, solids); m.at(q.x, q.z); this.trail = [{ x: lx, z: lz }]; }
    const dx = tx - m.x, dz = tz - m.z, dist = Math.hypot(dx, dz);
    const sp = dist < 0.15 ? 0 : P ? Math.min(4.5, dist * 3 + 1) : Math.min(8, dist * 4 + (far > gap + 1 ? 2 : 0));
    const p = { x: m.x, z: m.z };
    if (dist > 0.01) M.moveWalker(p, (dx / dist) * Math.min(dist, sp * dt), (dz / dist) * Math.min(dist, sp * dt), 0.35, solids);
    const moved = Math.hypot(p.x - m.x, p.z - m.z);
    m.speed += ((dt > 0 ? moved / dt : 0) - m.speed) * Math.min(1, dt * 8);
    m.x = p.x; m.z = p.z;
    if (moved > 0.002) { let dy = Math.atan2(p.x - (p.x - dx), p.z - (p.z - dz)) - m.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); m.yaw += dy * Math.min(1, dt * 8); }
    else { const fx = P ? P.look.x : lx, fz = P ? P.look.z : lz; let dy = Math.atan2(fx - m.x, fz - m.z) - m.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); m.yaw += dy * Math.min(1, dt * 3); }
    m.update(dt);
  }
}
