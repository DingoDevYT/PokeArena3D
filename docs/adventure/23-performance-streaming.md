# Adventure mode, section 23: Performance and streaming

Section 23 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It sets the frame, memory, download, site-size and repository-history budgets, and specifies the systems that hold them: tiers, the streaming scheduler, shader warm-up, vegetation LOD, culling, memory pools, allocation rules, loading screens and the size gates. "01" to "29" cite those sections; "P1"-"P19" are items of `docs/improve/perf-audit.md`, and AU1 is the audio package of `docs/improve/PLAN.md`. **new** marks names that do not exist yet. Where another section gives another number, the reconciled value is here and §13 lists the edit.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| F1 | Target | 60 fps (frame p95 ≤ 16.7 ms) at 1920 × 1080 render pixels on a GTX 1660 Super / RTX 3050-class GPU; 30 fps on phones | "Mid-range" today; ~1.4× the GTX 1060 the perf audit estimates against |
| F2 | Frame cap | The adventure renders at most 60 fps by default (Settings: 60 / 120 / Off; phones 30). The 60 Hz tick (02 §7) is unchanged | On 120-144 Hz screens an uncapped game doubles GPU and CPU load for nothing |
| F3 | Tiers | 4 tiers in one `TierCfg`; Auto picks at first launch; a governor steps down when `autoScale()` sits at its floor | Resolution alone cannot fix a CPU- or draw-bound frame |
| F4 | Draw calls | Counted as `renderer.info.render.drawCalls`: all passes (main, ink, shadow, post) | What `?perf` shows. 07 §7.2 left the shadow, ink and post passes out |
| F5 | Streaming | ETA-driven residency over the zone graph (02 §10, 07 §11), a bake manifest with sizes and hashes, versioned URLs | Ready before the fastest mover arrives; never a mix of two bakes |
| F6 | Main thread | One job scheduler with a ms budget per mode; nothing in `battleIn`; no node builds in fights | Fight-start stall ≤ 100 ms p95 (01) |
| F7 | Warm-up | A closed material library; nothing becomes visible with a cold material; WarmQueue slices per mesh | Node builds are main-thread codegen (P3) |
| F8 | Vegetation | Instances re-bucketed into LOD0/1/2 per block at 4 Hz; LOD meshes from meshopt simplify at kit build; **no impostors in v1** (answers 07 Q9) | Densest forest view ≈ 0.8 M triangles with LODs (§6.3) |
| F9 | Shadows | Static casters reach the shadow map only through proxies on layer 1 inside the shadow box | A 128 m block touching the shadow frustum otherwise draws every tree into the map |
| F10 | Ink | Ink hulls only within `inkR` (45 m on high) | Each toon mesh is a second draw; at 45 m the 0.0036 ink is under a pixel |
| F11 | Occlusion | No GPU occlusion queries in v1 | 03 §8 rule 8, fog and exclusive zones already hide what is hidden; queries cost a frame of latency |
| F12 | Textures | WebP ships; caps applied at decode; KTX2 deferred behind a trigger | Bytes are the binding limit, and KTX2 does not beat WebP on bytes |
| F13 | Memory | One byte ledger; LRUs by bytes with pinning | 02's counts (48 / 64 species) do not bound VRAM: species measure 3.5-18 MB |
| F14 | Loading | One full screen (enter, Continue, blackout); doors fade ≤ 0.6 s; seams never show one | 01 P2, 07 §9 |
| F15 | Size | Plan to 920 MB; the adventure gets ≤ 210 MB and the customiser ≤ 40 MB; CI warns over 920 MB and fails a deploy over 950 MB, all from one gate table (§11.4) | 1 GB Pages limit with room for battle content |
| F16 | History | The repository's history stays ≤ 950 MB on disk (825 MB today). Binaries with private inputs are committed once when first used, then only at milestones; one owner-approved squash of superseded `public/` binaries before v1 (§11.5) | GitHub recommends ≤ 1 GB for a Pages source repository; 453 MB of today's history is binaries HEAD no longer uses |

## 1. Baseline (read and measured at 0c8b6836)

**Code.**
- `src/engine/renderer.ts` `createRenderer`: at most `BUDGET = 1920 × 1080 × 1.35` pixels; `autoScale()` drops 0.1 after 2 s under `min(55, peak × 0.9)` fps (floor 0.6), climbs 0.05 per 8 s. `view()` = `toonOutlinePass` + bloom + saturation + FXAA. No `powerPreference`. `src/engine/perf.ts` is the `?perf` overlay.
- `src/battle/battle3d.ts` `load()`: `compileAsync(scene, cam)`, then 1 + 4 shots of `frame()` + `view.render()` + `gpuIdle()` (`onSubmittedWorkDone`). Warm copies stay alive per species (`warmed`) so their pipelines stay cached.
- `src/engine/models.ts`: `gltfCache` and `speciesCache` never evict; `spawnModel` clones materials and maps per copy (P3, P11); `liftLoops` costs 35-160 ms per species (P6); `MeshoptDecoder.useWorkers` is never called.
- `src/world/props.ts` `loadProps` re-parses per call (P12: 100-250 ms); `src/world/assets.ts` `instanceMatrices` sets `frustumCulled = false`; `kit.ts` `skyDome` draws first (P2).
- three r187 (`node_modules`): `ToonOutlinePassNode` inks only `MeshToon(Node)Material`; `ShadowNode.updateShadow` keeps `shadow.camera.layers` when it holds a layer other than 0; `compileAsync(object, camera, targetScene)` compiles one object against a scene's lights; `KTX2Loader` and the Basis transcoder (571 KB) ship in `examples/jsm`, with no encoder installed.

**Assets** (GLB headers; decoded = RGBA8 with mips):

| File | Content | Decoded textures |
|---|---|---|
| `world/props.glb`, 3.73 MB | 53 types, 90.5 k triangles; trees 3.2-6.3 k; `Grass_Wispy` 0.5-0.6 k | 57 MB (10 × 1024²) |
| `world/city.glb`, 1.84 MB | 34 modules, 16 k triangles | 107 MB (19 × 1024²) |
| `world/props-extra.glb`, 1.90 MB | 8 types, 58 k triangles | 20 MB |
| `arena/ext_tree_*.glb`, 0.8-1.5 MB | non-indexed, PNG, no meshopt | 11 MB each |
| SV species, 11 sampled | ~1 MB files; images are 5.2 MB of the 112 files, all base colour | 3.5-17.8 MB, mean 10.8 |

**Site.** 623.3 MB of tracked `public/` at HEAD (`git ls-tree -r -l`, 21,824 files) plus 2.8 MB of built JS and WASM: ~626 MB deployed. The "~720 MB" figure predates `tools/slim-models.mjs` (2026-12-22). Pokemon models are 489 MB of it. The largest tracked file is 4.1 MB. `public/avatar` (5.7 MB, 361 files) is not tracked yet.

**History.** 825.0 MB of reachable objects on disk (`git rev-list --objects --all --disk-usage`); `git count-objects -vH` prints 705.4 MiB packed plus 82.2 MiB loose (recent commits not yet repacked), 787.6 MiB in all. HEAD's own blobs are 370.2 MB of it (624.5 MB unpacked), commits and trees 1.3 MB. Blobs HEAD no longer uses are 453.5 MB: `public/models` 370.2 (6,071 blobs, from re-encodes in six commits on 2026-12-21 and 12-22: HOME rigs recompressed, sheets to lossless WebP, the slimming), `public/assets` 75.7 (556 blobs), `public/world` 5.2.

## 2. Targets and tiers

### 2.1 Reference machines

| Class | GPU factor (GTX 1060 = 1) | Target |
|---|---|---|
| High (reference) | GTX 1660 Super, RTX 3050 ≈ 1.4 | 60 fps at 2.07 Mpx, `autoScale` ≥ 0.9 |
| Medium | GTX 1060, RX 580 = 1.0 | 60 fps, `autoScale` ≥ 0.8 (01) |
| Low | Iris Xe, Vega 8 ≈ 0.33 | 45-60 fps at scale 0.5-0.7 |
| Phone | Snapdragon 8 Gen 1-class, Android Chrome WebGPU | 30 fps at 0.55 Mpx |

On a faster PC, divide the budget by the factor ratio: an RTX 3060 Ti-class card (≈ 2.4) passes the high tier at ≤ budget / 1.7 GPU ms. CPU reference: a 6-core desktop CPU from 2019 on; JS ms are not scaled.

### 2.2 TierCfg

```ts
// src/adventure/core/tier.ts (new); STORE 'adv.tier' = { tier, auto }
export type Tier = 'high' | 'medium' | 'low' | 'phone';
export interface TierCfg {
  fpsCap: 30 | 60 | 120 | 0; pixelBudget: number; scaleFloor: number;   // renderer.setBudget() / setFloor()
  shadow: { map: 1024 | 2048; box: number };                             // box: ± m round the focus (07 §10.1)
  lodK: number; fogK: number;                                            // × LOD distances; × fog far and the far-class cut
  cover: { r: number; dens: number }; grassSpacing: number;
  caps: { wild: number; people: number; particles: number }; inkR: number; bloom: boolean;
  tex: { kit: number; atlas: number; species: number };                  // decoded long-edge caps, px
  mb: { species: number; kits: number; people: number };                 // ledger caps, GPU MB
  zones: { dressed: number; grid: number };
}
```

| Field | high | medium | low | phone |
|---|---|---|---|---|
| fpsCap · pixelBudget · scaleFloor | 60 · 2.8 Mpx · 0.6 | 60 · 2.07 · 0.6 | 60 · 1.4 · 0.5 | 30 · 0.55 · 0.5 |
| shadow map · box | 2048 · 40 | 2048 · 40 | 1024 · 32 | 1024 · 28 |
| lodK · fogK | 1 · 1 | 0.85 · 1 | 0.7 · 0.85 | 0.6 · 0.75 |
| cover r · dens · grassSpacing | 30 · 1 · 0.4 | 26 · 0.8 · 0.42 | 20 · 0.5 · 0.5 | 15 · 0.4 · 0.55 |
| wild · people · particles | 24 · 16 · 2600 | 20 · 14 · 2000 | 16 · 10 · 1400 | 12 · 8 · 800 |
| inkR · bloom | 45 · on | 40 · on | 32 · on | 25 · off |
| tex kit · atlas · species | 512 · 1024 · 1024 | 512 · 1024 · 1024 | 512 · 512 · 512 | 256 · 512 · 512 |
| mb species · kits · people | 400 · 160 · 60 | 320 · 128 · 48 | 200 · 80 · 32 | 140 · 50 · 30 |
| zones dressed · grid | 3 · 6 | 3 · 5 | 3 · 4 | 2 · 3 |

`tex.kit` 512 applies to every existing pack in the adventure (`props.glb` drops from 57 to 15 MB, `city.glb` from 107 to 28 MB); only new kits' atlases flagged `atlas: true` in their manifest (07 §2.6) keep 1024.

### 2.3 Selection and governor

- **First launch:** `phone` if `TOUCH.on` or `navigator.userAgentData?.mobile`; `low` if the backend is WebGL 2 or `navigator.deviceMemory ≤ 4`; else `high`.
- **Governor** (1 Hz): `R.scale` at the tier's floor for 10 s and frame p95 > 18 ms → one tier down. Never mid-fight (applied at `battleOut`), never up by itself. Settings → Graphics: Auto / High / Medium / Low shows "Auto (Medium)".
- **Live changes:** shadow size via `sun.shadow.mapSize` + disposing `sun.shadow.map` (same depth format, so no pipeline rebuild); the rest at once.

### 2.4 Frame cap

`render3D()` (02 §3) renders only when `now − last ≥ 1000 / fpsCap − 1.5` ms. The fixed tick and the sim still run every rAF; presentation (interpolation, mixers, LOD, wind) runs only on rendered frames, with the summed `dt`. The 2D overlay draws every rAF, because `core.js` clears it. `autoScale()` is called only on rendered frames, so a capped 60 fps reads as its peak.

## 3. Frame budgets

### 3.1 Main thread (ms, p95 per rendered frame)

02 §5.3's 8 ms left out three's submission and streaming; this table adds them.

| Slice | Overworld | Field fight | Owner |
|---|---|---|---|
| `core.js` frame, `INPUT`, `PRE_UPDATE`, focus | 0.3 | 0.3 | 02 |
| Fixed tick (≤ 2 ticks on a slow frame) | 1.5 | 1.0 | 02 §7, 06, 08, 12, 14 |
| `updateBattle` | — | 2.0 | 02 |
| Presentation | 3.0 | 2.5 | 02, 12 |
| Streaming jobs (§4.5) | 2.0 peak, 0.6 mean | 0.5 | here |
| three submission | 3.5 (≤ 350 draws) | 4.5 (≤ 450) | P8 |
| 2D overlay | 1.0 | 1.5 | VISUAL-PLAN H |
| **Total** | **≤ 11.3** | **≤ 12.3** | ≥ 4.4 ms left for GC, compositor, input |

Outside loading screens no task of ours runs over 8 ms; `?perf` logs offenders by span.

### 3.2 GPU (ms, high tier at 2.07 Mpx; p95 cap 11 ms, which is 15.4 ms on a medium GPU)

| Pass | Overworld | Fight |
|---|---|---|
| Shadow map (≤ 0.6 M triangles) | 0.8 | 0.9 |
| Terrain splat (07 §5.3) | 1.2 | 1.2 |
| Props, buildings, far trees | 2.0 | 1.8 |
| Cover, tall grass, pools | 0.9 | 0.8 |
| Characters and ink | 0.8 | 1.0 |
| Water | 0.5 | 0.5 |
| Sky, skylines, landmarks, drawn after the opaques (P2) | 0.2 | 0.2 |
| VFX, particles, weather | 0.4 | 1.4 |
| Bloom, composite, FXAA | 0.9 | 0.9 |
| Head-cam (30 fps) | — | 0.1 |
| **Total** | **7.7** | **8.8** |

**Shader rule:** no `mx_noise_float` or `mx_worley_noise_float` in a material that can cover more than 5 % of the screen (terrain, water, cover, sky; P1's cost). They sample `NOISE` **new**: a 256² RGBA8 tileable texture, 4 octaves, generated at boot from `src/world/noise.ts` (≈ 5 ms). Terrain: ≤ 12 texture taps and ≈ 90 ALU ops per pixel.

### 3.3 Draw calls by view (all passes)

| Item | Route | Town | Cave | Field fight |
|---|---|---|---|---|
| Post chain and overlays | 16 | 16 | 16 | 16 |
| Terrain tiles | 30 | 16 | 24 | 30 |
| Water, sky, skylines, landmarks | 12 | 10 | 4 | 12 |
| Prop and building blocks ≤ 160 m | 76 | 110 | 60 | 70 |
| Detail class ≤ 60 m | 12 | 12 | 8 | 10 |
| Far tree batches | 20 | 8 | 0 | 16 |
| Cover, tall grass, pools | 18 | 10 | 6 | 18 |
| Halos, lamp pools, particles | 6 | 10 | 6 | 6 |
| Shadow proxies (§6.5) | 24 | 36 | 16 | 24 |
| Avatar and follower (main, ink, shadow) | 18 | 18 | 18 | 18 |
| Wild bodies (08: ≤ 120) | 96 | 24 | 70 | 72 |
| People (12) | 18 | 72 | 6 | 12 |
| VFX, box strips (09), ball (10), head-cam | — | — | — | 34 |
| Margin | 4 | 8 | 16 | 112 |
| **Cap** | **350** | **350** | **250** | **450** |

### 3.4 Triangles and instances

| Item | Cap |
|---|---|
| Main pass | 2.5 M route (07), 2.0 M town, 1.2 M cave |
| Shadow pass | 0.6 M (07) |
| Prop type LOD0 · LOD1 · LOD2 | ≤ 6.5 k · ≤ 25 % · ≤ 300; unique buildings ≤ 30 k |
| Cover type within 12 m · beyond | ≤ 650 · ≤ 150 |
| Instances per block | ≤ 4,096 per type, ≤ 12,000 in all |

### 3.5 Per zone (checked by `tools/adv-check.mjs` on the bake, measured by the bench)

| Kind | Files (07 §13) | Kit textures, decoded | Instances | Draw cap |
|---|---|---|---|---|
| Town, League | ≤ 2.4 MB; ≤ 6 MB with first-use kits | ≤ 80 MB | ≤ 60 k | 350 |
| Route, sea | same | ≤ 48 MB | ≤ 90 k | 350 |
| Dungeon floor | same | ≤ 32 MB | ≤ 30 k | 250 |
| Gym (05) | ≤ 1.3 MB | ≤ 40 MB | ≤ 20 k | 300 |

Species: ≤ 12 per zone half-day (08) at ≈ 11 MB each; people per 12 §5.5.

## 4. Streaming

### 4.1 Zone graph and manifest

`tools/adv-bake.mjs` (07) also writes `public/adventure/zones/index.json` **new** (≈ 20 KB for v1):

```ts
interface ZoneIndex {
  v: 1; build: string;                                 // CI run id; equals the running code's __BUILD__ (vite define) when deployed together
  zones: Record<string, {
    kind: 'town' | 'route' | 'sea' | 'dungeon' | 'gym'; origin: [number, number]; size: [number, number];
    small: boolean;                                    // ≤ 128 × 128 m: outside the residency cap (03 §8 rule 2)
    files: Record<'zone' | 'grid' | 'props' | 'map', [bytes: number, hash: string]>;
    kits: string[]; species: string[];                 // union of both half-days, for prefetch
    edges: { to: string; kind: 'seam' | 'door'; seg: [number, number, number, number]; preload: number; gated: boolean }[];
    est: { draws: number; tris: number; instances: number; kitMB: number };
  }>;
  kits: Record<string, { files: [bytes: number, hash: string][]; texMB: number }>;
}
```

Every URL is `<path>?v=<hash>`: Pages ignores the query and the HTTP cache keys on it, so a new grid never meets an old `zone.json`. `index.json` itself is fetched with `cache: 'no-cache'` on entry; a foreign `build` is handled in §14.

### 4.2 Residency (system at 4 Hz, 02 §7)

States: `none → cold → meta → grid → walkable → dressed → warm` (07 §11, plus `cold` = bytes in the HTTP cache, nothing decoded). The current zone's target is `warm`. For each edge `e` of the current zone to `N`:

```
d    = distance(avatar, e.seg)                     // door: to its trigger box
v    = max(dot(velocity, dir to e.seg), 1.5)       // m/s
pre  = e.preload × (speed > 8 ? 2 : 1)             // 02 §10
need = missingBytes(N) / bw + 0.3·newKitMB(N) + 0.3·newSpecies(N) + 0.5    // s
target(N) = e.gated ? 'meta' : (d ≤ pre || d / v ≤ need + 5) ? 'warm' : d ≤ 2.5·pre ? 'grid' : 'cold'
```

- **2-hop:** `cold` only above 8 m/s, for hops within ±60° of the velocity.
- **Caps** (`TierCfg.zones`): big zones at `dressed` or `warm` ≤ 3 (03); small zones ≤ 4 more; `grid` ≤ 6. Over a cap, the largest `d` drops first.
- **Unload:** a zone keeps its state until it is > 200 m past its edge (02) **and** its target has been lower for 30 s; then `dispose()` to `grid`, and to `none` after 120 s or when the grid cap needs the slot. This stops ping-pong at seams.
- **Doors:** exclusive zones preload within the door's `preload` (16 m gyms, 40 m caves), outside the cap.
- **Cutscenes:** when 14's prewarm fires (60 m), blocks within 160 m of each `shot` marker are promoted too.
- **Fight start:** zones under the box go to the `critical` lane; `cutBox` (02 §6.1) treats cells of a zone below `walkable` as outside the box.

Example, R01 → R03 at Kingpost Bridge, sprinting at 6.5 m/s, cold, 2.5 MB/s: 1.0 MB of files, 2 new kits (4 MB), 8 new species (6 MB) → `need` = 4.4 + 1.2 + 2.4 + 0.5 = 8.5 s against 18.5 s of preload. On the bike (11 m/s, 240 m): 21.8 s.

### 4.3 Requests

| Lane | Use | In flight | `fetch` priority |
|---|---|---|---|
| critical | current-zone gaps, fight-box zones, loading screen | ≤ 6 | high |
| near | `warm` and `walkable` targets | ≤ 4 while nothing critical waits | auto |
| prefetch | `cold`, 2-hop | 1, only when the others are idle | low; `AbortController` when its target drops |

≤ 6 requests in all (02); retries and fallbacks as 02 §10. `bw` = EWMA (α 0.3) of bytes/s over requests > 200 KB, starting at 2.5 MB/s, floor 0.5. A prefetch reads and drops the body; Pages' `max-age=600` keeps it fresh 10 minutes, then it costs a 304.

### 4.4 Decode and parse

| Asset | Off the main thread | Main thread |
|---|---|---|
| `grid.bin.gz` | `tiles.worker.ts` (07): gunzip, tiles, LOD meshes, 06's distance fields | wrap transferred arrays, ≤ 0.3 ms a tile |
| Kit GLB | meshopt in 2 workers (`MeshoptDecoder.useWorkers(2)`, 02); WebP via GLTFLoader's `ImageBitmapLoader` | ≤ 8 ms per kit in a quiet window (§4.5); baked attributes skip `loadProps`' per-vertex passes (§13) |
| Species | the same workers | `loadSpecies` with `body-meta.json` (P6) ≤ 6 ms; `spawnModel` ≤ 3 ms |
| People | `merge.worker.ts` (12) | ≤ 2 ms per body, 1 per frame |
| JSON (≤ 150 KB) | — | ≤ 1.5 ms each |

**P6 is a slice dependency:** without it every species streamed during play costs 35-160 ms of main thread.

### 4.5 Scheduler

```ts
// src/adventure/core/sched.ts (new)
interface Job { lane: Lane; key: string; est: number; run(): boolean }   // est: ms, EWMA of measured runs; true = finished
interface ModeBudget { ms: number; uploads: number; blocks: number; cover: number; warmMeshes: number; disposes: number }
```

| Mode (02 §4) | ms | Tile uploads | Block builds | Cover chunks | Warm meshes | Disposes |
|---|---|---|---|---|---|---|
| overworld | 2.0 | 2 | 1 | 2 | 1 | 8 |
| `battleIn` and a fight's first 2 s | 0 | 0 | 0 | 0 | 0 | 0 |
| battle | 0.5 | 1 | 0 | 1 | 0 | 2 |
| cutscene | 1.0 | 2 | 1 | 2 | 0 | 4 |
| translucent overlay (world at 30 fps) | 4 | 4 | 2 | 2 | 1 | 16 |
| opaque overlay, loading screen | 12 | 16 | 8 | 8 | 4 | 64 |

Jobs run in lane order until the ms or a count runs out; the first job of a frame always runs (no starvation). A job with `est` > 8 ms (a kit build) runs only in a quiet window: no fight within 2 s, no camera blend, at most one per 500 ms.

### 4.6 Speed and the soft wall

Streaming limits speed, never the reverse. Within 30 m of a seam whose neighbour's grid is not decoded (the controller needs it; meshes may still be LOD1), the speed limit falls linearly to 0 at 8 m, and a `zaBusy` spinner with "Loading Wardens' Gap…" shows bottom centre until the grid arrives. Post-game flight caps at 18 m/s under the same rule.

## 5. Shader pre-warm

### 5.1 Material library

Overworld materials come from `src/adventure/world/matlib.ts` **new**: module-level node graphs whose per-object values go through `uniform().onObjectUpdate()` or `materialReference()` (P3's pattern), so materials of one kind share a node build per geometry layout. Graphs: terrain, water (a `kind` uniform), sky and skyline, cover, kit opaque, kit foliage (sway), kit alpha card, kit night emissive, each with 07's `ifade` mask variant; halo, lamp pool, shadow proxy; kit.ts' tall grass, pools and particles. Targets: ≤ 60 node builds per new kit; ≤ 400 for a whole slice session (`perf.builds`).

### 5.2 Load-time warm

`warmScene()` (02 §5.4, `src/engine/warm.ts`) compiles, in order: the library; the spawn zone's kits; avatar, follower and party (solid, fade twin, ink, shadow, head-cam outline); the NPC graph (one warm covers every preset, 12 §5.2); the spawn zone's species for the current half-day; field `Vfx`, box strips (09), `BallFx` (10). Shots: 4 round the avatar, 1 at the fight line-up, 1 down the main path at 120 m, each followed by `gpuIdle()`. Then 3 settle frames under the shutter: a frame that builds a node adds one more (max 10), and the dev log lists the materials as a "warm miss".

### 5.3 WarmQueue in play (refines 02 §5.4)

Per species, one mesh per frame: `spawnModel(id, { shared: true })`; `compileAsync(mesh, cam, scene)` per mesh; then each mesh drawn once 6 m below the ground inside the shadow box with `frustumCulled = false`, alternating solid and fade twin, which builds its ink and shadow variants (a caster below ground shadows nothing above it). Species start 300 ms apart (02); ≤ 3 node builds and ≤ 4 ms of builds in an overworld frame; none in `battleIn` or `battle`. Order: evolution targets (09, 11) and a spotted trainer's team (12) first, then the current zone's table, then the next zone's.

### 5.4 Gating

A block's meshes join the scene only when all their materials are warm; a wild group is placed only when warm (08); a door opens only onto a `warm` zone (07's 3 s wait applies).

## 6. Vegetation and props

### 6.1 Structure

Block (128 m, 07) → type → part → LOD → one `InstancedMesh`, plus one LOD2 far batch per type per zone quadrant (07). Each block keeps source arrays: matrices (`Float32Array`, 16 per instance), wind roots (4) and xz (2).

### 6.2 LOD

- **Build** (`tools/adv-kits.mjs`): types over 800 triangles get `<type>__lod1` (gltf-transform `simplify()` with `MeshoptSimplifier`, ratio 0.25, error 0.01) and `<type>__lod2` (0.06, error 0.05; `simplifySloppy` if the target is missed). Non-indexed LGPE trees are welded first; their alpha cards get LOD1 only. Nature LODs ship as `adventure/kits/nature-lod.glb` (≈ 0.7 MB), leaving `world/props.glb` as battles load it.
- **Distances** (× `lodK`, ±8 % hysteresis):

| Class (07 §7.1) | LOD0 | LOD1 | LOD2 | Hidden |
|---|---|---|---|---|
| detail | < 30 m | 30-60 m | — | > 60 m |
| near | < 60 m | 60-160 m | — | > 160 m |
| far (trees) | < 60 m | 60-160 m | to fog end + 10 m; 50 % hash thinning past 220 m | past that |

- **Bucketing** (4 Hz within 220 m, 1 Hz beyond): each instance's d² picks its band; its 16 floats and wind root are copied into that LOD mesh at `count++`; then `count` is set, `visible = count > 0`, and only `[0, count)` uploads (`addUpdateRange`). Each LOD mesh's bounding sphere is the whole block's, computed once, so culling stays valid. ≈ 0.15 ms per 3,000 instances.
- **Wide screens:** above aspect 2.1, `lodK` and the cover radius × 0.85 (32:9 at 55° vertical FOV sees 123° across, ~1.45× a 16:9 view).

### 6.3 Far trees and impostors

Worst cases with these LODs: a dense forest (1 tree per 40 m², fog far 220 m, 85° view) is ~67 trees at LOD0, ~410 at LOD1 and ~500 at LOD2, ≈ 0.8 M triangles; the Basin from the Ringwall (fog 420 m) ≈ 0.17 M. Impostors buy nothing in v1. Post-game flight, which sees whole zones, adds per-zone HLOD proxies (terrain LOD2 plus merged LOD2 trees, ≤ 20 k triangles, 1 draw) and 8-view impostor atlases (1024² per kit, ≈ 150 KB) rendered by `bake.html?impostors=<kit>`.

### 6.4 Cover and tall grass

Cover (07 §7.3): one ring `InstancedMesh` per type and LOD (capacity 4,096, never reallocated); LOD0 within 12 m, LOD1 to `cover.r`. At 0.6 per m², ~270 + ~1,430 plants ≈ 0.32 M triangles. Tall grass: `kit.tallGrass()` per 32 m chunk within 40 m × `lodK`, spacing from the tier.

### 6.5 Shadow proxies

`src/adventure/world/proxies.ts` **new** enables layers 0 and 1 on `sun.shadow.camera` (three's `ShadowNode` then uses that mask, not the main camera's). Block, building and far meshes are built with `castShadow = false`, set once (02 §5.4). Per casting type, one `InstancedMesh` on layer 1 holds the instances inside the shadow box: its lowest LOD (LOD0 for types under 800 triangles), with one shared opaque material, except alpha-card types, which keep their own for the cutout. It is rebuilt when the focus moves 8 m (≤ 0.2 ms). Terrain casts through LOD1 tile proxies (≤ 9 × 2,048 triangles), so hills throw long dawn shadows. Main and head-cam cameras see layer 0 only. Proxies do not sway (sway is 7-14 cm).

## 7. Culling

| Mechanism | Applies to | Rule |
|---|---|---|
| Frustum | tiles, blocks, bodies | `instanceMatrices(…, { cull: true })` (07 §14); the block sphere of §6.2 |
| Distance | blocks | §6.2 |
| Fog | far class | hidden past fog far + 10 m (× `fogK`); landmark proxies excepted |
| Shadow box | casters | ± `shadow.box`; proxies (§6.5) |
| Ink | toon bodies | `InkPass` **new** (§13) skips objects with `userData.ink === false`, set beyond `inkR` at 4 Hz |
| Bodies | wild, people | 01, 08, 12 bands; over 120 wild draws, the farthest beyond 60 m hide (08) |
| Rooms | in-place interiors | furniture instances (07 `rooms[].inst`) at `count = 0` unless the avatar is within 12 m of the building |
| Doors | exclusive zones | 07 §9 |
| Occlusion queries | — | none (F11) |

## 8. Memory

### 8.1 GPU (estimated, high tier)

| Pool | MB |
|---|---|
| Post chain at 2.8 Mpx (RGBA16F scene and depth, bloom, composite, soft-particle depth copy; 80 at 2.07 Mpx) | 105 |
| Shadow map 2048² · head-cam and minimap | 17 · 6 |
| Terrain: ≤ 24 cached LOD0 tiles (0.7 MB each), LOD1/2, id atlas 4, detail array 2, `NOISE` | 32 |
| Water, sky, skylines, landmarks | 10 |
| Kits (`mb.kits`) · species (`mb.species`) · people (12) | 160 · 400 · 60 |
| Avatar and parts (customiser §8.4) · VFX, particles, balls, UI | 20 · 30 |
| Gym arena (inside a gym; the arena stage reuses the overworld `View`, §13) | 60 |
| Transient (uploads in flight, LRU lag) | 100 |
| **Total** | **≈ 1,000** (02's 1.2 GB leaves 200) |

Phone: post 25, shadow 4, terrain 20, water and sky 6, kits 50, species 140, people 30, avatar 8, VFX 15, arena 30, transient 50: **≈ 380 MB**, cap 450.

### 8.2 JS heap and decoded audio

Page total (`performance.memory.usedJSHeapSize`): ≤ 350 MB desktop, ≤ 220 MB phone, before decoded audio. Adventure share: grids ≤ 40 MB, distance fields ≤ 8 (06), props and collider hashes ≤ 10, species clips and arrays ≤ 160 (≈ 3 MB each), people ≤ 20, scripts and dialogue ≤ 5. The 2-hour soak (01) allows < 15 % growth from minute 10 to 120.

Decoded audio (20 U5 and 20 §8.4) is a pool of its own, `audio` in the ledger (§8.3), counted at decode as `length × numberOfChannels × 4` bytes (a second of 48 kHz stereo is 0.384 MB):

| Item | Desktop | Phone tier, or `deviceMemory ≤ 4` |
|---|---|---|
| Jingles and the 6 s sting, resident | 18 | 18 |
| One layered battle pair, decoded when its fight becomes possible (a trainer within 40 m, a gym or cast prefetch), freed 60 s after it | 75 | 0: the track streams without layers, +1 dB |
| **Music line** (20 §8.4) | **≤ 100** | **≤ 18** |
| Zone and story loops: ≤ 4 media elements, streamed | ≈ 0 | ≈ 0 |
| AU1's SFX LRU (cries, moves, foley, one-shots): pinned footsteps, foley and the generic set ≈ 8; a biome's one-shots ≤ 4 | ≤ 64 | ≤ 24 |
| Synthesized beds and sounds (`synth.ts`, 20 U7) | 8 | 8 |
| **Pool cap** | **≤ 172** | **≤ 50** |

With the pool, the page holds ≤ 522 MB on desktop and ≤ 270 MB on a phone. Whether Chrome counts decoded PCM in `usedJSHeapSize` (which adds V8's external memory) is unverified: the bench (§12) decodes one 96 s track (37 MB) once under `--enable-precise-memory-info`, and if the figure moves by that much, the heap check subtracts the pool's ledger bytes. The soak holds the pool to its cap.

### 8.3 Ledger, LRUs, eviction

```ts
// src/adventure/core/mem.ts (new)
type Pool = 'post' | 'shadow' | 'terrain' | 'kit' | 'species' | 'people' | 'avatar' | 'vfx' | 'ui' | 'arena' | 'audio';
interface Ledger {
  add(pool: Pool, key: string, gpu: number, cpu: number): void;   // bytes estimated at creation
  drop(pool: Pool, key: string): void;
  total(pool?: Pool): { gpu: number; cpu: number };
}
```

- **Estimates:** texture `w × h × 4 × 4/3`; geometry = its arrays; instance buffers `capacity × 64`.
- **Species LRU:** one LRU for the glTF and its warm copy (replaces 02's separate 48 and 64), capped by `mb.species` and 48 entries. Pinned: party, live bodies, the current zone's half-day table, the next zone's while its target is `warm`, WarmQueue entries in flight, trainers within 60 m. Eviction calls 02's `releaseSpecies(id)` and disposes the warm copy; a return recompiles, mostly from Chrome's shader cache.
- **Kits:** disposed 60 s after no resident zone uses them.
- **Audio:** `AdvAudio` (20 §8.2) and AU1's bank report every decode and free. The pool evicts inside itself (AU1's LRU drops unpinned SFX; a layered pair goes 60 s after its fight) and never enters the order below.
- **Order over a cap:** grid-only zones (farthest first) → unpinned species → unused kits → people presets outside resident zones → the gym arena (outside gyms) → the governor. At most `disposes` per frame (§4.5).

### 8.4 Textures

- **Download:** WebP q85 (`tools/webp-glb.mjs`, lib-merge's Bake), ≤ 512 px for props, ≤ 1024 px for building atlases (07 §3.3).
- **Decode caps:** maps longer than `TierCfg.tex` are halved once before first upload with `createImageBitmap(bitmap, { resizeWidth, resizeHeight, resizeQuality: 'medium' })`, closing the source (`halveTextures(root, max)` **new**, `models.ts`).
- **Kit materials** bind `map` and night `emissiveMap`; normal maps only on high.
- **KTX2 is deferred.** Trigger: the soak shows the GPU ledger above 90 % of its cap with textures over half of it. Then building atlases and the terrain detail array go UASTC (BC7 on desktop, ASTC on phones) through `KTX2Loader`, with the transcoder copied to `public/basis/` like `public/draco/`. The encoder (KTX-Software `toktx`) needs the owner's install.

### 8.5 Audio

Zone and story loops stream; jingles and layered battle tracks are decoded (20 U5). The loops play through media elements (≤ 4, as `AUDIO.playMusic` streams today) and are never decoded whole. Jingles and layered tracks are `AudioBuffer`s because sample-locked layers and beat-synced stingers need sample-exact playback; a decoded 96 s stereo track is 37 MB, so §8.2's pool keeps jingles resident and one layered pair at a time. Ambience beds are synthesized once per session (20 U7), with sparse recorded one-shots. Cries, moves, foley and one-shots are buffers in AU1's SFX LRU; AU1 retires today's element pools (`AUDIO.play` keeps up to 6 `Audio` elements per file, `public/ui/core.js` L83-96).

## 9. Allocation and GC

Target (Chrome heap delta per second, `?perf`): ≤ 0.5 MB/s walking, ≤ 1 MB/s fighting; P16 estimates 0.9-2.4 today. Rules for tick and frame code:

1. No `new` vectors, matrices, arrays or closures; module scratch objects, as `camera.ts` `place()` now does. No `map`, `filter`, `forEach`, spread or `Array.from`; plain `for` over typed arrays.
2. Numeric `Map` keys (`tx * 1024 + tz`), never template strings.
3. Pools: a despawned wild body waits 10 s in a per-species pool; `InstancedMesh` capacity is a power of two ≥ 16, pooled per (type, part, LOD) when a block unloads (≤ 32 per key). Reuse keeps three's render objects and pipelines.
4. Queries take `out` parameters (`WorldQuery.window(x0, z0, nx, ny, out)`); workers transfer `ArrayBuffer`s. Bus events (02 §8) are rare and may allocate.

Existing code to fix: `src/world/wind.ts` `setPushers(points[])` → `setPushersXZ(buf: Float32Array, n: number)`; `src/engine/instancing.ts` `setInstance()` allocates a `Matrix4` per call; P16's list.

## 10. Loading screens

### 10.1 When

| Event | Shown |
|---|---|
| New, Continue, Load `.sav`, slot change | full screen |
| Blackout (02 §4) to a zone that is not `walkable` | full screen after the 1 s fade |
| Door (07 §9) | fade only; a zone not yet warm holds black with `zaBusy` ≤ 3 s, then the avatar steps back |
| Gym or League fight (02 §6.3) | 0.25 s fade, warm-up under black |
| Seam | never (§4.6) |
| Device lost, new build | 02 §13's reload screen; §14 |

### 10.2 The screen

`src/adventure/ui/loading.ts` (02 §2) uses the VISUAL-PLAN kit only: `zaBg('list')` under a backdrop (the slot's 160 × 90 thumbnail from 02 §11, blurred once into an offscreen canvas; in-game loads use the last 3D frame, dimmed); a `zaHeader` with the place and "CONTINUE ★3 4H 12M"; the status line's hairlines as progress; the `zaBusy` DOM spinner, which turns while the main thread is blocked; a tip `zaInfoCard` (`ZA_CTL` controls for the first 3 loads, then hints); `zaPrompts` "Back" until the warm stage; `zaShutter` over the settle frames.

### 10.3 Stages and time budget (reference PC, 2.5 MB/s)

| Stage | Weight | Contents | Cold s | Warm s |
|---|---|---|---|---|
| boot, save | 0.08 | `import('./index')` (02 A10), `public/adv/*.js`, IndexedDB read and migrate | 0.7 | 0.2 |
| zone | 0.12 | `index.json`, spawn zone files, worker decode | 1.8 | 0.8 |
| walkable | 0.10 | LOD0 tiles within 96 m, colliders, distance fields | (in zone) | (in zone) |
| kits | 0.20 | kits of blocks within 160 m (nature and city often cached by battles) | 2.4 | 0.3 |
| bodies | 0.20 | avatar and merges, party, NPCs within 60 m, ≤ 12 spawn species | 7.8 | 2.9 |
| warm | 0.25 | §5.2, ~300 pipelines (Chrome's shader cache when warm) | 15-25 | 3-5 |
| settle | 0.05 | 3 clean frames | 0.2 | 0.2 |
| **Total** (downloads overlap) | | | **≈ 28-38** | **≈ 8-10** |

Against 01's ≤ 45 s cold and ≤ 15 s warm. After 20 s the tip becomes "First visits load more on a slow connection."

## 11. Site size: the 1 GB cap

### 11.1 Allocation

| Line | MB |
|---|---|
| Deployed today (§1) | 626 |
| Customiser, `public/avatar`: its one cap, which `avatar-check` enforces (customiser `architecture.md` §4.6, §8.4; 01 §6.6, 24 §1). 5.7 MB on disk today, ≈ 9 at Phase 1 | 40 |
| Adventure at post-game (01) | 210 |
| Reserve for battle, online and roster growth: 920 − 626 − 40 − 210; 24 §12's R1 and R2 would take up to 26 of it | 44 |
| **Planning cap (01)** | **920** |
| CI warn · CI fail (§11.4) · GitHub Pages limit | 920 · 950 · 1,000 |

25 §1 and §5.1 cap `public/avatar` at 80 MB, which would cut the reserve to 4 MB. Every customiser document and every other section says 40; §13 corrects 25.

### 11.2 Adventure, itemised

| Item | Slice | v1 | Post | Source |
|---|---|---|---|---|
| Zone files (grid, props, zone.json, map), baked in CI | 2.7 | 27 | 31 | 07 §13 |
| Kits: packs, `lg`, unique buildings | 11.4 | 29.5 | 32 | 07 §13 |
| LOD kits (§6.2) | 0.7 | 1.5 | 1.5 | here |
| Gym and League arenas | 0.6 | 7.6 | 7.6 | 05 §6 |
| Skylines, far layer, landmarks | 0.5 | 4.4 | 5 | 03 §10 |
| Music and ambience | 12 | 35 | 41 | 03 §10 |
| People data, NPC and avatar clips | 1.3 | 1.7 | 1.9 | 06, 12 |
| Balls, item atlas, badges, UI | 0.4 | 0.8 | 0.8 | 05, 10, 15 |
| Region, scripts, dialogue, data | 0.5 | 2 | 2.5 | 03 |
| JS chunk and `public/adv/*.js` (~0.56 MB of 2D rules) | 0.9 | 1.1 | 1.3 | 02 |
| **Total** | **≈ 31** | **≈ 111** | **≈ 125** | caps 40 / 150 / 210 |

### 11.3 How it stays under

1. **meshopt with quantization** for kits (positions 14-bit, normals 10, UVs 12); kit attributes are baked offline, so the bit-exact mode battles need for `world/props*.glb` does not apply.
2. **WebP** at 512 / 1024 px, no normal maps by default, flat colours where the toon look allows.
3. **Procedural first:** terrain from grids, ground cover (0 bytes), tall grass, water, sky (skylines 40 KB each), lamps, stakes, decks; buildings expand from modules at 12 bytes per instance.
4. **Lazy:** the adventure chunk, zones, kits and species load on demand; Battle and Online players download nothing new (02 A10).
5. **Generated, not committed:** zone outputs are baked in CI (07 W3), so edits do not grow the repo's history. Binaries that must be committed follow §11.5's milestone rule.
6. **One copy:** kits are shared across zones; once the LGPE trees live in `lg.glb` (≈ 1.5 MB), `public/arena/*.glb` (6.8 MB) leaves the deploy (07 §4.2), and so do P19's dead files (3.7 MB).
7. **Audio:** loops ≤ 2.2 min at 96 kbps; ambience mono 64 kbps.

### 11.4 Gates

The one gate table: 01 §6.6 and 29 §11 cite it, and 25 §7.3's `--gate` implements it (§13). Units are decimal MB (10^6 bytes, 01 §6.6). `dist/` is measured as summed file lengths in bytes, not disk blocks; git reports history in KiB (× 1,024).

| Gate | Measured | Warn above | Fail above | Run by | A failure |
|---|---|---|---|---|---|
| Site | all of `dist/` after `vite build` | 920 MB: 920,000,000 B, 877.4 MiB | 950 MB: 950,000,000 B, 906.0 MiB | `size-report --gate` in `build` (25 §7.1) | blocks the deploy; the last site stays live (25 T7) |
| Adventure | 25 §7.3's adventure groups: `dist/adventure/**`, `dist/adv/**`, the adventure chunk | — | `tiers.json` `budgetMB` for `current`: 40, 150 or 210 MB | same | same |
| Customiser | `dist/avatar/**` | — | 40 MB (§11.1) | same; `avatar-check` locally | same |
| One file | the largest file in `dist/` | 50 MB | 100 MB (GitHub refuses a pushed file over 100 MiB) | same | same |
| History | `size-pack` + `size` from `git count-objects -v` | 920 MB (877.4 MiB) | 950 MB (906.0 MiB) | `size-report --history`: the nightly, on a `fetch-depth: 0` checkout (25 §7.2); the opt-in pre-commit hook (25 §8) when a commit stages a binary under `public/` | the nightly goes red and e-mails the owner (25 §7.4). It never blocks a deploy, which cannot shrink history; §11.5's squash is the fix |

- `tools/size-report.mjs` **new** is 25 §7.3's tool (29 calls it `site-size.mjs`: one tool). It prints the 15 largest folders and 25 §7.3's groups with the change against `HEAD~1` (`origin/main` on a PR), read with `git ls-tree -r -l`, so no baseline file is committed (`tools/*` is gitignored anyway).
- History is checked only on a full clone: `build` checks out 2 commits (`fetch-depth: 2`) and `checks` a `blob:none` sparse clone, where `git count-objects` sees almost nothing.
- `tools/adv-tier-check.mjs` (01) checks the tier caps against the manifest's byte sums.
- Pages' soft bandwidth limit (100 GB a month) is about 4,000 cold slice starts at ~25 MB.

### 11.5 Repository history

GitHub recommends at most 1 GB for a Pages source repository, apart from the 1 GB limit on the published site, and a repository's size is its `.git` folder: every version ever committed. GLB, WebP and Ogg files barely compress or delta, so each re-encode adds about its whole size. History is 825 MB today, 453 MB of it binaries HEAD no longer uses, most from model re-encodes on 2026-12-21 and 12-22 (§1). Target: ≤ 950 MB, warning at 920 (§11.4).

**Projection** (MB on disk; new binaries counted at file size, an upper bound: git's deflate shrinks meshopt GLBs to about 0.6 and leaves Ogg and WebP alone):

| Point | Adds | Milestone rule alone | Milestone rule and the squash |
|---|---|---|---|
| Today, 0c8b6836 | — | 825 | 825 |
| The working tree: 17 re-exported trainers (11.7), `public/avatar` Phase 0 (5.7) | +17 | 842 | 842 |
| Slice: adventure binaries 27 (§11.2 without CI-baked zones and JS), customiser Phase 1 (≤ 9 if every part is re-exported) | +36 | 878 | 878 |
| The squash, after the slice | −453 or more | — | ≈ 425 |
| v1: new adventure binaries 54, slice binaries re-promoted ≤ 27, 24 §12 R1 and R2 ≤ 26 | +107 | 985 | ≈ 532 |
| Post-game: kits, skylines, music | +10 | 995 | ≈ 542 |

Without the milestone rule, three commits per binary (a first cut, a re-encode, the final) would put the slice alone at ≈ 950.

**Rules.**
1. **Milestone commits.** Binaries whose tools read private inputs (25 T3's committed class: kits and `lg.glb`, gym arenas, skylines and landmarks, music and ambience, balls and the item atlas, `public/avatar/**`) enter history once when a committed zone or data file first names them, then only at milestones: the slice, v1 and the post-game, the customiser's phase ends for avatar parts, and fixes from a milestone's QA. In between, their tools write to `tools/src/stage/` (already gitignored as `tools/src/`), laid out like `public/`; `advDev()` (25 §9) serves it ahead of `public/` on the dev server, and `npm run adv:promote` **new** copies it into `public/` and rewrites those files' `assets.json` rows (25 §5.2) for the milestone commit. CI and the live site keep the last committed version meanwhile, and no committed zone names a staged-only file, so CI's bake and asset pass (25 §7.1) always see a whole tree.
2. **Counted.** `size-report --history` also warns on each binary path under `public/` committed more than once since the last milestone tag (`adv-slice`, `adv-v1`, `adv-post` **new**).
3. **Battle-side re-encodes** (`compress-models`, `slim-models`, `build-trainers.py`, 24 §12 R1 and R2) follow the same rule. Re-encoding every model costs ≈ 290 MB on disk (489.5 MB at ≈ 0.6), so it lands at a milestone or just before the squash, and today's 17 trainer re-exports go in as one commit.
4. **The squash**, once, owner-approved, after the slice and before v1's promote commit, or earlier if the History gate warns:
   1. `git bundle create ../pre-squash.bundle --all`, kept offline: the old history with its commit ids.
   2. In a fresh clone (git-filter-repo refuses to rewrite any other without `--force`), `node tools/size-report.mjs --history --strip-list reports/history/strip.txt` lists, one id per line, the reachable blobs under `public/` that HEAD's tree does not hold (≈ 6,700 today).
   3. `git filter-repo --strip-blobs-with-ids reports/history/strip.txt` (git-filter-repo needs the owner's install, like `toktx` in §8.4). Commits, messages and code history stay; old commits lose their superseded binaries, which the bundle keeps. Every commit id changes, as the first commit holds stripped blobs; `.git/filter-repo/commit-map` maps old ids to new, so docs citing `0c8b6836` stay traceable.
   4. Re-add `origin` (filter-repo removes it), then force-push `main` and the tags. Other clones and worktrees re-clone; unpushed branches move over with `git rebase --onto`.
   5. Pages redeploys the same tree, so the site doesn't change. GitHub's own size figure falls after its garbage collection.

   Today the squash would leave ≈ 372 MB (HEAD's blobs, commits, trees and code history), more if some kept blobs are stored as deltas of stripped ones.

## 12. Instrumentation and checks

- **`?perf`** (`perf.ts`): spans become a registry (`perf.span('tick')`); the adventure adds `tick`, `present`, `stream`, `warm`, `lod`, `overlay`. New lines: ledger per pool, zone states, lane queues, `bw`, warm misses, tier and governor steps, heap MB/s. New switches: `no-cover`, `no-proxy`, `no-inkcull`, `lod=<k>`, `tier=<t>`.
- **Bench** (`?perf&bench=slice`, dev server): a recorded path (`content/adventure/bench/slice.json` **new**) t01 → r01 → r02 → d01a/b → t01 at 6.5 m/s with 4 scripted fights (02's debug commands), writing p50/p95/p99 per segment to `reports/perf/` through `/__save`. Pass: §3's tables, fight-start p95 ≤ 100 ms over 50 starts (01). It also runs §8.2's one-off audio calibration.
- **Soak** (`?perf&soak=120`): loops the bench, samples ledger and heap every 60 s, fails on > 15 % growth or on the `audio` pool over its cap (§8.2).
- **CI** (`tools/adv-check.mjs`, perf pass): per zone, §3.5; per kit, ≤ 12 images, size caps, decoded MB from image headers, LOD ratios; per block, instances and ≤ 24 estimated draws; species per half-day ≤ 12 (08); presets ≤ 20 (12).

## 13. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/engine/renderer.ts` | `powerPreference: 'high-performance'` (hybrid laptops); `setBudget(px)`, `setFloor(s)`; `view(…, { bloom?: boolean; ink?: boolean })` builds `InkPass`: a `ToonOutlinePassNode` subclass whose `updateBefore` repeats three's render-object function and skips `userData.ink === false`; `View.retarget(scene, camera)` so the gym arena stage reuses the overworld chain (−80 MB). Plus 02's `View.dispose`, `gpuIdle`, one `autoScale` per frame |
| `src/engine/perf.ts` | §12 |
| `src/engine/models.ts` | `MeshoptDecoder.useWorkers(2)` at load; P5 parallel HOME fetches; P6 `body-meta.json`; `halveTextures()`; `speciesFiles(id)` for prefetch; ledger bytes per species; `releaseSpecies()` (02) |
| `src/world/props.ts` | P12 cache; skip `sphericalNormals`, `heightAttribute` and `classifyIslands` when nodes carry `extras.baked`; `__lod1` / `__lod2` nodes grouped as `Prop.lods` |
| `src/world/assets.ts` · `wind.ts` · `src/engine/instancing.ts` | `{ cull }` (07 §14) · `setPushersXZ`, `withWind` taking a preallocated `Float32Array` · scratch `Matrix4` |
| `src/battle/arenas/kit.ts` | P2: sky dome after the opaques (the overworld calls `skyDome()`) |
| `src/battle/battle3d.ts` | warm-up into `src/engine/warm.ts` (02) |
| `tools/adv-kits.mjs` (07) | weld and index, LOD simplify, quantize, baked attributes as `extras.baked`, WebP caps, decoded-MB report; writes to `tools/src/stage/` unless given `--promote` (§11.5 rule 1) |
| `tools/size-report.mjs` (25 §7.3), `.github/workflows/pages.yml` and `nightly.yml` | §11.4's table: `--gate` in `build`, `--history` in the nightly on a `fetch-depth: 0` checkout, `--strip-list` for §11.5's squash. No `tools/site-size.json` |
| `tools/adv-audio.mjs`, `adv-balls.mjs`, `build-adv-items.mjs` (all new), `tools/build-avatar.mjs` | Write to `tools/src/stage/` unless given `--promote` (§11.5 rule 1) |
| **new** modules | `src/adventure/core/{tier,sched,mem}.ts`, `src/adventure/world/{residency,lod,proxies,matlib}.ts`, `src/adventure/ui/loading.ts` |
| 01 §6.6 | draw calls count all passes; GPU and site numbers as here; history: "The git pack is 705 MiB (739 MB)" → 825 MB on disk (705.4 MiB packed + 82.2 MiB loose), held ≤ 950 MB (§11.5) |
| 02 §5.3, §5.4, §10 · 08 §1 | one species LRU by bytes plus count 48; WarmQueue per mesh |
| 07 §7.2, Q9 · 07 §1, §3.3 | draw table per §3.3; no impostors in v1 · kit outputs go to `tools/src/stage/` until `adv:promote` (§11.5 rule 1) |
| 08 §11, 09 §11, 12 §5.5 | ink only within `inkR`; caps per tier; 450 counts all passes |
| 20 §8.4; AU1 (`src/audio/bank.ts`) | The phone tier takes the low-memory path (no layers, 24 MB SFX LRU) whatever `deviceMemory` reports; decodes and frees report to the ledger's `audio` pool (§8.2) |
| 25 T3 | "The 705 MiB git pack stays flat" → committed binaries enter history once when first named, then at milestones only (§11.5); history is 825 MB on disk and grows with every committed re-encode |
| 25 §1, §5.1 | `public/avatar/**` cap 80 MB → 40 MB (§11.1) |
| 25 §7.2, §7.3, §8, §9 | `--gate` per §11.4 (warn 920, fail 950, plus the customiser row) instead of failing at 920; the nightly runs `--history` on a `fetch-depth: 0` checkout; the pre-commit runs it when a binary under `public/` is staged; script `adv:promote`; `advDev()` serves `tools/src/stage/` ahead of `public/` |
| 29 §2, §11, §13.3 | `site-size.mjs` → `size-report.mjs` |

## 14. Edge cases

- **Outrunning the stream:** the soft wall (§4.6). Falls and slides read the grid only, never meshes.
- **Fight at a seam while the neighbour loads:** §4.2's promotion; the box shifts inward (02 §6.1).
- **Deploy mid-session:** cached files keep working; at the next safe point the game autosaves and offers "A new version is ready", Reload. A 404 under the new build shows that prompt instead of a fallback.
- **Tab hidden:** fetches continue; on return the backlog drains at the per-frame caps.
- **Screens:** 120-240 Hz → F2; 4K and 5K windows → the pixel budget; 32:9 → §6.2.
- **Everything pinned** (a 6-member trainer fight at a three-zone corner): the tier drops at `battleOut`, never mid-fight.
- **WebGL 2:** tier `low`; `gpuIdle()` resolves at once, so warm shots run back to back. **Phone heat:** the 30 fps cap and the governor.
- **A warm miss in a fight:** logged with the material name; the stall stays under 100 ms because species warm when they become spawnable (09).
- **Save inside an exclusive zone:** that zone loads, and its door's exterior zone goes to `grid`.
- **A zone over budget:** `adv-check` fails CI before it ships.
- **The squash with work in flight:** sessions stop pushing until the force-push lands, then re-clone; an unpushed branch moves over with `git rebase --onto`. A pre-squash clone never pushes again: even a new branch from it would upload the stripped binaries again.

## Assumptions

1. three r187 behaves as read in `node_modules` (§1), and `InstancedMesh` update ranges work in its WebGPU backend.
2. GitHub Pages serves HTTP/2 with `Cache-Control: max-age=600` and ETags, ignores query strings on static files, limits a site to 1 GB and bandwidth softly to 100 GB a month, and recommends ≤ 1 GB for the source repository, read here as 1,000 MB of `.git` on disk (GitHub's own figure may differ with its packing).
3. §2.1's GPU factors are estimates in the perf audit's style; the bench replaces them.
4. Chrome's GPU shader cache shortens warm-start compiles about 5×. It is inferred from today's Loading screen, not measured.
5. Species average ≈ 11 MB of decoded textures (11 SV models read); HOME and Pokemon-3D-api species are assumed similar.
6. P2, P3, P5, P6, P11 and P12 land before the slice (09 already depends on P3).
7. Planning bandwidth is 2.5 MB/s cold.
8. Whether Chrome's `usedJSHeapSize` includes decoded `AudioBuffer` data is unverified; §8.2's calibration settles it. 20's decoded sizes (48 kHz stereo float32, 0.384 MB a second) are taken as given.

## Open questions

1. Default the frame cap to 60 on high-refresh screens, and apply it to Battle mode too?
2. Should the governor lower the tier silently (here), or ask first?
3. KTX2 later (it needs KTX-Software installed), or never?
4. Cache Storage keyed by the manifest's hashes for faster warm starts, or the HTTP cache only (here)?
5. Music codec: 01's Ogg Vorbis, or AAC `.m4a` for older Safari?
6. Is the phone tier a v1 gate (01 Q11)?
7. Post-game flight: approve HLOD proxies and impostor atlases (≈ 3 MB)?
8. On 32:9 screens: a wider view with LOD scaling (here), or cap the view at 21:9?
9. History (§11.5): approve the milestone rule (the live site keeps the last milestone's kits and music in between) and one squash after the slice (new commit ids, every clone made again), or accept a repository near 1 GB by v1?
