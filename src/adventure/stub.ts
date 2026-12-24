import type { Renderer } from '../engine/renderer';
import type { Battle3D } from '../battle/battle3d';
import type { Slice } from './index';

/* The adventure's door into the main bundle (a few lines; the mode itself is a chunk of its own, src/adventure/index.ts, loaded
   the first time it's entered). R3D.adventure.start() enters it; ?adventure in the URL goes straight there instead of the title.
   While the adventure is on screen, PRE_UPDATE is its own (look input, the cursor), not the battle's, which would free the
   cursor every frame it isn't fighting. */

declare const TitleScene: { enter?: () => void };

export function installAdventure(r3d: { battle: Battle3D; adventure?: unknown }, R: Renderer) {
  let game: Slice | null = null, p: Promise<Slice> | null = null;
  const api = {
    /** the loaded mode (null until load() has landed) */
    get game() { return game; },
    /** the chunk, then the world (the world builds once, on the first call) */
    load(): Promise<Slice> {
      return (p ??= import('./index').then((m) => { game = m.createAdventure(R, r3d.battle); return game; }).catch((e) => { p = null; throw e; }));
    },
    /** enter the adventure's title */
    start() { const s = window.AdventureScene; if (s) setScene(s); else console.warn('[adventure] public/ui/adventure.js is not loaded'); },
  };
  r3d.adventure = api;
  const prev = window.PRE_UPDATE;
  window.PRE_UPDATE = (dt) => {
    const g = game;
    if (g && typeof SCENE !== 'undefined' && SCENE === window.AdventureScene && !g.away) g.preUpdate(dt);
    else prev?.(dt);
  };
  // ?adventure: the boot's title goes straight on to the adventure (its demo bout never starts loading)
  if (new URLSearchParams(location.search).has('adventure') && window.AdventureScene) {
    try {
      const e0 = TitleScene.enter;
      TitleScene.enter = function () { TitleScene.enter = e0; setScene(window.AdventureScene); };
    } catch (e) { console.warn('[adventure] ?adventure', e); }
  }
  return api;
}
