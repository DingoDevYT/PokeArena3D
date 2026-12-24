# Adventure mode, section 11: Pokémon progression

Section 11 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers levels and EXP, stats, learnsets, the relearner, TMs and tutors, evolution, friendship, nicknames, the party, abilities, held items, and the PokeAPI data pipeline. Two-digit numbers cite the other sections of `docs/adventure/` (08 encounters, 12 trainers, 15 items and shops, 16 menus and HUD, 19 the clock, 27 difficulty). **new** marks names that do not exist yet. † marks counts computed on 2026-12-24 from `public/sim/dex.js`, `src/data/roster.json` and the 2D `ADV_DEX` (`../COMMS/PokeArena/data/adv/pokedata.js`).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| P1 | Stats | `calcStats()` unchanged: IV 31, EV 0, nature ±10 %. Saves hold no IVs or EVs | 01 §6.5 rules out IV/EV training; snapshots match Team Builder and Online |
| P2 | HP unit | Every HP number (save, HUD, party, summary, items) is sim HP, `round(realHP × hpScale(L))`. Item amounts are sim HP as 15 §1.2 states them; nothing converts from real HP (15 E2) | One number everywhere, as Team Builder shows it today (`teambuilder.js` L230) |
| P3 | Growth | The 6 PokeAPI growth rates through `ADVP.CURVE`, checked against `experience.csv` | Already ported (01), and exact |
| P4 | EXP | The 2D `ADVP.expGain` (Gen V scaled formula, trainer × 1.5), times 27 §5.2's `pace()`. Each participant gets a full award (s = 1), every other conscious member half (s = 2). A catch pays like a KO | Content scales with badges (03 §3.1), so the bench must keep up without grinding (01 P5) |
| P5 | Caps | No obedience. EXP follows 27 DB7's Level cap: **Paced** (default) tapers each award against `CAPS[badges]`, **Free** pays in full, **Strict** pays nothing at the cap (27 §5.2, §6.2) | The player steers the partner directly, so ignored input would read as a bug. Untapered, the content pays 3-4× the EXP the curve needs (27 §5.1) |
| P6 | Learnsets | PokeAPI `scarlet-violet` (group 25, DLC groups 26-27), then a fixed newest-first fallback | One pacing model, and the data 05's teams were checked against (§3.1) |
| P7 | Relearn | Free, anywhere outside a fight | In action combat the moveset is the build; trying sets must be cheap |
| P8 | TMs | 64 reusable TMs in 8 sets of 8. Each set ends with its step's gym TM (05 §2.1) | The number tells when a TM appears; reuse is the 2D rule |
| P9 | Trade | A **Ringcord** (`ringcord`, 15 E10) for the 10 plain trade evolutions. The 16 item trades use the item directly, with no Ringcord, as Legends Arceus does. Real trades count once the online world exists (22 §3.4) | No evolution is out of reach offline |
| P10 | Friendship | 0-255 with mainline-shaped gains. Evolution at 160 (Gen VIII+), not the 2D 220 | The 2D gains (+2 per level) rarely reach 220 before the post-game |
| P11 | Identity | `AdvMon` gains `gender` and a 32-bit `pid` | 6 evolutions depend on gender; Wurmple's branch, the ability slot and gender need a stable coin |
| P12 | Abilities, items | Both in, on the sim's own lists (`ABILITY_WORKS`, `ITEM_WORKS`, `ui.js` L658-669) | Battle vs CPU already runs them |
| P13 | Party | 6 in the party. Party ↔ box moves happen only at heal points, plus 10 §10's post-catch swap; elsewhere the box is read-only (§7.1) | Heal points are at most 1.5 km apart (03 §8 rule 7) |
| P14 | Data | **new** `tools/build-adv-dex.mjs` writes `public/adv/pokedata.js` (ADV_DEX v2, a superset of the 2D file) from PokeAPI CSVs | The 3D repo has no `@pkmn` package. One reproducible source |

## 1. Levels and EXP

### 1.1 Range and growth groups

- **Range.** Levels run 1-100 (`makeMon` clamps).
- **Where levels come from:**
  - the starter, at 5 (04 S04);
  - wild Pokémon, 3-70 (03 §3.1);
  - trainers, per 04 §3.4 and 05 §2.6 (rematches up to 70);
  - levels 71-100, post-game EXP and Rare Candy only. Above 68, Standard · Paced pays × 0.1 and Free pays in full (27 §1, §5.2).
- **EXP storage.** `exp` is total EXP. At 100 it stays at `expFor(rate, 100)`.

| PokeAPI `growth_rates` | `ADVP.CURVE` | EXP at 100 | Roster species † |
|---|---|---|---|
| 1 slow | slow | 1,250,000 | 236 |
| 2 medium | mediumfast | 1,000,000 | 380 |
| 3 fast | fast | 800,000 | 63 |
| 4 medium-slow | mediumslow | 1,059,860 | 251 |
| 5 slow-then-very-fast | erratic | 600,000 | 27 |
| 6 fast-then-very-slow | fluctuating | 1,640,000 | 14 |

Of 04's curated starters, Vulpix, Psyduck and Eevee are medium-fast (MF), and Oddish, Machop and Gastly are medium-slow (MS).

### 1.2 Award

```ts
// src/adventure/progress/growth.ts (new). Runs in `result`, after hp/status are written back (02 §6.2).
// pace() is 27 §5.2's taper, in src/adventure/difficulty.ts.
export function award(out: BattleOutcome, party: AdvMon[], sv: AdvSaveV1): number[] {
  const gain = party.map(() => 0), bench = sv.flags['opt.benchShare'] !== false;
  for (const ko of out.kos) {                                   // every KO, and the caught foe (ko.caught)
    const base = ADV_DEX[ko.species].baseExp;
    party.forEach((m, i) => {
      if (!(m.hp > 0) || m.level >= 100) return;                // fainted or maxed: nothing
      const s = ko.by.includes(i) ? 1 : bench ? 2 : 0; if (!s) return;
      const k = pace(m.level, sv); if (!k) return;              // Strict at or above the cap: 0, not the 1-EXP floor
      let n = ADVP.expGain(base, ko.level, m.level, s, out.kind === 'trainer') * PROG.EXP.mult;
      if (m.item === 'luckyegg') n *= PROG.EXP.luckyEgg;        // x 1.5
      n *= k;                                                   // the taper, after the Lucky Egg (27 §5.2)
      gain[i] += Math.max(1, Math.floor(n));
    });
  }
  return gain;
}
```

- **Participants.** A member took part against a foe if it was the active side-0 Pokémon at any moment while that foe was active. `watch.ts` keeps `by` per foe (02 `BattleOutcome.kos`).
- **What pays:**
  - each pile-on member is its own KO;
  - KOs made before fleeing or losing (`mayLose`, blackout) still pay;
  - all KOs in one fight use the fight-start levels, and the levels apply afterwards.
- **Feedback.** A `+N EXP` callout plays on each KO (the 2D `award()`, `adv-scene.js` L894).
- **The dials.** `PROG.EXP.mult` (1.0) scales every award, and 27's `DIFF.pace` steps (27 §7) shape it by level. 27 §8.3's `curve` run checks the result against 05 §7's window, and `mult` stays 1.0 (§1.3).
- **Pace** (27 §5.2, §6.2). Settings row Level cap, `flags['opt.levelCap']` (27 §6.5), read at the fight-start level against `CAPS[badges]` (03 §3.1):
  - **Paced** (default). Standard pays × 1.5 / 1.2 / 1 / 0.5 / 0.25 up to CAPS − 12 / − 9 / − 6 / − 4 / − 2, and × 0.1 above. Gentle and Fierce move the anchor (27 §6.1).
  - **Free.** Every award in full.
  - **Strict.** Paced's taper below `CAPS[badges]`, nothing at or above it, and members above it fight at it.
  - Rare Candy is refused at or above `CAPS[badges]` under Paced and Strict. At `champ` the cap becomes 70 and Strict becomes Paced.

### 1.3 Budget against the curve

The lead's level at each keeper's door comes from 05 §2.6, and wild levels are band middles. Base EXP is a placeholder until it is recomputed from 08 §4's spawn tables (Assumption 3). The table is the untapered demand; 27 §5.1 sets it against supply.

| Step | Lead level | EXP needed, MF / MS | Wild Lv · base EXP | Lead EXP per KO | KOs, MF / MS |
|---|---|---|---|---|---|
| 0 | 5 → 13 | 2,072 / 1,126 | 7 · 62 | 72 | 29 / 16 |
| 1 | 13 → 17 | 2,716 / 1,859 | 13 · 70 | 159 | 18 / 12 |
| 2 | 17 → 22 | 5,735 / 4,457 | 18 · 90 | 292 | 20 / 16 |
| 3 | 22 → 27 | 9,035 / 7,667 | 23 · 100 | 422 | 22 / 19 |
| 4 | 27 → 32 | 13,085 / 11,777 | 28 · 120 | 624 | 21 / 19 |
| 5 | 32 → 36 | 13,888 / 12,986 | 32 · 135 | 809 | 18 / 17 |
| 6 | 36 → 40 | 17,344 / 16,653 | 36 · 150 | 1,017 | 18 / 17 |
| 7 | 40 → 44 | 21,184 / 20,780 | 40 · 160 | 1,212 | 18 / 18 |
| 8 | 44 → 50 (League gate) | 39,816 / 39,920 | 46 · 175 | 1,572 | 26 / 26 |

- **Supply against demand.** Steps 0-7 need 12-29 KO-equivalents, but 01 §2.2's content pays 60-90 per step, 3-4× the need (27 §5.1). Untapered, a median lead reaches the 5th keeper's door 10 levels over the ace and the 8th 18 over. 27 §5.2's Paced taper (the default) keeps every play style within ace − 3 … ace at every door, so the taper sets the pace and `mult` stays 1.0.
- **The bench.** Three levels below the lead, it earns 54-68 % of the lead's EXP per KO before the taper, so untapered it sits 2-4 levels under the lead: 05's "avg" column. Paced pays it × 0.5 at CAPS − 5 against the par lead's × 0.25 at CAPS − 2, and 27 §5.1 finds it within 1 level of the lead.
- **Step 8.** 03 G5 sets `CAPS[8]` to 52, so the step runs 44 → 50: 26 KO-equivalents, inside steps 0-7's range (the earlier cap of 56 made it 44 → 54 and 41). D10's trainers (12 §3.4's Aspirants) and the upper-R11 revisit supply it (03 §3.1).
- **Catch-up.** A level-10 catch fighting level-28 wild Pokémon (step 4, `CAPS` 34) earns 1,490 per KO before the taper and 2,235 under Standard · Paced (× 1.5), against 673 for a level-28 member (× 1). 27 §5.2 has a band-middle catch reach CAPS − 4 in about 11 KOs it takes part in.

## 2. Stats

### 2.1 Formula (`public/sim/battle.js`, unchanged)

```js
hp    = floor((2·base + 31) · L / 100) + L + 10                      // L114 (Shedinja 1)
stat  = floor((floor((2·base + 31) · L / 100) + 5) · natureMod)      // L115; natureMod 1.1 / 0.9 / 1 (L107)
maxHp = round(hp · hpScale(L));  hpScale(L) = 7 · clamp((60 / L) ^ 0.4, 0.7, 1.6)   // L138, L110
```

- **IVs and EVs.** IV 31 and EV 0 for every Pokémon, as in Battle vs CPU.
- **Natures.** 25, drawn uniformly from the save's rng at creation (`ADVP.mon`).
- **Mint stall.** T02, from 3 badges, 3,000. It sets any nature, and the HP fraction is kept.

### 2.2 HP and the level curve

| Level | ≤ 18 | 20 | 25 | 30 | 40 | 50 | 60 | 70 | 80 | 100 |
|---|---|---|---|---|---|---|---|---|---|---|
| `hpScale` | 11.20 | 10.86 | 9.94 | 9.24 | 8.23 | 7.53 | 7.00 | 6.58 | 6.24 | 5.71 |

Bulbasaur, real → sim HP: L5 21 → 235, L19 51 → 565, L30 76 → 702, L50 120 → 904, L100 231 → 1,318.

1. **Save.** `AdvMon.hp` is in sim units (01 §7.3), and 0 means fainted.
2. **When max HP changes** (level, evolution, mint), `ADVP.rescale` keeps the fraction. A living Pokémon keeps at least 1.
3. **Items** heal the sim-unit amounts in 15 §1.2, applied by `src/adventure/items/effect.ts` (`apply()`, 15 §7). There is no real-HP conversion and no `ADVP.useOn` (15 E1-E3).
4. **Monotonic.** Sim max HP rises with every level for every species, because real HP grows faster than the curve falls.
   - Shedinja is the exception: 11 at L ≤ 18, 8 at 50, 6 at 100.
   - `fixedStats` species are excluded (§7.4).
5. **In play.** An even fight at L ≤ 18 takes 1.49 times the hits of the same fight at L50, and 0.76 times at L100. The first gyms run longer per KO by design.

**Other level effects** (sim unchanged):
- **Speed.** `moveSpeed()` with `levelEase()` runs a base-45-Speed partner at 3.7 m/s at L5, 5.1 at L50 and 6.1 at L100.
- **Dodges.** `speedFactor()` floors at 0.8, so early dodges are short.
- **Fixed damage.** Seismic Toss and Night Shade deal 0.637 × level sim HP.
- **Return and Frustration** stay at 102 power (L316). Friendship never changes damage (P1).

**Display.**
- **Summary.** The editor's `zaStatBlock`, with HP = `ADVP.max(s)`.
- **Level-up page.** Stats before → after (`ADVP.stats()`).
- **EXP bar.** A `zaMeter` at `(exp − expFor(L)) / (expFor(L+1) − expFor(L))`, labelled "N to next".

## 3. Moves

### 3.1 Version group

```ts
const CHAIN = [25, 27, 26, 20, 22, 21, 23, 18, 17, 16, 15, 14, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];   // PokeAPI version_group ids
// excluded: 24 legends-arceus, 19 lets-go, 30 legends-za, 31 mega-dimension, 32 champions, 12-13 colosseum/xd, 28-29 Japanese Gen I
```

The build takes every level-up row from the first group in CHAIN that has rows for the species' `pokemon_id`, and never mixes groups.

**Why Scarlet/Violet:**
- **Pacing.** Its tables close around L35-65 (Bulbasaur's last move at 36, Venusaur's at 58): a story whose League sits at 51-56 (03 G5). Legends Z-A stretches the same list: Bulbasaur learns Take Down at 25 and Solar Beam at 55, against 21 and 36 in SV (PokeAPI, checked 2026-12-24).
- **Coverage.** The 112 Grade A species are SV rips, and the first fallback, Sword/Shield, has the same pacing.
- **Parity.** The 2D file took gen 9 newest-first from `@pkmn`, so 05's teams stay valid. The build prints a diff (§9).
- **Exclusions:**
  - Legends Arceus: mastery and styles;
  - Let's Go: cut Kanto-only pools;
  - Z-A and Mega Dimension: a few hundred species, with their own pacing;
  - Champions: no level-up rows.

**Row methods:**
- 1 (level ≥ 1) → `levelMoves`;
- 1 (level 0) → `evoMoves`, learned on evolving into the species;
- 13 → `remind`;
- 2 → `egg`.

Moves outside `legalMoves()` are dropped (151 of 827 moves are banned †).

### 3.2 Which moves a Pokémon knows

**Creation** (wild, gift, trainer, starter) gives the last four legal `levelMoves` at or below L (`ADVP.moves`). If there are none, it takes `ADV_DEX.start`, built in this order:
1. the species' lowest-level legal rows;
2. its first evolution's level-1 rows that are in its own legal set;
3. `fallbackMoves`;
4. else `spawn: false`.

Seven roster species know nothing at L5 †: Abra, Spoink and Magikarp (Teleport and Splash are banned), Feebas, Smeargle (Sketch is banned), Darkrai and Cosmog. Without the rule, `makeMon` gives a level-5 Abra Focus Punch, Skull Bash, Double-Edge and Mega Kick (checked). With it, Abra knows Confusion (Kadabra's level-1 row), and Magikarp and Feebas know Tackle.

**Learning:**
- **Level-up.** Rows at each level passed are learned into a free slot. With four moves known, the `learnMove` overlay (02 §4) asks which slot to replace, or skip.
- **Evolution.** The target's `evoMoves` are offered first, then its rows at exactly the current level.
- **Slot order is the control binding** (move keys 1-4, face buttons).
  - A new move takes the slot the player gives up.
  - Summary → Moves swaps any two slots.
  - At least 1 move is always kept.
- **Load.** Moves no longer legal after a sim update are removed, and an empty set is refilled by the creation rule.

### 3.3 Relearner ("Remember")

From Summary → Moves, free, anywhere outside fights and cutscenes. It lists every move the Pokémon does not know that `legalMoves()` allows, from:
- current and earlier stages' `levelMoves` at or below L;
- their `evoMoves`;
- `remind`;
- `taught` (tutor and Heirloom moves already paid for).

Rows are `zaMoveCard`s showing type, power, the archetype word (`archWord`) and the cooldown (`cooldownFor`), which decide a real-time set.

### 3.4 TMs

- **Ids.** `tm_<move>` (05 §1.5), shown as "TM32 Surf". TMs are reusable and cannot be sold.
- **Compatibility.** Bit n of `ADV_DEX[sp].tm` is set when the move is in `legalMoves(sp)` and PokeAPI has a machine (4) or tutor (3) row for it in any group. Egg-only and event-only moves never become TM moves, so no TM stands in for breeding (01 §6.5). A species with no machine or tutor rows at all falls back to `legalMoves`, and the report lists it.
- **Prices:**
  - 1,000: status basics and power ≤ 60;
  - 2,000: power 65-80;
  - 3,000: setup, screens, weather and power 85-95;
  - power ≥ 100 is never sold.

  Shops gate by badge count, so any gym order works (03 G2).
- **Sources.** G gym; S shop (map, price, badges held); F field pickup on that map (15 places the spot: §1.8's finds, §7's `PickupDef`); R reward.

| TM | Move | Archetype | Source |
|---|---|---|---|
| 01 | Swift, Normal 60 | projectile | F R01 |
| 02 | Protect, status | self | S T01 1,000 (0) |
| 03 | Water Pulse, Water 60 | projectile | F R01 |
| 04 | Mud Shot, Ground 55 | projectile | F R02 |
| 05 | Rock Tomb, Rock 60 | strike | F D01 `d01a` |
| 06 | Aerial Ace, Flying 60 | lunge | F R02 |
| 07 | Bullet Seed, Grass 25 × 2-5 | projectile | F D01 `d01b` |
| 08 | Body Slam, Normal 85 | dash | G01 |
| 09 | Thunder Wave, status | trap | S T02 1,000 (1) |
| 10 | Toxic, status | trap | S T02 1,000 (1) |
| 11 | Rest, status | self | S T02 1,000 (1) |
| 12 | Icy Wind, Ice 55 | wave | F R03 |
| 13 | Bulldoze, Ground 60 | sweep | F R14 |
| 14 | Facade, Normal 70 | melee | S T02 2,000 (1) |
| 15 | Shadow Claw, Ghost 70 | lunge | F R03 |
| 16 | Shadow Ball, Ghost 80 | projectile | G02 |
| 17 | Brick Break, Fighting 75 | melee | S T02 2,000 (2) |
| 18 | Air Slash, Flying 75 | lunge | F D03 |
| 19 | Swords Dance, status | self | S T03 3,000 (2) |
| 20 | Calm Mind, status | self | S T02 3,000 (2) |
| 21 | Poison Jab, Poison 80 | lunge | F D02 (shears) |
| 22 | Sunny Day, status | self | R R05 charcoal burners |
| 23 | Crunch, Dark 80 | melee | F R04 |
| 24 | Giga Drain, Grass 75 | beam | G03 |
| 25 | Rain Dance, status | self | S T04 3,000 (3) |
| 26 | Liquidation, Water 85 | dash | F S01 |
| 27 | Reflect, status | self | S T02 3,000 (3) |
| 28 | Light Screen, status | self | S T02 3,000 (3) |
| 29 | Dragon Pulse, Dragon 85 | projectile | F D07 |
| 30 | X-Scissor, Bug 80 | lunge | F R06 |
| 31 | Will-O-Wisp, status | trap | F D08a |
| 32 | Surf, Water 90 | sweep | G04 |
| 33 | Bulk Up, status | self | S T05 3,000 (4) |
| 34 | Stealth Rock, status | hazard | S T05 3,000 (4) |
| 35 | Iron Head, Steel 80 | dash | F D04 `d04m1` |
| 36 | Dragon Claw, Dragon 80 | lunge | F D04 `d04m2` (pick) |
| 37 | Dazzling Gleam, Fairy 80 | area | F R07 |
| 38 | Sandstorm, status | self | F R12 |
| 39 | Dark Pulse, Dark 80 | wave | F R07 (climb) |
| 40 | Rock Slide, Rock 75 | lob | G05 |
| 41 | Flash Cannon, Steel 80 | laser | S T06 2,000 (5) |
| 42 | Nasty Plot, status | self | F D05 |
| 43 | Wild Charge, Electric 90 | dash | F D05 |
| 44 | Sludge Bomb, Poison 90 | lob | F R08 (pick) |
| 45 | Energy Ball, Grass 90 | projectile | F R09 (climb) |
| 46 | Psychic, Psychic 90 | strike | S T02 3,000 (5) |
| 47 | Fly, Flying 90 | leap | F R08 |
| 48 | Flamethrower, Fire 90 | laser | G06 |
| 49 | Thunderbolt, Electric 90 | laser | S T07 3,000 (6) |
| 50 | Bug Buzz, Bug 90 | wave | F R10 |
| 51 | Play Rough, Fairy 90 | melee | F R10 |
| 52 | Heat Wave, Fire 95 | sweep | F T07 |
| 53 | Earthquake, Ground 100 | sweep | F R10 |
| 54 | Stone Edge, Rock 100 | strike | F R11 |
| 55 | Hydro Pump, Water 110 | laser | F T07 |
| 56 | Ice Beam, Ice 90 | laser | G07 |
| 57 | Hyper Voice, Normal 90 | wave | S T08 3,000 (7) |
| 58 | Blizzard, Ice 110 | trap | F R11 |
| 59 | Fire Blast, Fire 110 | projectile | F R13 |
| 60 | Solar Beam, Grass 120 | laser | F D06a |
| 61 | Focus Blast, Fighting 120 | projectile | F D10b |
| 62 | Close Combat, Fighting 120 | melee | F D10a |
| 63 | Hyper Beam, Normal 150 | laser | R Champion (`champ`) |
| 64 | Dig, Ground 80 | leap | G08 |

- **Mix.** 15 status TMs and 49 damaging ones cover all 18 types.
- **Archetypes:** self 11, projectile 9, laser 7, lunge 6, melee 5, sweep 4, wave 4, dash 4, trap 4, strike 3, lob 2, leap 2, beam 1, area 1, hazard 1. Every move was checked as unbanned.
- **Reach †.** `legalMoves()` coverage over the roster runs from Bug Buzz (62 species) to Protect (949); the machine/tutor filter lowers it, and the report gives final counts.
- **TM47 Fly** is a battle move only. Post-game flight still checks the lead's legal set (`ADVP.flies`, 03 §3.3).

### 3.5 Tutors and Heirloom moves

| Where (from) | Moves | Price |
|---|---|---|
| T03 sawyer (2 badges) | Seed Bomb | 2,000 |
| T04 net-mender (3) | Scald | 2,000 |
| T05 fist teacher (4) | Fire Punch, Ice Punch, Thunder Punch | 2,000 |
| T02 Battle Hall (post-game) | Draco Meteor, Overheat, Hurricane, Thunder, Earth Power, Power Gem, Drain Punch, Giga Impact | 5,000 |
| T02 Battle Hall, Heirloom (post-game) | any `egg` move of the species | 5,000 |

- **Compatibility.** Tutors use the `tu` mask (the same rule as TMs), and Heirloom checks `egg`.
- **Paid moves** go into `taught` and stay free to remember.
- **Tutors are generic presets** (04 §3.1).

## 4. Evolution

### 4.1 Triggers and evaluation

There are three verbs:
- `level`: once after a fight's levels apply, and after a Rare Candy;
- `use`: an item from the bag's Other pocket (15 §1.1), held-item trade items included (§4.2);
- `cord`: the Ringcord, or a real trade later (22 §3.4).

`evoFor(m, on, ctx)` (`src/adventure/progress/evolve.ts`, **new**) walks `ADV_DEX[m.species].evos` in data order and returns the first edge whose conditions all hold. It returns nothing while the Pokémon holds an Everstone or has fainted.

**Conditions:**
- 'day' is game hours 06:00-17:59 and 'night' the rest, on 19 §1.2's game clock (`PROG.EVO.day`).
- `weather` is the zone weather at that moment (rain or storm).
- `atkDef` compares `calcStats()` Attack and Defense, with the nature.
- `count` reads:
  - `cnt.walk`, metres walked as the follower;
  - `cnt.ragefist`, landed Rage Fist hits;
  - `cnt.bisharp`, Bisharp KO'd while in the party.

  Counts reset on evolution.

**Order.** Sylveon is listed before Espeon and Umbreon (Gen VIII+ priority).

Edges, roster to roster, from the 2D `ADV_DEX` †:

| Kind | Edges | Cirra trigger |
|---|---|---|
| Level (+ time 5, + condition 6) | 320 (+11) | `level` |
| Item (+ held item and time: Weavile, Gliscor, Chansey) | 48 (+3) | `use` |
| Friendship (+ day/night) | 12 (+5) | `level`, `friend: 160` |
| Trade: plain / with a partner / holding an item | 8 / 2 / 16 | `cord` / `cord` + `party` / `use` |
| Other (move use, steps, coins, place) | 23 | §4.3 |
| Into a species with no model | 23 | Dropped. Snom, Tarountula and Wiglett no longer evolve |

### 4.2 Trade evolutions

| Rule | Edges |
|---|---|
| Ringcord (`ringcord`, consumed) | Kadabra, Machoke, Graveler, Haunter, Boldore, Gurdurr, Phantump, Pumpkaboo |
| Ringcord with the partner in the party; the partner stays | Karrablast → Escavalier (Shelmet); Shelmet → Accelgor (Karrablast) |
| Use the trade item from the bag (consumed; no Ringcord) | King's Rock: Poliwhirl → Politoed, Slowpoke → Slowking. Metal Coat: Onix, Scyther. Protector: Rhydon. Dragon Scale: Seadra. Electirizer: Electabuzz. Magmarizer: Magmar. Up-Grade: Porygon. Dubious Disc: Porygon2. Prism Scale: Feebas. Reaper Cloth: Dusclops. Deep Sea Tooth / Scale: Clamperl → Huntail / Gorebyss. Sachet: Spritzee. Whipped Dream: Swirlix |
| Use a held-evolution item at its time | Razor Claw at night: Sneasel. Razor Fang at night: Gligar. Oval Stone by day: Happiny |

- **One rule.** The Ringcord serves only the plain and partner edges. A held-item trade edge is a `use` edge: the item is used from the bag like a stone and is consumed alone, with no Ringcord. A real trade (22 §3.4) fires plain edges with no Ringcord and item edges with the item held.
- **The Ringcord.** 15 §1.7 owns its sources and price: the T02 night market from 2 badges (2,500 base, a fixed row, 15 §4.3) and the L01 League Mart (15 §4.2).
- **Starters.** The Machop and Gastly lines need it for their last stage. Haunter arrives at L25 (step 3) and Machoke at L28 (step 4, §1.3), after the night market's row opens at 2 badges.
- **NPC teams** keep 04/05's level switches in `teamFor()`.

### 4.3 Conditions replaced for Cirra (`progress.json` `evo` overrides)

| Edge | Mainline | Cirra rule |
|---|---|---|
| Primeape → Annihilape | Rage Fist used 20 times | `level` after 20 landed Rage Fist hits |
| Bisharp → Kingambit | 3 Bisharp leaders defeated | `level` after 3 Bisharp KO'd while it is in the party |
| Pawmo, Bramblin | 1,000 Let's Go steps | `level` after 1,000 m as the follower |
| Stantler → Wyrdeer | Psyshield Bash, agile style | `level` at 31+. The move is not in its SV rows |
| Bonsly, Mime Jr. | knows Mimic | `level` at 20+. Mimic is banned |
| Inkay → Malamar | L30, console upside down | `level` at 30+ at night |
| Nosepass → Probopass | magnetic field | Thunder Stone, as Magneton and Charjabug |
| Ursaring → Ursaluna | Peat Block, full moon | Peat Block at night, from R06's peat |
| Scyther → Kleavor | Black Augurite | Black Augurite, from D04 |
| Gimmighoul → Gholdengo | 999 coins | `level` while carrying 99,900 money |
| Sliggoo → Goodra | L50 in rain | Kept: `weather` |
| Eevee → Sylveon | Fairy move and affection | knows a Fairy move, with friendship ≥ 160 |
| Tyrogue, Pancham, Mantyke; 9 "knows a move" edges | stats / party / move known | Kept. The build checks every `knows` move is reachable |
| Wurmple | personality | L7, branch `(pid >>> 16) % 2` |
| Nincada | L20, a free slot and a Poké Ball | Kept (`shed`). Shedinja copies its level, nature and moves; the ball is used |
| Kubfu, Type: Null, Cosmog | legendary lines | Post-game only. 08 §4.5 keeps them out of the spawn tables; 08 Q9 decides whether they appear at all |

**Gender and form branches** come from PokeAPI `gender_id`. The 2D data had none, so there male Combee became Vespiquen.
- Combee (L21) and Salandit (L33) evolve only if female.
- Burmy at L20: female → Wormadam, male → Mothim.
- Dawn Stone: female Snorunt → Froslass, male Kirlia → Gallade.
- Where only one form has a model, every Pokémon takes it:
  - Espurr → Meowstic, Lechonk → Oinkologne;
  - Toxel → Toxtricity (Amped);
  - Rockruff → Lycanroc (Midday), by day only.

### 4.4 Presentation

- **Pending.** A passed `level` check sets `AdvMon.evo` (saved). The cutscene plays at the next overworld frame with no foreground script, in party order. `use` and `cord` play at once. Fights never evolve (01 §6.7).
- **Warm-up.** Setting `evo` puts `Assets.species(to, 'near')` at the front of the WarmQueue. The cutscene waits for the warm body (cap 3 s, then 02 §10's doll fallback).
- **The 7.5 s cutscene:**
  - 0-1.2 s: a `cam` two-shot as a glow ramps up;
  - 1.2-4.8 s: the silhouettes swap at 2 → 8 Hz, both flat white;
  - 4.8 s: a flash and a bloom spike;
  - 5.0-7.5 s: the cry and a `zaMarquee`: "{name} evolved into {species}!"

  Holding Back for 0.6 s before 4.8 s cancels. The check runs again at the next level gain.
- **Applying it:**
  - the ability keeps its slot (`ADVP.evolve` rule), and HP keeps its fraction;
  - a nickname equal to the old species name is cleared, and `cnt` resets;
  - the dex is updated, and the follower's body is swapped (02 `MonView.adopt`);
  - the §3.2 evolution offers run.

## 5. Friendship

| Event | < 100 | 100-199 | ≥ 200 |
|---|---|---|---|
| Each level gained | +5 | +3 | +2 |
| Each 500 m walked as the follower | +1 | +1 | +1 |
| Trainer fight won, having taken part and not fainted | +1 | +1 | 0 |
| Keeper, Elite, Champion, rival or boss fight won (every conscious member) | +3 | +2 | +1 |
| Healing, cure or revive item used on it (2D rule, `adv-scene.js` L1027) | +2 | +2 | +1 |
| Warm-spring bath in T07, once per game day after C07 (04 §2.4) | +4 | +4 | +4 |
| Fainted in a fight | −1 | −1 | −1 |

- **Start.** The species' PokeAPI `base_happiness`: 70 for 667 of 1,025 species, 50 for 172, 0 for 79. A Friend Ball starts at 150.
- **Modifiers.** A Soothe Bell multiplies gains by 1.5 (rounded up); a Luxury Ball adds +1 per gain. The cap is 255.
- **Evolution** needs 160. Follower moods keep the 2D bands of 70 and 200 (`ADVF`).
- **Pacing.** A starter Eevee reaches 160 around the second badge (L19-21); a bench Golbat around step 5.
- **Display.** Five hearts, at 50, 100, 160, 220 and 255. The third heart means "can evolve by friendship". No raw number is shown.

## 6. Nicknames

- **When.** An `ask` after "Gotcha!" (Settings row "Nickname prompt", on by default), or from Summary while `ot` equals the save's name.
- **Input.** Typing, or `zaKeyboardOpen` on a pad or phone.
- **Rule** (`nick()`):
  - NFC-normalised, trimmed, spaces collapsed;
  - 1-12 Latin letters (ASCII and Latin-1 accents), digits, spaces and `.'!?-`;
  - empty, or the species name (`toId` compare), stores `''`.
- **Shown** on the party, the summary, the HUD (`zaMonName`, §10), callouts and follower lines.
- **Not exported.** Team Builder snapshots carry no nickname, so v1 never sends one online.

## 7. Party, boxes, abilities, held items

### 7.1 Party and boxes

- **Party.** 1-6. `party[0]` is the lead, the follower and the first sent out (02). Changing the lead takes at most 3 inputs (01 P5).
- **Boxes.** 1 × 30 in the slice, 8 × 30 in v1 (01).
- **One box rule.** Party ↔ box moves (deposit, withdraw, swap) and releases happen only at a heal point. Everywhere else the box is read-only: browse and Summary. The one exception is 10 §10's post-catch Swap into party.
  - **At a heal point** means inside a Centre or the `t02xc` Exchange (26 §6.2), or within `PROG.BOX.healR` (12 m) of the `heal` spawn point (07 §2.3) of a bothy, Warden hut or camp.
  - **Access.** A Centre's Use the PC (16 §10), and the pause Boxes row at a heal point, open `box` writable. Elsewhere 16 §3's Boxes row opens it read-only, with the description "Move Pokémon at a Centre or heal point."
  - **League.** The L01 Centre and its PC stand before the round gate. From the gate until the round ends or resets there is no Centre or box (05 §3.1), so the box stays read-only for the whole round.
- **Catches.** A catch with 6 in the party goes to the first box with room, and the result page offers 10 §10's Swap into party (one extra input). With every box full, balls are refused (01 §6.7, 10 §10).
- **Leaving a heal point** needs one conscious member.
- **Release.** From a writable box only, through an armed `zaRow` (16 §9), never the last Pokémon or a `keep: true` gift.
- **Team Builder snapshot** (01 §7.2): `{ species, level, moves, ability, item, nature }`, legal by §11 check 5.

### 7.2 Abilities

- **At creation**, the regular slot is `(pid >>> 8) & 1`; a missing slot 1 falls back to 0. A hidden ability comes only from Keeper's Lore (05 K7). Evolution keeps the slot.
- **Abilities the sim does not run** (outside `ABILITY_WORKS()`) are kept. The summary says "No effect in fights yet", as the editor does.
- **Ability Capsule** (proposed for 15's catalogue: from 4 badges, 5,000; Assumption 4) swaps slots 0 and 1.
- **Roster †:** 508 species have two regular abilities and 463 one; 812 have a hidden one.

### 7.3 Held items

- **One per Pokémon**, given and taken from the summary or the bag. The sim runs the 59 `WORKING_ITEMS` † exactly as in Battle vs CPU.
- **After a fight** (`FieldBattle.end()`):
  - Sitrus and Lum Berry, Focus Sash, White and Mental Herb, Air Balloon and Weakness Policy stay consumed (`battle.js` clears `m.item` at L469, 495, 1242, 1281, 1290, 1291, 1658);
  - any other vanished item was knocked off (L1318) and comes back, as in Gen V+.
- **Effects outside fights:** Lucky Egg (EXP × 1.5), Soothe Bell (friendship × 1.5), Everstone (no evolution). None is in `DEX.items`, so 15 adds them as adventure-effect holdables (Assumption 4).
- **Wild held items.** 08 §2.4 rolls them from 15 §5.3's biome carry tables, so `ADV_DEX.held` (PokeAPI `pokemon_items`) is not used. A caught Pokémon keeps what it still holds.

### 7.4 Excluded species

`flowery` (the `fixedStats` joke species, `custom-species.js`) has no entry. Smeargle and Cosmog get `spawn: false`. Spawn tables use only levels where `startMoves()` is non-empty (§11).

## 8. Data shapes

```ts
// 01 §7.3 AdvMon, new optional fields. Defaults are filled on read, so the save stays v 1.
interface AdvMon {
  gender?: 'M' | 'F' | '';      // female when (pid & 255) < floor(ratio.F * 256); '' genderless
  pid?: number;                 // u32 from the save rng: ability slot, Wurmple branch, gender
  cnt?: { walk?: number; ragefist?: number; bisharp?: number };   // only for lines that use them
  evo?: string;                 // pending evolution (§4.4)
  taught?: string[];            // tutor and Heirloom moves paid for
}
// public/adv/pokedata.js: window.ADV_DEX[speciesId], roster species only
interface AdvDexEntry {
  levelMoves: [lv: number, move: string][]; evos: AdvEvo[]; prevo: string | null; baseStage: boolean;   // v1, unchanged
  catchRate: number; baseExp: number; growthRate: 'fast' | 'mediumfast' | 'mediumslow' | 'slow' | 'erratic' | 'fluctuating';
  genderRatio: { M: number; F: number } | 'N'; eggGroups: string[]; legendary: boolean;
  vg: number; evoMoves: string[]; remind: string[]; egg: string[]; start: string[];                    // v2
  tm: string; tu: string;       // hex bitmasks over progress.json tms (16 digits) and tutor moves (8 digits)
  happy: number; baby: boolean; mythical: boolean; spawn: boolean; held?: [item: string, pct: number][];   // held: unused (08 §2.4)
}
interface AdvEvo {
  to: string; level?: number; item?: string; trade?: true; friendship?: true; time?: 'day' | 'night'; other?: string;   // v1
  on: 'level' | 'use' | 'cord'; minLv?: number; gender?: 'M' | 'F'; friend?: number; knows?: string; knowsType?: string;   // cord: a Ringcord or a real trade (§4.2)
  party?: string; partyType?: string; weather?: 'rain'; atkDef?: -1 | 0 | 1; money?: number;
  count?: { k: 'walk' | 'ragefist' | 'bisharp'; n: number }; pid?: [mod: number, rem: number]; shed?: true; rule?: string;
}
// src/data/adventure/progress.json (new, bundled, about 12 KB)
interface ProgressData {
  v: 1;
  tms: { n: number; move: string; src: { gym: string } | { shop: string; price: number; badges: number } | { pickup: string } | { reward: string } }[];
  tutors: { id: string; map: string; moves: string[]; price: number; badges: number; post?: true }[];
  heirloom: { map: string; price: number; when: string };
  evo: { id: string; from: string; to: string; edge: Partial<AdvEvo> | null; why: string }[];   // null drops the edge
  alias: { species: Record<string, string>; move: Record<string, string>; item: Record<string, string> };   // DEX id → PokeAPI
  fallbackMoves: Record<string, string[]>; exclude: string[];
}
// src/adventure/tune.ts (02)
export const PROG = {
  EXP: { mult: 1.0, benchS: 2, luckyEgg: 1.5 },               // the level taper is 27's pace() and DIFF.pace
  FRIEND: { evo: 160, friendBall: 150, max: 255, bands: [100, 200], level: [5, 3, 2], walkM: 500,
    trainerWin: [1, 1, 0], bigWin: [3, 2, 1], item: [2, 2, 1], bath: 4, faint: -1, bell: 1.5 },
  EVO: { cutscene: 7.5, cancelHold: 0.6, cancelBy: 4.8, warmCap: 3, day: [6, 18] }, NICK: { max: 12 },
  BOX: { healR: 12 },                                          // m from a bothy's, hut's or camp's heal spawn (§7.1)
} as const;
```

```json
{ "n": 32, "move": "surf", "src": { "gym": "g04" } }
{ "id": "stantler", "from": "stantler", "to": "wyrdeer", "edge": { "on": "level", "minLv": 31 }, "why": "Psyshield Bash is not in its SV rows" }
```

**Module.** `src/adventure/progress/` **new** holds pure functions, so `tools/adv-check.mjs` runs them under node (02 §2).
- `growth.ts`: `award`, `applyExp`.
- `stats.ts`: `statsOf`, `maxHp`, over `ADVP.maxes` and `calcStats`.
- `moves.ts`: `startMoves`, `learnAt`, `evoOffers`, `rememberList`, `canTm`, `canTutor`, `teach`, `swapSlots`.
- `evolve.ts`: `evoFor`, `evolve`, `shed`.
- `friend.ts`: `bump`.
- `mon.ts`: `createMon`, `validateMon`, `nick`.

ADVP keeps its maths: the curves, `expGain`, `rescale` and catching. `useOn` gives way to 15's `items/effect.ts` (15 E1, §2.2 item 3). `ADVP.gain`, `evoFor`, `evoItem`, `evolve` and `learn` are superseded and never called.

## 9. Import pipeline: `tools/build-adv-dex.mjs` (new)

**Inputs.** The PokeAPI CSVs are fetched once into `tools/.cache/pokeapi/<sha>/` (ignored by `tools/*`), from `raw.githubusercontent.com/PokeAPI/pokeapi/<sha>/data/v2/csv/` with the commit pinned in the tool. This is the 2D tool's fetch-once pattern; nothing from the cache ships.

| CSV | Used for |
|---|---|
| `pokemon_species` (`gender_rate, capture_rate, base_happiness, is_baby, growth_rate_id, is_legendary, is_mythical, evolves_from_species_id`) | catch rate, happiness, gender ratio (−1 → 'N', else F = rate / 8), flags, prevo |
| `pokemon`, `pokemon_forms` (`identifier, species_id, base_experience, is_default`) | id maps, base EXP |
| `pokemon_moves` (`pokemon_id, version_group_id, move_id, pokemon_move_method_id, level`; 10.7 MB, streamed), `moves`, `version_groups` | §3.1, TM and tutor masks |
| `pokemon_evolution` (34 columns), `evolution_triggers` | `evos` |
| `items`, `pokemon_items`, `growth_rates`, `experience` (600 rows), `pokemon_egg_groups` | items, `held`, curve names and check, `eggGroups` |

The repo inputs are `public/sim/dex.js` (loaded in a vm, as the 2D tool does), `src/data/roster.json` and `progress.json`. An optional `--parity <2D pokedata.js>` argument keeps the tool path-free.

**Steps:**
1. **Ids.** A PokeAPI identifier minus hyphens is the DEX id. Otherwise `progress.alias`; otherwise the species' `is_default` row, as the 2D tool did for base EXP. Unmatched ids are reported, never guessed.
2. **Learnsets and masks** per §3.1 and §3.4.
3. **Evolution rows.** One per (from, to): `is_default = 1` first, else the highest `version_group_id` ≤ 27.
   - Triggers: 1 → `level`, 2 → `cord`, 3 → `use`, 4 → `shed`, 14-16 → `count` or `money`.
   - `gender_id`: 1 is ♀, 2 is ♂.
   - `minimum_happiness` and `minimum_affection` → `friend: 160`; `held_item_id` → `use` plus `time`.
   - Then the overrides apply, and edges into model-less species drop.
4. **Write** `public/adv/pokedata.js` (`window.ADV_DEX`, keys sorted) and `tools/.cache/adv-dex-report.json`: species per group, aliases, unmatched ids, TM counts, the parity diff.

**Self-checks (the build fails on any):**
- the curves equal `experience.csv` at all 600 points;
- Bulbasaur's rows are SV's (Vine Whip 3 … Solar Beam 36);
- Kadabra's edge is `cord`, Froslass needs ♀ and a Dawn Stone, and Eevee's first edge is Sylveon;
- group 25 has level-0 rows (Assumption 1);
- every stored move is in `legalMoves()`, and every item and `knows` move resolves;
- the output is ≤ 600 KB. The 2D file is 501 KB for 1,174 species, and v2 covers 971. Like all of `public/adv/`, it loads on first adventure entry (02 A10).

## 10. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `public/ui/za-theme.js` | `zaMonName(m) = m.set?.nickname \|\| zaName(m.sp)` for the player's plate (L1019) and the party cards (L1155). The foe plate (L1101) keeps the species name |
| `src/game/globals.d.ts` | Declare `natureMod`, `ABILITY_WORKS`, `ITEM_WORKS`, `archWord` |
| `.gitignore` | `!tools/build-adv-dex.mjs` |
| `public/sim/battle.js`, generated UI files | None. No `TUNE` change and no adventure-only battle rule (P1) |
| 01 §7.3, §6.2 | `AdvMon` gains the §8 fields. The slice ships level evolutions and TM01-08; the item, cord and friendship code ships too, and v1 supplies the items |
| 02 §2, §14 item 17 | `public/adv/pokedata.js` is built here; `tools/import-adv.mjs` stops copying it. Add `src/adventure/progress/` |
| 02 §6.2 | `kos[]` gains `caught?: true`. `watch.ts` counts landed Rage Fist hits and Bisharp KOs. Growth resolves through `progress/` |
| 02 §4, §8 | Overlays `remember`, `evolve` and `nickname`; event `{ t: 'learn'; idx: number; move: string }` |
| 05 §1.5, §7 | Badge TMs keep `tm_<move>` and are numbered TM08 … 64. The curve simulation uses `award()` with its `pace()` |
| 09 §3.4 | The item wheel applies items through 15's `FightItems` and `items/effect.ts` `apply()` (15 §7), not `ADVP.useOn` (§2.2 item 3) |
| 15 §1.6, §1.7, E11, §4.2 | §1.7's trade-item row follows §4.2: the item is used from the bag and consumed alone, with no Ringcord; the Ringcord row covers the plain and partner edges. The items Assumption 4 lists join the catalogue |
| 16 §3, §10 | The Boxes row opens `box` writable at a heal point and read-only elsewhere, a League round included (read-only, not disabled), with the description "Move Pokémon at a Centre or heal point." (§7.1). This answers 16 Q3 |
| 21 §2.4, 28 §2 | `opt.ringRule` gives way to `opt.levelCap` (`paced`, `free`, `strict`; default `paced`; 27 §7). The Settings row reads Level cap, not Ring Rule |
| 22 §3.4 | `on: 'cord'` edges fire with no Ringcord (15 E10); "11's Linking Cord" is dropped, since the item is `ringcord` |

## 11. Checks (`tools/adv-check.mjs`, progression pass)

1. **Curves.** `levelFor(expFor(n)) === n` for n = 1-100 in all 6 groups.
2. **Spawnable.** Every 08 §4 spawn-table row has a non-empty, legal `startMoves(species, minLevel)`.
3. **Evolution.** Every target has a model, every item is in the catalog, every `knows` move is reachable, and no plain trade edge is left without a rule.
4. **TMs.** 64 unique, unbanned moves. Every 8th is its gym's TM in `gyms.json` (05). Sold TMs carry a price and badges, and every source map is in `region.json` (03).
5. **Snapshot legality.** Every move an `AdvMon` can hold is in `legalMoves(species)`.
6. **Curve** (05 §7 and 27 §8.3's `curve`, with `award()` and its `pace()` at Standard · Paced). The lead is within ace − 3 … ace at every keeper's door, and the bench average within lead − 4.
7. **Friendship.** The starter reaches 160 by step 3, and nothing exceeds 255.
8. **Parity.** Species whose `levelMoves` changed from the 2D file are listed, and 05's teams are re-checked.

## 12. Edge cases

- **Rare Candy.** Refused at level 100, and at or above `CAPS[badges]` under Paced and Strict (27 §5.2). On a fainted Pokémon the level applies, HP stays 0, and evolution waits for a revive.
- **Big level jumps.** Prompts come in level order, with "Skip the rest". Skipped moves stay rememberable.
- **Tab closed mid-result.** EXP and levels save before the prompts, and a pending `evo` replays on load.
- **Pending `evo` on a boxed Pokémon.** Kept, and it plays when the Pokémon rejoins the party. Pending evolutions are keyed by `pid`, not by party index.
- **Shedinja** needs a free slot and a Poké Ball. Without either, only Ninjask appears, with no message.
- **Shedinja's sim max HP** falls with level; `rescale` keeps it at ≥ 1.
- **Everstone.** Using a Ringcord, trade item or stone is refused: "It won't evolve while it holds an Everstone."
- **Gender.** Genderless Pokémon fail gender conditions. Female-only lines never roll male.
- **Night level-up.** A Rockruff that levels at night waits for a daytime level.
- **TMs.** "Already knows" and "can't learn" refuse; cancelling costs nothing.
- **Level cap changed mid-game** (27 §6.5). Paced or Strict switched on over the cap only slows or stops gains; stored levels never drop, and Strict fights at the cap (27 §6.2). Catches and gifts above the cap are allowed (27 §10).
- **Sim updates.** A newly banned move is removed and refilled (§3.2). A species that loses its model keeps its entry for saved Pokémon (doll body, 02) but gets `spawn: false`.
- **Missing identity fields.** A Pokémon without `pid` or `gender` is filled on read: `pid` from a hash of `ot`, `met` and its index.

## Assumptions

1. **Evolution moves.** PokeAPI stores them as level-0 level-up rows, as the game data does. This is not confirmed: Bulbasaur has no evolution move to show it, and Charizard's API page was too long to read. If group 25 has none, `evoMoves` stays empty and those moves stay level-1 rows, reachable through the relearner.
2. **CSV schemas** are as on 2026-12-24: `pokemon_evolution` with 34 columns, version groups 1-32, learn methods 1-13, evolution triggers 1-18.
3. **Placeholder base EXP.** The per-step wild base EXP in §1.3 stands in until it is recomputed from 08 §4's spawn tables (weights × `ADV_DEX.baseExp`, per step). 27's EXP model uses the same placeholders (27 assumption 3).
4. **Items.** 15 owns the catalogue and the item effects (15 §1, §7).
   - **Already there:** the Ringcord, the trade items and the stones (15 §1.7), and Rare Candy (15 §1.2).
   - **Still to add:** Peat Block, Black Augurite and the Ability Capsule; and Lucky Egg, Soothe Bell and Everstone as `hold: true` adventure-effect items, as 15 §1.6 does `amuletcoin`. 15 E11 excludes the Everstone today; until it is lifted, §4.1's Everstone check and §12's refusal never fire. 15 §4.2 also needs §2.1's mint stall at T02.
   - **TM pickups** are 15 §1.8's finds and 15 §7's `PickupDef`s. 15 §1.8's disc list (49) still differs from §3.4's 64.
5. **Time of day.** 'Day' is 06:00-17:59 on 19 §1.2's game clock, a rule of 11's own that 19 §1.3 lists. It is exactly 08 §2.1's sunrise-to-afternoon blocks. 19 §1.3's block table puts the edges at 05:00 and 17:00, so `evoFor` reads the hour, never the block.
6. **UI.** 16 §4.2-§4.3 build Summary, `learnMove`, Remember, Nickname and the evolution end card from VISUAL-PLAN kit parts only: `zaTabs`, `zaRow`, `zaStatBlock`, `zaMoveCard`, `zaMeter`, `zaInfoCard`, `zaMarquee`, `zaKeyboardOpen`.
7. **Slice trainers** sit 0-2 levels above 03's opening wild bands.

## Open questions

1. Bench EXP always on, as here, or a toggle that starts off?
2. *Closed.* The Ring Rule ships as 27 DB7's Strict mode, beside Paced (the default) and Free. Whether Paced stays the default is 27 Q1.
3. Ringcord for the player's trade evolutions, or level thresholds like the NPCs' (34-40)?
4. Friendship 160 at these gains (Espeon around the second badge), or slower?
5. A free relearner available anywhere, or a paid Centre service?
6. 64 reusable TMs, or fewer, or single-use?
7. Mints and the Ability Capsule in v1?
8. Heirloom (egg) moves in the post-game, or never?
9. Online, show other players' nicknames, filter them, or show species names?
10. Gholdengo: 99,900 money, as here, or a coin item?
