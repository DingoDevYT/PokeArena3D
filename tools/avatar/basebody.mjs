// The customiser's full base body (docs/customiser/README.md Phase 1.1): no Let's Go body has full skin (each is cut to
// its own outfit), so one is assembled per body type from
//   - the teen pieces of that body's player kit (arms with hands, neck, lower legs): the exact sculpt every teen
//     garment was made over, with the hand painting;
//   - a swimmer's skin, refit to the teen skeleton (tools/build-avatar.mjs, per-bone scales): chest, back, belly,
//     pelvis and thighs. The swimsuit's own region (no skin under it in the rip) is filled with the swimsuit mesh,
//     welded to the skin along the borders they share.
// The swimmer is clipped where each teen piece begins (a cut that follows the teen border round its limb), blended
// over a short band so its radius meets the teen border, and zipped to it with a strip of triangles: one closed surface,
// one vertex layout, no hole in any pose (both sides of a seam carry the same weights). The swimmer side samples one flat
// texel of the body texture, so the dyed skin reads as one colour.
import { Mesh, angular, cross, cylFrame, dot, len, lerp3, mixWeights, norm, packWeights, scl, smooth, sub, add, triComponents, zip, weldIds } from './geom.mjs';

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * teen: a build group (canonical metres, UVs into the body texture) of the teen skin pieces.
 * swim: build groups of the refit swimmer skin and swimsuit (weights by rig joint name).
 * J(name): a rig joint's rest position (metres). flatUV: a texel of plain skin in the body texture.
 */
export function assembleBody({ teen, swim, J, flatUV, log = () => {}, name = 'body' }) {
  // ---- teen pieces as they are (their UV seams kept), with welded topology for their borders
  const T = new Mesh([], []);
  for (let i = 0; i < teen.pos.length / 3; i++) T.V.push({ p: teen.pos.slice(i * 3, i * 3 + 3), n: teen.nor.slice(i * 3, i * 3 + 3), uv: teen.uv.slice(i * 2, i * 2 + 2), j: teen.jn.slice(i * 4, i * 4 + 4), w: teen.jw.slice(i * 4, i * 4 + 4), part: 'teen' });
  for (let t = 0; t < teen.idx.length; t += 3) T.F.push([teen.idx[t], teen.idx[t + 1], teen.idx[t + 2]]);
  const twid = weldIds(teen.pos, 1e-5);
  const tloops = (() => {
    const idx = teen.idx; const dir = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = twid[idx[t + k]], b = twid[idx[t + (k + 1) % 3]]; dir.set(`${a}_${b}`, 1); }
    const nx = new Map(); for (const k of dir.keys()) { const [a, b] = k.split('_').map(Number); if (!dir.has(`${b}_${a}`)) nx.set(a, b); }
    const seen = new Set(), L = [];
    for (const s of nx.keys()) { if (seen.has(s)) continue; const l = []; let c = s; while (!seen.has(c) && nx.has(c)) { seen.add(c); l.push(c); c = nx.get(c); } if (l.length > 2) L.push(l); }
    return L;
  })();
  const cen = (l) => scl(l.reduce((s, i) => add(s, T.V[i].p), [0, 0, 0]), 1 / l.length);
  // which seam each teen border is: arms (far out on x), the neck's lower edge, the legs' upper edges. The neck's upper
  // edge (under the face) and the ankles (inside the shoes) stay open.
  const seams = [];
  for (const l of tloops) {
    const c = cen(l);
    if (Math.abs(c[0]) > 0.12 && c[1] > 0.7) seams.push({ kind: 'arm', side: Math.sign(c[0]), loop: l, c });
    else if (Math.abs(c[0]) < 0.02 && c[1] > 0.85 && c[1] < 0.96) seams.push({ kind: 'neck', loop: l, c });
    else if (Math.abs(c[0]) > 0.02 && c[1] > 0.2 && c[1] < 0.56) seams.push({ kind: 'leg', side: Math.sign(c[0]), loop: l, c });
  }
  const want = { arm: 2, neck: 1, leg: 2 };
  for (const k of Object.keys(want)) if (seams.filter((s) => s.kind === k).length !== want[k]) throw new Error(`${name}: expected ${want[k]} ${k} seams in the teen pieces, found ${seams.filter((s) => s.kind === k).length}`);
  // frames: the axis points away from the torso (down the arm, down the leg, up the neck)
  for (const s of seams) {
    const side = s.side > 0 ? 'L' : 'R';
    const d = s.kind === 'arm' ? [s.side, 0, 0] : s.kind === 'leg' ? norm(sub(J(`${side}Leg`), J(`${side}Thigh`))) : norm(sub(J('Head'), J('Spine3')));
    s.frame = cylFrame(s.c, d);
    const pts = s.loop.map((i) => ({ i, ...s.frame.of(T.V[i].p) }));
    s.rmax = Math.max(...pts.map((q) => q.r));
    s.pts = pts;
    // the teen border at any angle: the point on the straight edge between its two neighbouring vertices that lies at
    // that angle (a coarse border, 8 vertices round a limb, is a polygon: a cut placed by interpolating radius and height
    // in angle would bulge past its edges and leave a lip, which the outline inks as tick marks), with the edge's
    // weights and normal there
    const sorted = pts.slice().sort((p, q) => p.a - q.a);
    s.chord = (a) => {
      a = Math.atan2(Math.sin(a), Math.cos(a));
      let k = sorted.findIndex((p) => p.a > a); if (k < 0) k = sorted.length;
      const p = sorted[(k - 1 + sorted.length) % sorted.length], q = sorted[k % sorted.length];
      const P = [p.r * Math.cos(p.a), p.r * Math.sin(p.a)], Q = [q.r * Math.cos(q.a), q.r * Math.sin(q.a)], D = [Math.cos(a), Math.sin(a)];
      const cr = (u, v) => u[0] * v[1] - u[1] * v[0], den = cr(D, [Q[0] - P[0], Q[1] - P[1]]);
      const t = Math.abs(den) < 1e-12 ? 0 : Math.min(1, Math.max(0, -cr(D, P) / den));
      const X = [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
      return { r: Math.hypot(X[0], X[1]), h: p.h + (q.h - p.h) * t, t, A: T.V[p.i], B: T.V[q.i] };
    };
    s.h = (a) => s.chord(a).h;
    s.r = (a) => s.chord(a).r;
    s.at = (a) => { const c = s.chord(a); return { ...mixWeights(c.A, c.B, c.t), n: norm(lerp3(c.A.n, c.B.n, c.t)) }; };
  }

  // ---- the swimmer: skin + swimsuit welded where they share a border (2 mm: the two rip meshes carry their own weights,
  // so the shared border can land a hair apart after the refit)
  const S = new Mesh();
  for (const g of swim) S.append(Mesh.fromGroup(g, 1e-5, () => ({ part: 'swim' })));
  const before = S.loops().length;
  S.weld(0.002);
  log(`${name}: swimmer ${S.V.length} verts, ${S.F.length} tris, border loops ${before} -> ${S.loops().length} after welding the swimsuit in`);

  // ---- clip the swimmer where each teen piece begins
  const nearLeg = (p) => (Math.abs(p[0] - J('LThigh')[0]) < Math.abs(p[0] - J('RThigh')[0]) ? 1 : -1);
  const field = (s) => (p) => {
    if (s.kind === 'arm' && p[0] * s.side < 0.11) return -1;
    if (s.kind === 'leg' && (p[1] > J('Hips')[1] || nearLeg(p) !== s.side)) return -1;
    const q = s.frame.of(p);
    if (s.kind === 'neck' && (q.r > s.rmax * 1.9 || q.h < -0.04)) return -1;
    return q.h - s.h(q.a);
  };
  for (const s of seams) {
    s.cut = S.clip(field(s));
    // a later cut renumbers the vertices: carry the earlier cuts' ids along
    for (const o of seams) if (o !== s && o.cut) o.cut = new Set([...o.cut].map((i) => S.lastRemap[i]).filter((i) => i >= 0));
  }
  // keep the torso: the biggest connected piece (drops what's left of the swimmer's hands, feet and head)
  {
    const comp = triComponents(S.F.flat(), Int32Array.from(S.V.keys())), count = new Map();
    for (const c of comp) count.set(c, (count.get(c) ?? 0) + 1);
    const main = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
    S.F = S.F.filter((_, t) => comp[t] === main);
    const remap = S.compact();
    for (const s of seams) s.cut = new Set([...s.cut].map((i) => remap[i]).filter((i) => i >= 0));
  }
  // the cut loop of each seam
  const loops = S.loops();
  for (const s of seams) {
    s.sloop = loops.find((l) => l.filter((i) => s.cut.has(i)).length > l.length * 0.8);
    if (!s.sloop) throw new Error(`${name}: no swimmer border at the ${s.kind} seam`);
  }
  // ---- blend the swimmer over a band so its cut lands on the teen border (radius, weights, normals)
  const BAND = { arm: 0.035, leg: 0.04, neck: 0.025 };
  S.normals();
  for (const s of seams) {
    const rS = angular(s.sloop.map((i) => { const q = s.frame.of(S.V[i].p); return { a: q.a, v: q.r }; }));
    const fld = field(s), band = BAND[s.kind], onCut = new Set(s.sloop);
    for (let vi = 0; vi < S.V.length; vi++) {
      const v = S.V[vi], cut = onCut.has(vi), f = cut ? 0 : fld(v.p);
      if (!cut && (f < -band || f >= 0)) continue;
      const q = s.frame.of(v.p), k = cut ? 1 : smoothstep(-band, 0, f);
      const dr = (s.r(q.a) - rS(q.a)) * k;
      v.p = s.frame.at(cut ? s.h(q.a) : q.h, q.r + dr, q.a);
      const tw = s.at(q.a);
      const mixed = mixWeights({ j: v.j, w: v.w }, { j: tw.j, w: tw.w }, k);
      v.j = mixed.j; v.w = mixed.w;
      v.seamK = Math.max(v.seamK ?? 0, k);
      v.seamN = k > 0 ? { n: tw.n, k } : v.seamN;
    }
  }
  // tidy: a few relaxation passes inside the swimmer, never on a seam
  const onSeam = new Set(seams.flatMap((s) => s.sloop));
  const inner = [...S.V.keys()].filter((i) => !onSeam.has(i) && (S.V[i].seamK ?? 0) < 0.6);
  smooth(S, inner, 2, 0.35);
  S.normals();
  for (const v of S.V) if (v.seamN) v.n = norm(lerp3(v.n, v.seamN.n, v.seamN.k));

  // ---- one mesh: teen pieces, swimmer, and a zip strip per seam (copies of the teen border with the flat texel)
  const B = new Mesh([], []);
  B.append(T);
  const so = B.append(new Mesh(S.V.map((v) => ({ ...v, uv: flatUV, part: 'swim' })), S.F));
  for (const s of seams) {
    const copies = s.loop.map((i) => B.V.push({ ...T.V[i], uv: flatUV, part: 'strip' }) - 1);
    const out = (p) => { const q = s.frame.of(p); return norm(sub(p, s.frame.at(q.h, 0, q.a))); };
    zip(B, copies, s.sloop.map((i) => i + so), s.frame, out);
  }
  log(`${name}: base body ${B.V.length} verts, ${B.F.length} tris, seams ${seams.map((s) => `${s.kind}${s.side ? (s.side > 0 ? 'L' : 'R') : ''} ${s.loop.length}/${s.sloop.length}`).join(', ')}`);
  return { mesh: B, seams };
}

/**
 * Push the swimmer part of the body inside every garment that covers it, so no body pokes through any top or bottom
 * at rest: cast from the body's axis (spine, legs, upper arms) through each vertex; where a garment's surface is met
 * closer than the vertex plus `margin`, the vertex moves in to sit `margin` under it. The move is smoothed over the
 * surface and fades out toward the seams (teen pieces and seams never move).
 */
export function pushInside(B, garments, axisOf, { margin = 0.004, maxIn = 0.03, it = 3 } = {}) {
  const move = new Map();
  B.V.forEach((v, i) => {
    if (v.part !== 'swim') return;
    const a = axisOf(v.p, v); if (!a) return;
    const d = sub(v.p, a), L = len(d); if (L < 1e-4) return;
    const dir = scl(d, 1 / L);
    let lim = Infinity;
    for (const g of garments) { const h = g.cast(a, dir, 0.004, L + 0.05); if (h) lim = Math.min(lim, h.t); }
    if (lim === Infinity) return;
    const want = lim - margin;
    if (L > want) move.set(i, Math.min(maxIn, L - want));
  });
  if (!move.size) return 0;
  // spread the push over neighbours so the surface stays smooth, fade it with the seam band
  const A = B.adjacency();
  let disp = new Float64Array(B.V.length); for (const [i, m] of move) disp[i] = m;
  for (let k = 0; k < it; k++) {
    const nd = disp.slice();
    B.V.forEach((v, i) => { if (v.part !== 'swim') return; let s = disp[i], n = 1; for (const j of A[i]) { if (B.V[j].part === 'swim') { s += disp[j]; n++; } } nd[i] = Math.max(disp[i], s / n); });
    disp = nd;
  }
  let moved = 0;
  B.V.forEach((v, i) => {
    if (v.part !== 'swim' || disp[i] <= 0) return;
    const a = axisOf(v.p, v); if (!a) return;
    const k = 1 - (v.seamK ?? 0);
    const d = sub(v.p, a), L = len(d); if (L < 1e-4) return;
    v.p = add(a, scl(d, (L - disp[i] * k) / L)); moved++;
  });
  return moved;
}
