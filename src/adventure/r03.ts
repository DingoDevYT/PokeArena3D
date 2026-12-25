import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, type BufferGeometry, type Material,
} from 'three/webgpu';
import {
  atan, clamp, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalWorld, positionWorld, sin, smoothstep, texture, time, uv, vec2, vec3,
} from 'three/tsl';
import { bakeTerrain, done, fog, hex, lights, particles, sc, skyDome, tallGrass, terrain, world, type ArenaView, type World } from '../battle/arenas/kit';
import { instanceProps, loadProps, type Placement } from '../world/props';
import { tex } from '../engine/tex';
import { quiet } from '../engine/timeout';
import { mergeByMaterial, signpost, wood } from './world';
import { pacer, type Pace } from './pace';
import * as M from './map';

/* R03 Wardens' Gap in 3D (03 §4.2; 08 §4.2; Region v1's first route, at slice scale): its own zone past Kingpost Bridge's east end,
   built with the arena kit like the overworld, on the same late-morning light, with a longer haze so the basin reads from the crest.
   - The gorge: the ledge road climbs the Wend's east bank under the gorge's wall, a dry-stone parapet on its river side; the river
     runs below in two levels, the Gorge Falls between them, a plunge pool with Old Wend asleep on its terrace, the ferryman's landing.
   - The gap itself: the narrows, the Warden post (a stone hut, the Warden-green pennant, the waystone that names the gap).
   - The orchards: fruit trees in rows on the rolling ground, ladders and crates, a picker's hut, three tall-grass patches.
   - The rise: from the crest the land falls away to the basin, the lake, and Lanternfair's roofs and bell tower in the haze (the
     next build's town: seen, not walked).
   Nothing is downloaded: props.glb, camp.glb and city.glb, as the overworld uses them. */

export interface R03World {
  view: ArenaView;
  w: World;
  tick(dt: number): void;
}

const SIZE = 360, PX = 40;
const toSim = (m: number) => m * PX + (SIZE * PX) / 2;

export async function buildR03(onProgress?: (f: number) => void, pace: Pace = { budget: 50 }): Promise<R03World> {
  const slice = pacer(pace);
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  const R3 = M.R03;
  const ar = { id: 'adv-r03', name: 'Wardens\u2019 Gap', w: SIZE * PX, h: SIZE * PX, wall: 0, obstacles: R3.grass.map((g) => ({ kind: 'grass', x: toSim(g.x), y: toSim(g.z), r: g.r * PX })) };
  const w = world(ar, 3303);
  w.heightAt = M.heightR03;
  const { root, R } = w;

  // ---------- the overworld's late morning, the haze drawn out so the basin and the town read from the crest ----------
  const haze = fog(w, '#cfe2ee', 150, 560);
  const sun = lights(w, { sky: '#a3b9f5', ground: '#dcb898', hemi: 1.6, sun: '#fff0d8', sunI: 2.3, dir: [-0.55, 0.92, 0.38], mapSize: 2048 });
  w.light!.cam = { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 200 };
  {
    const skyTex = tex('arena/tex/skydome01.png');
    skyDome(w, (dir, elev) => {
      const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
      const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).level(float(0)).rgb;
      return mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev));
    });
  }
  onProgress?.(0.05);
  await slice();

  // ---------- the ground: grass, the dirt road, sandy banks; the gorge's faces and the cliffs in rock ----------
  const sdRoad = (x: number, z: number) => Math.min(M.lineDist(x, z, R3.lanes[0].pts) - 2.6, M.lineDist(x, z, R3.lanes[1].pts) - 2.6, M.lineDist(x, z, R3.lanes[2].pts) - 1.1, M.lineDist(x, z, R3.lanes[3].pts) - 1.1,
    M.sdBox(x, z, 17, 6, 4.2, 3.8), M.sdBox(x, z, -6.2, 64, 3, 3.4), M.sdBox(x, z, -6.5, 40, 2.4, 2.4));
  const sdBank = (x: number, z: number) => M.r03River(x, z) - R3.riverHW - 2.4 + M.vnoise(x * 0.4, z * 0.4) * 0.8;
  const ground: Parameters<typeof terrain>[1] = {
    size: SIZE, res: 512, grid: 280, height: M.heightR03,
    masks: [sdRoad, sdBank, M.sdR03],
    shade: ({ xz, a, b, c, fine }) => {
      const edge = a.add(fine), bank = b.add(fine);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let dirt = mix(hex('#b8784a'), hex('#dca472'), low.mul(0.75).add(mid.mul(0.25)));
      dirt = mix(dirt, hex('#ecc79a'), smoothstep(0.07, 0.0, mx_worley_noise_float(vec2(xz.mul(5.5)))).mul(0.4)).mul(mix(float(0.78), float(1), smoothstep(-0.9, -0.05, edge)));
      let sand = mix(hex('#cdb48a'), hex('#e6d4ac'), low.mul(0.7).add(mid.mul(0.3)));
      sand = mix(sand, hex('#6f6650'), smoothstep(-1.2, -2.6, bank));
      let grass = mix(hex('#5a9a38'), hex('#8cc250'), low.mul(0.6).add(mid.mul(0.4)));
      grass = grass.mul(mix(float(0.9), float(1.08), smoothstep(0.25, 0.75, mx_noise_float(vec3(xz.x.mul(3.2), xz.y.mul(7.5), 11)).mul(0.5).add(0.5))));
      grass = mix(hex('#467f34'), grass, smoothstep(0.0, 0.3, edge));
      grass = mix(grass, mix(hex('#3f7a2e'), hex('#5c8f3a'), low), smoothstep(0.5, 8, c.add(fine.mul(4))).mul(0.65));
      // the gorge's faces and every steep slope: grey-brown rock in ledges, lichen in the light
      const strata = smoothstep(0.35, 0.65, mx_noise_float(vec3(xz.mul(0.25), positionWorld.y.mul(0.9))).mul(0.5).add(0.5));
      const rock = mix(mix(hex('#7d7266'), hex('#a39684'), strata.mul(0.6).add(low.mul(0.4))), hex('#8a9a5c'), smoothstep(0.62, 0.8, mid).mul(0.3));
      let col = mix(dirt, grass, smoothstep(-0.015, 0.015, edge));
      col = mix(col, sand, smoothstep(0.1, -0.1, bank));
      return mix(col, rock, smoothstep(0.78, 0.6, normalWorld.y));
    },
  };
  await bakeTerrain(w, ground, slice);
  terrain(w, ground);
  onProgress?.(0.3);
  await slice();

  // ---------- the Wend: two sheets (above and below the falls), the falls, the plunge pool's foam, mist ----------
  const waterM = (flowZ: number) => {
    const m = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 });
    const q = positionWorld.xz;
    const ripple = mx_noise_float(vec3(q.mul(0.35).add(vec2(time.mul(0.02), time.mul(flowZ))), time.mul(0.15)));
    const fine2 = mx_noise_float(vec3(q.mul(1.6).add(vec2(time.mul(0.05), time.mul(flowZ * 2.5))), 3));
    m.colorNode = mix(mix(hex('#23748a'), hex('#5fbfc4'), smoothstep(-0.6, 0.8, ripple)), hex('#d8f6ef'), smoothstep(0.55, 0.85, fine2).mul(0.3));
    return m;
  };
  {
    const down = new Mesh(new PlaneGeometry(80, 130).rotateX(-Math.PI / 2), waterM(0.25)); down.position.set(-14, R3.waterDown, R3.fallsZ + 65); down.receiveShadow = true; down.name = 'sea';
    const up = new Mesh(new PlaneGeometry(160, 260).rotateX(-Math.PI / 2), waterM(0.18)); up.position.set(-40, R3.waterUp, R3.fallsZ - 130); up.receiveShadow = true; up.name = 'sea';
    root.add(down, up);
    // the falls: a sheet from the upper water's lip down into the pool, white water sliding down it, a foam ring on the pool
    const fm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: true });
    const fv = uv(), streak = mx_noise_float(vec3(positionWorld.x.mul(3), fv.y.mul(4).add(time.mul(2.4)), 1)).mul(0.5).add(0.5);
    fm.colorNode = mix(hex('#bfe6ee'), hex('#ffffff'), smoothstep(0.35, 0.8, streak));
    fm.opacityNode = smoothstep(0.0, 0.08, fv.y).mul(smoothstep(1.0, 0.9, fv.y)).mul(streak.mul(0.35).add(0.6));
    const sheetG = new PlaneGeometry(11, R3.waterUp - R3.waterDown + 0.6, 12, 6);
    { const p = sheetG.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, (1 - (y / (R3.waterUp - R3.waterDown + 0.6) + 0.5)) ** 2 * 1.4); } }
    const sheet = new Mesh(sheetG, fm); sheet.position.set(-14, (R3.waterUp + R3.waterDown) / 2 + 0.1, R3.fallsZ + 0.4); sheet.renderOrder = 2; sheet.name = 'pool';
    root.add(sheet);
    const foamM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
    const fq = positionWorld.xz.sub(vec2(-14, R3.fallsZ + 2.5)), fd = fq.length();
    const fn = mx_noise_float(vec3(fq.mul(1.4), time.mul(0.8)));
    foamM.colorNode = vec3(0.94, 0.98, 1); foamM.opacityNode = smoothstep(5.5, 1.0, fd).mul(smoothstep(-0.3, 0.5, fn)).mul(0.8);
    const foam = new Mesh(new PlaneGeometry(14, 10).rotateX(-Math.PI / 2), foamM); foam.position.set(-14, R3.waterDown + 0.04, R3.fallsZ + 3.5); foam.renderOrder = 2; foam.name = 'pool';
    root.add(foam);
    particles(w, { count: 70, area: [6, 3, 4], mode: 'drift', speed: 0.12, size: [0.08, 0.2], color: '#f4fbff', opacity: 0.35, sway: 1.2, y0: R3.waterDown, origin: [-14, R3.fallsZ + 2.2] });
  }
  onProgress?.(0.4);
  await slice();

  // ---------- the world kit: the gorge's woods, the hills' trees, the orchards' rows, the walk's green edge ----------
  const props = await propsP;
  const place: Placement[] = [], far: Placement[][] = [[], [], [], []];
  const P = (name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => { if (props.get(name)) place.push({ name, x, z, rot, scale: sc(name, s), tint }); };
  const people = ['kit', 'bea', 'hazel', 'corin', 'ffion', 'abel', 'oldwend'].map((k) => M.SPOTS[k]).filter(Boolean);
  const clear = (x: number, z: number, r: number) => !people.some((s) => Math.hypot(x - s.x, z - s.z) < r) && !R3.grass.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.6);
  // the woods on the gorge's walls and the hills: pines high, broadleaves lower; the far ones grouped by quadrant without shadows
  const TREES = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5', 'Tree_1', 'Tree_3'], FAR_TREES = ['Pine_1', 'Pine_3', 'Pine_4'];
  for (let i = 0; i < 1300; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * SIZE, z = (R() - 0.5) * SIZE, d = M.sdR03(x, z), dr = M.r03River(x, z);
    if (d < 4 || dr < R3.riverHW + 2.5 || z < R3.crestZ - 20 || R() < M.smooth(40, 120, d) * 0.6) continue;
    const name = d > 14 ? R.pick(FAR_TREES) : R.pick(TREES);
    P(name, x, z, R.range(0.95, 1.4), undefined, Math.floor(R() * 5));
    if (d > 14) far[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push(place.pop()!);
  }
  // the orchards: fruit trees in rows across the orchards' ground (round-headed broadleaves, warm tints), off the road and the grass
  const O = R3.rooms[5];
  for (let z = O.z - O.hz + 4; z < O.z + O.hz - 3; z += 6.5) for (let x = O.x - O.hx + 3; x < O.x + O.hx - 2; x += 5.2) {
    const xx = x + R.range(-0.4, 0.4) + ((Math.round(z) / 6.5) % 2 ? 2.6 : 0), zz = z + R.range(-0.4, 0.4);
    if (M.lineDist(xx, zz, R3.lanes[1].pts) < 7 || !clear(xx, zz, 4) || M.sdR03(xx, zz) > -1.5) continue;
    P(R.pick(['Tree_2', 'Tree_5', 'Tree_2']), xx, zz, R.range(0.8, 0.95), undefined, 1 + Math.floor(R() * 2));
    M.addSolid({ x: xx, z: zz, r: 0.45 }, 'r03');
  }
  // the walk's green edge: bushes, ferns and flowers; clover and wispy grass inside it, off the road
  for (let i = 0; i < 1500; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * 160, z = (R() - 0.5) * 300, d = M.sdR03(x, z);
    if (d < 0.6 || d > 12 || M.r03River(x, z) < R3.riverHW + 2) continue;
    P(R.pick(['Bush_1', 'Bush_with_Flowers_1', 'Plant_Big_1', 'Fern_1', 'Fern_1', 'Flower_Group_1', 'Rock_Medium_2']), x, z, R.range(0.9, 1.3), undefined, Math.floor(R() * 5));
  }
  for (let i = 0; i < 2600; i++) {
    if (i % 100 === 99) await slice();
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 300;
    if (M.sdR03(x, z) > -0.6 || sdRoad(x, z) < 0.7 || !clear(x, z, 1.4)) continue;
    P(R.pick(['Clover_1', 'Clover_2', 'Grass_Wispy_1', 'Grass_1', 'Flower_Single_1', 'Flower_Group_2', 'Pebble_Round_2']), x, z, R.range(0.75, 1.15));
  }
  // reeds along the banks below the falls and by the landing
  for (let i = 0; i < 260; i++) {
    const z = R.range(-20, 150), x = -14 + R.pick([-1, 1]) * (R3.riverHW + R.range(0.2, 1.8)) + (z < 18 ? -0.12 * (18 - z) : 0);
    if (Math.abs(M.heightR03(x, z) - M.r03Water(z)) > 0.9) continue;
    P(R.pick(['Tall_Grass_1', 'Grass_Wispy_2', 'Grass_1']), x, z, R.range(1.1, 1.7));
  }
  // the gorge's parapet: a dry-stone wall on the road's river side, open where the paths go down to the falls and the landing
  {
    const rocks = ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'].filter((n) => props.get(n));
    const pts = R3.lanes[0].pts;
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let t = 0; t <= L; t += 0.8) {
        // (the river's side of the road only: whichever edge lies nearer the Wend)
        const cx = ax + ((bx - ax) * t) / L, cz = az + ((bz - az) * t) / L, k = R3.lanes[0].hw + 0.5;
        const s = M.r03River(cx + nx * k, cz + nz * k) < M.r03River(cx - nx * k, cz - nz * k) ? 1 : -1, x = cx + s * nx * k, z = cz + s * nz * k;
        if (z > 134 || (z > 63 && z < 76) || (z > 38 && z < 49) || z < 8) continue;
        const name = R.pick(rocks), b = props.get(name)!.box, size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.01);
        place.push({ name, x, z, rot: R() * Math.PI * 2, scale: (0.9 * R.range(0.85, 1.15)) / size });
      }
    }
  }
  await slice();
  root.add(instanceProps(props, place, M.heightR03));
  for (const q of far) { await slice(); const g = instanceProps(props, q, M.heightR03); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
  onProgress?.(0.6);
  await slice();

  // ---------- built things: Kingpost's east end, the Warden post and its waystone, the ferry landing, the picker's hut ----------
  const built = new Group(); built.name = 'r03-built';
  const deckM = wood('#9c6a44', '#603a22', 0.3, positionWorld.x), wallM = wood('#b5784a', '#6e4228', 0.24), postM = wood('#5b3a24', '#3a2416', 0.4);
  // dressed stone in courses: rows by height, each block its own shade, dark mortar joints (the hut, the waystone)
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const p = positionWorld, row = p.y.mul(2.6).floor(), along = p.x.add(p.z).mul(1.5).add(row.mul(0.5));
    const cell = along.floor(), h1 = sin(cell.mul(91.7).add(row.mul(13.1))).mul(43758.5).fract();
    const joint = smoothstep(0.0, 0.06, p.y.mul(2.6).fract()).mul(smoothstep(0.0, 0.05, along.fract())).mul(smoothstep(1.0, 0.95, along.fract()));
    stoneM.colorNode = mix(hex('#5d574e'), mix(hex('#8f877a'), hex('#c2b8a4'), h1.mul(0.7).add(mx_noise_float(vec3(p.mul(1.4))).mul(0.15).add(0.15))), joint.mul(0.85).add(0.15));
  }
  const greenM = new MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 }); greenM.colorNode = mix(hex('#3e5b3a'), hex('#557a4a'), mx_noise_float(vec3(positionWorld.mul(2))).mul(0.5).add(0.5));
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); built.add(m); return m; };
  {
    // Kingpost's east end: the covered bridge's last 36 m over the Wend, from the west edge to its east portal
    const x0 = -44, x1 = -4.6, cx = (x0 + x1) / 2, L = x1 - x0, zb = 141, hw = 2.6;
    add(new BoxGeometry(L, 0.4, hw * 2), deckM, cx, 0.3, zb);
    for (const s of [-1, 1]) { add(new BoxGeometry(L, 2.6, 0.18), wallM, cx, 1.8, zb + s * hw); add(new BoxGeometry(L + 1, 0.18, hw * 1.5), greenM, cx, 4.15, zb + s * hw * 0.62, 0, s * 0.62); }
    for (let x = x0; x <= x1; x += 2.2) for (const s of [-1, 1]) add(new BoxGeometry(0.28, 3.2, 0.28), postM, x, 1.9, zb + s * hw);
    for (const x of [x0 + 8, x0 + 24]) add(new CylinderGeometry(0.35, 0.4, 3.4, 10), postM, x, -1.4, zb);
    M.addBox({ x: cx, z: zb - hw - 0.1, hx: L / 2 + 1, hz: 0.2, rot: 0 }, 'r03'); M.addBox({ x: cx, z: zb + hw + 0.1, hx: L / 2 + 1, hz: 0.2, rot: 0 }, 'r03');
  }
  {
    // the Warden post at the gap: a stone hut with a green slate roof, its door to the road, a flagpole with the Warden pennant, a bench
    const hx = 19.6, hz = 7.6, hy = M.heightR03(hx, hz) - 0.1;
    add(new BoxGeometry(4.6, 3.0, 3.8), stoneM, hx, hy + 1.5, hz);
    for (const s of [-1, 1]) add(new BoxGeometry(5.2, 0.18, 2.6), greenM, hx, hy + 3.55, hz + s * 1.05, 0, s * 0.55);
    add(new BoxGeometry(1.1, 2.0, 0.1), postM, hx - 2.31, hy + 1.0, hz, Math.PI / 2);
    add(new BoxGeometry(1.4, 0.22, 0.3), postM, hx - 2.34, hy + 2.1, hz, Math.PI / 2);
    // a window either side of the door, green shutters open beside it
    for (const dz of [-1.25, 1.25]) {
      add(new BoxGeometry(0.62, 0.62, 0.06), postM, hx - 2.32, hy + 1.6, hz + dz, Math.PI / 2);
      for (const s of [-1, 1]) add(new BoxGeometry(0.34, 0.66, 0.05), greenM, hx - 2.36, hy + 1.6, hz + dz + s * 0.5, Math.PI / 2);
    }
    add(new CylinderGeometry(0.06, 0.07, 6.5, 6), postM, 14.2, hy + 3.25, 10.6);
    M.addBox({ x: hx, z: hz, hx: 2.4, hz: 2.0, rot: 0 }, 'r03'); M.addSolid({ x: 14.2, z: 10.6, r: 0.2 }, 'r03');
    // the waystone: a tall dressed stone by the road, WARDENS' GAP cut in it
    add(new BoxGeometry(0.7, 2.6, 0.5), stoneM, 13.6, M.heightR03(13.6, -1.5) + 1.2, -1.5, 0.3);
    M.addSolid({ x: 13.6, z: -1.5, r: 0.5 }, 'r03');
  }
  {
    // the ferry landing: a plank stage on posts out over the upper water, the ferryman's punt moored to it, a lantern post
    const J = R3.rooms[2];
    add(new BoxGeometry(J.hx * 2 + 0.6, 0.2, J.hz * 2 + 0.4), deckM, J.x, J.y! - 0.1, J.z);
    for (const [dx, dz] of [[-1.9, -0.8], [-1.9, 0.8], [1.6, -0.8], [1.6, 0.8]]) add(new CylinderGeometry(0.12, 0.14, 3.2, 8), postM, J.x + dx, J.y! - 1.4, J.z + dz);
    const hull = add(new BoxGeometry(5.2, 0.5, 1.5), deckM, J.x - 1.2, R3.waterUp + 0.15, J.z - 2.3, 0.08);
    hull.name = 'punt';
    add(new BoxGeometry(5.4, 0.08, 1.7), postM, J.x - 1.2, R3.waterUp + 0.42, J.z - 2.3, 0.08);
    add(new CylinderGeometry(0.035, 0.035, 5.5, 5), postM, J.x - 3.2, R3.waterUp + 1.6, J.z - 2.4, 0, 0.25);
  }
  {
    // the picker's hut in the orchards: timber walls, a sod roof, apple crates stacked at its door
    const px = -17, pz = -72, py = M.heightR03(px, pz) - 0.1;
    add(new BoxGeometry(4.2, 2.6, 3.2), wallM, px, py + 1.3, pz);
    for (const s of [-1, 1]) add(new BoxGeometry(4.8, 0.16, 2.3), postM, px, py + 3.0, pz + s * 0.85, 0, s * 0.6);
    M.addBox({ x: px, z: pz, hx: 2.2, hz: 1.7, rot: 0 }, 'r03');
    for (let k = 0; k < 4; k++) add(new BoxGeometry(0.7, 0.5, 0.5), wallM, px + 2.6 + (k % 2) * 0.75, py + 0.25 + Math.floor(k / 2) * 0.5, pz + 1.0);
    M.addSolid({ x: px + 3.0, z: pz + 1.0, r: 0.8 }, 'r03');
    // ladders against two trees on the rows
    for (const [lx, lz, ry] of [[9, -46, 0.4], [-8, -86, -0.6]] as const) { const ly = M.heightR03(lx, lz); for (const s of [-1, 1]) add(new BoxGeometry(0.07, 3.4, 0.07), postM, lx + s * 0.26, ly + 1.6, lz, ry, 0.22); for (let k = 0; k < 7; k++) add(new BoxGeometry(0.55, 0.05, 0.05), postM, lx, ly + 0.3 + k * 0.45, lz + 0.03 + k * 0.1, ry); }
  }
  // signposts: at the bridge, by the falls, at the crest (two draws for all of them)
  {
    const signs = new Group(), pm = wood('#6b4a30', '#3e2a1a', 0.5), bm = wood('#c9955f', '#8a5a38', 0.16);
    for (const sg of SIGNS3) { const o = signpost(pm, bm); o.position.set(sg.x, M.heightR03(sg.x, sg.z), sg.z); o.rotation.y = sg.yaw; signs.add(o); M.addSolid({ x: sg.x, z: sg.z, r: 0.45 }, 'r03'); }
    built.add(mergeByMaterial(signs));
  }
  await slice();
  root.add(mergeByMaterial(built));
  // the Warden pennant on its pole (a cloth of its own: it waves)
  const pennant = new Mesh(new PlaneGeometry(1.3, 0.8, 8, 2), (() => { const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }); m.colorNode = mix(hex('#2f5a34'), hex('#e9e2c6'), smoothstep(0.42, 0.46, uv().y).mul(smoothstep(0.58, 0.54, uv().y))); return m; })());
  pennant.position.set(14.2 + 0.65, M.heightR03(14.2, 10.6) + 6.0, 10.6); pennant.castShadow = true; pennant.name = 'pennant';
  root.add(pennant);
  onProgress?.(0.7);
  await slice();

  // ---------- the basin from the crest: the lake, the far shore, Lanternfair's roofs and bell tower in the haze ----------
  {
    const lakeM = new MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0 });
    const q = positionWorld.xz, rip = mx_noise_float(vec3(q.mul(0.06).add(vec2(time.mul(0.01), 0)), time.mul(0.05)));
    lakeM.colorNode = mix(hex('#3a8ea6'), hex('#8fd0d8'), smoothstep(-0.5, 0.9, rip));
    const lake = new Mesh(new PlaneGeometry(900, 520).rotateX(-Math.PI / 2), lakeM); lake.position.set(0, -12, -420); lake.name = 'sea';
    root.add(lake);
    // the Wend's two arms through the town, down to the lake
    for (const dx of [-30, 34]) { const arm = new Mesh(new PlaneGeometry(7, 150).rotateX(-Math.PI / 2), lakeM); arm.position.set(TOWN3.x + dx, -11.45, TOWN3.z - 30); arm.name = 'sea'; root.add(arm); }
    // the far shore: meadow land round the town, unlit beyond the fog's reach of detail
    const shoreM = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    shoreM.colorNode = mix(hex('#5f9a3e'), hex('#86b452'), mx_noise_float(vec3(positionWorld.xz.mul(0.02), 1)).mul(0.5).add(0.5));
    const shoreG = new PlaneGeometry(700, 340, 40, 20).rotateX(-Math.PI / 2);
    // (level by the water, where the town stands; rising to hills behind it)
    { const p = shoreG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, M.smooth(50, -110, z) * (12 + 6 * M.fbm2(x * 0.01, z * 0.01))); } shoreG.computeVertexNormals(); }
    const shore = new Mesh(shoreG, shoreM); shore.position.set(20, -11.6, -420); shore.name = 'terrain';
    root.add(shore);
  }
  {
    // Lanternfair on the far shore (T02, the next build: seen, not walked): roofs climbing the shore round its bell tower, the Wend's
    // two arms either side, the quay's lantern posts; at 300 m the haze softens it to a skyline
    const house = props.get('House_1'), town: Placement[] = [];
    for (let i = 0; i < 70 && town.length < 48; i++) {
      // (a town in depth, not a row: streets climbing back from the quays, the Wend's two arms left open through it)
      const x = TOWN3.x + (R() - 0.5) * 150, z = TOWN3.z + 12 - R() * 70;
      if (Math.hypot(x - TOWN3.x, z - (TOWN3.z - 14)) < 10 || Math.abs(x - (TOWN3.x - 30)) < 5 || Math.abs(x - (TOWN3.x + 34)) < 5) continue;
      town.push({ name: 'House_1', x, z, rot: Math.round(R() * 4) * (Math.PI / 2) + R.range(-0.2, 0.2), scale: R.range(3.0, 3.8), tint: Math.floor(R() * 5) });
    }
    if (house) { const g = instanceProps(props, town, (x, z) => TOWN3.y + Math.max(0, -(z - TOWN3.z)) * 0.12); g.traverse((o) => { o.castShadow = false; }); root.add(g); }
    // the bell tower: a square stone shaft, its belfry open on four sides, a steep slate spire, the bell's gold in the arch
    const tw: BufferGeometry[] = [], tx = TOWN3.x, tz = TOWN3.z - 14, ty = TOWN3.y + 1.7;
    const tb = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); tw.push(g); };
    tb(8, 30, 8, tx, ty + 15, tz);
    for (const [dx, dz] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]]) tb(1.4, 7, 1.4, tx + dx, ty + 33.5, tz + dz);
    tb(8.6, 1.2, 8.6, tx, ty + 30.4, tz); tb(8.8, 1.0, 8.8, tx, ty + 37.4, tz);
    const spire = new CylinderGeometry(0, 6.6, 14, 4); spire.rotateY(Math.PI / 4); spire.translate(tx, ty + 45, tz);
    const sm = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }); sm.colorNode = hex('#4a5866');
    const gold = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.7 }); gold.colorNode = hex('#d8a83a');
    const bellG = new CylinderGeometry(1.2, 2.0, 2.6, 12); bellG.translate(tx, ty + 33.2, tz);
    const tower = new Group();
    tower.add(new Mesh(mergeTo(tw), stoneM), new Mesh(spire, sm), new Mesh(bellG, gold));
    tower.traverse((o) => { o.castShadow = false; });
    root.add(tower);
  }
  onProgress?.(0.85);
  await slice();

  // ---------- tall grass: the kit's blades over the four patches ----------
  tallGrass(w, { lo: '#24592a', mid: '#4f9a35', hi: '#a5d45c', height: 1, K: 1.35 });
  // falling blossom over the orchards
  particles(w, { count: 70, area: [26, 34, 6], mode: 'fall', speed: 0.03, size: [0.04, 0.08], color: '#ffe8ef', opacity: 0.6, sway: 1.6, y0: 10, origin: [2, -68] });
  await slice();
  const view = done(w, sun);
  onProgress?.(1);
  let t = 0;
  return {
    view, w,
    tick(dt) { t += dt; pennant.rotation.y = Math.sin(t * 2.1) * 0.25; },
  };
}

/** Lanternfair's place on the far shore (the reveal's camera looks at it) */
export const TOWN3 = { x: 22, z: -322, y: -11.4 };
/** one geometry from boxes */
function mergeTo(geos: BufferGeometry[]) { const m = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false)!; m.computeBoundingSphere(); return m; }
/** R03's signposts (read at index.ts's talkables) */
export const SIGNS3: M.Sign[] = [
  { x: 6.8, z: 132, yaw: 2.7, title: 'Wardens\u2019 Gap', text: 'WARDENS\u2019 GAP. Route 3: up the gorge road to the Warden post and the orchards. <k>Lanternfair</k> beyond the rise.' },
  { x: 7.2, z: 74, yaw: -1.9, title: 'Gorge Falls', text: 'GORGE FALLS. Path down to the pool. Do not wake the Slowpoke. \u2014 The Wardens' },
  { x: 7.8, z: 49, yaw: -1.7, title: 'Ferry landing', text: 'FERRY LANDING. A. Brack, ferryman. Crossings and lessons, when the river allows.' },
  { x: -3.8, z: -122, yaw: 0.3, title: 'Lanternfair', text: 'LANTERNFAIR. Down the rise, over the Wend\u2019s two arms. Market every day; the lanterns float at nightfall.' },
];
