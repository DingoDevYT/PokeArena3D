import {
  AdditiveBlending, AmbientLight, BackSide, Box3, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, Euler,
  Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshPhongNodeMaterial,
  MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion, RGBAFormat, Sphere, SphereGeometry, SpriteNodeMaterial, UnsignedByteType, Vector3,
  type Material, type Node, type Scene, type SkinnedMesh, type Texture,
} from 'three/webgpu';
import {
  attribute, color, float, fract, Fn, If, instancedBufferAttribute, materialEmissive, max, mix, mx_noise_float, normalLocal, normalWorld, positionGeometry, positionLocal, positionWorld,
  sin, smoothstep, texture, time, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { PX, arenaCoords } from '../../game/coords';
import { isShared, propObject, type Prop } from '../../world/props';
import { instanceMatrices } from '../../world/assets';
import { WIND, setPushers, swayNode, withWind } from '../../world/wind';
import { rgb, type RGB } from '../fx/style';
import type { Kit } from '../fx/kit';
import { fbm, rng, type Rng } from '../../world/noise';
import { LENS, LENS_KEEP, LENS_KEEP_GRASS, LENS_KEEP_SHELL, LENS_TOON, lensMask } from '../../world/lens';
import { terrainFn } from '../terrain';
import { releaseDraws } from '../../engine/toon';

/* Shared parts for every arena theme (src/battle/arenas/<id>.ts): the sim-side lists, light rig, sky dome, masked terrain,
   pools, solid cover (with the fade / hit-flash / break behaviour), tall grass and ambient particles. A theme supplies the
   look; this keeps the gameplay contract identical across arenas: obstacles come from the sim's arena, drawn where they are. */

export const hex = (h: string) => color(new Color(h));

// Source props come at wildly different sizes: Ultimate Pokemon's BASE scale table brings each to a sensible size.
export const BASE: Record<string, number> = {
  Tree_1: 0.8, Tree_2: 0.9, Tree_3: 0.85, Tree_4: 0.85, Tree_5: 0.95, Pine_1: 0.95, Pine_2: 0.8, Pine_3: 0.75, Pine_4: 0.95, Pine_5: 0.95,
  Rock_Medium_1: 0.42, Rock_Medium_2: 0.4, Rock_Medium_3: 0.38,
  Fern_1: 0.17, Plant_Big_1: 0.9, Plant_Big_2: 0.4, Plant_1: 0.8, Plant_2: 0.9, Bush_1: 0.75, Bush_with_Flowers_1: 0.7,
  Clover_1: 0.45, Clover_2: 0.45, Grass_1: 0.42, Grass_Wispy_1: 0.45, Grass_Wispy_2: 0.4, Tall_Grass_1: 0.38,
  Flower_Group_1: 0.38, Flower_Group_2: 0.32, Flower_Single_1: 0.32, Flower_Single_2: 0.3,
  Dead_Tree_1: 0.8, Dead_Tree_2: 0.8, Dead_Tree_3: 0.8, Dead_Tree_4: 0.8, Dead_Tree_5: 0.8,
  Twisted_Tree_1: 0.7, Twisted_Tree_2: 0.7, Twisted_Tree_3: 0.7,
};
export const sc = (name: string, s = 1) => s * (BASE[name] ?? 1);

export interface XZ { x: number; z: number }
export interface ArenaView {
  root: Group;
  sun: DirectionalLight;
  half: XZ;
  soak: { value: number };
  /** the drawn ground's height (m) at (x, z), past the court's edge too: where a trainer standing outside it puts its feet */
  heightAt(x: number, z: number): number;
  /** how far past the court's edge the chase camera may go (m, per axis; camera.ts clampBoom) */
  lensPad: XZ;
  /** ... while its boom runs along that edge instead of out through it (lensPad unless a wall stands on the edge) */
  lensPadIn: XZ;
  /** where the map's walls stand (|x|, |z|), on an arena whose lens may pass them (kit.ts ArenaOpts) */
  lensShell?: XZ;
  /** an arena whose outside is water, a cliff or a wall stands a side's trainer here instead of `def`, its spot at the end
   *  line (trainer.ts place) */
  trainerSpot?(side: number, def: XZ, half: XZ): XZ | null;
  /** how strong the HUD's navy corner seats are over this arena (za-theme zaHudSeat through R3D.hudSeat, premium E2): HUD_SEAT
   *  by default, up to 0.46 on pale ground, down to about 0.24 on dark scenes. Above the default it also deepens the label scrims
   *  (zaScrimA) and the match panel's navy underlay; set it from QA.hudContrast (?hudqa) */
  hudSeat: number;
  update(dt: number, b: Battle, camPos: Vector3, focus: Vector3): void;
  /** Arenas build detached (bug-audit B02: the next bout's arena builds while this one is fought): this puts its scenery, lights,
   *  fog and background into `scene` */
  show(scene: Scene): void;
  /** takes it out of the scene it was shown in, fog and background too; it stays built */
  hide(): void;
  /** the plain floor a failed build fell back to (buildFallbackArena) */
  fallback?: boolean;
  /** removes the arena from its scene and frees its GPU resources (not the pack data other arenas share) */
  dispose(): void;
  /** G3: cover the sim broke since the last frame (solids() saw it go and hid it): Battle3D drains these into Vfx.shatter */
  events: ArenaBreak[];
  /** G3: the arena's answer to a big hit (a tier-4 hit or a KO) at (x, z), strength 0..1, drawn through the effect kit; at
   *  most one every 0.5 s. Returns the camera trauma it adds. */
  react(K: Kit, x: number, z: number, s: number): number;
  /** G3: the weather as the world shows it (eased over 2.5 s toward the sim's): each kind 0..1, and the lightning flash */
  weather: Weather;
}
/** A breakable obstacle's break (G3): where it stood (ground y), its radius and height (m), what it was, its colour. */
export interface ArenaBreak { x: number; y: number; z: number; r: number; h: number; kind: 'stone' | 'barrel' | 'tomb'; col: RGB }
/** The weather the world shows (wow #14): how far each kind has come in (0..1; hail counts as snow), the snow lying on the
 *  ground (it builds over 20 s), and a lightning flash (0..1, rain only). */
export interface Weather { rain: number; sun: number; sand: number; snow: number; settled: number; flash: number }
/** What an arena's react recipe gets (game-feel 4.16): the kit, the hit's point on the ground, its strength, and the nearest
 *  standing cover within 6 m (its top's height too), if any. */
export interface ReactCtx { K: Kit; x: number; y: number; z: number; s: number; near: (Circle & { y: number; top: number }) | null }
/** Overrides an arena builder may pass to done(). lensShell: the lines (|x|, |z|) where the map's walls stand, on the
 *  court's edge: the lens may pass them while it looks in through them (lensPad), not while it runs along them (lensPadIn),
 *  and once past one the map near it opens (lens.ts LENS_KEEP_SHELL). react: the arena's recipe for a big hit (G3), returning
 *  the camera trauma it adds. */
export interface ArenaOpts { trainerSpot?: ArenaView['trainerSpot']; lensPad?: XZ; lensPadIn?: XZ; lensShell?: XZ; react?: (c: ReactCtx) => number; hudSeat?: number }
/** Past the court's edge the chase camera may go, by default (visual-hud §5d.2). */
export const LENS_PAD: XZ = { x: 1.2, z: 1.2 };
/** The HUD seats' strength by default (visual-hud §4c.0). The arenas' own were set from the mean luminance of the 3D view under the
 *  two bottom corners at the start of a fight, 1536x864: shore 0.66 -> 0.46; plaza and pass 0.57 -> 0.42; grove 0.44 -> this;
 *  victory 0.40 (pale sand under the card) -> 0.36; plant, tower 0.39 -> 0.30; crater 0.17 -> 0.24. */
export const HUD_SEAT = 0.34;
/** A trainerSpot for arenas with nowhere to stand outside: the court corner at the same end, on the same side as `def`. */
export const courtCorner = (_side: number, def: XZ, half: XZ): XZ => ({ x: Math.sign(def.x) * (half.x - 1.5), z: Math.sign(def.z) * (half.z - 1.5) });

export const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const sdBox = (x: number, z: number, hx: number, hz: number) => { const qx = Math.abs(x) - hx, qz = Math.abs(z) - hz; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); };
export const sdCircle = (x: number, z: number, cx: number, cz: number, r: number) => Math.hypot(x - cx, z - cz) - r;

/** Distance from point (px, py, pz) to the segment camera -> (bx, by, bz). */
export function segDist3(px: number, py: number, pz: number, a: Vector3, bx: number, by: number, bz: number) {
  const dx = bx - a.x, dy = by - a.y, dz = bz - a.z, l2 = dx * dx + dy * dy + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy + (pz - a.z) * dz) / l2));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t), pz - (a.z + dz * t));
}

export interface Circle { x: number; z: number; r: number }
export interface World {
  root: Group; ar: any;
  /** this arena's own sim px -> world m (coords.ts arenaCoords): a build never reads or moves the global origin (bug-audit B20) */
  wx: (x: number) => number; wz: (y: number) => number;
  /** what fog() set: the haze the shared Fog takes while the view is shown (rig()), and the background colour it puts on the
   *  scene it is shown in */
  fog?: { color: Color; near: number; far: number }; bg?: Color;
  HX: number; HZ: number;
  obs: any[];
  ponds: Circle[]; grassP: (Circle & { src: any })[]; solid: Circle[];
  soak: { value: number };
  R: Rng;
  /** ground height (m) where props, pools and grass stand: the arena's terrain by default (0 when flat); code-built themes
   *  replace it with their own hills plus `lift` */
  heightAt: (x: number, z: number) => number;
  /** the arena's terrain (ledges, plateaus, ramps: tools/make-arena.mjs), or null when flat */
  ground: ((x: number, z: number) => number) | null;
  /** called by the host every frame; themes push their animation hooks here */
  tick: ((dt: number, b: Battle, camPos: Vector3, focus: Vector3) => void)[];
  /** what lights() set: the values the shared rig takes while the view is shown (the weather eases it from them) */
  light?: Look;
  /** G3's weather in the shaders, uniforms only (no new permutation ever): the sky's overcast colour and how far it covers
   *  the sky, and the snow lying on the terrain's tops (0..1) */
  sky: { col: { value: Color }; amt: { value: number }; snow: { value: number } };
  /** cover broken since the last frame (solids()), for ArenaView.events */
  events: ArenaBreak[];
  /** the standing cover's spots (solids()), for the react recipes: alive while it stands */
  cover: (Circle & { y: number; top: number; alive: boolean })[];
}

/** A new arena build's shared state. Its root stays detached until the view is shown (ArenaView.show). */
export function world(ar: any, seed: number): World {
  const root = new Group(); root.name = `arena-${ar.id}`;
  const obs = ar.obstacles as any[], { wx, wz } = arenaCoords(ar);
  return {
    root, ar, obs, wx, wz,
    HX: (ar.w / 2 - ar.wall) / PX, HZ: (ar.h / 2 - ar.wall) / PX,
    ponds: obs.filter((o) => o.kind === 'puddle').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX })),
    grassP: obs.filter((o) => o.kind === 'grass').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX, src: o })),
    solid: obs.filter((o) => o.kind === 'rock').map((o) => ({ x: wx(o.x), z: wz(o.y), r: o.r / PX })),
    soak: uniform(0), R: rng(seed), heightAt: terrainFn(ar) ?? (() => 0), ground: terrainFn(ar), tick: [],
    sky: { col: uniform(new Color(0.5, 0.55, 0.62)), amt: uniform(0), snow: uniform(0) }, events: [], cover: [],
  };
}

/** A code-built theme's share of the arena's terrain at (x, z): the sim's ground inside the box, eased down to nothing over
 *  the 1.5 m past its edge (where the theme's own hills take over). Add it to the theme's heightAt. */
export function lift(w: World, x: number, z: number) {
  if (!w.ground) return 0;
  const out = sdBox(x, z, w.HX, w.HZ);
  return out > 0 ? w.ground(x, z) * smooth(1.5, 0, out) : w.ground(x, z);
}

/* One light rig and one Fog for every arena. three keys each shader by the ids of the lights in its scene (and the version of
   a shadow-casting one's light node) and by the scene's fog node, so an arena with lights and a fog of its own had every
   body, trainer and effect build all its shaders again at each change of arena (~200 builds, seconds behind the loading
   screen), though nothing in them had changed. An arena build keeps only the values (lights(), fog()); the one shown puts
   its own on these (ArenaView.show), so the same lights, in the same order, light every arena. */
export interface Look {
  sky: Color; ground: Color; hemi: number; amb: number; sun: Color; sunI: number; pos: Vector3; mapSize: number;
  cam: { left: number; right: number; top: number; bottom: number; near: number; far: number };
}
interface Rig { hemi: HemisphereLight; amb: AmbientLight; sun: DirectionalLight; fog: Fog; owner: object | null }
let RIG: Rig | null = null;
function rig(): Rig {
  if (!RIG) {
    const sun = new DirectionalLight();
    sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.target.position.set(0, 0, 0);
    // layer 1 too: the terrain arenas' shadow-only caster (courtCaster). Any layer past 0 set here makes three keep this mask
    // instead of copying the view camera's (ShadowNode.updateShadow), which is the default mask, layer 0, everywhere it is used
    sun.shadow.camera.layers.enable(1);
    RIG = { hemi: new HemisphereLight(), amb: new AmbientLight('#ffffff', 0.08), sun, fog: new Fog(0xffffff, 1, 1000), owner: null };
  }
  return RIG;
}
/** the rig takes `w`'s base values (the weather eases on from them) */
function wear(w: World, r: Rig) {
  const L = w.light, F = w.fog;
  if (L) {
    r.hemi.color.copy(L.sky); r.hemi.groundColor.copy(L.ground); r.hemi.intensity = L.hemi;
    r.amb.intensity = L.amb;
    r.sun.color.copy(L.sun); r.sun.intensity = L.sunI; r.sun.position.copy(L.pos);
    r.sun.shadow.mapSize.set(L.mapSize, L.mapSize);
    Object.assign(r.sun.shadow.camera, L.cam); r.sun.shadow.camera.updateProjectionMatrix();
  }
  if (F) { r.fog.color.copy(F.color); r.fog.near = F.near; r.fog.far = F.far; }
}

/** The arena's sun (shadow-casting), sky light and ambient: their values, which the shared rig takes while it is shown. Returns
 *  the rig's sun (ArenaView.sun). */
export function lights(w: World, o: { sky: string; ground: string; hemi: number; sun: string; sunI: number; dir: [number, number, number]; ambient?: number; shadowFar?: number; mapSize?: number }) {
  w.light = {
    sky: new Color(o.sky), ground: new Color(o.ground), hemi: o.hemi, amb: o.ambient ?? 0.08,
    sun: new Color(o.sun), sunI: o.sunI, pos: new Vector3(...o.dir).normalize().multiplyScalar(80), mapSize: o.mapSize ?? 2048,
    // (perf-audit P8 step 3, the court + 8 m, was measured and left out: no shadow caster fell outside it, so no draw was saved,
    // while the plaza's facades lost the shadows the buildings cast on each other)
    cam: { left: -w.HX - 10, right: w.HX + 10, top: w.HZ + 14, bottom: -w.HZ - 14, near: 1, far: o.shadowFar ?? 180 },
  };
  return rig().sun;
}

/** The arena's haze and the background colour behind everything: kept on the build; ArenaView.show puts the haze on the
 *  shared Fog and the colour on the scene. */
export function fog(w: World, c: string, near: number, far: number) {
  const col = new Color(c);
  w.fog = { color: col.clone(), near, far };
  w.bg = col;
  return col;
}

/** Inside-out sphere painted by `shade(direction, elevation)`; elevation is dir.y (-1..1). */
export function skyDome(w: World, shade: (dir: Node<'vec3'>, elev: Node<'float'>) => Node<'vec3'>) {
  const dir = positionLocal.normalize();
  const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  // the weather (G3) draws its overcast over the theme's sky: heaviest overhead, a little of the theme's horizon left
  m.colorNode = vec4(mix(shade(dir, dir.y), vec3(w.sky.col as never), (w.sky.amt as unknown as Node<'float'>).mul(smoothstep(-0.3, 0.35, dir.y).mul(0.25).add(0.75))), 1);
  const sky = new Mesh(new SphereGeometry(500, 48, 24), m);
  // drawn after every opaque thing (perf-audit P2): it writes no depth and tests against the scene's, so the cloud noise runs
  // only on the pixels where the sky shows, not over the whole frame before the scene covers most of it
  sky.renderOrder = 1000; sky.frustumCulled = false; sky.name = 'sky';
  w.root.add(sky);
  return sky;
}

export interface TerrainShade { xz: Node<'vec2'>; a: Node<'float'>; b: Node<'float'>; c: Node<'float'>; fine: Node<'float'>; soak: Node<'float'> }
type Sd = (x: number, z: number) => number;
/** The three baked masks per arena layout (perf-audit P4: 280-520 ms of main thread per bake): an arena built again (the title
 *  demo cycling, a rematch) reuses its bytes. Keyed by the layout, so an arena whose obstacles differ bakes its own. */
const MASKS = new Map<string, Uint8Array>();
const GROUNDS = new Map<string, BufferGeometry>();
const maskKey = (w: World, size: number, res: number, range: number) =>
  `${w.ar.id}|${size}|${res}|${range}|${w.ar.w}x${w.ar.h}|${w.obs.map((o) => `${o.kind}${o.x},${o.y},${o.r}`).join(';')}`;
type TerrainOpts = {
  size?: number; res?: number; grid?: number; range?: number;
  height: (x: number, z: number) => number;
  /** the three signed distances (m) the shader reads as a, b and c; null for a channel the arena doesn't use */
  masks: [Sd | null, Sd | null, Sd | null];
  shade: (t: TerrainShade) => Node<'vec3'>;
  roughness?: (soak: Node<'float'>) => Node<'float'>;
  emissive?: (t: TerrainShade) => Node<'vec3'>;
  metalness?: number;
  /** terrain arenas: what a cliff face (the steep sides of ledges and plateaus) looks like */
  cliff?: (t: TerrainShade) => Node<'vec3'>;
};
/** terrain()'s two bakes, the masks and the ground's template, cached by layout: a yield after each row / thousand vertices.
 *  terrain() runs them straight through; an adventure zone built ahead of its door runs them first in slices (bakeTerrain), so
 *  terrain() finds both cached */
function* terrainBakes(w: World, o: TerrainOpts): Generator<void, void, void> {
  // terrain arenas: a finer grid, so ledges and the sim's 0.5 m cliff cells read as steps, not banks
  const SIZE = o.size ?? 260, RES = o.res ?? 512, RANGE = o.range ?? 3, GRID = o.grid ?? (w.ground ? 360 : 200);
  const key = maskKey(w, SIZE, RES, RANGE);
  if (!MASKS.has(key)) {
    // each channel written straight into the bytes: no array per texel (the bake's other cost)
    const data = new Uint8Array(RES * RES * 4);
    const lo = -RANGE, k255 = 255 / (RANGE * 2), zero = Math.round(-lo * k255);
    for (let ch = 0; ch < 3; ch++) {
      const f = o.masks[ch];
      if (!f) { for (let k = ch; k < data.length; k += 4) data[k] = zero; continue; }
      for (let j = 0; j < RES; j++) {
        const z = ((j + 0.5) / RES - 0.5) * SIZE;
        for (let i = 0, k = j * RES * 4 + ch; i < RES; i++, k += 4) {
          const d = f(((i + 0.5) / RES - 0.5) * SIZE, z);
          data[k] = d <= lo ? 0 : d >= RANGE ? 255 : Math.round((d - lo) * k255);
        }
        yield;
      }
    }
    for (let k = 3; k < data.length; k += 4) data[k] = 255;
    MASKS.set(key, data);
  }
  // the ground's shape is the layout's too (130-170k vertices on the terrain arenas, each through the theme's hills): kept as
  // a template, never drawn, that each build copies
  const gkey = `${key}|${GRID}`;
  if (!GROUNDS.has(gkey)) {
    let tpl: BufferGeometry;
    const warp = (u: number) => (SIZE / 2) * (0.3 * u + 0.7 * u * u * u), t = w.ground ? w.ar.terrain : null;
    if (t) {
      // A terrain arena's court is the sim's own lattice at half its cell (0.25 m, on its corners), out to 2 m past it. The
      // warped grid's 0.3-0.4 m steps fell anywhere on the sim's 0.5 m cells, so a shelf's 1.5 m step was sampled by one or
      // two vertices at odd offsets: its faces drew as smeared, wavering bands round a top lost against the sand (the shore's
      // "see-through" shelves). The hills beyond keep the warped grid's vertices exactly.
      const us: number[] = []; for (let i = 0; i <= GRID; i++) us.push(warp(Math.fround(i * (2 / GRID) - 1)));
      const step = t.cell / PX / 2, pad = step * Math.round(2 / step);
      const axis = (a: number, b: number) => {   // a, b: the lattice's first and last corner (m)
        const lo = a - pad, n = Math.round((b + pad - lo) / step), hi = lo + n * step, inner: number[] = [];
        for (let k = 0; k <= n; k++) inner.push(lo + k * step);
        return [...us.filter((v) => v < lo - step), ...inner, ...us.filter((v) => v > hi + step)];
      };
      const xs = axis(w.wx(t.x0), w.wx(t.x0 + (t.nx - 1) * t.cell)), zs = axis(w.wz(t.y0), w.wz(t.y0 + (t.ny - 1) * t.cell));
      tpl = new PlaneGeometry(2, 2, xs.length - 1, zs.length - 1); yield; tpl.rotateX(-Math.PI / 2); yield;
      const pos = tpl.attributes.position, nx = xs.length;
      for (let i = 0; i < pos.count; i++) { const x = xs[i % nx], z = zs[(i / nx) | 0]; pos.setXYZ(i, x, o.height(x, z), z); if ((i & 1023) === 1023) yield; }
    } else {
      tpl = new PlaneGeometry(2, 2, GRID, GRID); yield; tpl.rotateX(-Math.PI / 2); yield;
      const pos = tpl.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = warp(pos.getX(i)), z = warp(pos.getZ(i)); pos.setXYZ(i, x, o.height(x, z), z); if ((i & 1023) === 1023) yield; }
    }
    yield;
    tpl.computeBoundingSphere(); yield* vertexNormals(tpl);
    GROUNDS.set(gkey, tpl);
  }
}
/** BufferGeometry.computeVertexNormals() on an indexed geometry, the same arithmetic in the same order (the same normals, bit for bit),
 *  with a yield every 8,000 triangles and 16,384 vertices: a ground grid's 150-270k triangles ran 30-60 ms in one go */
export function* vertexNormals(geo: BufferGeometry): Generator<void, void, void> {
  const index = geo.index, pos = geo.getAttribute('position');
  if (!index || !pos) { geo.computeVertexNormals(); return; }
  let nrm = geo.getAttribute('normal') as BufferAttribute | undefined;
  if (!nrm || nrm.count !== pos.count) { nrm = new BufferAttribute(new Float32Array(pos.count * 3), 3); geo.setAttribute('normal', nrm); }
  else for (let i = 0, il = nrm.count; i < il; i++) nrm.setXYZ(i, 0, 0, 0);
  const pA = new Vector3(), pB = new Vector3(), pC = new Vector3(), nA = new Vector3(), nB = new Vector3(), nC = new Vector3(), cb = new Vector3(), ab = new Vector3();
  for (let i = 0, il = index.count; i < il; i += 3) {
    const vA = index.getX(i), vB = index.getX(i + 1), vC = index.getX(i + 2);
    pA.fromBufferAttribute(pos, vA); pB.fromBufferAttribute(pos, vB); pC.fromBufferAttribute(pos, vC);
    cb.subVectors(pC, pB); ab.subVectors(pA, pB); cb.cross(ab);
    nA.fromBufferAttribute(nrm, vA); nB.fromBufferAttribute(nrm, vB); nC.fromBufferAttribute(nrm, vC);
    nA.add(cb); nB.add(cb); nC.add(cb);
    nrm.setXYZ(vA, nA.x, nA.y, nA.z); nrm.setXYZ(vB, nB.x, nB.y, nB.z); nrm.setXYZ(vC, nC.x, nC.y, nC.z);
    if (i % 24000 === 23997) yield;
  }
  for (let i = 0, il = nrm.count; i < il; i++) { nA.fromBufferAttribute(nrm, i).normalize(); nrm.setXYZ(i, nA.x, nA.y, nA.z); if ((i & 16383) === 16383) yield; }
  nrm.needsUpdate = true;
}
/** terrain()'s bakes ahead of it, in slices (`slice`: the zone build's yield point) */
export async function bakeTerrain(w: World, o: TerrainOpts, slice: () => Promise<void>) {
  const it = terrainBakes(w, o);
  while (!it.next().done) await slice();
}
/** Warped grid (fine in the court, coarse on the hills) shaded from three baked signed-distance masks (metres, +-range). */
export function terrain(w: World, o: TerrainOpts) {
  const it = terrainBakes(w, o);
  while (!it.next().done) { /* straight through (a zone built ahead has baked them already) */ }
  const SIZE = o.size ?? 260, RES = o.res ?? 512, RANGE = o.range ?? 3, GRID = o.grid ?? (w.ground ? 360 : 200);
  const key = maskKey(w, SIZE, RES, RANGE), data = MASKS.get(key)!, tpl = GROUNDS.get(`${key}|${GRID}`)!;
  const mask = new DataTexture(data, RES, RES, RGBAFormat, UnsignedByteType);
  mask.magFilter = mask.minFilter = LinearFilter; mask.flipY = false; mask.needsUpdate = true;
  const geo = tpl.clone();
  const mat = new MeshStandardNodeMaterial({ roughness: 1, metalness: o.metalness ?? 0 });
  const xz = positionWorld.xz, m = texture(mask, xz.div(SIZE).add(0.5));
  const dec = (c: Node<'float'>) => c.mul(RANGE * 2).sub(RANGE);
  const fine = mx_noise_float(vec3(xz.mul(2.6), 0)).mul(0.16).add(mx_noise_float(vec3(xz.mul(8), 1)).mul(0.06));
  const t: TerrainShade = { xz, a: dec(m.r), b: dec(m.g), c: dec(m.b), fine, soak: w.soak as unknown as Node<'float'> };
  mat.colorNode = o.shade(t);
  if (o.cliff && w.ground) {
    // the face's look only where there is a face (perf-audit P1, the part of it that changes no pixel): the flat ground, most of
    // the frame, skipped its noise for a weight of exactly 0
    const base = mat.colorNode as Node<'vec3'>, cliff = o.cliff;
    mat.colorNode = Fn(() => {
      const col = vec3(base).toVar(), k = smoothstep(0.8, 0.55, normalWorld.y).toVar();
      If(k.greaterThan(0), () => { col.assign(mix(col, cliff(t), k)); });
      return col;
    })();
  }
  // snow (G3) settling on everything that faces up, patchy at first, then a white cover (w.sky.snow builds over 20 s)
  const snowK = (w.sky.snow as unknown as Node<'float'>).mul(smoothstep(0.55, 0.85, normalWorld.y)).mul(smoothstep(-0.25, 0.15, fine.add((w.sky.snow as unknown as Node<'float'>).mul(0.6).sub(0.35))));
  mat.colorNode = mix(mat.colorNode as Node<'vec3'>, vec3(0.86, 0.9, 0.97), snowK);
  if (o.emissive) mat.emissiveNode = o.emissive(t);
  mat.roughnessNode = o.roughness ? o.roughness(w.soak as unknown as Node<'float'>) : mix(float(1), float(0.4), w.soak as unknown as Node<'float'>);
  const ground = new Mesh(geo, mat); ground.receiveShadow = true; ground.name = 'terrain'; ground.userData.mask = mask;
  w.root.add(ground);
  if (w.ground && w.ar.terrain) courtCaster(w, w.ar.terrain);
  return ground;
}

/** The sun's shadow from a terrain arena's raised ground (the sim's shelves, dunes and ramps): without it a 1.5 m shelf threw
 *  none, and read from above as two thin walls round a top no different from the sand. Only the court's raised cells, at the
 *  sim's own 0.5 m (a few thousand triangles, not the 170k-vertex ground), 3 cm under the drawn surface so nothing shades
 *  itself, and on layer 1, which only the shadow camera draws (rig()): never in the view. */
function courtCaster(w: World, t: { x0: number; y0: number; cell: number; nx: number; ny: number }) {
  const g = w.ground!, pos: number[] = [], d = 0.03;
  const X = (i: number) => w.wx(t.x0 + i * t.cell), Z = (j: number) => w.wz(t.y0 + j * t.cell);
  for (let j = 0; j < t.ny - 1; j++) for (let i = 0; i < t.nx - 1; i++) {
    const x0 = X(i), x1 = X(i + 1), z0 = Z(j), z1 = Z(j + 1);
    const a = g(x0, z0) - d, b = g(x1, z0) - d, c = g(x0, z1) - d, e = g(x1, z1) - d;
    if (Math.max(a, b, c, e) < 0.02 - d) continue;
    pos.push(x0, a, z0, x0, c, z1, x1, b, z0, x1, b, z0, x0, c, z1, x1, e, z1);
  }
  if (!pos.length) return;
  const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.computeBoundingSphere();
  const caster = new Mesh(geo, new MeshBasicNodeMaterial({ side: DoubleSide }));
  caster.castShadow = true; caster.receiveShadow = false; caster.layers.set(1); caster.name = 'terrain-shadow';
  w.root.add(caster);
}

/** A disc of water over each puddle; `shade(q, d)`: q = world xz relative to the centre, d = 0 at the centre .. 1 at the rim. */
export function pools(w: World, shade: (q: Node<'vec2'>, d: Node<'float'>, p: Circle) => Node<'vec3'>, o: { rough?: number; y?: number; extra?: number; opacity?: number } = {}) {
  for (const p of w.ponds) {
    const geo = new CircleGeometry(p.r + (o.extra ?? 0.6), 64); geo.rotateX(-Math.PI / 2);
    const mat = new MeshStandardNodeMaterial({ roughness: o.rough ?? 0.18, metalness: 0 });
    const q = positionWorld.xz.sub(vec2(p.x, p.z)), d = q.length().div(p.r + 0.2);
    mat.colorNode = shade(q, d, p);
    if (o.opacity !== undefined) { mat.transparent = true; mat.opacityNode = smoothstep(1.02, 0.9, d).mul(o.opacity); mat.depthWrite = false; }
    const mesh = new Mesh(geo, mat); mesh.position.set(p.x, lift(w, p.x, p.z) + (o.y ?? -0.08), p.z); mesh.receiveShadow = true; mesh.name = 'pool';
    w.root.add(mesh);
  }
}

// ------------------------------------------------------------------------------------------------
// Solid cover
// ------------------------------------------------------------------------------------------------
export interface Made {
  obj: Object3D;
  /** trees: canopy radius + height so the crown dissolves when it hides the fighter */
  fade?: { r: number; top: number };
  /** what it breaks as (G3; stone when unset) and the colour of its bits */
  kind?: ArenaBreak['kind']; col?: string;
}

/** m.clone() with its userData copied shallow. clone() deep-copies userData through JSON, and the bark materials keep their
 *  textures there (props.ts): serialising those drew each texture to a canvas, ~35 ms per tree copied, most of a Grove build's
 *  main-thread time at every title-demo swap. */
export function cloneMaterial<T extends Material>(m: T): T {
  const ud = m.userData; m.userData = {};
  const c = m.clone() as T;
  m.userData = ud; c.userData = { ...ud };
  return c;
}

/** A prop copy with its own materials (fades and hit flashes stay per object). */
export function ownCopy(prop: Prop, s: number) {
  const o = propObject(prop);
  const phase = Math.random() * 40;
  o.traverse((c) => {
    const m = c as Mesh; if (!m.isMesh) return;
    m.material = cloneMaterial(m.material as Material); m.castShadow = m.receiveShadow = true;
    // swaying foliage reads a per-root 'wind' (x, base y, z, height); instanced props get it per instance, a lone copy per vertex
    if (m.material.userData.wind) {
      const g = m.geometry.clone(), n = g.attributes.position.count, wd = new Float32Array(n * 4);
      for (let i = 0; i < n * 4; i += 4) { wd[i] = phase; wd[i + 2] = phase * 0.7; wd[i + 3] = prop.box.max.y; }
      g.setAttribute('wind', new BufferAttribute(wd, 4)); m.geometry = g;
    }
  });
  o.scale.setScalar(s);
  return o;
}

interface InstPart { im: InstancedMesh; i: number; m: Matrix4; flash: InstancedBufferAttribute }
interface Rock {
  src: any; o: Object3D; mats: MeshStandardNodeMaterial[]; dead: boolean; brk: ArenaBreak; spot: World['cover'][number];
  /** its parts drawn instanced (instanceCover), and what they were last written with: sink (m), flash, shown */
  inst: InstPart[]; dy: number; f: number; shown: boolean;
}
const ZERO = new Matrix4().makeScale(0, 0, 0), M4 = new Matrix4();
const texId = (t: Texture | null | undefined) => (t ? t.uuid : '-');
// instancing moves a vertex into the world before the material's nodes see positionLocal / normalLocal (three Instance.js)
const LOCAL = new Set<object>([positionLocal, normalLocal] as object[]);
function usesLocal(n: unknown, seen: Set<object>): boolean {
  if (!n || typeof n !== 'object' || seen.has(n)) return false;
  seen.add(n);
  if (LOCAL.has(n)) return true;
  for (const v of Object.values(n)) {
    if (Array.isArray(v)) { for (const x of v) if ((x as Node | null)?.isNode && usesLocal(x, seen)) return true; }
    else if ((v as Node | null)?.isNode && usesLocal(v, seen)) return true;
  }
  return false;
}
/** What decides how a cover part's material draws, or null for one that stays a mesh of its own: blended (its draw order is
 *  its own), displaced (wind), or with nodes that read the local position or normal (which instancing would change). */
function lookOf(m: Material) {
  const a = m as MeshStandardNodeMaterial & { gradientMap?: Texture | null; flatShading?: boolean };
  if (m.transparent || m.userData.wind || m.userData.fx) return null;
  const nodes: string[] = [];
  for (const [k, v] of Object.entries(m)) {
    if (!k.endsWith('Node') || v == null) continue;
    if (k === 'positionNode' || usesLocal(v, new Set())) return null;
    nodes.push(`${k}:${(v as Node).id}`);
  }
  return [m.type, m.name, nodes.join(','), texId(a.map), texId(a.normalMap), texId(a.emissiveMap), texId(a.aoMap), texId(a.roughnessMap), texId(a.metalnessMap), texId(a.alphaMap),
    texId(a.gradientMap), a.color?.getHex(), a.emissive?.getHex(), a.emissiveIntensity, a.roughness, a.metalness, m.opacity, m.alphaTest, m.side, m.vertexColors,
    a.flatShading, m.depthWrite, m.depthTest, (m as { fog?: boolean }).fog, m.toneMapped, m.blending].join('|');
}
/** P8 (perf-audit): the cover drawn instanced, one InstancedMesh per part and look across the arena, where each obstacle's parts
 *  were meshes of their own, each drawn again in the shadow pass (crater 78, plaza 62 of them). A hit's flash is a per-instance
 *  value in the emissive (as the per-obstacle emissive colour was), a sinking or broken obstacle rewrites or hides its instances
 *  (solids' tick). Parts no other obstacle shares, and those lookOf keeps, stay meshes. */
function instanceCover(w: World, rocks: Rock[]) {
  const groups = new Map<string, { mesh: Mesh; rock: Rock; m: Matrix4 }[]>();
  for (const r of rocks) {
    r.o.updateMatrixWorld(true);
    r.o.traverse((c) => {
      const mesh = c as Mesh;
      if (!mesh.isMesh || (mesh as InstancedMesh).isInstancedMesh || (mesh as SkinnedMesh).isSkinnedMesh || Array.isArray(mesh.material) || mesh.renderOrder !== 0) return;
      let vis = true; for (let p: Object3D | null = mesh; p && p !== r.o.parent; p = p.parent) vis &&= p.visible;
      const look = vis && !mesh.geometry.morphAttributes.position ? lookOf(mesh.material) : null;
      if (!look) return;
      const k = `${mesh.geometry.uuid}|${mesh.castShadow}|${mesh.receiveShadow}|${look}`;
      (groups.get(k) ?? groups.set(k, []).get(k)!).push({ mesh, rock: r, m: mesh.matrixWorld.clone() });
    });
  }
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    const src = parts[0].mesh, mat = cloneMaterial(src.material as Material) as MeshStandardNodeMaterial, flash = new InstancedBufferAttribute(new Float32Array(parts.length), 1);
    // emissive colour x flash: 0 at rest, exactly the per-obstacle emissive of 0; 0.9 x the colour's 1 while hit (a material
    // with an emissive of its own, which the colour never reached, keeps it and has no flash, as before)
    if (mat.emissive?.isColor && !mat.emissiveNode) { mat.emissive.setRGB(1, 1, 1); mat.emissiveNode = materialEmissive.mul(instancedBufferAttribute(flash)); }
    const im = new InstancedMesh(src.geometry, mat, parts.length);
    parts.forEach((p, i) => {
      im.setMatrixAt(i, p.m);
      p.rock.inst.push({ im, i, m: p.m, flash });
      p.rock.mats = p.rock.mats.filter((x) => x !== p.mesh.material);
      p.mesh.removeFromParent();
    });
    im.castShadow = src.castShadow; im.receiveShadow = src.receiveShadow; im.name = src.name;
    im.computeBoundingSphere();
    w.root.add(im);
  }
}

/** Places every unbreakable / breakable `rock` obstacle (logs excluded: themes chain those) via `make`, and returns the per-frame behaviour:
    rocks flash when hit; the first frame one is gone from the sim it is hidden and its break goes out as an event (G3: Vfx.shatter
    breaks it up); tree crowns dissolve while the camera is inside or behind them. A new battle on the same build stands every
    rock the sim has again. */
export function solids(w: World, make: (o: any, x: number, z: number, r: number, R: Rng) => Made | null) {
  const fades: { x: number; z: number; r: number; top: number; mats: Material[]; k: number }[] = [];
  const rocks: Rock[] = [];
  let lastB: unknown = null;
  const box = new Box3();
  for (const o of w.obs) {
    if (o.kind !== 'rock' || o.log) continue;
    const x = w.wx(o.x), z = w.wz(o.y), r = o.r / PX, made = make(o, x, z, r, w.R);
    if (!made) continue;
    const { obj, fade } = made;
    obj.position.set(x, w.heightAt(x, z), z);
    obj.updateMatrixWorld(true);
    const top = Math.max(0.4, box.setFromObject(obj).max.y - obj.position.y);
    const spot = { x, z, r, y: obj.position.y, top, alive: true };
    w.cover.push(spot);
    const mats: MeshStandardNodeMaterial[] = [];
    obj.traverse((c) => {
      const mesh = c as Mesh; if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      if (!fade && (mesh.material as Material).userData.own !== true) { mesh.material = cloneMaterial(mesh.material as Material); (mesh.material as Material).userData.own = true; }
      if (!fade) mats.push(mesh.material as MeshStandardNodeMaterial);
    });
    if (fade) {
      const fm: Material[] = []; obj.traverse((c) => { const m = (c as Mesh).material as Material | undefined; if (m && m.alphaTest > 0) fm.push(m); });
      fades.push({ x, z, r: fade.r, top: fade.top, mats: fm, k: 1 });
    } else rocks.push({ src: o, o: obj, mats, dead: false, spot, brk: { x, y: obj.position.y, z, r, h: top, kind: made.kind ?? 'stone', col: rgb(made.col ?? '#9a8a72') }, inst: [], dy: 0, f: 0, shown: true });
    w.root.add(obj);
  }
  instanceCover(w, rocks);
  w.tick.push((dt, b, camPos, focus) => {
    const fresh = b !== lastB; lastB = b;
    for (const r of rocks) {
      const live = b.rocks.find((q: any) => q.x === r.src.x && q.y === r.src.y);
      const f = live && live.flash > 0 ? 0.9 : 0;
      for (const m of r.mats) if (m.emissive) m.emissive.setScalar(f);
      if (live) {
        // standing again (a new battle on this build): back in place
        if (r.dead) { r.dead = false; r.o.visible = true; r.spot.alive = true; }
        r.o.position.y = r.spot.y - (live.hp < 3 && live.hp > 0 ? (3 - live.hp) * 0.06 : 0);
      } else if (!r.dead) {
        // broken: gone at once, its pieces are Vfx.shatter's (none for a rock already gone when this battle was first drawn)
        r.dead = true; r.o.visible = false; r.spot.alive = false;
        if (!fresh) w.events.push(r.brk);
      }
      // its instanced parts (instanceCover): written only when something changed
      const dy = r.spot.y - r.o.position.y;
      if (r.inst.length && (dy !== r.dy || f !== r.f || r.shown === r.dead)) {
        for (const p of r.inst) {
          if (r.dead) p.im.setMatrixAt(p.i, ZERO);
          else { M4.copy(p.m); M4.elements[13] -= dy; p.im.setMatrixAt(p.i, M4); }
          p.im.instanceMatrix.needsUpdate = true;
          (p.flash.array as Float32Array)[p.i] = f; p.flash.needsUpdate = true;
        }
        r.dy = dy; r.f = f; r.shown = !r.dead;
      }
    }
    for (const f of fades) {
      const cy = f.top * 0.62, cr = f.r * 0.85;
      const inside = Math.hypot(camPos.x - f.x, camPos.y - cy, camPos.z - f.z) < cr;
      const between = segDist3(f.x, cy, f.z, camPos, focus.x, focus.y + 1.2, focus.z) < cr * 0.8;
      f.k += ((inside || between ? 0.12 : 1) - f.k) * Math.min(1, dt * 6);
      for (const m of f.mats) m.opacity = f.k;
    }
  });
}

/** Chains of log colliders (one mesh per chain) drawn as `geo` stretched to the chain length; `prop` picks which chain. */
export function chainSpots(w: World, prop: string) {
  const byLog = new Map<string, any[]>();
  for (const o of w.obs) if (o.prop === prop) (byLog.get(o.log) ?? byLog.set(o.log, []).get(o.log)!).push(o);
  return [...byLog.values()].map((c) => {
    const x = c.reduce((s, o) => s + w.wx(o.x), 0) / c.length, z = c.reduce((s, o) => s + w.wz(o.y), 0) / c.length;
    return { x, z, rot: -c[0].ang, len: c[0].len + 0.4 };
  });
}

/** One copy of `prop` (a baked asset with baked length `baseLen` along x) per chain, stretched along its length. */
export function chainModels(w: World, name: string, prop: Prop, baseLen: number, y: (x: number, z: number) => number, o: { lift?: number; thick?: number } = {}) {
  const list = chainSpots(w, name);
  if (!list.length) return null;
  const m4 = new Matrix4(), q4 = new Quaternion(), e4 = new Euler(), g = new Group();
  const mats = list.map((l) => new Matrix4().copy(m4.compose(new Vector3(l.x, y(l.x, l.z) + (o.lift ?? 0), l.z), q4.setFromEuler(e4.set(0, l.rot, 0.03)), new Vector3(l.len / baseLen, o.thick ?? 1, o.thick ?? 1))));
  g.add(instanceMatrices(prop, mats));
  w.root.add(g);
  return g;
}

export function chains(w: World, prop: string, geo: BufferGeometry, mat: Material | Material[], y: (x: number, z: number) => number, lift = 0.4) {
  const list = chainSpots(w, prop);
  if (!list.length) return null;
  const im = new InstancedMesh(geo, mat, list.length), m4 = new Matrix4(), q4 = new Quaternion(), e4 = new Euler();
  list.forEach((l, i) => im.setMatrixAt(i, m4.compose(new Vector3(l.x, y(l.x, l.z) + lift, l.z), q4.setFromEuler(e4.set(0, l.rot, 0.03)), new Vector3(l.len, 1, 1))));
  im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
  w.root.add(im);
  return im;
}

// ------------------------------------------------------------------------------------------------
// Tall grass
// ------------------------------------------------------------------------------------------------
/** Tall-grass clumps: 9 tapered blades each, normals up so a patch shades as one soft mass (Ultimate Pokemon grass.ts). */
export function tallGrass(w: World, o: { lo: string; mid: string; hi: string; height?: number; K?: number } = { lo: '#24592a', mid: '#4f9a35', hi: '#a5d45c' }) {
  const patches = w.grassP, heightAt = w.heightAt;
  const R = rng(17), spots: [number, number, number][] = [];
  const sdPatch = (p: Circle, x: number, z: number) => Math.hypot(x - p.x, z - p.z) - p.r - fbm(x * 0.7 + p.x, z * 0.7) * 0.6;
  for (const p of patches) for (let x = p.x - p.r - 1; x < p.x + p.r + 1; x += 0.32) for (let z = p.z - p.r - 1; z < p.z + p.r + 1; z += 0.32) {
    const jx = x + R.range(-0.14, 0.14), jz = z + R.range(-0.14, 0.14), d = sdPatch(p, jx, jz);
    if (d < 0) spots.push([jx, jz, d < -0.5 ? 1 : 0.65 + 0.7 * (0.5 + d)]);
  }
  if (!spots.length) return null;
  const pos: number[] = [], nrm: number[] = [], HH = o.height ?? 1;
  for (let b = 0; b < 9; b++) {
    const a = R() * Math.PI * 2, h = R.range(0.55, 0.85) * HH, wd = R.range(0.05, 0.08), lean = R.range(0.12, 0.3);
    const ox = Math.cos(a) * R.range(0, 0.12), oz = Math.sin(a) * R.range(0, 0.12), dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const at = (t: number, side: number) => [ox + dx * lean * t * t + px * wd * (1 - t) * side, h * t, oz + dz * lean * t * t + pz * wd * (1 - t) * side];
    const v = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
    for (const i of [0, 1, 2, 1, 3, 2, 2, 3, 4]) { pos.push(...v[i]); nrm.push(0, 1, 0); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  const mat = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide });
  const h = positionGeometry.y.div(0.85 * HH);
  mat.colorNode = mix(hex(o.lo), mix(hex(o.mid), hex(o.hi), smoothstep(0.55, 1, h)), smoothstep(0, 0.6, h));
  mat.positionNode = swayNode(1.6, true);
  const K = o.K ?? 1.9; // fighters are taller than farm Pokemon: so is the grass that hides them
  const sizes = spots.map(([, , k]) => k * R.range(0.85, 1.15) * K), ys = spots.map(([x, z]) => heightAt(x, z) - 0.02);
  const mesh = new InstancedMesh(withWind(g, spots.map(([x, z], i) => [x, ys[i], z, 0.85 * HH * sizes[i]])), mat, spots.length);
  const m = new Matrix4(), q = new Quaternion(), e = new Euler();
  spots.forEach(([x, z], i) => mesh.setMatrixAt(i, m.compose(new Vector3(x, ys[i], z), q.setFromEuler(e.set(0, R() * 6.28, 0)), new Vector3(sizes[i], sizes[i], sizes[i]))));
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.computeBoundingSphere(); mesh.name = 'tall-grass'; // too many clumps for the shadow pass
  w.root.add(mesh);
  // the fighters part the grass: their points rewritten in place every frame (no arrays a frame: perf-audit P16)
  const pts: { x: number; z: number; radius: number }[] = [], live: typeof pts = [];
  w.tick.push((_dt, b) => {
    live.length = 0;
    for (const s of b.sides) {
      if (activeMon(s).fainted) continue;
      const p = pts[live.length] ??= { x: 0, z: 0, radius: 1.3 };
      p.x = w.wx(s.ent.x); p.z = w.wz(s.ent.y); live.push(p);
    }
    setPushers(live);
  });
  return mesh;
}

// ------------------------------------------------------------------------------------------------
// Ambient particles: one draw call, all motion in the vertex shader (no per-frame CPU work).
// ------------------------------------------------------------------------------------------------
export interface ParticleOpts {
  count: number; area: [number, number, number]; /** half-extents x, z and full height */
  mode: 'rise' | 'fall' | 'drift'; speed: number; size: [number, number];
  color: string; color2?: string; opacity?: number; additive?: boolean; sway?: number; y0?: number; origin?: [number, number];
  /** which part of the life cycle is visible: fades in and out */
}
export function particles(w: World, o: ParticleOpts) {
  const n = o.count, R = rng(o.count * 7 + 3), pos = new Float32Array(n * 4 * 3), seed = new Float32Array(n * 4 * 4), idx: number[] = [];
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  for (let i = 0; i < n; i++) {
    const s = [R(), R(), R(), R()];
    for (let k = 0; k < 4; k++) { pos.set([corners[k][0], corners[k][1], 0], (i * 4 + k) * 3); seed.set(s, (i * 4 + k) * 4); }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('seed', new Float32BufferAttribute(seed, 4)); g.setIndex(idx);
  const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  const s = attribute<'vec4'>('seed', 'vec4');
  const life = fract(s.w.add(time.mul(o.speed).mul(s.z.mul(0.6).add(0.7))));
  const [ax, az, H] = o.area, y0 = o.y0 ?? 0, sw = o.sway ?? 0.6;
  const px = s.x.mul(2).sub(1).mul(ax), pz = s.y.mul(2).sub(1).mul(az);
  const wob = sin(time.mul(0.7).add(s.x.mul(40))).mul(sw), wob2 = sin(time.mul(0.55).add(s.y.mul(37))).mul(sw);
  const yy = o.mode === 'fall' ? life.oneMinus().mul(H) : life.mul(H);
  const [ox, oz] = o.origin ?? [0, 0];
  const center = vec3(px.add(wob.mul(life.add(0.3))).add(ox), yy.add(y0), pz.add(wob2.mul(life.add(0.3))).add(oz));
  m.positionNode = center;
  m.scaleNode = vec2(mix(float(o.size[0]), float(o.size[1]), s.z));
  const d = positionGeometry.xy.mul(2).length();
  const fade = smoothstep(0, 0.12, life).mul(smoothstep(1, o.mode === 'rise' ? 0.45 : 0.85, life));
  m.colorNode = o.color2 ? mix(hex(o.color), hex(o.color2), s.x) : hex(o.color);
  m.opacityNode = smoothstep(1, 0.15, d).mul(fade).mul(o.opacity ?? 1);
  if (o.additive) m.blending = AdditiveBlending;
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'particles'; mesh.renderOrder = 4;
  w.root.add(mesh);
  return mesh;
}

/* The near-lens dissolve (world/lens.ts) for every prop the chase lens can reach. The lens stays within the court plus
   `pad` (camera.ts) and dissolves what lies within LENS.near of it, so a mesh with any instance within pad + near of the
   court gets the mask. Ground, water, sky, particles and the Let's Go map shell stay solid; so does everything further out
   (the plaza's terraces, the far forest), which keeps its early depth test. A material shared between near and far meshes
   (the plaza's bollards share their stone with the roof cornices) is cloned for the near ones. Toon materials are masked only
   when lens.ts could hook the ink-outline pass, so a dissolved prop never leaves its outline behind. Tall grass gets its own
   cut (lens.ts LENS_KEEP_GRASS). `shell`: an arena whose map walls stand on the court's edge (the Power Plant) lets the lens
   pass them, and every part of the map above its floor gets the shell cut (their glTF materials become node materials). */
const LENS_SKIP = new Set(['terrain', 'terrain-shadow', 'sky', 'pool', 'sea', 'lava', 'underlay', 'particles', 'map']);
const NODE_MAT: Record<string, new () => Material> = {
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial, MeshStandardMaterial: MeshStandardNodeMaterial, MeshBasicMaterial: MeshBasicNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial, MeshPhongMaterial: MeshPhongNodeMaterial,
};
/** The node material three would make of a classic one (NodeLibrary.fromMaterial), so it can carry a maskNode. */
function asNodeMaterial(m: Material): Material | null {
  if ((m as Material & { isNodeMaterial?: boolean }).isNodeMaterial) return m;
  const C = NODE_MAT[m.type];
  if (!C) return null;
  const n = new C() as unknown as Record<string, unknown>;
  for (const k in m) n[k] = (m as unknown as Record<string, unknown>)[k];
  return n as unknown as Material;
}
function maskShell(map: Object3D) {
  const box = new Box3(), swapped = new Map<Material, Material | null>();
  map.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (box.setFromObject(mesh).max.y <= 0.05) return;   // the floor keeps its plain material (and its early depth test)
    const swap = (m: Material) => {
      if (!swapped.has(m)) { const n = asNodeMaterial(m); if (n) lensMask(n, LENS_KEEP_SHELL); swapped.set(m, n); }
      return swapped.get(m) ?? m;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}
function maskNearProps(root: Group, half: XZ, pad: XZ, shell: boolean) {
  const rx = half.x + pad.x + LENS.near.value, rz = half.z + pad.z + LENS.near.value;
  const s = new Sphere(), m4 = new Matrix4();
  const reach = (sp: Sphere) => Math.max(Math.abs(sp.center.x) - rx, 0) ** 2 + Math.max(Math.abs(sp.center.z) - rz, 0) ** 2 < sp.radius * sp.radius;
  const nearOf = new Map<Material, Mesh[]>(), far = new Set<Material>();
  root.updateMatrixWorld(true);
  const walk = (o: Object3D) => {
    if (o.name === 'map' && shell) { maskShell(o); return; }
    if (LENS_SKIP.has(o.name)) return;
    const mesh = o as Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      let hit = false;
      if ((mesh as InstancedMesh).isInstancedMesh) {
        const im = mesh as InstancedMesh;
        for (let i = 0; i < im.count && !hit; i++) { im.getMatrixAt(i, m4); hit = reach(s.copy(g.boundingSphere!).applyMatrix4(m4.premultiply(im.matrixWorld))); }
      } else hit = reach(s.copy(g.boundingSphere!).applyMatrix4(mesh.matrixWorld));
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (hit) (nearOf.get(m) ?? nearOf.set(m, []).get(m)!).push(mesh); else far.add(m);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const [m, meshes] of nearOf) {
    const nm = m as Material & { isNodeMaterial?: boolean; isSpriteNodeMaterial?: boolean; isMeshToonNodeMaterial?: boolean };
    // blended materials too (the Pass's ice crystals load transparent at opacity 1): the mask is a discard, valid on any pass
    if (!nm.isNodeMaterial || nm.isSpriteNodeMaterial || (nm.isMeshToonNodeMaterial && !LENS_TOON)) continue;
    let use = m;
    if (far.has(m)) {
      // userData is shared, not JSON-copied by clone(): bark keeps its textures there (props.ts), wind its flag
      const ud = m.userData; m.userData = {}; use = m.clone(); m.userData = ud; use.userData = ud; use.name = `${m.name}@lens`;
      for (const mesh of meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((x) => (x === m ? use : x)) : use;
    }
    lensMask(use, meshes.some((x) => x.name === 'tall-grass') ? LENS_KEEP_GRASS : LENS_KEEP);
  }
}

export function done(w: World, sun: DirectionalLight, o: ArenaOpts = {}): ArenaView {
  const half = { x: w.HX, z: w.HZ }, lensPad = o.lensPad ?? LENS_PAD;
  maskNearProps(w.root, half, lensPad, !!o.lensShell);
  // an arena swap freed geometry and materials but not their textures (props, terrain, sky: in material fields and inside
  // the TSL graphs), so every change of arena left ~15 GPU textures behind. A texture an other scene still uses (the shared
  // toon ramp) is simply uploaded again on its next draw. (The sun and its shadow map are the shared rig's, kept.)
  const texturesOf = (mat: Material, out: Set<Texture>) => {
    const seenN = new Set<object>();
    const walk = (n: any) => {   // eslint-disable-line @typescript-eslint/no-explicit-any
      if (!n || typeof n !== 'object' || seenN.has(n)) return; seenN.add(n);
      if (n.isTexture) { out.add(n); return; }
      if (n.isTextureNode && n.value?.isTexture) out.add(n.value);
      for (const k of Object.keys(n)) { const v = n[k]; if (v && typeof v === 'object' && (v.isNode || v.isTexture || (Array.isArray(v) && v.some((x) => x?.isNode)))) Array.isArray(v) ? v.forEach(walk) : walk(v); }
    };
    walk(mat);
  };
  // detached until shown: then the shared rig's lights stand in its root with its values, and the scene it is in takes the
  // shared fog and its background, all handed back on hide()
  let shownIn: Scene | null = null;
  const me = {};
  const hide = () => {
    w.root.removeFromParent();
    const r = RIG;
    if (r && r.owner === me) { r.owner = null; for (const o of [r.hemi, r.amb, r.sun, r.sun.target]) if (o.parent === w.root) w.root.remove(o); }
    if (shownIn) { if (r && shownIn.fog === r.fog) shownIn.fog = null; if (shownIn.background === w.bg) shownIn.background = null; }
    shownIn = null;
  };
  const show = (scene: Scene) => {
    if (shownIn && shownIn !== scene) hide();
    scene.add(w.root);
    const r = rig();
    wear(w, r);
    if (w.light) w.root.add(r.hemi, r.amb, r.sun, r.sun.target);
    r.owner = me;
    scene.fog = w.fog ? r.fog : null; scene.background = w.bg ?? null; shownIn = scene;
  };
  const dispose = () => {
    hide();
    releaseDraws(w.root);   // the ink and shadow passes' draws, which no material dispose below reaches (toon.ts)
    const seen = new Set<unknown>(), texs = new Set<Texture>();
    w.root.traverse((o) => {
      const m = o as Mesh;
      (m.userData?.mask as { dispose(): void } | undefined)?.dispose();
      const g = m.geometry;
      // a cached pack's geometry is every arena's (perf-audit P12); a wrapper round it (wind.ts withWind) frees only its own
      // attributes, never the buffers it borrows
      if (g && !seen.has(g) && !g.userData.shared) {
        seen.add(g);
        for (const k of Object.keys(g.attributes)) if (isShared(g.attributes[k])) g.deleteAttribute(k);
        if (g.index && isShared(g.index)) g.setIndex(null);
        g.dispose();
      }
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const x of mats) if (!seen.has(x)) { seen.add(x); texturesOf(x as Material, texs); (x as Material).dispose(); }
    });
    for (const t of texs) if (!isShared(t)) t.dispose();
    // the sun, its shadow map and the fog are the shared rig's: they stay
  };
  const weather = weatherOf(w, me);
  // the react recipe (G3, game-feel 4.16): at most one every 0.5 s, round the hit, with the nearest standing cover in 6 m
  let reactT = 0, lastReact = -9;
  const react = (K: Kit, x: number, z: number, s: number) => {
    if (!o.react || reactT - lastReact < 0.5) return 0;
    lastReact = reactT;
    let near: ReactCtx['near'] = null, nd = 6;
    for (const c of w.cover) { if (!c.alive) continue; const d = Math.hypot(c.x - x, c.z - z) - c.r; if (d < nd) { nd = d; near = c; } }
    return o.react({ K, x, y: w.heightAt(x, z), z, s, near });
  };
  return {
    root: w.root, sun, half, soak: w.soak, dispose, show, hide, heightAt: w.heightAt, lensPad, lensPadIn: o.lensPadIn ?? lensPad, lensShell: o.lensShell, trainerSpot: o.trainerSpot,
    hudSeat: o.hudSeat ?? HUD_SEAT, events: w.events, react, weather: weather.state,
    update(dt, b, camPos, focus) {
      reactT += dt;
      weather.update(dt, b, !!shownIn);
      // wet: the sim's soak (Surf, Rain Dance's splash) or the rain itself
      w.soak.value += (Math.max(b.soakT > 0 ? Math.min(1, b.soakT / 1.5) : 0, weather.state.rain) - w.soak.value) * Math.min(1, dt * 3);
      for (const f of w.tick) f(dt, b, camPos, focus);
    },
  };
}

/** the weather the sim has now (its effective one: Cloud Nine / Air Lock clear it; hail is snow to the world) */
function simWeather(b: Battle): string {
  let w: string | undefined;
  try { w = (globalThis as unknown as { effWeather?: () => string }).effWeather?.(); } catch { /* the sim's B isn't this one */ }
  w = w ?? b.field?.weather ?? '';
  return w === 'hail' ? 'snow' : w;
}
const towards = (v: number, t: number, step: number) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));
const C_SLATE = new Color('#6c7a8e'), C_SLATE_SUN = new Color('#aab6c8'), C_SLATE_SKY = new Color('#7d8aa0'), C_WARM = new Color('#ffd49a');
const C_OCHRE = new Color('#c8964f'), C_ORANGE = new Color('#ff9a4a'), C_PALE = new Color('#dfe7f0'), C_SNOWSKY = new Color('#e6eefc');
const C_FLASH = new Color('#dfe8ff');

/* The weather in the world (G3, wow #14): each kind eases in and out over 2.5 s toward the sim's, by the light, the fog, the sky
   dome's overcast, the wind and the wet, all values on lights and uniforms (no shader is ever built for it). Rain: the sun at 35%
   and grey, a cooler sky light at 70%, the haze half as far and slate, the ground soaked, lightning every 6-14 s. Sun: the sun
   35% stronger and warmer (Battle3D lowers the bloom threshold). Sand: an ochre haze from 8 m to 45 m, an orange sun at 60%,
   the wind three times as strong. Snow: a pale haze, the sky light 10% up, and snow settling on the ground over 20 s. */
function weatherOf(w: World, me: object) {
  const state: Weather = { rain: 0, sun: 0, sand: 0, snow: 0, settled: 0, flash: 0 };
  // eased from the arena's own values (lights(), fog()), on the shared rig while this arena holds it (ArenaView.show)
  const L = w.light, F = w.fog;
  let bolt = rnd(2, 5), thunder = -1, idle = true;
  const tmp = new Color();
  return {
    state,
    update(dt: number, b: Battle, onScreen: boolean) {
      if (!onScreen) return;
      const want = simWeather(b), step = dt / 2.5;
      state.rain = towards(state.rain, want === 'rain' ? 1 : 0, step);
      state.sun = towards(state.sun, want === 'sun' ? 1 : 0, step);
      state.sand = towards(state.sand, want === 'sand' ? 1 : 0, step);
      state.snow = towards(state.snow, want === 'snow' ? 1 : 0, step);
      state.settled = towards(state.settled, state.snow > 0.5 ? 1 : 0, dt / (state.snow > 0.5 ? 20 : 4));
      // lightning: in a downpour, every 6-14 s a blue-white flash for 0.12 s, its thunder 0.6 s later
      state.flash = Math.max(0, state.flash - dt / 0.12);
      if (state.rain > 0.6 && dt > 0) {
        bolt -= dt;
        if (bolt <= 0) { bolt = rnd(6, 14); state.flash = 1; thunder = 0.6; }
      }
      if (thunder > 0 && (thunder -= dt) <= 0) {
        try { const A = (globalThis as unknown as { AUDIO?: { fx?: (s: string, o: object) => void } }).AUDIO; A?.fx?.('assets/sfx-move/thunder.mp3', { vol: 0.45, rate: 0.62 }); } catch { /* no audio */ }
      }
      const R = state.rain, S = state.sun, D = state.sand, N = state.snow;
      WIND.strength.value = 1 + 2 * D + 0.6 * R;
      const any = R + S + D + N + state.settled + state.flash > 0.001;
      if (!any && idle) return;
      idle = !any;
      const rg = RIG && RIG.owner === me ? RIG : null;
      if (rg && L) {
        const { sun, hemi } = rg;
        sun.intensity = L.sunI * (1 - 0.65 * R) * (1 + 0.35 * S) * (1 - 0.4 * D) * (1 - 0.15 * N) * (1 + 0.6 * state.flash);
        sun.color.copy(L.sun).lerp(C_SLATE_SUN, R * 0.6).lerp(C_WARM, S * 0.45).lerp(C_ORANGE, D * 0.65);
        hemi.intensity = L.hemi * (1 - 0.3 * R) * (1 + 0.1 * N) * (1 + 0.8 * state.flash);
        hemi.color.copy(L.sky).lerp(C_SLATE_SKY, R * 0.5).lerp(C_OCHRE, D * 0.4).lerp(C_SNOWSKY, N * 0.4).lerp(C_FLASH, state.flash * 0.6);
        hemi.groundColor.copy(L.ground).lerp(C_SLATE, R * 0.35).lerp(C_PALE, state.settled * 0.5);
      }
      if (rg && F) {
        const fogO = rg.fog;
        let near = F.near * (1 - 0.5 * R), far = F.far * (1 - 0.5 * R);
        near += (8 - near) * D; far += (45 - far) * D;
        near *= 1 - 0.4 * N; far *= 1 - 0.45 * N;
        fogO.near = near; fogO.far = Math.max(near + 5, far);
        fogO.color.copy(F.color).lerp(C_SLATE, R * 0.85).lerp(C_OCHRE, D * 0.9).lerp(C_PALE, N * 0.8);
        if (w.bg) w.bg.copy(fogO.color);
      }
      // the sky dome's overcast: slate, ochre, pale, or a faint warm glare for sun
      const a = Math.min(1, R * 0.8 + D * 0.85 + N * 0.6 + S * 0.12);
      if (a > 0.001) {
        tmp.setRGB(0, 0, 0);
        const add = (c: Color, k: number) => { tmp.r += c.r * k; tmp.g += c.g * k; tmp.b += c.b * k; };
        add(C_SLATE_SKY, R * 0.8); add(C_OCHRE, D * 0.85); add(C_SNOWSKY, N * 0.6); add(C_WARM, S * 0.12);
        const t = R * 0.8 + D * 0.85 + N * 0.6 + S * 0.12;
        w.sky.col.value.setRGB(tmp.r / t, tmp.g / t, tmp.b / t).lerp(C_FLASH, state.flash * 0.7);
      }
      w.sky.amt.value = Math.max(a, state.flash * 0.5);
      w.sky.snow.value = state.settled;
    },
  };
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** What a failed arena build falls back to (bug-audit B06): the sim's floor in plain colours, following its ground on the
 *  terrain arenas, its rocks as stone drums, its logs as beams, its puddles and tall grass, under a light grey haze. Nothing
 *  to download, so it can't fail the same way, and what you see is still what collides. */
export function buildFallbackArena(ar: any): ArenaView {
  const w = world(ar, 1);
  fog(w, '#b9c6d3', 80, 260);
  const sun = lights(w, { sky: '#c9d8ee', ground: '#9a8f7c', hemi: 1.5, sun: '#fff4e2', sunI: 2.2, dir: [-0.6, 0.9, 0.4] });
  const geo = new PlaneGeometry(160, 160, 160, 160); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, w.heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const floor = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const q = positionWorld.xz.abs().sub(vec2(w.HX, w.HZ));
  floor.colorNode = mix(hex('#a39b86'), hex('#7f8a6c'), smoothstep(-0.05, 0.05, max(q.x, q.y)));
  const ground = new Mesh(geo, floor); ground.receiveShadow = true; ground.name = 'terrain';
  w.root.add(ground);
  const stone = new MeshStandardNodeMaterial({ color: '#8d8a92', roughness: 0.9, metalness: 0 });
  solids(w, (_o, _x, _z, r) => {
    const g = new CylinderGeometry(r, r * 1.08, 1.6, 20); g.translate(0, 0.8, 0);
    return { obj: new Mesh(g, stone) };
  });
  const beam = new BoxGeometry(1, 0.7, 0.7), wood = new MeshStandardNodeMaterial({ color: '#7a5a40', roughness: 0.9, metalness: 0 });
  for (const prop of new Set<string>(w.obs.filter((o) => o.log).map((o) => o.prop))) chains(w, prop, beam, wood, w.heightAt);
  pools(w, (_q, d) => mix(hex('#3d7186'), hex('#78aebf'), d));
  tallGrass(w);
  const v = done(w, sun);
  v.fallback = true;
  return v;
}
