# Adventure mode, section 01: Vision, pillars and scope

Section 01 of the adventure spec (`docs/adventure/`). Draft of 2026-12-23, revised 2026-12-24 to match sections 02-29; written against `main` at commit 0c8b6836. Every file and function named here exists today unless it is marked **new**. Where a later section reconciled a number, this section carries the reconciled value and names its source.

## 0. Summary

PokeArena 3D gets an adventure mode. You explore an original region, Cirra (section 03), as the trainer you built in the customiser (`docs/customiser/`), with your lead Pokemon following you. Wild Pokemon are visible and act on their own. Every fight is the game's real-time battle, and it takes place on the ground where it started.

It reuses the battle sim (`public/sim/battle.js`, rules unchanged), the 3D battle view (`src/battle/battle3d.ts`), the arena kit (`src/battle/arenas/kit.ts`), the toon renderer (`src/engine/renderer.ts`) and the Z-A UI layer (`public/ui/za-theme.js`). It also builds on the 2D PokeArena's adventure mode (`../COMMS/PokeArena/src/adv-*.js`, `../COMMS/PokeArena/docs/ADVENTURE.md`): its design was agreed with the owner, its rules (EXP, catch formula, items, spawner, saves) port as they are, and the imported sim still carries its hooks (`side.queue` pile-ons, `m.at` entries, `side.itemWheel`, `sidestepFrom()`, `updateFxOnly()`, and `ar.world`, which hands the box edge, walls and water to `window.ADVB`, 02 A4).

The work ships in three tiers:

| Tier | Contents | Asset budget |
|---|---|---|
| Vertical Slice | 1 town, 2 routes, 1 two-floor dungeon, 1 gym (T01, R01, R02, D01, G01), catching and saving | ≤ 40 MB |
| Region v1 | 8 gyms and a League; Link trades, friendly battles and gift codes, built last | ≤ 150 MB total |
| Post-game | the rest of the region, Walk together (≤ 4 players), riding and flight | ≤ 210 MB total |

All sizes in this spec are decimal MB (10^6 bytes), as in 03, 20, 23, 24 and 25; §6.6 gives the baseline.

## 1. Player fantasy

You walk a living region as the trainer you designed, with your partner at your heel. A Pokemon steps out of the grass, or a trainer spots you. There is no menu and no screen change. The camera drops in behind your partner and you fight as it: you aim, dodge-jump and clash beams on the ground where you met. You catch what you weaken and raise a team of six. You take on 8 gyms in the order you choose, then the League.

## 2. Core loop and session shapes

### 2.1 Loop

| # | Step | Player | Systems | Time |
|---|---|---|---|---|
| 1 | Explore | Runs a route or dungeon | Next zone loads in the background; spawner keeps 6-12 groups 25-90 m away; day/night and weather run | a point of interest every ~15 s |
| 2 | Spot | Sees a wild group or a trainer | Temperament behaviours; trainer sight lines | 2-5 s |
| 3 | Engage | Targets and sends out the partner, or is spotted | Battle box cut from the zone; camera blends trainer → partner in 0.6 s | ≤ 1 s |
| 4 | Fight / catch | Fights, uses the item wheel, throws a ball (aimed, 10 C1) | `startBattle` / `updateBattle` unchanged; pile-on queue; classic catch formula | wild 15-45 s, trainer 60-120 s, leader 4-8 min |
| 5 | Grow | Reads level-up pages | Port of the 2D `settle()`: HP, status, EXP back to the save; levels, moves, evolutions | 5-10 s |
| 6 | Manage | Heals, shops, sorts party and box | Autosave | 30-90 s |
| 7 | Progress | Badges, story beats, League | Levels and story beats keyed to badge count | n/a |

Overworld controls (defaults; the controls section owns the final map):

| Verb | Keyboard + mouse | Pad |
|---|---|---|
| Move / run | WASD; hold Shift to run | Left stick; hold B |
| Look | Mouse (captured; the battle's `Input.look`) | Right stick |
| Talk / use | E | A |
| Target | Tab or middle mouse (the battle's lock-on) | R3 |
| Send out partner (starts the fight) | Left click while targeting | RT |
| Hop (0.5 m ledges) | Space | LB |
| Pause / map | Esc / M | Start / Back |

A key held when a fight starts is ignored until released, so a held left click or A cannot fire move 1.

### 2.2 Session shapes

| | 10-minute session | 2-hour session |
|---|---|---|
| Start | Continue: in control within 15 s (warm cache) | Same |
| Body | One route segment: 4-6 points of interest, 3-5 wild fights, 1 trainer, 1 catch attempt, 1-2 level-ups, 1 item | One town arc. Town (15 min): shop, side people, 1 side task. Route and dungeon (60 min): 25-35 fights, 3-6 catches, 6-8 trainers, 1 boss scene. Gym (30 min): 3-4 trainers, the gym's arena rule, a 4-8 min leader. Story beat (≤ 3 min). |
| End | Reach a Centre, heal, autosave, quit | 1 badge, +4-5 levels on the core team (one CAPS step, 27 §5.2), and at least one evolution from the first badge on |
| Safety net | Autosave at every zone entry, fight end and heal, and every 120 s while walking: closing the tab loses ≤ 2 min | Same |

The 2-hour End row describes the arcs that earn badges 2-8 (each one CAPS step: 19 → 24 → … → 46). Two arcs differ:
- **The opening arc** is the slice: the starter joins at Lv 5 (04 S04) and the par lead at G01's door is 13 (27 §1). Nothing evolves in it: the earliest level evolutions among slice species are at Lv 16 (Nidoran♀, Nidoran♂, Abra).
- **The League arc** is one longer step, +10 (CAPS 46 → 56).

Paced EXP (27 DB4, §5.2) holds the core team near `CAPS[b] − 2`, so an arc adds one CAPS step and no more. 29 §13.4's playtest timing log measures these rows. It records per-beat times against 04 §4.1 and this table. The party's levels at each badge are read against 27 §1's par lead.

## 3. Pillars

Each pillar says what it means, what it forbids, and how it is checked.

**P1. The fight is the same fight.**
- *Means:* every adventure battle (wild, trainer, rival, gym, League) runs the existing sim through `startBattle` / `updateBattle`, with the same `TUNE` (`TUNE.DMG_SCALE` stays 0.5, as the owner set it), controls, HUD and `TPSCamera` as Battle vs CPU. Difficulty comes only from level, team, held items, CPU tier (`AI_TIERS`) and the place.
- *Forbids:* turn-based or menu combat; auto-resolve or "skip battle"; any adventure-only damage, HP or cooldown setting; bosses with inflated stats or extra HP bars; unlosable fights (except the tutorial, scripted with the sim's `side.script` hook).
- *Check:* adventure code never writes to `TUNE`; `tools/sim-check.mjs`, `balance-check.mjs` and `terrain-check.mjs` pass unchanged.

**P2. The world is the arena.**
- *Means:* wild and route fights happen where they start. A battle box (02 §6.1's `FieldArena`) is cut from the zone around the two fighters. It is 2400 × 1760 sim px with `wall: 0` (60 × 44 m). That is the playable area of every terrain arena in `src/data/arenas.json` (2720 × 2080 px less a 160 px wall), the size that ranges, sweeps and CPU spacing were tuned on. The box's contents map onto the sim like this:
  - Its ground becomes the sim's 121 × 89 terrain grid of 0.5 m cells, read by the existing `TERRAIN_PATCHES`, `terrainFn()` and `rayGround()`.
  - Trunks and boulders become cover rocks with `hp: Infinity`, which `startBattle` already accepts.
  - Walls, building shells, deep water and low fences become cells of the box's mask. The sim's existing `ar.world` hook hands them to `window.ADVB` (02 A4).
  - The zone's weather becomes `cfg.weather` (§8).

  The overworld keeps rendering around the box.
- *Forbids:* swirl transitions or teleports to a separate arena for wild or route fights; loading screens into fights; flat featureless fight spots; an unmarked box edge. Exception: gym and League battlefields are authored arenas entered through a door (fade ≤ 0.6 s).
- *Check:* a fight start stalls the frame ≤ 100 ms (95th percentile) and the scene never changes.

**P3. See it before you fight it.**
- *Means:* no hidden random encounters. Every wild Pokemon is a visible actor with a temperament (the 2D game tagged 534 species: 237 passive, 109 skittish, 106 aggressive, 82 territorial, in `../COMMS/PokeArena/data/adv/temperament.js`), keeps to its habitat and time of day, and spawns in its group size. Aggression is announced (alert pose and cry, charge 0.8 s later). Trainers spot you along a visible sight line (14 m, ±18°). Tall grass may hide small species, but rustles ≥ 0.6 s before they come out.
- *Forbids:* step-counter encounters; spawns inside the camera view or closer than 25 m; species outside their table without a written reason; ambushes with no warning.
- *Check:* the spawner logs zero in-view spawns; every spawn table lists only species with a model in `src/data/roster.json`.

**P4. Your trainer is on the field.**
- *Means:* the customised avatar is the player's body everywhere. It walks the world; in a fight it stands ~5 m behind its partner and steps out of attacks with `sidestepFrom()` (the sim never damages it); it throws the balls, uses items with a visible action, and reacts like the arena trainers in `TrainerView` (throw, command, flinch, cheer, sad, yes). Every human NPC is a preset from the same customiser parts library.
- *Forbids:* a fixed protagonist; hiding the avatar in fights; named mainline characters or the 17 Pokemon Masters EX rips in `public/trainers/` as adventure characters; one-off NPC models outside the parts library (they would blow the size budget).
- *Check:* no NPC asset outside the parts library; all avatar clips pass the customiser's clipping check.

**P5. Ten minutes is a session.**
- *Means:* dense play that can stop at any moment: a point of interest every ~15 s of running (the 2D map rule in `../COMMS/PokeArena/docs/MAPDESIGN.md`), short fights, autosave on the triggers in 2.2, and wild and trainer levels that follow your badge count, so there is no need to grind.
- *Forbids:* grinding walls; unskippable sequences longer than 20 s; dead-end backtracking with nothing new; party slots spent on field moves (field skills come from NPC teachers, as in the 2D design); more than 3 inputs to heal, swap the lead or throw a ball.
- *Check:* 29 §13.4's playtest timing log, read against 2.2 and 04 §4.1, and the autosave log.

## 4. What makes this adventure different

- **Action combat everywhere:** moves fire at the crosshair; dodge-jumps with invulnerability frames, clashing lasers, arena sweeps, traps, hazards, charge shots. Every behaviour in `public/sim/move-behaviour.js` now happens in the wild.
- **Height matters:** lasers pitch with the crosshair (`laserPitch`), fliers float over ground waves, terrain has ledges and cliffs. Routes and dungeons use it: high ground, gullies, cliffs as cover.
- **Visible wildlife:** herds, flocks, territorial loners, night and weather species. Group mates join a fight one by one (`side.queue`), so crowded areas are risky but good for training.
- **Your own trainer:** the patchwork customiser avatar stands in every fight, cutscene and on the menu card.
- **The battle look, extended to the world:** cel ramp, ink outlines (`toonOutlinePass`), bloom, type-coloured effects.
- **Z-A styled UI** (`za-theme.js`). The overworld HUD follows `tools/src/research/za-refs/za_battles.jpg` (16 §2): round minimap top left, party row bottom left, notices on the right, and the move diamond bottom right in fights. The target indicator is the battle's lock-on. `Battle3D.overlay()` draws two bracket arcs round the target and a foe-coloured marker above them (`src/battle/battle3d.ts` L426-441). By design it draws no glow and no top-centre bar. 08 §8.4 moves the arcs into a shared `drawLockBrackets()` and adds the overworld tag above them: a level pill, the name in caps and a temperament glyph.

## 5. Region: original, not Kanto

**Decision.** The adventure is set in an original region. It recreates no mainline town, route, layout, story beat, named character or soundtrack, and never uses the ripped Kanto field maps (`../PokeSolo/assets/LGPE-FieldMaps`, `field-glb/`) as levels. *Rationale:* the project's stated rule and a public repo; an original region also lets every route be designed around real-time combat instead of a turn-based map.

**What the "Kanto" request keeps:** a compact first-region arc, 8 gyms and a League, familiar trainer classes, and early zones weighted toward Gen-1 species. 90 of the 112 Grade A species are Gen 1. These are the Scarlet/Violet rips, the best-animated part of the roster. Their clip coverage (24 §5.2):

| Clips | Grade A species that have them |
|---|---|
| walk, run, `Happy`, hurt | all 112 |
| faint | 111 (not Kabuto) |
| `Wait` | 91 |
| `Roar` | 85 |
| `Sleep` | 76 |

`pickClip()` covers the gaps with `MonView`'s layers (08 §6.4, 24 §5.2).

**Working region: Cirra (section 03).** 03 G1 chose a new original region. Kenora's 54 places are more than v1 needs, and its lore must stay out of the public repo (condition b below). Every later section uses Cirra's ids. In brief:
- **Shape.** 6.4 × 4.8 km on a 100 m design grid. A ring of hills (the Ringwall) surrounds a lake basin. The hub town, Lanternfair, sits inside the ring, with one gap road to each side (03 G2-G3, §1).
- **Places.** v1 holds the 8 gym towns (T01-T08), the League on the Vantage (L01) and an island hamlet (I01). It also holds land routes R01-R14, sea routes S01-S02, and dungeons D01-D08 and D10. R15, S03, D06c, D08b and D09 open after the Champion (03 §3.2, §4).
- **Progression.** G01 comes first, then the gyms in any order. Two checkpoints open at 1 badge and the League road at 8 (03 G4). Levels follow `CAPS = [15, 19, 24, 29, 34, 38, 42, 46, 56]`, with an opening ramp of 3-11 at 0 badges (03 G5, §3.1).
- **Lore.** People have fought partner battles inside stone rings since before writing. That is the in-world reason fights happen in the open (03 §1). The villain faction, the rival and the leaders come from 04 and 05, and all are original.
- **Ids.** Maps are `T01_BRAMBLEFORD`, `R01`, `R02`, `D01_RINGBARROW`, `G01`. Zones are lower case: `t01`, `r01`, `r02`, `d01a`, `d01b`, `g01`. `AdvSaveV1.region` is `'cirra'` (21 §2.1).

**Kenora: the import path (03 §11).** The 2D adventure chose the owner's own region, Kenora (`../COMMS/PokeArena/docs/REGION.md`). `../PokeSolo/WEBSITE/regions/kenora.csv` holds it as data. If the owner picks it (Q1), `tools/adv-import-region.mjs` writes the same `RegionDef` from the file, with towns T01-T16 and routes R01-R34, and replaces 03 §1-§4. Everything in 03 that is not a place stays: the level model, gates, palettes, anchors, rules, code changes and budget method. The file holds:

| Data | Count |
|---|---|
| Places | 54 nodes: 16 towns, 4 landmarks, 34 routes |
| Connections | 74 paths |
| Wild encounters | 1,168 rows over 8 time-of-day blocks, 147 species. 144 have roster models; Wattrel, Cufant and Milcery do not. |
| Trainers | 77: 8 gym leaders and 69 route trainers, with 168 team members |
| NPCs | 75, with 298 schedule rows |
| Items | 255 |
| Facilities | 78: 8 gyms, 16 Centres, 16 Marts, 16 inns, 5 restaurants, 13 skill teachers, 4 markets |

Its 8 gym cities and League match Region v1 exactly. The shortest route network linking them is 16 routes and 10 places (computed from the file's paths, leaving out those needing Surf, Rock Climbing or Flying).

**Conditions if Kenora is used:**
- (a) The file's gym-7 leader has a mainline character's name and signature Pokemon. Replace both with an original leader and a different signature Pokemon.
- (b) Lore text (place descriptions, NPC bios) stays out of the public repo unless the owner clears it, so the importer copies game data only: ids, names, connections, spawn tables, teams, items, prices.
- (c) Early zones swap in better-animated species where the file's picks animate poorly (6.1).

**Ids either way.** The id scheme is shared: T01, R01, D01 and G01, with lower-case zone ids. Tools and the save schema need no change. With Kenora, the slice's places would be Kenora's.

## 6. Scope tiers

### 6.1 Animation grades (rule for spawn tables)

Counted in the order `src/engine/models.ts` picks a model for each species:

| Grade | Model and clips | Species |
|---|---|---|
| A | Scarlet/Violet rip. Walk, run, idle, `Happy`, attacks and hurt on all 112; faint on 111, `Wait` on 91, `Roar` on 85, `Sleep` on 76 (24 §5.2). `pickClip()` fallbacks cover the gaps | 112 (90 Gen 1) |
| B | Pokemon HOME rig (Idle, Roar, two attacks) plus `MonView`'s procedural walk layer | 736 |
| C | Pokemon-3D-api model with generated clips | 122 |

Spawn weight must be ≥ 70% Grade A in the slice and ≥ 50% in v1. 08 §4.4 meets both: every slice table reaches ≥ 91 %, and every v1 table ≥ 50 %, the lowest at 52 %. Grade C appears only in the rare band (weight ≤ 5). There are no new retargeted or generated Pokemon clips, because the owner rejected both: a badly animated species is swapped out, not patched.

### 6.2 Vertical Slice

**Zones** (03 §4; times are 04 §4.1's full-run minutes, 88 in all):

| Slot | What it is | Cirra place (03) | Zones | Size | Time |
|---|---|---|---|---|---|
| T01 | Home town: Centre, Mart, 6-8 houses (2 enterable), gym building | T01_BRAMBLEFORD, a farm-and-mill town on the Wend estuary | `t01` 256 × 192 m | town about 180 × 140 m | 6 min (S02, S11) |
| R01 | Route | R01 Wend Meadows: willow water meadows, a ford, Kingpost Bridge | `r01` 384 × 576 m | 540 m main path (about 83 s running at 6.5 m/s) | 25 min (S03, S04, S09, S10, S13) |
| R02 | Route | R02 Shepherd's Spur: a grazing ridge climbing to the Old Ring (SP1) | `r02` 704 × 512 m | 790 m main path, 8 → 30 → 18 m | 22 min (S00-S01, S05, S06) |
| D01 | Dungeon: 2-level cave with a boss scene | D01_RINGBARROW, a barrow under the Old Ring broken into a limestone cave; boss scene in the Lintel Hall | `d01a` 256 × 192 m (20 m), `d01b` 256 × 256 m (10 m) | two floors joined by a ramp | 15 min (S07, S08) |
| G01 | Gym: authored halls plus a keeper arena module, entered from T01 | G01 Threshing Barn, keeper Hob Garrow, both original (05 §2.1) | `g01`: barn 48 × 32 m with a 3 m loft, 64 × 64 m walled paddock (05 §2.2) | keeper arena `g01.k` (Swept) or `g01.w` (Stacked) | 20 min (S12): 3 gym trainers, then the keeper |

At 0 badges T01, R01, R02 and D01 form two loops with no dead ends (03 §3.4). One runs T01 → R01 → the bridge yard → R02 → T01. The other runs R02 → D01 → the grotto → R01.

**Systems:**
- New game: the name and look come from Profile. The starter is chosen in the world, at the Kingpost gatehouse (04 S6). The partner follows you.
- Wild spawner: temperaments, group sizes, 8 time-of-day blocks, a 24-minute day; pile-ons.
- Fights cut from the world. Fleeing is for wild fights only: hold at the box edge for 0.8 s, or stay > 15 m from the wild Pokemon for 1.5 s (the 2D `ADV_EDGE_T` / `ADV_FLEE_T` rule, distance rescaled for 3D).
- Catching: aimed throws by the trainer (10 C1-C2). A tap is a quick throw; a hold is a stance throw from a flank. An **Assisted throws** setting keeps the 2D auto-throw; it is off on PC and forced on with touch. The catch uses the classic formula (`ADVP.catchA` / `shakeB`).
- EXP, levels, new moves and level evolutions (from `pokedata.js`); party of 6 plus 1 box of 30; bag, money, Mart.
- Centre healing; a blackout returns you to the last Centre and costs 10% of your money.
- Route trainers that spot you; gym trainers and the leader you talk to.
- Saves: 3 slots, autosave, `.sav` export/import. Pause menu (party, bag, box, dex, map, settings, save), dialogue box, minimap.

**Content:** ≥ 20 catchable species; 8 route trainers, 3 gym trainers, the leader and 1 rival fight; 15 NPCs; 12 item pickups; an intro of ≤ 2 min and 1 sighting of the villain faction.

**Assets:**
- The customiser's base body and 15 NPC presets.
- A farm-town kit: Quaternius, KayKit and Kenney CC0 packs, plus the existing `public/world/props.glb` and `city.glb`.
- A route kit: the generic trees, boulder, flowers and grass in `public/arena/`, plus Quaternius nature.
- A CC0 cave kit and 1 gym arena module.
- 7 music tracks plus the 6 s `stakehold` sting (20 §10, 24 §11.1: 04 §4.4's six plus 05's `gym-leader`).
- 3 ambience loops and 10 UI screens.

**Budget:** ≤ 40 MB added (each zone ≤ 6 MB, music ≤ 9 MB). New game to first badge: 60-90 min (04 §4.1: 62 critical, 88 full).

**Slice prerequisites.** The slice and its gates (60-90 min, a fight-start stall ≤ 100 ms, ≥ 55 fps) rest on infrastructure that does not exist yet:

| Prerequisite | Owner | What the slice needs from it | §10 slice criterion it gates |
|---|---|---|---|
| perf-audit P3: one character node graph shared by all copies | `docs/improve/perf-audit.md`; 09 B9, 23 F7 | Adopting a world body into a fight builds no material. Without it, about 45 node builds (about 100 ms) land at first draw | 2, 3 |
| perf-audit P6: per-species body data computed offline | perf-audit; 23 §4.4 calls it a slice dependency | A species streamed in play costs ≤ 6 ms, not 35-160 ms of `liftLoops` | 2, 3 |
| perf-audit P2: sky dome drawn after the opaques | perf-audit; 23 §3.2 | The sky costs 0.2 ms in 23's GPU budget (an estimated 1-2 ms today) | 3 |
| perf-audit P5: load chains in parallel | perf-audit; 23 §13 | Continue ≤ 15 s warm, ≤ 45 s cold (§6.6) | 1, and 29 §11's loading gate |
| perf-audit P11: textures shared across copies | perf-audit (bug-audit B17); 23 §8 | 24 wild bodies fit inside 23's GPU ledger | 3 |
| perf-audit P12: parsed prop packs cached | perf-audit; 23 §1 | Zone and kit loads without 100-250 ms re-parses | 2, 3 |
| VISUAL-PLAN K1.1: kit components (`zaMenuGo`, the `zaRow` kinds, `zaPennant`, `zaTabs`, `zaInfoCard`, `zaArtCard`, `zaShutter`, `zaBust`) | `docs/ui/VISUAL-PLAN.md` §3.2; 13 assumption 3, 16 U12 | Every adventure screen and the ADVENTURE card (§7.1); until then only guarded fallbacks | 1, 4 |
| VISUAL-PLAN K2: seams, `zaSfx`, `ZA_CTL`, the carved `zaChooseNext` and `zaPause` | VISUAL-PLAN §3.2; 13 assumption 3, 20 assumption 1 | Field fights reuse the battle's choose-next and pause (02 §14 item 16); one controls table for pad and keyboard | 1, 5 |
| VISUAL-PLAN H: the HUD package (`zaHudCard`, `zaParty`, `zaLogPush`) | VISUAL-PLAN §3.2; 13 assumption 3, 16 U5 | The overworld HUD sits in the battle HUD's pixels, so a fight starts without the HUD jumping | 1, 2 |
| AU1: the audio engine (one `AudioContext`, buses, limiter, `music.ts`) | `docs/improve/PLAN.md`, `docs/improve/audio-audit.md`; 20 U1 | Zone and battle music, crossfades, ducks and jingles (20 §2) | 1 (played with its music), and 20 §9's audio checks |
| Customiser Phase 0: rig, part builder and clips (README steps 0.2-0.4) | `docs/customiser/README.md`; assumption 1 | The player's body, its 8 clips and `buildAvatar()` (02 assumption 3) | 1, 8 |
| `mergeAvatar()`, pulled into the slice from customiser Phase 2 | 12 N1, §5.5 | NPCs at 2 primitives each; unmerged, S06's 7 people cost 315 draw calls | 3 |
| 07's zone editor and bake (`lab.html?zone=`, `src/adventure/bake/`, `tools/adv-bake.mjs`) | 07 W1, W3, §3.2 | Every slice zone's `zone.json`, `grid.bin.gz`, `props.bin.gz` and `map.png`, and the grids `cutBox` reads | 2, 6, 7 |

**Order.** Slice content work (zones, scripts, trainers, spawn tables) starts only after P3, P6, K1.1 and the customiser Phase 0 rig have landed. The other rows must land before the §10 slice criteria are measured.

### 6.3 Region v1

**Places:** Cirra's v1 map (03 §3.2, §4):
- The 8 gym towns T01-T08 and the League L01, with 4 Elite Four members and a champion, all original.
- Land routes R01-R14.
- The sea routes S01-S02 and the island hamlet I01. 03 Q5 asks whether the sea content ships in v1.
- Dungeons D01-D08 and D10.
- The villain faction's story arc to its climax (03 §3.5: B1-B4).

The rival fights 5 times.

**Added systems:**
- After G01, gyms in any order. Levels scale with badge count on 03 §3.1's cap table: 15, 19, 24, 29, 34, 38, 42, 46, 56 for 0-8 badges. 03 G5 raised the 8-badge cap from the 2D table's 52 to 56, and the League sits at 55-60. Wild Pokemon sit between cap − 8 and cap − 4. At 0 badges 03's opening ramp applies instead: 3-5 in T01 and R01, 5-8 on R02, 7-11 in D01.
- Lighting for all 8 time blocks; weather per zone, carried into fights.
- TMs, move tutors, item and friendship evolutions; field skills taught by NPCs (Surf, Fishing, Rock Climbing; Cut-style actions become key items); a bike from Marts (~11 m/s).
- Sneak throw: an aimed overworld throw at a Pokemon that has not noticed you, ×1.5 catch rate. 10 §6 adds back-strike and sleep bonuses and keeps it behind `opt.sneak` in the slice (10 C9).
- 8 boxes of 30; a dex of 150-200 species; NPC schedules (12 §1.1, 19 §4); the Battle vs CPU additions and Team Builder export (section 7).
- **Link**, built last (22 L1, L4, L7, L8): 1:1 sessions by a 5-symbol code at a Centre or heal point. They carry trades, friendly battles (Free, Even or Flat 50 levels, with no EXP, money or HP consequence) and link gifts. Gift codes are delivered at the Centre's Ringpost counter.

**Content:** ≥ 150 catchable species (08 §4.4 lists 167), ~80 route trainers, ~60 NPCs, about 24 music loops (20 §2.1; 24 §11.1 ships 23 plus a layer).

**Budget:** ≤ 150 MB for the whole adventure. The main path takes 15-20 h.

### 6.4 Post-game

- **Cirra's post-game places** (03 §3.2, §4): R15 Cirque Trail, S03 Ember Sound, the D06c lava tube, the D08b Ringstone sanctum and D09 Rimecirque, about 8 MB (03 §10).
- **Rematches** at caps 60-70 (27 §1).
- **A battle facility, the Lanternfair Corn Exchange** (26 Q7). It runs on 17 arenas (26 Q8):
  - the 5 code-built Battle vs CPU layouts: `grove`, `shore`, `crater`, `pass` and `plaza`, which is labelled Lanternfair Square in the adventure (03 §9);
  - 05's 8 keeper's grounds (`g01.k`-`g08.k`);
  - 05's 4 League courts.

  It never uses `victory`, `plant` or `tower`. They load Let's Go map rips (`public/world/maps/*.glb`) through `buildLgpe()` (`src/battle/arenas/lgpe.ts`), which §6.5 and 03 G8 rule out.
- **Legendary encounters** with original story framing.
- **Riding and free flight** per `../COMMS/PokeArena/docs/TRAVEL.md`: ride skills, a timing meter, and Fly as free flight, not a warp.
- **Walk together** (22 §6), from the 2D design in `../COMMS/PokeArena/docs/ONLINE-ADV.md`. It is a star of ≤ 4 players. They share presence, chat, the hour, weather and host-owned wild groups, can watch each other's fights, and can open face-to-face links. There is no host migration: a host leaving costs presence, not progress. There are no co-op fights, shared story or 16-player sessions (22 L9). Link trades, friendly battles and gift codes are v1 (§6.3, 22 L4).
- **Mega Stones** as rewards, only for species with a Mega model (`MEGA_MODELS`).

**Budget:** ≤ 210 MB for the whole adventure.

### 6.5 Non-goals

- Recreating Kanto or any mainline region, story or character.
- The Kanto field rips as levels, and the Let's Go map arenas (`victory`, `plant`, `tower`) in adventure content (03 G8, 26 Q8).
- A turn-based mode; any battle-pacing change for the adventure.
- A procedural or endless world, or one seamless streamed island in v1 (v1 is zones that load into each other at their edges, with no loading screen).
- New retargeted or generated Pokemon clips.
- Voice acting, cinematics over 20 s, lip-sync.
- Breeding, contests, EV/IV training, Dynamax, Tera, Z-moves.
- Accounts, cloud saves, monetisation, a player map editor.
- Phone-first design (it must run on phones; desktop is tested first).

### 6.6 Budgets

| Item | Budget |
|---|---|
| Unit | Decimal MB (10^6 bytes) for every site, repo and asset size. 03, 20, 23, 24, 25 and 29, `tiers.json`'s `budgetMB` and 23 §11.4's CI gate all count this way. MiB appears only beside a measurement that tools report in MiB. |
| Whole site | GitHub Pages' hard limit is 1 GB, read as 1,000 MB. Planning cap 920 MB; CI warns above 920 MB and fails above 950 MB (23 F15, §11.4). 23 §11.1 allocates the cap: about 626 MB deployed today, the customiser's 40 MB, the adventure's 210 MB at post-game and 44 MB of reserve. Measured 2026-12-24: 623.5 MB in 21,824 tracked `public/` files (24 §1, 25 §7.3; 623.3 MB at HEAD, 23 §1), plus 2.8 MB of built JS and WASM. This is the same tree the 2026-12-23 draft printed as "594 MB": 594.6 MiB. The git pack is 705 MiB (739 MB). |
| Adventure assets | Slice ≤ 40 MB; v1 ≤ 150 MB total; post-game ≤ 210 MB total. The customiser keeps its own 40 MB cap (`docs/customiser/README.md` Phase 0; 23 §11.1, 24 §1) |
| One zone (scenery + data) | ≤ 6 MB with its first-use kits; zone files ≤ 2.4 MB (23 §3.5). Kits use meshopt with quantization via `tools/adv-kits.mjs` (07, 23 §11.3) |
| Frame rate | 60 fps (frame p95 ≤ 16.7 ms) at 1920 × 1080 render pixels on the high tier (GTX 1660 Super / RTX 3050 class, `autoScale()` ≥ 0.9). 60 fps with `autoScale()` ≥ 0.8 on the medium tier (GTX 1060 class; the floor is 0.6). 30 fps on phones. Rendering is capped at 60 fps by default (23 F1-F2, §2.1) |
| Animated Pokemon on screen | ≤ 24 wild plus the partner on the high tier (20 / 16 / 12 on medium / low / phone, 23 §2.2); full rate within 40 m, 15 Hz at 40-80 m, hidden beyond 90 m |
| Draw calls | Counted as `renderer.info.render.drawCalls` over all passes: main, ink, shadow and post. Route and town ≤ 350, cave ≤ 250, field fight ≤ 450 (23 F4, §3.3). Props are instanced per 128 m block with `instanceMatrices()` and culled (07 W10) |
| Fight start | Stall ≤ 100 ms (95th percentile). A species' shaders compile when it becomes spawnable in a zone, never at fight start. |
| Continue → control | ≤ 15 s warm cache, ≤ 45 s cold |
| Save | ≤ 256 KB of JSON per slot (a worst-case v1 body is 141 KB, 21 §2.5) |

### 6.7 Edge cases this section commits to

- **Box placement:** the box lies wholly inside resident zones, and a fight at a zone's edge shifts it inward. Under 35 % open cells it slides up to 12 m toward open ground, then shrinks in 4 m steps down to 24 × 18 m. A wild fight that still has no room is refused, and the Pokemon breaks off. A scripted fight keeps the small box (02 §6.1).
- **Height range:** `cutBox` encodes heights with `q = max(2, ceil(rangePx / 255))`, up to 4. That covers 12.75 m at `q` 2 and 25.5 m at `q` 4 (02 §6.1; 02 Q2 asks whether to fix `q` at 2). Ground higher than that above the box's lowest point is masked. 03 §8 rule 3 keeps fightable ground within 12 m of relief per 60 × 44 m window, so `q` stays 2 almost everywhere.
- **Deep water, fences and buildings** in a box become mask cells, with no sim patch; `ADVB` reads them (02 A4, §6.1):
  - Mask 1: deep water and low fences. They block walking, not shots, and a non-grounded flier may cross deep water (03 §9).
  - Mask 2: walls, building shells and void. They also stop shots.
  - Shallow water uses the existing `puddle` obstacles.
- **Party full:** a catch goes to the box. **Box full:** balls cannot be thrown, and the game says why.
- **Evolution mid-fight** waits until the fight ends.
- **Whole party fainted:** blackout to the last Centre; a lost rival fight continues the story instead.
- **Trainer fights** cannot be fled: `noFlee` rings the mask with 2 (02 §6.1), and the edge holds with a message.
- **Two tabs on one save:** one tab writes each slot, through a Web Lock (`navigator.locks`, `pa3d-adv-<slot>`). A second tab is offered a takeover, and the owner tab hands off at a commit point. Read-only play is only the fallback. A localStorage heartbeat stands in only where Web Locks are missing (21 D7, §4.2).
- **Storage full:** slots live in IndexedDB (`pokearena3d-adv`), never in `STORE`, whose `set` swallows errors. `localStorage` (~5 MB, shared with the owner's other Pages sites) holds only `adv.index` and small mirrors. Every write is read back and CRC-checked. A failure keeps the previous records, says why, and offers a `.sav` export (21 D1, D4, §3).
- **Save versions:** a newer build's save is refused with a message. An older one migrates by two fields (21 D5): `v` covers the schema (`MIGRATE`), and `cv` covers content id remaps (`save-remap.json`).
- **Tab hidden:** a fight pauses (`B.paused`); overworld time stops.
- **Pointer lock lost** (Esc) in the overworld opens the pause menu, as in battle.
- **Model fails to load:** the spawner skips that species, as the 2D `ADVW.has()` did.

## 7. Where Adventure sits in the game

### 7.1 Main menu

**The rebuild.** `MenuScene` is being rebuilt to `docs/ui/visual-front.md` §4 (VISUAL-PLAN package F.P1) on the 1536 × 864 design frame. The rebuild has:
- two Link Play cards, BATTLE and ONLINE (`ZA_MENU` x 96 and 540, 422 × 528u);
- three tiles at x 988 (452 × 157u): Profile, Team Builder and Settings;
- a Quick battle bar at (1118, 115) when a setup is saved;
- spatial navigation that remembers the last tile row in `st.row`.

The adventure adds one card to that build. It does not bring back the width-relative `MenuScene.layout`, which F.P1 deletes. Three 422u cards and the tile column cannot fit in the 96-1440 content width, so the geometry below replaces `ZA_MENU`.

**Items.** F's `MenuScene.items` override is extended in place, because VISUAL-PLAN §3.4 rule 6 allows one override per global. Indices 0-5 keep their meaning:

| Index | Item | Note |
|---|---|---|
| 0 | BATTLE | card |
| 1 | ONLINE | card |
| 2-4 | Profile, Team Builder, Settings | tiles; `ZA_TILE_GLYPH` keys stay 2-4 |
| 5 | Quick battle, or the placeholder `{ id: 'quick', hidden: true }` when no setup is saved | `qb = items[5].hidden ? -1 : 5` replaces `items.length > 5 ? 5 : -1`; the bar draws only when `!items[5].hidden` |
| 6 | `{ id: 'adventure', label: 'Adventure', act }` | always present; code finds it by `id`, never by counting |

On the first visit of a session `st.sel` is 6 when `adv.index` lists a slot, otherwise 0 (BATTLE), as today. Later visits keep the last selection. Confirm on ADVENTURE continues `slots[last]`, or starts a NEW JOURNEY when there is none. A prompt on the card opens Journeys (21 §4.1, 16 §11.3).

**Geometry** (design-frame units, inside VISUAL-PLAN §1.1's content box: y 180-708, x 96-1440):

```js
const ZA_MENU = {
  hero:  { x: 96, y: 180, w: 464, h: 528 },                                        // ADVENTURE
  cards: [{ x: 592, y: 180, w: 408, h: 256 }, { x: 592, y: 452, w: 408, h: 256 }],  // BATTLE, ONLINE
  tileX: 1032, tileW: 408, tileH: 157, tileY: [180, 366, 551],                      // Profile, Team Builder, Settings
  qb: [1118, 115, 322, 41],                                                         // unchanged
};
```

The columns are 96-560, 592-1000 and 1032-1440, with 32u gutters. The right column is the one 16 §9's box screen uses. All radii are `r.xl` (20u).

| Piece | Geometry (u) | Look |
|---|---|---|
| ADVENTURE (hero card) | 96, 180, 464 × 528 | Unlit `ZA.darkA → ZA.darkB` at 0.94; lit `ZA.litA → ZA.litB` with the bottom glow. Like every card it has no hue of its own: `za-theme.js` L694, cards differ "by fill, never by hue". The frame never scales. Title `['CIRRA', 'ADVENTURE']` (03's `RegionDef.name` as a literal, so the menu loads no adventure data, 02 A10), at visual-front's baselines y + 437 / 471 |
| BATTLE, ONLINE | (592, 180) and (592, 452), each 408 × 256 | The same fills and titles. Baselines keep visual-front's distances from the card bottom: h − 91 and h − 57, sub h − 32 |
| Tiles | x 1032, rows 180 / 366 / 551, 408 × 157 | As visual-front §4c but for x and width; the glyph formula is unchanged |
| Quick battle | 1118, 115, 322 × 41 | Unchanged |
| Description, Back | y 754, y 830 | Unchanged: 46u below the lowest card bottom (708) |

**Card art** follows `ZA_MENU_CARDS`. Each box is x and y (the top-left as fractions of w and h) and s (the side as a fraction of w). These are starting values, tuned against a capture as visual-front §4c says.
- **ADVENTURE.** Back: the save's lead, `zaMenuArt(lead)` (falling back to `portrait(lead)`), at x 0.30, y −0.28, s 0.90. It breaks the top by 40-70u. Front: the player's customiser bust (`{ trainer: 'me' }` through K1.1's `zaBustSrc`), at x −0.06, y 0.30, s 1.02. With no slot, or before the partner joins, the bust stands alone (21 §12).
- **BATTLE and ONLINE.** Their rows are re-tuned for the 408 × 256 landscape box: the trainer bust on the left, the hero Pokemon on the right. BATTLE's hero may break the top by 40-70u, because nothing sits above it. ONLINE's art is clipped to its own frame, since a breakout would cover BATTLE.

**Sub-line** (`ZADisp` 14u, tracking 3.5u, white 50%) by `adv.index` state (21 §4.3):

| `adv.index` state | Sub-line |
|---|---|
| no slot | NEW JOURNEY |
| `ok` | CONTINUE ★3 4H 12M |
| `damaged` | JOURNEY NEEDS ATTENTION (opens Journeys) |
| `newer` | RELOAD TO UPDATE |

`ZA_DESC.Adventure` = "Explore the region, catch Pokemon and earn badges." It is added with `Object.assign` in the adventure banner section (VISUAL-PLAN §3.4 rule 5; 16 §16).

**Navigation** (`MenuScene.update`). This extends visual-front §4d.2: `st.row` (2-4) remembers the last tile, and `st.mid` **new** (0-1) remembers the last middle card. So Right then Left, or Left then Right, returns to where you were:

| From | Left | Right | Up | Down |
|---|---|---|---|---|
| 6 ADVENTURE | — | `st.mid` (0 at first) | — | — |
| 0 BATTLE | 6 | `st.row` (2 at first) | — | 1 |
| 1 ONLINE | 6 | `st.row` | 0 | — |
| 2 Profile | 0 | — | `qb` when shown | 3 |
| 3 Team Builder | `st.mid` | — | 2 | 4 |
| 4 Settings | 1 | — | 3 | — |
| 5 Quick battle | 0 | — | — | 2 |

Confirm, Back and the exit run through `zaMenuGo`, as in visual-front §4d.2. The cursor (`zaCursor`, 45u) has two forms:
- On the hero card it points down from the top: tip (328, 192).
- The stacked cards and the tiles take the side cursor: tip (x + 12, centre y), pointing right. A top cursor on ONLINE would sit over BATTLE's titles. Quick battle keeps (1114, 135.5).

**Layout code that goes away.** `MenuScene.layout` stays deleted (F.P1). `hint()` at `public/ui/za-theme.js` L303 checks `typeof MenuScene.layout === 'function'` to push the description below the old scaled card. With the layout deleted, the check never fires, and F.P1's draw calls `zaDesc` at y 754 itself.

**Compact** (`zaC()`, phones): `zaMenuCompact` lists ADVENTURE as the first card row, above BATTLE and ONLINE. Indices and actions are the same.

**Sign-off.** This geometry changes two parts of VISUAL-PLAN. It changes §1.1's "Columns, Link Play" row. It also changes §4.2's main-menu checks: card sizes, tile x, and "Down on a card does nothing", since Down on BATTLE now moves to ONLINE. The layout goes into VISUAL-PLAN as an F follow-up and is signed off there before 02 §14 item 16 is built.

### 7.2 Relations to the other modes

| Mode | Relation |
|---|---|
| Battle vs CPU | Rules untouched. Beaten leaders, Elite Four and champion join the Opponent list as rematch trainers with post-game teams (the adventure module appends them to `TRAINERS` at boot from the save's unlocks); cleared gym arenas become selectable. |
| Team Builder | A separate sandbox. "Copy party to Team Builder" (pause → Party) writes a snapshot team; never the reverse, so no edited Pokemon can enter a save. |
| Online | An adventure party enters public Online only as a Team Builder snapshot, under normal team rules, with no "verified adventure party" flag (22 L13). Link (v1, built last, 22 L4) trades Pokemon and gifts between two saves. It also runs friendly battles with no EXP, money, friendship or HP consequence (22 L7). Trades and gifts are the only online results that touch a save. Walk together (≤ 4 players, presence only, no host migration) is post-game (22 L4, L9). |
| Profile | One identity: Profile owns the name and the customiser look. A new adventure copies the name into the save (the original-trainer name on every catch, fixed per slot); the look is read live. The customiser replaces today's `TrainerScene` picker. |
| Settings | The pause menu reuses `settingsItems()` (`ui.js` already shares those rows "with the Adventure pause menu") and adds run hold/toggle, minimap rotation and day length (24, 48 or 72 min). |

### 7.3 Data shapes

```ts
// STORE 'adv.index': a small summary read by the main-menu card (< 2 KB). STORE adds the 'pokearena3d.' prefix.
// 21 §4.3 extends it: backend, and per slot state, gen, kind, jid, party, dex, champ and unlocks.
interface AdvIndex { v: 1; last: number; slots: (AdvSlotSummary | null)[] }   // 3 slots
interface AdvSlotSummary { name: string; badges: number; playSec: number; lead: string; place: string; savedAt: string; build: string }

// One adventure, at most 256 KB of JSON (a worst-case v1 body is 141 KB, 21 §2.5). Slots live in IndexedDB
// 'pokearena3d-adv', never in STORE: there are no 'adv.slot0-2' keys (02 A11, 21 D1).
// A .sav export is the same JSON sealed by a port of ADVS.seal (AES-GCM, magic line 'PA3D-ADV1'), wrapping { file, fv, save } (21 D12).
// 21 §2.1 owns the full schema: it adds cv, jid, seed, sessions, nextUid and look; 22 adds link?.
interface AdvSaveV1 {
  v: 1; build: string; region: string;              // RegionDef.id: 'cirra' (03 G1)
  name: string; made: string; playSec: number;       // name = original trainer of every catch
  money: number; badges: string[];                   // gym ids, in the order won
  clock: { day: number; hour: number };              // game time; one game day = 24 real minutes by default
  pos: { zone: string; x: number; y: number; z: number; yaw: number };   // metres, zone-local
  lastHeal: string;                                  // Centre zone id, where a blackout sends you
  party: AdvMon[]; boxes: (AdvMon | null)[][];       // party 0-6 (0 only before the partner, 04 S04); boxes of 30 slots, nulls keep the layout
  bag: Record<string, number>;
  dex: { seen: string[]; caught: string[] };
  flags: Record<string, number | string | boolean>;  // story and world state
  beat: Record<string, number>;                      // trainer id -> game day beaten (rematch timing)
  skills: Record<string, true>;                      // field skills learned from teachers
  unlocks: { cpu: string[]; arenas: string[] };      // additions to Battle vs CPU
}
interface AdvMon {
  species: string; nickname?: string; level: number; exp: number;
  nature: string; ability: string; item: string;
  moves: string[];                  // 1-4, only moves legalMoves() allows (banned moves excluded)
  hp: number;                       // in the sim's HP units (makeMon maxHp); 0 = fainted
  status: '' | 'par' | 'brn' | 'psn';   // sleep and freeze end with the fight, as in the 2D save
  friend: number; ot: string; ball: string; met: { zone: string; day: number; level: number };
}
```

A Team Builder snapshot uses the existing team shape `{ name, mons: [{ species, level, moves, ability, item, nature }] }` with one extra field, `from: { adv: slot, at: isoDate }`. The current code ignores it.

Each tier's contents are written down in a manifest so a check can verify them. The slice zones are 03 §9's: D01 has two floors.

```json
// src/data/adventure/tiers.json (new): checked by tools/adv-tier-check.mjs (new)
{ "slice": { "zones": ["t01", "r01", "r02", "d01a", "d01b", "g01"], "minSpecies": 20, "gradeAWeight": 0.7, "trainers": 12, "npcs": 15, "items": 12, "budgetMB": 40 },
  "v1":    { "gyms": 8, "league": true, "minSpecies": 150, "gradeAWeight": 0.5, "budgetMB": 150 },
  "post":  { "budgetMB": 210 } }
```

24 §14 adds per-line caps beside `budgetMB`: music 12 and kits 13 in the slice, 35 and 37 in v1.

## 8. Tone, art direction and audio direction

**Tone.** Bright, warm and a little wry. The region is lived in and working: farms, mines, ports. In v1 the threat is a believable faction with local aims, not the end of the world. Fights are loud and fast; the overworld is calm. Text is short: at most 2 lines per box and 4 boxes per NPC, with no mainline catchphrases.

**Art direction.**
- **Pipeline:** the same as battles: `toonifyCharacter()` cel shading, `toonOutlinePass` ink outlines (0.0036), bloom 0.45, saturation 1.1, `NeutralToneMapping`, fog per zone, a sky dome per biome (`skyDome()` in kit.ts).
- **Scale:** the battle's compressed size scale carries into the world unchanged (Pikachu 1.05 m, Charizard 2.3 m, the trainer at `TRAINER_SCALE` 1.4, about 2.2 m), so fights need no rescaling. Buildings are sized to that trainer (3.2 m doors, 4 m storeys): slightly chunky and toy-like.
- **Kits:** the procedural kit in `src/battle/arenas/kit.ts` (terrain masks, grass, pools, cover with fade and hit-flash); CC0 packs from Quaternius, KayKit, Kenney and Poly Pizza (already credited in `public/CREDITS.txt`); the generic LGPE props in `public/arena/` (trees, boulder, flowers, sign, encounter grass). At most 2 source packs per zone plus the shared nature set.
- **Readability:** wild silhouettes read at 30 m; tall grass 0.7-0.9 m; paths lighter than their edges; a 6-colour palette and sky preset per biome; lighting per time block.
- **Weather:** the 8 world weathers (clear, cloudy, rain, storm, snow, sandstorm, fog, harsh sun; 03 §1, 19 §3.1) map onto the sim's 5 values as 02 §6.1 and 19 §3.3 do:

  | World weather | Sim value |
  |---|---|
  | rain, storm | `rain` |
  | snow | `snow` |
  | sandstorm | `sand` |
  | harsh sun | `sun` |
  | clear, cloudy, fog | `''` |

  The sim knows only `''`, `sun`, `rain`, `sand` and `snow` (`setWeather` / `effWeather` in `public/sim/battle.js`). Its `B.field.hail` flag is set only by the move Hail, so world snow never chips. `src/battle/fx/weather.ts`'s `WMODE` draws rain, snow, hail, sand and sun.
- **Buildings** are original designs. Centres and Marts share a sign-colour language but copy no mainline building.
- **Don't:** photoreal textures; mainline buildings or the Kanto map rips; art packs whose styles clash in one view.

**Audio direction.**
- **Music:** a theme per zone with 1.2 s cross-fades (a port of the 2D `ADVM.to()` / `tick()`). Battle music fades in with no stinger screen; a victory fanfare plays, then the zone theme returns.
  - Candidate source: the 30 tracks with no mainline title in `../PokeSolo/MUSIC` ("Town! …", "Route! …", "Battle! …"; 24 §11.1), if the owner confirms they are original or cleared. The mainline rips in that folder are excluded.
  - Fallback: CC0 or CC-BY music.
  - Format: Ogg Vorbis at ~96 kbps, ≤ 1.6 MB per track.
- **Ambience:** biome loops and weather beds 12 dB under the music. `../PokeSolo/AMBIENCE` has Clear, Rain, Storm and Wind loops (source to confirm).
- **Pokemon:** wild Pokemon within 25 m play their cries from `assets/cry/<id>.mp3`, panned by `AUDIO.panFor`. Battle sound effects are unchanged. Battle vs CPU's mainline music stays in Battle vs CPU.

## 9. What changes in existing code

| File | Change | Why |
|---|---|---|
| `public/ui/za-theme.js` | F's `MenuScene` override (visual-front §4d), extended in place: ADVENTURE as `items[6]` with `id: 'adventure'`, a hidden placeholder at `items[5]` when no setup is saved, and §7.1's `ZA_MENU`, card art and `st.row` / `st.mid` navigation. `zaCountdown()` returns on `B.adv`. The BattleScene wrapper's CHOOSE-NEXT and PAUSED overlays are reused as globals (02 §14 item 16, on K2's carve). The adventure banner section before K2's `SEAMS` (16 §16) holds `Object.assign(ZA_DESC, { Adventure: … })` and `ph-map-trifold` in `ZI.preload`. `map-trifold` joins the Phosphor list in `tools/src/icons-src/build-icons.mjs`: it is in `@phosphor-icons/core` but not yet in `public/assets/ui/icons/`. Adventure headers pass their glyph to `zaHeader` instead of adding a `ZA_HEAD` entry (16 §16). | `ui.js` is generated; the theme already owns the menu, and VISUAL-PLAN §3.4 allows one override per global. The importer's "no adventure" patch keeps dropping the 2D item. |
| `src/adventure/ui/*` (**new**, TS) | Every adventure screen is a TS overlay that draws only through za-theme globals via `src/adventure/ui/za.ts` (02 A2, 16 U1). That covers pause, party, bag, box, dex, map, dialogue, shop and Journeys. There is no classic `public/ui/adventure.js` and no `index.html` edit. `src/adventure/` is a dynamic-import chunk, and `public/adv/*.js` is injected on first entry (02 A10). | HMR swaps a screen without dropping the running world; one typed owner of save state; a za-theme restyle still reaches every screen (02 A2). |
| `src/main.ts` | `import './adventure/stub'` before `window.BOOT!()`: it registers `window.AdventureScene` with no heavy imports (02 A1, §14 item 15). | `core.js frame()` stays the only loop. |
| `src/r3d.ts` | Add `R3D.adventure` (`open(slot \| 'new')`, `close`, `ready`, `preUpdate`, `toScreen`) and `R3D.avatar()`. `window.PRE_UPDATE` becomes one chain (02 §3, §14 item 14): `pollLook()` once, `focus.mask()`, `battle.preUpdate` (a no-op unless a fight was drawn in the last 2 frames), `adventure?.preUpdate`, then `Input.syncLock()`. | A field fight needs the adventure and the battle updates in the same frame. |
| `src/adventure/*` (**new**, TS) | Zone streaming, avatar controller, partner follower, spawner, encounter → battle bridge (`cutBox`, `window.ADVB`, `FieldBattle`), NPC and trainer actors, save store (IndexedDB, 21). | World-bound code. |
| `src/game/coords.ts` | `setArenaOrigin(ar, at)` stores a world offset, the box centre (02 A5, §5.2). | TSL in `kit.ts`, `props.ts` and `wind.ts` samples `positionWorld`, so a floating origin would slide terrain masks, noise and wind. |
| `src/battle/battle3d.ts` | (1) `BattleStage`, `setStage()`, `releaseArenaStage()`, `prefetchArena()`: field fights render in the overworld scene; gym and League fights keep the arena stage (02 §5.1, §6.3). (2) `attach()` sets the origin and honours `worldTrainers`, so the adventure supplies its own trainer actors. (3) Warm-up moves to `src/engine/warm.ts`, run once per zone, never per fight (02 §5.4). (4) Camera hand-over with `TPSCamera.cine()` (02 §5.2). (5) The bracket arcs in `overlay()` move to `drawLockBrackets()` (08 §8.4, §12). | One scene, camera and post chain for the whole adventure. |
| `src/engine/toon.ts` | Per-object toon uniforms (`uniform().onObjectUpdate`), so shared bodies flash and fade alone and adoption creates no material (09 B9, on perf-audit P3). | No node builds at fight start (P2's stall ≤ 100 ms). |
| `src/engine/models.ts`, `src/world/props.ts`, `src/battle/arenas/kit.ts` | perf-audit P2, P3, P5, P6, P11 and P12 (23 §13): the sky after the opaques, shared node graphs and textures, parallel loads, precomputed body data and cached prop packs. Also `spawnModel(id, { shared })` and `releaseSpecies()` (02 §14 item 7). | Slice prerequisites (§6.2). |
| `src/battle/trainer.ts` | `TrainerReactions` over any rig with `play` / `busy` / `update`; `TrainerView(side, world, spawn)` so the arena stage can show customiser avatars (02 §14 item 10). | Customiser bodies and NPC presets get the same reactions. |
| `src/battle/mon.ts` + **new** `src/battle/gait.ts` | The procedural walk layer moves out of `MonView.update` into `gait.ts`, usable without a sim `Side`. `MonView` gains `adopt(i, model)` and `release(i)` (02 §14 item 8). | Wild Pokemon animate outside fights, and fights adopt their bodies. |
| `tools/import-sim.mjs` + **new** `tools/sim-adventure.mjs` | `ADVENTURE_PATCHES`, pushed before `DAMAGE_PATCHES`: `adventure sidestep side`, `adventure cpu mask` and `adventure cpu los`. Each is inert unless `B.arena.world` is set or a new argument is passed (09 B2, §10.1). No change to damage, cooldowns or `TUNE`. Blocking needs no patch: field arenas set `world: true`, and the sim's existing `clampToArena` / `shotWall` hooks call `window.ADVB.clamp` / `shotHit` over the box's cell mask (02 A4). | CPUs route around houses and water and lose sight through walls; the rules stay the sim's. |
| **new** `tools/import-adv.mjs` | Copies the 2D pure-rule files into `public/adv/` with named patches (02 §14 item 17). The files are `../COMMS/PokeArena/src/adv-party.js`, `adv-follower.js`, `data/adv/pokedata.js`, `temperament.js` and the crypto half of `src/adv-save.js`. | The `import-sim` / `import-ui` pattern: one source of truth for EXP, catching, items, moods and the `.sav` seal. |
| **new** `tools/adv-import-region.mjs` | Only if the owner picks Kenora: `kenora.csv` → the same `RegionDef` and tables as 03 §7, game data only (03 §11). | Condition (b), section 5. |
| `.gitignore` | Whitelist the new path-free tools; tools with local paths stay private. | Existing privacy rule. |
| `public/sim/battle.js`, `public/ui/{core,ui,online,world3d}.js`, `index.html` | No hand edits. | Generated, or unchanged by design (02 A10). |

## 10. Success criteria: what "done" means

**Vertical Slice is done when all hold** (after the prerequisites in §6.2):
1. A new tester plays new game → badge 1 in 60-90 min; pad-only and keyboard-and-mouse-only runs both work.
2. Wild and route fights start in place (no scene change, no loading screen); start stall ≤ 100 ms at the 95th percentile over 50 starts.
3. Median ≥ 55 fps at 1536 × 864 in overworld and fights; in a 20-minute run `autoScale` never stays below 0.8 for > 5 s. 29 §11's bench also holds frame p95 ≤ 16.7 ms on the high tier (23 §3).
4. Save → reload restores party, box, bag, flags and position exactly (automated, a port of `../COMMS/PokeArena/tools/adv-check.mjs`); `.sav` round-trips and a tampered file is rejected.
5. `tools/sim-check.mjs`, `terrain-check.mjs`, `balance-check.mjs` pass; `TUNE.DMG_SCALE` is 0.5; a manual regression pass shows Battle vs CPU, Online and Team Builder unchanged.
6. `tools/adv-tier-check.mjs` passes the slice manifest (counts, Grade A share, budgets).
7. The adventure adds ≤ 40 MB; the site stays ≤ 920 MB.
8. Avatar and NPC clips pass the customiser's clipping check (no arm through the body in idle, walk, run, throw, command, cheer).
9. A review checklist finds no mainline place, character or music.

**Region v1 is done when all hold:**
- All 8 gyms are beatable in any order after G01; the League is beatable and the credits roll.
- The main path takes 15-20 h on a first run, with wild levels never more than 4 from the badge band's top at any badge count.
- ≥ 150 catchable species each appear in a zone table.
- Slice saves migrate.
- Link, built last, passes `tools/link-check.mjs` (22 §11, checks 1-4).
- The adventure is ≤ 150 MB.
- A 2-hour soak has no crash and < 15% memory growth: zone unloading frees GPU resources, as the arena-swap leak fix (951629bc) does.
- All slice criteria still hold.

**Post-game is done** feature by feature. For example, Walk together passes a port of `../COMMS/PokeArena/tools/adv-net-check.mjs` at 4 clients (22 §11, check 5):
- exactly one grant when two players claim the same group;
- every guest solo within 6.5 s of a host drop, with no wild body popping;
- ≤ 6 KB/s download per guest and ≤ 24 KB/s host upload.

## Assumptions

1. **The customiser** (`docs/customiser/`) lands its Phase 0 rig (README steps 0.2-0.4) before slice content work starts (§6.2). Before the slice is done it delivers a skinned human on one shared skeleton at battle scale (`TRAINER_SCALE` 1.4), with idle, walk, run, throw, command and cheer clips plus the adventure extras hop-aside, interact, talk, flinch and sad. It also pulls `mergeAvatar()` forward from Phase 2 (12 N1).
2. **The 2D adventure's rules and data** (`ADVP`, `ADVW`, `ADVS`, `pokedata.js`, `temperament.js`) are owner-approved designs that may be ported.
3. **The sim** stays imported from `../COMMS/PokeArena/src/battle.js` through patch lists; adventure changes go into one new list.
4. **Platform:** desktop Chrome or Edge with WebGPU. The WebGL 2 fallback works but is not the performance target.
5. **Storage:** slots live in IndexedDB under the origin's larger quota (21 D1, §3.1). The adventure keeps ≤ 1 MB in localStorage, inside the ~5 MB github.io quota shared with the owner's other Pages sites. That covers `adv.index`, per-slot mirrors of ≤ 40 KB, or fallback cells of ≤ 128 KB per value when IndexedDB fails.
6. **Models:** the 112 Grade A Scarlet/Violet rips (90 Gen 1) stay in the roster. If Kenora is imported, its 3 species with no model are swapped out, or added if models appear.
7. **Performance work:** perf-audit P2, P3, P5, P6, P11 and P12 land before the slice (23 assumption 6; 09 B9 depends on P3).

## Open questions

1. **Region:** Cirra (03) is the working region. Keep it, or import Kenora onto the same data through 03 §11? If Kenora, may any of its lore text be public?
2. **Slice dungeon D01:** closed. D01 is 03's Ringbarrow, a barrow under the Old Ring on Shepherd's Spur (03 §4.3).
3. **Music and ambience:** are the 30 tracks with no mainline title in `../PokeSolo/MUSIC` (24 §11.1) original or cleared for a public site? Are the 4 ambience loops?
4. **Travel:** the 2D rule says "nothing teleports". Does it still hold in 3D v1, where the bike is the fastest way to get around, or should fast travel between visited Centres be allowed?
5. **Catching:** two choices (10 Q1 asks the same):
   - aimed throws by default, with the 2D auto-throw kept as the Assisted throws setting (10 C1);
   - sneak throws in v1, behind `opt.sneak` in the slice (10 C9).
6. **Day length:** keep 24 real minutes per game day (the 2D value), or default to 48?
7. **Saves:** local autosave plus `.sav` export (recommended), or the 2D game's first rule, manual `.sav` files only?
8. **Starter:** open choice of any first-stage, non-legendary species (the Kenora rule), or a curated set of 3-9 whose moves and animation have been checked?
9. **Battle vs CPU:** may beaten leaders and cleared gym arenas be added to it?
10. **Online:** is the Team Builder snapshot enough, or should lobbies show a "verified adventure party" flag? (22 L13 proposes no flag, because nothing is verifiable without a server.)
11. **Phone:** is phone play required for v1, or can it come after?
12. **Animation grade vs the region's own tables:** moved to 08 §4.1, which answers it. The slice tables use Grade A species of the same niche, and every one reaches ≥ 91 % Grade A (08 §4.4). The Kenora figures matter only if Kenora is imported (condition c): Goldacre, Route 7 and Route 8 list 18 species at 10.8 % Grade A.
