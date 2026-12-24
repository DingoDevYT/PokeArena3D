// The PokeArena sim is a set of classic scripts (public/sim/*.js) sharing global bindings. Modules read them directly
// (top-level let/const of classic scripts live in the global lexical scope, which module code resolves through).
/* eslint-disable @typescript-eslint/no-explicit-any */
export {};
declare global {
  type Ent = {
    x: number; y: number; z: number; vx: number; vy: number; kx: number; ky: number; px?: number; py?: number;
    face: number; aimX: number; aimY: number; aimPitch?: number; aimIdle: number; anim: string; animT: number; animOnce: boolean;
    act: any; lock: number; stun: number; iframes: number; flash: number; dodge: any; dash: any; hidden: number; protect: number;
    hurtT: number; enterT: number; laser: any; flying?: boolean; flyT0?: number; landT?: number; hopT?: number;
    /** terrain arenas: height (px) of the ground it stands on (z is the lift above it); gv: its fall speed */
    gz?: number; gv?: number;
  };
  type Mon = {
    set: any; sp: any; level: number; nature: string; ability: string; item: string; moves: any[]; cds: number[];
    status: string; statusT: number; stages: Record<string, number>; vol: any; fainted: boolean; megaed?: boolean; maxHp: number; hp: number; stats: any;
  };
  type Side = {
    idx: number; name: string; cpu: boolean; remote: boolean; tier: string; team: Mon[]; cur: number; ent: Ent;
    swapCd: number; dodgeCd: number; freeSwap?: number; wheel: any; intent: any; avatar?: string; screens: Record<string, number>; koT: number;
    script?: (s: Side, dt: number) => void; buffer?: any; choice: number;
    /** a dodge pressed during hitstop, kept up to 0.25 s for the first live frame (tools/sim-juice.mjs) */
    dodgeBuf?: number;
  };
  type Battle = {
    me?: number; guest: boolean; arena: any; time: number; hitstop: number; over: boolean; winner: number; paused: boolean; pausedBy?: number;
    endT: number; choose: any; field: { weather: string; weatherT: number; terrain: string; terrainT: number; hail?: boolean };
    sides: Side[]; proj: any[]; gusts: any[]; areas: any[]; beams: any[]; marks: any[]; hazards: any[]; traps: any[]; waves: any[];
    sweeps: any[]; soakT: number; timers: any[]; fx: any[]; decals: any[]; floats: any[]; callouts: any[];
    rocks: any[]; puddles: any[]; grass: any[]; cam: { x: number; y: number; z: number; shake: number; punch: number };
    impact: any; flashT?: number; flashCol?: string; mega: any; demo?: boolean;
    /** the title's matchup splash has the screen: the demo bout's camera is the high aerial (camera.aerial, visual-front §3d.4) */
    demoAerial?: boolean;
    /** 3, 2, 1 (seconds left: the sim holds still), then GO! for goT seconds while the fight already runs (battle.js) */
    countdown?: number; goT?: number;
    /** the juice log (tools/sim-juice.mjs; synced to guests): the last 12 events { k: 'hit' | 'dodge' | 'dodgeStart' | 'fire' |
     *  'clash' | 'clashWin', n, ... }, n counting up per battle (src/battle/juice.ts JuiceEvent has each kind's fields); jn:
     *  the last n written */
    jx?: { k: string; n: number; [field: string]: unknown }[]; jn?: number;
    /** the side whose big move set the screen flash, -1 for any other flash */
    flashBy?: number;
    /** the KO that emptied a team (tools/sim-juice.mjs, synced to guests): side, seconds since (the sim holds 1.0 s, then B.over
     *  comes 0.6 s later; it counts on through the results), both: the other side's last Pokemon fell in the same exchange */
    ko?: { side: number; t: number; both?: number } | null;
  };
  let B: Battle | null;
  const DEX: any, SPRITES: any, VFX: any, MOVE_BEHAVIOUR: any, MOVE_SFX: any, NETSYNC: any, NET: any;
  const AUDIO: any, INPUT: any, KEYS: Record<string, boolean>, MOUSE: any, STORE: { get<T>(k: string, d: T): T; set(k: string, v: unknown): void };
  const TYPE_COLOR: Record<string, string>, TUNE: any, SS: number, LASERS: Record<string, any>;
  let AIM_WORLD: { x: number; y: number };
  function startBattle(cfg: any): Battle;
  function updateBattle(dt: number): void;
  function activeMon(s: Side): Mon;
  /** battle.js: the Mega species this mon can evolve into right now (stone / move held, model baked), or null */
  function megaTarget(m: Mon): { id: string } | null;
  function spriteKey(m: Mon): string;
  function bodyRadius(key: string): number;
  function hurtRadius(s: Side): number;
  function archetype(move: any): string;
  function behaviour(move: any): any;
  function flowPts(b: any): { pts: { x: number; y: number; h?: number }[]; ang: number[] };
  /** battle.js 3D lasers: distance along the beam to where it passes through the foe's body, or -1 */
  function laserTouch(b: any, foe: Side): number;
  function confirmChoose(): void;
  function doSwap(side: Side, idx: number, free?: boolean): boolean;
  function canUse(side: Side, slot: number): boolean;
  function cooldownFor(move: any, m: Mon, foe?: Mon): number;
  function waveBow(w: any, u: number): number;
  function inSweepGap(w: any, p: number): boolean;
  function moveSpeed(m: Mon, s: Side): number;
  function grounded(m: Mon): boolean;
  function wheelOpts(s: Side): number[];
  function toId(s: string): string;
  function makeMon(set: any): Mon;
  function legalMoves(sp: any): string[];
  function calcStats(sp: any, L: number, nat: string): any;
  function hpScale(L: number): number;
  function meIdx(): number;
  /** battle.js: how many of a side's Pokemon are still standing */
  function remaining(s: Side): number;
  function rayLen(x: number, y: number, ax: number, ay: number, max: number): number;
  /** battle.js 3D terrain (tools/sim-terrain.mjs): ground height (px) at a sim point, 0 on flat arenas; cliff face there? */
  function groundAt(x: number, y: number): number;
  function blockedAt(x: number, y: number): boolean;
  function fxColor(move: any): string;
  function effWeather(): string;
  // the original UI (public/ui/*.js)
  let ctx: CanvasRenderingContext2D;
  let VW: number, VH: number;
  let dtS: number;
  /** core.js frame(t): the timestamp of the frame running now (requestAnimationFrame's, or a test harness's) */
  let lastT: number;
  let SCENE: any;
  const ARENAS: any[], TRAINERS: any[];
  function text(s: string, x: number, y: number, size?: number, color?: string, align?: string, stroke?: string | null, font?: string): void;
  function drawWheel3D(s: Side): void;
  interface Window {
    BODY3D?: Record<string, number>; MEGA_MODELS?: Set<string>; R3D?: unknown; PRE_UPDATE?: (dt: number) => void; BOOT?: () => void;
    /** za-theme.js design tokens (docs/ui/VISUAL-PLAN.md §1): read with literal fallbacks, the theme may not define them all */
    ZA?: {
      calm?: boolean; accent?: string; hudSlab?: string; foe?: string; crossOn?: string; fB?: (px: number) => string; fD?: (px: number) => string; fBR?: (px: number) => string;
      hpR?: string; gold?: string; dmg?: { superEff?: string; crit?: string };
      /** idle loop 0..1..0 over `period` seconds (§1.7) */
      breathe?: (t: number, period: number) => number;
    };
    /** battle3d.ts overlay(): the camera is locked on the foe (the HUD outlines the foe's HP bar) */
    ZA_LOCK?: boolean;
    /** za-theme.js icon set: draw(ctx, name, centre x, centre y, size, colour, alpha) */
    ZA_ICONS?: { draw(g: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, col?: string, alpha?: number): boolean };
    /** za-theme.js HUD fade, 0 (gone: paused, results) .. 1; battle3d.ts holds the paused frame at 0 */
    ZA_HUDK?: number;
    /** player options (za-theme.js K2 builds it from STORE 'opts'; docs/improve/PLAN.md K2 item 15). Lane 3D reads each key
     *  with its default through src/game/input.ts opts() / optNum() (STORE 'opts' itself until K2 lands); an odd stored value
     *  falls back to the default. The keys G1 reads:
     *  - fov: the battle camera's field of view, degrees, 50-80 (62);
     *  - camZoom: the camera distance, 0.7 (near) .. 1.6 (far) (1); the mouse wheel and the pad's D-pad up / down change it, saved
     *    0.6 s after the last change;
     *  - stickSens: right-stick look speed, 0.2-3 (unset: the saved look sensitivity, STORE 'sens' 0.2-3, 1, LOOK.setSens,
     *    which the mouse keeps);
     *  - lockMode: 'toggle' (Tab / middle mouse / R3 switch lock-on) or 'hold' (locked while one is held) ('toggle');
     *  - shake: camera motion from hits, 0..1 (1 = 100%; a value over 1 is read on game-feel §3.3's 0-10 scale): scales the
     *    trauma shake, the kicks and the FOV punches. prefers-reduced-motion (ZA.calm) turns all of them off;
     *  - flash: 'full' | 'reduced' | 'off' ('full'; 'reduced' under prefers-reduced-motion): reduced = every impact frame Lite
     *    and every flash at half strength; off = no impact frames, speed lines or flashes (the low-HP vignette stays). Under
     *    both the low-HP vignette holds steady instead of swelling with the heartbeat;
     *  - rumble: pad rumble on / off (true). */
    OPTS?: {
      fov?: number; camZoom?: number; stickSens?: number; lockMode?: 'toggle' | 'hold'; shake?: number; flash?: 'full' | 'reduced' | 'off';
      rumble?: boolean; hudScale?: number; intro?: 'full' | 'off'; lights?: number; gfx?: string; fps?: boolean; muteBg?: boolean;
    };
    /** za-theme.js K2: read / write one option (zaSetOpt validates it, saves STORE 'opts' and announces the change) */
    zaOpt?: (k: string) => unknown;
    zaSetOpt?: (k: string, v: unknown) => void;
    /** battle3d.ts (G2): how far a cinematic has the screen, 0..1 (the intro, the final KO): za-theme.js hides the HUD over 0.5 */
    ZA_CINE?: number;
    /** za-theme.js results (docs/ui/visual-endcaps.md §4d.9): where the winner shot should put the winner, screen NDC of its
     *  box centre and its wanted height (a fraction of VH); null or unset keeps it centred */
    ZA_FRAME_WIN?: { nx: number; ny: number; h: number } | null;
  }
}
