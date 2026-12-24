import type { Renderer } from './engine/renderer';
import { perf } from './engine/perf';
import { Battle3D } from './battle/battle3d';
import { Stage } from './battle/stage';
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
  const st = () => (stage ??= new Stage(R));
  let lineup: Lineup | undefined;
  const api = {
    battle,
    /** the fighters are built and on screen (LoadingScene waits for this before the fight shows) */
    get ready() { return battle.ready; },
    /** ?perf only (engine/perf.ts): p50 / p95 over 300 frames of GPU and frame ms, JS spans, draws, triangles, node builds
     *  (per frame, since GO!, in all), renderer memory and the render scale; null without ?perf */
    get perf() { return perf.report(); },
    /** before a fight (LoadingScene, the title demo): arena + both teams' models */
    load: (cfg: unknown, onProgress?: (f: number) => void) => battle.load(cfg, onProgress),
    /** right after startBattle */
    attach: () => battle.attach(),
    /** drawBattle(dt) */
    draw: (dt: number) => battle.draw(dt),
    /** drawBattleOverlay: crosshair, lock-on, swap wheel */
    overlay: () => battle.overlay(),
    toScreen: (x: number, y: number) => battle.toScreen(x, y),
    preview: (b: Battle, x: number, y: number, w: number, h: number, dt: number) => st().preview(b, x, y, w, h, dt),
    previewToScreen: (x: number, y: number) => st().toScreen(x, y),
    showcase: (id: string, x: number, y: number, w: number, h: number) => st().showcase(id, x, y, w, h),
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
    },
  };
  // the creator's textures go to the GPU as soon as they load, not on the frame that first draws them
  avatarGPU.upload = (t) => R.renderer.initTexture(t);
  window.PRE_UPDATE = (dt) => battle.preUpdate(dt);
  window.R3D = api;
  return api;
}
