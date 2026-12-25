import { Vector3 } from 'three/webgpu';
import { keepClear, rocksBlock } from './camera';
import { groundY } from './terrain';
import type { MonView } from './mon';

/* The Director (docs/improve/wow-features.md F0, PLAN G2 item 1): the one owner of the camera while a cinematic has it. The
   cinematics (fx/intro.ts, fx/ko.ts) are driven by synced sim clocks (B.countdown, B.ko.t), so both screens of an online match
   frame the same beat: each frame they hand the Director their shot (an id and a pose) and how much of the screen it has (w).
   The Director blends a new shot in from the last one (cut, ease or whip), keeps every shot out of rocks and terrain, eases the
   letterbox and the HUD-hide weight, and Battle3D puts the result on the camera (camera.cine) after the gameplay pose and before
   the hit shake. Precedence: the Mega shot > the Director > gameplay. Nothing here ever moves the aim: cinematics only run while
   the sim is held (the countdown, the KO hold, B.over). */

export interface Pose { pos: Vector3; look: Vector3; fov: number; roll: number }
export type Blend = 'cut' | 'ease' | 'whip';
export const mkPose = (): Pose => ({ pos: new Vector3(), look: new Vector3(), fov: 55, roll: 0 });
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const outQuint = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 5;

export interface ShotOpts {
  /** how this shot comes in when it differs from the last one: cut, ease (dur s, smoothstep), whip (dur s, a fast ease-out with
   *  a roll flick) */
  blend?: Blend; dur?: number;
  /** the letterbox wanted (0..1) and whether the HUD goes */
  bars?: number; hideHud?: boolean;
  /** offline only: a press skips (battle3d.ts reads skippable) */
  skippable?: boolean;
  /** a subject past the look point the lens must keep in view (the foe's trainer behind their Pokemon): the near-lens dissolve
   *  (world/lens.ts) clears props and tall grass on the line to it, not only to the look point */
  see?: Vector3;
}

export class Director {
  /** the cinematic on now ('' none), whether a press may skip it, whether the HUD goes */
  name = '';
  skippable = false;
  hideHud = false;
  /** blend over the gameplay camera, 0..1 */
  w = 0;
  /** the pose this frame (after the blend between shots, the occlusion test and keepClear) */
  readonly pose = mkPose();
  /** the letterbox (0..1, 0.2 s each way) and the HUD-hide weight (0..1, 0.25 s), eased */
  barsK = 0;
  hideK = 0;
  /** a skip was asked (battle3d.ts sets it from a press; the cinematic reads and clears it) */
  skipAsked = false;
  /** this frame's ShotOpts.see, when the shot named one (seeOn) */
  readonly see = new Vector3();
  seeOn = false;
  get busy() { return this.w > 0.001; }

  private asked = false;
  private id = '';
  private from = mkPose();
  private bt = 1;
  private bdur = 0.0001;
  private kind: Blend = 'cut';
  private wantBars = 0;
  private flick = 0;
  private tmp = new Vector3();

  /** A cinematic's shot for this frame: `id` names it (a new id blends in from where the camera was), `p` its pose, `w` how much
   *  of the screen it has. Call every frame it runs; a frame with none lets the camera go back to gameplay. */
  shot(name: string, id: string, p: Pose, w: number, o: ShotOpts = {}) {
    this.asked = true;
    this.name = name; this.skippable = !!o.skippable; this.hideHud = !!o.hideHud; this.wantBars = o.bars ?? 0;
    this.seeOn = !!o.see; if (o.see) this.see.copy(o.see);
    if (id !== this.id) {
      // the new shot starts from the pose on screen (the last output, or the gameplay camera's when none was up)
      const was = this.id !== '' && this.w > 0.001;
      this.id = id; this.kind = was ? o.blend ?? 'ease' : 'cut';
      this.bt = 0; this.bdur = Math.max(1e-4, o.dur ?? (this.kind === 'whip' ? 0.22 : 0.35));
      if (this.kind === 'whip') this.flick = (Math.random() < 0.5 ? -1 : 1) * 0.1;
      this.from.pos.copy(this.pose.pos); this.from.look.copy(this.pose.look); this.from.fov = this.pose.fov; this.from.roll = this.pose.roll;
    }
    this.w = clamp(w, 0, 1);
    const k = this.kind === 'cut' ? 1 : this.kind === 'whip' ? outQuint(this.bt / this.bdur) : smooth(this.bt / this.bdur), P = this.pose;
    P.pos.copy(this.from.pos).lerp(p.pos, k);
    P.look.copy(this.from.look).lerp(p.look, k);
    P.fov = this.from.fov + (p.fov - this.from.fov) * k;
    P.roll = this.from.roll + (p.roll - this.from.roll) * k + (this.kind === 'whip' ? this.flick * Math.sin(Math.PI * k) : 0);
  }

  /** after the cinematics have asked for their shots this frame (dt: wall seconds) */
  update(dt: number) {
    if (!this.asked) { this.w = 0; this.id = ''; this.name = ''; this.skippable = false; this.hideHud = false; this.wantBars = 0; this.seeOn = false; }
    this.asked = false;
    this.bt += dt;
    const bars = this.w > 0.001 ? this.wantBars : 0;
    this.barsK += clamp(bars - this.barsK, -dt / 0.2, dt / 0.2);
    this.hideK += clamp((this.hideHud && this.w > 0.001 ? 1 : 0) - this.hideK, -dt / 0.25, dt / 0.25);
  }

  /** drop whatever is up at once (a new battle) */
  stop() { this.w = 0; this.id = ''; this.name = ''; this.barsK = 0; this.hideK = 0; this.skipAsked = false; this.asked = false; this.seeOn = false; }

  /** the box the lens stays in (|x|, |z|: the court and the chase camera's pad, Battle3D sets it per arena) */
  readonly bounds = { x: 1e9, z: 1e9 };

  /** Keep a shot of `subject` from `pos` clear (in place): pulled in along the line to stay over the court (`court`: past its
   *  edge are trees, walls and water), and when a rock of the sim's cover stands in it, then out of the terrain (camera.ts
   *  keepClear) and at least 0.6 m over the ground. */
  clear(subject: Vector3, pos: Vector3, court = true, min = 0) {
    const bx = this.bounds.x, bz = this.bounds.z, dx = pos.x - subject.x, dz = pos.z - subject.z, flat = Math.hypot(dx, dz) || 1;
    // never nearer the subject than `min` (m, along the floor): a body is not filmed from inside it
    const kMin = clamp(min / flat, 0.25, 1);
    if (court && (Math.abs(pos.x) > bx || Math.abs(pos.z) > bz)) {
      let k = 1;
      if (Math.abs(pos.x) > bx && Math.abs(dx) > 1e-4) k = Math.min(k, (Math.sign(dx) * bx - subject.x) / dx);
      if (Math.abs(pos.z) > bz && Math.abs(dz) > 1e-4) k = Math.min(k, (Math.sign(dz) * bz - subject.z) / dz);
      k = clamp(k, kMin, 1);
      pos.set(subject.x + dx * k, pos.y + (1 - k) * 1.2, subject.z + dz * k);
    }
    if (rocksBlock(subject, pos) > 0.3) {
      const t = this.tmp.copy(pos);
      let lo = kMin, hi = 1;
      for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; t.copy(subject).lerp(pos, m); if (rocksBlock(subject, t) > 0.3) hi = m; else lo = m; }
      t.copy(pos); pos.copy(subject).lerp(t, lo);
    }
    keepClear(subject, pos);
    // the floor holds whatever pulled the lens in (the court's edge, a rock, a cliff): back out to `min` on the same bearing, and
    // up over the ground there, rather than into the body
    const fx = pos.x - subject.x, fz = pos.z - subject.z, f = Math.hypot(fx, fz);
    if (min > 0 && f < min) {
      const ux = f > 1e-3 ? fx / f : dx / flat, uz = f > 1e-3 ? fz / f : dz / flat;
      pos.x = subject.x + ux * min; pos.z = subject.z + uz * min;
    }
    pos.y = Math.max(pos.y, groundY(pos.x, pos.z) + 0.6);
    return pos;
  }
}

/** The vertical FOV (degrees) that holds body m from a lens at `pos`: its height H and its longest reach, both from its near
 *  side (what of it reaches toward the lens, off its root), with a margin. A long body (Wailord, Eternatus) seen end-on, or one
 *  a rock pulled the lens in to, outgrew the fixed FOVs of the intro and KO shots. */
export function fitFov(m: MonView, pos: Vector3, H: number) {
  const S = m.root.position, V = m.vis, dx = pos.x - S.x, dz = pos.z - S.z, d = Math.max(0.5, Math.hypot(dx, dz));
  const y = m.root.rotation.y, f = (Math.sin(y) * dx + Math.cos(y) * dz) / d, s = Math.sqrt(Math.max(0, 1 - f * f));
  const near = (f > 0 ? f * V.fwd : -f * V.back) + s * V.side, de = Math.max(1, d - near * 0.8);
  const asp = Math.max(1, innerWidth / Math.max(1, innerHeight));
  return (2 * Math.max(Math.atan((H * 0.7) / de), Math.atan(Math.max(V.fwd, V.back, V.side) / de / asp)) * 180) / Math.PI;
}

// ---------------------------------------------------------------- the shot library (each writes `out` and returns it)

/** High over the arena's centre `c`, R out at azimuth a (radians, the direction from the centre), h up, looking at the centre. */
export function aerial(out: Pose, c: Vector3, R: number, h: number, a: number, fov = 55) {
  out.pos.set(c.x + Math.sin(a) * R, c.y + h, c.z + Math.cos(a) * R);
  out.look.copy(c); out.fov = fov; out.roll = 0;
  return out;
}
/** Round a point p at distance r and height h over it, from azimuth az (radians). */
export function orbitPoint(out: Pose, p: Vector3, r: number, h: number, az: number, fov = 48) {
  out.pos.set(p.x + Math.sin(az) * r, p.y + h, p.z + Math.cos(az) * r);
  out.look.copy(p); out.fov = fov; out.roll = 0;
  return out;
}
/** Low and in front of a body (centre c, height H, facing yaw): the hero angle, looking up a little at its chest. */
export function heroLow(out: Pose, c: Vector3, H: number, yaw: number, side = 0.8, fov = 52) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), d = H * 1.3 + 2.8;
  out.pos.set(c.x + fx * d - fz * side, c.y + 0.2, c.z + fz * d + fx * side);
  out.look.set(c.x, c.y + H * 0.18, c.z); out.fov = fov; out.roll = 0;
  return out;
}
/** Over a trainer's shoulder (feet at t, facing fx, fz) toward a target point. */
export function overShoulder(out: Pose, t: Vector3, fx: number, fz: number, target: Vector3, back = 1.6, right = 0.9, up = 2.4, fov = 50) {
  out.pos.set(t.x - fx * back - fz * right, t.y + up, t.z - fz * back + fx * right);
  out.look.copy(target); out.fov = fov; out.roll = 0;
  return out;
}
/** Two points framed together from the side (the pair's midpoint, d out, h up), az along the pair's line + 90 degrees. */
export function twoShot(out: Pose, a: Vector3, b: Vector3, d: number, h: number, flip = 1, fov = 50) {
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2, az = Math.atan2(b.x - a.x, b.z - a.z) + flip * Math.PI / 2;
  out.pos.set(mx + Math.sin(az) * d, my + h, mz + Math.cos(az) * d);
  out.look.set(mx, my, mz); out.fov = fov; out.roll = 0;
  return out;
}
/** Back away from p along (dx, dz) by k (0..1 of dist) and up: the closing pull-back. */
export function pullBack(out: Pose, p: Vector3, dx: number, dz: number, dist: number, h: number, k: number, fov = 52) {
  const l = Math.hypot(dx, dz) || 1, d = dist * (1 + 0.35 * k);
  out.pos.set(p.x + (dx / l) * d, p.y + h + 0.6 * k, p.z + (dz / l) * d);
  out.look.copy(p); out.fov = fov; out.roll = 0;
  return out;
}
