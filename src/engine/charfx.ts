import { Color, type Material, type Object3D } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { ToonFx } from './toon';

/* The per-character values the battle drives (toon.ts ToonFx: flash, tint, rim, fade) as ONE set of shared uniform nodes,
   filled per draw from the drawn mesh's own set (mesh.userData.toon, which toonifyCharacter puts on every mesh of a body),
   else from its material's (userData.toonFx: the avatar's pooled materials, whose meshes are made after toonifying).
   three keys a shader on its nodes' ids, so the old per-copy uniform nodes gave every copy of every body its own shaders:
   ~800 node builds at each fight start, Rematch included (perf-audit P3). With these, every body material is the same
   graph: a copy builds nothing a copy before it (or another species with the same material layout) has built. */
export type DrawFrame = { object?: Object3D | null; material?: Material | null };
const fxOf = (f: DrawFrame) => (f.object?.userData.toon ?? f.material?.userData.toonFx) as ToonFx | undefined;
const BLACK = new Color(0, 0, 0), RIM = new Color(1, 0.97, 0.9);

export const CHAR = {
  flash: uniform(0).onObjectUpdate((f) => fxOf(f)?.flash.value ?? 0),
  tint: uniform(new Color(0, 0, 0)).onObjectUpdate((f) => fxOf(f)?.tint.value ?? BLACK),
  tintAmt: uniform(0).onObjectUpdate((f) => fxOf(f)?.tintAmt.value ?? 0),
  rim: uniform(new Color(1, 0.97, 0.9)).onObjectUpdate((f) => fxOf(f)?.rim.value ?? RIM),
  rimAmt: uniform(0.32).onObjectUpdate((f) => fxOf(f)?.rimAmt.value ?? 0.32),
  fade: uniform(1).onObjectUpdate((f) => fxOf(f)?.fade.value ?? 1),
};

/** what the drawn material holds under userData[key] (a { value } holder unwrapped), else def: for shared uniform nodes that
 *  carry per-material values (the iris layer's transform, a flame's colours) */
export function matValue<T>(f: DrawFrame, key: string, def: T): T {
  const v = f.material?.userData[key] as T | { value: T } | undefined;
  return v === undefined || v === null ? def : typeof v === 'object' && 'value' in (v as object) ? (v as { value: T }).value : (v as T);
}
