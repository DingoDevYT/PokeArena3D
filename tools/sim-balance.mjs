// Move balance for the 3D game (appended by tools/import-sim.mjs after the mega patches). User, 2026-12-21: "any move that
// isn't a laser move is just trash, it does no damage, terrible range and damage radius and hard to use / bad cooldowns".
// Measured with tools/balance-check.mjs: a laser cast lands ~4 plain hits and keeps landing through a dodge, so every other
// archetype dealt 1-25% of a laser's damage per second (hard CPU). Lasers stay the reference, untouched. Every other
// archetype gets a few global levers (TUNE.BAL below): a damage and a cooldown multiplier, plus bigger / faster / further
// hitboxes where its hit rate was the problem, keeping what makes it itself: melee and dashes are one big hit at the shortest
// reach (now with a real lunge), projectiles are quick 12 m shots that curve a little, areas and waves are big and reliable,
// strikes land in ~0.7 s, lobs lead a moving target. Result: 85-100% of a laser's damage per second vs a hard CPU (melee,
// Fly / Dig and damaging patches 60-70% against a foe that keeps 5 m away, 125-135% up close). The CPU reads attacks no
// faster than a person could, values lasers by what a cast really deals, and dodges a fanned volley once.
const BAL = `// Move balance (tools/sim-balance.mjs). Lasers are the reference and are not touched here. DMG / CD multiply each
// archetype's damage per hit and cooldown; the rest are its hitbox / reach levers. tools/balance-check.mjs measures them.
TUNE.BAL = {
  DMG: { projectile: 3.2, beam: 1.8, strike: 3.9, lob: 2.8, wave: 3.9, area: 2.4, sweep: 6.0, melee: 3.4, dash: 2.6, lunge: 1.9, leap: 3.0, trap: 2.6 },
  CD: { projectile: 0.65, beam: 0.7, strike: 0.6, lob: 0.65, wave: 0.65, area: 0.65, sweep: 0.5, melee: 0.9, dash: 0.9, lunge: 0.8, leap: 0.7, trap: 0.7 },
  RANGE: { projectile: 480, beam: 400, strike: 440, lob: 440 }, // px floor on how far each reaches (the PMD tile ranges gave Fire Blast 3 m)
  SHOT_SPD: 1.5,     // projectile speed x
  SHOT_R: 24,        // projectile hit radius px at 100% accuracy (was 14; drawn at the same size)
  SHOT_HOME: 1.4,    // every shot curves toward the foe at least this much (rad/s): it follows a walker, a dodge roll still beats it
  STRIKE_R: 1.3, STRIKE_T: 0.7, STRIKE_CHASE: 420, // strike reticle: radius x, delay / track time x, chase px/s (was 170: anyone outran it)
  LOB_R: 1.7, LOB_T: 0.8, LOB_LEAD: 0.25,          // lob: splash radius x, fall time x, s of the foe's walk it leads by when aimed at them
  WAVE_W: 1.5, WAVE_LEN: 1.4, WAVE_SPD: 1.3,       // wave: width, travel and speed x
  AREA_R: 1.55, AREA_T: 0.6, // burst-around-the-user (and Dig's pop-up) radius x, and time x to reach it
  SWEEP_THICK: 1,    // arena sweep front depth x
  BEAM_W: 2,         // instant line width x
  TRAP_R: 1.25,      // damaging / status patch radius x
  TRAP_HIT: 1,       // a damaging patch also hits whoever it lands on, this x a hit (then ticks as before)
  DASH_DIST: 1.3,    // dash / lunge distance x
  MELEE_HOP: 300,    // px/s shove forward as a swing starts (was 90)
  READ_MIN: 0.2,     // s: the quickest any CPU tier reads a wind-up / lob / shot (a champion's 0.13 s reaction read 0.1 s jabs)
};
Object.assign(TUNE.MELEE, {
  REACH: 40,         // was 26
  STEP: 560,         // was 230: a live swing pulls the user up to ~140 px onto a foe in front (the melee lunge)
  SNAP_RANGE: 2.2,   // was 1.7
  DASH_REACH: 30, LUNGE_REACH: 55, // were 18 / 40
  HOME: 4.5,         // was 3.2
});
// a move's reach in px: its PMD range, or the archetype's floor if that is further
function balRange(move, min) { return Math.max(rangePx(move, min), TUNE.BAL.RANGE[archetype(move)] || 0); }`;

export const BALANCE_PATCHES = [
  ['balance tune', 'TUNE.TERRAIN = { CLIFF: 20, CLIMB: 24, FALL_G: 1500, SLIDE: 260, AREA_V: 0.6, WAVE_UP: 40 };',
    'TUNE.TERRAIN = { CLIFF: 20, CLIMB: 24, FALL_G: 1500, SLIDE: 260, AREA_V: 0.6, WAVE_UP: 40 };\n' + BAL],
  ['balance damage', '  if (opts.parental) d *= 0.25;\n  return { dmg:',
    '  if (opts.parental) d *= 0.25;\n  d *= TUNE.BAL.DMG[archetype(move)] || 1;\n  return { dmg:'],
  ['balance cooldown', '  return cd * TUNE.CD_MULT;\n}',
    "  return cd * TUNE.CD_MULT * (move.category === 'Status' ? 1 : TUNE.BAL.CD[archetype(move)] || 1);\n}"],
  ['balance shot speed', 'const projSpeed = move => clamp((move.fx?.speed || 10) * 50, 400, 860);',
    'const projSpeed = move => clamp((move.fx?.speed || 10) * 50, 400, 860) * TUNE.BAL.SHOT_SPD;'],
  ['balance area radius', 'const areaRadius = move => behaviour(move).r || clamp(Math.max(move.fx?.explosionRange || 0, move.fx?.range || 1) * TUNE.TILE * 1.5, 40, 150);',
    'const areaRadius = move => (behaviour(move).r || clamp(Math.max(move.fx?.explosionRange || 0, move.fx?.range || 1) * TUNE.TILE * 1.5, 40, 150)) * TUNE.BAL.AREA_R;'],
  ['balance shot', 'r: 14 * sc * (bh.r || 1) * (1 + TUNE.CHARGE_SIZE * pow), t: 0, life: rangePx(move, 120) / spd * (bh.spd || 1), ang: a2, parental: parental && i === 1, vol, home: bh.home || 0,',
    'r: TUNE.BAL.SHOT_R * sc * (bh.r || 1) * (1 + TUNE.CHARGE_SIZE * pow), t: 0, life: balRange(move, 120) / spd * (bh.spd || 1), ang: a2, parental: parental && i === 1, vol, home: Math.max(bh.home || 0, TUNE.BAL.SHOT_HOME),'],
  ['balance wave', 'w: (bh.w || 90) * Math.max(sc, 0.8), len: waveLen(e, ang, bh.len || 260), h: e.gz || 0, spd: bh.spd || 460,',
    'w: (bh.w || 90) * Math.max(sc, 0.8) * TUNE.BAL.WAVE_W, len: waveLen(e, ang, (bh.len || 260) * TUNE.BAL.WAVE_LEN), h: e.gz || 0, spd: (bh.spd || 460) * TUNE.BAL.WAVE_SPD,'],
  ['balance beam', 'const len = rayLen(e.x, e.y - 8 * SS, ax, ay, rangePx(move, 160));\n      B.beams.push({ side: side.idx, move, x: e.x + ax * 10, y: e.y - 8 * SS + ay * 6, ang, len, w: (bh.w || 14) * sc * (move.basePower >= 120 ? 1.5 : 1),',
    'const len = rayLen(e.x, e.y - 8 * SS, ax, ay, balRange(move, 160));\n      B.beams.push({ side: side.idx, move, x: e.x + ax * 10, y: e.y - 8 * SS + ay * 6, ang, len, w: (bh.w || 14) * sc * (move.basePower >= 120 ? 1.5 : 1) * TUNE.BAL.BEAM_W,'],
  ['balance dash', 'left: (lunge ? 150 : prio ? 230 : 190) * k * (bh.dist || 1),', 'left: (lunge ? 150 : prio ? 230 : 190) * k * (bh.dist || 1) * TUNE.BAL.DASH_DIST,'],
  ['balance cast range', "const rng = arch === 'trap' ? (bh.range || 240) : rangePx(move, 120);", "const rng = arch === 'trap' ? (bh.range || 240) : balRange(move, 120);"],
  // a lob aimed at the foe lands where they are walking to (a dodge or a turn still beats it)
  ['balance lob lead', 'if (fd < rng && Math.abs(angDiff(fang, ang)) < 0.35) { tx = foeE.x; ty = foeE.y; }',
    "if (fd < rng && Math.abs(angDiff(fang, ang)) < 0.35) { const ld = arch === 'lob' ? TUNE.BAL.LOB_LEAD : 0; tx = foeE.x + (foeE.vx || 0) * ld; ty = foeE.y + (foeE.vy || 0) * ld; }"],
  ['balance strike', 'const r = (bh.r || clamp((fx.explosionRange || 1) * TUNE.TILE * 1.4, 38, 80)) * Math.max(sc, 0.85) * (1 + TUNE.CHARGE_SIZE * pow);\n        B.marks.push({ side: side.idx, move, kind: arch, sx: e.x, sy: e.y - 12 * SS, x: tx, y: ty, r, t: 0, delay: bh.delay || 0.95, track: bh.track || 0.65, chase: 170 * (1 + pow * 1.2) });',
    'const r = (bh.r || clamp((fx.explosionRange || 1) * TUNE.TILE * 1.4, 38, 80)) * Math.max(sc, 0.85) * (1 + TUNE.CHARGE_SIZE * pow) * TUNE.BAL.STRIKE_R, Bt = TUNE.BAL.STRIKE_T;\n        B.marks.push({ side: side.idx, move, kind: arch, sx: e.x, sy: e.y - 12 * SS, x: tx, y: ty, r, t: 0, delay: (bh.delay || 0.95) * Bt, track: (bh.track || 0.65) * Bt, chase: TUNE.BAL.STRIKE_CHASE * (1 + pow * 1.2) });'],
  ['balance lob radius', "const r = arch === 'hazard' ? 26 : arch === 'trap' ? (bh.r || 70) * Math.max(hitScale(move, m), 0.9) : (bh.r || clamp(((fx.explosionRange || 1) * TUNE.TILE) * sc, 30, 70));",
    "const r = arch === 'hazard' ? 26 : arch === 'trap' ? (bh.r || 70) * Math.max(hitScale(move, m), 0.9) * TUNE.BAL.TRAP_R : (bh.r || clamp(((fx.explosionRange || 1) * TUNE.TILE) * sc, 30, 70)) * TUNE.BAL.LOB_R;"],
  ['balance lob time', "delay: arch === 'trap' ? 0.4 : 0.55 + i * 0.12,", "delay: arch === 'trap' ? 0.4 : (0.55 + i * 0.12) * TUNE.BAL.LOB_T,"],
  ['balance sweep', 'thick: bh.thick || 30,', 'thick: (bh.thick || 30) * TUNE.BAL.SWEEP_THICK,'],
  ['balance area time', 'r, t: 0, dur: bh.huge ? 0.55 : 0.4, hit: false,', 'r, t: 0, dur: (bh.huge ? 0.55 : 0.4) * TUNE.BAL.AREA_T, hit: false,'],
  ['balance dig', 'B.areas.push({ side: side.idx, move, x: e.x, y: e.y, r: 62, t: 0, dur: 0.3, hit: false });', 'B.areas.push({ side: side.idx, move, x: e.x, y: e.y, r: 62 * TUNE.BAL.AREA_R, t: 0, dur: 0.3, hit: false });'],
  ['balance melee hop', '      e.kx += e.aimX * 90; e.ky += e.aimY * 90;', '      e.kx += e.aimX * TUNE.BAL.MELEE_HOP; e.ky += e.aimY * TUNE.BAL.MELEE_HOP;'],
  ['balance trap landing', "    else if (k.kind === 'trap') placeTrap(side, k.move, k.x, k.y, k.r);",
    "    else if (k.kind === 'trap') { placeTrap(side, k.move, k.x, k.y, k.r); if (k.move.category !== 'Status') explodeAt(side, k.move, k.x, k.y, k.r * 0.79, { mul: TUNE.BAL.TRAP_HIT }); }"],
  // CPU reactions take time like a player's (cpuRead: its tier's reaction time, never under READ_MIN, even for a champion):
  // a wind-up shorter than that (a tapped shot, a quick jab, a dash) can't be read and rolled away from, it needs that long to
  // see where a lob will land before running from it, and half that to see a shot coming (point-blank shots can't be rolled)
  ['balance cpu read', 'function cpuThink(side, dt) {', 'const cpuRead = T => Math.max(T.react, TUNE.BAL.READ_MIN);\nfunction cpuThink(side, dt) {'],
  ['balance cpu windup read', '&& fe.act.wind - fe.act.t < 0.25) {', '&& fe.act.wind - fe.act.t < 0.25 && fe.act.wind >= cpuRead(T)) {'],
  ['balance cpu lob read', '    ai.dodged.add(k); if (Math.random() < T.dodge + 0.2) ai.flee = { x: e.x - k.x, y: e.y - k.y, t: 0.5 };',
    '    if (k.t < cpuRead(T)) continue;\n    ai.dodged.add(k); if (Math.random() < T.dodge) ai.flee = { x: e.x - k.x, y: e.y - k.y, t: 0.5 };'],
  ['balance cpu shot read', '    if (closing && tti < 0.35 + T.react * 0.3 && segDist(', '    if (closing && p.t >= cpuRead(T) * 0.5 && tti < 0.35 + T.react * 0.3 && segDist('],
  // a fanned volley (Swift, Leaf Storm, Air Cutter) is one attack to dodge, not five chances to roll
  ['balance cpu volley seen', '    if (p.side === side.idx || ai.dodged.has(p)) continue;', '    if (p.side === side.idx || ai.dodged.has(p.vol || p)) continue;'],
  ['balance cpu volley dodged', '      ai.dodged.add(p);\n', '      ai.dodged.add(p.vol || p);\n'],
  // crash found by tools/balance-check.mjs --cpu: a mon KOd by recoil / Rocky Helmet right after U-turn (or Roared out) is
  // replaced by that move's own swap timer during the KO pause; afterKO then found nobody left to send out and threw
  ['balance ko swap guard', 'function afterKO(side) {\n', 'function afterKO(side) {\n  if (!activeMon(side).fainted) return; // a swap already brought someone out\n'],
  // a dash starts from as far as it runs (its PMD range was the tile hitbox: Iron Head 2.4 m)
  ['balance cpu dash range', "a === 'dash' ? rangePx(move, 90) * 0.9 :", "a === 'dash' ? Math.max(rangePx(move, 90) * 0.9, 190 * (bh.dist || 1) * TUNE.BAL.DASH_DIST * 0.75) :"],
  // CPU: fire from as far as each move now reaches, and value a laser by the ~3 hits a cast really lands (it was valued as one)
  ['balance cpu strike range', "  if (a === 'strike') return rangePx(move, 120) * 1.1;", "  if (a === 'strike') return balRange(move, 120) * 1.1;"],
  ['balance cpu wave range', "  if (a === 'wave') return (bh.len || 260) * 0.8;", "  if (a === 'wave') return (bh.len || 260) * TUNE.BAL.WAVE_LEN * 0.8;"],
  ['balance cpu lunge range', "  if (a === 'lunge') return 150 * (bh.dist || 1) + 20;", "  if (a === 'lunge') return 150 * (bh.dist || 1) * TUNE.BAL.DASH_DIST + 20;"],
  ['balance cpu melee range', "  if (a === 'melee') return 34 + TUNE.MELEE.REACH * 0.6 + (bh.reach || 0);", "  if (a === 'melee') return 34 + TUNE.MELEE.REACH * 0.6 + (bh.reach || 0) + 60; // the hop and the swing's step close the rest"],
  ['balance cpu shot range', "a === 'self' ? 9999 : rangePx(move, 120) * 0.85;", "a === 'self' ? 9999 : balRange(move, 120) * 0.85;"],
  ['balance cpu value', "* (arch === 'area' || arch === 'wave' ? 1.2 : arch === 'sweep' ? 2.2 : 1) * trapMul;",
    "* (arch === 'area' || arch === 'wave' ? 1.2 : arch === 'sweep' ? 2.2 : arch === 'laser' ? LASERS[mv.id].total * 0.6 : 1) * trapMul;"],
];
