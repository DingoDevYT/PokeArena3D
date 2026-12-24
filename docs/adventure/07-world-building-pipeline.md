# Adventure mode, section 07: World building and map pipeline

Section 07 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers how a zone is represented, authored, built from kits and baked (terrain, splat, water, foliage, collision), and how zones are connected, lit, streamed and budgeted. §2.3 is the one runtime zone definition that every other section adds to. "01" to "23" cite those sections. Zone ids (`t01`, `r02`, `d01a`, `g04`) and set pieces (SP1) are 03's and 05's. **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| W1 | Authoring tool | An in-browser zone editor in `lab.html` (`lab.html?zone=r01`, dev server only). Blender only makes new kit meshes | It renders with the game's renderer and kit, and checks the sim's terrain rules while you edit |
| W2 | Source of truth | Vector layout JSON per zone, `content/adventure/zones/<zone>.zone.json`: shapes, paths, paint, regions, placements, buildings, markers, links | Diffable and small: a public repo near its 1 GB cap gains no binary per save |
| W3 | Bake | One pure-TS core, `src/adventure/bake/`, run by the editor's worker, `tools/adv-bake.mjs` and CI. Baked files are not committed | The editor preview is the shipped output; outputs can't drift from sources |
| W4 | Runtime zone | `zone.json`, `grid.bin.gz`, `props.bin.gz` and `map.png`. No per-zone `scene.glb`: unique meshes are kit types | Kits cache across zones; a zone's own files stay near 1 MB |
| W5 | Terrain | Corner heights on the sim's 0.5 m lattice, in 64 m tiles. Tiles more than 12 m from walkable ground store 2 m heights | You fight on the ground you walk on (02 A8). Answers 03 Q10 with about 40 % fewer grid bytes |
| W6 | Splat | One material id per cell (03 §5.2), drawn by one shared material: a 4-tap id blend over per-biome palette ramps, with one shared `NOISE` sample and no per-pixel fbm (11 texture taps, about 90 ALU ops) | One pipeline for every zone, inside 23 §3.2's 1.2 ms terrain line |
| W7 | Fight-facing data | Tall grass and pools are baked circle lists. The same circles drive the drawing, the cell flags and `cutBox`. Trunks are circle colliders from the kit manifest | What hides you is what you see |
| W8 | Connections | Seams (walk across), doors (a fade; the zone behind the door is exclusive), and in-place interiors (the roof fades). Nothing else moves the player | No warps (02 §12). Caves and stacked floors overlap other zones without drawing through them |
| W9 | Light | One `kit.lights()` rig per session. Biome preset × day curve × weather × indoor blend are written to uniforms. The shadow box follows the focus (±40 m) | 02 §5.4: lights and fog are never created or removed at runtime |
| W10 | Instancing | Props per 128 m block, culled. Far trees are batched per zone quadrant. Ground cover is generated at runtime within 30 m | Stays under 350 draw calls (01 §6.6), and ground cover costs no bytes |
| W11 | Kit sources | A license whitelist per kit. LGPE generic props are rebaked into an aliased kit. `camp.glb` (Sword/Shield rips) stays out | The binding stance |
| W12 | LOD | Terrain spacing 0.5 / 2 / 8 m up to 96 m / 256 m / beyond. Props by class: detail to 60 m, near to 160 m, far to the fog's end | Extends 02 §10; at most 2.5 M main-pass triangles |
| W13 | Zone schema | §2.3's `ZoneDefV1` is the only runtime zone definition: every field once, with the section that owns it. The world check fails unknown keys | Sections 02-21 had added the same things under clashing names (`rooms`, `water` / `waters`, `marks` / `spawns`, `objects` / `uses`) |
| W14 | Depth | A reversed depth buffer (three's `reversedDepthBuffer`, `depth32float`), with near 0.3 m where it is unavailable. Water more than 150 m away is drawn only where it is at least 0.2 m deep | Near 0.1 m and far 600 m on a 24-bit buffer resolve 5.4 cm at 300 m, coarser than water's 0.05-0.15 m over shallow beds |

## 1. Pipeline

```
content/adventure/zones/<zone>.zone.json ─┐
content/adventure/kits/<kit>.kit.json     ├─> src/adventure/bake/* ─> public/adventure/zones/<zone>/{zone.json, grid.bin.gz, props.bin.gz, map.png}
src/data/adventure/region.json (03)       │   (editor worker,       ─> public/adventure/region/{far.bin, far-biome.png, skyline/*.png}
src/data/arenas-dev.json (03 set pieces) ─┘    CLI, CI)             ─> tools/adv-check.mjs (§8.4)
tools/src/assets-src/** (packs, Blender exports) ─> tools/adv-kits.mjs (lib-merge Bake) ─> public/adventure/kits/<kit>.glb (committed)
```

- **Dev.** The editor posts the source to `/__adv` **new**. The dev server writes it, bakes the zone in-process (the TS core loads through Vite's `server.ssrLoadModule`), writes the outputs and sends 02's `adv:data` event. A 0.45 km² zone bakes in under 1.5 s.
- **CI.** `.github/workflows/pages.yml` runs `node --experimental-strip-types tools/adv-bake.mjs --all --check` before `npx vite build`. A broken rule fails the deploy. All of v1 (about 80 zones) bakes in at most 90 s.
- **Determinism.** All randomness uses `rng()` and `fbm()` from `src/world/noise.ts`, seeded by `zone.seed` XOR an FNV-1a hash of the item's id. Editing one region never reshuffles another.

## 2. Map representation

### 2.1 Units

| Unit | Size | Holds |
|---|---|---|
| Cell | 0.5 m (20 sim px, `CELL_M` in `tools/lib/terrain.mjs`) | Flags, material and area per cell; heights at the corners |
| Tile | 64 m: 128² cells, 129² corners | Terrain mesh, LOD, atlas slot, worker job. Its edge corners repeat in the next tile and are equal by construction |
| Block | 128 m: 2 × 2 tiles | Prop instancing and culling (02 §10) |
| Zone | Multiples of 64 m, at most 0.45 km² (03 §8) | A box on the region lattice. 05's `g01` (a 128 × 96 m hall) gets a 128 × 128 m box |
| Region | 6.4 × 4.8 km | 03 §2's axes |

- **Coordinates.** Tile meshes sit at their tile corner with tile-local vertices, so float32 error stays under 0.1 mm even 6 km from the origin.
- **Heights.** Centimetres in files, metres at runtime, px in the sim (px = cm × 0.4).
- **Angles.** Degrees in source files (`Place.rot`, `Building.rot`, `Marker.yaw`, `Link.door.yaw`), radians in runtime files (`spawns`, `npcs`, `doors`; props.bin's byte is steps of 2π/256). 0 faces +z and positive turns toward +x, as `TPSCamera.yaw` does (forward = (sin yaw, 0, cos yaw)). The save's `pos.yaw` is radians too (21 §2.3), and 13 §6.4's staging, written in degrees, is source data that the bake converts.

### 2.2 Source

```ts
// content/adventure/zones/<zone>.zone.json (new, tracked; the editor writes it with a stable key order)
type Pt = [x: number, z: number];
interface ZoneSrc {
  v: 1; id: string; map: string;                    // 'r01'; 03 MapDef 'R01'
  origin: Pt; size: Pt; biome: string; seed: number; base: number;   // region metres; base ground height (m)
  shapes: Shape[]; paths: Path[]; water: WaterBody[]; paint: Paint[]; regions: Region[];
  place: Place[]; buildings: Building[]; markers: Marker[]; anchors: AnchorSrc[]; links: Link[];
  meta?: ZoneMeta;                                  // copied into zone.json as written (§2.3's source table)
}
type ZoneMeta = Partial<Pick<ZoneDefV1, 'name' | 'kind' | 'light' | 'fog' | 'weather' | 'encounters' | 'music' | 'arena' | 'cam'
  | 'triggers' | 'routines' | 'crowds' | 'flagProps' | 'blocks' | 'puzzles' | 'flows' | 'darks' | 'followMax' | 'canopy' | 'wxWhen'
  | 'resume' | keyof GymZone>>;
interface Shape { id: string; kind: string; op: 'add' | 'max' | 'min' | 'set'; at: Pt; rot?: number; p: Record<string, number | number[]>; falloff?: number }
interface Path { id: string; pts: [x: number, z: number, h?: number][]; w: number; shoulder: number; mat: number; edgeMat?: number; maxGrade?: number; deck?: true; lane?: true }   // lane: a crowd lane (12 §4)
interface Paint { mat: number; poly?: Pt[]; line?: Pt[]; r?: number; jitter?: number }
interface Region { id: string; kind: 'scatter' | 'tall' | 'area' | 'nospawn'; poly: Pt[]; types?: [string, number][]; perM2?: number; spacing?: number; scale?: Pt; slopeMax?: number; area?: string }
interface Place { type: string; at: Pt; line?: Pt[]; dy?: number; rot: number; s?: number; tint?: number; when?: string }
interface Marker {
  id: string; kind: 'spawn' | 'heal' | 'shot' | 'npc' | 'trainer' | 'use' | 'sign' | 'pickup' | 'bush' | 'den' | 'ambience';
  at: Pt; y?: number; yaw?: number;                 // yaw in degrees (§2.1)
  rel?: string;                                     // an anchor id: `at` is anchor-local, so the marker moves with its anchor (13 §6.4)
  data?: Record<string, unknown>;                   // the owner's fields (§2.3): ZoneNpc, ShotDef, ZoneUse, PickupDef, BushDef, AmbEmitter
}
interface AnchorSrc { id: string; at: Pt; r: number; layout: string }   // an arena id in src/data/arenas-dev.json (03 §9)
```

**Shape kinds** (in metres):
- `hill` (rx, rz, h, noise)
- `plateau` (poly, h; cliff or slope edges; ramps)
- `terrace` (poly, steps)
- `cliffline` (line, drop, side)
- `ramp` (w, len, h0, h1)
- `flatten` (poly, h)
- `noise` (poly, amp, scale)
- `carve` (line, w, depth)
- `shelf`, `dune` and `tiers`, from `make-arena.mjs` and 03

**Evaluation order:** base height → shapes, in list order → paths → water beds → anchors → building pads (with a 0.15 m plinth).

**Anchors.** The bake stamps the anchor's dev arena into the ground at `at`: terrain from its record, blended over 4 m past the box. The arena's obstacles become props that keep their own circle radii. A snapped `cutBox` therefore reproduces the balance-tested arena exactly.

### 2.3 Runtime zone.json: the one `ZoneDefV1`

`zone.json` has one schema, this one. 02 §9 started `ZoneDef`, and sections 03-06, 08 and 12-21 added fields to it. Each field appears once below, under the section that owns its type and meaning. A section that needs a new zone field adds it here, and the world check (§8.4) fails any `zone.json` key that is not in this interface.

```ts
// public/adventure/zones/<zone>/zone.json (generated by src/adventure/bake/). Group comments name each field's owner.
type XZ = [x: number, z: number];
type Box = [x0: number, z0: number, x1: number, z1: number];                 // zone-local metres
type Spot = [x: number, z: number, yaw?: number] | [anchor: string, dx: number, dz: number, yaw?: number];   // metres; yaw in radians (§2.1)
interface ZoneDefV1 extends Partial<GymZone> {   // 05 §4, kind 'gym' only: hazards, rings, door (the keeper's door point, not a §9 door), post, checkpoints
  // 02 §9. Its scene and props are gone (W4); its npcs, triggers and music are now 12's, 14's and 20's types
  id: string; name: string; kind: 'town' | 'route' | 'dungeon' | 'gym'; origin: XZ; size: [w: number, d: number];
  light: string; fog: [near: number, far: number]; weather: Record<string, number>; encounters?: string;   // light: a §10.2 preset
  edges: { zone: string; seg: Box; preload: number; gate?: Gate[]; oneWay?: true }[];   // seams; gate and oneWay: 03 §7
  spawns: Record<string, Spot>;                  // the anchor form is 13 §6.4's; reserved keys below
  scripts: string[]; arena?: string;
  // 07 (this section)
  v: 1; bake: { tool: number; src: string; at: string };   // src = sha1 of the source JSON
  biome: string; bounds: [minY: number, maxY: number]; grid: 'grid.bin.gz'; map: 'map.png';
  props: { bin: 'props.bin.gz'; count: number; types: string[]; kits: string[] };   // types[u16 in props.bin]
  conds: string[];                               // 'when' expressions; props.bin cond byte − 1
  areas: { id: number; name: string; kind: 'grass' | 'water' | 'cave' | 'any' }[];   // grid area byte → encounter rows
  grass: [x: number, z: number, r: number][]; pools: [x: number, z: number, r: number][];
  water: ZoneWater[]; rooms: ZoneRoom[];         // §6; §4.3 with 06 §6.3
  doors: DoorDef[]; exclusive: boolean;          // §9
  // 03 §7, §2
  anchors: Anchor[]; skyline: { at: XZ; png: string }[];   // one strip per path segment (§10.4); the dome takes the nearest
  // 04 §6, 13 §6.4
  flagProps: { when: string; list: string[]; on: { actor: string; loc: string } }[];   // only props hung on an actor's locator
  blocks: { when: string; cells: Box[] }[];      // mask-2 rectangles: a runtime mask layer, because they switch with flags
  // 06 §6.2
  cam?: Partial<CamProfile>;
  // 08 §5.1, §10.2
  spawnPts: string; dens: { id: string; at: XZ; r: number; anchor?: string }[];
  // 12 §1.1, §4 (13 §4 adds voice, a voices.json id)
  npcs: (ZoneNpc & { voice?: string })[]; routines: RoutineDef[]; crowds: CrowdDef[];
  // 13 §6.3
  shots: Record<string, ShotDef>;
  // 14 §4.1
  triggers: TriggerDef[]; uses: ZoneUse[];
  // 15 §7
  pickups: PickupDef[]; bushes: BushDef[];
  // 16 §2.2
  mapScale: 1 | 2;                               // metres per map.png pixel
  // 17 §5.1
  puzzles: PuzzleDef[]; flows: FlowDef[]; darks: DarkDef[];
  // 18 §3.6
  followMax?: { h: number; r: number };
  // 19 §3.2, §4
  wxRegion: string; canopy?: number; wxWhen?: { when: string; kind: WxKind }[]; lamps?: XZ[];
  // 20 §8.2, §4.4
  music: ZoneMusic; amb: { biome: string; emitters: AmbEmitter[]; reverb?: AmbBiome['reverb'] };
  // 21 §2.3
  resume?: 'here' | 'entry';
}
interface ZoneRoom {                   // 06 §6.3's RoomCam keyed by the grid byte, plus the building's fade ranges
  id: number;                          // the area byte on this room's `interior` cells (1-255)
  bld: string;                         // 'bld.mill'; 12's ZoneNpc.room names it
  box: Box; yaw: number; pitch?: number; dist?: number; fov?: number;   // 06's defaults: 0.9 rad, 6 m, 50°
  clamp?: Box; fade?: string[];        // 06 §6.3
  inst: [first: number, count: number][];   // props.bin ranges of the building's roof and walls, faded per §7.4
}
interface ZoneWater {                  // §6's bodies, which are also 06's camera surfaces
  id: string; kind: 'sea' | 'lake' | 'river' | 'pond'; box: Box;
  level: number | null;                // surface y (m), read by 06 as its `y`; null for a river. 17's `water` parts move it at runtime
  spline?: [x: number, z: number, level: number, w: number][];   // rivers: the surface falls along it
  flow?: number; foam: boolean;        // m/s; shore foam (§6)
}
interface ZoneUse {                    // 14 §4.1; 06 §5 builds its `object` Interactables from these
  id: string; at: XZ; r: number;
  verb: 'read' | 'use' | 'turn' | 'take' | 'check' | 'open';   // 14's four, plus 06's check and open
  hold?: number; top?: number;         // seconds to hold (05's wheels: 1); prompt height (06 §5), default 1.2 m
}
```

**Reserved spawn keys:** `default` (06 §11's fallback), `entry` (21 §2.3: gyms resume there), `heal` (03's heal point and 21's `lastHeal` target; one per zone that has a heal point) and `shelter.*` (19 §4).

**Clashes resolved here.** Where two sections gave one thing two names or two shapes, this table decides, and their own wording yields to it.

| Clash | Resolution |
|---|---|
| `rooms`: 06 §6.3's `RoomCam[]` with string ids; this section's `{ id: number; bld; inst }[]` | One `ZoneRoom` list: 06's fields, `id` = the grid's room byte, plus `bld` and `inst` |
| Water surfaces: 06 §8's `waters: { y, box }[]`; this section's `water` | One `water` list. 06 reads `level` as its `y` inside `box`; a river's surface comes from `WorldQuery.waterY()` (§11) |
| Script positions: `spawns` keys (02 §9, 12 §1.1, 14 §5.2); 13 §6.4's `marks` | One `spawns` record. A value may be `[anchor, dx, dz, yaw]`, resolved against `anchors` at load |
| Interactables: 06 §8's `objects`; 14 §4.1's `uses` | `uses` only. 06 builds its `object` Interactables from it, and takes `when` and the script from 14's `use` triggers |
| Shots: 04 §6's `{ pos, look, fov }`; 06 §6.4's `Shot` | 13 §6.3's `ShotDef` |
| Heal point: 03 §9's `heal`; 21 §2.3's `spawns.heal` | `spawns.heal` only |
| Yaw: degrees in 13 §6.4; radians in 21's `pos.yaw` | Radians in `zone.json`, degrees in sources (§2.1) |
| Room camera: 02 §5.2's 4 m; 06 §6.3's 6 m | 06 §6.3's room rig (§9) |

**Where the bake gets each field**

| Source | Fields |
|---|---|
| `ZoneSrc` header (§2.2) | `id`, `origin`, `size`, `biome` |
| region.json (03 §7), encounters.json (08 §2.2) | `name` and `kind` from the MapDef (gym zones, and maps whose kind is not one of 02's four, set `meta.kind`); `light`, `fog` and `weather` from its biome; `wxRegion` from the MapDef (`indoor` for caves, tower floors and exclusive zones, 19 §3.2); `encounters`, the table whose `zones` lists this zone |
| `meta` (§2.2), copied as written | Overrides of `name`, `kind`, `light`, `fog`, `weather` and `encounters`; `music`, `arena`, `cam`, `triggers`, `routines`, `crowds`, `flagProps`, `blocks`, `puzzles`, `flows`, `darks`, `followMax`, `canopy`, `wxWhen`, `resume` and the `GymZone` fields |
| Markers | `spawn` and `heal` → `spawns`; `npc` and `trainer` → `npcs`; `shot` → `shots`; `use` and `sign` (verb `read`) → `uses`; `pickup` → `pickups`; `bush` → `bushes`; `den` → `dens`; `ambience` → `amb.emitters` |
| Regions, paths | `area` → `areas`; `tall` → `grass`; `scatter` → `props`; paths with `lane` → `crowds[].lanes` |
| Places, buildings, kit manifests | `props`; `conds` (every `when`, 04's static flag props included); `rooms` (§4.3); `lamps` from `night: 'lamp'` instances |
| Water bodies | `water`; `pools` (ponds under 6 m); river and shore emitters in `amb` (20 §4.4) |
| Links, anchors | `edges` from seams and `doors` from door links (§9); `anchors`, with their `arenas-dev.json` obstacles |
| Computed | `v`, `bake`, `bounds`, `grid`, `map`, `mapScale` (1 in towns, 2 elsewhere), `spawnPts` (08 §5.1), `skyline` (§10.4), `exclusive`, `scripts` (every file its triggers and npcs name), `amb.biome`, and `followMax` = `{ h: 2.6, r: 1.0 }` in zones entered by a `black` door unless `meta` says otherwise (18 §3.6) |

- **Flag props.** 04's static flag props bake into `props.bin` with a `cond`. Only the entries that 13 §6.4 hangs on an actor's locator (`on`) stay in `flagProps`, because they move with the actor.
- **Anchored data.** Spots in the anchor form, `ShotDef.rel` and `dens[].anchor` follow their anchor, so moving an anchor in the editor moves its staging with it.

### 2.4 grid.bin.gz (PA3G v1)

The file carries 02 §9's fields in tiles, with heights delta-coded as 03 §9 asks. One gzip covers the whole file, and each tile decodes on its own.

| Offset | Type | Field |
|---|---|---|
| 0 | u8 × 4 | `PA3G` |
| 4 | u16 | Version: 1 |
| 6 | u16 | Tile size in cells: 128 |
| 8 | i32 | Base height (cm) |
| 12 | u16 × 2 | W and D, in cells (multiples of 128) |
| 16 | u32 per tile | Tile offsets, row-major; each tile starts with a u8 kind: 0 fine, 1 coarse, 2 void |

**Tile kinds**
- **Fine:** 129 rows of corner heights in cm above base. Each row is one u16, then i8 deltas, where −128 escapes to an i16. Then 16,384 bytes each of flags, material and area.
- **Coarse:** 33 rows at 2 m in the same code, then one byte each of flags, material and area for the whole tile. A tile is coarse when none of its cells lies within 12 m of a walkable cell and no marker, anchor or link touches it.
- **Void:** one u16 height; flags `wall | shot`; material 0.

**Cell flags** (02 §9's list as bits)

| Bit | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Flag | `walk` | `water` | `deep` | `tall` | `nospawn` | `wall` | `shot` | `interior` |

**Other cell data and reading**
- **Cliffs** are not flagged: they follow from corner heights under the sim's rule (`TUNE.TERRAIN.CLIFF`, 20 px per cell).
- **Material** uses 03's ids 1-24. Id 0 is void; 25-62 are reserved. 63 never appears in the grid: it is the splat atlas's tall-grass ground (§5.3).
- **Area** holds the encounter area outdoors, or the room id on `interior` cells.
- **Reading:** readers sniff the first two bytes. `1f 8b` goes through `DecompressionStream('gzip')`; `PA` means the host has already decoded it.

### 2.5 props.bin.gz (PA3P v1)

The file layout:
1. Header: `PA3P`, a u16 version, a u16 type count and a u32 instance count.
2. Block index: u16 bx and bz, then u32 first[bx·bz + 1].
3. Records: 12 bytes each, sorted by block, then by type.

| Bytes | Field |
|---|---|
| u16 | Type: an index into `props.types` |
| u16 × 2 | x and z as `round(local / size × 65535)`; at most 1.5 cm error at 960 m |
| i16 | dy: cm above `heightAt`, for decks and walls |
| u8 | Rotation in steps of 2π/256 |
| u8 | Scale: 2^((v − 128) / 32) |
| u8 | Tint: index into `TINTS` in props.ts |
| u8 | cond: 0 means always; otherwise `conds[cond − 1]` |

### 2.6 Kit manifests

```ts
// content/adventure/kits/<kit>.kit.json (tracked) → validated into public/adventure/kits/<kit>.json
interface KitDef {
  id: string; glb: string;                 // BASE_URL-relative: 'world/props.glb', 'adventure/kits/farm.glb'
  loader: 'props' | 'assets' | 'proc';     // loadProps(), loadAssets(), built in code
  license: 'CC0' | 'CC-BY' | 'own' | 'lgpe-generic'; credit?: string;
  unit?: [w: number, h: number];           // module grid for buildings (m)
  types: Record<string, PropMeta>;         // key = node name without 'prop_'
}
interface PropMeta {
  collider?: { circle: number } | { boxes: [x: number, z: number, hx: number, hz: number][] };   // m at scale 1
  block?: 'walk' | 'shot';                 // box cells → wall (fences) or wall + shot (shells)
  h: number; cls: 'detail' | 'near' | 'far'; fade?: 'crown' | 'roof' | 'wall'; night?: 'window' | 'lamp';
  door?: [x: number, z: number, yaw: number][]; room?: [x0: number, z0: number, x1: number, z1: number]; alias?: string;
}
```

A unique building's `room` rectangle becomes its `rooms` entry and its `door` points its door cells (§4.3, §9). Instances of a `night: 'lamp'` type also bake into `lamps` (19 §4).

## 3. Authoring workflow

### 3.1 Editor or Blender

| Need | Editor | Blender |
|---|---|---|
| The game's look: toon shading, outlines, fog, `Variant` grades | Same `createRenderer()` and kit | An approximation |
| Sim rules while editing: cliffs, fight windows at least 35 % open, reachability | Live overlays from the bake core | Only after an export: `bakeGlb()` keeps heights but loses materials and flags |
| Paths, areas, links, markers, conds | Built in | Custom properties plus a converter |
| Unique meshes (mill, kilns, lintels) | No | Yes |

**Choice:** the editor lays out zones; Blender makes kit meshes.

### 3.2 The zone editor

- **Entry.** `src/lab.ts` runs `if (import.meta.env.DEV) await import('./lab/zone/editor')` for `?zone=`, so no editor code reaches production. `lab.html` already ships, because `vite.config.ts` builds it.
- **Scene.** The editor uses the runtime zone path (§5-§11) with OrbitControls, as `lab.ts` does today. Neighbouring zones load read-only and dimmed, so seams can be matched.
- **Panels** (plain DOM, like `lab.html`'s `#ui`):
  - Layers: one list per `ZoneSrc` array.
  - Inspector.
  - Kits: thumbnails from the `?sv` contact-sheet code.
  - Checks: §8.4 for this zone; clicking a fault frames it.
  - Time: hour, weather and biome.
- **Tools:**
  - Select, move and rotate, snapping to 0.5 m and 15°.
  - Paths: a grade readout per segment, red above `maxGrade` (default 8 %).
  - Shapes, paint, regions and placement.
  - Buildings on the kit's module grid.
  - Markers and links.
- **Overlays:**
  - Cell flags, materials and areas.
  - Circles and colliders.
  - The open-cell share of every 60 × 44 m fight window, red below 35 %.
  - Relief over 12 m.
  - Coarse tiles and LOD.
  - Draw calls per block.
  - Trainer sight cones (14 m, ±18°).
- **Live bake.** An edit marks the tiles under its bounding box. The worker re-bakes each fine tile in at most 50 ms, and the scene swaps the tiles and blocks in place, as in 02 §13.
- **Walk.** A capsule of radius 0.35 m runs at 6.5 m/s under `climbOK`'s rule: it rises at most 0.6 m per step, never climbs a cliff cell, and may drop. "Play here" opens `index.html?debug` and calls 02's `goto(zone, x, z)`.
- **Fight preview.** A click runs 02's `cutBox()` (free of three) and draws the box, its mask and its obstacles. "Export arena" writes the box to `src/data/arenas-dev.json`, where `tools/terrain-check.mjs` can fight on it.
- **Save.** `POST /__adv?zone=r01` sends `{ base: sha1, src }`. A stale base gets a 409, because another tab or session saved first. A good save writes the file, bakes and emits `adv:data`. Undo is a stack of JSON patches, and a draft goes to IndexedDB every 30 s.
- **Shots.** `editor.snap(shot)` renders one of the zone's `shots` (13 §6.3's `ShotDef`) at 1536 × 864 into `reports/adv/<zone>/` through `/__save`.

### 3.3 Kits

`tools/adv-kits.mjs` **new** builds `public/adventure/kits/<kit>.glb` with `tools/lib-merge.mjs`'s `Bake`:
- `addFile(name, file, { height | width, keepPivot, pack, mat })`
- WebP textures up to 512 px (1024 px for building modules)
- meshopt compression

Like `bake-city.mjs`, it stays gitignored, because it reads `tools/src/assets-src/`. Blender exports go to `tools/src/assets-src/adventure/<kit>/` in metres, Y up, with the pivot at the footprint centre on the ground. A kit change re-runs `adv-check` on every zone that uses the kit.

## 4. Kit-based construction

### 4.1 What builds what

| Element | Built by | From |
|---|---|---|
| Ground, cliffs | Tile meshes from the baked heights; slopes shaded as cliffs, as `terrain()`'s `cliff` option does | Shapes, paths |
| Trees, bushes, rocks | Scatter regions and placements → `props.bin` → `instanceProps()` per block | `nature`, `nature-x`, `lg` |
| Ground cover | A runtime ring keyed on material (§7.3) | Biome `cover` table |
| Tall grass, pools | Baked circles → `kit.tallGrass()` per 32 m chunk; `kit.pools()` | `tall` regions; ponds under 6 m |
| Fences, dry-stone walls | `Place.line` → instances along the line, as `chainModels()` does | `nature:Fence_1`, `city:fence`, `nature:Pebble_Square_*` |
| Modular buildings | `Building`, expanded by the bake (§4.3) | `city:kit_*`, farm, harbour and works kits |
| Unique buildings, landmarks | Kit types with box colliders and door points | Per-town kits |
| Decks, stakes, claim boards | `proc:deck` (material 17, `plank()`); 04's `proc:stake` and `proc:board` with `when` | Code in props.ts |
| Lamps, sky, particles | §10.3; `kit.skyDome()` with 03's skylines; `kit.particles()` following the camera | Biome table (03 §5.1) |

### 4.2 Kits and the whitelist

| Kit | File (MB) | License | Contents |
|---|---|---|---|
| `nature` | `world/props.glb` (3.73) | CC0 (Quaternius Stylized Nature MegaKit) | 53 types: Tree_1-5, Pine_1-5, rocks, pebbles, plants, bushes, grass, flowers, mushrooms, path stones, Fence_1-2, ChickenCoop_1, House_1 |
| `nature-x` | `world/props-extra.glb` (1.90) | CC0 | Dead_Tree_1-5, Twisted_Tree_1-3 |
| `city` | `world/city.glb` (1.84) | CC0, except `fountain` and `parasol` (CC-BY) | 20 Downtown City modules, lamp, bench, café set, crate, curb, bollard, planter, fence |
| `arena` | `world/arena-props.glb` (0.31) | CC0, except `beach_umbrella` and `lounger` (CC-BY) | Basalt, obsidian, crystals, palm, sea stacks, driftwood, log |
| `lg` **new** | `adventure/kits/lg.glb` (about 1.5, estimated) | lgpe-generic | The 11 `public/arena/*.glb`: 5 trees (aliased `tree_a`-`tree_e`), boulder, 2 flowers, encounter grass, sign, streetlight |
| farm, harbour, works, cave, medieval **new** | `adventure/kits/*.glb`, at most 3 each | CC0 (unverified, 03 assumption 6) | 03 §5.1's new packs |
| `t01`…`t08`, `l01`, `dNN` **new** | `adventure/kits/<zone>.glb`, at most 1.5 each | Own (made in Blender) | One town's or dungeon's unique buildings and landmarks |
| `proc` | Code | Own | Stake, board, deck, halo |

**Excluded**
- `world/camp.glb`: Sword/Shield rips. 03 §5.1's forest row needs a CC0 swap.
- `world/maps/*.glb` and all LGPE map rips (03 §9).
- LGPE-Misc.

**Aliases**
- Zone files show `lg` types only by their aliases. The check scans every id against 04 §7's banned names.
- Once `lg.glb` exists, `public/arena/*.glb` (6.8 MB, loaded by nothing today) can leave the deploy, as P19 in `docs/improve/PLAN.md` proposes.

### 4.3 Modular buildings

```ts
interface Building {
  id: string; kit: string; at: Pt; rot: 0 | 90 | 180 | 270;
  w: number; d: number; floors: 1 | 2 | 3;           // in modules of the kit's unit
  roof: string; door: { side: 'n' | 'e' | 's' | 'w'; i: number };
  enter: 'none' | 'inplace' | { door: string };      // a door id in an exclusive zone (§9)
  room?: string;                                     // furniture preset for 'inplace'
  cam?: Partial<Pick<ZoneRoom, 'yaw' | 'pitch' | 'dist' | 'fov' | 'clamp' | 'fade'>>;   // overrides the room rig the bake derives
}
```

- **Expansion.** The bake expands a building the way `plaza.ts` builds its terraces: wall modules per floor (the door piece goes at `door.i`), corner columns, a cornice and roof pieces. A 4 × 3 house of two storeys is about 60 instances.
- **Scale.** Storeys are 4 m and doors 3.2 m (01 §8). Kits with other module sizes scale in their manifest.
- **Cells.** The pad is flattened to the door sill. Perimeter cells get `wall | shot`, except at the door.
- **Interiors.** An `inplace` building's inner cells get `interior` and the room id. A room must be at least 4 × 4 m, and its door must reach it by flood fill.
- **Room entry.** Each room id gets one `rooms` entry (§2.3): `box` is the inner footprint, `yaw` looks in from the door side, `inst` lists the building's roof and wall instances, and the rest takes 06 §6.3's defaults (0.9 rad, 6 m, 50°) unless `cam` overrides them.
- **Fades.** Walls carry `fade: 'wall'` and roofs `fade: 'roof'`.

## 5. Terrain: heights and splat

### 5.1 Heights

- **Speed.** Shape bounding boxes are indexed per tile. A tile meets 5-20 shapes and bakes in about 5 ms.
- **Paths.** A path flattens the ground across `w` to its spline's height and blends back over `shoulder`. That height is the ground height, smoothed until no segment is steeper than `maxGrade`. Steeper segments are reported; stairs are kit pieces on a ramp.
- **Seams.** Corners within 8 m of a seam blend toward the average of both zones' raw heights there: full weight at the seam, none at 8 m. Both bakes compute the same average, so shared corners match.
- **Range.** u16 cm above an i32 base gives 655 m of range, against the region's 240 m.
- **Sim.** `cutBox` encodes the 121 × 89 corner window as `encode()` in `tools/lib/terrain.mjs` does, with 02 §6.1's adaptive `q`.

### 5.2 Tile meshes and LOD

`src/adventure/world/tiles.ts` and `tiles.worker.ts` **new**:
- The worker decodes tiles and returns position, normal, index and `tile` buffers (atlas slot or single id, biome, `vary`; §5.3) as transferables.
- The main thread uploads at most 2 per frame (02 §10).

| LOD | Spacing | Vertices | Triangles | Used |
|---|---|---|---|---|
| 0 | 0.5 m | 129² | 32,768 | Up to 96 m; switches back to LOD 1 past 112 m |
| 1 | 2 m | 33² | 2,048 | Up to 256 m |
| 2 | 8 m | 9² | 128 | Beyond |

- **Skirts.** A 1 m skirt hangs from every tile edge, so LOD seams never crack open. Skirts and water sit centimetres from other surfaces, which is why the depth buffer is reversed (§6).
- **Decks.** Quads whose four cells are deck (material 17) are left out, and so are water quads that touch one. A bridge then shows its deck mesh over the water plane, not a wall of terrain (03 §8 rule 9).

### 5.3 Splat shading

`src/adventure/world/terrain-mat.ts` **new** is one `MeshStandardNodeMaterial` for every tile of every zone. It keeps 23 §3.2's shader rule:
- no `mx_noise_float` or `mx_worley_noise_float`;
- one shared sample of `NOISE` (23's 256² tileable RGBA8 texture);
- at most 12 texture taps and about 90 ALU ops per pixel, before lighting;
- at most 1.2 ms of GPU at 2.07 Mpx on the high tier.

That rule is perf-audit P1's lesson. `kit.ts` `terrain()` evaluates 9-12 Perlin noises per floor pixel (2 of them in its `fine` term), about 5-7 k ops, and one arena floor costs 2.5-4 ms on a GTX 1060-class GPU. An earlier draft of this section coloured each of its 4 taps with its own `fbm(xz · scale)` on top of the `fine` jitter: about 14 Perlin evaluations per pixel over half the frame, several times the 1.2 ms line. Per-material variation now lives in `palette.png` and the detail array instead.

- **Atlas.** A 2048² R8 `DataTexture` (NearestFilter) holds 256 slots of 128 × 128 texels. Each fine tile writes one byte per cell into a slot: the material id, or 63 on a `tall` cell. Coarse and void tiles carry their single id instead. Three resident zones need at most about 200 slots.
- **Vertex data.** Each vertex carries `tile` (Uint8x4: atlas slot or single id, biome index, spare, `vary`). The tile worker sets `vary` = `fbm(x / 24, z / 24)` from `src/world/noise.ts`, in region metres, mapped from [−1, 1] to a normalised byte: large blotches that never repeat and cost the fragment shader nothing.
- **Lookup,** per pixel:
  1. Sample `NOISE` once at `positionWorld.xz / 16` (a 16 m repeat, 6.25 cm texels). Its two fine octaves (B, A) jitter the cell coordinate `positionLocal.xz / 0.5` by up to ± 0.35 m. Its two coarse octaves (R, G) give `n`.
  2. Read the 4 nearest cell bytes of the jittered coordinate and weight them bilinearly by its fraction.
  3. Colour each tap with one `palette.png` sample at `u = 0.7 · vary + 0.3 · n` on row `biome × 64 + byte`. The row is a ramp, filtered linearly along u and sampled at its row centre, so a tap returns its varied colour with no noise maths.
  4. Blend the 4 colours by weight, then apply the detail layer of the heaviest tap.
- **Palette and detail.**
  - `public/adventure/terrain/palette.png` **new**: 64 × 1024 RGBA8, 64 rows for each of 16 biome slots (03 §5.1 uses 13), one row per material id. Each row is a 64-texel ramp from the material's low colour to its high colour, with any middle stops painted in; A is roughness. Row 63 is the biome's grass `mid`, so the ground under and beyond the tall grass (built within 40 m, §7.3) reads as grass.
  - The variation that `fbm(xz · scale)` gave per material is painted into its ramp: grass swings in hue, rock only in value.
  - `MAT` **new** is a `uniformArray` of 64 `vec4`, read by id without a texture tap: detail layer, detail strength, cliff blend, spare. Cliff blend is 0 for the gate materials 22-24, so a climb face or cracked rock stays readable on a slope (03 §8 rule 11).
  - `BIOME` **new** is a `uniformArray` of 16 × 2 `vec4`: the biome's cliff low and high colours.
  - The detail stays `public/arena/tex/*` as an 8-layer `DataArrayTexture` of 256² images (2 MB), tiled every 4 m (03 §5.2).
- **Extras.**
  - Steep slopes take `mix(cliff low, cliff high, n)` with the rock detail layer, by `smoothstep(0.8, 0.55, normalWorld.y)` × the heaviest tap's cliff blend, as `terrain()`'s `cliff` option does.
  - Rain wetness darkens and smooths the ground as kit.ts's `soak` does (roughness `mix(1, 0.4, soak)`).

| Step | Texture taps | ALU ops (approx.) |
|---|---|---|
| `NOISE`; jitter; cell coordinate | 1 | 8 |
| 4 cell bytes; bilinear weights | 4 | 16 |
| 4 palette ramps, one row per byte; weighted blend | 4 | 18 |
| Heaviest tap; its detail layer and strength (`MAT`) | 1 | 18 |
| Cliff colour (`BIOME`), rock detail, slope blend | 1 | 21 |
| Soak on colour and roughness | 0 | 6 |
| **Total** | **11** (cap 12) | **≈ 87** (target ≈ 90) |

§8.4 holds it to the 1.2 ms line with `?perf=flat-terrain`.

## 6. Water

```ts
interface WaterBody {
  id: string; kind: 'sea' | 'lake' | 'river' | 'pond';
  poly?: Pt[]; level?: number;                                    // flat: sea, lake, pond
  spline?: [x: number, z: number, level: number, w: number][];   // river: the level falls along it
  bed: number; flow?: number; foam?: boolean;                     // bed: centre-line depth (m)
}
```

**Bake**
- The bed is carved into the ground and eases to nothing at the bank.
- A cell whose water is more than 0.05 m deep gets `water`; 0.7 m or more also gets `deep`. Deep water needs surf (03 §3.3) and is mask 1 in a fight.
- A river that falls more than 1 m within 2 m gets a waterfall ribbon.
- Ponds under 6 m across become `pools` circles instead, with `grove.ts`'s 0.34 m dip.
- Every other body becomes one `water` entry (§2.3): its `box`, `level` (null for a river, whose `spline` goes along), `flow` and `foam`. 06's camera reads the same list, so there is no second surface list.

**Meshes and shading**
- The worker builds, per tile, flat quads at the water level, with a per-vertex depth (level − ground). Rivers are ribbons with u along the flow. The sea is one plane per zone at y = 0.
- `src/adventure/world/water.ts` **new** reuses `shore.ts`'s sea graph, driven by depth instead of swash distance: depth colour, ripples and glints. Foam shows where the depth is under 0.15 m, and river ripples scroll at `flow` m/s.
- **Far water.** Each tile's water mesh keeps a second index range without the quads shallower than 0.2 m. A tile whose nearest point is more than 150 m from the camera draws that range, so no far shore has water lying a few centimetres over its bed. Foam is drawn within 150 m only.

**Depth precision**
- **Problem.** The explore camera runs near 0.1 m, far 600 m (02 §5.2, 06 §6.1). three's default `depth24plus` buffer then resolves about 5.4 cm at 300 m and 21 cm at 600 m. Water sits 0.05-0.15 m over shallow beds and foam bands, and LOD skirts hang within centimetres of their neighbours, so distant shores would z-fight.
- **Fix.** `createRenderer()` passes `reversedDepthBuffer: true`, an option of three r187's `Renderer` (`node_modules/three/src/renderers/common/Renderer.js`). three then renders depth as `depth32float` (`WebGPUUtils.getCurrentDepthStencilFormat`), flips the depth compare and polygon offset (`WebGPUPipelineUtils`) and makes pass depth textures `FloatType` (`PassNode.setup`). Steps at 300 m fall under 0.1 mm.
- **What r187's code says about enabling it** (read, not yet run):
  - *Soft particles* (`src/battle/fx/quads.ts`) read depth only through `viewportLinearDepth` and `linearDepth()`, and r187's `perspectiveDepthToViewZ` handles reversed depth. The copy does not. `viewportDepthTexture()` copies into a shared `DepthTexture` that stays `UnsignedIntType` (`depth24plus`), and `WebGPUBackend.copyFramebufferToTexture` refuses a copy whose formats differ from the `depth32float` pass depth. So `quads.ts` passes its own `new DepthTexture(1, 1, FloatType)` (§14).
  - *Ink* (`toonOutlinePass`) reads no depth. It pushes hulls out by a 4D-normalised clip-space delta, though, and reversed depth scales that delta's z part by n / (f − n) instead of about 1. Line widths can change where a hull's normal faces the camera.
  - *Shadows:* `ShadowNode`, `ShadowFilterNode` and `LightShadow` already branch on the flag.
  - *Gate:* screenshot pairs at 1536 × 864 (a field fight, a route, a town), with ink and soft-particle edges within 1 px of today's and no copy error in the console.
- **Fallback.** On WebGL 2 without `EXT_clip_control`, three warns and keeps standard depth: `WebGLBackend` sets `renderer.reversedDepthBuffer` back to false. If a check above fails, the flag stays off too. The camera director (06 §6.1) reads the flag after init. When it is false, the explore rig runs at near 0.3 m, which gives 1.8 cm steps at 300 m. 06's boom cast radius then rises from 0.25 to 0.5 m, because the near plane's corners lie 0.44-0.47 m from the eye at FOV 55-62° and 16:9. Far water (above) applies either way.

**Fights**
- Deep cells are mask 1, which fliers may cross (03's `advb.ts`).
- `cutBox` packs the shallow cells in its window into at most 12 `puddle` circles, largest inscribed circle first, over a chamfer distance transform. This takes under 1 ms.

## 7. Foliage and props

### 7.1 Blocks and classes

02's block instancer, `src/adventure/world/props.ts`, builds one `InstancedMesh` per part per type for each 128 m block, through `instanceProps()`.

| Class | Drawn to | Shadows | Examples |
|---|---|---|---|
| detail | 60 m | No | Pebbles, flowers, mushrooms |
| near | 160 m | Yes | Bushes, fences, buildings, rocks |
| far | Fog end + 10 m | Yes (the shadow box culls them) | Trees, landmarks |

Beyond 160 m, trees move into one batch per zone quadrant, as in `grove.ts`. Past 220 m they are thinned to 50 % by an instance hash. Blocks wholly past the fog are hidden.

### 7.2 Budget (a typical route view)

| Item | Draw calls |
|---|---|
| Terrain tiles (one material) | ≤ 40 |
| Water, sky, skylines, landmark proxies | ≤ 24 |
| Prop blocks within 160 m (≈ 6 in view × 18 parts) | ≤ 110 |
| Far tree batches | ≤ 36 |
| Cover ring, tall-grass chunks, pools | ≤ 26 |
| Halos, light pools, particles | ≤ 5 |
| People and Pokemon (≤ 25 bodies) | ≤ 90 |
| **Total** | **≤ 331** (cap: 350) |

Triangles: at most 2.5 M in the main pass and 0.6 M in the shadow pass, both counted by the editor's perf overlay. A view over budget thins far trees first, then merges static pieces per block with `merged()` from `instancing.ts`.

### 7.3 Ground cover and tall grass

**Ground cover.** 03's `BiomeDef` gains a `cover` table:

```ts
cover: Record<material, { types: [string, number][]; perM2: number; scale: [number, number] }>
```

For example, grass gets 0.6 plants per m² of `Grass_Wispy_1-2`, `Clover_1-2` and `Flower_Single_1-2`. Nothing is stored; `detail.ts` **new** builds cover at runtime:
- It keeps 16 m chunks within 30 m of the focus.
- Each chunk places spots on a jittered grid seeded by `rng(zoneSeed ^ chunkHash)`.
- A spot is kept where:
  - the material matches;
  - the cell has none of `wall`, `water`, `tall` or `interior`;
  - the slope is under 35°.
- Each type has one ring `InstancedMesh` of 4,096 instances, filled 2 chunks per frame at most.

**Tall grass**
- Circles within 40 m build with `kit.tallGrass()`, one call per 32 m chunk holding the circle's centre.
- Spacing is 0.4 m (arenas keep 0.32).
- Burnt grass (02 §6.2) hides its circle for 120 s.

**Wind.** `withWind()` for each instance and `swayNode()` on the material; `setPushers()` is fed the 4 movers nearest the camera (02 §7).

### 7.4 Fades

- **`ifade` attribute.** `ifade` **new** is a per-instance value (1 = solid). It is read by a dither `maskNode` in the style of `lens.ts`.
- **Rooms.** The roof and camera-side walls of the room you stand in fade out in 0.2 s (02 §5.3). They are picked from the `inst` ranges of its `rooms` entry (§2.3); its `fade` can add named parts.
- **Crowns.** Tree crowns between the camera and the avatar fade, as `solids()` does in arenas.
- **Lens.** `LENS` runs in the overworld too (`on` = 1, focused on the avatar). Kit materials get their masks when the kit loads.

## 8. Collision and walkability

### 8.1 Flag derivation, in bake order

1. Cliff cells are found from the corner heights and not stored.
2. Water bodies set `water` and `deep`.
3. Kit boxes set `wall` (fences) or `wall | shot` (shells and rock walls).
4. Buildings set their pads, shells, doors and interiors.
5. Void tiles and cells outside the authored outline get `wall | shot`.
6. `tall` circles are rasterised; `nospawn` regions are applied; windows with more than 12 m of relief get `nospawn` (03 §8 rule 3).
7. `walk` goes on every cell that is not `wall`, not `deep` and not a cliff.

### 8.2 Colliders

Circles (trunks, boulders, posts, lamps) are not cells. A block's build hashes every instance whose type has `collider.circle`, scaled. Instances within 2 m of a seam are hashed for the neighbour as well. The avatar (r 0.35 m) collides with cells and circles. `cutBox` turns the circles inside its box into `rock` obstacles with `hp: Infinity, world: true` (02 §6.1).

### 8.3 What cutBox reads

`WorldQuery.window(x0, z0, 121, 89)` returns the corner heights and the cell bytes. They map onto the fight box as follows:

| Source | Fight box |
|---|---|
| `deep`, or `wall` without `shot` | Mask 1 |
| `wall` + `shot`, or `interior` (no fights indoors) | Mask 2 |
| `grass` circles; collider circles; shallow water | `grass`; `rock`; `puddle` (§6) |
| Coarse tiles | Heights upsampled from 2 m; mask 2 |

### 8.4 Checks (`tools/adv-check.mjs`, world pass)

The check runs 03 §8's twelve rules, plus these:
- Seams match to 1 cm.
- Every door has its pair and a walkable `out`.
- Zones that overlap in x/z are joined only by doors.
- Every type resolves to a kit, and every kit's license is on the whitelist.
- `lg` types are only trees, rocks, fences, flowers, grass, signs or lamps.
- Markers and anchors sit on `walk` cells; every room is reachable from its door.
- `zone.json` matches §2.3's `ZoneDefV1`: no key outside it, every anchor-form spot names an anchor, and every `interior` cell's room byte has a `rooms` entry whose `box` holds it.
- Zone ids and other names follow §12.
- §13's byte caps hold.

`--fights <zone>` cuts boxes at 50 random walkable points and runs `terrain-check.mjs`'s CPU-vs-CPU loop on them, with a node `ADVB` built from 02's `advb.ts`.

**GPU, by hand** (node has no GPU). At three saved poses per slice zone (route, town, cave), on the high tier at 2.07 Mpx, `?perf=flat-terrain` must lower the GPU p95 by at most 1.2 ms: 23 §3.2's terrain line. `terrain-mat.ts` honours the switch (`perfSwitch('flat-terrain')` in `src/engine/perf.ts`) by building its one shared material as a flat colour, as `Battle3D.perfSwitches()` does to arena floors. The pass is rerun before any change to §5.3, `palette.png` or the detail array merges.

## 9. Seams, doors and interiors

```ts
interface Link {                                           // source
  id: string; kind: 'seam' | 'door';
  seg?: [x0: number, z0: number, x1: number, z1: number];  // seam, on the zone edge
  door?: { at: Pt; yaw: number; w: number; fx: 'black' | 'dark' };
  to: { zone: string; link: string }; gate?: Gate[]; oneWay?: true; preload?: number;
}
interface DoorDef { id: string; at: Pt; yaw: number; w: number; fx: 'black' | 'dark'; to: { zone: string; door: string }; out: [x: number, z: number, yaw: number]; preload: number; gate?: Gate[] }   // runtime: yaws in radians (§2.1)
```

| Kind | Where | Behaviour | Preload |
|---|---|---|---|
| Seam | Outdoor edges; zones that never overlap | Walk across. Both zones are drawn, and the zone tracker switches on the segment | 120 m (02) |
| `black` door | Gyms and League courts (05) | 0.25 s to black. Avatar and follower move to `out`, the follower 1.5 m behind. The camera turns to the door's yaw. Then 0.35 s back in, within P2's 0.6 s | 16 m (05) |
| `dark` door | Cave mouths; stairs between stacked floors (D01, D03, D05) | 0.4 s darken and lighten, with 03's light blend. `out` continues the floor, so the avatar moves at most 1 m | 40 m |
| In place | Houses, Centres, Marts (02 §5.3) | No link. `interior` cells fade the room's roof and near walls (0.2 s), blend the interior light (0.4 s), and hand the camera to 06 §6.3's room rig through the room's `rooms` entry: 6 m at pitch 0.9 by default, superseding 02 §5.2's 4 m | — |

- **Exclusive zones.** A zone behind a door hides every resident zone whose box overlaps it in x/z, and it stays hidden itself while you are outside. That is how D01 lies under R02 and a 128 m gym hall stands inside a town, with neither drawn through the other.
- **Coordinates.** An exclusive zone keeps its building's x/z. Saves, the minimap and region coordinates stay meaningful; there is no hidden interior layer.
- **Gates.** A closed gate is a mask-2 strip with a prompt (03 §7). A gated door stays shut. Prompts use `zaPrompts` from VISUAL-PLAN.
- **Triggering.** A door fires when the avatar enters its w × 1 m box moving inward (velocity · facing > 0.3). If the target zone isn't ready, the avatar waits up to 3 s with a spinner, then steps back.

## 10. Lighting and day-night

### 10.1 Rig

**Setup.** Loading calls each of these once, through `kitHost()` (§14):
- `kit.lights()`, on a host with half-sizes 30 × 26 m. That gives a ±40 m shadow box with a 2048 map, so 3.9 cm texels.
- `kit.skyDome()`; the dome moves to the camera every frame.
- `kit.fog()`.

From then on, only uniforms change (02 §5.4).

**Shadows.** Each frame `followShadow()` **new** places the sun 80 m from the focus along the light direction. It snaps the focus to whole shadow texels in light space, so shadows don't shimmer.

### 10.2 Presets and day curve

```ts
interface LightPreset {          // per biome (03 §5.1's noon values), plus 'interior' and 'cave'
  sky: string; ground: string; hemi: number; sun: string; sunI: number; dir: [number, number, number]; ambient: number;
  fog: [color: string, near: number, far: number]; skyTop: string; skyHorizon: string;
}
interface DayKey { h: number; el: number; az: number; sunK: number; sunTint: string; hemiK: number; fogTint: string; fogK: number; night: number }
```

`light.ts` (02's `world/light`) computes the light at 10 Hz and eases it every frame.

| | |
|---|---|
| Inputs | The preset (blended over 50 m at biome seams), the day curve, the weather, the indoor blend |
| Outputs | Sun colour, intensity and direction; hemisphere and ambient; `scene.fog` colour, near and far; `scene.background`; the sky uniforms; `NIGHT` |

| Hour | 0 | 5 | 6.5 | 9 | 12 | 16 | 18.5 | 20 | 22 |
|---|---|---|---|---|---|---|---|---|---|
| Elevation (°) | 35 (moon) | 8 (moon) | 4 | 30 | 58 | 38 | 6 | 12 (moon) | 30 (moon) |
| sunK | 0.18 | 0.2 | 0.55 | 0.9 | 1 | 0.95 | 0.6 | 0.18 | 0.18 |
| night | 1 | 0.9 | 0.3 | 0 | 0 | 0 | 0.4 | 0.9 | 1 |

At night the directional light becomes the moon (#9fb4ff), still shadowed, so no light is ever added or removed. `night` is at least 0.9 from 20:00 to 05:00, close to the 2D rule (`ADVW.night()`: 20:00-06:00).

### 10.3 Night hooks

- **Emissives.** Kit materials tagged `night: 'window'` or `'lamp'` get `emissiveNode × NIGHT` once, in `loadAssets()`'s `tune` callback, the way `plaza.ts` lights its windows.
- **Lamps.** Each lamp adds an instanced halo sprite (`plaza.ts`) and an instanced additive ground pool of 4 m radius. Both scale with `NIGHT`.
- **No point lights.**

### 10.4 Weather, interiors, skylines

**Weather** (02 and 03 own the state):

| Weather | Effect |
|---|---|
| Rain, storm | Sun × 0.45, fog far × 0.6; wetness rises to 1 over 20 s; `kit.particles()` rain follows the camera |
| Storm | Also sets `WIND.strength` to 2.2 |
| Fog | Fog far × 0.4 |
| Snow | Snowfall particles; `WIND.strength` 0.6 |
| Sandstorm | Canyon-haze fog, far × 0.35 |

**Interiors and caves.** The `interior` and `cave` presets (03 §5.1) blend in over 0.4 s. Indoors, fog far is 1e4 (02 §5.4). An exclusive zone's dome takes `skyTop` and drops the skyline.

**Skylines** (03 §2) are computed on the CPU, so CI can bake them:
1. Stand at each path segment's midpoint, at an eye height of 1.6 m.
2. For each of 2,048 azimuth columns, march `far.bin` from 600 m to 3 km in 25 m steps. Keep the highest elevation angle and its distance.
3. Rasterise rows from −2° to +14° into a PNG: coverage in R, distance / 1 km in G, and a mask of town lamps in B.

## 11. LOD and streaming hooks

```ts
interface ZoneRes {                     // src/adventure/world/zone.ts (02)
  def: ZoneDefV1; state: 'meta' | 'grid' | 'walkable' | 'dressed' | 'warm'; exclusive: boolean;
  query: WorldQuery; tiles: Map<string, TileView>; blocks: Map<number, BlockView>;
  setVisible(v: boolean, fade?: number): void; dispose(): void;
}
interface WorldQuery {
  heightAt(x: number, z: number): number; cellAt(x: number, z: number): number;   // flags | mat << 8 | area << 16
  window(x0: number, z0: number, nx: number, ny: number): { h: Float32Array; cells: Uint32Array };
  colliders(x: number, z: number, r: number, out: Circle[]): number;
  ray(a: Vec3, b: Vec3): number;        // trainer sight, camera: heights, shot cells, circles
  circles(kind: 'grass' | 'pool', x0: number, z0: number, x1: number, z1: number): Circle[];
  waterY(x: number, z: number): number | null;   // the surface over (x, z): a body's level, or a river's spline level; 06's boom test
  spot(key: string): [x: number, z: number, yaw?: number];  // a spawns entry with the anchor form resolved; no yaw = keep facing
}
```

| Stage | Contents | Lane (02) |
|---|---|---|
| meta | `zone.json`, kit manifests | critical / near |
| grid | `grid.bin.gz` decoded in the worker | critical / near |
| walkable | LOD0 tiles within 96 m of the player; blocks and colliders within 128 m | critical |
| dressed | Every tile at its LOD, every block, water, tall grass, the cover ring | near |
| warm | 02 §5.4's warm-up for new kit materials. The terrain and water materials compile once per session | near |

- **Loading** ends when the player's zone is `walkable` and `warm`.
- **Per frame,** at most 2 tile uploads, 1 block build (about 2 ms) and 2 cover chunks. Preload distances double above 8 m/s (02 §10).
- **`dispose()`** frees what `kit.ts done()` frees (geometry, materials, and textures inside TSL graphs) and returns atlas slots.
- **Beyond the resident zones,** 03's far layer, skylines and landmark proxies take over.

## 12. Naming conventions

| Thing | Rule | Examples |
|---|---|---|
| Zone id | `^[a-z]\d{2}[a-z0-9]{0,7}$` (03, 05); 7 trailing characters fit 03 §4.3's `d05foundry` and `d05gallery` | `t01`, `r04a`, `d03f1`, `d05foundry`, `g04` |
| Files | `content/adventure/zones/<zone>.zone.json`; `public/adventure/zones/<zone>/` | `r02.zone.json` |
| Kit | `[a-z][a-z0-9-]*`; stored as `public/adventure/kits/<kit>.glb` with a `.json` | `lg`, `farm`, `t01` |
| Prop type | `<kit>:<node name>` | `nature:Pine_3`, `lg:tree_c` |
| Marker, spawn, shot, anchor | Zone-local and dotted; `<zone>.<name>` from outside. Reserved spawn keys: `default`, `entry`, `heal`, `shelter.*` (§2.3) | `ring.e` → `r02.ring.e` |
| Seam, door | `<zone>><zone>`; `door.<building>` | `r01>t01`, `door.barn` |
| Building, room, area | `bld.<name>`; rooms 1-255 per zone; `<zone>.<name>` | `bld.mill`, `r01.reeds` |
| Material | Numeric (03 §5.2); names in `src/data/adventure/materials.json` **new** | `3` = dirt path |

No id, alias or file name may contain a mainline place or character name (04 §7).

## 13. File-size budget

**Caps:**

| Item | Cap | Typical |
|---|---|---|
| `grid.bin.gz` | 1.8 MB (03 §8) | About 14 KB per fine tile, 1.2 KB per coarse tile |
| `props.bin.gz` | 0.4 MB | 12 B per instance before gzip |
| `zone.json` | 150 KB raw | 30-110 KB; 08's `spawnPts` alone is about 48 KB of base64 in a 0.3 km² zone (≈ 15 KB gzipped) |
| `map.png` | 120 KB | 1 px per m in towns, per 2 m elsewhere |
| **All of one zone's files** | **2.4 MB** | |
| A zone's files plus the kits it uses first | 6 MB (01 §6.6) | |
| One kit | 3 MB; 1.5 MB for unique-building kits | |
| Resident GPU memory per zone | 60 MB (02 §5.3) | About 0.7 MB per LOD0 tile, 44 KB per LOD1 tile, 64 B per instance |

**Slice zones** (estimates, to be measured on `r01` first):

| Zone | Tiles (fine) | Grid | Props | All files |
|---|---|---|---|---|
| `t01` 256 × 192 m | 12 (12) | 0.17 | 0.05 | 0.3 MB |
| `r01` 384 × 576 m | 54 (32) | 0.47 | 0.18 | 0.8 MB |
| `r02` 704 × 512 m | 88 (44) | 0.67 | 0.25 | 1.0 MB |
| `d01a` / `d01b` | 12 / 16 | 0.16 / 0.20 | 0.03 / 0.04 | 0.25 / 0.3 MB |
| `g01` 128 × 128 m | 4 (4) | 0.06 | 0.02 | 0.1 MB |

**Against 03 §10** (MB):

| Line | Slice: 03 | Slice: here | v1: 03 | v1: here |
|---|---|---|---|---|
| Zone grids | 2.8 | 1.7 | 33 | 18 |
| Props, `zone.json`, maps | (in scenes) | 1.0 | (in scenes) | 9 |
| Zone scenes → unique kits | 3 | 2.9 | 22 | 12 |
| New packs + `lg` | 7 | 8.5 | 16 | 17.5 |
| **World total** | **12.8** | **14.1** | **71** | **56.5** |

## 14. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/world/assets.ts` | `instanceMatrices(prop, mats, o)` gains `o.cull`: compute the bounding sphere and set `frustumCulled = true`. Today it sets `false`, so 02 §10's per-block culling would never happen. Arenas keep the default |
| `src/world/props.ts` | `instanceProps(…, o?)` gains `o.fade`, which adds `ifade` and its mask, and `Placement.dy`. Export `isFoliage`. Add the `proc` builders: deck, halo, and 04's `claimStake` and `claimBoard` |
| `src/world/lens.ts` | Add `fadeMask(m)`: `LENS_KEEP` combined with `1 − ifade` through the same dither. Add the new masks to `MASKS`, so the outline pass inks them |
| `src/battle/arenas/kit.ts` | `tallGrass(w, o)` gains `o.spacing` (default 0.32) and `o.seed` (default 17); nothing else changes. The overworld calls `lights`, `fog`, `skyDome`, `pools`, `particles` and `tallGrass` through `kitHost(scene, root, heightAt, half)` **new**, in `src/adventure/world/kit-host.ts`. It returns a `World`-shaped object. `half` is 30 × 26 for `lights()` and 1e6 elsewhere, so `lift()` returns the ground. Its `tick` list never runs, so `tallGrass`'s battle-only `setPushers` tick stays idle |
| `src/engine/renderer.ts` | `createRenderer()` passes `reversedDepthBuffer: true` to `WebGPURenderer` (§6). One renderer serves every mode, so battle renders with reversed depth too and passes the same screenshot gate |
| `src/battle/fx/quads.ts` | The soft-particle `gap` reads `linearDepth(viewportDepthTexture(screenUV, null, depthF))`, with `depthF = new DepthTexture(1, 1, FloatType)`, instead of `viewportLinearDepth`, so the depth copy matches a `depth32float` pass (§6) |
| `tools/lib/terrain-shapes.mjs` **new** | `shelf`, `dune` and `terrainOf`, moved out of `make-arena.mjs` (03 asks for this), plus `tiers` and §2.2's shapes. Pure JS, for `make-arena.mjs`, `terrain.mjs` and the bake. `terrain.mjs` itself pulls in gltf-transform through `mapgeo.mjs`, so the browser can't import it |
| `tools/terrain-check.mjs` | Also read `src/data/arenas-dev.json` |
| `src/lab.ts`; `vite.config.ts` | Add the `?zone=` mode behind `import.meta.env.DEV`. Add a `/__adv` middleware (GET; POST with a base hash; bake; `adv:data`) and a watcher on `content/adventure/**` |
| `tsconfig.json` | Set `allowImportingTsExtensions: true`. Modules that Node runs (the bake, and 02's node-run modules) import with `.ts` extensions and use only erasable syntax, as type stripping requires |
| `.github/workflows/pages.yml`, `package.json` | Add the bake-and-check step; add `adv:bake` and `adv:check` scripts |
| `.gitignore` | Ignore `public/adventure/zones/` and `public/adventure/region/`. Whitelist `tools/adv-bake.mjs` and `tools/adv-check.mjs` |
| 02 §2, §9, §10 | Zone folder contents (no `scene.glb`); 02 §9's `ZoneDef` becomes §2.3's `ZoneDefV1`, the one zone schema; PA3G as in §2.4; LOD 2 at 256 m |
| 03 §7, §9, §10 | Add `BiomeDef.cover`. Bake inputs are as in §1, and skylines come from a CPU scan. `ZoneDef.heal` is the `spawns.heal` key. Budget lines as in §13 |
| 04 §6 | `flagProps` bake to `conds`, except the actor-attached ones (13 §6.4); `blocks` stay runtime; `shots` take 13's `ShotDef` |
| 05 §1.1, §2.2 | `g01` gets a 128 × 128 m box. Gym entrances are `black` doors into exclusive zones |
| 06 §5, §6.1, §6.3, §8 | `objects` folds into 14's `uses`. `rooms` are §2.3's `ZoneRoom`: 06's `RoomCam` with the room byte as `id`, plus `bld` and `inst`. `waters` folds into `water` (`level` is its `y`; rivers through `WorldQuery.waterY`). `shots` are 13's `ShotDef`. Where three keeps standard depth, the explore rig takes near 0.3 m and a 0.5 m boom cast (§6) |
| 13 §6.4, §9 | `marks` fold into `spawns`, whose values may be `[anchor, dx, dz, yaw]`. §9's staging is authored as `spawn` markers with `rel` and yaw in degrees, and bakes to radians |
| 14 §4.1 | `uses`, the only interactable list, gains 06's `check` and `open` verbs and its `top` |
| 08, 12, 15-21 | Their zone fields stand as written and are listed in §2.3. 12's `Path.lane` and marker data are in §2.2 |
| 23 §3.2 | §5.3 meets its shader rule; `?perf=flat-terrain` covers the overworld terrain (§8.4) |

## 15. Edge cases

- **Seams.** A neighbour that changes re-bakes both sides: the editor bakes every zone on a seam it touches, and CI bakes everything. A prop near a seam belongs to its root's zone; its collider is hashed into both zones.
- **Coarse tiles in a box.** A box over a coarse tile reads upsampled heights, all mask 2.
- **Bridges.** Deck cells are walkable at deck height. The river cells beside them are cliffs down into `deep`, so `ADVB.clamp` keeps fighters on the deck.
- **Conditional colliders.** When a claim stake's `cond` flips, its block's collider hash is rebuilt on the next tick.
- **Saves.** A save inside an in-place room stays valid; the room fade is recomputed on load. In an exclusive zone, `pos.zone` names that zone, and the exterior preloads only near the door.
- **Concurrent edits.** Two editors on one zone: the second save gets a 409.
- **Stale local bakes.** A local bake can differ from CI's: CI pins Node 22, and `bake.src` and `bake.tool` let `adv-check` flag stale local output.
- **Unknown types** are skipped with one `console.error`; the check fails long before that can ship.
- **Ground cover** stays off decks, interiors and slopes over 35°. A host that gzips on its own is handled by the byte sniff (§2.4).
- **Moved anchors.** Anchor-form spots, anchored shots and dens move with their anchor. A spot whose anchor no longer exists fails the check (§8.4).
- **No reversed depth** (WebGL 2 without `EXT_clip_control`): standard depth, with the explore rig at near 0.3 m and the 0.5 m boom cast (§6). Far water still drops its shallow quads.
- **Rivers under the camera.** `WorldQuery.waterY()` reads a river's level from its nearest spline point, so 06's boom test follows a falling river instead of one flat `y`.

## Assumptions

1. three r187:
   - reads `scene.fog`'s values by reference, so changing them needs no recompile;
   - samples R8 textures with NearestFilter;
   - supports `DataArrayTexture` in TSL;
   - accepts an `attribute()` inside a `maskNode`;
   - indexes a `uniformArray` of `vec4` by a per-pixel id (`MAT`, `BIOME`) without a texture tap;
   - behaves with `reversedDepthBuffer` as its source reads (§6). Nothing in this project has run with it yet.
2. GitHub Pages serves `.gz` files as raw bytes.
3. Node 22 in CI runs the TS bake with `--experimental-strip-types`, and Vite 8 still has `ssrLoadModule` or an equivalent.
4. The compression figures (about 14 KB per fine tile, 2.2 MB per km² of grid) are estimates. `r01` is baked first to measure them.
5. `lg.glb` comes to about 1.5 MB with 512 px textures. Today each of the five LGPE trees is 0.8-1.5 MB.
6. Walk mode uses a capsule until the customiser avatar and 02's explore controller exist.
7. Module sizes of the new CC0 packs are unverified, because nothing was downloaded. Each kit's `unit` is set after inspection.
8. 03's zone boxes and biomes, 04's flags and 05's gym zones stand as written.
9. 23's `NOISE` holds one octave per channel, coarse in R to fine in A. If its layout differs, §5.3 takes the jitter and `n` from whichever channels have those scales; the tap count does not change.
10. §2.3 lists the zone fields of sections 03-06, 08 and 12-21 as drafted on 2026-12-24. When one of them changes a field, it changes §2.3.

## Open questions

1. Should the bake run in CI with outputs kept out of Git (this section), or should baked files be committed?
2. Is a top-level `content/` folder acceptable for zone and kit sources?
3. May the CC-BY items already shipped (`city:fountain`, `city:parasol`, `arena:beach_umbrella`, `arena:lounger`) appear in zones? Should `camp.glb` give way to a CC0 camp set?
4. Are coarse 2 m tiles, from 12 m past walkable ground, good enough for backdrop slopes?
5. Ground cover is generated from the material, so it can't be placed by hand. Is that acceptable?
6. Is it acceptable that gyms are "bigger on the inside", with a 128 m hall behind a town door?
7. Should `lab.html` stay in the deploy? It ships today; the editor code would not.
8. Should the moon cast shadows, or should shadows fade out between 21:00 and 05:00?
9. For far forests: tree impostors after v1, or hash thinning and fog?
10. Reversed depth changes battle rendering too, because there is one renderer. Ship it in both modes after the screenshot gate (this section), or keep standard depth everywhere and run the overworld at near 0.3 m?
11. Tall-grass cells now show grass `mid` ground at every distance (palette row 63), not only beyond 40 m, so no bare ground shows between near blades. Is that acceptable?
