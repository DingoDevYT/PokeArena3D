import type { ArenaView } from './arenas/kit';
import { withTimeout } from '../engine/timeout';

export type { ArenaView } from './arenas/kit';
/** the no-network floor a failed build falls back to: in the main bundle, so it never waits on a download itself */
export { buildFallbackArena } from './arenas/kit';

/* Arena selection: the sim's arena (cfg.arena, one of ARENAS in public/ui/world3d.js, generated from src/data/arenas.json by
   tools/make-arena.mjs) names its theme in `id`. Each theme is a module in ./arenas that builds the scenery for that layout:
   it draws the sim's obstacles where they are and keeps the fighting floor readable. Unknown ids fall back to the Grove.
   Every build is detached: Battle3D's arena registry shows one with ArenaView.show (bug-audit B02). */
const THEMES: Record<string, () => Promise<(ar: any) => Promise<ArenaView>>> = {
  grove: () => import('./arenas/grove').then((m) => m.buildGrove),
  shore: () => import('./arenas/shore').then((m) => m.buildShore),
  crater: () => import('./arenas/crater').then((m) => m.buildCrater),
  pass: () => import('./arenas/pass').then((m) => m.buildPass),
  plaza: () => import('./arenas/plaza').then((m) => m.buildPlaza),
  victory: () => import('./arenas/victory').then((m) => m.buildVictory),
  plant: () => import('./arenas/plant').then((m) => m.buildPlant),
  tower: () => import('./arenas/tower').then((m) => m.buildTower),
  ruins: () => import('./arenas/ruins').then((m) => m.buildRuins),
  shrine: () => import('./arenas/shrine').then((m) => m.buildShrine),
};

/** a theme built outside the battle (the adventure's gym grounds, src/adventure/arena-barn.ts), registered by id at run time */
export function addTheme(id: string, build: (ar: any) => Promise<ArenaView>) { THEMES[id] = () => Promise.resolve(build); }

export async function buildArena(ar: any): Promise<ArenaView> {
  // the theme's code is a chunk of its own: a stalled chunk request must not hang the load either
  const build = await withTimeout((THEMES[ar?.id] ?? THEMES.grove)(), 30000, `arena module ${ar?.id}`);
  return build(ar);
}
