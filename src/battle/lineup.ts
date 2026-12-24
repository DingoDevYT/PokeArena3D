import type { Renderer } from '../engine/renderer';
import { disposeModel, spawnModel, type Model } from '../engine/models';
import { Portrait } from './portrait';

/* The battle setup's team tiles: each Pokemon of both teams as a live head-cam (portrait.ts's shot, idling and blinking on
   its type's pastel), drawn straight onto the 3D canvas under tiles the overlay leaves clear. Models load on first ask and
   stay cached while the menu shows them; ones not drawn for a while are let go. */
type Slot = { m?: Model; p: Promise<Model>; t: number; used: number; failed?: number };
/** a model that failed to load is asked again after this long, not on the next frame (bug-audit B18: one request a frame) */
const RETRY_MS = 15000;

export class Lineup {
  private cam = new Portrait();
  private slots = new Map<string, Slot>();

  constructor(private R: Renderer) {}

  /** Draw species id's head-cam in the CSS-px rect. False while its model is still loading (the caller shows its 2D art). */
  draw(id: string, type: string, x: number, y: number, w: number, h: number, radius: number, mirror = false): boolean {
    const now = performance.now();
    let s = this.slots.get(id);
    if (s?.failed !== undefined && now - s.failed > RETRY_MS) { this.slots.delete(id); s = undefined; }
    if (!s) {
      const ns: Slot = { p: spawnModel(id), t: now, used: now };
      ns.p.then((m) => { ns.m = m; m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0); }, (e) => { if (ns.failed === undefined) console.warn('model', id, e); ns.failed = performance.now(); });
      this.slots.set(id, (s = ns));
      this.evict(now);
    }
    s.used = now;
    const m = s.m;
    if (!m) return false;
    // one animation step per frame, however many tiles show this species (a mirror match draws it twice)
    const dt = Math.min(0.1, (now - s.t) / 1000);
    if (dt > 0.004) { s.t = now; m.anim.update(dt); m.eyes.update(dt); }
    return this.cam.still(this.R, m, { x, y, w, h }, type, radius, dt, mirror);
  }

  /** forget models no tile has asked for in 20 s, so a long menu session doesn't hold every species ever shown (freed with
   *  their materials and textures: stopping the animation alone left the GPU textures of every team browsed past) */
  private evict(now: number) {
    for (const [id, s] of this.slots) if (now - s.used > 20000 && (s.m || s.failed !== undefined)) { if (s.m) disposeModel(s.m); this.slots.delete(id); }
  }
}
