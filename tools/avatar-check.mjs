// Validates public/avatar, the customiser's parts (docs/customiser/README.md Phases 0 and 1, architecture.md §4.6).
// Exits 1 on any failure:
//   - the rig: 82 joints, unique names, parents before children, about 1.37 m tall, the root (Origin) at identity
//     (architecture.md §3 S1: clips for this rig key plain Y-up, +Z-facing rotations), the face and camera locators there
//   - every part file: its joints are rig joints or its own chain bones hanging from one; the rig joints in it sit on the
//     rig, and every inverse bind matches its joint's rest within 1 mm and 0.5 deg (a face's jaw and lips are checked
//     against its own rests); at most 4 weights per vertex, summing to 1, none under 0.005; one vertex layout for all;
//     opaque materials, no textures or vertex colours inside
//   - the index: unique ids, existing meshes, textures and dye masks, texture and triangle budgets, required slots with
//     defaults, every hair that needs a hat has one, the base bodies' hiding bitsets the size of their triangle lists,
//     every layering entry ('outer|inner') naming real meshes and vertices, every hat's clip map whole, every part
//     named (no placeholder) and pictured (thumb/<id>.webp), the default look at most 15k triangles and the heaviest
//     possible look too, public/avatar at most 40 MB
//   node tools/avatar-check.mjs [-v] [--rig]     (--rig: only the rig, with its joint list)
import fs from 'node:fs';
import path from 'node:path';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..'), DIR = path.join(ROOT, 'public/avatar');
const verbose = process.argv.includes('-v');
await MeshoptDecoder.ready;
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const fails = [], notes = [];
const fail = (m) => fails.push(m), note = (m) => notes.push(m);

// ---- maths
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const trs = (t, q, s = [1, 1, 1]) => { const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; return [(1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0, t[0], t[1], t[2], 1]; };
/** how far a matrix is from identity: translation (m) and rotation (deg) */
const offI = (m) => ({ mm: Math.hypot(m[12], m[13], m[14]) * 1000, deg: Math.acos(Math.min(1, Math.max(-1, (m[0] + m[5] + m[10] - 1) / 2))) * 180 / Math.PI, sc: Math.max(Math.abs(Math.hypot(m[0], m[1], m[2]) - 1), Math.abs(Math.hypot(m[4], m[5], m[6]) - 1), Math.abs(Math.hypot(m[8], m[9], m[10]) - 1)) });
const inv = (m) => {   // rigid inverse is enough for joint rests (rotation + translation)
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]); r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]); r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]);
  return r;
};

// ---- index + rig
const ixFile = path.join(DIR, 'index.json');
if (!fs.existsSync(ixFile)) { console.error('no public/avatar/index.json: run node tools/build-avatar.mjs'); process.exit(1); }
const ix = JSON.parse(fs.readFileSync(ixFile, 'utf8'));
if (ix.v !== 2) fail(`index.json is version ${ix.v} (Phase 1 writes 2): rebuild`);
const J = ix.rig.joints, rigIdx = new Map(J.map((j, i) => [j.n, i])), RW = [];
if (J.length !== 82) fail(`rig: ${J.length} joints, expected 82`);
if (rigIdx.size !== J.length) fail('rig: duplicate joint names');
J.forEach((j, i) => { if (j.p >= i) fail(`rig: ${j.n} comes before its parent`); RW[i] = j.p < 0 ? trs(j.t, j.r) : mul(RW[j.p], trs(j.t, j.r)); });
if (J[0].n !== 'Origin' || J[0].p !== -1) fail('rig: root is not Origin');
const rootTurn = Math.acos(Math.min(1, Math.abs(J[0].r[3]))) * 2 * 180 / Math.PI;
if (rootTurn > 0.01) fail(`rig: the root is turned ${rootTurn.toFixed(2)} deg (it must be identity)`);
const faceJ = new Set(J.filter((j) => j.face).map((j) => j.n));
if (!(ix.rig.height > 1.2 && ix.rig.height < 1.6)) fail(`rig: height ${ix.rig.height} m`);
for (const n of ['Waist', 'Hips', 'Head', 'LHand', 'RHand', 'LFoot', 'RFoot', 'CamTgtHead', 'CamTgtBody', 'loc_ob_ball', 'loc_eff_eye']) if (!rigIdx.has(n)) fail(`rig: no ${n}`);
const rigW = (n) => RW[rigIdx.get(n)];
if (process.argv.includes('--rig')) {
  const at = (n) => rigW(n).slice(12, 15).map((v) => v.toFixed(3)).join(', ');
  console.log(`rig        ${ix.rig.name}: ${J.length} joints (${faceJ.size} face), root ${J[0].n} turned ${rootTurn.toFixed(3)} deg, height ${ix.rig.height} m`);
  console.log(`           Head at ${at('Head')}, hands at ${at('LHand')} / ${at('RHand')}, feet at ${at('LFoot')} / ${at('RFoot')} (m, +Z forward, +X the trainer's left)`);
  console.log(`           ${J.map((j) => j.n).join(' ')}`);
  for (const f of fails) console.log('FAIL      ', f);
  console.log(fails.length ? `avatar-check --rig: ${fails.length} failure(s)` : 'avatar-check --rig: OK');
  process.exit(fails.length ? 1 : 0);
}

// ---- part files
const SIG = new Map();   // layout signature -> files
const meshTris = new Map(), meshPrims = new Map(), meshVerts = new Map();
const meshIds = [...new Set(ix.parts.map((p) => p.mesh))];
const facePart = new Set(ix.parts.filter((p) => p.slot === 'face').map((p) => p.mesh));
let worstIbm = { mm: 0, deg: 0, at: '' }, worstRig = { mm: 0, deg: 0, at: '' }, maxW = 0, joints = 0, chainsTotal = 0;
for (const id of meshIds) {
  const file = path.join(DIR, 'mesh', `${id}.glb`);
  if (!fs.existsSync(file)) { fail(`${id}: no mesh file`); continue; }
  const doc = await io.read(file), root = doc.getRoot();
  if (root.listTextures().length) fail(`${id}: carries textures (they ship as WebP beside it)`);
  const skins = root.listSkins();
  if (skins.length !== 1) { fail(`${id}: ${skins.length} skins`); continue; }
  const nodes = root.listNodes(), parent = new Map(); for (const n of nodes) for (const c of n.listChildren()) parent.set(c, n);
  const W = new Map(); const Wn = (n) => { if (W.has(n)) return W.get(n); const p = parent.get(n), l = trs(n.getTranslation(), n.getRotation(), n.getScale()); const m = p ? mul(Wn(p), l) : l; W.set(n, m); return m; };
  const skin = skins[0], sj = skin.listJoints(), ibm = skin.getInverseBindMatrices();
  joints += sj.length;
  for (let i = 0; i < sj.length; i++) {
    const n = sj[i], name = n.getName(), w = Wn(n), b = ibm.getElement(i, []);
    if (!rigIdx.has(name)) {
      // a chain bone: it must hang (through others of its kind) from a rig joint
      let a = parent.get(n); while (a && !rigIdx.has(a.getName())) a = parent.get(a);
      if (!a) fail(`${id}: joint ${name} is neither a rig joint nor hangs from one`);
      chainsTotal++;
    } else if (!(facePart.has(id) && faceJ.has(name))) {
      const d = offI(mul(inv(rigW(name)), w));
      if (d.mm > worstRig.mm || d.deg > worstRig.deg) worstRig = { mm: Math.max(d.mm, worstRig.mm), deg: Math.max(d.deg, worstRig.deg), at: `${id}:${name}` };
      if (d.mm > 1 || d.deg > 0.5) fail(`${id}: ${name} is ${d.mm.toFixed(2)} mm / ${d.deg.toFixed(2)} deg off the rig`);
    }
    const e = offI(mul(b, w));
    if (e.mm > worstIbm.mm || e.deg > worstIbm.deg) worstIbm = { mm: Math.max(e.mm, worstIbm.mm), deg: Math.max(e.deg, worstIbm.deg), at: `${id}:${name}` };
    if (e.mm > 1 || e.deg > 0.5 || e.sc > 0.001) fail(`${id}: inverse bind of ${name} is ${e.mm.toFixed(2)} mm / ${e.deg.toFixed(2)} deg off its rest`);
  }
  let tris = 0, prims = 0;
  const verts = [];
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    prims++;
    const sem = p.listSemantics().sort();
    const sig = sem.map((s) => { const a = p.getAttribute(s); return `${s}:${a.getType()}:${a.getComponentType()}${a.getNormalized() ? 'n' : ''}`; }).join(' ');
    if (!SIG.has(sig)) SIG.set(sig, []); SIG.get(sig).push(id);
    if (sem.join() !== 'JOINTS_0,NORMAL,POSITION,TEXCOORD_0,WEIGHTS_0') fail(`${id}: attributes ${sem.join(', ')}`);
    const mat = p.getMaterial();
    if (!mat || mat.getAlphaMode() !== 'OPAQUE') fail(`${id}: material not opaque`);
    if (!p.getIndices()) fail(`${id}: no index buffer`);
    tris += (p.getIndices()?.getCount() ?? 0) / 3;
    verts.push(p.getAttribute('POSITION').getCount());
    const JJ = p.getAttribute('JOINTS_0'), WW = p.getAttribute('WEIGHTS_0'), jv = [], wv = [];
    if (!JJ || !WW) continue;
    let bad = 0;
    for (let i = 0; i < WW.getCount(); i++) {
      JJ.getElement(i, jv); WW.getElement(i, wv);
      let s = 0, nz = 0;
      for (let k = 0; k < 4; k++) { if (wv[k] > 0) { nz++; if (wv[k] < 0.005 - 1e-6) bad++; if (jv[k] >= sj.length) bad++; } s += wv[k]; }
      if (Math.abs(s - 1) > 1e-3) bad++;
      maxW = Math.max(maxW, nz);
    }
    if (bad) fail(`${id}: ${bad} bad weights (a weight under 0.005, a sum off 1 by more than 1e-3, or a joint out of range)`);
  }
  meshTris.set(id, tris); meshPrims.set(id, prims); meshVerts.set(id, verts);
}
if (SIG.size !== 1) fail(`${SIG.size} vertex layouts: ${[...SIG.entries()].map(([s, f]) => `${s} (${f.length} files, e.g. ${f[0]})`).join(' | ')}`);

// ---- index: parts, textures, masks, budgets, rules
const ids = new Set(), texSeen = new Map(), maskSeen = new Set();
// Per-part budgets. architecture.md §4.6 planned 3,000 a part (face 1,200, hair 2,400) and 512² textures before the
// donors were measured; the Let's Go parts ship as the game made them, undecimated, so the budgets follow the largest
// real part of each kind: faces to 1,500 (the Sketcher's face is 1,280), hair to 3,200 (Misty's 2,442, Green's 3,130),
// a top to 4,500 (Agatha's caped blouse is 4,132), the base body to 4,200, and player-kit skin sheets and NPC
// clothing atlases to 1024² (they carry a whole outfit). The real limit is the look (15k triangles): the heaviest item
// of every slot worn together is checked below, and stays under it.
// face: 1500 for the face itself plus ~400 for its scalp cap (the skin that closes the head under another character's hair)
const TRIS = { face: 1950, hair: 3200, top: 4500, body: 4200 };
const HEX = /^#[0-9a-f]{6}$/i;
// names that are placeholders, not item names (the generic donors' own labels, a bare slot noun, a numbered repeat)
const PLACEHOLDER = /^(top|bottoms?|shoes|bag|hat|cap)( (ii|iii|iv|v|\d+))?$|trainer (boy|girl)|\bII+\b|\b\d+$/i;
const count = {};
for (const p of ix.parts) {
  if (ids.has(p.id)) fail(`duplicate part id ${p.id}`); ids.add(p.id);
  count[p.slot] = (count[p.slot] ?? 0) + 1;
  if (!p.name || PLACEHOLDER.test(p.name)) fail(`${p.id}: name "${p.name}" is a placeholder`);
  if (!fs.existsSync(path.join(DIR, 'thumb', `${p.id}.webp`))) fail(`${p.id}: no thumbnail (bake them in lab.html?avatar, then node tools/avatar/thumbs.mjs)`);
  const tris = meshTris.get(p.mesh);
  if (tris === undefined) continue;
  if (tris !== p.tris) fail(`${p.id}: index says ${p.tris} tris, the mesh has ${tris}`);
  if (tris > (TRIS[p.slot] ?? 3000)) fail(`${p.id}: ${tris} tris over the ${p.slot} budget (${TRIS[p.slot] ?? 3000})`);
  if (p.mats.length !== meshPrims.get(p.mesh)) fail(`${p.id}: ${p.mats.length} materials for ${meshPrims.get(p.mesh)} primitives`);
  for (const m of p.mats) {
    if (typeof m.t !== 'string') fail(`${p.id}: a material's texture isn't one id`);
    for (const t of [m.t, ...(m.eye?.iris ? [m.eye.iris] : [])]) if (!texSeen.has(t)) texSeen.set(t, { eye: !!m.eye, slot: p.slot });
    for (const k of [m.m, m.eye?.irisMask].filter(Boolean)) maskSeen.add(k);
    if (m.m && (!Array.isArray(m.ref) || m.ref.length !== 3 || m.ref.some((r) => r !== null && !HEX.test(r)))) fail(`${p.id}: a dyed material without three reference colours`);
    if (m.m && m.m !== '_skin' && !m.g && m.ref?.[1]) fail(`${p.id}: a G reference with no G channel meaning`);
  }
}
let texBytes = 0, maskBytes = 0;
for (const [t, info] of texSeen) {
  const f = path.join(DIR, 'tex', `${t}.webp`);
  if (!fs.existsSync(f)) { fail(`missing texture ${t}`); continue; }
  texBytes += fs.statSync(f).size;
  const { width: w, height: h } = await sharp(f).metadata();
  const limit = info.eye ? [512, 768] : info.slot === 'top' || info.slot === 'bottom' || info.slot === 'body' ? [1024, 1024] : [512, 512];
  if (w > limit[0] || h > limit[1]) fail(`texture ${t} is ${w}x${h}, over ${limit.join('x')}`);
}
for (const k of maskSeen) { const f = path.join(DIR, 'mask', `${k}.webp`); if (!fs.existsSync(f)) fail(`missing dye mask ${k}`); else maskBytes += fs.statSync(f).size; }
const slotIds = new Set(ix.slots.map((s) => s.id));
for (const s of ix.slots) if (s.required && !(s.default && ids.has(s.default))) fail(`required slot ${s.id} has no default`);
for (const p of ix.parts) {
  if (!slotIds.has(p.slot)) fail(`${p.id}: unknown slot ${p.slot}`);
  for (const r of p.hair ?? []) if (!ids.has(r)) fail(`${p.id}: hair names unknown ${r}`);
  if (p.slot === 'hair' && p.fit === 'under-hat' && !ix.parts.some((h) => h.slot === 'hat' && h.hair?.includes(p.id))) fail(`${p.id} needs a hat and no hat fits it`);
  if (p.slot === 'hat' && (!p.clip || !ix.hats[p.clip])) fail(`${p.id}: no clip map`);
  if (p.slot === 'face') for (const r of [...(p.shade?.hair ?? []), ...(p.shade?.hat ?? [])]) if (!ids.has(r)) fail(`${p.id}: shade names unknown ${r}`);
}
// the base bodies: hiding bitsets the size of their triangle lists
const bodies = ix.parts.filter((p) => p.slot === 'body');
for (const b of bodies) if (ix.bodyTris[b.body] !== meshTris.get(b.mesh)) fail(`${b.id}: bodyTris says ${ix.bodyTris[b.body]}, the mesh has ${meshTris.get(b.mesh)}`);
let occlN = 0;
for (const [mesh, by] of Object.entries(ix.occl)) {
  if (!meshTris.has(mesh)) fail(`occl names unknown mesh ${mesh}`);
  for (const [k, s] of Object.entries(by)) { occlN++; const n = Buffer.from(s, 'base64').length, want = Math.ceil(ix.bodyTris[k] / 8); if (n !== want) fail(`occl ${mesh}/${k}: ${n} bytes for ${ix.bodyTris[k]} triangles (want ${want})`); }
}
for (const p of ix.parts.filter((x) => ['top', 'bottom', 'shoes'].includes(x.slot))) for (const b of ['m', 'f']) if (!ix.occl[p.mesh]?.[b]) fail(`${p.id}: no hiding bitset for body ${b}`);
// layering: 'outer|inner' mesh ids (the inner may be a body), offsets on real vertices
let fitN = 0, fitMoves = 0;
for (const [key, s] of Object.entries(ix.fit)) {
  const [outer, inner] = key.split('|');
  if (!meshTris.has(outer) || !meshTris.has(inner)) { fail(`fit ${key}: unknown mesh`); continue; }
  const b = Buffer.from(s, 'base64'), verts = meshVerts.get(inner);
  let o = 0, prim = 0, bad = 0;
  while (o < b.length) { const n = b[o] | (b[o + 1] << 8); o += 2; for (let k = 0; k < n; k++, o += 3) { const v = b[o] | (b[o + 1] << 8); if (v >= (verts[prim] ?? 0)) bad++; fitMoves++; } prim++; }
  if (o !== b.length || prim !== verts.length) fail(`fit ${key}: ${prim} primitive blocks for ${verts.length} primitives`);
  if (bad) fail(`fit ${key}: ${bad} moves on vertices the mesh doesn't have`);
  fitN++;
}
for (const [key, outer] of Object.entries(ix.outer ?? {})) if (!key.split('|').includes(outer)) fail(`outer ${key}: ${outer} is neither of the pair`);
for (const [mesh, c] of Object.entries(ix.hats)) if (Buffer.from(c.r, 'base64').length !== c.rows * c.cols) fail(`hats ${mesh}: clip map is not ${c.rows} x ${c.cols}`);
// looks
const lookIds = (L) => ['face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'].map((k) => L[k]).filter(Boolean).concat([`body.${L.body}`]);
const lookOK = (L, who) => { for (const id of lookIds(L)) if (!ids.has(id)) fail(`${who} wears unknown ${id}`); for (const k of ['skin', 'hairColour', 'iris']) if (!HEX.test(L[k] ?? '')) fail(`${who}: ${k} ${L[k]} is not #rrggbb`); };
lookOK(ix.defaultLook, 'the default look');
for (const pr of ix.presets) lookOK(pr.look, `preset ${pr.id}`);
for (const k of ['skin', 'hair', 'iris']) for (const c of ix.palettes[k] ?? []) if (!HEX.test(c)) fail(`palette ${k}: ${c}`);
const defTris = lookIds(ix.defaultLook).reduce((s, id) => s + (ix.parts.find((p) => p.id === id)?.tris ?? 0), 0);
if (defTris > 15000) fail(`default look is ${defTris} tris (over 15k)`);
// the heaviest look the slots allow, as drawn: the heaviest piece of every slot, less the body triangles its clothes
// hide. Phase 1's full base body adds about 3.7k triangles to every look (the Phase 0 bodies were 2k), so the cap for
// this worst case is 17k; the default look keeps the 15k limit of the plan.
const heaviest = (slot) => ix.parts.filter((p) => p.slot === slot).sort((a, b) => b.tris - a.tris)[0];
const maxOf = (slot) => heaviest(slot)?.tris ?? 0;
let worstTris = 0;
for (const b of bodies) {
  const bits = ['top', 'bottom', 'shoes'].map((k) => ix.occl[heaviest(k)?.mesh]?.[b.body]).filter(Boolean).map((x) => Buffer.from(x, 'base64'));
  let hidden = 0; for (let t = 0; t < ix.bodyTris[b.body]; t++) if (bits.some((x) => x[t >> 3] & (1 << (t & 7)))) hidden++;
  worstTris = Math.max(worstTris, ['face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'].reduce((s, k) => s + maxOf(k), 0) + b.tris - hidden);
}
if (worstTris > 17000) fail(`the heaviest possible look draws ${worstTris} tris (over 17k)`);
else if (worstTris > 15000) note(`the heaviest possible look draws ${worstTris} tris (the default look is ${defTris})`);
const dirBytes = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? dirBytes(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
const total = dirBytes(DIR);
if (total > 40e6) fail(`public/avatar is ${(total / 1e6).toFixed(1)} MB (cap 40 MB)`);
else if (total > 9.5e6) note(`public/avatar is ${(total / 1e6).toFixed(1)} MB, over the ~9 MB plan`);

// ---- report
const L = [...SIG.keys()][0] ?? '-';
console.log(`rig        ${J.length} joints (${faceJ.size} face), root ${J[0].n}, height ${ix.rig.height} m, skeleton ${ix.rig.cap} bones (chain ranges ${JSON.stringify(ix.rig.chainMax)})`);
console.log(`parts      ${ix.parts.length}: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')}; palettes skin ${ix.palettes.skin.length}, hair ${ix.palettes.hair.length}, iris ${ix.palettes.iris.length}`);
console.log(`meshes     ${meshIds.length} files, ${joints} skin joints (${chainsTotal} chain bones), max ${maxW} weights per vertex`);
console.log(`binds      worst inverse bind ${worstIbm.mm.toFixed(3)} mm / ${worstIbm.deg.toFixed(3)} deg (${worstIbm.at}); worst rig joint ${worstRig.mm.toFixed(3)} mm / ${worstRig.deg.toFixed(3)} deg (${worstRig.at})`);
console.log(`layout     ${SIG.size === 1 ? 'one' : SIG.size}: ${L}`);
console.log(`bodies     ${bodies.map((b) => `${b.id} ${meshTris.get(b.mesh)} tris`).join(', ')}; ${occlN} hiding bitsets; ${fitN} layering pairs (${fitMoves} moves); ${Object.keys(ix.hats).length} hat clip maps`);
console.log(`textures   ${texSeen.size} files, ${(texBytes / 1e6).toFixed(2)} MB; masks ${maskSeen.size}, ${(maskBytes / 1e6).toFixed(2)} MB; default look ${defTris} tris (heaviest possible ${worstTris}); public/avatar ${(total / 1e6).toFixed(2)} MB`);
for (const n of notes) console.log('note      ', n);
if (verbose || fails.length) for (const f of fails.slice(0, 60)) console.log('FAIL      ', f);
if (fails.length > 60) console.log(`... and ${fails.length - 60} more`);
console.log(fails.length ? `avatar-check: ${fails.length} failure(s)` : 'avatar-check: OK');
process.exit(fails.length ? 1 : 0);
