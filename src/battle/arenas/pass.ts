import { Group } from 'three/webgpu';
import { atan, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionLocal, positionWorld, sin, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { instanceProps, loadProps, type Placement } from '../../world/props';
import { loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm } from '../../world/noise';
import { done, fog, hex, lights, ownCopy, particles, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView } from './kit';
import { REACT } from './react';

/* Frostpeak Pass: a snowbound mountain pass at dusk. The court is packed snow between steep valley walls; frosted pines
   (the grove's pine, graded cold and white), snow-capped boulders and ice crystals are the cover, meltwater pools are the
   puddles, frosted tussock hides. Aurora over the ridge, snow drifting down. The pass opens east and west onto far peaks. */
export async function buildPass(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(Promise.all([loadProps(`${BASE}world/props.glb`, 'snow'), loadProps(`${BASE}world/props-extra.glb`, 'snow')]));
  // ice: the pack's blue crystals regraded to pale glacial ice
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`, (m, _src, asset) => {
    if (!asset.startsWith('crystal')) return;
    m.colorNode = mix(hex('#8fd8f0'), hex('#f2fdff'), smoothstep(0.0, 2.0, positionLocal.y).add(mx_noise_float(vec3(positionWorld.mul(3))).mul(0.12)));
    m.roughness = 0.1; m.metalness = 0.05; m.emissiveNode = hex('#2a7fb0').mul(0.22);
  }));
  const w = world(ar, 9120);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;

  const heightAt = w.heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX + 1, HZ + 1);
    let h = 0;
    if (out > 0) {
      const valley = smooth(HZ + 3, HZ + 36, Math.abs(z));                         // steep walls north and south: it is a pass
      h = smooth(0, 3, out) * 0.35 + smooth(2, 30, out) * (4 + 4 * fbm(x * 0.05, z * 0.05)) + valley * (22 + 12 * fbm(x * 0.03 + 4, z * 0.03)) + smooth(40, 110, out) * 18 * (0.6 + fbm(x * 0.02, z * 0.02));
    }
    for (const p of ponds) h -= 0.3 * smooth(p.r + 0.5, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h;
  };
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 1.3); return d + fbm(x * 0.8, z * 0.8) * 0.3; };
  const sdLane = (x: number, z: number) => Math.abs(z + Math.sin(x * 0.2) * 1.1) - 1.8 + fbm(x * 0.5, z * 0.5) * 0.5;      // trampled snow between the spawns

  // ---------- dusk, aurora ----------
  const haze = fog(w, '#aebde0', 50, 250);
  const sun = lights(w, { sky: '#8fb0f2', ground: '#e8eefc', hemi: 1.95, sun: '#ffd3c2', sunI: 2.3, dir: [0.55, 0.42, -0.5] });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(0.98, 0.66, 0.72), smoothstep(0.0, 0.07, elev).mul(smoothstep(0.3, 0.03, elev)));     // pink band at the rim
    c = mix(c, vec3(0.42, 0.45, 0.82), smoothstep(0.04, 0.4, elev));
    c = mix(c, vec3(0.08, 0.13, 0.36), smoothstep(0.3, 0.95, elev));
    const az = atan(dir.x, dir.z);
    const bands = mx_noise_float(vec3(az.mul(1.7).add(time.mul(0.04)), elev.mul(3.2), time.mul(0.07))).mul(0.5).add(0.5);
    const curtain = smoothstep(0.52, 0.88, bands).mul(smoothstep(0.12, 0.34, elev)).mul(smoothstep(0.9, 0.42, elev));
    const aur = mix(vec3(0.2, 1.0, 0.55), vec3(0.45, 0.55, 1.0), smoothstep(0.3, 0.7, elev));
    c = c.add(aur.mul(curtain).mul(0.75));
    const stars = smoothstep(0.93, 1.0, mx_noise_float(vec3(dir.mul(90)))).mul(smoothstep(0.35, 0.8, elev)).mul(0.7);
    return c.add(vec3(stars));
  });

  // ---------- terrain: packed snow, drifts, bare rock high on the walls ----------
  terrain(w, {
    height: heightAt, range: 4,
    masks: [sdBank, sdLane, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, b, c, fine, soak }) => {
      const bank = a.add(fine);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.12), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let snow = mix(hex('#e1ebf8'), hex('#fbfdff'), low.mul(0.6).add(mid.mul(0.4)));
      snow = mix(snow, hex('#b4c9e6'), smoothstep(0.55, 0.15, mid).mul(0.5));                                                 // blue shadow in the hollows
      const drift = sin(xz.x.mul(0.7).add(mx_noise_float(vec3(xz.mul(0.4), 3)).mul(4))).mul(0.5).add(0.5);
      snow = snow.mul(mix(float(0.95), float(1.03), drift));
      snow = mix(snow, hex('#c3d0e2'), smoothstep(0.35, -0.5, b.add(fine)).mul(0.55));                                           // trampled lane
      // pools: dark wet rock then ice edge
      snow = mix(snow, hex('#778599'), smoothstep(0.5, 0.05, bank).mul(smoothstep(-0.5, 0.0, bank)).mul(0.55));
      snow = mix(snow, snow.mul(vec3(0.62, 0.78, 0.9)), smoothstep(0.1, -0.7, bank));
      // high on the walls the snow gives way to blue-grey rock
      const strata = sin(positionWorld.y.mul(1.6).add(mx_noise_float(vec3(xz.mul(0.25), 4)).mul(2.5))).mul(0.5).add(0.5);
      const rock = mix(hex('#4b5568'), hex('#7d889c'), strata);
      const steep = smoothstep(0.0, 6.0, positionWorld.y.add(mx_noise_float(vec3(xz.mul(0.18), 7)).mul(5)).sub(4));
      snow = mix(snow, rock, steep.mul(smoothstep(0, 2, c)).mul(0.85));
      snow = mix(snow, hex('#f6f9ff'), smoothstep(26, 36, positionWorld.y.add(mx_noise_float(vec3(xz.mul(0.1), 2)).mul(6))).mul(0.9));  // snowcaps
      return mix(snow, snow.mul(vec3(0.72, 0.8, 0.92)), soak.mul(smoothstep(0.5, -0.5, c)));
    },
    emissive: ({ xz }) => {
      const sparkle = smoothstep(0.93, 1.0, mx_noise_float(vec3(xz.mul(14), time.mul(0.15))).mul(0.5).add(0.5));
      return vec3(0.5, 0.65, 1.0).mul(sparkle.mul(0.35));
    },
    roughness: (soak) => mix(float(0.85), float(0.35), soak),
  });

  // ---------- meltwater pools with floating ice ----------
  pools(w, (q, d) => {
    const plates = smoothstep(0.1, 0.16, mx_worley_noise_float(vec3(q.mul(0.9).add(vec2(time.mul(0.03), 0)), 1)));
    let c = mix(hex('#1f93c4'), hex('#7fe0f0'), smoothstep(0.25, 0.95, d));
    c = mix(c, hex('#e9fbff'), plates.oneMinus().mul(0.5).mul(smoothstep(0.35, 0.8, d)));
    return mix(c, hex('#ffffff'), smoothstep(0.86, 0.99, d).mul(0.75));
  }, { rough: 0.1, y: -0.05 });

  // ---------- props: frosted pines, bare trunks, capped boulders, far peaks ----------
  const [propsA, propsB] = await propsP, props = new Map([...propsA, ...propsB]);
  const place: Placement[] = [], far: Placement[] = [];
  const P = (to: Placement[], name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => to.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) => !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);
  { // snow-crusted rail on the wall line
    const f = props.get('Fence_1');
    if (f) {
      const len = Math.max(f.box.max.x - f.box.min.x, f.box.max.z - f.box.min.z), alongX = f.box.max.x - f.box.min.x >= f.box.max.z - f.box.min.z, ex = HX + 0.45, ez = HZ + 0.45;
      for (let x = -ex + len / 2; x < ex; x += len) for (const z of [-ez, ez]) place.push({ name: f.name, x, z, rot: alongX ? 0 : Math.PI / 2, scale: 1 });
      for (let z = -ez + len / 2; z < ez; z += len) for (const x of [-ex, ex]) place.push({ name: f.name, x, z, rot: alongX ? Math.PI / 2 : 0, scale: 1 });
    }
  }
  const PINES = ['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5'];
  for (let i = 0; i < 520; i++) {
    const x = (R() - 0.5) * 230, z = (R() - 0.5) * 230, d = sdBox(x, z, HX, HZ);
    if (d < 6 || d > 90 || R() < smooth(35, 90, d) * 0.7 || heightAt(x, z) > 20) continue;
    if (R() < 0.12) P(d > 12 ? far : place, 'Dead_Tree_' + (1 + Math.floor(R() * 5)), x, z, R.range(0.9, 1.4));
    else P(d > 12 ? far : place, R.pick(PINES), x, z, R.range(0.95, 1.5), undefined, Math.floor(R() * 5));
  }
  for (let i = 0; i < 160; i++) {
    const x = (R() - 0.5) * 220, z = (R() - 0.5) * 220, d = sdBox(x, z, HX, HZ);
    if (d < 5 || d > 110) continue;
    P(d > 14 ? far : place, 'Rock_Medium_' + (1 + Math.floor(R() * 3)), x, z, R.range(3, 12) * (0.6 + d / 70));
  }
  for (let i = 0; i < 300; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 1.2 || d > 20) continue;
    P(place, R.pick(['Bush_1', 'Plant_1', 'Fern_1', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Rock_Medium_2']), x, z, R.range(0.8, 1.3));
  }
  for (let i = 0; i < 420; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.5) || inGrass(x, z)) continue;
    P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_2', 'Pebble_Square_5', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Pebble_Round_4']), x, z, R.range(0.7, 1.4));
  }
  for (const p of ponds) for (let k = 0; k < 22; k++) { const a = R() * 6.28, d = p.r + R.range(0.15, 0.9); P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_1']), p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, R.range(0.8, 1.5)); }
  root.add(instanceProps(props, place, heightAt));
  { const g = instanceProps(props, far, heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }

  // ---------- gameplay cover ----------
  const ap = await apP;
  const crystal = (name: string, h: number) => { const c = ownCopy(ap.get(name)!, h / 2.0); return c; };
  solids(w, (o, _x, _z, r) => {
    if (/^Pine_/.test(o.prop)) {
      const prop = props.get(o.prop)!, s = sc(o.prop, 1.15), obj = ownCopy(prop, s);
      obj.rotation.y = R() * 6.28;
      return { obj, fade: { r: Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z) * s * 0.5, top: prop.box.max.y * s } };
    }
    if (!(o.hp >= 1e8)) { // breakable: a cluster of ice crystals
      const g = new Group();
      [['crystal_c', 0, 0, 1.5], ['crystal_a', 0.5, 0.2, 1.1], ['crystal_b', -0.45, 0.25, 0.9]].forEach(([n, x, z, h], i) => {
        const m = crystal(n as string, h as number); m.position.set(x as number, 0, z as number); m.rotation.y = i * 2.1 + R();
        g.add(m);
      });
      g.scale.setScalar(r / 0.8);
      return { obj: g, col: '#bfe6ff' };
    }
    const prop = props.get('Rock_Medium_' + (1 + Math.floor(R() * 3)))!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
    const obj = ownCopy(prop, (r * 2.6) / foot);
    obj.rotation.y = R() * 6.28;
    // ice crystals thrust through each big boulder
    for (const [n, dx, dz, hh] of [['crystal_a', 0.35, 0.1, 3.0], ['crystal_b', -0.3, -0.25, 2.2]] as const) { const sp = crystal(n, hh * r); sp.position.set(dx * r, r * 1.0, dz * r); sp.rotation.set(0, R() * 6, -0.15); obj.add(sp); }
    return { obj, col: '#a7b2c4' };
  });
  tallGrass(w, { lo: '#7d8c84', mid: '#c9d6d0', hi: '#f6faf8' });
  particles(w, { count: 320, area: [38, 28, 16], mode: 'fall', speed: 0.085, size: [0.05, 0.1], color: '#ffffff', opacity: 0.9, sway: 1.4, y0: 0 });
  particles(w, { count: 40, area: [40, 30, 3], mode: 'drift', speed: 0.06, size: [2.5, 5], color: '#dfe9ff', opacity: 0.1, sway: 3, y0: 0.4 });   // low ground haze
  return done(w, sun, { react: REACT.snow, hudSeat: 0.42 });
}
