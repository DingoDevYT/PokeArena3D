// Adventure balance, headless (docs/adventure/27 §8.3, at slice size): every slice trainer against each of the six partners at the
// levels a player brings, fought by the sim's own CPU as the persona bot (27 §2.3: novice = easy, median = normal, skilled = hard),
// with the bag a player has (Potions: +200 HP, one per 6 s, at most 2 + the foe's team size; used under 35% HP, 15 §2).
// The sets, teams and tiers are the game's own: src/adventure/rules.ts is type-stripped into the sim's vm.
//   node tools/adv-balance.mjs [fights=24] [persona=normal] [trainer id...]
// Prints win rates and fight lengths per trainer and partner level, and flags any row under 27 §2.3's target for its persona
// (route and gym trainers >= 85 %, the rival and the boss 45-70 %, a keeper 45-65 % first try prepared, on Standard; on the median persona).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const args = process.argv.slice(2), nums = args.filter((a) => /^\d+$/.test(a)).map(Number), words = args.filter((a) => /^[a-z]/i.test(a));
const N = nums[0] || 24, PERSONA = words.find((w) => /^(easy|normal|hard|champion)$/.test(w)) || 'normal', ONLY = words.filter((w) => w.includes('.') || /^(juno|d01)/.test(w));

const ctx = { window: {}, console, Math, performance, setTimeout, atob, btoa, localStorage: { getItem: () => null, setItem() {} }, Audio: class { play() { return Promise.resolve(); } } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core', 'dex', 'move-behaviour', 'vfx', 'sfx', 'sprites', 'battle']) vm.runInContext(read(`public/sim/${f}.js`), ctx, { filename: f + '.js' });
vm.runInContext('this.getB = () => B; AUDIO.muted = true;', ctx);
// the game's 3D bodies (hurt radii and heights), as balance-check.mjs sets them
const roster = JSON.parse(read('src/data/roster.json')), hurt = JSON.parse(read('src/data/hurt.json')), DEX = ctx.DEX;
const BODY = {}; for (const r of roster) { const sp = DEX.species[r.id]; if (sp && r.radius) BODY[sp.sprite] = r.radius; }
for (const [id, r] of Object.entries(hurt)) { const sp = DEX.species[id]; if (sp) BODY[sp.sprite] = r; }
ctx.BODY3D = BODY; ctx.BODYV3D = [];
const HEIGHT = Object.fromEntries(roster.map((r) => [r.id, r.height]));
// the adventure's rules, type-stripped (exports dropped: they become the vm's globals)
const rules = stripTypeScriptTypes(read('src/adventure/rules.ts')).replace(/^export /gm, '');
vm.runInContext(rules + '\nthis.__R = { TRAINERS, BOSS, GYM_TRAINERS, KEEPER, ELDER, G02_TRAINERS, NELL, setFor, simSet, teamOf, BAG, learnUp };', ctx, { filename: 'rules.ts' });
const { simSet, teamOf, BAG, learnUp } = ctx.__R;
// the player's members as they stand at that level: the set made at it, plus the level-up rows passed on the way (rules.ts LEARN)
const setFor = (sp, lv, seed) => { const s = ctx.__R.setFor(sp, lv, seed); learnUp(s, 0); return s; };
// the route trainers, the rival and D01's boss (a wild Onix: the same fight, no purse)
const TRAINERS = [...ctx.__R.TRAINERS, ctx.__R.BOSS, ...ctx.__R.GYM_TRAINERS, ctx.__R.KEEPER, ctx.__R.ELDER, ...ctx.__R.G02_TRAINERS, ctx.__R.NELL];
// a what-if for tuning, on the named trainers only: --team=ponyta:8,geodude:6 --tier=normal
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
if (opt('team') || opt('tier')) for (const t of TRAINERS) {
  if (ONLY.length && !ONLY.includes(t.id)) continue;
  // (a keeper's own moves, ability and nature stay with its species)
  if (opt('team')) t.team = opt('team').split(',').map((s) => { const [id, lv] = s.split(':'); return [id, Number(lv), t.team.find((r) => r[0] === id)?.[2]]; });
  if (opt('tier')) t.tier = opt('tier');
}
const arena = { ...JSON.parse(read('src/data/arenas.json')).find((a) => a.id === 'grove') };
// G01's fights on the game's own barn arena (src/adventure/arena-data.ts: the shared layout, the 1.2 m loft shelves as sim terrain): the
// gym trainers on the walker's Stacked ground (their practice ring), the keeper on his Swept ground unless --ground=w
vm.runInContext(stripTypeScriptTypes(read('src/adventure/arena-data.ts')).replace(/^export /gm, '') + '\nthis.__A = { barnArena, hallArena };', ctx, { filename: 'arena-data.ts' });
// (G02 the same way: its gym trainers on the walker's Lamps up, Nell on her Lamps low)
const arenaFor = (t) => {
  const g = opt('ground') === 'w' ? 'w' : 'k';
  if (t.id.startsWith('g02.')) return ctx.__A.hallArena(t.cls === 'Keeper' ? g : 'w');
  return t.cls === 'Keeper' ? ctx.__A.barnArena(g) : t.id.startsWith('g01.') ? ctx.__A.barnArena('w') : arena;
};
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const PARTNERS = ['vulpix', 'psyduck', 'oddish', 'eevee', 'machop', 'gastly'];
/** the partner levels a player brings to each fight: Ivy is often the first fight after the pen; the Spur comes a few fights later,
 *  and by then most players have caught one of Wend Meadows' Pokemon with Tamsin's balls (a Doduo or Psyduck, two levels under) */
const LEVELS = { 'r01.green.ivy': [5, 6, 7], 'r01.green.tam': [5, 6, 7], 'r01.wader.cass': [5, 6, 7], 'r02.drover.ellis': [6, 7, 8], 'r02.green.pip': [6, 7, 8], 'r02.drover.bryony': [7, 8, 9], juno_1: [7, 8, 9],
  // the Ringbarrow: a lead of 8-10 by the Delvers, 9-11 by the Lintel Hall (03's d01 bands, 04 §4.1's timeline)
  'd01a.delver.hollis': [8, 9, 10], 'd01a.delver.marn': [8, 9, 10], d01_onix: [9, 10, 11],
  // G01 (05 §2.6: the expected party at the first keeper's door is lead 13, the others 11, 2-3 members; 27 §5.1's median lead is 12)
  'g01.hand.bryn': [11, 12, 13], 'g01.hand.tess': [11, 12, 13], 'g01.head.ewart': [12, 13, 14], 'g01.hob': [12, 13, 14],
  // R03 (step 1): past Hob, a lead of 14-16, the catches two under (03 §3.2's 11-15 band); Old Wend is R03's named elder (08 §10.2)
  'r03.green.kit': [14, 15, 16], 'r03.green.bea': [14, 15, 16], 'r03.pick.hazel': [14, 15, 16], 'r03.pick.corin': [14, 15, 16], 'elder.oldwend': [14, 15, 16],
  // T02 Lanternfair's claim C02 (04 §2.4): the toll's two Stakers, met straight off R03 with the same party
  't02.staker.dunn': [14, 15, 16], 't02.staker.breck': [14, 15, 16],
  // G02 the Market Hall (05 §2.6: the expected lead at the second keeper's door is 17, the others 15): the lamplighters on the way
  // in a level under it, the float-warden and Nell at it
  'g02.lamp.ada': [15, 16, 17], 'g02.lamp.sol': [15, 16, 17], 'g02.lamp.iver': [15, 16, 17], 'g02.float.perrin': [16, 17, 18], 'g02.nell': [16, 17, 18] };

const SECOND = { 'r02.drover.ellis': 'psyduck', 'r02.green.pip': 'doduo', 'r02.drover.bryony': 'psyduck', juno_1: 'doduo', 'd01a.delver.hollis': 'doduo', 'd01a.delver.marn': 'doduo', d01_onix: 'doduo',
  'g01.hand.bryn': 'doduo', 'g01.hand.tess': 'doduo', 'g01.head.ewart': 'doduo', 'g01.hob': 'machop',
  'r03.green.kit': 'doduo', 'r03.green.bea': 'doduo', 'r03.pick.hazel': 'doduo', 'r03.pick.corin': 'doduo', 'elder.oldwend': 'doduo', 't02.staker.dunn': 'doduo', 't02.staker.breck': 'doduo',
  // (G02's ghosts take nothing from Normal and Fighting moves: by the hall a party has R03's catches, Slowpoke its commonest; at
  // Nell's door 'prepared' is a Ghost of its own, D01's Gastly, as Hob's was a Machop)
  'g02.lamp.ada': 'slowpoke', 'g02.lamp.sol': 'slowpoke', 'g02.lamp.iver': 'slowpoke', 'g02.float.perrin': 'slowpoke', 'g02.nell': 'gastly' };
// a third member at the keeper's door (27 §4.3's par party: 13, 11, 11), the Spur's Doduo beside 'prepared' Machop (Fighting: the one 2x type
// against Normal, 16 §6.3's counters; the R02 table's 15 %)
const THIRD = { 'g01.head.ewart': 'psyduck', 'g01.hob': 'doduo', 'r03.green.kit': 'psyduck', 'r03.green.bea': 'psyduck', 'r03.pick.hazel': 'psyduck', 'r03.pick.corin': 'psyduck', 'elder.oldwend': 'psyduck', 't02.staker.dunn': 'psyduck', 't02.staker.breck': 'psyduck',
  'g02.lamp.ada': 'psyduck', 'g02.lamp.sol': 'psyduck', 'g02.lamp.iver': 'psyduck', 'g02.float.perrin': 'psyduck', 'g02.nell': 'psyduck' };
const SOLO = args.includes('--solo');
function fight(t, partner, lv, potions) {
  // the partner as the pen makes it (seeded by its pen index), and the catch, if the player would have one by now
  const team = [setFor(partner, lv, PARTNERS.indexOf(partner))], two = !SOLO && SECOND[t.id];
  if (two) team.push(setFor(two === partner ? (two === 'machop' ? 'geodude' : 'doduo') : two, Math.max(3, lv - 2), 3));
  const three = !SOLO && THIRD[t.id]; if (three) team.push(setFor(three === partner || team.some((m) => m.species === three) ? 'psyduck' === three ? 'doduo' : 'psyduck' : three, Math.max(3, lv - 2), 4));
  // a member none of whose damaging moves can touch the foe's lead (Normal and Fighting into a Ghost) goes to the back, as a player swaps
  // it out at once (the sim's CPU only swaps on a faint: an Eevee lead against G02 stood the fight out to the time limit)
  const foeTypes = DEX.species[t.team[0][0]].types, hits = (m) => m.moves.some((id) => { const mv = DEX.moves[id]; return mv && mv.category !== 'Status' && !foeTypes.some((ft) => (DEX.typeChart[mv.type] || {})[ft] === 0); });
  team.sort((a, b) => Number(hits(b)) - Number(hits(a)));
  ctx.startBattle({ arena: arenaFor(t), player: { name: 'P', cpu: true, tier: PERSONA, team: team.map(simSet) }, cpu: { name: t.name, cpu: true, tier: t.tier, team: teamOf(t).map(simSet) } });
  const B = ctx.getB(), cap = BAG.cap(t.team.length);
  let time = 0, cd = 0, used = 0, pend = -1;
  while (!B.over && time < 300) {
    for (const s of B.sides) { const m = s.team[s.cur], e = s.ent, H = (HEIGHT[m.sp.id] || 1.2) * 40, foot = (e.gz || 0) + e.z; ctx.BODYV3D[s.idx] = { foot, top: foot + H, mouth: foot + H * 0.7 }; }
    ctx.updateBattle(1 / 60); time += 1 / 60;
    if (B.choose) ctx.confirmChoose();
    // the bag, as a player uses it
    const s = B.sides[0], m = s.team[s.cur];
    cd = Math.max(0, cd - 1 / 60);
    if (pend >= 0 && (pend -= 1 / 60) <= 0) { pend = -1; if (!m.fainted) m.hp = Math.min(m.maxHp, m.hp + 200); }
    if (pend < 0 && !m.fainted && m.hp < m.maxHp * 0.35 && cd <= 0 && used < Math.min(cap, potions) && !B.over) { used++; cd = BAG.cooldown; pend = 0.75; s.ent.lock = Math.max(s.ent.lock || 0, 0.5); }
  }
  return { win: B.winner === 0, time, used, left: B.sides[0].team[0].hp / B.sides[0].team[0].maxHp };
}

console.log(`adv-balance: ${N} fights a cell, persona ${PERSONA} (the player's side as the sim's ${PERSONA} CPU), 3 Potions in the bag${SOLO ? ', the partner alone' : ', a catch beside the partner on the Spur'}`);
const fails = [];
for (const t of TRAINERS) {
  if (ONLY.length && !ONLY.includes(t.id)) continue;
  const team = t.team.map(([s, l]) => `${s} ${l}`).join(', ');
  console.log(`\n${t.id} (${t.cls} ${t.name}, ${t.tier}): ${team}`);
  for (const lv of LEVELS[t.id] ?? [6]) {
    const row = [];
    let all = 0, wins = 0, secs = 0;
    for (const p of PARTNERS) {
      let w = 0, s = 0, used = 0;
      // a full bag at a keeper's door (15 E5: 2 + the foe's team size)
      for (let i = 0; i < N; i++) { const r = fight(t, p, lv, t.cls === 'Keeper' ? BAG.cap(t.team.length) : 3); w += r.win ? 1 : 0; s += r.time; used += r.used; }
      row.push(`${p.slice(0, 7).padEnd(7)} ${String(Math.round((w / N) * 100)).padStart(3)}% ${(s / N).toFixed(0).padStart(3)}s ${(used / N).toFixed(1)}p`);
      all += N; wins += w; secs += s;
    }
    const pct = Math.round((wins / all) * 100);
    console.log(`  Lv ${lv}: ${pct}% overall, ${(secs / all).toFixed(0)} s  |  ${row.join('  ')}`);
    const target = t.cls === 'Keeper' ? [45, 65] : t.mayLose || t.cls === 'Wild' ? [45, 70] : [85, 101];
    if (PERSONA === 'normal' && lv === (LEVELS[t.id] ?? [6])[1] && (pct < target[0] || pct > target[1])) fails.push(`${t.id} Lv ${lv}: ${pct}% (target ${target[0]}-${Math.min(100, target[1])}%)`);
  }
}
console.log(fails.length ? `\noff target (27 §2.3, median persona at the middle level):\n  ${fails.join('\n  ')}` : '\nall rows on target');
