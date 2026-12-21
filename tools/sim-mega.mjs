// Mega Evolution as a game-style cinematic (appended by tools/import-sim.mjs after the aim patches). The 3D layer
// (src/battle/fx/mega.ts: rainbow strands, prismatic cocoon, shatter, Mega mark, camera shot) stages it from B.mega.t, so
// the sim only keeps time: a longer charge, the whole fight frozen through the reveal too, and none of the old 2D spark /
// pillar / sheet cues (they drew over the 3D sequence). MEGA_CHARGE / MEGA_REVEAL must match fx/mega.ts.
export const MEGA_PATCHES = [
  // 3.64 s: the hit in public/assets/sfx/mega-evolve.mp3 is the evolution (fx/mega.ts MEGA_SFX_HIT)
  ['mega timing', 'const MEGA_CHARGE = 1.1,', 'const MEGA_CHARGE = 3.64, MEGA_REVEAL = 0.95,'],
  ['mega freeze', `  e.act = null; e.dash = null; e.iframes = Math.max(e.iframes, MEGA_CHARGE + 0.6);
  B.mega = { side, m, ms, t: 0 };
  B.hitstop = Math.max(B.hitstop, MEGA_CHARGE);
  spawnFx('Charge_Up', e.x, e.y - 12 * SS, { scale: SS, loops: 2 });`, `  e.act = null; e.dash = null; e.laser = null; e.iframes = Math.max(e.iframes, MEGA_CHARGE + MEGA_REVEAL + 0.6);
  B.mega = { side, m, ms, t: 0 };
  B.hitstop = Math.max(B.hitstop, MEGA_CHARGE + MEGA_REVEAL);   // both fighters hold still through the whole cinematic`],
  ['mega charge cues', `    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2, R = rand(60, 110), L = 0.3;
      B.fx.push({ spark: true, home: true, x: e.x + Math.cos(a) * R, y: cy + Math.sin(a) * R * 0.7, vx: -Math.cos(a) * R / L, vy: -Math.sin(a) * R * 0.7 / L, t: 0, life: L, col: RAINBOW[Math.random() * 7 | 0] });
    }
    if (g.t >= 0.4 && !g.col) { g.col = true; B.fx.push({ column: 'Column_Pink', x: e.x, y: e.y, t: 0, life: MEGA_CHARGE - 0.3 }); }
`, `    void cy; void e;   // the charge is all 3D (fx/mega.ts)
`],
  ['mega end', 'if (g.t > MEGA_CHARGE + 1.2) B.mega = null;', 'if (g.t > MEGA_CHARGE + MEGA_REVEAL) B.mega = null;'],
  ['mega flash cues', `  impact(e.x, cy, 0.16); flash(0.15);
  spawnFx('Mega_Background_Yellow', e.x, cy, { ft: 3, scale: SS * 0.75 });
  spawnFx('Mega_Background_Red', e.x, cy, { ft: 4, scale: SS * 1.25 });
  for (let i = 0; i < 4; i++) after(i * 0.08, () => ring(e.x, e.y - 12 * SS, 24 + i * 18, ['#ff6bd6', '#6bd8ff', '#ffe36b', '#fff'][i]));
  for (const c of RAINBOW) sparks(e.x, cy, 0, Math.PI, 5, c, 340, 0.6);`, `  flash(0.18); shake(10);   // the shell breaking: rings, shards and the Mega mark are 3D (fx/mega.ts)`],
];
