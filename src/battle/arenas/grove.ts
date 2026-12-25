import { AdditiveBlending, DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu';
import { atan, clamp, float, positionLocal, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, smoothstep, texture, time, vec2, vec3 } from 'three/tsl';
import { tex } from '../../engine/tex';
import { instanceProps, loadProps, type Placement } from '../../world/props';
import { loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm } from '../../world/noise';
import { chainModels, done, fog, hex, lights, ownCopy, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView } from './kit';
import { REACT } from './react';

/* The Sunlit Grove: a 60 x 44 m clearing in the woods, built from the same world kit as the user's farming game
   (Ultimate Pokemon: Quaternius Stylized Nature MegaKit, art-directed materials, shared wind, tall grass that parts
   round whoever walks through it, painted terrain). Gameplay pieces come from the sim's arena (src/data/arenas.json,
   tools/make-arena.mjs): trunks, boulders and logs are unbreakable cover, rocks break, ponds soak, tall grass hides.
   The fence stands on the sim's wall line; the forest climbs into hills beyond it. */
export async function buildGrove(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  // the log's bark a little warmer and lighter: a tint on the pack's own brown (it has no texture: setRGB here made the logs a
  // glowing white, over 1 in red, that bloomed)
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`, (m, _src, asset) => { if (asset === 'log') m.color.setRGB(m.color.r * 1.25, m.color.g * 1.1, m.color.b * 0.95); }));
  // the den's beam: light, not stone. Lit and opaque it read as a pink pillar standing behind the foe's spawn in every Grove
  // fight; a glow added over the scene, brightest at its foot and gone by its top, the way the Wild Area's dens shine
  const campP = quiet(loadAssets(`${BASE}world/camp.glb`, (_m, _src, asset) => {
    if (asset !== 'den') return;
    const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: true });
    beam.colorNode = vec3(1.0, 0.2, 0.3).mul(float(1).sub(smoothstep(0.1, 3.2, positionLocal.y)).mul(0.75).add(0.05));
    beam.name = 'den-beam';
    return beam;
  }));
  const w = world(ar, 2026);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;

  // ---------- ground shape: flat fighting floor, a dip under each pond, hills rising beyond the fence ----------
  const heightAt = w.heightAt = (x: number, z: number) => {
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
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 1.4); return d + fbm(x * 0.8, z * 0.8) * 0.35; };

  // ---------- light + atmosphere (Ultimate Pokemon's late-morning grade, sky from LGPE) ----------
  const haze = fog(w, '#cfe4f2', 70, 190);
  const sun = lights(w, { sky: '#a3b9f5', ground: '#dcb898', hemi: 1.6, sun: '#fff0d8', sunI: 2.3, dir: [-0.62, 0.92, 0.42] });
  {
    const skyTex = tex('arena/tex/skydome01.png');
    skyDome(w, (dir, elev) => {
      const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
      const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).rgb;
      return mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev));
    });
  }

  // ---------- terrain (Ultimate Pokemon's painted grass / dirt shading, distances baked into a mask) ----------
  terrain(w, {
    height: heightAt,
    masks: [sdDirt, sdBank, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, b, c, fine, soak }) => {
      const edge = a.add(fine), bank = b.add(fine);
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
      const outside = smoothstep(1, 9, c.add(fine.mul(4)));
      grass = mix(grass, mix(hex('#3f7a2e'), hex('#5c8f3a'), low), outside.mul(0.7));
      let col = mix(dirt, grass, smoothstep(-0.015, 0.015, edge));
      col = mix(col, sand, smoothstep(0.1, -0.1, bank));
      // Surf / Muddy Water soak the floor for a while: darker, slightly cooler
      return mix(col, col.mul(vec3(0.62, 0.68, 0.8)), soak.mul(smoothstep(0.5, -0.5, c)));
    },
  });

  // ---------- ponds (Ultimate Pokemon's pond shading) ----------
  pools(w, (q, d) => {
    const ripple = mx_noise_float(vec3(q.mul(1.6).add(vec2(time.mul(0.25), time.mul(0.18))), time.mul(0.2)));
    let c = mix(hex('#2a8796'), hex('#7fd3c9'), smoothstep(0.35, 0.95, d));
    c = mix(c, hex('#c9f1ea'), smoothstep(0.55, 0.9, ripple).mul(0.35));
    return mix(c, hex('#f4fbf6'), smoothstep(0.86, 0.98, d.add(ripple.mul(0.04))).mul(0.6));
  });

  // ---------- the world kit ----------
  const props = await propsP;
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
  solids(w, (o, _x, _z, r) => {
    let obj;
    if (/^(Tree|Pine)_/.test(o.prop)) {
      const prop = props.get(o.prop)!, s = sc(o.prop, 1.15);
      obj = ownCopy(prop, s);
      obj.rotation.y = R() * 6.28;
      return { obj, fade: { r: Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z) * s * 0.5, top: prop.box.max.y * s } };
    }
    const name = o.prop === 'boulder' ? R.pick(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']) : R.pick(['Rock_Medium_1', 'Rock_Medium_3']);
    const prop = props.get(name)!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
    obj = ownCopy(prop, (r * (o.prop === 'boulder' ? 2.5 : 2.3)) / foot);
    obj.rotation.y = R() * 6.28;
    return { obj, col: '#8f8a80' };
  });
  // fallen logs: one per chain of colliders, stretched to its length: it is cover
  const ap = await apP;
  chainModels(w, 'log', ap.get('log')!, 3.0, () => 0, { thick: 1.25 });
  // a Wild Area den just beyond the east wall: its beam glows red
  {
    const camp = await campP;
    const dx = HX + 7, dz = -10;
    const den = instanceProps(camp, [{ name: 'den', x: dx, z: dz, rot: 0.6, scale: 1.4 }], heightAt);
    den.traverse((o) => { o.castShadow = false; });   // a beam of light casts none
    root.add(den);
  }
  tallGrass(w);
  return done(w, sun, { react: REACT.leaves, hudSeat: 0.4 });   // the bright sky behind the match panel and clock (E1 sweep)
}
