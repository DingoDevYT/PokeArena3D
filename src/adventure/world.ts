import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Quaternion,
  SphereGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Object3D,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  atan, attribute, clamp, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionWorld, sin, smoothstep, step, texture, time, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { done, fog, hex, lights, ownCopy, sc, skyDome, tallGrass, terrain, world, type ArenaView, type World } from '../battle/arenas/kit';
import { instanceProps, loadProps, plank, type Placement, type Prop } from '../world/props';
import { loadAssets } from '../world/assets';
import { tex } from '../engine/tex';
import { quiet } from '../engine/timeout';
import { rng } from '../world/noise';
import * as M from './map';

/* The slice's world in 3D, built with the arena kit (src/battle/arenas/kit.ts) so it shares the battle's light rig, fog, sky,
   painted terrain, wind, tall grass and near-lens dissolve: the same look as the Sunlit Grove, at the size of a town and a route.
   The kit is written round a sim arena, so the slice hands it one: a 300 m square whose only obstacles are the route's tall-grass
   patches. Buildings are the world kit's farmhouse at several sizes and roof colours; the mill wheel, the jetty, the covered
   bridge and the weir are built here. Nothing is downloaded that the game doesn't already ship (props.glb, camp.glb, the plaza's
   city.glb for lamps, benches, crates and the fountain). */

const SIZE = 300, PX = 40;
const toSim = (m: number) => m * PX + (SIZE * PX) / 2;

export interface SliceWorld {
  view: ArenaView;
  w: World;
  /** per-frame animation (the mill wheel) */
  tick(dt: number): void;
  /** where each building's door is, by id */
  doors: Record<string, { x: number; z: number }>;
  /** the Stakehold's claim stake at the Old Ring */
  stakeAt(where: 'edge' | 'centre'): void;
  /** Kingpost Bridge's bar off (S13) or on, and Juno's note on its post */
  gateOpen(open: boolean): void;
  /** the Threshing Barn's doors: barred until the First Ring, then open */
  barnOpen(open: boolean): void;
  /** the buildings' instanced parts: index.ts lets only those near the walker cast shadows (the sun's box is 64 m across) */
  buildings: InstancedMesh[];
  /** the Mart's stall */
  mart: Group;
  /** set pieces hidden past 100 m of the lens (index.ts render) */
  far: { o: Object3D; x: number; z: number }[];
}

const ROOF: Record<string, string> = { mill: '#9a5b3c', centre: '#d04a3c', barn: '#8c3a2c', gatehouse: '#46704a', house: '#3b8d99', bothy: '#5c6670' };
const HOUSE_ROOFS = ['#3b8d99', '#5f78b4', '#b0863c', '#3b8d99'];

export async function buildWorld(onProgress?: (f: number) => void): Promise<SliceWorld> {
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  const campP = quiet(loadAssets(`${BASE}world/camp.glb`));
  const lampP = quiet(loadAssets(`${BASE}world/city.glb`));
  const ar = {
    id: 'adv-slice', name: 'Brambleford', w: SIZE * PX, h: SIZE * PX, wall: 0,
    obstacles: M.GRASS.map((g) => ({ kind: 'grass', x: toSim(g.x), y: toSim(g.z), r: g.r * PX })),
  };
  const w = world(ar, 3101);
  w.heightAt = M.heightOver;
  const { root, R } = w;
  onProgress?.(0.05);

  // ---------- light and sky: the Grove's late morning ----------
  const haze = fog(w, '#cfe4f2', 110, 300);
  const sun = lights(w, { sky: '#a3b9f5', ground: '#dcb898', hemi: 1.6, sun: '#fff0d8', sunI: 2.3, dir: [-0.55, 0.92, 0.38], mapSize: 2048 });
  // the shadow map follows the walker (SliceGame moves the sun each frame): 64 m across instead of the whole map
  w.light!.cam = { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 200 };
  {
    const skyTex = tex('arena/tex/skydome01.png');
    skyDome(w, (dir, elev) => {
      const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
      // (sampled at mip 0: where the azimuth wraps, due north, the derivatives jump and the mip chain drew a white seam down the sky)
      const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).level(float(0)).rgb;
      return mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev));
    });
  }

  // ---------- terrain: grass, dirt lanes, sandy banks, deeper turf off the walk ----------
  const sdBank = (x: number, z: number) => M.sdWater(x, z) - 3.2 + M.vnoise(x * 0.4, z * 0.4) * 0.8;
  terrain(w, {
    size: 340, res: 512, grid: 280, height: M.heightOver,
    masks: [M.sdPath, sdBank, M.sdWalkOver],
    shade: ({ xz, a, b, c, fine }) => {
      const edge = a.add(fine), bank = b.add(fine);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let dirt = mix(hex('#b8784a'), hex('#dca472'), low.mul(0.75).add(mid.mul(0.25)));
      const grit = smoothstep(0.07, 0.0, mx_worley_noise_float(vec2(xz.mul(5.5))));
      dirt = mix(dirt, hex('#ecc79a'), grit.mul(0.4)).mul(mix(float(0.78), float(1), smoothstep(-0.9, -0.05, edge)));
      let sand = mix(hex('#d9bd8a'), hex('#efdcb0'), low.mul(0.7).add(mid.mul(0.3)));
      sand = mix(sand, hex('#7d6e50'), smoothstep(-1.2, -2.6, bank));
      let grass = mix(hex('#5a9a38'), hex('#8cc250'), low.mul(0.6).add(mid.mul(0.4)));
      grass = mix(grass, hex('#a3cf62'), smoothstep(0.62, 0.9, mid).mul(0.35));
      const dabs = mx_noise_float(vec3(xz.x.mul(3.2), xz.y.mul(7.5), 11)).mul(0.5).add(0.5);
      grass = grass.mul(mix(float(0.9), float(1.08), smoothstep(0.25, 0.75, dabs)));
      grass = mix(hex('#467f34'), grass, smoothstep(0.0, 0.3, edge));
      const outside = smoothstep(0.5, 8, c.add(fine.mul(4)));
      grass = mix(grass, mix(hex('#3f7a2e'), hex('#5c8f3a'), low), outside.mul(0.65));
      let col = mix(dirt, grass, smoothstep(-0.015, 0.015, edge));
      col = mix(col, sand, smoothstep(0.1, -0.1, bank));
      return col;
    },
  });
  onProgress?.(0.3);

  // ---------- water: one sheet under the whole map; the riverbed and the sea dip below it ----------
  {
    const geo = new PlaneGeometry(520, 520, 1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 });
    const q = positionWorld.xz;
    const ripple = mx_noise_float(vec3(q.mul(0.35).add(vec2(time.mul(0.05), time.mul(0.12))), time.mul(0.15)));
    const fine2 = mx_noise_float(vec3(q.mul(1.6).add(vec2(time.mul(0.2), time.mul(-0.15))), 3));
    let c = mix(hex('#23748a'), hex('#5fbfc4'), smoothstep(-0.6, 0.8, ripple));
    c = mix(c, hex('#d8f6ef'), smoothstep(0.55, 0.85, fine2).mul(0.3));
    mat.colorNode = c;
    const water = new Mesh(geo, mat); water.position.y = M.WATER_Y; water.receiveShadow = true; water.name = 'sea';
    root.add(water);
  }

  // ---------- the world kit ----------
  const props = await propsP;
  onProgress?.(0.45);
  const place: Placement[] = [], far: Placement[][] = [[], [], [], []];
  const P = (name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => place.push({ name, x, z, rot, scale: sc(name, s), tint });
  const busy: M.Circle[] = [];   // spots the scatter keeps clear (buildings, the pen, people)
  for (const b of M.BUILDINGS) busy.push({ x: b.x, z: b.z, r: 3.4 * b.s });
  busy.push({ x: M.PEN.x, z: M.PEN.z, r: 10 }, { x: 6, z: -112, r: 8 }, { x: M.GREEN.x, z: M.GREEN.z, r: M.GREEN.r + 1 }, { x: M.MART_STALL.x + 0.6, z: M.MART_STALL.z, r: 6.8 }, { x: M.GROTTO.x - 3, z: M.GROTTO.z, r: 8 });
  const clear = (x: number, z: number, pad = 0) => !busy.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad);
  const inGrassP = (x: number, z: number, pad = 0.3) => M.GRASS.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + pad);

  // forest: pines and broadleaves on the rising ground west and north, thinning toward the river
  const TREES = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5', 'Tree_1', 'Tree_2', 'Tree_3', 'Tree_5'], FAR_TREES = ['Pine_1', 'Pine_3', 'Pine_4', 'Tree_1', 'Tree_3'];
  for (let i = 0; i < 1050; i++) {
    const x = (R() - 0.5) * 320, z = (R() - 0.5) * 320, d = M.sdWalkOver(x, z), wd = M.sdWater(x, z);
    if (d < 4 || wd < 4 || R() < M.smooth(50, 120, d) * 0.7) continue;
    if (x > 22 && R() < 0.7) continue;   // the river side: open meadow
    if (Math.hypot(x - (M.GROTTO.x - 4), z - M.GROTTO.z) < 11) continue;   // the grotto's knoll is bare rock
    // the far forest uses five of the nine trees (each type is two draws in each quadrant it shows in: 23 §3's 350 budget)
    const name = d > 12 ? R.pick(FAR_TREES) : R() < 0.55 ? R.pick(TREES.slice(0, 5)) : R.pick(TREES.slice(5));
    P(name, x, z, R.range(0.95, 1.4), undefined, Math.floor(R() * 5));
    if (d > 12) far[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push(place.pop()!);
  }
  // the walk's green edge: bushes, big plants, ferns and a few rocks
  for (let i = 0; i < 1400; i++) {
    const x = (R() - 0.5) * 300, z = (R() - 0.5) * 300, d = M.sdWalkOver(x, z), wd = M.sdWater(x, z);
    if (d < 0.6 || d > 14 || wd < 2.5) continue;
    if (!clear(x, z)) continue;
    P(R.pick(['Bush_1', 'Bush_1', 'Bush_with_Flowers_1', 'Plant_Big_1', 'Plant_Big_2', 'Fern_1', 'Fern_1', 'Plant_1', 'Flower_Group_1', 'Rock_Medium_2']), x, z, R.range(0.9, 1.4), undefined, Math.floor(R() * 5));
  }
  // reeds and wispy grass along the west bank (R01's reed beds)
  for (let i = 0; i < 700; i++) {
    const z = (R() - 0.5) * 260, x = M.RIVER_X - R.range(-0.5, 5.5);
    if (M.sdWalkOver(x, z) < 0.2 || z > 100 || (Math.abs(z - (M.JETTY.z0 + M.JETTY.z1) / 2) < 3)) continue;
    if (Math.abs(z - M.BRIDGE.z) < 4) continue;
    P(R.pick(['Tall_Grass_1', 'Tall_Grass_1', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Grass_1']), x, z, R.range(1.1, 1.8));
  }
  // inside the walk: clover, wispy grass, flowers and pebbles, off the lanes, out of the tall grass
  for (let i = 0; i < 3400; i++) {
    const x = -112 + R() * 172, z = (R() - 0.5) * 260;
    if (M.sdWalkOver(x, z) > -0.5 || M.sdPath(x, z) < 0.6 || inGrassP(x, z) || !clear(x, z, -3)) continue;
    P(R.pick(['Clover_1', 'Clover_2', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Grass_1', 'Grass_1', 'Flower_Single_1', 'Flower_Single_2', 'Flower_Group_2', 'Pebble_Round_2', 'Pebble_Round_4']), x, z, R.range(0.75, 1.2));
  }
  // a few trees inside the town and along the route (shade, and something to walk round)
  const SHADE: [string, number, number, number][] = [
    // (the green's east tree stands clear of the Mart: at (4, 70) the clerk's talk shot sat inside its canopy, bug hunt V9)
    ['Tree_2', -24, 84, 1.2], ['Tree_1', 6, 79, 1.05], ['Tree_3', -27, 80, 1.25], ['Tree_5', -2, 97, 1.1], ['Tree_1', -38, 102, 1.1],
    ['Tree_2', -12, 12, 1.2], ['Tree_3', 19, 18, 1.15], ['Tree_1', -11, -62, 1.2], ['Tree_5', 17, -32, 1.1], ['Tree_2', -16, -102, 1.25], ['Pine_2', 26, -98, 1.1],
  ];
  for (const [n, x, z, s] of SHADE) {
    P(n, x, z, s, undefined, Math.floor(R() * 5));
    M.addSolid({ x, z, r: 0.6 * s });
  }
  // rocks on the route (cover in the meadows)
  for (const [x, z, s] of [[-12, 4, 1.3], [16, -24, 1.1], [-14, -70, 1.4], [14, -82, 1.0], [-20, 40, 1.2]] as const) {
    P(R.pick(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']), x, z, s * 2.2);
    M.addSolid({ x, z, r: 0.75 * s });
  }
  // flower beds in the town gardens
  for (const b of M.BUILDINGS) if (b.kind === 'house' || b.kind === 'mill') {
    for (let k = 0; k < 7; k++) {
      const f = M.front(b, 4.2 * b.s), side = (k - 3) * 0.9;
      const x = f.x + Math.cos(b.rot) * side * 1.2 + R.range(-0.3, 0.3), z = f.z - Math.sin(b.rot) * side * 1.2 + R.range(-0.3, 0.3);
      if (M.sdPath(x, z) > 0.4) P(R.pick(['Flower_Group_1', 'Flower_Group_2', 'Bush_with_Flowers_1']), x, z, R.range(0.8, 1.1));
    }
  }

  // fences: the Partner Pen (open to the east, toward the yard) and the town's paddock by the coop
  const fence = props.get('Fence_1') ?? props.get('Fence_2');
  const fenceLine = (x0: number, z0: number, x1: number, z1: number) => {
    if (!fence) return;
    const len = Math.max(fence.box.max.x - fence.box.min.x, fence.box.max.z - fence.box.min.z), alongX = fence.box.max.x - fence.box.min.x >= fence.box.max.z - fence.box.min.z;
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / len)), ang = Math.atan2(z1 - z0, x1 - x0);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      place.push({ name: fence.name, x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rot: -ang + (alongX ? 0 : Math.PI / 2), scale: L / n / len });
    }
    M.addBox({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: L / 2, hz: 0.2, rot: Math.atan2(-(z1 - z0), x1 - x0) });
  };
  const { x: px, z: pz, hx: phx, hz: phz } = M.PEN;
  fenceLine(px - phx, pz - phz, px + phx, pz - phz);
  fenceLine(px - phx, pz - phz, px - phx, pz + phz);
  fenceLine(px - phx, pz + phz, px + phx, pz + phz);
  fenceLine(px + phx, pz - phz, px + phx, pz - phz + 3);
  fenceLine(px + phx, pz + phz - 3, px + phx, pz + phz);
  fenceLine(-46, 60, -46, 47);

  // ---------- Shepherd's Spur: dry-stone walls along the lane, the two stile walls, the sheepfolds (the route's own rocks,
  // instanced with them: no draw of their own) ----------
  {
    const rocks = ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'].filter((n) => props.get(n));
    const stone = (x: number, z: number, w: number) => {
      const name = R.pick(rocks), b = props.get(name)!.box, size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.01);
      place.push({ name, x, z, rot: R() * Math.PI * 2, scale: (w * R.range(0.85, 1.15)) / size });
    };
    const wallLine = (x0: number, z0: number, x1: number, z1: number, keep: (x: number, z: number) => boolean = () => true) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 0.75));
      for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n; if (keep(x, z)) stone(x, z, 0.95); }
    };
    // the lane's walls: both sides of the Spur, a metre past the walk, wherever nothing else is
    const S = M.SPUR;
    for (let i = 1; i < S.length; i++) {
      const [ax, az] = S[i - 1], [bx, bz] = S[i], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let t = 0; t <= L; t += 0.75) for (const side of [-1, 1]) {
        const k = M.SPUR_HW + 1.1, x = ax + ((bx - ax) * t) / L + nx * k * side, z = az + ((bz - az) * t) / L + nz * k * side;
        if (z > 40 || M.sdWalkOver(x, z) < 0.5 || M.sdWater(x, z) < 3 || Math.hypot(x - M.RING.x, z - M.RING.z) < M.RING.r + 9 || Math.hypot(x - M.BARROW.x, z - M.BARROW.z) < M.BARROW.r + 2) continue;
        stone(x, z, 0.95);
      }
    }
    // the stile walls across the lane, each with its gap (Moray's dog sleeps in the first)
    for (const w of [M.STILE, M.STILE2]) {
      wallLine(w.x0, w.z, w.gap[0], w.z); wallLine(w.gap[1], w.z, w.x1, w.z);
      M.addBox({ x: (w.x0 + w.gap[0]) / 2, z: w.z, hx: (w.gap[0] - w.x0) / 2, hz: 0.45, rot: 0 });
      M.addBox({ x: (w.gap[1] + w.x1) / 2, z: w.z, hx: (w.x1 - w.gap[1]) / 2, hz: 0.45, rot: 0 });
    }
    // the sheepfolds: round walls with a gap toward the lane
    for (const f of M.FOLDS) {
      const n = Math.round((Math.PI * 2 * f.r) / 0.75);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, da = Math.atan2(Math.sin(a - f.gap), Math.cos(a - f.gap));
        if (Math.abs(da) < 0.32) continue;
        stone(f.x + Math.sin(a) * f.r, f.z + Math.cos(a) * f.r, 0.9);
      }
    }
    // gorse, heather and ferns on the spur top and round the ring
    for (let i = 0; i < 160; i++) {
      const a = R() * Math.PI * 2, r = R.range(M.RING.r + 7, M.RING.r + 30), x = M.RING.x + Math.sin(a) * r, z = M.RING.z + Math.cos(a) * r;
      if (M.sdWalkOver(x, z) < 0.6) continue;
      P(R.pick(['Bush_1', 'Bush_with_Flowers_1', 'Fern_1', 'Plant_1', 'Rock_Medium_2']), x, z, R.range(0.8, 1.2), undefined, Math.floor(R() * 5));
    }
  }

  grottoRocks(props, place, R);
  // rocks sit down into a slope (part 4 polish): on the lowest ground under their footprint, so none floats on the hills' rise
  const foot = new Map<string, number>();
  for (const p of place) if (p.name.startsWith('Rock_')) { const b = props.get(p.name)?.box; if (b) foot.set(p.x + '|' + p.z, (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * p.scale) / 2); }
  root.add(instanceProps(props, place, (x, z) => { const r = foot.get(x + '|' + z); return r ? M.settleY(M.heightOver, x, z, r, 0.1) : M.heightOver(x, z); }));
  for (const q of far) { const g = instanceProps(props, q, M.heightOver); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
  onProgress?.(0.6);

  // ---------- buildings: the world kit's farmhouse, sized and roofed per kind ----------
  const house = props.get('House_1')!, coop = props.get('ChickenCoop_1');
  const doors: SliceWorld['doors'] = {};
  const buildingMeshes: InstancedMesh[] = [];
  let hi = 0;
  // buildings sharing a model and a roof colour are one instanced draw per part (the town's 11 were ~44 draws a pass)
  const kinds = new Map<string, { prop: Prop; roof: string; list: { b: M.Building; y: number; rot: number }[] }>();
  // G01's Threshing Barn is a model of its own (a weatherboarded barn with its midstrey porch and threshing doors), not the farmhouse
  let barnSet: ((open: boolean) => void) | null = null;
  for (const b of M.BUILDINGS) {
    if (b.kind === 'barn') {
      const y = Math.min(M.heightOver(b.x, b.z), ...[-6, 6].flatMap((dx) => [-8, 8].map((dz) => M.heightOver(b.x + dx, b.z + dz)))) - 0.05;
      const tb = threshingBarn(R);
      // each part one instance at the barn's place: an InstancedMesh's sphere is in the world's frame, so index.ts's shadow cut reads it
      const mw = new Matrix4().compose(new Vector3(b.x, y, b.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), b.rot), new Vector3(1, 1, 1));
      const mk = (geo: BufferGeometry, mat: Material, name: string) => {
        const im = new InstancedMesh(geo, mat, 1); im.setMatrixAt(0, mw); im.computeBoundingSphere();
        im.castShadow = im.receiveShadow = true; im.name = name; root.add(im); buildingMeshes.push(im); return im;
      };
      for (const p of tb.parts) mk(p.geo, p.mat, 'building');
      const shut = mk(tb.shut.geo, tb.shut.mat, 'building'), open = mk(tb.open.geo, tb.open.mat, 'building');
      barnSet = (o) => { shut.visible = !o; open.visible = o; };
      barnSet(false);
      // footprints: the barn and its porch (the doors' front left free), turned as the model is
      const c = Math.cos(b.rot), s = Math.sin(b.rot), toW = (lx: number, lz: number) => ({ x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c });
      for (const f of tb.foot) { const p = toW(f.x, f.z); M.addBox({ x: p.x, z: p.z, hx: f.hx, hz: f.hz, rot: b.rot }); }
      for (const f of tb.posts) { const p = toW(f.x, f.z); M.addSolid({ x: p.x, z: p.z, r: f.r }); }
      doors[b.id] = toW(0, tb.doorZ + 1.4);
      continue;
    }
    const prop = b.kind === 'coop' ? coop : house;
    if (!prop) continue;
    const rot = b.rot + (b.kind === 'coop' ? 0 : HOUSE_TURN);
    const y = Math.min(M.heightOver(b.x, b.z), ...[-3, 3].flatMap((dx) => [-3, 3].map((dz) => M.heightOver(b.x + dx, b.z + dz)))) - 0.05;
    const roof = b.kind === 'coop' ? '' : b.kind === 'house' ? HOUSE_ROOFS[hi++ % HOUSE_ROOFS.length] : ROOF[b.kind];
    const k = prop.name + roof;
    (kinds.get(k) ?? kinds.set(k, { prop, roof, list: [] }).get(k)!).list.push({ b, y, rot });
    // footprint: the prop's box, turned as the model is
    const bx = prop.box, hx = ((bx.max.x - bx.min.x) / 2) * b.s * 0.92, hz = ((bx.max.z - bx.min.z) / 2) * b.s * 0.92;
    M.addBox({ x: b.x, z: b.z, hx, hz, rot });
    doors[b.id] = M.front(b, Math.max(hx, hz) + 1.2);
  }
  {
    const mb = new Matrix4(), mi = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), pos = new Vector3(), scl = new Vector3();
    for (const { prop, roof, list } of kinds.values()) {
      const obj = ownCopy(prop, 1);
      if (roof) roofTint(obj, roof);
      obj.updateMatrixWorld(true);
      obj.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const im = new InstancedMesh(m.geometry, m.material, list.length);
        list.forEach(({ b, y, rot }, i) => {
          mb.compose(pos.set(b.x, y, b.z), q.setFromAxisAngle(up, rot), scl.setScalar(b.s));
          im.setMatrixAt(i, mi.multiplyMatrices(mb, m.matrixWorld));
        });
        im.castShadow = im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = 'building';
        root.add(im); buildingMeshes.push(im);
      });
    }
  }
  // the mill's wheel on the river side, turning
  const wheel = millWheel();
  {
    const b = M.BUILDINGS.find((x) => x.id === 'mill')!;
    wheel.position.set(b.x + 4.4, 1.1, b.z + 1.5); wheel.rotation.y = 0;
    root.add(wheel);
  }
  // the jetty, Kingpost's covered bridge, the weir
  const jettyG = jetty(), weirG = weir();
  const bridgeG = coveredBridge();
  root.add(jettyG, bridgeG, weirG);
  const barBox: M.Box = { x: M.BRIDGE.x0 + 0.6, z: M.BRIDGE.z, hx: 0.6, hz: M.BRIDGE.hw + 1, rot: 0 };
  M.addBox(barBox);   // the bar across the bridge (off once S13 opens it)
  // Juno's note on the bar's post (S13): pinned there once the bridge opens
  const note = new Mesh(new PlaneGeometry(0.34, 0.44), (() => { const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide }); m.colorNode = mix(hex('#f3ecd8'), hex('#5a4a3a'), smoothstep(0.42, 0.5, mx_noise_float(vec3(positionWorld.mul(40))).abs()).mul(step(0.12, uv().y)).mul(step(uv().y, 0.85)).mul(0.5)); return m; })());
  note.position.set(M.BRIDGE.x0 + 0.6 - 0.19, 1.15, M.BRIDGE.z - M.BRIDGE.hw - 0.3); note.rotation.y = -Math.PI / 2; note.visible = false; note.name = 'juno-note';
  root.add(note);
  // the Old Ring's stones and the Ringbarrow's door (one draw: one stone), the grotto's dark, and the Stakehold's claim stake
  root.add(oldRing(R), grottoDark());
  // Brambleford's Mart: a counter under a striped awning (15 §4.2)
  const mart = martStall();
  root.add(mart);
  const stake = claimStake();
  root.add(stake);
  onProgress?.(0.7);

  // ---------- camp, signs, lamps ----------
  const camp = await campP;
  const campG = instanceProps(camp, [{ name: 'tent', x: -6, z: -18, rot: 0.9, scale: 1.2 }, { name: 'campfire', x: -1.5, z: -14.5, rot: 0, scale: 1 }], M.heightOver);
  root.add(campG);
  M.addSolid({ x: -6, z: -18, r: 2.2 }); M.addSolid({ x: -1.5, z: -14.5, r: 0.7 });
  // signposts: a timber post and a board (the Let's Go sign rip rests flat in its rig's pose, so it isn't used)
  {
    // every signpost in two draws (its post and rim, its board)
    const signs = new Group(), postM = wood('#6b4a30', '#3e2a1a', 0.5), boardM = wood('#c9955f', '#8a5a38', 0.16);
    for (const sg of M.SIGNS) { const o = signpost(postM, boardM); o.position.set(sg.x, M.heightOver(sg.x, sg.z), sg.z); o.rotation.y = sg.yaw; signs.add(o); M.addSolid({ x: sg.x, z: sg.z, r: 0.45 }); }
    root.add(mergeByMaterial(signs));
  }
  try {
    // the plaza's lamp posts (city.glb), along the town's lanes and at the gatehouse
    const city = await lampP, lamp = city.get('lamp');
    if (lamp) {
      const s = 4.2 / Math.max(0.01, lamp.box.max.y - lamp.box.min.y), spots = [[-9, 76], [2, 86], [3, 56], [12, 68], [-14, 64], [10, -104], [-4, 92]] as const;
      root.add(instanceProps(city, spots.map(([x, z]) => ({ name: 'lamp', x, z, rot: 0, scale: s })), M.heightOver));
      for (const [x, z] of spots) M.addSolid({ x, z, r: 0.3 });
    }
    // the green's fountain and benches, crates by the mill and the jetty
    const fit = (name: string, size: number, axis: 'y' | 'xz') => { const p = city.get(name); if (!p) return 0; const b = p.box; return size / Math.max(0.01, axis === 'y' ? b.max.y - b.min.y : Math.max(b.max.x - b.min.x, b.max.z - b.min.z)); };
    const dress: Placement[] = [];
    const add = (name: string, x: number, z: number, rot: number, scale: number, solid = 0) => { if (!scale) return; dress.push({ name, x, z, rot, scale }); if (solid) M.addSolid({ x, z, r: solid }); };
    add('fountain', M.GREEN.x, M.GREEN.z, 0, fit('fountain', 5.2, 'xz'), 2.7);
    for (const [a, r] of [[0.6, 6.4], [2.2, 6.4], [3.9, 6.4], [5.3, 6.4]] as const) add('bench', M.GREEN.x + Math.sin(a) * r, M.GREEN.z + Math.cos(a) * r, a + Math.PI, fit('bench', 1.9, 'xz'), 0.8);
    for (const [x, z, rot] of [[20.5, 70, 0.2], [21.6, 71, 0.9], [27.5, 91.2, 0.4], [22.6, 69.8, 0.1]] as const) add('crate', x, z, rot, fit('crate', 1.0, 'y'), 0.6);
    root.add(instanceProps(city, dress, M.heightOver));
  } catch (e) { console.warn('[adventure] lamp', e); }
  onProgress?.(0.8);

  // ---------- tall grass (the route's encounter patches): the kit's blades, which part round the walker ----------
  tallGrass(w, { lo: '#24592a', mid: '#4f9a35', hi: '#a5d45c', height: 1, K: 1.35 });

  const view = done(w, sun);
  onProgress?.(0.9);
  return {
    view, w, doors, buildings: buildingMeshes, mart,
    // small set pieces that drop out past 100 m (the Spur sees the town and the meadows across 100-170 m of haze: 23 §3's budget)
    far: [{ o: mart, x: M.MART_STALL.x, z: M.MART_STALL.z }, { o: jettyG, x: (M.JETTY.x0 + M.JETTY.x1) / 2, z: M.JETTY.z0 }, { o: weirG, x: M.RIVER_X + M.RIVER_W / 2, z: -30 },
      { o: wheel, x: wheel.position.x, z: wheel.position.z }, { o: campG, x: -4, z: -16 }],
    tick(dt) { wheel.rotation.x -= dt * 0.6; stake.userData.t = (stake.userData.t ?? 0) + dt; const p = stake.getObjectByName('pennant'); if (p) p.rotation.y = Math.sin(stake.userData.t * 2.3) * 0.25; },
    barnOpen(open) { barnSet?.(open); },
    gateOpen(open) {
      const bar = bridgeG.getObjectByName('kingpost-bar'); if (bar) bar.visible = !open;
      note.visible = open;
      const list = M.SOLIDS.over.b, i = list.indexOf(barBox);
      if (open && i >= 0) list.splice(i, 1); else if (!open && i < 0) list.push(barBox);
    },
    stakeAt(where) {
      // 'edge': hammered in by the north-west stone (04 S00); 'centre': moved onto the centre stone (S06's sighting)
      const a = -Math.PI * 0.75, x = where === 'centre' ? M.RING.x + 0.9 : M.RING.x + Math.sin(a) * (M.RING.r + 0.8), z = where === 'centre' ? M.RING.z + 0.4 : M.RING.z + Math.cos(a) * (M.RING.r + 0.8);
      stake.position.set(x, M.heightOver(x, z), z); stake.rotation.y = where === 'centre' ? 0.6 : a;
    },
  };
}

/** the farmhouse model's porch looks along +z, as a building's rot 0 does: no extra turn */
const HOUSE_TURN = 0;

/** One draw per material: every mesh under `g` baked into g's own frame and merged with the others that share its material
 *  (the covered bridge was 31 draws, the mill wheel 27; 23 §3's route budget is 350 in all). g keeps its transform. */
export function mergeByMaterial<T extends Group>(g: T, shadow = true): T {
  g.updateMatrixWorld(true);
  const inv = new Matrix4().copy(g.matrixWorld).invert(), rel = new Matrix4();
  const buckets = new Map<Material, BufferGeometry[]>(), old: Mesh[] = [];
  g.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const geo = m.geometry.clone().applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
    (buckets.get(m.material) ?? buckets.set(m.material, []).get(m.material)!).push(geo);
    old.push(m);
  });
  for (const m of old) { m.removeFromParent(); m.geometry.dispose(); }
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    for (const x of geos) x.dispose();
    if (!merged) continue;
    const mesh = new Mesh(merged, mat);
    mesh.castShadow = mesh.receiveShadow = shadow;
    g.add(mesh);
  }
  return g;
}

/** recolour a farmhouse copy's roof (props.ts classifies the 'Grey' material's pieces: part 0 is the roof) */
export function roofTint(obj: Object3D, col: string) {
  const u = uniform(new Color(col));
  obj.traverse((o) => {
    const m = (o as Mesh).material as Material & { colorNode?: unknown; name?: string } | undefined;
    if (!m || !(o as Mesh).isMesh || !m.name?.startsWith('Grey')) return;
    const part = attribute<'float'>('part', 'float'), roof = step(-0.5, part).mul(step(part, 0.5));
    const shingle = mx_noise_float(vec3(positionWorld.mul(1.7))).mul(0.06).add(1);
    (m as MeshStandardNodeMaterial).colorNode = mix((m as MeshStandardNodeMaterial).colorNode as never, vec3(u as never).mul(shingle), roof);
    m.needsUpdate = true;
  });
}

export const wood = (base = '#8a5a38', dark = '#5b3822', board = 0.22, along?: Parameters<typeof plank>[3]) => {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  m.colorNode = plank(base, dark, board, along);
  return m;
};

function millWheel() {
  const g = new Group(); g.name = 'mill-wheel';
  const mat = wood('#7a5032', '#4a2e1c', 0.3);
  const R = 2.6, rim1 = new Mesh(new CylinderGeometry(R, R, 0.25, 28, 1, true), mat);
  rim1.rotation.z = Math.PI / 2; rim1.position.x = -0.6;
  const rim2 = rim1.clone(); rim2.position.x = 0.6;
  g.add(rim1, rim2);
  const axle = new Mesh(new CylinderGeometry(0.25, 0.25, 1.8, 10), mat); axle.rotation.z = Math.PI / 2; g.add(axle);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, p = new Mesh(new BoxGeometry(1.4, 0.9, 0.12), mat);
    p.position.set(0, Math.sin(a) * (R - 0.35), Math.cos(a) * (R - 0.35)); p.rotation.x = -a; g.add(p);
    const sp = new Mesh(new BoxGeometry(0.12, 0.12, R * 2 - 0.2), mat); sp.rotation.x = a; g.add(sp);
  }
  return mergeByMaterial(g);
}

function jetty() {
  const g = new Group(); g.name = 'jetty';
  const J = M.JETTY, deck = new Mesh(new BoxGeometry(J.x1 - J.x0, 0.22, J.z1 - J.z0), wood('#a8754c', '#6e4228', 0.32, positionWorld.x));
  deck.position.set((J.x0 + J.x1) / 2, M.DECK_Y - 0.11, (J.z0 + J.z1) / 2); g.add(deck);
  const post = wood('#6b4a30', '#3e2a1a', 0.5);
  for (let x = J.x0 + 1; x <= J.x1; x += 3) for (const z of [J.z0 + 0.2, J.z1 - 0.2]) {
    const p = new Mesh(new CylinderGeometry(0.16, 0.18, 2.4, 8), post); p.position.set(x, M.DECK_Y - 0.6, z); g.add(p);
  }
  return mergeByMaterial(g);
}

/** Kingpost Bridge: a covered timber bridge over the Wend, barred at its west end (Region v1 opens it) */
function coveredBridge() {
  const g = new Group(); g.name = 'kingpost-bridge';
  const B = M.BRIDGE, L = B.x1 - B.x0, cx = (B.x0 + B.x1) / 2, W = B.hw * 2;
  const deckM = wood('#9c6a44', '#603a22', 0.3, positionWorld.x), wallM = wood('#b5784a', '#6e4228', 0.24), roofM = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  roofM.colorNode = mix(hex('#4f6b48'), hex('#6f8b5a'), mx_noise_float(vec3(positionWorld.mul(2))).mul(0.5).add(0.5));
  const deck = new Mesh(new BoxGeometry(L, 0.4, W), deckM); deck.position.set(cx, 0.3, B.z); g.add(deck);
  for (const s of [-1, 1]) {
    const wall = new Mesh(new BoxGeometry(L, 2.6, 0.18), wallM); wall.position.set(cx, 1.8, B.z + s * B.hw); g.add(wall);
    const roof = new Mesh(new BoxGeometry(L + 1, 0.18, B.hw * 1.5), roofM);
    roof.position.set(cx, 3.6 + 0.55, B.z + s * B.hw * 0.62); roof.rotation.x = s * 0.62; g.add(roof);
  }
  // window gaps: dark posts along the walls read as a covered bridge's open bays
  const postM = wood('#5b3a24', '#3a2416', 0.4);
  for (let x = B.x0; x <= B.x1; x += 2.2) for (const s of [-1, 1]) { const p = new Mesh(new BoxGeometry(0.28, 3.2, 0.28), postM); p.position.set(x, 1.9, B.z + s * B.hw); g.add(p); }
  for (const x of [B.x0 + 4, B.x1 - 4, cx]) { const p = new Mesh(new CylinderGeometry(0.35, 0.4, 2.6, 10), postM); p.position.set(x, -0.9, B.z); g.add(p); }
  // the bar: a Warden-green beam across the west end, on two posts
  for (const s of [-1, 1]) { const p = new Mesh(new BoxGeometry(0.35, 1.6, 0.35), postM); p.position.set(B.x0 + 0.6, 0.8, B.z + s * (B.hw + 0.3)); g.add(p); }
  mergeByMaterial(g);
  // the bar stays a mesh of its own: S13 lifts it off (SliceWorld.gateOpen)
  const barM = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 }); barM.colorNode = hex('#3e5b3a');
  const bar = new Mesh(new BoxGeometry(0.3, 0.3, W + 0.6), barM); bar.position.set(B.x0 + 0.6, 1.1, B.z); bar.name = 'kingpost-bar'; bar.castShadow = true;
  g.add(bar);
  return g;
}

/** The Old Ring (SP1): twelve standing stones in four arcs, aisles to the quarters, a low centre stone; and the Ringbarrow's door
 *  in the east face of its mound (lintel and two uprights, a dark way in). One stone material: the whole set is one draw (and
 *  the doorway's dark, one more). */
function oldRing(R: World['R']) {
  const g = new Group(); g.name = 'old-ring';
  const stone = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const n1 = mx_noise_float(vec3(positionWorld.mul(1.1))).mul(0.5).add(0.5), n2 = mx_fractal_noise_float(vec3(positionWorld.mul(3.3)), 2, 2, 0.5).mul(0.5).add(0.5);
  // weathered grey, lichen in patches toward the foot
  const foot = float(1).sub(smoothstep(0.3, 1.8, positionWorld.y.sub(M.heightOver(M.RING.x, M.RING.z))));
  stone.colorNode = mix(mix(hex('#77767f'), hex('#a9a39a'), n1), hex('#6f8a4c'), smoothstep(0.55, 0.8, n2).mul(foot.mul(0.5).add(0.15)));
  const add = (m: Mesh, x: number, z: number, lift: number, yaw: number, tiltX = 0, tiltZ = 0) => {
    m.position.set(x, M.heightOver(x, z) + lift, z); m.rotation.set(tiltX, yaw, tiltZ); g.add(m);
  };
  const { x: cx, z: cz, r } = M.RING;
  for (let q = 0; q < 4; q++) for (let k = 0; k < 3; k++) {
    const a = q * (Math.PI / 2) + Math.PI / 12 + ((k + 0.5) / 3) * (Math.PI / 3) + R.range(-0.04, 0.04);
    const h = R.range(2.1, 3.1), slab = new CylinderGeometry(0.34, 0.5, h, 5, 1);
    slab.scale(1.25, 1, 0.62);
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    add(new Mesh(slab, stone), x, z, h / 2 - 0.35, a + Math.PI / 2, R.range(-0.06, 0.06), R.range(-0.08, 0.08));
    M.addSolid({ x, z, r: 0.6 });
  }
  const centre = new BoxGeometry(1.7, 0.7, 1.15);
  add(new Mesh(centre, stone), cx, cz, 0.2, 0.5);
  M.addSolid({ x: cx, z: cz, r: 0.95 });
  // the barrow door, facing east down its lane
  const dx = M.BARROW.x + M.BARROW.r - 1.2, dz = M.BARROW.z;
  for (const s of [-1, 1]) { add(new Mesh(new BoxGeometry(0.55, 2.2, 0.6), stone), dx, dz + s * 0.95, 0.9, 0, 0, s * 0.03); M.addBox({ x: dx, z: dz + s * 0.95, hx: 0.3, hz: 0.32, rot: 0 }); }
  add(new Mesh(new BoxGeometry(0.75, 0.5, 2.8), stone), dx, dz, 2.15, 0.02);
  const merged = mergeByMaterial(g);
  const darkM = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }); darkM.colorNode = hex('#0b0d10');
  const dark = new Mesh(new PlaneGeometry(1.4, 2.0), darkM);
  dark.position.set(dx - 0.25, M.heightOver(dx, dz) + 0.85, dz); dark.rotation.y = Math.PI / 2;
  merged.add(dark);
  M.addBox({ x: dx - 0.4, z: dz, hx: 0.3, hz: 0.7, rot: 0 });
  return merged;
}

/** The Stakehold's claim stake (04 §1.4 claimStake): a 1.1 m iron stake with a 0.30 x 0.20 m orange pennant, scaled up a little
 *  to read at the battle's size; story.ts says where it stands */
export function claimStake() {
  const g = new Group(); g.name = 'claim-stake';
  const iron = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.6 }); iron.colorNode = hex('#3a3b40');
  const cloth = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }); cloth.colorNode = hex('#e8742a');
  const rod = new Mesh(new CylinderGeometry(0.035, 0.03, 1.5, 6), iron); rod.position.y = 0.7; g.add(rod);
  const pen = new Group(); pen.name = 'pennant'; pen.position.y = 1.32; g.add(pen);
  const flag = new Mesh(new PlaneGeometry(0.46, 0.3), cloth); flag.position.x = 0.24; pen.add(flag);
  g.traverse((o) => { (o as Mesh).castShadow = true; });
  return g;
}

/** the weir across the Wend, with its foam */
/** a signpost: a post and a board with a darker rim, its face toward +z */
export function signpost(post: Material, board: Material) {
  const g = new Group();
  const p = new Mesh(new BoxGeometry(0.16, 1.35, 0.16), post); p.position.y = 0.67; g.add(p);
  const rim = new Mesh(new BoxGeometry(1.36, 0.78, 0.1), post); rim.position.set(0, 1.18, 0.02); g.add(rim);
  const b = new Mesh(new BoxGeometry(1.24, 0.66, 0.12), board); b.position.set(0, 1.18, 0.03); g.add(b);
  return g;
}

function weir() {
  const g = new Group(); g.name = 'weir';
  const stone = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  stone.colorNode = mix(hex('#7d7a86'), hex('#b5ada4'), mx_noise_float(vec3(positionWorld.mul(1.3))).mul(0.5).add(0.5));
  const wl = new Mesh(new BoxGeometry(M.RIVER_W + 4, 0.9, 1.4), stone); wl.position.set(M.RIVER_X + M.RIVER_W / 2, M.WATER_Y - 0.1, -30); g.add(wl);
  const foamM = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide });
  const n = mx_noise_float(vec3(positionWorld.x.mul(2), positionWorld.z.mul(4).add(time.mul(-2.2)), time.mul(0.5)));
  foamM.colorNode = vec3(0.92, 0.97, 1); foamM.opacityNode = smoothstep(-0.2, 0.6, n).mul(0.75);
  const foam = new Mesh(new PlaneGeometry(M.RIVER_W + 2, 2.2), foamM); foam.rotation.x = -Math.PI / 2; foam.position.set(M.RIVER_X + M.RIVER_W / 2, M.WATER_Y + 0.03, -28.6); g.add(foam);
  wl.castShadow = wl.receiveShadow = true;
  return g;
}

/** R01's grotto (D01's second mouth): a cleft between big rocks on the knoll west of the meadows, open to the east. The route's
 *  own rock props, instanced with them (no draw of their own); grottoDark() is the dark inside */
function grottoRocks(props: Map<string, Prop>, place: Placement[], R: World['R']) {
  const { x: gx, z: gz } = M.GROTTO;
  // [dx, dz, width m]: the two cheeks, the overhang behind the dark, the knoll's shoulders
  const rocks: [number, number, number][] = [
    [0.4, -3.3, 4.2], [-2.3, -5, 5.6], [2.2, -4.9, 3], [3.6, -6.6, 2], [0.4, 3.3, 4.2], [-2.3, 5, 5.6], [2.2, 4.9, 3], [3.8, 6.4, 2.2],
    [-3.8, 0, 6.6], [-6, -3.4, 6], [-6, 3.4, 6], [-9, 0, 6.4], [-8.5, -6.5, 5], [-8.5, 6.5, 5],
  ];
  for (const [dx, dz, s] of rocks) {
    const name = R.pick(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']), b = props.get(name)?.box;
    if (!b) continue;
    place.push({ name, x: gx + dx, z: gz + dz, rot: R() * Math.PI * 2, scale: s / Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.01) });
    if (Math.abs(dz) > 2.2) M.addSolid({ x: gx + dx, z: gz + dz, r: s * 0.36 });
  }
  M.addBox({ x: gx - 0.9, z: gz, hx: 0.3, hz: 2.4, rot: 0 });   // the back of the cleft (the walk in is a door, index.ts)
  for (let i = 0; i < 10; i++) { const a = R() * Math.PI * 2, r = R.range(4.5, 9); place.push({ name: R.pick(['Fern_1', 'Plant_1', 'Bush_1']), x: gx - 4 + Math.cos(a) * r, z: gz + Math.sin(a) * r, rot: R() * 6.28, scale: sc('Fern_1', R.range(0.8, 1.2)) }); }
}
/** the dark inside the grotto's cleft: an arch (a half ellipse) facing east, drawn unlit */
function grottoDark() {
  const m = new MeshBasicNodeMaterial({ fog: true });
  m.colorNode = mix(hex('#050608'), hex('#16191d'), smoothstep(0.0, 0.9, uv().y.oneMinus()).mul(0.4));
  const q = uv().sub(vec2(0.5, 0)).mul(vec2(2, 1));
  m.maskNode = q.dot(q).lessThan(1);
  const mesh = new Mesh(new PlaneGeometry(3.4, 3.1), m);
  const x = M.GROTTO.x - 1.2, z = M.GROTTO.z;
  mesh.position.set(x, M.heightOver(x, z) + 1.5, z); mesh.rotation.y = Math.PI / 2; mesh.name = 'underlay';   // (a name the lens kit leaves alone: its mask is the arch)
  return mesh;
}

/** Brambleford's Mart counter (15 §4.2): a timber counter with Potions and Poke Balls on it, under an awning striped in the Mart's
 *  blue and white, and a MART board over the back. Three draws: the timbers, the painted parts (vertex colours), the board; none
 *  past 100 m of the lens (SliceWorld.far: from the Spur the town is 130 m off, in the haze) */
function martStall() {
  const S = M.MART_STALL, g = new Group(); g.name = 'mart';
  // (one timber for the counter and its posts: a draw saved where the town is seen from the Spur)
  const woodM = wood('#a8754c', '#5b3822', 0.18), postM = woodM;
  const paint = new MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0, vertexColors: true });
  const tint = <T extends BufferGeometry>(geo: T, col: string) => {
    const c = new Color(col), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new Float32BufferAttribute(a, 3)); return geo;
  };
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, rx = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  // local frame: the front looks along +z (rot turns it to face the lane), the width along x
  const W = S.hw * 2, D = S.hd * 2;
  add(new BoxGeometry(W, 1.0, D), woodM, 0, 0.5, 0);
  add(new BoxGeometry(W + 0.24, 0.08, D + 0.2), postM, 0, 1.04, 0);
  for (const sx of [-1, 1]) for (const zz of [D / 2 + 0.02, -D / 2 - 0.95]) add(new BoxGeometry(0.13, zz > 0 ? 2.5 : 2.95, 0.13), postM, sx * (W / 2 + 0.1), zz > 0 ? 1.25 : 1.475, zz);
  // the awning: nine stripes sloping down to the front, a scalloped valance along its edge
  const AW = W + 0.7, AD = 2.7, n = 9, tilt = 0.24, ay = 2.86, az = -0.45;
  for (let k = 0; k < n; k++) {
    const col = k % 2 ? '#f3f5f9' : '#2d6bd4', w = AW / n, x = -AW / 2 + w * (k + 0.5);
    add(tint(new BoxGeometry(w, 0.05, AD), col), paint, x, ay, az, tilt);
    const fz = az + (AD / 2) * Math.cos(tilt), fy = ay - (AD / 2) * Math.sin(tilt);
    add(tint(new BoxGeometry(w, k % 2 ? 0.2 : 0.26, 0.04), col), paint, x, fy - (k % 2 ? 0.08 : 0.11), fz);
  }
  // the goods on the counter: Potions (violet, white caps) and a row of Poke Balls
  for (let k = 0; k < 4; k++) {
    const x = -W / 2 + 0.35 + k * 0.2, z = 0.18 - (k % 2) * 0.22;
    add(tint(new CylinderGeometry(0.075, 0.085, 0.25, 10), '#8b55d8'), paint, x, 1.2, z);
    add(tint(new CylinderGeometry(0.05, 0.05, 0.06, 8), '#f1f1f4'), paint, x, 1.355, z);
  }
  for (let k = 0; k < 5; k++) {
    const x = 0.2 + k * 0.24, z = 0.1 - (k % 2) * 0.16;
    add(tint(new SphereGeometry(0.1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#e8342c'), paint, x, 1.18, z);
    add(tint(new SphereGeometry(0.1, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#f4f4f4'), paint, x, 1.18, z);
  }
  // the MART board over the back posts, in a navy frame
  add(tint(new BoxGeometry(2.2, 0.7, 0.08), '#14244a'), paint, 0, 3.45, -D / 2 - 0.95);
  {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#2d6bd4'; c.fillRect(0, 0, 512, 160);
    c.fillStyle = '#f3f5f9'; c.font = 'bold 112px "Bungee", "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('MART', 256, 86);
    const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
    const signM = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); signM.colorNode = texture(t).rgb;
    add(new PlaneGeometry(2.0, 0.56), signM, 0, 3.45, -D / 2 - 0.95 + 0.045);
  }
  mergeByMaterial(g);
  g.position.set(S.x, M.heightOver(S.x, S.z) - 0.03, S.z); g.rotation.y = S.rot;
  M.addBox({ x: S.x, z: S.z, hx: S.hw + 0.15, hz: S.hd + 0.12, rot: S.rot });
  for (const zz of [-D / 2 - 0.95]) for (const sx of [-1, 1]) {
    // the back posts, turned into the world
    const lx = sx * (W / 2 + 0.1), c = Math.cos(S.rot), s = Math.sin(S.rot);
    M.addSolid({ x: S.x + lx * c + zz * s, z: S.z - lx * s + zz * c, r: 0.16 });
  }
  return g;
}

/** G01's Threshing Barn from outside (05 §2.1; 24's `g01` kit at slice size): a long weatherboarded barn on a stone plinth under a
 *  steep clay-tile roof, its midstrey porch out in front with the tall threshing doors (barred until the First Ring, then swung
 *  open on the dark of the threshing floor), a loft door and hoist beam in the porch's gable, owl holes in the gables, a bull
 *  weathervane, a board over the doors, bales and a hay cart by the porch. Built in its own frame, the doors toward +z; one geometry
 *  per material (world.ts instances each once at the barn's place). */
function threshingBarn(R: World['R']) {
  const L = 17, D = 10, WH = 5.0, RIDGE = 11.4, PW = 3.4, PZ1 = 8.4, PH = 5.4, PR = 9.2, DW = 2.25, DH = 4.7;
  const boards: BufferGeometry[] = [], frame: BufferGeometry[] = [], roof: BufferGeometry[] = [], stone: BufferGeometry[] = [], dark: BufferGeometry[] = [], straw: BufferGeometry[] = [], iron: BufferGeometry[] = [];
  const box = (list: BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
    const g = new BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); list.push(g); return g;
  };
  /** a triangular slab: corners (u, y) in the plane x = at (axis 'x', u along z) or z = at (axis 'z', u along x), t thick */
  const tri = (list: BufferGeometry[], axis: 'x' | 'z', at: number, t: number, p: [number, number][]) => {
    const P = (u: number, y: number, s: number) => (axis === 'x' ? [at + s * t / 2, y, u] : [u, y, at + s * t / 2]);
    const v = [P(p[0][0], p[0][1], -1), P(p[1][0], p[1][1], -1), P(p[2][0], p[2][1], -1), P(p[0][0], p[0][1], 1), P(p[1][0], p[1][1], 1), P(p[2][0], p[2][1], 1)];
    const f = [[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [2, 0, 3], [2, 3, 5]];
    const pos: number[] = []; for (const q of f) for (const i of q) pos.push(...v[i]);
    const g = new BoxGeometry(1, 1, 1).toNonIndexed(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.deleteAttribute('normal'); g.computeVertexNormals();
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); list.push(g); return g;
  };
  const T = 0.3;
  // ---- the plinth: dressed stone a little proud of the boards, deep enough to meet the ground on the slope
  {
    const pal = ['#8f8a80', '#a39d90', '#7f7a71', '#b2ab9c'];
    const course = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, yaw = Math.atan2(ux, uz) - Math.PI / 2;
      for (let row = 0; row < 3; row++) {
        let s = row % 2 ? -0.3 : 0;
        while (s < len) {
          const w = Math.min(len - Math.max(0, s), R.range(0.7, 1.2)), c = Math.max(0, s) + w / 2;
          if (w > 0.15) { const g = new BoxGeometry(w - 0.05, 0.42, 0.62); g.rotateY(yaw); g.translate(x0 + ux * c, -0.62 + row * 0.44, z0 + uz * c); stone.push(tint(g, R.pick(pal))); }
          s += w;
        }
      }
    };
    const hx = L / 2 + 0.12, hz = D / 2 + 0.12;
    course(-hx, hz, -PW - 0.1, hz); course(PW + 0.1, hz, hx, hz); course(-hx, -hz, hx, -hz); course(-hx, -hz, -hx, hz); course(hx, -hz, hx, hz);
    course(-PW - 0.1, hz, -PW - 0.1, PZ1 + 0.1); course(PW + 0.1, hz, PW + 0.1, PZ1 + 0.1);
    // the threshing floor's sill: a broad flag across the doorway
    box(stone, DW * 2 + 0.6, 0.3, 1.2, 0, 0.0, PZ1 + 0.3); tint(stone[stone.length - 1], '#b8b1a2');
  }
  // ---- the walls: weatherboard (boards along y), the long walls, the gables up to the ridge; the porch's sides, its front round the doors
  const y0 = 0.25;
  box(boards, L, WH - y0, T, 0, (WH + y0) / 2, -D / 2);
  for (const s of [-1, 1]) box(boards, L / 2 - PW, WH - y0, T, s * (PW + (L / 2 - PW) / 2), (WH + y0) / 2, D / 2);
  for (const s of [-1, 1]) { box(boards, T, WH - y0, D, s * L / 2, (WH + y0) / 2, 0); tri(boards, 'x', s * L / 2, T, [[-D / 2 - 0.1, WH], [D / 2 + 0.1, WH], [0, RIDGE - 0.15]]); }
  for (const s of [-1, 1]) box(boards, T, PH - y0, PZ1 - D / 2, s * PW, (PH + y0) / 2, (D / 2 + PZ1) / 2);
  for (const s of [-1, 1]) box(boards, PW - DW, PH - y0, T, s * (DW + (PW - DW) / 2), (PH + y0) / 2, PZ1);
  box(boards, DW * 2, PH - DH, T, 0, (PH + DH) / 2, PZ1);
  tri(boards, 'z', PZ1, T, [[-PW - 0.1, PH], [PW + 0.1, PH], [0, PR - 0.12]]);
  // ---- the roofs: two clay-tile slopes from the eaves to the ridge, the porch's gable roof running back into them
  {
    const run = D / 2 + 0.85, rise = RIDGE - WH + 0.3, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const s of [-1, 1]) box(roof, L + 1.3, 0.22, len, 0, WH - 0.2 + rise / 2 + 0.05, s * run / 2, 0, s * ang);
    const prun = PW + 0.6, prise = PR - PH + 0.2, plen = Math.hypot(prun, prise), pang = Math.atan2(prise, prun);
    // (from the porch's front, 0.6 m over it, back to where its ridge meets the main roof's slope)
    const back = D / 2 + 0.85 - ((PR - WH) / (RIDGE - WH)) * (D / 2 + 0.85), dep = PZ1 + 0.6 - back;
    for (const s of [-1, 1]) box(roof, plen, 0.2, dep, s * prun / 2, PH - 0.15 + prise / 2, back + dep / 2, 0, 0, -s * pang);
    // the ridge tiles
    box(roof, L + 1.4, 0.32, 0.5, 0, RIDGE + 0.12, 0); box(roof, 0.5, 0.3, dep, 0, PR + 0.08, back + dep / 2);
  }
  // ---- the frame: corner posts, the wall plate, the sole plate on the plinth, the door frame (posts, lintel), braces on the doors' cheeks
  const oak: [number, number][] = [[-L / 2, -D / 2], [L / 2, -D / 2], [-L / 2, D / 2], [L / 2, D / 2], [-PW, D / 2], [PW, D / 2], [-PW, PZ1], [PW, PZ1]];
  for (const [x, z] of oak) box(frame, 0.34, (z === PZ1 || Math.abs(x) === PW ? PH : WH) - y0 + 0.1, 0.34, x, ((z === PZ1 || Math.abs(x) === PW ? PH : WH) + y0) / 2, z);
  for (const z of [-D / 2, D / 2]) box(frame, L + 0.4, 0.26, 0.4, 0, WH, z);
  for (const x of [-L / 2, L / 2]) box(frame, 0.4, 0.26, D + 0.4, x, WH, 0);
  box(frame, L + 0.3, 0.2, 0.42, 0, y0 + 0.1, -D / 2); box(frame, 0.42, 0.2, D + 0.3, -L / 2, y0 + 0.1, 0); box(frame, 0.42, 0.2, D + 0.3, L / 2, y0 + 0.1, 0);
  for (const s of [-1, 1]) box(frame, 0.3, DH + 0.15, 0.4, s * (DW + 0.1), (DH + 0.15) / 2 + 0.1, PZ1 + 0.06);
  box(frame, DW * 2 + 0.9, 0.34, 0.44, 0, DH + 0.2, PZ1 + 0.06);
  box(frame, PW * 2 + 0.5, 0.24, 0.38, 0, PH, PZ1 + 0.02);
  // barge boards up the porch's gable, and the main gables'
  {
    const prun = PW + 0.6, prise = PR - PH + 0.2, plen = Math.hypot(prun, prise), pang = Math.atan2(prise, prun);
    for (const s of [-1, 1]) box(frame, plen + 0.2, 0.3, 0.12, s * prun / 2, PH + prise / 2 + 0.05, PZ1 + 0.62, 0, 0, -s * pang);
    const run = D / 2 + 0.85, rise = RIDGE - WH + 0.3, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const sx of [-1, 1]) for (const s of [-1, 1]) box(frame, 0.12, 0.3, len + 0.2, sx * (L / 2 + 0.66), WH + rise / 2 + 0.02, s * run / 2, 0, s * ang);
  }
  // the loft door in the porch's gable and the hoist beam over it, its pulley block and rope with a hay hook
  box(frame, 1.5, 1.5, 0.12, 0, PH + 1.15, PZ1 + 0.2);
  for (const s of [-1, 1]) box(frame, 0.14, 1.7, 0.18, s * 0.82, PH + 1.15, PZ1 + 0.22);
  box(frame, 1.8, 0.14, 0.18, 0, PH + 2.0, PZ1 + 0.22);
  box(frame, 0.3, 0.3, 2.2, 0, PR - 1.25, PZ1 + 0.9);
  box(iron, 0.22, 0.34, 0.2, 0, PR - 1.6, PZ1 + 1.85);
  { const g = new CylinderGeometry(0.025, 0.025, 2.4, 5); g.translate(0, PR - 2.95, PZ1 + 1.85); iron.push(g); }
  { const g = new CylinderGeometry(0.05, 0.05, 0.36, 6); g.rotateZ(Math.PI / 2); g.translate(0, PR - 4.2, PZ1 + 1.85); iron.push(g); for (const s of [-1, 1]) { const h = new CylinderGeometry(0.035, 0.035, 0.42, 5); h.rotateZ(s * 0.5); h.translate(s * 0.22, PR - 4.38, PZ1 + 1.85); iron.push(h); } }
  // owl holes high in the gables, and the threshing floor's dark beyond the open doors
  for (const s of [-1, 1]) tri(dark, 'x', s * (L / 2 + T / 2 + 0.01), 0.02, [[-0.55, RIDGE - 2.9], [0.55, RIDGE - 2.9], [0, RIDGE - 1.95]]);
  box(dark, DW * 2 - 0.05, DH - 0.05, 0.05, 0, DH / 2 + 0.15, PZ1 - 1.6);
  for (const s of [-1, 1]) box(dark, 0.05, DH, 1.6, s * (DW - 0.05), DH / 2 + 0.15, PZ1 - 0.8);
  box(dark, DW * 2 - 0.1, 0.05, 1.6, 0, DH + 0.15, PZ1 - 0.8);
  // ---- the weathervane: an iron arrow on the ridge with a little bull on it, the four points below
  {
    const cx = 0, cy = RIDGE + 0.3;
    { const g = new CylinderGeometry(0.04, 0.05, 1.8, 6); g.translate(cx, cy + 0.9, 0); iron.push(g); }
    box(iron, 0.06, 0.06, 1.7, cx, cy + 1.5, 0); box(iron, 0.06, 0.06, 1.2, cx, cy + 1.5, 0, Math.PI / 2);
    box(iron, 0.05, 0.05, 2.4, cx, cy + 2.0, 0.1, Math.PI / 2); box(iron, 0.04, 0.32, 0.32, cx - 1.15, cy + 2.0, 0.1, Math.PI / 4 + Math.PI / 2);
    box(iron, 0.9, 0.42, 0.06, cx + 0.15, cy + 2.38, 0.1); box(iron, 0.34, 0.3, 0.06, cx + 0.72, cy + 2.52, 0.1);
    for (const lx of [-0.2, 0.42]) box(iron, 0.08, 0.3, 0.06, cx + lx, cy + 2.05, 0.1);
    for (const s of [-1, 1]) box(iron, 0.06, 0.22, 0.05, cx + 0.84, cy + 2.72, 0.1 + s * 0.02, 0, 0, s * 0.6);
  }
  // ---- the threshing doors: shut (two ledged leaves across the doorway, a bar over them) or swung wide against the porch's cheeks
  const leaf = (list: BufferGeometry[], hinge: number, ang: number) => {
    const s = Math.sign(hinge), add = (g: BufferGeometry) => { g.translate(-s * DW / 2, 0, 0); g.rotateY(-s * ang); g.translate(hinge, 0, PZ1 + 0.24); list.push(g); };
    const b = new BoxGeometry(DW - 0.04, DH - 0.08, 0.12); b.translate(0, DH / 2 + 0.1, 0); add(b);
    for (const y of [0.7, DH / 2 + 0.1, DH - 0.55]) { const g = new BoxGeometry(DW - 0.2, 0.2, 0.08); g.translate(0, y, 0.09); add(g); }
    for (const k of [0, 1]) { const y0b = k ? DH / 2 + 0.1 : 0.7, y1b = k ? DH - 0.55 : DH / 2 + 0.1, len = Math.hypot(DW - 0.4, y1b - y0b); const g = new BoxGeometry(0.18, len, 0.07); g.rotateZ(Math.atan2(DW - 0.4, y1b - y0b) * s); g.translate(0, (y0b + y1b) / 2, 0.09); add(g); }
  };
  const shutG: BufferGeometry[] = [], openG: BufferGeometry[] = [];
  for (const s of [-1, 1]) { leaf(shutG, s * DW, 0); leaf(openG, s * DW, 1.95); }
  box(shutG, DW * 2 + 0.5, 0.2, 0.16, 0, 2.3, PZ1 + 0.42);
  // ---- by the porch: bales stacked against its west cheek, a hay cart on the east side, a water trough
  const balesAt: { x: number; z: number; r: number }[] = [];
  {
    const bale = (x: number, y: number, z: number, yaw: number) => { const g = new RoundedBoxGeometry(1.2, 0.5, 0.62, 2, 0.08); g.rotateY(yaw + R.range(-0.06, 0.06)); g.translate(x, y + 0.25, z); straw.push(g); };
    for (let k = 0; k < 3; k++) for (let lv = 0; lv < 3 - k; lv++) bale(-PW - 1.0, lv * 0.5, D / 2 + 0.8 + k * 1.3, Math.PI / 2);
    for (let k = 0; k < 2; k++) bale(-PW - 2.0, 0, D / 2 + 0.9 + k * 1.3, Math.PI / 2 + 0.1);
    balesAt.push({ x: -PW - 1.4, z: D / 2 + 2.0, r: 1.5 });
    // the cart: its bed with a load of hay, two spoked wheels, the shafts down on the ground
    const cx = PW + 3.0, cz = PZ1 + 0.4;
    box(frame, 1.6, 0.22, 2.8, cx, 1.0, cz); for (const s of [-1, 1]) box(frame, 0.1, 0.5, 2.8, cx + s * 0.8, 1.3, cz); box(frame, 1.6, 0.5, 0.1, cx, 1.3, cz - 1.4);
    { const g = new RoundedBoxGeometry(1.5, 0.7, 2.5, 2, 0.3); g.translate(cx, 1.55, cz); straw.push(g); }
    for (const s of [-1, 1]) {
      const w = new CylinderGeometry(0.62, 0.62, 0.1, 18, 1, true); w.rotateZ(Math.PI / 2); w.translate(cx + s * 0.92, 0.66, cz); frame.push(w);
      for (let k = 0; k < 6; k++) box(frame, 0.05, 1.2, 0.07, cx + s * 0.92, 0.66, cz, 0, (k / 6) * Math.PI);
      box(frame, 0.08, 0.08, 2.6, cx + s * 0.45, 0.45, cz + 2.4, 0, -0.32);
    }
    box(frame, 2.0, 0.5, 0.7, -PW - 1.4, 0.25, PZ1 + 1.4);
    balesAt.push({ x: cx, z: cz, r: 1.5 }, { x: cx, z: cz + 2.6, r: 0.4 }, { x: -PW - 1.4, z: PZ1 + 1.4, r: 0.7 });
  }
  // ---- the board over the doors
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 192;
  {
    const c = cv.getContext('2d')!;
    c.fillStyle = '#efe4c8'; c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = '#5a3a26'; c.lineWidth = 14; c.strokeRect(10, 10, 1004, 172);
    c.fillStyle = '#5a3a26'; c.font = 'bold 100px "Bungee", "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('THRESHING BARN', 512, 102);
  }
  const signT = new CanvasTexture(cv); signT.colorSpace = SRGBColorSpace; signT.anisotropy = 4;
  const signM = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 }); signM.colorNode = texture(signT).rgb;
  const sign = new PlaneGeometry(3.8, 0.72); sign.translate(0, DH + 0.72, PZ1 + 0.29);
  // ---- materials
  // tarred weatherboard, weathered grey-brown where the sun has had it: darker than the town's timber houses, so the barn reads apart
  const boardsM = wood('#4a3a32', '#211813', 0.24);
  const frameM = wood('#a07a50', '#5e4430', 0.4, positionWorld.x.add(positionWorld.z));
  const roofM = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  {
    // clay tiles in courses down each slope (the course by height), each tile a slightly different red; lichen on the old ones
    const row = positionWorld.y.mul(4.2).floor(), cell = positionWorld.x.add(positionWorld.z).mul(2.1).add(row.mul(0.5)).floor();
    const h1 = sin(cell.mul(91.7).add(row.mul(13.1))).mul(43758.5).fract();
    const edge = smoothstep(0.0, 0.14, positionWorld.y.mul(4.2).fract());
    const lich = smoothstep(0.6, 0.8, mx_noise_float(vec3(positionWorld.mul(0.9))).mul(0.5).add(0.5));
    roofM.colorNode = mix(mix(hex('#7a3424'), hex('#a8573a'), h1.mul(0.75).add(mx_noise_float(vec3(positionWorld.mul(0.5))).mul(0.12))), hex('#8f8a5a'), lich.mul(0.3)).mul(mix(float(0.6), float(1), edge));
  }
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, vertexColors: true });
  stoneM.colorNode = vec3(attribute<'vec3'>('color', 'vec3')).mul(mix(float(0.86), float(1.08), mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5)));
  const darkM = new MeshBasicNodeMaterial({ fog: true }); darkM.colorNode = mix(hex('#24170f'), hex('#0e0907'), uv().y.oneMinus().mul(0.5).add(0.25));
  const ironM = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.5 }); ironM.colorNode = hex('#33302e');
  const strawM = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  {
    const p = positionWorld, fib = mx_noise_float(vec3(p.x.mul(18), p.y.mul(3), p.z.mul(18))).mul(0.5).add(0.5).max(mx_noise_float(vec3(p.x.mul(3), p.y.mul(18), p.z.mul(3))).mul(0.5).add(0.5));
    strawM.colorNode = mix(hex('#b98d3c'), hex('#ecd287'), smoothstep(0.3, 0.85, fib));
  }
  const doorM = wood('#7a5236', '#4a3022', 0.3, positionWorld.x.add(positionWorld.z));
  const parts = [
    { geo: merge(boards), mat: boardsM as Material }, { geo: merge(frame), mat: frameM as Material }, { geo: merge(iron), mat: ironM as Material },
    { geo: merge(roof), mat: roofM as Material }, { geo: merge(stone), mat: stoneM as Material }, { geo: merge(dark), mat: darkM as Material },
    { geo: merge(straw), mat: strawM as Material }, { geo: merge([sign]), mat: signM as Material },
  ];
  return {
    parts: parts.filter((p) => p.geo) as { geo: BufferGeometry; mat: Material }[],
    shut: { geo: merge(shutG)!, mat: doorM as Material }, open: { geo: merge(openG)!, mat: doorM as Material },
    foot: [{ x: 0, z: 0, hx: L / 2 + 0.35, hz: D / 2 + 0.35 }, { x: 0, z: (D / 2 + PZ1) / 2 + 0.1, hx: PW + 0.3, hz: (PZ1 - D / 2) / 2 + 0.2 }],
    posts: balesAt, doorZ: PZ1,
  };
}
/** one geometry from many (each made unindexed; position, normal, uv and vertex colours where all have them) */
function merge(geos: BufferGeometry[]) {
  if (!geos.length) return null;
  const list = geos.map((g) => { const u = g.index ? g.toNonIndexed() : g; if (u !== g) g.dispose(); return u; });
  const keep = ['position', 'normal', 'uv', ...(list.every((g) => g.attributes.color) ? ['color'] : [])];
  for (const g of list) { for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); }
  const m = mergeGeometries(list, false); for (const g of list) g.dispose();
  m?.computeBoundingSphere();
  return m;
}
/** a geometry painted one colour (vertex colours) */
function tint<T extends BufferGeometry>(g: T, col: string): T {
  const c = new Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new Float32BufferAttribute(a, 3)); return g;
}

export type { Prop };
