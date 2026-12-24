# Adventure mode, section 25: Tooling and content pipeline

Section 25 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers how content reaches the live site: data import, authoring tools, checks, asset optimisation, debug tools and CI. It adds no game rule: each check enforces another section's rule and cites it ("01" to "29"). **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| T1 | Runners | Node ESM check scripts in the `sim-check.mjs` style; unit tests on the built-in `node:test` | No new dependency |
| T2 | One checker | Every check is a pass of `tools/adv-check.mjs` with one `Finding` shape. Pure passes in `src/adventure/check/` also run in the zone editor | Editor and CI agree |
| T3 | Generated files | Small text that code imports is committed and guarded by `--check`. Zone bakes, built from tracked sources, are CI-built and gitignored (07 W3). Outputs of tools with private inputs (kits, balls, the item atlas, the avatar, music) are committed binaries, which land only in milestone commits under §7.3's history budget | Reviewable diffs. Zone edits add nothing to history; each committed re-encode adds its full size to the 786.8 MiB already reachable |
| T4 | Tool privacy | Tools are path-free: no absolute path, no account name. Outside inputs come from env vars with relative defaults, as `POKESOLO_ASSETS` does in `vite.config.ts`. Every tool is tracked; a missing source prints `skip:` and exits 0 | CI can run every tool |
| T5 | PokeAPI | One pinned commit, one cache and one RFC 4180 reader. Game text and mainline locations are refused | Reproducible; the region stance |
| T6 | Determinism | Headless checks seed the sim's `Math.random`, and failures print `SEED=` | A red run replays locally |
| T7 | Gate | `deploy` needs `checks` and `build`, which run in parallel. A red run keeps the last site live, and pushes are never refused | No added push-to-live time |
| T8 | Lanes | `fast` on every push and PR (≤ 6 min); `slow` on demand; `nightly` as jobs of 29's `qa-nightly.yml` (03:30 UTC): bots, long sims, data drift | Long sims stay off the deploy path; one nightly workflow |
| T9 | Browser tests | Unattended, but run locally only | Hosted runners have no GPU |
| T10 | Debug | One command registry for the console, F9 panel, scenarios and tests. `?debug` lazy-loads it, and state changes taint the save | One implementation; honest bug reports |
| T11 | Saves | 21's save modules and fixture folder (`tools/fixtures/adv-saves/`); golden fixtures for each `v` and `cv`, frozen by hash | Old saves keep migrating; one save codebase |
| T12 | Local cost | Hooks and the dev watcher never bake or simulate | Sub-second feedback |

## 1. Pipeline

Today every generator (`build-roster`, `import-sim`, `compress-models`, `slim-models`, `home-webp`, `deploy-ignore`, …) and check (`sim-check`, `terrain-check`, `balance-check`) runs by hand. CI (`pages.yml`) only runs `npm ci` and `vite build`. With about 25 new tools and 80 zones, one bad row would ship unseen.

```
sources ─> generators ─> committed outputs ─┬─> checks: adv-check fast ∥ node --test ∥ seeded sim-check, terrain-check ─┐
                                            └─> build:  adv-bake ─> vite build (+ advJsonc) ─> size gate ──────────────┴─> deploy
```

| Output | Generator | Inputs | Stored | Cap |
|---|---|---|---|---|
| `public/adv/pokedata.js` (ADV_DEX v2) | `build-adv-dex.mjs` (11 §9) | `public/sim/dex.js`, `roster.json`, `progress.json`, PokeAPI | git | 600 KB |
| `tools/adv/ref/{items,growth}.json` **new** | `build-adv-dex.mjs --ref` | PokeAPI | git | 40 KB |
| `public/adv/{party,follower,temperament,savefile}.js` | `import-adv.mjs` (02) | `../COMMS/PokeArena` (env `PA2D`) | git | — |
| `flags.gen.ts`, `tools/adv/*.schema.json` | `adv-gen.mjs` (14 §9) | TS types, story, quests, zones | git | — |
| `public/adventure/{zones,region}/**`, with `zones/index.json` (23 §4.1) | `adv-bake.mjs` (07) | `content/adventure/**`, `region.json`, `arenas-dev.json` | CI | 2.4 MB a zone |
| `dialogue/_hash.json` | `adv-strings.mjs` (13) | `dialogue/en` | git | — |
| Kits, `balls.glb`, item atlas | `adv-kits` (07), `adv-balls` (10), `build-adv-items` (15) | `tools/src/assets-src`, sibling rips | git | 3 MB a kit |
| `public/avatar/**` | `build-avatar.mjs` (customiser) | rips | git | 40 MB (23 §11.1, 24 §1) |
| `public/adventure/music/*.ogg`, `music.json` | `adv-audio.mjs` **new**, `music-loops.mjs` | masters (env `ADV_MUSIC`) | git | 1.6 MB a track |
| `tools/fixtures/adv-saves/*.json` (21 §11) | `adv-play --fixtures` (29 §12); `adv-fixtures.mjs` **new** for `v1-full` and `edge` | seeded bot runs; the save schema | git | 256 KB each (21 §11.4) |

## 2. Data import from PokeAPI

### 2.1 Shared libraries

```js
// tools/lib/pokeapi.mjs (new, path-free), used by build-adv-dex.mjs and build-roster.mjs
export const SHA = '<40-hex commit>';                 // bumped by hand, with the report diff reviewed
export const DIR = `tools/.cache/pokeapi/${SHA}`;     // ignored by `tools/*`; about 25 MB
export async function file(name) {}                    // fetch <SHA>/data/v2/csv/<name>.csv once; throws on DENY
export async function* rows(name, cols) {}             // streaming RFC 4180 (quoted commas, CRLF), header-mapped
export async function table(name, key = 'id') {}       // a Map, for small tables
export const DENY = /(_prose|_flavor_text|_flavor_summaries)$|^(locations?|location_|encounter|pal_park|regions|pokedexes)/;
export function dexId(identifier, alias) {}            // 'mr-mime' -> 'mrmime', else alias, else null: reported (11 §9)
// tools/lib/sim-vm.mjs (new): the vm context that sim-check, terrain-check and balance-check each build today, plus a seed
export function simVm({ seed = +(process.env.SEED ?? 1), sim = process.env.SIM } = {}) {}   // -> { ctx, getB, seed }
```

`DENY` puts the stance in code. No game text is imported, because descriptions are written fresh (15 §7). No mainline maps or encounter tables are imported either (03 G8, 08).

### 2.2 What is read

| Domain | CSVs (columns) | Output | Owner |
|---|---|---|---|
| Species | `pokemon_species` (`capture_rate, base_happiness, gender_rate, growth_rate_id, is_baby, is_legendary, is_mythical, evolves_from_species_id, shape_id`), `pokemon` (`species_id, height, weight, base_experience, is_default`), `pokemon_egg_groups` | ADV_DEX `catchRate, baseExp, growthRate, genderRatio, eggGroups, happy, baby, legendary, mythical, prevo`; roster heights and archetypes | 11 §9, `build-roster` |
| Learnsets | `pokemon_moves` (10.7 MB, streamed), `moves`, `version_groups` | `levelMoves, evoMoves, remind, egg, start`; `tm` and `tu` masks | 11 §3 |
| Evolutions | `pokemon_evolution` (34 columns), `evolution_triggers` | `evos` | 11 §4 |
| Items | `items` (`identifier, category_id, cost, fling_power`), `item_categories` (`pocket_id`), `item_pockets`, `pokemon_items` | `ref/items.json` `{ id, pocket, cost, fling }` for ids in `DEX.items` ∪ `items.json` ∪ `ADVP.ITEMS`; ADV_DEX `held` | 15 |
| Growth | `growth_rates`, `experience` (600 rows) | `growthRate` names; `ref/growth.json` (6 × 100 integers) | 11 §1 |

### 2.3 Rules

- **Pattern.** Like `build-roster.mjs`, the importer vm-loads the classic `dex.js`, reads cached CSVs, writes one JSON row per line and prints a tally. What changes:
  - the SHA is pinned (`build-roster` fetches `master`, so heights can drift);
  - inputs come from the repo (`public/sim/dex.js`), not an absolute path;
  - output has sorted keys and LF line endings, with no timestamps.
- **`--check`.** Rebuilds in memory, compares after CRLF → LF, and lists the first 20 differing keys.
- **Self-checks** (beyond 11 §9):
  - row counts are within ±2 % of the last report;
  - every roster species resolves;
  - `ref/growth.json` equals `ADVP.CURVE` at all 600 points;
  - each CSV's SHA-256 is recorded in the report.
- **Bumping `SHA`.** `--diff <old>` lists the learnset, rate and evolution changes, then reruns `adv-check --pass gym,people`.
- **Items reference.** A pocket mismatch is a warning. A price that differs from `cost` is info only, because prices are design (15 §5).

## 3. Authoring tools

### 3.1 Where things live

```
content/adventure/     zones/, kits/ (07)                                                       authored
src/data/adventure/    region, tiers, story, quests, triggers, encounters, trainers, items,     authored, bundled
                       assets (the ledger, 24 §2), save-remap (21 §6.3), …
public/adventure/      scripts/**.jsonc, dialogue/<lang>/ (13, 14)                              authored, served
                       kits/ balls/ ui/ music/                                                   built from private sources, committed (T3)
                       zones/ (with index.json, 23 §4.1), region/                                CI-built, gitignored
src/adventure/check/   passes: pure, erasable TS                                                 node and the editor
tools/                 adv-*.mjs, build-adv-*.mjs; adv/ (schemas, ref/, banned-names.txt, waivers.json); lib/;
                       fixtures/adv-saves/ (21 §11, 29 §12)
tests/adv/             *.test.mjs, scenarios/*.json                                              new
```

### 3.2 Lab modes and dev routes

07 §3.2 specifies the zone editor. `src/lab.ts` runs a shared preamble (renderer, `View`, OrbitControls, three lights), then an `if / else if` chain: `?glb`, `?sv`, `?compare`, `?strip`, the species viewer, `?megas`. The new modes go first, behind one static dynamic import that folds away in production builds:

```ts
if (import.meta.env.DEV && ['zone', 'kit', 'look', 'anchor'].some((k) => q.has(k)))
  await (await import('./lab/dev/index')).run({ R, view, scene, camera, controls, sun, q });   // drops the preamble's lights and grid
else if (q.get('glb')) { /* unchanged */ }
```

| Mode | Shows (QA shots go to `reports/adv/qa/` via `/__save`) |
|---|---|
| `?zone=<id>` | 07's editor. Its Checks panel runs every `env: 'any'` pass for the zone in a worker |
| `?kit=<id>` **new** | Contact sheet of the kit's types (the `?sv` grid): colliders, pivots, door points, triangles and draw calls |
| `?look=<character>` **new** | A 04 §3.2 look, `p0` beside `p2`, on the customiser turntable with the 8 trainer clips |
| `?anchor=<id>` **new** | A set piece from `src/data/arenas-dev.json`, built through the battle's `buildArena` |

`devTools()` in `vite.config.ts` keeps `/ext`, `/__save` and `/__bake`, and gains three routes:
- `/__adv` (07), which answers a stale base hash with 409;
- `/__adv/check?pass=&zone=` **new**, which runs any pass in the server process and returns `Finding[]`;
- the HMR events `adv:data` (02) and `adv:check` **new**, which pushes findings to open tabs.

### 3.3 Tables and scripts

All tables stay JSON and scripts stay JSONC, edited in VS Code. v1 builds no table UI.
- **Schemas.** `adv-gen.mjs` (14 §9) also emits a JSON Schema for each data type.
  - It reads `src/adventure/**/types.ts` with the TypeScript compiler API, which the installed `typescript` 5.9 provides, so the TS types remain the one source of truth.
  - JSDoc tags such as `@min` and `@max` add bounds.
  - Enums that depend on data (flag keys, ids, spots) are read from the data, as 14 does for scripts.
- **Mapping.** `.vscode/settings.json` **new** maps the schemas onto `src/data/adventure/*.json`, `content/adventure/**` and `public/adventure/scripts/**`.
- **On save.** `advDev()` **new** is a serve-only Vite plugin, debounced by 300 ms. It reruns `adv-gen` when a type, FlagDef or zone changes (≤ 0.3 s), runs the file's fast passes (≤ 50 ms) and sends `adv:check`. The game shows a red pennant with the count. Slow passes never run on save.

### 3.4 Worked example: a new trainer on R02

1. Add a `trainers.json` row; on save, the people pass prints its team at 0-8 badges.
2. Place a `trainer` marker in `lab.html?zone=r02`; the cone shows red where `cutBox` stays under 35 % open (12 §7.3).
3. Draft lines as `"=Text"`, then run `adv-strings --extract` (13 §7).
4. Commit (the hook runs fast passes, no bake) and push (CI annotates findings).

## 4. Checks

### 4.1 Runner

```ts
// src/adventure/check/types.ts (new; erasable TS; no three, DOM or node APIs)
interface Finding {
  pass: string; rule: string;                   // owning section's numbering: 'world/R12', 'script/S6', 'walk/W3'
  sev: 'error' | 'warn' | 'info'; msg: string;
  file?: string; line?: number;                 // repo-relative; JSONC lines from parseJsonc(text, { lines: true }) (13 §7)
  zone?: string; at?: [x: number, z: number];   // zone-local metres: the editor frames it; the console's `f <n>` goes there
  key?: string;                                 // the flag, id or dialogue key at fault
}
interface Pass {
  id: string; env: 'any' | 'node'; cost: 'fast' | 'slow' | 'nightly';
  inputs: string[];                             // globs: --changed and the watcher choose passes by them
  run(src: Src, o: { zone?: string; seed: number; release: boolean }): Promise<Finding[]>;
}
interface Src { text(p: string): string; json<T>(p: string): T; bytes(p: string): Uint8Array; list(glob: string): string[] }   // fs, or fetch + unsaved edits
```

**Flags:** `--pass`, `--zone`, `--cost fast|slow|nightly`, `--changed <ref>`, `--jobs` (2 locally), `--seed`, `--release`, `--json`, `--gh`, `--shard i/n`, `--stats`.
- **`--gh`.** Annotates the first 10 errors and 10 warnings. The job summary lists every finding and the stats: species and Grade A share per band, boxes per beat, bytes per zone.
- **Exit codes.** 0 means clean or warnings only, 1 an error, 2 a crashed pass. A crash prints its stack, and the other passes still run.
- **`--release`.** Also refuses `"=Text"` literals (13), dev-only rows and expired waivers.
- **Waivers.** `tools/adv/waivers.json` holds rows `{ pass, rule, file?, key?, why, until: 'slice' | 'v1' }`. Each needs a `why`, and it lapses once `tiers.json`'s new `current` field passes `until`.
- **01's `adv-tier-check.mjs`.** Wraps `--pass tier`.

### 4.2 Passes

| Pass | Rules from | Cost | Budget (CI, 4 workers) |
|---|---|---|---|
| `world` | 03 §8 rules 1-11, 07 §8.4, 07 §13 caps. 07's `adv-bake --check` becomes `world` + `walk` | fast | ≤ 2 s a zone |
| `walk` **new** | §4.3 (03 rule 12, 06 §10.3, 07's markers and rooms) | fast | ≤ 1.5 s a zone |
| `controller` | 06 §10: intent bot, tunnelling, camera poses | slow | ≤ 20 s a zone |
| `encounter`, `people`, `gym` | 08 §13, 12 §7, 05 §7. Their bot walks, `balance-check --adv` and course bots run nightly | fast | ≤ 25 s |
| `catch`, `progression`, `items` | 10 §11.4 (throws nightly), 11 §11, 15 §5.4 | fast | ≤ 15 s |
| `story`, `script`, `dialogue` | 04 §7, 14 §9, 13 §7; §4.4 | fast, slow | ≤ 50 ms a file; ≤ 60 s |
| `battle`, `fights` | 09 §11 (`adv-battle-check.mjs`); 07 §8.4 `--fights` (50 boxes a zone) | nightly | ≤ 8 min; ≤ 30 s a zone |
| `tier`, `docs` | 01 §7.3 `tiers.json` plus the additions from 03, 04, 05 and 15; 03 §2's maps equal `adv-region-ascii.mjs` output | fast | ≤ 2 s |
| `save`, `asset` | 21 §11 and 29 §12, wired in §4.5; 24 §2, wired in §5.2 | fast | ≤ 25 s |
| `origin` | 04 §7 rule 6 (banned names) over every string and id; 07's `lg` aliases; §5.2's sources; §2.1's `DENY` | fast | ≤ 5 s |

The fast lane over v1's ~80 zones takes ≤ 5 min.

### 4.3 The walk pass

The walk pass checks reachability on the baked zone. It imports the controller's own step rules (`canStep`, `hopUp`, `ledge` from `src/adventure/world/move.ts`, 06 §9) rather than copying them.
1. **Clearance.** A Euclidean distance transform over `!walk` cells and collider circles (07 §8.2). The avatar needs ≥ 0.35 m (its radius); NPC routines need ≥ 1.0 m (06's 2 m passages).
2. **Graph.** Moves go to 8 neighbours, diagonally only when both sides pass. Each move is a walk, a hop or a one-way drop.
   - `deep` cells need surf; materials 24, 22 and 23 need climb, `k_shears` and `k_pick`.
   - Gate strips need their `Gate[]` (03 §7, 04 §6).
3. **Region.** Zones join through seams (passable on both sides within 1 cell) and paired doors with a passable `out` (07 §9).
4. **Ability sets.** For each row of 03 §3.4, with 04 §6's `d01.done`, the reachable `MapDef`s must equal `region.json` `reach` (**new**, `{ held: Gate[]; maps: string[] }[]`). An extra map is a sequence break; a missing one, a soft lock.

| Rule | Error when |
|---|---|
| W1 | A marker, anchor centre, spawn point (08) or door `out` is impassable, or unreachable from the zone entry under its map's gates |
| W2 | A pickup or trainer needs a key the reach table doesn't hold at its map's step |
| W3 | A reachable strongly connected component can't reach a seam, a door or a heal point (03 rule 12's pocket) |
| W4 | A main-path cell (07 `Path`) has under 1.0 m of clearance, so the path is under 2 m wide (03 rule 7 authors 4-6 m) |
| W5 | Seam cells disagree across zones |
| W6 | Warning: over 0.5 % of `walk` cells are unreachable |

An 800 × 200 m route has 640,000 cells: the transform plus six fills over typed arrays take about 0.3 s. `--png` writes `reports/adv/walk/<zone>.png` at 1 px a cell, for the editor and the `walk` overlay.

### 4.4 Script lint

14 §9 (S1-S10), 13 §7 and 04 §7 own the rules. The tooling adds:
- **First error only.** A file with an S1 shape error skips the other rules, so one typo prints one error.
- **Files.** `id` equals the file stem. The group is `story`, `npc/<zone>`, `sign/<zone>`, `gym`, `sys` or `global`, and ids are unique across groups.
- **Keys.** Every referenced key exists in `en`. An unreferenced key is a warning.
- **Coverage.** 14's `adv-sim-host.mjs` writes `reports/adv/script-coverage.json`. Unreached ops are S10 warnings.
- **Speed.** A single file checks in ≤ 50 ms. S6 and S9 over v1's 260 files take ≤ 60 s. S9 writes `story-presets.json` (14 §8).

### 4.5 Save migration tests

21 owns the save code and its checks (21 §9, §11), and 29 §12 adds bot fixtures, golden upgrades and the schema hash. This section wires them into `adv-check` and CI, and adds the cases neither lists. The save pass, `adv-fixtures` and the game share 21's pure modules; nothing here has its own schema file:

| Module (`src/adventure/core/save/`, 21 §9) | Used here for |
|---|---|
| `schema.ts`: `SAVE_V` and `SAVE_CV` (both 1 today), `AdvSaveV1`, `AdvMon` | Fixture shapes; the version stamps the freeze watches |
| `migrate.ts`: `MIGRATE` (v → v + 1) and `upgrade()`, which then applies `src/data/adventure/save-remap.json` (21 §6.2-§6.3) | Chained upgrades of every older fixture |
| `normalise.ts`, `validate.ts` (21 §2.2, §3.3) | Repairs logged to `fixes[]`; the shape, range and `Number.isFinite` checks before every write |
| `savfile.ts` (21 §7) | `.sav` sealing over `window.ADVS`, magic `PA3D-ADV1` |

**Fixtures** live in `tools/fixtures/adv-saves/` (21 §11):
- **Checkpoints.** `slice-start`, `slice-s06`, `slice-end` and one `v1-gNN` per badge, written by `adv-play --fixtures` and rewritten only with `--bless-fixtures` (29 §12).
- **`v1-full`** (synthetic, from `tools/adv-fixtures.mjs` **new**): 6 in the party and 240 boxed (8 full boxes), 500 flags, 971 species seen, 200 `beat` rows, every item at its `ItemDef.max`, money 9,999,999. It must stay ≤ 256 KB (21 §11.4); 21 §2.5 estimates 141 KB.
- **`edge`** (synthetic, same tool): a 12-character non-Latin nickname, `shiny` and `scale` (08), a pending `evo` (11), `pending` pages (09), and orphan, retired (14's `dead`) and stray `tmp.*` flags.
- **Older versions.** When `SAVE_V` or `SAVE_CV` rises, each fixture stays as `<name>.v<k>.json` beside its `<name>.v<k>.golden.json` (29 §12).

`tests/adv/save.test.mjs` runs 21 §11's cases 1-11 under node on `backend-mem` (case 12 is the browser's `saves.selftest()`) and 29 §12's golden upgrades over every fixture of every version, plus:
1. **Migration.** `upgrade()` reaches `SAVE_V` and `SAVE_CV`, and the result passes `validate()`. A second `upgrade()` and `normalise()` log no step and no fix.
2. **Byte-stable round trip.** A fixture written and reopened through `backend-mem` comes back byte for byte as sorted-key JSON, which 29 §9.6's save fuzz relies on.
3. **`.sav` files** (21 §7, §11.11). Sealing and unsealing returns the same save. Each of 64 one-byte flips is rejected. A foreign magic line and a `KENORA-SAV1` file get 21 §7's messages. Node 22's `crypto.subtle` runs the browser path, and `ADVC` the fallback.
4. **Newer saves** (21 §3.4). A record at `v: SAVE_V + 1` or `cv: SAVE_CV + 1` opens as `newer` with no fallback to older gens, and the stored record is left untouched.
5. **Remaps** (21 §6.3, which replaces 14's `flag-renames.json`). Every `save-remap.json` row applies, and applying the file twice equals once. A retired flag key (`to: null`, 14's `dead`) is kept as an orphan for two more `v`.
6. **Ids.** Every id in every fixture resolves or is remapped by a `save-remap.json` row. An id that does neither survives a load and a write unchanged (21 D6), and nothing throws.
7. **2D cases.** The 2D `adv-check.mjs` cases pass (01 §10.4, 21 §11.11).

**Freezing.** From 21 §6.1's freeze at the slice's first public build (until then v1 changes in place and fixtures are re-blessed freely):
- `tools/fixtures/adv-saves/schema.hash` holds a hash of `validate()`'s shape table (29 §12), so a shape change without a `SAVE_V` bump, a `normalise()` default and a fixture fails;
- `tools/fixtures/adv-saves/frozen.sha256` **new** hashes every older-version fixture and its golden. Raising `SAVE_V` or `SAVE_CV` without `adv-fixtures --freeze` fails the `save` pass, and so does editing a frozen file.

### 4.6 Unit tests and sim regressions

`node --experimental-strip-types --test tests/adv/*.test.mjs` runs in ≤ 30 s. It covers:
- 14's expression grammar and VM segments;
- 07's PA3G and PA3P round trips, including the −128 escape and ≤ 1.5 cm at 960 m;
- `cutBox` mask mapping, shrink and timing;
- `FixedLoop`;
- 10's golden odds and 11's curves;
- the JSONC line map;
- §4.5.

Sim regressions (01 P1):
- **Seeding.** `simVm()` sets `ctx.Math = Object.create(Math)` with `random` swapped for mulberry32. `battle.js` calls `Math.random` 45 times and `core.js` twice, and neither reads a clock, so a seed fixes a fight.
- **Baseline.** `tools/adv/ref/sim-baseline.json` holds seconds per KO (`sim-check 20`, seeds 1-3) and eDPS per archetype (`balance-check --cpu 40`). After 09's and 08's sim patches, the nightly allows ±5 % and ±3 %.
- **`TUNE`.** `adv-battle-check` asserts `TUNE` is unchanged after 200 fights (`DMG_SCALE` 0.5), and `origin` greps adventure code for writes to it.
- **Timeouts.** `sim-check` now fails on a timeout.

### 4.7 Browser scenarios (local)

`tools/adv-qa.js` **new** is injected like `qa-harness.js`. It runs `tests/adv/scenarios/*.json`: console commands plus `until` conditions. The rAF loop is stubbed and frames are stepped by hand, with `nodeFrame` advanced before warm-up renders and captures taken at 1536 × 864.

| Scenario | Pass |
|---|---|
| `slice-smoke` | New game → S04 → wild `win` → save → reload: party, flags and position equal |
| `fight-stall` | 50 engagements: start stall p95 ≤ 100 ms, no node builds at `battleIn` (01 §6.6) |
| `zone-walk` | Every slice zone at bike speed: ≤ 3 resident zones, no fallbacks |
| `soak` | 20 min (slice), 2 h (v1): `autoScale` ≥ 0.8, heap growth < 15 % (01 §10) |

## 5. Asset optimisation

### 5.1 Steps per asset class

| Class | Steps | Target |
|---|---|---|
| Pokémon models (no new species or clips, 01 §6.5) | HOME and original rigs: `compress-models.mjs` (keeps attributes and materials, quantises skins, meshopt). SV and p3d: `slim-models.mjs` (resample and meshopt, or `--level lossless`; written only at ≥ 8 % saving). Then `deploy-ignore.mjs` | As today |
| HOME sheets (a new species only) | `fetch-home` PNG → `home-webp.mjs` (lossless WebP, bindings repointed) | About 60 % smaller |
| Kits (07 §3.3) | `adv-kits.mjs`: `lib-merge.mjs`'s `Bake` bakes transforms, merges by material, writes WebP ≤ 512 px (1,024 for building modules) and meshopt. `glbmats.mjs` and `glbtris.mjs` report | ≤ 3 MB; unique-building kits ≤ 1.5 MB |
| Balls, avatar parts | `adv-balls.mjs` → `slim-models.mjs`; `build-avatar.mjs` → `avatar-check.mjs`, `arm-clip-check.mjs` | 0.2 MB; ≤ 40 MB, the customiser's cap (23 §11.1, 24 §1) |
| UI art | `sharp`: palette PNG (≤ 64 colours), the item atlas (15 §6), a `map.png` per zone | ≤ 60 KB; ≤ 120 KB |
| Music, ambience | `adv-audio.mjs` **new** (local, ffmpeg): Ogg Vorbis q 2 (about 96 kbps). Loudness matches the battle tracks, so the zone → fight crossfade (01 §8) doesn't jump. True peak ≤ −1 dBTP; ambience 12 dB lower. Then `music-loops.mjs` and `audio-meta.mjs` (`docs/improve/audio-audit.md` §7.10) | ≤ 1.6 MB a track |
| Scripts | `advJsonc()` **new**: a build-only Vite plugin that minifies `dist/adventure/**/*.jsonc` and keeps the file names | — |
| Zones | 07 §2.4-2.5: delta-coded heights, gzip | ≤ 2.4 MB |

### 5.2 Asset ledger and the asset pass

The adventure has one asset ledger: 24's `src/data/adventure/assets.json` (24 B1, §2), one row per asset. 24 owns the rows and their planning fields. This section adds the three fields the generators write, folds 24's six checks into the `asset` pass (24's `adv-check --assets` is `--pass asset`), and adds the format, budget and roster rules.

```ts
// src/data/adventure/assets.json (24 §2, new). 24 writes the plan; the generator named in `tool` fills the last line
type License = 'CC0' | 'CC-BY' | 'own' | 'lgpe-generic' | 'roster' | 'cleared' | 'rip' | 'pokesprite';   // 24's union plus 'pokesprite'
interface AssetRow {
  id: string; kind: AssetKind; tier: 'slice' | 'v1' | 'post'; status: Status;   // AssetKind and Status as in 24 §2
  license: License; credit?: string;   // CC-BY needs a credit line in public/CREDITS.txt
  src: string;                         // repo- or sibling-relative, or 'pack:<pack>/<item>'; never absolute
  out?: string;                        // under public/; a folder when it ends in '/' ('avatar/'); 'code' rows have none
  mb: number; effort: 'S' | 'M' | 'L'; users: string[]; needs?: string[]; ok?: true;
  tool?: string; bytes?: number; sha1?: string;   // new: the generator ('adv-kits', 'adv-audio', 'build-avatar', …) and its committed `out`; absent on 'code', 'bake' and 'roster' rows
}
```

- **Writers.** A generator rewrites `tool`, `bytes` and `sha1` on the rows whose `out` it writes. It never adds or drops a row: a new output needs a planned row first, so the bill can't drift from what ships (24 B1). Species rows stay generated from the spawn and team tables (24 §5.1).
- **Folders.** For an `out` that ends in `/`, `bytes` is the folder's total and `sha1` hashes its sorted `<sha1> <path>` lines. A kit's `.json` (07 §2.6) rides on its `.glb` row and is checked by the kit-format rule.

The `asset` pass fails when any of the following holds.
- **Files and ledger** (24 check 1). A `have`, `disk`, `own` or `bake` row's `out` is missing after the bake, or measures over 1.1 × `mb`. A committed file under `public/adventure/` or `public/avatar/` is covered by no row, or its size or SHA-1 doesn't match its row (hand-edited, or its tool wasn't rerun).
- **Budgets** (24 check 2). A tier's rows sum past `tiers.json` `budgetMB` or 24 §14's per-line caps. A type exceeds `tools/adv/budgets.json` (detail ≤ 1,000 triangles, far ≤ 6,000, near ≤ 12,000, ≤ 4 materials), or a kit exceeds its cap. The whole site is §7.3's.
- **License** (24 check 3). A kit's licence is off 07 W11's whitelist, a `CC-BY` credit is missing from `public/CREDITS.txt`, or a `cleared` or `rip` row lacks `ok`. Each value is allowed only for:
  - `lgpe-generic`: 07's 11 generic props;
  - `cleared`: music the owner cleared (01 Q3);
  - `rip`: 24's generic rips, the balls and the shipped LGPE textures (24 §15);
  - `roster`: `species` rows whose `out` is a battle URL (`models/`, `assets/cry/`, `assets/sfx-move/`), never a copy (24 §15);
  - `pokesprite`: the item atlas (15 §6), with PokeSprite in `public/CREDITS.txt` (24 §14).
- **Source** (24 check 5). A row's `src` lies under `public/world/maps/`, `../PokeSolo/assets/{field-glb,LGPE-FieldMaps,LGPE-BattleMaps}`, `converted/btl_*` or `tools/src/assets-src/rips*`, or is `world/camp.glb` (03 §9, 07 §4.2, 24 §6.4).
- **References** (24 check 6). A music, ambience or SFX id that a zone, script or table names has no row (13 §6.2, 09 §8).
- **Kit format.** A kit lacks `EXT_meshopt_compression`, keeps Draco, has a texture that isn't WebP or is over 1,024 px, or has `prop_<type>` nodes that don't match its `.json` (validated from the tracked `.kit.json`, 07 §2.6).
- **Roster** (with `--roster`, in the build job, which also checks the `roster` rows that the sparse `checks` job can't see: it has no `public/models`). A HOME model breaks the rule behind `compress-models.mjs`'s "never dedup MATERIALS" comment: every `NNN_home.json` key must be a material name in `NNN_home.glb`, and textured materials must keep `TEXCOORD_0`. Only the GLB JSON chunks are read, so 971 models take about 5 s.

24 check 4 (names) runs in the `origin` pass (§4.2), which already scans every id and `out` name.

## 6. Debug overlays and the cheat console

### 6.1 Gating

- **Dev and production.** Debug is always on in dev. In production, `?debug` lazy-loads `src/adventure/dev/index.ts` (one chunk of about 40 KB) along with `window.ADV` (02 §13). Without the parameter, no debug code loads.
- **Keys.** Backquote (or F8) opens the console. F9 opens the panel: 14 §8's Story and Scripts tabs, plus Checks, World and Perf. F10 captures a repro.
- **Console.** It is a DOM `<input>`, like `?perf`'s `<pre>`: editing comes free, and it stays out of the measured frame.
  - It stops `keydown` and `keyup`, which `core.js` reads on `window` in the bubble phase (`public/ui/core.js` L115-116).
  - Opening it calls 02's `focus.suppressHeld()`.

### 6.2 Commands

```ts
// src/adventure/dev/commands.ts (new). ADV.cmd('give potion 3') runs the same registry for scenarios, tests and F9.
interface DevCommand {
  name: string; help: string;
  args: { name: string; kind: ArgKind | 'zone' | 'overlay' | 'pass' | 'preset'; opt?: true }[];   // 14 §2 ArgKind: completion
  mutates: boolean;                // taints the save (§6.4)
  modes?: Mode[];                  // 02 §4; omitted = any mode
  run(a: unknown[], ctx: DevCtx): string | void | Promise<string | void>;
}
```

| Group | Existing (02, 13, 14) | **New** |
|---|---|---|
| World | `goto`, `here`, `places`, `spot`, `shot`, `time`, `weather`, `step <ticks>` | `tp <x> <z>` (same zone, 0.25 s fade); `day +n`; `pause`; `cam free` (fly camera, world paused) |
| Party | `give`, `mon`, `heal` | `lv`, `money`, `skill`, `badge <gym>`, `dex all` |
| Story | 14 §8: `flag`, `quest`, `why`, `trig`, `script`, `bp`, `step`, `trace`, `beat <id>`, `preset` | — |
| Fights | `wild`, `spawn`, `fight <trainer>` | `win`, `lose` and `flee` end through `FieldBattle.end()`, so rewards and blackouts really run; `hp <side> <pct>`; `catch next`. None writes `TUNE` (01 P1) |
| Text, view | `say`, `cuts`, `lang`, `textcheck`; `ov`, `hud`, `events` | `perf` |
| Checks | — | `check [pass] [zone]` (node-only passes via `/__adv/check`); `f <n>` jumps to a finding; `repro` |

### 6.3 Overlays

- **Lines.** World overlays share `DebugDraw` (`src/adventure/dev/draw.ts` **new**), one 65,536-segment `LineSegments` ring rebuilt at ≤ 10 Hz. It renders after `view.render()` with `autoClear = false`, outside the post chain, so it draws as x-ray with no outlines or bloom.
- **Cells.** Cell overlays tint the terrain through a debug uniform in 07's `terrain-mat.ts` and a flags atlas (R8, 2048², 4 MB) that is allocated on first use.
- **Labels.** Up to 64, on the 2D canvas through `toScreen()`.
- **Cost.** Nothing while off; ≤ 1 ms of JS and ≤ 4 draw calls while on.

| Overlay | Draws |
|---|---|
| `grid`, `mat`, `area`, `walk` | Cell flags, materials, encounter areas; §4.3's reach for the save's ability set |
| `colliders`, `zones`, `tiles` | Circles and kit boxes; residency stage per zone (07 §11) with preload and unload rings; tile LOD and draw calls per block |
| `triggers`, `spawns`, `ai`, `nav` | Trigger areas by state and talk radii (14 §4); spawn points, groups and 25 / 90 m rings; wild states, sight cones and NPC routes; A* paths |
| `box`, `flags` | The `cutBox` window at the cursor or the live box (mask cells, obstacles, open share); 14's pinned keys |
| `budget` | Bars against 02 §5.3 and 07 §7.2: draws / 350, triangles / 2.5 M, JS / 8 ms (tick 1.5, sim 2, presentation 3, overlay 1.5), zones / 3, GPU / 1,200 MB, people / 16, Pokémon / 24 |

`src/engine/perf.ts` keeps its design (a DOM `<pre>`, p50 and p95 over 300 frames, `R3D.perf`) and gains:
- the spans `tick`, `world`, `stream`, `script` and `advui`;
- a `report().adv` block;
- an optional battle argument in `drawEnd(R, b?)`, for overworld frames;
- the switches `no-cover`, `no-far` and `no-water`;
- red rows for values over budget.

### 6.4 Taint and repro

- **Taint.** A `mutates` command sets the optional `save.dev = { n, first, cmds }`, so no migration is needed. The slot card shows a `DEV` chip, and 01 Q10's verified-party flag can read the field.
- **Repro.** F10 writes one file of ≤ 300 KB with:
  - the build, GPU adapter and live save;
  - the last 200 bus events, the flag log, the last 50 dispatch decisions, and fault stacks;
  - `perf.report()`;
  - 30 s of 60 Hz input (≈ 50 KB);
  - a 960 px JPEG.

  In dev it goes to `reports/adv/repro/` via `/__save`, and `?repro=<path>` loads it into a memory-only slot. In production the player downloads it.

## 7. CI on GitHub Actions

### 7.1 `pages.yml`

```yaml
on: { push: { branches: [main] }, pull_request: {}, workflow_dispatch: {} }
permissions: { contents: read, pages: write, id-token: write }
concurrency: { group: 'ci-${{ github.ref }}', cancel-in-progress: "${{ github.event_name == 'pull_request' }}" }
jobs:
  checks:                                   # ≤ 6 min
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4             # sparse = blob:none partial clone: no models or HD art
        with: { sparse-checkout: "src\ntools\ntests\ncontent\npublic/sim\npublic/adv\npublic/adventure\npublic/avatar\npublic/ui\npublic/world\npublic/arena" }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run typecheck && npm run adv:gen -- --check && npm run adv:test
      - run: SEED=1 node tools/sim-check.mjs 10 && SEED=1 node tools/terrain-check.mjs 4
      - uses: actions/cache@v4
        with:
          path: "public/adventure/zones\npublic/adventure/region"      # zones/index.json (23 §4.1) is inside
          key: "bake-${{ hashFiles('content/adventure/**', 'src/adventure/bake/**', 'src/data/adventure/region.json', 'src/data/arenas-dev.json') }}"
      - run: npm run adv:bake -- --all && npm run adv:check -- --cost fast --jobs 4 --gh --json reports/adv/check.json
      - { if: always(), uses: actions/upload-artifact@v4, with: { name: adv-reports, path: reports/adv, retention-days: 14 } }
  build:                                    # ≤ 8 min; full working tree, as today
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4             # every commit and tree, but only HEAD's blobs: §7.3's history report
        with: { fetch-depth: 0, filter: "blob:none" }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - uses: actions/cache/restore@v4        # same path and key as in checks
      - run: node tools/check-privacy.mjs && npm run adv:bake -- --all
      - run: npm run adv:check -- --pass asset --roster && npx vite build --base /PokeArena3D/
      - run: node tools/site-size.mjs dist --gate --since "${{ github.event.pull_request.base.sha || github.event.before }}"
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
  deploy:
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: [checks, build]
    concurrency: { group: pages, cancel-in-progress: false }
    # environment and actions/deploy-pages@v4 as today
```

On `main`, a newer push queues behind a deploy in flight instead of cancelling it. A bake-cache hit lets `adv-bake --all` skip unchanged zones (07 §2.3), but the bake always rewrites `zones/index.json`, whose `build` must be this run's `__BUILD__` (§9). The privacy scan and roster bindings need every file, so they run in `build`, after its bake so the asset pass can measure `bake` rows. `build`'s clone also holds every commit and tree, but no old blobs, for §7.3's history report. A deploy needs no network beyond npm.

### 7.2 Jobs

| Job | Trigger | Runs | Budget |
|---|---|---|---|
| `checks` | push, PR | Type check, `adv-gen --check`, `node --test`, seeded sims, bake, fast passes | ≤ 6 min |
| `build` | push, PR | Privacy scan, bake, `asset --roster`, `vite build`, size gate and history report (§7.3), ≈ 650 MB upload | ≤ 8 min |
| `deploy` | `main` | `deploy-pages` after both | ≤ 2 min |
| `nightly`: jobs in 29's `qa-nightly.yml`, the only nightly workflow | cron `30 3 * * *` (03:30 UTC, 29 §2), manual | Beside 29's `qa:nightly` job (bot matrix, `adv-check --tier v1`, `balance-check --adv`): `adv-check --cost nightly --shard i/4` (4 runners), `adv-battle-check`, `balance-check --cpu 40`, `sim-check 20` at seeds 1-3 against the baseline, `build-adv-dex --check` with a `pokeapi-<SHA>` cache, and two bakes compared byte for byte (07 §1) | ≤ 45 min |

### 7.3 Size gate and history growth

`tools/site-size.mjs` **new** (23 §11.4) is the one size tool: 29 §11 and §13.3 cite it, and there is no separate size report. 23 gives it the totals: it sums `dist/`, prints the 15 largest folders and the change from `tools/site-size.json` (the committed baseline), warns over 920 MB and fails over 950 MB. This section adds groups, two adventure gates and a history report.

**Groups.** Pokémon models, avatar, adventure world, kits, music, UI art, sim, Vite's hashed bundles and the rest, each with files, MB, change from the baseline and budget, in `$GITHUB_STEP_SUMMARY`. CI-built zones fall under 07 §13's caps instead.

`--gate` warns or fails when:
- `dist/` passes 920 MB (warning) or 950 MB (failure; 01 §6.6, 23 F15; Pages allows 1 GB);
- the adventure passes `tiers.json` `budgetMB` for `current` (40, 150 or 210);
- the avatar group passes 40 MB, the customiser's own cap (23 §11.1, 24 §1);
- any file passes 100 MB, which GitHub refuses (50 MB only warns).

**History.** Zone bakes never enter git (T3). Every commit of a kit, `balls.glb`, the item atlas, the avatar or a track adds that file's full size to the repository's history, because meshopt GLB, WebP and Ogg barely delta against an earlier version.
- **Budget** (set here: 23 §11 budgets only the deployed site). Reachable history stays ≤ 1,000 MiB through v1, near GitHub's recommended 1 GB. It is 786.8 MiB today, which leaves 213 MiB: about 87 MiB (91 MB) for the first commit of v1's binaries (24 §1: kits 37 MB, audio 36, arena themes 8, the avatar about 9, the rest 1), and about 125 MiB for re-encodes, one and a half of each on average.
- **Milestone commits.** Tools rebuild into the working tree as often as needed. Their outputs are committed at a milestone (a 29 §13.1 gate, or the drop a zone needs), never per tweak. The opt-in hook (§8) refuses a commit that stages over 15 MB of binaries unless `ADV_MILESTONE=1` is set.
- **Per push, in CI.** `site-size.mjs --since <sha>` (the push's `before`, or a PR's base) sums the blobs each commit of the push adds (`git diff-tree -r --no-renames --diff-filter=AM`, sized by `git cat-file --batch-check`) and prints "history +N MB" by group. It warns over 15 MB, and prints `n/a` for a new branch, a force push or a manual run. `git count-objects -v` can't do this in CI: on the runner it measures a fresh clone, not the repository.
- **Total, locally.** `site-size.mjs --history` prints `git count-objects -v` (`size-pack` plus the loose `size`) and `git rev-list --disk-usage --objects --all`, and warns from 900 MiB.

Measured 2026-12-24: tracked `public/` is 623.5 MB in 21,824 files in the working tree (623.3 MB at HEAD), `public/models` 489.5 MB of it. `git count-objects -v` gives 705.4 MiB packed plus 82.2 MiB in 795 loose objects; reachable history is 786.8 MiB. The brief's ~720 MB predates the 2026-12-22 model slimming.

### 7.4 Privacy scan and failures

`tools/check-privacy.mjs` **new** runs over `git ls-files` in CI and over staged files in the hook. It fails on:
- absolute paths (`[A-Za-z]:[\\/]Users`, `/home/<name>`, `/Users/<name>`);
- the local account name, read at run time and never written into a file;
- tracked `.claude/`, `PRODUCT.md`, `.env*` or key-like files, and token shapes (`ghp_`, `sk-`, `AKIA`);
- a tool that `package.json` or a workflow names but `.gitignore` hides (`tools/*` hides unlisted tools).

**Failures.** Only the deploy is blocked: the site stays on the last green build. Annotations name the file and line, and `reports/adv/` is kept for 14 days. Sims and bots print `SEED=<n>`; nothing is retried, because a flaky check is a bug. A failed nightly sends GitHub's default e-mail. Public repos disable cron workflows after 60 days without repository activity; `gh workflow enable qa-nightly.yml` (or the Actions tab) turns it back on.

## 8. Developer loop

| Action | What runs | Budget |
|---|---|---|
| Edit in the zone editor | Worker re-bakes the touched tiles (07) | ≤ 50 ms a tile |
| Save a zone | `/__adv`: write, bake, `world` + `walk` for that zone, `adv:data` | ≤ 1.5 s + ≤ 3 s |
| Save a table or script | `advDev()`: `adv-gen` if needed, the file's fast passes, hot restart | ≤ 0.3 s |
| Commit | Opt-in `.githooks/pre-commit` → `node tools/adv-precommit.mjs`: privacy scan, JSON parse, the 15 MB staged-binary limit (§7.3), `adv-check --changed HEAD --cost fast` on baked zones (`git config core.hooksPath .githooks`) | ≤ 20 s |
| Push | §7 | About 10 min to live |

## 9. Changes to existing code

| File | Change |
|---|---|
| `.github/workflows/pages.yml` | §7.1 |
| `.github/workflows/qa-nightly.yml` (29 §2, **new** there) | Gains §7.2's nightly jobs beside 29's `qa:nightly`. No second nightly workflow is created |
| `package.json` | Scripts `typecheck` (`tsc -p .`), `check` (the fast lane, run locally), `adv:bake`, `adv:check`, `adv:gen`, `adv:test`, `data:dex`, `size` (23's `site-size.mjs`), each run with `--experimental-strip-types`; `engines.node` `>=22.6` |
| `.gitignore` | Whitelist each path-free tool (`!tools/adv-check.mjs`, `!tools/build-adv-dex.mjs`, …), `!tools/adv/`, 21's `!tools/fixtures/` and `!tools/build-roster.mjs`; `!tools/lib/` is already there. Ignore `public/adventure/{zones,region}/` (07 §14); `zones/index.json` (23 §4.1) sits inside |
| `.gitattributes` **new** | `*.json *.jsonc *.ts *.mjs *.js *.md eol=lf`; `*.glb *.bin *.gz *.png *.webp *.jpg *.ogg *.mp3 binary`. Windows checkouts here use `core.autocrlf=true`, so `--check` would otherwise see CRLF |
| `tools/build-roster.mjs` | Read DEX from `public/sim/dex.js` via `simVm()`. Read CSVs through `pokeapi.mjs` at the pinned SHA: today it fetches `master`, and reads `pokemon_species.csv` without ever fetching it. The tool becomes path-free and tracked |
| `tools/sim-check.mjs`, `terrain-check.mjs`, `balance-check.mjs` | Take their context from `simVm()`. `sim-check` also exits 1 on timeouts |
| `src/lab.ts`; `vite.config.ts` | §3.2's dev branch. `/__adv`, `/__adv/check`, `advDev()`, `advJsonc()`, and `define: { __BUILD__ }` as 21 §10 gives it, for `AdvSaveV1.build`: the first 8 characters of `GITHUB_SHA`, else of `git rev-parse HEAD`, else `'dev'`. `tools/lib/build-id.mjs` **new** computes it for both `vite.config.ts` and `adv-bake.mjs` |
| `src/engine/perf.ts`; `src/game/globals.d.ts`; `tsconfig.json` | §6.3; `declare const __BUILD__: string`; `allowImportingTsExtensions: true` (07) |
| `tiers.json`, `region.json` | `current: 'slice' \| 'v1' \| 'post'`; `reach` (§4.3) |
| `public/adventure/zones/index.json` (23 §4.1) | `build` is `__BUILD__`'s id from `build-id.mjs`, not the CI run id, so a page and the bake deployed with it always match; 23 §14 handles a foreign one |
| `src/data/adventure/assets.json` (24 §2) | `AssetRow` gains `tool`, `bytes` and `sha1`; `License` gains `'pokesprite'`; 24's `--assets` flag is `--pass asset` (§5.2) |
| `public/sim/*`, generated `public/ui/*` | None |

**New files:**
- **Libraries:** `tools/lib/{pokeapi,sim-vm,build-id}.mjs`.
- **Tools:** `tools/{adv-fixtures,adv-audio,adv-precommit,check-privacy}.mjs` and `tools/adv-qa.js`. 23's `tools/site-size.mjs` gains §7.3's groups, gates and history report.
- **Tool data:** `tools/adv/{budgets.json,waivers.json}`, `tools/adv/ref/*` and `tools/fixtures/adv-saves/frozen.sha256`.
- **Code:** `src/adventure/{check,dev}/**` and `src/lab/dev/**`. The save modules are 21's `src/adventure/core/save/`.
- **Tests and config:** `tests/adv/**`, `.vscode/settings.json` and `.githooks/pre-commit`. The asset ledger is 24's `src/data/adventure/assets.json`.

## 10. Edge cases

- **Line endings and Node versions.** `--check` compares after CRLF → LF, and binaries are marked `binary`. Local Node 24 strips types by default; CI pins 22 and passes the flag.
- **PokeAPI gone or rewritten.** Committed outputs are unaffected. Only the generator and the nightly drift job fail, and they say why.
- **Mixed versions after a deploy.** Pages caches for about 10 minutes.
  - `zones/index.json` (23 §4.1) is fetched with `cache: 'no-cache'` and gives each zone file and kit `[bytes, hash]`, used as `?v=<hash>`. A `build` other than the page's `__BUILD__` gets 23 §14's reload prompt at the next safe point.
  - Classic scripts load with `?v=__BUILD__`.
  - A save with a newer `v` or `cv` is refused (01 §6.7, 21 §3.4).
- **Concurrent sessions.** Two editors on one zone get a 409 (07). Deployments queue in `pages` rather than cancel each other.
- **Dev server during a full bake.** The watcher coalesces `adv:data`, so each zone reloads at most once.
- **Hand-edited generated file.** `--check` fails and names the generator to rerun.
- **Renamed id breaks a fixture.** Add a `save-remap.json` row and raise `SAVE_CV` (21 §6.3): content ids never change through `MIGRATE` code (21 §6.1). Frozen fixtures never change.
- **A binary rebuilt between milestones.** Its tool rewrites the file and its ledger row's `bytes` and `sha1` together, and both stay uncommitted until the milestone commit (§7.3). Committing one without the other fails the `asset` pass.

## Assumptions

1. Node ≥ 22.6 in CI runs erasable TS with `--experimental-strip-types` (02, 07, 14).
2. GitHub-hosted runners for public repos have 4 vCPUs and no GPU. Sparse checkout on `checkout@v4` is a `blob:none` partial clone, and its `filter` input makes the same clone with full history (`fetch-depth: 0`); `git cat-file` then fetches a missing blob on demand. A step shows at most 10 error and 10 warning annotations.
3. `tsc -p .` passes on `main` today. Under the house rules, this task ran no build or type check. If the type check fails, its CI step stays non-blocking until it passes.
4. The sim's only nondeterminism is `Math.random`, per grep.
5. The TypeScript compiler API covers the type forms in sections 02-15.
6. A second `renderer.render()` with `autoClear` off draws over the post pipeline's output.
7. ffmpeg is on the PATH of whichever machine encodes music; CI never encodes.
8. Pages sends `Cache-Control: max-age=600`.
9. Git for Windows runs the hook with its own `sh`. Where it can't, run `node tools/adv-precommit.mjs` by hand.
10. Sections 02-24's and 29's tools and modules are built as designed (21's save code, 23's `site-size.mjs`, 24's ledger, 29's `qa-nightly.yml` and `adv-play`); this section only wires them.
11. GitHub recommends keeping a repository under 1 GB, and strongly under 5 GB.

## Open questions

1. Should deploys be gated on checks (recommended), or stay deploy-on-push with checks as a report?
2. Should path-free tools be tracked when their sibling defaults (`../COMMS/PokeArena`, `../PokeSolo/assets`) name private folders, as `vite.config.ts` already does? Or should they stay gitignored (01 §9, 15 §6)?
3. Should sessions use pull requests instead of pushing to `main`?
4. Should the nightly run daily, or only on demand?
5. Should browser scenarios run in CI through Playwright and SwiftShader, at the cost of a large download per run and software rendering?
6. Should `?debug` work on the public site, or only on the dev server?
7. Should every session use the pre-commit hook?
8. Is a root `tests/` folder acceptable?
9. Should `lab.html` and `bake.html` leave the deploy (07 Q7)?
10. Should reachable history stay ≤ 1,000 MiB through v1 (§7.3), or may it grow toward GitHub's 5 GB? Each full re-encode of v1's committed binaries costs about 87 MiB.
