// 3, 2, 1, GO! before every real battle (appended by tools/import-sim.mjs). The loading screen hands over only once the
// 3D fighters are built (and online, once the other side has loaded too: public/ui/ui.js LoadingScene), then sets
// B.countdown = 3: the sim holds everything still until it runs out (inputs, CPUs, timers, the clock), then B.goT shows
// GO! for a moment while the fight is already on. public/ui/za-theme.js draws the numbers. Synced to guests (netsync).
export const COUNTDOWN_PATCHES = [
  ['countdown hold', '  if (B.hitstop > 0) { B.hitstop -= dt; return; }\n  B.time += dt;',
    '  if (B.countdown > 0) {   // 3, 2, 1: everyone holds still - but the send-outs play, so both sides are out by GO!\n    for (const s of B.sides) if (s.ent.enterT > 0) s.ent.enterT -= dt;\n    B.countdown -= dt; if (B.countdown <= 0) { B.countdown = 0; B.goT = 0.9; } return;\n  }\n  if (B.hitstop > 0) { B.hitstop -= dt; return; }\n  B.time += dt;'],
  ['countdown go', '  if (B.flashT > 0) B.flashT -= dt;', '  if (B.flashT > 0) B.flashT -= dt;\n  if (B.goT > 0) B.goT -= dt;'],
];
export const COUNTDOWN_NETSYNC = [
  ['countdown send', 'mega: B.mega && { side: B.mega.side.idx, t: B.mega.t, done: B.mega.done },', 'mega: B.mega && { side: B.mega.side.idx, t: B.mega.t, done: B.mega.done }, cd: B.countdown || 0, go: B.goT || 0,'],
  ['countdown recv', 'B.mega = R.mega && { side: B.sides[R.mega.side], t: R.mega.t, done: R.mega.done };', 'B.mega = R.mega && { side: B.sides[R.mega.side], t: R.mega.t, done: R.mega.done }; B.countdown = R.cd || 0; B.goT = R.go || 0;'],
];
