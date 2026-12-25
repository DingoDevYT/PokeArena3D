import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardNodeMaterial,
  Quaternion, SphereGeometry, SpriteNodeMaterial, Vector2, Vector3, type Material, type Node,
} from 'three/webgpu';
import {
  abs, atan, attribute, cos, float, fract, luminance, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalWorld, positionGeometry, positionWorld, sin, smoothstep, step, texture,
  time, vec2, vec3, vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instanceProps, loadProps, type Placement, type Prop } from '../../world/props';
import { instanceMatrices, loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm } from '../../world/noise';
import { SH } from '../fx/quads';
import { rgb } from '../fx/style';
import { chainSpots, done, fog, hex, lights, ownCopy, particles, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView, type ReactCtx } from './kit';

/* Blossom Shrine: a hillside shrine on a spring night. The court is raked white gravel, its rakes curling round every lantern and
   tree, a path of stepping stones between the spawns; a vermilion fence on the wall line. A torii stands across the lane in front
   of each spawn, stone lanterns glow (their light pooled on the gravel by the terrain's own emissive: no lights are added), old
   cherry trees in full bloom are the cover and shed petals, sake barrels break, the koi ponds soak, bamboo grass hides. Beyond:
   the shrine hall on its stone platform up the north slope, a tunnel of torii climbing away behind each end, bamboo, pines and
   more cherries on the hills, the moon over it all. Every part is drawn from shared geometry and world-space shading, so the
   cover and the dressing instance (one draw per part). */

/** one half of a torii (its pillar at the origin, the gate's middle at x = D / 2): vermilion parts and black parts */
function toriiHalf(D: number) {
  const red: BufferGeometry[] = [], black: BufferGeometry[] = [], mid = D / 2;
  const at = (g: BufferGeometry, x: number, y: number, z = 0) => { g.translate(x, y, z); return g; };
  red.push(at(new CylinderGeometry(0.22, 0.26, 4.3, 18), 0, 2.15));
  black.push(at(new CylinderGeometry(0.31, 0.33, 0.42, 18), 0, 0.21));
  red.push(at(new BoxGeometry(mid + 0.72, 0.26, 0.2), (mid - 0.72) / 2, 3.3));                // nuki, the tie beam through the pillars
  red.push(at(new BoxGeometry(0.16, 0.66, 0.22), mid - 0.08, 3.76));                            // gakuzuka, the strut at the middle (half)
  red.push(at(new BoxGeometry(mid + 0.98, 0.24, 0.32), (mid - 0.98) / 2, 4.16));              // shimaki
  const k = new BoxGeometry(mid + 1.3, 0.3, 0.48, 12, 1, 1); k.translate((mid - 1.3) / 2, 4.43, 0);   // kasagi, its outer end sweeping up
  const p = k.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.max(0, Math.min(1, (0.25 - p.getX(i)) / 1.55)); p.setY(i, p.getY(i) + 0.32 * t * t); }
  k.computeVertexNormals(); black.push(k);
  return { red: mergeGeometries(red, false)!, black: mergeGeometries(black, false)! };
}

/** a stone lantern (toro), base on y = 0, 2.4 m tall: the stone, and the light box's glowing panels */
function lanternGeo() {
  const stone: BufferGeometry[] = [];
  const at = (g: BufferGeometry, y: number, x = 0, z = 0) => { g.translate(x, y, z); return g; };
  stone.push(at(new CylinderGeometry(0.5, 0.56, 0.22, 6), 0.11));
  stone.push(at(new CylinderGeometry(0.34, 0.42, 0.16, 6), 0.3));
  stone.push(at(new CylinderGeometry(0.15, 0.19, 0.86, 12), 0.81));
  stone.push(at(new CylinderGeometry(0.44, 0.28, 0.2, 6), 1.34));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; stone.push(at(new BoxGeometry(0.08, 0.46, 0.08), 1.67, Math.cos(a) * 0.29, Math.sin(a) * 0.29)); }
  stone.push(at(new CylinderGeometry(0.66, 0.68, 0.07, 6), 1.93));
  stone.push(at(new CylinderGeometry(0.1, 0.64, 0.34, 6), 2.13));
  stone.push(at(new CylinderGeometry(0.06, 0.1, 0.1, 8), 2.33));
  stone.push(at(new SphereGeometry(0.11, 10, 8), 2.43));
  const glow = new CylinderGeometry(0.26, 0.26, 0.44, 6); glow.translate(0, 1.67, 0);
  return { stone: mergeGeometries(stone, false)!, glow };
}

/** a sake barrel (taru) wrapped in straw: base on y = 0, 0.66 m tall */
function taruGeo() {
  const pts = [[0, 0], [0.3, 0], [0.34, 0.06], [0.37, 0.2], [0.38, 0.33], [0.37, 0.46], [0.34, 0.6], [0.3, 0.66], [0, 0.66]].map(([x, y]) => new Vector2(x, y));
  const g = new LatheGeometry(pts, 24); g.computeVertexNormals();
  return g;
}

/** a hip roof with concave slopes and corners that sweep up: half sizes a x b at the eaves, rising h to a ridge along x */
function roofGeo(a: number, b: number, h: number, sag: number, lift: number) {
  const nx = 56, nz = 36, pos: number[] = [], uv: number[] = [], idx: number[] = [], r = a - b;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx * 2 - 1) * a, z = (j / nz * 2 - 1) * b;
    const t = Math.min(1, Math.max(Math.abs(z) / b, (Math.abs(x) - r) / b));
    const corner = (Math.abs(x) / a) ** 6 * (Math.abs(z) / b) ** 2 + (Math.abs(x) / a) ** 2 * (Math.abs(z) / b) ** 6;
    pos.push(x, h * (1 - t) - sag * Math.sin(Math.PI * t) + lift * corner * t, z); uv.push(i / nx, j / nz);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a spray of bamboo leaves for the top of a culm, drawn with the culm's own matrix (x, z in metres; y in culm heights: the spray
 *  covers its top 35%): narrow diamond blades in drooping tufts on short branches round the stem */
function bambooLeaves(seed: number) {
  const pos: number[] = [], nrm: number[] = [];
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < 22; t++) {
    const y = 0.65 + r() * 0.37, a0 = r() * Math.PI * 2, reach = 0.15 + r() * 0.75, ox = Math.cos(a0) * reach, oz = Math.sin(a0) * reach;
    for (let k = 0; k < 6; k++) {
      const a = a0 + (k - 2.5) * 0.5 + (r() - 0.5) * 0.3, L = 0.3 + r() * 0.2, W = 0.045, droop = 0.012 + r() * 0.02;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const base = [ox, y, oz], tip = [ox + dx * L, y - droop, oz + dz * L];
      const midA = [ox + dx * L * 0.4 + px * W, y - droop * 0.3, oz + dz * L * 0.4 + pz * W], midB = [ox + dx * L * 0.4 - px * W, y - droop * 0.3, oz + dz * L * 0.4 - pz * W];
      for (const v of [base, midA, tip, base, tip, midB]) { pos.push(...v); nrm.push(dx * 0.35, 0.92, dz * 0.35); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  return g;
}

/* A big hit at the shrine: a flurry of petals shaken from the nearest tree (or the sky) over the spot. */
const PINK = rgb('#ffc1d8'), PINK_DEEP = rgb('#f07aa6');
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function reactPetals(c: ReactCtx) {
  const n = c.near, x = n ? n.x : c.x, z = n ? n.z : c.z, y = n ? n.y + n.top * 0.8 : c.y + 4;
  const k = Math.round(12 + 8 * c.s);
  for (let i = 0; i < k; i++) {
    const p = c.K.pt(SH.petal, x + rnd(-2, 2), y + rnd(-0.5, 0.8), z + rnd(-2, 2), rnd(2.4, 3.4), rnd(0.13, 0.19), rnd(0.12, 0.16), i % 3 ? PINK : PINK_DEEP, PINK_DEEP, 1, 0);
    if (!p) break;
    p.vx = rnd(-0.9, 0.9); p.vy = rnd(-1.3, -0.5); p.vz = rnd(-0.9, 0.9); p.grav = 0.35; p.drag = 0.9; p.spin = rnd(-6, 6); p.rot = Math.random() * 6.28; p.fadeIn = 0.12;
  }
  return 0;
}

export async function buildShrine(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`, 'grove'));
  const a2P = quiet(loadAssets(`${BASE}world/arena-props2.glb`, (m, _src, asset) => {
    // the post lantern's glass glows warm (its orange texels), the iron and the wood stay as they are
    if (asset === 'lantern_post' && m.map) { const t = texture(m.map); m.emissiveNode = t.rgb.mul(smoothstep(0.18, 0.42, t.r.sub(t.b)).mul(2.4)); }
  }));
  const w = world(ar, 8821);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;
  const lanternsAt = w.obs.filter((o) => o.prop === 'lantern').map((o) => ({ x: w.wx(o.x), z: w.wz(o.y) }));

  // ---------- ground: the flat court, hills rising beyond it (steepest up the north slope, where the hall stands) ----------
  const heightAt = w.heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX + 4, HZ + 4);
    let h = 0;
    if (out > 0) {
      const north = smooth(-HZ, -HZ - 30, z);
      h = smooth(0, 26, out) * (4 + 4 * fbm(x * 0.04, z * 0.04) + 5 * north) + smooth(0, 4, out) * 0.3 + smooth(30, 120, out) * 26 * (0.5 + fbm(x * 0.015, z * 0.015));
    }
    for (const p of ponds) h -= 0.36 * smooth(p.r + 0.5, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h;
  };
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 0.9); return d + fbm(x * 0.8, z * 0.8) * 0.3; };
  // the rakes curl round every standing thing in the court
  // moss beds round the cherry trees and the lanterns; the rakes curl round the beds, the ponds and everything else standing
  const BED: Record<string, number> = { sakura: 1.8, lantern: 1.2 };
  const stand = w.obs.filter((o) => o.kind === 'rock').map((o) => ({ x: w.wx(o.x), z: w.wz(o.y), r: BED[o.prop] ?? o.r / 40 + 0.15, bed: !!BED[o.prop] }));
  const beds = stand.filter((s) => s.bed);
  const sdCover = (x: number, z: number) => { let d = 99; for (const s of stand) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r); for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 0.5); return d; };

  // ---------- night: the moon high over the north-east, an indigo sky, a pale gravel court ----------
  const MOON: [number, number, number] = [0.42, 0.62, -0.66];
  const haze = fog(w, '#262447', 55, 220);
  const sun = lights(w, { sky: '#7f8fdc', ground: '#d7a2b8', hemi: 1.45, sun: '#cdd8ff', sunI: 1.7, dir: MOON, ambient: 0.12 });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(0.3, 0.2, 0.38), smoothstep(0.0, 0.07, elev).mul(smoothstep(0.3, 0.02, elev)));      // a last violet band at the rim
    c = mix(c, vec3(0.1, 0.11, 0.28), smoothstep(0.05, 0.4, elev));
    c = mix(c, vec3(0.03, 0.04, 0.12), smoothstep(0.35, 0.95, elev));
    const stars = smoothstep(0.935, 1.0, mx_noise_float(vec3(dir.mul(95)))).mul(smoothstep(0.12, 0.6, elev)).mul(0.8);
    const md = vec3(...MOON).normalize(), m = dir.dot(md).max(0);
    // moonlit cloud banks drifting under the moon
    const cl = mx_fractal_noise_float(vec3(dir.x.div(elev.add(0.35)).mul(1.4).add(time.mul(0.006)), dir.z.div(elev.add(0.35)).mul(2.2), 4), 4, 2, 0.5).mul(0.5).add(0.5);
    const cloud = smoothstep(0.55, 0.8, cl).mul(smoothstep(0.02, 0.25, elev)).mul(smoothstep(0.85, 0.3, elev));
    c = mix(c.add(vec3(stars)), mix(vec3(0.16, 0.15, 0.3), vec3(0.55, 0.55, 0.72), m.pow(12)), cloud.mul(0.8));
    const disc = smoothstep(0.99935, 0.9996, m), crater = mx_noise_float(dir.mul(260)).mul(0.5).add(0.5);
    return c.add(vec3(0.6, 0.62, 0.8).mul(m.pow(60).mul(0.35))).add(vec3(1.0, 0.98, 0.9).mul(disc).mul(mix(float(0.82), float(1.05), crater)));
  });

  // ---------- terrain: raked gravel in the court, moss and grass on the hills, petals everywhere ----------
  terrain(w, {
    height: heightAt, range: 4,
    masks: [sdBank, sdCover, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, b, c, fine, soak }) => {
      const bank = a.add(fine), inCourt = smoothstep(0.35, -0.35, c);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.7), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      // gravel: pale grains, raked in long lines down the court and in rings round whatever stands in it
      let grav: Node<'vec3'> = mix(hex('#aca69d'), hex('#d4cec3'), low.mul(0.5).add(mid.mul(0.5)));
      grav = grav.mul(mix(float(0.9), float(1.05), mx_noise_float(vec3(xz.mul(18), 3)).mul(0.5).add(0.5)));
      const ringK = smoothstep(1.9, 1.2, b), lineV = sin(xz.y.mul(Math.PI * 2 / 0.34)), ringV = sin(b.mul(Math.PI * 2 / 0.34));
      const rake = mix(lineV, ringV, ringK).mul(0.5).add(0.5);
      grav = grav.mul(mix(float(0.86), float(1.04), smoothstep(0.15, 0.85, rake)));
      // a band of dark river stones just inside the fence
      const edge = smoothstep(-0.75, -0.6, c).mul(smoothstep(0.05, -0.05, c));
      grav = mix(grav, mix(hex('#4f4d57'), hex('#7d7a84'), smoothstep(0.3, 0.7, mx_worley_noise_float(vec2(xz.mul(5.5))))), edge.mul(0.9));
      // the moss beds (their own edge, warped), with fallen petals on them
      let bedD: Node<'float'> = float(99);
      for (const s of beds) bedD = bedD.min(xz.sub(vec2(s.x, s.z)).length().sub(s.r));
      const onBed = smoothstep(0.08, -0.08, bedD.add(mx_noise_float(vec3(xz.mul(1.6), 7)).mul(0.22)));
      const bedC = mix(hex('#355f34'), hex('#6c934a'), mx_fractal_noise_float(vec3(xz.mul(2.2), 3), 2, 2, 0.5).mul(0.5).add(0.5));
      // fallen petals on the gravel
      const pet = smoothstep(0.06, 0.0, mx_worley_noise_float(vec2(xz.mul(3.4)))).mul(smoothstep(0.45, 0.75, low.add(mid.mul(0.3))));
      grav = mix(grav, hex('#f3a9c4'), pet.mul(0.8));
      grav = mix(grav, mix(bedC, hex('#f0a6c2'), pet.mul(0.7)), onBed);
      // outside: moss and spring grass, darker under the trees, a border of moss along the fence
      let moss: Node<'vec3'> = mix(hex('#24402e'), hex('#4c6a3e'), low.mul(0.6).add(mid.mul(0.4)));
      moss = mix(moss, hex('#748a4c'), smoothstep(0.65, 0.9, mid).mul(0.3));
      moss = mix(moss, hex('#e8a2bd'), pet.mul(0.55));
      let col = mix(moss, grav, smoothstep(-0.25, 0.25, c.negate().add(fine.mul(1.5))));
      // the koi ponds: a rim of dark wet stone, then moss
      col = mix(col, mix(hex('#4c5a4a'), hex('#6b7464'), mid), smoothstep(0.7, 0.1, bank).mul(smoothstep(-0.4, 0.0, bank)));
      col = mix(col, col.mul(vec3(0.55, 0.62, 0.66)), smoothstep(0.05, -0.6, bank));
      return mix(col, col.mul(vec3(0.66, 0.72, 0.84)), soak.mul(inCourt));
    },
    // the lanterns' light pooled warm on the gravel round each of them
    emissive: ({ xz }) => {
      let g: Node<'float'> = float(0);
      for (const l of lanternsAt) g = g.add(smoothstep(3.4, 0.3, xz.sub(vec2(l.x, l.z)).length()).pow(2));
      return vec3(1.0, 0.6, 0.28).mul(g.mul(0.3));
    },
    roughness: (soak) => mix(float(0.95), float(0.42), soak),
  });

  // ---------- koi ponds: dark water, lily pads, four koi circling each, the moon's glints ----------
  const KOI: [number, number, number, string][] = [[0.55, 0.32, 0, '#ff7a2a'], [0.35, -0.45, 2.1, '#f4efe6'], [0.7, 0.22, 4.0, '#ffbf3a'], [0.45, -0.3, 5.1, '#ff5a3a']];
  pools(w, (q, d, pc) => {
    let c: Node<'vec3'> = mix(hex('#0b2431'), hex('#21606a'), smoothstep(0.15, 0.98, d));
    for (const [rad, spd, ph, col] of KOI) {
      const a = time.mul(spd).add(ph), sg = Math.sign(spd), R0 = rad * pc.r;
      const rel = q.sub(vec2(cos(a).mul(R0), sin(a).mul(R0)));
      const tx = sin(a).mul(-sg), tz = cos(a).mul(sg);
      const along = rel.x.mul(tx).add(rel.y.mul(tz)), across = rel.x.mul(tz).sub(rel.y.mul(tx)).add(sin(time.mul(6).add(ph)).mul(along).mul(0.12));
      // a fish 0.9 m long seen from above: a body broad behind the head and tapering to the tail, a forked tail fin
      const u = along.div(0.42), halfW = float(0.15).mul(smoothstep(-1.15, 0.1, u)).mul(smoothstep(1.02, 0.45, u).mul(0.45).add(0.55));
      const body = smoothstep(0.015, -0.015, abs(across).sub(halfW)).mul(smoothstep(1.02, 0.98, abs(u)));
      const tt = along.add(0.4).negate().div(0.22);   // 0 at the tail's root .. 1 at its tips
      const tail = smoothstep(0.015, -0.015, abs(across).sub(mix(float(0.02), float(0.13), tt))).mul(step(0.0, tt)).mul(step(tt, 1.0)).mul(smoothstep(0.0, 0.25, abs(across).add(tt.oneMinus().mul(0.3))));
      const spot = col === '#f4efe6' ? smoothstep(0.5, 0.65, mx_noise_float(vec3(along.mul(9), across.mul(9), ph))) : float(0);
      c = mix(c, mix(hex(col), hex('#e0442a'), spot), body.add(tail.mul(0.8)).clamp(0, 1).mul(0.85));
    }
    const pads = smoothstep(0.2, 0.17, mx_worley_noise_float(vec3(q.mul(0.75), pc.r * 3))).mul(smoothstep(0.35, 0.55, d));
    c = mix(c, mix(hex('#2f6a34'), hex('#5f9a48'), mx_noise_float(vec3(q.mul(3), 1)).mul(0.5).add(0.5)), pads);
    const glint = smoothstep(0.75, 0.95, mx_noise_float(vec3(q.mul(1.4).add(vec2(time.mul(0.15), time.mul(-0.1))), time.mul(0.3))).mul(0.5).add(0.5));
    return mix(c.add(hex('#bcc8ff').mul(glint.mul(0.12))), hex('#3c4a42'), smoothstep(0.9, 0.99, d).mul(0.7));
  }, { rough: 0.08, y: -0.05 });

  // ---------- shared materials and shapes ----------
  const props = await propsP, a2 = await a2P;
  const mat = (o: ConstructorParameters<typeof MeshStandardNodeMaterial>[0], name: string, col: unknown) => { const m = new MeshStandardNodeMaterial({ metalness: 0, ...o }); m.colorNode = col as Node<'vec3'>; m.name = name; return m; };
  const P3 = positionWorld;
  const lacquer = mat({ roughness: 0.45 }, 'shrine-lacquer', mix(hex('#b8301f'), hex('#d8452a'), mx_noise_float(vec3(P3.mul(2.2))).mul(0.5).add(0.5)));
  const ink = mat({ roughness: 0.55 }, 'shrine-black', hex('#1b1a1f'));
  const granite = mat({ roughness: 0.9 }, 'shrine-stone', (() => {
    const n = mx_fractal_noise_float(vec3(P3.mul(2.4)), 3, 2, 0.5).mul(0.5).add(0.5);
    const g0 = mix(hex('#6d6c6a'), hex('#a7a49c'), n);
    const moss = smoothstep(0.35, 0.8, normalWorld.y).mul(smoothstep(0.45, 0.7, mx_noise_float(P3.mul(1.3).add(3)).mul(0.5).add(0.5)));
    return mix(g0, mix(hex('#4f6a36'), hex('#7d9a4c'), n), moss.mul(0.85));
  })());
  const paper = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }); paper.name = 'shrine-paper';
  paper.colorNode = hex('#2a1a10');
  paper.emissiveNode = vec3(1.0, 0.64, 0.3).mul(sin(time.mul(7.3).add(P3.x.mul(3.1)).add(P3.z.mul(1.7))).mul(0.06).add(1.9));
  const straw = mat({ roughness: 0.95 }, 'shrine-straw', (() => {
    // straw weave, two rope bands, and a red label with a white crest on one side (the barrel's own coordinates)
    const p = positionGeometry, ang = atan(p.z, p.x), y = p.y;
    const weave = sin(ang.mul(60)).mul(sin(y.mul(70))).mul(0.5).add(0.5);
    let s: Node<'vec3'> = mix(hex('#cbb27a'), hex('#e8d6a4'), weave.mul(0.4).add(mx_noise_float(vec3(p.mul(6))).mul(0.3).add(0.3)));
    const band = smoothstep(0.025, 0.0, abs(y.sub(0.1))).add(smoothstep(0.025, 0.0, abs(y.sub(0.56))));
    s = mix(s, hex('#5a3c22'), band.clamp(0, 1));
    const lab = step(abs(ang), 0.62).mul(step(0.19, y)).mul(step(y, 0.47));
    const crest = smoothstep(0.075, 0.06, vec2(ang.mul(0.37), y.sub(0.33)).length());
    s = mix(s, mix(hex('#a8261e'), hex('#f2ece0'), crest), lab);
    return mix(s, hex('#1d1612'), lab.mul(smoothstep(0.55, 0.62, abs(ang)).add(smoothstep(0.21, 0.19, y)).add(smoothstep(0.45, 0.47, y)).clamp(0, 1)));
  })());
  const bamboo = mat({ roughness: 0.6 }, 'shrine-bamboo', (() => {
    const node = smoothstep(0.9, 0.97, fract(P3.y.div(0.42).add(fract(P3.x.mul(3.7)))));
    return mix(mix(hex('#6f8a32'), hex('#a5b456'), mx_noise_float(vec3(P3.mul(4))).mul(0.5).add(0.5)), hex('#4b5c22'), node);
  })());
  const roofM = mat({ roughness: 0.7, side: DoubleSide }, 'shrine-roof', (() => {
    const streak = mx_noise_float(vec3(P3.x.mul(6), P3.y.mul(0.6), P3.z.mul(6))).mul(0.5).add(0.5);
    return mix(hex('#4a8574'), hex('#9cd0bc'), streak.mul(0.6).add(smoothstep(0.3, 0.9, normalWorld.y).mul(0.4)));
  })());
  const plaster = mat({ roughness: 0.95 }, 'shrine-plaster', hex('#e6ddcc'));
  const torii = toriiHalf(4.2), toro = lanternGeo(), taru = taruGeo();

  // ---------- gameplay cover ----------
  // cherry blossom: the trees' autumn crowns regraded pink, deepest underneath, nearly white at the top
  for (const name of ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4', 'Tree_5']) for (const part of props.get(name)?.parts ?? []) {
    const m = part.material as MeshStandardNodeMaterial;
    if (!/^Leaves_NormalTree/.test(m.name) || m.userData.sakura) continue;
    const old = m.colorNode as unknown as Node<'vec4'>, l = luminance(old.rgb);
    m.colorNode = vec4(mix(mix(hex('#d77da3'), hex('#ffbcd5'), smoothstep(0.1, 0.38, l)), hex('#fff0f6'), smoothstep(0.42, 0.72, l)), old.a);
    m.emissiveNode = hex('#ff9cc4').mul(smoothstep(0.35, 0.8, l).mul(0.08));
    m.userData.sakura = true;
  }
  solids(w, (o, x, z, r) => {
    if (o.prop === 'torii') {
      let best: any = null, bd = 9;
      for (const q of w.obs) if (q !== o && q.prop === 'torii') { const d = Math.hypot(w.wx(q.x) - x, w.wz(q.y) - z); if (d < bd) { bd = d; best = q; } }
      const g = new Group(), a = new Mesh(torii.red, lacquer), b = new Mesh(torii.black, ink);
      g.add(a, b);
      if (best) g.rotation.y = -Math.atan2(w.wz(best.y) - z, w.wx(best.x) - x);
      return { obj: g };
    }
    if (o.prop === 'lantern') {
      const g = new Group(); g.add(new Mesh(toro.stone, granite), new Mesh(toro.glow, paper));
      g.scale.setScalar(r / 0.55); g.rotation.y = R() * 1.05;
      return { obj: g };
    }
    if (o.prop === 'sakura') {
      const name = R.pick(['Tree_2', 'Tree_4']), prop = props.get(name)!, s = sc(name, 1.12), obj = ownCopy(prop, s);
      obj.rotation.y = R() * 6.28;
      return { obj, fade: { r: Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z) * s * 0.5, top: prop.box.max.y * s } };
    }
    if (o.prop === 'taru') {
      const g = new Group(), k = r / 0.75;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.3, m = new Mesh(taru, straw); m.position.set(Math.cos(a) * 0.4 * k, 0, Math.sin(a) * 0.4 * k); m.rotation.y = -a + R.range(-0.4, 0.4); m.scale.setScalar(k); g.add(m); }
      const top = new Mesh(taru, straw); top.position.y = 0.655 * k; top.rotation.y = R() * 6.28; top.scale.setScalar(k); g.add(top);
      g.rotation.y = R() * 6.28;
      return { obj: g, kind: 'barrel', col: '#cdb37a' };
    }
    return null;
  });

  // ---------- dressing, instanced: the fence on the wall line, lanterns, torii tunnels, bamboo, the hall ----------
  const lists = new Map<string, Matrix4[]>();
  const q4 = new Quaternion(), e4 = new Euler(), v4 = new Vector3(), s4 = new Vector3();
  const put = (key: string, x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1) => {
    const S = typeof s === 'number' ? [s, s, s] : s;
    (lists.get(key) ?? lists.set(key, []).get(key)!).push(new Matrix4().compose(v4.set(x, y, z), q4.setFromEuler(e4.set(0, ry, 0)), s4.set(S[0], S[1], S[2])));
  };
  const halos: Vector3[] = [];
  for (const l of lanternsAt) halos.push(new Vector3(l.x, heightAt(l.x, l.z) + 1.67, l.z));
  const trainerAt = (x: number, z: number) => [-1, 1].some((s) => Math.hypot(x - s * (HX + 0.9), z - s * 0.32 * HZ) < 1.4);
  // the fence opens where the trainers stand, where the path runs on into each torii tunnel, and up to the hall
  const gapAt = (x: number, z: number) => trainerAt(x, z) || Math.abs(x) > HX && Math.abs(z) < 1.5 || z < -HZ && Math.abs(x) < 1.5;
  { // the tamagaki: vermilion posts every 1.8 m with black caps, two rails
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 1.8), ry = -Math.atan2(z1 - z0, x1 - x0);
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        if (gapAt(x, z)) continue;
        put('post', x, heightAt(x, z), z, ry);
        if (i < n) {
          const xm = x0 + (x1 - x0) * (t + 0.5 / n), zm = z0 + (z1 - z0) * (t + 0.5 / n);
          if (gapAt(xm, zm) || gapAt(x0 + (x1 - x0) * (t + 1 / n), z0 + (z1 - z0) * (t + 1 / n))) continue;
          for (const y of [0.42, 0.86]) put('rail', xm, heightAt(xm, zm) + y, zm, ry, [len / n, 1, 1]);
        }
      }
    };
    const ex = HX + 0.5, ez = HZ + 0.5;
    run(-ex, -ez, ex, -ez); run(-ex, ez, ex, ez); run(-ex, -ez, -ex, ez); run(ex, -ez, ex, ez);
  }
  { // two rows of stone lanterns up the path to the hall, and a pair at each torii tunnel's mouth
    for (const x of [-4.6, 4.6]) for (const z of [-(HZ + 7.2), -(HZ + 10.6)]) { put('toro', x, heightAt(x, z) - 0.05, z, 0.3); halos.push(new Vector3(x, heightAt(x, z) + 1.67, z)); }
    for (const sx of [-1, 1]) for (const z of [-3.4, 3.4]) { const x = sx * (HX + 4.2); put('toro', x, heightAt(x, z) - 0.05, z, 0.5); halos.push(new Vector3(x, heightAt(x, z) + 1.67, z)); }
  }
  { // senbon torii: a tunnel of gates climbing away behind each end, each gate two halves turned to face each other
    for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) {
      const x = sx * (HX + 6 + i * 2.3), y = heightAt(x, 0) - 0.05, s = 0.92 + 0.02 * Math.sin(i);
      put('torii', x, y, -2.1 * s, -Math.PI / 2, s); put('torii', x, y, 2.1 * s, Math.PI / 2, s);
    }
  }
  { // bamboo groves on the slopes: dense clumps of culms, each with its spray of leaves up top (bambooLeaves)
    for (let c = 0; c < 52; c++) {
      const cx = (R() - 0.5) * 160, cz = (R() - 0.5) * 130, d = sdBox(cx, cz, HX, HZ);
      if (d < 7 || d > 55 || Math.abs(cz) < 6 && Math.abs(cx) > HX || Math.abs(cx) < 15 && cz < -HZ && cz > -HZ - 30) continue;
      const n = 12 + Math.floor(R() * 14);
      for (let k = 0; k < n; k++) {
        const a = R() * 6.28, rr = Math.sqrt(R()) * 3.2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, h = R.range(7, 12.5), y = heightAt(x, z) - 0.1;
        put('culm', x, y, z, R() * 6.28, [R.range(0.85, 1.3), h, R.range(0.85, 1.3)]);
      }
    }
  }
  { // the hall up the north slope: a stone platform, vermilion posts, white walls, glowing shoji, a green copper roof
    const zc = -(HZ + 19), y0 = heightAt(0, zc) + 0.4, W = 19, D = 11, NP = 8;
    put('plinth', 0, y0 - 1.6, zc, 0, [W + 4, 3.2, D + 3]);
    for (let i = 0; i < 7; i++) put('step', 0, y0 - 0.13 - i * 0.26, zc + (D + 3) / 2 + 0.22 + i * 0.44, 0, [7, 0.26, 0.46]);
    for (let i = 0; i <= NP; i++) { const x = -W / 2 + (i * W) / NP; for (const z of [zc - D / 2, zc + D / 2]) put('pillar', x, y0, z); }
    for (const x of [-W / 2, W / 2]) for (let j = 1; j < 4; j++) put('pillar', x, y0, zc - D / 2 + (j * D) / 4);
    put('wall', 0, y0 + 2.1, zc - D / 2 + 0.3, 0, [W, 4.2, 0.2]);
    for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) put('wall', x, y0 + 2.1, zc, 0, [0.2, 4.2, D]);
    for (let i = 0; i < NP; i++) put('shoji', -W / 2 + (i + 0.5) * (W / NP), y0 + 1.55, zc + D / 2 - 0.5, 0, [W / NP - 0.45, 3.0, 0.08]);
    for (const z of [zc - D / 2, zc + D / 2]) put('beam', 0, y0 + 4.25, z, 0, [W + 0.8, 0.42, 0.36]);
    for (const x of [-W / 2, W / 2]) put('beam', x, y0 + 4.25, zc, 0, [0.36, 0.42, D + 0.8]);
    const ra = W / 2 + 3.0, rb = D / 2 + 2.8, rh = 5.6;
    const roof = new Mesh(roofGeo(ra, rb, rh, 0.7, 1.4), roofM); roof.position.set(0, y0 + 4.45, zc); roof.castShadow = roof.receiveShadow = true; roof.name = 'hall-roof';
    root.add(roof);
    put('beam', 0, y0 + 4.45 + rh + 0.05, zc, 0, [2 * (ra - rb) + 1.2, 0.55, 0.55]);
    // two great paper lanterns under the front eave
    for (const x of [-2.4, 2.4]) { put('chochin', x, y0 + 3.2, zc + D / 2 + 0.8, 0, [0.75, 1.1, 0.75]); halos.push(new Vector3(x, y0 + 3.2, zc + D / 2 + 1.4)); }
  }
  {
    const box = new BoxGeometry(1, 1, 1), cyl = new CylinderGeometry(0.06, 0.07, 1, 7); cyl.translate(0, 0.5, 0);
    const pillar = new CylinderGeometry(0.26, 0.3, 4.3, 14); pillar.translate(0, 2.15, 0);
    const post = mergeGeometries([new BoxGeometry(0.16, 1.1, 0.16).translate(0, 0.55, 0), new BoxGeometry(0.2, 0.08, 0.2).translate(0, 1.14, 0)], false)!;
    const rail = new BoxGeometry(1, 0.09, 0.07);
    const chochin = new SphereGeometry(0.5, 16, 12);
    const shapes: Record<string, Prop> = {};
    const one = (name: string, parts: [BufferGeometry, Material][]) => (shapes[name] = { name, parts: parts.map(([geometry, material]) => ({ geometry, material })), box: null as never });
    one('torii', [[torii.red, lacquer], [torii.black, ink]]); one('toro', [[toro.stone, granite], [toro.glow, paper]]);
    const leafM = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }); leafM.name = 'shrine-bamboo-leaf';
    leafM.colorNode = mix(hex('#2e5a2a'), hex('#79a04a'), mx_noise_float(P3.mul(0.9)).mul(0.5).add(0.5));
    one('post', [[post, lacquer]]); one('rail', [[rail, lacquer]]); one('culm', [[cyl, bamboo], [bambooLeaves(91), leafM]]);
    one('plinth', [[box, granite]]); one('step', [[box, granite]]); one('pillar', [[pillar, lacquer]]); one('wall', [[box, plaster]]); one('shoji', [[box, paper]]); one('beam', [[box, lacquer]]); one('chochin', [[chochin, paper]]);
    for (const [k, mats] of lists) {
      const g = instanceMatrices(shapes[k], mats, { shadow: k !== 'culm' && k !== 'rail' });
      g.traverse((o) => { const im = o as InstancedMesh; if (im.isInstancedMesh) { im.computeBoundingSphere(); im.frustumCulled = true; } });
      g.name = 'shrine-' + k;
      root.add(g);
    }
  }
  { // a soft halo round every light: one quad per light, its centre a vertex attribute (as kit.ts particles(): a sprite material
    // places its quad by positionNode, and does not read an instance matrix)
    const n = halos.length, pos = new Float32Array(n * 12), ctr = new Float32Array(n * 12), idx: number[] = [];
    halos.forEach((p, i) => {
      [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([cx, cy], k) => { pos.set([cx, cy, 0], (i * 4 + k) * 3); ctr.set([p.x, p.y, p.z], (i * 4 + k) * 3); });
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('centre', new BufferAttribute(ctr, 3)); g.setIndex(idx);
    const halo = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true, blending: AdditiveBlending });
    halo.positionNode = attribute<'vec3'>('centre', 'vec3');
    halo.colorNode = vec3(1.0, 0.68, 0.36); halo.scaleNode = vec2(2.2, 2.2);
    halo.opacityNode = smoothstep(1, 0.05, positionGeometry.xy.mul(2).length()).pow(1.6).mul(0.5);
    const hm = new Mesh(g, halo);
    hm.frustumCulled = false; hm.renderOrder = 4; hm.name = 'particles';   // (the lens leaves particles alone)
    root.add(hm);
  }
  // the bamboo fence (the sim's chain of colliders): close-set culms bound by three rails, a thicker post at each end
  {
    const culms: Matrix4[] = [], rails: Matrix4[] = [];
    for (const f of chainSpots(w, 'takegaki')) {
      const tx = Math.cos(f.rot), tz = -Math.sin(f.rot), n = Math.round(f.len / 0.13);
      for (let i = 0; i <= n; i++) {
        const t = (i / n - 0.5) * f.len, x = f.x + tx * t, z = f.z + tz * t, end = i === 0 || i === n;
        culms.push(new Matrix4().compose(new Vector3(x, heightAt(x, z) - 0.05, z), q4.setFromEuler(e4.set(0, R() * 6, 0)), new Vector3(end ? 1.6 : 0.95, end ? 1.85 : R.range(1.45, 1.6), end ? 1.6 : 0.95)));
      }
      // the rails: a culm laid along the fence (turned onto its side, then along the chain), each face
      for (const y of [0.35, 0.85, 1.3]) for (const sd of [-1, 1]) {
        const x = f.x - tz * 0.08 * sd, z = f.z + tx * 0.08 * sd;
        rails.push(new Matrix4().compose(new Vector3(x, heightAt(x, z) + y, z), q4.setFromEuler(e4.set(0, f.rot, Math.PI / 2)), new Vector3(0.7, f.len + 0.1, 0.7)));
      }
    }
    for (const [list, centred, name] of [[culms, false, 'takegaki'], [rails, true, 'takegaki-rails']] as const) {
      if (!list.length) continue;
      const cyl = new CylinderGeometry(0.06, 0.06, 1, 8); if (!centred) cyl.translate(0, 0.5, 0);
      const im = new InstancedMesh(cyl, bamboo, list.length); list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = name;
      root.add(im);
    }
  }

  // ---------- the world kit: stepping stones, cherries and pines on the hills, azaleas, rocks ----------
  const place: Placement[] = [], far: Placement[] = [];
  const P = (to: Placement[], name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => to.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) => !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);
  // stepping stones down the lane between the spawns, and on along each tunnel
  for (let x = -HX - 4; x <= HX + 4; x += 0.95) {
    const z = Math.sin(x * 0.35) * 0.35 + R.range(-0.12, 0.12);
    if (!clearOf(x, z, 0.35)) continue;
    P(place, R.pick(['Rock_Path_Round_Small_1', 'Rock_Path_Round_Small_2', 'Rock_Path_Round_Small_3']), x, z, R.range(1.2, 1.5));
  }
  for (let z = -HZ - 1; z > -HZ - 13; z -= 0.95) P(place, R.pick(['Rock_Path_Square_Smal_1', 'Rock_Path_Square_Smal_2', 'Rock_Path_Square_Smal_3']), R.range(-0.15, 0.15), z, R.range(1.3, 1.6));
  // the hills: cherry trees in bloom and dark pines, azaleas and rocks under them
  const SAKURA = ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4', 'Tree_5'], PINES = ['Pine_1', 'Pine_2', 'Pine_4', 'Pine_5'];
  for (let i = 0; i < 420; i++) {
    const x = (R() - 0.5) * 230, z = (R() - 0.5) * 220, d = sdBox(x, z, HX, HZ);
    if (d < 7 || d > 95 || R() < smooth(40, 95, d) * 0.6) continue;   // the title orbit reaches 6 m past the wall line
    if (Math.abs(z) < 5 && Math.abs(x) > HX && Math.abs(x) < HX + 30) continue;               // the torii tunnels
    if (Math.abs(x) < 13 && z < -HZ && z > -HZ - 28) continue;                                 // the hall and its path
    const pink = R() < 0.55, name = pink ? R.pick(SAKURA) : R.pick(PINES);
    P(d > 13 ? far : place, name, x, z, R.range(0.9, 1.35), undefined, pink ? undefined : Math.floor(R() * 5));   // the warm tints would turn the blossom salmon
  }
  for (let i = 0; i < 300; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 1.3 || d > 22 || Math.abs(z) < 4 && Math.abs(x) > HX) continue;
    P(place, R.pick(['Bush_with_Flowers_1', 'Bush_with_Flowers_1', 'Bush_1', 'Fern_1', 'Rock_Medium_2', 'Plant_Big_2', 'Flower_Group_1', 'Clover_1']), x, z, R.range(0.8, 1.3), undefined, Math.floor(R() * 5));
  }
  // in the court: a scatter of moss tufts and pebbles at the edges of things
  for (const s of solid) for (let k = 0; k < (s.r > 0.6 ? 4 : 2); k++) {
    const a = R() * 6.28, dd = s.r + R.range(0.35, 1.0), x = s.x + Math.cos(a) * dd, z = s.z + Math.sin(a) * dd;
    if (Math.abs(x) < HX && Math.abs(z) < HZ && clearOf(x, z, 0.15) && !inGrass(x, z)) P(place, R.pick(['Clover_1', 'Fern_1', 'Pebble_Round_2', 'Clover_2']), x, z, R.range(0.55, 0.85));
  }
  for (const p of ponds) for (let k = 0; k < 18; k++) { const a = R() * 6.28, dd = p.r + R.range(0.1, 0.8); P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Rock_Medium_2', 'Fern_1']), p.x + Math.cos(a) * dd, p.z + Math.sin(a) * dd, R.range(0.5, 1.1)); }
  root.add(instanceProps(props, place, heightAt));
  { const g = instanceProps(props, far, heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
  // the post lanterns along the long sides, past the fence
  {
    const lp = a2.get('lantern_post');
    if (lp) {
      const at: Placement[] = [];
      for (const sz of [-1, 1]) for (let x = -24; x <= 24; x += 12) { const z = sz * (HZ + 7.2); at.push({ name: 'lantern_post', x, z, rot: sz > 0 ? 0 : Math.PI, scale: 1 }); }
      root.add(instanceProps(a2, at, heightAt));
    }
  }

  tallGrass(w, { lo: '#1e3a26', mid: '#4e8a46', hi: '#d6ecb0', height: 0.9 });
  // petals drifting down over the court, fireflies low over the grass and the ponds
  particles(w, { count: 240, area: [36, 26, 12], mode: 'fall', speed: 0.045, size: [0.07, 0.13], color: '#ffc6dc', color2: '#ff97bd', opacity: 0.9, sway: 2.4, y0: 0 });
  particles(w, { count: 60, area: [34, 24, 2.6], mode: 'drift', speed: 0.05, size: [0.06, 0.11], color: '#e8ff8a', color2: '#ffe27a', opacity: 0.9, additive: true, sway: 2.2, y0: 0.3 });
  return done(w, sun, { react: reactPetals, hudSeat: 0.3 });
}
