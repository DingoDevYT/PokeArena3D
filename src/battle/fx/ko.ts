import { Vector3 } from 'three/webgpu';
import type { MonView } from '../mon';
import { rockNear, rocksBlock, type TPSCamera } from '../camera';
import { fitFov, mkPose, orbitPoint } from '../director';
import type { JuiceEvent } from '../juice';
import { SH } from '../particles';
import { rgb, type RGB } from './style';
import type { CineCtx } from './intro';

/* The final KO and the outro (docs/improve/game-feel.md §4.7-4.8, wow-features #1-#2, PLAN G2 items 2-3). Its clock is the sim's
   B.ko.t (tools/sim-juice.mjs: the sim holds 1.0 s on the blow that empties a team, then B.over comes 0.6 s later; synced, so a
   guest plays the same beats):
     0-0.08    a full freeze on the gameplay camera, the Full impact frame, trauma +0.6 (juice.ts)
     0.08-1.0  the fighters at 0.25x (cinema); the camera orbits the fainting Pokemon: D = H x 1.5 + 2.4, from 70 degrees off the
               attacker-to-victim bearing, sweeping 40 degrees (ease-out), FOV 48; the arena dims 0.35; letterbox; the music ducks
     1.0-1.6   the fighters back to 1x over 0.3 s; a 0.2 s blend to the winner shot (low in front: centre + facing x (H x 1.3 +
               2.8) + right x 0.8, FOV 52); the winner celebrates (Happy, else Roar) with a cry; its trainer nods (trainer.ts)
     B.over    the winner shot drifts 6 deg/s under the results, placed where the results ask (ZA_FRAME_WIN, camera.offsetLook);
               two confetti bursts in the winner's colour; the letterbox goes
   A double KO orbits the pair's midpoint and has no winner shot. A mid-match KO keeps the sim's 0.18 s hold with no camera
   takeover: a 0.06 s freeze, then 0.5x, and a short music duck. */

const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** the side colours (VISUAL-PLAN §1.2: you, foe), live from the HUD's tokens: Colour assist (za-theme.js zaApplyCvd) swaps the
 *  foe's red for orange, and the confetti follows */
const WHITE: RGB = [1, 1, 1];
const sideCol = (foe: boolean): RGB => { const z = (window as { ZA?: { you?: string; foe?: string } }).ZA; return rgb((foe ? z?.foe : z?.you) ?? (foe ? '#dc5f6f' : '#4faecc')); };
/** a body's half-width for framing: its trunk radius, or 45% of its height for the wide ones (coils, wings, leaves) */
const bodyExt = (m: MonView) => Math.max(m.radius, m.span * 0.45);
/** The orbit's distance from the body's centre: game-feel 4.7's D = H x 1.5 + 2.4, never less than what holds the whole body with
 *  a 30% margin at FOV 48 (16:9: 76.7 degrees across) */
const orbitDist = (H: number, ext: number) => Math.max(H * 1.5 + 2.4, (H * 0.65) / Math.tan(24 * DEG) + ext * 0.5, (ext * 1.3) / Math.tan(38.3 * DEG) + ext * 0.5);
/** how near a cinematic lens may come (along the floor) before it is pushed back out: most of the body still in frame, and never
 *  inside it */
const minDist = (H: number, ext: number) => Math.max(ext + 1.2, ((H * 0.55) / Math.tan(24 * DEG)) * 0.9);
type Aud = { cry?(id: string, vol?: number, x?: number): void; duck?(name: string, amount: boolean | number, o?: { attack?: number; release?: number; lp?: number }): void };
const aud = () => (globalThis as unknown as { AUDIO?: Aud }).AUDIO;

export class KoCine {
  /** the fighters' time scale (Battle3D runs their clocks at wall x cinema while this holds them) */
  cinema = 1;
  /** the arena dim this frame (the view's dim uniform; the Mega's wins when it is up) */
  dim = 0;
  private cur: object | null = null;
  private az0 = 0;
  private flip = 1;
  private celebrated = false;
  private confetti = 0;
  private midT = -1;
  private lastN = 0;
  private lastB: Battle | null = null;
  private drift = 0;
  private yaw0 = 0;
  private frameK = 0;
  private pose = mkPose();
  private win = mkPose();
  private v = new Vector3();
  private w = new Vector3();

  /** The fighters' clock this frame as a fraction of wall time: the final KO's cinema while it runs, the mid-match beat's in its
   *  hold, else 0 through hitstop (local hitstop, juice.ts) and 1 outside it. */
  scale(b: Battle) { if (b.ko && !b.demo) return this.cinema; if (b.hitstop > 0) return this.midT >= 0 ? this.cinema : 0; return 1; }

  /** Each frame (dt: wall s), before the Director's update. cam: the battle camera (its offsetLook, aspect). */
  update(dt: number, x: CineCtx, cam: TPSCamera) {
    const b = x.b;
    if (b !== this.lastB) { this.lastB = b; this.reset(b); }
    this.midBeat(dt, b);
    const ko = b.ko;
    if (!ko || b.demo) { this.cinema = this.midT >= 0 ? this.cinema : 1; this.dim = 0; return; }
    if (ko !== this.cur && this.cur === null) this.begin(x, ko);
    this.cur = ko;
    const t = ko.t, mons = x.mons, vic = mons[ko.side], winner = ko.both ? null : mons[1 - ko.side];
    if (!vic) return;
    // ---- the fighters' clock and the music
    this.cinema = t < 0.08 ? 0 : t < 1 ? 0.25 : 0.25 + 0.75 * smooth(1, 1.3, t);
    // (the music's KO duck: src/audio/director.ts, from B.ko, held into B.over's fade)
    this.dim = 0.35 * smooth(0.08, 0.3, t) * (1 - smooth(1, 1.25, t));
    // ---- the orbit round the fainting Pokemon (the pair's middle on a double KO)
    const P = this.pose, C = this.v.copy(vic.centre);
    let H = vic.span, ext = bodyExt(vic);
    if (ko.both && mons[1 - ko.side]) { const o = mons[1 - ko.side]; C.add(o.centre).multiplyScalar(0.5); H = Math.max(H, o.span); ext = Math.max(ext, bodyExt(o)) + o.root.position.distanceTo(vic.root.position) / 2; }
    const D = orbitDist(H, ext), az = this.az0 + this.flip * 40 * DEG * easeOut((t - 0.08) / 0.92);
    orbitPoint(P, C, D, 0.25 + 0.12 * D, az, 48);
    P.look.copy(C);
    x.dir.clear(C, P.pos, true, minDist(H, ext));
    // pulled in short of the orbit (a tree or a boulder of the cover on the line): the lens rises over the body by half what it lost;
    // and it widens to hold a long body reaching toward it (Eternatus' spines filled the frame from 1 m off)
    const short = D - Math.hypot(P.pos.x - C.x, P.pos.z - C.z);
    if (short > 0.05) P.pos.y += short * 0.5;
    if (!ko.both) P.fov = clamp(fitFov(vic, P.pos, H), 48, 62);
    const wIn = smooth(0.05, 0.27, t);
    if (t < 1 || !winner) { x.dir.shot('ko', 'orbit', P, wIn, { bars: b.over ? 0 : 1, hideHud: true }); this.outro(dt, x, b); return; }
    // ---- the winner
    if (!this.celebrated) {
      this.celebrated = true;
      this.yaw0 = this.winAngle(x, winner);
      winner.celebrate();
      const sp = activeMon(winner.side)?.sp as { id: string; isMega?: boolean; baseSpecies?: string } | undefined;
      if (sp) try { aud()?.cry?.(sp.isMega && sp.baseSpecies ? toId(sp.baseSpecies) : sp.id, 0.75, winner.side.ent.x); } catch { /* no audio */ }
    }
    // the angle is the winner's facing when the shot began (it may turn about afterwards), drifting 6 deg/s under the results
    const W = this.win, wc = winner.centre, Hw = winner.span, yaw = this.yaw0 + this.drift;
    if (b.over) this.drift += 6 * DEG * dt;
    // under the results: the winner where they ask for it (between the results column and the record ring) and at the height
    // they ask (visual-endcaps §4d.9), eased in over 0.25 s
    const fw = window.ZA_FRAME_WIN;
    this.frameK = fw ? this.frameK + (1 - this.frameK) * (1 - Math.exp(-dt / 0.25)) : this.frameK * Math.exp(-dt / 0.25);
    // (a long body's head and jaw reach well past its middle toward the lens: Wailord's open mouth filled the frame, so the lens
    // stands back by what the body reaches ahead of the usual half its height)
    const ahead = Math.max(0, winner.vis.fwd - Hw * 0.5);
    const d0 = Hw * 1.3 + 2.8 + ahead, dFw = fw ? clamp((Hw * 1.15) / (2 * Math.tan(26 * DEG) * Math.max(0.2, fw.h)) + ahead, 2.5, 16) : d0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), d = d0 + (dFw - d0) * this.frameK;
    W.pos.set(wc.x + fx * d - fz * 0.8, wc.y + 0.2, wc.z + fz * d + fx * 0.8);
    const chest = this.w.set(wc.x, wc.y + Hw * 0.18, wc.z);
    W.look.copy(chest); W.fov = 52; W.roll = 0;
    // (never nearer than 2.4 m off its front, and wider for a long one a rock pulled the lens in to)
    x.dir.clear(chest, W.pos, true, Math.max(minDist(Hw, bodyExt(winner)), winner.vis.fwd + 2.4));
    W.fov = clamp(fitFov(winner, W.pos, Hw), 52, 62);
    if (this.frameK > 1e-3 && fw) cam.offsetLook(W.pos, chest, fw.nx * this.frameK, fw.ny * this.frameK, W.fov, W.look);
    // (the line to the winner stays clear of tall grass and props: with the results asking for it off-centre, the look point is
    // beside the winner, and the dissolve's line to the look left a wall of grass blades over it: bug-hunt V10)
    x.dir.shot('ko', 'winner', W, 1, { bars: b.over ? 0 : 1, hideHud: true, blend: 'ease', dur: 0.2, see: chest });
    this.outro(dt, x, b);
  }

  /** the results: two confetti bursts over the winner, in its side's colour */
  private outro(dt: number, x: CineCtx, b: Battle) {
    if (!b.over || b.winner < 0 || this.confetti >= 2) return;
    const m = x.mons[b.winner];
    if (!m) return;
    this.confetti += dt;
    const n = this.confetti >= 0.45 ? 2 : this.confetti >= 0 ? 1 : 0;
    if (n > this.lastBurst) { this.lastBurst = n; this.burst(x, m, sideCol(!(b.winner === x.me || (x.me < 0 && b.winner === 0)))); }
  }
  private lastBurst = 0;
  private burst(x: CineCtx, m: MonView, col: RGB) {
    const K = x.vfx.K, c = m.centre, top = m.top + m.span * 0.1 + 0.6;
    for (let i = 0; i < 26; i++) {
      const p = K.pt(i % 2 ? SH.petal : SH.bit, c.x + rnd(-0.3, 0.3), top, c.z + rnd(-0.3, 0.3), rnd(1.4, 2.2), rnd(0.07, 0.12), rnd(0.06, 0.1), i % 3 ? col : WHITE, col, 1.4, 0);
      if (!p) return;
      const a = rnd(0, Math.PI * 2), s = rnd(1.2, 3);
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = rnd(2.5, 4.5); p.grav = 4.5; p.drag = 1.6; p.spin = rnd(-9, 9); p.rot = rnd(0, 6.28);
    }
  }

  /* The winner shot's bearing: its front, or up to 75 degrees round it when that keeps the lens back where the shot wants it.
     Straight in front, a rock of the cover or the court's edge pulled the lens in to the body's front: Wailord's chin filled
     the results (bug-hunt V10). Scored like begin()'s orbit: how much of the distance survives clear(), less a rock beside the
     lens or across the line, less a little for every degree off the front. */
  private winAngle(x: CineCtx, m: MonView) {
    const yaw = m.root.rotation.y, Hw = m.span, wc = m.centre, ahead = Math.max(0, m.vis.fwd - Hw * 0.5);
    const d = Math.max(Hw * 1.3 + 2.8 + ahead, clamp((Hw * 1.15) / (2 * Math.tan(26 * DEG) * 0.55) + ahead, 2.5, 16));
    const chest = this.w.set(wc.x, wc.y + Hw * 0.18, wc.z), p = this.v, mn = Math.max(minDist(Hw, bodyExt(m)), m.vis.fwd + 2.4);
    let best = -Infinity, pick = yaw;
    for (const o of [0, 25, -25, 50, -50, 75, -75]) {
      const a = yaw + o * DEG, fx = Math.sin(a), fz = Math.cos(a);
      p.set(wc.x + fx * d - fz * 0.8, wc.y + 0.2, wc.z + fz * d + fx * 0.8);
      x.dir.clear(chest, p, true, mn);
      const score = Math.min(1, Math.hypot(p.x - chest.x, p.z - chest.z) / d) - 0.15 * rockNear(p) - (rocksBlock(chest, p) > 0.3 ? 0.5 : 0) - Math.abs(o) / 300;
      if (score > best + 0.02) { best = score; pick = a; }
    }
    return pick;
  }

  private begin(x: CineCtx, ko: { side: number }) {
    const vic = x.mons[ko.side], att = x.mons[1 - ko.side];
    // from 70 degrees off the attacker-to-victim bearing, toward whichever side has the clearer view
    // (on the attacker's side of the victim, so the fall is seen from the front; the 40 degree sweep runs further round). Each
    // candidate is scored by how much of the orbit's distance survives the court, rock and terrain tests along its sweep
    const bear = att && vic ? Math.atan2(vic.root.position.x - att.root.position.x, vic.root.position.z - att.root.position.z) : 0;
    const C = vic.centre, ext = bodyExt(vic), D = orbitDist(vic.span, ext), mn = minDist(vic.span, ext), p = this.v;
    let best = -1;
    for (const off of [70, -70, 110, -110]) {
      const s = Math.sign(off), a0 = bear + Math.PI + off * DEG;
      let score = Infinity;
      for (const f of [0, 0.5, 1]) {
        const a = a0 + s * 40 * DEG * f;
        p.set(C.x + Math.sin(a) * D, C.y + 0.25 + 0.12 * D, C.z + Math.cos(a) * D);
        // (the floor in clear() keeps it out of the body; a lens lifted over a slope or pulled to the floor scores lower)
        const y0 = p.y;
        x.dir.clear(C, p, true, mn);
        score = Math.min(score, Math.hypot(p.x - C.x, p.z - C.z) / D - 0.15 * rockNear(p) - 0.1 * Math.max(0, p.y - y0) - (rocksBlock(C, p) > 0.3 ? 0.5 : 0));
      }
      if (score > best + 0.05) { best = score; this.az0 = a0; this.flip = s; }
    }
  }

  /** a KO that doesn't end the match: 0.06 s of full freeze, then 0.5x (the sim holds 0.18 s); its short music duck is the
   *  audio director's (src/audio/director.ts) */
  private midBeat(dt: number, b: Battle) {
    const L = b.jx as unknown as JuiceEvent[] | undefined;
    if (L) for (const e of L) if (e.n > this.lastN) { this.lastN = e.n; if (e.k === 'hit' && e.ko && !e.last) this.midT = 0; }
    if (this.midT >= 0) {
      this.midT += dt;
      if (this.midT > 0.3 || !(b.hitstop > 0)) { this.midT = -1; this.cinema = 1; }
      else this.cinema = this.midT < 0.06 ? 0 : 0.5;
    }
  }

  private reset(b: Battle) {
    this.cur = null; this.celebrated = false; this.confetti = 0; this.lastBurst = 0; this.midT = -1;
    this.drift = 0; this.frameK = 0; this.cinema = 1; this.dim = 0;
    this.lastN = Math.max(0, ...(b.jx ?? []).map((e) => e.n));
  }
}
