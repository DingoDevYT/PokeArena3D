# Adventure mode, section 18: Following partner and riding

Section 18 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day against 17 (field abilities), whose numbers, inputs and meter it now takes. It covers the party lead that follows you (movement, idling, reactions), light interactions, NPC partners, and the Pokemon you ride, surf on and fly on: who can carry you, where you sit, the clips both bodies need, and the costs. "01"-"29" cite those sections; **new** marks names that do not exist yet.

**Ownership.** 06 owns the avatar controller, `Player.trail` and the camera director. 17 owns skill gates, prompts, terrain cells, surf entry and exit, flight rules, and the bike, ride, surf, fly, glide and climb `MoveMode`s (`src/adventure/actors/modes/*.ts`) with their speeds, inputs, jumps, `CamProfile` patches and the timing meter (`FIELD`, 17 §7). Where this section quotes those numbers, 17 wins. 09 owns fight hand-off, 11 friendship, 13 barks, 21 saves. This section owns the follower and the mount bodies: who can carry you (§6.1, the roster 17 §4.5 takes), the seat, scale and rider, and how both bodies show 17's motion. `src/data/adventure/mounts.json` is one file shared with 17 (§6.3).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| F1 | Follow model | 2D `ADVF` (breadcrumb goal, chase, keep-out, idle plans, moods) in metres on 06's `Player.trail` | Owner-approved; one mood model |
| F2 | Heel slot | Path distance D by size, plus a side offset away from the lens | Straight behind is the camera line |
| F3 | Catch-up | Out of view: silent teleport. In view: ball recall and send-out | No visible pop |
| F4 | Gait | `src/battle/gait.ts` (02 §14 item 8) takes `BATTLE_GAIT` (today's constants) or `FIELD_GAIT`; rates from a measured stride | Battle unchanged (P1) |
| F5 | Grade B walkers | Body-level styles on the `body` / `spin` pivots; no new leg clips | 01 §6.1; 542 species |
| F6 | Field idle | `Wait` if present (91 of 112 Grade A), else `Idle` | `Idle` is the battle stance |
| F7 | Size | Four classes. Too big for a room: waits at the door; for a door zone: rides in its ball | Gyarados (r 2.3 m), 3.2 m doors |
| F8 | Mount body | The lead carries you (ride, surf, fly); the raft is a prop | 0 MB, nothing to warm |
| F9 | Ground mounts | A `mounts.json` row with `ride` ∩ `ADVP.RIDERS` (or the row's `ride`) ∩ has `Run_Loop` ∩ valid seat | 01 §6.1: swap out, don't patch |
| F10 | Seat | `findSeat()` from the skinned mesh, on a spine bone, is the default; the species' `mounts.json` row (one schema with 17, keyed by species) may override `seat`, `scale`, `pose`, `attitude` | As `findMouth` / `findHead` |
| F11 | Ride scale | Mount `Model.root` × 1.0-1.5 while ridden; a row's `scale` replaces the formula | Battle scale puts a 2.24 m trainer on a 1.0 m back |
| F12 | Rider | Not parented; copied from the seat each frame | Parenting inherits the scale |
| F13 | Feel | 17's `ride` and `fly` modes and `FIELD.RIDE / FLY / METER` (17 §4.1, §4.2, §7). `ADVMT` is ported once, as `src/adventure/actors/modes/meter.ts` and those modes; this section shapes only the bodies' response | 17 owns speeds: one port, one set of numbers |
| F14 | Bouldering | 17 F3: climb faces are the avatar's (`climb` mode); the 2D `boulder` kind is a mount perk whose jumps land on faces ≤ 1.5 m | 03 Q7, answered by 17 |
| F15 | Fights | Dismount in 0.45 s (17 §10), inside 09's 0.6 s countdown; the mount is adopted in place | 09 B8 |
| F16 | Inputs | 17 §4.1's: tap F / X rides a lead that can carry you, else the bike; hold F / X 0.4 s flies; spurs on Shift / B; the jump on Space / LB | 06 §2's sprint and hop buttons; 17 owns the modes |

## 1. What it plugs into

- **Bodies.** `spawnModel()` → `Model { root, body (feet pivot), spin (mid pivot), anim, eyes, fx, height, radius, flying }`; `flying` = the idle hovers over 0.05 H. `canHover()` mirrors `battle.js` `grounded()` (L145).
- **Today's gait.** `MonView.update` (`src/battle/mon.ts` L184-276): walk/run choice, retiming, the gaitless bob, flyer pitch and bank; `measureSpecies()` (L482).
- **Anchors and rigs.** `findMouth` / `findHead` / `findBack` (`src/battle/anchor.ts`). SV rigs: `EffCenter01` / `EffFoot0n` (37 of 112) or `waist / hips / spine_0n`. HOME rigs: `Origin, Waist, Hips, LThigh, LLeg, Spine1-2, Neck, Head`.
- **Generated clips.** `procClips()` (`procRig.ts`), used only for clip-less Pokemon-3D-api files.
- **2D modules** (02 §14 item 17): `ADVF`; `ADV_FOLLOWER` (167 lines, 11 tones, 8 "doing" kinds); `ADVP.RIDERS / RIDE / rideSpeed / rideBest / rides / flies / mountNo`, whose kinds 17 F2's import patch renames to 03's `Skill` ids; `ADVMT`, ported by 17 (§4.1-4.2), not here.
- **Designs:**
  - 06's `Player.trail` (a crumb every 0.3 m, 64 entries, `hop` flags), `move.ts` solver, `Interactable` kind `partner` (1.6 m), `MoveMode` and `CamProfile`;
  - 02 §7's follower system (60 Hz); 09 B8 and B9; 10's `absorb()` / `emerge()`;
  - 11 §7.1 (`party[0]` is the lead); 12 §5.5 (at most 4 NPC partners);
  - 17's bike, ride, surf and fly modes, `FIELD` (17 §7), the meter (`src/adventure/actors/modes/meter.ts`, 17 §4.2), Stay (17 §4.3) and its follower table (17 §4.5); 21 §2.3's `AdvPos.mode`.

## 2. Overworld locomotion quality

### 2.1 What each grade has

Counted with `loadSvIndex()`'s rules on the shipped `public/models/{sv,p3d,home}/index.json`:

| Source | Species | Field clips | Overworld walk |
|---|---|---|---|
| A: SV rip | 112 | Walk_Loop, Run_Loop, Idle, Happy, Hurt (all); Wait 91; Roar 85; Sleep 76 | Native, but at the wrong rate |
| Blender walk (Venusaur, Blastoise, Rhydon `HOME_CUSTOM`; Pikachu) | 4 | Walk_Loop, Run_Loop | Native |
| C: Pokemon-3D-api own clips / `procClips()` | 49 / 75 | Trinity set / generated | Native / passable |
| B: HOME rig | 731 | Idle, Roar, two attacks | **No legs.** 189 hover (fine); 542 walk: 140 under 1.2 m, 228 at 1.2-1.8, 149 at 1.8-2.4, 25 larger |

### 2.2 Why the battle layer fails

**Grade B.** The gaitless walker bobs `|sin φ|·0.03 H`, rolls `sin φ·0.05` and leans `min(0.025 v, 0.12)`, with φ advancing π per 0.32 H. The idle plays at up to 1.675×. Bobs per second (v / 0.32 H):

| H | walk 1.6 m/s | run 4.5 | sprint 6.5 |
|---|---|---|---|
| 1.0 m | 5.0 | 14.1 | 20.3 |
| 1.6 m | 3.1 | 8.8 | 12.7 |
| 2.4 m | 2.1 | 5.9 | 8.5 |

At run speed that is 2-3× an animal's trot: a body that skates and vibrates. Fights hide it (short strafes; the camera watches the attacks); a follower is on screen for hours.

**Grade A.** Rates assume native speeds of `2.4·√(H/2)` (walk) and `4.6·√(H/2)` m/s (run), clamped to 0.6-1.9. A sprinting Pikachu wants 1.95, and any clip off the guess slides.

### 2.3 `FIELD_GAIT`

**Measured stride (A, Blender, C).** `measureStride(mod)` **new**, cached in `measures`, samples each loop at 32 frames.
- **Feet:** the `EffFoot*` locators, else bones whose lowest point is under 0.08 H.
- **Stance:** a foot within 0.02 H of its minimum.
- **Native speed:** the median horizontal foot speed relative to the root during stance.

Rate = v / stride, clamped to 0.6-2.2; ridden, to the `mounts.json` row's `rate` (default the same [0.6, 2.2], 17 §4.5). It runs above 1.35 × the walk stride and walks below 1.15 ×. Stance starts drive dust and footsteps.

**Body styles (B walkers)**, on `body` and `spin`; the idle plays at 1.0-1.2× while moving:

| Style | Default | Stride L (m) | Per stride |
|---|---|---|---|
| hop | H < 1.2; bounce, blob | H·(0.6 + 0.1 v) | One hop: lift (0.05 + 0.015 v)·H ≤ 0.16 H, 40 % airborne; land `sy` 0.9, stretch 1.06; dust |
| waddle | biped ≥ 1.2 | H·(0.9 + 0.12 v) | 2 bobs 0.035 H; roll ±0.06 rad; lean ≤ 0.08 |
| lope | quad ≥ 1.2 | H·(1.0 + 0.12 v) | 2 bobs 0.03 H; pitch rock ±0.05 rad |
| slither | serpent | H·(1.4 + 0.1 v) | `spin` yaw ±0.12 rad, no bob |
| surge | ground tentacle | H·(0.8 + 0.1 v) | `sy` ±6 % |
| hover | flyer, buzz, floater, `float` | — | Battle's pitch, climb, bank |

**Effect.** A 1.6 m lope bobs 3.7/s at 4.5 m/s (battle: 8.8) and 4.6/s at 6.5 (12.7). Hop airtime hides the slide, so no speed cap is needed. Turns ease at 10/s under 1.9 m, 6/s above, and ≤ 2.5 rad/s for XL.

```ts
// src/battle/gait.ts (new). MonView.update passes BATTLE_GAIT: output identical to today.
export type GaitStyle = 'clip' | 'hop' | 'waddle' | 'lope' | 'slither' | 'surge' | 'hover';
export interface GaitProfile {
  thr: number; hyst: [number, number];          // battle 3.4 m/s at H 2, [0.88, 1.12]
  walkV: number; runV: number;                  // fallback native speeds at H 2: 2.4, 4.6
  rate: [number, number]; useStride: boolean;   // battle [0.6, 1.9], false; field [0.6, 2.2], true. 17 §8's rateMax is rate[1]
  styles: boolean; idleRate: [number, number];  // battle false, [1.15, 1.675]; field true, [1.0, 1.2]
}
export const BATTLE_GAIT: GaitProfile, FIELD_GAIT: GaitProfile;
export interface GaitState { running: boolean; moveK: number; phase: number; bank: number; air: number }
export interface GaitIn { v: number; yawRate: number; accel: number; H: number; flying: boolean;
  walk: boolean; run: boolean; style: GaitStyle; stride?: { walk?: number; run?: number } }
export interface GaitOut { clip: 'Walk_Loop' | 'Run_Loop' | 'idle'; rate: number; py: number; rx: number; rz: number; sy: number; spinYaw: number; land: boolean }
export function gaitStep(s: GaitState, i: GaitIn, p: GaitProfile, dt: number): GaitOut;
export function jumpPose(p: number, dl: number): { sy: number; rx: number; rz: number };   // mon.ts L266-271's dodge pose (17 §4.7): mount jumps, follower hops
```

**Not chosen:** `procRig.gait()` driving HOME legs at runtime. The bone names fit, but the owner rejected generated clips (01 §6.1; Open question 2).

## 3. The follower

### 3.1 Modes

| Mode | Enters → leaves | Body |
|---|---|---|
| `heel` | Default | Chases the heel goal; `Wait` at rest |
| `ready` | Target lock (06 §6.4), `spotted` (12) → unlock + 1.5 s | Ready slot (§3.7), `Idle`, face `sharp` |
| `idle` / `plan` | Avatar still 2 s, no overlay, script or mount → it moves | §3.4 |
| `ball` | Catch-up or size; 17 §4.5: a glide or climb (at launch or grip), a raft with a lead over 1.7 m, or 14 m behind the bike for 1 s → a valid spot: 1 s on walkable ground, or 1 s after leaving the bike | `absorb()` / `emerge()` (10) |
| `stay` | 17 §4.3's Stay (§4) → called (17), or the avatar 60 m away | Holds its spot in `Wait`; puzzle plates count it (17 §5.1); no catch-up |
| `mount`, `tow`, `raft`, `script`, `battle` | §6; ops on `follower` (14); `FieldBattle` adoption | Driven by that system; no catch-up |

### 3.2 Following

**Heel goal.** The trail point at path distance D behind the newest crumb (`ADVF.trailGoal`), moved `lat` sideways off the tangent.

| Quantity | Value |
|---|---|
| r_f (body radius), r_c (collision radius) | r_f = `hurt.json` px ÷ 40 (Pikachu 0.5, Lapras 1.1, Onix 1.38, Gyarados 2.28); r_c = min(r_f, 0.9) |
| D (heel distance) | max(1.2, 0.73 + r_f) + 0.25·max(0, H − 1.9): Pikachu 1.23, Arcanine 1.64, Lapras 1.98, Onix 2.43, Gyarados 3.48 |
| lat (side offset), side | clamp(0.3 H, 0.4, 1.4), on the side away from the lens's ground point. Re-picked when the avatar stops or turns more than 60°, at most every 1.5 s |
| Speed | v_goal + 4·(gap to goal), capped at 1.25 × avatar speed + 2 (10.1 m/s at the 6.5 m/s sprint) and at 12 m/s, which only the bike reaches (17 §4.5). On the bike a clip runner (A, Blender, C) is also held to 2.2 × its measured run speed (§2.3), so one whose clip can't show 11 m/s drops back into 17's recall instead of sliding; B styles and hoverers keep up. Accel 18, decel 24 m/s² |
| Keep-out | 0.38 + r_c + 0.15. A goal inside moves to the edge; the avatar pushes the follower (`ADVF.sep`), never the reverse |
| State, facing | Moving above 0.55 m/s, still below 0.25, held 0.15 s (`ADVF.loco`). Faces its velocity over 0.5 m/s once > 31° off (`ADVF.aim`), eased, not in 45° steps |

**Terrain.** It moves on 06's solver with r_c, `canStep` (0.6 m climb) and 2 push-out passes.
- A `hop`-flagged crumb (a 0.6-0.75 m face) gets a body hop: apex at face + 0.3 m, 0.45 s, using the dodge layer's crouch and squash.
- Ledges of 0.8-6 m drop at G 30 m/s².
- Shallow water uses MonView's wade sink, min(0.22, 0.09 H).
- Deep water is a wall unless `canHover()`. A hoverer may cross a blocked gap of up to 8 m in a straight line.
- The follower takes `WIND.pushers` slot 1.

### 3.3 Catch-up

| Step | Rule |
|---|---|
| Lost | Path gap > 14 m, straight distance > 18 m, or no progress for 1.2 s while > 2.5 m from the goal: each held 0.8 s. At once: the next 2 crumbs fail `canStep` (the avatar climbed), a zone change, or its cell unloads |
| Destination | The first trail crumb at least D back that is walkable for r_c (`sdfWall`, `sdfDeep` ≥ r_c), in the same zone, and within ±0.6 m of the avatar's height inside 4 m. A silent move searches back up to 10 m for one out of view. Else the nearest open cell to the heel slot (≤ 24 cells, as `ADVB.clamp`); else the ball, rechecked at 2 Hz |
| Silent | Body and destination both out of view (bounding sphere outside the frustum, or the lens-to-chest grid ray hits a wall): set the transform, reset the gait |
| Ball | `absorb()` (0.32 s), then after 0.2 s `emerge()` (0.25 s); the avatar `throw`s (upper body) if free |
| Limits | One ball catch-up per 6 s. If lost again inside that window, it stays in the ball until the avatar has stood still 1 s. Never during scripts, fights or rides |

### 3.4 Idle life

Port of the 2D `folIdle` / `folPlan` / `folFree` (`../COMMS/PokeArena/src/adv-scene.js` L712-782).

**Look.** The gaze shifts every 0.9-2.3 s, 25 % of the time to the avatar. `HeadLook` **new** turns head and neck bones after the mixer, like EyeController's lid and jaw drivers: yaw ≤ 0.7 rad, pitch ≤ 0.35, 4 rad/s, the neck taking 40 %. It is a pose modifier, not a clip. The 86 HOME rigs with no head bone turn the whole body (≤ 0.5 rad).

**Every 2.5-5.5 s**, in order:
1. **Sleep** after 25 s of stillness (10 s at night): `Sleep`, else the `closed` face plus MonView's settle (`sy` 0.9, pitch 0.08, idle at 0.4×).
2. **A plan** (70 % chance).
3. **`Happy`** (50 % chance) when the tone is happy.

**Plans.** A walkable spot 1.5-6 m from the avatar, in view, in its zone and on its floor (±0.5 m). Walk there at 1.6 m/s, act for 2.5-4.5 s, return at 2.2 m/s. A 0.7 s stall or 9 s abandons it; the avatar moving ends it.

| Kind | Weight | Act |
|---|---|---|
| Flower prop | 3 | Sniff: head pitch −0.25 rad, 2 Hz bob, 1.2 s |
| Water edge | 3 (×3 for Water types) | Looks; Water types wade 1 m in |
| Item pickup not yet taken | 3 | Sniffs from 1 m (a light hint) |
| Tall grass | 2 | Stands in it, half-hidden if small |
| Sign or NPC | 2 | Looks; `Happy` if the tone is happy |
| Passive wild within 10 m | 2 | Looks, face `wide` |
| Roam 1.6-3.2 m | rest | `Wait` |

**Barks** (13 §2.7): at most one per 90 s, after an act or a tone change, once the avatar has been still 3 s with the follower in view within 18 m. Text: `ADVF.line(mood, { n, sp, lv, friend }, doing)`; a filled line over 56 characters is skipped.

### 3.5 Reactions

**Mood.** `ADVF.mood(state, save.f.events, env)` runs every 2 s. `env` reads the weather slot (07), night (twilight to late_night, 12), `interior` cells, caves, water within 3 m, tall grass, snow (material 12) and towns. Events come off 02's bus: `battle:end`, side-0 `battle:ko`, level, evolve, move, catch, `heal`, town entry.

| Tone | Face · mouth | D × | Extras |
|---|---|---|---|
| joy, happy, playful, proud | happy · smile | 0.9 | `Happy` every 20-40 s at rest; B hop +20 % |
| calm | neutral | 1.0 | `Wait` |
| curious | wide | 1.0 | Plan chance 85 % |
| sleepy | half | 1.1 | Sleeps after 8 s |
| worried, uneasy | half · grimace | 0.8 | Looks round every 0.9 s |
| sad | half | 1.0 | Head pitch −0.25 |
| hurt (≤ 25 % HP or a status) | pain · grimace | 0.85 | Speed × 0.85; `Hurt` every 8-12 s (Grade A) |

| Trigger | Reaction |
|---|---|
| A wild alerts on you within 20 m (01 P3, 08 §7) | Turns to it, face `sharp`, one `Roar` (A and B both have it), watches until the alert ends: the partner warns you |
| Trainer `spotted` (12) | `ready` toward the trainer |
| Rain starts | Fire types: `uneasy`, closes in. Water types: one `Happy` |
| The avatar hops | S and M followers within D + 1 m hop 0.15 s later (0.35 m) |
| Gym hazard (05) | Never hit; re-paths; teleports silently under a knock's fade |

### 3.6 Size classes

| Class | Rule | Examples (H / r_f, m) | In-place rooms (07) | Door zones |
|---|---|---|---|---|
| S | H < 1.2 | Eevee 0.93/0.35, Pikachu 1.05/0.5 | In | In |
| M | 1.2-1.9 | Ponyta 1.6/0.43 | In | In |
| L | 1.9-2.6, or r_f ≥ 1.0 | Arcanine 2.2/0.83, Lapras 2.5/1.1 | In if the room is at least 2 r_c + 1.5 m wide, else waits at the door | Per `followMax` |
| XL | H ≥ 2.6, or r_f ≥ 1.4 | Onix 3.2/1.38, Wailord 3.2/1.93, Gyarados 3.8/2.28 | Waits outside facing the door (`Wait`, then `Sleep`) | Ball unless allowed |

- `ZoneDef.followMax?: { h; r }` **new** (07): `{ h: 2.6, r: 1.0 }` behind doors by default; unlimited outdoors and in caves.
- XL bodies may overlap scenery; collision stays r_c ≤ 0.9, so they go wherever the avatar went.
- 06 fades a follower between lens and avatar to 0.35; `lat` keeps XL bodies off that line. Fades are per object (09 B9).

### 3.7 Battle hand-off

- **Ready slot:** avatar + u·(1.5 + r_f) + n·0.8 (u toward the target, n away from the lens line), snapped to an open cell within 3 m. Reached at 10 m/s while locked on, so 09 §2.1's `send` finds the partner at least 1.5 m ahead.
- **Early `send`:** the sim starts at the slot; the body glides there over the 0.6 s countdown.
- **`contact` / `ambush`:** it runs to its spot if the path is ≤ 5 m, else `absorb()` + `emerge()`.
- **After** (09 B8): the follower is `party[0]` if conscious, else the first conscious member; a fainted `party[0]` waits in its ball until healed. The trail resets.
- **Evolution** (11 §4): the body swaps behind the result page; the next species warms once a member is within 1 level of it.

### 3.8 Doors, scripts, saves

- **Doors** (07 §9). A `black` door puts the follower 1.5 m behind the avatar at `out`. A `dark` door whose zone fails `followMax` absorbs it under the darkening.
- **Scripts.** On `unlock` it walks back, or teleports silently if it is more than 14 m away.
- **Saves.** Nothing new beyond `save.f.events` (02) and `cnt.walk` (11). A load spawns it at heel, using §3.3's search.

## 4. Partner interactions

| Action | Input | Avatar | Partner | Effect |
|---|---|---|---|---|
| Talk | Tap E / A within 1.6 m | Idles, looking at it | Turns 0.3 s, cries, shows its tone's face; a sleeper wakes | One box with the `follower` plate and head-cam (13): `ADVF.line()` |
| Pet | Hold E / A 0.8 s, in a zone without puzzle plates | `pickup` (head < 0.9 m) / `interact` (0.9-1.8 m) / `yes` looking up | `Happy` (A, C), else a happy face and 2 squash bounces; `heart` emote | +1 friendship once per game day (a new 11 §5 row) |
| Stay (17 §4.3) | Hold E / A 1 s, in a zone whose `ZoneDef.puzzles` has a plate | `command` | `stay` (§3.1) | Holds its spot until called or the avatar is 60 m away (17) |
| Lead swap | 1-6, or RB + right stick (06) | `throw` (upper body) | Old body `absorb()`; the new one `emerge()`s 1.4 m ahead-left | Sets `party[0]` (11 §7.1). While mounted (17 §10): ride and fly dismount first; at sea the old carrier `absorb()`s and the new lead appears under the avatar in a 0.3 s splash, already at its ridden scale, or the raft appears (tow or raft, §6.2) |

`Interactable` gains `holdVerb?: 'pet' | 'stay'`: a tap runs `verb`, a hold runs `holdVerb`. On the partner the hold is 17's Stay where puzzle plates exist and Pet everywhere else, and `zaWorldPrompt` names the verb, so the two never share a place.

## 5. NPC partners

04's `CharacterDef.partner` and 12's `ZoneNpc.partner` use a lite follower:
- `heel` keeps §3.2's D and lat behind the NPC;
- `post` stands 1.6 m to the NPC's right.

There are no plans and no balls: out of view and more than 10 m behind, it moves silently. Bodies are shared `spawnModel` copies on `FIELD_GAIT`, under 12 §5.5's LOD rules and cap of 4.

## 6. Mounts

### 6.1 Roster

A species carries you only with a `mounts.json` row (§6.3; 17 §4.5's rule) whose body passes §6.2. Ride skills come from `ADVP.RIDERS` (03's ids after 17 F2's patch) unless the row's `ride` replaces them; everything is Grade A unless marked. This is the settled roster, decided by §6.3's seat test: 17 §4.5 takes it (§8).

| Use | Eligible (H m) | Pose |
|---|---|---|
| `ride.canter` | Ponyta 1.60, Rapidash 2.03, Arcanine 2.20, Tauros 1.86, Dodrio 2.08, Lycanroc 1.45, Sawsbuck 2.14 (C) | straddle |
| `ride.rough` | Tauros, Rapidash, Ponyta, Arcanine, Lycanroc, Mudsdale 2.42 (C), Sawsbuck (C), Ursaluna 2.37 (C) | straddle |
| `ride.snow` | Rapidash, Ursaluna (C), Dewgong 2.03 (new row; sleds on its belly) | straddle; `sled` |
| `ride.dune` | Dodrio, Mudsdale (C), Sandaconda 2.92 (C), Flygon 2.19 (C) | straddle; Sandaconda `kneel` |
| Mantle perk (2D `boulder`, 17 F3) | Lycanroc, Mudsdale, Sawsbuck, Ursaluna: their jumps land on faces ≤ 1.5 m (§6.7) | — |
| surf, carry (a `surf` row) | Lapras 2.50 (`kneel`), Gyarados 3.80 (on the neck: its raised head fails the default test, so its row sets `surf: 'carry'` and a `seat`), Dewgong (`sled`), Grade B swimmers (Wailord, Sharpedo, Mantine, Milotic…; the water hides the legs) | per pose |
| surf, tow (no row) | Learns Surf but fails the carry test: Psyduck, Seel 1.67 (under 1.8 m), Slowpoke, Poliwhirl, Staryu, Goldeen, Dratini 2.08 (a thin upright neck under its raised head, too slight to override)… | avatar on the raft |
| fly (post-game; a `fly` row) | Fly learners whose idle hovers (`Model.flying`): Charizard and Pidgeot (B) measured; Aerodactyl, Corviknight, Togekiss, Noivern, Salamence (B) and Flygon (C) to check; Dragonite via `attitude`; Moltres and Articuno if 04 PG5 stands | `straddle_fwd` |

**Refused for now** ("{n} can't carry a rider yet."): the 25 Grade B land rows in `RIDERS` (Rhyhorn, Donphan, Mudbray, Zebstrika, Stantler, Wyrdeer, Luxray, Stoutland, Gogoat, Mamoswine, Avalugg, Camerupt, Hippowdon and others). Golem and Graveler (Grade A, H 1.86 and 1.60) and Rhydon (Blender walk, 2.50) should fail the seat test: their backs are round (the top of the back is the top of the body, over 0.95 H) or upright (pitch over 0.35 rad). They get no rows, 17 §4.5's `ride.rough` Golem and Graveler included, and their 2D `boulder` kind lives on only as the perk of the four mounts above. `lab.html?ride` records each of these verdicts, Seel's and Dratini's too, before the rows ship (§9). A new field-clip model makes a species rideable by data alone.

### 6.2 Eligibility

```ts
// src/adventure/actors/mount.ts (new): the bodies. 17's modes (src/adventure/actors/modes/{ride,surf,fly}.ts) move them.
type RideSkill = 'ride.canter' | 'ride.rough' | 'ride.snow' | 'ride.dune';   // 03's Skill ids; ADVP.RIDERS holds them after 17 F2's patch
type RiderPose = 'straddle' | 'straddle_fwd' | 'sled' | 'kneel' | 'stand';
interface MountBody {
  species: string; kind: 'ride' | 'surf' | 'fly'; surf?: 'carry' | 'tow' | 'raft'; skill?: RideSkill;
  seat: Seat; scale: number; pose: RiderPose; rate: [number, number]; waterline: number; mantle: boolean;
  stride: { walk?: number; run?: number } | null;
  col: { r: number; noseR: number; nose: number };   // r 0.55 at the seat; noseR 0.35, `nose` m ahead
}
function mountFor(save: AdvSaveV1, lead: AdvMon, body: Model, want: 'ride' | 'surf' | 'fly'): MountBody | string;  // string: refusal
// No id adapter: with 03's ids in ADVP (17 F2), ADVP.rideBest(save, lead) reads save.skills directly.
```

| Use | All must hold |
|---|---|
| ride | A row with `ride`; ride skills (`ADVP.RIDERS` or the row's `ride`); `Run_Loop`; `seat.ok` or a `seat` override; seat.y × scale ≥ 1.0 m; `ADVP.rideBest(save, lead)`; 17's entry checks (zone kind not `dungeon` or `gym`, no `interior` cell, no foreground script, a healthy lead); ground grade < 0.5; 1.2 m of open cells |
| surf | `ADVP.rides(lead)` (it learns Surf): **carry** with a `surf` row if `seat.ok`, H ≥ 1.8 and \|pitch\| ≤ 0.35 (the row's `surf` forces either verdict), else **tow**. A lead that can't learn Surf: **raft**, aboard if H ≤ 1.7, else in its ball |
| fly | A row with `fly`; `ADVP.flies(lead)`; `seat.ok`; H ≥ 1.8; `Model.flying` or the row's `attitude`; 17's fly checks (4 m of clearance) |

Refusals reuse `ADVP.mountNo()`'s strings.

### 6.3 Seat

```ts
// src/battle/anchor.ts, beside findHead
export interface Seat { bone: Bone; off: Vector3; y: number; w: number; len: number; pitch: number;
  grip?: { bone: Bone; off: Vector3 }; ok: boolean; why?: string }
export function findSeat(root: Object3D, spin: Object3D, H: number, arch: Arch): Seat;
```

1. **Points:** the first frame of `Wait` (else `Idle`); ≤ 6,000 visible skinned vertices, skipping fx materials (Ponyta's fire) and eyes, as `findHead` does.
2. **Station z** (L = trunk z extent at 0.3-0.9 H): quad, hind thighs + 0.62 × (front − hind); biped, the hips; fish and blob, trunk centroid − 0.05 L; serpent, the head-most spine bone with rest y ≥ 0.6 H; flyer, mean wing root − 0.05 L.
3. **Back:** top y = 90th percentile of y within ±0.06 L of the station (middle half of the slice); width w = 90th percentile of |x| in the top 0.25 m; pitch from the top at ± 0.12 L.
4. **Bone:** the hips, spine or neck bone (procRig `ROLE`) nearest to 0.15 H below the top; `off` in its space, so the seat rides the gait. **Grip:** the neck base, else a horn or head top within 0.9 m ahead.
5. **ok:** 0.35 H ≤ y ≤ 0.95 H, |pitch| ≤ 0.35 rad, 0.12 ≤ w ≤ 0.9 m, no head vertex within 0.25 m above.

Cost: 2-4 ms once per species, in the WarmQueue.

**`mounts.json`: one file, one schema.** 17 §4.5's array of `MountDef` and this section's overrides merge into one object keyed by species id. 17's fields (`kinds`, `scale`, `waterline`, `rate`) and this section's (`ride`, `surf`, `pose`, `attitude`, `seat`, `grip`, `mantle`) sit side by side. `findSeat()` is the default seat, so a row carries `seat` only where the lab finds the default wrong; 17's `seat.at` becomes `seat.off`, still metres at scale 1. With no row, a species cannot carry the avatar (17's rule): a Surf learner tows, anything else gets the raft.

```ts
// src/data/adventure/mounts.json (new), shared by 17 §4.5 and this section: Record<speciesId, MountRow>
interface MountRow {
  kinds: ('ride' | 'surf' | 'fly')[];        // 17: what it may carry you for (the only required field)
  ride?: RideSkill[];                         // replaces ADVP.RIDERS' kinds (Dewgong: ride.snow)
  surf?: 'carry' | 'tow';                     // forces §6.2's carry verdict either way
  scale?: number;                             // 17: body scale while ridden (battle size = 1); default §6.4's formula
  waterline?: number;                         // 17: fraction of H under water when carrying; default 0.4 (fish, serpent, blob 0.3)
  rate?: [min: number, max: number];          // 17: ridden clip-rate clamp; default [0.6, 2.2]
  pose?: RiderPose;                           // default 'straddle' ('straddle_fwd' flying)
  attitude?: number;                          // rad on Model.spin in flight, for upright fliers
  seat?: { bone?: string; off: [x: number, y: number, z: number]; w?: number; pitch?: number };   // replaces findSeat()'s point: in `bone`'s space, else the model's
  grip?: { bone: string; off: [number, number, number] };
  mantle?: boolean;                           // 17 F3's perk; default true where the 2D RIDERS row had `boulder`
}
```

```jsonc
{ "rapidash":  { "kinds": ["ride"] },                    // findSeat() and §6.4's scale: no overrides
  "lapras":    { "kinds": ["surf"], "waterline": 0.45, "pose": "kneel", "seat": { "bone": "waist", "off": [0, 0.42, -0.05] } },
  "dewgong":   { "kinds": ["surf", "ride"], "ride": ["ride.snow"], "surf": "carry", "pose": "sled" },
  "charizard": { "kinds": ["fly"], "scale": 1.3 },       // 17's placeholder; the lab measures it
  "dragonite": { "kinds": ["fly"], "attitude": 1.2 } }
```

### 6.4 Scale

| Use | s | Target |
|---|---|---|
| ride | clamp(1.18 / seat.y, 1.0, 1.5) | Feet hang 0.9 m below the seat: 0.28 m clearance. Rapidash ≈ 1.1, Ponyta ≈ 1.35, Lycanroc 1.5 (cap) |
| surf carry | clamp(0.45 / (seat.y − `waterline` × H), 1.0, 1.4); `waterline` from the row, default 0.4 | Seat 0.45 m above the waterline |
| fly | clamp(1.18 / seat.y, 1.0, 1.35) | As ride |

A row's `scale` (17's field) replaces the formula. s sets `Model.root.scale`. Squash stays on `body`, and the ink is screen-space (`ToonOutlinePassNode`: thickness × w), so it doesn't thicken. s eases in over the 0.45 s hop and out over 0.35 s; `FieldBattle.begin()` forces 1.

### 6.5 Rider

**Placement** (each frame, after the mount's mixer): root = seat world point + up × `pelvisH` − R·`rootToWaist`, both measured once from `ride_sit` at `TRAINER_SCALE × AVATAR_FIT`.
- R = the mount's yaw; the seat bone's pitch (low-passed at 10/s, ±0.3) plus a lean of clamp(0.03 accel, −0.1, 0.25); roll 0.6 × the mount's bank.
- A vertical spring (k 220, d 22, ±0.06 m) on the seat's acceleration. At a gallop (boost > 0.2) the rider posts +0.035 m at stride rate.

**Drivers** (`src/avatar/drivers.ts`): `legSpread(φ)` **new**, φ = clamp(atan2(w·s + 0.05, 0.75 × thigh length), 0.12, 0.85) rad; `spinePitch(θ)` **new** (30/35/35 % over Spine1-3); two-bone hand IK to `grip` within 0.95 × reach.

**Clips** for 06 §7's Mounted state, built in Phase 0 by `tools/build-trainers.py --rig gf` + `clipmap.json` from Quaternius CC0 clips on disk:

| Clip | Source | Use |
|---|---|---|
| `ride_sit` | UAL1 `Sitting_Idle_Loop` + `legSpread` | Straddle at rest |
| `ride_hold` | UAL1 `Driving_Loop`, upper body (cut like `throw_upper`) | Moving |
| `ride_fwd` | `ride_sit` + `spinePitch` 0.35 | Flight; gallop over 100 % |
| `kneel` | UAL1 `Fixing_Kneeling` + `ride_hold` hands | Shells, necks, sleds |
| `surf_stand` | UAL1 `Idle_Loop` + counter-roll (−0.7 × raft roll) | Towed raft, `stand`; the punted raft plays 17 §4.7's `punt` with the same counter-roll |
| Hop on / off | 06's `hop_air` → `ride_sit` (0.12 s blend) / `hop_land` | 0.45 s controller arcs |
| Reactions | `command` (upper body) on a perfect spur, `cheer` on 3 in a row, `flinch` on a wall bleed | — |

The five new clips are about 23 KB each in `GFC1` (12 §5.4). 17 §4.7 also names a `ride_sit` (UAL1 `Driving_Loop`, for the bike and every mount): mounts use the set above, and 17's clip stays the bike's under its own name (§8).

### 6.6 Mount animation while ridden

- **Clip:** `Wait` / `Idle` under 0.3 m/s; above it Walk_Loop, then Run_Loop, at stride rate ÷ s, clamped to the row's `rate` (default [0.6, 2.2], 17 §4.5); past the clamp the feet slide under dust and the FOV kick (17 §4.5). On `mon.ts`'s reference stride (run 4.6 · √(H/2) m/s at the ridden size) every canter mount passes 2.2× at about 10.5-11 m/s, under 17's 13.5 m/s spurred canter, so measured strides (§2.3) and a row's `rate` decide how a gallop reads.
- **Layers:** lean clamp(0.012 accel, −0.06, 0.1); bank clamp(−0.015 × yawRate × v, ±0.18) (flyers ±0.45); a gallop rock of ±0.05 rad at boost > 0.3.
- **Jump** (17's, §6.7): `jumpPose()` (`mon.ts` L266-271's dodge pose: 18 % crouch over the first 12 %, stretch 1.12, 0.3 rad tuck, land squash) stretched over the 0.65 s arc; a landing ring and 10 dust shards (17 §4.8).
- **Mantle** (perk mounts): the same jump, landing on a face top; the tuck pitches the body into the face.
- **Climb:** none on a mount. A climb face (material 24, 1.5-6 m) is a wall to it; the rider dismounts and climbs in 17's `climb` mode (17 F3).
- **Footfalls:** at each stance start, 2-4 dust, snow or sand particles and a CC0 hoof sound per material (no ripped sounds, 01 §8).

### 6.7 Feel and meter

`ADVMT` is tile-bound, so 17 ports it once (02 A9): `src/adventure/actors/modes/meter.ts` **new** (`ADVMT.meter`, 17 §4.2) and the `ride` and `fly` modes (`rideStep`, `flyStep`, 17 §4.1). The first draft's `ride-feel.ts` is dropped. The values below are 17's `FIELD.RIDE` and `FIELD.METER` (17 §7), quoted so the body work here can be checked against them; 17 wins on any difference.

| Item | Value |
|---|---|
| Meter | `FIELD.METER`: period 1.05 s; window ±0.20 s; perfect ±0.07 s; Easy timing × 1.6 (17 §4.2). Riding, Shift / B presses spur and Space / LB jumps; flying, Space / LB flaps and Shift / B dives (17 §4.1). F / X dismounts; E / A talks |
| Pace | `FIELD.RIDE`: cruise 65 % of base. Boost +0.35 perfect, +0.20 good, max 0.70, decay 0.22/s, so full boost is 1.35 × base. Miss: speed × 0.7, boost 0 |
| Base speed | Canter 10, rough 8.2, snow and dune 7.9 m/s (`FIELD.RIDE.base`), × `ADVP.rideSpeed`'s 0.88-1.12 (Speed) × 0.94-1.02 (level). The top, a best-stat canter at full boost, is 10 × 1.12 × 1.02 × 1.35 = 15.4 m/s, so rides need no cap of their own |
| Steering | 17 §4.1's port of `ADVMT.rideStep`: 5 − 2.8 × clamp(v / 1.4 base) rad/s; speed approach 1.6/s up, 3.2/s down; a turn over 2.2 rad cuts the target × 0.4; moving under half the intended distance sets v to the actual speed |
| Terrain | 17: snow and dune × 0.6 without the matching skill (`ADVP.ground`, 17 §3.1); shallow water × 0.7 (17 §4.1); grades over 0.5 are walls (17 §4.4). Proposed to 17: tall grass × 0.8 (Open question 9); towns ≤ 65 % |
| Jump | Space / LB, off the meter (17 §4.1): v₀ 9.8 m/s, G 30, apex 1.6 m, 0.65 s in the air on the flat, so it carries v × 0.65 m. Gaps ≤ 5 m (`FIELD.RIDE.gap`; R12 and R13's 3-5 m clefts) need ≥ 9 m/s, i.e. spurs. Perk mounts (§6.1) land on faces ≤ 1.5 m (`FIELD.RIDE.mantle`), the rest on faces ≤ 0.75 m (06 C5's hop-up). Every mount reaches 9 m/s at full boost: canter and rough at any level (rough at worst 8.2 × 0.88 × 0.94 × 1.35 = 9.2), snow and dune because every such mount evolves at level 30 or later (7.9 × 0.88 × 0.99 × 1.35 = 9.3) |
| Climb | None on a mount (17 F3): a climb face (material 24, 1.5-6 m) stays a wall to it, and the rider dismounts to climb |
| Noise (08) | Cruise 16 m, gallop 22 m (proposed to 17, which sets the bike's 18 m) |

**Meter HUD:** 17 §4.2's `zaTimingMeter()` in `za-theme.js` (kit pieces only), at `toScreen(rider head + 0.6 m)`. A mount shows it while v > 0.6 m/s (the 2D `hud()` rule), a flier always. Two details of the 2D `hud()` go to 17 as proposals (§8): the result word for 0.6 s ("Perfect!" white, "Good" `cue`, "Miss" `#ff8a9a`, the crosshair's on-target red) and the 2D item icon at 32u (Quick Claw riding, Pretty Wing flying). There is no "Climb 2 / 4": mounts don't climb.

**Camera:** 17 §4.1's `CamProfile` patches on 06's mode rig: ride distance 5-8.5-11 m, FOV 58° + 1° per m/s above 10 (≤ 66°); surf 5-8-11 m, pitch −0.1..0.9; fly 7-11-16 m, pitch −0.9..1.0, FOV 64-72°. This section adds only what 17 leaves open: `pivot` at the rider's head (the scaled seat height plus the seated head height, set at mount time) riding and flying, and 1.7 m above the water surfing; ride pitch −0.3..1.0; `follow` 1.4 (06's high auto-follow) on rides, as on 17's bike.

### 6.8 Surf, fly

| Mode | Speed (m/s, `FIELD.SURF`) | Lead | Avatar |
|---|---|---|---|
| carry | 7 (03, 06, 17) | Sunk to the row's `waterline` × H (default 0.4 H; fish, serpent, blob 0.3 H); swimmers on Run_Loop / Walk_Loop at 0.8×, others idle + pitch 0.08; bank ±0.12; 64-segment wake + foam | Per pose |
| tow | 6 | Swims 2.2 m ahead of the raft's bow at waterline 0.55 H. A rope that short keeps the tower in frame and reads as pulling; 17 §4.5 has 8 m (§8) | `surf_stand` |
| raft | 4.5 | Sits at the bow (`Wait`) if H ≤ 1.7, else in its ball | 17 §4.7's `punt`, counter-rolled |

All three: accel 3, decel 2 m/s², turn 2.2 rad/s, plus currents (17 §4.1).

- **Raft:** 17 §4.7's `raftMesh()` in `src/world/props.ts`: 2.4 × 1.6 m of `plank()` boards (≈ 120 triangles) and the punt pole, rolling ±0.05 rad at 0.4 Hz. 06 §3.4 and 17 own entry and exit.
- **Fly** (post-game): 17 owns the motion (§4.1, `FIELD.FLY`): v = 12 + 20 · min(alt / 120, 1), so 12 m/s low and a 29-32 m/s cruise at 100-120 m up; Space flaps on the meter (vz +30 / +18 / −6), Shift dives; F lands on a `walk` cell within 6 m (1.2 s descent). The body: idle at 1.0× gliding and 1.6× flapping, the flyer layer, `attitude` on `spin` for upright bodies, `ride_fwd` between the wing roots; on touchdown, Walk_Loop for 0.4 s, then the dismount hop.

### 6.9 Mounting, dismounting, fights

- **Mount** (17 §4.1's inputs): tap F / X rides the lead if it can carry you and you know its skill (post-game), else gets on the bike; hold F / X 0.4 s flies (0.8 s take-off). There is no double tap. The follower dashes to 1.2 m left of the avatar, facing its way (from over 6 m it `emerge`s there), and the avatar hops on in 0.45 s while s eases in: from heel (≤ 2.5 m) that is 0.15 s + 0.45 s, 17's 0.6 s hand-off. Input is ignored until seated.
- **Dismount:** F / X: a 0.45 s hop (17 §4.1) 1.2 m to the first open side (left, right, back); s eases out over 0.35 s.
- **Forced:** a fight trigger takes the same 0.45 s hop (17 §10), and so does `spotted` (12), which leads into one; a door, `interior`, cave or gym cell, or a `lock` script not tagged `mounted` (14), takes 0.3 s.
- **Fights:** the hop lands to the side and back inside `battleIn`'s 0.6 s countdown (09 B4), and s goes to 1. `FieldBattle.begin()` adopts the mount in place, already ahead of the avatar, so 09's 1.5 m rule holds.

## 7. Performance

| Item | Budget |
|---|---|
| Follower | 1 body, 60 Hz mixer, shadowed and inked: 01's "+ the partner" |
| Party pool | ≤ 6 shared `spawnModel` copies, 5 hidden, warmed at load (02 §5.4); a lead swap compiles nothing |
| Follower CPU | Tick ≤ 0.05 ms; present ≤ 0.35 ms (mixer ≤ 0.2); planner 2 Hz over ≤ 40 candidates ≤ 0.05 ms; mood every 2 s |
| Mount extras | Seat, rider, springs and IK ≤ 0.05 ms; the motion and the meter are 17's ride and fly modes (≤ 0.1 ms each, 17 §9) |
| Once per species | `measureStride` ≤ 8 ms + `findSeat` ≤ 4 ms, in the WarmQueue, never in a fight |
| Draw calls | Follower: primitives × 3 (main, ink, shadow), ≤ 30. Raft, pole and rope ≤ 6. Dust and footfalls ride 17 §4.8's 2 field-particle draws |
| Particles | 17 §4.8's one overworld pool, `Particles(scene, 900)` (`src/battle/particles.ts`) in `src/adventure/world/fieldfx.ts`, shared by the avatar, the follower and mounts |
| Speeds | Follower ≤ 12 m/s (the bike only). Ride ≤ 15.4 m/s (17's canter 10 × 1.12 × 1.02 × 1.35): 02 §10's 2× preload (240 m above 8 m/s) gives ≥ 15.5 s of warning. Fly 12-32 m/s: 17 §6.2 preloads at 360 m above 16 m/s (≥ 11 s at 32 m/s) and slows fliers to 10 m/s with a headwind within 60 m of an unready edge; 23 §4.6's 18 m/s flight cap goes (§8) |
| Download | JSON ≤ 20 KB; ride clips ≈ 0.12 MB; `follower-moods.js` 7.3 KB; no textures |

## 8. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/battle/gait.ts` **new**, `src/battle/mon.ts` | §2.3's API. `MonView.update` calls `gaitStep(..., BATTLE_GAIT)` with output identical to today. Add `measureStride()`; `Measure` gains `stride`, `contacts`. The dodge pose moves out as `jumpPose()`, and 17 §8's `rateMax` is `GaitProfile.rate[1]`: one change shared with 17 |
| `src/battle/anchor.ts` | `findSeat()`, `Seat` |
| `src/engine/anim/HeadLook.ts` **new** | Head and neck look-at after the mixer |
| `src/engine/models.ts` | `gradeOf(id): 'A' \| 'walk' \| 'C' \| 'B'`, from `loadSvIndex()`'s decision |
| `src/world/props.ts` | 17 §4.7's `raftMesh()`: one raft, with §6.8's size, pole and roll |
| `src/avatar/drivers.ts` (customiser) | `legSpread`, `spinePitch`, hand IK |
| `tools/avatar/clipmap.json`, `tools/build-trainers.py` | §6.5's clips |
| `tools/import-adv.mjs` (02) | Also copy `data/adv/follower-moods.js` → `public/adv/follower-moods.js` |
| `src/game/globals.d.ts` | `ADV_FOLLOWER`, `ADVF`, the `ADVP` ride members |
| `src/lab.ts` | `?ride=<id>`, `?follow=<ids>` |
| **new** `src/adventure/actors/{follower,owmon,mount}.ts`, `src/data/adventure/follow.json`; `src/data/adventure/mounts.json` with 17 | This section. `follow.json` rows: `{ style?, D?, lat?, idle?: 'Wait' \| 'Idle', look?: false, indoor?: false }`. `mounts.json`: §6.3's merged schema. No `ride-feel.ts`: 17's `modes/meter.ts`, `modes/ride.ts` and `modes/fly.ts` carry the motion and the meter |
| 02 §7 | The follower also runs in `ambient` (holds at heel). New `mount` system: 60 Hz, `full` and `cutscene` |
| 06 §5, §7, §8 | `Interactable.holdVerb` (`'pet'`, or 17's `'stay'` where puzzle plates exist, §4); Mounted clips per §6.5; trail crumbs gain `zone` |
| 07 §9; 08 §7.1 | `ZoneDef.followMax`. 08's "heels at 1.2 m" holds for S and M; L and XL use §3.2's D |
| 09 §2.1; 11 §5 | `send` starts the partner at the ready slot. New row: "Petted, once per game day: +1" |
| 03 §3.3, Q7 | Nothing from this section: 17 F3 answers Q7 (climbing is the avatar's; the 2D `boulder` kind is a mount's 1.5 m mantle), and §6 follows it |
| 17 §4.1, §7 | Clarify that the ride row's "mantle ≤ 1.5 m" is the perk's (F3); other mounts' jumps land on faces ≤ 0.75 m (06 C5's hop-up). Proposed (Open question 9): tall grass × 0.8 and towns ≤ 65 % for rides; ride noise 16 m cruising, 22 m spurred |
| 17 §4.2 | Proposed: `zaTimingMeter()` shows the 2D result word and item icon (§6.7) |
| 17 §4.3 | Stay holds E on the partner in zones whose `puzzles` have a plate; elsewhere that hold is Pet (§4) |
| 17 §4.5 | Takes §6.1-6.3: the roster (no Golem or Graveler rows; Seel and Dratini tow; the perk mounts are Lycanroc, Mudsdale, Sawsbuck and Ursaluna); `mounts.json` keyed by species with §6.3's schema (`seat.at` → `seat.off`, `findSeat()` the default); a 2.2 m tow rope; a lead ≤ 1.7 m riding the raft's bow; carriers' clips per §6.8; gait rates from §2.3's measured strides, `mon.ts`'s reference as the fallback. Its bike row stands, with §3.2's 2.2× limit deciding who keeps up |
| 17 §4.7 | Two `ride_sit`s: mounts use §6.5's straddle set and rider lean; 17's `Driving_Loop` clip stays the bike's under its own name (say `bike_sit`, under `pedal`) |
| 17 §9 | Check 4's seat band (0.55-0.75 × 2.24 m) becomes §6.2 and §6.4's: a ridden seat ≥ 1.0 m, scaled toward 1.18 m |
| 23 §4.6 | "Post-game flight caps at 18 m/s under the same rule" becomes 17 §6.2's rule: within 60 m of an unready edge a headwind caps flight at 10 m/s. Fliers may cross over `far.bin` + 20 m (17 §6.2), so the fall to 0 at 8 m binds ground modes only |

## 9. Checks

1. **Follower pass** (`tools/adv-check.mjs`, node): 06's bot trails per slice zone with S, L and XL radii. Never in a wall cell or the keep-out circle; ≤ 0.5 % of ticks lost without a catch-up; no teleport in view.
2. **`lab.html?follow`:** a 120 m loop at 1.6, 4.5 and 6.5 m/s, and at 11 m/s beside a bike, 1536 × 864 strips. Foot slip ≤ 15 % at 4.5 m/s (A, C); 2.5-8 bobs/s (B); at 11 m/s a clip runner keeps its rate ≤ 2.2 or drops back into 17's recall, never slides.
3. **`lab.html?ride=<id>`:** seat gizmo, seated avatar, `Seat` values, thigh depth in the mesh (mean ≤ 4 cm), a 15 m/s gallop strip for foot slip; copies a `mounts.json` row. It records the seat test's verdicts for Golem, Graveler, Rhydon, Seel and Dratini (§6.1).
4. **`mounts.json`** (one file with 17): every key in the roster; `ride` rows have `Run_Loop` and `seat.ok` (or a `seat`); `fly` rows have `Model.flying` or `attitude`; each ride skill has ≥ 2 eligible mounts in 08's tables or gifts; every mount reaches 17's 9 m/s jump speed at full boost, and none passes 15.4 m/s (§6.7).

## 10. Edge cases

- **Lead swap to a fainted member:** refused. Healing a fainted `party[0]` sends it out at heel.
- **Bike** (17 §4.5): the follower chases at up to 12 m/s, a clip runner held to 2.2 × its run speed (§3.2), so most fall back. 14 m behind for 1 s it is recalled: silently out of view, which the bike's 7.5 m camera makes the usual case, else by `absorb()`. It `emerge`s at heel 1 s after you get off; a fight in that second throws the partner (09 §2.2).
- **Mount call while in the ball:** the lead `emerge`s at the mount spot.
- **Seam with an unloaded neighbour:** for ground mounts a wall (06 §11) after 23 §4.6's slow-down; speed bleeds, nothing falls. Fliers get 17 §6.2's 10 m/s headwind within 60 m and may cross over `far.bin`.
- **Saves while mounted:** autosave waits while you ride or fly (17 §7); on the bike or surfing it writes. A manual save keeps 21 §2.3's `pos.mode`: `ride` loads seated on `pos.mount` at its ridden scale, with no hop; flight saves as foot at its landing cell (21).
- **A wild touching the follower** (08 `contact`): counts only within 6 m of the avatar.
- **Pointer lock lost while mounted:** pause, then the ride resumes.
- **A script places an XL follower in a room:** dev warning; it waits at the door.

## Assumptions

1. **Field abilities:** 17 is on disk (its draft of 2026-12-24), and this revision takes its `FIELD` numbers, inputs and meter as they stand there. Where 17 §4.5 and §9 differ from §6 on mount data (roster, `mounts.json`, tow rope, raft, seat band), §6 is the proposed replacement, listed in §8. The bike (11 m/s) and surf (7 m/s) of 03, 06 and 17 stand.
2. **Idles:** SV `Wait` is the field idle, `Idle` the battle idle (`GAME_CLIPS`: `defaultwait` → Wait, `battlewait` → Idle).
3. **Rider clips:** UAL1 `Sitting_Idle_Loop`, `Driving_Loop`, `Fixing_Kneeling` and `Idle_Loop` retarget cleanly to `gf-teen-1` (customiser `animation.md` §7).
4. **Fades:** 09 B9's per-object uniforms land, so the shared follower body fades alone.
5. **2D modules:** `ADVF` imports unchanged and `ADVP` with only 17 F2's id patch; the `ADV_FOLLOWER` lines are the owner's own text.
6. **Flyers:** HOME flyers idle airborne (`models.ts`: Charizard +0.18 H, Pidgeot +0.29); SV flyers are judged by `Model.flying`.
7. **Estimates:** seat thresholds, scales and stride limits need calibrating in the lab; nothing was loaded or built for this draft.
8. **Grades** were counted from the shipped index files at 0c8b6836: A 112, Blender walk 4, C 124, B 731. Heights are `src/data/roster.json`'s.
9. **Jump reach:** 17's jump (v₀ 9.8 m/s, G 30) carries 5.9 m at 9 m/s, so its 5 m gap rule leaves about 0.9 m for the body's length and a late press.

## Open questions

1. **Grade B land mounts:** refuse them (here), or allow them with the lope layer at a lower top speed?
2. **Grade B legs:** may `procRig.gait()` drive Grade B **followers'** legs (not wild, not battle)? The biggest quality lever, against 01 §6.1.
3. **Ride meter:** answered by 28 §4.3: Easy timing (windows × 1.6, 17 §4.2) and Steady (no meter, cruise 0.85 × base; a Steady jump at a marked gap launches at ≥ 9 m/s).
4. **Mount scale:** is up to 1.5× while ridden acceptable? 17 Q6 asks the same of its 1.15-1.3× placeholders; one answer covers both.
5. **Dewgong:** add it as a snow sled (not in the 2D `RIDERS`)?
6. **XL followers:** ball in town crowds too, or only at doors (here)?
7. **Petting:** +1 friendship a day, or cosmetic?
8. **Contact:** does a wild touching the follower start a fight (2D rule)?
9. **Tall grass:** mounts allowed at × 0.8 (proposed to 17, which owns ride terrain), or banned like the bike?
10. **Bike with a rideable lead:** a tap of F rides the lead (17 §4.1), so reaching the bike then takes a lead swap. Should 17 give the bike its own binding? The first draft's double tap was dropped to keep 17's inputs.
