import { warmPipelines, type Renderer } from './engine/renderer';
import { perf } from './engine/perf';
import { opts } from './game/input';
import { Battle3D } from './battle/battle3d';
import { STAGE, Stage } from './battle/stage';
import { Lineup } from './battle/lineup';
import { TRAINER_LIST } from './battle/trainer';
import { avatarGPU, avatarIndex, loadAvatarIndex, thumbURL } from './avatar/index';
import { cleanLook, lookKey, randomLook, resolveLook, tryPick } from './avatar/look';
import type { Look, Slot } from './avatar/types';

/* window.R3D: what the original PokeArena UI (public/ui/*.js, patched by tools/import-ui.mjs) calls to show its battle
   in 3D. The 2D game's scenes, menus, HUD and online code run unchanged on the overlay canvas above this one. */
export function createR3D(R: Renderer) {
  const battle = new Battle3D(R);
  let stage: Stage | undefined;
  // the menus' studio draws through the battle's post chain (perf P17)
  const st = () => (stage ??= new Stage(battle.view));
  let lineup: Lineup | undefined;
  const api = {
    battle,
    /** the menus' studio (stage.ts), once something has used it */
    get stage() { return stage; },
    /** the fighters are built and on screen (LoadingScene waits for this before the fight shows) */
    get ready() { return battle.ready; },
    /** ?perf only (engine/perf.ts): p50 / p95 over 300 frames of GPU and frame ms, JS spans, draws, triangles, node builds
     *  (per frame, since GO!, in all), renderer memory and the render scale; null without ?perf */
    get perf() { return perf.report(); },
    /** Settings > Graphics: 'auto' | 'performance' | 'quality' (renderer.ts PRESETS); returns the preset now on. Read from
     *  OPTS.gfx at boot and on every zaSetOpt('gfx', ...) */
    setQuality: (q: string) => R.setQuality(q),
    get quality() { return R.quality; },
    /** Settings > Show FPS: frames per second over the last second of battle (renderer.ts autoScale); 0 before one is drawn */
    get fps() { return Math.round(R.fps); },
    /** before a fight (LoadingScene, the title demo): arena + both teams' models. The menus' studio lets its models go. */
    load: (cfg: unknown, onProgress?: (f: number) => void) => { stage?.release(); return battle.load(cfg, onProgress); },
    /** Battle Setup's chosen arena (za-theme zaSetupPrefetch): load(cfg) ahead of FIGHT!, whose own load() makes it stale;
     *  what it finished stays warm. No intro armed, no cries held, the menus' studio left be */
    prefetch: (cfg: unknown) => battle.load(cfg, undefined, true),
    /** a warm-up draw behind an opaque screen (za-theme zaProfileAhead: the Profile's trainer while the main menu is up): `draw`
     *  runs now, on a fresh node frame, and every pipeline it asks for compiles side by side in the GPU process (renderer.ts
     *  warmPipelines) instead of one by one on the first visit's frame. Settles when they are ready */
    warm: (draw: () => void) => {
      (R.renderer as unknown as { _nodes?: { nodeFrame?: { update(): void } } })._nodes?.nodeFrame?.update();
      return warmPipelines(R.renderer, draw);
    },
    /** right after startBattle */
    attach: () => battle.attach(),
    /** drawBattle(dt) */
    draw: (dt: number) => battle.draw(dt),
    /** drawBattleOverlay: crosshair, lock-on, swap wheel */
    overlay: () => battle.overlay(),
    /** the HUD's readability seats (za-theme zaHudSeat, premium E2): the arena's seat strength (0.34 by default, more on pale
     *  ground, less on dark; undefined with no fight on screen) and the flash / impact frame on screen now, 0..1 */
    get hudSeat() { return battle.hudSeat; },
    get flashK() { return battle.flash01; },
    toScreen: (x: number, y: number) => battle.toScreen(x, y),
    preview: (b: Battle, x: number, y: number, w: number, h: number, dt: number) => st().preview(b, x, y, w, h, dt),
    previewToScreen: (x: number, y: number) => st().toScreen(x, y),
    /** the team editor's Pokemon on a turntable in the rect, on its type's pastel (VISUAL-PLAN S1), framed at x1.3 itself */
    showcase: (id: string, x: number, y: number, w: number, h: number, type?: string) => st().showcase(id, x, y, w, h, type || 'Normal'),
    /** the stage frames the showcase at x1.3 (za-theme's zaShowcase passes its rect unchanged when this is >= 1.3) */
    showcaseFit: 1.3,
    /** reduced motion for the stage's push-in: the theme's ZA.calm unless set (null puts it back) */
    get calm() { return STAGE.calm ?? !!window.ZA?.calm; },
    set calm(v: boolean | null) { STAGE.calm = v; },
    /** a one-shot clip on the turntable trainer (the creator's Choose: 'yes'); the selected pose comes back after it */
    trainerReact: (clip: string) => stage?.trainerReact(clip) ?? false,
    /** battle setup's team tiles: a live head-cam of species id in the rect (false while it loads) */
    headcam: (id: string, type: string, x: number, y: number, w: number, h: number, radius: number, mirror = false) => (lineup ??= new Lineup(R)).draw(id, type, x, y, w, h, radius, mirror),
    /** the 3D trainers (trainer.ts): their list, and one on a turntable in the rect playing clip (false while it loads) */
    trainers: TRAINER_LIST,
    trainer: (id: string, x: number, y: number, w: number, h: number, clip = '') => st().trainer(id, x, y, w, h, clip),
    /** the trainer creator (Profile): the catalogue, the picking rules (look.ts) and the player's own trainer on the
     *  turntable. index() is null until the catalogue has loaded (the first call starts it). */
    avatar: {
      index: () => { if (!avatarIndex()) void loadAvatarIndex().catch((e) => console.warn('[avatar]', e)); return avatarIndex(); },
      pick: (look: Look, slot: Slot, id: string | null) => tryPick(look, avatarIndex()!, slot, id),
      random: (seed?: number) => randomLook(avatarIndex()!, seed),
      resolve: (raw: unknown, prefer?: Slot) => resolveLook(cleanLook(raw), avatarIndex()!, prefer),
      key: (look: Look) => lookKey(look),
      thumb: (id: string) => thumbURL(id),
      show: (look: Look, x: number, y: number, w: number, h: number, clip = '', yaw = 0) => st().avatar(look, x, y, w, h, clip, yaw),
      /** your trainer's portrait (stage.ts bust): a promise of a square canvas once the turntable body wears look, else null.
       *  Call it before the frame's show() */
      bust: (look: Look, px?: number) => stage?.bust(look, px) ?? null,
    },
  };
  // the graphics preset the player chose (OPTS.gfx), now and whenever it changes
  R.setQuality(String(opts().gfx ?? 'auto'));
  addEventListener('za-opt', (e) => { const d = (e as CustomEvent<{ k: string; v: unknown }>).detail; if (d?.k === 'gfx') R.setQuality(String(d.v)); });
  // the creator's textures go to the GPU as soon as they load, not on the frame that first draws them
  avatarGPU.upload = (t) => R.renderer.initTexture(t);
  window.PRE_UPDATE = (dt) => battle.preUpdate(dt);
  window.R3D = api;
  return api;
}
