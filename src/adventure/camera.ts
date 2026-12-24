import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import * as M from './map';

/* The explore rig (docs/adventure/06 C7, at slice scale): one camera orbiting the walker at 7 m (3.5-10 m by the wheel or the
   D-pad), FOV 55, pitch between -0.35 and 1.1 rad. Mouse look while the cursor is captured, the right stick, or Q / E and the
   arrow keys; with no look input for a while it eases round behind the way the walker is going. The boom never goes into the
   ground. A talk shot (13 §2.8's two-shot, simplified) frames the walker and whoever they talk to over the shoulder. */

export class FollowCam {
  readonly cam = new PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 900);
  yaw = Math.PI;    // the camera looks along (sin yaw, cos yaw)
  pitch = 0.32;
  dist = 7;
  private wantDist = 7;
  private idle = 0;
  private target = new Vector3();
  private shot: { a: Vector3; b: Vector3; k: number } | null = null;
  private shotK = 0;
  private tmp = new Vector3();
  private look = new Vector3();

  /** look input this frame: radians to add (mouse), and stick / key rates (rad/s) */
  input(dx: number, dy: number, sx: number, sy: number, zoom: number, dt: number) {
    this.yaw -= dx + sx * dt; this.pitch += dy + sy * dt;
    this.pitch = Math.min(1.1, Math.max(-0.35, this.pitch));
    if (zoom) this.wantDist = Math.min(10, Math.max(3.5, this.wantDist + zoom * 0.6));
    if (dx || dy || sx || sy) this.idle = 0;
  }
  /** snap behind a facing (a warp, the start) */
  behind(yaw: number) { this.yaw = yaw; this.idle = 0; }
  /** frame two points over the first one's shoulder (a talk); null hands back to the explore rig */
  talk(a: Vector3 | null, b?: Vector3) { this.shot = a && b ? { a: a.clone(), b: b.clone(), k: 0 } : null; this.fixed = null; }
  /** a set shot: the lens at pos looking at target (a Pokemon in the pen, low to the ground) */
  frame(pos: Vector3, target: Vector3) { this.fixed = { pos: pos.clone(), look: target.clone() }; this.shot = { a: pos.clone(), b: target.clone(), k: 0 }; }
  private fixed: { pos: Vector3; look: Vector3 } | null = null;

  update(dt: number, px: number, py: number, pz: number, moveYaw: number | null) {
    this.idle += dt;
    // auto-follow: 1.5 s after the last look, while moving, the camera swings behind the walker's heading
    if (moveYaw !== null && this.idle > 1.5) {
      let d = moveYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < 2.6) this.yaw += d * Math.min(1, dt * 0.9);
    }
    this.dist += (this.wantDist - this.dist) * Math.min(1, dt * 8);
    this.target.lerp(this.tmp.set(px, py + 1.75, pz), this.target.lengthSq() ? Math.min(1, dt * 12) : 1);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const c = this.cam, T = this.target;
    let x = T.x - Math.sin(this.yaw) * cp * this.dist, y = T.y + sp * this.dist, z = T.z - Math.cos(this.yaw) * cp * this.dist;
    // the boom stays above the ground (and pulls in over a hill behind the walker)
    const g = M.heightAt(x, z) + 0.6;
    if (y < g) y = g;
    this.shotK += ((this.shot ? 1 : 0) - this.shotK) * Math.min(1, dt * 4);
    if (this.fixed && this.shot && this.shotK > 0.001) {
      const k = this.shotK * this.shotK * (3 - 2 * this.shotK), F = this.fixed;
      x += (F.pos.x - x) * k; y += (F.pos.y - y) * k; z += (F.pos.z - z) * k;
      this.look.set(T.x, T.y, T.z).lerp(F.look, k);
    } else if (this.shot && this.shotK > 0.001) {
      const { a, b } = this.shot, k = this.shotK * this.shotK * (3 - 2 * this.shotK);
      // over the walker's shoulder toward the speaker: 3.6 m behind, 1.2 m aside, eye height
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      const sx = a.x - ux * 3.6 + uz * 1.3, sz = a.z - uz * 3.6 - ux * 1.3, sy = a.y + 1.95;
      x += (sx - x) * k; y += (Math.max(sy, M.heightAt(sx, sz) + 0.6) - y) * k; z += (sz - z) * k;
      this.look.set(T.x, T.y, T.z).lerp(this.tmp.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 1.5, (a.z + b.z) / 2), k);
    } else this.look.copy(T);
    c.position.set(x, y, z);
    c.lookAt(this.look);
    const asp = innerWidth / Math.max(1, innerHeight);
    if (Math.abs(c.aspect - asp) > 1e-4) { c.aspect = asp; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  /** camera-relative move: stick (mx, my), screen up = away from the camera */
  moveVec(mx: number, my: number) {
    // forward (sin yaw, cos yaw); right (-cos yaw, sin yaw)
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    return { x: fx * -my - fz * mx, z: fz * -my + fx * mx };
  }
}
