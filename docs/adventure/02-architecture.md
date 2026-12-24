# Adventure mode, section 02: Runtime architecture

Section 02 of `docs/adventure/`, draft of 2026-12-23, revised 2026-12-24, against `main` at 0c8b6836. How the adventure runs inside the existing app: frame ownership, state machine, renderer and `Battle3D` reuse, the sim bridge, update loop, events, data, streaming, saves, scripts, faults, hot reload, debug tools, and the edits to existing files. Content belongs to the other sections and `docs/customiser/`. Numbers from section 01 are cited as "01". **new** marks names that do not exist yet. Line numbers are the working tree's on 2026-12-24 (0c8b6836 plus uncommitted edits).

## Superseded by

02 is the base contract that most sections amend. The rows below are amendments that replace what 02 first said. The text of 02 now follows them; where 02 only points, the owner's shape is the contract. Ids are `X` so they don't collide with 04's `S` beats.

| # | 02 had | Now | Owner |
|---|---|---|---|
| X1 | A4: zero sim patches (01 §9 planned a `blockedAt` mask patch) | Three named patches in `tools/sim-adventure.mjs`: `adventure sidestep side`, `adventure cpu mask`, `adventure cpu los`, inert unless `B.arena.world` or the new argument (A4, §14 item 18). 01 §9's row still names `blockedAt`; 09 B2's list replaces it | 09 B2, §10.1 |
| X2 | A6: gym fights keep a second `View` | The gym arena stage borrows the overworld post chain through `View.retarget(scene, camera)` (−80 MB) | 23 §13 |
| X3 | §2, §9: zone folder `{zone.json, grid.bin.gz, scene.glb}`; `ZoneDef.scene`, `ZoneDef.props` | `zone.json`, `grid.bin.gz`, `props.bin.gz`, `map.png`; no per-zone `scene.glb` (unique meshes are kit types); the generated file is `ZoneDefV1` | 07 W4, §2.3 |
| X4 | §3: `typing: false`, `chatOn(): false` | `typing: boolean` (code, chat or gift entry open); `chatOn()` true while walking together | 22 §10 |
| X5 | §3, §4: dialogue over the world at `View.dim` 0.5; pause and menus over the live world at 30 fps, dimmed | Dialogue: `View.dim` 0, 30 fps only while camera and actors are still. Pause: the battle pause's frozen, blurred frame (`#view3d.za-hold`), world tick and clock stopped. Sub-screens: opaque, no overworld render | 13 §10; 16 U3, U4, §16 |
| X6 | §4: `title → loading` on "New game (after starter)" | A new journey starts with an empty party and writes nothing until S01's `save` op; the starter is chosen in the world, at the Kingpost gatehouse (R01) | 04 S6; 21 §2.6 |
| X7 | §4: `itemWheel` with the sim running | The sim runs at 0.2× while the wheel is open; a catch freezes it (`updateFxOnly`) | 09 §3.4, §3.5; 15 §8 |
| X8 | §5.2: explore 5.5 m (wheel 3.5-9 m); rooms 4 m at pitch 0.9; occlusion by a per-instance `fade` attribute (`occlusion.ts`) | Explore 7 m (3.5-10 m); fixed-yaw room rigs at 6 m, 0.9 rad, FOV 50°; occlusion through `LENS`; room roofs and near walls through 07's `ifade` | 06 C7, C8, §6.2, §6.3; 07 §7.4 |
| X9 | §5.4: WarmQueue one species per 300 ms through `spawnModel(id, { shared: true })` | Sliced per mesh; ≤ 3 node builds and ≤ 4 ms of builds per overworld frame, none in `battleIn` or `battle`; no `shared` flag (X16) | 23 §5.3 |
| X10 | §6.2: `FieldBattleCfg`, `BattleOutcome` | 09's types in `src/adventure/battle/types.ts`, plus `FieldBattleCfg.foe?: string` (14), `BattleOutcome.items` (15) and `kos[].caught` (10, 11) | 09 §9; 14 §11; 15 §8; 10 §11.3; 11 §10 |
| X11 | §6.2 `end()`: the active side-0 body becomes the follower | The party lead returns as follower; another active Pokemon is recalled | 09 B8 |
| X12 | §4, §6.2: `B.adv = true`; `result` from `B.endT` ≥ 0.8 s, pages before `battleOut` | `B.adv: 'field' \| 'arena'` (`zaCountdown()` skips only `'field'`); `end()` at `B.endT` ≥ 0.3 s (win) or 1.2 s (loss); `result` is a 0.3-2.4 s beat by kind; EXP and level pages run over the live world after `battleOut` | 09 §2.2, §3.6, §5.1, §10.3 |
| X13 | §7: `Entity.body`; the clock ticking in cutscenes | `PlayerBody` for movers (mode and gait split); the clock runs in `full` and `battle` only | 06 §8; 13 §10; 19 §10 |
| X14 | §9: items = `DEX.items` ∪ `ADVP.ITEMS` ∪ `items.json` | `items.json` holds every bag item, `DEX.items` gives held-item names and texts, `ADVP.ITEMS` is never read. 08 §10.2's `ElderDef.bounty` comment still names the old union: bounty ids resolve against 15's registry | 15 E1, §7 |
| X15 | §9: untiled PA3G ("800 × 200 m ≈ 1.9 MB raw"), decoded with `DecompressionStream` only; §10: terrain LOD 0.5 m to 96 m, 2 m beyond | Tiled PA3G v1 with a byte sniff (§9); LOD 0.5 / 2 / 8 m to 96 m / 256 m / beyond | 07 W12, §2.4, §5.2, §13 |
| X16 | §14 item 7: `spawnModel(id, { shared })` and `ownMaterials()` on adoption; Q6 (clone on every adoption?) | One material set per species with per-object toon and eye values (A12); adoption creates no material; Q6 closed. 06 §6.2's follower, 08's six live faces and elders, 10's absorb and 12's per-NPC copies need no own materials either | 09 B9; perf-audit P3 |
| X17 | §11: `SaveStore`; IDB store `slots`; `core/save.ts`, `core/idb.ts`; a second tab read-only | `src/adventure/core/save/*`; stores `heads`, `bodies`, `kv`; cells `a`, `b`, `auto0-2`, `premig`, `trash`; CRC-32; a second tab is offered a takeover, read-only only as the fallback | 21 D1-D7, §3, §4.2, §9 |
| X18 | §12: `Actor`, `Op`; "no `warp` op" | 14's op table, block forms, script header and `.jsonc` files; `warp` is fade-covered staging inside one map (≤ 120 m), not travel | 14 E7, §5 |
| X19 | §14 item 17: `import-adv.mjs` copies `data/adv/pokedata.js` | `tools/build-adv-dex.mjs` builds `public/adv/pokedata.js` (ADV_DEX v2) from PokeAPI CSVs | 11 P14, §9 |

**Additive extensions**, which contradict nothing here, stay in their owners' changes tables: `ZoneDef` fields (04 §6, 05 §4, 06 §8, 07 §2.3, 08 §12, 12 §1.1, §6, 13 §10, 14 §4.1, §11, 15 §7, 17 §8, 19 §10, 21 §10); bus events (04 §6, 08 §12, 10 §11.3, 11 §10, 14 §11, 15 §8, 19 §10, 21 §10, 22 §10); FSM sub-states and overlays (10 §11.3, 11 §10, 16 §16, 22 §10); systems (04 §6, 12 §6, 18 §8, 19 §10, 22 §10); console commands (10 §11.3, 14 §8, 21 §10, 29 §15).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| A1 | Frame owner | `core.js frame()` stays the only loop. The adventure is one classic-shaped scene object, `AdventureScene`, written in TS and put on `window` by `src/main.ts` before `BOOT()`. | No edit to generated `core.js`; `HOT`, `setScene`, `touch.js`, `zaAutoPause` keep working. |
| A2 | Logic and screens | State machine, world, fights, saves and adventure screens are TS (`src/adventure/`). Screens draw only through za-theme globals (`zaGlass`, `zaBtn`, `zaHeader`, `zaBanner`, `drawMenu`, `text`, `hot`). | HMR swaps a screen without dropping the running world (a classic script needs a full reload); one typed owner of save state; a za-theme restyle still reaches every screen. |
| A3 | Fight hosts | Wild, route, rival: **field stage** (the overworld is the arena). Gym, League: Battle3D's **arena stage** behind a ≤ 0.6 s fade. | 01 P2. |
| A4 | Sim bridge | Field arenas set `world: true`; TS supplies `window.ADVB` (`solidAt`, `clamp`, `shotHit`, `los`) over a cell mask. 09 B2's three named patches (`tools/sim-adventure.mjs`: `adventure sidestep side`, `adventure cpu mask`, `adventure cpu los`) make CPU routing and line of sight read that mask; they are inert unless `B.arena.world`. | `clampToArena` / `shotWall` already call `ADVB` for `ar.world`, so fighters and shots stop at wall cells unpatched. CPU movement does not: `cpuThink` steers 40 px off the box rectangle, and `cpuRoute`, `pathDir`, `steerClear`, `climbOK` and `losClear` read terrain heights only (§1). Unpatched, CPUs grind into houses, fences and deep water until the 0.6 s unstick. |
| A5 | Coordinates | `coords.ts` maps through the active stage's `SimFrame` (the box centre in sim px and in world metres); arena builders get theirs as an argument; no module-level origin (§5.2). | TSL in `kit.ts`, `props.ts`, `wind.ts` samples `positionWorld`; a floating origin would slide terrain masks, noise and wind. A global origin is reset by every arena build (`kit.ts world()`, L96) and by `Stage` (L43), which a gym prefetch or a pause → Summary would do mid-fight. |
| A6 | Renderer | One renderer, one overworld `Scene`, `View` and `PerspectiveCamera`; explore and battle cameras are rigs driving it. The arena stage's `View` is disposed while the adventure runs; gym fights borrow the overworld chain (`View.retarget`, 23 §13). | One set of post-chain targets (≈ 80 MB at the 1920 × 1080 × 1.35 budget) instead of two. |
| A7 | Update | Overworld logic on a fixed 60 Hz tick with interpolation; the battle sim keeps today's variable `dt`. | Deterministic AI, spawns, scripts (and a later online host); `Battle3D` reads `B` without interpolation. |
| A8 | World unit | Zones that load into each other at their edges (01 §6.5), cut into 64 m tiles, on one 0.5 m lattice that is also the sim's terrain cell (20 px). | A battle box is a window copy of the lattice: what the trainer walks on is what the partner fights on. |
| A9 | 2D code | `tools/import-adv.mjs` **new** imports the 2D rule modules as classic scripts; tile-bound 2D logic is ported to TS; no 2D region data. | Same pattern as `import-sim` / `import-ui`; one source of truth for EXP, catch, items. |
| A10 | Loading | `src/adventure/` is a dynamic-import chunk; `public/adv/*.js` are injected on first entry. | Battle and Online players download nothing new; `index.html` unchanged. |
| A11 | Saves | Slot bodies in IndexedDB; the menu summary stays in `STORE` (`adv.index`, 01 §7.3); `.sav` export/import. 21 owns the store (§11). | localStorage's ~5 MB is per origin and shared with the owner's other Pages sites (01 §6.7). |
| A12 | Bodies | One material set per species (with its fade twins). Flash, tint, rim, fade and the eye atlas are per-object values (`uniform().onObjectUpdate()`, perf-audit P3), so any copy flashes, fades and blinks alone. Adopting a body, the follower and NPC partners create no material. | Each copy's own `uniform()` nodes (`toonifyCharacter`, toon.ts L32-35) miss three's `nodeBuilderCache`: ~45 node builds and ~100 ms per body at first draw (`warmBodies()` comment, battle3d.ts L149-151). Cloning two bodies at fight start would stall > 200 ms against 01's ≤ 100 ms p95. Same as 09 B9. |

Deliberate differences from 01 §9: A2 (01: a classic `public/ui/adventure.js`), A4 (01: a `blockedAt` patch because `ADVB` was not loaded; `ADVB` plus 09 B2's patches replace it, X1), A5 (01: floating origin), A11 (01: slots in `STORE`), and `PRE_UPDATE` (01 switched between adventure and battle; a field fight needs both, §3).

## 1. What it plugs into

- `core.js frame()`: `dt` smoothed and clamped to 0.05 s; `INPUT.poll` → `resolveHot` → `PRE_UPDATE` → `SCENE.update` → `SCENE.draw` → `requestAnimationFrame`. No try/catch: a throw in a scene stops the game.
- 3D renders from inside `SCENE.draw` (`drawBattle` → `R3D.draw` → `Battle3D.draw` → `View.render()`); `#game` is cleared each frame over `#view3d`; `bgFill()` hides the 3D canvas.
- `Battle3D`: `load()` = `buildArena` + model loads + warm-up (`compileAsync`, then real frames from 1-5 shots with `frame()` / `gpuIdle()`); `attach()` = `MonView` + `TrainerView` per side, `warmBodies()`, then `ready`; `preUpdate()` = `pollLook()`, `TPSCamera`, camera-relative `INPUT`, pointer lock, and `src/r3d.ts` makes it the whole `PRE_UPDATE` (L40). Its idle branch (no fight drawn in the last 2 frames, or not ready; L221) is not a no-op: it sets `Input.wantPointerLock = false`, calls `Input.releaseLock()` and `Input.takeLostLock()`, and zeroes `LENS.on`. `warmed` keeps one warm copy per species, but each new copy still builds its own node shaders at first draw (~45 per body, ~100 ms; L149-151), because `toonifyCharacter()` gives it its own `uniform()` nodes (toon.ts L32-35; perf-audit P3).
- `ArenaView` (kit.ts L38-57) = `root`, `sun`, `half`, `soak`, `heightAt`, `lensPad`, `lensPadIn`, optional `lensShell` and `trainerSpot`, `update`, `dispose`. `preUpdate` passes `half`, `lensPad` and `lensPadIn` to `TPSCamera.update` every frame (L234), whose `place()` clamps the boom about the world origin (camera.ts L223-227, `clampBoom` L251-260); `draw()` reads `lensShell` (L324); `TrainerView.place` reads `heightAt` and `trainerSpot` (trainer.ts L188-198).
- Coordinates: `coords.ts` holds one module-level centre (`cx`, `cy`; no world offset) that `setArenaOrigin(ar)` sets. `kit.ts world()` calls it on every arena build (L96); `Stage`'s constructor calls it with `ARENAS[0]` (`grove`, 2720 × 2080 px; stage.ts L43) on the first `R3D.preview`, `showcase` or `trainer`.
- Sim: `startBattle(cfg)` reads `cfg.arena {w, h, wall, spawns, obstacles, terrain}`, `cfg.weather` (then permanent), `cfg.player / cpu {name, cpu, tier, team}`; `afterKO` sets `B.over / winner / endT` or opens `B.choose`. 2D-adventure hooks still present: `clampToArena` / `shotWall` → `ADVB` when `ar.world`; `sendOut` uses `m.at`; `cpuPickSwap` walks `side.queue`; `playerIntent` freezes on `side.itemWheel`; `sidestepFrom(x, y, pad)`. Sweeps span `ar.wall .. ar.w − ar.wall`. CPU movement never consults `ADVB`: `cpuThink` steers `ar.wall + 40` px off the box rectangle (L2284-2285), and `cpuRoute` (L1129), `pathDir` (L1103), `steerClear` (L1139), `climbOK` (L975) and `losClear` (L997) read terrain heights only; a CPU without headway for 0.6 s backs off for 0.5 s (L1144).
- `touch.js` already reads an adventure scene (`save`, `ready`, `uis`, `mode`, `wh`, `typing`, `chatOn()`, `mount`, `leadIdx()`, `ADVP.mountKind()`). `render.js` keeps dead 2D paths keyed on `ADVR` / `ADVWA`: the adventure must never define those globals.
- three keys render objects on material + scene lights + fog; identical setups share shader code and pipelines. Arenas use `kit.lights()` (1 hemisphere, 1 ambient, 1 shadowed directional) and a linear `Fog`.

## 2. Module tree

```
src/main.ts            + import './adventure/stub'   (registers window.AdventureScene; no heavy imports)
src/adventure/
  stub.ts  index.ts (createAdventure → R3D.adventure, window.ADV)  scene.ts  fsm.ts  tune.ts (every adventure number)
  core/    loop bus registry assets save/ (21 §9) rng clock focus fault classic(<script> injection)
  world/   world (entities, systems) zone (ZoneDef, residency) grid (0.5 m lattice queries) tiles (terrain LOD, worker)
           props (block instancers) triggers nav (A*) light (presets)
  actors/  player avatar (customiser rig adapter) follower wild npc owmon (overworld Pokemon body)
  battle/  box (cutBox) advb (window.ADVB) field (FieldBattle) stage (field BattleStage + ArenaView adapter) watch (B → events)
           types (09 §9) rewards (ADVP) trainer (avatar in a fight) arena (gym / League path)
  script/  vm ops load … (14 §2)      camera/ director explore room blend (06 §6)      audio/ music (2-track crossfade) sfx
  ui/      za (typed facade over za-theme) hud dialogue menus/* extras (item wheel, catch, flee, queue) result loading
  dev/     console overlays hot
           later sections add bake/ (07 W3), items/ (15 §7), progress/ (11 §10), story/quests.ts (14 §2)
public/adv/            party.js (ADVP) follower.js (ADVF) temperament.js (ADV_TEMPER) savefile.js: tools/import-adv.mjs
                       pokedata.js (ADV_DEX v2): tools/build-adv-dex.mjs (11 P14)
public/adventure/      zones/<id>/{zone.json, grid.bin.gz, props.bin.gz, map.png} (07 W4)  kits/  region/  scripts/  dialogue/en/  music/
src/data/adventure/    bundled tables: items trainers encounters shops species-ow tiers (01 §7.3)
tools/                 new: import-adv.mjs  build-adv-dex.mjs (11)  sim-adventure.mjs (09 B2)  adv-bake.mjs (07: zone source → zone files)
                            adv-check.mjs  adv-battle-check.mjs (09 §11)
```

`core/` (except `core/save/`'s `backend-idb`, `backend-ls`, `lock` and `thumb`, 21 §9), `world/grid`, `battle/box`, `battle/rewards` and `script/vm` import nothing from three or the DOM, so `tools/adv-check.mjs` runs them under node (type stripping, Node ≥ 22.6).

## 3. Frame, ownership, canvases, input

```
core.js frame(t)                       unchanged
  INPUT.poll(dt); resolveHot()
  PRE_UPDATE(dt)                       src/r3d.ts, new chain (replaces PRE_UPDATE = battle.preUpdate, L40); the order is part of the contract
    pollLook()                         once, first; the only reader of the raw mouse deltas (moved out of Battle3D.preUpdate)
    focus.mask()                       keys held across a mode change read false until released
    battle.preUpdate(dt)               idle (no fight drawn in the last 2 frames, or not ready): Input.claim('battle', false); return
    adventure?.preUpdate(dt)           explore camera, camera-relative intent, camera blend; Input.claim('explore', …)
    Input.syncLock()                   last: the frame's one requestPointerLock / exitPointerLock decision
  SCENE.update(dt)   AdventureScene: try { fsm.update(dt) } catch (e) { fault('update', e) }
  SCENE.draw()       AdventureScene: try { present(alpha); render3D(); drawUi() } catch (e) { fault('draw', e) }
```

**Chain guarantees** (each step relies on the ones before it):
1. Nothing before `Input.syncLock()` touches the DOM lock: `battle.preUpdate` and the explore rig only call `Input.claim(owner, want)`. Only `syncLock()` calls `requestPointerLock()` (a claim is live and `navigator.userActivation.isActive`) or `exitPointerLock()` (no claim is live). `initInput`'s capture click only swallows the click, so it never reaches `M1`; the next `syncLock()` requests the lock inside that click's activation. An idle battle therefore can never free the explore rig's cursor.
2. A lock the browser drops (Esc) goes to the claim that was live when it was lost, by priority `wheel` > `battle` > `explore`: `Input.takeLostLock(owner)` is true once, for that owner only. The explore rig's loss opens the overworld pause; a fight's sets `START` (pause), as today. A drop while no claim is live (Alt+Tab: `zaAutoPause` pauses first) records nothing, and `claim(owner, false)` clears a loss held for that owner, so a stale one can't pause the next fight on Resume (bug-audit B05, the job of today's idle `takeLostLock()`).
3. `LENS` uniforms are written only by the rig that renders the frame, inside `draw`: the explore director outside fights (06 §6.2), `Battle3D.draw()` from `battleIn` to `result` (L318-325). No `preUpdate` writes them, so the idle branch's `LENS.on = 0` goes.
4. `pollLook()` runs once, before both camera owners: the explore rig and `TPSCamera` read the same `Input.look`.

`render3D()`: in `battleIn / battle / result` it calls `drawBattle(dt)` (Battle3D renders the active stage, then numbers, crosshair, za HUD); otherwise `R.autoScale()` + `view.render()`. Skipped when the top overlay is opaque, while pause holds its frozen frame (after 2 fresh frames, 16 U3), or when a `Stage` turntable renders: one full-canvas render per frame, plus head-cam tiles.

```ts
interface AdventureSceneShape {        // src/adventure/stub.ts; identity never changes (touch.js tests SCENE === AdventureScene)
  enter(): void;   // first time: await import('./index'); NET.role set → netLeave('') first; AUDIO.playMusic('')
  exit(): void;    // setScene to Controls / Settings: suspend only (drop lock claims, duck music); the world stays resident
  update(dt: number): void; draw(): void;
  readonly battle: boolean; pause?: { sel: number; arm: number };   // core.js cursor, touch.js fight buttons, zaAutoPause
  readonly save: AdvSaveV1 | null; readonly ready: boolean; readonly uis: unknown[]; readonly mode: 'walk' | 'battle' | 'cut' | 'menu';
  readonly wh: boolean; readonly typing: boolean; chatOn(): boolean; readonly mount: null; leadIdx(): number;   // touch.js facade; typing, chatOn: 22 §10 (false offline)
}
interface Adventure {                  // R3D.adventure (01 §9 names)
  open(slot: SlotId | 'new'): Promise<void>; close(): Promise<void>;   // close = full teardown → MenuScene
  readonly ready: boolean; preUpdate(dt: number): void; toScreen(p: Vec3): { x: number; y: number; k: number };
}
```

| Concern | Owner |
|---|---|
| rAF loop, `INPUT`, `HOT`, current `SCENE` | `core.js` (generated) |
| Title → Menu → Adventure → Menu | `ui.js` scenes; za-theme `MenuScene` gains the ADVENTURE card (01 §7.1) |
| Modes, overlays, world, scripts, saves, music | `src/adventure/` (TS) |
| `B` and the rules | `battle.js`; `FieldBattle` starts and ends it, adds `ADVB`, pile-ons, flee, catch |
| Fighters, VFX, TPS camera, head-cam | `Battle3D` through the active stage |
| Battle HUD | `render.js drawBattleOverlay` + za-theme `drawHUD`, unchanged |
| Overworld HUD, dialogue, menus, results | `src/adventure/ui` via za-theme helpers |

**Canvases.** Opaque overlays (party, box, dex, slots and every sub-screen, 16 U4) call `bgFill()` and skip the 3D render. Dialogue and prompts keep the live world at `View.dim` 0, at 30 fps only while the camera and actors are still (13 §10). Pause holds the battle pause's frozen, blurred frame (`#view3d.za-hold`, 16 U3): two fresh frames, then no 3D render, with the world tick and clock stopped. Turntables (creator, summary) use `Stage`, which cuts a hole in the overlay as today.

**Focus.** Bindings: 01 §2.1. Input goes to the top overlay, else the mode handler, else the world. Each mode change calls `focus.suppressHeld()`: keys held then stay false in `INPUT.cur` until released (01: a held click must not fire move 1). Pointer lock becomes claims (`explore`, `battle`, `wheel`); `Input.syncLock()` locks while any claim is live and `navigator.userActivation.isActive`, and hands a lost lock to the claim that held it (guarantee 2). A lock lost to Esc opens pause in both modes.

## 4. State machine

```ts
type Mode = 'title' | 'loading' | 'overworld' | 'cutscene' | 'battleIn' | 'battle' | 'result' | 'battleOut' | 'blackout' | 'fault';
interface Overlay {   // id: pause party bag box dex map save dialogue prompt itemWheel learnMove shop slots starter
  id: string; blocksWorld: boolean; pausesBattle: boolean; opaque: boolean; lock?: 'wheel';
  input(dt: number): void; draw(): void; enter?(): void; exit?(): void;
}
interface Fsm { mode: Mode; t: number; host: 'field' | 'arena'; overlays: Overlay[]; go(m: Mode, why: string): void; push(o: Overlay): void; pop(id?: string): void }
```

`touch.js`'s `uis` is the overlay stack; `mode` maps overworld → `walk`, battle*/result → `battle`, cutscene → `cut`, title/loading → `menu`. The `starter` overlay opens in the overworld, from 04 S04's script (04 S6), never from the title.

| Mode (+ top overlay) | World tick | Battle sim | 3D render | Input | Lock claim |
|---|---|---|---|---|---|
| title, loading | off | none | none, or `Stage` (creator) | overlay | none |
| overworld | `full` | none | overworld | player + explore camera | `explore` |
| + dialogue / prompt | `ambient` | none | overworld at `View.dim` 0, 30 fps only while camera and actors are still (13 §10); camera eases to a 2-shot (06 §6.4) | overlay | none |
| + pause, menus | off, clock stopped (16 §16) | none | pause: the frozen, blurred frame, no render after 2 fresh frames (16 U3); sub-screens: none (opaque, 16 U4) | overlay | none |
| cutscene | `cutscene` (clock stopped) | none | overworld, letterbox | script (OK advances; hold Start 1 s skips) | none |
| battleIn, field (0.6 s) | `battle` | runs; `B.countdown` holds fighters | overworld, blend explore → TPS | ignored | `battle` |
| battleIn, arena (≤ 0.6 s) | off | starts at the end | black fade over the arena warm-up | ignored | none |
| battle | field `battle`, arena off | runs | active stage | sim via `INPUT`; adventure keys (wheel, ball) | `battle` while live |
| + pause | frozen | `B.paused` | active stage, held frame | overlay | none |
| + itemWheel | `battle` | runs at 0.2×, `side.itemWheel = true` (09 §3.4) | active stage | wheel | `wheel` |
| result | off | `B.over`, `endT` accrues | frozen | the beat: toast, banner or marquee (09 §5.1) | none |
| battleOut (0.6 s) | `battle` → `full` | `B = null` | overworld, blend TPS → explore | ignored | `explore` |
| blackout | off | none | fade | none | none |

| From → to | Trigger | Actions |
|---|---|---|
| title → loading | Continue, New Journey, Load `.sav` | Continue / Load: `SaveStore.open(slot)` (21 §9), which takes the slot's Web Lock (21 §4.2). New Journey: `createJourney(slot, { name, look })` in memory with an empty party (21 §2.6); the starter comes later, in the world (04 S6). Then zone residency + warm-up on `critical` |
| loading → overworld / cutscene | critical lane and warm-up done (cap 45 s cold, 01 §6.6) | spawn actors, run zone `onEnter` scripts |
| overworld → cutscene | foreground script with `lock` (talk, trigger, trainer sight) | claim camera and input |
| overworld / cutscene → battleIn | engage (target + send out), ambush, aggressive contact, script `battle` | `FieldBattle.begin()` or the arena path (§6.3) |
| battleIn → battle | t ≥ 0.6 s and `Battle3D.ready` (cap 3 s) | release input |
| battle → result | `B.over` and `B.endT` ≥ 0.3 s (win) or 1.2 s (loss) (09 §3.6), flee, catch | `FieldBattle.end()` → `BattleOutcome` |
| result → battleOut → overworld / cutscene | the `result` beat ends (0.3-2.4 s by kind, 09 §5.1); 0.6 s | `rewards.apply()` and an autosave (unresolved pages in `save.pending`); write party back, `B = null`, return bodies (the lead as follower, 09 B8); then non-blocking pages over the live world, forget pages, evolutions as cutscenes; the awaiting script resumes |
| result → blackout → loading | `lose` (unless `mayLose`) | fade 1 s, walk-free respawn at `lastHeal` (`loading` only if that zone isn't resident), heal, autosave (09 §6) |
| any → fault | ≥ 5 faults in 10 s | return-to-menu screen; last autosave untouched |

## 5. Rendering and Battle3D reuse

### 5.1 Stages

```ts
export interface BattleStage {           // src/battle/battle3d.ts, new
  scene: Scene; world: Group;            // where MonViews, TrainerViews and the Vfx root live
  view: View; cam: PerspectiveCamera;    // TPSCamera drives cam while a fight is live
  vfx?: Vfx; arena?: ArenaView;          // arena stage: buildArena(); field stage: the adapter below
  frame: SimFrame;                       // this stage's sim → world mapping (§5.2); attach() writes it; arena stage: centred at 0, 0
  worldTrainers: boolean;                // true: no TrainerView; people stand in the world
  ground?: (x: number, z: number) => number;   // field: exact overworld height
}
setStage(s: BattleStage | null): void;   // null = the built-in arena stage; binds that stage's frame
releaseArenaStage(): void;               // dispose its ArenaView and View; load() rebuilds lazily (a gym fight borrows the overworld View, 23 §13)
```

The field adapter fills every member `ArenaView` declares (kit.ts L38-57), so `preUpdate`, `draw` and `TrainerView` need no field branch:

```ts
// src/adventure/battle/stage.ts (new)
type OverworldRig = { sun: DirectionalLight; soak: { value: number }; ground(x: number, z: number): number;
  ambient(dt: number, b: Battle, cam: Vector3, focus: Vector3): void };   // the overworld's light rig and ambient pass
function fieldArena(box: FieldArena, ow: OverworldRig, pad: XZ = LENS_PAD): ArenaView {
  return {
    root: new Group(),                          // empty: the overworld is the scenery (?perf switches find nothing in it)
    sun: ow.sun, soak: ow.soak,                 // the overworld's own; nothing toggles sun.castShadow at runtime (§5.4)
    half: { x: box.w / 80, z: box.h / 80 },     // box half size, m: 2400 × 1760 px → 30 × 22
    heightAt: (x, z) => ow.ground(x, z),        // = stage.ground: exact overworld height
    lensPad: pad, lensPadIn: pad,               // LENS_PAD { x: 1.2, z: 1.2 } (kit.ts L63), or the open margin below
    lensShell: undefined,                       // no wall lines: LENS.shell stays 0
    trainerSpot: () => null,                    // never asked: worldTrainers, so no TrainerView
    update: (dt, b, cam, focus) => ow.ambient(dt, b, cam, focus),   // wind pushers, soak, burnt grass
    dispose: () => {},                          // the overworld owns all of it
  };
}
```

`pad` is `LENS_PAD` unless `cutBox` measured open ground past both edges of an axis (no `wall` or `shot` cell within the margin); then that axis gets the smaller margin, ≤ 4 m. Props out there dissolve through `LENS`, as arena props do.

Field fights never call `Battle3D.load()` (it builds an arena): `FieldBattle` calls `Battle3D.bodies()` before `startBattle`, then `attach({ stage, adopt, warm: false })` (09 §10.2). `attach()` always writes the stage's frame from `B.arena` and the box centre and binds it (§5.2; otherwise a stale mapping survives into Battle mode, since `load()` rebuilds the arena only when its id changes), parents bodies to `stage.world`, uses `stage.vfx`, and skips `TrainerView` when `stage.worldTrainers`. The adapter's `half` and `lensPad` are box-relative, so `TPSCamera.place()` / `clampBoom()` clamp `tgt − (frame.ox, frame.oz)` instead of about the world origin (§14 item 9, 09 §10.2).

### 5.2 Coordinates and cameras

`coords.ts` keeps no origin of its own (A5):

```ts
// src/game/coords.ts
export interface SimFrame { cx: number; cy: number; ox: number; oz: number }   // sim px of the box centre; world m where it sits
export const frameOf = (ar: { w: number; h: number }, at = { x: 0, z: 0 }): SimFrame => ({ cx: ar.w / 2, cy: ar.h / 2, ox: at.x, oz: at.z });
export function bindFrame(f: SimFrame): SimFrame;            // Battle3D only (setStage, attach); returns the frame it replaced
export function withFrame<T>(f: SimFrame, fn: () => T): T;   // bind, run, restore (try / finally): Stage.preview()
export const wx = (x: number) => (x - F.cx) / PX + F.ox;     // wz alike; sx, sy inverse; toWorld: all through the bound frame F
export const fwx = (f: SimFrame, x: number) => (x - f.cx) / PX + f.ox;   // fwz, fsx, fsy: explicit-frame forms for builders
```

- **Ownership.** Each `BattleStage` owns its `frame`. `attach()` writes it; `setStage()` and `attach()` bind it. Nothing else binds a frame for longer than one call, and `setArenaOrigin()` is removed.
- **Arena builds** take the frame as an argument: `buildArena(scene, ar, f = frameOf(ar))` → `world(scene, ar, seed, f)`, which keeps `w.f`. Its ponds, grass, solids, cover and pushers (kit.ts L103-105, L231, L272, L292, L337) and `plaza.ts` (L175, L250) use `fwx(w.f, …)`. `prefetchArena()` in a gym zone therefore can't move a live field fight.
- **`Stage`** drops `setArenaOrigin(ARENAS[0])` (stage.ts L43). `showcase()` and `trainer()` stand their model at the origin and need no mapping. `preview()` runs its `MonView` / `Vfx` update and render inside `withFrame(frameOf(b.arena), …)`, and `toScreen()` uses `fwx` on that frame. Opening Summary from a field fight's pause (16 §4.1) can be the session's first `R3D.showcase`, which constructs `Stage`; that no longer moves the fight to `grove`'s 2720 × 2080 px centre at world 0, 0.
- **Readers.** `MonView`, `Vfx`, `juice.ts`, `TPSCamera.simAim()`, `toScreen()` and `TrainerView` read the bound frame. `groundY()` reads `stage.ground` when set, else `terrainFn(B.arena)` at `(x − F.ox, z − F.oz)`. Overworld code never calls `wx / wz`.
- **Regression check** (hidden-pane test, stepped with §13's `step()`): start a field fight whose box centre is ≥ 100 m from the world origin, on a fresh page with no `Stage` yet. Open pause → Party → Summary and close it, then run `prefetchArena()` for a gym. Every `MonView.root.position`, the TPS clamp box and both fighters' `toScreen()` stay unchanged to 1 mm.

One `PerspectiveCamera` (near 0.1, far 600), registered once via `R.view()` so resizes keep its aspect; `TPSCamera` takes it as an optional constructor argument. 06 owns the overworld rigs (06 §6): the explore rig orbits at 7 m (wheel 3.5-10 m), pitch −0.35..1.1 rad, FOV 55°, sphere-cast r 0.25 m against heights and wall flags (06 C7, §6.2); inside a room, a fixed-yaw room rig sits at 6 m, pitch 0.9 rad, FOV 50° (06 §6.3). Hand-off records the outgoing pose (position, look point, FOV); `CameraBlend` eases from it over 0.6 s (cubic in-out, spherically about the partner, 09 §7) while the incoming rig runs, as `TPSCamera.cine(w, ...)` with `w` 1 → 0; the explore rig starts from the TPS yaw. Occlusion: props between lens and avatar dissolve through `LENS` (06 C8, §6.2), as arena props do; the roof and near walls of the room you stand in fade through 07's per-instance `ifade` (07 §7.4).

### 5.3 Lifetimes and budgets

| Thing | Lifetime |
|---|---|
| Overworld `Scene`, `View`, camera, sun, sky, `WeatherField` | the session; field fights render inside it |
| Zones | ≤ 3 resident; a neighbour loads within its `preload` (default 120 m) of the shared edge, unloads 200 m past it |
| House interiors | in place in their footprint (2D rule, `../COMMS/PokeArena/docs/INTERIORS.md`); roof and near walls fade in 0.2 s |
| Caves, multi-level dungeons | own zones, one floor layer each; light preset blends 0.4 s at the mouth |
| Arena stage | released on adventure enter; a gym prefetches its arena (its own frame, §5.2) while the player is inside the building; the fight borrows the overworld `View` (23 §13) |
| Field `Vfx`, adapter | first fight → `close()` |
| `MonView`, `TrainerView` | per fight; adopted bodies return to the world instead of `disposeModel` |

Budgets: 01 §6.6 (60 fps at 1536 × 864 with `autoScale ≥ 0.8`; ≤ 350 overworld draw calls; ≤ 24 animated wild + partner, full rate ≤ 40 m, 15 Hz to 80 m, hidden > 90 m) plus: ≤ 16 skinned people visible; GPU ≤ 1.2 GB (post targets ≈ 80 MB, shadow 2048² 16 MB, zones ≤ 3 × 60 MB); JS ≤ 8 ms per frame (tick 1.5, sim 2, presentation 3, overlay 1.5).

### 5.4 Pipelines and warm-up

- The overworld uses exactly `kit.lights()`'s rig and a linear `Fog`, so arena-warmed bodies are warm in the world and back. Nothing adds or removes a light, toggles `castShadow`, swaps the fog type or nulls `scene.fog` at runtime: day/night, weather, caves and interiors change uniforms (colours, intensities, fog near/far; indoors far = 1e4). Night lamps are emissive + bloom.
- `src/engine/warm.ts` **new** holds `frame()`, `gpuIdle()` and the shot loop from `Battle3D`: `warmScene(R, scene, cam, objs, shots, onProgress)`. Loading warms the avatar, party bodies (solid + faded twins), resident zones' spawn species (≤ 12 each) and the field `Vfx`, with 4 shots round the player + 1 at the line-up.
- `WarmQueue` in play (01: compiled when a species can spawn, never at fight start; 23 §5.3 slices it per mesh): `loadSpecies` → `spawnModel(id)` → `renderer.compileAsync(body, cam, scene)` (no stall) → one real draw hidden under the terrain ahead of the camera for shadow, outline and fade-twin variants. One species per 300 ms, paused in fights and cutscenes; warm copies kept in an LRU of 64 species. Under A12 a species' materials are built once, so every later copy of a warm species (spawned, adopted, follower, NPC partner) builds nothing.
- **Fight-start gate** (01: stall ≤ 100 ms p95 over 50 starts; A12): `?perf` (`src/engine/perf.ts`) shows 0 node builds "since GO" on each of 50 field starts. That window opens only once `B.countdown` is 0 (perf.ts L112), and a field fight starts under a 0.6 s hold, so the gate also requires `builds.total` unchanged from `FieldBattle.begin()` to GO. A miss names its materials in the dev log; the slice does not ship with one.

## 6. Field battles

### 6.1 The box

```ts
interface FieldArena {                   // cfg.arena
  id: 'field'; name: string; world: true;
  w: number; h: number; wall: 0;         // default 2400 × 1760 px = 60 × 44 m: the arenas' playable size, sweep span, grid; less after step 4
  spawns: [[number, number], [number, number]];
  obstacles: { kind: 'rock' | 'puddle' | 'grass'; x: number; y: number; r: number; hp?: number; world?: true }[];   // ≤ 64
  terrain: { x0: 0; y0: 0; cell: 20; nx: number; ny: number; base: number; q: number; h: string };     // 121 × 89 by default
  cols: number; rows: number; T: 20; mask: Uint8Array;   // 0 open, 1 solid, 2 solid + stops shots
  weather: '' | 'sun' | 'rain' | 'sand' | 'snow'; origin: { x: number; z: number };
}
function cutBox(g: Grid, a: Vec2, b: Vec2, o?: { noFlee?: boolean }): FieldArena | null;
```

`cutBox` (< 2 ms):
1. **Centre** = the fighters' midpoint snapped to the lattice, moved inward until the box lies in resident zones.
2. **Heights** encoded as `tools/lib/terrain.mjs encode()` but with `q = max(2, ceil(rangePx / 255))` up to 4 (25.5 m) instead of throwing; higher ground is masked.
3. **Mask** (07 §8.3): `deep`, or `wall` without `shot` (low fences) → 1; `wall` + `shot` (walls, building shells), `interior` and coarse or void tiles → 2. Cliffs stay with the sim's terrain rule (`TUNE.TERRAIN.CLIFF` 20 px per 20 px cell), which `grid.ts` also applies to walking.
4. **Shrink to the open region.** Flood the mask-0 cells from the partner's cell; the target's cell must be reached, else go to 6. The box shrinks to that region's bounding rectangle, in whole cells, kept ≥ 24 × 18 m and ≥ 2 m round both fighters. Rim masking and `noFlee` come after this. `cpuThink` steers `ar.wall + 40` px off the box rectangle (battle.js L2284-2285), so after the shrink that margin follows real walls where the rectangle meets them, and 09's `adventure cpu mask` patch routes round the masked cells left inside.
5. **Open floor**, measured on the shrunk box: 35 % for scripted fights. Wild fights use `BOX.OPEN_WILD` (`tune.ts`): 0.35 until `tools/adv-battle-check.mjs` (09 §11) measures CPU stalls by open fraction, then the lowest fraction whose boxes pass its stall rule (no CPU stalled 3 s out of range); about 0.6 is expected.
6. **Under the floor:** slide ≤ 12 m toward open ground and redo 3-5, then shrink in 4 m steps to 24 × 18 m (01 §6.7); still under → a wild fight is refused (the Pokemon breaks off), a scripted one keeps the small box.
7. **Obstacles:** trunks and boulders → `rock` with `hp: Infinity, world: true`; tall grass → `grass`; shallow pools → `puddle` (≤ 12 circles, 07 §6).

Weather: rain, storm → `rain`; snow; sandstorm → `sand`; harsh sun → `sun`; others `''`. `noFlee` rings the mask with 2.

`window.ADVB` keeps the 2D contract: `solidAt(ar, x, y, p)`, `clamp(ar, x, y, pad, e)` (axis slide back to `e.px / e.py`; a bare point goes to the nearest open cell by a spiral search ≤ 24 cells), `shotHit(ar, x, y)` (outside the box or mask 2); plus `los(ar, x0, y0, x1, y1)` **new** for 09's `adventure cpu los` patch, a ≤ 200-cell DDA over mask-2 cells (09 §10.1).

### 6.2 Lifecycle

09 owns the fight rules (09 §2-§6) and the data: `FieldBattleCfg`, `BattleOutcome` and `GrowEvent` are 09 §9's (`src/adventure/battle/types.ts`), with `FieldBattleCfg.foe?: string` (14 §11, an actor whose body the target adopts), `BattleOutcome.items` (15 §8) and `kos[].caught` (10 §11.3, 11 §10). This section keeps the lifecycle contract:

```ts
class FieldBattle {                       // src/adventure/battle/field.ts; types: 09 §9
  begin(c: FieldBattleCfg): boolean;      // false: refused (§6.1 step 6, 09 §2.1)
  update(dt: number): void;
  end(r: BattleOutcome['result']): BattleOutcome;   // 10 adds throwBall(mode)
}
```

- `begin()`: `cutBox`; `cfg = { arena, weather, player: { name, team: party sets in 09's order, healthy first }, cpu: { name, cpu: true, tier, team } }`; `Battle3D.bodies()`; `startBattle(cfg)`; copy each party mon's `hp` (sim units), `status`, `fainted` onto `B.sides[0].team`; `B.sides[1].queue = true` for wild groups; `B.countdown = 0.6`; `B.adv = 'field'` (za-theme skips the 3-2-1; 09 §2.2); `attach({ stage: field, adopt, warm: false })` adopts the partner's and target's overworld bodies (no pop, no spawn, no material: A12).
- `update(dt)`: `updateBattle(dt)` unless paused; `watch.ts` diffs `s.cur`, `fainted`, `hp`, `B.over` into events. **Pile-ons:** same-species members within 20 m, at the start or later, walk to the box edge and are appended to `B.sides[1].team` (≤ 6) with `m.at` = their local px. **Flee** (wild): 0.8 s against the edge, or partner > 15 m from the target for 1.5 s (01; 09 §3.6). **Trainer:** the avatar walks at 3 m/s to 4.5 m behind the partner and 3 m to the camera's left, hops along `sidestepFrom(localX, localY, 30)` (09 §3.3), and reacts through `TrainerReactions`. **Catch:** ball overlay → `throw` clip → ball flight; target hidden while it shakes; `ADVP.catchA / shakeB` decide (09 §3.5, 10); success → `end('caught')`.
- `end()`: outcome; `hp / status` back to the save; `B = null`; the party lead's body returns as the follower and another active Pokemon is recalled (09 B8); fainted wild bodies dissolve (`setFade`) and are disposed. EXP, moves and evolutions resolve in `result` through `ADVP`, after the fight, so the sim never rebuilds stats mid-fight.

Edge cases: an encounter during a foreground script is refused unless the script started it; a wild touch in `battleOut` is ignored for 2 s; burnt grass stays hidden 120 s; a hidden tab pauses through `zaAutoPause`; a pile-on member gets its body lazily at send-out.

### 6.3 Arena path (gym, League)

Entering the gym building runs `battle.prefetchArena(def)`: `buildArena(scene, def, frameOf(def))` into the arena stage plus `compileAsync`, with no visible frames and no change to the bound frame (§5.2). Script `battle` with an arena: fade to black 0.25 s → `setStage(null)` (binds the arena stage's frame; the stage borrows the overworld `View` through `View.retarget`, 23 §13) → `Battle3D.load(cfg)` (only outline and shadow variants warm, under the black overlay) → `attach()` → fade in. The overworld stays resident, not rendered or ticked. After `result`: fade back, `setStage(field)`; the arena is kept until the player leaves the gym.

## 7. Fixed step, world, systems

```ts
export class FixedLoop {
  static TICK = 1 / 60; static MAX = 4; acc = 0; n = 0; alpha = 0;
  advance(dt: number, step: (h: number) => void) {
    this.acc = Math.min(this.acc + dt, FixedLoop.TICK * FixedLoop.MAX);
    while (this.acc >= FixedLoop.TICK) { step(FixedLoop.TICK); this.acc -= FixedLoop.TICK; this.n++; }
    this.alpha = this.acc / FixedLoop.TICK;
  }
}
interface Tf { x: number; y: number; z: number; yaw: number; px: number; py: number; pz: number; pyaw: number }   // p* = previous tick
interface Entity {
  id: number; kind: 'player' | 'follower' | 'wild' | 'npc' | 'pickup' | 'sign'; tf: Tf; zone: string;
  body?: PlayerBody;                     // movers: 06 §8 (mode and gait split), replacing this section's { r, vx, vz, grounded, mode }
  view?: { obj: Object3D; anim?: { play(n: string, fade?: number): void; update(dt: number): void }; hz: 60 | 15 | 0 };
  wild?: WildState; npc?: NpcState; talk?: string; trigger?: { box: [number, number, number, number]; script: string; once: boolean };   // WildState: 08 §12
}
interface System { name: string; hz: 60 | 10 | 5 | 4 | 2 | 1; sets: ('full' | 'battle' | 'cutscene' | 'ambient')[]; run(w: World, h: number): void }
```

State lives in `World` and the save; systems are named functions in an ordered list, so HMR swaps code without losing state. Slow systems are staggered by `id % (60 / hz)`.

| System (run order) | Hz | full | battle | cutscene | ambient |
|---|---|---|---|---|---|
| clock (1 game minute = 1 s), weather slot | 60 | ✓ | ✓ | | |
| player intent, controller | 60 | ✓ | | script moves | |
| script VM | 60 | ✓ | ✓ | ✓ | ✓ |
| field trainer (avatar in a fight) | 60 | | ✓ | | |
| follower (port of 2D `ADVF`) | 60 | ✓ | | ✓ | ✓ (holds at heel) |
| wild AI (temperaments; queue for or avoid the box) | 10 | ✓ | ✓ | ✓ | |
| NPC routines (reroute round a box) | 5 | ✓ | ✓ | ✓ | |
| trainer sight (14 m, ±18°) | 10 | ✓ | | | |
| spawner (6-12 groups 25-90 m, never in view, none within 40 m of a box) | 2 | ✓ | ✓ | | |
| integrate + collide on the grid | 60 | ✓ | ✓ | ✓ | |
| triggers, zone tracker | 60 | ✓ | | | |
| residency (zones, WarmQueue) | 4 | ✓ | ✓ | ✓ | ✓ |
| autosave check | 1 | ✓ | | | |

The clock stops in cutscenes (13 §10, 19 §10), so a time block never relights a beat halfway; pause and menus stop it too (§4). The follower holds at heel in `ambient` (18 §8). Later sections add or split systems: 12 §6 (`npc-brain` 5 Hz and `crowd` 2 Hz replace NPC routines), 18 §8 (`mount`, 60 Hz), 19 §10 (`weather` 1 Hz, `life` 2 Hz, `ambience` 10 Hz), 22 §10 (the spawner's `remote` mode).

Per render frame: transforms interpolated by `alpha`; mixers advanced by real `dt` at each body's rate; `WIND.pushers` (4 slots) = the 4 movers nearest the camera; occlusion fades. In `battle` the world presentation runs first, then `drawBattle(dt)` renders. Overworld Pokemon = `spawnModel(id)` (the species' one material set, A12) + `src/battle/gait.ts` **new** (idle / walk / run choice with hysteresis, gait, bank, flyer hover, moved out of `MonView.update`), on the battle size curve (01 §8), so adoption needs no rescale and no material.

## 8. Event bus

```ts
type FlagValue = boolean | number | string;
type AdvEvent =
  | { t: 'mode'; from: Mode; to: Mode } | { t: 'zone'; zone: string; prev: string } | { t: 'encounter'; kind: 'wild' | 'trainer'; id: string }
  | { t: 'battle:start'; cfg: FieldBattleCfg } | { t: 'battle:ko'; side: 0 | 1; species: string; level: number } | { t: 'battle:end'; out: BattleOutcome }
  | { t: 'catch'; species: string; toBox: boolean } | { t: 'level'; idx: number; level: number } | { t: 'evolve'; idx: number; to: string }
  | { t: 'item'; id: string; n: number } | { t: 'flag'; key: string; v: FlagValue } | { t: 'talk' | 'spotted'; npc: string }
  | { t: 'hour'; h: number } | { t: 'saved'; slot: SlotId; auto: boolean } | { t: 'fault'; where: string; msg: string };
interface Bus {
  on<K extends AdvEvent['t']>(t: K, fn: (e: Extract<AdvEvent, { t: K }>) => void): () => void;
  emit(e: AdvEvent): void;   // queued, never re-entrant
  flush(): void;             // after every tick and once after update; ≤ 256 per flush; a throwing handler → fault('bus')
}
```

`FieldBattleCfg` and `BattleOutcome` are 09 §9's. Consumers: dex seen/caught, follower moods (`save.f.events`), autosave, music, flag watchers, a 200-entry debug log. Events added later (`saved` gains `gen` and `why`, 21 §10) are listed under "Superseded by".

## 9. Registries and data

```ts
interface Registry<T extends { id: string }> {
  get(id: string): T; find(id: string): T | undefined; all(): readonly T[];
  set(list: T[]): void; patch(id: string, v: Partial<T>): void; check(): string[];
}
```

| Registry | Sources | Rule |
|---|---|---|
| species | `DEX.species`, `speciesById` (roster), `ADV_DEX` (built by `build-adv-dex.mjs`, 11 P14), `ADV_TEMPER`, `hurt.json`, `species-ow.json` | spawnable ⇔ model + `ADV_DEX` + temperament; learnsets via `legalMoves()` |
| moves | `DEX.moves`, `MOVE_BEHAVIOUR` | read-only |
| items | `items.json` (every bag item, 15 §7) + `DEX.items` (held-item names and texts); `ADVP.ITEMS` is never read (15 E1) | icons through `advItemIcon()`: the adventure atlas, then `item-icons.js` (15 §6) |
| trainers, encounters, shops | `src/data/adventure/*.json` | content sections own them |
| zones, scripts, dialogue | `public/adventure/` | fetched with their zone |

`check()` (dev boot, `tools/adv-check.mjs`): every id resolves; every spawn species has a model; level moves exist and are legal; warps, NPCs, scripts and dialogue keys exist; every `give` / `mon` sits behind a flag (§12). Production: a missing id gets a fallback (the doll body from `spawnModel`, the raw text key) and one `console.error`.

```ts
interface ZoneDef {   // base fields; the generated zone.json is 07 §2.3's ZoneDefV1 (extends Omit<ZoneDef, 'scene' | 'props'>)
  id: string; name: string; kind: 'town' | 'route' | 'dungeon' | 'gym';             // 'gym' adds 05 §4's GymZone
  origin: [x: number, z: number]; size: [w: number, d: number];   // region metres; 64 m multiples
  grid: string;                                                    // 'grid.bin.gz' (07 §2.4)
  edges: { zone: string; seg: [number, number, number, number]; preload: number }[];   // seams; 03 adds gate, oneWay
  light: string; fog: [number, number]; weather: Record<string, number>; encounters?: string; music: { day: string; night?: string };
  spawns: Record<string, [x: number, z: number, yaw: number]>;     // zone-local metres, like the 01 save position; 21 reserves heal, entry
  npcs: ZoneNpc[];                                                 // 12 §1.1
  triggers: TriggerDef[]; scripts: string[]; arena?: string;       // 14 §4.1
}
```

The first draft's `scene` (a per-zone glTF) and `props` (an inline instance list) are gone: unique meshes are kit types and instances come from `props.bin.gz` (07 W4, §2.5). This block stays as the base because 07 §2.3's `ZoneDefV1` and the sections listed under "Superseded by" extend it.

`grid.bin.gz` is 07 §2.4's PA3G v1:
- **Layout.** A header (`PA3G`, version, tile size 128 cells, base height in cm, W × D cells) and a u32 offset per 64 m tile. A tile is fine (129 rows of corner heights, each a u16 then i8 deltas, then 16,384 bytes each of flags, material and area), coarse (33 rows at 2 m and one byte each for the whole tile; tiles more than 12 m from walkable ground) or void. Cell flags are 07's bits: `walk`, `water`, `deep`, `tall`, `nospawn`, `wall`, `shot`, `interior`.
- **Reading** sniffs the first two bytes: `1f 8b` goes through `DecompressionStream('gzip')`; `PA` means the host has already decoded it. `vite dev` needs the sniff: its bundled sirv sends any `.gz` with `Content-Encoding: gzip` (`node_modules/vite/dist/node/chunks/node.js` L18666-18679), so the browser inflates it first. GitHub Pages serves the raw gzip bytes (07 assumption 2).
- **Size** (07 §13): a fine tile is ≈ 66 KB raw (≈ 16.8 KB of delta-coded heights plus 3 × 16,384 B), ≈ 14 KB gzipped; a coarse tile ≈ 1.2 KB; the cap is 1.8 MB per zone (03 §8); `r02` (704 × 512 m, 44 of 88 tiles fine) ≈ 0.67 MB. For scale, an untiled 0.5 m grid of an 800 × 200 m route is 640,000 cells × 3 B = 1.92 MB plus 642,001 u16 corners = 1.28 MB, ≈ 3.2 MB raw; the first draft's 1.9 MB left out the corners.

## 10. Assets and streaming

```ts
type Lane = 'critical' | 'near' | 'prefetch';
interface Assets {
  species(id: string, lane?: Lane): Promise<SpeciesAsset>;   body(id: string): Promise<Model>;   // the species' one material set (A12)
  person(desc: AvatarDesc): Promise<AvatarRig>;               zone(id: string, lane?: Lane): Promise<ZoneRes>;
  props(kit: string): Promise<Map<string, Prop>>;             json<T>(path: string, lane?: Lane): Promise<T>;
  classic(src: string): Promise<void>;                        pin(key: string): void; unpin(key: string): void;
  progress(lane: Lane): { done: number; total: number };
}
```

Wraps `loadSpecies`, `spawnModel`, `loadProps`, `loadAssets` and the customiser loader. Six fetches at once, `critical` first; `MeshoptDecoder.useWorkers(2)`; terrain tiles (0.5 / 2 / 8 m spacing up to 96 m / 256 m / beyond, 07 W12, §5.2) built from the grid in a worker, ≤ 2 uploads per frame; props as one `InstancedMesh` per part per 128 m block (`instanceMatrices`, which gains 07 §14's `o.cull`: today it sets `frustumCulled = false`, assets.ts L52) so culling works per block. Above 8 m/s, neighbours load at 2× `preload`. Failures: 2 retries (0.5 s, 2 s), then a fallback (flat walk-only tile, doll body) plus a dev overlay entry; a species that fails is skipped by the spawner. Caps: species glTFs in an LRU of 48 (party, resident zone tables, live bodies pinned; by bytes as well as count, 23 §13) via a new `releaseSpecies(id)`; ≤ 3 zones; a zone's own files ≤ 2.4 MB, ≤ 6 MB with the kits it uses first (07 §13, 01 §6.6).

## 11. Saves

21 owns saves: the schema (21 §2: `AdvSaveV1`, extended from 01 §7.3 with `cv`, `jid`, `seed`, `sessions`, `nextUid`, `look`, and keeping this section's follower mood ring `f: { events: { k: string; t: number }[] }`), storage (§3), slots and tabs (§4), autosave (§5), migrations (§6), the `.sav` file (§7) and the API: `SaveStore` in `src/adventure/core/save/store.ts` (21 §9), which replaces this section's draft along with `core/save.ts` and `core/idb.ts`. What the rest of 02 relies on:

- **Store.** IndexedDB `pokearena3d-adv` with stores `heads`, `bodies` and `kv`. Per slot: manual cells `a` / `b` (double-buffered), the autosave ring `auto0-2`, `premig` and `trash`. CRC-32 and length are checked on every read and after every write, and the highest valid generation loads (21 D1-D4, §3.2). A head carries the summary and a 160 × 90 JPEG (≈ 8 KB); `adv.index` in `STORE` caches the heads for the menu card (21 §4.3).
- **Writes** happen only at commit points (14 §5.3), on the tick boundary after `bus.flush()`: snapshot → validate → stringify + CRC → one transaction → read back → `adv.index`, `BroadcastChannel('pa3d-adv')` and the bus `saved` event; ≤ 4 ms of main thread at p95 (21 §3.3). A failure keeps the old records, turns the HUD pip `foe` and offers a `.sav` export.
- **Autosave** (01 §2.2; triggers in 21 §5): never in a fight, transition or cutscene, or with a foreground script between commit points.
- **Tabs.** One writer per slot via `navigator.locks.request('pa3d-adv-' + slot, { ifAvailable: true })`; a second tab is offered a takeover, read-only only as the fallback (21 D7, §4.2).
- **Versions.** `v` (schema, `MIGRATE[v]`) and `cv` (content remaps, `save-remap.json`); a newer save is refused (21 D5, §6). `.sav` = the 2D AES-GCM envelope from `public/adv/savefile.js`, magic `PA3D-ADV1`, wrapping `{ file, fv, save }` (21 D12, §7).

## 12. Scripts

JSON op lists run by a coroutine VM inside the tick: one foreground script at a time (locks input and camera, others queue), plus background ones (NPC routines; 14's `bg` threads, ≤ 8). 14 owns the language: the op table with its arguments, blocking marks and skip rules (14 §5.2), actors and spots, block `if` / `choice`, the `.jsonc` script header (14 §5.1), and segments and commit points (14 §5.3). 04 §6's story ops and 13 §10's cutscene ops live inside 14's table. The first draft's `Actor` and `Op` types are withdrawn.

The runtime contract 02 keeps: blocking ops return a waiter (dialogue closed, actor arrived, timer, fight outcome); ≤ 64 ops per thread per tick; conditions are a small expression language over flags (`badges>=2 && !r1.cleared`, 14 §3.4). Saves keep flags, never a program counter: a script restarts from its entry after a load, so every reward sits behind a flag (14 E5: a reward shares a segment with its guard flag). Travel is on foot (2D `TRAVEL.md`, 01 Q4): 14 E7's `warp` is fade-covered staging inside one map (≤ 120 m), not travel, and `goto` stays a dev console command (§13).

## 13. Faults, hot reload, debug

**Faults.** `fault(where, err)`: dev shows a red panel (stack, last 20 events) and keeps running; production recovers by scope: script → abort and unlock; system → disabled 1 s; fight → `end('aborted')` with party HP kept; render → skip the 3D frame. Five faults in 10 s → mode `fault`. WebGPU device loss (`backend.device.lost`) → autosave if the state validates, then a reload screen.

**Hot reload (dev).** TS systems, overlays and mode handlers `import.meta.hot.accept` and re-register by name (`world.replaceSystem`, `fsm.replace`). `src/data/adventure/*.json` → Vite JSON HMR → `registry.set()` → `check()`. `public/adventure/**` → `devTools()` in `vite.config.ts` sends `server.ws.send({ type: 'custom', event: 'adv:data', data: { path } })`; the client rebuilds that zone's tiles in place (an avatar left in a blocked cell moves to the nearest walkable one), reloads scripts (a running foreground script restarts) and swaps dialogue live. Classic scripts: full reload.

**Debug.** `window.ADV` in dev or with `?debug`, an F9 panel (port of the 2D `adv-debug.js`) and a backquote console (`cmd arg arg`): `step(ticks)` (advance the fixed loop with no rAF, for hidden-pane tests), `goto(zone, spawn)`, `give`, `mon`, `heal`, `time`, `weather`, `flag`, `wild(on)`, `spawn`, `fight(trainer)`, `script(id)`, `overlay(grid | zones | colliders | tiles | triggers | spawns | ai | box | perf)`, `events(n)`. `goto` exists only here. Later sections add commands (10 §11.3, 14 §8, 21 §10, 29 §15).

## 14. Changes to existing files, in dependency order

1. `src/game/globals.d.ts`: declare `setScene`, `hot`, `okHit`, `backHit`, `uiBlip`, `drawBattle`, `bgFill`, `drawMenu`, `runMenu`, the za helpers, `sidestepFrom`, `foeOf`, `remaining`, `NET`, `netLeave`, `ADVB`, `ADVP`, `ADVF`, `ADV_DEX`, `ADV_TEMPER`; add `Side.queue / itemWheel`, `Mon.at`, `Battle.countdown / goT / adv` (`'field' | 'arena'`, 09 §10.3). 09, 13, 14, 15, 16 and 21 add their own names.
2. `src/game/input.ts`: `Input.claim(owner: 'explore' | 'battle' | 'wheel', want)` records only; `Input.syncLock()`, last in `PRE_UPDATE`, is the only caller of `requestPointerLock()` / `exitPointerLock()` (`initInput`'s capture click only swallows the click); `wantPointerLock` becomes a getter over claims; `takeLostLock(owner)` returns a lost lock once, to the claim that was live when it was lost (`wheel` > `battle` > `explore`), and `claim(owner, false)` clears that owner's (§3). 06 §9 adds `rawPad()` edges and 09 `Input.padHit()`.
3. `src/game/coords.ts`: `SimFrame`, `frameOf`, `bindFrame`, `withFrame`, `fwx / fwz / fsx / fsy`; `wx / wz / sx / sy / toWorld` read the bound frame; `setArenaOrigin()` removed (§5.2). `src/battle/arena.ts` `buildArena(scene, ar, f = frameOf(ar))`; `src/battle/arenas/kit.ts` `world(scene, ar, seed, f)` keeps `w.f` and uses `fwx(w.f, …)` (L96, L103-105, L231, L272, L292, L337); `plaza.ts` likewise (L175, L250). 4. `src/battle/terrain.ts`: `setGroundOverride(fn | null)`; `groundY` subtracts the bound frame's offset.
5. `src/engine/renderer.ts`: `View.dispose()`; `advanceFrame()` and `gpuIdle()` on the renderer object; `autoScale()` ignores a second call in one rAF frame.
6. `src/engine/warm.ts` **new** (§5.4).
7. **Slice prerequisite: perf-audit P3** (lands before any field-fight code; 23 assumption 6). `src/engine/toon.ts`, `fxmat.ts`, `anim/EyeController.ts`, `models.ts`: `toonifyCharacter` reads module-level `uniform().onObjectUpdate(({ object }) => object.userData.toon.<k>.value)` nodes for `flash`, `tint`, `tintAmt`, `rim`, `rimAmt` and `fade`, and `ToonFx` stays plain `{ value }` holders, so `MonView`, `setFade`, `Portrait` and the Mega code don't change. The iris layer and the eye-atlas offset become per-object values the same way (`mesh.userData.eye`), so copies blink apart; fire colours go through `materialReference()`. `spawnModel(id, height?)` gives every copy of a species the same material set and fade twins, so `cloneMat` (models.ts L367-373) goes; `releaseSpecies(id)`. No `shared` flag and no `ownMaterials()` (09 B9). Gates: §5.4's fight-start gate, and 09 assumption 3's pipeline-count test (6 copies of one species add no pipeline).
8. `src/battle/gait.ts` **new** + `src/battle/mon.ts`: `MonView.update` uses the extracted gait unchanged; `adopt(i, model)` (no material work, A12); `release(i): Model` (out of `spawned`, so `dispose()` skips it); `appendBody()` for a team member appended after `attach()` (09 §3.1).
9. `src/battle/camera.ts`: `TPSCamera(aspect, cam?)`; `keepClear` and `rayGround` take a ground function (06 §6.5) and read the ground override; `place()` / `clampBoom()` clamp `tgt − (frame.ox, frame.oz)` (today about the world origin, L223-227, L251-260; 09 §10.2).
10. `src/battle/trainer.ts`: `TrainerReactions` over any rig with `play / busy / update`; `TrainerView(side, world, spawn: () => Promise<TrainerRig>)` so the arena stage can show customiser avatars.
11. `src/battle/vfx.ts`: `setFloor(origin, ground)` so the field-terrain overlay sits on the box; `{ weather: false }` in field fights (09 §3.6).
12. `src/battle/battle3d.ts`: `BattleStage`, `setStage()`, `releaseArenaStage()`, `prefetchArena()`; `attach(o?: { stage?, adopt?, warm? })` writes and binds the stage frame and honours `worldTrainers` (09 §10.2); `preUpdate()` drops `pollLook()`. Its idle branch (L221) shrinks to `Input.claim('battle', false); return;`, with no `wantPointerLock` write, no `releaseLock()`, no `takeLostLock()` and no `LENS` write (§3). The live branch becomes `Input.claim('battle', live)` plus `if (live && Input.takeLostLock('battle'))` → `START`, and its `requestLock()` (L224) moves into `syncLock()`. Warm-up code moves to `warm.ts`.
13. `src/battle/stage.ts`: `avatar(desc, x, y, w, h, clip)` turntable, like `trainer()`; drop `setArenaOrigin(ARENAS[0])` (L43); `preview()` runs under `withFrame(frameOf(b.arena), …)` (§5.2). 16 §16 adds `showcase(…, o)` and a borrowed-`View` option.
14. `src/r3d.ts`: the `PRE_UPDATE` chain (§3), replacing `PRE_UPDATE = (dt) => battle.preUpdate(dt)` (L40); `R3D.adventure`; `R3D.avatar()`.
15. `src/main.ts`: `import './adventure/stub'` before `window.BOOT!()`.
16. `public/ui/za-theme.js`: ADVENTURE card, 3-card layout and navigation (01 §7.1); `zaCountdown()` returns when `B.adv === 'field'` (arena fights keep `zaIntro`, 09 §10.3); the CHOOSE-NEXT and PAUSED overlays of the `BattleScene` wrapper become globals `zaChooseNext(c)` and `zaPauseOverlay(items, st)` for reuse.
17. `tools/import-adv.mjs` **new**: from `../COMMS/PokeArena`, `src/adv-party.js` (whole, 15 §8), `src/adv-follower.js`, `data/adv/temperament.js` and the crypto half of `src/adv-save.js` (with 21 §10's patches) into `public/adv/`, with named patches (magic line; nothing region-specific). `public/adv/pokedata.js` is not copied: `tools/build-adv-dex.mjs` builds it (11 P14, §9). `tools/import-ui.mjs` keeps its `no adventure` patch.
18. `tools/sim-adventure.mjs` **new** + `tools/import-sim.mjs`: 09 B2's `ADVENTURE_PATCHES`, pushed before `DAMAGE_PATCHES` (still last): `adventure sidestep side` (`sidestepFrom(x, y, pad = 30, me = 0)`), `adventure cpu mask` (`terr()`, `cellStep`, `walkLine` and `steerClear` read `B.arena.mask`), `adventure cpu los` (`losClear` asks `ADVB.los`). Inert unless `B.arena.world` or the new argument; `TUNE` untouched; `sim-check`, `terrain-check` and `balance-check` must pass (09 §10.1).
19. `vite.config.ts`: the `adv:data` watcher. 20. `tools/adv-bake.mjs` (07 W3), `tools/adv-check.mjs`, `tools/build-adv-dex.mjs` (11 §9) and `tools/adv-battle-check.mjs` (09 §11) **new**.

No hand edits to `core.js`, `ui.js`, `online.js`, `render.js`, `touch.js`, `battle.js` or `index.html`; `battle.js` changes only through `tools/import-sim.mjs` patch lists (item 18).

## Assumptions

1. three r187's `compileAsync(object, camera, targetScene)` compiles an object against another scene's lights; `PassNode` / `BloomNode` `dispose()` free their targets.
2. `DecompressionStream('gzip')` and Web Locks exist in the target browsers (desktop Chrome and Edge first, 01 assumption 4). GitHub Pages serves `.gz` files as raw bytes (07 assumption 2); `vite dev` does not (§9), which the byte sniff covers.
3. The customiser delivers `buildAvatar(desc): Promise<AvatarRig>` (`root`, `play(clip, once, fade)`, `busy()`, `update(dt)`, clips per 01 assumption 1) on one skeleton at the battle scale.
4. The 2D rule modules keep their APIs (`ADVP.catchA / shakeB / expGain / evoFor`, `ADV_DEX` fields) and depend only on `DEX`, `makeMon`, `hpScale`, `legalMoves`, as `adv-party.js` does today.
5. three r187's `uniform().onObjectUpdate()` gives per-draw values on shared node materials without new pipelines (09 assumption 3): a pipeline-count test on 6 copies of one species gates A12. Fallback: 09's owned twins, built ≥ 300 ms apart as actors come within 40 m, never at fight start.
6. The fixed tick runs on `core.js`'s smoothed `dtS` (< 1% drift from wall time).
7. `B`, `NET`, `SCENE` stay classic top-level `let`s reachable by bare name, and `B = null` after a field fight is safe (every reader checks `B`).

## Open questions

1. Screens in TS (this section: HMR, one state owner) or in a classic `public/ui/adventure.js` (01 §9)?
2. Terrain range: adaptive `q` up to 4 (this section) or fixed `q` 2 with higher ground masked (01 §6.7)?
3. Keep a gym arena cached between a loss and the rematch (≈ 100 MB more inside the gym), or rebuild it?
4. Online later: the fixed tick and seeded `rng.ts` streams keep the world reproducible; should fights stay on the starter's machine, as in the 2D design?
5. Two-storey buildings: one floor layer per zone rules them out unless upper floors become separate zones. Acceptable for v1?
