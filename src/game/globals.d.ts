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
  };
  type Battle = {
    me?: number; guest: boolean; arena: any; time: number; hitstop: number; over: boolean; winner: number; paused: boolean; pausedBy?: number;
    endT: number; choose: any; field: { weather: string; weatherT: number; terrain: string; terrainT: number; hail?: boolean };
    sides: Side[]; proj: any[]; gusts: any[]; areas: any[]; beams: any[]; marks: any[]; hazards: any[]; traps: any[]; waves: any[];
    sweeps: any[]; soakT: number; timers: any[]; fx: any[]; decals: any[]; floats: any[]; callouts: any[];
    rocks: any[]; puddles: any[]; grass: any[]; cam: { x: number; y: number; z: number; shake: number; punch: number };
    impact: any; flashT?: number; flashCol?: string; mega: any; demo?: boolean;
  };
  let B: Battle | null;
  const DEX: any, SPRITES: any, VFX: any, MOVE_BEHAVIOUR: any, MOVE_SFX: any, NETSYNC: any;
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
  let SCENE: any;
  const ARENAS: any[], TRAINERS: any[];
  function text(s: string, x: number, y: number, size?: number, color?: string, align?: string, stroke?: string | null, font?: string): void;
  function drawWheel3D(s: Side): void;
  interface Window { BODY3D?: Record<string, number>; MEGA_MODELS?: Set<string>; R3D?: unknown; PRE_UPDATE?: (dt: number) => void; BOOT?: () => void }
}
