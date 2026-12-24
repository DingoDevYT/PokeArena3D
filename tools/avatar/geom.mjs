// Geometry helpers for the customiser's build (tools/build-avatar.mjs): ray casts over a triangle BVH, welded topology,
// border loops, clipping a mesh by a scalar field, zipping two border loops together, smoothing. Plain arrays, metres.

// ---------------------------------------------------------------- vectors
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------- BVH ray caster
/** Triangles as a flat Float32Array (9 numbers each). cast(): nearest hit; all(): every hit, sorted. det > 0: the ray
 *  meets the triangle's front (counter-clockwise) side. */
export class RayMesh {
  constructor(T) {
    this.T = T instanceof Float32Array ? T : new Float32Array(T);
    const n = this.T.length / 9;
    this.n = n;
    const cen = new Float32Array(n * 3), bb = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let k = 0; k < 3; k++) { const o = i * 9 + k * 3, x = this.T[o], y = this.T[o + 1], z = this.T[o + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      bb.set([x0, y0, z0, x1, y1, z1], i * 6); cen.set([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], i * 3);
    }
    this.order = new Uint32Array(n); for (let i = 0; i < n; i++) this.order[i] = i;
    const nodes = [];   // { b: [6], l, r, s, c }
    const build = (s, e) => {
      const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let k = s; k < e; k++) { const i = this.order[k]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], bb[i * 6 + a]); b[a + 3] = Math.max(b[a + 3], bb[i * 6 + a + 3]); cb[a] = Math.min(cb[a], cen[i * 3 + a]); cb[a + 3] = Math.max(cb[a + 3], cen[i * 3 + a]); } }
      const id = nodes.length; nodes.push({ b, l: -1, r: -1, s, c: e - s });
      if (e - s <= 6) return id;
      let ax = 0; const ex = [cb[3] - cb[0], cb[4] - cb[1], cb[5] - cb[2]]; if (ex[1] > ex[ax]) ax = 1; if (ex[2] > ex[ax]) ax = 2;
      if (ex[ax] < 1e-9) return id;
      const mid = (cb[ax] + cb[ax + 3]) / 2;
      let i = s, j = e - 1;
      while (i <= j) { if (cen[this.order[i] * 3 + ax] < mid) i++; else { const t = this.order[i]; this.order[i] = this.order[j]; this.order[j] = t; j--; } }
      if (i === s || i === e) i = (s + e) >> 1;
      nodes[id].l = build(s, i); nodes[id].r = build(i, e); nodes[id].c = 0;
      return id;
    };
    if (n) build(0, n);
    this.nodes = nodes;
  }
  /** visit candidate triangles along a ray; f(i) returns false to stop */
  _walk(o, d, tmax, f) {
    if (!this.n) return;
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]], st = [0];
    while (st.length) {
      const nd = this.nodes[st.pop()], b = nd.b;
      let t0 = 0, t1 = tmax;
      for (let a = 0; a < 3; a++) { let ta = (b[a] - o[a]) * inv[a], tb = (b[a + 3] - o[a]) * inv[a]; if (ta > tb) { const x = ta; ta = tb; tb = x; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1 + 1e-9) break; }
      if (t0 > t1 + 1e-9) continue;
      if (nd.c) { for (let k = nd.s; k < nd.s + nd.c; k++) if (f(this.order[k]) === false) return; } else { st.push(nd.l, nd.r); }
    }
  }
  _hit(i, o, d) {
    const T = this.T, b = i * 9;
    const e1x = T[b + 3] - T[b], e1y = T[b + 4] - T[b + 1], e1z = T[b + 5] - T[b + 2], e2x = T[b + 6] - T[b], e2y = T[b + 7] - T[b + 1], e2z = T[b + 8] - T[b + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) return null;
    const id = 1 / det, tx = o[0] - T[b], ty = o[1] - T[b + 1], tz = o[2] - T[b + 2], u = (tx * px + ty * py + tz * pz) * id;
    if (u < -1e-7 || u > 1 + 1e-7) return null;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * id;
    if (v < -1e-7 || u + v > 1 + 1e-7) return null;
    return { t: (e2x * qx + e2y * qy + e2z * qz) * id, det, u, v };
  }
  /** nearest hit with tmin < t < tmax */
  cast(o, d, tmin = 1e-6, tmax = 1e9) {
    let best = null;
    this._walk(o, d, tmax, (i) => { const h = this._hit(i, o, d); if (h && h.t > tmin && h.t < tmax && (!best || h.t < best.t)) { best = { ...h, i }; tmax = h.t; } });
    return best;
  }
  /** every hit with tmin < t < tmax, nearest first */
  all(o, d, tmin = 1e-6, tmax = 1e9) {
    const out = [];
    this._walk(o, d, tmax, (i) => { const h = this._hit(i, o, d); if (h && h.t > tmin && h.t < tmax) out.push({ ...h, i }); });
    return out.sort((a, b) => a.t - b.t);
  }
  /** the triangle's unit normal (counter-clockwise front) */
  normal(i) { const T = this.T, b = i * 9; return norm(cross([T[b + 3] - T[b], T[b + 4] - T[b + 1], T[b + 5] - T[b + 2]], [T[b + 6] - T[b], T[b + 7] - T[b + 1], T[b + 8] - T[b + 2]])); }
}
/** RayMesh over indexed triangles (positions as flat [x,y,z,...]) */
export function rayMeshOf(pos, idx, keep = null) {
  const T = [];
  for (let t = 0; t < idx.length; t += 3) { if (keep && !keep(t / 3)) continue; for (let k = 0; k < 3; k++) { const v = idx[t + k] * 3; T.push(pos[v], pos[v + 1], pos[v + 2]); } }
  return new RayMesh(new Float32Array(T));
}

// ---------------------------------------------------------------- topology
/** welded vertex ids by position (eps metres) */
export function weldIds(pos, eps = 1e-5) {
  const m = new Map(), out = new Int32Array(pos.length / 3);
  const q = (v) => Math.round(v / eps);
  for (let i = 0; i < out.length; i++) {
    const k = `${q(pos[i * 3])},${q(pos[i * 3 + 1])},${q(pos[i * 3 + 2])}`;
    let id = m.get(k); if (id === undefined) { id = i; m.set(k, i); } out[i] = id;
  }
  return out;
}
/** Border loops (ordered as the triangles wind them) over welded ids. Returns arrays of welded vertex ids. */
export function borderLoops(idx, wid) {
  const dir = new Map();   // "a_b" directed edge count
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = wid[idx[t + k]], b = wid[idx[t + (k + 1) % 3]]; dir.set(`${a}_${b}`, (dir.get(`${a}_${b}`) ?? 0) + 1); }
  const next = new Map();
  for (const key of dir.keys()) { const [a, b] = key.split('_').map(Number); if (!dir.has(`${b}_${a}`)) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); } }
  const used = new Set(), loops = [];
  for (const s of next.keys()) {
    if (used.has(s)) continue;
    const L = []; let c = s, guard = 0;
    while (!used.has(c) && next.has(c) && guard++ < 1e6) { used.add(c); L.push(c); const ns = next.get(c); c = ns.find((x) => !used.has(x)) ?? ns[0]; }
    if (L.length > 2) loops.push(L);
  }
  return loops;
}
/** connected components of triangles (by welded ids); returns a component id per triangle */
export function triComponents(idx, wid) {
  const n = idx.length / 3, par = new Map();
  const f = (x) => { let r = x; while (par.get(r) !== r) r = par.get(r); let y = x; while (par.get(y) !== r) { const z = par.get(y); par.set(y, r); y = z; } return r; };
  for (const v of wid) if (!par.has(v)) par.set(v, v);
  for (let t = 0; t < n; t++) { const a = f(wid[idx[t * 3]]); for (let k = 1; k < 3; k++) { const b = f(wid[idx[t * 3 + k]]); if (a !== b) par.set(b, a); } }
  const out = new Int32Array(n); for (let t = 0; t < n; t++) out[t] = f(wid[idx[t * 3]]);
  return out;
}

// ---------------------------------------------------------------- cylinder frames
/** a frame round an axis (origin o, unit direction d): angle and height of a point, and back */
export function cylFrame(o, d) {
  d = norm(d);
  const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  const u = norm(cross(ref, d)), w = cross(d, u);
  return {
    o, d, u, w,
    of(p) { const q = sub(p, o), h = dot(q, d), x = dot(q, u), y = dot(q, w); return { h, r: Math.hypot(x, y), a: Math.atan2(y, x) }; },
    at(h, r, a) { return add(o, add(scl(d, h), add(scl(u, r * Math.cos(a)), scl(w, r * Math.sin(a))))); },
  };
}
/** a periodic function of angle from samples [{a, v}] (linear between neighbours) */
export function angular(samples) {
  const s = samples.slice().sort((p, q) => p.a - q.a);
  return (a) => {
    if (!s.length) return 0;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    let i = s.findIndex((p) => p.a > a); if (i < 0) i = s.length;
    const p = s[(i - 1 + s.length) % s.length], q = s[i % s.length];
    let span = q.a - p.a; if (span <= 0) span += Math.PI * 2;
    let t = a - p.a; if (t < 0) t += Math.PI * 2;
    return p.v + (q.v - p.v) * Math.min(1, t / span);
  };
}

// ---------------------------------------------------------------- an editable welded mesh (one vertex per position)
/** vertices: { p:[3], n:[3], j:[4 names|null], w:[4] , ...extra }; tris: [a,b,c] */
export class Mesh {
  constructor(V = [], F = []) { this.V = V; this.F = F; }
  clone() { return new Mesh(this.V.map((v) => ({ ...v, p: [...v.p], n: [...v.n], j: [...v.j], w: [...v.w] })), this.F.map((f) => [...f])); }
  /** from a build group (flat arrays); welds by position */
  static fromGroup(g, eps = 1e-5, extra = () => ({})) {
    const wid = weldIds(g.pos, eps), map = new Map(), V = [], F = [];
    for (let i = 0; i < g.pos.length / 3; i++) {
      if (map.has(wid[i])) continue;
      map.set(wid[i], V.length);
      V.push({ p: [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], n: [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], j: g.jn.slice(i * 4, i * 4 + 4), w: g.jw.slice(i * 4, i * 4 + 4), ...extra(i) });
    }
    for (let t = 0; t < g.idx.length; t += 3) { const a = map.get(wid[g.idx[t]]), b = map.get(wid[g.idx[t + 1]]), c = map.get(wid[g.idx[t + 2]]); if (a !== b && b !== c && a !== c) F.push([a, b, c]); }
    return new Mesh(V, F);
  }
  append(m) { const o = this.V.length; for (const v of m.V) this.V.push(v); for (const f of m.F) this.F.push([f[0] + o, f[1] + o, f[2] + o]); return o; }
  /** drop unused vertices */
  compact() {
    const used = new Int32Array(this.V.length).fill(-1), V = [];
    for (const f of this.F) for (const i of f) if (used[i] < 0) { used[i] = V.length; V.push(this.V[i]); }
    this.F = this.F.map((f) => f.map((i) => used[i])); this.V = V; return used;
  }
  /** merge vertices closer than eps (keeps the first one's attributes) */
  weld(eps) {
    const q = (v) => Math.round(v / eps), m = new Map(), remap = new Int32Array(this.V.length);
    this.V.forEach((v, i) => {
      // check the cell and its neighbours so points on either side of a cell edge still merge
      let hit = -1;
      const c = [q(v.p[0]), q(v.p[1]), q(v.p[2])];
      for (let dx = -1; dx <= 1 && hit < 0; dx++) for (let dy = -1; dy <= 1 && hit < 0; dy++) for (let dz = -1; dz <= 1 && hit < 0; dz++) {
        const l = m.get(`${c[0] + dx},${c[1] + dy},${c[2] + dz}`); if (!l) continue;
        for (const k of l) if (len(sub(this.V[k].p, v.p)) < eps) { hit = k; break; }
      }
      if (hit >= 0) { remap[i] = hit; return; }
      remap[i] = i; const key = c.join(','); if (!m.has(key)) m.set(key, []); m.get(key).push(i);
    });
    this.F = this.F.map((f) => f.map((i) => remap[i])).filter((f) => f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]);
    this.compact();
    return this;
  }
  loops() { const idx = this.F.flat(), wid = Int32Array.from(this.V.keys()); return borderLoops(idx, wid); }
  /** neighbours per vertex */
  adjacency() { const A = this.V.map(() => new Set()); for (const [a, b, c] of this.F) { A[a].add(b).add(c); A[b].add(a).add(c); A[c].add(a).add(b); } return A; }
  /** area-weighted vertex normals */
  normals(only = null) {
    const N = this.V.map(() => [0, 0, 0]);
    for (const [a, b, c] of this.F) { const n = cross(sub(this.V[b].p, this.V[a].p), sub(this.V[c].p, this.V[a].p)); for (const i of [a, b, c]) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; } }
    this.V.forEach((v, i) => { if (!only || only(i)) v.n = norm(N[i]); });
  }
  /**
   * Clip by a scalar field: keep where f < 0, cut triangles at f = 0 (new vertices interpolate position, normal and
   * weights). Returns the ids of the vertices on the cut.
   */
  clip(f) {
    const fv = this.V.map((v) => f(v.p, v));
    const cut = new Map(), onCut = new Set();
    const mid = (a, b) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      let id = cut.get(k); if (id !== undefined) return id;
      const t = fv[a] / (fv[a] - fv[b]), A = this.V[a], B = this.V[b];
      const v = { ...A, p: lerp3(A.p, B.p, t), n: norm(lerp3(A.n, B.n, t)), ...mixWeights(A, B, t) };
      id = this.V.length; this.V.push(v); fv.push(0); cut.set(k, id); onCut.add(id);
      return id;
    };
    const F = [];
    for (const tri of this.F) {
      const inside = tri.map((i) => fv[i] < 0);
      const nIn = inside.filter(Boolean).length;
      if (nIn === 3) { F.push(tri); continue; }
      if (nIn === 0) continue;
      // rotate so the odd one is first
      let r = 0;
      if (nIn === 1) r = inside.indexOf(true); else r = inside.indexOf(false);
      const a = tri[r], b = tri[(r + 1) % 3], c = tri[(r + 2) % 3];
      if (nIn === 1) { const ab = mid(a, b), ac = mid(a, c); F.push([a, ab, ac]); }
      else { const ab = mid(a, b), ac = mid(a, c); F.push([ab, b, c], [ab, c, ac]); }
    }
    this.F = F;
    const remap = this.compact();
    this.lastRemap = remap;   // old id -> new id (-1: gone), for callers holding ids from before
    return new Set([...onCut].map((i) => remap[i]).filter((i) => i >= 0));
  }
  toGroup() {
    const g = { pos: [], nor: [], uv: [], jn: [], jw: [], idx: [] };
    for (const v of this.V) { g.pos.push(...v.p); g.nor.push(...v.n); g.uv.push(...(v.uv ?? [0, 0])); g.jn.push(...v.j); g.jw.push(...v.w); }
    for (const f of this.F) g.idx.push(...f);
    return g;
  }
}
/** blend two vertices' skin weights (t from a to b), at most 4, normalised */
export function mixWeights(A, B, t) {
  const acc = new Map();
  for (let k = 0; k < 4; k++) { if (A.j[k] && A.w[k] > 0) acc.set(A.j[k], (acc.get(A.j[k]) ?? 0) + A.w[k] * (1 - t)); if (B.j[k] && B.w[k] > 0) acc.set(B.j[k], (acc.get(B.j[k]) ?? 0) + B.w[k] * t); }
  return packWeights(acc);
}
/** a Map name -> weight as {j, w}: strongest 4, under 0.005 dropped, normalised */
export function packWeights(acc) {
  let l = [...acc.entries()].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s0 = l.reduce((s, [, w]) => s + w, 0) || 1; l = l.map(([n, w]) => [n, w / s0]).filter(([, w]) => w >= 0.005);
  const s = l.reduce((x, [, w]) => x + w, 0) || 1;
  const j = l.map(([n]) => n), w = l.map(([, x]) => x / s);
  while (j.length < 4) { j.push(null); w.push(0); }
  return { j, w };
}

/**
 * Zip two closed border loops on (roughly) one cylinder with a strip of triangles. A and B are vertex ids into the
 * same Mesh; `frame` is the cylinder; `out` is the direction the surface faces (a point -> outward normal), used to wind
 * each triangle the right way. Returns the new triangles.
 */
export function zip(mesh, A, B, frame, out) {
  const ang = (i) => frame.of(mesh.V[i].p).a;
  const sortLoop = (L) => { const s = L.map((i) => ({ i, a: ang(i) })).sort((p, q) => p.a - q.a); return s.map((x) => x.i); };
  const a = sortLoop(A), b = sortLoop(B);
  const ua = (k) => ang(a[k % a.length]) + (k >= a.length ? Math.PI * 2 : 0);
  const ub = (k) => ang(b[k % b.length]) + (k >= b.length ? Math.PI * 2 : 0);
  // start both at the smallest angle; walk until both wrap
  let i = 0, j = 0;
  const tris = [];
  const push = (p, q, r) => {
    const P = mesh.V[p].p, Q = mesh.V[q].p, R = mesh.V[r].p, n = cross(sub(Q, P), sub(R, P));
    const c = scl(add(add(P, Q), R), 1 / 3);
    tris.push(dot(n, out(c)) >= 0 ? [p, q, r] : [p, r, q]);
  };
  while (i < a.length || j < b.length) {
    const ai = a[i % a.length], ai1 = a[(i + 1) % a.length], bj = b[j % b.length], bj1 = b[(j + 1) % b.length];
    const advA = j >= b.length || (i < a.length && ua(i + 1) <= ub(j + 1));
    if (advA) { push(ai, ai1, bj); i++; } else { push(ai, bj1, bj); j++; }
  }
  for (const t of tris) mesh.F.push(t);
  return tris;
}

/** Laplacian smoothing of the vertices `move` (others fixed), `it` passes at rate lam */
export function smooth(mesh, move, it = 3, lam = 0.5, A = mesh.adjacency()) {
  for (let k = 0; k < it; k++) {
    const P = mesh.V.map((v) => v.p);
    for (const i of move) {
      const nb = [...A[i]]; if (!nb.length) continue;
      const c = [0, 0, 0]; for (const n of nb) { c[0] += P[n][0]; c[1] += P[n][1]; c[2] += P[n][2]; }
      const m = scl(c, 1 / nb.length);
      mesh.V[i].p = lerp3(P[i], m, lam);
    }
  }
}
