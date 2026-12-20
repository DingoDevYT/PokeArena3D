// Pokemon portraits from PokeAPI's sprite repo (https://pokeapi.co/sprites -> github.com/PokeAPI/sprites): the HOME renders,
// 512 px with transparency, the same HOME models the 3D game uses. Cached in tools/src/pokeapi, copied to public/assets/hd/pokemon.
//   node tools/fetch-sprites.mjs        (then node tools/import-ui.mjs points the UI's portrait tables at them)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROSTER = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/roster.json'), 'utf8'));
const BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/';
const CACHE = path.join(ROOT, 'tools/src/pokeapi'), OUT = path.join(ROOT, 'public/assets/hd/pokemon');
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });

let bytes = 0;
for (const { id, dex } of ROSTER) {
  const n = String(+dex), cached = path.join(CACHE, `${n}.png`);
  if (!fs.existsSync(cached)) {
    const r = await fetch(BASE + `${n}.png`);
    if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${id}: not a PNG`);
    fs.writeFileSync(cached, buf);
  }
  // 256 px WebP: the HUD and the species picker (all ~1000 at once) never draw them bigger; the 512 px PNGs were 113 MB
  const out = path.join(OUT, `${dex}.webp`);
  if (!fs.existsSync(out)) execFileSync('magick', [cached, '-resize', '256x256', '-quality', '88', '-define', 'webp:alpha-quality=90', out]);
  bytes += fs.statSync(out).size;
}
console.log(`fetch-sprites done: ${ROSTER.length} HOME renders, ${(bytes / 1048576).toFixed(1)} MB as WebP`);
