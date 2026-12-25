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
/** Shepherd's Spur (R02, 03 §4.2): from Brambleford's north-west stile up the grazing ridge to the Old Ring on the spur top, then
 *  down to the west end of Kingpost's yard. A loop with Wend Meadows (01 §6.2: no dead ends) */
export const SPUR: number[][] = [[-30, 52], [-44, 32], [-58, 10], [-68, -12], [-74, -34], [-70, -58], [-56, -86], [-36, -106], [-22, -112]];
export const SPUR_HW = 10;
/** the Old Ring (SP1): twelve standing stones round a centre stone, aisles to the four quarters */
export const RING = { x: -90, z: -40, r: 9 };
/** the Ringbarrow's mound (D01's door, sealed by Warden order; the cave itself is the next build) and the lane to its door */
export const BARROW = { x: -95, z: -17, r: 7.5, h: 3.4 };
export const BARROW_LANE: number[][] = [[-67, -14], [-84, -17]];
/** Moray's bothy, the Spur's heal point (04 S05) */
export const BOTHY = { x: -49, z: -63 };
/** the stile wall across the Spur's foot, where Moray's Arcanine sleeps until you have a partner (04 S02) */
export const STILE = { z: 43, x0: -48, x1: -22, gap: [-38, -33] as [number, number], dog: { x: -35.5, z: 43.6 } };
/** the Spur's sheepfolds: round dry-stone walls outside the walk, a gap (the angle it faces) toward the path */
export const FOLDS: (Circle & { gap: number })[] = [{ x: -45, z: 9, r: 4.2, gap: -1.9 }, { x: -83, z: -67, r: 5, gap: 1.2 }];
/** the stile wall halfway up (Pip's toll), across the walk with a gap */
export const STILE2 = { z: -24, x0: -83, x1: -59, gap: [-73, -69] as [number, number] };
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
  { pts: [[-4, 80], [-18, 73], [-24.5, 68.5]], w: 2.0 },                 // the green to the barn's porch
  { pts: [[-4, 80], [-6, 68]], w: 1.8 },                                 // the green to the Centre
  { pts: [[-4, 80], [14, 90], [29, 88]], w: 1.8 },                       // the green to the jetty
  { pts: [[-4, 80], [-10, 96], [-12, 104]], w: 1.6 },                    // down to the shore
  { pts: [[6, -110], [-2, -112], [-8, -108]], w: 1.8 },                  // the yard to the pen
  { pts: [[6, -112], [14, -116]], w: 1.8 },                              // the yard to the gatehouse
  { pts: [[-12, 72], [-24, 60], [-30, 52]], w: 1.6 },                    // the green to the Spur's stile
  { pts: SPUR.slice(0, 5).concat([[-79, -40]]), w: 1.5 },                 // up the Spur to the ring's east aisle
  { pts: [[-74, -40], [-70, -58], [-56, -86], [-36, -106], [-22, -112]], w: 1.5 },   // down to the yard
  { pts: [[-68, -62], [-55, -63]], w: 1.4 },                             // the bothy's door
  { pts: BARROW_LANE, w: 1.2 },                                          // the barrow's lane
];
export const GREEN: Circle = { x: -4, z: 80, r: 9 };

/** tall grass on the routes (where wild Pokemon are met), with the route whose table it rolls */
export const GRASS: (Circle & { zone: 'R01' | 'R02' })[] = [
  { x: -8, z: 30, r: 6.5, zone: 'R01' }, { x: 15, z: -6, r: 7, zone: 'R01' }, { x: -10, z: -38, r: 7.5, zone: 'R01' }, { x: 12, z: -60, r: 6, zone: 'R01' }, { x: -12, z: -84, r: 6, zone: 'R01' },
  { x: -49, z: 22, r: 6, zone: 'R02' }, { x: -63, z: -2, r: 6.5, zone: 'R02' }, { x: -70, z: -47, r: 5.5, zone: 'R02' }, { x: -62, z: -76, r: 6, zone: 'R02' }, { x: -40, z: -100, r: 5, zone: 'R02' },
];

export type BuildingKind = 'house' | 'mill' | 'barn' | 'centre' | 'gatehouse' | 'coop' | 'bothy';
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
  { id: 'coop', kind: 'coop', x: -42, z: 54.5, rot: 0.6, s: 2.0 },
  { id: 'gate', kind: 'gatehouse', x: 21, z: -119, rot: -Math.PI / 2, s: 2.4 },
  { id: 'bothy', kind: 'bothy', x: -49, z: -63, rot: -Math.PI / 2, s: 1.5 },
];
/** Kingpost's covered bridge over the Wend (barred until the first badge) */
export const BRIDGE = { x0: 28, x1: 50, z: -110, hw: 2.6 };
/** the Partner Pen (04 S04): a fenced pen of the six partners, open on its east side */
export const PEN = { x: -12, z: -114, hx: 7, hz: 5 };
/** Brambleford's Mart (15 §4.2: T01 has a Mart): an open counter under a striped awning on the Centre's east side, its front to
 *  the west (rot, as a building's: the way the front faces), the clerk behind it */
export const MART_STALL = { x: 5.5, z: 64.5, rot: -Math.PI / 2, hw: 1.9, hd: 0.75 };
/** R01's grotto (03: D01's second mouth, the critical lane's second loop): a cleft in a rock knoll on the meadows' west side,
 *  and the short lane into it. The cave behind it is D01's lower floor */
export const GROTTO = { x: -21, z: -50 };
export const GROTTO_LANE: number[][] = [[-12, -49], [-20.4, -50]];

/** where people stand (story.ts puts them there); zone 'cave': inside the Ringbarrow (CAVE below) */
export const SPOTS: Record<string, XZ & { yaw: number; zone?: Zone }> = {
  start: { x: 15, z: 63, yaw: Math.PI / 2 },
  edda: { x: 18.2, z: 62.2, yaw: -Math.PI / 2 },
  slowbro: { x: 19, z: 56, yaw: 0.4 },
  nurse: { x: -6, z: 67.6, yaw: 0 },
  hob: { x: -22, z: 71, yaw: -1.2 },
  wynn: { x: 42.5, z: 88, yaw: -Math.PI / 2 },
  tamsin: { x: 4, z: -108, yaw: 0.5 },
  ivy: { x: 9, z: -88, yaw: -0.35 },
  // R01's other two (12 §3.6): Cass at the weir facing the bank path, Tam by the ford sign
  cass: { x: 14, z: -30, yaw: -1.45 },
  tam: { x: 8, z: 26, yaw: -0.5 },
  // R02: Ellis by the first sheepfold, Pip at the stile wall, Bryony on the spur top; Moray at his bothy
  ellis: { x: -51, z: 7, yaw: -1.2 },
  pip: { x: -66.5, z: -20.5, yaw: 0.1 },
  bryony: { x: -66, z: -56, yaw: 2.6 },
  moray: { x: -56, z: -61, yaw: -1.6 },
  // the Old Ring's rite (04 S06): Tamsin at the north aisle, Juno at the west, Wynn watching from outside the stones
  'tamsin@ring': { x: -90, z: -50, yaw: 0 },
  'juno@ring': { x: -100, z: -40, yaw: Math.PI / 2 },
  'wynn@ring': { x: -79, z: -30, yaw: -2.3 },
  'player@ring': { x: -80, z: -40, yaw: -Math.PI / 2 },
  // Juno comes up the yard from the Spur's end while Tamsin talks (S04 step 3)
  'juno@yard': { x: 8, z: -103, yaw: -2.2 },
  breck: { x: -90, z: -66, yaw: 0 },
  dog: { x: STILE.dog.x, z: STILE.dog.z, yaw: Math.PI / 2 },
  'dog@bothy': { x: -55.5, z: -67, yaw: -2.2 },
  heal: { x: -6, z: 70.5, yaw: Math.PI },
  blackout: { x: -6, z: 70.5, yaw: Math.PI },
  'blackout@bothy': { x: -58.5, z: -62, yaw: Math.PI / 2 },
  // the Mart's clerk behind the counter; S04's lunch thief by Tamsin's satchel
  clerk: { x: MART_STALL.x + 1.35, z: MART_STALL.z, yaw: -Math.PI / 2 },
  'meowth@yard': { x: 1.6, z: -110.8, yaw: -1.9 },
  // S09 (04 §4.2): Tamsin waits outside whichever mouth the walker is nearer, the barrow door on the Spur or the R01 grotto
  'tamsin@barrow': { x: -83.4, z: -14.8, yaw: -1.85 },
  'tamsin@grotto': { x: -14.2, z: -47.4, yaw: -1.75 },
  // where a walker stands on coming out of each mouth
  'barrow@out': { x: -85.2, z: -16.6, yaw: Math.PI / 2 },
  'grotto@out': { x: -17.2, z: -49.8, yaw: Math.PI / 2 },
  // ---- the Ringbarrow (zone 'cave'): where each mouth lets you in, the Delvers, Wynn and the Onix in the Lintel Hall
  'cave@door': { x: 55.5, z: 0, yaw: -Math.PI / 2, zone: 'cave' },
  'cave@grotto': { x: 38.6, z: 42.6, yaw: -2.2, zone: 'cave' },
  hollis: { x: 41, z: -1.6, yaw: 1.55, zone: 'cave' },
  marn: { x: 5, z: 4.6, yaw: 1.9, zone: 'cave' },
  'wynn@hall': { x: -21.4, z: 44.6, yaw: 1.2, zone: 'cave' },
  'onix@hall': { x: -16.2, z: 46.2, yaw: -1.9, zone: 'cave' },
  'player@hall': { x: -7.5, z: 47.2, yaw: -1.6, zone: 'cave' },
  'breck@ramp': { x: -17.5, z: 12.5, yaw: 0.9, zone: 'cave' },
  'lintel9@hall': { x: -20.2, z: 47.8, yaw: -1.6, zone: 'cave' },
  // ---- G01 (zone 'gym', its own ground): the side door in, the Steward in the foyer, Bryn and Tess at the practice ring, Ewart at the
  // pens' gap and Hob at the keeper's gate
  'gym@door': { x: 21.4, z: -31, yaw: -Math.PI / 2, zone: 'gym' },
  steward: { x: 15.5, z: -27.6, yaw: -2.4, zone: 'gym' },
  bryn: { x: -9.5, z: 6.5, yaw: 1.15, zone: 'gym' },
  tess: { x: 2.2, z: 13.2, yaw: -2.0, zone: 'gym' },
  ewart: { x: 13.2, z: 26.6, yaw: Math.PI / 2, zone: 'gym' },
  'hob@gym': { x: -3.5, z: 27.4, yaw: 1.35, zone: 'gym' },
  'player@hob': { x: 0.2, z: 27.9, yaw: -1.75, zone: 'gym' },
  // ---- S13 (the bridge yard) and after: Tamsin at the bar, the runner, Mrs. Ashby on the jetty once Wynn has gone
  'tamsin@bar': { x: 26.4, z: -108.2, yaw: -1.2 },
  'player@bar': { x: 21.5, z: -106.6, yaw: 1.75 },
  runner: { x: 17.5, z: -113.5, yaw: 1.2 },
  ashby: { x: 31.8, z: 88.6, yaw: Math.PI / 2 },
  // ---- R03 Wardens' Gap (zone 'r03', its own ground): the walker off the bridge's east end (and back onto the overworld's deck), the
  // gorge's Greenwalker, Old Wend asleep by the pool, the ferryman, the Warden at the gap, the gap's Greenwalker, the orchards' two Pickers
  'r03@bridge': { x: -4.8, z: 141, yaw: Math.PI / 2, zone: 'r03' },
  'bridge@east': { x: 44, z: -110, yaw: -Math.PI / 2 },
  kit: { x: 6.6, z: 100, yaw: 0.1, zone: 'r03' },
  oldwend: { x: -5.0, z: 62.4, yaw: 2.0, zone: 'r03' },
  abel: { x: -7.6, z: 41.8, yaw: 1.4, zone: 'r03' },
  ffion: { x: 15.4, z: 8.6, yaw: -1.4, zone: 'r03' },
  'player@ffion': { x: 11.8, z: 9.6, yaw: 1.4, zone: 'r03' },
  bea: { x: 13.8, z: -10, yaw: 0.2, zone: 'r03' },
  hazel: { x: -1.5, z: -50, yaw: 1.35, zone: 'r03' },
  corin: { x: 16.5, z: -88, yaw: -1.4, zone: 'r03' },
  // R03's far end (back from Lanternfair's south gate)
  'r03@end': { x: 0, z: -131, yaw: 0, zone: 'r03' },
  // ---- T02 Lanternfair (zone 't02', its own ground): the south gate, the Warden post (Tamsin, Imogen, the Claim Board), the Centre,
  // the Mart, the lantern quay's toll (Breck and Dunn, C02), Juno on the Market Hall's steps
  't02@south': { x: 0, z: 96, yaw: Math.PI, zone: 't02' },
  'tamsin@t02': { x: -49.5, z: -9.5, yaw: Math.PI / 2, zone: 't02' },
  'player@tamsin': { x: -46.2, z: -8.6, yaw: -Math.PI / 2, zone: 't02' },
  imogen: { x: -50.5, z: -17.8, yaw: 1.2, zone: 't02' },
  keeper2: { x: -51.2, z: 20.5, yaw: Math.PI / 2, zone: 't02' },
  'blackout@t02': { x: -47.6, z: 20.5, yaw: -Math.PI / 2, zone: 't02' },
  clerk2: { x: 52.6, z: 20.2, yaw: -Math.PI / 2, zone: 't02' },
  'breck@t02': { x: 3.2, z: -29.6, yaw: Math.PI, zone: 't02' },
  dunn: { x: -2.8, z: -27.4, yaw: 2.6, zone: 't02' },
  'juno@t02': { x: 12.6, z: 0.4, yaw: -Math.PI / 2, zone: 't02' },
  'player@juno': { x: 8.6, z: 1.2, yaw: Math.PI / 2, zone: 't02' },
  'player@quay': { x: 0.6, z: -25.2, yaw: Math.PI, zone: 't02' },
  townsfolk1: { x: -6.5, z: 8.5, yaw: 0.6, zone: 't02' },
  townsfolk2: { x: 47, z: -6, yaw: -2.2, zone: 't02' },
  // ---- G02 the Market Hall (zone 'g02', behind T02's hall door): in by the south door, the Steward in the foyer, the three
  // lamplighters on their loops (g02.ts moves them), Perrin at the culvert bridge's foot, Nell behind the keeper's door; out onto the
  // hall's steps in Lanternfair
  'g02@door': { x: 0, z: 47.2, yaw: Math.PI, zone: 'g02' },
  'g02@out': { x: 13.4, z: 1, yaw: -Math.PI / 2, zone: 't02' },
  steward2: { x: 4.6, z: 44.2, yaw: -1.0, zone: 'g02' },
  ada: { x: -21, z: -38, yaw: Math.PI / 2, zone: 'g02' },
  sol: { x: 15, z: -33, yaw: -Math.PI / 2, zone: 'g02' },
  iver: { x: 0, z: -4.25, yaw: Math.PI / 2, zone: 'g02' },
  perrin: { x: -3.8, z: -43.4, yaw: 0.7, zone: 'g02' },
  nell: { x: 0, z: -51.4, yaw: 0, zone: 'g02' },
  'player@nell': { x: 0, z: -48.4, yaw: Math.PI, zone: 'g02' },
  'g02@stair': { x: 22.6, z: 44.6, yaw: Math.PI, zone: 'g02' },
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
  { x: 13, z: 28, yaw: -0.9, title: 'The ford', text: 'THE FORD. Shallow crossing to the east bank when the Wend runs low. Not today.' },
  { x: -26, z: 46, yaw: -0.6, title: 'Shepherd\u2019s Spur', text: 'SHEPHERD\u2019S SPUR. Up the grazing ridge to the <k>Old Ring</k>. Close the stiles behind you.' },
  { x: -79, z: -46, yaw: -1.0, title: 'The Old Ring', text: 'THE OLD RING. Two walk in, and the ring keeps both. Kept by M. Dunlin, Ring Keeper.' },
  { x: -27, z: -104, yaw: -2.1, title: 'Shepherd\u2019s Spur', text: 'SHEPHERD\u2019S SPUR. The Old Ring and Moray\u2019s bothy, up the hill. Brambleford by the stile.' },
  { x: -13.4, z: -53.2, yaw: -1.2, title: 'Wend Grotto', text: 'WEND GROTTO. Limestone caves, west under the Spur to the Ringbarrow. Keep out by Warden order.' },
];

// ---------------------------------------------------------------- zones ----------------------------------------------------------------
/** Which ground the walker is on: the overworld (T01, R01, R02) or the Ringbarrow (D01, behind a dark door: 07's exclusive zones).
 *  The cave is laid out in the overworld's own x / z and is never drawn with it, so every query below (heights, the walk's edge,
 *  the colliders, the place) answers for ZONE.cur. */
export type Zone = 'over' | 'cave' | 'gym' | 'r03' | 't02' | 'g02';
export const ZONE = { cur: 'over' as Zone };
/** Kingpost Bridge's bar is off (S13, `gate.g1`): its deck is walkable to the R03 edge (S14) */
export const GATE = { g1: false };

// ---------------------------------------------------------------- D01 the Ringbarrow ----------------------------------------------------------------
/** A way through the cave: a polyline of half width hw whose floor eases from y0 to y1 along it (steps: cut into that many treads) */
export interface CaveLane { pts: number[][]; hw: number; y0: number; y1: number; steps?: number; floor: 'a' | 'b' }
/** A chamber: a circle of radius r, or a box of half sizes hx, hz (r 0) */
export interface CaveRoom { x: number; z: number; r: number; y: number; floor: 'a' | 'b'; hx?: number; hz?: number }
/** 03 §4.3's D01 at slice scale (01 §6.2's two-level cave; 04 S07-S09). d01a, the barrow (floor y 0): the passage in from the door
 *  on the Spur, the lintel gallery with its eight carved lintels, a side chamber; at the gallery's west end the floor under the
 *  ninth lintel's empty slot has fallen into a ramp. d01b, the wet limestone chambers (floor y -6): the pool passage, the Lintel
 *  Hall (S08's boss scene), a crystal nook, and the stair up to the grotto mouth on R01. */
export const CAVE = {
  lanes: [
    { pts: [[60.5, 0], [33, 0]], hw: 3.1, y0: 0, y1: 0, floor: 'a' },                                  // the barrow passage
    { pts: [[16.2, -5], [17, -12.5]], hw: 2.3, y0: 0, y1: 0, floor: 'a' },                             // to the side chamber
    { pts: [[-1, 0], [-11, 1], [-20, 10]], hw: 3.6, y0: 0, y1: -6, floor: 'b' },                       // the fallen floor: the ramp
    { pts: [[-20, 10], [-23.5, 22], [-19, 34]], hw: 4, y0: -6, y1: -6, floor: 'b' },                   // the wet passage, by the pool
    { pts: [[-1, 47], [13, 53.5], [26, 50]], hw: 3.4, y0: -6, y1: -6, floor: 'b' },                    // the hall to the grotto
    { pts: [[13.5, 53.5], [15.5, 59.5]], hw: 2.4, y0: -6, y1: -6, floor: 'b' },                        // to the crystal nook
    { pts: [[26, 50], [35, 44.5], [41.5, 40.5]], hw: 3, y0: -6, y1: -1.6, steps: 7, floor: 'b' },      // the grotto stair
    { pts: [[8.6, 5.5], [8.6, 13.5]], hw: 1.5, y0: 0, y1: 0, floor: 'a' },                              // to the Offering Niche
  ] as CaveLane[],
  rooms: [
    { x: 15.5, z: 0, r: 0, hx: 17.5, hz: 6.5, y: 0, floor: 'a' },                                     // the lintel gallery
    { x: 17.5, z: -18, r: 6, y: 0, floor: 'a' },                                                       // the side chamber
    { x: -12, z: 46, r: 13, y: -6, floor: 'b' },                                                       // the Lintel Hall
    { x: 16, z: 64, r: 6, y: -6, floor: 'b' },                                                         // the crystal nook
    { x: 8, z: 18, r: 0, hx: 6, hz: 5, y: 0, floor: 'a' },                                             // the Offering Niche (17 §5.2)
  ] as CaveRoom[],
  /** the pool off the wet passage, its water at y */
  pool: { x: -30.5, z: 24, r: 4.6, y: -6.35 },
  /** walking into the door (d01a -> R02) or the grotto mouth (d01b -> R01) leaves */
  door: { x: 61.4, z: 0 }, mouth: { x: 43.4, z: 39.2 },
  /** the eight lintels in the gallery walls (04 S07), in walking order; the ninth's empty frame over the ramp's head */
  lintels: [] as (XZ & { n: number; side: number })[],
  ninth: { x: -1.6, z: 0 },
  /** the ninth lintel itself, fallen into the Lintel Hall (S08) */
  fallen: { x: -24.2, z: 47.6, yaw: 0.3 },
  /** cracks overhead: daylight falls through each (x, z, radius) */
  shafts: [[14.5, -1.5, 2.2], [18, -18.5, 2.8], [-27.5, 24, 2.4], [-12, 45.5, 4.6], [16.5, 64.5, 2.4], [40.5, 41.5, 3.2], [7, 18.5, 2.6]] as [number, number, number][],
  /** the walls' height over the floor */
  wallH: 9,
};
for (let k = 0; k < 4; k++) for (const side of [-1, 1]) CAVE.lintels.push({ x: 29.5 - k * 8.7, z: side * 6.5, n: k * 2 + (side < 0 ? 1 : 2), side });

/** 17 §5.2's Offering Niche (d01a, step 0): two 2 x 2 x 0.7 m blocks onto two plates in a 12 x 10 m chamber, 8 pushes at best. The
 *  chamber in 2 m cells, i 0..5 west to east (x = 3 + 2i), j 0..4 north to south (z = 14 + 2j). A fallen lintel-stone fills one cell;
 *  the two cells at the way in take no block (17 §10: a push that would cover a door cell is refused). Solved, the niche in the south
 *  wall opens (`pz.niche`): a Revive and a lore note */
export const NICHE = {
  cell: (i: number, j: number) => ({ x: 3 + 2 * i, z: 14 + 2 * j }),
  cols: 6, rows: 5,
  door: [[2, 0], [3, 0]] as [number, number][],
  rubble: [4, 3] as [number, number],
  plates: [[0, 2], [5, 3]] as [number, number][],
  blocks: [[3, 1], [3, 3]] as [number, number][],
  /** the niche in the south wall, and the ring-stone that puts the blocks back (17 §5.1's reset marker) */
  niche: { x: 8, z: 22.7 }, reset: { x: 12.6, z: 13.9 },
  /** the block's half size and height */
  half: 0.98, h: 0.7,
};
/** may a block slide into cell (i, j)? Inside the chamber, not the rubble's, a door cell or another block's */
export function nicheFree(i: number, j: number, blocks: [number, number][], skip = -1) {
  if (i < 0 || j < 0 || i >= NICHE.cols || j >= NICHE.rows) return false;
  if (NICHE.rubble[0] === i && NICHE.rubble[1] === j) return false;
  if (NICHE.door.some(([a, b]) => a === i && b === j)) return false;
  return !blocks.some(([a, b], k) => k !== skip && a === i && b === j);
}
/** both plates covered */
export const nicheSolved = (blocks: [number, number][]) => NICHE.plates.every(([a, b]) => blocks.some(([c, d]) => a === c && b === d));

/** the cave's walk without the pool's cut, the piece nearest (x, z) and the floor height there */
function caveNear(x: number, z: number) {
  let d = Infinity, y = 0, floor: 'a' | 'b' = 'a', lane = -1;
  CAVE.lanes.forEach((l, i) => {
    // the nearest point's place along the whole polyline (0..1), for the floor's ease
    let best = Infinity, at = 0, run = 0, total = 0;
    for (let k = 1; k < l.pts.length; k++) total += Math.hypot(l.pts[k][0] - l.pts[k - 1][0], l.pts[k][1] - l.pts[k - 1][1]);
    for (let k = 1; k < l.pts.length; k++) {
      const [ax, az] = l.pts[k - 1], [bx, bz] = l.pts[k], sx = bx - ax, sz = bz - az, L = Math.hypot(sx, sz) || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (L * L))), e = Math.hypot(x - (ax + sx * t), z - (az + sz * t));
      if (e < best) { best = e; at = (run + t * L) / total; }
      run += L;
    }
    const sd = best - l.hw;
    if (sd < d) {
      d = sd; floor = l.floor; lane = i;
      const t = l.steps ? Math.min(1, Math.floor(at * l.steps + 0.5) / l.steps) : at;
      y = l.y0 + (l.y1 - l.y0) * (l.steps ? t : t * t * (3 - 2 * t));
    }
  });
  for (const r of CAVE.rooms) {
    const sd = r.hx ? sdBox(x, z, r.x, r.z, r.hx, r.hz!) : Math.hypot(x - r.x, z - r.z) - r.r;
    if (sd < d) { d = sd; y = r.y; floor = r.floor; lane = -1; }
  }
  return { d, y, floor, lane };
}
/** signed distance to the cave's walkable floor (the pool's bank stops it) */
export function sdCave(x: number, z: number) {
  const P = CAVE.pool;
  return Math.max(caveNear(x, z).d, P.r + 0.55 - Math.hypot(x - P.x, z - P.z));
}
/** the cave's ground: the floor, a lip where it meets the walls, the walls rising CAVE.wallH over it, the pool's basin */
export function heightCave(x: number, z: number) {
  const n = caveNear(x, z), d = n.d;
  let h = n.y + vnoise(x * 0.45, z * 0.45) * 0.05 + smooth(-1.6, 0, d) * 0.28;
  const wall = CAVE.wallH * (0.8 + 0.35 * (vnoise(x * 0.06 + 3, z * 0.06) * 0.5 + 0.5));
  h += smooth(0, 1.1, d) * 2.2 + smooth(0.6, 5.5, d) * (wall - 2.2) + fbm2(x * 0.3, z * 0.3) * 0.9 * smooth(0.1, 2.2, d);
  const P = CAVE.pool, dp = Math.hypot(x - P.x, z - P.z) - P.r;
  if (dp < 1.6) h = Math.min(h, P.y - 0.9 + (n.y + 0.05 - (P.y - 0.9)) * smooth(-2.2, 1.6, dp));
  return h;
}
/** the cave's ceiling: rock 7.6 m over the floor, coming down over the walls' tops; cave.ts draws it, the camera stays under it */
export function ceilCave(x: number, z: number) {
  const n = caveNear(x, z);
  return n.y + 7.6 - 2.8 * smooth(0, 6, n.d) + vnoise(x * 0.11 + 7, z * 0.11) * 0.9 + fbm2(x * 0.4 + 3, z * 0.4) * 0.35;
}
/** where the cave's wild Pokemon live (08 §4.1's d01a and d01b lists), or null: none by the door, on the ramp, the stair or in the
 *  Lintel Hall */
export function caveWild(x: number, z: number): 'D01A' | 'D01B' | null {
  const n = caveNear(x, z);
  if (n.d > 0 || x > 48 || n.lane === 2 || n.lane === 6 || n.lane === 7 || Math.hypot(x - CAVE.rooms[2].x, z - CAVE.rooms[2].z) < CAVE.rooms[2].r + 3) return null;
  // (17 §5.1: puzzle rooms are nospawn)
  if (x > 0 && x < 16 && z > 11 && z < 25) return null;
  return n.floor === 'a' ? 'D01A' : 'D01B';
}
/** the floor's height under (x, z), walls left out: the nearest chamber's or way's (cave.ts sets its masonry on it) */
export const caveFloorY = (x: number, z: number) => caveNear(x, z).y;
/** which floor of the cave a point is on */
export const caveFloor = (x: number, z: number) => caveNear(x, z).floor;

// ---------------------------------------------------------------- G01 the Threshing Barn ----------------------------------------------------------------
/** 05 §2.2's G01 at slice scale, its own zone behind the T01 barn's door (05 §1.1: a gym is an exclusive zone), laid out round its own
 *  origin. The barn (48 x 30 m inside) is the foyer: the Ring Steward by the side door from Brambleford, the threshing floor, bales,
 *  the loft along the north wall. Its great doors open south onto the walled paddock (64 x 64 m), where the Stampede Yard runs: an
 *  oval track (26 x 18 m radii, 4 m wide) that three Tauros lap at 4.0 m/s, 10 s apart. Hurdles line the track with three pairs of
 *  gaps, so the way on crosses it three times (05 §2.2): from the barn's strip into the practice ring (Bryn, Tess), out east to the
 *  side strip, and back in to the pens (Ewart, the door warden, and Hob at the keeper's gate). A bale wall splits the infield. */
export const GYM = {
  barn: { x0: -24, x1: 24, z0: -46, z1: -16 },
  pad: { x0: -32, x1: 32, z0: -16, z1: 48 },
  /** the barn's great doors in its south wall (x from, to) */
  doorS: [-6.5, 6.5] as [number, number],
  /** the side door in the barn's east wall, onto Brambleford */
  door: { x: 24, z: -31 },
  track: { x: 0, z: 16, a: 26, b: 18, hw: 2 },
  /** the bale wall across the infield (z), the hurdle lines (offsets from the track's middle line) */
  baleZ: 20, fence: 2.35,
  /** the three crossings: the angle (round the track's centre, x = a cos t, z = b sin t) where both hurdle lines are open */
  gaps: [-Math.PI / 2, Math.asin((12 - 16) / 18), Math.asin((27 - 16) / 18)],
  /** the cross-fences that close the paddock's side strips off the barn's strip (z), so the way on is through the gaps */
  stripZ: -1.5,
  /** checkpoints (05 §1.2, <= 30 m apart): a knock puts the walker back at the last one reached */
  checkpoints: [{ x: 0, z: -9, yaw: 0 }, { x: 4, z: 7, yaw: Math.PI / 2 }, { x: 30, z: 19, yaw: 0 }, { x: 16, z: 26.5, yaw: -Math.PI / 2 }],
  /** the practice ring's chalk circle in the north infield */
  ring: { x: -4, z: 9, r: 7 },
  /** the loft (3 m up along the north wall): a landing at each end, the long beam between them (05 §2.2's Loft Run) */
  loft: { z0: -46, z1: -39.5, y: 3 },
  /** the barn's walls and ridge */
  wallH: 7.0, ridge: 13.6,
  /** 05 §2.2's hard branch, the Loft Run: six 0.5 m bale hops up to the west landing, then a 28 m beam 1.6 m wide under two hay
   *  hooks (period 3.2 s, a 6 m arc: <= 5.9 m/s) to the east landing and the setting bell. A fall drops you to the floor */
  run: {
    arch: { x: -18.5, z: -27.0 },
    beamZ: -42.75, beamX0: -13, beamX1: 15,
    /** the two hooks: where they hang along the beam and their phase; the pivot's height, the rope, the period, the arc (m) */
    hooks: [{ x: -4, ph: 0 }, { x: 7, ph: 1.15 }],
    pivotY: 8.1, rope: 4.1, period: 3.2, arc: 6,
    bell: { x: 21.2, z: -43.6 },
  },
};
/** a raised floor the walker can stand on (the Loft Run's bales, landings and beam): a box with its top, and its underside (0: solid
 *  to the ground; a beam's underside lets people walk beneath it) */
export interface Plat extends Box { top: number; bot: number }
/** the raised floors in each zone (only the gym has any) */
export const PLATS: Record<Zone, Plat[]> = { over: [], cave: [], gym: [], r03: [], t02: [], g02: [] };
{
  const R0 = GYM.run, L = GYM.loft, lz = (L.z0 + L.z1) / 2, lhz = (L.z1 - L.z0) / 2;
  PLATS.gym.push(
    { x: (GYM.barn.x0 + R0.beamX0) / 2, z: lz, hx: (R0.beamX0 - GYM.barn.x0) / 2, hz: lhz, rot: 0, top: L.y, bot: 0 },        // the west landing
    { x: (R0.beamX1 + GYM.barn.x1) / 2, z: lz, hx: (GYM.barn.x1 - R0.beamX1) / 2, hz: lhz, rot: 0, top: L.y, bot: 0 },        // the east landing
    { x: (R0.beamX0 + R0.beamX1) / 2, z: R0.beamZ, hx: (R0.beamX1 - R0.beamX0) / 2, hz: 0.8, rot: 0, top: L.y, bot: L.y - 0.42 },   // the beam
  );
  // the bale hops: five stacks rising 0.5 m each from the arch to the west landing's front, 1.6 m deep and shoulder to shoulder, so a
  // long hop meets the next face and drops onto the step it was meant for instead of overshooting into a gap
  for (let k = 1; k <= 5; k++) PLATS.gym.push({ x: -18.5, z: L.z1 + 0.8 + (5 - k) * 1.6, hx: 1.2, hz: 0.8, rot: 0, top: k * 0.5, bot: 0 });
}
/** the step a walker takes without a hop (06 C5: faces from 0.35 m need one) */
export const STEP = 0.3;
function inPlat(x: number, z: number, p: Box, pad = 0) {
  const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= p.hx + pad && Math.abs(lz) <= p.hz + pad;
}
/** what feet at height y stand on at (x, z): the zone's ground, or the highest raised floor under them no more than a step above */
export function groundUnder(x: number, z: number, y: number) {
  let g = standY(x, z);
  for (const p of PLATS[ZONE.cur]) if (p.top <= y + STEP + 1e-3 && p.top > g && inPlat(x, z, p)) g = p.top;
  return g;
}
/** the top of whatever solid stands at (x, z) (the ground, or a raised floor built down to it): the camera's floor */
export function solidTop(x: number, z: number) {
  let g = heightAt(x, z);
  for (const p of PLATS[ZONE.cur]) if (p.bot < 0.5 && p.top > g && inPlat(x, z, p)) g = p.top;
  return g;
}
/** the hay hooks at time t: each one's swing angle, where its hook hangs, and which way it is swinging across the beam (+z or -z) */
export function hooksAt(t: number) {
  const R0 = GYM.run, th = R0.arc / 2 / R0.rope, w = (Math.PI * 2) / R0.period;
  return R0.hooks.map((h) => {
    const a = th * Math.sin(w * t + h.ph);
    return { a, x: h.x, y: R0.pivotY - R0.rope * Math.cos(a), z: R0.beamZ + R0.rope * Math.sin(a), dir: Math.cos(w * t + h.ph) >= 0 ? 1 : -1 };
  });
}
/** the track's middle line at angle t, and its length per radian there */
export const trackAt = (t: number) => ({ x: GYM.track.x + GYM.track.a * Math.cos(t), z: GYM.track.z + GYM.track.b * Math.sin(t) });
const trackDs = (t: number) => Math.hypot(GYM.track.a * Math.sin(t), GYM.track.b * Math.cos(t));
/** the nearest point of the track's middle line: its angle and the signed distance from it (+ outside the oval) */
export function trackNear(x: number, z: number) {
  const T = GYM.track, u = (x - T.x) / T.a, v = (z - T.z) / T.b;
  let t = Math.atan2(v, u);
  // two Newton steps on the true nearest point (the angle above is the radial one; on a 26 x 18 oval they differ by up to 0.2 rad)
  for (let k = 0; k < 3; k++) {
    const c = Math.cos(t), s = Math.sin(t), ex = T.x + T.a * c - x, ez = T.z + T.b * s - z;
    const f = -ex * T.a * s + ez * T.b * c, df = T.a * T.a * s * s + T.b * T.b * c * c - ex * T.a * c - ez * T.b * s;
    if (Math.abs(df) > 1e-6) t -= f / df;
  }
  const p = trackAt(t), d = Math.hypot(x - p.x, z - p.z);
  return { t, d: Math.hypot(u, v) >= 1 ? d : -d };
}
/** the track's length (m) and the angle at arc length s from angle 0 (the Tauros run on this) */
export const TRACK_LEN = (() => { let L = 0; for (let k = 0; k < 720; k++) L += trackDs((k + 0.5) / 720 * Math.PI * 2) * (Math.PI * 2 / 720); return L; })();
const ARC: number[] = (() => { const out = [0]; let L = 0; for (let k = 0; k < 720; k++) { L += trackDs((k + 0.5) / 720 * Math.PI * 2) * (Math.PI * 2 / 720); out.push(L); } return out; })();
export function trackAngleAt(s: number) {
  s = ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  let lo = 0, hi = ARC.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ARC[mid] <= s) lo = mid; else hi = mid; }
  const f = (s - ARC[lo]) / Math.max(1e-6, ARC[hi] - ARC[lo]);
  return ((lo + f) / 720) * Math.PI * 2;
}
/** a hurdle line is open here: within 1.6 m of arc of one of the three gaps */
export function inGap(t: number, half = 1.6) {
  for (const g of GYM.gaps) { let d = t - g; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) * trackDs(g) < half) return true; }
  return false;
}
/** signed distance to the gym's walkable floor: the barn's and the paddock's insides (their walls, the hurdles, the bale wall and
 *  the strips' cross-fences are colliders, gym.ts) */
export function sdGym(x: number, z: number) {
  const B = GYM.barn, P = GYM.pad;
  const barn = sdBox(x, z, (B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2, (B.x1 - B.x0) / 2 - 0.55, (B.z1 - B.z0) / 2 - 0.55);
  const pad = sdBox(x, z, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2 + 0.3, (P.x1 - P.x0) / 2 - 0.8, (P.z1 - P.z0) / 2 - 0.5);
  // (the loft's two landings are raised floors built down to the boards, PLATS: from below their fronts are walls)
  return Math.min(barn, pad);
}
/** the gym's ground: boards in the barn, the paddock's turf with the track worn a hand's depth into it */
export function heightGym(x: number, z: number) {
  const B = GYM.barn;
  if (x > B.x0 - 1 && x < B.x1 + 1 && z > B.z0 - 1 && z < B.z1 + 0.3) return 0.04;
  // beyond the paddock's walls the land rolls up a little (the farm's fields)
  const P = GYM.pad, out = Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1);
  if (out > 0) return smooth(6, 34, out) * (2.5 + 2 * vnoise(x * 0.04, z * 0.04)) + vnoise(x * 0.3, z * 0.3) * 0.05;
  const n = trackNear(x, z), worn = smooth(GYM.track.hw + 0.6, GYM.track.hw - 0.4, Math.abs(n.d));
  return vnoise(x * 0.3, z * 0.3) * 0.05 * (1 - worn) - 0.06 * worn;
}
/** the lid over the camera: the barn's tie-beams inside it, open sky over the paddock */
export function ceilGym(x: number, z: number) {
  const B = GYM.barn;
  return x > B.x0 - 0.5 && x < B.x1 + 0.5 && z > B.z0 - 0.5 && z < B.z1 + 0.5 ? GYM.wallH - 0.25 : 60;
}
// ---------------------------------------------------------------- R03 Wardens' Gap ----------------------------------------------------------------
/** 03 §4.2's R03 at slice scale (Region v1, step 1, Lv 11-15): its own zone past Kingpost Bridge's east end, laid round its own origin
 *  (x east, z south). The ledge road climbs north up the Wend's gorge on the east bank (the river below on the west), past the Gorge
 *  Falls (Old Wend, 08 §10.2, asleep on the plunge pool's terrace) and the ferryman's landing, through the narrows of the gap itself
 *  at the Warden post, then out over the orchards to the crest where the basin opens: the lake, and Lanternfair's roofs and bell
 *  tower (T02, the next build). Walk pieces carry their own floor heights, as the Ringbarrow's do */
export const R03 = {
  /** the road's lanes: [x, z, y] points, the height linear along each; the side paths down to the falls terrace and the landing */
  lanes: [
    { pts: [[-6, 141, 0.5], [3, 137, 0.6], [4, 112, 1.6], [2, 86, 3.0], [3, 64, 4.0], [5, 40, 5.4], [7, 18, 6.8], [10, 2, 7.6]], hw: 4.2 },
    { pts: [[10, 2, 7.6], [12, -18, 8.6], [10, -40, 10.0], [6, -70, 11.5], [2, -98, 12.5], [0, -122, 14.5], [0, -142, 13.0]], hw: 4.2 },
    { pts: [[1.5, 73, 3.6], [-3.5, 68.5, 1.6], [-5.5, 65, 0.4]], hw: 1.7 },
    { pts: [[3, 47, 5.1], [-2, 42.5, 4.3], [-5.5, 40, 3.9]], hw: 1.7 },
  ],
  /** level pieces: the falls terrace by the plunge pool, the ferry landing and its jetty, the Warden post's yard, the bridge's east
   *  end; the orchards follow the road's height at their latitude (y null) */
  rooms: [
    { x: -6.2, z: 64, hx: 3.2, hz: 3.6, y: 0.4 },
    { x: -6.5, z: 40, hx: 2.6, hz: 2.6, y: 3.9 },
    { x: -10.6, z: 40, hx: 2.2, hz: 0.95, y: 4.0 },
    { x: 17, z: 6, hx: 4.6, hz: 4.2, y: 7.6 },
    { x: -6, z: 141, hx: 4.2, hz: 2.1, y: 0.5 },
    { x: 2, z: -68, hx: 25, hz: 37, y: null as number | null },
  ] as { x: number; z: number; hx: number; hz: number; y: number | null }[],
  /** the Wend down the gorge (its centre line and half width); above the falls it runs at 3.0, below at -1.0 */
  river: [[-14, 180], [-14, 140], [-13, 100], [-14, 64], [-15, 40], [-17, 18], [-27, 0], [-41, -30], [-47, -70], [-51, -110], [-57, -150], [-62, -185]] as number[][],
  riverHW: 5, fallsZ: 60, waterUp: 3.0, waterDown: -1.0,
  /** the falls' plunge pool, the ferry's punt, Kingpost's east end (walking west off it leaves), the crest, the end of the build */
  pool: { x: -13.5, z: 66, r: 6 }, crestZ: -118, endZ: -139,
  /** the tall grass (lurkers, 08 W1) and where each patch's table is */
  grass: [{ x: 6, z: 92, r: 5.5 }, { x: -12, z: -52, r: 6 }, { x: 16, z: -78, r: 6 }, { x: -6, z: -96, r: 5 }],
};
/** the floor of R03's walk at (x, z): the nearest piece, how far outside it (+), and its height */
function r03Near(x: number, z: number) {
  let d = Infinity, y = 0, lane = -1;
  R03.lanes.forEach((l, li) => {
    let best = Infinity, by = 0;
    for (let k = 1; k < l.pts.length; k++) {
      const [ax, az, ay] = l.pts[k - 1], [bx, bz, bY] = l.pts[k], sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / L2)), e = Math.hypot(x - (ax + sx * t), z - (az + sz * t));
      if (e < best) { best = e; by = ay + (bY - ay) * t; }
    }
    const sd = best - l.hw;
    if (sd < d) { d = sd; y = by; lane = li; }
  });
  for (const r of R03.rooms) {
    const sd = sdBox(x, z, r.x, r.z, r.hx, r.hz);
    if (sd < d) { d = sd; y = r.y ?? r03RoadY(z) + vnoise(x * 0.05, z * 0.05) * 0.35; lane = -1; }
  }
  return { d, y, lane };
}
/** the road's height at latitude z (lanes 0-1) */
function r03RoadY(z: number) {
  const pts = [...R03.lanes[0].pts, ...R03.lanes[1].pts.slice(1)];
  for (let k = 1; k < pts.length; k++) { const [, az, ay] = pts[k - 1], [, bz, by] = pts[k]; if (z <= az && z >= bz) return ay + (by - ay) * ((az - z) / (az - bz || 1)); }
  return z > pts[0][1] ? pts[0][2] : pts[pts.length - 1][2];
}
/** the Wend's water level at latitude z (the falls between) */
export const r03Water = (z: number) => (z > R03.fallsZ ? R03.waterDown : R03.waterUp);
/** distance to the river's centre line */
export const r03River = (x: number, z: number) => lineDist(x, z, R03.river);
/** signed distance to R03's walk (the river and the pool cut out of it, the jetty kept) */
export function sdR03(x: number, z: number) {
  const n = r03Near(x, z), dr = r03River(x, z) - R03.riverHW - 1.0, J = R03.rooms[2];
  if (sdBox(x, z, J.x, J.z, J.hx, J.hz) < 0) return n.d;
  return Math.max(n.d, -dr, R03.pool.r + 0.6 - Math.hypot(x - R03.pool.x, z - R03.pool.z));
}
/** R03's ground: each piece's floor; away from it the gorge's east wall and the hills rise, toward the Wend the bank drops to its bed,
 *  and past the crest the land falls away to the basin */
export function heightR03(x: number, z: number) {
  const n = r03Near(x, z), out = Math.max(0, n.d), dr = r03River(x, z);
  let h = n.y + vnoise(x * 0.4, z * 0.4) * 0.04 * smooth(0.2, -1, n.d);
  // hills only away from the river's side (the road's river side stays level to the bank's lip)
  const away = smooth(R03.riverHW + 9, R03.riverHW + 15, dr);
  h += smooth(0.3, 9, out) * (9 + 7 * fbm2(x * 0.03, z * 0.03)) * away + smooth(0.2, 3, out) * fbm2(x * 0.2, z * 0.2) * 0.8;
  // the river's cut: the bank drops to its bed (the water's level less 1.4), steeper in the gorge
  const cut = smooth(R03.riverHW + 4.2, R03.riverHW + 0.4, dr);
  h = h + (r03Water(z) - 1.4 - h) * cut;
  // the plunge pool's bowl under the falls
  const dp = Math.hypot(x - R03.pool.x, z - R03.pool.z);
  if (dp < R03.pool.r + 2) h = Math.min(h, R03.waterDown - 1.8 + (h - (R03.waterDown - 1.8)) * smooth(R03.pool.r - 1.5, R03.pool.r + 2, dp));
  // past the crest the land falls to the basin (the walk ends at endZ)
  if (z < R03.crestZ - 8) h += (-16 - h) * smooth(R03.crestZ - 8, R03.crestZ - 48, z) * smooth(-0.5, 5, n.d + (R03.endZ - z) * 0.4);
  return h;
}
/** R03's places, for the HUD's pennant */
function placeR03(x: number, z: number) {
  if (z > 136 && x < -1) return { id: 'R01', name: 'Kingpost Bridge' };
  if (Math.hypot(x - R03.pool.x, z - R03.pool.z) < 15 || (z > 52 && z < 76 && x < 2)) return { id: 'R03', name: 'Gorge Falls' };
  if (z > 14) return { id: 'R03', name: 'Wardens\u2019 Gap' };
  if (z > -26) return { id: 'R03', name: 'The Warden Post' };
  if (z > R03.crestZ + 6) return { id: 'R03', name: 'Gap Orchards' };
  return { id: 'R03', name: 'Lanternfair Rise' };
}
/** the tall-grass patch a point is in (R03: the gorge's patch rolls R03A, the orchards' R03B) */
export const grassR03 = (x: number, z: number) => R03.grass.find((g) => Math.hypot(x - g.x, z - g.z) < g.r - 0.4) ?? null;

// ---------------------------------------------------------------- T02 Lanternfair ----------------------------------------------------------------
/** 03 §4.1's T02 at slice scale (Region v1, the hub, basin step 1): its own zone past R03's rise, laid round the square (x east, z
 *  south). The Wend leaves Glassmere (the lake, north) in two arms that run south either side of the town's island; the gap road comes
 *  in from the south between them. On the island: the square, the bell tower on its north side, the Market Hall (G02) facing it from
 *  the east, the old grain market (the post-game Corn Exchange's shell) from the west, the lantern quay along the lake. Over the west
 *  arm: the Warden post (B2.0) and the Centre; over the east arm: the Mart and the lanes. Three footbridges. Everything walkable is at
 *  0; the quays drop to the water at -1.2 */
export const T02 = {
  island: { x0: -27, x1: 29, z0: -34, z1: 62 },
  road: { x0: -4.5, x1: 4.5, z1: 104 },
  west: { x0: -88, x1: -37, z0: -34, z1: 34 },
  east: { x0: 39, x1: 94, z0: -34, z1: 34 },
  /** the Wend's two arms (centre x, half width) and the lake's shore line */
  arms: [{ x: -32, hw: 4.4 }, { x: 34, hw: 4.4 }],
  lakeZ: -34.6, water: -1.2,
  /** the footbridges: over the west arm to the Centre, over the east arm to the Mart, and the east arm's quay bridge */
  bridges: [{ x: -32, z: 18, hw: 1.7 }, { x: 34, z: 18, hw: 1.7 }, { x: 34, z: -24, hw: 1.7 }],
  deck: 0.06,
  /** the square, the bell tower, the Market Hall, the grain market, the lantern quay's toll stake */
  square: { x: 1, z: 2, hx: 15, hz: 13 },
  tower: { x: 1, z: -17, h: 6 },
  hall: { x: 21, z: 1, hx: 5.2, hz: 8 },
  grain: { x: -17.5, z: 1, hx: 4.6, hz: 7 },
  stake: { x: 1.2, z: -31.6 },
  /** the Warden post, the Centre, the Mart (footprints; their doors face the arm) */
  post: { x: -59, z: -11, hx: 4.6, hz: 4 },
  centre: { x: -59, z: 20.5, hx: 5.2, hz: 4.6 },
  mart: { x: 61, z: 20, hx: 4.6, hz: 4 },
  board: { x: -50.2, z: -2.6 },
  /** the south gate (walking on south leaves for R03) */
  exitZ: 101,
};
const inT02Bridge = (x: number, z: number) => T02.bridges.some((b) => Math.abs(z - b.z) <= b.hw && Math.abs(x - b.x) <= 6.2);
/** signed distance to Lanternfair's walk: the island, the gap road, the two banks, the bridges */
export function sdT02(x: number, z: number) {
  const I = T02.island, W = T02.west, E = T02.east, Rd = T02.road;
  let d = sdBox(x, z, (I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2, (I.x1 - I.x0) / 2, (I.z1 - I.z0) / 2);
  d = Math.min(d, sdBox(x, z, (Rd.x0 + Rd.x1) / 2, (I.z1 + Rd.z1) / 2, (Rd.x1 - Rd.x0) / 2, (Rd.z1 - I.z1) / 2 + 1));
  d = Math.min(d, sdBox(x, z, (W.x0 + W.x1) / 2, (W.z0 + W.z1) / 2, (W.x1 - W.x0) / 2, (W.z1 - W.z0) / 2));
  d = Math.min(d, sdBox(x, z, (E.x0 + E.x1) / 2, (E.z0 + E.z1) / 2, (E.x1 - E.x0) / 2, (E.z1 - E.z0) / 2));
  for (const b of T02.bridges) d = Math.min(d, sdBox(x, z, b.x, b.z, 6.2, b.hw - 0.25));
  return d;
}
/** the water's reach: the lake north of the shore, the arms between the island and the banks */
export function t02Wet(x: number, z: number) {
  if (z < T02.lakeZ) return true;
  return T02.arms.some((a) => Math.abs(x - a.x) < a.hw) && z < 112;
}
/** Lanternfair's ground: level where people walk, the quays dropping to the bed under the water, hills rising behind the banks */
export function heightT02(x: number, z: number) {
  const d = sdT02(x, z);
  if (inT02Bridge(x, z) && T02.arms.some((a) => Math.abs(x - a.x) < a.hw + 0.4)) return T02.water - 1.4;
  if (t02Wet(x, z) && d > 0.05) {
    // the bed: deep off the quays, the lake shelving away north
    return T02.water - 1.4 - smooth(-36, -80, z) * 2;
  }
  let h = vnoise(x * 0.08, z * 0.08) * 0.06 * smooth(0.3, -2, d);
  const out = Math.max(0, d);
  // the banks rise to hills (the Ringwall's inner slopes) away from the walk, never toward the lake
  h += smooth(1.5, 34, out) * (9 + 7 * fbm2(x * 0.02, z * 0.02)) * smooth(-40, -18, z) + smooth(0.3, 4, out) * fbm2(x * 0.15, z * 0.15) * 0.6;
  return h;
}
/** where feet stand in Lanternfair: the ground, or a footbridge's deck */
function standT02(x: number, z: number) {
  if (!inT02Bridge(x, z)) return heightT02(x, z);
  const a = T02.arms.reduce((p, q) => (Math.abs(x - q.x) < Math.abs(x - p.x) ? q : p));
  return Math.max(t02Deck(x - a.x), heightT02(x, z));
}
/** a footbridge's deck height at dx from its arm's middle (a low hump) */
export const t02Deck = (dx: number) => T02.deck + 0.3 * Math.cos(Math.min(1, Math.abs(dx) / 6.2) * Math.PI / 2);
/** Lanternfair's places, for the HUD's pennant */
function placeT02(x: number, z: number) {
  if (x < -37) return { id: 'T02', name: z < 6 ? 'Lanternfair Warden Post' : 'Lanternfair Centre' };
  if (x > 39) return { id: 'T02', name: 'Mart Lane' };
  if (z < -25) return { id: 'T02', name: 'The Lantern Quay' };
  if (z > 30) return { id: 'T02', name: 'Gap Road' };
  return { id: 'T02', name: 'Lanternfair' };
}

// ---------------------------------------------------------------- G02 the Market Hall ----------------------------------------------------------------
/** 05 §2.2's G02 at slice scale: its own zone behind T02's hall door, laid round the hall's middle (x east, z south). One long hall,
 *  56 x 100 m inside, its lamps low: the foyer by the south door, the south square, three stall rows across the middle (aisles 6.5 m
 *  wide, three gaps through each row), the north square, and the 3 m culvert along the north wall with the keeper's door over it.
 *  - The Lantern Walk: three lamplighters walk 38-41 m loops at 1.4 m/s; 12 lamps swing over the floor (7 s, 2.6 m pools, 8 m arcs:
 *    <= 3.6 m/s). A lamplighter's sight (14 m, +-18 deg) reaches the walker only on a lit cell: a lamp's pool, within 4 m of a
 *    lamplighter (their own lantern), or with a lantern in hand. Three float lanterns hang on hooks 32-40 m from the culvert's slip;
 *    each one set on the water drifts to the keeper's door and lifts one of its three shutters.
 *  - The Bell Gallery (the hard branch): 40 m along the east wall 4 m up, under three swinging lamps, while the watch lamp on the floor
 *    sweeps 90 deg every 5 s; seen up there, the walker goes back to the stair's foot (no fight). The hall bell at its north end sets
 *    g02.set: Nell then lets the walker pick the ground. */
export const G02 = {
  hall: { x0: -28, x1: 28, z0: -50, z1: 50 },
  wallH: 8.0, ridge: 14.5,
  /** the stall rows (z) and the gaps through each (x, 3 m wide); a row runs x -24 to 24, 2 m deep */
  rows: [-8.5, 0, 8.5], gaps: [-12, 0, 12], rowX: 24,
  /** the culvert: its water's south and north edges, its level; the footbridge over it to the keeper's door, and the alcove behind */
  culvert: { z0: -49.6, z1: -46.4, y: -0.75 },
  bridge: { hw: 1.6 },
  alcove: { hx: 2.2, z0: -54 },
  /** where a lantern is set on the water, and the three hooks the float lanterns hang on */
  slip: { x: -14, z: -46 },
  hooks: [{ x: -25.6, z: -12.5 }, { x: 16.5, z: -19.5 }, { x: -6, z: -14 }],
  /** each lamplighter's loop (corners, walked in order at 1.4 m/s) */
  loops: {
    ada: [[-21, -38], [-9, -38], [-9, -31], [-21, -31]],
    sol: [[15, -33], [3, -33], [3, -40], [15, -40]],
    iver: [[0, -4.25], [12, -4.25], [12, 4.25], [0, 4.25]],
  } as Record<string, [number, number][]>,
  lighterV: 1.4,
  /** the swinging lamps: where each hangs, its swing along x (1) or z (0), its phase; rope, pivot, period, arc (m), the pool's radius */
  lamps: [
    { x: -12, z: -8.5, ax: 1, ph: 0 }, { x: 0, z: -8.5, ax: 1, ph: 2.1 }, { x: 12, z: -8.5, ax: 1, ph: 4.2 },
    { x: -12, z: 8.5, ax: 1, ph: 1.0 }, { x: 12, z: 8.5, ax: 1, ph: 3.1 }, { x: 6, z: -4.25, ax: 0, ph: 5.0 },
    { x: -18, z: -25, ax: 1, ph: 0.6 }, { x: -5, z: -34.5, ax: 0, ph: 2.7 }, { x: 9, z: -26, ax: 1, ph: 4.6 },
    { x: -21, z: -42.5, ax: 1, ph: 1.7 }, { x: -7, z: -42.5, ax: 1, ph: 3.9 }, { x: 0, z: 24, ax: 1, ph: 0.3 },
  ],
  swing: { pivotY: 7.9, rope: 5.4, period: 7, arc: 8, pool: 2.6 },
  /** the Bell Gallery: its deck along the east wall, the stair up to it from the south (13 treads of 0.3 m), its three lamps, the bell */
  gallery: { x0: 24.6, x1: 28, z0: -6, z1: 34, y: 4 },
  stair: { z0: 34, z1: 44, n: 13 },
  glamps: [{ z: 26, ph: 0 }, { z: 14, ph: 2.2 }, { z: 2, ph: 4.4 }],
  gswing: { pivotY: 7.9, rope: 2.6, arc: 4.6, pool: 2.0 },
  bell: { x: 26.4, z: -5 },
  /** crates of lantern frames stacked on the gallery's rail side: behind one (from the watch lamp) the walker is out of its sight */
  gcover: { x: 25.4, hx: 0.7, hz: 1.1, zs: [27, 18.5, 10, 1.5] },
  /** the watch lamp on the floor below the gallery: it sweeps 90 deg (SE to NE) every 5 s, its beam 22 m long, +-8 deg */
  watch: { x: 12, z: 16, yaw: Math.PI / 2, sweep: Math.PI / 4, period: 10, r: 22, beam: (8 * Math.PI) / 180 },
  /** the keeper's door's shutters are open (all three lanterns floated): the alcove joins the walk */
  open: false,
};
/** the keeper's door's alcove and the culvert's bridge */
const sdG02Door = (x: number, z: number) => Math.min(
  sdBox(x, z, 0, (G02.culvert.z0 + G02.culvert.z1) / 2, G02.bridge.hw - 0.3, (G02.culvert.z1 - G02.culvert.z0) / 2 + 0.3),
  G02.open ? sdBox(x, z, 0, (G02.alcove.z0 + G02.culvert.z0) / 2, G02.alcove.hx - 0.45, (G02.culvert.z0 - G02.alcove.z0) / 2 - 0.4) : 99);
/** signed distance to the hall's walk: its floor south of the culvert, the bridge, the alcove once the shutters are up */
export function sdG02(x: number, z: number) {
  const H = G02.hall, z0 = G02.culvert.z1 + 0.2;
  return Math.min(sdBox(x, z, 0, (z0 + H.z1 - 0.5) / 2, H.x1 - 0.5, (H.z1 - 0.5 - z0) / 2), sdG02Door(x, z));
}
/** the hall's floor: level boards and flags; the culvert's bed under its water */
export function heightG02(x: number, z: number) {
  const C = G02.culvert;
  return z < C.z1 && z > C.z0 && Math.abs(x) > G02.bridge.hw ? C.y - 0.6 : 0;
}
/** where feet stand in the hall: the floor, or the gallery and its stair (PLATS) */
export function ceilG02() { return G02.wallH - 0.4; }
/** a lamplighter's place on its loop at arc length s (and its heading) */
export function loopAt(id: string, s: number) {
  const L = G02.loops[id];
  const lens = L.map((p, k) => { const q = L[(k + 1) % L.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), tot = lens.reduce((a, b) => a + b, 0);
  let t = ((s % tot) + tot) % tot;
  for (let k = 0; k < L.length; k++) {
    if (t <= lens[k]) { const p = L[k], q = L[(k + 1) % L.length], f = t / lens[k]; return { x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), len: tot }; }
    t -= lens[k];
  }
  return { x: L[0][0], z: L[0][1], yaw: 0, len: tot };
}
/** the swinging lamps at time t: each lamp's swing angle, where it hangs, and its pool on the floor (or on the gallery's deck) */
export function g02Lamps(t: number) {
  const S = G02.swing, GS = G02.gswing, w = (Math.PI * 2) / S.period;
  const one = (x: number, z: number, ax: number, ph: number, rope: number, arc: number, pool: number, y0: number) => {
    const a = (arc / 2 / rope) * Math.sin(w * t + ph), off = rope * Math.sin(a);
    return { a, ax, x: x + (ax ? off : 0), z: z + (ax ? 0 : off), y: S.pivotY - rope * Math.cos(a), px: x, pz: z, r: pool, y0, rope };
  };
  return [...G02.lamps.map((l) => one(l.x, l.z, l.ax, l.ph, S.rope, S.arc, S.pool, 0)),
    ...G02.glamps.map((l) => one((G02.gallery.x0 + G02.gallery.x1) / 2, l.z, 0, l.ph, GS.rope, GS.arc, GS.pool, G02.gallery.y))];
}
/** the watch lamp's beam heading at time t */
export const g02Watch = (t: number) => G02.watch.yaw - G02.watch.sweep * Math.sin((Math.PI * 2 * t) / G02.watch.period);
/** the watch lamp sees a point on the gallery: inside its reach, not behind a crate stack, and in its beam (+-8 deg), or on a lit cell
 *  within +-25 deg of it (`lit`: a gallery lamp's pool, or a lantern in hand) */
export function g02Watched(x: number, z: number, t: number, lit: boolean) {
  const W = G02.watch, C = G02.gcover, dx = x - W.x, dz = z - W.z, d = Math.hypot(dx, dz);
  if (d > W.r) return false;
  // behind cover: where the sight line crosses the stacks' near and far faces
  for (const cz of C.zs) for (const fx of [C.x - C.hx, C.x + C.hx]) { if (x <= fx) continue; const zz = W.z + (dz * (fx - W.x)) / dx; if (Math.abs(zz - cz) < C.hz) return false; }
  let da = Math.atan2(dx, dz) - g02Watch(t); da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
  return da < W.beam || (lit && da < (25 * Math.PI) / 180);
}
{
  // the Bell Gallery's deck and its stair (raised floors built down to the boards); the rails on the open side are colliders
  const Gl = G02.gallery, St = G02.stair, cx = (Gl.x0 + Gl.x1) / 2, hx = (Gl.x1 - Gl.x0) / 2, d = (St.z1 - St.z0) / St.n;
  PLATS.g02.push({ x: cx, z: (Gl.z0 + Gl.z1) / 2, hx, hz: (Gl.z1 - Gl.z0) / 2, rot: 0, top: Gl.y, bot: 0 });
  for (let k = 1; k <= St.n; k++) PLATS.g02.push({ x: cx, z: St.z1 - (k - 0.5) * d, hx, hz: d / 2, rot: 0, top: Math.min(Gl.y - 0.1, k * 0.3), bot: 0 });
}
/** the hall's colliders (SOLIDS is declared below: called once it is) */
function g02Solids() {
  const Gl = G02.gallery, St = G02.stair, cx = (Gl.x0 + Gl.x1) / 2, hx = (Gl.x1 - Gl.x0) / 2;
  SOLIDS.g02.b.push({ x: Gl.x0 - 0.08, z: (Gl.z0 + St.z0) / 2 - 0.5, hx: 0.1, hz: (St.z0 - Gl.z0) / 2 + 0.5, rot: 0 });
  // the stair's rail stops short of its foot, so the bottom tread is stepped onto from the floor
  SOLIDS.g02.b.push({ x: Gl.x0 - 0.08, z: (St.z0 + St.z1 - 2.2) / 2, hx: 0.1, hz: (St.z1 - 2.2 - St.z0) / 2, rot: 0 });
  // the gallery's north end (the bell's post) and the stair's top meet the wall
  SOLIDS.g02.b.push({ x: cx, z: Gl.z0 - 0.1, hx, hz: 0.12, rot: 0 });
  // the stall rows (each split by its gaps), the hooks' posts, the watch lamp's post
  for (const z of G02.rows) {
    let a = -G02.rowX;
    for (const g of [...G02.gaps, G02.rowX + 1.5]) { const b = g - 1.5; if (b > a) SOLIDS.g02.b.push({ x: (a + b) / 2, z, hx: (b - a) / 2, hz: 1.0, rot: 0 }); a = g + 1.5; }
  }
  for (const h of G02.hooks) SOLIDS.g02.c.push({ x: h.x, z: h.z, r: 0.3 });
  for (const z of G02.gcover.zs) SOLIDS.g02.b.push({ x: G02.gcover.x, z, hx: G02.gcover.hx, hz: G02.gcover.hz, rot: 0 });
  SOLIDS.g02.c.push({ x: G02.watch.x, z: G02.watch.z, r: 0.45 });
  SOLIDS.g02.b.push(G02_SHUT);
}
/** the keeper's door's shutters: a collider across the bridge's far end until all three are up */
export const G02_SHUT: Box = { x: 0, z: G02.culvert.z0 + 0.15, hx: G02.bridge.hw, hz: 0.2, rot: 0 };
/** the shutters go up (or down again, a New Journey): the collider goes, the alcove joins the walk */
export function g02Open(on: boolean) { G02.open = on; G02_SHUT.x = on ? 1e4 : 0; }
function placeG02(x: number, z: number) {
  if (z < G02.culvert.z0) return { id: 'G02', name: 'The Keeper\u2019s Door' };
  if (x > G02.gallery.x0 - 0.2 && z < G02.stair.z0 && z > G02.gallery.z0 - 1) return { id: 'G02', name: 'The Bell Gallery' };
  return z > 14 ? { id: 'G02', name: 'The Market Hall' } : { id: 'G02', name: 'The Lantern Walk' };
}

/** the lid over the camera in the walker's zone (FollowCam's tight boom) */
export function ceilAt(x: number, z: number) { return ZONE.cur === 'g02' ? ceilG02() : ZONE.cur === 'gym' ? ceilGym(x, z) : ZONE.cur === 'cave' ? ceilCave(x, z) : ZONE.cur === 'over' && GATE.g1 && onBridge(x, z) ? 3.4 : ZONE.cur === 'r03' && z > 137 && x < -1.5 ? 3.4 : 900; }

/** signed distance (m) to the walkable ground of the zone the walker is in: negative inside */
export function sdWalk(x: number, z: number) { return ZONE.cur === 'g02' ? sdG02(x, z) : ZONE.cur === 'cave' ? sdCave(x, z) : ZONE.cur === 'gym' ? sdGym(x, z) : ZONE.cur === 'r03' ? sdR03(x, z) : ZONE.cur === 't02' ? sdT02(x, z) : sdWalkOver(x, z); }
/** the ground's height (m) at (x, z), in the walker's zone */
export function heightAt(x: number, z: number) { return ZONE.cur === 'g02' ? heightG02(x, z) : ZONE.cur === 'cave' ? heightCave(x, z) : ZONE.cur === 'gym' ? heightGym(x, z) : ZONE.cur === 'r03' ? heightR03(x, z) : ZONE.cur === 't02' ? heightT02(x, z) : heightOver(x, z); }

// ---------------------------------------------------------------- shapes ----------------------------------------------------------------
/** signed distance (m) to the overworld's walkable ground: negative inside */
export function sdWalkOver(x: number, z: number) {
  let d = sdBox(x, z, (TOWN.x0 + TOWN.x1) / 2, (TOWN.z0 + TOWN.z1) / 2, (TOWN.x1 - TOWN.x0) / 2, (TOWN.z1 - TOWN.z0) / 2);
  d = Math.min(d, lineDist(x, z, ROUTE) - ROUTE_HW);
  d = Math.min(d, sdBox(x, z, (YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2, (YARD.x1 - YARD.x0) / 2, (YARD.z1 - YARD.z0) / 2));
  d = Math.min(d, sdBox(x, z, (JETTY.x0 + JETTY.x1) / 2, (JETTY.z0 + JETTY.z1) / 2, (JETTY.x1 - JETTY.x0) / 2, (JETTY.z1 - JETTY.z0) / 2));
  // Shepherd's Spur, the Old Ring's flat top, the lane to the barrow door, the bothy's yard
  if (x < 0) {
    d = Math.min(d, lineDist(x, z, SPUR) - SPUR_HW);
    d = Math.min(d, Math.hypot(x - RING.x, z - RING.z) - (RING.r + 6));
    d = Math.min(d, lineDist(x, z, BARROW_LANE) - 4);
    d = Math.min(d, Math.hypot(x - (BOTHY.x - 6), z - BOTHY.z) - 6);
    d = Math.min(d, lineDist(x, z, GROTTO_LANE) - 2.4);
  }
  // the bank: nobody walks into the river but on the jetty, and over Kingpost Bridge once it is open (S13)
  const bank = RIVER_X - 4.5 - x;
  const onJetty = sdBox(x, z, (JETTY.x0 + JETTY.x1) / 2, (JETTY.z0 + JETTY.z1) / 2, (JETTY.x1 - JETTY.x0) / 2, (JETTY.z1 - JETTY.z0) / 2) < 0.3;
  if (GATE.g1) {
    const br = sdBridge(x, z);
    if (br < 0.3) return Math.min(d, br);
  }
  return onJetty ? d : Math.max(d, -bank, z - (SEA_Z - 6));
}
/** the covered bridge's walkway (inside its walls, from the yard's edge to the far bank's end of the deck) */
const sdBridge = (x: number, z: number) => sdBox(x, z, (BRIDGE.x0 - 3 + BRIDGE.x1 - 1) / 2, BRIDGE.z, (BRIDGE.x1 - 1 - (BRIDGE.x0 - 3)) / 2, BRIDGE.hw - 0.45);
export const onBridge = (x: number, z: number) => x > BRIDGE.x0 - 0.5 && x < BRIDGE.x1 + 0.5 && Math.abs(z - BRIDGE.z) < BRIDGE.hw + 0.2;
/** the deck's top (world.ts builds it 0.4 thick at y 0.3) */
export const BRIDGE_DECK = 0.5;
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
  // (the barn's threshing apron: the trodden ground before its porch doors, wider than a house's doorstep)
  for (const b of BUILDINGS) if (b.kind !== 'coop') { const f = front(b, b.kind === 'barn' ? 10 : 3.2); d = Math.min(d, Math.hypot(x - f.x, z - f.z) - (b.kind === 'barn' ? 3.4 : 2.4)); }
  return d;
}
/** a point `k` metres out from a building's door */
export function front(b: Building, k: number): XZ { return { x: b.x + Math.sin(b.rot) * k, z: b.z + Math.cos(b.rot) * k }; }

/** the overworld's ground height (m) at (x, z): gentle meadows where people walk, hills to the west and north, the riverbed and the shore */
export function heightOver(x: number, z: number) {
  const out = sdWalkOver(x, z);
  let h = vnoise(x * 0.06, z * 0.06) * 0.25;
  // hills climb away from the walk, but never toward the river; round the Old Ring they stay low, so the spur top is open
  const westK = smooth(24, 4, x), dRing = Math.hypot(x - RING.x, z - RING.z), open = 0.35 + 0.65 * smooth(28, 70, dRing);
  h += smooth(1, 26, out) * (5 + 4 * fbm2(x * 0.035, z * 0.035)) * westK * open;
  h += smooth(-0.5, 2.5, out) * 0.35 * westK;
  // Shepherd's Spur climbs ~7 m to the ring (03: 8 -> 30 -> 18 m, compressed as the battle's scale is), and the barrow's mound
  h += 7 * smooth(95, 18, dRing);
  const dB = Math.hypot(x - BARROW.x, z - BARROW.z);
  if (dB < BARROW.r) h += BARROW.h * Math.cos((dB / BARROW.r) * Math.PI / 2) ** 1.2;
  // the grotto's knoll: the rock the R01 mouth is cut into rises behind it
  const dG = Math.hypot(x - (GROTTO.x - 5), z - GROTTO.z);
  if (dG < 14) h += 4.2 * smooth(14, 4, dG) * smooth(-2, 1, GROTTO.x - x) * smooth(0.2, 2.2, out);
  // the riverbed and the sea
  const w = sdWater(x, z);
  h = h * smooth(-1, 6, w) - smooth(4, -2.5, w) * 1.5;
  return h;
}
/** where a body stands: the ground, or a deck over it */
export function standY(x: number, z: number) {
  if (ZONE.cur === 'cave') return heightCave(x, z);
  if (ZONE.cur === 'gym') return heightGym(x, z);
  if (ZONE.cur === 'r03') return heightR03(x, z);
  if (ZONE.cur === 't02') return standT02(x, z);
  if (ZONE.cur === 'g02') return heightG02(x, z);
  if (GATE.g1 && onBridge(x, z)) return Math.max(BRIDGE_DECK, heightOver(x, z));
  if (x >= JETTY.x0 - 0.2 && x <= JETTY.x1 && z >= JETTY.z0 - 0.2 && z <= JETTY.z1 + 0.2) return Math.max(DECK_Y, heightAt(x, z));
  return heightAt(x, z);
}

// ---------------------------------------------------------------- colliders ----------------------------------------------------------------
/** what blocks a walker besides the walk's edge, per zone: building footprints, fences, rocks, trunks, the cave's pillars (people
 *  are added live) */
export const SOLIDS: Record<Zone, { c: Circle[]; b: Box[] }> = { over: { c: [], b: [] }, cave: { c: [], b: [] }, gym: { c: [], b: [] }, r03: { c: [], b: [] }, t02: { c: [], b: [] }, g02: { c: [], b: [] } };
/** world.ts and cave.ts register each footprint once they know the model's size (into the zone they build) */
export function addSolid(c: Circle, zone: Zone = 'over') { SOLIDS[zone].c.push(c); }
export function addBox(b: Box, zone: Zone = 'over') { SOLIDS[zone].b.push(b); }
g02Solids();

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

/** Move a walker of radius r from p by (dx, dz), sliding along whatever it meets. Returns the new point (p is changed). fy: the
 *  walker's feet height (the player, who hops): raised floors more than a step above it and low enough to meet the body block it;
 *  without it the feet are on the ground (people and Pokemon walk round the bale stacks and under the beam). */
export function moveWalker(p: XZ, dx: number, dz: number, r: number, extra: Circle[] = [], fy?: number) {
  const { c: SOLID_CIRCLES, b: SOLID_BOXES } = SOLIDS[ZONE.cur], PL = PLATS[ZONE.cur];
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let s = 0; s < steps; s++) {
    p.x += dx / steps; p.z += dz / steps;
    for (let it = 0; it < 2; it++) {
      for (const c of SOLID_CIRCLES) { const ox = p.x - c.x, oz = p.z - c.z, d = Math.hypot(ox, oz), m = c.r + r; if (d < m && d > 1e-5) { p.x = c.x + (ox / d) * m; p.z = c.z + (oz / d) * m; } }
      for (const c of extra) { const ox = p.x - c.x, oz = p.z - c.z, d = Math.hypot(ox, oz), m = c.r + r; if (d < m && d > 1e-5) { p.x = c.x + (ox / d) * m; p.z = c.z + (oz / d) * m; } }
      for (const b of SOLID_BOXES) boxPush(p, r, b);
      if (PL.length) { const y = fy ?? standY(p.x, p.z); for (const b of PL) if (b.top > y + STEP + 1e-3 && b.bot < y + 1.7) boxPush(p, r, b); }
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

/** Where a body of footprint radius r rests on ground h: on the lowest point under it (the centre and eight round its rim), sunk a
 *  little, so on a slope its downhill side meets the ground instead of floating and its uphill side goes into it */
export function settleY(h: (x: number, z: number) => number, x: number, z: number, r: number, sink = 0.08) {
  let lo = h(x, z);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; lo = Math.min(lo, h(x + Math.cos(a) * r * 0.8, z + Math.sin(a) * r * 0.8)); }
  return lo - sink * r;
}

/** which place a point is in (the HUD's location pennant) */
export function placeAt(x: number, z: number) {
  if (ZONE.cur === 'cave') {
    const H = CAVE.rooms[2];
    if (Math.hypot(x - H.x, z - H.z) < H.r + 2) return { id: 'D01', name: 'The Lintel Hall' };
    if (x > 1.5 && x < 14.5 && z > 12.5 && z < 24) return { id: 'D01', name: 'The Offering Niche' };
    return caveFloor(x, z) === 'a' ? { id: 'D01', name: 'The Ringbarrow' } : { id: 'D01', name: 'Ringbarrow Depths' };
  }
  if (ZONE.cur === 'gym') {
    const B = GYM.barn;
    if (z < B.z1 + 0.5) return { id: 'G01', name: 'The Threshing Barn' };
    const n = trackNear(x, z);
    return n.d < 0 && z > GYM.baleZ ? { id: 'G01', name: 'The Pens' } : { id: 'G01', name: 'Stampede Yard' };
  }
  if (ZONE.cur === 'r03') return placeR03(x, z);
  if (ZONE.cur === 't02') return placeT02(x, z);
  if (ZONE.cur === 'g02') return placeG02(x, z);
  if (GATE.g1 && onBridge(x, z)) return { id: 'R01', name: 'Kingpost Bridge' };
  if (z > TOWN.z0 - 2) return { id: 'T01', name: 'Brambleford' };
  if (Math.hypot(x - RING.x, z - RING.z) < RING.r + 8) return { id: 'R02', name: 'The Old Ring' };
  if (x < YARD.x0 - 1 && (lineDist(x, z, SPUR) < SPUR_HW + 2 || x < -60)) return { id: 'R02', name: 'Shepherd\u2019s Spur' };
  if (z < YARD.z1 + 4) return { id: 'R01', name: 'Kingpost Bridge' };
  return { id: 'R01', name: 'Wend Meadows' };
}
/** the tall-grass patch a point is in (its route's table), or null */
export const grassAt = (x: number, z: number) => ZONE.cur === 'r03' ? grassR03(x, z) : ZONE.cur !== 'over' ? null : GRASS.find((g) => Math.hypot(x - g.x, z - g.z) < g.r - 0.4) ?? null;
export const inGrass = (x: number, z: number) => !!grassAt(x, z);
