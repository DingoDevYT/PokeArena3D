import { PX } from '../game/coords';

/* Ground height of terrain arenas for the 3D side, in metres. arena.terrain (tools/lib/terrain.mjs has the format, the sim's
   rules are in tools/sim-terrain.mjs) holds corner heights in sim px on a 0.5 m grid over the playable box; this reads it
   exactly as the sim's groundAt does (bilinear, clamped to the grid's edge outside it). Flat arenas have no terrain: 0. */
const decoded = new WeakMap<object, Float32Array>();
type Fn = (x: number, z: number) => number;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Height (m) at world (x, z) for an arena's terrain, or null when the arena is flat. Usable before the battle starts. */
export function terrainFn(ar: any): Fn | null {
  const t = ar?.terrain;
  if (!t) return null;
  let h = decoded.get(t);
  if (!h) {
    const bin = atob(t.h);
    h = new Float32Array(t.nx * t.ny);
    for (let i = 0; i < h.length; i++) h[i] = (t.base + bin.charCodeAt(i) * t.q) / PX;
    decoded.set(t, h);
  }
  const hh = h, ox = ar.w / 2 - t.x0, oy = ar.h / 2 - t.y0, nx = t.nx, ny = t.ny, cell = t.cell;
  return (x, z) => {
    const u = clamp((ox + x * PX) / cell, 0, nx - 1.0001), v = clamp((oy + z * PX) / cell, 0, ny - 1.0001);
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * nx + i;
    return (hh[k] * (1 - fu) + hh[k + 1] * fu) * (1 - fv) + (hh[k + nx] * (1 - fu) + hh[k + nx + 1] * fu) * fv;
  };
}

let lastAr: unknown = null, lastFn: Fn | null = null;
/** Ground height (m) under world (x, z) in the battle that is running (0 on flat arenas, or with no battle). */
export function groundY(x: number, z: number): number {
  const ar = B?.arena;
  if (ar !== lastAr) { lastAr = ar; lastFn = terrainFn(ar); }
  return lastFn ? lastFn(x, z) : 0;
}

/** True when the running battle's arena has terrain. */
export function hasTerrain() { return !!B?.arena?.terrain; }
