/* Static models (about a third of the Pokemon-3D-api set ship as plain meshes, no skeleton) get a skeleton fitted to
   their body plan, so the procedural clips (procRig.ts) can move them like what they are:
   - the archetype (from PokeAPI's body shape + types, tools/build-roster.mjs) picks the plan: upright chain for walkers,
     floaters and blobs; a horizontal chain from tail to head for quadrupeds, fish and snakes
   - the mesh itself is read for limbs: legs are the separate blobs in thin horizontal slices near the floor (two for a
     biped, up to four for a quadruped), arms / wings are rows of the front view that stick out past the torso, a tail
     is what sticks out behind, tentacles are the skirt below a floater split into six sectors
   Bones get Game Freak names (Hips, Spine1, LThigh, LArm, LWing, Tail1, Tentacle3...) so procRig reads them like a real
   rig. Each vertex blends two chain bones with up to two limb bones.
   Also: long thin low-poly parts that animations normally keep hidden (Chikorita's Vine Whip vines, Skeledirge's song
   stream) are removed when the model has none of its own clips. */
import { Bone, Box3, BufferAttribute, Matrix4, Mesh, Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';

export type Arch = 'biped' | 'quad' | 'flyer' | 'buzz' | 'serpent' | 'fish' | 'bounce' | 'blob' | 'floater' | 'tentacle';
export interface RigReport { arch: Arch; horizontal: boolean; legs: number; steppingFeet?: boolean; arms: boolean; wings: boolean; tail: boolean; tentacles: number }

export function hasSkeleton(scene: Object3D) {
  let found = false;
  scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) found = true; });
  return found;
}

/** hide effect props: elongated (6:1), low-poly, and at least 40% as long as the main body */
export function hideEffectMeshes(scene: Object3D) {
  scene.updateMatrixWorld(true);
  const meshes: { m: Mesh; size: Vector3; verts: number }[] = [];
  scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) meshes.push({ m, size: new Box3().setFromObject(m, true).getSize(new Vector3()), verts: m.geometry.attributes.position.count }); });
  if (meshes.length < 2) return 0;
  const main = meshes.reduce((a, b) => (b.verts > a.verts ? b : a));
  const mainLong = Math.max(main.size.x, main.size.y, main.size.z);
  let hidden = 0;
  for (const e of meshes) {
    if (e === main) continue;
    const d = [e.size.x, e.size.y, e.size.z].sort((a, b) => b - a);
    if (d[0] > 6 * Math.max(d[1], 1e-6) && e.verts < 600 && d[0] > 0.4 * mainLong) { e.m.removeFromParent(); hidden++; }   // removed, not hidden: Box3 (the height fit) counts invisible meshes too
  }
  return hidden;
}

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const quant = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const median = (a: number[]) => quant(a, 0.5);

/** surface sample of the meshes in normalised scene space: u = x / H, v = height above the floor / H, w = z / H (centred) */
interface Cloud { U: number[]; V: number[]; W: number[] }
interface Blob { n: number; a: number; b: number; r: number }

/** 8-connected blobs of points on a grid (axes a, b) */
function blobs(A: number[], B: number[], idx: number[], cell: number): Blob[] {
  const cells = new Map<number, number[]>();
  for (const i of idx) { const k = (Math.floor(A[i] / cell) + 2048) * 4096 + Math.floor(B[i] / cell) + 2048; let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(i); }
  const seen = new Set<number>(), out: Blob[] = [];
  for (const k0 of cells.keys()) {
    if (seen.has(k0)) continue;
    seen.add(k0);
    const stack = [k0]; let n = 0, sa = 0, sb = 0, nc = 0;
    while (stack.length) {
      const k = stack.pop()!; nc++;
      for (const i of cells.get(k)!) { n++; sa += A[i]; sb += B[i]; }
      const ia = Math.floor(k / 4096), ib = k % 4096;
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const kk = (ia + da) * 4096 + ib + db; if (cells.has(kk) && !seen.has(kk)) { seen.add(kk); stack.push(kk); } }
    }
    out.push({ n, a: sa / n, b: sb / n, r: Math.sqrt(nc / Math.PI) * cell });
  }
  return out.sort((x, y) => y.n - x.n);
}

const sliceV = (c: Cloud, lo: number, hi: number) => { const o: number[] = []; for (let i = 0; i < c.V.length; i++) if (c.V[i] >= lo && c.V[i] < hi) o.push(i); return o; };

interface Leg { u: number; w: number; r: number; front: boolean; side: number }
/** legs: from the floor up, the slices where the body splits into separate blobs */
function findLegs(c: Cloud, quad: boolean): { top: number; legs: Leg[] } | null {
  const cell = 0.03;
  const ok = (v: number) => {
    const idx = sliceV(c, v - 0.015, v + 0.015);
    if (idx.length < 12) return null;
    const bl = blobs(c.U, c.W, idx, cell).filter((b) => b.n > idx.length * 0.06);
    if (quad) return bl.length >= 3 ? bl : null;
    const L = bl.find((b) => b.a > 0.012), R = bl.find((b) => b.a < -0.012);
    return L && R && L.n > idx.length * 0.12 && R.n > idx.length * 0.12 ? bl : null;
  };
  let top = -1;
  for (let v = 0.02; v < 0.62; v += 0.02) {
    if (ok(v)) top = v;
    else if (top >= 0 || v > 0.1) break;
  }
  if (top < 0.05) return null;
  top += 0.01;
  const ref = ok(Math.max(0.02, top * 0.5)) ?? ok(top - 0.01);
  if (!ref) return null;
  const legs: Leg[] = [];
  if (quad) {
    const wm = ref.slice(0, 4).reduce((s, b) => s + b.b, 0) / Math.min(4, ref.length);
    for (const front of [true, false]) for (const side of [1, -1]) {
      const b = ref.find((x) => Math.sign(x.a || 1) === side && x.b >= wm === front);
      if (b && !legs.some((l) => l.u === b.a && l.w === b.b)) legs.push({ u: b.a, w: b.b, r: b.r, front, side });
    }
    if (legs.length < 2) return null;
  } else {
    for (const side of [1, -1]) { const b = ref.find((x) => x.a * side > 0.012)!; legs.push({ u: b.a, w: b.b, r: b.r, front: false, side }); }
  }
  return { top, legs };
}

interface Side { side: number; tw: number; lo: number; hi: number; pv: number; pw: number; tip: number }
/** arms / wings: rows of the front view whose central run reaches well past the torso */
function findLateral(c: Cloud, vLo: number, vHi: number, wings: boolean): Side[] {
  const rows: { v: number; l: number; r: number }[] = [];
  const cell = 0.02;
  for (let v = vLo; v <= vHi + 1e-6; v += 0.02) {
    const idx = sliceV(c, v - 0.012, v + 0.012);
    if (idx.length < 10) continue;
    const occ = new Set(idx.map((i) => Math.floor(c.U[i] / cell)));
    let s = occ.has(0) ? 0 : occ.has(-1) ? -1 : NaN;
    if (Number.isNaN(s)) { let best = 1e9; for (const k of occ) if (Math.abs(k + 0.5) < Math.abs(best + 0.5)) best = k; s = best; }
    let lo = s, hi = s;
    for (;;) { if (occ.has(lo - 1)) lo--; else if (occ.has(lo - 2)) lo -= 2; else break; }
    for (;;) { if (occ.has(hi + 1)) hi++; else if (occ.has(hi + 2)) hi += 2; else break; }
    rows.push({ v, l: -lo * cell, r: (hi + 1) * cell });
  }
  if (rows.length < 4) return [];
  const out: Side[] = [];
  for (const side of [1, -1]) {
    const ext = rows.map((r) => (side > 0 ? r.r : r.l)), tw = Math.max(0.03, quant(ext, 0.3));
    const hit = rows.map((r, i) => ext[i] > tw * 1.35 + 0.04);
    // longest run of protruding rows (one-row gaps allowed)
    let best: [number, number] | null = null;
    for (let i = 0; i < rows.length; i++) {
      if (!hit[i]) continue;
      let j = i; while (j + 1 < rows.length && (hit[j + 1] || (j + 2 < rows.length && hit[j + 2]))) j += hit[j + 1] ? 1 : 2;
      if (!best || j - i > best[1] - best[0]) best = [i, j];
      i = j;
    }
    if (!best) continue;
    const lo = rows[best[0]].v - 0.02, hi = rows[best[1]].v + 0.02;
    if (!wings && hi >= vHi) continue;   // reaches the top of the band: that's a big head, not arms
    const pts: number[] = [];
    for (let i = 0; i < c.U.length; i++) if (c.V[i] >= lo && c.V[i] <= hi && c.U[i] * side > tw * 1.1) pts.push(i);
    if (pts.length < c.U.length * 0.012) continue;
    const tip = Math.max(...pts.map((i) => c.U[i] * side));
    if (tip - tw < 0.08) continue;
    out.push({ side, tw, lo, hi, pv: median(pts.map((i) => c.V[i])), pw: median(pts.map((i) => c.W[i])), tip });
  }
  return out;
}

interface Tail { base: number; ext: number; lo: number; hi: number; wc: number; uw: number; pts: number[] }
/** a tail: what sticks out behind the body's back line, near the middle */
function findTail(c: Cloud, vLo: number, vHi: number, uw: number): Tail | null {
  const rows: { v: number; b: number; wc: number }[] = [], cell = 0.02;
  for (let v = vLo; v <= vHi + 1e-6; v += 0.02) {
    const idx = sliceV(c, v - 0.012, v + 0.012).filter((i) => Math.abs(c.U[i]) < uw);
    if (idx.length < 10) continue;
    const wc = median(idx.map((i) => c.W[i])), occ = new Set(idx.map((i) => Math.floor(c.W[i] / cell)));
    let lo = Math.floor(wc / cell);
    if (!occ.has(lo)) continue;
    for (;;) { if (occ.has(lo - 1)) lo--; else if (occ.has(lo - 2)) lo -= 2; else break; }
    rows.push({ v, b: wc - lo * cell, wc });
  }
  if (rows.length < 4) return null;
  const tb = quant(rows.map((r) => r.b), 0.3), wc = median(rows.map((r) => r.wc)), base = wc - tb * 1.15;
  const tr = rows.filter((r) => r.b > tb * 1.4 + 0.06);
  if (!tr.length) return null;
  const lo = Math.min(...tr.map((r) => r.v)) - 0.03, hi = Math.max(...tr.map((r) => r.v)) + 0.03;
  const pts: number[] = [];
  for (let i = 0; i < c.U.length; i++) if (c.V[i] >= lo && c.V[i] <= hi && c.W[i] < base && Math.abs(c.U[i]) < uw) pts.push(i);
  if (pts.length < c.U.length * 0.015) return null;
  const ext = base - Math.min(...pts.map((i) => c.W[i]));
  return ext < 0.12 ? null : { base, ext, lo, hi, wc, uw, pts };
}

/** force: also re-skin meshes bound to a token skeleton (Kakuna, Lunatone: one or two bones, nothing to bend) */
export function autoRig(scene: Object3D, arch: Arch = 'blob', force = false): RigReport | null {
  scene.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.visible && (!(m as SkinnedMesh).isSkinnedMesh || force)) meshes.push(m); });
  if (!meshes.length) return null;
  const box = new Box3().setFromObject(scene, true), size = box.getSize(new Vector3()), ctr = box.getCenter(new Vector3());
  const H = Math.max(size.y, 1e-4), y0 = box.min.y, sceneInv = new Matrix4().copy(scene.matrixWorld).invert();
  const toN = (p: Vector3) => [(p.x - ctr.x) / H, (p.y - y0) / H, (p.z - ctr.z) / H];
  const fromN = (u: number, v: number, w: number) => new Vector3(ctr.x + u * H, y0 + v * H, ctr.z + w * H);

  // ---- surface sample (big triangles subdivided so sparse low-poly limbs still read as solid)
  const cloud: Cloud = { U: [], V: [], W: [] };
  const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), m4 = new Matrix4(), p = new Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, P = g.attributes.position, I = g.index;
    m4.multiplyMatrices(sceneInv, mesh.matrixWorld);
    const tris = (I ? I.count : P.count) / 3, stride = Math.max(1, Math.ceil(tris / 30000));
    for (let t = 0; t < tris; t += stride) {
      const ia = I ? I.getX(t * 3) : t * 3, ib = I ? I.getX(t * 3 + 1) : t * 3 + 1, ic = I ? I.getX(t * 3 + 2) : t * 3 + 2;
      va.fromBufferAttribute(P, ia).applyMatrix4(m4); vb.fromBufferAttribute(P, ib).applyMatrix4(m4); vc.fromBufferAttribute(P, ic).applyMatrix4(m4);
      const e = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va)) / H, n = Math.min(10, Math.max(1, Math.ceil(e / 0.025)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const a = i / n, b = j / n;
        p.copy(va).multiplyScalar(1 - a - b).addScaledVector(vb, a).addScaledVector(vc, b);
        const [u, v, w] = toN(p); cloud.U.push(u); cloud.V.push(v); cloud.W.push(w);
      }
    }
  }

  // ---- body plan
  const horizontal = arch === 'quad' || arch === 'fish' || (arch === 'serpent' && size.y < Math.max(size.x, size.z));
  const legged = arch === 'biped' || arch === 'quad' || arch === 'flyer';
  const legInfo = legged ? findLegs(cloud, arch === 'quad') : null;
  const legTop = legInfo?.top ?? 0;
  const lateral = arch === 'biped' || arch === 'floater' || arch === 'blob' || arch === 'bounce' || arch === 'flyer' || arch === 'buzz'
    ? findLateral(cloud, arch === 'flyer' || arch === 'buzz' ? 0.12 : Math.max(0.12, legTop + 0.03), arch === 'flyer' || arch === 'buzz' ? 0.98 : 0.8, arch === 'flyer' || arch === 'buzz')
    : [];
  const wings = arch === 'flyer' || arch === 'buzz';
  const tw = lateral.length ? Math.max(...lateral.map((s) => s.tw)) : quant(cloud.U.map(Math.abs), 0.6);
  let tail: Tail | null = null;
  if (!horizontal && (arch === 'biped' || arch === 'flyer')) tail = findTail(cloud, Math.max(0.04, legTop * 0.6), 0.9, tw + 0.04);

  const bones: Bone[] = [], at = new Map<Bone, Vector3>();
  const mk = (name: string, parent: Bone | null, pos: Vector3) => {
    const b = new Bone(); b.name = name; at.set(b, pos);
    if (parent) { parent.add(b); b.position.copy(pos).sub(at.get(parent)!); } else { scene.add(b); b.position.copy(pos); }
    bones.push(b); return b;
  };
  const centroid = (sel: (i: number) => boolean, fb: [number, number, number]) => {
    const us: number[] = [], vs: number[] = [], ws: number[] = [];
    for (let i = 0; i < cloud.U.length; i++) if (sel(i)) { us.push(cloud.U[i]); vs.push(cloud.V[i]); ws.push(cloud.W[i]); }
    return us.length < 6 ? fb : [median(us), median(vs), median(ws)] as [number, number, number];
  };

  // ---- the chain: [bone, param] sorted by param (v for upright bodies, w for horizontal ones)
  const chain: [Bone, number][] = [];
  let hips: Bone, spine2: Bone;
  if (horizontal) {
    const body = (i: number) => cloud.V[i] > legTop * 0.85;
    const ws = cloud.W.filter((_, i) => body(i)), w0 = quant(ws, 0.03), w1 = quant(ws, 0.97), L = Math.max(0.05, w1 - w0);
    const at_ = (f: number): [number, number, number] => { const w = w0 + f * L; const c = centroid((i) => body(i) && Math.abs(cloud.W[i] - w) < 0.03, [0, 0.5, w]); return [c[0], c[1], w]; };
    const hindW = legInfo?.legs.filter((l) => !l.front).map((l) => l.w);
    const fH = arch === 'quad' && hindW?.length ? Math.min(0.45, Math.max(0.2, (median(hindW) - w0) / L)) : arch === 'quad' ? 0.3 : 0.45;
    const fwd = [['Spine1', fH + (0.92 - fH) * 0.28], ['Spine2', fH + (0.92 - fH) * 0.52], ['Neck', fH + (0.92 - fH) * 0.74], ['Head', 0.92]] as [string, number][];
    hips = mk('Hips', null, fromN(...at_(fH)));
    chain.push([hips, w0 + fH * L]);
    let prev = hips;
    for (const [n, f] of fwd) { prev = mk(n, prev, fromN(...at_(f))); chain.push([prev, w0 + f * L]); }
    spine2 = bones.find((b) => b.name === 'Spine2')!;
    if (arch !== 'quad') {
      // fish / snakes: the body behind the hips is the tail chain
      let pt = hips;
      for (const [n, f] of [['Tail1', fH * 0.66], ['Tail2', fH * 0.36], ['Tail3', fH * 0.1]] as [string, number][]) { pt = mk(n, pt, fromN(...at_(f))); chain.unshift([pt, w0 + f * L]); }
    } else {
      // a quadruped's tail: points behind the hind legs, above the knees
      const back = (hindW?.length ? Math.min(...hindW) : w0 + 0.2 * L) - 0.08;
      const tp: number[] = [];
      for (let i = 0; i < cloud.U.length; i++) if (cloud.W[i] < back && cloud.V[i] > legTop * 0.7) tp.push(i);
      const ext = tp.length ? back - Math.min(...tp.map((i) => cloud.W[i])) : 0;
      if (tp.length > cloud.U.length * 0.015 && ext > 0.1) {
        tail = { base: back, ext, lo: legTop * 0.7, hi: 2, wc: 0, uw: 9, pts: tp };
      }
    }
  } else {
    const vH = legInfo ? legTop : arch === 'bounce' || arch === 'blob' || arch === 'tentacle' ? 0.03 : 0.12;
    const levels: [string, number][] = arch === 'serpent'
      ? [['Hips', 0.06], ['Spine1', 0.22], ['Spine2', 0.38], ['Spine3', 0.54], ['Neck', 0.72], ['Head', 0.88]]
      : [['Hips', vH], ['Spine1', vH + (0.92 - vH) * 0.3], ['Spine2', vH + (0.92 - vH) * 0.55], ['Neck', vH + (0.92 - vH) * 0.75], ['Head', vH + (0.92 - vH) * 0.92]];
    let prev: Bone | null = null;
    for (const [n, v] of levels) {
      const cc = centroid((i) => Math.abs(cloud.V[i] - v) < 0.03 && Math.abs(cloud.U[i]) < tw * 1.05 + 0.02, [0, v, 0]);
      prev = mk(n, prev, fromN(cc[0] * 0.5, v, cc[2]));
      chain.push([prev, v]);
    }
    hips = bones[0]; spine2 = bones.find((b) => b.name === 'Spine2')!;
  }

  // ---- limbs: each a function (u, v, w) -> [weight, boneA, boneB, share of B]
  type Limb = (u: number, v: number, w: number) => [number, Bone, Bone, number] | null;
  const limbs: Limb[] = [];
  let pseudo = 0;
  if (legInfo) {
    const quadFront = (l: Leg) => arch === 'quad' && l.front;
    const legs = legInfo.legs.map((l) => {
      const par = quadFront(l) ? spine2 ?? hips : hips, s = l.side > 0 ? 'L' : 'R';
      const top = mk(quadFront(l) ? `${s}Arm` : `${s}Thigh`, par, fromN(l.u, legTop, l.w));
      const low = mk(quadFront(l) ? `${s}ForeArm` : `${s}Leg`, top, fromN(l.u, legTop * 0.45, l.w));
      return { l, top, low };
    });
    limbs.push((u, v, w) => {
      if (v > legTop + 0.03) return null;
      let best = null as null | (typeof legs)[number], bd = 1e9;
      for (const L of legs) { if (arch !== 'quad' && u * L.l.side < -0.01) continue; const d = Math.hypot(u - L.l.u, w - L.l.w); if (d < bd) { bd = d; best = L; } }
      if (!best || bd > best.l.r * 2.2 + 0.06) return null;
      return [1 - sstep(legTop - 0.05, legTop + 0.03, v), best.top, best.low, 1 - sstep(legTop * 0.3, legTop * 0.6, v)];
    });
  } else if (arch === 'biped' || arch === 'quad') {
    // no separate legs in the mesh (short legs, a sitting pose, fur to the floor): the bottom of the body still steps -
    // its left / right halves (and front / back on four-legged bodies) lift and swing in turn
    const top = arch === 'quad' ? 0.22 : 0.18, low: number[] = [];
    for (let i = 0; i < cloud.V.length; i++) if (cloud.V[i] < 0.08) low.push(i);
    const wm = low.length ? median(low.map((i) => cloud.W[i])) : 0;
    const spanU = low.length ? Math.max(0.04, quant(low.map((i) => Math.abs(cloud.U[i])), 0.6)) : 0.1;
    const spanW = low.length ? Math.max(0.04, quant(low.map((i) => Math.abs(cloud.W[i] - wm)), 0.6)) : 0.1;
    const plan: [number, boolean][] = arch === 'quad' ? [[1, true], [-1, true], [1, false], [-1, false]] : [[1, false], [-1, false]];
    const feet = plan.map(([side, front]) => {
      const fr = arch === 'quad' && front, S = side > 0 ? 'L' : 'R', w = arch === 'quad' ? wm + (front ? 1 : -1) * spanW : wm;
      const a = mk(fr ? `${S}Arm` : `${S}Thigh`, fr ? spine2 ?? hips : hips, fromN(side * spanU, top, w));
      return { side, front, a, b: mk(fr ? `${S}ForeArm` : `${S}Leg`, a, fromN(side * spanU, top * 0.45, w)) };
    });
    pseudo = feet.length;
    limbs.push((u, v, w) => {
      if (v > top) return null;
      const f = feet.find((x) => x.side === (u >= 0 ? 1 : -1) && (arch !== 'quad' || x.front === w >= wm))!;
      const reach = spanW * 1.6 + 0.05, near = 1 - sstep(reach, reach + 0.06, Math.abs(w - wm));   // a tail lying on the floor behind (Treecko) is not a foot
      const k = (1 - sstep(top - 0.08, top, v)) * sstep(0.01, 0.07, Math.abs(u)) * (arch === 'quad' ? sstep(0, 0.06, Math.abs(w - wm)) : near);
      return k > 0 ? [k, f.a, f.b, 1 - sstep(top * 0.3, top * 0.6, v)] : null;
    });
  }
  for (const s of lateral) {
    const S = s.side > 0 ? 'L' : 'R', par = wings ? (bones.find((b) => b.name === 'Spine1') ?? hips) : spine2 ?? hips;
    const pivot = fromN(s.side * s.tw, s.pv, s.pw), mid = (s.tw + s.tip) / 2;
    const a = mk(wings ? `${S}Wing` : `${S}Arm`, par, pivot);
    const b = mk(wings ? `${S}Wing2` : `${S}ForeArm`, a, fromN(s.side * mid, s.pv, s.pw));
    limbs.push((u, v) => {
      if (u * s.side <= s.tw) return null;
      const band = 1 - sstep(0, 0.03, Math.max(s.lo - v, v - s.hi, 0));
      const k = sstep(s.tw, s.tw + (wings ? 0.11 : 0.05), u * s.side) * band;   // wings flap hard: a wider blend at the root
      return k > 0 ? [k, a, b, sstep(mid - 0.04, mid + 0.04, u * s.side)] : null;
    });
  }
  if (tail) {
    const T = tail, d0 = T.ext, inT = new Set(T.pts);
    const along = (f: number) => centroid((i) => inT.has(i) && Math.abs(T.base - cloud.W[i] - f * d0) < 0.03, [0, 0.3, T.base - f * d0]);
    const t1 = mk('Tail1', hips, fromN(...along(0.02))), t2 = mk('Tail2', t1, fromN(...along(0.4))), t3 = mk('Tail3', t2, fromN(...along(0.75)));
    limbs.push((u, v, w) => {
      if (v < T.lo || v > T.hi || Math.abs(u) > T.uw || w > T.base + 0.03) return null;
      const d = (T.base - w) / d0, k = sstep(-0.05, 0.04, d);
      return d < 0.4 ? [k, t1, t2, sstep(0.25, 0.45, d)] : [k, t2, t3, sstep(0.55, 0.8, d)];
    });
  }
  let tentacles = 0;
  if (arch === 'tentacle') {
    const top = 0.42, N = 6, secs: number[][] = Array.from({ length: N }, () => []);
    const sec = (u: number, w: number) => Math.floor(((Math.atan2(w, u) + Math.PI) / (2 * Math.PI)) * N) % N;
    for (let i = 0; i < cloud.U.length; i++) if (cloud.V[i] < top && Math.hypot(cloud.U[i], cloud.W[i]) > 0.04) secs[sec(cloud.U[i], cloud.W[i])].push(i);
    const tb = secs.map((s, k) => {
      if (s.length < cloud.U.length * 0.01) return null;
      tentacles++;
      return mk(`Tentacle${k + 1}`, hips, fromN(median(s.map((i) => cloud.U[i])) * 0.6, top * 0.85, median(s.map((i) => cloud.W[i])) * 0.6));
    });
    limbs.push((u, v, w) => {
      const b = tb[sec(u, w)];
      return b && Math.hypot(u, w) > 0.02 ? [(1 - sstep(top * 0.55, top, v)) * sstep(0.02, 0.06, Math.hypot(u, w)), b, b, 0] : null;
    });
  }

  scene.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones), bi = new Map(bones.map((b, i) => [b, i]));
  const pv = new Vector3(), toScene = new Matrix4();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
    const idx = new Uint16Array(n * 4), wt = new Float32Array(n * 4);
    toScene.multiplyMatrices(sceneInv, mesh.matrixWorld);
    for (let i = 0; i < n; i++) {
      const [u, v, w] = toN(pv.fromBufferAttribute(pos, i).applyMatrix4(toScene));
      const x = horizontal ? w : v;
      let j = 0; while (j < chain.length - 1 && x > chain[j + 1][1]) j++;
      const a = chain[j], b = chain[Math.min(j + 1, chain.length - 1)];
      const t = a === b || x <= a[1] ? 0 : Math.min(1, (x - a[1]) / (b[1] - a[1]));
      let limb: [number, Bone, Bone, number] | null = null;
      for (const L of limbs) { const r = L(u, v, w); if (r && r[0] > (limb?.[0] ?? 0.001)) limb = r; }
      const lw = limb?.[0] ?? 0;
      idx[i * 4] = bi.get(a[0])!; wt[i * 4] = (1 - t) * (1 - lw);
      idx[i * 4 + 1] = bi.get(b[0])!; wt[i * 4 + 1] = t * (1 - lw);
      if (limb) { idx[i * 4 + 2] = bi.get(limb[1])!; wt[i * 4 + 2] = lw * (1 - limb[3]); idx[i * 4 + 3] = bi.get(limb[2])!; wt[i * 4 + 3] = lw * limb[3]; }
    }
    g.setAttribute('skinIndex', new BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new BufferAttribute(wt, 4));
    const sk = new SkinnedMesh(g, mesh.material);
    sk.name = mesh.name; sk.castShadow = mesh.castShadow; sk.receiveShadow = mesh.receiveShadow;
    sk.position.copy(mesh.position); sk.quaternion.copy(mesh.quaternion); sk.scale.copy(mesh.scale);
    for (const ch of [...mesh.children]) sk.add(ch);
    const parent = mesh.parent!;
    parent.add(sk); parent.remove(mesh);
    sk.updateMatrixWorld(true);
    sk.bind(skeleton, sk.matrixWorld);
  }
  const report: RigReport = { arch, horizontal, legs: legInfo?.legs.length ?? pseudo, steppingFeet: pseudo > 0, arms: !wings && lateral.length > 0, wings: wings && lateral.length > 0, tail: !!tail || (horizontal && arch !== 'quad'), tentacles };
  scene.userData.autoRig = report;
  return report;
}
