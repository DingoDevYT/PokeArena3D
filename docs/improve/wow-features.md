# Make it way cooler: 25 wow features, ranked by wow-per-effort

Scope: features beyond polish. Each item says what the player sees, which files and functions change, what assets it
needs (and whether they already exist), how it behaves online, how to verify it, and what it costs. Line numbers are as
of commit `0c8b6836`. This doc assumes the UI stays in the Legends Z-A direction (refs in `tools/src/research/za-refs/`)
and that damage pace (`TUNE.DMG_SCALE 0.5`) is the user's and is not touched.

Ranking: **score = wow² x reach / effort-days**. Wow is 1-5. Reach: 3 = every match, 2 = many matches, 1 = one mode.
Wow is squared because one moment players remember beats three nobody notices.

Legend: Effort **S** up to 1 day, **M** 2-5 days, **L** 1-3 weeks (one focused dev or agent). **RULES** = changes what
happens in a fight: ship it behind a toggle, default Off, until the user says yes. **(big)** = largest absolute impact:
worth building even though the ratio is lower.

Coordination: `docs/improve/flow-audit.md` owns menu flow, the Settings tabs (its R7) and the content of the results
screen (its R10). Items here add settings rows into those tabs, decide what the 3D view does before and behind the
results, and plug new modes into its main-menu layout (its 4.2).

## Ranked list

| # | Feature | Wow | Reach | Effort | Score | Flags | Needs |
|---|---|---|---|---|---|---|---|
| 1 | Bullet-time final KO | 5 | 3 | S-M (1.5 d) | 50 | | F0-lite |
| 2 | Victory pose and a 3D result screen | 4 | 3 | S (1 d) | 48 | | 1 |
| 3 | Real Poke Ball throws, opens and recalls | 4 | 3 | S-M (1.5 d) | 32 | | |
| 4 | Move effects light the arena | 4 | 3 | S-M (1.5 d) | 32 | | |
| 5 | Mega Evolution with the trainer's Key Stone | 4 | 2 | S (1 d) | 32 | | |
| 6 | "Last Pokemon" music and cinematic audio | 3 | 3 | S (1 d) | 27 | | |
| 7 | Cover that shatters | 3 | 2 | S (0.75 d) | 24 | | |
| 8 | Gamepad rumble | 2 | 3 | S (0.5 d) | 24 | | |
| 9 | Battle intro: RANKED BATTLE fly-over, staggered send-outs | 5 | 3 | M (3.5 d) | 21 | (big) | F0, 3 |
| 10 | Signature-move cut-ins | 4 | 2 | S-M (1.5 d) | 21 | style check | |
| 11 | Beam Struggle (clash mash) | 5 | 2 | M (3 d) | 17 | RULES (big) | F0 |
| 12 | Shiny Pokemon | 4 | 2 | M (2.5 d) | 13 | | |
| 13 | Trainer emotes and quick chat, online too | 3 | 2 | S-M (1.5 d) | 12 | | |
| 14 | Weather that changes the world | 4 | 2 | M (3 d) | 11 | | |
| 15 | Kanto League ladder with Z-A Royale progression | 5 | 3 | L (8 d; v1 M 4-5 d) | 9 | (big) | 9, 18, 19 |
| 16 | Director-cut title screen and Exhibition mode | 3 | 3 | M (3 d) | 9 | | F0 |
| 17 | Night battles (Z-A Battle Zone look) | 4 | 2 | M (4 d) | 8 | | 4 |
| 18 | Cosmetics and the Boutique | 4 | 2 | M (4 d) | 8 | | trainer rework |
| 19 | Bonus cards (daily challenges, Z-A style) | 3 | 2 | M (3 d) | 6 | | 15 |
| 20 | Real Kanto gym arenas with living crowds | 5 | 2 | L (10 d) | 5 | (big) | 15 |
| 21 | Alpha Pokemon battles | 4 | 1 | M (3.5 d) | 4.6 | RULES (own mode) | 17 |
| 22 | Instant replay and highlight reel | 4 | 2 | L (8 d) | 4 | | F0 |
| 23 | Stage events (arena hazards) | 4 | 1 | M-L (5 d) | 3.2 | RULES | |
| 24 | Photo mode | 3 | 1 | M (3 d) | 3 | | |
| 25 | Online spectators | 3 | 1 | L (6 d) | 1.5 | | 16, 22 |

## Ground rules for every item

1. **Generated files are never hand-edited.** `public/ui/core.js`, `ui.js`, `online.js` come from `tools/import-ui.mjs`
   (named find/replace patches). `public/sim/battle.js` and `netsync.js` come from `tools/import-sim.mjs` plus patch
   modules such as `tools/sim-countdown.mjs`: an anchor string that must match exactly once, and a `*_NETSYNC` list when a
   new `B` field must reach guests. Hand-written layers: `public/ui/za-theme.js` (+ `.css`) and `src/`.
2. **Warm before you show.** Every new mesh or material in a battle must draw once behind the loading screen: add it to
   `Vfx.warmUp()` (`src/battle/vfx.ts:175`) or the warm-up shots in `Battle3D.load()` (`src/battle/battle3d.ts:96-123`)
   and `warmBodies()` (`:144`). Verify by wrapping `renderer._nodes._createNodeBuilder` and counting builds on the
   feature's first use: it must be 0. Shader stalls are the biggest regression risk in this codebase.
3. **Lights are a fixed pool.** Never add, remove or toggle the visibility of a light mid-battle: the lights hash changes
   and every material recompiles. Drive intensity instead.
4. **Z-A look only.** Build from the za-theme parts: `zaGlass`, `zaSplash` (its own comment calls it "the RANKED BATTLE
   look"), `zaBanner`, `zaBtn`, `hudChip`, `zaTypeBadge`, `zaBar`, `zaToast`, the `ZA` palette. Match the reference
   images. No new visual language.
5. **PC first, pad equal.** Every new action gets a keyboard/mouse and a pad binding. Free in battle today (from
   `public/ui/core.js:147-158`): keys T, G, V, C, X, Z, R; pad D-pad (menus only), View/Back (`PAD_BTN.BACK`), L3.
6. **Online is host-authoritative.** Whatever both screens must agree on either derives from state that already syncs
   (`snapState`, `public/sim/netsync.js:148-166`; a side's own fields all serialize) or rides the reliable `ctl`
   channel. Purely cosmetic things may stay local.
7. **Rules changes ship behind a Setup or Settings toggle, default Off,** until the user OKs them.
8. **Cinematics are skippable** (A / Enter / click) and share one Settings row: "Cinematics: Full / Short / Off".
   Rematches default to Short.
9. **Framing matrix for every new camera shot:** Pikachu, Gyarados, Snorlax, Charizard airborne, Exeggutor (tall),
   Staryu (no head) on Sunlit Grove (flat) and Victory Road (terrain), at 1536x864 and one phone-landscape size. Fix
   outliers with a rule that holds for all, never a per-species hack.
10. **Budget.** The site is ~720 MB of the 1 GB Pages cap. Each item lists its bytes. Re-run `tools/deploy-ignore.mjs`
    and the compress tools when models are added.

---

## F0. Foundation: the Director (cinematic camera and post toolkit)

Not ranked on its own: items 1, 2, 9, 11, 16 and 22 all need a camera that can take over from the gameplay camera,
cut between shots and give it back. Today only the Mega cinematic does this, with its own one-off code.

- New `src/battle/director.ts`: `class Director { busy; hideHud; skippable; play(name, shots, opts); update(realDt, ctx); skip() }`
  where a shot is `{ dur, blend: 'cut' | 'ease' | 'whip', at(t01, ctx, out: { pos, look, fov, roll }) }`.
  Shot library: `aerial(arena)`, `twoShot(a, b)`, `heroLow(mon)`, `overShoulder(trainer, target)`,
  `orbitPoint(p, r, h, degrees)`, `pullBack(p)`, `clash(beamA, beamB)`.
- Occlusion: move the rock test out of `TPSCamera.orbit` (`src/battle/camera.ts:147-157`, `blocked()`) into a shared
  helper and use it for every shot (flip the arc or pull in when blocked); `keepClear()` (`camera.ts:230-239`) keeps
  shots out of terrain.
- `TPSCamera.cine(w, pos, look)` (`camera.ts:99-104`) gains optional `fov` and `roll` (lerp `cam.fov`, `rotateZ(roll * w)`,
  `updateProjectionMatrix()` only when changed). `MegaCine` keeps working unchanged.
- `Battle3D.draw()` (`battle3d.ts:264-266`): the Director's shot wins over gameplay; the Mega shot wins over the Director.
- Post toolkit in `src/engine/renderer.ts` `view()` (`:63-89`), all uniforms so nothing recompiles: letterbox `bars`
  (0..1), `vignette`, chromatic `aberration` (sample the scene-pass texture at +-offset for R and B on big hits),
  `contrast`/`saturation` grade. Expose them on `View` like `flash` and `dim`.
- HUD: the Mega HUD-fade wrapper (`public/ui/za-theme.js:1656-1667`) gets one more condition:
  `|| (window.R3D && R3D.battle.dir && R3D.battle.dir.hideHud)`.
- Skip: in the za-theme `BattleScene` wrapper, `okHit()` or a click while `dir.skippable` calls `R3D.battle.dir.skip()`.
- Effort: a two-shot "lite" version ships inside item 1 (0.5 d); the full library is M (2 d) and grows with each consumer.

---

## 1. Bullet-time final KO

**Player sees:** the hit that empties a team freezes the world mid-impact. Sparks hang in the air, the camera whips
through a 140-degree orbit around the frozen blow, then time comes back at 0.3x as the loser topples. A gold Z-A
**K.O.!** splash lands, the music drops under a low-pass, and it flows into item 2. Today the last hit looks like every
other hit and VICTORY appears over the frozen gameplay camera (`za-theme.js:808`).

**Build**
- Sim, new `tools/sim-finale.mjs` (same shape as `tools/sim-countdown.mjs`), imported in `tools/import-sim.mjs`:
  - `faint()` (`public/sim/battle.js:644`), anchor `    B.hitstop = 0.18; B.cam.punch = 0.3; shake(6);` becomes
    `const last = !remaining(side); B.hitstop = last ? 0.9 : 0.18; B.cam.punch = 0.3; shake(last ? 14 : 6); if (last) B.finale = { side: side.idx, t: 0 };`
  - `updateBattle()` (`battle.js:1420`), after `if (!B) return;`:
    `if (B.finale && !B.over) { B.finale.t += dt; if (B.hitstop <= 0 && B.finale.t < 1.9) dt *= 0.3; }`
    (0.9 s freeze, then about 1 s at 0.3x; the match now ends about 3.3 s after the hit instead of 1.6 s).
  - `FINALE_NETSYNC`: `snapState` adds `fin: B.finale && { s: B.finale.side, t: B.finale.t }`; `N.apply` restores it;
    `N.step` scales its `dt` the same way so the guest's dead reckoning doesn't run 3x fast.
- 3D: Director shot `bulletTime(loser, attacker)`: centre on the loser's `MonView.centre`, radius
  `2.2 + 1.2 * max(heights)`, 140-degree ease-in-out arc over 0.9 s, FOV 52 to 42, slight push-in, letterbox bars and
  vignette from F0. Flip the arc when the rock test says it's blocked.
- `Battle3D.draw()` (`battle3d.ts:257`): while frozen, pass `vfx.update(dtS * 0.04)` instead of 0 so sparks creep
  (that creep is what reads as bullet time); the fighters stay at dt 0.
- `public/ui/za-theme.js`: on the first frame with `B.finale && B.hitstop <= 0`, slam in
  `zaSplash('K.O.!', VW / 2, VH * 0.42, 200 * s, { color: '#fff6b0', glow: 'rgba(255,212,71,0.8)' })`
  (scale 1.6 to 1 in 0.15 s, 0.1 s white flash, styled like the GO! in `zaCountdown`, `:1620`). Hide the HUD via
  F0. Hold the results block (`:808`) until `!R3D.battle.dir.busy`.
- Audio: item 6's `duck()` during the freeze; SFX at rate 0.6.
- Add `function remaining(s: Side): number;` to `src/game/globals.d.ts`.

**Assets:** none. **Online:** the freeze is `B.hitstop` (already synced) and `B.finale` rides the new netsync patch;
each screen plays the shot locally.
**Verify:** `tools/qa-arena.js`: `QA.start('grove', ['pikachu'], ['lapras'])`, step to the KO, `QA.shot` at 0, 0.45
and 0.9 s of the orbit; again with Gyarados vs Snorlax on `victory` (camera never inside rock or cliff).
`node tools/sim-check.mjs 10` still ends every battle. Zero shader builds on the first finale. Two tabs online: both
freeze and splash together.
**Effort:** S-M (1.5 d including Director-lite).

## 2. Victory pose and a 3D result screen

**Player sees:** after the K.O., a hero shot of the winning Pokemon (low 3/4 front, it roars, happy face), a cut to
its trainer cheering seen over the shoulder (or slumping on a loss), then a slow pull-back with confetti in your colour
as the results come in, with the 3D pose still visible behind them.

**Build**
- Director sequence: `heroLow(winner)` 1.6 s, `overShoulder(trainer, winner)` 1.4 s, `pullBack()` (holds under the
  results). On a loss: `heroLow` on the downed body, then the losing trainer's 'sad'.
- `src/battle/mon.ts`: `MonView.celebrate()` plays `CLIP.roar` (`mon.ts:10`) once with a hold flag so `update()` doesn't
  re-pick Idle until it ends (Roar is a one-shot that returns to idle: `src/engine/anim/AnimationController.ts:4`).
  Faces already switch to happy/smile on `b.over && b.winner === s.idx` (`mon.ts:327`).
- `src/battle/trainer.ts`: cheer/sad are already set on `b.over` (`:157-160`); add `TrainerView.headW(out)` for framing.
- Confetti: Kit particles `SH.bit` / `SH.petal` (`src/battle/fx/quads.ts:12-19`) in cyan and white (you) or pink (foe),
  two bursts above the winner. No new shader.
- Results backdrop (`za-theme.js:808-830`): flow-audit R10 owns the content (record, team row, NEXT button). This item
  changes when and over what it appears: after the victory sequence (or at once on skip), and over a lighter backdrop (a
  side panel or a 0.45 dim instead of today's 0.74 full-screen fill) so the pose reads. Compact mode (`zaC()`) keeps the
  full-screen panel.

**Assets:** none. **Online:** both screens run it from synced `B.over` / `B.winner`.
**Verify:** framing matrix; the panel never covers the winner (project its centre with `R3D.battle.project`, mirror
the panel if needed); rematch input still works at `endT > 1.5` (`public/ui/ui.js:417`); Restart from pause stops the
Director.
**Effort:** S (1 d).

## 3. Real Poke Ball throws, opens and recalls

**Player sees:** the trainer winds up, a ball leaves their hand, bounces, snaps open in a burst of light and the
Pokemon grows out of it. A swap fires a quick ball streak, and a red tether pulls the old Pokemon back into the ball.
Today there is no ball: the trainer mimes a throw and the body grows out of a flash.

**Build**
- New `src/battle/pokeball.ts`: procedural toon ball (two hemisphere `SphereGeometry`s, a `TorusGeometry` band, a
  button disc; `MeshToonNodeMaterial` so the outline pass inks it); the lid sits in a pivot group and opens 0 to 110
  degrees in 0.12 s. API: `throwArc(from, to, apex, dur, onOpen)`, `streak(from, to, 0.15)`, `pop(at)`,
  `recall(hand, body)`.
- Hand position: the Masters rips and the LGPE trainer rigs both have `RHand`/`LHand` bones (checked in
  `public/trainers/red.glb`, `serena.glb` and the LGPE `tr0008`). Add `TrainerModel.handW(out, 'R' | 'L')`, and find the
  `throw` clip's release frame once per GLTF by sampling RHand speed with `mixer.setTime` (the way `mon.ts` measures
  attack impact frames).
- Mid-fight swaps: the sim swaps instantly (`sendOut`, `battle.js:514-524`: `enterT 0.35`, i-frames), so there is no
  time for a 0.7 s flight. `TrainerView.update` already plays 'throw' when `s.cur` changes (`trainer.ts:162-165`);
  add `streak` plus `pop` at the body while it grows (`mon.ts:277-279`). The full arc plays only in the intro (item 9).
- Recall: on `doSwap` (`battle.js:568-577`), a red tether (a `LaserRig` from `src/battle/fx/beams.ts` with a red
  palette, 0.3 s) from the trainer's hand to the shrinking ghost (`mon.ts:121`); the lid snaps shut.
- Warm: one open ball drawn at y = -50 in `Vfx.warmUp()` (`vfx.ts:175-190`).
- Skins (with item 18): colour sets for poke, great, ultra, master, premier, luxury and cherish (top, band, button,
  emissive), read from the equipped cosmetics.

**Assets:** none needed (procedural, 0 bytes). Sounds already in the repo: `public/assets/sfx/DUN_Throw_Start.ogg`,
`DUN_Throw_Arc.ogg`, `public/assets/sfx-move/_recall.mp3`. A real ball open/click sound is an asset ask (see the end).
**Online:** derived from `s.cur`, which syncs.
**Verify:** spam swaps 1-6 on grove: the ball reaches the body (fliers too), the tether finds the ghost, zero shader
builds on the first throw; bounce height follows `groundY` on victory.
**Effort:** S-M (1.5 d).

## 4. Move effects light the arena

**Player sees:** Flamethrower washes the ground and the foe in orange, Thunderbolt strobes yellow, Hyper Beam floods
the arena, the Mega cocoon throws rainbow light. Effects stop looking pasted on.

**Build**
- In the `Vfx` constructor (`vfx.ts:119`), add 4 `PointLight`s (no shadows, distance about 9 m, decay 2, intensity 0)
  to `this.root`. `Vfx` is built before `Battle3D.load()`'s warm-up compile (`battle3d.ts:93`), so the pipelines
  include them.
- `lightPass()` at the end of `Vfx.update()` (`vfx.ts:133-166`). Candidates: laser mouths and contact points (known
  in `laser()`), charging and held orbs (the `act` branches in `status()`, `vfx.ts:1205-1235`), big Fire, Electric,
  Psychic, Dragon and Ghost projectiles, `K.flash()` events (record position, colour, size and life in a small ring in
  `src/battle/fx/kit.ts` `flash()`), and the Mega cocoon. Score = strength / distance to camera; take the top 4; ease
  intensity (30 ms up, 150 ms down) so it doesn't flicker; colour = `palOf(type).main` (`src/battle/fx/style.ts`).
- Ground rule 3 applies: lights are never removed or hidden. A Settings row "Effect lights: 4 / 2 / Off" is read
  before load, so a different count compiles behind the loading bar, never mid-fight.

**Assets:** none. **Online:** local, from synced state.
**Verify:** `QA.perf(300)` on plaza and crater before and after (budget: at most +1 ms per frame at 1536x864, and
`renderer.autoScale` must not step down); screenshots of Flamethrower on pass and plaza; pale bodies (Lapras, Snorlax's
belly) not blown out on the toon ramp.
**Effort:** S-M (1.5 d).

## 5. Mega Evolution with the trainer's Key Stone

**Player sees:** what `tools/src/research/za-refs/za_megaevolution.jpg` shows. The camera finds the trainer raising
their wrist, the Key Stone flares, rainbow streaks shoot from the wrist to the Pokemon, then the existing cocoon,
shatter and reveal. Today the cinematic never shows the trainer.

**Build**
- `MegaCine.update()` (`src/battle/fx/mega.ts:129`) receives the trainers (pass them into `Vfx` at `battle3d.ts:93`,
  or set `vfx.mega.trainers` in `attach()`).
- New first beat inside the fixed 3.64 s charge (the sound sets it, `mega.ts:22-23`): about 0.8 s on the trainer (low
  3/4 front, FOV 40) while they play 'command' (already triggered on Mega, `trainer.ts:174-175`; swap in an arm-raise
  clip when the trainer rework has one), with `K.flash` and a flare at `LHand`.
- The strands (`mega.ts:171-193`) start at the wrist for that beat instead of all round, then spiral as now; the camera
  cuts to the existing Pokemon orbit (`mega.ts:141-148`). Shift the strand start in the 1.7 s design timeline from
  T 0.14 to about T 0.38.

**Assets:** optional Key Stone bracelet; a procedural ring and gem is enough. **Online:** `B.mega` already syncs.
**Verify:** Red's Charizard (holds Charizardite X in `src/data/trainers.json`) and a player team with a stone; the
shell still breaks on the sound's hit.
**Effort:** S (1 d).

## 6. "Last Pokemon" music and cinematic audio

**Player hears:** when either side is down to its last Pokemon, the music crosses to a final-Pokemon arrangement with a
"LAST POKEMON!" callout; at low HP the tempo lifts; bullet time (item 1) and the pause menu muffle the music under a
low-pass; SFX pitch down in slow motion.

**Build** (all in `public/ui/za-theme.js`, since `core.js` is generated)
- Wrap `AUDIO.playMusic` (`public/ui/core.js:102-108`): route each new `Audio` element through Web Audio once
  (`createMediaElementSource` to a lowpass `BiquadFilterNode` to a `GainNode`; a WeakMap so each element is wired only
  once). Expose `ZA_AUDIO.duck(k)`, `ZA_AUDIO.tempo(r)` (`preservesPitch = true; playbackRate = r`) and
  `ZA_AUDIO.crossfade(src, secs)` (two elements, gains ramped with `setTargetAtTime`).
- Wrap `AUDIO.play` so `rate` is multiplied by `ZA_AUDIO.rate` (0.6 during bullet time).
- Triggers in the BattleScene draw wrapper: the first frame with `remaining(side) === 1` for either side crosses to
  `FINAL_MUSIC[trainerId] || cfg.music` and shows the callout; your active Pokemon under 25% HP sets tempo 1.06 (plus a
  soft synthesised heartbeat, no asset); `B.paused` ducks to 0.5.
- Settings row: "Pinch music: On / Off".

**Assets:** works with the 12 tracks in `public/assets/music`; proper final-Pokemon arrangements are an asset ask
(3-5 MB each). **Online:** local, from synced team state.
**Verify:** against Red it triggers once per match and resets on rematch; no clicks (ramped gains); the graph stays
wired across menu and battle track changes.
**Effort:** S (1 d).

## 7. Cover that shatters

**Player sees:** a broken boulder bursts into tumbling rock chunks and a dust ring with a thud; Power Plant oil drums
explode in fire; small gravestones crumble with a ghostly wisp. Today broken cover shrinks and sinks
(`src/battle/arenas/kit.ts:232`).

**Build**
- `solids()` tick (`kit.ts:226-242`): where a rock first goes missing (`!live && r.dead === undefined`, `:231`), push
  `{ prop: r.src.prop, x, y, z, r }` onto a new `w.events` list exposed on `ArenaView` by `done()` (`kit.ts:386-391`),
  and hide the prop at once (no sink).
- `Battle3D.draw()` (`battle3d.ts:261`) drains `this.arena.events` into a new `Vfx.shatter(e)`: stone uses
  `K.rockBurst(x, y, z, 10, 5, r * 0.35, colour, 5)` (`fx/kit.ts:119`, already a debris sim with bounce), `K.puff`
  dust, a `K.shock` ring and a small local camera kick; `barrel` adds `K.typeBits('Fire')`, an orange `K.flash` and
  smoke; `tombB` adds a rising purple `SH.swirl`.
- Sounds already exist: `public/assets/sfx/_UNK_DUN_Break.ogg`, `_UNK_DUN_Shatter.ogg`.

**Online:** rock HP is in snapshots, so guests see the same break.
**Verify:** break every breakable kind on victory, plant and tower; during Earthquake the RockBatch (cap 110) still
has room (`fling` skips at 75%).
**Effort:** S (0.5-1 d).

## 8. Gamepad rumble

**Player feels:** hits taken, your laser humming, a clash pulsing on its beat, a KO thump, the Mega charge building to
a burst, a crisp tick when a dodge's i-frames eat an attack.

**Build**
- `src/game/input.ts`: `export function rumble(strong, weak, ms)` calls
  `vibrationActuator.playEffect('dual-rumble', { duration, strongMagnitude, weakMagnitude })` on connected pads;
  throttle to one call per 60 ms; only when `INPUT.usingPad` and the setting is on.
- Triggers from synced state, checked in `Battle3D.draw()`: your `e.flash` rising edge (strength from HP lost), your
  laser active (weak 0.15, re-sent every 100 ms), a clash (pulse every 280 ms, the sim's ring beat at
  `battle.js:1856-1857`), a KO (1.0 / 1.0, 350 ms), Mega charge (weak ramp over 3.6 s, then a strong burst).
- Settings row "Rumble: On / Off" (pad only).

**Verify:** an Xbox pad and a DualSense in Chrome on Windows; nothing on keyboard; nothing while paused.
**Effort:** S (0.5 d).

## 9. Battle intro: RANKED BATTLE fly-over and staggered send-outs (big)

**Player sees:** every fight opens like a broadcast. An aerial shot sweeps over the arena while two rows of huge gold
outlined text ("RANKED BATTLE", "TRAINER BATTLE" or "ONLINE BATTLE") scroll in opposite directions, exactly the Z-A
banner in `tools/src/research/za-refs/za_battleclub-wildzone3.jpg`. Cut to over your trainer's shoulder (Z-A's own
battle framing): they throw, the ball arcs, the lead pops out and a Z-A name plate (level tag, name, type badges)
slides in. The foe's side mirrors it in pink. The camera swoops down behind your Pokemon, the HUD fades in, 3, 2, 1, GO!

**Build**
- Timeline, Full (about 4.4 s before the usual 3 s countdown): 0-1.6 s `aerial` plus marquee; 1.6-3.0 s your side
  (`overShoulder(trainer, spawn)`, `trainer.cue('throw')`, item 3's `throwArc`, reveal, cry); 3.0-4.4 s foe side; the
  swoop blends `cine` weight 1 to 0 into the TPS camera during the 3 s countdown. Short (rematches): both send-outs on
  one two-shot, about 1.6 s. Off: today's behaviour.
- Countdown length: the import-ui patches `'3D start'` (`startBattleA`, `public/ui/ui.js:359`) and
  `'3D ready, countdown'` (`ui.js:387`) both set `B.countdown = 3`; change them to
  `B.countdown = 3 + (window.ZA_INTRO ? ZA_INTRO(cfg) : 0)`. `zaCountdown()` (`za-theme.js:1620`) returns early while
  `cd > 3`, so the numbers only show for the last 3 s. Guests get `B.countdown` from snapshots (`cd`), so both screens
  run the same timeline.
- Hold the reveals: `MonView` gets `held = true` until the Director calls `release()`, which replays the enter
  grow-in (`mon.ts:277-279`) locally. The sim plays the first send-out cries at `startBattle` (`battle.js:520`): a
  small sim patch skips the cry for `first`, and the 3D side plays `AUDIO.cry` at each reveal (and at GO when the
  intro is Off).
- Trainers: `TrainerView` must not auto-throw on its first update when an intro is running (`trainer.ts:162-165`); the
  Director cues it.
- UI in za-theme: the marquee is `zaSplash` with `{ color: 'rgba(255,212,71,0.12)', outline: ZA.gold, glow:
  'rgba(255,212,71,0.6)' }`, two rows, offset by time; name plates from `hudChip` + `zaTypeBadge`; arena name chip;
  "(A) Skip" hint bottom right. Skip jumps offline to `B.countdown = min(cd, 3)`; online it only ends the local shot.
- Warm: add the aerial camera position to the arena warm-up shots (`battle3d.ts:108-109`).

**Assets:** none needed. **Online:** synced through `B.countdown`; the shots are local.
**Verify:** offline first match, rematch (Short), Restart from pause, online host and guest; framing matrix including
trainers; the aerial on terrain arenas (shore, crater, victory) stays above cliffs; zero shader builds at intro start.
**Effort:** M (3.5 d).

## 10. Signature-move cut-ins

**Player sees:** when a Pokemon fires a signature or ultimate move (Blast Burn, Hydro Cannon, Frenzy Plant, Hyper Beam,
Giga Impact, Solar Beam on release, Zap Cannon, Draco Meteor, Volt Tackle, Flare Blitz, and the first attack after
Mega Evolution), a slanted type-coloured band slides across the upper screen for 0.8 s with a live close-up of the
attacker's face and the move name in the Z-A splash font. The gameplay camera never moves, so it is safe mid-fight.

**Build**
- Trigger: a new `e.act` or `e.laser` whose move id is in a new `src/data/signatures.json` (detect it the way
  `TrainerView` does at `trainer.ts:176-180`).
- New `src/battle/cutin.ts` owns its own `Portrait` and calls `portrait.still(R, monView.model, rect, type, 0, dt,
  mirror)` (`src/battle/portrait.ts:300`) right after the HUD head-cam draw (`battle3d.ts:274`). Rect: about 60% of the
  width by 14% of the height near the top; from the left for you, mirrored from the right for the foe. Publish
  `window.ZA_CUTIN = { side, move, type, t, rect }`.
- za-theme draws the frame around the 3D strip: skewed `zaGlass` band in the type colour, speed lines, `zaSplash` move
  name and a `zaTypeBadge`; 0.15 s in, 0.5 s hold, 0.15 s out.
- Limits: one at a time; per side and move, 15 s cooldown; never during the intro or finale. Settings row
  "Move cut-ins: On / Off".
- Style risk: Z-A itself has no cut-ins. Build it from Z-A parts and show the user a 1536x864 capture before shipping.

**Assets:** none. **Online:** derived from synced `e.act` / `e.laser`.
**Verify:** Red's Charizard (Flare Blitz) and Pikachu (Volt Tackle), Hyper Beam; zero shader builds on the first
cut-in (the head-cam path draws cold without stalls, `portrait.ts:141-144`).
**Effort:** S-M (1.5 d).

## 11. Beam Struggle (clash mash) (big, RULES)

**Player sees:** when two lasers meet (the sim already resolves clashes: `updateClash`, `battle.js:1829-1864`), the
camera cuts to a side-on two-shot of both beams grinding at the contact point, a tug-of-war bar appears top centre in
both type colours, and "MASH!" pulses with your button glyph. Mashing pushes the contact point; the loser's beam
collapses into a blast. Lasers include Flamethrower, Thunderbolt, Ice Beam and Hydro Pump (20 moves in `LASERS`), so
this comes up constantly with the Red and Blue teams.

**Build**
- Sim, new `tools/sim-struggle.mjs`: in `beamPower()` (`battle.js:1822-1828`) multiply by `(1 + 0.3 * (b.mash || 0))`,
  where `b.mash` (0..1) is a smoothed press rate. Player: count fresh `INPUT.hit('M1'..'M4')` during a clash in
  `playerIntent` and clear `I.use` and `side.buffer` so mashing doesn't queue a move after the laser. CPU: a mash rate
  by tier added to `AI_TIERS` (`battle.js:2114`): easy 0.25, normal 0.45, hard 0.65, champion 0.8, plus noise.
  Guest: a `mash` count on the `act` message (`N.onPress`, `netsync.js:347`, via a `STRUGGLE_NETSYNC` patch).
- Balance intent: up to 30% on top of the stat and type power ratio, with `BEAM_CLASH_SPEED` unchanged. Mashing
  decides even clashes and cannot overturn a 2x type advantage.
- 3D: Director `clash` shot (side-on two-shot, slight Dutch roll, slow push-in) at cine weight 0.85 for the clash,
  whip back over 0.25 s when it breaks. `feedInput()` (`battle3d.ts:233`) holds your aim on the contact point while the
  shot runs, so the cinematic can't swing your beam off and break the clash.
- HUD in za-theme: tug bar (`zaBar`-style, split at the contact point's fraction along the line between mouths),
  `icon('mouse_left')` or `icon('xbox_a')` pulsing, press pips.
- Settings row "Beam struggles: Mash / Auto"; Auto is today's behaviour with no camera change. Default Auto until the
  user OKs the rules change.

**Online:** beams (with `clash`) are in snapshots; presses ride the reliable channel.
**Verify:** `node tools/balance-check.mjs --cpu 40` before and after (matchup win rates should move under 3%); in game,
Flamethrower vs Hydro Pump at champion tier visibly moves with mashing; host and guest both see the bar.
**Effort:** M (3 d).

## 12. Shiny Pokemon

**Player sees:** a "Shiny" toggle per team member in the editor; a black Charizard, red Gyarados or dark-cheeked
Pikachu in 3D everywhere (battle, head-cams, setup lineup), with the classic star sparkle and chime on send-out.

**Build**
- Pipeline: `tools/fetch-home.mjs:147` currently drops the shiny slots (`!/_rare$/.test(s)`). Keep them in a second
  binding written to `NNN_home.json` as `rare: { materialName: 'models/home/<dex>/<slot>.webp' }`, then run
  `tools/home-webp.mjs`. Keep `compress-models.mjs`'s no-material-dedup rule: textures bind by material name.
- `src/engine/models.ts`: `spawnModel(id, { shiny })`, cache key `id` plus a shiny marker; bind `rare` textures by
  material name when present.
- Team data: `set.shiny` saved with the team; the za-theme editor (`EditScene`, `za-theme.js:981`) gets the toggle;
  `MonView` reads `m.set.shiny`. Online: `cleanTeam` (`public/ui/online.js:41-44`) whitelists fields, so add
  `shiny: !!s?.shiny` through an import-ui patch.
- Send-out: a gold and white star ring (`K.sparks` and `SH.spark`, 0.6 s) and a 3-note chime (`uiBlip` arpeggio, or
  the ripped sound).
- 2D portraits: `tools/fetch-sprites.mjs` can also fetch the HOME shiny renders for the flat tiles (about +12 MB).
- Species without HOME rare textures (Pokemon-3D-api and SV sources) hide the toggle.

**Size:** HOME textures are 30 MB today; shiny colour maps add roughly 15-25 MB.
**Verify:** a side-by-side sheet of the 12 Red and Blue species, shiny against the official HOME shiny renders (the
`lab.html?compare` flow).
**Effort:** M (2.5 d).

## 13. Trainer emotes and quick chat, online too

**Player sees:** press T (or a D-pad direction) and your trainer cheers, nods, folds their arms or points, with a Z-A
message pill over their head ("Let's go!", "Nice one!", "Hmph.", "Not yet!") in the style of the in-world name labels
in `za_z-aclub.jpg`. "Let's go!" also makes your Pokemon roar. Your online opponent sees it too.

**Build**
- Input: keyboard T (tap = "Let's go!", hold T and flick the mouse for a 4-way wheel like the swap wheel); pad D-pad
  up/right/down/left, which is unused in battle today (`core.js` only feeds it to menus).
- New `src/battle/emote.ts`: 4 s cooldown, at most 3 per 10 s; `TrainerView.emote(i)` plays the clip once (cheer, yes,
  idle_fold, command); the pill is drawn by za-theme at `R3D.battle.project(trainer head)`.
- Online: guest to host on the reliable channel `{ t: 'emote', i }` (an `onData` patch, `online.js:73`); the host sets
  `side.emote = { i, t: B.time }`, which serializes with the side in snapshots, so both screens draw it from state. The
  host's own emotes set the same field. Settings row "Opponent emotes: Show / Mute".
- CPU personality: CPU trainers emote on events at a low rate (your Pokemon fainting, their Mega), which makes the
  league leaders of item 15 feel alive.

**Verify:** two tabs online, both see it; the spam limit holds; the D-pad doesn't move a menu mid-battle.
**Effort:** S-M (1.5 d).

## 14. Weather that changes the world

**Player sees:** rain darkens the sky, wets the ground and flashes lightning with thunder a moment later; harsh sun
bleaches the sky and blooms; a sandstorm closes in ochre fog and bends the grass; snow greys the sky and slowly
whitens the ground. Today weather is particles only (`vfx.ts:1249-1264`). Setup already has "Starting weather"
(`ui.js:316`), so this shows whenever a player picks one.

**Build**
- `src/battle/arenas/kit.ts`: `lights()` (`:96-106`) returns `{ sun, hemi, amb }` and keeps base values (hemi and
  ambient are created inline today); `skyDome()` (`:116-124`) wraps the theme shade as
  `mix(shade(dir, elev), weatherSky(dir), wxAmt)` with uniforms `wxAmt` and `wxCol`, so every arena gets it; `done()`'s
  `update` (`:388-391`) eases toward the weather in `B.field.weather` over 2.5 s.
  - rain: sun x0.35, cooler hemi x0.7, fog far x0.5 slate, `w.soak` to 1 (wet roughness is already wired at
    `kit.ts:160`), lightning every 6-14 s via `view.flash` (blue-white, 0.12 s) and the sky uniform, then
    `public/assets/sfx-move/thunder.mp3` 0.6 s later.
  - sun: sun x1.35 and warmer, bloom threshold down (make the `bloom()` threshold in `renderer.ts:67` a uniform).
  - sand: fog near 8 m, far 45 m ochre, sun x0.6 orange, wind strength x3 (`src/world/wind.ts`).
  - snow: pale fog, hemi x1.1, terrain tops tint white over 20 s (a `snowAmt` uniform mixed by `normalWorld.y` in the
    terrain shade).
- `WeatherField` and the particle side stay as they are.

**Online:** `B.field` syncs. **Verify:** each weather on all 8 arenas at 1536x864; perf unchanged (uniforms only);
zero builds when weather starts mid-fight (from a move).
**Effort:** M (3 d).

## 15. Kanto League ladder with Z-A Royale progression (big)

**Player sees:** a reason to keep playing. The Z-A Royale loop, Kanto content: regular battles earn Ticket Points;
enough points earn a Challenger's Ticket; the ticket opens a promotion match against the next leader: Brock, Misty,
Lt. Surge, Erika, Koga, Sabrina, Blaine, Giovanni, then Lorelei, Bruno, Agatha, Lance and Champion Blue. Badges fill a
case, each rank-up gets a Z-A "RANK UP!" splash and an unlock. (In Z-A you climb from Rank Z to Rank A by earning
Ticket Points from battles and bonus cards, then winning a promotion match; see Sources.)

**Build**
- Data: new `src/data/league.json`, one entry per promotion: id, name, title ("Pewter City Gym Leader"), avatar id,
  team, AI tier, arena id, music, badge, reward ids. Emit it into the generated `public/ui/world3d.js` through
  `tools/import-ui.mjs`, the same way `TRAINERS` and `ARENAS` are, so za-theme can read `LEAGUE`. Avatars already exist
  for all 13 (`src/data/hd-trainers.json`, rendered to `public/assets/hd/trainer/`). Teams are authored (Let's Go or
  FireRed-style); the sim takes any `DEX` species.
- Arenas, v1 (existing 8): Brock: victory; Misty: shore; Surge: plant; Erika: grove; Koga: tower; Sabrina: plaza;
  Blaine: crater; Giovanni: victory at night; Lorelei: pass; Bruno: victory; Agatha: tower at night; Lance: crater at
  night; Blue: plaza at night. v2: the real gyms from item 20.
- Difficulty: gyms 1-3 normal, 4-6 hard, 7-8 and the Elite Four hard to champion, Champion champion (`AI_TIERS`,
  `battle.js:2114`).
- Zone battles between promotions: generated trainers from `window.TRAINER_AVATARS` with `blankSet()` teams
  (`ui.js:36-42`) at your current tier. Ticket Points: win +100, no faints +50, under 90 s +25, bonus cards (item 19).
  Thresholds grow per rank (100, 150, 225 and so on).
- Save: `STORE 'league'` = `{ rank, tp, ticket, badges, wins, best }`; a Settings "Reset league" behind a confirm.
- UI in za-theme: the main menu's BATTLE card (flow-audit 4.2 keeps it) opens a Battle hub in the Link Play layout of
  `za_za-clubmenu.jpg`: two big cards, KANTO LEAGUE (art: the next leader's avatar and their ace's portrait) and FREE
  BATTLE (today's Setup), plus rows for Bonus Cards (19), Exhibition (16) and Alpha Hunt (21). A LeagueScene shows
  the badge case, a Ticket Points bar (`zaBar`), the next opponent card and the Challenger's Ticket stamp.
- Match start uses item 9 with "RANKED BATTLE" (zone battles) or "PROMOTION MATCH" plus the leader's plate. 3D
  leaders at the arena edge come in v2 via the trainer rework (the LGPE leader rigs `tr0008`-`tr0021` are on disk but
  have no clips).
- Online flavour: `hello` carries your badge count and title (validated in `cleanPeer`) for the lobby list and VS plates.

**Verify:** headless, extend `tools/sim-check.mjs` to run each promotion team against a reference player team: CPU
win rates should climb with the ladder (roughly 20% at Brock to 70% at Blue for a level-50 team); UI fully usable with
pad and with mouse.
**Effort:** L (8 d); v1 with existing arenas and 2D leader plates is M (4-5 d).

## 16. Director-cut title screen and Exhibition mode

**Player sees:** the title becomes a broadcast: the CPU demo is cut like TV (wide orbit, a low hero shot when someone
charges a laser, a two-shot on clashes, a trainer close-up on a command), and the between-demo VS card is a 3D shot of
both Pokemon facing off under the marquee text instead of today's 2D card with a yellow "VS" (`ui.js:80-113`, colours
outside the Z-A palette). Exhibition lets you pick any two trainers and an arena and watch CPU against CPU with the same
camera, at 1x or 2x.

**Build**
- Director auto mode: event-driven cuts every 2.5-5 s from the shot library; the existing `TPSCamera.orbit()`
  (`camera.ts:141`) becomes one of the shots. Triggers: `e.act.charging`, a new laser, `a.clash`, a 'command'.
- Title: za-theme `TitleScene.draw` (`za-theme.js:367`) stops calling `drawCard()` and draws the marquee over a 3D
  two-shot; trainers already appear in demos (`attach()` builds them); vary their picks per demo (`trainerFor` hashes
  the empty demo name, so it's always the same two today, `trainer.ts:33-40`).
- Exhibition: both sides CPU and `B.demo` false; in `Battle3D.preUpdate` (`battle3d.ts:215`) use the Director when
  `!this.human(b)` as well as for demos; a symmetric broadcast HUD in za-theme `drawHUD` when no side is human (foe
  card mirrored right); speed toggle by scaling `dt` in the BattleScene update.
- Bonus: Exhibition is the best test bench for every other item in this doc.

**Verify:** a 10-minute exhibition soak with no camera inside geometry (log each cut's reason) and stable fps.
**Effort:** M (3 d).

## 17. Night battles (Z-A Battle Zone look)

**Player sees:** any arena at night: moonlight, lamps and generators glowing, fireflies, deeper fog, and move effects
blazing through the dark with stronger bloom. Z-A's battle zones and the Royale run at night (refs
`za_battleclubitems.jpg`, `za_z-aclub.jpg`).

**Build**
- `cfg.arena` copy gets `night: true`; every theme in `src/battle/arenas/*.ts` picks a night palette: moonlit `lights()`
  (`#8fb4ff`, about 0.6), navy hemi and fog, a night `skyDome()` with stars (noise threshold), emissives on (plaza
  `public/arena/streetlight.glb` lamps, plant generators, tower spirit pools), grove fireflies via `particles()`
  (`kit.ts:328`). Bloom strength 0.45 to about 0.65 through a uniform on `view()`.
- Setup row "Time: Day / Night / Random"; league promotions from Giovanni on are at night.
- Night is decided before load, so it compiles behind the loading bar. Item 4's lights make this sing.

**Verify:** all 8 arenas at night at 1536x864; HUD contrast over dark scenes; the head-cam backdrop stays pastel.
**Effort:** M (4 d).

## 18. Cosmetics and the Boutique

**Player sees:** unlocks with every badge, bonus card and milestone: ball skins (item 3), victory poses, emote lines
(item 13), Z-A style titles under your name on VS plates and lobbies (Z-A's Link Play has a Titles row), trainer card
backgrounds, dodge-jump trail colours, and the part-based outfits of the customisable trainer. A Z-A boutique screen to
try things on, with your trainer on a turntable.

**Build**
- Registry `src/data/cosmetics.json`: `{ id, slot, name, rarity, unlock: { badge | rank | wins | medals | card }, data }`.
  Slots: ball, victoryPose, emote, title, cardBg, trail, plus the body-part slots the trainer rework defines (hair,
  top, bottom, shoes, hat, bag, accessory). This registry only holds ids and unlock rules; the rework's part library
  resolves body parts. Coordinate with flow-audit R16 (one trainer identity).
- `STORE 'cos'` = `{ owned, equipped }`; unlock checks at match end and on league events; `zaToast` "NEW: Master Ball".
- BoutiqueScene in za-theme: list on the left, the 3D turntable on the right via `R3D.trainer()` (`stage.ts:123`, as
  `TrainerScene` does), locked items show how to unlock.
- Online: `hello` (`online.js:169`) carries `cos: equipped`; `cleanPeer` drops any id not in the local registry; the
  foe's ball skin, title and outfit then show on your screen.

**Effort:** M (4 d), plus the trainer rework for body parts.

## 19. Bonus cards (daily challenges, Z-A style)

**Player sees:** three active bonus cards, as in Z-A (up to 3 at a time, high-value ones glow, they don't carry over to
the next night). Here they refresh each day and are seeded by date, so friends get the same three and can compare.
Examples: "KO a Pokemon with a super-effective move", "Win without switching", "KO with a laser", "Win a Beam
Struggle", "Dodge through 3 attacks in one battle", "Win in under 90 seconds", "Mega Evolve and win", "Break 4 pieces
of cover", "Win in the rain", and Z-A's own "Defeat Trainers who are higher ranked than you!".

**Build**
- Pool `src/data/bonus-cards.json`: id, text, points, medals, rarity, check.
- Events: new `tools/sim-events.mjs` pushes `B.ev.push({ k: 'ko' | 'hit' | 'dodge' | 'break' | 'clash', side, move, eff, crit })`
  in `faint()`, `hitFoe()`, the clash resolution, rock breaks and i-frame absorbs; za-theme reads and clears it each
  frame. Offline only (like the Royale, which is single-player in Z-A).
- UI: a card strip in the Battle hub, a small "BONUS" chip during battle, a completion toast; points feed item 15,
  medals feed item 18.

**Effort:** M (3 d).

## 20. Real Kanto gym arenas with living crowds (big)

**Player sees:** Brock in Pewter Gym, Misty at her pool, Surge's gym, all the way to the Champion's room, built from
the real Let's Go battle stages, with stands that cheer, gasp at big hits and flash cameras on a KO.

**Build**
- Source, already on disk as Blender-converted Let's Go battle maps (`converted/btl_N_*.glb` in the PokeSolo asset
  folder): `nibi` (Pewter), `hanada` (Cerulean), `kuchiba` (Vermilion), `tamamushi` (Celadon), `sekichiku` (Fuchsia),
  `yamabuki` (Saffron), `guren` (Cinnabar), `tokiwa` (Viridian), `kanna`, `shiba`, `kikuko`, `wataru` (Elite Four),
  `champion`, and `stadium`. They include audience geometry: `btl_N_stadium` has material `audienes01_btl_stadium` and
  `typeA/B/C_anime` crowd groups; `btl_N_nibi` has `audienes01_btl_nibi` and seat meshes.
- Pipeline (proven by victory, plant and tower): a `CFG` entry per gym in `tools/build-maps.mjs` (crop window, scale
  `s` so the floor fills the sim's 60 x 44 m box (`BOX`, `build-maps.mjs:15`), drop in-box props, cut templates for the
  sim obstacles), `tools/make-arena.mjs` for obstacles into `src/data/arenas.json`, then `src/battle/arenas/<gym>.ts`
  via `buildLgpe()` (`src/battle/arenas/lgpe.ts:53`) with a per-gym grade.
- Watch the scale: battle stages are small, so the stands scale up 2-3x with the floor. Check in Blender first; scale
  the stands separately if they look giant rather than shrinking the sim box (lasers are tuned for 60 x 44 m).
- Crowd life: the audience meshes get a vertex bob (`positionNode` with `sin(time * rate + region phase) * amp`) driven
  by a `crowdHype` uniform that rises on `B.impact`, clashes, KOs and Megas; camera-flash sparkles (tiny additive
  sprites) on KOs.
- Audio: crowd loop, cheer swell and gasp are an asset ask (about 300 KB).

**Size:** built maps run 0.16-0.67 MB each today (tower, victory, plant), so 13-14 gyms add about 5-9 MB.
**Reuse:** the same gym arenas are what a Kanto adventure mode needs for its gym battles.
**Effort:** L (about 2 d per gym including tuning, 2 d for the crowd system).

## 21. Alpha Pokemon battles (RULES, own mode only)

**Player sees:** a giant, red-eyed Alpha (Z-A has them) towering over your team in a night arena, with a red aura,
an "ALPHA" tag and three times the HP. Alpha Hunt pits your team against one; Alphas can also be league or bonus bosses.

**Build**
- Sim, new `tools/sim-alpha.mjs`: `set.alpha` gives maxHp x3 (the title demo already does `maxHp *= 2.5`,
  `ui.js:67`), hurt radius x1.6 (patch `hurtRadius(side)` when the active mon is an Alpha), cooldowns x0.85,
  knockback taken x0.5.
- 3D: `MonView` root scale x1.8 (height and centre follow, so the crosshair, lock-on and `toScreen` adapt); red eye
  emissive through a new uniform in `src/engine/toon.ts` (decided before load, so it compiles behind the bar); red
  aura via `K.orbs` (`OV.aura`) and rising `SH.streak` in `Vfx.status()`; an "ALPHA" `hudChip` on the foe tag
  (`za-theme.js:739`).
- Mode: a Battle hub row; rewards medals and cosmetics. Normal battles are untouched.

**Effort:** M (3.5 d).

## 22. Instant replay and highlight reel

**Player sees:** "REPLAY" on the results screen plays the last 8 s from the Director's cameras with slow motion on the
KO; "HIGHLIGHTS" stitches the match's best moments (KOs, super-effective crits, clash wins, Megas) into a 20-30 s reel.

**Build**
- Expose the snapshot code: a patch in `tools/import-sim.mjs` adds `NETSYNC.capture = () => snapState(false)` and
  `NETSYNC.restore(tree)` (the body of `N.apply`, `netsync.js:202-239`, without the sequence and ack checks).
- New `src/battle/replay.ts`: every 50 ms of `B.time`, store a diff against the previous tree (as `snapMsg` does) plus
  harvested effects and sounds (`N.harvest`, `netsync.js:115-127`); tag moments as they happen. 3 minutes at 20 Hz is a
  few MB of RAM.
- Playback after the match: keep `final = capture()`, set `B.guest = true` (the render-only path guests already use),
  feed trees at playback speed with `N.step(dt)` (`netsync.js:267`) between them, run Director shots, then
  `restore(final)` and `B.guest = false`.
- Known rough edges: each revived tree has new object identities, so the VFX `views` map restarts effects per tree
  (exactly what guests see today); swaps must be replayed as `s.cur` changes.

**Effort:** L (6-10 d). Also the base for item 25 and any future clip export (`canvas.captureStream()`).

## 23. Stage events (arena hazards) (RULES)

**Player sees, opt-in only:** Ember Crater's vents glow and erupt; a rogue wave sweeps Tidepool Shore; rockslides on
Victory Road; avalanches on Frostpeak Pass; arcs between Power Plant generators; ghost wisps drifting through Pokemon
Tower; fountain geysers in Lumiose Plaza. Every event is telegraphed (glowing ring, 1.2 s) and hits both sides.

**Build**
- Sim, new `tools/sim-stage.mjs`: `B.stage = []` and `stageTick(dt)` after `updateSweeps` in `updateBattle()`; a
  neutral `stageHit(side, frac, type, kx, ky)` for percent-of-max damage that respects dodges and i-frames and goes
  through `TUNE.DMG_SCALE`; netsync adds `stage` to `snapState` and the guest's `ARR` list.
- 3D: new `src/battle/fx/stage.ts` draws `B.stage` with Kit recipes (`K.shock` plus `SH.reticle` telegraphs,
  `K.flash`, `SH.pillar`, `K.rockBurst`; the shore wave reuses `SweepRig`).
- Setup row "Stage events: Off / On", default Off.

**Effort:** M-L (1 d sim, 0.5-1 d per arena).

## 24. Photo mode

**Player sees:** from the pause menu (or the pad's View button): a free camera over the frozen fight, field of view,
roll, poses for each Pokemon (Idle, Roar, attacks, and faces: happy, angry, wide) and trainer, Z-A frames and filters,
HUD hidden, and a capture button that saves a PNG.

**Build**
- Entry: the za-theme BattleScene wrapper wraps `sc.pauseItems` (`ui.js:430`) to insert "Photo mode" (offline only).
- New `src/battle/photo.ts`: WASD fly, Space/Ctrl up and down, mouse look through the existing pointer lock
  (`src/game/input.ts`), wheel FOV 15-90, Q/E roll; pad sticks, triggers, bumpers. Clamp to the arena box and above
  `groundY`. Time stays frozen (`B.paused` makes `draw(0)`); an "Animate" toggle steps only the chosen models' mixers.
  `MonView` honours a `pose` override in `update()`.
- Filters through F0's grade uniforms (contrast, saturation, vignette, letterbox, grain, black and white), so nothing
  recompiles.
- Capture: right after `view.render()`, composite `#view3d` and the frame layer of `#game` into an offscreen canvas,
  exactly as `tools/qa-harness.js` `snap()` does, then `toBlob('image/png')` and an `<a download>`. Hi-res: render one
  frame at pixel ratio 2, capture, restore.

**Effort:** M (3 d).

## 25. Online spectators

**Player sees:** a third friend joins a match code as a spectator and watches with the Director's broadcast camera (or
a free camera); public lobbies with a match running show WATCH.

**Build**
- `online.js` (import-ui patches): the host's connection handler refuses any third peer today (`online.js:136`); accept
  connections labelled `spec`, keep `NET.specs`, and send them full trees (they have no ack, so no diffs) every 100 ms
  through `rawSend` (which already splits messages over 15 KB), plus `fx` and `teams` messages.
- Spectator client: role `spec`, `B.guest = true`, no input, `N.apply` without the seq/ack coupling, Director auto
  camera (item 16).
- Bandwidth: about 60-120 KB/s of host upload per spectator; cap at 2.

**Effort:** L (5-7 d).

---

## Considered and cut

- **Trainer standing on the field like Z-A:** your trainer would sit between the low camera and your Pokemon. Keep it
  for an adventure-mode camera.
- **Changing damage pace or per-move balance for spectacle:** the user owns `TUNE.DMG_SCALE`.
- **Dynamax / Terastal:** no assets or pipeline, and outside both the Z-A and the Kanto direction.
- **Co-op raids (2 players against a boss):** the sim is strictly two sides; Alpha Hunt (21) covers the fantasy solo.
- **Video export:** possible later on top of item 22 with `canvas.captureStream()` and `MediaRecorder`; heavy.

## Asset asks (what to rip, and from where)

| For | What | Where to look | Size |
|---|---|---|---|
| 3 | Poke Ball set with a separate lid (Poke, Great, Ultra, Master, Premier, Luxury, Cherish) | The Models Resource: Let's Go or Sword/Shield item models (procedural works meanwhile) | 0.1-0.3 MB |
| 3, 12 | Ball throw, open and click sounds; the shiny sparkle chime | The Sounds Resource: Let's Go or Sword/Shield battle SFX | under 100 KB |
| 6 | "Final Pokemon" battle music arrangements | the user's own game rips | 3-5 MB each |
| 5 | Key Stone / Mega Ring accessory (optional) | The Models Resource: X/Y, Sun/Moon or Legends Z-A key items | small |
| 20 | Crowd loop, cheer swell, gasp | The Sounds Resource: Sword/Shield stadium or Let's Go gym ambience | about 300 KB |
| 15 | The 8 Kanto badge icons | The Spriters Resource (Let's Go badge case) | tiny |
| 15, 20 | 3D gym leaders | the LGPE trainer rigs `tr0008`-`tr0021` already on disk, via the trainer rework | 1.2-1.7 MB each |
| 2, 5, 13 | Native trainer clips (victory, wave, point, arm raise) | through the trainer rework, ripped with their animations | |

## Build order

1. **Wave 1, the feel pass (about 1 week):** F0-lite, 1 Bullet-time KO, 2 Victory, 3 Poke Ball, 4 Effect lights,
   7 Shatter, 8 Rumble, 6 Audio. Every match starts and ends better and every hit looks better.
2. **Wave 2, match moments (1-2 weeks):** 9 Intro, 5 Mega Key Stone, 10 Cut-ins (after the user sees a capture),
   11 Beam Struggle (after the user OKs the rules change), 13 Emotes, 16 Title and Exhibition.
3. **Wave 3, progression (about 2 weeks):** 15 League v1, 19 Bonus cards, 12 Shiny, 18 Cosmetics once the trainer rework
   lands.
4. **Wave 4, world content:** 14 Weather, 17 Night, 20 Gym arenas, 21 Alpha, 23 Stage events.
5. **Wave 5:** 22 Replay, 24 Photo mode, 25 Spectators.

## Sources

- Z-A Royale (ranks Z to A, Ticket Points, Challenger's Ticket, promotion matches):
  [Bulbapedia, Z-A Royale](https://bulbapedia.bulbagarden.net/wiki/Z-A_Royale)
- Bonus cards (3 active, high-value cards glow, no carry-over to the next night):
  [Bulbapedia, Bonus card](https://bulbapedia.bulbagarden.net/wiki/Bonus_card)
- Z-A references in the repo: `tools/src/research/za-refs/za_battleclub-wildzone3.jpg` (RANKED BATTLE marquee),
  `za_megaevolution.jpg` (Key Stone shot), `za_za-clubmenu.jpg` (Link Play hub, Titles), `za_battleclubitems.jpg` and
  `za_z-aclub.jpg` (night battle zones, in-world name labels), `za_battles.jpg` (HUD).
