// Writes src/data/arena.json (the sim's arena: px, 40 px = 1 m) from a layout authored in metres.
// Point-symmetric about the centre so neither spawn has the better side.   node tools/make-arena.mjs
import fs from 'node:fs';
import path from 'node:path';

const PX = 40, HX = 30, HZ = 22, WALL = 160;          // playable 60 x 44 m inside a 4 m wall band
const W = HX * 2 * PX + WALL * 2, H = HZ * 2 * PX + WALL * 2;
const px = (x, z) => [Math.round(W / 2 + x * PX), Math.round(H / 2 + z * PX)];
const obstacles = [];
const sym = (fn) => (x, z, ...a) => { fn(x, z, ...a); fn(-x, -z, ...a); };
// prop: what the 3D arena draws there. rock hp 1e9 = unbreakable cover (trunks, boulders, logs)
const tree = sym((x, z, kind) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: 30, hp: 1e9, prop: kind }); });
const boulder = sym((x, z) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: 52, hp: 1e9, prop: 'boulder' }); });
const rock = sym((x, z) => { const [a, b] = px(x, z); obstacles.push({ kind: 'rock', x: a, y: b, r: 32, prop: 'rock' }); });
const log = sym((x, z, len, ang) => {
  const n = Math.round(len / 0.85), id = `log${obstacles.length}`;
  for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * len; const [a, b] = px(x + Math.cos(ang) * t, z + Math.sin(ang) * t); obstacles.push({ kind: 'rock', x: a, y: b, r: 18, hp: 1e9, prop: 'log', log: id, len, ang }); }
});
const pond = sym((x, z, r) => { const [a, b] = px(x, z); obstacles.push({ kind: 'puddle', x: a, y: b, r: r * PX, prop: 'pond' }); });
const grass = sym((x, z, r) => { const [a, b] = px(x, z); obstacles.push({ kind: 'grass', x: a, y: b, r: r * PX }); });

tree(-10, -9, 'Tree_2'); tree(-15, 9, 'Pine_1'); tree(-25, -14, 'Tree_4');
boulder(-5, 6); boulder(-21, 4);
rock(-16, -1); rock(-8, -3); rock(-26, 7); rock(-3, -13);
log(-19, 14, 3.2, 0.15);
pond(0, -15, 4);
grass(-24, -16, 5); grass(-8, 16, 3.5); grass(-27, -3, 3);

const arena = { id: 'grove', name: 'Sunlit Grove', w: W, h: H, wall: WALL, spawns: [px(-22, 0), px(22, 0)], obstacles, weather: '', music: '' };
fs.writeFileSync(path.resolve(import.meta.dirname, '../src/data/arena.json'), JSON.stringify(arena, null, 1));
console.log(`arena ${W}x${H} px (${HX * 2}x${HZ * 2} m playable), ${obstacles.length} obstacles`);
