# Adventure mode, section 26: Side quests and post-game

Section 26 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the side-quest framework, 30 side quests, collectibles, Pokédex rewards, the post-game (battle facility, legendary encounters, rematches), daily activities and feats. "01" to "22" cite those sections. Short ids (T04, D03) are 03's `MapDef` ids; lower-case ids (`t04`, `d03roof`) are zones. **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| Q1 | Model | 14's `QuestDef`, state derived from flags; one progress flag `sq.<nn>` per quest (0 untouched, 1-8 stage, 9 done) | 14 E3-E4; fits 14 §7's key budget |
| Q2 | Count | 20 v1 errands (`kind: 'errand'`), 10 post-game quests (`kind: 'post'`) | Answers 14 Q6 |
| Q3 | Shape | Each quest ends in a real-time verb: a fight with a target, a conditional catch, a timed course or a legendary fight; at most 1 in 5 is find-or-deliver only | The action combat is the point (01 §4) |
| Q4 | Rewards | 15's catalogue, mostly held items 15 leaves as finds, plus titles and functional unlocks; never over 1,000 money | Builds change; 15 §5.4's curve holds |
| Q5 | Collectibles | v1: 40 Waystones, 24 Log pages. Post-game: 9 stake bundles, 8 Wendholm relics, 12 trig points | Lore that needs 17's abilities |
| Q6 | Dex | Warden naturalist **Imogen Leat** (T02) pays 9 tiers; the last is the **Glint Lens** (+2 shiny rolls) | 10 §4.3 already keys captures off the caught count |
| Q7 | Facility | **Lanternfair Corn Exchange**: Open, Long and Clock rings, flat Lv 50 copies, currency **Tallies** | "Battle Hall" (03, 11, 15) is a mainline facility name and "BP" a mainline currency |
| Q8 | Facility arenas | 5 Battle vs CPU layouts (`grove`, `shore`, `crater`, `pass`, `plaza`), 05's 8 keeper's grounds and 4 courts: 17 | `victory`, `plant` and `tower` call `buildLgpe()`, which loads Let's Go map rips (`public/world/maps/*.glb`) that 03 §9 bans |
| Q9 | Legendaries | Moltres (D06c), Marshadow (D03 roof), Necrozma (D09), Melmetal (T06, poured from the claim stakes): one bird, four unrelated local rites, no elemental trio; the rows go to 08 §10.4 (§10) | Kanto's three birds in fire, storm and ice lairs is a mainline set piece, so Zapdos and Articuno go. Moltres grows out of 03 §1's Cauldron and Melmetal out of 04's stakes; the two replacements are non-Kanto Grade A species with SV's full clip set, so all 4 are Grade A (Articuno was B) |
| Q10 | Daily | Pure functions of `(save.seed, clock.day)`: Warden Requests, a Gathering, the Exchange Card, Fair Day. No streak counters | 15 §4.3's and 19 T5's pattern; skipping days costs nothing (P5) |
| Q11 | Feats | 41 feats over flags and `stat.*` counters fed by 02's bus and the sim's juice ring `B.jx`; titles and 4 items | They read events the sim already emits |
| Q12 | P1 | No `TUNE`, HP, damage or cooldown writes. Levers: level copies, weather, terrain, arena, team rules, CPU tier | 01 P1 |

## 1. What it plugs into

- **Sim** (`public/sim/battle.js`, unchanged): `startBattle(cfg)` L206, `makeMon()` L123, `tryMega()` L601, `remaining()` L654, `side.hits` / `side.dealt` L1251, `B.time` L1447, `AI_TIERS` L2130, and the juice ring `juice()` L267. Its entries: `hit` (`by`, `ko`, `ch` = charged, `eff`, `tick`; L1276), `dodge` (`side` = the dodger, `age`; L269), `clashWin` (`by`; L1876).
- **Arenas:** `src/data/arenas.json` (8 rows), `buildArena()` (`src/battle/arena.ts` L20), `buildLgpe()` (`src/battle/arenas/lgpe.ts`).
- **Designs:** 04, 05, 08, 12, 14, 15, 16, 17, 19 and 21, cited where used.

## 2. Framework

### 2.1 Data

```ts
// Quests stay 14 §6 QuestDefs (src/data/adventure/quests.json). Side metadata: src/data/adventure/side.json (new, ≈ 14 KB)
interface SideMeta {
  id: string; tier: 'v1' | 'post'; step: number;        // step: 03 §3.2; 9 = post-game
  verbs: ('fight' | 'wild' | 'catch' | 'show' | 'course' | 'find' | 'deliver' | 'static')[];
  minutes: [number, number]; boxes: number;             // ≤ 15 min, ≤ 12 boxes (post-game 16)
  course?: { start: string; end: string; par: number; checkpoints: string[] };   // spots; par in s
  catch?: { zones: string[]; need: number; when?: Expr; distinct?: boolean };
  show?: Expr; window?: [from: number, to: number];      // game hours, ≥ 3 h (19 §5)
  extras?: FlagDef[];                                    // its sq.<nn>.* keys
}
```

Flag families (14 §3.1; `FlagDef.of` gains their names): `sq.<nn>` (num 0-9) with extras `.best` (0.1 s), `.t0` (start game minute), `.sp` (species list) and `.n`; collectibles `ws.*`, `lp.*`, `stk.*`, `rel.*`, `tp.*`; `dx.claimed` (§5); `xc.*` (§6.2); `ft.<id>` (game day earned, §8); `stat.<k>` (§8); day-scope `day.rq.<i>` and `day.fair.<i>` (§7). About 260 keys, ≤ 6 KB of `save.flags` (21 §2.5 allows 16 KB); the save schema does not change.

### 2.2 Verbs

| Verb | Runs on | Done when |
|---|---|---|
| fight | `battle` + an `AdvTrainerDef` via `teamFor()` (12 §3.3) | `last.battle=='win'` (+ an optional `last.*` target) |
| wild | `summon` + `wild` with a `BossDef`; mates pile on (02 §6.2) | win or caught |
| catch | a global `{ on: 'catch' }` trigger filtered by `SideMeta.catch` | count reaches `need` |
| show | a talk trigger with the `show` expression | true at talk time |
| course | op `watch` (**new**) between `enter` triggers; 05's checkpoint shape | time ≤ par |
| find, deliver | `uses` (`take`, `read`), 15's `PickupDef`, `take` | flags, bag count |
| static | `wild` with a catchable `BossDef`; 08 §10.4's record | caught or KO'd |

New expression keys (14 §3.3): `party.<species>`, `party.type.<t>` (counts in the party) and `party.friend` (the highest friendship). After a `battle` or `wild`, the thread also holds `last.secs` (`B.time`), `last.taken` (percent of side 0's summed max HP lost), `last.dodges` and `last.clash` (clash wins), counted from `B.jx` by 02's `battle/watch.ts`.

### 2.3 Authoring rules (`tools/adv-check.mjs`, side pass)

1. A giver stands within 60 m of a heal point or on a main path; its first 2 boxes say what and where.
2. At most 3 stages, 12 boxes (post-game 16) and 15 minutes with 05 §2.6's expected party.
3. `avail` reads badges and story flags only. `hour`, `wx` and `phase` appear only in stage tests, in windows of ≥ 3 game hours that Rest (19 T10) reaches.
4. v1 fights scale through `teamFor()`; post-game fights are fixed at 60-70 (12 §3.2).
5. A reward shares a segment with `set sq.<nn> 9` (14 E5, S5); 14's pre-check refuses a full bag or box first.
6. Nothing touches the main path, and nothing fails for good: missed windows and late deliveries reset the stage.
7. No quest takes a Pokémon away, so 22's trade rules stay simple.
8. Givers are generic presets unless a cast member is named; all names pass 04 §7's scan.

## 3. The quests

### 3.1 v1 errands

Pars are placeholders until 05 §7's course bot runs (par = bot time × 1.15).

| Id · title | Map · giver | Avail | Steps | Reward | Flags |
|---|---|---|---|---|---|
| SQ01 Keeper's Trials | G01-G08 · each Ring Steward | `badge.<gym>` | Run the trial course (foyer line to keeper's door) under par: G01 45 s, G02 75, G03 70, G04 50, G05 70, G06 65, G07 55, G08 70; knocks respawn, the clock runs on | `ringshard` per seal; all 8: Heavy-Duty Boots, title Course Walker | `sq.tr.<gym>` best |
| SQ02 Mill-Pond Four | T01 · mill-pond angler | `skill.fish && gate.g1` | Catch 4 different Water-types in `t01` or `r01` | `rarecandy` 1, `netball` 5 | `sq.02`, `.sp` |
| SQ03 Clamp Light | R05 charcoal camp · burner | `gate.g1` | Show a Fire-type (`party.type.fire>=1`); it lights the clamp (scene) | TM22 Sunny Day (11 §3.4's reward source) | `sq.03` |
| SQ04 Float Glass | T02 quay · Nell | `badge.g02 && cl.c02==2` | Bring 6 Lantern Glass (6 new hidden pickups on R03, R04a and the quays) between 18:00 and 02:00; the float plays (`clock 20:30` under the cut if earlier) | Light Clay, `lanterntoffee` 3; your lantern joins the nightly float | `sq.04` |
| SQ05 Spire Steps | D03 f1 · Stargazer | `b2.done` | f1 → roof by the open arcades in ≤ 120 s, past 3 `gust` hazards a floor (05 §1.2: 4 m/s push, 1 s hiss) | Twisted Spoon | `sq.05.best` |
| SQ06 Sawpit Pests | T03 · woodwright | `cl.c03==2` | `wild` fight at the sawpit: 3 Pinsir pile on (`noFlee`) | Big Root; +800 if one is caught | `sq.06` |
| SQ07 Unaware | R06 heron hide · hide warden | `badges>=2` | Catch 3 Pokémon in `r06a` / `r06b` while UNAWARE (10's state at the hit) | Poison Barb, `duskball` 3 | `sq.07` |
| SQ08 Net-Loft Thieves | T04 · net-mender | `badges>=3` | 18:00-06:00: `wild` fight against 4 Wimpod at the drying racks | Shell Bell; her Scald lesson (11 §3.5) becomes free | `sq.08` |
| SQ09 The Dark Light | T04 breakwater · lightkeeper | `skill.surf` | Surf to the S01 wreck, beat the Deckhand tag pair on it (09 §3.2), `take` the lens, bring it back | Damp Rock; 19 §5's breakwater light now needs `sq.09==9` | `sq.09` |
| SQ10 Reef Census | I01 smokehouse · smoker | `skill.surf` | Catch 3 different species while surfing S01 or S02 | `bigpearl`, `diveball` 5 | `sq.10`, `.sp` |
| SQ11 The Waystones | I01 · ring-scholar | `gate.g1` | Read Waystones; report at 10, 20, 30 and 40 (§4.1) | §4.1 | `ws.*`, `sq.11` |
| SQ12 Quarry Ascent | D04 pit floor · Gethin | `skill.climb` | Pit floor → rim (36 m) by 4 climb faces and 3 benches in ≤ 90 s | Power Herb | `sq.12.best` |
| SQ13 Fell Post | R07 Warden hut · runner | `badges>=4` | Deliver 3 dispatch tubes (R08 tarn bothy, T06 promenade Warden, T05 Great Cairn) within 12 game hours; stale tubes are reissued next day | Air Balloon, `hyperpotion` 2 | `sq.13`, `.t0`, `.n` (bits) |
| SQ14 Turbine Ghosts | D05 gallery · Millwright foreman | `b3.done` | `wild` fight: 3 Porygon in the governor gallery (the box shrinks to fit, 01 §6.7) | Terrain Extender | `sq.14` |
| SQ15 Spill Race | D05 Spillway · Juno | `b3.done && skill.surf` | Surf 17's spill race, top terrace to plunge pool, under Juno's 38 s | Eviolite | `sq.15.best` |
| SQ16 Pine Ladder | R10a · Snowshoer captain | `badges>=6` | 4 Snowshoers back to back with no heal between; each is `mayLose`, and a loss restarts the ladder | White Herb 2, `maxpotion` 1 | `sq.16` |
| SQ17 Warm Welcome | T07 bathhouse · attendant | `cl.c07==2` | Show a Pokémon at friendship ≥ 160 (`party.friend>=160`) | Soothe Bell | `sq.17` |
| SQ18 Dust Devils | R12 · Canyoneer captain | `badges>=3` | 3 wild wins in R12 during a sandstorm (the board forecasts it); after 3 game days with none, any 5 R12 wild wins | Black Glasses | `sq.18`, `.t0` |
| SQ19 Arch Rings | R12 Needle Arch · Wystan | `badges>=3` | Wystan's 6-ring kite course (17): ≤ 60 s gives `k_kite` if you lack it; ≤ 45 s is gold | Sharp Beak at gold | `sq.19.best` |
| SQ20 Sherd Bowl | T08 Kiln Shop · potter | `badges>=3` | Bring 6 Kiln Sherds (15: R12, Kilnridge outskirts); return 19:00-02:00 for the firing (scene) | Flame Orb, `kilntea` 5 | `sq.20` |

Coverage: all 8 towns (SQ01's gyms), I01, 11 routes or sea routes and 3 dungeons. Verbs: 6 courses (SQ01, 05, 12, 13, 15, 19), 6 fights, 3 catches, 2 shows, 3 find-or-deliver.

### 3.2 Post-game quests

| Id · title | Map · giver | Avail | Steps | Reward | Flags |
|---|---|---|---|---|---|
| SQ21 The Long Coal | T08 · Ines | `pg.tale` | Carry the Long Coal (`k_coal`), from the kiln Kilnridge never lets go out, to the D06c end chamber (by S03 or d06b); set it in the basalt ring: Moltres (§6.1) | Encounter | `sq.21` |
| SQ22 The Tenth Mark | D03 roof · Odile | `champ` | Read the Ring of Winds dial with Odile: its unlabelled tenth mark sits south of the dial's centre pin, inside the ring of bearings, where the sun's shadow never falls. It marks where the pin's shadow lands when the storm lamp on the north parapet (**new** prop, unlit since the tower emptied) burns. Light it between 20:00 and 04:00 and stand on the mark; when you step off, the shadow stays: Marshadow (§6.1) | Encounter; the lamp burns every night after (flag prop) | `sq.22` (1 read, 2 lit) |
| SQ23 First Block | T07 ice-cutters' sheds · Sigrun | `pg.tale` | Cut the season's First Block (`k_block`); carry it up R15 (`ride.snow`) to D09 and set it in the cutters' window in the black tarn ice between 10:00 and 16:00. The daylight it lets down reaches the Tarn Star: Necrozma (§6.1) | Encounter; the tarn ice clears from black to blue (flag prop) | `sq.23` (1 cut, 2 set) |
| SQ24 Stake-Iron | T06 Crucible · Ottilie | `champ` | Bring the 9 stake bundles (§4.3); Ottilie pours them, and the iron walks: Melmetal | Encounter | `stk.*`, `sq.24` |
| SQ25 Old Wendholm | T06 dam crest · Silas | `pg.fire` | Fish the reservoir's 8 marked lanes, one relic each (§4.4); Silas rings the Wendholm bell from the crest (scene) | `cometshard`; title Friend of Wendholm; Silas's daily rematch | `rel.*`, `sq.25` |
| SQ26 Ring Blend | T02 tea stall · Breck | `champ` | Bring a Mill Loaf, an Energy Root, a Spring Water and a Kiln Tea (15 §1.2) | `lanterntoffee` 5; Breck's daily rematch | `sq.26` |
| SQ27 Founding Words | D08b · Clemency | `my.full` | 9 Ring Words call-and-response `ask`s, then Clemency at the Founding Ring (Elite rematch team, ace 68, Misty Terrain) | Fairy Feather; title Ring-Speaker | `sq.27` |
| SQ28 Survey of Cirra | T02 Warden post · Odile | `skill.fly` | Stand on 12 trig points (§4.5); report | The pause map's Survey layer (§9); `starpiece` 2; title Surveyor | `tp.*`, `sq.28` |
| SQ29 Cadet's Exam | R01 gatehouse · Wynn | `wynn.rung` | After accepting, beat or catch 4 named elders (08 §10.2) | Rocky Helmet; Wynn's daily rematch (`wynn_pg`) | `sq.29`, `.n` |
| SQ30 Thirty Years | T06 hammer hall · Pask | `champ` | 3 Millwrights back to back (`mayLose`), then Pask (`pask_pg`, ace 66) | Toxic Orb; Pask's daily rematch | `sq.30` |

### 3.3 Example: SQ08

```jsonc
// src/data/adventure/triggers.json:
// { "id": "sq08", "zone": "t04", "on": "talk", "npc": "t04.netmender", "when": "badges>=3 && sq.08<9", "script": "sq08", "prio": 5 }
// public/adventure/scripts/side/sq08.jsonc
{ "id": "sq08", "mode": "talk", "zone": "t04", "cast": ["t04.netmender"], "ops": [
  ["if", "sq.08>=1", "ready"],
  ["say", "self", "sq08.a"], ["say", "self", "sq08.b"],
  ["set", "sq.08", 1], ["quest", "sq08", "announce"], ["end"],
  ["label", "ready"],
  ["if", "!between(hour, 18, 6)", [["say", "self", "sq08.day"], ["end"]]],
  ["cut", true], ["cam", "t04.racks", 0.6],
  ["summon", "wild:wimpod", "wimpod", "t04.racks.a"], ["emote", "wild:wimpod", "!"],
  ["wild", "sq08_wimpod", "foe:wild:wimpod", "at:t04.racks"],           // BossDef: group 4, level { wild: 1 }, noFlee. A loss blacks out (14 §5.3)
  ["set", "sq.08", 9], ["give", "shellbell", 1],                          // one segment: guard and reward
  ["say", "self", "sq08.c"], ["cut", false], ["save"]
]}
```

A reload after the fight finds `sq.08` at 9, so nothing repeats.

## 4. Collectibles

### 4.1 Waystones (v1, 40)

Ringfolk boundary stones: a 1.4 m `stack_c` menhir (03 SP1's prop) with one of 8 carved glyphs from a 64² decal atlas. E within 1.6 m (`uses`, verb `read`) sets `ws.<n>` and adds the stone's line to the Ring Log: its name for the next ring on the old road. Each sits ≥ 8 m off a main path; 19 are behind an ability.

| Maps | Stones | Behind an ability |
|---|---|---|
| T01, R01, R02 | 3 | 1 (R01 orchard: shears) |
| T02, R03, R14 | 3 | 0 |
| R04, R05, D02, D03 | 5 | 2 (D02 inner glade: shears; R04 terrace: kite) |
| T03, R06, T04 | 4 | 1 (R06 shortcut: shears) |
| S01, S02, I01, D07, D08a | 5 | 5 (surf) |
| T05, R07, R08, D04 | 6 | 3 (R08 tarn cave: pick and lantern; D04 m1: lantern; R07: climb) |
| T06, R09, D05 | 3 | 1 (R09 dam bypass: climb) |
| T07, R10, R11 | 4 | 1 (R10 switchback cut: kite) |
| T08, R12, R13, D06a | 5 | 3 (Needle Arch ledges and D06a organ pipes: kite; R12 item ledge: climb) |
| D10 | 2 | 2 (D10a gallery: lantern; D10b: climb) |

SQ11's rewards from the I01 ring-scholar: 10 → `ringshard` 3; 20 → Mental Herb, and unread stones in visited maps show as faint marks on the pause map; 30 → `rarecandy` 3; 40 → Leftovers and the title Waywise.

### 4.2 Lost Log pages (v1, 24)

Pages of the Wardens' Ring Log from Edda's day: scroll pickups with 15 §6's hidden sparkle. Each shows 1 box and arms a cache where it points (`PickupDef.when: 'lp.<n>'`, two consumables from the step's carry table). A page appears only once `story.act` reaches its `act`, so none spoils a beat; the 4 naming E. Pell need act 3 (after B3.2). Tamsin collects them at the T02 Warden post: 8 → `ultraball` 5; 16 → `rarecandy` 2; 24 → `nugget` 2, title Archivist and her own entry (3 boxes).

### 4.3 Stake bundles (post-game, 9; SQ24)

The stakes pulled at 04's B4.3, chained into bundles of `claimStake()` instances. They are flag props with `when: "champ && !stk.<site>"`, and `take` sets the flag.

| Site | Map | Site | Map | Site | Map |
|---|---|---|---|---|---|
| Old Ring | R02 SP1 | Sawpit | T03 | Winding house | T05 |
| Lantern quay | T02 | Weigh-beam | T04 | Bathhouse door | T07 |
| Gale Spire f2 | D03 | Works office | D05 | Firing-book shed | T08 |

### 4.4 Old Wendholm relics (post-game, 8; SQ25)

Eight buoys on the Forgewater reservoir mark the drowned village's lanes; lane 8 needs surf. While `sq.25>=1 && !rel.<n>`, the first bite there is a scripted snag in 08's fishing table for that spot ("Something heavy. Not a fish."). The relics: a bell clapper, a chapel key, a BRANDRETH doorplate, a mill gear, a school slate, a milestone, a Walker's Ring 120 years old and the bell. They are flags listed in the Ring Log, not bag items.

### 4.5 Trig points (post-game, 12; SQ28)

Standing within 3 m sets `tp.<n>`: Driftholm summit (I01), the Old Ring spur (R02), Lanternfair's bell tower (T02), the Gale Spire roof (D03), the Great Cairn (T05), the moor boundary stone (R08), the dam crest (R09), Rimewell's steam rock (T07), the Vantage beacon (L01), the Needle Arch top (R12), the Brazier rim (D06b) and the Gullwharf light (T04). `fly` reaches all 12; walking and climbing reach 9.

## 5. Pokédex rewards

**Imogen Leat**, 26, Warden naturalist at the T02 Warden post, sketches everything; her partner is Exeggcute. Each Warden board's Elders tab ends with a Register row: the caught count and the next tier. She pays when you talk to her (`dx.claimed`). "Regional" is 16 §15's `region.dex` minus species with `ADV_DEX.legendary`, which removes §6.1's four.

| Tier | Regional | Reward |
|---|---|---|
| 1 | 10 caught | `greatball` 10 |
| 2 | 25 | Lucky Egg (EXP × 1.5, 11 §1.2) |
| 3 | 50 | `rarecandy` 3; dex entries gain a habitat line (maps and hours from `encounters.json`) |
| 4 | 75 | `ultraball` 10 |
| 5 | 100 | `ringcord` 2, `rarecandy` 3 |
| 6 | 125 | `rarecandy` 5 |
| 7 | 150 | `fullrestore` 5 |
| 8 | all seen | title Field Hand |
| 9 | all caught | **Glint Lens** (`k_glint`, Key pocket): 2 more shiny rolls per spawned member (08 §9: 1/2048 → 3/2048; ≈ 1/293 with the full tally bonus); title Ring Naturalist |

National counts need trades (22) and pay a title only: 250 caught, Cirra's Register.

## 6. Post-game

### 6.1 Legendary encounters

**Framing.** Four encounters from four unrelated local customs, so the set reads as Cirra's own and not as an elemental set: one bird, no trio, no fire / storm / ice lairs. The species are free to use; the mainline set piece of Kanto's three birds in three elemental lairs is not. Edda's hearth tale (04 PG5) keeps its two maps and has two parts:
- **The fire.** When the Cauldron fell, its fire went east (03 §1). The tale says a burning bird carried it and roosts in the lava tube's ring, and Kilnridge's kiln that never goes out keeps a coal of it (SQ21).
- **The window.** Rimewell's ice-cutters used to carry the season's First Block up to the Rimecirque and set it in a window cut in the black tarn ice, so daylight reached the dark, many-edged shape under it that they call the Tarn Star ("light for the star, ice for the town"). The Wardens closed the avalanche trail in Edda's years as a Warden, when Sigrun was a girl, and the window iced over (SQ23).

The other two come from people, not from the tale: Odile's tenth mark, which no bearing explains (SQ22), and Ottilie's pour of the stakes' iron (SQ24). Each encounter opens with a rite the player performs. No line speaks of balance, harmony or a chosen one (mainline film framing), and none calls the four a set, a trio or a line of birds; 04 §7's scan gets those phrases.

| Quest | Species | Where | Rite | Fight |
|---|---|---|---|---|
| SQ21 | Moltres (A) | D06c end chamber; anchor `d06c.ring`, r 30 m; lava lake mask 1 | Carry the Long Coal from Kilnridge | Lv 70, champion; anchor weather `sun`, so Rain Dance is the counterplay (05 §1.3) |
| SQ22 | Marshadow (A) | D03 roof observatory, 24 × 18 m (03); anchor `d03roof.dial` **new** | Odile's tenth mark: light the storm lamp between 20:00 and 04:00, stand on the mark and step off; the shadow stays | Lv 70, champion; weather not pinned (the roof's slot, 02 §6.1). Fighting/Ghost, base Speed 125: Normal and Fighting moves pass through it, and Flying, Psychic, Ghost and Fairy hit × 2 |
| SQ23 | Necrozma (A) | D09 frozen tarn; anchor `d09.tarn` | Set the First Block in the cutters' window between 10:00 and 16:00, as Rimewell's ice-cutters did until the Wardens closed the trail | Lv 70, champion; anchor weather `snow`; fights ignore `slide` (05). Psychic: Bug, Dark and Ghost hit × 2, and a Dark-type takes nothing from its Psychic moves |
| SQ24 | Melmetal (A) | T06 Crucible: arena `g06.k`, Furnace ground | 9 stake bundles; Ottilie's pour | Lv 70, champion, `sun`: its weakness to Fire is the counterplay |

**Why these four.** Moltres is the one bird kept: the fire ring is the story's own thread (04 S7, PG3), D06c is already its home in 04 PG5 and 08 §10.4, and it is Grade A. Zapdos (the storm tower) and Articuno (Grade B, the ice cirque) leave. Their slots take non-Kanto species from the Grade A set (`public/models/sv/index.json` minus `SV_USE_HOME` in `src/engine/models.ts`) that ship SV's full field clips (`Wait`, `Walk_Loop`, `Run_Loop`, `Sleep`, `Roar`, `Special_Start` / `_Loop` / `_End`, `Hurt`, `Stun`, `Faint`, `Down_Loop`): Marshadow (roster height 1.36 m, `pm0802_00`) and Necrozma (2.37 m, `pm0800_00`). Types are `public/sim/dex.js`'s, and the immunities are its type chart's (Normal and Fighting → Ghost × 0, Psychic → Dark × 0). Passed over:
- Zeraora: Electric on the storm tower would restore the thunder-bird beat.
- Magearna: a second made-thing-wakes rite beside Melmetal's pour.
- Mewtwo: Kanto.
- Type: Null, Silvally and the Grade A Ultra Beasts: their SV files lack `Special_*`, `Stun` and `Down_Loop`, and 08 Q9 keeps them open.

08 §10.4 is the one statics table, so it records this choice; §10 gives its rows. If the owner keeps only PG5's pair (open question 3, which 08 cites as "26 Q3"), it is Moltres and Necrozma, still one bird.

The rules are 08 §10.4's: catch rate 3 (`ADV_DEX`), natural size, never shiny, `noFlee`. A KO brings it back at dusk 3 game days later (Ottilie: "Give the iron three days to cool"); a catch ends it; a loss blacks out to `lastHeal` and keeps the quest's stage. Marshadow keeps the mark only while the lamp burns (20:00-04:00), so after a KO it shows again from 20:00 on the third day. Records use 08's shape in `save.wild.elders['st.<species>']`. Rites play 04's `ring-words`.

### 6.2 The Lanternfair Corn Exchange

**Place.** T02's old grain market on the square: zone `t02xc`, 64 × 48 m (outside the residency cap, preload 16 m), opened by `champ` (a `blocks` row `when: '!champ'`). It is a heal point with a PC (11 P13), so entrants can come from boxes.

**Entry.** Party or box Pokémon; no repeated species or held item; no `ADV_DEX.legendary` species. Each fights as a **flat Lv 50 copy**, `makeMon({ ...set, level: 50 })`, with its own nature, moves, ability and item; nothing writes back. No bag (15 E5's cap is 0), catching or fleeing; Mega Stones work as in Battle vs CPU.

| Ring | Format | Between fights | Record | Tallies |
|---|---|---|---|---|
| Open | 3 v 3 in rounds of 5; the streak runs to the first loss. Linnet at fight 20 (silver) and 40 (gold) | full heal, reorder, Suspend | best streak | 1 a win to 10, 2 to 20, then 3; silver +10, gold +20; +1 a win when playing the day's card |
| Long | 1 v 8 single foes in a row; HP and status carry | 10 s bench, Suspend | foes beaten | 1 a foe from the 3rd; 8 of 8 +10 |
| Clock | 3 v 3, 3 fights, `B.time` summed | full heal | best total | under par (330 s, provisional) 5; a new best +3 |

**Foes.** `xcTeam(seed, ring, run, n)` (**new**, `src/adventure/side/exchange.ts`) is seeded by `hash(save.seed, ring, xc.run, n)`, so a replay is the same fight. Long Ring foe n uses fight 5n's band.

| Fight n | Species | Sets | Items | Tier |
|---|---|---|---|---|
| 1-5 | fully evolved, base stat total ≤ 480 | `ADVP.moves(id, 50)` | — | normal |
| 6-15 | ≤ 520 | + 1 move from its TM mask (11 §3.4) | Sitrus on one | hard |
| 16-40 | ≤ 580, non-legendary | curated `xc-sets.json` (160 sets) | 05 §2.6's rematch row | hard; champion from 31 |
| 41+ | any non-legendary; Mega Stones where `MEGA_MODELS` has the Mega | curated | rematch row + a Choice item or Life Orb | champion |

Grade A fills ≥ 60 % of picks in every band; Grade C none. Foe trainers are "Ringers": customiser presets from 12's crowds and Aspirant looks, spawned by the arena path (09 §10.2) under the foe plate RINGER.

**Arenas.** Each fight takes `hash(…) % 17` over `grove`, `shore`, `crater`, `pass`, `plaza` (labelled Lanternfair Square, 03 §9), `g01.k`-`g08.k` and the courts `ew`, `en`, `ee`, `es`, each with its own weather. Never `victory`, `plant` or `tower` (Q8).

**Linnet Hayward**, 31, the crier, calls bouts like a livestock sale; partner Persian. Silver: Persian, Lapras, Kangaskhan (champion, rematch items). Gold: Kangaskhan with its Mega Stone (`tryMega()` fires at 1.2 s), Gyarados, Persian. A gold win adds `linnet` to `save.unlocks.cpu` (05 §1.5's path into Battle vs CPU).

**Run state** is flags, so a run survives a closed tab like 05's League round:

```
xc.ring   str  '' | 'open' | 'long' | 'clock'       xc.run    num  run id, for seeds
xc.n      num  fights won this run                   xc.team   str  'uid,uid,uid' (21 §2.2 AdvMon.uid)
xc.hp     str  Long: per entrant 'hp‰:status'        xc.t      num  Clock: summed 0.1 s
xc.live   num  fight under way, set at the bench     xc.retry  num  reloads during xc.live (max 1)
xc.tally  num  Tallies held, 0-9,999                 xc.best.open / .long / .clock   num
xc.card   bool the day's card is on for this run     xc.keeper num  0, 1 silver, 2 gold
```

`xc.live` is written at the bench (a commit point), never at fight start (21 §5). A reload with `xc.live` set replays that fight from its seed once; a second reload in the same fight is a loss. An entrant released or traded away (22) retires the run without a loss.

**Presentation.** 02 §6.3's arena path. `prefetchArena()` loads the next arena during the result, and a change of arena rebuilds in ≤ 1.5 s under black (05 §8). The bench between fights is an opaque list + detail screen: a streak pennant (WIN 12), the next arena, the card's chips, CONTINUE, and Reorder · Suspend · Retire. Results skip EXP pages.

**Prizes.** The Tally counter is 15's shop screen with `ShopDef.currency = 'xc.tally'` and the glyph `ticket`.

| Prize | Tallies |
|---|---|
| Life Orb, Choice Band, Choice Specs, Choice Scarf, Assault Vest (15 §1.6) | 48 each |
| Weakness Policy | 32 |
| 15 §1.8's 10 post-game TMs (owned ones are hidden) | 32 each |
| Mega Stones for regional species in `MEGA_MODELS` (Gyarados, Kangaskhan, Pinsir, Gengar, Alakazam, Slowbro) | 64 each |
| `rarecandy` | 6 |

11 §3.5's tutors move here at their 5,000 money price. A 20-win Open run pays 40 Tallies: about one Choice item per 25 minutes.

### 6.3 Rematches

Already designed, all once a game day: route trainers at 62-68 (12 §2.4), keepers at ace 65 and the League round at 68/70 (05 §3.4), Juno at the T06 promenade (`juno_pg` 66, 04 §2.3), elders (08). New here, talk-to-start with 12's `rematch` verb and a `day.<id>` flag:

| Who | Where | Opens | Team |
|---|---|---|---|
| Moray, Ring Keeper | R02 SP1, 10:00-16:00 | `champ` | ace 64, 5 members (was cap − 4) |
| Silas | T06 dam crest | SQ25 | `silas_pg`, 70 |
| Wynn | R01 gatehouse | SQ29 | `wynn_pg`, 62 |
| Breck | T02 tea stall | SQ26 | Staker stock, ace 62 |
| Pask | T06 hammer hall | SQ30 | `pask_pg`, 66 |

## 7. Daily and rotating activities

```ts
// src/adventure/side/daily.ts (new; pure, tested under node). h() is 15 §4.3's market hash.
const h = (seed: number, day: number, k: string) => fnv1a(`${seed}|${day}|${k}`);
interface RequestRow { i: number; tpl: string; args: Record<string, string | number>; reward: [kind: 'item' | 'money', id: string, n: number] }   // 14 §6's reward shape
interface XcCard { weather: '' | 'sun' | 'rain' | 'sand' | 'snow'; terrain: '' | 'grassy' | 'misty' | 'electric' | 'psychic';
  rule: 'none' | 'mono' | 'noItems' | 'bst500' | 'gradeA' }
interface Daily { requests: RequestRow[]; gathering?: { map: string; species: string }; card: XcCard; fair: boolean }
export function dailyOf(s: AdvSave, day: number): Daily;   // same (seed, day) → same activities
```

| Activity | Rule | Shown on |
|---|---|---|
| Warden Requests | 3 a day (5 after `champ`) from the templates below whose maps are visited and whose tests can pass now; at most 1 combat-skill template a day; reward ≤ 300 × (step + 1) money or 2-3 items from the step's carry table; sets `day.rq.<i>` | Warden board, Requests tab |
| Gathering | From `gate.g1`, one visited non-town map: its top-weight Grade A day species gets weight × 5 and group size + 2 (≤ 6), 06:00-22:00, and counts twice toward 08's shiny tally. No species is added, so 08's ≤ 12 per zone half-day holds | board banner, map pennant |
| Exchange Card | Weather, terrain and a team rule for Open runs that opt in (`xc.card`); terrain written after `startBattle()` as in 05 §1.3 | bench, records board |
| Fair Day | Every 7th game day from 3 badges, 07:00-19:00 on Lanternfair's square: 3 visiting Aspirants (12 §3.4), talk-to-start, route top + 2, purse × 2, once each (`day.fair.<i>`) | board banner |
| Forecast | The next 8 weather slots (2 game days), from 19's `weatherAt()` | board footer |

Templates (`side.json`): catch a {type} on {map}; catch any Pokémon at night; win 3 wild fights on {map}; KO a wild Pokémon with a charged shot; dodge 10 attacks; win a beam clash; win a rematch with your lead standing; bring 3 {berry} to {heal point}; read a new Waystone; beat a named elder; run a Keeper's Trial under par. Combat-skill tests read `B.jx` (§8).

Rest is once a game day (19 T10), so nothing can be farmed. Nothing counts consecutive days; a request finished at 23:59 still pays after the day turns.

## 8. Feats

```ts
// src/data/adventure/feats.json (new, ≈ 6 KB), evaluated by src/adventure/side/feats.ts (new) when a dependency changes (14 §3.5)
interface FeatDef { id: string; group: 'journey' | 'ring' | 'catch' | 'explore' | 'post';
  name: string; desc: string; glyph: string;                 // desc ≤ 96 chars
  when: Expr; reward?: [item: string, n: number]; title?: string; hidden?: true }
```

Earning sets `ft.<id>` to the game day; on load, feats whose `when` already holds are set without notices. `src/adventure/side/stats.ts` (**new**) feeds `stat.*` from 02's bus and from `watch.ts`'s scan of `B.jx` entries newer than the last `n` it read:

| Counter | Source |
|---|---|
| `stat.dodge`, `stat.close` | juice `dodge` with `side == 0`; close when `age ≤ 0.10` s |
| `stat.clash`, `stat.chko`, `stat.se` | `clashWin` by 0; `hit` by 0 with `ch && ko`; with `eff > 1 && !tick` |
| `stat.clean`, `stat.clutch`, `stat.quick` | trainer wins in which side 0 lost no HP (`B.sides[1].dealt == 0`, no chip); with `remaining(B.sides[0]) == 1` at ≤ 15 % HP; with `B.time ≤ 30` |
| `stat.walker` | keeper wins started with the `ground:walker` option (05 K4) |
| `stat.win.t`, `.w`, `stat.pile`, `stat.catch`, `.unaware`, `.first`, `.shiny`, `stat.elder`, `.legend`, `stat.m` | bus events: wins, wild wins over ≥ 4 queued, catches (all, unaware, first ball, shiny), elders, statics, metres walked |

| Group | Feats (condition; reward or title) |
|---|---|
| Journey (8) | First Ring (`rv.n>=1`) · Three Marks · Eight Marks · Water Back (`b3.done`) · The Fire Ring (`b4.done`) · Champion (title, 16) · Keeper of the Fire Ring (`pg.fire`; title, 04) · The Whole Line (`my.full`) |
| Ring (12) | Read It (50 dodges) · Close Shave (10 close dodges; title; hidden) · Beam Breaker (10 clash wins; Wise Glasses) · Charged (25 charged KOs; Muscle Band) · Clean Ring (1 clean win) · Spotless (10 clean wins; title) · Last Answer (1 clutch win; hidden) · Thirty Seconds (1 quick win) · Super Effective (200 hits) · Hundred Rings (100 trainer wins; `rarecandy` 3) · Pile-On (1) · Walker's Ground (`stat.walker>=4`) |
| Catch (8) | First Catch · Fifty · Two Hundred · Unseen Hand (25 unaware) · One Throw (25 first-ball) · Glint (a shiny) · Elder in a Ball · Ring Naturalist (`dx.claimed>=9`; title) |
| Explore (7) | Every Road (every v1 map in `save.ui.visited`) · Waywise (title) · Archivist (title) · Course Walker (title) · Hundred Kilometres (`stat.m>=100000`) · Gold Glide (SQ19 gold) · Request Desk (30 requests) |
| Post (6) | Old Customs (`stat.legend>=3`, or 2 if open question 3 keeps only the pair; named for §6.1's rites, not for a set) · Iron Walks (SQ24's fight; hidden) · Elder Hunter (13 named elders; Big Nugget, title) · Silver Tally · Gold Tally (title) · Long Ring (8 of 8) |

## 9. UI

All on the VISUAL-PLAN kit (`zaTabs`, `zaRow`, `zaInfoCard`, `zaPennant`, `zaNum`), with no new tokens.
- **Tasks** (16 §7): `errand` (`list-checks`) and `post` (`star-four`) rows; course cards show BEST and PAR.
- **Warden board** (16 §10): `zaTabs` Elders · Claims · Requests. Request rows read "1/3"; the card footer shows the Gathering and an 8-slot forecast in VISUAL-PLAN's weather squares. Elders ends with §5's Register row.
- **Ring Log** (16 §8): `zaTabs` Ring Words · Story · Waystones · Pages (compact). Relics list under Story once SQ25 starts.
- **Trainer card** (16 §8): `zaTabs` Card · Badges · Feats; rows valued "Day 12" or "37/50"; hidden feats read "???". Title cycles the new titles.
- **Notices** (16 §15): `Notice.kind` gains `'feat'` (mint FEAT pennant), at most 1 every 8 s, held during `cut` scripts.
- **Course timer:** a `hudSlab` pill under the lock-on bar, "0:42.3 · PAR 0:45" (`zaNum`), turning `gold` under par.
- **Survey layer** (SQ28): the pause map's Legend gains Survey: uncollected Waystones, pages and hidden pickups in surveyed maps as 6u dots.

## 10. Changes to existing code and earlier designs

**Files that exist today**

| File | Change |
|---|---|
| `public/sim/battle.js` | None. Feats and the `last.*` registers read `B.jx`, `side.dealt`, `remaining()` and `B.time`; the Exchange calls `startBattle()` and `makeMon()` as Battle vs CPU does |
| `src/game/globals.d.ts` | `Battle.jx?: { k: string; n: number; [f: string]: unknown }[]`, `Battle.jn?: number` |
| `src/data/arenas.json`, `src/battle/arena.ts` | None beyond 05 §5's themes. The Exchange reads 5 rows of `arenas.json` and 05's 12 adventure arenas |
| `public/ui/za-theme.js` | `ZA_DESC` rows for `k_glint`, `k_coal`, `k_block` and Tallies; `ZI.preload` gains `ticket medal-military signpost file-text clipboard-text magnifying-glass-plus timer` |
| `tools/src/icons-src/build-icons.mjs` | Its Phosphor list gains those 7 glyphs (all in `@phosphor-icons/core`) |
| `src/data/trainers.json`, `public/ui/{core,ui,render,touch,online}.js` | None |

**Designs not yet built**

| Design | Change |
|---|---|
| 01 §6.4, 03 §9, 11 §3.5, 15 §1.6 and §1.8 | "Battle Hall" → Lanternfair Corn Exchange, "marks" → Tallies; arenas per Q8, dropping 03 §9's renames of Victory Road, Power Plant and Pokémon Tower |
| 14 §3.1, §3.3, §5.2 | §2.1's families; the `party.*` keys and `last.secs / taken / dodges / clash` registers; op `watch` (`start key` / `stop key best`: tenths of a second of `full`-set ticks, keeping the lower) |
| 04 §5 `BossDef` | `level: number \| { wild: number }`; `group?: number` (summoned mates) |
| 04 PG5, Q6 | PG5 keeps D06c and D09 (so 04 §1.6 stands), but its proposed pair becomes Moltres (D06c, Grade A) and Necrozma (D09, the Tarn Star, Grade A); Articuno leaves. The hearth tale's two parts are the fire and the ice-cutters' window (§6.1); it names no third place and calls nothing a trio. This answers 04 Q6 |
| 08 §10.4 (records the choice), Q4 | `st.moltres` and `st.melmetal` stand. `st.zapdos` becomes `st.marshadow`: Marshadow · D03 roof observatory · `d03roof.dial` **new** · not pinned; present while the storm lamp burns (gate `sq.22>=2 && between(hour, 20, 4)`) · after SQ22's lamp · column `four`. `st.articuno` becomes `st.necrozma`: Necrozma · D09 frozen tarn · `d09.tarn` · anchor pin `snow`; fights ignore `slide` (05) · after SQ23's rite (gate `sq.23>=2`) · column `two, four`. Natural size reads 1.4-2.4 m (Marshadow 1.36, Melmetal 2.42). A line under the table: at most one of Articuno, Zapdos and Moltres, and why (§6.1; §12 check 9). Its Q4 reads: four (Moltres, Marshadow, Necrozma, Melmetal) or PG5's pair (Moltres, Necrozma) |
| 18 §6.1, fly row | Articuno leaves the fly-mount candidates; Moltres stays "if 04 PG5 stands" |
| 24 §5.1, statics row | Decidueye, Moltres, Marshadow, Necrozma, Melmetal: 5 species, 10.6 MB (was Decidueye, Moltres, Zapdos, Articunoᴮ, 6.4 MB; Melmetal, 1.96 MB, was missing). All are on disk, so 0 MB is added to the site. §11.1's `legendary` cue (D06c, D09 statics) also plays for SQ22 on the D03 roof and SQ24 at the Crucible |
| 08 §5, fishing tables | The Gathering modifier, a pure function of `(seed, day)`; scripted `snag` rows for SQ25's lanes |
| 05 §1.1 | Ring Stewards offer SQ01 after the badge, on the course's `GymZone.checkpoints` |
| 12 §2.4, trainers | Daily rematch rows for Silas, Wynn, Breck and Pask; trainer ids `pask_pg`, `linnet_s`, `linnet_g`; generated `xc.*` foes |
| 15 §1, §4.4, §7 | Rows `luckyegg`, `soothebell` (11 §7.3's out-of-fight effects), `k_glint`, `k_coal`, `k_block`; `ShopDef.currency?: string`; §6.2's prices |
| 16 §7-§10, §15 | §9's tabs, the Register row, `Notice.kind 'feat'`, the Survey layer |
| 17 | SQ15's timer on the spill race; SQ19's on Wystan's course |
| 19 §5 | Rows for the Gathering (06:00-22:00) and Fair Day (07:00-19:00 when `day % 7 == 0`); the breakwater light gated by `sq.09==9`; the D03 storm lamp, 20:00-04:00 once `sq.22>=2` (lamps follow the light, 19 §2.2); SQ23's window at D09, 10:00-16:00. The Stargazers row (D03 roof, 19:00-05:00) moves to f4's arcade from `sq.22>=2` until Marshadow is caught (§13) |
| 21 | Nothing: side state is flags |
| 22 | Link trainer cards may show `xc.best.*` |

## 11. Budget

| Item | v1 | Post-game |
|---|---|---|
| `side.json`, `feats.json`, `xc-sets.json`, quest rows | 0.03 MB | 0.04 MB |
| Dialogue (≈ 250 and 170 boxes at 13's budgets) | 0.04 MB | 0.03 MB |
| Waystone decal atlas (8 cells); pages, bundles, the storm lamp and the tarn's two ice materials are procedural | 0.03 MB | — |
| `t02xc` zone (grid ≤ 0.05, scene ≤ 1.2) | — | 1.25 MB |
| Optional `exchange` music (else 05's `gym-hall`) | — | 1.6 MB |
| **Total** | **≈ 0.1 MB** | **≈ 2.9 MB** |

Both fit 03 §10's data line and 01's 210 MB post-game cap. The daily generator runs once per day edge (< 1 ms); the `B.jx` scan reads ≤ 12 entries a frame. An Exchange fight holds its arena (≈ 100 MB, 02 Q3) plus one prefetched arena, inside 02 §5.3's 1.2 GB GPU budget.

## 12. Checks (`tools/adv-check.mjs`, side pass)

1. **Reach.** In 14 S9's order simulation every quest becomes available and completes with 05 §2.6's expected party at its step.
2. **Rewards.** 14 S5 holds; item ids exist in 15's registry; 15 §5.4's curve stays within ±20 %.
3. **Courses.** 05 §7's bot finishes each course in ≤ par ÷ 1.15 with a ≥ 1.0 s safe window at every hazard.
4. **Collectibles.** Every Waystone, page, bundle, lane and trig point is reachable under 03 §3.4's ability sets, with §4.1's counts.
5. **Daily.** 2,000 seeded days on 5 save fixtures: every request can complete inside its window.
6. **Exchange.** 500 seeded runs × 50 fights: roster species, `legalMoves()` sets, `ABILITY_WORKS()` abilities, no legendary, bands kept, Grade A ≥ 60 %; all 17 arenas pass `sim-check`.
7. **P1 lint.** Nothing under `src/adventure/side/` or `scripts/side/` writes `TUNE`, `maxHp`, or `hp` outside the `heal` op.
8. **Names.** 04 §7's scan, adding "Battle Hall", "Battle Tower", "Battle Frontier", "Battle Points" and §6.1's phrases.
9. **Stance.** `elders.json`'s `statics[]` holds at most one of Articuno, Zapdos and Moltres, and every static species is Grade A with a `Roar` and a `Faint` clip (§6.1).

## 13. Edge cases

- **A shown Pokémon leaves** after its show stage: shows are tested only at talk time.
- **Bag or box full** at a reward: 14's pre-check gives one box and keeps the stage.
- **Story ahead of a quest:** 04's B4.3 settles open claims (`cl.*=2`), so SQ04, SQ06 and SQ17 open then.
- **A course zone unloads** mid-run: the run is cancelled.
- **A legendary with a full party:** boxed (01 §6.7). 15's one Master Ball works on all four.
- **Weather that never comes:** SQ18's 3-day fallback. No static waits on weather: SQ22's lamp (20:00-04:00) and SQ23's window (10:00-16:00) key off the clock, and Rest's night and midday choices (22:00, 12:00; 19 §1.4) reach both.
- **The lamp at dawn:** at 04:00 the lamp gutters and Marshadow leaves the mark; `sq.22` stays 2 and it is back at 20:00. A fight under way finishes first (08 §14's hours rule).
- **Stargazers on the D03 roof** (19 §5, 19:00-05:00): from `sq.22>=2` until Marshadow is caught (`st.marshadow` reads `caught`) they stand on f4's arcade, so the roof's fight box holds only the mark, including on the nights after a KO; then they return.
- **Old saves:** missing `stat.*` keys read 0; feats already met are set silently.
- **Clock:** daily rules key off `save.clock.day`, never the real date.

## Assumptions

1. 02's VM, bus and arena path, 14's ops and quests, 15's registry, 16's screens, 08's statics and fishing tables, 17's courses, 19's clock and `weatherAt()`, and 21's save are built as designed.
2. 03's ids and 04's cast stand, and Breck, Odile, Pask and Wynn end where 04 §3.1 puts them.
3. `ADV_DEX.legendary` marks the four statics and the other legendary or mythical species; `ADV_DEX.catchRate` is 3 for all four.
4. 11's Linking Cord and 15's Ringcord are one item, `ringcord` (15 owns the catalogue).
5. Course pars and the Clock Ring par are placeholders until the bot and playtests run.
6. No web search was run for Imogen Leat, Linnet Hayward or "Corn Exchange"; 04 §7's scan is the gate.
7. Marshadow and Necrozma keep their SV files (`pm0802_00`, `pm0800_00` in `public/models/sv/index.json`) and stay out of `SV_USE_HOME`; if either moves there, §12 check 9 fails and the slot takes another §6.1 candidate.

## Open questions

1. Rename "Battle Hall" to the Corn Exchange, or keep the mainline name?
2. Drop `victory`, `plant` and `tower` from adventure content (Q8), as 03 §9's map-rip rule implies? Should `plaza`'s lattice tower, which echoes Lumiose, also hide in adventure fights?
3. Four legendaries (adding Marshadow and Melmetal to PG5's pair, now Moltres and Necrozma), or only the pair? Either way at most one of Kanto's three birds (§6.1). Moltres is the one kept because the fire tale needs it; keeping Zapdos instead would leave D06c without a species.
4. Are Melmetal as the walking stake-iron and Marshadow as the shadow the lamp leaves behind in tone, or too whimsical? Is Necrozma right under the tarn ice?
5. Flat Lv 50 copies in the Exchange, or the party's own levels against scaled foes?
6. Should Warden Requests and Gatherings ship in v1 (as here) or wait for the post-game?
7. Keep the Glint Lens's shiny boost, or have no shiny boost at all?
8. Should feats show outside the adventure, on the Profile screen?
9. Ultra Beasts and Type: Null (08 Q9): Exchange gold prizes with original framing, or left out?
