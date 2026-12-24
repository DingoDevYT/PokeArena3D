import { CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshToonNodeMaterial, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import type { Renderer, View } from '../engine/renderer';
import { spawnModel, type Model } from '../engine/models';
import { toonRamp } from '../engine/toon';
import { setArenaOrigin, wx, wz } from '../game/coords';
import { MonView } from './mon';
import { AvatarTrainer, TrainerModel } from './trainer';
import { lookKey } from '../avatar/look';
import type { Look } from '../avatar/types';
import { Vfx } from './vfx';

/* A small studio for the team builder: the move preview (PokeArena's own mini battle on a Substitute doll, teambuilder.js
   pvStart / pvStep) and the Pokemon on show. It renders the whole 3D canvas with the camera's frustum stretched so the
   shot lands exactly in the screen rect the overlay leaves clear; the rest stays hidden under the menu. */
export class Stage {
  readonly scene = new Scene();
  readonly cam = new PerspectiveCamera(30, 1, 0.1, 300);
  private view: View;
  private floor: Mesh;
  private sun: DirectionalLight;
  private world = new Group();
  private mons: MonView[] = [];
  private views = new Map<string, MonView>();
  private vfx: Vfx;
  private lastB: Battle | null = null;
  private show?: { id: string; m?: Model; p: Promise<Model> };
  private tshow?: { id: string; m?: TrainerModel; p: Promise<TrainerModel> };
  private tclip = '';
  private spinT = 0;
  private look = new Vector3();
  private rect = { x: 0, y: 0, w: 1, h: 1 };

  constructor(R: Renderer) {
    this.scene.background = new Color(0x4f9fd8);
    this.scene.add(this.world, new HemisphereLight(0xa3b9f5, 0xdcb898, 1.7));
    this.sun = new DirectionalLight(0xfff0d8, 2.4);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 40 });
    this.scene.add(this.sun, this.sun.target);
    this.floor = new Mesh(new CircleGeometry(9, 48), new MeshToonNodeMaterial({ color: 0x6fa456, gradientMap: toonRamp() }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.view = R.view(this.scene, this.cam, { bloom: 0.3 });
    this.vfx = new Vfx(this.scene, this.mons, this.view);
    setArenaOrigin(ARENAS[0]);
  }

  /** Point the camera so its normal frame fills the overlay rect (x, y, w, h); the canvas is the whole window. */
  private frame(x: number, y: number, w: number, h: number) {
    this.rect = { x, y, w, h };
    ctx.clearRect(x, y, w, h);
    this.cam.aspect = w / h;
    this.cam.setViewOffset(w, h, -x, -y, innerWidth, innerHeight);
    this.cam.updateProjectionMatrix();
  }

  private place(focus: Vector3, dist: number, height: number) {
    this.floor.position.set(focus.x, 0, focus.z);
    this.sun.position.set(focus.x - 4, 9, focus.z + 5); this.sun.target.position.copy(focus);
    this.look.copy(focus);
    this.cam.position.set(focus.x, height, focus.z + dist);
    this.cam.lookAt(this.look);
  }

  /** The move preview: b is the preview's own battle (B is swapped to it by the caller). */
  preview(b: Battle, x: number, y: number, w: number, h: number, dt: number) {
    if (this.show?.m) this.show.m.root.visible = false;
    if (this.tshow?.m) this.tshow.m.root.visible = false;
    if (this.ashow?.m) this.ashow.m.root.visible = false;
    if (b !== this.lastB) {
      this.lastB = b;
      this.mons.length = 0;
      for (const v of this.views.values()) v.root.visible = false;
      for (const s of b.sides) {
        const key = s.idx + ':' + s.team[0].sp.id;
        let v = this.views.get(key);
        if (!v) { const nv = (v = new MonView(s, this.world)); this.views.set(key, nv); void nv.preload().then(() => nv.rebind(nv.side)); }
        v.rebind(s); v.root.visible = true;
        this.mons.push(v);
      }
    }
    for (const m of this.mons) m.update(dt, b);
    this.vfx.update(dt, b, this.cam);
    const [a, d] = b.sides.map((s) => s.ent);
    const mid = new Vector3((wx(a.x) + wx(d.x)) / 2, 0.7, (wz(a.y) + wz(d.y)) / 2), span = Math.abs(wx(a.x) - wx(d.x));
    this.frame(x, y, w, h);
    this.place(mid, 5.5 + span * 1.1, 2.2 + span * 0.25);
    this.view.render();
  }

  /** Screen point of a preview-battle sim point (its floating labels), above whoever is nearest. */
  toScreen(x: number, y: number) {
    let h = 1.3;
    for (const m of this.mons) { const e = m.side.ent; if (Math.abs(e.x - x) < 70 && e.y - y > -30 && e.y - y < 110) { h = m.height + 0.2; x = e.x; y = e.y; break; } }
    const v = new Vector3(wx(x), h, wz(y)).project(this.cam);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }

  /** A Pokemon on a turntable, idling. */
  showcase(id: string, x: number, y: number, w: number, h: number): boolean {
    for (const v of this.views.values()) v.root.visible = false;
    if (this.tshow?.m) this.tshow.m.root.visible = false;
    if (this.ashow?.m) this.ashow.m.root.visible = false;
    this.lastB = null;
    if (this.show?.id !== id) {
      if (this.show?.m) this.show.m.root.removeFromParent();
      const s: { id: string; m?: Model; p: Promise<Model> } = { id, p: spawnModel(id) };
      s.p.then((m) => { if (this.show !== s) return; s.m = m; m.root.position.set(0, 0, 0); this.world.add(m.root); }, () => {});
      this.show = s; this.spinT = -0.35;
    }
    this.frame(x, y, w, h);
    const m = this.show.m;
    if (!m) { this.view.render(); return false; }
    m.root.visible = true;
    const dt = dtS;
    this.spinT += dt;
    m.root.rotation.y = 0.35 + Math.sin(this.spinT * 0.6) * 0.55;
    m.anim.update(dt); m.eyes.update(dt);
    const H = m.height, fit = Math.max(H, m.radius * 2 * (h / w)) * 1.15;
    const dist = fit / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.place(new Vector3(0, H * 0.48, 0), dist, H * 0.62 + dist * 0.12);
    this.view.render();
    return true;
  }

  /** The player's own trainer on the turntable (the Profile's creator), wearing `look` (a change loads, then swaps in
   *  one go), playing clip on a loop (its idle when ''); yaw turns it on top of the slow sway (a drag, the right stick). */
  avatar(look: Look, x: number, y: number, w: number, h: number, clip = '', yaw = 0): boolean {
    for (const v of this.views.values()) v.root.visible = false;
    if (this.show?.m) this.show.m.root.visible = false;
    if (this.tshow?.m) this.tshow.m.root.visible = false;
    this.lastB = null;
    if (!this.ashow) {
      const s: { m?: AvatarTrainer; p: Promise<AvatarTrainer>; key: string } = { p: AvatarTrainer.spawn(look), key: lookKey(look) };
      s.p.then((m) => { s.m = m; this.world.add(m.root); this.aclip = '-'; }, (e) => { console.error('[avatar]', e); if (this.ashow === s) this.ashow = undefined; });
      this.ashow = s; this.spinT = -0.35;
    }
    const s = this.ashow, m = s.m, key = lookKey(look);
    if (m && key !== s.key) { s.key = key; void m.av.setLook(look); }
    this.frame(x, y, w, h);
    if (!m) { this.view.render(); return false; }
    m.root.visible = true;
    if (clip !== this.aclip) { this.aclip = clip; m.play(clip || m.rest, false, 0.25); }
    const dt = dtS;
    this.spinT += dt;
    m.root.rotation.y = 0.3 + Math.sin(this.spinT * 0.5) * 0.45 + yaw;
    m.update(dt);
    const H = m.height, fit = Math.max(H * 1.12, (H * 0.75) * (h / w));
    const dist = fit / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.place(new Vector3(0, H * 0.5, 0), dist, H * 0.55 + dist * 0.06);
    this.view.render();
    return true;
  }
  private ashow?: { m?: AvatarTrainer; p: Promise<AvatarTrainer>; key: string };
  private aclip = '';

  /** A trainer on the turntable (the Profile's trainer picker), playing clip on a loop (its idle when ''). */
  trainer(id: string, x: number, y: number, w: number, h: number, clip = ''): boolean {
    for (const v of this.views.values()) v.root.visible = false;
    if (this.show?.m) this.show.m.root.visible = false;
    if (this.ashow?.m) this.ashow.m.root.visible = false;
    this.lastB = null;
    if (this.tshow?.id !== id) {
      this.tshow?.m?.dispose();
      const s: { id: string; m?: TrainerModel; p: Promise<TrainerModel> } = { id, p: TrainerModel.spawn(id) };
      s.p.then((m) => { if (this.tshow !== s) { m.dispose(); return; } s.m = m; this.world.add(m.root); this.tclip = '-'; }, () => {});
      this.tshow = s; this.spinT = -0.35;
    }
    this.frame(x, y, w, h);
    const m = this.tshow.m;
    if (!m) { this.view.render(); return false; }
    m.root.visible = true;
    if (clip !== this.tclip) { this.tclip = clip; m.play(clip || m.rest, false, 0.25); }
    const dt = dtS;
    this.spinT += dt;
    m.root.rotation.y = 0.3 + Math.sin(this.spinT * 0.5) * 0.45;
    m.update(dt);
    const H = m.height, fit = Math.max(H * 1.12, (H * 0.75) * (h / w));
    const dist = fit / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.place(new Vector3(0, H * 0.5, 0), dist, H * 0.55 + dist * 0.06);
    this.view.render();
    return true;
  }
}
