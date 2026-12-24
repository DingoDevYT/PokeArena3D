# Adventure mode, section 30: Roadmap and task breakdown

Section 30 of `docs/adventure/`, written 2026-12-24 over sections 01-29 at 0c8b6836. `README.md` §6 summarises it; README §5 defines the vertical slice and its acceptance criteria (AC1-AC10), §7 the risks, §8 the user decisions (UD-01 to UD-19), §9 the open conflicts. This section adds no game rule: every deliverable is specified in the section it cites.

**Conventions.**
- **Ids.** Tasks are `M<milestone>-<nn>`; prerequisites in other lanes are `EXT-nn`; gates G0-G5 are 29 §13.1's.
- **Sections.** The owner comes first.
- **Files touched.** Repo-relative. Every path under `src/adventure/`, `content/adventure/`, `public/adventure/` and `src/data/adventure/` is **new**. Generated files change only through their generators: `public/sim/battle.js` through `tools/import-sim.mjs`, and `public/ui/{core,ui,online}.js` through `tools/import-ui.mjs`. `index.html`, `public/ui/render.js` and `public/ui/touch.js` are never edited.
- **Done when.** A check, a measurement or a gate. "The X pass" means that pass of `tools/adv-check.mjs` (25 §4.2) with the rules of the section it cites.
- **ad.** Agent-days: one focused day of an implementing agent, including its own tests and checks. Owner time and composing music are excluded. Other lanes' S / M / L marks convert at 0.5 / 1.5 / 4 ad (24 §13). Estimates are ±30 %.

## 0. Milestones, gates and totals

| Milestone | Tasks | Exit gates | ad | What the exit proves |
|---|---|---|---|---|
| Prerequisites | EXT-01 to EXT-14 | their own plans | ≈ 48 | Owned by `docs/improve/PLAN.md` and `docs/customiser/`; listed because the adventure waits on them |
| M0 Tech spike | M0-01 to M0-17 | G0 Walkable | 47.5 | One greybox route streams; a fight starts in place with adopted bodies and 0 node builds; saves round-trip; CI gates deploys |
| M1 Vertical slice | M1-01 to M1-49 | G1 Slice content-complete, G2 Slice release | 264 | AC1-AC10 (README §5.3) |
| M2 Region v1 | M2-01 to M2-27 | G3 Gym pack ×7, G4 v1 release | 388.5 | 01 §10's v1 criteria |
| M3 Post-game | M3-01 to M3-11 | G5 per feature | 97.5 | 01 §10's post-game criteria, feature by feature |
| **Adventure total** | | | **797.5** | |

A task starts when its dependencies are done. A task that waits on a user decision may start on the spec's default and record the dependency; it isn't "done" until the decision is in.

## 1. Prerequisites in other lanes

| Id | Package (owner) | Deliverable the adventure uses | Files (that lane's) | Needed by | Done when (owner's rule) | ad |
|---|---|---|---|---|---|---|
| EXT-01 | PLAN 3D-2 G1, with perf-audit P0 | `?perf` spans and the node-build counter `builds.total`; the juice ring `B.jx` | `src/engine/perf.ts`, `src/battle/juice.ts`, `tools/import-sim.mjs` (juice patches) | M0-17, M1-35, M2-10 | PLAN G1's verify list | 4 |
| EXT-02 | PLAN 3D-4 LD: perf-audit P2, P5, P12 | Sky dome after the opaques; parallel load chains; parsed prop packs cached | `src/battle/arenas/kit.ts`, `src/engine/models.ts`, `src/world/props.ts`, `src/world/assets.ts` | M0-08, M1-02, M1-06 | perf-audit P2, P5, P12 verify steps | 3 |
| EXT-03 | PLAN 3D-10 PF1 | PF2's precondition in PLAN's order (P7, P8, P13, P16, P18) | per PLAN | EXT-04 | PLAN PF1's verify list | 1.5 |
| EXT-04 | PLAN 3D-11 PF2 items 2, 3, 7, 8: perf-audit P3, P6, P11, P4 | Per-object toon values (`uniform().onObjectUpdate()`) for flash, tint, rim, fade and eyes; one material set per species with fade twins; `releaseSpecies()`; `tools/body-meta.mjs` → `src/data/body-meta.json`; shared textures with an LRU; arena masks baked offline | `src/engine/{toon,fxmat,models}.ts`, `src/engine/anim/EyeController.ts`, `src/battle/{mon,anchor,battle3d}.ts`, `tools/{body-meta,make-arena}.mjs` | M0-11, M1-16, M1-20 | Two copies of one species flash and blink apart; 6 copies add no pipeline (09 assumption 3); 0 node builds for a species already shown; `renderer.info.memory.textures` flat over 5 battles | 4 |
| EXT-05 | VISUAL-PLAN K2 (PLAN UI-4) | Seams, `zaSfx`, `ZA_CTL`, `window.OPTS`, `zaSetOpt`, the `INPUT.poll` hook chain, carved `zaChooseNext` and pause | `public/ui/za-theme.js`, `za-theme.css` | M1-25, M1-29, M1-36 | VISUAL-PLAN §4 checks | 1.5 |
| EXT-06 | VISUAL-PLAN K1.1 (PLAN UI-6) | `zaMenuGo`, `zaRow` kinds, `zaPennant`, `zaTabs`, `zaInfoCard`, `zaArtCard`, `zaShutter`, `zaBust`, `ZA.prev` | `public/ui/za-theme.js` | M1-04, M1-25, M1-29 to M1-32 | VISUAL-PLAN §4.1 | 4 |
| EXT-07 | VISUAL-PLAN H.P0-P1 (PLAN UI-3, UI-7) | `zaHudCard`, `zaParty`, `zaLogPush` | `public/ui/za-theme.js` | M1-30 | VISUAL-PLAN §4.2 HUD rows | 3 |
| EXT-08 | VISUAL-PLAN E.P0-P1 (PLAN UI-9) | The battle pause's frozen, blurred frame (`#view3d.za-hold`); results | `public/ui/za-theme.js`, `za-theme.css` | M1-31 | VISUAL-PLAN §4.2 pause rows | 3 |
| EXT-09 | VISUAL-PLAN F.P1 (PLAN UI-11) | The Link Play `MenuScene` override the ADVENTURE card extends | `public/ui/za-theme.js` | M1-29 | VISUAL-PLAN §4.2 menu rows, amended by 01 §7.1's sign-off | 1.5 |
| EXT-10 | VISUAL-PLAN M.P1-P4, chiefly M.P3 (PLAN UI-16) | Settings and Controls screens: row kinds, `zaSetCard` | `public/ui/za-theme.js` | M1-36 | VISUAL-PLAN §4.2 | 4 |
| EXT-11 | PLAN 3D-3 AU1 (items 1-6) and 3D-9 AU2's director | `src/audio/{engine,bank,voices,install,hooks,music,director}.ts`: one `AudioContext`, buses, limiter, decks, ducks | `src/audio/*` | M1-33 | PLAN AU1 and AU2 verify lists | 4.5 |
| EXT-12 | Customiser Phase 0, steps 0.2-0.4 | Rig, part builder and validator; stopgap clips with twist drivers and `ArmFix`; one skeleton per trainer with parts bound by name | `tools/build-avatar.mjs`, `tools/avatar/sources.json`, `tools/avatar-check.mjs`, `tools/build-trainers.py --rig gf`, `src/avatar/*`, `src/battle/armfix.ts` | M1-13, M1-26 | Customiser README Phase 0 "done when" (avatar-check exits 0; clipping below today's presets) | 4.5 |
| EXT-13 | Customiser Phase 0 steps 0.5-0.7 and Phase 1 | `TrainerView` with customiser rigs; the creator screen (package M, after K1.1); STORE `avatar3d`; full base body; dye | `src/battle/{trainer,stage,battle3d}.ts`, `src/r3d.ts`, `public/ui/za-theme.js` (`TrainerScene`), `tools/import-ui.mjs` | M1-26, M1-32 | Customiser README Phase 0 and 1 "done when" | 7.5 |
| EXT-14 | Customiser Phase 2 subset: `mergeAvatar()` (12 N1) | One person = 2 primitives, merged in a worker, one shared sampler setup | `src/avatar/merge.ts` | M1-26 | 12 §7 check 8 | 1.5 |

## 2. M0: tech spike

Goal: the architecture proven on one greybox route, `r01`. Exit: G0 (29 §13.1).

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M0-01 | README §9; 01, 03, 09-11, 16, 17, 21, 23, 25-29 | The 13 conflicts reconciled (§8 below); each edit recorded in its owner's changes table and in 02's "Superseded by" | `docs/adventure/*.md` | UD-04, UD-14 (those rows may stay pending) | Each conflicting value appears once, or is marked pending with its UD id | 1 |
| M0-02 | 02 §3, §14 items 2, 12, 14; 06 §9 | `Input.claim(owner, want)`, `Input.syncLock()` as the only caller of the pointer-lock API, `takeLostLock(owner)` by priority, `wantPointerLock` as a getter; `rawPad()` edges; the `PRE_UPDATE` chain in `r3d.ts`; Battle3D's idle branch shrinks to `Input.claim('battle', false)` | `src/game/input.ts`, `src/r3d.ts`, `src/battle/battle3d.ts`, `src/game/globals.d.ts` | — | In Battle vs CPU, Esc pauses, Resume never re-pauses (bug-audit B05) and Alt+Tab records nothing; a search finds `requestPointerLock` / `exitPointerLock` only in `syncLock()` | 1.5 |
| M0-03 | 02 §5.2, §14 items 3-4, 9, 13 | `SimFrame`, `frameOf`, `bindFrame`, `withFrame`, `fwx/fwz/fsx/fsy`; `setArenaOrigin()` removed; `buildArena(scene, ar, f)` and `world(scene, ar, seed, f)`; `plaza.ts` alike; `setGroundOverride()`; the TPS clamp about the frame offset; `Stage.preview()` under `withFrame` | `src/game/coords.ts`, `src/battle/arena.ts`, `src/battle/arenas/{kit,plaza}.ts`, `src/battle/terrain.ts`, `src/battle/camera.ts`, `src/battle/stage.ts` | M0-02 | Battle vs CPU unchanged: `sim-check`, `terrain-check`, `balance-check` pass; screenshots of the 5 code-built arenas match at 1536 × 864 | 2.5 |
| M0-04 | 02 §5.4, §14 items 5-6; 23 §13 | `View.dispose()`, `View.retarget(scene, camera)`, `advanceFrame()` and `gpuIdle()` on the renderer, one `autoScale()` per rAF; `src/engine/warm.ts` `warmScene()` holding Battle3D's shot loop | `src/engine/renderer.ts`, `src/engine/warm.ts`, `src/battle/battle3d.ts` | — | Battle vs CPU warms with the same shots (node builds after Loading unchanged under `?perf`); a disposed View frees its targets (`renderer.info.memory`) | 2 |
| M0-05 | 02 §2-§4, §7-§8, §13; 01 §9 | `AdventureScene` stub registered before `BOOT()`; dynamic chunk; `fsm.ts` with the core modes; `FixedLoop` (60 Hz, MAX 4) and the system list; `bus.ts`; `registry.ts`; `tune.ts`; seeded `rng.ts` streams; `fault.ts`; dev console with `step(ticks)`, `goto`, `overlay(grid, box, perf)`; `R3D.adventure` | `src/main.ts`, `src/r3d.ts`, `src/adventure/{stub,index,scene,fsm,tune}.ts`, `src/adventure/core/{loop,bus,registry,rng,focus,fault,classic}.ts`, `src/adventure/dev/{console,overlays}.ts` | M0-02 | `index.html?debug`, then `goto r01 default`, enters the scene; Battle and Online sessions fetch no adventure chunk; a throwing system shows the dev fault panel while the loop runs on; `step(600)` advances 600 ticks with no rAF | 3 |
| M0-06 | 02 §14 item 17, X19; 11 §9; 17 F2; 21 §10 | `tools/import-adv.mjs` → `public/adv/{party,follower,temperament,savefile}.js` with named patches (`skills-3d`, `PA3D-ADV1` magic, nothing region-specific); `tools/build-adv-dex.mjs` → `public/adv/pokedata.js` (ADV_DEX v2) from PokeAPI CSVs at a pinned commit; `tools/lib/pokeapi.mjs`; global types | `tools/{import-adv,build-adv-dex}.mjs`, `tools/lib/pokeapi.mjs`, `public/adv/*.js`, `src/game/globals.d.ts`, `.gitignore` | UD-06 | `build-adv-dex` self-checks pass (curves at all 600 points, Bulbasaur's SV rows, Kadabra's `cord` edge, output ≤ 600 KB); the 2D `adv-check` cases for catching, EXP and `.sav` crypto pass under node | 3 |
| M0-07 | 07 §1-§2, §5, §8, §12-§13; 03 §7-§9 | Bake core: shapes → heights, paths, paint and regions → flags, materials and areas; PA3G v1 tiled grid; PA3P props; `ZoneDefV1` `zone.json`; `map.png`. `tools/adv-bake.mjs`; `tools/lib/terrain-shapes.mjs` (`shelf`, `dune`, `terrainOf`, `tiers` moved out of `make-arena.mjs`); grid reader with the byte sniff; `r01` greybox source; slice rows of `region.json`, `tiers.json`, `materials.json` | `src/adventure/bake/*`, `src/adventure/world/grid.ts`, `tools/adv-bake.mjs`, `tools/lib/terrain-shapes.mjs`, `tools/make-arena.mjs`, `content/adventure/zones/r01.zone.json`, `src/data/adventure/{region,tiers,materials}.json`, `tsconfig.json`, `.gitignore` | M0-05 | `r01` bakes in ≤ 1.5 s; two bakes are byte-identical; the measured grid size replaces 07 §13's estimate; the world pass, rules 1-4, is green on `r01` | 5 |
| M0-08 | 07 §4-§5, §7.1-§7.2, §10-§11; 02 §10; 23 §3.2 | Zone runtime: `zone.ts` (≤ 3 resident, preload 120 m), `tiles.ts` (LOD 0.5 / 2 / 8 m in a worker, ≤ 2 uploads a frame), the splat material on `NOISE`, prop blocks of 128 m with `instanceMatrices(o.cull)`, `kit-host.ts` (one `kit.lights()` rig, fog, sky after the opaques) | `src/adventure/world/{zone,tiles,props,kit-host,light}.ts`, `src/world/{assets,noise}.ts`, `src/battle/arenas/kit.ts` (`tallGrass` options) | M0-07, EXT-02 | `r01` at 1536 × 864 on the high tier: ≤ 350 draws over all passes, frame p95 ≤ 16.7 ms, 0 node builds after warm-up over a 2-minute walk | 5 |
| M0-09 | 06 §2-§4, §6.1-§6.2, §8, §10 | `world/move.ts` (2.5D solver; `canStep`, `hopUp`, `ledge`; distance field in a worker); `actors/player.ts` with a capsule body until EXT-12; `camera/{director,explore,blend}.ts` writing `LENS` | `src/adventure/world/move.ts`, `src/adventure/actors/player.ts`, `src/adventure/camera/{director,explore,blend}.ts`, `src/world/lens.ts` (comment) | M0-08 | 06 §10 checks 1, 2 and 4 on `r01`; controller and camera ≤ 0.15 ms a frame; no allocation per tick | 4 |
| M0-10 | 02 §6.1, A4; 09 B2, §10.1; 03 §9 | `battle/box.ts` `cutBox` (steps 1-7); `battle/advb.ts` (`solidAt`, `clamp`, `shotHit`, `los`, with 03's flier rule over mask 1); `tools/sim-adventure.mjs` with `adventure sidestep side`, `adventure cpu mask`, `adventure cpu los`, pushed before `DAMAGE_PATCHES`; `tools/adv-battle-check.mjs --quick` | `src/adventure/battle/{box,advb,types}.ts`, `tools/{sim-adventure,import-sim,adv-battle-check}.mjs`, `public/sim/battle.js` (regenerated) | M0-07 | `cutBox` < 2 ms; `sim-check`'s digest unchanged with the patches; 200 CPU-vs-CPU fights on `r01` boxes: no entity in a masked cell over 0.5 s, no CPU stalled 3 s out of range, every fight over within 180 s | 3 |
| M0-11 | 02 §5.1, §6.2, §14 items 8, 10-12; 09 §2.2, §10.2 | `BattleStage`, `setStage()`, `releaseArenaStage()`, `attach({ stage, adopt, warm })`, `releaseBodies()`; `src/battle/gait.ts` extracted (`MonView.update` output identical); `MonView.adopt`, `release`, `appendBody`; `vfx.setFloor()` and `{ weather: false }`; `TrainerReactions` over any rig; `battle/{stage,field,watch,engage}.ts` (the `send` trigger); `zaCountdown()` skips field fights | `src/battle/{battle3d,mon,gait,vfx,trainer}.ts`, `src/adventure/battle/{stage,field,watch,engage}.ts`, `public/ui/za-theme.js` | M0-03, M0-04, M0-09, M0-10, EXT-04 | 50 `send` starts on `r01`: stall p95 ≤ 100 ms and `builds.total` unchanged from `begin()` to GO; 09 §11's no-pop asserts; 02 §5.2's coordinate regression check (box ≥ 100 m from the origin, Summary opened, a gym prefetch: 1 mm); Battle vs CPU unchanged | 5 |
| M0-12 | 08 §5-§6, 18 §3.2, 09 §3.6, §5 (subsets) | A stub spawner (one passive Grade A species on baked points, 25-90 m away, never in view); `actors/wild.ts` idle and wander; a heel follower on `Player.trail`; both flee rules; KO → `battleOut` with the lead back as follower | `src/adventure/world/spawner.ts`, `src/adventure/actors/{wild,follower,owmon}.ts` | M0-11 | A 20-minute bot walk on `r01` spawns nothing in view or within 25 m; fleeing by the edge (0.8 s) and by distance (15 m for 1.5 s) both end the fight; the follower never pops in view | 2 |
| M0-13 | 21 §2-§3, §9 (subset) | Schema subset (`AdvSaveV1`: pos, party, flags), `crc32`, `backend-idb`, `records`, `lock` (Web Lock), `store` (`create`, `open`, `saveNow`); console `saves.selftest` | `src/adventure/core/save/{schema,crc32,backend-idb,records,lock,store}.ts` | M0-05 | Save → reload restores position and party exactly; a flipped byte loads the previous generation; a second tab can't write the slot | 2 |
| M0-14 | 25 §4.1, §7, §9; 23 §11.4; 29 §2 | `pages.yml` jobs `checks` and `build`, with `deploy` needing both; the `adv-check` runner (`Finding`, `Pass`, `--gh`, `--changed`, `--cost`); `tools/check-privacy.mjs`; `tools/site-size.mjs --gate` (name per M0-01); `.gitattributes`; package.json scripts `typecheck`, `adv:bake`, `adv:check`, `adv:gen`, `adv:test` | `.github/workflows/pages.yml`, `tools/{adv-check,check-privacy,site-size}.mjs`, `src/adventure/check/types.ts`, `.gitattributes`, `package.json`, `.gitignore` | UD-16, M0-07 | A pull-request run finishes in ≤ 10 min; a broken `r01` rule blocks the deploy and the last site stays live; the privacy scan fails a fixture holding an absolute path; the size gate prints its groups | 3 |
| M0-15 | 29 §3.1, §4; 25 T1, T6 | `tools/lib/sim-ctx.mjs` `loadClassic()`; `tools/test/` with `box.test.mjs`, `advb.test.mjs`, the coordinate regression, the `TUNE` snapshot and the damage fingerprint | `tools/lib/sim-ctx.mjs`, `tools/test/**`, `package.json` | M0-10 | `npm test` ≤ 30 s; a `TUNE` write or a damage change fails the fingerprint; a seeded failure prints `SEED=` | 2 |
| M0-16 | 07 W14, §6, Q10 | `reversedDepthBuffer` behind a flag in `createRenderer()`; the soft-particle depth in `quads.ts` read through a float `DepthTexture`; battle screenshots compared; the choice recorded in 07 §6 | `src/engine/renderer.ts`, `src/battle/fx/quads.ts` | M0-08 | Shallow water on `r01` shows no depth fighting at 300 m, and the 5 arenas' screenshots match within the VR threshold; otherwise standard depth with near 0.3 m is chosen | 1.5 |
| M0-17 | 23 §12; 29 §11, §13.1 | `?perf` spans `tick`, `present`, `stream`, `warm`; a partial bench route on `r01` with 4 scripted fights writing p50 / p95 / p99 to `reports/perf/`; measured numbers fed back into 07 §13 and 23 §3 | `src/engine/perf.ts`, `content/adventure/bench/slice.json`, `src/adventure/dev/bot/pilot.ts` | M0-08 to M0-16, EXT-01 | G0: `r01` streams; a field fight starts in place; L0-L3 green for `r01`; 29 §13.2 items 1 and 4 run on `r01` | 2 |

## 3. M1: vertical slice

Goal: 01 §6.2, complete. Slice content work (zones, scripts, trainers, spawn tables) starts after EXT-04, EXT-06 and EXT-12 have landed (01 §6.2). Exit: G1, then G2 with AC1-AC10.

### 3.1 Runtime

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-01 | 02 §3-§4, §13; 16 U3-U4 | Every mode of 02 §4 (`cutscene`, `result`, `blackout`, `fault` added); the overlay stack (`blocksWorld`, `pausesBattle`, `opaque`); touch.js's facade fields; `focus.suppressHeld()`; fault recovery by scope and the device-loss path; the `adv:data` watcher; HMR re-registration of systems, overlays and modes | `src/adventure/{fsm,scene,stub}.ts`, `src/adventure/core/{focus,fault}.ts`, `src/adventure/dev/hot.ts`, `vite.config.ts` | M0-05 | Every transition is reachable from the console and logs once on the bus; a key held across a mode change reads false until released; 5 faults in 10 s reach `fault` with the last autosave intact; editing a zone, table or script in dev reloads it without dropping the world | 3 |
| M1-02 | 23 §4-§5, §8-§9; 02 §10, X9; 07 §11 | `core/assets.ts` (lanes, 6 fetches, 2 retries, fallbacks); `world/residency.ts` (ETA residency, 2× preload above 8 m/s, the WarmQueue sliced per mesh); `core/sched.ts` (ms budget per mode, nothing in `battleIn`); `core/mem.ts` (byte ledger, LRUs with pinning); the bake manifest `zones/index.json` with sizes, hashes and versioned URLs; `releaseSpecies()` in use; `world/matlib.ts` | `src/adventure/core/{assets,sched,mem}.ts`, `src/adventure/world/{residency,matlib}.ts`, `src/adventure/bake/manifest.ts`, `src/engine/models.ts` | M0-08, EXT-02, EXT-04 | No unloaded neighbour's wall at any slice seam at 6.5 m/s, or at 11 m/s by console; no task over 8 ms outside loading screens; the leak loop (20 T01-R01 crossings, 5 D01 door trips) within 2 % of `renderer.info.memory` and 5 MB of the ledger | 6 |
| M1-03 | 23 §2, §6.5, §7, §13 | `core/tier.ts` (`TierCfg`, first-launch pick, Settings → Graphics "Auto (Medium)"); the 1 Hz governor, never mid-fight; the 60 fps cap; `renderer.setBudget/setFloor`; `powerPreference`; `InkPass` skipping `userData.ink === false`; shadow proxies on layer 1; layer 2 on the main and head-cam cameras | `src/adventure/core/tier.ts`, `src/engine/renderer.ts`, `src/adventure/world/proxies.ts`, `src/battle/battle3d.ts` | M0-04, M0-08 | Forcing each tier applies its caps live with 0 node builds; the medium tier holds `autoScale` ≥ 0.8 on the bench; draws per view within 23 §3.3 | 4 |
| M1-04 | 23 §10; 16 §11.3 | `ui/loading.ts`: one full screen for entry, Continue and blackout, with stages and a time budget; doors fade, seams never load | `src/adventure/ui/loading.ts` | M1-02, EXT-06 | Continue ≤ 15 s warm and ≤ 45 s cold on the bench, throttled to 2.5 MB/s | 1 |

### 3.2 World

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-05 | 07 §3.1-§3.2; 25 §8 | The zone editor (`lab.html?zone=`, dev only): layer, inspector, kit, check and time panels; paths with a grade readout, shapes, paint, regions, buildings on the module grid, markers, links; overlays for flags, fight windows under 35 % open, relief over 12 m, sight cones and draws per block; live tile re-bake ≤ 50 ms; the walk capsule (r 0.38 m); fight preview and "Export arena"; `/__adv` saves with a base hash | `src/lab.ts`, `src/lab/zone/editor/**`, `vite.config.ts`, `src/adventure/check/**` | M0-07, M0-09, M0-10 | Saving `r01` writes its source in stable key order, bakes, runs `world` and `walk` and hot-reloads in ≤ 1.5 s + ≤ 3 s; a stale save gets a 409; no editor code in the production bundle | 5 |
| M1-06 | 07 §3.3, §4, §12; 23 §6.2, §11.3; 24 §6 | `tools/adv-kits.mjs` (lib-merge `Bake`: weld, index, LOD simplify, quantize, WebP caps, `extras.baked`); kit manifests with `PropMeta.collider` and a licence whitelist; output to `tools/src/stage/` until promoted | `tools/{adv-kits,deploy-ignore}.mjs`, `content/adventure/kits/*.kit.json`, `public/adventure/kits/*.glb` (milestone commits), `src/world/props.ts` | M0-08, EXT-02 | `nature`, `nature-x`, `lg` and `arena` kits within 07 §13 (≤ 3 MB a kit; `lg.glb` ≈ 1.5 MB); the kit rules of the perf pass green; `public/arena/*.glb` leaves the deploy after the owner's OK (24 Q5) | 4 |
| M1-07 | 07 §6, §7.3-§7.4 | Water bodies (flat lakes, spline rivers via `WorldQuery.waterY`), runtime ground cover within 30 m, baked tall-grass circles shared by drawing, cell flags and `cutBox`, `ifade` and `lens.fadeMask()` for room roofs and near walls | `src/adventure/world/{water,cover}.ts`, `src/world/{props,lens}.ts`, `src/battle/arenas/kit.ts` | M0-08 | A lurker's circle matches its drawn grass patch within 0.1 m in the editor overlay; water ≤ 0.5 ms and cover ≤ 0.9 ms GPU on `r01` | 4 |
| M1-08 | 07 §9; 06 §6.3; 02 §5.3 | Seams with paired cells; `black` doors into exclusive zones (gyms, D01 floors); in-place interiors with a 0.2 s roof fade; fixed-yaw room rigs with a direction hold | `src/adventure/world/{zone,triggers}.ts`, `src/adventure/camera/room.ts`, `src/adventure/bake/links.ts` | M1-02, M0-09 | Walk rule W5 green; no house-wall interior seen from a room rig in T01's enterable houses (06 §10 manual pass) | 3 |
| M1-09 | 19 §1-§2, §8, §10; 07 §10 | `core/clock.ts` (game clock, 8 blocks, Rest once a game day); `src/world/daylight.ts`; sky shade; `View.grade` and `View.bloom` uniforms; `DAY.rimK`; night windows, halos and pools; `kit.ts lights()` keeping its rig; Battle3D `resetDay()` | `src/adventure/core/clock.ts`, `src/world/daylight.ts`, `src/engine/{renderer,toon}.ts`, `src/battle/arenas/kit.ts`, `src/battle/{battle3d,portrait}.ts`, `public/adventure/scripts/global/svc.rest.jsonc` | M0-08 | 0 node builds over a full game day; `lab.html?sky` captures 8 blocks per biome at 1536 × 864; Battle vs CPU after an adventure session renders at today's grade | 7.5 |
| M1-10 | 19 §3, §8, §10; 02 §6.1 | The `ADVWX` port (region slots, fronts), transitions and integrators; the overworld `WeatherField` (4,096 quads, holes); splashes; wet and snow terrain terms; the Weather effects setting; sim weather mapping for fights | `src/adventure/world/weather.ts`, `src/battle/fx/weather.ts`, `src/world/splash.ts`, `src/battle/{vfx,arenas/kit}.ts` | M1-09 | The weather pass (10,000 slots per zone within ± 2 % of band weights); a field fight's sim weather is its box centre's mapped value; storm ≤ 0.4 ms GPU | 4 |
| M1-11 | 19 §4, §6, §9 | `LifeField` motes and creatures, bird flushes, fish shadows; NPC weather filters and shelters. Lean-slice lever (README §5.4) | `src/adventure/world/life.ts`, `src/adventure/actors/npc.ts` | M1-09, M1-26 | ≤ 5 draws for all life, never a Pokémon; the quality steps drop it while `autoScale` stays under 0.8 | 6.5 |
| M1-12 | 03 §2, §7, G6; 07 §10.4 | The slice in `region.json` (maps, links, gates, caps, opening bands, biomes); `tools/adv-region-ascii.mjs`; `world/far.ts` skyline sampling in `skyDome()`'s shade; landmark proxies; `far-biome.png` | `src/data/adventure/region.json`, `tools/adv-region-ascii.mjs`, `src/adventure/world/far.ts`, `src/adventure/bake/far.ts` | M0-07, M1-06 | The docs pass (03 §2's maps equal the tool's output); skylines ≤ 40 KB each; Kingpost Bridge and the Old Ring visible from T01 | 3 |

### 3.3 Player and partner

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-13 | 06 §5, §7; 01 P4 | `actors/avatar.ts` over `buildAvatar()`; `AvatarAnimator` (phase-synced walk, run and sprint blend; hop, mantle, land, interact, pickup, upper-body throw, lean, head look-at); `public/avatar/clips.json`; interaction selection and `zaWorldPrompt` | `src/adventure/actors/{avatar,avatar-anim,player}.ts`, `public/avatar/clips.json`, `tools/build-trainers.py`, `tools/avatar/clipmap.json`, `public/ui/za-theme.js` (`zaWorldPrompt`, `ZK` caps) | EXT-12, M0-09 | A sprint stops within 0.8 m; `tools/arm-clip-check.mjs` passes on every avatar clip; foot slip ≤ 15 % at 4.5 m/s | 5 |
| M1-14 | 18 §2-§3, §7, §9; 02 X11 | `actors/follower.ts` (the `ADVF` port on `Player.trail`): heel slot by size class, catch-up (silent out of view, ball in view), idle life (`Wait`, else `Idle`), reactions, doors; `FIELD_GAIT` and `measureStride()` in `gait.ts`; `follow.json`; `HeadLook.ts`; `lab.html?follow` | `src/adventure/actors/{follower,owmon}.ts`, `src/battle/{gait,mon}.ts`, `src/engine/anim/HeadLook.ts`, `src/data/adventure/follow.json`, `src/lab.ts` | M0-12, M1-13 | 18 §9 checks 1-2: never in a wall or keep-out cell, ≤ 0.5 % of ticks lost without a catch-up, no teleport in view; Grade B bobs 2.5-8 per second; present ≤ 0.35 ms | 6 |

### 3.4 Wild Pokémon

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-15 | 08 §2-§8, §12-§13; 19 §3.4 | Slice encounter tables (08 §4.1 with 04 §6's `d01b` edit); `species-ow.json`; the 2 Hz spawner over baked `spawnPts`; 10 Hz brains by temperament; the `noticeT` meter; telegraphs ≥ 0.8 s; lurkers with a 0.7 s rustle; pile-on queues; the post-fight calm; the lock-on tag in `drawLockBrackets()` | `src/adventure/actors/wild.ts`, `src/adventure/world/{spawner,awareness}.ts`, `src/data/adventure/{encounters,species-ow}.json`, `src/battle/lockon.ts`, `src/battle/battle3d.ts` (`overlay()`), `public/ui/za-theme.js` (`drawHUD` tag) | M0-12, M1-02, M1-09 | The encounter pass, checks 1-10, on the slice zones (no spawn in view or within 25 m; ≤ 12 species per half-day; Grade A ≥ 70 % per table); wild AI and spawner ≤ 0.8 ms per frame on average | 8 |
| M1-16 | 08 §11; 23 §6.5 | `mergeBody()` per species in its WarmQueue slot; the shadow layer for distant bodies; `userData.ink` off beyond 25 m; the draw-sum cap (≤ 120, nearest first); `draws` in `body-meta.json`; animation bands (full rate ≤ 25 m for 6 bodies, 15 Hz to 60 m, frozen beyond) | `src/engine/models.ts`, `tools/body-meta.mjs`, `src/data/body-meta.json`, `src/adventure/actors/wild.ts` | M1-15, EXT-04 | A 6-Doduo herd costs ≤ 48 draws within 20 m; wild animation ≤ 1.0 ms p95 in `?perf`'s `mons` span; encounter check 11 green | 4 |

### 3.5 Battle integration

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-17 | 09 §2.1, §7-§8; 16 §2.5 | Triggers `send`, `contact`, `ambush`, `sight`, `talk`, `script` with their refusals; the engage chip; `battle/curtain.ts` (box-edge strips); the 0.6 s camera blend; music push and pop (zone out 0.4 s, battle in 0.25 s) | `src/adventure/battle/{engage,curtain}.ts`, `src/adventure/camera/blend.ts`, `src/adventure/ui/hud.ts`, `src/adventure/audio/music.ts` | M0-11, M1-15 | 50 starts per trigger pass AC2; every refusal shows its reason; a key held into `battleIn` fires nothing | 3 |
| M1-18 | 09 §3; 15 §2; 04 S04 | Pile-ons (`side.queue`, `m.at`, `appendBody`, late joiners); the avatar in the fight (`battle/trainer.ts`: 4.5 m behind the partner, `sidestepFrom` with `me`, `TrainerReactions`); the item wheel (sim at 0.2×, a shared 6 s cooldown, cap 2 + foe team size); flee; the `SideScripts` composer; `SIDE_SCRIPTS.meowth` | `src/adventure/battle/{field,trainer,scripts}.ts`, `src/adventure/ui/extras.ts`, `src/adventure/story/side-scripts.ts` | M1-17, M1-23 | `adv-battle-check` check 4 (side-script layers); the tutorial can't be lost; a search finds no write to `side.script` outside `SideScripts` | 5 |
| M1-19 | 09 §5-§6; 11 §1.2, §4.4; 27 DB13 | `BattleOutcome`; `battle/rewards.ts` (purse, `award()` × `pace()`); non-blocking EXP and level pages after `battleOut`; `learnMove`; the 7.5 s evolution cutscene; `save.pending`; blackout to `lastHeal` with `blackoutLoss()`; result beats of 0.3-2.4 s | `src/adventure/battle/rewards.ts`, `src/adventure/ui/result.ts`, `src/adventure/progress/{growth,evolve}.ts`, `src/adventure/items/economy.ts` | M1-18, M1-22 | `adv-battle-check` check 3 (settle and EXP cases); closing the tab on a result page replays the pending pages on load | 5 |
| M1-20 | 05 §1.1, §1.3, §5; 02 §6.3, X2 | `prefetchArena()` with a holder scene and cache per ground; `releaseArenas()`; `load()` taking a cached view; `startKeeperFight()`; `src/battle/arenas/hall.ts` (G01's theme); `masks.ts`; `make-arena.mjs ADV=1` writing `g01.k` and `g01.w` with baked masks; `terrain(baked)`; `stageCine`; the gym stage borrowing the overworld `View` | `src/battle/{battle3d,arena}.ts`, `src/battle/arenas/{hall,masks,kit}.ts`, `tools/make-arena.mjs`, `src/data/adventure/arenas.json`, `public/adventure/arenas/*.mask.png`, `src/adventure/battle/arena.ts` | M0-11, EXT-04 | The door budget over 10 entries: black ≤ 0.8 s p95 on a warm cache; the prefetch adds no main-thread task over 50 ms; both grounds within 60 MB GPU; gym check 3 on `g01.k` and `g01.w` | 5 |

### 3.6 Catching, progression, items

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-21 | 10 §1-§11; 09 §3.5 | `src/adventure/catch/{types,odds,throw,body,capture,sense,sneak,balls}.ts`; slice rows of `balls.json`; `ballMesh()`; `MonView.absorb/emerge`; `rayCylinder()`; release events on the `throw` clip; the capture hold; the `BALL_SENSE` layer; catch TIPs and the reticle | `src/adventure/catch/*`, `src/data/adventure/balls.json`, `src/battle/fx/ball.ts`, `src/battle/{mon,camera,trainer,battle3d}.ts`, `public/ui/za-theme.js` (`ZA_DESC`) | M1-18, UD-09 | The catch pass, checks 1-6 (golden odds; 200 bot throws at a still target 10 m away hit ≥ 99 %; a catch in ≤ 3.6 s); `adv-battle-check` check 2 (the capture hold) | 7 |
| M1-22 | 11 §1-§8, §10-§11 | `src/adventure/progress/{growth,moves,evolve,friend,nick}.ts`; `progress.json` (TM01-08, slice overrides); the relearner; the nickname flow; party and box rules (the box writable only at heal points); `zaMonName()` | `src/adventure/progress/*`, `src/data/adventure/progress.json`, `public/ui/za-theme.js` | M0-06 | The progression pass, checks 1-8 (curves; legal start moves for every spawn row; snapshot legality; the lead within ace − 3 … ace at G01's door) | 5 |
| M1-23 | 15 §1-§2, §4-§8; 27 DB13 | Slice rows of `items.json` (23 bag rows and TM01-08); `items/{registry,effect,fight,economy}.ts`; `shops.json` (`mart.t01`, `mill.t01`); `economy.json`; pickups `pk.<zone>.<id>` and 5 berry bushes; the item atlas (`tools/build-adv-items.mjs`, or glyph chips without UD-06) | `src/data/adventure/{items,shops,economy}.json`, `src/adventure/items/*`, `tools/build-adv-items.mjs`, `public/adventure/ui/items.webp` | M0-06, UD-06 | The items pass (the slice purses total ≈ 1,516 against the 1,568 line); a search finds no call into `ADVP`'s item code | 5 |

### 3.7 Scripts, dialogue, people, story

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-24 | 14 §1-§9; 02 X18 | `src/adventure/script/{types,flags,expr,load,vm,ops,dispatch,host}.ts`; generated `flags.gen.ts`; `tools/adv-gen.mjs`; `tools/lib/adv-sim-host.mjs`; `story/quests.ts`; `uses` interactables; segments, commit points and undo; F9 Story and Scripts tabs; console `flag`, `why`, `trig`, `script`, `next`, `beat`, `preset` | `src/adventure/script/*`, `src/adventure/story/quests.ts`, `src/adventure/dev/inspect.ts`, `tools/adv-gen.mjs`, `tools/lib/adv-sim-host.mjs`, `tools/adv/script.schema.json`, `src/data/adventure/{quests,triggers,flag-renames}.json`, `vite.config.ts`, `.vscode/settings.json` | M1-01 | The script pass, S1-S10, green on the slice scripts; VM and dispatcher ≤ 0.25 ms a tick on average | 9 |
| M1-25 | 13 §2-§8, §10-§11 | `ui/{dialogue,choice,numrow,bark,letterbox,log,skip}.ts`; `text/{strings,markup,layout,typer}.ts`; `audio/voice.ts` blips; `camera/cut.ts` (`CutCam`, `ShotDef`); `script/cue.ts`; `tools/adv-strings.mjs`; `Portrait` subjects for avatars | `src/adventure/ui/*`, `src/adventure/text/*`, `src/adventure/audio/voice.ts`, `src/adventure/camera/cut.ts`, `src/adventure/script/cue.ts`, `src/battle/portrait.ts`, `src/data/adventure/{voices,text-metrics}.json`, `public/adventure/dialogue/en/{common,ui,names}.json`, `tools/adv-strings.mjs`, `public/ui/za-theme.js` (banner section), `tools/src/icons-src/build-icons.mjs` | M1-24, EXT-05, EXT-06 | The dialogue pass (13 §7); overlay ≤ 0.35 ms a frame; `?textcheck` with a 12-character name at 1280 × 720 overflows nothing | 7 |
| M1-26 | 12 §1-§7; 09 §2.1 | `actors/{npc,people}.ts`; `world/{crowd,sight}.ts`; `trainers.json` (the slice roster, G01's trainers and keeper, story rows); `classes.json`; `people.json` (26 presets); `clips-adv.bin` from `tools/pack-clips.mjs --glb`; the sight decal; walk-up; rematch flags; `SpectatorReactions` | `src/adventure/actors/{npc,people}.ts`, `src/adventure/world/{crowd,sight}.ts`, `src/data/adventure/{trainers,classes,people}.json`, `tools/{pack-clips.mjs,build-trainers.py}`, `public/adventure/people/clips-adv.bin`, `src/battle/trainer.ts` | M1-13, EXT-12, EXT-13, EXT-14 | The people pass, checks 1-8 (face rules; sight cones on fightable ground; ≥ 35 % open at the hail point; 0 node builds for 10 NPCs of warmed presets); 16 visible people ≤ 96 draws | 8 |
| M1-27 | 04 §1-§8; 14 §10 | `story.json` (cast, beats S00-S14, rival 1, TIPs, flags); `story/{story,rivals,teams,side-scripts,tips}.ts`; scripts `story/s00`-`s14`, `story/disp`, `global/lib.ready`; about 275 dialogue boxes; `claimStake()` and `claimBoard()`; `tools/adv/{banned-names.txt,identity-donors.json}`; the Ring Log's content | `src/data/adventure/story.json`, `src/adventure/story/*`, `public/adventure/scripts/{story,global}/*.jsonc`, `public/adventure/dialogue/en/*.json`, `src/world/props.ts`, `tools/adv/*` | M1-24, M1-25, M1-26, UD-02, UD-03 | The story pass, checks 1-10 (the order simulation, badges 0 → 1, early and late; rewards behind flags; idle ≤ 20 s; copy budgets; banned names); each S beat fires once in the bot run | 8 |

### 3.8 Gym G01

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-28 | 05 §1-§2, §4, §7; 16 §8 | `world/hazards.ts` (the eight kinds, fairness rules, Slower gym hazards, the hand across); the `g01` zone (barn, loft, paddock); the Stampede Yard course; the Loft Run and its setting post; the practice ring anchor; Ring Steward and door warden; Hob's team rows; the badge award (`zaMarquee`, `zaInfoCard`); `ui/menus/{badges,lore}.ts`; G01's row in `gyms.json` | `src/adventure/world/hazards.ts`, `content/adventure/zones/g01.zone.json`, `src/data/adventure/gyms.json`, `src/adventure/ui/menus/{badges,lore}.ts`, `public/adventure/scripts/gym/g01*.jsonc` | M1-20, M1-24, M1-26 | The gym pass, checks 1-6 (the course bot finishes in ≤ 120 s with ≥ 1.0 s windows at the 4.5 m/s run, the hard branch at 6.5 m/s; Hob inside 27 §4.3's window) | 6 |

### 3.9 UI

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-29 | 16 U1, U12, §13, §16; 01 §7.1 | `src/adventure/ui/za.ts` (typed globals with guarded fallbacks); `ui/kit.ts` (`adv*` parts); the ADVENTURE hero card in F's `MenuScene` override (`items[6]`, the three-column `ZA_MENU`, `st.mid`, sub-lines by `adv.index` state); `ZA_DESC.Adventure` | `src/adventure/ui/{za,kit}.ts`, `public/ui/za-theme.js`, `src/game/globals.d.ts`, `tools/src/icons-src/build-icons.mjs` | EXT-05, EXT-06, EXT-09 | VISUAL-PLAN §4.2's main-menu checks as amended by 01 §7.1's sign-off; a lint finds no adventure screen drawing outside `za.ts` | 3 |
| M1-30 | 16 §2; 19 §1.5; 21 §5 | `ui/hud.ts`: the round minimap from `map.png`, area banner, objective marker, party row in the battle HUD's pixels, engage chip, notices, TIP strip, autosave pip, sky chip | `src/adventure/ui/{hud,kit}.ts` | M1-29, EXT-07 | A fight starts with no HUD element moving (the VR `ui` suite); the HUD within 16 §2.7's budget | 4 |
| M1-31 | 16 §3-§6; 15 §3 | `ui/menus/{pause,party,summary,learn,bag,dex}.ts`, the Pokédex Types tab; the turntable on `Stage` with the borrowed overworld `View` and `rig: 'kit'` | `src/adventure/ui/menus/*`, `src/battle/stage.ts`, `src/r3d.ts`, `src/engine/warm.ts` | M1-29, EXT-08 | ≤ 3 inputs to heal, swap the lead or throw, on pad and on keyboard (01 P5); menu depth ≤ 4; no overworld render under opaque screens | 6 |
| M1-32 | 16 §7-§11; 21 §4.3; 28 §2 | `ui/menus/{map,card,ringlog,box,centre,shop,options,save,slots,journey,comfort}.ts`; the New Journey flow (slot → Your trainer → comfort → S00) | `src/adventure/ui/menus/*`, `public/ui/za-theme.js` (`adv.index` card states) | M1-31, M1-34, EXT-13 | New Journey reaches S00 with Profile's name and look; the box is writable only at heal points; Journeys shows the ok, damaged and newer states from fixtures | 6 |

### 3.10 Audio, saves, difficulty, options

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-33 | 20 §1-§9 | `src/adventure/audio/{index,music,amb,synth,emitters,foley,cries,sfx,listener,reverb,mix}.ts` on AU1; `music.json`, `battle-music.json`, `amb.json`, `foley.json`, `sfx.json`, `audio-src.json`; `tools/adv-audio.mjs` (encode, loudness, loops, the CREDITS audio block); `gustAt()` | `src/adventure/audio/*`, `src/data/adventure/{music,battle-music,amb,foley,sfx,audio-src}.json`, `tools/adv-audio.mjs`, `src/audio/*` (AU1 extensions), `src/world/wind.ts`, `public/CREDITS.txt` | EXT-11, UD-05 | The audio pass, checks 1-4; 20 §9's browser checks (R01 at −24 ± 2 LUFS; one crossfade per seam crossing; battle in 0.25 s ± 30 ms; no gap at any loop end) | 8 |
| M1-34 | 21 §2-§11 | All of `core/save/` (normalise, validate, migrate, records with cells `a`, `b`, `auto0-2`, `premig`, `trash`; `backend-ls`, `backend-mem`; autosave triggers; takeover; `.sav` through `savfile.js`; thumbnails); `define: { __BUILD__ }`; fixtures `slice-start`, `slice-end`, `v1-full` | `src/adventure/core/save/*`, `vite.config.ts`, `tools/lib/build-id.mjs`, `tools/fixtures/adv-saves/*`, `src/game/globals.d.ts` | M0-13, M1-24, UD-11 | The save pass, checks 1-12 (round trip; fixtures; corruption; double buffer; quota; newer; ≤ 256 KB; a write ≤ 4 ms of main thread) | 6 |
| M1-35 | 27 §1-§8; 09 §2.2 | `src/adventure/difficulty.ts` and `difficulty.json` (presets, `tierFor()`, `pace()`, `fullTo()`, `gated()`, `blackoutLoss()`, the struggle offer, the Walker's Oath); `tools/adv-balance.mjs` (`curve --table`); `balance-check.mjs --adv --exchange --items`; fight logging | `src/adventure/difficulty.ts`, `src/data/adventure/difficulty.json`, `tools/{adv-balance,balance-check}.mjs` | M1-19, M1-22, EXT-01, UD-10 | 27 §1's table is printed from data; `balance-check --adv` medians of 25-60 s at 0-1 badges; both tools refuse to run unless `TUNE.DMG_SCALE` is 0.5 | 5 |
| M1-36 | 28 §2-§12; 06 §2 | `src/game/{binds,binds-default,captions}.ts` (parity table, remapping, latches, tap and hold, captions); `OPTS` rows through `zaSettingsRows()`; aim assist in `camera.ts`; the flash floor in `battle3d.ts` and `juice.ts`; `ui/menus/retry.ts`; `ui/touchlook.ts` | `src/game/{binds,binds-default,captions,input}.ts`, `src/battle/{camera,battle3d,juice}.ts`, `src/main.ts`, `src/r3d.ts`, `public/ui/za-theme.js`, `src/adventure/ui/{menus/retry,touchlook}.ts` | EXT-05, EXT-10 | 28's binds pass (every TIP glyph is an `ActionId`); pad-only and keyboard-only runs reach every action; ≤ 3 full-screen flash onsets a second in every mode | 7 |

### 3.11 Content: assets and zones

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-37 | 24 §13 items 2-16; 07 §13 | `lg` rebake; `extra`; `village` (whole kit ×1.5, 24 B11); `fantasy`; the `t01` unique kit; `d01`; `landmarks.glb`; the `g01` kit; 7 stand-in loops, the sting and 11 jingles under 20's ids; the `gym-leader-last` layer; 14 ambience one-shots and ≈ 45 SFX; avatar clip binaries; 26 presets; item atlas, badge sheet, emblem; palette and detail array; the `assets.json` ledger | `public/adventure/{kits,music,amb,sfx,ui}/*`, `src/data/adventure/assets.json`, `public/CREDITS.txt`, `tools/build-adv-badges.mjs` | M1-06, M1-33, UD-05, UD-06 | The asset pass green (every row `have`, ledger bytes equal the files, CREDITS lines present); the slice ≤ 40 MB with `kits` ≤ 13 MB and `music` ≤ 12 MB | 24 |
| M1-38 | 03 §4.1; 04 S01-S02, S11; 12 §5.5 | `t01` Brambleford: mill, Threshing Barn shell, jetty, 6-8 houses (2 enterable), Centre and Mart interiors, lanes, markers, NPC spots, pickups | `content/adventure/zones/t01.zone.json` | M1-05, M1-08, M1-37 | World and walk passes green; ≥ 1 point of interest per 70 m of main path; files ≤ 0.3 MB; ≤ 350 draws | 4 |
| M1-39 | 03 §4.2; 04 S03-S04, S09-S10 | `r01` Wend Meadows from the greybox: reed beds, weir, ford pocket, Kingpost Bridge and gatehouse yard, the Partner Pen, 3 trainer spots, the grotto exit | `content/adventure/zones/r01.zone.json` | M1-05, M1-37 | ≥ 7 points of interest on 540 m; fight windows ≥ 35 % open; people check 3 on its sight cones | 3 |
| M1-40 | 03 §4.2, §6 (SP1); 04 S05-S06 | `r02` Shepherd's Spur: the 8 → 30 → 18 m ridge, sheepfolds, the bothy heal point, the stile; the SP1 anchor from `arenas-dev.json` (`oldring`, `make-arena.mjs DEV=1`) | `content/adventure/zones/r02.zone.json`, `tools/make-arena.mjs`, `src/data/arenas-dev.json` | M1-05, M1-37 | `oldring` passes `sim-check` and `terrain-check` before it is baked; a snapped box reproduces it; ≥ 11 points of interest on 790 m | 4 |
| M1-41 | 03 §4.3; 04 S07-S09; 17 §5.2 | `d01a` and `d01b` Ringbarrow: galleries with 8 lintels, the ramp, the Lintel Hall (the boss box shrinks to fit), the grotto hop stair, both exits; the cave light preset | `content/adventure/zones/{d01a,d01b}.zone.json` | M1-05, M1-37 | ≤ 250 draws; both 0-badge loops have no dead end (walk rule W3); the boss box ≥ 24 × 18 m | 4 |

### 3.12 Tools and QA

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-42 | 25 §4, §8; 29 §6-§8 | Every slice pass wired into `adv-check` (`world`, `walk`, `controller`, `encounter`, `people`, `gym`, `catch`, `progression`, `items`, `story`, `script`, `dialogue`, `tier`, `docs`, `save`, `asset`, `origin`, `perf`); waivers; `--changed`; the opt-in pre-commit hook | `tools/{adv-check,adv-precommit}.mjs`, `src/adventure/check/**`, `tools/adv/{budgets,waivers}.json`, `.githooks/pre-commit` | M0-14, and the task that owns each pass | The fast lane over the slice zones ≤ 2 min; `adv-tier-check slice` reports every manifest line | 5 |
| M1-43 | 29 §3, §9, §12 | The headless world (`dev/headless.ts`); the `Bot` (pilot, goals from the pinned quest, fights through `FieldBattle.act()`); the `BattlePresenter` seam; route files; detectors and invariants; `tools/adv-play.mjs`; bot fixtures (`slice-start`, `slice-s06`, `slice-end`) | `tools/adv-play.mjs`, `src/adventure/dev/{headless,faults}.ts`, `src/adventure/dev/bot/*`, `content/adventure/bot/*.route.jsonc`, `tools/fixtures/adv-saves/*` | M1-27, M1-28, M1-34 | `adv-play slice --seed 1 --skill normal` reaches badge 1 in CI in ≤ 4 min; the same seed gives the same digest | 7 |
| M1-44 | 29 §10 | VR suites through `lab.html?vr=` and the game's `?vr=` (people, followers, zones, anchors, ui, battle); `tools/vr.mjs`; `freezeTime()`; machine-local baselines | `tools/vr.mjs`, `src/adventure/dev/{vr-lab,vr-game}.ts`, `src/lab.ts`, `src/engine/renderer.ts` | M1-30, M1-38 to M1-41 | Baselines approved for every slice zone and screen | 4 |
| M1-45 | 25 §7.2; 29 §2, §14 | `.github/workflows/qa-nightly.yml` (the bot matrix, sharded nightly passes, `adv-battle-check`, `balance-check --adv`, two bakes compared byte for byte); the F9 Report bundle (`AdvBugReport`); the issue template | `.github/workflows/qa-nightly.yml`, `.github/ISSUE_TEMPLATE/adv-bug.yml`, `src/adventure/dev/report.ts` | M1-42, M1-43 | The nightly runs in ≤ 45 min and mails on failure; an exported bundle reproduces its state from its `sav` | 2 |
| M1-46 | 23 §12; 29 §11 | The full bench route (t01 → r01 → r02 → d01 → t01, 4 fights), the leak loop, the 20-minute run log, per-GPU bases | `content/adventure/bench/slice.json` | M1-38 to M1-41 | AC2 and AC3 measured: 3 runs, medians recorded in `reports/perf/` | 2 |

### 3.13 Gates

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M1-47 | 29 §13.1, §13.4 | Gate G1: bug-bash charters 1-7, VR approvals, CI and nightly green | — | M1-01 to M1-46 | 29 §13.1's G1 row | 3 |
| M1-48 | 29 §13.2-§13.4; 27 §8.4 | Playtests: ≥ 2 testers new to the build (pad-only, keyboard-and-mouse-only) with timing logs; 27 §8.4's slice refit when 10 testers are available; the fix pass | as found | M1-47, UD-18 | No Critical or High bug open; timing logs inside the target | 8 |
| M1-49 | 01 §10; 29 §13.3; 23 §11.5 | Gate G2: the slice evidence table; the `npm run adv:promote` milestone commit; tag `adv-slice` | `public/adventure/**` (promoted binaries), `src/data/adventure/assets.json` | M1-48, UD-15 | Every row of 29 §13.3's slice table filled; AC1-AC10 hold | 2 |

## 4. M2: Region v1

Goal: 03's v1 map, story acts 2-5, 8 gyms in any order, the League, Link built last. Exit: G3 for each gym pack, then G4.

### 4.1 Systems

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M2-01 | 23 §11.5 rule 4 | The squash: an offline bundle, the strip list, `git filter-repo --strip-blobs-with-ids`, force push, fresh clones | `tools/site-size.mjs` (`--strip-list`) | M1-49, UD-15 | History about 430 MB on disk; Pages redeploys the same tree; the commit map is kept | 1 |
| M2-02 | 17 §2, §4.1-§4.3, §4.5, §4.7-§4.8, §7; 18 §6.8; 06 §8 | `actors/modes/{bike,surf,fish,climb,glide,meter}.ts`; teachers' lessons under the Timing setting; surf carriers and the raft (`raftMesh()`); `world/fieldfx.ts`; surf rows of `mounts.json`; clips (pedal, swim, `bike_sit`); `zaTimingMeter()` | `src/adventure/actors/modes/*`, `src/adventure/world/fieldfx.ts`, `src/data/adventure/mounts.json`, `src/world/props.ts`, `tools/import-adv.mjs`, `public/ui/za-theme.js` | M1-13, M1-14 | Field checks 1, 4 and 6 (reachability per ability set; Steady passes every lesson untimed) | 10 |
| M2-03 | 17 §3, §4.4, §4.6, §5, §6.1; 03 §8 rule 14 | Shears and pick gates (materials 22, 23); climb faces (24); the darkness term in `view()` and the Wick Lantern; glide pockets; the puzzle system (`ZoneDef.puzzles`); runtime grid layers (`blocks`, height patches, water levels); bike-lane rule W7 | `src/engine/renderer.ts`, `src/adventure/world/{puzzles,gates,move}.ts`, `tools/adv-check.mjs` | M2-02 | Field checks 2, 3 and 5; darkness ≤ 0.15 ms GPU | 6 |
| M2-04 | 16 §7; 17 §6.2 | The map's travel mode, `seen.heal.<map>` triggers, `UI.TRAVEL`, refusals; map pins with the pillar and minimap arrow | `src/adventure/ui/menus/map.ts`, `src/adventure/world/triggers.ts`, `src/adventure/tune.ts` | M2-03, UD-08 | Travel leaves and lands only at heal points already reached; the clock advances by 16 §7's rule; an autosave follows arrival | 2 |
| M2-05 | 08 §4.2, §9, §10; 19 §3.4 | v1 encounter tables; elders (`elders.json`, dens, bounties); the shiny palette remap; the statics table; the `adventure scale` patch | `src/data/adventure/{encounters,elders}.json`, `src/engine/toon.ts`, `tools/sim-adventure.mjs`, `src/adventure/actors/wild.ts`, `src/lab.ts` (`?shiny`) | M1-15, M1-16 | The encounter pass, checks 1-12, at v1 (≥ 150 species; every table ≥ 50 % Grade A); `adventure scale` matches its 9 call sites | 6 |
| M2-06 | 11 §3-§5; 05 §1.5 | 64 TMs in 8 sets; tutors; item, friendship and trade evolutions; the Ringcord; Keeper's Lore | `src/data/adventure/progress.json`, `src/adventure/progress/*`, `src/adventure/ui/menus/lore.ts` | M1-22 | Progression checks 3-8 at v1; the starter reaches friendship 160 by step 3 | 4 |
| M2-07 | 15 §1, §4-§5 | The full catalogue (~110 rows); the region Mart list by badges × town factor; specialities; the night market and barter; treasures; key items `k_lamp`, `k_kite`, `k_cablekey`, `k_report` | `src/data/adventure/{items,shops,economy}.json` | M1-23 | The economy check within ± 20 % of 15 §5.2's curve | 4 |
| M2-08 | 12 §2-§4; 09 Q5 | About 80 route trainers in 16 classes; 31 gym trainers; rematches; tag pairs; town crowds | `src/data/adventure/{trainers,classes,people}.json`, zone markers in `content/adventure/zones/*.zone.json` | M1-26, UD-04 | The people pass at v1; `balance-check --adv` medians of 60-120 s from 6 badges | 8 |
| M2-09 | 04 §2-§3; 14 §6 | Beats B2.0-B5.1; dispatches; claims C02-C08; rival fights 2-5 with fallbacks; the `main` quest's stages; about 1,045 more dialogue boxes | `src/data/adventure/{story,quests}.json`, `public/adventure/scripts/story/*.jsonc`, `public/adventure/dialogue/en/*.json` | each beat's pack (M2-19 to M2-26), UD-02 | The story pass's order simulation, badges 0 → 8, early and late: each beat fires once, the objective always leads somewhere live | 18 |
| M2-10 | 26 §2-§5, §7-§8 | 20 errands; 40 Waystones; 24 Lost Log pages; Imogen Leat's Pokédex rewards; Warden Requests, Gatherings, Fair Day; 41 feats | `src/data/adventure/{side,feats}.json`, `public/adventure/scripts/side/*.jsonc`, `src/adventure/side/*` | M1-24, the packs, EXT-01 | The side pass, checks 1-9 | 14 |
| M2-11 | 05 §3-§4; 16 §8 | The `l01` arena and the four courts (`court.ts`, `vantage.ts`); round state `lg.*`; the Elite Four and Moray; the Hall of Fame (`hof.ts`); `ui/league.ts`; credits ≤ 180 s | `src/battle/arenas/{court,vantage}.ts`, `src/data/adventure/league.json`, `src/adventure/ui/league.ts`, `src/adventure/ui/menus/hof.ts` | M1-20, UD-04 | Gym check 3 on the 4 courts and `l01`; a tab closed mid-court resolves as that court's loss on the current preset | 10 |
| M2-12 | 19 §5, §9 (v1 rows) | Lightning, flocks, the lantern float, kilns, umbrella routines, time-gated events | `src/adventure/world/{weather,life}.ts`, `src/world/splash.ts` | M1-10, M1-11 | ≤ 1 lightning flash per 6 s; 0 node builds across all 8 weather kinds | 3 |
| M2-13 | 20 §2.3-§2.4, §6 | Three sample-locked last-Pokémon layers, the threat pulse, beat-synced stingers, night mixes | `src/adventure/audio/{music,mix}.ts`, `src/data/adventure/battle-music.json` | M1-33 | 20 §9's browser checks at v1 | 4 |
| M2-14 | 24 §6-§11, §13 | 8 town and League kits; 5 dungeon and 7 gym kits; 3 CC0 kit bakes; 17 loops and 2 layers briefed, cut and encoded; composed jingles; ≈ 17 ambience one-shots; ≈ 30 SFX; bike and fishing stopgaps | `public/adventure/{kits,music,amb,sfx,ui}/*`, `src/data/adventure/assets.json`, `public/CREDITS.txt` | M1-37, UD-05, UD-06 | The adventure ≤ 150 MB with `kits` ≤ 37 and `music` ≤ 35 MB; the asset pass green | 70 |
| M2-15 | 22 §1-§5, §7-§11 | `src/adventure/net/{types,link,wire,trade,duel,gift,chat}.ts`; link menus; `gifts.json`; `tools/{adv-gift,link-check}.mjs`; online.js patches (`base arenas`, `arena id`, `ability check`) through `tools/import-ui.mjs` | `src/adventure/net/*`, `src/adventure/ui/menus/{link,trade,duel,give,card}.ts`, `public/adventure/gifts.json`, `tools/{adv-gift,link-check,import-ui}.mjs`, `public/ui/online.js` (regenerated) | M1-34, the packs (22 L4: built last), UD-13 | `link-check` checks 1-4 and 6; public Online unchanged apart from the three patches | 12 |
| M2-16 | 23 §6-§8 | LOD buckets per block at 4 Hz; far-tree batches; shadow proxies everywhere; culling rules; texture caps at decode; the audio pool; the 2-hour soak | `src/adventure/world/{lod,proxies}.ts`, `src/adventure/core/mem.ts`, `src/engine/models.ts` | M1-02, M1-03 | The soak: no fault and < 15 % growth from minute 10 to 120 | 6 |
| M2-17 | 29 §9, §12-§13 | The nightly matrix (`v1`, `v1-orders`); golden upgrades for slice saves; `v1-gNN` fixtures; the gym-pack checklist per G3 | `content/adventure/bot/nightly.matrix.jsonc`, `tools/fixtures/**` | M1-43, M1-45 | `v1-orders` reaches the League in every gym order; slice fixtures migrate | 8 |
| M2-18 | 27 §4, §8 | `adv-balance ratings` for every keeper, Elite and the Champion; the EXP curve along the path; the learning-gate fit (DB12) with ≥ 6 testers | `tools/adv-balance.mjs`, `src/data/adventure/difficulty.json` | M2-08, M2-11 | Every keeper inside 27 §4.3's window; 05 §7 check 5 at every door | 6 |

### 4.2 Content packs

One pack per step of 03 §3.2's recommended path. Gyms come in any order after G01, so packs 2-8 may run in parallel once pack 1 (the hub) and their kits exist. **The pack rule**, part of every pack's "done when":
- G3 for its gym (29 §13.4): the course at Standard and with Slower hazards; both grounds; the keeper at 1 and at 7 badges; the town claim and the rival site or its fallback; VR `zones` and `anchors` approved; walk PNGs reviewed.
- The `world`, `walk`, `encounter`, `people` and `gym` passes are green for its zones.
- Each zone is within 07 §13's caps and 23 §3.5's draw caps.

Each gym's arena theme is one of 05 §5's builders (`hall`, `hollow`, `yard`, `court`, `vantage`); its grounds `gNN.k` and `gNN.w` are written by `make-arena.mjs ADV=1` with baked masks, as G01's are in M1-20.

| Id | Sections | Deliverable: zones and content | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M2-19 | 03 §4 (step 1); 05 §2 (G02); 04 B2.0, C02; 08 §4.2; 12 §3 | Pack 1, Lanternfair: `t02` (the hub: Warden post, night market, quays, footbridges, the grain-market shell for the post-game Exchange), `r03` Wardens' Gap, `r14` Gullcliff Path (the rockfall gate), `g02` Market Hall (Lantern Walk, Bell Gallery; Lamps low / Lamps up; Nell Wickham, Ghost); claim C02; beat B2.0's site | `content/adventure/zones/{t02,r03,r14,g02}.zone.json`, `src/battle/arenas/*.ts` (G02's theme), `src/data/adventure/{gyms,arenas}.json` | M1-49, M2-02, M2-14 (its kits) | The pack rule; the walk pass reaches T02 only with a badge and `d01.done` | 18 |
| M2-20 | 03 §4 (step 2); 05 §2 (G03); 04 B2.1-B2.3, C03; 17 §5.2 | Pack 2, Hollowbough: `t03`, `r04a`, `r04b` (scree chutes), `r05a`, `r05b` (Saddle Stone, rival 2), `d02` Gloamwood, `d03f1` to `d03f4` and `d03roof` (B2.2-B2.3, the light wells), `g03` Great Hollow (Root Stair, Bracket Climb; Moss / Bark; Ivo Larchmont, Grass); claim C03 (`k_shears`) | `content/adventure/zones/{t03,r04a,r04b,r05a,r05b,d02,d03f1,d03f2,d03f3,d03f4,d03roof,g03}.zone.json`, `src/battle/arenas/hollow.ts` | M2-19, M2-03 | The pack rule; field check 1 for the D03 wells (crossable at the 4.5 m/s run) | 27.5 |
| M2-21 | 03 §4 (step 3), §6 (SP3); 05 §2 (G04); 04 beat M1, C04; 17 §2 (surf) | Pack 3, Gullwharf and the sea: `t04` (net-loft yard, rival 3; Harbour School), `r06a`, `r06b` Sedgefen Boardwalk; the sea part (UD-19): `s01` Reefway, `i01` Driftholm, `s02a`, `s02b`, `d07a`, `d07b` (SP3 the Lagoon), `d08a` (beat M1's capstone); `g04` Drydock (Tide Run, Under the Keel; Flooded / Pumped; Morwenna Teague, Water); claim C04 | `content/adventure/zones/{t04,r06a,r06b,s01,i01,s02a,s02b,d07a,d07b,d08a,g04}.zone.json`, `src/battle/arenas/*.ts` (G04's theme), `tools/make-arena.mjs` (`lagoon`) | M2-19, M2-02 (surf), UD-19 | The pack rule; 03 §8 rule 5 (every sea spawn point and trainer has 30 × 22 m of open ground within 25 m) | 29.5 (sea part ≈ 13.5) |
| M2-22 | 03 §4 (step 4); 05 §2 (G05); 04 C05; 17 §2 (climb, pick) | Pack 4, Cairnfell: `t05` (Climbing School, quarry master), `r07a`, `r07b` Fellstair, `d04pit`, `d04m1`, `d04m2` Deepdelve, `g05` Slate Hall (The Benches, Blast Gallery; Benches / Floor; Gethin Hale, Rock); claim C05 (`k_pick`) | `content/adventure/zones/{t05,r07a,r07b,d04pit,d04m1,d04m2,g05}.zone.json` | M2-19, M2-03 | The pack rule; field check 2 on every climb face (1.5-6 m, a 1 m strip, a mantle lip) | 22 |
| M2-23 | 03 §4 (step 5), §6 (SP2); 05 §2 (G06); 04 B3.0-B3.4 | Pack 5, Forgewater: `t06`, `r08a`, `r08b` High Tarns, `r09a`, `r09b` Wend Gorge, `d05foundry`, `d05gallery`, `d05spill` (SP2 the Spillway; B3.1-B3.3), `g06` Crucible (The Pour, Damper Catwalk; Furnace / Banked; Ottilie Bellows, Fire) | `content/adventure/zones/{t06,r08a,r08b,r09a,r09b,d05foundry,d05gallery,d05spill,g06}.zone.json`, `tools/make-arena.mjs` (`spillway`), `src/data/arenas-dev.json` | M2-19 | The pack rule; `spillway` passes `sim-check` and `terrain-check`; its weather follows `works.sluices` | 25 |
| M2-24 | 03 §4 (step 6); 05 §2 (G07); 04 C07 | Pack 6, Rimewell: `t07`, `r10a`, `r10b` Pinestair, `g07` Frost Hall (The Cut, Thin Ice; Freeze / Thaw; Sigrun Aske, Ice); claim C07 | `content/adventure/zones/{t07,r10a,r10b,g07}.zone.json` | M2-19 | The pack rule; the course bot handles `slide` cells under the ice model (05 §7 check 4) | 16 |
| M2-25 | 03 §4 (step 7); 05 §2 (G08); 04 B4.0-B4.3, C08 | Pack 7, Kilnridge and Brazier Peak: `t08`, `r11a`, `r11b` Rimeglen (the Vantage camp), `r12a`, `r12b` Redrock Canyon, `r13` Cinder Barrens, `d06a`, `d06b` Brazier Peak (B4's crater), `g08` Kiln Yard (Vent Field, Kiln Ring; Dust / Watered; Ines Calloway, Ground); claim C08 | `content/adventure/zones/{t08,r11a,r11b,r12a,r12b,r13,d06a,d06b,g08}.zone.json`, `src/battle/arenas/*.ts` (G08's theme) | M2-19, M2-03 (climb) | The pack rule; D06b opens only with climb and `b4.call` | 28.5 |
| M2-26 | 03 §4 (step 8); 04 R5, B5.0; 05 §3 | Pack 8, the Vantage Ascent: `d10a` Echo Hall, `d10b` Ladder Faces, `d10c` summit gate (rival 5), the `l01` terrace (the League hub; the courts are M2-11) | `content/adventure/zones/{d10a,d10b,d10c,l01}.zone.json` | M2-25, M2-11 | The walk pass opens D10 only with 8 badges and `b4.done`; the League is reachable from it | 10 |

### 4.3 Release

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M2-27 | 01 §10; 29 §13.3 | Gate G4: two testers' 15-20 h runs; the soak; `v1-orders`; the evidence table; the promote commit; tag `adv-v1` | promoted binaries, `src/data/adventure/assets.json` | M2-01 to M2-26 | 29 §13.3's v1 table filled; 01 §10's v1 criteria hold; every slice criterion still holds | 20 |

## 5. M3: Post-game

Goal: 01 §6.4, feature by feature. Each feature ships behind its own G5.

| Id | Sections | Deliverable | Files touched | Depends on | Done when | ad |
|---|---|---|---|---|---|---|
| M3-01 | 03 §4 (post); 08 §4.3 | `r15` Cirque Trail, `s03a`, `s03b` Ember Sound, `d06c` lava tube, `d08b` Ringstone sanctum, `d09` Rimecirque, with their tables | `content/adventure/zones/{r15,s03a,s03b,d06c,d08b,d09}.zone.json`, `src/data/adventure/encounters.json` | M2-27 | The walk pass with `champ` and `ride.snow` or surf; zone caps | 14.5 |
| M3-02 | 26 §6.2; 03 §9 | The Lanternfair Corn Exchange: the `t02xc` hall; Open, Long and Clock rings; flat Lv 50 copies (`xc-sets.json`); the Tallies shop; 17 arenas with no `buildLgpe()` theme; `plaza` as Lanternfair Square with its tower hidden | `content/adventure/zones/t02xc.zone.json`, `src/data/adventure/xc-sets.json`, `src/adventure/side/exchange.ts`, `src/battle/arenas/plaza.ts` | M2-27 | Side check 6 (500 seeded runs × 50 fights: legal sets, no legendary, Grade A ≥ 60 %, every arena passes `sim-check`) | 10 |
| M3-03 | 26 §6.1; 08 §10.4; 04 PG1-PG5 | The legendary statics, their rites and SQ22-SQ24 hooks; scripts PG1-PG5 | `src/data/adventure/elders.json` (`statics[]`), `public/adventure/scripts/post/*.jsonc` | M3-01, UD-14 | Side check 9 (at most one of the three Kanto birds; every static Grade A with `Roar` and `Faint`) | 6 |
| M3-04 | 05 §1.5; 12 §2.4; 26 §6.3; 01 §7.2 | Keeper rematch teams (ace 65, Elite 68, Champion 70); daily rival rows; `TRAINERS` and `ARENAS` appends marked `adv: true` | `src/data/adventure/trainers.json`, `src/adventure/index.ts` | M2-27, UD-13 | Online's `hostStart` never picks an `adv` arena; Battle vs CPU's Difficulty row still sets the tier | 4 |
| M3-05 | 17 §4.1-§4.2; 18 §6 | Ride modes; `findSeat()`; ride scale; rider clips; the meter; ride skills taught; materials 25 and 26 | `src/adventure/actors/{mount.ts,modes/ride.ts}`, `src/battle/anchor.ts`, `src/data/adventure/mounts.json` | M2-02 | 18 §9 checks 3-4; no mount over 15.4 m/s | 12 |
| M3-06 | 17 §6.3 | Fly as free flight; `farTerrain()` from `far.bin`; preload at 360 m above 16 m/s; the headwind cap near unready edges | `src/adventure/actors/modes/fly.ts`, `src/adventure/world/far.ts` | M3-05 | I01 → L01 (5.7 km) in about 3.5 min with no void and no stall over 100 ms | 10 |
| M3-07 | 26 §3.2, §4.3-§4.5 | 10 post-game quests; 9 stake bundles, 8 Old Wendholm relics, 12 trig points | `src/data/adventure/side.json`, `public/adventure/scripts/side/*.jsonc` | M3-01 | Side checks 1-5 | 8 |
| M3-08 | 22 §6 | Walk together: `net/{walk,remote}.ts`; the spawner's `remote` mode; presence, chat, shared hour and weather; host-owned groups; watching fights | `src/adventure/net/*`, `src/adventure/world/spawner.ts` | M2-15, UD-13 | `link-check` check 5 at 4 clients (one grant per contested group; every guest solo within 6.5 s of a host drop; ≤ 6 KB/s per guest) | 18 |
| M3-09 | 01 §6.4 | Mega Stones as rewards, only for species in `MEGA_MODELS` | `src/data/adventure/items.json` | M3-07 | Every Mega Stone reward resolves to a species with a Mega model | 1 |
| M3-10 | 24; 20 §10 | `battle-legend`; the optional `exchange` track; post-game kits | `public/adventure/**`, `src/data/adventure/assets.json` | M3-01 | The adventure ≤ 210 MB | 6 |
| M3-11 | 29 §13.1 | G5 per feature; tag `adv-post` | — | M3-01 to M3-10 | Each feature's own check green | 8 |

## 6. Lanes and file ownership

Agents can work in parallel when each lane owns its files. A shared file is edited only by the tasks listed against it.

| Lane | Owns | Tasks |
|---|---|---|
| Runtime | `src/adventure/{core,world,actors,camera,battle,catch,progress,items,script}/`, `src/adventure/{stub,index,scene,fsm,tune,difficulty}.ts` | M0-02 to M0-13, M1-01 to M1-11, M1-13 to M1-24, M1-34, M1-35, M2-02 to M2-07, M2-16 |
| Content | `content/adventure/**`, `src/data/adventure/*.json` (data rows), `public/adventure/{scripts,dialogue}/**` | M1-12, M1-27, M1-28, M1-38 to M1-41, M2-08 to M2-10, M2-19 to M2-26, M3-01 to M3-07 |
| UI | `src/adventure/ui/**`; the adventure banner section of `public/ui/za-theme.js` | M1-25 (overlay), M1-29 to M1-32 |
| Audio | `src/adventure/audio/**`, `src/data/adventure/{music,battle-music,amb,foley,sfx,audio-src}.json`, `tools/adv-audio.mjs` | M1-33, M2-13 |
| Tools and QA | `tools/adv-*.mjs`, `tools/lib/**`, `tools/test/**`, `.github/workflows/**`, `src/adventure/{check,dev}/**` | M0-14, M0-15, M0-17, M1-42 to M1-46, M2-17 |
| Assets | `public/adventure/{kits,music,amb,sfx,ui}/**`, `src/data/adventure/assets.json` (milestone commits only) | M1-37, M2-14, M3-10 |

**Shared files** (also edited by `docs/improve/PLAN.md`'s lanes):
- `src/battle/battle3d.ts`: M0-02, M0-04, M0-11, M1-03, M1-09, M1-15, M1-20, M1-21, M1-36. Lane 3D's S2.P0, G1, LD and PF2 land first; adventure edits are additive and keyed on the stage or `B.adv`.
- `src/engine/{renderer,models,toon}.ts`: M0-04, M0-16, M1-02, M1-03, M1-09, M1-16, M1-44, M2-03, M2-05, M2-16.
- `src/game/{coords,input}.ts`, `src/battle/{camera,mon,gait,trainer,stage,portrait}.ts`, `src/r3d.ts`: the tasks in §2-§3 that name them. Each runs the Battle vs CPU regression: the three sim checks, the 5 arena screenshots, `?perf` node builds.
- `public/ui/za-theme.js`: one adventure banner section before K2's `SEAMS`; F's `MenuScene` override extended in place; no new tokens; one override per global (VISUAL-PLAN §3.4).
- `tools/import-sim.mjs`: `ADVENTURE_PATCHES` before `DAMAGE_PATCHES`, never reordered (M0-10, M2-05).
- `vite.config.ts`: dev middleware only (`/__adv`, `adv:data`, `advDev()`) plus `define: { __BUILD__ }` (M1-01, M1-05, M1-24, M1-34).

```mermaid
flowchart LR
  subgraph M0
    A02["M0-02 input"] --> A03["M0-03 SimFrame"]
    A02 --> A05["M0-05 shell"] --> A07["M0-07 bake"] --> A08["M0-08 zone runtime"] --> A09["M0-09 controller"]
    A07 --> A10["M0-10 box, ADVB, patches"]
    A04["M0-04 renderer seams"] --> A11["M0-11 field fight"]
    A03 --> A11
    A09 --> A11
    A10 --> A11
    A11 --> A12["M0-12 wild, follower"] --> A17["M0-17 G0"]
  end
  subgraph M1
    B05["M1-05 editor"] --> B38["M1-38..41 zones"]
    B15["M1-15 spawner"] --> B17["M1-17 engage"] --> B18["M1-18 fight"] --> B19["M1-19 results"]
    B18 --> B21["M1-21 catching"]
    B20["M1-20 arena path"] --> B28["M1-28 G01"]
    B24["M1-24 VM"] --> B25["M1-25 dialogue"] --> B27["M1-27 story"]
    B13["M1-13 avatar"] --> B26["M1-26 NPCs"] --> B27
    B38 --> B27
    B27 --> B43["M1-43 bot"] --> B47["M1-47 G1"] --> B48["M1-48 playtests"] --> B49["M1-49 G2"]
    B28 --> B43
  end
  A17 --> B05
  A17 --> B15
  A11 --> B20
  A12 --> B13
```

## 7. Effort summary

| Area | M0 | M1 | M2 | M3 | Total |
|---|---|---|---|---|---|
| Runtime and engine seams | 10.5 | 14 | 6 | — | 30.5 |
| World pipeline, light, weather | 10 | 37 | 3 | — | 50 |
| Player, partner, movement modes | 4 | 11 | 18 | 22 | 55 |
| Wild Pokémon | 2 | 12 | 6 | — | 20 |
| Battle integration, catching | 8 | 25 | — | — | 33 |
| Progression, items, difficulty | 3 | 15 | 14 | 1 | 33 |
| Scripts, story, people, quests | — | 32 | 40 | 14 | 86 |
| Gyms, League, Exchange, rematches | — | 6 | 10 | 14 | 30 |
| UI and options | — | 26 | — | — | 26 |
| Audio systems | — | 8 | 4 | — | 12 |
| Saves and online | 2 | 6 | 12 | 18 | 38 |
| Content: zones and assets | — | 39 | 246.5 | 20.5 | 306 |
| Tools, QA, docs | 8 | 20 | 9 | — | 37 |
| Gates, playtests, polish | — | 13 | 20 | 8 | 41 |
| **Total** | **47.5** | **264** | **388.5** | **97.5** | **797.5** |

Content is 38 % of the whole and 63 % of M2: the per-pack actuals are the best early signal of whether v1's estimate holds (§9 rule 9).

## 8. M0-01 checklist

The edits that resolve README §9, by row:
1. **`CAPS[8]`** (after UD-04). Set `region.json` `caps[8]`. Then edit the losing side: for 52, 01 §5 and §6.3, 04 §3.4, 05 §2.6, §3 and §4 (`aceBase` 50), 08 §1, §3, §4.2 (D10 bands) and assumption 2 (drop the `ADVW.CAPS` patch), 12 §3.2, 27 §1, 28 §11. For 56, 03 §3.1, §3.2 and G5, and 11 §1.3 (step 8 becomes Lv 44 → 54).
2. **Balls.** 09 §10.2's balls row becomes "`ballMesh()` in `src/battle/fx/ball.ts` (10 §7)".
3. **Size tool.** 23 §11.4 and §13 name `tools/site-size.mjs`; 25 §7.3 drops `tools/site-size.json` and takes 23's baseline from `git ls-tree`.
4. **History budget.** 25 §7.3 cites 23 §11.4 (warn 920 MB, fail 950 MB) in place of 1,000 MiB.
5. **Avatar cap.** 25 §1 and §5.1: 40 MB.
6. **Tests.** 25 §3.1, §4.5-§4.7 and §9: `tools/test/`, `tools/lib/sim-ctx.mjs`; 27 §9: `sim-ctx.mjs` in place of `simvm.mjs`.
7. **Nightly.** 23 §13: `qa-nightly.yml`.
8. **Legendaries.** 04 PG5 and Q6, 08 §10.4 and 18 §6.1 take 26 §10's rows; the count waits on UD-14.
9. **Blackout.** 01 §6.2 and §6.7, 09 §6, 29 §13.2 item 4: "`blackoutLoss()` (27 DB13)".
10. **Fast travel.** 16 U8 and §7 cite 17 §6.2; `FIELD.RELAY` goes.
11. **Slice minutes.** After UD-18: 01 §6.2's target or 04 §4.1's side content.
12. **Pickups.** Close 21 Q7 with `pk.<zone>.<id>`.
13. **Capture.** 02 X7: "the sim runs on during a capture (10 C6)".

## 9. Rules while executing

1. **P1.** No adventure code writes `TUNE`; `TUNE.DMG_SCALE` stays 0.5. A `TUNE` or fingerprint golden is re-blessed only with the owner's explicit OK (29 §14 rule 4).
2. **Generated files.** `public/sim/battle.js` changes only through `tools/import-sim.mjs` patch lists, `public/ui/{core,ui,online}.js` only through `tools/import-ui.mjs`; `index.html`, `render.js` and `touch.js` never.
3. **Shared files.** Every task touching an engine seam runs the Battle vs CPU regression (§6) before it is done.
4. **Binaries.** Zone bakes are never committed. Binaries from tools with private inputs enter git only in milestone commits through `npm run adv:promote` (23 §11.5).
5. **Downloads and privacy.** Nothing is downloaded without the owner's OK (UD-06); tools stay path-free (25 T4); the privacy scan runs before every push.
6. **Originality.** Every new string, id and file name passes the `origin` pass; every audio file has an `audio-src.json` row; no arena that loads a map rip is reachable.
7. **UI.** VISUAL-PLAN tokens only; adventure screens draw through `src/adventure/ui/za.ts`.
8. **Severity.** A Critical bug blocks a merge to `main` (29 §14).
9. **Estimates.** Each task records actual agent-days against its estimate. A content pack over 1.5× its estimate triggers a scope review before the next pack starts.

## Assumptions

1. Agent-days as defined above; several agents work in parallel on the lanes of §6, so calendar time is not the sum of §7.
2. The other lanes' packages keep the scopes in `docs/improve/PLAN.md` and `docs/customiser/README.md`; EXT figures convert their S / M / L marks.
3. Owner decisions arrive before the tasks that need them; a task waiting on one starts on the spec's default and stays open until the decision is in.
4. Testers are as 29 §13 and 27 §8.4 require: 2 new testers for the slice, 10 for the persona refit when available, ≥ 6 for the learning gate, 2 for 15-20 h v1 runs.
5. Composing original music is outside every estimate here (24 §13); the slice and, if UD-05 is late, parts of v1 ship CC0 stand-ins under their final ids.
6. The reference PC is the owner's desktop (29 assumption 8), and heavy local suites run when the owner allows (29 Q5).

## Open questions

This section adds none of its own: README §8 holds every choice the plan depends on, and UD-17 covers the order of the lanes.
