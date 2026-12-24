# Adventure mode, section 16: Menus and HUD

Section 16 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836: every adventure screen and the overworld HUD, in the Legends Z-A kit of `docs/ui/VISUAL-PLAN.md`.
- "01" to "29" cite those sections; map ids are 03's. **new** marks names that do not exist yet.
- Menu positions are px in the 1536 × 864 design frame (`zaFrame()`), sizes in u. The HUD measures from the real screen edges (`zaHU()`, VISUAL-PLAN §1.1).
- No colour, radius, type or motion token is added (VISUAL-PLAN §1).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| U1 | Code | One TS `Overlay` (02 §4) per screen in `src/adventure/ui/menus/`, drawing only through za-theme globals via `src/adventure/ui/za.ts` | 02 A2: HMR, one owner of save state; a restyle reaches every screen |
| U2 | Pattern | za_tm's list + detail card everywhere; the stage + list grid where a model shows | One pattern to learn; the kit already sizes both |
| U3 | Pause backdrop | The battle pause's frozen, blurred frame (`#view3d.za-hold`, visual-endcaps §3c), world tick stopped | No GPU work while paused on a slow PC; both pauses alike. Replaces 02 §4's "30 fps dimmed" |
| U4 | Sub-screens | Opaque on `zaBg('list')`; no overworld render under them | 02 §3: one full-canvas render per frame |
| U5 | HUD | `za_battles.jpg`: round minimap top left; the party row in the battle row's exact pixels; notices in the battle log's slot | A fight starts without the HUD jumping (09 §7) |
| U6 | Minimap | Each zone's baked `map.png` (07 W4), turning with the camera | No runtime build; matches the grid |
| U7 | Objective | The pinned quest (14 §6) or a player pin, routed over `region.json` links, shown briefly | Signposting without a permanent arrow (P5) |
| U8 | Fast travel | 17 owns it (F7, §6.3): the Warden relay, one flag `FIELD.RELAY` (off until 01 Q4 is answered), one `travel` op, 17's refusals. 16 draws only the region map's relay mode (§7) | One design, one flag, one op |
| U9 | 3D in menus | At most one turntable or one live head-cam per screen; 2D portraits elsewhere. The turntable draws through the overworld `View` with the overworld's light rig and fog (§4.4) | perf-audit P9, P17; no second post chain, no cold pipelines |
| U10 | Dex text | Data lines only: temperament, homes, met data | No mainline Pokédex text (10 §10) |
| U11 | Input | One parity table (§12): pad X ↔ R, Y ↔ T (15 §3's choice); P / Start closes every menu; Esc steps back | One rule set on every screen |
| U12 | New parts | `src/adventure/ui/kit.ts`, prefix `adv`, built from kit parts; kit parts not yet landed go through guarded fallbacks (13 assumption 3) | VISUAL-PLAN §3.4 rule 4 |
| U13 | New Journey | One ordered flow (§11.3): slot → Your trainer (name, look on a turntable, Journey rules) → 28's comfort check → 04 S00 | The player starts as the trainer they designed (01 §1, P4); four sections' steps get one owner |
| U14 | Engage cue | A world chip over the best wild candidate: Target, then Send out (§2.5) | The core loop's engage step stays on screen after its one-time TIP |
| U15 | Types | A Types tab in the Pokédex (§6.3); the Steward names the keeper's type and two counters; the ground ask shows the keeper's type | Keepers test preparation (27 §2.3); until now the chart was learnable only by being hit |
| U16 | Box access | Pause → Boxes opens anywhere, writable only at a heal point (11 P13, §7.1) | One box rule across 10, 11, 16 and 22 |

## 1. Screen map

| Overlay | Opened from | Ground | 3D | File (`src/adventure/ui/`) | Spec |
|---|---|---|---|---|---|
| `pause` | Esc / P / Start in the world | held | — | `menus/pause.ts` | §3 |
| `party` | pause; battle pause, read-only (09 §7) | list | head-cam | `menus/party.ts` | §4.1 |
| `summary` | party, box | list | turntable | `menus/summary.ts` | §4.2, §4.4 |
| `learnMove`, `remember` | result pages, summary, TMs | held | — | `menus/learn.ts` | §4.3 |
| `bag` | pause, I | list | — | `menus/bag.ts` | 15 §3, §5 |
| `dex` (Species · Types), `dexEntry` | pause | list | head-cam, turntable | `menus/dex.ts` | §6 |
| `map` (Map · Tasks) | pause, M, pad Back; the Warden post horn, relay mode, only under `FIELD.RELAY` (17 §6.3) | list | — | `menus/map.ts` | §7 |
| `card` (Card · Badges) | pause | list | turntable | `menus/card.ts` | §8 |
| `ringlog` | pause, script `overlay ringlog` | list | — | `menus/ringlog.ts` | §8 |
| `box` | pause (read-only away from a heal point), Centre PC | list | — | `menus/box.ts` | §9 |
| `centre` | attendant `ask` | world | — | `menus/centre.ts` | §10 |
| `shop` | clerk | list | — | `menus/shop.ts` | 15 §4.4 |
| `board` (Elders · Claims) | Warden board | list | — | `menus/board.ts` | §10 |
| `options`, `save` | pause | list | — | `menus/options.ts`, `save.ts` | §11 |
| `slots` | title's ADVENTURE card | link | — | `menus/slots.ts` | §11.3 |
| `journey` (Your trainer) | slots' NEW JOURNEY; the ADVENTURE card with no slot | list | turntable (avatar) | `menus/journey.ts` | §11.3 |
| `comfort` | journey, on the first journey in a browser | list | — | `menus/comfort.ts` | §11.3, 28 §2 |

- **Depth** ≤ 4 (pause → party → summary → learnMove). Back pops to `from` and restores focus on the row that opened the child. A screen opened from the world (M, I, a clerk) returns to the world.
- **P / Start** pops everything to the world. While a row is armed, or a forced screen is up (a result's learnMove, 05's ground ask), it plays `deny`; at the title (slots, journey, comfort) it plays `deny` too.
- **Battle pause** (09 §7): only the read-only `party`, Controls and Settings stack on it.
- **Scene pause**, while a foreground script runs (14 §5.3): Resume · Skip scene (armed, `skip` scripts only, 13 §8) · Options · Save (disabled: "Finish this scene first.") · Quit to title (armed).

## 2. Overworld HUD

### 2.1 Layout

```
x→ 0  48        224 252                                                    1488 1536
 36   ╭─────────╮  WEND MEADOWS  [NEW AREA]                              ◌ Saving
      │ minimap │  Route · Lv. 3–5 · Rain
124   │  r 88u  │                                  ◆ 48 m   (objective, projected)
212   ╰──[☂ 14:20]
296                                                           ██▌ Got 3 Potions. ░░░░░░
352                                                           ██▌ Psyduck grew to Lv. 12.
408                                                 [NEW TASK]▌ Who broke the seal? ░░░░
                         [E] Talk      (zaWorldPrompt over the NPC, 06 §5)
                                              [Tab] Target   (engage chip over the best wild candidate, §2.5)
596   [TIP]▌ Hold [Shift] to sprint.
768   ▛▀▀▜ ▢ ▢ ▢ ▢ ▢    (Bag ring at 452, 776: 15 §7)
828   ▙▄▼▄▟ ▔ ▔ ▔ ▔ ▔
```

- **Readability seats:** `rgba(1,14,34,0.34)` → 0, r 420u at the top-left corner and r 520u at the bottom-left (visual-hud §4c.0's rule, extended to the top).
- **Clock chip:** `hudSlab` r 4, 26u tall, from x 150, centred on y 212 over the minimap rim: a 16u weather glyph (`sun` or `moon`, `cloud`, `cloud-rain`, `cloud-lightning`, `snowflake`, `wind` for sand, `cloud-fog`, `thermometer-hot` for harsh sun) and "14:20" in `ZA.fB(17u)`.
- **Notices:** right edge, rows 48u at pitch 56, bottoms at 352 / 408 / 464. **Autosave:** right edge 1488, centre y 52, the battle timer's place.

### 2.2 Minimap

- **Source.** A disc of r 88u centred on (136, 124). The `map.png` (07 W4) of each resident zone that meets it is drawn into a 176u offscreen canvas at 30 Hz and composited every frame; inside an exclusive zone (07 §9) that zone draws alone. Scale: 1.47 u/m (r = 60 m); 2.9 u/m in dungeon and gym zones.
- **`map.png` contract** for 07's bake (`src/adventure/bake/`):
  - RGBA, north up, pixel (0, 0) at the zone origin; new field `ZoneDefV1.mapScale: 1 | 2` (m per px);
  - art colours, not UI tokens: ground the biome's `grass.mid` × 0.7; paths and planks `#d9cfb4`; sand, snow and ash `#e8e2d0`; rock and climb faces `#8a8f98`; shallow water `#5d93c9`; deep water `#2f64b8`; buildings `#3b4a6b` with a 1 px `#5b6a8b` edge; tall grass `grass.hi` at 80 %; fences `#6b5a48`; void transparent;
  - a 15 % hillshade from the heights, lit from 315°.
- **Rotation.** Turns with the camera (the arrow points up) by default; the option North up holds north (`adv.prefs.minimap`, 28 §2). An "N" in `ZA.fD(13u)` on an 18u `hudSlab` disc rides the rim.
- **Rim.** The HUD portrait's allowed stroke (VISUAL-PLAN §1.4): 2u white at 75 % inside, 1u navy at 35 % outside. Beyond the zone images the disc is `hudSlab`.
- **Indoors** (grid `interior` flag under the avatar): image at 0.35; only the arrow and door markers.

Markers (the region map, §7, uses the same marks; places and gates from Z2):

| Marker | Glyph | Colour | On the minimap |
|---|---|---|---|
| You | `ph-fill-navigation-arrow` 22u, 1u navy edge | white | centre |
| Pinned objective | `zaDiamond`, 7u half-diagonal, 2u white rim | `cue` | in the disc, else on the rim |
| Player pin | `ph-fill-map-pin`, 22u tracked, 16u at 70 % untracked | white | yes |
| Exit toward the objective | 12u caret on the rim at the next link's bearing | `cue` | yes |
| Centre · Mart · gym | `ph-fill-heart` · `ph-storefront` · `ph-medal` (won: `ph-check` in `cue`) on 18u `hudSlab` discs | white | within 60 m |
| Closed gate · set piece | `ph-lock-simple` · `ph-star-four`, 16u | white 70 % | gates only |
| Elder, once seen (08 §10.1) | `zaDiamond`, 6u | `gold`: the one addition to its list (VISUAL-PLAN §1.2) | yes |
| Wild group that is aggressive or territorial and has noticed you | 6u pip | `foe` | yes |

### 2.3 Area banner

- **When.** On entering a different `MapDef` (r04a → r04b is one map: no banner), at most once per map in 20 s. Queued while `ZA_CINE > 0` (dialogue, cutscene); dropped after 10 s.
- **Title.** From x 252, centred on y 64: `MapDef.name` in caps, `ZA.fD(30u)`, tracking 3.6u, with the header glow, the HUD's only live `shadowBlur`. Sub-line centred on y 98.
- **Sub-line**, `ZA.fB(18u)` at 80 %: kind · the live `wild(badges)` band (03 §3.1) · weather ("Route · Lv. 3–5 · Rain"); towns: "Town · Centre · Mart · Gym"; dungeon floors add `ZoneDef.name`. The band tells the player the danger before the first fight.
- **First visit.** A mint `zaPennant` NEW AREA (`ZA.fD(12u)`, `penInk`, 22u tall) 16u after the title; the map id joins `save.ui.visited`.

### 2.4 Objective marker

- **Target** is `save.ui.track`:
  - `'quest'`: the current stage of `quests.pinned()` (14 §6). Its `marker` spot `<zone>.<name>` resolves through 02's `ZoneDef.spawns`; a stage with only `map` aims at that map's nearest link.
  - `pin:<n>`, a map pin (§7); `elder:<id>`, a den tracked from the Warden board (§10).
- **Routing.** Across maps: a BFS over `region.links`, skipping links whose `gate` fails for this save. The marker aims at the next link's `at` cell, and the map card says "via Kingpost Bridge". With no path it aims straight, and the card gives the gate's reason ("Needs 1 badge").
- **Shown** per the Objective marker option (`adv.prefs.marker`, 28 §2): Briefly (default: 6 s after a map entry, a menu closing or a quest update, and whenever within 40 m), Always, or Off. Hidden within 4 m, in fights and while a foreground script runs.
- **Look.** A `cue` `zaDiamond` (9u half-diagonal, 2u white rim) at `toScreen(target + 2.2 m)`. Under it the distance in `ZA.fB(16u)` on a `hudSlab` pill, at 4 Hz: 5 m steps under 100 m, 10 m steps to 1 km, then "1.2 km". Off screen or behind the camera it is clamped to the safe area (`zaClampScreen`) with a 12u `cue` caret pointing out.

### 2.5 Party row and world prompt

- **Party row.** visual-hud §4c.2's geometry and parts, fed from `save.party`:
  - 44u tiles at x 48 + 52i, y 768; 3u HP lines at y 817 (`zaHpCol`);
  - the lead under the `tileOn` shield as a white silhouette (`zaPortraitAs`);
  - keyboard digits 1-6, which change the lead (06 §2);
  - fainted members grey at 0.5; `par`, `brn`, `psn` as a 10u `ZA_STATUS` dot at the tile's top right.
  - When a fight starts it fades out (0.2 s) while H's row fades in on the same pixels (09 §7). A lead change slides the shield (τ 70 ms).
- **World prompt.** One at a time: 06 §5's `zaWorldPrompt` (40u `hudSlab` chip, 28u glyph, verb in `ZA.fB(19u)`, 06's target score and placement). 13 §2.7's talk prompt is this same chip, not a second style. Verbs: Talk, Read, Check, Pick up, Battle, Rematch (+ mint REMATCH pennant), Shop, Rest, Use PC, Surf, Climb, Cut, Break; Target and Send out (the engage chip below); Travel only on the Warden post horn under `FIELD.RELAY` (17 §6.3).
- **Engage chip** (09 §2.1's `send` trigger). The same `zaWorldPrompt`, over a wild Pokémon:
  - **Candidate.** The one 09's `battle/engage.ts` would lock on a Target press: within 25 m and ±35° of view centre (06 §6.4). Re-picked at 10 Hz with 06 §5's hysteresis (−0.25 score for the current pick; shown after 0.1 s stable, hidden 0.15 s after losing it).
  - **Unlocked:** "[Tab] Target" (pad R3) at `toScreen(body top + 0.3 m)`, 06 §5's placement.
  - **Locked, within 18 m:** "[LMB] Send out" (pad RT), centred 16u under the lower lock bracket, so 08 §8.4's tag above the brackets stays clear. The text swaps with the value-cycle motion (VISUAL-PLAN §1.7).
  - **Locked, refused:** the chip at 45 % with the reason in place of the verb: 08 §8.1's "Too far" (18-30 m), "Over deep water", "No room to fight"; "Your team can't fight." with no healthy member (09 §2.1). This chip is 08 §8.1's send-out prompt: no `zaPrompts` pair repeats it.
  - **When.** The unlocked form shows until `save.ui.sends` reaches `UI.ENGAGE_TEACH` (3): fights begun by `send` (02's `battle:start` with `cfg.trigger === 'send'`, 09 §9). After that only the locked forms show, so a player who knows the loop sees a chip only once they have aimed. 04's `tip.send` TIP explains the same two keys once; the chip stays after the TIP is done.
  - **Hidden** in fights, under `ZA_CINE`, during foreground scripts, under menus, and while surfing (targeting is off, 17 §10).
  - **Priority** (one world prompt at a time, 06 §5): a lock's chip, then an interaction pick, then the unlocked chip.
  - Key caps come from `act.glyphs('lock' | 'send', device)` (28 §4.2), so remaps show.

### 2.6 Notices, tips, autosave

Notices are rows in the battle log's look (visual-hud §4c.9): a 48u block, then a strip running off the right edge.

| Kind | Block · text | Life | Sound | Merge |
|---|---|---|---|---|
| item | `advItemIcon` 2× (15 §6) on `sys` · "Got 3 Potions." | 3.2 s | `cycle` at 0.25 | same item within 1.2 s |
| money | `ph-coins` on `sys` · "+1,240" (`zaNum`, no currency sign, 15 §5) | 2.4 s | — | adds up |
| mon | portrait on `youD` · "Psyduck joined your party." / "…was sent to Box 2." | 3.2 s | `confirm` | — |
| level, learn | portrait on `youD` · "Psyduck grew to Lv. 12." | 3.2 s | `cycle` | one mon's levels |
| quest | mint `zaPennant` NEW TASK / UPDATED / DONE · the task title | 3.0 s (14 §6) | `tab` | — |
| fail | `ph-warning-circle` on `foeD` · "Saving failed. Export your save from the pause menu." | until a save succeeds | `deny` | — |

- At most 3 rows; a fourth pushes the oldest out in 120 ms. Notices raised under `ZA_CINE` queue and play 0.4 s apart afterwards. In a fight they go to H's log: `zaLogPush('sys', text, mon, glyph)`.
- **Refusals** never use notices: they use the coral message line at y 754 (`zaToast`, later `zaMsgLine`), as 10 §9 and 15 §2.4 do.
- **TIP** (14 §5.2's `tip` op, 04 S04): a mint `zaPennant` TIP (30u tall) and a `strip` slab with one sentence in `ZA.fB(18u)` and inline key caps (`icon()`), at x 48, y 596-626 in explore and in fights (visual-hud §4c.3's band). One at a time; it leaves when its `until` holds.
- **Autosave.** A 10u `cue` spinner ring and "Saving" (`ZA.fB(16u)`, 70 %), then `ph-check` in `cue` and "Saved" for 0.8 s; visible for at least 0.6 s.

### 2.7 HUD by mode, budget

| Mode (02 §4) | Minimap | Banner, marker | Party row | Notices |
|---|---|---|---|---|
| overworld | on | on | on | own slot |
| dialogue, cutscene (`ZA_CINE` = 1) | out over 250 ms | queued / hidden | out | queued |
| battleIn, battle | stays | hidden | H's row | battle log |
| pause, menus | under the scrim or ground | — | — | — |

- **Fights.** `ZA.hudTop = 236` **new**: H's `zaMatchPanel` adds it to its y (fallback 0) so its rows sit under the minimap; `zaTimer` returns early when `B.adv` (no fight clock in the adventure).
- **`ZA.calm`.** Slides and pops become 120 ms fades; the minimap still turns, because it carries information.
- **Budget.** The whole HUD ≤ 1.2 ms of JS per frame at 1536 × 864 (02 §5.3 allows overlays 1.5 ms); ≤ 1 live `shadowBlur`; minimap redraw ≤ 0.3 ms at 30 Hz; no per-frame allocation (marker and notice pools of 24 and 8).

## 3. Pause menu

```
x→ 0  96                               656 720                                        1440
 55   (⏸) PAUSED                                        (coins) 12,340   (☀) Day 3 · 14:20
120   ▶█ Party                 4 / 6 ██◣   ┌ (users) Party ─────────────── [LEAD PSYDUCK] ┐
184     Bag                                │ six team rows (zaSideSlab in youD): portrait,   │
248     Pokédex               17 / 42      │ name, Lv. pill, HP bar, status                  │
312     Map              Wend Meadows      │                                                 │
376     Ring Log                           │                                                 │
440     Trainer card                ★ 1    │                                                 │
504     Boxes                   12 / 30    │                                                 │
568     Options                            │ Objective: Walk your First Ring at the Old Ring.│
632     Save                 2 min ago     └─────────────────────────────────────────────────┘ 688
754   ──────────────── Check on your team and change who leads. ────────────────
830                                        [⏎] Open   [M] Map              [Esc] Resume ━━━━
```

- **Backdrop:** visual-endcaps §3c's `za-hold` and `zaScrim('pause')`; world tick and clock stop; the 3D canvas draws nothing after 2 fresh frames (§14).
- **List.** 9 `zaRow`s (`open: true`), x 96, w 560, h 56, pitch 64 from y 120; focus returns to the last row used. No Resume row (Back reads "Resume"); Quit lives in Save (§11.2).
- **Header right**, y 55, right-aligned at x 1440: `ph-coins` and the money; `sun` or `moon` and "Day 3 · 14:20".
- **Card.** `zaInfoCard` with the over-3D fills, x 720-1440 × y 120-688: strip glyph, row name, chip; the body previews the row. Its last line is always the pinned objective (`ZA.fBR(18u)`), so every pause says where to go next.
- **Read-only tab** (02 §11's Web Lock): a `foe` pennant READ ONLY 16u after the header, like visual-endcaps' paused-by pennant.

| Row | Glyph | Value | Card body | Disabled when (reason = description) |
|---|---|---|---|---|
| Party | `users-three` | "4 / 6" | 6 team rows (`zaSideSlab`, `youD`) | — |
| Bag | `backpack` | — | money; 8 pocket glyphs with counts; the 3 newest items (`bagUi.fresh`) | — |
| Pokédex | `book-open-text` | caught / seen | counts; the last catch and its place | before `dex.on` (04 S04) |
| Map | `map-trifold` | current map | a 400 × 300u crop of the region map round you | — |
| Ring Log | `scroll` | — | the newest story entry | before `k_ringtoken` (04 S01) |
| Trainer card | `identification-card` | "★ n" | badge cells, play time, title | — |
| Boxes | `archive` | stored / capacity | a fill bar per box | never. Away from a heal point (and so through a League round, 05 §3.1) it opens read-only with the description "Move Pokémon at a Centre or heal point." (11 §7.1, §9) |
| Options | `sliders-horizontal` | — | 4 key settings | — |
| Save | `floppy-disk` | time since saving | the slot card (§11.2) | a foreground script between commit points; a read-only tab |

## 4. Party and summary

### 4.1 Party

```
x→ 96                                     656 720                                        1440
120  ▶█[◐] Psyduck      Lv. 12 ▬▬▬▬▬ 34/45 [LEAD]◣   ┌ (◓) Psyduck ──────────────── [WATER] ┐
208    [◐] Mankey       Lv. 11 ▬▬▬   20/41  [PAR]    │ [head-cam 200²]  Ability  Damp          │
296    [◐] Oddish       Lv. 10 ▬▬▬▬▬ 30/30           │                  Item     Oran Berry    │
384    [◐] Doduo        Lv.  9                [FNT]  │                  Nature   Modest        │
472    (empty)                                       │ ◆ Water Gun   ◆ Confusion   ◆ …          │
560    (empty)                                       ├──────────────────────────────────────────┤
                                                     │  HP 34/45    EXP 120 to Lv. 13   ♥♥♥♡♡   │
                                                     └──────────────────────────────────────────┘ 632
830                          [⏎] Options  [R] Move  [T] Summary                 [Esc] Back ━━━━
```

- **Rows** (`advMonRow`; L rows 72u at pitch 88 from y 120): 2D `portrait(id)` 56u; the name via 11 §6's `zaMonName` in `ZA.fB(24u)`; `zaLvPill`; a 120 × 6u HP gauge with `zaTabNum` "34/45" (`ZA.fB(17u)`); `zaStatusTag`; held item 20u (`advItemIcon`); a mint LEAD pennant on row 0. Empty slots are `empty` rows without hot rects.
- **Card**, x 720-1440 × y 120-632: one live head-cam, `R3D.headcam(id, type, 752, 200, 200, 200, 14)`, for the focused member only, after 250 ms of focus (2D art before); 4 move chips; footer HP · EXP to next level · 5 `ph-fill-heart` (white filled, 25 % white empty) at 11 §5's thresholds, no number.
- **Options (A).** The card slides out (+32u) and option rows enter at x 720-1280, pitch 64:
  - Summary · Make lead · Move · Give item / Take item;
  - Nickname, while `ot` equals the save's name (11 §6); Keeper's Lore, inside a gym zone (05 §1.5);
  - Copy party to Team Builder: a snapshot (01 §7.2) appended through `savedTeams()` / `saveTeams()` (`public/ui/ui.js` L34), then the notice "Copied to Team Builder."
- **Move (R).** The row lifts 12u (120 ms, `ZA.eBack(1.3)`), ↑ / ↓ carry it, A or R drops it (swap); mouse drag likewise. A new lead takes over the follower body (02 `actors/follower`).
- **Read-only** (battle pause): HP and status from `B.sides[0].team`; Summary only; description "Switch in the fight with 1-6 or RB."
- **Rule.** The last conscious member never leaves the party.

### 4.2 Summary

```
x→ 96                                             856 888                                  1440
 64                          Stats  ◇MOVES◇  Ribbons        (zaTabs centred on x 768)
120 ┌ stage 760 × 400, pastel, turntable ─────────┐   ▶█ Water Gun        Water    2.4 s ◣
    │ Psyduck        Lv. 12  (W)  ♂  ◓           │     Confusion          Psychic  4.0 s
    │               [3D model]                    │     Fury Swipes        Normal   1.9 s
    │  [◐][◐][◐][◐]  member pips                   │     Water Pulse        Water    5.1 s
520 └─────────────────────────────────────────────┘     Remember a move   (ghost row)
536 ┌ Nature  Modest (+SpA −Atk)   Ability  Damp ──┐   ┌ zaMoveCard ────────────────────┐ 448
    │ Item  Oran Berry   OT {name}   Met R01 · Day 2 · Lv. 5   ♥♥♥♡♡                     │
720 └─────────────────────────────────────────────┘   └────────────────────────────────┘ 720
```

- **Stage**, x 96-856 × y 120-520: `R3D.showcase(id, …, { type, clip, yaw, zoom })` on §4.4's turntable (§16). Drag or right stick X turns it (the auto-sway returns after 4 s idle); wheel or right stick Y zooms 0.8-1.4×. The 2D stand-in (`zaPastel` + HOME art) shows until the model is warm (§4.4: party members open warm; a box member waits for `WarmQueue`) and the screen's alpha is ≥ 0.6 (VISUAL-PLAN §2.5). Over it: name `ZA.fB(40u)`, `zaLvPill`, type discs, gender glyph, ball (`zaMiniBall`), and six 32u member pips; Z / X or LT / RT step through the party (or the box, from `box`).
- **Info strip**, x 96-856 × y 536-720 on `slabD`, label (`ZA.fB(17u)`, 70 %) over value (`ZA.fB(22u)`): Nature with its stats in `up` / `dn`; Ability, plus "No effect in fights yet." when `ABILITY_WORKS()` fails (11 §7.2); Item; OT; Met (map, Day, Lv.); Friendship hearts.
- **Stats.** `zaStatBlock(F, sp, set, st, dt, a)` at 888-1440 × 120-520 with HP = `ADVP.max(s)`; below, a 4u `accent` progress hairline (`accent` is the progress fill) and "1,240 / 2,000 EXP" in `ZA.fB(20u)`.
- **Moves.** 4 `zaRow`s (type disc, name, `cooldownFor()` seconds as value); a ghost row Remember a move (opens `remember`, 11 §3.3); `zaMoveCard(F, set, k, mv, a)` at y 448-720. R swaps two slots (11 §3.2); T plays the move on the stage for 4 s through `zaMovePreview` (the builder's doll).
- **Ribbons.** A 4 × 4 grid of 120u tiles (gap 16u) at 888-1416 × 120-648. Earned: the glyph 48u white on `chip`, r 14; not earned: `empty`. The description names the ribbon and how it was earned (§15).

### 4.3 learnMove, Remember, Nickname, evolution card

- **learnMove and Remember** (held ground, `card3D` fills): list x 96-656 with the new move first under a mint NEW pennant (y 120), the 4 known moves (y 200-392), a ghost row Don't learn (y 472); card x 720-1440 × 120-528, `zaMoveCard` of the focused move with Power and Cooldown against the new move in `up` / `dn`. Forgetting is an armed row ("Forget Tackle?" + Yes); Esc means don't learn (09 §5.2). Remember lists every rememberable move, free (11 §3.3).
- **Nickname.** 13 §2.4's entry, over the summary.
- **Evolution end card.** After 09's cutscene, a 2.5 s `zaInfoCard` with the new types and the stat changes in `up` / `dn`; OK skips it.

### 4.4 Turntables

Summary (§4.2), Dex entry (§6.2), the Trainer card (§8) and New Journey's Your trainer card (§11.3) show one model on a turntable (U9). Today's `Stage` (`src/battle/stage.ts`) would cost two things the adventure can't pay:
- **A second post chain.** Its constructor calls `R.view(scene, cam, { bloom: 0.3 })`: toon ink, bloom and FXAA at full canvas size (`src/engine/renderer.ts` `view()`), ≈ 80 MB at 2.07 Mpx, which 23 §8.1's ledger doesn't count and 02 A6's "one set of post-chain targets" rules out (perf-audit P17).
- **Cold pipelines.** Its rig is a hemisphere plus a 1024² shadowed sun with no ambient light and no fog, unlike `kit.lights()` (hemisphere, ambient, shadowed sun) and the linear `Fog` the overworld uses (02 §5.4). three keys pipelines on material, lights and fog (02 §1), so every species it shows compiles fresh, and `showcase()` spawns a new `spawnModel(id)` copy per species (stage.ts L103) whose replaced copy is only `removeFromParent()`ed, never disposed (L102).

Inside the adventure the turntable is instead:
- **One `View`.** The adventure's `Stage` is built in `createAdventure()` with the overworld `View` (02 §5.3: it lives for the session, so the title's Your trainer card has it too). Each turntable render is `view.retarget(stage.scene, stage.cam)` (23 §13) then `render()`; when the top screen stops asking, `release()` restores the previous binding (the overworld, or a gym's arena stage). The two never render in one frame: opaque screens skip the overworld render (U4). Battle mode keeps today's own-`View` `Stage` (P17 is separate).
- **The overworld's rig.** `kit.lights()`'s three lights: today's studio values for two of them (hemisphere `#a3b9f5` / `#dcb898` 1.7, sun `#fff0d8` 2.4, shadow map 1024²) plus kit's default ambient (`#ffffff` 0.08), and a linear `Fog` with near 200 m and far 400 m, invisible at the 3-8 m camera distance and there only so pipeline keys match. VISUAL-PLAN S1's pastel backdrop and shadow floor apply unchanged. Bodies warmed for the world are then warm here.
- **Warm and pinned.** `warmScene()` (23 §5.2) adds one shot of the turntable scene with the avatar and one showcase copy per party species (`spawnModel(id)`, sharing the species' material set, 02 A12). The copies stay pinned with the party in the species LRU (23 §8.3), so Summary of a party member and the Trainer card open warm. A party change (catch, swap, trade, evolution) queues the newcomer's copy in `WarmQueue` (23 §5.3).
- **Cold species** (a box member, a dex entry). After 250 ms of focus (`UI.HEADCAM_DWELL_MS`) the screen asks `WarmQueue` for a copy at its menu budget (≤ 3 node builds and ≤ 4 ms of builds per frame) and shows the 2D stand-in (`zaPastel` + HOME art, VISUAL-PLAN §2.5) until it reports the copy warm. The copy is unpinned, and so evictable, when the screen closes; a replaced copy is disposed unless pinned.
- **Move preview** (Summary's T, `zaMovePreview`): `Stage.preview()`'s doll and `Vfx` are built on the first T of a session, behind the stand-in.
- **Cost:** the scene, a 9 m floor disc and the 1024² shadow map (≈ 4 MB, ledger pool `ui`). No post-chain targets.

## 5. Bag

15 §3 owns the screen. This section adds:
- **Target picker.** Use or Give opens `party` in picker mode: the card column shows the item; each row's value is 15 §2.6's preview ("+450 HP", "Able", "Not able", "Knows it"); A applies; the HP gauge grows with the heal follower (τ 120 ms).
- **TM.** Teaching a member with 4 moves opens `learnMove` with the TM's move as NEW.
- **From the world.** I opens the Bag; Back returns to the world.

## 6. Pokédex

### 6.1 List

```
x→ 96                                     656 720                                        1440
 55  (book) POKÉDEX                ◇SPECIES◇  Types  (zaTabs, y 64)      [SEEN 42] [CAUGHT 17]
120  ▶█ No. 001 [◐] Psyduck             ◓ ◣   ┌ (◓) Psyduck ───────────────────── [WATER] ┐
178     No. 002 [◐] Golduck             ◓     │ [head-cam 280²]   Wary. It keeps its distance │
236     No. 003 [■] Mankey                    │                   and runs when it is hurt.   │
294     No. 004  ———                          │                   Groups of 2–4               │
 …      S rows 50u, pitch 58, 10 visible      │ Lives in   Wend Meadows · Day                 │
692  ▼                                        ├───────────────────────────────────────────────┤
                                              │ No. 054 · 19.6 kg · Caught 3 · First met R01   │
                                              └───────────────────────────────────────────────┘ 720
830                [⏎] Open  [R] Show: All  [T] Order: Regional                [Esc] Back ━━━━
```

- **Tabs** (`zaTabs`, y 64, centred on x 768, as Summary's): Species · Types (§6.3); Q / E or LB / RB switch (§12). The SEEN and CAUGHT pennants sit right-aligned at x 1440; the Order and Show values ride in the prompts.
- **Order** (T): `region.dex` (§15; `DEX.species.num` until it exists), National, Name. **Show** (R): All, Caught, Seen. Both kept in `save.ui.dex`.
- **Rows** (S, 50u at pitch 58): number `ZA.fB(17u)` at 70 %; a 40u portrait (HOME art when caught; a navy silhouette, `zaPortraitAs(im, ZA.darkA)`, when only seen; none when unseen); the name, or "———" at 35 %; `zaMiniBall` when caught. `zaCues` ▲▼ while it scrolls; the wheel scrolls 3 rows.
- **Card.** Strip: ball mark, name, a types chip ("WATER · FLYING"). Body: the head-cam (280², after 250 ms of focus; caught only, else the silhouette on `zaPastel`); the temperament from `species-ow` (08 §2.3) with its sentence (§15 `DEX_LINES`) and group size; up to 3 "Lives in" rows from `encounters.json`, visited maps only ("· Day", "· Night", "· Fishing"), else "Somewhere you haven't been yet." Footer: National No. · Weight (`weightkg`) · Caught · First met. Seen only: types, homes and "Catch one to learn more."

### 6.2 Entry

- **Layout.** The stage + list grid (96-856 | 888-1440), `zaTabs` Notes · Moves.
- **Stage**, x 96-856 × y 120-720, `R3D.showcase(id, …, { type, clip, yaw, zoom })` on §4.4's turntable (a species outside the party shows HOME art until `WarmQueue` has it warm): drag or right stick turns; wheel or right stick Y zooms 0.8-1.6×; R cycles the HOME clips `Idle`, `Roar`, `Attack_Physical`, `Attack_Special` (missing ones skipped), named in a `hudSlab` chip; T plays the cry (`AUDIO.cry(id)`); Z / X or LT / RT step to the previous or next caught entry.
- **Notes**, value rows: Types (`zaTypeChip`); Regional and National No.; Weight; Field size ("1.05 m", `Model.height`); Temperament and its sentence; Groups; Active (08 §2.3); Homes; the evolution line as 56u portrait chips with "Lv. 33", an item icon or "Friendship" (unseen links as `empty` tiles).
- **Moves.** `ADV_DEX.levelMoves` rows that pass `legalMoves()`: "Lv. 12", type disc, name, category disc, power, cooldown.
- **Seen only.** No model loads: the navy silhouette at 3× on `zaPastel`.

### 6.3 Types

Keepers test preparation (27 §2.3): a keeper sits at ×1.8-3.0 the expected party's power, and a super-effective STAB attacker doubles offence. Before this tab the game showed effectiveness only as battle words after a hit landed. The Types tab is the chart; the Steward and the ground ask point at it.

```
x→ 96  182                                       769   856 888                                1440
 55  (book) POKÉDEX                  Species  ◇TYPES◇                      [SEEN 42] [CAUGHT 17]
120       [ ][No][Fi][Wa][El][Gr][Ic][Fg] … 18 defending discs      ┌ (◆) WATER ─────────────────────────┐
151  [No]   ·   ·   ·   ·   ·   ·   ·  …  ½   0   ·   ·   ½   ·    │ ITS MOVES                           │
     [Fi]   ·   ½   ½   ·   2   2   ·  …                           │ Strong against   (Fi)(Gd)(Ro)       │
     [Wa]   ·   2   ½   ·   ½   ·   ·  …    ◀ focused row lit      │ Weak against     (Wa)(Gr)(Dr)       │
      …  18 attacking rows, 29u cells at 31u pitch                 │ No effect on     —                  │
707  [Fa]   …                                                      │ AGAINST IT                          │
                                                                   │ Weak to          (El)(Gr)           │
                                                                   │ Resists          (Fi)(Wa)(Ic)(St)   │
                                                                   │ Immune to        —                  │
                                                                   │ YOUR ANSWERS     [◐ Oddish] Grass   │
                                                                   ├─────────────────────────────────────┤
                                                                   │ Water → Fire · 2× · Super effective │
720                                                                └─────────────────────────────────────┘
754  ──────── Rows are move types; columns are the target's types. Two types multiply. ────────
830                                         [Q][E] Species                       [Esc] Back ━━━━
```

- **Data.** `DEX.typeChart` (`public/sim/dex.js`), the table `typeEff()` reads (`public/sim/battle.js` L279): 18 types, 51 cells at 2×, 61 at ½× and 8 at 0×; absent pairs are 1×. Order: `Object.keys(TYPE_COLOR)` (`public/ui/core.js`), Normal to Fairy. Nothing is copied, so the tab always matches the sim.
- **Lattice**, x 182-769 × y 120-707 (centred in 96-856): 19 × 19 at 31u pitch, 29u cells (r 4), 2u gaps. Row 0 and column 0 hold 22u `zaTypeBadge` discs: rows are the move's type, columns the target's.
- **Marks**, never colour alone (28 §7): 2× "2" and ½× "½" in `ZA.fB(18u)`, in the damage-number colours (super effective `#ffb36b`, not very effective `#b9cfe6`, VISUAL-PLAN §1.2), on `row`; 0× "0" in white at 45 % on `dis`; 1× `empty`, no mark.
- **Focus.** One cell: lit `litA → litB` under the 24u lime down cursor (the small-tile cursor, customiser §13.1). Its row and column take `rowHov` in place of `row` / `empty`, and their header discs gain a 2u white ring. Arrows, WASD, D-pad or left stick move it with `INPUT.menu`'s repeat; hover moves it; a tap selects. The card's type is the focused row's.
- **First focus.** If `quests.pinned()` is a `gym` quest, or the current map is a gym's town or zone whose badge isn't won: that gym's `GymDef.type` (05 §4), on its own row and column. Else `save.ui.dex.type`, else the lead's first type.
- **Card** (`zaInfoCard`, x 888-1440 × y 120-720). Strip: a 28u `zaTypeBadge` and the name in caps. Body: section labels (`ZA.fB(17u)`, 70 %) over rows of 26u discs (step 30u; "—" when empty):
  - ITS MOVES: Strong against (2×), Weak against (½×), No effect on (0×);
  - AGAINST IT: Weak to (takes 2×), Resists (½×), Immune to (0×);
  - YOUR ANSWERS: up to 6 party portraits (40u, `portrait(id)`) that know a damaging move doing 2× to this type, each with that move's 16u type disc; else "None in your team yet." at 70 %.
  - Footer: the focused cell in the battle's words (`public/sim/battle.js` L1269-1270): "Water → Fire · 2× · Super effective"; "Not very effective", "No effect", "Normal damage".
- **Before a keeper** (05 changes, §16):
  - The Ring Steward's second foyer box (05 §1.1) names the keeper's type and the gym's two `counters`: `gym.steward.types` "{keeper} fights with <k>{type}</k> Pokémon. <k>{c1}</k> and <k>{c2}</k> moves hit them hard. Your Pokédex's Types page shows the rest." When a counter doesn't do 2× to the gym's type but takes 0× from it (G01's Ghost), `gym.steward.types.wall` reads "<k>{c2}</k> Pokémon can't be touched by their <k>{type}</k> moves" for that half.
  - 05 §5's ground ask (13 §2.3) shows the keeper's `zaTypeChip(gym.type)`, 36u tall, 16u right of the speaker's name pennant on its band (y 560-596).

Proposed `GymDef.counters` (05 owns the values; `adv-check` requires each to do 2× to the gym's type in `DEX.typeChart`, or to take 0× from it when fewer than two types do 2×):

| Gym | Type | Counters | Why |
|---|---|---|---|
| G01 | Normal | Fighting, Ghost | Fighting is the only 2× type; Ghost takes 0× from Normal moves |
| G02 | Ghost | Dark, Ghost | Both 2×; Dark also resists Ghost |
| G03 | Grass | Fire, Flying | Both 2× and both resist Grass |
| G04 | Water | Electric, Grass | Both 2×; Grass also resists Water |
| G05 | Rock | Water, Grass | Both 2×, from early routes |
| G06 | Fire | Water, Rock | Both 2× and both resist Fire |
| G07 | Ice | Fire, Fighting | Both 2×; Fire also resists Ice |
| G08 | Ground | Water, Grass | Both 2×; Grass also resists Ground |

## 7. Region map

```
x→ 96                                          896 928                                   1440
 64                              ◇MAP◇  Tasks
120 ┌ region view 800 × 600, r 14 ───────────────┐  ┌ (pin) Wend Meadows ─────────── [ROUTE] ┐
    │ far-biome.png; unvisited maps at 35 %       │  │ Lv. 3–5 · Vale · Rain 20 %               │
    │ names on hudSlab pills (ZABody 18u)         │  │ Centre — · Mart — · Gym —                │
    │ ▲ you   ◆ objective   pins   ♥ Centres      │  │ Elders seen: Fold Bull                   │
    │ ⌖ pad cursor                                │  ├───────────────────────────────────────────┤
720 └─────────────────────────────────────────────┘  │ Distance 420 m · On foot 1:05 · Day 3     │
                                                     └───────────────────────────────────────────┘
754 ─────────────── Walk your First Ring at the Old Ring. ───────────────
830                    [⏎] Pin  [R] Find me  [T] Legend  [Z][X] Zoom             [Esc] Back ━━━━
```

- **Zoom.** Z1 shows all of Cirra (64 × 48 cells → 800 × 600u, 12.5u per 100 m); Z2 ×2.5; Z3 ×6 (0.75u per m), where visited zones' `map.png` draw over `far-biome.png` (03 §7), fetched when Z3 opens and kept in an LRU of 12 (≈ 1.4 MB).
- **Pan and zoom.** Left stick, WASD, arrows (600u/s at Z1, scaled) or mouse drag; zoom with the wheel, Z / X or LT / RT, about the cursor. A pad uses a fixed centre cursor (`ph-crosshair-simple`, 24u).
- **Labels.** Visited towns at Z1, routes and dungeons from Z2, in `ZA.fB(18u)` on `hudSlab` pills (small text sits on a slab, VISUAL-PLAN §2.2). Unvisited maps at 35 %, unnamed. Markers per §2.2.
- **Card**, x 928-1440, for the hovered map: kind chip, live level band, biome, weather odds (03 §1), Centre / Mart / gym (won ✓ in `cue`), elders seen, the objective if it is here. Footer: Distance (path metres over the link graph) · On foot (6.5 m/s, 03 assumption 2) · day and time.
- **Pins** (≤ 5, `save.ui.pins`; the 2D waypoint rule): A places one at the cursor or removes the one under it; F2 renames it (13 §2.4, ≤ 12 characters); R tracks it.
- **Tasks tab** (14 §6): rows grouped Tracked, Active, Available, Done (one collapsed count row); a glyph per kind (main `scroll`, claim `flag-pennant`, gym `medal`, rival `sword`, errand `list-checks`, post `star-four`); the map as value; mint NEW until focused (`ui.q.<id>`). Card: giver, stage text, map, rewards, and the primary bar TRACK THIS TASK (a lit TRACKING when tracked).
- **Fast travel** belongs to 17 (F7, §6.3, Q1): v1 has none ("nothing teleports"); 17's Warden relay is specced behind one flag, `FIELD.RELAY` (off until 01 Q4 is answered), with one `travel` op and 17's refusals. 16 adds no flag, op, verb, timing or refusal of its own. It draws only this screen's **relay mode** (`UiScreen.mode` `'travel'`), while `FIELD.RELAY` is true:
  - **Open.** The Warden post horn at a Centre (17 §6.3) opens `map` in relay mode, centred on you.
  - **Destinations.** Maps whose `seen.heal.<map>` flag is set (14's `heal` trigger). Other maps draw as in the normal mode and can't be chosen. On a destination the card's primary bar reads TRAVEL HERE.
  - **Refused** by 17 §6.3's rules (during a claim, a script or a League round): the bar is disabled and 17's reason shows in the coral line.
  - **Confirm** closes the map and runs 17's `travel` op, which owns the fade, the load and the arrival at `spawns.relay` (§14).
- **Post-game `fly`** (03 §3.3, 17 §6.2) stays free flight; a tracked pin is its target.

## 8. Trainer card and Ring Log

- **Card · Badges** (`zaTabs`). "Card" replaces 05 §5's "Profile" label, which already names the main menu's Profile screen (VISUAL-PLAN §2.6).
  - **Card**, on the Profile screen's grid (visual-menus §4): your card x 96-536 × y 120-720 (`youA → youB` at 0.9); a stage hole x 116-516 × y 140-552 holding the customiser avatar on `R3D.avatar(look, x, y, w, h, { clip })` (02 §14 item 13, customiser §10), on §4.4's turntable (the avatar is warmed at load), Z / X cycling idle, cheer, command, yes, throw; the name `ZA.fB(40u)` at y 600; the title `ZA.fBR(18u)` at y 640; 8 badge cells 22u at y 684 (05's `badges.webp`; `empty` until won).
  - Right, x 568-1440: 9 value rows at pitch 64: Name, Partner, Money, Pokédex, Play time, Started (Day 1 and the date), Fights won, Pokémon caught, Title. Title cycles the earned titles (Walker; Keeper of the Fire Ring, 04 PG3; Champion), stored in `save.ui.title`.
  - **Badges.** 05 §5's list + detail (8 `zaRow`s and a `zaInfoCard` with keeper, day, ground and rematch status).
- **Ring Log** (`zaTabs` Ring Words · Story):
  - **Ring Words.** 9 rows: a mint number pennant and the line in `ZA.fBR(20u)`; unread lines "Not yet read." at 45 %; line 9 shows its first half while `my.half`, the whole line after `my.full` (04 §1.2). Card: where it was read (D01 lintel n, D08b).
  - **Story.** Beats seen, newest first: an act chip and the `BeatDef.log` title; card: a 2-3 sentence recap (`log.<beat>` in `dialogue/en/common.json`), so a player back after a week knows where things stand (P5).

## 9. Boxes

```
x→ 96            424 456                                  1000 1032                       1440
 55  (archive) BOXES                                                          20 / 240 stored
120  PARTY             [Q] ◀  BOX 2 · Meadow   14 / 30  ▶ [E]    ┌ (◓) Mankey ─────── [LV. 11] ┐
176  ▶█[◐] Psyduck 12  ┌ 6 × 5 tiles, 84u, gap 8u ──────────┐    │ HOME art 160u               │
234    [◐] Mankey  11  │ [◐][◐][◐][  ][  ][  ]              │    │ Fighting · Adamant          │
540  [B1 12][B2 14]    │ …                                  │    │ Vital Spirit · no item      │
     box jump tiles    └────────────────────────────────────┘    ├─────────────────────────────┤
                        628                                      │ Met R02 · Day 2 · Lv. 7 · ◓ │
720                                                              └─────────────────────────────┘
830              [⏎] Pick up  [R] Sort  [T] Summary  [DEL] Release             [Esc] Back ━━━━
     read-only:  [⏎] Summary  [Q][E] Box                                        [Esc] Back ━━━━
```

- **Columns** 96-424 | 456-1000 | 1032-1440 (gutters 32, from the editor grid): the party as S rows (`advMonRow`) from y 176 and box-jump tiles (72 × 40u, 4 per row) from y 540; a box header (y 120-164) over a 6 × 5 grid (y 176-628); the card with HOME art (no 3D).
- **Modes** (11 P13, §7.1's one box rule):
  - **Writable** at a heal point, tested by `atHeal()` **new** exactly as 11 §7.1 defines it (inside a Centre or the `t02xc` Exchange, or within `PROG.BOX.healR` 12 m of a bothy's, Warden hut's or camp's `heal` spawn), and always from a Centre's Use the PC (§10). 22 §2.1's Link row reads the same `atHeal()`.
  - **Read-only** everywhere else, through a whole League round (no Centre or box past the gate, 05 §3.1), and in a read-only tab: browse, box switching and Summary (A on a tile, or T) only. Pick up, Sort, Release and Rename leave the prompts; a carry attempt (R, drag) plays `deny` and puts "Move Pokémon at a Centre or heal point." in the coral line. The description line reads the same, and a 16u `ph-lock-simple` sits before "20 / 240 stored".
- **Tiles.** 84u, r 8, `row` fill; 72u HOME art (`zaBallMark` while loading); an 18u `zaLvPill` at the foot; a 6u held-item dot. Focused: lit `litA → litB` and the 40u down cursor (`zaReg` / `zaNavCursor`; `uiNav`, `public/ui/online.js` L207, moves across party, grid and jump tiles).
- **Moving** (writable only). A picks up (12u lift in 120 ms; a 35 % ghost stays in the slot); A on another slot drops or swaps; Back returns a carried Pokémon. Drag and drop with the mouse. Q / E or the carets change box while carrying.
- **Actions.** Sort (R) cycles the box: National No. → Level → Type → Name → Caught day. Summary (T). Release (DEL), armed: "Release Mankey? It can't be brought back."; its item returns to the bag. Rename box (F2, ≤ 12 characters, `save.ui.boxNames`). All but Summary need a writable box.
- **Rules.** The last conscious party member stays; a full party refuses a withdraw ("Your party is full."). The one party ↔ box move away from a heal point is 10 §10's post-catch Swap into party on the result page (11 P13). Slice: 1 box of 30; v1: 8 (01 §6.2-6.3).

## 10. Centre, Mart, boards

- **Centre** (14 §5.5 `svc.heal`). The attendant's `ask` (13 §2.3): Rest your team · Use the PC · Not now. Under `FIELD.RELAY` only, the Warden post horn by the door (17 §6.3) is its own interactable and opens §7's relay mode; the attendant offers no travel.
  - **Rest** runs the 3.4 s machine on the counter shot. `advHealStrip` **new**: the party as 64u tiles centred on x 768, y 616-680, gap 12u; 4u HP lines at y 688 growing in the `heal` token, then settling to the HP ramp; status pennants fade; fainted tiles regain colour. `AUDIO.gen('recall')` at 0 s and `AUDIO.gen('heal')` at 3.0 s: diegetic sounds, not menu sounds (VISUAL-PLAN §1.8). Then `heal here`, the autosave glyph, the attendant's closing box.
  - **Use the PC** opens `box`, writable (§9). Heal points without a counter (bothies, camps) run the same strip with a 1.6 s rest.
- **Mart and stalls.** 15 §4.4's screen; opened from the clerk, Back returns to the world; §12's bindings.
- **Warden board** (08 §10.2, 04 §2.4), `zaTabs` Elders · Claims. Elders rows: name, map, a present chip ("Day", "Night", "Storm"); card: hint, bounty icon, status (Unseen, Seen, Beaten Day n, Caught), primary bar TRACK THIS ELDER. Claims rows: town, stakers, Staked or Cleared (`cl.*`).

## 11. Options, save, slots

### 11.1 Options

The Settings screen (visual-menus §6: list 96-656, `zaSetCard` 720-1440, section labels, row kinds), opened from the pause. The list scrolls (9 rows visible, `zaCues`); Q / E jump between sections; each row carries its own `desc` (VISUAL-PLAN §5 O12).

**Rows, values, defaults and stores: 28 §2-§3**, the options owner. 16 keeps no options table and no store of its own; 28 §3's migration never creates an `adv.opt`.
- **Sections** (28 §2, A2): the main menu's game-wide CONTROLS, CAMERA, AUDIO, DISPLAY and ACCESSIBILITY, then PLAY, TEXT and CHALLENGE, then INFO.
- **Stores** (28 A1, §3): game-wide rows in STORE `opts` (`OptsV2`); adventure comfort in STORE `adv.prefs` (`AdvPrefsV2`) and `adv.text` (`AdvTextV2`, 13 §3.6's key); outcome rules in `opt.*` save flags (21 D8); volumes in `vol`.
- **Slower gym hazards** is the comfort preference `adv.prefs.slowHazards` (21 §2.4, 28 §2), not a save flag.
- **Sprint, not run.** PLAY's first row reads **Sprint: Hold · Toggle** (`adv.prefs.sprint`): 06 C2's word, since run is the default gait and Shift holds the sprint. Its pair is Walk: Toggle · Hold, stored as `adv.prefs.walk`: 06 has no sneak mode (06 Q7). §16 asks 21 and 28 for both renames.
- **What 16's screens read:** minimap rotation `adv.prefs.minimap` (§2.2), objective marker `adv.prefs.marker` (§2.4), nickname prompt `adv.prefs.nickPrompt` (11 §6), catch meter `adv.prefs.catchMeter` (10 §9), and text speed, auto-advance and blips from `adv.text` (13 §3.4).

### 11.2 Save

- **List**, x 96-656: Export save file (02 §11's `.sav`: the player's own data) · Autosaves (3 rows, "Auto · 2 min ago", each an armed Restore) · Save and quit to title (armed) · the primary bar SAVE at y 640-720, the screen's one accent.
- **Card**, x 720-1440 × y 120-720: the 160 × 90 thumbnail at 4× (640 × 360 from x 760, y 196), name and place; footer Badges · Pokédex · Play time · Saved.
- **Saving** writes `${slot}:main` (02 §11), then the autosave glyph runs. Failure: the coral line "Couldn't save. Export a save file instead.", with Export focused.

### 11.3 Slots (title)

- **Cards.** On `zaBg('link')`: three Link Play art cards 422 × 528 at x 96, 540, 984, y 180 (visual-front §4): the save thumbnail as art, the lead's HOME art breaking out 40u, the trainer name in `ZA.fD(36u)`, sub-line "★3 · 4H 12M · WEND MEADOWS". An empty slot: unlit card, `ph-plus` 96u at 26 %, NEW JOURNEY.
- **Actions.** The news bar "Load a save file" at (1118, 115) imports a `.sav`. Prompts: [⏎] Continue / Start · [R] Copy to… · [DEL] Delete (armed: "Delete this adventure? It can't be undone.").
- **Loading** (02 `ui/loading.ts`): the chosen card stays; the description's hairlines fill as progress (VISUAL-PLAN Loading); `zaBusy` turns; a tip line underneath.

**New Journey.** One ordered flow, so players see and choose their trainer before the cold open (01 §1: "the trainer you designed"; P4). 04 S00, 21 §4.1, 27 §6.5 and 28 §2 point here (§16).

1. **Slot.** NEW JOURNEY on an empty card, or confirm on the main menu's ADVENTURE card with no slot (01 §7.1), which takes slot 0. With 3 full slots, 21 §4.1's armed Replace row picks one. Nothing is written yet.
2. **Your trainer** (`journey`, on `zaBg('list')`, the stage + list grid):

   ```
   x→ 96                                             856 888                                  1440
    55  (person) YOUR TRAINER
   120 ┌ stage 760 × 600, pastel, turntable ─────────┐   Name                              Sam
       │ SAM                                          │   Edit look                           ›
   256 │                                              │   JOURNEY RULES
   280 │             [customiser avatar]              │   Difficulty             ◂ Standard ▸
   344 │                                              │   Level cap                 ◂ Paced ▸
   408 │              ‹ Idle ›  (Z / X)               │   Walker's Oath               ◂ Off ▸
   640 │                                              │ ▶█ KEEP THIS LOOK ━━━━━━━━━━━━━━━━━━━━
   720 └──────────────────────────────────────────────┘
   754 ────────── Start as Sam, in the look shown. Both live in Profile and can change later. ──────────
   830                         [⏎] Keep   [Z][X] Pose                        [Esc] Back ━━━━
   ```

   - **Stage**, x 96-856 × y 120-720: `R3D.avatar(look, …, { clip, yaw })` of STORE `avatar3d` through `R3D.cleanLook()` (with no `avatar3d`, customiser §11's look from the `trainer3d` preset), on §4.4's turntable. Z / X or LT / RT cycle idle, cheer, command, yes, throw (as the Card, §8); drag or right stick turns. The name in `ZA.fB(40u)` at (124, 172). Until the avatar's first warm frame: `zaPastel` and the customiser bust (`zaBustSrc({ trainer: 'me' })`, 01 §7.1).
   - **Name** (a value `zaRow` at y 120): Profile's `profileName()`. A or F2 opens 13 §2.4's `name` entry in the row (inline keys; `zaKeyboardOpen` on a pad; `T.kbd()` on a phone; `[\w .'-]`, ≤ 12). Confirming writes STORE `playerName`, because Profile owns the name (01 §7.2, 21 §8). If the name is still the default `'You'`, the card opens with the entry active and KEEP THIS LOOK disabled ("Choose a name first.").
   - **Edit look ›** (y 184) opens the customiser as a child: `TrainerScene.back = AdventureScene; setScene(TrainerScene)`, the `back` field `TrainerScene` has today (`public/ui/za-theme.js` L2306, L2322; package M rebuilds it as the creator, customiser §13). `AdventureScene.exit()` only suspends (02 §3), so the overlay stack survives. Back returns here with focus on Edit look, and the stage shows whatever `avatar3d` now holds: USE THIS LOOK wrote it (customiser §13.1), and an unsaved draft is the customiser's own armed Back (§13.2). Description: "Opens the trainer creator. Your look is shared with Battle and Online." Before the customiser lands, the same row opens today's preset picker, which writes `trainer3d`.
   - **Journey rules** (section label at y 256; rows at y 280, 344, 408): 27 §6.5's three rows. Difficulty Standard · Gentle · Fierce (`opt.tierShift`; 28 §2 names the same flag Opponent skill). Level cap Paced · Free · Strict (`opt.levelCap`). Walker's Oath Off · On (`opt.oath`, chosen only here, 27 §6.4). Turning the Oath on arms the row: "One catch per map, and fainted Pokémon retire. It can't be turned on later."
   - **KEEP THIS LOOK** (`zaPrimaryBar`, x 888-1440 × y 640-720), the first focus, confirms the name, the look and the rules. Back returns to step 1.
3. **Comfort check** (`comfort`, 28 §2), on the first New Journey in this browser (`opts.seen` without `'advSetup'`): Text size, Text speed, Sound captions, Motion, Screen flashes and Colour assist. 28's Opponent skill row is left out, because step 2's Difficulty row already set `opt.tierShift`. START JOURNEY is the first focus; Back returns to step 2; confirming adds `'advSetup'` to `opts.seen`.
4. **Start.** `createJourney(slot, { name, look, rules: { tierShift, levelCap, oath } })` (21 §2.6, writing the rules as `opt.*` flags), then 02 §4's title → loading and 04 S00's cold open. The slot stays empty until S01's `save` op (21 §2.6), so an abandoned start costs nothing.

- **Inputs.** The default path is Enter ×3: the ADVENTURE card or an empty slot, KEEP THIS LOOK, START JOURNEY. It is Enter ×2 once this browser has seen the comfort check; a first-time Profile adds typing a name. Each Back undoes one step only.
- **Abandoning** (Back out of step 2, or the tab closed): nothing is created. A name or look saved meanwhile stays in Profile, which owns both.

## 12. Input parity

| Action | Keyboard + mouse | Pad | Touch (`zaC()`) |
|---|---|---|---|
| Move focus | arrows, WASD (`INPUT.menu`: 0.35 s, then 0.08 s repeat); hover | D-pad, left stick | tap |
| Confirm | Enter, Space, LMB | A | tap |
| Back | Esc, Backspace, RMB | B | Back pill |
| Close every menu | P | Start | — |
| Tab, pocket, box | Q / E, PageUp / PageDown, click | LB / RB | tap |
| Previous / next Pokémon or turntable pose; map zoom | Z / X; wheel on the map | LT / RT | pips |
| Arrange (move, pin, sort, filter) | R | X | long-press 0.5 s |
| View (summary, order, legend, cry) | T | Y | prompt pill |
| Release, toss | Delete (armed) | option row | option row |
| Rename | F2 | option row (`zaKeyboardOpen`) | field |
| Scroll | wheel, 3 rows | right stick, 1 row per 0.12 s | drag |
| 3D stage | drag turns, wheel zooms | right stick | drag |
| From the world | Esc or P pause; M map; I bag | Start pause; Back map | pause pill |

- Prompts: ≤ 4 clickable glyph + verb pairs, for the device in hand only, swapped within one frame (VISUAL-PLAN §2.7).
- Every open and close calls `focus.suppressHeld()` (02 §3), so a key or button held across it never confirms a row, hops, throws or sends out.
- **Pointer lock.** Closing to the world with Enter, Space, A or a click requests it inside that handler (user activation); closing with Esc leaves the cursor free with 06 §11's "Click to look".
- Action letters avoid WASD (`INPUT` folds W and S into up and down); `ZK` gains `key_r key_t key_z key_x key_m key_i key_p`.

## 13. Components: reuse vs new

| Need | Exists today (`public/ui/za-theme.js`) | Kit, once landed | New in `src/adventure/ui/kit.ts` |
|---|---|---|---|
| Chrome | `zaHeader` L215, `backButton` L350, `zaPrompts` L634, `zaDesc` L613, `zaBg` L265 | `zaTabs`, `zaMsgLine`, `zaScrim` | — |
| Lists | `drawMenu` L467, `zaRow` L574, `zaSlabPath` L558, `zaCursor` L547, `zaFit` L565, `zaPrimaryBar` L599 | `zaCues`; armed, toggle, meter rows | `advMonRow` |
| Cards | — | `zaInfoCard` (+ over 3D), `zaArtCard`, `zaSideSlab`, `zaSetCard` | `advSlotCard`, pause card bodies; the `journey` and `comfort` screens are kit rows, a stage and a primary bar only |
| Grids | `uiNav` (`online.js` L207) | `zaReg`, `zaNavCursor` | `advBoxGrid` |
| Pokémon parts | `zaTypeBadge` L99, `portraitTile` L414, `zaMiniBall` L422, `zaBallMark` L433 | `zaLvPill`, `zaStatusTag`, `zaStatBlock`, `zaMoveCard`, `zaMovePreview`, `zaTypeChip`, `zaPortraitAs`, `zaPastel` | `advHearts`, `advRibbonTile`, `advTypeChart` (§6.3: lattice, marks, cross highlight, card) |
| 3D | `R3D.showcase`, `R3D.headcam` (`src/r3d.ts`) | `R3D.showcase(…, o)`, `R3D.avatar` (§16) | `advStage`: input → yaw, zoom, clip; the stand-in until warm; the borrowed `View` (§4.4) |
| HUD | `zaClampScreen` L1100, `icon` L141 | `zaHpCol`, `zaHudText`, `zaLogPush`, `zaWorldPrompt` (06 §5) | `advMinimap`, `advBanner`, `advMarker`, `advPartyRow`, `advEngage` (§2.5), `advNotices`, `advTip`, `advSaving`, `advHealStrip` |
| Map | — | — | `advMapView`: raster, labels, icons, pins, cursor |
| Text, motion, sound | `zaWrap` L2033, `zaToast` L1761, `ZA.ease / eIn / eInOut / eBack / breathe` | `zaNum`, `zaVisit`, `zaExit`, `zaMenuGo`, `zaShutter`, `zaSfx` | — |

`src/adventure/ui/za.ts` (02) types each global and draws a guarded fallback with the same tokens until its kit part exists.

## 14. Transitions and motion

VISUAL-PLAN §1.7 and §2.5 hold throughout. Adventure specifics:

| Event | Leaving | Arriving | Sound | 3D |
|---|---|---|---|---|
| World → pause | HUD out 150 ms | scrim 160 ms; header x −16u → 0 in 220 ms; rows x −32u → 0 in 240 ms, 40 ms stagger; card x +32u in 280 ms from +60 ms; cursor at +360 ms | `tab`; music to 40 % in 200 ms | `za-hold` on (200 ms); 2 frames, then held |
| Pause → world | content ±16u, alpha → 0, 140 ms `eIn`; scrim 160 ms | HUD in 400 ms; marker for 6 s | `confirm` / `back` | `za-hold` off; world runs on the press |
| Pause → opaque screen | `zaMenuGo(st, fn, −1)`: x −32u, 160 ms | list ground 0 → 1 in 160 ms, then the full entrance | `confirm` | held until the ground is opaque; then `za-hold` off, no overworld draws |
| Opaque screen → pause | x +32u, 160 ms | 2 fresh overworld frames, ground 1 → 0 in 160 ms, the rows' Back entrance (x −24u, 180 ms) | `back` | `za-hold` on again |
| Tab | `zaMenuGo(∓1)` | underline slides 220 ms; diamond turns 90° | `tab` | — |
| Turntable model warm | — | the stand-in hides on the first 3D frame (3D cannot fade with `globalAlpha`) | — | turntable (§4.4) |
| Carry, drop | — | lift 12u, 120 ms `eBack(1.3)`; settle 90 ms; rows reflow τ 70 ms | `cycle`, `confirm` | — |
| Area banner | alpha → 0, 220 ms `eIn` | x −24u → 0 + alpha, 280 ms; sub-line +60 ms; NEW AREA pops 180 ms at +200 ms; holds 2.6 s (first visit) or 1.6 s | — | — |
| Notice | x → +32u, 220 ms (pushed: 120 ms) | x +32u → 0, 200 ms | §2.6 | — |
| Marker | fade 180 ms | scale 0.8 → 1, 180 ms `eBack(1.3)` | — | — |
| Engage chip | fade 150 ms | 06 §5's 120 ms fade; Target → Send out swaps text with the value cycle | — | — |
| Heal strip | y +8u, 140 ms | y +16u → 0, 200 ms; tiles pop 30 ms apart | `recall`, `heal` | live |
| New Journey step (§11.3) | `zaMenuGo(st, fn, −1)` | the full entrance; the stand-in until the avatar's first warm frame | `confirm` | turntable (avatar) |
| Edit look ↔ customiser | `zaMenuGo(−1)`, then `setScene(TrainerScene)` | on return, the Back entrance with focus on Edit look | `confirm` / `back` | the creator's stage, then the card's turntable |
| Relay (`FIELD.RELAY` only) | the map's opaque exit (`zaMenuGo`, x −32u, 160 ms) | 17 §6.3's `travel` op: its 0.6 s fade out, the load, its fade in | `confirm` | load under 17's fade |

Under `ZA.calm` every slide, lift and pop becomes a 120 ms fade, with no bob or shake.

## 15. Data

```ts
// src/adventure/ui/types.ts (new)
type UiId = 'pause' | 'party' | 'summary' | 'learnMove' | 'remember' | 'bag' | 'dex' | 'dexEntry' | 'map' | 'card'
  | 'ringlog' | 'box' | 'centre' | 'shop' | 'board' | 'options' | 'save' | 'slots' | 'journey' | 'comfort';
interface UiScreen extends Overlay {               // 02 §4: id, blocksWorld, pausesBattle, opaque, input, draw, enter, exit
  id: UiId; ground: 'held' | 'list' | 'link' | 'world'; three: 'none' | 'headcam' | 'stage';   // U9; 'stage' = §4.4's turntable
  from: UiId | 'world' | 'battle' | 'title';
  mode: 'normal' | 'readOnly' | 'picker' | 'travel';   // readOnly: battle-pause party, a box away from a heal point (§9); travel: map's relay mode (17 §6.3)
  st: { sel: number; off: number; tab: number; arm: number; focus?: string;
        leave?: { t0: number; fn: () => void; dir: -1 | 1 } | null;         // zaMenuGo
        carry?: { party: number } | { box: number; i: number } | null };   // party and box moves
}
interface PauseRow {
  id: 'party' | 'bag' | 'dex' | 'map' | 'ringlog' | 'card' | 'box' | 'options' | 'save';
  label: string; glyph: string; desc: string;
  value?(s: AdvSaveV1): string; off?(s: AdvSaveV1): string | null;         // off: the reason, shown as the description
  card(F: ReturnType<typeof zaFrame>, s: AdvSaveV1): void;
}
interface Notice {
  kind: 'item' | 'money' | 'mon' | 'level' | 'quest' | 'fail'; key: string; n: number; text: string;   // key merges ('item:potion')
  icon: { item?: string; species?: string; glyph?: string; pennant?: 'NEW TASK' | 'UPDATED' | 'DONE' };
  t0: number; life: number; out: number;                                   // performance.now() ms
}
type Track = 'quest' | `pin:${number}` | `elder:${string}`;

// AdvSaveV1.ui (01 §7.3): optional, so no migration
interface AdvUiSave {
  visited: string[];                                                       // MapDef ids in first-visit order
  pins: { id: number; x: number; z: number; label: string }[];            // region metres, ≤ 5
  track: Track; title: string; boxNames: string[];                        // ≤ 8 names of ≤ 12 characters
  dex: { order: 'regional' | 'national' | 'name'; show: 'all' | 'caught' | 'seen'; tab?: 'species' | 'types'; type?: string };
  last: { pause: number; party: number; box: number; dex: string; zoom: 1 | 2 | 3 };
  sends?: number;                                                          // fights begun by `send`, counted to UI.ENGAGE_TEACH (§2.5)
}
// AdvMon, optional: rib?: string[] (ribbon ids) · wins?: number (fights won while in the party)

// Options: 16 has no store. Rows read STORE 'opts' (OptsV2), 'adv.prefs' (AdvPrefsV2: sprint, walk, minimap, marker,
// nickPrompt, catchMeter, slowHazards, …), 'adv.text' (AdvTextV2) and opt.* save flags: 28 §2-§3, 21 §2.4. No 'adv.opt'.

// src/adventure/ui/menus/journey.ts: §11.3's steps 1-3 build this; nothing is saved before 04 S01's `save` op
interface JourneyDraft {
  slot: SlotId; name: string; look: Look;                                  // Look: customiser §8.2, via R3D.cleanLook()
  rules: { tierShift: -1 | 0 | 1; levelCap: 'paced' | 'free' | 'strict'; oath: boolean };   // 27 §6.5; opt.* at createJourney()
}
// GymDef (05 §4) gains counters: [string, string] (§6.3). The Types tab reads DEX.typeChart in Object.keys(TYPE_COLOR) order.

// src/adventure/tune.ts (no fast-travel numbers: 17's FIELD.RELAY owns the relay)
export const UI = { PINS: 5, MAP_LRU: 12, HEADCAM_DWELL_MS: 250, NOTICES: 3, BANNER_GAP_S: 20, MARKER_BRIEF_S: 6,
  MARKER_NEAR_M: 40, MINIMAP_R_M: 60, MINIMAP_HZ: 30, ENGAGE_TEACH: 3, TURNTABLE_SHADOW: 1024 };

// src/data/adventure/ribbons.json (new, ≈ 2 KB), awarded by src/adventure/party/ribbons.ts (new) from 02's bus
interface RibbonDef {
  id: string; name: string; glyph: string; desc: string;                   // desc ≤ 96 characters
  on: { ev: 'flag' | 'badge' | 'hof' | 'catch' | 'friend' | 'wins'; key?: string; n?: number }; who: 'party' | 'self';
}
// src/data/adventure/region.json (03 §7) gains dex: string[], built by tools/adv-dex-order.mjs (new): first appearance
// along 03 §3.2's path in encounters.json, then story and gym teams, each evolution line together.
// adv-check: every spawnable species exactly once; 150-200 in v1.
const DEX_LINES = {                                                        // src/adventure/ui/menus/dex.ts; 08's temperaments
  passive: 'Calm. It lets walkers pass and only fights back.',
  skittish: 'Wary. It keeps its distance and runs when it is hurt.',
  aggressive: 'Bold. It charges anything that comes close.',
  territorial: 'It guards its patch: one warning, then it attacks.',
} as const;
```

**Ribbons** (15 of the 16 tiles; one stays free for post-game):
- First Ring (`seal-check`): party members when `rv.n` reaches 1 (04 S06).
- Walker's Partner (`paw-print`): the Pokémon received at 04 S04.
- Flail Mark … Glaze Mark (8, the badge glyphs): party members when that badge is won (05 §2.1).
- Vantage (`trophy`): the Hall of Fame party (`save.hof`). Fire Ring (`flame`): party members at 04 PG3.
- Elder (`crown-simple`): a caught elder (08 §10). Old Friend (`heart`): friendship 255 (11 §5). Hundred Rings (`medal`): `wins` reaches 100.

## 16. Changes to existing code

| File or design | Change |
|---|---|
| `public/ui/za-theme.js` | A banner section `// ==== ADVENTURE UI (docs/adventure/16) ====` before K2's SEAMS: the `ZK` additions (§12), `ZI.preload` of the glyphs below, `Object.assign(ZA_DESC, …)` only for keys no other screen uses (VISUAL-PLAN §2.6; pause rows carry `desc`). Headers pass their glyph (`zaHeader(t, undefined, 'archive')`), so `ZA_HEAD`'s `/box/` → `users-three` rule stays for Team Builder |
| K1 follow-up | `zaTabs(…, { compact: true })`: inactive tabs as glyphs only (15's 8 pockets need it too) |
| H follow-ups | `zaMatchPanel` adds `ZA.hudTop \|\| 0` to its y; `zaTimer` returns when `B.adv`; the log row painter becomes `zaLogRow(row, x0, y, w, k)` so `advNotices` shares it |
| `tools/src/icons-src/build-icons.mjs` | Bold: `backpack book-open-text map-trifold map-pin scroll identification-card archive sliders-horizontal floppy-disk storefront coins list-checks flag-pennant star-four lock-simple crosshair-simple paw-print seal-check sun moon cloud cloud-rain cloud-lightning cloud-fog snowflake wind thermometer-hot gender-male gender-female warning-circle info heart person`. Fill (VISUAL-PLAN §1.9's step): `navigation-arrow map-pin heart`. All in `@phosphor-icons/core`; no download |
| `src/battle/stage.ts` | `new Stage(R, o?: { view?: View; rig?: 'studio' \| 'kit' })`. With `view`, the constructor builds no `R.view()`: each render is `view.retarget(scene, cam)` then `render()`, and `release()` restores the previous binding. `rig: 'kit'` builds `kit.lights()`'s rig at §4.4's values (shadow map `UI.TURNTABLE_SHADOW`) and a linear `Fog(…, 200, 400)`. `showcase(id, x, y, w, h, o?: { type?: string; yaw?: number; zoom?: number; clip?: string })`: `yaw` replaces the sine sway until 4 s without input, `zoom` scales `dist`, `clip` goes to `m.anim.play()`; it uses a pinned copy when one exists, returns false until the species is warm, and disposes a replaced copy that isn't pinned (today's L102 only detaches it). `avatar(look, x, y, w, h, { clip, yaw })` (02 §14 item 13, customiser §10). Battle mode keeps today's own-`View` constructor |
| `src/r3d.ts` | Pass-throughs `showcase(…, o)`, `avatar(…)`, `stageRelease()`. While `R3D.adventure` is open, `st()` returns the adventure's `Stage`, built in `createAdventure()` with the overworld `View` and `rig: 'kit'` (§4.4), so the creator opened from §11.3 uses it too |
| `src/engine/warm.ts` (02, 23 §5.2) | `warmScene()` adds one shot of the turntable scene with the avatar and the party's pinned showcase copies |
| `src/game/globals.d.ts` | Declare `zaHeader`, `zaDesc`, `zaPrompts`, `zaPrimaryBar`, `drawMenu`, `backButton`, `zaBg`, `uiNav`, `portrait`, `portraitTile`, `zaMiniBall`, `zaBallMark`, `savedTeams`, `saveTeams`, `profileName`, `TrainerScene` (with `back`), `TYPE_COLOR`, `DEX.typeChart` and `AUDIO.cry / gen`, on top of 02 §14 item 1 and 13's list |
| 02 §4 (design) | `+ menu`: world tick off and the frame held while the top screen's ground is `held`; no overworld render under opaque screens; overlays `journey`, `comfort`. No `travel` transition: 17 §6.3's `travel` op is the only one |
| 01 §7.3, 03 §7, 04 §5, 07 W4, 14 §5.2 (designs) | `AdvSaveV1.ui`, `AdvMon.rib`, `AdvMon.wins` (optional); `RegionDef.dex`; `BeatDef.log`; the `map.png` contract and `ZoneDefV1.mapScale`; `overlay` accepts `ringlog`, `board`, `centre` |
| 04 S00, 21 §2.6 and §4.1, 27 §6.5, 28 §2 (designs) | Each points to §11.3's New Journey flow. 04 S00 starts after its step 3; S00's "an empty name opens Profile" and 21 §4.1's "Profile opens first" become step 2's Name row. 27 §6.5's Journey rules card is step 2's lower half. 28 §2's comfort check is step 3, without its Opponent skill row. `createJourney(slot, { name, look, rules })` writes `opt.tierShift`, `opt.levelCap` and `opt.oath` |
| 05 §1.1, §4, §5 (designs) | `GymDef.counters: [string, string]` (§6.3's table; `adv-check` validates it against `DEX.typeChart`); the Steward's second foyer box speaks `gym.steward.types` (§6.3); the ground ask shows the keeper's `zaTypeChip` |
| 08 §8.1 (design) | Its send-out prompt and refusal reasons are drawn as §2.5's engage chip, not as a `zaPrompts` pair |
| 17 §6.3 (design) | The relay's destination picker is §7's relay mode of `map`; 16 adds no flag, op, verb or refusal (U8) |
| 21 §2.4, 28 §2-§3 (designs) | `adv.prefs.sneak` becomes `adv.prefs.walk` (06 has no sneak mode, 06 Q7; 28 already labels the row Walk). 28 §2's PLAY row "Run: Hold · Toggle" becomes "Sprint: Hold · Toggle" (06 C2). 16 keeps no options store (§11.1) |
| 23 §8.1, §13 (designs) | No `Stage` post chain while the adventure runs; the turntable's 1024² shadow map (≈ 4 MB) joins pool `ui`; `View.retarget` also serves the menu turntable (§4.4) |
| `public/ui/{core,ui,online,render,touch}.js`, `public/sim/*` | None |

## 17. Edge cases

- **Resize or DPR change while held:** re-render 2 frames, then hold (visual-endcaps §3d.3); the minimap canvas rebuilds.
- **Device switch mid-screen:** glyphs swap in one frame; a pad gets the cursor on the focused item.
- **Hidden tab with a menu open:** nothing ticks; menus keep their state and never trigger an autosave.
- **Objective in a zone that isn't resident:** the marker aims at the next link cell (bundled in `region.json`) until the target's `zone.json`, and so its spot, is loaded.
- **Exclusive zone** (D01 under R02): the minimap shows only the cave; the region map highlights D01 as "Underground".
- **Long text:** 12-character nicknames and long map names are ellipsized by width (`zaFit`); the banner title is capped at 700u.
- **Party and every box full:** throws are refused (10 §10), plus one `sys`-style notice per map, "Your boxes are full."
- **Release** keeps the species in `dex.caught`. A carried Pokémon goes back to its slot before the box closes.
- **No model, a failed load, or a species that never warms:** the turntable keeps the 2D stand-in; the doll fallback never shows in the dex.
- **Read-only tab:** Save rows disabled, boxes read-only (§9), shops "Look only" (15 §4), the READ ONLY pennant.
- **Box mode** is decided when the box opens (`atHeal()`); the screen blocks the world, so it can't change while open, and every later open tests again.
- **Relay failures** (`FIELD.RELAY` only): 17 §6.3's `travel` op owns the recovery; the map draws nothing of its own.
- **Engage chip at a crowd:** only engage.ts's pick gets a chip; a pile-on count shows on 08 §8.4's tag once locked, never on the chip.
- **New Journey abandoned mid-creator:** Back from the creator returns to step 2 (the customiser's armed Back guards an unsaved draft); Back from step 2 returns to the slots with nothing created.
- **Compact (`zaC()`):** minimap r 48 px at (58, 58), no banner sub-line, 32 px party tiles; menus show the list alone and open the card as a second step. The Types lattice uses a 17 px pitch (19 × 17 = 323 px square).
- **Ultrawide:** the HUD hugs the real edges (`zaHU`); menus letterbox in the frame.

## Assumptions

1. K1.1, K2, E, M, B and H land before the adventure UI; until then `za.ts` draws guarded fallbacks (13 assumption 3).
2. 07 accepts §2.2's `map.png` contract and the `mapScale` field.
3. 02's `R3D.avatar()` and the customiser's `buildAvatar()` exist (02 assumption 3).
4. 23 §13's `View.retarget(scene, camera)` lands, and the adventure's `View` exists from `createAdventure()` (02 §5.3's session lifetime), so the turntable can borrow it at the title too. The turntable and the overworld never render in one frame (U3, U4; perf-audit P17).
5. No section yet defines `region.dex`; §15 does.
6. 15's Bag and Shop screens and its R / T mapping stand.
7. `m.anim.play()` (`src/engine/anim/AnimationController.ts`) accepts the HOME clip names `Idle`, `Roar`, `Attack_Physical`, `Attack_Special`.
8. three shares pipelines between scenes whose lights and fog have the same kinds and counts (02 §1, §5.4); a light's colour, intensity and shadow-map size are uniforms or targets, not pipeline keys.
9. Package M's creator keeps today's `TrainerScene.back` (za-theme.js L2306, L2322), so it can return to `AdventureScene`.
10. `DEX.typeChart` (`public/sim/dex.js`) stays the sim's only chart: 18 types, 51 cells at 2×, 61 at ½×, 8 at 0× (read 2026-12-24).

## Open questions

1. **Fast travel:** moved to 17 (F7, §6.3, Q1; 01 Q4), which owns it. 16 only draws the map's relay mode (§7).
2. **Pause backdrop:** the frozen, blurred frame (U3), or 02's live world dimmed at 30 fps?
3. **Boxes:** closed. Pause → Boxes opens anywhere and is writable only at a heal point (11 P13, §7.1); 10 §10's post-catch Swap into party is the one exception (§3, §9).
4. **Defaults:** Objective marker Briefly (recommended), Always or Off? Minimap turning with the camera (Z-A) or north up?
5. **Key conflicts:** closed by 28 §4.1. In the world C is walk and in a fight the item wheel; the ball is R / LT; Left Ctrl is rejected, because Ctrl + W closes the tab.
6. **Ribbons:** keep the 15 original ribbons, or leave them out of v1?
7. **Dex data:** show weight and field size, or hide physical data?
8. **Map habitats:** should map cards list the wild species already seen in each area?
9. **Engage chip:** retire its Target form after 3 sends (here), or keep it for good?
10. **Steward's counters:** name two counter types (here), or only the keeper's type and leave the rest to the Types tab?
