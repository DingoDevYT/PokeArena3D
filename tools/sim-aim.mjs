// Crosshair convergence for the battle sim (appended by tools/import-sim.mjs after the terrain patches).
// A human's 3D crosshair names ONE point in the world: e.aimT { x, y } (sim px on the floor plane) and h (px above the floor
// datum), written by src/battle/battle3d.ts. Lasers, instant beams and shots leave the fire origin (bodyV mx / my / mouth:
// the mouth, or a cannon / hand from src/data/move-origins.json) and go straight through that point, so the beam lands
// exactly where the crosshair is. CPUs and remote players keep the old aim (aimX / aimY + auto pitch).
export const AIM_PATCHES = [
  ['aim helpers', 'function laserPitch(side, foe) {', `function fireOrigin(side) {
  const v = bodyV(side), e = side.ent;
  return typeof v.mx === 'number' ? { x: v.mx, y: v.my, h: v.mouth } : { x: e.x, y: e.y, h: v.mouth };
}
function aimAt(side) {
  const t = side.ent.aimT;
  if (!t || side.cpu || side.remote) return null;
  const o = fireOrigin(side), dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy);
  if (d < 6) return null;
  return { ang: Math.atan2(dy, dx), pitch: clamp(Math.atan2(t.h - o.h, d), -1.3, 1.3), d, o };
}
function laserPitch(side, foe) {`],
  ['aim laser pitch', "  if (typeof e.aimPitch === 'number') return clamp(e.aimPitch, -1, 1.2);",
    "  const at = aimAt(side); if (at) return at.pitch;\n  if (typeof e.aimPitch === 'number') return clamp(e.aimPitch, -1, 1.2);"],
  // the laser turns toward the line origin -> crosshair point; free-aim lasers also bend far less, so the end sits on the point
  ['aim laser yaw', '  b.ang += clamp(angDiff(Math.atan2(e.aimY, e.aimX), b.ang), -turn * dt, turn * dt);',
    '  const at = aimAt(side);\n  b.ang += clamp(angDiff(at ? at.ang : Math.atan2(e.aimY, e.aimX), b.ang), -turn * dt, turn * dt);\n  b.lagMul = at && L.mv > 0 ? 0.25 : 1;'],
  ['aim laser origin', '  b.x = e.x + ax * 10; b.y = e.y - 8 * SS + ay * 6;\n  let max = rayLen(b.x, b.y, ax, ay, L.len);',
    "  const fo = bodyV(side);\n  if (typeof fo.mx === 'number') { b.x = fo.mx; b.y = fo.my - 8 * SS; } else { b.x = e.x + ax * 10; b.y = e.y - 8 * SS + ay * 6; }\n  let max = rayLen(b.x, b.y, ax, ay, L.len);"],
  ['aim laser lag', 'lagK = b.laser.lag / TUNE.LASER.FLOW_SPEED;', 'lagK = b.laser.lag * (b.lagMul ?? 1) / TUNE.LASER.FLOW_SPEED;'],
  // shots leave the fire origin (a cannon, a hand, the mouth: bodyV mx / my) and head for the crosshair point
  ['aim shot origin', '          const a2 = ang + sp + (j - (fan - 1) / 2) * (bh.spread || 0.2);\n          B.proj.push({ side: side.idx, move, x: e.x + Math.cos(a2) * 14, y: e.y - 10 * SS + Math.sin(a2) * 8,',
    '          const at = aimAt(side), fo = fireOrigin(side), a2 = (at ? at.ang : ang) + sp + (j - (fan - 1) / 2) * (bh.spread || 0.2);\n          B.proj.push({ side: side.idx, move, x: fo.x + Math.cos(a2) * 4, y: fo.y - 10 * SS + Math.sin(a2) * 2,'],
  // shots fly a straight line from the origin's height through the crosshair point
  ['aim shot height', '  return { h, vh: clamp(((v.foot + v.top) / 2 - fe.z - h) / d, -1, 1.2) * w * spd };',
    '  const at = aimAt(side);\n  if (at) return { h: at.o.h, vh: Math.tan(at.pitch) * spd };\n  return { h, vh: clamp(((v.foot + v.top) / 2 - fe.z - h) / d, -1, 1.2) * w * spd };'],
];
