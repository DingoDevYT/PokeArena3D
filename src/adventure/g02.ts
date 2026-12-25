import {
  AdditiveBlending, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicNodeMaterial,
  MeshStandardNodeMaterial, PlaneGeometry, Quaternion, Vector2, Vector3, type BufferGeometry,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, float, fract, mix, mx_fractal_noise_float, mx_noise_float, positionWorld, sin, smoothstep, time, uv, vec2, vec3 } from 'three/tsl';
import { done, fog, hex, lights, particles, world, type ArenaView, type World } from '../battle/arenas/kit';
import { plank } from '../world/props';
import { addMerged } from './gym';
import { pacer, type Pace } from './pace';
import * as M from './map';

/* G02 the Market Hall in 3D (05 §2.2, at slice scale): its own zone behind Lanternfair's hall door, its lamps low. One long hall in
   plaster and timber over a stone plinth, a plum-boarded roof on tie-beams, moonlight in the clerestory panes; the stall rows across
   its middle under striped awnings and strings of paper lanterns; the culvert along the north wall, its footbridge to the keeper's
   door and the door's three shutters; the Bell Gallery along the east wall with its stair, its bell, and the watch lamp on the floor
   below it.
   The Lantern Walk's moving parts are cheap: the twelve swinging lamps (and the gallery's three, and the watch lamp's head, and the
   six lanterns) are one instanced lantern mesh, their ropes one more; every lit cell (a lamp's pool, a lamplighter's 4 m glow, the
   carried lantern's) is one instanced additive decal. Everything else is merged by material. Nothing is downloaded. */

export interface G02World {
  view: ArenaView;
  w: World;
  tick(dt: number): void;
  /** this frame's swinging lamps (map.ts g02Lamps), and the extra lit cells: the lamplighters' glows, the carried lantern's */
  lamps(L: ReturnType<typeof M.g02Lamps>, glows: { x: number; y: number; z: number; r: number }[]): void;
  /** the k-th of the six hand lanterns (0-2 the float lanterns, 3-5 the lamplighters'): where it is, or hidden */
  lantern(k: number, x: number, y: number, z: number, on: boolean): void;
  /** how many of the keeper's door's shutters are up (they ease there, or go at once) */
  shutters(n: number, now?: boolean): void;
  /** the watch lamp's heading (map.ts g02Watch) */
  watch(yaw: number): void;
  /** the hall bell rung: it swings and settles */
  ring(): void;
}

const G = M.G02;
const WARM = '#ffb862';

export async function buildG02(onProgress?: (f: number) => void, pace: Pace = { budget: 50 }): Promise<G02World> {
  const slice = pacer(pace);
  const ar = { id: 'adv-g02', name: 'Market Hall', w: 300 * 40, h: 300 * 40, wall: 0, obstacles: [] as unknown[] };
  const w = world(ar, 2207);
  w.heightAt = M.heightG02;
  const { root } = w;
  // ---------- lamps low: a dusky indigo haze, cool light through the clerestory, the lamps' pools the only warmth ----------
  fog(w, '#141625', 16, 95);
  const sun = lights(w, { sky: '#56609a', ground: '#3a2f2a', hemi: 0.95, sun: '#9fb0e8', sunI: 0.55, dir: [0.35, 0.9, 0.25], ambient: 0.1, mapSize: 2048 });
  w.light!.cam = { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 200 };
  const H = G.hall, WH = G.wallH, RIDGE = G.ridge, C = G.culvert;

  // ---------- materials ----------
  const woodM = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 }); woodM.colorNode = plank('#6e4c34', '#3e2a1c', 0.36);
  const deckM = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 }); deckM.colorNode = plank('#8a6646', '#523824', 0.3, positionWorld.x);
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const p = positionWorld, row = p.y.mul(2.4).floor(), along = p.x.add(p.z).mul(1.2).add(row.mul(0.5));
    const h1 = sin(along.floor().mul(91.7).add(row.mul(13.1))).mul(43758.5).fract();
    const jt = smoothstep(0.0, 0.07, p.y.mul(2.4).fract()).mul(smoothstep(0.0, 0.05, along.fract())).mul(smoothstep(1.0, 0.95, along.fract()));
    stoneM.colorNode = mix(hex('#3c3a3a'), mix(hex('#76706a'), hex('#9a928a'), h1), jt.mul(0.85).add(0.15));
  }
  const ironM = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.5 }); ironM.colorNode = hex('#2c2a2a');

  // ---------- the floor: worn flags in the squares, boards down the stall rows ----------
  {
    const z0 = C.z1, geo = new PlaneGeometry(H.x1 - H.x0, H.z1 - z0, 1, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (z0 + H.z1) / 2);
    const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
    const xz = positionWorld.xz, q = xz.mul(vec2(0.62, 0.9)), cell = q.floor(), f = q.fract();
    const h1 = sin(cell.x.mul(127.1).add(cell.y.mul(311.7))).mul(43758.5).fract();
    const jt = smoothstep(0.0, 0.05, f.x).mul(smoothstep(1.0, 0.95, f.x)).mul(smoothstep(0.0, 0.05, f.y)).mul(smoothstep(1.0, 0.95, f.y));
    const low = mx_fractal_noise_float(vec3(xz.mul(0.12), 2), 3, 2, 0.5).mul(0.5).add(0.5);
    const flags = mix(hex('#4a4440'), mix(hex('#8a8077'), hex('#a89c8e'), h1.mul(0.6).add(low.mul(0.4))), jt.mul(0.8).add(0.2));
    const boards = plank('#7a5a3e', '#4a3424', 0.28, positionWorld.x) as unknown as typeof flags;
    // the stall rows' boards, a band 7 m either side of each row
    let row = float(0) as unknown as ReturnType<typeof smoothstep>;
    for (const z of G.rows) row = row.max(smoothstep(3.6, 3.2, xz.y.sub(z).abs()));
    m.colorNode = mix(flags, boards, row.mul(smoothstep(G.rowX + 1, G.rowX, xz.x.abs()))).mul(mix(float(0.7), float(1), smoothstep(0.5, 4, float(H.x1).sub(xz.x.abs()))));
    const floor = new Mesh(geo, m); floor.receiveShadow = true; floor.name = 'terrain';
    root.add(floor);
  }
  onProgress?.(0.2);
  await slice();

  // ---------- the hall: stone plinth and plaster panels on a timber frame, the clerestory, the trusses, the roof ----------
  const walls: BufferGeometry[] = [], timber: BufferGeometry[] = [], roofs: BufferGeometry[] = [], stones: BufferGeometry[] = [], decks: BufferGeometry[] = [], panes: BufferGeometry[] = [];
  const box = (list: BufferGeometry[], a: number, b: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const g = new BoxGeometry(a, b, c); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); list.push(g); return g; };
  {
    const T = 0.5, door = 2.2, kd = G.bridge.hw;
    // the long walls (east, west) and the gables (south with the door to the town, north with the keeper's door)
    for (const s of [-1, 1]) box(walls, T, WH, H.z1 - H.z0 + T * 2, s * (H.x1 + T / 2), WH / 2, 0);
    for (const s of [-1, 1]) box(walls, H.x1 - door, WH, T, s * (H.x1 + door) / 2, WH / 2, H.z1 + T / 2);
    box(walls, door * 2, WH - 4.2, T, 0, 4.2 + (WH - 4.2) / 2, H.z1 + T / 2);
    for (const s of [-1, 1]) box(walls, H.x1 - kd, WH, T, s * (H.x1 + kd) / 2, WH / 2, H.z0 - T / 2);
    box(walls, kd * 2, WH - 3.6, T, 0, 3.6 + (WH - 3.6) / 2, H.z0 - T / 2);
    // the gables' triangles up to the ridge
    for (const z of [H.z0 - T / 2, H.z1 + T / 2]) walls.push(gable(z, T, WH, RIDGE, H.x1 + T));
    // the keeper's alcove behind the north door: its side walls, back and lid
    const A = G.alcove;
    for (const s of [-1, 1]) box(walls, 0.4, 4.2, H.z0 - A.z0, s * (A.hx + 0.2), 2.1, (H.z0 + A.z0) / 2);
    box(walls, A.hx * 2 + 0.8, 4.2, 0.4, 0, 2.1, A.z0 - 0.2);
    box(timber, A.hx * 2 + 0.8, 0.3, H.z0 - A.z0 + 0.4, 0, 4.25, (H.z0 + A.z0) / 2);
    box(decks, A.hx * 2, 0.1, H.z0 - A.z0, 0, -0.05, (H.z0 + A.z0) / 2);
    // the frame: wall posts every 8 m, the sill and the wall plates, a rail at the plinth's top
    for (let z = H.z0; z <= H.z1 + 0.01; z += 8) for (const s of [-1, 1]) box(timber, 0.45, WH, 0.45, s * (H.x1 - 0.05), WH / 2, z);
    for (const s of [-1, 1]) { box(timber, 0.4, 0.4, H.z1 - H.z0, s * (H.x1 - 0.1), WH - 0.2, 0); box(timber, 0.18, 0.22, H.z1 - H.z0, s * (H.x1 - 0.2), 2.2, 0); }
    // the trusses on the post lines: tie-beam, king post, principal rafters, struts
    const run = H.x1, ang = Math.atan2(RIDGE - WH, run), len = Math.hypot(run, RIDGE - WH);
    for (let z = H.z0 + 4; z < H.z1; z += 8) {
      box(timber, H.x1 * 2, 0.45, 0.38, 0, WH + 0.1, z);
      box(timber, 0.34, RIDGE - WH - 0.4, 0.34, 0, (WH + RIDGE) / 2 - 0.1, z);
      for (const s of [-1, 1]) box(timber, len, 0.38, 0.3, s * run / 2, (WH + RIDGE) / 2, z, 0, 0, -s * ang);
      for (const s of [-1, 1]) box(timber, 4.4, 0.26, 0.24, s * 3.4, WH + 2.6, z, 0, 0, s * 0.9);
    }
    box(timber, 0.4, 0.4, H.z1 - H.z0 + 1, 0, RIDGE - 0.2, 0);
    for (const s of [-1, 1]) box(roofs, len + 1.2, 0.2, H.z1 - H.z0 + 1.6, s * run / 2, (WH + RIDGE) / 2 + 0.32, 0, 0, 0, -s * ang);
    // the clerestory: tall panes high in the long walls between the posts, moonlit (unlit, faint)
    for (let z = H.z0 + 4; z < H.z1; z += 8) for (const s of [-1, 1]) { const g = new PlaneGeometry(2.6, 1.8); g.rotateY(-s * Math.PI / 2); g.translate(s * (H.x1 - 0.02), 6.2, z); panes.push(g); }
    // the culvert: its stone faces, its bed, the footbridge to the keeper's door
    box(stones, H.x1 * 2, 1.0, 0.5, 0, -0.5, C.z1 + 0.05);
    box(stones, H.x1 * 2, 1.4, 3.6, 0, -1.4 - 0.7 + 0.1, (C.z0 + C.z1) / 2);
    box(decks, kd * 2, 0.16, C.z1 - C.z0 + 0.6, 0, -0.08, (C.z0 + C.z1) / 2);
    for (const s of [-1, 1]) { box(timber, 0.1, 0.9, C.z1 - C.z0 + 0.6, s * (kd - 0.05), 0.45, (C.z0 + C.z1) / 2); box(timber, 0.14, 0.12, C.z1 - C.z0 + 0.6, s * (kd - 0.05), 0.95, (C.z0 + C.z1) / 2); }
    // the keeper's door's frame (its shutters are their own mesh), a lantern bracket either side
    for (const s of [-1, 1]) box(timber, 0.3, 3.8, 0.6, s * (kd + 0.15), 1.9, H.z0);
    box(timber, kd * 2 + 0.9, 0.4, 0.6, 0, 3.8, H.z0);
  }
  onProgress?.(0.35);
  await slice();

  // ---------- the stall rows: counters, posts and striped awnings; their goods; hooks for the float lanterns ----------
  const awn: BufferGeometry[] = [], goods: BufferGeometry[] = [];
  const PAL = ['#c8a050', '#b04a3a', '#6a8a4a', '#d8c8a0', '#7a5aa0', '#c87a3a', '#4a6a8a'];
  {
    let gi = 0;
    for (const [ri, z] of G.rows.entries()) {
      let a = -G.rowX;
      for (const g of [...G.gaps, G.rowX + 1.5]) {
        const b = g - 1.5;
        if (b - a > 1) {
          const n = Math.max(1, Math.round((b - a) / 2.8)), sw = (b - a) / n;
          for (let k = 0; k < n; k++) {
            const x = a + sw * (k + 0.5), face = (k + ri) % 2 ? 1 : -1;
            box(timber, sw - 0.15, 0.95, 1.7, x, 0.475, z);
            for (const dx of [-1, 1]) for (const dz of [-1, 1]) box(timber, 0.1, 2.5, 0.1, x + dx * (sw / 2 - 0.15), 1.25, z + dz * 0.8);
            // the awning over it, sloping down to the aisle it faces
            box(awn, sw - 0.05, 0.05, 2.3, x, 2.45, z + face * 0.15, face * 0.2);
            // goods on the counter: jars, baskets, a lantern-maker's frames
            for (let j = 0; j < 4; j++) {
              const gx = x - sw / 2 + 0.35 + (j * (sw - 0.7)) / 3, gz = z + ((j + k) % 2 ? 0.35 : -0.35), col = PAL[(gi++ * 3 + j) % PAL.length];
              const geo = (j + gi) % 3 === 0 ? new CylinderGeometry(0.16, 0.18, 0.34, 8) : new BoxGeometry(0.36, 0.26 + ((gi + j) % 3) * 0.08, 0.32);
              geo.translate(gx, 0.95 + 0.17, gz); goods.push(paint(geo, col));
            }
          }
        }
        a = g + 1.5;
      }
    }
    // the hooks: a post with an arm (the lantern hangs off its end)
    for (const h of G.hooks) { box(timber, 0.18, 2.6, 0.18, h.x, 1.3, h.z); box(timber, 0.9, 0.12, 0.12, h.x + 0.4, 2.5, h.z); }
    // the slip: a little landing stage on the culvert's south lip, and a painted post
    box(decks, 2.2, 0.12, 1.2, G.slip.x, -0.02, C.z1 - 0.3);
    box(timber, 0.16, 1.4, 0.16, G.slip.x + 1.3, 0.7, C.z1 + 0.3);
    // crates and sacks against the walls
    for (let k = 0; k < 14; k++) {
      const s = k % 2 ? 1 : -1, z = -40 + k * 6.2 + (k % 3), x = s * (H.x1 - 1.0);
      if (s > 0 && z > G.gallery.z0 - 2 && z < G.stair.z1 + 1) continue;
      const geo = new BoxGeometry(1.0, 0.8, 1.0); geo.rotateY(k * 0.7); geo.translate(x, 0.4, z); goods.push(paint(geo, '#8a6a46'));
      M.addSolid({ x, z, r: 0.7 }, 'g02');
    }
  }
  onProgress?.(0.5);
  await slice();

  // ---------- the Bell Gallery: deck on posts, its rail, the stair, the bell's frame; the watch lamp's post ----------
  const bell = new Group();
  {
    const Gl = G.gallery, St = G.stair, cx = (Gl.x0 + Gl.x1) / 2, hx = (Gl.x1 - Gl.x0) / 2, d = (St.z1 - St.z0) / St.n;
    box(decks, hx * 2, 0.22, Gl.z1 - Gl.z0, cx, Gl.y - 0.11, (Gl.z0 + Gl.z1) / 2);
    box(walls, 0.2, Gl.y - 0.22, Gl.z1 - Gl.z0, Gl.x0 + 0.1, (Gl.y - 0.22) / 2, (Gl.z0 + Gl.z1) / 2);
    for (let z = Gl.z0 + 0.3; z <= Gl.z1; z += 4) box(timber, 0.26, Gl.y, 0.26, Gl.x0 + 0.15, Gl.y / 2, z);
    for (let k = 1; k <= St.n; k++) { const top = Math.min(Gl.y - 0.1, k * 0.3); box(decks, hx * 2, top, d, cx, top / 2, St.z1 - (k - 0.5) * d); }
    // the rails: posts and a hand rail along the open side
    for (let z = Gl.z0; z <= St.z1 - 2.2; z += 2) { const y0 = z > St.z0 ? Math.min(Gl.y - 0.1, Math.ceil((St.z1 - z) / d) * 0.3) : Gl.y; box(timber, 0.1, 1.0, 0.1, Gl.x0 + 0.05, y0 + 0.5, z); }
    box(timber, 0.12, 0.1, Gl.z1 - Gl.z0, Gl.x0 + 0.05, Gl.y + 1.0, (Gl.z0 + Gl.z1) / 2);
    { const L = Math.hypot(St.z1 - 2.2 - St.z0, Gl.y - 0.66), g = box(timber, 0.12, 0.1, L, Gl.x0 + 0.05, (Gl.y + 0.66) / 2 + 1.0, (St.z0 + St.z1 - 2.2) / 2, Math.atan2(Gl.y - 0.66, St.z1 - 2.2 - St.z0)); void g; }
    box(timber, hx * 2, 1.0, 0.1, cx, Gl.y + 0.5, Gl.z0 + 0.05);
    // the bell: a frame on the deck's north end, the bell on its yoke
    const B = G.bell;
    for (const s of [-1, 1]) box(timber, 0.2, 3.0, 0.2, B.x + s * 1.2, Gl.y + 1.5, B.z - 0.6);
    box(timber, 2.7, 0.24, 0.24, B.x, Gl.y + 3.0, B.z - 0.6);
    const bronze = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.75 }); bronze.colorNode = mix(hex('#7a5a22'), hex('#c89a42'), mx_noise_float(vec3(positionWorld.mul(3))).mul(0.5).add(0.5));
    const pts = [[0.02, 0], [0.4, 0.02], [0.38, 0.08], [0.31, 0.24], [0.26, 0.48], [0.22, 0.62], [0.15, 0.7], [0.02, 0.72]].map(([r, y]) => new Vector2(r, y));
    const bg = new LatheGeometry(pts, 18); bg.translate(0, -0.8, 0);
    const bm = new Mesh(bg, bronze); bm.castShadow = false;
    bell.add(bm); bell.position.set(B.x, Gl.y + 2.85, B.z - 0.6); bell.name = 'hall-bell';
    root.add(bell);
    // the crate stacks on the gallery's rail side (cover from the watch lamp): lantern frames waiting for paper
    const Cv = G.gcover;
    for (const [i, z] of Cv.zs.entries()) {
      for (let lv = 0; lv < 3; lv++) { const g = new BoxGeometry(Cv.hx * 2 - lv * 0.12, 0.62, Cv.hz * 2 - lv * 0.3); g.rotateY((lv - 1) * 0.06); g.translate(Cv.x, Gl.y + 0.31 + lv * 0.62, z); goods.push(paint(g, lv % 2 ? '#7a5a3c' : '#8e6a46')); }
      const g = new BoxGeometry(0.5, 0.4, 0.5); g.translate(Cv.x, Gl.y + 2.06, z + (i % 2 ? 0.4 : -0.4)); goods.push(paint(g, '#c8784a'));
    }
    // the watch lamp's post (its head is a lantern, its beam below)
    const Wt = G.watch;
    box(timber, 0.3, 3.2, 0.3, Wt.x, 1.6, Wt.z); box(timber, 0.9, 0.9, 0.9, Wt.x, 0.3, Wt.z);
  }

  // ---------- one draw per material ----------
  const wallM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const p = positionWorld, along = p.x.add(p.z);
    const plaster = mix(hex('#b9ab94'), hex('#d2c6ae'), mx_noise_float(vec3(p.mul(0.7))).mul(0.5).add(0.5));
    // the timber frame's studs every 2 m, a mid rail; the plinth in stone under 2.2 m
    const stud = smoothstep(0.1, 0.06, fract(along.mul(0.5)).sub(0.5).abs().sub(0.42).abs());
    const rail = smoothstep(0.14, 0.09, p.y.sub(5.1).abs());
    const timberC = hex('#4a3424');
    const upper = mix(plaster, timberC, stud.max(rail));
    wallM.colorNode = mix(stoneM.colorNode as never, upper, smoothstep(2.15, 2.25, p.y));
  }
  await slice(); addMerged(root, walls, wallM, 'hall-walls', false);
  await slice(); addMerged(root, timber, woodM, 'hall-timber', false);
  addMerged(root, decks, deckM, 'hall-decks', false);
  addMerged(root, stones, stoneM, 'culvert-stone', false);
  await slice();
  {
    const plum = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide });
    plum.colorNode = mix(plank('#3e2c44', '#24182a', 0.3, positionWorld.z) as never, hex('#4e3a5e'), float(0.25));
    addMerged(root, roofs, plum, 'hall-roof', false);
    const pm = new MeshBasicNodeMaterial({ fog: false }); pm.colorNode = mix(hex('#1e2a4a'), hex('#4a6aa8'), uv().y.mul(0.7).add(mx_noise_float(vec3(positionWorld.mul(0.8))).mul(0.15)));
    addMerged(root, panes, pm, 'clerestory', false);
    const stripe = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: DoubleSide });
    stripe.colorNode = mix(hex('#5a3a6e'), hex('#e6dcc4'), smoothstep(0.45, 0.55, sin(positionWorld.x.mul(5)).mul(0.5).add(0.5)));
    addMerged(root, awn, stripe, 'awnings', false);
    const gm = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, vertexColors: true });
    gm.colorNode = vec3(attribute<'vec3'>('color', 'vec3')).mul(mix(float(0.8), float(1.05), mx_noise_float(vec3(positionWorld.mul(2))).mul(0.5).add(0.5)));
    addMerged(root, goods, gm, 'goods', false);
  }
  // the town's daylight through the south door
  {
    const day = new MeshBasicNodeMaterial({ fog: false }); day.colorNode = mix(hex('#f6ead2'), hex('#bcd6f2'), uv().y);
    const m = new Mesh(new PlaneGeometry(4.4, 4.2), day); m.position.set(0, 2.1, H.z1 + 0.9); m.rotation.y = Math.PI; m.name = 'daylight'; root.add(m);
  }
  // the culvert's water, running east to the keeper's door
  {
    const m = new MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0 });
    const q = positionWorld.xz, ripple = mx_noise_float(vec3(q.mul(vec2(0.5, 1.2)).sub(vec2(time.mul(0.5), 0)), time.mul(0.2)));
    m.colorNode = mix(hex('#0e1a24'), hex('#2a4a5a'), smoothstep(-0.5, 0.9, ripple));
    const water = new Mesh(new PlaneGeometry(H.x1 * 2, C.z1 - C.z0).rotateX(-Math.PI / 2), m); water.position.set(0, C.y, (C.z0 + C.z1) / 2); water.name = 'sea'; water.receiveShadow = true;
    root.add(water);
  }
  onProgress?.(0.65);
  await slice();

  // ---------- the lanterns: one mesh for every lamp, hand lantern and the watch lamp's head; their ropes; the shutters ----------
  const lanternG = (() => {
    const parts: BufferGeometry[] = [];
    const glass = new CylinderGeometry(0.26, 0.22, 0.5, 6); glass.translate(0, -0.3, 0); parts.push(paint(glass, '#ffffff'));
    const cap = new ConeGeometry(0.32, 0.22, 6); cap.translate(0, -0.03 + 0.06, 0); parts.push(paint(cap, '#000000'));
    const foot = new CylinderGeometry(0.24, 0.2, 0.08, 6); foot.translate(0, -0.58, 0); parts.push(paint(foot, '#000000'));
    const ring = new CylinderGeometry(0.04, 0.04, 0.16, 5); ring.translate(0, 0.14, 0); parts.push(paint(ring, '#000000'));
    return mergeGeometries(parts.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g; }), false)!;
  })();
  const lampM = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.3, vertexColors: true });
  {
    const c = attribute<'vec3'>('color', 'vec3').x, flick = mx_noise_float(positionWorld.mul(0.3).add(vec3(0, time.mul(2.2), 0))).mul(0.12).add(1);
    lampM.colorNode = mix(hex('#2a2624'), hex('#ffd9a0'), c);
    lampM.emissiveNode = hex(WARM).mul(c.mul(2.4).mul(flick));
  }
  const NL = G.lamps.length + G.glamps.length, NHAND = 6, NALL = NL + NHAND + 1;
  const lampIM = new InstancedMesh(lanternG, lampM, NALL); lampIM.name = 'lamps'; lampIM.frustumCulled = false; lampIM.castShadow = false;
  root.add(lampIM);
  const ropeG = new CylinderGeometry(0.025, 0.025, 1, 4); ropeG.translate(0, -0.5, 0);
  const ropeIM = new InstancedMesh(ropeG, ironM, NL); ropeIM.name = 'lamp-ropes'; ropeIM.frustumCulled = false; ropeIM.castShadow = false;
  root.add(ropeIM);
  // the pools: a soft warm disc on the floor per lit cell, its rim a little brighter so a lit cell reads as one
  const poolM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  {
    const d = uv().sub(vec2(0.5, 0.5)).length().mul(2);
    poolM.colorNode = hex('#ffa848');
    poolM.opacityNode = smoothstep(1.0, 0.0, d).pow(1.6).mul(0.42).add(smoothstep(1.0, 0.94, d).mul(smoothstep(0.82, 0.93, d)).mul(0.16));
  }
  const poolG = new PlaneGeometry(2, 2); poolG.rotateX(-Math.PI / 2);
  const NPOOL = NL + 8;
  const poolIM = new InstancedMesh(poolG, poolM, NPOOL); poolIM.name = 'pool'; poolIM.frustumCulled = false; poolIM.renderOrder = 2;
  root.add(poolIM);
  // the keeper's door's three shutters: boards that slide up into the lintel
  const shutG = new BoxGeometry(G.bridge.hw * 2 / 3 - 0.04, 3.5, 0.12); shutG.translate(0, 1.75, 0);
  const shutIM = new InstancedMesh(shutG, deckM, 3); shutIM.name = 'shutters'; shutIM.castShadow = false;
  root.add(shutIM);
  // the watch lamp's beam: a long faint cone, additive
  const beamM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  {
    const k = uv().y;
    beamM.colorNode = hex('#ffcf8a');
    beamM.opacityNode = smoothstep(0.0, 0.25, k).mul(smoothstep(1.0, 0.6, k)).mul(0.07).mul(mx_noise_float(positionWorld.mul(0.6).add(vec3(0, time.mul(0.3), 0))).mul(0.3).add(0.85));
  }
  const Wt = G.watch, beamLen = Wt.r, beamG = new CylinderGeometry(Math.tan(Wt.beam) * beamLen, 0.12, beamLen, 16, 1, true);
  beamG.translate(0, beamLen / 2, 0); beamG.rotateX(Math.PI / 2);   // along +z from the head
  const beam = new Mesh(beamG, beamM); beam.position.set(Wt.x, 3.35, Wt.z); beam.renderOrder = 3; beam.name = 'particles';
  // (tilted down a little toward the gallery's deck)
  beam.rotation.order = 'YXZ';
  root.add(beam);
  // paper lanterns strung over the aisles, unlit tonight but for a glow (one draw)
  {
    const paper = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
    paper.colorNode = mix(hex('#6a3a5e'), hex('#c8784a'), uv().y); paper.emissiveNode = hex('#ff9a52').mul(0.18);
    const g = new CylinderGeometry(0.18, 0.18, 0.36, 8), hang: Matrix4[] = [];
    for (const z of [-4.25, 4.25, -13, 13]) for (let x = -22; x <= 22; x += 2.2) hang.push(new Matrix4().makeTranslation(x, 4.6 - Math.sin(((x + 22) / 44) * Math.PI) * 0.5, z));
    const im = new InstancedMesh(g, paper, hang.length); hang.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.name = 'lanterns'; im.castShadow = false;
    root.add(im);
  }
  // dust in the lamplight
  particles(w, { count: 140, area: [26, 46, 6], mode: 'drift', speed: 0.025, size: [0.03, 0.07], color: '#ffd9a8', opacity: 0.4, additive: true, sway: 1.2, y0: 0.6, origin: [0, 0] });
  onProgress?.(0.85);
  await slice();

  const view = done(w, sun, { hudSeat: 0.34 });
  onProgress?.(1);

  // ---------- each frame ----------
  const m4 = new Matrix4(), q = new Quaternion(), pos = new Vector3(), scl = new Vector3(), ex = new Vector3(1, 0, 0), ez = new Vector3(0, 0, 1), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const hand: { x: number; y: number; z: number; on: boolean }[] = Array.from({ length: NHAND }, () => ({ x: 0, y: 0, z: 0, on: false }));
  let shutK = 0, shutTo = 0, watchYaw = Wt.yaw;
  const bellS = { a: 0, v: 0 };
  // the warm tint of a pool by its kind: lamps full, glows a little softer
  const tint = new Color();
  const writeShutters = () => {
    for (let k = 0; k < 3; k++) {
      // (a roll-up shutter: it gathers into the lintel as it goes up)
      const up2 = Math.min(1, Math.max(0, shutK - k)), x = -G.bridge.hw + G.bridge.hw * 2 / 3 * (k + 0.5), sy = Math.max(0.04, 1 - up2);
      shutIM.setMatrixAt(k, m4.compose(pos.set(x, 3.5 * (1 - sy), H.z0 + 0.02), q.identity(), scl.set(1, sy, 1)));
    }
    shutIM.instanceMatrix.needsUpdate = true;
  };
  writeShutters();
  const api: G02World = {
    view, w,
    tick(dt) {
      if (shutK !== shutTo) { shutK = shutK < shutTo ? Math.min(shutTo, shutK + dt * 0.8) : Math.max(shutTo, shutK - dt * 2); writeShutters(); }
      if (Math.abs(bellS.a) + Math.abs(bellS.v) > 1e-3) { bellS.v += (-bellS.a * 16 - bellS.v * 0.8) * dt; bellS.a += bellS.v * dt; bell.rotation.x = bellS.a; }
    },
    lamps(L, glows) {
      let n = 0;
      L.forEach((l, i) => {
        // the lantern hangs at the rope's end, turned with the swing; the rope from the pivot
        q.setFromAxisAngle(l.ax ? ez : ex, l.ax ? l.a : -l.a);
        const pivot = pos.set(l.px, M.G02.swing.pivotY, l.pz);
        ropeIM.setMatrixAt(i, m4.compose(pivot, q, scl.set(1, l.rope, 1)));
        lampIM.setMatrixAt(i, m4.compose(pos.set(l.x, l.y - 0.2, l.z), q, one));
        poolIM.setMatrixAt(n, m4.compose(pos.set(l.x, l.y0 + 0.03, l.z), q.identity(), scl.set(l.r, 1, l.r))); poolIM.setColorAt(n, tint.setScalar(1)); n++;
      });
      for (const g of glows) { if (n >= NPOOL) break; poolIM.setMatrixAt(n, m4.compose(pos.set(g.x, g.y + 0.03, g.z), q.identity(), scl.set(g.r, 1, g.r))); poolIM.setColorAt(n, tint.setScalar(0.62)); n++; }
      poolIM.count = n;
      // the hand lanterns and the watch lamp's head
      hand.forEach((h, k) => lampIM.setMatrixAt(NL + k, h.on ? m4.compose(pos.set(h.x, h.y, h.z), q.identity(), scl.setScalar(0.62)) : hidden));
      lampIM.setMatrixAt(NL + NHAND, m4.compose(pos.set(Wt.x, 3.7, Wt.z), q.setFromAxisAngle(up, watchYaw), scl.setScalar(1.5)));
      lampIM.instanceMatrix.needsUpdate = true; ropeIM.instanceMatrix.needsUpdate = true; poolIM.instanceMatrix.needsUpdate = true;
      if (poolIM.instanceColor) poolIM.instanceColor.needsUpdate = true;
    },
    lantern(k, x, y, z, on) { const h = hand[k]; if (h) { h.x = x; h.y = y; h.z = z; h.on = on; } },
    shutters(n, now) { shutTo = Math.max(0, Math.min(3, n)); if (now) { shutK = shutTo; writeShutters(); } },
    watch(yaw) {
      watchYaw = yaw;
      // the beam leans down to meet the gallery's deck, ~14 m off
      beam.rotation.set(Math.atan2(3.35 - (G.gallery.y + 0.6), 14), yaw, 0);
    },
    ring() { bellS.v += 2.4; },
  };
  // (written once now, so the pools' instance colours exist before the first compile)
  api.lamps(M.g02Lamps(0), [{ x: 0, y: 0, z: 0, r: 1 }]);
  api.watch(Wt.yaw);
  return api;
}

/** a gable end: a triangle of wall thickness t at z, from the wall plate (y0) to the ridge (y1), half-width hx */
function gable(z: number, t: number, y0: number, y1: number, hx: number) {
  const a = z - t / 2, b = z + t / 2;
  const v = [[-hx, y0, a], [hx, y0, a], [0, y1, a], [-hx, y0, b], [hx, y0, b], [0, y1, b]];
  const tri = [[0, 2, 1], [3, 4, 5], [0, 3, 2], [3, 5, 2], [1, 2, 4], [4, 2, 5], [0, 1, 3], [1, 4, 3]];
  const p: number[] = [];
  for (const f of tri) for (const i of f) p.push(...v[i]);
  const g = new BoxGeometry(1, 1, 1).toNonIndexed();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
  return g;
}
/** a vertex colour over a whole geometry (made unindexed) */
function paint(g: BufferGeometry, col: string): BufferGeometry {
  const u = g.index ? g.toNonIndexed() : g;
  if (u !== g) g.dispose();
  const c = new Color(col), n = u.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  u.setAttribute('color', new BufferAttribute(a, 3));
  return u;
}
