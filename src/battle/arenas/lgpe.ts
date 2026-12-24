import { Box3, Color, Group, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Vector3, type Material } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { toonifyProp } from '../../engine/toon';
import { quiet, withTimeout } from '../../engine/timeout';
import { done, fog, hex, lights, ownCopy, particles, pools, skyDome, solids, tallGrass, world, type ArenaOpts, type ArenaView, type Made, type World } from './kit';
import type { Node } from 'three/webgpu';
import type { Prop } from '../../world/props';

/* Shared builder for the arenas cut from the Let's Go map rips (tools/build-maps.mjs): public/world/maps/<id>.glb holds the
   cropped, scaled and merged map (floor + shell, node "map") and a few `prop_*` templates cut from the same map. The map is
   a 60 x 44 m floor with the origin at its centre; everything that stood on the floor was removed, and the sim's obstacles
   are drawn from the templates instead, so what you see is what collides. Terrain arenas (Victory Road) keep their ledges,
   plateaus and ramps: the sim's ground is baked from this very map (tools/make-arena.mjs), and props, pools and grass stand
   on it (w.heightAt). Each arena file supplies the grade. */

export interface Tpl { obj: Object3D; box: Box3; foot: number }

export interface LgpeOpts {
  id: string; seed: number;
  fog: { color: string; near: number; far: number };
  light: Parameters<typeof lights>[1];
  /** colour of the void above the map and under it (the sim's wall band shows the map; beyond it the sky dome) */
  sky: (dir: Node<'vec3'>, elev: Node<'float'>, haze: Node<'vec3'>) => Node<'vec3'>;
  /** the colour a hole in the map's floor shows (the rips have none under the walls) */
  under: string;
  /** per-material grade: multiply tint, roughness */
  tint?: (name: string) => string | undefined;
  /** which template a sim obstacle becomes */
  make: (o: any, r: number, tpl: (name: string, r: number, k?: number) => Object3D, w: World) => Made | null;
  grass: { lo: string; mid: string; hi: string };
  pool: Parameters<typeof pools>[1];
  poolOpts?: Parameters<typeof pools>[2];
  extra?: (w: World, map: Object3D) => void;
  /** the trainers' spot and the lens's reach (kit.ts ArenaOpts): the rips' walls and floor edges sit at the court's edge */
  view?: ArenaOpts;
}

const BASE = import.meta.env.BASE_URL;

export async function loadMap(id: string) {
  // a stall rejects (each chunk that arrives restarts the clock) into the plain fallback floor (bug-audit B06)
  const url = `${BASE}world/maps/${id}.glb`;
  const gltf = await withTimeout((kick) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, kick), 30000, url);
  const map = gltf.scene.children.find((c) => c.name === 'map')!;
  const tpls = new Map<string, Tpl>();
  for (const c of [...gltf.scene.children]) {
    if (!c.name.startsWith('prop_')) continue;
    const box = new Box3().setFromObject(c), ctr = box.getCenter(new Vector3());
    c.position.set(-ctr.x, -box.min.y, -ctr.z);                       // pivot: footprint centre at the base, so instances rotate in place
    const holder = new Group(); holder.add(c); holder.updateMatrixWorld(true);
    box.setFromObject(holder);
    tpls.set(c.name.replace('prop_', ''), { obj: holder, box, foot: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) });
  }
  return { map, tpls };
}

export async function buildLgpe(ar: any, o: LgpeOpts): Promise<ArenaView> {
  const mapP = quiet(loadMap(o.id));   // the download starts first (perf-audit P5)
  const w = world(ar, o.seed);
  const { root } = w;
  const haze = fog(w, o.fog.color, o.fog.near, o.fog.far);
  const sun = lights(w, o.light);
  skyDome(w, (dir, elev) => o.sky(dir, elev, hex(o.fog.color) as unknown as Node<'vec3'>));
  void haze;

  const { map, tpls } = await mapP;
  // the map keeps the glTF materials (lit like the terrain); grade them, never share a tint between materials
  map.traverse((c) => {
    const m = c as Mesh; if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    const mat = m.material as MeshStandardMaterial;
    mat.metalness = 0; mat.roughness = Math.max(mat.roughness ?? 1, 0.9); mat.side = 2;
    const t = o.tint?.(mat.name); if (t) mat.color.multiply(new Color(t));
    if (mat.map) mat.map.anisotropy = 4;
  });
  root.add(map);

  // under the map: the rips have no floor beneath the walls and partitions
  const under = new Mesh(new PlaneGeometry(400, 400), new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }));
  (under.material as MeshStandardNodeMaterial).colorNode = hex(o.under);
  under.rotation.x = -Math.PI / 2; under.position.y = -0.04; under.receiveShadow = true; under.name = 'underlay';
  root.add(under);

  const fit = (name: string, r: number, k = 1) => {
    const t = tpls.get(name)!;
    const obj = t.obj.clone(true);
    const s = (r * 2 * k) / t.foot;
    obj.scale.setScalar(s);
    return obj;
  };
  solids(w, (ob, _x, _z, r) => {
    const made = o.make(ob, r, (name, rr, k) => { const g = new Group(); const inner = fit(name, rr, k); g.add(inner); return g; }, w);
    if (!made) return null;
    // own materials per obstacle (hit flash), toon-shaded so the outline pass inks them
    toonifyProp(made.obj);
    made.obj.rotation.y = w.R() * Math.PI * 2;
    return made;
  });

  pools(w, o.pool, o.poolOpts ?? { rough: 0.15, y: 0.05, extra: 0.2, opacity: 0.92 });
  tallGrass(w, o.grass);
  o.extra?.(w, map);
  return done(w, sun, o.view);
}

export { ownCopy, particles, hex };
export type { Prop, Material };
