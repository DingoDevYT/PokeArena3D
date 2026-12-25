import { Color, CustomBlending, Group, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, Quaternion, Vector3, type Camera, type Scene } from 'three/webgpu';
import { Fn, If, abs, atan, float, fract, length, mx_noise_float, sin, smoothstep, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { MODE, Particles, SH } from './particles';
import { BEAM_LIFT, PX, SHOT_LIFT, wx, wz } from '../game/coords';
import { groundY } from './terrain';
import type { MonView } from './mon';
import type { View } from '../engine/renderer';
import { DUST, DUST_DARK, GREY, Kit, ROCK, SMOKE_DARK, axesAcross } from './fx/kit';
import { OV } from './fx/orbs';
import { LS, LaserRig, SweepRig, WM, WN, WS, WaveRig } from './fx/beams';
import { WeatherField } from './fx/weather';
import { MegaCine } from './fx/mega';
import { BLACK, PAL, WHITE, cssRGB, cueType, nearestType, palOf, rgb, type Pal, type RGB } from './fx/style';
import { TIERS, latestHit, type JuiceEvent } from './juice';
import { Pokeballs } from './pokeball';
import { optNum } from '../game/input';
import type { ArenaBreak } from './arenas/kit';

/** G3's effect lights (wow #4): the pool's size from OPTS.lights (4, 2 or 0 = off; read when a fight loads) */
export const lightCount = () => Math.min(4, Math.round(optNum('lights', 4, 0, 8)));
/** how bright a strength-1 effect light is (candela), and the most it may throw on the nearest body (lux at its surface:
 *  a Flamethrower's mouth must not blow out a pale face, Lapras' shell or Snorlax's belly) */
const LIGHT_I = 20, LIGHT_BODY = 4;
/** a presentation sound the 3D layer makes itself (AUDIO.fx: never forwarded online) */
const sfx = (src: string, vol: number, rate = 1) => { try { if (typeof AUDIO !== 'undefined') { const A = AUDIO as unknown as { fx?: (s: string, o: object) => void; play: (s: string, v: number, r: number) => void }; if (A.fx) A.fx(src, { vol, rate }); else A.play(src, vol, rate); } } catch { /* no audio yet */ } };
interface Glow { x: number; y: number; z: number; s: number; c: RGB }
interface FxLight { L: PointLight; k: number; on: boolean }

/* Every effect the sim spawns, in 3D. The sim keeps its effects as plain data on B (projectiles, beams and lasers,
   areas, telegraph marks, traps, hazards, waves, arena sweeps, decals, and one-shot cues in B.fx); each frame this
   reads them and draws them through a handful of instanced batches (fx/quads, fx/orbs) and pooled rigs (fx/beams),
   so the whole layer costs a fixed ~10 draw calls however busy the fight is. Nothing here changes the fight:
   hitboxes are the sim's. Look: toon-banded (edge -> type colour -> white-hot core), crisp silhouettes, every move
   layered as core + glow + trail + impact (+ ground shockwave / decal). */

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

interface St {
  f: number; fresh: boolean; t: number; seed: number; h: number; h1: number; d0: number; w: number;
  e: number; e2: number; e3: number; x: number; y: number; z: number; r: number; kind: number; type: string;
  rig: LaserRig | WaveRig | SweepRig | null; q: Quaternion | null; built: boolean;
  tr: Float32Array | null; trn: number; trt: number;
  feed?: (LaserRig | null)[];
}
const mkSt = (): St => ({ f: 0, fresh: true, t: 0, seed: Math.random(), h: 1, h1: 1, d0: 1, w: 0, e: 0, e2: 0, e3: 0, x: 0, y: 0, z: 0, r: 0.2, kind: 0, type: 'Normal', rig: null, q: null, built: false, tr: null, trn: 0, trt: 0 });

// ---------------------------------------------------------------- beam styles (after the 2D game's beamfx.js)
interface BeamStyle { style: number; core: RGB; main: RGB; edge: RGB; alt: RGB; kMain: number; kCore: number; spill: string; stream: boolean; type: string; mainK: RGB; coreK: RGB }
const bs = (style: number, core: string, main: string, edge: string, alt: string, spill: string, type: string, stream = false, kMain = 1.6, kCore = 2.2): BeamStyle =>
  ({ style, core: rgb(core), main: rgb(main), edge: rgb(edge), alt: rgb(alt), kMain, kCore, spill, stream, type, mainK: rgb(main).map((c) => c * kMain) as RGB, coreK: rgb(core).map((c) => c * kCore) as RGB });
const BEAMS: Record<string, BeamStyle> = {
  water: bs(LS.water, '#f4feff', '#34b6ff', '#1766d8', '#ffffff', 'water', 'Water', true, 1.15, 1.5),
  bubble: bs(LS.water, '#f4feff', '#48c0ff', '#1d70dc', '#ffffff', 'bubble', 'Water', true, 1.15, 1.5),
  fire: bs(LS.fire, '#fffbe8', '#ff7a10', '#c81e0c', '#ffe04a', 'fire', 'Fire', true, 1.0, 1.5),
  dragon: bs(LS.fire, '#f0faff', '#6a5cff', '#3018a0', '#7fc8ff', 'dragon', 'Dragon', true, 1.0, 1.5),
  elec: bs(LS.elec, '#ffffff', '#fff27a', '#f0a000', '#ffffff', 'elec', 'Electric', false, 1.0, 2.0),
  zap: bs(LS.elec, '#ffffff', '#fff27a', '#f0a000', '#ffffff', 'elec', 'Electric', false, 1.1, 2.2),
  ice: bs(LS.ice, '#ffffff', '#a8e4f8', '#3f9fcf', '#ffffff', 'ice', 'Ice', true, 1.0, 1.6),
  aurora: bs(LS.aurora, '#ffffff', '#ffd6f0', '#6bb8ff', '#8dffb0', 'aurora', 'Ice', false, 1.0, 1.6),
  solar: bs(LS.big, '#ffffff', '#d8ff6a', '#5fb83a', '#faffc8', 'big', 'Grass', false, 1.15, 1.9),
  hyper: bs(LS.big, '#ffffff', '#ffd27a', '#f0702e', '#fff3c0', 'big', 'Normal', false, 1.15, 1.9),
  meteor: bs(LS.big, '#ffffff', '#f0d080', '#8a6432', '#fff0c8', 'big', 'Rock', false, 1.1, 1.8),
  frenzy: bs(LS.big, '#f0ffc0', '#6fd84a', '#2a6e26', '#9fe060', 'leaf', 'Grass', false, 1.1, 1.7),
  psy: bs(LS.ringed, '#ffffff', '#ff6aa0', '#b0306a', '#b46cff', 'ringed', 'Psychic', false, 1.15, 1.8),
  signal: bs(LS.ringed, '#ffffff', '#c8dc3a', '#5f6e0e', '#ff6a6a', 'ringed', 'Bug', false, 1.15, 1.8),
  steel: bs(LS.ringed, '#ffffff', '#d4dcf0', '#6e6e8a', '#9fd8ff', 'ringed', 'Steel', false, 1.1, 1.9),
  drain: bs(LS.big, '#f4ffe0', '#9cf060', '#3f9a2a', '#ffffff', 'drain', 'Grass', false, 1.1, 1.7),
  stare: bs(LS.ringed, '#ffffff', '#ff8a7a', '#a02a2a', '#ffe0a0', 'none', 'Normal', false, 1.0, 1.6),
};
const BEAM_MOVES: Record<string, string> = {
  hydropump: 'water', hydrocannon: 'water', watergun: 'water', bubblebeam: 'bubble', flamethrower: 'fire', blastburn: 'fire', dragonbreath: 'dragon', thunderbolt: 'elec',
  discharge: 'elec', chargebeam: 'elec', zapcannon: 'zap', icebeam: 'ice', aurorabeam: 'aurora', solarbeam: 'solar', hyperbeam: 'hyper', frenzyplant: 'frenzy', psybeam: 'psy',
  signalbeam: 'signal', flashcannon: 'steel', steelbeam: 'steel', meteorbeam: 'meteor', mirrorshot: 'steel', powergem: 'meteor', aeroblast: 'hyper', twinbeam: 'psy',
  absorb: 'drain', megadrain: 'drain', gigadrain: 'drain', glare: 'stare', leer: 'stare', scaryface: 'stare', taunt: 'stare', babydolleyes: 'psy', painsplit: 'psy',
};
const BEAM_TYPES: Record<string, string> = { Water: 'water', Fire: 'fire', Dragon: 'dragon', Electric: 'elec', Ice: 'ice', Grass: 'solar', Psychic: 'psy', Bug: 'signal', Steel: 'steel', Rock: 'meteor', Normal: 'hyper' };
const beamStyle = (mv: { id: string; type: string }) => BEAMS[BEAM_MOVES[mv.id] ?? BEAM_TYPES[mv.type] ?? 'hyper'];
/** The colour a move shows in 3D, linear RGB: its beam style's main tone for lasers and beams (Hyper Beam's gold), else its
 *  type's. The juice director's flash and edge glow for a big move take it, so they match what is on screen. */
export function moveColor(id: string): RGB | null {
  const mv = DEX.moves[id] as { id: string; type: string } | undefined;
  if (!mv) return null;
  const arch = archetype(mv);
  return arch === 'laser' || arch === 'beam' ? beamStyle(mv).main : palOf(mv.type).main;
}

// ---------------------------------------------------------------- projectile kinds
const PK = { orb: 0, leaf: 1, star: 2, needle: 3, blade: 4, rock: 5, shard: 6, bubble: 7, boom: 8 } as const;
const PK_MOVES: Record<string, number> = {
  razorleaf: PK.leaf, magicalleaf: PK.leaf, leafstorm: PK.leaf, swift: PK.star, payday: PK.star, pinmissile: PK.needle, twineedle: PK.needle, poisonsting: PK.needle,
  spikecannon: PK.needle, barbbarrage: PK.needle, scaleshot: PK.shard, aircutter: PK.blade, psychocut: PK.blade, ancientpower: PK.rock, rockblast: PK.rock, smackdown: PK.rock,
  iceshard: PK.shard, iciclespear: PK.shard, bubble: PK.bubble, octazooka: PK.orb, sonicboom: PK.boom, vacuumwave: PK.boom,
};
const ORB_V: Record<string, number> = { Fire: OV.fire, Dragon: OV.fire, Water: OV.water, Electric: OV.elec, Ghost: OV.dark, Dark: OV.dark, Poison: OV.goo, Ground: OV.goo };
const projKind = (mv: { id: string; type: string }) => PK_MOVES[mv.id] ?? (mv.type === 'Rock' ? PK.rock : mv.type === 'Ice' ? PK.shard : mv.type === 'Flying' ? PK.blade : PK.orb);

// wave kinds
const SOUND = new Set(['hypervoice', 'round', 'uproar', 'screech', 'sing', 'supersonic', 'roar', 'bugbuzz', 'metalsound', 'disarmingvoice', 'alluringvoice', 'psychicnoise', 'echoedvoice', 'grasswhistle', 'snarl', 'boomburst', 'swagger', 'flatter', 'psywave']);
const waveStyle = (mv: { id: string; type: string }) => SOUND.has(mv.id) ? -1 : mv.type === 'Water' ? WS.water : mv.type === 'Dark' || mv.type === 'Ghost' ? WS.dark : mv.type === 'Ice' ? WS.ice : mv.type === 'Fire' ? WS.fire : mv.type === 'Electric' ? WS.elec : WS.wind;

const PROTECT_COL: Record<string, string> = { kingsshield: '#ffd86a', spikyshield: '#8aff6a', banefulbunker: '#d070ff', burningbulwark: '#ff8a3a', obstruct: '#c070ff', silktrap: '#e0e0a0' };
const ICE_SHELL = rgb('#c8f4ff'), ICE_EDGE = rgb('#4ab8e0');
const SWEEP_COL: Record<string, string> = { water: '#3d9bff', mud: '#8a5a2c', sludge: '#9a3ad8', quake: '#e2bf65', heat: '#ff6a1a' };
const MAXP = 256;
const FEED = 10; // points along a feeder stream
const SWEEP_CUES = ['Puff_White', 'Puff_Brown', 'Bubbles_Purple', 'Rock_Pieces', 'Lava_Plume_Fire'];
const GUST_CUES = ['Petal_Dance_Flower_Pink', 'Petal_Dance_Flower_Yellow', 'Gust_Wind'];
const simFxColor = (type: string) => { try { return (globalThis as unknown as { fxColor: (c: string) => string }).fxColor(TYPE_COLOR[type]); } catch { return 'White'; } };
// sim globals not in globals.d.ts
declare function rayLen(x: number, y: number, dx: number, dy: number, max: number): number;

export class Vfx {
  readonly P: Particles;
  readonly root = new Group();
  readonly K: Kit;
  private views = new Map<object, St>();
  private seen = new WeakSet<object>();
  private frame = 0;
  private warm = 3;
  private lasers: LaserRig[] = [];
  private waves: WaveRig[] = [];
  private sweepRigs: SweepRig[] = [];
  private weatherField: WeatherField;
  private terrain: Mesh;
  private terrainU = { col: uniform(new Color(1, 1, 1)), amt: uniform(0), kind: uniform(0) };
  private lastType: string[] = ['Normal', 'Normal'];
  /** sim sheet cues that only exist to draw something this layer already draws itself (wave / trap / sweep sheets) */
  private mute = new Set<string>();
  private stT = 0;
  // scratch for laser paths
  private X = new Float32Array(MAXP); private Y = new Float32Array(MAXP); private Z = new Float32Array(MAXP); private D = new Float32Array(MAXP); private Rr = new Float32Array(MAXP);
  private tv = new Vector3();
  private fX = new Float32Array(FEED); private fY = new Float32Array(FEED); private fZ = new Float32Array(FEED); private fR = new Float32Array(FEED);
  private tq = new Quaternion();
  /** the Mega Evolution cinematic (fx/mega.ts): battle3d reads its camera shot and arena dim */
  readonly mega: MegaCine;
  /** the Poke Balls (pokeball.ts): the intro's throws, the send-outs and recalls Battle3D directs */
  readonly balls: Pokeballs;
  /** the juice log (B.jx) read so far, for the world's share of the hit feel in status(): its battle and newest record; this
   *  frame's beats per side (a charged shot's release: how charged, its move; a near miss); per side, dodging last frame and
   *  the key its afterimage ribbon's trail lives under (a fresh one each dodge: a guest's ent.dodge is a new object every
   *  snapshot, so it can't be the key) */
  private logB: unknown = null;
  private logN = 0;
  private released: ({ pow: number; mv: string } | null)[] = [null, null];
  private nearMiss = [false, false];
  private dodging = [false, false];
  private dodgeKey: object[] = [{}, {}];
  private dodgeAfter = [0, 0];
  /** the local player's side (Battle3D sets it each frame; -1 CPU vs CPU and the title demo): a near miss rings only its feet */
  me = -1;
  /** the theme's accent (VISUAL-PLAN §1.2), linear RGB, re-read when the token changes */
  private accS = '';
  private acc: RGB = rgb('#1fd9ff');
  /** G3: the effect lights, a fixed pool (made before the warm-up compile; only their intensity ever changes mid-fight), and
   *  this frame's glowing things that want one */
  private lights: FxLight[] = [];
  private glows: Glow[] = Array.from({ length: 32 }, () => ({ x: 0, y: 0, z: 0, s: 0, c: WHITE }));
  private nGlow = 0;
  /** camera trauma the world added this frame (slams, landings, shatters): Battle3D hands it to the juice director */
  trauma = 0;
  /** this frame's tier-4 hits and KOs (world x, z; 1 for a KO): Battle3D lets the arena react to them */
  readonly bigHits: { x: number; z: number; s: number }[] = [];
  /** per side: weight (game-feel 4.17) - last position (sim px), measured speed, skid timer, airborne peak, landing marker, slam cooldown */
  private wt = [0, 1].map(() => ({ x: 0, y: 0, sp: 0, skid: 0, peak: 0, land: 0, slam: 0, b: null as unknown }));

  constructor(private scene: Scene, private mons: MonView[], private view: View) {
    this.root.name = 'vfx';
    scene.add(this.root);
    this.setLights(lightCount());
    this.K = new Kit(this.root);
    this.P = this.K.P;
    for (let i = 0; i < 12; i++) this.lasers.push(new LaserRig(this.root)); // beams + the feeder streams of multi-cannon lasers
    for (let i = 0; i < 3; i++) this.waves.push(new WaveRig(this.root));
    for (let i = 0; i < 2; i++) this.sweepRigs.push(new SweepRig(this.root));
    this.weatherField = new WeatherField(this.root);
    this.mega = new MegaCine(this.root);
    this.balls = new Pokeballs(this.root, this.K);
    this.terrain = this.buildTerrain();
  }

  // ================================================================ frame
  update(dt: number, b: Battle, cam: Camera) {
    const f = ++this.frame, P = this.P;
    // hit-stop: the world freezes, effects go to slow motion with it
    // ...except a Mega Evolution, which freezes the fight to play its own show in real time
    const fdt = b.mega ? dt : b.hitstop > 0 ? dt * 0.25 : dt;
    P.begin(cam);
    this.nGlow = 0; this.bigHits.length = 0;
    for (let i = 0; i < b.sides.length; i++) { const e = b.sides[i].ent, mv = e.act?.move ?? e.dash?.move ?? e.laser?.move; if (mv) this.lastType[i] = mv.type; }
    for (const o of b.proj) this.projectile(this.st(o, f), o, fdt);
    for (const o of b.beams) o.laser ? this.laser(this.st(o, f), o, fdt, b) : this.beam(this.st(o, f), o, fdt);
    for (const o of b.areas) this.area(this.st(o, f), o, fdt);
    for (const o of b.marks) this.mark(this.st(o, f), o, fdt, b);
    for (const o of b.traps) this.trap(this.st(o, f), o, fdt, b);
    for (const o of b.hazards) this.hazard(this.st(o, f), o, fdt, b);
    for (const o of b.waves) this.wave(this.st(o, f), o, fdt);
    for (const o of b.sweeps) this.sweep(this.st(o, f), o, fdt, b);
    for (const o of b.decals) this.decal(this.st(o, f), o);
    for (const o of b.gusts ?? []) this.gust(this.st(o, f), o, fdt, b);
    this.readLog(b);
    this.status(fdt, b);
    this.mega.update(dt, b, this.mons, P, this.K, cam);
    for (const r of this.balls.update(dt, cam.position)) r.busy = null;
    for (const [k, v] of this.views) if (v.f !== f) { this.ended(k, v, b); this.views.delete(k); }
    const mute = this.mute; mute.clear();
    for (const w of b.waves) { const a = w.move.fx?.anims?.[0]; if (a) mute.add(a); mute.add('Puff_' + simFxColor(w.move.type)); }
    for (const t of b.traps) for (const n of t.fx ?? []) mute.add(n);
    if (b.sweeps.length) for (const n of SWEEP_CUES) mute.add(n);
    if (b.gusts?.length || b.marks.some((k: any) => k.fly)) for (const n of GUST_CUES) mute.add(n);
    for (const c of b.fx) if (!this.seen.has(c)) { this.seen.add(c); if (!(c.name && mute.has(c.name))) this.cue(c, b); }
    this.weather(dt, b);
    this.weight(dt, b);
    if (this.warm > 0) this.warmUp();
    this.K.update(fdt);
    this.K.rocks.update(fdt);
    this.K.orbs.flush(); this.K.crystals.flush(); this.K.rocks.flush();
    P.update(fdt);
    this.lightPass(dt, cam);
    void this.view; void this.scene;
  }

  // ================================================================ G3: effect lights (wow #4)
  /** The pool: n point lights, no shadows, ~9 m reach, at intensity 0 until an effect takes one. Only before a fight's
   *  warm-up compile (Battle3D.load): the light count is in every lit material's shader, so it never changes mid-fight. */
  setLights(n: number) {
    if (n === this.lights.length) return false;
    while (this.lights.length > n) this.lights.pop()!.L.removeFromParent();
    while (this.lights.length < n) {
      const L = new PointLight(0xffffff, 0, 9, 2);
      L.castShadow = false; L.name = 'fx-light'; L.position.set(0, -50, 0);
      this.root.add(L); this.lights.push({ L, k: 0, on: false });
    }
    // every batch and rig drawn once more (warmUp) under the new light set, before the fight starts
    this.warm = Math.max(this.warm, 3);
    return true;
  }
  /** something glowing this frame that could light the arena round it: strength s (1 = a big beam's mouth), colour c */
  private glowAt(x: number, y: number, z: number, s: number, c: RGB) {
    if (!this.lights.length || s <= 0.02 || this.nGlow >= this.glows.length) return;
    const g = this.glows[this.nGlow++];
    g.x = x; g.y = y; g.z = z; g.s = s; g.c = c;
  }
  /** The strongest glows (by strength over distance to the lens) take the lights: each keeps the light already nearest it, so a
   *  light follows its effect instead of hopping. Intensity eases up in 30 ms and down in 150 ms, in the effect's colour, held
   *  under what would blow out the body nearest it. */
  private lightPass(dt: number, cam: Camera) {
    const Ls = this.lights;
    if (!Ls.length) return;
    // the flashes of the last moments (hits, muzzles, pops) glow while they last
    const K = this.K;
    for (const fl of K.flashes) { const age = K.clock - fl.t; if (age >= 0 && age < fl.life) this.glowAt(fl.x, fl.y, fl.z, Math.min(1.4, fl.size * 1.3) * (1 - age / fl.life), fl.c); }
    const mg = this.mega.glow(this.tv);
    if (mg > 0) this.glowAt(this.tv.x, this.tv.y, this.tv.z, 1.2 * mg, WHITE);
    const cp = cam.position, G = this.glows, n = this.nGlow;
    for (let i = 0; i < n; i++) { const g = G[i]; (g as Glow & { w?: number }).w = g.s / Math.max(2, Math.hypot(g.x - cp.x, g.y - cp.y, g.z - cp.z)); }
    const order = G.slice(0, n).sort((a, b) => ((b as Glow & { w: number }).w - (a as Glow & { w: number }).w));
    for (const l of Ls) l.on = false;
    const taken: Glow[] = [];
    for (const g of order) {
      if (taken.length >= Ls.length) break;
      // a glow within 1.5 m of one already lit shares its light
      if (taken.some((t) => Math.hypot(t.x - g.x, t.y - g.y, t.z - g.z) < 1.5)) continue;
      let best: FxLight | null = null, bd = Infinity;
      for (const l of Ls) { if (l.on) continue; const d = l.k > 0.01 ? Math.hypot(l.L.position.x - g.x, l.L.position.y - g.y, l.L.position.z - g.z) : 50 + l.k; if (d < bd) { bd = d; best = l; } }
      if (!best) break;
      taken.push(g); best.on = true;
      const L = best.L;
      // never lower than 0.8 m over the ground: a light lying on the floor lights none of it (it meets it edge-on)
      L.position.set(g.x, Math.max(g.y, groundY(g.x, g.z) + 0.8), g.z); L.color.setRGB(g.c[0], g.c[1], g.c[2]);
      // the nearest body's surface: the light there stays under LIGHT_BODY lux
      let dn = 9;
      for (const m of this.mons) if (m.root.visible) dn = Math.min(dn, Math.max(0.5, m.centre.distanceTo(L.position) - m.radius * 0.5));
      const want = Math.min(g.s * LIGHT_I, LIGHT_BODY * dn * dn);
      best.k = want > best.k ? best.k + (want - best.k) * Math.min(1, dt / 0.03) : best.k + (want - best.k) * Math.min(1, dt / 0.15);
    }
    for (const l of Ls) {
      if (!l.on) l.k += (0 - l.k) * Math.min(1, dt / 0.15);
      if (l.k < 0.01) l.k = 0;
      l.L.intensity = l.k;
    }
  }

  // ================================================================ G3: cover that shatters (wow #7)
  /** A rock, a barrel cluster or a tomb the sim just broke (arenas/kit.ts solids() noticed it gone and hid it). */
  shatter(e: ArenaBreak) {
    const K = this.K, y = e.y + e.h * 0.45, c = e.col;
    if (e.kind === 'barrel') {
      // oil drums: fire bits, an orange flash and smoke, metal bits
      K.flash(e.x, y, e.z, 1.4 + e.r * 0.4, PAL.Fire.main, 0.2, 2.6);
      K.typeBits('Fire', e.x, y, e.z, 1.5 + e.r * 0.4);
      K.puff(e.x, e.y + 0.4, e.z, 6, SMOKE_DARK, BLACK, 0.6 + e.r * 0.3, 1.6, 1.4, 1.4);
      K.rockBurst(e.x, y, e.z, 6, 5, e.r * 0.22, c, 5);
      sfx('assets/sfx/_UNK_DUN_Shatter.ogg', 0.7);
    } else if (e.kind === 'tomb') {
      // a gravestone: stone bits and a purple swirl of what it held
      K.rockBurst(e.x, y, e.z, 8, 4.5, e.r * 0.3, c, 4.5);
      K.typeBits('Ghost', e.x, y, e.z, 1.6 + e.r * 0.3);
      K.puff(e.x, e.y + 0.3, e.z, 5, rgb('#b9a6ff'), rgb('#4a3a8a'), 0.6 + e.r * 0.3, 1.4, 1.1, 0.9);
      K.flash(e.x, y, e.z, 1 + e.r * 0.3, PAL.Ghost.main, 0.18, 2.2);
      sfx('assets/sfx/_UNK_DUN_Break.ogg', 0.7);
    } else {
      // stone: chunks, dust and a ring along the floor
      K.rockBurst(e.x, y, e.z, 10, 5, e.r * 0.35, c, 5);
      K.puff(e.x, e.y + 0.3, e.z, 6, DUST, DUST_DARK, 0.5 + e.r * 0.4, 2.2, 1, 0.7);
      K.shock(e.x, e.z, e.r * 0.5, e.r * 2.6, 0.42, DUST, 1.6, 0, e.y + 0.06);
      sfx('assets/sfx/_UNK_DUN_Break.ogg', 0.75);
    }
    this.trauma += 0.1;
  }

  // ================================================================ G3: weight (game-feel 4.17)
  /** Skids while a body is knocked back fast, a slam when it is stopped dead by a rock or the wall, a ring when it lands
   *  from high up. All of it cosmetic: the sim moved the body, this only shows it. */
  private weight(dt: number, b: Battle) {
    if (dt <= 0) return;
    const K = this.K, ar = b.arena as { w: number; h: number; wall: number } | undefined;
    b.sides.forEach((s, i) => {
      const e = s.ent, w = this.wt[i], mv = this.mons[i], m = activeMon(s);
      if (!mv || i > 1) return;
      if (w.b !== b || m.fainted || e.hidden > 0) { w.b = b; w.x = e.x; w.y = e.y; w.sp = 0; w.peak = 0; w.land = e.landT ?? 0; return; }
      // a hitstop holds the fight still: no frame of it counts as stopped dead
      if (b.hitstop > 0) { w.x = e.x; w.y = e.y; return; }
      const kb = Math.hypot(e.kx ?? 0, e.ky ?? 0), z = e.z ?? 0;
      const rx = mv.root.position.x, rz = mv.root.position.z, gy = mv.gy, rad = mv.radius;
      const dx = kb > 1 ? (e.kx ?? 0) / kb : 0, dz = kb > 1 ? (e.ky ?? 0) / kb : 0;
      // how much of the knockback the body really travelled this frame (along its direction): about 1 while it flies free, near
      // 0 once something stops it (pressed on a rock, the sim slides it round the rock's edge: sideways, not along)
      const sp = kb > 1 ? ((e.x - w.x) * dx + (e.y - w.y) * dz) / dt / kb : 0;
      w.x = e.x; w.y = e.y; w.slam = Math.max(0, w.slam - dt);
      // skid: puffs at the feet behind the motion every 0.04 s, a faint dark streak on the floor
      if (kb > 260 && z < 2) {
        w.skid -= dt;
        if (w.skid <= 0) {
          w.skid = 0.04;
          const fx = rx - dx * rad * 0.5, fz = rz - dz * rad * 0.5;
          K.puff(fx, gy + 0.1, fz, 2, GREY, DUST_DARK, rnd(0.3, 0.45), 1.3, 0.6, 0.4);
          const p = K.pt(SH.scorch, rx + rnd(-0.08, 0.08), gy + 0.035, rz + rnd(-0.08, 0.08), 2, rad * 0.45, rad * 0.5, rgb('#2a2420'), BLACK, 1, 0, 0);
          if (p) { p.mode = MODE.ground; p.fadePow = 2; p.a = 0.25; p.rot = Math.atan2(dz, dx); }
        }
      } else w.skid = 0;
      // slam: knocked back fast, then stopped dead (from flying free to under 40% of its knockback in a frame) within 0.6 m
      // of a rock or the wall
      if (kb > 300 && w.sp > 0.6 && sp < 0.4 && w.slam <= 0) {
        const r = bodyRadius(spriteKey(m)), reach = 24;
        let rock: { x: number; y: number; r: number } | null = null;
        for (const rk of b.rocks as { x: number; y: number; r: number }[]) if (Math.hypot(e.x - rk.x, e.y - rk.y) - rk.r - r * 0.7 < reach) { rock = rk; break; }
        const wall = !!ar && Math.min(e.x - ar.wall, ar.w - ar.wall - e.x, e.y - ar.wall, ar.h - ar.wall - e.y) - r * 0.6 < reach;
        if (rock || wall) {
          w.slam = 0.5;
          const cx = rock ? (rx + wx(rock.x)) / 2 : rx + dx * rad, cz = rock ? (rz + wz(rock.y)) / 2 : rz + dz * rad;
          K.puff(cx, gy + 0.3, cz, 4, DUST, DUST_DARK, 0.45, 1.8, 0.8, 0.8);
          if (rock) K.rockBurst(cx, gy + 0.5, cz, 3, 3, 0.1, ROCK, 3.5);
          K.shock(cx, cz, 0.2, 1.1, 0.3, GREY, 1.4, 0, gy + 0.06);
          this.trauma += 0.12;
          sfx('assets/sfx/EVT_Tackle.ogg', 0.55, 0.9);
        }
      }
      w.sp = sp;
      // a heavy landing: down from over 2 m (a dodge, a hop), or a Fly ending (the sim's landT)
      if (z > 4) w.peak = Math.max(w.peak, z);
      const flew = (e.landT ?? 0) !== w.land;
      if (flew) w.land = e.landT ?? 0;
      if ((z <= 2 && w.peak / PX > 2) || (flew && e.landT)) {
        K.shock(rx, rz, 0.3, Math.max(1, rad * 1.4), 0.4, DUST, 1.6, 0, gy + 0.06);
        K.puff(rx, gy + 0.12, rz, 3, GREY, DUST_DARK, 0.4, 1.4, 0.6, 0.3);
        this.trauma += 0.08;
      }
      if (z <= 2) w.peak = 0;
    });
  }

  private st(o: object, f: number) {
    let s = this.views.get(o);
    if (!s) { s = mkSt(); this.views.set(o, s); } else s.fresh = false;
    s.f = f;
    return s;
  }
  /** First frames: one invisible instance in every batch and every rig shown, so all shaders compile up front. */
  private warmUp() {
    this.warm--;
    const K = this.K, P = this.P;
    P.bill(0, 0, -50, 0, 0.001, 0.001, 0, SH.glow, 0, 0, WHITE, 1, 1, WHITE, 1, 0.003);
    P.bill(1, 0, -50, 0, 0.001, 0.001, 0, SH.glow, 0, 0, WHITE, 1, 1, WHITE, 1, 0.003);    // the air layer's soft batch
    P.bill(1, 0, -50, 0, 0.001, 0.001, 0, SH.spark, 0, 0, WHITE, 1, 1, WHITE, 1, 0.003);   // ... and its hard one
    K.orbs.push(0, -50, 0, 0.001, 1, 0, 0, 0, 0, 0, 0, 0, WHITE, 1, 1, WHITE, 1, 0.003);
    K.crystals.push(0, -50, 0, 0.001, 1, 0, 0, 0, OV.crystal, 0, 0, 0, WHITE, 1, 1, WHITE, 1, 0.003);
    K.rocks.push(0, -50, 0, 0.001, 1, this.tq.identity(), WHITE);
    this.warmShow(this.warm > 0);
  }
  /** Every rig and overlay shown (or hidden again) for a warm-up render: the weather field, the field-terrain overlay, the beams,
   *  waves, sweeps, the Mega cocoon and the balls. Battle3D's warmBodies draws them under each fight's own arena and lights (an
   *  arena's light set is in even the unlit materials' pipelines: the first rain on a new arena built two shaders mid-fight). */
  warmShow(show: boolean) {
    for (const r of this.lasers) if (!r.busy) r.mesh.visible = show;
    if (!this.mega.active) this.mega.warm(show);
    this.balls.warm(show);
    for (const r of this.waves) if (!r.busy) r.mesh.visible = show;
    for (const r of this.sweepRigs) if (!r.busy) { r.band.visible = show; r.fronts[0].visible = show; if (show) r.fronts[0].position.y = -50; }
    this.weatherField.mesh.visible = show || this.weatherField.mesh.visible;
    this.terrain.visible = show || this.terrainU.amt.value > 0.005;
  }

  /** A laser rig for a recall tether (pokeball.ts), from the beams' pool (no new shader); null when every rig is busy. */
  tetherRig(owner: object) { return this.takeLaser(owner); }
  /** The sim's cues on screen now are not drawn (the intro's first send-outs: the intro plays its own bursts as the balls open). */
  muteNow(b: Battle) { for (const c of b.fx) this.seen.add(c); }
  /** A new battle: the balls and tethers of the last one go. */
  resetBalls() { for (const r of this.balls.clear()) r.busy = null; }

  // ================================================================ helpers
  private monOf(side: number) { return this.mons[side]; }
  /** The Hit_ cue's spark scale from its hit's tier: the newest juice record against `to`, new since the last cue on it (or
   *  read this same frame: a volley's shots), else 0. Records count from 1 again in every battle. */
  private hitB: unknown = null;
  private hitN = [0, 0];
  private hitF = [-1, -1];
  private tierSpark(b: Battle, to: number) {
    if (b !== this.hitB) { this.hitB = b; this.hitN.fill(0); this.hitF.fill(-1); }
    const h = latestHit(b, to);
    if (!h || to > 1) return 0;
    if (h.n > this.hitN[to]) { this.hitN[to] = h.n; this.hitF[to] = this.frame; }
    else if (this.hitF[to] !== this.frame) return 0;
    return TIERS[Math.max(0, Math.min(4, h.tier | 0))].spark;
  }
  private chestOf(side: number) { const m = this.mons[side]; return m ? m.centre.y : 0.8; }
  /** a mouth-ish point: front of the body, three fifths up (MonView has no mouth anchor) */
  private mouth(side: number, ax: number, ay: number, out: Vector3, moveId = '') {
    const m = this.mons[side];
    if (!m) return out.set(0, 1, 0);
    const l0 = Math.hypot(ax, ay) || 1;
    // the move's own fire point (src/data/move-origins.json via MonView: cannons, palms, cheeks...): the sim fires from it too
    if (m.originMove && (!moveId || m.originMove === moveId)) return out.copy(m.originW);
    // some moves leave from elsewhere: Solar Beam off the back flower / bulb, lightning off the body
    if (m.hasBack && (moveId === 'solarbeam' || moveId === 'solarblade' || moveId === 'frenzyplant')) return out.copy(m.backW);
    if (moveId === 'thunderbolt' || moveId === 'discharge' || moveId === 'thunder' || moveId === 'voltswitch') return out.set(m.centre.x + (ax / l0) * m.radius * 0.5, m.centre.y + m.height * 0.1, m.centre.z + (ay / l0) * m.radius * 0.5);
    if (m.mouthKind) return out.set(m.mouthW.x + (ax / l0) * 0.05, Math.max(0.2, m.mouthW.y), m.mouthW.z + (ay / l0) * 0.05);
    const l = Math.hypot(ax, ay) || 1, r = m.radius * 0.75;
    return out.set(m.root.position.x + (ax / l) * r, Math.max(0.45, m.centre.y + m.height * 0.12), m.root.position.z + (ay / l) * r);
  }
  private nearestMon(x: number, y: number) {
    let best: MonView | undefined, bd = Infinity;
    for (const m of this.mons) { const e = m.side.ent; const d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = m; } }
    return { m: best, d: bd };
  }
  private alive(m?: MonView) { return !!m && !activeMon(m.side).fainted && m.side.ent.hidden <= 0; }

  /** A tapering ribbon of light behind a moving point: the last RN positions as overlapping soft strips (immediate quads, no draw call).
   *  per: seconds between kept positions (the trail is RN of them long). */
  private ribbon(s: St, x: number, y: number, z: number, w: number, c: RGB, c2: RGB, dt: number, k = 1.5, a = 0.55, per = 0.016) {
    const RN = 14, P = this.P;
    if (!s.tr) s.tr = new Float32Array(RN * 3);
    const T = s.tr;
    s.trt -= dt;
    if (s.trn === 0) { for (let i = 0; i < RN; i++) { T[i * 3] = x; T[i * 3 + 1] = y; T[i * 3 + 2] = z; } s.trn = 1; s.trt = 0; }
    if (s.trt <= 0) { s.trt = per; T.copyWithin(0, 3); T[(RN - 1) * 3] = x; T[(RN - 1) * 3 + 1] = y; T[(RN - 1) * 3 + 2] = z; } else { T[(RN - 1) * 3] = x; T[(RN - 1) * 3 + 1] = y; T[(RN - 1) * 3 + 2] = z; }
    for (let i = 1; i < RN; i++) {
      const f = i / (RN - 1), dx = T[i * 3] - T[(i - 1) * 3], dy = T[i * 3 + 1] - T[(i - 1) * 3 + 1], dz = T[i * 3 + 2] - T[(i - 1) * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < 1e-8) continue;
      P.line(1, T[(i - 1) * 3], T[(i - 1) * 3 + 1], T[(i - 1) * 3 + 2], T[i * 3], T[i * 3 + 1], T[i * 3 + 2], w * f * f, SH.band, 0, c, k, 1, c2, k * 0.8, a * f);
    }
  }

  // ================================================================ projectiles
  private projectile(s: St, p: any, dt: number) {
    const type: string = p.orange ? 'Fire' : p.move.type, S = palOf(type), K = this.K, P = this.P;
    const speed = Math.hypot(p.vx, p.vy) || 1;
    if (s.fresh) {
      const v = this.tv; this.mouth(p.side, p.vx, p.vy, v, p.move.id);
      s.h = v.y; s.type = type; s.kind = p.orange ? PK.orb : projKind(p.move);
      const fm = this.monOf(1 - p.side);
      if (fm) {
        const fe = fm.side.ent, a = Math.atan2(fe.y - p.y, fe.x - p.x);
        s.h1 = fm.centre.y; s.d0 = Math.max(30, Math.hypot(fe.x - p.x, fe.y - p.y)); s.w = clamp(1 - Math.abs(angDiff(a, Math.atan2(p.vy, p.vx))) / 0.6, 0, 1);
      } else { s.h1 = s.h; s.d0 = 100; s.w = 0; }
      if (s.kind === PK.rock) s.q = new Quaternion().setFromAxisAngle(this.tv.set(Math.random(), Math.random(), Math.random()).normalize(), Math.random() * 6);
      this.glowMuzzle(p.side, p.vx, p.vy, S, 0.35 + (p.r / PX) * 0.8, p.move.id);
    }
    s.t += dt;
    const prog = clamp((s.t * speed) / s.d0, 0, 1);
    const x = wx(p.x), z = wz(p.y + SHOT_LIFT), y = (p.h !== undefined ? p.h / PX : s.h + (s.h1 - s.h) * prog * s.w) + Math.sin(s.t * 14 + s.seed * 6) * 0.025;
    const r = Math.max(0.13, (p.r / PX) * 0.85) * (1 + (p.pow || 0) * 0.5);
    const dvx = p.vx / speed, dvz = p.vy / speed;
    s.x = x; s.y = y; s.z = z; s.r = r;
    // a glowing shot lights the floor it flies over (rocks and needles don't glow)
    if (s.kind !== PK.rock && s.kind !== PK.needle) this.glowAt(x, y, z, Math.min(1, 0.2 + r * 1.6), S.main);
    const pulse = 1 + Math.sin(s.t * 30) * 0.06;
    switch (s.kind) {
      case PK.leaf:
        for (let i = 0; i < 2; i++) P.bill(1, x + Math.cos(s.t * 9 + i * 3.1) * r * 0.5, y + Math.sin(s.t * 9 + i * 3.1) * r * 0.4, z, r * 1.15, r * 1.15, s.t * 22 + i * 2, SH.leaf, 0, 0, S.main, 1.05, 0, S.edge, 1, 1, s.seed * 0.9);
        P.bill(1, x, y, z, r * 1.8, r * 1.8, 0, SH.glow, 0, 0, S.main, 0.9, 1, S.edge, 1, 0.45);
        break;
      case PK.star:
        P.bill(1, x, y, z, r * 1.9, r * 1.9, s.t * 14, SH.spark, 0, 0, PAL.Electric.main, 2.4, 1, PAL.Electric.edge, 1.4, 1);
        P.bill(1, x, y, z, r * 2.4, r * 2.4, 0, SH.glow, 0, 0, PAL.Electric.main, 1.2, 1, PAL.Electric.edge, 1, 0.5);
        break;
      case PK.needle:
        P.line(1, x - dvx * r * 4, y, z - dvz * r * 4, x + dvx * r * 1.5, y, z + dvz * r * 1.5, r * 0.55, SH.streak, 0, S.main, 2.2, 1, S.edge, 1.4, 1);
        break;
      case PK.blade: {
        const vr = dvx * P.camR.x + dvz * P.camR.z, vu = dvx * P.camU.x + dvz * P.camU.z;
        P.bill(1, x, y, z, r * 2.1, r * 2.1, Math.atan2(vu, vr), SH.crescent, 0, 0, S.core, 1.8, 1, S.main, 1.6, 1);
        P.bill(1, x, y, z, r * 2.6, r * 1.4, Math.atan2(vu, vr), SH.glow, 0, 0, S.main, 0.9, 1, S.edge, 1, 0.4);
        break;
      }
      case PK.rock:
        if (s.q) { this.tq.setFromAxisAngle(this.tv.set(-dvz, 0, dvx), dt * 9); s.q.premultiply(this.tq); K.rocks.push(x, y, z, r * 1.15, 0.9, s.q, type === 'Rock' ? ROCK : S.main); }
        break;
      case PK.shard:
        K.crystals.push(x, y, z, r * 0.75, 2.3, dvx, 0, dvz, OV.crystal, 0, s.seed, 0, S.main, 1.3, 0.4, S.edge, 1, 1, 0.8);
        P.bill(1, x, y, z, r * 2.2, r * 2.2, 0, SH.glow, 0, 0, S.main, 1.0, 1, S.edge, 1, 0.45);
        break;
      case PK.bubble:
        for (let i = 0; i < 3; i++) { const a = s.t * 6 + i * 2.1; P.bill(1, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, z, r * 0.8, r * 0.8, 0, SH.bubble, 0, 0, S.core, 1.6, 1, S.main, 1.3, 1); }
        break;
      case PK.boom:
        P.axes(1, x, y, z, -dvz * r * 2.2, 0, dvx * r * 2.2, 0, r * 2.2, 0, SH.ring, 0.4, 0, S.core, 2, 1, S.main, 1.6, 1);
        P.axes(1, x - dvx * r, y, z - dvz * r, -dvz * r * 1.6, 0, dvx * r * 1.6, 0, r * 1.6, 0, SH.ring, 0.6, 0, S.core, 1.6, 1, S.main, 1.4, 0.6);
        break;
      default: {
        const v = ORB_V[type] ?? OV.energy;
        const ex = type === 'Ground' ? 0.8 : 1.6;
        K.orbs.push(x, y, z, r * pulse, 1.25, dvx, 0, dvz, v, 0, s.seed, 0, S.main, v === OV.goo || v === OV.water ? 1 : ex, 1, v === OV.dark ? S.deep : S.edge, v === OV.dark ? 1 : 1.3, 1);
        if (v !== OV.goo) P.bill(1, x, y, z, r * 2.5, r * 2.5, 0, SH.glow, 0, 0, S.main, 1.0, 1, S.edge, 1, v === OV.dark ? 0.35 : 0.55);
        if (p.move.id === 'aurasphere' || p.move.id === 'focusblast') P.bill(1, x, y, z, r * 1.7, r * 1.7, s.t * 4, SH.ring, 0.5, 0, S.core, 1.8, 1, S.main, 1.5, 0.8);
        if (type === 'Electric') for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, e = rnd(-1, 1), L = r * rnd(1.4, 2.2); P.line(1, x, y, z, x + Math.cos(a) * L, y + e * L * 0.6, z + Math.sin(a) * L, r * 0.35, SH.bolt, 0, S.main, 2.6, 1, S.edge, 1.6, 1, Math.random() * 0.9); }
      }
    }
    if (s.kind === PK.orb || s.kind === PK.shard || s.kind === PK.blade || s.kind === PK.star) this.ribbon(s, x, y, z, r * 0.9, S.main, S.edge, dt);
    // trail
    s.e -= dt;
    if (s.e <= 0) {
      s.e = 0.018 / P.density;
      const tx = x - dvx * r * 0.8, tz = z - dvz * r * 0.8;
      this.trail(type, s.kind, tx, y, tz, dvx, dvz, r, s);
    }
  }

  private trail(type: string, kind: number, x: number, y: number, z: number, dvx: number, dvz: number, r: number, s: St) {
    const K = this.K, S = palOf(type);
    if (kind === PK.rock) { if (Math.random() < 0.35) K.puff(x, y, z, 1, DUST, DUST_DARK, r * 1.2, 0.4, 0.5, 0.3); return; }
    if (kind === PK.star) { const p = K.pt(SH.spark, x, y, z, 0.35, r * 0.8, 0.02, WHITE, PAL.Electric.main, 2.2); if (p) { p.vx = rnd(-0.5, 0.5); p.vy = rnd(-0.5, 0.5); p.rot = Math.random() * 6; } return; }
    switch (type) {
      case 'Fire': case 'Dragon': {
        const p = K.pt(SH.flame, x + rnd(-0.3, 0.3) * r, y + rnd(-0.3, 0.3) * r, z + rnd(-0.3, 0.3) * r, rnd(0.25, 0.4), r * 1.4, r * 0.3, S.main, S.edge, 1.35); if (p) { p.vy = rnd(0.8, 1.6); p.toward(S.edge, 1.6); }
        if (Math.random() < 0.25) K.puff(x, y + 0.1, z, 1, SMOKE_DARK, BLACK, r * 0.9, 0.2, 0.6, 0.9);
        if (Math.random() < 0.3) K.sparks(x, y, z, 1, -dvx, 0.4, -dvz, 0.8, 2.5, S.main, 0.4, 0.05, 2);
        break;
      }
      case 'Water': {
        const p = K.pt(Math.random() < 0.5 ? SH.drop : SH.bubble, x + rnd(-0.4, 0.4) * r, y + rnd(-0.4, 0.4) * r, z + rnd(-0.4, 0.4) * r, rnd(0.3, 0.5), r * 0.45, r * 0.15, S.core, S.main, 1.5, 0.5); if (p) { p.vy = rnd(-0.2, 0.8); p.grav = 4; }
        break;
      }
      case 'Electric': {
        const p = K.pt(SH.spark, x + rnd(-0.4, 0.4) * r, y + rnd(-0.4, 0.4) * r, z + rnd(-0.4, 0.4) * r, 0.14, r * 0.9, 0.02, WHITE, S.main, 2.6); if (p) p.rot = Math.random() * 6;
        break;
      }
      case 'Ghost': case 'Dark': {
        const p = K.pt(SH.smoke, x, y, z, rnd(0.4, 0.6), r * 1.1, r * 0.3, S.edge, S.deep, 1, 0); if (p) { p.vx = rnd(-0.3, 0.3); p.vy = rnd(0, 0.5); p.vz = rnd(-0.3, 0.3); }
        if (Math.random() < 0.25) { const q = K.pt(SH.swirl, x, y, z, 0.3, r * 0.5, r * 0.9, S.main, S.edge, 1.4); if (q) q.rot = Math.random() * 6; }
        break;
      }
      case 'Poison': case 'Ground': {
        if (Math.random() < 0.5) { const p = K.pt(SH.drop, x, y, z, rnd(0.35, 0.55), r * 0.45, r * 0.25, S.main, S.deep, 1, 0); if (p) { p.vy = rnd(0, 0.6); p.grav = 9; } }
        if (type === 'Poison' && Math.random() < 0.3) { const p = K.pt(SH.bubble, x, y, z, 0.5, r * 0.3, r * 0.5, S.main, S.edge, 1.5); if (p) p.vy = 0.6; }
        break;
      }
      case 'Grass': case 'Bug': {
        const p = K.pt(Math.random() < 0.5 ? SH.leaf : SH.glow, x + rnd(-0.5, 0.5) * r, y + rnd(-0.5, 0.5) * r, z + rnd(-0.5, 0.5) * r, rnd(0.35, 0.6), r * 0.55, r * 0.2, S.main, S.edge, 1.5, 0.6);
        if (p) { p.vx = rnd(-0.6, 0.6); p.vy = rnd(-0.2, 0.6); p.vz = rnd(-0.6, 0.6); p.spin = rnd(-8, 8); }
        break;
      }
      case 'Ice': {
        const p = K.pt(Math.random() < 0.5 ? SH.flake : SH.spark, x + rnd(-0.4, 0.4) * r, y + rnd(-0.4, 0.4) * r, z + rnd(-0.4, 0.4) * r, rnd(0.3, 0.5), r * 0.5, 0.02, WHITE, S.main, 2); if (p) { p.spin = rnd(-4, 4); }
        break;
      }
      case 'Fighting': {
        s.e2 -= 0.018;
        if (s.e2 <= 0) { s.e2 = 0.07; this.K.ringDir(x, y, z, dvx, 0, dvz, r * 0.8, r * 2.4, 0.22, S.main, 1.8); }
        const p = K.pt(SH.glow, x, y, z, 0.25, r * 1.1, 0.05, S.main, S.edge, 1.6); if (p) p.fadePow = 1;
        break;
      }
      case 'Flying': {
        const p = K.pt(SH.streak, x, y + rnd(-0.3, 0.3) * r, z, 0.2, r * 0.6, r * 0.2, WHITE, S.main, 1.8); if (p) { p.vx = -dvx * 3; p.vz = -dvz * 3; p.mode = MODE.vel; p.stretch = 0.15; p.asp = 0.3; }
        break;
      }
      case 'Psychic': case 'Fairy': {
        if (Math.random() < 0.4) { const p = K.pt(type === 'Fairy' && Math.random() < 0.3 ? SH.heart : SH.spark, x + rnd(-0.5, 0.5) * r, y + rnd(-0.5, 0.5) * r, z + rnd(-0.5, 0.5) * r, 0.4, r * 0.6, 0.02, WHITE, S.main, 2.2); if (p) p.rot = Math.random() * 6; }
        s.e2 -= 0.018; if (s.e2 <= 0 && type === 'Psychic') { s.e2 = 0.1; this.K.ringDir(x, y, z, dvx, 0, dvz, r * 0.8, r * 2, 0.25, S.main, 1.6, SH.ring); }
        const p = K.pt(SH.glow, x, y, z, 0.25, r * 1.1, 0.05, S.main, S.edge, 1.4); if (p) p.fadePow = 1;
        break;
      }
      default: {
        const p = K.pt(SH.glow, x, y, z, 0.26, r * 1.2, 0.05, S.main, S.edge, 1.5); if (p) p.fadePow = 1;
        if (Math.random() < 0.3) { const q = K.pt(SH.spark, x + rnd(-0.5, 0.5) * r, y + rnd(-0.5, 0.5) * r, z, 0.3, r * 0.5, 0.02, WHITE, S.main, 2); if (q) q.rot = Math.random() * 6; }
      }
    }
  }

  /** a flash at the shooter's mouth when a shot leaves */
  private glowMuzzle(side: number, ax: number, ay: number, S: Pal, size: number, moveId = '') {
    const v = this.mouth(side, ax, ay, this.tv, moveId), K = this.K;
    K.flash(v.x, v.y, v.z, size * 0.8, S.main, 0.1, 2);
    K.ringDir(v.x, v.y, v.z, ax, 0, ay, size * 0.3, size * 1.4, 0.18, S.main, 1.8);
  }

  // ================================================================ channelled lasers
  private takeLaser(o: object) { for (const r of this.lasers) if (!r.busy) { r.busy = o; return r; } return null; }

  private laser(s: St, x: any, dt: number, b: Battle) {
    if (!s.rig) s.rig = this.takeLaser(x);
    const rig = s.rig as LaserRig | null;
    if (!rig) return;
    const B = beamStyle(x.move), P = this.P, K = this.K;
    s.t += dt;
    if (s.fresh) { s.type = B.type; rig.u.seed.value = Math.random() * 10; }
    const { pts } = flowPts(x);
    const n = Math.min(pts.length, MAXP);
    if (n < 2) { rig.mesh.visible = false; return; }
    const mv = this.monOf(x.side), fm = this.monOf(1 - x.side);
    const ax = Math.cos(x.ang), ay = Math.sin(x.ang);
    const M = this.mouth(x.side, ax, ay, this.tv, x.move.id), mx = M.x, my = M.y, mz = M.z;
    // where it touches the foe: the sim's own 3D test (battle.js laserTouch: in reach and at their height)
    let contact = -1;
    if (fm && mv && this.alive(fm) && !x.clash) { const d = laserTouch(x, fm.side); if (d >= 0) contact = Math.min(n - 1, Math.round(d / 16)); }
    const X = this.X, Y = this.Y, Z = this.Z, D = this.D, R = this.Rr;
    // heights come from the sim (pts[i].h, px above the floor: the beam's pitch), eased from the mouth at the start
    const x0 = wx(pts[0].x), z0 = wz(pts[0].y + BEAM_LIFT), y0 = (pts[0].h ?? my * PX) / PX;
    let L = 0;
    for (let i = 0; i < n; i++) {
      let px = wx(pts[i].x), pz = wz(pts[i].y + BEAM_LIFT), py = (pts[i].h ?? my * PX) / PX;
      if (i > 0) L += Math.hypot(px - X[i - 1], py - Y[i - 1], pz - Z[i - 1]);
      D[i] = L;
      const m = Math.max(0, 1 - L / 1.4);
      px += (mx - x0) * m; pz += (mz - z0) * m; py += (my - y0) * m;
      X[i] = px; Z[i] = pz; Y[i] = py;
    }
    // width: start-up surge, end fade, pulse; streams flare out toward the end and wobble
    const t = x.t, left = x.dur - t;
    let k = t < 0.1 ? 0.45 + (t / 0.1) * 0.85 : t < 0.24 ? 1.3 - ((t - 0.1) / 0.14) * 0.3 : 1;
    if (left < 0.2) k *= 0.3 + (0.7 * Math.max(0, left)) / 0.2;
    const fade = left < 0.12 ? Math.max(0, left / 0.12) : 1;
    const R0 = ((x.w * 0.52) / PX) * k, tm = b.time;
    for (let i = 0; i < n; i++) {
      const d = D[i], u = d / Math.max(0.01, L);
      const taper = 0.55 + 0.45 * Math.min(1, d / 0.6), end = 0.6 + 0.4 * Math.min(1, (L - d) / 0.35);
      const wob = B.stream ? (1 + u * 0.45) * (1 + 0.12 * Math.sin(d * 2.2 - tm * 26)) : 1 + 0.06 * Math.sin(tm * 38 + d * 0.8);
      R[i] = R0 * taper * end * wob;
    }
    rig.build(X, Y, Z, R, n);
    rig.set(B.mainK, B.edge, B.coreK, B.alt, B.style, fade);
    rig.u.len.value = L;
    rig.mesh.visible = true;
    // soft glow sheath: overlapping bands along the path (one instanced batch, no extra draw calls)
    const step = Math.max(1.2, R0 * 3);
    for (let d = 0; d < L; d += step * 0.5) {
      const i0 = this.idxAt(d, n), i1 = this.idxAt(Math.min(L, d + step), n);
      if (i1 <= i0) continue;
      // seen end-on (the usual chase view) a strip collapses into a flat horizontal bar: a round glow there instead
      const sdx = X[i1] - X[i0], sdy = Y[i1] - Y[i0], sdz = Z[i1] - Z[i0], sl = Math.hypot(sdx, sdy, sdz) || 1;
      const endOn = Math.abs((sdx * P.camF.x + sdy * P.camF.y + sdz * P.camF.z) / sl);
      if (endOn > 0.55) { const gk = 1 - (endOn - 0.55) / 0.45 * 0.35, sz = R0 * 2.1; P.bill(1, (X[i0] + X[i1]) * 0.5, (Y[i0] + Y[i1]) * 0.5, (Z[i0] + Z[i1]) * 0.5, sz, sz, 0, SH.glow, 0, 0, B.main, 0.5, 1, B.edge, 0.5, 0.18 * fade * gk); }
      else P.line(1, X[i0], Y[i0], Z[i0], X[i1], Y[i1], Z[i1], R0 * 1.8, SH.band, 0, B.main, 0.35 * fade, 1, B.edge, 0.35, 0.28 * fade);
    }
    // the beam lights the arena at its mouth (a little ahead of it, off the shooter's face) and where it ends
    this.glowAt(mx + ax, my, mz + ay, 0.75 * fade, B.main);
    // muzzle flare
    const pul = 1 + 0.14 * Math.sin(tm * 52);
    K.orbs.push(mx, my, mz, R0 * 0.62 * pul, 1, ax, 0, ay, OV.energy, 0, s.seed, 0, B.main, B.kMain, 1, B.edge, 1, fade);
    P.bill(1, mx, my, mz, R0 * 1.9 * pul, R0 * 1.9 * pul, 0, SH.flare, 0, 0, WHITE, 1.1, 1, B.main, 1.1, 0.22 * fade); // a faint lens streak, not a spinning star
    P.bill(1, mx, my, mz, R0 * 1.8, R0 * 1.8, 0, SH.glow, 0, 0, B.main, 0.9, 1, B.edge, 1, 0.45 * fade);
    this.feeders(s, x.side, B, mx, my, mz, R0, fade);
    // where it ends: on the foe, a wall / rock, or just its reach
    const ie = contact >= 0 ? contact : n - 1;
    const ex = X[ie], ey = Y[ie], ez = Z[ie];
    const tdx = X[Math.max(0, ie - 1)] - ex, tdz = Z[Math.max(0, ie - 1)] - ez, tl = Math.hypot(tdx, tdz) || 1;
    const bx = tdx / tl, bz = tdz / tl; // pointing back up the beam
    if (L > 0.5 && !x.clash) {
      this.glowAt(ex + bx * 0.6, ey, ez + bz * 0.6, (contact >= 0 ? 1.1 : 0.85) * fade, B.main);
      const sp = R0 * (contact >= 0 ? 1.15 : 1.45) * (1 + 0.15 * Math.sin(tm * 45));
      // matter beams (fire / water / ice) end in spray and heat, not a glowing ball: a faint core only
      const matter = B.spill === 'fire' || B.spill === 'dragon' || B.spill === 'water' || B.spill === 'bubble' || B.spill === 'ice' || B.spill === 'aurora';
      K.orbs.push(ex, ey, ez, sp * (matter ? 0.6 : 1), 1, 0, 0, 0, OV.energy, 0, s.seed, 0, B.main, B.kMain, 1, B.edge, 1, (matter ? 0.22 : 0.6) * fade);
      if (!matter) P.bill(1, ex, ey, ez, sp * 1.5, sp * 1.5, s.seed * 6, SH.burst, 0, 0, B.core, 1.2, 1, B.main, 1.2, 0.3 * fade, s.seed * 0.9);
      P.bill(1, ex, ey, ez, sp * 2.1, sp * 2.1, 0, SH.glow, 0, 0, B.main, 0.8, 1, B.edge, 1, 0.35 * fade);
      s.e -= dt;
      if (s.e <= 0 && fade > 0.3) { s.e = matter ? 0.22 : 0.1; K.ringDir(ex + bx * 0.1, ey, ez + bz * 0.1, bx, 0, bz, sp * 0.5, sp * (matter ? 1.5 : 1.9), 0.28, B.main, matter ? 1.1 : 1.9); }
      s.e2 -= dt;
      if (s.e2 <= 0 && fade > 0.3) { s.e2 = 0.025 / P.density; this.beamSplash(B, ex, ey, ez, bx, bz, R0); }
      // where the beam meets the floor it leaves a mark that lingers: scorch for heat, a wet patch for water, frost for ice
      s.trt -= dt;
      if (s.trt <= 0 && fade > 0.3 && ey < 0.5 && B.spill !== 'drain' && B.spill !== 'none') {
        s.trt = 0.16;
        const wet = B.spill === 'water' || B.spill === 'bubble', frost = B.spill === 'ice' || B.spill === 'aurora';
        const m = K.pt(wet ? SH.wet : SH.scorch, ex, 0.036, ez, wet ? 2.2 : 4.5, R0 * 1.5, R0 * 1.9, wet ? rgb('#2a4a7a') : frost ? rgb('#cfeaf4') : rgb('#2a2018'), BLACK, 1, 0, 0);
        if (m) { m.mode = MODE.ground; m.fadePow = 3; m.a = frost ? 0.35 : 0.5; m.rot = Math.random() * 6.28; }
      }
    }
    // the clash point: a starburst in both beams' colours (drawn once, by side 0's beam)
    if (x.clash && (x.side === 0 || !b.beams.some((o: any) => o !== x && o.laser && o.clash === x.clash))) {
      const other = b.beams.find((o: any) => o !== x && o.laser && o.clash === x.clash), B2 = other ? beamStyle(other.move) : B;
      const cx = wx(x.clash.x), cz = wz(x.clash.y + BEAM_LIFT), cy = Y[n - 1];
      const alt = Math.floor(tm * 30) % 2 === 0, sz = (R0 + ((other?.w ?? x.w) * 0.62) / PX) * 1.6;
      this.glowAt(cx, cy, cz, 1.4, alt ? B.main : B2.main);
      P.bill(1, cx, cy, cz, sz * 2.2, sz * 2.2, tm * 4, SH.burst, 0, 0, WHITE, 2, 1, alt ? B.main : B2.main, 1.6, 1, 0.3);
      P.bill(1, cx, cy, cz, sz * 3.2, sz * 3.2, -tm * 2, SH.speed, 0, 0, WHITE, 1.6, 1, alt ? B2.main : B.main, 1.4, 0.8, (Math.floor(tm * 20) % 9) / 10);
      P.bill(1, cx, cy, cz, sz * 2.8, sz * 2.8, 0, SH.flare, 0, 0, WHITE, 1.8, 1, B.main, 1.4, 0.8);
      K.orbs.push(cx, cy, cz, sz * 0.8 * (1 + 0.2 * Math.sin(tm * 60)), 1, 0, 0, 0, OV.energy, 0, 0, 0, alt ? B.core : B2.core, 2.2, 1, alt ? B2.main : B.main, 1.4, 1);
      s.e3 -= dt;
      if (s.e3 <= 0) { s.e3 = 0.03; K.sparks(cx, cy, cz, 3, 0, 0, 0, 1, 9, alt ? B.main : B2.main, 0.45, 0.09); }
    }
    // particles spilling off along its length
    s.w -= dt;
    if (s.w <= 0 && fade > 0.2) {
      s.w = 0.016;
      const cnt = Math.max(1, Math.round((L / 10) * P.density));
      for (let i = 0; i < cnt; i++) { const d = Math.random() * L, ii = this.idxAt(d, n); this.beamSpill(B, X[ii], Y[ii], Z[ii], ax, ay, R[ii]); }
    }
    // electric: jagged bolts chained down the beam, re-rolled every frame
    if (B.style === LS.elec) {
      const seg = 2.2;
      for (let pass = 0; pass < 2; pass++) {
        let pi = 0;
        for (let d = seg; d < L + seg; d += seg) {
          const ii = this.idxAt(Math.min(d, L), n), jit = pass ? R0 * 0.5 : R0 * 0.25;
          const ox = rnd(-jit, jit), oy = rnd(-jit, jit), oz = rnd(-jit, jit);
          P.line(1, X[pi], Y[pi], Z[pi], X[ii] + ox, Y[ii] + oy, Z[ii] + oz, R0 * (pass ? 0.8 : 1.25), SH.bolt, 0, B.core, 2.2 * fade, 1, B.main, 1.4, fade, Math.random() * 0.9);
          pi = ii;
        }
      }
    }
    void PAL;
  }
  private idxAt(d: number, n: number) {
    const D = this.D; let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (D[m] < d) lo = m + 1; else hi = m; }
    return lo;
  }

  /** splash where a beam lands */
  private beamSplash(B: BeamStyle, x: number, y: number, z: number, bx: number, bz: number, R0: number) {
    const K = this.K;
    switch (B.spill) {
      case 'water': case 'bubble': {
        const p = K.pt(SH.drop, x, y, z, rnd(0.4, 0.7), Math.min(0.14, R0 * 0.2), 0.04, B.core, B.main, 1.4, 0.4); if (p) { p.vx = bx * rnd(2, 5) + rnd(-3, 3); p.vy = rnd(2, 5); p.vz = bz * rnd(2, 5) + rnd(-3, 3); p.grav = 12; p.mode = MODE.vel; p.stretch = 0.05; }
        if (Math.random() < 0.35) K.puff(x, y, z, 1, rgb('#eef8ff'), B.main, R0 * 1.1, 2.4, 0.5, 1.2);
        if (B.spill === 'bubble') { const q = K.pt(SH.bubble, x, y, z, 0.6, R0 * 0.3, R0 * 0.5, B.core, B.main, 1.6); if (q) { q.vx = rnd(-2, 2); q.vy = rnd(0.5, 2); q.vz = rnd(-2, 2); q.drag = 2; } }
        break;
      }
      case 'fire': case 'dragon': {
        const p = K.pt(SH.flame, x + rnd(-0.3, 0.3), y, z + rnd(-0.3, 0.3), rnd(0.3, 0.5), R0 * 1.1, R0 * 0.3, B.main, B.edge, 1.35); if (p) { p.vx = bx * 1.5 + rnd(-2, 2); p.vy = rnd(1.5, 3.5); p.vz = bz * 1.5 + rnd(-2, 2); p.drag = 2.5; p.toward(B.edge, 1.6); }
        if (Math.random() < 0.4) K.sparks(x, y, z, 1, bx, 0.6, bz, 1, 6, B.main, 0.5, 0.06, 4);
        if (Math.random() < 0.12) K.puff(x, y + 0.3, z, 1, SMOKE_DARK, BLACK, R0 * 1.4, 0.6, 0.9, 1.6);
        break;
      }
      case 'ice': case 'aurora': {
        const p = K.pt(Math.random() < 0.5 ? SH.shard : SH.flake, x, y, z, rnd(0.35, 0.6), R0 * 0.4, 0.03, WHITE, B.main, 1.8, 0.7); if (p) { p.vx = bx * 2 + rnd(-3, 3); p.vy = rnd(0, 3); p.vz = bz * 2 + rnd(-3, 3); p.grav = 5; p.spin = rnd(-8, 8); }
        if (Math.random() < 0.08) K.crystals.push(x, y, z, 0, 1, 0, 0, 0, OV.crystal, 0, 0, 0, B.main, 1, 0.4, B.edge, 1, 0);
        break;
      }
      case 'elec': {
        if (Math.random() < 0.5) { const a = Math.random() * 6.28, e = rnd(-0.6, 0.9), Lb = rnd(0.6, 1.5); K.bolt(x, y, z, x + Math.cos(a) * Lb, y + e * Lb, z + Math.sin(a) * Lb, R0 * 0.5, B.main, 0.08); }
        K.sparks(x, y, z, 1, bx, 0.3, bz, 1.2, 7, B.main, 0.3, 0.06, 3);
        break;
      }
      case 'ringed': {
        if (Math.random() < 0.3) { const p = K.pt(SH.ring, x, y, z, 0.35, R0 * 0.5, R0 * 2, WHITE, Math.random() < 0.5 ? B.main : B.alt, 1.8); if (p) { p.ease = 1; } }
        K.sparks(x, y, z, 1, bx, 0.3, bz, 1, 5, B.alt, 0.35, 0.06, 2);
        break;
      }
      case 'drain': case 'none': break;
      default: { // big beams: hot sparks and motes
        K.sparks(x, y, z, 2, bx, 0.4, bz, 1.1, 9, B.main, 0.4, 0.08, 3);
        if (B.spill === 'leaf') { const p = K.pt(SH.leaf, x, y, z, 0.8, R0 * 0.4, R0 * 0.3, B.main, B.edge, 1, 0); if (p) { p.vx = rnd(-3, 3); p.vy = rnd(1, 3); p.vz = rnd(-3, 3); p.grav = 2; p.drag = 2; p.spin = rnd(-8, 8); } }
        else if (Math.random() < 0.3) { const p = K.pt(SH.glow, x, y, z, 0.4, R0 * 0.5, R0 * 1.4, B.main, B.edge, 1.2); if (p) { p.vy = 1; } }
      }
    }
  }

  /** bits shed along a beam's length */
  private beamSpill(B: BeamStyle, x: number, y: number, z: number, ax: number, az: number, R: number) {
    const K = this.K, ox = rnd(-R, R), oy = rnd(-R, R), oz = rnd(-R, R);
    switch (B.spill) {
      case 'water': case 'bubble': {
        const p = K.pt(B.spill === 'bubble' && Math.random() < 0.6 ? SH.bubble : SH.drop, x + ox, y + oy, z + oz, rnd(0.3, 0.55), Math.min(0.12, R * 0.2), 0.03, B.core, B.main, 1.4, 0.5);
        if (p) { p.vx = ax * 3 + ox * 3; p.vy = rnd(0, 2); p.vz = az * 3 + oz * 3; p.grav = 9; }
        break;
      }
      case 'fire': case 'dragon': {
        const p = K.pt(SH.flame, x + ox, y + oy, z + oz, rnd(0.2, 0.35), R * 0.9, R * 0.25, B.main, B.edge, 1.35); if (p) { p.vy = rnd(1, 2.4); p.vx = ax; p.vz = az; p.toward(B.edge, 1.5); }
        if (Math.random() < 0.3) { const q = K.pt(SH.streak, x + ox, y + oy, z + oz, rnd(0.3, 0.6), 0.05, 0.02, WHITE, B.alt, 2.2); if (q) { q.vx = rnd(-1.5, 1.5) + ax * 2; q.vy = rnd(1.5, 3); q.vz = rnd(-1.5, 1.5) + az * 2; q.mode = MODE.vel; q.stretch = 0.08; q.asp = 0.5; } }
        break;
      }
      case 'ice': case 'aurora': {
        const p = K.pt(Math.random() < 0.6 ? SH.spark : SH.flake, x + ox * 1.3, y + oy * 1.3, z + oz * 1.3, rnd(0.25, 0.5), R * 0.45, 0.02, WHITE, B.spill === 'aurora' ? (Math.random() < 0.5 ? B.alt : B.edge) : B.main, 2.2);
        if (p) { p.spin = rnd(-3, 3); p.vy = rnd(-0.3, 0.3); }
        break;
      }
      case 'elec': {
        const p = K.pt(SH.spark, x + ox * 1.5, y + oy * 1.5, z + oz * 1.5, 0.1, R * 0.7, 0.02, WHITE, B.main, 2.6); if (p) p.rot = Math.random() * 6;
        break;
      }
      case 'ringed': {
        const p = K.pt(SH.spark, x + ox * 1.4, y + oy * 1.4, z + oz * 1.4, 0.3, R * 0.4, 0.02, WHITE, Math.random() < 0.5 ? B.alt : B.main, 2); if (p) p.rot = Math.random() * 6;
        break;
      }
      case 'drain': case 'none': break;
      default: {
        const p = K.pt(SH.streak, x + ox, y + oy, z + oz, rnd(0.2, 0.4), R * 0.25, R * 0.08, WHITE, B.main, 2.2);
        if (p) { p.vx = ax * rnd(4, 9) + ox * 4; p.vy = oy * 4; p.vz = az * rnd(4, 9) + oz * 4; p.mode = MODE.vel; p.stretch = 0.06; p.asp = 0.5; }
        if (B.spill === 'leaf' && Math.random() < 0.4) { const q = K.pt(SH.leaf, x + ox, y + oy, z + oz, 0.6, R * 0.35, R * 0.3, B.main, B.edge, 1, 0); if (q) { q.vx = ox * 3; q.vy = rnd(0, 2); q.vz = oz * 3; q.spin = rnd(-8, 8); q.drag = 2; } }
      }
    }
  }

  /** a laser / beam firing from several points at once (Blastoise's two cannons, Mega Blastoise's three, Mewtwo's hands):
   *  a stream from each, leaving along the aim and bending in to meet at the merge point M, where the one beam the sim aims
   *  at the crosshair carries on (MonView originPts / originN / originW) */
  private feeders(s: St, side: number, B: ReturnType<typeof beamStyle>, mx: number, my: number, mz: number, R0: number, fade: number) {
    const m = this.mons[side], n = m && m.originMove ? m.originN : 0, P = this.P;
    const rigs = (s.feed ??= []);
    for (let i = 0; i < n; i++) {
      const r = rigs[i] ?? (rigs[i] = this.takeLaser(s));
      if (!r) continue;
      const p = m!.originPts[i], dir = m!.originDirW, c = Math.hypot(mx - p.x, my - p.y, mz - p.z) * 0.45;
      const cx = p.x + dir.x * c, cy = p.y + dir.y * c, cz = p.z + dir.z * c;
      const X = this.fX, Y = this.fY, Z = this.fZ, R = this.fR;
      let L = 0;
      for (let j = 0; j < FEED; j++) {
        const t = j / (FEED - 1), a = (1 - t) * (1 - t), q = 2 * (1 - t) * t, w = t * t;
        X[j] = a * p.x + q * cx + w * mx; Y[j] = a * p.y + q * cy + w * my; Z[j] = a * p.z + q * cz + w * mz;
        if (j) L += Math.hypot(X[j] - X[j - 1], Y[j] - Y[j - 1], Z[j] - Z[j - 1]);
        R[j] = R0 * (0.6 + 0.25 * t);
      }
      r.build(X, Y, Z, R, FEED);
      r.set(B.mainK, B.edge, B.coreK, B.alt, B.style, fade);
      r.u.len.value = L; r.mesh.visible = true;
      P.bill(1, p.x, p.y, p.z, R0 * 1.4, R0 * 1.4, 0, SH.glow, 0, 0, B.main, 0.9, 1, B.edge, 1, 0.4 * fade);
    }
    for (let i = n; i < rigs.length; i++) { const r = rigs[i]; if (r) { r.mesh.visible = false; r.busy = null; } }
    if (rigs.length > n) rigs.length = n;
  }

  // ================================================================ instant beams (arch 'beam')
  private beam(s: St, x: any, dt: number) {
    if (!s.rig) s.rig = this.takeLaser(x);
    const rig = s.rig as LaserRig | null;
    const B = beamStyle(x.move), P = this.P, K = this.K;
    s.t += dt;
    const ax = Math.cos(x.ang), ay = Math.sin(x.ang);
    const M = this.mouth(x.side, ax, ay, this.tv, x.move?.id), mx = M.x, my = M.y, mz = M.z;
    const fm = this.monOf(1 - x.side);
    const L = x.len / PX, ex = wx(x.x + ax * x.len), ez = wz(x.y + BEAM_LIFT + ay * x.len);
    const ey = x.h0 !== undefined ? (x.h0 + Math.tan(x.pitch || 0) * x.len) / PX : fm ? my + (fm.centre.y - my) * 0.8 : my;
    const k = 1 - clamp((x.t - x.dur * 0.4) / (x.dur * 0.6), 0, 1), grow = clamp(x.t / 0.06, 0, 1);
    const R0 = ((x.w * 0.5) / PX) * Math.max(0.15, k) * (0.5 + 0.5 * grow);
    if (rig) {
      const X = this.X, Y = this.Y, Z = this.Z, D = this.D, R = this.Rr;
      X[0] = mx; Y[0] = my; Z[0] = mz; X[1] = mx + (ex - mx) * grow; Y[1] = my + (ey - my) * grow; Z[1] = mz + (ez - mz) * grow; D[0] = 0; D[1] = L;
      R[0] = R0 * 0.6; R[1] = R0;
      rig.build(X, Y, Z, R, 2);
      rig.set(B.mainK, B.edge, B.coreK, B.alt, B.style, k);
      rig.u.len.value = L; rig.mesh.visible = true;
    }
    this.feeders(s, x.side, B, mx, my, mz, R0, k);
    P.line(1, mx, my, mz, ex, ey, ez, R0 * 2.6, SH.band, 0, B.main, 0.7 * k, 1, B.edge, 0.6, 0.6 * k);
    P.bill(1, mx, my, mz, R0 * 3, R0 * 3, s.t * 3, SH.flare, 0, 0, WHITE, 1.4, 1, B.main, 1.3, 0.8 * k);
    if (s.fresh) {
      K.flash(ex, ey, ez, R0 * 2.5 + 0.3, B.main, 0.15, 2.2);
      K.ringB(ex, ey, ez, 0.2, 1.2 + R0 * 2, 0.3, B.main, 2);
      K.sparks(ex, ey, ez, 8, -ax, 0.3, -ay, 0.9, 6, B.main, 0.35);
    }
    // drains: green motes stream back from the target into the user
    if (B.spill === 'drain') {
      s.e -= dt;
      if (s.e <= 0) {
        s.e = 0.02;
        for (let i = 0; i < 2; i++) {
          const u = Math.random(), sx = ex + rnd(-0.4, 0.4), sy = ey + rnd(-0.4, 0.4), sz = ez + rnd(-0.4, 0.4);
          const p = K.pt(SH.glow, sx, sy, sz, 0.45, 0.14, 0.05, B.main, B.edge, 2); if (!p) break;
          p.vx = (mx - sx) / 0.45; p.vy = (my - sy) / 0.45 + rnd(-1, 1); p.vz = (mz - sz) / 0.45; p.fadeIn = 0.05; void u;
        }
      }
    }
  }

  // ================================================================ areas (explosions, discharge, petal storms, roars)
  private area(s: St, a: any, dt: number) {
    const type: string = a.ground ? 'Ground' : a.move.type, S = palOf(type), K = this.K, P = this.P;
    const X = wx(a.x), Z = wz(a.y), Rm = a.r / PX, G = groundY(X, Z);
    const id = a.move.id as string;
    const boom = id === 'explosion' || id === 'selfdestruct' || id === 'mistyexplosion';
    const status = a.move.category === 'Status';
    if (s.fresh) {
      s.type = type;
      if (boom) {
        const F = id === 'mistyexplosion' ? PAL.Fairy : PAL.Fire;
        K.flash(X, G + 1, Z, 2.4, F.main, 0.2, 3);
        K.puff(X, G + 0.6, Z, 10, GREY, SMOKE_DARK, 1.3, 5, 1.3, 2.4);
        K.rockBurst(X, G + 0.3, Z, 8, 7, 0.2);
        for (let i = 0; i < 14; i++) { const p = K.pt(SH.flame, X + rnd(-1, 1), G + rnd(0.3, 1.4), Z + rnd(-1, 1), rnd(0.4, 0.7), rnd(0.6, 1.1), 0.2, F.main, F.edge, 1.5); if (!p) break; p.vx = rnd(-5, 5); p.vy = rnd(2, 6); p.vz = rnd(-5, 5); p.drag = 3; p.toward(F.edge, 1.4); }
      } else if (a.ground) {
        K.puff(X, G + 0.3, Z, 8, DUST, DUST_DARK, 0.9, 4.5, 0.9, 1);
        K.rockBurst(X, G + 0.2, Z, 6, 5, 0.16);
      } else if (!status) {
        K.flash(X, G + 0.9, Z, 1.2, S.main, 0.14);
        K.typeBits(type, X, G + 0.8, Z, 1.6);
      }
      if (type === 'Electric') for (let i = 0; i < 8; i++) { const ang = (i / 8) * 6.28 + Math.random(); K.bolt(X, G + 0.8, Z, X + Math.cos(ang) * Rm, G + rnd(0.2, 1.4), Z + Math.sin(ang) * Rm, 0.35, S.main, 0.18); }
      if (id === 'petalblizzard' || id === 'petaldance') for (let i = 0; i < 26; i++) { const ang = Math.random() * 6.28, r0 = rnd(0.2, 0.6) * Rm; const p = K.pt(SH.petal, X + Math.cos(ang) * r0, G + rnd(0.3, 1.6), Z + Math.sin(ang) * r0, rnd(0.8, 1.3), 0.15, 0.12, rgb(Math.random() < 0.5 ? '#ff9ad6' : '#ffe36b'), rgb('#e05aa8'), 1, 0); if (!p) break; p.vx = Math.cos(ang + 1.2) * 6; p.vz = Math.sin(ang + 1.2) * 6; p.vy = rnd(0, 2); p.drag = 1.5; p.spin = rnd(-6, 6); }
    }
    s.t += dt;
    const k = clamp(a.t / a.dur, 0, 1), R = Rm * Math.max(0.05, 1 - (1 - k) ** 3);
    const fade = 1 - clamp((a.t - a.dur) / 0.15, 0, 1);
    // ground shockwave following the hitbox front
    P.flat(0, X, G + 0.05, Z, R, R, s.seed * 6, SH.shock, k * 0.7, 0, status ? S.main : WHITE, 2, 1, S.main, 1.8, 0.9 * fade);
    if (!status || boom) {
      const v = boom ? OV.fire : type === 'Electric' ? OV.elec : OV.dome;
      const dc = boom && id === 'mistyexplosion' ? PAL.Fairy : boom ? PAL.Fire : S;
      K.orbs.push(X, G, Z, R * (boom ? 0.9 : 1), a.ground ? 0.3 : boom ? 0.85 : 0.6, 0, 1, 0, v, k, s.seed, 0, dc.main, boom ? 2 : 1.6, 1, dc.edge, 1.3, (boom ? 1 : 0.75) * fade * (1 - k * 0.5));
      if (!a.ground) this.glowAt(X, G + 0.9, Z, (boom ? 1.5 : 0.7) * fade * (1 - k * 0.6), dc.main);
    } else {
      // status areas (Growl, Leer...): a ring wave of the type colour
      P.bill(1, X, G + 1, Z, R * 0.6, R * 0.6, 0, SH.ring, k, 0, WHITE, 1.6, 1, S.main, 1.4, 0.7 * fade * (1 - k));
    }
    s.e -= dt;
    if (s.e <= 0 && fade > 0.5) {
      s.e = 0.03;
      const ang = Math.random() * 6.28, rx = X + Math.cos(ang) * R, rz = Z + Math.sin(ang) * R;
      if (a.ground) { if (Math.random() < 0.5) K.puff(rx, G + 0.2, rz, 1, DUST, DUST_DARK, 0.5, 1.5, 0.7, 1.2); }
      else if (type === 'Fire' || boom) { const p = K.pt(SH.flame, rx, G + 0.2, rz, 0.4, 0.5, 0.1, PAL.Fire.main, PAL.Fire.edge, 1.35); if (p) { p.vy = 2.5; p.toward(PAL.Fire.edge, 1.4); } }
      else if (!status) { const p = K.pt(SH.spark, rx, G + rnd(0.2, 1), rz, 0.3, 0.2, 0.02, WHITE, S.main, 2.2); if (p) p.rot = Math.random() * 6; }
    }
  }

  // ================================================================ telegraphs: lobs, tracking strikes, Fly's landing spot
  private mark(s: St, k: any, dt: number, b: Battle) {
    const type: string = k.move.type, S = palOf(type), P = this.P, K = this.K;
    const pr = clamp(k.t / k.delay, 0, 1), R = k.r / PX, tx = wx(k.x), tz = wz(k.y), G = groundY(tx, tz);
    if (s.fresh) { s.type = type; s.x = wx(k.sx); s.z = wz(k.sy + 24); s.h = this.chestOf(k.side); s.kind = k.kind === 'strike' ? 1 : 0; }
    s.t += dt;
    const strike = k.kind === 'strike';
    // ground reticle: fills as it locks, blinks just before it lands
    const locked = strike && k.track ? clamp((k.t - k.track) / Math.max(0.05, k.delay - k.track), 0, 1) : pr;
    const blink = pr > 0.78 && Math.floor(b.time * 18) % 2 === 0 ? 0.45 : 1;
    const rr = R * (strike ? 1.12 - 0.12 * pr : 1);
    P.flat(0, tx, G + 0.06, tz, rr, rr, b.time * (strike ? 1.2 : 0.4), SH.reticle, 0, locked, k.land ? WHITE : S.core, 1.6, 1, S.main, 1.6, 0.9 * blink);
    if (!strike && pr > 0.2) P.flat(0, tx, G + 0.05, tz, R * 0.9, R * 0.9, 0, SH.glow, 0, 0, S.main, 0.8, 1, S.edge, 1, 0.3 * pr);
    if (strike) {
      // a column of light gathering over the target as it locks
      if (!k.land && locked > 0) P.pillar(1, tx, G, tz, R * 0.35 * locked, 2.2, SH.pillar, 0, 0, WHITE, 1.2, 1, S.main, 1.3, 0.5 * locked);
      return;
    }
    // something thrown: arcs from the thrower to the spot
    const ox = s.x + (tx - s.x) * pr, oz = s.z + (tz - s.z) * pr, oy = s.h * (1 - pr) + G * pr + Math.sin(pr * Math.PI) * (2.2 + R) + 0.1;
    const vx = tx - s.x, vz = tz - s.z, vy = (Math.cos(pr * Math.PI) * Math.PI * (2.2 + R)) - s.h + G;
    const sz = 0.2 + R * 0.12;
    if (k.kind === 'hazard' && (k.move.id === 'stealthrock')) { if (!s.q) s.q = new Quaternion(); this.tq.setFromAxisAngle(this.tv.set(1, 0.3, 0).normalize(), dt * 8); s.q.premultiply(this.tq); K.rocks.push(ox, oy, oz, sz, 1.4, s.q, ROCK); }
    else if (type === 'Rock' || (k.move.id === 'dracometeor')) {
      if (!s.q) s.q = new Quaternion();
      this.tq.setFromAxisAngle(this.tv.set(1, 0, 0.5).normalize(), dt * 7); s.q.premultiply(this.tq);
      K.rocks.push(ox, oy, oz, sz * 1.5, 0.9, s.q, type === 'Rock' ? ROCK : rgb('#7a5a8a'));
      if (k.move.id === 'dracometeor') P.bill(1, ox, oy, oz, sz * 3, sz * 3, 0, SH.glow, 0, 0, PAL.Dragon.main, 1.4, 1, PAL.Dragon.edge, 1, 0.8);
    } else {
      const v = ORB_V[type] ?? OV.energy;
      K.orbs.push(ox, oy, oz, sz, 1.2, vx, vy, vz, v, 0, s.seed, 0, S.main, v === OV.goo || v === OV.water ? 1 : 1.6, 1, v === OV.dark ? S.deep : S.edge, 1.2, 1);
      if (v !== OV.goo) P.bill(1, ox, oy, oz, sz * 2.4, sz * 2.4, 0, SH.glow, 0, 0, S.main, 1, 1, S.edge, 1, 0.5);
    }
    s.e -= dt;
    if (s.e <= 0) { s.e = 0.02 / P.density; this.trail(type, type === 'Rock' ? PK.rock : PK.orb, ox, oy, oz, 0, 0, sz, s); }
  }

  /** what a strike / lob does when it lands */
  private landed(k: any, s: St) {
    const type: string = k.move.type, S = palOf(type), K = this.K, id = k.move.id as string;
    const x = wx(k.x), z = wz(k.y), R = k.r / PX, G = groundY(x, z);
    if (k.land) { K.shock(x, z, 0.3, R * 1.6, 0.4, WHITE, 1.6, 0, G + 0.06); K.puff(x, G + 0.2, z, 6, GREY, SMOKE_DARK, 0.6, 3, 0.6, 0.4); return; }
    if (k.kind === 'hazard' || k.kind === 'trap') { K.shock(x, z, 0.2, R * 1.3, 0.35, S.main, 1.8, 0, G + 0.06); K.puff(x, G + 0.2, z, 3, S.core, S.edge, 0.4, 1.5, 0.5, 0.5); return; }
    K.shock(x, z, 0.3, R * 1.5, 0.45, S.main, 2.2, 0, G + 0.06);
    if (k.kind === 'lob') {
      K.pop(type, x, G + 0.3, z, 1.2 + R * 0.6);
      if (type === 'Rock') K.rockBurst(x, G + 0.3, z, 6, 4, 0.18);
      if (id === 'dracometeor' || id === 'eruption') { K.flash(x, G + 0.8, z, 1.4, PAL.Fire.main, 0.18); K.typeBits('Fire', x, G + 0.4, z, 1.6); K.rockBurst(x, G + 0.3, z, 4, 4, 0.15, rgb('#5a4040')); }
      if (type === 'Poison' || type === 'Ground' || type === 'Water') this.P.flat(0, x, G + 0.04, z, R, R, s.seed * 6, SH.wet, 0, 0, S.main, 0.8, 0, S.deep, 0.8, 0.0);
      return;
    }
    // tracking strikes
    if (type === 'Electric') { K.lightning(x, z, G + 0.1, S.main, 1 + R * 0.3); return; }
    if (type === 'Psychic') {
      const p = K.pt(SH.sigil, x, G + 0.07, z, 0.7, R * 0.6, R * 1.5, S.core, S.main, 2, 1, 0); if (p) { p.mode = MODE.ground; p.ease = 1; p.fadePow = 2; p.spin = 1.5; }
      const q = K.pt(SH.pillar, x, G, z, 0.45, R * 0.9, R * 0.5, WHITE, S.main, 1.8); if (q) { q.mode = MODE.pillar; q.asp = 3.5 / Math.max(0.3, R * 0.9); q.fadePow = 1.2; }
      for (let i = 0; i < 3; i++) K.ringB(x, G + 0.8 + i * 0.5, z, 0.3, R * 1.4, 0.45, S.main, 1.8, i * 0.06);
      K.typeBits('Psychic', x, G + 1, z, 1.4);
      return;
    }
    if (id === 'stoneedge' || id === 'rocktomb' || type === 'Rock') {
      const n = id === 'stoneedge' ? 7 : 5;
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + Math.random(), d = i === 0 ? 0 : rnd(0.3, 0.8) * R; K.spike(x + Math.cos(a) * d, z + Math.sin(a) * d, rnd(0.9, 1.8) * (i === 0 ? 1.4 : 1), rnd(0.22, 0.34), false, rnd(0.8, 1.1), ROCK, ROCK, G); }
      K.puff(x, G + 0.2, z, 6, DUST, DUST_DARK, 0.7, 3, 0.8, 0.8); K.rockBurst(x, G + 0.3, z, 5, 4, 0.12);
      return;
    }
    if (type === 'Ice') {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28 + Math.random(), d = i === 0 ? 0 : rnd(0.3, 0.8) * R; K.spike(x + Math.cos(a) * d, z + Math.sin(a) * d, rnd(0.8, 1.6) * (i === 0 ? 1.4 : 1), rnd(0.18, 0.28), true, rnd(0.8, 1.1), S.main, S.edge, G); }
      K.typeBits('Ice', x, G + 0.6, z, 1.6);
      return;
    }
    if (type === 'Ground') {
      const q = K.pt(SH.pillar, x, G, z, 0.5, R * 0.8, R * 0.4, PAL.Fire.core, rgb('#c86a2a'), 1.6); if (q) { q.mode = MODE.pillar; q.asp = 3 / Math.max(0.3, R * 0.8); q.fadePow = 1.2; }
      K.rockBurst(x, G + 0.3, z, 7, 3.5, 0.16, ROCK, 7); K.puff(x, G + 0.2, z, 7, DUST, DUST_DARK, 0.8, 3, 0.9, 1.4);
      this.crack(x, z, R * 1.2, s.seed);
      return;
    }
    if (type === 'Ghost' || type === 'Dark') {
      const q = K.pt(SH.pillar, x, G, z, 0.55, R * 0.8, R * 0.5, S.main, S.deep, 1.6); if (q) { q.mode = MODE.pillar; q.asp = 3 / Math.max(0.3, R * 0.8); }
      K.typeBits(type, x, G + 0.8, z, 1.8);
      return;
    }
    const q = K.pt(SH.pillar, x, G, z, 0.45, R * 0.8, R * 0.4, WHITE, S.main, 1.8); if (q) { q.mode = MODE.pillar; q.asp = 3 / Math.max(0.3, R * 0.8); q.fadePow = 1.2; }
    K.typeBits(type, x, G + 0.6, z, 1.6);
  }

  // ================================================================ field traps (powders, vortexes, webs, fire spin)
  private trap(s: St, t: any, dt: number, b: Battle) {
    const col = cssRGB(t.col), type: string = t.mul ? t.move.type : nearestType(t.col), S = palOf(type), K = this.K, P = this.P;
    const R = (t.r * 0.79) / PX, X = wx(t.x), Z = wz(t.y), id = t.move.id as string, G = groundY(X, Z);
    const life = clamp(Math.min(t.t / 0.25, (t.dur - t.t) / 0.4), 0, 1);
    const flash = t.flashT > 0 ? 1.8 : 1;
    const web = id === 'stringshot' || id === 'electroweb' || id === 'thunderwave' || id === 'toxicthread';
    // boundary ring (the hitbox edge) + the patch itself
    P.flat(0, X, G + 0.05, Z, R * life, R * life, 0, SH.ring, 0.75, 0, WHITE, 1.2 * flash, 1, col, 1.4 * flash, 0.8);
    if (t.pull) P.flat(0, X, G + 0.045, Z, R * life, R * life, 0, SH.vortex, 0, 2.6, col, 1.3 * flash, 0.6, S.edge, 1, 0.85);
    else if (web) P.flat(0, X, G + 0.045, Z, R * life, R * life, s.seed * 6, SH.web, 0, 0, id === 'stringshot' || id === 'toxicthread' ? WHITE : col, 1.4 * flash, 0.5, col, 1, 0.85);
    else P.flat(0, X, G + 0.045, Z, R * life * 1.02, R * life * 1.02, b.time * 0.1, SH.powder, 0, 0, col, 1.1 * flash, 0.25, S.edge, 0.8, 0.55);
    s.e -= dt;
    if (s.e > 0) return;
    const d = P.density;
    if (t.pull) {
      // vortex: a column of matter spiralling up the middle
      s.e = 0.02 / d;
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * 6.28, rr = rnd(0.3, 1) * R, h = G + rnd(0, 0.4);
        const px = X + Math.cos(a) * rr, pz = Z + Math.sin(a) * rr, tvx = -Math.sin(a) * 4, tvz = Math.cos(a) * 4;
        let p;
        if (type === 'Fire') { p = K.pt(SH.flame, px, h, pz, 0.6, 0.45, 0.1, S.main, S.edge, 1.35); p?.toward(S.edge, 1.5); }
        else if (type === 'Water') p = K.pt(Math.random() < 0.5 ? SH.drop : SH.bubble, px, h, pz, 0.7, 0.16, 0.08, S.core, S.main, 1.5, 0.4);
        else if (type === 'Ground' || type === 'Rock') p = K.pt(SH.smoke, px, h, pz, 0.8, 0.35, 0.6, DUST, DUST_DARK, 1, 0);
        else if (type === 'Grass') p = K.pt(SH.leaf, px, h, pz, 0.9, 0.14, 0.12, S.main, S.edge, 1, 0);
        else if (type === 'Ice') p = K.pt(SH.flake, px, h, pz, 0.9, 0.12, 0.06, WHITE, S.main, 1.8);
        else if (type === 'Bug') p = K.pt(SH.bit, px, h, pz, 0.8, 0.06, 0.06, S.main, S.deep, 1, 0);
        else p = K.pt(SH.streak, px, h, pz, 0.6, 0.18, 0.05, WHITE, S.main, 1.6);
        if (!p) break;
        p.vx = tvx; p.vz = tvz; p.vy = rnd(2, 3.5); p.drag = 0.6; p.spin = 8;
        if (p.shape === SH.streak) { p.mode = MODE.vel; p.stretch = 0.12; p.asp = 0.4; }
      }
    } else if (t.mul) {
      // damaging non-pull patch (Fire Spin without pull, Grass Knot...): its type rising from the floor
      s.e = 0.05 / d;
      const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R;
      K.typeBits(type, X + Math.cos(a) * rr, G + 0.15, Z + Math.sin(a) * rr, 0.4);
    } else if (web) {
      s.e = 0.08 / d;
      if (type === 'Electric') { const a = Math.random() * 6.28, rr = Math.random() * R; K.bolt(X + Math.cos(a) * rr, G + 0.1, Z + Math.sin(a) * rr, X + Math.cos(a + 0.6) * rr * 0.6, G + 0.1, Z + Math.sin(a + 0.6) * rr * 0.6, 0.15, S.main, 0.1); }
    } else {
      // status powder / gas: drifting motes and toon cloud puffs, kept low and readable
      s.e = 0.06 / d;
      const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R * 0.9;
      const gas = id === 'toxic' || id === 'poisongas' || id === 'smog' || id === 'smokescreen' || id === 'clearsmog';
      if (gas) { const p = K.pt(SH.smoke, X + Math.cos(a) * rr, G + 0.25, Z + Math.sin(a) * rr, 1.2, 0.4, 0.9, col, S.deep, 1, 0); if (p) { p.vy = 0.4; p.a = 0.75; p.drag = 1; } }
      else {
        const p = K.pt(id === 'leechseed' ? SH.leaf : SH.glow, X + Math.cos(a) * rr, G + rnd(0.1, 0.6), Z + Math.sin(a) * rr, rnd(0.9, 1.4), 0.07, 0.04, col, S.edge, 1.8, 0.7);
        if (p) { p.vy = rnd(0.3, 0.8); p.vx = rnd(-0.2, 0.2); p.vz = rnd(-0.2, 0.2); p.fadeIn = 0.2; p.spin = rnd(-3, 3); }
        if (Math.random() < 0.3) { const q = K.pt(SH.spark, X + Math.cos(a) * rr, G + rnd(0.2, 0.9), Z + Math.sin(a) * rr, 0.5, 0.1, 0.02, WHITE, col, 2); if (q) q.fadeIn = 0.15; }
      }
    }
  }

  // ================================================================ hazards (Stealth Rock, Spikes, Toxic Spikes, Sticky Web)
  private hazard(s: St, h: any, dt: number, b: Battle) {
    const X = wx(h.x), Z = wz(h.y), K = this.K, P = this.P, G = groundY(X, Z);
    const own = h.owner === 0 ? rgb('#f08a8a') : rgb('#7fd0e8');
    if (s.fresh) { s.q = new Quaternion().setFromAxisAngle(this.tv.set(rnd(-1, 1), 1, rnd(-1, 1)).normalize(), rnd(0, 6)); K.puff(X, G + 0.2, Z, 2, GREY, SMOKE_DARK, 0.3, 1, 0.4, 0.4); }
    s.t += dt;
    if (h.kind === 'stickyweb') { P.flat(0, X, G + 0.045, Z, h.r / PX, h.r / PX, s.seed * 6, SH.web, 0, 0, WHITE, 1.1, 0.3, rgb('#d8d0a0'), 1, 0.8); return; }
    P.flat(0, X, G + 0.04, Z, 0.42, 0.42, 0, SH.ring, 0.6, 0, own, 1.2, 1, own, 1, 0.35);
    if (h.kind === 'stealthrock') {
      const y = G + 0.55 + Math.sin(b.time * 2 + s.seed * 9) * 0.08;
      this.tq.setFromAxisAngle(this.tv.set(0, 1, 0), dt * 0.8); s.q!.premultiply(this.tq);
      K.rocks.push(X, y, Z, 0.17, 1.7, s.q!, ROCK);
      s.e -= dt;
      if (s.e <= 0) { s.e = rnd(0.6, 1.4); const p = K.pt(SH.spark, X + rnd(-0.1, 0.1), y + rnd(0, 0.25), Z + rnd(-0.1, 0.1), 0.3, 0.16, 0.02, WHITE, rgb('#ffd9a0'), 2.2); if (p) p.rot = 0.4; }
    } else {
      const c = h.kind === 'toxicspikes' ? rgb('#b45cff') : rgb('#c8ccd8');
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.28 + s.seed * 6, px = X + Math.cos(a) * 0.2, pz = Z + Math.sin(a) * 0.2;
        this.tq.setFromAxisAngle(this.tv.set(Math.cos(a), 0, Math.sin(a)), 0.25);
        K.rocks.push(px, G + 0.1, pz, 0.07, 3.2, this.tq, c);
      }
    }
  }

  // ================================================================ waves: a curling wall / sound rings rolling forward
  private wave(s: St, w: any, dt: number) {
    const type: string = w.move.type, S = palOf(type), K = this.K, P = this.P;
    const c = Math.cos(w.ang), sn = Math.sin(w.ang), front = Math.min(w.len, w.spd * w.t);
    const fade = clamp((w.len + 40 - w.spd * w.t) / 60, 0, 1) * clamp(w.t / 0.08, 0, 1);
    if (s.fresh) { s.kind = waveStyle(w.move); s.type = type; }
    s.t += dt;
    if (s.kind < 0) {
      // sound: hoops racing forward, the front one brightest
      const R = (w.w / 2 / PX) * 0.95;
      for (let j = 0; j < 3; j++) {
        const fj = front - j * 32; if (fj < 10) continue;
        const cx = wx(w.x + c * fj), cz = wz(w.y + sn * fj), rr = R * (0.55 + 0.45 * Math.min(1, fj / 140));
        P.axes(1, cx, groundY(cx, cz) + 0.95, cz, -sn * rr, 0, c * rr, 0, rr * 0.8, 0, SH.ring, 0.5 + j * 0.15, 0, WHITE, 1.6, 1, S.main, 1.5, fade * (1 - j * 0.28));
      }
      s.e -= dt;
      if (s.e <= 0) { s.e = 0.04; const u = rnd(-0.5, 0.5) * w.w, f = front + waveBow(w, u); const p = K.pt(SOUND.has(w.move.id) && type === 'Normal' ? SH.spark : SH.spark, wx(w.x + c * f - sn * u), groundY(wx(w.x + c * f - sn * u), wz(w.y + sn * f + c * u)) + rnd(0.3, 1.6), wz(w.y + sn * f + c * u), 0.4, 0.14, 0.02, WHITE, S.main, 2); if (p) { p.vx = c * 3; p.vz = sn * 3; } }
      return;
    }
    if (!s.rig) { for (const r of this.waves) if (!r.busy) { r.busy = w; s.rig = r; break; } }
    const rig = s.rig as WaveRig | null;
    const style = s.kind, H = (style === WS.water ? 1.8 : style === WS.dark ? 1.6 : 1.4) * (0.75 + 0.25 * Math.min(1, w.w / 140));
    if (rig) {
      const u = rig.u, pal = style === WS.water ? PAL.Water : S;
      if (s.fresh || rig.u.seed.value === 0) { u.seed.value = rnd(1, 9); }
      u.main.value.setRGB(...(pal.main.map((v) => v * (style === WS.dark ? 1.4 : 1.15)) as RGB)); u.edge.value.setRGB(...((style === WS.dark ? pal.deep : pal.edge))); u.core.value.setRGB(...pal.core);
      u.style.value = style; u.k.value = fade;
      const A = rig.pos;
      for (let i = 0; i <= WN; i++) {
        const uu = (i / WN - 0.5) * w.w, f = front + waveBow(w, uu);
        const X = wx(w.x + c * f - sn * uu), Z = wz(w.y + sn * f + c * uu), gw = groundY(X, Z);
        for (let j = 0; j <= WM; j++) {
          const v = j / WM, fo = style === WS.water ? H * (0.5 * v * v - 0.12 * v) : H * 0.18 * v, o = (j * (WN + 1) + i) * 3;
          A[o] = X + c * fo; A[o + 1] = gw + H * v * (0.3 + 0.7 * fade); A[o + 2] = Z + sn * fo;
        }
      }
      rig.mesh.geometry.attributes.position.needsUpdate = true; rig.mesh.visible = true;
    }
    s.e -= dt;
    if (s.e <= 0 && fade > 0.2) {
      s.e = 0.02 / P.density;
      const uu = rnd(-0.5, 0.5) * w.w, f = front + waveBow(w, uu), X = wx(w.x + c * f - sn * uu), Z = wz(w.y + sn * f + c * uu), G = groundY(X, Z);
      if (style === WS.water) {
        const p = K.pt(SH.drop, X + c * H * 0.4, G + H * 0.95, Z + sn * H * 0.4, 0.55, 0.16, 0.08, PAL.Water.core, PAL.Water.main, 1.4, 0.4); if (p) { p.vx = c * 3 + rnd(-1, 1); p.vy = rnd(1.5, 3); p.vz = sn * 3 + rnd(-1, 1); p.grav = 8; }
        if (Math.random() < 0.3) K.puff(X, G + 0.15, Z, 1, rgb('#f4fbff'), PAL.Water.main, 0.5, 1, 0.6, 0.5);
      } else if (style === WS.dark) { const p = K.pt(SH.smoke, X, G + rnd(0.2, H), Z, 0.6, 0.35, 0.7, S.edge, S.deep, 1, 0); if (p) { p.vx = c * 1.5; p.vy = 0.4; p.vz = sn * 1.5; } }
      else if (style === WS.ice) { const p = K.pt(SH.flake, X, G + rnd(0.2, H), Z, 0.7, 0.13, 0.06, WHITE, S.main, 1.8); if (p) { p.vx = c * 4; p.vz = sn * 4; p.spin = 4; } }
      else if (style === WS.fire) { const p = K.pt(SH.flame, X, G + rnd(0, 0.5), Z, 0.45, 0.45, 0.1, S.main, S.edge, 1.35); if (p) { p.vy = 2.5; p.toward(S.edge, 1.5); } }
      else if (style === WS.elec) K.bolt(X, G + rnd(0.1, H), Z, X + rnd(-0.8, 0.8), G + rnd(0.1, H), Z + rnd(-0.8, 0.8), 0.15, S.main, 0.08);
      else { const p = K.pt(SH.streak, X, G + rnd(0.2, H), Z, 0.35, 0.2, 0.05, WHITE, S.main, 1.6); if (p) { p.vx = c * 7; p.vz = sn * 7; p.mode = MODE.vel; p.stretch = 0.1; p.asp = 0.35; } }
    }
  }

  // ================================================================ arena sweeps: warning band, then a front across the arena
  private sweep(s: St, w: any, dt: number, b: Battle) {
    const ar = b.arena, kind = w.kind as string, K = this.K;
    const col = cssRGB(SWEEP_COL[kind] ?? '#3d9bff');
    if (!s.rig) { for (const r of this.sweepRigs) if (!r.busy) { r.busy = w; s.rig = r; break; } }
    const rig = s.rig as SweepRig | null;
    const span = w.horiz ? [ar.wall, ar.h - ar.wall] : [ar.wall, ar.w - ar.wall];
    const spanLen = (span[1] - span[0]) / PX;
    const H = ({ water: 3.4, mud: 2.6, sludge: 2.4, heat: 3.0, quake: 0.1 } as Record<string, number>)[kind] ?? 3;
    if (rig) {
      rig.u.col.value.setRGB(col[0], col[1], col[2]); rig.u.kind.value = kind === 'heat' ? 1 : kind === 'water' ? 0 : 0.2; rig.u.H.value = H;
      const band = rig.band;
      if (w.t < w.warn) {
        band.visible = true;
        const e = w.entry, depth = 1.6;
        if (w.horiz) { band.position.set(wx(e) + (w.dir > 0 ? depth / 2 : -depth / 2), 0.05, (wz(span[0]) + wz(span[1])) / 2); band.scale.set(depth, spanLen, 1); band.rotation.set(-Math.PI / 2, 0, Math.PI / 2); }
        else { band.position.set((wx(span[0]) + wx(span[1])) / 2, 0.05, wz(e) + (w.dir > 0 ? depth / 2 : -depth / 2)); band.scale.set(spanLen, depth, 1); band.rotation.set(-Math.PI / 2, 0, 0); }
      } else band.visible = false;
      // fronts: one wall per gap-free stretch
      const live = w.t >= w.warn && !w.dead && kind !== 'quake';
      let fi = 0;
      if (live) {
        let a = span[0];
        const gaps = w.gaps as [number, number][];
        const cut = (s0: number, s1: number) => {
          if (fi >= rig.fronts.length || s1 <= s0) return;
          const m = rig.fronts[fi++], len = (s1 - s0) / PX, mid = (s0 + s1) / 2;
          m.visible = true; m.scale.set(len, H, 1); m.position.y = H / 2;
          if (w.horiz) { m.position.x = wx(w.u); m.position.z = wz(mid); m.rotation.set(0, Math.PI / 2, 0); }
          else { m.position.z = wz(w.u); m.position.x = wx(mid); m.rotation.set(0, 0, 0); }
        };
        for (let i = 0; i < gaps.length; i++) { const g = gaps[i]; if (g[0] > a) cut(a, g[0]); a = Math.max(a, g[1]); }
        if (a < span[1]) cut(a, span[1]);
      }
      for (let i = fi; i < rig.fronts.length; i++) rig.fronts[i].visible = false;
    }
    if (w.t >= w.warn && !w.dead) {
      s.e -= dt;
      if (s.e <= 0) {
        s.e = 0.012 / this.P.density;
        const p = rnd(span[0], span[1]);
        if (!inSweepGap(w, p)) {
          const X = w.horiz ? wx(w.u) : wx(p), Z = w.horiz ? wz(p) : wz(w.u), ux = w.horiz ? w.dir : 0, uz = w.horiz ? 0 : w.dir;
          if (kind === 'quake') {
            K.puff(X, 0.2, Z, 1, DUST, DUST_DARK, 0.6, 1.5, 0.9, 1.6);
            if (Math.random() < 0.25) K.rocks.fling(X, 0.2, Z, ux * rnd(1, 3), rnd(4, 7), uz * rnd(1, 3), rnd(0.1, 0.22), 1.4, ROCK);
          } else if (kind === 'heat') { const q = K.pt(SH.flame, X, rnd(0.2, H * 0.8), Z, 0.5, 0.6, 0.15, PAL.Fire.main, PAL.Fire.edge, 1.35); if (q) { q.vx = ux * 4; q.vy = rnd(1, 3); q.vz = uz * 4; q.toward(PAL.Fire.edge, 1.4); } }
          else { const q = K.pt(SH.drop, X, H * rnd(0.7, 1), Z, 0.6, 0.2, 0.1, kind === 'water' ? PAL.Water.core : col, col, kind === 'water' ? 1.3 : 1, 0.3); if (q) { q.vx = ux * 4; q.vy = rnd(1, 4); q.vz = uz * 4; q.grav = 9; } if (Math.random() < 0.2) K.puff(X, 0.3, Z, 1, kind === 'water' ? rgb('#f4fbff') : col, col, 0.8, 1.5, 0.6, 1); }
        }
      }
    }
    // quake debris thrown up behind the front, fissures left behind
    for (const rk of w.rk ?? []) { if (this.seen.has(rk)) continue; this.seen.add(rk); K.rocks.fling(wx(rk.x), 0.1, wz(rk.y), rk.vx / PX, rnd(3, 6), rk.vy / PX, rnd(0.1, 0.2), 1.6, ROCK); }
    for (const cr of w.cr ?? []) { if (this.seen.has(cr)) continue; this.seen.add(cr); this.crack(wx(cr.x), wz(cr.y), cr.len / PX, Math.random()); }
  }

  // ================================================================ ground decals: cracks, scorch marks, puddles, dig holes
  private decal(s: St, d: any) {
    const X = wx(d.x), Z = wz(d.y), R = (d.r / PX) * 1.2, a = clamp((20 - d.t) / 3, 0, 1), P = this.P, G = groundY(X, Z);
    const shape = d.kind === 'crack' ? SH.crack : d.kind === 'hole' ? SH.hole : d.kind === 'wet' ? SH.wet : SH.scorch;
    const c = d.kind === 'wet' ? rgb('#2a4a7a') : rgb('#2a2018');
    P.flat(0, X, G + 0.035, Z, R, R, d.seed % 6.28, shape, 0, 0, c, 1, 0, BLACK, 1, a * 0.85, (d.seed % 1) * 0.9);
    if (d.kind === 'scorch' && d.t < 1.2) P.flat(0, X, G + 0.04, Z, R * 0.7, R * 0.7, 0, SH.glow, 0, 0, PAL.Fire.main, 1.6 * (1 - d.t / 1.2), 1, PAL.Fire.edge, 1, 0.8);
    void s;
  }
  private crack(x: number, z: number, len: number, seed: number) {
    const p = this.K.pt(SH.crack, x, groundY(x, z) + 0.04, z, 4, len, len, rgb('#2a2018'), BLACK, 1, 0, 0);
    if (p) { p.mode = MODE.ground; p.rot = seed * 6.28; p.fadePow = 6; p.a = 0.85; }
  }

  // ================================================================ Prism Blow style gusts
  private gust(s: St, g: any, dt: number, b: Battle) {
    const S = palOf(g.move.type), K = this.K;
    s.e -= dt;
    if (s.e > 0) return;
    s.e = 0.02;
    const e = b.sides[g.side].ent, ox = wx(e.x), oz = wz(e.y), G = groundY(ox, oz);
    for (let i = 0; i < 2; i++) {
      const a = g.ang + rnd(-g.half, g.half), d = rnd(0.3, 1.2), p = K.pt(i ? SH.petal : SH.streak, ox + Math.cos(a) * d, G + rnd(0.4, 1.4), oz + Math.sin(a) * d, (g.len / PX) / 9, 0.16, 0.12, i ? rgb('#ff9ad6') : WHITE, S.main, i ? 1 : 1.6, i ? 0 : 1);
      if (!p) break;
      p.vx = Math.cos(a) * 9; p.vz = Math.sin(a) * 9; p.spin = rnd(-6, 6);
      if (!i) { p.mode = MODE.vel; p.stretch = 0.1; p.asp = 0.35; }
    }
  }

  // ================================================================ things that just ended
  private ended(k: any, v: St, b: Battle) {
    const K = this.K;
    if (v.feed) { for (const r of v.feed) if (r) { r.mesh.visible = false; r.busy = null; } v.feed = undefined; }
    if (v.rig) {
      if (v.rig instanceof LaserRig) {
        v.rig.mesh.visible = false;
        if (k.laser) { const m = this.mouth(k.side, Math.cos(k.ang), Math.sin(k.ang), this.tv, k.move.id); K.glow(m.x, m.y, m.z, 0.4, beamStyle(k.move).main, 0.25, 1.4, 2); K.puff(m.x, m.y, m.z, 2, GREY, SMOKE_DARK, 0.3, 0.8, 0.5, 0.8); }
      } else if (v.rig instanceof WaveRig) v.rig.mesh.visible = false;
      else if (v.rig instanceof SweepRig) v.rig.release();
      v.rig.busy = null;
    }
    if (k.move && k.vx !== undefined) {
      // sized by the shot, but no bigger than the body it bursts on: Confuse Ray's wide ray (move-behaviour r 1.4) popped a
      // 2.4 m Ghost vortex over a Joltik a fifth of that
      let sc = Math.max(0.7, v.r * 4);
      const m = this.monOf(1 - k.side);
      if (m && this.alive(m) && Math.hypot(m.side.ent.x - k.x, m.side.ent.y - k.y) < (k.r || 0) + 60) sc = Math.min(sc, Math.max(0.7, 1.5 * m.height));
      K.pop(v.type, v.x, v.y, v.z, sc);
      return;
    }
    if (k.delay !== undefined && k.kind) { this.landed(k, v); return; }
    if (k.kind === 'stealthrock' && b) { K.rockBurst(wx(k.x), groundY(wx(k.x), wz(k.y)) + 0.5, wz(k.y), 4, 3, 0.1); K.puff(wx(k.x), groundY(wx(k.x), wz(k.y)) + 0.4, wz(k.y), 2, DUST, DUST_DARK, 0.3, 1, 0.5, 0.4); return; }
    if (k.every !== undefined && k.move) { const c = cssRGB(k.col); K.puff(wx(k.x), groundY(wx(k.x), wz(k.y)) + 0.2, wz(k.y), 4, c, palOf(nearestType(k.col)).edge, 0.6, 1.6, 0.6, 0.4); }
  }

  // ================================================================ the sim's one-shot cues (PMDO sheet names) -> 3D
  private cue(f: any, b: Battle) {
    const K = this.K, P = this.P;
    if (f.spark) {
      // pixel shards with a velocity (sim px / s)
      const near = this.nearestMon(f.x, f.y + 20);
      const y = near.m && near.d < 120 ? near.m.centre.y + rnd(-0.2, 0.3) : groundY(wx(f.x), wz(f.y + 20)) + rnd(0.4, 1.4);
      const c = cssRGB(f.col);
      if (f.home) { const p = K.pt(SH.spark, wx(f.x), y - 0.4, wz(f.y + 20), f.life, 0.12, 0.02, WHITE, c, 2.2); if (p) { p.vx = f.vx / PX; p.vy = -f.vy / PX; } return; }
      const p = K.pt(SH.streak, wx(f.x), y, wz(f.y + 20), f.life * 1.2, 0.08, 0.03, WHITE, c, 2.4);
      if (p) { p.vx = f.vx / PX; p.vy = rnd(0.5, 3); p.vz = (f.vy / PX) * 0.5; p.mode = MODE.vel; p.stretch = 0.06; p.asp = 0.5; p.grav = 6; p.drag = 1.5; }
      return;
    }
    if (f.column) {
      const X = wx(f.x), Z = wz(f.y);
      if (/Lightning|Thunder/.test(f.column)) { K.lightning(X, Z, groundY(X, Z) + 0.5, PAL.Electric.main, 0.9, groundY(X, Z)); return; }
      const c = /Pink/.test(f.column) ? PAL.Fairy : palOf(cueType(f.column));
      const p = K.pt(SH.pillar, X, groundY(X, Z), Z, f.life || 0.5, 1.1, 1.3, WHITE, c.main, 2); if (p) { p.mode = MODE.pillar; p.asp = 5; p.fadeIn = 0.1; }
      return;
    }
    const name: string = f.name || '';
    if (name === 'Emote_Shock' || name === 'Emote_Sweating' || name === 'Emote_Glowing') return;
    // where: on a mon if it's near one (on the side facing whoever hit it), else at the point
    let X = wx(f.x), Z = wz(f.y + 16), Y = groundY(X, Z) + 0.6, H = 1, radius = 0.5;
    let dx = 0, dz = 0, target: MonView | undefined;
    const follow = f.follow !== undefined ? this.mons[f.follow] : undefined;
    const near = follow ? { m: follow, d: 0 } : this.nearestMon(f.x, f.y + 24);
    const own = !follow && near.m && near.m.side.ent.act && near.m.side.ent.act.fired && Math.hypot(near.m.side.ent.x - f.x, near.m.side.ent.y - f.y) > 20;
    if (own && near.m) { Y = near.m.centre.y; const e = near.m.side.ent, l = Math.hypot(e.aimX, e.aimY) || 1; dx = e.aimX / l; dz = e.aimY / l; radius = near.m.radius * 0.6; H = near.m.height; }
    else if (near.m && near.d < 100) {
      target = near.m; H = target.height; radius = target.radius;
      const other = this.mons.find((m) => m !== target);
      Y = target.centre.y;
      if (other) { dx = target.root.position.x - other.root.position.x; dz = target.root.position.z - other.root.position.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
      if (follow) { X = target.root.position.x; Z = target.root.position.z; }
      else { X = target.root.position.x - dx * radius * 0.7; Z = target.root.position.z - dz * radius * 0.7; }
    }
    const scale = (f.scale ?? 2) / 2, g0 = groundY(X, Z);
    const ctype = cueType(name), S = palOf(ctype);
    const atkType = target ? this.lastType[1 - target.side.idx] ?? ctype : own && near.m ? this.lastType[near.m.side.idx] : ctype;

    if (/^Hit_/.test(name)) {
      // sized by the hit's tier (juice.ts TIERS: light 0.8 .. massive 1.5); without its record (a guest's cue can beat the
      // snapshot that carries it) a super-effective hit is the 1.25 its tier would give
      const super_ = /Super/.test(name), T = palOf(atkType), k = (target && this.tierSpark(b, target.side.idx)) || (super_ ? 1.25 : 1);
      K.impact(X, Y, Z, dx, 0, dz, atkType, k * Math.max(0.6, scale), super_); if (super_) K.flash(X, Y, Z, 0.9, T.main, 0.12, 2.4); return;
    }
    if (/^Mega_Background/.test(name)) {
      if (/White/.test(name)) {
        const p = K.pt(SH.speed, X, Y, Z, 0.18, 0.7 + scale * 0.3, 1.2 + scale * 0.6, WHITE, palOf(atkType).main, 1.5); if (p) { p.rot = Math.random() * 6; p.fadePow = 1; }
        K.ringB(X, Y, Z, 0.4, 2.6 * Math.max(0.7, scale * 2), 0.32, WHITE, 1.8);
      } else {
        const c = /Red/.test(name) ? PAL.Fire : PAL.Electric;
        K.flash(X, Y + H * 0.3, Z, 1.6, c.main, 0.25, 2.6);
        for (let i = 0; i < 3; i++) K.ringB(X, Y, Z, 0.3, 3 + i, 0.5, c.main, 2, i * 0.08);
        const p = K.pt(SH.pillar, X, g0, Z, 0.8, 1.2, 1.6, WHITE, c.main, 2); if (p) { p.mode = MODE.pillar; p.asp = 5; p.fadeIn = 0.1; }
      }
      return;
    }
    if (/^Stat_(Blue|Red)/.test(name)) { if (target) K.statChange(target.root.position.x, target.root.position.y, target.root.position.z, H, /Blue/.test(name)); return; }
    if (/^Puff_/.test(name)) {
      const pc = /White/.test(name) ? [rgb('#f4f2ee'), rgb('#a8a49c')] : /Brown/.test(name) ? [DUST, DUST_DARK] : /Black/.test(name) ? [rgb('#4a4050'), rgb('#18141c')] : [S.main, S.edge];
      const ground = !target || f.y + 24 >= (target.side.ent.y - 4);
      K.puff(X, ground ? g0 + 0.2 : g0 + (Y - g0) * 0.6, Z, Math.round(3 + scale * 4), pc[0], pc[1], 0.32 * scale + 0.25, 1.8 * scale, 0.6, 0.5);
      return;
    }
    if (/^Circle_/.test(name)) {
      if (target && !/Small|Tiny/.test(name)) K.shock(target.root.position.x, target.root.position.z, 0.3, 1.2 * scale + radius + 0.5, 0.4, S.main, 2, 0, target.root.position.y + 0.06);
      else K.ringB(X, Y, Z, 0.2, 1.4 * scale + 0.5, 0.32, S.main, 2);
      return;
    }
    if (name === 'Charge_Up') {
      for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, r = rnd(0.9, 1.7), e = rnd(-0.6, 0.9); const p = K.pt(SH.spark, X + Math.cos(a) * r, Y + e, Z + Math.sin(a) * r, 0.32, 0.16, 0.04, WHITE, palOf(atkType).main, 2.2); if (!p) break; p.vx = (-Math.cos(a) * r) / 0.32; p.vy = -e / 0.32; p.vz = (-Math.sin(a) * r) / 0.32; p.delay = i * 0.015; }
      K.glow(X, Y, Z, 0.4, palOf(atkType).main, 0.4, 1.6, 2.2);
      return;
    }
    if (/Fang|Bite|Crunch|Jaw|Super_Fang|Hyper_Fang/.test(name)) {
      const t = /Fire/.test(name) ? 'Fire' : /Ice/.test(name) ? 'Ice' : /Thunder|Yellow/.test(name) ? 'Electric' : /Poison|Purple/.test(name) ? 'Poison' : /Crunch|Red/.test(name) ? 'Dark' : atkType;
      const p = K.pt(SH.bite, X, Y, Z, 0.32, 0.75 + radius * 0.4, 0.85 + radius * 0.4, WHITE, palOf(t).main, 2.2); if (p) p.fadePow = 3;
      K.typeBits(t, X, Y, Z, 0.6);
      return;
    }
    if (/Slash|Cut|Claw|Scratch|Fury|Scissor|Blade|Swipe|Cross_Poison|X_Scissor|Psycho_Cut|Night_Slash|Leaf_Blade|Razor/.test(name)) {
      const t = /Night|Dark/.test(name) ? 'Dark' : /Psycho/.test(name) ? 'Psychic' : /Leaf|Razor_Leaf/.test(name) ? 'Grass' : /Poison/.test(name) ? 'Poison' : /Air/.test(name) ? 'Flying' : /Dragon/.test(name) ? 'Dragon' : /Shadow/.test(name) ? 'Ghost' : /Metal/.test(name) ? 'Steel' : atkType;
      const claw = /Claw|Scratch|Fury_Swipes/.test(name);
      const at = this.slashAnchor(f, X, Y, Z, target);
      K.slash(at.x, at.y, at.z, at.dx, at.dz, 0.85 + radius * 0.5, palOf(t).main, claw ? SH.claw : SH.slash);
      if (/Cross|X_Scissor/.test(name)) K.slash(at.x, at.y, at.z, at.dx, at.dz, 0.85 + radius * 0.5, palOf(t).main, SH.slash, Math.random() * 6.28 + 1.6, 0.26);
      K.sparks(at.x, at.y, at.z, 5, at.dx, 0.2, at.dz, 1, 5, palOf(t).main, 0.25);
      return;
    }
    if (/Punch|Fist|Chop|Close_Combat|Arm_Thrust|Force_Palm|Hammer|Smash|Kick|Iron_Head|Head|Strike|Hit_|Brick|Mach|Pound|Slam|Tackle|Impact|Needle_Arm|Revenge|Reversal|Rage|Feint_Hit|Assurance_Hit|Payback_Hit|Punishment_Hit|Dizzy/.test(name)) {
      const n = /Close_Combat|Arm_Thrust|Barrage|Fury/.test(name) ? 5 : 1;
      for (let i = 0; i < n; i++) {
        const ox = n > 1 ? rnd(-0.35, 0.35) : 0, oy = n > 1 ? rnd(-0.3, 0.4) : 0;
        const p = K.pt(SH.burst, X + ox, Y + oy, Z + ox * 0.5, 0.14, 0.5 + radius * 0.3, 0.75 + radius * 0.3, WHITE, palOf(atkType).main, 2.4); if (!p) break; p.delay = i * 0.06; p.rot = Math.random() * 6; p.fadePow = 1;
        const q = K.pt(SH.shock, X + ox, Y + oy, Z + ox * 0.5, 0.2, 0.15, 0.75 + radius * 0.25, WHITE, palOf(atkType).main, 1.8); if (q) { q.delay = i * 0.06; q.ease = 1; }
      }
      K.sparks(X, Y, Z, 6, dx, 0.2, dz, 0.9, 6, palOf(atkType).main, 0.25);
      return;
    }
    if (/Spark|Discharge|Thunder|Shock|Charge_Beam|Volt|Zap/.test(name)) {
      const big = /Discharge_Hit|Thunder/.test(name);
      for (let i = 0; i < (big ? 7 : 4); i++) { const a = Math.random() * 6.28, e = rnd(-0.7, 0.9), L = rnd(0.5, 1.2) * (big ? 1.6 : 1); K.bolt(X, Y, Z, X + Math.cos(a) * Math.cos(e) * L, Y + Math.sin(e) * L, Z + Math.sin(a) * Math.cos(e) * L, big ? 0.3 : 0.18, PAL.Electric.main, rnd(0.08, 0.16)); }
      K.flash(X, Y, Z, big ? 1 : 0.5, PAL.Electric.main, 0.1, 2.4);
      return;
    }
    if (/Rock|Stone|Pieces|Boulder|Rubble/.test(name) && !/Rock_Climb/.test(name)) {
      if (/Ice/.test(name)) { K.typeBits('Ice', X, Y, Z, scale); return; }
      K.rockBurst(X, Math.max(g0 + 0.3, Y), Z, Math.round(3 + scale * 2), 3.5, 0.12);
      K.puff(X, Math.max(g0 + 0.2, g0 + (Y - g0) * 0.5), Z, 2, DUST, DUST_DARK, 0.35, 1.2, 0.6, 0.4);
      return;
    }
    if (/Petal|Flower/.test(name)) {
      const c = /Yellow/.test(name) ? rgb('#ffe36b') : rgb('#ff9ad6');
      const p = K.pt(SH.petal, X, Y, Z, rnd(0.8, 1.2), 0.14, 0.11, c, rgb('#e05aa8'), 1, 0); if (p) { p.vx = rnd(-1, 1); p.vy = rnd(-0.3, 0.6); p.vz = rnd(-1, 1); p.spin = rnd(-6, 6); p.drag = 1; }
      return;
    }
    if (/Leaf|Seed|Spore|Grass|Sprout|Absorb|Energy_Ball/.test(name)) {
      if (/Spore/.test(name)) { const c = /Green/.test(name) ? PAL.Grass : /Yellow/.test(name) ? PAL.Electric : /Purple/.test(name) ? PAL.Poison : PAL.Grass; for (let i = 0; i < 4; i++) { const p = K.pt(SH.glow, X + rnd(-0.4, 0.4), Y + rnd(-0.3, 0.4), Z + rnd(-0.4, 0.4), rnd(0.8, 1.2), 0.07, 0.03, c.main, c.edge, 1.8, 0.7); if (!p) break; p.vy = rnd(0.2, 0.6); p.fadeIn = 0.2; } return; }
      K.typeBits('Grass', X, Y, Z, scale * 0.8);
      return;
    }
    if (/Sleep|_Z$|Zzz/.test(name)) { const p = K.pt(SH.zzz, X + rnd(-0.2, 0.2), Y + H * 0.4, Z, 1.2, 0.16, 0.26, WHITE, rgb('#6a7aff'), 1, 0); if (p) { p.vy = 0.5; p.vx = 0.2; p.fadeIn = 0.2; } return; }
    if (/Bubble/.test(name)) { for (let i = 0; i < 4; i++) { const p = K.pt(SH.bubble, X + rnd(-0.3, 0.3), Y + rnd(-0.3, 0.3), Z + rnd(-0.3, 0.3), rnd(0.5, 0.9), 0.1, 0.18, S.core, S.main, 1.6); if (!p) break; p.vy = rnd(0.4, 1.2); } return; }
    if (/Gust|Wind|Air|Feather|Whirl|Twister/.test(name)) {
      const p = K.pt(SH.swirl, X, Y, Z, 0.45, 0.5 * scale + 0.3, 1.6 * scale + 0.6, WHITE, PAL.Flying.main, 1.6); if (p) { p.spin = 6; p.ease = 1; }
      K.ringB(X, Y, Z, 0.3, 1.6 * scale + 0.6, 0.35, PAL.Flying.main, 1.4);
      return;
    }
    if (/Heal|Recover|Milk|Roost|Synthesis|Moonlight|Morning|Aqua_Ring|Wish|Life_Dew|Refresh|Ingrain/.test(name)) {
      const c = /Aqua/.test(name) ? PAL.Water : PAL.Grass;
      for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, r = rnd(0.3, 0.8); const p = K.pt(i % 2 ? SH.spark : SH.glow, X + Math.cos(a) * r, g0 + rnd(0.1, 0.6), Z + Math.sin(a) * r, rnd(0.7, 1.1), 0.1, 0.03, WHITE, c.main, 2); if (!p) break; p.vy = rnd(1, 2.2); p.delay = rnd(0, 0.3); p.fadeIn = 0.1; }
      if (target) K.shock(target.root.position.x, target.root.position.z, 0.3, radius + 0.9, 0.6, c.main, 1.8, 0, target.root.position.y + 0.06);
      return;
    }
    if (/Protect|Detect|Shield|Screen|Barrier|Safeguard/.test(name)) { if (target) K.orbs.push(target.centre.x, target.centre.y, target.centre.z, H * 0.8, 1, 0, 0, 0, OV.shield, 0, 0, 1, rgb('#8ff0ff'), 1.4, 1, WHITE, 1, 0.9); return; }
    if (f.follow !== undefined && target) {
      // a self move's own sheet (Swords Dance, Dragon Dance, Belly Drum...): a power-up aura on the user
      const T = palOf(atkType);
      K.shock(target.root.position.x, target.root.position.z, 0.3, radius + 1.2, 0.5, T.main, 2, 0, target.root.position.y + 0.06);
      for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, r = radius * rnd(0.6, 1.1); const p = K.pt(SH.streak, target.root.position.x + Math.cos(a) * r, target.root.position.y + rnd(0, 0.4), target.root.position.z + Math.sin(a) * r, 0.5, 0.12, 0.04, WHITE, T.main, 2.2); if (!p) break; p.vy = rnd(3, 5); p.mode = MODE.vel; p.stretch = 0.12; p.asp = 0.4; p.delay = rnd(0, 0.25); }
      K.orbs.push(target.centre.x, target.centre.y, target.centre.z, H * 0.62, 1.2, 0, 1, 0, OV.aura, 0, Math.random(), 0, T.main, 1.6, 1, T.edge, 1.2, 0.6);
      return;
    }
    // anything else: the move's own matter at the spot
    K.typeBits(ctype === 'Normal' ? atkType : ctype, X, Y, Z, Math.max(0.6, scale));
    K.flash(X, Y, Z, 0.35 * scale + 0.2, S.main, 0.1, 2);
    void b; void P;
  }
  /** where a melee swing cue sits, and the swing's direction */
  private slashAnchor(f: any, X: number, Y: number, Z: number, target?: MonView) {
    const atk = this.mons.find((m) => m.side.ent.act) ?? (target ? this.mons.find((m) => m !== target) : undefined);
    if (atk) { const e = atk.side.ent; const l = Math.hypot(e.aimX, e.aimY) || 1; return { x: target ? X : wx(f.x), y: target ? Y : atk.centre.y, z: target ? Z : wz(f.y + 16), dx: e.aimX / l, dz: e.aimY / l }; }
    return { x: X, y: Y, z: Z, dx: 1, dz: 0 };
  }

  /** This frame's new juice-log records (tools/sim-juice.mjs) that the world shows: charged releases and near misses. */
  private readLog(b: Battle) {
    this.released[0] = this.released[1] = null; this.nearMiss[0] = this.nearMiss[1] = false;
    const L = b.jx as unknown as JuiceEvent[] | undefined;
    if (b !== this.logB) { this.logB = b; this.logN = 0; if (L) for (const r of L) this.logN = Math.max(this.logN, r.n); return; }
    if (L) for (const r of L) {
      if (r.n <= this.logN) continue;
      this.logN = r.n;
      if (r.k === 'fire' && r.pow > 0 && (r.side === 0 || r.side === 1)) this.released[r.side] = { pow: Math.min(1, r.pow), mv: r.mv };
      else if (r.k === 'dodge' && (r.side === 0 || r.side === 1)) this.nearMiss[r.side] = true;
      else if (r.k === 'hit' && !r.tick && (r.tier >= 4 || r.ko) && this.bigHits.length < 4) this.bigHits.push({ x: wx(r.x), z: wz(r.y), s: r.ko ? 1 : 0.7 });
    }
  }

  // ================================================================ per-side: status, Protect, dashes, charging, laser tells
  private status(dt: number, b: Battle) {
    this.stT -= dt;
    const tick = this.stT <= 0; if (tick) this.stT = 0.05;
    const K = this.K, P = this.P;
    for (let i = 0; i < b.sides.length; i++) {
      const s = b.sides[i], e = s.ent, m = activeMon(s), mv = this.mons[i];
      if (!mv || m.fainted) { this.dodging[i] = false; this.dodgeAfter[i] = 0; continue; }
      const c = mv.centre, H = mv.height, rad = mv.radius, rx = mv.root.position.x, rz = mv.root.position.z;
      if (e.protect > 0) {
        const pc = rgb(PROTECT_COL[m.vol.protectId] ?? '#8ff0ff');
        K.orbs.push(c.x, c.y, c.z, Math.max(H * 0.62, rad * 1.25) * (1 + Math.sin(b.time * 20) * 0.015), 1, 0, 0, 0, OV.shield, 0, 0, 0, pc, 1.5, 1, WHITE, 1, 1);
      }
      if (e.hidden > 0) { this.dodging[i] = false; this.dodgeAfter[i] = 0; continue; }
      // a body off the ground (fliers, floaters, a dodge's jump) gets a soft dark disc right under it: the sun's shadow falls a body
      // length off to the side (or, for thin wings and spines, hardly at all), so nothing on the floor said where a flier was.
      // Fainter the higher it hovers; a quad in the ground-decal batch, no draw of its own
      const hov = mv.bot - mv.gy;
      if (hov > 0.12) { const r = clamp(Math.max(rad * 0.55, H * 0.3), 0.3, 1.8); P.flat(0, rx, mv.gy + 0.03, rz, r, r, 0, SH.glow, 0, 0, BLACK, 1, 0, BLACK, 1, 0.3 * clamp(1.2 - hov / 4, 0.35, 1) * clamp((hov - 0.12) / 0.2, 0, 1)); }
      // dodge (game-feel 4.13): an afterimage ribbon along the jump, a white core to an accent edge at 30%, and a dust ring
      // where it lands (r 0.3 -> 1 m over 0.25 s; a trunk wider than 0.7 m, its hitbox radius plus 0.3 m, so the ring shows
      // past it). On landing the ribbon draws back into the body and fades within 0.1 s. A near miss on your own Pokemon rings
      // its feet in the accent (mon.ts flashes its rim)
      const za = window.ZA?.accent ?? '#1fd9ff';
      if (za !== this.accS) { this.accS = za; this.acc = rgb(za); }
      const acc = this.acc, rw = Math.min(H * 0.3, rad * 0.6);
      if (e.dodge) {
        if (!this.dodging[i]) { this.dodging[i] = true; this.dodgeKey[i] = {}; }
        this.dodgeAfter[i] = 0.1;
        this.ribbon(this.st(this.dodgeKey[i], this.frame), c.x, c.y, c.z, rw, WHITE, acc, dt, 1.0, 0.3);
      } else {
        if (this.dodging[i]) {
          this.dodging[i] = false;
          K.shock(rx, rz, 0.3, Math.max(1, bodyRadius(spriteKey(m)) / PX + 0.3), 0.25, GREY, 1.4, 0, mv.gy + 0.06);
          K.puff(rx, mv.gy + 0.12, rz, 2, GREY, SMOKE_DARK, 0.3, 1, 0.45, 0.3);
        }
        if (this.dodgeAfter[i] > 0) {
          this.dodgeAfter[i] = Math.max(0, this.dodgeAfter[i] - dt);
          this.ribbon(this.st(this.dodgeKey[i], this.frame), c.x, c.y, c.z, rw, WHITE, acc, dt, 1.0, 0.3 * (this.dodgeAfter[i] / 0.1));
        }
      }
      if (this.nearMiss[i] && i === this.me) K.shock(rx, rz, rad * 0.5, rad + 0.9, 0.3, acc, 2.2, 0, mv.gy + 0.06);
      // a charged shot's release (game-feel 4.12): a shockwave ring round the muzzle, facing along the shot, 0.2 m out to
      // 1.4 m at full charge over 0.22 s
      const rel = this.released[i];
      if (rel) {
        const M = this.mouth(i, e.aimX, e.aimY, this.tv, rel.mv), al = Math.hypot(e.aimX, e.aimY) || 1, T = (DEX.moves[rel.mv]?.type as string | undefined) ?? this.lastType[i];
        K.ringDir(M.x, M.y, M.z, e.aimX / al, 0, e.aimY / al, 0.2, Math.max(0.45, 1.4 * rel.pow), 0.22, palOf(T).main, 1.8);
      }
      // frozen: an icy shell of crystal shards
      if (m.status === 'frz') for (let k = 0; k < 6; k++) {
        const a = (k / 6) * 6.28 + i * 0.7, hh = (k % 3) / 3;
        K.crystals.push(rx + Math.cos(a) * rad * 0.65, mv.gy + H * (0.2 + hh * 0.6), rz + Math.sin(a) * rad * 0.65, rad * 0.32, 1.9, Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5, OV.crystal, 0, k / 6, 0, ICE_SHELL, 1.1, 0.25, ICE_EDGE, 1, 0.85);
      }
      // confusion: stars circling the head
      // (a head-sized circle, not the footprint's: Kyogre's and Wailord's stars wheeled 2.5 m out, past their fins and tail)
      if (m.vol.confused > 0) { const cr = Math.min(rad, H * 0.5) * 0.7; for (let k = 0; k < 3; k++) { const a = b.time * 4 + k * 2.09; P.bill(1, rx + Math.cos(a) * cr, mv.head.y + 0.1 + Math.sin(a * 2) * 0.04, rz + Math.sin(a) * cr, 0.14, 0.14, b.time * 6, SH.spark, 0, 0, WHITE, 2, 1, rgb('#ffe56b'), 1.8, 1); } }
      // dash moves: a type aura sheath round the body and speed streaks behind it
      if (e.dash) {
        const d = e.dash, T = d.move.type as string, S = palOf(T);
        const dl = Math.hypot(d.dx, d.dy) || 1, ddx = d.dx / dl, ddz = d.dy / dl;
        const fast = d.fast || d.move.priority > 0;
        this.ribbon(this.st(d, this.frame), c.x, c.y, c.z, Math.min(H * 0.28, rad * 0.55), fast && T === 'Normal' ? WHITE : S.main, S.edge, dt, 1.3, 0.5);
        K.orbs.push(c.x, c.y, c.z, Math.min(H * 0.5, rad * 0.95 + 0.15), 1.35, ddx, 0, ddz, OV.aura, 0, i * 0.3, 0, fast && T === 'Normal' ? WHITE : S.main, 1.5, 1, S.edge, 1.2, 0.7);
        if (tick) {
          for (let k = 0; k < 3; k++) { const p = K.pt(SH.streak, c.x + rnd(-0.5, 0.5) * rad, c.y + rnd(-0.5, 0.5) * H * 0.6, c.z + rnd(-0.5, 0.5) * rad, 0.22, 0.12, 0.05, WHITE, S.main, 2); if (!p) break; p.vx = -ddx * 12; p.vz = -ddz * 12; p.mode = MODE.vel; p.stretch = 0.09; p.asp = 0.35; }
          K.puff(rx - ddx * rad, mv.gy + 0.12, rz - ddz * rad, 1, d.roll ? DUST : rgb('#f0ece4'), d.roll ? DUST_DARK : rgb('#a8a49c'), 0.3, 1, 0.45, 0.4);
          if (T === 'Fire') K.typeBits('Fire', c.x, c.y, c.z, 0.4, -ddx, -ddz);
          else if (T === 'Electric') { const a = Math.random() * 6.28; K.bolt(c.x, c.y, c.z, c.x + Math.cos(a) * rad * 1.4, c.y + rnd(-0.5, 0.5) * H, c.z + Math.sin(a) * rad * 1.4, 0.15, S.main, 0.08); }
          else if (T === 'Water') K.typeBits('Water', c.x, c.y, c.z, 0.4, -ddx, -ddz);
        }
      }
      const act = e.act;
      if (act && !act.fired) {
        const T = act.move.type as string, S = palOf(T);
        const L = LASERS[act.move.id];
        const M = this.mouth(i, e.aimX, e.aimY, this.tv, act.move.id);
        const wind = clamp(act.t / Math.max(0.05, act.wind), 0, 1);
        if (L) {
          // laser wind-up: the lane it will fire along, flickering, and power gathering at the mouth
          const sx = e.x + e.aimX * 10, sy = e.y - 8 * SS + e.aimY * 6, len = rayLen(sx, sy, e.aimX, e.aimY, L.len) / PX;
          const ang = Math.atan2(e.aimY, e.aimX), hw = (L.w * 1.6) / PX / 2;
          const fl = 0.45 + 0.35 * (Math.floor(b.time * 16) % 2) * Math.max(0.3, wind);
          P.flat(0, wx(sx) + Math.cos(ang) * len / 2, mv.gy + 0.06, wz(sy + BEAM_LIFT) + Math.sin(ang) * len / 2, len / 2, hw, ang, SH.lane, 0, len * 0.9, WHITE, 1.2, 1, S.main, 1.4, fl);
          K.orbs.push(M.x, M.y, M.z, 0.1 + wind * 0.25, 1, 0, 0, 0, OV.energy, 0, 0, 0, S.main, 1.8, 1, S.edge, 1.2, 0.9);
          this.glowAt(M.x + e.aimX * 0.6, M.y, M.z + e.aimY * 0.6, 0.15 + wind * 0.5, S.main);
          if (tick) for (let k = 0; k < 2; k++) { const a = Math.random() * 6.28, r = rnd(0.6, 1.2), ey = rnd(-0.5, 0.5); const p = K.pt(SH.spark, M.x + Math.cos(a) * r, M.y + ey, M.z + Math.sin(a) * r, 0.25, 0.12, 0.03, WHITE, S.main, 2.2); if (!p) break; p.vx = -Math.cos(a) * r / 0.25; p.vy = -ey / 0.25; p.vz = -Math.sin(a) * r / 0.25; }
        } else if (act.charging) {
          // long charge (Solar Beam, Sky Attack...): power drawn in from all round, a ring on the floor
          P.flat(0, rx, mv.gy + 0.06, rz, rad + 0.6 + Math.sin(b.time * 8) * 0.06, rad + 0.6, b.time, SH.ring, 0.6, 0, WHITE, 1.4, 1, S.main, 1.4, 0.7);
          K.orbs.push(M.x, M.y, M.z, 0.12 + wind * 0.3, 1, 0, 0, 0, OV.energy, 0, 0, 0, S.main, 1.8, 1, S.edge, 1.2, 0.9);
          this.glowAt(M.x + e.aimX * 0.6, M.y, M.z + e.aimY * 0.6, 0.2 + wind * 0.55, S.main);
          if (tick) for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, r = rnd(1, 1.8), ey = rnd(-0.6, 1); const p = K.pt(SH.spark, M.x + Math.cos(a) * r, M.y + ey, M.z + Math.sin(a) * r, 0.35, 0.14, 0.03, WHITE, S.main, 2.2); if (!p) break; p.vx = -Math.cos(a) * r / 0.35; p.vy = -ey / 0.35; p.vz = -Math.sin(a) * r / 0.35; }
        } else if (act.pow && !act.noOrb) {
          // a held shot charging at the mouth: an orb that grows, ringed when full
          const r = 0.14 + act.pow * 0.3, ax = e.aimX, ay = e.aimY;
          const ox = M.x + ax * (0.2 + act.pow * 0.25), oz = M.z + ay * (0.2 + act.pow * 0.25);
          K.orbs.push(ox, M.y, oz, r * (1 + Math.sin(b.time * 30) * 0.06), 1, 0, 0, 0, ORB_V[T] ?? OV.energy, 0, 0, 0, S.main, 1.7, 1, S.edge, 1.3, 1);
          P.bill(1, ox, M.y, oz, r * 2.6, r * 2.6, 0, SH.glow, 0, 0, S.main, 1, 1, S.edge, 1, 0.6);
          this.glowAt(ox + ax * 0.4, M.y, oz + ay * 0.4, 0.2 + act.pow * 0.6, S.main);
          if (act.pow >= 1) P.bill(1, ox, M.y, oz, r * 1.8, r * 1.8, b.time * 3, SH.ring, 0.5, 0, WHITE, 2, 1, S.main, 1.6, 0.8 + Math.sin(b.time * 20) * 0.2);
        } else if (wind < 1 && act.wind > 0.15 && tick && Math.random() < 0.6) {
          // melee wind-up glint
          const p = K.pt(SH.spark, c.x + e.aimX * rad * 0.8, c.y + rnd(-0.2, 0.3), c.z + e.aimY * rad * 0.8, 0.18, 0.3, 0.05, WHITE, S.main, 2.2); if (p) p.rot = Math.random() * 6;
        }
      }
      if (!tick) continue;
      const at = (k: number) => this.tv.set(rx + rnd(-k, k) * rad, c.y + rnd(-0.35, 0.45) * H, rz + rnd(-k, k) * rad);
      if (m.status === 'brn' && Math.random() < 0.6) { const v = at(0.7); const p = K.pt(SH.flame, v.x, v.y, v.z, rnd(0.35, 0.55), 0.22, 0.05, PAL.Fire.main, PAL.Fire.edge, 1.35); if (p) { p.vy = 1.4; p.toward(PAL.Fire.edge, 1.5); } }
      if (m.status === 'par' && Math.random() < 0.35) { const v = at(0.8); const a = Math.random() * 6.28, L = rnd(0.3, 0.6); K.bolt(v.x, v.y, v.z, v.x + Math.cos(a) * L, v.y + rnd(-0.3, 0.3), v.z + Math.sin(a) * L, 0.12, PAL.Electric.main, 0.1); }
      if ((m.status === 'psn' || m.status === 'tox') && Math.random() < 0.45) { const v = at(0.6); const p = K.pt(SH.bubble, v.x, v.y, v.z, 0.7, 0.06, m.status === 'tox' ? 0.16 : 0.12, PAL.Poison.main, PAL.Poison.edge, 1.5); if (p) p.vy = 0.7; }
      if (m.status === 'frz' && Math.random() < 0.3) { const v = at(0.6); const p = K.pt(SH.spark, v.x, v.y, v.z, 0.4, 0.16, 0.02, WHITE, PAL.Ice.main, 2.2); if (p) p.rot = Math.random(); }
      if (m.status === 'slp' && Math.random() < 0.12) { const p = K.pt(SH.zzz, rx + rad * 0.3, mv.head.y, rz, 1.4, 0.1, 0.22, WHITE, rgb('#6a7aff'), 1, 0); if (p) { p.vy = 0.45; p.vx = 0.15; p.fadeIn = 0.25; p.rot = 0.2; } }
      // wading: rings spread on the water round a fighter moving through a pond
      if (mv.wade > 0.05 && Math.hypot(e.vx, e.vy) > 30 && Math.random() < 0.45) { const p = K.pt(SH.ring, rx, mv.gy - 0.05, rz, 0.7, rad * 0.6, rad * 2.2, WHITE, rgb('#e8fbff'), 1.2, 1, 0); if (p) { p.mode = MODE.ground; p.a = 0.55; } }
    }
  }

  // ================================================================ weather + terrain
  private weather(dt: number, b: Battle) {
    const w = effWeatherSafe(b), P = this.P, K = this.K;
    this.weatherField.update(dt, w, P.camPos, P.camR, P.camU);
    // rain splashes round the camera
    if (w === 'rain' && dt > 0) {
      const n = Math.round(60 * dt * P.density + Math.random());
      for (let i = 0; i < n; i++) {
        const x = P.camPos.x + rnd(-10, 10), z = P.camPos.z + rnd(-10, 10);
        const p = K.pt(SH.ring, x, groundY(x, z) + 0.04, z, 0.3, 0.03, 0.22, WHITE, rgb('#c8dcff'), 1, 1, 0); if (!p) break;
        p.mode = MODE.ground; p.a = 0.5; p.ease = 1;
      }
    } else if (w === 'sand' && dt > 0 && Math.random() < dt * 3) K.puff(P.camPos.x + rnd(-9, 9), rnd(0.3, 1.6), P.camPos.z + rnd(-9, 9), 1, rgb('#dcc08e'), rgb('#a8844a'), 0.7, 3.5, 1.1, 0.1);
    else if (w === 'sun' && dt > 0) {
      // heat shimmer: warm motes drifting up through the light, and a soft glare high in the sky
      if (Math.random() < dt * 14) { const p = K.pt(SH.glow, P.camPos.x + rnd(-9, 9), rnd(0.2, 3), P.camPos.z + rnd(-9, 9), rnd(1.2, 2.2), rnd(0.03, 0.07), 0.01, rgb('#fff1c0'), rgb('#ffc860'), 1.6, 1); if (p) { p.vy = rnd(0.3, 0.8); p.vx = rnd(-0.2, 0.2); p.fadeIn = 0.4; p.a = 0.8; } }
    }
    const T = b.field.terrain;
    const tc = ({ electric: '#ffe23a', grassy: '#6ad94a', psychic: '#ff5aa8', misty: '#ffb0e0' } as Record<string, string>)[T];
    const u = this.terrainU;
    if (tc) { u.col.value.set(tc); u.kind.value = ({ electric: 0, grassy: 1, psychic: 2, misty: 3 } as Record<string, number>)[T]; }
    u.amt.value += ((tc ? 1 : 0) - u.amt.value) * Math.min(1, dt * 3);
    this.terrain.visible = u.amt.value > 0.005 || this.warm > 0;
  }

  private buildTerrain() {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
    const u = this.terrainU;
    m.colorNode = Fn(() => {
      const q = uv().sub(0.5), r = length(q), p = q.mul(60);
      const edge = smoothstep(0.5, 0.4, r);
      const a = float(0).toVar();
      If(u.kind.lessThan(0.5), () => { // electric: a hex lattice of charge, crackling
        const hx = abs(fract(p.x.mul(0.6).add(p.y.mul(0.35))).sub(0.5)).min(abs(fract(p.y.mul(0.7)).sub(0.5))).min(abs(fract(p.x.mul(0.6).sub(p.y.mul(0.35))).sub(0.5)));
        const n = mx_noise_float(vec3(p.mul(0.25), time.mul(2))).mul(0.5).add(0.5);
        a.assign(smoothstep(0.035, 0.0, hx).mul(n.mul(0.7).add(0.1)).add(0.03));
      }).ElseIf(u.kind.lessThan(1.5), () => { // grassy: soft dapples
        const n = mx_noise_float(vec3(p.mul(0.3), time.mul(0.25))).mul(0.5).add(0.5);
        a.assign(smoothstep(0.45, 0.6, n).mul(0.25).add(0.07));
      }).ElseIf(u.kind.lessThan(2.5), () => { // psychic: rippling rings
        const rr = length(p.mul(0.25));
        a.assign(smoothstep(0.7, 0.95, sin(rr.mul(3).sub(time.mul(2.5))).mul(0.5).add(0.5)).mul(0.25).add(0.06));
      }).Else(() => { // misty: drifting mist
        const n = mx_noise_float(vec3(p.mul(0.15).add(vec2(time.mul(0.2), 0)), time.mul(0.1))).mul(0.5).add(0.5);
        a.assign(n.mul(0.3));
      });
      const A = a.mul(u.amt).mul(edge);
      return vec4(vec3(u.col as never).mul(A).mul(0.75), A.mul(0.2));
    })();
    void atan;
    const mesh = new Mesh(new PlaneGeometry(1, 1), m);
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.03; mesh.scale.set(60, 60, 1); mesh.renderOrder = 3; mesh.visible = false;
    this.root.add(mesh);
    return mesh;
  }
}

function effWeatherSafe(b: Battle) { try { return (globalThis as unknown as { effWeather: () => string }).effWeather?.() ?? b.field.weather; } catch { return b.field.weather; } }
void axesAcross;
