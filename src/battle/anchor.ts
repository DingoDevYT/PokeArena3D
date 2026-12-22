import { Matrix4, Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three/webgpu';

/* Effect anchors found from a model's own skeleton: where the mouth is (lasers, beams, shots), where the back is
   (Solar Beam off Venusaur's flower) and where the head is (the HUD head-cam, portrait.ts). Found once per species, with the model in its first idle pose, then stored as an
   offset in a bone's own space so the point follows the animation (an open jaw, a lunging head) for free. */
export interface Anchor { bone: Bone; off: Vector3; kind: 'eff' | 'mesh' | 'bone' }

const FAMILY = /jaw|beak|tongue|mouth|lip|snout|muzzle|nose|bill|mandible|tooth|fang|face/i;
const HEADISH = /head/i;
const SKIP = /feeler|ear|eye|horn|antenna|tail|hair|crest|skin|mesh|^eff/i;

export const stats = { eff: 0, mesh: 0, bone: 0, none: 0 };

const tmp = new Vector3(), tmp2 = new Vector3();

export function findMouth(root: Object3D): Anchor | null {
  root.updateMatrixWorld(true);
  const bones: Bone[] = [];
  root.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
  // 1. the rig's own mouth locator (Scarlet/Violet: EffMouth)
  const eff = bones.find((b) => /^EffMouth/i.test(b.name));
  if (eff) { stats.eff++; return { bone: eff, off: new Vector3(), kind: 'eff' }; }

  const inv = root.matrixWorld.clone().invert();
  const head = bones.filter((b) => HEADISH.test(b.name) && !SKIP.test(b.name)).sort((a, b) => a.name.length - b.name.length)[0];
  const fam = new Set(bones.filter((b) => (FAMILY.test(b.name) || (head && b === head)) && !/feeler|ear|eye|horn/i.test(b.name)));
  const mouthOnly = new Set([...fam].filter((b) => b !== head && !/^head/i.test(b.name)));
  if (!fam.size) { stats.none++; return null; }

  // 2. the front of the head mesh: skinned vertices weighted to the head / jaw bones, the foremost slice of them
  const pts: Vector3[] = [], pm: Vector3[] = [];
  root.traverse((o) => {
    const sm = o as SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.visible || !sm.skeleton) return;
    const g = sm.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), pos = g.getAttribute('position');
    if (!si || !sw || !pos) return;
    sm.skeleton.update();
    const sb = sm.skeleton.bones;
    const inFam = sb.map((b) => fam.has(b)), inMouth = sb.map((b) => mouthOnly.has(b));
    for (let i = 0; i < pos.count; i++) {
      let wf = 0, wm = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k), bi = si.getComponent(i, k); if (inFam[bi]) wf += w; if (inMouth[bi]) wm += w; }
      if (wf < 0.6) continue;
      sm.getVertexPosition(i, tmp); tmp.applyMatrix4(sm.matrixWorld).applyMatrix4(inv);
      pts.push(tmp.clone()); if (wm > 0.4) pm.push(tmp.clone());
    }
  });
  const src = pm.length >= 24 ? pm : pts;
  let tip: Vector3 | null = null, kind: Anchor['kind'] = 'mesh';
  if (src.length >= 24) {
    let zmax = -Infinity, zmin = Infinity;
    for (const p of src) { zmax = Math.max(zmax, p.z); zmin = Math.min(zmin, p.z); }
    const cut = zmax - Math.max(0.02, (zmax - zmin) * 0.12);
    tip = new Vector3(); let n = 0;
    for (const p of src) if (p.z >= cut) { tip.add(p); n++; }
    tip.divideScalar(n);
    tip.x = 0; // the mouth is on the model's midline
  }
  // attach to the head bone (steadier than a hinge jaw), else the foremost mouth-ish bone, else any family bone
  let bone = head;
  if (!bone) { let bz = -Infinity; for (const b of fam) { const z = tmp2.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).z; if (z > bz) { bz = z; bone = b; } } }
  if (!bone) { stats.none++; return null; }
  if (!tip) {
    // no head mesh to measure: the foremost mouth-ish bone's position, pushed a little forward
    let bz = -Infinity; tip = new Vector3();
    for (const b of fam) { tmp2.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv); if (tmp2.z > bz) { bz = tmp2.z; tip.copy(tmp2); } }
    tip.z += 0.08; tip.x = 0; kind = 'bone';
    stats.bone++;
  } else stats.mesh++;
  const world = tip.clone().applyMatrix4(root.matrixWorld);
  const off = world.applyMatrix4(new Matrix4().copy(bone.matrixWorld).invert());
  return { bone, off, kind };
}

/** Where to point the head-cam: the face's focus (the eyes where the model has eye meshes, else the middle of the head)
 *  as an offset in a node's own space, so it rides the animation, and the head's radius, in metres. `node` is the head
 *  bone; without one, the spin pivot (models.ts) and the whole body. */
export interface Head { node: Object3D; off: Vector3; r: number; top: number; kind: 'eyes' | 'bone' | 'body'; /** the head's own vertices (up to ~300, in node space): the head-cam frames their silhouette as the camera sees it */ cloud: Vector3[]; /** the whole body's (up to ~300, in the spin pivot's space): the head-cam keeps its camera outside it */ body: Vector3[]; spin: Object3D }

// an eye material: HOME LEye / REye / Eye, Scarlet/Violet l_eye / r_eye, Pokemon-3D-api *Eye*. Not just /eye/i: HOME's
// ...NutreyEnv... (Metagross, Magnezone) spells e-y-E across a word join, and a whole body counted as eyes left nothing to frame
const EYE_MAT = /Eye|(^|[_\-\s.])eye/, NOT_EYE = /lid|brow|lash/i;

/* Measured once per model in its first idle pose, from the skinned vertices the head bone (the same pick findMouth makes)
   and its children carry - minus ears, horns, crests and hair (SKIP), which would pull the middle up off the face (they
   do count for \`top\`, how far above the focus the crown reaches, so the head-cam keeps horns and ears in frame).
   Size is the 10-90th percentile box of those vertices (a dense mouth interior or one stray fin can't swing it); the
   focus is the centroid of the eye meshes when there are any (HOME LEye / REye / Eye, Scarlet/Violet l_eye / r_eye,
   Pokemon-3D-api *Eye*), which frames every face at the same height, else that box's middle. No head bone (86 HOME
   rigs: Voltorb, Magnemite, Krabby... the body is the head): the whole body (kind 'body') on the spin pivot, so it still
   leans, flips and topples with it. */
export function findHead(root: Object3D, spin: Object3D, H: number, wholeBody = false): Head {
  root.updateMatrixWorld(true);
  const bones: Bone[] = [];
  root.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
  const inv = root.matrixWorld.clone().invert();
  // wholeBody: a body whose rig names a limb 'head' (Staryu's top arm) is framed whole, as the head-less rigs are
  const head = wholeBody ? undefined : bones.filter((b) => HEADISH.test(b.name) && !SKIP.test(b.name)).sort((a, b) => a.name.length - b.name.length)[0];
  const fam = new Set<Bone>();
  const crown = new Set<Bone>(); // the head with its ears, horns and crest: how far up the top of it reaches
  const walk = (b: Object3D, skip: boolean) => { if ((b as Bone).isBone) { skip ||= b !== head && SKIP.test(b.name) && !EYE_MAT.test(b.name); crown.add(b as Bone); if (!skip) fam.add(b as Bone); } for (const c of b.children) walk(c, skip); };
  if (head) walk(head, false);
  const pts: Vector3[] = [], eyes: Vector3[] = [], all: Vector3[] = [], tops: number[] = [];
  root.traverse((o) => {
    const sm = o as SkinnedMesh;
    if (!(sm as unknown as { isMesh?: boolean }).isMesh || !sm.visible) return;
    const pos = sm.geometry.getAttribute('position');
    if (!pos) return;
    const mat = (Array.isArray(sm.material) ? sm.material[0] : sm.material) as { name?: string; userData?: { fx?: string } } | undefined;
    const isEye = EYE_MAT.test(mat?.name ?? '') && !NOT_EYE.test(mat?.name ?? '');
    // flames and smoke (fxmat.ts) are no part of the head's shape: Ponyta's mane counted as its crown and the head-cam
    // backed off to fit the fire
    if (mat?.userData?.fx) return;
    const si = sm.isSkinnedMesh ? sm.geometry.getAttribute('skinIndex') : null, sw = sm.isSkinnedMesh ? sm.geometry.getAttribute('skinWeight') : null;
    if (sm.isSkinnedMesh) sm.skeleton.update();
    const inFam = si && sw ? sm.skeleton.bones.map((b) => fam.has(b)) : null, inCrown = si && sw ? sm.skeleton.bones.map((b) => crown.has(b)) : null;
    const step = Math.max(1, Math.floor(pos.count / 6000)); // a few thousand points are plenty for a centre and a size
    for (let i = 0; i < pos.count; i += isEye ? 1 : step) {
      sm.getVertexPosition(i, tmp); tmp.applyMatrix4(sm.matrixWorld).applyMatrix4(inv);
      if (isEye) { eyes.push(tmp.clone()); continue; }
      all.push(tmp.clone());
      if (!inFam) continue;
      let w = 0, wc = 0;
      for (let k = 0; k < 4; k++) { const bi = si!.getComponent(i, k), wk = sw!.getComponent(i, k); if (inFam[bi]) w += wk; if (inCrown![bi]) wc += wk; }
      if (w >= 0.5) pts.push(tmp.clone());
      if (wc >= 0.5) tops.push(tmp.y);
    }
  });
  const pc = (p: Vector3[], k: 'x' | 'y' | 'z', q: number) => { const v = p.map((a) => a[k]).sort((a, b) => a - b); return v[Math.floor((v.length - 1) * q)] ?? 0; };
  const box = (p: Vector3[], q: number) => { const lo = new Vector3(pc(p, 'x', q), pc(p, 'y', q), pc(p, 'z', q)), hi = new Vector3(pc(p, 'x', 1 - q), pc(p, 'y', 1 - q), pc(p, 'z', 1 - q)); return { lo, hi, c: lo.clone().add(hi).multiplyScalar(0.5), s: hi.clone().sub(lo) }; };
  const toNode = (c: Vector3, n: Object3D) => c.applyMatrix4(root.matrixWorld).applyMatrix4(new Matrix4().copy(n.matrixWorld).invert());
  const cloudOf = (p: Vector3[], n: Object3D) => { const k = Math.max(1, Math.ceil(p.length / 300)), out: Vector3[] = []; for (let i = 0; i < p.length; i += k) out.push(toNode(p[i].clone(), n)); return out; };
  if (head && pts.length >= 40) {
    const b = box(pts, 0.1), r = Math.min(0.45 * H, Math.max(0.1 * H, 0.5 * Math.max(b.s.x, b.s.y, b.s.z * 0.8)));
    tops.sort((x, y) => x - y);
    const crownY = tops[Math.floor((tops.length - 1) * 0.97)] ?? b.hi.y;
    // eyes on the head (not a stray eye-named prop): their middle is the focus
    if (eyes.length >= 6) {
      const e = eyes.reduce((a, v) => a.add(v), new Vector3()).divideScalar(eyes.length);
      if (e.distanceTo(b.c) < 2.2 * r) return { node: head, off: toNode(e.clone(), head), r, top: Math.min(2.4 * r, Math.max(0, crownY - e.y)), kind: 'eyes', cloud: cloudOf(pts, head), body: cloudOf(all, spin), spin };
    }
    return { node: head, off: toNode(b.c.clone(), head), r, top: Math.min(2.4 * r, Math.max(0, crownY - b.c.y)), kind: 'bone', cloud: cloudOf(pts, head), body: cloudOf(all, spin), spin };
  }
  const b = all.length ? box(all, 0.02) : { lo: new Vector3(), hi: new Vector3(0, H, 0), c: new Vector3(0, H / 2, 0), s: new Vector3(H, H, H) };
  const c = new Vector3(b.c.x, b.lo.y + b.s.y * 0.56, b.c.z);
  return { node: spin, off: toNode(c.clone(), spin), r: 0.5 * b.s.y, top: b.hi.y - c.y, kind: 'body', cloud: cloudOf(all, spin), body: cloudOf(all, spin), spin };
}

/** the back of the body for a plant bulb / flower (a mesh named for one), else null */
export function findBack(root: Object3D): Anchor | null {
  root.updateMatrixWorld(true);
  let found: SkinnedMesh | null = null;
  root.traverse((o) => { const m = o as SkinnedMesh; if (!found && m.isSkinnedMesh && /flower|bulb|bloom/i.test(m.name)) found = m; });
  if (!found) return null;
  const sm = found as SkinnedMesh;
  sm.skeleton.update();
  const inv = root.matrixWorld.clone().invert(), pos = sm.geometry.getAttribute('position');
  const c = new Vector3(), v = new Vector3(); let top = -Infinity;
  const all: Vector3[] = [];
  for (let i = 0; i < pos.count; i += 3) { sm.getVertexPosition(i, v); v.applyMatrix4(sm.matrixWorld).applyMatrix4(inv); all.push(v.clone()); top = Math.max(top, v.y); }
  if (!all.length) return null;
  let n = 0; for (const p of all) if (p.y > top - 0.15 * (top - all.reduce((a, q) => Math.min(a, q.y), Infinity))) { c.add(p); n++; }
  c.divideScalar(n);
  const dom = [...sm.skeleton.bones].find((b) => /spine2|spine|waist/i.test(b.name)) ?? sm.skeleton.bones[0];
  const off = c.applyMatrix4(root.matrixWorld).applyMatrix4(new Matrix4().copy(dom.matrixWorld).invert());
  return { bone: dom, off, kind: 'mesh' };
}
