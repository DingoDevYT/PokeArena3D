import { Box3, Group, InstancedMesh, Matrix4, Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Every visible mesh of `src`, drawn once per placement as an InstancedMesh (one draw call per source mesh). */
export function instanced(src: Object3D, placements: Matrix4[], opts: { castShadow?: boolean; receiveShadow?: boolean; recentre?: boolean } = {}) {
  const g = new Group();
  if (!placements.length) return g;
  src.updateMatrixWorld(true);
  const inv = new Matrix4().copy(src.matrixWorld).invert();
  // LGPE tiles keep their town-map placement: move the footprint's centre to the origin and the base to y = 0
  if (opts.recentre !== false) {
    const box = new Box3().setFromObject(src, true), c = box.getCenter(new Vector3());
    inv.premultiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  }
  src.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const local = new Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const im = new InstancedMesh(mesh.geometry, mesh.material, placements.length);
    const m = new Matrix4();
    placements.forEach((p, i) => im.setMatrixAt(i, m.multiplyMatrices(p, local)));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = opts.castShadow ?? true; im.receiveShadow = opts.receiveShadow ?? true;
    im.computeBoundingSphere();
    im.userData.local = local;
    g.add(im);
  });
  return g;
}

/** Re-place instance i of every InstancedMesh made by `instanced` (for swaying grass). */
export function setInstance(g: Group, i: number, p: Matrix4) {
  const m = new Matrix4();
  for (const c of g.children) { const im = c as InstancedMesh; im.setMatrixAt(i, m.multiplyMatrices(p, im.userData.local as Matrix4)); im.instanceMatrix.needsUpdate = true; }
}

/** Many meshes sharing one material -> one mesh (static scenery like fence posts). */
export function merged(parts: { geo: BufferGeometry; m: Matrix4 }[], material: Material) {
  const geo = mergeGeometries(parts.map((p) => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); g.applyMatrix4(p.m); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }), false);
  const mesh = new Mesh(geo!, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
