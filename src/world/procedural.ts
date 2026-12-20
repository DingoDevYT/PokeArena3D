import {
  BufferGeometry, Color, CylinderGeometry, Euler, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3,
  type Material, type Texture,
} from 'three/webgpu';
import { color, luminance, mix, mx_noise_float, positionGeometry, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './noise';

const hex = (h: string) => color(new Color(h));

/* End grain for cut logs and stumps: pale heartwood with soft growth rings and a dark bark rim. */
function endGrain() {
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const p = uv().sub(0.5).mul(2);
  const r = p.length().add(mx_noise_float(vec3(p.mul(3), 0)).mul(0.06));
  const rings = sin(r.mul(34)).mul(0.5).add(0.5);
  const wood = mix(hex('#d99c62'), hex('#f0c58c'), rings.mul(0.6).add(smoothstep(0.7, 0.0, r).mul(0.4)));
  m.colorNode = mix(wood, hex('#6a3b22'), smoothstep(0.82, 0.9, r));
  return m;
}

function bark(map?: Texture | null, normalMap?: Texture | null) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  if (map) m.colorNode = mix(hex('#4a3226'), hex('#a27b5c'), smoothstep(0.08, 0.5, luminance(texture(map, uv().mul(vec2(1.5, 1))).rgb)));
  if (normalMap) { m.normalMap = normalMap; m.normalScale.set(0.7, 0.7); }
  return m;
}

export interface LogSpot { x: number; z: number; rot: number; len: number; y: number }
export interface StumpSpot { x: number; z: number; rot: number; s: number; y: number }

/** [bark, end grain, end grain]: the material groups of a CylinderGeometry (side, top, bottom). Cached per texture. */
let woodCache: Material[] | undefined;
export function barkMaterials(barkMap?: Texture | null, barkNormal?: Texture | null): Material[] {
  return (woodCache ??= [bark(barkMap, barkNormal), endGrain(), endGrain()]);
}

/** Fallen logs + stumps, each an InstancedMesh with [bark, end grain, end grain] material groups. */
export function logsAndStumps(logs: LogSpot[], stumps: StumpSpot[], barkMap?: Texture | null, barkNormal?: Texture | null) {
  const mats = barkMaterials(barkMap, barkNormal);
  const logGeo = new CylinderGeometry(0.26, 0.3, 1, 14, 1);
  logGeo.rotateZ(Math.PI / 2); // lies along x
  const stumpGeo = new CylinderGeometry(0.3, 0.4, 0.42, 12, 1);
  stumpGeo.translate(0, 0.17, 0);
  const m = new Matrix4(), q = new Quaternion(), e = new Euler();
  const logIM = new InstancedMesh(logGeo, mats, logs.length);
  logs.forEach((l, i) => {
    q.setFromEuler(e.set(0, l.rot, 0.04 * Math.sin(i * 7)));
    logIM.setMatrixAt(i, m.compose(new Vector3(l.x, l.y + 0.24, l.z), q, new Vector3(l.len, 1, 1)));
  });
  const stumpIM = new InstancedMesh(stumpGeo, mats, stumps.length);
  stumps.forEach((s, i) => {
    q.setFromEuler(e.set(0, s.rot, 0));
    stumpIM.setMatrixAt(i, m.compose(new Vector3(s.x, s.y - 0.03, s.z), q, new Vector3(s.s, s.s, s.s)));
  });
  for (const im of [logIM, stumpIM]) { im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); }
  logIM.name = 'logs'; stumpIM.name = 'stumps';
  return [logIM, stumpIM];
}

/** Seedlings: two rounded leaves on a short stem, bright spring green, one instance per ridge spot. */
export function seedlings(spots: { x: number; y: number; z: number }[]) {
  const parts: BufferGeometry[] = [];
  const stem = new CylinderGeometry(0.008, 0.012, 0.1, 5, 1);
  stem.translate(0, 0.05, 0);
  parts.push(stem);
  for (const side of [-1, 1]) {
    const leaf = new SphereGeometry(0.05, 8, 5);
    leaf.scale(1, 0.22, 0.6);
    leaf.rotateZ(side * 0.45);
    leaf.translate(side * 0.045, 0.105, 0);
    parts.push(leaf);
  }
  const bud = new SphereGeometry(0.018, 6, 4);
  bud.translate(0, 0.115, 0);
  parts.push(bud);
  const geo = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  const mat = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  mat.colorNode = mix(hex('#3f8f2a'), hex('#a6e05a'), smoothstep(0.03, 0.12, positionGeometry.y));
  const R = rng(99);
  const im = new InstancedMesh(geo, mat, spots.length);
  const m = new Matrix4(), q = new Quaternion(), e = new Euler();
  spots.forEach((s, i) => {
    const k = R() < 0.12 ? 0 : R.range(1.3, 2.4); // a few gaps where seeds didn't take
    q.setFromEuler(e.set(R.range(-0.12, 0.12), R() * Math.PI * 2, R.range(-0.12, 0.12)));
    im.setMatrixAt(i, m.compose(new Vector3(s.x, s.y - 0.02, s.z), q, new Vector3(k, k, k)));
  });
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  im.name = 'seedlings';
  return im;
}
