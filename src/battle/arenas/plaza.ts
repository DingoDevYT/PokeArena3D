import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Euler, Group, Matrix4, Mesh, Quaternion, SpriteNodeMaterial, Vector3,
} from 'three/webgpu';
import {
  abs, atan, attribute, dot, float, floor, fract, mix, mod, mx_fractal_noise_float, mx_noise_float, luminance, positionGeometry, positionLocal, positionWorld, sin, smoothstep,
  step, texture, time, vec2, vec3, vec4,
} from 'three/tsl';
import { instanceProps, loadProps, propObject, type Placement } from '../../world/props';
import { instanceMatrices, loadAssets, type AssetTune } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { done, fog, hex, lights, ownCopy, particles, pools, sc, sdBox, skyDome, solids, tallGrass, terrain, world, type ArenaView } from './kit';

/* Lumiose Plaza: an evening city square in the spirit of Legends Z-A's Lumiose City. The court is the sim's 60 x 44 m box laid with
   a paver pattern (fountain ring, radial star, promenade bands); cream stone terraces with slate mansard roofs, shutters, balconies and
   lit shopfronts close it on every side (two instanced meshes, window grid shaded from world coordinates); a lattice tower rises over
   the rooftops. Cover: fountain, planters, lamp posts, benches; café sets and crates break; the basin and a rain puddle soak; flower
   beds hide. All of it is drawn from procedural materials: only the planters' shrubs and the street trees come from the world kit. */
const hash2 = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
const rngSeed = (n: number) => fract(Math.sin(n * 12.9898) * 43758.5453);

/** the city kit's grade: evening-lit stone, warm windows, the glowing tower */
const cityTune: AssetTune = (m, src, asset) => {
  if (src.name === 'MI_Glass') {            // dark panes; a scatter of them lit warm for the evening
    m.transparent = false; m.opacity = 1; m.depthWrite = true; m.roughness = 0.22; m.metalness = 0.25;
    m.colorNode = hex('#2a4560');
    const cell = vec2(floor(positionWorld.x.add(positionWorld.z).mul(0.5)), floor(positionWorld.y.div(3)));
    m.emissiveNode = vec3(1.0, 0.7, 0.36).mul(step(0.55, hash2(cell.add(floor(positionWorld.z.mul(0.5)).mul(3.7)))).mul(0.85));
  } else if (src.name === 'MI_Trim' && src.map) {  // the kit's stone is a dark saturated tan: wash it out toward evening-lit cream
    const t = texture(src.map).rgb;
    m.colorNode = vec4(mix(vec3(luminance(t)), t, 0.4).mul(vec3(3.4, 3.05, 2.6)), 1);
  }
  else if (src.name === 'MI_Trim_Green') m.color.setRGB(1.0, 1.3, 1.2);
  else if (src.name === 'MI_Roof_Slate' && src.map) { const t = texture(src.map).rgb; m.colorNode = vec4(mix(vec3(luminance(t)), t, 0.4).mul(vec3(1.5, 1.75, 2.3)), 1); }
  else if (asset === 'tower') {              // the lattice glows from the foot to the beacon
    m.color.setRGB(0.8, 0.95, 1.2);
    m.emissiveNode = vec3(0.2, 0.75, 1.0).mul(smoothstep(0.0, 1.0, positionLocal.y.div(100)).mul(0.9).add(0.12));
    m.metalness = 0.3;
  } else if (asset === 'lamp') m.color.setRGB(1.1, 1.05, 1.0);
};

export async function buildPlaza(ar: any): Promise<ArenaView> {
  // every download starts now (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const cityP = quiet(loadAssets(`${BASE}world/city.glb`, cityTune)), propsP = quiet(loadProps(`${BASE}world/props.glb`, 'plaza'));
  const w = world(ar, 5150);
  const { wx, wz } = w;
  const { HX, HZ, ponds, grassP, solid, root, R } = w;
  w.heightAt = () => 0;
  const heightAt = w.heightAt;

  // ---------- evening light and sky ----------
  const haze = fog(w, '#ead3c6', 90, 380);
  const sun = lights(w, { sky: '#a9b6f0', ground: '#f3d7b8', hemi: 1.75, sun: '#ffdcae', sunI: 2.5, dir: [0.62, 0.66, -0.38], shadowFar: 220 });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(1.0, 0.8, 0.6), smoothstep(0.0, 0.1, elev).mul(smoothstep(0.35, 0.02, elev)));
    c = mix(c, vec3(0.74, 0.7, 0.92), smoothstep(0.05, 0.4, elev));
    c = mix(c, vec3(0.38, 0.45, 0.82), smoothstep(0.3, 0.95, elev));
    const cl = mx_fractal_noise_float(vec3(dir.x.div(elev.add(0.4)).mul(1.5).add(time.mul(0.008)), dir.z.div(elev.add(0.4)).mul(2.4), 6), 4, 2, 0.5).mul(0.5).add(0.5);
    c = mix(c, vec3(1.0, 0.82, 0.78), smoothstep(0.5, 0.78, cl).mul(smoothstep(0.02, 0.3, elev)).mul(smoothstep(0.9, 0.3, elev)).mul(0.75));
    const sunDir = vec3(0.62, 0.66, -0.38).normalize();
    return c.add(vec3(1, 0.7, 0.4).mul(dir.dot(sunDir).max(0).pow(10).mul(0.35)));
  });

  // ---------- paving ----------
  terrain(w, {
    size: 260, res: 64, grid: 32, height: () => 0,
    masks: [null, null, null],
    shade: ({ xz, soak }) => {
      const row = floor(xz.y.mul(2.2)), px = xz.x.add(mod(row, 2).mul(0.5)), cell = vec2(floor(px.mul(1.1)), row);
      const f = vec2(fract(px.mul(1.1)), fract(xz.y.mul(2.2)));
      const edge = f.x.min(f.x.oneMinus()).min(f.y.min(f.y.oneMinus()).mul(2.0));
      const h = hash2(cell), h2 = hash2(cell.add(7.7));
      let stone = mix(mix(hex('#d6cbb8'), hex('#c4b8a4'), h), hex('#e5dccb'), h2.mul(0.5));
      stone = stone.mul(mix(float(0.93), float(1.05), mx_noise_float(vec3(xz.mul(2.3), 1)).mul(0.5).add(0.5)));
      stone = mix(hex('#6f665e'), stone, smoothstep(0.02, 0.08, edge));                                                // joints
      const dist = xz.length(), ang = atan(xz.y, xz.x);
      // promenade bands along the spawn axis
      const band = smoothstep(2.9, 2.6, abs(xz.y));
      stone = mix(stone, stone.mul(vec3(1.06, 1.04, 1.0)).add(0.03), band.mul(0.8));
      const bandLine = smoothstep(0.07, 0.0, abs(abs(xz.y).sub(2.95)));
      stone = mix(stone, hex('#7f7b84'), bandLine.mul(0.85));
      // fountain: dark ring, then an eight-point star in two stones
      const spokes = smoothstep(0.0, 0.1, sin(ang.mul(8)).abs().sub(0.5).mul(2).abs().sub(0.0));
      const starZone = smoothstep(4.3, 4.5, dist).mul(smoothstep(10.3, 10.1, dist));
      stone = mix(stone, mix(hex('#b9aea0'), hex('#e9e0cd'), step(0.0, sin(ang.mul(8))).mul(0.8).add(spokes.mul(0.0))), starZone.mul(0.85));
      stone = mix(stone, hex('#7a7f8c'), smoothstep(0.22, 0.0, abs(dist.sub(4.0))).mul(0.95));                         // basin kerb
      stone = mix(stone, hex('#7f7b84'), smoothstep(0.1, 0.0, abs(dist.sub(10.3))));
      // an inlaid border just inside the wall line
      const bx = abs(xz.x).sub(HX - 1.0), bz = abs(xz.y).sub(HZ - 1.0);
      stone = mix(stone, hex('#8a8591'), smoothstep(0.14, 0.0, abs(bx.max(bz))).mul(smoothstep(-0.3, 0.0, bx.max(bz).negate().add(1.2))).mul(0.8));
      // streets beyond the court: darker setts
      const outside = smoothstep(HX + 0.2, HX + 1.0, abs(xz.x)).max(smoothstep(HZ + 0.2, HZ + 1.0, abs(xz.y)));
      stone = mix(stone, stone.mul(vec3(0.68, 0.68, 0.72)), outside.mul(0.9));
      // soaked after Surf: darker and cooler
      return mix(stone, stone.mul(vec3(0.62, 0.68, 0.8)), soak.mul(smoothstep(HX + 3, HX - 1, abs(xz.x)).mul(smoothstep(HZ + 3, HZ - 1, abs(xz.y)))));
    },
    roughness: (soak) => mix(float(0.88), float(0.35), soak),
  });
  void sdBox;

  // ---------- the basin and the rain puddle ----------
  pools(w, (q, d, p) => {
    const ripple = mx_noise_float(vec3(q.mul(1.8).add(vec2(time.mul(0.3), time.mul(0.2))), time.mul(0.25))).mul(0.5).add(0.5);
    const isBasin = p.r > 3 ? 1 : 0;
    let c = mix(hex(isBasin ? '#3aa7bd' : '#7aa4c0'), hex(isBasin ? '#9be6e6' : '#c3d9e8'), smoothstep(0.3, 0.95, d));
    c = mix(c, hex('#ffffff'), smoothstep(0.62, 0.9, ripple).mul(0.28));
    return mix(c, hex('#fbfdff'), smoothstep(0.9, 0.99, d).mul(0.5));
  }, { rough: 0.08, y: 0.012, extra: 0.15 });

  // ---------- the city kit: terraces assembled from instanced stone modules, street furniture, the tower ----------
  const city = await cityP;
  const kit = (n: string) => city.get('kit_' + n)!;
  const lists = new Map<string, Matrix4[]>();
  const q = new Quaternion(), e = new Euler(), one = new Vector3(1, 1, 1), tv = new Vector3();
  const put = (key: string, x: number, y: number, z: number, ry: number) => {
    (lists.get(key) ?? lists.set(key, []).get(key)!).push(new Matrix4().compose(tv.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), one));
  };

  type B = { x: number; z: number; w: number; d: number; h: number };
  const blocks: B[] = [];
  const add = (x: number, z: number, wd: number, dp: number, floors: number) => blocks.push({ x, z, w: wd, d: dp, h: 4.8 + floors * 3.7 });
  // near ring: terraces facing the court, with street gaps at the corners and mid-sides
  {
    const zN = HZ + 16, xE = HX + 17;   // the camera trails a fighter by up to ~10 m, so the terraces stand well back from the wall
    for (const sgn of [-1, 1]) {
      add(-23 * sgn, sgn * zN, 22, 11, 5); add(sgn * 2, sgn * zN, 24, 11, 6); add(26 * sgn, sgn * zN, 22, 11, 5);
      add(sgn * xE, -14 * sgn, 11, 24, 5); add(sgn * xE, 14 * sgn, 11, 24, 6);
    }
    // second row and skyline
    for (let i = -4; i <= 4; i++) { add(i * 17 + 3, -(HZ + 36), 16, 12, 6 + (i & 3)); add(i * 17 - 3, HZ + 36, 16, 12, 6 + ((i + 1) & 3)); }
    for (let i = -3; i <= 3; i++) { add(-(HX + 40), i * 17, 14, 15, 6 + (i & 3)); add(HX + 40, i * 17 + 5, 14, 15, 6 + ((i + 2) & 3)); }
    for (let i = -6; i <= 6; i++) { add(i * 22, -(HZ + 68), 18, 14, 8 + (i & 5)); add(i * 22 + 7, HZ + 68, 18, 14, 8 + ((i + 3) & 5)); }
  }
  blocks.forEach((b, bi) => {
    const tier = bi < 10 ? 'n' : bi < 42 ? 'm' : 'f', lite = tier === 'n' ? '' : '_lite';
    const nW = Math.max(3, Math.round(b.w / 2)), nD = Math.max(3, Math.round(b.d / 2));
    const floors = Math.min(tier === 'n' ? 9 : tier === 'm' ? 10 : 12, Math.max(4, Math.round((b.h - 4.1) / 3)));
    const sides = [{ n: nW, ry: 0, off: nD }, { n: nW, ry: Math.PI, off: nD }, { n: nD, ry: Math.PI / 2, off: nW }, { n: nD, ry: -Math.PI / 2, off: nW }];
    const corners = new Set<string>();
    sides.forEach((s, si) => {
      const nx = Math.sin(s.ry), nz = Math.cos(s.ry), tx = Math.cos(s.ry), tz = -Math.sin(s.ry);
      if (tier !== 'n' && nx * -b.x + nz * -b.z <= 0) return;                      // distant blocks only show the faces turned toward the court
      for (let i = 0; i < s.n; i++) {
        const lx = (i - (s.n - 1) / 2) * 2, x = b.x + tx * lx + nx * s.off, z = b.z + tz * lx + nz * s.off;
        for (let f = 0; f < floors; f++) {
          const hsh = (i * 7 + f * 3 + si * 5 + bi * 11) % 9;
          let piece: string;
          if (f === 0) piece = si === 1 - (bi & 1) && i === Math.floor(s.n / 2) ? 'DoorFrame_Trim' : (i + si + bi) % 4 !== 3 ? 'Trim_FirstFloor_Window_001' : 'Trim_FirstFloor_Wall';
          else piece = hsh === 4 || (tier === 'f' && hsh % 2 === 0) || (tier === 'm' && hsh % 3 === 0) ? 'Trim_Plain_3' : 'Trim_Window';
          const key = tier + ':' + (lite && /Window|DoorFrame/.test(piece) ? piece + lite : piece);
          put(key, x, f * 3, z, s.ry);
        }
        put(tier + ':Cornice_Trim_Center', x, floors * 3, z, s.ry);
        put(tier + (i % 3 === 1 && tier !== 'f' ? ':Roof_SlateCornice_Window_1' : ':Roof_SlateCornice_Center'), x, floors * 3 + 1, z, s.ry);
      }
      for (const end of [-1, 1]) {
        const lx = end * s.n, cx = b.x + tx * lx + nx * s.off, cz = b.z + tz * lx + nz * s.off, k = `${Math.round(cx)},${Math.round(cz)}`;
        if (corners.has(k)) continue; corners.add(k);
        for (let f = 0; f < floors; f++) put(tier + ':' + (f === 0 ? 'Trim_Column_Bottom' : f === floors - 1 ? 'Trim_Column_Top' : 'Trim_Column_Center'), cx, f * 3, cz, 0);
      }
    });
  });
  for (const [key, mats] of lists) {
    const [tier, piece] = key.split(':'), prop = kit(piece);
    if (!prop) { console.warn('plaza: no kit piece', piece); continue; }
    const g = instanceMatrices(prop, mats, { shadow: tier === 'n' });
    g.name = 'terraces-' + key;
    root.add(g);
  }

  // ---------- the lattice tower over the rooftops ----------
  {
    const t = city.get('tower')!, g = propObject(t, 28);
    g.position.set(-48, 0, -92); g.scale.set(0.75, 1, 0.75);
    g.traverse((o) => { o.castShadow = false; });
    root.add(g);
  }

  // ---------- street furniture ----------
  const lamps: Vector3[] = [];
  for (const o of w.obs) if (o.prop === 'lamp') lamps.push(new Vector3(wx(o.x), 0, wz(o.y)));
  // the street lamps stand 4 m out, between the street trees (5.5 m out, every 12.5 m): their lanterns hang 1.1-1.5 m toward
  // the court, still clear of the box the chase lens keeps to (1.2 m out, camera.ts), so none hangs over a lens at the edge
  for (let x = -HX + 11.25; x <= HX - 11; x += 12.5) for (const z of [-HZ - 4, HZ + 4]) lamps.push(new Vector3(x, 0, z));
  for (const z of [-HZ + 13.5, HZ - 15.5]) for (const x of [-HX - 4, HX + 4]) lamps.push(new Vector3(x, 0, z));
  {
    const mats = lamps.map((p) => { const ry = Math.atan2(-p.x, -p.z); return new Matrix4().compose(p, new Quaternion().setFromEuler(new Euler(0, ry, 0)), one); });
    root.add(instanceMatrices(city.get('lamp')!, mats, { shadow: true }));
    // soft halo at each lantern: one quad per lamp, its centre a vertex attribute (as kit.ts particles() and the shrine's halos). A
    // sprite material places its quad by positionNode and reads no instance matrix: as an InstancedMesh all 16 halos drew at
    // the plaza's centre, inside the fountain
    const n = lamps.length, pos = new Float32Array(n * 12), ctr = new Float32Array(n * 12), idx: number[] = [];
    lamps.forEach((p, i) => {
      const ry = Math.atan2(-p.x, -p.z), cx = p.x + Math.sin(ry) * 1.1, cz = p.z + Math.cos(ry) * 1.1;
      [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([qx, qy], k) => { pos.set([qx, qy, 0], (i * 4 + k) * 3); ctr.set([cx, 2.9, cz], (i * 4 + k) * 3); });
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('centre', new BufferAttribute(ctr, 3)); g.setIndex(idx);
    const halo = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true, blending: AdditiveBlending });
    halo.positionNode = attribute<'vec3'>('centre', 'vec3');
    halo.colorNode = vec3(1.0, 0.72, 0.38); halo.scaleNode = vec2(1.6, 1.6);
    halo.opacityNode = smoothstep(1, 0.1, positionGeometry.xy.mul(2).length()).mul(0.55);
    const hm = new Mesh(g, halo);
    hm.frustumCulled = false; hm.renderOrder = 4; hm.name = 'particles'; root.add(hm);   // (the lens leaves particles alone)
  }
  { // railing on the wall line: iron fence panels with a bollard at every corner and mid-span
    const fence: Matrix4[] = [], bol: Matrix4[] = [];
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2.2), ry = -Math.atan2(z1 - z0, x1 - x0);
      for (let i = 0; i < n; i++) fence.push(new Matrix4().compose(new Vector3(x0 + ((x1 - x0) * (i + 0.5)) / n, 0, z0 + ((z1 - z0) * (i + 0.5)) / n), new Quaternion().setFromEuler(new Euler(0, ry, 0)), new Vector3(len / n / 2, 0.55, 1)));
      for (let i = 0; i <= n; i += 2) bol.push(new Matrix4().makeTranslation(x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n));
    };
    const ex = HX + 0.45, ez = HZ + 0.45;
    run(-ex, -ez, ex, -ez); run(-ex, ez, ex, ez); run(-ex, -ez, -ex, ez); run(ex, -ez, ex, ez);
    root.add(instanceMatrices(city.get('fence')!, fence), instanceMatrices(city.get('bollard')!, bol));
  }
  { // curbs round each flower bed
    const curbs: Matrix4[] = [];
    for (const g of grassP) { const n = Math.round((2 * Math.PI * (g.r + 0.15)) / 0.75); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; curbs.push(new Matrix4().compose(new Vector3(g.x + Math.cos(a) * (g.r + 0.15), 0, g.z + Math.sin(a) * (g.r + 0.15)), new Quaternion().setFromEuler(new Euler(0, -a + Math.PI / 2, 0)), one)); } }
    root.add(instanceMatrices(city.get('curb')!, curbs, { shadow: false }));
  }
  { // a few manhole covers in the paving
    const covers: Matrix4[] = [];
    for (const [x, z] of [[-10, 8], [12, -9], [-22, -12], [24, 11], [0, -17]]) covers.push(new Matrix4().makeTranslation(x, 0.01, z));
    root.add(instanceMatrices(city.get('manholecover')!, covers, { shadow: false }));
  }

  // ---------- kit pieces: street trees and the planters' shrubs ----------
  // the trees line the street 5.5 m out from the wall: the chase lens stays within 1.2 m of the court (camera.ts clampBoom),
  // so it never ends up inside a canopy, and the terraces start at +10 m
  const props = await propsP;
  const place: Placement[] = [];
  for (const sgn of [-1, 1]) for (let x = -HX + 5; x <= HX - 4; x += 12.5) place.push({ name: R.pick(['Tree_2', 'Tree_3', 'Tree_5']), x: x + R.range(-1, 1), z: sgn * (HZ + 5.5), rot: R() * 6.28, scale: sc('Tree_3', R.range(0.8, 1), ), tint: Math.floor(R() * 5) });
  for (const sgn of [-1, 1]) for (let z = -HZ + 6; z <= HZ - 5; z += 15) place.push({ name: R.pick(['Tree_2', 'Tree_3', 'Tree_5']), x: sgn * (HX + 5.5), z, rot: R() * 6.28, scale: sc('Tree_3', R.range(0.8, 1)), tint: Math.floor(R() * 5) });
  root.add(instanceProps(props, place, heightAt));

  // ---------- gameplay cover ----------
  const piece = (name: string, s = 1) => ownCopy(city.get(name)!, s);
  solids(w, (o, _x, _z, r) => {
    const g = new Group();
    if (o.prop === 'fountain') { g.add(piece('fountain', Math.max(0.7, r / 1.4))); return { obj: g }; }
    if (o.prop === 'planter') {
      const base = piece('planter_single', (r * 2) / 2.0); g.add(base);
      const shrub = piece('shrub', (r * 2) / 2.6); shrub.position.y = 0.55 * (r / 1.1); g.add(shrub);
      return { obj: g, col: '#b8aa98' };
    }
    if (o.prop === 'lamp') return null;                     // collider only: the lamp itself is instanced with the street lamps
    if (o.prop === 'cafe') {
      g.add(piece('cafe_table'));
      const um = piece('parasol'); um.position.y = 0.0; g.add(um);
      for (const a of [0.5, 2.9]) { const c = piece('cafe_chair'); c.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95); c.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); g.add(c); }
      return { obj: g };
    }
    if (o.prop === 'crate') {
      const a = piece('crate', 1.0); a.rotation.y = R() * 0.5; g.add(a);
      const b = piece('crate', 0.68); b.position.set(0.3, 1.0, 0.1); b.rotation.y = R() * 1.2; g.add(b);
      return { obj: g, col: '#a8865a' };
    }
    return null;
  });
  { // benches (chains of colliders): one model per ~1.9 m of chain
    const benches: Matrix4[] = [], byLog = new Map<string, any[]>();
    for (const o of w.obs) if (o.prop === 'bench') (byLog.get(o.log) ?? byLog.set(o.log, []).get(o.log)!).push(o);
    for (const c of byLog.values()) {
      const x = c.reduce((s, o) => s + wx(o.x), 0) / c.length, z = c.reduce((s, o) => s + wz(o.y), 0) / c.length, rot = -c[0].ang, len = c[0].len + 0.4;
      const n = Math.max(1, Math.round(len / 1.9)), tx = Math.cos(rot), tz = -Math.sin(rot);
      for (let i = 0; i < n; i++) { const lx = (i - (n - 1) / 2) * (len / n); benches.push(new Matrix4().compose(new Vector3(x + tx * lx, 0, z + tz * lx), new Quaternion().setFromEuler(new Euler(0, rot, 0)), new Vector3(len / n / 1.9, 1, 1))); }
    }
    if (benches.length) root.add(instanceMatrices(city.get('bench')!, benches));
  }
  // fountain jets and warm evening motes
  particles(w, { count: 40, area: [0.5, 0.5, 2.4], mode: 'rise', speed: 0.5, size: [0.05, 0.1], color: '#e8fbff', opacity: 0.7, additive: true, sway: 0.5, y0: 1.8 });
  tallGrass(w, { lo: '#2f6a3a', mid: '#6cc06a', hi: '#f4e07a', height: 0.8 });
  particles(w, { count: 90, area: [34, 24, 9], mode: 'drift', speed: 0.03, size: [0.06, 0.14], color: '#ffe3a8', opacity: 0.45, additive: true, sway: 1.8, y0: 0.6 });
  void rngSeed; void vec3;
  return done(w, sun, { hudSeat: 0.42 });
}
