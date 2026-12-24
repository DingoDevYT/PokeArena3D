# Adventure mode, section 15: Items, bag, shops and economy

Section 15 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day after the cross-section review: balls and catching belong to 10, the TM list to 11, the bindings to 28. It covers the item catalogue, items in real-time fights, the bag, shops per town, money and icons. "01" to "29" cite those sections; map ids are 03's (`T02` = `T02_LANTERNFAIR`). **new** marks names that do not exist yet; **orig** marks an item original to Cirra.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| E1 | Source of truth | `src/data/adventure/items.json` **new** holds every bag item. Its Balls-pocket rows only point at 10 §7's `balls.json` by id, and `registry.ts` builds the 64 TM rows from 11's `progress.json`; held-item names and texts come from `DEX.items`. The bag calls no `ADVP` item code (`ITEMS`, `PRICE`, `STOCK`, `MARKET`, `BARTER`, `useOn`, `buy`, `sell`): its effects are `items/effect.ts` (§7). Catching (`catchA`, `shakeB`, `throwBall`) is 10's (10 C5); levels and evolution are 11's (`ADVP.gain` and `evoItem` are never called, 11 §8) | One typed table per owner: bag and shops here, balls in 10, TMs in 11; the 2D maths stays shared (02 A9) |
| E2 | HP units | The sim's HP units: what the HUD prints and `AdvMon.hp` stores (01 §7.3) | Bag text matches the HUD |
| E3 | Heals in a fight | The stated amount, without `TUNE.HEAL_MULT`, as the 2D `ADVP.useOn` did | "Max" means max; E5 is the lever; `TUNE` untouched (P1) |
| E4 | Cooldown | One shared bag cooldown, 6 s of fight time after any bag action; the trainer is busy 1.0 s. Balls stay outside it, on 10 §3.1's 1.2 s between releases (09 §3.4) | The owner's 2D rule: "quick wheel, shared cooldown, trainer briefly busy" |
| E5 | Fight cap | Wheel items per fight: 2 + the foe side's team size, max 8 (+2 on Gentle, 05 K10). Balls not counted | A real-time item costs no turn; leader fights stay about the team |
| E6 | Wheel | Fights only: 28 §4.1 binds it in `advFight`. Hold to open a 6-slot radial; the partner freezes (`side.itemWheel`, already in `playerIntent`); the sim runs at 0.2× (2D); closes itself after 2.5 s. Outside fights, Bag → Use (§2.6) | 2D design; ≤ 3 inputs (P5) |
| E7 | Balls | 10 owns them: the throw, odds, the capture hold, the 11 `balls.json` kinds and their looks (10 §2-§7). This section only sells and places them (§1.3), lets the wheel load a pinned one (§2.2) and draws their bag icons (§6) | One owner (09 B5). The 2D freeze this draft used would leave shots and CPU thinking hanging mid-air (10 C6) |
| E8 | CPU trainers | No bag items; held items only (05 §2.6) | P1; no AI patch |
| E9 | TMs | 11 §3.4 owns the list: 64 reusable, unsellable TMs in `progress.json`, with compatibility, sources and prices. This section holds only the TMs pocket (§1.8) | One TM list (11 P8) |
| E10 | Trade evolutions | **Ringcord orig** (`ringcord`), consumed, for the 10 `cord` edges (8 plain, 2 with a partner); the 16 item-trade edges use the item alone, with no Ringcord (11 P9, §4.2) | 26 roster trade edges (11 §4.1), none out of reach offline |
| E11 | Excluded | Escape Rope (no warps, 02 §12); Ether, Elixir, PP Up (no PP); Exp. Share (11 P4 already pays the bench) | Rules the game lacks |
| E12 | Shops | One region Mart list gated by badge count (2D `STOCK`) × a town price factor, plus specialities (the `kenora.csv` ITEMS pattern); a night market rotating by game day | Any-order gyms; distinct towns |
| E13 | Money | Start 3,000; purse = class base × the trainer's top level (2D `ADVN.pay`); wild fights pay nothing; blackout 10%, capped | 2D; 01 §6.2 |
| E14 | Icons | One atlas: 52 PokeSprite icons already in `../COMMS/PokeArena/assets/items/`, about 54 more from the same pinned commit, the five original balls drawn from their `balls.json` colours, Phosphor glyph chips for originals | Matches the Team Builder's icons; no new art |

If the owner picks Kenora (03 §11), `tools/adv-import-region.mjs` writes `shops.json` from `kenora.csv` (ITEMS: node, badges, price; FACILITIES: mart, market). Everything else here applies unchanged.

## 1. Catalogue

About 110 `items.json` rows in v1 (10 of them Balls-pocket pointers into `balls.json`), the 64 TMs `registry.ts` builds from `progress.json`, and `DEX.items`' 152 held items. Ids are lowercase alphanumerics with at most one `_` (`tm_surf`, `k_pick`) and never pass through `toId()`, which strips it.

### 1.1 Pockets

| Pocket | Holds | Fight wheel | Glyph (Phosphor) |
|---|---|---|---|
| Medicine | potions, status heals, revives, herbs, local fare | yes, except field-only rows | `first-aid-kit` |
| Balls | 10 §7's 10 throwable kinds | pinned only: picking one loads it (10 §2) | `circle-half` |
| Battle | X items, Dire Hit, Guard Spec., Poké Doll | yes, fights only | `sword` |
| Berries | 9 | yes | `cherries` |
| Other | held items, evolution items, Ringcord, Everstone, Repels, Rare Candy | no | `package` |
| TMs | 11 §3.4's 64 reusable discs | no | `disc` |
| Treasures | sell-only | no | `diamond` |
| Key | story and field tools | no | `key` |

### 1.2 Medicine

F = fight (wheel), W = field (Bag → Use, §2.6). Each use adds 2 friendship (2D); herbs then subtract theirs. "Mart n" = region Mart list from n badges (§4.1).

| Id | Effect | Where | Price | Source |
|---|---|---|---|---|
| `potion` | +200 HP | F W | 300 | Mart 0 |
| `superpotion` | +450 HP | F W | 700 | Mart 1 |
| `hyperpotion` | +900 HP | F W | 1,200 | Mart 4 |
| `maxpotion` | full HP | F W | 2,500 | Mart 6 |
| `fullrestore` | full HP, all status, confusion | F W | 3,000 | Mart 7 |
| `antidote` · `paralyzeheal` · `burnheal` | psn/tox · par · brn | F W | 100 · 200 · 250 | Mart 0 |
| `awakening` · `iceheal` | slp · frz (both end with the fight anyway) | F | 250 · 250 | Mart 0 |
| `fullheal` | all status, confusion | F W | 600 | Mart 2 |
| `revive` · `maxrevive` | fainted → 50% · 100% | F W | 1,500 · 4,000 | Mart 3 · 7 |
| `energypowder` · `energyroot` | +450 · +900 HP; friendship −5 · −10 | F W | 500 · 800 | T03 herbalist |
| `healpowder` · `revivalherb` | all status, −5 · fainted → 100%, −15 | F W | 300 · 2,800 | T03 herbalist |
| `millloaf` **orig** | +350 HP | W | 300 | T01 Pell Mill counter |
| `springwater` **orig** | +300 HP, cures burn | W | 250 | T07 bathhouse kiosk |
| `kilntea` **orig** | +600 HP | W | 500 | T08 Kiln Shop |
| `lanterntoffee` **orig** | friendship +10 | W | 400 | T02 night market |

Local fare (the originals) is a meal: field only, cheaper per HP than fight medicine. `rarecandy` (Other: +1 level, 4,800) comes from the night market (4 badges) and Pickup. It runs 11's growth (`applyExp` to the next level, then the `level` evolution check) and is refused where 11 §12 refuses it.

### 1.3 Balls

10 owns balls: the throw, flight, hit tests, odds, capture hold, break-outs, `BallDef` with its one `BallRule` type, and the looks (10 §2-§7, `balls.json`). The bag holds 10 §7's ten throwable kinds; the Cherish Ball, the gift Pokémon's, never enters it. A Balls-pocket row in `items.json` is a pointer (§7's `BallRow`): its id is a `balls.json` id, and name, tier, `info` and price come from that `BallDef`. This section owns only where each ball is sold or found, and from which badge count:

| Ball (10 §7) | Base price (`BallDef.price`) | Sold at (§4) | Also from |
|---|---|---|---|
| `pokeball` | 200 | every Mart from 0 badges; I01 ferryman | Tamsin's 5 (04 S04); slice pickups (§8); Pickup (§5.3) |
| `greatball` | 600 | every Mart from 1 badge; I01 ferryman | Pickup; 26 §5's dex tier 1 |
| `ultraball` | 1,200 | every Mart from 5 badges; R11 tent | Pickup; 26 §5's dex tier 4 |
| `masterball` | — | — | one, at the Hall of Fame (04 B5.1, 10 §7) |
| `premierball` | — | — | 1 free per 10 balls bought at once (§4.4) |
| `dartball` | 800 | T04 Gullwharf net loft | — |
| `parryball` | 1,000 | T06 Forgewater works store | — |
| `snareball` | 900 | T05 Cairnfell quarry store | — |
| `hushball` | 700 | T03 Hollowbough woodwright's bench | — |
| `squallball` | 1,000 | T07 Rimewell ice-cutters' sheds | — |

- **Prices.** Town k and surcharges apply as to any row (§4.2); sell is half the base. The five originals open at their town's step (03 §3.2).
- **Withdrawn.** This draft's 15 kinds and its own `BallRule` (`{ k: 'flat' | 'quick' | 'timer' | … }`), the 2D frozen catch (§2.5) and the G / D-pad ↓ throw (§2.1). Quick, Timer, Repeat, Luxury, Nest, Friend, Heal, Net, Dive and Dusk Balls are 10 Q5's decision: one that joins 10 §7, as a `BallDef` with 10's `BallRule`, gets a row here (open question 9 keeps the shops this draft gave them).

### 1.4 Battle items and Repels

| Id | Effect | Price | Source |
|---|---|---|---|
| `xattack` `xdefense` `xspatk` `xspdef` `xspeed` `xaccuracy` | `boost(side, m, { stat: 1 })`; reset on swap-out (`swapOut`). +1, not +2: a one-input +2 would beat Swords Dance | 1,000 | Mart 3 |
| `direhit` | `m.stages.crit = max(m.stages.crit, 2)`, Focus Energy's rule | 1,000 | Mart 3 |
| `guardspec` | `side.screens.mist = TUNE.FIELD_TIME` (30 s) | 1,500 | Mart 3 |
| `pokedoll` | wild fights only: smoke 1.0 s, then `FieldBattle.end('fled')` | 500 | Mart 1 |
| `repel` · `superrepel` · `maxrepel` (Other) | 150 · 250 · 400 s of moving: groups whose top level is below the lead's do not spawn within 60 m, and those within 30 m turn skittish. Trainers are unaffected | 350 · 500 · 700 | Mart 0 · 2 · 4 |

### 1.5 Berries

Foraged from bushes (§6), carried by wild Pokémon (§5.3), and Sitrus and Lum at the night market (800 · 1,000, 3 badges).

| Id | Bag or wheel | Held, in the sim | Sell |
|---|---|---|---|
| `oranberry` | +150 HP | — | 10 |
| `sitrusberry` | +25% max HP | at ≤ 50% HP, `heal(maxHp / 4)` (battle.js L1291) | 50 |
| `lumberry` | all status | cures one status (L469) | 50 |
| `cheriberry` `chestoberry` `pechaberry` `rawstberry` `aspearberry` `persimberry` | par · slp · psn · brn · frz · confusion | — | 10 |

### 1.6 Held items

- **Holdable.** `hold: true` for three groups: ids the sim implements (its `item(m, '…')` checks, `TYPE_ITEM`, the weather rocks, Mega Stones); the trade items of §1.7, so a real trade can fire their edge (22 §3.4); and four adventure-effect holdables that `DEX.items` lacks (11 §7.3), which do nothing in a fight: `amuletcoin` (purses ×2 when its holder took part), `luckyegg` (EXP ×1.5, 11 §1.2), `soothebell` (friendship gains ×1.5, 11 §5) and `everstone` (no evolution, §1.7).
- **Sources.** Marts never sell them. Speciality shops (§4.2) sell 12 type boosters at 3,000, weather rocks and Muscle Band / Wise Glasses at 4,000, Expert Belt at 6,000 and the Everstone at 3,000 (T05); the other 6 type boosters are finds. Leftovers (D02 Heartwood), Quick Claw (R07), Scope Lens (D03 roof), Amulet Coin (one, D07 upper pool) and an Everstone (D02 hermit's hut) are finds; the Lucky Egg is 26 §5's tier-2 dex reward and the Soothe Bell 26 SQ17's; Focus Sash is 4,000 at L01. Life Orb, Choice items, Assault Vest and Weakness Policy are post-game Corn Exchange prizes (Tallies, 26 §6.2); Mega Stones are post-game rewards (01 §6.4), sell 0.
- **Consumed** held items (Sitrus, Lum, Focus Sash, White and Mental Herb, Weakness Policy, a popped Air Balloon) are gone after the fight.

### 1.7 Evolution items

11 owns evolution: `evoFor(m, 'use' | 'cord', ctx)` (`src/adventure/progress/evolve.ts`, 11 §4.1) picks the edge, and 11 §4.4's scene plays at once. The bag offers these rows from the Other pocket (11 §4.1's `use` verb), previews "Able", "Not able" or "Not now" (§2.6) and consumes the item only when an edge fires. `ADVP.evoItem` is not called (11 §8).

| Items | Rule (11 §4) | Sources |
|---|---|---|
| 11 stones: fire, water, thunder, leaf, moon, sun (2,100); shiny, dusk, dawn, ice (2,400); oval (1,500) | `use` edges (`evos[].item`); `time` must match (`ovalstone` by day) | town specialities (§4.2), C08's Fire Stone (04), the night market |
| `razorclaw` `razorfang` | `use` at night: Sneasel, Gligar | night market, finds |
| `kingsrock` `metalcoat` `dragonscale` `upgrade` `protector` `electirizer` `magmarizer` `dubiousdisc` `reapercloth` `prismscale` `deepseatooth` `deepseascale` | the item-trade edges (11 §4.2): used from the bag on the Pokémon like a stone and consumed alone, with no Ringcord. They are also `hold: true`, so in a real trade the held item fires the edge (22 §3.4) | T06 works store (Metal Coat, Up-Grade, Electirizer, Magmarizer); night market rotation; finds |
| `peatblock` `blackaugurite` | 11 §4.3's replaced edges: Ursaring at night; Scyther → Kleavor | R06 peat cutting, D04 (finds; not sold) |
| `ringcord` **orig** | the 10 `cord` edges (11 §4.2): Kadabra, Machoke, Graveler, Haunter, Boldore, Gurdurr, Phantump, Pumpkaboo, and Karrablast ↔ Shelmet with the other in the party; consumed | night market 2,500 (2 badges), L01 |
| `everstone` | held, `evoFor` returns nothing (11 §4.1); a stone, trade item or Ringcord used on its holder is refused and kept: "It won't evolve while it holds an Everstone." (11 §12) | D02 hermit's hut (find); T05 quarry store 3,000 |
| `sachet` `whippeddream`, apples, pots, armours | as the trade items | post-game |

11 §4.3 replaces the `other` edges (Sylveon, Kleavor, Gholdengo …), so none is left unhandled; 11 §11 check 3 asserts every item those rules need is in this catalogue.

### 1.8 TMs

11 §3.4 owns the TMs: 64 reusable discs in `progress.json` `tms`, with numbers, moves, compatibility (`ADV_DEX.tm`), sources and prices. This section holds only the pocket:
- **Rows.** `registry.ts` builds one `ItemDef` per `tms` row: id `tm_<move>`, name "TM32 Surf", pocket `tms`, `use: { k: 'tm', move }`, `max: 1`, `sell: 0`, flag `noToss`. No TM row is written into `items.json`.
- **Use.** Never consumed. Bag → Use opens the party picker with "Able", "Not able" or "Knows it" (§2.6), then `learnMove` when four moves are known; refusals are 11 §12's.
- **Display.** The row's value is the type and `MOVE_BEHAVIOUR` archetype ("Water · Sweep"); the icon is the type's disc (§6).
- **Sources**, read from `progress.json`: `{ gym }` is 05's `GymDef.tm`; `{ shop }` joins that map's Mart, or T02's disc stall (§4.2), at 11's price and badge count with no town factor or surcharge; `{ pickup }` is a `PickupDef` on that map (§7), placed when its zone is authored, the slice's six in §8; `{ reward }` comes from its script (26 SQ03's TM22 Sunny Day; TM63 at `champ`).
- **Withdrawn.** This draft's own 49 discs (39 in v1), with their other sources and the 10,000 L01 prices. Its False Swipe, Snowscape, U-turn and Volt Switch are not in 11's table; they return only through 11 Q6 (open question 12).

### 1.9 Treasures

| Id | Sell | Found | Premium buyer |
|---|---|---|---|
| `tinymushroom` · `bigmushroom` | 250 · 2,500 | forest, fen, D02 | — |
| `pearl` · `bigpearl` · `pearlstring` | 700 · 3,750 · 10,000 | coast, S01-S02; one string in D07 | T04 fish market ×1.5 |
| `stardust` · `starpiece` | 1,000 · 4,900 | fell, caves, D04, D10 | T05 assayer ×1.25 |
| `nugget` · `bignugget` · `rarebone` | 5,000 · 20,000 · 5,000 | about one Nugget per step; Big Nuggets in D06a and D10c; bones R12-R13 | T05 assayer ×1.25 |
| `cometshard` | 12,500 | post-game | — |
| `lanternglass` **orig** | 300 | sea glass along the Wend and Glassmere | I01 ring-scholar ×2 |
| `kilnsherd` **orig** | 800 | R12, Kilnridge outskirts | I01 ring-scholar ×2 |
| `ringshard` **orig** | 1,500 | ring sites: the Old Ring, Saddle Stone, D08 | I01 ring-scholar ×2 |

### 1.10 Key items

Stack 1, sell 0, never tossed.

| Id | Name | Given | Use |
|---|---|---|---|
| `k_ringtoken` | Walker's Ring | 04 S01 | Read; shown on the pause card |
| `k_rubbing` | Blank Rubbing | 04 S08 | Read |
| `k_cablekey` | Cable Key | 04 B3.1 | Opens the D05 cable tunnel (`b3.key`) |
| `k_report` | Warden's Report | 04 B3.2 | Read |
| `k_shears` | Brush Shears | 04 C03, 03 §3.3 | Facing bramble (material 22), E cuts it |
| `k_pick` | Quarry Pick | 04 C05, 03 §3.3 | Facing cracked rock (material 23), E breaks it |
| `bike` | Bike | any Mart, 4,000 (v1 tier) | 03 §3.3 |
| `fishingrod` | Fishing Rod | with the `fish` skill (2D `ADVP.teach`) | casting (field-abilities section) |

## 2. Items in real time

### 2.1 Inputs

28 §4.1 owns the bindings; these are its item rows. Throwing is 10 §2's, on R / LT (a tap quick-throws, a hold aims); this draft's G / D-pad ↓ throw is withdrawn.

| Action | Keyboard + mouse | Pad | Touch | Inputs |
|---|---|---|---|---|
| Item wheel (fights) | hold C; mouse, WASD or 1-6 pick; release uses; RMB cancels | hold D-pad ↑; either stick picks; release uses; B cancels | tap the Bag ring, tap a slot | 1 gesture |
| Quick use (slot 1) | tap C (< 0.2 s) | tap D-pad ↑ | — | 1 |
| Next / previous ball | X / Z; the mouse wheel while holding R (10 §2) | D-pad → / ←, also while holding LT (10 §2) | the item wheel (10 §2) | — |

- **Free today.** At 0c8b6836 all of these are free in fights: `core.js` `INPUT.poll` binds LMB, RMB, Q, E, Space, Left Shift, F, 1-6, the pad's face buttons, LB and LT + RT, and `battle.js` reads RB for the swap wheel; `input.ts` binds Tab, the middle button, R3 and the mouse wheel; the D-pad only feeds menu navigation. The uncommitted working tree adds pad zoom to live fights on D-pad ↑ / ↓ (`Input.padZoom` → `TPSCamera.zoomHeld`, `battle3d.ts` L238), which collides with the wheel's D-pad ↑ (§8, open question 11).
- **Touch** needs no `touch.js` edit: the rings and slots register `hot()` rects, which `tap()` already resolves.

### 2.2 The wheel

- **Opens** in `battle` mode only (E6), unless `B.over`, `B.choose`, `B.countdown > 0`, a capture hold (10 §5.1), 10's stance (the two are exclusive, 28 §13) or a trainer action is running.
- **Slots.** Six, slot 1 on top, clockwise: pins first (`bagUi.pins`, count > 0), then owned Medicine, Battle and Berries in catalogue order; field-only rows are skipped. A pin may be a ball: picking it loads that kind and enters 10's stance (on touch it throws, assisted; 10 §2), with no bag use (E5) and no bag cooldown (E4). On touch, owned ball kinds fill the slots left free, since the wheel is touch's ball picker (10 §2).
- **Open in a fight.** `side.itemWheel = true`; `updateBattle(dt × 0.2)`; pointer-lock claim `wheel` (02 §3); camera look paused. Self-closes after 2.5 s real time; 1.0 s lockout after a cancel. At most 0.5 s of fight time passes per opening: too little to study a wind-up.
- **Picking.** Mouse delta beyond 40 px or a stick beyond 0.4 picks the nearest slot (`wheelPick`, as the swap wheel); WASD by direction; 1-6 directly; release with nothing picked cancels.
- **Look** (the pad swap wheel's style, visual-hud §4d.12): a screen-centred `hudSlab` disc r 196u; slot discs r 40u on a 130u radius, `hudTile`, 2u white rim; the lime ring on the picked slot; icons near 48u at a whole-number scale; no-effect slots in `dis`. Centre: name (`ZABody` 26u), count, the real effect on the real target ("+450 HP · Psyduck"), or "Ready in 3.2 s" / "No more items this fight" in `foe`.

### 2.3 Action timelines

Times are fight time and stop with `B.paused`. The trainer is busy 1.0 s per action. A request made during a `sidestepFrom` hop waits for it (≤ 0.4 s). Ball throws are 10 §3.1's: outside this table, the busy time and the bag cooldown (09 §3.4).

| Kind | Trainer clip | Travel | Effect | Partner | Cap, cooldown |
|---|---|---|---|---|---|
| Medicine or berry on the active | `throw`, release 0.30 s | canister arc 0.45 s, peak 1.2 m, homing | at 0.75 s: HP written, `floatText('+n')` in `heal()`'s green, status cleared | `e.lock = max(e.lock, 0.5)`: no moves, 30% speed (battle.js L1597), dodge allowed | 1 use; 6 s from release |
| Revive (benched) | `interact` | — | at 0.40 s: `fainted = false`, `hp = round(maxHp × frac)` | — | 1 use; 6 s |
| X item, Dire Hit, Guard Spec. | `command` | ribbon 0.25 s | at 0.50 s: `boost()` and its FX | — | 1 use; 6 s |
| Poké Doll (wild) | `throw` | 0.40 s | at 0.70 s: smoke; `end('fled')` 1.0 s later | — | 1 use |

### 2.4 Refusals and interrupts

Refused, not consumed, with a coral-line message: no effect on the target ("It won't have any effect."); the partner hidden by Dig or Fly (`e.hidden > 0`, "It's out of reach."); cap reached; cooldown running; trainer busy. Ball refusals, misses and toasts are 10's (10 §3.3, §9, §12).

With two or more members fainted, a Revive opens a second ring of their portraits (one more input).

Interrupts: if the medicine's target is swapped out or faints, or the fight ends, before it lands, the item is refunded and the use and cooldown restored. Hits while receiving do not cancel it. Pause closes the wheel.

### 2.5 Catching

10 owns catching end to end (throw, flight, hit, odds, capture hold, break-out, UI and result; 10 §2-§10), and 09 §3.5 owns the fight glue around it. This draft's frozen catch (`updateFxOnly` from release to result, up to 4.35 s, then a 6 s cooldown after a break-out) is withdrawn: the sim runs on through a capture (10 C6). What the bag adds:
- **Counts.** A throw takes one ball at release. A miss rests as a pickup and returns at `battle:end` ("Picked up 2 Poké Balls", 10 §3.4); a ball that hits is used up, caught or not.
- **Clocks.** Balls are outside the 6 s bag cooldown and the E5 cap; 10 §3.1's 1.2 s between releases applies, and a heal and a throw never block each other (09 §3.4).
- **Wheel.** It cannot open during a capture hold (§2.2); a pinned ball picked in it loads that kind and enters the stance (10 §2).
- **Record.** The caught `AdvMon.ball` is the `BallDef` id (10 §10).

### 2.6 Outside fights

The item wheel is a fight tool: 28 §4.1 binds it only in `advFight`, and in the field C is Walk and D-pad ↑ / ↓ zoom (06 §2). This draft's field wheel is withdrawn, and field healing is Bag → Use:
- **Three inputs** (01 P5). I opens the Bag on the pocket and row last used this session, else Medicine's first usable row. A (Use) opens 02's `party` overlay as a picker (16 §5), focused on the member the item suits best: HP items → the conscious member with the lowest HP fraction it would heal; cures → the first member with that status; revives → the first fainted; Lantern Toffee → the lead. A applies. A pad has no Bag input in the field yet (28 §4.1 lists "—"), so it goes Start → Bag first; §8 asks 28 for Y.
- **Previews.** `zaRow` values read "+450 HP", "Cures", "Able", "Not able", "Not now (use at night)" or "Knows it". A TM opens `learnMove` when four moves are known.
- **Status.** Only `par`, `brn`, `psn` persist outside fights (01 §7.3); they do no damage while walking.
- **Repel** counts down only while the avatar moves faster than 1 m/s in `overworld`; when it ends and another is in the bag, an `ask` offers it.

## 3. Bag screen

Overlay `bag` (02 §4), opaque, `zaBg('list')`, list + detail columns (96-656 | 720-1440), kit only (`docs/ui/VISUAL-PLAN.md`):
- **Header and pockets.** `zaHeader('BAG', 96, 'backpack')`; `zaTabs` with §1.1's 8 pockets (inactive ones glyph only if the labels do not fit), Q / E or LB / RB.
- **Rows.** `zaRow`: name, value "×12" (TMs: "Water · Sweep"). A mint NEW `zaPennant` until focused (`bagUi.fresh`); pinned rows show the in-use ✓ in `cue`.
- **Detail.** `zaInfoCard`: title, chip "WHEEL 2" when pinned; the icon at 3× (96u), `desc` (a ball's `info`, 10 §7), an effect line for the lead; footer IN BAG · SELLS FOR · HELD BY.
- **Prompts** (`zaPrompts`, 4): Use / Give / Read (A, Enter); Pin (X, R): up to 6 Medicine, Battle, Berries or Balls rows (§2.2); Sort (Y, T): Kind → Name → Count → New per pocket; Toss (DEL) through the armed row ("Toss 3 Potions?").
- **Give** swaps the member's old held item back into the bag; the party screen's Item row takes it.

## 4. Shops

A clerk's script runs `['shop', id]` (02 §12). Opening a shop needs the slot's write lock; a read-only second tab sees "Look only".

### 4.1 Region Mart list

The 2D `STOCK` in order, plus Repels, Poké Doll and the Battle pocket. Each row appears once the player holds that many badges. Each Mart also sells its own map's `{ shop }` TMs (§4.2's TM note).

| Badges | Rows |
|---|---|
| 0 | Poké Ball, Potion, Antidote, Paralyze Heal, Awakening, Burn Heal, Ice Heal, Repel, Bike (v1) |
| 1 | Great Ball, Super Potion, Poké Doll |
| 2 | Full Heal, Super Repel |
| 3 | Revive, X items, Dire Hit, Guard Spec. |
| 4 | Hyper Potion, Max Repel |
| 5 | Ultra Ball |
| 6 | Max Potion |
| 7 | Full Restore, Max Revive |

### 4.2 Towns

Price = `round10(base × town k × surcharge)`; sell is always half the base, so towns cannot be arbitraged. TMs keep 11 §3.4's price, with no k or surcharge. Specialities open at the town's step (03 §3.2) unless a badge count is shown.

| Map | k | Shops and specialities | Buys, notes |
|---|---|---|---|
| T01 Brambleford | 1.00 | Mart; Pell Mill counter: Mill Loaf, Oran Berry 80 | slice: Mart + counter |
| T02 Lanternfair | 0.95 | Mart; disc stall (`tms: true`): T02's TMs, Spell Tag, Silk Scarf; Night Market 18:00-02:00 (§4.3) | night prices ×1.1 while `cl.c02==1` (Breck's toll, 04 §2.4) |
| T03 Hollowbough | 1.00 | Mart; herbalist: herbs; woodwright's bench: Hush Ball, Miracle Seed, Silver Powder, Leaf Stone | — |
| T04 Gullwharf | 1.00 | Mart; net loft: Dart Ball, Mystic Water, Water Stone | fish market buys pearls ×1.5 (×1.0 while `cl.c04==1`, the tithe) |
| T05 Cairnfell | 1.10 | Mart; quarry store: Snare Ball, Everstone, Hard Stone, Black Belt, Moon Stone | assayer buys minerals ×1.25 |
| T06 Forgewater | 1.00 | Mart; works store: Parry Ball, Magnet, Metal Coat, Thunder Stone, Up-Grade, Electirizer, Magmarizer, Muscle Band, Wise Glasses, Expert Belt (6) | — |
| T07 Rimewell | 1.20 | Mart; bathhouse kiosk: Spring Water; ice-cutters' sheds: Squall Ball, Never-Melt Ice, Ice Stone, Icy Rock | — |
| T08 Kilnridge | 1.10 | Mart; Kiln Shop: Kiln Tea, Charcoal, Soft Sand, Fire Stone, Sun Stone, Heat Rock, Smooth Rock | Kiln Shop ×1.2 while `cl.c08==1` |
| L01 Vantage | 1.25 | League Mart: every Mart row, Focus Sash, Ringcord | — |
| I01 Driftholm | 1.20 | ferryman's store: Poké and Great Balls, Potion, Super Potion, Full Heal, Revive | ring-scholar's stall buys relics ×2 |
| R11 Vantage camp | 1.30 | Warden supply tent: Hyper Potion, Max Potion, Full Heal, Revive, Ultra Ball, Max Repel | the last stop before D10 |

The other heal points (R02, R07 and R08 bothies, the D06 rim camp) sell nothing.

**TMs.** `shop.ts` adds each 11 §3.4 `{ shop }` TM to its map's Mart, or to the map's `tms: true` shop (T02's disc stall), from 11's badge count and at 11's price. For reading only, 11 §3.4 gives: T01 TM02; T02 TM09, 10, 11, 14, 17, 20, 27, 28, 46; T03 TM19; T04 TM25; T05 TM33, 34; T06 TM41; T07 TM49; T08 TM57. This draft's own TM rows are withdrawn (T02 Protect, T06 Thunder Wave, T07 Rest and Snowscape, T08 Sunny Day, the three 10,000 TMs at L01); 11 still sells Rain Dance at T04 and gives Sunny Day for 26's SQ03.

### 4.3 Night market and barter

A port of the 2D Tradeway market (`ADVP.marketList`, `marketPrice`, `barterOffers`) keyed by `save.clock.day`, not the real date.
- **Fixed rows.** Ringcord (2), Lantern Toffee, Rare Candy (4), Sitrus and Lum (3).
- **Rotation.** 5 of 14 each game day at 70-100% of base by `hash(day + id)`: Shiny, Dusk, Dawn and Oval Stones, King's Rock, Dragon Scale, Protector, Reaper Cloth, Razor Claw, Razor Fang, Prism Scale, Deep Sea Tooth and Scale, Dubious Disc.
- **Barter.** 3 of the 2D's 8 swaps a day, each once per game day (`bt.<i>` = that day, a 14 §3.1 family): unlimited, its value-positive swaps (5 Antidotes → 2 Full Heals) are a money loop. Two change so no swap gains over 400 in sell value: 3 Revives → 1 Rare Candy (was 2), 6 Full Heals → 1 Max Revive (was 3).
- **Hours.** Outside 18:00-02:00 the stalls are packed up.

### 4.4 Shop screen and rules

- **Layout.** Opaque, `zaBg('list')`, `zaHeader(name, 96, 'storefront')`, `zaTabs` Buy · Sell, list + detail. Rows: `zaRow`, value = price; gated rows collapse into one disabled row, "More stock with more badges". Detail: `zaInfoCard` with icon, `desc`, effect; footer PRICE · IN BAG · MONEY.
- **Buying.** Left / right (or the carets) set 1-99, clamped by money and the 999 stack; `zaPrimaryBar` reads "BUY ×5" / "SELL ×5". Errors use the coral message line ("Not enough money."). 10+ balls bought at once add 1 Premier Ball per 10.
- **Saving.** Closing a shop autosaves (added to 02 §11's triggers).

## 5. Money

### 5.1 Purses

Purse = base × the trainer's top level after `teamFor()`, paid on a win. Money is an integer, 0-9,999,999, drawn with `zaNum` ("1,840") and, standing alone (Results, pause card), the `coins` glyph; no currency sign.

| Class (`pay`) | Base | Who |
|---|---|---|
| `kid` · `local` · `skilled` · `veteran` | 16 · 24 · 36 · 60 | route trainers (12 §3.4 assigns; v1 mix averages 28) |
| `gym` · `warden` | 40 · 48 | 05 §2.4 gym trainers; door wardens |
| `staker` · `assessor` · `proprietor` | 30 · 80 · 150 | 04 Stakers; Odile and Pask; Silas |
| `rival` · `friend` · `ringkeeper` | 40 · 30 · 30 | Juno (0 at the First Ring: `purse: false`); Wynn; Moray's daily fight |
| `keeper` · `league` · `elite` · `champion` | 100 · 60 · 120 · 200 | 05's keepers (100 × ace); D10 trainers; Elite Four; Moray |

### 5.2 Curve

Purses per step b: route 9 × 28 × (CAPS[b] − 3) (slice: 8 × 28 × 7); gym 40 × Σ(ace − d) + 48 × (ace − 3) (05 §2.4); keeper 100 × CAPS[b]; Stakers 30 × (CAPS[b] − 2) each; 04 §3.4's story fights. "Found" is treasure sold; the basket is a typical shopping list.

| Step | Purses | Found | Basket | On hand after |
|---|---|---|---|---|
| 0 (slice, start 3,000) | 4,480 | 500 | 3,000: 8 Poké Balls, 4 Potions, 2 Antidotes | 5,000 |
| 1 | 10,420 | 1,500 | 9,000: Bike, 5 Great Balls, 2 Super Potions, 2 Paralyze Heals | 7,900 |
| 2 | 18,340 | 2,500 | 12,000: 8 Great, 5 Super, 2 Full Heals, Ringcord | 16,700 |
| 3 | 17,900 | 3,000 | 15,000: surf and fishing fees, 5 Great, 4 Dart, 4 Super, Revive, 2 X items | 22,600 |
| 4 | 20,020 | 3,500 | 16,000: climb fee, 6 Hyper, 6 Great, 2 Revives | 30,200 |
| 5 | 29,220 | 4,000 | 22,000: 10 Ultra, 6 Hyper, 2 Revives | 41,400 |
| 6 | 22,740 | 4,000 | 23,000: 6 Ultra, 6 Hyper, 2 Max Potions, a held item | 45,100 |
| 7 | 34,900 | 5,000 | 25,000: 6 Ultra, 8 Hyper, 2 Max Revives | 60,000 |
| 8 (League) | 60,000 | — | 32,000 at L01: 6 Full Restores, 2 Max Revives | ≈ 88,000 at the credits |

### 5.3 Other sources and sinks

- **Blackout.** Lose `min(10% of money, LOSS[badges] × top party level)`, rounded down to 10s, with LOSS = [8, 16, 24, 36, 48, 64, 80, 100, 120]. At step 5 that is 2,300, not 4,100. A lost `mayLose` fight costs nothing.
- **Carry.** 8% of wild spawns hold an item from their biome's table (consumables weight ≥ 70, treasures ≤ 30, mean sell value per spawn ≤ 40 × (step + 1)). A KO adds it to the bag at fight end ("Found a Pearl"); a catch keeps it held. Vale: Oran 50, Pecha 20, Cheri 15, Tiny Mushroom 10, Lantern Glass 5. Cave: Stardust 40, Rawst 25, Chesto 20, Ring Shard 15. 08 §2.4 fills the other biomes.
- **Pickup** (Meowth, slice). A member with the ability and no held item has 10% per won fight to start holding: Potion, Poké Ball, Oran, Repel, Tiny Mushroom (level ≤ 20); Super Potion, Great Ball, Full Heal, Stardust, Revive, Rare Candy 5% (≤ 40); Hyper Potion, Ultra Ball, Star Piece, Max Repel, Nugget 4% (above).
- **Other sinks and sources.** Skill lessons (2D `ADVP.FEE`: class 1,500, surf 800; field-abilities section), `['money', n]`, claim rewards (04 §2.4).

### 5.4 Economy check (`tools/adv-check.mjs`, items pass)

1. **Ids.** Every id in scripts, shops, trainers, pickups, tables and gyms exists; every Balls row is a throwable `balls.json` id; every `tm_` id is a `progress.json` TM; every `hold: true` id has a fight, adventure or trade effect; every evolution item a v1 species needs has a source.
2. **Curve.** §5.2 within ±20%; the slice basket affordable from start money; the Bike by step 2 without selling; never negative; 50,000-150,000 at the credits.
3. **No loops.** Sell < the lowest buy price anywhere (the floor is the night market's 0.7 × 0.95 = 0.665 of base); each barter swap gains ≤ 400 in sell value.
4. **Icons and names.** Every item has an icon (§6); originals pass 04 §7's banned-names scan.

## 6. Icons and world props

What exists:
- `public/ui/item-icons.js` + `public/assets/ui/items.png`: 106 cells of 32 px, held items only (57, plus 49 ids flagged `megaStone`). Generated by the 2D `tools/build-item-icons.mjs`, copied by `tools/import-ui.mjs`: never edited here. 46 `DEX.items` ids have no cell (Fairy Feather, newer Mega Stones).
- `../COMMS/PokeArena/assets/items/`: 52 PNGs of 32 px from PokeSprite commit c5aaa61: 4 balls (Poké, Great, Ultra, Master), 13 medicines, Rare Candy, rod, bike, 11 stones, 18 TM discs by type, Pretty Wing, Quick Claw, `unknown`.
- Phosphor bold: 1,512 glyphs in `node_modules/@phosphor-icons/core`.

Plan:
- **Atlas.** `tools/build-adv-items.mjs` **new** (`sharp`, a dependency of `@gltf-transform/cli`) writes `public/adventure/ui/items.png` (16 × 8 cells, about 50 KB) and `src/data/adventure/item-icons.json` (`ITEM_ICONS` shape): the 52 local PNGs; about 54 more from the same commit (Premier Ball, herbs 4, battle 9, Repels 3, berries 7, evolution 13, treasures 11, Amulet Coin, Everstone, Lucky Egg, Soothe Bell, and Peat Block and Black Augurite if the commit has them, else chips in `cube` and `hexagon`) fetched once into `tools/.cache/pokesprite/` (open question 1); the five original balls (Dart, Parry, Snare, Hush, Squall), drawn in `zaMiniBall`'s shape from their `balls.json` `look` (upper half `top`, lower half `base`, seam and button rim `band`), so they need no file; 14 chips for originals, a white Phosphor glyph on `chip #1c2a44`, r 6. That is 125 of the 128 cells. It reads a sibling folder, so it stays private (01 §9); its outputs are committed.

  | Item | Glyph | Item | Glyph |
  |---|---|---|---|
  | Mill Loaf | `bread` | Ring Shard | `diamonds-four` |
  | Spring Water | `drop` | Walker's Ring | `seal` |
  | Kiln Tea | `coffee` | Blank Rubbing | `scroll` |
  | Lantern Toffee | `cookie` | Cable Key | `key` |
  | Ringcord | `link` | Warden's Report | `envelope-simple` |
  | Lantern Glass | `sparkle` | Brush Shears | `scissors` |
  | Kiln Sherd | `jar` | Quarry Pick | `hammer` |
- **Draw.** `advItemIcon(id, x, y, h)` **new** (`src/adventure/ui/icons.ts`): adventure atlas, then `ITEM_ICONS`, then the TM disc of the move's type, then the Team Builder's Mega fallback, then `unknown`; whole-number scale, smoothing off (2D rule): 2× in rows, 3× in cards. Without the fetch, missing cells become chips (`zaBallMark` for balls).
- **Glyphs.** `build-icons.mjs` copies `backpack storefront coins push-pin first-aid-kit circle-half cherries package disc diamond key`, the chip glyphs and the two fallback chips (`cube`, `hexagon`); no download.
- **3D, 0 MB.** Balls are 10 §7's `ballMesh()` (`src/battle/fx/ball.ts`, one 312-triangle geometry in `balls.json` colours); this section adds no ball mesh, and the earlier `src/adventure/battle/ball.ts` (r 0.16 m, ≈ 420 triangles) is dropped (10 §11.3). Medicine canister: a 0.09 × 0.22 m capsule in `icon.tint`. Pickups: a `ballMesh('pokeball')` glinting every 2 s (hidden: a 0.4 s sparkle every 5 s within 10 m), taken with E or A within 2 m. Berry bushes: `Bush_1` (`public/world/props.glb`, `loadProps()`) with up to 3 berries, regrowing next game day. All instanced per zone.

## 7. Data

```ts
// src/adventure/items/types.ts (new). Data: src/data/adventure/{items,shops,economy,item-icons}.json (new, bundled).
// Read, never copied: 10 §7's balls.json (BallDef and its BallRule) and 11 §8's progress.json (tms).
type Pocket = 'medicine' | 'balls' | 'battle' | 'berries' | 'other' | 'tms' | 'treasures' | 'key';
type StatusSet = ('par' | 'brn' | 'psn' | 'tox' | 'slp' | 'frz' | 'cnf')[] | 'all';
type Use =
  | { k: 'heal'; hp: number | 'full'; cure?: StatusSet; friend?: number } | { k: 'cure'; cure: StatusSet; friend?: number }
  | { k: 'revive'; frac: number; friend?: number } | { k: 'friend'; n: number } | { k: 'level' }
  | { k: 'stage'; stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'accuracy'; n: number } | { k: 'crit'; stage: number }
  | { k: 'mist' } | { k: 'flee' } | { k: 'repel'; sec: number } | { k: 'evo' } | { k: 'cord' } | { k: 'tm'; move: string }
  | { k: 'field'; act: 'bike' | 'rod' | 'shears' | 'pick' | 'read' };
interface ItemDef {
  id: string; name: string; pocket: Pocket; sort: number; tier: 'slice' | 'v1' | 'post';
  desc: string;                          // ≤ 96 chars, sentence case, no key names (VISUAL-PLAN §2.6)
  price?: number; sell?: number;         // sell defaults to floor(price / 2); 0 = unsellable
  use?: Use; where?: ('fight' | 'field')[]; hold?: boolean; max?: number;   // max: stack cap, default 999
  icon?: { glyph?: string; tint?: string }; flags?: ('story' | 'noToss')[];
}
interface BallRow { id: string; pocket: 'balls'; sort: number }   // id: a throwable balls.json id (10 §7)
type ItemRow = ItemDef | BallRow;   // items.json is ItemRow[]. registry.ts fills a BallRow's name, tier, desc (info) and price
                                    // from its BallDef, and adds one ItemDef per progress.json tms row (§1.8)
interface ShopDef {
  id: string; map: string; npc: string; name: string;   // 'mart.t01'; 03 MapDef id; ZoneDef npcs[].id
  kind: 'mart' | 'speciality' | 'market' | 'tent'; k: number; base?: true;
  rows?: { item: string; badges?: number; price?: number; when?: string }[];
  tms?: true;                                            // sells its map's progress.json { shop } TMs; else the Mart does
  hours?: [from: number, to: number]; rotate?: { pool: string[]; n: number; lo: number; hi: number };
  barter?: { give: [string, number]; get: [string, number] }[]; barterN?: number;
  buys?: { items: string[]; x: number; when?: string; xElse?: number }; surcharge?: { when: string; x: number };
}
type PayClass = 'kid' | 'local' | 'skilled' | 'veteran' | 'gym' | 'warden' | 'staker' | 'assessor' | 'proprietor'
  | 'rival' | 'friend' | 'ringkeeper' | 'keeper' | 'league' | 'elite' | 'champion';
interface EconomyDef {
  start: 3000; max: 9999999; sellK: 0.5; purse: Record<PayClass, number>; blackout: { pct: 0.1; cap: number[] };
  bag: { cd: 6; busy: 1.0; lock: 0.5; capBase: 2; capMax: 8; capGentle: 2; slow: 0.2; open: 2.5; reopen: 1.0 };
  carry: { chance: 0.08; tables: Record<string, [item: string, w: number][]> };
  pickup: { chance: 0.1; bands: { to: number; table: [string, number][] }[] }; premier: { every: 10 };
}
// zone additions (02 §9 ZoneDef, 07 §2.3): flags 'pk.<zone>.<id>' = true, 'bush.<zone>.<id>' = game day picked (14 §3.1 declares both)
interface PickupDef { id: string; item: string; n: number; at: [x: number, y: number, z: number]; hidden?: true; when?: string }
interface BushDef { id: string; berry: string; at: [number, number, number]; yield: [min: number, max: number] }
// save additions (01 §7.3), optional, so no migration. bagUi.ball is 10 §2's loaded ball, kept between fights
interface AdvSaveV1Items { bagUi?: { pins: string[]; sort: Partial<Record<Pocket, 'kind' | 'name' | 'count' | 'new'>>; fresh: string[]; ball: string }; repel?: { id: string; left: number } }
```

```json
{ "id": "superpotion", "name": "Super Potion", "pocket": "medicine", "sort": 20, "tier": "slice", "price": 700,
  "desc": "A spray that restores 450 HP.", "use": { "k": "heal", "hp": 450, "friend": 2 }, "where": ["fight", "field"] }
{ "id": "dartball", "pocket": "balls", "sort": 60 }
{ "id": "everstone", "name": "Everstone", "pocket": "other", "sort": 340, "tier": "v1", "price": 3000, "hold": true,
  "desc": "Held, it keeps its holder from evolving." }
{ "id": "night.t02", "map": "T02_LANTERNFAIR", "npc": "nightstalls", "name": "Lanternfair Night Market", "kind": "market", "k": 0.95,
  "hours": [18, 2], "rows": [{ "item": "ringcord", "badges": 2 }, { "item": "lanterntoffee" }, { "item": "rarecandy", "badges": 4 }],
  "rotate": { "pool": ["shinystone", "duskstone", "dawnstone", "ovalstone", "kingsrock", "dragonscale", "protector", "reapercloth",
    "razorclaw", "razorfang", "prismscale", "deepseatooth", "deepseascale", "dubiousdisc"], "n": 5, "lo": 0.7, "hi": 1.0 },
  "surcharge": { "when": "cl.c02==1", "x": 1.1 } }
```

**Modules** (**new**). Pure, node-testable (02 §2), in `src/adventure/items/`: `registry.ts` (`items.json`, its Balls rows resolved through 10's `balls.json`, the TM rows built from 11's `progress.json`), `bag.ts`, `effect.ts` (`check(def, target, ctx)` → `{ ok, why, preview }`, `apply()`), `shop.ts` (`shops.json` rows plus `progress.json`'s `{ shop }` TMs), `economy.ts`. Plus `items/fight.ts` (`FightItems`: wheel, cap, cooldown, queue, refunds; hosted by `FieldBattle`), `ui/menus/bag.ts`, `ui/menus/shop.ts`, `ui/extras.ts` (wheel, Bag ring), `ui/icons.ts`, `world/pickups.ts`. Catch odds are 10's `catch/odds.ts`; evolution is 11's `progress/evolve.ts`.

**HUD rings** (visual-hud §4c.5 style). The Bag ring sits bottom left after the party row, which ends at x 402 with the pad's RB glyph: (452, 776), r 22u, its key cap centred on y 818. It shows `first-aid-kit`, the cooldown arc and the uses left this fight (`ZABody` 13u, lower right). It is a fight ring; in the overworld it shows only on touch, where a tap opens the Bag. The Ball ring is 10 §9's, at (1052, 772), r 26u, left of the move palette; this draft's second ring at (516, 776) is withdrawn.

## 8. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/game/globals.d.ts` | Declare `heal`, `boost`, `floatText`, `callout`, `remaining`; `Side.itemWheel?: boolean` (02 §14 item 1 has the rest). `cancelAttack` and `updateFxOnly` leave this list with the frozen catch (§2.5) |
| `public/ui/za-theme.js` | `ZA_HEAD` gains `[/bag/i, 'backpack']`, `[/mart\|shop\|market\|stall\|kiosk\|tent/i, 'storefront']`; `ZI.preload` gains §6's glyphs; `ZA_DESC` gains only Bag and Shop. Item text lives in `items.json` (ball text in 10's `balls.json`), replacing 04 §6's `ZA_DESC` item keys |
| `tools/src/icons-src/build-icons.mjs` | Phosphor list gains §6's names |
| `public/sim/battle.js`, `public/ui/{core,render,touch,ui,item-icons}.js`, `.gitignore` | None (`tools/*` already ignores the cache and the new tool) |
| `src/battle/battle3d.ts` (the uncommitted pad zoom) | `camera.zoomHeld` reads `Input.padZoom` only when `!B.adv`: in adventure fights D-pad ↑ is the item wheel (28 §4.1). Open question 11 |
| 01 §6.2, §7.3 | Blackout cap (§5.3); optional `bagUi`, `repel`. 01 §6.2 already has aimed throws (10 C1), so its old "throws automatically" needs nothing more |
| 02 §4, §6.2; X7 | `itemWheel` runs the sim at 0.2×, in fights only. A capture hold freezes nothing (10 C6, 09 §3.5), so X7's "a catch freezes it (`updateFxOnly`)" goes. `BattleOutcome.party[]` gains `item`; `BattleOutcome.items: [string, number][]` (carry, Pickup); `FieldBattle` hosts `FightItems` |
| 02 §8, §9, §11, §14 | Bus `{ t: 'money'; d; why: 'purse' \| 'buy' \| 'sell' \| 'blackout' \| 'script' \| 'barter' }`, `item.n` signed; registry = `items.json` (its Balls rows resolved through 10's `balls.json`, plus 11's `progress.json` TMs) + `DEX.items` names; `ZoneDef.pickups`, `.bushes`; autosave on shop close; `import-adv.mjs` keeps `adv-party.js` whole |
| 04 §5 `AdvTrainerDef` | `pay?: PayClass` |
| 08 §2.1, 19 §1.3 | The Dusk Ball's 20:00-04:00 rule goes: 10 §7 has no Dusk Ball unless 10 Q5 adds one |
| 09 §3.5 | Its "15 §2.5's longest sequence" (4.35 s) cites the withdrawn frozen catch; 10 §5.1's timeline is the one |
| 10 §2, §7, §10, §11.3, §11.4 | §7's Source column is §1.3's. `BallLook`'s "15 §7's `ItemDef.ball` pair", and §11.3's "`ItemDef.ball` takes §7's `BallLook`", give way to `BallRow`: the look lives only in `balls.json`. §10's and check 6's Friend Ball start (150) holds only if Q5 adds a Friend Ball. §2: the Master Ball never loads itself (§10) |
| 11 §5, `PROG.FRIEND.friendBall`; §2.1, §7.2 | The Friend Ball (150) and the Luxury Ball (+1 per gain) exist only if 10 Q5 adds them to 10 §7; otherwise those lines go. The mint stall and the Ability Capsule wait for 11 Q7 |
| 11 §3.4, assumption 4 | §1.8 no longer lists discs; `{ pickup }` TMs are §7 `PickupDef`s, the slice's six in §8. The Everstone, Lucky Egg, Soothe Bell, Peat Block and Black Augurite are in (§1.6, §1.7) |
| 16 §2.1, §5 | The overworld Bag ring shows only on touch (§7). Use's party picker opens on §2.6's suggested member |
| 16 §12, 28 §4.1 | The field gets a pad Bag input, proposed Y (unbound in the field), so a field heal is Bag, Use, member on a pad too (01 P5) |
| 22 §3.3 | `item` also accepts the `hold: true` ids of `items.json` (the trade items, Everstone, Lucky Egg, Soothe Bell, Amulet Coin). `DEX.items` lacks them, so §3.4's held trade item and Everstone could never arrive |
| 24 (the item atlas row) | "about 59 more" → about 54, plus the five drawn original balls (§6) |
| 26 §3.1, §6.2 | Rewards: SQ02 `netball` 5 → `dartball` 5; SQ07 `duskball` 3 → `snareball` 3 (a Snare catch counts as unaware); SQ10 `diveball` 5 → `dartball` 5. §6.2's "15 §1.8's 10 post-game TMs" → 11 §3.4's `{ pickup }` TMs the player missed, hidden once owned |
| `src/data/adventure/tiers.json` | `slice.items: { pickups: 12, shops: ["mart.t01", "mill.t01"], catalogue: 31 }` (was `12`): 23 bag rows (9 medicine, Poké and Premier Balls, the vale and cave tables' 5 berries, Repel, 4 treasures, 2 key items) and TM01-08 |

**Slice pickups (12)**, as `pk.<zone>.<id>` (14 §3.1), and 5 berry bushes. They carry 11 §3.4's six slice finds; TM02 is the T01 Mart's and TM08 is G01's.
- R01: 2 Potions (`weir`), TM01 Swift (`ford`, the east-bank pocket), TM03 Water Pulse (`reeds`).
- R02: 3 Poké Balls (`fold`, the sheepfold), TM04 Mud Shot (`bothy`), TM06 Aerial Ace (`spur`, the spur top), Lantern Glass (hidden, `stile`; 08 §12 may make it a Moon Stone).
- D01: TM05 Rock Tomb (`d01a.ramp`), Revive (`d01a.lintel4`), TM07 Bullet Seed (`d01b.grotto`), Stardust (hidden, `d01b.pool`).
- T01: Super Potion (hidden, `jetty`).

This draft's Antidote, Repel, Paralyze Heal and Ring Shard pickups and its False Swipe gift make room; TM Bulldoze is 11's TM13, on R14.

## 9. Budget

Atlas ≤ 60 KB; `items.json` ≈ 25 KB (balls and TMs live in 10's and 11's files), `shops.json` ≈ 8 KB, `economy.json` ≈ 3 KB, icons map ≈ 4 KB; no mesh of its own (balls are 10's `ballMesh()`, the canister a capsule). About 0.1 MB, inside 03 §10's data line.

## 10. Edge cases

- **Catching** cases (party or box full, a ball at a trainer's Pokémon, untouchable targets): 10 §12, 01 §6.7. When the loaded kind runs out, the next in Balls-pocket order loads; the Master Ball never loads itself (proposed for 10 §2).
- **Overflow.** A gift into a full stack is paid out at the sell price ("Your bag is full: sold for 150"); key items and TMs never duplicate. Money at the cap clamps purses and sales, with a message.
- **Pins** of items that run out are skipped and kept; an item used up mid-fight leaves the wheel at once.
- **Held items.** A caught Pokémon keeps its carried item (a Sitrus or Lum may be eaten first). A held item is not in the bag, so it cannot be sold by accident.
- **Order and rounds.** Stock gates by badge count only. In the League, bag use is allowed between courts (05 §3.1) and the cap resets per court.
- **Online and Team Builder.** Online never changes the bag; a Team Builder snapshot copies a held item only if `DEX.items` has it, so trade items and §1.6's adventure-effect holdables export as `''`.
- **Time-locked evolutions** used at the wrong time are refused ("Not now"), not consumed.
- **Everstone.** A stone, trade item or Ringcord used on its holder is refused and kept (11 §12); taking the Everstone off lets the next level-up or use evolve it.

## Assumptions

1. 02's `FieldBattle`, overlays, script ops and bus are built as designed; the avatar has `throw`, `command`, `interact` (01 assumption 1).
2. The VISUAL-PLAN K1 kit (`zaTabs`, `zaPennant`, `zaNum`, `zaInfoCard` footer, armed rows) lands before the adventure screens.
3. `sharp` stays installed; otherwise the tool falls back to chips.
4. The trainers section keeps about 9 route trainers per step (01: ~80 in v1) averaging base 28.
5. PokeSprite icons are used on the same terms as the shipped `items.png`.
6. 10's `balls.json`, `ballMesh()` and loaded ball, and 11's `progress.json` and `evoFor`, exist as those sections specify; this section reads them and copies none of their data.

## Open questions

1. May `tools/build-adv-items.mjs` fetch about 54 icons once from PokeSprite's pinned commit, or stay with glyph chips?
2. Should fight medicine be halved by `TUNE.HEAL_MULT`, like moves and held berries? This spec says no, as the 2D adventure did.
3. Fight cap (2 + foe team size, max 8), or unlimited behind the 6 s cooldown as in the 2D adventure?
4. Should the blackout cap (§5.3) replace 01's flat 10%?
5. X items at +1 (this spec) or mainline's +2?
6. A Master Ball in v1 at all, given the post-game legendaries (04 PG5)? 10 §7 gives one at the Hall of Fame; 10 Q7 asks whether it can be dodged.
7. Do the originals stand: Ringcord, Mill Loaf, Spring Water, Kiln Tea, Lantern Toffee, Lantern Glass, Kiln Sherd, Ring Shard?
8. Do the claim tie-ins stand: the C02 toll, C04 tithe, C08 surcharge?
9. If 10 Q5 adds standard balls, do they take the shops this draft gave them: T02's stall (Quick, Timer, Repeat from 2 badges; Luxury from 4), T03 (Nest and Friend at the woodwright, Heal at the herbalist), T04 and I01 (Net, Dive), T05 (Dusk)?
10. Field healing: Bag → Use in 3 inputs (§2.6, with Y as the pad's field Bag), or a field item wheel on a new field binding in 28 §4.1 (Q and D-pad ← are free there)?
11. Pad zoom: the working tree zooms the battle camera on D-pad ↑ / ↓, where 28 §4.1 puts the item wheel (↑). Turn pad zoom off in adventure fights (§8), or move the wheel?
12. False Swipe, Snowscape, U-turn and Volt Switch, which this draft had as TMs: add them to 11 §3.4 (11 Q6), or leave them out as now?
