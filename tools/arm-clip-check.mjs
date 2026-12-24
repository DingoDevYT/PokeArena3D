// Arm-clipping check for the 3D trainers (docs/customiser/animation.md): skins every frame of every clip on the CPU and
// measures how far the arm sinks below the trainer's own body surface (torso, hips, skirt, legs, bag, head/hair).
//   node tools/arm-clip-check.mjs [--json out.json] [--fps 30] [--clips idle,throw] [--tmin 0.5] <a.glb | folder> [b.glb ...]
//   node tools/arm-clip-check.mjs --clips idle --debug idle --frame 20 public/trainers/red.glb   (the clipping vertices)
// Per clip it prints forearm+hand / distal-upper-arm max depth in cm and the share of frames deeper than 1 cm; then the
// totals the build is judged by (docs/customiser/README.md Phase A: clips under 1 cm, frames over 1 cm, mean per-frame
// worst depth), each with PASS or FAIL. --json also keeps each clip's worst frame (maxAt, at --fps) for turntable checks.
// Arm = vertices whose strongest joint is the forearm, hand, fingers or anything under them, plus the upper arm past
// --tmin of its length (the armpit always folds into the torso). Body = triangles whose three vertices' strongest joints
// are outside both arms and the shoulder caps. A vertex is inside when the closest body triangle faces away from it
// (< 60 deg from its inward normal; back-to-back faces count as outside) and a ray going deeper leaves the body again
// within 60 cm (rejects open shells and flipped normals); depth = distance to that triangle, counted from 5 mm to 15 cm.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const args = process.argv.slice(2), opt = {}, files = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else files.push(args[i]);
// a folder stands for its GLBs (PowerShell passes a *.glb pattern through unexpanded)
for (let i = files.length - 1; i >= 0; i--) if (fs.statSync(files[i]).isDirectory()) files.splice(i, 1, ...fs.readdirSync(files[i]).filter((f) => f.endsWith('.glb')).sort().map((f) => `${files[i]}/${f}`));
const FPS = +(opt.fps ?? 30), ONLY = opt.clips ? opt.clips.split(',') : null;
const PEN = 0.005; // a vertex counts as clipping past 5 mm

// ---------- small column-major mat4 helpers ----------
const M4 = () => new Float64Array(16);
function compose(t, r, s, o) {
  const [x, y, z, w] = r, x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0]; o[3] = 0;
  o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1]; o[7] = 0;
  o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2]; o[11] = 0;
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o;
}
function mul(a, b, o) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function invert(m, o) { // general 4x4 inverse
  const a = m, b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5];
  const b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12];
  const b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
function slerp(a, b, t, o) {
  let [ax, ay, az, aw] = a, [bx, by, bz, bw] = b, c = ax * bx + ay * by + az * bz + aw * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t, k1 = t;
  if (c < 0.9995) { const th = Math.acos(c), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s; }
  o[0] = ax * k0 + bx * k1; o[1] = ay * k0 + by * k1; o[2] = az * k0 + bz * k1; o[3] = aw * k0 + bw * k1;
  const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; for (let i = 0; i < 4; i++) o[i] /= l; return o;
}
function m3q(m) { // rotation part of a column-major 4x4 -> quaternion [x,y,z,w] (columns normalised first)
  const c = [0, 4, 8].map((o) => { const l = Math.hypot(m[o], m[o + 1], m[o + 2]) || 1; return [m[o] / l, m[o + 1] / l, m[o + 2] / l]; });
  const m00 = c[0][0], m10 = c[0][1], m20 = c[0][2], m01 = c[1][0], m11 = c[1][1], m21 = c[1][2], m02 = c[2][0], m12 = c[2][1], m22 = c[2][2], tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y, z, w];
}
const floats = (acc) => { const n = acc.getCount(), e = acc.getElementSize(), out = new Float64Array(n * e), tmp = []; for (let i = 0; i < n; i++) { acc.getElement(i, tmp); for (let k = 0; k < e; k++) out[i * e + k] = tmp[k]; } return out; };

// closest point on triangle (Ericson, Real-Time Collision Detection 5.1.5); writes into o, returns o
function closest(px, py, pz, P, ia, ib, ic, o) {
  const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2], bx = P[ib * 3], by = P[ib * 3 + 1], bz = P[ib * 3 + 2], cx = P[ic * 3], cy = P[ic * 3 + 1], cz = P[ic * 3 + 2];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { o[0] = ax; o[1] = ay; o[2] = az; return o; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { o[0] = bx; o[1] = by; o[2] = bz; return o; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); o[0] = ax + v * abx; o[1] = ay + v * aby; o[2] = az + v * abz; return o; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { o[0] = cx; o[1] = cy; o[2] = cz; return o; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); o[0] = ax + w * acx; o[1] = ay + w * acy; o[2] = az + w * acz; return o; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); o[0] = bx + w * (cx - bx); o[1] = by + w * (cy - by); o[2] = bz + w * (cz - bz); return o; }
  const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn;
  o[0] = ax + abx * v + acx * w; o[1] = ay + aby * v + acy * w; o[2] = az + abz * v + acz * w; return o;
}

// does the ray o + t*d (t in (1 mm, maxT)) leave the body through some triangle (its outward normal along d)?
function exits(ox, oy, oz, dx, dy, dz, P, tris, fn, maxT) {
  for (let t = 0; t < tris.length; t += 3) {
    if (fn[t] * dx + fn[t + 1] * dy + fn[t + 2] * dz <= 0) continue; // entering face
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, sx = ox - P[a], sy = oy - P[a + 1], sz = oz - P[a + 2], u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt > 1e-3 && tt < maxT) return true;
  }
  return false;
}

async function check(file) {
  const doc = await io.read(file), root = doc.getRoot();
  const nodes = root.listNodes(), idx = new Map(nodes.map((n, i) => [n, i])), parent = new Int32Array(nodes.length).fill(-1);
  for (const n of nodes) for (const c of n.listChildren()) parent[idx.get(c)] = idx.get(n);
  const order = []; const visit = (i) => { order.push(i); for (const c of nodes[i].listChildren()) visit(idx.get(c)); };
  for (let i = 0; i < nodes.length; i++) if (parent[i] < 0) visit(i);
  const meshNode = nodes.find((n) => n.getSkin() && n.getMesh()), skin = meshNode.getSkin();
  const joints = skin.listJoints().map((j) => idx.get(j)), jname = skin.listJoints().map((j) => j.getName());
  const ibmA = floats(skin.getInverseBindMatrices()), IBM = joints.map((_, j) => ibmA.subarray(j * 16, j * 16 + 16));
  const jOf = new Map(jname.map((n, j) => [n, j]));
  // joint sets by hierarchy: each arm chain (Arm and below), the lower arm (ForeArm and below), body regions
  const under = (top) => { const s = new Set(), ti = idx.get(skin.listJoints()[jOf.get(top)]); for (let j = 0; j < joints.length; j++) { let p = joints[j]; while (p >= 0 && p !== ti) p = parent[p]; if (p === ti) s.add(j); } return s; };
  const armL = under('LArm'), armR = under('RArm'), lowL = under('LForeArm'), lowR = under('RForeArm');
  const head = jOf.has('Head') ? under('Head') : new Set(), legs = new Set([...(jOf.has('LThigh') ? under('LThigh') : []), ...(jOf.has('RThigh') ? under('RThigh') : [])]);
  const spine = jOf.has('Spine0') ? under('Spine0') : new Set();
  const caps = new Set([...(jOf.has('LShoulder') ? under('LShoulder') : []), ...(jOf.has('RShoulder') ? under('RShoulder') : [])].filter((j) => !armL.has(j) && !armR.has(j)));
  const region = (j) => head.has(j) ? 'head' : legs.has(j) ? 'legs' : /bag/i.test(jname[j]) ? 'bag' : spine.has(j) ? 'torso' : (jname[j] === 'Hips' || jname[j] === 'Waist' || jname[j] === 'Origin') ? 'hips' : 'skirt';
  // geometry (all primitives of the skinned mesh as one vertex list)
  let P0 = [], N0 = [], J = [], W = [], I = [], base = 0;
  for (const prim of meshNode.getMesh().listPrimitives()) {
    const pos = floats(prim.getAttribute('POSITION')), nor = floats(prim.getAttribute('NORMAL')), n = pos.length / 3;
    const sets = []; for (let s = 0; prim.getAttribute(`JOINTS_${s}`); s++) sets.push([floats(prim.getAttribute(`JOINTS_${s}`)), floats(prim.getAttribute(`WEIGHTS_${s}`))]);
    for (let v = 0; v < n; v++) { P0.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N0.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); const jj = [], ww = []; for (const [js, ws] of sets) for (let k = 0; k < 4; k++) if (ws[v * 4 + k] > 0) { jj.push(js[v * 4 + k]); ww.push(ws[v * 4 + k]); } J.push(jj); W.push(ww); }
    const ind = prim.getIndices() ? floats(prim.getIndices()) : Float64Array.from({ length: n }, (_, i) => i);
    for (const k of ind) I.push(k + base);
    base += n;
  }
  const NV = base, dom = new Int32Array(NV);
  for (let v = 0; v < NV; v++) { let b = -1, bw = -1; for (let k = 0; k < J[v].length; k++) if (W[v][k] > bw) { bw = W[v][k]; b = J[v][k]; } dom[v] = b; }
  // bind-space joint heads (inverse of each inverse-bind matrix) for the upper-arm distal test
  const bindHead = (name) => { const m = invert(IBM[jOf.get(name)], M4()); return [m[12], m[13], m[14]]; };
  const tArm = new Float64Array(NV); const kind = new Int8Array(NV); // 0 body, 1 L lower, 2 R lower, 3 L upper distal, 4 R upper distal, -1 ignored (armpit)
  for (const [side, arm, low, kL, kU] of [['L', armL, lowL, 1, 3], ['R', armR, lowR, 2, 4]]) {
    const a = bindHead(side + 'Arm'), e = bindHead(side + 'ForeArm'), d = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    for (let v = 0; v < NV; v++) {
      if (caps.has(dom[v])) { kind[v] = -1; continue; }
      if (!arm.has(dom[v])) continue;
      if (low.has(dom[v])) { kind[v] = kL; continue; }
      const t = ((P0[v * 3] - a[0]) * d[0] + (P0[v * 3 + 1] - a[1]) * d[1] + (P0[v * 3 + 2] - a[2]) * d[2]) / dd;
      tArm[v] = t; kind[v] = t >= +(opt.tmin ?? 0.5) ? kU : -1;
    }
  }
  const tris = []; for (let t = 0; t < I.length; t += 3) if (kind[I[t]] === 0 && kind[I[t + 1]] === 0 && kind[I[t + 2]] === 0) tris.push(I[t], I[t + 1], I[t + 2]);
  const triRegion = []; for (let t = 0; t < tris.length; t += 3) triRegion.push(region(dom[tris[t]]));
  const armVerts = []; for (let v = 0; v < NV; v++) if (kind[v] > 0) armVerts.push(v);
  // twist about the bone axis, relative to the bind pose: elbow (ForeArm vs Arm) and wrist (Hand vs ForeArm)
  const twists = [];
  for (const s of ['L', 'R']) {
    const fing = jname.map((n, j) => [n, j]).filter(([n]) => new RegExp('^' + s + 'Finger[A-Z]0$').test(n)).map(([, j]) => j);
    const nextHand = fing.length ? fing.map((j) => bindHead(jname[j])).reduce((a, b) => a.map((x, k) => x + b[k] / fing.length), [0, 0, 0]) : null;
    for (const [c, p, nx, tag] of [[s + 'ForeArm', s + 'Arm', bindHead(s + 'Hand'), 'elbow'], [s + 'Hand', s + 'ForeArm', nextHand, 'wrist']]) {
      if (!jOf.has(c) || !jOf.has(p) || !nx) continue;
      const ci = jOf.get(c), pi = jOf.get(p), Ic = IBM[ci], ax = [0, 1, 2].map((r) => Ic[r] * nx[0] + Ic[4 + r] * nx[1] + Ic[8 + r] * nx[2] + Ic[12 + r]);
      const l = Math.hypot(...ax); twists.push({ tag: s + tag, ci, pi, ax: ax.map((x) => x / l), bindInv: invert(mul(IBM[pi], invert(Ic, M4()), M4()), M4()) });
    }
  }
  // animation channels
  const rest = nodes.map((n) => ({ t: n.getTranslation(), r: n.getRotation(), s: n.getScale() }));
  const clips = [];
  for (const a of root.listAnimations()) {
    if (ONLY && !ONLY.includes(a.getName())) continue;
    let dur = 0; const ch = [];
    for (const c of a.listChannels()) {
      const s = c.getSampler(), inp = floats(s.getInput()), out = floats(s.getOutput()), n = c.getTargetPath() === 'rotation' ? 4 : 3;
      dur = Math.max(dur, inp[inp.length - 1]);
      ch.push({ node: idx.get(c.getTargetNode()), path: c.getTargetPath(), inp, out, n, interp: s.getInterpolation() });
    }
    clips.push({ name: a.getName(), dur, ch });
  }
  const P = new Float64Array(NV * 3), Nn = new Float64Array(NV * 3), world = nodes.map(() => M4()), local = M4(), jm = joints.map(() => M4()), tmp = [0, 0, 0, 0], cp = [0, 0, 0];
  const res = {};
  for (const clip of clips) {
    const frames = Math.max(1, Math.round(clip.dur * FPS)), per = [];
    for (let f = 0; f <= frames; f++) {
      const time = Math.min(clip.dur, f / FPS), trs = rest.map((r) => ({ t: r.t, r: r.r, s: r.s }));
      for (const c of clip.ch) {
        const { inp, out, n } = c; let i = 0; while (i < inp.length - 2 && inp[i + 1] <= time) i++;
        const cub = c.interp === 'CUBICSPLINE', st = cub ? 3 * n : n, off = cub ? n : 0;
        const v0 = Array.from(out.subarray(i * st + off, i * st + off + n));
        let v = v0;
        if (inp.length > 1 && time > inp[i] && c.interp !== 'STEP') {
          const u = Math.min(1, (time - inp[i]) / (inp[i + 1] - inp[i])), v1 = Array.from(out.subarray((i + 1) * st + off, (i + 1) * st + off + n));
          v = n === 4 ? slerp(v0, v1, u, [0, 0, 0, 0]) : v0.map((x, k) => x + (v1[k] - x) * u);
        }
        const o = trs[c.node]; trs[c.node] = { ...o, [c.path === 'translation' ? 't' : c.path === 'rotation' ? 'r' : 's']: v };
      }
      for (const i of order) { compose(trs[i].t, trs[i].r, trs[i].s, local); if (parent[i] >= 0) mul(world[parent[i]], local, world[i]); else world[i].set(local); }
      for (let j = 0; j < joints.length; j++) mul(world[joints[j]], IBM[j], jm[j]);
      const tw = {}; for (const t of twists) { const cur = mul(invert(world[joints[t.pi]], M4()), world[joints[t.ci]], M4()), d = m3q(mul(t.bindInv, cur, M4())); let a = 2 * Math.atan2(d[0] * t.ax[0] + d[1] * t.ax[1] + d[2] * t.ax[2], d[3]) * 180 / Math.PI; a = ((a + 540) % 360) - 180; tw[t.tag] = a; }
      for (let v = 0; v < NV; v++) {
        let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0; const px = P0[v * 3], py = P0[v * 3 + 1], pz = P0[v * 3 + 2], qx = N0[v * 3], qy = N0[v * 3 + 1], qz = N0[v * 3 + 2];
        for (let k = 0; k < J[v].length; k++) { const m = jm[J[v][k]], w = W[v][k]; x += w * (m[0] * px + m[4] * py + m[8] * pz + m[12]); y += w * (m[1] * px + m[5] * py + m[9] * pz + m[13]); z += w * (m[2] * px + m[6] * py + m[10] * pz + m[14]); nx += w * (m[0] * qx + m[4] * qy + m[8] * qz); ny += w * (m[1] * qx + m[5] * qy + m[9] * qz); nz += w * (m[2] * qx + m[6] * qy + m[10] * qz); }
        P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; Nn[v * 3] = nx; Nn[v * 3 + 1] = ny; Nn[v * 3 + 2] = nz;
      }
      // grid of body triangles
      const CELL = 0.05, grid = new Map(), key = (a, b, c) => (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
      const fn = new Float64Array(tris.length); // face normals (outward by the vertex normals)
      for (let t = 0; t < tris.length; t += 3) {
        const a = tris[t], b = tris[t + 1], c = tris[t + 2];
        const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const sx = Nn[a * 3] + Nn[b * 3] + Nn[c * 3], sy = Nn[a * 3 + 1] + Nn[b * 3 + 1] + Nn[c * 3 + 1], sz = Nn[a * 3 + 2] + Nn[b * 3 + 2] + Nn[c * 3 + 2];
        if (nx * sx + ny * sy + nz * sz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        fn[t] = nx; fn[t + 1] = ny; fn[t + 2] = nz;
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (const q of [a, b, c]) { x0 = Math.min(x0, P[q * 3]); x1 = Math.max(x1, P[q * 3]); y0 = Math.min(y0, P[q * 3 + 1]); y1 = Math.max(y1, P[q * 3 + 1]); z0 = Math.min(z0, P[q * 3 + 2]); z1 = Math.max(z1, P[q * 3 + 2]); }
        for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) for (let gy = Math.floor(y0 / CELL); gy <= Math.floor(y1 / CELL); gy++) for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          const k = key(gx, gy, gz); let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(t);
        }
      }
      const fr = { f, L: 0, R: 0, UL: 0, UR: 0, n: 0, reg: '', by: {}, tw }; let worst = 0, rejected = 0;
      for (const v of armVerts) {
        const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], gx = Math.floor(px / CELL), gy = Math.floor(py / CELL), gz = Math.floor(pz / CELL);
        let best = Infinity, bt = -1, inside = false; const seen = new Set();
        for (let ring = 0; ring <= 3; ring++) {
          for (let ix = gx - ring; ix <= gx + ring; ix++) for (let iy = gy - ring; iy <= gy + ring; iy++) for (let iz = gz - ring; iz <= gz + ring; iz++) {
            if (Math.max(Math.abs(ix - gx), Math.abs(iy - gy), Math.abs(iz - gz)) !== ring) continue;
            const L = grid.get(key(ix, iy, iz)); if (!L) continue;
            for (const t of L) {
              if (seen.has(t)) continue; seen.add(t);
              closest(px, py, pz, P, tris[t], tris[t + 1], tris[t + 2], cp);
              const dx = px - cp[0], dy = py - cp[1], dz = pz - cp[2], d = Math.hypot(dx, dy, dz);
              const cosv = d > 1e-9 ? (dx * fn[t] + dy * fn[t + 1] + dz * fn[t + 2]) / d : 1, isIn = cosv < -0.5;
              if (d < best - 5e-4) { best = d; bt = t; inside = isIn; } else if (d < best + 5e-4 && !isIn) inside = false; // back-to-back faces: outside wins
            }
          }
          if (best <= ring * CELL) break;
        }
        if (!inside || bt < 0 || best < PEN || best > 3 * CELL) continue;
        // confirm: going deeper (against the closest face's outward normal) must leave the body again within 60 cm,
        // else the vertex sits outside an open shell or a face with flipped normals
        if (!opt['no-ray'] && !exits(px, py, pz, -fn[bt], -fn[bt + 1], -fn[bt + 2], P, tris, fn, 0.6)) { rejected++; continue; }
        const k = kind[v]; fr.n++;
        if (opt.debug && clip.name === opt.debug && f === +(opt.frame ?? 0)) (fr.dbg ??= []).push([+(best * 100).toFixed(1), jname[dom[v]], jname[dom[tris[bt]]], jname[dom[tris[bt + 1]]], triRegion[bt / 3], [px, py, pz].map((x) => +x.toFixed(3)), 'bind', [P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]].map((x) => +x.toFixed(3)), J[v].map((j, k) => jname[j] + ':' + W[v][k].toFixed(2)).join(' '), 't=' + tArm[v].toFixed(2)]);
        if (k === 1) fr.L = Math.max(fr.L, best); else if (k === 2) fr.R = Math.max(fr.R, best); else if (k === 3) fr.UL = Math.max(fr.UL, best); else fr.UR = Math.max(fr.UR, best);
        if (best > worst) { worst = best; fr.reg = triRegion[bt / 3]; }
        const rg = triRegion[bt / 3] + (k <= 2 ? '' : '^'); fr.by[rg] = Math.max(fr.by[rg] ?? 0, best);
      }
      fr.rej = rejected; per.push(fr);
      if (fr.dbg) {
        const wp = (n) => { const m = world[joints[jOf.get(n)]]; return [m[12], m[13], m[14]].map((x) => +x.toFixed(3)); };
        console.log('joints', ['Hips', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand'].filter((n) => jOf.has(n)).map((n) => n + ' ' + wp(n)).join(' | '));
        fr.dbg.sort((a, b) => b[0] - a[0]); console.log(clip.name, f, 'height', Math.max(...Array.from({ length: NV }, (_, v) => P[v * 3 + 1])).toFixed(3), JSON.stringify(fr.dbg.slice(0, 25))); }
    }
    const low = per.map((p) => Math.max(p.L, p.R)), up = per.map((p) => Math.max(p.UL, p.UR)), any = per.map((p, i) => Math.max(low[i], up[i]));
    const wf = any.indexOf(Math.max(...any)), regs = {}; for (const p of per) if (p.reg) regs[p.reg] = (regs[p.reg] || 0) + 1;
    const nOver = any.filter((d) => d > 0.01).length;
    res[clip.name] = {
      // lowMax/upMax are rounded for reading; maxCm, meanMax and over1cm keep the precision the totals are judged on
      frames: per.length, lowMax: +(Math.max(...low) * 100).toFixed(1), upMax: +(Math.max(...up) * 100).toFixed(1), maxCm: +(Math.max(...any) * 100).toFixed(4),
      maxAt: wf, meanMax: +(any.reduce((a, b) => a + b, 0) / per.length * 100).toFixed(4), over1cm: +(nOver / per.length).toFixed(4), framesOver1cm: nOver,
      verts: Math.max(...per.map((p) => p.n)), rejected: Math.max(...per.map((p) => p.rej)), regions: regs, twist: Object.fromEntries(twists.map((t) => [t.tag, Math.round(Math.max(...per.map((p) => Math.abs(p.tw[t.tag] ?? 0))))])), regMax: Object.fromEntries([...new Set(per.flatMap((p) => Object.keys(p.by)))].map((r) => [r, +(Math.max(...per.map((p) => p.by[r] ?? 0)) * 100).toFixed(1)])), Lmax: +(Math.max(...per.map((p) => p.L)) * 100).toFixed(1), Rmax: +(Math.max(...per.map((p) => p.R)) * 100).toFixed(1),
    };
  }
  return { file: file.split(/[\\/]/).pop(), verts: NV, bodyTris: tris.length / 3, armVerts: armVerts.length, clips: res };
}

const all = [];
for (const f of files) {
  const t0 = Date.now(), r = await check(f); all.push(r);
  const cells = Object.entries(r.clips).map(([k, v]) => `${k} ${v.lowMax}/${v.upMax}${v.over1cm ? ` (${Math.round(v.over1cm * 100)}%)` : ''}`).join(' | ');
  console.log(`${r.file.padEnd(16)} ${cells}  [${((Date.now() - t0) / 1000).toFixed(1)} s]`);
}
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(all, null, 1));
// totals over every trainer-clip (each clip weighs the same, as in animation.md section 3.1; the frame-weighted share
// is shown beside it), on the unrounded per-clip values
const cl = all.flatMap((r) => Object.values(r.clips));
if (cl.length) {
  const mean = (k) => cl.reduce((a, v) => a + v[k], 0) / cl.length;
  const under = cl.filter((v) => v.maxCm < 1).length, share = mean('over1cm') * 100, worst = mean('meanMax');
  const shareF = cl.reduce((a, v) => a + v.framesOver1cm, 0) / cl.reduce((a, v) => a + v.frames, 0) * 100;
  console.log(`clips under 1 cm ${under}/${cl.length} | frames over 1 cm ${share.toFixed(1)} % (frame-weighted ${shareF.toFixed(1)} %) | ` +
    `mean per-frame worst ${worst.toFixed(2)} cm | mean per-clip max, forearm+hand ${mean('lowMax').toFixed(2)} cm (worst ${Math.max(...cl.map((v) => v.lowMax))}), ` +
    `upper arm ${mean('upMax').toFixed(2)} cm (worst ${Math.max(...cl.map((v) => v.upMax))})`);
  // the Phase A targets (docs/customiser/README.md) are for all 17 trainers x 8 clips; a smaller run scales the clip count
  const need = Math.ceil(cl.length * 100 / 136), ok = (b) => (b ? 'PASS' : 'FAIL');
  console.log(`Phase A: clips under 1 cm ${under} >= ${need} ${ok(under >= need)} | frames over 1 cm ${share.toFixed(1)} % <= 15 % ${ok(share <= 15)} | ` +
    `mean per-frame worst ${worst.toFixed(2)} cm <= 0.6 cm ${ok(worst <= 0.6)}${cl.length === 136 ? '' : ` (100/136 scaled to ${cl.length} clips)`}`);
}
