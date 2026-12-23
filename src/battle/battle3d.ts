import { Group, Scene, Vector3, type Mesh, type Object3D } from 'three/webgpu';
import type { Renderer, View } from '../engine/renderer';
import { Input, pollLook, rawSticks } from '../game/input';
import { PX, sx, sy, wx, wz } from '../game/coords';
import { buildArena, type ArenaView } from './arena';
import { TPSCamera } from './camera';
import { MonView } from './mon';
import { TrainerModel, TrainerView, loadTrainer, trainerFor } from './trainer';
import { Portrait } from './portrait';
import { Vfx } from './vfx';
import { groundY } from './terrain';
import { loadSpecies, spawnModel } from '../engine/models';
import { prepFade, setFade } from '../engine/toon';
import roster from '../data/roster.json';
import hurt from '../data/hurt.json';

const touchOn = () => !!(window as unknown as { TOUCH?: { on: boolean } }).TOUCH?.on;

/* The 3D view of PokeArena's battle. The original game still runs everything else: its scenes call updateBattle and
   draw the HUD on the overlay canvas; this draws B underneath (src/r3d.ts wires the two together).
   load(cfg)  - the arena cfg.arena names (rebuilt when it changes) + every model both teams can field, before the fight starts
   attach()   - after startBattle: one view per side
   preUpdate  - before the sim reads INPUT: camera, and the player's input made camera-relative
   draw       - views follow B, then render */
export class Battle3D {
  readonly scene = new Scene();
  readonly camera: TPSCamera;
  readonly world = new Group();
  view!: View;
  arena?: ArenaView;
  readonly mons: MonView[] = [];
  /** each side's trainer at the arena edge (trainer.ts) */
  readonly trainers: TrainerView[] = [];
  /** the HUD head-cam (portrait.ts), drawn after the main view */
  readonly portrait = new Portrait();
  vfx?: Vfx;
  me = 0;
  ready = false;
  /** frames since the battle was last drawn: the battle is on screen only while a scene draws it */
  idle = 99;
  private arenaP?: Promise<ArenaView>;
  private arenaId = '';
  private gen = 0;
  private camRight = new Vector3();
  private tmp = new Vector3();

  constructor(private R: Renderer) {
    this.camera = new TPSCamera(innerWidth / innerHeight);
    this.scene.add(this.world);
    this.view = R.view(this.scene, this.camera.cam);
    // sounds pan toward where their source is on screen
    AUDIO.panFor = (x?: number) => {
      if (x === undefined || !this.ready) return 0;
      const c = this.camera.cam.position, r = this.camRight;
      return Math.max(-0.7, Math.min(0.7, ((wx(x) - c.x) * r.x) / 9));
    };
  }

  /** BODY3D: hitbox radius (px) per sprite key, sized to each 3D body's trunk (the sim used the PMD sheets). */
  static bodies() {
    const out: Record<string, number> = {};
    for (const r of roster as { id: string; radius?: number }[]) { const sp = DEX.species[r.id]; if (sp && r.radius) out[sp.sprite] = r.radius; }
    // measured from each real 3D model (tools: lab hurtbox pass): the radius round the body's root that holds 70% of the
    // posed mesh. The roster's guesses were 2.6x too wide on Lucario and 1/3 of Gyarados' coil.
    for (const [id, r] of Object.entries(hurt as Record<string, number>)) { const sp = DEX.species[id]; if (sp) out[sp.sprite] = r; }
    // a Mega has no sprite sheet of its own in the table: it keeps its base form's trunk
    for (const [id, sp] of Object.entries(DEX.species) as [string, { sprite: string; baseSpecies?: string }][]) { const b = /mega|primal/.test(id) && sp.baseSpecies && DEX.species[toId(sp.baseSpecies)]; if (b && !out[sp.sprite] && out[b.sprite]) out[sp.sprite] = out[b.sprite]; }
    window.BODY3D = out;
  }

  async load(cfg: any, onProgress?: (f: number) => void) {
    Battle3D.bodies();
    const ids = [...new Set([...cfg.player.team, ...cfg.cpu.team].map((s: { species: string }) => toId(s.species)))];
    // a held Mega Stone (or Rayquaza's Dragon Ascent): its Mega model loads and warms with the rest, so the evolution swap has no hitch
    for (const t of [...cfg.player.team, ...cfg.cpu.team] as { species: string; item?: string; moves?: string[] }[]) {
      const base = DEX.species[toId(t.species)], ms = DEX.items[toId(t.item ?? '')]?.megaStone;
      for (const id of (base?.megas ?? []) as string[]) if (window.MEGA_MODELS?.has(id) && (ms === id || (DEX.species[id].requiredMove && (t.moves ?? []).map(toId).includes(toId(DEX.species[id].requiredMove))))) ids.push(id);
    }
    // the two trainers (the same pick attach() makes from the sides)
    const tp = trainerFor({ ...cfg.player }), tids = [tp, trainerFor({ ...cfg.cpu }, tp)];
    let done = 0;
    // files fill the bar to 75%, the shader warm-up below the rest (it sat at 100% for seconds while that ran)
    const tick = () => onProgress?.((++done / (ids.length + tids.length + 1)) * 0.75);
    // a different arena replaces the old scenery once the new one is built (the title demo keeps drawing meanwhile)
    const arenaId = cfg.arena?.id ?? 'grove', arenaChanged = arenaId !== this.arenaId;
    if (arenaChanged) {
      const old = this.arenaP; this.arenaId = arenaId;
      this.arenaP = buildArena(this.scene, cfg.arena);
      void Promise.all([old, this.arenaP]).then(([o, n]) => { if (o && o !== n) o.dispose(); }, () => {});
    }
    const mine = this.arenaP!;
    await Promise.all([mine.then((a) => { if (mine === this.arenaP) this.arena = a; tick(); }), ...ids.map((id) => loadSpecies(id).catch(() => null).then(tick)), ...tids.map((id) => loadTrainer(id).catch(() => null).then(tick))]);
    this.vfx ??= new Vfx(this.scene, this.mons, this.view);
    // warm the shader pipelines for the arena, the effects and one body of every species now, behind the loading bar
    // (each copy's materials compile to the same pipelines), so attach() and the first frames have nothing left to build
    const fresh = ids.filter((id) => !this.warmed.has(id)), freshT = [...new Set(tids)].filter((id) => !this.warmed.has('trainer:' + id));
    if (fresh.length || freshT.length || !this.warmed.size || arenaChanged) {
      const tmp = new Group(); this.scene.add(tmp);
      const models = await Promise.all(fresh.map((id) => spawnModel(id).catch(() => null)));
      models.forEach((m, i) => { if (m) { m.root.position.set(i * 3, 0, 0); tmp.add(m.root); } });
      const tms = await Promise.all(freshT.map((id) => TrainerModel.spawn(id).catch(() => null)));
      tms.forEach((m, i) => { if (m) { m.root.position.set(-2 - i * 1.5, 0, 0); tmp.add(m.root); } });
      try { await this.R.renderer.compileAsync(this.scene, this.camera.cam); } catch { /* compiles on first draw instead */ }
      // real frames for what compileAsync can't see: shadow-depth and ink-outline variants, the post chain. One at the
      // bodies, then the arena all round from its centre (scenery behind the first view compiled on the countdown: a
      // 3 s freeze on a new arena); a yield between shots lets the loading bar move
      const cam = this.camera.cam, keep = cam.position.clone(), q = cam.quaternion.clone();
      const shots: number[][] = [[fresh.length * 1.5, 3, 12, fresh.length * 1.5, 1, 0]];
      if (arenaChanged || !this.warmed.size) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; shots.push([0, 4, 0, Math.sin(a) * 10, 1.5, Math.cos(a) * 10]); }
      for (const [i, s] of shots.entries()) {
        cam.position.set(s[0], s[1], s[2]); cam.lookAt(s[3], s[4], s[5]); cam.updateMatrixWorld();
        this.frame(); this.view.render();
        await this.gpuIdle();
        onProgress?.(0.75 + 0.25 * (i + 1) / shots.length);
      }
      cam.position.copy(keep); cam.quaternion.copy(q);
      tmp.removeFromParent();
      // the warm-up copies stay allocated (one per species per session): their render objects keep the compiled pipelines
      // in three's cache for every later copy, where disposing them would release the pipelines and compile them again
      for (const m of models) m?.anim.dispose();
      for (const id of fresh) this.warmed.add(id);
      for (const id of freshT) this.warmed.add('trainer:' + id);
    }
    onProgress?.(1);
  }
  private warmed = new Set<string>();

  /* The GPU process compiles the pipelines a draw asks for in order, behind the page; the next call that has to wait on it
     (any of them, mid-countdown) froze the page until the whole backlog was through: 3-6 s on a fresh load. Awaiting the
     queue lets that drain while the loading screen still animates. */
  /* The post chain's passes draw the scene once per node frame (three advances it per display frame): a second render in
     the same frame reused the first pass's picture, so the faded warm-up never drew the blended twins (40 shader builds
     at the countdown). Each warm-up render starts a frame of its own. */
  private frame() { (this.R.renderer as unknown as { _nodes?: { nodeFrame?: { update(): void } } })._nodes?.nodeFrame?.update(); }

  private gpuIdle() {
    const d = (this.R.renderer.backend as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device;
    return d ? Promise.race([d.queue.onSubmittedWorkDone(), new Promise((r) => setTimeout(r, 10000))]) : Promise.resolve();
  }

  /* This battle's own copies of the bodies carry their own uniforms, so each builds its node shaders on first draw
     (~45 per body, ~100 ms a frame at the countdown), and the swap-in blink builds the faded twins. Draw them all once,
     solid and faded, while the loading screen still covers the canvas. */
  private warmBodies() {
    const bodies = this.mons.flatMap((m) => m.bodies()), seen = bodies.map((m) => m.root.visible);
    const people = this.trainers.flatMap((t) => (t.model ? [t.model.root] : []));
    for (const r of people) r.visible = true;
    for (const m of bodies) { m.root.visible = true; prepFade(m.fx); }
    // the cameras aren't on their battle poses yet: drawn unculled, so no part of a body is skipped (main view, shadow map)
    // and with the parts their clips show and hide (Blastoise's cannons, attack-only meshes) shown too
    const culled: Object3D[] = [], hidden: Object3D[] = [];
    for (const m of bodies) m.root.traverse((o) => {
      if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
      if ((o as Mesh).isMesh && !o.visible) { o.visible = true; hidden.push(o); }
    });
    for (const r of people) r.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    // the HUD head-cam draws each body again into its own multisampled tile: its first frame of a body stalled up to 2 s
    const cams = () => { for (const m of bodies) this.portrait.still(this.R, m, { x: 0, y: 0, w: 64, h: 64 }, 'Normal', 0, 0); };
    try {
      this.frame(); this.view.render(); cams();
      for (const m of bodies) setFade(m.fx, 0.5);
      this.frame(); this.view.render(); cams();
    } catch { /* they compile on first draw instead */ }
    bodies.forEach((m, i) => { setFade(m.fx, 1); m.root.visible = seen[i]; });
    for (const r of people) r.visible = false; // shown from their first update, in place
    for (const o of culled) o.frustumCulled = true;
    for (const o of hidden) o.visible = false;
  }

  attach() {
    const b = B!, gen = ++this.gen;
    Battle3D.bodies();
    for (const m of this.mons) m.dispose();
    this.mons.length = 0;
    for (const t of this.trainers) t.dispose();
    this.trainers.length = 0;
    this.me = Math.max(0, meIdx());
    for (const s of b.sides) this.mons.push(new MonView(s, this.world));
    // the same picks load() made from the battle's cfg: the player's side first, its pick kept off the other side
    const order = [...b.sides].sort((p, q) => Number(p.cpu || p.remote) - Number(q.cpu || q.remote)), picks = new Map<Side, string>();
    for (const s of order) picks.set(s, trainerFor({ ...s, trainerSprite: (s as Side & { trainerSprite?: string }).trainerSprite }, [...picks.values()][0]));
    for (const s of b.sides) this.trainers.push(new TrainerView(s, this.world, picks.get(s)!));
    this.ready = false;
    Promise.all([...this.mons.map((m) => m.preload()), ...this.trainers.map((t) => t.load().catch(() => null))]).then(async () => {
      if (gen !== this.gen) return;
      if (!this.arena) this.arena = await this.arenaP;
      for (const m of this.mons) m.update(0, b);
      this.camera.locked = false;
      this.camera.reset(this.mons[this.me], this.mons[1 - this.me]);
      this.warmBodies();
      await this.gpuIdle();
      if (gen !== this.gen) return;
      this.ready = true; // shaders were warmed by load()
    });
  }

  /** The human player's side, or null (CPU vs CPU, the title demo). */
  private human(b: Battle) {
    const s = b.sides[this.me];
    // online, B.me is this screen's side (a guest's own side is flagged remote, as it is on the host)
    return !b.demo && s && (b.me !== undefined || (!s.cpu && !s.remote)) ? s : null;
  }

  preUpdate(dt: number) {
    const b = B, onScreen = ++this.idle <= 2;
    pollLook();
    if (!b || !this.ready || !onScreen) { Input.wantPointerLock = false; Input.releaseLock(); return; }
    const human = this.human(b), live = !!human && !b.paused && !b.over && !b.choose;
    // capture the cursor for mouse-look only while you are actually fighting; menus over the fight free it
    if (live && !Input.wantPointerLock && (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive) Input.requestLock();
    Input.wantPointerLock = live;
    if (!live) Input.releaseLock();
    else if (Input.takeLostLock()) { INPUT.cur.START = true; INPUT.prev.START = false; } // Esc freed the cursor: pause like Esc does
    const me = this.mons[this.me], foe = this.mons[1 - this.me];
    if (b.demo) this.camera.orbit(dt, me, foe);
    else {
      if (human && Input.lock) this.camera.toggleLock();
      // touch (ui/touch.js): no aim input, so the camera stays locked on the foe and moves aim at it (the sim faces it too)
      if (human && touchOn()) this.camera.locked = true;
      this.camera.update(dt, me, foe, b, this.arena!.half, Input.pointerLocked || INPUT.usingPad);
      // free aim pitches lasers with the crosshair (battle.js laserPitch); locked on / touch / CPU aim at the foe's body
      if (human) {
        const free = live && !touchOn() && this.camera.hasAimPoint, P = this.camera.aimPoint, he = human.ent as { aimPitch?: number; aimT?: { x: number; y: number; h: number } };
        he.aimPitch = live && !touchOn() ? this.camera.aimPitch : undefined;
        // the crosshair's 3D point for the sim (sim-aim.mjs): lasers, beams and shots go straight through it
        he.aimT = free ? { x: sx(P.x), y: sy(P.z), h: P.y * PX } : undefined;
      }
    }
    this.camRight.set(-Math.cos(this.camera.yaw), 0, Math.sin(this.camera.yaw));
    if (live) this.feedInput();
  }

  private feedInput() {
    // movement is camera-relative; the aim is the crosshair's point on the floor
    const mv = this.camera.moveVec(INPUT.mx, INPUT.my);
    const raw = { x: INPUT.mx, y: INPUT.my };
    INPUT.mx = mv.x; INPUT.my = mv.y;
    INPUT.mouseAim = true;
    INPUT.aimActive = true; INPUT.ax = this.camera.aimDir.x; INPUT.ay = this.camera.aimDir.y;
    const a = this.camera.simAim(); AIM_WORLD = { x: a.x, y: a.y };
    // pad swap wheel: the sim reads the sticks in screen space while RB is held
    if (INPUT.usingPad && INPUT.held('RB')) {
      const s = rawSticks();
      INPUT.mx = raw.x; INPUT.my = raw.y;
      INPUT.aimActive = Math.hypot(s.rx, s.ry) > 0.35;
      if (INPUT.aimActive) { const l = Math.hypot(s.rx, s.ry); INPUT.ax = s.rx / l; INPUT.ay = s.ry / l; }
    }
  }

  /** drawBattle(dt): dt is 0 while paused. */
  draw(dtIn: number) {
    this.idle = 0;
    this.R.autoScale();
    const b = B;
    if (!b || !this.ready || !this.arena) { (window as { ZA_PORTRAIT_LIVE?: boolean }).ZA_PORTRAIT_LIVE = false; return; } // still compiling / spawning: keep the last frame rather than stall on a half-built scene
    // hitstop freezes the fighters and effects with the sim (a held impact, not a hiccup); the camera keeps its shake
    const dt = dtIn > 0 && !(b.hitstop > 0) ? dtS : 0, me = this.mons[this.me];
    // a Mega Evolution freezes the fight too, but its Pokemon and the show (fx/mega.ts) run in real time
    const mg = b.mega as { side: { idx: number } } | null, real = dtIn > 0 ? dtS : 0;
    for (const m of this.mons) m.update(mg && m.side.idx === mg.side.idx ? real : dt, b);
    this.arena.update(dt, b, this.camera.cam.position, me.root.position);
    for (const t of this.trainers) { const mv = this.mons[t.side.idx]; t.update(dt, b, this.arena.half, mv.root.position); }
    // its camera shot (last frame's: the effects below face the camera they are drawn for) and the arena dim
    const mc = this.vfx!.mega;
    this.camera.cine(mc.w, mc.camPos, mc.camLook);
    this.view.dim.value = mc.dim;
    this.vfx!.update(mg ? real : dt, b, this.camera.cam);
    // screen flash + impact frames (battle.js flash() / impact())
    const f = this.view.flash;
    f.amount.value = Math.max(0, Math.min(1, (b.flashT ?? 0) / 0.12));
    if (b.flashCol) f.color.value.set(b.flashCol);
    f.impact.value = b.impact ? (Math.floor(b.impact.t * 30) % 2 ? -1 : 1) : 0;
    this.view.render();
    this.portrait.draw(this.R, me, b, dt);
  }

  /** Screen point for a sim point (damage numbers, labels, the swap wheel). Points near a fighter ride at its head. */
  toScreen(x: number, y: number) {
    const b = B;
    let h = 1.2 + groundY(wx(x), wz(y)), gx = x, gy = y; // terrain arenas: over the ground there
    if (b && this.ready) {
      for (const m of this.mons) {
        const e = m.side.ent, dy = e.y - y;
        if (Math.abs(e.x - x) < 70 && dy > -30 && dy < 190) { h = m.root.position.y + m.height * 0.9 + 0.25 + Math.max(0, dy - 20) / PX * 0.35; gx = e.x; gy = e.y; break; }
      }
    }
    return this.project(this.tmp.set(wx(gx), h, wz(gy)));
  }

  project(p: Vector3) {
    const d = p.distanceTo(this.camera.cam.position);
    const v = p.clone().project(this.camera.cam);
    if (v.z > 1) return { x: -999, y: -999, k: 1 };
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, k: 6 / Math.max(1, d) };
  }

  /** Crosshair, lock-on ring and the swap wheel, on the overlay canvas. */
  overlay() {
    const b = B;
    if (!b || !this.ready || b.demo) return;
    const human = this.human(b);
    if (human?.wheel) drawWheel3D(human);
    if (!human || b.over || b.choose || b.paused) return;
    const foe = this.mons[1 - this.me], c = ctx;
    if (this.camera.locked && foe.model) {
      const p = this.project(this.tmp.copy(foe.root.position).setY(foe.root.position.y + foe.height * 0.55)), r = 26 + 10 * Math.sin(performance.now() / 160);
      // Z-A style lock-on: a ring on the target, and a red chevron target bar with an eye at the top of the screen
      c.save(); c.translate(p.x, p.y); c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 4; c.lineWidth = 3.5; c.strokeStyle = '#ff4f78';
      c.beginPath(); c.arc(0, 0, r * 1.1, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = '#ff4f78'; c.beginPath(); c.moveTo(-7, -r * 1.1 - 16); c.lineTo(7, -r * 1.1 - 16); c.lineTo(0, -r * 1.1 - 6); c.closePath(); c.fill();
      c.restore();
      const bw = Math.min(VW * 0.34, 440), bh = 28, bx = VW / 2 - bw / 2, by = 16;
      c.save(); c.beginPath(); c.roundRect(bx, by, bw, bh, 10); c.fillStyle = '#e8456b'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke(); c.clip();
      const sh = (performance.now() / 60) % 22; c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3;
      for (let i = 0; i < 7; i++) for (const sd of [-1, 1]) { const x = VW / 2 + sd * (46 + i * 22 + sh * 0.5); c.beginPath(); c.moveTo(x - sd * 6, by + 5); c.lineTo(x + sd * 4, by + bh / 2); c.lineTo(x - sd * 6, by + bh - 5); c.stroke(); }
      c.restore();
      c.save(); c.translate(VW / 2, by + bh / 2); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, 15, 8, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e8456b'; c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.fill(); c.restore();
    }
    // crosshair at screen centre (the camera aims through it), hidden while locked on
    if (!this.camera.locked && Input.pointerLocked || (!this.camera.locked && INPUT.usingPad)) {
      const x = VW / 2, y = VH / 2;
      // thin ring in four arcs, a gap at each axis, and a dot
      c.save(); c.translate(x, y);
      const ring = (col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.arc(0, 0, 13, a - 0.5, a + 0.5); c.stroke(); } };
      ring('rgba(4,8,22,0.7)', 4); ring('#fff', 1.8);
      c.fillStyle = '#35e6d6'; c.beginPath(); c.arc(0, 0, 2.2, 0, Math.PI * 2); c.fill();
      c.restore();
    } else if (!this.camera.locked && !touchOn()) {
      const t = 'CLICK TO AIM';
      c.save(); c.beginPath(); c.roundRect(VW / 2 - 82, VH / 2 + 28, 164, 24, 12); c.fillStyle = 'rgba(6,32,80,0.75)'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#7ff6ff'; c.stroke(); c.restore();
      text(t, VW / 2, VH / 2 + 41, 14, '#fff', 'center', null);
    }
  }
}
