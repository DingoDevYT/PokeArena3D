import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three/webgpu';
import type { AvatarIndex, HatClip } from './types';

/* How the parts a look wears sit together (Phase 1.2 / 1.4), from the data tools/build-avatar.mjs measured:
   - hide: the body triangles a worn garment covers leave the body's index (index.occl);
   - layers: where two worn layers overlap, the inner one's points move in toward the body's axis under the outer one
     (index.fit, 'outer|inner'); the body is the inner layer of every garment;
   - hats: hair under a hat's crown is pulled in toward the head's centre until it sits inside the crown (index.hats).
   Everything here is in the bind pose (metres), so it holds as the skeleton moves. The axis a point moves toward is the
   build's own (axisFor in build-avatar.mjs): its upper arm, its leg at its own height, else the spine. */

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** sparse moves per primitive: vertex index -> metres in */
export type Moves = { idx: Uint16Array; off: Float32Array }[];
const movesCache = new Map<string, Moves>();
export function movesOf(ix: AvatarIndex, key: string): Moves | null {
  const s = ix.fit[key]; if (!s) return null;
  let m = movesCache.get(key);
  if (!m) {
    const b = b64(s); m = [];
    for (let o = 0; o < b.length;) {
      const n = b[o] | (b[o + 1] << 8); o += 2;
      const idx = new Uint16Array(n), off = new Float32Array(n);
      for (let k = 0; k < n; k++, o += 3) { idx[k] = b[o] | (b[o + 1] << 8); off[k] = b[o + 2] * 0.00025; }
      m.push({ idx, off });
    }
    movesCache.set(key, m);
  }
  return m;
}

const occlCache = new Map<string, Uint8Array>();
/** the body triangles a garment hides on a body type (bitset) */
export function hidesOf(ix: AvatarIndex, mesh: string, body: 'm' | 'f'): Uint8Array | null {
  const s = ix.occl[mesh]?.[body]; if (!s) return null;
  const k = `${mesh}|${body}`; let b = occlCache.get(k);
  if (!b) occlCache.set(k, (b = b64(s)));
  return b;
}

/** Write the index without the hidden triangles into `out` (the same length as base); returns how many indices it
 *  wrote (the geometry's draw range). */
export function visibleIndex(base: ArrayLike<number>, hidden: Uint8Array[], out: { [i: number]: number }): number {
  const n = base.length / 3;
  let k = 0;
  for (let t = 0; t < n; t++) {
    let h = false;
    for (const b of hidden) if (b[t >> 3] & (1 << (t & 7))) { h = true; break; }
    if (h) continue;
    out[k++] = base[t * 3]; out[k++] = base[t * 3 + 1]; out[k++] = base[t * 3 + 2];
  }
  return k;
}
/** the index a geometry draws (its draw range of the index buffer) */
export function drawnIndex(geo: BufferGeometry): ArrayLike<number> | null {
  const ix = geo.index; if (!ix) return null;
  const a = ix.array as Uint16Array | Uint32Array, s = geo.drawRange.start, c = Math.min(a.length - s, geo.drawRange.count);
  return s === 0 && c >= a.length ? a : a.subarray(s, s + c);
}

/** the rig's rest positions, and the axes every move points toward */
export class Axes {
  private J = new Map<string, Vector3>();
  readonly headC: Vector3;
  constructor(ix: AvatarIndex) {
    const W: Matrix4[] = [];
    ix.rig.joints.forEach((j, i) => {
      const l = new Matrix4().compose(new Vector3(...j.t), new Quaternion(...j.r), new Vector3(1, 1, 1));
      W[i] = j.p < 0 ? l : new Matrix4().multiplyMatrices(W[j.p], l);
      this.J.set(j.n, new Vector3().setFromMatrixPosition(W[i]));
    });
    this.headC = new Vector3(...ix.headC);
  }
  j(n: string) { return this.J.get(n)!; }
  private near(p: Vector3, pts: Vector3[], out: Vector3) {
    let bd = Infinity; const ab = new Vector3(), q = new Vector3();
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1]; ab.subVectors(b, a);
      const t = Math.max(0, Math.min(1, new Vector3().subVectors(p, a).dot(ab) / ab.lengthSq()));
      q.copy(a).addScaledVector(ab, t);
      const d = q.distanceTo(p); if (d < bd) { bd = d; out.copy(q); }
    }
    return out;
  }
  private spine?: Vector3[];
  /** the point a body or garment point moves toward (its strongest joint decides which axis) */
  axis(p: Vector3, joint: string, out = new Vector3()) {
    const larm = this.j('LArm').x;
    if (/Arm|Hand|Finger/.test(joint) && Math.abs(p.x) > larm * 0.9) return this.near(p, (p.x >= 0 ? ['LArm', 'LForeArm', 'LHand'] : ['RArm', 'RForeArm', 'RHand']).map((n) => this.j(n)), out);
    // the crotch (below the hip joint, between the legs) moves up toward the hip joint, as the builder's isCrotch
    const h = this.j('Hips');
    if (p.y < h.y - 0.03 && Math.abs(p.x) < 0.035 && Math.abs(p.z - h.z) < 0.05) return out.set(0, h.y, h.z);
    if (/Thigh|Leg|Foot|Toe/.test(joint) && p.y < this.j('Hips').y - 0.04) {
      const L = (p.x >= 0 ? ['LThigh', 'LLeg', 'LFoot'] : ['RThigh', 'RLeg', 'RFoot']).map((n) => this.j(n));
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1];
        if (p.y <= a.y && p.y >= b.y) { const t = (a.y - p.y) / (a.y - b.y); return out.set(a.x + (b.x - a.x) * t, p.y, a.z + (b.z - a.z) * t); }
      }
      const e = p.y > L[0].y ? L[0] : L[L.length - 1];
      return out.set(e.x, p.y, e.z);
    }
    // the spine, carried straight down below the hips (a point under the hip joint is cast level), as the builder's
    this.spine ??= [new Vector3(0, -1, this.j('Hips').z), ...['Hips', 'Spine1', 'Spine2', 'Spine3', 'Neck', 'Head'].map((n) => { const v = this.j(n); return new Vector3(0, v.y, v.z); })];
    return this.near(p, this.spine, out);
  }
}

/** The base body's move direction per vertex: inward along its welded normal (the normals of every copy of a position
 *  summed, as the builder's B.weld.n), so every copy of a point moves alike and no seam opens. Cached per geometry. */
const inwardCache = new WeakMap<BufferGeometry, Float32Array>();
export function inwardOf(geo: BufferGeometry): Float32Array {
  let d = inwardCache.get(geo);
  if (d) return d;
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), cnt = p.count;
  d = new Float32Array(cnt * 3);
  const sum = new Map<string, number[]>(), key = (i: number) => `${Math.round(p.getX(i) * 1e6)},${Math.round(p.getY(i) * 1e6)},${Math.round(p.getZ(i) * 1e6)}`;
  for (let i = 0; i < cnt; i++) { const k = key(i); let s = sum.get(k); if (!s) sum.set(k, (s = [0, 0, 0])); s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); }
  for (let i = 0; i < cnt; i++) { const s = sum.get(key(i))!, l = Math.hypot(s[0], s[1], s[2]) || 1; d[i * 3] = -s[0] / l; d[i * 3 + 1] = -s[1] / l; d[i * 3 + 2] = -s[2] / l; }
  inwardCache.set(geo, d);
  return d;
}
/** Apply the body's moves: each listed point goes in along its welded normal by the largest move any worn garment
 *  asks of it. */
export function applyAlong(pos: Float32Array, moves: { idx: Uint16Array; off: Float32Array }[], inward: Float32Array) {
  const best = new Map<number, number>();
  for (const m of moves) for (let k = 0; k < m.idx.length; k++) { const i = m.idx[k]; if ((best.get(i) ?? 0) < m.off[k]) best.set(i, m.off[k]); }
  for (const [i, o] of best) { pos[i * 3] += inward[i * 3] * o; pos[i * 3 + 1] += inward[i * 3 + 1] * o; pos[i * 3 + 2] += inward[i * 3 + 2] * o; }
  return best.size;
}

/** Apply moves to a copy of a primitive's bind positions: each listed point slides toward its axis by the largest move
 *  any outer layer asks of it. jointOf(i): the name of the vertex's strongest joint. */
export function applyMoves(pos: Float32Array, moves: { idx: Uint16Array; off: Float32Array }[], jointOf: (i: number) => string, axes: Axes) {
  const best = new Map<number, number>();
  for (const m of moves) for (let k = 0; k < m.idx.length; k++) { const i = m.idx[k]; if ((best.get(i) ?? 0) < m.off[k]) best.set(i, m.off[k]); }
  const p = new Vector3(), a = new Vector3();
  for (const [i, o] of best) {
    p.fromArray(pos, i * 3); axes.axis(p, jointOf(i), a);
    const d = p.distanceTo(a); if (d < 1e-4) continue;
    const k = Math.max(0, d - o) / d;
    p.sub(a).multiplyScalar(k).add(a); p.toArray(pos, i * 3);
  }
  return best.size;
}

/** A hair primitive's chains (the strands that bring their own bones: a ponytail, a side tail, long locks): each
 *  vertex's chain (by its strongest joint; -1 for the head-borne hair) and each chain's root in the bind pose. */
export interface HairChains { of: Int16Array; roots: Vector3[] }
const chainCache = new WeakMap<object, HairChains[]>();
export function hairChains(prep: { prims: { strong: Uint16Array }[]; joints: { name: string; parent: string | null; ibm: Matrix4 }[] }, prim: number, isRig: (n: string) => boolean): HairChains {
  let all = chainCache.get(prep);
  if (!all) chainCache.set(prep, (all = []));
  if (all[prim]) return all[prim];
  const J = prep.joints, byName = new Map(J.map((j, i) => [j.name, i]));
  // each part bone's root: the bone of its chain that hangs straight from a rig joint
  const rootOf = J.map((j) => { if (isRig(j.name)) return -1; let a = j; while (a.parent && !isRig(a.parent) && byName.has(a.parent)) a = J[byName.get(a.parent)!]; return byName.get(a.name)!; });
  const ids = [...new Set(rootOf.filter((x) => x >= 0))];
  const roots = ids.map((r) => new Vector3().setFromMatrixPosition(J[r].ibm.clone().invert()));
  const strong = prep.prims[prim].strong, of = new Int16Array(strong.length);
  for (let i = 0; i < strong.length; i++) { const r = rootOf[strong[i]] ?? -1; of[i] = r >= 0 ? ids.indexOf(r) : -1; }
  return (all[prim] = { of, roots });
}

/**
 * Hair under a hat's crown. From the head's centre the clip map gives the crown's inside in every direction (1 mm
 * steps; 0 where the hat isn't, under the rim and through a back opening). Hair the crown covers is pulled in to 3 mm
 * inside it, the crown's edge blending over a cell so hair below the rim is left alone. A chain of strands that would
 * have to pass through the crown's wall to get out (a side ponytail under a cap: some of it more than 2.5 cm outside a
 * covered direction) is folded away into its root under the crown instead: pulled in radially it would only thin into a
 * spike poking out by the rim. Strands leaving through an opening or from under the rim keep their shape.
 */
export function clipHair(pos: Float32Array, clip: HatClip, headC: Vector3, chains?: HairChains) {
  const r = clipMap(clip), p = new Vector3(), n = pos.length / 3;
  const dd = new Float32Array(n), RR = new Float32Array(n), cv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.fromArray(pos, i * 3).sub(headC);
    const d = p.length(); dd[i] = d; if (d < 1e-4) continue;
    const el = (Math.asin(Math.max(-1, Math.min(1, p.y / d))) * 180) / Math.PI, az = ((Math.atan2(p.x, p.z) * 180) / Math.PI + 360) % 360;
    const fi = (el - clip.el0) / clip.step, fj = az / clip.step;
    if (fi < 0 || fi > clip.rows - 1) continue;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), ti = fi - i0, tj = fj - j0;
    // the covered corners' radius, and how much of the cell the crown covers
    let rs = 0, ws = 0, cov = 0;
    for (const [di, dj, w] of [[0, 0, (1 - ti) * (1 - tj)], [1, 0, ti * (1 - tj)], [0, 1, (1 - ti) * tj], [1, 1, ti * tj]] as const) {
      const ii = Math.min(clip.rows - 1, i0 + di), jj = (j0 + dj) % clip.cols, v = r[ii * clip.cols + jj];
      if (v) { rs += v * w; ws += w; cov += w; }
    }
    if (!ws) continue;
    RR[i] = rs / ws / 1000 - 0.003; cv[i] = cov;
  }
  // the chains that would pierce the crown
  const fold = new Set<number>();
  if (chains) {
    const out = new Float32Array(chains.roots.length);
    for (let i = 0; i < n; i++) { const c = chains.of[i]; if (c >= 0 && cv[i] > 0.5) out[c] = Math.max(out[c], dd[i] - RR[i]); }
    out.forEach((o, c) => { if (o > 0.025) fold.add(c); });
  }
  let moved = 0;
  for (let i = 0; i < n; i++) {
    const c = chains ? chains.of[i] : -1;
    if (c >= 0 && fold.has(c)) { chains!.roots[c].toArray(pos, i * 3); moved++; continue; }
    const d = dd[i], R = RR[i];
    if (!cv[i] || d < 1e-4 || d <= R) continue;
    const nd = d + (Math.max(R, 0.02) - d) * cv[i];
    p.fromArray(pos, i * 3).sub(headC).multiplyScalar(nd / d).add(headC); p.toArray(pos, i * 3); moved++;
  }
  return moved;
}
/** A face's scalp cap under the worn hair or hat: every cap vertex (from `from` on) that lies outside the map's
 *  surface less `margin` (seen from the head's centre) moves in onto it; where the map has nothing (no hair that way) the
 *  cap keeps its shape and shows as skin. */
export function pullUnder(pos: Float32Array, from: number, clip: HatClip, headC: Vector3, margin: number) {
  const r = clipMap(clip), p = new Vector3();
  let moved = 0;
  for (let i = from; i < pos.length / 3; i++) {
    p.fromArray(pos, i * 3).sub(headC);
    const d = p.length(); if (d < 1e-4) continue;
    const el = (Math.asin(Math.max(-1, Math.min(1, p.y / d))) * 180) / Math.PI, az = ((Math.atan2(p.x, p.z) * 180) / Math.PI + 360) % 360;
    const fi = (el - clip.el0) / clip.step, fj = az / clip.step;
    if (fi < 0 || fi > clip.rows - 1) continue;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), ti = fi - i0, tj = fj - j0;
    // the nearest surface among the cell's covered corners (a strand's edge must not let the cap slip out between them)
    let R = Infinity;
    for (const [di, dj, w] of [[0, 0, (1 - ti) * (1 - tj)], [1, 0, ti * (1 - tj)], [0, 1, (1 - ti) * tj], [1, 1, ti * tj]] as const) {
      const v = r[Math.min(clip.rows - 1, i0 + di) * clip.cols + ((j0 + dj) % clip.cols)];
      if (v && w > 0.02) R = Math.min(R, v / 1000);
    }
    if (!Number.isFinite(R)) continue;
    const lim = Math.max(0.02, R - margin);
    if (d <= lim) continue;
    p.multiplyScalar(lim / d).add(headC); p.toArray(pos, i * 3); moved++;
  }
  return moved;
}
const clipCache = new WeakMap<HatClip, Uint8Array>();
const clipMap = (c: HatClip) => { let r = clipCache.get(c); if (!r) clipCache.set(c, (r = b64(c.r))); return r; };
