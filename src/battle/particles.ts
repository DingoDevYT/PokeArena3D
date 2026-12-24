import { Vector3, type Camera, type Object3D } from 'three/webgpu';
import { QuadBatch, SH } from './fx/quads';
import { cssRGB, type RGB } from './fx/style';

/* CPU-simulated, GPU-drawn particles and one-shot flat effects. Everything lands in instanced quad batches
   (src/battle/fx/quads.ts): GROUND (decals, rings and shockwaves on the floor, telegraphs) and AIR (everything else). AIR is
   two batches: the soft shapes (SOFT: glows, smoke, flames, powder, bands, pillars, swirls), which fade where they meet the
   scene and so read its depth, and every other shape, drawn just after them. A frame with no soft quad draws no soft batch,
   and so makes no depth copy (perf-audit P7).
   A particle is either a camera billboard, a velocity-stretched streak, a flat ground quad, a quad on two fixed axes
   (slash planes, rings facing along a shot) or a pillar (stands up, turns to face the camera). Per-frame visuals that
   are not simulated (reticles, glows round a projectile) are pushed straight into a batch with bill() / flat() /
   axes() between begin() and update(). No allocations in the per-frame paths. */

export { SH };
/** legacy names */
export const SHAPE = { glow: SH.glow, ring: SH.ring, star: SH.spark, smoke: SH.smoke, shard: SH.shard, slash: SH.crescent, bit: SH.bit, drop: SH.drop } as const;
export const MODE = { bill: 0, vel: 1, ground: 2, axes: 3, pillar: 4 } as const;
export const LAYER = { ground: 0, air: 1 } as const;

export class Pt {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  age = 0; life = 0.5; s0 = 0.3; s1 = 0.3; asp = 1; rot = 0; spin = 0; grav = 0; drag = 0; ease = 0;
  shape = 0; seed = 0; mode = 0; stretch = 0; aux = 0; fadeIn = 0; fadePow = 2; floor = 0.03;
  r = 1; g = 1; b = 1; r2 = 1; g2 = 1; b2 = 1; er = -1; eg = 0; eb = 0; add = 1; a = 1;
  ux = 1; uy = 0; uz = 0; wx = 0; wy = 1; wz = 0; // fixed axes (mode axes): unit U and V
  layer = 1; delay = 0;
  reset() {
    this.x = this.y = this.z = this.vx = this.vy = this.vz = 0; this.age = 0; this.life = 0.5; this.s0 = this.s1 = 0.3; this.asp = 1; this.rot = this.spin = 0;
    this.grav = this.drag = this.ease = 0; this.shape = 0; this.seed = Math.random() * 0.9; this.mode = 0; this.stretch = 0; this.aux = 0; this.fadeIn = 0; this.fadePow = 2; this.floor = 0.03;
    this.r = this.g = this.b = this.r2 = this.g2 = this.b2 = 1; this.er = -1; this.add = 1; this.a = 1;
    this.ux = 1; this.uy = 0; this.uz = 0; this.wx = 0; this.wy = 1; this.wz = 0; this.layer = 1; this.delay = 0;
    return this;
  }
  /** main + edge colour (intensity k multiplies both: > 1 for glowing additive bits) */
  col(c: RGB, c2: RGB = c, k = 1, k2 = k) { this.r = c[0] * k; this.g = c[1] * k; this.b = c[2] * k; this.r2 = c2[0] * k2; this.g2 = c2[1] * k2; this.b2 = c2[2] * k2; return this; }
  /** fade the main colour toward this one over life */
  toward(c: RGB, k = 1) { this.er = c[0] * k; this.eg = c[1] * k; this.eb = c[2] * k; return this; }
}

export type EmitOpts = Partial<Omit<Pt, 'col' | 'toward' | 'reset'>> & { col?: string | number | RGB; col2?: string | RGB; additive?: boolean; k?: number };

const R = new Vector3(), U = new Vector3(), F = new Vector3();
/** the shapes the soft batch draws (quads.ts quadMaterial(true) fades exactly these): shape id -> 1 */
const SOFT = new Uint8Array(64);
for (const s of [SH.glow, SH.smoke, SH.flame, SH.powder, SH.band, SH.pillar, SH.swirl]) SOFT[s] = 1;

export class Particles {
  readonly ground: QuadBatch;
  /** the air layer's hard-edged shapes */
  readonly air: QuadBatch;
  /** the air layer's soft shapes (SOFT), drawn just before air */
  readonly soft: QuadBatch;
  readonly list: Pt[] = [];
  private free: Pt[] = [];
  readonly cap: number;
  /** camera right / up / forward this frame (valid after begin) */
  readonly camR = R; readonly camU = U; readonly camF = F;
  readonly camPos = new Vector3();
  /** quality: 1 normal; emitters scale their counts by this when the pool runs hot */
  density = 1;

  constructor(parent: Object3D, cap = 2600) {
    this.cap = cap;
    this.ground = new QuadBatch(700, 4);
    this.soft = new QuadBatch(cap + 600, 40, true);
    this.air = new QuadBatch(cap + 600, 40.5);
    parent.add(this.ground.mesh, this.soft.mesh, this.air.mesh);
  }

  /** Start a frame: camera basis for billboards, empty batches. */
  begin(cam: Camera) {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    R.set(e[0], e[1], e[2]).normalize(); U.set(e[4], e[5], e[6]).normalize(); F.set(-e[8], -e[9], -e[10]).normalize();
    this.camPos.set(e[12], e[13], e[14]);
    this.ground.n = 0; this.air.n = 0; this.soft.n = 0;
    const load = this.list.length / this.cap;
    this.density = load > 0.85 ? 0.35 : load > 0.65 ? 0.65 : 1;
  }

  // ------------------------------------------------------------ immediate quads (this frame only)
  private batch(layer: number, shape: number) { return layer === 0 ? this.ground : SOFT[shape | 0] ? this.soft : this.air; }
  /** camera-facing quad; w, h half sizes; rot in screen space */
  bill(layer: number, x: number, y: number, z: number, w: number, h: number, rot: number, shape: number, t: number, aux: number, c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, seed = 0) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const ux = (R.x * cs + U.x * sn) * w, uy = (R.y * cs + U.y * sn) * w, uz = (R.z * cs + U.z * sn) * w;
    const vx = (-R.x * sn + U.x * cs) * h, vy = (-R.y * sn + U.y * cs) * h, vz = (-R.z * sn + U.z * cs) * h;
    return this.batch(layer, shape).push(x, y, z, ux, uy, uz, vx, vy, vz, shape + seed, t, aux, c[0] * k, c[1] * k, c[2] * k, add, c2[0] * k2, c2[1] * k2, c2[2] * k2, alpha);
  }
  /** flat on the floor (or any horizontal plane at y); rot = yaw of the quad's U axis */
  flat(layer: number, x: number, y: number, z: number, w: number, h: number, rot: number, shape: number, t: number, aux: number, c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, seed = 0) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    return this.batch(layer, shape).push(x, y, z, cs * w, 0, sn * w, sn * h, 0, -cs * h, shape + seed, t, aux, c[0] * k, c[1] * k, c[2] * k, add, c2[0] * k2, c2[1] * k2, c2[2] * k2, alpha);
  }
  /** on two given (already scaled) axes */
  axes(layer: number, x: number, y: number, z: number, ux: number, uy: number, uz: number, vx: number, vy: number, vz: number, shape: number, t: number, aux: number, c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, seed = 0) {
    return this.batch(layer, shape).push(x, y, z, ux, uy, uz, vx, vy, vz, shape + seed, t, aux, c[0] * k, c[1] * k, c[2] * k, add, c2[0] * k2, c2[1] * k2, c2[2] * k2, alpha);
  }
  /** upright quad standing on (x, y, z), turned to the camera: beams of light, lightning from the sky */
  pillar(layer: number, x: number, y: number, z: number, w: number, h: number, shape: number, t: number, aux: number, c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, seed = 0) {
    let rx = R.x, rz = R.z; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
    return this.batch(layer, shape).push(x, y + h, z, rx * w, 0, rz * w, 0, h, 0, shape + seed, t, aux, c[0] * k, c[1] * k, c[2] * k, add, c2[0] * k2, c2[1] * k2, c2[2] * k2, alpha);
  }
  /** a streak / bolt between two points, its flat side turned to the camera */
  line(layer: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, shape: number, t: number, c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, seed = 0) {
    const dx = (x1 - x0) / 2, dy = (y1 - y0) / 2, dz = (z1 - z0) / 2;
    // side = dir x view
    const vx0 = this.camPos.x - (x0 + dx), vy0 = this.camPos.y - (y0 + dy), vz0 = this.camPos.z - (z0 + dz);
    let sx = dy * vz0 - dz * vy0, sy = dz * vx0 - dx * vz0, sz = dx * vy0 - dy * vx0;
    const sl = Math.hypot(sx, sy, sz) || 1; sx = (sx / sl) * w; sy = (sy / sl) * w; sz = (sz / sl) * w;
    return this.batch(layer, shape).push(x0 + dx, y0 + dy, z0 + dz, dx, dy, dz, sx, sy, sz, shape + seed, t, 0, c[0] * k, c[1] * k, c[2] * k, add, c2[0] * k2, c2[1] * k2, c2[2] * k2, alpha);
  }

  // ------------------------------------------------------------ simulated particles
  /** A pooled particle with defaults (fill its fields), or null when the pool is full. */
  spawn(layer = 1): Pt | null {
    if (this.list.length >= this.cap) return null;
    const p = (this.free.pop() ?? new Pt()).reset();
    p.layer = layer;
    this.list.push(p);
    return p;
  }

  /** Object-style emit (allocates its options at the call site: keep it out of per-frame loops). */
  emit(o: EmitOpts) {
    const p = this.spawn(o.layer ?? 1);
    if (!p) return null;
    for (const key in o) { if (key === 'col' || key === 'col2' || key === 'additive' || key === 'k') continue; (p as unknown as Record<string, number>)[key] = (o as Record<string, number>)[key]; }
    const k = o.k ?? (o.additive === false ? 1 : 1.8);
    if (o.col !== undefined) { const c = toRGB(o.col), c2 = o.col2 !== undefined ? toRGB(o.col2) : c; p.col(c, c2, k); }
    if (o.additive === false) p.add = 0;
    return p;
  }

  /** A burst of n particles from a point, flung outward. */
  burst(x: number, y: number, z: number, n: number, o: { col: string | number | RGB; col2?: string | RGB; k?: number; speed?: number; up?: number; size?: number; life?: number; shape?: number; grav?: number; additive?: boolean; spread?: number; drag?: number; grow?: number; dir?: [number, number, number]; mode?: number; stretch?: number; layer?: number }) {
    const c = toRGB(o.col), c2 = o.col2 !== undefined ? toRGB(o.col2) : c, k = o.k ?? (o.additive === false ? 1 : 1.8);
    n = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < n; i++) {
      const p = this.spawn(o.layer ?? 1); if (!p) return;
      const a = Math.random() * Math.PI * 2, e = (Math.random() * 2 - 1) * (o.spread ?? 1), s = (o.speed ?? 3) * (0.4 + Math.random() * 0.8);
      let vx = Math.cos(a) * Math.cos(e) * s, vy = Math.abs(Math.sin(e)) * s + (o.up ?? 0), vz = Math.sin(a) * Math.cos(e) * s;
      if (o.dir) { vx = vx * 0.45 + o.dir[0] * s; vy = vy * 0.45 + o.dir[1] * s; vz = vz * 0.45 + o.dir[2] * s; }
      const sz = (o.size ?? 0.25) * (0.6 + Math.random() * 0.8);
      p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.col(c, c2, k);
      p.life = (o.life ?? 0.5) * (0.6 + Math.random() * 0.7); p.s0 = sz; p.s1 = sz * (o.grow ?? 0.2); p.shape = o.shape ?? SH.glow;
      p.grav = o.grav ?? 0; p.drag = o.drag ?? 2; p.rot = Math.random() * 6.28; p.spin = (Math.random() - 0.5) * 6;
      if (o.additive === false) p.add = 0;
      if (o.mode !== undefined) { p.mode = o.mode; p.stretch = o.stretch ?? 0.06; }
    }
  }

  /** Simulate and append every live particle to its batch, then upload. Call once per frame after the immediates. */
  update(dt: number) {
    const L = this.list;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (p.delay > 0) { p.delay -= dt; L[n++] = p; continue; }
      p.age += dt;
      if (p.age >= p.life) { this.free.push(p); continue; }
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      if (p.grav > 0 && p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5; }
      L[n++] = p;
      this.write(p);
    }
    L.length = n;
    this.ground.flush(); this.soft.flush(); this.air.flush();
  }

  private write(p: Pt) {
    const t = p.age / p.life;
    const te = p.ease ? 1 - (1 - t) ** 3 : t;
    const s = p.s0 + (p.s1 - p.s0) * te;
    const fade = (p.fadeIn > 0 ? Math.min(1, p.age / p.fadeIn) : 1) * (1 - t ** p.fadePow);
    let r = p.r, g = p.g, b = p.b;
    if (p.er >= 0) { const k = t; r += (p.er - r) * k; g += (p.eg - g) * k; b += (p.eb - b) * k; }
    const B = this.batch(p.layer, p.shape);
    const shape = p.shape + p.seed;
    switch (p.mode) {
      case 0: { // billboard
        const cs = Math.cos(p.rot) * s, sn = Math.sin(p.rot) * s, h = p.asp;
        B.push(p.x, p.y, p.z, R.x * cs + U.x * sn, R.y * cs + U.y * sn, R.z * cs + U.z * sn,
          (-R.x * sn + U.x * cs) * h, (-R.y * sn + U.y * cs) * h, (-R.z * sn + U.z * cs) * h, shape, t, p.aux, r, g, b, p.add, p.r2, p.g2, p.b2, p.a * fade);
        break;
      }
      case 1: { // stretched along the screen-space velocity, head at the particle
        const vr = p.vx * R.x + p.vy * R.y + p.vz * R.z, vu = p.vx * U.x + p.vy * U.y + p.vz * U.z;
        const sp = Math.hypot(vr, vu) || 1e-4, L = 1 + sp * p.stretch, cx = vr / sp, cy = vu / sp;
        const ux = (R.x * cx + U.x * cy) * s * L, uy = (R.y * cx + U.y * cy) * s * L, uz = (R.z * cx + U.z * cy) * s * L;
        const h = s * p.asp;
        B.push(p.x - ux + (ux / L), p.y - uy + (uy / L), p.z - uz + (uz / L), ux, uy, uz,
          (-R.x * cy + U.x * cx) * h, (-R.y * cy + U.y * cx) * h, (-R.z * cy + U.z * cx) * h, shape, t, p.aux, r, g, b, p.add, p.r2, p.g2, p.b2, p.a * fade);
        break;
      }
      case 2: { // flat on the ground plane
        const cs = Math.cos(p.rot) * s, sn = Math.sin(p.rot) * s, h = p.asp;
        B.push(p.x, p.y, p.z, cs, 0, sn, sn * h, 0, -cs * h, shape, t, p.aux, r, g, b, p.add, p.r2, p.g2, p.b2, p.a * fade);
        break;
      }
      case 3: { // fixed axes
        const h = s * p.asp;
        B.push(p.x, p.y, p.z, p.ux * s, p.uy * s, p.uz * s, p.wx * h, p.wy * h, p.wz * h, shape, t, p.aux, r, g, b, p.add, p.r2, p.g2, p.b2, p.a * fade);
        break;
      }
      default: { // pillar: s = width, asp = height / width
        let rx = R.x, rz = R.z; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
        const h = s * p.asp;
        B.push(p.x, p.y + h, p.z, rx * s, 0, rz * s, 0, h, 0, shape, t, p.aux, r, g, b, p.add, p.r2, p.g2, p.b2, p.a * fade);
      }
    }
  }
}

function toRGB(c: string | number | RGB): RGB {
  if (Array.isArray(c)) return c as RGB;
  if (typeof c === 'number') return cssRGB('#' + c.toString(16).padStart(6, '0'));
  return cssRGB(c);
}
