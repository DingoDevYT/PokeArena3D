import { Vector3 } from 'three/webgpu';

/* The sim works on a flat floor in pixels (x right, y "down" = toward the 2D camera). The 3D arena is that floor laid
   on the XZ plane, centred on the origin: sim x -> world +X, sim y -> world +Z, 40 px = 1 m. Heights the sim keeps in
   px (hover, hop and dodge arcs: e.z) map the same way onto +Y. */
export const PX = 40;
let cx = 0, cy = 0;
/** The origin the module-level wx / wz / sx / sy use: the arena of the battle on screen. Battle3D.attach() sets it from B.arena
 *  (and the team builder's Stage from its own); an arena build never does, since one builds in the background while another
 *  battle runs (bug-audit B20). */
export function setArenaOrigin(ar: { w: number; h: number }) { if (ar && ar.w > 0 && ar.h > 0) { cx = ar.w / 2; cy = ar.h / 2; } }
/** One arena's own sim px -> world m, whatever arena is on screen: what an arena build places its scenery with. */
export function arenaCoords(ar: { w: number; h: number }) {
  const ox = ar.w / 2, oy = ar.h / 2;
  return { wx: (x: number) => (x - ox) / PX, wz: (y: number) => (y - oy) / PX };
}
export const wx = (x: number) => (x - cx) / PX;
export const wz = (y: number) => (y - cy) / PX;
export const sx = (x: number) => x * PX + cx;
export const sy = (z: number) => z * PX + cy;
export const toWorld = (x: number, y: number, h = 0, out = new Vector3()) => out.set(wx(x), h, wz(y));
/** Yaw (rotation.y) that makes a +Z-facing model look along the sim direction (dx, dy). */
export const yawOf = (dx: number, dy: number) => Math.atan2(dx, dy);
/** Shots and beams ride 10 * SS px "up" the 2D screen in the sim (y - 20): their floor point is that much further down. */
export const SHOT_LIFT = 20, BEAM_LIFT = 16;
export const hex = (c?: string) => (c ? parseInt(c.replace('#', '').slice(0, 6), 16) : 0xffffff);
