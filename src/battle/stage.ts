import { CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshToonNodeMaterial, PerspectiveCamera, Scene, ShadowNodeMaterial, Vector3, Vector4, type Node } from 'three/webgpu';
import { mix, screenUV, uniform, vec3 } from 'three/tsl';
import type { View } from '../engine/renderer';
import { disposeModel, spawnModel, type Model } from '../engine/models';
import { toonRamp } from '../engine/toon';
import { setArenaOrigin, sx, sy, wx, wz } from '../game/coords';
import { calm } from '../game/input';
import { MonView } from './mon';
import { AvatarTrainer, spawnTrainer, type TrainerBody } from './trainer';
import { lookKey } from '../avatar/look';
import type { Look } from '../avatar/types';
import { Vfx } from './vfx';

/* A small studio for the menus (VISUAL-PLAN S1): the team editor's Pokemon on show, the Profile's trainer creator and picker,
   and the move preview (PokeArena's own mini battle on a Substitute doll, teambuilder.js pvStart / pvStep). It renders the
   whole 3D canvas with the camera's frustum stretched so the shot lands exactly in the screen rect the overlay leaves clear;
   the rest stays hidden under the menu.
   The look is Z-A's portrait studio: a vertical pastel gradient (sky blue over rose, the one portrait.ts paints behind the
   head-cams and za-theme's zaPastel draws in 2D while a model loads), pulled toward the Pokemon's type, with a shadow-only
   floor, so the body stands on its own shadow and nothing else. People get the untinted pastel; the move preview a dark
   teal stage with a solid floor, so its effects read. A new arrival dollies in (none under reduced motion).
   It draws through the battle's own post chain (perf P17): the two never render in the same frame, so this swaps its scene
   and camera in for its own render and back, instead of a second full-screen chain keeping ~65 MB of targets. */

/** R3D.calm: reduced motion for the stage, null = the theme's (ZA.calm, input.ts calm()) */
export const STAGE = { calm: null as boolean | null };
const isCalm = () => STAGE.calm ?? calm();

// ---- the backdrop's colour through the post chain (renderer.ts view(): saturation 1.1, then Neutral tone mapping). Each
// end of the gradient is solved backwards from its 2D stand-in (zaPastel: the hexes mixed in sRGB), so the 3D studio and
// the 2D one match where they meet (VISUAL-PLAN S1's check: within 12 per channel).
const s2l = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hexRGB = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** a and b mixed by t in sRGB, as za-theme's zaMix does */
const mixS = (a: string, b: string, t: number) => { const A = hexRGB(a), B = hexRGB(b); return A.map((v, i) => Math.round((v + (B[i] - v) * t) * 255) / 255); };
function post(c: number[]) {
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  let [r, g, b] = c.map((v) => l + (v - l) * 1.1);
  const x = Math.min(r, g, b), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  r -= off; g -= off; b -= off;
  const peak = Math.max(r, g, b);
  if (peak < 0.76) return [r, g, b];
  const d = 0.24, np = 1 - (d * d) / (peak + d - 0.76), k = np / peak;
  r *= k; g *= k; b *= k;
  const q = 1 - 1 / (0.15 * (peak - np) + 1);
  return [r + (np - r) * q, g + (np - g) * q, b + (np - b) * q];
}
/** the scene-linear colour that comes out of the post chain as sRGB `srgb` (0..1 each) */
function solve(srgb: number[], out: Color) {
  const t = srgb.map(s2l);
  let c = t.slice();
  for (let i = 0; i < 60; i++) { const o = post(c); c = c.map((v, j) => Math.min(6, Math.max(0, v + (t[j] - o[j]) * (1 + v)))); }
  return out.setRGB(c[0], c[1], c[2]);
}
const PAST_T = '#c4ecfd', PAST_B = '#f4c4dc', BG_STOPS = 6;
/** the bloom's threshold while the studio draws: its pastel sits above 1 in the scene (the chain's tone mapping brings it back
 *  to the 2D hexes), which must not bloom */
const NO_BLOOM = 8;
/** previewed fighters kept while unused (B08): the newest 3, and none unused for 30 s */
const PREVIEW_KEEP = 3, PREVIEW_IDLE = 30;

type Shown = 'show' | 'trainer' | 'avatar' | 'preview' | '';

export class Stage {
  readonly scene = new Scene();
  readonly cam = new PerspectiveCamera(30, 1, 0.1, 300);
  private floor: Mesh;
  private sun: DirectionalLight;
  private world = new Group();
  private mons: MonView[] = [];
  private views = new Map<string, { v: MonView; used: number }>();
  private vfx: Vfx;
  private lastB: Battle | null = null;
  private show?: { id: string; m?: Model; p: Promise<Model> };
  private tshow?: { id: string; m?: TrainerBody; p: Promise<TrainerBody> };
  private ashow?: { m?: AvatarTrainer; p: Promise<AvatarTrainer>; key: string; worn: string };
  private tclip = '';
  private aclip = '';
  private spinT = 0;
  /** the stage's own clock (s, the game's frame dt): the push-in, reactions, preview eviction */
  private now = 0;
  private look = new Vector3();
  private rect = { x: 0, y: 0, w: 1, h: 1 };
  // backdrop: a vertical gradient across the overlay rect (screenUV spans the window, so the rect comes in as 0..1 fractions),
  // in BG_STOPS stops each solved through the post chain: one linear mix in the scene would bunch the rose at the bottom (the
  // chain's tone curve is not straight), where the 2D one runs evenly from top to bottom
  private bg = Array.from({ length: BG_STOPS }, () => uniform(new Color()));
  private bgRect = uniform(new Vector4(0, 0, 1, 1));
  private tintKey = '';
  private floorShadow = new ShadowNodeMaterial({ opacity: 0.26 });
  private floorToon: MeshToonNodeMaterial;
  /** 0 -> 1 over 0.32 s after a new model appears: the dolly-in */
  private appear = 1;
  /** what was drawn last (trainerReact plays on it) */
  private shown: Shown = '';
  /** a one-shot reaction is playing on the trainer: its pose comes back when it ends */
  private reacting = false;
  private reactT = -9;
  /** performance.now() of the studio's last render */
  private drawnAt = -1e9;

  constructor(private view: View) {
    const t = screenUV.y.sub(this.bgRect.y).div(this.bgRect.w).clamp(0, 1).mul(BG_STOPS - 1);
    let bg: Node<'vec3'> = vec3(this.bg[0] as never);
    for (let i = 1; i < BG_STOPS; i++) bg = mix(bg, vec3(this.bg[i] as never), t.sub(i - 1).clamp(0, 1));
    this.scene.backgroundNode = bg;
    this.scene.add(this.world, new HemisphereLight(0xa3b9f5, 0xdcb898, 1.7));
    this.sun = new DirectionalLight(0xfff0d8, 2.4);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 40 });
    this.scene.add(this.sun, this.sun.target);
    // the move preview's floor: a dark teal stage, not grass; the showcase's: its shadow and nothing else
    this.floorToon = new MeshToonNodeMaterial({ color: 0x2c6f8f, gradientMap: toonRamp() });
    this.floor = new Mesh(new CircleGeometry(9, 48), this.floorShadow);
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.vfx = new Vfx(this.scene, this.mons, view);
    this.tint('trainer', false);
  }

  /** Point the camera so its normal frame fills the overlay rect (x, y, w, h); the canvas is the whole window. */
  private frame(x: number, y: number, w: number, h: number) {
    this.rect = { x, y, w, h };
    ctx.clearRect(x, y, w, h);
    this.cam.aspect = w / h;
    this.cam.setViewOffset(w, h, -x, -y, innerWidth, innerHeight);
    this.cam.updateProjectionMatrix();
    this.bgRect.value.set(x / innerWidth, y / innerHeight, w / innerWidth, h / innerHeight);
  }

  /** portrait.ts tint(): Z-A's sky blue over rose, pulled toward the type colour; 'trainer' (people) the untinted pastel; the
   *  move preview a dark stage */
  private tint(type: string, preview: boolean) {
    const key = preview ? '#preview' : type;
    if (key === this.tintKey) return;
    this.tintKey = key;
    let top: number[], bot: number[];
    if (preview) { top = hexRGB('#1f6f99'); bot = hexRGB('#0c2d4e'); }
    else {
      const tc = type === 'trainer' ? null : (TYPE_COLOR[type] ?? '#a8a878');
      top = tc ? mixS(PAST_T, tc, 0.16) : hexRGB(PAST_T); bot = tc ? mixS(PAST_B, tc, 0.3) : hexRGB(PAST_B);
    }
    this.bg.forEach((u, i) => { const k = i / (BG_STOPS - 1); solve(top.map((v, j) => v + (bot[j] - v) * k), u.value); });
    this.floor.material = preview ? this.floorToon : this.floorShadow;
  }

  private place(focus: Vector3, dist: number, height: number) {
    this.floor.position.set(focus.x, 0, focus.z);
    this.sun.position.set(focus.x - 4, 9, focus.z + 5); this.sun.target.position.copy(focus);
    this.look.copy(focus);
    this.cam.position.set(focus.x, height, focus.z + dist);
    this.cam.lookAt(this.look);
  }

  /** the dolly-in after a new arrival: easeOutCubic from 18% further out over 0.32 s (none under reduced motion) */
  private push(dt: number) {
    this.appear = Math.min(1, this.appear + dt / 0.32);
    return isCalm() ? 1 : 1 + 0.18 * Math.pow(1 - this.appear, 3);
  }

  /** Draw the studio through the battle's chain: its scene and camera in, the battle's flashes and dims off, bloom as the
   *  studio wants it; then the chain is the battle's again. */
  private render(preview: boolean) {
    this.drawnAt = performance.now();
    const v = this.view, bl = v.bloom, keep = bl ? [bl.strength.value, bl.threshold.value] : null;
    v.flash.amount.value = 0; v.flash.impact.value = 0; v.flash.lite.value = 0; v.flash.lines.value = 0;
    v.vig.amount.value = 0; v.dim.value = 0; v.bars.value = 0;
    if (bl) { bl.strength.value = 0.3; bl.threshold.value = preview ? 0.82 : NO_BLOOM; }
    v.use(this.scene, this.cam);
    try { v.render(); } finally {
      v.use();
      if (bl && keep) { bl.strength.value = keep[0]; bl.threshold.value = keep[1]; }
    }
  }

  /** Only `which` shows: every other model on the stage is hidden. */
  private only(which: Shown) {
    if (which !== 'preview') { for (const e of this.views.values()) e.v.root.visible = false; this.lastB = null; }
    if (which !== 'show' && this.show?.m) this.show.m.root.visible = false;
    if (which !== 'trainer' && this.tshow?.m) this.tshow.m.root.visible = false;
    if (which !== 'avatar' && this.ashow?.m) this.ashow.m.root.visible = false;
    if (which !== this.shown) { this.reacting = false; if (which === 'trainer') this.tclip = '-'; if (which === 'avatar') this.aclip = '-'; }
    this.shown = which;
  }

  /** The move preview: b is the preview's own battle (B is swapped to it by the caller). */
  preview(b: Battle, x: number, y: number, w: number, h: number, dt: number) {
    this.only('preview');
    this.now += dt;
    this.tint('', true);
    // the preview battle's own arena sets the origin for its draw (bug-audit B20); the one before comes back after it
    const keepO = this.origin();
    setArenaOrigin(b.arena);
    try {
      if (b !== this.lastB) {
        this.lastB = b;
        this.mons.length = 0;
        for (const e of this.views.values()) e.v.root.visible = false;
        for (const s of b.sides) {
          const key = s.idx + ':' + s.team[0].sp.id;
          let e = this.views.get(key);
          if (!e) { const nv = new MonView(s, this.world); e = { v: nv, used: this.now }; this.views.set(key, e); void nv.preload().then(() => nv.rebind(nv.side)); }
          e.v.rebind(s); e.v.root.visible = true;
          this.mons.push(e.v);
        }
        this.evictViews();
      }
      for (const e of this.views.values()) if (this.mons.includes(e.v)) e.used = this.now;
      for (const m of this.mons) m.update(dt, b);
      this.vfx.update(dt, b, this.cam);
      const [a, d] = b.sides.map((s) => s.ent);
      const mid = new Vector3((wx(a.x) + wx(d.x)) / 2, 0.7, (wz(a.y) + wz(d.y)) / 2), span = Math.abs(wx(a.x) - wx(d.x));
      this.frame(x, y, w, h);
      this.place(mid, 5.5 + span * 1.1, 2.2 + span * 0.25);
      this.render(true);
    } finally { setArenaOrigin(keepO); }
  }

  /** the arena origin now (coords.ts keeps it to itself): sx(0), sy(0) are its centre */
  private origin() { return { w: sx(0) * 2, h: sy(0) * 2 }; }

  /** previewed fighters not on the stage now: the newest PREVIEW_KEEP stay, the rest go once unused for PREVIEW_IDLE s */
  private evictViews() {
    const idle = [...this.views.entries()].filter(([, e]) => !this.mons.includes(e.v)).sort((p, q) => q[1].used - p[1].used);
    idle.forEach(([k, e], i) => { if (i >= PREVIEW_KEEP || this.now - e.used > PREVIEW_IDLE) { e.v.dispose(); this.views.delete(k); } });
  }

  /** Screen point of a preview-battle sim point (its floating labels), above whoever is nearest. */
  toScreen(x: number, y: number) {
    const keepO = this.origin();
    if (this.lastB) setArenaOrigin(this.lastB.arena);
    try {
      let h = 1.3;
      for (const m of this.mons) { const e = m.side.ent; if (Math.abs(e.x - x) < 70 && e.y - y > -30 && e.y - y < 110) { h = m.height + 0.2; x = e.x; y = e.y; break; } }
      const v = new Vector3(wx(x), h, wz(y)).project(this.cam);
      return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
    } finally { setArenaOrigin(keepO); }
  }

  /** A Pokemon on a turntable, idling, on its type's pastel. */
  showcase(id: string, x: number, y: number, w: number, h: number, type = 'Normal'): boolean {
    this.only('show');
    const dt = dtS;
    this.now += dt;
    this.tint(type, false);
    if (this.show?.id !== id) {
      // the one before is freed, materials and textures (bug-audit B08); one still loading is freed when it lands
      if (this.show?.m) disposeModel(this.show.m);
      const s: { id: string; m?: Model; p: Promise<Model> } = { id, p: spawnModel(id) };
      s.p.then((m) => { if (this.show !== s) { disposeModel(m); return; } s.m = m; m.root.position.set(0, 0, 0); this.world.add(m.root); this.appear = 0; }, () => {});
      this.show = s; this.spinT = -0.35;
    }
    this.frame(x, y, w, h);
    const m = this.show.m;
    if (!m) { this.render(false); return false; }
    m.root.visible = true;
    this.spinT += dt;
    m.root.rotation.y = 0.35 + Math.sin(this.spinT * 0.6) * 0.55;
    m.anim.update(dt); m.eyes.update(dt);
    // framed at x1.3 (was 1.15: a tall Pokemon's head touched the frame), looking a little under its middle. A body that
    // reaches toward the lens as it turns (Lapras' neck, a long snout) stands up to its radius nearer than the turntable's
    // centre and looks that much bigger: the lens stands back far enough that its top still clears the frame there
    const H = m.height, r = m.radius, tf = Math.tan((this.cam.fov * Math.PI) / 360), fit = Math.max(H, r * 2 * (h / w)) * 1.3;
    const dist = Math.max(fit / (2 * tf), r * 0.5 + (H * 0.54) / (tf / 1.1));
    this.place(new Vector3(0, H * 0.46, 0), dist * this.push(dt), H * 0.58 + dist * 0.1);
    this.render(false);
    return true;
  }

  /** The framing every person on the turntable gets: the whole body at x1.3 its height, its feet clear of the pose control
   *  on the stage's foot, pushed in after a new arrival. */
  private personShot(H: number, w: number, h: number, dt: number) {
    const fit = Math.max(H * 1.3, H * 0.8 * (h / w));
    const dist = fit / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.place(new Vector3(0, H * 0.47, 0), dist * this.push(dt), H * 0.55 + dist * 0.06);
  }

  /** The player's own trainer on the turntable (the Profile's creator), wearing `look` (a change loads, then swaps in
   *  one go), playing clip on a loop (its idle when ''); yaw turns it on top of the slow sway (a drag, the right stick). */
  avatar(look: Look, x: number, y: number, w: number, h: number, clip = '', yaw = 0): boolean {
    this.only('avatar');
    const dt = dtS;
    this.now += dt;
    this.tint('trainer', false);
    if (!this.ashow) {
      const k0 = lookKey(look);
      const s: { m?: AvatarTrainer; p: Promise<AvatarTrainer>; key: string; worn: string } = { p: AvatarTrainer.spawn(look), key: k0, worn: k0 };
      s.p.then((m) => { if (this.ashow !== s) { m.dispose(); return; } s.m = m; this.world.add(m.root); this.aclip = '-'; this.appear = 0; }, (e) => { console.error('[avatar]', e); if (this.ashow === s) this.ashow = undefined; });
      this.ashow = s; this.spinT = -0.35;
    }
    const s = this.ashow, m = s.m, key = lookKey(look);
    if (m && key !== s.key) {
      s.key = key;
      // a part put on: once it is worn, a thumbs-up (while the pose is the idle one; not more than one every 2.5 s)
      void m.av.setLook(look).then(() => { if (this.ashow === s && s.key === key && s.worn !== key) { s.worn = key; if (this.shown === 'avatar' && this.aclip === '' && this.now - this.reactT > 2.5) this.trainerReact('yes'); } }, () => {});
    }
    this.frame(x, y, w, h);
    if (!m) { this.render(false); return false; }
    m.root.visible = true;
    this.pose(m, clip, 'a');
    this.spinT += dt;
    m.root.rotation.y = 0.3 + Math.sin(this.spinT * 0.5) * 0.45 + yaw;
    m.update(dt);
    this.personShot(m.height, w, h, dt);
    this.render(false);
    return true;
  }

  /** A ready-made trainer on the turntable (the Profile's trainer picker: a Masters model, or a Let's Go character
   *  'lgpe:<id>' worn by the creator's avatar), playing clip on a loop (its idle when ''). */
  trainer(id: string, x: number, y: number, w: number, h: number, clip = ''): boolean {
    this.only('trainer');
    const dt = dtS;
    this.now += dt;
    this.tint('trainer', false);
    if (this.tshow?.id !== id) {
      this.tshow?.m?.dispose();
      const s: { id: string; m?: TrainerBody; p: Promise<TrainerBody> } = { id, p: spawnTrainer(id) };
      s.p.then((m) => { if (this.tshow !== s) { m.dispose(); return; } s.m = m; this.world.add(m.root); this.tclip = '-'; this.appear = 0; }, () => {});
      this.tshow = s; this.spinT = -0.35; this.reacting = false;
    }
    this.frame(x, y, w, h);
    const m = this.tshow.m;
    if (!m) { this.render(false); return false; }
    m.root.visible = true;
    this.pose(m, clip, 't');
    this.spinT += dt;
    m.root.rotation.y = 0.3 + Math.sin(this.spinT * 0.5) * 0.45;
    m.update(dt);
    this.personShot(m.height, w, h, dt);
    this.render(false);
    return true;
  }

  /** The selected pose on a loop; after a reaction (trainerReact), once its one-shot has played out. A pose the body has
   *  no clip for (Walk on a Masters model) shows its idle. */
  private pose(m: TrainerBody, clip: string, who: 't' | 'a') {
    if (this.reacting) { if (m.busy(0.97)) { if (who === 't') this.tclip = clip; else this.aclip = clip; return; } this.reacting = false; if (clip) { if (who === 't') this.tclip = '-'; else this.aclip = '-'; } }
    const cur = who === 't' ? this.tclip : this.aclip;
    if (clip === cur) return;
    if (who === 't') this.tclip = clip; else this.aclip = clip;
    m.play(clip && m.hasClip(clip) ? clip : m.rest, false, 0.25);
  }

  /** Play a one-shot clip on the turntable trainer (the creator's Choose: 'yes'), then hand back to the selected pose. */
  trainerReact(clip: string) {
    const m = this.shown === 'trainer' ? this.tshow?.m : this.shown === 'avatar' ? this.ashow?.m : undefined;
    if (!m) return false;
    m.play(clip, true, 0.15);
    this.reacting = true; this.reactT = this.now;
    return true;
  }

  /** A fight is loading: the menu models go (they come back on the next visit), so the builder's copies don't sit in memory
   *  through the fight. */
  release() {
    // (not while the studio is on screen: a load in the background, the title's next bout, leaves it be)
    if (performance.now() - this.drawnAt < 1000) return;
    if (this.show?.m) disposeModel(this.show.m);
    this.show = undefined;
    this.tshow?.m?.dispose(); this.tshow = undefined;
    this.ashow?.m?.dispose(); this.ashow = undefined;
    for (const e of this.views.values()) e.v.dispose();
    this.views.clear(); this.mons.length = 0; this.lastB = null; this.shown = '';
  }
}
