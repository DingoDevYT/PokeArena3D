import { Group, Scene, Vector3 } from 'three/webgpu';
import type { Renderer, View } from '../engine/renderer';
import { Input, pollLook, rawSticks } from '../game/input';
import { PX, wx, wz } from '../game/coords';
import { buildArena, type ArenaView } from './arena';
import { TPSCamera } from './camera';
import { MonView } from './mon';
import { Vfx } from './vfx';
import { loadSpecies, spawnModel } from '../engine/models';
import roster from '../data/roster.json';

const touchOn = () => !!(window as unknown as { TOUCH?: { on: boolean } }).TOUCH?.on;

/* The 3D view of PokeArena's battle. The original game still runs everything else: its scenes call updateBattle and
   draw the HUD on the overlay canvas; this draws B underneath (src/r3d.ts wires the two together).
   load(cfg)  - arena (built once) + every model both teams can field, before the fight starts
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
  vfx?: Vfx;
  me = 0;
  ready = false;
  /** frames since the battle was last drawn: the battle is on screen only while a scene draws it */
  idle = 99;
  private arenaP?: Promise<ArenaView>;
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
    window.BODY3D = out;
  }

  async load(cfg: any, onProgress?: (f: number) => void) {
    Battle3D.bodies();
    const ids = [...new Set([...cfg.player.team, ...cfg.cpu.team].map((s: { species: string }) => toId(s.species)))];
    let done = 0;
    const tick = () => onProgress?.(++done / (ids.length + 1));
    this.arenaP ??= buildArena(this.scene, cfg.arena);
    await Promise.all([this.arenaP.then((a) => { this.arena = a; tick(); }), ...ids.map((id) => loadSpecies(id).catch(() => null).then(tick))]);
    this.vfx ??= new Vfx(this.scene, this.mons, this.view);
    // warm the shader pipelines for the arena, the effects and one body of every species now, behind the loading bar
    // (each copy's materials compile to the same pipelines), so attach() and the first frames have nothing left to build
    const fresh = ids.filter((id) => !this.warmed.has(id));
    if (fresh.length || !this.warmed.size) {
      const tmp = new Group(); this.scene.add(tmp);
      const models = await Promise.all(fresh.map((id) => spawnModel(id).catch(() => null)));
      models.forEach((m, i) => { if (m) { m.root.position.set(i * 3, 0, 0); tmp.add(m.root); } });
      try { await this.R.renderer.compileAsync(this.scene, this.camera.cam); } catch { /* compiles on first draw instead */ }
      // one real frame for what compileAsync can't see: shadow-depth and ink-outline variants, the post chain
      const cam = this.camera.cam, keep = cam.position.clone(), q = cam.quaternion.clone();
      cam.position.set(fresh.length * 1.5, 3, 12); cam.lookAt(fresh.length * 1.5, 1, 0); cam.updateMatrixWorld();
      this.view.render();
      cam.position.copy(keep); cam.quaternion.copy(q);
      tmp.removeFromParent();
      for (const m of models) m?.anim.dispose();
      for (const id of fresh) this.warmed.add(id);
    }
  }
  private warmed = new Set<string>();

  attach() {
    const b = B!, gen = ++this.gen;
    Battle3D.bodies();
    for (const m of this.mons) m.dispose();
    this.mons.length = 0;
    this.me = Math.max(0, meIdx());
    for (const s of b.sides) this.mons.push(new MonView(s, this.world));
    this.ready = false;
    Promise.all(this.mons.map((m) => m.preload())).then(async () => {
      if (gen !== this.gen) return;
      if (!this.arena) this.arena = await this.arenaP;
      for (const m of this.mons) m.update(0, b);
      this.camera.locked = false;
      this.camera.reset(this.mons[this.me], this.mons[1 - this.me]);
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
    if (!b || !this.ready || !this.arena) return; // still compiling / spawning: keep the last frame rather than stall on a half-built scene
    // hitstop freezes the fighters and effects with the sim (a held impact, not a hiccup); the camera keeps its shake
    const dt = dtIn > 0 && !(b.hitstop > 0) ? dtS : 0, me = this.mons[this.me];
    for (const m of this.mons) m.update(dt, b);
    this.arena.update(dt, b, this.camera.cam.position, me.root.position);
    this.vfx!.update(dt, b, this.camera.cam);
    // screen flash + impact frames (battle.js flash() / impact())
    const f = this.view.flash;
    f.amount.value = Math.max(0, Math.min(1, (b.flashT ?? 0) / 0.12));
    if (b.flashCol) f.color.value.set(b.flashCol);
    f.impact.value = b.impact ? (Math.floor(b.impact.t * 30) % 2 ? -1 : 1) : 0;
    this.view.render();
  }

  /** Screen point for a sim point (damage numbers, labels, the swap wheel). Points near a fighter ride at its head. */
  toScreen(x: number, y: number) {
    const b = B;
    let h = 1.2, gx = x, gy = y;
    if (b && this.ready) {
      for (const m of this.mons) {
        const e = m.side.ent, dy = e.y - y;
        if (Math.abs(e.x - x) < 70 && dy > -30 && dy < 190) { h = m.height * 0.9 + 0.25 + Math.max(0, dy - 20) / PX * 0.35; gx = e.x; gy = e.y; break; }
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
      const p = this.project(this.tmp.copy(foe.root.position).setY(foe.height * 0.55)), r = 26 + 10 * Math.sin(performance.now() / 160);
      c.save(); c.strokeStyle = '#ff5a4a'; c.lineWidth = 3; c.shadowColor = '#000'; c.shadowBlur = 4;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + performance.now() / 900; c.beginPath(); c.arc(p.x, p.y, r, a + 0.25, a + 1.3); c.stroke(); }
      c.restore();
    }
    // crosshair at screen centre (the camera aims through it), hidden while locked on
    if (!this.camera.locked && Input.pointerLocked || (!this.camera.locked && INPUT.usingPad)) {
      const x = VW / 2, y = VH / 2;
      c.save(); c.lineWidth = 2; c.strokeStyle = '#000a';
      const tick = (col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x - 11, y); c.lineTo(x - 4, y); c.moveTo(x + 4, y); c.lineTo(x + 11, y); c.moveTo(x, y - 11); c.lineTo(x, y - 4); c.moveTo(x, y + 4); c.lineTo(x, y + 11); c.stroke(); };
      tick('#000b', 4); tick('#fff', 2);
      c.fillStyle = '#fff'; c.fillRect(x - 1, y - 1, 2, 2);
      c.restore();
    } else if (!this.camera.locked && !touchOn()) {
      const t = 'CLICK TO AIM';
      text(t, VW / 2, VH / 2 + 40, 16, '#fff', 'center', '#000');
    }
  }
}
