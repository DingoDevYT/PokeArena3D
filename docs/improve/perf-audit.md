# Performance audit: battle and menus

Scope: the 3D battle (post chain, `Battle3D` frame and warm-up, VFX, particles, bodies, camera, trainers, HUD head-cam),
model and arena loading, the menus that draw 3D (title demo, battle-setup head-cams, team-builder stage) and the 2D
overlay canvas. Code read at `0c8b6836` plus the working copy: lane 3D's S2.P0 edits (`arenas/kit.ts` `maskNearProps`,
`src/world/lens.ts`, `battle3d.ts` pause hold, `camera.ts` `clampBoom` and scratch vectors, `trainer.ts` placement) are
taken into account. Functions are named, not line numbers, because both lanes are editing these files.

## 0. Summary

- **GPU: static noise recomputed every frame is the biggest bill.** The procedural terrain runs 9-12 MaterialX Perlin
  evaluations plus Worley per floor pixel (grove, shore, crater, pass), and the sky dome is drawn *first*
  (`renderOrder = -10`) over the whole frame with a 3-4 octave fractal on 6 of 8 arenas. Baking the terrain once per arena
  (P1) and drawing the sky after the opaque scene (P2) are worth an estimated 3-6 ms per frame on a GTX 1060-class GPU at
  1920×1080, several times that on integrated graphics. Every ms saved there is resolution that `autoScale` stops taking.
- **Battle start is main-thread work, not downloads.** About 45 node-shader builds per body on *every* battle start,
  because each copy gets its own uniform nodes (P3, est. 1-1.5 s per 6v6 start, Restart included); the terrain mask bake
  (P4, measured 280-520 ms for the grove, on every arena build, so the title demo stutters at each swap); per-species
  measurements built on precise skinned bounds (P6, measured 1.4-6.8 ms per bounding box, about 24 per species).
- **CPU per frame is three's per-object submission.** About 300 render objects a frame, nearly all on the FULL refresh
  path because nearly every material carries node properties. Cut objects (instanced cover, fewer shadow casters: P8)
  rather than micro-optimise.
- **Menus.** The battle-setup screen re-renders 12 head-cams from scratch every frame (P9). The team-builder stage runs a
  second full-resolution post chain and keeps ~65 MB of render targets after you leave (P17).
- **Instrument first (P0).** A `?perf` overlay with GPU timestamps, draw counts, JS spans, a node-build counter and A/B
  switches turns every estimate here into a measurement; it is half a day of work and should land before the rest.

## 1. Method and assumptions

- **Target.** 1536×864 CSS px at DPR 1.25, a 1080p screen at 125%, the size used in testing. `createRenderer`'s
  `ratio()` gives 1.25, so the drawing buffer is 1920×1080 = 2.07 Mpx at `autoScale` 1.0. The 2D canvas (`core.js`
  `resize`) is also 1920×1080. Bloom runs at 960×540 and 4 smaller mips.
- **Measured** (Node 24 / V8 on the dev PC; replay scripts not committed, see §9):
  - the grove's terrain mask loop;
  - the grove's prop placement, with its own seed;
  - GLB statistics for every model folder;
  - three r187's precise skinned bounds, mixer sampling and `updateMatrixWorld`;
  - parse time of the two big data scripts.
- **Estimated.** GPU costs come from op counts read in three r187's TSL sources, times screen coverage, times the throughput of
  a GTX 1060-class GPU (about 2-3 G simple ops per ms for this integer-heavy mix). An RTX 3060-class card is about 2x
  faster, an Iris Xe-class iGPU about 3x slower. Read them as an ordering, not truth: P0 measures them.
  - One 3D `mx_noise_float` (MaterialXNoise.js `mx_perlin_noise_float`) is 8 corner hashes, each through `mx_bjfinal`
    (7 rotate/xor/sub rounds), plus gradients and a trilerp: about 450-550 ops.
  - A 2D `mx_worley_noise_float` is 9 cell hashes, about 600 ops. The 3D one is 27 cells, about 2k ops.
- **Known from the project.** Two trainers cost ~0.6 ms per frame after mesh joins. The HUD head-cam renders at 30 fps.
- **Not audited.** The sim's own per-frame cost (`public/sim/battle.js`) and online sync.

## 2. Where a battle frame goes (estimates: grove, chase camera, mid-fight)

**GPU** (1920×1080, GTX 1060-class)

| Bucket | Est. ms | Basis | Item |
|---|---|---|---|
| Terrain floor shading (`kit.ts` `terrain`) | 2.5-4 (crater up to ~4.5) | ~5-7k ops × ~1.3 Mpx of floor | P1 |
| Sky dome, drawn first (`skyDome`) | ~0.1 grove; 1-2 plaza, crater, shore, Let's Go maps | ~2k ops × 2.07 Mpx | P2 |
| Props and foliage, main pass (PBR, alpha-tested cards) | 1-2 | ~0.63M near + ~0.55M far vertices, card overdraw | P8 |
| Shadow map 2048² (~65 draws, ~0.45M vertices) | 0.4-0.8 | 19 instanced groups + cover + bodies | P8 |
| Bodies, ink hulls, trainers | 0.3-0.6 | 4 bodies × 2 draws | — |
| VFX (beams, domes and shields up close) | 0.1-1.5 | blended overdraw | P18 |
| Soft-particle depth copy + pass restart | 0.1-0.3 | ~8 MB depth copy per frame | P7 |
| Bloom + composite + FXAA | 0.5-0.9 | 14 passes, 2 at full resolution | P18 |
| Head-cam (30 fps) | ~0.1 | 288² 4x MSAA every other frame | — |
| **Total** | **~6-11**, more on crater and pass | | |

**CPU** (main thread, mid desktop CPU)

| Bucket | Est. ms | Item |
|---|---|---|
| three submission: ~300 render objects (main ~200, shadow ~65, post and head-cam ~30), nearly all FULL refresh | 1.5-4 | P8 |
| `MonView.update` ×2: mixers, matrices (hidden bench bodies included) | 0.4-0.8 | P13 |
| Trainers ×2 | ~0.6 (known) | — |
| `Vfx.update` + `Particles.update` | 0.1-0.5 (~1 at the 2600-particle cap) | — |
| Head-cam `aim` + `shoot` | 0.1-0.3 | P16 |
| 2D HUD + overlay (recording only; raster runs in Chrome's GPU process) | 0.3-0.8 | P15 |
| Sim `updateBattle` | not audited | — |

At 60 Hz the budget is 16.7 ms. A mid GPU has little headroom once a big beam is up, and `autoScale` then steps the render
scale down toward 0.6: the picture goes soft. P1 and P2 give that back.

## 3. Ranked list

| # | Item | Area | Impact | Effort | Main files |
|---|---|---|---|---|---|
| P0 | `?perf` overlay: GPU timestamps, draws, spans, node builds, A/B switches | enabling | high | S | `engine/renderer.ts`, `battle/battle3d.ts`, `r3d.ts` |
| P1 | Bake the terrain's static shading once per arena | GPU | high | M | `battle/arenas/kit.ts` `terrain`, `grove/shore/crater/pass.ts` |
| P2 | Draw the sky dome after the opaque scene | GPU | high | S | `battle/arenas/kit.ts` `skyDome` |
| P3 | Share character node graphs across copies (no per-copy uniform nodes) | load, hitches | high | M | `engine/toon.ts`, `engine/fxmat.ts`, `engine/anim/EyeController.ts` |
| P4 | Terrain mask bake off the hot path (measured 280-520 ms) | load, title stutter | high | S→M | `kit.ts` `terrain`, `tools/make-arena.mjs` |
| P5 | Parallel load chains (boot index, HOME species, arena packs) | load | medium-high | S | `engine/models.ts`, arena builders |
| P6 | Per-species body data precomputed; per-copy anchors copied | load | medium-high | M | `engine/models.ts`, `battle/mon.ts`, `battle/anchor.ts`, `tools/` |
| P7 | Soft particles stop splitting the scene pass every frame | GPU | medium | S/M | `battle/fx/quads.ts`, `battle/particles.ts` |
| P8 | Fewer render objects: trim shadow casters, instance cover | CPU, GPU | medium | M | `kit.ts` `solids`/`ownCopy`/`lights`, `world/props.ts` `instanceProps` |
| P9 | Battle-setup head-cams: atlas + staggered re-shoot | menus | medium | M | `battle/lineup.ts`, `battle/portrait.ts` |
| P10 | Restart and Rematch reuse the bodies | load | medium | S/M | `battle/battle3d.ts` `attach` |
| P11 | Share textures across copies (bug-audit B17, with numbers) | memory, load | medium | M | `engine/models.ts` `cloneMat`, `applyHomeBinding` |
| P12 | Cache parsed prop packs across arena builds | load, title stutter | medium | S/M | `world/props.ts` `loadProps`, `world/assets.ts`, `kit.ts` `done` |
| P13 | Keep hidden bench bodies out of the scene graph | CPU | low-medium | S | `battle/mon.ts`, `battle/portrait.ts` |
| P14 | Data scripts as `JSON.parse` + lazy learnsets (measured ~200 → ~35 ms) | boot | low-medium | S | `tools/import-ui.mjs`, dex importer |
| P15 | 2D HUD: cache static strips; no per-frame blur, filter, gradients | CPU, GPU process | medium | M | `public/ui/za-theme.js` `drawHUD`, `zaCountdown` |
| P16 | Per-frame garbage | CPU | low | S | `mon.ts`, `portrait.ts`, `battle3d.ts`, `kit.ts`, `za-theme.js` |
| P17 | Stage: share the post chain, free its targets | menus, memory | low-medium | M | `battle/stage.ts` |
| P18 | GPU nits (composite format, overlays, haze, lava) | GPU | low | S | `renderer.ts`, `vfx.ts`, `pass.ts`, `crater.ts` |
| P19 | Site weight: dead files (~10 MB) | deploy | low | S | `public/sim/sprites.js`, `public/arena/*.glb`, `dist/assets` Draco |

## 4. Items

### P0. Instrument first: a `?perf` overlay with A/B switches (enabling; high; S)

- **Where.**
  - `src/engine/renderer.ts` `createRenderer`: construct the `WebGPURenderer` with `trackTimestamp: true` when the URL has
    `?perf`.
  - `src/battle/battle3d.ts` `draw`: spans round the bodies (`m.update`), `arena.update`, the trainers, `vfx.update`,
    `view.render` and `portrait.draw`.
  - `src/r3d.ts`: an `R3D.perf` getter.
  - The overlay itself: a small DOM `<pre>`, not the 2D canvas, so the probe doesn't change what it measures. The HUD
    span comes from `za-theme.js` `drawHUD` through `performance.mark` / `measure` (lane UI).
- **Collect.** Show p50 and p95 over 300 frames:
  - GPU ms: `await renderer.resolveTimestampsAsync('render')`, every 10th frame to keep readbacks cheap. It returns ms and
    also lands in `renderer.info.render.timestamp`.
  - `renderer.info.render.drawCalls` and `triangles`.
  - JS ms per span, plus `SCENE.update` (the sim).
  - Node builds: wrap `renderer._nodes._createNodeBuilder` and count its calls per frame (its argument is the
    RenderObject, so the count can be split by material). A stall with zero builds is the GPU process compiling
    pipelines.
  - `renderer.info.memory.textures` and `geometries`, and `R.scale`.
- **A/B switches.** `?perf=flat-terrain,flat-sky,no-shadow,no-bloom,no-soft,no-props`:
  - swap the terrain's or the sky's `colorNode` for a constant;
  - `sun.castShadow = false`;
  - a pipeline without the bloom node;
  - the air batch built with `quadMaterial(false)`;
  - the `props` groups hidden.

  The GPU delta of each switch is that bucket's cost.
- **Chrome.** Without chrome://flags/#enable-webgpu-developer-features, timestamps are quantised to 100 µs.
- **Verify.** Two runs of the same scripted fight agree within 5%. In a hidden browser pane, rAF stalls: stub
  `core.js`'s `frame` and step it by hand, advancing `renderer._nodes.nodeFrame` before each step, as `Battle3D.frame()`
  does.

### P1. Terrain: bake the static shading once per arena (GPU; high; M)

- **Where.** `src/battle/arenas/kit.ts` `terrain()`, and the `shade` / `emissive` / `cliff` callbacks passed by
  `buildGrove`, `buildShore`, `buildCrater` and `buildPass`. `buildPlaza` is light.
- **Cost now.** Static noise per floor fragment:

  | Arena | Perlin evaluations | Worley-2D | Notes |
  |---|---|---|---|
  | grove | 9 | 1 | `fine` 2, `low` 3 octaves, `mid` 2, dirt 1, `dabs` 1, `grit` |
  | shore | 10 | 1 | |
  | crater | 12 | 2 | includes the `emissive` veins and the `cliff` face |
  | pass | 12 | 0 | includes `steep`, the snowcaps and the sparkle |
  | plaza | 3 | 0 | |

  That is ~5-7k ops per floor pixel before lighting. The floor covers ~55-70% of the frame in the chase view, and the hills
  past the fence are terrain too: ≈6-10 G ops per frame.

  | GPU class | Est. ms per frame |
  |---|---|
  | GTX 1060 | 2.5-4.5 |
  | RTX 3060 | 1-2 |
  | Iris Xe | 7-12 |

  Everything except `soak`, the shore swash (`time`), crater `throb` and pass `sparkle` is a pure function of the static
  mesh.
- **Fix.**
  1. At the end of `terrain()`, render `o.shade(t)` once, plus the static parts of `o.emissive` and `o.cliff`. Draw the
     terrain geometry with a bake material whose `vertexNode = vec4(uv().mul(2).sub(1), 0, 1)` (flip y as needed) into a
     2048² RGBA8 `RenderTarget` with mips. That is the plane's own UV space, so `positionWorld` and `normalWorld` still come
     from the real vertices, and cliffs and strata stay right.
  2. The live material samples `texture(baked, uv())` and keeps the mask texture for `c`. It recomputes only the soak mix
     (as today), the shore `wetD` (two sines), the crater `throb` (one sine over a baked vein channel) and the pass
     `sparkle` (one Perlin, or a scrolling noise texture).
  3. Resolution: the grid is cubic-warped toward the court, so 2048² gives ~3.9 cm per texel at the centre on flat arenas
     (GRID 200) and ~2.2 cm on terrain arenas (GRID 360). That is finer than the 18 cm `grit` cells and the 12.5 cm `fine`
     period.
  4. Memory: +22 MB of VRAM per arena with mips, freed in `done().dispose`.
- **Fallback.** If the bake is blocked, sample one 256² tileable RGBA noise texture at the needed frequencies instead of
  the MaterialX Perlins (about 4 fetches for ~9 noises). The pattern changes a little, so the bake is preferred.
- **Verify.**
  - P0 `flat-terrain` delta, before and after, on grove, crater and pass, from a fixed camera pose.
  - Screenshot pairs at 1536×864: mean absolute difference on the floor ≤ 2/255. Check the grit and the pond banks up close.
  - `autoScale` holds 1.0 through a 2-minute fight.
- **Owner.** Lane 3D, after S2.P0 (`kit.ts` is open there).

### P2. Sky dome: draw it after the opaque scene (GPU; high; S)

- **Where.**
  - `kit.ts` `skyDome()`: `sky.renderOrder = -10`.
  - The `sky` callbacks of `plaza.ts`, `crater.ts`, `shore.ts` and `pass.ts`, and of `victory.ts`, `tower.ts` and
    `plant.ts` (through `lgpe.ts` `buildLgpe`).
- **Cost now.** three sorts the opaque list by `renderOrder` before depth (`RenderList.js` `painterSortStable`). The dome is
  therefore shaded over all 2.07 Mpx first, then mostly overdrawn.
  - Plaza, crater, shore, victory and tower run a 4-octave `mx_fractal_noise_float` (~2k ops per pixel), plant 3 octaves,
    pass 2 Perlins.
  - Est. 1-2 ms per frame on a GTX 1060-class GPU.
  - The visible sky in the chase view is ~15-35% of the frame outdoors, and close to 0 in the Let's Go maps, whose walls
    hide it.
- **Fix.**
  1. `sky.renderOrder = 1000`. The dome stays opaque, with depth test on and depth write off as now, so every covered pixel
     fails early-z.
  2. Optional: bake the cloud layer to an equirect texture. Its drift is `time * 0.008`: rebake every few seconds, or
     scroll the texture.
- **Verify.** P0 `flat-sky` delta. Screenshots are identical: the dome has `fog: false`, and transparent effects still draw
  after all the opaques.

### P3. Share character node graphs across copies (load and hitches; high; M)

- **Where.** `src/engine/toon.ts` `toonifyCharacter` and `twin`; `src/engine/fxmat.ts` `fxMaterial`;
  `src/engine/anim/EyeController.ts` (`irisVis`). Then simplify `src/battle/battle3d.ts` `warmBodies` and `load`.
- **Cost now.**
  - Every spawned copy builds new `uniform()` nodes. That covers battle bodies, `load()`'s warm-up copies, trainers,
    Megas, and lineup and stage copies. The nodes are `flash`, `tint`, `tintAmt`, `rim`, `rimAmt`, `fade`, the iris
    `texture()` with `irisVis`, and the fire colours.
  - A node's cache key is its id (`Node.customCacheKey()` returns `this.id`), so `NodeMaterial.customProgramCacheKey()`
    differs per copy. three's `nodeBuilderCache` (`NodeManager.getForRender`) then misses.
  - Each copy re-runs the TSL→WGSL builder for every material × light setup (main view, head-cam) × solid and fade twin.
    The GPU pipelines are shared (same WGSL), but the CPU codegen is not.
  - `battle3d.ts` itself records ~45 builds per body, ~100 ms per body. `load()`'s warm-up copies don't help `attach()`'s
    copies.
  - Est. 1-1.5 s of main thread per 6v6 start, on every start, Restart and Rematch included. A body that skips the warm-up
    (a late Mega) builds mid-fight.
- **Fix.** Make the per-character values per-object data, read by shared nodes:
  - **Toon uniforms.** Use module-level nodes such as
    `const FLASH = uniform(0).onObjectUpdate(({ object }) => object.userData.toon.flash.value)`, the same for `tint`,
    `tintAmt`, `rim`, `rimAmt` and `fade`.
    - `toonifyCharacter` sets `mesh.userData.toon = fx` on every mesh.
    - `ToonFx` stays a set of plain `{ value }` holders, so `MonView.update`, `setFade`, `Portrait.shoot` (which forces
      fade to 1) and the Mega code work unchanged.
    - Uniform nodes default to the object group, so the value is per draw.
  - **Iris layer.** Use shared `materialReference('irisMap', 'texture')`, `materialReference('irisXf', 'vec4')` and
    `materialReference('irisVis', 'float')` on material properties, instead of a per-material `texture(L.map, …)` node.
  - **`fxMaterial`.** Pass the colours the same way.
  - Bone count is part of the render-object key (`RenderObject.getMaterialCacheKey`), so sharing works per species ×
    layout. The warm-up copy and the battle copies share builds, and a Restart builds nothing.
- **Verify.**
  - Node-build counter (P0) from `attach()` to ready: ~45 per body today; after the fix, ~0 for species already shown this
    session.
  - Time from `R3D.load` to `R3D.ready` on a Rematch: expect at least 1 s less.
  - Visual: two copies of one species; hit one and only it flashes; a fainting one fades alone; eyes still change per copy.
- **Owner.** Unowned today (`src/engine`), so it can go in parallel with both lanes.

### P4. Terrain masks: 280-520 ms of main thread per arena build (load and title stutter; high; S→M) — measured

- **Where.** `kit.ts` `terrain()`: the `RES × RES` loop that calls `o.masks`, and the `masks` callbacks (`sdDirt` and
  `sdBank` in grove, shore, crater and pass).
- **Measured.** A Node replay of the grove's loop: 512², its `sdDirt` with the 4 large rocks, `sdBank` with the 2 ponds.
  - The bake took 280-520 ms per run. The height pass over 40,401 vertices took 11-19 ms.
  - Without the per-texel allocations it ran in 221-224 ms. Today `masks()` returns a new array per texel and `sdBank`
    spreads `ponds.map(...)`.
  - It runs on every arena build. The title demo changes arena with every pair (`TitleScene.prep` → `demoCfg(i, base + i*3)`),
    so the title stutters at each swap.
  - No download is in flight during the bake: the grove awaits `loadProps` after it (P5).
- **Fix**, in order:
  1. Drop the per-texel arrays: write the three channels directly, and loop the ponds without a spread. That takes ~25-45%
     off today.
  2. Cache the encoded `Uint8Array` per arena id at module level. That covers title-demo cycling and rematches; it fits in
     bug-audit B02/B03's arena registry.
  3. Precompute it offline in `tools/make-arena.mjs` next to the terrain data. It is 512² × 3 bytes; smooth SDFs compress
     to ~100-250 KB as PNG.
- **Verify.** `console.time` round the loop: under 5 ms with the cache or the file. In the Performance panel, no long task
  over 50 ms during a title-demo arena swap.

### P5. Run the load chains in parallel (load; medium-high; S)

- **Where.**
  - `src/engine/models.ts` `loadSvIndex`: three sequential `await fetch(..., { cache: 'no-store' })` calls gate
    `window.BOOT` in `src/main.ts`.
  - `loadSpecies` (HOME): the glb, then `_home.json`, then the textures, then `_home_custom.json`, then `_home_gf.bin`.
    That is five sequential network phases.
  - Arena builders:
    - `buildGrove`: the terrain bake, then `await loadProps`, then `await loadAssets('arena-props')`, then
      `await loadAssets('camp')`.
    - `buildCrater`, `buildShore`, `buildPass`: `new Map([...await loadProps(props.glb), ...await loadProps(props-extra.glb)])`
      loads the two packs one after the other.
- **Cost.** On GitHub Pages each sequential phase is a round trip plus transfer (est. 50-150 ms RTT).
  - BOOT waits for 3 serial fetches. That is ~136 KB, downloaded again on every boot because of `no-store`.
  - A HOME species waits about 4 extra round trips.
  - The grove's 3.7 + 0.3 + 0.3 MB of packs start only after the 0.3-0.5 s bake.
  - Est. 0.2-0.6 s off a cold battle load and 0.1-0.3 s off boot. It is invisible on localhost, which is why it never shows
    in dev.
- **Fix.**
  1. `Promise.all` the three index fetches, with `cache: import.meta.env.DEV ? 'no-store' : 'no-cache'` (ETag
     revalidation).
  2. In `loadSpecies`, start `fetch(_home.json)`, `loadGameFreakClips` and the custom clips together with `loadGltf`. Await
     them together: they need the parsed scene only to bind.
  3. In each arena builder, start every `loadProps` / `loadAssets` promise at the top, before `terrain()`, and await each
     where it is used.
  4. Optional: `R3D.prefetch(cfg)` from the setup screen when the arena row changes. It would fill the download and parse
     caches (P4, P12) without building a scene. It needs B02/B03's load token first.
- **Verify.** DevTools Network, "Fast 4G" throttling, cold cache. The waterfall shows the index fetches in parallel and a
  HOME species in 2 phases. Compare the LoadingScene time to 100%.

### P6. Per-species body data computed once, offline; per-copy anchors copied (load; medium-high; M)

- **Where.**
  - `models.ts` `liftLoops`: 8 poses × (idle, walk, run), each a precise skinned `Box3.setFromObject(scene, true)`.
  - `spawnModel`: two precise boxes per copy.
  - `src/battle/mon.ts` `measureSpecies`: 48 samples × 3 clips of mixer, `updateMatrixWorld(true)` and `flatMap`.
  - `modelFor` and `faceSetup` → `src/battle/anchor.ts` `findMouth`, `findBack` and `findHead`: skinned vertex walks, per
    copy.
  - `EyeController.bind`: pose sampling.
- **Measured.** three r187's precise skinned bounds on a synthetic rig:

  | Rig | Precise skinned `Box3` |
  |---|---|
  | 4.1k vertices, 84 bones (SV average) | 1.4 ms |
  | 7.2k / 65 (Pokemon-3D-api average) | 2.1 ms |
  | 20k / 150 (the largest) | 6.8 ms |

  - `liftLoops` (~24 boxes) is therefore 35-160 ms per species, `spawnModel` 3-14 ms per copy, and the anchors a similar
    walk per copy.
  - `measureSpecies`-style sampling took 4-13 ms on the synthetic rig; real clips carry more tracks.
  - Est. ~0.5-1 s of main thread on a fresh 6v6 load, and ~0.1-0.25 s on every later battle (the per-copy share).
- **Fix.**
  1. A tools pass over the roster, like `hurt.json`, writes `src/data/body-meta.json`. It holds the lift per loop clip, the
     impact and duration per attack clip, the idle box (scale, lift, radius, flying), the mouth, back and head anchors as
     bone name + offset, and the head cloud. Use it when present; compute as today when not.
  2. At runtime, copy anchors and the head cloud from the first copy of a species by bone name instead of re-walking its
     vertices. They live in bone space.
- **Verify.** `console.time` round `liftLoops`, `measureSpecies` and `findHead` on a cold load, and the LoadingScene
  duration. On 10 sample species, hover heights, attack timing and the head-cam framing are unchanged.

### P7. Soft particles split the scene pass every frame (GPU; medium; S→M)

- **Where.** `src/battle/fx/quads.ts` `quadMaterial(soft = true)` (`viewportLinearDepth`) and `QuadBatch`;
  `src/battle/particles.ts` (the air batch). The Stage's own `Vfx` has the same batch.
- **Cost.**
  - `viewportLinearDepth` reads a `ViewportDepthTextureNode`. Its `updateBefore` runs once per render
    (`NodeUpdateType.RENDER`) and calls `renderer.copyFramebufferToTexture`.
  - In WebGPU that ends the scene pass, copies the 1920×1080 depth buffer (~8 MB), and begins a new pass with load ops
    (`WebGPUBackend.copyFramebufferToTexture`).
  - It runs every frame the air mesh is visible, frames with zero quads included: `Renderer._renderObjectDirect` calls
    `updateBefore` before the draw is skipped.
  - Est. 0.1-0.3 ms of GPU plus a pass restart; more on the WebGL2 fallback (a depth blit).
- **Fix**, cheapest first:
  1. `this.mesh.visible = n > 0` in `QuadBatch.flush`, so empty frames make no copy.
  2. Split the air batch into a hard batch (most shapes) and a small soft batch (glow, smoke, flame, powder, band, pillar,
     swirl), and hide the soft one when it is empty.
  3. For no copy at all, draw the soft batch after the scene pass as its own pass, sampling the scene pass's depth
     (`scenePass.getTextureNode('depth')`). The outline pass already owns a depth texture.
- **Verify.** P0 `no-soft` delta. A WebGPU capture (Chrome's WebGPU inspector, or PIX on Windows) shows one scene pass
  instead of two on quiet frames.

### P8. Fewer render objects: trim shadow casters, instance the cover (CPU and GPU; medium; M)

- **Where.** `kit.ts` `solids()` + `ownCopy()`, `world/props.ts` `instanceProps()`, and `kit.ts` `lights()` (the shadow
  camera's extents).
  - `ownCopy` makes one mesh per part per obstacle, with its own material clones. That is about 40 meshes for the grove's
    26 obstacles, each drawn again in the shadow pass.
  - `instanceProps` sets `castShadow` on every name that isn't grass, pebble, clover or flower.
- **Context.**
  - Nearly every material here sets a node property (`colorNode`, `positionNode`, `emissiveNode`), so
    `NodeMaterialObserver.needsRefresh` returns FULL for nearly every render object every frame.
  - `Object3D.static` can't skip that; it only helps node-free materials. Per-object CPU is the cost to cut.
- **Measured.** A replay of the grove's placement, same seed:
  - 920 near instances in 30 instanced groups, ≈634k vertices; 19 of those groups are in the shadow pass, ≈373k vertices.
  - 322 far trees in 36 quadrant groups, 1.13M vertices; about half are culled when behind the camera.
  - 38 path-ring stones, 75k vertices, cast shadows onto the floor they lie on.
- **Fix.**
  1. Drop `castShadow` for flat or tiny props: `Rock_Path_*`, `Fern_1`, `Mushroom_*`, `Plant_1`, `Plant_2`. A test on
     `prop.box` (height under ~0.35 m) inside `instanceProps` covers them.
  2. Instance the cover per prop type. Hit flash becomes an instance colour or an `aFlash` attribute; the break sink lives
     in the instance matrix.
     - Check with lane 3D first whether `solids()`'s crown `fades` are still needed once the lens dissolve ships: it
       already dissolves canopies between the lens and your Pokemon.
     - If not, the per-obstacle material clones go too.
  3. Tighten the `lights()` shadow camera from `HX + 10` / `HZ + 14` to the court + ~8 m.
- **Estimate.** 60-90 fewer render objects per frame, out of ~300: 0.3-1 ms of CPU. The shadow pass draws 20-30% fewer
  vertices.
- **Verify.** `renderer.info.render.drawCalls` (main and shadow) and the P0 submit span, before and after. Screenshots of
  cover flashing and breaking.

### P9. Battle-setup head-cams: render less, composite every frame (menus; medium; M)

- **Where.** `src/battle/lineup.ts` `Lineup.draw` → `src/battle/portrait.ts` `Portrait.still` → `pass(redraw = true)` →
  `shoot` (into a 288² 4x MSAA target) + `composite`. `za-theme.js` `zaLineup` calls it once per tile per frame.
- **Cost.** 12 tiles × (~7 meshes × 2 with ink ≈ 14 draws, an MSAA resolve and a composite), every frame: ≈170 draws per
  frame. On top, `aim` does 4 sorts and allocations per tile. Est. 1.5-3 ms of CPU and ~0.3 ms of GPU on the setup screen.
- **Fix.**
  1. One atlas target (e.g. 4×3 cells sized to the tiles' device pixels, at most 1152×864 RGBA8), filled from the shared
     MSAA target.
  2. Re-shoot 3 tiles per frame round-robin, so each tile updates at 15 Hz; idle breathing reads fine at that rate. A
     blink can force its tile's re-shoot.
  3. Composite every tile from the atlas every frame.
- **Verify.** Draw calls on the setup screen drop to about a quarter, and frame time with them. Tiles still blink and
  breathe.

### P10. Restart and Rematch reuse the bodies (load; medium; S→M)

- **Where.** `src/battle/battle3d.ts` `attach()` disposes every `MonView` and `TrainerView` and spawns fresh copies.
  `MonView.rebind` already exists for the move preview.
- **Cost.** A Restart pays the whole spawn again: per-copy work (P6), node builds (P3), texture uploads (P11) and
  `warmBodies`. Est. 1-2 s on the frozen last frame today.
- **Fix.** When the new battle's sides field the same species lists and trainers, `rebind(side)` the existing views and
  reset their state. Skip `warmBodies` when every body is already warmed.
- **Verify.** Time from pressing Restart to the countdown. Nothing stale carries over: fainted flags, Mega forms and the
  ghost are reset.

### P11. Share textures across copies (memory and load; medium; M) — bug-audit B17, with numbers

- **Where.**
  - `models.ts` `cloneMat` clones every map per copy.
  - `applyHomeBinding` clones per material (`prep(src.clone(), ...)`), so materials that share one sheet get separate
    textures.
- **Cost.**
  - three r187 allocates one GPU texture per `Texture` object: `Textures.updateTexture` does `createTexture` + upload +
    `generateMipmaps` for each object.
  - SV models embed ~4.5 webp maps averaging 0.4 Mpx (measured over 20 models), so each copy holds ~9.6 MB with mips.
  - Venusaur's HOME rig binds 8 materials to 4 sheets, so it gets 8 textures.
  - A fresh 6v6 load (12 battle copies + 12 kept warm-up copies) ≈ 150-250 MB of textures. Only the eye and mouth atlases
    need a copy each (~1-2 MB).
  - Every extra texture is also an upload and ~10 mip passes at first draw.
- **Fix.**
  1. As bug-audit B17: clone only the maps `EyeController` moves, and dispose only owned clones.
  2. In `applyHomeBinding`, key prepared textures by (sheet, channel, wrap, repeat, offset) and reuse them across
     materials.
- **Verify.** `renderer.info.memory.textures` after `attach()`, and GPU memory in Chrome's Task Manager. Eyes still move
  independently on two copies of one species.

### P12. Cache parsed prop packs across arena builds (load and title stutter; medium; S→M)

- **Where.**
  - `src/world/props.ts` `loadProps`: a new `GLTFLoader` per call and no cache. It clones and rewrites every geometry:
    `applyMatrix4`, `sphericalNormals`, `heightAttribute`, and `classifyIslands`, which builds a string key per vertex for
    the houses.
  - `src/world/assets.ts` `loadAssets`.
  - `kit.ts` `done().dispose`, which disposes the geometries.
- **Cost.** `props.glb` (3.7 MB, 121,574 vertices) and `props-extra.glb` (1.9 MB, 48,903) are re-fetched (HTTP cache)
  and re-parsed on every arena build: every title-demo pair, every arena change. Est. 100-250 ms of main thread per build
  (meshopt decode plus the per-vertex passes).
- **Fix.**
  1. A module-level `Map<url, Promise<…>>` for the geometry parts and boxes, and one for the materials per
     (url, variant).
  2. Mark cached geometries `userData.shared` and skip them in `done().dispose`. Keep the `withWind` wrappers per arena:
     they only add one instanced attribute.
- **Verify.** Performance panel during a title-demo arena swap. Memory is flat after 10 swaps.

### P13. Keep hidden bench bodies out of the scene graph (CPU; low-medium; S)

- **Where.**
  - `src/battle/mon.ts` `modelFor` and `prepMega`: every team body and Mega is added to `MonView.root` and only hidden.
  - `MonView.update`: `this.root.updateMatrixWorld(true)` forces the whole side.
  - `src/battle/portrait.ts` `draw`: `mon.root.updateMatrixWorld()` walks the side again.
- **Measured.** `updateMatrixWorld(true)` on an 84-node rig ≈ 10 µs (Node + three r187).
  - Each frame walks ~10 hidden bodies 2-3 times: in `MonView`, in the scene pass, and in the head-cam on your side.
  - That is ≈0.2-0.3 ms per frame of matrix math for invisible bodies: `visible = false` skips rendering, not
    `updateMatrixWorld`.
- **Fix.**
  1. Keep only the active body, and a recalling ghost, attached. Attach on swap-in; detach when the ghost ends and on the
     faint hide.
  2. In `update`, call `mod.root.updateMatrixWorld(true)` after `this.root.updateMatrix()`.
  3. In `Portrait.draw`, read `head.node.matrixWorld` without re-walking the side.
  4. `warmBodies` attaches them all for its two frames.
- **Verify.** Performance panel self time of `updateMatrixWorld`. Swaps, the Mega swap and the recall ghost look the same.

### P14. Boot: data scripts as `JSON.parse`, learnsets on demand (boot; low-medium; S) — measured

- **Where.** `index.html` loads two big classic scripts:
  - `public/ui/sprites.js`: 2.46 MB, written by `tools/import-ui.mjs`;
  - `public/sim/dex.js`: 1.06 MB; its tail decodes every species' packed learnset.
- **Measured** (Node/V8):

  | File | Parse + run today | As `JSON.parse` |
  |---|---|---|
  | `sprites.js` | 128 ms | 19 ms |
  | `dex.js` | 76 ms, learnset expansion included | 12 ms for the expanded DEX |
- **Fix.**
  1. Have the importers emit `window.SPRITES = JSON.parse('…')`. V8 parses JSON text much faster than an equal object
     literal.
  2. Make `learnset` a lazy getter that decodes on first access: only the team builder reads it.
  3. Both files are generated: change the importers, never the outputs.
- **Verify.** Performance panel, "Evaluate script" for both files: ~200 ms → ~35 ms.

### P15. 2D HUD: cache what doesn't change (CPU and Chrome's GPU process; medium; M) — lane UI, with package H

- **Where.**
  - `public/ui/za-theme.js` `drawHUD`:
    - four ready rhombi, each with `shadowBlur` 14·S and a new `createLinearGradient` per frame;
    - two `zaBar` gradients;
    - `ctx.filter = 'grayscale(1)'` per fainted party tile;
    - ~15-20 `strokeText` per frame through `text()`.
  - `zaCountdown`: 210-240 px text with `shadowBlur` 34·S and a gradient, for ~4 s.
  - `zaSplash`'s glow.
  - `src/battle/battle3d.ts` `overlay`: the lock-on ring's `shadowBlur` 4.
- **Cost.** Est. 200-300 canvas calls per frame and 0.3-0.8 ms of recording on the main thread. Raster happens in Chrome's
  GPU process, on the same thread that submits WebGPU's commands, so blur, filter and stroked-text raster compete with the
  3D frame.
- **Fix.** The look stays the same. Fold this into VISUAL-PLAN package H, which already drops the rhombus glows and caps
  live blurs at 3 per battle frame.
  - Cache static strips per state in offscreen canvases keyed by their inputs, and redraw only on change. Candidates: the
    rhombus face per type × ready × held × size, key caps, Lv and type chips, names.
  - Pre-grey fainted portraits once (visual-hud's grey cache).
  - Create gradients once per size.
  - Never set `ctx.filter` per frame.
- **Verify.** `drawHUD` self time ≤ 0.5 ms (the P0 span), and the GPU track in the Performance panel. The screenshot diff
  is identical.

### P16. Per-frame garbage (CPU; low; S)

- **Where.**
  - `mon.ts` `MonView.update`: `new Color(rimCol)`, the `tint` array, the `BODYV3D` object with a spread, the
    `b.puddles.find` closure.
  - `battle3d.ts` `project`: `p.clone()`.
  - `portrait.ts` `aim`: 4× `Array.from(...).sort(cmp)` of up to 300 values.
  - `kit.ts` `tallGrass`'s tick: `setPushers(b.sides.filter(...).map(...))`.
  - `vfx.ts` `status`: a `forEach` and closures per side.
  - `za-theme.js` `drawHUD`: filter and entries arrays, `zaHp` arrays, a regex per chip, template strings.
- **Cost.** Est. 15-40 KB per frame, which means a young-generation GC every few seconds (sub-ms pauses). Small, but free
  to remove.
- **Fix.**
  1. Scratch objects and typed arrays.
  2. In `aim`, copy into a `Float32Array` scratch and use `subarray(0, n).sort()` (numeric, no comparator) or a
     quickselect.
  3. One reusable `BODYV3D` entry per side.
  4. The camera's `place()` scratch vectors are already done in the working copy.
- **Verify.** Memory panel allocation timeline over a 60 s fight: MB/s goes down. Nothing changes on screen.

### P17. Stage: share the post chain, free its targets (menus and memory; low-medium; M)

- **Where.** `src/battle/stage.ts`: the `Stage` constructor calls `R.view(...)`, a second toon outline pass, bloom and
  FXAA at full canvas resolution. Then `preview`, `showcase` and `trainer`.
- **Cost.** The team editor and the trainer picker run a 1-2 model scene through a full 1920×1080 post chain: scene pass,
  12 bloom passes, composite and FXAA, plus a 1024² shadow pass, for one small rect. Its render targets (~65 MB) stay
  allocated after you leave.
- **Fix.** Share one `View` between `Battle3D` and `Stage`: they never render in the same frame, so swap the pass's
  `scene` and `camera`. Or dispose the Stage's pipeline on scene exit. Align with VISUAL-PLAN S1, the stage's look.
- **Verify.** GPU time on the team editor, and `renderer.info.memory` after leaving the builder.

### P18. GPU nits (low; S each)

- **Composite format.** `renderer.ts` `view()`: `fxaa(renderOutput(...))` wraps its input in `convertToTexture`, a
  full-resolution HalfFloat RTT. After `renderOutput` the values are display-referred, so
  `rtt(node, null, null, { type: UnsignedByteType })` halves that pass's bandwidth.
- **Field-terrain overlay.** `vfx.ts` `buildTerrain`: a 60×60 m transparent plane with one 3D Perlin per pixel over the
  whole floor while Electric, Grassy or Misty terrain is up. Lower it to a texture lookup.
- **Pass haze.** `pass.ts`: 40 ground-haze sprites of 2.5-5 m at opacity 0.1 near the lens stack several full-screen
  blended layers. Fewer and larger, or fade them out within 4 m of the camera.
- **Crater lava and 3D-Worley pools.** `crater.ts`: the lava is a 3D Worley (27 cells) plus a Perlin per pixel. The
  pools in crater, shore, plant and victory use 3D Worley caustics. Use a 2D Worley with a time offset, or a scrolling
  texture.
- **Anisotropy.** `models.ts` and `tex.ts`: `anisotropy = 8` on every map is fine on desktop. Use 4 on phones (touch).

### P19. Site weight: dead files (deploy; low; S)

- `public/sim/sprites.js` (2.4 MB) is an importer intermediate: `tools/import-assets.mjs` writes it and
  `tools/import-ui.mjs` reads it. The page loads `public/ui/sprites.js` instead.
- `public/arena/*.glb` (~6.8 MB of Let's Go trees, a streetlight, a boulder): nothing in `src/` loads them; only
  `arena/tex/skydome01.png` is used. Check `lab.html` before removing them.
- `dist/assets` carries three's default Draco decoders (~1.3 MB: `draco_decoder.js`, two `.wasm`, two wrappers), because
  `DRACOLoader` references them through `new URL(..., import.meta.url)`. The game loads `public/draco/` through
  `setDecoderPath` instead. Keep one copy.
- `public/sim/core.js` is unused (bug-audit nits).
- None of this costs runtime, but it frees ~10 MB of the 1 GB Pages budget.

## 5. Memory across battles

- **Already catalogued.** Bug-audit B08 (stage showcase and preview copies), B17 (per-copy textures, warm-up copies kept,
  caches that never evict), B18, B19. P11 above adds the numbers: ~9.6 MB of textures per SV copy, ~150-250 MB on a
  fresh 6v6 load.
- **Render targets at 1920×1080.**

  | View | Contents | Size |
  |---|---|---|
  | `Battle3D` | RGBA16F scene + 32-bit depth (~25 MB), bloom chain (~15 MB), composite RTT (~17 MB), soft-particle depth copy (~8 MB), 2048² shadow map (~17 MB) | ~80 MB |
  | `Stage`, once opened | the same chain with a 1024² shadow map | ~65 MB |
  | Head-cam | 288² MSAA target | ~5 MB |

- **Arena swap.** Fixed in `951629bc`: textures and the shadow map now go with the old arena.
- **Soak check.** Run 10 battles plus 5 minutes in the team builder. After each, sample `renderer.info.memory` and the
  GPU memory column of Chrome's Task Manager. Target: flat after the second battle, species caches aside.

## 6. Already in flight in the working copy (keep; perf notes)

- **Pause hold** (`Battle3D.draw`): after two frames paused with the HUD faded, the 3D canvas renders nothing. That
  removes all 3D GPU work while paused (VISUAL-PLAN #8).
- **Camera scratch vectors** in `place()`: the four per-frame `Vector3` allocations are gone.
- **Lens dissolve on near props only** (`kit.ts` `maskNearProps`, `world/lens.ts`):
  - Far groups keep their early depth test, as intended.
  - A masked material also discards in the shadow pass (`Renderer._getShadowNodes` adds the mask), so keep the near set
    small.
  - The build-time walk over every instance is cheap (~1.3k instances in the grove).
- **Head-cam at 30 fps and trainer mesh joins** (known). Next on the head-cam: the `aim` garbage (P16).

## 7. Checked and fine

- **VFX.**
  - Pooled particles, capped at 2600, with a density back-off at 65% and 85% load.
  - Quad and orb batches upload only the range in use.
  - Beam, wave and sweep rigs are pooled and hidden when idle.
  - Weather is one instanced draw.
  - ~10 draw calls in all.
- **Lights.** No dynamic lights anywhere: the arena's sun, hemisphere and ambient light, and the head-cam's own rig.
- **Shadows.** three r187's `PCFShadowFilter` is 5 taps on a 2048² map. Fine.
- **Skinning.** Skeletons update once per frame across passes: three's skinning update is frame-guarded.
- **Bloom.** Half resolution, 5 mips, est. 0.3-0.5 ms. Keep it.
- **Shader warm-up.** `load()` compiles behind the loading bar (`compileAsync`, 5 warm-up shots, then waits on
  `onSubmittedWorkDone`). P3 makes it cheaper, not unnecessary.
- **Images.** GLTFLoader decodes off-thread in Chrome (`ImageBitmapLoader`), and the textures are webp.
- **Frame timing.** `autoScale` ignores gaps over 100 ms, and `dt` is clamped to 50 ms.
- **Menus without 3D.** Menus that only `bgFill` issue no 3D render. The title demo renders the full battle on purpose.

## 8. Order and lanes

- **Unowned today; can go in parallel.**
  - `src/engine/*`: P0's renderer part, P3, P6's runtime part, P11.
  - `tools/*`: P4 step 3, P6's offline pass, P14.
- **Lane 3D, after S2.P0 lands** (it has `kit.ts`, `battle3d.ts`, `camera.ts` and `trainer.ts` open):
  - P2 first: one line.
  - Then P4 steps 1-2, P1, P7, P8, P12, P13, P10.
  - Later P9 (`lineup.ts`, `portrait.ts`) and P17 (`stage.ts`).
- **Lane UI.** P15 with package H, and the HUD span for P0.
- **Waves.**

  | Wave | Items | Why |
  |---|---|---|
  | 1 | P0, P2, P4 (steps 1-2), P5, P14 | all S; measurement first |
  | 2 | P3, P1 | the two big ones |
  | 3 | P6, P8, P11, P12, P13, P10 | |
  | 4 | P9, P15, P16, P17, P18, P19 | |

- **Re-measure.** After each wave, re-run the P0 capture on the grove, crater and plaza at 1536×864, and update §2.

## 9. How the measured numbers were taken

- **Terrain masks.** A Node 24 replay of `kit.ts` `terrain()`'s mask loop (512², 260 m) and height pass (201² vertices),
  with the grove's `heightAt`, `sdDirt`, `sdBank` and `sdBox` copied verbatim, `world/noise.ts`'s `fbm`, and the grove's
  obstacles from `src/data/arenas.json`. Run several times, with and without per-texel allocations.
- **Grove placement.** A replay of `buildGrove`'s placement loops with `rng(2026)`, in the same call order, counting
  instances per prop. Vertex counts per prop come from `public/world/props.glb`'s glTF JSON.
- **Model statistics.** GLB JSON-chunk statistics (vertices, nodes, joints, embedded image formats and sizes) over samples
  of `public/models/sv`, `public/models/p3d`, `public/models` (HOME), `public/trainers` and `public/world`.
- **Skinned bounds.** three r187 core (`build/three.module.js`) in Node, on synthetic skinned rigs sized to those averages:
  `Box3.setFromObject(root, true)`, 144 mixer samples, and `updateMatrixWorld(true)`.
- **Data scripts.** `vm.runInContext` of `public/ui/sprites.js` and `public/sim/dex.js` against `JSON.parse` of the same
  data, best of 3.
