# Adventure mode, section 17: Field abilities, gates and puzzles

Section 17 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers traversal abilities (unlocks and gates), the controller modes and presentation behind them, dungeon puzzles and fast travel. "01" to "28" cite those sections; short ids (T02, D04) are 03's `MapDef` ids; **new** marks names that do not exist yet. Numbers live in `src/adventure/tune.ts` under `FIELD` (§7).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| F1 | No HMs | Abilities are NPC-taught avatar skills (`save.skills`) or key items (`save.bag`). Only mounts (ride, fly, surf carrier) read the lead's species; surf falls back to a raft | 01 P5 bans party slots spent on field moves; the 2D rule (`../COMMS/PokeArena/docs/TRAVEL.md`) rides the lead |
| F2 | Ids | 03's `Skill` ids are canonical; `tools/import-adv.mjs` patches the 2D ids to them | `ADVP.teach(sv, id)` looks ids up in `ADVP.SKILLS` (`fishing`, `rough`, `boulder`…): unpatched, `teach climb` does nothing |
| F3 | Climbing | An avatar skill: hoisting up marked faces 1 m at a time. 2D Bouldering Riding becomes a mount perk (mantle 1.5 m) | Answers 03 Q7: main-path gates (D06b, D10b) cannot depend on the lead's species |
| F4 | New v1 items | **Wick Lantern** (`k_lamp`) for dark workings, **Gale Kite** (`k_kite`) for gliding | The light and glide verbs, sourced from 04's cast and 05's G02 |
| F5 | Tiers | v1: bike, surf, fish, climb, shears, pick, lantern, kite. Post-game: ride.*, fly (01 §6.4, 03 §3.3) | Seat data and flight streaming are the costly parts |
| F6 | Feel | Ride and fly use the 2D timing meter (`ADVMT.meter`: period 1.05 s, window ±0.2 s, perfect ±0.07 s), ported to TS | The owner's agreed feel: "not walking faster" |
| F7 | Fast travel | v1: bike lanes on every outdoor main path (§6.1, 03 §8 rule 14 **new**), kite shortcuts, map pins, and 16 §7's Centre-to-Centre travel from `gate.g1` (`UI.TRAVEL = 'centres'`, §6.2). Travel leaves only from a heal point and lands only at heal points already reached, so every route is still walked once. Post-game: Fly is the free-flight upgrade, not a warp (§6.3) | Gyms come in any order and the beats are spread out (D03 on the north shore, D05 in the north, D06 in the east, D10 in the north-east, B3.4 back at T01), so crossings run 3-5 km: 7 min 22 s at best by bike (§6.1). 01 P5 forbids backtracking with nothing new. This is 16 U8's recommended answer to 01 Q4; if the owner keeps TRAVEL.md's "nothing teleports", `UI.TRAVEL = 'off'` and the lanes carry travel alone |
| F8 | World edits | Ability and puzzle changes are grid layers: runtime `blocks` (04), height patches, water levels | `cutBox` and the reachability fill read the same layers, so fights and checks see them for free |
| F9 | Darkness | A term in the post chain of `renderer.ts` `view()`, driven by uniforms | 02 §5.4: no lights added and no fog swapped, so nothing recompiles |
| F10 | Puzzles | Data (`ZoneDef.puzzles`) run by one TS system. Results are flags; part states reset when the zone unloads | 14 E3; a reset always exists, so nothing soft-locks |
| F11 | Fights | None while surfing deep water, gliding, climbing or flying; bike and ride dismount on engage, a ridden lead fighting as the partner | 03 §12, 09 §2.1; P1 untouched |
| F12 | Clearing | Cut brambles and broken rocks stay cleared (flags) | 10-minute sessions (P5) |
| F13 | Timing | Every timed press reads `adv.prefs.timing` (28 §2): the meter, lessons and the fishing bite. Easy widens their windows; Steady drops the timing (lessons pass on any 3 presses, bites hook themselves); after 3 failed tries a teacher talks you through for the same fee (§2, §4.2) | Climb is on the main path (D06b, D10b) and fishing feeds SQ02 and SQ25 (26), so no gate or quest may hang on a timed press (28 §13) |

## 1. What it plugs into

- **Designs:**
  - 06: `MoveMode`, `BodyMode`, the 2.5D solver (`sdfWall`, `sdfDeep`, prop circles), `zaWorldPrompt`, `AvatarAnimator`.
  - 07: grid flags, materials 22-24, `WaterBody`, `conds`, runtime `blocks`, `WorldQuery`, `far.bin`.
  - 03 §3.3-3.4 and its `Gate` type; 04's claims C03 and C05 and beat B2.3.
  - 05's hazard kinds; 14's `teach`, `uses` triggers and `skill.<id>`.
  - 16 §7's Centre travel (`UI.TRAVEL`); 25 §4.3's walk pass; 28's `adv.prefs.timing` (§2, §4.3); 04 §4.5's TIP chain.
- **Code:**
  - `public/sim/battle.js`: `TUNE.TERRAIN` (line 53), `grounded()` (line 145).
  - `src/engine/renderer.ts`: `view()`.
  - `src/battle/arenas/kit.ts`: `solids()`, `particles()`.
  - `src/battle/particles.ts`: `Particles`.
  - `src/world/wind.ts`: `WIND`.
  - `src/battle/mon.ts`: gait and the dodge-jump pose.
  - `src/engine/models.ts`: `Model.flying`.
- **2D:** `ADVP.RIDE / RIDERS / rideSpeed / rides / flies / mountNo / lesson / LESSON / FEE / LENT` (`../COMMS/PokeArena/src/adv-party.js`), `ADVMT` (`../COMMS/PokeArena/src/adv-mount.js`) and the fishing loop `fish()` / `fishStep()` (`../COMMS/PokeArena/src/adv-scene.js` L468-491).

## 2. Abilities at a glance

| Ability | Id (stored in) | Tier | Primary source | Second source | Earliest · path step | Input | Gates |
|---|---|---|---|---|---|---|---|
| Bike | `bike` (bag) | v1 | Any Mart, 4,000 (`ADVP.PRICE`, `STOCK[0]`) | — | 0 · 0 | Tap F / X | Speed only |
| Surf | `surf` (skills) | v1 | T04 Harbour School: 800 (`FEE.surf`) and an easy lesson | R03 ferryman: 6,000 (`FEE.coachPay`), or 500 and a hard lesson (`FEE.coachHard`) | 1 · 1 | E at a shore | `deep` cells |
| Fish | `fish` | v1 | T04 (free after C04) | T01 mill-pond angler | 0 · 3 | E at a spot | Fishing tables |
| Climb | `climb` | v1 | T05 Climbing School (Gethin): 1,500 (`FEE.class`) and an easy lesson | R12 ledge climber, badges ≥ 2 | 2 · 4 | E at a face | Material 24 |
| Brush Shears | `k_shears` | v1 | Claim C03 (14 §6) | — | 1 · 2 | E, hold 0.4 s | Material 22 |
| Quarry Pick | `k_pick` | v1 | Claim C05 | — | 1 · 4 | E, hold 0.6 s | Material 23 |
| Wick Lantern **new** | `k_lamp` | v1 | T02 night-market stall (18:00-02:00), 1,500, from `gate.g1` | Nell, with the Wick Badge (1,500 back if bought) | 1 · 1 | Automatic | Dark thresholds |
| Gale Kite **new** | `k_kite` | v1 | B2.3: Odile's survey kite, confiscated and issued by Tamsin | R12 Needle Arch: Wystan's 6-ring course in ≤ 60 s, badges ≥ 3 | 2 · 2 | Hold Space in the air | Glide pockets |
| Ride | `ride.rough`, `ride.canter` | post | T01 paddock (lent Tauros) | T02 stables (lent Rapidash) | `champ` | Tap F with a rideable lead | Speed; jump clefts |
| | `ride.snow` / `ride.dune` | post | T07 / T08 | D10 camp / R12 | `champ` | | Materials 25 / 26 **new** |
| Fly | `fly` | post | L01 after the Champion (05 §3.4) | I01 bird keeper | `champ` | Hold F 0.4 s | Free flight |

**Teachers** run 14's `svc.teach` with an `ADVP.lesson` overlay (a marker sweeping a bar, stopped inside a zone): easy is 3 hits in a 0.3 zone at sweep speed 0.8, hard 6 in 0.14 at 1.3 (`ADVP.LESSON`); 3 misses end a try, retries are free, and the fee is taken only on a pass. The overlay reads `adv.prefs.timing` (§4.2): Easy widens the zones × 1.6 (0.48 and 0.22), and Steady passes on any 3 presses, so no lesson needs timing. After 3 failed tries at one skill (`lesson.<skill>`, kept in the save), the teacher offers to talk you through it: the `ask` gains "Talk me through it", a pass at the same fee. Ride lessons lend a Grade A mount (`ADVP.LENT` patched to `tauros` / `rapidash`).

**The main path needs only climb** (D06b at 7 badges, D10b at 8; 04 gains a dispatch, §8), and never a sprint or a timed press (§5.2, F13). Lantern, kite, shears and pick open optional ground.

## 3. Gates

### 3.1 Gate kinds

| Kind | Cells (07) | Blocker drawn | Cleared by | Persists as |
|---|---|---|---|---|
| Bramble | Material 22, `wall` (fight mask 1) | `proc:bramble`: `Bush_1` × 1.4, darkened, 12 thorn cards | Cut | `cut.<zone>.<id>` |
| Cracked rock | Material 23, `wall + shot` (mask 2) | `lg:boulder` alias with a crack decal | Break | `smash.<zone>.<id>` |
| Climb face | Material 24 on cliff cells rising 1.5-6 m | Painted handholds (07 splat) | Climb (stays a cliff) | — |
| Deep water | `deep` | Water | Surf | — |
| Dark threshold | `blocks` strip `when: '!bag.k_lamp'` at a `darks` edge with k ≥ 0.9 | Rope barrier, Delvers' "Unlit workings" sign | Owning the lantern | — |
| Glide pocket | None: air only | Visible from its launch | Kite | — |
| Deep snow, dune | Material 25 / 26 **new**: on foot × 0.45, no bike, ride × 0.6 without the skill (2D `ADVP.ground`) | Ground | Ride skill | — |

Every gate keeps 03 rule 11 (a visible blocker plus a sign or NPC). Without the need, `zaWorldPrompt` shows it as the verb ("Needs Brush Shears"), with no glyph. The item only enables the prompt; the cell stays a wall until cleared (clarifying 06 §3.1).

### 3.2 What each ability opens

| Ability | Places (03 ids) |
|---|---|
| Surf | S01, S02, I01, D07; Glassmere and reservoir islets; R01 estuary islets; D04 m2 at high water; D05 spill race (after B3) |
| Climb | D06b crater rim and D10b Ladder Faces (main path); R07 shortcut (17,11); R09 dam-stair bypass; D04 pit shortcuts; R03 and R12 item ledges |
| Shears | D02 inner glade, R06 shortcuts, D08a gate, R01 east-bank orchard |
| Pick | D04 m2, D01 sealed chamber, R08 tarn cave |
| Lantern | D04 m1-m2, R08 tarn cave, D01 sealed chamber, D10a side gallery |
| Kite | R04 Spire terrace → shore (≈ 390 m, one-way), R07 scree face, R12 Needle Arch ledges, D02 heartwood ledge, D06a organ-pipe tops, R08 moor edge → T06, R10 switchback cut |
| Ride | R12 and R13 clefts of 3-5 m (items), R15 and D09 (snow), dune fields by R12b and R13 |
| Fly | Any outdoor zone, landing on `walk` cells |

03 §3.4 gains "+ lantern (+ pick): D04 m1 (m2), R08 tarn cave, D01 sealed chamber" and "+ kite: the glide pockets above".

## 4. Controller modes

### 4.1 Modes

06's `BodyMode` gains `'glide'`. Each mode is a `MoveMode` in `src/adventure/actors/modes/<id>.ts` **new**.

| Mode | Enter (hand-off) | Speeds (m/s) | Collision | Camera (`CamProfile` patch) | Exit |
|---|---|---|---|---|---|
| bike | Tap F (0.35 s) | Top 11; accel 5.5, brake 12 m/s²; turn 6 → 3.2 rad/s at top | Extra walls: `tall`, `water`, `interior`, grade > 0.3, which covers stair runs (all steeper than 0.3: 03 §3.3, §8 rule 14); rides off drops ≤ 1.5 m (higher are walls); Space hops 0.35 m kerbs. Every outdoor main path keeps a ≥ 4 m lane free of all of these (§6.1) | Distance 4-7.5-10, FOV 58, follow 1.4 | F; engage, spotted, pushing 0.3 s into tall grass, cutscene (0.3 s) |
| ride | Tap F, rideable lead (0.6 s) | Base canter 10, rough 8.2, snow and dune 7.9, × `ADVP.rideSpeed`'s stat and level factors; cruise 0.65 × base; spurs to 1.35 × | Ground rules plus a jump: apex 1.6 m (v₀ 9.8, G 30), mantle ≤ 1.5 m, gaps ≤ 5 m at ≥ 9 m/s; shallow water × 0.7; no dungeons or interiors | Distance 5-8.5-11; FOV 58, +1° per m/s above 10, ≤ 66 | F (0.45 s); engage |
| surf | E at a shore (0.6 s, 06 §3.4) | Carrier 7, tow 6, raft 4.5; accel 3, decel 2; turn 2.2 rad/s; plus currents | Stays on `deep` (06); falls are one-way drops ≤ 6 m | Distance 5-8-11, pitch −0.1..0.9 | Automatic at a shore (06) |
| glide | Airborne, ≥ 2.5 m clear, hold Space 0.2 s (0.25 s unfurl) | Forward 10, sink 1.6 (ratio 6.25); dive 16 (sink 4); flare 7 (sink 2.2); turn 1.8 rad/s; plus lift `up` | Air rules (§4.4) | Distance 6-9-12, pitch −0.6..0.9, FOV 62, follow 1.6 | Release Space (fall); landing; water |
| fly | Hold F 0.4 s (0.8 s take-off) | v = 12 + 20 · min(alt / 120, 1); Space flaps on the meter: vz +30 / +18 / −6, decaying e^(−3t); sink 2; Shift dives (vz −8, +4 m/s) | Air rules; soft cap 120 m above ground; y ≤ 320 | Distance 7-11-16, pitch −0.9..1.0, FOV 64-72 | F over `walk` within 6 m (1.2 s descent) |
| climb | E at a face (0.3 s snap) | Hold up: 1.0 m hoist per 0.55 s (1.8 m/s); shimmy ±1 m at 0.8 | Pinned 0.38 m off the face plane | Distance 4-6-8; yaw ±0.6 rad about the face normal | Mantle at the lip (06, 0.32 s); Space drops off |

**Rules for all modes.**
- **Entry checks** (`MoveMode.canEnter`): outdoors (zone kind not `dungeon` or `gym`, no `interior` cell); no foreground script; a healthy lead for ride and fly. Fly also needs 4 m of clearance: no `wall + shot` cell within 3 m, no collider overhead. Refusals reuse `ADVP.mountNo()`'s text.
- **Ride steering** ports `ADVMT.rideStep`:
  - turn rate is `5 − 2.8 · clamp(v / (1.4 · base))` rad/s;
  - a reversal over 2.2 rad cuts the target to 40 %;
  - a blocker bleeds speed to what moved.
- **Spurs** (Shift / B, on the meter): a perfect adds 0.35 × base of boost, a good 0.2 (cap 0.7), decaying 0.22 a second. A miss multiplies speed by 0.7 and clears the boost.
- **Flight steering** ports `ADVMT.flyStep`:
  - turn rate is `3.2 − 1.9 · (v − 12) / 20` rad/s;
  - pushing over 2.2 rad against the heading brakes to × 0.55;
  - 0 m over no clear ground gives "No clear ground below. Flap!" and a 2 m bounce.
- **Climb-face gusts** (D06b, D10b): live 1.5 s every 5 s after a 1 s telegraph. A hoist started while one is live slips 0.5 m and loses 0.4 s; hanging still is safe, and nothing falls.

### 4.2 The timing meter

- **Logic.** `src/adventure/actors/modes/meter.ts` **new** ports `ADVMT.meter()` to TS (adv-mount.js reads 2D globals such as `ADV.move`, so it is not imported). Period 1.05 s, window 0.2 s, perfect 0.07 s; a press restarts the bars. It drives spurs and flaps. Lessons run `ADVP.lesson()`'s bar (§2) and fishing its bite window (§4.3); all three read `adv.prefs.timing` (28 §2, F13).
- **HUD.** `zaTimingMeter(x, y, u, f, near, res)` **new** in `za-theme.js`, drawn at `toScreen(rider head + 0.6 m)` from kit pieces only:
  - a `zaRing` disc in `slabD`;
  - white bars, `accent` inside the window;
  - a `cue` flash on a perfect (a 2u rim under `ZA.calm`).

**Timing setting** (28's PLAY row, renamed Timing, §8). Under every value, every gate, lesson and quest catch stays reachable:

| `adv.prefs.timing` | Meter: spurs, flaps | Lessons (`ADVP.lesson`) | Fishing bite, after the "!" |
|---|---|---|---|
| Timed (default) | Window ±0.20 s, perfect ±0.07 s | Easy: 3 hits in a 0.3 zone; hard: 6 in 0.14 | Press within 0.6 s |
| Easy | Window and perfect band × 1.6 | Zones × 1.6 (0.48; 0.22) | Press within 1.2 s: a reaction, not a rhythm, so it doubles |
| Steady | Riding per 28 §4.3 (no meter, cruise 0.85 × base, no spurs); in flight any press flaps as a good one | Any 3 presses pass | Hooks itself 0.6 s after the "!", as the 2D bite lands with no press after 0.9 s (`fishStep`, `adv-scene.js` L485) |

Timed and Easy lessons can still fail; after 3 failed tries the teacher talks you through (§2).

### 4.3 Actions

| Action | Needs | Prompt | Animation | Effect |
|---|---|---|---|---|
| Cut | `k_shears` | "Cut", hold 0.4 s | `cut`, 1.1 s | At 0.6 s: 28 green shards (`#4f7a32` → `#a5c85a`) via `Particles.burst`; the bramble dissolves in 0.3 s (07's `ifade`); cells become `walk` |
| Break | `k_pick` | "Break", hold 0.6 s | `smash`, 1.3 s | At 0.8 s: `solids()`'s break look (emissive flash, then shrink and sink over 0.35 s), 32 rubble shards, 6 smoke puffs, 0.2 trauma (06 §6.5) |
| Push | Anyone | None: push a block face 0.35 s | `push` | 2 m (4 cells) along the face axis in 0.6 s if the footprint is free; off an edge it drops under G 30 |
| Lantern | `k_lamp` | None | `proc:lantern` on the left hip | Lights over 0.4 s inside `darks` regions (§4.6). Hooded elsewhere, so G02's sight rule (05 §2.2) holds |
| Fish | `fish` | "Fish" at water within 3 m of a shore | `throw`, then `idle` with a rod, then `command` | A bite after 2-9 s (seeded); press within the bite window after the "!" (0.6 s Timed, 1.2 s Easy; Steady hooks itself, §4.2); the catch lands on the bank 3 m ahead and fights on land |
| Stay | Anyone | Hold E 1 s on the partner | `command` | The follower holds its spot (weighing down plates) until called or 60 m away |

### 4.4 Collision changes

**Air rules** (glide, fly, falls). A sample is blocked:
- under the ground − 0.1 m;
- in a `wall` cell below ground + 1.5 m (fences), or a `wall + shot` cell below ground + 12 m;
- in a prop circle below ground + `PropMeta.h` (07 §2.6);
- in void.

A zone-box edge that is not a seam pushes back at 4 m/s, turning the heading in at 30°/s. Exclusive zones allow no air modes.

**Dynamic layers** (F8), all in `WorldQuery`:
- `heightAt` takes the higher of terrain and height patches. Blocks and carts are patches, so the sim's cliff rule makes them steps, walls or floors.
- `cellAt` ORs in 04's runtime `blocks`.
- A runtime `WaterBody.level` re-derives that body's `water` and `deep` cells (07 §6 thresholds) and moves its plane.
- Each edit rebuilds `sdfWall` and `sdfDeep` (06 §4) only in its bounds + 2.6 m: ≤ 0.3 ms for a 2 × 2 m block.

**Mode-only walls:** the bike's (§4.1); grades over 0.5 for ride; surfers keep 06's `sdfDeep ≤ −r`.

### 4.5 Mounts and the follower

```ts
// src/data/adventure/mounts.json (new): seat data; a species without a row cannot carry the avatar
interface MountDef {
  species: string; kinds: ('ride' | 'surf' | 'fly')[];
  scale: number;                          // body scale while mounted (battle size = 1)
  seat: { at: [x: number, y: number, z: number]; bone?: string };   // hip anchor, model metres at scale 1
  waterline?: number;                     // surf: fraction of the height under water
  rate?: [min: number, max: number];      // gait clip rate clamp; default [0.6, 2.2]
}
```

```json
[{ "species": "lapras", "kinds": ["surf"], "scale": 1.15, "seat": { "at": [0, 1.25, -0.2] }, "waterline": 0.45 },
 { "species": "rapidash", "kinds": ["ride"], "scale": 1.25, "seat": { "at": [0, 1.32, -0.1], "bone": "Spine2" } },
 { "species": "charizard", "kinds": ["fly"], "scale": 1.3, "seat": { "at": [0, 1.35, -0.35] } }]
```

**Who can carry you:**
- **Ride:** `ADVP.RIDERS` + a `ride` row + `Run_Loop`. Data: Tauros, Ponyta, Rapidash, Arcanine, Lycanroc, Dodrio (Grade A), and Golem and Graveler as `ride.rough` (their 2D `boulder` kind is the mantle perk, F3).
- **Surf carrier:** `ADVP.rides()` + a `surf` row: Lapras, Gyarados, Dewgong, Seel, Dratini. Any other Surf learner **tows** on an 8 m rope; everyone else gets the **raft**.
- **Fly:** `ADVP.flies()` + `Model.flying` (a hovering idle, as Charizard's and Pidgeot's HOME idles) + a `fly` row.

The SV rips of all 15 candidate mounts carry Idle, Walk_Loop and Run_Loop but no swim or flight clip (checked in their glTF JSON). Carriers swim on `Walk_Loop`, sunk to `waterline` with the wake hiding the legs; fliers use their hover idle with `MonView`'s gaitless pitch-and-bank layer. Gait rates follow `mon.ts`'s run reference (4.6 · √(H / 2) m/s at the mounted scale), clamped to `rate`; above 2.2× the feet slide under dust and the FOV kick.

| Mode | Follower |
|---|---|
| bike | Runs at ≤ 12 m/s; 14 m behind for 1 s, it is recalled (09's `e.ball` shrink) until 1 s after you dismount |
| ride, fly, surf carrier | It is the mount |
| surf tow | It tows the raft |
| raft, glide, climb | Recalled at launch or grip; released after 1 s on walkable ground |

### 4.6 Darkness

`view(scene, camera, { dark: true })` in `src/engine/renderer.ts` adds `View.dark` uniforms: `k` (darkness 0..1), `at`, `r`, `soft` (the lantern), `at2`, `r2` (a second light), `tint` and `floor`. The term goes before the `saturation()` line:

```ts
const vp = getViewPosition(screenUV, scenePass.getTextureNode('depth'), cameraProjectionMatrixInverse);
const lit = max(smoothstep(r.add(soft), r, vp.distance(at)), smoothstep(r2.add(2), r2, vp.distance(at2)));
const shade = mix(float(1), mix(floor, float(1), lit).mul(mix(vec3(1), tint, lit.mul(0.3))), k);
let out = saturation(color.mul(shade).add(glow), 1.1);   // glow stays bloom(color): emissives shine through the dark
```

- **Lights** (`at`, `at2` moved into view space each frame). The lantern lights 8 m (falloff 4 m) and adds 07's halo sprite and a 4 m additive ground pool; bare, you see 2.5 m. A Fire- or Electric-type lead adds 4 m and its tint (`#ffb060` / `#fff2a0`), as a bonus only.
- **Levels.** Thresholds guard only k ≥ 0.9; k 0.6 is dim but playable bare. Crystals, algae and eyes still glow, because bloom reads the undarkened colour.
- **Fights.** `FieldBattle.begin()` eases `at2` to the box centre and `r2` to 40 m over 0.6 s, lighting the whole box; the fight is unchanged.
- **Cost.** One depth tap and about 20 ALU per pixel, ≤ 0.15 ms at 1536 × 864. Battle vs CPU never passes `dark`.

### 4.7 Animation and meshes

| Clip | Used by | Phase 0 source (`docs/customiser/animation.md` §7) |
|---|---|---|
| `ride_sit` | Bike, ride, fly, surf carrier | UAL1 `Driving_Loop`; lean is 06's formula × 1.5 |
| `pedal` | Bike legs | A hand-keyed 0.6 s thigh-and-calf loop on the `gf` rig (≈ 12 KB), layered under `ride_sit` |
| `push`, `punt` | Blocks and carts; the raft, with a pole prop | UAL1 `Push_Loop` (punt at 0.8×) |
| `climb_hang`, `climb_hoist` | Climb | UAL2 `ClimbUp_1m_RM`: hang = its pose at t 0.05 s; hoist = its 0-0.55 s segment retimed to 0.45 s, root motion stripped (the controller lifts 1 m) |
| `glide` | Glide | 06's `hop_air`, with `climb_hang`'s arms on the upper mask holding the kite bar |
| `cut`, `smash` | Shears, pick | UAL2 `TreeChopping_Loop`: 2 cycles at 1.4×, and 1 at 1.0× |
| `slide` | Lock-slide ice | UAL2 `Slide_*` (exact name unverified) |

Mount jumps reuse `mon.ts`'s dodge-jump pose (crouch, stretch, land squash) as `jumpPose()` in 02's `src/battle/gait.ts`.

New procedural meshes go in `src/world/props.ts` (07's `proc` kit), each ≤ 1,500 triangles on `flatMaterial()` grades: `bikeMesh` (wheels spin with speed), `raftMesh` (deck from `plank()`), `kiteMesh` (a 2.8 m sail with a TSL flutter), `lanternMesh`, `brambleMesh`, `blockMesh(w, d, h)`, `cartMesh`, `vaneMesh`, `valveMesh`.

### 4.8 VFX and audio

All overworld effects go through one `Particles(scene, 900)` (`src/battle/particles.ts`) in `src/adventure/world/fieldfx.ts` **new**: 2 draw calls.

| Event | Effect |
|---|---|
| Bike, ride on dry ground | Smoke puffs per wheel at 6 Hz or per footfall; grass parts round the mount (`WIND.pushers` slot 0, r 1.6 m) |
| Spur, jump landing | Ground `ring` + 10 dust shards |
| Surf | Wake chevrons (every 0.25 s, life 1.6 s); spray above 5 m/s; punt splashes |
| Glide, fly | Streaks above 12 m/s; take-off ring; wingbeats part grass within 4 m; contrails above 24 m/s |
| Lifts | `kit.particles()` rising motes via 07's `kitHost()`, ≤ 4 in view |
| Currents | 07's flow-scrolled ripples plus foam streaks |
| Climb | Chalk puffs per hoist; pebbles on a slip |

Audio: 16 CC0 cues of ≤ 40 KB (wheel hum, hooves, spur, flap, wind, splash, cut, break, grind, valve, chime), panned by `AUDIO.panFor`.

## 5. Puzzles

### 5.1 System

`src/adventure/world/puzzles.ts` **new** runs at 60 Hz in 02's `full` set (paused in fights, like 05's hazards) and imports no three, so `adv-check` runs it under node.

```ts
interface PuzzleDef {                    // ZoneDef.puzzles (new); solving sets the flag 'pz.<id>'
  id: string; parts: PuzzlePart[]; solve: Expr;   // 14 §3.4 over part registers, e.g. 'plate.a && plate.b'
  on: Op[];                              // ≤ 12 inline 14 ops run when solved (open, give, save)
  reset: [x: number, z: number];         // a ring-stone marker: hold E 1 s. Unloading the zone also resets
}
type PuzzlePart =
  | { k: 'block'; id: string; at: [number, number]; size: [w: number, d: number, h: number]; rail?: [number, number][] }
  | { k: 'plate'; id: string; box: [number, number, number, number]; by: ('block' | 'player' | 'partner')[] }
  | { k: 'lever'; id: string; at: [number, number]; states: number; hold: number }      // valves, vanes, wheels, menhirs, bells
  | { k: 'door'; id: string; cells: [number, number, number, number]; open: Expr; t: number }   // a blocks rect plus a prop tween
  | { k: 'water'; id: string; body: string; levels: number[]; at: Expr }                 // level index from an expression
  | { k: 'glow'; id: string; at: [number, number]; r: number; hold: number }            // lit by the lantern or algae for `hold` s
  | { k: 'ice'; id: string; poly: [number, number][] }                                  // lock-slide floor
  | { k: 'flow'; id: string; flow: string; on: Expr };                                  // switches a FlowDef
interface FlowDef {                      // ZoneDef.flows (new): currents, lifts, gusts
  id: string; kind: 'current' | 'lift' | 'gust'; poly: [number, number][]; v: [dx: number, dy: number, dz: number];
  cycle?: [period: number, live: number, warn: number, flip?: true]; when?: Expr;
}
interface DarkDef { id: string; poly: [number, number][]; k: number; when?: Expr }    // ZoneDef.darks (new)
```

**Rules.**
- **Doors** are 04 `blocks` rectangles with a 0.8 s prop tween, applied at once (§8).
- **Lock-slide ice:** above 2 m/s steering is 0 until a blocker or the polygon's edge; a 0.8 m lip launches a slide of ≥ 5 m/s.
- **Hop gaps** (the D03 wells): a gap's `gust` flow covers the gap and 2 m of floor on each side, so it carries the whole hop. A main-path gap is cleared by a hop at 06 C2's default 4.5 m/s run with its flow on, and missed even by a sprint hop with the flow off (§9 check 1). Only side gaps ask for the sprint.
- **Rooms** are `nospawn`. Timed parts keep 05's fairness (telegraph ≥ 0.8 s, slower than the 6.5 m/s sprint). On the main path they also pass at the 4.5 m/s run, the speed of a player who never holds sprint (Shift / B; §9 check 3). After 3 resets, the parts that matter pulse in `cue`.

### 5.2 Dungeon puzzles

| Puzzle | Zone · step | Mechanic and numbers | Needs | Gives |
|---|---|---|---|---|
| Offering Niche | `d01a` · 0 (slice) | Two 2 × 2 × 0.7 m blocks onto two plates in a 12 × 10 m chamber; 8 pushes at best | Push | Revive, lore note |
| Grotto stair | `d01b` · 0 | Four 0.6-0.75 m hop faces to the grotto mouth (04 S09) | Hop | Exit to R01 |
| Sealed chamber | `d01b` · 4 | Cracked rock, then a 6 × 6 m dark chamber | Pick, lantern | TM, Ringfolk tally |
| Bramble rides | `d02` · 2 | 9 plugs: 3 to the inner glade, 4 shortcuts (one-way drops back), 2 item pockets | Shears | Glade, items |
| Heartwood | `d02` · 2 | Up 8 m of root ramps and 6 hop faces to the hermit's hut, then a 40 m glide over the gully to a ledge 6.5 m lower | Kite | Item ledge |
| Vane floors | `d03f2`, `d03f3` · 2 (main) | Per floor, a main-path light-well 4.5 m wide and 3 m deep, and a 5.5 m side well to an item pocket; 3 vanes (2 states, hold 1 s) set 3 ducts, glyphs showing the arrows. Solved, the ducts blow a 6 m/s tailwind across each well. That carries a hop at 06 C2's default 4.5 m/s run 5.04 m (0.48 s × 10.5 m/s), 0.54 m past the main well; the side well needs a sprint hop (0.48 s × 12.5 m/s = 6.0 m). With no tailwind, even a sprint hop pressed late in 06's 0.1 s coyote time reaches only 3.77 m, so the vanes can't be skipped. A headwind holds a runner back and drops a sprinter in (≈ 8 s to hop out). The first well shows `tip.well` (04 §4.5, §8): "Hold <g=sprint> to sprint before you hop." | Hop | Stairs up; side-well items |
| First glide | R04 Spire terrace (92 m) · 2 | Gale lift +4 m/s over 30 × 30 m at the lip; ≈ 390 m one-way glide to the shore (30 m) | Kite (B2.3) | Shortcut |
| Ore carts | `d04pit` · 4 | 3 carts: pushed at 1 m/s, rolling to 3 m/s on ≥ 2 % grades. Parked at a buffer, a cart is a 0.75 m step up a 1.5 m bench; rolled at ≥ 2.5 m/s it smashes a rotten barricade | Push | Shortcuts, adit |
| Lamp galleries | `d04m1` · 4 | Dark (k 0.95) 256 × 256 m maze; quartz seams on the right turns glow 20 s once the lantern passes within 3 m. Two carts in the winze cage head counterweight the cage, a `dark` door to m2 (3 s) | Lantern | m2 |
| Flooded gallery | `d04m2` · 4 | 3 sluice valves step body `m2.flood` from +4.5 to +3.0, +1.5 and 0 m over the floor (6 s each); each level opens some walkways and covers others. At +4.5 a surfer reaches the east chamber | Pick, lantern (surf) | Items, exit |
| Pressure valves | `d05foundry` · 5 | 4 two-state valves route steam to 2 blast doors; each open valve drives a `pulse` jet over a corridor (live 1.0 s every 2.5 s, warn 0.8 s, knock). 2 of 16 states open both doors with a clear path | — | Cable tunnel (with `k_cablekey`, 04 B3.1) |
| Cable car | `d05gallery` · 5 | A 6 × 3 m deck carries the walking avatar 60 m at 4 m/s | — | Dam galleries |
| Spill race | `d05spill` · 5, after B3.3 | `works.sluices` runs 6 m/s currents down 4 terraces; 2.5 m chutes are one-way | Surf | Plunge-pool item |
| Vent switchbacks | `d06a` · 7 | 6 fumaroles (r 4 m, every 6 s, live 2 s, warn 1 s) knock walkers; to a glider each live vent lifts +6 m/s onto 8-14 m organ-pipe tops | Kite | 3 caches, rim-camp shortcut |
| Rim faces | `d06b` · 7 (main) | Faces of 4.5, 6 and 6 m with ash gusts (§4.1) | Climb | Crater (B4.3) |
| Tide channels | `d07a` · 3 | 3 channels at 5 m/s flip every 40 s (4 s slack): 2 m/s net upstream, 12 down; calm eddies (r 4 m) every ≤ 25 m | Surf | Lagoon (SP3) |
| Algae light | `d07a` · 3 | Dark lagoon (k 0.8); surfing through algae lights a 3 m trail for 25 s. A blowhole (live 2 s every 9 s, 1 s spray first) throws a surfer 8 m up into `d07b` (a `dark` door) | Surf | Upper glow pool |
| Turning stones | `d08a` · 3 | 8 menhirs on a 21 × 15 m ellipse turn in 45° steps (hold 1 s); each lights its carving when facing the centre | Shears | Cache, Ringfolk tablet |
| Frozen tarn | `d09` · post | 60 × 44 m lock-slide tarn: 9 basalt stoppers, 2 launch ramps onto ledges, a band of 05 `crack` cells | Ride snow | Legendary approach |
| Echo bells | `d10a` · 8 (main) | Dim (k 0.6); each of 5 ice bells opens the floe bridge it names (`door` + `glow`) for 10 s; 3 bridges of 12-16 m (2.5 s at a sprint, 3.6 s at the default run) | — | Hall exit |
| Ladder faces | `d10b` · 8 (main) | 45 m in 8 faces (3-6 m) between 2-3 m ledges, with §4.1 gusts; each ledge is a checkpoint, so a drop costs at most one face | Climb | Summit gate |

Post-game, `d06c`'s cooling-crust bridges are 05 `crack` cells over the lava lake (mask 1); d08b stays behind `champ`.

## 6. Fast travel

### 6.1 v1: bike lanes

| Trip (Centre to Centre) | Path, including town streets | Bike at 11 m/s | Centre travel (§6.2), once both heal points are reached |
|---|---|---|---|
| T01 → T02 | R01, R03: 1.24 km | 1 min 53 s | One load; the clock + 50 min |
| T06 → T01 (beat B3.4) | R09, T02, R03, R01: 2.76 km | 4 min 11 s | One load; + 110 min |
| T04 → T07 (worst on land) | R14, T01, R01, R03, T02, R09, T06, R10: 4.86 km | 7 min 22 s | One load; + 190 min |

- **Bike times** exclude kite shortcuts and assume a clean 11 m/s. Stair runs (steeper than 0.3) are bike walls and tall grass ends the ride, so the figures hold only on lanes. 03 §8 gains rule 14 **new**, **Bike lanes**: every outdoor main path (routes and towns on 03 §3.2's path; dungeon and gym zones have no bike) holds a lane ≥ 4 m wide from seam to seam with no `tall`, `water` or `interior` cell, no grade over 0.3 and no drop over 1.5 m. Stair runs are steeper than 0.3 (a gentler climb is built as a ramp, `Path.maxGrade` ≤ 0.3, 07 §5.1), and every main-path stair run has a ramp of grade ≤ 0.3 beside it, within 30 m. 25's walk pass checks it in bike mode (W7, §9 check 5). 03 rule 7's 4-6 m main paths already have the room; the rule keeps grass bands and props off them.
- **A load** is a zone load like Continue's (≤ 15 s warm cache, ≤ 45 s cold; 01 §6.6) behind 16 §7's shutters. The clock advances `ceil(pathM / 26 / 10) × 10` game minutes (16 §7's 26 m/s coach).
- **Map pins** (v1): the pause map (03 §7) pins a visited place as a pillar (`Particles` `pillar` mode, `fog: false`, `cue`) visible to 3 km, with a minimap arrow and distance.

### 6.2 v1: Centre-to-Centre travel (16 §7)

16 §7 owns the screen and the run; this section sets when it is on and where it may go.
- **On from `gate.g1`.** v1 ships `UI.TRAVEL = 'centres'` (16 §15). The Travel verb, the attendant's Travel row (16 §10) and the map's travel mode appear once `gate.g1` is set (`UI.TRAVEL_WHEN`, an expression). Before that, the slice's four maps are one loop and need none.
- **It departs only from a heal point:** a Centre door or attendant, or a bothy, hut or camp (`MapDef.heal`, 03 §4), on foot (get off the bike or mount first). 16 §7's refusals stand: not from a gym zone, a dungeon or a League round, not during a foreground script, and not with an aggressive wild group within 25 m.
- **It lands only at heal points already reached.** `seen.heal.<map>` is set the first time the avatar comes within 30 m of one of the map's heal spots (`UI.TRAVEL_SEEN_M`; a trigger the bake stamps at each `MapDef.heal` cell) or rests there. A route is walked at least as far as its heal point before travel can skip it, and a map without one is never a destination, so every route is still walked once (01 P5).
- **The run** is 16 §7's: `zaShutter`, 02's respawn path without heal or fine, the destination's door spawn (a Centre door, or the bothy's or camp's heal spot) with the follower at heel, then an autosave. It is a 02 §4 transition, not a script op, so 14 E7's rule that scripts never move the player between maps stands.
- **What it changes.** Any-order gyms and spread-out beats cost one walk to the nearest reached heal point and one load. B3.4 at T01, due once D05's report is read, becomes T06's Centre and a load instead of 4 min 11 s of road.
- **It replaces** the earlier draft's Warden relay (option B: `FIELD.RELAY`, a `travel` op and `spawns.relay`). It did the same job; one owner (16) is enough.
- **If the owner keeps "nothing teleports"** (TRAVEL.md; 01 Q4), set `UI.TRAVEL = 'off'`. §6.1's lanes then carry travel alone, and nothing else in this section changes.

### 6.3 Post-game: Fly is the free-flight upgrade

- **Unlock:** `skill.fly` (B5.1 or the I01 bird keeper), a flier lead with a seat row, an outdoor zone.
- **Trips:** the farthest Centres, I01 and L01, are 5.7 km apart: about 3.5 min at a 29-32 m/s cruise, including the 15 s climb. A pin gives bearing and ETA on the flight HUD. There is no autopilot and no town list in the air (TRAVEL.md): the town list is §6.2's, on the ground, and Fly reaches the places between heal points.
- **Far terrain:** `farTerrain()` in `src/adventure/world/far.ts` (03 **new**) draws `far.bin` as a 256 × 192-vertex mesh coloured from `far-biome.png` (1 draw call, 97,410 triangles) whenever the camera is ≥ 25 m above ground, glides included; an R8 residency mask sinks it 8 m under resident zones.
- **Floor:** out there it is `far.bin` + 20 m, pushing a flier up at 6 m/s; landing needs a `walk` cell in a resident zone.
- **Streaming:** above 16 m/s neighbours preload at 360 m (3 × 02's 120 m). Over 30 m up, blocks load only `far`-class props, with NPCs and spawns off. Within 60 m of an unready edge, a headwind caps speed at 10 m/s.

## 7. Data

```ts
// src/adventure/tune.ts (02): FIELD
export const FIELD = {
  BIKE: { top: 11, accel: 5.5, brake: 12, turn: [6, 3.2], grade: 0.3, drop: 1.5, noise: 18, lane: 4 },   // lane: 03 §8 rule 14, 25's W7
  RIDE: { base: { canter: 10, rough: 8.2, snow: 7.9, dune: 7.9 }, cruise: 0.65, spur: [0.35, 0.2], boostMax: 0.7, decay: 0.22, miss: 0.7, apex: 1.6, mantle: 1.5, gap: 5 },
  SURF: { carry: 7, tow: 6, raft: 4.5, accel: 3, decel: 2, turn: 2.2 },
  GLIDE: { v: 10, dive: [16, 4], flare: [7, 2.2], sink: 1.6, clear: 2.5, open: 0.2, turn: 1.8 },
  FLY: { v: [12, 32], alt: 120, ceil: 320, flap: [30, 18, -6], decay: 3, sink: 2, clear: 3, preload: 360 },
  CLIMB: { hoist: 1.0, cycle: 0.55, shimmy: 0.8, strip: 1.0, face: [1.5, 6], slip: [0.5, 0.4] },
  METER: { period: 1.05, win: 0.2, perfect: 0.07, easy: 1.6 },   // easy: × the meter windows and the lesson zones (§4.2)
  LESSON: { misses: 3, talk: 3, steady: 3 },                      // zones, hits and sweep speeds stay in ADVP.LESSON
  FISH: { bite: [2, 9], win: [0.6, 1.2], hook: 0.6 },             // win: Timed, Easy; hook: Steady's automatic hook delay
  GAP: { margin: 0.3 },                                           // §9 check 1; run, sprint, hop time and coyote are read from 06's MOVE
  LAMP: { r: 8, soft: 4, partner: 4, bare: 2.5, fight: 40 },
  PUSH: { delay: 0.35, step: 2, t: 0.6 }, CUT: { hold: 0.4 }, BREAK: { hold: 0.6 },
};
// Travel's switches live beside 16 §15's UI.TRAVEL: UI.TRAVEL_WHEN = 'gate.g1', UI.TRAVEL_SEEN_M = 30 (§6.2)
```

**Save** (01 §7.3): `pos` gains `mode?: 'surf' | 'bike'`, and the save gains `nav?: { pin: string | null }`. Autosave waits while you glide, climb, fly or ride; a load on deep water re-enters surf (on a raft if the lead can't carry you).

**Flags.** 14 §3.1 declares `cut.<zone>.<id>`, `smash.<zone>.<id>`, `pz.<puzzle>` and `seen.heal.<map>` (all bool; about 15 heal-point maps in v1), and `lesson.<skill>` (int: failed lesson tries, §2). v1 adds about 90 keys (≤ 2.6 KB).

## 8. Changes to existing code and to 01-28

| File or design | Change |
|---|---|
| `src/engine/renderer.ts` | `view()` takes `opts.dark` and returns `View.dark`; the §4.6 term (bloom still reads the undarkened colour) |
| `src/battle/arenas/kit.ts` | Export `solids()`'s break tick (flash, shrink, sink) as `breakTick()`; arenas unchanged |
| `src/battle/mon.ts` → `src/battle/gait.ts` (02 item 8) | Gait takes `rateMax` (1.9 default, mounts 2.2); the dodge-jump pose becomes `jumpPose()` |
| `src/world/props.ts` | The §4.7 `proc` meshes |
| `public/ui/za-theme.js` | `zaTimingMeter()`; `ZA_DESC` for `bike`, `k_lamp`, `k_kite`; `ZK.key_f`; a "Field kit" tab beside 05's Profile · Badges (`zaTabs`), one `zaRow` per ability valued "Learned" or its source |
| `src/game/globals.d.ts` | Types for `ADVP.RIDERS`, `rideSpeed`, `rides`, `flies`, `mountNo`, `lesson`, `LESSON`, `LENT` |
| `tools/import-adv.mjs` (02) | Patch `skills-3d`: rename `ADVP.SKILLS / RIDE / RIDERS` kinds to 03's ids (`fishing` → `fish`, `rough` → `ride.rough`…), `boulder` → mantle perk, add `climb`; `teach()`'s rod test reads `fish`; `LENT` → `tauros`, `rapidash`; `ADVP.lesson(level, rnd, k = 1, steady = false)` gains a zone factor (Easy passes `FIELD.METER.easy`) and a Steady flag (every press is a hit and `need` is `FIELD.LESSON.steady`, 3) |
| 01 | Q4 gains its recommended answer, Centre travel from `gate.g1` (F7, 16 U8); it stays the owner's call |
| 02 `ZoneDef`, §12 | `ZoneDef` adds `puzzles`, `flows`, `darks`. §12's "Travel is on foot" gains "apart from 16 §7's Centre travel, a §4 transition from a heal point (17 §6.2)" |
| 03 | `Gate.item` adds `k_lamp`, `k_kite`; materials 25 (deep snow), 26 (dune sand); §3.2's reachability rows; Q7 answered by F3. §8 rule 14 **new**, Bike lanes (§6.1's wording), checked by 25's W7. §3.3's "there are no warps (02 §12)" gains "apart from Centre travel between reached heal points (17 §6.2)" |
| 04 | B2.3 adds `give k_kite` and Tamsin's "One survey kite, confiscated. Issued to walker. Noted." New heal dispatch `d.climb` (`badges>=6 && !skill.climb`): "Learn to climb: Cairnfell's school or the Redrock ledge climber." §4.5 gains `tip.well`: show `zone=='d03f2'` (the first light-well, §5.2); text "Hold <g=sprint> to sprint before you hop." (a keyboard reads "Hold [Shift] to sprint before you hop."); until `since.hops>=1`; ctx field. §4.5's "Sprint is needed for … 17's D03 wells" becomes "17's D03 side wells" |
| 05 | G02 also gives `k_lamp` if the bag has none; Wystan Kite's R12 cameo (badges ≥ 3) |
| 06 | `BodyMode` adds `'glide'`; hold F flies; the §4.5 follower table; the §3.1 material clarification |
| 07 `WorldQuery` | Height patches, runtime water levels, local SDF rebuild (§4.4) |
| 14 | The §7 families; flag props and doors tagged `fx` apply at once with their effect, not when out of view. `seen.heal.<map>` is set by a 30 m trigger the bake stamps at each heal spot, or by `heal here` (§6.2); `lesson.<skill>` counts failed lesson tries (§2). No `travel` op: E7's "travel stays on foot" gains "apart from 16 §7's Centre travel, a transition, not an op" |
| 16 | U8, §7, §15: v1 ships `UI.TRAVEL = 'centres'`; `UI` gains `TRAVEL_WHEN: 'gate.g1'` and `TRAVEL_SEEN_M: 30`; destinations are heal points with `seen.heal.<map>`, not every visited map (§6.2). Q1's recommended answer becomes the shipped default |
| 25 §4.3 | The walk pass adds a bike-mode fill with `FIELD.BIKE`'s walls (`tall`, `water`, `interior`, grade > 0.3, drops > 1.5 m) and ≥ 2 m clearance, so a 4 m lane; and rule W7: an outdoor main-path `Path` (07) with no bike lane from seam to seam that stays within 30 m of it, so every stair run has its ramp of grade ≤ 0.3 beside it |
| 28 | §2's PLAY row "Riding rhythm" becomes "Timing" (desc: "Riding, flying, lessons and fishing."), still `adv.prefs.timing`. §4.3's Riding rhythm row adds lessons (Easy: zones × 1.6; Steady: any 3 presses pass) and the fishing bite (Timed 0.6 s, Easy 1.2 s, Steady: hooks itself). §13's Steady case adds that no lesson or quest catch hangs on timing either |

## 9. Checks and budgets

`tools/adv-check.mjs` gains a field pass (node):
1. **Reachability.** 06's flood fill (`canStep / hopUp / ledge`) per ability set equals 03 §3.4 plus §3.2's rows. Glide reach uses ratio 5.5 (margin on 6.25) and only always-on lifts. The main path's gates and puzzles never need kite, lantern or a sprint: they are crossable at 06 C2's 4.5 m/s run without holding sprint.
   - A hop gap counts as crossed when `(4.5 + push) × 0.48 s ≥ width + GAP.margin` (0.3 m), with `push` its flow along the hop; the D03 main wells give 5.04 m over 4.5 m. Side gaps may use the 6.5 m/s sprint.
   - Every main-path gap also stays ≥ 0.3 m out of reach with its flow off, even for a sprint hop pressed at the end of 06's 0.1 s coyote time (6.5 × 0.58 = 3.77 m), so no gap puzzle can be skipped.
2. **Gates.** Each has its blocker prop on its material and a sign or NPC; every climb face rises 1.5-6 m with a 1 m strip and a mantle lip.
3. **Puzzles.** A bot searches part states (≤ 10⁵): the solution is reachable, and every state reaches it or the reset. Timed parts give telegraphs ≥ 0.8 s and safe windows ≥ 1.0 s at 6.5 m/s, and at 4.5 m/s on the main path.
4. **Mounts.** Each `mounts.json` species is in `src/data/roster.json` with `Run_Loop` (or `flying`); seats sit at 0.55-0.75 × the avatar's 2.24 m.
5. **Bike lanes** (03 §8 rule 14). 25's walk pass runs a bike-mode fill with `FIELD.BIKE`'s walls and ≥ 2 m clearance (W7): every outdoor main path is bikeable from seam to seam, and every main-path stair run has a ramp of grade ≤ 0.3 beside it. §6.1's times are then the real ones.
6. **Timing** (F13). Under Steady, a bot passes every lesson with 3 untimed presses, lands a bite at every fishing spot a quest names (SQ02, SQ25) without pressing, and jumps every ride gap (28 §13). Under Timed and Easy, the windows match §4.2's table.

**Budgets.**
- CPU: modes and puzzles ≤ 0.1 ms each per tick; an SDF patch ≤ 0.3 ms.
- GPU: darkness ≤ 0.15 ms.
- Draw calls: +4 (field particles 2, lantern halo and pool 2), +1 for `farTerrain` when high.
- Bytes: v1 ≈ 1.1 MB (clips 0.3, sounds 0.64, data and two splat layers for handholds and cracks 0.16); post-game +0.1 MB. Meshes are code-built.

## 10. Edge cases

- **Lead swap while mounted** (1-6): ride and fly dismount first; at sea the carrier swaps under a 0.3 s splash, or a raft appears, so nobody is stranded. A fainted lead cannot carry; surfing never faints anyone (no fights on deep water).
- **Engaging while riding:** a 0.45 s dismount, the mount already out as your partner. Surfing turns targeting off ("Land on a bar to fight"). Spotted while biking or riding: you dismount (12).
- **Aggressive wild Pokemon** ignore gliding, climbing and flying players.
- **Gliding into deep water** surfs if you can, else 06's swim to shore; into tall grass, you land and walk.
- **A cornered block:** the reset stone, or leave the zone. A push that would cover a door cell is refused. A partner on a plate leaves it when recalled (glide, climb, raft).
- **Hidden tab or pause** mid-flight or mid-glide freezes it.
- **Online (post-game):** the player packet adds mode and mount species (+2 bytes).
- **Falls** are one-way for surfers, like ledges (≤ 6 m).
- **Bike at a lane's edge:** tall grass and stair runs are walls to the bike, so it stops there; pushing into tall grass for 0.3 s dismounts you and you walk on. A main path always keeps its lane (§6.1), so this happens only off it.
- **Travel while mounted, biking or surfing:** the Travel verb shows on foot only, so get off first (water has no heal point). You arrive on foot at the destination's door spawn with the follower at heel (16 §7).
- **A heal point never reached** (a route entered and left by the same end) is not a destination until you walk to it. In travel mode its card's TRAVEL HERE bar is disabled with the coral line "Not reached yet.", 16 §7's refusal style.
- **A failed lesson** costs nothing (the fee is taken on a pass). Steady can't fail, and after 3 failed tries "Talk me through it" stays on offer, so no skill is locked behind timing.

## Assumptions

1. 06's solver, `MoveMode`, prompts and `AvatarAnimator`, and 07's `WorldQuery`, `blocks` and `far.bin`, are built as designed.
2. three r187's TSL exports `getViewPosition` and `cameraProjectionMatrixInverse`, and `toonOutlinePass` (a `PassNode`) serves `getTextureNode('depth')`.
3. The UAL1 and UAL2 clips listed in `docs/customiser/animation.md` §7 are on disk; the `Slide_*` names are unverified.
4. The customiser rig takes one hand-keyed clip (`pedal`) through `tools/build-trainers.py --rig gf`.
5. Charizard's and Pidgeot's HOME idles hover (per `models.ts`), so `Model.flying` is true for them.
6. `mounts.json` seat offsets are placeholders, to be measured on a `lab.html` turntable.
7. 04 and 05 accept the `give` in B2.3, the extra G02 reward and Wystan's R12 cameo.
8. Fairness numbers use 06's 6.5 m/s sprint off the main path and its 4.5 m/s default run on it (06 C2). Hop gaps use 06 §3.3's 0.48 s flat hop and 0.1 s coyote time.
9. 16 §7's travel run, refusals and clock rule stand; this section adds only the `gate.g1` switch and the reached-heal-point rule.

## Open questions

1. Fast travel (01 Q4): ship 16 §7's Centre-to-Centre travel from `gate.g1` (recommended, F7, §6.2), or keep TRAVEL.md's "nothing teleports" with `UI.TRAVEL = 'off'`? Without it, the worst v1 land trip is about 7.5 min by bike, on bikeable lanes.
2. Should ride move into v1 (say `ride.canter` from the T02 stables at 4 badges), or stay post-game as 01 and 03 have it?
3. Climbing as avatar hoists (F3), or 2D Bouldering Riding on a mount?
4. Do the Wick Lantern (T02 stall or Nell) and the Gale Kite (B2.3 or Wystan's course) fit the cast?
5. Should cleared brambles and rocks stay cleared (F12), or regrow each game day?
6. Is scaling mounts up 1.15-1.3× while ridden acceptable under 01 §8's battle scale?
7. Should fly keep TRAVEL.md's Fly-capable lead, or also allow kite flight?
8. A hand-keyed `pedal` loop, or a bike that only coasts in `ride_sit`?
9. Should puzzle part states reset when a zone unloads (F10), or persist in full?
10. Should "Talk me through it" (§2) also cover the second sources' hard lessons at their 500 fee (`FEE.coachHard`), as here, or only the towns' easy classes, leaving hard lessons to the Easy and Steady settings?
