# Adventure mode, section 24: Asset bill of materials

Section 24 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836: every asset the vertical slice, Region v1 and the post-game need, with what exists, its source, effort and added bytes. "01"-"15" cite those sections and their ids; **new** marks names that do not exist yet. Figures were measured with scratch scripts (file sizes, glTF nodes, bounds and clips, `ffprobe`); nothing was downloaded, built or served.

**Status.** HAVE: shipped in `public/`. DISK: on this PC, needs a bake or conversion. CC0: approved pack, download needs the owner's OK. OWN: we make or commission it (Blender, SVG; music that is "original" in 20 §1's sense). CODE: procedural, 0 bytes. BAKE: written by 07's bake in CI. ASK: owner's clearance or rip; never ships without `ok` (§2). **Effort** (`docs/customiser/README.md` §6): S ≤ ½ day, M 1-2 days, L more. **MB**: bytes added to the deployed site.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| B1 | Ledger | `src/data/adventure/assets.json` **new**, one row per asset (§2); `tools/adv-check.mjs` gains an asset pass | The bill can't drift from what ships; CI fails a deploy over a cap |
| B2 | Pokémon | 0 new bytes: every species uses its deployed roster model; clip gaps get fallbacks (§5.2), never new clips | 01 §6.1 |
| B3 | People | Customiser parts only; no per-person GLB | 01 P4, 12 N1 |
| B4 | World kits | On-disk packs first (Medieval Village, Stylized Nature, Poly Pizza CC0, LGPE generic props), then 4 CC0 downloads: Fantasy Props MegaKit (slice); KayKit Dungeon Remastered, Kenney Watercraft Kit, optional Kenney Furniture Kit (v1) | Farm, interiors, mines, harbour for 4 asks; 03 G8 holds |
| B5 | Unique buildings | Own Blender kits per town and dungeon (≤ 1.5 MB, 07); silos, kilns, trunks, chimneys, bales, stalactites are CODE | Original designs, no bytes |
| B6 | Balls | CODE: 10 §7's `ballMesh(kind)` in `src/battle/fx/ball.ts` (10 C10), 312 triangles coloured by `balls.json`, for the hand, flight, captures, pickups and send-outs. No `balls.glb`; `LGPE-Misc` stays excluded (07 §4.2, §2 check 5) | 0 bytes and no rip in a public repo; the six LGPE ball rips come back only if the owner overrides this (Q4, 10 Q6, §12 R5) |
| B7 | Music | 20 U3's order: original, then CC0, then CC-BY 4.0. The slice ships CC0 stand-ins (Komiku loops, Kenney *Music Jingles*) under 20 §2.1-§2.2's final ids, and originals replace them in place. `../PokeSolo/MUSIC`'s 29 admissible files are `ask` rows without `ok` (§11.1) | Every pool file carries streaming-video container tags and has no documented author (20 §1); a replaced track changes no zone, script or table |
| B8 | SFX, ambience | Battle SFX unchanged. Beds are 20 §3.1's synthesized generators (CODE); one-shots, footsteps and foley are CC0 (Kenney, OpenGameArt) or synthesized. `../PokeSolo/AMBIENCE` stays `ask` (§11.2) | Public repo; 0 bytes for beds (20 U3, U7) |
| B9 | Textures | `public/arena/tex/*` (14 of 15 unused today) becomes 07's detail array, plus a 4 KB palette | 0 image bytes |
| B10 | Dedupe | `public/arena/*.glb` (11 files, 6.78 MB, loaded by nothing) leaves once `lg.glb` exists | Pays for a third of the slice's kits |
| B11 | Building scale | Medieval Village ×1.5, the whole kit: the measured 2.00 × 3.12 m wall becomes 3.0 × 4.68 m, and the flat door opening, 1.30 × 2.15 m (leaf 2.10 m), becomes 1.95 × 3.23 m (leaf 3.15 m) | 01 §8's 3.2 m doors hold, so 06 §4's bake rule and 18 §3.6's size classes stand unchanged; the opening clears 18's widest collider (2 × 0.9 m), which ×1.28's 1.66 m did not; a 3.0 m module is 6 of 07's 0.5 m cells (2.56 m was 5.12). Storeys run 4.68 m through the kit's `unit` (07 §4.3); 06 §6.3's room rig fades roofs and near walls either way. One scale keeps every village door the size of the ones you walk through; own kits keep 4 m storeys |

## 1. Baseline, totals and caps

Tracked `public/` measures 623.5 MB in 21,824 files (01 measured 594 MB a day earlier); the largest folders are `models/sv` 114.9, `models/p3d` 84.2, `models/home` 31.5, `assets/music` 25.0, `assets/sfx-move` 22.8 and `assets/portrait` 20.1 MB. The local `dist/` (782 MB, 12-22) is stale. The planning cap is 920 MB (01 §6.6); the customiser has its own 40 MB cap and plans about 9 MB by Phase 1.

| Line (MB added) | Slice | v1 total | Post total | Figure from |
|---|---|---|---|---|
| Zone files: grids, `props.bin`, `zone.json`, `map.png` (BAKE) | 2.8 | 27.0 | 35.0 | 07 §13; 03 §10 post +8 |
| Far layer, skylines, `landmarks.glb` | 0.7 | 4.1 | 4.5 | 03 §2 (≈ 4.4) |
| Shared kits (§6.2) | 9.0 | 15.0 | 15.0 | here |
| Unique town and dungeon kits | 1.9 | 13.5 | 13.9 | 07 cap 1.5 each |
| Gym zone kits `g01`-`g08` | 1.0 | 8.0 | 8.0 | 05 §6 (scene ≤ 1.2) |
| Arena themes, data, previews | 0.7 | 8.1 | 8.1 | 05 §6 |
| Balls: `ballMesh()`, CODE (B6) | 0 | 0 | 0 | 10 §11.5 |
| People data, NPC clips, props | 0.6 | 0.7 | 0.8 | 12 §5.5 |
| Music (loops, layers, sting, jingles) and ambience recordings | 9.3 | 29.8 | 31.1 | §11.1-§11.2; 20 §10; 03 caps 12 / 35 |
| SFX: footsteps, foley, world, gym hazard set | 0.5 | 0.9 | 0.9 | §11.3; 20 §10 |
| UI art | 0.15 | 0.35 | 0.35 | §9; 05 §6 |
| Data, scripts, dialogue | 0.5 | 2.0 | 2.5 | 03 §10, 04 §9 |
| Pokémon models | 0 | 0 | 0 | §5 |
| `public/arena/*.glb` removed (B10) | −6.8 | −6.8 | −6.8 | |
| **Net** | **≈ 20** (cap 40) | **≈ 103** (cap 150) | **≈ 113** (cap 210) | 01 §6.6 |

After v1 the site is about 623.5 + 9 + 103 ≈ 736 MB. The optional Pokémon upgrades in §12 (R1, R2) would add up to about 26 MB.

**First entry, cold cache.** A new game's critical lane fetches about 28 MB, about 9 s at 25 Mbit/s, inside 01's 45 s cold budget: avatar 2 (of the customiser's 7), `t01` and `r02` zone files 1.3, kits 14.2 (`nature` 3.7, `lg` 1.5, `extra` 1.5, `village` 3, `fantasy` 3, `t01` 1.5), partner and Edda's Slowbro 1.7, ≤ 12 spawnable species 8, the first track 1.1 (a slice loop, §11.1). Species add no deploy bytes but are a real first-visit download: the slice's 31 species are 19.9 MB, v1's 136 more 79.3 MB.

## 2. Ledger and checks

```ts
// src/data/adventure/assets.json (new, bundled, ≈ 32 KB at ≈ 430 rows); read by tools/adv-check.mjs --assets
type AssetKind = 'avatar' | 'people' | 'species' | 'kit' | 'zone' | 'arena' | 'terrain' | 'sky' | 'ui' | 'vfx' | 'music' | 'amb' | 'sfx' | 'data';
type Status = 'have' | 'disk' | 'cc0' | 'own' | 'code' | 'bake' | 'ask';
type License = 'CC0' | 'CC-BY' | 'own' | 'lgpe-generic' | 'roster' | 'cleared' | 'rip';   // 07 KitDef.license plus three
interface AssetRow {
  id: string;                          // 'kit.village', 'mus.town-brambleford', 'sfx.step.grass.2', 'pool.mus.07'
  kind: AssetKind; tier: 'slice' | 'v1' | 'post'; status: Status;
  license: License; credit?: string;   // CC-BY needs a credit line, copied into public/CREDITS.txt
  src: string;                         // repo-relative or sibling path, 'pack:<pack>/<item>', or a pool index '../PokeSolo/MUSIC#07' (§11.1)
  out?: string;                        // deployed path under public/; 'code' and 'ask' rows have none
  mb: number;                          // budget; the check measures the real file
  effort: 'S' | 'M' | 'L'; users: string[];   // consuming sections, e.g. ['07', '09']
  needs?: string[]; ok?: true;         // ok: the owner cleared it; 'cleared' and 'rip' rows ship only with it
}
```

```json
[ { "id": "kit.village", "kind": "kit", "tier": "slice", "status": "disk", "license": "CC0", "credit": "Quaternius",
    "src": "tools/src/assets-src/medieval/Medieval Village MegaKit[Standard]/glTF", "out": "adventure/kits/village.glb",
    "mb": 3.0, "effort": "M", "users": ["07"] },
  { "id": "mus.town-brambleford", "kind": "music", "tier": "slice", "status": "cc0", "license": "CC0", "credit": "Komiku",
    "src": "pack:komiku/<Q2 pick>", "out": "adventure/music/town-brambleford.ogg", "mb": 1.1, "effort": "S", "users": ["20"] },
  { "id": "pool.mus.07", "kind": "music", "tier": "v1", "status": "ask", "license": "cleared",
    "src": "../PokeSolo/MUSIC#07", "mb": 0, "effort": "S", "users": [] } ]
```

The stand-in row ships under 20's final id; when an original replaces it, only `status`, `license`, `credit` and `src` change (§11.1). The pool row has no `out` and no `ok`, so nothing from it ships.

**Asset pass checks:**
1. **Files.** Every row with an `out` (all but `code` and `ask` rows) has that file after the bake, at ≤ 1.1 × `mb`.
2. **Budgets.** Per-tier sums ≤ `tiers.json` `budgetMB` and §14's per-line caps; the deploy ≤ 920 MB.
3. **Licences.** On 07's whitelist; CC-BY rows carry a `credit` found in `public/CREDITS.txt`; `cleared` and `rip` rows ship only with `ok`, and so does any `src` in `../PokeSolo/{MUSIC,AMBIENCE}` (20 §9 check 2).
4. **Names.** Ids, `src`, `out` names and credits pass 04 §7's banned-names scan (07 §4.2 aliases). Audio ids are 20's function ids, and an audio `src` is `pack:<pack>/<item>`, a master under `tools/src/audio-src/` or a pool index (`../PokeSolo/{MUSIC,AMBIENCE}#NN`), so no pool title reaches a tracked file (§11.1).
5. **Excluded sources.** No `src` under `public/world/maps/`, `public/world/camp.glb`, `../PokeSolo/assets/{field-glb,LGPE-FieldMaps,LGPE-BattleMaps,LGPE-Misc}/**`, `converted/btl_*` or `tools/src/assets-src/rips*` (03 §9, 07 §4.2, 07 W11). No audio from `../PokeSolo/MUSIC/Custom Battle Themes/`, `public/assets/music/` or `../COMMS/PokeArena/assets/music/adv/`, and no pool file outside `tools/src/audio-src/pool.json`'s index, which leaves out the track named after a mainline place (§11.1). A §12 rip the owner approves passes only once 07 §4.2 whitelists its exact files and its row has `ok`.
6. **References.** Every music, ambience and SFX id a zone, script or table names resolves to a row or to an `AdvTrack.fallback` (13 §6.2, 09 §8, 20 §8.2); 20 §9 check 1 owns the id grammar.

## 3. Player avatar

The customiser owns body, parts and creator (`docs/customiser/README.md`: Phase 0 ≈ 7 MB in `public/avatar/`); the adventure adds clips and props. Clip names were read from the libraries on disk (`../PokeSolo/assets/trainer-src/ual/`: UAL1 46 clips, UAL2 43), which settles 06 assumption 3 and 08 assumption 4.

| Avatar clip | Status | Source clip | For |
|---|---|---|---|
| 8 trainer clips | DISK | UAL via `tools/build-trainers.py --rig gf` (customiser) | 09, 10 |
| walk, run, sprint | DISK | UAL1 `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop` | 06 |
| hop_start, hop_air, hop_land | DISK | UAL1 `Jump_Start`, `Jump_Loop`, `Jump_Land` | 06 |
| sneak_idle, sneak_walk | DISK | UAL1 `Crouch_Idle_Loop`, `Crouch_Fwd_Loop` | 08 §7.3 |
| swim_idle, swim | DISK | UAL1 `Swim_Idle_Loop`, `Swim_Fwd_Loop` | 06 §3.4 |
| mantle | DISK | UAL2 `ClimbUp_1m_RM`, root motion stripped | 06 |
| interact, pickup, talk | DISK | UAL1 `Interact`, `PickUp_Table`, `Idle_Talking_Loop` | 06, 13, 15 |
| knock, ice slide | DISK | UAL2 `Hit_Knockback`, `Slide_Start` / `_Loop` / `_Exit` | 05 §1.2 |
| wake (S01 loft) | DISK | UAL2 `LayToIdle` | 04 |
| mount-sit (surf, raft) | DISK | UAL1 `Sitting_Idle_Loop` (stopgap) | 06 §3.4 |
| fish cast, hold, reel | **missing** | Stopgap: UAL2 `OverhandThrow`, then `Idle_Lantern_Loop` with a rod (S) | 03 |
| bike pedal (v1) | **missing** | No CC0 clip: UAL1 `Driving_Loop` upper body + CODE crank IK on the legs (M) | 03 |
| ride.*, fly (post) | **missing** | Native Let's Go clips (customiser O1) | 03 |

Each DISK row is S. All ship as `GFC1` (`tools/pack-clips.mjs`, ≈ 23 KB a clip, 12 §5.4): ≈ 0.5 MB for the 22 new clips, inside the customiser's 1.5-1.8 MB clip line (06 §7). Props: the ball at `loc_ob_ball` is `ballMesh()` (B6, CODE; 10 §11.2); rod and v1 bike in own Blender (≤ 300 and ≤ 2,500 triangles, 0.15 MB); the raft is `proc:deck`. The Sword/Shield bike rip in `tools/src/assets-src/rips/` is excluded (a mainline design).

## 4. People

| Group | Slice / v1 | Body | Status |
|---|---|---|---|
| Named story cast (04 §3.1) | 8 / 11 | Customiser `Look`. `p0` stand-ins exist now for Edda, Tamsin, Juno, Wynn, Aldous, Hob, Moray and the Stakers; Silas, Odile and Pask need Phase 2 | Slice ready; v1 waits on Phase 2 |
| Keepers, Elite, Steward (05) | 1 (the Steward) / 12 | Phase 2 adult parts | Waits on Phase 2 |
| Trainers (12 §3.4, 05 §2.4) | 11 / ≈ 111 | Class presets in `people.json` (≈ 120 presets, 40 KB) | Data, M |
| Crowds, villagers | ≈ 10 / ≈ 60 | Generic presets with dye variants; 12 faces now, ≈ 40 more in Phase 2 (12 §5.3) | Data |
| NPC-only clips, `clips-adv.bin` | 19 | UAL1 and UAL2 (names checked in 12 §5.4) | DISK, S, 0.45 MB |
| Held props | ≈ 14 | `ext.stake` (CODE, 04); helmet, glasses, stick, sketchbook, gloves from Let's Go Tier B donors (04 §3.2); lantern, sack, bucket from `fantasy` if present, else OWN (the bucket as a `lathe()` profile, CODE, §14); crook, ice saw OWN | M, 0.15 MB |
| NPC partner Pokémon | 8 / 11 species | Slowbro, Kangaskhan, Ponyta, Doduo, Arcanine, Mareepᴮ, Machop, Tauros; v1 adds Ninetales, Kadabra, Weezing | HAVE |

Never used: the 17 Masters rips in `public/trainers/` and 04's identity donors.

## 5. Pokémon

### 5.1 Species bill

A script read 08 §4 (plus 04's and 05's teams and 08 §10) against `src/data/roster.json`, `public/models/sv/index.json` minus `SV_USE_HOME`, and the HOME and Pokemon-3D-api indexes, in `src/engine/models.ts`' load order. It reproduces 08 §4.4: 31 slice species, 167 for slice plus v1, 17 more post-game. ᴮ marks Grade B (HOME rig), ᶜ Grade C; the rest are Grade A.

| Set | n | Species | On disk |
|---|---|---|---|
| Slice | 31 (26 A) | Meowth, Psyduck, Nidoran♀, Nidoran♂, Doduo, Farfetch'd, Oddish, Goldeen, Slowpoke, Mankey, Bellsprout, Abra, Geodude, Machop, Tauros, Eevee, Gastly, Clefairy, Zubat, Drowzee, Cubone, Diglett, Mimikyu, Kabuto, Omanyte, Onix; Hoothootᴮ, Magikarpᴮ, Pidgeyᴮ, Spearowᴮ, Parasᴮ | 19.9 MB |
| v1, Grade A | 60 | Exeggcute, Chansey, Jigglypuff, Kadabra, Seaking, Seel, Staryu, Sandygast, Wimpod, Crabrawler, Lapras, Poliwhirl, Ponyta, Electabuzz, Dratini, Growlithe, Pinsir, Vulpix, Weepinbell, Gloom, Venomoth, Mr. Mime, Koffing, Victreebel, Haunter, Gyarados, Oricorio, Golbat, Starmie, Graveler, Marowak, Hypno, Dugtrio, Dodrio, Nidorina, Nidorino, Poliwrath, Porygon, Jolteon, Dewgong, Crabominable, Drampa, Snorlax, Kangaskhan, Ninetales, Vileplume, Rapidash, Sandslash, Lycanroc, Persian, Weezing, Flareon, Arcanine, Golem, Kabutops, Omastar, Hitmonlee, Hitmonchan, Clefable, Dragonite | 79.3 MB (both v1 rows) |
| v1, Grade B | 76 | Butterfree, Ledyba, Venonat, Poliwag, Wingull, Krabby, Shellder, Tentacool, Horsea, Pikachu, Drifloon, Misdreavus, Fearow, Noctowl, Furret, Combee, Murkrow, Spinarak, Ariados, Shroomish, Heracross, Teddiursa, Natu, Pidgeotto, Quagsire, Yanma, Croagunk, Arbok, Grimer, Masquerain, Barboach, Feebas, Pelipper, Chinchou, Lanturn, Remoraid, Octillery, Corsola, Xatu, Bronzor, Machoke, Dunsparce, Rhyhorn, Larvitar, Pupitar, Magnemite, Magneton, Sableye, Golduck, Ampharos, Swablu, Altaria, Stunky, Skuntank, Dragonair, Electrode, Piloswine, Sneasel, Snorunt, Delibird, Stantler, Jynx, Houndoom, Rockruff, Vibrava, Gligar, Donphan, Skarmory, Magmar, Magcargo, Camerupt, Torkoal, Pidgeot, Pineco, Sunkern, Shuckle | |
| Post | 17 (2 A) | Alakazam, Gengar; Mamoswineᴮ, Abomasnowᴮ, Weavileᴮ, Froslassᴮ, Glalieᴮ, Cloysterᴮ, Avaluggᴮ, Palossandᴮ, Golisopodᴮ, Crobatᴮ, Tentacruelᴮ, Mantineᴮ, Wailordᴮ, Magmortarᴮ, Bronzongᴮ | 6.2 MB |
| Elders, statics not above | 4 | Decidueye, Moltres, Zapdos; Articunoᴮ | 6.4 MB |
| Fights and NPCs only (04, 05) | 30 (6 A) | Sandshrew, Slowbro, Exeggutor, Wigglytuff, Nidoqueen, Nidoking; Mareepᴮ, Primeapeᴮ, Litwickᴮ, Lampentᴮ, Chandelureᴮ, Drifblimᴮ, Mismagiusᴮ, Slugmaᴮ, Swinubᴮ, Baltoyᴮ, Claydolᴮ, Breloomᴮ, Parasectᴮ, Kinglerᴮ, Aerodactylᴮ, Bergmiteᴮ, Golettᴮ, Golurkᴮ, Toxicroakᴮ, Lucarioᴮ, Togekissᴮ, Primarinaᴮ; Coalossalᶜ, Flygonᶜ | 14.1 MB |
| **Total** | **218** | | **125.9 MB, 0 added** |

The largest files are Decidueye (2.65 MB), Ninetales (2.60), Wimpod (2.30), Oricorio (2.26) and Sandygast (2.22); across these 218, Grade A files average 0.94 MB and HOME files 0.26 MB. Species rows in the ledger are generated from `encounters.json`, `elders.json` and the team tables, not written by hand.

### 5.2 Clip coverage and fallbacks

Of the 112 Grade A species, all have `Walk_Loop`, `Run_Loop`, `Happy` and `Hurt`; 111 have `Faint` (not Kabuto), 91 `Wait`, 85 `Roar` and 76 `Sleep`. 08 §4.5 names the `Wait` and `Sleep` gaps; the `Roar` gap is new, and 08 §6.3-§6.4 plays `Roar` for every threat. In the slice, 10 of the 26 Grade A species lack `Roar` (Nidoran♀, Nidoran♂, Goldeen, Abra, Machop, Zubat, Cubone, Kabuto, Omanyte, Onix), those ten plus Farfetch'd lack `Sleep`, and Psyduck, Farfetch'd, Slowpoke, Clefairy and Diglett lack `Wait`.

| State | Tried in order; the first clip present wins |
|---|---|
| calm idle | `Wait` → `Idle` × 0.8 |
| threat, elder roar | `Roar` → `Happy` × 1.25 → first 0.8 s of `Attack_Physical` → `Idle` with a 0.15 rad procedural rear. The cry and the `foe` ring always play (08 §6.3) |
| sleep | `Sleep` → `MonView`'s sleep layer on `Wait` × 0.3 → on `Idle` × 0.3 |
| faint (overworld KO fade) | `Faint` → `MonView`'s procedural faint |
| landing, curious | `Happy` → `Idle` |

One function, `pickClip(state, clips)` in 02's `src/battle/gait.ts` **new**; `adv-check` lists every species whose pick falls past the first entry.

### 5.3 Discrepancies found

- **Coalossal, Flygon.** 05 marks both ᴮ, but neither has a HOME bake (`home/index.json` lacks 839 and 330), so they load `public/models/p3d/839.glb` (46 own clips) and `p3d/330.glb` (62): Grade C by 08 §4.5. Both only fight (G06 rematch slot 6, Wystan), so 08's spawn rule doesn't bind; 05 §7 already counts them as non-A.
- **`SV_USE_HOME`.** Its 38 conversions are listed in `sv/index.json` but not on disk: re-enabling one is a re-conversion, not a flag (§12 R2).

## 6. World: kits, buildings, interiors

### 6.1 Coverage

| Need (where) | HAVE | DISK | CC0 download | OWN / CODE |
|---|---|---|---|---|
| Nature, alpine, fences, hedges (all) | `props.glb` (53 types), `props-extra.glb` (8), `crystal_a-c`, `city:fence`; `public/arena/*.glb` (rebaked as `lg`) | 13 unbaked Stylized Nature pieces (`Petal_1-5`, `Plant_7`, `Plant_7_Big`, `RockPath_*_Thin` / `_Wide`, `TwistedTree_4-5`); Poly Pizza CC0 `Pine Tree with Snow`, `Rock Snow`, `Mountain`, `Hedge`, `Metal Fence`; Medieval fences | — | Dry-stone walls as `Pebble_Square` chains; 'snow' `Variant` |
| Houses, Centres, Marts, lofts, arcades (≈ 90 buildings in v1) | 20 Downtown modules in `city.glb` | Medieval Village MegaKit, 176 pieces: walls, doors, windows, shutters, 30 roofs, stairs, floors, chimneys | — | Centre and Mart signboards and awnings in one colour language; tints per biome |
| Farm (T01, R02) | `ChickenCoop_1`, `House_1` | Medieval `Prop_Wagon`, `Prop_Crate`; Poly Pizza `Tower Windmill` | Fantasy Props: barrels, crates, tools, vegetables | Watermill, Threshing Barn (`t01`); silos, haystacks (lathe); bales |
| Market (T02) | `city:` lamp (KayKit Post Lantern), bench, café set, planter, bollard | — | Fantasy Props market stalls, banners | Bell tower, Market Hall (`t02`); quays (`proc:deck` + stone) |
| Timber town (T03) | Bark materials | Medieval floors, stairs, `Prop_Support` | — | Hollow trunks (lathe, `userData.bark`, 03); sawpit (`t03`) |
| Harbour (T04, I01, S01-S02) | `stack_a-c`, `driftwood` | Medieval buildings | Kenney Watercraft Kit (45 assets) | Breakwater light (`t04`); piers (`proc:deck` + posts); nets (cloth) |
| Quarry, mines (T05, D04) | `Rock_*`, `Pebble_*` | Medieval `Prop_Support`, `Roof_Support2` | KayKit Dungeon Remastered: walls, floors, stairs, doors, crates | Incline railway (`t05`); cairns; mine cart and rails |
| Works (T06, D05) | `city:` facades, crate, `tower` | Medieval brick walls | — | Chimneys, tanks, pipes (lathe, cylinders); dam, turbine hall, sluice wheel (`t06`, `d05`) |
| Canyon town (T08) | `stack_*` as hoodoos | Medieval `Wall_Arch`, terracotta roofs | — | Bottle kilns, pots (lathe) |
| League (L01), ruins (D03, D08) | `city:` cornice, columns; `stack_c` | Medieval arches; Poly Pizza `Column`, `Pillar` | — | Beacon towers, gates (`l01`); vanes, dial (`d03`); banners |
| Caves (D01, D04, D07, D10) | Crystals, `Rock_Medium`, `boulder` | Poly Pizza `Rock Large` ×3, Kenney `Large Rock Formation` | KayKit Dungeon Remastered (v1) | Lintels, seal door (`d01`); stalactites; algae glow (shader) |
| Interiors (§6.3) | — | Medieval `Floor_*`, `Stair_Interior_*` | Fantasy Props (beds, tables, chests, furniture); Kenney Furniture Kit (v1: T02, T06, L01 only) | Heal station, PC terminal, counters (original) |

The volcano (R13, D06) is fully HAVE (`basalt_column`, `obsidian_spikes`, `crater.ts`' shade); stakes, boards, decks, halos, bales, cloth and the raft are `src/world/props.ts` builders (§14). No need is left uncovered, only effort.

### 6.2 Kits to build

Each kit goes through `tools/adv-kits.mjs` (07 §3.3) on `tools/lib-merge.mjs`'s `Bake`: meshopt, WebP ≤ 512 px, and 1,024 px for building modules. Output: `public/adventure/kits/<kit>.glb` plus `.json`.

| Kit | Tier | Status | Source | Contents | Effort | MB |
|---|---|---|---|---|---|---|
| `nature`, `nature-x`, `city`, `arena` | slice | HAVE | `public/world/*.glb` | As in 07 §4.2 | — | 0 |
| `lg` | slice | DISK | `public/arena/*.glb` | 11 generic props, aliased (`tree_a`-`tree_e`, …) | S | 1.5 |
| `extra` | slice | DISK | `tools/src/assets-src/{nature,polypizza}` | The 13 nature pieces and the ≈ 12 Poly Pizza CC0 items named in §6.1 | S | 1.5 |
| `village` | slice | DISK | `tools/src/assets-src/medieval/` | About 70 of the 176 pieces at ×1.5; `unit` [3.0, 4.68], doors 3.2 m (B11) | M | 3.0 |
| `fantasy` | slice | CC0 | Quaternius Fantasy Props MegaKit, free Standard tier (211 models listed) | About 70: beds, tables, chests, barrels, crates, banners, market stalls, tools, food; sacks, buckets, lanterns if present | M | 3.0 |
| `t01` | slice | OWN | Blender | Watermill, wheel, millstones; Threshing Barn shell; Kingpost bridge and gatehouse; bothy; Old Ring centre stone | L | 1.5 |
| `d01` | slice | OWN | Blender | 9 lintels (one chiselled), seal door, carved slabs | M | 0.4 |
| `g01` | slice | OWN + kits | Blender, `fantasy` | Barn interior, loft beam, hay hooks, bell rope, troughs, pens | M | 1.0 |
| `landmarks` | slice | OWN | Blender | 03 §2's 8 proxies | M | 0.4 |
| `dungeon`, `boats`, `furniture` (optional) | v1 | CC0 | KayKit Dungeon Remastered (free 1.1); Kenney Watercraft Kit; Kenney Furniture Kit (140 files) | ≈ 40 pieces; ≈ 12 boats; ≈ 30 pieces | M, S, S | 2.5, 1.5, 2.0 |
| `t02`-`t08`, `l01` | v1 | OWN | Blender | 03 §4.1's identities | L each | 8 × 1.2 |
| `d03`, `d05`, `d06`, `d08`, `d10` | v1 | OWN | Blender | Vanes, turbine hall, crater ring, Founding Ring stones, ladder faces | M each | 5 × 0.4 |
| `g02`-`g08` | v1 | OWN + kits | Blender | 05 §2.2's halls, sharing arena-theme meshes | M each | 7 × 1.0 |

### 6.3 Interiors

Rooms sit in place (02 §5.3). Slice: Edda's mill (the loft is a 3 m platform with nothing walkable beneath, 03 §8 rule 9), 2 houses, the Centre, the Mart, the R02 bothy and the Kingpost gatehouse. v1: about 40 rooms, including 10 Centres (8 towns, L01, I01), 9 Marts, about 18 houses, 03 §3.3's schools and stores, and the D05 office.

About 30 furniture types (beds, tables, seating, storage, hearths, lamps, rugs, plants, ladders, workbenches) come from `fantasy`, except: counters, display shelves, the heal station and the PC terminal (CODE boxes, bevels and an emissive screen; original designs); the millstone (`t01`) and anvil (`t06`); the pottery wheel (a `t08` lathe); ice blocks (a tinted `crystal`).

### 6.4 Excluded

§2 check 5 enforces it: `public/world/maps/*.glb`; `public/world/camp.glb` (Sword/Shield tent, campfire, pot, den); `../PokeSolo/assets/field-glb/` with its `props/` (centre, mart, gyms, houses, harbour, windmill, cut trees); `LGPE-FieldMaps`, `LGPE-BattleMaps`, `converted/btl_*`; `LGPE-Misc` (balls, berries, gifts, objects; 07 §4.2), unless 07 §4.2 whitelists exact files for an approved §12 R5; `tools/src/assets-src/rips*` (Let's Go maps; Sword/Shield den, seats, bike, camp); CC-BY items without a credit (`city:fountain`, `city:parasol`, `arena:beach_umbrella`, `arena:lounger`; 07 Q3).

## 7. Terrain textures

07 §5.3's detail array takes 8 of the 15 LGPE generic textures already deployed in `public/arena/tex/` (1.6 MB; today only `grove.ts` loads one, `skydome01.png`), resampled to 256². Every other material is a TSL ramp in `palette.png` **new** (24 materials × 13 biomes × 4 texels, about 4 KB).

| Layer | File | Material ids (03 §5.2) |
|---|---|---|
| 0 | `grass01_com.png` | 1 grass, 22 bramble (plus its props) |
| 1 | `grass02_com.png` | 2 meadow |
| 2 | `soil01_com.png` | 3 dirt path, 4 tilled soil (furrow ramp) |
| 3 | `soil08_com.png` | 9 sand, 10 wet sand or mud, 21 shallow bed |
| 4 | `roadstone01_com.png` | 5 paving, 18 concrete, 20 ruin flags |
| 5 | `cliff01_com.png` | 7 rock, 14 red rock, 16 basalt, 23 cracked rock, 24 climb face (handhold ramp) |
| 6 | `kairiki_rock03.png` | 8 scree, 15 ash, 19 cave floor |
| 7 | `floor01_forest.png` | 6 forest floor, 11 peat |
| — | ramps only | 12 snow, 13 ice; 17 planks through `plank()` |

Left unused: `rock01_forest`, `roadfence01_com` and `wood01_forest`. `cloud01` and `sea01_com` (+ `_n`) serve §8.

## 8. Water, sky, far view

| Asset | Status | Built from | MB |
|---|---|---|---|
| Sky dome, stars, moon, clouds | CODE + HAVE | `kit.skyDome()` shade with 07 §10.2's uniforms (the moon is the directional light); `skydome01.png` for grove-like presets; `cloud01.png` as an optional scrolling layer | 0 |
| Sea, lakes, rivers, ponds, waterfalls, foam, lava | CODE + HAVE | `shore.ts`' sea graph in `water.ts` with `sea01_com_n.png` as normal detail, ribbons and depth foam (07 §6); `crater.ts`' lava-crack shade | 0 |
| Skylines | BAKE | 03 §2: a 2048 × 256 PNG per path segment, about 40 KB | 0.2 / 3.6 |
| Far heights, biome map | BAKE | `far.bin` (98 KB), `far-biome.png` (256 × 192) | 0.11 |
| Landmark proxies | OWN | `landmarks.glb` ≤ 400 KB, ≤ 16 draw calls | 0.4 |

## 9. UI art

| Asset | Status | Source | Effort | MB |
|---|---|---|---|---|
| Item atlas `public/adventure/ui/items.png` + `item-icons.json` | DISK + fetch | 15 §6: 52 PNGs in `../COMMS/PokeArena/assets/items/` (PokeSprite c5aaa61), about 59 more from that commit, 14 Phosphor chips | S | 0.05 |
| Badge sheet `badges.webp` (8 × 128² cells, 05 §4) | OWN | 8 SVGs in `content/adventure/ui/badges/` (Flail, Wick, Burl, Keel, Cleave, Ingot, Floe, Glaze), rendered by `sharp` | M | 0.05 |
| Stakehold emblem (64² WebP, 04 §1.4) | OWN | SVG | S | 0.002 |
| Pause map, minimap | BAKE | `far-biome.png`; each zone's `map.png` (07) | — | in zones |
| Map, HUD, awareness and weather glyphs | DISK | Phosphor via `tools/src/icons-src/build-icons.mjs`: 01's `map-trifold`, 08's four temperament glyphs, 10's `eye` and `eye-closed`, 13's and 15's lists, plus `first-aid-kit`, `storefront`, `flag-banner`, `lock-simple`, `diamond`, `cloud-rain`, `sun`, `wind` | S | 0.03 |
| Display fonts | ASK | VISUAL-PLAN §6 Q1 (3 OFL files) | S | UI budget |

Covered at 0 bytes: party, box and dex portraits (`public/assets/portrait/<dex>/`, 971 species; `public/assets/hd/`); type, status and key-cap glyphs (`public/assets/ui/icons/`); avatar bust, menu card art and save thumbnails (customiser bust, 02 §14's `Stage.avatar()`, 02 §11's JPEG); title card, banners, pennants (`zaMarquee`, `zaBanner`, `zaPennant`).

## 10. VFX

No new image or mesh bytes: every overworld effect is a preset on an existing system.

| Effect | For | Existing system | New code |
|---|---|---|---|
| Footstep dust and splashes; grass rustle, lurker telegraph, burrow trail | 06, 08 | `Particles` (`smoke`, `drop`, `bit`) in `src/battle/particles.ts`; `setPushers()` in `src/world/wind.ts` | Emit on foot contact |
| "!", "?", "…" emotes | 08, 13 | 2D overlay at `toScreen()`; Phosphor glyphs | — |
| Shiny sparks, elder gold rim | 08 | `Particles` `star`; the `ToonFx` rim | HSV remap in `toonifyCharacter()` (08) |
| Ball streak, catch stars, shards; level-up, heal, pickup glint | 10, 11, 15 | `Particles.line`, `star`, `shard`, `ring`, `glow` | — |
| Evolution glow, white silhouettes, flash | 11 | `ToonFx` flash and bloom | 7.5 s timeline |
| Lamp halos, ground pools, lit windows | 07 | `plaza.ts` halo sprites; emissive × `NIGHT` | Instanced per block |
| Weather, biome motes (03 §5.1), smoke, steam, sparks | 03, 07 | `kit.particles()`; `src/battle/fx/weather.ts`; `Particles` `smoke`, `glow` | Emitter that follows the camera |
| Hazard telegraphs | 05 | `src/battle/fx/quads.ts` sweep band; `Particles` rings | `hazards.ts` |
| Pennants, banners, nets, curtains | 04, 05 | `swayNode()` | Cloth-quad builder |

Box-edge curtain, burnt grass and soak (02, 09) and every move effect (`src/battle/fx/*`, `public/sim/vfx.js`) are reused unchanged.

## 11. Audio

20 owns the tracks, briefs, mix and code; this section is their bill. Ids, counts and tiers are 20 §2.1-§2.2's and the bytes are 20 §10's; 24 keeps no cue map of its own. Sources follow 20 U3: original, then CC0, then CC-BY 4.0. The slice ships CC0 stand-ins under the final ids, so `ZoneDef.music` (02 §9), script ops (13 §6.2) and `battle-music.json` (09 §8) never change when a cleared or original track replaces one. Rates are 20 U4's: Ogg Vorbis at 48 kHz; music 96 kbps stereo, layers 56 kbps, ambience and SFX 64 kbps mono.

### 11.1 Music

**On disk.** `../PokeSolo/MUSIC` holds 30 files (7 "Battle!", 1 "Chase!", 1 "Location!", 5 "Route!", 16 "Town!"; 94-321 s, plus one 1,800 s loop) and 15 more in `Custom Battle Themes/`. All 30, and the 4 loops in `../PokeSolo/AMBIENCE`, carry MP4/DASH container tags (`major_brand` `dash` or `isom`, encoder `Lavf58` or `Lavf60`; `ffprobe`, 2026-12-24), which 20 §1 reads as audio extracted from streaming video, and none has a documented author. The titles name a story team ("Umbra") and 16 of Kenora's towns (all 16 are in `../PokeSolo/WEBSITE/regions/kenora.csv`; 03 G1 chose Cirra).

- **Excluded, never renamed.** The 15 `Custom Battle Themes` (mainline rips); `Route! Victory Road.mp3`, named after a mainline place; `public/assets/music/` and `MUSIC` (Battle vs CPU only: 09 §8, 01 §8); the 2D adventure's 29 rips in `../COMMS/PokeArena/assets/music/adv/`. Any pool track whose title or melody names or quotes a mainline place, character or theme joins this list when the owner hears it (20 §1: a melody that recalls a mainline theme in its first 8 bars is out). A new file name changes no note, so an excluded track never ships renamed.
- **Held.** The other 29 are ledger rows `pool.mus.01`-`pool.mus.29`: `status: 'ask'`, `license: 'cleared'`, no `ok`, no `out`, `mb: 0`, `src: '../PokeSolo/MUSIC#NN'`. The index-to-file map is `tools/src/audio-src/pool.json`, gitignored with the masters (20 §1), so no title reaches a tracked file. They map to no id, and nothing in the slice waits for them. If the owner documents who made a file (Q1, 20 Q2) and it passes the 8-bar rule, it can take a 20 id by 20 §1's path (re-mastered from project files, loops re-cut), and its pool row gains `ok` and a `credit`.

The bill, in MB at 20 §10's averages (1.1 a slice loop, 1.08 a v1 loop, 0.65 a layer):

| Ids (20 §2.1-§2.2) | n | Tier | Status | MB | Effort |
|---|---|---|---|---|---|
| `town-brambleford`, `route-vale`, `dungeon-barrow`, `ring-words` | 4 | slice | CC0 stand-ins (Komiku); OWN in v1 | 4.4 | S each |
| `battle-wild`, `battle-trainer`, `gym-leader` | 3 | slice | CC0 stand-ins (Komiku); OWN in v1 | 3.3 | S each |
| `gym-leader-last` (layer) | 1 | slice | OWN: drums and brass on the stand-in's bars (CC0 allows derivatives) | 0.7 | M |
| `stakehold` as the 6 s sting; jingles `win-wild`, `win-trainer`, `win-keeper`, `caught`, `evolve`, `heal`, `item`, `item-key`, `level`, `partner`, `spotted` | 12 | slice | CC0 stand-ins (Kenney *Music Jingles*); OWN in v1, quoting the Ring phrase (20 §2.2) | 0.6 | S; M in v1 |
| `stakehold` (the loop), `juno`, `proprietor` | 3 | v1 | OWN | 3.2 | S each |
| `town-lanternfair`, `town-hollowbough`, `town-gullwharf`, `town-highland`, `town-hearth` | 5 | v1 | OWN | 5.4 | S each |
| `route-coast`, `route-basin`, `route-wild`, `route-high`, `route-dry` | 5 | v1 | OWN | 5.4 | S each |
| `dungeon-deep`, `gym-hall` | 2 | v1 | OWN | 2.2 | S each |
| `elite`, `champion` | 2 | v1 | OWN | 2.2 | S each |
| `battle-trainer-last`, `champion-last` (layers) | 2 | v1 | OWN | 1.3 | S each |
| `battle-legend` (PG5) | 1 | post | OWN | 1.3 | S |
| `pool.mus.01`-`.29` | 29 | — | ASK, no `ok` | 0 | — |

The slice ships 7 loops, a layer, the sting and 11 jingles: 9.0 MB, 01 §6.2's music line. v1 ships 24 loops, 3 layers and the 11 jingles, with the sting now `stakehold`'s `sting: [0, 6]` window: 28.7 MB. The post-game adds `battle-legend`: 30.0 MB.

- **Ids without a slice file** resolve through `AdvTrack.fallback` (20 §8.2): `gym-hall` → `town-brambleford`, so 05's `music.hall` keeps its id while G01's barn plays the town track (20 §2.1); `juno` and `proprietor` → `battle-trainer` (20 §2.1). There is no `badge` jingle: `win-keeper` plays under the badge band (20 §2.2). 14's `fanfare.partner` is `jingle:partner` (20 §7).
- **Stand-ins** cannot quote the Ring phrase (20 §2.4); in the slice the synthesized ring chime (20 U10) carries it. Until `gym-leader-last` exists, `gym-leader` plays without it at +1 dB, as 20 §8.4 does on low-memory devices.
- **A stand-in is replaced in place:** the new master goes into `tools/src/audio-src/`, its `audio-src.json` row changes `kind` and `author`, and `adv-audio.mjs` re-encodes the same `public/adventure/music/<id>.ogg`.
- **Effort** counts our work per file: the brief (20 §2.4), the loop cut, the encode and 20 §9's checks. Who composes the originals (the owner, a composer commissioned under a licence that allows a public repo, or a generator the owner licenses) is 20 Q1; composing is not in §13's person-days.

### 11.2 Ambience

Beds cost no bytes: 20 U7 renders them once per session in `src/adventure/audio/synth.ts` (20 §3.1). The recordings are CC0 one-shots and one crowd loop, mono at 64 kbps; 20 §10's line is 0.3 MB in the slice and 1.1 MB in v1.

| Item (20 §3) | Tier | Status | MB | Effort |
|---|---|---|---|---|
| Beds and synth sets: `wind`, `rain`, `surf`, `river`, `fall`, `room`, `crickets`, `cicadas`, `frogs`, `fire`, `hum`, `drip`, `rustle`, `thump`, `bell`; every 20 §4.4 emitter but `market` (`weir`, `mill-wheel`, `fall`, `forge`, `kiln`, `bell-tower`, `buoy`, `foghorn`) | slice | CODE | 0 | — (20's code) |
| One-shots: vale songbirds ×8, owl ×2, thunder ×3 (storms, 20 §3.3), the interior clock tick (Kenney) | slice | CC0 (OpenGameArt, Kenney) | 0.3 | S |
| One-shots: woodland birds ×4, wading birds ×2, gulls ×3, larks ×3, a snow bird, raptor calls ×2, works hammers (Kenney); the 12 s crowd loop for T02's market and T04's fish market (20 §3.2, §4.4's `market`) | v1 | CC0 | +0.8 | S |
| `pool.amb.1`-`.4` (`../PokeSolo/AMBIENCE`: 4 loops of about 300 s) | — | ASK, no `ok`; the beds replace them even if cleared (20 §1) | 0 | — |

### 11.3 SFX

One-shots are mono Ogg at 64 kbps (20 U4); 20 §10's line is 0.5 MB in the slice and 0.9 MB in v1. Every new overworld sound is CC0 or synthesized (20 U3).

| Group (20 §4) | Files, slice / v1 | Status | MB, slice / v1 | Effort |
|---|---|---|---|---|
| Footsteps from Kenney *Impact Sounds*: grass, stone, wood, rug; snow in v1 (5 each) | 20 / 25 | CC0 | 0.25 / 0.4 for both footstep rows | S |
| Footsteps from OpenGameArt (TinyWorlds' "Different steps on wood, stone, leaves, gravel and mud"): dirt, water; gravel, mud, leaves in v1 (5 each; synth fallback) | 10 / 25 | CC0 | (above) | S |
| Sand and ice; Pokémon and NPC steps | — | CODE, or the sets above re-pitched (20 §4.1) | 0 | — |
| Foley and world from Kenney *RPG Audio* and *Impact Sounds*: house door open and close, heavy door, latch, gate creak, coins, cloth, `impactSoft`, `impactMetal`; `impactMining` and snips in v1 | ≈ 12 / ≈ 24 | CC0 | 0.2 / 0.45 | S |
| Gym hazard set (05 `cue.sfx`): synthesis plus two Kenney files (20 §4.2) | 2 / 2 | CC0 + CODE | 0.04 / 0.04 | S |
| The rest of 20 §4.2-§4.4 and §7: hops and landings over the footstep sets, wakes, freewheel ticks, reel clicks, the Kingpost horn, the sluice ratchet, sirens, risers, hums, every point emitter, the ring chime | — | CODE | 0 | — (20's code) |

Reused unchanged: `MOVE_SFX` in `public/sim/sfx.js` (with `generic`: hit, heal, statUp, uiBlip…), `public/assets/sfx/` (`_UNK_DUN_Throw`, `_UNK_DUN_Twinkle`, kept to their catch role by 20 U3; 10 §8 needs no new file) and the 971 cries in `public/assets/cry/`. UI sounds and voices are CODE: K2's planned `zaSfx` (VISUAL-PLAN §1.8, 20 §4.2) and 13's synthesized blips.

### 11.4 Pipeline

`tools/adv-audio.mjs` **new** (20 §8.3; private like `bake-city.mjs`, because it reads `tools/src/audio-src/` and the sibling pool; ffmpeg is on this PC) encodes at 20 U4's rates, measures loudness and true peak with `ebur128` (music −14 LUFS integrated and ≤ −1 dBTP, 20 §2.4; one-shots −10 LUFS M max on a mono downmix, audit §4.2), finds loop points with AU1's `tools/music-loops.mjs` (`docs/improve/audio-audit.md` §7.10's onset-autocorrelation finder) and checks 20 §10's budgets. Its data files are 20 §8.2's:

| File (`src/data/adventure/`) | Written by | Holds |
|---|---|---|
| `music.json` | Authored; the tool fills `lufs`, `loopStart` and `loopEnd` | `AdvTrack` per id, with `layers`, `sting` and `fallback` |
| `audio-src.json` | Authored at import (20 §1) | One provenance row per file (`kind`, `author`, `url`, `deed`); the tool writes `public/CREDITS.txt`'s Audio block and the ledger's audio rows from it and the measured sizes |
| `amb.json`, `foley.json`, `sfx.json` | Authored (20 §3-§4) | `AmbBiome`, `FoleyDef`, `SfxDef` |
| `battle-music.json` | Authored (09 §8) | Fight → track, layer and fanfare; the tool checks that its ids resolve |

There is no `audio.json`: 24 adds no audio data file of its own, and its audio ledger rows are generated, never hand-written, as species rows are (§5.1). Playback is 20's `src/adventure/audio/` on AU1's engine (`src/audio/music.ts`: decks, loop points, ducks), never a second player.

## 12. Generic assets the owner could rip

Every item is a generic object, Pokémon or animation; none is a map, a building or a named character.

| # | Gain | What | From | Tool | MB |
|---|---|---|---|---|---|
| R1 | Grade B → A for the most-spawned fliers and walkers | SV models with field clips. Slice: Hoothoot, Pidgey, Spearow. v1, by spawn weight: Wingull, Magcargo, Chinchou, Snorunt, Camerupt, Noctowl, Misdreavus, Sneasel, Drifloon, Piloswine, Houndoom, Delibird, Rockruff, Natu, Pelipper, Bronzor, Torkoal | The owner's SV packs (`sv/index.json` covers dex 26-809 only) | `tools/sv-convert.py`, `sv-watch.mjs` | ≈ +0.65 net each |
| R2 | 18 table species → Grade A, no new rip | Re-convert the colour-excluded species keeping Trinity layer tints. Slice: Magikarp, Paras. v1: Krabby, Tentacool, Magneton, Horsea, Shellder, Poliwag, Venonat, Grimer, Dragonair, Electrode, Magmar, Machoke, Rhyhorn, Magnemite, Jynx, Golduck | Same packs | Fix `sv-convert.py`; `lab.html?compare`; drop from `SV_USE_HOME` | ≈ +12 net |
| R3 | Native fishing, riding, surf; no arm clipping | Let's Go player clips (customiser O1, 98 clips) | The owner's Let's Go dump | PokeModelExporter `lgpe-person` | ≈ 1 (customiser) |
| R4 | Real shinies, not the HSV remap | SV shiny textures (08 W8) | SV packs | `sv-convert.py` | ≈ 0.05 each |
| R5 | Berry and gift props | Berries `ob0501`-`ob0503` ×3 variants; gift `ob0603`. The six balls (`ob0201`-`0204`, `0212`, `0216`) only if the owner overrides B6 (Q4, 10 Q6): then `tools/adv-balls.mjs` bakes a 0.2 MB `balls.glb` and `ballMesh()` stays the fallback (10 §11.3). The bucket is `fantasy` or OWN (§4) | On disk: `../PokeSolo/assets/LGPE-Misc/chara/data/ob/`, excluded by §2 check 5 until 07 §4.2 whitelists the exact files | PokeSolo's gfbmdl converter | 0.3 (+ 0.2 with balls) |
| R6 | HD item icons | SV or Z-A bag icons (VISUAL-PLAN §6; 15 Q1) | The owner's dumps | `tools/build-adv-items.mjs` | ≈ 0.3 |
| R7 | NPC variety | Sword/Shield generic classes: Backpacker, Worker, Swimmer, Musician, Model, Man (Tall) (customiser T4) | TMR | Customiser Phase 2 refit | customiser |
| R8 | Foley matching the Pokémon SFX | Let's Go or SV field foley (footsteps, rustle, splash, door); no jingles. Against 20 U3 (new overworld sounds are CC0 or synthesized): only if the owner overrides it (20 Q4) | The owner's dumps | `adv-audio.mjs` | ≈ 0.3 |

Not to rip for the adventure: field or battle maps; Centres, Marts, gyms or houses (`field-glb/props/`); named trainers or 04's identity donors; mainline music or fanfares (heal, item, level-up, evolution), or fan-game music without its composer's licence (20 U3); the Sword/Shield camp or den.

## 13. Production order (slice)

Asset work only; the runtime is 02-15's.

| # | Item | Effort | Needs |
|---|---|---|---|
| 1 | Owner answers Q2 (stand-in picks, by ear) and Q3 (downloads) | — | — |
| 2 | `lg` rebake; `public/arena/*.glb` leaves | S | — |
| 3 | `extra` bake | S | — |
| 4 | `village` kit (scale per B11) | M | — |
| 5 | `fantasy` kit | M | 1 |
| 6 | `t01` unique kit | L | 4 |
| 7 | `d01`; `landmarks.glb` | M, M | — |
| 8 | `g01` kit and the hall-theme props (05) | M | 5 |
| 9 | 7 CC0 stand-in loops, the sting and 11 jingles under 20's ids | S | 1 |
| 10 | `gym-leader-last` on the stand-in's bars | M | 9 |
| 11 | 14 ambience one-shots, about 45 SFX | M | 1 |
| 12 | Avatar clips; `clips-adv.bin` | S, S | Customiser Phase 0 |
| 13 | 26 presets in `people.json` | M | 12 |
| 14 | Item atlas; badge SVGs and sheet; emblem; glyphs | S, M, S, S | — |
| 15 | `palette.png` and the detail array | S | — |
| 16 | Ledger rows and the asset pass | M | All |

**Effort.** The slice is about 24 person-days (9 S at ½ day, 10 M at 1½, 1 L at 4); composing originals is outside it (§11.1, 20 Q1). v1 adds about 70: 8 town and League kits (L), 5 dungeon and 7 gym kits (M), 3 CC0 kit bakes, 17 loops and 2 layers to brief, cut and encode (S each), the composed jingles (M), about 17 ambience one-shots (S), about 30 SFX (M), the bike and fishing stopgaps (M, S). The 14 Phase 2 looks are the customiser's.

## 14. Changes to existing code and tools

| File | Change |
|---|---|
| `public/CREDITS.txt` | An "Adventure" block, mirrored in the in-game credits: Quaternius (Medieval Village, Stylized Nature, Fantasy Props, UAL 1 and 2), Kay Lousberg (Dungeon Remastered), Kenney (Watercraft, Furniture, Impact Sounds, RPG Audio, Music Jingles), Komiku, each OpenGameArt CC0 author, PokeSprite as for `items.png`. Its Audio part is written by `adv-audio.mjs` from 20's `audio-src.json`; a pool track joins it only with `ok` |
| `.gitignore`, `tools/deploy-ignore.mjs` | Drop `public/arena/*.glb` from the deploy when `lg.glb` lands (keep `public/arena/tex/`). After R1 and R2, the HOME files of species that move to SV join the generated ignore block. `.gitignore` also covers `tools/src/audio-src/`: the masters and `pool.json` (20 §8.3) |
| `src/engine/models.ts` | With R2 only: re-converted ids leave `SV_USE_HOME` |
| `tools/build-trainers.py` | With `--rig gf`: §3's UAL names join `CLIPS` and `LOOPS` (06 §7, 12 §5.4) |
| `tools/src/icons-src/build-icons.mjs`; `ZI.preload` in `public/ui/za-theme.js` | §9's Phosphor list |
| `src/world/props.ts` | CODE builders beyond 07 §14, all instanced through `instanceProps()`: `lathe(profile, segs)` (silos, kilns, chimneys, trunks, pots), `bale()`, `stalactite()`, `cairn()`, `cloth(w, h, pin)`, `healStation()`, `terminal()`, `counter()` |
| 02's `src/battle/gait.ts` | `pickClip(state, clips)` with §5.2's order |
| `src/data/adventure/tiers.json` | Per-line caps beside `budgetMB` (`kits` = shared + unique + gym kits; `music` = 20 §10's whole audio bill, 03 §10's line): `"assets": { "slice": { "music": 12, "kits": 13 }, "v1": { "music": 35, "kits": 37 } }` |
| New tools | `tools/adv-kits.mjs` (07); `tools/adv-audio.mjs` (20 §8.3); `tools/build-adv-items.mjs` (15); `tools/build-adv-badges.mjs` (SVG → WebP); the asset pass in `tools/adv-check.mjs`. No `tools/adv-balls.mjs` unless Q4 overrides B6 (§12 R5). Tools that read sibling folders stay private (01 §9) |
| `public/sim/*.js`, the generated `public/ui/*.js`, `index.html` | None |

## 15. Edge cases

- **Pool never cleared:** nothing changes. The slice and v1 ship CC0 stand-ins or originals under 20's ids, and the 33 `ask` rows never ship (§2 checks 3 and 5). **Cleared later:** a track takes an id by 20 §1's path, and no zone, script or table changes.
- **Title leakage:** ids, `src` and `out` carry 20's function ids or a `#NN` pool index, never a source title (§2 check 4); the titles live only in the gitignored `pool.json`. A track whose title or melody names or quotes a mainline place, character or theme is excluded, not renamed (20 §1's 8-bar rule).
- **A pack differs from its listing** (07 assumption 7): its kit falls back to Medieval pieces plus CODE; no zone depends on a pack before its row is `have`.
- **Mixed licences** (Poly Pizza, paid Quaternius tiers): licence per item, free Standard tiers only, CC-BY only with a credit.
- **Over a cap:** CI fails. Levers, cheapest first: drop `furniture` (2.0 MB), coarse tiles further out (07 Q4), music as Opus at 64 kbps if phones pass (20 Q6, −33 %), skylines on every other segment.
- **Missing at runtime:** a species gets the doll body (02 §10) and the spawner skips it (01 §6.7); a kit type is skipped and a cue plays silence, each with one `console.error` (07 §15); an icon shows `unknown` (15).
- **Double downloads:** rows point at the battle's URLs (`public/models`, `assets/cry`, `assets/sfx-move`), never copies.
- **Git limits:** no committed file over 10 MB. No pool MP3 (the 1,800 s loop included) and no master enters the repo: masters stay in the gitignored `tools/src/audio-src/` (20 §1).
- **Phones:** kit textures ≤ 512² (modules ≤ 1,024²), species LRU 48 (02 §10), decoded-audio LRU (audio-audit item 18).
- **Rips in a public repo:** `rip` rows (the shipped LGPE textures; R5 only once approved) follow `public/trainers/CREDITS.txt`'s note; nothing from §6.4 ever ships.

## Assumptions

1. 02-15 stand as written, including 07's kit pipeline and 03's budgets; the customiser keeps its own 40 MB cap and lands Phase 0 before the slice.
2. Fantasy Props MegaKit, KayKit Dungeon Remastered and Kenney's Watercraft Kit, Furniture Kit, Impact Sounds, RPG Audio and Music Jingles are CC0, as their listings say (web search 2026-12-24; kenney.nl returned 403); item lists stay unverified until download. Komiku's tracks are CC0 by public listing (20 assumption 3), and every audio file's deed is checked at import (20 §1).
3. The OpenGameArt items named (TinyWorlds' steps, the §11.2 one-shots) keep their CC0 tags.
4. Ogg Vorbis runs about 12 KB/s at 96 kbps, 7 KB/s at 56 kbps and 8 KB/s at 64 kbps (20 U4); loops stay within 20 §2.4's lengths.
5. If R5 is approved, PokeSolo's gfbmdl converter handles the `ob` objects as it handled the trainer rigs (customiser step 0.1).
6. Gym zone kits stay ≤ 1.0 MB by sharing meshes with `fantasy`, `village` and the arena themes.
7. Species bytes are as deployed today; R1 and R2 use the 0.94 MB Grade A and 0.26 MB HOME averages.
8. The Medieval Village Standard glTFs share one module. Measured: 2.00 × 3.12 m walls, 1.30 × 2.15 m flat door openings (2.10 m leaves; round leaves 2.32 m), 2.00 m floor tiles, about 3.0 m interior stair rises. Roofs, overhangs and corners are assumed to follow it, so one ×1.5 manifest scale (B11) fits the kit.

## Open questions

1. Who made the 29 admissible tracks in `../PokeSolo/MUSIC` and the 4 `../PokeSolo/AMBIENCE` loops, and under what licence (01 Q3, 20 Q2)? Until that is documented their rows stay `ask`; nothing in the slice waits on the answer.
2. Which Komiku CC0 tracks stand in for the slice's 7 loop ids, and which Kenney jingles for the sting and the 11 jingles (picked by ear, under 20 §1's 8-bar rule)? Who makes the originals that replace them (20 Q1)?
3. May I download Fantasy Props MegaKit, Komiku's CC0 tracks and Kenney's *Music Jingles*, *Impact Sounds* and *RPG Audio* (slice), then KayKit Dungeon Remastered and Kenney Watercraft Kit (v1), and Kenney Furniture Kit only if T02, T06 and L01 interiors need it?
4. Balls are `ballMesh()` (B6, 10 C10). Do you still want the six LGPE ball rips (10 Q6)? They need 07 §4.2 to whitelist them and §12 R5's path.
5. May `public/arena/*.glb` leave the deploy once `lg.glb` exists?
6. R1, R2: will you rip SV models for Hoothoot, Pidgey, Spearow and the v1 list, and may `sv-convert.py` be fixed for the 18 colour-excluded species? It is the cheapest way to raise Grade A shares (08 Q6).
7. Can you provide the Let's Go dump (customiser O1)? It replaces the fishing, bike and ride stopgaps.
8. Overworld foley: CC0 and synthesis (here, 20 U3), or Let's Go and SV field foley (R8, 20 Q4)?
9. Jingles: if v1's composed set (20 §2.2) is late, may Kenney's stand-ins ship in v1, despite a likely style clash?
10. Badges and the Stakehold emblem: our own SVGs (here) or commissioned art?
11. Village storeys are 4.68 m (B11) beside own kits' 4 m. Should own buildings that stand among village houses (`t01`'s Threshing Barn shell, the Kingpost gatehouse) take 4.68 m storeys too, for one roofline?
