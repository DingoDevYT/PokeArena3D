// Keep the repo (and so the GitHub Pages site, built from it) under Pages' 1 GB: list the model files the game never
// loads in a generated block of .gitignore. They stay on disk for local fallbacks. Re-run after a roster / bake change.
//   Pokemon-3D-api: only species with no SV model and either no HOME bake or a full clip set of their own (models.ts
//   loadSvIndex). SV: only each dex number's base file (models/sv/index.json base).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'), M = path.join(ROOT, 'public/models');
const read = (f) => JSON.parse(fs.readFileSync(path.join(M, f), 'utf8'));
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/roster.json'), 'utf8'));
const sv = read('sv/index.json'), p3d = read('p3d/index.json').files, home = new Set(read('home/index.json'));
const svUsed = new Set(Object.values(sv.base));
// species models.ts keeps on their Pokemon-3D-api model even with a HOME bake (HOME_SKIP: Spiritomb, Magnezone)
const skipSrc = fs.readFileSync(path.join(ROOT, 'src/engine/models.ts'), 'utf8').match(/HOME_SKIP = new Set\(\[([^\]]*)\]\)/)?.[1] ?? '';
const homeSkip = new Set([...skipSrc.matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1]));
const p3dUsed = new Set(roster.filter((r) => { const k = String(+r.dex); return !sv.base[k] && p3d[k] && (!home.has(r.dex) || homeSkip.has(r.id) || (p3d[k].clips ?? 0) >= 5); }).map((r) => String(+r.dex)));
const lines = [
  ...fs.readdirSync(path.join(M, 'p3d')).filter((f) => f.endsWith('.glb') && !p3dUsed.has(f.replace('.glb', ''))).map((f) => `/public/models/p3d/${f}`),
  ...fs.readdirSync(path.join(M, 'sv')).filter((f) => f.endsWith('.glb') && !svUsed.has(f.replace('.glb', ''))).map((f) => `/public/models/sv/${f}`),
];
const START = '# --- tools/deploy-ignore.mjs: models the game never loads (generated) ---', END = '# --- end generated ---';
const gi = path.join(ROOT, '.gitignore'), cur = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
const kept = cur.includes(START) ? cur.slice(0, cur.indexOf(START)) + cur.slice(cur.indexOf(END) + END.length).replace(/^\n/, '') : cur;
fs.writeFileSync(gi, `${kept.trimEnd()}\n${START}\n${lines.join('\n')}\n${END}\n`);
console.log(`p3d used ${p3dUsed.size}, ignored ${lines.length} files`);
