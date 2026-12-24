# Adventure mode, section 03: Original region and world map

Section 03 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the region (geography, map, progression, places, palettes, set pieces) and the data that carries it. "01" and "02" cite sections 01 and 02. **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| G1 | Region | **Cirra**, a new original region. This is the fallback that 01 §5 assigns to this section; §11 maps Kenora onto the same data if the owner picks it (01 Q1). | Kenora's 54 places are more than v1 needs, and its lore must stay out of the public repo (01 §5b). |
| G2 | Layout | A ring of hills (the **Ringwall**) around a lake basin. The hub town is in the basin with one gap road to each side; the other six towns lie outside the ring. | After G1 every gym is reachable on foot (01 §10, any order). |
| G3 | Unit | One design cell is 100 m; the map is 64 × 48 cells (6.4 × 4.8 km). Zones snap to 64 m (02 §9). | The whole region fits on one page, and the grid is fine enough to block out. |
| G4 | Gates | Badges gate three places: two checkpoints at 1 badge and the League road at 8. Skills and key items gate optional areas, the island and the League road. Story flags gate dungeon interiors. | Keeps any-order gyms. |
| G5 | Levels | 01's cap table unchanged (52 at 8 badges), an opening ramp of 3-11 at 0 badges, and a League at 51-56. | The start is at 3-5, and every step is a similar climb: step 8 (Lv 44 → 50) costs 26 KO-equivalents in 11 §1.3's model, inside steps 0-7's 12-29. The earlier cap of 56 made step 8 Lv 44 → 54 and 41 KO-equivalents, with only D10's three zones to pay for it (§3.1). |
| G6 | Far view | Baked skyline strips in the sky dome, plus 8 landmark proxies drawn inside the 600 m far plane (02 §5.2). | Landmarks are visible from 3 km without extra zones being resident. |
| G7 | Set pieces | Authored **anchors** that the battle box snaps to, laid out along the world axes. | `setArenaOrigin()` has no yaw, so the box cannot rotate. |
| G8 | Art | Shipped packs first, then at most 2 new CC0 packs per zone (01 §8). Map rips (`public/world/maps/*.glb`, `../PokeSolo/assets/{field-glb,LGPE-FieldMaps,LGPE-BattleMaps}`) are never used, and neither are the arena themes built on them (`victory`, `plant`, `tower`; §8 rule 13) or `camp.glb` (Sword/Shield rips). LGPE generic props appear only through 07 §4.2's aliased `lg` kit. | Size budget and the original-region rule. |

## 1. Cirra at a glance

**Name.** Cirra (SEER-uh), from Latin *circus*, "ring". The heart of the region is a ring of hills, and its people have fought partner battles inside stone rings since before writing. That tradition is the in-world reason fights happen in the open.

**Geography.** 6.4 × 4.8 km, about 73 % land counting the impassable mountain rim.

- **The Ringwall.** The eroded rim of a collapsed volcano: hills 60-80 m high, crest radius 800 m, centred on cell (32, 21). It encloses **the Basin**, farmland round the lake **Glassmere**, with **Lanternfair** at its centre.
- **The River Wend.** It is dammed at Forgewater in the north gap, crosses the lake, leaves by the south gap, and meets the sea at **Brambleford**.
- **The gaps.** South: a river gorge. West: a forested saddle. North: the dam gorge. East: a red-rock cut.
- **Outside the ring.**
  - West: autumn forest and the **Sedgefen**.
  - North-west: fells and a high moor.
  - North-east: snow highlands and the League massif.
  - East: rain-shadow badlands and the young volcano **Brazier Peak**.
  - South: sea cliffs and beaches, with **Driftholm Isle** 400 m off the south-west coast.

**Climate bands.** Weights are `ZoneDef.weather` (02 §9), in the order clear / cloudy / rain / storm / snow / sandstorm / fog / harsh sun. In fights, rain and storm become `rain`, snow `snow`, sandstorm `sand`, harsh sun `sun`, and the rest `''` (02 §6.1).

| Band | Area | Weights | In fights |
|---|---|---|---|
| Maritime south: mild, showery | coast, South Vale, island, sea routes | 45/25/20/5/0/0/5/0 | rain 25 % |
| Basin: warm, sheltered, dawn mist | inside the Ringwall | 55/25/15/0/0/0/5/0 | rain 15 % |
| Wet west: in the westerlies' path | forest, fen | 15/25/35/5/0/0/20/0 | rain 40 % |
| Highland: cool, windy | fells, moor, Ringwall crest, Forgewater | 20/35/20/5/0/0/20/0 | rain 25 % |
| Alpine north: cold | snow highlands, upper glen, League | 25/25/0/0/40/0/10/0 | snow 40 % |
| Rain-shadow east: dry, hot | canyon, Kilnridge, lower glen | 50/15/0/0/0/15/0/20 | sand 15 %, sun 20 % |
| Volcanic: ash haze shows as fog | Brazier Peak, Cinder Barrens, Ember Sound | 25/0/15/0/0/0/25/35 | rain 15 %, sun 35 % |

**History in brief** (the story section owns the plot):

- **The Cauldron.** A volcano collapsed into the Ringwall and the Basin, and its heat moved east to Brazier Peak, whose vents fire Kilnridge's kilns.
- **The Ringfolk.** The first settlers landed on Driftholm and built the Founding Ring (D08). They settled disputes and chose leaders by partner battles inside stone circles. The Old Ring over the barrow on Shepherd's Spur (R02, D01) is the best preserved.
- **The Wardens.** Rangers have kept the gaps ever since. Their rule, "no ring, no road", survives as the badge checks at Kingpost Bridge and Gullcliff.
- **The works age.** About 120 years ago Forgewater dammed the Wend, Cairnfell cut slate, Kilnridge fired pottery and Gullwharf built its breakwater.
- **The League.** It sits on the Vantage, where every ring is in sight. Its eight ring-keepers are the gym leaders.

## 2. World map

**Conventions.** Cell (c, r) covers x = 100c to 100c + 100 m (east) and z = 100r to 100r + 100 m (south). The origin is the north-west corner, on the same axes as `ZoneDef.origin` and `coords.ts` (sim y maps to +Z). Heights are metres above sea level. `tools/adv-region-ascii.mjs` **new** prints both maps from `region.json`, so the document cannot drift from the data.

**Map A: terrain.**

| Symbol | Meaning |
|---|---|
| `~` | sea |
| `w` | lake, reservoir or river |
| `=` | Forgewater Dam |
| `.` | grass, farmland or orchard |
| `,` | heath or alpine meadow |
| `T` | forest |
| `%` | fen |
| `^` | fell, moor or Ringwall |
| `*` | snow |
| `:` | badlands or canyon |
| `v` | volcano slope |
| `@` | crater |
| `#` | impassable mountain |
| `1`-`8` | towns T01-T08 |
| `L` | League |
| `&` | Driftholm hamlet |

```
    0         1         2         3         4         5         6
    0123456789012345678901234567890123456789012345678901234567890123
 0  ~~################################################****##########
 1  ~~################################################****##########
 2  ~~...,,,,,,,,################################*********##########
 3  ~~...^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^**************##############
 4  ~~...^^^^^^^^^5555^^^^^^^^^^^^^^^^^^*********7777*##############
 5  ~~...^^^^^^^^^5555^^^^^^^^^^^^66666^*********7777*##############
 6  ~~...^^^^^^^^^5555^^^^^^^^^^^^66666^*********7777*##############
 7  ~~...^^^^^^^^^^^^^^^^^^^^^^^^^66666^**************####LLLL######
 8  ~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^66666^*************^^^^^LLLL######
 9  ~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^wwww^^*************^^^^^LLLL######
10  ~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^wwww^^*************^^^^^##########
11  ~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^wwww^^*************^^^^^##########
12  ~~~~.TTTTTTTTTTTTTTTTTT^^^^^^^^==^^^,,,,,,,,,,,,,^^^^^##########
13  ~~~~~TTTTTTTTTTTTTTTTTT....^^^^^w^^^^^,,,,,,,,,,,,##############
14  ~~~~.TTTTTTTTTTTTTTTTTT...^^^^^^w^^^^^^,,,,,,,,,,,##############
15  ~~~..TTTTTTTTTTTTTTTTTT..^^^^^.w...^^^^^.:::::::::::::::::::####
16  ~~~~.TTTTTTTTTTTTTTTTTT.^^^^...w.....^^^^:::::::::::::::::::####
17  ~~~~~TTTTTTTTTTTTTTTTTT.^^^.wwww......^^^:::::::::::::::::::####
18  ~~~~~TTTTTTTTTTTTTTTTTT^^^^wwwwww.....^^^^::::::::::::::::::####
19  ~~~~.TTTTTTTTTTTTTTTTTT^^^..wwww.......^^^::::::::::::::::::####
20  ~~~~.TTTTTTTTTTT333TTTTTTTT..ww.......::::::::8888::::::::::####
21  ~~~~~TTTTTTTTTTT333TTTTTTTT...22222...::::::::8888::::::::::####
22  ~~~~~~TTTTTTTTTT333TTTTTTTT...22222...::::::::8888::::::::::####
23  ~~~~~~TTTTTTTTTTTTTTTTT^^^....22222....^^^::::::::::::::::::####
24  ~~~~~TTTTTTTTTTTTTTTTTT^^^^....w......^^^^::::::::::::::::::####
25  ~~~~~TTTTTTTTTTTTTTTTTT.^^^....w......^^^:::::::::::::::::::####
26  ~~~~~~TTTTTTTTTTTTTTTTT.^^^^...w.....^^^^:::::::::::::::::::####
27  ~~~~~~~~~%%%%%%%%%%%%TT..^^^^^..w..^^^^^.:::::::::::::::::::####
28  ~~~~~~~~~%%%%%%%%%%%%.....^^^^^^w.^^^^^..:::::::::::::::::::####
29  ~~~~~~~~~%%%%%%%%%%%%......^^^^^w.^^^^...::::::::::vvv::::::####
30  ~~~~~~~~~%%%%%%%%%%%%........^^^w.^^.....::::::::vvvvvvv::::####
31  ~~~~~~~~~%%%%%%%%%%%%...........w................vvvvvvv....####
32  ~~~~~~~~~%%%%%%%%%%%%...........w...............vvvv@vvvv...####
33  ~~~~~~~~~%%%%%%%%%%%%...........w...............vvv@@@vvv...####
34  ~~~~~~~.......44444.......111...w...............vvvv@vvvv...####
35  ~~~~~~~.......44444.......111...w................vvvvvvv....####
36  ~~~~~~~.......44444,,,,,,,111.~~~~,,,,,,,,,,,,,,,vvvvvvv,,,~~~~~
37  ~~~~~~~.......~~~~~~,,,,,,....~~~~,,,,,,,,,,,,,,,,,vvv,,,,,~~~~~
38  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~,,,,,,,,,,,,,~~~~~
39  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
40  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
41  ~~~~~~~~~&&&~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
42  ~~~~~~~..&&&..~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
43  ~~~~~~~.......~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
44  ~~~~~~~.......~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
45  ~~~~~~~.......~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
46  ~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
47  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

**Map B: network.**

| Symbol | Meaning |
|---|---|
| `a`-`o` | routes R01-R15 |
| `p` `q` `r` | sea routes S01-S03 |
| `A`-`J` | dungeons D01-D10 |
| `!` | gate |
| `*` | signature set piece |
| `#` | cliff or Ringwall crest |
| `.` | land outside the corridors |
| `w`, `~`, `1`-`8`, `L`, `&` | as in Map A |

D01 lies under R02. The foundry part of D05 is inside T06.

```
    0         1         2         3         4         5         6
    0123456789012345678901234567890123456789012345678901234567890123
 0  ~~################################################IIII##########
 1  ~~################################################IIII##########
 2  ~~...........################################.....ooII##########
 3  ~~........DDDD.................................oooo#############
 4  ~~........DDDD5555......................jjj..7777.##############
 5  ~~........DDDD5555hh...hhh....66666..jjj...jj7777.##############
 6  ~~........DDDD5555..hhh...hhhh66666jj........7777.##############
 7  ~~..............g.............66666............k..####LLLL######
 8  ~~~~~~~~~.......g.............66666............k.JJJJJLLLL######
 9  ~~~~~~~~~.......g.............wwwwi............k.JJJJJLLLL######
10  ~~~~~~~~~.......g.............wwwwi............k.JJJJJ##########
11  ~~~~~~~~~.......g.............wwwwi............kkJJJJJ##########
12  ~~~~.............g.............EEii.............k!JJJJ##########
13  ~~~~~............g...........C#*Ei##............k.##############
14  ~~~~.............g.BBBB.....dd..wi.##...........k.##############
15  ~~~.............g..BBBB...#ddddw.i...##.........k...........####
16  ~~~~............g..BBBB...dd..dddi....#.........k...........####
17  ~~~~~...........g..BBBB..#d.wwww.i.....#........k...........####
18  ~~~~~............g.BBBB.#ddwwwwwwi.....##.......k...........####
19  ~~~~.............g......#d..wwww.i......#.......k...........####
20  ~~~~............333.....#d...ww..i......#.....8888..........####
21  ~~~~~...........333eeeeeeeeee.22222....lllllll8888..........####
22  ~~~~~~..........333.....#...ee22222lllll#.....8888..........####
23  ~~~~~~...........f......#.....22222.....#.......m...........####
24  ~~~~~............f......##.....w.c.....##.......m...........####
25  ~~~~~...........f........#.....w.c.....#.........m..........####
26  ~~~~~~..........f.........#....w.c....#..........m..........####
27  ~~~~~~~~~.......f.........##....wc...##..........mm.........####
28  ~~~~~~~~~......f............##..wc.##.............m.........####
29  ~~~~~~~~~......f.............###wc##..............FmFFF.....####
30  ~~~~~~~~~......f...........*bbb.wc................FFFFF.....####
31  ~~~~~~~~~.......f.........bAAAbb!c................FFFFF.....####
32  ~~~~~~~~~.......f.........bbAAAaw.................FFFFF.....####
33  ~~~~~~~~~.......f..........bAAAaw.................FFFFF.....####
34  ~~~~~~~.......44444.......111..aw.................FFFFF.....####
35  ~~~~~~~.......44444nn...!n111aa.w...........................####
36  ~~~~~~~.......44444.nnnnn.111.~~~~.........................~~~~~
37  ~~~~~~~.......~pp~~~..........~~rrr........................~~~~~
38  ~~~~~~~~~~~~~~pp~~~~~~~~~~~~~~~~~~rrrrrr~~~~~~.............~~~~~
39  ~~~~~~~~~~~~~pp~~~~~~~~~~~~~~~~~~~~~~~~rrrrrrrrr~~~~~~~~~~~~~~~~
40  ~~~~~~~~qq~ppp~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
41  ~~~~~~~qq&&&~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
42  ~~~~~~q..&&&..~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
43  ~~~~~q~.HHH...~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
44  ~~~~~qqGHHH...~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
45  ~~~~~~q*G.....~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
46  ~~~~~~GqG...~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
47  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

**Heights.** Relief is compressed like the battle's size scale (01 §8): routes average a grade of 8 % or less, and stairs carry anything steeper.

| Place | Height |
|---|---|
| Brambleford | 6 m |
| Basin floor | 30 m (lake 28 m) |
| Ringwall crest | 90-110 m |
| Gale Spire | roof 128 m, vane 140 m |
| Cairnfell | 120 m |
| Moor | 140 m |
| Forgewater | 84 m (dam 80-56 m) |
| Rimewell | 150 m |
| Vantage Plateau | 200 m (towers 240 m) |
| Brazier Peak rim | 240 m |
| Driftholm summit | 46 m |

**Far view.**

- **Far layer.** `tools/adv-bake.mjs` builds `public/adventure/region/far.bin` **new**: u16 heights in dm on a 256 × 192 grid at 25 m (98 KB).
- **Skylines.** The bake renders terrain more than 600 m away into one 2048 × 256 skyline per zone path segment of up to 384 m (about 40 KB each): R = silhouette, G = distance / 1 km (haze), B = night lamps. The sky shade passed to `skyDome()` mixes the skyline over the sky gradient. `kit.ts` is unchanged.
- **Landmark proxies.** `landmarks.glb` (≤ 400 KB, ≤ 16 draw calls) holds 8 landmarks:
  - the Vantage towers
  - the Gale Spire
  - the Brazier plume
  - the Forgewater chimneys and dam
  - the Lanternfair bell tower
  - the Rimewell steam
  - the Gullwharf light
  - the Ringstone

  Each is drawn at min(d, 550 m) along its true bearing, scaled by 550/d, with `fog: false` and graded toward the haze, so there is no parallax error.

## 3. Progression

### 3.1 Level model

```
CAPS     = [15, 19, 24, 29, 34, 38, 42, 46, 52]   // index = badges held; 01 §6.3's 2D cap table, unchanged (ADVW.CAPS needs no patch)
wild(b)  = [CAPS[b] - 8, CAPS[b] - 4]             // 01; ADVW.LV; rare +1, nat20 +2 (ADVW.BONUS); wild(8) = 44-48
opening  = { t01: [3,5], r01: [3,5], r02: [5,8], d01a: [7,9], d01b: [9,11] }   // replaces wild(0) = 7-11 while badges = 0
leaders  : ace = CAPS[badges held]                // 15 ... 46 for the 1st ... 8th badge, any order
league   : D10 trainers 47-50; Elite Four aces 51, 52, 53, 54 (05 aceBase 50); Champion ace 56;  post-game 60-70 (01 §6.4)
```

**Step size.** Each badge raises the cap by 4-6 levels (46 → 52 at the eighth), and the lead climbs about as far. Step 8 runs from Lv 44 at the eighth keeper's door to 50 at the League gate. On the medium-fast curve that is 39,816 EXP (medium-slow 39,919): 26 KOs at 1,572 EXP each, against wild Lv 46 with 11 §1.3's placeholder base EXP of 175. That is inside steps 0-7's range of 12-29, and D10's trainers plus the upper-R11 revisit supply it. A cap of 56 needed Lv 44 → 54, or 41 KOs, from the same three D10 zones (Q2).

After G1 every zone scales with badges (01). A map's **step** is the badge count at its first visit on the recommended path. It is used for tables and checks, not for spawning.

### 3.2 Recommended path (a clockwise tour round the hub)

| Step | Visit | Wild | Gym ace | Earned | Story slot |
|---|---|---|---|---|---|
| 0 | T01, R01, R02, D01 (slice) | 3-11 | G01 15 | bike in any Mart | B1: faction sighted at the Old Ring |
| 1 | R03 → T02; R14 opens | 11-15 | G02 19 | surf (R03 ferryman) | G1 opens both checkpoints |
| 2 | R04, D03, R05, D02 → T03 | 16-20 | G03 24 | Brush Shears | B2: Gale Spire roof |
| 3 | R06 → T04; S01, I01, S02, D07, D08a | 21-25 | G04 29 | surf, fishing (classes) | — |
| 4 | R07 → T05, D04 | 26-30 | G05 34 | climb (class), Quarry Pick | — |
| 5 | R08 → T06, R09, D05 | 30-34 | G06 38 | — | B3: Forgewater Works |
| 6 | R10 → T07 | 34-38 | G07 42 | — | — |
| 7 | R11 → T08, R13, D06, R12 | 38-42 | G08 46 | — | B4: Brazier crater (climax) |
| 8 | back up R11 → D10 → L01 | 44-48 | 51-56 | — | League |
| post | R15, D09, S03, D06c, D08b; T02's Corn Exchange (`t02xc`) | 60-70 | rematches | ride.*, fly | legendary encounters |

The only backtracking is R06 (or the loop R14 → T01 → R03) and the upper 700 m of R11. Leaders faced out of order scale to the badges held, so an ace level names the badge, not the town.

### 3.3 Traversal and key items

The field-abilities section owns how these work. This section fixes where each is earned and what it opens. Every skill is taught in two places (`../COMMS/PokeArena/docs/TRAVEL.md`), and there are no warps (02 §12).

| Id | Tier | Taught at | Second source (harder price) | Opens (grid rule) |
|---|---|---|---|---|
| bike | v1 | any Mart | — | speed; not on tall grass, water, stairs, interiors or dungeon floors |
| surf | v1 | T04 Harbour School | R03 ferryman (badges ≥ 1) | `deep` cells: S01-S03, Glassmere, the reservoir, R01's estuary islets |
| fish | v1 | T04 | T01 mill-pond angler | fishing spots |
| climb | v1 | T05 Climbing School | R12 ledge climber (badges ≥ 2) | climb faces of 1.5-6 m (material 24): D10b, the D06 crater rim, R07 and R09 shortcuts, item ledges |
| k_shears | v1 | T03 woodwright | — | bramble (material 22): D02 inner glade, R06 shortcuts, D08a gate, R01 east-bank orchard |
| k_pick | v1 | T05 quarry master | — | cracked rock (material 23): D04 m2, the D01 sealed chamber, the R08 tarn cave |
| ride.rough / ride.canter | post | T01 paddock | T02 stables | speed |
| ride.snow | post | T07 | D10 camp | deep snow: R15, D09 |
| ride.dune | post | T08 | R12 | dune fields beside R12b and R13 |
| fly | post | L01, after the Champion | I01 bird keeper | free flight; lands on outdoor walkable cells |

A cliff face is more than 0.5 m of rise inside one 0.5 m cell (`TUNE.TERRAIN.CLIFF`). It can only be walked down, so drops make one-way shortcuts. The controls section sets the hop height (01 §2.1).

### 3.4 Reachability (asserted by `tools/adv-check.mjs`)

| Held | Reachable |
|---|---|
| nothing, 0 badges | T01, R01, R02, D01: the slice, two loops, no dead ends |
| badges ≥ 1 | T01-T08, R01-R14, outer D02, D03 floors 1-4, D04 pit and m1, D06a (D05 opens with B3) |
| + surf | S01, S02, I01, D07 (+ D08a with shears) |
| + climb | D06b (with B4), the R07 and R09 shortcuts |
| 8 badges + climb | D10, L01 |
| Champion | `t02xc`, the Corn Exchange (26 §6.2) |
| Champion + ride.snow / surf | R15, D09 / S03, D06c, D08b |

### 3.5 Story slots

These are proposals; the story section owns them.

- **Beats:**
  - B1, at the Old Ring (0 badges).
  - The G1 world change: the Wardens open Kingpost Bridge and clear the Gullcliff rockfall.
  - B2, on the Gale Spire roof (2+ badges).
  - B3, in Forgewater Works (5+).
  - B4, in the Brazier crater (7+).
  - Post-game: the Ringstone sanctum and Rimecirque.
- **Rival fights** (01 says 5): the Old Ring (0 badges), Saddle Stone (2), Gullwharf's net-loft yard (3), the Spillway (5) and the Vantage summit gate (8).

## 4. Places

Sizes are zone boxes in metres (64 m multiples). Paths are main-path lengths measured on the polylines behind Map B; side areas add 20-40 %. Links give the crossing cell. Gym names are proposals for the gym section.

### 4.1 Towns, League, island

| Id | Cells · zone · height | Biome · step | Links | Identity and landmarks |
|---|---|---|---|---|
| T01_BRAMBLEFORD (slice) | 26-28 × 34-36 · `t01` 256×192 · 6 m | vale · 0 (fields 3-5) | E (29,35) R01 · N (27,33) R02 · W (25,35) R14 · beach (27,37) S03 | Home: a farm-and-mill town on the Wend estuary (about 180 × 140 m; 6-8 houses, 2 enterable; 01 §6.2). Lanes bend between paddocks to the green. Watermill; **Threshing Barn** (G01); jetty; mill-pond angler. |
| T02_LANTERNFAIR | 30-34 × 21-23 · `t02` 512×320 · 32 m | basin · 1 | S (33,24) R03 · W (29,22) R05 · N (33,20) R09 · E (35,22) R12 | The hub, a market town straddling the Wend where the four gap roads meet. Quays and three footbridges; at the night market, lanterns float downriver. Bell tower (far landmark); **Market Hall** (G02); the old grain market on the square, which opens after the Champion as the **Corn Exchange** (zone `t02xc`, currency Tallies; 26 §6.2). |
| T03_HOLLOWBOUGH | 16-18 × 20-22 · `t03` 320×320 · 34 m | forest · 2 | E (19,21) R05 · S (17,23) R06 · N (17,19) R07 | Timber town in an autumn wood, with houses cut into six giant hollow trunks. Raised platforms are reached by ramps, with nothing walkable beneath (02 Q5). Sawpit; woodwright; **Great Hollow** (G03). |
| T04_GULLWHARF | 14-18 × 34-36 · `t04` 448×320 · 4 m | coast · 3 | N (16,33) R06 · E (19,35) R14 · quay (16,37) S01 | Harbour of piers and net lofts behind a curved breakwater. Breakwater light (far landmark); fish market; Harbour School; **Drydock** (G04). |
| T05_CAIRNFELL | 14-17 × 4-6 · `t05` 384×320 · 120 m | fell · 4 | S (16,7) R07 · E (18,5) R08 · W (13,5) D04 | Slate-quarry town on a terraced fellside, with a cairn at every junction. Great Cairn; incline railway; Climbing School; quarry master; **Slate Hall** (G05). |
| T06_FORGEWATER | 30-34 × 5-8 · `t06` 448×384 · 84 m | works · 5 | W (29,6) R08 · S (34,9) R09 · E (35,6) R10 · foundry (30,6) D05 | Foundry town on the reservoir's north shore: brick hammer halls and a waterwheel race. Three chimneys (far landmark); promenade; **Crucible** (G06). |
| T07_RIMEWELL | 45-48 × 4-6 · `t07` 384×320 · 150 m | snow · 6 | W (44,5) R10 · S (47,7) R11 · N (47,3) R15 | Snowbound spa town round a warm spring that never freezes. Bathhouses under a steam plume (far landmark); ice-cutters' sheds; **Frost Hall** (G07). |
| T08_KILNRIDGE | 46-49 × 20-22 · `t08` 384×320 · 64 m | canyon · 7 | W (45,21) R12 · N (48,19) R11 · S (48,23) R13 | Potters' town on a dry ridge. Its bottle kilns are fired by volcanic vents, and their smoke is the far landmark. Terracotta roofs, arcades; vent field; **Kiln Yard** (G08). |
| L01_VANTAGE | 54-57 × 7-9 · `l01` 384×320 · 200 m | league · 8 | W (53,8) D10c | The League's walled terrace on the highest rim, overlooking every ring. Twin beacon towers (far landmark); Centre and Mart; four Elite rooms and the Champion's open-air ring (arena modules). |
| I01_DRIFTHOLM | 9-11 × 41-42 · `i01` 256×192 · 4 m | coast · 3 (scaled) | N (11,40) S01 · W (9,40) S02 · S (9,43) D08 | Fishing hamlet under the island's ruined summit: a Centre and the ferryman's store, no gym. Smokehouse; tide pools. |

### 4.2 Routes

| Id | Cells · zones · path | Height | Biome · step · wild | Gate | Links | Identity and landmarks |
|---|---|---|---|---|---|---|
| R01 Wend Meadows (slice) | 29-31 × 31-35 · `r01` 384×576 · 540 m | 4→18 m | vale · 0 · 3-5 | — | T01 (29,35) · R02 at the bridge yard (31,31) · D01b (30,33) · R03 (32,31) | Willow water meadows, reed beds and a weir. The ford (32,34), 300 m below the bridge, leads to an east-bank item pocket. Ends at **Kingpost Bridge**, a covered bridge with the Wardens' gatehouse. |
| R02 Shepherd's Spur (slice) | 26-31 × 29-33 · `r02` 704×512 · 790 m | 8→30→18 m | vale · 0 · 5-8 | — | T01 (27,33) · D01a (28,31) · bridge yard (31,31) | Grazing ridge. Dry-stone walls and sheepfolds climb to the open spur top and the **Old Ring** (SP1), then drop to the bridge yard. Shepherd's bothy (heal). |
| R03 Wardens' Gap | 32-33 × 24-31 · `r03` 192×896 · 700 m | 18→32 m | vale→basin · 1 · 11-15 | bridge: badges ≥ 1 | bridge (32,31) · T02 (33,24) | Ledge road up the river gorge through the south gap, then orchards: the reveal of basin, lake and town. Gorge falls; ferryman. |
| R04 Glassmere North Shore | 24-33 × 13-20 · `r04a` 704×384, `r04b` 512×704 · 1.29 km | 30→92→52 m | basin→fell · 2 · 16-20 | — | R09a (33,16) · D03 (29,14) · R05a (25,20) | Footbridge, reed shore and boathouses, switchbacks to the Gale Spire, then down the Ringwall's inner slope to the west gap. One-way scree chutes run from the spire terrace to the shore. |
| R05 Westgap Road | 19-29 × 21-22 · `r05a` 704×320, `r05b` 704×192 · 1.02 km | 32→52→34 m | basin→forest · 2 · 16-20 | — | T02 (29,22) · R04b (25,20) · D02 (21,19) · T03 (19,21) | Lakeside farm road to the beech saddle of the west gap, then a forest road. **Saddle Stone** clearing; charcoal burners' camp. |
| R06 Sedgefen Boardwalk | 15-17 × 23-33 · `r06a` 384×704, `r06b` 320×704 · 1.05 km | 34→2 m | forest→fen · 3 · 21-25 | shortcuts: shears | T03 (17,23) · T04 (16,33) | Wet alder wood dropping into the fen: boardwalks over peat pools, reed islands, a heron hide, dawn mist. |
| R07 Fellstair | 16-17 × 7-19 · `r07a`, `r07b` 320×768 · 1.25 km | 34→120 m | forest→fell · 4 · 26-30 | shortcut: climb (17,11) | T03 (17,19) · D02 (18,15) · T05 (16,7) | Stone steps up scree and heather to the open fell, with cairns marking the way. Warden hut (16,13) (heal); scree face. |
| R08 High Tarns | 18-29 × 5-6 · `r08a` 704×320, `r08b` 768×320 · 1.15 km | 120→140→84 m | fell · 5 · 30-34 | tarn cave: pick | T05 (18,5) · T06 (29,6) | Windswept moor of peat hags, three tarns and boundary stones. Tarn bothy (23,5) (heal). |
| R09 Wend Gorge | 33-34 × 9-20 · `r09a` 192×768, `r09b` 320×768 · 1.12 km | 32→56→84 m | basin→works · 5 · 30-34 | — | T02 (33,20) · R04a (33,16) · D05 (33,12) · T06 (34,9) | River road into the north gap, switchback stairs up the dam's east abutment beside the Spillway (SP2), then the reservoir quay. **Forgewater Dam** (far landmark); a climb path bypasses the stairs. |
| R10 Pinestair | 35-44 × 4-6 · `r10a` 640×384, `r10b` 640×320 · 950 m | 84→150 m | snow · 6 · 34-38 | — | T06 (35,6) · T07 (44,5) | Snow-laden pines in long switchbacks; frozen falls; first view of the Vantage towers. |
| R11 Rimeglen | 47-48 × 7-19 · `r11a` 320×768, `r11b` 192×832 · 1.22 km | 150→110→64 m | snow→canyon · 7 · 38-42 | D10 gate: badges ≥ 8 | T07 (47,7) · D10a (49,12) · T08 (48,19) | Glacier-cut glen from the snowline through flower meadows to dry upland: three climates on one route. **Vantage camp** (48,12) (heal, League gate). |
| R12 Redrock Canyon | 35-45 × 21-22 · `r12a` 704×320, `r12b` 704×192 · 1.02 km | 32→50→40→64 m | basin→canyon · 7 · 38-42 (often earlier) | — | T02 (35,22) · T08 (45,21) | Through the east gap's red cut into a winding canyon of hoodoos and arches; sandstorms. Needle Arch; ledge climber. |
| R13 Cinder Barrens | 48-51 × 23-29 · `r13` 512×832 · 680 m | 64→90 m | ember · 7 · 38-42 | — | T08 (48,23) · D06a (51,29) | Basalt flows and ash up to Brazier Peak; steaming vent pools, obsidian spikes. |
| R14 Gullcliff Path | 19-25 × 35-36 · `r14` 768×320 · 650 m | 12→30→12 m | coast · 1 · 11-15 | rockfall (24,35): badges ≥ 1 | T01 (25,35) · T04 (19,35) | Clifftop path: gull colony, steps down to a smugglers' cove, a sea-stack arch. |
| R15 Cirque Trail (post) | 46-51 × 2-3 · `r15` 576×320 · 420 m | 150→190 m | snow · post · 60-70 | ride.snow, Champion | T07 (47,3) · D09 (51,2) | Avalanche-scoured trail through deep snow; snow bridge. |
| S01 Reefway | 11-16 × 37-40 · `s01` 704×512 · 650 m | 0 m | coast · 3 · 21-25 | surf | T04 (16,37) · I01 (11,40) | Reef channel with sandbars (fight sites), a wreck and a bell buoy; swimmers on rafts. |
| S02 Driftholm Sound | 5-9 × 40-46 · `s02a` 576×448, `s02b` 384×576 · 870 m | 0 m | coast · 3 · 21-25 | surf | I01 (9,40) · D07a (7,46) | Round the island's west cape under basalt cliffs: sea stacks, a sea arch, kelp beds. |
| S03 Ember Sound (post) | 32-47 × 37-39 · `s03a` 960×384, `s03b` 960×256 · 1.52 km | 0 m | ember · post · 60-70 | surf, Champion | T01 (32,37) · D06c (48,38) | Steaming water along the south-east coast, basalt columns in the sea, and the lava-tube mouth. |

### 4.3 Dungeons and special areas

| Id | Cells · zones (height) | Biome · step · wild | Gate | Links | Identity and landmarks |
|---|---|---|---|---|---|
| D01_RINGBARROW (slice) | 27-30 × 30-33, under R02 · `d01a` 256×192 (20 m), `d01b` 256×256 (10 m) | cave · 0 · 7-9 / 9-11 | sealed chamber: pick | R02 (28,31) → d01a → ramp → d01b → grotto (30,33) → R01 | A barrow under the Old Ring broken into a limestone cave: carved lintels, then wet chambers. 01's two-level cave, with the boss scene in the Lintel Hall. As a through-route it gives the slice a second loop. |
| D02_GLOAMWOOD | 19-22 × 14-18 · `d02` 448×576 (38-46 m) | forest · 2 · 16-20 | inner glade: shears | R05b (21,19) · R07a (18,15) | Old growth so dense the light turns green-gold, with paths between buttress roots; a shortcut from R05 to R07. Heartwood; toadstool ring; hermit's hut. |
| D03_GALE_SPIRE | (29,13) · `d03f1`-`f4` 64×64 (96-120 m), `d03roof` 64×64 (128 m) | ruin · 2 · 16-20 | roof: B2 | R04 (29,14) | Five-storey stone weather tower, vanes still turning, its arcades open to the gale. Rooftop observatory (24 × 18 m fight floor, 01 §6.7). |
| D04_DEEPDELVE | 10-13 × 3-6 · `d04pit` 384×384 (84-120 m), `d04m1`, `d04m2` 256×256 (70, 52 m) | fell→cave · 4 · 26-30 | m2: pick | T05 (13,5) → pit → adit → m1 → winze → m2 | Slate quarry of 3 m benches whose galleries break into old mine workings; the lowest gallery is flooded. |
| D05_FORGEWATER_WORKS | foundry 30-31 × 5-6, dam 31-33 × 12-13 · `d05foundry` 192×128 (84 m), `d05gallery` 192×64 (64 m), `d05spill` 128×128 (56-64 m) | works · 5 · 30-34 | interior: B3 | T06 (30,6) · R09b landing (33,12) · gallery → spill | Hammer and turbine halls, joined to the dam galleries by a cable tunnel. The faction's operation (B3) ends on the **Spillway** (SP2). |
| D06_BRAZIER_PEAK | 50-54 × 29-34, tube 48-49 × 37-38 · `d06a` 448×448 (90-190 m), `d06b` 256×256 (200 m), `d06c` 384×192 (post) | ember · 7 · 38-42 | crater: climb + B4 | R13 (51,29) · faces (52,31) → d06b · S03 → d06c → d06b | Young volcano with ash switchbacks and basalt organ pipes. The crater floor of 1-3 m basalt columns (the B4 site) lies beside a lava lake (mask 1). Plume (far landmark). |
| D07_GLOWTIDE | 6-8 × 44-46 · `d07a`, `d07b` 128×128 (0, 8 m) | cave · 3 · 21-25 | surf | S02b (7,46) · d07a ↔ d07b | Sea caves lit by glowing algae: the **Lagoon** (SP3) and an upper glow pool. |
| D08_RINGSTONE | 8-10 × 43-44 · `d08a` 256×192 (30-46 m), `d08b` 128×128 (post) | ruin · 3 · 21-25 | d08a: shears; d08b: Champion | I01 (9,43) · d08a → d08b | The Founding Ring: a broken amphitheatre of standing stones on the island summit. Its carvings carry the Ring tradition. |
| D09_RIMECIRQUE (post) | 50-53 × 0-2 · `d09` 384×256 (190-230 m) | snow · post · 60-70 | ride.snow + Champion | R15 (51,2) | A glacial cirque of ice cliffs round a frozen tarn; the site of the legendary encounter. |
| D10_VANTAGE_ASCENT | 49-53 × 8-12 · `d10a` 256×256 (110-130 m), `d10b` 320×256 (130-175 m), `d10c` 192×192 (190 m) | cave→snow · 8 · 44-48 | badges ≥ 8; climb in d10b | R11 (49,12) · d10c → L01 (53,8) | The League's trial road: the Echo Hall cave, then the **Ladder Faces** climbed ledge by ledge, then the summit gate. |

## 5. Biome palettes

### 5.1 Presets

- **Light** uses the parameter shape of `lights()` in `src/battle/arenas/kit.ts`. "grove.ts" means that arena theme's exact values.
- **Fog** is colour, near and far at noon. Time of day changes only uniforms (02 §5.4).
- **Grade** is the `Variant` passed to `loadProps()` in `src/world/props.ts`.
- **Ground** lists the material ids from §5.2.
- **Props** use shipped packs first, then at most 2 **new** packs per zone. LGPE generic props appear only by 07 §4.2's `lg` aliases (`lg:tree_a`-`tree_e`, `lg:boulder`, …; 07 §12 bans mainline names in any id), and nothing comes from `camp.glb` (§9).

| Biome | Light · fog | Grade | Ground | Vegetation | Props | Tall grass lo/mid/hi | Particles |
|---|---|---|---|---|---|---|---|
| vale | grove.ts · #cfe4f2 80/380 | plaza | 1 2 3 4 21 | Tree_1-5, Bush_1, Bush_with_Flowers_1, Flower_Group_1-2, `lg:tree_a`-`tree_e`, `lg:flower01`-`02` | Fence_1-2, ChickenCoop_1, House_1, `lg:sign`, `lg:streetlight`; Medieval Village MegaKit cottages; farm pack **new** (mill, barn, silos) | kit default | pollen |
| basin | plaza.ts · #ead3c6 90/420 | plaza | 1 2 3 5 21 | Tree_1-5 in orchard rows, Plant_Big_1-2 | city.glb lamp, bench, fountain, cafe_table/chair, parasol, planter_single, curb, bollard; KayKit Post Lantern | plaza.ts | lantern motes (night) |
| forest | grove.ts, hemi 1.3, sunI 1.8 · #b8cbb4 40/220 (D02 #6f8a6a 25/120) | grove (autumn) | 6 3 7 22 | Pine_1-5, Tree_1-5, Twisted_Tree_1-3, Dead_Tree_1-5, Fern_1, Mushroom_1, `lg:tree_a`-`tree_e` | **camp set** (R05's charcoal burners): the `fantasy` kit's campfire, tent and pot if present (24 §6.2; unverified until download), else `proc` pieces: a stone ring and split logs with `particles()` flames, a cloth ridge tent, a lathe pot. Giant trunks as a procedural lathe with `Bark_NormalTree`'s `userData.bark` | kit default | falling leaves #e3873d |
| fen | grove.ts, sunI 1.9 · #c9d3c4 30/200 | marsh **new** | 11 10 17 21 | Grass_Wispy_1-2 ×1.6 as reeds, Tall_Grass_1, Twisted_Tree, Dead_Tree | boardwalks: kit `chains()` + props.ts `plank()`; arena-props log, driftwood | #3d4a2a/#7d8a46/#c9c98a | midges; pass.ts haze |
| coast | shore.ts · #f1deba 90/450 | shore | 9 10 7 5 17 | Grass_Wispy, Bush_1, palm (island only) | arena-props stack_a-c, driftwood; the forest row's camp set (beach camps); harbour pack **new** (piers, boats, net lofts) | shore.ts | sea spray |
| fell | sky #9fb4e0, ground #c8c0a8, hemi 1.7, sun #fff0dc 2.2, dir (-0.5, 0.8, 0.3) · #c3cbd8 50/300 | plaza | 2 (heather) 8 7 3 | sparse Pine_1-5, Grass_Wispy, Clover, Flower_Single (purple), Rock_Medium, Pebble_* | stack_c standing stones; dry-stone walls as Pebble_Square chains; Medieval Village MegaKit slate houses | #3b4a2e/#7f8f55/#c9c08a | blown seeds |
| works | fell light, fog #b9b4ae 60/320; indoors sky #c4dcff, ground #6f7f94, hemi 1.5, sun #eaf3ff 2.1, dir (-0.35, 0.95, 0.4), ambient 0.12 (plant.ts's work lights, copied as numbers: the `plant` theme and `plant.glb` are never loaded), fog #0b1520 40/140 | plaza | 5 18 3 | sparse Pine, Bush_1 | city.glb kit_* facades, crate, curb, bollard, `tower` as power pylons along the dam line; KayKit Iron Fence; industrial pack **new** (chimneys, pipes, tanks) | #2f4a3a/#5f8a5a/#b8c890 | sparks #ffb060; smoke |
| snow | pass.ts · #aebde0 50/320 | snow | 12 13 7 | Pine_1-5, Dead_Tree_1-5 | crystal_a-c; Medieval Village MegaKit bathhouses; kit `pools()` with crater.ts steam | pass.ts | snowfall; haze |
| canyon | sky #c9d4ee, ground #e9b98a, hemi 1.7, sun #ffd8a8 2.7, dir (0.6, 0.62, 0.3) · #e8c9a0 80/420 | dry **new** | 14 9 3 5 | Dead_Tree_1-5, Twisted_Tree, Bush_1, Grass_Wispy | stack_a-c as hoodoos (×1.5-3); terracotta via `flatMaterial` LightRed/DarkRed; bottle kilns as a lathe | #6b4a24/#b07a3a/#f0c878 | dust |
| ember | crater.ts · #7a3a2c 45/260 | ember | 15 16 7 | Dead_Tree, sparse Grass | basalt_column, obsidian_spikes; crater.ts lava-crack shade | crater.ts | embers, ash |
| cave | sky #3a3f55, ground #1c1a22, hemi 0.9, sun #c8d4ff 0.6, dir (0.2, 1, 0.1), ambient 0.15 · #14121a 12/90 | grove | 19 7 21 23 | Mushroom_1, Fern_1 (in light shafts) | crystal_a-c (emissive), Rock_Medium, `lg:boulder`; dungeon pack **new** (D01 lintels only) | #1e2a2a/#2f6a5a/#7fd0b0 | shaft dust, drips |
| ruin | grove.ts (Spire), shore.ts (island) | plaza / shore | 20 2 7 | Flower_Group, Grass_Wispy, Plant_1 as ivy | Poly Pizza Column, city.glb kit_Trim_Column_*, stack_c menhirs; Medieval Village MegaKit walls (Spire) | shore.ts | petals; wind streaks |
| league | sky #86a8f0, ground #e6e0d4, hemi 1.8, sun #fff4e0 2.6, dir (0.4, 0.85, -0.3) · #c8d6ee 120/560 | plaza; snow edges | 5 20 12 | Pine_1-5 (snow) | city.glb cornice, columns, fountain, lamp; KayKit Post Lantern; banners **new** (cloth quads) | pass.ts | flurries |

Caves have no ceiling. They are terrain shells with walls 8 m or taller under a dark "cave sky" dome, and stalactite props on the wall tops near the camera suggest a roof. Without a ceiling, the explore rig's sphere-cast hits nothing overhead.

### 5.2 Ground materials (the grid's u8 material, 02 §9)

```
1 grass  2 meadow (biome tint)  3 dirt path  4 tilled soil  5 paving  6 forest floor  7 rock (cliff01_com.png)  8 scree (kairiki_rock03.png)
9 sand  10 wet sand/mud  11 peat  12 snow  13 ice  14 red rock  15 ash  16 basalt  17 planks (plank())  18 concrete  19 cave floor
20 ruin flags  21 shallow bed (under a water plane)  22 bramble (gate)  23 cracked rock (gate)  24 climb face (gate; painted handholds)
```

Textured ids sample `public/arena/tex/*` as detail at 4 m tiling. The others are TSL ramps in the style of the shade functions passed to `terrain()` in kit.ts.

### 5.3 New grades in `src/world/props.ts`

`Variant` gains `'marsh' | 'dry'`, with matching cases in `artMaterial()` and `flatMaterial()`:

| Material | marsh | dry |
|---|---|---|
| Leaves_* | #3f5a3a → #9aa860 | #6a6a3a → #c8b878 |
| Grass, Leaves, Flowers | × (0.9, 1.0, 0.8) | × (1.25, 1.05, 0.6) |
| Bark_* | #3a3328 → #7a6a58 | #7a6450 → #d8c4a8 |
| Rocks | #4e5a52 → #9aa59a | #8a5a3a → #e0b080 |
| Fence planks | #6a6a58 / #3a3a30 | #d8b890 / #9a7050 |

### 5.4 Grade A anchors for the encounters section

These are computed from `public/models/sv/index.json` minus `SV_USE_HOME` in `src/engine/models.ts` (112 species, as in 01 §6.1). No species below dex 26 is Grade A (Pidgey, Rattata and Caterpie are B), so early zones lean on dex 26-151.

| Biome | Grade A species |
|---|---|
| vale | Psyduck, Mankey, Doduo, Oddish, Bellsprout, Nidoran♀/♂, Meowth, Farfetch'd, Tauros |
| basin | Slowpoke, Goldeen, Exeggcute, Eevee, Drowzee |
| forest | Gloom, Weepinbell, Venomoth, Pinsir |
| fen | Poliwhirl, Koffing, Gastly |
| coast | Staryu, Seel, Crabrawler, Wimpod, Sandygast, Oricorio, Lapras |
| fell | Geodude, Machop, Cubone, Onix, Clefairy |
| works | Electabuzz, Porygon, Weezing |
| snow | Dewgong, Crabominable |
| canyon | Sandshrew, Diglett, Lycanroc, Marowak |
| ember | Growlithe, Vulpix, Ponyta |
| cave | Zubat, Golbat, Kabuto, Omanyte, Mimikyu |
| ruin | Abra, Mr. Mime |
| league | Dratini, Hitmonlee, Hitmonchan |

## 6. Signature set pieces

An **anchor** is an authored 60 × 44 m layout baked into its zone. When a fight's midpoint falls within the anchor's radius `r`, `cutBox` (02 §6.1) snaps to it and uses its obstacles. Layouts below use `tools/make-arena.mjs`'s shape and obstacle vocabulary, unmirrored, in box-local metres (x east, z south), so each one can be balance-tested as a dev arena first (§9).

They exercise these sim rules:

- **CLIFF:** more than 0.5 m of rise in a cell can be dropped down, never walked up.
- **CLIMB:** one step rises at most 0.6 m.
- **Leaps** (the `leap` moves other than Dig: Fly, Bounce, Dive, Sky Drop, Phantom Force) skip both rules while airborne: `terrainMove`, `groundTick` and `terrainSettle` pass over a fighter while `e.hidden > 0 && e.flying`, so a leap lands on any height. A walking Flying-type obeys CLIFF and CLIMB, because `climbOK` has no type exemption (05 assumption 3).
- **Waves** climb at most 1 m (`WAVE_UP`).
- **The CPU** skips wave and area moves across 1 m of height.
- **Shots** stop where `terrainRay` meets the ground.
- **Lasers** pitch with the crosshair.

**SP1 The Old Ring** (R02, cell (27,30), r 30 m, 0 badges). Two tiers with 1.2 m faces ring a sunken floor. The faces stop waves and low shots; the aisles are the only way up, but you can drop anywhere. Relief is 2.4 m plus the spur shoulder.

```js
tiers(0, 0, { rx: 13, rz: 9 }, [[1.2, 4], [2.4, 4]], { aisles: ['N', 'E', 'S', 'W'], w: 3.4, len: 4 })  // floor 13×9; tier 1 to 17×13; tier 2 to 21×17
for (let k = 0; k < 12; k++) solid(19 * cosd(15 + 30 * k), 15 * sind(15 + 30 * k), 'menhir', 0.75)  // stack_c at 3.2 m, clear of the aisles
log(-14, -11, 3.2, 0.6, 'lintel'); rock(-6, 2, 'rock', 0.8); rock(6, -2, 'rock', 0.8)
pond(0, 0, 2.8); grass(18, 13, 3); grass(-18, 13, 3); grass(18, -13, 3); grass(-18, -13, 3)
```

It hosts rival fight 1 (scripted, `mayLose`), the Ring Keeper (once per game day, scaled) and a territorial group's dusk home.

**SP2 The Spillway** (`d05spill`, r 34 m, 5 badges). Four terraces step downstream, joined by zig-zag stairs. Dropping a level is an escape, climbing back costs a stair run, and lasers trade between levels. Leaps land on any terrace; walkers, fliers included, use the stairs. While the sluices are open the weather is rain.

```js
height = z < -12 ? 7.5 : z < -2 ? 5.0 : z < 8 ? 2.5 : 0      // 2.5 m faces, relief 7.5 m
ramps 3 × 6 m (0.21 m per cell) at x = -27 (7.5→5), +27 (5→2.5), -27 (2.5→0)
solid(-15, -17, 'pier', 1.1); solid(0, -17, 'pier', 1.1); solid(15, -17, 'pier', 1.1)
rock(-8, -7, 'drums', 0.9); rock(10, -6, 'drums', 0.9); rock(-12, 3, 'drums', 0.9); rock(6, 4, 'drums', 0.9)
log(-5, 13, 6, 0.3, 'jib'); pond(-10, -7, 3.5); pond(12, 3, 3.5); pond(0, 12, 4); grass(20, 13, 2.5); grass(-20, -16, 2.5)
mask 1 where z > 18 (plunge pool); weather { flag: 'works.sluices', on: 'rain', off: '' }
```

It hosts the B3 boss, rival fight 4 and two Works trainers.

**SP3 The Lagoon** (`d07a`, r 30 m, surf). Three sandbars sit in a glowing lagoon, and a ford joins the west and centre bars. A deep 4 m channel separates centre from east: walkers, dashes and dodge-jumps stop at its edge, while shots, beams and ungrounded Pokemon (Flying, Levitate, Air Balloon) cross it (§9 `advb.ts`). The channel is blocked by mask 1, not by height, so `advb.ts`'s rule lets fliers over it while SP2's faces still hold them to the stairs. The result is a ranged duel across water, with kelp for cover and a shelf for height.

```js
dune(-17, 2, 11, 8, 0.6); dune(0, -4, 7, 5, 0.5); dune(17, 3, 11, 8, 0.6)
shelf(0, -19, 28, 3, 1.5, { dx: 0, dz: 1, w: 3.4, len: 4 })        // north rim; mask 2 where z < -22 (cave wall)
mask 1 where height < 0.1 m, except the ford pond(-9, -1, 2.5)
solid(-20, 0, 'stack', 1.2); solid(-12, 6, 'stack', 0.9); solid(2, -6, 'stack', 1.0); solid(15, 0, 'stack', 1.2); solid(21, 7, 'stack', 0.9)
log(-18, 8, 3.4, 0.4, 'driftwood'); log(18, -3, 3, -0.3, 'driftwood')
grass(-14, -5, 3); grass(19, 6, 3); grass(0, -10, 2.5); pond(-22, -8, 2.2); pond(14, 9, 2.0)
```

It hosts the grotto guardian (a scripted strong wild Pokemon, scaled) and two swimmers.

**Other fight sites** (not anchored):

| Site | Where | Fight | Layout |
|---|---|---|---|
| Saddle Stone | R05a | rival 2 | beech clearing 50 × 36 m with 0.6 m root ridges |
| Net-loft yard | T04 | rival 3 | yard with crates and drying racks |
| Brazier crater | D06b | B4 | basalt columns 1-3 m with ash ramps |
| Vantage summit gate | D10c | rival 5 | terrace with two 1.5 m plinths |

## 7. Data

```ts
// src/data/adventure/region.json (new, bundled, ≈ 40 KB): the source for adv-bake, adv-check, the ASCII maps and the pause map
interface RegionDef {
  id: 'cirra'; name: 'Cirra'; cell: 100; size: [64, 48];
  caps: number[]; opening: Record<string, [number, number]>;              // §3.1
  league: { trainers: [number, number]; e4: number[]; champ: number };
  biomes: Record<string, BiomeDef>; maps: MapDef[]; links: LinkDef[];
  far: { heights: string; biome: string; landmarks: string };             // public/adventure/region/*
}
type Skill = 'surf' | 'fish' | 'climb' | 'ride.rough' | 'ride.canter' | 'ride.snow' | 'ride.dune' | 'fly';
type Gate = { badges: number } | { skill: Skill } | { item: 'k_shears' | 'k_pick' } | { flag: string };   // all must hold
interface MapDef {
  id: string;                     // T01_BRAMBLEFORD, R01, S01, D01_RINGBARROW, L01_VANTAGE, I01_DRIFTHOLM: stable, never reused
  name: string; kind: 'town' | 'route' | 'sea' | 'dungeon' | 'league' | 'hamlet'; tier: 'slice' | 'v1' | 'post';
  cells: [c0: number, r0: number, c1: number, r1: number]; zones: string[];   // 02 ZoneDef ids
  base: [lo: number, hi: number]; biome: string; step: number;                // step 9 = post-game
  gate?: Gate[]; heal?: [c: number, r: number][]; landmarks: string[]; anchors?: string[];
}
interface LinkDef { a: string; b: string; at: [c: number, r: number]; kind: 'edge' | 'mouth' | 'stairs' | 'water' | 'drop' | 'climb'; oneWay?: true; gate?: Gate[] }
interface BiomeDef {
  light: { sky: string; ground: string; hemi: number; sun: string; sunI: number; dir: [number, number, number]; ambient?: number };
  fog: [color: string, near: number, far: number]; variant: Variant; materials: number[];
  grass: { lo: string; mid: string; hi: string }; packs: string[]; particles: Partial<ParticleOpts>[];
  weather: Record<'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'sandstorm' | 'fog' | 'sun', number>;
}
interface Anchor {                // zone.json anchors[] (new field on 02's ZoneDef)
  id: string; at: [x: number, z: number]; r: number;   // zone-local metres, ≥ 32 m from every zone edge
  box?: [w: number, d: number];                       // default [60, 44]
  obstacles: FieldArena['obstacles'];                 // box-local px (40 px = 1 m), as in arenas.json
  weather?: { flag: string; on: FieldArena['weather']; off: FieldArena['weather'] };
}
```

```json
{ "id": "R01", "name": "Wend Meadows", "kind": "route", "tier": "slice", "cells": [29, 31, 31, 35], "zones": ["r01"],
  "base": [4, 18], "biome": "vale", "step": 0, "landmarks": ["kingpost-bridge", "ford", "weir"] }
{ "a": "R01", "b": "R03", "at": [32, 31], "kind": "edge", "gate": [{ "badges": 1 }] }
{ "a": "D01_RINGBARROW", "b": "R01", "at": [30, 33], "kind": "mouth" }
```

How the data is used:

- **Bake.** The bake copies each map's biome into its zones' `light`, `fog` and `weather`; a zone may override them. A closed gate becomes a mask-2 wall with a prompt, and the zone behind it never preloads.
- **Pause map.** The pause map (02's `map` overlay) draws `far-biome.png` (256 × 192, one colour per Map A class). Visited maps are lit, and Centres, gyms, gates and set pieces are marked. It uses the Z-A kit (`zaHeader`, `zaInfoCard`, `zaPrompts`; `docs/ui/VISUAL-PLAN.md`).

## 8. Authoring rules (checked by `tools/adv-check.mjs`)

1. **Zone size.** Zones are 64 m multiples, at most 0.45 km², with at most 1.8 MB of grid and 6 MB in total (01 §6.6).
2. **Residency.** 02 keeps at most 3 zones resident, preloading at 120 m and unloading 200 m past the edge.
   - Every through-path inside a zone is at least 200 m.
   - Exits to different neighbours are at least 240 m apart.
   - Zones of 128 × 128 m or less (tower floors, gym interiors, D05 and D07 rooms, the `t02xc` Exchange hall) are exempt. They use `preload` 16 m and do not count toward the cap; otherwise the Spire would keep 4 zones resident.
3. **Relief.** Fightable ground has at most 12 m of relief in any 60 × 44 m window (01 §6.7). Steeper ground gets `no-spawn` and no trainer sight lines.
4. **Fight windows.** Windows where wild groups spawn have at least 35 % open cells (02 §6.1) and at most 56 obstacles (the cap is 64).
5. **Water.** On sea routes and in the fen, every spawn point and trainer has at least 30 × 22 m of open walkable cells within 25 m. Rafts are 6 × 6 m of deck cells next to such a bar.
6. **Points of interest.** At least one every 70 m of main path: 15.6 s at 06 C2's default run of 4.5 m/s, close to 01 P5's 15 s, and 10.8 s at the held 6.5 m/s sprint. R01's 540 m therefore needs at least 7 and R02's 790 m at least 11. (The earlier 100 m is 22 s at a run.)
7. **Paths and healing.** Main paths are 4-6 m wide and streets 6-9 m. There is a heal point at least every 1.5 km of path.
8. **Framing.** Open ground between the resident zones and 600 m out is hidden by occluders at least 10 m tall, lies below eye level, or is across water.
9. **One floor per zone.** No walk-under bridges or decks; stacked floors are separate zones (02 §5.3).
10. **Anchors.** Anchors are axis-aligned and at least 32 m from zone edges.
11. **Gates.** Each gate has a visible blocker and an NPC or sign that names the requirement.
12. **Reachability.** A flood fill per ability set, directed through drops, equals §3.4. No pocket below a drop lacks an exit.
13. **Arena themes.** No arena id reachable from adventure data (05's gym grounds, courts and `l01`; the Exchange's arena list, 26 §6.2; any script `battle` op that names an arena) may resolve, through `THEMES[ar.theme ?? ar.id]` in `src/battle/arena.ts`, to a builder that calls `buildLgpe()`. That function (`src/battle/arenas/lgpe.ts`) loads `public/world/maps/<id>.glb` at L41. The check finds such builders by scanning `src/battle/arenas/*.ts` for `buildLgpe(`; today they are `victory`, `plant` and `tower`.

## 9. Changes to existing code and data

| File | Change |
|---|---|
| `src/data/adventure/region.json` **new** | This section as data (§7). |
| `src/data/adventure/tiers.json` (01 §7.3) | `slice.zones` = `["t01","r01","r02","d01a","d01b","g01"]` (D01 has two floors). |
| `src/world/props.ts` | `Variant` adds `'marsh' \| 'dry'`; the §5.3 cases go into `artMaterial()` and `flatMaterial()`. If the `fantasy` kit lacks a campfire, tent or pot, `proc` builders make §5.1's camp set. |
| `tools/lib/terrain-shapes.mjs` **new** (07 §14) | Exports `shelf`, `dune` and `terrainOf`, moved out of `tools/make-arena.mjs`, plus a new `tiers()`. It is pure JS, so `make-arena.mjs`, `tools/lib/terrain.mjs`, the bake and 07's in-browser zone editor all share it. `terrain.mjs` itself cannot serve the browser: it imports gltf-transform through `mapgeo.mjs`. |
| `tools/make-arena.mjs` | Imports those shapes. With `DEV=1` it also writes `oldring`, `spillway` and `lagoon` to `src/data/arenas-dev.json`, which `tools/sync-arenas-ui.mjs` never syncs. Set pieces then pass `sim-check` and `terrain-check` before they are baked. |
| `src/adventure/world/zone.ts` (02 **new**) | `ZoneDef` gains `anchors`, `heal`, `skyline`, `edges[].gate` and `edges[].oneWay`. Residency counts only zones larger than 128 × 128 m (§8 rule 2). |
| `src/adventure/battle/box.ts` (02 **new**) | `cutBox` snaps to an anchor whose `r` holds the fighters' midpoint, and inside the anchor uses its obstacles and weather. If a fighter would fall outside, the box shifts within `r`, else it does not snap. |
| `src/adventure/battle/advb.ts` (02 **new**) | In `clamp(ar, x, y, pad, e)`, a mask-1 deep cell is open for the side whose `ent === e` when its active mon is not `grounded()`: `public/sim/battle.js` line 145 (Flying, Levitate, Air Balloon). When `e` is missing, treat the side as grounded. |
| `src/adventure/world/far.ts` **new** | Skyline sampling in the shade passed to `skyDome()`, and the landmark proxies (§2). |
| `tools/adv-bake.mjs`, `tools/adv-check.mjs` (02 **new**) | Bake: grids with row-delta heights (i8, i16 escape) before gzip, anchors stamped in, skylines, the far layer. Check: the §8 rules. |
| `tools/adv-region-ascii.mjs` **new** | Prints the §2 maps from `region.json`. |
| `src/battle/arena.ts` | Gym and League modules join `THEMES` (gym section; 02 §6.3). |
| `src/battle/arenas/plaza.ts` | When `ar.adv` is set, skip the lattice-tower block (L165-171, `city.get('tower')`). The adventure passes the `plaza` row as `{ ...row, adv: true, name: 'Lanternfair Square' }`, so Battle vs CPU is unchanged. |
| Lanternfair Corn Exchange in T02 (26 §6.2, Q7-Q8; replaces 01 §6.4's facility) | Zone `t02xc`, currency Tallies. Its 17 arenas: the five code-built Battle vs CPU themes `grove`, `shore`, `crater`, `pass` and `plaza` (as Lanternfair Square, tower hidden); the keeper's grounds `g01.k`-`g08.k` (05 §1.3); and the courts `ew`, `en`, `ee`, `es` (05 §3.2). `victory`, `plant` and `tower` are never used in adventure content: they load Let's Go map rips through `buildLgpe()` (§8 rule 13). |
| Not used | `public/world/maps/*.glb` and the `victory`, `plant` and `tower` themes that load them; `../PokeSolo/assets/{field-glb,LGPE-FieldMaps,LGPE-BattleMaps}`, `converted/btl_*` and `tr*`; all of `public/world/camp.glb` (den, tent, campfire and pot: Sword/Shield Wild Area rips, `public/CREDITS.txt`; 07 W11, 24 §6.4). These are mainline places, mainline characters, Dynamax and other games' rips. |

**Other sections.** These edits follow from this section and belong to the sections named; this section does not make them.

| Section | Change |
|---|---|
| 01 §6.4, 11 §3.5, 15 §1.6 and §1.8 | As 26 §10 lists: "Battle Hall" becomes the Lanternfair Corn Exchange and "marks" become Tallies. The facility runs on the 17 arenas above, not the 8 Battle vs CPU layouts, and 11 §3.5's tutors sit in the Exchange. |
| 04 §3.4, 05 §3-§4, 08 §1, §3, §4.2 and assumption 2, 11 §1.2-§1.3, 12 §3.2, 27 §1, 28 §11 | CAPS[8] = 52 (G5). Every number keyed to 8 badges drops by 4: wild 44-48, D10 trainers 47-50, Elite aces 51-54 (`aceBase` 50), Champion ace 56. Post-game numbers stay. 08's `ADVW.CAPS` patch goes. 11's step-8 row becomes Lv 44 → 50: 39,816 / 39,919 EXP, 1,572 per KO, 26 / 26 KOs. 05 re-runs §7 check 1, because a member 4 levels lower may not yet know a level-up move. |
| 04 §4.1 and assumption 8; 05 §1.2 and §7 check 4 | Timings at 06 C2's 4.5 m/s run (§8 rule 6, assumption 2). By this section's path lengths, 04's slice minutes go from 62 / 88 to about 65 / 91. R01 needs 7 points of interest (04 S03 lists 5). 05's hazard fairness rule and course bot assume 6.5 m/s, which is now the sprint. |

## 10. Budget (MB added to the site)

| Item | Slice | v1 |
|---|---|---|
| Zone grids (about 4 MB per km² with delta heights; v1 is about 8.3 km² of zone boxes) | 2.8 | 33 |
| Zone scenes (houses, landmarks, shells) | 3 | 22 |
| New packs (farm, harbour, industrial, dungeon, Medieval Village parts) | 7 | 16 |
| Gym and League arena modules | 1 | 8 |
| Skylines (about 90 × 40 KB), far layer, landmarks | 0.5 | 4.4 |
| Music and ambience (01 §8) | 12 | 35 |
| Data, scripts, dialogue | 0.5 | 2 |
| **Total** | **≈ 27 (cap 40)** | **≈ 120 (cap 150)** |

Post-game zones (R15, S03, D06c, D08b, D09) add about 8 MB, and the `t02xc` Exchange hall 1.25 MB (26 §11): about 9 MB, inside 01's 210 MB.

## 11. If the owner picks Kenora

`tools/adv-import-region.mjs` (01 §9) writes the same `RegionDef` from `kenora.csv`, with game data only (01 §5b). Towns become T01-T16, routes R01-R34, landmarks special maps and paths `LinkDef`s, and `step` comes from Kenora's gym order. That replaces §1-§4. Everything from §3.1 onward that is not a place (the level model, gating vocabulary, palettes, anchors, data, rules, code changes and budget method) applies unchanged.

## 12. Edge cases

- **Seams.** At a cave mouth, gate or dam stair, `cutBox` uses the partner's zone and makes other zones' cells mask 2. Below 35 % open it slides or shrinks (02).
- **Water.** Wild Pokemon in deep water never engage (temperament `swims`). A fight started from a sandbar dismounts the player.
- **Blackout.** At sea or on the island, the player respawns at the last heal; Driftholm has a Centre.
- **Saves.** A position inside a gated area stays valid, because gates only block entry. Drops are directed in the reachability check, so no pocket soft-locks.
- **Weather.** Anchor weather applies only inside its footprint. Indoor zones (caves, tower floors, Works) have weather `{}`, which becomes `''` in fights.
- **Revisits.** At 8 badges R01 spawns at 44-48 (01's scaling). The opening bands apply only at 0 badges.
- **Fences.** Low fences under 1 m are mask 1 in a box, as 02 §6.1 says, so they block walking but not shots.

## Assumptions

1. Section 01's fallback is wanted. §11 covers Kenora if the owner prefers it.
2. Timings use 06 C2's gaits: the default run at 4.5 m/s and the held sprint at 6.5 m/s (01's "R1's 600 m in about 90 s" is a sprint), a bike at 11 m/s (01) and surf at 7 m/s (06 §3.1). R01's 540 m takes 120 s at a run and 83 s at a sprint; R02's 790 m takes 176 s and 122 s. 04 §4.1's slice timeline was set at 6.5 m/s (04 assumption 8). Its critical lane walks about 2.2 km of main path (R01 out, back to T01 from the grotto, and out again; R02 to the Old Ring; D01's through-route), so it takes about 2.5 min longer at a run. The full lane (side areas +30 %) takes about 3.3 min longer. 62 / 88 min becomes about 65 / 91, just past 01 §6.2's 90 (Q11). The controls and field-abilities sections own the speeds.
3. Zones may overlap in x and z at different heights (caves, tower floors, gym interiors), as 02 §5.3 implies.
4. The battle box stays axis-aligned: `setArenaOrigin()` in `src/game/coords.ts` takes `(ar)` today and `(ar, at)` after 02 §5.2, with no yaw either way.
5. Grids cost about 4 MB per km² gzipped with delta-coded heights (02 estimates 3.75).
6. Kenney and KayKit packs are CC0, but their farm, harbour, industrial and dungeon contents are unverified because this task downloaded nothing. The Quaternius Medieval Village MegaKit is already credited in `public/CREDITS.txt`. A web search did not itemise the [Fantasy Props MegaKit](https://quaternius.com/packs/fantasypropsmegakit.html)'s 211 models, so its campfire and tent are unverified; §5.1's camp set falls back to `proc` pieces.
7. No region or place name collides with a mainline or Kenora name. A web search found no Pokemon region called Cirra, only [a fan-art gym leader](https://seracross.deviantart.com/art/Cirra-Flying-Gym-Leader-682869336); the nearest region name is a [fan "Caldera Region" thread](https://bulbagarden.net/threads/pokemon-caldera-region-infodump-thread-what-if-team-magma-won.307871/).

## Open questions

1. Cirra (this section) or Kenora (01 Q1)?
2. G5 keeps 01's 52 at 8 badges, with the League at 51-56. Should the cap rise to 56 for a 55-60 League instead? That needs a step-8 content block: about 20 trainers in a D10 twice the size (§4.3), B4-aftermath trainers on R11 and R13, and 27's `curve` modelling step 8 from that trainer list rather than from a generic step.
3. May the opening ramp (3-5 on R01) replace the 2D 0-badge band of 7-11 in the slice zones?
4. Are two 1-badge checkpoints (Kingpost Bridge and the Gullcliff rockfall) acceptable, or should R14 be open from the start?
5. Should the sea content (S01, S02, I01, D07, D08a) ship in v1 (the budget allows it), or be post-game?
6. Should early zones stop scaling at some step (a `maxStep` per map)?
7. Is rock climbing an avatar skill (as gated here), or 2D-style Bouldering Riding on a mount?
8. Do the town and gym names in §4.1 stand?
9. Should tides open and close D07's entrances by the clock (post-game)?
10. If 33 MB of grids is too much, should the bake store cells more than 12 m from walkable ground at 2 m (about 40 % less)?
11. At the 4.5 m/s default run the slice's full lane comes to about 91 min (assumption 2). Should 01 §6.2's 60-90 min target widen, or should 04 trim the slice's side content to stay under 90?
