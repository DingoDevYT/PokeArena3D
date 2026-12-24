// Audio sanity check (docs/improve/audio-audit.md §7.10; PLAN AU1 item 7). Node only, no ffmpeg. Exit code 1 on any failure.
//   node tools/audio-check.mjs
// Fails when:
//   - a sound the game names is missing on disk: MOVE_SFX moves and generic sounds (public/sim/sfx.js), VFX.sounds (vfx.js),
//     MOVE_BEHAVIOUR voices (move-behaviour.js + custom-species.js), the cue sounds src/audio/hooks.ts plays (CUE_SFX), the
//     menu, arena and trainer music (public/ui/world3d.js, src/data/arenas.json, trainers.json) and Flowery's;
//   - a track the game plays has no src/data/music.json entry, an entry's loop doesn't fit its file, or a buffer track's
//     loopEnd - loopStart isn't its measured loop length L (to 0.01 ms);
//   - src/data/audio-meta.json is stale: a sound file it doesn't list, or a row for a file that is gone (re-run
//     tools/audio-meta.mjs);
//   - one of the battle uiBlip signatures src/audio/hooks.ts maps (BATTLE_BLIPS) is no longer called that way in battle.js;
//   - a roster species has no cry file.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..'), PUB = path.join(ROOT, 'public');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const has = (p) => fs.existsSync(path.join(PUB, p.replace(/^\.?\//, '')));
const fails = [], info = [];
const fail = (s) => fails.push(s);

// the game's data, the way index.html loads it (classic scripts sharing window)
const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['public/sim/dex.js', 'public/sim/move-behaviour.js', 'public/sim/vfx.js', 'public/sim/sfx.js', 'public/ui/sprites.js', 'public/ui/world3d.js', 'public/sim/custom-species.js']) {
  try { vm.runInContext(rd(f), ctx, { filename: f }); } catch (e) { fail(`${f} did not load: ${e.message}`); }
}
const { MOVE_SFX = { moves: {}, generic: {} }, VFX = { sounds: {} }, MOVE_BEHAVIOUR = {}, MUSIC = {}, ARENAS = [], TRAINERS = [] } = ctx;

// ---- 1. every path the game names exists
const named = new Map(); // path -> first user
const need = (p, who) => { if (p && !named.has(p)) named.set(p, who); };
for (const [id, p] of Object.entries(MOVE_SFX.moves)) need(p, `MOVE_SFX.moves.${id}`);
for (const [id, p] of Object.entries(MOVE_SFX.generic)) need(p, `MOVE_SFX.generic.${id}`);
for (const [id, p] of Object.entries(VFX.sounds)) need(p, `VFX.sounds.${id}`);
for (const [id, b] of Object.entries(MOVE_BEHAVIOUR)) for (const v of [].concat(b?.voice ?? [])) need(v, `MOVE_BEHAVIOUR.${id}.voice`);
if (ctx.FLOWERY_HUH) need(ctx.FLOWERY_HUH, 'FLOWERY_HUH');
const hooks = rd('src/audio/hooks.ts');
const cueBlock = hooks.slice(hooks.indexOf('export const CUE_SFX'), hooks.indexOf('};', hooks.indexOf('export const CUE_SFX')));
for (const m of cueBlock.matchAll(/(\w+): '(assets\/[^']+)'/g)) need(m[2], `hooks.ts CUE_SFX.${m[1]}`);
const tracks = new Map();
const track = (p, who) => { if (p) { need(p, who); if (!tracks.has(p)) tracks.set(p, who); } };
for (const [k, p] of Object.entries(MUSIC)) track(p, `MUSIC.${k}`);
for (const a of ARENAS) track(a.music, `ARENAS ${a.id} (world3d.js)`);
for (const t of TRAINERS) track(t.music, `TRAINERS ${t.id} (world3d.js)`);
for (const a of JSON.parse(rd('src/data/arenas.json'))) track(a.music, `arenas.json ${a.id}`);
for (const t of JSON.parse(rd('src/data/trainers.json'))) track(t.music, `trainers.json ${t.id}`);
const flowery = rd('public/ui/render.js').match(/FLOWERY_MUSIC = '([^']+)'/)?.[1];
track(flowery, 'render.js FLOWERY_MUSIC');
const missing = [...named].filter(([p]) => !has(p));
for (const [p, who] of missing) fail(`missing file ${p} (${who})`);
for (const a of ARENAS) if (!a.music) fail(`arena ${a.id} has no music in world3d.js (online picks it at random: that fight would be silent)`);
info.push(`${named.size} sound paths named, ${missing.length} missing (${Object.keys(MOVE_SFX.moves).length} move entries, ${Object.keys(VFX.sounds).length} PMD sounds)`);

// ---- 2. music.json covers every track, and each loop fits
const MJ = JSON.parse(rd('src/data/music.json')).tracks;
for (const [p, who] of tracks) {
  const t = MJ[p];
  if (!t) { fail(`track ${p} (${who}) has no src/data/music.json entry (node tools/music-loops.mjs --write)`); continue; }
  if (!(t.loopStart >= 0 && t.loopEnd > t.loopStart + 5 && t.loopEnd <= t.dur + 0.01)) fail(`music.json ${p}: loop ${t.loopStart}..${t.loopEnd} doesn't fit its ${t.dur} s`);
  if (!Number.isFinite(t.lufs)) fail(`music.json ${p}: no loudness`);
}
// a sample-exact loop needs loopEnd - loopStart = the measured length L to well under a sample (audit §5.1 asks ±0.1 ms; the
// tool writes both to the µs, and a loop off by 0.4 ms clicks at every seam), so a hand-edited point can't slip through
const LOOP_TOL = 1e-5;
for (const [p, t] of Object.entries(MJ)) {
  if (t.kind !== 'buffer') continue;
  if (!(t.L > 5)) { fail(`music.json ${p}: a buffer track without its measured loop length L (node tools/music-loops.mjs --write)`); continue; }
  const d = t.loopEnd - t.loopStart - t.L;
  if (Math.abs(d) > LOOP_TOL) fail(`music.json ${p}: loopEnd - loopStart is ${(t.loopEnd - t.loopStart).toFixed(6)} s, ${(d * 1000).toFixed(3)} ms off the measured L ${t.L} (more than ${LOOP_TOL * 1000} ms: the seam would click)`);
}
for (const p of Object.keys(MJ)) if (!has(p)) fail(`music.json lists ${p}, which is gone`);
info.push(`${tracks.size} tracks played, ${Object.keys(MJ).length} in music.json (${Object.values(MJ).filter((t) => t.kind === 'buffer').length} looped as buffers)`);

// ---- 3. audio-meta.json is current
const META = JSON.parse(rd('src/data/audio-meta.json')).dirs;
let rows = 0, oneCh = 0;
for (const [d, { ext, files }] of Object.entries(META)) {
  const disk = new Set();
  const walk = (rel) => { for (const e of fs.readdirSync(path.join(PUB, 'assets', d, rel), { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(r); else if (/\.(mp3|ogg|wav|m4a)$/i.test(e.name)) disk.add(r.endsWith(ext) ? r.slice(0, -ext.length) : r); } };
  walk('');
  for (const k of disk) if (!(k in files)) fail(`audio-meta.json is stale: assets/${d}/${k} isn't measured (node tools/audio-meta.mjs)`);
  for (const k of Object.keys(files)) { rows++; if (files[k][3]) oneCh++; if (!disk.has(k)) fail(`audio-meta.json is stale: it lists assets/${d}/${k}, which is gone`); }
}
info.push(`audio-meta.json: ${rows} files measured, ${oneCh} one-channel rips (downmixed to mono at decode)`);

// ---- 4. the battle uiBlip signatures still match battle.js
const battle = rd('public/sim/battle.js');
const sigs = [...hooks.matchAll(/k: '(\w+)', call: (["'])(uiBlip\(.*?\))\2/g)].map((m) => ({ k: m[1], call: m[3] }));
if (sigs.length !== 9) fail(`hooks.ts BATTLE_BLIPS: expected 9 signatures, read ${sigs.length}`);
for (const s of sigs) if (!battle.includes(s.call)) fail(`battle.js no longer calls ${s.call} (hooks.ts BATTLE_BLIPS ${s.k}): the cue would never play`);
// and nothing else in battle.js calls uiBlip in a way the table doesn't know (it would play a menu blip in a fight)
const calls = [];
for (let i = battle.indexOf('uiBlip('); i >= 0; i = battle.indexOf('uiBlip(', i + 7)) {
  if (/function\s+$/.test(battle.slice(Math.max(0, i - 12), i))) continue; // the definition
  let d = 0, j = i + 6;
  for (; j < battle.length; j++) { if (battle[j] === '(') d++; else if (battle[j] === ')' && --d === 0) break; }
  calls.push(battle.slice(i, j + 1));
}
const unknown = calls.filter((c) => !sigs.some((s) => c.startsWith(s.call)));
for (const c of unknown) fail(`battle.js calls ${c}, which hooks.ts BATTLE_BLIPS doesn't map`);
info.push(`${sigs.length} battle blip signatures, ${calls.length} uiBlip calls in battle.js, ${unknown.length} unmapped`);

// ---- 5. every roster species has a cry
const roster = JSON.parse(rd('src/data/roster.json'));
const noCry = roster.filter((r) => { const sp = ctx.DEX?.species?.[r.id]; const id = sp?.isMega ? sp.baseSpecies : r.id; return !has(`assets/cry/${id}.mp3`); }).map((r) => r.id);
for (const id of noCry) fail(`no cry for ${id}`);
info.push(`${roster.length} roster species, ${noCry.length} without a cry`);

for (const l of info) console.log(l);
if (fails.length) { console.log(`\nFAIL (${fails.length}):`); for (const f of fails.slice(0, 60)) console.log('  ' + f); if (fails.length > 60) console.log(`  ... and ${fails.length - 60} more`); process.exit(1); }
console.log('\nOK: 0 missing, music.json and audio-meta.json current, battle blips match battle.js');
