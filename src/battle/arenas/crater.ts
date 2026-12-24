import { Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { float, Fn, If, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionGeometry, positionWorld, sin, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { instanceProps, loadProps, type Placement } from '../../world/props';
import { loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm } from '../../world/noise';
import { courtCorner, done, fog, hex, lift, lights, ownCopy, particles, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView } from './kit';
import { REACT } from './react';

/* Ember Crater: the floor of a dormant volcano. A basalt platform (the sim's court) sits in a moat of slow lava under a
   smoky red sky; basalt columns and black boulders are the cover, magma rocks break, hot springs are the puddles and dry
   scrub hides. Cracks in the floor glow faintly; embers rise and ash falls. Same fighting-floor rules as the Grove:
   the platform is dark but evenly lit and the lava stays outside the wall. */
export async function buildCrater(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(Promise.all([loadProps(`${BASE}world/props.glb`, 'ember'), loadProps(`${BASE}world/props-extra.glb`, 'ember')]));
  // the glows run up each part's own height (positionGeometry: the same as positionLocal on a mesh, and still the part's own
  // when the cover is drawn instanced, kit.ts instanceCover)
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`, (m, _src, asset) => {
    if (asset === 'basalt_column') { m.color.setRGB(0.07, 0.062, 0.09); m.roughness = 0.5; m.emissiveNode = hex('#ff5a14').mul(smoothstep(1.0, 0.0, positionGeometry.y).mul(0.35)); }
    else if (asset === 'obsidian_spikes') { m.color.setRGB(0.03, 0.028, 0.04); m.roughness = 0.3; m.metalness = 0.15; m.emissiveNode = hex('#ff6a1c').mul(smoothstep(0.8, 0.0, positionGeometry.y).mul(0.6)); }
  }));
  const w = world(ar, 4408);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;
  const LAVA_Y = -0.42;

  const heightAt = w.heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX, HZ);
    let h = 0;
    if (out > 0) {
      const moat = smooth(0.5, 1.4, out) * smooth(9.0, 7.0, out);
      h = smooth(0, 0.8, out) * 0.12 - 1.1 * moat + smooth(8.2, 20, out) * (9 + 5 * fbm(x * 0.06, z * 0.06)) + smooth(16, 70, out) * 20;
    }
    for (const p of ponds) h -= 0.28 * smooth(p.r + 0.5, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h + lift(w, x, z);   // the sim's raised basalt rim and its ramps (tools/make-arena.mjs)
  };
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 1.2); return d + fbm(x * 0.8, z * 0.8) * 0.3; };

  // ---------- smoky red dusk ----------
  const haze = fog(w, '#7a3a2c', 45, 210);
  const sun = lights(w, { sky: '#8a6a88', ground: '#ff7a38', hemi: 1.9, sun: '#ffbb85', sunI: 2.6, dir: [-0.5, 0.78, 0.35] });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(1.0, 0.42, 0.18), smoothstep(-0.05, 0.05, elev).mul(smoothstep(0.35, 0.02, elev)));   // lava glow along the horizon
    c = mix(c, vec3(0.42, 0.18, 0.22), smoothstep(0.05, 0.45, elev));
    c = mix(c, vec3(0.13, 0.08, 0.13), smoothstep(0.35, 1, elev));
    const smoke = mx_fractal_noise_float(vec3(dir.x.div(elev.add(0.4)).mul(1.4).add(time.mul(0.012)), dir.z.div(elev.add(0.4)).mul(1.4), 4), 4, 2, 0.5).mul(0.5).add(0.5);
    c = mix(c, vec3(0.09, 0.06, 0.08), smoothstep(0.42, 0.75, smoke).mul(smoothstep(0.0, 0.25, elev)).mul(0.85));
    return c;
  });

  // ---------- terrain: basalt, glowing fissures, ash ----------
  terrain(w, {
    height: heightAt, range: 4,
    masks: [sdBank, null, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, c, fine, soak }) => {
      const bank = a.add(fine);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.14), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.7), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let rock = mix(hex('#4a3f46'), hex('#756670'), low.mul(0.6).add(mid.mul(0.4)));
      const plates = mx_worley_noise_float(vec2(xz.mul(0.55)));
      rock = rock.mul(mix(float(0.86), float(1.08), smoothstep(0.1, 0.55, plates)));
      const ash = smoothstep(0.55, 0.85, mx_noise_float(vec3(xz.mul(0.35), 9)).mul(0.5).add(0.5));
      // (the noise below runs only where its weight isn't exactly 0, the same picture: perf-audit P1's part that changes no pixel)
      return Fn(() => {
        const r0 = mix(rock, hex('#756a68'), ash.mul(0.35)).toVar();
        // outside the platform: black slag, banded by height, with glowing veins
        const outer = smoothstep(0.0, 1.0, c).toVar();
        If(outer.greaterThan(0), () => {
          const strata = sin(positionWorld.y.mul(2.2).add(mx_noise_float(vec3(xz.mul(0.3), 4)).mul(2))).mul(0.5).add(0.5);
          r0.assign(mix(r0, mix(hex('#1e1a20'), hex('#3d3138'), strata), outer.mul(0.9)));
        });
        // hot springs: pale mineral crust rim
        let r1 = mix(r0, hex('#d9c9a8'), smoothstep(0.45, 0.05, bank).mul(smoothstep(-0.5, 0.0, bank)).mul(0.8));
        r1 = mix(r1, r1.mul(vec3(0.55, 0.7, 0.72)), smoothstep(0.1, -0.7, bank));
        return mix(r1, r1.mul(vec3(0.7, 0.76, 0.86)), soak.mul(smoothstep(0.5, -0.5, c)));
      })();
    },
    emissive: ({ xz, c }) => Fn(() => {
      const cells = mx_worley_noise_float(vec2(xz.mul(0.38))).toVar(), cv = c.toVar();
      const faint = vec3(1.0, 0.3, 0.06).mul(smoothstep(0.06, 0.0, cells).mul(0.55)).toVar();                // hairline cracks on the floor itself
      const glow = vec3(faint).toVar();
      // a vein's weight is exactly 0 from cells 0.1 up: its two noises only below that
      If(cells.lessThan(0.1), () => {
        const vein = smoothstep(0.1, 0.0, cells.sub(0.0)).mul(smoothstep(-1.0, 2.5, cv.add(mx_noise_float(vec3(xz.mul(0.4), 3)).mul(2.5)))); // fissures strengthen towards the lava
        const throb = sin(time.mul(0.8).add(mx_noise_float(vec3(xz.mul(0.2), 1)).mul(6))).mul(0.25).add(0.75);
        glow.assign(vec3(1.0, 0.36, 0.08).mul(vein.mul(throb).mul(0.9)).add(faint));
      });
      return glow;
    })(),
    roughness: (soak) => mix(float(0.92), float(0.4), soak),
    // the rim step's face: dark columnar basalt
    cliff: ({ xz }) => mix(hex('#3b2f34'), hex('#8a7479'), smoothstep(0.25, 0.75, sin(xz.x.add(xz.y).mul(4.5).add(mx_noise_float(vec3(xz.mul(0.8), 6)).mul(3))).mul(0.5).add(0.5))).mul(mix(float(0.75), float(1.1), smoothstep(0.2, 1.2, positionWorld.y))),
  });

  // ---------- lava moat ----------
  {
    const geo = new PlaneGeometry(700, 700, 1, 1); geo.rotateX(-Math.PI / 2);
    const m = new MeshBasicNodeMaterial({ fog: true });
    const xz = positionWorld.xz;
    const flow = vec2(time.mul(0.06), time.mul(0.035));
    const cells = mx_worley_noise_float(vec3(xz.mul(0.32).add(flow), time.mul(0.05)));
    const warp = mx_noise_float(vec3(xz.mul(0.6).add(flow.mul(2)), time.mul(0.1)));
    const crust = smoothstep(0.1, 0.5, cells.add(warp.mul(0.12)));                              // dark plates drifting on bright melt
    const melt = mix(hex('#ffd24a'), hex('#ff5a12'), smoothstep(0.0, 0.7, cells.add(warp.mul(0.2))));
    m.colorNode = mix(melt.mul(1.6), mix(hex('#4a1a12'), hex('#1d0d0e'), warp.mul(0.5).add(0.5)), crust.mul(0.92));
    const lava = new Mesh(geo, m); lava.position.y = LAVA_Y; lava.name = 'lava';
    root.add(lava);
  }

  // ---------- hot springs ----------
  pools(w, (q, d) => {
    const cau = smoothstep(0.14, 0.0, mx_worley_noise_float(vec3(q.mul(1.1), time.mul(0.3))).sub(0.02));
    let c = mix(hex('#2aa3a3'), hex('#8be8d4'), smoothstep(0.2, 0.95, d));
    c = c.add(hex('#e8fff8').mul(cau.mul(0.22)));
    return mix(c, hex('#f4f1e2'), smoothstep(0.84, 0.99, d).mul(0.7));
  }, { rough: 0.2, y: -0.05 });
  for (const p of ponds) particles(w, { count: 16, area: [p.r * 0.6, p.r * 0.6, 4.5], mode: 'rise', speed: 0.12, size: [1.2, 2.6], color: '#ffffff', opacity: 0.16, sway: 0.5, y0: 0.2, origin: [p.x, p.z] });

  // ---------- props ----------
  const [propsA, propsB] = await propsP, props = new Map([...propsA, ...propsB]);
  const place: Placement[] = [], far: Placement[] = [];
  const P = (to: Placement[], name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => to.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) => !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);
  // the wall line: a ring of slag boulders on the platform's lip
  for (let x = -HX - 0.2; x <= HX + 0.2; x += 1.9) for (const z of [-HZ - 0.5, HZ + 0.5]) P(place, 'Rock_Medium_' + (1 + Math.floor(R() * 3)), x + R.range(-0.3, 0.3), z, R.range(0.55, 0.85));
  for (let z = -HZ + 1.5; z < HZ - 1; z += 1.9) for (const x of [-HX - 0.5, HX + 0.5]) P(place, 'Rock_Medium_' + (1 + Math.floor(R() * 3)), x, z + R.range(-0.3, 0.3), R.range(0.55, 0.85));
  // crater walls: big boulders and charred trunks on the slopes
  for (let i = 0; i < 160; i++) {
    const x = (R() - 0.5) * 190, z = (R() - 0.5) * 190, d = sdBox(x, z, HX, HZ);
    if (d < 6.5 || d > 75) continue;
    P(d > 14 ? far : place, 'Rock_Medium_' + (1 + Math.floor(R() * 3)), x, z, R.range(3, 9) * (0.7 + d / 70));
  }
  for (let i = 0; i < 60; i++) {
    const x = (R() - 0.5) * 170, z = (R() - 0.5) * 150, d = sdBox(x, z, HX, HZ);
    if (d < 8 || d > 55) continue;
    P(d > 14 ? far : place, 'Dead_Tree_' + (1 + Math.floor(R() * 5)), x, z, R.range(1.0, 1.7));
  }
  for (let i = 0; i < 260; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 6 || d > 20) continue;
    P(place, R.pick(['Plant_1', 'Fern_1', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Bush_1']), x, z, R.range(0.8, 1.3));
  }
  // on the platform: glowing pebbles and a few dry tufts
  for (let i = 0; i < 520; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.5) || inGrass(x, z)) continue;
    P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Round_4', 'Pebble_Square_1', 'Pebble_Square_3', 'Pebble_Square_5', 'Grass_Wispy_1', 'Pebble_Round_5']), x, z, R.range(0.7, 1.5));
  }
  for (const p of ponds) for (let k = 0; k < 20; k++) { const a = R() * 6.28, d = p.r + R.range(0.15, 0.9); P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_1']), p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, R.range(0.8, 1.5)); }
  root.add(instanceProps(props, place, heightAt));
  { const g = instanceProps(props, far, heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }

  // ---------- gameplay cover ----------
  const ap = await apP;
  solids(w, (o, _x, _z, r) => {
    if (o.prop === 'pillar') { // a cluster of basalt columns ringed with obsidian shards
      const g = new Group(), hs = [3.4, 2.4, 2.9, 1.9, 2.2];
      hs.forEach((h, i) => {
        const a = i === 0 ? 0 : (i / 4) * Math.PI * 2 + 0.4, rr = i === 0 ? 0 : r * 0.62, wd = (i === 0 ? r * 1.3 : r * 0.85) / 1.3;
        const col = ownCopy(ap.get('basalt_column')!, 1);
        col.scale.set(wd, h / 4.0, wd); col.position.set(Math.cos(a) * rr, -0.2, Math.sin(a) * rr); col.rotation.y = R() * 1.0;
        g.add(col);
      });
      const sp = ownCopy(ap.get('obsidian_spikes')!, (r * 1.8) / 1.7); sp.position.set(r * 0.5, 0, -r * 0.5); g.add(sp);
      return { obj: g };
    }
    const name = o.prop === 'basalt' ? R.pick(['Rock_Medium_1', 'Rock_Medium_2']) : R.pick(['Rock_Medium_2', 'Rock_Medium_3']);
    const prop = props.get(name)!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
    const obj = ownCopy(prop, (r * (o.prop === 'basalt' ? 2.6 : 2.3)) / foot);
    obj.rotation.y = R() * 6.28;
    return { obj, col: '#5a4a44' };
  });
  tallGrass(w, { lo: '#3a2012', mid: '#9a5a1e', hi: '#f0b24a' });
  particles(w, { count: 150, area: [38, 28, 16], mode: 'rise', speed: 0.05, size: [0.07, 0.15], color: '#ff8a2a', color2: '#ffd36a', opacity: 1, additive: true, sway: 2.2, y0: -0.5 }); // embers
  particles(w, { count: 70, area: [40, 30, 14], mode: 'fall', speed: 0.035, size: [0.05, 0.1], color: '#c9b9b0', opacity: 0.32, sway: 1.4, y0: 0 });                                  // ash
  // past the end lines is the lava moat: the trainers stand on the raised rim at their end's corners instead
  return done(w, sun, { trainerSpot: courtCorner, react: REACT.dust, hudSeat: 0.24 });
}
