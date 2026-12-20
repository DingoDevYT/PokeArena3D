import {
  AmbientLight, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, Euler, Fog, Group,
  HemisphereLight, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion,
  RGBAFormat, Scene, SphereGeometry, UnsignedByteType, Vector3, type Material,
} from 'three/webgpu';
import {
  atan, clamp, color, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionGeometry, positionLocal, positionWorld,
  smoothstep, texture, time, uniform, vec2, vec3, vec4, type Node,
} from 'three/tsl';
import { tex } from '../engine/tex';
import { PX, setArenaOrigin, wx, wz } from '../game/coords';
import { instanceProps, loadProps, propObject, type Placement, type Prop } from '../world/props';
import { setPushers, swayNode, withWind } from '../world/wind';
import { fbm, rng } from '../world/noise';
import { barkMaterials } from '../world/procedural';

/* The Sunlit Grove: a 60 x 44 m clearing in the woods, built from the same world kit as the user's farming game
   (Ultimate Pokemon: Quaternius Stylized Nature MegaKit, art-directed materials, shared wind, tall grass that parts
   round whoever walks through it, painted terrain). Gameplay pieces come from the sim's arena (src/data/arena.json,
   tools/make-arena.mjs): trunks, boulders and logs are unbreakable cover, rocks break, ponds soak, tall grass hides.
   The fence stands on the sim's wall line; the forest climbs into hills beyond it. */

const hex = (h: string) => color(new Color(h));
// Source props come at wildly different sizes: Ultimate Pokemon's BASE scale table brings each to a sensible size.
const BASE: Record<string, number> = {
  Tree_1: 0.8, Tree_2: 0.9, Tree_3: 0.85, Tree_4: 0.85, Tree_5: 0.95, Pine_1: 0.95, Pine_2: 0.8, Pine_3: 0.75, Pine_4: 0.95, Pine_5: 0.95,
  Rock_Medium_1: 0.42, Rock_Medium_2: 0.4, Rock_Medium_3: 0.38,
  Fern_1: 0.17, Plant_Big_1: 0.9, Plant_Big_2: 0.4, Plant_1: 0.8, Plant_2: 0.9, Bush_1: 0.75, Bush_with_Flowers_1: 0.7,
  Clover_1: 0.45, Clover_2: 0.45, Grass_1: 0.42, Grass_Wispy_1: 0.45, Grass_Wispy_2: 0.4, Tall_Grass_1: 0.38,
  Flower_Group_1: 0.38, Flower_Group_2: 0.32, Flower_Single_1: 0.32, Flower_Single_2: 0.3,
};
const sc = (name: string, s = 1) => s * (BASE[name] ?? 1);

export interface ArenaView {
  root: Group;
  sun: DirectionalLight;
  half: { x: number; z: number };
  soak: { value: number };
  update(dt: number, b: Battle, camPos: Vector3, focus: Vector3): void;
}

export async function buildArena(scene: Scene, ar: any): Promise<ArenaView> {
  setArenaOrigin(ar);
  const root = new Group(); root.name = 'arena';
  scene.add(root);
  const HX = (ar.w / 2 - ar.wall) / PX, HZ = (ar.h / 2 - ar.wall) / PX;
  const obs = ar.obstacles as any[];
  const ponds = obs.filter((o) => o.kind === 'puddle').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX }));
  const grassP = obs.filter((o) => o.kind === 'grass').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX, src: o }));
  const solid = obs.filter((o) => o.kind === 'rock').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX }));

  // ---------- ground shape: flat fighting floor, a dip under each pond, hills rising beyond the fence ----------
  const sdBox = (x: number, z: number, hx: number, hz: number) => { const qx = Math.abs(x) - hx, qz = Math.abs(z) - hz; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); };
  const heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX + 5, HZ + 5);
    let h = out > 0 ? smooth(0, 30, out) * (6 + 4 * fbm(x * 0.04, z * 0.04)) + smooth(0, 4, out) * 0.4 : 0;
    for (const p of ponds) h -= 0.34 * smooth(p.r + 0.5, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h;
  };
  // dirt: the central clearing, the two spawn lanes, worn patches round boulders; sand: pond banks
  const sdDirt = (x: number, z: number) => {
    let d = Math.hypot(x, z) - 8.6 + fbm(x * 0.35, z * 0.35) * 1.1;
    d = Math.min(d, Math.abs(z + Math.sin(x * 0.18) * 0.9) - 1.5 + fbm(x * 0.5, z * 0.5) * 0.5 + smooth(HX - 2, HX + 3, Math.abs(x)) * 3);
    for (const s of solid) if (s.r > 1) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r - 1.1 + fbm(x, z) * 0.4);
    return d;
  };
  const sdBank = (x: number, z: number) => Math.min(...ponds.map((p) => Math.hypot(x - p.x, z - p.z) - p.r - 1.4), 99) + fbm(x * 0.8, z * 0.8) * 0.35;

  // ---------- light + atmosphere (Ultimate Pokemon's late-morning grade, sky from LGPE) ----------
  const haze = new Color('#cfe4f2');
  scene.fog = new Fog(haze, 70, 190);
  scene.background = haze;
  const hemi = new HemisphereLight('#a3b9f5', '#dcb898', 1.6);
  const sun = new DirectionalLight('#fff0d8', 2.3);
  const SUN = new Vector3(-0.62, 0.92, 0.42).normalize();
  sun.position.copy(SUN).multiplyScalar(80); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  Object.assign(sun.shadow.camera, { left: -HX - 10, right: HX + 10, top: HZ + 14, bottom: -HZ - 14, near: 1, far: 180 });
  sun.shadow.camera.updateProjectionMatrix();
  root.add(hemi, new AmbientLight('#ffffff', 0.08), sun, sun.target);
  {
    const skyTex = tex('arena/tex/skydome01.png');
    const dir = positionLocal.normalize();
    const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5), elev = dir.y;
    const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).rgb;
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
    m.colorNode = vec4(mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev)), 1);
    const sky = new Mesh(new SphereGeometry(500, 48, 24), m);
    sky.renderOrder = -10; sky.frustumCulled = false;
    root.add(sky);
  }

  // ---------- terrain (Ultimate Pokemon's painted grass / dirt shading, distances baked into a mask) ----------
  const SIZE = 260, soak = uniform(0);
  {
    const RES = 512, RANGE = 3, data = new Uint8Array(RES * RES * 4);
    const enc = (d: number) => Math.round(Math.min(1, Math.max(0, (d + RANGE) / (RANGE * 2))) * 255);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = ((i + 0.5) / RES - 0.5) * SIZE, z = ((j + 0.5) / RES - 0.5) * SIZE, k = (j * RES + i) * 4;
      data[k] = enc(sdDirt(x, z)); data[k + 1] = enc(sdBank(x, z)); data[k + 2] = enc(sdBox(x, z, HX, HZ)); data[k + 3] = 255;
    }
    const mask = new DataTexture(data, RES, RES, RGBAFormat, UnsignedByteType);
    mask.magFilter = mask.minFilter = LinearFilter; mask.flipY = false; mask.needsUpdate = true;
    // grid dense in the court (~0.4 m, for the pond dips) and coarse out on the hills (~3 m): 80k triangles, not 200k
    const geo = new PlaneGeometry(2, 2, 200, 200); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, warp = (u: number) => (SIZE / 2) * (0.3 * u + 0.7 * u * u * u);
    for (let i = 0; i < pos.count; i++) { const x = warp(pos.getX(i)), z = warp(pos.getZ(i)); pos.setXYZ(i, x, heightAt(x, z), z); }
    geo.computeBoundingSphere();
    geo.computeVertexNormals();
    const mat = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    const xz = positionWorld.xz, m = texture(mask, xz.div(SIZE).add(0.5));
    const dec = (c: Node<'float'>) => c.mul(RANGE * 2).sub(RANGE);
    const fine = mx_noise_float(vec3(xz.mul(2.6), 0)).mul(0.16).add(mx_noise_float(vec3(xz.mul(8), 1)).mul(0.06));
    const edge = dec(m.r).add(fine), bank = dec(m.g).add(fine);
    const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5);
    const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
    let dirt = mix(hex('#c07c4a'), hex('#e3aa72'), low.mul(0.75).add(mid.mul(0.25)));
    dirt = dirt.mul(mix(float(0.9), float(1.04), smoothstep(0.3, 0.7, mx_noise_float(vec3(xz.mul(1.9), 3)).mul(0.5).add(0.5))));
    const grit = smoothstep(0.07, 0.0, mx_worley_noise_float(vec2(xz.mul(5.5))));
    dirt = mix(dirt, hex('#ecc79a'), grit.mul(0.45)).mul(mix(float(0.72), float(1), smoothstep(-0.9, -0.05, edge)));
    let sand = mix(hex('#d9bd8a'), hex('#efdcb0'), low.mul(0.7).add(mid.mul(0.3)));
    sand = mix(sand, hex('#8a7a58'), smoothstep(-0.6, -1.6, bank));
    let grass = mix(hex('#5a9a38'), hex('#8cc250'), low.mul(0.6).add(mid.mul(0.4)));
    grass = mix(grass, hex('#a3cf62'), smoothstep(0.62, 0.9, mid).mul(0.35));
    const dabs = mx_noise_float(vec3(xz.x.mul(3.2), xz.y.mul(7.5), 11)).mul(0.5).add(0.5);
    grass = grass.mul(mix(float(0.9), float(1.08), smoothstep(0.25, 0.75, dabs)));
    grass = mix(hex('#3a7330'), grass, smoothstep(0.0, 0.32, edge));
    // beyond the fence the turf goes deeper and darker under the trees
    const outside = smoothstep(1, 9, dec(m.b).add(fine.mul(4)));
    grass = mix(grass, mix(hex('#3f7a2e'), hex('#5c8f3a'), low), outside.mul(0.7));
    let col = mix(dirt, grass, smoothstep(-0.015, 0.015, edge));
    col = mix(col, sand, smoothstep(0.1, -0.1, bank));
    // Surf / Muddy Water soak the floor for a while: darker, slightly cooler
    col = mix(col, col.mul(vec3(0.62, 0.68, 0.8)), soak.mul(smoothstep(0.5, -0.5, dec(m.b))));
    mat.colorNode = col;
    mat.roughnessNode = mix(float(1), float(0.4), soak);
    const ground = new Mesh(geo, mat); ground.receiveShadow = true; ground.name = 'terrain';
    root.add(ground);
  }

  // ---------- ponds (Ultimate Pokemon's pond shading) ----------
  for (const p of ponds) {
    const geo = new CircleGeometry(p.r + 0.6, 64); geo.rotateX(-Math.PI / 2);
    const mat = new MeshStandardNodeMaterial({ roughness: 0.18, metalness: 0 });
    const q = positionWorld.xz.sub(vec2(p.x, p.z)), d = q.length().div(p.r + 0.2);
    const ripple = mx_noise_float(vec3(q.mul(1.6).add(vec2(time.mul(0.25), time.mul(0.18))), time.mul(0.2)));
    let c = mix(hex('#2a8796'), hex('#7fd3c9'), smoothstep(0.35, 0.95, d));
    c = mix(c, hex('#c9f1ea'), smoothstep(0.55, 0.9, ripple).mul(0.35));
    mat.colorNode = mix(c, hex('#f4fbf6'), smoothstep(0.86, 0.98, d.add(ripple.mul(0.04))).mul(0.6));
    const w = new Mesh(geo, mat); w.position.set(p.x, -0.08, p.z); w.receiveShadow = true; w.name = 'pond';
    root.add(w);
  }

  // ---------- the world kit ----------
  const props = await loadProps(`${import.meta.env.BASE_URL}world/props.glb`);
  const R = rng(2026);
  const place: Placement[] = [];
  const P = (name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => place.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) =>
    !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);

  // fence on the wall line
  {
    const f = props.get('Fence_1') ?? props.get('Fence_2');
    if (f) {
      const len = Math.max(f.box.max.x - f.box.min.x, f.box.max.z - f.box.min.z), alongX = f.box.max.x - f.box.min.x >= f.box.max.z - f.box.min.z;
      const fs = 1, step = len * fs, ex = HX + 0.45, ez = HZ + 0.45;
      for (let x = -ex + step / 2; x < ex; x += step) for (const z of [-ez, ez]) place.push({ name: f.name, x, z, rot: alongX ? 0 : Math.PI / 2, scale: fs });
      for (let z = -ez + step / 2; z < ez; z += step) for (const x of [-ex, ex]) place.push({ name: f.name, x, z, rot: alongX ? Math.PI / 2 : 0, scale: fs });
    }
  }
  // forest: rings of pines and broadleaf trees on the rising ground, kept clear of a band behind the fence for the camera
  // The far forest (beyond the shadow map's reach) goes in four quadrant batches that cast no shadows: each batch has its
  // own bounds, so the ones behind the camera are culled whole. That is most of the scene's triangles.
  const TREES = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5', 'Tree_1', 'Tree_2', 'Tree_3', 'Tree_5'];
  const far: Placement[][] = [[], [], [], []];
  for (let i = 0; i < 520; i++) {
    const x = (R() - 0.5) * 230, z = (R() - 0.5) * 230, d = sdBox(x, z, HX, HZ);
    if (d < 7 || d > 95 || R() < smooth(40, 95, d) * 0.6) continue;
    const name = R() < 0.62 ? R.pick(TREES.slice(0, 5)) : R.pick(TREES.slice(5));
    P(name, x, z, R.range(0.9, 1.35), undefined, Math.floor(R() * 5));
    if (d > 12) far[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push(place.pop()!);
  }
  // under the trees and in the band behind the fence: bushes, big plants, ferns, rocks
  for (let i = 0; i < 420; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 1.2 || d > 22) continue;
    P(R.pick(['Bush_1', 'Bush_1', 'Bush_with_Flowers_1', 'Plant_Big_1', 'Plant_Big_2', 'Fern_1', 'Fern_1', 'Plant_1', 'Flower_Group_1', 'Rock_Medium_2']), x, z, R.range(0.8, 1.3), undefined, Math.floor(R() * 5));
  }
  // inside the court: low cover-free detail (clover, wispy grass, flowers, pebbles), ferns and mushrooms at the trunks and logs
  for (let i = 0; i < 900; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.5) || inGrass(x, z) || sdDirt(x, z) < 0.2) continue;
    P(R.pick(['Clover_1', 'Clover_2', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Grass_1', 'Grass_1', 'Flower_Single_1', 'Flower_Single_2', 'Flower_Group_2', 'Pebble_Round_2', 'Pebble_Round_4']), x, z, R.range(0.7, 1.15));
  }
  for (const s of solid) for (let k = 0; k < (s.r > 0.6 ? 5 : 2); k++) {
    const a = R() * 6.28, d = s.r + R.range(0.3, 1.1), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (Math.abs(x) < HX && Math.abs(z) < HZ && clearOf(x, z, 0.15)) P(R.pick(['Fern_1', 'Mushroom_1', 'Clover_1', 'Flower_Group_1']), x, z, R.range(0.55, 0.85));
  }
  // flat path stones ringing the clearing
  for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2, r = 9.1 + R.range(-0.3, 0.3), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clearOf(x, z, 0.3)) P(R.pick(['Rock_Path_Round_Small_1', 'Rock_Path_Round_Small_2', 'Rock_Path_Round_Small_3']), x, z, R.range(0.9, 1.2)); }
  root.add(instanceProps(props, place, heightAt));
  for (const q of far) {
    const g = instanceProps(props, q, heightAt);
    g.traverse((o) => { o.castShadow = false; }); // far off in the haze, outside the shadow map anyway
    root.add(g);
  }

  // ---------- gameplay obstacles ----------
  const fades: { x: number; z: number; r: number; top: number; mats: Material[]; k: number }[] = [];
  const rocks: { src: any; o: Object3D; mats: MeshStandardNodeMaterial[]; base: Vector3; dead?: number }[] = [];
  for (const o of obs) {
    if (o.kind !== 'rock' || o.prop === 'log') continue;
    const x = wx(o.x), z = wz(o.y), r = o.r / PX;
    let obj: Object3D;
    if (/^(Tree|Pine)_/.test(o.prop)) {
      const prop = props.get(o.prop)!, s = sc(o.prop, 1.15);
      obj = ownCopy(prop, s);
      const mats: Material[] = []; obj.traverse((c) => { const m = (c as Mesh).material as Material | undefined; if (m && m.alphaTest > 0) mats.push(m); });
      fades.push({ x, z, r: Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z) * s * 0.5, top: prop.box.max.y * s, mats, k: 1 });
    } else {
      const name = o.prop === 'boulder' ? R.pick(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']) : R.pick(['Rock_Medium_1', 'Rock_Medium_3']);
      const prop = props.get(name)!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
      obj = ownCopy(prop, (r * (o.prop === 'boulder' ? 2.5 : 2.3)) / foot);
      const mats: MeshStandardNodeMaterial[] = []; obj.traverse((c) => { const m = (c as Mesh).material as MeshStandardNodeMaterial | undefined; if (m) mats.push(m); });
      rocks.push({ src: o, o: obj, mats, base: new Vector3(x, 0, z) });
    }
    obj.position.set(x, 0, z); obj.rotation.y = R() * 6.28;
    root.add(obj);
  }
  // fallen logs: one per chain of colliders
  {
    const byLog = new Map<string, any[]>();
    for (const o of obs) if (o.prop === 'log') (byLog.get(o.log) ?? byLog.set(o.log, []).get(o.log)!).push(o);
    const bark = props.get('Tree_1')?.parts.find((p) => p.material.userData.bark)?.material.userData.bark as { map?: never; normalMap?: never } | undefined;
    const logs = [...byLog.values()].map((c) => ({ x: c.reduce((s, o) => s + wx(o.x), 0) / c.length, z: c.reduce((s, o) => s + wz(o.y), 0) / c.length, rot: -c[0].ang, len: c[0].len + 0.4, y: 0 }));
    // thicker than the farm's firewood: it is cover
    const geo = new CylinderGeometry(0.42, 0.46, 1, 16, 1); geo.rotateZ(Math.PI / 2);
    const im = new InstancedMesh(geo, barkMaterials(bark?.map, bark?.normalMap), logs.length), m4 = new Matrix4(), q4 = new Quaternion(), e4 = new Euler();
    logs.forEach((l, i) => im.setMatrixAt(i, m4.compose(new Vector3(l.x, 0.4, l.z), q4.setFromEuler(e4.set(0, l.rot, 0.03)), new Vector3(l.len, 1, 1))));
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
    root.add(im);
  }
  // tall grass (Ultimate Pokemon's clumps: darker, swaying, parted by whoever walks through)
  const grass = tallGrass(grassP, heightAt);
  root.add(grass);

  let t = 0;
  return {
    root, sun, half: { x: HX, z: HZ }, soak,
    update(dt, b, camPos, focus) {
      t += dt;
      soak.value += ((b.soakT > 0 ? Math.min(1, b.soakT / 1.5) : 0) - soak.value) * Math.min(1, dt * 3);
      setPushers(b.sides.filter((s) => !activeMon(s).fainted).map((s) => ({ x: wx(s.ent.x), z: wz(s.ent.y), radius: 1.3 })));
      // rocks: flash on hits, sink and shrink when broken
      for (const r of rocks) {
        const live = b.rocks.find((q) => q.x === r.src.x && q.y === r.src.y);
        const f = live && live.flash > 0 ? 0.9 : 0;
        for (const m of r.mats) m.emissive.setScalar(f);
        if (!live && r.dead === undefined) r.dead = 0;
        if (r.dead !== undefined && r.o.visible) { r.dead += dt; const k = Math.min(1, r.dead / 0.35); r.o.scale.multiplyScalar(1 - dt * 4); r.o.position.y = -k * 0.5; if (k >= 1) r.o.visible = false; }
        else if (live && live.hp < 3 && live.hp > 0) r.o.position.y = -(3 - live.hp) * 0.06;
      }
      // in-court trees dissolve while the camera is inside or behind their canopy
      for (const f of fades) {
        // the canopy as a ball round its crown; fade only when the camera is inside it or it hides the fighter
        const cy = f.top * 0.62, cr = f.r * 0.85;
        const inside = Math.hypot(camPos.x - f.x, camPos.y - cy, camPos.z - f.z) < cr;
        const between = segDist3(f.x, cy, f.z, camPos, focus.x, focus.y + 1.2, focus.z) < cr * 0.8;
        const want = inside || between ? 0.12 : 1;
        f.k += (want - f.k) * Math.min(1, dt * 6);
        for (const m of f.mats) m.opacity = f.k;
      }
      void t;
    },
  };
}

/** A prop copy with its own materials (fades and hit flashes stay per object). */
function ownCopy(prop: Prop, s: number) {
  const o = propObject(prop);
  const phase = Math.random() * 40;
  o.traverse((c) => {
    const m = c as Mesh; if (!m.isMesh) return;
    m.material = (m.material as Material).clone(); m.castShadow = m.receiveShadow = true;
    // swaying foliage reads a per-root 'wind' (x, base y, z, height); instanced props get it per instance, a lone copy per vertex
    if (m.material.userData.wind) {
      const g = m.geometry.clone(), n = g.attributes.position.count, w = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) w.set([phase, 0, phase * 0.7, prop.box.max.y], i * 4);
      g.setAttribute('wind', new BufferAttribute(w, 4)); m.geometry = g;
    }
  });
  o.scale.setScalar(s);
  return o;
}

/** Tall-grass clumps: 9 tapered blades each, normals up so a patch shades as one soft mass (Ultimate Pokemon grass.ts). */
function tallGrass(patches: { x: number; z: number; r: number }[], heightAt: (x: number, z: number) => number) {
  const R = rng(17), spots: [number, number, number][] = [];
  const sdPatch = (p: { x: number; z: number; r: number }, x: number, z: number) => Math.hypot(x - p.x, z - p.z) - p.r - fbm(x * 0.7 + p.x, z * 0.7) * 0.6;
  for (const p of patches) for (let x = p.x - p.r - 1; x < p.x + p.r + 1; x += 0.32) for (let z = p.z - p.r - 1; z < p.z + p.r + 1; z += 0.32) {
    const jx = x + R.range(-0.14, 0.14), jz = z + R.range(-0.14, 0.14), d = sdPatch(p, jx, jz);
    if (d < 0) spots.push([jx, jz, d < -0.5 ? 1 : 0.65 + 0.7 * (0.5 + d)]);
  }
  const pos: number[] = [], nrm: number[] = [];
  for (let b = 0; b < 9; b++) {
    const a = R() * Math.PI * 2, h = R.range(0.55, 0.85), w = R.range(0.05, 0.08), lean = R.range(0.12, 0.3);
    const ox = Math.cos(a) * R.range(0, 0.12), oz = Math.sin(a) * R.range(0, 0.12), dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const at = (t: number, side: number) => [ox + dx * lean * t * t + px * w * (1 - t) * side, h * t, oz + dz * lean * t * t + pz * w * (1 - t) * side];
    const v = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
    for (const i of [0, 1, 2, 1, 3, 2, 2, 3, 4]) { pos.push(...v[i]); nrm.push(0, 1, 0); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  const mat = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide });
  const h = positionGeometry.y.div(0.85);
  mat.colorNode = mix(hex('#24592a'), mix(hex('#4f9a35'), hex('#a5d45c'), smoothstep(0.55, 1, h)), smoothstep(0, 0.6, h));
  mat.positionNode = swayNode(1.6, true);
  const K = 1.9; // fighters are taller than farm Pokemon: so is the grass that hides them
  const sizes = spots.map(([, , k]) => k * R.range(0.85, 1.15) * K), ys = spots.map(([x, z]) => heightAt(x, z) - 0.02);
  const mesh = new InstancedMesh(withWind(g, spots.map(([x, z], i) => [x, ys[i], z, 0.85 * sizes[i]])), mat, spots.length);
  const m = new Matrix4(), q = new Quaternion(), e = new Euler();
  spots.forEach(([x, z], i) => mesh.setMatrixAt(i, m.compose(new Vector3(x, ys[i], z), q.setFromEuler(e.set(0, R() * 6.28, 0)), new Vector3(sizes[i], sizes[i], sizes[i]))));
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.computeBoundingSphere(); mesh.name = 'tall-grass'; // 2.8k clumps: too many for the shadow pass
  return mesh;
}

function smooth(a: number, b: number, v: number) { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }
/** Distance from point (px, py, pz) to the segment camera -> (bx, by, bz). */
function segDist3(px: number, py: number, pz: number, a: Vector3, bx: number, by: number, bz: number) {
  const dx = bx - a.x, dy = by - a.y, dz = bz - a.z, l2 = dx * dx + dy * dy + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy + (pz - a.z) * dz) / l2));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t), pz - (a.z + dz * t));
}
