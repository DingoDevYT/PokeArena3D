// The trainer customiser's part builder (docs/customiser/README.md Phases 0.2 and 1, architecture.md §3-6).
// Reads the Let's Go rigs listed in tools/avatar/sources.json and writes public/avatar/:
//   index.json        the rig (gf-teen-1: Chase's 82 joints, game names, metres), slots, palettes, every part, presets,
//                     which body triangles each garment hides (occl), the hats' clip maps
//   mesh/<id>.glb     one skinned part on the shared skeleton (no texture; EXT_meshopt_compression)
//   tex/<id>.webp     base colours (player-kit sheets whole, NPC atlases cropped to the part)
//   mask/<id>.webp    dye masks (R skin, G hair or fringe shadow, B iris), lossless
//   thumb/<id>.webp   item tiles, baked in lab.html?avatar and kept across builds (tools/avatar/thumbs.mjs)
// Donors on the player skeleton or a 6% bigger copy of it are re-bound by joint name (vertex = sum of w * Rig(joint) * S
// * Donor(joint)^-1; S scales the bigger template's body, heads keep their size). The two swimmers (adult skeletons) are
// refit with per-bone scales into the base bodies (tools/avatar/basebody.mjs). Face parts carry their own face-joint
// rests (jaw, lips: they differ per character); hair, bag and skirt chains come with the part that uses them. Every NPC
// outfit splits into a top and a bottom (and shoes), so any top goes with any bottom over the full base body; what each
// garment covers is hidden from the body by an index rebuild at runtime; the body is pulled in under it (checked as the
// lab's QA checks it: refinePull) and a wide skirt holds the arms out (armSpread). Then tools/avatar-check.mjs validates it.
//   node tools/build-avatar.mjs            (V=1: every fit test's numbers; MASK_PREVIEW=1: masks as PNG in reports/cu1-dev)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { RayMesh, borderLoops, weldIds } from './avatar/geom.mjs';
import { assembleBody } from './avatar/basebody.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/avatar/sources.json'), 'utf8'));
// written to a staging folder (outside the deployed and committed trees) and swapped in at the end, so a failed build
// never leaves the site without its parts. The swap deletes the old folder, so it may only ever be public/avatar.
const DST = path.resolve(ROOT, SRC.out), OUT = path.join(ROOT, 'node_modules/.cache/avatar-build'), OLD = `${OUT}-old`;
if (DST !== path.join(ROOT, 'public', 'avatar')) throw new Error(`sources.json "out" must be public/avatar (got ${SRC.out})`);
const CM = 0.01;
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const quiet = new Logger(Logger.Verbosity.WARN);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const log = (...a) => console.log(...a);

// ---------------------------------------------------------------- 4x4 maths (column-major, like glTF)
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
function inv(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
}
function trs(t, q, s = [1, 1, 1]) {
  const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [(1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0, t[0], t[1], t[2], 1];
}
function decompose(m) {
  const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const r = [m[0] / sx, m[1] / sx, m[2] / sx, m[4] / sy, m[5] / sy, m[6] / sy, m[8] / sz, m[9] / sz, m[10] / sz];
  const [m11, m21, m31, m12, m22, m32, m13, m23, m33] = r, tr = m11 + m22 + m33;
  let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s]; }
  else if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); q = [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s]; }
  else if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); q = [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s]; }
  else { const s = 2 * Math.sqrt(1 + m33 - m11 - m22); q = [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s]; }
  const ql = Math.hypot(...q); q = q.map((v) => v / ql);
  if (q[3] < 0) q = q.map((v) => -v);
  return { t: [m[12], m[13], m[14]], q, s: [sx, sy, sz] };
}
const xfP = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
function normalMat(m) {   // inverse transpose of the 3x3, as a 3x3 (column-major)
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g), G = b * f - c * e, H = -(a * f - c * d), K = a * e - b * d;
  return [A / det, D / det, G / det, B / det, E / det, H / det, C / det, F / det, K / det].map((v, k, s) => s[[0, 3, 6, 1, 4, 7, 2, 5, 8][k]]);
}
const toM = (m) => { const o = m.slice(); o[12] *= CM; o[13] *= CM; o[14] *= CM; return o; };   // cm -> m (rigid matrices)
const scaleM = (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];

// ---------------------------------------------------------------- donors
const isMeshBone = (n) => /^tr\d{4}_\d\d/.test(n);
async function loadDonor(id) {
  const spec = SRC.donors[id];
  const doc = await io.read(path.resolve(ROOT, spec.glb)), root = doc.getRoot(), nodes = root.listNodes();
  const parent = new Map(); for (const n of nodes) for (const c of n.listChildren()) parent.set(c, n);
  const world = new Map();
  const W = (n) => { if (world.has(n)) return world.get(n); const l = trs(n.getTranslation(), n.getRotation(), n.getScale()), p = parent.get(n); const m = p ? mul(W(p), l) : l; world.set(n, m); return m; };
  const skin = root.listSkins()[0], joints = skin.listJoints();
  const J = new Map();
  for (const j of joints) J.set(j.getName(), { node: j, world: W(j), parent: parent.get(j)?.getName() ?? null });
  const meshes = new Map();
  for (const n of nodes) if (n.getMesh()) meshes.set(n.getName().replace(/^tr\d{4}_\d\d_/, '').replace(/Skin$/, ''), n);
  return { id, spec, doc, J, joints, meshes, W, texDir: path.resolve(ROOT, spec.tex) };
}
const donors = {};
for (const id of Object.keys(SRC.donors)) donors[id] = await loadDonor(id);
log('donors', Object.keys(donors).length);

// ---------------------------------------------------------------- the rig (gf-teen-1)
const RD = donors[SRC.rig];
const dropRig = (n) => isMeshBone(n) || /^Hair[AB]$/.test(n) || /^Bag/.test(n);
const rigNames = [];
{
  const walk = (node) => { const n = node.getName(); if (RD.J.has(n) && !dropRig(n)) rigNames.push(n); for (const c of node.listChildren()) walk(c); };
  walk(RD.J.get('Origin').node);
}
const rigIndex = new Map(rigNames.map((n, i) => [n, i]));
const rigParent = (n) => { const p = RD.J.get(n).parent; return rigIndex.has(p) ? p : null; };
const headSet = new Set();   // Head and every rig joint under it: the face (jaw, lips, teeth, head locators)
for (const n of rigNames) { let a = n; while (a && a !== 'Head') a = rigParent(a); if (a === 'Head') headSet.add(n); }
const rigWorldCm = new Map(rigNames.map((n) => [n, RD.J.get(n).world]));
// the root (Origin) is exported as identity (architecture.md §3 S1): the converted file turns it -90 deg about Z (the
// GF root's basis), so that turn is baked into its children's rests. World rests don't change; only the locals of
// Origin and its direct children do, so a clip baked for this rig (README 0.3) keys plain Y-up, +Z-facing rotations.
const rootT = (() => { const w = toM(rigWorldCm.get(rigNames[0])); return [w[12], w[13], w[14]]; })();
const rigJoints = rigNames.map((n) => {
  const node = RD.J.get(n).node, p = rigParent(n);
  const l = !p ? { t: rootT, q: [0, 0, 0, 1] }
    : p === rigNames[0] ? decompose(mul(inv(trs(rootT, [0, 0, 0, 1])), toM(rigWorldCm.get(n))))
    : { t: node.getTranslation().map((v) => v * CM), q: node.getRotation(), s: node.getScale() };
  return { n, p: p ? rigIndex.get(p) : -1, t: l.t.map((v) => +v.toFixed(6)), r: l.q.map((v) => +v.toFixed(7)), face: headSet.has(n) && n !== 'Head' ? 1 : undefined };
});
const rigWorldM = new Map();
for (const j of rigJoints) { const l = trs(j.t, j.r); rigWorldM.set(j.n, j.p < 0 ? l : mul(rigWorldM.get(rigJoints[j.p].n), l)); }
log('rig joints', rigNames.length, '| face joints', headSet.size - 1);

// ---------------------------------------------------------------- re-binding: donor joint -> rig
// the joint a bone points at (for per-bone refit scales); 'thighs' = between the two thighs
const CHILD = { Waist: 'Spine2', Spine1: 'Spine2', Spine2: 'Spine3', Spine3: 'Neck', Neck: 'Head', Hips: 'thighs' };
for (const s of ['L', 'R']) Object.assign(CHILD, { [`${s}Shoulder`]: `${s}Arm`, [`${s}Arm`]: `${s}ForeArm`, [`${s}ForeArm`]: `${s}Hand`, [`${s}Thigh`]: `${s}Leg`, [`${s}Leg`]: `${s}Foot`, [`${s}Foot`]: `${s}Toe` });
/** Donor joint -> rig: F = Rig(joint) * S * Donor(joint)^-1. S is uniform (the body-height ratio; heads keep their
 *  size) unless `scales` names the joint: [along, across] its bone, in the donor joint's own frame (Tier B refit of a
 *  donor with other proportions, architecture.md §4.4 step 1). */
function mapperFor(D, scales = null) {
  const Wd = (n) => D.J.get(n).world, Wc = (n) => rigWorldCm.get(n);
  const s0 = Wc('Head')[13] / Wd('Head')[13], s = Math.abs(s0 - 1) < 0.005 ? 1 : s0;
  const FH = mul(Wc('Head'), inv(Wd('Head')));
  const rigAnc = (n) => { let p = D.J.get(n)?.parent; while (p && !rigIndex.has(p)) p = D.J.get(p)?.parent; return p ?? null; };
  const S = (n) => {
    const sc = scales?.[n]; if (!sc) return scaleM(s);
    const [al, ac] = sc, w = Wd(n), ch = CHILD[n];
    let dW = [0, 1, 0];
    if (ch === 'thighs') { const a = Wd('LThigh'), b = Wd('RThigh'); dW = [(a[12] + b[12]) / 2 - w[12], (a[13] + b[13]) / 2 - w[13], (a[14] + b[14]) / 2 - w[14]]; }
    else if (ch) { const c = Wd(ch); dW = [c[12] - w[12], c[13] - w[13], c[14] - w[14]]; }
    // the bone direction in the joint's own frame (columns of its rotation are its axes in world space)
    const cols = [0, 1, 2].map((k) => { const v = [w[k * 4], w[k * 4 + 1], w[k * 4 + 2]], l = Math.hypot(...v); return v.map((x) => x / l); });
    let d = cols.map((c) => c[0] * dW[0] + c[1] * dW[1] + c[2] * dW[2]); const dl = Math.hypot(...d) || 1; d = d.map((x) => x / dl);
    const m = I4();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[c * 4 + r] = (r === c ? ac : 0) + (al - ac) * d[r] * d[c];
    return m;
  };
  const cache = new Map();
  const F = (n) => {
    let f = cache.get(n); if (f) return f;
    if (rigIndex.has(n)) f = headSet.has(n) ? FH : mul(mul(Wc(n), S(n)), inv(Wd(n)));
    else { const a = rigAnc(n); f = a ? F(a) : I4(); }
    cache.set(n, f); return f;
  };
  // Hair hanging below a refit adult's neck: the head keeps its size, so hair riding on it would keep its full length on
  // the shorter body (Sabrina's reached the floor). Below the neck its height follows the body's refit instead, piecewise
  // between the donor's and the rig's neck, chest, waist, knee, ankle and the floor (cm in, cm out); the rigid head's
  // offset at the neck fades out by the hips.
  const LAND = ['Neck', 'Spine3', 'Spine1', 'Hips', 'LLeg', 'LFoot'];
  const ya = [...LAND.map((n) => Wd(n)[13]), 0], yt = [...LAND.map((n) => Wc(n)[13]), 0];
  const off = (Wc('Head')[13] - (Wd('Head')[13] - ya[0])) - yt[0];
  const hangY = (yDonor, yRigid) => {
    if (!scales || yDonor >= ya[0]) return yRigid;
    let k = 0; while (k < ya.length - 2 && yDonor < ya[k + 1]) k++;
    const t = Math.min(1, Math.max(0, (ya[k] - yDonor) / ((ya[k] - ya[k + 1]) || 1)));
    const fade = Math.min(1, Math.max(0, (yDonor - ya[3]) / ((ya[0] - ya[3]) || 1)));
    return yt[k] + (yt[k + 1] - yt[k]) * t + off * fade;
  };
  return { F, s, FH, rigAnc, Wd, hangY, neckY: ya[0] };
}

// ---------------------------------------------------------------- mesh building
const MESHES = new Map();   // id -> built mesh
const MOVED = new Map();    // '<id>#fit' -> a garment as the deepest layering moves can leave it (fitId), for the body's fit
/** body region of a rig joint (a vertex's strongest one; chains count as the rig joint they hang from) */
const regionOf = (n) => !n ? 'torso' : headSet.has(n) ? 'head' : /(Arm|Hand|Finger)/.test(n) ? 'arm' : /(Thigh|Leg|Foot|Toe)/.test(n) ? 'leg' : 'torso';
const kindOf = (tex) => /_skin_col/.test(tex) ? 'skin' : /_eye_col/.test(tex) ? 'eye' : /_hair_col/.test(tex) ? 'hair' : 'cloth';
const texName = (mat) => mat?.getBaseColorTexture()?.getName() || (() => { try { return JSON.parse(mat.getExtras().gfb).textureMaps.find((t) => t.sampler === 'L0ColTex').texture; } catch { return 'none'; } })();

/** Map one donor's primitives onto the rig. sel: node names (or node:material). face: a face part (keeps donor face rests). */
/** keep(node, prim, tri): only those triangles (a garment split into top / bottom / shoes by UV island) */
/** follow: a long cape or long hair down the back (sources.json npc.<id>.follow names its meshes) swings back out of the
 *  legs' way. Its points from the hips down ride more and more (all of it by the knee) on one bone of the part's own,
 *  '<id>_Sway', made at the pelvis (the Hips joint's rest, so it rides with the pelvis); the runtime turns that bone back
 *  as far as the leg that reaches furthest back (src/avatar/assemble.ts sway: a cheap procedural lag, no simulation).
 *  At rest nothing moves. SWAY is the joint name the weights use until buildMesh names it after the part. */
const SWAY = '@sway';
const smooth01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
function followLegs(list, y) {
  const Y = (n) => rigWorldM.get(n)[13], hip = Y('LThigh'), knee = Y('LLeg');
  if (y >= hip) return list;
  const f = smooth01((hip - y) / (hip - knee));
  let out = list.map(([nm, w]) => [nm, w * (1 - f)]);
  out.push([SWAY, f]);
  out = out.filter(([, w]) => w >= 0.005).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sw = out.reduce((a, [, w]) => a + w, 0);
  return out.map(([nm, w]) => [nm, w / sw]);
}
function buildMesh(id, donorId, sels, { face = false, chainSlot = null, scales = null, fold = false, temp = false, keep = null, hang = false, follow = null } = {}) {
  const D = donors[donorId], M = mapperFor(D, scales);
  const groups = new Map();   // texture name -> group
  const jointKind = new Map();   // part joint name -> { kind, src }
  const useJoint = (name) => {
    // a face joint in a non-face part (a neck under the chin, weighted to the jaw) rides on whatever face is worn: at
    // rest every bone x its inverse is identity, so only the jaw pivot of a later clip differs, by millimetres
    if (rigIndex.has(name)) { jointKind.set(name, { kind: face && headSet.has(name) && name !== 'Head' ? 'face' : 'rig', src: name }); return name; }
    if (name === SWAY) { const pn = `${id}_Sway`; jointKind.set(pn, { kind: 'sway', src: 'Hips' }); return pn; }
    if (isMeshBone(name)) throw new Error(`${id}: weighted to mesh bone ${name}`);
    const pn = `${id}_${name}`;
    if (!jointKind.has(pn)) {
      jointKind.set(pn, { kind: 'chain', src: name });
      // its ancestors up to the rig come too
      let p = D.J.get(name).parent; while (p && !rigIndex.has(p)) { useJoint(p); p = D.J.get(p).parent; }
    }
    return pn;
  };
  for (const sel of sels) {
    // node[:material][=group]: a group keeps its own primitive even when it shares a texture (a face's mouth)
    const [spec, tag = ''] = sel.split('='), [nodeName, matName] = spec.split(':');
    const node = D.meshes.get(nodeName);
    if (!node) throw new Error(`${donorId}: no mesh ${nodeName}`);
    let primNo = -1;
    for (const prim of node.getMesh().listPrimitives()) {
      primNo++;
      const mat = prim.getMaterial();
      if (matName && mat?.getName() !== matName) continue;
      const ix = prim.getIndices().getArray(), pn = primNo;
      const keepT = keep ? (t) => keep(nodeName, pn, t) : () => true;
      const used = new Int32Array(prim.getAttribute('POSITION').getCount()).fill(-1);
      let any = false;
      for (let t = 0; t < ix.length / 3; t++) if (keepT(t)) { any = true; used[ix[t * 3]] = used[ix[t * 3 + 1]] = used[ix[t * 3 + 2]] = 0; }
      if (!any) continue;
      const tex = texName(mat), kind = kindOf(tex), key = tag ? `${tex}=${tag}` : tex;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { tex, kind, tag, mat: mat?.getName(), pos: [], nor: [], uv: [], jn: [], jw: [], reg: [], idx: [], cull: (() => { try { return JSON.parse(mat.getExtras().gfb).common.CullMode; } catch { return null; } })() }));
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), JJ = prim.getAttribute('JOINTS_0'), WW = prim.getAttribute('WEIGHTS_0');
      const n = P.getCount(), p = [], nn = [], u = [], jj = [], ww = [];
      for (let i = 0; i < n; i++) {
        if (used[i] < 0) continue;
        used[i] = g.pos.length / 3;
        P.getElement(i, p); N.getElement(i, nn); U.getElement(i, u); JJ.getElement(i, jj); WW.getElement(i, ww);
        const acc = new Map();
        // fold: weights on the donor's own bones (chains) go to the rig joint they hang from (intermediate meshes)
        for (let k = 0; k < 4; k++) if (ww[k] > 0) { let nm = D.joints[jj[k]].getName(); if (fold && !rigIndex.has(nm)) nm = M.rigAnc(nm) ?? 'Origin'; acc.set(nm, (acc.get(nm) ?? 0) + ww[k]); }
        let list = [...acc.entries()].filter(([, w]) => w >= 0.005).sort((a, b) => b[1] - a[1]).slice(0, 4);
        if (!list.length) list = [[[...acc.entries()].sort((a, b) => b[1] - a[1])[0][0], 1]];
        const sum = list.reduce((s, [, w]) => s + w, 0);
        list = list.map(([nm, w]) => [nm, w / sum]);
        const Mx = new Array(16).fill(0);
        for (const [nm, w] of list) { const f = M.F(nm); for (let k = 0; k < 16; k++) Mx[k] += w * f[k]; }
        const q = xfP(Mx, p[0], p[1], p[2]), nm3 = normalMat(Mx);
        if (hang && scales && p[1] < M.neckY) {
          q[1] = M.hangY(p[1], q[1]);
          // and it rides on the chest, not the head: hair down the back would otherwise swing out with every nod and lean
          // (a run's forward lean put Sabrina's tips in the ground). Full by 12 cm under the neck. Further down it hangs:
          // more and more of it stays with the rig's root (up to 70 % at 60 cm), so a lean leaves the tips trailing behind
          // instead of lifting them like a plank. The rest pose is unchanged
          const f = Math.min(1, (M.neckY - p[1]) / 12), g = 0.7 * Math.min(1, Math.max(0, (M.neckY - p[1]) / 60));
          list = list.map(([nm, w]) => [nm, w * (1 - f)]);
          for (const [nm, w] of [['Spine3', f * (1 - g)], ['Origin', f * g]]) {
            const at = list.findIndex(([n2]) => n2 === nm);
            if (at >= 0) list[at][1] += w; else list.push([nm, w]);
          }
          list = list.filter(([, w]) => w >= 0.005).sort((a, b) => b[1] - a[1]).slice(0, 4);
          const sw = list.reduce((s, [, w]) => s + w, 0); list = list.map(([nm, w]) => [nm, w / sw]);
        }
        if (follow?.includes(nodeName)) list = followLegs(list, q[1] * CM);
        let nx = nm3[0] * nn[0] + nm3[3] * nn[1] + nm3[6] * nn[2], ny = nm3[1] * nn[0] + nm3[4] * nn[1] + nm3[7] * nn[2], nz = nm3[2] * nn[0] + nm3[5] * nn[1] + nm3[8] * nn[2];
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        g.pos.push(q[0] * CM, q[1] * CM, q[2] * CM); g.nor.push(nx, ny, nz); g.uv.push(u[0], u[1]);
        const names = list.map(([nm]) => useJoint(nm)), wts = list.map(([, w]) => w);
        while (names.length < 4) { names.push(null); wts.push(0); }
        g.jn.push(...names); g.jw.push(...wts);
        g.reg.push(regionOf(rigIndex.has(list[0][0]) ? list[0][0] : M.rigAnc(list[0][0])));
      }
      for (let t = 0; t < ix.length / 3; t++) if (keepT(t)) g.idx.push(used[ix[t * 3]], used[ix[t * 3 + 1]], used[ix[t * 3 + 2]]);
    }
  }
  if (!groups.size) throw new Error(`${id}: no primitives for ${sels.join(',')}`);
  if (face) for (const n of headSet) if (n !== 'Head') jointKind.set(n, { kind: 'face', src: n });
  // world rests (metres) of every joint the part uses, and of every ancestor the file needs
  const rest = new Map();
  const restOf = (pn) => {
    if (rest.has(pn)) return rest.get(pn);
    const k = jointKind.get(pn);
    let w;
    if (!k || k.kind === 'rig') w = rigWorldM.get(pn);
    else if (k.kind === 'sway') w = rigWorldM.get('Hips');
    else if (k.kind === 'face') w = toM(mul(M.FH, M.Wd(k.src)));
    else { const f = M.F(k.src), d = decompose(mul(f, M.Wd(k.src))); w = toM(trs(d.t, d.q)); }
    rest.set(pn, w); return w;
  };
  const parentOf = (pn) => {
    const k = jointKind.get(pn);
    if (k?.kind === 'sway') return 'Hips';
    if (!k || k.kind !== 'chain') return rigParent(pn);
    const p = D.J.get(k.src).parent; return rigIndex.has(p) ? p : `${id}_${p}`;
  };
  // the file's node set: used joints + ancestors to Origin
  const fileNodes = new Set();
  for (const pn of jointKind.keys()) { let a = pn; while (a && !fileNodes.has(a)) { fileNodes.add(a); a = parentOf(a); } }
  const order = [...fileNodes].sort((a, b) => depth(a) - depth(b) || String(a).localeCompare(String(b)));
  function depth(a) { let d = 0; for (let p = parentOf(a); p; p = parentOf(p)) d++; return d; }
  const nodes = order.map((pn) => {
    const w = restOf(pn), p = parentOf(pn), l = p ? mul(inv(restOf(p)), w) : w, d = decompose(l);
    return { name: pn, parent: p, t: d.t, q: d.q, s: d.s, world: w };
  });
  const skinJoints = [...jointKind.keys()].sort((a, b) => (rigIndex.get(a) ?? 1000 + order.indexOf(a)) - (rigIndex.get(b) ?? 1000 + order.indexOf(b)));
  const chains = skinJoints.filter((n) => ['chain', 'sway'].includes(jointKind.get(n).kind));
  const built = { id, donor: donorId, groups: [...groups.values()], nodes, skinJoints, chains, chainSlot, face, scale: M.s, jointKind, rest };
  if (!temp) MESHES.set(id, built);
  return built;
}

// ---------------------------------------------------------------- dev: base bodies only (BODY_ONLY=1), as preview GLBs
if (process.env.BODY_ONLY) {
  const { assembleBody } = await import('./avatar/basebody.mjs');
  const Jm = (n) => { const m = rigWorldM.get(n); return [m[12], m[13], m[14]]; };
  const dir = path.join(ROOT, 'reports/cu1-dev'); fs.mkdirSync(dir, { recursive: true });
  for (const [key, Bd] of Object.entries(SRC.bodies)) {
    if (key.startsWith('//')) continue;
    const teen = buildMesh(`bodysrc_${key}`, Bd.teen, Bd.pieces, { temp: true });
    const swim = buildMesh(`swimsrc_${key}`, Bd.swim, Bd.fill, { scales: Bd.scales, fold: true, temp: true });
    log('teen groups', teen.groups.map((g) => `${g.tex} ${g.idx.length / 3}`).join(', '), '| swim groups', swim.groups.map((g) => `${g.tex} ${g.idx.length / 3}`).join(', '));
    const tg = teen.groups[0];
    const { mesh } = assembleBody({ teen: tg, swim: swim.groups, J: Jm, flatUV: [0.98, 0.98], log, name: `body.${key}` });
    // preview: vertex colours by origin (teen / swimmer / zip strip)
    const doc = new Document().setLogger(quiet), buf = doc.createBuffer();
    const col = { teen: [0.9, 0.6, 0.45, 1], swim: [0.5, 0.7, 0.9, 1], strip: [0.95, 0.2, 0.2, 1] };
    const P = new Float32Array(mesh.V.flatMap((v) => v.p)), N = new Float32Array(mesh.V.flatMap((v) => v.n)), C = new Float32Array(mesh.V.flatMap((v) => col[v.part] ?? [1, 1, 1, 1]));
    const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(N).setBuffer(buf))
      .setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(C).setBuffer(buf)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(mesh.F.flat())).setBuffer(buf));
    const scene = doc.createScene(); scene.addChild(doc.createNode(`body_${key}`).setMesh(doc.createMesh(`body_${key}`).addPrimitive(prim)));
    fs.writeFileSync(path.join(dir, `body_${key}.glb`), await io.writeBinary(doc));
    log('wrote', `reports/cu1-dev/body_${key}.glb`);
  }
  process.exit(0);
}

// UVs: eye sheets are cropped to their left column's open / half / closed rows (512 x 768): u x2, v from the
// repeat-wrapped cell (-1..-0.75) to 0..1/3, one row = 1/3. Everything else must sit in 0..1.
function eyeUV(g) {
  for (let i = 0; i < g.uv.length; i += 2) {
    const u = g.uv[i], v = g.uv[i + 1];
    if (u < -0.002 || u > 0.502 || v < -1.002 || v > -0.748) throw new Error(`eye UV out of the cell: ${u}, ${v}`);
    g.uv[i] = Math.min(1, Math.max(0, u * 2)); g.uv[i + 1] = Math.min(1 / 3, Math.max(0, (v + 1) * 4 / 3));
  }
}
function checkUV(g, id) { for (let i = 0; i < g.uv.length; i++) if (g.uv[i] < -0.002 || g.uv[i] > 1.002) throw new Error(`${id}: UV out of 0..1 (${g.tex}: ${g.uv[i]})`); for (let i = 0; i < g.uv.length; i++) g.uv[i] = Math.min(1, Math.max(0, g.uv[i])); }
/** Pixel rect of a group's UV island (+8 px), and remap its UVs into it. */
const cropUV = (g, W, H) => cropUnion([g], W, H);
/** the same over several groups that share one texture (a face's skin and mouth, a top's pieces) */
function cropUnion(gs, W, H) {
  let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
  for (const g of gs) for (let i = 0; i < g.uv.length; i += 2) { u0 = Math.min(u0, g.uv[i]); u1 = Math.max(u1, g.uv[i]); v0 = Math.min(v0, g.uv[i + 1]); v1 = Math.max(v1, g.uv[i + 1]); }
  const x0 = Math.max(0, Math.floor(u0 * W) - 8), x1 = Math.min(W, Math.ceil(u1 * W) + 8), y0 = Math.max(0, Math.floor(v0 * H) - 8), y1 = Math.min(H, Math.ceil(v1 * H) + 8);
  for (const g of gs) for (let i = 0; i < g.uv.length; i += 2) { g.uv[i] = (g.uv[i] * W - x0) / (x1 - x0); g.uv[i + 1] = (g.uv[i + 1] * H - y0) / (y1 - y0); }
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
}

// ---------------------------------------------------------------- textures
const TEX = new Map();
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'mesh'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'tex'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'mask'), { recursive: true });
async function texOut(id, file, { crop = null, max = 512, alpha = false } = {}) {
  if (TEX.has(id)) return id;
  if (!fs.existsSync(file)) throw new Error(`missing texture ${file}`);
  let img = sharp(file);
  if (crop) img = img.extract(crop);
  const meta = await sharp(file).metadata(), w0 = crop ? crop.width : meta.width, h0 = crop ? crop.height : meta.height;
  const k = Math.min(1, max / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
  if (k < 1) img = img.resize(w, h, { kernel: 'lanczos3' });
  if (!alpha) img = img.removeAlpha();
  const buf = await img.webp({ quality: 85, alphaQuality: 92, effort: 6, smartSubsample: true }).toBuffer();
  fs.writeFileSync(path.join(OUT, 'tex', `${id}.webp`), buf);
  TEX.set(id, { id, w, h, kb: buf.length / 1024, src: path.relative(ROOT, file).replaceAll('\\', '/') });
  return id;
}
const texFile = (D, name) => path.join(D.texDir, `${name}.png`);
const prefixOf = (donorId) => path.basename(SRC.donors[donorId].glb).slice(0, 9);   // tr0001_00
async function stats(file, rect) {   // median colour of a rect (opaque, non-outline pixels)
  const { data, info } = await sharp(file).extract(rect).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rs = [], gs = [], bs = [];
  for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 200) continue; const l = data[i] + data[i + 1] + data[i + 2]; if (l < 90) continue; rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]); }
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
  void info; return [med(rs), med(gs), med(bs)];
}
async function irisColour(file) {   // the iris: darker-than-sclera pixels of the left eye
  const { data } = await sharp(file).extract({ left: 110, top: 100, width: 100, height: 140 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < data.length; i += 4) { const l = (data[i] + data[i + 1] + data[i + 2]) / 3; if (data[i + 3] > 128 && l > 35 && l < 190) px.push([data[i], data[i + 1], data[i + 2], l]); }
  px.sort((a, b) => a[3] - b[3]);
  const mid = px.slice(Math.floor(px.length * 0.35), Math.floor(px.length * 0.75));
  const avg = (k) => Math.round(mid.reduce((s, p) => s + p[k], 0) / Math.max(1, mid.length));
  return [avg(0), avg(1), avg(2)];
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** a hair sheet's mid tone: the median of its opaque texels between the 25th and 75th lightness percentiles (no ink,
 *  no highlights), so the swatch matches what the hair reads as on screen */
async function midTone(file) {
  const { data } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < data.length; i += 16) if (data[i + 3] > 200) px.push([data[i], data[i + 1], data[i + 2], data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11]);
  px.sort((a, b) => a[3] - b[3]);
  const mid = px.slice(Math.floor(px.length * 0.25), Math.ceil(px.length * 0.75));
  const med = (k) => mid.map((p) => p[k]).sort((a, b) => a - b)[mid.length >> 1] ?? 0;
  return [med(0), med(1), med(2)];
}
// CIE Lab (D65) for swatch spacing
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v) => 255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const fLab = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116), fInv = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
function toLab([r, g, b]) {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  return [116 * fLab(y) - 16, 500 * (fLab(x) - fLab(y)), 200 * (fLab(y) - fLab(z))];
}
function fromLab([L, a, b]) {
  const fy = (L + 16) / 116, x = fInv(fy + a / 500) * 0.95047, y = fInv(fy), z = fInv(fy - b / 200) * 1.08883;
  return [gam(3.2406 * x - 1.5372 * y - 0.4986 * z), gam(-0.9689 * x + 1.8758 * y + 0.0415 * z), gam(0.0557 * x - 0.204 * y + 1.057 * z)];
}
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Swatch chips for one colour option row: each option's real colour, with lightness nudged apart where two would read
 *  as the same chip (every pair at least delta-E 10 apart). The textures themselves are untouched. */
function spread(cols, min = 10) {
  const lab = cols.map(toLab);
  for (let it = 0; it < 400; it++) {
    let moved = false;
    for (let i = 0; i < lab.length; i++) for (let j = i + 1; j < lab.length; j++) {
      if (dE(lab[i], lab[j]) >= min) continue;
      const [lo, hi] = lab[i][0] <= lab[j][0] ? [lab[i], lab[j]] : [lab[j], lab[i]];
      if (hi[0] < 97) hi[0] += 0.25; if (lo[0] > 4) lo[0] -= 0.25;
      moved = true;
    }
    if (!moved) break;
  }
  return lab.map((l) => hex(fromLab(l)));
}

// ---------------------------------------------------------------- dye masks (Phase 1.3)
// A mask is read with its texture's own UVs. R = skin (dyed to the look's skin colour); G = hair (the hair colour) or,
// on an eye sheet, the painted fringe / brim shadow (painted over with plain skin when the look's hair isn't the face's
// own); B = iris (the eye colour). Lossless WebP: lossy coding would bleed one channel into the next. Each channel's
// `ref` is its own painted colour (sRGB hex): the dye maps that colour onto the chosen one in HSV, so the painted shading,
// ink and highlights stay. Masks are written at half the texture's size (they are smooth).
const MASKS = new Map();
async function maskOut(id, w, h, rgb, half = true) {
  if (MASKS.has(id)) return id;
  let img = sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } });
  if (half && w > 8) img = img.resize(Math.max(4, w >> 1), Math.max(4, h >> 1), { kernel: 'cubic' });
  const buf = await img.webp({ lossless: true, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(OUT, 'mask', `${id}.webp`), buf);
  MASKS.set(id, { id, kb: buf.length / 1024 });
  if (process.env.MASK_PREVIEW) { fs.mkdirSync(path.join(ROOT, 'reports/cu1-dev/masks'), { recursive: true }); await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(ROOT, 'reports/cu1-dev/masks', `${id}.png`)); }
  return id;
}
// every skin sheet is all skin (the mouth interior is never drawn): one tiny shared mask
await maskOut('_skin', 4, 4, new Uint8Array(48).map((_, i) => (i % 3 === 0 ? 255 : 0)), false);
async function rawOf(file, { crop = null } = {}) {
  let img = sharp(file); if (crop) img = img.extract(crop);
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height };
}
const rgbOf = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const hsvOf = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d > 1e-6) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; };
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
/** a channel's painted colour: the median of its masked texels between the 25th and 75th lightness percentiles */
function refOf(raw, mask, ch, extra = () => true) {
  const px = [];
  for (let i = 0, k = 0; i < raw.d.length; i += 4, k += 3) if (mask[k + ch] > 160 && raw.d[i + 3] > 128 && extra(k / 3)) px.push([raw.d[i], raw.d[i + 1], raw.d[i + 2], raw.d[i] * 0.3 + raw.d[i + 1] * 0.59 + raw.d[i + 2] * 0.11]);
  if (px.length < 8) return null;
  px.sort((a, b) => a[3] - b[3]);
  const mid = px.slice(Math.floor(px.length * 0.25), Math.ceil(px.length * 0.75));
  const med = (k) => mid.map((p) => p[k]).sort((a, b) => a - b)[mid.length >> 1];
  return hex([med(0), med(1), med(2)]);
}
/** the texels an eye mesh samples: its UV triangles in the open row, repeated in every row (the blink steps rows) */
function coverage(g, w, h, rows = 3) {
  const out = new Uint8Array(w * h), ch = h / rows;
  for (let t = 0; t < g.idx.length; t += 3) {
    const P = [0, 1, 2].map((k) => [g.uv[g.idx[t + k] * 2] * w, g.uv[g.idx[t + k] * 2 + 1] * h]);
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])) - 2)), x1 = Math.min(w - 1, Math.ceil(Math.max(...P.map((p) => p[0])) + 2));
    const y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])) - 2)), y1 = Math.min(ch - 1, Math.ceil(Math.max(...P.map((p) => p[1])) + 2));
    const ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); if (Math.abs(ar) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w0 = ((P[1][0] - x) * (P[2][1] - y) - (P[2][0] - x) * (P[1][1] - y)) / ar, w1 = ((P[2][0] - x) * (P[0][1] - y) - (P[0][0] - x) * (P[2][1] - y)) / ar;
      if (w0 >= -0.05 && w1 >= -0.05 && w0 + w1 <= 1.05) for (let k = 0; k < rows; k++) out[(y + Math.round(k * ch)) * w + x] = 1;
    }
  }
  return out;
}
/** the most common colour of the masked texels (4-bit bins, then the mean of the winning bin): a sheet's base skin,
 *  which its painted shading darkens and lightens around */
function baseOf(raw, pick) {
  // only the lighter half of the picked texels: a sheet can paint wide shaded areas (hair shadow down the sides of a
  // face), and the base is the lit skin they darken
  const L = [];
  for (let i = 0; i < raw.w * raw.h; i++) if (pick(i)) L.push(raw.d[i * 4] * 0.3 + raw.d[i * 4 + 1] * 0.59 + raw.d[i * 4 + 2] * 0.11);
  if (!L.length) return null;
  const mid = L.slice().sort((x, y) => x - y)[L.length >> 1];
  const bins = new Map();
  for (let i = 0; i < raw.w * raw.h; i++) {
    if (!pick(i)) continue;
    const r = raw.d[i * 4], g = raw.d[i * 4 + 1], b = raw.d[i * 4 + 2];
    if (r * 0.3 + g * 0.59 + b * 0.11 < mid) continue;
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let e = bins.get(k); if (!e) bins.set(k, (e = [0, 0, 0, 0])); e[0]++; e[1] += r; e[2] += g; e[3] += b;
  }
  let best = null; for (const e of bins.values()) if (!best || e[0] > best[0]) best = e;
  return best ? hex([best[1] / best[0], best[2] / best[0], best[3] / best[0]]) : null;
}
/**
 * The fringe (and brim) shadow an eye sheet paints at the top of each of its `rows` cells: skin darker than the cell's
 * own base skin, connected to the cell's top edge. G = how much darker (so the painted gradient flattens cleanly).
 */
function fringe(raw, skin, m, rows = 3) {
  const { w, h, d } = raw, ch = Math.floor(h / rows);
  for (let r = 0; r < rows; r++) {
    const y0 = r * ch, y1 = y0 + ch, vs = [];
    for (let y = y0 + Math.floor(ch * 0.45); y < y1; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (skin[i]) vs.push(hsvOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])[2]); }
    if (!vs.length) continue;
    vs.sort((a, b) => a - b);
    const base = vs[Math.floor(vs.length * 0.7)];
    // the shadow a fringe or brim paints lies in the upper half of the cell (lid and cheek shading below it stays)
    const cand = (i) => skin[i] && ((i / w) | 0) < y0 + ch * 0.5 && hsvOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])[2] < base * 0.955;
    const seen = new Uint8Array(w * h), st = [];
    for (let y = y0; y < y0 + Math.max(3, Math.floor(ch * 0.04)); y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (cand(i)) { seen[i] = 1; st.push(i); } }
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i / w) | 0;
      const v = hsvOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])[2];
      m[i * 3 + 1] = Math.max(m[i * 3 + 1], Math.round(255 * Math.min(1, Math.max(0, (base - v) / (base * 0.16)))));
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || X >= w || Y < y0 || Y >= y1) continue; const j = Y * w + X; if (!seen[j] && cand(j)) { seen[j] = 1; st.push(j); } }
    }
  }
}
/** player eye sheet: skin = the texels that change between the lightest and the darkest skin option; fringe from it */
async function eyeMaskPlayer(id, f0, f3, g) {
  const A = await rawOf(f0, { crop: EYE_CROP }), B = await rawOf(f3, { crop: EYE_CROP }), n = A.w * A.h;
  const m = new Uint8Array(n * 3), skin = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const o = i * 4; if (A.d[o + 3] < 128) continue; if (Math.abs(A.d[o] - B.d[o]) + Math.abs(A.d[o + 1] - B.d[o + 1]) + Math.abs(A.d[o + 2] - B.d[o + 2]) > 30) { skin[i] = 1; m[i * 3] = 255; } }
  fringe(A, skin, m);
  const cov = coverage(g, A.w, A.h), ref = baseOf(A, (i) => cov[i] && m[i * 3] > 160 && m[i * 3 + 1] < 20);
  await maskOut(id, A.w, A.h, m);
  return { id, ref };
}
/** NPC eye sheet: the iris is the opaque colour inside each eye, between the see-through sclera on both sides (or
 *  above and below), less its pupil and highlight; skin is every other opaque texel but the ink (lashes, brows, lid
 *  lines: much darker than the face's skin) and white highlights. The fringe shadow is found as on the player sheets. */
async function eyeMaskNPC(id, file, skinRef, g) {
  const A = await rawOf(file, { crop: EYE_CROP }), n = A.w * A.h, w = A.w, h = A.h;
  const vs = hsvOf(...rgbOf(skinRef))[2], skinLab = toLab(rgbOf(skinRef));
  const m = new Uint8Array(n * 3), skin = new Uint8Array(n), clear = new Uint8Array(n), hsv = [];
  // the sclera: see-through (the iris layer's sheets) or painted white (sheets that paint the whole eye)
  for (let i = 0; i < n; i++) { const o = i * 4; hsv.push(hsvOf(A.d[o], A.d[o + 1], A.d[o + 2])); clear[i] = A.d[o + 3] < 128 || (hsv[i][1] < 0.05 && hsv[i][2] > 0.86) ? 1 : 0; }
  const R = 56;
  const clearWithin = (x, y, dx, dy) => { for (let k = 1; k <= R; k++) { const X = x + dx * k, Y = y + dy * k; if (X < 0 || X >= w || Y < 0 || Y >= h) return false; if (clear[Y * w + X]) return true; } return false; };
  let irisN = 0;
  for (let i = 0; i < n; i++) {
    if (clear[i] || A.d[i * 4 + 3] < 128) continue;
    const [, s, v] = hsv[i], x = i % w, y = (i / w) | 0;
    const ink = v < 0.2 || (v < vs * 0.45 && s < 0.22), white = s < 0.05 && v > 0.86;
    const inEye = (clearWithin(x, y, -1, 0) && clearWithin(x, y, 1, 0)) || (clearWithin(x, y, 0, -1) && clearWithin(x, y, 0, 1));
    if (inEye) { if (!ink && !white && dE(toLab([A.d[i * 4], A.d[i * 4 + 1], A.d[i * 4 + 2]]), skinLab) > 14) { m[i * 3 + 2] = 255; irisN++; } continue; }
    if (!ink && !white) { skin[i] = 1; m[i * 3] = 255; }
  }
  fringe(A, skin, m);
  const iris = irisN > 40 ? refOf(A, m, 2) : null;
  if (!iris) for (let i = 0; i < n; i++) m[i * 3 + 2] = 0;
  const cov = coverage(g, A.w, A.h), ref = baseOf(A, (i) => cov[i] && m[i * 3] > 160 && m[i * 3 + 1] < 20);
  await maskOut(id, A.w, A.h, m);
  return { id, iris, irisN, ref };
}
/** hair: texels near the sheet's own hair hue (ties, clips and bows stay as painted); grey hair: the unsaturated texels */
async function hairMask(id, file) {
  const A = await rawOf(file), n = A.w * A.h, m = new Uint8Array(n * 3);
  const [hd, sd] = hsvOf(...await midTone(file));
  for (let i = 0; i < n; i++) {
    const o = i * 4; if (A.d[o + 3] < 128) continue;
    const [h, s, v] = hsvOf(A.d[o], A.d[o + 1], A.d[o + 2]);
    const hair = sd < 0.1 ? s < 0.3 : hueDist(h, hd) < 40 || s < 0.12 || v < 0.2;
    if (hair) m[i * 3 + 1] = 255;
  }
  const ref = refOf(A, m, 1);
  await maskOut(id, A.w, A.h, m);
  return { id, ref };
}
/** the player iris layer (grey): the iris ring, not the pupil, the highlight or the white round it */
async function irisLayerMask(id, file) {
  const A = await rawOf(file), n = A.w * A.h, m = new Uint8Array(n * 3);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) { const o = i * 4; if (A.d[o + 3] < 128) continue; const L = (A.d[o] * 0.3 + A.d[o + 1] * 0.59 + A.d[o + 2] * 0.11) / 255; m[i * 3 + 2] = Math.round(255 * ss(0.1, 0.2, L) * (1 - ss(0.76, 0.88, L))); }
  const ref = refOf(A, m, 2);
  await maskOut(id, A.w, A.h, m);
  return { id, ref };
}
/** a texture from raw RGB(A) (the base body's painted-over skin sheet) */
async function texOutRaw(id, raw, srcName) {
  const buf = await sharp(Buffer.from(raw.d), { raw: { width: raw.w, height: raw.h, channels: 4 } }).removeAlpha().webp({ quality: 85, effort: 6, smartSubsample: true }).toBuffer();
  fs.writeFileSync(path.join(OUT, 'tex', `${id}.webp`), buf);
  TEX.set(id, { id, w: raw.w, h: raw.h, kb: buf.length / 1024, src: srcName });
  return id;
}
/**
 * The base body's texture: the teen skin sheet cropped to the body pieces and painted plain skin everywhere but the
 * hands (their nails and knuckles stay). The pieces' painted shading was drawn for that character's own hems (a dark
 * band where his shorts end): on a body any top or bottom goes over, it would ring the leg in the wrong place.
 */
async function bodyTexture(id, file, g) {
  const meta = await sharp(file).metadata();
  checkUV(g, id);
  const crop = cropUV(g, meta.width, meta.height), A = await rawOf(file, { crop }), w = A.w, h = A.h;
  const hand = new Uint8Array(w * h), cover = new Uint8Array(w * h);
  const isHand = (i) => /Hand|Finger/.test(g.jn[i * 4] ?? '');
  const raster = (a, b, c, buf) => {
    const P = [a, b, c].map((i) => [g.uv[i * 2] * w, g.uv[i * 2 + 1] * h]);
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])) - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(...P.map((p) => p[0])) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])) - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(...P.map((p) => p[1])) + 1));
    const ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
    if (Math.abs(ar) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((P[1][0] - px) * (P[2][1] - py) - (P[2][0] - px) * (P[1][1] - py)) / ar, w1 = ((P[2][0] - px) * (P[0][1] - py) - (P[0][0] - px) * (P[2][1] - py)) / ar, w2 = 1 - w0 - w1;
      if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) buf[y * w + x] = 1;
    }
  };
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, c] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]];
    raster(a, b, c, cover);
    if (isHand(a) && isHand(b) && isHand(c)) raster(a, b, c, hand);
  }
  // the hand islands grow 5 px (their painted wrist edge stays under the sheet's own blur)
  for (let k = 0; k < 5; k++) { const nb = hand.slice(); for (let i = 0; i < w * h; i++) if (!hand[i]) { const x = i % w, y = (i / w) | 0; if ((x > 0 && hand[i - 1]) || (x < w - 1 && hand[i + 1]) || (y > 0 && hand[i - w]) || (y < h - 1 && hand[i + w])) nb[i] = 1; } hand.set(nb); }
  const m = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) if (cover[i] && !hand[i]) m[i * 3] = 255;
  const ref = refOf(A, m, 0), base = rgbOf(ref);
  for (let i = 0; i < w * h; i++) if (!hand[i]) { A.d[i * 4] = base[0]; A.d[i * 4 + 1] = base[1]; A.d[i * 4 + 2] = base[2]; A.d[i * 4 + 3] = 255; }
  await texOutRaw(id, A, path.relative(ROOT, file).replaceAll('\\', '/'));
  // the plain texel the swimmer part samples: the one farthest from any hand texel
  let best = [0.5, 0.5], bd = -1;
  for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) {
    let dmin = 1e9; for (let yy = 0; yy < h; yy += 4) for (let xx = 0; xx < w; xx += 4) if (hand[yy * w + xx]) dmin = Math.min(dmin, Math.hypot(xx - x, yy - y));
    if (dmin > bd) { bd = dmin; best = [(x + 0.5) / w, (y + 0.5) / h]; }
  }
  return { id, ref, flatUV: best };
}

// ---------------------------------------------------------------- parts
const PARTS = [];
const pad2 = (n) => String(n).padStart(2, '0');
const designs = Array.from({ length: 19 }, (_, i) => i);   // col_00_00 + col_01..18 (col_99 repeats 00_00)
const designFile = (D, pre, slotTex, i) => texFile(D, `${pre}_${slotTex}_col_${i === 0 ? '00_00' : pad2(i)}`);
const tone4 = [0, 1, 2, 3];
const EYE_CROP = { left: 0, top: 0, width: 512, height: 768 };
const CHEEK = { left: 120, top: 330, width: 96, height: 40 };
// the mouth interior and teeth: in the bind pose they sit forward of the closed lips the face sheet paints (the game's face
// clips close the jaw over them), so they ship hidden and without ink until face clips exist
const MOUTH = { ink: false, show: false };
const CHAIN_OF = { hair: 'hair', bag: 'bag', hat: 'hat', top: 'top', bottom: 'bottom', shoes: null };
const gamePal = { skin: [], hair: [], iris: [] };
const own = {};   // each donor's own colours: { skin, hairColour, iris } (its preset look)
/** a face skin sheet's base colour: the most common colour under the face mesh's own UVs (a fixed cheek rect can land on
 *  blush) */
async function faceBase(file, face) {
  const g = face.groups.find((x) => x.kind === 'skin' && !x.tag); if (!g) return null;
  const A = await rawOf(file), cov = coverage({ idx: g.idx, uv: g.uv }, A.w, A.h, 1);
  return baseOf(A, (i) => cov[i] && A.d[i * 4 + 3] > 200);
}
/**
 * A face's skin sheet cropped to its skin and mouth UVs, and its scalp mask. A Let's Go face sheet paints its own
 * hairstyle onto the head: hair over the forehead, temples and scalp, and the shadow its fringe casts, in a darker skin
 * tone. Another hairstyle can leave those bare. The region: every face triangle above the brows (the ears left out) or
 * under the donor's own hair (cast out from the head's centre). In it, every texel that isn't plain skin (delta-E over
 * 6 from the sheet's base skin) is painted hair (G: nearer the donor's hair colour) or a painted shadow (B: nearer a
 * darker skin). Both channels grow 2 px and are blurred, so a painted band goes without a hard edge or a sliver. With
 * its own hair, G takes the look's hair colour and B dyes as skin; with any other, both are painted over with plain skin
 * (assemble.ts colour(): MatDef g 'scalp', b 'shadow'). Everything else is skin (R).
 * Also returns `capUV`: a texel of plain skin, far from any paint, for the scalp cap (capFace() below).
 */
async function faceSkinTex(id, file, face, hairMesh, skinRef, hairColour) {
  const gs = face.groups.filter((g) => g.kind === 'skin');
  for (const g of gs) checkUV(g, face.id);
  const meta = await sharp(file).metadata(), crop = cropUnion(gs, meta.width, meta.height);
  const t = await texOut(id, file, { crop, max: 512 });
  const main = gs.find((g) => !g.tag), A = await rawOf(file, { crop }), w = A.w, h = A.h, n = w * h;
  const R = new RayMesh(new Float32Array(hairMesh.groups.flatMap((g) => g.idx.flatMap((i) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]))));
  const hw = rigWorldM.get('CamTgtHead'), hd = rigWorldM.get('Head'), c0 = [0, hw[13] - 0.005, hd[14] + 0.01];
  const eyeY = rigWorldM.get('loc_eff_eye')[13] * 1, xw = Math.max(...main.pos.filter((_, k) => k % 3 === 0).map(Math.abs));
  const region = new Uint8Array(n), cover = new Uint8Array(n);
  const raster = (v, buf, tol) => {
    const P = v.map((i) => [main.uv[i * 2] * w, main.uv[i * 2 + 1] * h]);
    const ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); if (Math.abs(ar) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])) - 2)), x1 = Math.min(w - 1, Math.ceil(Math.max(...P.map((p) => p[0])) + 2));
    const y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])) - 2)), y1 = Math.min(h - 1, Math.ceil(Math.max(...P.map((p) => p[1])) + 2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((P[1][0] - px) * (P[2][1] - py) - (P[2][0] - px) * (P[1][1] - py)) / ar, w1 = ((P[2][0] - px) * (P[0][1] - py) - (P[0][0] - px) * (P[2][1] - py)) / ar;
      if (w0 >= -tol && w1 >= -tol && w0 + w1 <= 1 + tol) buf[y * w + x] = 1;
    }
  };
  for (let t3 = 0; t3 < main.idx.length; t3 += 3) {
    const v = [0, 1, 2].map((k) => main.idx[t3 + k]);
    const c = [0, 1, 2].map((a2) => (main.pos[v[0] * 3 + a2] + main.pos[v[1] * 3 + a2] + main.pos[v[2] * 3 + a2]) / 3);
    raster(v, cover, 0.02);
    const ear = Math.abs(c[0]) > xw * 0.8 && c[1] < eyeY + 0.035;
    let up = c[1] > eyeY + 0.012 && !ear;
    if (!up) { const d = [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]], L = Math.hypot(...d); up = L > 1e-4 && !!R.cast(c, d.map((x) => x / L), 0.0005, 0.05); }
    if (up) raster(v, region, 0.08);
  }
  const sk = toLab(rgbOf(skinRef)), shade = [sk[0] - 14, sk[1] + 2, sk[2] + 2], hl = toLab(rgbOf(hairColour));
  const G = new Float32Array(n), B = new Float32Array(n);
  let scalp = 0;
  for (let i = 0; i < n; i++) {
    if (!region[i]) continue;
    const L = toLab([A.d[i * 4], A.d[i * 4 + 1], A.d[i * 4 + 2]]), d = dE(L, sk);
    if (d <= 6) continue;
    const k = Math.min(1, (d - 6) / 10);
    if (dE(L, hl) < dE(L, shade)) G[i] = k; else B[i] = k;
    if (k > 0.5) scalp++;
  }
  // grow 2 px, then blur 5 x 5 (twice): no hard edge, no sliver of paint left round a band
  const grow = (a) => { const o = Float32Array.from(a); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m2 = a[y * w + x]; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && X < w && Y >= 0 && Y < h && a[Y * w + X] > m2) m2 = a[Y * w + X]; } o[y * w + x] = m2; } return o; };
  const blur = (a) => { let s = a; for (let p = 0; p < 2; p++) { const o = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t2 = 0, c2 = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && X < w && Y >= 0 && Y < h) { t2 += s[Y * w + X]; c2++; } } o[y * w + x] = t2 / c2; } s = o; } return s; };
  const Gf = blur(grow(G)), Bf = blur(grow(B)), m = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const g = Math.min(1, Gf[i]), b = Math.min(1 - g, Bf[i]); m[i * 3 + 1] = Math.round(g * 255); m[i * 3 + 2] = Math.round(b * 255); m[i * 3] = 255 - m[i * 3 + 1] - m[i * 3 + 2]; }
  // the cap's texel: plain base skin, as far from any paint and any edge of the face's UVs as the sheet allows
  let capUV = null, best = -1;
  for (let y = 6; y < h - 6; y += 3) for (let x = 6; x < w - 6; x += 3) {
    const i = y * w + x; if (!cover[i] || m[i * 3] < 255) continue;
    if (dE(toLab([A.d[i * 4], A.d[i * 4 + 1], A.d[i * 4 + 2]]), sk) > 3) continue;
    let ok = 0; for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) { const j = (y + dy) * w + x + dx; if (cover[j] && m[j * 3] === 255 && dE(toLab([A.d[j * 4], A.d[j * 4 + 1], A.d[j * 4 + 2]]), sk) < 4) ok++; }
    if (ok > best) { best = ok; capUV = [(x + 0.5) / w, (y + 0.5) / h]; }
  }
  if (!capUV) throw new Error(`${face.id}: no plain skin texel for the scalp cap`);
  face.capUV = capUV;
  if (scalp < 200) return { t, m: '_skin' };
  const hairRef = refOf(A, m, 1);
  await maskOut(id, w, h, m);
  return { t, m: id, scalp, hairRef };
}

// -- the two player kits (Chase, Elaine): faces, hair, and the 19 painted designs of each piece of clothing
for (const [pid, P] of Object.entries(SRC.player)) {
  const D = donors[pid], name = SRC.donors[pid].name, pre = prefixOf(pid), src = `Let's Go: ${name}`;
  // the game's colour options feed the palettes; option 1 is this kit's own look
  const tones = [];
  for (const i of tone4) tones.push({ skin: hex(await stats(texFile(D, `${pre}_skin_col_00_${pad2(i)}`), CHEEK)), hair: hex(await midTone(texFile(D, `${pre}_hair_col_00_${pad2(i)}`))), iris: hex(await irisColour(texFile(D, `${pre}_eye_lyc_00_${pad2(i)}`))) });
  for (const t of tones) { gamePal.skin.push(t.skin); gamePal.hair.push(t.hair); gamePal.iris.push(t.iris); }
  own[pid] = { skin: tones[0].skin, hairColour: tones[0].hair, iris: tones[0].iris };
  const face = buildMesh(`face_${pid}`, pid, [...P.face, ...P.eyes], { face: true });
  const hair = buildMesh(`hair_${pid}`, pid, P.hair, { chainSlot: 'hair' });
  const faceS = await faceSkinTex(`${pid}_face`, texFile(D, `${pre}_skin_col_00_00`), face, hair, tones[0].skin, tones[0].hair);
  const eyeG = face.groups.find((g) => g.kind === 'eye'); eyeUV(eyeG);
  const eyeT = await texOut(`${pid}_eye`, texFile(D, `${pre}_eye_col_00_00`), { crop: EYE_CROP, max: 768, alpha: true });
  const eyeM = await eyeMaskPlayer(`${pid}_eye`, texFile(D, `${pre}_eye_col_00_00`), texFile(D, `${pre}_eye_col_00_03`), eyeG);
  const lyc = texFile(D, `${pre}_eye_lyc_00_00`), irisT = await texOut(`${pid}_iris`, lyc, { max: 512 }), irisM = await irisLayerMask(`${pid}_iris`, lyc);
  PARTS.push({ id: `face.${pid}`, slot: 'face', name: `${name}'s face`, src, donor: pid, mesh: face.id, eyes: 'player',
    mats: face.groups.map((g) => g.kind === 'eye'
      ? { t: eyeT, m: eyeM.id, ref: [eyeM.ref ?? tones[0].skin, null, null], g: 'fringe', eye: { rows: 3, iris: irisT, irisMask: irisM.id, irisRef: irisM.ref }, ink: false }
      : { t: faceS.t, m: faceS.m, ref: [tones[0].skin, faceS.scalp ? faceS.hairRef ?? tones[0].hair : null, faceS.scalp ? tones[0].skin : null], ...(faceS.scalp ? { g: 'scalp', b: 'shadow' } : {}), ...(g.tag === 'mouth' ? MOUTH : {}) }) });
  // hair: the lightest of the game's four sheets is the one dyed (light to dark keeps the most shading)
  const hairFiles = tone4.map((i) => texFile(D, `${pre}_hair_col_00_${pad2(i)}`));
  const lit = []; for (const f of hairFiles) lit.push({ f, l: toLab(await midTone(f))[0] });
  const lightest = lit.sort((a, b) => b.l - a.l)[0].f;
  for (const g of hair.groups) checkUV(g, hair.id);
  const hairT = await texOut(`${pid}_hair`, lightest), hairM = await hairMask(`${pid}_hair`, lightest);
  PARTS.push({ id: `hair.${pid}`, slot: 'hair', name: `${name}'s hair`, src, donor: pid, mesh: hair.id, mats: [{ t: hairT, m: hairM.id, ref: [null, hairM.ref, null], g: 'hair' }] });
  for (const [slot, node] of Object.entries(P.wear)) {
    const m = buildMesh(`${slot}_${pid}`, pid, [node], { chainSlot: CHAIN_OF[slot] });
    for (const g of m.groups) checkUV(g, m.id);
    for (const i of designs) {
      const t = await texOut(`${pid}_${node}_${pad2(i)}`, designFile(D, pre, node, i));
      PARTS.push({ id: `${slot}.${pid}.${pad2(i)}`, slot, name: '', src, donor: pid, design: i, mesh: m.id, mats: [{ t }], texFile: designFile(D, pre, node, i) });
    }
  }
}

// -- NPC donors: face and hair (dyeable), their clothes split into a top and a bottom (and shoes), bag and hat
/** where each UV island of a one-piece garment goes: shoes (mostly feet), top (reaches above the waist and is mostly
 *  torso and arms), else bottom. Chain bones count as the rig joint they hang from. */
function islandClasses(D, nodeName) {
  const node = D.meshes.get(nodeName), M = mapperFor(D), out = [];
  const regionOfJ = (n) => { const r = rigIndex.has(n) ? n : M.rigAnc(n); return !r ? 'torso' : /Foot|Toe/.test(r) ? 'foot' : /Thigh|Leg|Hips|Waist/.test(r) ? 'leg' : /Arm|Hand|Finger/.test(r) ? 'arm' : 'torso'; };
  const waist = 0.66 / (M.s * CM);   // 66 cm above the floor on the teen body, in this donor's units
  for (const prim of node.getMesh().listPrimitives()) {
    const ix = prim.getIndices().getArray(), P = prim.getAttribute('POSITION'), JJ = prim.getAttribute('JOINTS_0'), WW = prim.getAttribute('WEIGHTS_0');
    const nv = P.getCount(), par = Int32Array.from({ length: nv }, (_, i) => i);
    const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (let t = 0; t < ix.length; t += 3) { const a = f(ix[t]); par[f(ix[t + 1])] = a; par[f(ix[t + 2])] = a; }
    const isl = new Map(), p = [], jj = [], ww = [];
    for (let i = 0; i < nv; i++) {
      const r = f(i); let s = isl.get(r); if (!s) isl.set(r, (s = { foot: 0, leg: 0, torso: 0, arm: 0, y1: -1e9, ax: 0, n: 0 }));
      P.getElement(i, p); JJ.getElement(i, jj); WW.getElement(i, ww); s.y1 = Math.max(s.y1, p[1]); s.ax += Math.abs(p[0]); s.n++;
      for (let k = 0; k < 4; k++) if (ww[k] > 0) s[regionOfJ(D.joints[jj[k]].getName())] += ww[k];
    }
    const cls = new Uint8Array(ix.length / 3);
    for (let t = 0; t < ix.length; t += 3) {
      // a sleeve or cuff (an island hanging mostly from the arms) is the top's, wherever it hangs; so is a coat panel
      // hanging well outside the legs (its points 15 cm or more from the middle, on average: a skirt round both legs
      // averages about 10)
      const s = isl.get(f(ix[t])), tot = s.foot + s.leg + s.torso + s.arm, wide = (s.ax / s.n) * M.s * CM > 0.15;
      cls[t / 3] = s.foot > tot * 0.5 ? 2 : s.arm > tot * 0.5 || wide || (s.y1 > waist && s.torso + s.arm > tot * 0.2) ? 0 : 1;
    }
    out.push(cls);
  }
  return out;
}
/** An adult donor's refit to the teen rig (sources.json npc.<id>.scales): a body type's per-bone scales ('m', 'f': the
 *  swimmers', whose skeletons Let's Go's grown men and women share) or its own [along, across] per joint. Heads keep their
 *  size (Let's Go heads are all about one size), so faces and hair need none. */
const scalesOf = (N) => (typeof N?.scales === 'string' ? SRC.bodies[N.scales].scales : N?.scales ?? null);
for (const [nid, N] of Object.entries(SRC.npc)) {
  const D = donors[nid], name = SRC.donors[nid].name, src = `Let's Go: ${name}`;
  const ofD = N.of ? donors[N.of] : null;
  // a second design of another donor's outfit (the Psychic's _02): its own sheet where it has one, the base's otherwise
  const resolveTex = (tex) => {
    if (ofD) { const own2 = tex.replace(/^tr\d{4}_\d\d_/, `${prefixOf(nid)}_`); if (fs.existsSync(texFile(D, own2))) return texFile(D, own2); }
    return fs.existsSync(texFile(D, tex)) || !ofD ? texFile(D, tex) : texFile(ofD, tex);
  };
  // clothes: NPC atlases are cropped to the part (a crop made for the base donor's mesh is reused by its other designs)
  const groupTex = async (m, g, tag, max) => {
    const file = resolveTex(g.tex);
    if (!g.crop) { checkUV(g, m.id); const meta = await sharp(file).metadata(); g.crop = cropUV(g, meta.width, meta.height); }
    return texOut(`${nid}_${tag}`, file, { crop: g.crop, max });
  };
  const scales = scalesOf(N.of ? SRC.npc[N.of] : N);
  if (N.face) {
    const face = buildMesh(`face_${nid}`, nid, [...N.face, ...N.eyes], { face: true, scales });
    const skinG = face.groups.find((g) => g.kind === 'skin'), skinFile = texFile(D, skinG.tex);
    // a first guess for telling skin from eye on the eye sheet; the eye sheet's own base then sets the face's skin: it
    // is the lit face, where a skin sheet can paint the hair's shadow over most of the head (Trainer girl, Sketcher)
    const skinGuess = (await faceBase(skinFile, face)) ?? hex(await stats(skinFile, CHEEK));
    const eyeG = face.groups.find((g) => g.kind === 'eye'); eyeUV(eyeG);
    const eyeFile = resolveTex(eyeG.tex);
    const eyeT = await texOut(`${nid}_eye`, eyeFile, { crop: EYE_CROP, max: 768 });
    const eyeM = await eyeMaskNPC(`${nid}_eye`, eyeFile, skinGuess, eyeG), skinRef = eyeM.ref ?? skinGuess;
    if (!eyeM.iris) log(`face.${nid}: no see-through sclera found, the painted irises stay as they are`);
    // the hair first: its colour finds the hair the face sheet paints over the forehead and scalp
    const hair = buildMesh(`hair_${nid}`, nid, N.hair, { chainSlot: 'hair', scales, hang: !!scales, follow: N.follow });
    const hm = []; let hairRef = null;
    for (const g of hair.groups) {
      if (g.kind === 'hair') { checkUV(g, hair.id); const f2 = resolveTex(g.tex), t = await texOut(`${nid}_hair`, f2, { max: 512 }), mk = await hairMask(`${nid}_hair`, f2); hairRef = mk.ref; hm.push({ t, m: mk.id, ref: [null, mk.ref, null], g: 'hair' }); }
      else hm.push({ t: await groupTex(hair, g, `hairacc${hm.length}`, 512) });
    }
    const faceS = await faceSkinTex(`${nid}_face`, skinFile, face, hair, skinRef, hairRef ?? '#5f5d5e');
    if (faceS.scalp) log(`face.${nid}: its sheet paints its own hair over ${faceS.scalp} texels (the scalp mask)`);
    PARTS.push({ id: `face.${nid}`, slot: 'face', name: `${name}'s face`, src, donor: nid, mesh: face.id, eyes: 'npc',
      mats: face.groups.map((g) => g.kind === 'eye'
        ? { t: eyeT, m: eyeM.id, ref: [eyeM.ref ?? skinRef, null, eyeM.iris], g: 'fringe', eye: { rows: 3 }, ink: false }
        : { t: faceS.t, m: faceS.m, ref: [skinRef, faceS.scalp ? faceS.hairRef ?? hairRef ?? '#5f5d5e' : null, faceS.scalp ? skinRef : null], ...(faceS.scalp ? { g: 'scalp', b: 'shadow' } : {}), ...(g.tag === 'mouth' ? MOUTH : {}) }) });
    PARTS.push({ id: `hair.${nid}`, slot: 'hair', name: `${name}'s hair`, src, donor: nid, mesh: hair.id, mats: hm });
    own[nid] = { skin: skinRef, hairColour: hairRef ?? '#5f5d5e', iris: eyeM.iris ?? '#5a5a5a' };
  } else own[nid] = own[N.of];
  // clothes: explicit pieces, and one-piece meshes split by UV island (a shirt and its shorts are separate islands)
  const baseId = N.of ?? nid, BD = donors[baseId], BN = SRC.npc[baseId];
  const cls = new Map();
  for (const node of BN.auto ?? []) islandClasses(BD, node).forEach((c, pi) => cls.set(`${node}|${pi}`, c));
  const want = (k) => (node, pi, t) => { const c = cls.get(`${node}|${pi}`); return c ? c[t] === k : true; };
  const piece = async (slot, k, sels, extra = {}) => {
    if (!sels.length) return null;
    const meshId = `${slot}_${baseId}`;
    let m = MESHES.get(meshId);
    if (!m) {
      m = buildMesh(meshId, baseId, sels, { chainSlot: CHAIN_OF[slot], keep: want(k), scales, follow: BN.follow });
      // a skin piece inside a clothing mesh is the donor's own body: the base body takes its place
      m.groups = m.groups.filter((g) => g.kind !== 'skin');
      if (!m.groups.length) { MESHES.delete(meshId); return null; }
    }
    const mats = []; for (const g of m.groups) mats.push({ t: await groupTex(m, g, `${slot}${g.tex.includes('_obj') ? '_obj' : ''}`, 1024) });
    PARTS.push({ id: `${slot}.${nid}`, slot, name: N.design ? `${name}'s ${slot} ${N.design}` : '', src, donor: nid, mesh: m.id, mats, spread: N.spread && slot === 'top' ? N.spread : undefined, ...extra });
    return m;
  };
  await piece('top', 0, [...(BN.top ?? []), ...(BN.auto ?? [])]);
  await piece('bottom', 1, [...(BN.bottom ?? []), ...(BN.auto ?? [])]);
  const autoShoes = (BN.auto ?? []).length && [...cls.values()].some((c) => c.includes(2));
  const shoeSels = [...(BN.shoes ?? []), ...(autoShoes ? BN.auto : [])];
  if (shoeSels.length) {
    // explicit shoe meshes whole, plus the feet islands of a one-piece mesh
    const keepShoe = (node, pi, t) => { const c = cls.get(`${node}|${pi}`); return c ? c[t] === 2 : true; };
    const meshId = `shoes_${baseId}`;
    let m = MESHES.get(meshId);
    if (!m) m = buildMesh(meshId, baseId, shoeSels, { keep: keepShoe, scales });
    const mats = []; for (const g of m.groups) mats.push({ t: await groupTex(m, g, 'shoes', 512) });
    PARTS.push({ id: `shoes.${nid}`, slot: 'shoes', name: '', src, donor: nid, mesh: m.id, mats });
  }
  if (N.of) continue;
  for (const slot of ['bag', 'hat']) {
    if (!N[slot]) continue;
    const m = buildMesh(`${slot}_${nid}`, nid, N[slot], { chainSlot: CHAIN_OF[slot], scales });
    const mats = []; for (const g of m.groups) mats.push({ t: await groupTex(m, g, slot, 512) });
    PARTS.push({ id: `${slot}.${nid}`, slot, name: '', src, donor: nid, mesh: m.id, mats });
  }
}

// ---------------------------------------------------------------- the base bodies (Phase 1.1)
const J = (n) => { const m = rigWorldM.get(n); return [m[12], m[13], m[14]]; };
const BODIES = {};
for (const [key, Bd] of Object.entries(SRC.bodies)) {
  if (key.startsWith('//')) continue;
  const teen = buildMesh(`bodysrc_${key}`, Bd.teen, Bd.pieces, { temp: true });
  if (teen.groups.length !== 1) throw new Error(`body ${key}: the teen pieces use ${teen.groups.length} textures`);
  const g = teen.groups[0], TD = donors[Bd.teen];
  const tex = await bodyTexture(`body_${key}`, texFile(TD, `${prefixOf(Bd.teen)}_skin_col_00_00`), g);
  const swim = buildMesh(`swimsrc_${key}`, Bd.swim, Bd.fill, { scales: Bd.scales, fold: true, temp: true });
  const { mesh } = assembleBody({ teen: g, swim: swim.groups, J, flatUV: tex.flatUV, log, name: `body.${key}` });
  refitBody(key, Bd, mesh);
  BODIES[key] = { key, mesh, tex, donor: Bd.teen };
}
/**
 * The Blender refit of a base body (tools/avatar/refit-body.py, architecture.md §4.4): the swimmer part is fitted inside
 * the kit's own top and bottom (the garments this body type was made to go under) with a smooth membrane of moves, and
 * takes its skin weights from them and from the teen pieces by DataTransfer. Teen pieces and zip strips are pinned.
 * Runs headless Blender only when its input changed: the result is cached in tools/avatar/out/body-<key>.json with a
 * hash of the job and the script (BLENDER=<path> picks the executable; Blender 4.2 by default).
 */
function refitBody(key, Bd, mesh) {
  const kit = Bd.teen, garments = [`top_${kit}`, `bottom_${kit}`].map((id) => { const m = MESHES.get(id); if (!m) throw new Error(`body ${key}: no ${id} to fit to`); return m; });
  const REGION = (n) => (!n ? 0 : /Thigh|Leg|Foot|Toe/.test(n) ? 2 : /Arm|Hand|Finger/.test(n) ? 1 : 0);   // torso (with shoulders, neck) / arms / legs
  const toRigOf = (m) => { const par = new Map(m.nodes.map((n) => [n.name, n.parent])); return (n) => { let a = n; while (a && !rigIndex.has(a)) a = par.get(a); return a ?? 'Origin'; }; };
  // the body welded: one job vertex per position (teen UV seams and the zip strips' copies share one)
  const wid = weldIds(mesh.V.flatMap((v) => v.p), 1e-6), uid = new Map(), id = new Int32Array(mesh.V.length), first = [];
  mesh.V.forEach((v, i) => { if (!uid.has(wid[i])) { uid.set(wid[i], first.length); first.push(i); } id[i] = uid.get(wid[i]); });
  const U = first.length, pin = new Array(U).fill(0);
  mesh.V.forEach((v, i) => { const u = id[i]; pin[u] = Math.max(pin[u], v.part === 'swim' ? Math.min(0.999, v.seamK ?? 0) : 1); });
  const tris = []; for (const f of mesh.F) { const a = id[f[0]], b = id[f[1]], c = id[f[2]]; if (a !== b && b !== c && a !== c) tris.push(a, b, c); }
  const names = [];
  const jIdx = (n) => { if (!n) return -1; let k = names.indexOf(n); if (k < 0) { k = names.length; names.push(n); } return k; };
  const r3 = (x) => +x.toFixed(6);
  const body = { pos: [], joints: names, j4: [], w4: [], pin, reg: [], tris };
  for (const i of first) {
    const v = mesh.V[i], r = [0, 0, 0];
    body.pos.push(...v.p.map(r3));
    for (let k = 0; k < 4; k++) { body.j4.push(v.w[k] > 0 ? jIdx(v.j[k]) : -1); body.w4.push(v.w[k] > 0 ? +v.w[k].toFixed(5) : 0); if (v.w[k] > 0 && v.j[k]) r[REGION(v.j[k])] += v.w[k]; }
    body.reg.push(...r.map((x) => +x.toFixed(3)));
  }
  // a garment for the fit (its triangles and their body region) and as a weight source (chain bones folded to the rig
  // joint they hang from)
  const asFit = (m) => {
    const toRig = toRigOf(m), pos = [], tr = [], reg = [];
    for (const g of m.groups) {
      if (g.kind === 'skin') continue;
      const o = pos.length / 3, rv = [];
      for (let i = 0; i < g.pos.length / 3; i++) { pos.push(...g.pos.slice(i * 3, i * 3 + 3).map(r3)); const r = [0, 0, 0]; for (let k = 0; k < 4; k++) if (g.jw[i * 4 + k] > 0 && g.jn[i * 4 + k]) r[REGION(toRig(g.jn[i * 4 + k]))] += g.jw[i * 4 + k]; rv.push(r); }
      for (let t = 0; t < g.idx.length; t += 3) { tr.push(g.idx[t] + o, g.idx[t + 1] + o, g.idx[t + 2] + o); const a = rv[g.idx[t]], b = rv[g.idx[t + 1]], c = rv[g.idx[t + 2]]; reg.push(...[0, 1, 2].map((k) => +((a[k] + b[k] + c[k]) / 3).toFixed(3))); }
    }
    return { name: m.id, pos, tris: tr, reg };
  };
  const asWeights = (m) => {
    const toRig = toRigOf(m), pos = [], tr = [], jn = [], j4 = [], w4 = [];
    const ji = (n) => { let k = jn.indexOf(n); if (k < 0) { k = jn.length; jn.push(n); } return k; };
    for (const g of m.groups) {
      if (g.kind === 'skin') continue;
      const o = pos.length / 3;
      for (let i = 0; i < g.pos.length / 3; i++) {
        pos.push(...g.pos.slice(i * 3, i * 3 + 3).map(r3));
        const acc = new Map(); for (let k = 0; k < 4; k++) if (g.jw[i * 4 + k] > 0 && g.jn[i * 4 + k]) { const n = toRig(g.jn[i * 4 + k]); acc.set(n, (acc.get(n) ?? 0) + g.jw[i * 4 + k]); }
        const l = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
        for (let k = 0; k < 4; k++) { j4.push(l[k] ? ji(l[k][0]) : -1); w4.push(l[k] ? +l[k][1].toFixed(5) : 0); }
      }
      for (let t = 0; t < g.idx.length; t++) tr.push(g.idx[t] + o);
    }
    return { name: m.id, pos, tris: tr, joints: jn, j4, w4 };
  };
  // the teen pieces as a weight source too: the swimmer meets them with their own weights
  const teen = { name: 'teen', pos: [], tris: [], joints: [], j4: [], w4: [] };
  {
    const tu = new Map();
    first.forEach((i, u) => { if (pin[u] < 1) return; const v = mesh.V[i]; tu.set(u, teen.pos.length / 3); teen.pos.push(...v.p.map(r3)); for (let k = 0; k < 4; k++) { let jj = -1; if (v.w[k] > 0 && v.j[k]) { jj = teen.joints.indexOf(v.j[k]); if (jj < 0) { jj = teen.joints.length; teen.joints.push(v.j[k]); } } teen.j4.push(jj); teen.w4.push(jj >= 0 ? +v.w[k].toFixed(5) : 0); } });
    for (let t = 0; t < tris.length; t += 3) if (tu.has(tris[t]) && tu.has(tris[t + 1]) && tu.has(tris[t + 2])) teen.tris.push(tu.get(tris[t]), tu.get(tris[t + 1]), tu.get(tris[t + 2]));
  }
  const job = {
    name: `body.${key}`,
    params: { margin: 0.004, reach: 0.04, maxIn: 0.03, decay: 0.92, iterations: 90, relax: 3, normalSmooth: 4 },
    body, fit: garments.map(asFit), weights: [...garments.map(asWeights), teen],
  };
  const text = JSON.stringify(job), script = fs.readFileSync(path.join(ROOT, 'tools/avatar/refit-body.py'), 'utf8');
  const hash = crypto.createHash('sha1').update(text).update(script).digest('hex');
  const cacheDir = path.join(ROOT, 'tools/avatar/out'), cacheFile = path.join(cacheDir, `body-${key}.json`);
  let res = null;
  if (fs.existsSync(cacheFile)) { const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); if (c.hash === hash) res = c.res; }
  if (!res) {
    const blender = process.env.BLENDER || 'C:/Program Files/Blender Foundation/Blender 4.2/blender.exe';
    if (!fs.existsSync(blender)) throw new Error(`body ${key}: the refit needs Blender (set BLENDER=<path to blender>); tools/avatar/out/body-${key}.json is missing or stale`);
    const work = path.join(OUT, '..', 'avatar-refit'); fs.mkdirSync(work, { recursive: true });
    const jobFile = path.join(work, `body-${key}.job.json`), outFile = path.join(work, `body-${key}.out.json`);
    fs.writeFileSync(jobFile, text); fs.rmSync(outFile, { force: true });
    const r = spawnSync(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1', '--python', path.join(ROOT, 'tools/avatar/refit-body.py'), '--', jobFile, outFile], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0 || !fs.existsSync(outFile)) throw new Error(`body ${key}: Blender refit failed (${r.status})\n${(r.stdout ?? '').slice(-3000)}\n${(r.stderr ?? '').slice(-3000)}`);
    res = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify({ hash, note: 'tools/avatar/refit-body.py output for tools/build-avatar.mjs (cached by input hash)', res }));
  }
  // the swimmer part takes the refit's positions and weights; teen pieces and strips stay exactly as they were
  mesh.V.forEach((v, i) => {
    if (v.part !== 'swim') return;
    const u = id[i];
    v.p = res.pos.slice(u * 3, u * 3 + 3);
    v.j = []; v.w = [];
    for (let k = 0; k < 4; k++) { const jj = res.j4[u * 4 + k]; v.j.push(jj >= 0 ? res.joints[jj] : null); v.w.push(jj >= 0 ? res.w4[u * 4 + k] : 0); }
  });
  mesh.normals((i) => mesh.V[i].part === 'swim' && (mesh.V[i].seamK ?? 0) < 0.5);
  log(`body.${key}: refit moved ${res.moved} vertices in (max ${(res.maxMove * 1000).toFixed(1)} mm); ${res.log.join('; ')}`);
}

// ---------------------------------------------------------------- vertex order
// Every part mesh takes its final vertex order NOW, before anything is measured per vertex: meshoptimizer's vertex
// cache and fetch order (what gltf-transform's reorder() did at write time, for smaller files). The layering moves
// (index.fit) number the vertices of the inner layer, so the files must keep exactly the order they were measured in:
// the writer below no longer reorders. The base bodies are never reordered (the hiding bitsets index their triangles).
function optimiseOrder(g) {
  const n = g.pos.length / 3, idx = Uint32Array.from(g.idx);
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
  const per = (a, k) => { const o = new Array(unique * k); for (let i = 0; i < n; i++) { const r = remap[i]; if (r === 0xffffffff) continue; for (let c = 0; c < k; c++) o[r * k + c] = a[i * k + c]; } return o; };
  g.pos = per(g.pos, 3); g.nor = per(g.nor, 3); g.uv = per(g.uv, 2); g.jn = per(g.jn, 4); g.jw = per(g.jw, 4); g.reg = per(g.reg, 1);
  g.idx = Array.from(idx);
}
for (const m of MESHES.values()) for (const g of m.groups) optimiseOrder(g);

// ---------------------------------------------------------------- shared geometry for fits and hiding
const partsBy = (slot) => PARTS.filter((p) => p.slot === slot);
const uniqMeshes = (slot) => [...new Set(partsBy(slot).map((p) => p.mesh))];
const meshOf = (id) => MESHES.get(id) ?? MOVED.get(id);
const RAY = new Map();   // mesh id -> RayMesh over all its groups
const rayOf = (id, pred = () => true) => {
  const key = pred.key ? `${id}|${pred.key}` : id;
  let r = RAY.get(key); if (r) return r;
  const T = [];
  for (const g of meshOf(id).groups) { if (!pred(g)) continue; for (let i = 0; i < g.idx.length; i++) { const v = g.idx[i] * 3; T.push(g.pos[v], g.pos[v + 1], g.pos[v + 2]); } }
  r = new RayMesh(new Float32Array(T)); RAY.set(key, r); return r;
};
/** vertices of some meshes' groups, optionally only those whose strongest joint is in one of `regions` */
const vertsOf = (ms, pred = () => true, regions = null) => {
  const o = [];
  for (const m of ms) for (const g of m.groups) if (pred(g)) for (let i = 0; i < g.pos.length; i += 3) if (!regions || regions.includes(g.reg[i / 3])) o.push([g.pos[i], g.pos[i + 1], g.pos[i + 2]]);
  return o;
};
/** the height band a mesh's points span (only those whose strongest joint is in `regions`) */
const band = (m, regions) => { const P = vertsOf([m], (g) => g.kind !== 'skin', regions); return P.length ? [Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[1]))] : null; };
function nearestOnPolyline(p, pts) {
  let best = null, bd = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
    const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t], d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
const legL = ['LThigh', 'LLeg', 'LFoot'].map(J), legR = ['RThigh', 'RLeg', 'RFoot'].map(J);
/** the leg's bone line at the point's own height (clamped to the ankle), so every cast is level */
const legAxis = (p) => {
  const L = p[0] >= 0 ? legL : legR;
  for (let i = 0; i + 1 < L.length; i++) {
    const a = L[i], b = L[i + 1];
    if (p[1] <= a[1] && p[1] >= b[1]) { const t = (a[1] - p[1]) / (a[1] - b[1]); return [a[0] + (b[0] - a[0]) * t, p[1], a[2] + (b[2] - a[2]) * t]; }
  }
  const e = p[1] > L[0][1] ? L[0] : L[L.length - 1];
  return [e[0], p[1], e[2]];
};
// the spine, carried straight down below the hips: a point under the hip joint is cast level, as a leg point is (cast
// from the hip joint itself, the ray would run down at a slant and meet a shirt's hem that doesn't cover the point)
const spine = [[0, -1, J('Hips')[2]], ...['Hips', 'Spine1', 'Spine2', 'Spine3', 'Neck', 'Head'].map(J).map((p) => [0, p[1], p[2]])];
// the crotch (below the hip joint, between the legs) moves up toward the hip joint, not level onto the carried-down spine
// (src/avatar/fit.ts Axes.axis does the same)
const isCrotch = (p) => { const h = J('Hips'); return p[1] < h[1] - 0.03 && Math.abs(p[0]) < 0.035 && Math.abs(p[2] - h[2]) < 0.05; };
const spineAxis = (p) => (isCrotch(p) ? [0, J('Hips')[1], J('Hips')[2]] : nearestOnPolyline(p, spine));
const armAxis = (p) => nearestOnPolyline(p, (p[0] >= 0 ? ['LArm', 'LForeArm', 'LHand'] : ['RArm', 'RForeArm', 'RHand']).map(J));
const headC = (() => { const h = J('CamTgtHead'), hd = J('Head'); return [0, h[1] - 0.005, hd[2] + 0.01]; })();
/** the axis a body or garment point is cast from: its arm, its leg, else the spine */
const axisFor = (p, joint) => (/Arm|Hand|Finger/.test(joint ?? '') && Math.abs(p[0]) > J('LArm')[0] * 0.9 ? armAxis(p) : /Thigh|Leg|Foot|Toe/.test(joint ?? '') && p[1] < J('Hips')[1] - 0.04 && !isCrotch(p) ? legAxis(p) : spineAxis(p));
/** Cast from each point's axis point through it; test(L, hits) > 0 is a poke of that many metres. */
function probe(points, R, axis, test, tmax = 1) {
  let bad = 0, tested = 0, max = 0;
  const at = [];
  for (const p of points) {
    const a = axis(p), d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], L = Math.hypot(...d);
    if (L < 1e-4) continue;
    d[0] /= L; d[1] /= L; d[2] /= L;
    const h = R.all(a, d, 1e-5, tmax).map((x) => x.t);
    if (!h.length) continue;
    tested++;
    const out = test(L, h);
    if (out > 0) { bad++; max = Math.max(max, out); at.push(p); }
  }
  return { bad, tested, max: +max.toFixed(4), at };
}
const beyondLast = (tol) => (L, h) => L - h[h.length - 1] - tol;       // outside every surface along the ray
const insideFirst = (tol) => (L, h) => h[0] - L - tol;                 // under the nearest surface
const inShell = (tol) => (L, h) => (h.length > 1 && L > h[0] + tol && L < h[h.length - 1] - tol ? Math.min(L - h[0], h[h.length - 1] - L) : 0);
const fitLog = [];

// ---------------------------------------------------------------- the bodies' welded topology (layering and hiding)
// One entry per position (the teen pieces' UV seams and the zip strips' copies share one), so a move is the same for
// every copy of a point and no seam can open. n: the welded normal (the sum of the copies' normals, as the runtime
// sums the loaded normals: src/avatar/fit.ts inwardOf), along which the body moves in under a garment.
const JREGION = (n) => (!n ? 0 : /Thigh|Leg|Foot|Toe/.test(n) ? 2 : /Arm|Hand|Finger/.test(n) ? 1 : 0);   // torso / arms / legs
for (const B of Object.values(BODIES)) {
  const V = B.mesh.V, wid = weldIds(V.flatMap((v) => v.p), 1e-6), uid = new Map(), id = new Int32Array(V.length), first = [];
  V.forEach((v, i) => { if (!uid.has(wid[i])) { uid.set(wid[i], first.length); first.push(i); } id[i] = uid.get(wid[i]); });
  const U = first.length, nb = Array.from({ length: U }, () => new Set()), n = new Float64Array(U * 3), reg = new Float64Array(U * 3);
  for (const f of B.mesh.F) { const a = id[f[0]], b = id[f[1]], c = id[f[2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  V.forEach((v, i) => { const u = id[i]; for (let k = 0; k < 3; k++) n[u * 3 + k] += v.n[k]; });
  for (let u = 0; u < U; u++) { const l = Math.hypot(n[u * 3], n[u * 3 + 1], n[u * 3 + 2]) || 1; for (let k = 0; k < 3; k++) n[u * 3 + k] /= l; }
  first.forEach((i, u) => { const v = V[i]; for (let k = 0; k < 4; k++) if (v.w[k] > 0 && v.j[k]) reg[u * 3 + JREGION(v.j[k])] += v.w[k]; });
  B.weld = { id, first, U, nb: nb.map((s) => [...s].filter((x) => x !== undefined)), n, reg };
}
// the bodies as part meshes (one primitive, rig joints only)
function rigMesh(id, donor, g) {
  const used = new Set(g.jn.filter(Boolean));
  const fileNodes = new Set();
  for (const n of used) { let a = n; while (a && !fileNodes.has(a)) { fileNodes.add(a); a = rigParent(a); } }
  const depth = (a) => { let d = 0; for (let p = rigParent(a); p; p = rigParent(p)) d++; return d; };
  const order = [...fileNodes].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
  const rest = new Map(order.map((n) => [n, rigWorldM.get(n)]));
  const nodes = order.map((n) => { const w = rest.get(n), p = rigParent(n), l = p ? mul(inv(rest.get(p)), w) : w, d = decompose(l); return { name: n, parent: p, t: d.t, q: d.q, s: d.s, world: w }; });
  const skinJoints = [...used].sort((a, b) => rigIndex.get(a) - rigIndex.get(b));
  const built = { id, donor, groups: [g], nodes, skinJoints, chains: [], chainSlot: null, face: false, rest };
  MESHES.set(id, built);
  return built;
}
for (const B of Object.values(BODIES)) {
  const g = B.mesh.toGroup();
  Object.assign(g, { tex: B.tex.id, kind: 'skin', tag: '', reg: B.mesh.V.map((v) => regionOf(v.j[0])) });
  const m = rigMesh(`body_${B.key}`, B.donor, g);
  B.built = m;
  PARTS.push({ id: `body.${B.key}`, slot: 'body', name: B.key === 'm' ? 'Body 1' : 'Body 2', src: `Let's Go: ${SRC.donors[B.donor].name} and the Swimmer`, donor: B.donor, body: B.key, mesh: m.id,
    mats: [{ t: B.tex.id, m: '_skin', ref: [B.tex.ref, null, null] }] });
}

// ---------------------------------------------------------------- poses (src/avatar/poses.json, as pose.ts applies them)
// A small skinning engine for the hiding test below: the rig posed as the runtime poses it (relaxed, plus the six test
// poses), every vertex skinned with its weights. Chain bones (skirts, capes) ride with their rig joint (no clips move
// them yet).
const POSES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/avatar/poses.json'), 'utf8'));
const POSE_LIST = ['relaxed', 'raised', 'crossed', 'crouch', 'stride', 'reach', 'twist'];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)]; };
const restWorldQ = new Map(rigJoints.map((j) => [j.n, decompose(rigWorldM.get(j.n)).q]));
const sidesOf = (bone) => (bone.startsWith('*') ? [[`L${bone.slice(1)}`, 1], [`R${bone.slice(1)}`, -1]] : [[bone, 1]]);
// Motion: frames of the clip set (public/avatar/clips.glb, tools/avatar/clips.mjs) as a trainer with clips stands in them
// (AvatarBody: the relaxed pose, the bones the clip keys over it, a wide top's arms held out), named 'walk@0.333' (the
// phase). The fits and the hiding hold in these too: the idle a battle trainer rests on, and the adventure's walk and run.
const CLIP_FRAMES = { idle: 3, walk: 6, run: 6 };
const CLIPS = new Map();
{
  const f = path.join(DST, 'clips.glb');
  if (fs.existsSync(f)) {
    for (const a of (await io.read(f)).getRoot().listAnimations()) {
      if (!(a.getName() in CLIP_FRAMES)) continue;
      let dur = 0;
      const tracks = a.listChannels().map((ch) => {
        const s = ch.getSampler(), inp = s.getInput(), out = s.getOutput();
        const times = Array.from({ length: inp.getCount() }, (_, i) => inp.getScalar(i)), vals = Array.from({ length: out.getCount() }, (_, i) => out.getElement(i, []));
        dur = Math.max(dur, times[times.length - 1]);
        return { joint: ch.getTargetNode().getName(), path: ch.getTargetPath(), times, vals };
      });
      CLIPS.set(a.getName(), { dur, tracks });
    }
  }
}
const CLIP_POSES = [...CLIPS.keys()].flatMap((c) => Array.from({ length: CLIP_FRAMES[c] }, (_, i) => `${c}@${(i / CLIP_FRAMES[c]).toFixed(3)}`));
/** a track's value at t (linear; rotations normalised, as three's slerp lands within a hair of it at 30 keys a second) */
function sampleTrack(tr, t) {
  const T = tr.times, n = T.length;
  if (n === 1 || t <= T[0]) return tr.vals[0].slice();
  if (t >= T[n - 1]) return tr.vals[n - 1].slice();
  let i = 0; while (i < n - 2 && T[i + 1] <= t) i++;
  const k = (t - T[i]) / (T[i + 1] - T[i]), a = tr.vals[i];
  let b = tr.vals[i + 1];
  if (tr.path === 'rotation' && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) b = b.map((x) => -x);
  const v = a.map((x, j) => x + (b[j] - x) * k);
  if (tr.path !== 'rotation') return v;
  const l = Math.hypot(...v) || 1; return v.map((x) => x / l);
}
/** skinning matrices (rig joint name -> 4x4) of a pose (a test pose, or a clip frame 'walk@0.5'); spread: the top's arm
 *  spread */
function poseMatrices(pose, spread = 0) {
  const loc = new Map(rigJoints.map((j) => [j.n, { t: [...j.t], q: [...j.r] }]));
  const apply = (turns, sp) => {
    for (const [bone, axis, deg0, opt] of turns) for (const [name, k] of sidesOf(bone)) {
      const L = loc.get(name), rw = restWorldQ.get(name); if (!L || !rw) continue;
      const deg = (deg0 + (opt === 'spread' ? sp : 0)) * (axis === 'X' ? 1 : k), h = (deg * Math.PI) / 360;
      const ax = qrot([-rw[0], -rw[1], -rw[2], rw[3]], axis === 'X' ? [1, 0, 0] : axis === 'Y' ? [0, 1, 0] : [0, 0, 1]);
      L.q = qmul(L.q, [ax[0] * Math.sin(h), ax[1] * Math.sin(h), ax[2] * Math.sin(h), Math.cos(h)]);
    }
  };
  const [clipName, phase] = pose.split('@');
  if (phase !== undefined) {
    const C = CLIPS.get(clipName);
    apply(POSES.relaxed.turns, spread);
    for (const tr of C.tracks) { const L = loc.get(tr.joint); if (!L) continue; const v = sampleTrack(tr, +phase * C.dur); if (tr.path === 'rotation') L.q = v; else if (tr.path === 'translation') L.t = v; }
    // AvatarBody.spreadArms: each upper arm turned about the world's Z by the spread, over the clip
    if (spread) {
      const WQ = new Map();
      for (const j of rigJoints) WQ.set(j.n, j.p < 0 ? loc.get(j.n).q : qmul(WQ.get(rigJoints[j.p].n), loc.get(j.n).q));
      for (const [side, k] of [['L', 1], ['R', -1]]) {
        const j = rigJoints.find((x) => x.n === `${side}Arm`), pq = WQ.get(rigJoints[j.p].n), ax = qrot([-pq[0], -pq[1], -pq[2], pq[3]], [0, 0, 1]), h = (k * spread * Math.PI) / 360;
        loc.get(j.n).q = qmul([ax[0] * Math.sin(h), ax[1] * Math.sin(h), ax[2] * Math.sin(h), Math.cos(h)], loc.get(j.n).q);
      }
    }
  } else if (pose !== 'bind') {
    const rest = new Map([...loc].map(([n, v]) => [n, [...v.q]]));
    apply(POSES.relaxed.turns, spread);
    if (pose !== 'relaxed') {
      const P = POSES[pose];
      for (const r of P.rest ?? []) for (const [n] of sidesOf(r)) loc.get(n).q = [...rest.get(n)];
      apply(P.turns, 0);
      if (P.drop) loc.get('Waist').t[1] -= P.drop;
    }
  }
  const W = new Map(), S = new Map();
  for (const j of rigJoints) { const l = trs(loc.get(j.n).t, loc.get(j.n).q); W.set(j.n, j.p < 0 ? l : mul(W.get(rigJoints[j.p].n), l)); S.set(j.n, mul(W.get(j.n), inv(rigWorldM.get(j.n)))); }
  return S;
}
/** a joint of a part (rig joint or chain bone) -> the rig joint whose matrix moves it */
const rigOfJoint = (m) => { const par = new Map(m.nodes.map((n) => [n.name, n.parent])); return (n) => { let a = n; while (a && !rigIndex.has(a)) a = par.get(a); return a ?? 'Origin'; }; };
/** skin points: positions, normals, joint names and weights (4 per point) */
function skinPts(S, pos, nor, jn, jw, toRig = (n) => n) {
  const n = pos.length / 3, P = new Float64Array(n * 3), N = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const M = new Array(16).fill(0);
    for (let k = 0; k < 4; k++) { const w = jw[i * 4 + k]; if (!w || !jn[i * 4 + k]) continue; const s = S.get(toRig(jn[i * 4 + k])); for (let e = 0; e < 16; e++) M[e] += w * s[e]; }
    const p = xfP(M, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2];
    const nx = M[0] * nor[i * 3] + M[4] * nor[i * 3 + 1] + M[8] * nor[i * 3 + 2], ny = M[1] * nor[i * 3] + M[5] * nor[i * 3 + 1] + M[9] * nor[i * 3 + 2], nz = M[2] * nor[i * 3] + M[6] * nor[i * 3 + 1] + M[10] * nor[i * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1; N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
  }
  return { P, N };
}

// ---------------------------------------------------------------- fit tests (rest pose, metres)
// hair: open on top (needs a hat) when rays up through the crown miss it and its own face
const dirOf = (el, az) => { const e = el * Math.PI / 180, a = az * Math.PI / 180; return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; };
const crownRays = []; for (let el = 45; el <= 90; el += 9) for (let az = 0; az < 360; az += 12) crownRays.push(dirOf(el, az));
const hairFit = new Map();
for (const hm of uniqMeshes('hair')) {
  const hair = meshOf(hm), faceId = `face_${hair.donor}`, R = new RayMesh(new Float32Array([...rayOf(hm).T, ...(MESHES.has(faceId) ? rayOf(faceId).T : [])]));
  const miss = crownRays.filter((d) => !R.cast(headC, d)).length;
  hairFit.set(hm, miss > crownRays.length * 0.03 ? 'under-hat' : 'full');
}
// hats: every hat goes over every full hairstyle (the hair under the crown is pulled in at runtime: the clip maps
// below); hair that is open on top goes only under a hat whose crown covers the opening
const hatOK = new Map();
for (const hm of uniqMeshes('hat')) {
  const H = rayOf(hm), ok = [];
  for (const hr of uniqMeshes('hair')) {
    if (hairFit.get(hr) !== 'under-hat') { ok.push(hr); continue; }
    const hair = meshOf(hr), faceId = `face_${hair.donor}`, R = new RayMesh(new Float32Array([...rayOf(hr).T, ...(MESHES.has(faceId) ? rayOf(faceId).T : [])]));
    const open = crownRays.filter((d) => !R.cast(headC, d) && !H.cast(headC, d)).length;
    if (!open) ok.push(hr);
    fitLog.push(`hat ${hm} x ${hr}: ${open} open crown rays -> ${open ? 'no' : 'ok'}`);
  }
  hatOK.set(hm, ok);
}
// hat clip maps (Phase 1.4): from the head's centre, the distance to the inside of the crown in each direction (1 mm
// steps, 0 = the hat isn't there). The runtime pulls hair under the crown 3 mm inside it.
const b64 = (u8) => Buffer.from(u8).toString('base64');
const HATS = {};
const CLIP = { el0: -30, step: 5, rows: 25, cols: 72 };
for (const hm of uniqMeshes('hat')) {
  const H = rayOf(hm), r = new Uint8Array(CLIP.rows * CLIP.cols);
  for (let i = 0; i < CLIP.rows; i++) for (let j = 0; j < CLIP.cols; j++) { const h = H.cast(headC, dirOf(CLIP.el0 + i * CLIP.step, j * CLIP.step)); if (h) r[i * CLIP.cols + j] = Math.min(255, Math.max(1, Math.round(h.t * 1000))); }
  HATS[hm] = { ...CLIP, r: b64(r) };
}
// hair inner maps: from the head's centre, the distance to the inside of each hairstyle in every direction (the same
// grid as a hat's). A face's scalp cap is pulled in under the worn hair with it at runtime.
const HAIRS = {};
for (const hm of uniqMeshes('hair')) {
  const H = rayOf(hm), r = new Uint8Array(CLIP.rows * CLIP.cols);
  for (let i = 0; i < CLIP.rows; i++) for (let j = 0; j < CLIP.cols; j++) { const h = H.cast(headC, dirOf(CLIP.el0 + i * CLIP.step, j * CLIP.step)); if (h) r[i * CLIP.cols + j] = Math.min(255, Math.max(1, Math.round(h.t * 1000))); }
  HAIRS[hm] = { ...CLIP, r: b64(r) };
}
/**
 * Scalp caps (B3). Every Let's Go face mesh is open where its own hair always covered it: the crown and the back of the
 * head, and on some faces (the Psychic's, the townspeople's, Green's) much of the forehead. Under another hairstyle the
 * opening showed as a dark hole (the outline's inside). Each face gets a cap that closes it: a dome on a grid of
 * directions round the head's centre whose radius is the face's own surface where the face is (1 mm under it, in a band
 * one cell wide, so the join hides under the face) and, where it isn't, a smooth continuation of it (Laplace over the
 * grid). It samples one texel of plain skin (faceSkinTex's capUV), rides on the head, and at runtime is pulled in under
 * the worn hair and hat (fit.ts pullUnder), so it only ever shows where no hair covers: as forehead or scalp skin.
 * The vertices are appended to the face's skin primitive (no extra draw); PartDef.cap says where they start.
 */
const CAPG = { el0: -14, dEl: 7, rows: 15, dAz: 12 };
const capLog = [];
function capFace(m) {
  const gi = m.groups.findIndex((g) => g.kind === 'skin' && !g.tag), g = m.groups[gi], R = rayOf(m.id);
  const cols = 360 / CAPG.dAz, rows = CAPG.rows, N = rows * cols, at = (i, j) => i * cols + ((j + cols) % cols);
  const dir = (i, j) => dirOf(CAPG.el0 + i * CAPG.dEl, j * CAPG.dAz);
  const fixed = new Uint8Array(N), r = new Float64Array(N);
  let sum = 0, cnt = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const h = R.cast(headC, dir(i, j), 0.005, 0.3); if (h) { fixed[at(i, j)] = 1; r[at(i, j)] = h.t - 0.001; sum += h.t; cnt++; } }
  if (!cnt) throw new Error(`${m.id}: no face round the head's centre`);
  for (let k = 0; k < N; k++) if (!fixed[k]) r[k] = sum / cnt;
  // Laplace over the free nodes (Gauss-Seidel; the grid's top and bottom rows see only the neighbours they have)
  for (let it = 0; it < 600; it++) for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const k = at(i, j); if (fixed[k]) continue;
    let s = r[at(i, j - 1)] + r[at(i, j + 1)], c = 2;
    if (i > 0) { s += r[at(i - 1, j)]; c++; }
    if (i < rows - 1) { s += r[at(i + 1, j)]; c++; } else { let t = 0; for (let jj = 0; jj < cols; jj++) t += r[at(i, jj)]; s += t / cols; c++; }   // over the pole
    r[k] = s / c;
  }
  for (let k = 0; k < N; k++) r[k] = Math.min(0.12, Math.max(0.04, r[k]));
  // the cap: every free node and the face nodes next to one (the band the join hides in)
  const use = new Uint8Array(N);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (fixed[at(i, j)]) continue;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (i + di >= 0 && i + di < rows) use[at(i + di, j + dj)] = 1;
  }
  if (!use.some(Boolean)) return null;
  const from = g.pos.length / 3, id = new Int32Array(N).fill(-1);
  const P = (k) => { const i = Math.floor(k / cols), j = k % cols, d = dir(i, j); return [headC[0] + d[0] * r[k], headC[1] + d[1] * r[k], headC[2] + d[2] * r[k]]; };
  const add = (p) => { const v = g.pos.length / 3; g.pos.push(...p); g.nor.push(0, 0, 0); g.uv.push(...m.capUV); g.jn.push('Head', null, null, null); g.jw.push(1, 0, 0, 0); g.reg.push('head'); return v; };
  for (let k = 0; k < N; k++) if (use[k]) id[k] = add(P(k));
  let pole = -1;
  const topUsed = [...Array(cols).keys()].some((j) => use[at(rows - 1, j)]);
  if (topUsed) { let t = 0; for (let j = 0; j < cols; j++) t += r[at(rows - 1, j)]; pole = add([headC[0], headC[1] + t / cols, headC[2]]); }
  const tris = [];
  const tri = (a, b, c) => {   // outward: away from the head's centre
    const pa = g.pos.slice(a * 3, a * 3 + 3), pb = g.pos.slice(b * 3, b * 3 + 3), pc = g.pos.slice(c * 3, c * 3 + 3);
    const n = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
    const o = [(pa[0] + pb[0] + pc[0]) / 3 - headC[0], (pa[1] + pb[1] + pc[1]) / 3 - headC[1], (pa[2] + pb[2] + pc[2]) / 3 - headC[2]];
    tris.push(...(n[0] * o[0] + n[1] * o[1] + n[2] * o[2] >= 0 ? [a, b, c] : [a, c, b]));
  };
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j < cols; j++) {
    const a = id[at(i, j)], b = id[at(i, j + 1)], c = id[at(i + 1, j + 1)], d = id[at(i + 1, j)];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    tri(a, b, c); tri(a, c, d);
  }
  if (pole >= 0) for (let j = 0; j < cols; j++) { const a = id[at(rows - 1, j)], b = id[at(rows - 1, j + 1)]; if (a >= 0 && b >= 0) tri(a, b, pole); }
  g.idx.push(...tris);
  // normals: area-weighted over the cap's own triangles
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], pa = g.pos.slice(a * 3, a * 3 + 3), pb = g.pos.slice(b * 3, b * 3 + 3), pc = g.pos.slice(c * 3, c * 3 + 3);
    const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k2 = 0; k2 < 3; k2++) g.nor[v * 3 + k2] += n[k2];
  }
  for (let v = from; v < g.pos.length / 3; v++) { const l = Math.hypot(g.nor[v * 3], g.nor[v * 3 + 1], g.nor[v * 3 + 2]) || 1; for (let k2 = 0; k2 < 3; k2++) g.nor[v * 3 + k2] /= l; }
  capLog.push(`${m.id} ${tris.length / 3}`);
  return { prim: gi, from, tris: tris.length / 3 };
}
const MATS = new Map(), matsOf = (pose, spread) => { const k = `${pose}|${spread}`; let s = MATS.get(k); if (!s) MATS.set(k, (s = poseMatrices(pose, spread))); return s; };
/** a top's or bottom's arm spread (degrees): measured (armSpread, below), else as sources.json sets it */
const SPREAD = new Map();
const spreadOf = (mid) => { const b = mid.split('#')[0]; return SPREAD.get(b) ?? Math.max(0, ...PARTS.filter((p) => p.mesh === b).map((p) => p.spread ?? 0)); };
/** every spread a garment is worn at: the runtime holds the arms out by the wider of the top's and the bottom's
 *  (AvatarBody.spread), so a top is fitted at its own and at each bottom's that is wider */
const spreadsOf = (mid) => {
  const b = mid.split('#')[0], s = spreadOf(b);
  return PARTS.some((p) => p.mesh === b && p.slot === 'top') ? [...new Set([s, ...uniqMeshes('bottom').map((m) => Math.max(s, spreadOf(m)))])].sort((x, y) => x - y) : [s];
};
// ---------------------------------------------------------------- layering: the outer layer wins (Phase 1.2)
// Any top over any bottom, any trouser hem with any shoes, any bag or long hair over any top: for every pair that
// overlaps, the outer layer stays as it was made and the points of the inner one that would show through it are pulled
// in toward the body's axis until they sit 2 mm under it, tapering over their neighbours so nothing creases. The body is
// the inner layer of every garment (3 mm). Measured in the bind pose and in every pose of poses.json (the largest pull
// wins), so a shoulder or bust that only pokes out with the arms down is pulled in too. Stored sparse per pair
// (index.fit: `outer|inner`) and applied at runtime to whatever is worn (src/avatar/fit.ts); a pair whose layers don't
// touch stores nothing.
const MARGIN = { body: 0.003, cloth: 0.002 };
const vertsByPrim = (m) => m.groups.map((g) => Array.from({ length: g.pos.length / 3 }, (_, i) => ({ p: [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], j: g.jn[i * 4] })));
/** neighbours within one primitive, through welded positions (UV seams don't cut the taper) */
const adjOf = (g) => {
  const wid = weldIds(g.pos, 1e-5), A = Array.from({ length: g.pos.length / 3 }, () => new Set()), same = new Map();
  for (let i = 0; i < wid.length; i++) { if (!same.has(wid[i])) same.set(wid[i], []); same.get(wid[i]).push(i); }
  for (let t = 0; t < g.idx.length; t += 3) for (let k = 0; k < 3; k++) for (const a of same.get(wid[g.idx[t + k]])) for (let l = 1; l < 3; l++) for (const b of same.get(wid[g.idx[t + (k + l) % 3]])) A[a].add(b);
  return A;
};
const ADJ = new Map(); const adjByPrim = (m) => { let a = ADJ.get(m.id); if (!a) ADJ.set(m.id, (a = m.groups.map(adjOf))); return a; };
/** the blended skinning matrix of point i */
const skinMat = (S, jn, jw, i, toRig) => { const M = new Array(16).fill(0); for (let k = 0; k < 4; k++) { const w = jw[i * 4 + k], n = jn[i * 4 + k]; if (!w || !n) continue; const m = S.get(toRig(n)); for (let e = 0; e < 16; e++) M[e] += w * m[e]; } return M; };
const POSED_RAY = new Map();
/** a mesh's triangles in a pose, ray-castable */
const posedRay = (mid, pose, spread) => {
  const k = `${mid}|${pose}|${spread}`; let R = POSED_RAY.get(k); if (R) return R;
  if (pose === 'bind') R = rayOf(mid);
  else {
    const m = meshOf(mid), toRig = rigOfJoint(m), S = matsOf(pose, spread), T = [];
    for (const g of m.groups) { const { P } = skinPts(S, g.pos, g.nor, g.jn, g.jw, toRig); for (let i = 0; i < g.idx.length; i++) { const v = g.idx[i] * 3; T.push(P[v], P[v + 1], P[v + 2]); } }
    R = new RayMesh(new Float32Array(T));
  }
  if (POSED_RAY.size > 600) POSED_RAY.clear();
  POSED_RAY.set(k, R); return R;
};
/** an inner layer's points: per primitive, positions with their joints and weights (toRig: chain bone -> rig joint) */
const four = (a, fill) => [0, 1, 2, 3].map((k) => a[k] ?? fill);
const innerOfBody = (B) => [{ pos: B.mesh.V.flatMap((v) => v.p), jn: B.mesh.V.flatMap((v) => four(v.j, '')), jw: B.mesh.V.flatMap((v) => four(v.w, 0)), toRig: (n) => n }];
const innerOfMesh = (mid) => { const m = meshOf(mid), toRig = rigOfJoint(m); return m.groups.map((g) => ({ pos: g.pos, jn: g.jn, jw: g.jw, toRig })); };
/** how far each inner point must move in so it sits `margin` under the outer layer (0 where it already does), the
 *  largest over the bind pose and every test pose */
function conform(inner, adj, outer, margin, maxOff, spread = 0, poses = ['bind', ...POSE_LIST]) {
  const off = inner.map((q) => new Float32Array(q.pos.length / 3));
  for (const pose of poses) {
    const S = pose === 'bind' ? null : matsOf(pose, spread), R = posedRay(outer, pose, spread);
    inner.forEach((q, pi) => {
      const n = q.pos.length / 3, o = off[pi];
      for (let i = 0; i < n; i++) {
        const p0 = [q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2]], a0 = axisFor(p0, q.toRig(q.jn[i * 4] ?? ''));
        let p = p0, a = a0;
        if (S) { const M = skinMat(S, q.jn, q.jw, i, q.toRig); p = xfP(M, ...p0); a = xfP(M, ...a0); }
        const d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], L = Math.hypot(...d); if (L < 1e-4) continue;
        const hs = R.all(a, d.map((x) => x / L), 1e-4, L + 0.05);
        if (!hs.length) continue;
        let t = hs[0].t; for (const h of hs) if (Math.abs(h.t - L) < Math.abs(t - L)) t = h.t;
        if (t < L - 0.05) continue;
        const need = L - (t - margin);
        if (need > o[i]) o[i] = Math.min(maxOff, need);
      }
    });
  }
  // taper: a pulled point drags its neighbours part of the way, so the surface bends instead of creasing
  let cnt = 0;
  off.forEach((o, pi) => {
    for (const x of o) if (x > 0) cnt++;
    const A = adj[pi];
    for (let it = 0; it < 3; it++) { const prev = o.slice(); for (let i = 0; i < o.length; i++) { let s2 = 0, c = 0; for (const j of A[i]) { s2 += prev[j]; c++; } if (c) o[i] = Math.max(prev[i], (s2 / c) * 0.55); } }
  });
  return { off, n: cnt };
}
const FIT = {}, fitStats = [], OUTER = {}, BODY_PULL = {}, BODY_PULL_BY = {};
const encOff = (prims) => {
  const bytes = []; let any = false;
  for (const off of prims) { const e = []; off.forEach((o, i) => { const q = Math.round(o / 0.00025); if (q > 0) e.push([i, Math.min(255, q)]); }); if (e.length) any = true; bytes.push(e.length & 255, e.length >> 8); for (const [i, q] of e) bytes.push(i & 255, i >> 8, q); }
  return any ? b64(Uint8Array.from(bytes)) : null;
};
const putFit = (outer, inner, prims, n) => { const e = encOff(prims); if (e) { FIT[`${outer}|${inner}`] = e; fitStats.push(`${outer}|${inner} ${n}`); } };
/** A dress: it reaches well down the legs AND closes round the pelvis (rays out from the middle, at and below the
 *  crotch, meet it all the way round), so the bottom may be left off. An open coat or robe hangs as low but leaves its
 *  front open: it needs a bottom (the Psychic's robes). sources.json can say so outright (npc.<donor>.dress). */
const isDress = (mid) => {
  const m = meshOf(mid), forced = SRC.npc[m.donor]?.dress;
  if (forced !== undefined) return !!forced;
  const b = band(m, ['torso', 'leg']); if (!b || b[0] >= 0.42) return false;
  const R = rayOf(mid), h = J('Hips');
  for (const y of [h[1] - 0.05, h[1] - 0.1]) for (let a = 0; a < 360; a += 20) { const r = (a * Math.PI) / 180; if (!R.cast([0, y, h[2]], [Math.sin(r), 0, Math.cos(r)], 1e-4, 0.4)) return false; }
  return true;
};
/** which of two overlapping garments is outside: the one the other's points sit inside of, mostly (a dress always) */
function outerOf(a, b) {
  const pa = vertsOf([meshOf(a)], (g) => g.kind !== 'skin', ['torso', 'leg']), pb = vertsOf([meshOf(b)], (g) => g.kind !== 'skin', ['torso', 'leg']);
  if (!pa.length || !pb.length) return null;
  const lo = Math.max(Math.min(...pa.map((p) => p[1])), Math.min(...pb.map((p) => p[1]))), hi = Math.min(Math.max(...pa.map((p) => p[1])), Math.max(...pb.map((p) => p[1])));
  if (hi - lo < 0.003) return null;
  const Ra = rayOf(a);
  let ins = 0, outs = 0;
  for (const p of pb) {
    if (p[1] < lo || p[1] > hi) continue;
    const ax = p[1] < J('Hips')[1] - 0.06 ? legAxis(p) : spineAxis(p), d = [p[0] - ax[0], p[1] - ax[1], p[2] - ax[2]], L = Math.hypot(...d); if (L < 1e-4) continue;
    const hs = Ra.all(ax, d.map((x) => x / L), 1e-4, 0.5); if (!hs.length) continue;
    let t = hs[0].t; for (const h of hs) if (Math.abs(h.t - L) < Math.abs(t - L)) t = h.t;
    if (t > L + 0.0015) ins++; else if (t < L - 0.0015) outs++;
  }
  return { outer: outs > ins ? b : a, ins, outs };
}
const garmentMeshes = [...uniqMeshes('top'), ...uniqMeshes('bottom'), ...uniqMeshes('shoes')];
/**
 * The body inside one garment: where the garment covers it, in the bind pose, every test pose and every clip frame (a top
 * at every spread it is worn at), each body point must sit `margin` inside the garment's outward-facing shell, measured
 * along the point's welded normal (ray casts from 3 cm outside to 3 cm inside; faces looking the other way, a lining or the
 * far side of a sleeve, don't count, nor does any part of the garment that isn't the point's own cover: coversAt, an arm's
 * sleeve hanging by the ribs). The garment is taken as its layering leaves it at its deepest (fitId: a shirt drawn in under
 * a bag strap). What each point needs then spreads over the surface as a
 * membrane (it never drops below a point's own need and falls off ring by ring), so the body narrows smoothly under the
 * garment, with no step at a seam and no crease. One value per position: every copy of a point moves alike. The runtime
 * moves the point in along its welded normal (src/avatar/fit.ts applyAlong).
 */
// isRest: the poses that count as rest (the bind pose, the relaxed pose, the battle's idle): there any part of a garment
// under the skin shows, whosever cover it is (refinePull)
const BODY_FIT = { margin: 0.003, reach: 0.03, max: 0.03, decay: 0.8, iterations: 40, corr: 0.045, out: 0.12, in: 0.03 };
const isRest = (pose) => pose === 'bind' || pose === 'relaxed' || pose.startsWith('idle@');
/** Is a garment hit (posed, in posedRay's triangle order) the garment's own cover of body point p0 (bind pose, welded
 *  normal n0 at u)? Where the hit lies on the garment in the bind pose sits over p0: within BODY_FIT.corr of the line out
 *  of the body along n0, from BODY_FIT.in under the skin to BODY_FIT.out over it (a baggy gi or a flared jacket stands well
 *  off the body). A shirt's shoulder over the body's shoulder counts in every pose; a sleeve hanging by the ribs (made out
 *  along the T-posed arm) never does. */
const coversAt = (bindT, h, p0, n0) => {
  const b = h.i * 9, w = 1 - h.u - h.v;
  const d = [0, 1, 2].map((a) => bindT[b + a] * w + bindT[b + 3 + a] * h.u + bindT[b + 6 + a] * h.v - p0[a]);
  const along = d[0] * n0[0] + d[1] * n0[1] + d[2] * n0[2];
  if (along < -BODY_FIT.in || along > BODY_FIT.out) return false;
  return Math.hypot(d[0] - n0[0] * along, d[1] - n0[1] * along, d[2] - n0[2] * along) < BODY_FIT.corr;
};
const ALL_POSES = [...POSE_LIST, ...CLIP_POSES];
/** the membrane: each point's need, spread so the surface narrows smoothly round it */
function membrane(W, need) {
  const D = Float32Array.from(need);
  for (let it = 0; it < BODY_FIT.iterations; it++) for (let u = 0; u < W.U; u++) { const nb = W.nb[u]; if (!nb.length) continue; let s = 0; for (const j of nb) s += D[j]; D[u] = Math.max(need[u], (s / nb.length) * BODY_FIT.decay); }
  for (let u = 0; u < W.U; u++) if (D[u] < 0.00025) D[u] = 0;   // under the encoding's step
  return D;
}
/** The welded body pulled in by D (metres per welded vertex, along its welded normal) and skinned by S (null: the bind
 *  pose), into P; N gets the posed surface's normals, area-weighted over every triangle (hidden ones too) and welded, as
 *  src/avatar/qa.ts takes them. */
function posedBody(B, D, S, P, N) {
  const W = B.weld, V = B.mesh.V;
  for (let u = 0; u < W.U; u++) {
    const v = V[W.first[u]], d = D ? D[u] : 0;
    let p = [v.p[0] - W.n[u * 3] * d, v.p[1] - W.n[u * 3 + 1] * d, v.p[2] - W.n[u * 3 + 2] * d];
    if (S) { const M = new Array(16).fill(0); for (let k = 0; k < 4; k++) { const w = v.w[k]; if (!w || !v.j[k]) continue; const s = S.get(v.j[k]); for (let e = 0; e < 16; e++) M[e] += w * s[e]; } p = xfP(M, ...p); }
    P[u * 3] = p[0]; P[u * 3 + 1] = p[1]; P[u * 3 + 2] = p[2];
  }
  N.fill(0);
  for (const [a, b, c] of (B.weldTris ??= B.mesh.F.map((f) => f.map((i) => W.id[i])).filter(([x, y, z]) => x !== y && y !== z && x !== z))) {
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const x of [a, b, c]) { N[x * 3] += n[0]; N[x * 3 + 1] += n[1]; N[x * 3 + 2] += n[2]; }
  }
  for (let u = 0; u < W.U; u++) { const l = Math.hypot(N[u * 3], N[u * 3 + 1], N[u * 3 + 2]) || 1; N[u * 3] /= l; N[u * 3 + 1] /= l; N[u * 3 + 2] /= l; }
}

// ---------------------------------------------------------------- arm spread: a fit table for the hands
// A wide skirt, robe or coat that the hanging hands would pass through holds the arms out (PartDef.spread, degrees; the
// runtime takes the wider of the top's and the bottom's, AvatarBody.spread): the least spread, from the one sources.json
// sets (npc.<id>.spread) up in 4 degree steps to 16, at which no forearm or hand point of either body meets the garment
// in the relaxed pose or any clip frame: from the skin straight in, the garment's outside 1 mm to 2 cm under it (the
// QA's test), where that part of the garment isn't the point's own cover (a sleeve round the forearm is, coversAt). A
// hand wholly under a cape or a robe is covered, not through it. Where no spread clears every point, the least one that
// comes within 10% of the fewest.
const ARM = { poses: ['relaxed', ...CLIP_POSES], step: 4, max: 16 };
function armHits(mid, sp) {
  const bindT = rayOf(mid).T;
  let hits = 0;
  for (const B of Object.values(BODIES)) {
    const W = B.weld, V = B.mesh.V, P = new Float64Array(W.U * 3), N = new Float64Array(W.U * 3);
    const arm = (B.armU ??= [...Array(W.U).keys()].filter((u) => /ForeArm|Hand|Finger/.test(V[W.first[u]].j[0] ?? '')));
    for (const pose of ARM.poses) {
      const R = posedRay(mid, pose, sp);
      posedBody(B, null, matsOf(pose, sp), P, N);
      for (const u of arm) {
        const p = [P[u * 3], P[u * 3 + 1], P[u * 3 + 2]], n = [N[u * 3], N[u * 3 + 1], N[u * 3 + 2]], p0 = V[W.first[u]].p;
        const h = R.cast(p, [-n[0], -n[1], -n[2]], 1e-5, 0.02);
        if (h && h.det > 0 && h.t > 0.001 && !coversAt(bindT, h, p0, [W.n[u * 3], W.n[u * 3 + 1], W.n[u * 3 + 2]])) hits++;
      }
    }
  }
  return hits;
}
const spreadLog = [];
for (const mid of [...uniqMeshes('top'), ...uniqMeshes('bottom')]) {
  const s0 = spreadOf(mid), tried = [{ s: s0, n: armHits(mid, s0) }];
  for (let s = s0 + ARM.step; tried[tried.length - 1].n > 0 && s <= Math.max(ARM.max, s0); s += ARM.step) tried.push({ s, n: armHits(mid, s) });
  const fewest = Math.min(...tried.map((t) => t.n)), best = tried.find((t) => t.n <= fewest * 1.1);
  SPREAD.set(mid, best.s);
  if (best.s !== s0 || best.n) spreadLog.push(`${mid} ${s0}->${best.s}${best.n ? ` (${best.n} hand points still meet it)` : ''}`);
}
for (const p of PARTS) if (p.slot === 'top' || p.slot === 'bottom') { const s = SPREAD.get(p.mesh); if (s) p.spread = s; else delete p.spread; }

// garment pairs (before the body's fit: a garment pulled in under another pulls the body in with it, fitId below)
const layerLog = [];
// hair and bags over a top only in the bind and relaxed poses: an arm raised into long hair or a bag is the pose's
// doing, and shrinking the sleeves for it would only open their cuffs
const STILL = ['bind', 'relaxed'];
const PAIR_OFF = new Map();   // 'outer|inner' -> per primitive, metres each inner point moves in
const pair = (outer, inner, maxOff = 0.06, poses = undefined) => { const r = conform(innerOfMesh(inner), adjByPrim(meshOf(inner)), outer, MARGIN.cloth, maxOff, Math.max(spreadOf(outer), spreadOf(inner)), poses); putFit(outer, inner, r.off, r.n); if (r.n) PAIR_OFF.set(`${outer}|${inner}`, r.off); return r.n; };
for (const tm of uniqMeshes('top')) for (const bm of uniqMeshes('bottom')) {
  const o = isDress(tm) ? { outer: tm, ins: -1, outs: -1 } : outerOf(tm, bm);
  if (!o) continue;
  const inner = o.outer === tm ? bm : tm;
  OUTER[`${tm}|${bm}`] = o.outer;
  const n = pair(o.outer, inner);
  layerLog.push(`${tm} x ${bm}: ${o.outer} outside (bottom in ${o.ins} / out ${o.outs}), ${n} points pulled in`);
}
for (const sm of uniqMeshes('shoes')) for (const bm of uniqMeshes('bottom')) {
  const o = outerOf(sm, bm); if (!o) continue;
  OUTER[`${sm}|${bm}`] = o.outer;
  const n = pair(o.outer, o.outer === sm ? bm : sm);
  layerLog.push(`${sm} x ${bm}: ${o.outer} outside, ${n} points pulled in`);
}
for (const bg of uniqMeshes('bag')) { for (const tm of uniqMeshes('top')) pair(bg, tm, 0.04, STILL); for (const hr of uniqMeshes('hair')) pair(bg, hr, 0.04, STILL); }
for (const hr of uniqMeshes('hair')) for (const tm of uniqMeshes('top')) if (meshOf(tm).donor !== meshOf(hr).donor) pair(hr, tm, 0.03, STILL);
/**
 * A garment as the deepest of its layering moves leave it: every point moved in toward its axis by the most any outer
 * layer asks of it (a bag strap over a shirt's shoulder, a skirt's waistband over a shirt's hem), as the runtime moves it
 * (src/avatar/fit.ts applyMoves: the axis of the point's strongest joint, by its own name). The body is fitted inside
 * this one, so a shirt drawn in under a strap never lets the shoulder under it through. The id of that copy ('<id>#fit'),
 * or the garment's own when nothing moves it.
 */
function fitId(mid) {
  const k = `${mid}#fit`;
  if (MOVED.has(k)) return k;
  const m = meshOf(mid), most = m.groups.map((g) => new Float32Array(g.pos.length / 3));
  let any = false;
  for (const [key, off] of PAIR_OFF) {
    if (key.split('|')[1] !== mid) continue;
    off.forEach((o, gi) => o.forEach((x, i) => { const q = Math.min(255, Math.round(x / 0.00025)) * 0.00025; if (q > most[gi][i]) { most[gi][i] = q; any = true; } }));
  }
  if (!any) return mid;
  const groups = m.groups.map((g, gi) => {
    const pos = g.pos.slice();
    most[gi].forEach((o, i) => {
      if (!o) return;
      const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], a = axisFor(p, g.jn[i * 4] ?? ''), d = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      if (d < 1e-4) return;
      const f = Math.max(0, d - o) / d;
      for (let c = 0; c < 3; c++) pos[i * 3 + c] = a[c] + (p[c] - a[c]) * f;
    });
    return { ...g, pos };
  });
  MOVED.set(k, { ...m, id: k, groups });
  return k;
}

function bodyPull(B, mid) {
  const W = B.weld, V = B.mesh.V, fm = fitId(mid), bindT = rayOf(fm).T, need = new Float32Array(W.U);
  for (const spread of spreadsOf(mid)) for (const pose of ['bind', ...ALL_POSES]) {
    const S = pose === 'bind' ? null : matsOf(pose, spread), R = posedRay(fm, pose, spread);
    for (let u = 0; u < W.U; u++) {
      const v = V[W.first[u]];
      let p = v.p, n = [W.n[u * 3], W.n[u * 3 + 1], W.n[u * 3 + 2]];
      if (S) {
        const M = new Array(16).fill(0); for (let k = 0; k < 4; k++) { const w = v.w[k]; if (!w || !v.j[k]) continue; const s = S.get(v.j[k]); for (let e = 0; e < 16; e++) M[e] += w * s[e]; }
        p = xfP(M, ...p);
        const nn = [M[0] * n[0] + M[4] * n[1] + M[8] * n[2], M[1] * n[0] + M[5] * n[1] + M[9] * n[2], M[2] * n[0] + M[6] * n[1] + M[10] * n[2]], l = Math.hypot(...nn) || 1;
        n = nn.map((x) => x / l);
      }
      const o = [p[0] + n[0] * BODY_FIT.reach, p[1] + n[1] * BODY_FIT.reach, p[2] + n[2] * BODY_FIT.reach];
      let inner = null;
      for (const h of R.all(o, [-n[0], -n[1], -n[2]], 1e-5, BODY_FIT.reach * 2)) {
        const tn = R.normal(h.i); if (tn[0] * n[0] + tn[1] * n[1] + tn[2] * n[2] < 0.3) continue;
        if (!coversAt(bindT, h, v.p, [W.n[u * 3], W.n[u * 3 + 1], W.n[u * 3 + 2]])) continue;
        const s = BODY_FIT.reach - h.t; inner = inner === null ? s : Math.min(inner, s);
      }
      if (inner === null) continue;
      const q = BODY_FIT.margin - inner;
      if (q > need[u]) need[u] = Math.min(BODY_FIT.max, q);
    }
  }
  return { need, D: membrane(W, need) };
}
/** per-vertex moves from a welded pull */
const offOf = (B, D) => { const off = new Float32Array(B.mesh.V.length); B.mesh.V.forEach((_, i) => { off[i] = D[B.weld.id[i]]; }); return off; };
// the body inside every garment
const PULL_STATE = {};   // mesh -> body -> { need, D } (welded), for the check after the hiding (refinePull)
for (const mid of garmentMeshes) for (const B of Object.values(BODIES)) {
  const r = bodyPull(B, mid);
  (PULL_STATE[mid] ??= {})[B.key] = r;
  const off = offOf(B, r.D);
  (BODY_PULL_BY[mid] ??= {})[B.key] = off;
  const pull = (BODY_PULL[B.key] ??= new Float32Array(B.mesh.V.length));
  off.forEach((o, i) => { if (o > pull[i]) pull[i] = o; });
}

// ---------------------------------------------------------------- hiding: which body triangles each garment covers
// A body triangle is hidden under a top, bottom or shoe when its corners and centre all meet the garment along their
// normal (from 2 cm inside to 3 cm outside) at least 1 cm from the garment's open edges, and the garment alone hides it
// from every camera round the trainer (10 deg below to 60 deg above, every 30 deg: src/avatar/qa.ts uses the same set),
// in the bind pose AND in every pose of poses.json and every clip frame (CLIP_POSES; a top at every spread it is worn
// at): skin always continues 1 cm under every hem, so bending never opens a
// gap, a neck seen past a collar or a wrist seen up a wide sleeve stays drawn, and a triangle a pose would bring out from
// under a cuff (curled fingers, a bent elbow) stays drawn too (architecture.md §5.2).
const CAMS = [];
for (const el of [-10, 12, 35, 60]) for (let az = 0; az < 360; az += 30) { const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180; CAMS.push([Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]); }
/** the garment's open edges, welded once; their positions come per pose */
const bordersOf = (m) => m.groups.map((g) => { const wid = weldIds(g.pos, 1e-5); return borderLoops(g.idx, wid).flatMap((L) => L.map((a, k) => [a, L[(k + 1) % L.length]])); });
function segGrid(segs) {
  const C = 0.02, grid = new Map(), key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  for (const s of segs) {
    const n = Math.ceil(Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1], s[1][2] - s[0][2]) / C) + 1;
    const seen = new Set();
    for (let k = 0; k <= n; k++) { const t = k / n, p = [0, 1, 2].map((a) => s[0][a] + (s[1][a] - s[0][a]) * t), kk = key(...p); if (!seen.has(kk)) { seen.add(kk); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(s); } }
  }
  return (p) => {
    let best = 1e9; const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), cz = Math.floor(p[2] / C);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const [a, b] of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-12;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
      best = Math.min(best, Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t));
    }
    return best;
  };
}
const OCCL = {};
const BOTTOMS = new Set(uniqMeshes('bottom'));
const occlStats = [];
const BODY_POSED = new Map();
// the body as the garment's own pull leaves it (the least it is pulled in under this garment), or as the deepest pull
// of any garment leaves it (the most): a triangle is hidden only if it is hidden in both
const bodyPosed = (B, pose, spread, own = null) => {
  const k = `${B.key}|${pose}|${spread}|${own ?? 'max'}`; let r = BODY_POSED.get(k);
  if (!r) {
    if (own && BODY_POSED.size > 64) for (const key of [...BODY_POSED.keys()]) if (!key.endsWith('|max')) BODY_POSED.delete(key);
    const V = B.mesh.V, f4 = (a, x) => [0, 1, 2, 3].map((k2) => a[k2] ?? x), pull = own ? BODY_PULL_BY[own]?.[B.key] : BODY_PULL[B.key];
    // pulled in along the welded normal, as the runtime moves it
    const pos = V.flatMap((v, i) => { const o = pull?.[i] ?? 0; if (!o) return v.p; const u = B.weld.id[i]; return [v.p[0] - B.weld.n[u * 3] * o, v.p[1] - B.weld.n[u * 3 + 1] * o, v.p[2] - B.weld.n[u * 3 + 2] * o]; });
    r = skinPts(matsOf(pose, spread), pos, V.flatMap((v) => v.n), V.flatMap((v) => f4(v.j, '')), V.flatMap((v) => f4(v.w, 0))); BODY_POSED.set(k, r);
  }
  return r;
};
for (const mid of [...uniqMeshes('top'), ...uniqMeshes('bottom'), ...uniqMeshes('shoes')]) {
  const m = meshOf(mid), toRig = rigOfJoint(m), edges = bordersOf(m), spreads = spreadsOf(mid);
  OCCL[mid] = {};
  const posedG = new Map();
  const garment = (pose, spread) => {
    let r = posedG.get(`${pose}|${spread}`); if (r) return r;
    const S = matsOf(pose, spread), T = [], segs = [];
    m.groups.forEach((g, gi) => {
      const { P } = skinPts(S, g.pos, g.nor, g.jn, g.jw, toRig);
      for (let i = 0; i < g.idx.length; i++) { const v = g.idx[i] * 3; T.push(P[v], P[v + 1], P[v + 2]); }
      for (const [a, b] of edges[gi]) segs.push([[P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]]);
    });
    r = { R: new RayMesh(new Float32Array(T)), edge: segGrid(segs) };
    posedG.set(`${pose}|${spread}`, r); return r;
  };
  for (const B of Object.values(BODIES)) {
    const F = B.mesh.F, V = B.mesh.V;
    // the pelvis a bottom closes round on all four sides (the crotch between two shorts legs) goes too, so the gap
    // between the legs shows the shorts' own inside, not a pale wedge of body
    const isBottom = BOTTOMS.has(mid), waistTop = isBottom ? band(m, null)?.[1] ?? 0 : 0;
    const pelvis = F.map((f) => f.every((i) => /^(Hips|Waist|Spine1)$/.test(V[i].j[0] ?? '')));
    let cand = F.map((_, t) => t);
    for (const spread of spreads) for (const pose of ['bind', ...ALL_POSES]) {
      for (const own of [mid, null]) {
      const { R, edge } = garment(pose, spread), { P, N } = bodyPosed(B, pose, spread, own);
      const pt = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], nm = (i) => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
      const covered = (p, n) => { const o = [p[0] - n[0] * 0.02, p[1] - n[1] * 0.02, p[2] - n[2] * 0.02]; const h = R.cast(o, n, 0, 0.05); if (!h) return false; return edge([o[0] + n[0] * h.t, o[1] + n[1] * h.t, o[2] + n[2] * h.t]) >= 0.01; };
      const enclosed = (p) => [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].every((d) => R.cast(p, d, 1e-4, 0.06));
      cand = cand.filter((t) => {
        const f = F[t], Q = f.map(pt), c = [0, 1, 2].map((a) => (Q[0][a] + Q[1][a] + Q[2][a]) / 3);
        const e1 = [Q[1][0] - Q[0][0], Q[1][1] - Q[0][1], Q[1][2] - Q[0][2]], e2 = [Q[2][0] - Q[0][0], Q[2][1] - Q[0][1], Q[2][2] - Q[0][2]];
        const fn0 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], fl = Math.hypot(...fn0) || 1, fn = fn0.map((x) => x / fl);
        const inPelvis = isBottom && pelvis[t] && (pose === 'bind' ? c[1] < waistTop : true) && enclosed(c);
        if (inPelvis) return true;   // inside the bottom's closed pelvis: its own inside shows there, not skin
        if (!(f.every((i) => covered(pt(i), nm(i))) && covered(c, fn))) return false;
        // the garment hides it from every camera it faces (its centre and its corners halfway in)
        const probes = [c, ...Q.map((p) => [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2, (p[2] + c[2]) / 2])];
        for (const d of CAMS) {
          if (fn[0] * d[0] + fn[1] * d[1] + fn[2] * d[2] < 0.15) continue;
          for (const p of probes) if (!R.cast([p[0] + d[0] * 1e-3, p[1] + d[1] * 1e-3, p[2] + d[2] * 1e-3], d, 0, 1)) return false;
        }
        return true;
      });
      }
    }
    const bits = new Uint8Array(Math.ceil(F.length / 8));
    for (const t of cand) bits[t >> 3] |= 1 << (t & 7);
    OCCL[mid][B.key] = b64(bits);
    occlStats.push(`${mid}/${B.key} ${cand.length}`);
  }
}

// ---------------------------------------------------------------- the check: no body through a garment
// Every body point a garment leaves drawn is checked in the bind pose, every test pose and every clip frame as the lab's
// QA checks it (src/avatar/qa.ts): from the posed point straight in along the posed surface's normal (area-weighted over
// every body triangle, welded), the garment's outside must not lie under the skin. The QA flags it from 2 mm; this from
// 1 mm and down to 2 cm. Where it does, and that part of the garment is the point's own cover (coversAt; at rest any part
// but a hand's), the point needs that much more pull plus the margin; the membrane spreads it again and the check runs
// again, up to five rounds. The pulls only grow, so the hiding above (measured with the smaller ones) still holds.
const refineLog = [];
const SHOES = new Set(uniqMeshes('shoes'));
const REFINE = { min: 0.001, reach: 0.02, rounds: 5 };
function refinePull(B, mid) {
  const W = B.weld, V = B.mesh.V, st = PULL_STATE[mid][B.key], fm = fitId(mid), bindT = rayOf(fm).T;
  const bits = Buffer.from(OCCL[mid][B.key], 'base64'), drawn = new Uint8Array(W.U);
  B.mesh.F.forEach((f, t) => { if (!(bits[t >> 3] & (1 << (t & 7)))) for (const i of f) drawn[W.id[i]] = 1; });
  const P = new Float64Array(W.U * 3), N = new Float64Array(W.U * 3), found = [];
  // at rest any part of the garment under the skin shows, whosever cover it is: only a hand or an arm is left to the arm
  // spread (a hand by a skirt)
  const limb = (B.limbU ??= Uint8Array.from({ length: W.U }, (_, u) => (/Arm|Hand|Finger/.test(V[W.first[u]].j[0] ?? '') ? 1 : 0)));
  let other = 0;
  const why = new Map();   // the last round's points still through: what each needs (V=1 prints them)
  const atRest = new Set();   // ... and those through it at rest
  for (let round = 0; round < REFINE.rounds; round++) {
    const add = new Float32Array(W.U);
    other = 0; why.clear(); atRest.clear();
    for (const spread of spreadsOf(mid)) for (const pose of ['bind', ...ALL_POSES]) {
      const R = posedRay(fm, pose, spread);
      posedBody(B, st.D, pose === 'bind' ? null : matsOf(pose, spread), P, N);
      for (let u = 0; u < W.U; u++) {
        if (!drawn[u]) continue;
        const h = R.cast([P[u * 3], P[u * 3 + 1], P[u * 3 + 2]], [-N[u * 3], -N[u * 3 + 1], -N[u * 3 + 2]], 1e-5, REFINE.reach);
        if (!h || h.det <= 0 || h.t <= REFINE.min) continue;
        if (!coversAt(bindT, h, V[W.first[u]].p, [W.n[u * 3], W.n[u * 3 + 1], W.n[u * 3 + 2]]) && !(isRest(pose) && !limb[u])) { other++; continue; }
        if (isRest(pose)) atRest.add(u);
        if (h.t + BODY_FIT.margin > add[u]) { add[u] = h.t + BODY_FIT.margin; why.set(u, `${pose}@${spread} at ${V[W.first[u]].p.map((x) => x.toFixed(3))} ${(h.t * 1000).toFixed(1)}mm in, pulled ${(st.D[u] * 1000).toFixed(1)}`); }
      }
    }
    let bad = 0;
    for (let u = 0; u < W.U; u++) if (add[u] > 0) { bad++; st.need[u] = Math.min(BODY_FIT.max, Math.max(st.need[u], st.D[u] + add[u])); }
    found.push(bad);
    if (!bad) break;
    st.D = membrane(W, st.need);
  }
  // a shoe hides what it can't take in at rest (a teen's ankle in an adult's tall boot: pulled further it would fold in on
  // itself): every body triangle round such a point leaves the body's index under that shoe. A foot rides with its shoe,
  // so this stays hidden in motion too (done for every garment, it opened more holes in a walk than it closed at rest)
  let culled = 0;
  if (SHOES.has(mid) && found[found.length - 1] && atRest.size) {
    const bits = Buffer.from(OCCL[mid][B.key], 'base64');
    B.mesh.F.forEach((f, t) => { if (f.some((i) => atRest.has(W.id[i])) && !(bits[t >> 3] & (1 << (t & 7)))) { bits[t >> 3] |= 1 << (t & 7); culled++; } });
    OCCL[mid][B.key] = b64(bits);
  }
  refineLog.push(`${mid}/${B.key} ${found.join('>')}${culled ? ` (${culled} triangles hidden)` : atRest.size ? ` (${atRest.size} still through at rest)` : ''}${other ? ` (+${other} through parts not its own cover)` : ''}`);
  if (process.env.V && why.size) for (const w of [...why.values()].slice(0, 6)) fitLog.push(`still through ${mid}/${B.key}: ${w}`);
}
for (const mid of garmentMeshes) for (const B of Object.values(BODIES)) {
  refinePull(B, mid);
  const st = PULL_STATE[mid][B.key];
  putFit(mid, `body_${B.key}`, [offOf(B, st.D)], st.need.reduce((s, x) => s + (x > 0 ? 1 : 0), 0));
}

// ---------------------------------------------------------------- names
// Player-kit designs are named for what they look like: the strongest colours of the texels the piece really uses
// ("Red and white shirt"); NPC pieces for whose they are ("Misty's crop top"); tools/avatar/names.json overrides any.
const NAMES = fs.existsSync(path.join(ROOT, 'tools/avatar/names.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/avatar/names.json'), 'utf8')) : {};
const COLOUR_NAMES = { black: '#1e1e22', charcoal: '#3b3d42', grey: '#8a8c90', silver: '#c4c6ca', white: '#f3f3f0', cream: '#efe2c4', beige: '#d7c09c', tan: '#bb9468', brown: '#7a4a2e', chocolate: '#4b2e1e', red: '#cf2e2e', crimson: '#9c1d30', maroon: '#682028', pink: '#ef8fb2', rose: '#d95a7c', coral: '#ef7a5c', orange: '#ef8124', peach: '#f4b58e', gold: '#d6a425', yellow: '#efd43c', lime: '#a6d13c', green: '#3c9a48', olive: '#7a7d2e', 'forest green': '#2e5a37', mint: '#9fe0c2', teal: '#1f8888', turquoise: '#3cc2c6', 'sky blue': '#7cc0ec', blue: '#2f62c6', navy: '#1f2d58', indigo: '#3c3a8e', purple: '#7a40a0', lavender: '#b8a4de', magenta: '#bf369d' };
const CN = Object.entries(COLOUR_NAMES).map(([n, h]) => [n, toLab(rgbOf(h))]);
const colourName = (rgb) => { const L = toLab(rgb); return CN.reduce((b, c) => (dE(c[1], L) < dE(b[1], L) ? c : b))[0]; };
/** the main colours a design shows on its mesh: texels under the mesh's UV triangles, binned and named */
async function designColours(file, m) {
  const A = await rawOf(file), w = A.w, h = A.h, used = new Uint8Array(w * h);
  for (const g of m.groups) for (let t = 0; t < g.idx.length; t += 3) {
    const P = [0, 1, 2].map((k) => [g.uv[g.idx[t + k] * 2] * w, g.uv[g.idx[t + k] * 2 + 1] * h]);
    const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])))), x1 = Math.min(w - 1, Math.ceil(Math.max(...P.map((p) => p[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])))), y1 = Math.min(h - 1, Math.ceil(Math.max(...P.map((p) => p[1]))));
    const ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); if (Math.abs(ar) < 1e-9) continue;
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
      const w0 = ((P[1][0] - x) * (P[2][1] - y) - (P[2][0] - x) * (P[1][1] - y)) / ar, w1 = ((P[2][0] - x) * (P[0][1] - y) - (P[0][0] - x) * (P[2][1] - y)) / ar;
      if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) used[y * w + x] = 1;
    }
  }
  const count = new Map(); let total = 0;
  for (let i = 0; i < w * h; i++) {
    if (!used[i]) continue;
    const rgb = [A.d[i * 4], A.d[i * 4 + 1], A.d[i * 4 + 2]], L = toLab(rgb)[0];
    if (L < 14) continue;   // ink and the darkest folds don't name a garment
    const n = colourName(rgb); count.set(n, (count.get(n) ?? 0) + 1); total++;
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ n, f: c / total }));
}
const NOUN = SRC.nouns ?? {};
const cap = (s) => s[0].toUpperCase() + s.slice(1);
for (const p of PARTS) {
  if (NAMES[p.id]) { p.name = NAMES[p.id]; continue; }
  if (p.design !== undefined) {
    const cs = await designColours(p.texFile, meshOf(p.mesh));
    const noun = NOUN[`${p.donor}.${p.slot}`] ?? p.slot;
    const two = cs[1] && cs[1].f > 0.2 && cs[1].n !== cs[0].n;
    p.colours = cs.slice(0, 3).map((c) => c.n); p.noun = noun; p.phrase = `${cs[0].n}${two ? ` and ${cs[1].n}` : ''}`;
    p.name = cap(`${p.phrase} ${noun}`);
  } else if (!p.name) {
    const noun = NOUN[`${p.donor}.${p.slot}`] ?? NOUN[`npc.${p.slot}`] ?? p.slot;
    const who = SRC.donors[p.donor].name, generic = SRC.donors[p.donor].generic;
    p.name = generic ? cap(noun) : `${who}'s ${noun}`;
  }
}
// two designs of one piece may still read the same: the third colour, then a number, tells them apart
for (const slot of ['top', 'bottom', 'hat', 'shoes', 'bag']) {
  const by = new Map(); for (const p of partsBy(slot)) { if (!by.has(p.name)) by.set(p.name, []); by.get(p.name).push(p); }
  for (const [nm, ps] of by) {
    if (ps.length < 2 || ps.some((p) => NAMES[p.id])) continue;
    ps.forEach((p) => { const third = p.colours?.[2]; if (p.phrase && third && !p.phrase.includes(third)) p.name = cap(`${p.phrase} ${p.noun} with ${third}`); });
    const again = new Map(); for (const p of ps) again.set(p.name, (again.get(p.name) ?? 0) + 1);
    const nth = new Map(); for (const p of ps) if (again.get(p.name) > 1) { const k = (nth.get(p.name) ?? 0) + 1; nth.set(p.name, k); if (k > 1) p.name = `${p.name} ${['', '', 'II', 'III', 'IV', 'V', 'VI'][k] ?? k}`; }
  }
}
for (const p of PARTS) { delete p.texFile; delete p.colours; delete p.noun; delete p.phrase; }

// ---------------------------------------------------------------- fit rules into the parts
for (const p of PARTS) {
  if (p.slot === 'hair') p.fit = hairFit.get(p.mesh);
  if (p.slot === 'hat') p.hair = partsBy('hair').filter((h) => hatOK.get(p.mesh).includes(h.mesh)).map((h) => h.id);
  if (p.slot === 'hat') p.clip = p.mesh;
}
// a face keeps its painted fringe (and brim) shadow only under its own hair (and its own hats); any other hair flattens it
const FACES = SRC.faces ?? {};
for (const p of PARTS.filter((x) => x.slot === 'face')) {
  // only the face's own hair: a front-view QA once approved others (sources.json faces.hair), but each sheet's shadow
  // follows its own fringe's shape, and painting it over is cleaner than a near match
  const hair = [`hair.${p.donor}`].filter((id) => PARTS.some((x) => x.id === id));
  const hats = FACES.hats?.[p.donor]?.flatMap((id) => (id.endsWith('.*') ? PARTS.filter((x) => x.slot === 'hat' && x.id.startsWith(id.slice(0, -1))).map((x) => x.id) : [id]));
  p.shade = { hair, ...(hats ? { hat: hats } : {}) };
  const m = meshOf(p.mesh);
  if (m.cap === undefined) m.cap = capFace(m);
  if (m.cap) p.cap = m.cap;
}
log('scalp caps', capLog.join(', '));
// tops that reach over the hips cover a bare pelvis: their bottom is optional
for (const p of partsBy('top')) if (isDress(p.mesh)) p.dress = true;

// ---------------------------------------------------------------- write meshes
const CHAIN_SLOTS = ['hair', 'bag', 'top', 'bottom', 'hat'];
const chainMax = Object.fromEntries(CHAIN_SLOTS.map((s) => [s, 0]));
for (const m of MESHES.values()) if (m.chains.length) { if (!m.chainSlot) throw new Error(`${m.id}: chain bones in a part with no chain slot (${m.chains.join(', ')})`); chainMax[m.chainSlot] = Math.max(chainMax[m.chainSlot], m.chains.length); }
const chainBase = {}; { let o = rigNames.length; for (const s of CHAIN_SLOTS) { chainBase[s] = o; o += chainMax[s]; } }
const CAP = rigNames.length + CHAIN_SLOTS.reduce((s, k) => s + chainMax[k], 0);

const meshInfo = new Map();
for (const m of MESHES.values()) {
  const doc = new Document().setLogger(quiet), buf = doc.createBuffer();
  const byName = new Map();
  const scene = doc.createScene('part');
  for (const n of m.nodes) {
    const node = doc.createNode(n.name).setTranslation(n.t).setRotation(n.q).setScale(n.s.map((v) => (Math.abs(v - 1) < 1e-5 ? 1 : v)));
    byName.set(n.name, node);
    if (n.parent) byName.get(n.parent).addChild(node); else scene.addChild(node);
  }
  const skin = doc.createSkin('skin');
  const ibm = new Float32Array(m.skinJoints.length * 16);
  m.skinJoints.forEach((jn, i) => { skin.addJoint(byName.get(jn)); ibm.set(inv(m.rest.get(jn)), i * 16); });
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));
  skin.setSkeleton(byName.get('Origin'));
  const mesh = doc.createMesh(m.id);
  const jIndex = new Map(m.skinJoints.map((n, i) => [n, i]));
  let tris = 0;
  for (const g of m.groups) {
    const n = g.pos.length / 3, jo = new Uint8Array(n * 4), we = new Float32Array(g.jw);
    for (let i = 0; i < n * 4; i++) jo[i] = g.jn[i] ? jIndex.get(g.jn[i]) : 0;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.nor)).setBuffer(buf))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.uv)).setBuffer(buf))
      .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(jo).setBuffer(buf))
      .setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(we).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(g.idx)).setBuffer(buf));
    // single-sided: Game Freak models insides explicitly (a skirt's lining), so two-sided drawing puts them on top
    const mat = doc.createMaterial(g.tag || g.kind).setDoubleSided(false).setAlphaMode('OPAQUE').setMetallicFactor(0).setRoughnessFactor(1);
    if (g.kind === 'eye') mat.setExtras({ gfb: JSON.stringify({ shaderGroup: 'CharaEyeShader', values: { L1ScaleU: 1, L1ScaleV: 3, L1UVTranslateU: 0, L1UVTranslateV: 0 } }) });
    prim.setMaterial(mat);
    mesh.addPrimitive(prim);
    tris += g.idx.length / 3;
  }
  const mn = doc.createNode(m.id).setMesh(mesh).setSkin(skin);
  scene.addChild(mn);
  doc.getRoot().setDefaultScene(scene);
  // no reorder here: every mesh keeps the vertex order its layering moves were measured in (optimiseOrder above), and
  // the bodies keep their triangle order (the hiding bitsets index it). Positions stay float (exact).
  await doc.transform(quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/, quantizeNormal: 8, quantizeTexcoord: 12, quantizeWeight: 16 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bin = await io.writeBinary(doc);
  fs.writeFileSync(path.join(OUT, 'mesh', `${m.id}.glb`), bin);
  meshInfo.set(m.id, { tris, kb: bin.length / 1024, chains: m.chains.length, verts: m.groups.reduce((s, g) => s + g.pos.length / 3, 0) });
}

// ---------------------------------------------------------------- index
for (const p of PARTS) {
  const mi = meshInfo.get(p.mesh), m = MESHES.get(p.mesh);
  p.tris = mi.tris;
  // download for one wearing: the mesh, its textures (+ the iris layer) and masks
  const texIds = new Set(p.mats.flatMap((x) => [x.t, ...(x.eye?.iris ? [x.eye.iris] : [])]));
  const maskIds = new Set(p.mats.flatMap((x) => [x.m, x.eye?.irisMask].filter(Boolean)));
  p.kb = +(mi.kb + [...texIds].reduce((s, t) => s + TEX.get(t).kb, 0) + [...maskIds].reduce((s, t) => s + MASKS.get(t).kb, 0)).toFixed(1);
  if (m.chains.length) p.chain = m.chainSlot;
}
// palettes: the game's own options first (skin and hair tones of both kits, their irises), then a range to pick from
const uniq = (a) => { const out = []; for (const c of a) if (!out.some((o) => dE(toLab(rgbOf(o)), toLab(rgbOf(c))) < 6)) out.push(c); return out; };
const byL = (a) => a.slice().sort((x, y) => toLab(rgbOf(y))[0] - toLab(rgbOf(x))[0]);
/** Skin: 8 tones evenly spaced in lightness (CIE L*) from the kits' lightest to the deepest, along a warm ramp through
 *  the game's own tones (each sample snaps to a game tone within delta-E 3). A sampled tone with little colour in it
 *  (chroma under 15: Let's Go's darkest sheet, #977a75, reads ashen grey-mauve under the toon light) is not an anchor. */
function skinRamp(n = 8) {
  const chroma = (h) => { const L = toLab(rgbOf(h)); return Math.hypot(L[1], L[2]); };
  const anchors = byL(uniq([...gamePal.skin.filter((c) => chroma(c) >= 15 || toLab(rgbOf(c))[0] > 85), '#e8bea3', '#c99474', '#a76f51', '#8a5a46', '#7c4f3a', '#5a382a'])).map((h) => ({ h, L: toLab(rgbOf(h)) }));
  const hi = anchors[0].L[0], lo = anchors[anchors.length - 1].L[0], out = [];
  for (let k = 0; k < n; k++) {
    const L = hi + ((lo - hi) * k) / (n - 1);
    let a = anchors[0], b = anchors[anchors.length - 1];
    for (let i = 0; i + 1 < anchors.length; i++) if (anchors[i].L[0] >= L && anchors[i + 1].L[0] <= L) { a = anchors[i]; b = anchors[i + 1]; break; }
    const t = a.L[0] === b.L[0] ? 0 : (a.L[0] - L) / (a.L[0] - b.L[0]), lab = [L, a.L[1] + (b.L[1] - a.L[1]) * t, a.L[2] + (b.L[2] - a.L[2]) * t];
    const near = anchors.find((x) => dE(x.L, lab) < 3);
    out.push(near ? near.h : hex(fromLab(lab)));
  }
  return out;
}
const palettes = {
  skin: skinRamp(8),
  // hair: 12 natural shades (the kits' own first, then the gaps filled), then 8 bold ones (look.ts NATURAL_HAIR)
  hair: [...uniq([...byL(gamePal.hair), '#1f1b1a', '#3b2a20', '#6b4530', '#8e5a36', '#b5712f', '#c9a063', '#e8d8a8', '#a8a4a0']).slice(0, 12), '#d63a3a', '#ff8a3d', '#f2c94c', '#5cb85c', '#2fa8a0', '#3f6fd8', '#8a5ad0', '#e06aa0'],
  iris: uniq([...gamePal.iris, '#3a6fd0', '#2f9a6a', '#7a4a2a', '#a0782a', '#7a4ab0', '#c0404a', '#d070a0', '#2a9ab0']).slice(0, 12),
};
const reqDefault = { body: 'body.m', face: 'face.chase', hair: 'hair.chase', top: 'top.chase.00', bottom: 'bottom.chase.00', shoes: 'shoes.chase.00' };
const SLOTS = [
  { id: 'body', name: 'Body', required: true }, { id: 'face', name: 'Face', required: true }, { id: 'hair', name: 'Hair', required: true },
  { id: 'hat', name: 'Hat' }, { id: 'top', name: 'Top', required: true }, { id: 'bottom', name: 'Bottom', required: true },
  { id: 'shoes', name: 'Shoes', required: true }, { id: 'bag', name: 'Bag' },
].map((s) => ({ ...s, default: reqDefault[s.id] ?? null }));
const look = (o) => ({ v: 2, kit: 'lgpe', body: 'm', face: null, hair: null, hat: null, top: null, bottom: null, shoes: null, bag: null, ...o });
const has = (id) => PARTS.some((p) => p.id === id);
const PRESETS = [
  { id: 'chase', name: 'Chase', look: look({ body: 'm', face: 'face.chase', hair: 'hair.chase', hat: 'hat.chase.00', top: 'top.chase.00', bottom: 'bottom.chase.00', shoes: 'shoes.chase.00', bag: 'bag.chase.00', ...own.chase }) },
  { id: 'elaine', name: 'Elaine', look: look({ body: 'f', face: 'face.elaine', hair: 'hair.elaine', hat: 'hat.elaine.00', top: 'top.elaine.00', bottom: 'bottom.elaine.00', shoes: 'shoes.elaine.00', bag: 'bag.elaine.00', ...own.elaine }) },
  ...Object.entries(SRC.npc).filter(([, N]) => N.face).map(([nid, N]) => ({ id: nid, name: SRC.donors[nid].preset ?? SRC.donors[nid].name, look: look({
    body: N.sex, face: `face.${nid}`, hair: `hair.${nid}`, top: has(`top.${nid}`) ? `top.${nid}` : null, bottom: has(`bottom.${nid}`) ? `bottom.${nid}` : null,
    shoes: has(`shoes.${nid}`) ? `shoes.${nid}` : null, bag: has(`bag.${nid}`) ? `bag.${nid}` : null, hat: has(`hat.${nid}`) ? `hat.${nid}` : null, ...own[nid],
    // what the donor has no piece of its own for (a Lass's shoes are painted on her skin): sources.json npc.<id>.wear
    ...(N.wear ?? {}),
  }) })),
];
const lookIds = (L) => ['face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'].map((k) => L[k]).filter(Boolean).concat([`body.${L.body}`]);
const index = {
  v: 2, kit: 'lgpe', generator: 'tools/build-avatar.mjs',
  rig: { name: 'gf-teen-1', joints: rigJoints, cap: CAP, chainBase, chainMax, height: 0 },
  // the clip set: clips.glb, the stopgap from tools/avatar/clips.mjs (README 0.3; the native Let's Go clips can replace it)
  clips: fs.existsSync(path.join(DST, 'clips.glb')) ? 'clips.glb' : null,
  headC: headC.map((v) => +v.toFixed(5)),
  palettes,
  slots: SLOTS,
  defaultLook: PRESETS[0].look,
  parts: PARTS,
  presets: PRESETS,
  fit: FIT,
  outer: OUTER,
  bodyTris: Object.fromEntries(Object.values(BODIES).map((B) => [B.key, B.mesh.F.length])),
  occl: OCCL,
  hats: HATS,
  hairs: HAIRS,
};
// rest height of the default look (cap top)
{
  let top = 0;
  for (const id of lookIds(PRESETS[0].look)) { const m = MESHES.get(PARTS.find((p) => p.id === id).mesh); for (const g of m.groups) for (let i = 1; i < g.pos.length; i += 3) top = Math.max(top, g.pos[i]); }
  index.rig.height = +top.toFixed(4);
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));
// swap the new build in. The dev server watches public/, which on Windows blocks renaming the folder, so files are copied:
// the old folder is backed up first; meshes, textures and masks go in, then index.json (so the index never names a file
// that isn't there yet), then stale files go. Item thumbnails (thumb/, baked in the lab, tools/avatar/thumbs.mjs) stay,
// except those of parts that no longer exist. If anything fails, the backup is copied back.
const retry = async (f) => { for (let k = 0; ; k++) { try { return f(); } catch (e) { if (k > 40) throw e; await new Promise((r) => setTimeout(r, 250)); } } };
fs.rmSync(OLD, { recursive: true, force: true });
if (fs.existsSync(DST)) fs.cpSync(DST, OLD, { recursive: true });
const SUBS = ['mesh', 'tex', 'mask'];
try {
  for (const sub of SUBS) {
    fs.mkdirSync(path.join(DST, sub), { recursive: true });
    for (const f of fs.readdirSync(path.join(OUT, sub))) await retry(() => fs.copyFileSync(path.join(OUT, sub, f), path.join(DST, sub, f)));
  }
  await retry(() => fs.copyFileSync(path.join(OUT, 'index.json'), path.join(DST, 'index.json')));
  for (const sub of SUBS) {
    const keep = new Set(fs.readdirSync(path.join(OUT, sub)));
    for (const f of fs.readdirSync(path.join(DST, sub))) if (!keep.has(f)) await retry(() => fs.rmSync(path.join(DST, sub, f)));
  }
  const thumbs = path.join(DST, 'thumb'), ids = new Set(PARTS.map((p) => p.id));
  if (fs.existsSync(thumbs)) for (const f of fs.readdirSync(thumbs)) if (!ids.has(f.replace(/\.webp$/, ''))) await retry(() => fs.rmSync(path.join(thumbs, f)));
  for (const e of fs.readdirSync(DST)) if (![...SUBS, 'thumb', 'index.json', 'clips.glb'].includes(e)) await retry(() => fs.rmSync(path.join(DST, e), { recursive: true, force: true }));
} catch (e) {
  if (fs.existsSync(OLD)) fs.cpSync(OLD, DST, { recursive: true, force: true });
  throw e;
}
fs.rmSync(OLD, { recursive: true, force: true });
fs.rmSync(OUT, { recursive: true, force: true });

// ---------------------------------------------------------------- report
const count = (s) => partsBy(s).length;
const dirKB = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? dirKB(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size / 1024), 0);
const defTris = lookIds(PRESETS[0].look).reduce((s, id) => s + PARTS.find((p) => p.id === id).tris, 0);
log('catalogue', JSON.stringify(Object.fromEntries(['body', 'face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'].map((s) => [s, count(s)]))),
  '| palettes skin', palettes.skin.length, 'hair', palettes.hair.length, 'iris', palettes.iris.length, '| skin', palettes.skin.join(' '));
log('meshes', MESHES.size, (([...meshInfo.values()].reduce((s, m) => s + m.kb, 0)) / 1024).toFixed(2) + ' MB', '| textures', TEX.size, (([...TEX.values()].reduce((s, t) => s + t.kb, 0)) / 1024).toFixed(2) + ' MB',
  '| masks', MASKS.size, (([...MASKS.values()].reduce((s, t) => s + t.kb, 0)) / 1024).toFixed(2) + ' MB',
  '| public/avatar', (dirKB(DST) / 1024).toFixed(2) + ' MB', '| skeleton cap', CAP, JSON.stringify(chainMax), '| default look', defTris, 'tris, height', index.rig.height, 'm');
log('bodies', Object.values(BODIES).map((B) => `${B.key}: ${B.mesh.V.length} verts ${B.mesh.F.length} tris`).join(', '), '| hidden', occlStats.join(' '));
log('hair fit', JSON.stringify(Object.fromEntries(hairFit)));
log('poses', 1 + ALL_POSES.length, `(bind, ${POSE_LIST.length} test poses, clip frames ${CLIP_POSES.join(' ')})`);
log('arm spread (degrees):', spreadLog.join(', ') || 'none changed');
log('body check (points through the garment, round by round; the rest are clean at once):', refineLog.filter((l) => !/ 0$/.test(l)).join(', ') || 'none');
log('layering', fitStats.length, 'pairs pull points in;', layerLog.filter((l) => /outside, 0 points/.test(l) === false).length, 'garment pairs overlap');
if (process.env.V) for (const l of layerLog) log('  ', l);
if (process.env.V) for (const l of fitLog) log(' ', l);
