import { Vector3, type Object3D } from 'three/webgpu';
import table from '../data/move-origins.json';

/* Where each species' attacks leave the body, when that isn't the mouth: Blastoise's shell cannons, Lucario's palms,
   Pikachu's cheeks, Ampharos' tail orb. The table (data/move-origins.json, built by tools/src/origins/build.mjs from each
   GLB's real bone names) is per species id; this resolves one entry against a spawned model's own bones, so the point
   follows the animation. Pure: no scene state besides a per-model bone cache.

   Lookup order: move id -> type -> category -> default. First hit wins; no hit (or an entry with no bones: "use the mouth")
   returns null and the caller keeps findMouth()'s anchor.

   Anchor: { bones, alt?, offset?, dir?, axis?, note? }
     bones  node names in that species' GLB (as written in the file; three's name sanitising is applied to both sides)
     alt    shots alternate through `bones` (Blastoise's two cannons); else the point is the middle of all of them
     offsets  the same, one per entry of bones (cheeks: the same Head bone twice, left and right patch)
     offset a point in the bone's own local space (three: native model units, rig scale applies) - the bone's origin is
            often a joint, not the cannon mouth / palm / cheek patch, so this walks to it
     dir    "bone": the shot leaves along the bone's own `axis` (default +Z) instead of the aim direction
     axis   local direction for dir "bone" */
export interface OriginAnchor { bones: string[]; alt?: boolean; offset?: [number, number, number]; offsets?: [number, number, number][]; dir?: 'forward' | 'bone'; axis?: [number, number, number]; note?: string }
export interface OriginEntry { default?: OriginAnchor; type?: Record<string, OriginAnchor>; move?: Record<string, OriginAnchor>; category?: Record<string, OriginAnchor> }
export interface OriginMove { id: string; type?: string; category?: string }

const TABLE = table as unknown as Record<string, OriginEntry>;
const sanitize = (n: string) => n.replace(/\s/g, '_').replace(/[[\].:/]/g, '');

const tmp = new Vector3();
const cache = new WeakMap<Object3D, Map<string, Object3D | null>>();

/** a node by name on this model (cached; the model's exact name, else its sanitised or case-insensitive twin) */
function node(model: Object3D, name: string): Object3D | null {
  let m = cache.get(model);
  if (!m) { m = new Map(); cache.set(model, m); }
  let o = m.get(name);
  if (o !== undefined) return o;
  const want = sanitize(name).toLowerCase();
  let hit: Object3D | null = null, loose: Object3D | null = null;
  model.traverse((c) => {
    if (hit) return;
    if (c.name === name || c.name === sanitize(name)) hit = c;
    else if (!loose && c.name.toLowerCase() === want) loose = c;
  });
  o = hit ?? loose;
  m.set(name, o);
  return o;
}

/** the table entry for this move on this species, else null */
export function originFor(speciesId: string, move: OriginMove): OriginAnchor | null {
  const e = TABLE[speciesId];
  if (!e) return null;
  const a = e.move?.[move.id] ?? (move.type ? e.type?.[move.type] : undefined) ?? (move.category ? e.category?.[move.category] : undefined) ?? e.default;
  return a && a.bones.length ? a : null;
}

/** the bones of an anchor present on this model, in table order, with their index in the table's list */
function present(model: Object3D, a: OriginAnchor) {
  const out: { o: Object3D; i: number }[] = [];
  a.bones.forEach((n, i) => { const o = node(model, n); if (o) out.push({ o, i }); });
  return out;
}

/** Where this shot leaves the body, in world space (`out`), or null to use the mouth. `shot` counts the attack's shots
 *  (0, 1, 2...) so `alt` anchors alternate. The model's matrices should be current (the animation has run). */
export function resolveOrigin(model: Object3D, speciesId: string, move: OriginMove, shot: number, out: Vector3): Vector3 | null {
  const a = originFor(speciesId, move);
  if (!a) return null;
  const bones = present(model, a);
  if (!bones.length) return null;
  const one = a.alt ? [bones[((shot % bones.length) + bones.length) % bones.length]] : bones;
  out.set(0, 0, 0);
  for (const { o: b, i } of one) {
    const off = a.offsets?.[i] ?? a.offset;
    b.updateWorldMatrix(true, false);
    tmp.set(off?.[0] ?? 0, off?.[1] ?? 0, off?.[2] ?? 0).applyMatrix4(b.matrixWorld);
    out.add(tmp);
  }
  return out.divideScalar(one.length);
}

/** Every point of the anchor (alternating ones too), in world space, into `outs`; returns how many. Lasers fire from all of
 *  them at once: Blastoise's two cannons each pour a stream that merges into the one beam (vfx feeders). */
export function resolveOrigins(model: Object3D, speciesId: string, move: OriginMove, outs: Vector3[]): number {
  const a = originFor(speciesId, move);
  if (!a) return 0;
  let n = 0;
  for (const { o: b, i } of present(model, a)) {
    if (n >= outs.length) break;
    const off = a.offsets?.[i] ?? a.offset;
    b.updateWorldMatrix(true, false);
    outs[n++].set(off?.[0] ?? 0, off?.[1] ?? 0, off?.[2] ?? 0).applyMatrix4(b.matrixWorld);
  }
  return n;
}

/** The direction this shot leaves in, when the anchor asks for the bone's own axis (dir "bone"); null = the aim direction. */
export function originDir(model: Object3D, speciesId: string, move: OriginMove, shot: number, out: Vector3): Vector3 | null {
  const a = originFor(speciesId, move);
  if (!a || a.dir !== 'bone') return null;
  const bones = present(model, a);
  if (!bones.length) return null;
  const b = (a.alt ? bones[((shot % bones.length) + bones.length) % bones.length] : bones[0]).o;
  b.updateWorldMatrix(true, false);
  out.set(a.axis?.[0] ?? 0, a.axis?.[1] ?? 0, a.axis?.[2] ?? 1).transformDirection(b.matrixWorld);
  return out;
}
