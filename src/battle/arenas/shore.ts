import { Mesh, MeshStandardNodeMaterial, PlaneGeometry, SphereGeometry, type Node } from 'three/webgpu';
import { float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionWorld, sin, smoothstep, time, vec2, vec3 } from 'three/tsl';
import { instanceProps, loadProps, type Placement } from '../../world/props';
import { loadAssets } from '../../world/assets';
import { quiet } from '../../engine/timeout';
import { fbm } from '../../world/noise';
import { chainModels, done, fog, hex, lift, lights, ownCopy, particles, pools, sc, sdBox, skyDome, smooth, solids, tallGrass, terrain, world, type ArenaView } from './kit';

/* Tidepool Shore: golden-hour beach. The sea washes in along the north edge (animated swash, foam and wet sand all follow one
   shoreline curve), tide pools are the sim's puddles, sea stacks and bleached driftwood are the cover, dune grass hides.
   Headlands of warm rock close the east, west and south; the fence is bleached boardwalk rail on the sim's wall line. */
const SHORE = (x: number, hz: number) => -hz - 3.6 + 1.2 * Math.sin(x * 0.21) + 0.7 * Math.sin(x * 0.53 + 1.3); // shoreline z at x (metres)

export async function buildShore(ar: any): Promise<ArenaView> {
  // every download starts now, before the terrain bake (perf-audit P5), and is awaited where it is used
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(Promise.all([loadProps(`${BASE}world/props.glb`, 'shore'), loadProps(`${BASE}world/props-extra.glb`, 'shore')]));
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`, (m, _src, asset) => {
    if (asset === 'stack_a' || asset === 'stack_b' || asset === 'stack_c') { m.color.setRGB(1.25, 1.05, 0.85); m.roughness = 0.95; }
  }));
  const campP = quiet(loadAssets(`${BASE}world/camp.glb`, (m, src) => { if (/sauce/.test(src.name)) m.emissiveNode = hex('#ff8a2a').mul(0.4); }));
  const w = world(ar, 7311);
  const { HX, HZ, ponds, grassP, solid, root, R } = w;

  const heightAt = w.heightAt = (x: number, z: number) => {
    const out = sdBox(x, z, HX + 4, HZ + 4);
    const land = 1 - smooth(-HZ - 4, -HZ - 22, z);                        // headlands taper into the sea
    let h = out > 0 ? (smooth(0, 26, out) * (5 + 5 * fbm(x * 0.05, z * 0.05)) + smooth(0, 4, out) * 0.5) * land : 0;
    h -= smooth(SHORE(x, HZ) + 1.5, SHORE(x, HZ) - 16, z) * 2.9;            // the beach shelves into the water
    for (const p of ponds) h -= 0.3 * smooth(p.r + 0.5, p.r - 0.9, Math.hypot(x - p.x, z - p.z) + fbm(x * 0.6, z * 0.6) * 0.25);
    return h + lift(w, x, z);   // the sim's dunes and sandstone shelves (tools/make-arena.mjs)
  };
  const sdBank = (x: number, z: number) => { let d = 99; for (const p of ponds) d = Math.min(d, Math.hypot(x - p.x, z - p.z) - p.r - 1.2); return d + fbm(x * 0.8, z * 0.8) * 0.35; };
  const sdDune = (x: number, z: number) => HZ - 2 - z + fbm(x * 0.2, z * 0.2) * 2.4;   // beach grass creeps in along the south edge

  // ---------- light + sky: low warm sun over the water ----------
  const haze = fog(w, '#f1deba', 90, 430);
  const sun = lights(w, { sky: '#bcd8f2', ground: '#ecc995', hemi: 1.55, sun: '#ffd9a2', sunI: 2.6, dir: [-0.72, 0.58, -0.38] });
  skyDome(w, (dir, elev) => {
    const horizon = vec3(haze.r, haze.g, haze.b);
    let c = mix(horizon, vec3(0.99, 0.82, 0.62), smoothstep(0.0, 0.12, elev));
    c = mix(c, vec3(0.62, 0.8, 0.95), smoothstep(0.08, 0.5, elev));
    c = mix(c, vec3(0.3, 0.58, 0.9), smoothstep(0.4, 1, elev));
    const cl = mx_fractal_noise_float(vec3(dir.x.div(elev.add(0.35)).mul(1.6).add(time.mul(0.01)), dir.z.div(elev.add(0.35)).mul(2.6), 3), 4, 2, 0.5).mul(0.5).add(0.5);
    c = mix(c, vec3(1.0, 0.93, 0.84), smoothstep(0.52, 0.78, cl).mul(smoothstep(0.02, 0.3, elev)).mul(smoothstep(0.9, 0.35, elev)).mul(0.8));
    const sunDir = vec3(-0.72, 0.58, -0.38).normalize();
    const glow = dir.dot(sunDir).max(0);
    return mix(c.add(vec3(1, 0.7, 0.35).mul(glow.pow(8).mul(0.45))), vec3(1, 0.96, 0.85), smoothstep(0.9985, 0.9995, glow));
  });
  // distant headlands and islands in the haze
  for (const [x, z, s, h] of [[-120, -240, 70, 18], [60, -290, 110, 26], [210, -200, 60, 14], [-260, -120, 80, 22]] as const) {
    const m = new MeshStandardNodeMaterial({ roughness: 1 }); m.colorNode = mix(hex('#6d8a8a'), hex('#8fb0a8'), smoothstep(0, 24, positionWorld.y.sub(-2)));
    const isle = new Mesh(new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m); isle.scale.set(s, h, s * 0.7); isle.position.set(x, -1.5, z);
    root.add(isle);
  }

  // ---------- terrain: sand shaded by the swash line, rock-and-grass headlands beyond ----------
  const zShoreNode = (x: Node<'float'>) => x.mul(0.21).sin().mul(1.2).add(x.mul(0.53).add(1.3).sin().mul(0.7)).sub(HZ + 3.6);
  terrain(w, {
    height: heightAt, range: 4,
    masks: [sdBank, sdDune, (x, z) => sdBox(x, z, HX, HZ)],
    shade: ({ xz, a, b, c, fine, soak }) => {
      const bank = a.add(fine);
      const low = mx_fractal_noise_float(vec3(xz.mul(0.15), 2), 3, 2, 0.5).mul(0.5).add(0.5);
      const mid = mx_fractal_noise_float(vec3(xz.mul(0.7), 5), 2, 2, 0.5).mul(0.5).add(0.5);
      let sand = mix(hex('#e7cf9c'), hex('#f6e6bb'), low.mul(0.7).add(mid.mul(0.3)));
      const ripples = sin(xz.y.mul(5.5).add(mx_noise_float(vec3(xz.mul(0.8), 1)).mul(3))).mul(0.5).add(0.5);       // wind ripples in the sand
      sand = sand.mul(mix(float(0.94), float(1.04), smoothstep(0.35, 0.65, ripples).mul(smoothstep(-6, 4, b))));
      const grit = smoothstep(0.08, 0.0, mx_worley_noise_float(vec2(xz.mul(6))));
      // the sim's sandstone shelves (1.5 m) are rock on top, not beach sand: one block with its banded faces (cliff), where a
      // sand top read from the title's high view as two thin walls with the beach seen through them
      sand = mix(sand, mix(hex('#c9a878'), hex('#dcc095'), low.mul(0.6).add(mid.mul(0.4))), smoothstep(1.05, 1.4, positionWorld.y).mul(smoothstep(0.5, -0.5, c)).mul(0.85));
      sand = mix(sand, hex('#cdb482'), grit.mul(0.35));
      // wet sand follows the swash; below it the sea floor
      const swash = zShoreNode(xz.x).add(sin(time.mul(0.6)).mul(0.9));
      const wetD = xz.y.sub(swash);
      sand = mix(sand, sand.mul(vec3(0.66, 0.62, 0.56)), smoothstep(4.2, 0.4, wetD).mul(0.85));
      sand = mix(sand, mix(hex('#a3b58c'), hex('#6fb3a5'), smoothstep(0, -2.2, positionWorld.y.add(0.3))), smoothstep(0.3, -0.7, wetD));
      // tide pools: dark wet rock rim, then pale shell sand
      sand = mix(sand, hex('#8d7c62'), smoothstep(0.55, 0.1, bank).mul(smoothstep(-0.5, 0.0, bank)).mul(0.45));
      sand = mix(sand, sand.mul(vec3(0.6, 0.7, 0.72)), smoothstep(0.1, -0.8, bank));
      // dune grass along the south edge, then warm rock / scrub on the headlands
      const grassy = smoothstep(0.2, -1.5, b.add(mid.mul(1.2)));
      let turf = mix(hex('#a2a24a'), hex('#c9c46a'), low);
      turf = mix(turf, hex('#7e9a42'), mx_noise_float(vec3(xz.mul(0.9), 8)).mul(0.5).add(0.5).mul(0.5));
      sand = mix(sand, turf, grassy.mul(0.85));
      const outside = smoothstep(0.5, 8, c.add(fine.mul(4)));
      const rockc = mix(hex('#b79d78'), hex('#8c7658'), low);
      sand = mix(sand, mix(rockc, hex('#8f9a52'), smoothstep(0.35, 0.7, mid).mul(0.55)), outside.mul(0.9).mul(smoothstep(-4, 0, xz.y.sub(swash.sub(0.0)))));
      return mix(sand, sand.mul(vec3(0.7, 0.76, 0.86)), soak.mul(smoothstep(0.5, -0.5, c)));
    },
    roughness: (soak) => mix(float(0.95), float(0.4), soak),
    // the shelves' cliff faces: banded sandstone
    cliff: ({ xz }) => mix(hex('#a88a62'), hex('#7a634a'), sin(positionWorld.y.mul(9).add(mx_noise_float(vec3(xz.mul(0.5), 3)).mul(2))).mul(0.5).add(0.5)),
  });

  // ---------- the sea: depth colour, glints, swash foam ----------
  {
    const geo = new PlaneGeometry(900, 900, 1, 1); geo.rotateX(-Math.PI / 2);
    const m = new MeshStandardNodeMaterial({ roughness: 0.22, metalness: 0, transparent: true, depthWrite: false });
    const xz = positionWorld.xz;
    const swash = zShoreNode(xz.x).add(sin(time.mul(0.6)).mul(0.9));
    const dist = swash.sub(xz.y);                                                                                    // metres of water out from the swash line
    const depth = smoothstep(0, 40, dist);
    const ripple = mx_noise_float(vec3(xz.mul(0.35).add(vec2(time.mul(0.12), time.mul(0.05))), time.mul(0.15))).mul(0.5).add(0.5);
    const glint = smoothstep(0.7, 0.95, mx_noise_float(vec3(xz.mul(1.6).add(vec2(time.mul(0.4), time.mul(-0.2))), time.mul(0.5))).mul(0.5).add(0.5));
    let c = mix(hex('#6fe0cf'), hex('#1f93b0'), smoothstep(0, 0.45, depth));
    c = mix(c, hex('#0f5f8e'), smoothstep(0.4, 1, depth));
    c = c.mul(mix(float(0.92), float(1.08), ripple)).add(hex('#fff4d6').mul(glint.mul(0.28)));
    const lace = mx_noise_float(vec3(xz.mul(1.4), time.mul(0.3))).mul(0.5).add(0.5);
    const foam = smoothstep(0.9, 0.0, dist.add(lace.mul(0.5))).mul(0.95)                                            // the leading edge
      .add(smoothstep(0.3, 0.0, dist.sub(sin(time.mul(0.6).add(1.2)).mul(1.5).add(3.2)).abs().add(lace.mul(0.3))).mul(0.45));  // a second wave behind it
    m.colorNode = mix(c, hex('#fffaf0'), foam.clamp(0, 1));
    m.opacityNode = smoothstep(-0.2, 1.1, dist).mul(0.9).add(foam.mul(0.1)).clamp(0, 0.97);
    const sea = new Mesh(geo, m); sea.position.y = -0.34; sea.name = 'sea'; sea.renderOrder = 1;
    root.add(sea);
  }

  // ---------- tide pools: clear water over caustics ----------
  pools(w, (q, d) => {
    const cau = smoothstep(0.12, 0.0, mx_worley_noise_float(vec3(q.mul(1.3), time.mul(0.35))).sub(0.02));
    let c = mix(hex('#1f9aa6'), hex('#6fe0d0'), smoothstep(0.1, 0.95, d));
    c = c.add(hex('#d8fff6').mul(cau.mul(0.32)));
    return mix(c, hex('#f6fffa'), smoothstep(0.88, 0.99, d).mul(0.55));
  }, { rough: 0.12, y: -0.06 });

  // ---------- props: warm headland rock, twisted trees, driftwood, dune grass ----------
  const [propsA, propsB] = await propsP, props = new Map([...propsA, ...propsB]);
  const place: Placement[] = [], far: Placement[] = [];
  const P = (to: Placement[], name: string, x: number, z: number, s = 1, rot = R() * Math.PI * 2, tint?: number) => to.push({ name, x, z, rot, scale: sc(name, s), tint });
  const clearOf = (x: number, z: number, pad: number) => !solid.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad) && !ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad + 0.6);
  const inGrass = (x: number, z: number) => grassP.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 0.3);
  const onLand = (x: number, z: number) => z > SHORE(x, HZ) + 2.5;
  { // boardwalk rail on the wall line
    const f = props.get('Fence_1');
    if (f) {
      const len = Math.max(f.box.max.x - f.box.min.x, f.box.max.z - f.box.min.z), alongX = f.box.max.x - f.box.min.x >= f.box.max.z - f.box.min.z, ex = HX + 0.45, ez = HZ + 0.45;
      for (let x = -ex + len / 2; x < ex; x += len) for (const z of [-ez, ez]) place.push({ name: f.name, x, z, rot: alongX ? 0 : Math.PI / 2, scale: 1 });
      for (let z = -ez + len / 2; z < ez; z += len) for (const x of [-ex, ex]) place.push({ name: f.name, x, z, rot: alongX ? Math.PI / 2 : 0, scale: 1 });
    }
  }
  // headland boulders and outcrops
  for (let i = 0; i < 150; i++) {
    const x = (R() - 0.5) * 200, z = (R() - 0.5) * 200, d = sdBox(x, z, HX, HZ);
    if (d < 4 || d > 70 || !onLand(x, z)) continue;
    P(d > 14 ? far : place, 'Rock_Medium_' + (1 + Math.floor(R() * 3)), x, z, R.range(3, 9) * (0.6 + d / 60));
  }
  // twisted coastal trees + bleached dead ones on the dunes and headlands
  for (let i = 0; i < 90; i++) {
    const x = (R() - 0.5) * 190, z = (R() - 0.5) * 170, d = sdBox(x, z, HX, HZ);
    if (d < 6 || d > 60 || !onLand(x, z) || R() < smooth(30, 60, d) * 0.5) continue;
    P(d > 14 ? far : place, R() < 0.55 ? 'Twisted_Tree_' + (1 + Math.floor(R() * 3)) : 'Dead_Tree_' + (1 + Math.floor(R() * 5)), x, z, R.range(1.0, 1.7), undefined, Math.floor(R() * 5));
  }
  // dune scrub and flowers behind the fence
  for (let i = 0; i < 380; i++) {
    const x = (R() - 0.5) * 120, z = (R() - 0.5) * 100, d = sdBox(x, z, HX, HZ);
    if (d < 1.2 || d > 20 || !onLand(x, z)) continue;
    P(place, R.pick(['Bush_1', 'Plant_Big_1', 'Plant_1', 'Fern_1', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Flower_Group_1', 'Bush_with_Flowers_1', 'Plant_Big_2']), x, z, R.range(0.8, 1.3), undefined, Math.floor(R() * 5));
  }
  // in the court: pebbles, wispy tufts, the odd flower
  for (let i = 0; i < 700; i++) {
    const x = (R() - 0.5) * HX * 2, z = (R() - 0.5) * HZ * 2;
    if (!clearOf(x, z, 0.5) || inGrass(x, z) || z < SHORE(x, HZ) + 4) continue;
    P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Round_3', 'Pebble_Round_4', 'Pebble_Square_2', 'Pebble_Square_4', 'Grass_Wispy_1', 'Grass_Wispy_2', 'Flower_Single_1', 'Pebble_Round_5']), x, z, R.range(0.7, 1.4));
  }
  // pebbles ring every tide pool
  for (const p of ponds) for (let k = 0; k < 26; k++) { const a = R() * 6.28, d = p.r + R.range(0.15, 0.9); P(place, R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_1', 'Pebble_Round_5']), p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, R.range(0.8, 1.6)); }
  root.add(instanceProps(props, place, heightAt));
  { const g = instanceProps(props, far, heightAt); g.traverse((o) => { o.castShadow = false; }); root.add(g); }

  // ---------- palms, beach dressing, a campsite on the west headland ----------
  const ap = await apP, camp = await campP;
  {
    const palms: Placement[] = [];
    for (let i = 0; i < 70; i++) {
      const x = (R() - 0.5) * 150, z = (R() - 0.5) * 110, d = sdBox(x, z, HX, HZ);
      if (d < 3 || d > 48 || !onLand(x, z) || z < HZ - 6 && Math.abs(x) < HX + 2.5) continue;
      palms.push({ name: 'palm', x, z, rot: R() * 6.28, scale: R.range(0.9, 1.6) });
    }
    root.add(instanceProps(ap, palms, heightAt));
    const dress: Placement[] = [
      { name: 'beach_umbrella', x: HX + 4.5, z: -6, rot: 0.4, scale: 1.2 }, { name: 'lounger', x: HX + 5.4, z: -4.2, rot: -1.9, scale: 1.1 },
      { name: 'beach_umbrella', x: -HX - 4.8, z: -12, rot: 1.0, scale: 1.2 }, { name: 'lounger', x: -HX - 3.9, z: -10.6, rot: 1.2, scale: 1.1 },
    ];
    root.add(instanceProps(ap, dress, heightAt));
    const cx = -HX - 6.5, cz = 9;
    root.add(instanceProps(camp, [
      { name: 'tent', x: cx - 3.2, z: cz - 1.5, rot: 0.9, scale: 1.7 }, { name: 'campfire', x: cx + 1.2, z: cz + 1.0, rot: 0.3, scale: 1 }, { name: 'pot', x: cx + 1.2, z: cz + 1.0, rot: 0.3, scale: 1 },
    ], heightAt));
  }

  // ---------- gameplay cover ----------
  solids(w, (o, _x, _z, r) => {
    if (o.prop === 'stack') { // sea stacks: tall sandstone towers
      const name = R.pick(['stack_a', 'stack_b']), prop = ap.get(name)!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
      const obj = ownCopy(prop, (r * 2.5) / foot); obj.scale.y *= 1.5; obj.rotation.y = R() * 6.28;
      return { obj };
    }
    const prop = props.get(R.pick(['Rock_Medium_2', 'Rock_Medium_3']))!, foot = Math.max(prop.box.max.x - prop.box.min.x, prop.box.max.z - prop.box.min.z);
    const obj = ownCopy(prop, (r * 2.3) / foot);
    obj.rotation.y = R() * 6.28;
    return { obj, col: '#c8a878' };
  });
  chainModels(w, 'driftwood', ap.get('driftwood')!, 2.6, heightAt, { thick: 1.3 });
  tallGrass(w, { lo: '#7d7a2e', mid: '#b4b455', hi: '#efe19a' });
  particles(w, { count: 70, area: [34, 24, 5], mode: 'drift', speed: 0.05, size: [0.05, 0.09], color: '#fff3c9', opacity: 0.55, additive: true, sway: 1.6, y0: 0.4 }); // sunlit sea-spray motes
  return done(w, sun, { hudSeat: 0.46 });
}
