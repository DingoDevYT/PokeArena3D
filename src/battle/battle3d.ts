import { Color, ColorManagement, Group, NoToneMapping, Scene, Vector3, type Mesh, type MeshStandardMaterial, type NodeMaterial, type Object3D } from 'three/webgpu';
import { vec3, vec4 } from 'three/tsl';
import { warmPipelines, type Renderer, type View } from '../engine/renderer';
import { Input, opts, pollLook, rawSticks } from '../game/input';
import { PX, setArenaOrigin, sx, sy, wx, wz } from '../game/coords';
import { buildArena, buildFallbackArena, type ArenaView } from './arena';
import { TPSCamera } from './camera';
import { MonView, drainPool, type BodyPool } from './mon';
import { TrainerView, drainTrainers, preloadTrainer, spawnTrainer, trainerFor, type TrainerBody, type TrainerPool } from './trainer';
import { Portrait } from './portrait';
import { Vfx, lightCount, moveColor } from './vfx';
import { Juice, flashMode } from './juice';
import { Director } from './director';
import { BALL_SFX, INTRO_ADD, IntroCine, sendOuts, type CineCtx } from './fx/intro';
import { KoCine } from './fx/ko';
import { quadMaterial } from './fx/quads';
import { groundY } from './terrain';
import { loadSpecies, spawnModel, type Model } from '../engine/models';
import { withTimeout } from '../engine/timeout';
import { prepFade, setFade } from '../engine/toon';
import { PERF, perf, perfSwitch, type PerfSwitch } from '../engine/perf';
import { LENS } from '../world/lens';
import roster from '../data/roster.json';
import hurt from '../data/hurt.json';

const touchOn = () => !!(window as unknown as { TOUCH?: { on: boolean } }).TOUCH?.on;

/** Does the segment a -> b cross the box (slabs)? */
function segBox(a: Vector3, b: Vector3, X: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) {
  const T = SLAB; T[0] = 0; T[1] = 1;
  return slab(a.x, b.x, X.x0, X.x1, T) && slab(a.y, b.y, X.y0, X.y1, T) && slab(a.z, b.z, X.z0, X.z1, T);
}
const SLAB = [0, 1];
/** one axis of segBox: narrows the segment's [t0, t1] inside the slab lo..hi; false once nothing is left */
function slab(p: number, q: number, lo: number, hi: number, T: number[]) {
  const d = q - p;
  if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
  let u = (lo - p) / d, v = (hi - p) / d;
  if (u > v) { const w = u; u = v; v = w; }
  T[0] = Math.max(T[0], u); T[1] = Math.min(T[1], v);
  return T[0] <= T[1];
}

/** after the next display frame (or 50 ms: a hidden page draws none), so a loading screen gets a frame between warm-up steps */
const nextFrame = () => new Promise<void>((r) => { const t = setTimeout(r, 50); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); }); });
/** the load's warm-up work per frame (ms): its shader builds run in slices this long, the loading screen drawing between */
const WARM_MS = 30;
/** the camera pose for a warm-up copy's shot (position, look-at point): drawAll draws it unculled, so any will do */
const BODY_SHOT = [0, 3, 12, 0, 1, 0];
/** a thing a render draws (what a warm-up shows and hides) */
const drawable = (o: Object3D) => !!((o as Mesh).isMesh || (o as Object3D & { isPoints?: boolean }).isPoints || (o as Object3D & { isLine?: boolean }).isLine || (o as Object3D & { isSprite?: boolean }).isSprite);

/** One arena build in the registry: its sim arena id, the build (never rejects: a failure resolves to the fallback floor) */
type ArenaSlot = { id: string; p: Promise<ArenaView>; failed: boolean };

/* The 3D view of PokeArena's battle. The original game still runs everything else: its scenes call updateBattle and
   draw the HUD on the overlay canvas; this draws B underneath (src/r3d.ts wires the two together).
   load(cfg)  - builds the arena cfg.arena names (detached, kept by id) + every model both teams can field, before the fight starts
   attach()   - after startBattle: shows the battle's own arena (B.arena), one view per side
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
  /** hit feel: reads the sim's juice log, keeps trauma, kicks, the FOV punch, hit markers, damage arcs (juice.ts) */
  readonly juice = new Juice();
  /** the big moments (G2): the Director owns the camera while a cinematic has it; the intro (a fresh fight's fly-over and
   *  Poke Ball throws) and the final KO with the outro feed it their shots */
  readonly dir = new Director();
  readonly introCine = new IntroCine();
  readonly koCine = new KoCine();
  /** for P.P3's intro overlay (PLAN contract R3D.battle.intro): its phase, seconds in and length while it runs, else null */
  get intro() { const s = this.introCine.state; return s === 'run' || s === 'armed' ? this.introCine.info : null; }
  /** load() ran for a fight since the last attach(): the next attach() is a fight from the loading screen (the intro's) */
  private fresh = false;
  /** this battle's intro added its 1.2 s to the countdown */
  private introAdded = false;
  /** first cries (game-feel F9): a fresh fight's send-out cries, fired under the loading screen, wait for the intro's reveals */
  private cries = { on: false, q: [] as unknown[][] };
  private cx?: CineCtx;
  vfx?: Vfx;
  me = 0;
  ready = false;
  /** frames since the battle was last drawn: the battle is on screen only while a scene draws it */
  idle = 99;
  /** the screen flash / impact frame drawn last (0..1; R3D.flashK) */
  private flashK = 0;
  /** For za-theme's HUD seats (PLAN 3D-5 item 4, premium E2; R3D.hudSeat / R3D.flashK): the strength of the navy corner seats
   *  this arena wants (0.34 unless it is pale or dark), and how much a flash or impact frame has the screen now (the seats rise
   *  with it). Both read their defaults (undefined, 0) while no fight is drawn. */
  get hudSeat() { return this.idle <= 2 ? this.arena?.hudSeat : undefined; }
  get flash01() { return this.idle <= 2 && this.ready ? this.flashK : 0; }
  /* The arena registry (bug-audit B02). Arenas build detached, so the next bout's can build while this one is fought (the title
     demo loads the next pair during the current one): load() builds, attach() shows the arena its battle is fought in. It holds
     the arena on screen, the one shown before it (A -> B -> A shows A at once), the one an attach() is waiting on and the last
     two load() asked for; the rest are disposed. */
  private slots: ArenaSlot[] = [];
  private wants: ArenaSlot[] = [];
  private shownSlot?: ArenaSlot;
  private prevSlot?: ArenaSlot;
  private attaching?: ArenaSlot;
  /** arenas drawn from all round once (their shadow, outline and post variants compiled) */
  private shot = new WeakSet<ArenaView>();
  /** each load() takes a number: a newer load makes it stale, and after every await a stale one stops (bug-audit B03) */
  private loadGen = 0;
  private gen = 0;
  private camRight = new Vector3();
  private tmp = new Vector3();

  constructor(private R: Renderer) {
    this.camera = new TPSCamera(innerWidth / innerHeight);
    this.scene.add(this.world);
    this.view = R.view(this.scene, this.camera.cam);
    this.juice.colorOf = moveColor;
    addEventListener('resize', () => { this.holdDirty = true; });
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

  /** prefetch (R3D.prefetch, Battle Setup's chosen arena): the same work ahead of FIGHT!, which is a newer load (this one goes
   *  stale and what it finished stays warm); it arms no intro and holds no cries, and clears the canvas after each warm-up
   *  draw (the menu draws its head-cams and team shots over a canvas it doesn't clear) */
  async load(cfg: any, onProgress?: (f: number) => void, prefetch = false) {
    const my = ++this.loadGen, stale = () => my !== this.loadGen;
    this.quiet = prefetch;
    // a fight (not the title's CPU pair): its attach() opens on the intro, and its send-out cries wait for it
    if (!prefetch && !(cfg?.player?.cpu && cfg?.cpu?.cpu)) { this.fresh = true; this.holdCries(true); try { AUDIO?.preload?.(BALL_SFX); } catch { /* no audio */ } }
    try {
      Battle3D.bodies();
      const ids = [...new Set([...cfg.player.team, ...cfg.cpu.team].map((s: { species: string }) => toId(s.species)))];
      // a held Mega Stone (or Rayquaza's Dragon Ascent): its Mega model loads and warms with the rest, so the evolution swap has no hitch
      for (const t of [...cfg.player.team, ...cfg.cpu.team] as { species: string; item?: string; moves?: string[] }[]) {
        const base = DEX.species[toId(t.species)], ms = DEX.items[toId(t.item ?? '')]?.megaStone;
        for (const id of (base?.megas ?? []) as string[]) if (window.MEGA_MODELS?.has(id) && (ms === id || (DEX.species[id].requiredMove && (t.moves ?? []).map(toId).includes(toId(DEX.species[id].requiredMove))))) ids.push(id);
      }
      // the two trainers (the same pick attach() makes from the sides)
      const tp = trainerFor({ ...cfg.player }), tids = [tp, trainerFor({ ...cfg.cpu }, tp)];
      // The bar (PF5): the files fill it to 50%, the warm-ups to 95% and their pipelines the rest, each step as it ends (the
      // shader warm-up ran with it parked at 75%)
      const nFiles = ids.length + tids.length + 1;
      let nf = 0, nc = 0, compiles = 1;
      const bar = (f: number) => { if (!stale()) onProgress?.(f); };
      const show = () => bar((nf / nFiles) * 0.5 + (nc / compiles) * 0.45);
      const tick = () => { nf++; show(); }, compiled = () => { nc++; show(); };
      // this battle's arena builds detached: whatever is on screen keeps drawing its own (the title demo, mid-bout)
      const slot = this.arenaFor(cfg.arena, true);
      this.wants = [...this.wants.filter((s) => s !== slot), slot].slice(-2);
      this.prune([this.shownSlot, this.attaching, ...this.wants]);
      const arenaP = slot.p.catch((e) => { console.error('[3D] arena', e); return null; });
      this.vfx ??= new Vfx(this.scene, this.mons, this.view);
      // G3's effect lights: OPTS.lights, read here, never mid-fight. A new count changes every lit shader, so all is warmed afresh
      // (before the first compile below)
      if (!this.onScreen() && this.vfx.setLights(lightCount())) { this.warmed.clear(); this.shot = new WeakSet(); this.fxWarm = false; }
      // warm the shader pipelines for the arena, the effects and one body of every species now, behind the loading bar
      // (each copy's materials compile to the same pipelines), so attach() and the first frames have nothing left to build.
      // What an older load was warming is warmed again here: this load made it stale, so it stops before its next one (a
      // body it already drew draws again from the cache)
      const fresh = ids.filter((id) => !this.warmed.has(id));
      const freshT = [...new Set(tids)].filter((id) => !this.warmed.has('trainer:' + id));
      compiles = 1 + fresh.length + freshT.length;
      const files = Promise.all([
        arenaP.then(tick),
        ...ids.map((id) => loadSpecies(id).catch(() => null).then(tick)),
        ...tids.map((id) => withTimeout(preloadTrainer(id), 30000, `trainer ${id}`).catch(() => null).then(tick)),
      ]);
      // Each warm-up starts as soon as what it needs is in (PF5): the arena's while the bodies still download, each warm-up
      // copy's as soon as it and the arena are (a copy warms under the arena rig's lights). They used to wait for every file.
      // Each draws its part everywhere a fight will (warmArena, warmBody), a frame's budget at a time; the pipelines that asks
      // for compile side by side in the GPU process meanwhile (warmPipelines), into `pending`
      const pending: Promise<void>[] = [];
      let arenaDone = false;
      const arenaC = arenaP.then((a) => (a && !this.shot.has(a) ? this.warmArena(a, stale, pending).then((ok) => { arenaDone = ok; }) : undefined)).finally(compiled);
      const models: (Model | null)[] = fresh.map(() => null), tms: (TrainerBody | null)[] = freshT.map(() => null);
      const bodyC = (make: () => Promise<Model | TrainerBody>, keep: (m: Model | TrainerBody) => void, folk: boolean) => make().then((m) => {
        keep(m);
        return arenaP.then((a) => (a && !stale() ? this.warmBody(a, m, folk, stale, pending) : undefined));
      }).catch(() => null).finally(compiled);
      await Promise.all([
        files, arenaC,
        // the effect rigs and a Poke Ball, once a session (attach's warmBodies drew them on the first fight's critical path)
        arenaP.then((a) => (a && !this.fxWarm ? this.warmFx(a, stale, pending) : undefined)),
        ...fresh.map((id, i) => bodyC(() => spawnModel(id), (m) => { models[i] = m as Model; }, false)),
        ...freshT.map((id, i) => bodyC(() => withTimeout(preloadTrainer(id), 30000, `trainer ${id}`).then(() => spawnTrainer(id)), (m) => { tms[i] = m as TrainerBody; }, true)),
      ]);
      const arena = await arenaP;
      if (stale() || !arena) return;
      await this.settle(pending);
      await this.gpuIdle();
      if (arenaDone && !stale()) this.shot.add(arena);
      // the warm-up copies stay allocated (one per species per session): their render objects keep the compiled pipelines
      // in three's cache for every later copy, where disposing them would release the pipelines and compile them again
      for (const m of models) m?.anim.dispose();
      for (const id of fresh) this.warmed.add(id);
      for (const id of freshT) this.warmed.add('trainer:' + id);
    } finally {
      onProgress?.(1);
    }
  }
  private warmed = new Set<string>();
  /** the newest load is a prefetch: its warm-up draws are cleared off the canvas (blank) */
  private quiet = false;

  /** a battle is on screen: one was drawn within the last two frames (and while attach() readies one, it is about to be) */
  private onScreen() { return (this.ready && this.idle <= 2) || !!this.attaching; }

  /** The registry's build of sim arena `ar`: the newest one of its id, or a new one. A build that fails falls back to the plain
   *  floor (bug-audit B06), so a slot never rejects; `retry` (a load) builds a failed arena afresh, so a failure doesn't stick. */
  private arenaFor(ar: any, retry: boolean): ArenaSlot {
    const id = ar?.id ?? 'grove';
    for (let i = this.slots.length - 1; i >= 0; i--) { const s = this.slots[i]; if (s.id === id && !(retry && s.failed)) return s; }
    const slot: ArenaSlot = { id, failed: false, p: Promise.resolve(null as unknown as ArenaView) };
    slot.p = buildArena(ar).catch((e) => {
      console.error(`[3D] arena ${id} failed to build: the fight goes on the plain floor`, e);
      slot.failed = true;
      return buildFallbackArena(ar);
    });
    this.slots.push(slot);
    return slot;
  }

  /** Dispose every arena but `keep`'s (once built; one still building goes when it lands). */
  private prune(keep: (ArenaSlot | undefined)[]) {
    this.slots = this.slots.filter((s) => {
      if (keep.includes(s)) return true;
      void s.p.then((a) => { if (a !== this.arena) a.dispose(); }, () => {});
      return false;
    });
  }

  private queue: Promise<unknown> = Promise.resolve();
  /** runs `job` after every job queued before it has settled */
  private serial(job: () => Promise<void>) {
    const p = this.queue.then(job);
    this.queue = p.catch(() => {});
    return p;
  }

  /* The load's warm-ups (PF5). Everything is shaded against the battle scene's lights and fog: every arena lights with the same
     rig and fogs with the same Fog (arenas/kit.ts rig()), which is what three keys a shader by, not their values. With no
     battle on screen the arena borrows the battle's scene and its parts are drawn there, everywhere a fight draws them (the
     shadow map, the ink pass, the post chain: compileAsync sees only the first), a frame's budget of shader builds at a time,
     their pipelines compiling side by side in the GPU process (warmPipelines). That replaced a compileAsync of the scene (it
     waits a frame after every shader, 0.6-2.4 s an arena) and then five whole frames (hundreds of builds in one, and the GPU
     process compiling their pipelines one by one for up to 9 s). With a battle on screen (the title's bout while the next
     pair loads) both compile detached instead, beside its scene (the rig stays with the arena on screen, so the fight draws
     on undisturbed), a body never standing in the battle's scene for it (bug-audit B03); attach() draws what that left.
     One job at a time (serial): three's compileAsync keeps its state on the renderer, and the borrowed scene is one. */
  private frameAt = 0;
  /** after the next frame once this one's warm-up work has passed WARM_MS (the loading screen keeps moving) */
  private async budget() {
    if (this.quiet) this.blank();
    if (performance.now() - this.frameAt < WARM_MS) return;
    await nextFrame();
    this.frameAt = performance.now();
  }

  /** a prefetch's warm-up draw off the canvas again: cleared to transparent, as a menu frame starts (a plain clear, no output
   *  pass: nothing to compile) */
  private clearC = new Color();
  private blank() {
    const R = this.R.renderer;
    if (R.getRenderTarget()) return;
    const tm = R.toneMapping, cs = R.outputColorSpace, a = R.getClearAlpha();
    R.getClearColor(this.clearC);
    try { R.toneMapping = NoToneMapping; R.outputColorSpace = ColorManagement.workingColorSpace; R.setClearColor(this.clearC, 0); R.clear(); }
    catch { /* nothing to clear */ }
    finally { R.setClearColor(this.clearC, a); R.toneMapping = tm; R.outputColorSpace = cs; }
  }

  /** Warms `arena`: true once every part has been drawn (false: a battle came on screen first, or a newer load) */
  private async warmArena(arena: ArenaView, stale: () => boolean, out: Promise<void>[]) {
    const cam = this.camera.cam, R = this.R.renderer;
    let done = false;
    await this.serial(async () => {
      if (stale()) return;
      if (this.onScreen()) {
        if (arena.root.parent === this.scene) return;
        const ws = new Group(); ws.add(arena.root);
        try { await R.compileAsync(ws, cam, this.scene); } catch { /* compiles on first draw instead */ } finally { if (arena.root.parent === ws) ws.remove(arena.root); }
        return;
      }
      // its parts: each drawable thing with whatever hangs under it, found below the plain groups (the rig's lights stay lit),
      // drawn a few at a time with the rest hidden and culling off (the camera's pose doesn't matter)
      const parts: Object3D[] = [];
      const walk = (o: Object3D) => { for (const c of o.children) { if ((c as Object3D & { isLight?: boolean }).isLight) continue; if (drawable(c) || !c.children.length) parts.push(c); else walk(c); } };
      walk(arena.root);
      const shown = parts.map((p) => p.visible), live = parts.filter((p, i) => shown[i] && p.children.length + Number(drawable(p)) > 0);
      this.borrow(arena);
      for (const p of parts) p.visible = false;
      try {
        let i = 0;
        while (i < live.length) {
          if (stale() || this.onScreen()) return;
          out.push(warmPipelines(R, () => {
            do {
              const few = live.slice(i, i + 4), culled: Object3D[] = [];
              i += few.length;
              for (const p of few) { p.visible = true; p.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } }); }
              try { this.frame(); this.view.render(); } catch { /* it compiles on first draw instead */ }
              finally { for (const p of few) p.visible = false; for (const o of culled) o.frustumCulled = true; }
            } while (i < live.length && performance.now() - this.frameAt < WARM_MS);
          }));
          await this.budget();
        }
        done = true;
      } finally {
        parts.forEach((p, k) => { p.visible = shown[k]; });
        this.giveBack(arena);
      }
    });
    return done;
  }

  /** Warms one warm-up copy (a Pokemon, or with folk a trainer) under `arena`'s rig: drawn everywhere a fight draws it (drawAll) */
  private warmBody(arena: ArenaView, m: Model | TrainerBody, folk: boolean, stale: () => boolean, out: Promise<void>[]) {
    const cam = this.camera.cam, R = this.R.renderer;
    return this.serial(async () => {
      if (stale()) return;
      if (this.onScreen()) {
        const culled: Object3D[] = [];
        m.root.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
        try { await R.compileAsync(m.root, cam, this.scene); } catch { /* compiles on first draw instead */ } finally { for (const o of culled) o.frustumCulled = true; }
        return;
      }
      const g = new Group(); g.add(m.root);
      out.push(warmPipelines(R, () => this.shoot(arena, BODY_SHOT, g, () => (folk ? this.drawAll([], [m as TrainerBody]) : this.drawAll([m as Model], [])))));
      g.remove(m.root);
      await this.budget();
    });
  }

  /** the effects' rigs and overlays and a Poke Ball (Vfx.warmShow, as warmBodies shows them), drawn once a session under the rig */
  private fxWarm = false;
  private warmFx(arena: ArenaView, stale: () => boolean, out: Promise<void>[]) {
    const R = this.R.renderer;
    return this.serial(async () => {
      if (stale() || this.onScreen() || this.fxWarm || !this.vfx) return;
      const V = this.vfx;
      this.fxWarm = true;
      out.push(warmPipelines(R, () => this.shoot(arena, BODY_SHOT, undefined, () => this.drawAll([], [], (on) => {
        V.warmShow(on);
        if (on) V.balls.warm(true, this.tmp.set(0, 1, 0)); else V.balls.warm(false);
      }))));
      await this.budget();
    });
  }

  /** what warmPipelines started, compiled (at most 10 s: a lost device never answers) */
  private settle(p: Promise<unknown> | Promise<unknown>[]) {
    return Promise.race([Array.isArray(p) ? Promise.all(p) : p, new Promise((r) => setTimeout(r, 10000))]);
  }

  /** an arena load() has put on the battle's scene for its compile, while no battle is on screen */
  private borrowed?: ArenaView;
  private borrow(a: ArenaView) {
    if (this.borrowed && this.borrowed !== a) this.borrowed.hide();
    this.arena?.hide(); a.show(this.scene); this.borrowed = a;
  }
  /** ... and back: the arena on screen is there again (unless attach() has shown this one meanwhile) */
  private giveBack(a: ArenaView) {
    if (this.borrowed !== a) return;
    this.borrowed = undefined;
    if (this.arena !== a) { a.hide(); this.arena?.show(this.scene); }
  }

  /** Put `a` (slot's build) on the battle's scene in place of the arena there; the registry keeps it, the one it replaces and
   *  the newest load's. */
  private showArena(slot: ArenaSlot, a: ArenaView) {
    if (this.borrowed && this.borrowed !== a) this.borrowed.hide();
    this.borrowed = undefined;
    if (this.arena && this.arena !== a) this.arena.hide();
    a.show(this.scene);
    if (this.shownSlot !== slot) this.prevSlot = this.shownSlot;
    this.arena = a; this.shownSlot = slot;
    if (!this.slots.includes(slot)) this.slots.push(slot);
    this.prune([slot, this.prevSlot, this.attaching, this.wants[this.wants.length - 1]]);
  }

  /** One warm-up frame of `arena` (put on the scene for this one render when another is shown) with `tmp`'s bodies in it, from
   *  camera pose s (position, look-at point). Synchronous: the scene and the camera are as they were before any frame can draw. */
  private shoot(arena: ArenaView, s: number[], tmp?: Group, draw?: () => void) {
    const cam = this.camera.cam, keep = cam.position.clone(), q = cam.quaternion.clone(), swap = arena.root.parent !== this.scene;
    const cur = [this.arena, this.borrowed].find((x) => x && x !== arena && x.root.parent === this.scene);
    try {
      if (swap) { cur?.hide(); arena.show(this.scene); }
      if (tmp) this.scene.add(tmp);
      cam.position.set(s[0], s[1], s[2]); cam.lookAt(s[3], s[4], s[5]); cam.updateMatrixWorld();
      if (draw) draw(); else { this.frame(); this.view.render(); }
    } catch { /* it compiles on first draw instead */ }
    finally {
      tmp?.removeFromParent();
      if (swap) { arena.hide(); cur?.show(this.scene); }
      cam.position.copy(keep); cam.quaternion.copy(q); cam.updateMatrixWorld();
    }
  }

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

  /* First cries (game-feel F9, PLAN C13: this is the only queue). The sim cries on every send-out, and a fresh fight's first
     ones fire at startBattle, under the loading screen. While held, AUDIO.cry calls wait here; the intro plays each side's at
     its reveal (playCry), and whatever is left plays at GO (release(true)), or is dropped (a title bout, release(false)). */
  private holdCries(on: boolean) {
    const A = (globalThis as unknown as { AUDIO?: { cry?: ((...a: unknown[]) => unknown) & { g2?: boolean } } }).AUDIO;
    if (on && A?.cry && !A.cry.g2) {
      const c0 = A.cry, hold = this.cries;
      const w = function (this: unknown, ...a: unknown[]) { if (hold.on) { hold.q.push(a); return; } return c0.apply(this, a); };
      (w as typeof w & { g2?: boolean }).g2 = true;
      A.cry = w;
    }
    this.cries.on = on;
  }
  private releaseCries(play: boolean) {
    const q = this.cries.q.splice(0);
    this.cries.on = false;
    if (play) for (const a of q) try { (AUDIO as { cry(...a: unknown[]): void }).cry(...a); } catch { /* no audio */ }
  }
  /** a side's Pokemon came out of its ball: its cry (the one the sim queued, else a fresh one) */
  private playCry(side: number) {
    const b = B, s = b?.sides[side], m = s && activeMon(s);
    if (!m) return;
    const id = m.sp.isMega ? toId(m.sp.baseSpecies) : m.sp.id, q = this.cries.q, i = q.findIndex((a) => a[0] === id);
    const args = i >= 0 ? q.splice(i, 1)[0] : [id, 0.55, s.ent.x];
    const on = this.cries.on; this.cries.on = false;
    try { (AUDIO as { cry(...a: unknown[]): void }).cry(...args); } catch { /* no audio */ }
    this.cries.on = on;
  }

  /* Bodies and trainers drawn everywhere a fight draws them, solid and faded: the main view (unculled, so the shadow map and
     the ink pass see every part too, with the parts their clips show and hide - Blastoise's cannons, attack-only meshes -
     shown), and the HUD head-cam's tile (its first frame of a body stalled up to 2 s). Every body shares its species' shaders
     (toon.ts, charfx.ts), and three keeps a built shader while something still draws with it: the warm-up copies load()
     keeps (one per species, drawn here once) hold them, so a fight's own bodies build nothing (perf-audit P3). `extra`
     runs between the two renders' setup and teardown (warmBodies' Poke Ball and effect rigs). */
  private drawAll(bodies: Model[], folk: TrainerBody[], extra?: (on: boolean) => void) {
    const seen = bodies.map((m) => m.root.visible), people = folk.map((t) => t.root), shown = people.map((r) => r.visible);
    for (const r of people) r.visible = true;
    for (const m of bodies) { m.root.visible = true; prepFade(m.fx); }
    for (const t of folk) prepFade(t.fx);   // the camera-near fade (trainer.ts) draws them blended
    const culled: Object3D[] = [], hidden: Object3D[] = [];
    for (const m of bodies) m.root.traverse((o) => {
      if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
      if ((o as Mesh).isMesh && !o.visible) { o.visible = true; hidden.push(o); }
    });
    for (const r of people) r.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    const cams = () => { for (const m of bodies) this.portrait.still(this.R, m, { x: 0, y: 0, w: 64, h: 64 }, 'Normal', 0, 0); };
    extra?.(true);
    try {
      this.frame(); this.view.render(); cams();
      for (const m of bodies) setFade(m.fx, 0.5);
      for (const t of folk) setFade(t.fx, 0.5);
      this.frame(); this.view.render(); cams();
    } catch { /* they compile on first draw instead */ }
    extra?.(false);
    bodies.forEach((m, i) => { setFade(m.fx, 1); m.root.visible = seen[i]; });
    for (const t of folk) setFade(t.fx, 1);
    people.forEach((r, i) => { r.visible = shown[i]; });
    for (const o of culled) o.frustumCulled = true;
    for (const o of hidden) o.visible = false;
  }

  /* This battle's own copies of the bodies, drawn once everywhere (drawAll) while the loading screen still covers the canvas:
     their shaders are the warm-up copies' (nothing to build), but each copy's first draw still sets up its own bindings,
     and the effect rigs and a Poke Ball warm here under this fight's arena and lights. */
  private warmBodies() {
    for (const m of this.mons) m.warm(true);   // benched bodies stay out of the scene graph, but for these frames (mon.ts)
    const bodies = this.mons.flatMap((m) => m.bodies());
    const folk = this.trainers.flatMap((t) => (t.model ? [t.model] : []));
    // a Poke Ball (pokeball.ts) in the shot too, its lid open: the first throw compiles nothing; and every effect rig and
    // overlay (the weather field, the beams...) under this fight's arena and lights (G3: the first rain on a new arena built
    // its shaders mid-fight)
    const me = this.mons[this.me];
    this.drawAll(bodies, folk, (on) => {
      this.vfx?.warmShow(on);
      if (on) this.vfx?.balls.warm(true, me ? this.tmp.copy(me.root.position).setY(me.root.position.y + 1) : undefined);
      else this.vfx?.balls.warm(false);
    });
    for (const t of folk) t.root.visible = false; // shown from their first update, in place
    for (const m of this.mons) m.warm(false);
  }

  attach() {
    const b = B!, gen = ++this.gen;
    // the sim's 3D hit tests read each side's body here: none left over from the last fight or the team builder's preview
    // until this fight's bodies write theirs (bug-audit B07)
    (window as unknown as { BODYV3D?: object[] }).BODYV3D = [];
    // the world origin is this battle's arena's, never a build's (bug-audit B20)
    setArenaOrigin(b.arena);
    this.faulted.clear();
    Battle3D.bodies();
    // the last fight's bodies and trainers wait in pools: this fight's sides take the ones they field (a Rematch, the same
    // teams again: nothing spawned, measured or set up anew, perf-audit P10); the rest are freed once all have loaded
    const pool: BodyPool = new Map(), folk: TrainerPool = new Map();
    for (const m of this.mons) m.release(pool);
    this.mons.length = 0;
    for (const t of this.trainers) t.release(folk);
    this.trainers.length = 0;
    this.me = Math.max(0, meIdx());
    for (const s of b.sides) this.mons.push(new MonView(s, this.world, pool));
    // the same picks load() made from the battle's cfg: the player's side first, its pick kept off the other side
    const order = [...b.sides].sort((p, q) => Number(p.cpu || p.remote) - Number(q.cpu || q.remote)), picks = new Map<Side, string>();
    for (const s of order) picks.set(s, trainerFor({ ...s, trainerSprite: (s as Side & { trainerSprite?: string }).trainerSprite }, [...picks.values()][0]));
    for (const s of b.sides) this.trainers.push(new TrainerView(s, this.world, picks.get(s)!, folk));
    // G2: a fight from the loading screen opens on the intro (OPTS.intro, default Full); a Rematch or a Restart doesn't. Its first
    // cries wait for the reveals; anything else lets them go (a title bout's are dropped)
    const fresh = this.fresh && !b.demo && !b.sides.some((s) => s.script);
    this.fresh = false; this.introAdded = false;
    this.dir.stop(); this.vfx?.resetBalls();
    if (fresh && opts().intro !== 'off') this.introCine.arm(this.mons, this.trainers);
    else { this.introCine.off(this.mons, this.trainers); if (!fresh) this.releaseCries(!b.demo); }   // a fresh fight's wait for GO
    this.ready = false;
    // the arena this battle is fought in (B.arena): its build from load(), or one now (a fight that skipped load)
    const slot = this.attaching = this.arenaFor(b.arena, false);
    const loaded = Promise.all([...this.mons.map((m) => m.preload()), ...this.trainers.map((t) => t.load().catch(() => null))]);
    void loaded.catch(() => null).then(() => { drainPool(pool); drainTrainers(folk); });
    loaded.then(() => slot.p).then(async (a) => {
      if (gen !== this.gen) return;
      this.showArena(slot, a);
      for (const m of this.mons) m.update(0, b);
      this.camera.locked = false;
      this.camera.reset(this.mons[this.me], this.mons[1 - this.me]);
      // an arena load() couldn't draw all round (a fight was on screen then) is drawn now, behind the loading screen or the
      // title's white flash, then this fight's bodies; what they ask for compiles side by side in the GPU process (PF5)
      const round = !this.shot.has(a);
      const warm = warmPipelines(this.R.renderer, () => {
        if (round) for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2; this.shoot(a, [0, 4, 0, Math.sin(t) * 10, 1.5, Math.cos(t) * 10]); }
        this.warmBodies();
      });
      this.shot.add(a);
      await this.settle(warm);
      if (gen !== this.gen) return;
      // with no loading screen over it (a Rematch, a Restart) the last warm-up frame stays on the canvas until the fight draws: one
      // clean frame from the battle camera last, all of it compiled now, so no half-faded bodies or head-cam tiles show meanwhile
      try { this.frame(); this.view.render(); } catch { /* the fight draws over it */ }
      await this.gpuIdle();
      if (gen !== this.gen) return;
      this.ready = true; // shaders were warmed by load()
    }).catch((e) => {
      // whatever failed, the fight goes on: ready always lands, and draw() skips what it can't draw (bug-audit B07)
      console.error('[3D] attach', e);
      if (gen === this.gen) this.ready = true;
    }).finally(() => { if (gen === this.gen && this.attaching === slot) this.attaching = undefined; });
  }

  /** The human player's side, or null (CPU vs CPU, the title demo). */
  private human(b: Battle) {
    const s = b.sides[this.me];
    // online, B.me is this screen's side (a guest's own side is flagged remote, as it is on the host)
    return !b.demo && s && (b.me !== undefined || (!s.cpu && !s.remote)) ? s : null;
  }

  /* A fault in the 3D side stays there (bug-audit B01, the 3D half): it is logged once and that 3D frame is skipped, so the
     game loop, the 2D menus and the HUD carry on (one throw used to end the requestAnimationFrame chain for good). */
  private faulted = new Set<string>();
  private fault(where: string, e: unknown) {
    if (this.faulted.has(where)) return;
    this.faulted.add(where);
    console.error(`[3D] ${where} threw: skipping the 3D frame (logged once a battle)`, e);
  }

  preUpdate(dt: number) {
    try { this.preUpdate3D(dt); } catch (e) { this.fault('preUpdate', e); }
  }

  private preUpdate3D(dt: number) {
    perf.frameStart();
    const b = B, onScreen = ++this.idle <= 2;
    pollLook();
    // a cursor lost while no fight is live (Alt+Tab pauses first, then the browser drops the lock) is dropped with it:
    // left set, the first live frame after Resume read it as Esc and paused again (bug-audit B05)
    if (!b || !this.ready || !onScreen || !this.arena) { Input.wantPointerLock = false; Input.releaseLock(); Input.takeLostLock(); if (!onScreen) LENS.on.value = 0; return; }
    const human = this.human(b), live = !!human && !b.paused && !b.over && !b.choose;
    // capture the cursor for mouse-look only while you are actually fighting; menus over the fight free it
    if (live && !Input.wantPointerLock && (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive) Input.requestLock();
    Input.wantPointerLock = live;
    if (!live) { Input.releaseLock(); Input.takeLostLock(); }
    else if (Input.takeLostLock()) { INPUT.cur.START = true; INPUT.prev.START = false; } // Esc freed the cursor: pause like Esc does
    const me = this.mons[this.me], foe = this.mons[1 - this.me];
    // the title: its slow orbit, or the high aerial while its matchup splash has the screen (B.demoAerial, visual-front §3d.4)
    if (b.demo) { if (b.demoAerial) this.camera.aerial(dt, me, foe); else this.camera.orbit(dt, me, foe); }
    else {
      // lock-on: Tab / middle mouse / R3 switch it, or with OPTS.lockMode 'hold' it lasts while one is held
      if (human) {
        if (opts().lockMode === 'hold') { if (Input.lockHeld !== this.camera.locked) this.camera.toggleLock(); }
        else if (Input.lock) this.camera.toggleLock();
      }
      // the pad's D-pad and the mouse wheel zoom while you fight (the D-pad is unused in a fight; menus over it keep both)
      this.camera.zoomHeld = live ? Input.padZoom : 0;
      this.camera.zoomWheel = live ? Input.wheel : 0;
      // touch (ui/touch.js): no aim input, so the camera stays locked on the foe and moves aim at it (the sim faces it too)
      if (human && touchOn()) this.camera.locked = true;
      this.camera.update(dt, me, foe, b, this.arena!.half, Input.pointerLocked || INPUT.usingPad, this.arena!.lensPad, this.arena!.lensPadIn);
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
    perf.preEnd();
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

  /** frames the paused fight has been held for (draw); a window resize sets holdDirty, since it clears the canvas */
  private held = 0;
  private holdDirty = true;

  /** drawBattle(dt): dt is 0 while paused. */
  draw(dtIn: number) {
    try { this.draw3D(dtIn); } catch (e) { this.fault('draw', e); }
  }

  private draw3D(dtIn: number) {
    const resumed = this.idle > 1;   // another scene drew in between (pause -> Controls -> back): render afresh before holding
    this.idle = 0;
    const b = B, hudK = window.ZA_HUDK;
    // Paused, with the HUD and its head-cam faded out (za-theme publishes ZA_HUDK; until it does, paused is enough): keep the
    // frame already on the canvas instead of re-rendering a frozen fight every refresh (visual-endcaps §3d.3). Two fresh
    // frames first; any resize renders again (renderer.ts resets the canvas size on every resize event, which blanks it).
    // The hold returns before autoScale, so held frames never count toward the render scale (whose change would clear the
    // canvas too).
    if (b && this.ready && b.paused && !b.demo && !resumed && !this.holdDirty && (hudK === undefined || hudK <= 0.001)) { if (++this.held > 2) return; }
    else { this.held = 0; this.holdDirty = false; }
    this.R.autoScale();
    if (!b || !this.ready || !this.arena) { LENS.on.value = 0; (window as { ZA_PORTRAIT_LIVE?: boolean }).ZA_PORTRAIT_LIVE = false; return; } // still compiling / spawning: keep the last frame rather than stall on a half-built scene
    perf.drawStart(this.R);
    if (PERF && this.arena !== this.perfArena) this.perfSwitches();
    // Two clocks (local hitstop, game-feel 4.1). Wall time runs the world: the arena (rain, grass, water), the trainers, the
    // effects (they slow themselves to 0.25x through a hitstop, so an impact blooms in slow motion) and the head-cam. The
    // fight clock runs the two fighters and stops for hitstop: only the bodies hold the blow (the victim vibrating on top,
    // mon.ts), so the freeze reads as weight, not as a stalled renderer. A Mega Evolving body keeps wall time for its show.
    const wall = dtIn > 0 ? dtS : 0, J = this.juice, me = this.mons[this.me], mine = this.human(b) ? this.me : -1;
    // G2's big moments first: they ask the Director for this frame's shot and set the KO's cinema clock (fx/intro.ts, fx/ko.ts)
    perf.begin('juice');
    this.cinematics(b, wall);
    perf.end('juice');
    const fight = b.ko || b.hitstop > 0 ? wall * (J.cinema = this.koCine.scale(b)) : wall;
    const mg = b.mega as { side: { idx: number } } | null;
    perf.begin('mons');
    for (const m of this.mons) { m.mine = m.side.idx === mine; m.update(mg && m.side.idx === mg.side.idx ? wall : fight, b, wall, this.camRight); }
    perf.end('mons'); perf.begin('arena');
    this.arena.update(wall, b, this.camera.cam.position, me.root.position);
    // G3: cover the sim broke this frame breaks up on screen (stone, oil drums, gravestones)
    if (this.arena.events.length) for (const e of this.arena.events.splice(0)) this.vfx!.shatter(e);
    perf.end('arena'); perf.begin('trainers');
    for (const t of this.trainers) { const mv = this.mons[t.side.idx]; t.update(wall, b, this.arena, mv.root.position, this.camera.cam, b.demo ? undefined : me, t.side.idx === this.me); }
    // the send-outs the trainers just saw: a quick ball (and a swap's recall tether); the intro throws a fresh fight's first
    if (this.cx && !b.demo) sendOuts(this.cx, this.introCine.state !== 'off');
    else for (const t of this.trainers) t.sent = 0;
    perf.end('trainers');
    // the camera: the Mega's shot (last frame's: the effects below face the camera they are drawn for) over the Director's over
    // gameplay; the arena dim, the letterbox, the HUD-hide weight for za-theme.js
    const mc = this.vfx!.mega, D = this.dir;
    mc.trainer = mg ? this.trainers[mg.side.idx]?.model ?? null : null;   // the Key Stone beat films the Mega Evolving side's trainer
    if (mc.w > 0.001) {
      // the Pokemon's orbit (not the Key Stone beat on the trainer, who stands past the court) keeps out of the cover's rocks, the
      // terrain and the court's edge as the Director's shots do, pulled in by 30% at most: a shore boulder filled Primal Kyogre's reveal
      if (mc.fov === undefined) this.dir.clear(mc.camLook, mc.camPos, true, 0.7 * Math.hypot(mc.camPos.x - mc.camLook.x, mc.camPos.z - mc.camLook.z));
      this.camera.cine(mc.w, mc.camPos, mc.camLook, mc.fov);
    }
    else if (D.busy) this.camera.cine(D.w, D.pose.pos, D.pose.look, D.pose.fov, D.pose.roll);
    this.view.dim.value = Math.max(mc.dim, this.koCine.dim);
    this.view.bars.value = D.barsK;
    window.ZA_CINE = b.demo ? 0 : D.hideK;
    perf.begin('vfx');
    this.vfx!.me = mine;
    this.vfx!.update(wall, b, this.camera.cam);
    // G3: the arena answers big hits (leaves, dust, snow, sparks, a wisp); the world's slams, landings and breaks shake the view
    const V = this.vfx!;
    for (const h of V.bigHits) V.trauma += this.arena.react(V.K, h.x, h.z, h.s);
    if (!b.demo && V.trauma > 0) J.trauma = Math.min(1, J.trauma + V.trauma);
    V.trauma = 0;
    perf.end('vfx'); perf.begin('juice');
    // the director reads this frame's juice events against the view they are drawn from; then the hit feel goes on the camera
    // (its rotational shake and kicks, the FOV punch), after cine()'s lookAt and before the render. The aim was taken in
    // preUpdate from the pose without it
    J.update(wall, b, mine, this.camera.cam, this.mons);
    this.camera.shake(J);
    perf.end('juice');
    // the post chain (renderer.ts view()): the screen flash, the edge vignette, impact frames and the speed lines, which burst
    // from the hit's point on screen (straight up from below it when it is behind the lens)
    const P = J.post, f = this.view.flash;
    f.amount.value = P.flash; f.color.value.copy(P.flashCol);
    f.impact.value = P.impact; f.lite.value = P.lite; f.lines.value = P.lines;
    if (P.lines > 0) { const s = this.project(P.at, this.scr), behind = s.x < -900; f.impUV.value.set(behind ? 0.5 : s.x / innerWidth, behind ? 1.25 : s.y / innerHeight); f.impSeed.value = P.seed; }
    this.view.vig.amount.value = P.vig; this.view.vig.color.value.copy(P.vigCol);
    // G3's weather: a rain's lightning flashes the screen blue-white (OPTS.flash turns it down or off), the sun lowers the bloom
    const WX = this.arena.weather, fm = flashMode(), lk = WX.flash * (fm === 'full' ? 0.32 : fm === 'reduced' ? 0.14 : 0);
    if (lk > f.amount.value) { f.amount.value = lk; f.color.value.setRGB(0.82, 0.88, 1); }
    // for the HUD's readability seats (R3D.flashK, premium E2): how much of the screen a flash or an impact frame has now
    this.flashK = Math.min(1, Math.max(f.amount.value, Math.abs(P.impact), P.lite));
    if (this.view.bloom) this.view.bloom.threshold.value = 0.82 - 0.1 * WX.sun;
    // the near-lens dissolve (world/lens.ts): props at the lens or on its line to your Pokemon's body go see-through; tall
    // grass on the ground round the lens, to 0.6 m short of your Pokemon's centre (at least 3.5 m), too, but not at its feet
    const cp = this.camera.cam.position;
    LENS.on.value = b.demo ? 0 : 1;
    LENS.cam.value.copy(cp);
    // (a cinematic's subject while it has the screen: props between the lens and it go see-through instead)
    // (a shot that names a subject past its look point, the foe's trainer behind their Pokemon in the intro, keeps the line to it
    // clear instead: the tall grass round the foe's spawn hid the throw on four arenas. The grass disc still ends at the look)
    const cine = D.w > 0.5 && mc.w <= 0.001, fl = cine ? D.pose.look : me.centre, fc = cine && D.seeOn ? D.see : fl;
    LENS.focus.value.copy(fc);
    // (a named subject's tube is wide enough at its end that its whole core reaches the ground under a trainer's chest: at 1.1 m
    // the blades round their legs sat in the stippled rim)
    LENS.rFocus.value = cine ? (D.seeOn ? 1.45 : 0.8) : me.height * 0.5;
    // (that line reaches the subject itself, with a thin rim: the tube's usual 15% of cover at its end and its 0.6 m of dither
    // stippled the trainer's legs and the gap's edge)
    LENS.tail.value = cine && D.seeOn ? 0.97 : 0.85; LENS.core.value = cine && D.seeOn ? 0.8 : 0.45;
    LENS.grass.value = Math.max(3.5, Math.hypot(fl.x - cp.x, fl.z - cp.z) - 0.6);
    LENS.foot.value = Math.max(0.6, me.radius);
    const sh = this.arena.lensShell;   // past a wall line (the Power Plant's end walls): the wall at the lens opens
    LENS.shell.value = sh && (Math.abs(cp.x) > sh.x || Math.abs(cp.z) > sh.z) ? 1 : 0;
    this.seeFoe(me, this.mons[1 - this.me], mine >= 0 && !b.over && !b.choose && D.w < 0.3 && mc.w < 0.3, wall);
    perf.begin('render');
    this.view.render();
    perf.end('render'); perf.begin('portrait');
    this.portrait.draw(this.R, me, b, wall);
    perf.end('portrait');
    perf.drawEnd(this.R, b);
  }

  /* Your Pokemon goes see-through (0.35) while its body stands between the lens and the foe: from behind a long or big body
     (Wailord, Kyogre, Snorlax up close) the chase camera saw only its back, never the foe or the moves. The test: does the lens's
     line to the foe's middle and to its top pass through your body's idle box (MonView.vis, in its own frame, trimmed 15%: the
     box is generous at fins and tails)? Both blocked fades it in 0.1 s; clear, it comes back. Its blended twins are compiled
     with the warm-up (drawAll draws every body faded), so it builds nothing. */
  private seeA = new Vector3();
  private seeB = new Vector3();
  private seeBox = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 };
  private seeFoe(me: MonView, foe: MonView, live: boolean, dt: number) {
    for (const m of this.mons) if (m !== me) m.seeK = 1;
    let want = 1;
    if (live && me.model && foe?.model && !activeMon(foe.side).fainted && foe.model.root.visible) {
      const V = me.vis, k = 0.85, lo = me.bot, hi = lo + (me.top - lo) * k, X = this.seeBox;
      X.x0 = -V.side * k; X.x1 = V.side * k; X.y0 = lo; X.y1 = hi; X.z0 = -V.back * k; X.z1 = V.fwd * k;
      const a = this.toBody(me, this.camera.cam.position, this.seeA);
      if (segBox(a, this.toBody(me, foe.centre, this.seeB), X) && segBox(a, this.toBody(me, this.seeB.copy(foe.root.position).setY(foe.top), this.seeB), X)) want = 0.35;
    }
    me.seeK += (want - me.seeK) * (1 - Math.exp(-dt * 22));
  }
  /** world point p in body m's frame (x across, y up as in the world, z along its facing) */
  private toBody(m: MonView, p: Vector3, out: Vector3) {
    const R = m.root.position, y = m.root.rotation.y, c = Math.cos(y), s = Math.sin(y), dx = p.x - R.x, dz = p.z - R.z, py = p.y;
    return out.set(dx * c - dz * s, py, dx * s + dz * c);
  }

  /* G2's big moments, each drawn frame before the bodies update: the intro's 1.2 s goes on the count of a fresh fight's first
     frame (offline or the host: a guest gets the host's count), a press skips it offline, then the intro and the final KO ask
     the Director for their shots, and the first cries that met no reveal go at GO. */
  private cinematics(b: Battle, wall: number) {
    const I = this.introCine, D = this.dir;
    if (I.state === 'armed' && !this.introAdded && !b.guest && !b.demo && (b.countdown ?? 0) >= 2.9) { b.countdown = (b.countdown ?? 0) + INTRO_ADD; this.introAdded = true; }
    const online = typeof NET !== 'undefined' && !!NET.role;   // a classic script's top-level const: by name, never on globalThis
    if (I.state === 'run' && D.skippable && !online && !b.paused && (INPUT.hit('OK') || INPUT.hit('A') || INPUT.hit('M1') || INPUT.hit('DODGE'))) D.skipAsked = true;
    const cx = (this.cx ??= { b, mons: this.mons, trainers: this.trainers, me: this.me, dir: D, vfx: this.vfx!, arena: this.arena!, eye: new Vector3(), onReveal: (s) => this.playCry(s) });
    cx.b = b; cx.me = this.me; cx.vfx = this.vfx!; cx.arena = this.arena!; cx.eye.copy(this.camera.cam.position);
    const A = this.arena!; D.bounds.x = A.half.x + A.lensPad.x; D.bounds.z = A.half.z + A.lensPad.z;
    if (b.paused) return;   // a paused cinematic holds its shot
    if (!b.demo) { I.update(wall, cx); this.koCine.update(wall, cx, this.camera); }
    if (this.cries.on && I.state !== 'armed' && I.state !== 'run' && !((b.countdown ?? 0) > 0)) this.releaseCries(true);
    D.update(wall);
  }

  /** ?perf A/B switches (engine/perf.ts) on the arena on screen: a flat terrain or sky colour, no sun shadow, no props, hard
   *  edged effect particles. Each counts what it changed here, for the overlay (n/a: nothing on this arena it applies to). A
   *  dev aid: each one costs a shader build when it goes in. */
  private perfArena?: ArenaView;
  private perfSoft = 0;
  private perfSwitches() {
    const a = this.arena!, found: Partial<Record<PerfSwitch, number>> = {};
    const add = (k: PerfSwitch) => { found[k] = (found[k] ?? 0) + 1; };
    for (const k of ['flat-terrain', 'flat-sky', 'no-shadow', 'no-bloom', 'no-soft', 'no-props'] as const) if (perfSwitch(k)) found[k] = 0;
    this.perfArena = a;
    if (perfSwitch('no-shadow') && a.sun.castShadow) { a.sun.castShadow = false; add('no-shadow'); }
    if (perfSwitch('no-bloom')) add('no-bloom');   // renderer.ts view() built the post chain without it
    a.root.traverse((o) => {
      const mat = (o as Mesh).material as (NodeMaterial & { emissiveNode?: unknown }) | undefined;
      if (o.name === 'props' && perfSwitch('no-props')) { o.visible = false; add('no-props'); }
      if (o.name === 'terrain' && mat?.isNodeMaterial && perfSwitch('flat-terrain')) { mat.colorNode = vec3(0.42, 0.45, 0.36); mat.emissiveNode = null; mat.needsUpdate = true; add('flat-terrain'); }
      if (o.name === 'sky' && mat?.isNodeMaterial && perfSwitch('flat-sky')) { mat.colorNode = vec4(0.62, 0.74, 0.88, 1); mat.needsUpdate = true; add('flat-sky'); }
    });
    // the Let's Go map arenas (arenas/lgpe.ts: Victory Road, Pokemon Tower, Power Plant) have no 'terrain' mesh: their floor
    // and walls are the glTF 'map', in textured standard materials, which flat-terrain strips to the same one colour (all
    // but cut-out and see-through ones, whose texture alpha decides what is drawn at all)
    if (perfSwitch('flat-terrain')) {
      const seen = new Set<unknown>();
      a.root.getObjectByName('map')?.traverse((o) => {
        const ms = (o as Mesh).isMesh ? [(o as Mesh).material].flat() : [];
        for (const m of ms as (MeshStandardMaterial & Record<string, unknown>)[]) {
          if (!m || seen.has(m) || (m as { isNodeMaterial?: boolean }).isNodeMaterial || !m.color || m.alphaTest > 0 || m.transparent) continue;
          seen.add(m);
          for (const key of Object.keys(m)) if (/map$/i.test(key) && (m[key] as { isTexture?: boolean } | null)?.isTexture) m[key] = null;
          m.color.setRGB(0.42, 0.45, 0.36); m.needsUpdate = true; add('flat-terrain');
        }
      });
    }
    // the effects' soft particles are the battle's, not the arena's: swapped once, counted since
    if (perfSwitch('no-soft')) { const soft = quadMaterial(true), hard = quadMaterial(false); this.scene.traverse((o) => { const m = o as Mesh; if (m.material === soft) { m.material = hard; this.perfSoft++; } }); found['no-soft'] = this.perfSoft; }
    perf.switchesFound(found);
  }

  /** Screen point for a sim point (damage numbers, labels, the swap wheel). Points near a fighter ride at its head. */
  toScreen(x: number, y: number) {
    const b = B;
    let h = 1.2 + groundY(wx(x), wz(y)), gx = x, gy = y; // terrain arenas: over the ground there
    if (b && this.ready) {
      for (const m of this.mons) {
        const e = m.side.ent, dy = e.y - y;
        // (plateY: 90% up the body as drawn, a flier's hover included: Zubat's and Eternatus' plates sat inside their bodies)
        if (Math.abs(e.x - x) < 70 && dy > -30 && dy < 190) { h = m.plateY + Math.max(0, dy - 20) / PX * 0.35; gx = e.x; gy = e.y; break; }
      }
    }
    return this.project(this.tmp.set(wx(gx), h, wz(gy)));
  }

  private projV = new Vector3();
  /** project()'s answers for this class's own per-frame calls (the speed lines' origin, the lock ring), so they allocate none */
  private scr = { x: 0, y: 0, k: 1 };
  /** CSS px of a world point and a size factor (6 / its distance from the lens); x = y = -999 behind the lens. `out` takes
   *  the answer when given, else a new object (callers outside may keep theirs). */
  project(p: Vector3, out?: { x: number; y: number; k: number }) {
    const o = out ?? { x: 0, y: 0, k: 1 };
    const d = p.distanceTo(this.camera.cam.position);
    const v = this.projV.copy(p).project(this.camera.cam);
    if (v.z > 1) { o.x = o.y = -999; o.k = 1; return o; }
    o.x = (v.x * 0.5 + 0.5) * innerWidth; o.y = (-v.y * 0.5 + 0.5) * innerHeight; o.k = 6 / Math.max(1, d);
    return o;
  }

  /** the lock-on brackets' entrance clock (performance.now() at lock, 0 when not locked) */
  private lockT0 = 0;
  /** the capture prompt: its fade (0..1), its eased left edge, and its label's width cached per font (measureText per frame) */
  private promptK = 0;
  private promptX = 0;
  private promptFont = '';
  private promptW = 0;
  private boxR = { x0: 0, y0: 0, x1: 0, y1: 0 };

  /** Screen rect (CSS px) of an upright box round a fighter's body (as TrainerView.box), or null when none of it is in
   *  front of the lens. */
  private bodyRect(m: MonView) {
    const cam = this.camera.cam, v = this.tmp, o = this.boxR, r = Math.max(m.radius, m.span * 0.35), y0 = m.bot, y1 = m.top;
    o.x0 = o.y0 = Infinity; o.x1 = o.y1 = -Infinity;
    let n = 0;
    for (let i = 0; i < 8; i++) {
      v.set(m.centre.x + (i & 1 ? r : -r), i & 2 ? y1 : y0, m.centre.z + (i & 4 ? r : -r)).applyMatrix4(cam.matrixWorldInverse);
      if (v.z > -0.05) continue;
      v.applyMatrix4(cam.projectionMatrix); n++;
      const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      o.x0 = Math.min(o.x0, sx); o.x1 = Math.max(o.x1, sx); o.y0 = Math.min(o.y0, sy); o.y1 = Math.max(o.y1, sy);
    }
    return n > 0 ? o : null;
  }

  /** How far into its life the hit marker is (0..1), or -1 with none showing. */
  private markerK() {
    const mk = this.juice.marker;
    if (!mk) return -1;
    const k = (this.juice.t - mk.t0) / mk.life;
    return k >= 0 && k < 1 ? k : -1;
  }

  /** The hit marker (game-feel 4.4) on a reticle at (x, y): 4 ticks on the diagonals, 2.5u over a navy 4.5u outline, in the
   *  hit's colour (white, super effective, crit gold, a KO in foe). On the crosshair (r = 7u) they run from r out to 15u (20u
   *  for a KO, 11u for a laser tick at 70%) and the X pops from 1.35x its size about the centre; on the lock ring (r = its
   *  radius) the same lengths sit across the ring and pop about it. The pop takes 60 ms (none under reduced motion); the
   *  marker fades over the last 40% of its life. */
  private hitMarker(g: CanvasRenderingContext2D, x: number, y: number, r: number, onRing: boolean, u: number, calm: boolean) {
    const mk = this.juice.marker, k = this.markerK();
    if (!mk || k < 0) return;
    const age = this.juice.t - mk.t0, L = (mk.big ? 13 : mk.tick ? 4 : 8) * u, pop = calm ? 1 : 1 + 0.35 * (1 - Math.min(1, age / 0.06)) ** 2;
    const r0 = onRing ? r - (L / 2) * pop : r * pop, r1 = onRing ? r + (L / 2) * pop : (r + L) * pop;
    g.save(); g.translate(x, y); g.lineCap = 'round';
    g.globalAlpha *= (mk.tick ? 0.7 : 1) * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
    for (let pass = 0; pass < 2; pass++) {
      g.lineWidth = (pass ? 2.5 : 4.5) * u; g.strokeStyle = pass ? mk.col : 'rgba(1,14,34,0.75)'; g.beginPath();
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, cx = Math.cos(a), cy = Math.sin(a); g.moveTo(cx * r0, cy * r0); g.lineTo(cx * r1, cy * r1); }
      g.stroke();
    }
    g.restore();
  }

  /** Damage-direction arcs (game-feel 4.4) for hits taken from a source off-screen or behind: a 50 degree crescent in the
   *  foe's colour over a navy outline, 7u at its middle tapering to a hair, at 42% of the screen's short side from the
   *  middle, toward the source (behind = the bottom). In over 60 ms, then fading out over 0.45 s; at most 3 (juice.ts arc()). */
  private damageArcs(g: CanvasRenderingContext2D, u: number, calm: boolean) {
    const J = this.juice;
    if (!J.arcs.length) return;
    const r = 0.42 * Math.min(VW, VH), col = window.ZA?.foe ?? '#dc5f6f', a0 = g.globalAlpha;
    g.save(); g.translate(VW / 2, VH / 2);
    for (const a of J.arcs) {
      const age = J.t - a.t0, k = (calm ? 1 : Math.min(1, age / 0.06)) * (1 - Math.max(0, (age - 0.15) / 0.45));
      if (k <= 0) continue;
      g.globalAlpha = a0 * k;
      g.fillStyle = 'rgba(1,14,34,0.55)'; this.crescent(g, r, a.ang, 3.5 * u, 1.6 * u);
      g.fillStyle = col; this.crescent(g, r, a.ang, 3.5 * u, 0.35 * u);
    }
    g.restore();
  }

  /** One crescent of damageArcs(), filled: 50 degrees round the origin at radius r, centred on angle ang, hw thick each side
   *  at its middle tapering to nothing at its tips, grown by pad all round. */
  private crescent(g: CanvasRenderingContext2D, r: number, ang: number, hw: number, pad: number) {
    const N = 24, half = (25 * Math.PI) / 180;
    g.beginPath();
    for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, w = hw * (1 - t * t) ** 0.6 + pad, th = ang + t * half; g.lineTo(Math.cos(th) * (r + w), Math.sin(th) * (r + w)); }
    for (let i = N; i >= 0; i--) { const t = i / N * 2 - 1, w = hw * (1 - t * t) ** 0.6 + pad, th = ang + t * half; g.lineTo(Math.cos(th) * (r - w), Math.sin(th) * (r - w)); }
    g.closePath(); g.fill();
  }

  /** Crosshair, lock-on brackets, hit markers, damage arcs and the swap wheel, on the overlay canvas. */
  overlay() {
    const b = B;
    if (!b || !this.ready || b.demo) return;
    // (a cinematic's shot has no crosshair: the aim isn't the camera's then)
    const human = this.human(b), live = !!human && !b.over && !b.choose && !b.paused && this.dir.w < 0.3 && (this.vfx?.mega.w ?? 0) < 0.3;
    const c = ctx, ZA = window.ZA, u = Math.min(VW / 1536, VH / 864), calm = !!ZA?.calm;
    if (live) this.damageArcs(c, u, calm);   // under the swap wheel and the reticle: they are only a cue
    if (human?.wheel) drawWheel3D(human);
    if (!live) { window.ZA_LOCK = false; this.promptK = 0; return; }
    const foe = this.mons[1 - this.me], now = performance.now();
    window.ZA_LOCK = this.camera.locked;   // the foe block's HP bar takes the coral outline while locked (visual-hud §4c.12)
    if (this.camera.locked && foe.model) {
      // Z-A's lock-on (visual-hud §4c.12, §4d.11): two bracket arcs round the foe's body and a foe-coloured marker over them,
      // popping in over 180 ms and breathing 3% (neither under reduced motion); no glow, no top-centre bar
      // (round the body as drawn: a flier's hover lifted it out of a ring set on its feet)
      const p = this.project(this.tmp.copy(foe.root.position).setY(foe.bot + (foe.top - foe.bot) * 0.55), this.scr);
      this.lockT0 ||= now;
      const k = Math.min(1, (now - this.lockT0) / 180), back = 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
      // sized by the body's height, or by its width as drawn where that is more (the brackets sit left and right of it: Kyogre's
      // fins and Mantine's wings stuck out past a ring sized to a 1.5 m body)
      const rect = this.bodyRect(foe), wide = rect ? (rect.x1 - rect.x0) * 0.5 : 0;
      const R = Math.max(34 * u, Math.min(160 * u, Math.max(foe.span * 120 * p.k * 0.62, wide))) * (calm ? 1 : (1.4 - 0.4 * back) * (1 + 0.03 * Math.sin(now / 1000 * 2 * Math.PI / 1.2)));
      c.save(); c.translate(p.x, p.y); c.lineCap = 'round';
      for (const [w, col] of [[4.5 * u, 'rgba(1,14,34,0.55)'], [2.5 * u, '#fff']] as const) {
        c.lineWidth = w; c.strokeStyle = col;
        c.beginPath(); c.arc(0, 0, R, Math.PI * 5 / 6, Math.PI * 7 / 6); c.stroke();
        c.beginPath(); c.arc(0, 0, R, -Math.PI / 6, Math.PI / 6); c.stroke();
      }
      c.fillStyle = ZA?.foe ?? '#dc5f6f'; c.beginPath(); c.moveTo(-5 * u, -R - 22 * u); c.lineTo(5 * u, -R - 22 * u); c.lineTo(0, -R - 12 * u); c.closePath(); c.fill();
      c.restore();
      // a hit lands on the ring itself: its ticks sit across it, on the diagonals the two brackets leave open
      this.hitMarker(c, p.x, p.y, R, true, u, calm);
    } else this.lockT0 = 0;
    // crosshair at screen centre (the camera aims through it), hidden while locked on. With the mouse free (not captured,
    // no pad) it draws at 45% so you can see where the aim will be, hit marker and all, and a compact prompt sits under it
    // (visual-hud §4c.12)
    if (this.camera.locked || touchOn()) { this.promptK = 0; return; }
    const free = !Input.pointerLocked && !INPUT.usingPad, mk = this.markerK();
    c.save(); c.translate(VW / 2, VH / 2);
    if (free) c.globalAlpha *= 0.45;
    // thin white ring in four arcs, a gap at each axis, and a dot. A hit marker takes the ring's place (its X runs along the
    // diagonals the arcs sit on): the ring steps aside while it shows and comes back as it fades
    const a0 = c.globalAlpha, ringK = mk < 0 ? 1 : mk < 0.6 ? 0 : (mk - 0.6) / 0.4;
    if (ringK > 0) {
      c.globalAlpha = a0 * ringK;
      // white, or ZA.crossOn while the aim ray is on the foe's body (camera.onFoe): the "aim is on the enemy" cue
      const arc = this.camera.onFoe ? ZA?.crossOn ?? '#ff8a9a' : '#fff';
      for (let pass = 0; pass < 2; pass++) {
        c.strokeStyle = pass ? arc : 'rgba(1,14,34,0.6)'; c.lineWidth = (pass ? 1.75 : 3.5) * u;
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.arc(0, 0, 13 * u, a - 0.5, a + 0.5); c.stroke(); }
      }
      c.globalAlpha = a0;
    }
    c.fillStyle = ZA?.accent ?? '#1fd9ff'; c.beginPath(); c.arc(0, 0, 2.2 * u, 0, Math.PI * 2); c.fill();
    this.hitMarker(c, 0, 0, 7 * u, false, u, calm);
    c.restore();
    // the prompt: only with the mouse free, and not over 3, 2, 1, GO! (prebattle's own prompt has the bottom then): it fades
    // in over 0.2 s once GO! is gone
    if (!free || (b.countdown ?? 0) > 0 || (b.goT ?? 0) > 0) { this.promptK = 0; return; }
    const fresh = this.promptK === 0, dtf = Math.min(0.1, Math.max(0, dtS));
    this.promptK = Math.min(1, this.promptK + dtf / 0.2);
    // a compact glyph + verb under the dimmed crosshair, never a box on it, and off your Pokemon: when the slab would cover
    // the screen box of its body (the shoulder framing puts a big one's head just left of and under the crosshair) it slides
    // right, 12u past the box, at most to VW/2 + 240u, easing there so a bobbing head doesn't shake it
    const label = 'Click to aim', font = ZA?.fB ? ZA.fB(18 * u) : `${18 * u}px Silkscreen, "Arial Narrow", sans-serif`;
    c.save(); c.font = font;
    if (this.promptFont !== font) { this.promptFont = font; this.promptW = c.measureText(label).width; }
    const g = 22 * u, w = 12 * u + g + 8 * u + this.promptW + 14 * u, y = VH / 2 + 44 * u, h = 30 * u, x0 = VW / 2 - w / 2, m = 6 * u;
    let want = x0;
    const box = this.bodyRect(this.mons[this.me]);
    if (box && x0 < box.x1 + m && x0 + w > box.x0 - m && y - h / 2 < box.y1 + m && y + h / 2 > box.y0 - m) want = Math.max(x0, Math.min(VW / 2 + 240 * u, box.x1 + 12 * u));
    this.promptX = fresh ? want : this.promptX + (want - this.promptX) * (1 - Math.exp(-dtf * 14));
    const x = this.promptX, a = this.promptK * (calm ? 1 : 0.8 + 0.2 * (ZA?.breathe ? ZA.breathe(now / 1000, 1.6) : 0.5 - 0.5 * Math.cos(now / 1000 * 2 * Math.PI / 1.6)));
    c.globalAlpha *= a;
    c.beginPath(); c.roundRect(x, y - h / 2, w, h, 6 * u); c.fillStyle = ZA?.hudSlab ?? 'rgba(1,14,34,0.62)'; c.fill();
    window.ZA_ICONS?.draw(c, 'ph-mouse-left-click', x + 12 * u + g / 2, y, g, '#fff');
    c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(label, x + 12 * u + g + 8 * u, y + u);
    c.restore();
  }
}
