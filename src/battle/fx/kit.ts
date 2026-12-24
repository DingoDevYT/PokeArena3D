import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { MODE, Particles, type Pt } from '../particles';
import { SH } from './quads';
import { CrystalBatch, OrbBatch, OV, RockBatch } from './orbs';
import { BLACK, PAL, WHITE, palOf, rgb, type Pal, type RGB } from './style';

/* The effect vocabulary: small composable recipes (impact stars, shockwaves, slashes, bolts, splashes, puffs, rock
   debris, spikes) shared by every move family. All of it goes through the instanced batches, so a recipe costs CPU
   (a few particles) but never a draw call. */

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const GREY: RGB = rgb('#d8d4cc');
export const SMOKE_DARK: RGB = rgb('#5a5450');
export const DUST: RGB = rgb('#c8a878');
export const DUST_DARK: RGB = rgb('#7a6040');
export const ROCK: RGB = rgb('#9a8a72');
const _q = new Quaternion(), _v = new Vector3(), _y = new Vector3(0, 1, 0);

interface Spike { x: number; y: number; z: number; h: number; s: number; t: number; life: number; crystal: boolean; c: RGB; c2: RGB; tilt: number; yaw: number; q: Quaternion }
/** one flash() the effect lights may pick up (vfx.ts lightPass): where, how big, its colour, when (Kit clock, s) */
export interface FlashRec { x: number; y: number; z: number; size: number; c: RGB; t: number; life: number }
const FLASHES = 8;

export class Kit {
  readonly P: Particles;
  readonly orbs = new OrbBatch(110);
  readonly crystals = new CrystalBatch(90);
  readonly rocks: RockBatch;
  private spikes: Spike[] = [];
  /** the last FLASHES flash() calls, a ring (G3: a hit's flash lights the arena round it for its life) */
  readonly flashes: FlashRec[] = Array.from({ length: FLASHES }, () => ({ x: 0, y: 0, z: 0, size: 0, c: WHITE, t: -9, life: 0 }));
  private flashI = 0;
  /** the effects' clock (s): update(dt) advances it, at the effects' own (hitstop-slowed) pace */
  clock = 0;

  constructor(root: Object3D) {
    this.P = new Particles(root);
    root.add(this.orbs.mesh, this.crystals.mesh);
    this.rocks = new RockBatch(root, 110);
  }

  /** a particle with the essentials set; null when the pool is full */
  pt(shape: number, x: number, y: number, z: number, life: number, s0: number, s1: number, c: RGB, c2: RGB, k: number, add = 1, layer = 1): Pt | null {
    const p = this.P.spawn(layer); if (!p) return null;
    p.shape = shape; p.x = x; p.y = y; p.z = z; p.life = life; p.s0 = s0; p.s1 = s1; p.add = add; p.col(c, c2, k);
    return p;
  }

  // ---------------------------------------------------------------- primitives
  /** expanding ring on the floor */
  shock(x: number, z: number, r0: number, r1: number, life: number, c: RGB, k = 2, delay = 0, y = 0.06) {
    const p = this.pt(SH.shock, x, y, z, life, r0, r1, c, c, k, 1, 0); if (!p) return;
    p.mode = MODE.ground; p.ease = 1; p.fadePow = 1.4; p.rot = Math.random() * 6.28; p.delay = delay;
  }
  /** expanding ring facing the camera */
  ringB(x: number, y: number, z: number, r0: number, r1: number, life: number, c: RGB, k = 2, delay = 0) {
    const p = this.pt(SH.shock, x, y, z, life, r0, r1, c, c, k); if (!p) return;
    p.ease = 1; p.fadePow = 1.4; p.rot = Math.random() * 6.28; p.delay = delay;
  }
  /** expanding ring facing along a direction (sonic-boom rings round a shot, rings round a beam) */
  ringDir(x: number, y: number, z: number, dx: number, dy: number, dz: number, r0: number, r1: number, life: number, c: RGB, k = 2, shape: number = SH.shock) {
    const p = this.pt(shape, x, y, z, life, r0, r1, c, c, k); if (!p) return;
    p.mode = MODE.axes; p.ease = 1; p.fadePow = 1.3;
    axesAcross(p, dx, dy, dz);
  }
  /** big white-hot impact flash: star + flare */
  flash(x: number, y: number, z: number, size: number, c: RGB, life = 0.14, k = 2.6) {
    const f = this.flashes[this.flashI]; this.flashI = (this.flashI + 1) % FLASHES;
    f.x = x; f.y = y; f.z = z; f.size = size; f.c = c; f.t = this.clock; f.life = Math.max(0.12, life * 1.5);
    // a hot core that blooms out fast, a soft halo, then only a faint star and streak: reads as light, not a comic burst
    const h = this.pt(SH.glow, x, y, z, life * 1.5, size * 0.9, size * 1.9, WHITE, c, k * 0.7); if (h) { h.fadePow = 1.6; h.a = 0.8; }
    const a = this.pt(SH.burst, x, y, z, life, size * 0.8, size, WHITE, c, k); if (a) { a.rot = Math.random() * 6.28; a.fadePow = 1; a.a = 0.5; }
    const b = this.pt(SH.flare, x, y, z, life * 1.3, size * 1.5, size * 0.5, WHITE, c, k * 0.8); if (b) { b.rot = Math.random() * 0.6 - 0.3; b.fadePow = 1.2; b.a = 0.5; }
  }
  glow(x: number, y: number, z: number, size: number, c: RGB, life: number, k = 1.6, grow = 1.4) {
    const p = this.pt(SH.glow, x, y, z, life, size, size * grow, c, c, k); if (p) p.fadePow = 1.5;
    return p;
  }
  /** hot streak sparks flung in a cone round (dx, dy, dz) (or every way when the direction is 0) */
  sparks(x: number, y: number, z: number, n: number, dx: number, dy: number, dz: number, spread: number, speed: number, c: RGB, life = 0.35, size = 0.07, grav = 6) {
    n = Math.max(1, Math.round(n * this.P.density));
    const dl = Math.hypot(dx, dy, dz);
    for (let i = 0; i < n; i++) {
      let vx = rnd(-1, 1), vy = rnd(-1, 1), vz = rnd(-1, 1);
      const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      if (dl > 1e-4) { vx = dx / dl + vx * spread; vy = dy / dl + vy * spread; vz = dz / dl + vz * spread; const l2 = Math.hypot(vx, vy, vz) || 1; vx /= l2; vy /= l2; vz /= l2; }
      const s = speed * rnd(0.5, 1.2);
      const p = this.pt(SH.streak, x, y, z, life * rnd(0.6, 1.2), size * rnd(0.8, 1.4), size * 0.3, WHITE, c, 2.4); if (!p) return;
      p.vx = vx * s; p.vy = vy * s + 0.8; p.vz = vz * s; p.mode = MODE.vel; p.stretch = 0.07; p.grav = grav; p.drag = 2.2; p.asp = 0.55;
    }
  }
  /** toon smoke puffs (2-tone: lit top, shaded bottom) */
  puff(x: number, y: number, z: number, n: number, c: RGB, c2: RGB, size: number, speed = 1.2, life = 0.7, up = 0.5) {
    n = Math.max(1, Math.round(n * this.P.density));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = speed * rnd(0.4, 1);
      const sz = size * rnd(0.7, 1.2);
      const p = this.pt(SH.smoke, x + Math.cos(a) * size * 0.3, y, z + Math.sin(a) * size * 0.3, life * rnd(0.7, 1.2), sz * 0.6, sz * 1.5, c, c2, 1, 0); if (!p) return;
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = up * rnd(0.6, 1.4); p.drag = 3; p.rot = rnd(-0.3, 0.3); p.ease = 1; p.fadePow = 2.5;
    }
  }
  /** a jagged lightning bolt between two points (re-rolls in the shader) */
  bolt(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c: RGB, life = 0.12, k = 3) {
    const p = this.pt(SH.bolt, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, life, 1, 1, WHITE, c, k); if (!p) return;
    p.mode = MODE.axes; p.fadePow = 1;
    const dx = (x1 - x0) / 2, dy = (y1 - y0) / 2, dz = (z1 - z0) / 2;
    p.ux = dx; p.uy = dy; p.uz = dz;
    // across: perpendicular to the bolt, facing the camera
    const cx = this.P.camPos.x - p.x, cy = this.P.camPos.y - p.y, cz = this.P.camPos.z - p.z;
    let sx = dy * cz - dz * cy, sy = dz * cx - dx * cz, sz = dx * cy - dy * cx; const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    p.wx = sx * w; p.wy = sy * w; p.wz = sz * w;
  }
  /** a lightning strike from the sky */
  lightning(x: number, z: number, groundY: number, c: RGB, scale = 1, floor = groundY - 0.1) {
    let px = x + rnd(-0.6, 0.6), pz = z + rnd(-0.6, 0.6), py = 14;
    for (let i = 0; i < 4; i++) {
      const ny = i === 3 ? groundY : py - rnd(3, 4.2), nx = i === 3 ? x : x + rnd(-0.7, 0.7) * (1 - i / 4), nz = i === 3 ? z : z + rnd(-0.7, 0.7) * (1 - i / 4);
      this.bolt(px, py, pz, nx, ny, nz, 0.55 * scale, c, 0.22, 3.4);
      if (Math.random() < 0.6) this.bolt(nx, ny, nz, nx + rnd(-1.6, 1.6), ny - rnd(0.8, 2), nz + rnd(-1.6, 1.6), 0.3 * scale, c, 0.16, 2.6);
      px = nx; py = ny; pz = nz;
    }
    const p = this.pt(SH.pillar, x, floor, z, 0.25, 0.9 * scale, 0.5 * scale, WHITE, c, 2.4); if (p) { p.mode = MODE.pillar; p.asp = 9; p.fadePow = 1; }
    this.shock(x, z, 0.3, 3.2 * scale, 0.45, c, 2.6, 0, floor + 0.06);
    this.flash(x, groundY + 0.6, z, 1.3 * scale, c, 0.16);
    this.sparks(x, groundY + 0.2, z, 16, 0, 1, 0, 1.1, 8, c, 0.4);
  }
  /** rock debris chunks */
  rockBurst(x: number, y: number, z: number, n: number, speed: number, size: number, c: RGB = ROCK, up = 4) {
    n = Math.max(1, Math.round(n * Math.max(0.5, this.P.density)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = speed * rnd(0.4, 1);
      this.rocks.fling(x, y, z, Math.cos(a) * s, up * rnd(0.6, 1.3), Math.sin(a) * s, size * rnd(0.6, 1.3), rnd(0.9, 1.6), c);
    }
  }
  /** spikes jutting from the floor (Stone Edge, Icicle Crash), held then sinking */
  spike(x: number, z: number, h: number, s: number, crystal: boolean, life: number, c: RGB, c2: RGB = c, y = 0) {
    if (this.spikes.length > 40) return;
    const q = new Quaternion();
    this.spikes.push({ x, y, z, h, s, t: 0, life, crystal, c, c2, tilt: rnd(-0.35, 0.35), yaw: Math.random() * 6.28, q });
  }

  // ---------------------------------------------------------------- composite recipes
  /** where a hit lands: a white star, a type shockwave, sparks along the blow; bigger for strong / super-effective hits */
  impact(x: number, y: number, z: number, dx: number, dy: number, dz: number, type: string, scale = 1, big = false) {
    const S = palOf(type);
    this.flash(x, y, z, 0.55 * scale, S.main, big ? 0.16 : 0.12, scale < 0.8 ? 1.8 : 2.6);
    if (scale >= 0.8) this.ringB(x, y, z, 0.2 * scale, (big ? 1.7 : 1.1) * scale, big ? 0.3 : 0.22, S.main, 1.8);
    if (big) {
      const p = this.pt(SH.speed, x, y, z, 0.2, 1.0 * scale, 1.8 * scale, WHITE, S.main, 1.6); if (p) { p.rot = Math.random() * 6.28; p.fadePow = 1; }
      this.ringB(x, y, z, 0.1, 2.4 * scale, 0.4, WHITE, 1.6, 0.05);
    }
    this.sparks(x, y, z, Math.round((big ? 14 : 8) * Math.min(1, scale)), dx, dy * 0.5 + 0.3, dz, 0.75, big ? 9 : 6.5, S.main, 0.32);
    if (scale >= 0.8 || Math.random() < 0.4) this.typeBits(type, x, y, z, scale * (big ? 1.2 : 0.8), dx, dz);
  }

  /** the type's own matter thrown out of a hit / pop / splash */
  typeBits(type: string, x: number, y: number, z: number, scale: number, dx = 0, dz = 0) {
    const S = palOf(type), P = this.P, d = P.density;
    const n = (k: number) => Math.max(1, Math.round(k * scale * d));
    switch (type) {
      case 'Fire': case 'Dragon':
        for (let i = n(7); i-- > 0;) { const p = this.pt(SH.flame, x + rnd(-0.2, 0.2) * scale, y, z + rnd(-0.2, 0.2) * scale, rnd(0.3, 0.55), 0.32 * scale, 0.05, S.main, S.edge, 1.35); if (!p) break; p.vx = rnd(-2, 2) + dx * 2; p.vy = rnd(1.5, 3.5); p.vz = rnd(-2, 2) + dz * 2; p.drag = 3; p.toward(S.edge, 1.4); }
        this.puff(x, y + 0.2, z, n(2), SMOKE_DARK, BLACK, 0.4 * scale, 0.8, 0.8, 1.2);
        break;
      case 'Water':
        for (let i = n(10); i-- > 0;) { const p = this.pt(SH.drop, x, y, z, rnd(0.45, 0.8), 0.13 * scale, 0.08, S.core, S.main, 1.4, 0.4); if (!p) break; p.vx = rnd(-3, 3) + dx * 2; p.vy = rnd(2, 5); p.vz = rnd(-3, 3) + dz * 2; p.grav = 12; p.mode = MODE.vel; p.stretch = 0.05; p.asp = 0.8; }
        this.ringB(x, y, z, 0.2 * scale, 1.1 * scale, 0.3, S.core, 1.4);
        break;
      case 'Electric':
        for (let i = n(4); i-- > 0;) { const a = Math.random() * 6.28, e = rnd(-0.8, 0.8), L = rnd(0.5, 1.1) * scale; this.bolt(x, y, z, x + Math.cos(a) * Math.cos(e) * L, y + Math.sin(e) * L, z + Math.sin(a) * Math.cos(e) * L, 0.16 * scale, S.main, rnd(0.08, 0.16)); }
        break;
      case 'Ice':
        for (let i = n(7); i-- > 0;) { const p = this.pt(SH.shard, x, y, z, rnd(0.4, 0.7), 0.16 * scale, 0.05, S.core, S.edge, 1.6, 0.6); if (!p) break; p.vx = rnd(-3.5, 3.5); p.vy = rnd(1, 4); p.vz = rnd(-3.5, 3.5); p.grav = 9; p.spin = rnd(-10, 10); }
        for (let i = n(4); i-- > 0;) { const p = this.pt(SH.flake, x, y, z, rnd(0.5, 0.9), 0.12 * scale, 0.04, WHITE, S.main, 1.8); if (!p) break; p.vx = rnd(-1.5, 1.5); p.vy = rnd(0, 1.5); p.vz = rnd(-1.5, 1.5); p.drag = 2; p.spin = rnd(-3, 3); }
        break;
      case 'Grass': case 'Bug':
        for (let i = n(6); i-- > 0;) { const p = this.pt(SH.leaf, x, y, z, rnd(0.6, 1.1), 0.15 * scale, 0.12 * scale, S.main, S.edge, 1, 0); if (!p) break; p.vx = rnd(-2.5, 2.5); p.vy = rnd(1, 3); p.vz = rnd(-2.5, 2.5); p.grav = 2.2; p.drag = 2.4; p.spin = rnd(-8, 8); p.rot = Math.random() * 6.28; }
        break;
      case 'Poison': case 'Ground':
        for (let i = n(8); i-- > 0;) { const p = this.pt(SH.drop, x, y, z, rnd(0.45, 0.8), 0.15 * scale, 0.09, S.main, S.deep, 1, 0); if (!p) break; p.vx = rnd(-2.6, 2.6); p.vy = rnd(1.5, 4); p.vz = rnd(-2.6, 2.6); p.grav = 11; p.mode = MODE.vel; p.stretch = 0.04; }
        if (type === 'Poison') for (let i = n(4); i-- > 0;) { const p = this.pt(SH.bubble, x + rnd(-0.3, 0.3), y, z + rnd(-0.3, 0.3), rnd(0.5, 0.9), 0.1 * scale, 0.16 * scale, S.main, S.edge, 1.6); if (!p) break; p.vy = rnd(0.6, 1.4); }
        else this.puff(x, y, z, n(3), DUST, DUST_DARK, 0.45 * scale, 1.5, 0.7, 0.6);
        break;
      case 'Rock':
        this.rockBurst(x, y, z, n(4), 3.5, 0.12 * scale);
        this.puff(x, y, z, n(3), DUST, DUST_DARK, 0.4 * scale, 1.4, 0.7, 0.5);
        break;
      case 'Ghost': case 'Dark':
        this.puff(x, y, z, n(4), S.edge, S.deep, 0.42 * scale, 1.6, 0.6, 0.7);
        for (let i = n(4); i-- > 0;) { const p = this.pt(SH.swirl, x, y, z, rnd(0.35, 0.6), 0.3 * scale, 0.6 * scale, S.main, S.edge, 1.8); if (!p) break; p.vx = rnd(-1, 1); p.vy = rnd(0.5, 1.5); p.vz = rnd(-1, 1); p.rot = Math.random() * 6.28; }
        break;
      case 'Psychic':
        this.ringB(x, y, z, 0.3 * scale, 1.5 * scale, 0.4, S.main, 2, 0.06);
        for (let i = n(5); i-- > 0;) { const p = this.pt(SH.spark, x, y, z, rnd(0.35, 0.6), 0.18 * scale, 0.02, WHITE, S.main, 2.2); if (!p) break; p.vx = rnd(-2.5, 2.5); p.vy = rnd(-1, 2.5); p.vz = rnd(-2.5, 2.5); p.drag = 3; }
        break;
      case 'Fairy':
        for (let i = n(6); i-- > 0;) { const p = this.pt(i % 3 ? SH.spark : SH.heart, x, y, z, rnd(0.4, 0.8), 0.16 * scale, 0.04, WHITE, S.main, 2); if (!p) break; p.vx = rnd(-2.5, 2.5); p.vy = rnd(0, 2.5); p.vz = rnd(-2.5, 2.5); p.drag = 3; }
        break;
      case 'Flying':
        for (let i = n(3); i-- > 0;) { const p = this.pt(SH.crescent, x, y, z, 0.3, 0.3 * scale, 0.9 * scale, WHITE, S.main, 1.6); if (!p) break; p.rot = Math.random() * 6.28; p.spin = rnd(-12, 12); }
        break;
      case 'Steel':
        for (let i = n(5); i-- > 0;) { const p = this.pt(SH.spark, x, y, z, rnd(0.25, 0.5), 0.22 * scale, 0.02, WHITE, S.main, 2.4); if (!p) break; p.vx = rnd(-2, 2); p.vy = rnd(-1, 2); p.vz = rnd(-2, 2); p.drag = 4; }
        break;
      default: break;
    }
  }

  /** the end of a projectile / lob: a type-shaped splash */
  pop(type: string, x: number, y: number, z: number, scale: number) {
    const S = palOf(type);
    this.flash(x, y, z, 0.45 * scale, S.main, 0.12, 2.2);
    this.ringB(x, y, z, 0.15 * scale, 1.1 * scale, 0.25, S.main, 2);
    this.typeBits(type, x, y, z, scale);
    if (y < 0.6) this.shock(x, z, 0.2 * scale, 1.2 * scale, 0.35, S.main, 1.8);
  }

  /** a 3D slash arc across (x, y, z), its plane facing between the attack direction and the camera */
  slash(x: number, y: number, z: number, dx: number, dz: number, size: number, c: RGB, kind: number = SH.slash, roll = Math.random() * 6.28, life = 0.26, k = 2.4) {
    const p = this.pt(kind, x, y, z, life, size, size * 1.08, WHITE, c, k); if (!p) return;
    p.mode = MODE.axes; p.fadePow = 3;
    // plane normal: halfway between the blow's direction and the view direction
    const cx = this.P.camPos.x - x, cy = this.P.camPos.y - y, cz = this.P.camPos.z - z, cl = Math.hypot(cx, cy, cz) || 1;
    const dl = Math.hypot(dx, dz) || 1;
    let nx = -dx / dl + cx / cl, ny = cy / cl * 0.6, nz = -dz / dl + cz / cl;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // in-plane axes, rolled
    let ax = -nz, ay = 0, az = nx; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    p.ux = ax * cr + bx * sr; p.uy = ay * cr + by * sr; p.uz = az * cr + bz * sr;
    p.wx = -ax * sr + bx * cr; p.wy = -ay * sr + by * cr; p.wz = -az * sr + bz * cr;
  }

  /** stat change: rings climbing the body and arrows (up / down) */
  statChange(x: number, y0: number, z: number, h: number, up: boolean) {
    const c = up ? rgb('#5ab8ff') : rgb('#ff5a5a');
    for (let i = 0; i < 3; i++) {
      const p = this.pt(SH.ring, x, up ? y0 + 0.05 : y0 + h, z, 0.55, 0.9, 0.7, WHITE, c, 2, 1, 1); if (!p) break;
      p.mode = MODE.ground; p.vy = up ? h * 1.6 : -h * 1.6; p.delay = i * 0.12; p.fadePow = 1.5;
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.28, r = rnd(0.25, 0.6);
      const p = this.pt(SH.arrow, x + Math.cos(a) * r, y0 + rnd(0.2, 0.8) * h, z + Math.sin(a) * r, 0.6, 0.2, 0.2, WHITE, c, 2); if (!p) break;
      p.vy = up ? 1.8 : -1.8; p.rot = up ? 0 : Math.PI; p.delay = rnd(0, 0.25); p.fadeIn = 0.1;
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number) {
    this.clock += dt;
    const L = this.spikes; let n = 0;
    for (const s of L) {
      s.t += dt;
      if (s.t >= s.life) continue;
      L[n++] = s;
      const rise = Math.min(1, s.t / 0.09), sink = Math.min(1, (s.life - s.t) / 0.25);
      const hh = s.h * rise * sink;
      _q.setFromAxisAngle(_y, s.yaw); _v.set(Math.cos(s.yaw + 1.57), 0, Math.sin(s.yaw + 1.57));
      s.q.setFromAxisAngle(_v, s.tilt).multiply(_q);
      if (s.crystal) {
        const st = Math.sin(s.tilt);
        this.crystals.push(s.x, s.y + hh * 0.5 - 0.1, s.z, s.s, Math.max(0.05, (hh * 0.5) / s.s), st * Math.cos(s.yaw), 1, st * Math.sin(s.yaw), OV.crystal, 0, 0.3, 0, s.c, 1.3, 0.4, s.c2, 1, 1);
      } else this.rocks.push(s.x, s.y + hh * 0.5 - 0.15, s.z, s.s, Math.max(0.05, hh / (1.7 * s.s)), s.q, s.c);
    }
    L.length = n;
  }
}

/** set p's fixed axes to span the plane across direction (dx, dy, dz) */
export function axesAcross(p: Pt, dx: number, dy: number, dz: number) {
  const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
  let ax = -dz, ay = 0, az = dx; let al = Math.hypot(ax, az);
  if (al < 1e-3) { ax = 1; ay = 0; az = 0; al = 1; }
  ax /= al; az /= al;
  p.ux = ax; p.uy = ay; p.uz = az;
  p.wx = dy * az - dz * ay; p.wy = dz * ax - dx * az; p.wz = dx * ay - dy * ax;
}

export { PAL, WHITE, BLACK, type Pal };
