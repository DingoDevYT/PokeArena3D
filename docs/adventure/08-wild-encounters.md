# Adventure mode, section 08: Wild Pokemon and encounters

Section 08 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers spawn tables, the spawner, behaviour, awareness, engagement, despawn, shinies, the big **elder** variants and performance caps.
- Two-digit numbers ("01", "19") cite those sections. Short map ids (R04, D07) are 03's `MapDef` ids. **new** marks names that do not exist yet. Line numbers are at 0c8b6836; sim patches anchor on strings, never on line numbers.
- §4's tables were checked by script: species in `src/data/roster.json`, grades from `public/models/sv/index.json` minus `SV_USE_HOME` (`src/engine/models.ts`), evolutions from the 2D `ADV_DEX`. The same checks become §13. Primitive counts in §11 were measured on the shipped GLBs the same way.
- Owned elsewhere and only used here: the clock and its 8 blocks (19 §1), fight triggers and start positions (09 §2), per-object body uniforms (09 B9), sneak throws (10 §6), Repels and item carry (15), gaits and noise (06 §3.1).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| W1 | Visibility | Every wild Pokemon is an actor placed 25-90 m away, out of view. The only hidden one is a tall-grass **lurker**, which rustles 0.7 s before it comes out. The 2D grass roll (`ADVW.grass()` / `pop()`) is dropped | 01 P3: no step counters |
| W2 | Tables | Per 03 area: day, night or all-hours lists, plus surf and fish, over 19 §1.3's 8 blocks (day lists 05-17, night lists 17-05) | 03 §11's Kenora import still fits; one clock owner |
| W3 | Rules | Port of `ADVW.roll / level / evolve / group / queue` (`../COMMS/PokeArena/src/adv-wild.js`); bands from 03 §3.1 | Owner-approved 2D rules |
| W4 | Speed | From the sim's `moveSpeed()` at the same level; a charge never reaches the 6.5 m/s sprint | Same pace in and out of fights; always escapable |
| W5 | Awareness | The model behind 10 §6's `WildAware`: a `noticeT` meter fed by sight, hearing and 06's gaits; walk and creep are the quiet gaits | One model for catching, fleeing and ambushes |
| W6 | Points | Spawn points with habitat bits, baked per zone | No runtime search |
| W7 | Big variants | **Elders**: bigger body and hurtbox (one sim patch, `adventure scale`), level, tier, item, hidden ability; no stat, HP or cooldown change | 01 P1 |
| W8 | Shiny | 1/2048; a TSL palette remap per species | No shiny textures on this PC (searched); no downloads |
| W9 | Grades | Per table at its first-visit band: slice ≥ 70 % A, v1 ≥ 50 %, C only at weight ≤ 5 | 01 §6.1 |
| W10 | Saves | Wild groups are not saved; elders, statics, shiny tallies and the dex are | Small slots |

## 1. What it plugs into

- **2D rules** (02's `tools/import-adv.mjs`): `ADV_TEMPER` `{ t, group, flies?, swims? }` tags 513 roster species and leaves 458 untagged; `ADV_DEX` gives `catchRate`, `evos`, `legendary`; `ADVW.CAPS` takes 03's 56 at 8 badges by a named patch.
- **Sim** (`public/sim/battle.js`): `sendOut()` places a queued member at `m.at` (L519); `cpuPickSwap()` follows `side.queue` (L2164); `moveSpeed()` (L157-164); `cpuThink()` picks a move only when `ai.thinkT` runs out (L2232), while dodging and aiming run every frame.
- **Bodies:** 02's `spawnModel(id, { shared: true })` with 09 B9's per-object toon uniforms (no per-copy materials), and `gait.ts` (walk/run switch at 3.4·√(H/2) m/s, flyer pitch and bank, the gaitless bob); `MonView`'s sleep and dig layers (`src/battle/mon.ts` L266-288); the `gameClips()` names `Wait`, `Idle`, `Walk_Loop`, `Run_Loop`, `Sleep`, `Roar`, `Happy`.
- **Runtime:** 02's 10 Hz wild AI, 2 Hz spawner, `WarmQueue` (one species per 300 ms) and `cutBox()`; 07 §2.3-2.4's `ZoneDef.areas` and `tall` / `nospawn` / `wall` / `shot` flags; 09 §2's `FieldBattle`, built from each actor's spawn-time `ADVP.mon(id, lv)`.

## 2. Data

### 2.1 Time blocks

19 owns the clock and its blocks (19 T3, §1.2-§1.3); this section uses them unchanged. One game minute is 1 s at the default 24-minute day (02 §7).

| Block | sunrise | morning | midday | afternoon | sunset | twilight | midnight | late_night |
|---|---|---|---|---|---|---|---|---|
| Hours | 05-07 | 07-11 | 11-14 | 14-17 | 17-19 | 19-22 | 22-02 | 02-05 |
| List | day | day | day | day | night | night | night | night |

- Day lists cover sunrise to afternoon (05-17) and night lists sunset to late_night (17-05): 19 §1.3's encounter shorthand, 12 h each. The 2D `ADVW.night()` split (20-06) is superseded, as 19 §1.3 says.
- `SpeciesOw.active` (§2.3) in blocks: `day` = sunrise to afternoon, `night` = sunset to late_night, `twilight` = sunrise, sunset and twilight.
- Rules owned elsewhere keep their own hours and do not follow the lists: 11's evolution "day" (06:00-17:59), 15's Dusk Ball (20:00-04:00).
- An entry can narrow itself with `when`.

### 2.2 Encounter tables

```ts
// src/data/adventure/encounters.json (new, bundled, ≈ 30 KB); its types live in src/adventure/world/spawner.ts (new)
import type { Block } from '../core/clock';          // 19 §1.2 owns the 8 blocks; not redeclared here
import type { WxKind as Wx } from './weather';        // 19 §3.2's 8 kinds, 03 §1's weather slots
interface SpawnEntry {
  sp: string; w: number;            // roster id; weight (clear-weather lists sum to 100)
  sub?: string[];                   // 07 ZoneDef.areas names; default: every area of the table
  when?: Block[]; only?: Wx[];      // only: a weather-only entry, outside the 100
  fixed?: true;                     // never level-evolves (Magikarp, Combee)
  group?: [number, number];
}
interface EncounterTable {
  id: string; map: string; zones: string[];           // 'R04', 03 MapDef id, 02 ZoneDef ids
  step: number;                                       // 03 §3.2 step; 9 = post-game
  level?: { opening: [number, number] } | { fixed: [number, number] };   // default wild(badges)
  density: 'sparse' | 'normal' | 'dense'; town?: true;                   // town: passive and skittish only
  day?: SpawnEntry[]; night?: SpawnEntry[]; all?: SpawnEntry[]; surf?: SpawnEntry[]; fish?: SpawnEntry[];
  wx?: Partial<Record<Wx, Record<string, number>>>;   // weight multipliers
  elder?: string;                                     // §10
}
```

```json
{ "id": "R04", "map": "R04", "zones": ["r04a", "r04b"], "step": 2, "density": "normal",
  "day": [{ "sp": "psyduck", "w": 15, "sub": ["shore"] }, { "sp": "electabuzz", "w": 5, "sub": ["shore"] }],
  "fish": [{ "sp": "magikarp", "w": 35, "fixed": true }, { "sp": "dratini", "w": 5 }],
  "wx": { "storm": { "electabuzz": 4 }, "rain": { "poliwhirl": 2 }, "fog": { "gastly": 2 } }, "elder": "boathouse-bolt" }
```

### 2.3 Overworld species facts

```ts
// src/data/adventure/species-ow.json (new, ≈ 12 KB): only rows the derivation gets wrong or lacks
interface SpeciesOw {
  id: string; t: 'passive' | 'skittish' | 'aggressive' | 'territorial'; group: [number, number];   // group ≤ 6
  move: 'walk' | 'hop' | 'hover' | 'buzz' | 'fly' | 'swim'; home: 'land' | 'shore' | 'water' | 'burrow' | 'roost';
  active: 'day' | 'night' | 'twilight' | 'always';   // listed outside these hours, it spawns asleep
  traits?: ('graze' | 'sleepy' | 'lurk' | 'teleport' | 'curious' | 'glow')[];
  shiny?: { hue: number; sat: number; val: number; skip?: string[] };   // §9
}
```

**Derivation:** `t` and `group` from `ADV_TEMPER`; `move` from the roster `arch` (`fish`, or `serpent`/`tentacle` with `swims` → swim; `flyer` → fly; `buzz` → buzz; `floater` → hover; `bounce` → hop; else walk); `home` water for `swims`, else land; `active` always in caves and interiors, else day. Rows for the 74 table species with no 2D tag, and corrections:

| | Species (group, traits) |
|---|---|
| aggressive | Arbok, Victreebel (1, lurk); Weepinbell (1-2, lurk); Spinarak, Ariados (1-2, lurk, night); Crabominable, Electabuzz, Hitmonlee, Hitmonchan, Magmar, Magmortar, Pinsir (1); Crabrawler, Kabutops (1-2, shore); Electrode (1-2); Spearow (2-4); Fearow, Gligar (1-2) |
| territorial | Farfetch'd, Kangaskhan, Marowak, Mimikyu, Avalugg (1); Nidoran♂, Nidorino, Donphan (1-2); Omastar, Poliwrath (1, shore); Seaking (1-2); Dragonite (1) |
| skittish | Doduo (2-3, graze), Dodrio (1-2, graze), Nidoran♀ (2-3, graze), Nidorina (1-2), Bellsprout (1-2, lurk), Cubone (1-2), Furret (1-2), Kabuto (1-3, shore), Dratini (1, shore), Dunsparce (1, burrow), Ledyba (2-4), Yanma (1-3), Oricorio (2-3), Eevee (1, curious), Chansey, Jolteon, Flareon (1) |
| passive | Goldeen (2-4), Lapras (1-3), Dragonair (1): water. Seel (2-4), Dewgong (1-3), Omanyte (1-3), Poliwag (2-4), Poliwhirl (1-3): shore. Koffing (2-3), Weezing (1-2), Magnemite (2-4), Magneton (1-2), Porygon (1). Exeggcute (1-3, graze), Camerupt (1-2, graze), Caterpie (1-3, graze), Snorlax (1, sleepy), Butterfree (1-3), Paras (2-3, lurk), Jigglypuff (1-2, curious, night), Drowzee, Hypno (1, night), Jynx (1-2), Mr. Mime, Magcargo, Torkoal, Shuckle (1) |
| corrections | Psyduck, Slowbro, Staryu and Starmie get home shore (2D marks them water-only). Staryu and Chinchou get glow and night. Slowpoke: sleepy. The Abra line: teleport. Zubat and Golbat: roost in caves, night outdoors. Diglett, Dugtrio, Sandshrew, Sandslash, Onix, Trapinch and Larvitar: burrow. Tauros, Ponyta, Rapidash, the Mareep line, Stantler, Swinub, Piloswine, Numel and Phanpy: graze. Oddish, Ekans and Croagunk: lurk. Meowth, Clefairy and Pikachu: curious |
| hours | Night: the Oddish and Gastly lines, Hoothoot, Noctowl, Clefairy, Venonat, Venomoth, Murkrow, Misdreavus, Houndour, Houndoom, Sneasel, Stunky. Twilight: Meowth, Persian, Growlithe, Vulpix, Ninetales, the Abra line |

### 2.4 Wild held items (15 §5.3 carry)

8 % of members hold an item, rolled into `set.item` at spawn. A KO puts it in the bag; a catch keeps it held. 15 gave the vale and cave tables; these fill the rest, keeping 15's limits: consumables ≥ 70, treasures ≤ 30, and a mean sell value per spawn ≤ 40 × (step + 1).

| Biome | Carry table |
|---|---|
| basin | Oran 40, Pecha 15, Sitrus 10, Cheri 10, Lantern Glass 20, Tiny Mushroom 5 |
| coast | Oran 40, Pecha 15, Cheri 15, Pearl 25, Big Pearl 5 |
| forest | Oran 35, Chesto 20, Pecha 15, Lum 5, Tiny Mushroom 20, Big Mushroom 5 |
| fen | Pecha 30, Oran 25, Chesto 15, Tiny Mushroom 20, Big Mushroom 10 |
| fell | Oran 35, Rawst 15, Cheri 15, Sitrus 10, Stardust 20, Ring Shard 5 |
| works | Oran 30, Cheri 25, Rawst 15, Stardust 20, Nugget 10 |
| snow | Aspear 30, Oran 25, Sitrus 15, Stardust 20, Star Piece 10 |
| canyon | Oran 30, Rawst 20, Sitrus 20, Kiln Sherd 20, Rare Bone 10 |
| ember | Rawst 35, Oran 20, Sitrus 15, Stardust 15, Rare Bone 10, Nugget 5 |
| ruin | Oran 30, Persim 20, Sitrus 20, Ring Shard 20, Stardust 10 |
| league | Sitrus 35, Lum 20, Oran 15, Star Piece 20, Nugget 10 |

`ADV_DEX.held` is not used (11 §7.3 left it to this section). Elders hold their own item (§10.1).

## 3. Levels and rolls

```
lv     = opening band (03 §3.1, at 0 badges) | fixed band (post-game) | rnd(CAPS[b] − 8 .. CAPS[b] − 4)
       + (w ≤ 5 ? 2 : w ≤ 14 ? 1 : 0)                  // ADVW.BONUS by band
member = min(max(lv, top), lv + rnd(0..2))              // ADVW.group
form   = fixed ? sp : ADVW.evolve(sp, lv)               // plain level evolutions into species with a model
```

- **Roll.** Keep the block's entries that fit the point (sub-area, `when`, `only`), apply `wx`, then draw. A species whose model fails is re-rolled up to 4 times.
- **Filters.**
  - While `!has.partner`, only passive and skittish entries can roll (04 §6).
  - While a Repel runs (15 §1.4), entries whose band top is below the lead's level don't spawn within 60 m, and such groups within 30 m turn skittish.
- **Badges** affect new spawns only. Re-entering a zone re-rolls it.
- **Revisits** evolve forms: R01 at 8 badges spawns Lv 48-52 Golduckᴮ and Primeapeᴮ. The 8-badge Grade A share is reported, never failed.

## 4. Spawn tables

**Reading them.** Clear-weather lists sum to 100; the weight sets the band (≥ 25 common, 15-24 uncommon, 6-14 rare +1 Lv, ≤ 5 top-rare +2 Lv). "A→B": the area's band evolves some or all of the group. ᴮ = Grade B (HOME rig, procedural walk); unmarked = Grade A; no entry is Grade C. Dens.: S sparse, N normal, D dense. A % = Grade A share of land spawns at the step band, weighting the day and night lists 12 h each (§2.1), "/ n" for surf. Fish lists roll only for the rod. ″ = as day. Letters after a weight are sub-areas (07 `ZoneDef.areas`): R01 b reed beds (`r01.reeds`); R03 a gorge, b orchards; R04 a `r04a` shore, b `r04b` slope; R05 a farm road, b forest; R06 a alder wood, b fen; R07 a forest, b fell; R11 s snowline (`r11a`), m meadows (both), d dry upland (`r11b`).

### 4.1 Vertical Slice

| Area | Step · Lv | Dens. | Day 05-17 | Night 17-05 | Water | A % |
|---|---|---|---|---|---|---|
| T01 fields | 0 · 3-5 | S | Meowth 30, Psyduck 25, Nidoran♀ 15, Nidoran♂ 15, Doduo 10, Farfetch’d 5. rain: Psyduck ×2 | Oddish 45, Meowth 25, Psyduck 15, Hoothootᴮ 10, Nidoran♂ 5 | fish: Goldeen 55, Magikarpᴮ 40, Slowpoke 5 | 95 |
| R01 | 0 · 3-5 | N | Psyduck 25, Doduo 20, Mankey 10 b, Caterpieᴮ 10 b, Bellsprout 8 b, Pidgeyᴮ 8, Nidoran♀ 7, Nidoran♂ 7, Farfetch’d 5. rain: Psyduck ×2, Doduo ×0.5 | Oddish 35, Bellsprout 20 b, Mankey 15 b, Psyduck 15, Hoothootᴮ 10, Abra 5 | surf: Psyduck 45, Goldeen 45, Slowpoke 10; fish: Goldeen 45, Magikarpᴮ 40, Psyduck 10, Slowpoke 5 | 86 / 100 |
| R02 | 0 · 5-8 | N | Doduo 25, Geodude 20, Machop 15, Mankey 10, Nidoran♂ 10, Spearowᴮ 10, Tauros 5, Eevee 5. fog: Gastly ×2; rain: Doduo ×0.5 | Clefairy 25, Zubat 20, Geodude 15, Oddish 15, Gastly 10, Drowzee 10, Abra 5 | - | 95 |
| D01 d01a | 0 · 7-9 | N | all hours: Zubat 30, Cubone 20, Gastly 20, Geodude 15, Diglett 10, Mimikyu 5 | ″ | - | 100 |
| D01 d01b | 0 · 9-11 | N | all hours: Zubat 25, Geodude 20, Psyduck 15, Clefairy 15, Kabuto 10, Omanyte 10, Parasᴮ 5 | ″ | fish: Goldeen 50, Magikarpᴮ 45, Omanyte 5 | 95 |

### 4.2 Region v1

| Area | Step · Lv | Dens. | Day 05-17 | Night 17-05 | Water | A % |
|---|---|---|---|---|---|---|
| R03 | 1 · 11-15 | N | Slowpoke 20, Exeggcute 15 b, Geodude 15 a, Bellsprout 15 b, Mankey 10 b, Pidgeyᴮ 10, Butterfreeᴮ 5 b, Ledybaᴮ 5 b, Chansey 5 b. rain: Psyduck +15 (banks) | Oddish 25, Hoothootᴮ 15, Drowzee 15, Slowpoke 15, Jigglypuff 10 b, Zubat 10 a, Venonatᴮ 5 b, Abra→Kadabra 5 | surf: Psyduck 40, Goldeen 35, Slowpoke 20, Seaking 5; fish: Goldeen 45, Magikarpᴮ 40, Poliwagᴮ 10, Slowpoke 5 | 80 / 100 |
| R14 | 1 · 11-15 | N | Wingullᴮ 20, Seel 15, Staryu 15, Sandygast 15, Krabbyᴮ 10, Spearowᴮ 10, Wimpod 10, Crabrawler 5. storm: Wingull ×0.3 | Staryu 25, Sandygast 20, Wimpod 15, Zubat 15, Gastly 10, Krabbyᴮ 10, Shellderᴮ 5 | surf: Tentacoolᴮ 45, Seel 30, Staryu 20, Lapras 5; fish: Magikarpᴮ 40, Krabbyᴮ 30, Horseaᴮ 25, Staryu 5 | 73 / 55 |
| T02 commons | 1 · 11-15 | S | Psyduck 30, Meowth 30, Pidgeyᴮ 20, Eevee 10, Pikachuᴮ 10 | Meowth 25, Gastly 25, Drifloonᴮ 30, Hoothootᴮ 10, Misdreavusᴮ 10 | fish: Goldeen 45, Magikarpᴮ 40, Slowpoke 15 | 60 |
| R04 | 2 · 16-20 | N | Psyduck 15 a, Poliwhirl 15 a, Geodude 15 b, Slowpoke 10 a, Doduo 10 b, Machop 10 b, Ponyta 10 b, Spearowᴮ→Fearowᴮ 10 b, Electabuzz 5 a. storm: Electabuzz ×4; rain: Poliwhirl ×2; fog: Gastly ×2 | Oddish 20 a, Clefairy 15 b, Zubat 15 b, Drowzee 15, Hoothootᴮ→Noctowlᴮ 15, Gastly 10, Kadabra 10 b | surf: Goldeen 50, Psyduck 25, Slowpoke 20, Lapras 5; fish: Goldeen 45, Magikarpᴮ 35, Poliwagᴮ 15, Dratini 5 | 88 / 100 |
| R05 | 2 · 16-20 | N | Exeggcute 15 a, Bellsprout 15 b, Tauros 10 a, Growlithe 10 b, Pinsir 10 b, Mankey 10 b, Pikachuᴮ 10 a, Furretᴮ 5 a, Combeeᴮ 5 a, Eevee 5 b, Farfetch’d 5 a. sun: Growlithe ×1.5 | Oddish 20, Venonatᴮ 15 b, Hoothootᴮ→Noctowlᴮ 15, Gastly 15, Growlithe 10 b, Drowzee 10, Murkrowᴮ 5 b, Spinarakᴮ→Ariadosᴮ 5 b, Vulpix 5 b | - | 70 |
| D02 | 2 · 16-20 | D | Oddish 20, Weepinbell 15, Parasᴮ 10, Shroomishᴮ 5, Pinsir 10, Heracrossᴮ 10, Venonatᴮ 10, Gloom 10, Teddiursaᴮ 5, Eevee 5. fog: Misdreavus ×2 | Venomoth 15, Gastly 15, Gloom 15, Oddish 15, Misdreavusᴮ 15, Noctowlᴮ 10, Mimikyu 10, Murkrowᴮ 5 | - | 65 |
| D03 f1-f4 | 2 · 16-20 | S | all hours: Kadabra 20, Natuᴮ 15, Drifloonᴮ 15, Pidgeyᴮ→Pidgeottoᴮ 15, Zubat 15, Mr. Mime 10, Gastly 10. night: Gastly ×2, Pidgey line ×0.3 | ″ | - | 55 |
| R06 | 3 · 21-25 | N | Poliwhirl 20 b, Koffing 15 b, Gloom 10 a, Weepinbell 10 a, Quagsireᴮ 10 b, Yanmaᴮ 10 b, Croagunkᴮ 10 b, Arbokᴮ 5 b, Farfetch’d 5 b, Victreebel 5 a. dawn fog: Gastly ×2, Misdreavus ×2; rain: Poliwhirl ×2, Quagsire ×2 | Gastly→Haunter 25, Koffing 15 b, Poliwhirl 15 b, Venomoth 10 a, Grimerᴮ 10 b, Noctowlᴮ 10 a, Misdreavusᴮ 10, Masquerainᴮ 5 b | fish: Poliwagᴮ→Poliwhirl 40, Goldeen 30, Barboachᴮ 20, Dratini 5, Feebasᴮ 5 | 65 |
| S01 | 3 · 21-25 | N | Seel 25, Staryu 20, Wimpod 15, Sandygast 15, Krabbyᴮ 15, Wingullᴮ→Pelipperᴮ 10 | Staryu 30, Sandygast 20, Wimpod 20, Krabbyᴮ 15, Shellderᴮ 10, Chinchouᴮ→Lanturnᴮ 5 | surf: Tentacoolᴮ 30, Staryu 20, Seel 20, Horseaᴮ 15, Lapras 10, Gyarados 5; fish: Magikarpᴮ 35, Horseaᴮ 25, Staryu 20, Shellderᴮ 15, Omanyte 5 | 73 / 55 |
| S02 | 3 · 21-25 | S | Wingullᴮ→Pelipperᴮ 35, Oricorio 20, Wimpod 15, Sandygast 15, Staryu 15 | Staryu 30, Sandygast 25, Wimpod 20, Zubat→Golbat 15, Wingullᴮ→Pelipperᴮ 10 | surf: Tentacoolᴮ 25, Seel 25, Lapras 15, Chinchouᴮ 15, Staryu 10, Starmie 10; fish: Magikarpᴮ 30, Horseaᴮ 25, Remoraidᴮ→Octilleryᴮ 20, Staryu 15, Gyarados 5, Kabuto 5 | 78 / 60 |
| I01 tide pools | 3 · 21-25 | S | Staryu 25, Shellderᴮ 20, Krabbyᴮ 20, Wimpod 15, Corsolaᴮ 10, Slowpoke 10 | Staryu 35, Wimpod 20, Sandygast 20, Shellderᴮ 15, Chinchouᴮ 10 | - | 63 |
| D07 | 3 · 21-25 | N | all hours: Zubat→Golbat 25, Kabuto 15, Omanyte 15, Staryu 15, Wimpod 10, Chinchouᴮ 10, Mimikyu 5, Sandygast 5 | ″ | surf: Chinchouᴮ 30, Staryu 20, Omanyte 15, Kabuto 15, Lapras 10, Shellderᴮ 10 | 90 / 60 |
| D08 d08a | 3 · 21-25 | S | Kadabra 20, Mr. Mime 15, Clefairy 15, Natuᴮ→Xatuᴮ 15, Bronzorᴮ 15, Oricorio 10, Sandygast 10 | Clefairy 25, Gastly→Haunter 20, Kadabra 15, Misdreavusᴮ 15, Bronzorᴮ 15, Mimikyu 10 | - | 70 |
| R07 | 4 · 26-30 | N | Graveler 20 b, Machop→Machokeᴮ 15 b, Ponyta 15 b, Cubone→Marowak 15 b, Onix 10 b, Weepinbell 10 a, Pinsir 5 a, Dunsparceᴮ 5 a, Tauros 5 b | Clefairy 20 b, Golbat 15, Gloom 15 a, Haunter 15, Hypno 15, Noctowlᴮ 10, Jigglypuff 5 a, Graveler 5 b | - | 88 |
| D04 pit | 4 · 26-30 | N | Graveler 25, Machop→Machokeᴮ 20, Onix 15, Dugtrio 15, Rhyhornᴮ 10, Cubone→Marowak 10, Larvitarᴮ→Pupitarᴮ 5 | Graveler 25, Golbat 20, Onix 15, Dugtrio 15, Cubone→Marowak 10, Machop→Machokeᴮ 10, Clefairy 5 | - | 83 |
| D04 m1, m2 | 4 · 26-30 | N | all hours: Golbat 25, Graveler 20, Onix 15, Kabuto 10, Omanyte 10, Magnemiteᴮ→Magnetonᴮ 10, Sableyeᴮ 5, Mimikyu 5 | ″ | fish: Goldeen 40, Poliwhirl 40, Omanyte 15, Gyarados 5 | 85 |
| R08 | 5 · 30-34 | S | Ponyta 20, Doduo→Dodrio 15, Nidorina 10, Nidorino 10, Tauros 10, Graveler 10, Psyduck→Golduckᴮ 10, Ampharosᴮ 10, Swabluᴮ→Altariaᴮ 5. fog: Gastly ×2; rain: Psyduck line ×2 | Clefairy 20, Haunter 15, Golbat 15, Hypno 15, Noctowlᴮ 10, Nidorina 5, Nidorino 5, Stunkyᴮ→Skuntankᴮ 10, Kadabra 5 | fish: Goldeen→Seaking 40, Poliwhirl 25, Magikarpᴮ 25, Poliwrath 5, Dragonairᴮ 5 | 80 |
| R09 | 5 · 30-34 | N | Slowpoke 15, Psyduck→Golduckᴮ 15, Graveler 15, Magnetonᴮ 15, Electabuzz 10, Machokeᴮ 10, Electrodeᴮ 10, Porygon 10, Jolteon 10 (storm only). storm: Electabuzz ×3 | Golbat 20, Haunter 15, Koffing 15, Grimerᴮ 15, Hypno 10, Magnetonᴮ 10, Murkrowᴮ 10, Slowpoke 5 | surf: Goldeen→Seaking 40, Psyduck→Golduckᴮ 30, Slowpoke 30; fish: Magikarpᴮ 40, Goldeen→Seaking 30, Poliwhirl 20, Dragonairᴮ 5, Gyarados 5 | 62 / 88 |
| D05 halls | 5 · 30-34 | S | all hours: Electabuzz 20, Porygon 20, Koffing 20, Magnetonᴮ 20, Electrodeᴮ 10, Grimerᴮ 10 | ″ | - | 60 |
| R10 | 6 · 34-38 | N | Dewgong 15, Crabominable 15, Tauros 10, Piloswineᴮ 15, Sneaselᴮ 10, Snoruntᴮ 10, Delibirdᴮ 5, Stantlerᴮ 5, Drampa 5, Snorlax 5, Kangaskhan 5. snow: Snorunt ×2, Piloswine ×1.5 | Clefairy 20, Dewgong 15, Sneaselᴮ 15, Snoruntᴮ 15, Haunter 10, Golbat 10, Jynxᴮ 10, Ninetales 5 | - | 58 |
| R11 | 7 · 38-42 | N | Dewgong 10 s, Crabominable 10 s, Piloswineᴮ 10 s, Gloom 5 m, Vileplume 5 m, Butterfreeᴮ 10 m, Ponyta→Rapidash 10 m, Tauros 10 m, Sandslash 10 d, Marowak 10 d, Lycanroc 5 d, Kangaskhan 5 m | Clefairy 15, Sneaselᴮ 10 s, Haunter 15, Golbat 15, Hypno 10, Noctowlᴮ 10, Houndoomᴮ 10 d, Persian 10 d, Ninetales 5 d | - | 75 |
| R12 | 7 · 38-42 | N | Sandslash 20, Dugtrio 15, Marowak 15, Rockruffᴮ 15, Graveler 10, Onix 10, Vibravaᴮ 5, Gligarᴮ 5, Donphanᴮ 5. sandstorm: Sandslash ×2, Dugtrio ×2, Vibrava ×3; sun: Marowak ×1.5 | Houndoomᴮ 20, Sandslash 15, Rockruffᴮ 15, Golbat 15, Marowak 10, Persian 10, Skarmoryᴮ 10, Hypno 5 | - | 63 |
| R13 | 7 · 38-42 | N | Ponyta→Rapidash 20, Growlithe 15, Vulpix 15, Magmarᴮ 10, Magcargoᴮ 10, Cameruptᴮ 10, Weezing 10, Torkoalᴮ 5, Oricorio 5, Flareon 10 (harsh sun only). sun: every Fire entry ×1.5 | Vulpix 20, Growlithe 15, Houndoomᴮ 15, Magmarᴮ 10, Weezing 10, Haunter 10, Golbat 10, Ninetales 5, Arcanine 5 | - | 70 |
| D06 d06a | 7 · 38-42 | N | all hours: Graveler 20, Onix 15, Ponyta→Rapidash 15, Magmarᴮ 15, Magcargoᴮ 10, Weezing 10, Torkoalᴮ 5, Growlithe 5, Golem 5 | ″ | - | 70 |
| D10 d10a | 8 · 48-52 | N | all hours: Golbat 20, Graveler 15, Onix 15, Machokeᴮ 10, Marowak 10, Kabutops 10, Omastar 10, Mimikyu 5, Dragonairᴮ 5 | ″ | - | 85 |
| D10 d10b | 8 · 48-52 | S | Fearowᴮ 15, Rapidash 10, Hitmonlee 10, Hitmonchan 10, Dragonairᴮ 10, Graveler 10, Pidgeotᴮ 10, Rockruffᴮ 10, Kangaskhan 5, Snorlax 5, Electabuzz 5 | Clefairy 20, Golbat 15, Haunter 15, Sneaselᴮ 15, Hypno 10, Noctowlᴮ 10, Hitmonlee 5, Hitmonchan 5, Dragonairᴮ 5 | - | 63 |
| D10 d10c | 8 · 48-52 | S | all hours: Dewgong 20, Crabominable 15, Dragonairᴮ 15, Rapidash 10, Hitmonlee 10, Hitmonchan 10, Clefairy 5, Clefable 5, Snorlax 5, Dragonite 5 | ″ | - | 85 |
| T03 commons | 2 · 16-20 | S | Exeggcute 35, Oddish 25, Eevee 15, Pinecoᴮ 15, Sunkernᴮ 10 | Oddish 35, Hoothootᴮ→Noctowlᴮ 30, Venonatᴮ 20, Eevee 15 | - | 63 |
| T04 commons | 3 · 21-25 | S | Wingullᴮ→Pelipperᴮ 35, Slowpoke 30, Meowth 20, Krabbyᴮ 15 | Meowth 35, Slowpoke 30, Staryu 20, Shuckleᴮ 15 | - | 68 |
| T05 commons | 4 · 26-30 | S | Graveler 40, Nidorina 20, Nidorino 20, Doduo 20 | Clefairy 40, Graveler 30, Golbat 15, Hypno 15 | - | 100 |
| T06 commons | 5 · 30-34 | S | Psyduck→Golduckᴮ 30, Persian 30, Magnetonᴮ 25, Electrodeᴮ 15 | Persian 30, Koffing 30, Magnetonᴮ 25, Grimerᴮ 15 | - | 54 |
| T07 commons | 6 · 34-38 | S | Dewgong 35, Piloswineᴮ 20, Delibirdᴮ 20, Snorlax 15, Snoruntᴮ 10 | Dewgong 35, Snoruntᴮ 30, Clefairy 20, Delibirdᴮ 15 | - | 53 |
| T08 commons | 7 · 38-42 | S | Sandslash 35, Dugtrio 25, Cameruptᴮ 25, Vulpix 15 | Vulpix 35, Persian 30, Cameruptᴮ 20, Sandslash 15 | - | 78 |

### 4.3 Post-game

| Area | Step · Lv | Dens. | Day 05-17 | Night 17-05 | Water | A % |
|---|---|---|---|---|---|---|
| R15 | post · 60-70 | S | Dewgong 20, Crabominable 15, Mamoswineᴮ 15, Abomasnowᴮ 15, Weavileᴮ 10, Lapras 10, Drampa 5, Snorlax 5, Dragonite 5 | Dewgong 20, Weavileᴮ 20, Froslassᴮ 15, Glalieᴮ 15, Clefable 15, Abomasnowᴮ 10, Dragonite 5 | - | 50 |
| D09 | post · 60-70 | S | all hours: Dewgong 25, Cloysterᴮ 20, Avaluggᴮ 15, Lapras 15, Froslassᴮ 15, Glalieᴮ 10 | ″ | - | 40 |
| S03 | post · 60-70 | S | Pelipperᴮ 30, Magcargoᴮ 20, Torkoalᴮ 15, Palossandᴮ 15, Oricorio 10, Golisopodᴮ 10 | Starmie 30, Magcargoᴮ 20, Golisopodᴮ 20, Palossandᴮ 15, Crobatᴮ 15 | surf: Tentacruelᴮ 25, Starmie 20, Gyarados 15, Lapras 15, Mantineᴮ 15, Wailordᴮ 10 | 20 / 50 |
| D06 d06c | post · 60-70 | S | all hours: Magcargoᴮ 20, Golem 15, Rapidash 15, Magmortarᴮ 15, Cameruptᴮ 10, Arcanine 10, Ninetales 10, Torkoalᴮ 5 | ″ | - | 50 |
| D08 d08b | post · 60-70 | S | all hours: Alakazam 20, Mr. Mime 15, Clefable 15, Gengar 15, Xatuᴮ 10, Bronzongᴮ 10, Mimikyu 10, Drampa 5 | ″ | - | 80 |

**No wild spawns:**
- gym zones `g01`-`g08`, L01, the D03 roof, the D05 office and gallery, the D06b crater floor, and house interiors.
- D05's `d05spill` uses R09's surf list.
- D01's Onix is 04's scripted boss.

### 4.4 Totals

| Scope | Count | Grade A |
|---|---|---|
| Vertical Slice | 31 species (32 with D01's Onix); 01 asks ≥ 20 | every table ≥ 86 % (R01, with Caterpie) |
| Region v1 (slice + v1 tables) | 168 distinct species; 01 §10 asks ≥ 150 | every table ≥ 50 %; lowest T07 53 %, T06 54 %, D03 55 % |
| Post-game | adds 17 | no floor (S03 20 %, D09 40 %) |

Every zone has ≤ 12 species per half-day (land, surf and elder at its step band): the warm-up cap of 02 §5.4.

### 4.5 Model notes and substitutions

- **Early species.** Pidgey, Spearow, Rattata and Caterpie are Grade B (nothing below dex 26 is A, 03 §5.4), so early lists lean on Doduo, the Nidoran, Meowth, Oddish and Psyduck; Pidgey and Spearow stay ≤ 10 as flyers.
- **Slice evolution.** Every other slice species evolves at Lv 16 or later, by an item, or not at all, and 01 §6.2 keeps item evolutions out of the slice (they arrive in v1, 01 §6.3). At 0 badges 27 §1 pays full EXP to Lv 9 and ×0.1 above 13, so without help the first evolution lands about two badges in, against 01 §2.2's 2-3 per session. R01's Caterpieᴮ (10, reed beds, Lv 4-6) fixes that inside the slice's rules: Metapodᴮ at 7, Butterfreeᴮ at 10. Every level evolver at Lv ≤ 14 with a model is Grade B or C (Caterpie, Weedle, Wurmple, Kricketot, Scatterbug, Starly …, checked against `ADV_DEX`), so this spends part of 01 §6.1's 30 % Grade B allowance: R01's day list is 82 % A. If the owner moves item evolutions into the slice, a Moon Stone also works: Clefairy is R02 night 25 and d01b 15, and Clefable is Grade A (Open question 11; §12's rows for 15).
- **Grade B slots** go to flyers, floaters, fish and buzzers first (Hoothoot, Wingull, Drifloon, Magnemite, Tentacool, Horsea), where `gait.ts`'s gaitless layer looks natural; Grade B walkers stay ≤ 15.
- **`SV_USE_HOME`** makes Poliwag, Krabby, Venonat, Magmar, Magikarp, Shellder, Golduck, Primeape and Machoke Grade B: Poliwhirl and Venomoth are listed directly, Crabrawler and Wimpod carry the coast, Growlithe, Vulpix and Ponyta the ember zones.
- **Ice** has 3 Grade A species (Dewgong, Crabominable, Lapras); R10, R11 and T07 add cold-hardy Tauros, Snorlax, Kangaskhan and Drampa.
- **Clips.** 36 Grade A species lack `Sleep` (Abra, Zubat, Machop, Ponyta, Onix …) and 21 lack `Wait` (Psyduck, Slowpoke, Clefairy …): §6.4's fallbacks. Pikachu (Ultimate Pokemon model, Blender walk and run) counts as B.
- **Kept out:** Grade C Marill, Corphish, Girafarig, Shellos, Seedot; legendaries and Ultra Beasts except §10.4; Type: Null, Kubfu, Cosmog (post-game only, 11 §4.3).

## 5. Spawner

### 5.1 Baked points

After 07 §8.1's flag steps, `tools/adv-bake.mjs` writes `spawnPts` to each `zone.json`.

- **Points:** Poisson-disk, ≥ 8 m apart, on cells with a non-zero area byte and no `nospawn`; base64 `Int16` quads `[x dm, z dm, area, habitat]`. A 0.3 km² zone holds about 4,500 (≈ 15 KB gzipped).
- **Habitat bits:** 1 ground, 2 tall grass, 4 shallow, 8 deep, 16 soft (materials 3, 4, 8, 9, 15, 19), 32 open sky (no `wall` within 6 m), 64 shore (≤ 15 m from water), 128 fightable (03 §8 rule 5 within 25 m).
- **Fit by `home`:** land 1 or 2; shore 64; water (4 or 8) and 128; burrow 16; roost any cave point. Perches (crowns, roofs, stacks ≥ 3 m) come from the zone's props; elder dens are authored.

### 5.2 Loop (2 Hz; 02's `full` and `battle` sets)

```
despawn pass (§5.3)
target = DENSITY[density] · clamp(s / 0.5, 0.25, 1), at least 2 if s > 0     // s = spawnable share of the annulus
cap = the tier's wild cap (23 §2.2: 24 high, 20 medium, 16 low, 12 phone)
up to 6 tries while groups < target, bodies < cap and the in-view wild draw sum (§11) ≤ 100:
  p = baked point 25-90 m away (above 8 m/s: 60-120° off the heading)
  reject p: in the camera frustum (+10°) unless terrain hides a 2 m pole there; < 40 m from a battle box,
            or from the last box during the 10 s post-fight calm (§8.3);
            on cooldown; < 15 m from another group's home; during a `cut` script < 40 m (14 §4.3)
  entry = roll(§3); form; reject when p's habitat misses SpeciesOw.home
  n = min(rnd(group), 6, cap − bodies); per member: ADVP.mon(form, lv) set, shiny (§9), carry item (§2.4); elder roll (§10.3)
  WarmQueue.ensure(form, shiny); place when warm (p is out of view, so the wait never shows)
  members on valid cells 1.5-4 m round p (flocks 2-6 m), states from traits and block (§6)
```

DENSITY: sparse 5, normal 8, dense 11. The hard cap is 12 groups (02). Towns spawn only on commons cells, at most 3 groups.

### 5.3 Despawn

| Case | Rule |
|---|---|
| Far | > 120 m and out of view for 10 s |
| Zone | its zone unloads (02 residency) |
| Hours or weather | entries no longer valid get `leave` after 0-90 s: they head ≥ 60 m away from the player and despawn once unseen for 5 s |
| Fled | 3 s out of view after the flee ends; the point cools down 120 s |
| Fight end | KO'd members fade (`setFade`, 0.6 s) and a caught one goes; the point cools down 180 s |
| Age | > 360 s old, out of view and > 60 m away |
| Never | in view, locked on, in `wait` or `fight`, a shiny within 120 m, or a named elder in a resident zone |

## 6. Behaviour

### 6.1 Speeds

`vf(sp, L)` = `moveSpeed()` with no stages, items or weather: `clamp((80 + S·E·0.95)·1.4375, 130, 550) / 40` m/s, with `S(L) = ⌊(2·base + 31)·L/100⌋ + 5` and `E = (S(50)/S(L))^0.45`. For example: Slowpoke L20 3.7 m/s, Tauros L10 4.9, Ponyta L20 5.2, Rapidash L40 6.7.

| Gait | Speed |
|---|---|
| wander | clamp(0.3·vf, 0.8, 2.4) |
| flee | clamp(1.3·vf, 3.5, 10) (examples below) |
| charge | min(1.1·vf, 6.0): it can catch the 4.5 m/s run, never the 6.5 m/s sprint (06 §3.1) |
| fly | min(1.2·vf, 9), at 8-14 m |
| swim | 0.6·vf |
| burrow | 2.5 m/s, 4 when fleeing |

Flee examples: Slowpoke L20 4.8 (outrun on foot); Ponyta L20 6.8 (just beats the sprint); Rapidash L40 8.7 (needs the 11 m/s bike).

### 6.2 Archetypes

| Archetype | Who | Loop | Numbers |
|---|---|---|---|
| wander | default | walk to a point ≤ 10 m from (group centre + home) / 2, idle 1-4 s | 2D `ADVW.think` |
| graze | `graze` | head-down holds 4-9 s, 1-2 m shuffles; one sentinel keeps its head up | sentinel sight × 1.3 |
| sleep | `sleepy` (Snorlax always, Slowpoke 50 %, Abra 70 %), or out of its `active` hours | still; breath at 0.35 Hz | wakes at `noticeT` 0.6 |
| flock | `fly`, group ≥ 2 | circles home at r 15-25 m, 8-14 m up; lands 8-15 s every 20-40 s on perches or ground | crosses wall cells only above 10 m |
| roost | Zubat line in caves | hangs 4-6 m up a wall; when alerted, drops and flocks | — |
| school | `swim` | boids at the water surface (y = water − 0.25 H); breaches every 15-40 s | separation 1.2·(rᵢ + rⱼ) |
| shore | `home: shore` | wanders within 15 m of water; skittish ones dive | dive 4-8 s, resurface 10-20 m away |
| burrow | `home: burrow` | moves as a dirt trail with its body hidden; surfaces 6-12 s every 10-25 s | flee: digs in (0.4 s) and travels 15-25 m |
| hover, buzz | `hover`, `buzz` | wanders with a ±0.15 m bob at 0.5 Hz; buzzers change heading every 0.3-0.8 s, 1-3 m up | — |
| lurk | `lurk` on a tall-grass point | sits in the patch, head below the grass; triggered, aggressive ones lunge, skittish ones bolt, passive ones step out | trigger 4 m; skittish 6 m |
| teleport | `teleport` | when alerted: 0.25 s `fx.flash`, then reappears 20-35 m away, out of sight | ≤ 2 per approach |

Groups: member 0 leads, and mates keep 1.5-4 m (flocks 2-6 m) with separation, cohesion and alignment. An alert spreads to mates within 20 m, 0.1 s × index later (2D `setAll`).

### 6.3 Temperament reactions

| t | `wary` (noticeT ≥ 0.5) | At 1 (`alert` / `fleeing`) | Ends |
|---|---|---|---|
| passive | turns its head | walks off to keep ≥ 4 m | — |
| skittish | freezes 0.5 s; the sentinel cries | flees 4-8 s or to 45 m, then rests at a new home | — |
| aggressive | faces you | threat 0.8-1.2 s (`Roar`, cry, `foe` ground ring), then charges | after 8 s, 25 m from its start, or 1.5 s stuck; 6 s cooldown |
| territorial | faces you | only within r_t = min(12 + 6·H, 30) m of home: a 1.2 s threat, then a charge | at r_t + 8 m it walks home; 5 s cooldown |

`curious` species at noticeT 0.5-0.99 walk to 6 m and watch. Every threat lasts ≥ 0.8 s (01 P3).

### 6.4 Clips

| State | Grade A | Grade B, C |
|---|---|---|
| calm | `Wait`, else `Idle` × 0.8 | `Idle` × 0.8 |
| wary, threat | `Idle`, then `Roar` | `Roar` |
| move | `Walk_Loop` / `Run_Loop` through `gait.ts` | gaitless bob (B), generated clips (C) |
| sleep | `Sleep`, else `MonView`'s sleep layer (L280-281) on `Wait` × 0.3 | sleep layer |
| graze | `Wait` + 0.12 rad pitch | `Idle` × 0.6 + pitch |
| landing, curious | `Happy` where present | — |

Faces: bone eyelids and jaws (Scarlet/Violet and Trinity rigs) are per copy already. Atlas eyes and mouths (HOME and Let's Go rigs) are not: today `EyeController` moves the shared texture's `map.offset` and the material's `irisVis`, so one copy's blink would blink every copy. Under 09 B9 those become per-object values on `userData.fx` (`eyeCell`, `mouthCell`, `irisVis`), read by the eye and mouth materials through `uniform().onObjectUpdate()`, so every copy of a shared body sleeps, blinks and glares on its own and no material is created. Faces update within 25 m; beyond, a body holds its last cell.

## 7. Awareness

This is the model behind 10 §6's `WildAware { aware, noticeT, asleep }`. Its numbers replace 10's placeholder defaults.

### 7.1 Senses

| t | Sight range | Half-angle | Hearing × |
|---|---|---|---|
| passive | 14 m | 80° | 0.8 |
| skittish | 24 m | 120° | 1.3 |
| aggressive | 20 m | 60° | 1.0 |
| territorial | 18 m | 75° | 1.1 |

- **Range modifiers:** fliers × 1.25; day species at night × 0.6, night species by day × 0.75; fog or sandstorm × 0.5, rain or snow × 0.75. Asleep: no sight, hearing × 0.5; rain and storms cut hearing × 0.7.
- **Line of sight:** a DDA walk over the 0.5 m grid from eye height (0.8 H) to the player's chest (1.1 m, 0.6 m creeping); `wall` and `shot` cells block it.
- **Visibility V by 06's gait:** sprint and run 1.0, walk 0.7, creep 0.55. Tall grass: run × 0.7, walk × 0.5 (06's proposal), creep × 0.25 and unseen beyond 4 m. Night × 0.8 away from lamps. 10 §6's aim stance counts as walk. The partner is a second source, at V × 0.6 while you walk or creep (it heels at 1.2 m).
- **Noise radius (06 §3.1):** creep 2 m, walk 3, run 8, sprint 14, bike 18, surf 8. One-shots add 0.5 at once: hop landing (6 m), missed ball (4 m, 10 §6); a `bumped` passive (06 Q9) adds 0.6.

### 7.2 Meter

`noticeT` per member, at 10 Hz, h = 0.1 s:

```
seen  (cone, line of sight, d < R):   noticeT += h · 1.8 · V · (1 − (d/R)²)
edge  (outside the cone, d < 0.35 R): noticeT += h · 0.6 · V
heard (d < noise · hearing):          noticeT += h · 1.0 · (1 − d / (noise · hearing))
else                                  noticeT −= h · 0.5
aware: calm < 0.5 ≤ wary < 1; at 1 the temperament reaction (§6.3) sets alert or fleeing; engaged and held as 10 §6
asleep: true while sleeping; wakes at 0.6 (1.0 s groggy)
```

Against a skittish group: running in plain view alerts it in 0.6 s at 5 m and 0.75 s at 12 m, walking at 12 m in 1.1 s; creeping in grass is unseen beyond 4 m; from behind (outside its 240° cone) you are unheard until 2.6 m creeping, 3.9 m walking.

### 7.3 Telegraphs

- **Bubbles.** "?" (wary) and "!" (alert), in the `mint` and `foe` tokens via 02's `toScreen()`, for 0.8 s.
- **Rustle.** A lurker takes one of the 4 `WIND.pushers` slots (`src/world/wind.ts`) and sheds 8 grass bits per second (`Particles`, the kit's `hi` grass colour) during its 0.7 s telegraph.
- **Cries** within 25 m (01 §8): on alert, plus one idle cry every 20-40 s from the 2 nearest groups.

## 8. Engagement

### 8.1 Starts

09 §2.1 owns the triggers and start positions; this section supplies their sources.

| 09 trigger | Source here |
|---|---|
| `send` | 09's target (≤ 25 m, ±35° of view centre) and send-out (≤ 18 m), with a `cutBox()` preview of ≥ 35 % open |
| `contact` | a charge (§6.3) within 1.6 m of the player or partner |
| `ambush` | a lurker's trigger (§6.2) after its 0.7 s rustle. This replaces 09's "2D 3 % per 32 px" source; 09's start positions stay |
| `sneak` | 10 §6 throws; "unaware" means `aware === 'calm'` |
| fishing | the hooked Pokemon lands on a dry cell 3-6 m away (`ADVW.fishSpot` / `fishMake`), then starts as `contact` |

**Refusals** are 09 §2.1's, plus: a target underground, more than 12 m from a fightable point, or whose box stays under 35 % open (it breaks off and walks home). The `zaPrompts` send-out prompt greys out with a reason line: "Too far", "Over deep water", "No room to fight".

### 8.2 Opening

| Target at send-out | Effect |
|---|---|
| wary or alert | 09's 0.6 s countdown for both sides |
| calm | the wild side's `ai.thinkT` starts at 1.2 s: it moves and dodges but picks no move. This is the "unaware bonus" 10 §5.2 refers to |
| asleep | `ai.thinkT` 2.0 s, and its body wakes (`Wait` → `Idle`) |

These are CPU state written after `startBattle()`, as 09 writes `B.countdown`. Damage, HP, cooldowns and `TUNE` are untouched (01 P1).

### 8.3 Box, pile-ons, neighbours

- **Pile-ons:** same-species mates within 20 m form the queue (09 §2.2, ≤ 6); they wait 2 m outside the box edge on their own bearing and enter through `m.at`. Other species never join. The lock-on tag shows the count before you engage (§8.4).
- **Neighbours** within 40 m of a new box: passive and skittish groups leave at flee speed; aggressive and territorial ones back off to 35 m and watch; a charger of another species stops 2 m outside the box edge and, at `battleOut`, walks home instead of re-alerting.
- **Flyers and swimmers:** a flyer target descends during `battleIn` to a fightable point within 20 m; a swimmer comes in from the shallows.
- **Fleeing (01):** 0.8 s against the box edge, or the partner > 15 m away for 1.5 s; the group re-homes and engagements pause 10 s.
- **After a win or catch,** the rest of the group flees (passive, skittish) or backs off to 35 m and watches (aggressive, territorial).
- **Post-fight calm.** For 10 s after `battleOut`, every wild member within 40 m of the box centre holds `noticeT` below 0.5: wary at most, it may face you but never alerts, charges or ambushes. The calm ends early for a member the player moves 15 m closer to (or within 4 m of) or engages (send-out, sneak throw). The spawner places nothing within 40 m of the box until it ends (§5.2). A charge (≤ 6.0 m/s) outruns the 4.5 m/s run (§6.1), so without this a weakened party is pulled from fight to fight and blacks out from attrition, not from a choice. It replaces the 2 s post-fight ignore window of 02 §6.2 and 09 §2.1 (§12).

### 8.4 Lock-on tag

`Battle3D.overlay()`'s Z-A bracket arcs (the two arcs under its `// Z-A's lock-on` comment, added after 0c8b6836) move to a shared `drawLockBrackets()`. Above them, in kit pieces only (`docs/ui/VISUAL-PLAN.md`, no new tokens): `lvPill`; beside it a pile-on count `×n` in `ZA.fB(17u)`, where n is the queue `begin()` would build now (the target plus its same-species mates within 20 m, ≤ 6; 09 §2.2), recounted at 4 Hz, shown from n = 2 in `lvText` and in `gold` from n = 3, so a Mankey with three mates in range reads `×4` before you send out; the name in caps; a 20u temperament glyph (Phosphor leaf, feather, flame, flag-pennant; added to `tools/src/icons-src/build-icons.mjs` if missing), `zaMiniBall` when caught, a gold ✦ for a shiny and a gold `ELDER` `zaPennant`. The level turns `gold` (the plan's level-gap warning) at ≥ lead + 6. A lock-on, or 1 s in view within 30 m, adds the species to `dex.seen`.

## 9. Shinies

- **Odds:** each member rolls 1/2048 at spawn (02's seeded `rng('shiny')`); every 50 KOs or catches of a species (`save.wild.tally`) adds a roll, up to 4 (≈ 1/512). Elders and statics are never shiny. A first run spawns about 5,000 wild Pokemon: expect 2-3 shinies.
- **Recolour:** species-ow `shiny = { hue (degrees), sat ×, val × }` drives an HSV remap of the albedo `colorNode` in `toonifyCharacter()`, the HOME iris-layer path (`src/engine/toon.ts` L61-68) included, skipping fx materials, `/eye|mouth|iris/` and `skip`. Values are set by eye in `src/lab.ts` `?shiny=<id>` (three sliders print the row); a missing row uses `{ hue: 35, sat: 0.9, val: 1.05 }` and the check warns.
- **Pipelines:** a second shared material set per species (`spawnModel(id, { shared, shiny })`), compiled with its fade twins by `WarmQueue` before the group is placed.
- **Overworld:** 4 gold (`#ffd447`) sparks every 6-10 s within 45 m, a chime the first time it is in view within 45 m, ✦ on the tag, no despawn within 120 m.
- **Fight:** 18 sparks at send-out; za-theme's `drawHUD` foe tag (the block under `// ---- over the fighters: the foe's tag`) prefixes a `ZA.gold` ✦ when `fm.set.shiny`.
- **Save:** `AdvMon.shiny?: true`, shown in party, box and summary; Team Builder snapshots keep it and `MonView` applies the remap in every mode.

## 10. Elders: original big variants

### 10.1 Rules

- **Body:** scale s = min(1.3, 4.5 m / roster height) via `spawnModel(id, { height: H·s })`, so `BODYV3D` and the camera follow; the hurtbox follows through `set.scale = s` and the `adventure scale` sim patch (§12). Tauros 2.4 m, Onix 4.2 m, Gyarados 4.5 m (s 1.18).
- **Level:** named, CAPS[badges] − 3 + d (d 0-2), 2-3 under the next gym ace; roaming, the band top + 3.
- **Tier:** named elders normal at 0-1 badges, hard at 2-5, champion from 6 (05 K6); roaming ones a step lower; 05's K10 dial applies.
- **Set:** the hidden ability where `ABILITY_WORKS()` passes; the last four level-up moves with the first swapped for its strongest legal same-type move of power ≤ 90; 05 §2.6's ace item for the badge count.
- **Unchanged:** stats, HP and cooldowns (01 P1). Up to 3 mates pile on as usual; catchable at its species' rate.
- **Home:** territorial on a den anchor (03 G7, 60 × 44 m, ≥ 32 m from zone edges), r_t 24 m; the box snaps to the den and it never passes r_t + 8 m. Threat 1.2 s: `Roar`, cry, a 3 m `foe` ring. The den sits ≥ r_t + 8 = 32 m from every main-path `Path` cell (07), so walking the path never enters its territory (§13 check 6).
- **Level gap:** a named elder 5 or more levels above the party lead holds its threat instead of charging: `Roar`, cry and the ring, repeated every 4 s while you stand inside r_t, then it walks back to the den. A send-out still engages it. Under a 5-level gap it charges as §6.3. No elder can force an early fight on a fresh partner.
- **Look:** the species' shared materials with per-object values on its `userData.fx` (09 B9): `rim` = `goldS` `#f6dc98` and `rimAmt` 0.9 ± 0.15 at 0.5 Hz. No material of its own, so no node build when it spawns. Dust puffs at each footfall; a gold minimap diamond once seen.

### 10.2 Named elders

Each heal point's Warden board lists its area's elders (name, map, hint, bounty) with `zaRow` and `zaInfoCard`. A KO'd elder returns the next game day; after a fled fight it keeps its hurt state (09 §3.6) until then; a caught one never returns. Bounties are items, never money; 15 §5.4's curve check counts their sell value.

| Id | Warden name | Map · den (cell) | Species | d | Present | Bounty |
|---|---|---|---|---|---|---|
| `fold-bull` | Fold Bull | R02 lower sheepfold (30,32) | Tauros | 0 | day, from `d01.done` | Silk Scarf |
| `old-wend` | Old Wend | R03 gorge falls pool (32,28) | Slowpoke, asleep | 1 | any | King's Rock |
| `boathouse-bolt` | Boathouse Bolt | R04 boathouses (31,17) | Electabuzz | 1 | storm | Thunder Stone |
| `gloam-owl` | Gloam Owl | D02 heartwood (20,16) | Decidueye | 2 | night | Miracle Seed |
| `bog-lantern` | Bog Lantern | R06 heron hide (16,30) | Koffing | 1 | sunrise in fog | Black Sludge |
| `grotto-guardian` | Grotto Guardian | D07 Lagoon (SP3) | Gyarados | 2 | any | Water Stone |
| `scree-serpent` | Scree Serpent | R07 scree face (17,10) | Onix | 1 | any | Moon Stone |
| `moor-mare` | Moor Mare | R08 middle tarn (25,6) | Ponyta | 1 | day | Fire Stone |
| `frostfist` | Frostfist | R10 frozen falls (40,5) | Crabominable | 1 | any | Never-Melt Ice |
| `glen-mother` | Glen Mother | R11 flower meadow (48,14) | Kangaskhan | 1 | day | Muscle Band |
| `arch-wolf` | Arch Wolf | R12 Needle Arch (41,21) | Lycanroc | 2 | night | Razor Claw |
| `cinder-hound` | Cinder Hound | R13 vent pools (50,26) | Arcanine | 2 | any | Charcoal |
| `vantage-wyrm` | Vantage Wyrm | D10c cornice | Dragonite | 2 | any | Dragon Fang |

- **Fold Bull** is the slice's optional mini-boss: Lv 12 and normal tier at 0 badges, the same level as 04's Onix. Its sheepfold is one cell (about 100 m) from the R01 bridge yard (31,31), where S04 hands over a Lv 5 partner and S05 starts, and a Lv 12 Tauros charges at about 5.5 m/s (§6.1), faster than the run. So it appears only once `d01.done` is set (after the barrow, 04 S09), its den must clear R02's main path by 32 m (§13 check 6), and until the lead is within 4 levels it only threatens (§10.1).
- **Grotto Guardian** is 03 SP3's "scripted strong wild Pokemon". It is Water/Flying, so not `grounded()`, which means 03's `advb.ts` lets it cross the deep channel that stops your partner.

```ts
// src/data/adventure/elders.json (new)
interface ElderDef {
  id: string; name: string; species: string; map: string; zone: string; den: string;   // den: zone.json dens[] id
  d: 0 | 1 | 2; present?: { blocks?: Block[]; weather?: Wx[] };
  when?: string;                       // 14 expression gate, e.g. 'd01.done' for fold-bull
  bounty: [item: string, n: number];   // DEX.items ∪ ADVP.ITEMS (stones are 2D adventure items)
  respawn: 'day' | 'never';            // record: save.wild.elders[id]
}
```

### 10.3 Roaming elders

From 1 badge, 1 group spawn in 150 makes its leader an elder when the species is Grade A, not legendary, base stat total ≤ 540 and ≤ 4.5 m scaled. At most 1 alive in the resident zones; never in towns, the slice or within 300 m of a named elder; no bounty; a minimum life of 600 s.

### 10.4 Post-game statics: the one table

This is the only statics table. 04 PG5 and 26 §6.1 keep the framing, the rites and the quest hooks, and cite it. The owner's answer to 26 Q3 picks the rows: with four statics every row stands; with 04's two (Moltres, Articuno), the rows marked "four" drop.

| Record key | Species | Map · anchor | Weather | Appears | 26 Q3 |
|---|---|---|---|---|---|
| `st.moltres` | Moltres | D06c end chamber · `d06c.ring` (r 30 m; the lava lake is mask 1) | anchor pin `sun` | after SQ21's rite (the Long Coal set in the basalt ring) | two, four |
| `st.zapdos` | Zapdos | D03 roof observatory (24 × 18 m, 03) · `d03roof.dial` **new** | not pinned: present only while the roof's slot rolls `rain` or `storm` (19 §3.2); fights in `rain` | after SQ22's reading of the tenth mark | four |
| `st.articuno` | Articunoᴮ | D09 frozen tarn · `d09.tarn` | anchor pin `snow`; fights ignore `slide` (05) | after SQ23's rite (the First Block) | two, four |
| `st.melmetal` | Melmetal | T06 Crucible · arena `g06.k`, Furnace ground, on 02 §6.3's arena path | arena `sun` | after SQ24's pour (the 9 stake bundles) | four |

- **Fight:** Lv 70, champion tier, `noFlee`; catch rate 3 (`ADV_DEX`); never shiny; natural size (roster heights 2.0-2.4 m), no elder scale.
- **Respawn:** a KO brings it back at 17:00 (sunset) 3 game days later; a catch ends it for good; a loss blacks out to `lastHeal` and keeps the quest's stage (26).
- **Record:** `save.wild.elders['st.<species>']`, in §12's `{ state, day }` shape. Named elders keep their id as the key (§10.2).

```ts
// src/data/adventure/elders.json (new), statics[]
interface StaticDef {
  key: `st.${string}`; species: string; level: 70; tier: 'champion';
  map: string; anchor?: string; arena?: string;   // arena: a 05 arena id, fought on 02 §6.3's arena path
  pin?: Wx; present?: { weather?: Wx[] };         // pinned anchor or arena weather; presence condition
  gate: string;                                   // 14 expression: the quest stage after its rite (26 §3.2)
  q3?: 'four';                                    // stands only if 26 Q3 keeps four statics
}
```

## 11. Performance caps

| Item | Cap |
|---|---|
| Groups | 12 live; 3 per species; 2 lurkers (1 per grass patch); 1 elder per zone |
| Bodies | the tier's wild cap (23 §2.2: 24 high as in 01, 20 medium, 16 low, 12 phone) and 6 per group; a spawn trims its group to fit |
| AI | 10 Hz, staggered by id. Beyond 60 m only a 2 Hz coarse wander runs, and it moves a body only while that body is out of view; awareness only within 45 m |
| Line of sight | ≤ 32 DDA rays per tick, ≤ 180 cells each |
| Animation | Full-rate mixers for at most 6 bodies within 25 m, nearest first, the locked target always among them; 15 Hz, staggered by id, for the rest out to 60 m; beyond 60 m the pose freezes: the mixer stops and the skeleton's bones get `matrixWorldAutoUpdate = false` (12 §5.5's rule for people); hidden beyond 90 m. In a fight 09 §11 applies instead |
| Animation CPU | Wild bodies ≤ 1.0 ms p95 per rendered frame, timed under `?perf`'s `mons` span (`src/engine/perf.ts`); 23 §3.1's 3.0 ms presentation slice carries this line (§12). Estimate ≈ 0.1 ms per full-rate body (perf-audit: `MonView.update` costs 0.4-0.8 ms for two sides, hidden bench bodies included; 18 §7 gives the follower's mixer 0.2 ms): at 24 bodies, 6 × 0.1 + 18 ÷ 4 × 0.1 ≈ 1.05 ms. Over 1.0 ms for 2 s, full rate drops to the 4 nearest and the 15 Hz band to 40 m until the span is back under 0.8 ms |
| Passes per body | Shadow: the locked target and the 4 nearest bodies within 20 m. Ink: within 25 m (inside every tier's `inkR`, 45 to 25 m). Otherwise the main pass only. Mechanisms below |
| Draw calls | Σ over wild bodies in view of `draws(species)` × passes ≤ 120 (all passes, 23 §3.3), filled nearest first at 4 Hz; bodies left over hide, and they are the farthest. Before any body within 60 m would hide, shadows drop to the target only, then the ink radius to 15 m. The spawner adds no group while the sum is over 100 (§5.2) |
| Species | ≤ 12 per zone half-day. The night set warms in the last 2 game hours of afternoon (15:00-17:00, 120 s at the 24-minute day) and the day set in the last 2 of late_night (03:00-05:00); fish species load on the cast, inside the bite wait |
| Materials | one shared set per species, plus a shiny set; no per-copy materials: elder rims, faces, flashes and fades are per-object values (09 B9) |
| Particles | ≤ 200 live wild effects |
| CPU | wild AI + spawner ≤ 0.8 ms per frame on average, 2 ms peak |

**Why a pass LOD.** `toonifyCharacter()` sets `castShadow` on every body mesh (`src/engine/toon.ts` L44) and the outline pass adds an ink hull for every toon material, so today a body costs its primitives × 3 (main, ink, shadow). Measured on the shipped GLBs: Grade A bodies have a median of 4 primitives (p90 13, max 26), Grade B 7 (p90 11, max 37). A 6-Doduo herd (7 primitives each) costs 6 × 7 × 3 = 126 draws anywhere inside the shadow box, more than the whole wild budget, and a distance rule alone does nothing when the excess is near. Three mechanisms bring it down:

1. **Merge.** Once per species, in its WarmQueue slot before `compileAsync` (never in a fight), `mergeBody()` **new** joins the opaque toon primitives that share a material into one `SkinnedMesh`. Both rig families split one material across several skins of the same bones. All 87 multi-skin SV rigs (Grade A) repeat one joint list in the same order, so their primitives join as they are. HOME rigs (Grade B) give each skin its own subset of joints (469 of 787 files have several skins; in 306 one material spans skins with different lists), so their `JOINTS_0` indices are remapped into the union of those joints. A species whose skins disagree on a shared joint's inverse bind matrix stays unmerged (checked as it merges), and the unused `COLOR_0` is dropped. Eye, mouth and iris materials, blended ones and fx materials stay separate, so `EyeController` and `fxMaterial` see what they see today. Every overworld copy shares the merged geometry, and adoption into a fight keeps it (`MonView` reads only the skeleton's bones). Draws per pass become: Grade A median 4, p90 7, max 14; Grade B 6, 9, 15; the slice's 32 species median 3, max 8 (Paras).
2. **Shadow layer.** 02 §5.4 and 12 §5.5 never toggle `castShadow`, so a body leaves the shadow pass by layer: its meshes move from layer 0 to layer 2, which the main and head-cam cameras enable and `sun.shadow.camera` does not. 23 §6.5 already gives the shadow camera its own mask (layers 0 and 1), and three r187's `ShadowNode.updateShadow()` uses that mask whenever it holds a layer above 0, so the switch is a mask test with no pipeline change.
3. **Ink flag.** `userData.ink = false` beyond 25 m, written at 4 Hz with 23's other ink flags and read by its `InkPass`.

`draws` per species (draws per pass after the merge) is measured by `tools/body-meta.mjs` into `src/data/body-meta.json` (perf-audit P6), beside the other offline body data, so the cap is exact; `species-ow.json` stays hand corrections only. With all three, the Doduo herd costs 4 × 3 × 3 + 2 × 3 × 2 = 48 draws within 20 m and 6 × 3 = 18 at 35 m.

## 12. Changes

| File or design | Change |
|---|---|
| `tools/sim-adventure.mjs` **new** (09 §10.1): `adventure scale`, the 4th member of `ADVENTURE_PATCHES` | `public/sim/battle.js` is generated, so the patch is string-anchored `[name, anchor, replacement]` triples in `import-sim.mjs`'s format, each anchor matching exactly once. One inserts `function monR(m) { return bodyRadius(spriteKey(m)) * ((m.set && m.set.scale) \|\| 1); }` before `function hurtRadius(side) {`. Eight more swap the 9 `bodyRadius(spriteKey(…))` call sites for `monR(…)`: `hurtRadius`, `fireMove` (melee reach), `steerClear` (a `TERRAIN_PATCHES` line, which is applied earlier), `updateSide` ×3, `separate` (two calls on one line) and `updateClash`, with anchors such as `let r = bodyRadius(spriteKey(m));` and `(bodyRadius(spriteKey(ma)) + bodyRadius(spriteKey(mb))) * 0.8`. No later list (`DAMAGE_PATCHES`, `JUICE_PATCHES`) anchors on these sites. `import-sim.mjs` then asserts that `bodyRadius(spriteKey(` occurs exactly once in its output (inside `monR`), so a call site added upstream fails the import instead of ignoring scale. Inert unless `m.set.scale` is set (sim mons keep their `set`, `makeMon()`), so `sim-check`'s digest is unchanged, and 29 §5's sim-check run with `ADVENTURE_PATCHES` covers it, as 25 §4.6's nightly baseline assumes |
| `src/battle/mon.ts` → 02's `gait.ts` | The extraction also exports the flyer, sleep and dig layers (L266-288) |
| `src/engine/models.ts`, `src/engine/toon.ts`, `src/engine/anim/EyeController.ts` | `spawnModel(id, { height, shared, shiny, merged })`; `mergeBody()` **new** (§11); `toonifyCharacter(root, fxOf, { shiny })`. With 09 B9's per-object uniforms, atlas eye and mouth materials read `eyeCell`, `mouthCell` and `irisVis` from `userData.fx` through `onObjectUpdate()`, and `EyeController` writes those instead of `map.offset` on shared bodies (§6.4) |
| `tools/body-meta.mjs`, `src/data/body-meta.json` (perf-audit P6) | `draws` per species: draws per pass after `mergeBody()` (§11) |
| `src/battle/battle3d.ts` | The Z-A bracket arcs in `overlay()` move into `drawLockBrackets()` in `src/battle/lockon.ts` **new**, with the `×n` pile-on count (§8.4) |
| `public/ui/za-theme.js` | `drawHUD`'s foe tag gains ✦ and `ELDER` |
| `src/lab.ts` | `?shiny=<id>` sliders |
| `src/adventure/actors/wild.ts`, `world/spawner.ts`, `world/awareness.ts` **new** | §5-§8; `spawner.ts` also holds §2.2's types, importing `Block` and `WxKind` from 19's modules |
| `src/data/adventure/encounters.json`, `species-ow.json`, `elders.json` **new** | §2, §10 (named elders and `statics[]`) |
| `tools/adv-bake.mjs`, `tools/adv-check.mjs` | `spawnPts`; §13 |
| 02 `Entity.wild` | `WildState { gid; idx; set: AdvMon; aware; noticeT; asleep; st; t; cool; alt; goal? }`. It holds 10's `WildAware`. `st` is one of idle, wander, graze, sleep, fly, swim, burrow, lurk, threat, charge, flee, teleport, leave, wait, fight |
| 02 / 07 `ZoneDef` | `spawnPts: string`; `dens: { id; at: [x, z]; r; anchor?: string }[]` |
| 02 bus | `{ t: 'wild:alert'; gid }`, `{ t: 'shiny'; species }`, `{ t: 'elder'; id; result }` |
| 01 §7.3 | `AdvMon.shiny?: true; scale?: number` (Team Builder snapshots drop `scale`); `AdvSaveV1.wild?: { elders: Record<string, { state: 'live' \| 'down' \| 'caught'; day: number }>; tally: Record<string, number> }`, keyed by elder id or `st.<species>` (§10.4). Optional, so no migration |
| 09 B2, §10.1 | Four patches: `adventure sidestep side`, `adventure cpu mask`, `adventure cpu los` and `adventure scale` (above), plus 10 §7's optional `B.onDodge` hook |
| 01 §9 (`blockedAt` row), 02 A4 ("zero sim patches") | Superseded by 09 §10.1 |
| 09 §2.1, 02 §6.2 | `ambush` comes from lurkers (§8.1). The 2 s post-fight ignore window becomes §8.3's 10 s calm, which also covers neighbours within 40 m |
| 04 PG5, 26 §6.1 | Framing, rites and quest hooks only, citing §10.4 for species, places, weather pins, respawn and record keys; 26 Q3 picks the rows |
| 12 §1.1, 20 §3.1 | One `Block` type, imported from `src/adventure/core/clock.ts` (19 §1.2) rather than redeclared; 20's day parts take 19 §1.3's names and edges |
| 23 §3.1 | The 3.0 ms overworld presentation slice lists its parts: wild animation ≤ 1.0 ms (§11), people ≤ 1.0 (12 §5.5), follower ≤ 0.35 (18 §7), leaving 0.65 for the avatar, interpolation, LOD and wind |
| 23 §6.5, §7 | Main and head-cam cameras also enable layer 2 (wild bodies outside the shadow set, §11); §7's Bodies row follows §11's draw-sum rule instead of "the farthest beyond 60 m hide" |
| 15 §4.2 | T02's Mart sells Fire, Water and Thunder Stones from 1 badge, so a stone starter (04 S04's Vulpix or Eevee) is not stuck until T04, T06 or T08 |
| 15 §8 | Only if 01 §6.2 takes item evolutions into the slice (Open question 11): the hidden Lantern Glass at the R02 stile becomes a Moon Stone |
| 10 §6 | Its awareness defaults give way to §7 |
| 15 §5.3 | The carry tables of §2.4 |

## 13. Checks (`tools/adv-check.mjs`, encounter pass)

1. **Species.** Every table species is in the roster, loads a model and resolves a `t`.
2. **Weights.** Clear-weather lists sum to 100. Grade C appears only at weight ≤ 5.
3. **Grade A share.** At each step band, after evolution, with the day and night lists weighted 12 h each (§2.1): ≥ 70 % for the slice, ≥ 50 % for v1, with land and surf checked separately. At 8 badges it is reported only.
4. **Species cap.** ≤ 12 species per zone half-day.
5. **Totals.** Slice ≥ 20 species; slice + v1 ≥ 150 (today 31 and 168).
6. **Elders and statics.** Each elder is Grade A, scaled to ≤ 4.5 m, and has a den anchor ≥ 32 m from zone edges and ≥ r_t + 8 = 32 m from every main-path `Path` cell (07), a bounty item that exists, and any `when` gate parsing as a 14 expression. Each static has its anchor or arena and a `st.<species>` key.
7. **Points.** Each table area has ≥ 40 baked points, and every surf entry has fightable points.
8. **Shiny rows.** Every spawnable species has a shiny row; a missing one is a warning.
9. **Carry.** The tables keep 15's limits.
10. **Bot walk.** A 20-minute walk through each slice zone on 02's `step(ticks)`: no spawn in view and none within 25 m; after each scripted fight no wild alert or charge within 10 s unless the bot closed 15 m (§8.3); §11's in-view wild draw sum, computed from `draws` × passes, stays ≤ 120.
11. **Draw data.** Every spawnable species has `draws` in `src/data/body-meta.json`; a species whose merge was refused is listed with its unmerged count.
12. **Sim patch.** `adventure scale` matches its 9 call sites (the import's own assertion). With `set.scale` unset, sim-check's digest is unchanged; with 1.3 on one mon, its `hurtRadius` reads × 1.3.

## 14. Edge cases

- **Fast travel:** above 8 m/s the spawner prefers side points; residency preloads at 2× (02 §10).
- **Cutscenes:** during a `cut` script the spawner keeps 40 m clear, aggressive groups within 25 m avoid, and engagements resume 2 s after (14 §4.3).
- **Hours change mid-fight:** `leave` waits for `battleOut`.
- **Water:** a swimmer far out can be locked on but not engaged ("Over deep water"); a flyer over a cliff or water lands within 20 m, else refusal.
- **Burrowed:** not lockable; stand still 3 s and a curious or passive one surfaces.
- **Pile-on shiny:** keeps its look entering through `m.at`. **Elder, full party:** boxed (01 §6.7), `scale` kept.
- **Load:** groups are placed before the first frame, ≥ 25 m away and out of view.
- **Burnt grass:** lurker points there stay off 120 s (02 §6.2).
- **Online, post-game:** the host owns groups (2D `ONLINE-ADV.md`); seeded streams keep rolls reproducible.

## Assumptions

1. 02's runtime (10 Hz wild AI, 2 Hz spawner, `WarmQueue`, `spawnModel(id, { shared })`, `gait.ts`, `cutBox()`, seeded `rng`), 07's `ZoneDef.areas` and bake, 09's `FieldBattle`, and 19's clock (`src/adventure/core/clock.ts` with `Block`) and `weatherAt()` are built as designed.
2. 03's ids, CAPS (56 at 8 badges), opening bands, weather slots, anchors and zone splits stand, as do 04's `has.partner` filter, `d01.done` and PG5's framing, 26's SQ21-SQ24 hooks, and 05's K6 and K10.
3. The 2D `ADVW` rules port unchanged apart from `CAPS`; `species-ow.json` only adds to or corrects `ADV_TEMPER`.
4. No shiny textures exist on this PC; if the owner's rip packs hold them, `tools/sv-convert.py` could bake them later instead of the remap.
5. Bounty items exist (type items and King's Rock in `DEX.items`, stones in `ADVP.ITEMS`); carry items are 15's. Pikachu counts as Grade B.
6. Writing `ai.thinkT` after `startBattle()` is acceptable under P1, like 09's `B.countdown`.
7. The field-abilities section owns fishing and surfing controls; this section owns their tables and the hook → fight hand-off.
8. 09 B9's per-object uniforms land (09 assumption 3), covering `flash`, `tint`, `rim`, `rimAmt` and `fade`, and here also `eyeCell`, `mouthCell` and `irisVis`. If its pipeline-count test fails, 09's fallback applies: owned twins from 02's `ownMaterials()`, built ≥ 300 ms apart as actors come within 40 m; here only the named elder and the 6 nearest faces within 25 m would take them.
9. 23's tiers, `InkPass` (`userData.ink`) and shadow layers (§6.5), and perf-audit P6's `tools/body-meta.mjs`, are built as designed. §11's ≈ 0.1 ms per animated body comes from perf-audit's battle figures; `lab.html` measures it before §11's counts are final.

## Open questions

1. Elders: keep the name? Scale the hurtbox with the body (one sim patch), or only the visuals?
2. Shiny odds 1/2048 with the tally bonus, or 1/4096? The palette remap now, or wait for rip textures?
3. Are the calm (1.2 s) and asleep (2.0 s) openers acceptable under P1?
4. Statics: four (Moltres, Zapdos, Articuno, Melmetal, 26 §6.1) or 04's two (Moltres, Articuno)? This is 26 Q3; §10.4 marks the rows that drop.
5. High-badge revisits evolve Grade A forms into B (Psyduck → Golduckᴮ): accept, or mark more entries `fixed`?
6. Should skittish wild Pokemon try to escape mid-fight below 20 % HP?
7. Keep town commons (passive and skittish only, ≤ 3 groups)?
8. Keep the weather-only Eeveelutions (Jolteon in R09 storms, Flareon in R13 sun)?
9. Type: Null, Kubfu, Cosmog and the Grade A Ultra Beasts: post-game statics with original framing, or out?
10. Is walking or creeping enough stealth (06 Q7), or should a crouch clip come later?
11. Slice evolution: keep R01's Grade B Caterpie line (§4.5), move item evolutions into the slice (01 §6.2) for a Moon Stone at the R02 stile (15 §8), or both?
12. Lock-on count: `×n` as the whole queue, target included (§8.4), or only the mates that would join?
