import { Color, DataTexture, DoubleSide, FrontSide, Mesh, MeshToonNodeMaterial, NearestFilter, RedFormat, Vector4, type EventDispatcher, type Material, type MeshStandardMaterial, type Node, type Object3D, type Texture, type UniformNode } from 'three/webgpu';
import { abs, clamp, float, fract, materialColor, materialOpacity, max, min, mix, normalView, positionView, select, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

import { fxMaterial, type FxSpec } from './fxmat';
import { CHAR, matValue } from './charfx';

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
/** Per-character values the battle drives. One set per character: a single write retints every mesh of the body. Plain
 *  { value } holders: the shaders read them per draw through charfx.ts's shared nodes (from mesh.userData.toon). */
export interface ToonFx {
  flash: U<number>;   // 0..1 white hit flash
  tint: U<Color>; tintAmt: U<number>;  // status glow (frozen blue, poison purple), additive
  rim: U<Color>; rimAmt: U<number>;    // fresnel rim: soft white normally, type colour while winding up / charging
  fade: U<number>;    // 0..1 opacity (faint, recall)
}

/* The character graphs, built once for every body (perf-audit P3): the battle-driven glow and the fade from charfx.ts's
   shared nodes, and the iris layer's composite per layout from material-held values. */
let emissiveNode: Node<'vec3'> | undefined, opacityNode: Node<'float'> | undefined;
function charNodes() {
  if (!emissiveNode) {
    const viewDir = positionView.negate().normalize();
    const fres = smoothstep(float(0.5), float(1.0), float(1).sub(normalView.dot(viewDir).clamp(0, 1)));
    const rim = CHAR.rim as unknown as Node<'vec3'>, tint = CHAR.tint as unknown as Node<'vec3'>;   // colour uniforms are vec3s
    const glow = rim.mul(fres.mul(CHAR.rimAmt)).add(tint.mul(CHAR.tintAmt));
    emissiveNode = mix(glow, vec3(1, 1, 1), CHAR.flash);
    opacityNode = float(CHAR.fade).mul(materialOpacity);
  }
  return { emissive: emissiveNode, opacity: opacityNode! };
}
type IrisLayer = { map: Texture; xf: number[]; amount: number; under: boolean; solid?: boolean };
const IRIS_XF0 = new Vector4(1, 1, 0, 0);
const irisXf = uniform(new Vector4(1, 1, 0, 0)).onObjectUpdate((f) => matValue(f, 'irisXf', IRIS_XF0));
const irisAmt = uniform(1).onObjectUpdate((f) => matValue(f, 'irisAmt', 1));
const irisVis = uniform(1).onObjectUpdate((f) => matValue(f, 'irisVis', 1));
const irisGraphs = new Map<string, Node<'vec4'>>();
/** The sheet with its iris layer (HOME eyes, Let's Go eyes) for one layout: the iris texture, its transform, its amount
 *  and whether it shows are the drawn material's (userData irisMap, irisXf, irisAmt, irisVis), so every eye shares it. */
function irisColor(L: IrisLayer) {
  const key = `${L.map.channel}|${L.under}|${!!L.solid}`;
  let g = irisGraphs.get(key);
  if (!g) {
    const irisUV = uv(L.map.channel).mul(irisXf.xy).add(irisXf.zw);
    const l1 = texture(L.map, irisUV);
    // per draw, the drawn material's iris; keyed on the node alone (a texture node's key hashes its texture's filters,
    // and every iris here is an 8-bit colour map)
    l1.onObjectUpdate((f) => matValue<Texture | undefined>(f, 'irisMap', undefined));
    (l1 as unknown as { customCacheKey(): number }).customCacheKey = () => l1.id;
    const base = materialColor as unknown as Node<'vec4'>, sheet = base.rgb;   // the map's colour and alpha (typed vec3)
    const layered = L.under ? mix(l1.rgb, sheet, base.a) : mix(sheet, l1.rgb, l1.a.mul(irisAmt));
    // a Let's Go sheet is see-through where the iris goes: the composite is solid, or a fade would show through the eyes
    g = vec4(mix(sheet, layered, irisVis), L.solid ? float(1) : base.a);
    irisGraphs.set(key, g);
  }
  return g;
}

/** source material -> its cel material, shared by every copy of a body (models.ts gives a copy its own only of the
 *  materials whose maps its face moves, flagged userData.ownCopy) */
const sharedMats = new WeakMap<Material, Material>();

/* Character look: cel-shaded albedo, a fresnel rim that separates the body from the arena, and battle-driven glow.
   Everything battle-driven goes through emissive (additive), so the albedo path (and the eye-atlas UV scrolling of
   EyeController, which moves map.offset) stays three's own. */
export function toonifyCharacter(root: Object3D, fxOf?: (matName: string) => FxSpec | null): ToonFx {
  const fx: ToonFx = {
    flash: { value: 0 }, tint: { value: new Color(0, 0, 0) }, tintAmt: { value: 0 },
    rim: { value: new Color(1, 0.97, 0.9) }, rimAmt: { value: 0.32 }, fade: { value: 1 },
  };
  const { emissive, opacity } = charNodes();
  const made = new Map<Material, Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true; mesh.receiveShadow = false; // self-shadow on toon bodies reads as dirt
    mesh.userData.toon = fx;   // this body's values, read per draw (charfx.ts)
    const conv = (m: Material) => {
      const own = !!m.userData.ownCopy || !!m.userData.avatarDye;
      const hit = made.get(m) ?? (own ? undefined : sharedMats.get(m));
      if (hit) { if (hit.userData.baseTransparent) mesh.renderOrder = 1; return hit; }
      const s = m as MeshStandardMaterial;
      const keep = (t: Material) => { t.userData.toonFx = fx; if (own) t.userData.ownCopy = true; made.set(m, t); if (!own) sharedMats.set(m, t); return t; };
      // flames and smoke: the living effect material (fxmat.ts) instead of the cel body; they cast no shadow
      const spec = fxOf?.(s.name);
      if (spec) { mesh.geometry.computeBoundingBox(); const bb = mesh.geometry.boundingBox!; return keep(fxMaterial(spec, s.name, { lo: bb.min.toArray(), hi: bb.max.toArray() })); }
      const t = new MeshToonNodeMaterial({
        map: s.map ?? null, color: s.color?.clone() ?? new Color(1, 1, 1), gradientMap: toonRamp(),
        transparent: s.transparent, opacity: s.opacity ?? 1, alphaTest: s.alphaTest ?? 0, side: s.side,
      });
      t.name = s.name;
      // both faces in the shadow map: three's shadow draw keeps the back faces of a one-sided material, so a thin one-sided
      // wing (Butterfree's, any membrane) facing the sun cast nothing. Bodies take no shadows, so no acne comes with it
      t.shadowSide = DoubleSide;
      t.userData.baseTransparent = s.transparent;
      if (s.transparent) { t.depthWrite = false; mesh.renderOrder = 1; }
      t.emissiveNode = emissive;
      t.opacityNode = opacity;
      // HOME iris layer: composited over the sclera atlas (hidden while the lids are shut; EyeController drives irisVis).
      // Let's Go eyes get theirs back the same way (gfIris)
      const L = (s.userData.layer1 ?? gfIris(s)) as IrisLayer | undefined;
      // the customiser's dye (src/avatar): its own graph per material (its mask and channel uniforms are the material's)
      const D = s.userData.avatarDye as AvatarDye | undefined;
      if (L && !D) {
        t.colorNode = irisColor(L);
        t.userData.irisMap = L.map;
        t.userData.irisXf = new Vector4(L.xf[0], L.xf[1], L.xf[2], L.xf[3]);
        t.userData.irisAmt = L.amount;
        t.userData.irisVis = { value: 1 };
        t.userData.irisLayout = { under: L.under, solid: !!L.solid };   // which graph (for checks; irisColor keys on it)
      } else if (L && D) {
        const vis = uniform(1);
        const irisUV = uv(L.map.channel).mul(vec2(L.xf[0], L.xf[1])).add(vec2(L.xf[2], L.xf[3]));
        const l1 = texture(L.map, irisUV);
        const base = materialColor as unknown as Node<'vec4'>;
        const sheet = dyeSheet(base.rgb, D);
        // the grey iris layer takes the eye colour through its own mask (iris ring only: pupil and highlight stay)
        let iris = l1.rgb;
        if (D.iris) { const im = texture(D.iris.mask, irisUV); D.irisMaskNode = im as unknown as { value: Texture }; iris = mix(l1.rgb, dyeHSV(rgb2hsv(l1.rgb), D.iris.ref, D.target[2]), im.b); }
        const layered = L.under ? mix(iris, sheet, base.a) : mix(sheet, iris, l1.a.mul(L.amount));
        t.colorNode = vec4(mix(sheet, layered, vis), L.solid ? float(1) : base.a);
        t.userData.irisVis = vis;
        t.userData.irisNode = l1;   // its .value swaps the iris texture in place (an eye colour change compiles nothing)
      } else if (D) { const mc = materialColor as unknown as Node<'vec4'>; t.colorNode = vec4(dyeSheet(mc.rgb, D), mc.a); }
      if (D) t.userData.avatarDye = D;
      return keep(t);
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
    // A faded body (the swap-in blink, the faint, your see-through Pokemon) is see-through all the way:
    // - a cutout (the SV bodies models.ts turns from blended to alpha-tested at 0.5) tested the faded alpha: at 0.45 every fragment
    //   failed and only the ink hull was left, a near-black silhouette strobing through each blink (Onix, Alakazam, Rapidash and
    //   29 more SV bodies). Its holes (alpha 0) still go at 0.1;
    // - no ink hull under it (as trainer.ts does for its near-lens fade): three's outline pass draws the opaque hull right before
    //   the mesh, under the blended body;
    // - front faces only: a double-sided body (cull-off .mat parts) showed its own inside through itself
    if (t.alphaTest > 0.1) t.alphaTest = 0.1;
    (t as Material & { isMeshToonNodeMaterial?: boolean }).isMeshToonNodeMaterial = false;
    if (t.side === DoubleSide) t.side = FrontSide;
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

/** Free the cel material (and its blended twin) every copy of a body shared for source material `src` (models.ts, when a
 *  species leaves its cache with no copy out). Its textures are the source's: the caller frees those. */
export function disposeShared(src: Material) {
  const t = sharedMats.get(src);
  if (!t) return;
  sharedMats.delete(src);
  const tw = twins.get(t);
  if (tw && tw !== t) tw.dispose();
  t.dispose();
}

/** Compile a character's blended twins up front (loading screen), so its first fade doesn't stall. */
export function prepFade(fx: ToonFx) {
  for (const mesh of (fx as FadeFx).meshes ?? []) mesh.userData.fadeMat ??= Array.isArray(mesh.material) ? mesh.material.map(twin) : twin(mesh.material);
}

/** Free the draws three keeps for every mesh under root, before it is thrown away. three drops a mesh's render objects when
 *  its material or geometry is disposed, but the ink passes (renderer.ts toonOutlinePass, the head-cam's) and the shadow map
 *  draw each mesh with a material of their own that is never disposed, and body geometry is the glTF cache's: those render
 *  objects stayed, each on the shared geometry's and materials' listener lists, and kept every body of every past fight
 *  alive with its uniform buffers (the heap grew by every fight). A mesh's own 'dispose' event drops all of them. */
export function releaseDraws(root: Object3D) {
  root.traverse((o) => { if ((o as Mesh).isMesh) (o as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); });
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
