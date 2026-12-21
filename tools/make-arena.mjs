// Writes src/data/arenas.json (the sim's arenas: px, 40 px = 1 m) from layouts authored in metres. arena.json stays the Grove alone.
// Every layout is point-symmetric about the centre so neither spawn has the better side.   node tools/make-arena.mjs
// The sim reads: w, h, wall, spawns, obstacles (rock = cover / breakable, puddle = soaks, grass = hides), music.
// Everything else (id, name, desc, preview, and each obstacle's `prop`) is for the 3D side: src/battle/arenas/<id>.ts picks the look.
import fs from 'node:fs';
import path from 'node:path';

const PX = 40, WALL = 160;                          // 4 m wall band round the playable box
const UNBREAKABLE = 1e9;

function arena(meta, HX, HZ, layout) {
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
  return { ...meta, w: W, h: H, wall: WALL, spawns: [px(-22, 0), px(22, 0)], obstacles, weather: '' };
}

const out = [];

out.push(arena({ id: 'grove', name: 'Sunlit Grove', desc: 'A late-morning clearing ringed by autumn woods. Trunks and boulders for cover, ponds that soak, tall grass to hide in.', preview: 'assets/arenas/grove.jpg', music: '' }, 30, 22, (a) => {
  a.tree(-10, -9, 'Tree_2'); a.tree(-15, 9, 'Pine_1'); a.tree(-25, -14, 'Tree_4');
  a.boulder(-5, 6); a.boulder(-21, 4);
  a.rock(-16, -1, 'rock', 0.8); a.rock(-8, -3, 'rock', 0.8); a.rock(-26, 7, 'rock', 0.8); a.rock(-3, -13, 'rock', 0.8);
  a.log(-19, 14, 3.2, 0.15);
  a.pond(0, -15, 4);
  a.grass(-24, -16, 5); a.grass(-8, 16, 3.5); a.grass(-27, -3, 3);
}));

out.push(arena({ id: 'shore', name: 'Tidepool Shore', desc: 'Golden-hour beach with sea stacks, driftwood and tide pools. The surf rolls in on the north side.', preview: 'assets/arenas/shore.jpg', music: 'assets/music/sm-trainer.mp3' }, 30, 22, (a) => {
  a.boulder(-4, 6, 'stack'); a.boulder(-18, -5, 'stack');
  a.solid(-11, 12, 'stack', 0.9);
  a.rock(-14, 3, 'rock', 0.75); a.rock(-7, -6, 'rock', 0.75); a.rock(-26, -9, 'rock', 0.75); a.rock(-2, 15, 'rock', 0.75);
  a.log(-19, -15, 3.4, 0.45, 'driftwood'); a.log(-6, 18, 3, -0.25, 'driftwood');
  a.pond(-9, -12, 3.2); a.pond(-22, 12, 2.6);
  a.grass(-26, 17, 4); a.grass(-3, -18, 3.2); a.grass(-27, -2, 2.8);
}));

out.push(arena({ id: 'crater', name: 'Ember Crater', desc: 'The floor of a dormant volcano: basalt pillars, glowing fissures and steaming hot springs under a smoky red sky.', preview: 'assets/arenas/crater.jpg', music: 'assets/music/oras-rival.mp3' }, 30, 22, (a) => {
  a.tree(-10, -8, 'pillar'); a.tree(-17, 9, 'pillar'); a.tree(-25, -13, 'pillar');
  a.boulder(-5, 5, 'basalt'); a.boulder(-20, 6, 'basalt');
  a.rock(-15, -2, 'magma', 0.8); a.rock(-9, 3, 'magma', 0.8); a.rock(-27, 8, 'magma', 0.8); a.rock(-3, -12, 'magma', 0.8);
  a.pond(0, -14, 3.6); a.pond(-14, 14, 2.8);
  a.grass(-24, -15, 4.5); a.grass(-8, 16, 3.2); a.grass(-27, -4, 3);
}));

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
out.push(arena({ id: 'victory', name: 'Victory Road', desc: 'The torch-lit sand chamber of Victory Road. Carved stone pillars for cover, cave pools that soak, moss to hide in.', preview: 'assets/arenas/victory.jpg', music: 'assets/music/hgss-kanto-trainer.mp3' }, 30, 22, (a) => {
  a.solid(-11, -8, 'pillarA', 1.1); a.solid(-17, 7, 'pillarA', 1.1); a.solid(-25, -12, 'pillarA', 1.1);
  a.boulder(-5, 6, 'pillarB'); a.boulder(-20, 11, 'pillarB');
  a.rock(-15, -2, 'block', 0.8); a.rock(-8, -4, 'block', 0.8); a.rock(-27, 7, 'block', 0.8); a.rock(-3, -13, 'block', 0.8);
  a.pond(2, -14, 3.4); a.pond(-14, 15, 2.6);
  a.grass(-24, -16, 4); a.grass(-8, 16, 3.2); a.grass(-27, -3, 2.8);
}));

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

const dir = path.resolve(import.meta.dirname, '../src/data');
fs.writeFileSync(path.join(dir, 'arenas.json'), JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(dir, 'arena.json'), JSON.stringify({ ...out[0], music: '' }, null, 1));
console.log(out.map((a) => `${a.id}: ${a.w}x${a.h} px, ${a.obstacles.length} obstacles`).join('\n'));
