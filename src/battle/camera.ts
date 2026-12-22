import { PerspectiveCamera, Plane, Ray, Vector3 } from 'three/webgpu';
import { Input } from '../game/input';
import { PX, sx, sy } from '../game/coords';
import type { MonView } from './mon';
import { groundY, hasTerrain } from './terrain';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* Low over-the-shoulder camera behind your Pokemon. Free aim: mouse / right stick turn it, and moves fire at whatever
   is under the crosshair (screen centre). Lock-on (Tab / middle mouse / R3): the camera swings to keep the foe framed
   and the aim snaps to them; small mouse movement nudges the aim off them within a cone. Shake and the "punch" zoom
   come from the sim's B.cam (decayed here, as the 2D camera did). */
export class TPSCamera {
  readonly cam: PerspectiveCamera;
  yaw = 0;          // direction the camera looks along: (sin yaw, 0, cos yaw)
  pitch = 0.3;
  locked = false;
  private lockOff = 0;
  private dist = 6;
  private pos = new Vector3();
  private look = new Vector3();
  private shakeV = new Vector3();
  readonly aimWorld = new Vector3();
  readonly aimDir = { x: 1, y: 0 }; // sim-space unit aim
  private ray = new Ray();
  private plane = new Plane(new Vector3(0, 1, 0), -0.9);
  private tmp = new Vector3();
  private baseFov = 62;
  zoom = 1; // wheel

  constructor(aspect: number) {
    this.cam = new PerspectiveCamera(this.baseFov, aspect, 0.1, 900);
  }

  /** Face the foe at the start of a fight. */
  reset(me: MonView, foe: MonView) {
    this.yaw = Math.atan2(foe.root.position.x - me.root.position.x, foe.root.position.z - me.root.position.z);
    this.pitch = 0.28; this.place(me, 1, 1); this.orbitInit = false;
  }

  toggleLock() { this.locked = !this.locked; this.lockOff = 0; }

  update(dt: number, me: MonView, foe: MonView, b: Battle, half: { x: number; z: number }, freeLook: boolean) {
    const L = Input.look;
    this.zoom = clamp(this.zoom + Input.wheel * 0.08, 0.7, 1.6);
    const foeAlive = !activeMon(foe.side).fainted && foe.side.ent.hidden <= 0;
    if (this.locked && !foeAlive) this.locked = false;
    if (freeLook) {
      if (this.locked) {
        // swing behind me toward the foe; the mouse only nudges the aim off them
        const want = Math.atan2(foe.root.position.x - me.root.position.x, foe.root.position.z - me.root.position.z);
        this.yaw += angDiff(want, this.yaw) * (1 - Math.exp(-dt * 6));
        this.lockOff = clamp((this.lockOff + L.dx + L.sx * dt) * Math.exp(-dt * 1.5), -0.55, 0.55);
        const d = Math.hypot(foe.root.position.x - me.root.position.x, foe.root.position.z - me.root.position.z);
        const wantPitch = clamp(0.42 - d * 0.012, 0.14, 0.42);
        this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-dt * 3));
      } else {
        this.yaw -= L.dx + L.sx * dt;
        this.pitch = clamp(this.pitch + L.dy + L.sy * dt, -0.45, 1.05); // low enough to aim a beam up at a flier
      }
    }
    this.place(me, dt, this.zoom);

    // shake + punch from the sim (decay as render.js updateCamera did)
    const c = b.cam;
    c.punch = Math.max(0, c.punch - dt * 0.8);
    c.shake = Math.max(0, c.shake - dt * 30);
    const sh = c.shake / PX * 0.35;
    this.shakeV.set((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    this.cam.position.copy(this.pos).add(this.shakeV);
    this.cam.lookAt(this.look);
    const fov = this.baseFov * (1 - c.punch * 0.22);
    if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }

    // aim: the crosshair ray onto a plane at body height; locked = at the foe (plus the nudge)
    this.cam.updateMatrixWorld();
    const mp = me.root.position;
    if (this.locked) {
      const a = Math.atan2(foe.root.position.x - mp.x, foe.root.position.z - mp.z) - this.lockOff;
      this.aimWorld.set(mp.x + Math.sin(a) * 10, 0.9, mp.z + Math.cos(a) * 10);
      if (Math.abs(this.lockOff) < 0.02) this.aimWorld.copy(foe.root.position).setY(0.9);
    } else {
      // free aim: the one 3D point under the crosshair (the foe's body, the ground / a ledge / a cliff face, or far off).
      // Direction and pitch both come from it, so lasers and shots land exactly where the crosshair is (sim-aim.mjs).
      this.crosshairPoint(foe, foeAlive, this.aimPoint);
      this.aimWorld.copy(this.aimPoint);
      // too close (looking at my own feet): aim along the view instead
      if (Math.hypot(this.aimWorld.x - mp.x, this.aimWorld.z - mp.z) < 1.2) { this.aimWorld.set(mp.x + Math.sin(this.yaw) * 10, mp.y + 0.9, mp.z + Math.cos(this.yaw) * 10); this.aimPoint.copy(this.aimWorld); }
    }
    const dx = this.aimWorld.x - mp.x, dz = this.aimWorld.z - mp.z, l = Math.hypot(dx, dz) || 1;
    this.aimDir.x = dx / l; this.aimDir.y = dz / l;
    this.aimPitch = this.locked ? undefined : this.crosshairPitch(me, foe, foeAlive);
    this.hasAimPoint = !this.locked;
    void half;
  }

  /** A cinematic shot blended over the gameplay camera (Mega Evolution, fx/mega.ts): w 0 = gameplay, 1 = the shot. */
  cine(w: number, pos: Vector3, look: Vector3) {
    if (w <= 0.001) return;
    this.cam.position.lerp(pos, w);
    this.cam.lookAt(this.tmp.copy(this.look).lerp(look, w));
    this.cam.updateMatrixWorld();
  }

  /** World point under the crosshair while aiming freely (valid when hasAimPoint). */
  readonly aimPoint = new Vector3();
  hasAimPoint = false;
  private crosshairPoint(foe: MonView, foeAlive: boolean, out: Vector3) {
    const o = this.cam.position, d = this.ray.direction.set(0, 0, -1).applyQuaternion(this.cam.quaternion);
    let t = -1;
    if (foeAlive) { // the foe as an upright cylinder
      const fp = foe.root.position, r = foe.radius, y0 = foe.centre.y - foe.height / 2, y1 = y0 + foe.height;
      const ox = o.x - fp.x, oz = o.z - fp.z, a = d.x * d.x + d.z * d.z, b2 = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b2 * b2 - a * c;
      if (a > 1e-6 && disc >= 0) { const th = (-b2 - Math.sqrt(disc)) / a, y = o.y + d.y * th; if (th > 0 && y >= y0 && y <= y1) t = th; }
    }
    if (t < 0) { const tg = rayGround(o, d, 120); if (tg >= 0) t = tg; }
    if (t < 0) t = 120;
    return out.copy(o).addScaledVector(d, t);
  }

  /** Free aim's pitch for lasers (battle.js laserPitch): from my mouth to what the crosshair is on - the foe's body, the
   *  floor, or far off along the view - so a beam can be aimed up at a flier or down into the ground. */
  aimPitch: number | undefined;
  private crosshairPitch(me: MonView, foe: MonView, foeAlive: boolean) {
    const o = this.cam.position, d = this.ray.direction.set(0, 0, -1).applyQuaternion(this.cam.quaternion);
    let t = -1;
    if (foeAlive) { // the foe as an upright cylinder
      const fp = foe.root.position, r = foe.radius, y0 = foe.centre.y - foe.height / 2, y1 = y0 + foe.height;
      const ox = o.x - fp.x, oz = o.z - fp.z, a = d.x * d.x + d.z * d.z, b2 = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b2 * b2 - a * c;
      if (a > 1e-6 && disc >= 0) { const th = (-b2 - Math.sqrt(disc)) / a, y = o.y + d.y * th; if (th > 0 && y >= y0 && y <= y1) t = th; }
    }
    if (t < 0) { const tg = rayGround(o, d, 120); if (tg >= 0) t = tg; } // the floor, a ledge, a cliff face
    if (t < 0) t = 120;
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t, mp = me.root.position;
    const mouth = Math.max(me.gy + 0.45, me.centre.y + me.height * 0.12);
    return Math.atan2(py - mouth, Math.max(0.5, Math.hypot(px - mp.x, pz - mp.z)));
  }

  /** Title-screen demo: a slow side-on orbit framing both fighters. */
  orbit(dt: number, a: MonView, b: MonView) {
    this.orbitT = (this.orbitT ?? 0) + dt;
    const pa = a.root.position, pb = b.root.position, mid = this.tmp.copy(pa).add(pb).multiplyScalar(0.5);
    const d = Math.hypot(pb.x - pa.x, pb.z - pa.z), r = Math.min(15, 4.5 + d * 0.75), g0 = (a.gy + b.gy) / 2, h = g0 + 1.4 + d * 0.12 + Math.max(a.height, b.height) * 0.3;
    // film from whichever side of the pair has the clearer view (rocks and trees between the lens and the fight)
    const at = (flip: number) => { const s = Math.atan2(pb.x - pa.x, pb.z - pa.z) + flip * Math.PI / 2 + Math.sin(this.orbitT! * 0.12) * 0.5; const x = mid.x + Math.sin(s) * r, z = mid.z + Math.cos(s) * r; return new Vector3(x, Math.max(h, groundY(x, z) + 0.8), z); };
    const blocked = (p: Vector3) => {
      let worst = 0;
      for (const k of B?.rocks ?? []) {
        if (k.hp !== undefined && k.hp <= 0) continue;
        const kx = (k.x - sx(0)) / PX, kz = (k.y - sy(0)) / PX, rr = k.r / PX + 0.6;
        const ax = p.x - mid.x, az = p.z - mid.z, l2 = ax * ax + az * az, t = Math.max(0, Math.min(1, ((kx - mid.x) * ax + (kz - mid.z) * az) / l2));
        const dd = Math.hypot(mid.x + ax * t - kx, mid.z + az * t - kz);
        if (dd < rr) worst = Math.max(worst, rr - dd + (t > 0.85 ? 2 : 0));
      }
      return worst;
    };
    const cur = at(this.orbitSide), other = at(-this.orbitSide);
    if (blocked(cur) > 0.3 && blocked(other) < blocked(cur) * 0.5) { this.orbitSide = -this.orbitSide; this.orbitInit = false; }
    const want = at(this.orbitSide);
    // stay over the arena: with the pair at opposite ends (the opening clash) the orbit backed out ~30 m, into the
    // plaza's buildings and the grove's trees, and the title opened on a wall. At most 15 m out and within 2 m of the
    // floor's edge, the lens widens instead to hold both fighters.
    const ar = B?.arena as { w: number; h: number } | undefined;
    if (ar) {
      const hx = ar.w / 2 / PX + 2, hz = ar.h / 2 / PX + 2;
      want.x = Math.max(-hx, Math.min(hx, want.x)); want.z = Math.max(-hz, Math.min(hz, want.z));
      want.y = Math.max(want.y, groundY(want.x, want.z) + 0.8);
    }
    const D = Math.max(1, Math.hypot(want.x - mid.x, want.z - mid.z)), half = Math.atan((d / 2 + 2.5) / D);
    const fovWant = Math.min(78, Math.max(this.baseFov, (2 * Math.atan(Math.tan(half) / Math.max(0.5, this.cam.aspect)) * 180) / Math.PI));
    const k = dt >= 1 || !this.orbitInit ? 1 : 1 - Math.exp(-dt * 2.5);
    this.orbitInit = true;
    this.pos.lerp(want, k); this.look.lerp(mid.setY(g0 + Math.max(a.height, b.height) * 0.45), k);
    this.cam.position.copy(this.pos); this.cam.lookAt(this.look);
    const fov = this.cam.fov + (fovWant - this.cam.fov) * k;
    if (Math.abs(fov - this.cam.fov) > 1e-3) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.yaw = Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z);
  }
  private orbitT?: number;
  private orbitInit = false;
  private orbitSide = 1;

  /** Camera-relative move (WASD / left stick) in sim space. */
  moveVec(mx: number, my: number) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); // forward on the floor
    const rx = -fz, rz = fx;                                  // screen right
    // W (my = -1) walks forward, D (mx = +1) walks right
    return { x: rx * mx - fx * my, y: rz * mx - fz * my };
  }

  /** sim-space aim point for core.js screenToWorld (battle.js aims from e.y - 12 * SS) */
  simAim() { return { x: sx(this.aimWorld.x), y: sy(this.aimWorld.z) - 24 }; }

  private place(me: MonView, dt: number, zoom: number) {
    const H = Math.max(0.8, me.height);
    const want = (3.1 + H * 1.25) * zoom;
    this.dist += (want - this.dist) * (1 - Math.exp(-dt * 4));
    const f = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new Vector3(-f.z, 0, f.x);
    const tgt = this.tmp.copy(me.root.position).setY(me.root.position.y + H * 0.78 + 0.35);
    const shoulder = 0.45 + H * 0.22;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const desired = tgt.clone().addScaledVector(f, -this.dist * cp).addScaledVector(right, shoulder).setY(tgt.y + this.dist * sp);
    keepClear(tgt, desired);
    const k = dt >= 1 ? 1 : 1 - Math.exp(-dt * 14);
    this.pos.lerp(desired, k);
    // look a little ahead of the mon along the view, shifted by the same shoulder offset so the crosshair sits beside it
    const ahead = tgt.clone().addScaledVector(f, 4).addScaledVector(right, shoulder);
    ahead.y = tgt.y - Math.sin(this.pitch) * 2.2 + 0.4;
    this.look.lerp(ahead, dt >= 1 ? 1 : 1 - Math.exp(-dt * 18));
  }
}

/** Distance along a ray (origin o, unit direction d) to the ground of the running battle's terrain, or -1 within max. Flat
 *  arenas: the floor plane. Marches 0.4 m steps, then halves in on the crossing. */
function rayGround(o: Vector3, d: Vector3, max: number) {
  if (!hasTerrain()) { if (d.y > -1e-3) return -1; const t = -o.y / d.y; return t < max ? t : -1; }
  const above = (t: number) => o.y + d.y * t - groundY(o.x + d.x * t, o.z + d.z * t);
  let a = 0;
  for (let t = 0.4; t <= max; t += 0.4) {
    if (above(t) < 0) { let b = t; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (above(m) < 0) b = m; else a = m; } return b; }
    a = t;
  }
  return -1;
}

/** Keep the camera out of the terrain: walk the boom out from the target and stop short of the first ground above it (a
 *  cliff behind the mon pulls the camera in), then stay at least 0.35 m over the ground under the lens. */
function keepClear(tgt: Vector3, want: Vector3) {
  if (hasTerrain()) {
    const n = 16, dx = want.x - tgt.x, dy = want.y - tgt.y, dz = want.z - tgt.z;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      if (groundY(tgt.x + dx * k, tgt.z + dz * k) + 0.3 > tgt.y + dy * k) { const kk = Math.max(0.22, (i - 1.5) / n); want.set(tgt.x + dx * kk, tgt.y + dy * kk, tgt.z + dz * kk); break; }
    }
  }
  want.y = Math.max(groundY(want.x, want.z) + 0.35, want.y);
}
