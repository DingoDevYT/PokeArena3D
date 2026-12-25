// Writes src/data/arenas.json (the sim's arenas: px, 40 px = 1 m) from layouts authored in metres. arena.json stays the Grove alone.
// Every layout is point-symmetric about the centre so neither spawn has the better side.   node tools/make-arena.mjs
// The sim reads: w, h, wall, spawns, obstacles (rock = cover / breakable, puddle = soaks, grass = hides), music.
// Everything else (id, name, desc, preview, and each obstacle's `prop`) is for the 3D side: src/battle/arenas/<id>.ts picks the look.
// Terrain (ledges, plateaus, ramps): `terrain` is ground height on a 0.5 m grid over the box (tools/lib/terrain.mjs has the
// format; the sim's rules are in tools/sim-terrain.mjs). A Let's Go rip bakes it from its built map (run tools/build-maps.mjs
// first); a code-built arena gives a height function here and its 3D ground is raised from the same data. Flat arenas have none.
// After this, tools/sync-arenas-ui.mjs copies the arenas into public/ui/world3d.js.
import fs from 'node:fs';
import path from 'node:path';
import { grid, encode, bakeGlb, sample, isFlat, ascii } from './lib/terrain.mjs';

const PX = 40, WALL = 160;                          // 4 m wall band round the playable box
const UNBREAKABLE = 1e9;
const ROOT = path.resolve(import.meta.dirname, '..');

// ---- terrain shapes (metres, arena coordinates: x east, z south, centred on the box) ----
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const sdRound = (x, z, hx, hz, rr) => { const qx = Math.abs(x) - hx + rr, qz = Math.abs(z) - hz + rr; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rr; };
/** A flat-topped rock shelf h high (rounded rectangle, half sizes hx, hz): cliffs all round but for one ramp running out of
 *  it from its centre line along (dx, dz), w wide and len long, sloping from the top down to the floor. */
const shelf = (cx, cz, hx, hz, h, ramp) => (x, z) => {
  const lx = x - cx, lz = z - cz;
  let v = sdRound(lx, lz, hx, hz, 1.2) < 0 ? h : 0;
  if (ramp) {
    const { dx, dz, w, len } = ramp, edge = Math.abs(dx) * hx + Math.abs(dz) * hz, s = lx * dx + lz * dz - edge, u = Math.abs(-lx * dz + lz * dx);
    if (u < w / 2 && s > -1 && s < len) v = Math.max(v, h * Math.min(1, 1 - s / len));
  }
  return v;
};
/** A soft sand dune: a smooth mound h high, an ellipse of radii rx, rz turned by ang (walkable all over). */
const dune = (cx, cz, rx, rz, h, ang = 0) => (x, z) => {
  const c = Math.cos(ang), s = Math.sin(ang), lx = (x - cx) * c + (z - cz) * s, lz = -(x - cx) * s + (z - cz) * c;
  return h * sstep(1, 0.15, Math.hypot(lx / rx, lz / rz));
};
/** Point-symmetric terrain from the shapes of one half (each shape also turned 180 degrees about the centre). */
const terrainOf = (...shapes) => (x, z) => Math.max(0, ...shapes.map((f) => Math.max(f(x, z), f(-x, -z))));

function arena(meta, HX, HZ, layout, terrain) {
  const W = HX * 2 * PX + WALL * 2, H = HZ * 2 * PX + WALL * 2;
  const px = (x, z) => [Math.round(W / 2 + x * PX), Math.round(H / 2 + z * PX)];
  const obstacles = [];
  const sym = (fn) => (x, z, ...a) => { fn(x, z, ...a); if (x !== 0 || z !== 0) fn(-x, -z, ...a); };
  const api = {
    // unbreakable round cover: trunks, pillars, planters, statues (r in metres)
    solid: sym((x, z, prop, r = 0.75) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: Math.round(r * PX), hp: UNBREAKABLE, prop }); }),
    tree: sym((x, z, prop) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: 30, hp: UNBREAKABLE, prop }); }),
    boulder: sym((x, z, prop = 'boulder') => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: 52, hp: UNBREAKABLE, prop }); }),
    // breakable (3 hits): rocks, ice blocks, crates, cafe tables
    rock: sym((x, z, prop = 'rock', r = 0.8) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: Math.round(r * PX), prop }); }),
    // a chain of small colliders along a line: driftwood, benches
    log: sym((x, z, len, ang, prop = 'log') => {
      const n = Math.round(len / 0.85), id = `log${obstacles.length}`;
      for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * len; const [a, b] = px(x + Math.cos(ang) * t, z + Math.sin(ang) * t); obstacles.push({ kind: 'rock', x: a, y: b, r: 18, hp: UNBREAKABLE, prop, log: id, len, ang }); }
    }),
    pond: sym((x, z, r) => { const [a, b] = px(x, z); obstacles.push({ kind: 'puddle', x: a, y: b, r: r * PX, prop: 'pond' }); }),
    grass: sym((x, z, r) => { const [a, b] = px(x, z); obstacles.push({ kind: 'grass', x: a, y: b, r: r * PX }); }),
  };
  layout(api);
  const a = { ...meta, w: W, h: H, wall: WALL, spawns: [px(-22, 0), px(22, 0)], obstacles, weather: '' };
  if (terrain) Object.defineProperty(a, 'make', { value: { HX, HZ, terrain } });   // baked below, not written
  return a;
}

const out = [];

out.push(arena({ id: 'grove', name: 'Sunlit Grove', desc: 'A late-morning clearing ringed by autumn woods. Trunks and boulders for cover, ponds that soak, tall grass to hide in.', preview: 'assets/arenas/grove.jpg', music: 'assets/music/sm-rival.mp3' }, 30, 22, (a) => {
  a.tree(-10, -9, 'Tree_2'); a.tree(-15, 9, 'Pine_1'); a.tree(-25, -14, 'Tree_4');
  a.boulder(-5, 6); a.boulder(-21, 4);
  a.rock(-16, -1, 'rock', 0.8); a.rock(-8, -3, 'rock', 0.8); a.rock(-26, 7, 'rock', 0.8); a.rock(-3, -13, 'rock', 0.8);
  a.log(-19, 14, 3.2, 0.15);
  a.pond(0, -15, 4);
  a.grass(-24, -16, 5); a.grass(-8, 16, 3.5); a.grass(-27, -3, 3);
}));

// Terrain: two low sand dunes to fight over and two sandstone shelves (1.5 m, cliffs on three sides, a sand ramp down the fourth)
out.push(arena({ id: 'shore', name: 'Tidepool Shore', desc: 'Golden-hour beach with sea stacks, driftwood, dunes and tide pools. Sandstone shelves give the high ground; the surf rolls in on the north side.', preview: 'assets/arenas/shore.jpg', music: 'assets/music/sm-trainer.mp3' }, 30, 22, (a) => {
  a.boulder(-4, 6, 'stack'); a.boulder(-19, -4, 'stack');
  a.solid(-10.5, 13, 'stack', 0.9);
  a.rock(-14, 2.5, 'rock', 0.75); a.rock(-6, -6, 'rock', 0.75); a.rock(-26, -9, 'rock', 0.75); a.rock(-2, 15, 'rock', 0.75);
  a.log(-25, -16, 3.4, 0.45, 'driftwood'); a.log(-6, 18, 3, -0.25, 'driftwood');
  a.pond(-6.5, -12, 2.8); a.pond(-22, 12, 2.6);
  a.grass(-26, 17, 4); a.grass(-2, -18.5, 3); a.grass(-27, -2, 2.8);
}, terrainOf(
  shelf(-15, -16, 4.2, 3.2, 1.5, { dx: 0, dz: 1, w: 3.4, len: 4.5 }),
  dune(-15, 8.5, 5.5, 3.8, 1.0, 0.35),
  dune(-2, -2, 3.4, 2.4, 0.5, -0.6),
)));

// Terrain: a basalt rim step (1.3 m) along the north and south edges, two ramps up each
out.push(arena({ id: 'crater', name: 'Ember Crater', desc: 'The floor of a dormant volcano: a raised basalt rim, pillars, glowing fissures and steaming hot springs under a smoky red sky.', preview: 'assets/arenas/crater.jpg', music: 'assets/music/oras-rival.mp3' }, 30, 22, (a) => {
  a.tree(-10, -8, 'pillar'); a.tree(-17, 9, 'pillar'); a.tree(-25, -13, 'pillar');
  a.boulder(-5, 5, 'basalt'); a.boulder(-20, 6, 'basalt');
  a.rock(-15, -2, 'magma', 0.8); a.rock(-9, 3, 'magma', 0.8); a.rock(-27, 8, 'magma', 0.8); a.rock(-3, -12, 'magma', 0.8);
  a.pond(0, -13.5, 3.4); a.pond(-14, 14, 2.8);
  a.grass(-24, -14.5, 3.8); a.grass(-8, 15, 3); a.grass(-27, -4, 3);
}, terrainOf((x, z) => {
  const top = -22 + 3.5;                                              // the north rim's edge
  if (z <= top) return 1.3;
  for (const [x0, x1] of [[-16, -12], [20, 24]]) if (x > x0 && x < x1 && z < top + 4) return 1.3 * (1 - (z - top) / 4);
  return 0;
})));

out.push(arena({ id: 'pass', name: 'Frostpeak Pass', desc: 'A snowbound mountain pass at dusk: frosted pines, ice boulders, meltwater pools and an aurora overhead.', preview: 'assets/arenas/pass.jpg', music: 'assets/music/bw-rival.mp3' }, 30, 22, (a) => {
  a.tree(-12, -7, 'Pine_2'); a.tree(-18, 10, 'Pine_4'); a.tree(-26, -15, 'Pine_1');
  a.boulder(-6, 8, 'ice'); a.boulder(-21, -6, 'ice');
  a.rock(-16, -3, 'ice', 0.8); a.rock(-9, -1, 'ice', 0.8); a.rock(-27, 9, 'ice', 0.8); a.rock(-2, -14, 'ice', 0.8);
  a.pond(2, -13, 3.4); a.pond(-20, 16, 2.4);
  a.grass(-25, 6, 4); a.grass(-10, 17, 3); a.grass(-5, -4, 2.2);
}));

out.push(arena({ id: 'plaza', name: 'Lumiose Plaza', desc: 'An evening city square ringed by cream stone terraces, with a fountain, café tables and a lit tower over the rooftops.', preview: 'assets/arenas/plaza.jpg', music: 'assets/music/xy-trainer.mp3' }, 30, 22, (a) => {
  a.solid(0, 0, 'fountain', 1.1);
  a.solid(-11, -8, 'planter', 1.1); a.solid(-17, 5, 'planter', 1.1); a.solid(-24, -11, 'planter', 1.1);
  a.solid(-15, -14, 'lamp', 0.45); a.solid(-6, 11, 'lamp', 0.45);
  a.log(-8, 5, 2.6, 0.1, 'bench');
  a.rock(-14, -3, 'cafe', 0.8); a.rock(-7, -13, 'crate', 0.75); a.rock(-26, 8, 'cafe', 0.8); a.rock(-3, 14, 'crate', 0.75);
  a.pond(0, 0, 3.6); a.pond(-13, 15, 2.2);
  a.grass(-24, -15, 3.6); a.grass(-9, 16.5, 3); a.grass(-27, -3, 2.6);
}));

// ---- Let's Go map rips (tools/build-maps.mjs): the obstacle props name the template cut from the map ----
// Victory Road: real terrain, baked from the map. A Z-shaped sandstone plateau (2.65 m) fills the middle of the chamber, its
// two wings ramped down toward each spawn; the lower sand floor runs all round it. Cover on both levels, a pool in each of
// the floor's two little pits, moss on the plateau and in the corners.
out.push(arena({ id: 'victory', name: 'Victory Road', desc: 'The torch-lit sand chamber of Victory Road: a high sandstone plateau with ramps, carved pillars for cover, cave pools that soak, moss to hide in.', preview: 'assets/arenas/victory.jpg', music: 'assets/music/hgss-kanto-trainer.mp3' }, 30, 22, (a) => {
  a.solid(-2, -12, 'pillarA', 1.1); a.solid(0, -19.5, 'pillarA', 1.1);
  a.boulder(-17, -6, 'pillarB');
  a.rock(-25, -7, 'block', 0.8); a.rock(-12, -14, 'block', 0.8); a.rock(12, -13, 'block', 0.8); a.rock(-3, 4, 'block', 0.8);
  a.pond(-18, -15.5, 1.7); a.pond(25, -14, 1.8);
  a.grass(0, 0, 2.6); a.grass(-24, -10.5, 2.6); a.grass(8, 20, 2.4);
}, { glb: 'victory' }));

out.push(arena({ id: 'plant', name: 'Power Plant', desc: 'The generator hall of an abandoned power plant. Humming generators for cover, oil drums that break, coolant spills that soak.', preview: 'assets/arenas/plant.jpg', music: 'assets/music/xy-rival.mp3' }, 30, 22, (a) => {
  a.solid(-10, -8, 'gen', 1.8); a.solid(-18, 8, 'gen', 1.8); a.solid(-5, 12, 'gen', 1.8);
  a.rock(-15, -1, 'drums', 0.9); a.rock(-8, 2, 'drums', 0.9); a.rock(-26, -9, 'drums', 0.9); a.rock(-3, -14, 'drums', 0.9); a.rock(-26, 8, 'drums', 0.9);
  a.pond(1, -13, 3.2); a.pond(-14, 16, 2.4);
  a.grass(-25, 15, 3.6); a.grass(-9, -17, 3); a.grass(-27, -3, 2.6);
}));

out.push(arena({ id: 'tower', name: 'Pokémon Tower', desc: 'The haunted graveyard floor of a tower of memorials. Great gravestones for cover, little ones that crumble, spirit pools, pale grass.', preview: 'assets/arenas/tower.jpg', music: 'assets/music/spl-elite4.mp3' }, 30, 22, (a) => {
  a.solid(-10, -9, 'tomb', 1.3); a.solid(-17, 9, 'tomb', 1.3); a.solid(-25, -13, 'tomb', 1.3);
  a.boulder(-5, 6, 'tomb'); a.boulder(-21, 3, 'tomb');
  a.rock(-15, -2, 'tombB', 0.8); a.rock(-9, 2, 'tombB', 0.8); a.rock(-27, 8, 'tombB', 0.8); a.rock(-3, -13, 'tombB', 0.8);
  a.pond(0, -15, 3.4); a.pond(-13, 15, 2.6);
  a.grass(-25, -16, 4); a.grass(-9, 16, 3); a.grass(-27, -3, 2.6);
}));

// Terrain: two temple terraces of cut sandstone (1.5 m, cliffs on three sides, a worn stair-ramp down the fourth toward the
// middle, a column standing on each) and three soft dunes. Oases (the puddles) sit mid-way along the long edges.
out.push(arena({ id: 'ruins', name: 'Mirage Ruins', desc: 'Sun-scorched desert ruins. Columns and hoodoos for cover, clay urns that shatter, oases that soak, stone terraces to climb.', preview: 'assets/arenas/ruins.jpg', music: 'assets/music/bw2-kanto-gym-leader.mp3' }, 30, 22, (a) => {
  a.solid(-15.5, -15.6, 'column', 0.75); a.solid(-10, 9, 'column', 0.75); a.solid(-24, -6, 'column', 0.75);
  a.boulder(-5, 4, 'hoodoo'); a.boulder(-26, 12.5, 'hoodoo');
  a.rock(-15, -1, 'urn', 0.7); a.rock(-9, -2.5, 'rubble', 0.8); a.rock(-27, -10, 'urn', 0.7); a.rock(-7, 14.5, 'rubble', 0.8);
  a.log(-17, 5.5, 3.4, 0.3, 'fallen');
  a.pond(0, -15, 3.2);
  a.grass(-24, -14.5, 3.4); a.grass(-13.5, 16.5, 2.8); a.grass(-28, 3, 2.4);
}, terrainOf(
  shelf(-13, -14.5, 5, 3.2, 1.5, { dx: 0, dz: 1, w: 3.6, len: 4.5 }),
  dune(-21, 11, 5.5, 3.2, 1.0, 0.35),
  dune(6, 7.5, 3.2, 2.2, 0.55, 0.9),
)));

// A cherry-blossom shrine on a spring night: a torii across the lane in front of each spawn, stone lanterns and old cherry
// trees for cover, sake barrels that break, a koi pond each side, bamboo grass, a bamboo fence. Flat: the raked-gravel court.
out.push(arena({ id: 'shrine', name: 'Blossom Shrine', desc: 'A hillside shrine on a spring night. Torii, lanterns and cherry trees for cover, sake barrels that break, koi ponds that soak.', preview: 'assets/arenas/shrine.jpg', music: 'assets/music/sm-rival.mp3' }, 30, 22, (a) => {
  a.solid(-13, -2.1, 'torii', 0.42); a.solid(-13, 2.1, 'torii', 0.42);
  a.solid(-7, -6.5, 'lantern', 0.55); a.solid(-19.5, 8.5, 'lantern', 0.55); a.solid(-26, -11, 'lantern', 0.55);
  a.tree(-17, -9, 'sakura'); a.tree(-4, 8, 'sakura');
  a.rock(-17, 3.2, 'taru', 0.75); a.rock(-27, 6.5, 'taru', 0.75); a.rock(-10, -15, 'taru', 0.75); a.rock(-6.5, 1.5, 'taru', 0.75);
  a.log(-21, 15.6, 3.4, 0.2, 'takegaki');
  a.pond(-3, -14, 3.4);
  a.grass(-25, -16.5, 3.6); a.grass(-12, 15.5, 3); a.grass(-28.2, -3, 2.3);
}));

// ground height: baked from the built map (Let's Go rips) or sampled from the layout's shapes; TERRAIN_ASCII=1 prints each
for (const a of out) {
  const m = a.make; if (!m) continue;
  const g = grid(m.HX, m.HZ);
  const hm = m.terrain.glb ? await bakeGlb(path.join(ROOT, 'public/world/maps', m.terrain.glb + '.glb'), g) : sample(g, m.terrain);
  if (!isFlat(hm)) a.terrain = encode(hm, g, a);
  if (process.env.TERRAIN_ASCII) console.log(`${a.id} (# cliff)\n${ascii(hm, g)}`);
}

const dir = path.resolve(import.meta.dirname, '../src/data');
fs.writeFileSync(path.join(dir, 'arenas.json'), JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(dir, 'arena.json'), JSON.stringify({ ...out[0], music: '' }, null, 1));
console.log(out.map((a) => `${a.id}: ${a.w}x${a.h} px, ${a.obstacles.length} obstacles`).join('\n'));
