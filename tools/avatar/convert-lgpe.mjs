// Phase 0.1 of docs/customiser/README.md: convert Let's Go trainer rigs that PokeSolo's batchall.sh skipped, with
// PokeSolo's own pipeline (DDS -> PNG with ImageMagick + its dds2png.js, then Blender 3.2 + its patched io_gfbmdl), into
// a NEW folder. Nothing is written into the rip folders (the .gfbmdl and decoded PNGs go to <out>/src/<id>/) and the
// existing ../PokeSolo/assets/converted/ is never touched.
//   node tools/avatar/convert-lgpe.mjs [ids...] [--out ../PokeSolo/assets/converted-avatar] [--force]
// Rips are untrusted input: Blender runs with --background --factory-startup --disable-autoexec, and every path is an
// argument. BLENDER32 (env) overrides the Blender 3.2 executable.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const force = args.includes('--force'); if (force) args.splice(args.indexOf('--force'), 1);
const RIPS = path.resolve(ROOT, opt('--rips', '../PokeSolo/assets/LGPE-Trainers/chara/data/tr'));
const OUT = path.resolve(ROOT, opt('--out', '../PokeSolo/assets/converted-avatar'));
const TOOLS = path.resolve(ROOT, opt('--tools', '../PokeSolo/WEBSITE/engine/tools/gfbmdl'));
const BLENDER = opt('--blender', process.env.BLENDER32 ?? 'C:/Program Files/Blender Foundation/Blender 3.2/blender.exe');
// the six teen-skeleton donors of README Phase 0.1 (the Psychic in both of its versions)
const IDS = args.length ? args : ['tr0035_00_girlscout', 'tr0049_00_psychic', 'tr0049_02_psychic', 'tr0083_00_juvenilem', 'tr0084_00_juveniles', 'tr0089_00_blue', 'tr0090_00_fairy'];

if (path.resolve(OUT) === path.resolve(ROOT, '../PokeSolo/assets/converted')) throw new Error('refusing to write into assets/converted');
fs.mkdirSync(OUT, { recursive: true });

function decode(dds, png) {
  if (fs.existsSync(png) && fs.statSync(png).size > 0) return 'have';
  try { execFileSync('magick', [dds, png], { stdio: 'pipe' }); if (fs.statSync(png).size > 0) return 'magick'; } catch { /* BC1/BC3 behind a DX10 header */ }
  fs.rmSync(png, { force: true });
  try { execFileSync(process.execPath, [path.join(TOOLS, 'dds2png.js'), dds, png], { stdio: 'pipe' }); if (fs.statSync(png).size > 0) return 'own'; } catch { /* undecodable */ }
  fs.rmSync(png, { force: true });
  return 'fail';
}

let ok = 0, fail = 0;
for (const id of IDS) {
  const srcDir = path.join(RIPS, id), gfb = path.join(srcDir, `${id}.gfbmdl`), dst = path.join(OUT, `${id}.glb`);
  if (!fs.existsSync(gfb)) { console.log('MISS', id); fail++; continue; }
  if (fs.existsSync(dst) && !force) { console.log('HAVE', id); ok++; continue; }
  const work = path.join(OUT, 'src', id);
  fs.mkdirSync(work, { recursive: true });
  fs.copyFileSync(gfb, path.join(work, `${id}.gfbmdl`));
  const n = { magick: 0, own: 0, have: 0, fail: 0 };
  for (const f of fs.readdirSync(srcDir)) if (f.endsWith('.dds')) n[decode(path.join(srcDir, f), path.join(work, f.replace(/\.dds$/, '.png')))]++;
  // the temp name must end in .glb (Blender's exporter appends the extension otherwise)
  const tmp = path.join(OUT, `.tmp_${id}.glb`);
  fs.rmSync(tmp, { force: true });
  let log = '';
  try {
    log = execFileSync(BLENDER, ['--background', '--factory-startup', '--disable-autoexec', '--python', path.join(import.meta.dirname, 'convert-lgpe.py'), '--',
      path.join(work, `${id}.gfbmdl`), tmp, TOOLS], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
  } catch (e) { log = String(e.stdout ?? '') + String(e.stderr ?? ''); }
  const res = log.split(/\r?\n/).filter((l) => /RESULT|EXPORTED|IMPORT FAILED/.test(l)).join(' | ');
  if (fs.existsSync(tmp) && fs.statSync(tmp).size > 0) { fs.renameSync(tmp, dst); ok++; console.log('OK  ', id, JSON.stringify(n), res); }
  else { fs.rmSync(tmp, { force: true }); fail++; console.log('FAIL', id, JSON.stringify(n), res || log.slice(-800)); }
}
console.log(`=== done ok=${ok} fail=${fail} -> ${path.relative(ROOT, OUT)}`);
