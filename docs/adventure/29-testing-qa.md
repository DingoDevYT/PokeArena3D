# Adventure mode, section 29: Testing and QA

Section 29 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers:
- test layers and the shared harness;
- unit tests, headless sims, content and script checks, and walkability;
- the playthrough bot;
- visual regression, performance gates and save tests;
- manual playtests per milestone, and bug triage.

"01" to "28" cite those sections. A check defined elsewhere keeps its rules there, and 25 §4 owns the `adv-check` runner with its `Finding` and `Pass` shapes. This section owns the gates, the one test folder (`tools/test/`), the shared harness (`tools/lib/sim-ctx.mjs`), the bot and the other shared tools. **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| Q1 | Runner | `node:test` + `node:assert/strict`; `tools/test/**/*.test.mjs`, the project's one test folder (25's `tests/adv/` folds in, §15); TS imported by type stripping | No new dependency; the `vm` pattern of `tools/sim-check.mjs`; CI pins Node 22 |
| Q2 | Layers | L0 static, L1 unit, L2 headless sims, L3 content checks, L4 headless playthrough, L5 browser, L6 manual. CI runs L0-L4 | GitHub runners have no GPU |
| Q3 | Headless world | Real systems, scripts, `FieldBattle` and `SaveStore` run in node behind presenter seams; only drawing, audio and rendering are stubbed | A bot that tests stubs tests nothing |
| Q4 | One bot | One `Bot` for the playthrough, for the bot checks of 05, 06, 08 and 10, for the browser smoke run and for 23's bench | One steering and fight model |
| Q5 | Bot brain | Follows the pinned quest (14 §6), routed over `region.json` and 02's A*; route files hold only choices | Tests signposting; survives map edits |
| Q6 | Bot fights | The player side is a sim CPU (`cpu: true`, tier = skill), as in `sim-check.mjs`. Skills are 27 §2.3's personas: the gates play `normal` (median) on Standard, `slice-gentle` plays `easy` (novice) on Gentle. Adventure actions go through `FieldBattle.act()` | Reuses `cpuThink`/`AI_TIERS`; same path as the UI; a gate tests the player 27 tunes for |
| Q7 | Determinism | Seeded `Math.random` and `rng` streams; no wall clocks in logic; a run digest | Failures replay; flakes would block deploys |
| Q8 | Visual regression | `lab.html?vr=` for assets and zones, the game page `?vr=` for screens; diffs in the page against machine-local baselines | Toon output differs by GPU; no image library; small public repo |
| Q9 | Perf | Gates on the reference PC (23 §2.1); CI checks only static budgets | No GPU in CI |
| Q10 | Saves | Fixtures written by the bot at story checkpoints; a frozen schema hash | Fixtures stay real as content grows |
| Q11 | Sim guard | A `TUNE` snapshot, a damage fingerprint and a hook-contract test | P1; `TUNE.DMG_SCALE` 0.5 is the owner's dial |
| Q12 | Triage | `docs/improve/bug-audit.md`'s scales; Critical blocks a merge | One scale in the project |
| Q13 | Cost | CI ≤ 10 min. Soak, full browser runs and all-VR runs only on request or overnight, one GPU suite at a time | The test PC is the owner's PC |

## 1. What exists today

- **Headless sim tools.** `tools/sim-check.mjs` loads `public/sim/*.js` into a `vm` context, passing the host `Math`, and runs Red vs Blue CPU fights. Measured here: 427 s of sim time in 5.9 s of wall time on Node 24, about 70× real time. `terrain-check.mjs` and `balance-check.mjs` each copy that loader. `balance-check` seeds `Math.random`, which also seeds the runner through the shared `Math`, sets `BODY3D`/`BODYV3D` from `roster.json` and `hurt.json` (`BODYV3D` again before every `updateBattle`), and takes `SIM=<file>` to measure another build of `battle.js`.
- **In-page QA.** `tools/qa-harness.js` and `qa-arena.js` step frames (`PRE_UPDATE` + `SCENE.update`), hook `error`, `unhandledrejection` and `console.error`, composite `#view3d` with `#game`, and offer `QA.fps()`, `QA.perf()` and `QA.preview()`. `qa-harness` saves through `/__bake` into `public/assets/hd/qa/`: gitignored, but inside `public/`.
- **Viewers and plumbing.**
  - `src/lab.ts` has contact sheets (`?sv`, `?compare`, `?strip`). 07 adds `?zone=`; 18 adds `?follow` and `?ride=`.
  - `src/engine/perf.ts` (`?perf`) counts spans, draws, node builds and memory.
  - `/__save` in `vite.config.ts` writes `png|jpg|webp|json|txt` to `reports/`.
  - `pages.yml` builds and deploys with no test or type check.
- **2D asserts to port.** `../COMMS/PokeArena/tools/adv-check.mjs` L326-L440 (party, catch, EXP, evolution, bag, save crypto) and L223-L325 (wild rules) test the rules that 02 §14 item 17 imports.
- **`TUNE` after load.** `battle.js` sets `TUNE.TERRAIN` and `TUNE.BAL` while it loads; nothing in `public/` or `src/` writes `TUNE` after that.

## 2. Layers and where they run

| Layer | Contents | Budget | CI | Nightly | Gate |
|---|---|---|---|---|---|
| L0 | `adv-check --pass types,lint`; JSONC parse of adventure data | ≤ 60 s | ✓ | ✓ | ✓ |
| L1 | `npm test` (§4) | ≤ 30 s | ✓ | ✓ | ✓ |
| L2 | headless sims (§5) | ≤ 90 s | quick | full | full |
| L3 | `adv-check`, `adv-tier-check` (§6-§8) | ≤ 3 min | quick | full | full |
| L4 | `adv-play` (§9) | ≤ 4 min | slice | matrix | matrix |
| L5 | VR, bench, soak, browser bot | 15-120 min | — | — | ✓ |
| L6 | checklists (§13) | per gate | — | — | ✓ |

**Scripts** (TS-importing tools run with `--experimental-strip-types`):
- `test`: `node --experimental-strip-types --test --test-concurrency=2 "tools/test/**/*.test.mjs"`.
- `qa:ci`: `test`, `sim-check.mjs 10`, `terrain-check.mjs 2`, `adv-battle-check.mjs --quick`, `adv-check.mjs --cost fast,slow --quick --tier slice`, `adv-tier-check.mjs slice`, `adv-play.mjs slice --seed 1 --skill normal --difficulty standard`.
- `qa:nightly`: `adv-play.mjs --matrix content/adventure/bot/nightly.matrix.jsonc`, `adv-check.mjs --cost fast,slow --tier v1`, `balance-check.mjs --adv`. 25 §7.2's sharded `--cost nightly` job runs beside it in the same workflow.
- `qa:fast`: `test`, then `adv-check.mjs --changed HEAD --cost fast` (25 §8's commit-hook call).

**CI order** (`pages.yml`): `npm ci` → 07's `adv-bake.mjs --all --check` → `qa:ci` → `vite build` → 23's `site-size.mjs`. On failure, `reports/adv` is uploaded as an artifact. `.github/workflows/qa-nightly.yml` **new** runs `qa:nightly` at 03:30 UTC and on dispatch, with no deploy.

A test that fails and then passes with the same seed is a Critical harness bug; it moves to the nightly the same day.

## 3. Shared harness

### 3.1 Classic scripts in node

```js
// tools/lib/sim-ctx.mjs (new): the project's one classic-script harness. 25 §2.1's simVm() and 27 §8.2's simvm.mjs are this
// function. 'isolated': a fresh vm context. 'this': the process's own global scope, so node-run TS modules see B,
// startBattle, ADVP… as bare globals, as src/game/globals.d.ts describes them in the browser.
export function loadClassic({ realm = 'isolated', seed = +(process.env.SEED ?? 1), sim = process.env.SIM, adv = false } = {})
  /* → { g, getB, step, rng, seed, tuneHash }; g is the realm's global (25's ctx); step(dt = 1 / 60) */
```

`loadClassic` loads sim-check's seven files (`core`, `dex`, `move-behaviour`, `vfx`, `sfx`, `sprites`, `battle`; `sim` swaps in another `battle.js`, as `balance-check`'s `SIM=` does today), plus `public/adv/{party,follower,pokedata,temperament,savefile}.js` when `adv` is set.
- **Stubs.** `window`, `localStorage`, `Audio` and `atob`; `AUDIO` is muted.
- **Bodies.** `BODY3D` comes from `roster.json` and `hurt.json` as in `balance-check`. `step(dt)` rewrites `BODYV3D` from the roster heights, then calls `updateBattle(dt)` and `confirmChoose()` when `B.choose` is open, as that tool's frame loop does. Without `BODYV3D` the sim's `bodyV()` guesses heights from the hurt radius (`battle.js` L1751), so hits would differ from the browser.
- **Seed.** mulberry32 seeds the realm's `Math.random` and `ADVP.rnd`. An `'isolated'` realm gets its own `Math`, so the runner's stays unseeded (unlike `balance-check` today, §1); a `'this'` realm is the test process itself. A failing tool prints `SEED=<n>` (25 T6).
- **Guard.** After load it deep-freezes `TUNE` and records its hash.

`node --test` gives each file its own process, so one `'this'` world per process suffices. `sim-check`, `terrain-check`, `balance-check` and `build-roster` move onto `loadClassic` when next edited; 27's `adv-balance.mjs` and 14 §9's script pass (`adv: true`) start on it. No second loader is written (§15).

### 3.2 The headless world

`src/adventure/dev/headless.ts` **new** exports `createHeadless({ seed, save, text: 'fast' | 'real', faults? }): Promise<BotWorld>`. It assembles the real modules:
- 02's `FixedLoop`, `World`, systems (02 §7 order), `Fsm`, `Bus` and registries;
- 14's VM with the real `host.ts`;
- 09's `FieldBattle`;
- 21's `SaveStore` on `backend-mem`;
- the zone files `zone.json`, `grid.bin.gz` (via zlib) and `props.bin.gz`, with colliders from kit manifests (07 §2.5-§2.6). No GLB is parsed.

Presentation is a `NullPresenter` plus a `BattlePresenter` whose only work is §3.1's `BODYV3D` refresh each tick, so field fights hit as in the browser. `cam` ops end after their duration in ticks. Boxes end after `textTime()` (13 §3.4) in `real` mode, and at once in `fast`.

**Node-safe rule** (lint pass). Everything in `src/adventure/` is node-run except:
- `camera/` and `audio/`;
- `world/{tiles,props,light,far,proxies,lod,matlib}.ts` and `*.view.ts`;
- overlay `draw()` paths;
- `core/classic.ts` and `core/save/{backend-idb,backend-ls,lock,thumb}.ts`;
- `dev/{vr-*,bot-browser}.ts`.

Node-run code:
- imports nothing from `three`, `three/*` or `src/engine/*`;
- doesn't touch `window`, `document` or `localStorage`, nor `Date.now`, `performance.now` (allowed only in `core/clock.ts`) or `Math.random` (only in `core/rng.ts`);
- doesn't read `import.meta.env`, which is undefined in node;
- doesn't import JSON. Registries get data through `Registry.set()` (02 §9): Vite imports in the browser, `fs` in node.

`tools/test/headless/imports.test.mjs` imports every node-run module and fails on any throw.

### 3.3 Determinism, faults, reports

**Determinism.** `--seed N` (node) and `?seed=N` (dev page) seed `Math.random`, a new journey's `save.seed` and the `rng` streams. Runs advance only by fixed 1/60 s ticks, and systems iterate entities by id. The digest is FNV-1a 64 over the bus log (02 §8) plus the final save JSON.

**Faults.** `?fault=` and the headless `faults` option take a comma list, applied by `src/adventure/dev/faults.ts` **new**:

| Fault | Expected |
|---|---|
| `model:<species>` | The spawner skips it (01 §6.7) |
| `zone:<id>:grid` | A flat walk-only fallback tile (02 §10) |
| `save:quota@<n>` | Old records intact; `err: 'quota'` |
| `save:torn` | The previous gen loads (CRC fails) |
| `idb:off` | The `ls` backend |
| `script:<id>@<op>` | Undo; the trigger re-arms (14 §5.3) |
| `tick:<system>` | The system is disabled for 1 s (02 §13) |
| `device` | Autosave `why: 'device'`, then the reload screen |

**Reports.** Everything goes under `reports/adv/` (gitignored): `check/`, `play/<run>/`, `walk/`, `vr/{base,runs}/`, `perf/` and `bugs/`. Pages post through `/__save`, whose extension list gains `jsonl|csv|html`.

## 4. Unit tests: formulas and data

Goldens change only by intended edits, with the reason in the commit.

| File (`tools/test/…`) | Asserts |
|---|---|
| `rules/party.test.mjs` | The 2D L335-L396 asserts, one for one: `ADVP.catchA(100, 100, 255, 1) === 85`; `shakeB(85) === 49931`; `catchProb(85)` ≈ 0.337; `expFor` at 10/50/100 for six growth rates (medium slow: 560 / 117,360 / 1,059,860); `levelFor(expFor(n)) === n`; `expGain(64, 5, 5, 1) === 65` (33 split, 97 in a trainer fight); level-ups keep the HP fraction within ±4 %; trade evolutions never fire |
| `rules/{catch,exp}.test.mjs` | 10 §4.3-§4.4's odds, with 20,000 seeded throws within ±1.2 %; 09 §5.2's EXP table (Lv 15 vs Lv 13: 146 / 219) |
| `sim/tune.test.mjs` | `TUNE` deep-equals `tools/fixtures/sim/tune.json`; `DMG_SCALE === 0.5`; unchanged after a 10-minute field fight |
| `sim/fingerprint.test.mjs` | `calcDamage(…, { avg: true, noCrit: true })` over 64 fixed triples at Lv 5, 30 and 55, plus `cooldownFor`, `calcStats` and `hpScale`, digest-equal to `tools/fixtures/sim/fingerprint.json`; a sim re-import that changes damage fails here first |
| `sim/hooks.test.mjs` | With a stub `ADVB`: `sendOut` uses `m.at`; `clampToArena` and `shotWall` route to `ADVB` when `ar.world`; `updateBattle` runs `side.script`; `playerIntent` freezes on `itemWheel`; `cpuPickSwap` keeps a `queue` in order; `sidestepFrom` works |
| `world/{grid,props,box,advb}.test.mjs` | PA3G decode (fine, coarse and void tiles; the −128 escape; equal seam corners). PA3P round trips within 1.5 cm at 960 m (07 §2.5). `cutBox`: inward shift, slide ≤ 12 m, shrink to 24 × 18 m, refusal under 35 % open, anchor snap, adaptive `q`, 07 §8.3's mask table, < 2 ms. `ADVB` clamp, spiral and `shotHit` |
| `core/{loop,jsonc}.test.mjs` | Moved from 25 §4.6's `tests/adv/`: `FixedLoop` (02 §7) runs only whole 1/60 s ticks, at most `MAX` (4) a frame, with `alpha` in [0, 1); `parseJsonc(text, { lines: true })` (13 §7) maps every key to the line that `Finding.line` reports |
| `world/weather.test.mjs` | Weather is a pure function of `(seed, zone, day, hour)` (19); band weights within ±2 % over 10,000 days |
| `script/{expr,vm}.test.mjs` | 14 §3.4's grammar (`between(hour, 18, 2)` wraps; unknown keys fail to compile); segments, undo, commit points, rising-edge triggers, `day.*` reset, 13 §8's skip rules |
| `story/teams.test.mjs` | `teamFor(def, b)` for b = 0-8 matches 05 §1.4, including Morwenna at 1 badge: Poliwhirl 19, Goldeen 17, Staryu 16 |
| `save/*.test.mjs` | 21 §11's cases 1-11, §12's golden upgrades and 25 §4.5's cases 1-7 (moved from `tests/adv/save.test.mjs`), over every fixture in `tools/fixtures/adv-saves/` |
| `checks/*.test.mjs` | Every adv-check rule has a minimal broken fixture in `tools/fixtures/adv-check/<pass>/` that makes exactly that `Finding.rule` fire (25 §4.1); a rule nothing can trip is a bug in the check |

## 5. Headless sims

| Tool | Scenario | Pass |
|---|---|---|
| `sim-check.mjs` | 10 fights with 09's `ADVENTURE_PATCHES` | 0 errors, 0 NaN |
| `terrain-check.mjs` (+ `arenas-dev.json`, 07 §14) | Terrain arenas, SP1-SP3, gym grounds | As today |
| `balance-check.mjs --adv` (12 §7) | Band teams vs a reference party at 05 §2.6's lead level | Medians 25-60 s at 0-1 badges, 60-120 s from 6 |
| `adv-battle-check.mjs` (09 §11) | 200 fights on R01, R02 and D01 boxes; catch Monte Carlo | 09's criteria |
| `sim/tutorial.test.mjs` **new** | `tut_meowth` with `SIDE_SCRIPTS.meowth` against idle, button-masher and dodge-only players, 200 fights each | 0 losses; no Meowth attack while the partner is under 30 % HP |
| `sim/pileon.test.mjs` **new** | A wild queue of 3 Mankey | Entry at `m.at`, in order; no voluntary swap; a late pile-on inside `koT` enters |
| `sim/fieldmask.test.mjs` **new** | 09's `cpu mask` and `los` patches, with a house and a river | No CPU in a mask cell for over 0.5 s; without `B.arena.world`, sim-check's digest is unchanged |

**Curve cross-check.** 05 §7.5 and 11 §11.6 predict the lead's level at each keeper's door, and the playthrough measures it. The nightly fails when they differ by more than 2 levels, because one model (encounter rate, fight count or EXP split) is then wrong.

## 6. Content checks: `tools/adv-check.mjs`

25 §4.1 owns the runner: `tools/adv-check.mjs`, the `Finding`, `Pass` and `Src` shapes in `src/adventure/check/types.ts`, the exit codes (0 clean or warnings only, 1 an error, 2 a crashed pass), the waivers, and the flags `--pass`, `--zone`, `--cost`, `--changed <ref>`, `--jobs`, `--seed`, `--release`, `--json`, `--gh`, `--shard i/n` and `--stats`. Every pass, QA's own included, is a module in `src/adventure/check/` that exports one `Pass`. Passes that need node (a §3.1 realm, the §3.2 headless world or the TypeScript compiler) are `env: 'node'`; 07's editor runs the rest in a worker (25 §3.2). QA adds three flags, the pass order and the time budgets.

```ts
// src/adventure/check/types.ts (25 §4.1): Finding, Pass and Src as there; run()'s options gain QA's three flags
run(src: Src, o: { zone?: string; seed: number; release: boolean; quick?: true; tier?: 'slice' | 'v1' | 'post'; bless?: string }): Promise<Finding[]>;
```

**Locations.** Findings use 25's fields, not a location string. A script error carries `file: 'public/adventure/scripts/story/s06.jsonc'` and `line: 14`. A world error carries `zone: 'r02'` and `at: [131.5, 88.0]`, which 07's editor frames and the console's `f <n>` jumps to.

**QA's flags:** `adv-check … [--quick] [--tier slice|v1|post] [--bless <id>]`.
- `--quick` shrinks the bot work inside `slow` and `nightly` passes: 5-minute bot walks per zone instead of 20, and 2,000 intents instead of 10,000.
- `--tier` limits the zone, beat and fixture passes to one tier's content (01 §7.3's `tiers.json`). It defaults to `tiers.json`'s `current` (25 §9).
- `--bless <id>` rewrites one beat's golden transcript (§7) after an intended change.

**Lanes.** QA's scripts name lanes as a comma list, as `--pass` takes one (§15 asks 25 §4.1 to allow it for `--cost`):
- `qa:ci` runs `--cost fast,slow --quick --tier slice`;
- `qa:nightly` runs `--cost fast,slow --tier v1`, while 25 §7.2's sharded `--cost nightly --shard i/4` job runs the `nightly` passes, so the two calls share no pass;
- `qa:fast` runs `--changed HEAD --cost fast`.

Each also passes `--json reports/adv/check/<script>.json` (§3.3).

**Passes, in order.** Each pass's rules, cost and budget stay with its owner, and 25 §4.2's table holds most of them; QA owns only `types` and `lint`.
1. **`types`** **new** (`env: 'node'`, `fast`, inputs `src/**/*.ts` and `tsconfig.json`), in `check/tsc.ts` because `check/types.ts` holds 25's shapes: `tsc --noEmit`, failing only on diagnostics under `src/adventure/` until the rest of `src/` is clean.
2. **`lint`** **new** (`env: 'any'`, `fast`, inputs `src/adventure/**` and `public/adv/**`):
   - §3.2's node-safe rule;
   - no `TUNE` write (`/\bTUNE(\.\w+|\[[^\]]+\])+\s*[-+*/]?=(?!=)/` over `src/adventure/**` and `public/adv/**`);
   - no `ADVR` or `ADVWA` global (02 §1);
   - no `goto` outside `dev/`.
3. **Data:** `region` (03 §8), `story` (04 §7), `gym` (05 §7), `progression` (11 §11), `people` (12 §7), `items` (15 §5.4), `audio` (20 §9).
4. **Bake:** `world` (07 §8.4), `walk` (§8), `controller` (06 §10; `slow`), `field` (17 §9), `follower` (18 §9), `encounter` (08 §13; its bot walks are `nightly`), `catch` (10 §11.4).
5. **Scripts:** `script` (14 §9, §7 here) and `dialogue` (13 §7).
6. **Then** `save` (21 §11) and `perf` (23 §12).

The slice takes ≤ 3 min with `--quick`; v1 in full takes ≤ 15 min.

## 7. Script tests

1. **VM units** (§4).
2. **14 §9's exploratory pass:** every program in skip mode against `tools/lib/adv-sim-host.mjs`, through every `ask` option and fight outcome.
3. **Beat replays** **new.** For each `BeatDef` (04 §2.2, §4.2), the headless world loads the story preset taken just before the beat (14 §8), and the bot plays it with `real` text. The replay asserts that:
   - the flags written equal `BeatDef.sets` (`tmp.*` aside), and every `unlocks` entry applies;
   - boxes stay within `budget.boxes`, and the measured stretch without input stays ≤ 20 s;
   - each reward arrives exactly once, and a reload at each commit point gives the same final flags and bag;
   - `tools/fixtures/adv-scripts/<beat>.golden.txt` matches: one line per op (`tick op args → writes`), ticks rounded to 0.5 s. `adv-check --pass script --bless s06` rewrites it after an intended change.

Slice beats S00-S13 replay in CI (≈ 20 s); v1 beats replay nightly.

## 8. Walkability

The `walk` pass runs per zone and per 03 §3.4 ability set, and restates no movement number. As 06 §9 and 25 §4.3 already say, it imports `canStep`, `hopUp` and `ledge` from `src/adventure/world/move.ts`. It also reads the avatar's radius as `MOVE.r` from `src/adventure/tune.ts` (06 §8). This is the code the controller and the bot run, so a face the avatar can hop (06 §3.3), such as a gym hop face or 17 §5.2's grotto stair, is never reported unreachable, and a change to `MOVE` moves the check with it.

1. **Forward fill** from every seam, door and `spawns.*` entry over a directed cell graph. A walk edge needs `canStep`, a hop edge `hopUp` and a drop edge `ledge`. Drops go one way, and a face or drop that all three refuse is a wall.
2. **Reverse fill** from heal points and exits. A cell reached forward but not in reverse is a **trap**, which is an error (03 rule 12).
3. **Markers.** Every `npc`, `trainer`, `pickup`, `sign`, `heal`, shot foot and anchor centre is reachable with the skills held at the map's `step` (03 §3.2).
4. **Clearance** on 06's distance field: ≥ `MOVE.r` (the avatar's radius) on reached cells; the follower class radius on main paths (18 §3.6); main paths ≥ 4 m and streets ≥ 6 m wide, sampled every 2 m.
5. **Seams.** ≥ 2 m walkable on both sides, at heights within 06 §4's seam tolerance, which the solver needs because it samples one zone's grid at a time.
6. **Region.** Zones as nodes and gated links as edges reproduce 03 §3.4, plus 04 §6's `d01.done` row.
7. **Map.** The runner writes `reports/adv/walk/<zone>.<set>.png` at 1 px per cell with `tools/lib/png.mjs` **new** (zlib + CRC-32), so the pass itself stays free of node: green reached, orange trap, red unreached walkable, grey wall, blue deep.

A 704 × 512 m zone (1.44 M cells) takes ≈ 1.5 s.

## 9. The playthrough bot

### 9.1 Parts

`src/adventure/dev/bot/` **new** is node-safe:

| File | Role |
|---|---|
| `planner.ts` | Picks a goal (§9.2), at 2 Hz |
| `pilot.ts` | Routes over `region.json` links (16 U7), then 02's zone A* on the shared step rule, with a 2 m look-ahead; times hazards with `safeWindow(seg, t)` **new** from 05's `hazards.ts` |
| `fighter.ts` | §9.3 |
| `talker.ts` | Dialogue, `ask` and menus, through `Overlay.bot` |
| `watch.ts` | Detectors, invariants, log |

The runners are `tools/adv-play.mjs` **new** (node, `createHeadless`) and `src/adventure/dev/bot-browser.ts` **new** (`?advbot=<route>`).

```ts
interface BotWorld {
  readonly tick: number; readonly mode: Mode; readonly save: AdvSave; readonly zone: string;
  player(): { pos: Vec3; yaw: number; speed: number; grounded: boolean };
  intent(i: { mx: number; mz: number; run?: boolean; hop?: boolean; use?: boolean; target?: number; send?: boolean }): void;
  near(kind: 'wild' | 'npc' | 'trainer' | 'pickup' | 'heal' | 'door', r: number): EntView[];
  pinned(): { quest: string; stage: string; map: string; at?: Vec3 } | null;   // QuestBook.pinned()
  top(): { id: string; view: BotView } | null; act(a: BotAct): void;
  fight(): FightView | null; route(to: { zone: string; at: Vec3 }): Leg[] | 'unreachable'; digest(): string;
}
type BotView = { kind: 'say'; done: boolean } | { kind: 'ask'; key: string; options: string[] } | { kind: 'learn'; mv: string; known: string[] }
  | { kind: 'evo'; to: string } | { kind: 'shop'; stock: [string, number][] } | { kind: 'menu'; rows: string[] } | { kind: 'other' };
type BotAct = { ok: true } | { pick: number } | { back: true } | { buy: [string, number] } | { forget: number | 'none' };
```

Every overlay that can block progress (16 §1) implements a dev-only `bot?: { view(): BotView; act(a: BotAct): void }`, which calls the same handlers as `input()`. Headless runs never call `draw()`.

### 9.2 Goals (first match wins)

| Goal | When | Does |
|---|---|---|
| respond | An overlay is up | `say`: advance when done (+1.5 s per box in `real` mode). `ask`: the route's answer, else 0. `learn`: forget the move with the lowest `expectedFrac`. `evo`: accept. `shop`: the route's basket |
| fight | `fight()` | §9.3 |
| survive | Party HP under 35 %, or the lead fainted | A potion (lead under 50 %, ≥ 2 left), else the nearest `spawns.heal` |
| ready | The pinned target is a fight gate and the lead is under `ace − 3` | Train in the nearest table area, ≤ 10 game minutes per gate |
| catch | A wanted species, not yet caught, within 25 m | Weaken it under 35 %; throw the best ball |
| objective | `pinned()` | Route to the marker; `use` within 2 m |
| explore | `--explore` | Pickups within 60 m of the path |

Path cost is +8 per cell within 6 m of an off-goal wild group. Charging aggressive wild Pokémon are fought (P3).

### 9.3 Fights

**Skill.** A dev-only `FieldBattleCfg.bot?: Tier` makes `begin()` build the player side with `cpu: true` and that tier, as `sim-check.mjs` does. `updateBattle` then drives that side through `cpuThink` (`battle.js` L1452), which aims, dodges and swaps by `AI_TIERS` (L2130).
- `--skill easy|normal|hard|champion` sets the tier (default `normal`). The tiers stand for 27 §2.3's personas (novice, median, skilled, expert), so the default plays as the median player that Standard targets at 0-3 badges.
- `--difficulty gentle|standard|fierce` sets the preset the journey is played on (default `standard`; 27 §6.1), so every run names the player it stands for and the settings that player chose.

**Adventure actions** go through `FieldBattle.act({ item?: [id, idx]; ball?: string; flee?: true })` **new**, which the item wheel, the quick-ball prompt and the flee rule also call (09 §3.4-§3.6). The bot:
- uses a potion under 25 % HP;
- throws a ball at a wanted target under 35 % HP;
- flees an unwanted fight after 20 s with its lead under 50 %.

### 9.4 Route files

```ts
// content/adventure/bot/<id>.route.jsonc (new)
interface RouteDef {
  v: 1; id: string; start: { preset?: string; newGame?: { name: string } }; text: 'fast' | 'real';   // start.preset: a 14 §8 story preset
  skill: Tier; difficulty?: Preset;                                     // 27 §7's types; difficulty defaults to 'standard'
  starter: string; answers: Record<string, number>; party: { catch: string[]; keep: number };
  shop: { zone: string; buy: [string, number][] }[]; gyms?: string[];
  legs?: { id: string; waypoints: [zone: string, marker: string][]; until: string }[];   // explicit paths: bench, courses
  stop: string; budgets: { gameMin: [number, number]; trainPct: number; blackouts: number; knocksPerCourse: number };
}
```

```jsonc
{ "v": 1, "id": "slice", "start": { "newGame": { "name": "WWWWWWWWWWWW" } }, "skill": "normal", "difficulty": "standard", "text": "fast",
  "starter": "machop", "answers": { "rw.1a": 0, "rw.2a": 0, "rw.3a": 0 }, "party": { "catch": ["psyduck", "mankey", "oddish"], "keep": 6 },
  "shop": [{ "zone": "t01", "buy": [["pokeball", 5], ["potion", 3]] }], "stop": "badges>=1 && gate.g1",
  "budgets": { "gameMin": [30, 90], "trainPct": 10, "blackouts": 2, "knocksPerCourse": 10 } }
```

The 12-character name puts 13 §7's worst-case `{name}` into every box.

`difficulty` reaches the save as `opt.tierShift` (27 §6.1, §7). A `newGame` run picks it, with Paced and no oath, on the New Journey "Journey rules" card (27 §6.5); a `start.preset` run writes the flag before its first tick. `--skill` and `--difficulty` override the file, and so does a matrix row (§9.6).

### 9.5 Detectors and invariants

| Finding | Rule | Severity |
|---|---|---|
| `stuck` | Under 0.5 m of progress in 3 s with intent ≥ 0.5, then 3 failed replans | High |
| `softlock` | No new flag, badge, catch, item or zone for 15 game minutes outside training | Critical |
| `unreachable` | `route()` to the pinned marker fails with the skills held | Critical |
| `fault` | Any `fault` event (02 §13) | Critical |
| `hang` | A foreground thread waits over 60 s on one op | High |
| `longfight` | A fight lasts over 300 s | Medium |

Each finding saves the story preset (14 §8), the save and the last 200 events.

**Invariants (1 Hz):**
- the avatar is on a `walk` or `interior` cell, or a deep one while surfing;
- the follower is within 30 m or in its ball;
- money ≥ 0, and bag counts are within each item's max;
- the party has 0-6 members (0 only while `!has.partner`), and `uid`s are unique;
- transforms are finite, and `caught ⊆ seen`;
- every flag change has a writer in `FlagStore.log`;
- resident zones fit `TierCfg.zones`;
- the `TUNE` hash is unchanged.

`--keep-going` continues past a failure with a console `goto`, to collect more findings in one run.

### 9.6 Runs

| Run | Where | Pass |
|---|---|---|
| `slice`, seed 1, `normal` on Standard | CI | `stop` reached; S00-S13 fire in 04 §4.1's order; no Critical or High finding; lead 12-15 at G01's door (05 §7.5); training ≤ 10 % of game time; ≤ 2 blackouts |
| `slice-gentle`: seeds 1-3, `easy` on Gentle | Nightly | As `slice` in every seed, except: ≤ 3 blackouts, training ≤ 15 % of game time, and the lead's level at G01's door is logged, not gated |
| `slice-starters`: 04 S04's six starters × 2 seeds at `normal` | Nightly | As `slice`; a starter needing more than 10 % training is a balance finding |
| `slice-real` (`text: real`) | Nightly | Game time 45-90 min; no stretch without input over 20 s |
| `slice-fuzz`: 3 seeds, `--savefuzz 0.15` | Nightly | See save fuzz below |
| `determinism`: the slice twice, seed 7, at `hard` | Nightly | Equal digests |
| `v1`: 03 §3.2's path, ≈ 25 min of wall time | Nightly | Credits; lead within ace − 3 … ace at every door and 54 ± 2 at the League gate; wild levels never more than 4 from the band's top (01 §10); ≤ 20 h of game time |
| `v1-orders`: reversed, seeded shuffle, story-late (8 badges before B2) | Weekly | As `v1`; 04 §8 holds |

**Skill and difficulty per run.** Every run plays `normal` on Standard unless its row says otherwise.
- **`slice`.** `normal` is the median persona that Standard targets at 0-3 badges (27 §2.3), so a green CI run means a median player clears the slice inside its budgets, not only a skilled one.
- **`slice-gentle`.** `easy` on Gentle is Gentle's early target, the novice (27 §6.1). It shows that a player who reads attacks late (`easy` reacts in 0.6 s) still reaches the first badge on the gentlest preset.
- **`determinism`.** It keeps `hard`, the only run that does. It compares digests, not outcomes, and `hard` thinks more often (every 0.22 s against `normal`'s 0.38 s, ± 30 %) and takes more dodges and swaps (0.6 and 0.7 against 0.3 and 0.35; `AI_TIERS`, `battle.js` L2130), so one digest covers more of the fight code.
- **`v1`, `v1-orders`.** They stay at `normal` to the credits. That is the persona Standard's main-path gates at 6-7 badges target until 27's learning gate passes (27 DB12), but one step under the skilled persona that routine fights from 6 badges and the League target (27 §2.3). There the bot may lean on 27 §6.3's struggle offer; 27 §8.3's `personas` owns the win rates (open question 6).

```jsonc
// content/adventure/bot/nightly.matrix.jsonc (new): one row per run; a row's fields override its route file's
{ "id": "slice-gentle", "route": "slice", "seeds": [1, 2, 3], "skill": "easy", "difficulty": "gentle", "budgets": { "trainPct": 15, "blackouts": 3 } }
```

**Save fuzz.** At each commit point, with probability p, the world goes through `snapshot()` → JSON → `upgrade()` → `normalise()` → `validate()` and is rebuilt from that save. The run must log no fixes, re-serialise to the same JSON except `sessions` and `playSec`, and still reach `stop`. Reloads re-seed the `rng` streams, so fuzzed runs are not digest-compared.

**Outputs:**
- `summary.json`: route, seed, skill, difficulty, `ok`, beat ticks, badges, game, wall and training seconds, fight counts and p50/p95 durations, levels at each door, money curve, autosaves, findings, digest;
- `timeline.csv`: `tick,beat,zone,lead,avg,money,deaths`;
- `log.jsonl`;
- per-beat presets in 14's `preset export` format.

### 9.7 In the browser

`?advbot=<route>&seed=N&debug` on the dev server:
- **Smoke** (≈ 15 min, every gate). Per slice beat, `beat <id>` (14 §8) loads the preset, and the bot plays the beat with frames stepped by `ADV.step(ticks)`. It records console errors (qa-harness's three hooks), node builds in fights (must be 0, from `perf.builds.sinceGo`), the fight-start stall, and one VR shot.
- **Full** (≈ 90 min, release candidates, pane visible, real rAF). New Game to `stop`, recording frame p50/p95 per zone and time at `autoScale`'s floor (01 §10.3: never under 0.8 for more than 5 s).

**Input:**
- **Keyboard:** synthetic `keydown` and `keyup` on `window`. `core.js` fills `KEYS` from `e.code` without checking `isTrusted`.
- **Pad:** a fake standard-mapping `navigator.getGamepads()`, which `INPUT.poll` and `src/game/input.ts` both read. Pad-only runs need nothing more.
- **Mouse look:** dev-only `Input.fakeLock` and `Input.nudge(dx, dy)` (§15), because scripts can't take pointer lock.

## 10. Visual regression

### 10.1 Suites

| Suite | Host | Cases |
|---|---|---|
| `kits` | `lab.html?vr=kits` | Every kit type at LOD0/1/2, 3 angles, sheets of 24 |
| `zones` | `lab.html?vr=zones` (07's renderer) | Every `shot` marker at 12:00 clear and at 21:00 |
| `people` | `lab.html?vr=people` | Every NPC preset and named look (04 §3.2), front and three-quarter, `idle` at 0.5 s |
| `followers` | `lab.html?vr=followers` | Each slice species at heel, on flat ground and on a 15° slope |
| `anchors` | `lab.html?vr=anchors` | SP1-SP3, `g01`-`g08` (both grounds), courts, `l01`; 3 cameras each, as `QA.preview()` |
| `battle` | game `?vr=battle` | The 8 Battle vs CPU arenas × 2 cameras, plus a mid-fight frame (seed 1, frame 450). It catches adventure edits to `battle3d.ts`, `camera.ts`, `kit.ts` and `toon.ts` that leak into Battle vs CPU |
| `ui`, `hud` | game `?vr=ui`, `?vr=hud` | Every overlay of 16 §1 with the fixture saves at 1536 × 864, 1920 × 1080 and 1280 × 720 (VISUAL-PLAN §4.1), with keyboard and with pad prompts; the HUD states. Phone layouts at 844 × 390 warn only |
| `fight`, `cut` | game `?vr=fight`, `?vr=cut` | Box start, item wheel, catch shake, result pages, evolution card; slice cutscene key frames |

```ts
// tools/fixtures/vr/cases.jsonc (tracked; the images are not)
interface VrCase {
  id: string; suite: string; host: 'lab' | 'game'; size?: [number, number];   // CSS px, default [1536, 864]
  setup: string[];                                 // console lines: 'preset load s06', 'time 12:00', 'weather clear', 'overlay party'
  cam?: { shot?: string; pos?: [number, number, number]; look?: [number, number, number]; fov?: number };
  settle?: number; mask?: [number, number, number, number][]; tol?: { px?: number; frac?: number; tile?: number };   // 16, 0.003, 0.08
}
```

### 10.2 Freezing a frame

A capture counts only when all of these hold:
- the `critical` and `near` lanes are done, the WarmQueue is empty, and no node was built in the last 3 frames;
- the UI clock is frozen and stepped (`ZA.frozen = true`, `ZA.step(1000 / 60)`, from `docs/ui/premium-game-ui.md`);
- time, weather, wind time and particle seeds are held, with 02's loop stepped;
- `autoScale()` is not called, so the scale stays 1;
- three's node clock is pinned by `R.freezeTime(t)` **new**. It wraps `renderer._nodes.nodeFrame.update` so `time` stays `t` and `deltaTime` 1/60 while `frameId` advances. Unwrapped, `NodeFrame.update()` reads `performance.now()`, and a second render in one node frame reuses the first picture;
- the composite is `#view3d`, then `#game`, as in `qa-harness.js` `snap()`.

### 10.3 Diff, approve, polish numbers

**Diff.** The page fetches `reports/adv/vr/base/<id>.png` and compares `getImageData`:
- a pixel differs when a channel differs by more than 16;
- a case fails when more than 0.3 % of the unmasked frame differs, or any 32 × 32 tile differs by more than 8 %. The tile rule catches local breaks, like a missing prop or an overflowing label.

It writes `<id>.png`, `<id>.diff.png` (magenta over 30 % grey) and `<id>.json` to `vr/runs/<ts>/`, then sets `window.VR_DONE`.

**Report and approve.** `node tools/vr.mjs report` builds an `index.html` of base, current and diff, failures first. `node tools/vr.mjs approve <suite|id…>` copies current over base. A missing base never passes. Baselines are per machine, so a new GPU or driver means one re-approval after a human look.

**Polish numbers.** The `people` and `followers` suites also fill `window.VR_NUMS`:
- float/sink: the lowest skinned vertex against the ground, within 3 cm on the flat and 6 cm on the slope;
- heights: within 1 % of `TRAINER_SCALE × AVATAR_FIT × look.height`;
- heel gap: 1.2-2.0 m by size class.

Outliers are listed by id. At each gate the sheets are reviewed side by side, and outliers are fixed by rule, not case by case.

## 11. Performance gates

23 owns the budgets and the bench; this section says when they gate.

| Check | Where | Pass |
|---|---|---|
| `adv-check --pass perf`, `site-size.mjs` | CI | 23 §3.5 per zone; the site fails at 950 MB, warns above 920 MB |
| `?perf&bench=slice` | Reference PC, 3 runs, median per segment | 23 §3: frame p95 ≤ 16.7 ms on high; main thread ≤ 11.3 / 12.3 ms; ≤ 350 / 450 draws. Also ≤ 10 % worse than `reports/adv/perf/base/slice.json` on the same GPU |
| Fight start | 50 starts in the bench | Stall p95 ≤ 100 ms (01 §6.6); 0 node builds from `battleIn` to the fight's end |
| Loading | Bench start | Continue ≤ 15 s warm, ≤ 45 s cold |
| Leak loop **new** | 20 T01-R01 seam crossings, 5 D01 door trips | `renderer.info.memory` within 2 % of the first crossing; ledger within 5 MB (the 951629bc class) |
| Soak `?perf&soak=120` | v1 gate | No fault; < 15 % growth from minute 10 to 120 |

**Bench route.** It becomes a `RouteDef` with only `legs`, driven by the same pilot; 23's `content/adventure/bench/slice.json` keeps its path.

**Results.** Each records GPU (from the WebGPU adapter), backend, tier, scale and build, and is compared only with a base from the same GPU and tier.

## 12. Save tests

21 §11's pass runs in CI. Added here:
- **Bot fixtures.** `adv-play --fixtures` writes `tools/fixtures/adv-saves/{slice-start,slice-s06,slice-end}.json` (at S01, S06 and S13) and a `v1-gNN.json` after each badge. `v1-full.json` stays synthetic. Fixtures regenerate only with `--bless-fixtures`.
- **Golden upgrades.** For every `v` below `SAVE_V` and `cv` below `SAVE_CV`, `<name>.v<k>.json` through `upgrade()` and `normalise()` equals `<name>.v<k>.golden.json`, including `fixes[]`.
- **Schema freeze.** From 21 §6.1's freeze, `tools/fixtures/adv-saves/schema.hash` holds a hash of `validate()`'s shape table. A shape change fails unless it comes with a `SAVE_V` bump, a `normalise()` default and a fixture.
- **Play after migrating** (nightly). Each fixture loads headless, the bot plays 10 game minutes, then saves and reloads. The second load must log no fixes.
- **`.sav` files** (the 2D L398-L423 cases):
  - both crypto paths seal and open both ways;
  - a changed character in the salt, IV, ciphertext or tag is rejected;
  - a `KENORA-SAV1` file gets 21 §7's message.
- **`saves.selftest()`** (21 §11.12) runs at every gate.

## 13. Manual playtests

### 13.1 Gates

| Gate | When | Required |
|---|---|---|
| G0 Walkable | One zone streams; a field fight starts in place | L0-L3 for that zone; 13.2 items 1 and 4 |
| G1 Slice content-complete | Every slice beat is scripted | CI and the nightly green; VR baselines approved; 13.2 |
| G2 Slice release | 01 §10's slice criteria | G1, the bench, the full browser run, 13.3 |
| G3 Gym pack (×7) | Each v1 town, its routes and gym | The nightly `v1` up to that badge; 13.4 |
| G4 v1 release | 01 §10's v1 criteria | All the above, the soak, `v1-orders`, 13.3 |
| G5 Post-game | Per feature | Its own checks (e.g. 22's `link-check.mjs`) |

The gate names are QA's own; a roadmap section may rename them.

### 13.2 Slice checklist (one tester, ≈ 3 h)

1. **Start.** Loading ≤ 45 s cold; the cold open skips with a 1 s hold (04 S00); Continue ≤ 15 s warm.
2. **Critical path.** S00-S13 on keyboard and mouse at 1536 × 864, with the timing log on.
3. **Pad only.** S04, S06, S08 and G01, showing pad glyphs only.
4. **Fights.** Every slice trainer; a catch of each species seen; one deliberate blackout (`lastHeal`, −10 % money, the beat re-arms).
5. **Interruptions.** Close the tab while walking, in a fight, in S06 and in a menu. At most 120 s are lost; fights restart from the pre-fight save.
6. **Saves.** Export, delete, Restore, import; the two-tab takeover (21 §4.2).
7. **Text.** `?textcheck` with a 12-character name at 1280 × 720.
8. **Settings.** Slower gym hazards, calm mode, invert Y.
9. **Originality.** Names, places, signs and tracks checked against `tools/adv/banned-names.txt` and by reading (01 §10.9).
10. **Polish.** The `people`, `followers` and `zones` sheets reviewed side by side.
11. **Other modes.** `docs/improve/bug-audit.md`'s regression checklist in Battle vs CPU, Online and Team Builder.
12. **Phone** (secondary). Move, engage, throw, pause, save.

### 13.3 Release evidence

**Slice** (01 §10, items 1-9):

| # | Evidence |
|---|---|
| 1 | 2 testers new to the build, pad-only and keyboard-and-mouse-only, with timing logs |
| 2, 3 | The bench, plus the full browser run |
| 4 | The save pass and `slice-fuzz` |
| 5 | CI, the fingerprint and `TUNE` tests, the `battle` VR suite and 13.2 item 11 |
| 6 | `adv-tier-check.mjs` |
| 7 | `site-size.mjs` |
| 8 | `tools/arm-clip-check.mjs` on the customiser's outputs |
| 9 | 13.2 item 9, signed off |

**v1:**

| Criterion | Evidence |
|---|---|
| Any gym order | `v1-orders` |
| League and credits | `v1`, plus one human run |
| 15-20 h | 2 testers' `playSec` |
| The wild level rule; ≥ 150 species | `v1` and the encounter pass |
| Slice saves migrate | Golden upgrades |
| ≤ 150 MB | `site-size.mjs` |
| No crash, limited growth | The 2-hour soak |
| Every slice item | Re-checked |

### 13.4 Gym packs, logs, charters, edge cases

**Gym pack checklist:**
- the course at Standard and with Slower hazards, every telegraph visible;
- both grounds;
- the keeper at 1 and at 7 badges (presets; 05 §1.4's sizes and levels);
- the town claim (04 §2.4), and the rival site or its fallback;
- VR `zones` and `anchors` approved, walk PNGs reviewed.

**Timing log.** `?playtest=<tester>` **new** logs, per beat, start, end, deaths, stuck time (30 s without moving outside menus) and menu time. Pause → Options → "Export playtest log" writes `build,tester,input,beat,start_s,end_s,deaths,stuck_s,menu_s`, which is compared with 04 §4.1's minutes. The log stays local.

**Bug-bash charters** (60 min each, at G1, G2 and G4):
1. Break the fight box at seams, doors, cliffs and pool edges.
2. Press Esc, Alt+Tab, hide the tab and unplug the pad in every 02 §4 mode.
3. Softlock D01 with no healthy party member.
4. Fill the party and box, catch, then save under `?fault=save:quota@1`.
5. Two tabs, then a deploy mid-session.
6. Keys held across every transition.
7. Sequence breaks: G01 before D01, missed rival sites, a skip at every `ask`.

**01 §6.7's edge cases:**

| Edge case | Test |
|---|---|
| Box placement, height range | `box.test.mjs` |
| Deep water, buildings | The `advb` and `fieldmask` tests |
| Party or box full; trainer fights can't be fled | `adv-battle-check` |
| Evolution waits for the fight's end | Bot invariant: no `evolve` during `fight()` |
| Blackouts and lost rival fights | The S06 and S08 replays |
| Two tabs, full storage, newer saves | Save pass items 12, 7 and 8 |
| Hidden tab, lost pointer lock | Charter 2 |
| A model fails to load | `?fault=model:` |

## 14. Bug triage

| Severity | Adventure examples | Rule |
|---|---|---|
| Critical | Save loss or corruption; a softlock or unreachable objective on the main path; a fault loop; a Battle vs CPU, Online or Team Builder regression; any `TUNE` change | Blocks a merge to `main`, and so the deploy |
| High | A duplicated or lost reward; a beat that doesn't fire; a fight-start stall over 250 ms on the reference PC; a visible break (missing tile, T-pose, black frame); a median under 50 fps | Fixed before the next gate |
| Medium | Floating, sinking, clipping or overflow on one path; a spawn in view | Fixed before the tier ships |
| Low | Cosmetic or latent | Backlog |

**Confidence and effort.** Confidence is Confirmed (a preset, seed or `.sav` replays it), Probable or Latent; effort is S, M or L.

**Issues.** Bugs are GitHub issues labelled `adv` plus an area (`adv:world`, `adv:battle`, `adv:save`, `adv:script`, `adv:ui`, `adv:perf`, `adv:content`, `adv:audio`, `adv:qa`), filed through `.github/ISSUE_TEMPLATE/adv-bug.yml` **new**. The template fields are build (`__BUILD__`, 21 §10), tier, input, zone and position, steps, expected, actual, severity, confidence and the bundle. The bundle carries the OT name, so the template asks the reporter to replace it.

**Bundle.** F9 → Report (dev or `?debug`) and the `fault` screen's "Export bug report" both write:

```ts
interface AdvBugReport {
  v: 1; build: string; at: string; ua: string; gpu: string; backend: 'webgpu' | 'webgl2'; tier: Tier; seed?: number;
  mode: Mode; overlays: string[]; zone: string; pos: AdvPos; clock: { day: number; hour: number };
  flags: Record<string, FlagValue>; events: AdvEvent[];        // flags ≠ def; the last 200 bus events
  faults: { where: string; msg: string; stack: string; tick: number }[];
  perf: ReturnType<typeof perf.report> | null; sav: string; shot?: string; note: string;   // sav: 21 §7 text; shot: 480 × 270 JPEG
}
```

It is at most 600 KB. Dev builds post it to `reports/adv/bugs/<ts>/`; production downloads it. Importing `sav` reproduces the state, and `seed` replays a bot run.

**Flow.** New → triaged (within 2 days) → reproduced → fixed with a test → verified on the next build. Rules:
1. A Critical or High fix adds a test at the lowest layer that would have caught it, and links it.
2. Bot findings are filed once per (kind, zone, beat).
3. Polish findings default to Medium.
4. A `TUNE` or fingerprint golden is never re-blessed without the owner's explicit OK.

## 15. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `package.json`, `.github/workflows/pages.yml` | §2's scripts; `qa:ci` between 07's bake step and `vite build`; reports uploaded on failure |
| `.gitignore` | Whitelist `tools/test/`, `tools/adv-play.mjs`, `tools/adv-battle-check.mjs`, `tools/vr.mjs` (07 and 21 add `tools/adv-check.mjs` and `tools/fixtures/`; `tools/lib/` is whitelisted today) |
| `vite.config.ts` | `/__save` accepts `jsonl`, `csv`, `html` |
| `tools/qa-harness.js` | `snap()` posts to `/__save?name=qa/<name>.png`, keeping QA output out of `public/` |
| `src/lab.ts` | A `?vr=<suite>` branch importing `./adventure/dev/vr-lab` behind `import.meta.env.DEV` |
| `src/engine/renderer.ts` | Dev-only `freezeTime(t \| null)` |
| `src/game/input.ts` | Dev-only `Input.fakeLock` (makes the `pointerLocked` getter true) and `Input.nudge(dx, dy)` (adds to the `mousemove` deltas) |
| `public/sim/*.js`, `public/ui/{core,ui,online}.js`, `index.html` | None |
| `tools/{sim-check,terrain-check,balance-check,build-roster}.mjs` | Move onto `loadClassic` (§3.1) when next edited; no rule, argument or output format changes |
| 02 §2, §7, §13 | The node-safe rule; console `bot <route>` and `vr <suite>`; `?seed=N`; the dev boot deep-freezes `TUNE`. 14 §8's VM `step` clashes with 02's `step(ticks)`, which 05, 08 and 10 use: rename the VM's to `next` |
| 09 §2.2, §9 | `FieldBattle` takes a `BattlePresenter`; adds `FieldBattleCfg.bot?: Tier`; `FieldBattle.act()` becomes the one entry for items, balls and fleeing |
| 05 §1.2; 13 §3.4 | `hazards.ts` exports `safeWindow(seg, t)`; `textTime(box)` is exported pure |
| 14 §9; 16 §1; 21 §11; 23 §12 | Beat replays and golden transcripts join the script pass; blocking overlays implement `bot`; fixtures come from `adv-play`, with golden upgrades and the schema hash; the bench route becomes a `RouteDef` keyed by GPU |
| 25 §2.1, §9; 27 §8.2, §9 | One classic-script harness: `tools/lib/sim-ctx.mjs` `loadClassic()` (§3.1), which takes over 25's `SEED` and `SIM` defaults and 27's per-frame `BODYV3D`. `tools/lib/sim-vm.mjs` (`simVm()`) and `tools/lib/simvm.mjs` are not created; `build-roster`, `sim-check`, `terrain-check`, `balance-check` and `adv-balance` import `loadClassic` |
| 25 §3.1, §4.5-§4.7, §7.1, §9 | No `tests/adv/`. Its tests join `tools/test/` (§4; `save.test.mjs` becomes `tools/test/save/`), and `adv:test` runs §2's `test` script; 25 §4.7's browser scenarios move to `tools/fixtures/scenarios/`, and the `checks` job's sparse checkout drops `tests` |
| 25 §4.1 | `Pass.run()`'s options gain `quick?`, `tier?` and `bless?` (§6). `--cost` also takes a comma list (`fast,slow`) |
| 25 §4.3; 07 §3.2, §8.2 | The walk pass's clearance, 07's editor walk capsule and the avatar's collision radius are `MOVE.r` (0.38 m, 06 §8), not 0.35 m |

**New files:** `tools/lib/{sim-ctx,png}.mjs`; `tools/test/**`; QA's passes `src/adventure/check/{tsc,lint}.ts` (beside 25 §9's other passes); `tools/adv-play.mjs`; `tools/vr.mjs`; `tools/fixtures/{sim,vr,adv-check,adv-scripts,adv-saves,scenarios}/`; `src/adventure/dev/{headless,faults,vr-lab,vr-game,bot-browser}.ts` and `dev/bot/*`; `content/adventure/bot/*.route.jsonc` and `nightly.matrix.jsonc`; `.github/workflows/qa-nightly.yml`; `.github/ISSUE_TEMPLATE/adv-bug.yml`.

## Assumptions

1. CI keeps Node 22 with `--experimental-strip-types`; `node --test` takes globs and isolates files by process.
2. 02's systems run without three once presentation sits in the excluded folders; 02 §2, 06 §10 and 14 §9 already assume parts of this.
3. `cpuThink` drives side 0 when it is built with `cpu: true`, as `sim-check.mjs` and `terrain-check.mjs` do today.
4. Chrome lets a page replace `navigator.getGamepads`, and the game's key listeners accept synthetic events (they read `e.code`).
5. three r187's `NodeFrame` (`time`, `deltaTime`, `frameId`, `update()`) and `renderer._nodes` stay as read in `node_modules`.
6. Scheduled Actions on a public repo are free, and the nightly fits the 6-hour job limit.
7. The UI's fake clock (`ZA.frozen`, `ZA.step`) lands before the first `ui` baselines.
8. No roadmap section exists, so G0-G5 are this section's names. The reference PC is the owner's desktop.
9. Whether `src/` passes `tsc` today is unknown, hence the `types` pass's path filter.
10. 27 §2.3's persona mapping (`easy` ≈ novice, `normal` ≈ median) is a placeholder until 27 §8.4's playtest fit. The bot's default skill and the `slice-gentle` skill follow any refit.

## Open questions

1. Should `qa:ci` gate every deploy (recommended, since the adventure edits shared battle files), or only adventure changes?
2. Public GitHub issues for adventure bugs, or a private list?
3. Are machine-local VR baselines acceptable, or should a small tracked set (≤ 5 MB) exist?
4. May the headless nightly run on GitHub Actions?
5. When may heavy local suites use the owner's PC: on request only, or at set hours?
6. Should the `v1` runs follow Standard's persona schedule (27 §2.3: `normal` to 3 badges; `hard` from 6 for routine fights and the League, while the bot meets DB12's 6-7 gates at `normal` until the learning gate passes) instead of `normal` throughout? The schedule tests 27's learning assumption; `normal` throughout tests a player who never improves.
7. With an open starter choice (04 Q2), which species should the starter matrix cover?
8. Should 14's VM `step` become `next`, or 02's loop command become `tick`?
