/* The adventure's own sim arenas, as data, with no imports (tools/adv-balance.mjs type-strips this file into the sim's vm and fights the
   gym trainers and the keeper on the arena the game uses). arena-barn.ts draws them. */

const PX = 40, CX = 1360, CY = 1040;
const at = (x: number, z: number) => ({ x: CX + x * PX, y: CY + z * PX });
/** 05 §2.3's shared layout's loft shelves: 1.2 m timber shelves along the court's north and south edges, 3 m deep, two hay ramps up
 *  each (4 m long, 3.4 m wide), point-symmetric (tools/make-arena.mjs's terrainOf, as the crater's rim): metres, arena frame */
export const SHELF = { h: 1.2, depth: 3, ramps: [[-15.5, -12.1], [16.6, 20]] as [number, number][], rampLen: 4 };
export function shelfHeight(x: number, z: number) {
  const half = (x: number, z: number) => {
    const edge = -22 + SHELF.depth;
    if (z <= edge) return SHELF.h;
    for (const [x0, x1] of SHELF.ramps) if (x > x0 && x < x1 && z < edge + SHELF.rampLen) return SHELF.h * (1 - (z - edge) / SHELF.rampLen);
    return 0;
  };
  return Math.max(0, half(x, z), half(-x, -z));
}
/** signed distance (m) to the shelves and their ramps (the floor's shading reads it) */
export function sdShelf(x: number, z: number) {
  const box = (px: number, pz: number, hx: number, hz: number) => { const qx = Math.abs(px) - hx, qz = Math.abs(pz) - hz; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); };
  const one = (x: number, z: number) => {
    const edge = -22 + SHELF.depth;
    let d = z - edge;
    for (const [x0, x1] of SHELF.ramps) d = Math.min(d, box(x - (x0 + x1) / 2, z - (edge + SHELF.rampLen / 2 - 0.5), (x1 - x0) / 2, SHELF.rampLen / 2 + 0.5));
    return d;
  };
  return Math.min(one(x, z), one(-x, -z));
}
/** the sim's terrain record for the shelves (tools/lib/terrain.mjs's format: heights at the corners of a 0.5 m grid over the box, in
 *  px, quantised by 2 px into base64 bytes); the sim reads it as it reads the shore's and the crater's (groundAt, blockedAt) */
let TERRAIN: unknown = null;
function shelfTerrain() {
  if (TERRAIN) return TERRAIN;
  const HX = 30, HZ = 22, cell = 0.5, nx = Math.round((HX * 2) / cell) + 1, ny = Math.round((HZ * 2) / cell) + 1, q = 2;
  let s = '';
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) s += String.fromCharCode(Math.max(0, Math.min(255, Math.round(Math.round(shelfHeight(-HX + i * cell, -HZ + j * cell) * PX) / q))));
  TERRAIN = { x0: 160, y0: 160, cell: cell * PX, nx, ny, base: 0, q, h: btoa(s) };
  return TERRAIN;
}
/** the sim arena for a G02 ground (05 §2.3, `g02`, the hall theme): flat; 6 lamp posts, 4 stall counters (4 m log chains), 4 crates,
 *  2 culvert pools, all point-symmetric. 'k' the keeper's (Lamps low: 8 curtains, the sim's tall grass, to vanish behind), 'w' the
 *  walker's (Lamps up: 3 curtains). The fog and the light are arena-hall.ts's (they are no sim matter) */
export function hallArena(ground: 'k' | 'w') {
  const sym = <T,>(f: (x: number, z: number) => T[]) => (x: number, z: number) => (x === 0 && z === 0 ? f(x, z) : [...f(x, z), ...f(-x, -z)]);
  const fixed = 1e9;
  const solid = sym((x, z) => [{ kind: 'rock', ...at(x, z), r: 0.35 * PX, hp: fixed, prop: 'lamppost' }]);
  const crate = sym((x, z) => [{ kind: 'rock', ...at(x, z), r: 0.6 * PX, prop: 'crate' }]);
  const pool = sym((x, z) => [{ kind: 'puddle', ...at(x, z), r: 2.4 * PX, prop: 'pond' }]);
  const grass = (r: number) => sym((x, z) => [{ kind: 'grass', ...at(x, z), r: r * PX }]);
  let n = 0;
  // a counter: a chain of small unbreakable colliders along a line (tools/make-arena.mjs's log), 4 m long
  const counter = sym((x, z) => {
    const len = 4, ang = Math.abs(x) > 12 ? Math.PI / 2 : 0, k = Math.round(len / 0.85), id = `counter${n++}`;
    return Array.from({ length: k }, (_, i) => { const t = (i / (k - 1) - 0.5) * len; return { kind: 'rock', ...at(x + Math.cos(ang) * t, z + Math.sin(ang) * t), r: 18, hp: fixed, prop: 'counter', log: id, len, ang }; });
  });
  const shared = [
    ...solid(-12, -12), ...solid(-12, 12), ...solid(0, -16),
    // (the end counters stand off the spawns' lane: across it at z 1-5 they held a fighter that walked straight at its foe)
    ...counter(-6, -7), ...counter(-17, 9.5),
    ...crate(-7, 12), ...crate(-19, -7),
    ...pool(-15, 17.5),
  ];
  const low = [...grass(2.6)(-24, -12), ...grass(2.6)(-24, 12), ...grass(2.3)(-8, 0), ...grass(2.2)(-3, -11)];
  const up = [...grass(2.6)(0, 0), ...grass(2.3)(-24, 12)];
  return {
    id: ground === 'k' ? 'g02.k' : 'g02.w', name: 'Market Hall', desc: ground === 'k' ? 'Keeper\u2019s ground: Lamps low' : 'Walker\u2019s ground: Lamps up',
    w: 2720, h: 2080, wall: 160, spawns: [[480, 1040], [2240, 1040]], weather: '',
    obstacles: [...shared, ...(ground === 'k' ? low : up)],
  };
}
/** the sim arena for a G01 ground: 'k' the keeper's (Swept), 'w' the walker's (Stacked); both with the shared layout and the shelves */
export function barnArena(ground: 'k' | 'w') {
  const rock = (x: number, z: number, r: number, prop: string, hp?: number) => ({ kind: 'rock', ...at(x, z), r: r * PX, prop, ...(hp ? { hp } : {}) });
  const grass = (x: number, z: number, r: number) => ({ kind: 'grass', ...at(x, z), r: r * PX });
  const fixed = 1e9;
  const shared = [
    rock(0, 0, 1.4, 'stone', fixed),
    rock(-12, -8, 0.45, 'post', fixed), rock(12, 8, 0.45, 'post', fixed), rock(-12, 8, 0.45, 'post', fixed), rock(12, -8, 0.45, 'post', fixed),
    rock(-6, -15.5, 0.9, 'trough', fixed), rock(6, 15.5, 0.9, 'trough', fixed),
  ];
  const swept = [rock(-8, 5.5, 0.95, 'bale'), rock(8, -5.5, 0.95, 'bale'), grass(-18, -12, 2.6), grass(18, 12, 2.6), grass(-19, 12.5, 2.3), grass(19, -12.5, 2.3)];
  const stacked = [rock(-6, 4.5, 0.95, 'bale'), rock(6, -4.5, 0.95, 'bale'), rock(-15, -3, 0.95, 'bale'), rock(15, 3, 0.95, 'bale'), rock(-9, 13, 0.95, 'bale'), rock(9, -13, 0.95, 'bale'),
    rock(-3, -11, 0.95, 'bale'), rock(3, 11, 0.95, 'bale'), grass(-19, 12.5, 2.3), grass(19, -12.5, 2.3)];
  return {
    id: ground === 'k' ? 'g01.k' : 'g01.w', name: 'Threshing Barn', desc: ground === 'k' ? 'Keeper\u2019s ground: Swept' : 'Walker\u2019s ground: Stacked',
    w: 2720, h: 2080, wall: 160, spawns: [[480, 1040], [2240, 1040]], weather: '',
    obstacles: [...shared, ...(ground === 'k' ? swept : stacked)],
    terrain: shelfTerrain(),
  };
}
