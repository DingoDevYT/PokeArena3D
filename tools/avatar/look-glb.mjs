// One customiser look as a single skinned GLB with the clip set, for tools/arm-clip-check.mjs (the avatar variant of the
// 3D trainers' arm check): the rig from public/avatar/index.json, every part the look wears merged into one mesh on one
// skin (a part's own chain bones, hair and bag straps, ride on their nearest rig joint: they stand at rest), the base
// body without the triangles its clothes hide (index.occl), and public/avatar/clips.glb's animations.
//   node tools/avatar/look-glb.mjs <out-dir> [preset ids... | random:<seed>]   then node tools/arm-clip-check.mjs <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const ROOT = path.resolve(import.meta.dirname, '../..'), DIR = path.join(ROOT, 'public/avatar');
const ix = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')), J = ix.rig.joints, jIdx = new Map(J.map((j, i) => [j.n, i]));
const [out, ...want] = process.argv.slice(2);
if (!out) { console.error('usage: node tools/avatar/look-glb.mjs <out-dir> [preset ids | random:<seed>]'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const clipsDoc = await io.read(path.join(DIR, ix.clips ?? 'clips.glb'));

// column-major 4x4 from translation + quaternion, and rigid inverse
const trs = (t, q) => { const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; return [1 - (yy + zz), xy + wz, xz - wy, 0, xy - wz, 1 - (xx + zz), yz + wx, 0, xz + wy, yz - wx, 1 - (xx + yy), 0, t[0], t[1], t[2], 1]; };
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const rinv = (m) => { const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]); r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]); r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]); return r; };
const RW = []; J.forEach((j, i) => { RW[i] = j.p < 0 ? trs(j.t, j.r) : mul(RW[j.p], trs(j.t, j.r)); });

// a small seeded random look (as src/avatar/look.ts randomLook, without its rules beyond a bottom unless a dress)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const of = (slot) => ix.parts.filter((p) => p.slot === slot);
function lookOf(spec) {
  if (spec.startsWith('random:')) {
    const R = rng(+spec.slice(7)), pick = (a) => a[Math.floor(R() * a.length)];
    const top = pick(of('top'));
    return { body: R() < 0.5 ? 'm' : 'f', face: pick(of('face')).id, hair: pick(of('hair').filter((h) => h.fit === 'full')).id, hat: null, top: top.id, bottom: top.dress ? null : pick(of('bottom')).id, shoes: pick(of('shoes')).id, bag: R() < 0.5 ? pick(of('bag')).id : null };
  }
  const p = ix.presets.find((x) => x.id === spec); if (!p) throw new Error(`no preset ${spec}`);
  return p.look;
}

for (const spec of want.length ? want : ['chase', 'elaine', 'psychic', 'agatha', 'random:7']) {
  const L = lookOf(spec), ids = [`body.${L.body}`, L.face, L.hair, L.hat, L.top, L.bottom, L.shoes, L.bag].filter(Boolean);
  const parts = ids.map((id) => ix.parts.find((p) => p.id === id));
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(spec);
  const nodes = J.map((j) => doc.createNode(j.n).setTranslation(j.t).setRotation(j.r));
  J.forEach((j, i) => (j.p < 0 ? scene.addChild(nodes[i]) : nodes[j.p].addChild(nodes[i])));
  const skin = doc.createSkin().setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(RW.flatMap(rinv))).setBuffer(buf));
  for (const n of nodes) skin.addJoint(n);
  const mesh = doc.createMesh(spec);
  // the body triangles the worn clothes hide
  const hidden = new Set();
  for (const p of parts) { const s = ix.occl[p.mesh]?.[L.body]; if (!s) continue; const b = Buffer.from(s, 'base64'); for (let t = 0; t < b.length * 8; t++) if (b[t >> 3] & (1 << (t & 7))) hidden.add(t); }
  for (const p of parts) {
    const pd = await io.read(path.join(DIR, 'mesh', `${p.mesh}.glb`)), sk = pd.getRoot().listSkins()[0], pj = sk.listJoints();
    // part joint -> rig joint (its own chain bones: the nearest rig ancestor)
    const parentOf = new Map(); for (const n of pd.getRoot().listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
    const map = pj.map((n) => { let x = n; while (x && !jIdx.has(x.getName())) x = parentOf.get(x); return x ? jIdx.get(x.getName()) : 0; });
    let tri0 = 0;
    for (const [k, prim] of pd.getRoot().listMeshes()[0].listPrimitives().entries()) {
      if (p.mats[k]?.show === false) continue;
      const get = (a) => { const acc = prim.getAttribute(a), n = acc.getCount(), e = acc.getElementSize(), o = new Float32Array(n * e), t = []; for (let i = 0; i < n; i++) { acc.getElement(i, t); for (let c = 0; c < e; c++) o[i * e + c] = t[c]; } return o; };
      const pos = get('POSITION'), nor = get('NORMAL'), jn = get('JOINTS_0'), wt = get('WEIGHTS_0');
      const jo = new Uint16Array(jn.length); for (let i = 0; i < jn.length; i++) jo[i] = map[jn[i]] ?? 0;
      let idx = Array.from(prim.getIndices().getArray());
      if (p.slot === 'body') { const keep = []; for (let t = 0; t < idx.length / 3; t++) if (!hidden.has(tri0 + t)) keep.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]); tri0 += idx.length / 3; idx = keep; }
      const A = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
      mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', A('VEC3', pos)).setAttribute('NORMAL', A('VEC3', nor)).setAttribute('JOINTS_0', A('VEC4', jo)).setAttribute('WEIGHTS_0', A('VEC4', wt)).setIndices(A('SCALAR', new Uint32Array(idx))));
    }
  }
  scene.addChild(doc.createNode(`${spec}-mesh`).setMesh(mesh).setSkin(skin));
  // the clips, retargeted onto this document's rig nodes by name
  const byName = new Map(nodes.map((n) => [n.getName(), n]));
  for (const a of clipsDoc.getRoot().listAnimations()) {
    const na = doc.createAnimation(a.getName());
    for (const c of a.listChannels()) {
      const s = c.getSampler(), copy = (acc) => { const n = acc.getCount(), e = acc.getElementSize(), o = new Float32Array(n * e), t = []; for (let i = 0; i < n; i++) { acc.getElement(i, t); for (let k = 0; k < e; k++) o[i * e + k] = t[k]; } return doc.createAccessor().setType(acc.getType()).setArray(o).setBuffer(buf); };
      const ns = doc.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
      na.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(byName.get(c.getTargetNode().getName())).setTargetPath(c.getTargetPath()).setSampler(ns));
    }
  }
  const file = path.join(out, `${spec.replace(':', '-')}.glb`);
  await new NodeIO().writeBinary(doc).then((b) => fs.writeFileSync(file, b));
  console.log(file, ids.join(' '));
}
