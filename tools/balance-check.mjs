// Move balance, measured headless: how much each archetype (laser, projectile, melee, dash, wave, area, strike, ...) really
// deals per use and per second, how far it reaches, how big its hitbox is, and how often it lands on a moving / dodging CPU.
// Lasers are the reference. Bodies use the 3D game's hurt radii (src/data/hurt.json, like src/battle/battle3d.ts) and a
// BODYV3D written each frame from the roster heights (like src/battle/mon.ts), so hits are tested as in the real game.
//
//   node tools/balance-check.mjs [trials=3] [secs=30] [move ids...]     per-move table + per-archetype summary
//   node tools/balance-check.mjs --cpu [fights=40]                      CPU vs CPU with the trainers' teams: what the AI uses
//   TIER=champion ...   the foe CPU's tier (default hard)       SIM=<battle.js> ...   measure another build of the sim
//
// The attacker is a scripted "player": it aims straight at the foe's body (no lead, like touch aim on a phone), walks to the
// distance the CPU would hold for that move (effRange x 0.75, 26..220 px), strafes, and fires the one test move whenever it can.
// Both bodies are a standard 1.98 m, hurt radius 21 px fighter (Machamp's) with every stat 120 and no types (no STAB,
// everything neutral); HP, stat stages and status are reset every frame so every use is measured the same way.
//   ceiling  one use on a foe standing still at that distance (lasers: every tick) = dmg/use; ceilDPS = dmg/use / cooldown
//   walk     the foe is a CPU that never attacks and never rolls: holds 5 m and strafes (hitbox / aim problems only)
//   evade    the same, but it dodges as its tier does (projectiles, reticles, lasers, waves, wind-ups)
//   duel     the foe is a CPU fighting back with Thunderbolt / Shadow Ball / Crunch / Stone Edge
// Damage is in % of the foe's max HP. DPS = damage per second of fight. In the summary every move is scaled to 100 BP and
// eDPS is the mean of walk, evade and duel; "vs laser" compares it with the lasers' (only one move is used, so the foe always
// has its roll ready: single-hit moves fare a little worse here than in a real fight where four moves take turns).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const args = process.argv.slice(2);
const CPU = args[0] === '--cpu';
const nums = args.filter((a) => /^\d+(\.\d+)?$/.test(a)).map(Number), named = args.filter((a) => /^[a-z]/.test(a));
const TRIALS = nums[0] || 3, SECS = nums[1] || 30, TIER = process.env.TIER || 'hard';

const ctx = { window: {}, console, Math, performance, setTimeout, atob, localStorage: { getItem: () => null, setItem() {} }, Audio: class { play() { return Promise.resolve(); } } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core', 'dex', 'move-behaviour', 'vfx', 'sfx', 'sprites', 'battle']) vm.runInContext(f === 'battle' && process.env.SIM ? fs.readFileSync(process.env.SIM, 'utf8') : read(`public/sim/${f}.js`), ctx, { filename: f + '.js' });
vm.runInContext('this.getB = () => B; AUDIO.muted = true;', ctx);
const DEX = ctx.DEX, toId = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---- 3D bodies, as the game sets them up
const roster = JSON.parse(read('src/data/roster.json')), hurt = JSON.parse(read('src/data/hurt.json'));
const BODY = {};
for (const r of roster) { const sp = DEX.species[r.id]; if (sp && r.radius) BODY[sp.sprite] = r.radius; }
for (const [id, r] of Object.entries(hurt)) { const sp = DEX.species[id]; if (sp) BODY[sp.sprite] = r; }
for (const [id, sp] of Object.entries(DEX.species)) { const b = /mega|primal/.test(id) && sp.baseSpecies && DEX.species[toId(sp.baseSpecies)]; if (b && !BODY[sp.sprite] && BODY[b.sprite]) BODY[sp.sprite] = BODY[b.sprite]; }
ctx.BODY3D = BODY;
const HEIGHT = Object.fromEntries(roster.map((r) => [r.id, r.height]));
ctx.BODYV3D = [];
function bodies(B) {
  for (const s of B.sides) {
    const m = s.team[s.cur], e = s.ent, H = (HEIGHT[m.sp.id] || HEIGHT[toId(m.sp.baseSpecies)] || 1.6) * 40, foot = (e.gz || 0) + e.z;
    ctx.BODYV3D[s.idx] = { foot, top: foot + H, mouth: foot + H * 0.7 };
  }
}
const arena = { ...JSON.parse(read('src/data/arenas.json')).find((a) => a.id === 'grove'), obstacles: [] };
let seed = 11; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---- per-use bookkeeping (wraps the sim's own functions; their callers look them up on the global object)
const rec = { use: 0, landed: new Set(), dmg: 0, hits: 0, hitR: 0 };
const wrap = (name, f) => { const o = ctx[name]; ctx[name] = function (...a) { return f(o, ...a); }; };
wrap('useMove', (o, side, slot) => { const ok = o(side, slot); if (ok && side.idx === 0) rec.use++; return ok; });
wrap('hitFoe', (o, side, move, at, opts) => {
  const before = side.dealt, ok = o(side, move, at, opts);
  if (ok && side.idx === 0) { rec.landed.add(rec.use); rec.dmg += side.dealt - before; rec.hits++; }
  return ok;
});
wrap('meleeHit', (o, side, move, reach, ...a) => { if (side.idx === 0) rec.hitR = reach; return o(side, move, reach, ...a); });
wrap('fireMove', (o, side) => {
  const B = ctx.getB(), n = { beams: B.beams.length, areas: B.areas.length, waves: B.waves.length, marks: B.marks.length, sweeps: B.sweeps.length };
  o(side);
  if (side.idx !== 0) return;
  const b = B.beams[n.beams], a = B.areas[n.areas], w = B.waves[n.waves], k = B.marks[n.marks], s = B.sweeps[n.sweeps], d = side.ent.dash;
  if (b) rec.hitR = b.w / 2; else if (a) rec.hitR = a.r; else if (w) rec.hitR = w.w / 2; else if (k) rec.hitR = k.r; else if (s) rec.hitR = s.thick; else if (d) rec.hitR = d.reach + ctx.bodyRadius(ctx.spriteKey(side.team[side.cur]));
});

const STAT = 120;
const fighter = (moves) => ({ species: 'machamp', level: 50, moves, ability: '', nature: 'Hardy' });
function prep(m, moves) {
  m.moves = moves.map((id) => DEX.moves[id]); m.cds = [0, 0, 0, 0];
  m.stats = { ...m.stats, atk: STAT, def: STAT, spa: STAT, spd: STAT, spe: STAT };
  m.vol.types = ['???']; m.ability = ''; m.item = '';
}
function reset(m) { m.hp = m.maxHp; m.status = ''; m.vol.confused = 0; m.vol.recharge = 0; for (const k in m.stages) m.stages[k] = 0; }

// one fight: side 0 = scripted player using `id`, side 1 = mode ('still' | 'walk' | 'evade' | 'duel'). Returns the bookkeeping.
const FOE_MOVES = ['thunderbolt', 'shadowball', 'crunch', 'stoneedge'];
function fight(id, mode, secs, dist) {
  ctx.startBattle({ arena, player: { name: 'P', team: [fighter([id])] }, cpu: { name: 'C', cpu: true, tier: TIER, team: [fighter(FOE_MOVES)] } });
  const B = ctx.getB(), [P, C] = B.sides, pm = P.team[0], cm = C.team[0], move = DEX.moves[id];
  prep(pm, [id]); prep(cm, FOE_MOVES);
  const want = Math.max(26, Math.min(220, ctx.effRange(move) * 0.75));
  const d0 = mode === 'still' ? Math.max(want * 0.9, 40) : dist;
  P.ent.x = arena.w / 2 - d0 / 2; C.ent.x = arena.w / 2 + d0 / 2; P.ent.y = C.ent.y = arena.h / 2;
  for (const s of B.sides) { s.ent.enterT = 0; s.ent.iframes = 0; s.ent.lock = 0; }
  Object.assign(rec, { use: 0, landed: new Set(), dmg: 0, hits: 0, hitR: 0 });
  let strafe = 1, strafeT = 0, fired = 0;
  P.script = (s, dt) => {
    const e = s.ent, I = s.intent, fe = C.ent, dx = fe.x - e.x, dy = fe.y - e.y, d = Math.hypot(dx, dy) || 1;
    e.aimX = dx / d; e.aimY = dy / d; e.aimIdle = 0; I.hold = -1; I.dodge = false; I.mega = false; I.use = -1;
    if (mode === 'still') { I.mx = e.hidden > 0 && d > 30 ? dx / d : 0; I.my = e.hidden > 0 && d > 30 ? dy / d : 0; if (!fired && ctx.canUse(s, 0)) { I.use = 0; fired = 1; } return; } // Fly / Dig: steer onto it
    if ((strafeT -= dt) <= 0) { strafeT = 1 + Math.random() * 1.5; strafe = -strafe; }
    const k = e.hidden > 0 ? 1 : Math.max(-1, Math.min(1, (d - want) / 60)), ux = dx / d, uy = dy / d;
    let mx = ux * k - uy * strafe * 0.6, my = uy * k + ux * strafe * 0.6;
    const mg = arena.wall + 60; if (e.x < mg) mx += 1; if (e.x > arena.w - mg) mx -= 1; if (e.y < mg) my += 1; if (e.y > arena.h - mg) my -= 1;
    const l = Math.hypot(mx, my); I.mx = l > 1 ? mx / l : mx; I.my = l > 1 ? my / l : my;
    if (ctx.canUse(s, 0) && d < ctx.effRange(move) + 10) I.use = 0;
  };
  if (mode === 'still') C.script = (s) => { Object.assign(s.intent, { mx: 0, my: 0, use: -1, dodge: false, mega: false, hold: -1 }); };
  else if (mode === 'evade' || mode === 'walk') C.script = (s, dt) => { ctx.cpuThink(s, dt); s.ai.wantDist = dist; s.intent.use = -1; s.intent.mega = false; if (mode === 'walk') s.intent.dodge = false; };
  const frames = Math.round(secs * 60);
  for (let f = 0; f < frames; f++) {
    bodies(B); ctx.updateBattle(1 / 60);
    for (const p of B.proj) if (p.side === 0) rec.hitR = Math.max(rec.hitR, p.r);
    reset(cm); reset(pm);
    if (mode === 'still' && fired && !P.ent.act && !P.ent.dash && !B.proj.length && !B.marks.length && !B.waves.length && !B.sweeps.length && !B.areas.length && !B.traps.length && !B.timers.length && f > 30) break;
  }
  return { uses: rec.use, landed: rec.landed.size, dmg: rec.dmg / cm.maxHp * 100, hitR: rec.hitR, cd: ctx.cooldownFor(move, pm, cm), single: ctx.calcDamage(pm, cm, move, { avg: true, noCrit: true }).dmg / cm.maxHp * 100 };
}

const DEFAULT = {
  laser: ['flamethrower', 'icebeam', 'thunderbolt', 'hydropump', 'psybeam'],
  projectile: ['shadowball', 'aurasphere', 'energyball', 'focusblast', 'dragonpulse', 'fireblast', 'swift'],
  beam: ['powergem', 'gigadrain'],
  strike: ['psychic', 'stoneedge', 'thunder', 'earthpower'],
  lob: ['sludgebomb', 'rockslide', 'seedbomb'],
  wave: ['darkpulse', 'bugbuzz', 'hypervoice'],
  area: ['discharge', 'lavaplume', 'dazzlinggleam'],
  sweep: ['earthquake', 'surf', 'heatwave'],
  melee: ['closecombat', 'crunch', 'drainpunch', 'playrough', 'firepunch'],
  dash: ['bravebird', 'flareblitz', 'dragonrush', 'ironhead', 'extremespeed'],
  lunge: ['xscissor', 'leafblade', 'aerialace', 'shadowclaw', 'uturn'],
  leap: ['fly', 'dig'],
  trap: ['blizzard', 'hurricane', 'firespin'],
};

if (!CPU) {
  const ids = named.length ? named : Object.values(DEFAULT).flat();
  const agg = {};
  const f1 = (v) => v.toFixed(1), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n), pc = (v) => Math.round(v * 100) + '%';
  console.log(`foe tier ${TIER}; ${TRIALS} x ${SECS} s per mode; foe 1.98 m tall, hurt r 21 px; damage in % of the foe's max HP`);
  const COLS = [['cd s', 6], ['range m', 8], ['hitR px', 8], ['1hit', 6], ['dmg/use', 8], ['ceilDPS', 8], ['walkHit', 8], ['wkDPS', 6], ['evadeHit', 9], ['evDPS', 6], ['duelHit', 8], ['duDPS', 6]];
  console.log(pad('move', 14) + pad('arch', 11) + lp('BP', 4) + COLS.map(([s, n]) => lp(s, n)).join(''));
  for (const id of ids) {
    const move = DEX.moves[id]; if (!move) { console.log('no move', id); continue; }
    const arch = ctx.archetype(move);
    let ceil = 0, cN = 0, hitR = 0, last;
    for (let i = 0; i < Math.max(3, TRIALS); i++) { const r = fight(id, 'still', 6, 0); if (r.uses) { ceil += r.dmg; cN++; } hitR = Math.max(hitR, r.hitR); }
    const run = (mode) => { const o = { uses: 0, landed: 0, dmg: 0, secs: 0 }; for (let i = 0; i < TRIALS; i++) { last = fight(id, mode, SECS, 200); o.uses += last.uses; o.landed += last.landed; o.dmg += last.dmg; o.secs += SECS; hitR = Math.max(hitR, last.hitR); } return { h: o.landed / Math.max(1, o.uses), dps: o.dmg / o.secs }; };
    const wk = run('walk'), ev = run('evade'), du = run('duel');
    const dmgUse = ceil / Math.max(1, cN), ceilDPS = dmgUse / last.cd, range = Math.min(99, ctx.effRange(move) / 40);
    console.log(pad(id, 14) + pad(arch, 11) + lp(move.basePower, 4) + [f1(last.cd), f1(range), Math.round(hitR), f1(last.single), f1(dmgUse), f1(ceilDPS), pc(wk.h), f1(wk.dps), pc(ev.h), f1(ev.dps), pc(du.h), f1(du.dps)].map((v, i) => lp(v, COLS[i][1])).join(''));
    const k = 100 / (move.basePower || 100), g = (agg[arch] ||= { n: 0, cd: 0, range: 0, hitR: 0, dmgUse: 0, xhit: 0, ceil: 0, wkH: 0, wk: 0, evH: 0, ev: 0, duH: 0, du: 0 });
    g.n++; g.cd += last.cd; g.range += Math.min(30, range); g.hitR += hitR; g.dmgUse += dmgUse * k; g.xhit += dmgUse / Math.max(0.01, last.single); g.ceil += ceilDPS * k;
    g.wkH += wk.h; g.wk += wk.dps * k; g.evH += ev.h; g.ev += ev.dps * k; g.duH += du.h; g.du += du.dps * k;
  }
  console.log('\nper archetype (damage scaled to a 100 BP move; x hit = dmg/use in plain hits; eDPS = mean of walk, evade and duel DPS;');
  console.log('vs laser: walk / evade / duel DPS, then eDPS, as % of the lasers\'):');
  const AC = [['n', 3], ['cd s', 6], ['range m', 8], ['hitR px', 8], ['dmg/use', 8], ['x hit', 6], ['ceilDPS', 8], ['walkHit', 8], ['evadeHit', 9], ['duelHit', 8], ['eDPS', 6], ['wk/ev/du vs laser', 18], ['eDPS vs', 8]];
  console.log(pad('arch', 11) + AC.map(([s, n]) => lp(s, n)).join(''));
  const eD = (g) => (g.wk + g.ev + g.du) / 3 / g.n, L = agg.laser, ref = L ? eD(L) : 0;
  const r3 = (g) => L ? [g.wk / L.wk, g.ev / L.ev, g.du / L.du].map((v) => Math.round(v / g.n * L.n * 100)).join('/') + '%' : '-';
  for (const [a, g] of Object.entries(agg)) {
    const n = g.n;
    console.log(pad(a, 11) + [n, f1(g.cd / n), f1(g.range / n), Math.round(g.hitR / n), f1(g.dmgUse / n), f1(g.xhit / n), f1(g.ceil / n), pc(g.wkH / n), pc(g.evH / n), pc(g.duH / n), f1(eD(g)), r3(g), ref ? pc(eD(g) / ref) : '-'].map((v, i) => lp(v, AC[i][1])).join(''));
  }
} else {
  // CPU vs CPU with the trainers' own teams (levels evened to 50): which archetypes the AI picks, lands and deals damage with
  const trainers = JSON.parse(read('src/data/trainers.json'));
  const teams = trainers.flatMap((t) => t.team).filter((s) => DEX.species[toId(s.species)]);
  const N = nums[0] || 40, by = {};
  let cur = null;
  const o = ctx.useMove;
  ctx.useMove = function (side, slot) { const ok = o(side, slot); if (ok) { const m = side.team[side.cur], mv = m.moves[slot]; const a = mv.category === 'Status' ? 'status' : ctx.archetype(mv), g = (by[a] ||= { uses: 0, landed: 0, dmg: 0, cd: 0, bp: 0 }); g.uses++; g.cd += m.cds[slot]; g.bp += mv.basePower || 0; cur[side.idx] = { a, hit: false }; } return ok; };
  const h = ctx.hitFoe;
  ctx.hitFoe = function (side, move, at, opts) { const before = side.dealt, ok = h(side, move, at, opts); if (ok && move.category !== 'Status') { const a = ctx.archetype(move), g = (by[a] ||= { uses: 0, landed: 0, dmg: 0 }); const fm = ctx.getB().sides[1 - side.idx]; g.dmg += (side.dealt - before) / fm.team[fm.cur].maxHp; const c = cur[side.idx]; if (c && c.a === a && !c.hit) { c.hit = true; g.landed++; } } return ok; };
  let time = 0, timeouts = 0, kos = 0, errors = 0;
  const so = ctx.sendOut;
  ctx.sendOut = function (side, idx, first) { if (!side.team[idx]) throw new Error(`sendOut(${idx}) cur ${side.cur} team ${side.team.map((m) => m.sp.id + ':' + m.hp + (m.fainted ? 'F' : '')).join(' ')} via ${new Error().stack.split('\n').slice(2, 5).map((l) => l.trim()).join(' < ')}`); return so(side, idx, first); };
  // the same matchups every run (their own generator: the sim's draws change with any balance change)
  let ts = 5; const tr = () => ((ts = (ts * 48271) % 2147483647) / 2147483647);
  const pick = () => Array.from({ length: 3 }, () => ({ ...teams[Math.floor(tr() * teams.length)], level: 50 }));
  const games = Array.from({ length: N }, () => [pick(), pick()]);
  for (let i = 0; i < N; i++) {
    ctx.startBattle({ arena, player: { name: 'A', cpu: true, tier: TIER, team: games[i][0] }, cpu: { name: 'B', cpu: true, tier: TIER, team: games[i][1] } });
    const B = ctx.getB(); cur = [null, null];
    let t = 0;
    try { while (!B.over && t < 300) { bodies(B); ctx.updateBattle(1 / 60); if (B.choose) ctx.confirmChoose(); t += 1 / 60; } } catch (err) { errors++; console.log('ERROR fight', i, err.message); continue; }
    if (!B.over) timeouts++;
    time += t; kos += B.sides.reduce((n, s) => n + s.team.filter((m) => m.fainted).length, 0);
  }
  if (errors) console.log('errors', errors);
  const tot = Object.values(by).reduce((s, g) => s + g.uses, 0), totD = Object.values(by).reduce((s, g) => s + g.dmg, 0);
  console.log(`${N} CPU fights (${TIER} vs ${TIER}, trainer teams at Lv50): ${(time / N).toFixed(0)} s avg, ${(time / Math.max(1, kos)).toFixed(0)} s per KO, timeouts (300 s) ${timeouts}`);
  // landed: the first hit after a use (a sweep still crossing when the next move goes out is missed, so sweeps read low);
  // %HP/s of cd = damage per use / that move's cooldown: what one move slot of this archetype is worth in a real fight
  console.log('arch'.padEnd(11) + 'uses'.padStart(6) + 'share'.padStart(7) + 'landed'.padStart(8) + 'dmg share'.padStart(10) + 'dmg/use %HP'.padStart(12) + 'cd s'.padStart(6) + 'BP'.padStart(5) + '%HP/s of cd'.padStart(12) + '/100BP'.padStart(8));
  for (const [a, g] of Object.entries(by).sort((x, y) => y[1].uses - x[1].uses)) console.log(a.padEnd(11) + String(g.uses).padStart(6) + (Math.round(g.uses / tot * 100) + '%').padStart(7) + (a === 'status' ? '' : Math.round(g.landed / Math.max(1, g.uses) * 100) + '%').padStart(8) + (Math.round(g.dmg / totD * 100) + '%').padStart(10) + (g.dmg / Math.max(1, g.uses) * 100).toFixed(1).padStart(12) + (g.cd / Math.max(1, g.uses)).toFixed(1).padStart(6) + String(Math.round(g.bp / Math.max(1, g.uses))).padStart(5) + (a === 'status' ? '' : (g.dmg * 100 / Math.max(1, g.cd)).toFixed(2)).padStart(12) + (a === 'status' ? '' : (g.dmg * 100 / Math.max(1, g.cd) * 100 / Math.max(1, g.bp / g.uses)).toFixed(2)).padStart(8));
}
