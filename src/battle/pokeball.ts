import { CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshToonNodeMaterial, SphereGeometry, Vector3, type Object3D } from 'three/webgpu';
import { float, uniform, vec3 } from 'three/tsl';
import { toonRamp } from '../engine/toon';
import type { Kit } from './fx/kit';
import type { LaserRig } from './fx/beams';
import { LS } from './fx/beams';
import { WHITE, rgb, type RGB } from './fx/style';
import { groundY } from './terrain';

/* Poke Balls (docs/improve/wow-features.md #3, PLAN G2 item 4). A procedural toon ball (no download: two hemispheres in the
   games' red #e8342c and white #f4f4f4, a black band, a white button; ~600 triangles at 0.16 m radius, inked by the outline
   pass like the bodies) whose lid hinges open 0 -> 110 degrees in 0.12 s on a burst of light. A small pool, built once with the
   effects (Vfx), shown at the loading screen's warm-up (Battle3D.warmBodies, Vfx.warmUp), so no throw ever compiles a shader.
   throwArc: the intro's lob from the trainer's hand to the spawn (game-feel 4.9); streak: a mid-fight send-out's fast throw;
   recall: a red tether from the hand to the body going back in (a LaserRig from the effects' pool, 0.3 s). Looks only. */

const R = 0.16, N = 4, OPEN = (110 * Math.PI) / 180, OPEN_T = 0.12;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const RED_TETHER: RGB = rgb('#ff3a3a'), RED_EDGE: RGB = rgb('#a0101a'), RED_CORE: RGB = rgb('#ffd0d0');

type Phase = 'off' | 'fly' | 'open';
interface Ball {
  g: Group; spin: Group; lid: Group;
  phase: Phase; t: number; dur: number; apex: number; streak: boolean;
  from: Vector3; to: Vector3; ax: Vector3; col: RGB; size: number;
  onOpen?: () => void; trailT: number;
}

export class Pokeballs {
  readonly root = new Group();
  private balls: Ball[] = [];
  /** the inside's glow as a lid opens (one value for the pool: two balls never open in the same 0.3 s) */
  private glow = uniform(0);
  private tethers: { rig: LaserRig; t: number; life: number; from: () => Vector3 | null; to: () => Vector3 | null }[] = [];
  private v = new Vector3();
  private w = new Vector3();
  private X = new Float32Array(8); private Y = new Float32Array(8); private Z = new Float32Array(8); private Rr = new Float32Array(8);

  constructor(parent: Object3D, private K: Kit) {
    this.root.name = 'pokeballs';
    parent.add(this.root);
    // (no `side` key on the one-sided ones: three warns about a parameter set to undefined, bug-hunt P1)
    const toon = (hex: string, side = false) => new MeshToonNodeMaterial({ color: new Color(hex), gradientMap: toonRamp(), ...(side ? { side: DoubleSide } : {}) });
    const red = toon('#e8342c', true), white = toon('#f4f4f4', true), black = toon('#1b1b22'), button = toon('#ffffff');
    const inner = toon('#dfe8f0');
    inner.emissiveNode = vec3(1, 0.95, 0.85).mul(float(this.glow));
    const top = new SphereGeometry(R, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), bot = new SphereGeometry(R, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const band = new CylinderGeometry(R * 1.012, R * 1.012, R * 0.17, 18, 1, true), ring = new CylinderGeometry(R * 0.4, R * 0.4, R * 0.08, 14), btn = new CylinderGeometry(R * 0.27, R * 0.27, R * 0.12, 14);
    const disc = new CircleGeometry(R * 0.97, 18);
    for (let i = 0; i < N; i++) {
      const g = new Group(), spin = new Group(), lid = new Group();
      g.add(spin);
      const lower = new Mesh(bot, white), bnd = new Mesh(band, black), rg = new Mesh(ring, black), bt = new Mesh(btn, button), ins = new Mesh(disc, inner);
      rg.rotation.x = bt.rotation.x = Math.PI / 2; rg.position.z = R * 0.99; bt.position.z = R * 1.03;
      ins.rotation.x = -Math.PI / 2; ins.position.y = R * 0.02;
      // the lid hinges at the back of the ball
      lid.position.set(0, 0, -R);
      const upper = new Mesh(top, red); upper.position.set(0, 0, R); lid.add(upper);
      spin.add(lower, bnd, rg, bt, ins, lid);
      g.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = false; } });
      g.visible = false;
      this.root.add(g);
      this.balls.push({ g, spin, lid, phase: 'off', t: 0, dur: 1, apex: 0, streak: false, from: new Vector3(), to: new Vector3(), ax: new Vector3(1, 0, 0), col: WHITE, size: 1, trailT: 0 });
    }
  }

  private take() { return this.balls.find((b) => b.phase === 'off') ?? this.balls.reduce((a, b) => (a.t > b.t ? a : b)); }

  /** A lob from `from` to `to` (world points), `apex` m over the straight line at its middle, `dur` s; it opens on arrival with
   *  a burst in `col` (the Pokemon's first type), sized for a body `size` m tall, and calls onOpen there. */
  throwArc(from: Vector3, to: Vector3, apex: number, dur: number, col: RGB, size: number, onOpen?: () => void) {
    const b = this.take();
    b.phase = 'fly'; b.t = 0; b.dur = Math.max(0.05, dur); b.apex = apex; b.streak = false; b.col = col; b.size = size; b.onOpen = onOpen; b.trailT = 0;
    b.from.copy(from); b.to.copy(to);
    // spin about the flight's cross axis (14 rad/s, game-feel 4.9)
    const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1;
    b.ax.set(-dz / l, 0, dx / l);
    b.lid.rotation.x = 0; b.g.scale.setScalar(1); b.g.visible = true; b.g.position.copy(from);
    return b;
  }

  /** A mid-fight send-out: a fast, flat throw (0.15 s) with a light trail, opening on the body as it grows. */
  streak(from: Vector3, to: Vector3, col: RGB, size: number, onOpen?: () => void) {
    const b = this.throwArc(from, to, 0.35, 0.15, col, size, onOpen);
    b.streak = true;
  }

  /** The red recall light from the trainer's hand to the body shrinking back (`to` follows it), for 0.3 s. */
  recall(rig: LaserRig | null, from: () => Vector3 | null, to: () => Vector3 | null) {
    if (!rig) return;
    rig.set(RED_TETHER, RED_EDGE, RED_CORE, RED_TETHER, LS.elec, 1.4);
    this.tethers.push({ rig, t: 0, life: 0.3, from, to });
  }

  /** The tether rigs still out (Vfx hands them back to its pool when they end). */
  busyRigs() { return this.tethers.map((t) => t.rig); }

  /** Each frame, wall seconds; cam: the lens (an opening ball turns its front to it). Returns the rigs whose tether ended. */
  update(dt: number, cam: Vector3): LaserRig[] {
    const K = this.K;
    let glow = 0;
    for (const b of this.balls) {
      if (b.phase === 'off') continue;
      b.t += dt;
      if (b.phase === 'fly') {
        const k = clamp(b.t / b.dur, 0, 1), g = b.g.position;
        g.copy(b.from).lerp(b.to, k);
        g.y += b.apex * 4 * k * (1 - k);
        b.spin.setRotationFromAxisAngle(b.ax, b.t * 14);
        if (b.streak || k > 0.05) {
          // a light trail (a streak's is brighter)
          b.trailT -= dt;
          if (b.trailT <= 0) { b.trailT = 0.016; K.glow(g.x, g.y, g.z, R * (b.streak ? 2.4 : 1.6), b.streak ? WHITE : b.col, b.streak ? 0.14 : 0.18, b.streak ? 1.6 : 1.1, 0.3); }
        }
        if (k >= 1) {
          b.phase = 'open'; b.t = 0;
          b.spin.rotation.set(0, 0, 0);
          b.g.rotation.y = Math.atan2(cam.x - g.x, cam.z - g.z);
          this.burst(b);
          b.onOpen?.(); b.onOpen = undefined;
        }
      } else {
        // the lid snaps open, the ball hops a little and hangs in the light, then shrinks away
        const t = b.t, ok = clamp(t / OPEN_T, 0, 1);
        b.lid.rotation.x = -OPEN * (1 - (1 - ok) ** 3);
        b.g.position.y = b.to.y + 0.08 * Math.sin(Math.PI * clamp(t / 0.3, 0, 1));
        glow = Math.max(glow, 1.4 * (1 - clamp(t / 0.35, 0, 1)));
        // (a mid-fight streak's ball goes as soon as its lid is open: the body it lets out is grown by then, and a ball hanging
        // 0.3 s in front of it read as stuck to its back)
        const s = b.streak ? 1 - clamp((t - OPEN_T - 0.02) / 0.12, 0, 1) : 1 - clamp((t - 0.32) / 0.16, 0, 1);
        b.g.scale.setScalar(Math.max(0.001, s));
        if (s <= 0) { b.phase = 'off'; b.g.visible = false; }
      }
    }
    this.glow.value = glow;
    const done: LaserRig[] = [];
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const T = this.tethers[i];
      T.t += dt;
      const a = T.from(), z = T.to();
      if (T.t >= T.life || !a || !z) { T.rig.mesh.visible = false; done.push(T.rig); this.tethers.splice(i, 1); continue; }
      this.beam(T.rig, a, z, 1 - T.t / T.life);
    }
    return done;
  }

  /** The send-out light: a white-hot flash, two rings, a ground ring in the type's colour and sparks. */
  private burst(b: Ball) {
    const K = this.K, p = b.g.position, s = clamp(b.size, 0.6, 2.6), big = !b.streak;
    K.flash(p.x, p.y, p.z, (big ? 1.2 : 0.8) * (0.6 + 0.4 * s), b.col, big ? 0.22 : 0.16, 2.6);
    K.ringB(p.x, p.y, p.z, 0.1, 0.7 * s, 0.3, WHITE, 2.2);
    if (big) K.ringB(p.x, p.y, p.z, 0.1, 1.1 * s, 0.4, b.col, 2, 0.05);
    K.shock(p.x, p.z, 0.2, 1.1 * s, 0.45, b.col, 2, 0, groundY(p.x, p.z) + 0.06);
    K.sparks(p.x, p.y, p.z, big ? 14 : 8, 0, 1, 0, 1, 3.2, b.col, 0.4, 0.06, 4);
  }

  /** a slight arc of light from a to z, thinning as it ends */
  private beam(rig: LaserRig, a: Vector3, z: Vector3, k: number) {
    const n = 8, X = this.X, Y = this.Y, Z = this.Z, Rr = this.Rr, sag = 0.25 * a.distanceTo(z) * 0.1;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      X[i] = a.x + (z.x - a.x) * f; Z[i] = a.z + (z.z - a.z) * f; Y[i] = a.y + (z.y - a.y) * f + sag * 4 * f * (1 - f);
      Rr[i] = (0.025 + 0.03 * f) * (0.4 + 0.6 * k);
    }
    rig.u.len.value = a.distanceTo(z); rig.u.k.value = 1.4 * k;
    rig.build(X, Y, Z, Rr, n);
    rig.mesh.visible = true;
  }

  /** The warm-up: one ball, its lid open, at `at` (or far under the floor) while `show`, else all put away. */
  warm(show: boolean, at?: Vector3) {
    const b = this.balls[0];
    if (show) { b.g.visible = true; b.g.position.copy(at ?? this.v.set(0, -50, 0)); b.lid.rotation.x = -OPEN * 0.5; b.g.scale.setScalar(1); this.glow.value = 0.5; }
    else if (b.phase === 'off') { b.g.visible = false; b.lid.rotation.x = 0; this.glow.value = 0; }
    void this.w;
  }

  /** Put every ball and tether away (a new battle). Returns the tether rigs to hand back. */
  clear(): LaserRig[] {
    for (const b of this.balls) { b.phase = 'off'; b.g.visible = false; b.onOpen = undefined; }
    const rigs = this.tethers.map((t) => { t.rig.mesh.visible = false; return t.rig; });
    this.tethers.length = 0;
    return rigs;
  }
}
