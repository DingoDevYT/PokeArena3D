# Adventure mode, section 05: Gyms, leaders and the League

Section 05 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the eight gyms, the difficulty curve and CPU tiers, and the League.
- "01" to "04" cite those sections. Short ids (T04, L01) are 03's `MapDef` ids.
- **new** marks names that do not exist yet.
- ᴮ marks a Grade B species (01 §6.1). Every other species is Grade A.
- † marks numbers computed for this revision with 27 §4.2's formulas over the sim's `calcStats` (`public/sim/battle.js` L111). They reproduce 27's effLv 16.1 / 9.8 / 8.8 and R 17.1 for the old G01 team.
- Every team was checked by script at every badge count, every League position and in rematches:
  - each species is in `src/data/roster.json`;
  - each move passes `legalMoves()` (`public/sim/battle.js`);
  - each non-TM move is learned by level, by the member or its pre-evolution, at or below the member's level in `ADV_DEX` (`../COMMS/PokeArena/data/adv/pokedata.js`, imported by 02's `tools/import-adv.mjs`).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| K1 | Types | Normal, Ghost, Grass, Water, Rock, Fire, Ice and Ground, in 03's town order | Each fits its town, and every counter type is an early catch |
| K2 | Structure | Foyer → trial course → two practice rings → keeper's door → the keeper's arena (02 §6.3's arena path) | One pattern, so a gym is mostly data |
| K3 | Puzzle | Timed, telegraphed hazards crossed on foot. No tiles, blocks or switches. A failure costs a 1.1 s respawn, never HP or money. After 15 knocks on one segment the Steward offers a hand across (§1.2) | Real-time skill with the verbs every player has: run, hop, talk. No badge hangs on reaction time alone |
| K4 | Ground | Each keeper's arena has a **keeper's ground** (the default) and a **walker's ground**. The course's hard branch ends at a **setting post**; ringing it lets the player choose at the door | The puzzle pays off in the fight; Ring Words line 7, "the ring is kept" |
| K5 | Levels | Ace = `CAPS[badges held]` (03 §3.1), with one exception: G01's ace is CAPS[0] − 1 = 14 (§2.5). Members join by badge count | Any order. G01 is always the first keeper (03 §3.2: G1 opens both checkpoints), and at 15 Hob sat on 27 §4.3's top edge |
| K6 | CPU tier | Keepers are normal at 0-1 badges, hard at 2-5 and champion at 6-7. The Elite Four and the Champion are champion | Matches 04: Odile is hard at 2 badges, Silas champion at 7 |
| K7 | Rewards | Badge, a reusable TM, **Keeper's Lore** (a hidden-ability unlock for the gym's type) and a purse | An ability unlock that leaves 03's field skills where they are |
| K8 | League | Four **quarter courts** in any order within one saved **round**, then the Champion. A loss keeps the round on Gentle and Standard and resets it on Fierce; a closed tab mid-court counts as that loss (§3.1) | Same any-order rule as the gyms. Closing the tab never beats losing, so the honest player never gets the harsher rule (P5) |
| K9 | Grade A | Every ace is Grade A, and Grade A fills ≥ 75 % of tier slots (77 % now; 79 % on the recommended path) | Ghost, Ice and Fire have few Grade A species |
| K10 | Skill dial | A Settings row, **Keeper difficulty**: Gentle, Standard or Fierce shifts the CPU tier by −1, 0 or +1. Levels never change | A skill dial for a PC action game that leaves the level curve intact |

If the owner picks Kenora (03 §11), every part of this section except §2 still applies, and the importer supplies the gyms.

## 1. Gym anatomy

### 1.1 Flow

1. **Gym zone.** The building's door is an edge into the gym zone `gNN`: at most 128 × 128 m, outside the residency cap, preload 16 m (03 §8 rule 2). Entering autosaves and starts the prefetch (02 §6.3's `prefetchArena()`, extended in §5):
   - `gNN.k` is built, and `gNN.w` too while `gNN.set` is true (from entry, or from the moment the post is rung). Each ground is its own `ArenaView`, built and compiled in a holder scene and kept detached, because `Battle3D` holds a single `arenaP` today (`src/battle/battle3d.ts` L41, line numbers at 0c8b6836) and two light rigs must never share a scene (02 §5.4).
   - The keeper's team for the current badge count (`teamFor()`), the keeper's rig and the party's species are loaded, spawned once, compiled with them and added to `load()`'s `warmed` set, so `load()` finds nothing fresh at the door.
   - Gym themes read baked terrain masks (§5, `make-arena.mjs`), so no prefetch runs `terrain()`'s 512² mask loop (`src/battle/arenas/kit.ts` L142). That loop costs 280-520 ms of main thread per build (`docs/improve/perf-audit.md` P4) and would hitch the walk through the foyer.
   - A build starts only outside fights, because `world()` resets the global arena origin (`kit.ts` L74). Leaving the zone disposes every ground.
2. **Foyer.** The **Ring Steward** (a generic preset) explains the trial in at most 3 boxes. Later the Steward offers the Keeper's Lore and the rematch board.
3. **Trial course.** About 110-190 m, 40-80 s when run clean at the 4.5 m/s default run (06 C2), with checkpoints at most 30 m apart. Finishing it sets `gNN.course` and opens a side door from the foyer to the keeper's door for later visits.
4. **Practice rings.** Two 03 §6 anchors (60 × 44 m) hold the four gym trainers; G01 has one ring and three trainers.
   - Their obstacles are the walker layout of the keeper's arena.
   - Their weather follows the chosen ground (`Anchor.weather`, flag `gNN.walker`).
   - Hazards run only in 02 §7's `full` set, so they pause during fights.
   - Gym trainers are talk-to-start, except G02's.
5. **Hard branch.** It adds 45-80 m of tighter timing and ends at the setting post (`gNN.set`); ringing the post starts the `gNN.w` prefetch. Its entry arch shows a `zaPrompts` Sprint hint (hold Left Shift or B, 06 §2), because only hard branches may outpace the run (§1.2). It is the one place the game asks for the sprint.
6. **Keeper's door.** The door warden (the last trainer) must be beaten first. With `gNN.set`, an `ask` sets `gNN.walker`, and the other ground is disposed under the fade. Then 02's arena path runs to one **door budget**, the number 01 P2, 02 A3 and §6.3, 09 §1 and 23 §10.1 cite (§5).

| Step | Budget (reference PC, 23 §2.1, warm shader cache) |
|---|---|
| Fade to black | 0.25 s |
| Under black: the chosen ground's root, fog and background move into `Battle3D.scene`. `Battle3D.load()` (`battle3d.ts` L71) builds nothing and compiles from cache. Its 5 warm shots, each followed by `gpuIdle()` (L108-115), compile the shadow and ink variants. `attach()` runs `warmBodies()` | ≤ 0.8 s. Past that the black shows `zaBusy` until ready (23 §10.1's spinner, without the step-back) |
| Fade in | 0.25 s |
| Intro plates over the sim's countdown (`B.countdown = 3`, as Battle vs CPU's `startBattleA()` sets it, `public/ui/ui.js` L359) | 3 s, then control |
| **Door to control** | **≤ 4.3 s, of which ≤ 0.8 s is black** |

### 1.2 Hazards

Hazards are run by `src/adventure/world/hazards.ts` **new** at 60 Hz.

| Kind | Behaviour | Telegraph |
|---|---|---|
| `mover` | Actor on a lane; contact knocks | Dust and sound ahead of it |
| `pulse` | Shape that is live for `live` s every `period` s; knocks or slows | Glow or swell, ≥ 0.8 s |
| `sweep` | Front crossing a box at `speed` | Siren plus the sim's sweep warning band (`src/battle/fx/quads.ts`), ≥ 1.2 s |
| `gust` | Push at `push` m/s while live | Hiss, 1 s |
| `pendulum` | Swinging arc | Creak, 0.8 s |
| `slide` | Ice: accel 3 m/s², decel 1.2 m/s², top 7 m/s, turn 140°/s | Floor tint |
| `crack` | Breaks 1.2 s after first contact, reforms 4 s later | Crack lines |
| `light` | Lit cells, read by G02's sight rule | Lamp pool |

- **Knock.** Flinch 0.5 s, fade 0.3 s, respawn at the last checkpoint, fade in 0.3 s. The follower is never hit; it re-paths with the 2D `ADVF`.
- **Fairness.** Speeds are measured against 06 C2's gaits: a 4.5 m/s run by default, and a 6.5 m/s sprint the player must hold (or toggle, 06 §2).
  - **Main course.** Every moving hazard (mover, sweep front, pendulum, swinging lamp pool, pod) moves at ≤ 4.0 m/s, and every safe window is ≥ 1.0 s at the 4.5 m/s run. No badge needs the sprint.
  - **Hard branches** alone may outpace the run, but stay under 6.5 m/s. Their arch teaches the sprint (§1.1 step 5).
  - Every warning is ≥ 0.8 s (P3's floor is 0.6 s). 17 §5.1's timed puzzles follow the same rule (§5).
- **Accessibility.** *Slower gym hazards* in Settings scales speeds × 0.75 and warnings × 1.5. Under `ZA.calm`, telegraphs pulse instead of flashing.
- **Hints.** After 5 knocks on a segment, the Steward's next line names the timing. After 10, that segment's warnings double until it is cleared.
- **A hand across.** After 15 knocks on one main-course segment (8 with *Slower gym hazards* on), the Steward asks at the respawn: "Want a hand across?" (`ask`, Yes · Not yet).
  - Yes plays a 0.6 s fade (0.3 s out, 0.3 s in) to the next checkpoint and sets that segment's bit in `gNN.assist`. Not yet asks again after 5 more knocks.
  - There is no penalty: the badge, the side door and every reward are the same.
  - Hard branches never offer it, so the setting post stays earned. 26 SQ01's par runs don't offer it either: a par run is the whole course on foot.
  - 28 §11 lists it beside Lost fights (§5). It is the course's counterpart to that retry, for players whose hands or reactions can't clear a segment.

### 1.3 Keeper's ground and walker's ground

Each gym has two arena entries, `gNN.k` and `gNN.w`, drawn by one theme (§5).
- **Weather** goes in `cfg.weather`, which `startBattle()` makes permanent (`weatherT` 1e9).
- **Terrain** is written once after `startBattle()`: `B.field.terrain = t; B.field.terrainT = 1e9`. That is the state a terrain move sets, and no `TUNE` value changes (P1).

As `battle.js` stands:
- **Weather and terrain moves.** One replaces the ground's for 30 s (`FIELD_TIME`) and then clears it for good. This is the player's counterplay.
- **Weather abilities.** Drizzle, Drought, Sand Stream and Snow Warning (`sendOut`, L542-545) restore weather for 30 s, or 48 s with the matching rock. G04's Pelipper and G06's Torkoal use this on walker's ground.

### 1.4 Teams

```ts
// extends 04 §5 AdvTrainerDef; keeper, Elite and Champion rows in src/data/adventure/trainers.json
interface KeeperDef extends AdvTrainerDef {
  level: { cap: 0 | -1 } | { league: true };     // ace: CAPS[badges held] + cap (G01 −1, K5), or 54 + round position (§3.1)
  tier: AdvTrainerDef['tier'] | 'byBadges';      // §2.6
  team: KeeperMon[]; rematch: { ace: number };
}
interface KeeperMon {
  species: string; d: number; from: number;      // from = badges held when it joins; 8 = rematches only
  evo?: [level: number, species: string][];      // switch at that level (trade and stone evolutions too)
  ability?: string; item?: string;               // item overrides §2.6's schedule
  moves: [move: string, level: number, tm?: true][];   // knows the LAST four whose level <= its own
}
```

- **Size.** 3 members at 0-2 badges, 4 at 3-4, 5 at 5-6, and 6 at 7 badges and in rematches. G01 always has 3.
- **Level.** Ace plus `d`.
- **Nature.** Adamant if base Atk > SpA, otherwise Modest. No other stat edits (P1).
- **Send-out.** Slot 2 leads and the ace is listed last; after that `cpuPickSwap()` chooses. Staging therefore keys off `remaining(side) === 1`, not the ace.

### 1.5 Rewards

- **Badge.** `save.badges.push(gymId)` (01 §7.3).
- **TM.** `tm_<move>`, the item form `ADVP.info()` reads. It is reusable.
- **Keeper's Lore.** At that gym, the Steward switches a party member of the gym's type between its ability and `abilities.H`.
  - Only where `ABILITY_WORKS()` (`public/ui/ui.js`) passes for that hidden ability.
  - Free, any number of times; stored in `AdvMon.ability`. Team Builder snapshots stay legal, because its editor cycles every ability.
- **Purse.** 100 × the ace's level.
- **Unlocks.** At boot, the keeper joins `window.TRAINERS` with the rematch team, and `gNN.k` joins `window.ARENAS` with `weather: ''` (01 §7.2).

## 2. The eight gyms

### 2.1 Overview

"Lore" counts roster species of the type whose hidden ability differs from their other abilities and passes `ABILITY_WORKS()`.

| Gym | Town | Type | Keeper | Badge | TM (archetype) | Lore | Keeper's / walker's ground |
|---|---|---|---|---|---|---|---|
| G01 Threshing Barn | T01 | Normal | Hob Garrow (04) | Flail | Body Slam (dash) | 64 | Swept / Stacked |
| G02 Market Hall | T02 | Ghost | Nell Wickham | Wick | Shadow Ball (projectile) | 17 | Lamps low / Lamps up |
| G03 Great Hollow | T03 | Grass | Ivo Larchmont | Burl | Giga Drain (beam) | 67 | Moss (Grassy Terrain) / Bark |
| G04 Drydock | T04 | Water | Morwenna Teague | Keel | Surf (sweep) | 102 | Flooded (rain) / Pumped |
| G05 Slate Hall | T05 | Rock | Gethin Hale | Cleave | Rock Slide (lob) | 48 | Benches / Floor |
| G06 Crucible | T06 | Fire | Ottilie Bellows | Ingot | Flamethrower (laser) | 51 | Furnace (sun) / Banked |
| G07 Frost Hall | T07 | Ice | Sigrun Aske | Floe | Ice Beam (laser) | 33 | Freeze (snow) / Thaw |
| G08 Kiln Yard | T08 | Ground | Ines Calloway | Glaze | Dig (leap) | 57 | Dust (sand) / Watered |

New keepers. Looks follow 04 §3.2's rules; part ids come in the customiser pass.

| Id | Who | Look |
|---|---|---|
| `nell` | Nell Wickham, 38. Lantern-maker who runs the night float; soft-spoken | Indigo apron `#2c2b5a`, brass lamp |
| `ivo` | Ivo Larchmont, 44. Tree surgeon; talks in heights and knots | Climbing harness, moss green `#4f6a3a` |
| `morwenna` | Morwenna Teague, 52. Dock master; knows the tide tables by heart | Oilskin `#d8a531`, harbour cap |
| `gethin` | Gethin Hale, 39. Slate splitter and Climbing School instructor; dry | Leather apron, chalked hands |
| `ottilie` | Ottilie Bellows, 46. Pour-master; loud and exact | Leather cape `#6a3b26`, visor |
| `sigrun` | Sigrun Aske, 57. Ice-cutter and keeper of the warm spring; patient | Felted coat `#e9e2cf`, ice saw |
| `ines` | Ines Calloway, 63. Master potter who never gambles; 04 B4.1's keeper who won't answer Silas | Clay-grey smock `#8a7f74` |

**Story hooks.**
- G01: Hob talks only once `rv.n>=1`, plus 04 S12's lines.
- G06: after the badge, Ottilie says her teacher saw "a young Warden answer a claimant" here (04 §1.5 clue 7).

### 2.2 Halls and courses

Every zone is 128 × 128 m except `g01` (128 × 96 m).

| Gym | Hall | Course | Hard branch → setting post | Rings |
|---|---|---|---|---|
| G01 | Barn 48 × 32 m (loft at 3 m) opening onto a 64 × 64 m walled paddock | **Stampede Yard.** An oval track (26 × 18 m radii, 4 m wide) round the paddock. Three Tauros actors lap it at 4.0 m/s, 10 s apart, kicking dust 1.0 s ahead: a 4 m crossing is 0.9 s at the run, inside gaps of 10 s or more. Cross it three times to reach the pens | **Loft Run.** Six 0.5 m bale hops, then a 28 m beam 1.6 m wide under two hay hooks (period 3.2 s, 6 m arc, ≤ 5.9 m/s). A fall drops you to the floor → the bell rope | Paddock (runners penned during fights) |
| G02 | Market hall: two 60 × 44 m squares at the ends, stall rows between, a 3 m culvert on the north wall | **Lantern Walk.** Three lamplighters patrol 30-40 m loops at 1.4 m/s; 12 lamps swing (7 s, 3 m pools, 8 m arcs: ≤ 3.6 m/s). Sight (14 m, ±18°) reaches you only on a lit cell: a lamp pool, within 4 m of a lamplighter, or while carrying a lantern. Carry 3 float lanterns 25-40 m to the culvert to open the door's 3 shutters. Spotted means a fight; you keep the lantern | **Bell Gallery.** 40 m along a gallery 4 m up, under 3 lamps, while the warden's lamp sweeps 90° every 5 s. Seen: the lantern goes back to its hook, no fight → the hall bell | Both squares |
| G03 | Inside the largest trunk (80 m across): five terraces (0-12 m) on a half-spiral of root ramps, none above another (03 §8 rule 9) | **Root Stair**, 190 m. 9 puffballs every 5 s (1.0 s swell, then a 3 m cloud for 2.5 s that slows to × 0.4). 3 sentinels fire 2 m pod lanes every 4 s (0.8 s warning, 4 m/s): a hit knocks. Drops are one-way shortcuts | **Bracket Climb.** Twelve 0.5 m hops to 18 m past 2 sentinels; a miss drops you to 12 m → the canopy rope | Floor; 12 m shelf |
| G04 | Graving dock 96 × 30 m, floor at −4 m; hull on keel blocks (2 m clearance); towers (1.5 m) every 22 m; quays | **Tide Run**, 96 m tower to tower. A surge every 12 s: siren 1.5 s, then a 2 m front at 4 m/s that drains in 3 s. Caught on the floor: back to the last tower. Each 22 m gap is a 4.9 s run at 4.5 m/s, inside the 8.5 s each stretch of floor stays dry per cycle | **Under the Keel.** A 60 m lane 1.8 m wide; surges at 6 m/s with 1.2 s warning; 3 alcoves → the pump-house wheel | North and south quays |
| G05 | Roofed quarry pit, four 3 m benches, 12 m deep | **The Benches**, 180 m down zig-zag ramps. 3 chutes each slide a 3 × 1.5 m slab across the ramps every 7 s (0.8 s rumble, 4 m/s). The 3 m faces are drop shortcuts | **Blast Gallery.** A 60 m tunnel; a siren every 10 s gives 2.0 s to reach one of 4 yellow alcoves → the plunger box | Pit floor; top bench |
| G06 | Round casting floor (r 26 m) under a crucible gantry; four 3 m runners; hammer halls east and west | **The Pour**, 150 m. Every 9 s the crucible tips into one runner (N, E, S, W, one random skip per cycle). A 1.2 s bell and glow, then a 3 s pour in a 3 m lane plus 1 m margin | **Damper Catwalk.** A 4 m catwalk 50 m long; 3 vents push 4 m/s sideways (2.5 s cycle, 0.8 s live), and going over the rail drops you. Hold E or A for 1 s on each of 3 wheels within 40 s → the furnace damper | West and east quadrants |
| G07 | Timber hall over the frozen tarn, warm pools at the north end | **The Cut.** An 80 × 60 m `slide` floor crossed by three 2 m channels (deep water), each with four 3 m plank bridges. Steam every 5 s (1 s hiss) pushes 3 m/s for 1.2 s across 10 m bands; a band takes ≤ 2.6 s from rest on the ice, leaving ≥ 1.2 s. Sliding into a channel knocks | **Thin Ice.** 45 m of `crack` cells → the spring sluice | Snow bank; thick floe (fights ignore `slide`) |
| G08 | Open yard round 3 bottle kilns (r 6 m, 14 m tall) over the vent field | **Vent Field**, 170 m. 12 fumaroles in a rolling pattern (r 4 m, 6 s cycle, live 2 s, 1 s crack glow). Clay pits slow to × 0.5 | **Kiln Ring.** A 60 m lap in ≤ 25 s while 8 vents erupt in a chasing sequence (every 1.5 s, 0.8 s warning; the chase runs 5 m/s, faster than the run) → the flue damper | West and east yards |

### 2.3 Keeper arenas

Arenas are written in `tools/make-arena.mjs`'s vocabulary. All are 60 × 44 m, point-symmetric, with spawns at x ±22. The G04 layout as code:

```js
a.solid(0, 0, 'keelblock', 0.9); a.solid(12, 0, 'keelblock', 0.9);           // x -12, 0, 12
a.solid(-20, -15, 'bollard', 0.5); a.solid(20, -15, 'bollard', 0.5);
a.rock(-6, -9, 'crate', 0.8); a.rock(6, -9, 'crate', 0.8); a.rock(-16, 6, 'crate', 0.8);
a.log(-4, 16, 6, 0, 'hawser'); a.grass(-24, 15, 2.5); a.pond(-8, 4, 3.0);
a.pond(10, -4, 2.6); a.pond(-20, -6, 2.4);                                    // Flooded only (6 pools with mirrors)
terrainOf(shelf(-28, 0, 2, 22, 1.2, { dx: 1, dz: 0, w: 3.4, len: 3 }))        // quays at x ±26-30, ramps end 1 m short of the spawns
```

| Arena (theme) | Shared layout | Keeper's ground | Walker's ground |
|---|---|---|---|
| `g01` (hall) | Loft shelves 1.2 m on the N and S edges; threshing stone r 1.4; 4 posts; 2 troughs | **Swept.** 2 bales, 4 straw heaps: Tauros and Doduo charge freely | **Stacked.** 8 breakable bales stop the dashes |
| `g02` (hall) | Flat; 6 lamp posts, 4 stall counters (4 m log chains), 4 crates, 2 culvert pools | **Lamps low.** Fog 10/55 m, light × 0.55, 8 curtains (grass) to vanish behind | **Lamps up.** Fog 40/180 m, 3 curtains |
| `g03` (hollow) | 2 root ridges (0.6 m dunes), 4 stumps, 4 fungus clumps, 2 sap pools, 4 moss tufts | **Moss.** Grassy Terrain heals grounded fighters; the powders are trap patches | **Bark.** No terrain, +4 breakable stumps |
| `g04` (yard) | As above. The 1.2 m quays stop waves (`WAVE_UP` 1 m) | **Flooded.** Rain, 6 pools: Swift Swim doubles Speed, Water moves × 1.5 | **Pumped.** Clear, 2 pools. Electric still gains × 1.25 on a foe in a pool |
| `g05` (hall) | 4 pillars, 6 slate stacks, 2 heather patches | **Benches.** 1.5 m and 3.0 m benches with one ramp at each end, so both spawns start high. Rock Slide lobs fall from above; Golem's Rollout runs down the ramps | **Floor.** Only 1.2 m shelves N and S |
| `g06` (hall) | 4 moulds, 6 ingot stacks, 2 slag heaps (they burn), 0.4 m runner lips (scenery) | **Furnace.** Sun: Fire × 1.5, and Heat Wave sweeps the court | **Banked.** Clear, 2 quench tanks. Torkoal's Drought relights it for 48 s |
| `g07` (hall) | 4 cutters' pillars, 8 ice blocks, 4 snowbanks, 2 pressure ridges | **Freeze.** Snow: Ice-types get × 1.5 Def against physical hits, and Blizzard's hitbox grows × 1.4 (`hitScale()`) | **Thaw.** Clear, 3 warm pools |
| `g08` (yard) | 2 bottle kilns (r 3.0) at (±16, ∓6), 8 pots, 2 ash dunes 0.8 m | **Dust.** Sand: Sand Rush doubles Sandslash's Speed, Sand Force × 1.3, chip on non-Rock, Ground and Steel foes | **Watered.** Clear, 2 clay pits |

### 2.4 Gym trainers

- Each trainer's top Pokémon is at `CAPS[badges held]` minus the listed offset; the others are 1-2 below. That is the ace level everywhere except G01, where CAPS is 15 and Hob's ace 14 (K5), so G01's trainers stay at 10-12 (27 §1).
- Members evolve by the `evo` rule, and moves are the 2D default: the last four level-up moves.
- Tiers are in §2.6. The last trainer in each row is the door warden.

| Gym | Trainers |
|---|---|
| G01 (CAPS 15, ace 14) | Farmhand Bryn: Doduo, Meowth (−5) · Farmhand Tess: Eevee, Doduo (−4) · Head Hand Ewart: Farfetch'd, Meowth (−3) |
| G02 | Lamplighter Ada: Gastly, Sandygast (−6) · Sol: Litwickᴮ, Gastly (−5) · Iver: Drifloonᴮ, Sandygast (−4) · Float-warden Perrin: Haunter, Mimikyu, Drifblimᴮ (−3) |
| G03 | Forester Wren: Oddish, Bellsprout (−6) · Rowe: Exeggcute, Parasᴮ (−5) · Maud: Gloom, Weepinbell (−4) · Canopy-warden Dun: Weepinbell, Exeggcute, Gloom (−3) |
| G04 | Rigger Cal: Goldeen, Psyduck (−6) · Ysolde: Staryu, Krabbyᴮ (−5) · Pim: Golduckᴮ, Goldeen (−4) · Dock-warden Hesketh: Seaking, Staryu, Poliwhirl (−3) |
| G05 | Splitter Bram: Geodude, Onix (−6) · Nia: Omanyte, Kabuto (−5) · Gwil: Graveler, Rockruffᴮ (−4) · Bench-warden Owain: Graveler, Onix, Kabuto (−3) |
| G06 | Puddler Jory: Growlithe, Vulpix (−6) · Edie: Ponyta, Slugmaᴮ (−5) · Haldan: Magmarᴮ, Growlithe (−4) · Pour-warden Lise: Ponyta, Vulpix, Oricorio (−3) |
| G07 | Ice-cutter Arn: Seel, Swinubᴮ (−6) · Kari: Crabrawler, Snoruntᴮ (−5) · Teodor: Shellderᴮ, Seel (−4) · Floe-warden Inga: Dewgong, Crabrawler, Cloysterᴮ (−3) |
| G08 | Thrower Moss: Diglett, Sandshrew (−6) · Ruan: Cubone, Baltoyᴮ (−5) · Tamar: Sandygast, Dugtrio (−4) · Kiln-warden Agnes: Sandslash, Marowak, Dugtrio (−3) |

### 2.5 Keeper teams

How to read the team tables:
- **Joins** is badges held when the member joins (R means rematches only).
- **Moves** are listed lowest priority first. The number is the level learned; T marks a TM.
- **Size and items** follow §1.4 and §2.6.
- **G01** always fights at 0 badges (ace 14 = CAPS[0] − 1, normal tier; K5).

**G01 Hob**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Tauros (Intimidate) | 0 | 0 | Tail Whip, Work Up 5, Payback 10, Tackle, Assurance 15, Zen Headbutt 30, Body Slam T30, Raging Bull 35, Double-Edge 55 |
| 2 | Doduo → Dodrio 31 | 0 | −3 | Growl, Peck, Quick Attack 5, Fury Attack 9, Agility 23, Tri Attack 31, Drill Peck 36, Swords Dance 34 |
| 3 | Meowth → Persian 28 | 0 | −2 | Growl, Fake Out, Scratch 8, Pay Day 12, Bite 16, Assurance 24, Slash 36, Play Rough 54 |
| 4 | Wigglytuff | R | −2 | Sing, Body Slam, Hyper Voice, Play Rough 5 |
| 5 | Snorlax | R | −1 | Crunch 24, Body Slam 28, High Horsepower 40, Hammer Arm 44 |
| 6 | Drampa (Sap Sipper) | R | −1 | Dragon Breath 25, Extrasensory 30, Dragon Pulse 35, Hyper Voice 50 |

At 0 badges Hob fields Tauros 14 [Tail Whip, Work Up, Payback, Tackle], Doduo 11 and Meowth 12. Why the ace sits one under CAPS:
- **Rating.** At ace 15, 27 §4.3 rates Hob ×3.01, the keeper window's top edge (×1.8-3.0). 27 §5.1's median Paced lead also reaches his door at Lv 12, one under par, where one level is worth ×1.28 †.
  - At ace 14 (R 16.1) Hob is ×2.38 † against 27 §4.3's par party. That party is Lv 13, 11 and 11 at k 0.65 (R 12.3 †, which reproduces 27's ×3.01). ×2.38 sits inside ×2.2-2.5, near the window's log-scale middle (×2.32), level with Morwenna at 7 badges.
  - Against the median Paced party, one level lower (12, 10, 10; R 11.8 †), he drops from ×3.41 †, over the window, to ×2.70 †.
  - Doduo and Meowth at d −4 alone would reach only ×2.85 †, because the top member carries R (27 §4.2).
- **Moves.** Work Up (ADV_DEX Lv 5) fills the slot Assurance (Lv 15) leaves at 14; the rematch set is unchanged.
- **Ability.** Hob keeps Intimidate. Tauros' only other regular ability, Anger Point, maxes Atk on any crit (`public/sim/battle.js` L1292 at 0c8b6836), and 04's curated Machop knows Focus Energy from Lv 4, which makes half its hits crit (L348-350, L1386). That would punish the natural counter harder than Intimidate's −1 Atk does.
- **Counter.** At the door the Steward names Intimidate's answer: "His bull stares the strength out of a puncher. Swap it out and the stare wears off." A swap resets stages (`swapOut()`, L557).

**G02 Nell**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Haunter → Gengar 34 | 1 | 0 | Lick, Payback 12, Shadow Punch, Hex 24, Hypnosis, Sucker Punch 36, Dark Pulse 42, Shadow Ball T24 |
| 2 | Mimikyu | 1 | −2 | Scratch, Astonish, Double Team 12, Shadow Sneak 6, Baby-Doll Eyes 18, Shadow Ball T30, Slash 36, Shadow Claw 42, Play Rough 54 |
| 3 | Litwickᴮ → Lampentᴮ 41 → Chandelureᴮ 60 | 1 | −3 | Ember 4, Smog, Confuse Ray 12, Hex 16, Will-O-Wisp 20, Fire Spin 24, Shadow Ball 36, Inferno 40 |
| 4 | Drifloonᴮ → Drifblimᴮ 28 | 3 | −2 | Gust 4, Payback 12, Hex 16, Shadow Ball 20, Phantom Force 28, Tailwind 48 |
| 5 | Sandygast → Palossandᴮ 42 | 5 | −1 | Mega Drain 15, Bulldoze 25, Hypnosis 30, Giga Drain 35, Shadow Ball 45, Earth Power 50 |
| 6 | Misdreavusᴮ → Mismagiusᴮ 30 | 7 | −2 | Mystical Fire, Phantom Force, Power Gem, Shadow Ball T41 |

**G03 Ivo**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Decidueye (Overgrow) | 1 | 0 | Leafage, Peck 9, Shadow Sneak 12, Razor Leaf 15, Pluck 25, Phantom Force 30, Brave Bird 58, Leaf Blade 44, Giga Drain T24 |
| 2 | Gloom → Vileplume 36 | 1 | −2 | Acid, Mega Drain 12, Poison Powder 14, Stun Spore 16, Sleep Powder 18, Giga Drain 20, Moonblast 32, Petal Blizzard 36 |
| 3 | Weepinbell → Victreebel 36 | 1 | −3 | Growth, Vine Whip, Wrap, Sleep Powder 13, Stun Spore 17, Acid 24, Knock Off 29, Razor Leaf 36, Leaf Blade 44, Power Whip 52 |
| 4 | Exeggcute → Exeggutor 33 | 3 | −2 | Hypnosis, Leech Seed 10, Mega Drain 15, Confusion 20, Seed Bomb 33, Extrasensory 33, Wood Hammer 40, Solar Beam 50 |
| 5 | Breloomᴮ | 5 | −1 | Mach Punch, Headbutt 15, Spore, Force Palm 28, Brick Break 39, Seed Bomb 44 |
| 6 | Parasectᴮ | 7 | −2 | Cross Poison, Spore 22, Slash 29, Giga Drain 44 |

**G04 Morwenna**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Poliwhirl → Poliwrath 34 (Swift Swim) | 1 | 0 | Water Gun, Mud Shot, Bubble Beam 18, Body Slam 32, Circle Throw 34, Hydro Pump 48, Hypnosis, Dynamic Punch 38, Surf T24 |
| 2 | Goldeen → Seaking 33 (Swift Swim) | 1 | −2 | Peck, Supersonic 5, Water Pulse 10, Horn Attack 15, Agility 20, Flail 30, Waterfall 35, Megahorn 45 |
| 3 | Staryu → Starmie 30 | 1 | −3 | Tackle, Water Gun 4, Confuse Ray 8, Rapid Spin 12, Swift 20, Psybeam 24, Brine 28, Power Gem 36, Psychic 40, Recover 48 |
| 4 | Gyarados (Intimidate) | 3 | −2 | Ice Fang 8, Brine 12, Waterfall 21, Crunch 24, Aqua Tail 32, Dragon Dance 36, Hydro Pump 40 |
| 5 | Kinglerᴮ (Sheer Force) | 5 | −1 | Mud Shot 12, Bubble Beam 20, Stomp 24, Razor Shell 36, Slam 42, Swords Dance 48, Crabhammer 54 |
| 6 | Pelipperᴮ (Drizzle; Damp Rock) | 7 | −2 | Wing Attack 15, Water Pulse 20, Air Slash, Tailwind, Hurricane 55, Hydro Pump 62 |

**G05 Gethin**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Graveler → Golem 34 (Sturdy) | 1 | 0 | Defense Curl, Bulldoze 12, Rock Throw 16, Stealth Rock 30, Heavy Slam 34, Stone Edge 54, Earthquake 40, Rollout 10, Rock Slide T24 |
| 2 | Onix | 1 | −2 | Bind, Rock Throw, Smack Down 4, Dragon Breath 12, Rock Slide 20, Sand Tomb 28, Stealth Rock 32, Slam 36, Dig 44, Iron Tail 48 |
| 3 | Omanyte → Omastar 40 | 1 | −3 | Withdraw, Rollout 5, Sand Attack 10, Water Gun 15, Mud Shot 25, Ancient Power 30, Brine 35, Rock Blast 45, Surf 50 |
| 4 | Kabuto → Kabutops 40 | 3 | −2 | Scratch 5, Sand Attack 10, Aqua Jet 15, Mud Shot 25, Ancient Power 30, Brine 35, Slash 40, Night Slash 40, Leech Life 45, Liquidation 50 |
| 5 | Lycanroc (Sand Rush) | 5 | −1 | Rock Throw 12, Bite 20, Rock Tomb 24, Rock Slide 36, Crunch 42, Stone Edge 60 |
| 6 | Aerodactylᴮ | 7 | −2 | Rock Slide 20, Crunch 30, Iron Head 35, Take Down 40, Stone Edge 45 |

**G06 Ottilie**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Flareon (Flash Fire) | 1 | 0 | Tackle, Ember, Quick Attack 10, Baby-Doll Eyes 15, Smog 20, Bite 25, Fire Fang 30, Lava Plume 40, Flare Blitz 50, Flamethrower T24 |
| 2 | Growlithe → Arcanine 34 (Intimidate) | 1 | −2 | Howl 4, Ember, Bite 8, Flame Wheel 12, Fire Fang 24, Retaliate 28, Crunch 32, Extreme Speed 34, Flamethrower 40 |
| 3 | Magmarᴮ → Magmortarᴮ 60 | 1 | −3 | Ember, Smog, Clear Smog 12, Flame Wheel 16, Confuse Ray 20, Fire Punch 28, Lava Plume 34, Low Kick 40, Flamethrower 46 |
| 4 | Oricorio | 3 | −2 | Peck 6, Air Cutter 13, Feather Dance 20, Acrobatics 23, Air Slash 36, Revelation Dance 40, Hurricane 47 |
| 5 | Torkoalᴮ (Drought; Heat Rock) | 5 | −1 | Clear Smog 16, Flame Wheel 20, Lava Plume 28, Body Slam 32, Flamethrower 40, Heat Wave 48 |
| 6 | Coalossalᴮ | 7 | −2 | Smack Down, Ancient Power 20, Incinerate 27, Stealth Rock 37, Heat Crash 45 |

**G07 Sigrun**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Lapras (Water Absorb) | 1 | 0 | Life Dew 15, Water Gun, Sing 5, Icy Wind T1, Ice Shard 20, Confuse Ray 25, Water Pulse 30, Brine 35, Body Slam 40, Ice Beam T24, Hydro Pump 55 |
| 2 | Seel → Dewgong 34 (Thick Fat) | 1 | −2 | Growl 3, Headbutt, Icy Wind 11, Ice Shard 17, Rest 21, Aurora Beam 27, Aqua Jet 31, Brine 33, Take Down 37, Aqua Tail 49 |
| 3 | Crabrawler → Crabominable 30 (Iron Fist) | 1 | −3 | Leer 9, Vise Grip, Rock Smash 5, Bubble Beam 13, Brick Break 22, Slam 25, Ice Punch 30, Avalanche 30, Ice Hammer 37, Close Combat 49 |
| 4 | Shellderᴮ → Cloysterᴮ 30 (Skill Link) | 3 | −2 | Water Gun, Ice Shard 8, Whirlpool 16, Aurora Beam 24, Icicle Spear 30, Spikes 30, Razor Shell 30, Icicle Crash 40 |
| 5 | Snoruntᴮ → Froslassᴮ 36 | 5 | −1 | Ice Shard 15, Icy Wind 25, Frost Breath 30, Hex 36, Will-O-Wisp 47, Shadow Ball 61 |
| 6 | Bergmiteᴮ → Avaluggᴮ 37 | 7 | −2 | Ice Fang 24, Recover 30, Crunch 33, Blizzard 41, Icicle Crash 51 |

**G08 Ines**

| # | Species | Joins | d | Moves |
|---|---|---|---|---|
| A | Sandslash (Sand Rush) | 1 | 0 | Fury Cutter 12, Rapid Spin 15, Bulldoze 18, Crush Claw 30, Swords Dance 51, Earthquake 61, Rollout 9, Dig T24 |
| 2 | Diglett → Dugtrio 26 (Sand Force) | 1 | −2 | Scratch, Sand Attack, Mud-Slap 12, Bulldoze 16, Sucker Punch 20, Slash 24, Dig 36, Earth Power 42, Earthquake 48 |
| 3 | Cubone → Marowak 28 (Rock Head; Thick Club in rematches) | 1 | −3 | Mud-Slap, False Swipe 8, Headbutt 12, Retaliate 16, Stomping Tantrum 24, Bone Rush 29, Bonemerang 40, Double-Edge 60 |
| 4 | Baltoyᴮ → Claydolᴮ 36 | 3 | −2 | Rock Tomb 9, Psybeam 15, Ancient Power 18, Extrasensory 27, Earth Power 30, Hyper Beam 36 |
| 5 | Nidoqueen (Sheer Force) | 5 | −1 | Bite, Earth Power, Crunch, Superpower |
| 6 | Golettᴮ → Golurkᴮ 43 (Iron Fist) | 7 | −2 | Mega Punch 32, Shadow Ball 36, Heavy Slam 40, Phantom Force 44, Hammer Arm 48 |

Example of the picker, Morwenna:
- 1 badge: Poliwhirl 19 [Water Gun, Mud Shot, Bubble Beam, Hypnosis], Goldeen 17, Staryu 16.
- 7 badges: Poliwrath 46 [Circle Throw, Hypnosis, Dynamic Punch, Surf] and five more.
- Rematch: Poliwrath 65 [Hydro Pump, Hypnosis, Dynamic Punch, Surf].

### 2.6 Curve, tiers and items

| Badge | Held | Wild (03) | Expected party lead · avg (size) | Ace · team | Keeper tier | Gym trainers · warden |
|---|---|---|---|---|---|---|
| 1st | 0 | 3-11 | 13 · 11 (2-3) | 14 · 3 | normal | easy · normal |
| 2nd | 1 | 11-15 | 17 · 15 (3-4) | 19 · 3 | normal | easy · normal |
| 3rd | 2 | 16-20 | 22 · 20 (4) | 24 · 3 | hard | normal · normal |
| 4th | 3 | 21-25 | 27 · 25 (4-5) | 29 · 4 | hard | normal · normal |
| 5th | 4 | 26-30 | 32 · 29 (5) | 34 · 4 | hard | normal · normal |
| 6th | 5 | 30-34 | 36 · 33 (5-6) | 38 · 5 | hard | normal · hard |
| 7th | 6 | 34-38 | 40 · 37 (6) | 42 · 5 | champion | normal · hard |
| 8th | 7 | 38-42 | 44 · 41 (6) | 46 · 6 | champion | normal · hard |
| League | 8 | 48-52 | 54 at the gate, ≈ 57 by the Champion | Elite 55-58 · 5/5/6/6; Champion 60 · 6 | champion | — |
| Rematch | post-game | 60-70 | 65+ | 65 · 6; Elite 68; Champion 70 | champion | — |

- **Ace.** 2 levels above the expected lead, except G01's 1 (§2.5); the ground, the items and the tier make the rest of the step. The "expected" columns are targets that §7's curve check holds the trainers and encounters tables to.
- **Route trainers** (suggested for the trainers section): easy at 0-1 badges, normal at 2-7, hard from the League on.
- **K10** (`opt.tierShift`) applies to every fight in this section, clamped to easy … champion.

For reference, `AI_TIERS` in `battle.js` (react s, aim error, dodge, IQ, swap):

| Tier | react | aimErr | dodge | iq | swap |
|---|---|---|---|---|---|
| easy | 0.6 | 0.4 | 0.08 | 0.3 | 0 |
| normal | 0.38 | 0.2 | 0.3 | 0.65 | 0.35 |
| hard | 0.22 | 0.09 | 0.6 | 0.9 | 0.7 |
| champion | 0.13 | 0.04 | 0.82 | 1 | 0.9 |

Item schedule:

| Badges held | Ace | Slot 2 | Slot 3 | Slot 4 | Slot 5 | Slot 6 |
|---|---|---|---|---|---|---|
| 0-1 | — | — | — | — | — | — |
| 2 | Sitrus Berry | — | — | — | — | — |
| 3-4 | type item | Sitrus Berry | — | — | — | — |
| 5-6 | type item | Sitrus Berry | — | Lum Berry | Leftovers | — |
| 7, rematch | type item | Sitrus Berry | Quick Claw | Lum Berry | Leftovers | Focus Sash |

Type items, in gym order (`TYPE_ITEM`, × 1.2): Silk Scarf, Spell Tag, Miracle Seed, Mystic Water, Hard Stone, Charcoal, Never-Melt Ice, Soft Sand.

## 3. The League

### 3.1 The Vantage round

- **Gate.** A round starts at L01's round gate, past the Centre and PC (`lg.round`; clears `lg.won`).
- **Courts.** Four court doors face west, north, east and south, in any order.
  - The k-th Elite faced has an ace of 54 + k (55-58).
  - The first two field slots 1-5; the last two field all six.
- **Prefetch.** Within 30 m of a court door the hub prefetches that court (one at a time, §1.1's cache), and `l01` once all four bits are set, so every door keeps §1.1's door budget.
- **Between fights.**
  - Bag and party order are allowed; there is no Centre or box.
  - Each win autosaves in the hub (01 P5), keeps its bit in `lg.won` (a mask: W 1, N 2, E 4, S 8) and clears `lg.live`.
- **Court door.** Entering writes a forced save with `lg.live` set to the court id (`champ` at the stair). That save is the court's snapshot: party HP and status, held items, bag and money.
- **Losing.** One rule per preset (K10):
  - **Gentle and Standard.** The court is lost, the round is not. You stand in the hub with `lg.won` kept and the party, items, bag and money as the snapshot left them; there is no heal. With 28 §11's Offer a retry, TRY AGAIN re-enters the same court from the snapshot.
  - **Fierce.** A blackout to the L01 Centre resets the round (`lg.won` 0). TRY AGAIN is not offered in the League.
- **Reload.** A save loaded with `lg.live` set resolves before the first tick exactly as a loss on the current preset would. Closing the tab mid-court never beats losing.
- **Leaving.** Walking out through the gate asks first, then resets the round on every preset.
- **Champion.** All four bits open the stair to the Champion. Moray is the round's fifth fight and follows the same rules.
- **No ground choice.** The courts never offer one: the round is the test.

### 3.2 Quarter courts

Each court faces its quarter of Cirra. It is built by the court theme, with that quarter's skyline strip (03 §2) on its sky dome.

| Court | Elite | Quarter · discipline | Arena | Rule |
|---|---|---|---|---|
| `ew` Mire | Corin Fenn, 49, a fen warden turned botanist; quiet | West (Sedgefen) · traps and hazards | 2 boardwalks 0.6 m at z ±8, 6 peat pools, 6 reed beds, 4 snags | rain |
| `en` Height | Maren Stroud, 41, a mountain guide; blunt | North (fells, snow) · melee and high ground | Central plateau 2.4 m (16 × 12 m) with ramps N and S, 4 stone posts, 4 ice blocks | snow |
| `ee` Updraft | Wystan Kite, 35, a canyon glider pilot; cheerful | East (canyon) · leaps and wind | Two 3.0 m mesas (14 × 20 m at x ±17), one inward ramp each, 4 hoodoos. Leaps land on top; walkers need the ramps | sun |
| `es` Ring | Clemency Hollin, 67, a Driftholm ring-scholar; formal | South (coast, the Founding Ring) · status and control | 12 menhirs on a 21 × 15 m ellipse, 6 toadstool rings (grass), 2 tide pools | Misty Terrain |

### 3.3 Elite and Champion teams

All are champion tier; d is from the ace. Oricorio's only ability, Dancer, fails `ABILITY_WORKS()`, which §7 allows.

| Trainer | Species (ability) d · moves · item |
|---|---|
| Corin | **Nidoking** (Sheer Force) 0 · Earth Power, Poison Jab, Toxic Spikes, Megahorn · Life Orb<br>Venomoth (Tinted Lens) −2 · Quiver Dance, Bug Buzz, Sleep Powder, Psychic · Focus Sash<br>Victreebel (Chlorophyll) −1 · Sleep Powder, Power Whip, Leaf Blade, Sludge Bomb · Black Sludge<br>Golbat (Inner Focus) −2 · Air Cutter, Bite, Poison Fang, Venoshock · Rocky Helmet<br>Pinsir (Mold Breaker) −3 · Storm Throw, X-Scissor, Swords Dance, Superpower · Muscle Band<br>Toxicroakᴮ (Dry Skin) −1 · Sucker Punch, Poison Jab, Nasty Plot, Sludge Bomb · Black Sludge |
| Maren | **Hitmonlee** (Reckless) 0 · Blaze Kick, Sucker Punch, Close Combat, High Jump Kick · Life Orb<br>Crabominable (Iron Fist) −1 · Ice Punch, Ice Hammer, Avalanche, Close Combat · Quick Claw<br>Dewgong (Thick Fat) −2 · Icy Wind, Aqua Jet, Take Down, Ice Beam · Leftovers<br>Marowak (Rock Head) −2 · Stomping Tantrum, Bone Rush, Earthquake, Bonemerang · Thick Club<br>Mamoswineᴮ (Thick Fat) −1 · Ice Shard, Ice Fang, Earthquake, Take Down · Never-Melt Ice<br>Lucarioᴮ (Inner Focus) −2 · Aura Sphere, Bone Rush, Meteor Mash, Close Combat · Focus Sash |
| Wystan | **Dragonite** (Multiscale) 0 · Extreme Speed, Hurricane, Dragon Rush, Fly · Weakness Policy<br>Gyarados (Intimidate) −2 · Waterfall, Crunch, Dragon Dance, Bounce · Sitrus Berry<br>Dodrio (Early Bird) −1 · Tri Attack, Swords Dance, Drill Peck, Fly · Sharp Beak<br>Oricorio (Dancer) −2 · Feather Dance, Air Slash, Revelation Dance, Hurricane · Leftovers<br>Aerodactylᴮ (Rock Head) −1 · Crunch, Iron Head, Stone Edge, Fly · Focus Sash<br>Flygonᴮ (Levitate) −2 · Dragon Claw, Earth Power, Earthquake, Dig · Soft Sand |
| Clemency | **Clefable** (Magic Guard) 0 · Moonblast, Meteor Mash, Moonlight, Sing · Leftovers<br>Starmie (Natural Cure) −2 · Surf, Psychic, Power Gem, Recover · Life Orb<br>Mr. Mime (Filter) −1 · Psybeam, Sucker Punch, Dazzling Gleam, Psychic · Wise Glasses<br>Wigglytuff (Competitive) −2 · Hyper Voice, Play Rough, Body Slam, Sing · Sitrus Berry<br>Togekissᴮ (Serene Grace) −1 · Air Slash, Aura Sphere, Tri Attack, Extreme Speed · Scope Lens<br>Primarinaᴮ (Torrent) −2 · Aqua Jet, Hyper Voice, Moonblast, Sparkling Aria · Mystic Water |
| Moray (ace 60) | **Arcanine** (Intimidate) 0 · Flare Blitz, Extreme Speed, Crunch, Play Rough · Life Orb<br>Drampa (Sap Sipper) −2 · Dragon Pulse, Extrasensory, Hyper Voice, Glare · Leftovers<br>Snorlax (Thick Fat) −2 · Body Slam, Crunch, High Horsepower, Hammer Arm · Sitrus Berry<br>Tauros (Intimidate) −3 · Raging Bull, Zen Headbutt, Double-Edge, Scary Face · Muscle Band<br>Lycanroc (Steadfast) −3 · Accelerock, Rock Slide, Crunch, Stone Edge · Focus Sash<br>Ampharosᴮ (Static) −2 · Thunder Punch, Dragon Pulse, Power Gem, Discharge · Magnet |

Moray's is a shepherd's team: the dog, the grown flock (Ampharos), an old bull, a hill-sized sleeper, a mountain dragon and a wolf turned herder.

### 3.4 The final battle

| Step | Staging |
|---|---|
| Walk-in, ≤ 18 s (L01) | Up the stair between the twin beacon towers. Shot `l01.ring.wide` pans across eight keeper stones with the eight keepers at them. Moray waits at the north aisle, Arcanine lying at his feet; 2 boxes |
| Rite, ≤ 20 s | 04 S06's First Ring, mirrored: Moray speaks line 1, the player answers line 2 (`ask`), and the keepers speak line 7 together |
| Intro | Arena path, then the shutter and `zaIntro` plates (foe plate "CHAMPION"). A 5 s orbit on `Battle3D.stageCine` plays before the countdown |
| Fight | Arena `l01` (the vantage theme):<br>• 03's `tiers()` at 1.0 m and 2.0 m round a 28 × 20 m floor, 4 aisles;<br>• a centre stone, 8 keeper stones (r 0.9), 4 breakable braziers, 4 heather patches;<br>• clear weather. The light falls from 17:30 gold to blue hour over 480 s of `B.time` (uniforms only). Music `champion` |
| `remaining(B.sides[1]) === 1` | The beacons light (emissive flames, embers, bloom) and music adds `champion-last`. The keepers, spawned from `ar.spectators` through the customiser loader, play `yes` on KOs and `cheer` at the end. That is 10 skinned people, within 02 §5.3's 16 |
| Result | `src/adventure/ui/league.ts` writes the win first: the `save.hof` entry (`{ day, party }`), 04 B5.1's `champ` and `story.act=6`, and fly taught (03 §3.3). The `fight` autosave (21 §5) keeps them, so neither a skip nor a closed tab loses them |
| First win, `cut` script `l01.win` | `skip: 'toInput'`: hold Start or Esc for 1 s (14 §5.4).<br>• "The ring keeps both of us." The keepers step in (12 s).<br>• `overlay hof`, the Hall of Fame card. A skip stops there; one press closes it.<br>• Credits ≤ 180 s (04 B5.1), as `caption` cards over `cam` shots, which a skip drops (14 §5.2) |
| Later wins (the daily round below) | Moray's line and `overlay hof` only; no credits. Every win adds a `save.hof` entry (≤ 20 kept, 21 §2.1), and 16 §8's Hall of Fame tab shows them all |
| Loss | §3.1's rule for the preset. Gentle and Standard: back to the stair foot with all four courts kept. Fierce: blackout to the L01 Centre, and the round resets. Moray: "Come back when the lambs are in." |

**Rematches.** After `champ`, each keeper accepts one rematch per game day (`save.beat[id] < clock.day`) from the Steward's board: ace 65, 6 members, champion tier, with the ground choice as usual. The round can also repeat once per game day, at Elite ace 68 and Champion 70; its win shows only the Hall of Fame card.

## 4. Data

```ts
// src/data/adventure/gyms.json and league.json (new, bundled, about 20 KB)
interface GymDef {
  id: string; map: string; zone: string; hall: string; type: string;   // 'g04', 03 MapDef id, 02 ZoneDef id
  keeper: string; trainers: string[];                                   // AdvTrainerDef ids; the last is the warden
  badge: { id: string; name: string; glyph: number };                   // cell in public/adventure/ui/badges.webp
  tm: string; purse: number;                                            // 'tm_surf'; x ace level
  ground: { keeper: GroundDef; walker: GroundDef }; music: { hall: string; fight: string };
}
interface GroundDef { arena: string; label: string; weather: '' | 'sun' | 'rain' | 'sand' | 'snow'; terrain?: 'grassy' | 'misty'; lamps?: 'low' | 'up' }
interface GymZone {                                                     // new fields on 02's ZoneDef when kind is 'gym'
  hazards: HazardDef[]; rings: string[]; door: [x: number, z: number]; post: [x: number, z: number];
  checkpoints: { id: string; seg: string; at: [x: number, z: number]; r: number }[];
}
interface HazardDef {
  id: string; seg: string; kind: 'mover' | 'pulse' | 'sweep' | 'gust' | 'pendulum' | 'slide' | 'crack' | 'light';
  shape: { circle: [x: number, z: number, r: number] } | { box: [number, number, number, number] } | { lane: { path: [number, number][]; w: number } };
  period: number; phase: number; warn: number; live: number; speed?: number; push?: [dx: number, dz: number, mps: number]; slow?: number;
  effect: 'knock' | 'slow' | 'push' | 'slide' | 'spot'; cue: { fx: string; sfx: string }; when?: string;
}
interface LeagueDef {
  courts: { id: 'ew' | 'en' | 'ee' | 'es'; elite: string; arena: string; weather: GroundDef['weather']; terrain?: 'misty' }[];
  champion: { id: 'moray'; arena: 'l01' }; aceBase: 54; sizes: [5, 5, 6, 6]; rematch: { elite: 68; champion: 70 };
}
```

```json
{ "id": "g04", "map": "T04_GULLWHARF", "zone": "g04", "hall": "Drydock", "type": "Water", "keeper": "morwenna",
  "trainers": ["g04_cal", "g04_ysolde", "g04_pim", "g04_hesketh"], "badge": { "id": "keel", "name": "Keel Badge", "glyph": 3 },
  "tm": "tm_surf", "purse": 100, "music": { "hall": "gym-hall", "fight": "gym-leader" },
  "ground": { "keeper": { "arena": "g04.k", "label": "Flooded", "weather": "rain" },
              "walker": { "arena": "g04.w", "label": "Pumped", "weather": "" } } }
```

**Arena entries.** Each of the 21 entries `make-arena.mjs` writes to `src/data/adventure/arenas.json` also carries `mask` (for example `"g04.k.mask.png"`), its baked terrain masks (§5).

**Flags.**
- `gNN.course`, `gNN.set` and `gNN.walker` are bools. `gNN.assist` (num) holds one bit per main-course segment crossed with a hand (§1.2), in `checkpoints` order.
- `tmp.knocks` is never saved.
- `lg.round` and `lg.won` hold the League round (§3.1). `lg.live` (str: a court id or `champ`; `''` between fights) marks the court whose door save is the snapshot. `opt.tierShift` is K10.

**Elsewhere in the save.**
- Badges are in `save.badges`.
- Beaten trainers and rematch days are in `save.beat` (01 §7.3).
- `save.hof` (`{ day; party: { species; level }[] }[]`) is new and optional, so no migration is needed.

## 5. Changes to existing code and to other sections

Line numbers are at 0c8b6836.

| File or design | Change |
|---|---|
| `src/battle/arena.ts` | `buildArena()` resolves `THEMES[ar.theme ?? ar.id]`. `THEMES` gains `g01`-`g08`, `ew`, `en`, `ee`, `es` and `l01` |
| `src/battle/arenas/hall.ts`, `hollow.ts`, `yard.ts`, `court.ts`, `vantage.ts` **new** | Builders on `kit.ts` (`world`, `lights`, `fog`, `skyDome`, `terrain`, `solids`, `chains`, `pools`, `tallGrass`, `particles`, `done`), with options objects as in `lgpe.ts`. Props come from `public/arena/`, `props.glb` and `city.glb`; no map rips (03 §9). Each passes its entry's baked `mask` to `terrain()`, fetched in parallel with its props (P5) |
| `src/battle/arenas/kit.ts` | `terrain()` (L128) takes `baked?: Texture`. With it, the `RES × RES` loop (L142) is skipped, and the texture is sampled as the `DataTexture` is today: linear filter, no flip, no colour space. The existing themes keep baking at build |
| `src/battle/arenas/masks.ts` **new** | The new themes' mask functions (`sdDirt`- and `sdBank`-style SDFs over an arena's obstacles), free of three, so `make-arena.mjs` runs them under node |
| `src/battle/battle3d.ts` | `stageCine?: { w; pos; look }`, preferred over `this.vfx.mega` in `draw()`'s `this.camera.cine(...)`.<br>**Arena cache**, beside the single `arenaP` (L41):<br>• `prefetchArena(ar)` builds each ground with `buildArena(holder, ar)` into its own holder `Scene`, so `world()`'s `scene.add` (L76) and `fog()`'s `scene.fog` (L110) land there. It compiles the ground there with `compileAsync`, as L103 does, and keeps it in a `Map<id, Promise<ArenaView>>`.<br>• `load(cfg)` (L71) takes a cached view when `cfg.arena.id` has one: it moves the root, fog and background into `this.scene` and skips the build. Its dispose-the-old step (L85-89) spares cached views.<br>• `releaseArenas(keep?)` disposes the rest: the door's choice keeps one, the zone's unload keeps none. 02 §5.1's `releaseArenaStage()` empties the cache too |
| `tools/make-arena.mjs` | `ADV=1` writes 21 arenas (16 gym grounds, 4 courts, `l01`) with a `theme` field to `src/data/adventure/arenas.json`, which `sync-arenas-ui.mjs` never reads.<br>It also bakes each arena's three masks with `masks.ts` (P4 step 3) into `public/adventure/arenas/<id>.mask.png`, encoded with node's `zlib`, and writes the path into the entry's `mask`:<br>• gym grounds: 256² RGB over 128 m (0.5 m texels, the grove's density), ≤ 60 KB;<br>• courts and `l01`: 512² over 260 m, ≤ 200 KB (P4's measured PNG rate).<br>They ship as files rather than inline, so the bundled `arenas.json` stays ≤ 0.15 MB and only the gym in use downloads its two |
| `public/ui/za-theme.js` | `Object.assign(ZA_DESC, …)` for the badges and the Lore |
| `src/battle/trainer.ts` | Nothing beyond 02 §14 item 10 (`TrainerView` spawning customiser rigs), which keepers need in the arena path and, once unlocked, in Battle vs CPU |
| `public/sim/battle.js`, `src/data/trainers.json`, `public/ui/world3d.js` | None |
| 02 `src/adventure/battle/arena.ts` | `startKeeperFight(def, ground)`: weather from the ground, the team from `teamFor()`, the tier after K10; `startBattle()`; then the terrain write |
| 02 A3, §6.3 | `prefetchArena()` takes both grounds, the keeper's team and rig (§1.1). "≤ 0.6 s fade" becomes §1.1's door budget |
| 02 ZoneDef; 03 `region.json` | `GymZone` for `kind: 'gym'`. Each town's `zones` gains its `gNN` |
| 01 P2; 09 §1; 23 §10.1 | Their gym and League door times cite §1.1's door budget (0.25 s fades, ≤ 0.8 s under black). 01 P2's "fade ≤ 0.6 s" and 09 §1's "0.25 s fade + ≤ 1.5 s (05 §8)" go |
| 03 §3.1, §3.2 | `leaders: ace = CAPS[badges held]` notes G01's −1 (K5); the path's "G01 15" becomes 14 |
| 04 `teams.ts`, `story.json` | `teamFor(def, badges)` and `leagueTeam(def, position)` per §1.4, including `level.cap`. Cast rows for the 11 new characters |
| 09 §3.2 | The keeper, Elite and Champion row's loss follows §3.1's preset rule |
| 14 §5.2 | `overlay` gains `hof` (§3.4). Like every overlay it stops a skip, so the Hall of Fame card is always seen once |
| 16 §8 | The Trainer card's `zaTabs` (Card · Badges) gain **Hall of Fame** after `champ`: list + detail over `save.hof`, the detail being `overlay hof`'s card |
| 17 §5.1, §9 check 3, assumption 8 | Timed puzzle parts follow §1.2's rule: on the main path ≤ 4.0 m/s, with ≥ 1.0 s windows at the 4.5 m/s run; optional parts under 6.5 m/s |
| 21 §5 | The court door's forced save carries `lg.live`. A load with it set resolves as §3.1 says before the first tick; a court win's `fight` write clears it |
| 26 SQ01 | Par runs offer no hand across (§1.2); pars come from §7's sprinting bot |
| 27 §1, §4.2, §4.3 | G01's ace is 14, K5's one fixed exception to "never the ace's level"; Hob's R is 16.1 and his Π ×2.38 † |
| 28 §11 | Lists §1.2's hand across beside Lost fights. In the League, Retry follows §3.1: it re-enters the lost court on Gentle and Standard, and Fierce offers none |
| `src/data/adventure/tiers.json` | v1 adds `"gymTrainers": 31, "gradeAKeepers": 0.75` |
| `src/adventure/world/hazards.ts`, `ui/menus/badges.ts`, `ui/menus/lore.ts`, `ui/menus/hof.ts`, `ui/league.ts` **new** | §1.2, §3 and the UI below |

**UI.** The UI uses the `docs/ui/VISUAL-PLAN.md` kit only, with no new tokens.
- **Ground ask.** `zaRow`s with the plan's weather squares and a mint `zaPennant` (KEEPER'S GROUND or WALKER'S GROUND).
- **Intro.** The keeper's title ("Drydock Keeper") on the `zaIntro` foe plate.
- **Badge award.** After Results, a `zaMarquee` gold band, then a `zaInfoCard` with the TM chip, the Lore line and the purse.
- **Badge case.** Pause → Trainer card → `zaTabs` (Card · Badges, 16 §8's labels), as list + detail: 8 `zaRow`s and a `zaInfoCard` with the keeper, the day, the ground and rematch status.
- **Hall of Fame.** `overlay hof` (`ui/menus/hof.ts`): a `zaInfoCard` with the party's portraits (`portrait(id)`), species, levels and "Entry n · Day d". The Trainer card's Hall of Fame tab lists `save.hof` newest first, one `zaRow` per entry (day, lead, party size), with that card as the detail.
- **Lore.** A `zaRow` per eligible party member, valued "Ability: Torrent → Swift Swim".
- **League hub.** A `zaPennant` reading "ROUND 2/4"; beaten courts get a ✓ in `cue`.

## 6. Budget

| Item | Slice | v1 |
|---|---|---|
| Arena themes and unique meshes | 0.45 MB | 5.4 MB |
| Arena data (21 entries) | 0.02 | 0.15 |
| Baked terrain masks: 16 gym grounds × ≤ 60 KB, 4 courts and `l01` × ≤ 200 KB (§5; G01's two in the slice) | 0.12 | 2.0 |
| *Arenas in all (themes, data, masks)* | *0.59* | *7.55: inside 03 §10's 8 MB and 23 §11.2's 0.6 / 7.6 line* |
| Gym zones (grid ≤ 0.1 MB + scene ≤ 1.2 MB each) | 1.3 | 10.4, inside 03's zone lines |
| Hazard sound cues (8 × ≤ 40 KB) | 0.1 | 0.3 |
| Music: `gym-hall`, `gym-leader`, `elite`, `champion`, `champion-last` | 1.6 | 8, inside 03's 35 |
| Battle vs CPU previews (`assets/arenas/gNN.jpg`, ≤ 60 KB each) | 0.06 | 0.48 |
| Badge sheet and data | 0.05 | 0.25 |

## 7. Checks (`tools/adv-check.mjs`, gym pass)

1. **Teams.**
   - Every species is in the roster and in `ADV_DEX`.
   - Every move passes `legalMoves()`, and every non-TM move is learned at or below the member's level.
   - Every ability passes `ABILITY_WORKS()`, except Oricorio's.
   - Every badge count 0-7, and the rematch, yields a team of §1.4's size. The current data passes.
2. **Grade A.** Every ace is Grade A; Grade A fills ≥ 75 % of tier slots.
3. **Arenas.** All 21 pass `sim-check`, `terrain-check` and `balance-check`. Each is point-symmetric with ≥ 35 % open cells, and spawns sit ≥ 3 m from cover. Each shipped mask matches a fresh `make-arena.mjs` bake and stays within §6's size.
4. **Courses.** A bot on 02's `step(ticks)` runs each main course at the 4.5 m/s run and each hard branch at the 6.5 m/s sprint, never taking the hand across. On `slide` cells it follows the ice model (06 §3.1).
   - It finishes each course in ≤ 120 s and finds a safe window of ≥ 1.0 s at every hazard.
   - Every main-course mover, front, swing and pod moves at ≤ 4.0 m/s, and every hard-branch one under 6.5 m/s.
   - Checkpoints are ≤ 30 m apart, and none sits inside a hazard.
   - For 26 SQ01's pars the same bot also sprints the main course; par = its time × 1.15 (26 §3.1).
5. **Curve.** An EXP simulation along 03 §3.2's path (`ADVP.expGain`, the trainers and encounters tables) puts the party lead within ace − 3 … ace at every keeper's door. 27 §8.3's `ratings` keeps every keeper inside 27 §4.3's window; Hob sits at ×2.38 †.
6. **Names.** The 11 new names and the 31 trainer names pass 04 §7's banned-names scan.
7. **Door** (a browser pass on the reference PC, 29 Q9, not CI).
   - `?perf` times 10 door entries per gym: black ≤ 0.8 s at p95 with a warm shader cache (§1.1).
   - A prefetch adds no main-thread task over 50 ms (P4's verify rule).
   - A gym's two grounds together fit 23 §8.1's 60 MB gym line.

## 8. Edge cases

- **Out of order.** Teams are built from badges held when the fight starts. A player who loses to Nell at 4 badges and then wins a fifth elsewhere meets 5 members next time.
- **Losing to a keeper.** Blackout to `lastHeal`; every gym is within 200 m of its town's Centre. Course, setting post, beaten trainers, the side door and `gNN.assist` persist. Leaving the zone disposes the grounds.
- **Quitting mid-course.** Checkpoints are not saved, so a reload starts at the gym entry. Hazards restart at phase 0, and `tmp.knocks` (so the hand across) counts from 0 again.
- **Fights and hazards.** Fights snap to the ring anchors, which have no hazards. A carried lantern waits at the box edge.
- **Changing ground.** After a loss the door asks again. Re-entering the zone prefetches both grounds again while `gNN.set`, so either choice keeps the door budget.
- **Door before the prefetch is done.** The side door brings a returning player to the keeper's door in about 15 s. If the chosen ground is still building, the black holds with `zaBusy` until it is ready (§1.1).
- **Closing the tab in a court.** The load resolves `lg.live` as that court's loss on the current preset (§3.1).
- **Cloud Nine.** Psyduck or Drampa suppresses the ground's weather while out.
- **Battle vs CPU export.** Only `gNN.k` is exported, without terrain or lamps; Setup's weather row decides the weather. The courts and `l01` stay in the adventure.
- **Weak party at the door.** The Steward warns in 1 box if a member is fainted or below 50 % HP.
- **G01 before D01.** Allowed (04 §8).

## Assumptions

1. 03's CAPS, ids, gym buildings and recommended path stand. So do 04's Hob, Moray, the B4.1 refusal and the S06 rite.
2. 02's arena path, script ops and ZoneDef are built as designed, and so are 03's `Anchor.weather` and `tiers()`.
3. A leap lands on any height: `groundTick` and `terrainSettle` skip the climb rule while `e.hidden > 0 && e.flying`. Walking Flying-types obey cliffs, because `climbOK` has no type exemption (03 §6's "fliers ignore the faces" does not hold).
4. The avatar runs at 4.5 m/s by default and sprints at 6.5 m/s only while the sprint is held or toggled on (06 C2, §2). It hops faces up to 0.75 m (06 C5), above the courses' 0.5 m hops, and the controller takes `Friction` parameters for `slide` cells (06 §3.1).
5. TMs are reusable; the items section may decide otherwise. Music comes from an original or cleared source (01 Q3).
6. No web search was run for the new names; 04 §7's scan is the gate.
7. `compileAsync` on a ground's holder scene warms the same pipelines as `load()`'s call does today (L103), because the lights, fog and materials move with the root. The shots under black then cover only the shadow and ink variants. §7 check 7 measures it.

## Open questions

1. Do you approve the eight types, keepers, badge names and Elite quarters?
2. Should the ground choice stay, or should every keeper fight on keeper's ground?
3. Should the Keeper difficulty dial be exposed, and should 04's bosses follow it?
4. Is Keeper's Lore the "ability unlock" you want, or should badges unlock partner field abilities (03 §3.3 and the field-abilities section)?
5. G02's teams are 53 % Grade A, because the lantern ghosts are Grade B. Keep Ghost there, or pick a type with more Grade A species?
6. Should the Elite Four be fought in any order, or in a fixed order?
7. Should keepers always send their ace last? That needs a `cpuPickSwap()` patch.
8. On Gentle and Standard a League loss keeps the round, and only Fierce resets it (§3.1). Should Standard reset like Fierce?
9. Is G01's ace at 14, one under CAPS, the right lever (×2.38 † against par, ×2.70 † against the median Paced party, §2.5)? Ace 13 would give ×1.97 † against par. Easy tier at 0 badges (×2.20 †) would keep the level curve whole, but the first keeper would then react in 0.6 s.
