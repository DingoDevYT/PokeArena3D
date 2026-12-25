import { PerspectiveCamera, Plane, Quaternion, Ray, Vector3 } from 'three/webgpu';
import { Input, optNum, setOpt } from '../game/input';
import { PX, sx, sy } from '../game/coords';
import type { MonView } from './mon';
import type { Juice } from './juice';
import { groundY, hasTerrain } from './terrain';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth01 = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** how far a fully shortened boom tilts the view down (rad, 20 deg; scaled by how much of the boom was cut) */
const TILT = 0.35;
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* Low over-the-shoulder camera behind your Pokemon. Free aim: mouse / right stick turn it, and moves fire at whatever
   is under the crosshair (screen centre). Lock-on (Tab / middle mouse / R3): the camera swings to keep the foe framed
   and the aim snaps to them; small mouse movement nudges the aim off them within a cone. update() places it and takes the
   aim from that pose; the hit feel (juice.ts: the rotational shake, the kicks, the FOV punch) goes on top afterwards, in
   shake(), so it never moves where shots go. The sim's B.cam shake and punch are decayed here (as the 2D camera did) and
   read by the juice director as floors. Options (input.ts opts()): fov, camZoom (the wheel and the D-pad save it). */
export class TPSCamera {
  readonly cam: PerspectiveCamera;
  yaw = 0;          // direction the camera looks along: (sin yaw, 0, cos yaw)
  pitch = 0.3;
  locked = false;
  private lockOff = 0;
  private dist = 6;
  private pos = new Vector3();
  private look = new Vector3();
  readonly aimWorld = new Vector3();
  readonly aimDir = { x: 1, y: 0 }; // sim-space unit aim
  private ray = new Ray();
  private plane = new Plane(new Vector3(0, 1, 0), -0.9);
  private tmp = new Vector3();
  /** OPTS.fov (50-80, 62): the gameplay FOV and the title orbit's narrowest */
  private get baseFov() { return optNum('fov', 62, 50, 80); }
  /** the FOV update() / orbit() chose this frame, before the juice's punch (shake() multiplies it by Juice.fovMul) */
  private fov0 = 62;
  private fovMul = 1;
  /** the boom length factor, 0.7 (near) .. 1.6 (far): OPTS.camZoom, the mouse wheel, the pad's D-pad */
  zoom = 1;
  /** D-pad zoom held this frame (Battle3D sets it from Input.padZoom while the fight is live): -1 in, +1 out */
  zoomHeld = 0;
  /** mouse wheel notches this frame (Battle3D sets it from Input.wheel while the fight is live, so a wheel over the pause menu
   *  or the results never zooms the camera behind it): + out, - in */
  zoomWheel = 0;
  private zoomSeen: number | undefined;
  private zoomSaveT = 0;

  constructor(aspect: number) {
    this.cam = new PerspectiveCamera(62, aspect, 0.1, 900);
    this.fov0 = this.baseFov; this.cam.fov = this.fov0; this.cam.updateProjectionMatrix();
  }

  /** OPTS.camZoom, when it is new (the first fight, a Settings change) */
  private syncZoom() { const o = optNum('camZoom', 1, 0.7, 1.6); if (o !== this.zoomSeen) { this.zoom = o; this.zoomSeen = o; } }
  /** The zoom: OPTS.camZoom when it changes, else the wheel and the D-pad, saved 0.6 s after the last change. */
  private zoomStep(dt: number) {
    this.syncZoom();
    const z = clamp(this.zoom + this.zoomWheel * 0.08 + this.zoomHeld * dt * 0.9, 0.7, 1.6);
    if (z !== this.zoom) { this.zoom = z; this.zoomSaveT = 0.6; }
    else if (this.zoomSaveT > 0 && (this.zoomSaveT -= dt) <= 0) { const v = Math.round(this.zoom * 100) / 100; this.zoomSeen = v; setOpt('camZoom', v); }
  }

  /** The framing A/B (visual-hud §5d.5, §9 Q4): the chase camera's shoulder at 0.8 + 0.3·H instead of 0.45 + 0.22·H, so your
   *  Pokemon sits at about 35% of the width and the centre line to the foe stays clear. STORE 'camShoulder' (true = wide),
   *  default off until the user picks; read at the start of each fight. The aim is unaffected: it casts from the camera. */
  wideShoulder = false;

  /** Face the foe at the start of a fight. */
  reset(me: MonView, foe: MonView) {
    this.yaw = Math.atan2(foe.root.position.x - me.root.position.x, foe.root.position.z - me.root.position.z);
    this.wideShoulder = STORE.get<unknown>('camShoulder', false) === true;
    this.syncZoom();
    this.pitch = 0.28; this.place(me, 1, this.zoom); this.orbitInit = false; this.aerOn = false;
  }

  toggleLock() { this.locked = !this.locked; this.lockOff = 0; }

  /** half: the court's half-size; pad: how far past its edge the lens may go (the arena's lensPad, visual-hud §5d.2);
   *  padIn: how far while the boom runs along that edge rather than out through it (the arena's lensPadIn: a wall there). */
  update(dt: number, me: MonView, foe: MonView, b: Battle, half: { x: number; z: number }, freeLook: boolean, pad = { x: 1.2, z: 1.2 }, padIn = pad) {
    const L = Input.look;
    this.cineW = 0; this.aerOn = false;
    this.zoomStep(dt);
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
    const B0 = this.box;
    B0.x = half.x + pad.x; B0.z = half.z + pad.z; B0.xIn = half.x + padIn.x; B0.zIn = half.z + padIn.z;
    this.place(me, dt, this.zoom, B0);

    // the sim's shake and punch run down here (as render.js updateCamera did); the juice director reads them as floors
    const c = b.cam;
    c.punch = Math.max(0, c.punch - dt * 0.8);
    c.shake = Math.max(0, c.shake - dt * 30);
    // the aimed pose, unshaken: the aim below comes from it, the hit feel goes on top in shake()
    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.look);
    this.fov0 = this.baseFov;
    this.setFov(this.fov0 * this.fovMul);

    // aim: the crosshair ray onto a plane at body height; locked = at the foe (plus the nudge)
    this.cam.updateMatrixWorld();
    const mp = me.root.position;
    if (this.locked) {
      this.onFoe = false;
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
  }

  /** A cinematic shot blended over the gameplay camera (Mega Evolution, fx/mega.ts; G2's director): w 0 = gameplay, 1 = the
   *  shot. fov (degrees) blends from the gameplay FOV the same way (shake() keeps it, with its punch on top); roll (radians)
   *  turns the view about its axis. update() / orbit() drop the blend each frame, so a shot holds only while it is asked. */
  cine(w: number, pos: Vector3, look: Vector3, fov?: number, roll = 0) {
    if (w <= 0.001) return;
    this.cam.position.lerp(pos, w);
    this.cam.lookAt(this.tmp.copy(this.look).lerp(look, w));
    if (roll) this.cam.rotateZ(roll * w);
    this.cineW = fov === undefined ? 0 : Math.min(1, w); this.cineFov = fov ?? this.fov0;
    this.setFov((this.fov0 + (this.cineFov - this.fov0) * this.cineW) * this.fovMul);
    this.cam.updateMatrixWorld();
  }
  private cineW = 0;
  private cineFov = 62;

  /** Put a shot's subject at screen NDC (nx, ny) instead of the centre (docs/ui/visual-endcaps.md §4d.9): the results keep their
   *  columns left and right and leave the middle for the winner. Returns the look point to pass to cine(). fov: the shot's. */
  offsetLook(pos: Vector3, subject: Vector3, nx: number, ny: number, fov: number, out = new Vector3()) {
    const fwd = OL.a.copy(subject).sub(pos), d = fwd.length() || 1; fwd.divideScalar(d);
    const right = OL.b.crossVectors(fwd, OL.up).normalize(), up = OL.c.crossVectors(right, fwd), t = Math.tan((fov * Math.PI) / 360);
    return out.copy(subject).addScaledVector(right, -nx * t * this.cam.aspect * d).addScaledVector(up, -ny * t * d);
  }

  /* The hit feel on top of the pose update() / orbit() / cine() left (docs/improve/game-feel.md §4.6), last before the render:
     the juice director's view rotation (its trauma shake and kicks: yaw, then pitch, then roll about the view axis, so a
     roll-only shake keeps the crosshair on its target) and its FOV punch. Rotation only: a moving lens swims against
     whatever is near it. The aim was taken in update(), from the pose before this, so none of it moves a shot. A frame
     whose pose nothing re-aimed (no update() since the last shake, as on the first frame after a scene drew over the
     fight) has the last shake taken off first, so it never builds up. */
  private baseQ = new Quaternion();
  private shookQ = new Quaternion();
  private shook = false;
  shake(j: Juice) {
    const q = this.cam.quaternion, r = j.rot;
    if (this.shook && q.equals(this.shookQ)) q.copy(this.baseQ);
    this.baseQ.copy(q);
    if (r.yaw) this.cam.rotateY(r.yaw);
    if (r.pitch) this.cam.rotateX(r.pitch);
    if (r.roll) this.cam.rotateZ(r.roll);
    this.shookQ.copy(q); this.shook = true;
    this.fovMul = j.fovMul;
    this.setFov((this.fov0 + (this.cineFov - this.fov0) * this.cineW) * this.fovMul);
    this.cam.updateMatrixWorld();
  }

  private setFov(f: number) { if (Math.abs(this.cam.fov - f) > 1e-3) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }

  /** World point under the crosshair while aiming freely (valid when hasAimPoint). */
  readonly aimPoint = new Vector3();
  hasAimPoint = false;
  /** the free-aim crosshair is on the foe's body this frame (its arcs turn ZA.crossOn, visual-hud §4c.12); false while locked */
  onFoe = false;
  private crosshairPoint(foe: MonView, foeAlive: boolean, out: Vector3) {
    const o = this.cam.position, d = this.ray.direction.set(0, 0, -1).applyQuaternion(this.cam.quaternion);
    let t = -1;
    this.onFoe = false;
    if (foeAlive) { // the foe as an upright cylinder
      const fp = foe.root.position, r = foe.radius, y0 = foe.bot, y1 = foe.top;
      const ox = o.x - fp.x, oz = o.z - fp.z, a = d.x * d.x + d.z * d.z, b2 = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b2 * b2 - a * c;
      if (a > 1e-6 && disc >= 0) { const th = (-b2 - Math.sqrt(disc)) / a, y = o.y + d.y * th; if (th > 0 && y >= y0 && y <= y1) { t = th; this.onFoe = true; } }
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
      const fp = foe.root.position, r = foe.radius, y0 = foe.bot, y1 = foe.top;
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
    this.cineW = 0; this.aerOn = false;
    const pa = a.root.position, pb = b.root.position, mid = this.tmp.copy(pa).add(pb).multiplyScalar(0.5);
    const d = Math.hypot(pb.x - pa.x, pb.z - pa.z), r = Math.min(15, 4.5 + d * 0.75), g0 = (a.gy + b.gy) / 2, h = g0 + 1.4 + d * 0.12 + Math.max(a.height, b.height) * 0.3;
    // film from whichever side of the pair has the clearer view (rocks and trees between the lens and the fight)
    const at = (flip: number) => { const s = Math.atan2(pb.x - pa.x, pb.z - pa.z) + flip * Math.PI / 2 + Math.sin(this.orbitT! * 0.12) * 0.5; const x = mid.x + Math.sin(s) * r, z = mid.z + Math.cos(s) * r; return new Vector3(x, Math.max(h, groundY(x, z) + 0.8), z); };
    const blocked = (p: Vector3) => rocksBlock(mid, p);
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
    this.fov0 += (fovWant - this.fov0) * k;
    this.setFov(this.fov0 * this.fovMul);
    this.yaw = Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z);
  }

  /** The title's matchup splash (visual-front §3d.4, PLAN contract `camera.aerial()`; Battle3D runs it while B.demoAerial is
   *  set): high over the pair and side-on, about 50 degrees down, drifting 4 deg/s. It stays over the arena as orbit() does, out
   *  of the terrain (a cliff between pulls it in, and it never sits lower than 0.8 m over the ground under it), and leaves
   *  orbitInit set, so orbit() glides down from here when the bout starts instead of snapping. The first frame of a bout snaps. */
  aerial(dt: number, a: MonView, b: MonView) {
    // its own drift clock, from 0 each time the aerial takes over: the orbit's runs on across bouts, and 4 deg/s of it turned
    // the pair from across the screen to down it (out past the splash's bands) within a title loop
    this.aerT = this.aerOn ? this.aerT + dt : 0; this.aerOn = true;
    this.cineW = 0; this.onFoe = false;
    const pa = a.root.position, pb = b.root.position, d = Math.hypot(pb.x - pa.x, pb.z - pa.z);
    const mid = this.sT.copy(pa).add(pb).multiplyScalar(0.5), g0 = groundY(mid.x, mid.z);
    mid.y = g0 + 0.5;
    const R = 8 + d * 0.5, ang = Math.atan2(pb.x - pa.x, pb.z - pa.z) + this.orbitSide * Math.PI / 2 + this.aerT * 0.07;
    const want = this.sD.set(mid.x + Math.sin(ang) * R, 0, mid.z + Math.cos(ang) * R);
    const ar = B?.arena as { w: number; h: number } | undefined;
    if (ar) { const hx = ar.w / 2 / PX + 2, hz = ar.h / 2 / PX + 2; want.x = clamp(want.x, -hx, hx); want.z = clamp(want.z, -hz, hz); }
    // held at about 50 degrees down however far the arena's edge pulled it in (straight down reads as a map, not a shot)
    const flat = Math.max(4, Math.hypot(want.x - mid.x, want.z - mid.z));
    want.y = mid.y + Math.min(11 + d * 0.6, flat * 1.25);
    keepClear(mid, want);
    want.y = Math.max(want.y, groundY(want.x, want.z) + 0.8);
    const k = dt >= 1 || !this.orbitInit ? 1 : 1 - Math.exp(-dt * 2.5);
    this.orbitInit = true;
    this.pos.lerp(want, k); this.look.lerp(mid, k);
    this.cam.position.copy(this.pos); this.cam.lookAt(this.look);
    this.fov0 += (50 - this.fov0) * k;
    this.setFov(this.fov0 * this.fovMul);
    this.yaw = Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z);
  }
  /** the aerial ran last frame (orbit(), update() and reset() clear it), and its drift clock */
  private aerOn = false;
  private aerT = 0;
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

  // place()'s scratch (it runs every frame) and the box the lens stays in
  private sF = new Vector3();
  private sR = new Vector3();
  private sT = new Vector3();
  private sD = new Vector3();
  private sA = new Vector3();
  private box = { x: 1e9, z: 1e9, xIn: 1e9, zIn: 1e9 };

  private place(me: MonView, dt: number, zoom: number, box?: { x: number; z: number; xIn: number; zIn: number }) {
    const H = Math.max(0.8, me.height);
    // the boom clears a wide or long body too, not just a tall one: Kyogre's fins (3.5 m each side of a 1.6 m body) and the
    // reach behind the root (a tail, trailing wings) filled the lower half of the view from a height-sized boom
    const Hb = Math.max(H, me.vis.side * 1.1, me.vis.back * 0.9);
    const want = (3.1 + Hb * 1.25) * zoom;
    this.dist += (want - this.dist) * (1 - Math.exp(-dt * 4));
    const f = this.sF.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = this.sR.set(-f.z, 0, f.x);
    // (a long body's head reaches far ahead of its root: the pivot rises by a third of that, so the view clears it toward the foe
    // (Wailord's back hid the whole fight); bipeds and most quadrupeds reach less than half their height ahead: no change)
    const tgt = this.sT.copy(me.root.position).setY(me.root.position.y + H * 0.78 + 0.35 + Math.max(0, me.vis.fwd - H * 0.5) * 0.35);
    const shoulder = this.wideShoulder ? 0.8 + H * 0.3 : 0.45 + H * 0.22;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const desired = this.sD.copy(tgt).addScaledVector(f, -this.dist * cp).addScaledVector(right, shoulder).setY(tgt.y + this.dist * sp);
    const flat0 = Math.hypot(desired.x - tgt.x, desired.z - tgt.z);
    // the lens stays over the court: out of street trees, facades and the trainers standing past the end lines. Where a wall
    // stands on the edge, it passes the wall only while the view looks in through it (the wall near the lens opens: kit.ts
    // lensShell), not while it looks along it (it would see past the wall's top and out of the hall)
    if (box) {
      const wx = smooth01((Math.abs(f.x) - 0.45) / 0.4), wz = smooth01((Math.abs(f.z) - 0.45) / 0.4);
      // (never inside the mon's own spot: a small one can stand closer to a wall than lensPadIn)
      const hx = Math.max(box.xIn + (box.x - box.xIn) * wx, Math.abs(tgt.x) + 0.3), hz = Math.max(box.zIn + (box.z - box.zIn) * wz, Math.abs(tgt.z) + 0.3);
      clampBoom(tgt, desired, hx, hz, Math.max(this.dist * 0.35, me.radius + 0.6));
    }
    keepClear(tgt, desired);
    // a cliff right behind (keepClear) can pull the lens into the body itself: Victory Road's rock face put it inside Charizard's
    // wings. Never nearer the pivot than the body reaches: the lens rises over it instead, as clampBoom does at the court's edge
    {
      const minR = Math.max(me.radius + 0.6, Hb * 0.75), fl = Math.hypot(desired.x - tgt.x, desired.z - tgt.z), dy = desired.y - tgt.y;
      if (fl * fl + Math.max(0, dy) ** 2 < minR * minR) desired.y = tgt.y + Math.sqrt(Math.max(0, minR * minR - fl * fl));
    }
    // what is left of the boom (the court clamp, a cliff behind): 1 = the full boom
    const kb = clamp(Math.hypot(desired.x - tgt.x, desired.z - tgt.z) / Math.max(1e-3, flat0), 0, 1);
    const k = dt >= 1 ? 1 : 1 - Math.exp(-dt * 14);
    this.pos.lerp(desired, k);
    // look a little ahead of the mon along the view, shifted by the same shoulder offset so the crosshair sits beside it
    const ahead = this.sA.copy(tgt).addScaledVector(f, 4).addScaledVector(right, shoulder);
    ahead.y = tgt.y - sp * 2.2 + 0.4;
    if (kb < 0.999) {
      // a shortened boom sits closer over the mon: the view tilts down with it, by up to TILT, so the body stays in the lower
      // part of the frame instead of only the head at its bottom edge, while the far court (the foe) stays in its top. The
      // mouse still pitches it, and the aim still follows the crosshair's ray
      const fl = Math.hypot(ahead.x - desired.x, ahead.z - desired.z), a = Math.atan2(desired.y - ahead.y, fl) + (1 - kb) * TILT;
      ahead.y = desired.y - Math.tan(Math.min(a, 1.3)) * fl;
    }
    this.look.lerp(ahead, dt >= 1 ? 1 : 1 - Math.exp(-dt * 18));
  }
}

/** Pull the boom in so the lens stays within |x| <= hx, |z| <= hz (visual-hud §5d.2). A shortened boom rises as it
 *  shortens (up to 1.2 m), and never comes nearer the target than minLen: with the mon against the edge and the camera
 *  looking in, the lens goes up over it, instead of backing out of the court, and place() tilts the view down with it. */
function clampBoom(tgt: Vector3, want: Vector3, hx: number, hz: number, minLen: number) {
  const dx = want.x - tgt.x, dz = want.z - tgt.z;
  let k = 1;
  if (Math.abs(want.x) > hx && Math.abs(dx) > 1e-4) k = Math.min(k, (Math.sign(dx) * hx - tgt.x) / dx);
  if (Math.abs(want.z) > hz && Math.abs(dz) > 1e-4) k = Math.min(k, (Math.sign(dz) * hz - tgt.z) / dz);
  if (!(k < 1)) return;
  k = Math.max(0, k);
  const flat = Math.hypot(dx, dz) * k, up = (want.y - tgt.y) * k + (1 - k) * 1.2;
  want.set(tgt.x + dx * k, tgt.y + Math.max(up, Math.sqrt(Math.max(0, minLen * minLen - flat * flat))), tgt.z + dz * k);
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

/** scratch for offsetLook */
const OL = { a: new Vector3(), b: new Vector3(), c: new Vector3(), up: new Vector3(0, 1, 0) };

/** How deep the sim's standing rocks (B.rocks, cover) cut the line from `from` to `to` on the floor plan, metres past their
 *  edge (0: clear). The title orbit's test (orbit() above), shared with G2's cinematic shots (director.ts): a rock near the lens
 *  end counts 2 m extra, since it would fill the frame. */
export function rocksBlock(from: Vector3, to: Vector3) {
  let worst = 0;
  const ax = to.x - from.x, az = to.z - from.z, l2 = ax * ax + az * az || 1;
  for (const k of B?.rocks ?? []) {
    if (k.hp !== undefined && k.hp <= 0) continue;
    const kx = (k.x - sx(0)) / PX, kz = (k.y - sy(0)) / PX, rr = k.r / PX + 0.6;
    const t = Math.max(0, Math.min(1, ((kx - from.x) * ax + (kz - from.z) * az) / l2));
    const dd = Math.hypot(from.x + ax * t - kx, from.z + az * t - kz);
    if (dd < rr) worst = Math.max(worst, rr - dd + (t > 0.85 ? 2 : 0));
  }
  return worst;
}

/** How far (m) the nearest standing rock of the sim's cover comes inside `room` of a lens at p (0: none that near): a shot
 *  whose lens stands against a rock has it fill a third of the frame. */
export function rockNear(p: Vector3, room = 2.5) {
  let worst = 0;
  for (const k of B?.rocks ?? []) {
    if (k.hp !== undefined && k.hp <= 0) continue;
    const d = Math.hypot((k.x - sx(0)) / PX - p.x, (k.y - sy(0)) / PX - p.z) - k.r / PX;
    worst = Math.max(worst, room - d);
  }
  return worst;
}

/** Keep the camera out of the terrain: walk the boom out from the target and stop short of the first ground above it (a
 *  cliff behind the mon pulls the camera in), then stay at least 0.35 m over the ground under the lens. */
export function keepClear(tgt: Vector3, want: Vector3) {
  if (hasTerrain()) {
    const n = 16, dx = want.x - tgt.x, dy = want.y - tgt.y, dz = want.z - tgt.z;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      if (groundY(tgt.x + dx * k, tgt.z + dz * k) + 0.3 > tgt.y + dy * k) { const kk = Math.max(0.22, (i - 1.5) / n); want.set(tgt.x + dx * kk, tgt.y + dy * kk, tgt.z + dz * kk); break; }
    }
  }
  want.y = Math.max(groundY(want.x, want.z) + 0.35, want.y);
}
