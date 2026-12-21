import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial,
  Quaternion, SphereGeometry, TorusGeometry, Vector3, type Scene,
} from 'three/webgpu';
import {
  abs, atan, attribute, dot, float, floor, fract, mix, mod, mx_fractal_noise_float, mx_noise_float, normalWorld, positionLocal, positionWorld, select, sin, smoothstep,
  step, time, vec2, vec3,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wx, wz } from '../../game/coords';
import { instanceProps, loadProps, plank, type Placement } from '../../world/props';
import { chains, done, fog, hex, lights, ownCopy, particles, pools, sc, sdBox, skyDome, solids, tallGrass, terrain, world, type ArenaView } from './kit';

/* Lumiose Plaza: an evening city square in the spirit of Legends Z-A's Lumiose City. The court is the sim's 60 x 44 m box laid with
   a paver pattern (fountain ring, radial star, promenade bands); cream stone terraces with slate mansard roofs, shutters, balconies and
   lit shopfronts close it on every side (two instanced meshes, window grid shaded from world coordinates); a lattice tower rises over
   the rooftops. Cover: fountain, planters, lamp posts, benches; café sets and crates break; the basin and a rain puddle soak; flower
   beds hide. All of it is drawn from procedural materials: only the planters' shrubs and the street trees come from the world kit. */
const hash2 = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
const rngSeed = (n: number) => fract(Math.sin(n * 12.9898) * 43758.5453);

export async function buildPlaza(scene: Scene, ar: any): Promise<ArenaView> {
  const w = world(scene, ar, 5150);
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
    masks: () => [0, 0, 0],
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

  // ---------- buildings: instanced stone terraces + slate mansard roofs ----------
  type B = { x: number; z: number; w: number; d: number; h: number; tint: number; seed: number };
  const blocks: B[] = [];
  const add = (x: number, z: number, wd: number, dp: number, floors: number, tint = Math.floor(R() * 4)) => blocks.push({ x, z, w: wd, d: dp, h: 4.8 + floors * 3.7, tint, seed: R() });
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
  {
    const n = blocks.length;
    const boxGeo = new BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
    const roofGeo = new CylinderGeometry(0.5 * Math.SQRT2 * 0.66, 0.5 * Math.SQRT2, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); roofGeo.computeVertexNormals();
    const bid = new Float32Array(n * 4), roofH = (b: B) => 3.4 + b.w * 0.05;
    blocks.forEach((b, i) => bid.set([b.seed, b.h, b.tint, 0], i * 4));
    const mk = (geo: BufferGeometry) => { const g = geo.clone(); g.setAttribute('bid', new InstancedBufferAttribute(bid, 4)); return g; };

    const stoneTints = [hex('#efe3cb'), hex('#e6dcc9'), hex('#f1dfc6'), hex('#dfdbd2')];
    void stoneTints;
    const facade = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    {
      const bid4 = attribute<'vec4'>('bid', 'vec4');
      const b = { x: floor(bid4.x.mul(1000).add(0.5)).div(1000), z: floor(bid4.z.add(0.5)) };   // instance seed + tint index, quantised: an interpolated constant jitters by an ULP and the sin-hash amplifies it into per-pixel noise
      const u = select(abs(normalWorld.x).greaterThan(0.5), positionWorld.z, positionWorld.x), y = positionWorld.y;
      const GH = 4.8, FH = 3.7, CW = 2.7;
      const fl = floor(y.sub(GH).div(FH)), fy = fract(y.sub(GH).div(FH)), cu = u.div(CW).add(b.x.mul(9)), idx = floor(cu), fu = fract(cu);
      const upper = step(GH, y);
      const wx = smoothstep(0.2, 0.22, fu).mul(smoothstep(0.8, 0.78, fu)), wy = smoothstep(0.1, 0.12, fy).mul(smoothstep(0.8, 0.78, fy));
      const win = wx.mul(wy).mul(upper);
      const frame = smoothstep(0.17, 0.19, fu).mul(smoothstep(0.83, 0.81, fu)).mul(smoothstep(0.07, 0.09, fy)).mul(smoothstep(0.84, 0.82, fy)).mul(upper).sub(win).max(0);
      const lit = step(0.6, hash2(vec2(idx, fl.add(b.x.mul(50))))).mul(step(0.5, b.x.mul(7).fract().add(0.3)));
      // stone: course lines, soft weathering
      const tint = mix(mix(mix(hex('#efe3cb'), hex('#e4dac6'), step(0.5, b.z)), hex('#f1dcc2'), step(1.5, b.z)), hex('#dcd9d2'), step(2.5, b.z));
      let c = tint.mul(mix(float(0.9), float(1.06), mx_noise_float(vec3(positionWorld.mul(vec3(0.5, 0.35, 0.5)))).mul(0.5).add(0.5)));
      c = c.mul(mix(float(0.94), float(1.0), smoothstep(0.0, 0.03, fract(y.mul(1.0)))));
      const cornice = smoothstep(0.93, 0.97, fy).add(smoothstep(0.05, 0.0, fy)).mul(upper);
      c = mix(c, c.mul(0.82), cornice.mul(0.8));
      c = mix(c, c.mul(vec3(0.82, 0.8, 0.78)), smoothstep(0.35, 0.0, fy).mul(smoothstep(0.1, 0.0, fy.sub(0.0)).oneMinus()).mul(0.0));
      // shutters on every other window, balcony rails on floors 1 and 3
      const shutter = smoothstep(0.1, 0.12, fu).mul(smoothstep(0.2, 0.18, fu)).max(smoothstep(0.8, 0.82, fu).mul(smoothstep(0.9, 0.88, fu))).mul(wy).mul(upper).mul(step(0.5, hash2(vec2(idx.mul(0.5).floor(), fl.add(3))).add(b.x.mul(0.4))));
      c = mix(c, hex('#6a7b91'), shutter.mul(0.95));
      c = mix(c, hex('#f7f0e2'), frame.mul(0.9));
      const rail = step(1.5, mod(fl, 2).add(1)).mul(0).add(step(0.5, mod(fl, 2))).mul(upper).mul(smoothstep(0.34, 0.3, fy)).mul(step(0.04, fy)).mul(smoothstep(0.13, 0.15, fu).mul(smoothstep(0.87, 0.85, fu)));
      const bars = smoothstep(0.35, 0.5, abs(fract(u.mul(5.5)).sub(0.5)).mul(2)).oneMinus().max(smoothstep(0.075, 0.05, abs(fy.sub(0.31))));
      c = mix(c, hex('#262c33'), rail.mul(bars).mul(0.9));
      const glass = mix(hex('#2d4a5e'), hex('#5e8aa3'), smoothstep(0.2, 0.8, fy));
      c = mix(c, glass, win);
      // ground floor: shopfronts with striped awnings
      const ground = step(y, GH), sc2 = u.div(4.6).add(b.x.mul(5)), sidx = floor(sc2), sfu = fract(sc2);
      const shop = smoothstep(0.08, 0.1, sfu).mul(smoothstep(0.92, 0.9, sfu)).mul(smoothstep(0.35, 0.4, y)).mul(smoothstep(3.6, 3.3, y)).mul(ground);
      const mull = smoothstep(0.03, 0.0, abs(fract(sfu.mul(3)).sub(0.5)).sub(0.46).abs());
      let shopCol = mix(hex('#3b3640'), hex('#ffcf8a'), step(0.35, hash2(vec2(sidx, b.x.mul(30)))));
      shopCol = mix(shopCol, hex('#2a2630'), mull.mul(0.6));
      c = mix(c, shopCol, shop);
      const awn = ground.mul(smoothstep(3.55, 3.7, y)).mul(smoothstep(4.55, 4.4, y)).mul(smoothstep(0.06, 0.1, sfu)).mul(smoothstep(0.94, 0.9, sfu));
      const stripes = step(0.5, fract(u.mul(1.9)));
      const awnA = mix(hex('#c8453d'), hex('#f4ece0'), stripes), awnB = mix(hex('#2b8c8c'), hex('#f4ece0'), stripes), awnC = mix(hex('#e0a83a'), hex('#f4ece0'), stripes);
      const ah = hash2(vec2(sidx, b.x.mul(60)));
      c = mix(c, mix(mix(awnA, awnB, step(0.33, ah)), awnC, step(0.66, ah)), awn);
      c = mix(c, c.mul(0.7), smoothstep(3.4, 3.55, y).mul(smoothstep(3.55, 3.4, y)).mul(0.0)); // (awning shadow: left to the shadow map)
      facade.colorNode = c;
      facade.emissiveNode = mix(vec3(0), vec3(1.0, 0.72, 0.38).mul(1.15), win.mul(lit)).add(shop.mul(step(0.35, hash2(vec2(sidx, b.x.mul(30))))).mul(vec3(1.0, 0.75, 0.4)).mul(0.5));
    }
    const roofMat = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0.05 });
    {
      const bid4 = attribute<'vec4'>('bid', 'vec4');
      const b = { x: floor(bid4.x.mul(1000).add(0.5)).div(1000) };
      const u = select(abs(normalWorld.x).greaterThan(abs(normalWorld.z)), positionWorld.z, positionWorld.x), v = positionLocal.y.add(0.5);
      const slate = mix(hex('#4c5c74'), hex('#6b7c96'), mx_noise_float(vec3(positionWorld.mul(1.3))).mul(0.5).add(0.5));
      const ribs = smoothstep(0.0, 0.08, fract(positionWorld.y.mul(2.6)));
      let c = slate.mul(mix(float(0.8), float(1.0), ribs));
      const cu = u.div(3.4).add(b.x.mul(7)), fu = fract(cu), idx = floor(cu);
      const dormer = smoothstep(0.25, 0.28, fu).mul(smoothstep(0.75, 0.72, fu)).mul(smoothstep(0.18, 0.22, v)).mul(smoothstep(0.62, 0.58, v)).mul(step(0.5, normalWorld.y.abs().oneMinus()));
      c = mix(c, hex('#f3ecdc'), dormer.mul(0.9));
      const glass = dormer.mul(smoothstep(0.32, 0.35, fu)).mul(smoothstep(0.68, 0.65, fu)).mul(smoothstep(0.26, 0.3, v)).mul(smoothstep(0.55, 0.51, v));
      c = mix(c, hex('#2d4a5e'), glass);
      c = mix(c, hex('#c7ced6'), smoothstep(0.5, 0.52, normalWorld.y.abs().mul(1.0)).mul(0.9));      // zinc roof deck on top
      roofMat.colorNode = c;
      roofMat.emissiveNode = mix(vec3(0), vec3(1.0, 0.72, 0.38).mul(0.9), glass.mul(step(0.55, hash2(vec2(idx, b.x.mul(40))))));
    }
    const fac = new InstancedMesh(mk(boxGeo), facade, n), roof = new InstancedMesh(mk(roofGeo), roofMat, n);
    const m = new Matrix4(), q = new Quaternion(), e = new Euler();
    blocks.forEach((bl, i) => {
      q.setFromEuler(e.set(0, 0, 0));
      fac.setMatrixAt(i, m.compose(new Vector3(bl.x, 0, bl.z), q, new Vector3(bl.w, bl.h, bl.d)));
      roof.setMatrixAt(i, m.compose(new Vector3(bl.x, bl.h + roofH(bl) / 2, bl.z), q, new Vector3(bl.w, roofH(bl), bl.d)));
    });
    for (const im of [fac, roof]) { im.castShadow = im.receiveShadow = true; im.frustumCulled = false; }
    fac.name = 'terraces'; roof.name = 'roofs';
    root.add(fac, roof);
    // chimney stacks along the near ring
    const chim = new InstancedMesh(new BoxGeometry(0.9, 2.2, 0.9), new MeshStandardNodeMaterial({ color: '#b8a898', roughness: 1 }), 40);
    let ci = 0;
    blocks.slice(0, 10).forEach((bl) => { for (let k = 0; k < 4; k++) chim.setMatrixAt(ci++, m.compose(new Vector3(bl.x + (k - 1.5) * bl.w * 0.22, bl.h + roofH(bl) + 0.9, bl.z + ((k & 1) - 0.5) * bl.d * 0.3), q, new Vector3(1, 1, 1))); });
    chim.count = ci; chim.castShadow = true; chim.frustumCulled = false; root.add(chim);
  }

  // ---------- the lattice tower over the rooftops ----------
  {
    const T = new Group(); T.position.set(-48, 0, -92); root.add(T);
    const body = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.4 });
    const v = positionLocal.y.add(55).div(110), ang = atan(positionLocal.z, positionLocal.x);
    const lat = smoothstep(0.1, 0.0, abs(fract(v.mul(14).add(ang.mul(8 / Math.PI))).sub(0.5)).sub(0.43).abs()).max(smoothstep(0.1, 0.0, abs(fract(v.mul(14).sub(ang.mul(8 / Math.PI))).sub(0.5)).sub(0.43).abs()));
    body.colorNode = mix(hex('#9bb7d8'), hex('#e8f2ff'), v.mul(0.6)).mul(mix(float(1), float(0.55), lat));
    body.emissiveNode = mix(vec3(0.05, 0.12, 0.2).mul(0.5), vec3(0.55, 0.95, 1.0).mul(1.0), lat.mul(0.9).add(smoothstep(0.9, 1.0, v).mul(0.4)));
    const shaft = new Mesh(new CylinderGeometry(1.1, 7.5, 110, 8, 1, true), body); shaft.position.y = 55; shaft.castShadow = false;
    const glow = new MeshStandardNodeMaterial({ roughness: 0.4 }); glow.colorNode = hex('#ffffff'); glow.emissiveNode = vec3(0.7, 1.0, 1.0).mul(1.6);
    T.add(shaft);
    for (const [y, r] of [[40, 3.6], [72, 2.2], [96, 1.5]] as const) { const ring = new Mesh(new TorusGeometry(r + 0.5, 0.35, 6, 24), glow); ring.rotation.x = Math.PI / 2; ring.position.y = y; T.add(ring); }
    const tip = new Mesh(new ConeGeometry(0.5, 14, 8), glow); tip.position.y = 117; T.add(tip);
    const beacon = new Mesh(new SphereGeometry(1.1, 12, 8), glow); beacon.position.y = 112; T.add(beacon);
  }

  // ---------- street furniture ----------
  const iron = new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.5 }); iron.colorNode = hex('#27333b');
  const gold = new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.7 }); gold.colorNode = hex('#d9b25b');
  const lantern = new MeshStandardNodeMaterial({ roughness: 0.5 }); lantern.colorNode = hex('#fff1cf'); lantern.emissiveNode = vec3(1.0, 0.8, 0.45).mul(2.2);
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.9 }); stoneM.colorNode = mix(hex('#cfc4b2'), hex('#e6dccb'), mx_noise_float(vec3(positionWorld.mul(3))).mul(0.5).add(0.5));
  const lampGeo = (() => {
    const parts: BufferGeometry[] = [];
    const base = new CylinderGeometry(0.22, 0.3, 0.5, 10); base.translate(0, 0.25, 0); parts.push(base);
    const post = new CylinderGeometry(0.07, 0.11, 3.6, 10); post.translate(0, 2.2, 0); parts.push(post);
    const arm = new CylinderGeometry(0.04, 0.04, 0.9, 6); arm.rotateZ(Math.PI / 2); arm.translate(0.4, 3.9, 0); parts.push(arm);
    return mergeGeometries(parts.map((g) => g.toNonIndexed()))!;
  })();
  const lampHeadGeo = (() => { const g = new SphereGeometry(0.26, 12, 8); g.scale(1, 1.25, 1); g.translate(0, 0, 0); return g; })();
  const lamps: Vector3[] = [];
  for (const o of w.obs) if (o.prop === 'lamp') lamps.push(new Vector3(wx(o.x), 0, wz(o.y)));
  for (let x = -HX + 4; x <= HX - 3; x += 9.5) for (const z of [-HZ - 0.9, HZ + 0.9]) lamps.push(new Vector3(x, 0, z));
  for (let z = -HZ + 6; z <= HZ - 5; z += 12) for (const x of [-HX - 0.9, HX + 0.9]) lamps.push(new Vector3(x, 0, z));
  {
    const post = new InstancedMesh(lampGeo, iron, lamps.length), head = new InstancedMesh(lampHeadGeo, lantern, lamps.length), m = new Matrix4(), q = new Quaternion(), e = new Euler();
    lamps.forEach((p, i) => {
      const face = Math.atan2(-p.z, -p.x);                                          // arms reach toward the centre
      q.setFromEuler(e.set(0, -face + Math.PI, 0));
      post.setMatrixAt(i, m.compose(p, q, new Vector3(1, 1, 1)));
      const hp = new Vector3(0.82, 3.9, 0).applyQuaternion(q).add(p);
      head.setMatrixAt(i, m.compose(hp, q, new Vector3(1, 1, 1)));
    });
    post.castShadow = true; head.castShadow = false; post.frustumCulled = head.frustumCulled = false;
    root.add(post, head);
  }
  { // railing on the wall line: bollards and two rails
    const posts: Vector3[] = [], rails: { p: Vector3; rot: number; len: number }[] = [];
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2.4), rot = -Math.atan2(z1 - z0, x1 - x0);
      for (let i = 0; i <= n; i++) posts.push(new Vector3(x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n));
      for (let i = 0; i < n; i++) rails.push({ p: new Vector3(x0 + ((x1 - x0) * (i + 0.5)) / n, 0, z0 + ((z1 - z0) * (i + 0.5)) / n), rot, len: len / n });
    };
    const ex = HX + 0.45, ez = HZ + 0.45;
    run(-ex, -ez, ex, -ez); run(-ex, ez, ex, ez); run(-ex, -ez, -ex, ez); run(ex, -ez, ex, ez);
    const bol = new InstancedMesh(new CylinderGeometry(0.1, 0.13, 1.0, 8), iron, posts.length), cap = new InstancedMesh(new SphereGeometry(0.13, 8, 6), gold, posts.length);
    const railM = new InstancedMesh(new BoxGeometry(1, 0.05, 0.05), iron, rails.length * 2), m = new Matrix4(), q = new Quaternion(), e = new Euler();
    posts.forEach((p, i) => { bol.setMatrixAt(i, m.compose(new Vector3(p.x, 0.5, p.z), q.identity(), new Vector3(1, 1, 1))); cap.setMatrixAt(i, m.compose(new Vector3(p.x, 1.03, p.z), q, new Vector3(1, 1, 1))); });
    rails.forEach((r, i) => { for (const [k, y] of [0.82, 0.5].entries()) railM.setMatrixAt(i * 2 + k, m.compose(new Vector3(r.p.x, y, r.p.z), q.setFromEuler(e.set(0, r.rot, 0)), new Vector3(r.len, 1, 1))); });
    for (const im of [bol, cap, railM]) { im.castShadow = true; im.frustumCulled = false; root.add(im); }
  }
  { // curbs round each flower bed
    const blocksC: { p: Vector3; rot: number }[] = [];
    for (const g of grassP) { const n = Math.round((2 * Math.PI * (g.r + 0.15)) / 0.7); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; blocksC.push({ p: new Vector3(g.x + Math.cos(a) * (g.r + 0.15), 0.1, g.z + Math.sin(a) * (g.r + 0.15)), rot: -a + Math.PI / 2 }); } }
    const im = new InstancedMesh(new BoxGeometry(0.72, 0.28, 0.3), stoneM, blocksC.length), m = new Matrix4(), q = new Quaternion(), e = new Euler();
    blocksC.forEach((b, i) => im.setMatrixAt(i, m.compose(b.p, q.setFromEuler(e.set(0, b.rot, 0)), new Vector3(1, 1, 1))));
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; root.add(im);
  }

  // ---------- kit pieces: street trees and the planters' shrubs ----------
  const props = await loadProps(`${import.meta.env.BASE_URL}world/props.glb`, 'plaza');
  const place: Placement[] = [];
  for (const sgn of [-1, 1]) for (let x = -HX + 5; x <= HX - 4; x += 12.5) place.push({ name: R.pick(['Tree_2', 'Tree_3', 'Tree_5']), x: x + R.range(-1, 1), z: sgn * (HZ + 3.2), rot: R() * 6.28, scale: sc('Tree_3', R.range(0.8, 1), ), tint: Math.floor(R() * 5) });
  for (const sgn of [-1, 1]) for (let z = -HZ + 6; z <= HZ - 5; z += 15) place.push({ name: R.pick(['Tree_2', 'Tree_3', 'Tree_5']), x: sgn * (HX + 3), z, rot: R() * 6.28, scale: sc('Tree_3', R.range(0.8, 1)), tint: Math.floor(R() * 5) });
  root.add(instanceProps(props, place, heightAt));

  // ---------- gameplay cover ----------
  const timber = new MeshStandardNodeMaterial({ roughness: 0.85 }); timber.colorNode = plank('#b98354', '#6e4228', 0.2);
  const cloth = new MeshStandardNodeMaterial({ roughness: 0.8, side: 2 });
  cloth.colorNode = mix(hex('#e9e2d6'), hex('#c8453d'), step(0.5, fract(atan(positionLocal.z, positionLocal.x).mul(8 / Math.PI))));
  const tableM = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.3 }); tableM.colorNode = hex('#f1ece2');
  const hedge = new MeshStandardNodeMaterial({ roughness: 0.9 }); hedge.colorNode = mix(hex('#2e6b3a'), hex('#69b45a'), mx_noise_float(vec3(positionWorld.mul(5))).mul(0.5).add(0.5));
  const water = new MeshStandardNodeMaterial({ roughness: 0.2 }); water.colorNode = hex('#cfeff7'); water.emissiveNode = vec3(0.4, 0.6, 0.7).mul(0.3);
  solids(w, (o, _x, _z, r) => {
    const g = new Group();
    if (o.prop === 'fountain') {
      const bowl = (rad: number, y: number, h: number) => { const m = new Mesh(new CylinderGeometry(rad, rad * 1.06, h, 24), stoneM); m.position.y = y; g.add(m); };
      bowl(1.0, 0.25, 0.5); bowl(0.28, 0.9, 1.0);
      const top = new Mesh(new CylinderGeometry(0.95, 0.35, 0.3, 24, 1, true), stoneM); top.position.y = 1.55; g.add(top);
      const jet = new Mesh(new ConeGeometry(0.12, 1.4, 10), water); jet.position.y = 2.3; g.add(jet);
      const orb = new Mesh(new SphereGeometry(0.18, 10, 8), gold); orb.position.y = 3.05; g.add(orb);
      return { obj: g };
    }
    if (o.prop === 'planter') {
      const box = new Mesh(new BoxGeometry(2.1, 0.7, 2.1), stoneM); box.position.y = 0.35; g.add(box);
      const lip = new Mesh(new BoxGeometry(2.25, 0.12, 2.25), stoneM); lip.position.y = 0.72; g.add(lip);
      const shrub = new Mesh(new SphereGeometry(0.95, 14, 10), hedge); shrub.scale.set(1, 0.85, 1); shrub.position.y = 1.2; g.add(shrub);
      for (let i = 0; i < 9; i++) { const f = new Mesh(new SphereGeometry(0.1, 6, 5), i % 2 ? gold : tableM); const a = i * 2.4; f.position.set(Math.cos(a) * 0.7, 1.15 + (i % 3) * 0.2, Math.sin(a) * 0.7); g.add(f); }
      g.scale.setScalar(r / 1.1);
      return { obj: g };
    }
    if (o.prop === 'lamp') { // collider only: the lamp itself is instanced with the street lamps
      const base = new Mesh(new CylinderGeometry(0.3, 0.36, 0.2, 10), iron); base.position.y = 0.1; g.add(base);
      return { obj: g };
    }
    if (o.prop === 'cafe') {
      const top = new Mesh(new CylinderGeometry(0.7, 0.7, 0.05, 20), tableM); top.position.y = 0.8; g.add(top);
      const leg = new Mesh(new CylinderGeometry(0.05, 0.1, 0.8, 8), iron); leg.position.y = 0.4; g.add(leg);
      const pole = new Mesh(new CylinderGeometry(0.03, 0.03, 2.3, 6), iron); pole.position.y = 1.15; g.add(pole);
      const umb = new Mesh(new ConeGeometry(1.45, 0.55, 16, 1, true), cloth); umb.position.y = 2.3; g.add(umb);
      for (const a of [0.5, 2.9]) { const chair = new Group(); const seat = new Mesh(new CylinderGeometry(0.22, 0.22, 0.05, 12), iron); seat.position.y = 0.45; const back = new Mesh(new BoxGeometry(0.4, 0.4, 0.04), iron); back.position.set(0, 0.7, -0.22); chair.add(seat, back); chair.position.set(Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0); chair.rotation.y = -a - Math.PI / 2; g.add(chair); }
      return { obj: g };
    }
    if (o.prop === 'crate') {
      const a = new Mesh(new BoxGeometry(1.15, 0.95, 1.15), timber); a.position.y = 0.475; a.rotation.y = R() * 0.5; g.add(a);
      const b = new Mesh(new BoxGeometry(0.75, 0.7, 0.75), timber); b.position.set(0.3, 1.3, 0.1); b.rotation.y = R() * 1.2; g.add(b);
      return { obj: g };
    }
    return null;
  });
  { // benches (chains of colliders)
    const parts: BufferGeometry[] = [];
    const seat = new BoxGeometry(1, 0.09, 0.55); seat.translate(0, 0.45, 0); parts.push(seat);
    const back = new BoxGeometry(1, 0.38, 0.07); back.rotateX(-0.2); back.translate(0, 0.78, -0.28); parts.push(back);
    for (const x of [-0.45, 0.45]) { const leg = new BoxGeometry(0.07, 0.45, 0.5); leg.translate(x, 0.225, 0); parts.push(leg); }
    const geo = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
    const benchM = new MeshStandardNodeMaterial({ roughness: 0.7 }); benchM.colorNode = plank('#6f8d7a', '#33463b', 0.12, positionWorld.x.add(positionWorld.z));
    chains(w, 'bench', geo, benchM, heightAt, 0);
  }
  // fountain jets and warm evening motes
  particles(w, { count: 40, area: [0.5, 0.5, 2.4], mode: 'rise', speed: 0.5, size: [0.05, 0.1], color: '#e8fbff', opacity: 0.7, additive: true, sway: 0.5, y0: 1.8 });
  tallGrass(w, { lo: '#2f6a3a', mid: '#6cc06a', hi: '#f4e07a', height: 0.8 });
  particles(w, { count: 90, area: [34, 24, 9], mode: 'drift', speed: 0.03, size: [0.06, 0.14], color: '#ffe3a8', opacity: 0.45, additive: true, sway: 1.8, y0: 0.6 });
  void rngSeed; void vec3;
  return done(w, sun);
}
