import { Color, DataTexture, Mesh, MeshToonNodeMaterial, NearestFilter, RedFormat, type Material, type MeshStandardMaterial, type Node, type Object3D, type Texture, type UniformNode } from 'three/webgpu';
import { abs, clamp, float, fract, materialColor, max, min, mix, normalView, positionView, select, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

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
      // HOME iris layer: composited over the sclera atlas (hidden while the lids are shut; EyeController drives irisVis).
      // Let's Go eyes get theirs back the same way (gfIris)
      const L = (s.userData.layer1 ?? gfIris(s)) as { map: Texture; xf: number[]; amount: number; under: boolean; solid?: boolean } | undefined;
      // the customiser's dye (src/avatar): every avatar material carries it, so they all share one graph
      const D = s.userData.avatarDye as AvatarDye | undefined;
      if (L) {
        const irisVis = uniform(1);
        const irisUV = uv(L.map.channel).mul(vec2(L.xf[0], L.xf[1])).add(vec2(L.xf[2], L.xf[3]));
        const l1 = texture(L.map, irisUV);
        const base = materialColor;
        const sheet = D ? dyeSheet(base.rgb, D) : base.rgb;
        // the grey iris layer takes the eye colour through its own mask (iris ring only: pupil and highlight stay)
        let iris = l1.rgb;
        if (D?.iris) { const im = texture(D.iris.mask, irisUV); D.irisMaskNode = im as unknown as { value: Texture }; iris = mix(l1.rgb, dyeHSV(rgb2hsv(l1.rgb), D.iris.ref, D.target[2]), im.b); }
        const layered = L.under ? mix(iris, sheet, base.a) : mix(sheet, iris, l1.a.mul(L.amount));
        // a Let's Go sheet is see-through where the iris goes: the composite is solid, or a fade would show through the eyes
        t.colorNode = vec4(mix(sheet, layered, irisVis), L.solid ? float(1) : base.a);
        t.userData.irisVis = irisVis;
        t.userData.irisNode = l1;   // its .value swaps the iris texture in place (an eye colour change compiles nothing)
      } else if (D) { const mc = materialColor as unknown as Node<'vec4'>; t.colorNode = vec4(dyeSheet(mc.rgb, D), mc.a); }
      if (D) t.userData.avatarDye = D;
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

/** Let's Go eyes (CharaEyeShader): PokeSolo's converter kept only the first texture of each material, so the iris layer
 *  (L1, `eye_lyc`) was lost and the player rigs showed blank white eyes. A loader that has the iris texture puts it on the
 *  material's userData.iris; where it sits comes from the material's own GF record (glTF extras.gfb): the raw UV x
 *  (L1ScaleU, L1ScaleV) + L1UVTranslate, under the sheet's see-through sclera. The raw UV keeps the iris still while a
 *  blink moves the sheet's offset to its half / closed rows (whose lids have no holes, so it hides by itself). */
function gfIris(s: Material) {
  const iris = s.userData.iris as Texture | undefined;
  if (!iris?.isTexture) return undefined;
  let g = s.userData.gfb as unknown;
  if (typeof g === 'string') { try { g = JSON.parse(g); } catch { return undefined; } }
  const r = g as { shaderGroup?: string; values?: Record<string, number> } | undefined;
  if (r?.shaderGroup !== 'CharaEyeShader') return undefined;
  const v = r.values ?? {};
  return { map: iris, xf: [v.L1ScaleU ?? 1, v.L1ScaleV ?? 1, (v.L1UVTranslateU ?? 0) + (v.L1UVBaseU ?? 0), (v.L1UVTranslateV ?? 0) + (v.L1UVBaseV ?? 0)], amount: 1, under: true, solid: true };
}

/**
 * The customiser's dye (docs/customiser/architecture.md §6.2, Phase 1). A mask read with the texture's own UVs (and
 * offset: the eye sheet's blink row) picks what changes: R the skin, G the hair (gMode 0) or, on an eye sheet, the
 * fringe shadow its face paints (gMode 1: painted over with plain skin while `flat` is 1), B the iris. Each channel moves
 * from its painted colour (`ref`) to the trainer's (`target`) in HSV: hue and saturation from the target (saturation
 * scaled by how far the texel is from its painted one), value scaled the same way, so ink lines, shading and highlights
 * stay. All three as hue / saturation / value in linear light; a `ref` saturation under 0.08 is a grey sheet (the target
 * saturation as it is). Every avatar material carries the same nodes (a black mask dyes nothing), so any part reuses any
 * material's compiled pipelines; the textures and uniforms change in place.
 */
export interface AvatarDye {
  mask: Texture;
  ref: [UniformNode<'vec3'>, UniformNode<'vec3'>, UniformNode<'vec3'>];
  gMode: UniformNode<'float'>;
  /** what B is: 0 the iris (eye sheets), 1 a shadow a face sheet paints in skin tone under its own fringe (dyed as skin,
   *  painted over with plain skin while `flat` is 1) */
  bMode: UniformNode<'float'>;
  /** per trainer (one set shared by all its materials): skin, hair, iris */
  target: [UniformNode<'vec3'>, UniformNode<'vec3'>, UniformNode<'vec3'>];
  flat: UniformNode<'float'>;
  /** player eyes: the grey iris layer's own mask and reference */
  iris?: { mask: Texture; ref: UniformNode<'vec3'> };
  /** set by toonifyCharacter: the mask texture nodes (their .value swaps a part's mask) */
  maskNode?: { value: Texture };
  irisMaskNode?: { value: Texture };
}
type V3 = Node<'vec3'>;
function rgb2hsv(c: V3): V3 {
  const K = vec4(0, -1 / 3, 2 / 3, -1);
  const p = mix(vec4(c.b, c.g, K.w, K.z), vec4(c.g, c.b, K.x, K.y), step(c.b, c.g));
  const q = mix(vec4(p.x, p.y, p.w, c.r), vec4(c.r, p.y, p.z, p.x), step(p.x, c.r));
  const d = q.x.sub(min(q.w, q.y));
  return vec3(abs(q.z.add(q.w.sub(q.y).div(d.mul(6).add(1e-10)))), d.div(q.x.add(1e-10)), q.x);
}
function hsv2rgb(c: V3): V3 {
  const p = clamp(abs(fract(vec3(c.x).add(vec3(1, 2 / 3, 1 / 3))).mul(6).sub(3)).sub(1), 0, 1);
  return mix(vec3(1), p, c.y).mul(c.z);
}
/** a texel (as HSV) moved from its channel's painted colour to the target, both HSV */
function dyeHSV(h: V3, r: UniformNode<'vec3'>, t: V3): V3 {
  const sk = select(r.y.greaterThan(0.08), h.y.div(r.y).clamp(0, 2.5), float(1));
  return hsv2rgb(vec3(t.x, t.y.mul(sk).clamp(0, 1), t.z.mul(h.z.div(max(r.z, 0.02))).clamp(0, 1)));
}
function dyeSheet(rgb: V3, D: AvatarDye): V3 {
  const m = texture(D.mask, uv());
  m.updateMatrix = true;   // follows the texture's offset (an eye sheet's blink row), as the base colour does
  D.maskNode = m as unknown as { value: Texture };
  const h = rgb2hsv(rgb);
  let c = mix(rgb, dyeHSV(h, D.ref[0], D.target[0]), m.r);
  c = mix(c, dyeHSV(h, D.ref[1], D.target[1]), m.g.mul(float(1).sub(D.gMode)));
  // B: the iris (to the eye colour) or a painted shadow (to the skin colour); bMode is 0 or 1, so the mix picks one
  c = mix(c, dyeHSV(h, D.ref[2], mix(vec3(D.target[2]), vec3(D.target[0]), D.bMode)), m.b);
  // the fringe shadow (and painted scalp) painted over: plain skin is exactly the skin target
  return mix(c, hsv2rgb(D.target[0]), m.g.mul(D.gMode).add(m.b.mul(D.bMode)).clamp(0, 1).mul(D.flat));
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
