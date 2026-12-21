// The global damage dial (appended last by tools/import-sim.mjs). TUNE.DMG_SCALE scales every point of damage in the
// game: each hit (calcDamage, after every other modifier) and each chip (burn, poison, weather, hazards, Life Orb, Rough
// Skin, Rocky Helmet, Leech Seed...). Not scaled: recoil taken from the damage dealt (already scaled once), and HP costs
// (Belly Drum, Explosion's self-KO, Mind Blown: why 'self'). Healing is untouched.
// 0.5 since 2026-12-22: the user halved all damage after the move balance pass sped fights up.
export const DAMAGE_PATCHES = [
  ['damage dial', '  FIGHT_SCALE: 0.13,', '  FIGHT_SCALE: 0.13,\n  DMG_SCALE: 0.5,        // every hit and chip in the game (tools/sim-damage.mjs)'],
  ['damage dial hits and chips', 'function chip(side, m, amt, why) {\n  if (m.fainted || amt <= 0) return;',
    'const calcDamage0 = calcDamage;\ncalcDamage = function (att, def, move, opts) { const r = calcDamage0(att, def, move, opts); if (r && r.dmg > 0) r.dmg = Math.max(1, Math.round(r.dmg * TUNE.DMG_SCALE)); return r; };\nfunction chip(side, m, amt, why) {\n  if (why !== \'self\' && why !== \'recoilhit\') amt *= TUNE.DMG_SCALE;\n  if (m.fainted || amt <= 0) return;'],
  ['damage dial recoil', "if (move.recoil && !abil(m, 'rockhead')) chip(side, m, dmg * move.recoil[0] / move.recoil[1], 'recoil');", "if (move.recoil && !abil(m, 'rockhead')) chip(side, m, dmg * move.recoil[0] / move.recoil[1], 'recoilhit');"],
];
