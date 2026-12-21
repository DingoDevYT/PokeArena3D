import { AnimationClip, AnimationMixer, Box3, Euler, LoopOnce, Matrix4, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack, type Object3D } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/* A Mega's HOME rip ships four clips (Idle, Roar, Attack_Physical, Attack_Special): no walk, run, hurt or faint, so it
   glided about on its idle. Its base form usually has them (Mewtwo, Gengar, Gyarados... from Scarlet / Violet; Venusaur,
   Blastoise from their HOME custom set). This lends those clips to the Mega.

   The rigs differ: SV names bones left_arm_01 / left_crotch / spine_02, HOME LArm1 / LThigh / Spine, and limbs have
   different joint counts. So bones pair up by side and body part (arm, leg, spine, tail, wing, neck, head, jaw, hips),
   an exact name match first, else the base joint nearest it at rest once both bodies are scaled to the same height.
   Fingers, toes, eyelids, ears and feelers are left to the Mega's own pose.

   Each frame of a base clip is replayed on a copy of the base skeleton; every paired Mega bone takes its partner's
   world-space turn away from rest (delta = now * rest^-1, applied over the Mega bone's own rest), which survives the two
   rigs' different local axes. The top paired bones also take the partner's travel (a walk's bob), scaled by height. */

type Info = { side: string; fam: string; key: string };
function info(name: string): Info {
  const n = name.replace(/^pm\d+_\d+_\d+_?/i, '');
  const words = n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().split(/\s+/).filter(Boolean);
  let side = '';
  if (words[0] === 'l' || words[0] === 'left') { side = 'l'; words.shift(); } else if (words[0] === 'r' || words[0] === 'right') { side = 'r'; words.shift(); }
  const w = words.join('').replace(/\d+/g, '');
  // (ear, but not forEARm or rEARleg: forearms were never paired)
  const fam = /finger|thumb|toe|eyelid|eye|(?<!for|r)ear|feeler|teeth|tongue|light|lod|mesh|middle|ring|index|sub|origin|effect|^pm/.test(w) ? ''
    : /wing/.test(w) ? 'wing' : /tail/.test(w) ? 'tail' : /shoulder|clavicle|arm|elbow|hand/.test(w) ? 'arm'
    : /crotch|thigh|leg|knee|ankle|foot/.test(w) ? 'leg' : w === 'neck' ? 'neck' : w === 'head' ? 'head' : w === 'jaw' ? 'jaw'
    : /hips|pelvis/.test(w) ? 'hips' : /spine|waist|chest|torso/.test(w) ? 'spine' : '';
  return { side, fam, key: side + w + (n.match(/\d+$/)?.[0] ?? '').replace(/^0+/, '') };
}

const bonesOf = (root: Object3D) => { const out: Object3D[] = []; root.traverse((o) => { if ((o as { isBone?: boolean }).isBone) out.push(o); }); return out; };
const tq = new Quaternion(), tp = new Vector3(), ts = new Vector3(), eul = new Euler();
const worldQ = (o: Object3D, out: Quaternion) => { o.matrixWorld.decompose(tp, out, ts); return out; };

/** Base clips (named for the game: Walk_Loop, Run_Loop, Hurt...) re-made for the Mega's skeleton. [] when the rigs don't pair. */
export function borrowClips(baseScene: Object3D, clips: AnimationClip[], megaScene: Object3D, fix: { drop?: string[]; map?: Record<string, string>; rot?: Record<string, [number, number, number]> } = {}, idle: { base?: AnimationClip; mega?: AnimationClip } = {}): AnimationClip[] {
  if (!clips.length) return [];
  const B = cloneSkinned(baseScene), M = cloneSkinned(megaScene);
  B.updateMatrixWorld(true); M.updateMatrixWorld(true);
  // both bodies to unit height, feet at 0, centred: rest positions comparable joint for joint
  const norm = (root: Object3D) => { const b = new Box3().setFromObject(root, true), c = b.getCenter(new Vector3()), h = Math.max(1e-4, b.max.y - b.min.y); return { c: new Vector3(c.x, b.min.y, c.z), h }; };
  const nb = norm(B), nm = norm(M);
  const at = (o: Object3D, n: { c: Vector3; h: number }) => new Vector3().setFromMatrixPosition(o.matrixWorld).sub(n.c).divideScalar(n.h);
  const bb = bonesOf(B).map((o) => ({ o, i: info(o.name), p: at(o, nb) })).filter((x) => x.i.fam);
  const pairs: { m: Object3D; b: Object3D; restB: Quaternion; restM: Quaternion; posB: Vector3; posM: Vector3; top: boolean }[] = [];
  const byName = new Map(bonesOf(B).map((o) => [o.name, o]));
  for (const o of bonesOf(M)) {
    if (fix.drop?.includes(o.name)) continue;
    const forced = fix.map?.[o.name] ? byName.get(fix.map[o.name]) : undefined;
    if (forced) { pairs.push({ m: o, b: forced, restB: worldQ(forced, new Quaternion()).invert(), restM: worldQ(o, new Quaternion()), posB: new Vector3().setFromMatrixPosition(forced.matrixWorld), posM: new Vector3().setFromMatrixPosition(o.matrixWorld), top: false }); continue; }
    const i = info(o.name);
    if (!i.fam) continue;
    const same = bb.filter((x) => x.i.fam === i.fam && x.i.side === i.side);
    if (!same.length) continue;
    const p = at(o, nm);
    const hit = same.find((x) => x.o.name.toLowerCase() === o.name.toLowerCase() || x.i.key === i.key) ?? same.reduce((a, x) => (x.p.distanceTo(p) < a.p.distanceTo(p) ? x : a));
    pairs.push({ m: o, b: hit.o, restB: worldQ(hit.o, new Quaternion()).invert(), restM: worldQ(o, new Quaternion()), posB: new Vector3().setFromMatrixPosition(hit.o.matrixWorld), posM: new Vector3().setFromMatrixPosition(o.matrixWorld), top: false });
  }
  // too few joints in common (a different body plan): leave the Mega as it is
  if (pairs.length < 6 || !pairs.some((p) => p.b.name && /spine|waist|hips/i.test(p.b.name))) return [];
  const mine = new Set(pairs.map((p) => p.m));
  for (const p of pairs) { let a = p.m.parent; while (a && !mine.has(a)) a = a.parent; p.top = !a; }
  // Each body in its own idle (frame 0): the top bones' travel is measured from there (from the bind pose, a Mega whose
  // idle lifts its root - Metagross, Kyogre, Diancie - sank, others floated), and everything a borrowed clip doesn't
  // animate (HOME's Waist node, unpaired ears and fingers) holds that idle pose instead of falling back to bind.
  // Rotations stay measured rest to rest: src/data/mega-anim/*.json rot fixes assume it.
  const atIdle = (scene: Object3D, clip: AnimationClip) => { const S = cloneSkinned(scene), mx = new AnimationMixer(S); mx.clipAction(clip).play(); mx.setTime(0); S.updateMatrixWorld(true); return S; };
  const hold: { o: Object3D; props: Set<string> }[] = [];
  if (idle.base) { const S = atIdle(baseScene, idle.base); for (const p of pairs) if (p.top) { const o = S.getObjectByName(p.b.name); if (o) p.posB.setFromMatrixPosition(o.matrixWorld); } }
  if (idle.mega) {
    const S = atIdle(megaScene, idle.mega), props = new Map<string, Set<string>>();
    for (const t of idle.mega.tracks) { const i = t.name.lastIndexOf('.'), n = t.name.slice(0, i); (props.get(n) ?? props.set(n, new Set()).get(n)!).add(t.name.slice(i + 1)); }
    M.traverse((o) => { const pr = props.get(o.name), s = pr && S.getObjectByName(o.name); if (!s) return; o.position.copy(s.position); o.quaternion.copy(s.quaternion); o.scale.copy(s.scale); if (!mine.has(o)) hold.push({ o, props: pr! }); });
    M.updateMatrixWorld(true);
    for (const p of pairs) if (p.top) p.posM.setFromMatrixPosition(p.m.matrixWorld);
  }
  const scale = nm.h / nb.h, mixer = new AnimationMixer(B), out: AnimationClip[] = [];
  const restLocal = new Map(pairs.map((p) => [p.m, { q: p.m.quaternion.clone(), v: p.m.position.clone() }]));
  const d = new Quaternion(), inv = new Matrix4(), w = new Vector3();
  for (const clip of clips) {
    const fps = 30, n = Math.max(2, Math.round(clip.duration * fps) + 1), times = new Float32Array(n);
    const qv = pairs.map(() => new Float32Array(n * 4)), pv = pairs.map((p) => (p.top ? new Float32Array(n * 3) : null));
    // played once and clamped: a looping action wraps setTime(duration) back to frame 0, so every one-shot (Faint,
    // Special_End) snapped back to its opening pose on its last key
    const act = mixer.clipAction(clip); act.setLoop(LoopOnce, 1); act.clampWhenFinished = true; act.reset().play();
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      mixer.setTime(t); B.updateMatrixWorld(true);
      // parents first (traversal order), each from its parent's pose already set this frame
      for (const [k, p] of pairs.entries()) {
        p.m.parent!.updateWorldMatrix(true, false);
        d.copy(worldQ(p.b, tq)).multiply(p.restB);                            // the base bone's turn from rest, world space (restB is stored inverted)
        const target = d.multiply(p.restM);                                   // applied over the Mega bone's rest
        const parentQ = worldQ(p.m.parent!, new Quaternion());
        p.m.quaternion.copy(parentQ.invert().multiply(target));
        const r = fix.rot?.[p.m.name]; if (r) p.m.quaternion.multiply(tq.setFromEuler(eul.set(r[0], r[1], r[2])));
        if (p.top) {
          w.setFromMatrixPosition(p.b.matrixWorld).sub(p.posB).multiplyScalar(scale).add(p.posM);
          inv.copy(p.m.parent!.matrixWorld).invert();
          p.m.position.copy(w.applyMatrix4(inv));
          pv[k]!.set([p.m.position.x, p.m.position.y, p.m.position.z], f * 3);
        }
        qv[k].set([p.m.quaternion.x, p.m.quaternion.y, p.m.quaternion.z, p.m.quaternion.w], f * 4);
      }
    }
    act.stop(); mixer.uncacheAction(clip);
    for (const [m, r] of restLocal) { m.quaternion.copy(r.q); m.position.copy(r.v); }
    const tracks = pairs.flatMap((p, k) => {
      const tr: (QuaternionKeyframeTrack | VectorKeyframeTrack)[] = [new QuaternionKeyframeTrack(`${p.m.name}.quaternion`, times, qv[k])];
      if (pv[k]) tr.push(new VectorKeyframeTrack(`${p.m.name}.position`, times, pv[k]!));
      return tr;
    });
    // the rest of the body holds the Mega's idle pose (constant tracks)
    const ends = new Float32Array([0, clip.duration]);
    for (const { o, props } of hold) {
      if (props.has('quaternion')) tracks.push(new QuaternionKeyframeTrack(`${o.name}.quaternion`, ends, [...o.quaternion.toArray(), ...o.quaternion.toArray()]));
      if (props.has('position')) tracks.push(new VectorKeyframeTrack(`${o.name}.position`, ends, [...o.position.toArray(), ...o.position.toArray()]));
      if (props.has('scale')) tracks.push(new VectorKeyframeTrack(`${o.name}.scale`, ends, [...o.scale.toArray(), ...o.scale.toArray()]));
    }
    const c = new AnimationClip(clip.name, clip.duration, tracks);
    c.userData = { ...clip.userData, borrowed: true };   // sampled from the base clip: closed exactly when it was
    out.push(c);
  }
  return out;
}
