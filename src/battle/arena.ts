import type { Scene } from 'three/webgpu';
import type { ArenaView } from './arenas/kit';

export type { ArenaView } from './arenas/kit';

/* Arena selection: the sim's arena (cfg.arena, one of ARENAS in public/ui/world3d.js, generated from src/data/arenas.json by
   tools/make-arena.mjs) names its theme in `id`. Each theme is a module in ./arenas that builds the scenery for that layout:
   it draws the sim's obstacles where they are and keeps the fighting floor readable. Unknown ids fall back to the Grove. */
const THEMES: Record<string, () => Promise<(scene: Scene, ar: any) => Promise<ArenaView>>> = {
  grove: () => import('./arenas/grove').then((m) => m.buildGrove),
  shore: () => import('./arenas/shore').then((m) => m.buildShore),
  crater: () => import('./arenas/crater').then((m) => m.buildCrater),
  pass: () => import('./arenas/pass').then((m) => m.buildPass),
  plaza: () => import('./arenas/plaza').then((m) => m.buildPlaza),
  victory: () => import('./arenas/victory').then((m) => m.buildVictory),
  plant: () => import('./arenas/plant').then((m) => m.buildPlant),
  tower: () => import('./arenas/tower').then((m) => m.buildTower),
};

export async function buildArena(scene: Scene, ar: any): Promise<ArenaView> {
  const build = await (THEMES[ar?.id] ?? THEMES.grove)();
  return build(scene, ar);
}
