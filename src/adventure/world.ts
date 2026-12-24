import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, Vector3, type Material, type Object3D,
} from 'three/webgpu';
import {
  atan, attribute, clamp, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionWorld, smoothstep, step, texture, time, uniform, vec2, vec3,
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
}

const ROOF: Record<string, string> = { mill: '#9a5b3c', centre: '#d04a3c', barn: '#8c3a2c', gatehouse: '#46704a', house: '#3b8d99' };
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
  w.heightAt = M.heightAt;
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
    size: 340, res: 512, grid: 280, height: M.heightAt,
    masks: [M.sdPath, sdBank, M.sdWalk],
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
  busy.push({ x: M.PEN.x, z: M.PEN.z, r: 10 }, { x: 6, z: -112, r: 8 }, { x: M.GREEN.x, z: M.GREEN.z, r: M.GREEN.r + 1 });
  const clear = (x: number, z: number, pad = 0) => !busy.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + pad);
  const inGrassP = (x: number, z: number, pad = 0.3) => M.GRASS.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + pad);

  // forest: pines and broadleaves on the rising ground west and north, thinning toward the river
  const TREES = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5', 'Tree_1', 'Tree_2', 'Tree_3', 'Tree_5'];
  for (let i = 0; i < 1050; i++) {
    const x = (R() - 0.5) * 320, z = (R() - 0.5) * 320, d = M.sdWalk(x, z), wd = M.sdWater(x, z);
    if (d < 4 || wd < 4 || R() < M.smooth(50, 120, d) * 0.7) continue;
    if (x > 22 && R() < 0.7) continue;   // the river side: open meadow
    const name = R() < 0.55 ? R.pick(TREES.slice(0, 5)) : R.pick(TREES.slice(5));
    P(name, x, z, R.range(0.95, 1.4), undefined, Math.floor(R() * 5));
    if (d > 12) far[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push(place.pop()!);
  }
  // the walk's green edge: bushes, big plants, ferns and a few rocks
  for (let i = 0; i < 1400; i++) {
    const x = (R() - 0.5) * 300, z = (R() - 0.5) * 300, d = M.sdWalk(x, z), wd = M.sdWater(x, z);
    if (d < 0.6 || d > 14 || wd < 2.5) continue;
    if (!clear(x, z)) continue;
    P(R.pick(['Bush_1', 'Bush_1', 'Bush_with_Flowers_1', 'Plant_Big_1', 'Plant_Big_2', 'Fern_1', 'Fern_1', 'Plant_1', 'Flower_Group_1', 'Rock_Medium_2']), x, z, R.range(0.9, 1.4), undefined, Math.floor(R() * 5));
  }
  // reeds and wispy grass along the west bank (R01's reed beds)
  for (let i = 0; i < 700; i++) {
    const z = (R() - 0.5) * 260, x = M.RIVER_X - R.range(-0.5, 5.5);
    if (M.sdWalk(x, z) < 0.2 || z > 100 || (Math.abs(z - (M.JETTY.z0 + M.JETTY.z1) / 2) < 3)) continue;
    if (Math.abs(z - M.BRIDGE.z) < 4) continue;
    P(R.pick(['Tall_Grass_1', 'Tall_Grass_1', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Grass_1']), x, z, R.range(1.1, 1.8));
  }
  // inside the walk: clover, wispy grass, flowers and pebbles, off the lanes, out of the tall grass
  for (let i = 0; i < 2600; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 260;
    if (M.sdWalk(x, z) > -0.5 || M.sdPath(x, z) < 0.6 || inGrassP(x, z) || !clear(x, z, -3)) continue;
    P(R.pick(['Clover_1', 'Clover_2', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Grass_1', 'Grass_1', 'Flower_Single_1', 'Flower_Single_2', 'Flower_Group_2', 'Pebble_Round_2', 'Pebble_Round_4']), x, z, R.range(0.75, 1.2));
  }
  // a few trees inside the town and along the route (shade, and something to walk round)
  const SHADE: [string, number, number, number][] = [
    ['Tree_2', -24, 84, 1.2], ['Tree_1', 4, 70, 1.05], ['Tree_3', -27, 80, 1.25], ['Tree_5', -2, 97, 1.1], ['Tree_1', -38, 102, 1.1],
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
  fenceLine(-46, 60, -46, 46); fenceLine(-46, 46, -32, 46);

  root.add(instanceProps(props, place, M.heightAt));
  for (const q of far) { const g = instanceProps(props, q, M.heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
  onProgress?.(0.6);

  // ---------- buildings: the world kit's farmhouse, sized and roofed per kind ----------
  const house = props.get('House_1')!, coop = props.get('ChickenCoop_1');
  const doors: SliceWorld['doors'] = {};
  let hi = 0;
  for (const b of M.BUILDINGS) {
    const prop = b.kind === 'coop' ? coop : house;
    if (!prop) continue;
    const obj = ownCopy(prop, b.s);
    obj.rotation.y = b.rot + (b.kind === 'coop' ? 0 : HOUSE_TURN);
    obj.position.set(b.x, Math.min(M.heightAt(b.x, b.z), ...[-3, 3].flatMap((dx) => [-3, 3].map((dz) => M.heightAt(b.x + dx, b.z + dz)))) - 0.05, b.z);
    if (b.kind !== 'coop') roofTint(obj, b.kind === 'house' ? HOUSE_ROOFS[hi++ % HOUSE_ROOFS.length] : ROOF[b.kind]);
    root.add(obj);
    // footprint: the prop's box, turned as the model is
    const bx = prop.box, hx = ((bx.max.x - bx.min.x) / 2) * b.s * 0.92, hz = ((bx.max.z - bx.min.z) / 2) * b.s * 0.92;
    M.addBox({ x: b.x, z: b.z, hx, hz, rot: obj.rotation.y });
    doors[b.id] = M.front(b, Math.max(hx, hz) + 1.2);
  }
  // the mill's wheel on the river side, turning
  const wheel = millWheel();
  {
    const b = M.BUILDINGS.find((x) => x.id === 'mill')!;
    wheel.position.set(b.x + 4.4, 1.1, b.z + 1.5); wheel.rotation.y = 0;
    root.add(wheel);
  }
  // the jetty, Kingpost's covered bridge, the weir
  root.add(jetty(), coveredBridge(), weir());
  M.addBox({ x: M.BRIDGE.x0 + 0.6, z: M.BRIDGE.z, hx: 0.6, hz: M.BRIDGE.hw + 1, rot: 0 });   // the bar across the bridge
  onProgress?.(0.7);

  // ---------- camp, signs, lamps ----------
  const camp = await campP;
  root.add(instanceProps(camp, [{ name: 'tent', x: -6, z: -18, rot: 0.9, scale: 1.2 }, { name: 'campfire', x: -1.5, z: -14.5, rot: 0, scale: 1 }], M.heightAt));
  M.addSolid({ x: -6, z: -18, r: 2.2 }); M.addSolid({ x: -1.5, z: -14.5, r: 0.7 });
  // signposts: a timber post and a board (the Let's Go sign rip rests flat in its rig's pose, so it isn't used)
  for (const sg of M.SIGNS) { const o = signpost(); o.position.set(sg.x, M.heightAt(sg.x, sg.z), sg.z); o.rotation.y = sg.yaw; root.add(o); M.addSolid({ x: sg.x, z: sg.z, r: 0.45 }); }
  try {
    // the plaza's lamp posts (city.glb), along the town's lanes and at the gatehouse
    const city = await lampP, lamp = city.get('lamp');
    if (lamp) {
      const s = 4.2 / Math.max(0.01, lamp.box.max.y - lamp.box.min.y), spots = [[-9, 76], [2, 86], [3, 56], [12, 68], [-14, 64], [10, -104], [-4, 92]] as const;
      root.add(instanceProps(city, spots.map(([x, z]) => ({ name: 'lamp', x, z, rot: 0, scale: s })), M.heightAt));
      for (const [x, z] of spots) M.addSolid({ x, z, r: 0.3 });
    }
    // the green's fountain and benches, crates by the mill and the jetty
    const fit = (name: string, size: number, axis: 'y' | 'xz') => { const p = city.get(name); if (!p) return 0; const b = p.box; return size / Math.max(0.01, axis === 'y' ? b.max.y - b.min.y : Math.max(b.max.x - b.min.x, b.max.z - b.min.z)); };
    const dress: Placement[] = [];
    const add = (name: string, x: number, z: number, rot: number, scale: number, solid = 0) => { if (!scale) return; dress.push({ name, x, z, rot, scale }); if (solid) M.addSolid({ x, z, r: solid }); };
    add('fountain', M.GREEN.x, M.GREEN.z, 0, fit('fountain', 5.2, 'xz'), 2.7);
    for (const [a, r] of [[0.6, 6.4], [2.2, 6.4], [3.9, 6.4], [5.3, 6.4]] as const) add('bench', M.GREEN.x + Math.sin(a) * r, M.GREEN.z + Math.cos(a) * r, a + Math.PI, fit('bench', 1.9, 'xz'), 0.8);
    for (const [x, z, rot] of [[20.5, 70, 0.2], [21.6, 71, 0.9], [27.5, 91.2, 0.4], [22.6, 69.8, 0.1]] as const) add('crate', x, z, rot, fit('crate', 1.0, 'y'), 0.6);
    root.add(instanceProps(city, dress, M.heightAt));
  } catch (e) { console.warn('[adventure] lamp', e); }
  onProgress?.(0.8);

  // ---------- tall grass (the route's encounter patches): the kit's blades, which part round the walker ----------
  tallGrass(w, { lo: '#24592a', mid: '#4f9a35', hi: '#a5d45c', height: 1, K: 1.35 });

  const view = done(w, sun);
  onProgress?.(0.9);
  return {
    view, w, doors,
    tick(dt) { wheel.rotation.x -= dt * 0.6; },
  };
}

/** the farmhouse model's porch looks along +z, as a building's rot 0 does: no extra turn */
const HOUSE_TURN = 0;

/** recolour a farmhouse copy's roof (props.ts classifies the 'Grey' material's pieces: part 0 is the roof) */
function roofTint(obj: Object3D, col: string) {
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

const wood = (base = '#8a5a38', dark = '#5b3822', board = 0.22, along?: Parameters<typeof plank>[3]) => {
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
  g.traverse((o) => { (o as Mesh).castShadow = (o as Mesh).receiveShadow = true; });
  return g;
}

function jetty() {
  const g = new Group(); g.name = 'jetty';
  const J = M.JETTY, deck = new Mesh(new BoxGeometry(J.x1 - J.x0, 0.22, J.z1 - J.z0), wood('#a8754c', '#6e4228', 0.32, positionWorld.x));
  deck.position.set((J.x0 + J.x1) / 2, M.DECK_Y - 0.11, (J.z0 + J.z1) / 2); g.add(deck);
  const post = wood('#6b4a30', '#3e2a1a', 0.5);
  for (let x = J.x0 + 1; x <= J.x1; x += 3) for (const z of [J.z0 + 0.2, J.z1 - 0.2]) {
    const p = new Mesh(new CylinderGeometry(0.16, 0.18, 2.4, 8), post); p.position.set(x, M.DECK_Y - 0.6, z); g.add(p);
  }
  g.traverse((o) => { (o as Mesh).castShadow = (o as Mesh).receiveShadow = true; });
  return g;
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
  const barM = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 }); barM.colorNode = hex('#3e5b3a');
  const bar = new Mesh(new BoxGeometry(0.3, 0.3, W + 0.6), barM); bar.position.set(B.x0 + 0.6, 1.1, B.z); g.add(bar);
  for (const s of [-1, 1]) { const p = new Mesh(new BoxGeometry(0.35, 1.6, 0.35), postM); p.position.set(B.x0 + 0.6, 0.8, B.z + s * (B.hw + 0.3)); g.add(p); }
  g.traverse((o) => { (o as Mesh).castShadow = (o as Mesh).receiveShadow = true; });
  return g;
}

/** the weir across the Wend, with its foam */
/** a signpost: a post and a board with a darker rim, its face toward +z */
function signpost() {
  const g = new Group(), post = wood('#6b4a30', '#3e2a1a', 0.5), board = wood('#c9955f', '#8a5a38', 0.16);
  const p = new Mesh(new BoxGeometry(0.16, 1.35, 0.16), post); p.position.y = 0.67; g.add(p);
  const rim = new Mesh(new BoxGeometry(1.36, 0.78, 0.1), post); rim.position.set(0, 1.18, 0.02); g.add(rim);
  const b = new Mesh(new BoxGeometry(1.24, 0.66, 0.12), board); b.position.set(0, 1.18, 0.03); g.add(b);
  g.traverse((o) => { (o as Mesh).castShadow = (o as Mesh).receiveShadow = true; });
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

export type { Prop };
