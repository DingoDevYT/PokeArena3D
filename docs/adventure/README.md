# Adventure mode: entry point to the spec

Index, summary and plan for `docs/adventure/`, written 2026-12-24 over sections 01-29 (drafted 2026-12-23 and 2026-12-24 against `main` at 0c8b6836). `30-roadmap.md` holds the task-level plan this README summarises. Nothing in the spec is built yet.
- "02 §6.1" cites section 02, subsection 6.1; "02 A4" cites decision A4 of section 02. Decision letters repeat across sections, so an id is always written with its section (§10.2).
- Ids introduced here: acceptance criteria `AC1`-`AC10`, risks `RK1`-`RK10`, user decisions `UD-01` to `UD-19`, prerequisites in other lanes `EXT-01` to `EXT-14`, tasks `M0-01` … `M3-11`.

**Binding stance.** Cirra is an original region with an original story, cast, places and music, played with this game's real-time combat. No mainline town, route, layout, story beat, named character or soundtrack; no Let's Go field-map rips (`../PokeSolo/assets/{field-glb,LGPE-FieldMaps,LGPE-BattleMaps}`, `public/world/maps/*.glb`) and no arena theme that loads them (`victory`, `plant`, `tower`). Species come from `src/data/roster.json`. Checks enforce it: the `origin` pass scans every string and id against `tools/adv/banned-names.txt` (04 §7 rule 6), one identity-donor list keeps named characters' faces off NPCs (04 S13, 12 N15), the arena scan refuses any theme that calls `buildLgpe()` (03 §8 rule 13), and every audio file needs a provenance row (20 §1).

## 1. Executive summary

**What it is.** You explore Cirra, an original region of 6.4 × 4.8 km (a ring of hills round a lake basin, the hub town inside the ring, six towns outside it), as the trainer you built in the customiser, with your lead Pokémon at your heel. Wild Pokémon are visible actors with temperaments; there are no step encounters. Trainers spot you along a visible 14 m sight cone. Every fight is the existing real-time battle (`public/sim/battle.js`: `startBattle` / `updateBattle`, `TUNE.DMG_SCALE` 0.5, all rules unchanged), fought where it starts. A 60 × 44 m box is cut from the zone around the two fighters, so there is no scene change and no loading screen. Gyms and the League use authored arenas behind at most 0.8 s of black. The story is original: the Stakehold uses an old charter clause to win "ring claims" over shared works; the Wardens, your grandmother Edda and your rival Juno are original characters. Eight gyms in any order after the first, a League, a post-game.

**How it plugs in.** `src/adventure/` is a dynamic-import TypeScript chunk that registers one classic-shaped scene, `AdventureScene`, before `BOOT()` (02 A1, A10). `core.js frame()` stays the only loop, no generated file gets a hand edit, and Battle and Online players download nothing new.
- Fights reuse `Battle3D` through a field `BattleStage` and adopt the overworld bodies (02 §5.1, 09 B4).
- The sim changes only through four named patches, inert unless the arena is a field box (09 B2, 08 §12).
- The 2D adventure's owner-approved rules (EXP, catch odds, follower moods, temperaments, the `.sav` seal) are imported as classic scripts (02 A9).
- Zones are vector JSON authored in an in-browser editor and baked in CI into tiled grids and instanced props (07 W1-W4). At most 3 are resident.
- Saves live in IndexedDB with CRC-32, double buffering, an autosave ring and `.sav` export (21 D1-D4).

**Tiers and budgets.**

| Tier | Content | Adventure bytes | Exit gate (29 §13.1) |
|---|---|---|---|
| Vertical slice | Brambleford (T01), Wend Meadows (R01), Shepherd's Spur (R02), the two-floor Ringbarrow (D01), gym 1 (G01). New game to badge 1 in 60-90 min | ≤ 40 MB (estimates 20-31) | G2 |
| Region v1 | T01-T08, the League (L01), Driftholm (I01), R01-R14, S01-S02, D01-D08 and D10; 8 gyms in any order; Link trades and friendly battles | ≤ 150 MB in all (estimates 103-120) | G4 |
| Post-game | R15, S03, D06c, D08b, D09; the Corn Exchange; legendary encounters; riding and free flight; Walk together | ≤ 210 MB in all | G5, per feature |

The site is about 626 MB deployed today (the "~720 MB" figure predates the 2026-12-22 model slimming, 25 §7.3). The planning cap is 920 MB; CI warns above 920 MB and fails above 950 MB (23 F15). Frame target: 60 fps (p95 ≤ 16.7 ms) at 1920 × 1080 render pixels on a GTX 1660 Super / RTX 3050-class GPU. A fight starts with a stall of at most 100 ms at p95 over 50 starts; Continue reaches control in ≤ 15 s warm, ≤ 45 s cold (01 §6.6).

**Plan.** M0, the tech spike (≈ 48 agent-days), proves the load-bearing ideas on one greybox route, `r01`: shared materials with per-object values, the cut box with `window.ADVB`, adopted bodies with no pop, baked zone streaming and saves. M1, the vertical slice, is ≈ 264 agent-days; M2, Region v1, ≈ 389, about 45 % of it eight content packs (one per gym); M3, the post-game, ≈ 98. That is ≈ 800 agent-days, plus ≈ 48 in other lanes' packages the adventure waits on (perf-audit P3, P6, P11; VISUAL-PLAN K2, K1.1, H; AU1; customiser Phase 0 and `mergeAvatar()`). The slice release (G2) is the go/no-go point for v1.

**Top risks** (§7): per-object toon values on shared node materials (RK1); prerequisites queued late in other lanes (RK2); the 1 GB site cap and a git history already at 825 MB (RK3); the open-world frame budget (RK4); animation quality (RK5); IP exposure in a public repository (RK6).

**What we need from you** (§8): 19 choices. Those that block M0 and M1 are UD-01 (region), UD-02 (story and cast), UD-03 (starter), UD-05 (music source), UD-06 (downloads), UD-16 (CI gating) and UD-17 (lane order).

## 2. Contents

| § | Section | Covers | Decision ids |
|---|---|---|---|
| 01 | [Vision, pillars and scope](01-vision-scope.md) | Player fantasy, core loop, pillars P1-P5, the three scope tiers, budgets, the main-menu ADVENTURE card, success criteria | P1-P5 (pillars) |
| 02 | [Runtime architecture](02-architecture.md) | Frame chain, `AdventureScene`, state machine, `BattleStage` reuse, `SimFrame` coordinates, the field box and `ADVB`, fixed tick, bus, registries, streaming, edits to existing files in dependency order | A1-A12; X1-X19 (supersessions) |
| 03 | [Original region and world map](03-region.md) | Cirra's geography, maps and ids, level caps, recommended path, gates and reachability, places, biomes, set pieces SP1-SP3, `region.json` | G1-G8 |
| 04 | [Story and characters](04-story-characters.md) | The Stakehold, the Ring Words, the cast, acts and beats, rival schedule, town claims, the slice script S00-S14, the TIP chain, `story.json` | S1-S13 |
| 05 | [Gyms, leaders and the League](05-gyms-league.md) | Gym anatomy (course, hazards, keeper's and walker's grounds), the eight keepers and teams, League courts, the door budget, `gyms.json` | K1-K10 |
| 06 | [Overworld controller and camera](06-overworld-controller-camera.md) | Input map, gaits, the 2.5D collision solver, hops and ledges, interaction, explore, room and talk cameras, `AvatarAnimator` | C1-C11 |
| 07 | [World building and map pipeline](07-world-building-pipeline.md) | Zone source format, the zone editor, the bake (PA3G grid, PA3P props), `ZoneDefV1`, terrain LOD and splat, water, foliage, seams and doors, lighting rig, file-size caps | W1-W14 |
| 08 | [Wild Pokémon and encounters](08-wild-encounters.md) | Spawn tables for all tiers, spawner, behaviour, awareness, engagement, shinies, elders, draw-call caps for wild bodies | W1-W10 |
| 09 | [Battle integration](09-battle-integration.md) | In-place fights against the arena path, triggers, `FieldBattle.begin/end`, adoption without the pop, pile-ons, item wheel, fleeing, `SideScripts`, results, blackout, the sim patches | B1-B12 |
| 10 | [Catching in real-time combat](10-catching.md) | Quick, stance, assisted and sneak throws, hit detection, catch odds, the capture hold, ball dodging, procedural balls, catch UI | C1-C12 |
| 11 | [Pokémon progression](11-progression.md) | EXP and growth, stats, learnsets, relearner, 64 TMs, evolution, friendship, party and box rules, the `build-adv-dex` pipeline | P1-P14 |
| 12 | [Trainers and NPCs](12-trainers-npcs.md) | NPC entities and schedules, sight and walk-up, classes and team generation, rematches, crowds, NPC bodies from customiser presets and `mergeAvatar()` | N1-N15 |
| 13 | [Dialogue and cutscenes](13-dialogue-cutscenes.md) | Dialogue overlay, text engine, voice blips, string tables, `CutCam` shots, skipping, the complete S06 script | C1-C10 |
| 14 | [Event scripting, flags and quests](14-event-scripting-flags.md) | The JSONC op-list VM, segments and commit points, flags and virtual keys, triggers, quests derived from flags, validation by simulation | E1-E10 |
| 15 | [Items, bag, shops and economy](15-items-economy.md) | Item catalogue, items in real-time fights, the wheel, the bag, shops per town, the money curve, icons | E1-E14 |
| 16 | [Menus and HUD](16-menus-ui.md) | Screen map, overworld HUD, pause, party and summary, bag, Pokédex, region map, trainer card, boxes, options and saves, the New Journey flow, kit reuse | U1-U16 |
| 17 | [Field abilities, gates and puzzles](17-field-abilities-gates.md) | No HMs: bike, surf, fishing, climbing, shears, pick, lantern, kite; the timing meter; puzzles; bike lanes; Centre travel; post-game flight | F1-F13 |
| 18 | [Following partner and riding](18-partner-following-riding.md) | The follower, `FIELD_GAIT`, catch-up, idles and reactions, mounts, seats and the rider | F1-F16 |
| 19 | [Time of day, weather and ambient life](19-world-sim-time-weather.md) | Game clock and blocks, the daylight evaluator, weather slots, hooks into spawns and people, Rest, ambient critters, a cost table | T1-T11 |
| 20 | [Audio](20-audio.md) | Sources and provenance, the music stack and jingles, procedural ambience, footsteps and foley, the spatial mix, `AdvAudio` on AU1 | U1-U10 |
| 21 | [Save system and data model](21-save-data-model.md) | The `AdvSaveV1` schema, IndexedDB records, CRC, double buffering, Web Lock takeover, autosave, migrations, the `.sav` file | D1-D13 |
| 22 | [Online and social](22-online-social.md) | Link (trades, friendly battles, gifts, gift codes) on Online's PeerJS stack, Walk together (≤ 4 players), trust and privacy | L1-L13 |
| 23 | [Performance and streaming](23-performance-streaming.md) | Tiers, frame, GPU and draw budgets, the streaming scheduler, warm-up, LOD, the memory ledger, loading screens, site-size and history gates, the squash | F1-F16 |
| 24 | [Asset bill of materials](24-asset-plan.md) | The asset ledger; status, source, effort and bytes per asset; kits, music, SFX; optional rips; the slice production order | B1-B11 |
| 25 | [Tooling and content pipeline](25-tooling-pipeline.md) | Generators, PokeAPI import, the `adv-check` runner and passes, asset optimisation, debug console, CI jobs, size and privacy gates | T1-T12 |
| 26 | [Side quests and post-game](26-quests-side-content.md) | Quest framework, 30 quests, collectibles, Pokédex rewards, the Corn Exchange, legendary encounters, daily activities, feats | Q1-Q12 |
| 27 | [Difficulty and balance](27-difficulty-balance.md) | The one level-curve table, skill against levels, CPU tiers, team rating, EXP pace, presets, level cap, the Walker's Oath, balance tools | DB1-DB13 |
| 28 | [Accessibility and options](28-accessibility-options.md) | Every option and its store, remapping, toggles, aim assist, text, colour, motion and flashes, captions, the CHALLENGE rows | A1-A11 |
| 29 | [Testing and QA](29-testing-qa.md) | Test layers, the headless harness, the playthrough bot, content checks, visual regression, performance gates, save tests, manual gates G0-G5, triage | Q1-Q13 |
| 30 | [Roadmap and task breakdown](30-roadmap.md) | Milestones M0-M3; every task with its section, deliverable, files, dependencies, done-when and effort | tasks `M0-01` … |

**Related documents** outside this folder:

| Document | What the adventure takes from it |
|---|---|
| `docs/customiser/` (README, architecture, animation, local-assets) | The player's body (`Look`, `buildAvatar()`, clips), NPC presets, `mergeAvatar()`. Phase 0 gates the slice |
| `docs/ui/VISUAL-PLAN.md` | The Legends Z-A kit (tokens and packages K1.1, K2, H, E, F, M) that every adventure screen draws with; no new tokens |
| `docs/improve/PLAN.md` | The lane packages the adventure waits on: LD, G1, PF1, PF2, AU1, AU2 (lane 3D); K2, K1.1, H, E, F.P1, M (lane UI) |
| `docs/improve/perf-audit.md` | P2, P3, P5, P6, P11, P12: slice prerequisites (01 §6.2) |
| `docs/improve/bug-audit.md`, `audio-audit.md` | Severity scale and the other-modes regression checklist (29 §13.2 item 11, §14); the audio defects AU1 fixes before 20 builds on it |

## 3. Reading the spec

- **Shape.** Sections open with a decisions table (01 with a summary first, 02 with its "Superseded by" table) and end with "Changes to existing code and to other sections", "Edge cases", "Assumptions" and "Open questions". **new** marks names that do not exist yet. Line numbers are at 0c8b6836 (02 uses the working tree of 2026-12-24). † marks numbers computed for the spec (05, 11, 27).
- **Ownership.** Each topic has one owner, named in its section's header or ownership line: 09 owns the field-fight glue, 10 catching, 11 levels and evolution, 27 CPU tiers and the level curve, 28 bindings and the only options list, 21 the save schema, 23 budgets and the one gate table, 07 the one zone schema (`ZoneDefV1`). Where two sections disagree, the owner wins; §9 lists the disagreements still open.
- **Amendments.** 02 is the base contract; its "Superseded by" table (X1-X19) records amendments from later sections. Every section's changes table lists edits it asks of others. Until M0-01 applies them, the requesting section is authoritative on that point.
- **Numbers.** Adventure numbers live in `src/adventure/tune.ts` (`MOVE`, `CAM`, `BT`, `CATCH`, `FIELD`, `BOX`, `UI`) or in `src/data/adventure/*.json`, never in the sim's `TUNE` (01 P1). Sizes are decimal MB (01 §6.6). World units are metres; the sim uses px, 40 px = 1 m; a grid cell is 0.5 m (20 px).
- **Status words** in 24: HAVE, DISK, CC0, OWN, CODE, BAKE, ASK. Effort marks S ≤ ½ day, M 1-2 days, L more.

## 4. System diagram

### 4.1 Runtime modules and data flow

```mermaid
flowchart TB
  subgraph CLASSIC["Classic scripts loaded by index.html (unchanged or generated)"]
    CORE["core.js frame(): INPUT.poll, resolveHot, PRE_UPDATE, SCENE.update, SCENE.draw"]
    SIM["public/sim/battle.js: B, startBattle, updateBattle, TUNE"]
    ZA["public/ui/za-theme.js: za kit, drawHUD, MenuScene ADVENTURE card"]
    RULES["public/adv/*.js: ADVP, ADVF, ADV_TEMPER, ADV_DEX v2, ADVS"]
    ONL["public/sim/netsync.js and public/ui/online.js: PeerJS, NETSYNC"]
  end

  subgraph BRIDGE["Bridge (src/)"]
    MAIN["main.ts: registers AdventureScene before BOOT"]
    R3D["r3d.ts: PRE_UPDATE chain, R3D.adventure"]
    INP["game/input.ts and binds.ts: lock claims, syncLock, actions"]
  end

  subgraph ADV["src/adventure/ (dynamic chunk)"]
    SCN["scene.ts and fsm.ts: modes, overlay stack"]
    LOOP["core/loop.ts: FixedLoop 60 Hz, ordered systems"]
    BUS["core/bus.ts: AdvEvent queue, flushed per tick"]
    WORLD["world/: zone, grid, tiles, props, residency, spawner, awareness, sight, hazards, puzzles, weather"]
    ACT["actors/: player and modes, avatar-anim, follower, wild, npc, mount"]
    SCR["script/, story/, side/: VM, flags, triggers, quests"]
    FB["battle/: engage, cutBox, ADVB, FieldBattle, SideScripts, rewards, arena"]
    CAT["catch/, progress/, items/, difficulty.ts"]
    CAM["camera/: director, explore, room, cut, blend"]
    UI["ui/: za.ts facade, hud, dialogue, menus, loading"]
    AUD["audio/: AdvAudio, music, amb, foley, voice"]
    SAVE["core/save/: SaveStore"]
    ASSET["core/: assets, sched, mem, tier"]
    NET["net/: Link, trade, duel, gift, walk"]
  end

  subgraph ENGINE["3D and audio engine (src/)"]
    B3D["battle/battle3d.ts: Battle3D on a BattleStage, field or arena"]
    REN["engine/renderer.ts and warm.ts: one renderer, one View, InkPass"]
    MOD["engine/models.ts and toon.ts: spawnModel, one material set per species"]
    AVA["avatar/: buildAvatar, mergeAvatar"]
    AE["audio/ (AU1): context, buses, music decks"]
  end

  subgraph DATA["Data"]
    BUN["src/data/adventure/*.json, bundled"]
    PUB["public/adventure/: zones, kits, scripts, dialogue, music"]
    IDB[("IndexedDB pokearena3d-adv")]
    LS[("STORE: adv.index, opts, adv.prefs, binds")]
  end

  subgraph BUILD["Build and checks (node, CI)"]
    SRC["content/adventure/: zone sources, kit manifests"]
    BAKE["tools/adv-bake.mjs"]
    CHK["tools/adv-check.mjs, adv-play.mjs, adv-battle-check.mjs, sim-check.mjs"]
    IMP["tools/import-adv.mjs, build-adv-dex.mjs, sim-adventure.mjs"]
  end

  CORE -- "PRE_UPDATE(dt)" --> R3D
  INP --> R3D
  R3D -- "adventure.preUpdate: explore rig, intent" --> CAM
  MAIN --> SCN
  CORE -- "SCENE.update and SCENE.draw" --> SCN
  SCN --> LOOP
  LOOP --> WORLD
  LOOP --> ACT
  LOOP --> SCR
  LOOP --> FB
  WORLD -- "zone, encounter, hour" --> BUS
  ACT -- "talk, spotted, bumped" --> BUS
  FB -- "battle:start, ko, end" --> BUS
  BUS --> SCR
  BUS --> SAVE
  BUS --> AUD
  BUS --> UI
  FB -- "cfg: field arena, weather, teams, tier" --> SIM
  SIM -. "window.ADVB: clamp, shotHit, los" .-> FB
  SIM -- "B, read every frame" --> B3D
  FB -- "attach: stage, adopted bodies" --> B3D
  FB --> CAT
  CAT -- "catchA, shakeB, expGain" --> RULES
  B3D --> REN
  WORLD -- "tiles, props, light uniforms" --> REN
  CAM --> REN
  ACT --> MOD
  ACT --> AVA
  SCN --> ASSET
  WORLD --> ASSET
  ASSET -- "fetch by lane: critical, near, prefetch" --> PUB
  ASSET --> MOD
  UI -- "za globals only" --> ZA
  AUD --> AE
  NET --> ONL
  SAVE --> IDB
  SAVE -- "slot summaries" --> LS
  SAVE -- ".sav seal" --> RULES
  SCR --> BUN
  WORLD --> BUN
  SRC --> BAKE --> PUB
  IMP --> RULES
  IMP -- "ADVENTURE_PATCHES" --> SIM
  CHK -. "runs the pure modules headless" .-> ADV
```

- **Frame** (02 §3). `core.js frame()` → `PRE_UPDATE` in `src/r3d.ts`: `pollLook()` once, `focus.mask()`, `battle.preUpdate`, `adventure.preUpdate`, then `Input.syncLock()`, the only caller of the pointer-lock API. Then `SCENE.update`: the FSM, the fixed 60 Hz tick and a bus flush. Then `SCENE.draw`: interpolate, render the one `View`, draw the overlays.
- **Sim bridge** (02 §6, 09 §2, §10.1). `FieldBattle` builds `cfg`: the box from `cutBox`, the sim weather, the party in order, the CPU side with `tierFor()`. It calls `startBattle`, then `updateBattle` each frame. The sim calls `window.ADVB` for walls, deep water and line of sight over the box's cell mask. `battle/watch.ts` turns changes in `B` into bus events.
- **Presentation** (02 A6, A12, X2). One renderer, one `View`, one camera. Field fights render inside the overworld scene; gym fights borrow the overworld post chain. Each species has one material set, with flash, fade and eyes as per-object values, so adopting a body builds nothing.
- **State** (14 E3, E5; 21 §3.3). Flags are the only story state. Saves are written only at commit points, on a tick boundary.
- **Build** (07 W3, 23 §11.5). Zone sources are baked in CI and never committed. Kits, music and other binaries from tools with private inputs are committed only at milestones.

### 4.2 One field fight

```mermaid
sequenceDiagram
  participant P as Player input
  participant E as battle/engage.ts
  participant F as FieldBattle
  participant X as cutBox and ADVB
  participant S as battle.js (sim)
  participant V as Battle3D, field stage
  participant C as CameraBlend
  P->>E: Tab targets (25 m, 35 degrees), left click sends out (18 m)
  E->>F: begin(cfg) with kind, trigger, target, noFlee
  F->>X: cutBox(grid, partner, target) gives a FieldArena in 2 ms or less
  F->>S: startBattle(cfg), copy party HP and status, B.countdown = 0.6, B.adv = field
  F->>V: attach(stage field, adopt, warm false): same bodies, no pop, no new material
  F->>C: blend explore rig to TPS camera over 0.6 s
  loop every frame
    F->>S: updateBattle(dt)
    S->>X: ADVB.clamp, shotHit, los over mask cells 1 and 2
    V-->>P: overworld scene plus the battle HUD
  end
  S-->>F: B.over (win after 0.3 s, loss after 1.2 s), or flee, or caught
  F->>F: end() gives a BattleOutcome, rewards.apply(), autosave
  F->>V: releaseBodies(): the lead returns as follower
```

## 5. Vertical slice

### 5.1 Scope

| Item | Slice | Source |
|---|---|---|
| Zones | `t01` 256 × 192 m, `r01` 384 × 576 m, `r02` 704 × 512 m, `d01a` 256 × 192 m, `d01b` 256 × 256 m, `g01` (128 m box: barn 48 × 32 m with a 3 m loft, paddock 64 × 64 m). Two loops, no dead ends | 01 §6.2, 03 §3.4, §4 |
| Story | Beats S00-S14: cold open, the mill loft, the Kingpost gatehouse (starter, tutorial), the Old Ring rite with rival fight 1 and the Stakehold sighting, the barrow, the Lintel Hall, the Threshing Barn, Kingpost opens | 04 §4 |
| Fights | Tutorial `tut_meowth`; rival `juno_1`; boss `d01_onix` (Lv 12, catchable); 8 route trainers (R01 3, R02 3, D01 2); 3 gym trainers and keeper Hob Garrow (ace Lv 14) | 04 §3.4, 12 §3.6, 05 K5 |
| Species | 31 catchable (32 with the Onix); every table ≥ 86 % Grade A | 08 §4.1, §4.4 |
| People | 15 NPC roles from 26 presets (8 named) | 04 §4.4, 12 §5.5 |
| Items | 12 pickups and 5 berry bushes; T01 Mart and mill stall; TM01-08 | 15 §8, 11 §10 |
| Systems | New Journey; follower; spawner with temperaments, group sizes, 8 time blocks and pile-ons; fights in place with fleeing; aimed catching with Assisted throws; EXP, levels, moves, level evolutions; party of 6 and 1 box of 30; bag, money, Mart; Centre healing and blackout; sight trainers; 3 save slots, autosave, `.sav`; pause menu set, dialogue, minimap; day and night (24-minute day) and weather | 01 §6.2 |
| Audio | 7 loops and the 6 s `stakehold` sting as CC0 stand-ins under their final ids; synthesized ambience beds; CC0 one-shots | 20 §10, 24 B7 |
| Bytes | ≤ 40 MB; per-line caps music 12 MB and kits 13 MB; a zone ≤ 6 MB with the kits it loads first | 01 §6.6, 24 §14 |
| Time | New game to badge 1: 62 min on the critical lane, 88 min full (at 6.5 m/s; about 65 / 91 at the 4.5 m/s default run, UD-18) | 04 §4.1, 03 assumption 2 |

### 5.2 Prerequisites

| Prerequisite (01 §6.2) | Owner | Gates | Roadmap id |
|---|---|---|---|
| perf-audit P3: one node graph for every copy of a character (per-object toon values) | `docs/improve/PLAN.md` PF2 | AC2, AC3 | EXT-04 |
| perf-audit P6 (body data offline) and P11 (shared textures) | PF2 | AC2, AC3 | EXT-04 |
| perf-audit P2, P5, P12: sky after the opaques, parallel loads, cached prop packs | LD | AC1, AC3 | EXT-02 |
| VISUAL-PLAN K2 (seams, `zaSfx`, `ZA_CTL`, `OPTS`, carved `zaChooseNext` and pause) and K1.1 (components) | lane UI | AC1, AC4, AC5 | EXT-05, EXT-06 |
| VISUAL-PLAN H: the HUD package (`zaHudCard`, `zaParty`, `zaLogPush`) | lane UI | AC1, AC2 | EXT-07 |
| AU1: one `AudioContext`, buses, limiter, `music.ts` | lane 3D | AC1 | EXT-11 |
| Customiser Phase 0 steps 0.2-0.4: rig, part builder, clips, runtime | `docs/customiser/README.md` | AC1, AC8 | EXT-12 |
| `mergeAvatar()`, pulled into the slice from customiser Phase 2 | 12 N1, §5.5 | AC3 | EXT-14 |
| 07's zone editor and bake | this spec | AC2, AC6, AC7 | M0-07, M1-05 |

Slice content work (zones, scripts, trainers, spawn tables) starts after P3, P6, K1.1 and the Phase 0 rig land (01 §6.2). M0 doesn't wait for them, except M0-11's fight-start gate, which needs P3.

### 5.3 Acceptance criteria

AC1-AC9 are 01 §10's slice criteria in order; AC10 adds 29's gate requirements. 29 §13.3 names the evidence for each.

| # | Criterion | Measured by |
|---|---|---|
| AC1 | Two testers new to the build play new game → badge 1 in 60-90 min, one pad-only and one keyboard-and-mouse-only, with no softlock; each beat S00-S13 fires once | `?playtest` timing logs against 04 §4.1 (29 §13.4) |
| AC2 | Wild and route fights start in place, with no scene change or loading screen. Start stall ≤ 100 ms at p95 over 50 starts across `send`, `contact`, `ambush` and `sight`; `builds.total` unchanged from `FieldBattle.begin()` to GO; no-pop asserts hold | `?perf&bench=slice`; `adv-battle-check` check 5 (09 §11) |
| AC3 | Median ≥ 55 fps at 1536 × 864 in the overworld and in fights; `autoScale` never under 0.8 for more than 5 s in a 20-minute run; frame p95 ≤ 16.7 ms on the high tier; draws ≤ 350 on routes and in towns, ≤ 250 in caves, ≤ 450 in field fights; main thread ≤ 11.3 / 12.3 ms | The bench, 3 runs on the reference PC (23 §3, 29 §11) |
| AC4 | Save → reload restores party, box, bag, flags and position exactly; `.sav` round-trips and a tampered file is refused; a body ≤ 256 KB; Continue ≤ 15 s warm, ≤ 45 s cold | `adv-check` save pass, items 1-12 (21 §11); bench start |
| AC5 | `sim-check`, `terrain-check` and `balance-check` pass with `ADVENTURE_PATCHES`; `TUNE.DMG_SCALE` is 0.5; the `TUNE` snapshot and damage fingerprint are unchanged; Battle vs CPU, Online and Team Builder pass bug-audit's regression checklist | CI; `tools/test/` (29 Q11); 29 §13.2 item 11 |
| AC6 | `tools/adv-tier-check.mjs slice` passes: counts, Grade A ≥ 70 % per table, story counts, byte caps | CI (`adv-check --pass tier`) |
| AC7 | The adventure adds ≤ 40 MB; the site stays ≤ 920 MB; no file over 50 MB | The size gate in the `build` job (23 §11.4) |
| AC8 | Avatar and NPC clips pass the customiser's clipping check: no arm through the body in idle, walk, run, throw, command, cheer | `tools/arm-clip-check.mjs` |
| AC9 | No mainline place, character or music: the `origin` pass is green, every audio file has an `audio-src.json` row, no reachable arena calls `buildLgpe()`, and a signed review checklist finds nothing | `adv-check` origin, audio and world passes; 29 §13.2 item 9 |
| AC10 | CI (L0-L4) and the nightly are green; `adv-play slice --seed 1` reaches badge 1; VR baselines approved; 29 §13.2's 12-item checklist passed; no Critical or High bug open | 29 §2, §13.1 (G1, G2), §14 |

### 5.4 Levers if the slice runs long

No acceptance criterion depends on these; each can move to v1:
- Ambient life (19 §6: motes, birds, fish) and NPC weather routines: all of M1-11, 6.5 agent-days.
- Crowds beyond the fixed slice NPCs (12 §4): about 2 of M1-26's days.
- Captions, colour assist and narration (28 §7, §9): about 3 of M1-36's.
- The Pokédex Types tab and ribbons (16 §6.3): about 1.5 of M1-31's.
- VR suites beyond `zones` and `ui` (29 §10): about 2 of M1-44's.

Together about 15 agent-days. The editor, the bot, saves and the performance work are not levers: AC1-AC10 rest on them.

## 6. Milestone roadmap

### 6.1 Milestones

| Milestone | Goal | Exit gates (29 §13.1) | Adventure agent-days | Starts when |
|---|---|---|---|---|
| M0 Tech spike | One greybox route (`r01`) streams; a stand-in body walks; a wild fight starts in place on a cut box with adopted bodies and 0 node builds; a save round-trips; CI runs | G0 Walkable | ≈ 48 | Now. The fight gate needs EXT-04 (P3) |
| M1 Vertical slice | 01 §6.2 complete; AC1-AC10 hold | G1 content-complete, then G2 slice release | ≈ 264 | G0; each task's EXT rows |
| M2 Region v1 | 03's v1 map, story acts 2-5, 8 gyms in any order, the League, Link (built last) | G3 per gym pack (×7), then G4 v1 release | ≈ 389 | G2; UD-15 (the squash) |
| M3 Post-game | 01 §6.4, feature by feature | G5 per feature | ≈ 98 | G4 |

**Effort.** One agent-day (ad) is a focused day of an implementing agent, including its own tests and checks. Owner time (listening, approvals, playtests) and composing music are not counted. Packages in other lanes are converted from their S / M / L marks at 0.5 / 1.5 / 4 ad, 24 §13's rule. Estimates are rough: ±30 % per task, and M2's content packs carry the widest range.

### 6.2 Prerequisites in other lanes

| Id | Package | Gives the adventure | ad | Needed by |
|---|---|---|---|---|
| EXT-01 | PLAN G1 (with perf-audit P0) | The `?perf` node-build counter and spans; the juice ring `B.jx` | 4 | M0-17, M1-35, M2-10 |
| EXT-02 | PLAN LD: perf-audit P2, P5, P12 | Sky after the opaques; parallel load chains; cached prop packs | 3 | M0-08, M1-02, M1-06 |
| EXT-03 | PLAN PF1 | PF2's precondition in PLAN's order | 1.5 | EXT-04 |
| EXT-04 | PLAN PF2 items 2, 3, 7, 8: perf-audit P3, P6, P11, P4 | Per-object toon values, one material set per species, `releaseSpecies()`, `tools/body-meta.mjs`, shared textures, baked arena masks | 4 | M0-11, M1-16, M1-20 |
| EXT-05 | VISUAL-PLAN K2 | Seams, `zaSfx`, `ZA_CTL`, `OPTS`, `zaSetOpt`, the `INPUT.poll` hook chain, carved `zaChooseNext` and `zaPause` | 1.5 | M1-25, M1-29, M1-36 |
| EXT-06 | VISUAL-PLAN K1.1 | `zaMenuGo`, `zaRow` kinds, `zaPennant`, `zaTabs`, `zaInfoCard`, `zaArtCard`, `zaShutter`, `zaBust` | 4 | M1-04, M1-25, M1-29..32 |
| EXT-07 | VISUAL-PLAN H.P0-P1 | `zaHudCard`, `zaParty`, `zaLogPush` | 3 | M1-30 |
| EXT-08 | VISUAL-PLAN E.P0-P1 | The pause's frozen, blurred frame; results | 3 | M1-31 |
| EXT-09 | VISUAL-PLAN F.P1 | The Link Play `MenuScene` that the ADVENTURE card extends | 1.5 | M1-29 |
| EXT-10 | VISUAL-PLAN M.P1-P4 (M.P3) | Settings and Controls screens: row kinds, `zaSetCard` | 4 | M1-36 |
| EXT-11 | PLAN AU1 (items 1-6) and AU2's director | `src/audio/` engine, buses, decks, ducks | 4.5 | M1-33 |
| EXT-12 | Customiser Phase 0, steps 0.2-0.4 | Rig, part builder and validator, stopgap clips, `ArmFix`, runtime | 4.5 | M1-13, M1-26 |
| EXT-13 | Customiser Phase 0 steps 0.5-0.7, Phase 1 | Turntable and battle integration, the creator screen, STORE `avatar3d`, base body and dye | 7.5 | M1-26, M1-32 |
| EXT-14 | Customiser Phase 2 subset: `mergeAvatar()` | Two primitives per person, built in a worker | 1.5 | M1-26 |

Most of these are already in their own plans; they are listed because the adventure waits on them. Together ≈ 48 ad. P3 sits in PF2, the 11th of lane 3D's 12 packages, after G1, LD and PF1: UD-17 asks whether it may move up.

### 6.3 Work items

**M0, tech spike** (≈ 48 ad; exit G0)

| Id | Work item | Sections | ad | Depends on |
|---|---|---|---|---|
| M0-01 | Reconcile the cross-section conflicts of §9 | 01, 03, 09-11, 16, 17, 21, 23, 25-29 | 1 | UD-04, UD-14 (rows may stay pending) |
| M0-02 | Pointer-lock claims and the `PRE_UPDATE` chain | 02 §3, §14 items 2, 12, 14 | 1.5 | — |
| M0-03 | `SimFrame` coordinates; no module-level origin | 02 §5.2, §14 items 3-4, 9, 13 | 2.5 | M0-02 |
| M0-04 | Renderer seams (`View.dispose`, `retarget`, `gpuIdle`) and `warm.ts` | 02 §5.4, 23 §13 | 2 | — |
| M0-05 | Adventure shell: stub, FSM, fixed loop, bus, registry, dev console | 02 §2-§4, §7-§8, §13 | 3 | M0-02 |
| M0-06 | 2D rules import and ADV_DEX v2 | 02 §14 item 17, 11 §9 | 3 | UD-06 |
| M0-07 | Bake core (PA3G, PA3P, `ZoneDefV1`) and the `r01` greybox source | 07 §1-§2, §8, §13; 03 §7 | 5 | M0-05 |
| M0-08 | Zone runtime: tiles and LOD, splat, prop blocks, light rig | 07 §4-§5, §10-§11 | 5 | M0-07, EXT-02 |
| M0-09 | Controller and explore camera | 06 §2-§4, §6, §10 | 4 | M0-08 |
| M0-10 | `cutBox`, `ADVB`, three sim patches | 02 §6.1, 09 §10.1 | 3 | M0-07 |
| M0-11 | Field stage, adoption, minimal `FieldBattle` | 02 §5.1, §6.2; 09 §2.2, §10.2 | 5 | M0-03, M0-04, M0-09, M0-10, EXT-04 |
| M0-12 | One wild group and a heel follower | 08, 18 (subsets) | 2 | M0-11 |
| M0-13 | Minimal `SaveStore` | 21 §3, §9 | 2 | M0-05 |
| M0-14 | CI skeleton: `adv-check` runner, privacy scan, size gate | 25 §4.1, §7; 23 §11.4 | 3 | UD-16, M0-07 |
| M0-15 | Test harness and the `TUNE` fingerprint | 29 §3-§4 | 2 | M0-10 |
| M0-16 | Reversed-depth decision | 07 W14, Q10 | 1.5 | M0-08 |
| M0-17 | Bench on `r01`; gate G0 | 23 §12, 29 §13.1 | 2 | M0-08..16, EXT-01 |

**M1, vertical slice** (≈ 264 ad; exits G1 and G2)

| Ids | Work items | Sections | ad | Depends on |
|---|---|---|---|---|
| M1-01..04 | Runtime: FSM and overlays; streaming and memory; tiers and frame cap; loading screen | 02, 23 | 14 | G0, EXT-02, EXT-04 |
| M1-05..12 | World: zone editor; kit pipeline; water, cover and fades; doors and rooms; clock and daylight; weather; ambient life; region data and far view | 03, 06, 07, 19 | 37 | M0-07..09 |
| M1-13..14 | Avatar in the world; follower | 06, 18 | 11 | EXT-12, M0-12 |
| M1-15..16 | Spawner, wild AI and awareness; wild body cost | 08 | 12 | M0-12, EXT-04 |
| M1-17..20 | Engage and transitions; during the fight; after the fight; the G01 arena path | 05, 09, 11 | 18 | M0-11 |
| M1-21 | Catching | 10 | 7 | M1-18, UD-09 |
| M1-22..23 | Progression; items, Mart and money | 11, 15 | 10 | M0-06 |
| M1-24..27 | Script VM and quests; dialogue and cutscenes; NPCs and trainers; the slice story S00-S14 | 04, 12, 13, 14 | 32 | EXT-05, EXT-06, EXT-12..14, UD-02, UD-03 |
| M1-28 | Gym G01, the Threshing Barn | 05 | 6 | M1-20, M1-24, M1-26 |
| M1-29..32 | UI facade and the ADVENTURE card; overworld HUD; menus; New Journey | 01, 16 | 19 | EXT-05..10, EXT-13 |
| M1-33 | Adventure audio | 20 | 8 | EXT-11, UD-05 |
| M1-34 | Saves, complete | 21 | 6 | M0-13, UD-11 |
| M1-35..36 | Difficulty and pace; bindings, captions and options | 27, 28 | 12 | UD-10, EXT-05, EXT-10 |
| M1-37..41 | Slice assets; zones `t01`, `r01`, `r02` with the Old Ring, `d01a` and `d01b` | 03, 04, 24 | 39 | M1-05, M1-06, UD-05, UD-06 |
| M1-42..46 | Checks wired; playthrough bot; visual regression; nightly; bench and soak | 23, 25, 29 | 20 | M0-14, M0-15 |
| M1-47..49 | Gate G1; playtests and fixes; gate G2 with the milestone commit | 01 §10, 29 §13 | 13 | all of M1, UD-18 |

**M2, Region v1** (≈ 389 ad; exits G3 ×7 and G4)

| Ids | Work items | Sections | ad | Depends on |
|---|---|---|---|---|
| M2-01 | The repository squash | 23 §11.5 | 1 | G2, UD-15 |
| M2-02..04 | Movement modes (bike, surf, fishing, climbing, gliding); gates, darkness, puzzles, bike lanes; Centre travel and map pins | 16, 17, 18 | 18 | M1-13, M1-14, UD-08 |
| M2-05..08 | Encounters, progression, items and trainers at v1 scale | 08, 11, 12, 15 | 22 | M1-15, M1-22, M1-23, M1-26, UD-04 |
| M2-09..10 | Story acts 2-5; side content | 04, 14, 26 | 32 | packs, UD-02 |
| M2-11 | The League: four courts, rounds, Elite Four, Champion, Hall of Fame | 05 | 10 | M1-20, UD-04 |
| M2-12..13 | Time and weather v1 rows; dynamic music | 19, 20 | 7 | M1-09..11, M1-33 |
| M2-14 | v1 assets: town, dungeon and gym kits, loops, jingles, SFX | 24 | 70 | UD-05, UD-06 |
| M2-15 | Link: sessions, trades, friendly battles, gifts, codes | 22 | 12 | M1-34, UD-13 |
| M2-16..18 | Performance, QA and balance at v1 scale | 23, 27, 29 | 20 | M1-02, M1-43 |
| M2-19..26 | Content packs 1-8: Lanternfair, Hollowbough, Gullwharf and the sea, Cairnfell, Forgewater, Rimewell, Kilnridge and Brazier Peak, the Vantage Ascent | 03, 04, 05, 08, 12 | 176.5 | M2-14 (kits), M2-02..03, UD-19 |
| M2-27 | Gate G4: v1 release | 01 §10, 29 §13.3 | 20 | all of M2 |

**M3, post-game** (≈ 98 ad; exit G5 per feature)

| Ids | Work items | Sections | ad | Depends on |
|---|---|---|---|---|
| M3-01 | Post-game places: R15, S03, D06c, D08b, D09 | 03, 08 | 14.5 | G4 |
| M3-02 | The Lanternfair Corn Exchange (`t02xc`) | 26 §6.2 | 10 | G4 |
| M3-03..04 | Legendary encounters and beats PG1-PG5; rematches and Battle vs CPU unlocks | 04, 05, 08, 26 | 10 | M3-01, UD-13, UD-14 |
| M3-05..06 | Riding; free flight | 17, 18 | 22 | M2-02 |
| M3-07 | Post-game quests and collectibles | 26 | 8 | M3-01 |
| M3-08 | Walk together (≤ 4 players) | 22 §6 | 18 | M2-15, UD-13 |
| M3-09..10 | Mega Stone rewards; post-game assets and audio | 01, 20, 24 | 7 | M3-01 |
| M3-11 | Gate G5 per feature | 29 §13.1 | 8 | all of M3 |

### 6.4 Critical path

```mermaid
flowchart LR
  subgraph LANES["Other lanes"]
    G1P["EXT-01 G1"] --> PF1["EXT-03 PF1"] --> PF2["EXT-04 PF2: P3, P6, P11"]
    K2["EXT-05 K2"] --> K11["EXT-06 K1.1"]
    CU0["EXT-12 customiser Phase 0"] --> MRG["EXT-14 mergeAvatar"]
    AU1["EXT-11 AU1"]
  end
  BAKE["M0-07 bake"] --> ZONE["M0-08 zone runtime"] --> CTRL["M0-09 controller"] --> FIGHT["M0-11 fight in place"]
  BOX["M0-10 cutBox, ADVB, patches"] --> FIGHT
  PF2 --> FIGHT
  FIGHT --> G0{{"G0 walkable"}}
  G0 --> CORE["M1-15..21 wild, battle, catching"]
  ZONE --> ED["M1-05 editor"] --> ZN["M1-38..41 slice zones"]
  CU0 --> AV["M1-13 avatar"] --> NPC["M1-26 NPCs"]
  MRG --> NPC
  K11 --> UI["M1-29..32 UI"]
  VM["M1-24 VM"] --> DLG["M1-25 dialogue"] --> STORY["M1-27 story"]
  NPC --> STORY
  ZN --> STORY
  CORE --> GYM["M1-28 G01"]
  AU1 --> AUD["M1-33 audio"]
  STORY --> GA{{"G1 content complete"}}
  GYM --> GA
  UI --> GA
  AUD --> GA
  GA --> PT["M1-48 playtests"] --> GB{{"G2 slice release"}}
  GB --> SQ["M2-01 squash"]
  GB --> PACKS["M2-19..26 packs, G3 per gym"]
  PACKS --> LNK["M2-15 Link, built last"]
  PACKS --> GC{{"G4 v1 release"}}
  LNK --> GC
  GC --> POST["M3, G5 per feature"]
```

The longest chain runs through the other lanes: G1 → PF1 → PF2 (P3) → M0-11. Without UD-17, M0 can finish everything else first and wait on P3 for its last gate.

## 7. Top 10 risks

| Id | Risk | Evidence | Mitigation | Watch | Tasks |
|---|---|---|---|---|---|
| RK1 | Per-object values on shared node materials (three r187 `uniform().onObjectUpdate()`) need new pipelines or fail, so each body copy builds its own nodes | ~45 node builds and ~100 ms per body at first draw today (`warmBodies()` comment, battle3d.ts L149-151); fight start, NPC crowds and herds all rest on A12 (02 A12, 09 B9, 12 N1) | Land P3 first and run 09 assumption 3's pipeline-count test (6 copies of one species add no pipeline) before any other field-fight work. Fallback: owned twins built ≥ 300 ms apart as actors come within 40 m, never at fight start. Species compile when they become spawnable (WarmQueue) | `?perf` node builds between `begin()` and GO; pipeline count | EXT-04, M0-11, M0-17 |
| RK2 | Prerequisites sit late in other lanes' queues | P3, P6, P11 are in PF2, 11th of lane 3D's 12 packages; K1.1 (L) waits on K2; the customiser runtime waits on S2.P0; slice content can't start before P3, P6, K1.1 and the Phase 0 rig (01 §6.2) | UD-17 reorders. Meanwhile `src/adventure/ui/za.ts` draws guarded fallbacks with the same tokens (13 assumption 3), M0 uses a capsule stand-in body, and the slice audio uses CC0 stand-ins | Dates the EXT rows land against M0-17 | EXT-01..14 |
| RK3 | The 1 GB site cap and repository history | 626 MB deployed, cap 920; history 825 MB on disk, ≈ 985 MB by v1 without a squash; GLB, WebP and Ogg barely delta (23 §11.5) | Zones baked in CI and never committed; binaries from private inputs committed only at milestones (`tools/src/stage/`, `npm run adv:promote`); size gates per tier; one owner-approved squash after the slice (UD-15); 24 §15's levers (drop the furniture kit, coarser far tiles, Opus) | Size and history gates (warn 920, fail 950) | M0-14, M1-49, M2-01 |
| RK4 | The open world misses its frame budget on mid-range PCs | Route and town ≤ 350 draws over all passes; 24 animated wild bodies; Grade B HOME rigs have up to 37 primitives; a 6-Doduo herd costs 126 draws unmerged (08 §11); an unmerged person is 45 draws (12 §5.5) | `mergeBody()`, `mergeAvatar()`, a shadow layer for distant bodies, ink only within `inkR`, `InkPass`, blocks of 128 m with culling, LOD buckets, tiers and a governor (23 §2); bench on `r01` in M0, then per gym pack | Bench p95 per segment; draws per view | M0-17, M1-03, M1-16, M2-16 |
| RK5 | Animation quality | The avatar ships retargeted Quaternius clips until a Let's Go dump exists (you have rejected retargeted motion before); arm clipping is measured (customiser §5); Grade B followers have no legs and skate at run speed (18 §2.2); new generated Pokémon clips are ruled out (01 §6.1) | `arm-clip-check` gate (AC8), `ArmFix` and twist drivers; native clips swap in with no data change (customiser O1); `FIELD_GAIT` with measured strides; ≥ 70 % Grade A spawn weight in the slice; swap a species instead of patching it; optional rips (UD-07) | `lab.html?follow` foot-slip strips; clip-check reports | M1-13, M1-14, EXT-12 |
| RK6 | IP and licence exposure in a public repository | Customiser parts come from Let's Go rigs; the `../PokeSolo/MUSIC` pool carries streaming-video container tags and has no documented author (20 §1); LGPE generic props ship today | `origin` pass, one identity-donor list (04, 12, 24 read the same file), `audio-src.json` provenance with CI failing on undocumented sources, `ask` rows never ship, procedural balls (10 C10), CC0 stand-ins, the arena scan, a signed originality review (AC9) | Every new string, id and binary through the `origin` and asset passes | M1-27, M1-33, M1-37, M1-42 |
| RK7 | Regressions in Battle vs CPU and Online | The adventure edits shared files (`battle3d.ts`, `camera.ts`, `coords.ts`, `toon.ts`, `input.ts`, `za-theme.js`) and patches the generated sim | String-anchored patches, inert unless `B.arena.world` or `m.set.scale`, with import-time assertions; `TUNE` snapshot and damage fingerprint tests (29 Q11); 02 §5.2's coordinate regression check; screenshot parity; deploys gated on checks (UD-16); any `TUNE` change is Critical (29 §14) | sim-check digest; screenshot diffs of the 5 code-built arenas | M0-02..04, M0-10, M0-15 |
| RK8 | Fights in place play worse than arenas | Arenas were tuned at 2400 × 1760 px with `sim-check`; cramped or uneven boxes make CPUs stall and seams, cliffs and water make unfair ground | `cutBox`'s open-floor rule (`BOX.OPEN_WILD`, set by `adv-battle-check`'s stall measurements, about 0.6 expected), slide and shrink, refusal; the CPU mask and line-of-sight patches; anchors for story fights, balance-tested as dev arenas; authoring rules (≤ 12 m relief per fight window, ≥ 35 % open); the editor's fight-window overlay; the `fights` pass (50 boxes a zone) | `adv-battle-check` stall rate per open fraction | M0-10, M1-05, M1-42 |
| RK9 | Spec drift between 29 sections | 13 conflicts already (§9): the 8-badge cap, tool names, budgets, balls, legendaries, blackout cost | M0-01 reconciles them; one owner per datum; tables generated from data (`adv-balance.mjs curve --table`, `adv-region-ascii.mjs`, `adv-gen`); the `docs` pass compares documents with data | The `docs` pass; new rows in §9 | M0-01, M1-42 |
| RK10 | Scope and human throughput | ≈ 800 ad; v1 holds about 80 zones, 1,300 dialogue boxes, 260 scripts and 80 trainers; balance needs testers (10 for the slice refit, ≥ 6 for the learning gate, 2 for 15-20 h runs, 27 §8.4) | The slice is the go/no-go; gym packs ship as independent G3 increments; the bot and the order simulation find softlocks before people do; checks run inside the editor; §5.4's levers; decisions early | Agent-days per pack against estimate; tester availability | M1-43, M2-17, M2-19..26 |

## 8. Decisions for the user

Only genuine choices. Every other open question in the sections has a working default, and the roadmap proceeds on those defaults unless you say otherwise. The spec's default comes first.

| Id | Decision | Options | Needed by | Refs |
|---|---|---|---|---|
| UD-01 | Region | **Cirra** (03), or import Kenora from `kenora.csv` with game data only (lore stays out of the public repo; the gym-7 leader replaced) | M0-07 | 01 Q1, 03 Q1 |
| UD-02 | Story, cast and gyms | Approve the Stakehold premise; the names; a grandmother at home; an openly known shepherd Champion; Wynn joining the faction for a while; the eight keepers, types and badge names; Elite Four in any order | M1-27 (slice cast), M2-09, M2-11 | 04 Q1, Q4, Q5, Q10; 05 Q1, Q6 |
| UD-03 | Starter | **Partner Pen at Kingpost**, a curated six (Vulpix, Psyduck, Oddish, Eevee, Machop, Gastly); or an open choice of any first-stage species; or a title-screen pick | M1-27 | 01 Q8, 04 Q2, 14 Q1, 29 Q7 |
| UD-04 | Level cap at 8 badges | The spec is split. **52**: League 51-56, a smaller step-8 content block (03, 11); or **56**: League 55-60, which needs about 20 more D10 trainers and a D10 twice the size (01, 04, 05, 08, 12, 27) | M2-05, M2-08, M2-11 | 03 Q2; §9 row 1 |
| UD-05 | Music source | Who makes the originals (you, a composer commissioned under a licence that allows a public repo, or a generator you license); whether `../PokeSolo/MUSIC` and `AMBIENCE` can be documented and cleared. The slice ships CC0 stand-ins either way | M1-33, M1-37; M2-14 | 01 Q3, 20 Q1-Q2, 24 Q1-Q2 |
| UD-06 | Downloads and purchases | PokeAPI CSVs at a pinned commit (`build-adv-dex`); CC0 packs for the slice (Fantasy Props MegaKit, Komiku tracks, Kenney Music Jingles, Impact Sounds, RPG Audio) and v1 (KayKit Dungeon Remastered, Kenney Watercraft, Furniture only if needed); about 54 PokeSprite icons (else glyph chips); optional: Atkinson Hyperlegible font, UAL2 Source ($14.99) | M0-06, M1-23, M1-37, M2-14 | 24 Q3, 11 §9, 15 Q1, 28 Q5, 12 Q6 |
| UD-07 | Quality levers from your own material | SV rips for the most-spawned Grade B species (24 R1); re-converting 18 colour-excluded species (R2); a Let's Go dump for native avatar clips (customiser O1); LGPE berry and gift props (R5); the six LGPE ball rips instead of procedural balls; procedural leg gait for Grade B followers only (against 01 §6.1) | any time in M1-M2 | 24 Q4, Q6, Q7; 10 Q6; 18 Q2 |
| UD-08 | Fast travel | **Centre-to-Centre travel from `gate.g1`, only between heal points already reached**; or "nothing teleports" (bike lanes only; the worst trip is about 7.5 min) | M2-04 | 01 Q4, 17 Q1 |
| UD-09 | Throwing | **Aimed throws, with an Assisted throws setting** (forced on with touch), or the 2D auto-throw; sneak throws **in v1** (behind `opt.sneak` in the slice) or already in the slice | M1-21 | 01 Q5, 10 Q1, Q3 |
| UD-10 | Pacing defaults | Day length **24** or 48 real minutes; **Paced EXP on by default**, or uncapped EXP with an opt-in cap; blackout cost **5 / 10 / 15 % by preset, capped**, or a flat 10 % | M1-09, M1-35 | 01 Q6, 19 Q2, 27 Q1, 09 Q8 |
| UD-11 | Saves | **Local autosave plus `.sav` export**, or manual `.sav` files only (the 2D rule); 3 slots or 5 | M1-34 | 01 Q7, 21 Q1-Q2 |
| UD-12 | Phones | Required for v1, or after v1 (desktop is tested first either way; the phone tier exists) | M2-27's definition | 01 Q11, 23 Q6 |
| UD-13 | Online and the other modes | **Link in v1, built last**, or post-game; Walk together for **4** players or 16; beaten keepers, gym arenas, Juno and Silas added to Battle vs CPU | M2-15, M3-04, M3-08 | 22 Q1-Q2, 01 Q9-Q10, 04 Q9 |
| UD-14 | Post-game legendaries | **Four**: Moltres, Marshadow, Necrozma, Melmetal; or the pair Moltres and Necrozma. Either way at most one of the three Kanto birds | M3-03 | 04 Q6, 08 Q4, 26 Q3 |
| UD-15 | Repository history | **Milestone commits for binaries, and one squash after the slice** (git filter-repo, force push, new commit ids, every clone made again); or accept a repository near 1 GB by v1 | M1-49, M2-01 | 23 Q9 |
| UD-16 | CI | **Gate deploys on checks** (a red run keeps the last site live) or keep deploy-on-push with checks as a report; pull requests or direct pushes; the nightly on GitHub Actions | M0-14 | 25 Q1, Q3; 29 Q1, Q4 |
| UD-17 | Lane order | Let the adventure's prerequisites (P3, P6, P11 out of PF2; K2, K1.1, H; customiser Phase 0 and `mergeAvatar()`) move up `docs/improve/PLAN.md`'s queue, or keep PLAN's order and accept a later slice | M0 | 01 §6.2 |
| UD-18 | Slice targets | Widen 60-90 min to 95 (the full lane is about 91 min at the 4.5 m/s default run) or trim side content; ship the slice with Phase 0-1 faces (adults as tall teens) or wait for Phase 2 | M1-48 | 03 Q11, 04 Q11, 12 Q5 |
| UD-19 | Sea content | **S01, S02, I01, D07 and D08a in v1** (the budget allows; about 14 ad of pack 3) or in the post-game | M2-21 | 03 Q5 |

## 9. Known conflicts between sections

M0-01 applies the resolutions. "Proposed" follows the owner rule of §3.

| # | Topic | One side | Other side | Proposed |
|---|---|---|---|---|
| 1 | `CAPS[8]` | 03 §3.1, G5 and 11 §1.3: 52 (wild 44-48 at 8 badges, D10 trainers 47-50, Elite aces 51-54, `aceBase` 50, Champion 56) | 01 §5, §6.3; 04 §3.4; 05 §4 (`aceBase` 54); 08 assumption 2 (an `ADVW.CAPS` patch); 12 §3.2; 27 §1: 56 (wild 48-52, Elite 55-58, Champion 60) | UD-04; then 27 §1's table is printed from `region.json` (`adv-balance.mjs curve --table`) so it can't drift again |
| 2 | Ball meshes | 09 §10.2's row: `public/adventure/balls/balls.glb` (the six LGPE balls); `src/battle/fx/ball.ts` dropped | 10 C10, §11.3; 24 B6: `ballMesh()` in `src/battle/fx/ball.ts`, no `balls.glb` | 10 owns balls: fix 09's row. UD-07 reopens it only if you want the rips |
| 3 | Size tool name | 23 §11.4, §13: `tools/size-report.mjs`, no committed baseline | 25 §7.3, 29 §2, §11: `tools/site-size.mjs` with `tools/site-size.json` | One tool, `tools/site-size.mjs`, behaving as 23 says (baseline from `git ls-tree`, nothing committed) |
| 4 | History budget | 23 F16, §11.4: ≤ 950 MB on disk, warn at 920 MB | 25 §7.3: ≤ 1,000 MiB through v1, warn at 900 MiB | 23's table is "the one gate table": 920 / 950 MB |
| 5 | `public/avatar` cap | 25 §1, §5.1: 80 MB | 23 §11.1, 24 §1, the customiser: 40 MB | 40 MB (23 §13 already corrects 25) |
| 6 | Test folder and harness | 25 §3.1, §4.5-§4.7: `tests/adv/`, `tools/lib/sim-vm.mjs`; 27 §9: `tools/lib/simvm.mjs` | 29 §15: `tools/test/`, `tools/lib/sim-ctx.mjs` (`loadClassic()`) | 29, which owns tests |
| 7 | Nightly workflow | 23 §13: `nightly.yml` | 25 §7.2, 29 §2: one `qa-nightly.yml` | `qa-nightly.yml` |
| 8 | Legendaries | 04 PG5: Moltres, Articuno; 08 §10.4: Moltres, Zapdos, Articuno, Melmetal | 26 Q9 (decision): Moltres, Marshadow, Necrozma, Melmetal; at most one Kanto bird | 26 (latest, applies the stance); UD-14 picks four or two |
| 9 | Blackout cost | 01 §6.2, §6.7; 09 §6; 29 §13.2 item 4: 10 % of money | 27 DB13, 15 §5.3: `blackoutLoss()` = min(5 / 10 / 15 % × money, `LOSS[b]` × top level), rounded down to 10 | 27 DB13, which records the drift; UD-10 keeps the choice open |
| 10 | Fast travel | 16 U8: the Warden relay under `FIELD.RELAY` | 17 F7, §6.2: Centre travel under `UI.TRAVEL = 'centres'` from `gate.g1`, replacing the relay | 17 (16 U8 names 17 as the owner); UD-08 decides whether it ships |
| 11 | Slice minutes | 04 §4.1: 62 / 88 min, timed at 6.5 m/s | 03 assumption 2, 06 C2: the default run is 4.5 m/s, so about 65 / 91 min | UD-18 |
| 12 | Pickup flags | 21 Q7 still asks `got.<zone>.<n>` or `pk.<zone>.<id>` | 14 §11, 15 §8: `pk.<zone>.<id>`; `got.*` is gone | `pk.*`; close 21 Q7 |
| 13 | Capture freeze | 02 X7: "a catch freezes it (`updateFxOnly`)" | 10 C6, 09 B5, 15 §8: the sim runs on during the capture hold | 10; amend 02 X7 |

## 10. Glossary

### 10.1 Id families

| Family | Form and examples | Owner |
|---|---|---|
| Sections | `01`-`30`; "02 §6.1"; open questions "03 Q2" | each section |
| Decisions | Per section: 02 A1-A12, 03 G1-G8, 04 S1-S13, 05 K1-K10, 06 C1-C11, 07 W1-W14, 08 W1-W10, 09 B1-B12, 10 C1-C12, 11 P1-P14, 12 N1-N15, 13 C1-C10, 14 E1-E10, 15 E1-E14, 16 U1-U16, 17 F1-F13, 18 F1-F16, 19 T1-T11, 20 U1-U10, 21 D1-D13, 22 L1-L13, 23 F1-F16, 24 B1-B11, 25 T1-T12, 26 Q1-Q12, 27 DB1-DB13, 28 A1-A11, 29 Q1-Q13 | each section |
| Supersessions | 02 X1-X19 | 02 |
| Pillars | P1 the fight is the same fight; P2 the world is the arena; P3 see it before you fight it; P4 your trainer is on the field; P5 ten minutes is a session | 01 §3 |
| Maps | `T01_BRAMBLEFORD` … `T08_KILNRIDGE`, `R01`-`R15`, `S01`-`S03` (sea routes), `D01_RINGBARROW` … `D10_VANTAGE_ASCENT`, `L01_VANTAGE`, `I01_DRIFTHOLM`; short forms T01, D03 | 03 §7 `MapDef` |
| Zones | Lower case, `^[a-z]\d{2}[a-z0-9]{0,7}$`: `t01`, `r04a`, `d01b`, `d03roof`, `d05spill`, `g01`, `l01`, `t02xc` | 07 §12 |
| Gyms and arenas | `G01`-`G08`; grounds `g01.k` (keeper's) and `g01.w` (walker's); League courts `ew`, `en`, `ee`, `es`; the Champion's ring `l01` | 05 |
| Set pieces | SP1 the Old Ring (R02), SP2 the Spillway (`d05spill`), SP3 the Lagoon (`d07a`) | 03 §6 |
| Beats | S00-S14 (slice); B2.0-B5.1; PG1-PG5; beat M1 (the Driftholm capstone); W1 (Wynn's first fight) | 04 §2, §4 |
| Rival fights | R1-R5 = trainers `juno_1`-`juno_5`; flags `rv.n`, `rv.1` … | 04 §2.3 |
| Town claims | C02-C05, C07, C08; flags `cl.c03` … (0 none, 1 staked, 2 cleared) | 04 §2.4 |
| Side quests | SQ01-SQ30; flag `sq.<nn>` (0 untouched, 1-8 stage, 9 done) | 26 Q1 |
| Trainers | Route: `<zone>.<class>.<name>` (`r01.wader.cass`); story: `juno_1`, `silas`, `d01_onix`, `tut_meowth` | 12 §3.1, 04 §3.4 |
| Flags | `story.*`, `has.partner`, `rv.*`, `cl.*`, `my.*`, `b2.*`-`b4.*`, `d01.*`, `gate.g1`, `gNN.*`, `lg.*`, `opt.*` (outcome rules), `tmp.*` (never saved), `day.*` (daily), `pk.<zone>.<id>`, `cut.*`, `smash.*`, `pz.*`, `seen.heal.<map>`, `lesson.<skill>`, `st.<species>`, `played.<script>`, `gift.*`, `sq.<nn>`, `stat.*`, `ui.q.<id>` | 14 §3.1 |
| Items | Lower case: `potion`, `pokeball`; key items `k_*` (`k_ringtoken`, `k_shears`, `k_pick`, `k_lamp`, `k_kite`); TMs `tm_<move>`; `ringcord` | 15 §1 |
| Skills | `surf`, `fish`, `climb`, `ride.rough`, `ride.canter`, `ride.snow`, `ride.dune`, `fly` in `save.skills`; the bike is an item | 03 §3.3, 17 F2 |
| Ground materials | Numeric (03 §5.2): 22 bramble, 23 cracked rock, 24 climb face, 25 deep snow, 26 dune sand | 03, 17 |
| Box mask | 0 open; 1 solid, shots pass (deep water, low fences); 2 solid and stops shots (walls, building shells, void) | 02 §6.1 |
| Cell flags | `walk`, `water`, `deep`, `tall`, `nospawn`, `wall`, `shot`, `interior` | 07 §2.4 |
| QA gates | G0 Walkable, G1 Slice content-complete, G2 Slice release, G3 Gym pack (×7), G4 v1 release, G5 Post-game (per feature) | 29 §13.1 |
| This README and 30 | AC1-AC10, RK1-RK10, UD-01 to UD-19, EXT-01 to EXT-14, tasks `M0-01` … `M3-11` | README, 30 |
| Other documents | perf-audit P0-P19; VISUAL-PLAN K1.0, K1.1, K1.2, K2, H.P0-P3, E, M.P0-P4, B, F.P0-P3, P, NET, X; PLAN lane 3D S2.P0, G1-G3, AU1, AU2, LD, S1, PF1, PF2, DEV; customiser Phase A and 0-4 (steps 0.1-0.7), rip sources O1-O4, TMR list T1-T5 | `docs/improve`, `docs/ui`, `docs/customiser` |

### 10.2 Tokens that mean more than one thing

| Token | Meanings | Read it as |
|---|---|---|
| `S01` | Beat S01, the mill loft (04); sea route S01, Reefway (03) | Beats run S00-S14 and appear beside 04 or a beat name; the route appears as "S01 Reefway" or zone `s01`. 04's decisions are one-digit S1-S13 |
| `R1` … `R5` | Rival fights (04 §2.3); rip options R1-R8 (24 §12); customiser local-assets rows | Routes always have two digits (`R01`) |
| `G1`, `G01` | 03 decisions G1-G8; gyms G01-G08; QA gates G0-G5; PLAN package G1-G3 | Gyms have two digits; this README writes "gate G1" and "PLAN G1" |
| `C1`, `W1`, `E1`, `F1`, `T1`, `U1`, `B1`, `A1`, `Q1`, `P1`, `K1` | Decisions in two or three sections each (C: 06, 10, 13; W: 07, 08; E: 14, 15; F: 17, 18, 23; T: 19, 25; U: 16, 20; B: 09, 24; A: 02, 28; Q: 26, 29; P: 01 pillars, 11, perf-audit; K: 05 and VISUAL-PLAN K1.0-K2). Also claims C02-C08, walk-pass rules W1-W7 (25 §4.3), Wynn's fight W1 | Always with the section: "21 D7", "28 A4" |
| `Qn` | An open question; in 26 and 29 also a decision row | This README writes "26 decision Q7" where it matters |
| `M1` | Milestone M1; beat M1 (04); VISUAL-PLAN package M | Tasks are `M1-nn`; the beat is "beat M1" |
| `X1` … | 02's supersession rows | Prerequisites here are `EXT-nn` |

### 10.3 Terms

- **Adopt, no pop** (09 §2.2): a fight takes over the overworld bodies of the partner and the wild target; no send-out grow, ring or burst plays, and no material is built.
- **`ADVB`** (02 §6.1): `window.ADVB`, the object the sim calls for field arenas: `solidAt`, `clamp`, `shotHit`, `los`.
- **Anchor** (03 §6): an authored 60 × 44 m layout baked into a zone; `cutBox` snaps to it.
- **Arena path, arena stage** (02 §6.3, 05 §1.1): gym and League fights in `Battle3D`'s built arena, behind the door budget (≤ 4.3 s door to control, ≤ 0.8 s of black).
- **Assisted throws** (10 C1): the 2D auto-throw kept as a setting; off on PC, forced on with touch.
- **`BattleStage`** (02 §5.1): what `Battle3D` renders into; the field stage is the overworld scene, the arena stage a built arena.
- **Blackout** (09 §6, 27 DB13): the whole party fainted; respawn at `lastHeal` and lose `blackoutLoss()`.
- **Box, `cutBox`, `FieldArena`** (02 §6.1): the 60 × 44 m window of the zone (2400 × 1760 sim px, `wall: 0`) a field fight runs in; it slides, shrinks to 24 × 18 m or is refused when under 35 % open.
- **Capture hold** (10 C6): the sim runs on while the target shakes in the ball.
- **CAPS** (03 §3.1, 27 §1): the level cap per badge count; levels of wild Pokémon, trainers and keepers are functions of it.
- **Centre travel** (17 §6.2): v1 fast travel between heal points already reached, from `gate.g1` (UD-08).
- **Claim, Claim Board, stake** (04 §1, §2.4): the Stakehold's duel under the Founding Charter, the board that lists claims, the orange-pennanted iron stake.
- **Commit point, segment** (14 E5): ops run in segments between blocking ops; a save holds a commit point's state, and a reward shares a segment with its guard flag.
- **Corn Exchange, Tallies** (26 Q7): the post-game battle facility in Lanternfair and its currency.
- **Dispatch** (04 S10): a Warden runner's note played in the badge award that makes the next beat due.
- **Elder** (08 W7): an original big variant of a species: bigger body and hurtbox, level, tier, item; no stat change.
- **effLv, R, persona** (27 §2, §4): a team's effective level and rating from the sim's stat maths; the CPU tier a player's results match.
- **Engage chip** (16 U14): the world chip over the best wild candidate: Target, then Send out.
- **Grade A, B, C** (01 §6.1): A = Scarlet/Violet rip with field clips (112 species, 90 Gen 1); B = Pokémon HOME rig with a procedural walk (≈ 736); C = Pokemon-3D-api model with generated clips (≈ 122).
- **Hand across** (05 §1.2): after 15 knocks on one gym segment, the Steward offers to fade you to the next checkpoint at no cost.
- **Heal point**: a Centre, bothy, hut or camp (`MapDef.heal`); `lastHeal` is where a blackout sends you.
- **Keeper, keeper's ground, walker's ground, setting post, Steward, Keeper's Lore** (05): a gym leader; the default ground and the alternative earned by ringing the post at the end of the course's hard branch; the gym's guide NPC; the hidden-ability unlock a badge gives.
- **Kit, `lg` kit** (07 §3.3, W11): a baked prop pack with collider manifests; `lg` rebakes the generic Let's Go props (trees, rocks, flowers).
- **Lanes** (02 §10): `critical`, `near`, `prefetch` asset queues.
- **Link, Walk together** (22 L1): 1:1 sessions by a 5-symbol code (trades, friendly battles, gifts); post-game co-op presence for up to 4 players.
- **Lurker** (08 W1): the one hidden wild Pokémon, in tall grass, rustling 0.7 s before it comes out.
- **Milestone commit, promote, squash** (23 §11.5): binaries enter git only at milestones via `npm run adv:promote`; one history rewrite after the slice.
- **Opening ramp** (03 §3.1): wild levels 3-11 at 0 badges, by zone.
- **Par lead** (27 §1): the expected lead level at a keeper's door.
- **Pile-on** (09 §3.1): same-species group mates within 20 m queue into the fight one by one (`side.queue`, `m.at`).
- **Quick throw, stance, sneak throw** (10 C2, C9): tap to throw while the partner fights on; hold to walk the trainer to a flank and aim; an overworld throw at an unaware wild Pokémon.
- **Residency** (02 §5.3, 23 §4.2): which zones are loaded; at most 3, preloading 120 m from a shared edge.
- **Ring Words, Walker's Ring** (04 §1.2): the nine lines recited at a First Ring; the key item `k_ringtoken` with lines 1-3 inside.
- **Ringcord** (11 P9): the original item that triggers plain trade evolutions offline.
- **Ringpost** (22 L8): the Centre counter that delivers gift codes.
- **`SideScripts`** (09 B11): the one composer that writes `side.script`: a base plus ordered layers (tutorial, ball sense, escape, capture hold).
- **`SimFrame`** (02 §5.2): a stage's mapping from sim px to world metres; replaces the module-level arena origin.
- **Stakehold, Stakers, Assessors, Proprietor** (04 §1.4): the faction, its grunts, its two admins, its leader Silas Brandreth.
- **Step** (03 §3.1): a map's badge count at first visit on the recommended path; used for tables and checks, not spawning.
- **Tiers**: scope tiers slice / v1 / post (`tiers.json`); CPU tiers easy / normal / hard / champion; presets Gentle / Standard / Fierce (`opt.tierShift`); level cap Paced / Free / Strict; render tiers high / medium / low / phone (23 §2).
- **TIP chain** (04 §4.5): the first-time hints for every verb of the first two hours, re-readable in the Ring Log.
- **Walker's Oath** (27 DB8): the optional challenge rule set (one catch per map, fainted Pokémon retire).
- **Wardens** (03 §1): the rangers who keep the gaps; "no ring, no road" is their badge check.
- **WarmQueue, node build** (02 §5.4, 23 §5): compiling a species' materials when it becomes spawnable, sliced per mesh; a node build is the main-thread shader generation the fight-start gate counts.
- **Waystones, Lost Log pages** (26 §4): v1 collectibles (40 and 24).
- **`ZoneDefV1`** (07 §2.3): the one runtime zone schema; the world check fails unknown keys.
- **2D modules**: `ADVP` (party, EXP, catch, items), `ADVF` (follower), `ADVW` (wild rules), `ADVS` (save seal), `ADVM` (music), `ADVMT` (mount meter), `ADVWX` (weather), `ADVN` (trainers), from `../COMMS/PokeArena/src/adv-*.js`.
