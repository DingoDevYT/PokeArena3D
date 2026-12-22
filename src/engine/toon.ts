import { Color, DataTexture, Mesh, MeshToonNodeMaterial, NearestFilter, RedFormat, type Material, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { float, materialColor, mix, normalView, positionView, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

import { fxMaterial, type FxSpec } from './fxmat';

export const materials = (mesh: Mesh): Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);

// 3-band ramp (shadow, mid, lit) sampled nearest: the hard cel steps.
let ramp: DataTexture | undefined;
export function toonRamp() {
  if (ramp) return ramp;
  ramp = new DataTexture(new Uint8Array([110, 185, 255]), 3, 1, RedFormat);
  ramp.minFilter = ramp.magFilter = NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

type U<T> = { value: T };
/** Per-character uniforms the battle drives. One set per character: a single write retints every mesh of the body. */
export interface ToonFx {
  flash: U<number>;   // 0..1 white hit flash
  tint: U<Color>; tintAmt: U<number>;  // status glow (frozen blue, poison purple), additive
  rim: U<Color>; rimAmt: U<number>;    // fresnel rim: soft white normally, type colour while winding up / charging
  fade: U<number>;    // 0..1 opacity (faint, recall)
}

/* Character look: cel-shaded albedo, a fresnel rim that separates the body from the arena, and battle-driven glow.
   Everything battle-driven goes through emissive (additive), so the albedo path (and the eye-atlas UV scrolling of
   EyeController, which moves map.offset) stays three's own. */
export function toonifyCharacter(root: Object3D, fxOf?: (matName: string) => FxSpec | null): ToonFx {
  const fx: ToonFx = {
    flash: uniform(0), tint: uniform(new Color(0, 0, 0)), tintAmt: uniform(0),
    rim: uniform(new Color(1, 0.97, 0.9)), rimAmt: uniform(0.32), fade: uniform(1),
  };
  const viewDir = positionView.negate().normalize();
  const fres = smoothstep(float(0.5), float(1.0), float(1).sub(normalView.dot(viewDir).clamp(0, 1)));
  const glow = vec3(fx.rim).mul(fres.mul(fx.rimAmt)).add(vec3(fx.tint).mul(fx.tintAmt));
  const emissive = mix(glow, vec3(1, 1, 1), fx.flash);
  const made = new Map<Material, Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true; mesh.receiveShadow = false; // self-shadow on toon bodies reads as dirt
    const conv = (m: Material) => {
      const hit = made.get(m); if (hit) return hit;
      const s = m as MeshStandardMaterial;
      // flames and smoke: the living effect material (fxmat.ts) instead of the cel body; they cast no shadow
      const spec = fxOf?.(s.name);
      if (spec) { mesh.geometry.computeBoundingBox(); const bb = mesh.geometry.boundingBox!; const e = fxMaterial(spec, fx, s.name, { lo: bb.min.toArray(), hi: bb.max.toArray() }); made.set(m, e); return e; }
      const t = new MeshToonNodeMaterial({
        map: s.map ?? null, color: s.color?.clone() ?? new Color(1, 1, 1), gradientMap: toonRamp(),
        transparent: s.transparent, opacity: s.opacity ?? 1, alphaTest: s.alphaTest ?? 0, side: s.side,
      });
      t.name = s.name;
      t.userData.baseTransparent = s.transparent;
      if (s.transparent) { t.depthWrite = false; mesh.renderOrder = 1; }
      t.emissiveNode = emissive;
      t.opacityNode = float(fx.fade).mul(s.opacity ?? 1);
      // HOME iris layer: composited over the sclera atlas (hidden while the lids are shut; EyeController drives irisVis)
      const L = s.userData.layer1 as { map: Texture; xf: number[]; amount: number; under: boolean } | undefined;
      if (L) {
        const irisVis = uniform(1);
        const l1 = texture(L.map, uv(L.map.channel).mul(vec2(L.xf[0], L.xf[1])).add(vec2(L.xf[2], L.xf[3])));
        const base = materialColor;
        const layered = L.under ? mix(l1.rgb, base.rgb, base.a) : mix(base.rgb, l1.rgb, l1.a.mul(L.amount));
        t.colorNode = vec4(mix(base.rgb, layered, irisVis), base.a);
        t.userData.irisVis = irisVis;
      }
      made.set(m, t);
      return t;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
    if (materials(mesh).some((x) => x.userData.fx)) mesh.castShadow = false;
  });
  // fading needs blending: the meshes with opaque materials swap to blended twins while fade < 1 (setFade)
  const meshes: Mesh[] = [];
  root.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh && materials(mesh).some((x) => !x.userData.fx && !x.userData.baseTransparent)) meshes.push(mesh); });
  (fx as FadeFx).meshes = meshes;
  return fx;
}

type FadeFx = ToonFx & { meshes?: Mesh[]; faded?: boolean };
const twins = new WeakMap<Material, Material>();
/** The blended copy of an opaque body material: same nodes and textures, its own compiled pipeline. */
function twin(m: Material) {
  if (m.userData.fx || m.userData.baseTransparent) return m;   // effects and glass are always blended
  let t = twins.get(m);
  if (!t) {
    const ud = m.userData; m.userData = {};                    // uniforms in userData: shared, not JSON-copied
    t = m.clone(); m.userData = ud; t.userData = ud;
    t.transparent = true;
    twins.set(m, t);
  }
  return t;
}

/** Opacity for a whole character. While partly faded its opaque meshes draw with blended twins: swapping materials
 *  keeps both pipelines compiled, where flipping `transparent` rebuilt every shader of the body (the swap-in blink
 *  flips it 20 times a second: ~90 ms stalls). */
export function setFade(fx: ToonFx, v: number) {
  if (fx.fade.value === v) return;
  fx.fade.value = v;
  const f = fx as FadeFx, want = v < 0.999;
  if (!!f.faded === want) return;
  f.faded = want;
  for (const mesh of f.meshes ?? []) {
    const u = mesh.userData;
    if (want) { u.solidMat = mesh.material; u.fadeMat ??= Array.isArray(mesh.material) ? mesh.material.map(twin) : twin(mesh.material); mesh.material = u.fadeMat; }
    else if (u.solidMat) mesh.material = u.solidMat;
  }
}

/** Compile a character's blended twins up front (loading screen), so its first fade doesn't stall. */
export function prepFade(fx: ToonFx) {
  for (const mesh of (fx as FadeFx).meshes ?? []) mesh.userData.fadeMat ??= Array.isArray(mesh.material) ? mesh.material.map(twin) : twin(mesh.material);
}

/** Arena props: cel-shaded (so the outline pass inks them) unless outline is false (ground, foliage cards). */
export function toonifyProp(root: Object3D, opts: { outline?: boolean; shadows?: boolean } = {}) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = opts.shadows !== false; mesh.receiveShadow = true;
    const conv = (m: Material) => {
      const s = m as MeshStandardMaterial;
      if (opts.outline === false) { if ('metalness' in s) { s.metalness = 0; s.roughness = Math.max(s.roughness ?? 1, 0.9); } return s; }
      const t = new MeshToonNodeMaterial({ map: s.map ?? null, color: s.color?.clone() ?? new Color(1, 1, 1), gradientMap: toonRamp(),
        transparent: s.transparent, alphaTest: s.alphaTest || (s.transparent ? 0.45 : 0), side: s.side });
      t.name = s.name;
      if (s.transparent) t.depthWrite = true;
      return t;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
    if (materials(mesh).some((x) => x.userData.fx)) mesh.castShadow = false;
  });
}
