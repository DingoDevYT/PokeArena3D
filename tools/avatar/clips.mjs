// The customiser's stopgap clips (docs/customiser/README.md 0.3): the Masters trainers' 8 clips (idle, idle_fold, throw,
// command, flinch, cheer, yes, sad) and the adventure's walk, run, sprint and talk, from Quaternius' animation libraries on
// the Let's Go rig.
//   blender ... --python tools/build-trainers.py -- --rig gf ... avatar=<tr0001_00_hero.glb>   (writes avatar-clips.json)
//   node tools/avatar/clips.mjs <build-dir>/avatar-clips.json [more.json]                       (writes public/avatar/clips.glb)
// build-trainers.py records each mapped bone's world rotation change from its rest, per frame, in Blender's Z-up world,
// so how Blender turned the bones' own axes on import doesn't matter. Here the changes go onto the rig's rest in
// public/avatar/index.json (Y up, facing +Z) and become local rotations, parents first. The arms' twist bones are driven
// from the bones they sit between: LForeArmEX (at the wrist) takes the hand's whole twist about the forearm, which keeps
// none of its own (--twist 0 in the build), so the forearm's skin twists evenly from elbow to wrist; LArmEX (at the
// shoulder) undoes half of the upper arm's twist. The root (Waist) travels as the source's hips did, scaled to the rig.
// Out: one animation per clip on a bare node tree named like the rig (src/avatar/index.ts loadAvatarClips plays them on
// AvatarBody's bones by name). Rotations are normalized int16; a bone that holds still through a clip gets one key;
// EXT_meshopt_compression packs the rest. index.json's `clips` names the file (tools/build-avatar.mjs keeps it).
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(import.meta.dirname, '../..'), DST = path.join(ROOT, 'public/avatar');
if (!process.argv[2]) { console.error('usage: node tools/avatar/clips.mjs <avatar-clips.json> [more.json ...] (a later file\'s clip replaces one of the same name)'); process.exit(1); }
const src = { clips: {} };
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (src.rootH && j.rootH && Math.abs(src.rootH - j.rootH) > 1e-4) console.warn(`${f}: root height ${j.rootH} differs from ${src.rootH}`);
  src.rootH ??= j.rootH;
  Object.assign(src.clips, j.clips);
}
const ixFile = path.join(DST, 'index.json'), ix = JSON.parse(fs.readFileSync(ixFile, 'utf8'));
const J = ix.rig.joints, byName = new Map(J.map((j, i) => [j.n, i]));

// quaternions [x, y, z, w]
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const inv = (a) => [-a[0], -a[1], -a[2], a[3]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
/** the twist of q about unit axis a (swing-twist), raised to the power k */
const twist = (q, a, k = 1) => {
  const d = q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
  let t = norm([a[0] * d, a[1] * d, a[2] * d, q[3]]);
  if (t[3] < 0) t = t.map((v) => -v);
  const ang = 2 * Math.acos(Math.min(1, t[3])) * k, s = Math.sin(ang / 2), ax = Math.hypot(t[0], t[1], t[2]) > 1e-9 ? unit([t[0], t[1], t[2]]) : a;
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** v turned by quaternion q */
const rot = (q, v) => { const r = mul(mul(q, [v[0], v[1], v[2], 0]), inv(q)); return [r[0], r[1], r[2]]; };
// Locomotion loops (the adventure's walker, src/avatar AvatarBody.setLocomotion): each carries in its glTF extras (three's
// AnimationClip.userData) the ground speed it was made for and when its left foot lands, both read off the clip itself:
//   speed: how fast the planted foot slides back under the body (rig metres a second, unscaled), the median over the
//          frames each foot is down (within 1.5 cm of its lowest), so played at that speed the feet don't skate;
//   lead:  the phase (0-1) of the left foot's furthest reach forward, so walk, run and sprint blend in step.
const LOCO = new Set(['walk', 'run', 'sprint']);
function gaitOf(feet, n, fps) {
  const m = n - 1, vs = [];   // the last frame repeats the first
  for (const s of 'LR') {
    const F = feet[s], low = Math.min(...F.slice(0, m).map((p) => Math.min(p.ankle[1], p.toe[1])));
    for (let f = 0; f < m; f++) {
      const a = F[f], b = F[(f + 1) % m];
      // the lower of the ankle and toe is the part on the ground (the heel lands, the toe pushes off)
      const k = a.ankle[1] <= a.toe[1] ? 'ankle' : 'toe';
      if (Math.min(a.ankle[1], a.toe[1]) > low + 0.015 || Math.min(b.ankle[1], b.toe[1]) > low + 0.015) continue;
      vs.push(-(b[k][2] - a[k][2]) * fps);
    }
  }
  vs.sort((x, y) => x - y);
  let lead = 0, best = -Infinity;
  for (let f = 0; f < m; f++) { const z = feet.L[f].ankle[2]; if (z > best) { best = z; lead = f / m; } }
  return { speed: +(vs[Math.floor(vs.length / 2)] ?? 0).toFixed(3), lead: +lead.toFixed(3), down: vs.length };
}
// Blender's world (Z up, the trainer facing -Y) -> the rig's (Y up, facing +Z): (x, y, z) -> (x, z, -y)
const qFromB = ([w, x, y, z]) => [x, z, -y, w];
const vFromB = ([x, y, z]) => [x, z, -y];

// the rig's rest: local and world rotations, parents first (the index lists them that way)
const restW = [];
J.forEach((j, i) => { restW[i] = j.p < 0 ? j.r : mul(restW[j.p], j.r); });
const waist = byName.get('Waist'), travel = J[waist].t[1] / (src.rootH || J[waist].t[1]);
const TWIST = [];
for (const s of 'LR') {
  // LForeArmEX: the hand's twist about the forearm (elbow to wrist: the hand's offset in the forearm's frame)
  TWIST.push({ ex: `${s}ForeArmEX`, from: `${s}Hand`, axis: unit(J[byName.get(`${s}Hand`)].t), k: 1 });
  // LArmEX: half the upper arm's own twist undone at the shoulder (shoulder to elbow: the forearm's offset)
  TWIST.push({ ex: `${s}ArmEX`, from: `${s}Arm`, axis: unit(J[byName.get(`${s}ForeArm`)].t), k: -0.5, own: true });
}

const doc = new Document(), buf = doc.createBuffer();
const scene = doc.createScene('avatar-clips');
const nodes = J.map((j) => doc.createNode(j.n).setTranslation(j.t).setRotation(j.r));
J.forEach((j, i) => (j.p < 0 ? scene.addChild(nodes[i]) : nodes[j.p].addChild(nodes[i])));
const report = [];
let keys = 0;
for (const [name, c] of Object.entries(src.clips)) {
  const keyed = new Set(Object.keys(c.bones).filter((n) => byName.has(n)));
  const missing = Object.keys(c.bones).filter((n) => !byName.has(n));
  if (missing.length) console.warn(`${name}: not in the rig: ${missing.join(' ')}`);
  const n = c.root.length, out = new Map();   // joint index -> per-frame local rotations
  for (const n_ of [...keyed, ...TWIST.map((t) => t.ex)]) out.set(byName.get(n_), []);
  const pos = [], feet = { L: [], R: [] };
  // a loop's root comes back where it started: any drift across it (an in-place walk that creeps) is taken out
  const drift = c.loop && n > 1 ? vFromB(c.root[n - 1].map((v, k) => v - c.root[0][k])) : [0, 0, 0];
  drift[1] = 0;
  for (let f = 0; f < n; f++) {
    const W = [], L = [];
    J.forEach((j, i) => {
      const pw = j.p < 0 ? [0, 0, 0, 1] : W[j.p];
      if (keyed.has(j.n)) { W[i] = norm(mul(qFromB(c.bones[j.n][f]), restW[i])); L[i] = norm(mul(inv(pw), W[i])); }
      else { L[i] = j.r; W[i] = mul(pw, L[i]); }
    });
    for (const t of TWIST) {
      const e = byName.get(t.ex), b = byName.get(t.from);
      // the bone's turn from its rest: in its parent's frame (the hand, under the forearm) or its own (the upper arm)
      const d = t.own ? mul(inv(J[b].r), L[b]) : mul(L[b], inv(J[b].r));
      L[e] = norm(mul(twist(d, t.axis, t.k), J[e].r));
    }
    for (const [i, a] of out) {
      let q = L[i];
      const prev = a[a.length - 1];
      if (prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0) q = q.map((v) => -v);   // one hemisphere
      a.push(q);
    }
    const r = vFromB(c.root[f]).map((v, k) => v - (drift[k] * f) / Math.max(1, n - 1));
    pos.push(J[waist].t.map((v, k) => v + r[k] * travel));
    if (LOCO.has(name)) {
      // forward kinematics (rig metres, Y up, facing +Z): where the ankles and toes are this frame
      const WR = [], WP = [];
      J.forEach((j, i) => {
        const t = i === waist ? pos[f] : j.t;
        if (j.p < 0) { WR[i] = L[i]; WP[i] = t; return; }
        WR[i] = mul(WR[j.p], L[i]);
        WP[i] = add(WP[j.p], rot(WR[j.p], t));
      });
      for (const s of 'LR') feet[s].push({ ankle: WP[byName.get(`${s}Foot`)], toe: WP[byName.get(`${s}Toe`)] });
    }
  }
  const anim = doc.createAnimation(name);
  const fps = c.fps || 30, times = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(Array.from({ length: n }, (_, f) => f / fps))).setBuffer(buf);
  const t0 = doc.createAccessor().setType('SCALAR').setArray(new Float32Array([0])).setBuffer(buf);
  let still = 0;
  for (const [i, a] of out) {
    // a bone that holds still (under 0.3 deg from its first frame all clip long) gets one key
    const same = a.every((q) => Math.abs(q[0] * a[0][0] + q[1] * a[0][1] + q[2] * a[0][2] + q[3] * a[0][3]) > Math.cos((0.3 * Math.PI) / 360));
    const vals = same ? [a[0]] : a;
    if (same) still++;
    const arr = new Int16Array(vals.length * 4);
    vals.forEach((q, f) => q.forEach((v, k) => { arr[f * 4 + k] = Math.round(Math.max(-1, Math.min(1, v)) * 32767); }));
    const s = doc.createAnimationSampler().setInput(same ? t0 : times).setOutput(doc.createAccessor().setType('VEC4').setArray(arr).setNormalized(true).setBuffer(buf)).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes[i]).setTargetPath('rotation').setSampler(s));
    keys += vals.length;
  }
  const ps = doc.createAnimationSampler().setInput(times).setOutput(doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos.flat())).setBuffer(buf)).setInterpolation('LINEAR');
  anim.addSampler(ps).addChannel(doc.createAnimationChannel().setTargetNode(nodes[waist]).setTargetPath('translation').setSampler(ps));
  const extras = c.loop ? { loop: true } : {};
  let gait = '';
  if (LOCO.has(name)) {
    const g = gaitOf(feet, n, fps);
    Object.assign(extras, { speed: g.speed, lead: g.lead });
    gait = `, ${g.speed} m/s, left foot forward at ${g.lead} (${g.down} planted samples)`;
  }
  if (Object.keys(extras).length) anim.setExtras(extras);
  report.push(`${name} ${(n / fps).toFixed(2)} s (${n} frames, ${out.size} bones, ${still} still${gait})`);
}
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const bin = await io.writeBinary(doc);
fs.writeFileSync(path.join(DST, 'clips.glb'), bin);
ix.clips = 'clips.glb';
fs.writeFileSync(ixFile, JSON.stringify(ix));
console.log(report.join('\n'));
console.log(`clips.glb ${(bin.length / 1024).toFixed(1)} KB, ${keys} rotation keys, travel x${travel.toFixed(3)}`);
