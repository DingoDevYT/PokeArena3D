# Adventure mode, section 06: Overworld player controller and camera

Section 06 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers how the avatar moves, collides, hops, interacts and animates in the overworld, and how the camera follows it outdoors, indoors, in cutscenes and into fights. Two-digit numbers ("02", "13 §2.8") cite the other sections of `docs/adventure/`; **new** marks names that do not exist yet. Every number below lives in `src/adventure/tune.ts` (02 §2) under `MOVE` and `CAM`; the talk and scripted shots are 13's, and their numbers stay there.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| C1 | Collision | A custom 2.5D solver over 02's grid (`src/adventure/world/move.ts` **new**), not Rapier | One floor per zone (03 rule 9) makes the world a heightfield plus 2D blockers; the solver shares `climbOK` with the sim and with `adv-check`'s reachability fill |
| C2 | Gaits | walk 1.6, run 4.5 (default), sprint 6.5 m/s (hold) | 04's script speeds are walk and run; 03's and 05's 6.5 m/s and 01's "hold Shift to run" are the sprint |
| C3 | Stamina | None | 10-minute sessions (P5); no meter to watch |
| C4 | Terrain rules | The sim's `TUNE.TERRAIN`: a cell is a cliff when its corners differ by more than 0.5 m; one step rises at most 0.6 m | What the trainer walks on is what the partner fights on (02 A8) |
| C5 | Hop | Apex 0.85 m; climbs faces up to 0.75 m; faces of 0.8-6 m are one-way ledges, hopped down automatically; drops over 6 m are walls | Fixes 03 §3.3's open hop height; a ledge a third of the avatar's height reads as "can't climb" |
| C6 | Surf | Entered by a prompt at the shore, left by walking ashore | No accidental swims, no menu |
| C7 | Camera | One director drives 02's single `PerspectiveCamera`. Explore rig at 7 m (3.5-10 m), FOV 55°, pitch −0.35..1.1 rad. Talk and scripted shots are 13 §6.3's `ShotDef`s, played by its `CutCam` | 02's 5.5 m frames the 2.24 m avatar at 41 % of the screen height; 7 m gives 32 %. One shot format and one talk framing (13 §2.8) |
| C8 | Occlusion | Props dissolve through `LENS` (`src/world/lens.ts`); the boom collides only with ground, tall walls and cave ceilings | The battle already works this way; tree trunks would make the boom pump |
| C9 | Indoors | Fixed-yaw room rigs from `ZoneDef.rooms`, with a direction hold at rig switches | Readable rooms; controls never flip at a door |
| C10 | Animation | `AvatarAnimator` **new**: a phase-synced walk/run/sprint blend plus one-shots, exposing `TrainerModel`'s `play` / `busy` | `TrainerReactions` (02 §14 item 10) drives it unchanged in fights |
| C11 | Wild bodies | Soft for the player: contact halves the speed and slides past; a bump adds 0.2 `noticeT` (08 §7.1); no spawn or idle points on `Path`s under 6 m wide or on bridge decks | A resting herd can neither wall a route nor be alerted by a player who only brushes past it |

## 1. What it plugs into

- **Input:** `INPUT` (`public/ui/core.js`, generated: `mx` / `my`, `cur`, raw `KEYS`) and `src/game/input.ts` (`pollLook()` → `Input.look`, `Input.lock`, `Input.wheel`).
- **Camera and look:** `TPSCamera` in `src/battle/camera.ts` (yaw forward = (sin yaw, 0, cos yaw); positive pitch = above) and `LENS` / `lensMask()` in `src/world/lens.ts`.
- **Terrain:** the sim's `TUNE.TERRAIN` (`CLIFF` 20, `CLIMB` 24, `SLIDE` 260 px; 40 px = 1 m), `climbOK`, `blockedAt`, `groundTick` and `terrainMove` in `public/sim/battle.js`.
- **Bodies:** `TrainerModel` / `TrainerView` (`src/battle/trainer.ts`) and the customiser's `AvatarBody` on `gf-teen-1` (`docs/customiser/architecture.md` §3, §9). With `AVATAR_FIT = 1.6 / 1.37` and `TRAINER_SCALE` 1.4, the avatar stands 2.24 m.
- **02:** `FixedLoop` (60 Hz), the `PRE_UPDATE` chain, `Input.claim()`, `focus.suppressHeld()`, `CameraBlend`, and the grid's flags and materials (03 §5.2).
- **Other sections:** 07's kit manifests (`PropMeta.collider`, 07 §2.6) and `WorldQuery` (07 §11); 13's `ShotDef` and `CutCam` (13 §6.3); 14's `cam` op (14 §5.2); 28's bindings (28 §4.1).

## 2. Input map

Defaults. **Final bindings: 28 §4.1** (the parity table), remapped by 28 §4.2's binds layer. "The controls section" that 01 §2.1, 09 assumption 5, 10 §2, 15 §2.1 and 22 §8 defer to is 28 §4.1; the hop height that 03 §3.3 leaves to it is set in §3.3 here.

| Verb | Keyboard + mouse | Pad | Same input in a fight |
|---|---|---|---|
| Move | WASD | Left stick (analog) | Move |
| Look | Mouse (captured); arrow keys while not captured | Right stick | Look |
| Zoom | Wheel, 0.6 m per notch | D-pad up / down, 0.6 m, repeat 0.15 s | Wheel: zoom (`TPSCamera.zoom`). D-pad ↑: item wheel (09 §3.4); D-pad ↓: — (28 §4.1 drops the quick ball there) |
| Sprint | Hold Left Shift | Hold B; L3 click in toggle mode | Dodge / move 2 |
| Walk | C toggles | Stick tilt ≤ 0.5 | C: item wheel (09 §3.4) / move |
| Hop | Space | LB | Dodge |
| Talk / use | E (hold 1 s for hold objects) | A | Move 4 / move 1 |
| Target / recentre | Tab or middle mouse | R3 | Lock-on |
| Send out (starts the fight) | Left click while targeting | RT while targeting | Move 1 / — (RT with LT down: Mega) |
| Sneak throw (01 Q5, v1; 10 §6) | R (hold) to aim; a tap with a target locked throws at it (10 §2) | LT (same) | Ball: a tap quick-throws, a hold aims (10 §2) |
| Lead | 1-6 | Hold RB + right stick | Swap / swap wheel |
| Ride / bike (17 §4.1) | F | X; touch RIDE (sends `BACK`) | Mega / move 3 |
| Pause / map | Esc / M | Start / Back | Pause / — |

**Rules.**
- **Mode changes.** Buttons held across a mode change read false until released (02 `focus.suppressHeld()`): a Shift held into an ambush is not a dodge. Stick axes carry over.
- **Raw reads.** The hop reads `LB` and `KEYS.Space`, not `DODGE` (which holds Left Shift); send-out reads `MOUSE.down` and `RT`, not `M1` (which holds A, the talk button); the sneak throw reads `KEYS.KeyR` and `LT`. `KEYS_HIT` is cleared inside `INPUT.poll()`, so edges for C, M, F and R are tracked in `src/adventure/core/focus.ts`. Once 28 §4.2's binds layer lands, these become action reads (`act.down`, `act.hit`), so remaps reach them.
- **Stick magnitude.** `m = clamp((|v| − 0.22) / 0.73, 0, 1)`, because `INPUT.poll` does not rescale past its deadzone. `m ≤ 0.5` gives 0.6-1.6 m/s, 0.5-0.75 blends walk to run, ≥ 0.75 runs, and sprint needs `m ≥ 0.75`. The keyboard is always `m = 1`.
- **Sprint setting** (01 §7.2's run hold/toggle): hold by default. A toggled sprint ends after 0.3 s under 0.5 m/s, or on walk.
- **Look.** Same `Input.look` units, sensitivity and invert as in fights (the `LOOK` rows in Settings). Arrow keys turn 2.2 rad/s yaw and 1.2 rad/s pitch, read from `KEYS`, because `INPUT` folds arrows and W/S into one `UP` / `DOWN`.
- **Pointer lock.** Claimed as `explore` when no overlay is open (02 §3). The capturing click never reaches `M1`; Esc frees the cursor and opens pause (01 §6.7). Chrome refuses a new lock for about 1 s after Esc, so the claim retries on the next click.
- **Dialogue** also advances on E, so a player who talks with E can keep pressing it.
- **Prompts** show only the active device's glyph (`INPUT.usingPad`; VISUAL-PLAN §2.1, §2.7).
- **Touch** (secondary): the touch.js stick moves; a drag on the right 45 % of the screen looks at 0.006 rad/px (`src/adventure/ui/touchlook.ts` **new**, a passive listener beside touch.js's); the interaction and hop chips are `hot()` buttons; auto-follow is `high`.

## 3. Locomotion

### 3.1 Speeds and feel

| Gait | m/s | Noise radius (08 §7.1 uses these) | Notes |
|---|---|---|---|
| creep | 0.6 | 2 m | Pad, small tilt |
| walk | 1.6 | 3 m | Stealth in tall grass (visibility × 0.5, 08 §7.1) |
| run | 4.5 | 8 m | Default |
| sprint | 6.5 | 14 m | R01's 540 m path in 83 s (01: about 90 s) |
| bike (17 §4.1) | 11 | 18 m | 01, 03 |
| surf (17 §4.1) | 7 | 8 m | 03 assumption 2 |

| Parameter | Value |
|---|---|
| Accel to run; run → sprint | 22 m/s² (0 → 4.5 in 0.2 s); 9 m/s² (0.22 s) |
| Decel (stick released) | 30 m/s²: a sprint stops in 0.22 s and 0.7 m |
| Velocity turn rate | 12 rad/s (walk, run), 7 rad/s (sprint). A reversal over 150° above 4.5 m/s first skids to 1.5 m/s (+0.12 s) |
| Body facing | Follows the velocity at 14 rad/s; below 0.3 m/s it faces the input |
| Air control | 6.5 m/s², turn 4 rad/s |
| Slope | Uphill × (1 − 0.35 g), downhill × (1 + 0.1 g); g = rise per metre along the move (1 at the cliff limit) |
| Wind | The avatar takes `WIND.pushers` slot 0 (02 §7) |

| Ground (flags; 03 §5.2 materials) | Speed | Other |
|---|---|---|
| 1-6, 17, 18, 20 (grass to ruin flags) | × 1 | Footstep set per material |
| Rock 7, scree 8, sand 9, mud 10, peat 11 | × 0.9 | |
| Snow 12 | × 0.85 | |
| Ice 13 | × 1, decel 8 m/s² | 05's `slide` hazard overrides it with `Friction` (3, 1.2, 7, 140°/s) |
| Tall grass flag | × 0.9 | Rustle |
| `water` (shallow bed 21) | × 0.7, no sprint | Splash |
| `deep` | Wall unless surfing | §3.4 |
| Bramble 22, cracked rock 23, climb face 24 | Wall until `k_shears`, `k_pick` or `climb` (17 §3) | A prompt names what is needed |

### 3.2 Slopes and steps

Ground height is the bilinear height of the grid's corner heights, read like the sim's `groundAt`. `canStep(gz, x, z)` is `climbOK` in metres: lower ground always; higher ground by ≤ 0.6 m and never into a cliff cell. A ring of 8 feet at r = 0.38 m blocks any move within 41° of a foot that would climb, as `terrainMove` does, but the body slides along the ground gradient rather than an axis.

- **Steps and stairs** are ramps in the grid (a 0.3 m kerb inside one cell is a 0.6 grade). The visual root follows the physical height with a critically damped spring (ω 25 rad/s going up, a snap going down), so stair props read as steps.
- **Down:** a drop ≤ 0.35 m + v·dt snaps (`groundTick`'s walking-down rule, with more room for stairs). A drop of 0.35-0.8 m falls under G = 30 m/s² (the sim's 37.5 is too snappy for a person), showing `fall` after 0.12 s of air.
- **On a cliff cell** (shoved there), the body slides downhill at 6.5 m/s, the sim's `SLIDE`.

### 3.3 Hop, ledges and drops

| Case | Rule |
|---|---|
| Hop on flat ground | v₀ 7.14 m/s, apex 0.85 m, 0.48 s; noise 6 m |
| Hop up | A face 0.35-0.75 m high within 1.25 m along the move (or the facing, if still), with a non-cliff top and room to stand: the hop gets ≥ 3 m/s toward it and lands on top (`mantle`), clearing the cliff cell even from a walk. Higher faces block |
| Ledge of 0.8-6 m | Walking off hops down: +2.5 m/s up and ≥ 2.2 m/s outward for 0.15 s, so the body clears the face. A 3 m drop takes 0.54 s |
| Heavy landing (over 2.5 m) | 0.3 s at 40 % speed; the camera dips 0.15 m |
| Drop over 6 m, or onto a blocked, deep (not surfing) or unloaded cell | The edge is a wall |
| Coyote time, buffer | A hop pressed ≤ 0.1 s after leaving the ground, or ≤ 0.12 s before landing, still fires |
| Never | A hop crosses no wall cell and no prop circle: vertical help, not a vault |

05's "0.5 m hops" (G01's bales, G03's brackets): a 0.5 m rise inside one cell is not a cliff (`CLIFF` is a strict "more than"), so it is a walkable ramp. Gym hop faces are authored at 0.6-0.75 m.

### 3.4 Water, surf hand-off, external forces

- **Deep water without surf** is blocked by its own distance field (§4). Shoved in by a knock or gust, the avatar treads water 0.4 s, then swims at 1.8 m/s to the nearest walkable cell within 6 m, or else respawns at the last safe position behind 0.3 s fades.
- **Surf** (03 §3.3; `../COMMS/PokeArena/docs/TRAVEL.md` rides a lead that can learn Surf, else a raft). Facing deep water within 1.0 m with `save.skills.surf` shows a "Surf" prompt. Use hands the body to the `surf` `MoveMode` over 0.6 s: the mount enters the water, the avatar hops on, and the camera blends to the mode's profile. Leaving is automatic: pushing toward walkable ground within 0.8 m whose top is ≤ 1.5 m above the water dismounts with a 0.45 s hop.
- **Forces** (05 hazards): `push(vx, vz, t)` adds to velocity after intent; `slow(k, t)` (puffballs × 0.4); `friction(f | null)` (`slide`); `knock(dir)` = flinch 0.5 s, fade 0.3 s, respawn at the checkpoint, fade in 0.3 s.
- **Safe positions:** a ring of 8, taken once a second while grounded on a cell that is not cliff, water or hazard, ≥ 0.6 m from blockers.

## 4. Collision

| | Custom 2.5D solver (chosen) | Rapier (`@dimforge/rapier3d-compat`) |
|---|---|---|
| Download | 0 (≈ 600 lines in 02's adventure chunk) | v0.19.3: ≈ 2.2 MB minified, ≈ 816 KB gzipped |
| Start-up | None | Async WASM init; heightfields and colliders per streamed tile |
| Matches the sim (CLIFF and CLIMB per 0.5 m cell) | Exactly: the same `climbOK` | Approximately: slope angle plus autostep |
| Matches `adv-check` reachability (03 rule 12) | The same code runs under node | A cell fill would model a different rule |
| Determinism (fixed tick; 02 Q4) | Yes | Needs the deterministic build |
| What the extra generality buys | — | Overhangs and rigid bodies, which 03 rule 9 forbids |

**Shapes.**
1. **Ground:** the grid heightfield.
2. **Blocked cells** as signed distance fields, built per zone at load in 02's tile worker (8SSEDT, Int8 in 2 cm units, ±2.54 m; 1.3 MB for both on an 800 × 200 m route). `sdfWall` covers the `wall` flag, void and unloaded cells; `sdfDeep` covers `deep`, where walkers keep `sdfDeep ≥ r` and surfers `sdfDeep ≤ −r`. Bilinear samples give smooth normals, so sliding along a diagonal wall of 0.5 m cells does not stutter.
3. **Prop circles** come from the kit manifests: a type's `PropMeta.collider.circle` (07 §2.6) × the instance scale, hashed per block by the bake (07 §8.2) and read through `WorldQuery.colliders()` (07 §11). 06 keeps no radius table of its own; §9 hands its seed values to the manifests. The same circles become `cutBox`'s `rock` obstacles (02 §6.1, 07 §8.3), so trunks and boulders block alike in the world and in the box. Types with `collider.boxes` (fences, walls, shells) stay `wall` cells, rasterised by `tools/adv-bake.mjs` (07 §8.1 step 3).
4. **Actor circles,** rebuilt each tick: NPCs 0.45 m, hard; wild Pokemon their `hurt.json` radius ÷ 40 (it is in sim px: Pikachu 0.5 m, Lapras 1.1 m), at least 0.3 m, soft for the player (below). The follower never blocks.

07's block hash buckets the circles at 4 m; a query reads 3 × 3 buckets.

**Tick** (`move(body, want, world)`, 60 Hz):
1. Intent becomes a target velocity (gait × surface × slope × slow × soft), limited by §3.1's accel, turn and skid; pushes are added.
2. The displacement splits into substeps ≤ 0.25 m (usually 1; up to 4 for knocks and bikes).
3. Each substep: the terrain gate (centre + 8 feet) removes motion into the uphill gradient, and the soft rule (below) removes motion toward overlapped wild centres; then up to 3 push-out passes against `sdfWall`, `sdfDeep` (unless surfing), prop and NPC circles (depth = r − d along the normal); the velocity loses its component into each contact normal, so a glancing contact keeps its speed and a head-on one stops. Still overlapping a hard shape after 3 passes: the substep is reverted. A wild circle never reverts one.
4. Vertical: hop arc, ledge hop, snap, fall or land (§3.2-3.3); land events carry the impact speed.
5. Crossing a `ZoneDef.edges` segment switches `ent.zone` (0.5 m hysteresis). The solver samples only that zone's grid, so seams must match within 0.05 m (a bake check).

**Wild bodies are soft** for the player, so a herd resting on a route never walls it and never turns on a player who only brushes past (`MOVE.soft`):
- **Slow.** While the player's circle overlaps any wild circle, its target speed is × 0.5, easing back over 0.2 s after the last contact.
- **Slide.** The substep's displacement loses its component toward each overlapped wild centre, so the player slides round the body at the halved speed. Head-on (within 10° of the centre) it slides to the side with more clear room (`sdfWall` sampled 1 m to each side), the right on a tie.
- **Yield.** In the wild movers' own passes (budget below) the player is a hard circle whose push-out is capped at v · clamp(0.6 / r, 0.25, 1) m/s, with v the player's speed and r the wild radius: a Pikachu (0.5 m) steps aside at the player's pace, a Tauros (1.1 m) at 0.55 of it, an Onix (1.4 m) at 0.44.
- **Never a stop.** Soft contacts never revert a substep; a body pinned by walls or mates is passed through at × 0.5.
- **Bump.** A contact that starts while the player moves above 0.3 m/s emits `{ t: 'bumped', id, speed }` (02 §8), at most once per body per 1.5 s. 08 §7.1 adds 0.2 to that body's `noticeT`, under the 0.5 `wary` line, so brushing past a body that had not noticed you leaves it calm.
- **No herds on narrow paths.** The bake sets `nospawn` on every cell a `Path` (07 §2.2) covers, shoulders included, when its `w` is under 6 m or it has `deck: true` (every bridge, Kingpost Bridge included). 08 §5.1 then bakes no spawn point there, and 08's member placement, wander targets, graze holds and sleep spots skip `nospawn` cells. Wild bodies still walk across such paths.

**Authoring rules** (checked by `adv-bake`): passages ≥ 1.0 m between blockers (2r + 0.24 m); doors 3.2 m (01 §8); NPC spots ≥ 1.0 m from walls; no spawn point on a narrow-path or deck cell (above).

**Budget:** the player ≤ 0.1 ms a tick; 24 wild and 16 NPC movers on the same solver (2 passes, no hop rules) ≤ 0.4 ms, inside 02's 1.5 ms tick.

## 5. Interaction

```ts
interface Interactable {                  // NPCs (02 ZoneDef.npcs), ZoneDef.objects (new), shores, the follower
  id: string; kind: 'npc' | 'object' | 'pickup' | 'shore' | 'partner';
  at: [x: number, y: number, z: number]; r: number; top: number;   // body radius; prompt height above `at` (m)
  reach: number;                          // m beyond r: npc 1.4, object 1.2, pickup 0.9, counter 2.2, shore 1.0, partner 1.6
  verb: 'talk' | 'read' | 'take' | 'use' | 'surf' | 'check' | 'open';
  hold?: number;                          // seconds to hold (05 G06's wheels: 1)
  face?: boolean; prio?: number;          // the NPC turns to the player; story 3, npc 2, pickup 1, other 0
  when?: string; script: string;          // 02 §12 expression and script id
}
```

**Selection** (60 Hz, at most 40 candidates from the spatial hash):
- **Range:** horizontal distance ≤ r + reach + 0.38 m, |dy| ≤ 1.5 m, and no `wall` + `stops shots` cell on the grid line between.
- **Cone:** the avatar's facing ± 50°, or, while standing still, the camera's forward ± 35°.
- **Score** = d / reach + 0.6 · angle / cone − 0.2 · prio; the current pick gets −0.25 of hysteresis. The prompt shows after 0.1 s of a stable pick and hides 0.15 s after losing it. One prompt at a time.

**Prompt.** `zaWorldPrompt` **new** in `za-theme.js`, built only from kit tokens: a `hudSlab` chip (r 4, 40u high) at `toScreen(at + top + 0.3 m)`, holding the device glyph (`icon('key_e' | 'xbox_a', …, 28u)`) and the verb in `ZA.fB(19u)`, the HUD prompt size in VISUAL-PLAN §1.3. It stays 48u inside the screen edge, and a target behind the camera docks it at bottom centre (y 700u). Hold objects fill an `accent` ring round the glyph. On touch the chip is a `hot()` button.

**Activation.**
1. The avatar brakes over 0.15 s and turns to the target at 10 rad/s, with head look-at through `AvatarDrivers`. An NPC with `face` turns toward the player over 0.3 s (12 §1.2, 13 §2.8).
2. The avatar plays `interact` (objects) or `pickup` (take); to talk it stays in `idle` with look-at, since the player is silent (04 S3).
3. The script runs; a foreground script locks input and camera (02 §12). A Use press during the turn is ignored, not queued.

## 6. Camera

### 6.1 Director

`src/adventure/camera/director.ts` **new** owns 02's single `PerspectiveCamera` (near 0.1, far 600) outside fights. Each rig outputs a `CamPose { pos, look, fov }`, the top active rig wins, and `CameraBlend` bridges every switch (02 §5.2: cubic in-out from the recorded outgoing pose).

| Rig | Active when | Blend in / out |
|---|---|---|
| explore | The default outdoors and in large halls | — |
| room | The avatar is in a `ZoneDef.rooms` box | 0.45 / 0.45 s |
| mode | Surf, bike, ride, fly: a `CamProfile` patch on explore | 0.6 s |
| lock | A wild Pokemon is targeted | 0.35 / 0.35 s |
| talk | A `say` / `ask` with no scripted shot, from an `npc:*` speaker within 6 m (12 m in a `spotted` thread, 12 §2.2): `CutCam` plays 13 §2.8's `over` | 0.6 / 0.6 s (13 §2.8) |
| shot | A script `cam` op: `CutCam` evaluates the `ShotDef` (13 §6.3) | The op's blend; back on `['cam', 'game', t]` in `t` s, or in 0.6 s at the script's end |
| battle | `battleIn` … `battleOut`: `TPSCamera` | 0.6 / 0.6 s (02) |

Under `ZA.calm` (prefers-reduced-motion), talk and shot blends become cuts (04 §8) and auto-follow drops to `low`.

**Frame order.** Look input integrates yaw and pitch in `preUpdate`, so the movement basis uses the previous frame's yaw. The boom is solved in `present(alpha)` from the interpolated avatar, so the camera never judders against the 60 Hz tick.

### 6.2 Explore rig

| Item | Value |
|---|---|
| Pivot | Smoothed feet + 0.82 × avatar height (1.84 m): `CamTgtHead`'s rest height, never the live locator, so walk bob never moves the camera |
| Pivot height filter | Grounded: spring ω 8 rad/s. Airborne: takeoff ground + 0.3 × the hop height, resynced over 0.25 s after landing |
| Look point | Pivot + 0.25 m up + velocity × 0.25 s (≤ 1.2 m ahead) |
| Distance | 7 m; wheel 3.5-10 m in 0.6 m steps, eased at 8/s; + 0.18 m per m/s above 6.5 |
| Pitch | 0.28 rad (`TPSCamera.reset()`'s value); range −0.35..1.1 (02) |
| FOV | 55°, + 1° per m/s above 6.5, capped at 62° (TPS `baseFov`) |
| Auto-follow | After 2.5 s (mouse) or 1.0 s (pad) without look input, above 2 m/s and within 135° of behind: `yaw += Δ · (1 − e^(−dt·k·v/4.5))`, k = 0.6 (low, mouse default) or 1.4 (high, pad default); Settings: off / low / high |
| Pitch return | After 4 s without look input while moving: toward 0.28 + 0.3 × the downhill grade, ≤ 0.25 rad/s |
| Recentre | Target with no candidate: yaw behind the facing, pitch 0.28, in 0.25 s |
| Zone profile (`ZoneDef.cam` **new**) | Dungeons: 3-7 m (5.5), pitch −0.2..0.75, ceiling at the wall top − 0.5 m (≤ 6 m over the avatar's ground). Gym halls: 3.5-8.5 m (6.5), ceiling at hall height − 1 m |

**Collision** (02's sphere-cast, r 0.25 m):
1. March the boom from 0.6 m out in 0.25 m steps. A point hits when it is under ground + 0.35 m, within 0.25 m of a `stops shots` wall cell (`sdfWall`; fences under 1 m are passed and dissolved), above the profile ceiling, or under a water surface + 0.3 m (`ZoneDef.waters`). Outside a dungeon zone counts as tall wall, so the lens never leaves a cave through its zone box.
2. Boom = `min(cast − 0.1, eased)`: it pulls in at once and lets out at 3/s, never under 1.4 m. A shortened boom rises up to 1.2 m and tilts down up to `TILT` (0.35 rad), as `clampBoom` does.
3. Whiskers at yaw ± 0.45 rad (60 % length, 15 Hz): when the main boom is cut by more than 30 % and one whisker is clear, yaw drifts toward it at 0.8 rad/s, only while moving with no look input for 0.5 s.
4. Below a 1.8 m boom the avatar fades: `setFade(fx, 0.25 + 0.75 · smoothstep(1.2, 1.8, boom))`.

**Occlusion.** Outside fights the rig sets `LENS` each frame: `on` 1, `cam` = the lens, `focus` = the avatar's chest (pivot − 0.5 m), `rFocus` 0.85, `grass` = max(3.5, flat distance − 0.6), `foot` 0.6, `shell` 0. Zone props get the masks `maskNearProps()` gives arena props, through a `maskProp()` export from `kit.ts`. People use `TrainerView.visibility()`'s test (exported as `lensFade()`, 09 §10.2): NPCs fade to 0. The follower fades only to 0.35 while it stands between the lens and the avatar, so a partner at heel never hides you. It keeps its shared party body (18 §7) and fades through 09 B9's per-object `fade` uniform, read from `object.userData.fx`; `setFade()` then swaps its opaque meshes to the blended twins that `toon.ts` caches once per material, so every copy of a species shares them. Party bodies have their twins warmed at load (02 §5.4), so a lead swap builds nothing for the fade, and an evolution only the new species' shared twins, once (`prepFade()` with its warm-up).

### 6.3 Rooms (in-place interiors)

```ts
interface RoomCam {                  // ZoneDef.rooms (new)
  id: string; box: [x0: number, z0: number, x1: number, z1: number];
  yaw: number; pitch?: number; dist?: number; fov?: number;   // defaults 0.9 rad (02), 6 m, 50°
  clamp?: [number, number, number, number];                     // where the pivot may go; default: box inset 1 m
  fade?: string[];                   // meshes dithered out while active; default: the roof and the wall the lens looks through
}
```

- The rig takes over 0.3 m inside `box` and lets go 0.3 m outside it; the pivot is clamped to `clamp`, so a small room is framed whole. 6 m at 0.9 rad (02 had 4 m) shows the avatar at about 25 % of the screen and an 8 × 6 m room whole.
- Look input only nudges (± 0.2 rad yaw, ± 0.1 rad pitch) and springs back in 0.6 s; the wheel moves ± 1 m.
- **Direction hold.** After any rig switch, movement keeps the old basis while the stick stays within 30° of its direction at the switch (at most 3 s), so walking through a door never reverses your heading.

### 6.4 Talk, lock, shots, battle

- **Talk.** One framing: 13 §2.8's `over` shot, `{ k: 'over', from: 'player', to: <speaker> }`, played by `CutCam` (13 §6.3). 13 owns its offsets, FOV, head-framing test and 0.6 s blends; 06 sets no talk-shot numbers of its own.
  - It runs for a `say` or `ask` with no scripted shot from an `npc:*` speaker within 6 m, or 12 m in a trainer's `spotted` thread (12 §2.2). Signs and objects keep the explore rig.
  - **Fallback** (06's, tested when the shot starts and at each change of speaker). The shot fails when §6.2's sphere-cast from the player's `CamTgtHead` to its lens is cut, or when 13 §2.8's head test fails. A failed shot mirrors to the other shoulder (`side` = −`side`). With both sides failed, the talk rig stands down: explore pulls its boom in to 4 m and eases its yaw behind the avatar's facing, which now points at the speaker, over 0.6 s.
  - When the run of boxes closes, explore resumes from its pre-talk yaw and distance over 0.6 s (13 §2.8).
- **Target lock** (wild Pokemon only). Who can be targeted and sent out at belongs to 09's `battle/engage.ts` (≤ 25 m and ± 35° of view centre; send-out within 18 m). This rig frames the lock:
  - Yaw eases toward the avatar → target bearing at 6/s and pitch = clamp(0.42 − 0.012 d, 0.14, 0.42), both from the TPS lock; the avatar sits 0.6 m left of centre.
  - Mouse ≥ 40 px sideways within 0.25 s, or a right-stick flick past 0.7, switches to the next candidate on that side. Target again cycles, then releases.
  - The lock breaks at 30 m or after 1.5 s without a clear grid line. Reticle and tag: 08 §8.4.
- **Shots** (`ZoneDef.shots: Record<string, ShotDef>`, 13 §6.3, widening 04's `{ pos, look, fov }`). The shot rig is 13's `CutCam`; 06 adds no shot shape. A `dolly` covers a moving shot such as S00's push-in (`r02.cold`), and a `follow` a shot that tracks an actor.
  - `['cam', id | ShotDef, t]` blends to the shot in `t` s (0 = cut). `['cam', 'game', t]`, 14 §5.2's token, hands back to the explore or room rig early, blending over `t` s.
  - At a scene's `unlock` or `end`: yaw behind the avatar's facing, pitch 0.28, a 0.6 s blend. A skip (hold Start 1 s) cuts. While a foreground script holds the lock, the avatar brakes to a stop over 0.15 s unless the script moves it.
- **Battle.** `battleIn`: the director records the explore pose, `TPSCamera.reset()` faces the foe, and `CameraBlend` eases over 0.6 s along 09 §7's spherical path. `battleOut`: explore takes the TPS yaw, the TPS pitch clamped to −0.35..1.1 and its own last distance, over 0.6 s. Gym and League fights fade instead (02 §6.3).

### 6.5 Relationship to `src/battle/camera.ts`

- **One camera object:** `TPSCamera(aspect, cam?)` (02 §14 item 9) takes the overworld camera.
- **Shared helpers:** `camera.ts` exports `angDiff`, `smooth01`, `TILT`, `clampBoom`, `keepClear(tgt, want, ground = groundY)` and `rayGround(o, d, max, ground = groundY)`, plus a new pure `camMove(yaw, mx, my)` that `moveVec()` calls. The explore rig passes the zone grid's height function. Battle behaviour does not change.
- **Same conventions** (yaw, pitch sign) and the same `Input.look`, so look feels identical when a fight starts. Explore never runs in `battle` and TPS never outside it; `CameraBlend` is the only bridge.
- **Shake:** once the planned trauma shake ships (`docs/improve/game-feel.md` §4.6), heavy landings add 0.15 trauma. Until then the overworld has none.

## 7. Avatar animation

`src/adventure/actors/avatar-anim.ts` **new**, on the customiser's `AvatarBody`:

```ts
class AvatarAnimator {
  constructor(body: AvatarBody, meta: Record<string, ClipMeta>);
  locomote(v: number, yawRate: number, accel: number, mode: BodyMode, grounded: boolean): void;
  play(name: string, once = false, fade = 0.2, mask: 'full' | 'upper' = 'full'): void;   // TrainerModel-compatible
  busy(k = 0.75): boolean;
  lookAt(p: Vector3 | null): void;    // AvatarDrivers head look-at: at most 1.0 rad yaw, 0.5 rad pitch, at 6 rad/s
  update(dt: number): void;           // mixer → twist drivers → lean
  onStep?: (foot: 0 | 1) => void;     // from ClipMeta.contacts: footsteps, splashes, grass rustle
}
interface ClipMeta { dur: number; loop: boolean; speed: number; phase0: number; contacts: [number, number] }   // speed: m/s at rig scale 1
```

| State | Enter (fade) | Leave (fade) | Clips |
|---|---|---|---|
| Idle | v < 0.2 for 0.08 s (0.25 s) | v > 0.3 (0.15 s) | `idle`; `idle_fold` after 12 s standing still |
| Move | v > 0.3 | — | The walk / run / sprint blend below |
| Air | Hop, ledge, or 0.12 s off the ground (0.08 s) | Grounded | `hop_start` → `hop_air`; `mantle` for a hop up; `fall` |
| Land | Grounded after more than 0.25 s of air (0.05 s) | 60 % through the clip (0.15 s) | `hop_land` at rate 1.2, or 0.8 when heavy |
| Interact / Pickup | Use accepted (0.15 s) | Clip end | `interact`, `pickup` |
| Throw | Send-out or ball (0.1 s) | Clip end | `throw`; masked to the upper body while v > 0.5. At send-out the controller brakes to 0 in 0.2 s |
| Knock | `knock()` (0.05 s) | Respawn | `flinch` |
| Swim / Mounted | Mode change | Mode change | `swim_idle`, `swim`; `ride_*` (17 §4.7, 18 §6.5) |
| Scripted | An `anim` op, or `TrainerReactions` in fights | Clip end | Any clip by name |

**Locomotion blend.**
- The three loops share one normalised phase φ, with left-foot contact at 0 (from `phase0`). Each frame `φ += dt · Σ wᵢ·rateᵢ / durᵢ`, and each action's time is φ · durᵢ (`setEffectiveTimeScale(0)`, weights through `setEffectiveWeight`).
- Weights: walk = smoothstep(0.1, 0.6, v); walk → run by smoothstep(2.2, 3.6, v); run → sprint by smoothstep(5.0, 6.2, v).
- Rates = v / (speed × 1.635, the world scale), clamped to 0.75-1.3.
- Lean, on the body root about the feet: roll = clamp(0.02 · yawRate · v, ± 0.15 rad); pitch = clamp(0.012 · accel, −0.08, 0.1).
- `throw_upper` is cut from `throw` at load, keeping `Spine2` and its children.

**Clips.** This section adds sprint, hop, mantle, pickup, fall and swim to 01 assumption 1's list. Phase 0 retargets Quaternius CC0 clips already on disk through `tools/build-trainers.py --rig gf` (`docs/customiser/animation.md` §7); Phase 3 maps native Let's Go clips through `tools/avatar/clipmap.json`.

| Avatar clip | Phase 0 source | Note |
|---|---|---|
| walk / run / sprint | UAL1 `Walk_Loop` / `Jog_Fwd_Loop` / `Sprint_Loop` | In place: `Waist` x/z translation stripped |
| hop_start, hop_air, hop_land, fall | UAL1 `Jump_*` | Exact names unverified |
| mantle | UAL2 `ClimbUp_1m_RM` | Root motion stripped and retimed to 0.32 s; the controller drives the arc |
| interact, pickup | UAL1 `Interact`, `PickUp_Table` | The pickup may need a ground-level variant |
| talk (NPCs) | UAL1 `Idle_Talking_Loop` | |
| swim_idle, swim | UAL1 `Swim_*` | |
| idle, idle_fold, throw, command, flinch, cheer, yes, sad | The existing 8 | |

`public/avatar/clips.json` **new** holds each `ClipMeta`, with `speed` measured at bake from foot speed in stance. About 12 new clips at ≈ 40 KB fit the customiser's 1.5-1.8 MB rig-and-clips line. NPCs use the same animator without hop, mantle or lean.

## 8. Data and interfaces

`tune.ts` holds §2-§7's numbers: `MOVE` (gaits, accelerations, turn rates, r 0.38 m, height 2.1 m, `CLIMB`, `CLIFF`, `SNAP`, `G`, hop and ledge limits, timings, and `soft`: wild contact × 0.5 eased over 0.2 s, yield 0.6 / r clamped to 0.25-1, head-on 10°, one bump per body per 1.5 s) and `CAM` (§6.2, rooms, blends; the talk and scripted shots keep 13's numbers). `move.ts` and its distance-field builder import nothing from three or the DOM (02 §2), so `adv-check` runs them under node.

```ts
type Gait = 'idle' | 'creep' | 'walk' | 'run' | 'sprint';
type BodyMode = 'ground' | 'air' | 'swim' | 'surf' | 'bike' | 'ride' | 'fly' | 'climb' | 'script' | 'battle';
interface PlayerBody {                      // replaces 02 §7's Entity.body for movers
  r: number; vx: number; vy: number; vz: number; gz: number; grounded: boolean; mode: BodyMode; gait: Gait;
  facing: number; airT: number; coyote: number; hopBuf: number; lock: number;   // lock: seconds of scripted or transition control
  push?: { vx: number; vz: number; t: number }; slow?: { k: number; t: number }; friction?: Friction;
  safe: { x: number; y: number; z: number; zone: string }[];                    // ring of 8
  noise: number; stealth: boolean;
}
interface Friction { accel: number; decel: number; top: number; turn: number }
interface Intent {                          // sampled once a frame in preUpdate; edges latched until a tick consumes them
  mx: number; mz: number; mag: number; gait: 'walk' | 'run' | 'sprint'; hop: boolean;
  use: 'none' | 'press' | 'hold' | 'release'; target: boolean; send: boolean; ball: boolean; lead: number | null;
}
interface MoveMode {                        // src/adventure/actors/modes/*.ts; 17 §4.1 owns surf, bike, ride, fly, climb
  id: BodyMode; cam: Partial<CamProfile>;
  canEnter(p: Player, probe: { cell: number; dir: Vec2 }): boolean;
  enter(p: Player, from: BodyMode): number; exit(p: Player, to: BodyMode): number;   // hand-off seconds (input ignored)
  tick(p: Player, i: Intent, h: number): void;
}
interface CamProfile { dist: [min: number, def: number, max: number]; pitch: [min: number, max: number]; fov: number; pivot: number; ceil?: number; follow?: number }
interface ZoneDefControllerFields {         // added to 02 §9's ZoneDef; `shots` stays 13 §6.3's Record<string, ShotDef>
  cam?: Partial<CamProfile>; rooms?: RoomCam[];
  objects?: Omit<Interactable, 'kind'>[]; waters?: { y: number; box: [number, number, number, number] }[];
}
type BumpedEvent = { t: 'bumped'; id: string; speed: number };   // §4's soft contact; joins 02 §8's AdvEvent; 08 §7.1 reads it
declare class Player {                      // src/adventure/actors/player.ts (new)
  body: PlayerBody; anim: AvatarAnimator;
  inject(i: Intent): void;                  // bots and tests (05's course bot)
  moveTo(path: Vec2[], gait: 'walk' | 'run'): Promise<void>; face(t: Actor | number): Promise<void>;   // script ops
  knock(dir: Vec2): void; push(vx: number, vz: number, t: number): void; teleport(zone: string, p: Vec3, yaw: number): void;
  readonly trail: { x: number; y: number; z: number; t: number; hop?: boolean }[];   // every 0.3 m, 64 entries: the follower's input
}
```

Prop collider radii are not 06 data. Each kit manifest's `PropMeta.collider` (07 §2.6), keyed `<kit>:<type>` (07 §12), is the only source for the solver, the bake and `cutBox`; §9 hands 06's seed values to those manifests.

## 9. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/battle/camera.ts` | §6.5's exports and `camMove()`; the optional camera argument (02 item 9). Battle behaviour unchanged |
| `src/game/input.ts` | `rawPad()`: edges for L3 (button 10), R3 (11), D-pad up / down (12, 13); `Input.claim` (02) |
| `src/battle/arenas/kit.ts` | Export `maskProp(material, kind)` out of `maskNearProps()` |
| `src/world/lens.ts` | Comment only: outside fights the explore rig sets the uniforms |
| `src/battle/trainer.ts` | `TrainerReactions` drives any `{ play, busy, update }` (02 item 10), so `AvatarAnimator` qualifies |
| `src/engine/toon.ts` | Nothing beyond 09 B9's per-object uniforms (09 §10.2), which the follower's fade (§6.2) relies on |
| `public/ui/za-theme.js` | `ZK` gains `key_c`, `key_m`, the arrow caps VISUAL-PLAN plans, and `mouse_mid`; new `zaWorldPrompt(x, y, glyph, verb, hold01)` |
| `tools/build-trainers.py`, `tools/avatar/clipmap.json` | §7's clips and `clips.json` |
| `tools/adv-bake.mjs` | Checks passage width, seams and tagged hop faces (0.6-0.75 m); sets `nospawn` on narrow-path and deck cells (§4). Prop circles are 07 §8.2's, from the kit manifests |
| `tools/adv-check.mjs` | §10's pass; the reachability fill imports `canStep`, `hopUp` and `ledge` from `src/adventure/world/move.ts` |
| `content/adventure/kits/{nature,nature-x,lg,arena}.kit.json` (07 §2.6) | Seed `collider.circle` values, m at scale 1: `nature:Tree_1` 0.35, `nature:Pine_1` 0.3, `nature-x:Twisted_Tree_1` 0.4, `nature:Rock_Medium_1`-`_3` 0.6, `lg:boulder` 1.1, `lg:streetlight` 0.15, `lg:sign` 0.2, `arena:stack_c` 0.75, `arena:basalt_column` 0.5. From then on the manifests own them |
| 01 §2.1, 09 assumption 5, 10 §2, 15 §2.1, 22 §8 | "The controls section" → 28 §4.1 |
| 02 §5.2 | Explore 7 m (3.5-10); rooms 6 m; occlusion through `LENS` plus per-building roof fades, not a per-instance fade attribute |
| 02 §7, §8, §9, §12 | `Entity.body` → `PlayerBody` (mode and gait split). `AdvEvent` gains `bumped` (§4). `ZoneDef` gains `cam`, `rooms`, `objects`, `waters`. `move` runs at 1.6 / 4.5 m/s; `cam` hands back with `'game'` (14 §5.2); `face` turns at 10 rad/s |
| 03 §3.3, assumption 2 | Hop faces ≤ 0.75 m, ledges 0.8-6 m, drops over 6 m blocked; the 6.5 m/s "run" is the sprint. "The controls section sets the hop height" → 06 §3.3 |
| 05 §1.2, assumption 4 | Hop faces 0.6-0.75 m; `slide` is a `Friction`; a knock is `Player.knock()` |
| 07 §8.1 step 6 | `nospawn` also goes on the cells of a `Path` with `w` < 6 m or `deck: true`, shoulders included (§4) |
| 08 §5.1, §6.2, §7.1 | Spawn points, member placement, wander targets, graze holds and sleep spots skip `nospawn` cells. The `bumped` one-shot is §4's soft contact and adds 0.2 `noticeT`, not 0.6 |
| 13 §2.8, §6.2 | After the other shoulder, the talk fallback is the explore rig pulled in to 4 m (§6.4), not a wide side shot. The `cam` op hands back with `'game'` (14 §5.2), not `'release'` |

## 10. Checks and budgets

`tools/adv-check.mjs`, controller pass (node, no three):
1. **Reachability parity.** A bot injecting 10,000 random intents per slice zone never stands in a cell the flood fill calls unreachable.
2. **Tunnelling.** At 12 m/s into 1-cell walls from 1,000 angles, nothing passes.
3. **Ledges.** Every ledge hop lands on a walkable, non-deep cell; with 03 rule 12, no pocket lacks an exit.
4. **Camera.** Over 2,000 random explore poses per slice zone, the lens never ends under ground + 0.3 m or in a tall wall cell, and the avatar is unfaded in ≥ 95 % of route poses and ≥ 85 % of town poses.
5. **Rooms.** Every `interior` cell lies inside a room box.
6. **Herds.** No spawn point lies on a narrow-path or deck cell. A bot running along R01's main path through a passive group of 6 placed across it never drops under 0.4 × run speed (1.8 m/s) and passes within 1.5 × its clear-path time.

**Budgets:** controller plus camera ≤ 0.15 ms a frame; distance-field build ≤ 20 ms per zone, in the worker; no allocations per tick.

**Manual pass** (1536 × 864; pad-only and keyboard-and-mouse-only, 01 §10): R01 end to end, G01's Loft Run, every Brambleford house. A sprint stops within 0.8 m, and the lens never shows the inside of a house wall.

## 11. Edge cases

- **Load or hot reload inside a blocked cell** (02 §13): a spiral search of up to 24 cells, as `ADVB.clamp` does, else the zone's `spawns.default`.
- **Neighbour not yet loaded** (streaming behind at bike speed): its cells are walls until it is resident. The avatar never falls into void.
- **Fell out of the world** (y < ground − 2 m, or no ground under it): respawn at the newest safe position.
- **Low frame rate:** `FixedLoop.MAX` (4 ticks a frame) slows the game below 15 fps instead of tunnelling, and substeps cap travel at 0.25 m.
- **Script `move` blocked for 2 s:** snap to the target under a 0.2 s fade, with a dev warning.
- **NPC in a doorway:** NPC routines step aside when the player is within 1.2 m ahead, and an NPC never stops in a passage narrower than 2 m.
- **Wild body pinned in a passage** (walls or mates behind it): the player passes through it at × 0.5 rather than stopping (§4), and it bumps at most once per 1.5 s.
- **Ambush mid-hop:** `battleIn` waits for the landing (≤ 0.5 s) before `FieldBattle.begin()`.
- **Dialogue opened while sprinting:** brake over 0.15 s, then turn.
- **Pointer lock refused** (iframe, browser policy): arrow-key look, auto-follow high, and a "Click to look" prompt.
- **A hop-up face the follower can't climb** (the sim's 0.6 m climb rule): the trail's `hop` flag lets the follower make the same hop.
- **Hidden tab:** no ticks; the camera holds still.

## Assumptions

1. 02's grid, `FixedLoop`, `CameraBlend`, `Input.claim`, `focus.suppressHeld()` and tile worker are built as designed.
2. Water bodies have flat surfaces, given per zone in `ZoneDef.waters` (added here; 02's grid stores only beds).
3. The customiser's Phase 0 rig ships §7's clips with in-place locomotion. The exact UAL `Jump_*` and `Swim_*` names are unverified, since `docs/customiser/animation.md` lists them with wildcards.
4. The rest height of `CamTgtHead` is near 0.82 × body height; if not, the rig measures it at load.
5. The Rapier figures are DepScope's for version 0.19.3, listed 2025-11-05; nothing was downloaded.
6. Chrome refuses a re-lock for about 1 s after Esc.
7. The sim's `TUNE.TERRAIN` stays as imported (CLIFF 20 px, CLIMB 24 px).
8. 09 B9's per-object toon uniforms land (09 assumption 3 gates them), so the shared follower body fades alone. If that gate fails, the follower takes 09's fallback like every other body.
9. 13's `CutCam` and `ShotDef` (13 §6.3) are built as designed; the talk and shot rigs add only their triggers and §6.4's talk fallback.

## Open questions

1. Explore default distance: 7 m (here) or 02's 5.5 m? And should mouse auto-follow default to low (here) or off?
2. Sprint without stamina (here), or a stamina meter?
3. Hop anywhere (here), or only at hop faces and ledges?
4. Drops: a 6 m cap (here), or any height with a heavy landing?
5. Surf by prompt (here), or by walking into deep water?
6. Pad Back opens the map (01), but touch's RIDE button also sends `BACK`. Is reading `BACK` as ride on touch only acceptable?
7. A crouch or sneak state for the sneak throw (it needs a new clip), or is walking in tall grass the sneak (here)?
8. Gym hop faces at 0.6-0.75 m instead of 05's 0.5 m?
9. Wild bodies are soft (here). Should bodies with a `hurt.json` radius of 1.25 m or more (Onix 1.4 m, Steelix 1.6 m, Gyarados 2.3 m) stay hard, so the avatar never visibly passes through one, at the cost of a resting one closing a narrow path?
10. Houses: fixed-yaw rooms (here), or free orbit with a Settings toggle?
