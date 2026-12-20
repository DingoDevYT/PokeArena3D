// Headless CPU-vs-CPU battles on the 3D arena with the Red/Blue roster: proves the sim runs and reports time per KO.
//   node tools/sim-check.mjs [battles=10] [tier=champion]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const N = +(process.argv[2] || 10), tier = process.argv[3] || 'champion';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ctx = { window: {}, console, Math, performance, setTimeout, localStorage: { getItem: () => null, setItem() {} }, Audio: class { play() { return Promise.resolve(); } } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core', 'dex', 'move-behaviour', 'vfx', 'sfx', 'sprites', 'battle']) vm.runInContext(read(`public/sim/${f}.js`), ctx, { filename: f + '.js' });
vm.runInContext('this.getB = () => B; AUDIO.muted = true;', ctx);
const ARENA = JSON.parse(read('src/data/arena.json')), T = JSON.parse(read('src/data/trainers.json'));

// every move the roster can learn must have a behaviour entry or a PMDO fallback (lasers need LASERS numbers)
const D = ctx.DEX, roster = JSON.parse(read('src/data/roster.json'));
const learn = new Set(roster.flatMap((r) => D.species[r.id].learnset).filter((m) => D.moves[m] && !D.moves[m].banned));
const noMB = [...learn].filter((m) => !ctx.MOVE_BEHAVIOUR[m]);
if (noMB.length) console.log(`note: ${noMB.length} learnable moves use the PMDO fallback archetype: ${noMB.slice(0, 12).join(', ')}${noMB.length > 12 ? '...' : ''}`);
for (const t of T) for (const s of t.team) { if (!D.species[s.species]) throw new Error('species ' + s.species); if (s.item && !D.items[s.item.toLowerCase().replace(/[^a-z0-9]/g, '')]) console.log('unknown item', s.item); }

let kos = 0, time = 0, errors = 0, timeouts = 0;
for (let i = 0; i < N; i++) {
  const a = T[i % 2], b = T[(i + 1) % 2];
  try {
    ctx.startBattle({ arena: ARENA, player: { name: a.name, cpu: true, tier, team: a.team }, cpu: { name: b.name, cpu: true, tier, team: b.team } });
    const B = ctx.getB();
    let t = 0;
    while (!B.over && t < 1800) { ctx.updateBattle(1 / 60); if (B.choose) ctx.confirmChoose(); t += 1 / 60; for (const s of B.sides) for (const m of s.team) if (!Number.isFinite(m.hp)) throw new Error('hp NaN on ' + m.sp.id); }
    const k = 12 - B.sides.reduce((n, s) => n + s.team.filter((m) => !m.fainted).length, 0);
    if (!B.over) timeouts++;
    kos += k; time += B.time;
    console.log(`${a.name.padEnd(5)} vs ${b.name.padEnd(5)} ${B.over ? 'winner ' + B.sides[B.winner].name : 'TIMEOUT'}  ${B.time.toFixed(0)}s  ${k} KOs`);
  } catch (e) { errors++; console.log('ERROR', e.stack.split('\n').slice(0, 4).join(' | ')); }
}
console.log(`\n${N} battles, ${errors} errors, ${timeouts} timeouts, avg ${(time / Math.max(1, kos)).toFixed(1)} s per KO`);
if (errors) process.exit(1);
