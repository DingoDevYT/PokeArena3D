// Ground height for the sim's terrain arenas (arenas with ledges, plateaus and ramps). Used by tools/make-arena.mjs.
//
// Data (arena.terrain, in src/data/arenas.json -> window.ARENAS): heights at the corners of a square grid over the playable
// box, in sim px (40 px = 1 m), quantized to bytes and base64'd:
//   { x0, y0, cell, nx, ny, base, q, h }   height of corner (i, j) at sim point (x0 + i * cell, y0 + j * cell) = base + byte * q
// The sim (public/sim/battle.js groundAt / blockedAt, patched in by tools/import-sim.mjs) interpolates it bilinearly and treats a
// grid cell whose corners differ by more than TUNE.TERRAIN.CLIFF as a cliff face: walkable down (you drop off), never up.
// Flat arenas have no `terrain` at all.
import { readSoup } from './mapgeo.mjs';

export const CELL_M = 0.5, PX = 40;

/** Grid corners over the box (half sizes hx, hz in metres, centred on the origin), as arena metres. */
export function grid(hx, hz, cell = CELL_M) {
  const nx = Math.round((hx * 2) / cell) + 1, ny = Math.round((hz * 2) / cell) + 1;
  return { nx, ny, cell, at: (i, j) => [-hx + i * cell, -hz + j * cell] };
}

/** Quantize heights (metres, row-major ny x nx) into the arena's terrain record. W, H, wall: the arena in px. */
export function encode(hm, g, ar) {
  const q = 2, px = Array.from(hm, (v) => Math.round(v * PX));
  const lo = Math.min(...px), base = Math.floor(lo / q) * q;
  const bytes = Buffer.alloc(px.length);
  for (let k = 0; k < px.length; k++) bytes[k] = Math.max(0, Math.min(255, Math.round((px[k] - base) / q)));
  if (Math.max(...px) - base > 255 * q) throw new Error('terrain: height range over ' + (255 * q) / PX + ' m');
  return { x0: ar.wall, y0: ar.wall, cell: g.cell * PX, nx: g.nx, ny: g.ny, base, q, h: bytes.toString('base64') };
}

/** True when every height is 0: such an arena stays flat (no terrain record). */
export const isFlat = (hm) => hm.every((v) => Math.abs(v) < 0.01);

/** Ground height (metres) at every grid corner, from a built map GLB: the topmost surface of the `map` node under each
 *  corner (props excluded), ignoring anything above `ceil` metres. A corner nothing covers (a hole in the rip, under a
 *  removed column) reads as the underlay, 0. */
export async function bakeGlb(file, g, ceil = 8) {
  const { prims } = await readSoup(file, false);
  const hm = new Float32Array(g.nx * g.ny).fill(-1e9), X0 = g.at(0, 0)[0], Z0 = g.at(0, 0)[1], C = g.cell;
  for (const pr of prims) {
    if (pr.name !== 'map') continue;
    const P = (i) => [pr.pos[i * 3], pr.pos[i * 3 + 1], pr.pos[i * 3 + 2]];
    for (let t = 0; t < pr.idx.length / 3; t++) {
      const a = P(pr.idx[t * 3]), b = P(pr.idx[t * 3 + 1]), c = P(pr.idx[t * 3 + 2]);
      if (Math.min(a[1], b[1], c[1]) > ceil) continue;
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-10) continue;                                   // vertical: walls show as the edge of what they bound
      const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - X0) / C - 1e-6)), i1 = Math.min(g.nx - 1, Math.floor((Math.max(a[0], b[0], c[0]) - X0) / C + 1e-6));
      const j0 = Math.max(0, Math.ceil((Math.min(a[2], b[2], c[2]) - Z0) / C - 1e-6)), j1 = Math.min(g.ny - 1, Math.floor((Math.max(a[2], b[2], c[2]) - Z0) / C + 1e-6));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + i * C, z = Z0 + j * C;
        const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, l3 = 1 - l1 - l2;
        if (l1 < -1e-5 || l2 < -1e-5 || l3 < -1e-5) continue;
        const y = l1 * a[1] + l2 * b[1] + l3 * c[1];
        if (y <= ceil && y > hm[j * g.nx + i]) hm[j * g.nx + i] = y;
      }
    }
  }
  for (let k = 0; k < hm.length; k++) if (hm[k] < -1e8) hm[k] = 0;
  return hm;
}

/** Heights from a function of arena metres (procedural arenas). */
export function sample(g, fn) {
  const hm = new Float32Array(g.nx * g.ny);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) { const [x, z] = g.at(i, j); hm[j * g.nx + i] = fn(x, z); }
  return hm;
}

/** A text picture of a height grid (one char per 2 cells, '#' cliff cells), for checking a layout by eye. */
export function ascii(hm, g, cliffM = 0.5) {
  const ch = ' .:-=+*%@#'; let out = '';
  for (let j = 0; j < g.ny - 1; j += 2) {
    let row = '';
    for (let i = 0; i < g.nx - 1; i += 2) {
      const k = j * g.nx + i, c = [hm[k], hm[k + 1], hm[k + g.nx], hm[k + g.nx + 1]];
      row += Math.max(...c) - Math.min(...c) > cliffM ? '#' : ch[Math.max(0, Math.min(8, Math.round(hm[k] / 0.35)))];
    }
    out += row + '\n';
  }
  return out;
}
