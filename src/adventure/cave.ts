import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial,
  PlaneGeometry, SphereGeometry, type BufferGeometry, type Material,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  attribute, cameraPosition, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionGeometry, positionWorld, sin, smoothstep, step, time, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { done, fog, hex, lights, particles, sc, world, type ArenaView, type World } from '../battle/arenas/kit';
import { noise2, type Rng } from '../world/noise';
import { instanceProps, loadProps, type Placement } from '../world/props';
import { loadAssets } from '../world/assets';
import { quiet } from '../engine/timeout';
import * as M from './map';

/* D01 the Ringbarrow, in 3D (03 §4.3; 04 S07-S09): the cave's own zone, built with the arena kit like the overworld (its own light
   values, fog and background on the shared rig: 03 §5's cave look, sky #3a3f55, ground #1c1a22, a pale sun almost overhead, a
   near haze of #14121a), shown in place of the overworld while the walker is inside (index.ts swaps the two views).
   - The ground is one heightfield over the whole cave (map.ts heightCave): the floor, the lip where it meets the rock, the walls
     rising 9 m over it, the pool's basin. One draw; the shading tells the dry barrow (d01a) from the wet limestone (d01b) by
     the floor's height, the walls from the floor by a baked weight, and lays torch glow and moss into it.
   - There is no roof to draw: above the walls is the dark. A shadow-only roof (layer 1, which only the sun's shadow camera
     draws, as the kit's courtCaster) keeps the sun off everything but the floor under the cracks, so daylight falls in shafts.
   - d01a is the barrow: the passage and the lintel gallery are dry-stone masonry, the gallery's eight carved lintels over sealed
     niches, the ninth's empty frame over the ramp where the floor fell in; d01b has the pool, limestone pillars, crystals, the
     fallen ninth lintel in the Lintel Hall and the stair up to the grotto mouth.
   Nothing new is downloaded: props.glb (rocks, ferns, mushrooms), arena-props.glb (crystals, the sea stacks as pillars). */

export interface CaveWorld {
  view: ArenaView;
  w: World;
  /** per-frame animation (torch flicker runs in the shaders; this is for the kit's hooks) */
  tick(dt: number): void;
  /** the pickups' bodies, by id (index.ts hides one once taken) */
  pickups: Record<string, Group>;
  /** the Offering Niche's moving parts (index.ts runs the puzzle): the two blocks, each plate's glow (0..1), the niche's slab and its find */
  niche: { blocks: Mesh[]; plates: { value: number }[]; slab: Mesh; ball: Group };
}

/** where the Delvers' torches burn, and the Stakers' dropped lantern in the Lintel Hall */
export const TORCHES: [number, number][] = [[42.6, -2.5], [6.6, 5.7], [-0.6, -4.8], [-18.6, 50.6]];
/** pickups (15 §8's slice finds): a Potion in the side chamber, two Poke Balls in the crystal nook */
export const PICKUPS = [
  { id: 'pk.d01a.potion', x: 19.6, z: -20.4, item: 'potion' as const, n: 1 },
  { id: 'pk.d01b.balls', x: 17.6, z: 66.2, item: 'pokeball' as const, n: 2 },
];

/** How the build shares the main thread (bug hunt S3: it ran 1.4 s in one go): `budget` ms of work, then it waits for the next
 *  frame. A build fetched ahead while the walker nears a way in runs a few ms a frame beside the walk; one behind the black
 *  runs in long slices (index.ts raises the budget when the door is taken with the build still under way). */
export interface Pace { budget: number }
function pacer(pace: Pace) {
  let t = performance.now();
  return async () => {
    if (performance.now() - t < pace.budget) return;
    await new Promise<void>((res) => {
      // behind the black only the event loop is let through; beside the walk, the next frame (or 0.1 s, in a hidden tab)
      if (pace.budget >= 40) { setTimeout(res, 0); return; }
      let done = false;
      const go = () => { if (!done) { done = true; setTimeout(res, 0); } };
      requestAnimationFrame(go); setTimeout(go, 100);
    });
    t = performance.now();
  };
}

export async function buildCave(onProgress?: (f: number) => void, pace: Pace = { budget: 50 }): Promise<CaveWorld> {
  const slice = pacer(pace);
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  const apP = quiet(loadAssets(`${BASE}world/arena-props.glb`, (m, _src, asset) => {
    if (asset.startsWith('crystal')) { m.color.set(asset === 'crystal_b' ? '#7fd0b0' : '#5fb8c8'); m.roughness = 0.25; m.emissiveNode = hex(asset === 'crystal_b' ? '#3fe0b0' : '#46c8ff').mul(smoothstep(-0.2, 1.4, positionGeometry.y).mul(0.9).add(0.25)); }
    else if (asset.startsWith('stack')) { m.color.set('#a7a49c'); m.roughness = 0.9; }
  }));
  const ar = { id: 'adv-cave', name: 'Ringbarrow', w: 300 * 40, h: 300 * 40, wall: 0, obstacles: [] as unknown[] };
  const w = world(ar, 5150);
  w.heightAt = M.heightCave;
  const { root, R } = w;
  // ---------- 03 §5's cave light ----------
  // (03 §5's values, hemi 0.9, sun 0.6, ambient 0.15, read near black once the roof shadows the sun everywhere but the shafts: the
  // sky light carries the cave instead, and the sun is strong where it does fall)
  fog(w, '#1a1822', 18, 110);
  const sun = lights(w, { sky: '#9ca6c8', ground: '#6e5c48', hemi: 3.1, sun: '#dde6ff', sunI: 2.8, dir: [0.2, 1, 0.1], ambient: 0.55, mapSize: 2048 });
  // the shadow box follows the walker as outside, but wider: the roof keeps the sun off the whole cave, not only round the walker
  w.light!.cam = { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 220 };
  onProgress?.(0.1);

  // ---------- the ground: floor and walls in one heightfield ----------
  const X0 = -42, X1 = 72, Z0 = -32, Z1 = 74, STEP = 0.5;
  {
    const nx = Math.round((X1 - X0) / STEP), nz = Math.round((Z1 - Z0) / STEP);
    const geo = new PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz); geo.rotateX(-Math.PI / 2); geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const pos = geo.attributes.position, n = pos.count;
    const aw = new Float32Array(n), ab = new Float32Array(n), al = new Float32Array(n), at = new Float32Array(n), ar2 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i), d = M.sdCave(x, z), h = M.heightCave(x, z), fy = floorY(x, z);
      // under the grotto stair the ground sits below the step slabs (the slabs are what is stood on)
      pos.setY(i, h - (onStair(x, z) ? 0.9 : 0));
      aw[i] = M.smooth(-0.15, 1.3, d);
      ab[i] = M.smooth(-0.5, -4.5, fy);
      let lit = 0; for (const [sx, sz, r] of M.CAVE.shafts) lit = Math.max(lit, M.smooth(r + 4, r * 0.5, Math.hypot(x - sx, z - sz)));
      al[i] = lit;
      let tc = 0; for (const [tx, tz] of TORCHES) tc = Math.max(tc, M.smooth(7.5, 0.6, Math.hypot(x - tx, z - tz)));
      at[i] = tc * (1 - M.smooth(1.5, 4, h - fy));
      ar2[i] = h - fy;
      if (i % 512 === 511) await slice();
    }
    geo.setAttribute('aw', new BufferAttribute(aw, 1)); geo.setAttribute('ab', new BufferAttribute(ab, 1)); geo.setAttribute('al', new BufferAttribute(al, 1));
    geo.setAttribute('at', new BufferAttribute(at, 1)); geo.setAttribute('ar', new BufferAttribute(ar2, 1));
    await slice();
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mat = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
    const W = attribute<'float'>('aw', 'float'), Bk = attribute<'float'>('ab', 'float'), Lit = attribute<'float'>('al', 'float'), Tc = attribute<'float'>('at', 'float'), Rel = attribute<'float'>('ar', 'float');
    const xz = positionWorld.xz, y = positionWorld.y;
    const low = mx_fractal_noise_float(vec3(xz.mul(0.16), 1), 3, 2, 0.5).mul(0.5).add(0.5);
    const mid = mx_noise_float(vec3(xz.mul(1.25), 2)).mul(0.5).add(0.5);
    const peb = smoothstep(0.1, 0.0, mx_worley_noise_float(vec2(xz.mul(3.6))));
    // the floors: dry barrow earth above, wet limestone below; moss where daylight falls
    const dryF = mix(hex('#8a7a66'), hex('#b8a68a'), low.mul(0.7).add(mid.mul(0.3))).mul(mix(float(1), float(1.14), peb));
    const wetF = mix(hex('#56625f'), hex('#8c9893'), low.mul(0.7).add(mid.mul(0.3))).mul(mix(float(1), float(1.16), peb));
    let floorC = mix(dryF, wetF, Bk);
    floorC = mix(floorC, hex('#62803c'), Lit.mul(smoothstep(0.3, 0.72, mid)).mul(0.6));
    // the walls: limestone strata, dark crevices, drip streaks on the wet floor's walls; darker toward their tops
    const strata = sin(y.mul(3.2).add(mx_noise_float(vec3(xz.mul(0.22), y.mul(0.18))).mul(2.6))).mul(0.5).add(0.5);
    const crev = smoothstep(0.07, 0.0, mx_worley_noise_float(vec3(xz.mul(0.45), y.mul(0.8))));
    const wallA = mix(hex('#76685a'), hex('#b29f86'), strata.mul(0.55).add(low.mul(0.45)));
    const wallB = mix(hex('#566166'), hex('#98a3a4'), strata.mul(0.55).add(low.mul(0.45)));
    const drip = smoothstep(0.5, 0.85, mx_noise_float(vec3(xz.mul(2.4), y.mul(0.22))));
    const wallC = mix(wallA, wallB, Bk).mul(mix(float(1), float(0.42), crev)).mul(mix(float(1), float(0.72), drip.mul(Bk.mul(0.6).add(0.2))));
    mat.colorNode = mix(floorC, wallC, W).mul(mix(float(1), float(0.4), smoothstep(4, 11, Rel)));
    // torchlight on the ground round each torch, flickering (no light of its own: a light would rebuild every shader in view)
    const flick = sin(time.mul(11)).mul(0.08).add(sin(time.mul(17.3).add(1.3)).mul(0.06)).add(0.86);
    mat.emissiveNode = hex('#ff8a3a').mul(Tc.mul(Tc).mul(0.42).mul(flick));
    mat.roughnessNode = mix(float(0.95), float(0.42), Bk.mul(W.oneMinus()).mul(0.85));
    const ground = new Mesh(geo, mat); ground.receiveShadow = true; ground.castShadow = false; ground.name = 'terrain';
    root.add(ground);
  }
  onProgress?.(0.35);

  // ---------- the ceiling: rock over everything, open at the cracks the shafts fall through (it draws; the shadow roof below casts) ----------
  {
    const S2 = 0.8, nx = Math.round((X1 - X0) / S2), nz = Math.round((Z1 - Z0) / S2);
    const geo = new PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz); geo.rotateX(-Math.PI / 2); geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { pos.setY(i, M.ceilCave(pos.getX(i), pos.getZ(i))); if (i % 1024 === 1023) await slice(); }
    await slice();
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: BackSide });
    const n1 = mx_fractal_noise_float(vec3(positionWorld.mul(0.35)), 3, 2, 0.5).mul(0.5).add(0.5), cr = smoothstep(0.06, 0.0, mx_worley_noise_float(vec3(positionWorld.mul(0.6))));
    m.colorNode = mix(hex('#3e3a36'), hex('#6e665c'), n1).mul(mix(float(1), float(0.5), cr));
    let open: ReturnType<typeof smoothstep> = float(1) as never;
    for (const [sx, sz, r] of M.CAVE.shafts) open = open.mul(smoothstep(r * 0.7, r * 0.85, positionWorld.xz.sub(vec2(sx, sz)).length()));
    m.maskNode = open.greaterThan(0.5);
    const ceil = new Mesh(geo, m); ceil.receiveShadow = false; ceil.castShadow = false; ceil.name = 'terrain';
    root.add(ceil);
  }

  // ---------- the roof: shadow only, with the cracks the shafts fall through ----------
  {
    const geo = new PlaneGeometry(X1 - X0 + 40, Z1 - Z0 + 40); geo.rotateX(-Math.PI / 2);
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    let keep: ReturnType<typeof smoothstep> = float(1) as never;
    for (const [sx, sz, r] of M.CAVE.shafts) keep = keep.mul(smoothstep(r * 0.85, r, positionWorld.xz.sub(vec2(sx, sz)).length()));
    m.maskNode = keep.greaterThan(0.5);
    const roof = new Mesh(geo, m); roof.position.set((X0 + X1) / 2, 15, (Z0 + Z1) / 2);
    roof.castShadow = true; roof.receiveShadow = false; roof.layers.set(1); roof.name = 'terrain-shadow';
    root.add(roof);
  }

  // ---------- d01a: the barrow's masonry, the lintels, the ninth's frame; the grotto stair's treads ----------
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, vertexColors: true });
  {
    const n1 = mx_noise_float(vec3(positionWorld.mul(1.7))).mul(0.5).add(0.5), n2 = mx_fractal_noise_float(vec3(positionWorld.mul(5.5)), 2, 2, 0.5).mul(0.5).add(0.5);
    const foot = smoothstep(1.2, 0.0, positionWorld.y.sub(attribute<'float'>('fy', 'float')));
    stoneM.colorNode = vec3(attribute<'vec3'>('color', 'vec3')).mul(mix(float(0.82), float(1.1), n1)).mul(mix(float(0.92), float(1.05), n2)).mul(mix(float(1), float(0.62), foot.mul(0.6)));
  }
  const lintelM = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  {
    // a line of carved strokes along each lintel's face (uv.x runs along it): short cuts of varied length, gaps between words
    const u = uv(), cell = u.x.mul(26).floor(), fx = u.x.mul(26).fract();
    const h1 = sin(cell.mul(91.7)).mul(43758.5).fract(), h2 = sin(cell.mul(17.3).add(3.1)).mul(9631.7).fract();
    const len = h2.mul(0.2).add(0.07);
    const stroke = smoothstep(0.17, 0.09, fx.sub(0.5).abs()).mul(smoothstep(len, len.sub(0.035), u.y.sub(0.5).abs())).mul(step(0.28, h1));
    const n = mx_noise_float(vec3(positionWorld.mul(2.2))).mul(0.5).add(0.5);
    const base = mix(hex('#8f8577'), hex('#bdb19b'), n);
    lintelM.colorNode = mix(base, base.mul(0.36), stroke.mul(0.92));
    lintelM.emissiveNode = hex('#9fe8d8').mul(stroke.mul(0.05));
  }
  const darkM = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }); darkM.colorNode = hex('#1e1a16');
  {
    const blocks: BufferGeometry[] = [], lintels: BufferGeometry[] = [], darks: BufferGeometry[] = [];
    const pal = ['#bcb09b', '#c8bca6', '#aea28d', '#d0c4ad', '#b4a893', '#a69a86'];
    /** a run of dry-stone courses along x (z fixed) or along z: [a, b] on the run's axis, the wall's other coordinate, its height;
     *  `gaps` are [from, to, up to y] stretches left open (the niches) */
    const run = async (axis: 'x' | 'z', a0: number, b0: number, at: number, hgt: number, thick: number, gaps: [number, number, number][] = []) => {
      const a = Math.min(a0, b0), b = Math.max(a0, b0);
      let y = 0, row = 0;
      while (y < hgt - 0.05) {
        const rh = Math.min(hgt - y, R.range(0.44, 0.62));
        let s = a + (row % 2 ? R.range(-0.5, 0) : 0);
        while (s < b) {
          const len = Math.min(b - s, R.range(0.7, 1.35));
          const c = s + len / 2, gap = gaps.find(([g0, g1, gy]) => c > g0 && c < g1 && y < gy);
          if (!gap && len > 0.2) {
            // a dressed stone, not a box: rounded arrises, faces a little lumpy, each one set a touch proud or shy of the line and
            // off the level, in a tone of its own (part 4 polish: up close the courses read as cut blocks of one grey)
            const g = stoneGeo(axis === 'x' ? len - 0.05 : thick + R.range(-0.08, 0.08), rh - 0.05, axis === 'x' ? thick + R.range(-0.08, 0.08) : len - 0.05, R);
            const x = axis === 'x' ? c : at, z = axis === 'x' ? at : c, out = R.range(-0.05, 0.05);
            g.rotateZ(R.range(-0.025, 0.025)); g.rotateX(R.range(-0.02, 0.02)); g.rotateY(R.range(-0.03, 0.03));
            g.translate(x + (axis === 'z' ? out : 0), floorY(x, z) + y + rh / 2, z + (axis === 'x' ? out : 0));
            blocks.push(paint(g, toneOf(R.pick(pal), R), floorY(x, z)));
            await slice();
          }
          s += len;
        }
        y += rh; row++;
      }
    };
    // the barrow passage (hw 3.1) from the gallery to the door
    for (const side of [-1, 1]) await run('x', 33, 61.2, side * 3.55, 3.7, 0.8);
    // the gallery's walls (hz 6.5): a niche under each of the eight lintels, the side chamber's opening on the north, the Offering
    // Niche's way in on the south
    for (const side of [-1, 1]) {
      const gaps: [number, number, number][] = M.CAVE.lintels.filter((l) => l.side === side).map((l) => [l.x - 1.3, l.x + 1.3, 2.55]);
      if (side < 0) gaps.push([13.7, 18.9, 9]); else gaps.push([6.9, 10.3, 9]);
      await run('x', -1.6, 33, side * 6.95, 4.3, 0.9, gaps);
      await run('z', side * 3.5, side * 7.4, 33.4, 4.3, 0.8);            // the east end, beside the passage
      await run('z', side * 3.95, side * 7.4, -2.0, 4.3, 0.8);           // the west end, beside the ramp
    }
    for (const l of M.CAVE.lintels) {
      const z = l.side * 6.95, y0 = floorY(l.x, l.z);
      for (const e of [-1, 1]) { const g = stoneGeo(0.42, 2.55, 0.95, R, 0.15); g.translate(l.x + e * 1.32, y0 + 1.275, z - l.side * 0.05); blocks.push(paint(g, toneOf('#7d7366', R), y0)); }
      const lg = new RoundedBoxGeometry(3.1, 0.58, 1.0, 2, 0.07); lg.translate(l.x, y0 + 2.84, z - l.side * 0.08); lintels.push(lg);
      const back = new BoxGeometry(2.25, 2.5, 0.2); back.translate(l.x, y0 + 1.25, z + l.side * 0.3); darks.push(back);
    }
    // the ninth lintel's slot over the ramp's head: its two uprights stand, broken off, with nothing across them
    for (const e of [-1, 1]) {
      const g = stoneGeo(0.7, 3.9, 0.85, R, 0.12); g.translate(M.CAVE.ninth.x, 1.95, e * 3.95); blocks.push(paint(g, '#7a7064', 0));
      const stub = stoneGeo(0.55, 0.45, 0.6, R, 0.2); stub.rotateZ(e * 0.3); stub.translate(M.CAVE.ninth.x + 0.1, 4.05, e * 3.75); blocks.push(paint(stub, '#7a7064', 0));
    }
    // the fallen ninth lintel in the Lintel Hall: on its side in the rubble, its face chiselled smooth
    {
      const F = M.CAVE.fallen, g = stoneGeo(3.4, 0.62, 0.95, R, 0.12); g.rotateZ(0.12); g.rotateY(F.yaw); g.translate(F.x, floorY(F.x, F.z) + 0.3, F.z);
      blocks.push(paint(g, '#c2b59e', floorY(F.x, F.z)));
    }
    // the grotto stair's treads: each a slab at its step's height, down to the floor under it
    {
      const L = M.CAVE.lanes[6], pts = L.pts;
      let total = 0; for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const n = L.steps!;
      for (let s = 1; s <= n; s++) {
        // the tread's middle along the stair, and the way the stair runs there
        const t0 = (s - 0.5) / n, t1 = Math.min(1, (s + 0.5) / n), at0 = along(pts, t0 * total), at1 = along(pts, t1 * total);
        const top = L.y0 + ((L.y1 - L.y0) * s) / n, len = Math.hypot(at1.x - at0.x, at1.z - at0.z) + 0.25, yaw = Math.atan2(at1.x - at0.x, at1.z - at0.z);
        const g = new BoxGeometry(L.hw * 2 + 0.6, 1.2, len); g.rotateY(yaw); g.translate((at0.x + at1.x) / 2, top - 0.6, (at0.z + at1.z) / 2);
        blocks.push(paint(g, s % 2 ? '#a9aea9' : '#b6bab4', top - 1.2));
      }
    }
    // the door's frame at the passage's end, and the grotto mouth's lip
    for (const e of [-1, 1]) { const g = stoneGeo(0.6, 3.0, 0.7, R, 0.12); g.translate(M.CAVE.door.x + 0.3, 1.5, e * 1.25); blocks.push(paint(g, '#7a7064', 0)); await run('z', e * 1.55, e * 3.4, M.CAVE.door.x + 0.4, 3.5, 0.7); }
    { const g = stoneGeo(0.8, 0.6, 3.4, R, 0.12); g.translate(M.CAVE.door.x + 0.3, 3.2, 0); blocks.push(paint(g, '#8c8274', 0)); }
    const add = (geos: BufferGeometry[], mat: Material, name: string) => {
      const merged = mergeGeometries(geos, false); for (const g of geos) g.dispose();
      if (!merged) return;
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.name = name; root.add(mesh);
    };
    // ---- the Offering Niche (17 §5.2): its south wall of dressed stone round the niche, a carved lintel over it, the dark of the niche;
    // the fallen lintel-stone in its cell; the ring-stone that resets the blocks; the passage's two cheeks
    {
      const N = M.NICHE;
      // (the niche is raised, an altar's height, and shallow: the rock behind the wall rises fast)
      await run('x', 2.0, 14.0, 23.45, 4.2, 0.9, [[7.0, 9.0, 2.5]]);
      for (const s of [-1, 1]) await run('z', 6.6, 12.9, 8.6 + s * 2.05, 3.2, 0.7);
      const lg = new RoundedBoxGeometry(2.9, 0.55, 0.95, 2, 0.07); lg.translate(N.niche.x, 2.78, 23.1); lintels.push(lg);
      const back = new BoxGeometry(1.9, 1.3, 0.1); back.translate(N.niche.x, 1.85, 23.5); darks.push(back);
      const sill = stoneGeo(2.0, 1.2, 0.9, R, 0.12); sill.translate(N.niche.x, 0.6, 23.45); blocks.push(paint(sill, '#9a8f7e', 0));
      const rb = N.cell(N.rubble[0], N.rubble[1]);
      for (const [dx, dz, w, h, d, ry] of [[0, 0, 2.6, 0.9, 1.2, 0.35], [-0.5, 0.55, 1.1, 0.55, 0.9, -0.4], [0.6, -0.6, 0.9, 0.45, 0.8, 0.9]] as const) {
        const g = stoneGeo(w, h, d, R, 0.2); g.rotateY(ry); g.translate(rb.x + dx, h / 2, rb.z + dz); blocks.push(paint(g, '#b2a690', 0));
      }
      M.addBox({ x: rb.x, z: rb.z, hx: 1.0, hz: 1.0, rot: 0 }, 'cave');
      const rs = stoneGeo(0.6, 1.5, 0.45, R, 0.2); rs.translate(N.reset.x, 0.75, N.reset.z); blocks.push(paint(rs, '#8c8274', 0));
      M.addSolid({ x: N.reset.x, z: N.reset.z, r: 0.35 }, 'cave');
    }
    await slice(); add(blocks, stoneM, 'barrow-stone'); await slice(); add(lintels, lintelM, 'lintels'); add(darks, darkM, 'niches');
    // colliders: the passage beams are overhead; the uprights of the ninth slot, the fallen lintel, the door frame
    for (const e of [-1, 1]) M.addSolid({ x: M.CAVE.ninth.x, z: e * 3.95, r: 0.5 }, 'cave');
    M.addBox({ x: M.CAVE.fallen.x, z: M.CAVE.fallen.z, hx: 1.75, hz: 0.55, rot: -M.CAVE.fallen.yaw + Math.PI / 2 }, 'cave');
  }
  onProgress?.(0.5);

  // ---------- the pool, the daylight shafts, the exits' light ----------
  {
    const P = M.CAVE.pool, geo = new PlaneGeometry(P.r * 2 + 3, P.r * 2 + 3, 1, 1); geo.rotateX(-Math.PI / 2);
    const m = new MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0, transparent: true, depthWrite: false });
    const q = positionWorld.xz.sub(vec2(P.x, P.z)), d = q.length().div(P.r + 1.4);
    const cau = smoothstep(0.12, 0.0, mx_worley_noise_float(vec3(q.mul(0.9), time.mul(0.25))));
    m.colorNode = mix(hex('#0e3b44'), hex('#2b7f86'), smoothstep(0.95, 0.2, d)).add(hex('#bff6ff').mul(cau.mul(0.12)));
    m.opacityNode = smoothstep(1.0, 0.82, d).mul(0.92);
    m.emissiveNode = hex('#1b6f78').mul(0.25);
    const pool = new Mesh(geo, m); pool.position.set(P.x, P.y, P.z); pool.name = 'pool'; pool.receiveShadow = true;
    root.add(pool);
  }
  {
    // each shaft a tapered open tube, brightest near the floor, its dust drifting in it; one draw for all of them
    const tubes: BufferGeometry[] = [];
    for (const [sx, sz, r] of M.CAVE.shafts) {
      const fy = floorY(sx, sz), H = 15 - fy;
      const g = new CylinderGeometry(r * 0.45, r * 0.78, H, 20, 1, true); g.translate(sx, fy + H / 2, sz);
      const k = new Float32Array(g.attributes.position.count);
      for (let i = 0; i < k.length; i++) k[i] = (g.attributes.position.getY(i) - fy) / H;
      g.setAttribute('k', new BufferAttribute(k, 1));
      const ax = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < ax.length; i += 3) { ax[i] = sx; ax[i + 1] = sz; ax[i + 2] = r; }
      g.setAttribute('ax', new BufferAttribute(ax, 3));
      tubes.push(g);
    }
    const merged = mergeGeometries(tubes, false)!;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false });
    const k = attribute<'float'>('k', 'float'), streak = mx_noise_float(vec3(positionWorld.x.mul(1.4).add(positionWorld.z.mul(1.1)), k.mul(2).sub(time.mul(0.08)), 4)).mul(0.5).add(0.5);
    m.colorNode = hex('#cdd9ff');
    const ax = attribute<'vec3'>('ax', 'vec3'), lensIn = cameraPosition.xz.sub(ax.xy).length();
    m.opacityNode = smoothstep(0.95, 0.15, k).mul(smoothstep(0.0, 0.1, k)).mul(streak.mul(0.6).add(0.4)).mul(0.075).mul(smoothstep(ax.z.mul(1.4), ax.z.mul(3.6), lensIn));
    const shafts = new Mesh(merged, m); shafts.name = 'particles'; shafts.renderOrder = 3;
    root.add(shafts);
    const hall = M.CAVE.shafts[3];
    particles(w, { count: 70, area: [hall[2], hall[2], 9], mode: 'fall', speed: 0.02, size: [0.04, 0.09], color: '#e9eeff', opacity: 0.55, sway: 0.8, y0: floorY(hall[0], hall[1]), origin: [hall[0], hall[1]] });
    const gal = M.CAVE.shafts[0];
    particles(w, { count: 40, area: [gal[2], gal[2], 8], mode: 'fall', speed: 0.02, size: [0.04, 0.08], color: '#f4eedf', opacity: 0.5, sway: 0.7, y0: 0, origin: [gal[0], gal[1]] });
    // daylight in the two mouths
    const day = new MeshBasicNodeMaterial({ fog: false }); day.colorNode = mix(hex('#fff6e2'), hex('#bfe0ff'), uv().y);
    const door = new Mesh(new PlaneGeometry(2.0, 2.7), day); door.position.set(M.CAVE.door.x + 0.75, 1.35, 0); door.rotation.y = -Math.PI / 2; door.name = 'pool';
    const mouth = new Mesh(new PlaneGeometry(5.4, 4.2), day), mz = M.CAVE.mouth;
    mouth.position.set(mz.x + 1.1, floorY(mz.x, mz.z) + 1.9, mz.z - 0.8); mouth.rotation.y = Math.atan2(-0.85, 0.53); mouth.name = 'pool';
    root.add(door, mouth);
  }
  onProgress?.(0.6);

  // ---------- props: rocks at the walls' feet, pillars, crystals, ferns and mushrooms in the light, the Delvers' torches ----------
  const [props, ap] = await Promise.all([propsP, apP]);
  const all = new Map([...props, ...ap]);
  const place: Placement[] = [];
  const P = (name: string, x: number, z: number, s: number, rot = R() * Math.PI * 2) => { if (all.get(name)) place.push({ name, x, z, rot, scale: sc(name, s) }); };
  const width = (name: string, wd: number) => { const b = all.get(name)?.box; return b ? wd / Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.01) : 1; };
  const nearExit = (x: number, z: number) => Math.hypot(x - M.CAVE.door.x, z - M.CAVE.door.z) < 6 || Math.hypot(x - M.CAVE.mouth.x, z - M.CAVE.mouth.z) < 5;
  // boulders along the walls' feet (half in the rock), more in the wet chambers
  for (let i = 0; i < 2600 && place.length < 190; i++) {
    if (i % 200 === 199) await slice();
    const x = X0 + R() * (X1 - X0), z = Z0 + R() * (Z1 - Z0), d = M.sdCave(x, z);
    if (d < -0.35 || d > 0.45 || nearExit(x, z) || builtAt(x, z) || onStair(x, z)) continue;
    const name = R.pick(['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']);
    place.push({ name, x, z, rot: R() * 6.28, scale: width(name, R.range(0.9, floorY(x, z) < -3 ? 2.6 : 2.0)) });
  }
  // limestone pillars and a few boulders standing in the wet chambers (cover, and something to walk round)
  const cover: [number, number, number, string][] = [[-6, 41, 1.6, 'stack_a'], [-3.5, 53, 1.3, 'stack_b'], [-19.5, 38.5, 1.2, 'stack_c'], [-14.5, 28.5, 1.1, 'stack_b'], [8, 56.8, 1.0, 'stack_c'],
    [20.5, 49.5, 1.2, 'Rock_Medium_2'], [-25.5, 15.5, 1.3, 'Rock_Medium_1'], [24.5, -15.5, 1.2, 'Rock_Medium_3'], [-6, 2.2, 1.0, 'Rock_Medium_2']];
  for (const [x, z, s, name] of cover) {
    const isStack = name.startsWith('stack'), wd = isStack ? s * 1.9 : s * 2.2;
    if (!all.get(name)) continue;
    place.push({ name, x, z, rot: R() * 6.28, scale: width(name, wd) * (isStack ? 1 : 1) });
    M.addSolid({ x, z, r: wd * 0.42 }, 'cave');
  }
  // crystals: clusters in the nook and the Lintel Hall's walls, a few in the side chamber
  const crys: [number, number, number][] = [[12.5, 66.5, 1.2], [19.5, 67.5, 1.5], [21, 61.5, 1.0], [14, 69, 0.9], [-24, 39, 1.1], [-2.5, 37.5, 1.3], [0.5, 56.5, 1.0], [-25, 55, 1.4], [21.5, -22.5, 1.0], [12.5, -21.5, 0.8], [-33, 21, 1.0], [-28.5, 30.5, 0.9]];
  for (const [x, z, s] of crys) { P(R.pick(['crystal_a', 'crystal_b', 'crystal_c']), x, z, s); if (M.sdCave(x, z) < 0.3) M.addSolid({ x, z, r: s * 0.45 }, 'cave'); }
  // ferns, mushrooms and pebbles in each shaft's light; pebbles and mushrooms along the walls in the dark
  for (const [sx, sz, r] of M.CAVE.shafts) for (let k = 0; k < 16; k++) {
    const a = R() * 6.28, rr = r * Math.sqrt(R()) * 1.3, x = sx + Math.cos(a) * rr, z = sz + Math.sin(a) * rr;
    if (M.sdCave(x, z) > 0.4 || nearExit(x, z) || builtAt(x, z)) continue;
    const nm = R.pick(['Fern_1', 'Fern_1', 'Mushroom_1', 'Mushroom_1', 'Mushroom_Laetiporus_1', 'Clover_1', 'Plant_1']);
    P(nm, x, z, nm === 'Mushroom_Laetiporus_1' ? R.range(0.4, 0.6) : R.range(0.7, 1.1));
  }
  for (let i = 0; i < 1400; i++) {
    if (i % 200 === 199) await slice();
    const x = X0 + R() * (X1 - X0), z = Z0 + R() * (Z1 - Z0), d = M.sdCave(x, z);
    if (d > 0 || d < -2.5 || builtAt(x, z) || onStair(x, z)) continue;
    P(R.pick(['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_2', 'Pebble_Round_5', 'Mushroom_1']), x, z, R.range(0.7, 1.3));
  }
  // boulders, pillars and crystals sit down into a slope (part 4 polish): each on the lowest ground under its footprint, sunk a little,
  // so the downhill side never floats where the walls' feet climb a metre across a boulder's width
  const foot = new Map<string, number>();
  for (const p of place) if (/^(Rock|stack|crystal)/.test(p.name)) { const b = all.get(p.name)?.box; if (b) foot.set(p.x + '|' + p.z, (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * p.scale) / 2); }
  await slice();
  root.add(instanceProps(all, place, (x, z) => { const r = foot.get(x + '|' + z); return r ? M.settleY(M.heightCave, x, z, r, 0.12) : M.heightCave(x, z); }));
  // the torches: an iron-banded pole, a flame that flickers (emissive, no light of its own), and the lantern by the fallen lintel
  {
    const poles: BufferGeometry[] = [], flames: BufferGeometry[] = [];
    TORCHES.forEach(([x, z], i) => {
      const y = floorY(x, z), lantern = i === 3;
      // the Stakers' dropped lantern: a base, its glass lit, a cap
      if (lantern) { const b = new BoxGeometry(0.3, 0.08, 0.3); b.translate(x, y + 0.04, z); poles.push(paint(b, '#3a3530', y)); const c = new BoxGeometry(0.26, 0.06, 0.26); c.translate(x, y + 0.42, z); poles.push(paint(c, '#3a3530', y)); const f = new SphereGeometry(0.14, 12, 8); f.scale(1, 1.25, 1); f.translate(x, y + 0.24, z); flames.push(f); return; }
      const g = new CylinderGeometry(0.05, 0.07, 1.9, 8); g.translate(x, y + 0.95, z); poles.push(paint(g, '#4a3626', y));
      const cup = new CylinderGeometry(0.16, 0.09, 0.2, 10); cup.translate(x, y + 1.95, z); poles.push(paint(cup, '#2e2a26', y));
      const f = new CylinderGeometry(0.0, 0.15, 0.5, 10, 1); f.translate(x, y + 2.27, z); flames.push(f);
      M.addSolid({ x, z, r: 0.25 }, 'cave');
    });
    const pm = mergeGeometries(poles, false)!, fm = mergeGeometries(flames, false)!;
    const pole = new Mesh(pm, stoneM); pole.castShadow = true; pole.name = 'torches'; root.add(pole);
    const flameM = new MeshBasicNodeMaterial({ fog: false });
    const fl = sin(time.mul(13).add(positionWorld.x.mul(3))).mul(0.1).add(0.9);
    flameM.colorNode = mix(hex('#ffe9a0'), hex('#ff7a1e'), uv().y).mul(fl).mul(1.6);
    const flame = new Mesh(fm, flameM); flame.name = 'flames'; root.add(flame);
  }
  // the pickups: a Poke Ball on the ground where each find lies (Potions too: the 2D games' item ball)
  const pickups: CaveWorld['pickups'] = {};
  // (one material for every item ball, the niche's too: one shader build, not three)
  const ballM = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0, vertexColors: true });
  for (const p of PICKUPS) {
    const g = new Group(); g.name = 'pickup';
    const top = paint(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e8342c', 0), bot = paint(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#f4f4f4', 0);
    const band = paint(new CylinderGeometry(0.203, 0.203, 0.035, 16, 1, true), '#1b1b22', 0);
    const ball = new Mesh(mergeGeometries([top, bot, band], false)!, ballM); ball.castShadow = true;
    g.add(ball); g.position.set(p.x, M.heightCave(p.x, p.z) + 0.2, p.z); g.rotation.set(0.3, R() * 6, 0.2);
    root.add(g); pickups[p.id] = g;
  }
  // the Offering Niche's moving parts: the two blocks (index.ts slides them), the plates (they glow when weighed down; after three resets
  // they pulse, 17 §5.1), the slab over the niche (it slides aside when both are down) and the item ball on the niche's sill
  const niche: CaveWorld['niche'] = { blocks: [], plates: [], slab: new Mesh(), ball: new Group() };
  {
    const N = M.NICHE;
    const blockM = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
    {
      // dressed stone with a ring cut in its top: the walkers' offering stones
      const p = positionGeometry, r = p.xz.length();
      const ring = smoothstep(0.05, 0.0, r.sub(0.55).abs()).mul(step(0.3, p.y));
      blockM.colorNode = mix(hex('#a49884'), hex('#c9bca4'), mx_noise_float(vec3(positionWorld.mul(1.9))).mul(0.5).add(0.5)).mul(float(1).sub(ring.mul(0.45)));
    }
    const bg = stoneGeo(N.half * 2 - 0.04, N.h, N.half * 2 - 0.04, R, 0.12); bg.translate(0, N.h / 2, 0);
    for (let k = 0; k < 2; k++) { const m = new Mesh(bg, blockM); m.castShadow = m.receiveShadow = true; m.name = 'niche-block'; root.add(m); niche.blocks.push(m); }
    for (const [i, j] of N.plates) {
      const c = N.cell(i, j), on = uniform(0);
      const m = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
      const q = positionGeometry.xz.length(), carve = smoothstep(0.06, 0.0, q.sub(0.62).abs()).add(smoothstep(0.05, 0.0, q.sub(0.3).abs()));
      m.colorNode = mix(hex('#7c7466'), hex('#3d3a35'), carve.min(1));
      m.emissiveNode = hex('#7fe8d0').mul(carve.min(1).mul(on));
      const g = new CylinderGeometry(0.95, 1.0, 0.1, 28); g.translate(0, 0.03, 0);
      const mesh = new Mesh(g, m); mesh.position.set(c.x, floorY(c.x, c.z), c.z); mesh.receiveShadow = true; mesh.name = 'niche-plate';
      root.add(mesh); niche.plates.push(on as unknown as { value: number });
    }
    const sm = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }); sm.colorNode = mix(hex('#8f8676'), hex('#b4a993'), mx_noise_float(vec3(positionWorld.mul(2.4))).mul(0.5).add(0.5));
    niche.slab = new Mesh(new BoxGeometry(2.05, 1.32, 0.22), sm); niche.slab.position.set(N.niche.x, 1.86, 22.98); niche.slab.castShadow = true; niche.slab.name = 'niche-slab';
    root.add(niche.slab);
    const top = paint(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e8342c', 0), bot = paint(new SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#f4f4f4', 0);
    const band = paint(new CylinderGeometry(0.203, 0.203, 0.035, 16, 1, true), '#1b1b22', 0);
    niche.ball.add(new Mesh(mergeGeometries([top, bot, band], false)!, ballM)); niche.ball.position.set(N.niche.x, 1.42, 23.3); niche.ball.rotation.set(0.3, 1.2, 0.2); niche.ball.name = 'pickup';
    root.add(niche.ball);
  }
  onProgress?.(0.85);

  const view = done(w, sun, { hudSeat: 0.26 });
  onProgress?.(1);
  return { view, w, pickups, niche, tick() { /* the flames and the water run on time() in their shaders */ } };
}

/** the floor's height under (x, z), without walls: the nearest chamber's or way's */
const floorY = (x: number, z: number) => M.caveFloorY(x, z);
/** on the grotto stair's treads */
function onStair(x: number, z: number) { return M.CAVE.lanes[6] && M.lineDist(x, z, M.CAVE.lanes[6].pts) < M.CAVE.lanes[6].hw + 0.3; }
/** inside the barrow's built parts (no clutter on the masonry or in the niches) */
function builtAt(x: number, z: number) {
  if (x > 32.5 && Math.abs(z) > 2.7 && Math.abs(z) < 4.4) return true;                       // the passage walls
  if (x > -2.3 && x < 33.8 && Math.abs(z) > 5.9 && Math.abs(z) < 7.8) return true;           // the gallery walls and niches
  if (x > 1.0 && x < 15 && z > 5.5 && z < 24.5) return true;                                  // the Offering Niche: its floor is the puzzle's
  return Math.hypot(x - M.CAVE.fallen.x, z - M.CAVE.fallen.z) < 2.2;
}
/** the point `s` metres along a polyline */
function along(pts: number[][], s: number) {
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1], [bx, bz] = pts[k], L = Math.hypot(bx - ax, bz - az);
    if (s <= L || k === pts.length - 1) { const t = Math.min(1, s / (L || 1)); return { x: ax + (bx - ax) * t, z: az + (bz - az) * t }; }
    s -= L;
  }
  return { x: pts[0][0], z: pts[0][1] };
}
/** A dressed stone w x h x d, centred: a rounded box (its arrises worn to `round` of the smallest side) whose faces are a little
 *  lumpy. Each vertex moves along its normal by a noise of its own position, so the copies a box keeps of an edge's vertices
 *  move together and nothing cracks open. */
export function stoneGeo(w: number, h: number, d: number, R: Rng, round = 0.2) {
  const r = Math.max(0.02, Math.min(w, h, d) * round * R.range(0.8, 1.15));
  const g = new RoundedBoxGeometry(w, h, d, 2, r);
  const pos = g.attributes.position, nor = g.attributes.normal, ox = R.range(0, 90), oz = R.range(0, 90), amp = Math.min(0.035, Math.min(w, h, d) * 0.06);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = noise2(x * 2.6 + ox + z * 1.7, y * 2.6 + oz - z * 1.3) * amp + noise2(x * 7 + oz, y * 7 + z * 5 + ox) * amp * 0.35;
    pos.setXYZ(i, x + nor.getX(i) * k, y + nor.getY(i) * k, z + nor.getZ(i) * k);
  }
  return g;
}
/** one stone's tone: the course's colour, a shade lighter or darker, now and then greener (damp) or warmer (iron in it) */
function toneOf(col: string, R: Rng) {
  const c = new Color(col), k = R.range(0.86, 1.1), v = R();
  c.multiplyScalar(k);
  if (v < 0.12) c.lerp(new Color('#7f8a62'), 0.22); else if (v < 0.2) c.lerp(new Color('#b08660'), 0.18);
  return '#' + c.getHexString();
}
/** a vertex colour for the whole geometry, and its foot's height (stoneM darkens the bottom metre: damp at the base) */
function paint(g0: BufferGeometry, col: string, footY: number): BufferGeometry {
  // (every painted piece is unindexed: the rounded stones come that way, and one merge takes them all alike)
  const g = g0.index ? g0.toNonIndexed() : g0;
  if (g !== g0) g0.dispose();
  const c = new Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3), f = new Float32Array(n).fill(footY);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new Float32BufferAttribute(a, 3)); g.setAttribute('fy', new Float32BufferAttribute(f, 1));
  return g;
}
