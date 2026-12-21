import { CustomBlending, DoubleSide, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3, type Material } from 'three/webgpu';
import { abs, attribute, cameraPosition, dot, float, mix, mx_noise_float, normalWorld, normalize, positionWorld, sin, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl';
import fxColors from '../data/fx-colors.json';
import type { ToonFx } from './toon';

/* Living effect materials. Game Freak's flames and smoke (Charizard's tail, Ponyta's mane, Magmar, Moltres, the Torchic and
   Chimchar lines, Gastly's gas, Torkoal's smoke...) are a blend shader: two noise textures scrolling through a mask, lerping a
   body colour into a hot core. The rips kept the mesh and, at best, the two colours (src/data/fx-colors.json from the raw
   HOME materials; tools/fx-colors.mjs) - not the noise textures or the scroll curves - so they sat as static coloured lumps.
   This redraws them: world-space noise rising through the shape (so a running Pokemon's flame trails), hot core to coloured
   edge by the species' own colours, a flicker, wispy see-through edges on the outer shell, and glow (unlit, over 1: the
   bloom picks it up). Smoke and gas drift slower and don't glow. No ink outline, no shadow, like real fire. */

export type FxKind = 'fire' | 'fireShell' | 'smoke';
export interface FxSpec { kind: FxKind; base: number[]; layer: number[] }

const TABLE = fxColors as Record<string, Record<string, { base: number[]; layer: number[] }>>;
const FIRE = { base: [1, 0.3, 0.06], layer: [1, 0.82, 0.22] }, SMOKE = { base: [0.5, 0.45, 0.55], layer: [0.32, 0.28, 0.36] };

/** The effect a material draws, from its name (HOME FireCore / FireMask / SmokeCore, SV fire_a_00 / smoke, Pokemon-3D-api
 *  ...Fire...), with its species' colours where the raw data has them. null: an ordinary material. */
export function fxFor(dex: string, matName: string): FxSpec | null {
  const n = matName.replace(/^pm\d+_\d+_\d+-/, '');
  const kind: FxKind | null = /FireMask/i.test(n) ? 'fireShell'
    : /FireCore|^fire_[a-z]_?\d*$|FireSten|HihidarumaFire/i.test(n) ? 'fire'
    : /Smoke(Core|Mask)|^smoke$/i.test(n) ? 'smoke' : null;
  if (!kind) return null;
  const tab = TABLE[dex] ?? TABLE[dex.slice(0, 3)];
  const key = n.replace(/Vco$/, ''), core = key.replace('Mask', 'Core');
  const c = tab?.[key] ?? tab?.[core] ?? tab?.[core.replace(/\d+$/, '')] ?? (tab && Object.values(tab)[0]) ?? (kind === 'smoke' ? SMOKE : FIRE);
  return { kind, base: c.base, layer: c.layer };
}

const premul = (m: MeshBasicNodeMaterial) => { m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor; return m; };

/** The effect material for one character's copy (shares its flash / fade uniforms). `box`: the flame mesh's bind-pose
 *  bounds (Game Freak models flames upright in their own space, about -1..1 tall): the shading runs along that height. */
export function fxMaterial(spec: FxSpec, fx: ToonFx, name: string, box?: { lo: number[]; hi: number[] }): Material {
  const fire = spec.kind !== 'smoke', shell = spec.kind === 'fireShell';
  const m = premul(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false }));
  m.name = name;
  const base = uniform(new Vector3(...spec.base)), layer = uniform(new Vector3(...spec.layer));
  const lo = box?.lo ?? [-1, -1, -1], hi = box?.hi ?? [1, 1, 1], size = Math.max(1e-3, hi[1] - lo[1]);
  // in the flame's own (bind-pose) space: h runs 0 at its root to 1 at its tip, the noise rises along it
  const lp = attribute('position', 'vec3');
  const h = lp.y.sub(lo[1]).div(size).clamp(0, 1);
  const q = lp.div(size);
  const sp = fire ? 1 : 0.25;
  const n1 = mx_noise_float(q.mul(vec3(2.4, 1.5, 2.4)).sub(vec3(0, time.mul(1.3 * sp), 0)));
  const n2 = mx_noise_float(q.mul(5).sub(vec3(time.mul(0.35 * sp), time.mul(2.6 * sp), time.mul(-0.2 * sp))));
  // contrast: raw noise hovers near 0; stretched to use the whole 0..1 range
  const n = n1.mul(0.65).add(n2.mul(0.35)).mul(1.5).add(0.5).clamp(0, 1);
  const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(normalWorld);
  const fres = float(1).sub(abs(dot(N, V)));
  const flicker = float(0.88).add(sin(time.mul(23).add(n.mul(6))).mul(0.12));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let col: any, a: any; // TSL nodes (their typings are too narrow across the branches)
  if (spec.kind === 'fire') {          // the core: white-hot at the root, the hot colour up it, the tip eaten away
    col = mix(vec3(1.3, 1.22, 1.0), vec3(layer).mul(1.2), smoothstep(0.0, 0.7, h.add(n.mul(0.25)))).mul(flicker);
    a = smoothstep(1.0, 0.62, h.add(n.mul(0.4))).mul(smoothstep(1.0, 0.82, fres.add(n.mul(0.1))));   // edge fade kept light: low-poly manes are flat-shaded
  } else if (shell) {                  // the shell: the hot colour into the body colour going up, broken into tongues
    col = mix(vec3(layer).mul(1.15), vec3(base).mul(1.2), smoothstep(0.0, 0.45, h.mul(0.9).add(n.mul(0.3)))).mul(flicker);
    a = smoothstep(0.98, 0.42, h.add(n.mul(0.55))).mul(smoothstep(1.0, 0.75, fres.add(n.mul(0.15)))).mul(0.92);
  } else {                             // smoke / gas: drifting, soft, unlit
    col = mix(vec3(layer), vec3(base), n);
    a = smoothstep(1.0, 0.3, h.mul(0.8).add(n.mul(0.5))).mul(smoothstep(1.0, 0.5, fres)).mul(0.8);
  }
  col = mix(col, vec3(1, 1, 1), float(fx.flash as never));
  const alpha = a.mul(fx.fade);
  m.colorNode = vec4(col.mul(alpha), alpha);
  m.userData.fx = spec.kind;
  return m;
}