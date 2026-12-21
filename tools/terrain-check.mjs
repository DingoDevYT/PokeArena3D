// Headless CPU-vs-CPU battles on the terrain arenas (ledges, plateaus, ramps): every fight must finish, nobody may stand on a
// cliff face or end up inside one, and CPUs must not get stuck walking into cliffs. Also prints how much of each fight was
// spent on high ground and how often fighters dropped off a ledge.   node tools/terrain-check.mjs [battles per arena=6] [arena ids...]
// (The sim's bodies come from battle.js bodyV's fallback here: no 3D view writes BODYV3D.)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const N = +(process.argv[2] || 6), only = process.argv.slice(3);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ctx = { window: {}, console, Math, performance, setTimeout, atob, localStorage: { getItem: () => null, setItem() {} }, Audio: class { play() { return Promise.resolve(); } } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core', 'dex', 'move-behaviour', 'vfx', 'sfx', 'sprites', 'battle']) vm.runInContext(read(`public/sim/${f}.js`), ctx, { filename: f + '.js' });
vm.runInContext('this.getB = () => B; AUDIO.muted = true;', ctx);
const ARENAS = JSON.parse(read('src/data/arenas.json')).filter((a) => only.length ? only.includes(a.id) : a.terrain); // name a flat arena to compare
const roster = JSON.parse(read('src/data/roster.json')).map((r) => r.id).filter((id) => ctx.DEX.species[id]);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const team = () => Array.from({ length: 3 }, () => ({ species: roster[Math.floor(rnd() * roster.length)], level: 50 }));

let fails = 0;
for (const ar of ARENAS) {
  const tot = { time: 0, kos: 0, stuck: 0, steep: 0, inside: 0, high: 0, falls: 0, frames: 0, timeouts: 0, errors: 0 };
  for (let i = 0; i < N; i++) {
    try {
      ctx.startBattle({ arena: ar, player: { name: 'A', cpu: true, tier: 'hard', team: team() }, cpu: { name: 'B', cpu: true, tier: 'hard', team: team() } });
      const B = ctx.getB(), win = B.sides.map((s) => ({ x: s.ent.x, y: s.ent.y, n: 0 })), wasFalling = [false, false];
      let t = 0;
      while (!B.over && t < 240) {
        ctx.updateBattle(1 / 60); if (B.choose) ctx.confirmChoose(); t += 1 / 60; tot.frames++;
        B.sides.forEach((s, k) => {
          const e = s.ent, m = s.team[s.cur];
          if (m.fainted || e.hidden > 0) return;
          const g = ctx.groundAt(e.x, e.y);
          if (ctx.blockedAt(e.x, e.y) && !(e.gv > 0) && e.gz <= g + 2) tot.steep++;
          if (g > (e.gz ?? 0) + 30) tot.inside++;                       // feet below the ground: shoved into a cliff
          if ((e.gz ?? 0) > 30) tot.high++;
          if (e.gv > 0 && !wasFalling[k]) tot.falls++; wasFalling[k] = e.gv > 0;
          // stuck: free to walk, wants to, and hardly moves for half a second
          const w = win[k], free = !e.act && !e.laser && !(e.stun > 0) && !e.dodge && !e.dash && Math.hypot(s.intent.mx, s.intent.my) > 0.5 && m.status !== 'slp' && m.status !== 'frz';
          if (free) { if (++w.n >= 30) { if (Math.hypot(e.x - w.x, e.y - w.y) < 12) { tot.stuck++; if (process.env.STUCK) console.log('  stuck', ar.id, ((e.x - ar.w / 2) / 40).toFixed(1), ((e.y - ar.h / 2) / 40).toFixed(1), 'g' + Math.round(e.gz), 'in', s.intent.mx.toFixed(1), s.intent.my.toFixed(1)); } w.n = 0; w.x = e.x; w.y = e.y; } } else { w.n = 0; w.x = e.x; w.y = e.y; }
        });
        for (const s of B.sides) for (const m of s.team) if (!Number.isFinite(m.hp)) throw new Error('hp NaN on ' + m.sp.id);
      }
      if (!B.over) { tot.timeouts++; console.log('  timeout', ar.id, B.sides.map((s) => s.team.map((m) => m.sp.id + ':' + Math.round(100 * m.hp / m.maxHp) + '%').join(' ')).join(' vs ')); }
      tot.time += B.time; tot.kos += 6 - B.sides.reduce((n, s) => n + s.team.filter((m) => !m.fainted).length, 0);
    } catch (e) { tot.errors++; console.log('ERROR', ar.id, e.stack.split('\n').slice(0, 4).join(' | ')); }
  }
  const pct = (v) => (100 * v / Math.max(1, tot.frames * 2)).toFixed(1) + '%';
  console.log(`${ar.id.padEnd(8)} ${N} fights  ${(tot.time / N).toFixed(0)} s avg  timeouts ${tot.timeouts}  errors ${tot.errors}  stuck ${tot.stuck}  on a cliff face ${pct(tot.steep)}  inside terrain ${pct(tot.inside)}  high ground ${pct(tot.high)}  drops ${tot.falls}`);
  if (tot.errors || tot.timeouts || tot.inside > tot.frames * 0.001) fails++;
}
if (fails) process.exit(1);
