import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Quaternion, Vector3,
  type Fog, type HemisphereLight, type Material, type Object3D, type Scene,
} from 'three/webgpu';
import {
  atan, clamp, dot, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalWorld, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeTerrain, done, fog, hex, lights, ownCopy, particles, sc, skyDome, terrain, world, type ArenaView, type World } from '../battle/arenas/kit';
import { instanceProps, loadProps, type Placement } from '../world/props';
import { loadAssets } from '../world/assets';
import { tex } from '../engine/tex';
import { quiet } from '../engine/timeout';
import { claimStake, mergeByMaterial, roofTint, signpost, wood } from './world';
import { pacer, type Pace } from './pace';
import * as M from './map';

/* T02 Lanternfair in 3D (03 §4.1; Region v1's hub, at slice scale): its own zone past R03's rise, built with the arena kit like R03,
   on the same late-morning light.
   - The water: Glassmere to the north, the Wend's two arms south either side of the island, dressed-stone quays dropping to them.
   - The island: the square in setts under strings of paper lanterns, the bell tower on its north side, the Market Hall (G02, its lamps
     low) facing it from the east, the old grain market's open timber hall from the west, market stalls, the lantern quay on the lake.
   - The banks: the Warden post (its pennant, the Claim Board) and the Centre over the west arm, the Mart and the lanes over the east;
     three footbridges; the Ringwall's hills behind.
   - The lantern float (04 C02's scene): 40 lanterns set on the arms at dusk, drifting south (one draw).
   Nothing is downloaded: props.glb and city.glb, as the overworld uses them. */

export interface T02World {
  view: ArenaView;
  w: World;
  tick(dt: number): void;
  /** the lantern float (C02 cleared): lanterns on the arms, drifting downriver; off again with false */
  float(on: boolean): void;
  /** the toll's stake on the quay (C02): pulled once the claim is answered */
  stake(on: boolean): void;
  /** the float's dusk, 0 (the late morning) to 1 (nightfall), eased there over `secs` (0: at once): the sky dome, the fog and the
   *  background, the sun and the sky light all go with it, and come back to the build's own values at 0 */
  dusk(to: number, secs: number): void;
}

// the float's nightfall: a rose-grey haze, the sun low and amber, the sky light a dim violet
const DUSK_FOG = '#9c8290', C_DUSK_FOG = new Color(DUSK_FOG), C_DUSK_SUN = new Color('#ffa868'), C_DUSK_SKY = new Color('#6e6aa6'), C_DUSK_GROUND = new Color('#5c4a4e');

const SIZE = 380, PX = 40;

export async function buildT02(onProgress?: (f: number) => void, pace: Pace = { budget: 50 }): Promise<T02World> {
  const slice = pacer(pace);
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  const cityP = quiet(loadAssets(`${BASE}world/city.glb`));
  const T = M.T02;
  const ar = { id: 'adv-t02', name: 'Lanternfair', w: SIZE * PX, h: SIZE * PX, wall: 0, obstacles: [] };
  const w = world(ar, 4402);
  w.heightAt = M.heightT02;
  const { root, R } = w;

  // ---------- late morning over the basin, a long haze so the lake's far shore and the Ringwall read ----------
  const haze = fog(w, '#d3e4ee', 140, 520);
  const sun = lights(w, { sky: '#a3b9f5', ground: '#dcb898', hemi: 1.6, sun: '#fff0d8', sunI: 2.3, dir: [-0.55, 0.92, 0.38], mapSize: 2048 });
  w.light!.cam = { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 200 };
  const duskU = uniform(0);
  {
    const skyTex = tex('arena/tex/skydome01.png');
    skyDome(w, (dir, elev) => {
      const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
      const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).level(float(0)).rgb;
      const day = mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev));
      // the float's dusk: the horizon in the dusk haze's own colour, a glow over it (amber in the west where the sun went, rose
      // elsewhere), violet higher up, a deep blue overhead; the clouds kept as light and shade on it
      const west = smoothstep(0.3, -0.9, dir.x);
      let d = mix(hex(DUSK_FOG), mix(hex('#d98a86'), hex('#f4a35e'), west), smoothstep(-0.02, 0.05, elev));
      d = mix(d, hex('#8c6896'), smoothstep(0.05, 0.26, elev));
      d = mix(d, hex('#2a3266'), smoothstep(0.24, 0.8, elev));
      const lum = dot(strip, vec3(0.2126, 0.7152, 0.0722));
      return mix(day, d.mul(lum.mul(0.45).add(0.72)), duskU);
    });
  }
  onProgress?.(0.05);
  await slice();

  // ---------- the ground: setts on the square and the lanes, flags on the quays, grass on the greens and the hills ----------
  const Sq = T.square;
  const sdPave = (x: number, z: number) => Math.min(M.sdT02(x, z) + 0.2, 99);
  const sdGreen = (x: number, z: number) => Math.min(M.sdBox(x, z, -16, 38, 8, 14), M.sdBox(x, z, 18, 40, 8, 16), M.sdBox(x, z, -74, 10, 10, 20), M.sdBox(x, z, 80, 2, 10, 26), M.sdBox(x, z, 70, -24, 18, 6));
  const sdSq = (x: number, z: number) => M.sdBox(x, z, Sq.x, Sq.z, Sq.hx, Sq.hz);
  const ground: Parameters<typeof terrain>[1] = {
    size: SIZE, res: 512, grid: 300, height: M.heightT02,
    masks: [sdPave, sdGreen, sdSq],
    shade: ({ xz, a, b, c, fine }) => {
      const walk = a.add(fine.mul(0.3)), green = b.add(fine), sq = c;
      const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      // setts: a grid of small stones, each its own shade, joints dark; on the square in fans of a larger size
      const k = mix(float(2.6), float(1.9), smoothstep(0.5, -0.5, sq)), q = xz.mul(k);
      const cell = q.floor(), f = q.fract(), h1 = sin(cell.x.mul(91.7).add(cell.y.mul(47.3))).mul(43758.5).fract();
      const joint = smoothstep(0.0, 0.1, f.x).mul(smoothstep(1.0, 0.9, f.x)).mul(smoothstep(0.0, 0.1, f.y)).mul(smoothstep(1.0, 0.9, f.y));
      const sett = mix(hex('#6f665c'), mix(hex('#a89a86'), hex('#cfc2aa'), h1.mul(0.7).add(low.mul(0.3))), joint.mul(0.8).add(0.2));
      let grass = mix(hex('#5a9a38'), hex('#8cc250'), low.mul(0.6).add(mid.mul(0.4)));
      grass = grass.mul(mix(float(0.9), float(1.08), smoothstep(0.25, 0.75, mx_noise_float(vec3(xz.x.mul(3.2), xz.y.mul(7.5), 11)).mul(0.5).add(0.5))));
      grass = mix(grass, mix(hex('#3f7a2e'), hex('#5c8f3a'), low), smoothstep(2, 30, a.add(fine.mul(4))).mul(0.6));
      const lawn = mix(hex('#6aa840'), hex('#94c858'), mid);
      const mud = mix(hex('#6d6352'), hex('#8d8068'), low);
      const rock = mix(hex('#7d7266'), hex('#a39684'), smoothstep(0.35, 0.65, mx_noise_float(vec3(xz.mul(0.25), positionWorld.y.mul(0.9))).mul(0.5).add(0.5)));
      let col = mix(sett, grass, smoothstep(-0.05, 0.25, walk));
      col = mix(col, lawn, smoothstep(0.2, -0.2, green));
      // the stone below the waterline: silt and weed
      col = mix(col, mud, smoothstep(-0.3, -0.9, positionWorld.y));
      col = mix(col, hex('#d8cfbf'), smoothstep(0.07, 0.0, mx_worley_noise_float(vec2(xz.mul(1.5)))).mul(smoothstep(0.1, -0.4, walk)).mul(0.25));
      return mix(col, rock, smoothstep(0.78, 0.6, normalWorld.y));
    },
  };
  await bakeTerrain(w, ground, slice);
  terrain(w, ground);
  onProgress?.(0.25);
  await slice();

  // ---------- Glassmere and the Wend's two arms ----------
  const waterM = (flow: number) => {
    const m = new MeshStandardNodeMaterial({ roughness: 0.1, metalness: 0 });
    const q = positionWorld.xz;
    const ripple = mx_noise_float(vec3(q.mul(0.3).add(vec2(time.mul(0.02), time.mul(flow))), time.mul(0.12)));
    const fine2 = mx_noise_float(vec3(q.mul(1.4).add(vec2(time.mul(0.04), time.mul(flow * 2.5))), 3));
    m.colorNode = mix(mix(hex('#2a7f96'), hex('#68c2c8'), smoothstep(-0.6, 0.8, ripple)), hex('#dcf6ef'), smoothstep(0.58, 0.86, fine2).mul(0.25));
    return m;
  };
  {
    const lake = new Mesh(new PlaneGeometry(1100, 700).rotateX(-Math.PI / 2), waterM(0.004)); lake.position.set(0, T.water, T.lakeZ - 350); lake.receiveShadow = true; lake.name = 'sea';
    root.add(lake);
    const armM = waterM(0.14);
    for (const a of T.arms) { const m = new Mesh(new PlaneGeometry(a.hw * 2 + 0.8, 160).rotateX(-Math.PI / 2), armM); m.position.set(a.x, T.water, T.lakeZ + 79.6); m.receiveShadow = true; m.name = 'sea'; root.add(m); }
  }
  {
    // Glassmere's far shore and the Ringwall behind it (one draw, no shadows): a ring of hills round the lake's north half, its
    // waterline 190-280 m off the quay (nearest at the sides, past the terrain's edge), wooded slopes rising to a ridge ~450 m out
    // that the haze turns blue. The lake reads as a lake, not open sea.
    const NA = 120, NR = 16, A0 = -1.95, A1 = 1.95, cx = 0, cz = T.lakeZ;
    const pos: number[] = [], idx: number[] = [];
    const nz = (a: number, s: number) => Math.sin(a * 3.1 + s) * 0.5 + Math.sin(a * 7.3 + s * 2.1) * 0.3 + Math.sin(a * 17.9 + s * 0.7) * 0.2;
    for (let i = 0; i <= NA; i++) {
      const a = A0 + ((A1 - A0) * i) / NA, ca = Math.cos(a);
      const rIn = 192 + 88 * Math.max(0, ca) ** 1.5 + 14 * nz(a, 1);
      const hill = 22 + 14 * nz(a, 4), ridge = 70 + 40 * nz(a * 0.7, 9);
      for (let k = 0; k <= NR; k++) {
        const u = k / NR, r = rIn + u ** 1.25 * 290;
        const s = (e0: number, e1: number) => { const t = Math.min(1, Math.max(0, (u - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
        const y = T.water - 2.5 + s(0, 0.06) * 3.6 + s(0.04, 0.4) * hill * (0.8 + 0.2 * Math.sin(a * 41 + k)) + s(0.42, 0.95) * ridge;
        pos.push(cx + Math.sin(a) * r, y, cz - ca * r);
      }
    }
    for (let i = 0; i < NA; i++) for (let k = 0; k < NR; k++) { const p = i * (NR + 1) + k, q = p + NR + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    const g = new BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const farM = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: DoubleSide });
    const py = positionWorld.y, wd = mx_fractal_noise_float(vec3(positionWorld.xz.mul(0.045), 3), 3, 2, 0.5).mul(0.5).add(0.5);
    let col = mix(hex('#3f6e34'), hex('#2c5530'), smoothstep(0.35, 0.65, wd));
    col = mix(hex('#c9bfa4'), col, smoothstep(-0.6, 1.4, py));   // a pale strand at the waterline
    col = mix(col, mix(hex('#5f7a4c'), hex('#7d8a6e'), wd), smoothstep(40, 95, py));   // bare tops on the ridge
    farM.colorNode = col;
    const shore = new Mesh(g, farM); shore.name = 'far-shore'; shore.castShadow = shore.receiveShadow = false; shore.frustumCulled = false;
    root.add(shore);
  }
  onProgress?.(0.32);
  await slice();

  // ---------- built things: quays, footbridges, the bell tower, the Market Hall, the grain market, the post, stalls, the board ----------
  const built = new Group(); built.name = 't02-built';
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const p = positionWorld, row = p.y.mul(2.6).floor(), along = p.x.add(p.z).mul(1.5).add(row.mul(0.5));
    const cell = along.floor(), h1 = sin(cell.mul(91.7).add(row.mul(13.1))).mul(43758.5).fract();
    const jt = smoothstep(0.0, 0.06, p.y.mul(2.6).fract()).mul(smoothstep(0.0, 0.05, along.fract())).mul(smoothstep(1.0, 0.95, along.fract()));
    stoneM.colorNode = mix(hex('#5d574e'), mix(hex('#958c7c'), hex('#cbbfa8'), h1.mul(0.7).add(mx_noise_float(vec3(p.mul(1.4))).mul(0.15).add(0.15))), jt.mul(0.85).add(0.15));
  }
  const deckM = wood('#9c6a44', '#603a22', 0.3, positionWorld.x), wallM = wood('#b5784a', '#6e4228', 0.24), postM = wood('#5b3a24', '#3a2416', 0.4);
  const plaster = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }); plaster.colorNode = mix(hex('#e9dcc2'), hex('#f6ecd8'), mx_noise_float(vec3(positionWorld.mul(0.9))).mul(0.5).add(0.5));
  const slate = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); slate.colorNode = mix(hex('#3f4a58'), hex('#566476'), mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5));
  const plum = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); plum.colorNode = mix(hex('#4e3a5e'), hex('#6a5280'), mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5));
  const greenM = new MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 }); greenM.colorNode = mix(hex('#3e5b3a'), hex('#557a4a'), mx_noise_float(vec3(positionWorld.mul(2))).mul(0.5).add(0.5));
  const gold = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.7 }); gold.colorNode = hex('#d8a83a');
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); built.add(m); return m; };
  const box = (w: number, h: number, d: number, mat: Material, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => add(new BoxGeometry(w, h, d), mat, x, y, z, ry, rx, rz);
  const solid = (x: number, z: number, hx: number, hz: number, rot = 0) => M.addBox({ x, z, hx, hz, rot }, 't02');
  /** the attic under a gabled roof: a triangular prism (half width hw, length len, roof pitch tanS) on its base yb, the ridge along z
   *  (alongZ) or along x */
  const attic = (hw: number, len: number, tanS: number, yb: number, x: number, z: number, alongZ: boolean, mat: Material) => {
    const r = hw / 0.866, k = (tanS * hw) / (1.5 * r), g = new CylinderGeometry(r, r, len, 3, 1);
    g.rotateX(-Math.PI / 2); g.scale(1, k, 1); if (!alongZ) g.rotateY(Math.PI / 2);
    add(g, mat, x, yb + (r * k) / 2, z);
  };
  {
    // the quays: dressed stone faces from the bed to the walk's lip, round every edge that meets water, a coping course on top
    const I = T.island, W = T.west, E = T.east, Rd = T.road, y0 = T.water - 1.6, y1 = 0.12, hh = (y1 - y0) / 2, ym = (y0 + y1) / 2;
    const runX = (x0: number, x1: number, z: number) => { box(x1 - x0, y1 - y0, 0.8, stoneM, (x0 + x1) / 2, ym, z); box(x1 - x0, 0.14, 1.0, stoneM, (x0 + x1) / 2, y1 + 0.05, z); };
    const runZ = (z0: number, z1: number, x: number) => { box(0.8, y1 - y0, z1 - z0, stoneM, x, ym, (z0 + z1) / 2); box(1.0, 0.14, z1 - z0, stoneM, x, y1 + 0.05, (z0 + z1) / 2); };
    void hh;
    // the lake front: island, both banks
    runX(I.x0, I.x1, I.z0 - 0.4); runX(W.x0 - 40, W.x1, W.z0 - 0.4); runX(E.x0, E.x1 + 40, E.z0 - 0.4);
    // the arms' quays: the island's sides (the gap road's too), the banks' faces (open where the footbridges land)
    runZ(I.z0 - 0.4, I.z1 + 4, I.x0 - 0.4); runZ(I.z0 - 0.4, I.z1 + 4, I.x1 + 0.4);
    const gaps = (x: number, z0: number, z1: number) => { let a = z0; for (const b of T.bridges.filter((q) => Math.abs(q.x - x) < 8).sort((p, q) => p.z - q.z)) { runZ(a, b.z - b.hw, x); a = b.z + b.hw; } runZ(a, z1, x); };
    gaps(W.x1 + 0.4, W.z0 - 0.4, W.z1 + 4); gaps(E.x0 - 0.4, E.z0 - 0.4, E.z1 + 4); void Rd;
    // (the island's faces under the bridges: the deck's ends rest on them)
    // mooring rings and bollards along the lantern quay
    for (let x = I.x0 + 3; x < I.x1 - 2; x += 6) { box(0.4, 0.6, 0.4, stoneM, x, 0.3, I.z0 + 0.5); M.addSolid({ x, z: I.z0 + 0.5, r: 0.3 }, 't02'); }
  }
  {
    // the footbridges: a humped timber deck on stone piers, rails both sides
    for (const b of T.bridges) {
      const n = 10;
      for (let k = 0; k < n; k++) {
        const x0 = -6.2 + (12.4 * k) / n, x1 = -6.2 + (12.4 * (k + 1)) / n, xm = (x0 + x1) / 2, y = M.t02Deck(xm), slope = Math.atan2(M.t02Deck(x1) - M.t02Deck(x0), x1 - x0);
        box(x1 - x0 + 0.05, 0.16, b.hw * 2, deckM, b.x + xm, y - 0.08, b.z, 0, 0, slope);
        for (const s of [-1, 1]) box(x1 - x0 + 0.05, 0.08, 0.1, postM, b.x + xm, y + 0.95, b.z + s * (b.hw - 0.08), 0, 0, slope);
        for (const s of [-1, 1]) box(0.12, 1.0, 0.12, postM, b.x + x0, M.t02Deck(x0) + 0.45, b.z + s * (b.hw - 0.08));
      }
      for (const s of [-1, 1]) box(1.2, 2.2, b.hw * 2 + 0.4, stoneM, b.x + s * 2.6, T.water - 0.6, b.z);
      for (const s of [-1, 1]) { M.addBox({ x: b.x, z: b.z + s * (b.hw - 0.05), hx: 6.4, hz: 0.12, rot: 0 }, 't02'); }
    }
  }
  {
    // the bell tower: a square stone shaft, its belfry open on four sides, a steep slate spire, the bell in the arch, a clock face
    const Tw = T.tower, h = Tw.h, x = Tw.x, z = Tw.z;
    box(h + 0.8, 1.2, h + 0.8, stoneM, x, 0.6, z);
    box(h, 17, h, stoneM, x, 9.5, z);
    box(h + 0.6, 0.6, h + 0.6, stoneM, x, 18.3, z);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(1.1, 4.6, 1.1, stoneM, x + (dx * (h - 1.1)) / 2, 20.9, z + (dz * (h - 1.1)) / 2);
    box(h + 0.6, 0.7, h + 0.6, stoneM, x, 23.5, z);
    const spire = new CylinderGeometry(0, h * 0.78, 9, 4); spire.rotateY(Math.PI / 4); add(spire, slate, x, 28.3, z);
    add(new CylinderGeometry(0.03, 0.05, 2.2, 5), gold, x, 33.6, z);
    add(new CylinderGeometry(0.9, 1.45, 1.9, 14), gold, x, 20.6, z);
    // the door to the square and a clock over it
    box(1.6, 2.6, 0.12, postM, x, 1.3 + 0.6, z + h / 2 + 0.03);
    add(new CylinderGeometry(1.15, 1.15, 0.12, 24), plaster, x, 14.5, z + h / 2 + 0.05, 0, Math.PI / 2);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; box(0.08, 0.22, 0.05, postM, x + Math.sin(a) * 0.95, 14.5 + Math.cos(a) * 0.95, z + h / 2 + 0.13, 0, 0, -a); }
    box(0.07, 0.8, 0.05, postM, x + 0.15, 14.75, z + h / 2 + 0.15, 0, 0, -0.5); box(0.07, 0.6, 0.05, postM, x - 0.2, 14.6, z + h / 2 + 0.16, 0, 0, 1.2);
    solid(x, z, h / 2 + 0.4, h / 2 + 0.4);
  }
  {
    // the Market Hall (G02): a tall hall in stone to the sill, plaster and timber above, a plum slate roof, its doors to the square
    // under a lantern on each post; shut while its lamps are low
    const H = T.hall, x = H.x, z = H.z, wx = H.hx * 2, wz = H.hz * 2;
    box(wx, 2.2, wz, stoneM, x, 1.1, z); box(wx - 0.1, 5.2, wz - 0.1, plaster, x, 4.8, z);
    for (let k = -3; k <= 3; k++) box(0.25, 5.2, 0.25, postM, x - H.hx - 0.05, 4.8, z + k * 2.3);
    box(0.3, 0.3, wz, postM, x - H.hx - 0.05, 7.3, z);
    for (const s of [-1, 1]) box(wx * 0.78, 0.25, wz + 1.2, plum, x + s * H.hx * 0.5, 9.1, z, 0, 0, -s * 0.72);
    attic(H.hx, wz - 0.1, Math.tan(0.72), 6.7, x, z, true, plaster);
    box(0.2, 3.0, 2.6, postM, x - H.hx - 0.1, 1.7, z);
    for (const s of [-1, 1]) box(1.4, 1.4, 0.14, postM, x - H.hx - 0.12, 4.6, z + s * 4.6, Math.PI / 2);
    // the steps
    box(1.4, 0.18, 5, stoneM, x - H.hx - 0.7, 0.09, z); box(0.7, 0.18, 4.2, stoneM, x - H.hx - 0.35, 0.27, z);
    solid(x, z, H.hx + 0.1, H.hz + 0.1);
  }
  {
    // the old grain market: an open timber hall on stone pads, a sod-brown roof, ropes across it (the Corn Exchange opens after the
    // Champion, 26 §6.2)
    const G = T.grain, x = G.x, z = G.z;
    box(G.hx * 2, 0.3, G.hz * 2, stoneM, x, 0.15, z);
    for (const sx of [-1, 1]) for (let k = -2; k <= 2; k++) { box(0.42, 4.4, 0.42, postM, x + sx * (G.hx - 0.4), 2.5, z + k * (G.hz - 0.4) / 2); M.addSolid({ x: x + sx * (G.hx - 0.4), z: z + (k * (G.hz - 0.4)) / 2, r: 0.35 }, 't02'); }
    for (const s of [-1, 1]) box(G.hx * 1.25, 0.22, G.hz * 2 + 1.4, slate, x + s * G.hx * 0.55, 6.3, z, 0, 0, -s * 0.62);
    for (const sx of [-1, 1]) box(0.3, 0.3, G.hz * 2, postM, x + sx * (G.hx - 0.4), 4.75, z);
    // grain bins and sacks inside
    for (let k = 0; k < 5; k++) box(1.2, 1.0, 1.2, wallM, x - 1.6 + (k % 2) * 3.2, 0.8, z - 4 + k * 2);
    // the rope across its east side
    box(0.04, 0.04, G.hz * 2 - 1, wallM, x + G.hx - 0.4, 1.0, z);
    solid(x, z, G.hx, G.hz);
  }
  {
    // the Warden post: a stone hut with a green slate roof, its door to the arm, the pennant's pole; the Claim Board beside it
    const P0 = T.post, x = P0.x, z = P0.z;
    box(P0.hx * 2, 3.4, P0.hz * 2, stoneM, x, 1.7, z);
    for (const s of [-1, 1]) box(P0.hx * 2 + 0.6, 0.2, P0.hz * 1.3, greenM, x, 4.7, z + s * P0.hz * 0.55, 0, s * 0.62);
    attic(P0.hz, P0.hx * 2 - 0.05, Math.tan(0.62), 3.3, x, z, false, stoneM);
    box(0.1, 2.2, 1.2, postM, x + P0.hx + 0.02, 1.1, z);
    for (const dz of [-2.2, 2.2]) { box(0.06, 0.7, 0.7, postM, x + P0.hx + 0.03, 1.9, z + dz); for (const s of [-1, 1]) box(0.05, 0.74, 0.36, greenM, x + P0.hx + 0.06, 1.9, z + dz + s * 0.55); }
    add(new CylinderGeometry(0.06, 0.07, 7, 6), postM, x + P0.hx + 2.6, 3.5, z - P0.hz - 0.8);
    M.addSolid({ x: x + P0.hx + 2.6, z: z - P0.hz - 0.8, r: 0.2 }, 't02');
    solid(x, z, P0.hx, P0.hz);
    // the Claim Board: two posts, a roofed board, papers pinned on it
    const B = T.board;
    for (const s of [-1, 1]) box(0.16, 2.4, 0.16, postM, B.x, 1.2, B.z + s * 1.3);
    box(0.12, 1.3, 2.7, wallM, B.x, 1.55, B.z);
    box(0.7, 0.08, 3.1, greenM, B.x + 0.05, 2.45, B.z, 0, 0, 0.2);
    for (let k = 0; k < 6; k++) box(0.02, 0.36, 0.28, plaster, B.x + 0.08, 1.25 + (k % 2) * 0.48, B.z - 0.95 + Math.floor(k / 2) * 0.82, 0, 0, 0.04 * (k - 3));
    M.addSolid({ x: B.x, z: B.z, r: 1.0 }, 't02');
  }
  {
    // the market stalls on the square (counters under striped awnings), set round its edges so the middle is clear for the fair
    const stripe = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: DoubleSide });
    stripe.colorNode = mix(hex('#d8503c'), hex('#f3ead2'), smoothstep(0.45, 0.55, sin(positionWorld.x.add(positionWorld.z).mul(4.5)).mul(0.5).add(0.5)));
    const stall = (x: number, z: number, ry: number) => {
      const g = new Group(); g.position.set(x, 0, z); g.rotation.y = ry; built.add(g);
      const b = (w2: number, h2: number, d2: number, mat: Material, px: number, py: number, pz: number, rx = 0) => { const m = new Mesh(new BoxGeometry(w2, h2, d2), mat); m.position.set(px, py, pz); m.rotation.x = rx; g.add(m); };
      b(2.6, 0.9, 1.0, wallM, 0, 0.45, 0);
      for (const [px, pz] of [[-1.25, -0.5], [1.25, -0.5], [-1.25, 0.9], [1.25, 0.9]]) b(0.1, 2.4, 0.1, postM, px, 1.2, pz);
      b(3.0, 0.05, 1.9, stripe, 0, 2.45, 0.2, 0.22);
      for (let k = 0; k < 4; k++) b(0.42, 0.3, 0.42, plaster, -0.9 + k * 0.6, 1.05, -0.1);
      M.addBox({ x, z, hx: 1.4, hz: 0.75, rot: ry }, 't02');
    };
    for (const [x, z, ry] of [[-10, 12.5, Math.PI], [-4, 13.5, Math.PI], [7, 13.5, Math.PI], [-10, -10.5, Math.PI / 2], [13.6, 10, -Math.PI / 2], [-8, -26.5, 0.1], [10, -26.6, -0.1]] as const) stall(x, z, ry);
  }
  {
    // the Centre: a long plaster house with a red roof and a sign over its door to the arm; the Mart: blue, over the east arm
    const house = (C: { x: number; z: number; hx: number; hz: number }, roof: Material, face: 1 | -1) => {
      box(C.hx * 2, 3.6, C.hz * 2, plaster, C.x, 1.8, C.z);
      for (const s of [-1, 1]) box(C.hx * 2 + 0.8, 0.22, C.hz * 1.35, roof, C.x, 5.1, C.z + s * C.hz * 0.56, 0, s * 0.64);
      attic(C.hz, C.hx * 2 - 0.05, Math.tan(0.64), 3.5, C.x, C.z, false, plaster);
      box(0.12, 2.4, 1.6, postM, C.x + face * (C.hx + 0.02), 1.2, C.z);
      for (const dz of [-2.6, 2.6]) box(0.06, 0.9, 1.0, postM, C.x + face * (C.hx + 0.03), 2.0, C.z + dz);
      box(0.1, 0.8, 2.6, roof, C.x + face * (C.hx + 0.08), 3.0, C.z);
      solid(C.x, C.z, C.hx, C.hz);
    };
    const red = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); red.colorNode = mix(hex('#b8382c'), hex('#d65442'), mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5));
    const blue = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); blue.colorNode = mix(hex('#2f6fb0'), hex('#4a8ad0'), mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5));
    house(T.centre, red, 1); house(T.mart, blue, -1);
    // their counters out front (the keeper and the clerk stand behind them, as Brambleford's do)
    box(0.8, 1.0, 2.6, wallM, M.SPOTS.keeper2.x + 1.2, 0.5, M.SPOTS.keeper2.z); M.addBox({ x: M.SPOTS.keeper2.x + 1.2, z: M.SPOTS.keeper2.z, hx: 0.4, hz: 1.3, rot: 0 }, 't02');
    box(0.8, 1.0, 2.6, wallM, M.SPOTS.clerk2.x - 1.2, 0.5, M.SPOTS.clerk2.z); M.addBox({ x: M.SPOTS.clerk2.x - 1.2, z: M.SPOTS.clerk2.z, hx: 0.4, hz: 1.3, rot: 0 }, 't02');
  }
  {
    // signposts (two draws for all of them)
    const signs = new Group(), pm = wood('#6b4a30', '#3e2a1a', 0.5), bm = wood('#c9955f', '#8a5a38', 0.16);
    for (const sg of SIGNS2) { const o = signpost(pm, bm); o.position.set(sg.x, M.heightT02(sg.x, sg.z), sg.z); o.rotation.y = sg.yaw; signs.add(o); M.addSolid({ x: sg.x, z: sg.z, r: 0.45 }, 't02'); }
    built.add(signs);
  }
  await slice();
  root.add(mergeByMaterial(built));
  // the Warden pennant (a cloth of its own: it waves)
  const pennant = new Mesh(new PlaneGeometry(1.4, 0.85, 8, 2), (() => { const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }); m.colorNode = mix(hex('#2f5a34'), hex('#e9e2c6'), smoothstep(0.42, 0.46, uv().y).mul(smoothstep(0.58, 0.54, uv().y))); return m; })());
  pennant.position.set(T.post.x + T.post.hx + 2.6 + 0.7, 6.4, T.post.z - T.post.hz - 0.8); pennant.castShadow = true; pennant.name = 'pennant';
  root.add(pennant);
  // the Stakehold's toll stake on the lantern quay (C02)
  const stakeG = claimStake(); stakeG.position.set(T.stake.x, 0, T.stake.z); stakeG.rotation.y = 0.4; root.add(stakeG);
  onProgress?.(0.5);
  await slice();

  // ---------- houses: the world kit's farmhouse in rows along the lanes, roofs in the town's colours ----------
  const props = await propsP;
  const houseList: { x: number; z: number; rot: number; s: number; roof: string }[] = [];
  const ROOFS = ['#b0863c', '#3b8d99', '#8a4a3a', '#5f78b4', '#6b7a3a', '#9a5b3c'];
  const H = (x: number, z: number, rot: number, s = 2.1) => houseList.push({ x, z, rot, s, roof: ROOFS[houseList.length % ROOFS.length] });
  // the east bank's lanes (Mart Lane), the west bank's row behind the post, the gap road's houses, the island's south end
  for (const [x, z, r] of [[52, -18, Math.PI], [62, -18, Math.PI], [72, -18, Math.PI], [72, 6, -Math.PI / 2], [82, 20, -Math.PI / 2], [52, 31, Math.PI], [70, 31, Math.PI],
    [-72, -22, Math.PI], [-80, -4, Math.PI / 2], [-70, 31, Math.PI], [-48, 31, Math.PI],
    [-14, 48, Math.PI / 2], [-14, 30, Math.PI / 2], [16, 50, -Math.PI / 2], [16, 30, -Math.PI / 2]] as const) H(x, z, r);
  {
    const house = props.get('House_1');
    if (house) {
      const groups = new Map<string, typeof houseList>();
      for (const h of houseList) (groups.get(h.roof) ?? groups.set(h.roof, []).get(h.roof)!).push(h);
      const mb = new Matrix4(), mi = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), pos = new Vector3(), scl = new Vector3();
      for (const [roof, list] of groups) {
        const obj = ownCopy(house, 1) as Object3D; roofTint(obj, roof); obj.updateMatrixWorld(true);
        obj.traverse((o) => {
          const m = o as Mesh; if (!m.isMesh) return;
          const im = new InstancedMesh(m.geometry, m.material, list.length);
          list.forEach((h, i) => { mb.compose(pos.set(h.x, -0.05, h.z), q.setFromAxisAngle(up, h.rot), scl.setScalar(h.s)); im.setMatrixAt(i, mi.multiplyMatrices(mb, m.matrixWorld)); });
          im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'building'; root.add(im);
        });
      }
      const bx = house.box;
      for (const h of houseList) M.addBox({ x: h.x, z: h.z, hx: ((bx.max.x - bx.min.x) / 2) * h.s * 0.92, hz: ((bx.max.z - bx.min.z) / 2) * h.s * 0.92, rot: h.rot }, 't02');
    }
  }
  onProgress?.(0.6);
  await slice();

  // ---------- the world kit: the Ringwall's woods, trees on the greens, flowers and planters along the lanes ----------
  const place: Placement[] = [], far: Placement[][] = [[], [], [], []];
  const P = (name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => { if (props.get(name)) place.push({ name, x, z, rot, scale: sc(name, s), tint }); };
  const busy = (x: number, z: number, r: number) => houseList.some((h) => Math.hypot(x - h.x, z - h.z) < r + 5) || Object.values(M.SPOTS).some((s) => s.zone === 't02' && Math.hypot(x - s.x, z - s.z) < r);
  const TREES = ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_5', 'Pine_2', 'Pine_3'], FAR_TREES = ['Pine_1', 'Pine_3', 'Tree_1'];
  for (let i = 0; i < 1100; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * SIZE, z = (R() - 0.5) * SIZE;
    if (z < T.lakeZ - 2 || M.t02Wet(x, z)) continue;
    const d = M.sdT02(x, z);
    if (d < 6 || busy(x, z, 2)) continue;
    P(d > 22 ? R.pick(FAR_TREES) : R.pick(TREES), x, z, R.range(1.0, 1.4), undefined, Math.floor(R() * 5));
    if (d > 22) far[(x > 0 ? 1 : 0) + (z > 30 ? 2 : 0)].push(place.pop()!);
  }
  // trees on the greens inside the walk, and along the gap road
  for (const [x, z] of [[-22, 40], [23, 40], [-74, 16], [-78, 26], [80, -6], [86, 8], [66, -26], [78, -26], [-7, 64], [7, 84], [-7, 90]] as const) { P(R.pick(['Tree_2', 'Tree_5', 'Tree_1']), x, z, R.range(0.9, 1.1), undefined, 1 + Math.floor(R() * 3)); M.addSolid({ x, z, r: 0.5 }, 't02'); }
  for (let i = 0; i < 900; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * 200, z = (R() - 0.5) * 220, d = M.sdT02(x, z);
    if (z < T.lakeZ || M.t02Wet(x, z) || d < 0.8 || d > 16 || busy(x, z, 1)) continue;
    P(R.pick(['Bush_1', 'Bush_with_Flowers_1', 'Fern_1', 'Flower_Group_1', 'Plant_Big_1', 'Rock_Medium_2']), x, z, R.range(0.9, 1.3), undefined, Math.floor(R() * 5));
  }
  for (let i = 0; i < 900; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * 200, z = (R() - 0.5) * 220;
    if (sdGreen(x, z) > -0.5 || M.sdT02(x, z) > -0.3 || busy(x, z, 1.4)) continue;
    P(R.pick(['Clover_1', 'Clover_2', 'Grass_Wispy_1', 'Flower_Single_1', 'Flower_Group_2']), x, z, R.range(0.75, 1.15));
  }
  // reeds where the arms meet the lake
  for (let i = 0; i < 120; i++) { const a = R.pick(T.arms), x = a.x + R.range(-a.hw, a.hw), z = T.lakeZ + 60 + R.range(0, 46); if (Math.abs(x - a.x) < a.hw - 1.4) continue; P(R.pick(['Tall_Grass_1', 'Grass_Wispy_2']), x, z, R.range(1.1, 1.6)); }
  await slice();
  root.add(instanceProps(props, place, M.heightT02));
  for (const q of far) { await slice(); const g = instanceProps(props, q, M.heightT02); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
  onProgress?.(0.75);
  await slice();

  // ---------- the lamps (city.glb), benches and crates; the strings of paper lanterns over the square and the quay ----------
  const lampSpots: [number, number][] = [];
  for (let x = T.island.x0 + 1; x < T.island.x1; x += 9) lampSpots.push([x, T.island.z0 + 1.3]);
  for (const [x, z] of [[-14.5, -12], [16.5, -12], [-14.5, 15], [16.5, 15], [-3, 30], [5, 30], [-3, 58], [5, 58], [-3.5, 86], [3.5, 86], [-38.5, 8], [-38.5, -24], [40.5, 8], [40.5, -20]] as const) lampSpots.push([x, z]);
  try {
    const city = await cityP;
    const fit = (name: string, size: number, axis: 'y' | 'xz') => { const p = city.get(name); if (!p) return 0; const b = p.box; return size / Math.max(0.01, axis === 'y' ? b.max.y - b.min.y : Math.max(b.max.x - b.min.x, b.max.z - b.min.z)); };
    const dress: Placement[] = [];
    const ls = fit('lamp', 4.2, 'y');
    if (ls) for (const [x, z] of lampSpots) { dress.push({ name: 'lamp', x, z, rot: 0, scale: ls }); M.addSolid({ x, z, r: 0.3 }, 't02'); }
    for (const [x, z, r] of [[-6, -8, 0], [8, -8, 0], [-41, 0, Math.PI / 2], [44, 2, -Math.PI / 2], [-6, 22, Math.PI], [8, 22, Math.PI]] as const) { const s = fit('bench', 1.9, 'xz'); if (s) { dress.push({ name: 'bench', x, z, rot: r, scale: s }); M.addSolid({ x, z, r: 0.8 }, 't02'); } }
    for (const [x, z, r] of [[-22, -30, 0.2], [-21, -29, 0.9], [24, -30.5, 0.4], [23.2, -29.6, 0.1], [56.5, 23.6, 0.3], [-13, -28.5, 0.6]] as const) { const s = fit('crate', 1.0, 'y'); if (s) { dress.push({ name: 'crate', x, z, rot: r, scale: s }); M.addSolid({ x, z, r: 0.6 }, 't02'); } }
    const pl = fit('planter', 1.6, 'xz');
    if (pl) for (const [x, z] of [[-13, -15], [15, -15], [-13, 18], [15, 18]] as const) { dress.push({ name: 'planter', x, z, rot: 0, scale: pl }); M.addSolid({ x, z, r: 0.8 }, 't02'); }
    await slice();
    root.add(instanceProps(city, dress, M.heightT02));
  } catch (e) { console.warn('[adventure] t02 lamps', e); }
  // paper lanterns on strings: across the square between its lamps, and along the quay; each sags on its string (one draw each)
  const paper = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  {
    const band = smoothstep(0.08, 0.0, uv().y.sub(0.5).abs().sub(0.36).abs());
    paper.colorNode = mix(hex('#e8743a'), hex('#5a2a18'), band); paper.emissiveNode = mix(hex('#ff9a42'), hex('#ffd27a'), mx_noise_float(vec3(positionWorld.mul(3))).mul(0.5).add(0.5)).mul(0.55);
  }
  const strings: [number, number, number, number][] = [[-14.5, -12, 16.5, 15], [-14.5, 15, 16.5, -12], [-14.5, -12, 16.5, -12], [-14.5, 15, 16.5, 15]];
  for (let k = 0; k + 1 < lampSpots.length && k < 6; k++) strings.push([lampSpots[k][0], lampSpots[k][1], lampSpots[k + 1][0], lampSpots[k + 1][1]]);
  const lanternG = new CylinderGeometry(0.2, 0.2, 0.42, 8); const cordM = new MeshBasicNodeMaterial({ fog: true }); cordM.colorNode = hex('#3a2a1e');
  const hang: Matrix4[] = [], cords: BufferGeometry[] = [];
  for (const [ax, az, bx, bz] of strings) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(3, Math.round(L / 1.9)), y0 = 3.9;
    let px = ax, pz = az, py = y0;
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = y0 - Math.sin(t * Math.PI) * Math.min(1.4, L * 0.05);
      const seg = new BoxGeometry(0.025, 0.025, Math.hypot(x - px, z - pz, y - py)); seg.lookAt(new Vector3(x - px, y - py, z - pz)); seg.translate((x + px) / 2, (y + py) / 2, (z + pz) / 2); cords.push(seg);
      if (k < n) hang.push(new Matrix4().makeTranslation(x, y - 0.32, z));
      px = x; pz = z; py = y;
    }
  }
  const lanterns = new InstancedMesh(lanternG, paper, hang.length); hang.forEach((m, i) => lanterns.setMatrixAt(i, m)); lanterns.computeBoundingSphere(); lanterns.name = 'lanterns';
  root.add(lanterns);
  { const g = mergeGeometries(cords.map((c) => (c.index ? c.toNonIndexed() : c)), false); if (g) { const m = new Mesh(g, cordM); m.name = 'cords'; root.add(m); } }
  // the float: 40 lanterns set on the arms, drifting south and bobbing (hidden until C02's scene)
  const FLOAT = 40, floatM = new InstancedMesh(new CylinderGeometry(0.22, 0.26, 0.34, 8), paper, FLOAT); floatM.name = 'float'; floatM.visible = false; floatM.frustumCulled = false;
  const fl = Array.from({ length: FLOAT }, (_, i) => ({ a: T.arms[i % 2], dx: R.range(-3.2, 3.2), z: T.lakeZ + 2 + R() * 90, v: R.range(0.5, 0.9), ph: R() * 6 }));
  root.add(floatM);
  onProgress?.(0.9);
  await slice();

  // gnats over the reeds, a few leaves over the square
  particles(w, { count: 40, area: [30, 30, 5], mode: 'fall', speed: 0.025, size: [0.04, 0.08], color: '#f4dca0', opacity: 0.5, sway: 1.6, y0: 9, origin: [1, 2] });
  await slice();
  const view = done(w, sun);
  onProgress?.(1);
  let t = 0, floatOn = false;
  const mtx = new Matrix4(), qq = new Quaternion(), up = new Vector3(0, 1, 0), pp = new Vector3(), one = new Vector3(1, 1, 1);
  // the dusk, on the shared rig while this view holds it (its sun, its sky light, the scene's fog) from the build's own values
  // (lights(), fog()); the background is the build's haze colour itself, so its day value is kept here
  let duskK = 0, duskTo = 0, duskRate = 0;
  const L = w.light!, F = w.fog!, bg0 = w.bg!.clone();
  const applyDusk = () => {
    const e = duskK * duskK * (3 - 2 * duskK);
    duskU.value = e;
    const sunL = view.sun, hemi = sunL.parent?.children.find((o) => (o as HemisphereLight).isHemisphereLight) as HemisphereLight | undefined;
    sunL.intensity = L.sunI * (1 - 0.65 * e); sunL.color.copy(L.sun).lerp(C_DUSK_SUN, e);
    if (hemi) { hemi.intensity = L.hemi * (1 - 0.42 * e); hemi.color.copy(L.sky).lerp(C_DUSK_SKY, e); hemi.groundColor.copy(L.ground).lerp(C_DUSK_GROUND, e); }
    const fogO = (root.parent as Scene | null)?.fog as Fog | null | undefined;
    if (fogO) fogO.color.copy(F.color).lerp(C_DUSK_FOG, e);
    w.bg!.copy(bg0).lerp(C_DUSK_FOG, e);
  };
  return {
    view, w,
    dusk(to, secs) {
      duskTo = Math.min(1, Math.max(0, to));
      if (secs <= 0) { duskK = duskTo; applyDusk(); } else duskRate = Math.abs(duskTo - duskK) / secs;
    },
    tick(dt) {
      t += dt; pennant.rotation.y = Math.sin(t * 2.1) * 0.25;
      // (held each frame while any dusk is up: a view shown again puts the rig back on the build's values)
      if (duskK !== duskTo) { duskK = duskK < duskTo ? Math.min(duskTo, duskK + duskRate * dt) : Math.max(duskTo, duskK - duskRate * dt); applyDusk(); }
      else if (duskK > 0) applyDusk();
      if (floatOn) {
        for (let i = 0; i < FLOAT; i++) {
          const f = fl[i]; f.z += f.v * dt; if (f.z > T.lakeZ + 100) f.z = T.lakeZ + 2;
          floatM.setMatrixAt(i, mtx.compose(pp.set(f.a.x + f.dx + Math.sin(t * 0.4 + f.ph) * 0.3, T.water + 0.14 + Math.sin(t * 1.7 + f.ph) * 0.03, f.z), qq.setFromAxisAngle(up, f.ph + t * 0.2), one));
        }
        floatM.instanceMatrix.needsUpdate = true;
      }
    },
    float(on) { floatOn = on; floatM.visible = on; },
    stake(on) { stakeG.visible = on; },
  };
}

/** T02's signposts (read at index.ts's talkables) */
export const SIGNS2: M.Sign[] = [
  { x: 5.6, z: 90, yaw: Math.PI, title: 'Lanternfair', text: 'LANTERNFAIR. Market town on the Wend. Market every day; the lanterns float at nightfall. <k>Wardens\u2019 Gap</k> south.' },
  { x: -39.6, z: 13, yaw: Math.PI / 2, title: 'Lanternfair Centre', text: 'LANTERNFAIR CENTRE and THE WARDEN POST. Over the west arm.' },
  { x: 41.6, z: 13, yaw: -Math.PI / 2, title: 'Mart Lane', text: 'MART LANE. The Lanternfair Mart, over the east arm.' },
  { x: -85, z: 0, yaw: Math.PI / 2, title: 'Westgap Road', text: 'WESTGAP ROAD. Route 5 to the Saddle Stone and Hollowbough. <k>Closed past the farms</k> while the Wardens clear the beech saddle.' },
  { x: 91, z: 0, yaw: -Math.PI / 2, title: 'Redrock Canyon', text: 'REDROCK CANYON. Route 12, east through the red cut. <k>Walkers with five marks or more</k>, by Warden order.' },
  { x: 25, z: -31.2, yaw: Math.PI, title: 'Lantern Quay', text: 'THE LANTERN QUAY. Lanterns are set on the water at nightfall and float down the Wend to the gap. No toll, ever.' },
];
