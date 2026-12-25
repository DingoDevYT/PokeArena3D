import { BoxGeometry, CylinderGeometry, Euler, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardNodeMaterial, Quaternion, Vector2, Vector3, type BufferGeometry, type Node } from 'three/webgpu';
import {
  abs, atan, float, floor, fract, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalWorld, positionGeometry, positionWorld, sin, smoothstep, step, time, vec2, vec3,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instanceProps, loadProps, type Placement } from '../../world/props';
import { instanceMatrices, loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm, rng } from '../../world/noise';
import { SH } from '../fx/quads';
import { rgb } from '../fx/style';
import { chains, done, fog, hex, lift, lights, ownCopy, particles, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView, type ReactCtx } from './kit';

/* Mirage Ruins: a temple of the old desert at high noon. The court is drifted sand over a processional way of flagstones;
   two terraces of cut sandstone (the sim's 1.5 m shelves, each with a worn stair-ramp down toward the middle) give the high
   ground, soft dunes roll across it. Fluted sandstone columns (whole or broken) and wind-cut hoodoos are the cover, clay urns
   and stacked blocks break, a fallen column lies across the west lane, the oases are the puddles, dry desert grass hides. A
   colonnade stands along both long sides, a gate of stacked piers behind each end, buttes and dunes run out to the haze.
   Everything here is sandstone graded from world coordinates, so the instanced cover keeps one draw per part. */

// the sim's terraces (tools/make-arena.mjs: shelf(-13, -14.5, 5, 3.2, 1.5, ramp 3.6 x 4.5 toward +z), and the same turned
// 180 degrees): the shader's stone and stair masks, kept in step with the layout by hand
const TERRACE = { x: -13, z: -14.5, hx: 5, hz: 3.2, rampW: 3.6, rampL: 4.5 };
const sdRound = (x: number, z: number, hx: number, hz: number, rr: number) => {
  const qx = Math.abs(x) - hx + rr, qz = Math.abs(z) - hz + rr;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rr;
};
const sdTemple = (x: number, z: number) => {
  let d = 99;
  for (const s of [1, -1]) {
    const lx = s * x - TERRACE.x, lz = s * z - TERRACE.z;
    d = Math.min(d, sdRound(lx, lz, TERRACE.hx, TERRACE.hz, 1.2));
    // the stair-ramp: from the terrace's inner edge toward the middle
    d = Math.min(d, sdBox(lx, lz - TERRACE.hz - TERRACE.rampL / 2 + 0.5, TERRACE.rampW / 2, TERRACE.rampL / 2 + 0.5));
  }
  return d;
};

/** sandstone, from world coordinates (so every copy of a part, instanced, shades on its own): warm, banded, sand-stained low */
const sandstone = (a: string, b: string) => {
  const p = positionWorld;
  const n = mx_fractal_noise_float(vec3(p.mul(1.4)), 3, 2, 0.5).mul(0.5).add(0.5);
  const bands = sin(p.y.mul(7).add(mx_noise_float(vec3(p.mul(0.6))).mul(2.5))).mul(0.5).add(0.5);
  let c: Node<'vec3'> = mix(hex(a), hex(b), n.mul(0.75).add(bands.mul(0.25)));
  c = c.mul(mix(float(0.86), float(1.04), smoothstep(0.2, 0.8, mx_noise_float(vec3(p.x.mul(0.5), p.y.mul(4), p.z.mul(0.5))).mul(0.5).add(0.5))));
  return mix(c.mul(vec3(0.9, 0.84, 0.74)), c, smoothstep(0.02, 0.3, p.y.sub(mx_noise_float(vec3(p.xz.mul(3), 2)).mul(0.12))));
};

/** a fluted column drum (radius r, height h, base on y = 0); `broken`: its top snapped off, jagged */
function drumGeo(r: number, h: number, flutes: number, broken: number) {
  const g = new CylinderGeometry(r, r * 1.02, h, flutes * 4, 2, false);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position, R = rng(flutes * 31 + Math.round(broken * 100));
  const jag = Array.from({ length: flutes * 4 + 1 }, () => R());
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i), rr = Math.hypot(x, z);
    if (rr > 1e-4) {
      const a = Math.atan2(z, x), k = 1 - 0.075 * Math.max(0, Math.cos(a * flutes)) ** 1.5;
      p.setX(i, x * k); p.setZ(i, z * k);
    }
    if (broken > 0 && y > h - 1e-3) {
      const a = Math.atan2(z, x), j = jag[Math.round(((a + Math.PI) / (Math.PI * 2)) * flutes * 4)];
      p.setY(i, y - broken * (rr < 1e-4 ? 0.55 : 0.2 + 0.8 * j * (0.6 + 0.4 * Math.sin(a * 2 + 1))));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** a clay storage jar (pithos), base on y = 0, 1.24 m tall */
function urnGeo() {
  const pts = [[0, 0], [0.2, 0], [0.3, 0.07], [0.44, 0.3], [0.52, 0.58], [0.49, 0.84], [0.36, 1.02], [0.21, 1.1], [0.19, 1.16], [0.25, 1.2], [0.25, 1.24], [0.17, 1.22], [0.15, 1.1]]
    .map(([x, y]) => new Vector2(x, y));
  const g = new LatheGeometry(pts, 28);
  g.computeVertexNormals();
  return g;
}

/* A big hit in the ruins: sand thrown up round it and a pour of grit off the nearest standing stone. */
const SAND = rgb('#e8c890'), SAND_DARK = rgb('#a77f4c');
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function reactSand(c: ReactCtx) {
  c.K.puff(c.x + rnd(-0.6, 0.6), c.y + 0.2, c.z + rnd(-0.6, 0.6), 7, SAND, SAND_DARK, 0.8, 2.2, 1.1, 0.35);
  for (let i = 0; i < 4; i++) c.K.rocks.fling(c.x + rnd(-1, 1), c.y + 0.3, c.z + rnd(-1, 1), rnd(-2.5, 2.5), rnd(3, 5.5), rnd(-2.5, 2.5), rnd(0.05, 0.09), rnd(0.8, 1.2), rgb('#c9a06a'));
  const n = c.near;
  if (n) {
    const top = n.y + n.top * 0.92;
    for (let i = 0; i < 10; i++) {
      const p = c.K.pt(SH.smoke, n.x + rnd(-0.4, 0.4), top - rnd(0, 0.4), n.z + rnd(-0.4, 0.4), rnd(0.9, 1.4), 0.14, 0.55, SAND, SAND_DARK, 1, 0);
      if (!p) break;
      p.vy = rnd(-3, -1.6); p.vx = rnd(-0.4, 0.4); p.vz = rnd(-0.4, 0.4); p.drag = 0.6; p.fadePow = 2; p.a = 0.55;
    }
  }
  return 0.04;
}

export async function buildRuins(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(Promise.all([loadProps(`${BASE}world/props.glb`, 'shore'), loadProps(`${BASE}world/props-extra.glb`, 'shore')]));
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`));
  const a2P = quiet(loadAssets(`${BASE}world/arena-props2.glb`, (m, src, asset) => {
    if (asset === 'hoodoo') { m.colorNode = sandstone('#c9824f', '#efc08a'); m.roughness = 0.95; }
    else if (asset === 'colbase' || asset === 'pier' || /^block/.test(asset) || asset === 'monolith') {
      m.map = null; m.colorNode = asset === 'monolith' ? sandstone('#b98f62', '#dcbf92') : sandstone('#d2b083', '#f0dcb8'); m.roughness = 0.92;
      if (asset === 'monolith' && /Unlit/.test(src.name)) m.colorNode = hex('#7fd8e8').mul(0.6);   // the carved ring: old turquoise inlay
    } else if (asset === 'cart') { m.color.setRGB(0.95, 0.82, 0.68); m.roughness = 0.95; }
  }));
  const w = world(ar, 3317);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;

  // ---------- ground: the court, dunes rolling away beyond it, a dip under each oasis ----------
  const heightAt = w.heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX + 3, HZ + 3);
    let h = 0;
    if (out > 0) {
      const ridge = Math.sin(x * 0.085 + Math.sin(z * 0.05) * 2.4 + fbm(x * 0.02, z * 0.02) * 2) * 0.5 + 0.5;   // long dune crests across the wind
      h = smooth(0, 16, out) * (0.9 + 3.6 * ridge * ridge + 2.2 * fbm(x * 0.03, z * 0.03)) + smooth(24, 110, out) * 12 * (0.5 + fbm(x * 0.012, z * 0.012));
    }
    for (const p of ponds) h -= 0.32 * smooth(p.r + 0.6, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h + lift(w, x, z);   // the sim's terraces and dunes (tools/make-arena.mjs)
  };
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 1.2); return d + fbm(x * 0.8, z * 0.8) * 0.4; };

  // ---------- noon: a high white sun, a deep blue zenith over a pale hot haze ----------
  const SUN: [number, number, number] = [-0.42, 0.84, 0.34];
  const haze = fog(w, '#efd6a8', 75, 330);
  const sun = lights(w, { sky: '#a3c4ee', ground: '#f0c58a', hemi: 1.5, sun: '#fff0d4', sunI: 2.75, dir: SUN, ambient: 0.08 });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(0.86, 0.88, 0.86), smoothstep(0.0, 0.08, elev));
    c = mix(c, vec3(0.5, 0.7, 0.93), smoothstep(0.05, 0.38, elev));
    c = mix(c, vec3(0.2, 0.45, 0.86), smoothstep(0.32, 0.95, elev));
    // high cirrus combed out by the wind
    const cir = mx_fractal_noise_float(vec3(dir.x.div(elev.add(0.3)).mul(0.9).add(time.mul(0.006)), dir.z.div(elev.add(0.3)).mul(4.5), 7), 4, 2, 0.5).mul(0.5).add(0.5);
    c = mix(c, vec3(0.97, 0.97, 0.95), smoothstep(0.56, 0.82, cir).mul(smoothstep(0.06, 0.3, elev)).mul(smoothstep(0.95, 0.4, elev)).mul(0.65));
    const glow = dir.dot(vec3(...SUN).normalize()).max(0);
    return mix(c.add(vec3(1, 0.86, 0.6).mul(glow.pow(6).mul(0.35))), vec3(1, 0.99, 0.94), smoothstep(0.9975, 0.999, glow));
  });

  // ---------- terrain: sand, the half-buried processional way, the terraces' cut stone ----------
  const STEP = 0.25;   // the stair-ramps' risers (m)
  terrain(w, {
    height: heightAt, range: 4,
    masks: [sdBank, sdTemple, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, b, c, fine, soak }) => {
      const bank = a.add(fine), y = positionWorld.y, inCourt = smoothstep(0.5, -0.5, c);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.12), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let sand: Node<'vec3'> = mix(hex('#ddb178'), hex('#f4d9a2'), low.mul(0.7).add(mid.mul(0.3)));
      const ripples = sin(xz.x.mul(0.55).add(xz.y.mul(5.2)).add(mx_noise_float(vec3(xz.mul(0.7), 1)).mul(3.2))).mul(0.5).add(0.5);   // wind ripples
      sand = sand.mul(mix(float(0.93), float(1.05), smoothstep(0.3, 0.7, ripples)));
      sand = mix(sand, hex('#c99a62'), smoothstep(0.08, 0.0, mx_worley_noise_float(vec2(xz.mul(6)))).mul(0.3));          // darker grains
      // beyond the court the dunes run warmer and deeper orange
      const outside = smoothstep(0.5, 9, c.add(fine.mul(4)));
      sand = mix(sand, mix(hex('#dc9f62'), hex('#f0c286'), low), outside.mul(0.7));
      // the processional way between the spawns: flagstones, drifted over in places
      const fx = xz.x.div(1.25), fz = xz.y.div(0.95).add(floor(fx).mul(0.37));
      const cell = vec2(floor(fx), floor(fz)), f = vec2(fract(fx), fract(fz));
      const joint = smoothstep(0.0, 0.07, f.x.min(f.x.oneMinus())).mul(smoothstep(0.0, 0.09, f.y.min(f.y.oneMinus())));
      const hsh = fract(sin(cell.x.mul(12.9898).add(cell.y.mul(78.233))).mul(43758.5453));
      const flag = mix(hex('#8a6e52'), mix(hex('#c9ac84'), hex('#e3cca6'), hsh), joint);
      const drift = smoothstep(0.42, 0.62, mx_fractal_noise_float(vec3(xz.mul(0.22), 9), 3, 2, 0.5).mul(0.5).add(0.5).add(abs(xz.y).mul(0.05)));
      const way = smoothstep(0.25, -0.25, abs(xz.y).sub(2.2).add(fine.mul(2))).mul(inCourt).mul(drift);
      sand = mix(sand, flag, way.mul(0.92));
      // the terraces: paving on top, worn steps on the ramp, sand blown up against the foot
      const temple = smoothstep(0.15, -0.15, b);
      const top = smoothstep(1.2, 1.4, y).mul(temple);
      const fx2 = xz.x.div(1.1).add(xz.y.mul(0.0)), fz2 = xz.y.div(1.1).add(floor(fx2).mul(0.5));
      const f2 = vec2(fract(fx2), fract(fz2)), j2 = smoothstep(0.0, 0.06, f2.x.min(f2.x.oneMinus())).mul(smoothstep(0.0, 0.06, f2.y.min(f2.y.oneMinus())));
      const h2 = fract(sin(floor(fx2).mul(12.9898).add(floor(fz2).mul(78.233))).mul(43758.5453));
      const pave = mix(hex('#9a7c5a'), mix(hex('#d4b78c'), hex('#ead6b2'), h2), j2);
      const ramp = temple.mul(smoothstep(1.3, 1.2, y)).mul(smoothstep(0.02, 0.12, y)).mul(smoothstep(0.998, 0.985, normalWorld.y));
      const riser = smoothstep(0.82, 0.97, fract(y.div(STEP)));
      const steps = mix(mix(hex('#d6b98e'), hex('#ead3ad'), mid), hex('#8c6f50'), riser.mul(0.8));
      sand = mix(sand, pave, top.mul(smoothstep(0.35, 0.55, mx_noise_float(vec3(xz.mul(0.35), 4)).mul(0.5).add(0.62))));
      sand = mix(sand, steps, ramp);
      // the oases: wet dark sand at the water, a ring of green round it
      const green = smoothstep(1.8, 0.4, bank).mul(smoothstep(-0.3, 0.25, bank)).mul(smoothstep(0.25, 0.55, mid.add(0.1)));
      sand = mix(sand, mix(hex('#6f8a36'), hex('#a3b04e'), low), green.mul(0.85));
      sand = mix(sand, sand.mul(vec3(0.62, 0.6, 0.56)), smoothstep(0.25, -0.6, bank));
      return mix(sand, sand.mul(vec3(0.68, 0.72, 0.82)), soak.mul(inCourt));
    },
    roughness: (soak) => mix(float(0.96), float(0.4), soak),
    // the terraces' faces: cut sandstone in courses of 0.5 m, joints staggered course to course
    cliff: ({ xz }) => {
      const y = positionWorld.y, course = floor(y.div(0.5)), u = xz.x.add(xz.y).div(1.15).add(course.mul(0.5));
      const fu = fract(u), fy = fract(y.div(0.5));
      const joint = smoothstep(0.0, 0.05, fu.min(fu.oneMinus())).mul(smoothstep(0.0, 0.1, fy.min(fy.oneMinus())));
      const h = fract(sin(floor(u).mul(12.9898).add(course.mul(78.233))).mul(43758.5453));
      const stone = mix(hex('#bf9a6c'), hex('#e2c69c'), h.mul(0.6).add(mx_noise_float(vec3(xz.mul(1.5), y.mul(1.5))).mul(0.2).add(0.2)));
      return mix(hex('#6e5640'), stone, joint);
    },
  });

  // ---------- the oases ----------
  pools(w, (q, d) => {
    const ripple = mx_noise_float(vec3(q.mul(1.5).add(vec2(time.mul(0.2), time.mul(0.14))), time.mul(0.2)));
    const cau = smoothstep(0.12, 0.0, mx_worley_noise_float(vec3(q.mul(1.2), time.mul(0.3))).sub(0.02));
    let c = mix(hex('#0f7f86'), hex('#47c9bf'), smoothstep(0.25, 0.95, d));
    c = c.add(hex('#d6fff4').mul(cau.mul(0.22))).mul(mix(float(0.95), float(1.06), ripple.mul(0.5).add(0.5)));
    return mix(c, hex('#e9f2d6'), smoothstep(0.88, 0.99, d).mul(0.55));
  }, { rough: 0.1, y: -0.06 });

  // ---------- shared shapes: column drums, the fallen column, the urn ----------
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }); stoneM.colorNode = sandstone('#d6b688', '#f2dfbd'); stoneM.name = 'ruins-stone';
  const DRUM_R = 0.5, DRUM_H = 1.05;
  const drum = drumGeo(DRUM_R, DRUM_H, 16, 0), stub = drumGeo(DRUM_R, DRUM_H, 16, 1), stubLow = drumGeo(DRUM_R, DRUM_H * 0.6, 16, 0.7);
  const ap = await apP, a2 = await a2P;
  const colbase = a2.get('colbase')!;
  // a column: a flipped capital for its plinth, its drums (each turned a little, set a little off true), a capital on a whole one
  const column = (n: number, broken: boolean, rr: () => number) => {
    const g = new Group();
    const base = ownCopy(colbase, 1); base.scale.set(1.55, 0.75, 1.55); base.rotation.x = Math.PI; base.position.y = 0.75; g.add(base);
    let y = 0.72;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, geo = broken && last ? stub : drum;
      const m = new Mesh(geo, stoneM); m.position.set((rr() - 0.5) * 0.05, y, (rr() - 0.5) * 0.05); m.rotation.y = rr() * 6.28; m.castShadow = m.receiveShadow = true;
      g.add(m); y += DRUM_H - 0.005;
    }
    if (!broken) { const cap = ownCopy(colbase, 1); cap.scale.set(1.6, 0.8, 1.6); cap.position.y = y - 0.01; g.add(cap); }
    return g;
  };

  // ---------- props ----------
  const [propsA, propsB] = await propsP, props = new Map([...propsA, ...propsB]);
  for (const [k, v] of a2) props.set(k, v);
  for (const k of ['palm']) props.set(k, ap.get(k)!);
  const place: Placement[] = [], far: Placement[] = [];
  const P = (to: Placement[], name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => to.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) => !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);
  const onFallen = (x: number, z: number) => w.obs.some((o) => o.log && Math.hypot(x - w.wx(o.x), z - w.wz(o.y)) < 1.2);
  // buttes and hoodoos out on the dunes
  for (let i = 0; i < 70; i++) {
    const x = (R() - 0.5) * 260, z = (R() - 0.5) * 260, d = sdBox(x, z, HX, HZ);
    if (d < 16 || d > 120) continue;
    P(d > 26 ? far : place, 'hoodoo', x, z, R.range(1.6, 3.2) * (0.7 + d / 45));
  }
  // palms and green round the oases (just past the wall), a few dead trees and scrub on the dunes
  for (const o of ponds) {
    const sz = Math.sign(o.z) || 1;
    // (the title's orbit and the chase lens reach 6 m past the wall line: the palms stand beyond that and the colonnade, the green nearer)
    for (let k = 0; k < 9; k++) P(place, 'palm', o.x + R.range(-11, 11), sz * (HZ + R.range(12, 17)), R.range(0.85, 1.4));   // behind the colonnade
    for (let k = 0; k < 26; k++) P(place, R.pick(['Bush_1', 'Plant_Big_1', 'Plant_1', 'Fern_1', 'Plant_Big_2', 'Grass_Wispy_1']), o.x + R.range(-10, 10), sz * (HZ + R.range(1.2, 8)), R.range(0.8, 1.3), undefined, Math.floor(R() * 5));
  }
  for (let i = 0; i < 36; i++) {
    const x = (R() - 0.5) * 170, z = (R() - 0.5) * 150, d = sdBox(x, z, HX, HZ);
    if (d < 7 || d > 60) continue;
    P(d > 16 ? far : place, 'Dead_Tree_' + (1 + Math.floor(R() * 5)), x, z, R.range(0.8, 1.3));
  }
  for (let i = 0; i < 160; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 1.4 || d > 24) continue;
    P(place, R.pick(['Grass_Wispy_1', 'Grass_Wispy_2', 'Pebble_Round_2', 'Pebble_Square_4', 'Rock_Medium_2', 'Plant_1']), x, z, R.range(0.7, 1.2));
  }
  // in the court: grit, pebbles, fallen chips of stone, the odd dry tuft
  for (let i = 0; i < 380; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.5) || inGrass(x, z) || onFallen(x, z) || sdTemple(x, z) < 0.4 && heightAt(x, z) > 0.1) continue;
    P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Grass_Wispy_1', 'Pebble_Round_5', 'Grass_Wispy_2', 'Grass_Wispy_1']), x, z, R.range(0.6, 1.1));
  }
  for (let i = 0; i < 50; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.8) || inGrass(x, z) || onFallen(x, z) || heightAt(x, z) > 0.05) continue;
    P(place, 'block' + (1 + Math.floor(R() * 4)), x, z, R.range(0.22, 0.42));
  }
  // an abandoned cart in the dunes past the north-east corner
  P(place, 'cart', HX + 6, -HZ - 3, 1.2, 2.3);
  // carved standing stones out in the sand
  for (const [x, z, s, r] of [[-HX - 9, 9, 1.4, 0.4], [HX + 10, -7, 1.6, 3.6], [-HX - 16, -18, 2.2, 1.2], [HX + 18, 20, 2.0, 5]] as const) P(place, 'monolith', x, z, s, r);
  root.add(instanceProps(props, place, heightAt));
  { const g = instanceProps(props, far, heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }

  // ---------- the ruin round the court: a low broken wall on the wall line, a colonnade, a gate behind each end ----------
  const lists = new Map<string, Matrix4[]>();
  const q4 = new Quaternion(), e4 = new Euler(), v4 = new Vector3(), s4 = new Vector3();
  const put = (key: string, x: number, y: number, z: number, ry: number, s: number | [number, number, number] = 1, rx = 0, rz = 0) => {
    const S = typeof s === 'number' ? [s, s, s] : s;
    (lists.get(key) ?? lists.set(key, []).get(key)!).push(new Matrix4().compose(v4.set(x, y, z), q4.setFromEuler(e4.set(rx, ry, rz)), s4.set(S[0], S[1], S[2])));
  };
  { // the wall line: a course of cut blocks with gaps, a second course here and there
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 1.05), ry = -Math.atan2(z1 - z0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = heightAt(x, z) - 0.05, k = 'block' + (1 + Math.floor(R() * 3));
        // a gap where each trainer stands (trainer.ts place: 0.9 m past the end line, 32% of the half-width to one side)
        if (R() < 0.12 || [-1, 1].some((s) => Math.hypot(x - s * (HX + 0.9), z - s * 0.32 * HZ) < 1.7)) continue;
        put(k, x, y, z, ry + R.range(-0.08, 0.08), [1.02, R.range(0.8, 1.0), 0.85]);
        if (R() < 0.3) put('block' + (1 + Math.floor(R() * 3)), x + R.range(-0.15, 0.15), y + 0.5, z, ry + R.range(-0.2, 0.2), [0.9, 0.8, 0.75]);
      }
    };
    const ex = HX + 0.55, ez = HZ + 0.55;
    run(-ex, -ez, ex, -ez); run(-ex, ez, ex, ez); run(-ex, -ez, -ex, ez); run(ex, -ez, ex, ez);
  }
  { // the colonnade along both long sides: whole columns carry lintels, broken ones stand alone, drums lie in the sand
    const CR = rng(77);
    for (const sz of [-1, 1]) {
      const z = sz * (HZ + 9.5);   // clear of the title orbit's reach (6 m past the wall line)
      // a level stylobate under the row (the dunes rise and fall along it), so the lintels sit true on whole columns
      let lo = 1e9, hi = -1e9;
      for (let x = -29; x <= 29; x += 0.5) for (const dz of [-1.6, 0, 1.6]) { const h = heightAt(x, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      const top = hi + 0.3;
      put('lintel', 0, (top + lo - 0.6) / 2, z, 0, [60, (top - lo + 0.6) / 0.75, 3.4 / 1.15]);   // the lintel box (0.75 x 1.15 m section) stretched
      let prevWhole: number | null = null;
      for (let x = -27; x <= 27; x += 6) {
        const xx = sz > 0 ? -x : x, y0 = top, whole = CR() < 0.68, n = whole ? 4 : 1 + Math.floor(CR() * 3);
        put('colbase', xx, y0 + 0.75, z, CR() * 6, [1.55, 0.75, 1.55], Math.PI);
        let y = y0 + 0.72;
        for (let i = 0; i < n; i++) { put(!whole && i === n - 1 ? 'stub' : 'drum', xx + (CR() - 0.5) * 0.05, y, z + (CR() - 0.5) * 0.05, CR() * 6.28); y += DRUM_H - 0.005; }
        if (whole) {
          put('colbase', xx, y - 0.01, z, 0, [1.6, 0.8, 1.6]);
          if (prevWhole !== null) put('lintel', (xx + prevWhole) / 2, y + 0.78, z, 0, [Math.abs(xx - prevWhole) + 1.4, 1, 1]);
          prevWhole = xx;
        } else {
          prevWhole = null;
          for (let k = 0; k < 4 - n; k++) put('lying', xx + CR.range(-2.5, 2.5), heightAt(xx, z + sz * 2) + 0.42, z + sz * CR.range(0.8, 3.2), CR() * 6.28, 1, 0, Math.PI / 2);
        }
      }
    }
  }
  { // a gate of stacked piers far behind each end, its lintel fallen at the foot of one
    for (const sx of [-1, 1]) {
      // both piers (7.8 m) from one level, sunk into the lower sand, the lintel resting on them
      const x = sx * (HX + 13), y0 = Math.min(heightAt(x, -3.2), heightAt(x, 3.2)) - 0.3;
      for (const z of [-3.2, 3.2]) put('pier', x, y0, z, sx > 0 ? 0 : Math.PI, [2.6, 2.6, 2.6]);
      put('lintel', x, y0 + 7.8 + 0.48, 0, Math.PI / 2, [8.4, 1.3, 1.3]);
      put('lying', x + sx * 2.5, heightAt(x + sx * 2.5, -5.5) + 0.4, -5.5, 0.4, 1.1, 0, Math.PI / 2);
    }
  }
  {
    const lintel = new BoxGeometry(1, 0.75, 1.15); lintel.translate(0, 0, 0);
    const shapes: Record<string, { geo: BufferGeometry }> = { drum: { geo: drum }, stub: { geo: stub }, lying: { geo: stubLow }, lintel: { geo: lintel } };
    for (const [key, mats] of lists) {
      const sh = shapes[key];
      const prop = sh ? { name: key, parts: [{ geometry: sh.geo, material: stoneM }], box: new Group() as never } : props.get(key);
      if (!prop) continue;
      const g = instanceMatrices(prop as never, mats);
      g.traverse((o) => { const im = o as InstancedMesh; if (im.isInstancedMesh) { im.computeBoundingSphere(); im.frustumCulled = true; } });
      g.name = 'ruin-' + key;
      root.add(g);
    }
  }

  // ---------- gameplay cover ----------
  const hood = a2.get('hoodoo')!, urn = urnGeo();
  const urnM = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 }); urnM.name = 'ruins-urn';
  {
    // terracotta with a painted black band of zigzags round the shoulder (the jar's own coordinates: one look for every copy)
    const p = positionGeometry, ang = atan(p.z, p.x).div(Math.PI).mul(9), zig = abs(fract(ang).sub(0.5)).mul(0.16);
    const band = step(0.62, p.y).mul(step(p.y, 0.8)), line = smoothstep(0.018, 0.0, abs(p.y.sub(0.71).sub(zig).add(0.04)));
    const clay = mix(hex('#a95a33'), hex('#d58a59'), mx_noise_float(vec3(p.mul(4))).mul(0.5).add(0.5));
    urnM.colorNode = mix(mix(clay, hex('#2a1a14'), band.mul(0.85)), hex('#e9c9a0'), line.mul(band));
  }
  solids(w, (o, _x, _z, r) => {
    if (o.prop === 'column') { const whole = R() < 0.5; return { obj: column(whole ? 4 : 2 + Math.floor(R() * 2), !whole, R), col: '#dcc19a' }; }
    if (o.prop === 'hoodoo') {
      const foot = Math.max(hood.box.max.x - hood.box.min.x, hood.box.max.z - hood.box.min.z), obj = ownCopy(hood, (r * 2.35) / foot);
      obj.rotation.y = R() * 6.28;
      return { obj, col: '#d49a62' };
    }
    if (o.prop === 'urn') {
      const g = new Group();
      const big = new Mesh(urn, urnM); big.scale.setScalar(r / 0.62); g.add(big);
      const small = new Mesh(urn, urnM); small.scale.setScalar((r / 0.62) * 0.58); small.position.set(r * 0.78, 0, r * 0.42); small.rotation.y = 1.3; g.add(small);
      const tipped = new Mesh(urn, urnM); tipped.scale.setScalar((r / 0.62) * 0.48); tipped.rotation.set(0, 0.6, Math.PI / 2 - 0.12); tipped.position.set(-r * 0.2, 0.26 * (r / 0.62), r * 0.85); g.add(tipped);
      g.rotation.y = R() * 6.28;
      return { obj: g, col: '#b8683f' };
    }
    if (o.prop === 'rubble') {
      const g = new Group(), k = r / 0.8;
      const b1 = ownCopy(a2.get('block1')!, 0.95 * k); b1.position.set(-0.42 * k, 0, 0.05 * k); b1.rotation.y = 0.1; g.add(b1);
      const b2 = ownCopy(a2.get('block3')!, 0.9 * k); b2.position.set(0.45 * k, 0, -0.1 * k); b2.rotation.y = -0.15; g.add(b2);
      const b3 = ownCopy(a2.get('block2')!, 0.85 * k); b3.position.set(0.0, 0.56 * k, 0.0); b3.rotation.y = 0.5; g.add(b3);
      const b4 = ownCopy(a2.get('block4')!, 0.45 * k); b4.position.set(0.1 * k, 0, 0.68 * k); b4.rotation.y = 1.1; g.add(b4);
      g.rotation.y = R() * 6.28;
      return { obj: g, col: '#d9bd92' };
    }
    return null;
  });
  // the fallen column: three drums lying end to end, stretched along the sim's chain of colliders
  {
    const parts: BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const g = drumGeo(0.5, 1 / 3 - 0.01, 16, i === 2 ? 0.5 : 0).clone();
      g.translate(0, -(1 / 6), 0); g.rotateZ(-Math.PI / 2); g.rotateX(i * 0.7);
      g.translate(-1 / 3 + i / 3, i === 1 ? 0.02 : -0.03, i === 2 ? 0.06 : 0);
      parts.push(g);
    }
    const geo = mergeGeometries(parts, false)!;
    chains(w, 'fallen', geo, stoneM, heightAt, 0.47);
  }
  tallGrass(w, { lo: '#6e5226', mid: '#bf9a4c', hi: '#f2deA0', height: 0.85 });
  // wind-blown sand along the ground, and a few motes of dust higher up in the glare
  particles(w, { count: 180, area: [36, 26, 1.6], mode: 'drift', speed: 0.09, size: [0.04, 0.08], color: '#f2d7a2', color2: '#d9b27a', opacity: 0.55, sway: 3.2, y0: 0.05 });
  particles(w, { count: 60, area: [36, 26, 8], mode: 'drift', speed: 0.03, size: [0.05, 0.1], color: '#fff2d2', opacity: 0.4, additive: true, sway: 2, y0: 0.6 });
  return done(w, sun, { react: reactSand, hudSeat: 0.46 });
}
