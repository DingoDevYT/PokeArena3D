import { Vector3, type SkinnedMesh } from 'three/webgpu';
import type { AvatarBody } from './assemble';
import { drawnIndex } from './fit';
import type { Slot } from './types';

/* QA for lab.html?avatar (Phase 1 "done when"): with a look worn and posed, skin every drawn vertex on the CPU and ask
   - body through clothes: a drawn body point with a worn garment's outside surface just inside it (the garment passes
     under the skin there), deeper than 2 mm;
   - holes: a hidden body triangle that a camera could see (the garment that hid it moved away: you'd see into the body);
     holesOpen counts those of them with no garment surface facing that camera just behind (within 3 cm): where the
     builder hid skin it couldn't pull in under a garment (a hand in a tight glove), the glove shows there, not a hole;
   - layers: a point of an inner garment with the outer one's outside surface just inside it, deeper than 2 mm.
   Each counts only where a camera round the trainer sees it: from 10 deg below to 60 deg above, every 30 deg round (the
   turntable and the battle cameras); a crotch seen only from straight below, or a fold inside the pelvis, doesn't.
   Ray casts run over a small BVH (the same scheme as tools/avatar/geom.mjs). */

export class RayMesh {
  readonly T: Float32Array;
  private nodes: { b: number[]; l: number; r: number; s: number; c: number }[] = [];
  private order: Uint32Array;
  constructor(T: Float32Array) {
    this.T = T;
    const n = T.length / 9, cen = new Float32Array(n * 3), bb = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let k = 0; k < 3; k++) { const o = i * 9 + k * 3, x = T[o], y = T[o + 1], z = T[o + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      bb.set([x0, y0, z0, x1, y1, z1], i * 6); cen.set([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], i * 3);
    }
    this.order = new Uint32Array(n); for (let i = 0; i < n; i++) this.order[i] = i;
    const build = (s: number, e: number): number => {
      const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let k = s; k < e; k++) { const i = this.order[k]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], bb[i * 6 + a]); b[a + 3] = Math.max(b[a + 3], bb[i * 6 + a + 3]); cb[a] = Math.min(cb[a], cen[i * 3 + a]); cb[a + 3] = Math.max(cb[a + 3], cen[i * 3 + a]); } }
      const id = this.nodes.length; this.nodes.push({ b, l: -1, r: -1, s, c: e - s });
      if (e - s <= 6) return id;
      let ax = 0; const ex = [cb[3] - cb[0], cb[4] - cb[1], cb[5] - cb[2]]; if (ex[1] > ex[ax]) ax = 1; if (ex[2] > ex[ax]) ax = 2;
      if (ex[ax] < 1e-9) return id;
      const mid = (cb[ax] + cb[ax + 3]) / 2; let i = s, j = e - 1;
      while (i <= j) { if (cen[this.order[i] * 3 + ax] < mid) i++; else { const t = this.order[i]; this.order[i] = this.order[j]; this.order[j] = t; j--; } }
      if (i === s || i === e) i = (s + e) >> 1;
      this.nodes[id].l = build(s, i); this.nodes[id].r = build(i, e); this.nodes[id].c = 0;
      return id;
    };
    if (n) build(0, n);
  }
  /** nearest hit with tmin < t < tmax: t and which side (front: det > 0) */
  cast(o: number[], d: number[], tmin: number, tmax: number): { t: number; front: boolean } | null {
    if (!this.nodes.length) return null;
    const T = this.T, inv = [1 / d[0], 1 / d[1], 1 / d[2]], st = [0];
    let best: { t: number; front: boolean } | null = null;
    while (st.length) {
      const nd = this.nodes[st.pop()!], b = nd.b;
      let t0 = 0, t1 = tmax, ok = true;
      for (let a = 0; a < 3; a++) { let ta = (b[a] - o[a]) * inv[a], tb = (b[a + 3] - o[a]) * inv[a]; if (ta > tb) { const x = ta; ta = tb; tb = x; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1 + 1e-9) { ok = false; break; } }
      if (!ok) continue;
      if (!nd.c) { st.push(nd.l, nd.r); continue; }
      for (let k = nd.s; k < nd.s + nd.c; k++) {
        const i = this.order[k] * 9;
        const e1x = T[i + 3] - T[i], e1y = T[i + 4] - T[i + 1], e1z = T[i + 5] - T[i + 2], e2x = T[i + 6] - T[i], e2y = T[i + 7] - T[i + 1], e2z = T[i + 8] - T[i + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const id = 1 / det, tx = o[0] - T[i], ty = o[1] - T[i + 1], tz = o[2] - T[i + 2], u = (tx * px + ty * py + tz * pz) * id;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * id;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * id;
        if (t > tmin && t < tmax && (!best || t < best.t)) { best = { t, front: det > 0 }; tmax = t; }
      }
    }
    return best;
  }
}

/** a drawn mesh skinned on the CPU: posed positions and normals, its index */
interface Posed { pos: Float32Array; nor: Float32Array; idx: ArrayLike<number> }
function skin(sm: SkinnedMesh): Posed {
  const geo = sm.geometry, p = geo.getAttribute('position'), n = p.count, pos = new Float32Array(n * 3), v = new Vector3();
  sm.updateMatrixWorld(true);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i); sm.applyBoneTransform(i, v); v.applyMatrix4(sm.matrixWorld); v.toArray(pos, i * 3); }
  const idx = drawnIndex(geo) ?? Uint32Array.from({ length: n }, (_, i) => i);
  // area-weighted normals of the posed surface, welded by position (UV seams don't split a normal)
  const nor = new Float32Array(n * 3), key = new Map<string, number[]>();
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`; let a = key.get(k); if (!a) key.set(k, (a = [])); a.push(i); }
  const base = (sm.userData.baseIndex as ArrayLike<number> | undefined) ?? idx;   // hidden triangles still shape the normals
  for (let t = 0; t < base.length; t += 3) {
    const a = base[t] * 3, b = base[t + 1] * 3, c = base[t + 2] * 3;
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    for (const j of [a, b, c]) { nor[j] += cx; nor[j + 1] += cy; nor[j + 2] += cz; }
  }
  for (const a of key.values()) { let x = 0, y = 0, z = 0; for (const i of a) { x += nor[i * 3]; y += nor[i * 3 + 1]; z += nor[i * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; for (const i of a) { nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l; } }
  return { pos, nor, idx };
}
const trisOf = (ps: Posed[]) => { let n = 0; for (const p of ps) n += p.idx.length; const T = new Float32Array(n * 3); let o = 0; for (const p of ps) for (let i = 0; i < p.idx.length; i++) { const v = p.idx[i] * 3; T[o++] = p.pos[v]; T[o++] = p.pos[v + 1]; T[o++] = p.pos[v + 2]; } return T; };

const CAMS: number[][] = [];
for (const el of [-10, 12, 35, 60]) for (let az = 0; az < 360; az += 30) { const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180; CAMS.push([Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]); }
/** a point a camera round the trainer can see (a ray toward it that the point's surface faces leaves unblocked) */
function seen(all: RayMesh, p: number[], n: number[]) {
  for (const d of CAMS) { if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0.15) continue; if (!all.cast([p[0] + d[0] * 1e-3, p[1] + d[1] * 1e-3, p[2] + d[2] * 1e-3], d, 0, 4)) return true; }
  return false;
}
/** seen by a camera that, looking through the point, meets no garment surface facing it within 3 cm behind it */
function seenOpen(all: RayMesh, cloth: RayMesh | null, p: number[], n: number[]) {
  for (const d of CAMS) {
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0.15) continue;
    if (all.cast([p[0] + d[0] * 1e-3, p[1] + d[1] * 1e-3, p[2] + d[2] * 1e-3], d, 0, 4)) continue;
    const h = cloth?.cast(p, [-d[0], -d[1], -d[2]], 0, 0.03);
    if (!h || !h.front) return true;
  }
  return false;
}

/** where: the first few findings in words; pts: every body point through a garment (world metres) */
export interface Check { bodyOut: number; bodyOutMax: number; holes: number; holesOpen: number; layerOut: number; layerOutMax: number; where: string[]; pts: number[][] }

/** Check a posed trainer. Depths in metres. */
export function check(av: AvatarBody, minDepth = 0.002): Check {
  av.skeleton.update();
  const posed = new Map<Slot, Posed[]>();
  for (const s of ['body', 'top', 'bottom', 'shoes', 'hair', 'bag', 'hat', 'face'] as Slot[]) posed.set(s, av.meshesOf(s).map(skin));
  const ray = new Map<Slot, RayMesh>();
  for (const [s, ps] of posed) if (ps.length) ray.set(s, new RayMesh(trisOf(ps)));
  const out: Check = { bodyOut: 0, bodyOutMax: 0, holes: 0, holesOpen: 0, layerOut: 0, layerOutMax: 0, where: [], pts: [] };
  // everything drawn (the face too: it hides the neck's top)
  const all = new RayMesh(trisOf([...posed.values()].flat()));
  const body = posed.get('body')?.[0];
  const garments = (['top', 'bottom', 'shoes'] as Slot[]).filter((s) => ray.has(s));
  const cloth = garments.length ? new RayMesh(trisOf(garments.flatMap((g) => posed.get(g)!))) : null;
  if (body) {
    // body through clothes: a drawn body point with a garment's outside face just behind it
    const drawn = new Uint8Array(body.pos.length / 3);
    for (let i = 0; i < body.idx.length; i++) drawn[body.idx[i]] = 1;
    for (let i = 0; i < drawn.length; i++) {
      if (!drawn[i]) continue;
      const o = [body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]], d = [-body.nor[i * 3], -body.nor[i * 3 + 1], -body.nor[i * 3 + 2]];
      for (const g of garments) {
        const h = ray.get(g)!.cast(o, d, 1e-5, 0.012);
        if (h && h.front && h.t > minDepth && seen(all, o, [-d[0], -d[1], -d[2]])) { out.bodyOut++; out.bodyOutMax = Math.max(out.bodyOutMax, h.t); out.pts.push(o); if (out.where.length < 6) out.where.push(`body through ${g} at ${o.map((x) => x.toFixed(3)).join(',')}`); break; }
      }
    }
    // holes: a hidden body triangle with nothing in front of it
    const full = av.meshesOf('body')[0];
    const baseIdx = (full.userData.baseIndex as ArrayLike<number> | undefined);
    if (baseIdx) {
      const vis = new Set<string>();
      for (let t = 0; t < body.idx.length; t += 3) vis.add(`${body.idx[t]},${body.idx[t + 1]},${body.idx[t + 2]}`);
      for (let t = 0; t < baseIdx.length; t += 3) {
        const a = baseIdx[t], b = baseIdx[t + 1], c = baseIdx[t + 2];
        if (vis.has(`${a},${b},${c}`)) continue;
        const P = [a, b, c].map((i) => [body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]]);
        const o = [0, 1, 2].map((k) => (P[0][k] + P[1][k] + P[2][k]) / 3);
        const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
        const nn = n.map((x) => x / l);
        if (seen(all, o, nn)) { out.holes++; if (seenOpen(all, cloth, o, nn)) out.holesOpen++; if (out.where.length < 6) out.where.push(`hole at ${o.map((x) => x.toFixed(3)).join(',')}`); }
      }
    }
  }
  // layers: inner garment points with the outer's outside face just behind them (the builder decided which is outer)
  const mesh = (s: Slot) => av.parts.get(s)?.mesh;
  for (const [a2, b2] of [['top', 'bottom'], ['shoes', 'bottom']] as [Slot, Slot][]) {
    const ma = mesh(a2), mb = mesh(b2); if (!ma || !mb) continue;
    const o = av.ix.outer?.[`${ma}|${mb}`]; if (!o) continue;
    const [outer, inner] = o === ma ? [a2, b2] : [b2, a2];
    const R = ray.get(outer), ps = posed.get(inner); if (!R || !ps?.length) continue;
    for (const p of ps) for (let i = 0; i < p.pos.length / 3; i++) {
      const or = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], d = [-p.nor[i * 3], -p.nor[i * 3 + 1], -p.nor[i * 3 + 2]];
      const h = R.cast(or, d, 1e-5, 0.012);
      if (h && h.front && h.t > minDepth && seen(all, or, [-d[0], -d[1], -d[2]])) { out.layerOut++; out.layerOutMax = Math.max(out.layerOutMax, h.t); if (out.where.length < 6) out.where.push(`${inner} through ${outer} at ${or.map((x) => x.toFixed(3)).join(',')}`); }
    }
  }
  return out;
}
