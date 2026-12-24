/* The vertical slice's ground (docs/adventure/03 §4: T01 Brambleford and R01 Wend Meadows, at slice scale): one walkable map in
   metres, x east and z south, the origin at its middle. Brambleford sits on the Wend's estuary in the south; Wend Meadows runs
   north up the west bank of the river to Kingpost Bridge and the Wardens' gatehouse. Everything here is data and pure functions
   (no three.js): world.ts draws it, the controller collides against it, the story places people on it. */

export interface XZ { x: number; z: number }
export interface Circle extends XZ { r: number }
/** a box: centre, half sizes along its own axes, turned by rot (radians, about y) */
export interface Box extends XZ { hx: number; hz: number; rot: number }

export const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const sdBox = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => {
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
};
/** distance to the segment a-b */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}
export const lineDist = (x: number, z: number, pts: number[][]) => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  return d;
};
/** a small value noise for the ground, deterministic */
function hash(x: number, z: number) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export const fbm2 = (x: number, z: number) => vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 5.2, z * 2.1 - 1.3) * 0.3 + vnoise(x * 4.3 - 2, z * 4.3 + 7) * 0.1;

// ---------------------------------------------------------------- the layout ----------------------------------------------------------------
/** Brambleford's walkable square */
export const TOWN = { x0: -46, x1: 30, z0: 50, z1: 106 };
/** Wend Meadows: the route's centre line, north from the town's gate, and its half width */
export const ROUTE: number[][] = [[-1, 54], [1, 30], [7, 6], [4, -24], [-2, -52], [3, -78], [6, -98]];
export const ROUTE_HW = 15;
/** Kingpost's bridge yard at the route's head */
export const YARD = { x0: -26, x1: 31, z0: -130, z1: -96 };
/** the mill jetty, out over the river (its deck stands on posts at DECK_Y) */
export const JETTY = { x0: 29, x1: 45, z0: 86.5, z1: 89.5 };
export const DECK_Y = 0.42;
/** the river Wend's west bank (x) and the sea's north shore (z, the estuary south of the town) */
export const RIVER_X = 34, RIVER_W = 14, SEA_Z = 113;
export const WATER_Y = -0.38;

/** Paths: dirt lanes (world.ts shades them, the grass is left off them) */
export const PATHS: { pts: number[][]; w: number }[] = [
  { pts: ROUTE.slice(0, 6).concat([[6, -98], [6, -112]]), w: 2.1 },
  { pts: [[-1, 54], [-3, 70], [-4, 80]], w: 2.4 },                       // the gate lane to the green
  { pts: [[-4, 80], [10, 74], [16, 66], [20, 63]], w: 2.0 },             // the green to the mill
  { pts: [[-4, 80], [-18, 74], [-24, 70]], w: 2.0 },                     // the green to the barn
  { pts: [[-4, 80], [-6, 68]], w: 1.8 },                                 // the green to the Centre
  { pts: [[-4, 80], [14, 90], [29, 88]], w: 1.8 },                       // the green to the jetty
  { pts: [[-4, 80], [-10, 96], [-12, 104]], w: 1.6 },                    // down to the shore
  { pts: [[6, -110], [-2, -112], [-8, -108]], w: 1.8 },                  // the yard to the pen
  { pts: [[6, -112], [14, -116]], w: 1.8 },                              // the yard to the gatehouse
];
export const GREEN: Circle = { x: -4, z: 80, r: 9 };

/** tall grass on the route (where wild Pokemon are met) */
export const GRASS: Circle[] = [
  { x: -8, z: 30, r: 6.5 }, { x: 15, z: -6, r: 7 }, { x: -10, z: -38, r: 7.5 }, { x: 12, z: -60, r: 6 }, { x: -12, z: -84, r: 6 },
];

export type BuildingKind = 'house' | 'mill' | 'barn' | 'centre' | 'gatehouse' | 'coop';
export interface Building { id: string; kind: BuildingKind; x: number; z: number; rot: number; s: number; tint?: string }
/** rot: the way its door faces (0 = +z, south) */
export const BUILDINGS: Building[] = [
  { id: 'mill', kind: 'mill', x: 24.5, z: 62, rot: -Math.PI / 2, s: 2.5 },
  { id: 'centre', kind: 'centre', x: -6, z: 60, rot: 0, s: 2.4 },
  { id: 'barn', kind: 'barn', x: -34, z: 68, rot: Math.PI / 2, s: 3.0 },
  { id: 'h1', kind: 'house', x: -33, z: 93, rot: Math.PI / 4, s: 2.2 },
  { id: 'h2', kind: 'house', x: -16, z: 100, rot: 0.2, s: 2.1 },
  { id: 'h3', kind: 'house', x: 9, z: 100, rot: -0.15, s: 2.2 },
  { id: 'h4', kind: 'house', x: 17, z: 79, rot: -Math.PI / 2, s: 2.0 },
  { id: 'h5', kind: 'house', x: -41, z: 82, rot: Math.PI / 2, s: 1.9 },
  { id: 'h6', kind: 'house', x: -22, z: 55, rot: 0.25, s: 1.9 },
  { id: 'h7', kind: 'house', x: 23, z: 97, rot: -0.5, s: 1.8 },
  { id: 'coop', kind: 'coop', x: -40, z: 57, rot: 0.6, s: 2.0 },
  { id: 'gate', kind: 'gatehouse', x: 21, z: -119, rot: -Math.PI / 2, s: 2.4 },
];
/** Kingpost's covered bridge over the Wend (barred until the first badge) */
export const BRIDGE = { x0: 28, x1: 50, z: -110, hw: 2.6 };
/** the Partner Pen (04 S04): a fenced pen of the six partners, open on its east side */
export const PEN = { x: -12, z: -114, hx: 7, hz: 5 };

/** where people stand (story.ts puts them there) */
export const SPOTS: Record<string, XZ & { yaw: number }> = {
  start: { x: 15, z: 63, yaw: Math.PI / 2 },
  edda: { x: 18.2, z: 62.2, yaw: -Math.PI / 2 },
  slowbro: { x: 19, z: 56, yaw: 0.4 },
  nurse: { x: -6, z: 67.6, yaw: 0 },
  hob: { x: -22, z: 71, yaw: -1.2 },
  wynn: { x: 42.5, z: 88, yaw: -Math.PI / 2 },
  tamsin: { x: 4, z: -108, yaw: 0.5 },
  ivy: { x: 9, z: -88, yaw: 0.1 },
  heal: { x: -6, z: 70.5, yaw: Math.PI },
  blackout: { x: -6, z: 70.5, yaw: Math.PI },
};
/** the partners in the pen, each on its spot */
export const PARTNERS = ['vulpix', 'psyduck', 'oddish', 'eevee', 'machop', 'gastly'];
export const partnerSpot = (i: number): XZ & { yaw: number } => ({ x: PEN.x - 4.2 + (i % 3) * 4.2, z: PEN.z - 2.2 + Math.floor(i / 3) * 4.4, yaw: Math.PI / 2 + (i % 2 ? 0.3 : -0.3) });

export interface Sign extends XZ { yaw: number; title: string; text: string }
export const SIGNS: Sign[] = [
  { x: 6.5, z: 50, yaw: -0.3, title: 'Wend Meadows', text: 'WEND MEADOWS. North along the river to <k>Kingpost Bridge</k> and the Wardens\u2019 gatehouse.' },
  { x: -1.5, z: -99, yaw: 0.4, title: 'Kingpost Bridge', text: 'KINGPOST BRIDGE. Warden gatehouse. No ring, no road.' },
  { x: -13, z: 66, yaw: 0, title: 'Brambleford Centre', text: 'BRAMBLEFORD CENTRE. Rest for walkers and their partners.' },
  { x: -20, z: 82, yaw: 0.9, title: 'Brambleford', text: 'BRAMBLEFORD. Mill town on the Wend. Mind the geese.' },
];

// ---------------------------------------------------------------- shapes ----------------------------------------------------------------
/** signed distance (m) to the walkable ground: negative inside */
export function sdWalk(x: number, z: number) {
  let d = sdBox(x, z, (TOWN.x0 + TOWN.x1) / 2, (TOWN.z0 + TOWN.z1) / 2, (TOWN.x1 - TOWN.x0) / 2, (TOWN.z1 - TOWN.z0) / 2);
  d = Math.min(d, lineDist(x, z, ROUTE) - ROUTE_HW);
  d = Math.min(d, sdBox(x, z, (YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2, (YARD.x1 - YARD.x0) / 2, (YARD.z1 - YARD.z0) / 2));
  d = Math.min(d, sdBox(x, z, (JETTY.x0 + JETTY.x1) / 2, (JETTY.z0 + JETTY.z1) / 2, (JETTY.x1 - JETTY.x0) / 2, (JETTY.z1 - JETTY.z0) / 2));
  // the bank: nobody walks into the river but on the jetty
  const bank = RIVER_X - 4.5 - x;
  const onJetty = sdBox(x, z, (JETTY.x0 + JETTY.x1) / 2, (JETTY.z0 + JETTY.z1) / 2, (JETTY.x1 - JETTY.x0) / 2, (JETTY.z1 - JETTY.z0) / 2) < 0.3;
  return onJetty ? d : Math.max(d, -bank, z - (SEA_Z - 6));
}
/** signed distance to open water (river or sea): negative in it */
export function sdWater(x: number, z: number) {
  const river = Math.max(RIVER_X - x, x - (RIVER_X + RIVER_W) - Math.max(0, z - 80) * 3);   // the river widens into the estuary
  const sea = SEA_Z - z + Math.sin(x * 0.08) * 1.5;
  return Math.min(river, sea);
}
/** dirt paths: negative on a path */
export function sdPath(x: number, z: number) {
  let d = Math.hypot(x - GREEN.x, z - GREEN.z) - GREEN.r;
  for (const p of PATHS) d = Math.min(d, lineDist(x, z, p.pts) - p.w);
  d = Math.min(d, sdBox(x, z, 6, -112, 12, 7));   // the yard's packed earth
  for (const b of BUILDINGS) if (b.kind !== 'coop') { const f = front(b, 3.2); d = Math.min(d, Math.hypot(x - f.x, z - f.z) - 2.4); }
  return d;
}
/** a point `k` metres out from a building's door */
export function front(b: Building, k: number): XZ { return { x: b.x + Math.sin(b.rot) * k, z: b.z + Math.cos(b.rot) * k }; }

/** the ground's height (m) at (x, z): gentle meadows where people walk, hills to the west and north, the riverbed and the shore */
export function heightAt(x: number, z: number) {
  const out = sdWalk(x, z);
  let h = vnoise(x * 0.06, z * 0.06) * 0.25;
  // hills climb away from the walk, but never toward the river
  const westK = smooth(24, 4, x);
  h += smooth(1, 26, out) * (5 + 4 * fbm2(x * 0.035, z * 0.035)) * westK;
  h += smooth(-0.5, 2.5, out) * 0.35 * westK;
  // the riverbed and the sea
  const w = sdWater(x, z);
  h = h * smooth(-1, 6, w) - smooth(4, -2.5, w) * 1.5;
  return h;
}
/** where a body stands: the ground, or a deck over it */
export function standY(x: number, z: number) {
  if (x >= JETTY.x0 - 0.2 && x <= JETTY.x1 && z >= JETTY.z0 - 0.2 && z <= JETTY.z1 + 0.2) return Math.max(DECK_Y, heightAt(x, z));
  return heightAt(x, z);
}

// ---------------------------------------------------------------- colliders ----------------------------------------------------------------
/** what blocks a walker besides the walk's edge: building footprints, fences, rocks, trunks, people (story.ts adds those live) */
export const SOLID_CIRCLES: Circle[] = [];
export const SOLID_BOXES: Box[] = [];
/** world.ts registers each building's footprint once it knows the model's size */
export function addSolid(c: Circle) { SOLID_CIRCLES.push(c); }
export function addBox(b: Box) { SOLID_BOXES.push(b); }

function boxPush(p: XZ, r: number, b: Box) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  // into the box's frame (rot turns +z toward +x)
  const dx = p.x - b.x, dz = p.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
  let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
  if (d >= r) return;
  if (d < 1e-5) {   // the centre is inside: out through the nearest side
    const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
    if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; d = -px; } else { ex = 0; ez = Math.sign(lz) || 1; d = -pz; }
    const k = r - d; const wx = ex * k, wz = ez * k;
    p.x += wx * c + wz * s; p.z += -wx * s + wz * c; return;
  }
  const k = (r - d) / d, wx = ex * k, wz = ez * k;
  p.x += wx * c + wz * s; p.z += -wx * s + wz * c;
}

/** Move a walker of radius r from p by (dx, dz), sliding along whatever it meets. Returns the new point (p is changed). */
export function moveWalker(p: XZ, dx: number, dz: number, r: number, extra: Circle[] = []) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let s = 0; s < steps; s++) {
    p.x += dx / steps; p.z += dz / steps;
    for (let it = 0; it < 2; it++) {
      for (const c of SOLID_CIRCLES) { const ox = p.x - c.x, oz = p.z - c.z, d = Math.hypot(ox, oz), m = c.r + r; if (d < m && d > 1e-5) { p.x = c.x + (ox / d) * m; p.z = c.z + (oz / d) * m; } }
      for (const c of extra) { const ox = p.x - c.x, oz = p.z - c.z, d = Math.hypot(ox, oz), m = c.r + r; if (d < m && d > 1e-5) { p.x = c.x + (ox / d) * m; p.z = c.z + (oz / d) * m; } }
      for (const b of SOLID_BOXES) boxPush(p, r, b);
      // the walk's edge: pushed back in along the distance field's gradient
      const d = sdWalk(p.x, p.z) + r;
      if (d > 0) {
        const e = 0.05, gx = sdWalk(p.x + e, p.z) - sdWalk(p.x - e, p.z), gz = sdWalk(p.x, p.z + e) - sdWalk(p.x, p.z - e), gl = Math.hypot(gx, gz) || 1;
        p.x -= (gx / gl) * d; p.z -= (gz / gl) * d;
      }
    }
  }
  return p;
}

/** which place a point is in (the HUD's location pennant) */
export function placeAt(x: number, z: number) {
  if (z > TOWN.z0 - 2) return { id: 'T01', name: 'Brambleford' };
  if (z < YARD.z1 + 4) return { id: 'R01', name: 'Kingpost Bridge' };
  return { id: 'R01', name: 'Wend Meadows' };
}
export const inGrass = (x: number, z: number) => GRASS.some((g) => Math.hypot(x - g.x, z - g.z) < g.r - 0.4);
