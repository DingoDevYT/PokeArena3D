import { Color, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { BEAM_LIFT, wx, wz } from '../game/coords';
import { calm, opts } from '../game/input';
import { rumble, rumbleLater, rumbleTick } from '../game/rumble';
import { groundY } from './terrain';
import type { MonView } from './mon';

/* The juice director (docs/improve/game-feel.md §3.2, §4.3-4.6, §4.10-4.15): one place that turns the sim's juice log
   (B.jx, written by tools/sim-juice.mjs and synced to guests) and the fight's state into feel signals, tuned from one tier
   table. Battle3D.draw runs it once a frame on wall time, after the effects and before the render: the camera applies its
   shake (camera.ts shake()), the post chain takes `post` (renderer.ts view()), overlay() draws the hit marker and the damage
   arcs, rumble.ts gets the local player's events. The title demo gets none of it.
   Flash policy (photosensitivity, game-feel F3-F5): one inversion per impact, never a strobe, and the Full one only for the
   big moments; your own big move flashes the screen at 0.30, the foe's glows round the edges instead. OPTS.flash and
   reduced motion turn it down (flashMode()). */

/** One `hit` record of B.jx (tools/sim-juice.mjs). by / to: side indices; x, y: sim px of the hit; dx, dy: its direction. */
export type JuiceHit = {
  k: 'hit'; n: number; by: number; to: number; tier: number; frac: number; crit: number; eff: number; type: string;
  tick: number; ko: number; last: number; ch: number; x: number; y: number; dx: number; dy: number; mv: string;
};
/** Every kind of B.jx record (tools/sim-juice.mjs). dodge: an attack passed through side's dodge, age s into it; dodgeStart:
 *  side began a dodge; fire: side's move left (bp its base power, pow how charged 0..1, mv its id). */
export type JuiceEvent = JuiceHit
  | { k: 'dodge'; n: number; side: number; by: number; age: number }
  | { k: 'dodgeStart'; n: number; side: number }
  | { k: 'fire'; n: number; side: number; bp: number; pow: number; mv: string }
  | { k: 'clash'; n: number; x: number; y: number }
  | { k: 'clashWin'; n: number; by: number; x: number; y: number };

export interface JuiceTier {
  /** sim hitstop, s of wall time (tools/sim-juice.mjs HITSTOP holds the same numbers) */
  hitstop: number;
  /** camera trauma added: [a hit you deal, a hit you take]; CPU vs CPU uses the first at half strength */
  trauma: readonly [number, number];
  /** FOV punch, a fraction of the FOV: [dealt (in, < 0), taken (out, > 0)] */
  fov: readonly [number, number];
  /** roll kick away from a hit you take, degrees */
  kick: number;
  /** the hit spark's scale (vfx.ts Hit_ cue); a laser tick keeps the sim's own smaller sheet scale */
  spark: number;
  /** post effect: none, speed lines, or an impact frame (Lite or Full, decided per hit: game-feel 4.3) */
  impact: 'none' | 'lines' | 'frame';
  /** hit sound playback rate */
  rate: number;
  /** pad rumble [weak, strong, ms]: [dealt, taken] */
  rumble: readonly [readonly [number, number, number], readonly [number, number, number]];
}
/** Tiers 0 tick, 1 light, 2 medium, 3 heavy, 4 massive (the sim's hitTier: KO, charged or >= 22% -> 4; >= 12%, crit or
 *  super effective -> 3; >= 5% -> 2). Ticks add their trauma and rumble on every third tick only. */
export const TIERS: readonly JuiceTier[] = [
  { hitstop: 0, trauma: [0.02, 0.05], fov: [0, 0], kick: 0, spark: 1, impact: 'none', rate: 1.05, rumble: [[0.1, 0, 30], [0.08, 0.12, 40]] },
  { hitstop: 0.03, trauma: [0.06, 0.15], fov: [-0.007, 0], kick: 0.6, spark: 0.8, impact: 'none', rate: 1.08, rumble: [[0.25, 0, 50], [0.15, 0.35, 70]] },
  { hitstop: 0.05, trauma: [0.12, 0.25], fov: [-0.018, 0.007], kick: 1, spark: 1, impact: 'none', rate: 1, rumble: [[0.35, 0.1, 70], [0.25, 0.5, 100]] },
  { hitstop: 0.07, trauma: [0.22, 0.4], fov: [-0.033, 0.011], kick: 1.6, spark: 1.25, impact: 'lines', rate: 0.93, rumble: [[0.5, 0.35, 90], [0.4, 0.8, 150]] },
  { hitstop: 0.1, trauma: [0.35, 0.55], fov: [-0.055, 0.013], kick: 2.4, spark: 1.5, impact: 'frame', rate: 0.88, rumble: [[0.7, 0.6, 140], [0.6, 1, 200]] },
];
/** the match-ending KO, on top of tier 4 */
export const FINAL_KO = { trauma: 0.6 };

/** The newest hit record against side `to` (the Hit_ cue's spark size), or null. */
export function latestHit(b: Battle, to: number): JuiceHit | null {
  const L = b.jx as unknown as JuiceEvent[] | undefined;
  if (L) for (let i = L.length - 1; i >= 0; i--) { const e = L[i]; if (e.k === 'hit' && e.to === to) return e; }
  return null;
}

/** OPTS.flash, at most 'reduced' under reduced motion (its default there too). */
export function flashMode(): 'full' | 'reduced' | 'off' {
  const f = opts().flash, c = calm();
  if (f === 'off') return 'off';
  return f === 'reduced' || c ? 'reduced' : 'full';
}
/** How much the camera moves on its own for hits (the trauma shake, the kicks, the FOV punches and the charge push-in):
 *  OPTS.shake 0..1 (a value over 1 is read on game-feel §3.3's 0-10 scale), none under reduced motion. */
export function motionScale() {
  if (calm()) return 0;
  const v = Number(opts().shake ?? 1);
  if (!Number.isFinite(v)) return 1;
  return Math.min(1, Math.max(0, v > 1 ? v / 10 : v));
}

type Spring = { x: number; v: number };
const K_SPRING = 220, D_SPRING = 18, DEG = Math.PI / 180;
function spring(s: Spring, k: number, d: number, dt: number) {
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (-k * s.x - d * s.v) * h; s.x += s.v * h; }
}
/** velocity per radian of peak: a kick of `a` rad is an impulse of a * KICK (the spring then rings back to 0 in ~0.15 s) */
const KICK = (() => { const s = { x: 0, v: 1 }; let peak = 0; for (let i = 0; i < 400 && s.v > 0; i++) { spring(s, K_SPRING, D_SPRING, 1 / 480); peak = Math.max(peak, s.x); } return 1 / peak; })();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** one heart sound's envelope, s after it */
const thump = (x: number) => (x < 0 ? 0 : Math.exp(-x / 0.07));
/** smooth 1D value noise, -1..1 (the shake's three axes read it at offsets) */
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
/** the design tokens (docs/ui/VISUAL-PLAN.md §1.2; ZA from za-theme.js when it is up): white, super effective, crit, foe */
const COL = { hit: '#ffffff', se: '#ffb36b', crit: '#ffd447', ko: '#dc5f6f', hpR: '#ef5350' };
/** a Full impact frame (1 frame black / white, 1 negative) at most once a second; each phase holds 1/60 s and at least a frame */
const FULL_GAP = 1, PHASE = 1 / 60 - 0.001;
/** The punch envelope (game-feel 4.6): a punch sets a target that releases at 7/s, eased toward at 40/s (a 25 ms attack). The
 *  eased value peaks at (7/40)^(7/33) of the target, 53 ms in: punches are scaled by its inverse, so each peaks at its table
 *  size. */
const PUNCH = (40 / 7) ** (7 / 33);
/** a charged shot's release (game-feel 4.12), 0..1 at s after it: out to the peak in 35 ms, back to the base by 0.13 s */
const release = (s: number) => (s >= 0.13 ? 0 : s < 0.035 ? 1 - (1 - s / 0.035) ** 2 : 0.5 + 0.5 * Math.cos((Math.PI * (s - 0.035)) / 0.095));

export class Juice {
  /** camera trauma 0..1 (shake = trauma^2, game-feel 4.6); runs down 1.9 a second; the sim's B.cam.shake / 30 is its floor */
  trauma = 0;
  /** the last trauma came from a hit you dealt (shake roll only, at 26 Hz) rather than one you took (all axes, 18 Hz) */
  dealt = false;
  /** directional kick springs, radians (k 220, d 18): roll away from hits you take (+ = cam.rotateZ(+)), pitch recoil (+ =
   *  up) on your big shots; yaw is spare */
  readonly kick = { roll: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, yaw: { x: 0, v: 0 } };
  private springs = [this.kick.roll, this.kick.pitch, this.kick.yaw];
  /** FOV multiplier from the punch envelope (attack ~25 ms, release 1 - exp(-dt 7)): < 1 punch in on hits dealt and while you
   *  charge, > 1 widen on hits taken, clash wins and a charged shot's release */
  fovMul = 1;
  /** the punch target (a fraction of the FOV: < 0 in, > 0 out; it releases at 7/s), the eased punch following it, the eased
   *  rest (the sim's own punch, the charge push-in), and a charged shot's release: its size and the seconds since */
  private fovKick = 0;
  private punchY = 0;
  private fovF = 0;
  private relA = 0;
  private relT = 9;
  /** this frame's view rotation on top of the aimed pose, radians (camera.ts shake()): the trauma shake and the kicks,
   *  scaled by motionScale() */
  readonly rot = { yaw: 0, pitch: 0, roll: 0 };
  /** the crosshair / lock-ring hit marker (game-feel 4.4): start (this.t), life, colour, KO size, laser tick */
  marker: { t0: number; life: number; col: string; big: boolean; tick: boolean } | null = null;
  /** damage-direction arcs for hits from sources off-screen or behind: screen angle (rad; 0 right, pi/2 down) and start */
  readonly arcs: { ang: number; t0: number }[] = [];
  /** time scale of the fighters through hitstop (1; G2's KO cinematic drives it) */
  cinema = 1;
  /** wall-clock seconds this battle has been drawn: the time base of marker, arcs and the stamps below */
  t = 0;
  /** the post chain this frame (renderer.ts view(); Battle3D.draw sets the uniforms from it after the shake):
   *  flash / flashCol: the full-screen flash weight and colour; impact: the Full impact frame (1 black / white, -1 negative);
   *  lite: the Lite impact frame 0..1; lines / seed / at: speed lines, their seed and the world point they burst from;
   *  vig / vigCol: the edge vignette */
  readonly post = { flash: 0, flashCol: new Color(1, 1, 1), impact: 0, lite: 0, lines: 0, seed: 0, at: new Vector3(), vig: 0, vigCol: new Color(1, 1, 1) };
  /** Full impact frames shown this battle, and their inverted frames (black / white and negative: 2 each at most) */
  impacts = 0;
  flips = 0;
  // ---- derived from the fight (your side; nothing while spectating)
  /** your Pokemon's HP: 0 fine (or fainted, the match over, the choose screen up), 1 under 25%, 2 under 10% */
  lowHp = 0;
  /** heartbeat envelope 0..1 while lowHp (72 bpm at 25% HP to 96 at 10%, so at most 1.6 Hz): lub, then a softer dub, for the
   *  heartbeat sound and the head-cam */
  beat = 0;
  /** where in the heartbeat it is, 0..1 (lub at 0) */
  beatPh = 0;
  /** the same beat as one smooth swell per beat (a 60 ms rise, a 0.2 s fall), for the low-HP vignette: never faster than it
   *  (which holds it steady unless flashes are Full) */
  pulse = 0;
  /** how charged your held chargeable shot is, 0..1 */
  charge = 0;
  /** when each side's last dodge started (the log's dodgeStart), and when it last sent a Pokemon out (this.t) */
  readonly dodgeT0 = [-9, -9];
  readonly swapT0 = [-9, -9];
  /** the last dodge an attack passed through: whose, when (this.t), and how far into the dodge (< 0.12 s: perfect) */
  nearMiss: { side: number; t0: number; age: number } | null = null;
  /** the newest hit record read */
  last: JuiceHit | null = null;
  /** a move's on-screen colour, linear RGB (Battle3D hands in vfx.ts moveColor): a big move's flash and glow take it */
  colorOf: (moveId: string) => readonly number[] | null = () => null;

  private lastB: Battle | null = null;
  private lastN = 0;
  private curs = [-1, -1];
  private megaed = [false, false];
  private ticks = 0;
  private v = new Vector3();
  private w = new Vector3();
  // impact frames: the B.impact last seen (its seed), the frame on screen (0 none, 1 Lite, 2 Full), its phase and age, the
  // last Full one, and what the newest hit or clash this frame would earn (2 a Full frame, 1 Lite, 0 speed lines only) with
  // where it happened
  private impSeen: number | undefined;
  private impKind = 0;
  private impPh = 0;
  private impAge = 0;
  private fullT = -9;
  private cause = { rank: 0, t: -9 };
  private causeAt = new Vector3();
  private linesT = -9;
  // edge flashes (hits dealt and taken): colour, strength, start, life
  private edges = [0, 1, 2, 3].map(() => ({ c: new Color(), a: 0, t0: -9, life: 1 }));
  /** the edge vignette being mixed this frame (glow()): what is left uncovered, and the colour sum with its weight */
  private vk = 1;
  private vr = 0;
  private vg = 0;
  private vb = 0;
  private va = 0;
  private flashC = new Color(1, 1, 1);
  private flashS = '';
  /** the screen flash on now: the sim's flashT and flashBy last frame, the owner fixed when it started (-1 none), and
   *  whether its owner's big move started it (it takes that move's 3D colour) */
  private flashT0 = 0;
  private flashByS = -1;
  private flashOwner = -1;
  private flashBig = false;
  /** the sides whose shot, hit (not a laser tick) or won clash the log held this frame (bit 0: side 0, bit 1: side 1) */
  private frameBy = 0;
  /** low HP's edge vignette: its fade (0..1, 0.3 s in and out) and its last level (1 under 25%, 2 under 10%) */
  private lowK = 0;
  private lowLv = 1;
  /** your Pokemon was fainted last frame; when a logged hit's KO of it rumbled (its faint rumbles once) */
  private faintSeen = true;
  private koRumbleT = -9;
  /** per side: the colour of its last big move (BP >= 100 or a full charge: the sim flashes for those) and when it left */
  private bigCol = [new Color(), new Color()];
  private bigT = [-9, -9];
  private hpR = new Color(COL.hpR);
  private white = new Color(1, 1, 1);
  private tc = new Color();
  // the sim's FOV punch already answered by a logged event, the shake noise's phase
  private punchSeen = 0;
  private shPh = 0;
  // rumble state: the countdown digit, the clash sustain and the charge ramp clocks, full charge reached
  private cdLast = 99;
  private clashT = 0;
  private chargeT = 0;
  private chargeFull = false;

  /** wall: seconds since the last frame (0 while paused); me: the local player's side, or -1 (CPU vs CPU) */
  update(wall: number, b: Battle, me: number, cam: PerspectiveCamera, mons: MonView[]) {
    if (b !== this.lastB) this.reset(b);
    const P = this.post;
    P.flash = P.impact = P.lite = P.lines = P.vig = 0;
    this.rot.yaw = this.rot.pitch = this.rot.roll = 0;
    if (b.demo) return;
    this.t += wall;
    const mode = flashMode(), fk = mode === 'full' ? 1 : mode === 'reduced' ? 0.5 : 0, mk = motionScale();
    this.stepImpact(wall);
    this.frameBy = 0;
    // the sim's punch already answered runs down as the camera ran the punch itself down this frame (camera.ts update(), in
    // preUpdate): before this frame's events, so one that sets a punch answers all of it
    this.punchSeen = Math.max(0, this.punchSeen - 0.8 * wall);
    const L = b.jx as unknown as JuiceEvent[] | undefined;
    if (L) for (const e of L) if (e.n > this.lastN) { this.lastN = e.n; this.on(e, b, me, cam, mons, fk); }
    this.derived(wall, b, me);
    // decay: trauma, the kick springs, the punch envelope, expired marker and arcs
    this.trauma = Math.max(this.trauma - 1.9 * wall, Math.min(1, (b.cam?.shake ?? 0) / 30), 0);
    if (wall > 0) for (const s of this.springs) spring(s, K_SPRING, D_SPRING, wall);
    this.shPh += wall * (this.dealt ? 26 : 18);
    // the FOV: the punches (hits, clashes) through their envelope, integrated exactly over the frame (so a punch peaks at its
    // table size at any frame rate); the sim's own punch for what the log doesn't carry (quake sweeps, explosions) and the
    // charge push-in (-3.5% x pow), both eased at 40/s; and a charged shot's release on top, straight onto the view
    const e7 = Math.exp(-wall * 7), e40 = Math.exp(-wall * 40);
    this.punchY = this.punchY * e40 + this.fovKick * (40 / 33) * (e7 - e40);
    this.fovKick *= e7;
    const extra = Math.max(0, (b.cam?.punch ?? 0) - this.punchSeen);
    this.fovF += (-0.22 * extra - 0.035 * this.charge - this.fovF) * (1 - e40);
    const rel = this.relA * release(this.relT);
    this.relT += wall;
    this.fovMul = 1 + mk * (this.punchY * PUNCH + this.fovF + rel);
    if (this.marker && this.t - this.marker.t0 > this.marker.life) this.marker = null;
    while (this.arcs.length && this.t - this.arcs[0].t0 > 0.6) this.arcs.shift();
    // the shake: trauma^2 through smooth noise (hits dealt roll only), then the kicks
    const s = this.trauma * this.trauma * mk, R = this.rot;
    if (s > 1e-6) {
      R.roll = 2.4 * DEG * s * vnoise(this.shPh + 71.3);
      if (!this.dealt) { R.yaw = 1.6 * DEG * s * vnoise(this.shPh); R.pitch = 1.2 * DEG * s * vnoise(this.shPh + 37.9); }
    }
    R.roll += this.kick.roll.x * mk; R.pitch += this.kick.pitch.x * mk; R.yaw += this.kick.yaw.x * mk;
    this.postFx(b, me, mons, mode, fk);
    rumbleTick();
  }

  private reset(b: Battle) {
    this.lastB = b;
    // never replay what happened before this view started watching (a guest joining, a re-attach)
    this.lastN = Math.max(0, ...(b.jx ?? []).map((e) => e.n));
    this.trauma = 0; this.dealt = false; this.fovMul = 1; this.fovKick = 0; this.cinema = 1; this.t = 0;
    this.punchY = this.fovF = this.relA = 0; this.relT = 9;
    for (const s of this.springs) s.x = s.v = 0;
    this.marker = null; this.arcs.length = 0; this.nearMiss = null; this.last = null;
    this.lowHp = 0; this.beat = 0; this.beatPh = 0; this.pulse = 0; this.charge = 0; this.lowK = 0; this.lowLv = 1;
    this.faintSeen = true; this.koRumbleT = -9;
    this.dodgeT0.fill(-9); this.swapT0.fill(-9); this.curs = [-1, -1];
    this.megaed = [0, 1].map((i) => !!(b.sides[i] && activeMon(b.sides[i])?.megaed));
    this.ticks = 0;
    this.impSeen = (b.impact as { seed?: number } | null)?.seed; this.impKind = 0; this.fullT = -9; this.cause.t = -9; this.linesT = -9;
    this.impacts = this.flips = 0;
    for (const e of this.edges) e.a = 0;
    this.flashT0 = b.flashT ?? 0; this.flashByS = b.flashBy ?? -1; this.flashOwner = -1; this.flashBig = false; this.frameBy = 0;
    this.punchSeen = b.cam?.punch ?? 0; this.shPh = 0; this.bigT.fill(-9);
    this.cdLast = 99; this.clashT = 0; this.chargeT = 0; this.chargeFull = false;
  }

  private on(e: JuiceEvent, b: Battle, me: number, cam: PerspectiveCamera, mons: MonView[], fk: number) {
    // the sim's own FOV punch for this event is answered here (update(): only a punch without a record adds to the FOV)
    this.punchSeen = Math.max(this.punchSeen, b.cam?.punch ?? 0);
    if (e.k === 'dodge') {
      this.nearMiss = { side: e.side, t0: this.t, age: e.age };
      if (e.side === me) rumble(0.45, 0, 60);
      return;
    }
    if (e.k === 'dodgeStart') {
      if (e.side === 0 || e.side === 1) this.dodgeT0[e.side] = this.t;
      if (e.side === me) rumble(0.2, 0, 40);
      return;
    }
    if (e.k === 'fire') {
      if (e.side === 0 || e.side === 1) {
        this.frameBy |= 1 << e.side;
        // a big move's flash (the sim's, on the same frame) takes its on-screen colour
        if (e.bp >= 100 || e.pow >= 1) { const c = this.colorOf(e.mv); if (c) { this.bigCol[e.side].setRGB(c[0], c[1], c[2]); this.bigT[e.side] = this.t; } }
      }
      // your big shots (BP >= 100) and charged ones (by how charged) kick the view up as they leave; a charged one also
      // punches the FOV back out past where the charge pulled it in
      if (e.side === me) {
        const k = Math.max(e.bp >= 100 ? 0.4 : 0, 0.4 * clamp(e.pow, 0, 1));
        if (k > 0) this.kick.pitch.v += k * DEG * KICK;
        // the tension lets go at once (the push-in snaps back), then the view kicks out +2.5% x pow and is back by 0.13 s
        if (e.pow > 0) { this.fovF = Math.max(this.fovF, 0); this.relA = 0.025 * clamp(e.pow, 0, 1); this.relT = 0; }
      }
      return;
    }
    if (e.k === 'clash' || e.k === 'clashWin') {
      const win = e.k === 'clashWin';
      if (win && (e.by === 0 || e.by === 1)) this.frameBy |= 1 << e.by;
      this.addTrauma(win ? 0.6 : 0.45, win ? e.by === me : true);
      this.fovKick = win ? Math.max(this.fovKick, 0.06) : Math.min(this.fovKick, -0.06);
      // a Full impact frame for both: the contact point, at the beams' height (between the two fighters' mouths)
      const m0 = mons[0], m1 = mons[1], y = m0 && m1 ? (m0.mouthW.y && m1.mouthW.y ? (m0.mouthW.y + m1.mouthW.y) / 2 : (m0.centre.y + m1.centre.y) / 2) : 1;
      this.setCause(2, this.v.set(wx(e.x), Math.max(y, groundY(wx(e.x), wz(e.y + BEAM_LIFT)) + 0.3), wz(e.y + BEAM_LIFT)));
      if (me >= 0) rumble(win ? 1 : 0.7, win ? 1 : 0.4, win ? 220 : 120);
      return;
    }
    const T = TIERS[clamp(e.tier | 0, 0, 4)], dealt = e.by === me, taken = e.to === me, victim = mons[e.to];
    this.last = e;
    if (!e.tick && (e.by === 0 || e.by === 1)) this.frameBy |= 1 << e.by;
    // ticks count every third one
    if (e.tick && ++this.ticks % 3 !== 1) { if (dealt) this.mark(e); return; }
    if (dealt || taken) this.addTrauma(e.last ? FINAL_KO.trauma : T.trauma[dealt ? 0 : 1], dealt);
    else {
      // spectating (CPU vs CPU): the dealt column at half strength, falling off with distance from the lens
      const p = this.v.set(wx(e.x), 0, wz(e.y)), d = p.setY(groundY(p.x, p.z) + 1).distanceTo(cam.position);
      this.addTrauma(T.trauma[0] * 0.5 * clamp(1.3 - d / 20, 0.25, 1), true);
    }
    if (!e.tick && victim) {
      // what an impact frame on this hit would be (game-feel 4.3): Full for the final KO, or a crit or charged shot doing
      // >= 15%; Lite for every other tier-4 hit and every KO; none for the rest (the sim's tier-3 impacts, a super-effective
      // or critical hit under 22%, get the speed lines alone)
      this.setCause(e.last || ((e.crit || e.ch) && e.frac >= 0.15) ? 2 : e.tier >= 4 || e.ko ? 1 : 0, victim.centre);
      // speed lines on every heavy hit you deal or take
      if ((dealt || taken) && e.tier >= 3) this.lines(victim.centre);
    }
    if (dealt) {
      this.fovKick = Math.min(this.fovKick, T.fov[0]); this.mark(e);
      // edge flashes (game-feel 4.10): a crit in white, a super-effective hit in the move's colour
      if (!e.tick && fk > 0) {
        if (e.crit) this.edge(this.white, 0.18 * fk, 0.1);
        if (e.eff > 1) { const c = this.colorOf(e.mv); this.edge(c ? this.tc.setRGB(c[0], c[1], c[2]) : this.tc.set(TYPE_COLOR[e.type] ?? COL.se), 0.25 * fk, 0.12); }
      }
    }
    if (taken) {
      this.fovKick = Math.max(this.fovKick, T.fov[1]);
      if (!e.tick && e.tier >= 3 && fk > 0) this.edge(this.hpR, 0.3 * fk, 0.15);
      const src = mons[e.by]?.centre;
      if (src && T.kick > 0) {
        // roll away from the side the blow came from (the source's side of the screen)
        const right = this.v.set(1, 0, 0).applyQuaternion(cam.quaternion), side = Math.sign((src.x - cam.position.x) * right.x + (src.z - cam.position.z) * right.z) || 1;
        this.kick.roll.v += side * T.kick * DEG * KICK;
      }
      if (src && victim) this.arc(src, victim.centre, cam);
    }
    if (dealt || taken) {
      if (e.last) { rumble(1, 1, 350); rumbleLater(350, 0.4, 0.4, 300); }
      else if (taken && e.ko) rumble(0.5, 0.9, 300);
      else { const r = T.rumble[dealt ? 0 : 1]; rumble(r[0], r[1], r[2]); }
      // your Pokemon's faint has had its rumble (derived() gives one to a faint no logged hit caused)
      if (taken && e.ko) this.koRumbleT = this.t;
    }
  }

  private addTrauma(a: number, dealt: boolean) { this.trauma = Math.min(1, this.trauma + a); this.dealt = dealt; }

  /** what an impact frame read this frame would be (rank 2 Full, 1 Lite, 0 speed lines only), and where: within one frame
   *  the higher rank outranks the rest (the sim may log a clash and a hit together, and its impact() comes from the first) */
  private setCause(rank: number, at: Vector3) {
    if (this.cause.t === this.t && this.cause.rank > rank) return;
    this.cause.rank = rank; this.cause.t = this.t; this.causeAt.copy(at);
  }

  /** an ownerless screen flash that starts this frame: the side whose shot, hit or won clash the log just held, the foe's
   *  first (a huge area move, a crit, a fast dash's hit and a won clash flash without an owner), else -1 */
  private frameOwner(me: number) {
    if (me < 0) return -1;
    const foe = 1 - me;
    return this.frameBy & (1 << foe) ? foe : this.frameBy & (1 << me) ? me : -1;
  }

  private mark(e: JuiceHit) {
    const ZA = window.ZA;
    this.marker = { t0: this.t, life: e.ko ? 0.35 : 0.16, col: e.ko ? ZA?.foe ?? COL.ko : e.crit ? ZA?.gold ?? COL.crit : e.eff > 1 ? ZA?.dmg?.superEff ?? COL.se : COL.hit, big: !!e.ko, tick: !!e.tick };
  }

  /** an edge flash: the slot that has the least left takes it */
  private edge(c: Color, a: number, life: number) {
    let best = this.edges[0], left = Infinity;
    for (const s of this.edges) { const k = Math.max(0, 1 - (this.t - s.t0) / s.life) * s.a; if (k < left) { left = k; best = s; } }
    best.c.copy(c); best.a = a; best.t0 = this.t; best.life = life;
  }

  /** speed lines from a world point (a new seed each burst) */
  private lines(at: Vector3) { this.linesT = this.t; this.post.at.copy(at); this.post.seed = Math.random() * 97; }

  /** a hit taken from a source outside the view (or behind it): where it came from as a compass laid on the screen (ahead =
   *  up, right = right, behind = down), read from your Pokemon along the ground in the camera's frame. (From the lens itself
   *  a source behind your Pokemon but under or beside the camera read as "ahead-left".) One from about the same way
   *  refreshes the arc already there. */
  private arc(src: Vector3, at: Vector3, cam: PerspectiveCamera) {
    const v = this.v.copy(src).applyMatrix4(cam.matrixWorldInverse);   // camera space: x right, y up, -z ahead
    if (v.z < 0) {
      const ndc = this.w.copy(v).applyMatrix4(cam.projectionMatrix);
      if (Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1) return;        // on screen: the hit reads by itself
    }
    const f = cam.getWorldDirection(this.w), fl = Math.hypot(f.x, f.z);
    let ang = Math.atan2(v.x, -v.z) - Math.PI / 2;
    if (fl > 1e-3) {
      const fx = f.x / fl, fz = f.z / fl, dx = src.x - at.x, dz = src.z - at.z;
      ang = Math.atan2(-(dx * fx + dz * fz), dx * -fz + dz * fx);
    }
    const same = this.arcs.findIndex((a) => Math.abs(Math.atan2(Math.sin(a.ang - ang), Math.cos(a.ang - ang))) < 0.35);
    if (same >= 0) this.arcs.splice(same, 1);
    this.arcs.push({ ang, t0: this.t });
    if (this.arcs.length > 3) this.arcs.shift();
  }

  /** the Full / Lite frame on screen: each phase holds 1/60 s (and at least one frame, so 30 fps still shows the negative) */
  private stepImpact(wall: number) {
    if (!this.impKind || wall <= 0) return;
    this.impAge += wall;
    if (this.impKind === 2 && this.impPh === 1) { if (this.impAge >= PHASE) { this.impPh = 2; this.flips++; } }
    else if (this.impAge >= (this.impKind === 2 ? 2 * PHASE : PHASE)) this.impKind = 0;
  }

  /** Impact frames, speed lines, the screen flash and the edge vignette, into this.post. */
  private postFx(b: Battle, me: number, mons: MonView[], mode: 'full' | 'reduced' | 'off', fk: number) {
    const P = this.post;
    // a new B.impact (the sim calls impact() on the hit that earns one): one frame, Full or Lite
    const imp = b.impact as { seed?: number; x: number; y: number } | null;
    if (imp && imp.seed !== undefined && imp.seed !== this.impSeen) {
      this.impSeen = imp.seed;
      const c = this.t - this.cause.t < 0.25 ? this.cause : null;
      if (mode !== 'off') {
        // what its hit or clash earned (setCause): a Full frame (at most once a second, with flashes Full), a Lite one, or
        // the speed lines alone; an impact no record explains gets a Lite one
        const rank = c ? c.rank : 1, full = rank === 2 && mode === 'full' && this.t - this.fullT >= FULL_GAP;
        if (rank > 0) { this.impKind = full ? 2 : 1; this.impPh = 1; this.impAge = 0; }
        if (full) { this.fullT = this.t; this.impacts++; this.flips++; }
        this.lines(c ? this.causeAt : this.nearest(imp.x, imp.y, mons));
      }
    }
    if (!b.paused) {
      if (this.impKind === 2) P.impact = this.impPh === 1 ? 1 : -1;
      else if (this.impKind === 1) P.lite = 1;
      const la = this.t - this.linesT;
      P.lines = mode !== 'off' && !calm() && la < 0.12 ? 0.85 * (1 - la / 0.12) : 0;
    }
    // the screen flash (battle.js flash()). Its owner is fixed when it starts (B.flashT rises, or its colour or owner
    // changes): B.flashBy (a big move's), else frameOwner(). Yours or nobody's (a Mega's shell, a clash starting) at 0.30
    // over the whole screen; the foe's only as a 0.35 glow round the edges, so the middle keeps its colours. A big move's
    // flash takes the move's on-screen colour (Hyper Beam's gold), any other the sim's
    const ftNow = b.flashT ?? 0, by = b.flashBy ?? -1;
    if (ftNow > this.flashT0 + 1e-4 || (ftNow > 0 && ((b.flashCol ?? '') !== this.flashS || by !== this.flashByS))) {
      this.flashOwner = by === 0 || by === 1 ? by : this.frameOwner(me);
      this.flashBig = this.flashOwner >= 0 && this.bigT[this.flashOwner] === this.t;
    }
    this.flashT0 = ftNow; this.flashByS = by;
    if (b.flashCol && b.flashCol !== this.flashS) { this.flashS = b.flashCol; this.flashC.set(b.flashCol); }
    const ft = clamp(ftNow / 0.12, 0, 1), own = this.flashOwner, fc = this.flashBig ? this.bigCol[own] : this.flashC;
    let foeGlow = 0;
    if (ft > 0 && fk > 0) {
      if (me >= 0 && own === 1 - me) foeGlow = 0.35 * fk * ft;
      else { P.flash = 0.3 * fk * ft; P.flashCol.copy(fc); }
    }
    // the edge vignette: every glow at once, mixed by strength (hit edge flashes, the foe's big move, low HP). Low HP's pulse
    // swells only with flashes Full: Reduced (and reduced motion) and Off hold it steady
    this.vk = 1; this.vr = this.vg = this.vb = this.va = 0;
    for (const s of this.edges) { const k = (this.t - s.t0) / s.life; if (s.a > 0 && k >= 0 && k < 1) this.glow(s.c, s.a * (1 - k) ** 1.5); }
    if (foeGlow) this.glow(fc, foeGlow);
    if (this.lowK > 0) { const p = mode === 'full' ? this.pulse : 0.5; this.glow(this.hpR, this.lowK * (this.lowLv === 2 ? 0.3 + 0.15 * p : 0.22 + 0.12 * p)); }
    if (this.va > 0) { P.vig = 1 - this.vk; P.vigCol.setRGB(this.vr / this.va, this.vg / this.va, this.vb / this.va); }
  }

  /** one glow into the edge vignette being mixed (postFx) */
  private glow(c: Color, a: number) {
    if (a <= 1e-3) return;
    this.vk *= 1 - a; this.vr += c.r * a; this.vg += c.g * a; this.vb += c.b * a; this.va += a;
  }

  /** a sim point's 3D spot for the speed lines: the fighter it is on, else a metre over the ground there */
  private nearest(x: number, y: number, mons: MonView[]) {
    let best: MonView | undefined, bd = 90;
    for (const m of mons) { const e = m.side.ent, d = Math.hypot(e.x - x, e.y - y - 12); if (d < bd) { bd = d; best = m; } }
    return best ? best.centre : this.w.set(wx(x), groundY(wx(x), wz(y)) + 1, wz(y));
  }

  /** State read from the fight itself, by value (a guest's snapshots revive its objects fresh every time, so nothing here
   *  keys on identity: dodge starts and shots leaving come from the log instead) */
  private derived(wall: number, b: Battle, me: number) {
    for (let i = 0; i < 2 && i < b.sides.length; i++) {
      const cur = b.sides[i].cur, mg = !!activeMon(b.sides[i])?.megaed;
      if (cur !== this.curs[i]) { if (this.curs[i] >= 0) this.swapT0[i] = this.t; this.curs[i] = cur; }
      // the Mega reveal (the sim swaps the species at its white flash): felt on either side's
      else if (mg && !this.megaed[i] && me >= 0) rumble(0.8, 0.8, 300);
      this.megaed[i] = mg;
    }
    // the countdown: a tick on each digit, a thump on GO!
    const cd = Math.ceil(b.countdown ?? 0);
    if (cd !== this.cdLast) {
      if (me >= 0) { if (cd > 0 && cd < this.cdLast) rumble(0.15, 0, 30); else if (cd === 0 && this.cdLast >= 1 && this.cdLast <= 3) rumble(0.4, 0.2, 120); }
      this.cdLast = cd;
    }
    // a clash held: a low buzz every 100 ms
    let clash = false;
    if (me >= 0 && b.beams) for (const o of b.beams as { clash?: unknown; dead?: boolean }[]) if (o.clash && !o.dead) { clash = true; break; }
    if (clash) { if ((this.clashT -= wall) <= 0) { this.clashT = 0.1; rumble(0.25, 0.1, 110); } }
    else this.clashT = 0;
    const s = me >= 0 ? b.sides[me] : undefined, m = s && activeMon(s);
    if (!s || !m) { this.lowHp = 0; this.beat = this.pulse = 0; this.lowK = 0; this.charge = 0; this.faintSeen = true; return; }
    // your Pokemon fainting, whatever did it (a hit, burn, poison, recoil, hazards): once, unless a logged hit's KO rumbled
    // for it this frame (on())
    if (m.fainted && !this.faintSeen && this.koRumbleT !== this.t) rumble(0.5, 0.9, 300);
    this.faintSeen = m.fainted;
    // low HP and its heartbeat (lub, then a softer dub 0.14 s later); none past the match's end or under the choose screen.
    // Its vignette fades in and out over 0.3 s (a heal, a swap, a faint, the results)
    const hp = m.maxHp ? m.hp / m.maxHp : 1;
    this.lowHp = m.fainted || hp >= 0.25 || b.over || b.choose ? 0 : hp < 0.1 ? 2 : 1;
    if (this.lowHp) {
      this.lowLv = this.lowHp;
      const bpm = 72 + 24 * clamp((0.25 - hp) / 0.15, 0, 1);
      this.beatPh = (this.beatPh + wall * bpm / 60) % 1;
      const tau = this.beatPh * 60 / bpm;
      this.beat = Math.max(thump(tau), 0.7 * thump(tau - 0.14));
      this.pulse = tau < 0.06 ? tau / 0.06 : Math.exp(-(tau - 0.06) / 0.2);
    } else { this.beat = 0; this.beatPh = 0; this.pulse *= Math.exp(-wall / 0.2); }
    this.lowK = clamp(this.lowK + (this.lowHp ? wall : -wall) / 0.3, 0, 1);
    // your charge: a rising buzz while it builds, a ping when it is full
    const a = s.ent.act as { fired?: boolean; canCharge?: boolean; t: number; wind: number; pow?: number } | null;
    this.charge = a && !a.fired && a.canCharge && a.t >= a.wind ? clamp(a.pow ?? 0, 0, 1) : 0;
    if (this.charge >= 1) { if (!this.chargeFull) rumble(0.55, 0, 40); }
    else if (this.charge > 0) { if ((this.chargeT -= wall) <= 0) { this.chargeT = 0.1; rumble(0.06 + 0.22 * this.charge, 0, 110); } }
    else this.chargeT = 0;
    this.chargeFull = this.charge >= 1;
  }
}
