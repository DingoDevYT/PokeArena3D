# Adventure mode, section 27: Difficulty and balance

Section 27 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day after the cross-section review. It owns the level curve as one table, how CPU tiers and levels trade against player skill, team strength, the difficulty options (presets, level cap, the Walker's Oath), EXP and catch pacing, and the balance tools.
- "01" to "29" cite those sections; their ids are used unchanged. **new** marks names that do not exist yet.
- † marks numbers computed for this section. Fight numbers come from the shipped sim: `public/sim/battle.js` loaded in a node vm the way `tools/balance-check.mjs` loads it, with nothing written; §8.2 turns that harness into `balance-check.mjs --exchange`. EXP numbers come from `ADVP.expGain` and the growth curves along 03 §3.2 (§5.1), and become `adv-balance.mjs curve`.
- `TUNE.DMG_SCALE` stays 0.5, and no adventure code writes `TUNE` (01 P1).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| DB1 | Levers | Difficulty moves only the CPU tier, foe team size and held items, the bag cap, the blackout cost and the player's own EXP pace. No setting changes a foe's level | 01 P1, 05 K10; the curve stays one contract |
| DB2 | Curve | One master table (§1) keyed by badges held | Any gym order (03 G2) |
| DB3 | Skill vs levels | One CPU tier step ≈ ×1.37 power ≈ 1.4 / 2.9 / 4.1 levels at Lv 15 / 30 / 45 †. Standard plans routine fights for a player who improves one step by 6 badges; no main-path gate rests on that until it is measured (DB12) | The exchange rate is measured; the learning curve is not yet |
| DB4 | EXP pace | A taper on each member's level against `CAPS[badges]` (§5), on by default and shown wherever EXP is shown (§5.4). 11's Ring Rule becomes Strict | Content pays 3-4× the EXP the curve needs; a median player ends up +10 over the 5th ace and +18 over the 8th †. A silent taper reads as a bug |
| DB5 | Wild tiers | By badges and temperament (§3), replacing 09 §2.2's by-level rule | A hard-tier wild 4 levels down beats a median player in 40 % of 1v1s and lasts 44 s †; 01 wants 15-45 s |
| DB6 | Presets | **Gentle · Standard · Fierce** (easy, normal, hard), stored as 05's `opt.tierShift` plus a derived bundle, for every fight | Generalises K10 (answers 05 Q3, 09 Q6) |
| DB7 | Level cap | **Paced** (default) · **Free** · **Strict** | Free is the grinder's valve; Strict is the challenge-run cap |
| DB8 | Nuzlocke | **Walker's Oath**: chosen at New Journey; one catch per map; fainted Pokémon retire; a blackout ends the oath, not the save | A 15-20 h save is never deleted |
| DB9 | Strength | `effLv` and team rating R from the sim's stat maths, with windows per category (§4) | One number per fight catches outliers |
| DB10 | Tools | `sim-balance.mjs` untouched. `balance-check.mjs` gains `--exchange`, `--items`, `--adv`. `tools/adv-balance.mjs` **new** | Reuses the vm harness, with `cpuThink` as the bot |
| DB11 | No silent adaptation | After 2 losses to one fight, one box offers that fight a tier gentler, or lifting the level cap (Free) while the taper is slowing the team (§6.3) | Players own their settings; a stuck player learns that levels have stopped paying |
| DB12 | Learning gate | On Standard the keepers fought at 6-7 badges and Silas (B4.3) play at hard. Champion waits for 29 G3's v1 fit (§8.4) to show the median player at the hard persona at 4-5 badges. Fierce (+1) and the League keep champion | The learning curve was fitted on slice testers, who stop at badge 1, and Paced removes out-levelling as a fallback (§2.3) |
| DB13 | Blackout cost | One rule, owned by 15 §5.3: `min(pct × money, LOSS[b] × top level)`, rounded down to 10, with `pct` 5 / 10 / 15 % by preset (§6.1, §7). 09 §6 calls it; 29 §13.2 checks it | Three formulas had drifted apart (09 §6, 15 §5.3, this section); the cap bounds a saver's loss on every preset |

## 1. Level curve

Every row is a function of b, the number of badges held when the fight starts (03 §3.1, 04 §3.4, 05 §2.6, 08 §3 and §10, 12 §3.2). `CAPS = [15, 19, 24, 29, 34, 38, 42, 46, 56]`.

| b | CAPS | Wild (rare +1, top-rare +2) | Route top · members | Staker | Gym tops · warden | Rival | Named elder | Keeper ace · size | Par lead at door (05) | Standard pace: full EXP to · ×0.1 above |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 15 | 3-11, opening ramp | 4-11 · 1-2 | — | 10-12 · 12 | 6 | 12-14 | 15 · 3 | 13 | 9 · 13 |
| 1 | 19 | 11-15 | 14-17 · 1-2 | 17 | 13-16 · 16 | — | 16-18 | 19 · 3 | 17 | 13 · 17 |
| 2 | 24 | 16-20 | 19-22 · 2-3 | 22 | 18-21 · 21 | 22 | 21-23 | 24 · 3 | 22 | 18 · 22 |
| 3 | 29 | 21-25 | 24-27 · 2-3 | 27 | 23-26 · 26 | 27 | 26-28 | 29 · 4 | 27 | 23 · 27 |
| 4 | 34 | 26-30 | 29-32 · 3-4 | 32 | 28-31 · 31 | — | 31-33 | 34 · 4 | 32 | 28 · 32 |
| 5 | 38 | 30-34 | 33-36 · 3-4 | 36 | 32-35 · 35 | 36 | 35-37 | 38 · 5 | 36 | 32 · 36 |
| 6 | 42 | 34-38 | 37-40 · 4-6 | 40 | 36-39 · 39 | — | 39-41 | 42 · 5 | 40 | 36 · 40 |
| 7 | 46 | 38-42 | 41-44 · 4-6 | 44 | 40-43 · 43 | Silas 48 | 43-45 | 46 · 6 | 44 | 40 · 44 |
| 8 | 56 | 48-52 | 51-54 · 4-6 | — | — | 54 | 53-55 | Elite 55-58 · 5/5/6/6; Champion 60 · 6 | 54 | 50 · 54 |
| post | 70 | 60-70 | 62-68 · 5-6 | — | — | 66 | 53-55 | rematch 65, Elite 68, Champion 70 | 65 | 64 · 68 |

- **Layering**, asserted at every b on rating R (§4.2), not on level: wild < route ≤ Staker < warden ≤ rival < keeper. Rating is used because species differ: a Lv 22 Ponyta and a Lv 22 Geodude are 2.6 effective levels apart †.
- **Post-game cap 70** is this section's pace cap after `champ` (01 §6.4's ceiling).
- **Generated.** `adv-balance.mjs curve --table` prints this table from `region.json` and the trainer data, so the document and the data cannot drift.

## 2. Skill against levels

### 2.1 What a level is worth

The sim's formulas make a mirror match a race of power P = sim HP × (2L/5 + 2) × max(Atk, SpA) × (Def + SpD)/2. The terms come from `calcStats` L111, `hpScale` L110 and the `⌊2L/5⌋ + 2` term of `calcDamage` L408. Growth per level, g(L) = d ln P / dL, for a mon with every base stat 80:

| Lv | 10 | 15 | 20 | 30 | 40 | 45 | 50 | 60 |
|---|---|---|---|---|---|---|---|---|
| g(L) | 0.30 | 0.22 | 0.15 | 0.11 | 0.085 | 0.076 | 0.069 | 0.058 |
| +3 levels = power × | 2.5 | 1.9 | 1.6 | 1.39 | 1.29 | 1.26 | 1.23 | 1.19 |

`hpScale` (flat 11.2 at Lv 18 and below) and `levelEase` blunt the HP and walk-speed gaps, but not the damage term. Early levels matter about 3× as much as late ones.

### 2.2 Measured exchange rate †

**Method.** CPU vs CPU 1v1 mirrors of Arcanine, Starmie, Gengar, Nidoking, Golem and Dewgong, each with fixed moves, on `grove` without cover, sides alternated. Each cell is 30-36 fights (±8-9 %; the 36 % at Δ 0 below is noise around 50 %). Side S plays at the base level, side U at base + Δ. The table gives S's win rate.

| S over U | Lv 30, Δ 0 | +3 | +6 | +9 | +12 | 50 % crossing at Lv 15 / 30 / 45 |
|---|---|---|---|---|---|---|
| normal over normal | 36 % | 19 % | 3 % | 0 % | 0 % | — (the +3 side wins 90 / 81 / 70 %) |
| normal over easy | 86 % | 50 % | 14 % | 6 % | 6 % | +1.5 / +3 / +3.5 |
| hard over normal | 83 % | 36 % | 28 % | 14 % | 3 % | +2 / +2 / +4.5 |
| champion over normal | 75 % | 69 % | 50 % | 36 % | 11 % | +3 / +6 / +8.5 |
| champion over easy | 92 % | 81 % | 72 % | 61 % | 36 % | +4 / +10 / > +9 |

**Result.**
- **One power ratio.** Through §2.1's g(L), every crossing is the same power ratio: one tier step ≈ ×1.37 (easy → normal ×1.35, normal → hard ×1.4), and two steps ≈ ×1.9. In levels, **one step = 1.4 at Lv 15, 2.9 at Lv 30, 4.1 at Lv 45 and about 5 at Lv 55**.
- **Fight lengths** at Lv 32 †:

  | Normal-tier side against foes 4-6 levels down | Wins | Fight length |
  |---|---|---|
  | Easy or normal foes | 90-100 % | 28-36 s |
  | Hard or champion foes | 47-77 % | 44-52 s |

### 2.3 Design rule

- **Personas.** Novice ≈ easy, median ≈ normal, skilled ≈ hard, expert ≈ champion. Humans aim perfectly with a mouse but read attacks more slowly under pressure than `cpuRead`'s 0.2 s floor. This mapping is a placeholder until §8.4 fits it.
- **Standard plans on learning, but no gate rests on it yet** (DB12).
  - **Routine and optional fights** target the median persona at 0-3 badges and the skilled persona from 6; at 4-5 the targets apply to the mean of both bots. Gentle runs novice → median and Fierce skilled → expert on the same schedule.
  - **The League** targets the late persona, skilled on Standard. Its valves are 05 K8's kept round, DB11's offer and the Free cap.
  - **The main-path gates at 6-7 badges** are the keepers fought 7th and 8th (any gym order, 03 G2) and Silas at B4.3. They target each preset's early persona (novice, median, skilled) until 29 G3's v1 fit shows the median player at the hard persona at 4-5 badges (§8.4). So Standard plays them at hard, one step over the median player as at 2-3; Fierce's +1 makes them champion, Gentle's −1 normal. Silas moves with the keepers because 05 K6 set them to match him.
  - **Why the gates wait.** The one-step learning curve was fitted only on slice testers, who stop at badge 1 (§8.4). Paced pays ×0.1 above CAPS − 2 (§5.2), so a median player who has not learned cannot out-level a champion-tier keeper: they would meet ×1.37 the power §4.3 planned, with no level valve. A wrong guess on a route trainer or an elder costs a detour; on a gate it is a wall. DB11's offer, now with the Free cap in it (§6.3), stays the valve on every gate.
- **Skill buys about one tier step.**
  - A player one step above the target persona clears a keeper one step of levels under par (3 levels at Lv 30) about as often as the target does at par.
  - Beyond one step, levels decide. A player two steps short needs Gentle or Free EXP, not only practice.
- **Keepers test preparation.**
  - A keeper sits at ×1.8-3.0 the expected party's power (§4.3), not counting the player's counters.
  - A super-effective STAB attacker doubles offence, and a full bag (15 E5) is worth ×1.5-2 bulk.
  - Prepared, the median player has the edge.
- **Routine fights test attrition, not skill.** Wild and route fights sit at ×0.2-0.75 (§4.4).

**Persona targets.** Win rates with the expected party at par, the preset's bag cap and §8.3's item policy, asserted by `adv-balance.mjs personas` with each row's target-persona bot. DB12's gated rows at 6-7 use the early persona's bot until G3; on Standard that is the normal bot against a hard keeper, the same one-step gap as the hard bot against a champion one.

| Fight | Gentle | Standard | Fierce |
|---|---|---|---|
| Route trainer, gym trainer, Staker | ≥ 85 % | ≥ 85 % | ≥ 75 % |
| Rival, boss, elder | ≥ 60 % | 45-70 % | 35-60 % |
| Keeper, first try, prepared | 55-80 % | 45-65 % | 35-55 % |
| Keeper, best of 3 | ≥ 90 % | ≥ 85 % | ≥ 70 % |
| League round (4 courts, bag only) | ≥ 45 % | 30-50 % | 20-40 % |
| Champion | ≥ 50 % | 40-60 % | 30-50 % |

Durations stay as 01 §2.1 and 12 §7 set them:
- wild: 15-45 s;
- route: 25-60 s at 0-1 badges, 60-120 s from 6;
- keeper: 4-8 min.

## 3. CPU tier per category

Standard, by badges held:

| Category | 0-1 | 2-3 | 4-5 | 6-7 | 8, League | Post | Owner |
|---|---|---|---|---|---|---|---|
| Wild, passive or skittish (with its pile-ons) | easy | easy | normal | normal | normal | normal | here (replaces 09 §2.2) |
| Wild, aggressive or territorial | easy | normal | normal | hard | hard | hard | here |
| Elder, named · roaming | normal · easy (from 1) | hard · normal | hard · normal | champion · hard | champion · hard | champion · hard | 08 §10.1 |
| Route trainer, class −1 / 0 / +1 | easy / easy / normal | easy / normal / hard | ← | ← | normal / hard / champion | ← | 12 §3.5 |
| Staker · Assessor | normal · — | normal · hard | normal · hard | normal · — | — | — | 04 §2.4, §3.4 |
| Gym trainer · warden | easy · normal | normal · normal | normal · normal (4), normal · hard (5) | normal · hard | — | — | 05 §2.6 |
| Rival | easy | normal | hard | — | hard | hard | 04 §2.3 |
| Keeper | normal | hard | hard | hard ‡ | champion (Elite Four, Champion) | champion (rematches) | 05 K6; 6-7: DB12 |
| Boss | normal (Onix) | hard (Odile) | hard (Pask) | hard ‡ (Silas) | champion (Silas, late order) | champion | 04 §3.4; 6-7: DB12 |
| Static legendary | — | — | — | — | — | champion | 08 §10.4 |

‡ Champion once 29 G3's v1 fit passes (`DIFF.learnGate`, §2.3, §8.4); until then Fierce's +1 makes them champion and Gentle's −1 normal. "Late order" is 04 §8's player who wins all 8 badges before B4.3: Silas then fights at 8-badge levels, in the League step, at champion.

The tutorial runs on `side.script` and has no tier (04 S04).

```ts
// FieldBattle.begin() (09 §2.2)
let t = BASE[cat](b);                               // the table above; BASE keeps 05 K6's champion at 6-7
if (gated(cat, b)) t = 'hard';                      // DB12: keeper and boss at 6-7 badges, until DIFF.learnGate.passed
t = step(t, presetShift(cat, sv));                  // Gentle −1; Fierce +1, except calm wild (routine fights stay quick)
if (tmp.gentle) t = step(t, -1);                    // DB11's offer, this fight only
cfg.cpu.tier = clamp(t, 'easy', 'champion');        // makeSide() reads cfg.tier (battle.js L199)
// mid-fight: 10 C8's riled +1 for 6 s, clamped, then restored
```

## 4. Team strength

### 4.1 Formulas by category

| Category | Levels | Size | Items | Owner |
|---|---|---|---|---|
| Wild group | `rnd(CAPS−8 … CAPS−4)`, rare +1, top-rare +2; mates up to +2 | ≤ 6 | 8 % carry | 08 §2.4, §3 |
| Elder | named `CAPS − 3 + d` (d 0-2); roaming: band top + 3 | 1, + ≤ 3 pile-ons | 05's ace item | 08 §10 |
| Route trainer | top `min(CAPS − 5 + rel, CAPS − 2)`, rel 0-3; earlier members `top − 1 − (k % 2)` | `SIZE[b]` by hash | Sitrus on the last from 5 badges | 12 §3.2 |
| Staker | ace `CAPS − 2` | 2-3 | as route | 04 §2.4 |
| Gym trainer | top = ace − 6 … − 3 (G01 −5 … −3) | 2-3 | none | 05 §2.4 |
| Rival | ace `CAPS − 2` (`juno_1` 6), members by `d` | 1-6 | none | 04 §2.3 |
| Keeper | ace `CAPS[b]`, members −1 … −3, joining at `from` | 3 (0-2), 4 (3-4), 5 (5-6), 6 (7) | 05 §2.6 | 05 §1.4 |
| Elite · Champion | 54 + court order · 60 | 5/5/6/6 · 6 | full | 05 §3 |
| Boss | Onix 12; Odile and Pask `CAPS`; Silas `CAPS + 2` | 1-6 | listed | 04 §3.4 |

### 4.2 Effective level and team rating

```ts
// src/adventure/difficulty.ts (new; pure, so tools run it under node, 02 §2)
P(m)     = hpSim · (2L/5 + 2) · max(atk, spa) · (def + spd) / 2       // calcStats(sp, L, nature); hpSim = round(hp · hpScale(L))
g(L)     = ln(Ppar(L + 2) / Ppar(L − 2)) / 4                            // par: all base stats 80; the secant smooths calcStats' floors
effLv(m) = L + [ln(P(m) / Ppar(L)) + ln(ITEM_POW[item]) + TIER_STEP[tier] · ln 1.37] / g(L)
R(team)  = top + 2 · log2(Σ 2^((effLvᵢ − top) / 3))                     // top = highest effLv; a member 3 below counts half
Π(team)  = (R(team) − R(party)) · g(CAPS[b])                            // log power ratio; e^Π = ×
```

- **`TIER_STEP`**: easy −1, normal 0, hard +1, champion +2. `R(party)` uses the expected party (§8.3) at the preset's target persona.
- **`ITEM_POW`** (first guesses; refit by `--items`):

  | Item | `ITEM_POW` |
  |---|---|
  | Thick Club, on the Cubone line | 1.5 |
  | Life Orb | 1.2 |
  | Type item | 1.12 |
  | Leftovers, Focus Sash, Weakness Policy | 1.1 |
  | Sitrus Berry (12.5 % after `HEAL_MULT`, L1297) | 1.08 |
  | Muscle Band, Wise Glasses | 1.05 |
  | Quick Claw, Lum Berry | 1.04 |
  | Anything else | 1 |

- **Gauntlets.** A run with no heal between fights (a League round, D10's trainers) is rated as one team.
- **Example.** Hob at 0 badges (Tauros 15, Doduo 12, Meowth 13, Adamant, normal tier) has effLv ≈ 16.1 / 9.8 / 8.8, so R = 17.1 †.

### 4.3 Windows

Standard windows on Π. The current values† use an expected party of 3-6 members at par and par − 2, with all base stats 80 × k: k = 0.65 at 0-1 badges, 0.8 at 2-3, 0.95 at 4-5 and 1.05 from 6. The party plays at Standard's target persona: tier step 0 at 0-3 badges, 0.5 at 4-5 and 1 from 6, except DB12's gated rows at 6-7, which use step 0 until 29 G3's fit passes. Those rows also play one step lower, so their Π barely moves: a step is worth slightly more levels to the higher-level foe, and Π falls by 0.01-0.02 †. The windows were set so that today's authored teams pass; they exist to catch drift and new content.

| Category | Π window | Power | Current values † |
|---|---|---|---|
| Wild group | ≤ −0.4 | ≤ ×0.67 | R02 Doduo ×3: ×0.36; Graveler pair at 4: ×0.58 |
| Route trainer | ≤ −0.3 | ≤ ×0.74 | Bryony ×0.54; Marn ×0.29; 3 members at 4: ×0.67 |
| Gym trainer, Staker | ≤ 0 | ≤ ×1.0 | Ewart ×0.93; Staker at 2: ×0.75 |
| Rival, warden | −0.7 … +0.4 | ×0.5-1.5 | `juno_2` ×0.94; `juno_5` ×1.34 |
| Elder | −0.3 … +0.5 | ×0.74-1.65 | Fold Bull ×1.10 |
| Boss | −0.5 … +0.9 | ×0.6-2.5 | Onix ×0.64; Odile ×1.73; Silas ≈ ×2.32 (hard against step 0; ×2.37 at champion against step 1) |
| Keeper | +0.6 … +1.1 | ×1.8-3.0 | Hob ×3.01 (top edge); Morwenna ×2.72 at 3, ≈ ×2.36 at 7 (hard against step 0; ×2.38 at champion against step 1) |
| Elite court · League round | +0.3 … +0.9 · +0.8 … +1.3 | ×1.35-2.5 · ×2.2-3.7 | Corin, first court: ×1.63 |
| Champion | +0.8 … +1.2 | ×2.2-3.3 | Moray ×3.10 |

- **Other presets.** The windows are the same for every preset. `R(party)` is computed at each preset's own target persona and pace anchor, so each preset is checked against its own player; DB12's gated rows use each preset's early persona until G3. Against that player, Gentle sits about 0.3 lower than Standard and Fierce about 0.2 higher at Lv 30, before Fierce's item and size extras.
- **Fixing an out-of-window team.** Change its items, size or tier, never the ace's level (05 K5).

### 4.4 Attrition

For each main-path segment between heal points (at most 1.5 km apart, 03 §8 rule 7), `personas --segment <map>` runs every sight trainer and 60 % of the wild groups the spawner would place (08 §5), carrying HP and status.

**Standard target, median bot:** it reaches the next heal with a conscious member in ≥ 95 % of runs, having used ≤ 60 % of the step's medicine basket (15 §5.2).

## 5. EXP and catch pacing

### 5.1 The oversupply

**Demand and supply.**
- **Demand.** 11 §1.3 budgets 12-29 KO-equivalents per step.
- **Supply.** 01 §2.2 offers 60-90: 25-35 fights, 6-8 trainers at ×1.5 per member, gym trainers, Stakers and 3-6 catches.
- **No brake.** `ADVP.expGain`'s gap term, `((2F + 10)/(F + M + 10))^2.5` (`../COMMS/PokeArena/src/adv-party.js` L22), slows an over-levelled member but never stops it.

The table models the lead's level minus the ace at each keeper door along 03 §3.2 †, with a medium-fast starter.
- **Styles.** Thorough is 35 wild fights and every trainer per step, median 25 and 85 %, skipper 10 and 55 %.
- **Model.** 3 catches per step; the party grows from 3 to 6; 11's base-EXP placeholders.

| Rule | Style | 1st | 2nd | 3rd | 5th | 7th | 8th | League gate |
|---|---|---|---|---|---|---|---|---|
| 11 as written | thorough | 0 | +4 | +7 | +12 | +18 | +20 | +22 |
| | median | 0 | +3 | +6 | +10 | +15 | +18 | +20 |
| | skipper | −2 | +1 | +3 | +6 | +10 | +12 | +14 |
| Paced, Standard | thorough | −2 | −1 | −1 | −1 | 0 | 0 | +1 |
| | median | −3 | −2 | −1 | −1 | −1 | −1 | 0 |
| | skipper | −3 | −2 | −2 | −2 | −1 | −1 | 0 |

- **Without a taper**, 05 §7's check (lead within ace − 3 … ace) fails from the 2nd keeper on. At the 5th door the median lead's 10 extra levels are ×2.5 power, so every later keeper falls below §4.3's window.
- **With Paced**, all three styles pass at every keeper door, with the bench within 1 level of the lead. A medium-slow starter lands within ±1 of the same values.

### 5.2 Pace

```ts
// src/adventure/difficulty.ts. Multiplies each member's award in 11 §1.2's award(), after the Lucky Egg
export function pace(level: number, sv: AdvSave): number {
  const mode = (sv.flags['opt.levelCap'] as LevelCap) ?? 'paced';
  if (mode === 'free') return 1;
  const champ = !!sv.flags.champ, cap = paceCap(sv);                         // champ ? DIFF.pace.postCap : REGION.caps[min(8, badges)]
  if (mode === 'strict' && !champ && level >= cap) return 0;
  const gap = level - (cap + DIFF.presets[preset(sv)].paceAnchor);           // anchor −3 Gentle, −6 Standard, −8 Fierce
  for (const [hi, k] of DIFF.pace.steps) if (gap <= hi) return k;            // [[−6, 1.5], [−3, 1.2], [0, 1], [2, 0.5], [4, 0.25]]
  return DIFF.pace.over;                                                     // 0.1
}
```

Standard, read as levels:

| Level | ≤ CAPS − 12 | to CAPS − 9 | to CAPS − 6 (band middle) | to CAPS − 4 | to CAPS − 2 (par lead) | above |
|---|---|---|---|---|---|---|
| EXP × | 1.5 | 1.2 | 1 | 0.5 | 0.25 | 0.1 |

- **Catch-up is built in.** A fresh catch at the band middle reaches CAPS − 4 in about 11 KOs it takes part in, or about 23 on the bench share (4 badges) †.
- **Rare Candy** is refused at or above CAPS[b] in Paced and Strict.
- **New badge.** Each new badge raises CAPS, so full EXP returns whatever the gym order.
- **After `champ`** the cap is 70. Levels 71-100 need Free or Rare Candy (11 §1.1).

### 5.3 Catch pacing

- **Supply.** 3-6 catches per step (01 §2.2), from at most 12 species per zone per half-day (08 §4.4). They arrive 2-6 levels under the par lead, and §5.2 closes the gap within one route segment.
- **Balls.** 15 §5.2's basket buys 5-10 balls per step. At 20 % HP, a rate-190 species takes 1.3 Poké Balls and a rate-45 one 4.3 Great Balls, or 2.4 if unaware (10 §4.4). The basket covers 4-6 catches, a rare one among them.
- **Presets never change catch odds.** In catching, aim, back strikes and bullseyes (10 §4) are the skill.
- **Oath runs** allow one catch per map. 03 §3.2's path has up to 34 maps with wild tables; a typical oath run catches 15-20. The taper still brings a smaller party to par.

### 5.4 Showing the pace

The taper is never silent. Each EXP surface below shows the multiplier or the level where full EXP ends. That level is `fullTo(sv)`, the cap plus the preset's anchor (§5.2): Lv 32 at 5 badges on Standard, 35 on Gentle, 30 on Fierce, and 64 after `champ` on Standard.

| Where | Owner | What it shows |
|---|---|---|
| EXP panel, one `zaRow` per gainer | 09 §5.2 | A `dis` chip (VISUAL-PLAN §1.2, label at 55 %) at the row's right end, before any LV UP pennant: "PACED ×0.5", "PACED ×0.25" or "PACED ×0.1" whenever that member's `pace()` is under 1. Strict at the cap: "AT CAP", and the meter stays still. No chip at ×1 or above, so catch-up awards look normal |
| `+N EXP` callout at each KO | 11 §1.2 | The paced amount, so the callout and the panel agree. No chip mid-fight |
| Summary, Stats tab | 16 §4.2 | The EXP hairline gains a level scale: under it, a 2u `hair` track of the same width spans Lv `CAPS[b] − 12` … `CAPS[b]`. The member's level fills the track in `accent`, at full alpha up to a 2 × 12u white tick at the end of Lv `fullTo()` and at 45 % past it. Under the track, in `ZA.fB(17u)` at 70 %: "Full EXP to Lv 32 · next badge raises it". The "1,240 / 2,000 EXP" line is unchanged |
| TIP `tip.pace` | 04 §4.5 | After the first award that paid any member under ×1, until done by 04 §4.5's rule (row below) |
| Struggle offer | §6.3 | "Lift the level cap (Free)" beside the gentler tier |
| Level cap row | §6.5, 28 §2 | Its one-sentence description |

**Label variants.** At 8 badges: "Full EXP to Lv 50 · becoming Champion raises it". After `champ`: "Full EXP to Lv 64". Strict: "Full EXP to Lv 32 · none from Lv 38 · next badge raises both". Free hides the track and the label. Gentle and Fierce print their own `fullTo()`.

**TIP row** (04 §4.5's table; text in `dialogue/en/tips.json`):

| Key | Shows when (`show`) | Text | Leaves when (`until`) | Ctx |
|---|---|---|---|---|
| `tip.pace` | `exp.k<1`: the last award paid some member under ×1 | "Past Lv {exp.full}, EXP shrinks until your next badge; Options → Challenge → Level cap changes this." (91 characters at Lv 9.) At 8 badges: "…until you become Champion; …" | `since.m>=40` | field |

- **Keys.** `exp.k` (the lowest `pace()` the last `award()` paid, 1 before any) and `exp.full` (`fullTo(sv)`) are read-only virtual keys (14 §3.3) whose source is `rewards.apply()` (09 §5.1, step 2).
- **When it lands.** Standard pays in full only to Lv 9 at 0 badges, so most slice runs see the TIP once the lead passes Lv 9, after that fight's result pages. It is one more one-at-a-time row in 04 §4.5's chain, and the Ring Log's Tips tab keeps it.

## 6. Difficulty options

### 6.1 Presets

`opt.tierShift` (−1, 0, +1; 05 K10) selects the preset. The rest of the bundle comes from `src/data/adventure/difficulty.json` **new**.

| Lever | Gentle | Standard | Fierce |
|---|---|---|---|
| CPU tier (§3) | −1 | 0 | +1 (calm wild unchanged) |
| Pace anchor (§5.2) | CAPS − 3 | CAPS − 6 | CAPS − 8 |
| Bag uses per fight (replaces 15 E5) | 4 + foe size, max 10 | 2 + foe size, max 8 | 2 + ⌈size / 2⌉, max 5 |
| Keeper, rival and boss items (05 §2.6 rows) | one row later | as listed | one row earlier |
| Keeper members | as listed | as listed | join one badge earlier |
| Route trainer size (`SIZE[b]`) | minimum | by hash | maximum |
| Blackout `pct` in 15 §5.3's one rule (below) | 5 % | 10 % | 15 % |
| Median lead at the door † | ace −1 … +2 | ace −3 … −1 | ace −4 … −2 |
| Target persona, early → late (DB12's gated 6-7 rows: early until G3) | novice → median | median → skilled | skilled → expert |

**Effect against Standard, at Lv 30:**
- **Gentle** ≈ ÷1.9: one tier step plus 3 levels.
- **Fierce** ≈ ×1.7 before its extras. Where the base tier is already champion, the items, members and bag carry the difference.

**Changing presets.** The preset can change at any time outside a fight; the next `begin()` reads it. Teams that 12 §2.2 has already warmed are regenerated.

**Blackout cost** (DB13). One rule for every preset. 15 §5.3 owns it and its cap, `LOSS = [8, 16, 24, 36, 48, 64, 80, 100, 120]` in `EconomyDef.blackout.cap`; this section owns only `pct` (§7). The cap survives on every preset.

```ts
// src/adventure/items/economy.ts (15). 09 §6 calls it after the party is written back; 29 §13.2 item 4 checks it
export function blackoutLoss(money: number, sv: AdvSave): number {
  const b = Math.min(8, sv.badges.length), top = Math.max(1, ...sv.party.map((m) => m.level));   // top party level
  const pct = DIFF.presets[preset(sv)].blackoutPct;                                          // 0.05 / 0.10 / 0.15
  return Math.floor(Math.min(pct * money, ECON.blackout.cap[b] * top) / 10) * 10;            // rounded down to 10s
}
```

- **No cost.** A lost `mayLose` fight; 28 §11's TRY AGAIN, which restores the pre-fight snapshot; a League court lost on Gentle or Standard (05 §3.1). Fierce's League loss is a blackout and pays it.
- **On 15 §5.2's curve** †, with money = that table's "on hand after" (88,000 at 8 badges, at the credits) and the top level = §1's par lead:

  | Badges | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
  |---|---|---|---|---|---|---|---|---|---|
  | Cap, LOSS[b] × par lead | 104 | 272 | 528 | 972 | 1,536 | 2,304 | 3,200 | 4,400 | 6,480 |
  | Gentle, 5 % | 100 | 270 | 520 | 970 | 1,510 | 2,070 | 2,250 | 3,000 | 4,400 |
  | Standard, 10 %; Fierce, 15 % | 100 | 270 | 520 | 970 | 1,530 | 2,300 | 3,200 | 4,400 | 6,480 |

- **Reading it.** On the curve the cap binds at 10 % and 15 %, so Standard and Fierce lose the same; Fierce's 15 % bites only on a purse under cap ÷ 0.15 (15,360 at 5 badges). Gentle's 5 % binds from 4 badges on. Open question 9 asks whether the cap should scale by preset too.

### 6.2 Level cap

| Mode | EXP | In fights | Rare Candy | At `champ` |
|---|---|---|---|---|
| **Paced** (default) | §5.2's taper | real levels | refused at ≥ CAPS[b] | cap → 70 |
| **Free** | 11 as written | real levels | allowed | — |
| **Strict** | taper; 0 at ≥ CAPS[b] | members above CAPS[b] fight at CAPS[b] | refused at ≥ CAPS[b] | becomes Paced |

**Level sync.**
- `begin()` builds sets with `level: min(level, cap)`, and `makeMon` rebuilds stats from level and nature alone (11 P1, as 22's Even rule does).
- HP enters as a fraction, `round(s.hp / s.hpMax × m.maxHp)`, and 09 §5.2's write-back converts it back.
- Moves learned above the cap stay usable.

### 6.3 Struggle offer (DB11)

- **Counting.** `save.assist[id]` counts losses (blackouts and `mayLose` losses) to each trainer or beat. A win clears it.
- **Offer.** At 2 losses, the next start of that fight asks once, before `begin()`, in one `sys` box with 13 §2.3's `ask`: "That one's had the better of you twice." Focus starts on the first option.
  - **Take it gentler this time.** −1 tier for that fight only (`tmp.gentle`). If the foe is already at easy, +2 bag uses instead.
  - **Lift the level cap (Free).** Listed only while `opt.levelCap` is not `free` and the lead's `pace()` is under 1, that is while the taper is cutting the lead's EXP. It writes `opt.levelCap = 'free'`, the Settings row's flag, and a second `sys` box says "Level cap is Free now. Options → Challenge changes it back." A talk or script start (keepers at the door, gym trainers, rivals, bosses) then ends like 04 §8's Not yet: the trigger re-arms and nothing replays, so the player can train first. A sight trainer's fight goes ahead.
  - **No.** The fight as it stands.
- **Never** offered for wild fights.

### 6.4 Walker's Oath

| Rule | Detail | Hook |
|---|---|---|
| Chosen once | On the New Journey "Journey rules" card; `createJourney()` is the only writer of `opt.oath` | 21 §2.6 |
| One catch per map | The first wild fight on each 03 `MapDef` id is its encounter (surf, fishing and elders included). Balls work only in that fight. Its end closes the map: `caught`, `fled`, `ko`, `escaped` or `lost` | `FieldBattle.begin()` / `end()` |
| Dupes clause (on) | A species whose line is already in `dex.caught` doesn't use the map | `oathCanCatch()` |
| Shiny clause | Always catchable; uses no map | same |
| Gifts, bosses | The starter is free. The D01 Onix is D01's encounter while D01 is open | 04 S08 |
| Fainted = retired | At `end()`, members at 0 HP move to `save.oath.stones`, shown read-only in the box ("Rested at {map}, day n"). Mid-fight, revives are refused on fainted members | 09 §5.2, 15 §2.4 |
| `mayLose` fights | Retirements apply; the story goes on | 04 §8 |
| Blackout | The oath ends; the stones return to the boxes and the save continues as a normal journey | 09 §6 |
| Reload mid-fight | The pre-fight autosave carries `oath.live`. On load the fight resolves as `fled` (the map closes) or the trainer re-arms. Nothing retires, and `oath.reloads` +1 shows on the trainer card. Restoring older autosaves (16 §11.2) is hidden while the oath runs | 21 §4 |
| End | At `champ` the card reads "Oath kept" and the rules lift. Abandoning is an armed row, one-way | 16 §11.1 |

The oath pairs well with Strict but does not require it. Slot and trainer cards show an OATH pennant with the badge count, or "Oath kept" in `gold`.

### 6.5 UI and storage

- **Settings → CHALLENGE** (16 §11.1). Rows:
  - Difficulty `Standard · Gentle · Fierce`;
  - Level cap `Paced · Free · Strict`, described "Paced slows EXP past the level this part of the region expects, until your next badge; Free always pays in full; Strict pays nothing at the cap." (§5.4's TIP and §6.3's offer name this row);
  - Walker's Oath, read-only, with an armed "Abandon the oath" row while it runs.

  The rows dim in a fight. "Slower gym hazards" moves to PLAY as a STORE preference, as in 21 §2.4.
- **New Journey.** After the name, one `zaInfoCard` "Journey rules" shows the same three rows (VISUAL-PLAN kit, no new tokens). Enter accepts Standard · Paced · Off, so a new player spends one input.
- **Pennants.** The slot and trainer cards show GENTLE (`mint`) or FIERCE (`gold`). `ZA_DESC` gains one line per row.
- **Online** (22). Link duels keep 22's level rules and ignore presets. A co-op wild group follows the preset of the member it was spawned for.

## 7. Data

```json
// src/data/adventure/difficulty.json (new, bundled, ≈ 3 KB)
{ "v": 1, "tierStep": 1.37,
  "presets": {
    "gentle":   { "tierShift": -1, "paceAnchor": -3, "bag": [4, 1, 10],  "itemRows": -1, "memberJoin": 0,  "routeSize": "min",  "blackoutPct": 0.05, "persona": ["easy", "normal"] },
    "standard": { "tierShift": 0,  "paceAnchor": -6, "bag": [2, 1, 8],   "itemRows": 0,  "memberJoin": 0,  "routeSize": "hash", "blackoutPct": 0.10, "persona": ["normal", "hard"] },
    "fierce":   { "tierShift": 1,  "paceAnchor": -8, "bag": [2, 0.5, 5], "itemRows": 1,  "memberJoin": -1, "routeSize": "max",  "blackoutPct": 0.15, "persona": ["hard", "champion"] } },
  "pace": { "steps": [[-6, 1.5], [-3, 1.2], [0, 1], [2, 0.5], [4, 0.25]], "over": 0.1, "postCap": 70 },
  "learnGate": { "passed": false, "badges": [6, 7], "cats": ["keeper", "boss"], "fit": null },
  "wildTier": { "calm": ["easy", "easy", "normal", "normal", "normal", "normal"], "fierce": ["easy", "normal", "normal", "hard", "hard", "hard"] },
  "windows": { "wild": [null, -0.4], "route": [null, -0.3], "gym": [null, 0], "rival": [-0.7, 0.4], "elder": [-0.3, 0.5],
               "boss": [-0.5, 0.9], "keeper": [0.6, 1.1], "elite": [0.3, 0.9], "round": [0.8, 1.3], "champion": [0.8, 1.2] } }
```

`wildTier` bands are badges 0-1, 2-3, 4-5, 6-7, 8 and post-game. `blackoutPct` is the only blackout number here; 15's `EconomyDef.blackout` keeps the LOSS cap and the rounding (§6.1). `learnGate` is DB12's switch: `fit` stays `null` until §8.4's v1 fit passes, then holds `{ build, testers, median }`, and only then may `passed` be `true`.

```ts
// src/adventure/difficulty.ts (new)
type Tier = 'easy' | 'normal' | 'hard' | 'champion'; type Preset = 'gentle' | 'standard' | 'fierce'; type LevelCap = 'paced' | 'free' | 'strict';
export const preset = (sv: AdvSave): Preset => (['gentle', 'standard', 'fierce'] as const)[((sv.flags['opt.tierShift'] as number) ?? 0) + 1];
export function tierFor(cat: Cat, base: Tier, sv: AdvSave, once?: boolean): Tier;
export function bagCap(foeSize: number, sv: AdvSave): number;
export function pace(level: number, sv: AdvSave): number;
export function paceCap(sv: AdvSave): number;                      // CAPS[min(8, badges)], or DIFF.pace.postCap after champ
export const fullTo = (sv: AdvSave): number => paceCap(sv) + DIFF.presets[preset(sv)].paceAnchor;   // last level paid in full (§5.4)
export const gated = (cat: Cat, b: number): boolean =>              // DB12
  !DIFF.learnGate.passed && DIFF.learnGate.cats.includes(cat) && DIFF.learnGate.badges.includes(b);
export function syncLevel(set: AdvMon, sv: AdvSave): AdvMon;
export function effLv(m: { species: string; level: number; nature: string; item: string }, tier: Tier): number;
export function rating(team: Parameters<typeof effLv>[0][], tier: Tier): number;
export function oathCanCatch(sv: AdvSave, map: string, species: string, shiny: boolean): true | string;   // string: refusal line
export function oathSettle(sv: AdvSave, out: BattleOutcome, map: string): void;

// AdvSaveV1 (21 §2.1): optional, no migration
oath?: { since: string; dupes: boolean; maps: Record<string, 'caught' | 'fled' | 'ko' | 'escaped' | 'lost' | 'dupe'>;
         stones: (AdvMon & { rested: { map: string; day: number } })[]; reloads: number;
         live?: { map: string; kind: 'wild' | 'trainer'; trainer?: string };
         done?: { how: 'champ' | 'blackout' | 'abandoned'; day: number; badges: number } };
assist?: Record<string, number>;
```

**Flags** (14 §3.2):

| Key | Type | Default | Notes |
|---|---|---|---|
| `opt.tierShift` | num −1 … 1 | 0 | 05 K10 |
| `opt.levelCap` | str `paced \| free \| strict` | `paced` | |
| `opt.oath` | bool | false | Written only by `createJourney()` |
| `opt.ringRule` | — | — | `dead: true`; any stored value reads as `paced` |

## 8. Balance tooling

### 8.1 What exists

- **`tools/sim-balance.mjs`** (`BALANCE_PATCHES`, `TUNE.BAL`, the `cpuRead` patches) is move balance, and the adventure never edits it. Changing it, `AI_TIERS` (L2130) or `TUNE` reruns §8.2-§8.3, because the exchange rate rests on hit rates.
- **`tools/balance-check.mjs`** keeps its per-move ceiling, walk, evade and duel DPS against `TIER`, and its `--cpu` mode (trainer teams at Lv 50).
- **Gates.** `sim-check.mjs` and `terrain-check.mjs` stay gates (01 P1).

### 8.2 `balance-check.mjs` additions

- **Shared boot.** `tools/lib/simvm.mjs` **new** holds the vm setup: 7 sim files, `BODY3D` from `roster.json` and `hurt.json`, the per-frame `BODYV3D` and a seeded `Math.random`. `balance-check`, `sim-check` and `adv-balance` all import it.
- **`--exchange [base=30] [fights=36]`** runs §2.2's grid and fits the step ratio. It fails if a step leaves ×1.2-1.6, or if `TUNE.DMG_SCALE !== 0.5`.
- **`--items`** runs one held item on side S at Δ 0 and refits `ITEM_POW` as the level offset that restores 50 %.
- **`--adv [fights=40]`** (12 §7) runs generated route teams per badge band against the expected party with the normal bot. It reports median time, HP lost and win rate.
- **Runtime †:** about 0.2 s per 1v1 at Lv 30 on one core; §2.2's 1,260-fight grid took 215 s.

### 8.3 `tools/adv-balance.mjs` (new)

- **`curve [--preset] [--cap] [--table]`** runs §5.1's model with `award()` and `pace()` from `src/adventure/` (node type stripping). It fails if Standard · Paced puts any style's lead outside ace − 3 … ace (05 §7.5, 11 §11.6), or the bench below lead − 4.
- **`ratings`** computes R and Π for every trainer at b 0-8 and post-game, under each preset, plus every elder and a typical group per encounter table. DB12's gated rows use each preset's early persona while `learnGate.passed` is false. It fails outside §4.3's windows or §1's layering, and when `learnGate.passed` is true with no `fit`.
- **`personas [--fight id] [--segment map]`** runs team fights.
  - **Party.** Per step, the expected party is the 6 most-weighted Grade A species met so far, with `evolveTo()`, `ADVP.moves()` and the `curve` levels.
  - **Bot.** `cpuThink` plays side 0 at the persona tier: the row's target persona, or the early one for DB12's gated rows until the gate passes. "Prepared" leads with the member whose best `expectedFrac` against the foe's first member is highest.
  - **Items.** The bot heals at < 35 % HP within the bag cap and the 6 s cooldown, with the 1.0 s busy time applied as `e.lock` (15 E4).

  It fails outside §2.3's targets.
- **`--fast`** (8 fights per cell) runs inside `tools/adv-check.mjs`. The full run is for release and takes at most 10 min. Results go to `tools/.cache/adv-balance.json`.

### 8.4 Playtest calibration

- **Logging.** Dev, `?debug` and `?playtest` (29 §13.4) builds log each fight: `{ id, kind, b, preset, partyLv, foeLv, tier, seconds, dealt, taken, dodges, items, result }`, from `B.sides[i].dealt`, `hits` and the juice log `B.jx`.
- **Fitting.** The player's dealt/taken ratio, level-normalised by §2.1, is matched to the bots' ratios in the same fight; the closest tier is the player's persona.
- **Slice refit.** Ten testers through the slice refit §2.3's persona mapping before v1. The slice ends at badge 1, so it cannot measure learning.
- **v1 fit: the learning gate** (DB12; a requirement of 29 §13.1's G3 until it passes once).
  - **Who.** At least 6 testers new to the build, on Standard · Paced from a new journey (learning is what it measures, so no fixture start), each with ≥ 12 logged trainer, warden, rival or keeper fights at 4-5 badges. 29 §13.3's v1 testers count toward the 6.
  - **Pass.** The median tester's fitted persona is hard or champion.
  - **On a pass.** `learnGate.fit` records `{ build, testers, median }` and `passed` turns true. Standard's keepers at 6-7 and Silas go to champion (05 K6), and their rows are planned, rated and asserted at the late persona again.
  - **On a miss.** The gates stay at hard. Standard's other 6-7 rows are re-rated at the median persona (step 0); any team that leaves its window is fixed by items, size or tier, never level (§4.3). The 4-5 targets are asserted with the normal bot alone.
  - **When.** At each G3 whose testers have reached 4-5 badges, until it passes. Nothing else turns `passed` true, and `ratings` refuses `passed` without a `fit`.

## 9. Changes to existing code and other sections

| File or design | Change |
|---|---|
| `public/sim/battle.js`, `tools/sim-balance.mjs`, `sim-damage.mjs`, `import-sim.mjs`, `src/data/trainers.json`, `public/ui/ui.js` | None. Battle vs CPU's Difficulty row (`DIFFS`, `ui.js` L299-327) is untouched |
| `tools/balance-check.mjs`; `tools/lib/simvm.mjs`, `tools/adv-balance.mjs` **new** | §8. `.gitignore` whitelists the two new path-free tools |
| `src/adventure/difficulty.ts`, `src/data/adventure/difficulty.json` **new** | §7, with `paceCap()`, `fullTo()`, `gated()` and `learnGate` |
| `src/adventure/progress/growth.ts` (11) | `award()` multiplies by `pace()` and returns each member's multiplier beside its gain (`{ gain: number[]; k: number[] }`) for the EXP panel. `PROG.CAP` and the Ring Rule path are removed |
| `src/adventure/battle/field.ts` (09) | `begin()`: §6.3's offer before it, `tierFor()` with DB12's `gated()`, `syncLevel()`, `oath.live`. `end()`: `oathSettle()`, and synced HP written back as a fraction |
| `src/adventure/battle/rewards.ts`, `ui/result.ts` (09) | §5.4's PACED chip from `award()`'s `k`; the source of `exp.k` and `exp.full` |
| `src/adventure/items/economy.ts` (15) | `blackoutLoss()` (§6.1), the one blackout rule |
| `src/adventure/battle/catch.ts` (10) | Balls are refused with `oathCanCatch()`'s line |
| `src/adventure/story/teams.ts` (04, 05, 12) | `teamFor(def, badges, preset)` applies `itemRows`, `memberJoin` and `routeSize` |
| `src/adventure/core/save/schema.ts` (21) | `oath?`, `assist?` and the flag rows |
| `public/ui/za-theme.js` | `ZA_DESC` lines for the CHALLENGE rows (Level cap's text is in §6.5) and the Journey rules card |
| 01 §6.2, 04 §8 | "10 % of your money" becomes "a capped share of your money: 5 / 10 / 15 % by preset, at most LOSS[b] × the top level" (15 §5.3, §6.1) |
| 04 §3.4 | `silas` at B4.3: hard on Standard until 29 G3's v1 fit passes, then champion (DB12); champion when fought at 8 badges. `silas_pg` stays champion |
| 04 §4.5 | The `tip.pace` row (§5.4) |
| 05 K6, §2.6 | Keepers at 6-7 badges: hard on Standard until G3's fit passes, then champion; the Elite Four and the Champion stay champion. §2.6's 7th and 8th rows read "hard (champion after G3)". K6's rationale gains: Silas moves with them |
| 05 K10 | Covers every fight through §6.1 |
| 08 §8.4 | The level turns `gold` at one tier step of effLv above the lead (2 / 3 / 4 / 5 levels at Lv 15 / 30 / 45 / 55), not at lead + 6 |
| 08 §10.1 | Named elders keep champion from 6 through §3's elder row, no longer through 05 K6, whose 6-7 cell now waits on G3 |
| 09 §2.2 | Wild tiers follow §3; keepers and Silas at 6-7 through DB12 |
| 09 §5.2 | The EXP panel's `dis` chip; the callout prints the paced amount (§5.4) |
| 09 §6, §9 | Money drops by `blackoutLoss()`, not `floor(money × 0.10)`; `BT.LOSS_MONEY` goes. Answers 09 Q8 |
| 11 P5, §1.2-§1.3 | The Ring Rule becomes §6.2. §1.3's "mult stays 1.0" gives way to §5.1. §1.2's `+N EXP` callout prints the paced amount (§5.4) |
| 12 N10 | The preset shift reaches route trainers |
| 14 §3.1, §3.3 | `opt.levelCap` gains one writer, §6.3's offer. Virtual keys `exp.k` and `exp.full` (§5.4) |
| 15 E5 | Bag cap per preset (§6.1) |
| 15 E13, §5.3, §7 | One blackout rule, §6.1's `blackoutLoss()`: `min(pct × money, LOSS[b] × top level)`, rounded down to 10. E13 reads "blackout: 27 §6.1's percentage, capped by LOSS". `EconomyDef.blackout` becomes `{ cap: number[]; round: 10 }`, its `pct: 0.1` moving to `difficulty.json`'s `blackoutPct`. The LOSS cap stays on every preset. Answers 15 Q4 |
| 16 §4.2 | §5.4's level track, tick and label on the Stats tab |
| 16 §11.1, 21 §2.4, 28 §2 | §6.5's rows; `opt.levelCap` and `opt.oath` join `opt.tierShift`. 28 §2's CHALLENGE row reads Level cap (Paced · Free · Strict), not Ring Rule, because §5.4's TIP and §6.3's offer name it |
| 28 §11 | The Silas example: hard on Standard until G3, so Gentle makes him normal (0.38 s react, 30 % dodge) |
| 29 §13.1 G3 | Required gains §8.4's v1 fit until it passes once; only a pass sets `learnGate.passed` |
| 29 §13.2 item 4, §13.4 | The blackout check reads "money − `blackoutLoss()`: on Standard at 0 badges, 8 × the top level rounded down to 10, so 80-100 in the slice", not "−10 % money". §13.4's playtest log export carries §8.4's fight rows |

## 10. Edge cases

- **Mid-fight changes** apply at the next `begin()`.
- **A new badge** recomputes levels, tiers and pace at the next fight or award.
- **Strict, arrivals above the cap.** A gift (`mon` op) or a Link trade (22) above the cap fights at the cap and earns nothing until the cap passes it. Its stored level is untouched.
- **Over-levelled old saves** keep their levels; pace pays ×0.1 until CAPS catches up.
- **Gentle at easy.** Riled (10 C8) still lifts easy to normal for 6 s. DB11 gives bag uses instead of a lower tier.
- **Fierce at champion.** Items, members and the bag carry the difference.
- **The learning gate passes in a later build.** Standard's 6-7 keepers and Silas go to champion at their next `begin()`, like any balance change; fights already won are untouched, and the patch note names it.
- **Lifting the cap from the offer.** It is the Settings flag, so it holds for the rest of the journey and Options → Challenge turns it back. Under Strict it also ends level sync at once.
- **Blackout with a small purse.** The loss rounds down to 10s, so a Standard purse under 100 loses nothing; money never goes negative.
- **Pace display after a badge.** A new badge raises `fullTo()` at once, so the summary's tick moves and the next panel may show no chip.
- **Oath:**
  - a party with nobody conscious blacks out, which ends the oath;
  - a pile-on group is one encounter;
  - a fishing bite is the map's encounter;
  - maps without a wild table are skipped;
  - post-game statics come after `champ`.
- **Co-op** (22). Tier, levels and pace are per player.
- **Battle vs CPU unlocks** (05 §1.5) keep their rematch teams; that mode's Difficulty row overrides their tier.
- **Damage dial.** `adv-balance.mjs` and `--exchange` refuse to run unless `TUNE.DMG_SCALE` is 0.5.

## Assumptions

1. **Personas.** The persona mapping is a placeholder until §8.4's slice refit, and Standard's one-step learning curve until its v1 fit. No main-path gate depends on the curve before then (DB12).
2. **The exchange rate is 1v1.** It was measured on mirror 1v1s without cover. Team fights, terrain and type matchups move it, so §8.3's persona fights are the gate.
3. **EXP model inputs.**
   - Content counts per step are 01 §2.2's and 12 §3.4's (about 8 route trainers per step).
   - Base EXP uses 11 §1.3's placeholders.
   - Catches arrive at the band's middle.
   - The lead takes part in 70-80 % of KOs.
4. **Guesses.** `ITEM_POW` and §4.3's party model are first guesses; `--items` and `personas` replace them.
5. **Tier writes.** 02's `FieldBattle` sets `cfg.cpu.tier` and may rewrite `side.tier` mid-fight, as 10 C8 already does.
6. **Sources.** 01-05, 09, 11 and 12 were read in full. 08, 10, 14-16, 21 and 22 were read for the parts that touch levels, tiers, EXP, catching, flags, settings and saves, as of 2026-12-24. The revision also read 08 §10.1, 13 §2.3, 14 §3.1 and §3.3, 15 §5 and §7, 16 §2.6 and §4.2, 28 §2 and §11, and 29 §13.
7. **Testers.** At least 6 v1 testers reach 4-5 badges on Standard from a new journey. Until they do, Standard's 6-7 gates stay at hard, which is the safe default.
8. **§4.3's gate ripple** (Morwenna ≈ ×2.36, Silas ≈ ×2.32) uses §4.2's R over member levels, with g(L) differentiated analytically from `calcStats` and `hpScale` rather than by the floored secant, and the party at 44 and 42; `ratings` replaces both numbers on its first run.

## Open questions

1. Paced EXP on by default (this section), or 11's uncapped EXP with an opt-in Ring Rule?
2. Wild tiers by badges and temperament (this section), or 09's by-level rule?
3. *Closed* (DB12). Keepers at 6-7 badges, and Silas with them, play at hard on Standard; champion stays for Fierce and the League until 29 G3's v1 fit shows the median player at the hard persona at 4-5 badges.
4. Are Fierce's extras right? Should a Custom mix be allowed?
5. Should a blackout end the Walker's Oath (this section), or should each oath get one second wind?
6. Keep the struggle offer?
7. Show the preset and the oath on 22's lobby and link cards?
8. Are the names Gentle, Fierce and Walker's Oath acceptable?
9. On 15 §5.2's money curve the LOSS cap binds at 10 % and 15 %, so a Fierce blackout costs what a Standard one does unless the purse is small (§6.1). Scale the cap by preset as well (LOSS × 0.5 / 1 / 1.5), or keep one cap?
