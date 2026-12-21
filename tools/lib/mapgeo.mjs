// Flat triangle-soup view of a GLB (node transforms baked), plus welded connected components. Used by the map build tools.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

export async function readSoup(file, zup = false) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  const prims = [];   // { mat, pos: Float32Array(3n), nrm, uv, idx: Uint32Array }
  const mats = doc.getRoot().listMaterials();
  const walk = (node) => {
    const mesh = node.getMesh();
    if (mesh) {
      const M = node.getWorldMatrix();
      for (const p of mesh.listPrimitives()) {
        const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
        const n = P.getCount(), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          P.getElement(i, v);
          pos[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12]; pos[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13]; pos[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
          if (N) { N.getElement(i, v); nrm[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2]; nrm[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2]; nrm[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2]; }
          if (T) { T.getElement(i, v); uv[i * 2] = v[0]; uv[i * 2 + 1] = v[1]; }
        }
        // some of the exports (zup) come out Z-up: rotate to Y-up (x, z, -y)
        if (zup) for (let i = 0; i < n; i++) for (const a of [pos, nrm]) { const y = a[i * 3 + 1], z = a[i * 3 + 2]; a[i * 3 + 1] = z; a[i * 3 + 2] = -y; }
        const idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
        prims.push({ mat: mats.indexOf(p.getMaterial()), pos, nrm, uv, idx, name: mesh.getName() });
      }
    }
    for (const c of node.listChildren()) walk(c);
  };
  for (const s of doc.getRoot().listScenes()) for (const n of s.listChildren()) walk(n);
  return { doc, prims, mats };
}

/** Components of the triangles of one prim, welding vertices closer than `q` units. Returns [{tris:[triIndex], min, max}] */
export function components(prim, q = 0.5) {
  const n = prim.pos.length / 3, key = new Map(), weld = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.round(prim.pos[i * 3] / q) + ',' + Math.round(prim.pos[i * 3 + 1] / q) + ',' + Math.round(prim.pos[i * 3 + 2] / q);
    let w = key.get(k); if (w === undefined) { w = key.size; key.set(k, w); } weld[i] = w;
  }
  const par = Int32Array.from({ length: key.size }, (_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const T = prim.idx.length / 3;
  for (let t = 0; t < T; t++) { const a = find(weld[prim.idx[t * 3]]), b = find(weld[prim.idx[t * 3 + 1]]), c = find(weld[prim.idx[t * 3 + 2]]); par[b] = a; par[find(c)] = a; }
  const comps = new Map();
  for (let t = 0; t < T; t++) {
    const r = find(weld[prim.idx[t * 3]]); let c = comps.get(r); if (!c) comps.set(r, c = { tris: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
    c.tris.push(t);
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = prim.pos[prim.idx[t * 3 + k] * 3 + a]; if (v < c.min[a]) c.min[a] = v; if (v > c.max[a]) c.max[a] = v; }
  }
  return [...comps.values()];
}
