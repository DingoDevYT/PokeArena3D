import { Vector3 } from 'three/webgpu';
import type { ArenaView } from '../arena';
import type { MonView } from '../mon';
import type { TrainerView } from '../trainer';
import type { Vfx } from '../vfx';
import { aerial, fitFov, mkPose, overShoulder, type Director } from '../director';
import { rockNear, rocksBlock } from '../camera';
import { groundY } from '../terrain';
import { palOf } from './style';

/* The battle intro (docs/improve/game-feel.md §4.9, wow-features #9, PLAN G2 item 5; VISUAL-PLAN Q3: +1.2 s on a fight from the
   loading screen, none on a Rematch or a Restart). Driven by B.countdown, which is host-authoritative and synced (cd), so both
   screens of an online match play the same beats:
     cd 4.2-3.0  aerial: high over the arena, turning 7 deg/s (P.P3's marquee goes over it)          [letterbox, no HUD]
     cd 3.0-2.0  the foe's side: their trainer throws (the ball leaves the hand at 2.75), the ball lobs 0.45 s to the spawn and
                 bursts, the Pokemon grows out of the light, roars and cries                           [letterbox, no HUD]
     cd 2.0-1.0  your side, over your trainer's shoulder: your throw (1.75), the burst, the reveal      [letterbox; the HUD returns]
     cd 1.0-0    the swoop down into the gameplay pose                                                 [letterbox out]
   Skip (offline only): OK, M1 or DODGE before the swoop jumps to it, both Pokemon out at once.
   Mid-fight send-outs (every swap and the one after a KO) get the quick version: the throw starts just before it lets go, a
   0.15 s streak to the body as it grows, a pop of light; a swap's recall gets the red tether to the body going back. */

export type IntroPhase = 'aerial' | 'foe' | 'you' | 'swoop';
/** seconds the intro adds to the countdown, and the countdown it then starts from */
export const INTRO_ADD = 1.2, INTRO_LEN = 3 + INTRO_ADD;
const THROW_FOE = 2.75, THROW_YOU = 1.75, FLIGHT = 0.45, APEX = 1.6;
/** the letterbox while the count's digits show: 9% x 0.8 = 7.2% of the height, clear of za-theme.js's ring at the top centre */
const BARS_COUNT = 0.8;
const SFX = { throw: 'assets/sfx/DUN_Throw_Arc.ogg', open: 'assets/sfx/_UNK_DUN_Spreading_Light.ogg', quick: 'assets/sfx/DUN_Throw_Start.ogg', pop: 'assets/sfx/_UNK_DUN_Flash.ogg' };
export const BALL_SFX = Object.values(SFX);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
type Aud = { fx?(src: string, o?: { vol?: number; rate?: number; x?: number }): unknown; play(src: string, vol?: number, rate?: number, x?: number): void };
const aud = () => (globalThis as unknown as { AUDIO?: Aud }).AUDIO;
/** a presentation sound: each screen plays its own (AUDIO.fx is never forwarded to a guest) */
export function sfx(src: string, vol = 0.8, x?: number) { try { const A = aud(); if (A?.fx) A.fx(src, { vol, x }); else A?.play(src, vol, 1, x); } catch { /* no audio yet */ } }

export interface CineCtx {
  b: Battle; mons: MonView[]; trainers: TrainerView[]; me: number; dir: Director; vfx: Vfx; arena: ArenaView;
  /** the lens's position (the camera's, last frame) */
  eye: Vector3;
  /** a side's Pokemon came out of its ball (Battle3D plays its cry) */
  onReveal(side: number): void;
}

/** where a ball lands for a body: its middle, no higher than 1.5 m over its lowest point (a flier's hover included) */
function ballTarget(m: MonView, out: Vector3) {
  return out.set(m.root.position.x, clamp(m.centre.y, m.bot + 0.45, m.bot + 1.5), m.root.position.z);
}
/** how far the foe shot stands back from their Pokemon: by its height through the idle (Eternatus' spines reach far over its
 *  3.2 m) and 1.5x what it reaches toward the lens past half that (it faces the court: Wailord's head filled the frame) */
function foeBack(m: MonView) { const H = Math.max(0.8, m.span); return 2.6 + H * 1.1 + Math.max(0, m.vis.fwd - H * 0.5) * 1.5; }
const typeCol = (s: Side) => palOf((activeMon(s)?.sp?.types?.[0] as string) ?? 'Normal').main;

export class IntroCine {
  /** off; armed (a fresh fight: the bodies wait in their balls); run (the countdown started long enough for it); done */
  state: 'off' | 'armed' | 'run' | 'done' = 'off';
  /** published as R3D.battle.intro for P.P3's overlay: the phase, seconds into the intro, its length */
  readonly info: { phase: IntroPhase | ''; t: number; len: number } = { phase: '', t: 0, len: INTRO_LEN };
  private thrown = [false, false];
  private started = [false, false];
  private revealed = [false, false];
  private cdMax = 0;
  private a0 = 0;
  private side = 1;
  private pose = mkPose();
  private v = new Vector3();
  private w = new Vector3();
  private c = new Vector3();

  /** A fresh fight's first frame: hold both bodies (and the trainers' first throws) for the intro. */
  arm(mons: MonView[], trainers: TrainerView[]) {
    this.state = 'armed'; this.cdMax = 0; this.info.phase = ''; this.info.t = 0;
    this.thrown = [false, false]; this.started = [false, false]; this.revealed = [false, false];
    for (const m of mons) m.held = true;
    for (const t of trainers) t.scripted = true;
  }

  /** Off at once (a fight without it, or a new battle): everything shows. */
  off(mons: MonView[], trainers: TrainerView[]) {
    this.state = 'off'; this.info.phase = '';
    for (const m of mons) m.held = false;
    for (const t of trainers) { t.scripted = false; t.framed = false; }
  }

  /** Each frame (dt: wall s), before the Director's update. */
  update(dt: number, x: CineCtx) {
    const { b, mons, trainers } = x;
    if (this.state === 'off' || this.state === 'done') return;
    const cd = b.countdown ?? 0;
    // a guest has no count until the host's first snapshot: it waits in the dark with the bodies held. NETSYNC is a classic
    // script's top-level const: reachable by name, never as a globalThis property (that read kept a guest waiting for good)
    const waiting = b.guest && !(typeof NETSYNC !== 'undefined' && NETSYNC.sa > 0);
    if (waiting) { this.info.phase = 'aerial'; return; }
    this.cdMax = Math.max(this.cdMax, cd);
    if (this.state === 'armed') {
      // the countdown didn't start long (the host has the intro off, or a guest joined late): everyone simply comes out
      if (this.cdMax < 3.5 && cd < 2.95) { this.finish(x, true); return; }
      if (this.cdMax >= 3.5) this.begin(x);
      else return;
    }
    if (cd <= 0) { this.finish(x, false); return; }
    // skip (offline only): straight to the swoop, both out at once
    if (x.dir.skipAsked) { x.dir.skipAsked = false; if (cd > 1 && !b.guest) { b.countdown = Math.min(cd, 1); this.revealAll(x); } }
    const t = INTRO_LEN - (b.countdown ?? 0), me = x.me, foe = 1 - me;
    this.info.t = t;
    // the throws: each trainer's clip starts so the ball leaves the hand on its beat
    this.throwBeat(x, foe, THROW_FOE, cd);
    this.throwBeat(x, me, THROW_YOU, cd);
    // a ball that never made it (a trainer that didn't load): its Pokemon is out by its phase's end
    if (cd <= 2.15 && !this.revealed[foe]) this.reveal(x, foe, true);
    if (cd <= 1.15 && !this.revealed[me]) this.reveal(x, me, true);
    // ---- the camera
    const P = this.pose, A = x.arena, mf = mons[foe], mm = mons[me], tf = trainers[foe]?.model, tm = trainers[me]?.model;
    let tight = false;
    if (cd > 3) {
      this.info.phase = 'aerial';
      // far enough out to hold both spawns, never past the court's edge
      const ctr = this.c.copy(mf.root.position).add(mm.root.position).multiplyScalar(0.5);
      ctr.y = groundY(ctr.x, ctr.z);
      const d = mf.root.position.distanceTo(mm.root.position), R = clamp(d * 0.45, 8, Math.max(8, Math.min(A.half.x, A.half.z) + 2));
      aerial(P, ctr, R, clamp(d * 0.5, 9, 20), this.a0 + (7 * Math.PI / 180) * t, 55);
      P.look.y += 0.5;
      x.dir.shot('intro', 'aerial', P, 1, { bars: 1, hideHud: true, skippable: !b.guest });
    } else if (cd > 2) {
      this.info.phase = 'foe';
      // from the court, low and a little to the side, looking out along the line to their trainer: the Pokemon comes out in the
      // foreground facing the lens, the trainer throws from behind it
      const S = mf.root.position, T = tf ? tf.root.position : this.w.copy(S).multiplyScalar(1.25);
      let tx = T.x - S.x, tz = T.z - S.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      // sized to the body as drawn: its height through the idle (Eternatus' spines reach far over its 3.2 m), lifted by its hover,
      // and stood back by what it reaches toward the lens past half its height (it faces the court: Wailord filled the frame)
      const g = groundY(S.x, S.z), H = Math.max(0.8, mf.span), lift = Math.max(0, mf.bot - g), back = foeBack(mf);
      P.pos.set(S.x - tx * back - tz * 2 * this.side, g + lift + 0.9 + H * 0.35, S.z - tz * back + tx * 2 * this.side);
      P.look.set(S.x + tx * Math.min(l, 6) * 0.45, g + lift + 0.9 + H * 0.25, S.z + tz * Math.min(l, 6) * 0.45); P.fov = 44; P.roll = 0;
      x.dir.clear(P.look, P.pos);
      // the lens widens to keep the body in frame (a long one reaching toward it, or one the clear() pulled in to a rock): its height
      // and its longest reach, from the body's near side (how far it reaches toward the lens, off its root)
      P.fov = clamp(fitFov(mf, P.pos, H), 44, 64);
      // the HUD comes back once their Pokemon is out (za-theme.js holds it to the count's 2 itself), so it is fully in well before
      // GO; the bars sit a little lower under the count's ring (top centre) once the digits show. The lens keeps the line to the
      // trainer clear (tall grass round the spawn hid the throw on the Grove, the Shore, the Crater and the Plaza)
      const see = tf ? this.c.copy(T).setY(T.y + 1.1) : undefined;
      x.dir.shot('intro', 'foe', P, 1, { bars: BARS_COUNT, hideHud: cd > 2.25, skippable: !b.guest, blend: 'cut', see });
    } else {
      this.info.phase = cd > 1 ? 'you' : 'swoop';
      const S = mm.root.position, T = tm ? tm.root.position : this.w.copy(S).multiplyScalar(1.25);
      let fx = S.x - T.x, fz = S.z - T.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
      const look = this.v.set(S.x, groundY(S.x, S.z) + 0.8, S.z);
      overShoulder(P, T, fx, fz, look, 2.2, 1.1, 2.7, 52);
      // behind a trainer who stands past the court's edge; where the map ends right there (Victory Road's cliffs: a lens pad under
      // 1 m) the lens stays over the court instead, the trainer just behind it
      tight = A.lensPad.x < 1 || A.lensPad.z < 1;
      x.dir.clear(look, P.pos, tight);
      const w = cd > 1 ? 1 : smooth(cd);
      x.dir.shot('intro', 'you', P, w, { bars: cd > 1 ? BARS_COUNT : 0, hideHud: false, skippable: cd > 1 && !b.guest, blend: 'cut' });
    }
    // the trainers in the shot stay in it (no near-lens fade), but for one the lens stands right in front of
    for (const tv of trainers) tv.framed = cd > 1 && !(tight && tv.side.idx === me);
    void dt;
  }

  private begin(x: CineCtx) {
    this.state = 'run';
    const me = x.me, foe = 1 - me, S = x.mons[me].root.position, F = x.mons[foe].root.position;
    // the aerial starts 140 degrees round from your spawn's bearing, so it opens looking across the arena at you
    this.a0 = Math.atan2(S.x - (S.x + F.x) / 2, S.z - (S.z + F.z) / 2) + (140 * Math.PI) / 180;
    // the foe shot's side: the one nearer the middle of the court
    const T = x.trainers[foe]?.model?.root.position;
    if (T) {
      // (and not against a rock of the cover: it would fill a third of the frame)
      let tx = T.x - F.x, tz = T.z - F.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const back = foeBack(x.mons[foe]), cost = (s: number) => {
        const p = this.v.set(F.x - tx * back - tz * 2 * s, 0, F.z - tz * back + tx * 2 * s);
        return Math.hypot(p.x, p.z) * 0.1 + rockNear(p) * 2 + (rocksBlock(F, p) > 0.3 ? 3 : 0);
      };
      this.side = cost(1) <= cost(-1) ? 1 : -1;
    }
    // the sim's own send-out bursts (fired at startBattle, under the loading screen) are not drawn: the balls make their own
    x.vfx.muteNow(x.b);
  }

  /** start side's throw so its ball leaves the hand at countdown `at`, and throw the ball then */
  private throwBeat(x: CineCtx, side: number, at: number, cd: number) {
    const tv = x.trainers[side], tm = tv?.model, m = x.mons[side];
    if (!tm || this.revealed[side]) return;
    const rel = tm.releaseAt('throw');
    // (a frame that comes late starts the clip that far in)
    if (!this.started[side] && cd <= at + rel) { this.started[side] = true; tm.play('throw', true, 0.12, Math.min(rel, Math.max(0, at + rel - cd))); }
    if (!this.thrown[side] && cd <= at) {
      this.thrown[side] = true;
      const from = tm.hand(this.v), to = ballTarget(m, this.w);
      x.vfx.balls.throwArc(from, to, APEX, FLIGHT, typeCol(m.side), m.height, () => this.reveal(x, side, false));
      sfx(SFX.throw, 0.55);
    }
  }

  private reveal(x: CineCtx, side: number, quick: boolean) {
    if (this.revealed[side]) return;
    this.revealed[side] = true;
    const m = x.mons[side];
    if (quick) { const p = ballTarget(m, this.v); x.vfx.K.flash(p.x, p.y, p.z, 1, typeCol(m.side), 0.2, 2.4); }
    m.reveal();
    sfx(SFX.open, 0.7);
    x.onReveal(side);
  }

  private revealAll(x: CineCtx) { for (let i = 0; i < 2; i++) this.reveal(x, i, true); }

  private finish(x: CineCtx, quick: boolean) {
    this.revealAll(x);
    if (quick) for (const m of x.mons) m.held = false;
    for (const t of x.trainers) { t.framed = false; }
    this.state = 'done'; this.info.phase = '';
  }
}

/* Mid-fight send-outs: the trainers flag them (TrainerView.sent); this throws the quick ball and, for a swap, the recall tether. */
const tv0 = new Vector3(), tv1 = new Vector3(), tv2 = new Vector3();
export function sendOuts(x: CineCtx, introOn: boolean) {
  for (const tv of x.trainers) {
    const kind = tv.sent, recalled = tv.recalled;
    tv.sent = 0;
    if (!kind || (kind === 1 && introOn)) continue;
    const tm = tv.model, m = x.mons[tv.side.idx];
    if (!tm || !m) continue;
    const from = tm.hand(tv0).clone(), to = ballTarget(m, tv1).clone(), col = typeCol(m.side);
    // the ball opens at the body's near side, toward the thrower: at its middle it hung inside the body for half a second, in
    // plain view through the swap-in blink (Snorlax wore it on its back)
    const dx = from.x - to.x, dz = from.z - to.z, l = Math.hypot(dx, dz) || 1, V = m.vis, y = m.root.rotation.y;
    const f = (Math.sin(y) * dx + Math.cos(y) * dz) / l, s = Math.sqrt(Math.max(0, 1 - f * f));
    const r = Math.min(l * 0.6, ((f > 0 ? f * V.fwd : -f * V.back) + s * V.side) * 0.85 + 0.15);
    const open = tv2.set(to.x + (dx / l) * r, to.y, to.z + (dz / l) * r).clone();
    x.vfx.balls.streak(from, open, col, m.height, () => sfx(SFX.pop, 0.5));
    sfx(SFX.quick, 0.45);
    if (recalled) {
      const rig = x.vfx.tetherRig(tv);
      const hand = new Vector3(), body = to.clone();
      x.vfx.balls.recall(rig, () => (tv.model ? tv.model.hand(hand) : null), () => body);
    }
  }
}
