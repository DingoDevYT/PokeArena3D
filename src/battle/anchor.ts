import { Matrix4, Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three/webgpu';

/* Effect anchors found from a model's own skeleton: where the mouth is (lasers, beams, shots) and where the back is
   (Solar Beam off Venusaur's flower). Found once per species, with the model in its first idle pose, then stored as an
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
