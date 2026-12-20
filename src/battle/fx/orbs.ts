import {
  BufferGeometry, Color, CustomBlending, DodecahedronGeometry, DynamicDrawUsage, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshBasicNodeMaterial, MeshToonNodeMaterial, OctahedronGeometry, OneFactor, OneMinusSrcAlphaFactor, Quaternion, Vector3, type BufferGeometry as BG, type Object3D,
} from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, dot, float, floor, fract, max, min, mix, mx_noise_float, normalWorld, normalize, positionWorld, pow, sin, smoothstep, time, vec3, vec4 } from 'three/tsl';
import { toonRamp } from '../../engine/toon';
import type { RGB } from './style';

/* 3D volumes, instanced: one draw call per batch however many are live.
   OrbBatch   - spheres with a per-instance look (energy ball, fireball, water orb, shadow ball, goo, shield bubble,
                explosion dome, dash aura...), fresnel-banded in toon steps; premultiplied like the quads.
   CrystalBatch - the same material on faceted shards (ice).
   RockBatch  - cel-shaded, ink-outlined rock chunks (projectiles, Stone Edge spikes, Stealth Rock, quake debris),
                with a little rigid-body sim for flying debris. */

export const OV = { energy: 0, fire: 1, water: 2, dark: 3, elec: 4, shield: 5, goo: 6, crystal: 7, dome: 8, aura: 9 } as const;

let orbMat: MeshBasicNodeMaterial | undefined;
function orbMaterial() {
  if (orbMat) return orbMat;
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
  const oC = attribute('oC', 'vec4'), oD = attribute('oD', 'vec4'), oM = attribute('oM', 'vec4');
  const lp = attribute('position', 'vec3');
  m.colorNode = Fn(() => {
    const v = oM.x, t = oM.y, seed = oM.z, aux = oM.w, add = oC.w, A = oD.w;
    // colour bands held under the tone mapper's shoulder (saturated); the core keeps the HDR
    const r1 = oC.rgb, r2 = oD.rgb, pk1 = max(max(r1.r, r1.g), r1.b), pk2 = max(max(r2.r, r2.g), r2.b);
    const c1 = r1.mul(min(float(1), float(0.72).div(pk1.max(0.001)))), c2 = r2.mul(min(float(1), float(0.62).div(pk2.max(0.001))));
    const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(normalWorld);
    const ndv = abs(dot(N, V)), fres = float(1).sub(ndv);
    const core = mix(r1, vec3(pk1, pk1, pk1), 0.8).mul(1.35);
    const rgb = vec3(0, 0, 0).toVar(), alpha = float(0).toVar();
    const is = (n: number) => v.lessThan(n + 0.5);
    If(is(OV.energy), () => {
      const n = mx_noise_float(lp.mul(2.4).add(vec3(seed.mul(9), time.mul(-2.2), 0)));
      const g = ndv.mul(1.05).add(n.mul(0.2));
      const b1 = smoothstep(0.3, 0.36, g), b2 = smoothstep(0.7, 0.76, g);
      rgb.assign(mix(mix(c2, c1, b1), core, b2));
    }).ElseIf(is(OV.fire), () => {
      const n = mx_noise_float(lp.mul(2.8).add(vec3(seed.mul(7), time.mul(-4.5), time.mul(0.7))));
      const g = ndv.mul(0.95).add(n.mul(0.38)).add(lp.y.mul(-0.08));
      const cover = smoothstep(0.08, 0.14, g);
      const b1 = smoothstep(0.34, 0.4, g), b2 = smoothstep(0.66, 0.72, g);
      rgb.assign(mix(mix(c2, c1, b1), core, b2).mul(cover));
    }).ElseIf(is(OV.water), () => {
      const n = mx_noise_float(lp.mul(3).add(vec3(time.mul(1.5), seed.mul(5), time.mul(-1.1))));
      const rim = smoothstep(0.58, 0.66, fres.add(n.mul(0.18)));
      const spec = pow(max(dot(N, normalize(vec3(0.35, 0.85, 0.4))), 0), 28).mul(2.5);
      const body = mix(c2, c1, smoothstep(0.35, 0.42, ndv.add(n.mul(0.15))));
      const a = float(0.7).add(rim.mul(0.25));
      rgb.assign(mix(body, vec3(1.25, 1.3, 1.35), rim).mul(a).add(vec3(spec, spec, spec)));
      alpha.assign(a);
    }).ElseIf(is(OV.dark), () => {
      const n = mx_noise_float(lp.mul(2.6).add(vec3(seed.mul(11), time.mul(1.6), time.mul(-0.9))));
      const rim = smoothstep(0.5, 0.58, fres.add(n.mul(0.32)));
      const inner = smoothstep(0.55, 0.6, ndv.add(n.mul(0.25))).mul(0.25);
      const a = float(0.9).mul(float(1).sub(rim.mul(0.5)));
      rgb.assign(c2.mul(a).mul(float(1).sub(rim)).add(c1.mul(rim.add(inner)).mul(1.5)));
      alpha.assign(a);
    }).ElseIf(is(OV.elec), () => {
      const st = floor(time.mul(16));
      const n = mx_noise_float(lp.mul(3.2).add(vec3(st.mul(1.7), seed.mul(13), st.mul(0.9))));
      const line = smoothstep(0.1, 0.03, abs(n));
      const g = ndv.mul(1.05).add(line.mul(0.5));
      rgb.assign(mix(mix(c2, c1, smoothstep(0.3, 0.36, g)), core, smoothstep(0.72, 0.78, g)).add(core.mul(line).mul(0.6)));
    }).ElseIf(is(OV.shield), () => {
      const q = lp.mul(7.5);
      const gl = abs(sin(q.x)).min(abs(sin(q.x.mul(0.5).add(q.y.mul(0.866))))).min(abs(sin(q.x.mul(0.5).sub(q.y.mul(0.866))))).min(abs(sin(q.z.mul(1.2))).add(0.12));
      const grid = smoothstep(0.16, 0.06, gl);
      const rim = smoothstep(0.45, 0.95, fres);
      const k = grid.mul(0.45).add(rim).add(aux.mul(0.8)).mul(float(0.55).add(sin(time.mul(6)).mul(0.08)));
      rgb.assign(mix(c1, core, rim.mul(rim)).mul(k));
    }).ElseIf(is(OV.goo), () => {
      const n = mx_noise_float(lp.mul(2.2).add(vec3(seed.mul(5), time.mul(-1.4), 0)));
      const g = ndv.add(n.mul(0.25));
      const spec = smoothstep(0.82, 0.9, dot(N, normalize(vec3(0.3, 0.9, 0.35))).add(n.mul(0.05)));
      const body = mix(c2, c1, smoothstep(0.42, 0.48, g));
      rgb.assign(mix(body, vec3(1, 1, 1), spec.mul(0.85)).mul(0.95));
      alpha.assign(0.95);
    }).ElseIf(is(OV.crystal), () => {
      const L = dot(N, normalize(vec3(0.4, 0.85, 0.3)));
      const facet = smoothstep(0.1, 0.16, L).mul(0.5).add(smoothstep(0.62, 0.68, L).mul(0.5));
      const edge = smoothstep(0.62, 0.7, fres);
      const body = mix(c2, c1, facet);
      const a = float(0.72).add(edge.mul(0.2));
      rgb.assign(mix(body, core, edge).mul(a).add(core.mul(smoothstep(0.9, 0.95, L)).mul(0.6)));
      alpha.assign(a);
    }).ElseIf(is(OV.dome), () => {
      const n = mx_noise_float(lp.mul(3).add(vec3(seed.mul(9), time.mul(-1.5), 0))).mul(0.5).add(0.5);
      const g = fres.add(n.mul(0.3));
      const cover = smoothstep(t.mul(0.85), t.mul(0.85).add(0.08), n);
      rgb.assign(mix(mix(c2, c1, smoothstep(0.45, 0.52, g)), core, smoothstep(0.8, 0.86, g)).mul(cover).mul(smoothstep(0.15, 0.4, g)));
    }).Else(() => { // aura: hollow flame / speed sheath, flowing back along the local +z axis
      const n = mx_noise_float(lp.mul(vec3(2.4, 2.4, 1.4)).add(vec3(seed.mul(9), 0, time.mul(4.5))));
      const g = fres.mul(1.15).add(n.mul(0.42)).add(lp.z.mul(-0.12));
      const cover = smoothstep(0.42, 0.48, g);
      rgb.assign(mix(mix(c2, c1, smoothstep(0.62, 0.68, g)), core, smoothstep(0.88, 0.94, g)).mul(cover));
    });
    void add; void fract;
    return vec4(rgb.mul(A), alpha.mul(A));
  })();
  orbMat = m;
  return m;
}

const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), _p = new Vector3(), _c = new Color();
const UPV = new Vector3(0, 1, 0);

class InstBatch {
  readonly mesh: InstancedMesh;
  n = 0;
  private C: Float32Array; private D: Float32Array; private M: Float32Array; private mat: Float32Array;
  private attrs: InstancedBufferAttribute[];
  constructor(geo: BG, readonly cap: number, renderOrder: number) {
    const mk = () => new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    const a = this.attrs = [mk(), mk(), mk()];
    geo.setAttribute('oC', a[0]); geo.setAttribute('oD', a[1]); geo.setAttribute('oM', a[2]);
    [this.C, this.D, this.M] = a.map((x) => x.array as Float32Array);
    this.mesh = new InstancedMesh(geo, orbMaterial(), cap);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mat = this.mesh.instanceMatrix.array as Float32Array;
    this.mesh.frustumCulled = false; this.mesh.renderOrder = renderOrder; this.mesh.count = 0;
  }
  /** Sphere at (x, y, z): radius r, stretched by `len` along direction (dx, dy, dz) (any length; 0 = none). */
  push(x: number, y: number, z: number, r: number, len: number, dx: number, dy: number, dz: number, variant: number, t: number, seed: number, aux: number,
    c: RGB, k: number, add: number, c2: RGB, k2: number, alpha: number, wide = 1) {
    if (this.n >= this.cap || alpha <= 0.002 || r <= 0) return false;
    const i = this.n++, o = i * 16, e = this.mat;
    // basis: Z along the direction, X and Y across
    let zl = Math.hypot(dx, dy, dz);
    let zx = 0, zy = 0, zz = 1;
    if (zl > 1e-5) { zx = dx / zl; zy = dy / zl; zz = dz / zl; } else zl = 0;
    let xx = zz, xy = 0, xz = -zx; // up x z
    if (Math.abs(zy) > 0.98) { xx = 1; xy = 0; xz = 0; }
    const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const sw = r * wide, sz = r * (zl > 0 ? len : 1);
    e[o] = xx * sw; e[o + 1] = xy * sw; e[o + 2] = xz * sw; e[o + 3] = 0;
    e[o + 4] = yx * r; e[o + 5] = yy * r; e[o + 6] = yz * r; e[o + 7] = 0;
    e[o + 8] = zx * sz; e[o + 9] = zy * sz; e[o + 10] = zz * sz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    const q = i * 4;
    this.C[q] = c[0] * k; this.C[q + 1] = c[1] * k; this.C[q + 2] = c[2] * k; this.C[q + 3] = add;
    this.D[q] = c2[0] * k2; this.D[q + 1] = c2[1] * k2; this.D[q + 2] = c2[2] * k2; this.D[q + 3] = alpha;
    this.M[q] = variant; this.M[q + 1] = t; this.M[q + 2] = seed; this.M[q + 3] = aux;
    return true;
  }
  /** Upload this frame's instances and start the next frame empty. */
  flush() {
    const n = this.n; this.mesh.count = n; this.n = 0;
    if (!n) return;
    const im = this.mesh.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}

export class OrbBatch extends InstBatch {
  constructor(cap = 96) { super(new IcosahedronGeometry(1, 3), cap, 22); }
}
export class CrystalBatch extends InstBatch {
  constructor(cap = 80) {
    const g = new OctahedronGeometry(1, 0); g.computeVertexNormals(); // polyhedra are non-indexed: flat facets
    super(g as BufferGeometry, cap, 21);
  }
}

// ---------------------------------------------------------------- rocks
interface Chunk { x: number; y: number; z: number; vx: number; vy: number; vz: number; q: Quaternion; wx: number; wy: number; wz: number; s: number; sy: number; life: number; age: number; grav: number; r: number; g: number; b: number }

export class RockBatch {
  readonly mesh: InstancedMesh;
  n = 0;
  private chunks: Chunk[] = [];
  private free: Chunk[] = [];
  constructor(parent: Object3D, readonly cap = 96) {
    const g0 = new DodecahedronGeometry(1, 0);
    const pos = g0.attributes.position as unknown as { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number; setXYZ(i: number, x: number, y: number, z: number): void };
    // jitter shared corners the same way so the rock stays closed: hash on the rounded position
    const jit = (x: number, y: number, z: number) => { const h = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5; return 0.78 + (h - Math.floor(h)) * 0.4; };
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = jit(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)); pos.setXYZ(i, x * k, y * k * 0.85, z * k); }
    const geo = g0; geo.computeVertexNormals();
    const mat = new MeshToonNodeMaterial({ color: 0xffffff, gradientMap: toonRamp() });
    this.mesh = new InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, _c.set(0x998877));
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    parent.add(this.mesh);
  }
  /** A rock this frame: at (x, y, z), size s, height stretch sy, rotation q, colour (linear rgb). */
  push(x: number, y: number, z: number, s: number, sy: number, q: Quaternion, c: RGB) {
    if (this.n >= this.cap) return;
    _m.compose(_p.set(x, y, z), q, _s.set(s, s * sy, s));
    this.mesh.setMatrixAt(this.n, _m);
    this.mesh.setColorAt(this.n, _c.setRGB(c[0], c[1], c[2]));
    this.n++;
  }
  /** Debris: a chunk flung with gravity, bouncing, spinning, shrinking away at the end of its life. */
  fling(x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, life: number, c: RGB, grav = 14) {
    if (this.chunks.length >= this.cap * 0.75) return;
    const k = this.free.pop() ?? { q: new Quaternion() } as Chunk;
    Object.assign(k, { x, y, z, vx, vy, vz, wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 14, wz: (Math.random() - 0.5) * 14, s, sy: 0.7 + Math.random() * 0.5, life, age: 0, grav, r: c[0], g: c[1], b: c[2] });
    k.q.setFromAxisAngle(UPV, Math.random() * 6.28);
    this.chunks.push(k);
  }
  private tq = new Quaternion(); private tv = new Vector3();
  update(dt: number) {
    const L = this.chunks; let n = 0;
    for (const k of L) {
      k.age += dt;
      if (k.age >= k.life) { this.free.push(k); continue; }
      k.vy -= k.grav * dt; k.x += k.vx * dt; k.y += k.vy * dt; k.z += k.vz * dt;
      const fl = k.s * 0.5;
      if (k.y < fl) { k.y = fl; if (k.vy < 0) k.vy *= -0.35; k.vx *= 0.7; k.vz *= 0.7; k.wx *= 0.6; k.wy *= 0.6; k.wz *= 0.6; }
      const w = Math.hypot(k.wx, k.wy, k.wz);
      if (w > 1e-3) { this.tq.setFromAxisAngle(this.tv.set(k.wx / w, k.wy / w, k.wz / w), w * dt); k.q.premultiply(this.tq); }
      const shrink = Math.min(1, (k.life - k.age) / 0.35);
      L[n++] = k;
      if (this.n < this.cap) { _m.compose(_p.set(k.x, k.y, k.z), k.q, _s.set(k.s * shrink, k.s * k.sy * shrink, k.s * shrink)); this.mesh.setMatrixAt(this.n, _m); this.mesh.setColorAt(this.n, _c.setRGB(k.r, k.g, k.b)); this.n++; }
    }
    L.length = n;
  }
  flush() {
    const n = this.n; this.mesh.count = n; this.n = 0;
    if (!n) return;
    const im = this.mesh.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true;
    const ic = this.mesh.instanceColor!; ic.clearUpdateRanges(); ic.addUpdateRange(0, n * 3); ic.needsUpdate = true;
  }
}
