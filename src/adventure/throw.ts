import { Vector3, type Group, type Material, type Mesh, type Object3D } from 'three/webgpu';
import type { Battle3D } from '../battle/battle3d';
import { groundY } from '../battle/terrain';
import { sx, sy } from '../game/coords';
import { rgb, WHITE } from '../battle/fx/style';
import { catchA, throwBall } from './rules';

/* Aimed throws in a wild fight (docs/adventure/10 §3-§5; UD-09's default: aimed, with an Assisted throws setting forced on by
   touch). The trainer throws at the crosshair (TPSCamera.aimPoint); locked on, or assisted, at the body's centre led by its
   walk over the flight. The ball is an adventure-side object (10 C3), never in B.proj: fixed speed 21 m/s, g 15, the low
   solution, stepped at 120 Hz; it hits the wild one's hurt cylinder when the sim's canHit() would let a move through (10 C4),
   bounces off the ground and rests as a pickup that comes back at the fight's end (10 §3.4). A hit runs 10 §5.1's capture:
   the target goes into the ball (hidden and held by a side.script, the sim runs on: 10 C6), up to three shakes, then the
   click, or a break-out that riles it one tier for 6 s (10 §5.2). Odds are 10 §4.1's with the skill multipliers (§4.2: an
   unaware target x1.5, a back strike x1.5); critical captures are left for later. The mesh is a clone of the fight's own
   Poke Ball (src/battle/pokeball.ts's pool): no new shader. */

declare const AI_TIERS: Record<string, { dodge: number; react: number }>;

const V0 = 21, G = 15, R_BALL = 0.12, H = 1 / 120;
const TIERS = ['easy', 'normal', 'hard', 'champion'];
const RED = rgb('#ff4a3a'), GOLD = rgb('#ffd34a');
type Phase = 'wind' | 'fly' | 'rest' | 'hold' | 'done';
interface Ball { g: Group; spin: Object3D; lid: Object3D; phase: Phase; t: number; p: Vector3; v: Vector3; bounces: number; ax: Vector3; kind: BallKind }
/** the balls the bag throws (15 §1.3): the Premier Ball catches as a Poke Ball does, white with a red band (10 §7) */
export type BallKind = 'pokeball' | 'premierball';

export type ThrowEvent = 'hit' | 'miss' | 'caught' | 'broke' | null;

export class BallThrow {
  private balls: Ball[] = [];
  private cur: Ball | null = null;
  /** the capture under way: the roll, its shakes, the foe side's own script to give back */
  private hold: { caught: boolean; shakes: number; t: number; script: unknown; wasLocked: boolean; shaken: number } | null = null;
  private riledT = 0;
  private tier0 = '';
  private dodgeRoll = false;
  private tmp = new Vector3();
  /** the last throw's odds (what the HUD showed), for the log */
  lastP = 0;
  /** the kind of the last ball thrown (a catch keeps it: PartyMon.ball) */
  lastKind: BallKind = 'pokeball';
  constructor(private v: Battle3D) {}

  /** a ball is out (in the hand, in flight or holding a capture): no other throw */
  get busy() { return !!this.cur && this.cur.phase !== 'rest' && this.cur.phase !== 'done'; }
  get capturing() { return !!this.hold; }
  /** misses lying on the field, back to the bag when the fight ends */
  get pickups() { return this.balls.filter((b) => b.phase === 'rest').length; }

  private make(): Ball | null {
    const free = this.balls.find((b) => b.phase === 'done');
    if (free) return free;
    if (this.balls.length >= 6) return null;
    const src = this.v.vfx?.balls.root.children[0] as Group | undefined;
    if (!src?.parent) return null;
    const g = src.clone(true);
    g.name = 'adv-ball';
    src.parent.add(g);
    const spin = g.children[0], lid = spin?.children[5];
    if (!spin || !lid) { g.removeFromParent(); return null; }
    const b: Ball = { g, spin, lid, phase: 'done', t: 0, p: new Vector3(), v: new Vector3(), bounces: 0, ax: new Vector3(1, 0, 0), kind: 'pokeball' };
    this.balls.push(b);
    return b;
  }

  /** Throw now. assisted: at the body's centre with lead (also when locked on). Returns false if nothing could be thrown. */
  begin(b: Battle, assisted: boolean, kind: BallKind = 'pokeball'): boolean {
    if (this.busy || !b) return false;
    const v = this.v, me = v.mons[v.me], foe = v.mons[1 - v.me];
    if (!me || !foe) return false;
    const ball = this.make(); if (!ball) return false;
    this.dress(ball, kind); this.lastKind = kind;
    const tr = v.trainers[v.me]?.model;
    tr?.play('throw', true, 0.12, Math.max(0, (tr.releaseAt?.('throw') ?? 0.3) - 0.2));
    ball.phase = 'wind'; ball.t = 0; ball.bounces = 0;
    this.cur = ball;
    // where it goes: the crosshair's point, or (locked on, assisted) the body led by its walk
    const aim = !assisted && !v.camera.locked && v.camera.hasAimPoint ? v.camera.aimPoint.clone() : null;
    (ball as Ball & { aim?: Vector3 | null; assisted?: boolean }).aim = aim;
    (ball as Ball & { assisted?: boolean }).assisted = assisted || v.camera.locked;
    // a wild CPU may see it coming (10 §5.3): T.dodge x 0.5, x 1 while riled; never while unaware
    const fs = b.sides[1], T = typeof AI_TIERS !== 'undefined' ? AI_TIERS[fs.tier] : null;
    this.dodgeRoll = !!T && !this.unaware(b) && Math.random() < T.dodge * (this.riledT > 0 ? 1 : 0.5);
    return true;
  }

  /** the launch: from the hand at release, to the target point, on the low arc */
  private launch(ball: Ball & { aim?: Vector3 | null }, b: Battle) {
    const v = this.v, me = v.mons[v.me], foe = v.mons[1 - v.me], tr = v.trainers[v.me]?.model;
    const p0 = tr ? tr.hand(ball.p, 'R') : ball.p.copy(me.root.position).setY(me.root.position.y + 2);
    if (!Number.isFinite(p0.x)) ball.p.copy(me.root.position).setY(2);
    let p1: Vector3;
    if (ball.aim) p1 = ball.aim;
    else {
      // the centre, led by its walk over the flight time, solved twice (10 §3.1)
      const e = b.sides[1].ent, vx = (e.vx || 0) / 40, vz = (e.vy || 0) / 40;
      p1 = this.tmp.copy(foe.centre);
      for (let i = 0; i < 2; i++) { const d = Math.hypot(p1.x - ball.p.x, p1.z - ball.p.z), t = d / (Math.max(V0, Math.sqrt(G * d * 1.6)) * 0.95); p1 = this.tmp.set(foe.centre.x + vx * t, foe.centre.y, foe.centre.z + vz * t); }
    }
    const dx = p1.x - ball.p.x, dz = p1.z - ball.p.z, d = Math.max(0.01, Math.hypot(dx, dz)), dh = p1.y - ball.p.y;
    // 10 §3.2's 21 m/s reaches 29 m on the flat, its field fights' trainer standing ~5 m behind the partner; the arena's trainer stands
    // ~14 m back, 30-40 m from the foe, so a long throw goes faster (up to 32 m/s), just enough for the low arc to reach
    const v0 = Math.min(32, Math.max(V0, Math.sqrt(G * (d + Math.max(0, dh)) * 1.6)));
    const disc = v0 ** 4 - G * (G * d * d + 2 * dh * v0 * v0);
    const th = disc < 0 ? Math.PI / 4 : Math.atan((v0 * v0 - Math.sqrt(disc)) / (G * d));
    ball.v.set((dx / d) * v0 * Math.cos(th), v0 * Math.sin(th), (dz / d) * v0 * Math.cos(th));
    ball.ax.set(-dz / d, 0, dx / d);
    ball.g.position.copy(ball.p); ball.g.visible = true; ball.g.scale.setScalar(0.75);
    ball.lid.rotation.x = 0;
  }

  /** 10 §4.2: committed or helpless at impact */
  private unaware(b: Battle) {
    const s = b.sides[1], e = s.ent, m = s.team[s.cur];
    if (this.riledT > 0 && !(m.status === 'slp' || m.status === 'frz')) return false;
    return !!(e.act || e.laser || e.dash || (e.lock ?? 0) > 0.05 || (e.stun ?? 0) > 0 || (m.vol?.recharge ?? 0) > 0 || m.status === 'slp' || m.status === 'frz');
  }

  /** Each frame of the fight (wall seconds; the fight's own clock stops in the pause, and so does this). */
  update(dt: number, b: Battle | null): ThrowEvent {
    if (!b) return null;
    const paused = !!b.paused;
    if (this.riledT > 0 && !paused) { this.riledT -= dt; if (this.riledT <= 0 && this.tier0) { b.sides[1].tier = this.tier0; this.tier0 = ''; } }
    for (const ball of this.balls) {
      if (ball.phase === 'rest') { ball.t += dt; ball.g.position.y = groundY(ball.p.x, ball.p.z) + R_BALL + Math.sin(ball.t * 3) * 0.02; }
    }
    const ball = this.cur as (Ball & { aim?: Vector3 | null }) | null;
    if (!ball || paused) return null;
    ball.t += dt;
    if (ball.phase === 'wind') {
      // the ball leaves the hand ~0.18 s after the press (10 §3.1)
      if (ball.t >= 0.18) { this.launch(ball, b); ball.phase = 'fly'; ball.t = 0; }
      return null;
    }
    if (ball.phase === 'fly') return this.fly(ball, b, dt);
    if (ball.phase === 'hold') return this.capture(ball, b, dt);
    return null;
  }

  private fly(ball: Ball, b: Battle, dt: number): ThrowEvent {
    const v = this.v, foe = v.mons[1 - v.me], s = b.sides[1], e = s.ent;
    ball.g.scale.setScalar(Math.min(1, 0.75 + ball.t * 3));
    // a dodge the CPU rolled for at the release, taken when contact is near (the sim's own roll: i-frames, so the ball misses)
    if (this.dodgeRoll && foe) {
      const d = Math.hypot(foe.centre.x - ball.p.x, foe.centre.z - ball.p.z), sp = Math.hypot(ball.v.x, ball.v.z) || 1, T = AI_TIERS[s.tier];
      if (d / sp < 0.35 + (T?.react ?? 0.3) * 0.3) { this.dodgeRoll = false; s.intent.dodge = true; s.dodgeCd = 0; }
    }
    for (let n = Math.max(1, Math.round(dt / H)); n > 0; n--) {
      ball.p.addScaledVector(ball.v, H); ball.v.y -= G * H;
      // the wild one's hurt cylinder (its body as the camera's crosshair sees it, with 0.4 m of slack at the feet and the top)
      if (foe && !s.team[s.cur].fainted && e.iframes <= 0 && e.hidden <= 0 && e.enterT <= 0) {
        const fp = foe.root.position, r = foe.radius + R_BALL, y0 = foe.centre.y - foe.height / 2 - 0.4, y1 = foe.centre.y + foe.height / 2 + 0.4;
        if (Math.hypot(ball.p.x - fp.x, ball.p.z - fp.z) < r && ball.p.y > y0 && ball.p.y < y1) { this.hit(ball, b); return 'hit'; }
      }
      const gy = groundY(ball.p.x, ball.p.z) + R_BALL;
      if (ball.p.y < gy) {
        ball.p.y = gy; ball.bounces++;
        ball.v.y = Math.abs(ball.v.y) * 0.35; ball.v.x *= 0.7; ball.v.z *= 0.7;
        if (ball.bounces >= 3 || Math.hypot(ball.v.x, ball.v.y, ball.v.z) < 1.2) { ball.phase = 'rest'; ball.t = 0; ball.spin.rotation.set(0, 0, 0); ball.g.position.copy(ball.p); this.cur = null; return 'miss'; }
      }
    }
    if (ball.t > 3.5) { ball.phase = 'rest'; ball.t = 0; ball.p.y = groundY(ball.p.x, ball.p.z) + R_BALL; ball.g.position.copy(ball.p); this.cur = null; return 'miss'; }
    ball.g.position.copy(ball.p);
    ball.spin.setRotationFromAxisAngle(ball.ax, ball.t * 14);
    return null;
  }

  /** the hit: the roll, and the target into the ball */
  private hit(ball: Ball, b: Battle) {
    const s = b.sides[1], e = s.ent, m = s.team[s.cur], fac = { x: e.aimX ?? 0, z: e.aimY ?? 1 }, fl = Math.hypot(fac.x, fac.z) || 1;
    const dh = Math.hypot(ball.v.x, ball.v.z) || 1, back = (ball.v.x / dh) * (fac.x / fl) + (ball.v.z / dh) * (fac.z / fl) >= 0.5;
    const skill = (this.unaware(b) ? 1.5 : 1) * (back ? 1.5 : 1);
    const a = catchA(m.sp.id, m.hp, m.maxHp, m.status, 1, skill), r = throwBall(a);
    this.lastP = a;
    this.hold = { caught: r.caught, shakes: r.shakes, t: 0, script: s.script, wasLocked: this.v.camera.locked, shaken: 0 };
    // into the ball: hidden (canHit() is false, its laser or dash ends as at a faint), held still; the fight runs on
    e.hidden = 99; e.act = null; e.dash = null; e.laser = null;
    s.script = (side: Side) => { Object.assign(side.intent, { mx: 0, my: 0, use: -1, dodge: false, mega: false, hold: -1 }); };
    ball.phase = 'hold'; ball.t = 0;
    ball.spin.rotation.set(0, 0, 0);
    ball.g.rotation.y = Math.atan2(this.v.camera.cam.position.x - ball.p.x, this.v.camera.cam.position.z - ball.p.z);
    const K = this.v.vfx?.K;
    K?.flash(ball.p.x, ball.p.y, ball.p.z, 1.1, RED, 0.25, 2.4);
    K?.ringB(ball.p.x, ball.p.y, ball.p.z, 0.1, 0.9, 0.3, WHITE, 2.2);
  }

  /** 10 §5.1: lid open (0.08 s), absorb, lid shut at 0.32, drop and rest by 0.8, a shake every 0.85 s, the click at 3.5 */
  private capture(ball: Ball, b: Battle, dt: number): ThrowEvent {
    const h = this.hold!, t = (h.t += dt), gy = groundY(ball.p.x, ball.p.z) + R_BALL, K = this.v.vfx?.K;
    ball.lid.rotation.x = t < 0.32 ? -1.22 * Math.min(1, t / 0.08) : -1.22 * Math.max(0, 1 - (t - 0.32) / 0.06);
    if (t < 0.32) ball.g.position.copy(ball.p);
    else if (t < 0.8) { const k = (t - 0.32) / 0.48; ball.g.position.set(ball.p.x, ball.p.y + (gy - ball.p.y) * k * k + Math.sin(Math.min(1, k) * Math.PI * 3) * 0.08 * (1 - k), ball.p.z); }
    else ball.g.position.set(ball.p.x, gy, ball.p.z);
    // the shakes
    const k = Math.floor((t - 0.8) / 0.85);
    if (t > 0.8 && k < h.shakes) {
      const ph = ((t - 0.8) % 0.85) / 0.45;
      ball.spin.rotation.z = ph < 1 ? Math.sin(ph * Math.PI * 2) * 0.42 : 0;
      if (ph >= 1 && h.shaken <= k) { h.shaken = k + 1; try { AUDIO.gen('click', 0.3); } catch { /* no sound */ } }
    } else ball.spin.rotation.z = 0;
    if (h.caught && t >= 3.5) {
      K?.sparks(ball.g.position.x, ball.g.position.y + 0.1, ball.g.position.z, 8, 0, 1, 0, 1, 3, GOLD, 0.6, 0.06, 4);
      K?.flash(ball.g.position.x, ball.g.position.y, ball.g.position.z, 0.6, WHITE, 0.2, 2);
      ball.phase = 'done'; this.cur = null; this.hold = null;
      return 'caught';
    }
    if (!h.caught && t >= 0.95 + 0.85 * h.shakes) {
      // the break-out: the lid pops, it comes back out where the ball lay, riled
      const s = b.sides[1], e = s.ent;
      e.hidden = 0; e.enterT = 0.35; e.iframes = 0.8;
      e.x = sx(ball.g.position.x); e.y = sy(ball.g.position.z);
      s.script = h.script as Side['script'];
      if (!this.tier0) this.tier0 = s.tier;
      const i = TIERS.indexOf(this.tier0);
      s.tier = TIERS[Math.min(TIERS.length - 1, (i < 0 ? 0 : i) + 1)];
      const ai = (s as Side & { ai?: { thinkT: number } }).ai; if (ai) ai.thinkT = 0;
      this.riledT = Math.min(12, this.riledT > 0 ? this.riledT + 3 : 6);
      if (h.wasLocked) this.v.camera.locked = true;
      K?.flash(ball.g.position.x, ball.g.position.y, ball.g.position.z, 1.2, WHITE, 0.25, 2.6);
      K?.sparks(ball.g.position.x, ball.g.position.y, ball.g.position.z, 10, 0, 1, 0, 1, 4, WHITE, 0.4, 0.06, 4);
      ball.phase = 'done'; ball.g.visible = false; this.cur = null; this.hold = null;
      return 'broke';
    }
    return null;
  }

  /** riled after a break-out (the HUD's RILED pennant) */
  get riled() { return this.riledT > 0; }

  /** a Premier Ball wears the pool's white on its top and its red on the band and the button's rim (the same two materials: no new
   *  shader); a Poke Ball has them back */
  private dress(ball: Ball, kind: BallKind) {
    ball.kind = kind;
    const sp = ball.spin.children as Mesh[], upper = ball.lid.children[0] as Mesh | undefined, lower = sp[0], band = sp[1], ring = sp[2];
    if (!upper || !lower || !band || !ring) return;
    const u = ball.g.userData as { mats?: { upper: Material; band: Material; ring: Material } };
    u.mats ??= { upper: upper.material as Material, band: band.material as Material, ring: ring.material as Material };
    const prem = kind === 'premierball';
    upper.material = prem ? lower.material : u.mats.upper;
    band.material = prem ? u.mats.upper : u.mats.band;
    ring.material = prem ? u.mats.upper : u.mats.ring;
  }

  /** the fight is over: balls put away; returns the misses picked up, by kind */
  end(b: Battle | null) {
    const n: Record<BallKind, number> = { pokeball: 0, premierball: 0 };
    for (const ball of this.balls) if (ball.phase === 'rest') n[ball.kind]++;
    if (this.hold && b) { const s = b.sides[1]; s.script = this.hold.script as Side['script']; s.ent.hidden = 0; }
    if (this.tier0 && b) b.sides[1].tier = this.tier0;
    this.hold = null; this.cur = null; this.riledT = 0; this.tier0 = ''; this.dodgeRoll = false;
    for (const ball of this.balls) { ball.phase = 'done'; ball.g.visible = false; }
    return n;
  }
}
