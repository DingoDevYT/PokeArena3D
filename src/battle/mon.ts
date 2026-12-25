import { Box3, Color, Group, LoopOnce, LoopRepeat, Vector3, type AnimationAction, type Bone, type Matrix4, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { disposeModel, spawnModel, speciesById, type Model } from '../engine/models';
import { setFade } from '../engine/toon';
import { PX, hex, sx as simX, sy as simY, wx, wz } from '../game/coords';
import { findBack, findHead, findMouth, type Anchor } from './anchor';
import { MEGA_CHARGE } from './fx/mega';
import { TIERS, type JuiceEvent } from './juice';
import { resolveOrigin, resolveOrigins, type OriginMove } from './origins';
import type { Expression, Mouth } from '../engine/anim/EyeController';

const CLIP = { idle: 'Idle', walk: 'Walk_Loop', run: 'Run_Loop', phys: 'Attack_Physical', spec: 'Attack_Special', roar: 'Roar', sleep: 'Sleep' };
/** the rim colour aimed for this frame (scratch: lerped into each body's own uniform) */
const RIM = new Color();
/** a near miss's rim flash: the theme's accent (VISUAL-PLAN §1.2) */
const ACCENT = new Color();
let accentS = '';
const FLIPPERS = new Set(['pikachu', 'charizard', 'pidgeot']); // dodge with a flip (and, in the air, a barrel roll)
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = { out: (k: number) => 1 - (1 - k) ** 3, in: (k: number) => k * k, inOut: (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2) };

/** Bodies kept from the last fight for the next one, by the id they were spawned for (MonView.release / take). */
export type BodyPool = Map<string, Model[]>;
/** Free what no side took. */
export function drainPool(pool: BodyPool) { for (const a of pool.values()) for (const m of a) disposeModel(m); pool.clear(); }

/** Per-species measurements, taken once on a live copy: when each attack clip's blow lands, and the run speed it suits; vis:
 *  where the body reaches through its idle (measureVis). */
interface Measure { impact: Record<string, number>; dur: Record<string, number>; vis?: Vis }
/** A body's reach through its idle, in metres from its feet (root space, facing +Z): its lowest and highest point (a hovering
 *  body's lo is its hover; Eternatus' spines reach 1.7x its height), and how far it reaches ahead, behind and to either side. */
export interface Vis { lo: number; hi: number; fwd: number; back: number; side: number }
const measures = new Map<string, Measure>();
/** when a special-attack clip fires: measured, else a little before its middle */
const fireAt = (id: string, clip: string, dur: number) => measures.get(id)?.impact[clip] ?? dur * 0.45;

/* One side's Pokemon on the field. Reads the sim's entity every frame and turns it into a pose: the HOME clip that
   fits (idle / walk / run / physical / special / roar), retimed so the clip's blow lands exactly when the sim fires the
   move, plus a procedural layer on the body pivot for everything the clips lack: hit recoil, the dodge jump, charge
   crouch, faint topple, send-out and recall, sleep, freeze, dig and fly. */
export class MonView {
  readonly root = new Group();
  model?: Model;
  private models = new Map<number, Model>();
  private cur = -1;
  private act: unknown = null;
  private actClip = '';
  private holdT = 0;       // seconds spent pinning the attack clip (charge hold / channelled laser)
  private running = false; // gait hysteresis: walk <-> run
  private moveK = 0;       // 0 standing .. 1 moving: eases the procedural gait in and out
  private stepPhase = 0;
  private bank = 0;        // flyers roll into turns
  private yaw = 0;
  private recoil = { v: 0, x: 0 }; // spring: tilt back on a hit
  private squash = { v: 0, x: 0 };
  /** the hit vibration: offset now, direction (body space), size, how long it runs (its hit's freeze), wall seconds since
   *  the hit, phase (cycles) */
  private shake = { ox: 0, oz: 0, dx: 0, dz: 0, amp: 0, T0: 0, age: 0, ph: 0 };
  /** the juice log (B.jx) read so far: the battle it belongs to, and the newest record seen */
  private jxB: Battle | null = null;
  private jxN = 0;
  private hpWas = -1;
  private hpCur = -1;
  /** seconds left of a near miss's accent rim flash (an attack passed through this side's dodge: the log's dodge record) */
  private nearT = 0;
  /** this is the local player's Pokemon (Battle3D sets it each frame): only yours flashes its rim on a near miss */
  mine = false;
  private flashK = 0;
  private lastFlash = 0;
  private painT = 0;        // seconds left of the pained face after a hit
  private faintT = -1;
  private landT = -9;
  private hidePhase = 0; // 0 visible .. 1 gone (fly / dig)
  private ghost?: { m: Model; t: number };
  private megas = new Map<number, Promise<Model | null>>(); // Mega models, spawned hidden at load (prepMega); megaDone: resolved ones
  private megaDone = new Map<number, Model | null>();
  private megaT = 0;       // seconds left of the evolution beat (white-hot flash, pop) after the model swap
  private megaSpecT = 0;   // the Mega form's special-attack flourish still to play after the swap
  private chest = new Vector3();
  /** world point of the mouth / back, from the model's skeleton (see anchor.ts); mouthKind is '' when only a guess is left */
  readonly mouthW = new Vector3();
  /** the current move's fire point (world) when move-origins.json has one: originMove is that move's id, else '' */
  readonly originW = new Vector3();
  originMove = '';
  /** a laser / beam firing from several points at once (Blastoise's cannons): those points, how many, and the beam's direction */
  readonly originPts = [0, 0, 0, 0, 0, 0].map(() => new Vector3());
  originN = 0;
  readonly originDirW = new Vector3(0, 0, 1);
  private shot = 0;
  private lastAct: unknown = null;
  readonly backW = new Vector3();
  mouthKind = '';
  hasBack = false;
  wade = 0;
  height = 1;
  /** ground height under the body (m): terrain arenas raise it on ledges and plateaus */
  gy = 0;
  speciesId = '';
  /** world position of the body's centre, for projectiles, numbers, rings */
  readonly centre = new Vector3();
  readonly head = new Vector3();
  /** the body on the field's reach through its idle (measureVis: a flier's lo is its hover), and this frame's lowest and highest
   *  world height of it (floored at its feet): what the shots, the plate, the lock ring and the hit span frame */
  vis: Vis = { lo: 0, hi: 1, fwd: 0.5, back: 0.5, side: 0.5 };
  bot = 0;
  top = 1;
  /** how tall the body stands through its idle (m): its height, or a flier's spread when its idle reaches further */
  get span() { const lo = this.vis.lo; return Math.max(0.3, this.vis.hi - (lo < -0.04 ? lo : Math.max(0, lo))); }
  /** world height of the foe nameplate's anchor (Battle3D.toScreen): nine-tenths up the body, on the sim's hover (eased, so a
   *  hop or a dodge doesn't bounce the plate) */
  plateY = 1.2;
  private liftS = 0;
  /** your Pokemon's see-through while its body stands between the lens and the foe (Battle3D.seeFoe eases it; 1 = solid) */
  seeK = 1;
  /** G2's intro: the body stays out of sight (still placed and posed, so shots can frame its spot) until reveal() */
  held = false;
  /** reveal()'s grow-out-of-the-light, s left (0.3 s), and a one-shot clip held over the idle (reveal's roar, celebrate) */
  private revealT = 0;
  private revealK = 0;
  private showClip = '';
  private showT = 0;

  /** Out of the ball (fx/intro.ts): the body grows out of the light over 0.3 s, white-hot, and roars once. */
  reveal() {
    if (!this.held) return;
    this.held = false; this.revealT = 0.3;
    this.showOnce(['Roar', CLIP.spec]);
  }
  /** The winner's moment (fx/ko.ts): Happy when the model has it, else Roar (or its special attack) once, held over the idle. */
  celebrate() { this.showOnce(['Happy', 'Roar', CLIP.spec]); }
  private showOnce(names: string[]) {
    const A = this.model?.anim, n = names.find((x) => A?.actions.has(x));
    if (!A || !n) return;
    this.showClip = n; this.showT = A.actions.get(n)!.getClip().duration - 0.05;
  }

  constructor(public side: Side, private scene: Group, private pool?: BodyPool) {
    this.root.name = 'side' + side.idx;
    scene.add(this.root);
  }

  /** a kept body for spawn id `id` (BodyPool), reset to a fresh copy's state, or undefined */
  private take(id: string) {
    const m = this.pool?.get(id)?.pop();
    if (!m) return undefined;
    const fx = m.fx;
    fx.flash.value = 0; fx.tintAmt.value = 0; fx.tint.value.setRGB(0, 0, 0); fx.rim.value.setRGB(1, 0.97, 0.9); fx.rimAmt.value = 0.32;
    setFade(fx, 1);
    m.root.visible = false; m.root.userData.fainted = false;
    m.body.position.set(0, 0, 0); m.body.rotation.set(0, 0, 0); m.body.scale.setScalar(1); m.spin.rotation.set(0, 0, 0);
    m.eyes.expression = 'neutral'; m.eyes.mouth = 'neutral'; m.eyes.jaw = 0;
    const A = m.anim;
    A.stopAll();
    if (A.idleName) { A.play(A.idleName, 0); A.mixer.update(0); }
    return m;
  }

  /** The fight is over and the next one starts (Battle3D.attach): every body this side spawned goes into `pool` for the next
   *  fight's sides to take (perf-audit P10: a Rematch, or the same teams again, spawns, measures and sets up nothing, and
   *  their draws are already set up); a base form a Mega replaced (its clips are gone) is freed. */
  release(pool: BodyPool) {
    this.endGhost();
    this.gone = true; this.root.removeFromParent();
    for (const m of this.spawned) {
      const key = m.root.userData.poolKey as string | undefined;
      if (!key || m.root.userData.spent) { disposeModel(m); continue; }
      m.root.removeFromParent(); m.root.visible = false;
      let a = pool.get(key);
      if (!a) pool.set(key, (a = []));
      a.push(m);
    }
    this.spawned.clear(); this.models.clear(); this.megaDone.clear();
  }

  /** Follow a new battle's side (same team species): the move preview restarts its mini fight every loop. */
  rebind(side: Side) {
    this.side = side; this.cur = -1; this.act = null; this.actClip = ''; this.faintT = -1; this.hidePhase = 0; this.landT = -9;
    this.endGhost();
    for (const m of this.models.values()) { m.root.visible = false; m.root.removeFromParent(); }
    this.model = undefined;
  }

  // every body spawned for this side (team, Megas, the base form a Mega replaced): freed with the battle, GPU textures included
  private spawned = new Set<Model>();
  private gone = false;
  private own(m: Model) { if (this.gone) { disposeModel(m); return m; } this.spawned.add(m); return m; }
  dispose() { this.gone = true; this.root.removeFromParent(); for (const m of this.spawned) disposeModel(m); this.spawned.clear(); this.models.clear(); this.megaDone.clear(); }

  /** Every body this side may show this battle: its team and the Megas built for it (for the pre-battle shader warm-up). */
  bodies(): Model[] { return [...new Set([...this.models.values(), ...[...this.megaDone.values()].filter((m): m is Model => !!m)])]; }

  /* Only the body on the field (and a recalling ghost) is in the scene graph: a benched body hidden in it still cost a
     matrix walk every frame in the scene pass, the head-cam and update() (perf-audit P13). It joins this.root on its
     swap-in and leaves when its recall ends, a newer swap hides it, or the Mega replaces it. */
  /** Battle3D.warmBodies: every body in the scene graph for the warm-up frames (on), then only the ones on the field again. */
  warm(on: boolean) {
    for (const m of this.bodies()) {
      if (on) this.root.add(m.root);
      else if (m !== this.model && m !== this.ghost?.m) m.root.removeFromParent();
    }
  }

  async preload() {
    await Promise.all([...this.side.team.map((m, i) => this.modelFor(i, m)), ...this.side.team.map((m, i) => { const ms = megaTarget(m); return ms ? this.prepMega(i, ms.id) : null; })]);
  }

  private async modelFor(i: number, m: Mon): Promise<Model> {
    let mod = this.models.get(i);
    if (!mod) {
      const id = m.sp.isMega ? m.sp.baseSpecies : m.sp.id;
      // the last fight's body of this species, kept (Battle3D.attach): measured, face-rigged and already drawn everywhere
      const kept = this.take(id);
      if (kept) { this.own(kept); this.models.set(i, kept); return kept; }
      // a model that won't load (missing from the deploy, a stalled request) fights as the doll stand-in, never as nothing:
      // one failed body left the whole fight unready, so invisible (bug-audit B07)
      const m0 = await spawnModel(id).catch((e) => { console.warn('model', id, e); return spawnModel('missing:' + id, speciesById(id)?.height); });
      m0.root.userData.poolKey = id;
      mod = this.own(m0);
      mod.root.visible = false;   // out of the scene graph until it is sent out (update)
      this.models.set(i, mod);
      measureSpecies(mod);
      faceSetup(mod);
      try { mod.root.userData.mouth = findMouth(mod.root); mod.root.userData.back = findBack(mod.root); } catch { /* guess */ }
    }
    return mod;
  }

  /** dt: the fight clock (0 through hitstop); wall: real time, for what runs through a hitstop (the hit vibration); across:
   *  the battle camera's horizontal right (world x, z), the axis the hit vibration takes */
  update(dt: number, b: Battle, wall = dt, across?: { x: number; z: number }) {
    const s = this.side, e = s.ent, m = activeMon(s);
    // ---- swap: the old body recalls (shrinks into red light), the new one is the active model
    if (s.cur !== this.cur) {
      this.endGhost(); // a recall still shrinking when the next swap comes would be left behind, small and red
      if (this.model && this.cur >= 0 && !this.model.root.userData.fainted) this.ghost = { m: this.model, t: 0 };
      else if (this.model) { this.model.root.visible = false; this.model.root.removeFromParent(); }
      this.cur = s.cur;
      this.model = this.models.get(s.cur);
      this.act = null; this.actClip = ''; this.faintT = -1; this.hidePhase = 0; this.moveK = 0; this.bank = 0; this.seeK = 1;
      if (this.model) {
        if (this.ghost?.m === this.model) this.endGhost(); // swapped straight back in
        this.root.add(this.model.root);
        this.model.root.visible = true; this.model.root.userData.fainted = false;
        setFade(this.model.fx, 1); this.model.body.rotation.set(0, 0, 0); this.model.body.position.set(0, 0, 0);
        this.model.spin.rotation.set(0, 0, 0); this.model.body.scale.setScalar(1);
        this.model.anim.play(CLIP.idle);
        this.yaw = Math.atan2(e.aimX, e.aimY);
      }
      this.speciesId = m.sp.id;
    }
    this.updateGhost(dt);
    if (m.megaed && this.model && m.sp.id !== this.model.sp.id) this.megaSwap(m);
    const mod = this.model;
    if (!mod) return;
    if (!mod.root.userData.face) faceSetup(mod); // a body that skipped modelFor (a Mega form)
    this.height = mod.height;
    this.vis = measures.get(mod.sp.id)?.vis ?? (mod.root.userData.vis ??= { lo: 0, hi: mod.height, fwd: mod.radius, back: mod.radius, side: mod.radius });

    // ---- place + face
    const moving = Math.hypot(e.vx, e.vy) > 20;
    let want = this.yaw;
    if (e.laser) want = Math.atan2(Math.cos(e.laser.ang), Math.sin(e.laser.ang));
    else if (e.dash) want = Math.atan2(e.dash.dx, e.dash.dy);
    else if (e.act || e.aimIdle < 1 || (INPUT.mouseAim && !s.cpu && !s.remote)) want = Math.atan2(e.aimX, e.aimY);
    else if (moving && !e.dodge) want = Math.atan2(e.vx, e.vy);
    if (s.cpu && !e.act && !e.laser && !e.dash) want = moving && (s as Side & { ai: { faceMove?: boolean } }).ai.faceMove ? Math.atan2(e.vx, e.vy) : Math.atan2(e.aimX, e.aimY);
    const yaw0 = this.yaw;
    if (!m.fainted && !(m.status === 'frz')) this.yaw += angDiff(want, this.yaw) * (1 - Math.exp(-dt * (e.act || e.dash ? 22 : 12)));
    // terrain arenas: the body stands on the sim's ground (e.gz, which falls smoothly off a ledge); a guest smooths the
    // host's falls between snapshots, and its gliding position reads the ground under itself in between
    const gz = Math.max(e.gz ?? 0, groundAt(e.x, e.y)) / PX;
    this.gy = b.guest && this.gy - gz > 0.25 && dt > 0 ? this.gy + (gz - this.gy) * (1 - Math.exp(-dt * 14)) : gz;
    this.root.position.set(wx(e.x), this.gy, wz(e.y));
    this.root.rotation.y = this.yaw;
    let lift = e.z / PX; // hover / hop / dodge arc from the sim
    if (e.dodge) lift += Math.sin((1 - e.dodge.t / (e.dodge.T || 0.33)) * Math.PI) * 0.45; // the dodge reads as a real jump
    // wading: grounded fighters sink into a pond (the floor dips under the water)
    let pond = false;
    for (const p of b.puddles) if (Math.hypot(p.x - e.x, p.y - e.y) < p.r * 0.92) { pond = true; break; }
    this.wade += ((pond && e.z < 2 ? Math.min(0.22, this.height * 0.09) : 0) - this.wade) * (1 - Math.exp(-dt * 6));
    lift -= this.wade;

    // ---- choose a clip
    const A = mod.anim, has = (n: string) => A.actions.has(n);
    let clip = has(CLIP.idle) ? CLIP.idle : A.idleName ?? '';
    // Mega Evolution: through the charge the base form winds up its special attack, its fire moment landing exactly as the
    // shell breaks (B.mega.t = MEGA_CHARGE, fx/mega.ts); the Mega form then carries the same clip on from its own fire
    // moment to the end (megaSwap)
    const mg = b.mega as { side: unknown; t: number; done?: boolean } | null, megaSpec = has(CLIP.spec) ? CLIP.spec : '';
    let megaHold = -1;
    if (mg && mg.side === s && !mg.done && megaSpec && !m.fainted) {
      clip = megaSpec;
      megaHold = fireAt(mod.sp.id, megaSpec, A.actions.get(megaSpec)!.getClip().duration) * Math.pow(clamp(mg.t / MEGA_CHARGE, 0, 1), 0.85);
    } else if (this.megaSpecT > 0 && megaSpec && !m.fainted) { clip = megaSpec; this.megaSpecT -= dt; }
    let speed = 1;
    let hold = -1; // >= 0: pin the attack clip at this time instead of playing it (charge hold, channelled laser)
    const act = e.act;
    if (act && act !== this.act) { this.act = act; this.actClip = ''; this.holdT = 0; }
    if (!act) { this.act = null; this.actClip = ''; }
    const spd = Math.hypot(e.vx, e.vy) / PX; // m/s
    // Charizard and Pidgeot idle in flight and Exeggutor has no gait: they move on their idle plus a procedural layer
    const gaitless = !has(CLIP.walk) && !has(CLIP.run);
    const scaleH = Math.sqrt(mod.height / 2);
    if (m.fainted) clip = A.current ? this.clipName(A.current) : clip;
    else if (act) {
      const mv = act.move, cat = mv.category;
      clip = cat === 'Physical' ? CLIP.phys : cat === 'Special' ? CLIP.spec : CLIP.roar;
      if (!has(clip)) clip = has(CLIP.spec) ? CLIP.spec : has(CLIP.phys) ? CLIP.phys : clip;
      const imp = measures.get(mod.sp.id)?.impact[clip] ?? 0.6, dur = measures.get(mod.sp.id)?.dur[clip] ?? 1.5;
      if (this.actClip !== clip) {
        this.actClip = clip; this.restart(clip);
        // a short wind-up starts the clip part-way in, so the blow still lands on the fire moment at a sane speed
        const a = A.actions.get(clip); if (a && !act.fired) a.time = Math.max(0, imp - Math.max(0.05, act.wind - act.t) * 2.2);
      }
      const ct = this.clipTime(clip);
      if (!act.fired) {
        if (act.canCharge && act.t >= act.wind) {
          // holding a charge shot: draw back a little from the blow and tremble there until release (a frozen clip
          // reads as a stalled model)
          this.holdT += dt;
          hold = Math.max(0, imp - 0.12 * ease.out(clamp(this.holdT / 0.3, 0, 1)) + 0.02 * Math.sin(this.holdT * 27));
        } else speed = clamp((imp - ct) / Math.max(0.08, act.wind - act.t + 0.001), 0.05, 3); // land the blow on the fire moment
      } else if (e.laser && ct >= imp - 0.02) {
        // channelling: hold the firing pose with a pulse, so the body pushes the beam rather than freezing
        this.holdT += dt;
        hold = imp + 0.035 * (0.5 + 0.5 * Math.sin(this.holdT * 34));
      } else if (e.laser) speed = 2.4;
      else speed = clamp((dur - imp) / Math.max(0.15, act.recover + 0.25), 0.8, 2.2);
    } else if (this.showT > 0 && has(this.showClip)) { clip = this.showClip; this.showT -= dt; }
    else if (e.dash) { clip = has(CLIP.run) ? CLIP.run : has(CLIP.walk) ? CLIP.walk : clip; speed = 1.8; }
    else if (m.status === 'slp' && has(CLIP.sleep)) clip = CLIP.sleep;
    else if (b.over && b.winner === s.idx && has('Happy') && !moving) clip = 'Happy'; // SV / Trinity rigs celebrate the win
    else if (moving && !e.dodge) {
      const thr = 3.4 * scaleH;
      this.running = spd > thr * (this.running ? 0.88 : 1.12);
      clip = this.running && has(CLIP.run) ? CLIP.run : has(CLIP.walk) ? CLIP.walk : has(CLIP.run) ? CLIP.run : clip;
      speed = gaitless ? 1.15 + 0.35 * clamp(spd / thr, 0, 1.5) // quicker wingbeats / bob
        : clamp(spd / ((clip === CLIP.run ? 4.6 : 2.4) * scaleH), 0.6, 1.9);
    }
    if (m.status === 'frz') speed = 0;
    const frozen = b.hitstop > 0 && !b.over && !(b.mega && (b.mega as { side: unknown }).side === s); // a Mega Evolving body keeps moving
    if (frozen) speed *= 0.05; // hit-stop freezes the clips too
    if (clip && A.current?.getClip().name.split('|').pop() !== clip && !(act && this.actClip === clip)) A.play(clip);
    const cur = A.current;
    if (cur) {
      // the attack's retiming only applies while the attack is what's playing (it hands back to idle when it ends)
      const attacking = !!act && !!this.actClip && cur === A.actions.get(this.actClip);
      const stop = frozen;
      if (attacking && hold >= 0 && !stop) { cur.time += (Math.min(hold, cur.getClip().duration) - cur.time) * (1 - Math.exp(-dt * 30)); cur.timeScale = 0; }
      else cur.timeScale = act && !attacking ? (m.status === 'frz' ? 0 : stop ? 0.05 : 1) : speed;
      if (megaHold >= 0 && cur === A.actions.get(megaSpec)) { cur.time = megaHold; cur.timeScale = 0; } // the wind-up, pinned to the Mega charge
    }
    A.update(dt);

    // ---- procedural layer (pivot = body group at the feet)
    const body = mod.body, H = mod.height;
    // hit recoil: the sim sets e.flash on every hit
    if (e.flash > 0 && this.lastFlash <= 0) { this.recoil.v -= 9; this.squash.v += 6; this.flashK = 1; this.painT = 0.5; }
    this.lastFlash = e.flash;
    spring(this.recoil, 0, 120, 11, dt); spring(this.squash, 0, 260, 13, dt);
    this.flashK = Math.max(0, this.flashK - dt * 7);
    // (an idle that dips under the floor its first frame stands on - Tentacruel's tentacles sank 15 cm - stands that much higher)
    const sink = this.vis.lo < -0.04 ? -this.vis.lo : 0;
    let rx = this.recoil.x * 0.06, rz = 0, py = lift + sink + mod.anim.lift() * mod.height, sy = 1 + this.squash.x * 0.03, spinX = 0, spinZ = 0;
    // windup / charge crouch, laser recoil shake
    if (act && !act.fired) { const k = clamp(act.t / Math.max(0.1, act.wind), 0, 1); sy *= 1 - 0.06 * ease.out(k) * (act.charging ? 1.5 : 1); if (act.charging || act.pow) rz += Math.sin(b.time * 60) * 0.012; }
    if (e.laser) { rx += -0.04 + Math.sin(b.time * 50) * 0.01; }
    // dodge jump: crouch, stretch up, tuck forward, land squash
    if (e.dodge) {
      const p = 1 - e.dodge.t / (e.dodge.T || 0.33);
      sy *= p < 0.12 ? 1 - 0.18 * (p / 0.12) : p < 0.5 ? 1.12 : 1 - 0.06 * Math.sin((p - 0.5) * Math.PI);
      const dl = Math.atan2(e.dodge.dx, e.dodge.dy) - this.yaw; // jump direction relative to facing
      rx += Math.cos(dl) * 0.3 * Math.sin(p * Math.PI); rz -= Math.sin(dl) * 0.3 * Math.sin(p * Math.PI);
      // Light bodies flip forward / back (about the middle, not the feet); a sidestep barrel-rolls only in the air. Every
      // other dodge is a leaning hop: heavy bodies cartwheeling, or anything rolling on foot, read as the model tipping
      // onto its side.
      const sideways = Math.abs(Math.sin(dl)) > 0.6;
      if (FLIPPERS.has(mod.sp.id) && (!sideways || mod.flying)) {
        const turn = ease.inOut(clamp((p - 0.08) / 0.84, 0, 1)) * Math.PI * 2;
        if (sideways) spinZ = -Math.sign(Math.sin(dl)) * turn; else spinX = Math.sign(Math.cos(dl)) * turn;
      }
    }
    // dash: lean into it
    if (e.dash) rx += 0.22;
    else if (moving && !act) rx += clamp(spd * 0.025, 0, 0.12);
    // no walk / run clip: flyers pitch into the flight, climb a little and bank into turns; walkers bob and sway a step
    const travel = gaitless && (moving || e.dash) && !act && !e.dodge && !m.fainted && m.status !== 'frz';
    this.moveK += ((travel ? clamp(spd / (3.4 * scaleH), 0.35, 1.3) : 0) - this.moveK) * (1 - Math.exp(-dt * 5));
    const turn = dt > 0 ? angDiff(this.yaw, yaw0) / dt : 0;
    this.bank += ((travel && mod.flying ? clamp(-turn * 0.09, -0.45, 0.45) : 0) - this.bank) * (1 - Math.exp(-dt * 6));
    if (gaitless && mod.flying) { rx += 0.26 * this.moveK; py += 0.05 * H * this.moveK; rz += this.bank; }
    else if (gaitless) {
      if (travel) this.stepPhase += (spd * dt) / (0.32 * H) * Math.PI;
      const st = Math.sin(this.stepPhase), k = Math.min(1, this.moveK);
      py += Math.abs(st) * 0.03 * H * k; rz += st * 0.05 * k; sy *= 1 - 0.035 * (1 - Math.abs(st)) * k;
    }
    // send-out: grow out of the ball's light
    let scale = 1;
    if (e.enterT > 0) { const k = 1 - e.enterT / 0.35; scale = Math.max(0.05, ease.out(clamp(k, 0, 1))); mod.fx.flash.value = Math.max(mod.fx.flash.value, 1 - k); }
    // ... or out of the intro's ball, on its own clock (the sim's enterT ran out under the countdown)
    if (this.revealT > 0) { this.revealT = Math.max(0, this.revealT - wall); const k = 1 - this.revealT / 0.3; scale = Math.max(0.05, ease.out(k)); this.revealK = 1 - k; }
    // sleep: settle low, slow breath
    if (m.status === 'slp' && !this.actClip) { sy *= 0.9 + Math.sin(b.time * 2.2) * 0.03; rx += 0.08; }
    // fly / dig: vanish upward or into the ground; land with a drop and a squash
    const hidden = e.hidden > 0 && !m.fainted;
    this.hidePhase = clamp(this.hidePhase + (hidden ? dt / 0.22 : -dt / 0.1), 0, 1);
    if (hidden) { if (e.flying) py += ease.in(this.hidePhase) * 9; else py -= this.hidePhase * H * 1.1; }
    if (!hidden && this.hidePhase > 0) py += this.hidePhase * (e.flying === false ? -H : 6);
    if (e.landT && e.landT !== this.landT) { this.landT = e.landT; this.squash.v -= 10; }
    mod.root.visible = this.hidePhase < 0.98 || !hidden;
    // faint: topple over, sink, fade
    if (m.fainted) {
      if (this.faintT < 0) { this.faintT = 0; mod.root.userData.fainted = true; }
      this.faintT += dt;
      const k = clamp(this.faintT / 0.7, 0, 1);
      rz += ease.in(k) * 1.45 * (this.side.idx ? -1 : 1);
      py -= ease.in(clamp((this.faintT - 0.5) / 0.8, 0, 1)) * H * 0.25;
      if (k >= 1 && this.faintT < 0.8) this.squash.v -= 4;
      setFade(mod.fx, clamp(1 - (this.faintT - 1.0) / 0.6, 0, 1));
      if (mod.anim.current) mod.anim.current.timeScale = Math.max(0, 1 - this.faintT * 2);
    }
    body.position.y = py;
    this.hitShake(e, m, b, H, wall, across);
    body.position.x = this.shake.ox; body.position.z = this.shake.oz;
    body.rotation.x = rx; body.rotation.z = rz;
    mod.spin.rotation.set(spinX, 0, spinZ);
    body.scale.set(scale / Math.sqrt(sy), scale * sy, scale / Math.sqrt(sy));

    // ---- shading tells (render.js outlineTell): type colour while winding up / charging / channelling, white when hit, red under 25% HP
    const fx = mod.fx;
    fx.flash.value = Math.max(this.flashK * 0.85, e.enterT > 0 ? fx.flash.value : 0, this.revealK) * (m.fainted ? 0 : 1);
    this.revealK = 0;
    if (this.held) mod.root.visible = false;
    this.megaFx(mod, dt);
    const tellType = (act && (!act.fired || e.laser)) ? act.move.type : '';
    const low = m.hp / m.maxHp < 0.25 && !m.fainted && Math.floor(b.time * 4) % 2 === 0;
    // a near miss outranks the rest for its 0.2 s of wall time: the rim flashes the accent (game-feel 4.13)
    this.nearT = Math.max(0, this.nearT - wall);
    const near = this.nearT > 0 && !m.fainted;
    if (near) { const a = window.ZA?.accent ?? '#1fd9ff'; if (a !== accentS) { accentS = a; ACCENT.set(a); } RIM.copy(ACCENT); }
    else RIM.setHex(tellType ? hex(TYPE_COLOR[tellType]) : low ? 0xff3030 : 0xfff6e8);
    const rk = near ? wall : dt;
    fx.rim.value.lerp(RIM, 1 - Math.exp(-rk * (near ? 40 : 18)));
    fx.rimAmt.value += ((near ? 2.2 * Math.min(1, this.nearT / 0.08) : tellType ? 1.6 + (act?.pow ?? 0) * 1.6 : low ? 1.1 : 0.32) - fx.rimAmt.value) * (1 - Math.exp(-rk * (near ? 40 : 14)));
    // status glow
    const st = m.status, pulse = 0.5 + 0.5 * Math.sin(b.time * 6);
    const tint = fx.tint.value;
    if (st === 'frz') { tint.setRGB(0.45, 0.75, 1.0); fx.tintAmt.value = 0.55; }
    else if (st === 'psn' || st === 'tox') { tint.setRGB(0.6, 0.15, 0.8); fx.tintAmt.value = 0.35 * pulse; }
    else if (st === 'brn') { tint.setRGB(1, 0.3, 0.05); fx.tintAmt.value = 0.3 * (Math.random() < 0.3 ? 1 : 0.4); }
    else if (st === 'par') { tint.setRGB(1, 0.9, 0.2); fx.tintAmt.value = Math.random() < 0.06 ? 0.7 : 0; }
    else { tint.setRGB(0, 0, 0); fx.tintAmt.value = 0; }
    // iframes blink (swap-in invulnerability, not the dodge)
    const blink = e.iframes > 0 && !e.dodge && e.enterT <= 0 && Math.floor(b.time * 20) % 2 === 0;
    if (!m.fainted) setFade(fx, Math.min(blink ? 0.45 : 1, this.seeK > 0.98 ? 1 : this.seeK));
    // face: what the Pokemon is going through, most pressing first; EyeController shows it with whatever the model has
    // (eye / mouth atlas cells, eyelid and jaw bones). Runs after the mixer, so it sits on top of the clip.
    this.painT = Math.max(0, this.painT - dt);
    const hpK = m.maxHp ? m.hp / m.maxHp : 1, cat = act?.move?.category as string | undefined;
    let face: Expression = 'neutral', mouth: Mouth = 'neutral', jaw = 0;
    if (m.fainted) { face = 'pain'; mouth = 'open'; }                                          // knocked out: screwed shut, slack-jawed
    else if (b.over && b.winner === s.idx) { face = 'happy'; mouth = 'smile'; }
    else if (st === 'slp') { face = 'closed'; jaw = 0.05 + 0.05 * Math.sin(b.time * 2.2); }  // breathing
    else if (st === 'frz') { face = 'pain'; mouth = 'grimace'; }                               // straining against the ice
    else if (this.painT > 0 || e.stun > 0) { face = 'pain'; mouth = 'grimace'; jaw = 0.3 * this.painT; }
    else if (act || e.laser) {
      face = 'sharp';                                                                          // determined
      mouth = e.laser ? 'wide' : !act.fired ? (cat === 'Physical' ? 'neutral' : 'open') : cat === 'Physical' ? 'open' : 'wide';
    } else if (st === 'par') { const jolt = b.time % 1.9 < 0.28; face = jolt ? 'pain' : 'sharp'; mouth = jolt ? 'open' : 'grimace'; }
    else if (e.dodge || e.dash) face = 'sharp';
    else if (hpK < 0.25) { face = 'half'; mouth = 'pant'; }                                    // worn out
    const eyes = mod.eyes;
    eyes.expression = face; eyes.mouth = mouth; eyes.jaw = jaw; eyes.blinking = !m.fainted && st !== 'frz';
    eyes.update(dt);

    // ---- anchors for effects (this body's matrices only: a recalling ghost's are the render's)
    this.root.updateWorldMatrix(false, false);
    mod.root.updateMatrixWorld(true);
    // (lo: the body's lowest point over py's base; a sinking idle's is under it, by the sink py added above)
    const gy = this.gy, V = this.vis, lo = V.lo < -0.04 ? V.lo : Math.max(0, V.lo);
    this.centre.set(this.root.position.x, gy + py + (lo + V.hi) * 0.5, this.root.position.z);
    this.head.set(this.root.position.x, gy + py + V.hi + H * 0.02, this.root.position.z);
    this.bot = gy + py + lo; this.top = gy + py + V.hi;
    this.liftS += (Math.max(0, e.z) / PX - this.liftS) * (1 - Math.exp(-wall * 4));
    this.plateY = gy + this.liftS + sink + lo + (V.hi - lo) * 0.9 + 0.25;
    this.chest.copy(this.centre);
    const am = mod.root.userData.mouth as Anchor | null | undefined, ab = mod.root.userData.back as Anchor | null | undefined;
    this.mouthKind = am ? am.kind : '';
    if (am) this.mouthW.copy(am.off).applyMatrix4(am.bone.matrixWorld); else this.mouthW.set(0, 0, 0);
    this.hasBack = !!ab;
    if (ab) this.backW.copy(ab.off).applyMatrix4(ab.bone.matrixWorld);
    // the fire point of the move in hand (src/data/move-origins.json: Blastoise's cannons in turn, palms, cheeks, tail orbs);
    // a new act advances the shot count, so alternating anchors take turns
    const mv = (e.laser?.move ?? e.act?.move) as OriginMove | undefined;
    if (e.act && e.act !== this.lastAct) { this.lastAct = e.act; this.shot++; }
    // lasers and beams fire from every point at once (both of Blastoise's cannons): the streams meet a little ahead, at
    // originW, and the one beam the sim aims at the crosshair leaves from there
    this.originN = 0;
    let ok = false;
    if (mv) {
      const arch = (window as unknown as { archetype?: (m: unknown) => string }).archetype?.(mv);
      const n = arch === 'laser' || arch === 'beam' ? resolveOrigins(mod.root, this.speciesId, mv, this.originPts) : 0;
      if (n > 1) {
        const C = this.originW.set(0, 0, 0), P = this.originPts;
        for (let i = 0; i < n; i++) C.add(P[i]);
        C.divideScalar(n);
        let spread = 0;
        for (let i = 0; i < n; i++) spread = Math.max(spread, P[i].distanceTo(C));
        if (spread > 0.15) {
          const bm = (e.laser ?? (b as unknown as { beams?: { side: number; dead?: boolean; laser?: boolean; ang: number; pitch?: number }[] }).beams?.find((o) => o.side === s.idx && !o.dead && !o.laser)) as { ang: number; pitch?: number } | undefined;
          if (bm) { const p = bm.pitch ?? 0; this.originDirW.set(Math.cos(bm.ang) * Math.cos(p), Math.sin(p), Math.sin(bm.ang) * Math.cos(p)); }
          else this.originDirW.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
          C.addScaledVector(this.originDirW, spread * 1.4);
          this.originN = n; ok = true;
        }
      }
      if (!ok) ok = !!resolveOrigin(mod.root, this.speciesId, mv, this.shot, this.originW);
    }
    this.originMove = ok && mv ? mv.id : '';
    // for the sim's 3D hit tests (battle.js bodyV): this body's bottom-to-top span as drawn (a flier's from its hover up, not
    // from the floor under it) and mouth height, in sim px above height 0 (the ground it stands on included)
    // where shots leave (sim px): the move's own fire point, else the mouth; the sim fires through the crosshair from here
    const fire = this.originMove ? this.originW : am ? this.mouthW : null;
    const bv = this.bv;
    bv.foot = this.bot * PX; bv.top = this.top * PX; bv.mouth = (fire ? Math.max(gy + 0.2, fire.y) : Math.max(gy + 0.45, this.centre.y + H * 0.12)) * PX;
    bv.mx = fire ? simX(fire.x) : undefined; bv.my = fire ? simY(fire.z) : undefined;   // the sim reads mx only when it is a number
    ((window as unknown as { BODYV3D?: object[] }).BODYV3D ??= [])[this.side.idx] = bv;
  }
  /** this side's BODYV3D entry, rewritten every frame (one object for the battle, not one a frame) */
  private bv: { foot: number; top: number; mouth: number; mx: number | undefined; my: number | undefined } = { foot: 0, top: 0, mouth: 0, mx: undefined, my: undefined };

  /* The hit vibration (game-feel 4.1, a fighting game's hit shake). Every hit the sim logs against this side (a B.jx 'hit'
     record that is neither a laser tick nor a KO) shakes the body at 32 Hz of wall time for that hit's freeze, HITSTOP by
     tier (30-100 ms), fading out over it, by clamp(0.012 + frac x 0.25, 0.012, 0.07) m times the body's size,
     clamp(H / 1.5, 0.7, 1.6), and never more than 7 cm (game-feel §5 flag 12). It keeps its own clock, so a freeze that
     outlasts the hit's (a Mega starting on the hit's frame) can't keep it buzzing, and it stops at once on the first live
     frame, at the match's end and under the choose screen (both leave the freeze unspent). It shakes across the screen,
     starting toward the side the blow pushes: along the blow itself, the usual hit (your Pokemon's, on the foe ahead of the
     camera, or the foe's on yours) only moved the body toward or away from the lens, which doesn't read. Its first frame is
     the full push; at 60 fps it then alternates every frame. Never while hidden (Fly, Dig) or fainted.
     The log, not the sim's hurt flash, says a hit landed: a hit dealt before this side's own update in the sim frame (every
     after() timer, side 0's swings and dashes) has already lost a frame's dt from the flash's 0.12, so a flash threshold
     missed them below 50 fps, and a guest gets the flash rounded to hundredths. The flash stays only as a fallback, for a sim
     without the log (hitFoe sets 0.12; at most 0.05 s of dt, core.js's cap, can have gone since). */
  private hitShake(e: Ent, m: Mon, b: Battle, H: number, wall: number, across?: { x: number; z: number }) {
    const k = this.shake, cur = this.side.cur, L = b.jx as unknown as JuiceEvent[] | undefined;
    let hit: { frac: number; dx: number; dz: number; T0: number } | null = null;
    // a new battle (or the move preview's next loop): start reading at its newest record, never replay older ones
    if (b !== this.jxB) { this.jxB = b; this.jxN = 0; if (L) for (const r of L) this.jxN = Math.max(this.jxN, r.n); }
    if (L) {
      for (const r of L) {
        if (r.n <= this.jxN) continue;
        this.jxN = r.n;
        if (r.k === 'hit' && r.to === this.side.idx && !r.tick && !r.ko) hit = { frac: r.frac, dx: r.dx, dz: r.dy, T0: TIERS[clamp(r.tier | 0, 0, 4)].hitstop };
        // the same log's other beats on this body: a near miss flashes your Pokemon's rim (update(); game-feel 4.13), a charged
        // shot's release rocks it back on the recoil spring, by up to 0.12 rad at full charge (game-feel 4.12)
        else if (r.k === 'dodge' && r.side === this.side.idx && this.mine) this.nearT = 0.2;
        else if (r.k === 'fire' && r.side === this.side.idx && r.pow > 0) this.recoil.v -= 40 * Math.min(1, r.pow);
      }
    } else if (b.hitstop > 0 && e.flash > 0.065 && cur === this.hpCur && m.hp < this.hpWas - 1e-6) {
      hit = { frac: (this.hpWas - m.hp) / Math.max(1, m.maxHp), dx: e.kx, dz: e.ky, T0: Math.min(0.1, b.hitstop) };
    }
    this.hpWas = m.hp; this.hpCur = cur;
    if (hit && hit.T0 > 0 && !m.fainted && !(e.hidden > 0)) {
      let { dx, dz } = hit;
      const l = Math.hypot(dx, dz);
      if (l > 1e-3) { dx /= l; dz /= l; } else { dx = -Math.sin(this.yaw); dz = -Math.cos(this.yaw); }   // no direction: back from its facing
      if (across) { const s = Math.sign(dx * across.x + dz * across.z) || 1; dx = across.x * s; dz = across.z * s; }
      const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);   // world (sim x, y = world x, z) into the body's frame (root turned by yaw)
      k.dx = dx * c - dz * sn; k.dz = dx * sn + dz * c;
      k.amp = Math.min(0.07, clamp(0.012 + hit.frac * 0.25, 0.012, 0.07) * clamp(H / 1.5, 0.7, 1.6));
      k.T0 = hit.T0; k.age = 0; k.ph = 0;
    }
    if (k.amp > 0 && k.age < k.T0 && b.hitstop > 0 && !b.over && !b.choose && !m.fainted && !(e.hidden > 0)) {
      const v = k.amp * Math.cos(2 * Math.PI * k.ph) * (1 - k.age / k.T0);
      k.ox = k.dx * v; k.oz = k.dz * v; k.ph += wall * 32; k.age += wall;
    } else { k.amp = 0; k.ox = k.oz = 0; }
  }

  /* Mega Evolution. The sim switches m.sp at its white flash (battle.js megaFlash), so this runs on that very frame: the Mega
     model (spawned hidden at load, so nothing builds or compiles here) takes the base body's place - same pose, clip and
     position, they share this.root - and megaFx plays the beat (white-hot flash, pop, roar). */
  private prepMega(i: number, id: string): Promise<Model | null> {
    let p = this.megas.get(i);
    if (!p) {
      const kept = this.take(id);
      if (kept) { this.own(kept); this.megaDone.set(i, kept); p = Promise.resolve(kept); this.megas.set(i, p); return p; }
      p = spawnModel(id).then((m0) => {
        m0.root.userData.poolKey = id;
        const mm = this.own(m0); if (this.gone) return null;
        // measured and face-rigged now, at load: faceSetup poses the body back to idle, which on the swap frame would cut off
        // the special-attack flourish the Mega picks up from its base form
        mm.root.visible = false; measureSpecies(mm); faceSetup(mm);   // joins the scene graph at the swap (megaSwap)
        try { mm.root.userData.mouth = findMouth(mm.root); mm.root.userData.back = findBack(mm.root); } catch { /* guess */ }
        this.megaDone.set(i, mm); return mm;
      }, () => { this.megaDone.set(i, null); return null; });
      this.megas.set(i, p);
    }
    return p;
  }

  private megaSwap(m: Mon) {
    const i = this.cur, old = this.model!;
    if (!this.megaDone.has(i)) { void this.prepMega(i, m.sp.id); return; } // not built yet (or a late join): retry next frame
    const nm = this.megaDone.get(i);
    if (!nm) { this.speciesId = m.sp.id; return; } // no model for it: the base body stays
    const was = old.anim.current ? this.clipName(old.anim.current) : CLIP.idle, t = old.anim.current?.time ?? 0;
    this.root.add(nm.root);
    nm.root.visible = old.root.visible; nm.root.userData.fainted = false; setFade(nm.fx, 1);
    nm.body.position.copy(old.body.position); nm.body.rotation.copy(old.body.rotation); nm.body.scale.copy(old.body.scale);
    nm.anim.play(nm.anim.actions.has(was) ? was : CLIP.idle, 0);
    if (nm.anim.current) nm.anim.current.time = t;
    // mid special-attack (the Mega charge): the Mega's own clip picks up at its fire moment and plays out
    const sa = was === CLIP.spec ? nm.anim.actions.get(CLIP.spec) : undefined;
    if (sa && nm.anim.current === sa) { const d = sa.getClip().duration, f = fireAt(m.sp.id, CLIP.spec, d); sa.time = f; this.megaSpecT = Math.max(0, d - f - 0.05); }
    old.root.visible = false; old.anim.dispose(); old.root.removeFromParent();
    old.root.userData.spent = true;   // its clips are gone: never kept for the next fight (release)
    this.models.set(i, nm); this.model = nm; this.speciesId = m.sp.id; this.megaT = 1;
  }

  private megaFx(mod: Model, dt: number) {
    if (this.megaT <= 0) return;
    this.megaT = Math.max(0, this.megaT - dt);
    const k = this.megaT;
    mod.fx.flash.value = Math.max(mod.fx.flash.value, k * k);
    mod.body.scale.multiplyScalar(1 + 0.2 * k * k * k);
  }

  private clipName(a: AnimationAction) { return a.getClip().name.split('|').pop()!; }
  private clipTime(name: string) { const a = this.model?.anim.actions.get(name); return a && this.model?.anim.current === a ? a.time : 0; }
  private restart(name: string) {
    const A = this.model!.anim, a = A.actions.get(name);
    if (!a) return;
    a.setLoop(LoopOnce, 1); a.clampWhenFinished = true;
    if (A.current === a) { a.reset().play(); return; }
    A.play(name, 0.1); // short: the wind-up is often under 0.3 s and the blow must not land half-blended
  }

  private endGhost() {
    const g = this.ghost;
    if (!g) return;
    g.m.root.visible = false; g.m.fx.tintAmt.value = 0; g.m.body.scale.setScalar(1); g.m.body.position.y = 0;
    if (g.m !== this.model) g.m.root.removeFromParent();
    this.ghost = undefined;
  }

  private updateGhost(dt: number) {
    const g = this.ghost;
    if (!g) return;
    g.t += dt;
    const k = clamp(g.t / 0.28, 0, 1);
    g.m.fx.flash.value = 0; g.m.fx.tint.value.setRGB(1, 0.15, 0.1); g.m.fx.tintAmt.value = 2 * k;
    const s = 1 - ease.in(k);
    g.m.body.scale.setScalar(Math.max(0.01, s));
    g.m.body.position.y += dt * 1.5;
    g.m.anim.update(dt);
    if (k >= 1) this.endGhost();
  }

  /** Floor shadow size and where on screen hit numbers go. */
  get radius() { return this.model?.radius ?? 0.5; }
}

/** Once per body: the eyelid / jaw poses its face drives (EyeController.bind) and its head, for the HUD head-cam. */
function faceSetup(mod: Model) {
  mod.root.userData.face = true;
  try { mod.eyes.bind(mod.anim); } catch { /* atlas faces only */ }
  try { mod.root.userData.head = findHead(mod.root, mod.spin, mod.height); } catch { /* portrait.ts measures it when first shown */ }
}

function spring(s: { v: number; x: number }, target: number, k: number, d: number, dt: number) {
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (k * (target - s.x) - d * s.v) * h; s.x += s.v * h; }
}

/* When each attack clip's blow lands: the fastest stretch of the body's motion, and where it stops (speed falls under 40%
   of the peak), searched from 12% of the clip up to where the pose is furthest from its start (the strike can't land
   after the body is fully extended: Snorlax's slow special used to time its blow on the return to idle, at 86%).
   Bones Game Freak parks far off the body (hidden vines, ~300k units out) are left out: one twitch swamps the sum. */
function measureSpecies(mod: Model) {
  if (measures.has(mod.sp.id)) return;
  const A = mod.anim, root = mod.root, out: Measure = { impact: {}, dur: {} };
  let bones: Bone[] = [];
  root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh && !bones.length) bones = (o as SkinnedMesh).skeleton.bones; });
  const p = new Vector3();
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const rest = bones.map((b) => b.getWorldPosition(new Vector3()));
  const mid = new Vector3(...(['x', 'y', 'z'] as const).map((k) => rest.map((v) => v[k]).sort((a, b) => a - b)[rest.length >> 1] ?? 0));
  bones = bones.filter((_, i) => rest[i].distanceTo(mid) < 1.5 * mod.height);
  for (const name of [CLIP.phys, CLIP.spec, CLIP.roar]) {
    const action = A.actions.get(name);
    if (!action) continue;
    const clip = action.getClip(), N = 48;
    out.dur[name] = clip.duration;
    A.mixer.stopAllAction(); action.reset().play();
    const speed: number[] = [], disp: number[] = []; let prev: number[] = [], first: number[] = [];
    for (let s = 0; s <= N; s++) {
      action.time = (s / N) * clip.duration; A.mixer.update(0); root.updateMatrixWorld(true);
      const cur = bones.flatMap((b) => p.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).toArray());
      if (!s) first = cur;
      let sp = 0, d = 0;
      for (let i = 0; i < cur.length; i += 3) {
        if (prev.length) sp += Math.hypot(cur[i] - prev[i], cur[i + 1] - prev[i + 1], cur[i + 2] - prev[i + 2]);
        d += Math.hypot(cur[i] - first[i], cur[i + 1] - first[i + 1], cur[i + 2] - first[i + 2]);
      }
      prev = cur; speed.push(sp); disp.push(d);
    }
    let far = 0; for (let i = 1; i <= N; i++) if (disp[i] > disp[far]) far = i;
    let fast = -1;
    for (let i = Math.round(N * 0.12); i <= Math.max(Math.round(N * 0.3), Math.min(far, Math.round(N * 0.85))); i++) if (fast < 0 || speed[i] > speed[fast]) fast = i;
    let end = fast; while (end < fast + 8 && end < N && speed[end + 1] > speed[fast] * 0.4) end++;
    out.impact[name] = (end / N) * clip.duration;
  }
  A.stopAll();
  if (A.actions.has(CLIP.idle)) { const a = A.actions.get(CLIP.idle)!; a.setLoop(LoopRepeat, Infinity); }
  A.play(A.idleName ?? CLIP.idle); A.mixer.update(0);
  out.vis = measureVis(mod, inv);
  if (A.current) A.current.time = 0;
  A.mixer.update(0);
  measures.set(mod.sp.id, out);
  void Box3;
}

/* Where the body reaches through its idle (Vis): four poses across the clip, every shown mesh (a clip's hidden parts left out),
   a sampled vertex set (at most ~1500 a mesh, skinned and morphed as drawn). models.ts sizes a body by its first idle frame's box
   and stands it on its lowest point plus its hover, which nothing downstream knew: the nameplate, the KO and intro shots, the
   lock ring and the hit span all took a flier's feet for the floor (Zubat's whole body sits above its "centre"). */
function measureVis(mod: Model, inv: Matrix4): Vis {
  const root = mod.root, A = mod.anim, idle = A.current, v = new Vector3(), meshes: Mesh[] = [];
  const shown = (o: Object3D) => { for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
  root.traverse((o) => { if ((o as Mesh).isMesh && shown(o)) meshes.push(o as Mesh); });
  let lo = Infinity, hi = -Infinity, fwd = 0, back = 0, side = 0;
  const N = idle ? 4 : 1;
  for (let s = 0; s < N; s++) {
    if (idle) { idle.time = (s / N) * idle.getClip().duration; A.mixer.update(0); }
    root.updateMatrixWorld(true);
    for (const m of meshes) {
      const pos = m.geometry.getAttribute('position');
      if (!pos) continue;
      const step = Math.max(1, Math.ceil(pos.count / 1500));
      for (let i = 0; i < pos.count; i += step) {
        m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
        if (v.y < lo) lo = v.y; if (v.y > hi) hi = v.y;
        if (v.z > fwd) fwd = v.z; if (-v.z > back) back = -v.z; if (Math.abs(v.x) > side) side = Math.abs(v.x);
      }
    }
  }
  if (!(hi > lo)) return { lo: 0, hi: mod.height, fwd: mod.radius, back: mod.radius, side: mod.radius };
  return { lo, hi, fwd, back, side };
}
