// 3D terrain for the sim: named string patches for PokeArena's battle.js (applied by tools/import-sim.mjs after its own list)
// and netsync.js. Arenas with ledges, plateaus and ramps carry `terrain` (corner heights on a grid over the box, baked by
// tools/make-arena.mjs; format in tools/lib/terrain.mjs). Flat arenas have none, and every patch below then behaves exactly
// as the original (groundAt is 0, nothing is ever a cliff).
//
// Rules: e.gz is the height of the ground a fighter stands on (it falls smoothly off a ledge), e.z stays its hover / hop /
// dodge lift above that. Every other height in the sim is px above height 0 (laser points, shot heights, bodyV). Walking,
// dashing, rolling, dodging and knockback can't go up a cliff face (a grid cell whose corners differ by more than
// TUNE.TERRAIN.CLIFF); ramps are cells gentle enough to walk. Shots, beams and lasers stop where they meet the ground; areas,
// traps, hazards and waves act at ground level; every hit test checks height (a fighter on a ledge above a shot is not hit).

const CORE = `// ---------- 3D terrain (tools/sim-terrain.mjs) ----------
// Terrain arenas (arena.terrain: corner heights in px on a square grid over the playable box, baked from the map's real
// geometry; tools/lib/terrain.mjs has the format) read their ground bilinearly (groundAt). A grid cell whose corners differ
// by more than TERRAIN.CLIFF is a cliff face (blockedAt): going up one is blocked, going down drops you. e.gz is the ground a
// fighter stands on; e.z stays its lift above it. Heights elsewhere (laser points, shots, bodyV) are px above height 0.
const TERR = new WeakMap();
function terr() {
  const t = B && B.arena && B.arena.terrain;
  if (!t) return null;
  let T = TERR.get(t);
  if (!T) {
    const bin = atob(t.h), hh = new Float32Array(t.nx * t.ny), cw = t.nx - 1, ch = t.ny - 1, steep = new Uint8Array(cw * ch), cellH = new Float32Array(cw * ch);
    for (let i = 0; i < hh.length; i++) hh[i] = t.base + bin.charCodeAt(i) * t.q;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const k = j * t.nx + i, a = hh[k], b = hh[k + 1], c = hh[k + t.nx], d = hh[k + t.nx + 1];
      steep[j * cw + i] = Math.max(a, b, c, d) - Math.min(a, b, c, d) > TUNE.TERRAIN.CLIFF ? 1 : 0;
      cellH[j * cw + i] = (a + b + c + d) / 4;
    }
    TERR.set(t, T = { t, hh, steep, cellH, cw, ch });
  }
  return T;
}
function groundAt(x, y) {
  const T = terr(); if (!T) return 0;
  const t = T.t, u = clamp((x - t.x0) / t.cell, 0, t.nx - 1.0001), v = clamp((y - t.y0) / t.cell, 0, t.ny - 1.0001), i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * t.nx + i, h = T.hh;
  return (h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fv) + (h[k + t.nx] * (1 - fu) + h[k + t.nx + 1] * fu) * fv;
}
// is (x, y) on a cliff face: too steep to stand on or to climb
function blockedAt(x, y) {
  const T = terr(); if (!T) return false;
  const t = T.t, i = clamp(Math.floor((x - t.x0) / t.cell), 0, T.cw - 1), j = clamp(Math.floor((y - t.y0) / t.cell), 0, T.ch - 1);
  return T.steep[j * T.cw + i] === 1;
}
// can feet standing at ground height gz go to (x, y)? level or lower ground always (lower: they drop), higher only up a walkable slope
function climbOK(x, y, gz) {
  const g = groundAt(x, y);
  return g <= gz + 1 || (g <= gz + TUNE.TERRAIN.CLIMB && !blockedAt(x, y));
}
// distance along a straight 3D ray (floor point x, y, height h, heading dx, dy, rising \`slope\` px per px) until it goes into
// the ground, or max. Without terrain the floor is height 0.
function terrainRay(x, y, h, dx, dy, slope, max) {
  if (!terr()) return slope < -1e-4 ? Math.min(max, h / -slope) : max;
  let pd = 0, pg = h - groundAt(x, y);
  if (pg < 0) return 0;
  for (let d = 6; ; d += 6) {
    const dd = Math.min(d, max), gap = h + slope * dd - groundAt(x + dx * dd, y + dy * dd);
    if (gap < 0) return pd + (dd - pd) * pg / (pg - gap);
    if (dd >= max) return max;
    pd = dd; pg = gap;
  }
}
// the vertical gap between two sides' bodies (0 when their heights overlap), px
function vGap(a, b) { const va = bodyV(a), vb = bodyV(b); return Math.max(0, vb.foot - va.top, va.foot - vb.top); }
// does something at height h, radius r (a shot, a blast) reach this side's body
function vTouch(side, h, r) { const v = bodyV(side); return h > v.foot - r && h < v.top + r; }
// clear line (terrain only) from this side's mouth to the middle of the foe's body
function losClear(side, foe) {
  if (!terr()) return true;
  const e = side.ent, fe = foe.ent, dx = fe.x - e.x, dy = fe.y - e.y, d = Math.hypot(dx, dy) || 1, v = bodyV(foe), h0 = bodyV(side).mouth, mid = (v.foot + v.top) / 2;
  return terrainRay(e.x, e.y, h0, dx / d, dy / d, (mid - h0) / d, d) >= d - 8;
}
// after a move from (ox, oy): take back the part that went up a cliff, sliding along it when only one axis is blocked. The
// body is the centre plus a ring of 8 feet at radius r: a foot that would climb blocks moving its way (within ~40 degrees),
// never along a wall or away from it.
const TERR_RING = Array.from({ length: 16 }, (_, i) => (i % 2 ? Math.sin : Math.cos)((i >> 1) * Math.PI / 4));
function terrainMove(e, ox, oy, r) {
  if (!terr() || (e.hidden > 0 && e.flying) || ox === undefined) return false;
  const gz = e.gz ?? groundAt(ox, oy);
  if (!climbOK(ox, oy, gz)) return false; // already somewhere it should not be (shoved in): let it walk out
  const ok = (x, y) => {
    if (!climbOK(x, y, gz)) return false;
    const mx = x - ox, my = y - oy, ml = Math.hypot(mx, my) || 1;
    for (let k = 0; k < 8; k++) { const c = TERR_RING[k * 2], s = TERR_RING[k * 2 + 1]; if ((c * mx + s * my) / ml > 0.75 && !climbOK(x + c * r, y + s * r, gz)) return false; }
    return true;
  };
  if (ok(e.x, e.y)) return false;
  if (ok(e.x, oy)) e.y = oy; else if (ok(ox, e.y)) e.x = ox; else { e.x = ox; e.y = oy; }
  return true;
}
// the ground under a fighter: feet stay on it walking up or down a ramp, fall off a ledge (and land with a thump), slide off a cliff face
function groundTick(e, dt) {
  if (!terr()) { e.gz = 0; return; }
  if (e.hidden > 0 && e.flying) return; // in the sky: it comes down wherever it lands
  let g = groundAt(e.x, e.y);
  if (e.gz !== undefined && e.gz <= g + 2 && blockedAt(e.x, e.y)) {
    const gx = groundAt(e.x + 6, e.y) - groundAt(e.x - 6, e.y), gy = groundAt(e.x, e.y + 6) - groundAt(e.x, e.y - 6), l = Math.hypot(gx, gy) || 1;
    e.x -= gx / l * TUNE.TERRAIN.SLIDE * dt; e.y -= gy / l * TUNE.TERRAIN.SLIDE * dt; g = groundAt(e.x, e.y);
  }
  if (e.gz === undefined || g >= e.gz - 0.5) { e.gz = g; e.gv = 0; }
  else if (!e.gv && e.gz - g < 4 + Math.hypot(e.vx || 0, e.vy || 0) * dt) e.gz = g; // walking down a slope
  else {
    e.gv = (e.gv || 0) + TUNE.TERRAIN.FALL_G * dt; e.gz = Math.max(g, e.gz - e.gv * dt);
    if (e.gz <= g) { if (e.gv > 320) { e.landT = B.time; shake(Math.min(5, e.gv / 150)); } e.gv = 0; }
  }
  if (climbOK(e.x, e.y, e.gz)) { e.okx = e.x; e.oky = e.y; }
}
// end of a sim frame: whatever shoved a fighter up into a cliff this frame (separation, a trap's pull, a swing's step) is undone
function terrainSettle() {
  if (!terr()) return;
  for (const s of B.sides) { const e = s.ent; if (!(e.hidden > 0 && e.flying) && e.okx !== undefined && !climbOK(e.x, e.y, e.gz ?? 0)) { e.x = e.okx; e.y = e.oky; } }
}
// a spawn on (or against) a cliff face moves to the nearest ground a fighter can stand on
function terrainSpawn(e) {
  if (!terr()) return;
  const free = (x, y) => !blockedAt(x, y) && [0, 1, 2, 3, 4, 5, 6, 7].every(k => !blockedAt(x + TERR_RING[k * 2] * 30, y + TERR_RING[k * 2 + 1] * 30));
  for (let r = 0; r < 600; r += 10) for (let a = 0; a < 6.283; a += r ? 10 / r : 7) {
    const x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r;
    if (free(x, y)) { e.x = x; e.y = y; e.gz = groundAt(x, y); e.gv = 0; e.okx = x; e.oky = y; return; }
  }
}
// where a shot leaves (the mouth) and how fast it climbs: level, or toward the middle of the foe's body (as it stands: a hop
// or dodge still beats it) when fired roughly at them, so a shot reaches a fighter on a ledge when nothing is in the way
function shotH(side, ang, spd) {
  const e = side.ent, foe = foeOf(side), fe = foe.ent, v = bodyV(foe), h = bodyV(side).mouth;
  const dx = fe.x - e.x, dy = fe.y - e.y, d = Math.max(40, Math.hypot(dx, dy)), w = clamp(1 - Math.abs(angDiff(Math.atan2(dy, dx), ang)) / 0.6, 0, 1);
  return { h, vh: clamp(((v.foot + v.top) / 2 - fe.z - h) / d, -1, 1.2) * w * spd };
}
// an instant beam (arch 'beam') leaves the mouth pitched like a laser and stops where it meets the ground
function beam3D(b, side, foe) {
  b.h0 = bodyV(side).mouth; b.pitch = laserPitch(side, foe);
  b.len = Math.min(b.len, terrainRay(b.x, b.y + 8 * SS, b.h0, Math.cos(b.ang), Math.sin(b.ang), Math.tan(b.pitch), b.len) + 2);
}
function lineTouch(b, foe) {
  const fe = foe.ent, ax = Math.cos(b.ang), ay = Math.sin(b.ang), px = fe.x - b.x, py = fe.y - 8 * SS - b.y, t = clamp(px * ax + py * ay, 0, b.len);
  return Math.hypot(px - ax * t, py - ay * t) < b.w / 2 + hurtRadius(foe) && vTouch(foe, b.h0 + Math.tan(b.pitch || 0) * t, b.w / 2);
}
// how far a wave rolls before the ground ahead rises over it (a ledge, a cliff): up a little slope, not up a wall
function waveLen(e, ang, len) {
  if (!terr()) return len;
  const c = Math.cos(ang), s = Math.sin(ang), top = (e.gz || 0) + TUNE.TERRAIN.WAVE_UP;
  for (let d = 10; d < len; d += 10) if (groundAt(e.x + c * d, e.y + s * d) > top) return Math.max(10, d - 10);
  return len;
}
// can a fighter walk straight from e to (x, y)? drops are fine, climbs only up walkable slope
function walkLine(e, x, y) {
  const dx = x - e.x, dy = y - e.y, n = Math.ceil(Math.hypot(dx, dy) / 10);
  let gz = e.gz || 0;
  for (let i = 1; i <= n; i++) { const px = e.x + dx * i / n, py = e.y + dy * i / n; if (!climbOK(px, py, gz)) return false; gz = groundAt(px, py); }
  return true;
}
// CPU route finding: steps (grid cells) to a goal cell over the cells a fighter can walk between (up gentle slopes, down
// anything), filled backwards from the goal. cellStep: can a fighter walk from cell a into its neighbour b?
const cellStep = (T, a, b) => T.cellH[b] <= T.cellH[a] + 2 || (!T.steep[b] && T.cellH[b] - T.cellH[a] <= 14);
const CELL_NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function cellDist(T, goal) {
  const cw = T.cw, ch = T.ch, D = new Int32Array(cw * ch).fill(-1), Q = new Int32Array(cw * ch);
  D[goal] = 0; Q[0] = goal; let qh = 0, qt = 1;
  while (qh < qt) {
    const b = Q[qh++], bi = b % cw, bj = (b / cw) | 0;
    for (const [di, dj] of CELL_NB) {
      const i = bi + di, j = bj + dj;
      if (i < 0 || j < 0 || i >= cw || j >= ch) continue;
      const a = j * cw + i;
      if (D[a] < 0 && cellStep(T, a, b)) { D[a] = D[b] + 1; Q[qt++] = a; }
    }
  }
  return D;
}
// the way to walk toward (gx, gy) when the straight line is cut by a cliff: down the distance field along real steps, toward
// the furthest of the next few cells that is still a straight walk away (no cutting a cliff's corner)
function pathDir(side, gx, gy, dt) {
  const T = terr(), t = T.t, cw = T.cw, ch = T.ch, ai = side.ai, e = side.ent;
  const cell = (x, y) => clamp(Math.floor((y - t.y0) / t.cell), 0, ch - 1) * cw + clamp(Math.floor((x - t.x0) / t.cell), 0, cw - 1);
  const mid = (c) => [t.x0 + ((c % cw) + 0.5) * t.cell, t.y0 + (((c / cw) | 0) + 0.5) * t.cell];
  const goal = cell(gx, gy);
  ai.pathT = (ai.pathT || 0) - dt;
  if (!ai.path || ai.path.T !== T || (ai.path.goal !== goal && ai.pathT <= 0)) { ai.pathT = 0.3; ai.path = { T, goal, D: cellDist(T, goal) }; }
  const D = ai.path.D; let c = cell(e.x, e.y), aim = -1;
  if (D[c] < 0) return null;
  for (let s = 0; s < 8; s++) {
    const ci = c % cw, cj = (c / cw) | 0; let best = -1;
    for (const [di, dj] of CELL_NB) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= cw || j >= ch) continue;
      const n = j * cw + i; if (D[n] >= 0 && D[n] < D[c] && cellStep(T, c, n) && (best < 0 || D[n] < D[best])) best = n;
    }
    if (best < 0) break;
    c = best;
    const [mx, my] = mid(c);
    if (s === 0 || walkLine(e, mx, my)) aim = c; else break;
  }
  if (aim < 0) return null;
  const [ax, ay] = mid(aim), dx = ax - e.x, dy = ay - e.y, l = Math.hypot(dx, dy);
  return l > 1 ? [dx / l, dy / l] : null;
}
// CPU movement on terrain: a foe it can't hit from here (a ledge between them) is walked to; when the straight way there is
// a cliff it takes the walkable route
function cpuRoute(side, ux, uy, k, dt) {
  if (!terr()) return [ux, uy, k];
  const e = side.ent, foe = foeOf(side), fe = foe.ent;
  if (!losClear(side, foe)) k = Math.max(k, Math.abs((fe.gz || 0) - (e.gz || 0)) > 40 ? 1 : 0.6);
  if (k <= 0.05 || walkLine(e, fe.x, fe.y)) return [ux, uy, k];
  const p = pathDir(side, fe.x, fe.y, dt);
  return p ? [p[0], p[1], Math.max(k, 0.7)] : [ux, uy, k];
}
// a CPU about to walk into a cliff turns along it instead (its strafe side first); one that makes no headway for a while
// (wedged in a cliff's corner) backs off and around for half a second
function steerClear(side, mx, my) {
  const e = side.ent, ai = side.ai, l = Math.hypot(mx, my);
  if (!terr() || l < 0.05 || (e.hidden > 0 && e.flying)) return [mx, my];
  const pr = ai.prog || (ai.prog = { x: e.x, y: e.y, t: B.time });
  if (e.act || e.laser || e.stun > 0 || e.dodge || e.dash || Math.hypot(e.x - pr.x, e.y - pr.y) > 16) { pr.x = e.x; pr.y = e.y; pr.t = B.time; }
  else if (B.time - pr.t > 0.6) { const a = Math.atan2(my, mx) + Math.PI * (0.6 + Math.random() * 0.8); ai.unstick = { x: Math.cos(a), y: Math.sin(a), until: B.time + 0.5 }; pr.t = B.time; }
  if (ai.unstick && ai.unstick.until > B.time) { mx = ai.unstick.x * l; my = ai.unstick.y * l; }
  const r = clamp(bodyRadius(spriteKey(activeMon(side))) * 0.5, 6, 34), gz = e.gz || 0, sg = ai.strafe || 1, a0 = Math.atan2(my, mx);
  // the whole body a step and two ahead, as terrainMove will test it: the centre and every foot on the leading side
  const clear = (c, s) => {
    for (const d of [14, 28]) {
      const x = e.x + c * d, y = e.y + s * d;
      if (!climbOK(x, y, gz)) return false;
      for (let k = 0; k < 8; k++) { const kc = TERR_RING[k * 2], ks = TERR_RING[k * 2 + 1]; if (kc * c + ks * s > 0.75 && !climbOK(x + kc * r, y + ks * r, gz)) return false; }
    }
    return true;
  };
  for (const da of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2, Math.PI]) {
    const a = a0 + da * sg, c = Math.cos(a), s = Math.sin(a);
    if (clear(c, s)) return [c * l, s * l];
  }
  return [0, 0];
}
// would this move reach the foe from here? (melee: the same height; shots and beams: a clear line; ground waves: the same level)
function cpuReach(side, mv) {
  if (!terr()) return true;
  const a = archetype(mv), foe = foeOf(side);
  if (a === 'melee' || a === 'dash' || a === 'lunge') return vGap(side, foe) < 24;
  if (a === 'projectile' || a === 'laser' || a === 'beam' || a === 'gust') return losClear(side, foe);
  if (a === 'wave' || a === 'area') return Math.abs((foe.ent.gz || 0) - (side.ent.gz || 0)) < 40;
  return true;
}
function clampToArena(x, y, pad = 0, e) {`;

export const TERRAIN_PATCHES = [
  ['terrain tune', 'const SS = TUNE.SPRITE_SCALE;', `const SS = TUNE.SPRITE_SCALE;
// 3D terrain (tools/sim-terrain.mjs): a grid cell is a cliff face when its corners differ by more than CLIFF px (0.5 m over
// 0.5 m); CLIMB: the most one step may rise; FALL_G: gravity off a ledge (px/s^2); SLIDE: px/s off a cliff face; AREA_V:
// an area reaches this fraction of its radius up or down; WAVE_UP: px a wave rolls uphill before a ledge stops it
TUNE.TERRAIN = { CLIFF: 20, CLIMB: 24, FALL_G: 1500, SLIDE: 260, AREA_V: 0.6, WAVE_UP: 40 };`],
  ['terrain core', 'function clampToArena(x, y, pad = 0, e) {', CORE],
  ['terrain ent', 'hurtT: 0, z: 0, enterT: 0 };', 'hurtT: 0, z: 0, enterT: 0, gz: groundAt(x, y), gv: 0 };'],
  ['terrain spawn', '  B.sides.forEach(s => sendOut(s, 0, true));', '  B.sides.forEach(s => terrainSpawn(s.ent));\n  B.sides.forEach(s => sendOut(s, 0, true));'],
  // movement: cliffs stop walking, rolls, dashes, dodges and knockback (Jarona's wall stop included); feet follow the ground
  ['terrain move', `  [e.x, e.y] = clampToArena(e.x, e.y, r * 0.6, e);
  if (e.dash?.wall && (Math.abs(px0 - e.x) > 0.5 || Math.abs(py0 - e.y) > 0.5)) e.dash.left = 0; // Jarona stops at walls`, `  [e.x, e.y] = clampToArena(e.x, e.y, r * 0.6, e);
  if (e.dash?.wall && (Math.abs(px0 - e.x) > 0.5 || Math.abs(py0 - e.y) > 0.5)) e.dash.left = 0; // Jarona stops at walls
  if (terrainMove(e, e.px, e.py, clamp(r * 0.5, 6, 34)) && e.dash?.wall) e.dash.left = 0; // 3D: and at cliffs`],
  ['terrain ground', '  // facing + anim\n  const moving = Math.hypot(vx, vy) > 5;', '  groundTick(e, dt);\n  // facing + anim\n  const moving = Math.hypot(vx, vy) > 5;'],
  ['terrain fainted', '  if (m.fainted) { e.vx = e.vy = 0; return; }', '  if (m.fainted) { e.vx = e.vy = 0; groundTick(e, dt); return; }'],
  ['terrain settle', '  B.rocks = B.rocks.filter(r => r.hp > 0);\n}', '  B.rocks = B.rocks.filter(r => r.hp > 0);\n  terrainSettle();\n}'],
  // bodies: the fallback guess (no 3D view drawing) stands on the ground too
  ['terrain bodyV', '  return { foot: e.z, top: e.z + r * 2.2, mouth: e.z + r * 1.4 };', '  const f = (e.gz || 0) + e.z;\n  return { foot: f, top: f + r * 2.2, mouth: f + r * 1.4 };'],
  // shots: they leave the mouth, climb toward the foe's body when fired at them, stop in the ground, and hit by height
  ['terrain shot fire', 'vol, home: bh.home || 0, pow });', 'vol, home: bh.home || 0, pow, ...shotH(side, a2, spd) });'],
  ['terrain shot home', '    if (p.home) { const sp = Math.hypot(p.vx, p.vy), a = Math.atan2(p.vy, p.vx), want = Math.atan2(fe.y - 10 * SS - p.y, fe.x - p.x), na = a + clamp(angDiff(want, a), -p.home * dt, p.home * dt); p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp; }',
    `    if (p.home) { const sp = Math.hypot(p.vx, p.vy), a = Math.atan2(p.vy, p.vx), want = Math.atan2(fe.y - 10 * SS - p.y, fe.x - p.x), na = a + clamp(angDiff(want, a), -p.home * dt, p.home * dt); p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp; }
    if (p.home && p.h !== undefined) { const sp = Math.hypot(p.vx, p.vy), v = bodyV(foe), want = clamp(((v.foot + v.top) / 2 - fe.z - p.h) / Math.max(30, Math.hypot(fe.x - p.x, fe.y - 10 * SS - p.y)), -1, 1.2) * sp; p.vh = (p.vh || 0) + clamp(want - (p.vh || 0), -p.home * sp * dt, p.home * sp * dt); }`],
  ['terrain shot move', '    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;\n    let done = p.t >= p.life || shotWall(p.x, p.y);',
    '    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.h !== undefined) p.h += (p.vh || 0) * dt;\n    let done = p.t >= p.life || shotWall(p.x, p.y) || (p.h !== undefined && p.h < groundAt(p.x, p.y + 10 * SS)); // 3D: into the ground, a ledge or a cliff'],
  ['terrain shot hit', '    if (!done && Math.hypot(p.x - fe.x, p.y - (fe.y - 10 * SS - fe.z)) < p.r + hurtRadius(foe) && canHit(foe)) {',
    '    if (!done && (p.h === undefined ? Math.hypot(p.x - fe.x, p.y - (fe.y - 10 * SS - fe.z)) < p.r + hurtRadius(foe) : Math.hypot(p.x - fe.x, p.y + 10 * SS - fe.y) < p.r + hurtRadius(foe) && vTouch(foe, p.h, p.r + 16)) && canHit(foe)) {'],
  ['terrain shot blast', '      if (p.move.fx?.explosionRange) explodeAt(side, p.move, p.x, p.y, p.move.fx.explosionRange * TUNE.TILE * 1.2);\n      else hitFoe(',
    '      if (p.move.fx?.explosionRange) explodeAt(side, p.move, p.x, p.y, p.move.fx.explosionRange * TUNE.TILE * 1.2, { h: p.h });\n      else hitFoe('],
  ['terrain shot end blast', '    if (done) { p.dead = true; if (p.move.fx?.explosionRange) explodeAt(side, p.move, p.x, p.y, p.move.fx.explosionRange * TUNE.TILE * 1.2); else burst(',
    '    if (done) { p.dead = true; if (p.move.fx?.explosionRange) explodeAt(side, p.move, p.x, p.y, p.move.fx.explosionRange * TUNE.TILE * 1.2, { h: p.h }); else burst('],
  // blasts (lobs, strikes, Fly's landing, exploding shots) happen at a height: the ground where they land, or the shot's
  ['terrain blast', '  if (Math.hypot(fe.x - x, fe.y - y) < r + hurtRadius(foe)) hitFoe(side, move, { x: fe.x, y: fe.y, ox: x, oy: y }, opts);',
    '  if (Math.hypot(fe.x - x, fe.y - y) < r + hurtRadius(foe) && vTouch(foe, opts && opts.h !== undefined ? opts.h : groundAt(x, y), r * 0.7 + 10)) hitFoe(side, move, { x: fe.x, y: fe.y, ox: x, oy: y }, opts);'],
  // instant beams: pitched like a laser, cut by the ground, hit by height
  ['terrain beam fire', '      B.beams.push({ side: side.idx, move, x: e.x + ax * 10, y: e.y - 8 * SS + ay * 6, ang, len, w: (bh.w || 14) * sc * (move.basePower >= 120 ? 1.5 : 1), t: 0, dur: 0.35, hit: false });',
    '      B.beams.push({ side: side.idx, move, x: e.x + ax * 10, y: e.y - 8 * SS + ay * 6, ang, len, w: (bh.w || 14) * sc * (move.basePower >= 120 ? 1.5 : 1), t: 0, dur: 0.35, hit: false });\n      beam3D(B.beams[B.beams.length - 1], side, foe);'],
  ['terrain beam hit', '    if (!b.hit && b.t < b.dur * 0.7 && segDist(fe.x, fe.y - 10 * SS - fe.z, b.x, b.y, b.ang, b.len) < b.w / 2 + hurtRadius(foe) && canHit(foe)) {',
    '    if (!b.hit && b.t < b.dur * 0.7 && (b.h0 === undefined ? segDist(fe.x, fe.y - 10 * SS - fe.z, b.x, b.y, b.ang, b.len) < b.w / 2 + hurtRadius(foe) : lineTouch(b, foe)) && canHit(foe)) {'],
  // lasers (their 3D points come from the 'laser 3D' patches): each part ends where it meets the ground, a ledge or a cliff
  ['terrain laser flow', '    if (dh < 0 && p.h + dh < 0) { sl *= p.h / -dh; ang.push(a); pts.push({ x: p.x + Math.cos(a) * sl, y: p.y + Math.sin(a) * sl, h: 0 }); break; }',
    `    const qx = p.x + Math.cos(a) * sl, qy = p.y + Math.sin(a) * sl, qg = groundAt(qx, qy + 8 * SS);
    if (p.h + dh < qg) { const pg = p.h - groundAt(p.x, p.y + 8 * SS), k = pg > 0 ? clamp(pg / (pg - (p.h + dh - qg)), 0, 1) : 0; sl *= k; ang.push(a); pts.push({ x: p.x + Math.cos(a) * sl, y: p.y + Math.sin(a) * sl, h: p.h + dh * k }); break; }`],
  ['terrain laser reach', '  if (b.pitch < -0.01) max = Math.min(max, b.h0 / Math.tan(-b.pitch) + 4); // aimed down: it ends on the floor',
    '  max = Math.min(max, terrainRay(b.x, b.y + 8 * SS, b.h0, ax, ay, Math.tan(b.pitch || 0), max) + 4); // ends where it meets the floor, a ledge or a cliff'],
  ['terrain laser end', 'const ex = b.x + ax * b.len, ey = b.y + ay * b.len, eh = (b.h0 ?? 0) + Math.tan(b.pitch || 0) * b.len;',
    'const ex = b.x + ax * b.len, ey = b.y + ay * b.len, eh = (b.h0 ?? 0) + Math.tan(b.pitch || 0) * b.len - groundAt(ex, ey + 8 * SS);'],
  // melee and body contact: only at about the same height
  ['terrain melee', '    if (!inFront) return;\n    if (d < reach + hr) {', '    if (!inFront || vGap(side, foe) > 20 + reach * 0.3) return; // 3D: above or below the swing\n    if (d < reach + hr) {'],
  ['terrain dash', '    if ((d.roll ? d.hitCd <= 0 : !d.hit) && Math.hypot(fe.x - e.x, fe.y - e.y) < bodyRadius(spriteKey(m)) + hurtRadius(foe) + (d.reach || 4)) {',
    '    if ((d.roll ? d.hitCd <= 0 : !d.hit) && Math.hypot(fe.x - e.x, fe.y - e.y) < bodyRadius(spriteKey(m)) + hurtRadius(foe) + (d.reach || 4) && vGap(side, foe) < 24) {'],
  // ground-level effects
  ['terrain area', '    if (!a.hit && d < cur + hurtRadius(foe)) {', '    if (a.h === undefined) a.h = groundAt(a.x, a.y);\n    if (!a.hit && d < cur + hurtRadius(foe) && Math.abs((fe.gz || 0) - a.h) < Math.max(28, a.r * TUNE.TERRAIN.AREA_V)) {'],
  ['terrain gust', '    if (!inCone || foe.ent.hidden > 0) continue;', '    if (!inCone || foe.ent.hidden > 0 || Math.abs((fe.gz || 0) - (e.gz || 0)) > 60) continue;'],
  ['terrain trap', '    if (fm.fainted || fe.hidden > 0 || (t.ground && !grounded(fm)) || !inTrap(t, fe)) { t.inside = false; continue; }',
    '    if (fm.fainted || fe.hidden > 0 || (t.ground && !grounded(fm)) || !inTrap(t, fe) || Math.abs((fe.gz || 0) - (t.gh ??= groundAt(t.x, t.y))) > 40) { t.inside = false; continue; }'],
  ['terrain hazard', '      if (Math.hypot(h.x - e.x, h.y - e.y) > h.r + 4 || h.cd > 0) continue;', '      if (Math.hypot(h.x - e.x, h.y - e.y) > h.r + 4 || h.cd > 0 || Math.abs((e.gz || 0) - (h.gh ??= groundAt(h.x, h.y))) > 30) continue;'],
  ['terrain wave fire', 'len: bh.len || 260, spd: bh.spd || 460,', 'len: waveLen(e, ang, bh.len || 260), h: e.gz || 0, spd: bh.spd || 460,'],
  ['terrain wave hit', '    if (w.hit || along < arc - 34 - hr || along > arc + hr || perp > w.w / 2 + hr || !canHit(foe)) continue;',
    '    if (w.hit || along < arc - 34 - hr || along > arc + hr || perp > w.w / 2 + hr || (fe.gz || 0) - (w.h || 0) > TUNE.TERRAIN.WAVE_UP || !canHit(foe)) continue;'],
  // CPU: walk to a foe it can't reach (up the ramp, not into the cliff), steer along cliffs, don't fire into the rock
  ['terrain cpu route', `    const want = ai.wantDist, k = clamp((d - want) / 60, -1, 1);
    mx = dx / d * k + (-dy / d) * ai.strafe * T.strafe * 0.7;
    my = dy / d * k + (dx / d) * ai.strafe * T.strafe * 0.7;`, `    const want = ai.wantDist, [ux, uy, k] = cpuRoute(side, dx / d, dy / d, clamp((d - want) / 60, -1, 1), dt);
    mx = ux * k + (-uy) * ai.strafe * T.strafe * 0.7;
    my = uy * k + ux * ai.strafe * T.strafe * 0.7;`],
  ['terrain cpu steer', '  if (I.dodge) return;\n  I.mx = mx; I.my = my; ai.faceMove = !mv;', '  [mx, my] = steerClear(side, mx, my);\n  if (I.dodge) return;\n  I.mx = mx; I.my = my; ai.faceMove = !mv;'],
  ['terrain cpu fire', '  if (mv && canUse(side, ai.moveSlot) && d < effRange(mv) + 10 && Math.random() < 0.6 + T.iq * 0.4) I.use = ai.moveSlot;',
    '  if (mv && canUse(side, ai.moveSlot) && d < effRange(mv) + 10 && cpuReach(side, mv) && Math.random() < 0.6 + T.iq * 0.4) I.use = ai.moveSlot;'],
  ['terrain cpu chance', "if (canUse(side, i) && m.moves[i].category !== 'Status' && d < effRange(m.moves[i]) && Math.random() < T.iq * 0.25) { I.use = i; break; }",
    "if (canUse(side, i) && m.moves[i].category !== 'Status' && d < effRange(m.moves[i]) && cpuReach(side, m.moves[i]) && Math.random() < T.iq * 0.25) { I.use = i; break; }"],
];

// netsync.js (online guest): its own guess of where it walks stops at cliffs too (the host still has the last word), and
// shots keep climbing between snapshots
export const NETSYNC_PATCHES = [
  ['terrain guest walk', `        if (pv) { // our own input moves us at once; the correction toward the host's answer is gentle
          e._tx += pv.x * dt; e._ty += pv.y * dt; e.x += pv.x * dt; e.y += pv.y * dt;`, `        if (pv) { // our own input moves us at once; the correction toward the host's answer is gentle
          const ox = e._tx, oy = e._ty, ex = e.x, ey = e.y;
          e._tx += pv.x * dt; e._ty += pv.y * dt; e.x += pv.x * dt; e.y += pv.y * dt;
          if (terr() && !climbOK(e._tx, e._ty, e.gz || 0)) { e._tx = ox; e._ty = oy; e.x = ex; e.y = ey; } // 3D terrain: not up a cliff`],
  ['terrain guest shots', '      for (const p of B.proj) { p.x += p.vx * dt; p.y += p.vy * dt; p.t += dt; }', '      for (const p of B.proj) { p.x += p.vx * dt; p.y += p.vy * dt; p.t += dt; if (p.h !== undefined) p.h += (p.vh || 0) * dt; }'],
];
