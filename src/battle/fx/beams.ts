import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Object3D } from 'three/webgpu';
import { Fn, If, abs, cameraPosition, cos, dot, float, floor, fract, max, min, mix, mx_noise_float, normalWorld, normalize, positionWorld, sin, smoothstep, time, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { RGB } from './style';

/* Meshes whose shape changes every frame, pooled so their materials (and shader pipelines) are built once:
   LaserRig - a tube along a channelled laser's bending path; one draw call per live laser. The tube is shaded by
              how directly each point faces the camera, so the middle line is the white-hot core and the silhouette
              the coloured sheath from any angle (even looking straight down the beam); a per-style pattern flows
              along it (fire licks, water churn and foam, ice facets, energy dashes, travelling rings).
   WaveRig  - a curling wall for rolling waves (water, dark pulse, icy / fairy wind).
   SweepRig - the full-arena walls of Surf / Heat Wave / Sludge Wave. */

const blendPremul = (m: MeshBasicNodeMaterial) => {
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
};
type U<T> = { value: T };

export const LS = { water: 0, fire: 1, elec: 2, ice: 3, big: 4, ringed: 5, aurora: 6 } as const;

// ---------------------------------------------------------------- lasers
export const SEG = 128, RING = 12;
const RC = Float32Array.from({ length: RING }, (_, j) => Math.cos((j / RING) * Math.PI * 2)), RS = Float32Array.from({ length: RING }, (_, j) => Math.sin((j / RING) * Math.PI * 2));
export class LaserRig {
  readonly mesh: Mesh;
  readonly pos: Float32Array; readonly nrm: Float32Array;
  readonly u = {
    main: uniform(new Color()), edge: uniform(new Color()), core: uniform(new Color()), alt: uniform(new Color()),
    style: uniform(0), len: uniform(10), k: uniform(1), seed: uniform(0),
  };
  busy: object | null = null;
  constructor(parent: Object3D) {
    const geo = new BufferGeometry();
    const nv = (SEG + 1) * RING;
    this.pos = new Float32Array(nv * 3); this.nrm = new Float32Array(nv * 3);
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('normal', new BufferAttribute(this.nrm, 3).setUsage(DynamicDrawUsage));
    const uvA = new Float32Array(nv * 2);
    for (let i = 0; i <= SEG; i++) for (let j = 0; j < RING; j++) { uvA[(i * RING + j) * 2] = i / SEG; uvA[(i * RING + j) * 2 + 1] = j / RING; }
    geo.setAttribute('uv', new BufferAttribute(uvA, 2));
    const idx: number[] = [];
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + ((j + 1) % RING), c = a + RING, d = b + RING; idx.push(a, c, b, b, c, d); }
    geo.setIndex(idx);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
    blendPremul(m);
    const u = this.u;
    m.colorNode = Fn(() => {
      const along = uv().x.mul(u.len), ang = uv().y.mul(Math.PI * 2), ca = cos(ang), sa = sin(ang);
      const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(normalWorld);
      const ndv = abs(dot(N, V));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sat = (c: any, lim: number) => c.mul(min(float(1), float(lim).div(max(max(c.r, c.g), c.b).max(0.001))));
      const c1 = sat(vec3(u.main as never), 0.72), c2 = sat(vec3(u.edge as never), 0.6), core = vec3(u.core as never), alt = sat(vec3(u.alt as never), 0.8);
      const rgb = vec3(0, 0, 0).toVar(), alpha = float(0).toVar();
      const st = u.style;
      If(st.lessThan(0.5), () => { // water: churning body, white foam streaks, partly opaque
        const n = mx_noise_float(vec3(along.mul(0.9).sub(time.mul(9)), ca.mul(1.3), sa.mul(1.3).add(u.seed)));
        const foam = smoothstep(0.42, 0.5, mx_noise_float(vec3(along.mul(2.2).sub(time.mul(16)), ca.mul(2.4), sa.mul(2.4))));
        const g = ndv.mul(0.95).add(n.mul(0.3));
        const body = mix(mix(c2, c1, smoothstep(0.3, 0.36, g)), core, smoothstep(0.78, 0.84, g));
        const a = smoothstep(0.02, 0.12, g).mul(0.82);
        rgb.assign(mix(body, vec3(1.3, 1.35, 1.4), foam.mul(0.8)).mul(a));
        alpha.assign(a.mul(0.85));
      }).ElseIf(st.lessThan(1.5), () => { // fire: licks eat the silhouette, hot core
        const n = mx_noise_float(vec3(along.mul(0.85).sub(time.mul(8)), ca.mul(1.2), sa.mul(1.2).add(time.mul(2))));
        const g = ndv.mul(1.0).add(n.mul(0.45));
        const cover = smoothstep(0.1, 0.16, g);
        // four toon bands: red rim, orange, yellow, white-hot thread
        const c = mix(mix(c2, c1, smoothstep(0.28, 0.34, g)), alt, smoothstep(0.66, 0.72, g));
        rgb.assign(mix(c, core, smoothstep(1.1, 1.16, g)).mul(cover));
      }).ElseIf(st.lessThan(2.5), () => { // electric: thin charged sheath, crackle; the bolts are drawn as quads
        const s2 = floor(time.mul(18));
        const n = mx_noise_float(vec3(along.mul(0.7).add(s2.mul(3.1)), ca.mul(1.5), sa.mul(1.5)));
        const line = smoothstep(0.09, 0.02, abs(n));
        const g = ndv.mul(0.75).add(line.mul(0.6));
        rgb.assign(mix(c2.mul(0.5), c1, smoothstep(0.4, 0.5, g)).mul(smoothstep(0.2, 0.5, g)).mul(0.45).add(core.mul(line).mul(0.5)));
      }).ElseIf(st.lessThan(3.5), () => { // ice: faceted crystal bands, glints
        const fac = fract(along.mul(1.6).add(ang.mul(0.32)).sub(time.mul(1.5)));
        const step3 = floor(fac.mul(3)).div(3);
        const g = ndv.mul(0.85).add(step3.mul(0.22));
        const glint = smoothstep(0.93, 0.97, fract(along.mul(0.7).sub(ang.mul(0.16)).add(time.mul(0.8)))).mul(ndv);
        const body = mix(mix(c2, c1, smoothstep(0.34, 0.4, g)), core, smoothstep(0.74, 0.8, g));
        const a = smoothstep(0.05, 0.15, g).mul(0.55);
        rgb.assign(body.mul(a.add(0.35)).add(core.mul(glint)));
        alpha.assign(a);
      }).ElseIf(st.lessThan(4.5), () => { // big beam (solar / hyper / meteor / frenzy): white-hot core, racing energy dashes
        const n = mx_noise_float(vec3(along.mul(0.5).sub(time.mul(14)), ca.mul(1.1), sa.mul(1.1)));
        const dash = smoothstep(0.35, 0.5, mx_noise_float(vec3(along.mul(0.35).sub(time.mul(26)), ca.mul(3), sa.mul(3))));
        const g = ndv.mul(1.1).add(n.mul(0.15)).add(dash.mul(0.25));
        rgb.assign(mix(mix(c2, c1, smoothstep(0.3, 0.36, g)), core, smoothstep(0.98, 1.04, g)).mul(smoothstep(0.04, 0.12, g)));
      }).ElseIf(st.lessThan(5.5), () => { // ringed (psybeam / signal / steel): rings travel up the beam, colours cycling
        const ph = along.mul(1.6).sub(time.mul(14));
        const ring = smoothstep(0.72, 0.86, sin(ph).mul(0.5).add(0.5));
        const pick = fract(floor(ph.div(Math.PI * 2)).mul(0.37));
        const rc = mix(c1, alt, smoothstep(0.45, 0.55, pick));
        const g = ndv.mul(1.0);
        const body = mix(mix(c2, c1, smoothstep(0.32, 0.38, g)), core, smoothstep(0.75, 0.8, g)).mul(0.75);
        rgb.assign(mix(body, rc.mul(1.6), ring.mul(smoothstep(0.1, 0.4, ndv))).mul(smoothstep(0.02, 0.1, g)));
      }).Else(() => { // aurora: rainbow bands
        const h = fract(along.mul(0.18).add(ang.mul(0.08)).sub(time.mul(0.6)));
        const rainbow = vec3(cos(h.mul(6.283)).mul(0.5).add(0.5), cos(h.mul(6.283).sub(2.09)).mul(0.5).add(0.5), cos(h.mul(6.283).sub(4.19)).mul(0.5).add(0.5)).mul(1.6);
        const g = ndv;
        const body = mix(mix(c2, rainbow, smoothstep(0.3, 0.36, g)), core, smoothstep(0.78, 0.84, g));
        const a = smoothstep(0.04, 0.14, g).mul(0.4);
        rgb.assign(body.mul(a.add(0.5)));
        alpha.assign(a);
      });
      return vec4(rgb.mul(u.k), alpha.mul(u.k));
    })();
    this.mesh = new Mesh(geo, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 24; this.mesh.visible = false;
    parent.add(this.mesh);
  }
  set(main: RGB, edge: RGB, core: RGB, alt: RGB, style: number, k: number) {
    const u = this.u;
    u.main.value.setRGB(main[0], main[1], main[2]); u.edge.value.setRGB(edge[0], edge[1], edge[2]); u.core.value.setRGB(core[0], core[1], core[2]); u.alt.value.setRGB(alt[0], alt[1], alt[2]);
    u.style.value = style; u.k.value = k;
  }
  /** Rebuild the tube along n points (xs, ys, zs) with radius rad(i) (already in the arrays). */
  build(px: Float32Array, py: Float32Array, pz: Float32Array, rad: Float32Array, n: number) {
    const P = this.pos, Nn = this.nrm;
    for (let i = 0; i <= SEG; i++) {
      const fi = (i / SEG) * (n - 1), i0 = Math.min(n - 2, Math.floor(fi)), f = fi - i0;
      const x = px[i0] + (px[i0 + 1] - px[i0]) * f, y = py[i0] + (py[i0 + 1] - py[i0]) * f, z = pz[i0] + (pz[i0 + 1] - pz[i0]) * f;
      const r = rad[i0] + (rad[i0 + 1] - rad[i0]) * f;
      let dx = px[i0 + 1] - px[i0], dy = py[i0 + 1] - py[i0], dz = pz[i0 + 1] - pz[i0];
      const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      // side = dir x up, up2 = side x dir
      let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
      const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
      for (let j = 0; j < RING; j++) {
        const cs = RC[j], sn = RS[j], o = (i * RING + j) * 3;
        const nx = sx * cs + ux * sn, ny = uy * sn, nz = sz * cs + uz * sn;
        P[o] = x + nx * r; P[o + 1] = y + ny * r; P[o + 2] = z + nz * r;
        Nn[o] = nx; Nn[o + 1] = ny; Nn[o + 2] = nz;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- rolling waves
export const WS = { water: 0, dark: 1, ice: 2, wind: 3, fire: 4, elec: 5 } as const;
export const WN = 28, WM = 7;
export class WaveRig {
  readonly mesh: Mesh;
  readonly pos: Float32Array;
  readonly u = { main: uniform(new Color()), edge: uniform(new Color()), core: uniform(new Color()), style: uniform(0), k: uniform(1), seed: uniform(0) };
  busy: object | null = null;
  constructor(parent: Object3D) {
    const geo = new BufferGeometry();
    const nv = (WN + 1) * (WM + 1);
    this.pos = new Float32Array(nv * 3);
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    const uvA = new Float32Array(nv * 2);
    for (let j = 0; j <= WM; j++) for (let i = 0; i <= WN; i++) { const o = (j * (WN + 1) + i) * 2; uvA[o] = i / WN; uvA[o + 1] = j / WM; }
    geo.setAttribute('uv', new BufferAttribute(uvA, 2));
    const idx: number[] = [];
    for (let j = 0; j < WM; j++) for (let i = 0; i < WN; i++) { const a = j * (WN + 1) + i, b = a + 1, c = a + WN + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    geo.setIndex(idx);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
    blendPremul(m);
    const u = this.u;
    m.colorNode = Fn(() => {
      const x = uv().x, y = uv().y;
      const ends = smoothstep(0, 0.1, x).mul(smoothstep(1, 0.9, x));
      const c1 = vec3(u.main as never), c2 = vec3(u.edge as never), core = vec3(u.core as never);
      const rgb = vec3(0, 0, 0).toVar(), alpha = float(0).toVar();
      If(u.style.lessThan(0.5), () => { // water: deep base, body, white foam crest
        const n = mx_noise_float(vec3(x.mul(9).add(u.seed), y.mul(3).sub(time.mul(2.5)), time.mul(0.8)));
        const g = y.add(n.mul(0.14));
        const body = mix(mix(c2, c1, smoothstep(0.28, 0.34, g)), vec3(1.15, 1.2, 1.25), smoothstep(0.8, 0.86, g));
        const streak = smoothstep(0.5, 0.56, mx_noise_float(vec3(x.mul(22), y.mul(2).sub(time.mul(4)), u.seed))).mul(smoothstep(0.4, 0.7, y)).mul(0.6);
        const a = ends.mul(smoothstep(1.0, 0.9, g)).mul(0.88);
        rgb.assign(mix(body, vec3(1.2, 1.25, 1.3), streak).mul(a));
        alpha.assign(a);
      }).ElseIf(u.style.lessThan(1.5), () => { // dark pulse: shadowy wall, glowing ring lines
        const n = mx_noise_float(vec3(x.mul(7).add(u.seed), y.mul(2.5).sub(time.mul(1.5)), time));
        const rings = smoothstep(0.82, 0.92, sin(y.mul(16).add(n.mul(2)).sub(time.mul(10))).mul(0.5).add(0.5));
        const a = ends.mul(smoothstep(1.0, 0.7, y.add(n.mul(0.15)))).mul(0.8);
        rgb.assign(c2.mul(a).add(c1.mul(rings.mul(1.8)).mul(ends)).add(core.mul(smoothstep(0.85, 0.95, y.add(n.mul(0.1))).mul(ends).mul(0.6))));
        alpha.assign(a.mul(float(1).sub(rings.mul(0.5))));
      }).ElseIf(u.style.lessThan(3.5), () => { // ice / wind: translucent swirling streaks
        const n = mx_noise_float(vec3(x.mul(6).sub(time.mul(2)), y.mul(4).sub(time.mul(5)), u.seed));
        const streak = smoothstep(0.25, 0.4, n);
        const g = streak.mul(0.6).add(y.mul(0.4));
        const a = ends.mul(smoothstep(1.0, 0.75, y)).mul(streak.mul(0.45).add(0.1));
        rgb.assign(mix(c2, c1, smoothstep(0.3, 0.4, g)).mul(a).add(core.mul(streak.mul(ends).mul(0.5))));
        alpha.assign(a.mul(0.5));
      }).Else(() => { // fire / electric energy wall
        const n = mx_noise_float(vec3(x.mul(8).add(u.seed), y.mul(3).sub(time.mul(5)), time));
        const g = float(1).sub(y).add(n.mul(0.35));
        const cover = smoothstep(0.2, 0.28, g).mul(ends);
        rgb.assign(mix(mix(c2, c1, smoothstep(0.42, 0.48, g)), core, smoothstep(0.75, 0.8, g)).mul(cover).mul(1.2));
      });
      return vec4(rgb.mul(u.k), alpha.mul(u.k));
    })();
    this.mesh = new Mesh(geo, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 23; this.mesh.visible = false;
    parent.add(this.mesh);
  }
}

// ---------------------------------------------------------------- arena sweeps
export class SweepRig {
  readonly fronts: Mesh[] = [];
  readonly band: Mesh;
  readonly u = { col: uniform(new Color()), kind: uniform(0), H: uniform(3) };
  busy: object | null = null;
  constructor(parent: Object3D) {
    const u = this.u;
    const bm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    blendPremul(bm);
    bm.colorNode = Fn(() => {
      const chev = smoothstep(0.38, 0.46, abs(fract(uv().x.mul(24).add(abs(uv().y.sub(0.5)).mul(2)).sub(time.mul(2))).sub(0.5)));
      const blink = sin(time.mul(18)).mul(0.25).add(0.75);
      const a = chev.mul(0.55).add(0.18).mul(blink).mul(smoothstep(0, 0.15, uv().y).mul(smoothstep(1, 0.85, uv().y)).max(0.25));
      return vec4(vec3(u.col as never).mul(1.6).mul(a), a.mul(0.35));
    })();
    this.band = new Mesh(new PlaneGeometry(1, 1), bm);
    this.band.rotation.x = -Math.PI / 2; this.band.renderOrder = 5; this.band.visible = false;
    const fm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
    blendPremul(fm);
    fm.colorNode = Fn(() => {
      const x = uv().x, y = uv().y, c = vec3(u.col as never);
      const rgb = vec3(0, 0, 0).toVar(), alpha = float(0).toVar();
      const n = mx_noise_float(vec3(x.mul(u.H.mul(4)), y.mul(3).sub(time.mul(2.4)), time.mul(0.7)));
      If(u.kind.lessThan(0.5), () => { // water / mud / sludge: body, darker base, foam crest
        const g = y.add(n.mul(0.12));
        const deep = c.mul(0.45);
        const body = mix(mix(deep, c, smoothstep(0.3, 0.36, g)), vec3(1.15, 1.2, 1.25), smoothstep(0.82, 0.88, g).mul(u.kind.equal(0).select(float(1), float(0.4))));
        const a = smoothstep(1.0, 0.93, g).mul(0.92);
        rgb.assign(body.mul(a)); alpha.assign(a);
      }).Else(() => { // heat: a wall of fire
        const g = float(1).sub(y).add(n.mul(0.4));
        const cover = smoothstep(0.18, 0.25, g);
        const core = vec3(1.6, 1.45, 1.1);
        rgb.assign(mix(mix(c.mul(0.8), c.mul(1.6), smoothstep(0.42, 0.48, g)), core, smoothstep(0.78, 0.84, g)).mul(cover));
      });
      return vec4(rgb, alpha);
    })();
    for (let i = 0; i < 4; i++) { const f = new Mesh(new PlaneGeometry(1, 1), fm); f.visible = false; f.renderOrder = 23; this.fronts.push(f); parent.add(f); }
    parent.add(this.band);
  }
  release() { this.busy = null; this.band.visible = false; for (const f of this.fronts) f.visible = false; }
}

void max;
