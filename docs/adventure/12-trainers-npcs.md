# Adventure mode, section 12: Trainers and NPCs

Section 12 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the people of Cirra: the NPC entity model and schedules, trainer sight and the flow from spot to fight, trainer classes, teams and CPU tiers, rematches, town crowds, and where NPC bodies and clips come from and what they cost.
- "01" to "23" cite those sections of `docs/adventure/`; "perf-audit" is `docs/improve/perf-audit.md`; short ids (T01, R02, D01) are 03's `MapDef` ids. **new** marks names that do not exist yet.
- **Ownership.** 04 owns the named cast and story trainers, 05 the gyms. 09 owns fight start positions, rules and results. 13 owns the dialogue box, prompts and emotes; 14 owns the script VM and flags; 15 owns money (`PayClass` and the purse bases). This section owns `src/data/adventure/trainers.json` and its one row type, `AdvTrainerDef` (§3.1), which 04's story rows and 05's keeper rows also use; and route trainers, villagers and crowds.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| N1 | Bodies | Every person is a customiser `Look` (`docs/customiser/architecture.md` §8.2) on `gf-teen-1`, merged into 2 primitives by `mergeAvatar()` in a worker when its zone loads | 01 P4 (parts library only). One node graph that reads per-person values per object (09 B9) adds no pipelines and no node builds per person (§5.2). Baked per-preset GLBs would add ≈ 26 MB for 120 presets; a runtime merge adds 0 |
| N2 | Masters rips | Not used in the adventure | Named mainline characters (01 P4, 04 §3.2 rule 3) |
| N3 | Whole LGPE rigs | Donors only, through the customiser's Tier A and B; never whole-body NPCs | No clips on disk, 9 skeleton templates, and 21 of the 26 converted rigs are named characters, Chase and Elaine included |
| N4 | Clips | Quaternius UAL1 and UAL2 (CC0, on disk) baked onto `gf-teen-1` and shipped in the `GFC1` binary of `tools/pack-clips.mjs` | Measured on `red.glb`: about 64 KB a clip as glTF, 88 % of it JSON; 23 KB in `GFC1` with rotation and root tracks only |
| N5 | Logic | NPCs are 02 `Entity` kind `npc`: brains at 5 Hz, movement on 06's solver, sight at 10 Hz | 02 §7, 06 §4 |
| N6 | How fights start | Sight on routes and in dungeons; talk in towns, gyms (05) and for rematches; sight pairs become 09's tag pairs | 01 P3; towns stay safe to shop in (P5) |
| N7 | Walk-up | 09's geometry: walk to 12 m, lead 2.5 m ahead, ≈ 8 m apart. Added: a spot at 8-12 m holds; under 8 m the NPC backs off to 8 m | Leads never start on top of each other |
| N8 | Sight line | A ground fan decal (14 m, ±18°) under every armed trainer within 30 m | 01 P3 asks for a visible sight line |
| N9 | Route teams | The 2D `ADVN` rules, ported: size by badges, top at cap − 5 … cap − 2, last four level-up moves, level evolutions | Already-approved rules (01 §0) |
| N10 | Tiers | 09 §2.2's base by badges, plus a class offset of −1, 0 or +1. 05's K10 dial stays keepers-only (09) | Class identity without new AI code |
| N11 | Rematches | Talk-to-start, once per new badge, for about 1 trainer in 3; daily after `champ` | Revisits are not re-ambushes |
| N12 | Crowds | Deterministic from a zone + day + block seed; no saved or network state | Online, every client sees the same crowd for free |
| N13 | NPC items | NPC trainers never use bag items; held items only | 01 P1: difficulty comes from level, team, held items and tier |
| N14 | Prize | `pay` is 15 §5.1's `PayClass`, a key into 15's purse table; each route class maps to `kid`, `local`, `skilled` or `veteran` (§3.4) | One purse table, 15's; this section keeps no money numbers |
| N15 | Generic faces | Camper, Picnicker and Psychic plus dye until Phase 2; never Chase or Elaine, whose faces and hair are identity donors for every NPC (§5.3) | They are Let's Go's named protagonists: a crowd in their faces reads as them (01 P4) |

## 1. NPC entity model

### 1.1 Data

NPCs and trainers are authored as 07 `Marker`s (kind `npc` or `trainer`) whose `data` holds the fields below, and are baked into `zone.json` `npcs[]`.

```ts
// zone.json npcs[]: 02 §9 ZoneDef.npcs, extended (04 added `when`, 14 `talk`)
type Block = 'sunrise' | 'morning' | 'midday' | 'afternoon' | 'sunset' | 'twilight' | 'midnight' | 'late_night';
type Activity = 'stand' | 'fold' | 'talk' | 'sit' | 'sit_talk' | 'farm' | 'plant' | 'water' | 'chop' | 'fix' | 'carry'
  | 'lantern' | 'rail' | 'call' | 'eat' | 'push' | 'pickup' | 'chest' | 'torch' | 'fish' | 'drive' | 'swim';
interface ZoneNpc {
  id: string;                          // '<zone>.<name>' (07 naming), stable: save keys (met.*, beat.*) and dialogue keys
  name?: string;                       // 13's plate ("Angler"); trainers show class + name
  preset: string;                      // PresetDef id (§5.2), or 'char:<CharacterDef id>' (04)
  at: [x: number, y: number, z: number]; yaw?: number;   // zone-local metres; yaw 0 faces +Z
  role: 'villager' | 'trainer' | 'vendor' | 'healer' | 'teacher' | 'guard' | 'traveller' | 'story';
  when?: Expr; room?: string;          // 04 presence; building id: live and drawn only while that interior is open
  move?: { kind: 'post' } | { kind: 'stroll'; r: number } | { kind: 'path'; path: string; loop: boolean };
  routine?: string;                    // RoutineDef id: overrides at, move and act per block
  act?: Activity;                      // what it does at a post (default 'stand')
  trainer?: string;                    // AdvTrainerDef id (§3.1)
  talk?: { when?: Expr; key?: string; script?: string }[];   // 14 §4.1: a plain talker compiles to face + say, sets met.<id>
  partner?: { species: string; follow: 'heel' | 'post' };   // as 04 CharacterDef.partner
  props?: string[]; r?: number;        // held props 'rod@RHand' (§5.2); collider radius, default 0.45 m (06 §4)
}
interface RoutineDef {                 // zone.json routines[] (new)
  id: string;
  steps: { blocks: Block[]; days?: number[]; when?: Expr; at: string | PlaceRef | 'home'; act: Activity;
           move?: ZoneNpc['move']; face?: number | `npc:${string}` }[];   // first match wins; days: clock.day % 7
}
```

- **Blocks.** The eight names are the diurnal blocks of the region data (`kenora.csv`'s `NPC_SCHEDULE`), so 03 §11's importer maps schedules one to one. Hours on 02's clock: sunrise 05-07, morning 07-11, midday 11-14, afternoon 14-17, sunset 17-19, twilight 19-22, midnight 22-02, late_night 02-05.
- **Spots.** `at` names a `ZoneDef.spawns` key (02 §9), a 04 `PlaceRef` in another zone, or `home`: the NPC's door, after which it is `away` until its next step.

| Role | Default move | Clips (§5.4) | On talk |
|---|---|---|---|
| villager | routine, else stroll r 6 m | idle or idle_fold, walk, talk, its activities | its `talk` |
| trainer | post (`sentry`) | the 8 trainer clips, walk, run, talk, its class activity | `lib.trainer` (14 §5.5) |
| vendor, healer, teacher | post behind a counter | idle, talk, chest, pickup, interact | `svc.shop`, `svc.heal`, `svc.teach` (14 §5.5) |
| guard | post at a gate (03 §8 rule 11) | idle_fold, walk_formal, talk | names the requirement; steps aside when the gate's flag opens it |
| traveller | path between two towns | walk, idle, talk | 1-2 hint boxes |
| story | 04 `CharacterDef.at` | any | 04's scripts |

### 1.2 Runtime

```ts
interface NpcState {                   // 02 Entity.npc
  def: ZoneNpc; mode: NpcMode; step: number;          // routine step in force
  goal?: { x: number; z: number; act: Activity; face?: number };
  path?: Int32Array; pi: number; stuck: number;       // nav cells (02 world/nav), progress, seconds without progress
  look: number; scanT: number; seen: number;          // sight yaw, scan clock, seconds the player has spent in the cone
  anim?: AvatarAnimator; hz: 60 | 15 | 0;             // 06 §7's animator (no hop, mantle or lean); 02 Entity.view.hz
}
type NpcMode = 'post' | 'stroll' | 'path' | 'commute' | 'talk' | 'yield' | 'watch' | 'away'
  | 'sentry' | 'spot' | 'approach' | 'fight' | 'beaten';
```

| Quantity (`src/adventure/tune.ts` `NPC`) | Value |
|---|---|
| Speeds | walk 1.6 m/s (14's `move`); crowd 1.2-1.6 m/s by seed; yield 2.2 m/s; run 4.5 m/s (09's walk-up, 14's `move run`) |
| Turning | 6 rad/s walking; 0.3 s to face the player on a talk (13 §2.7) |
| Collision | 06's solver: a 0.45 m disc, at most 16 NPC movers in its 0.4 ms. An NPC never steps within 0.9 m of the player and never stops in a passage under 2 m (06) |
| Avoidance | Other NPCs as discs, 1.5 s look-ahead, ±30° steer. Stuck 0.8 s → wait 1 s, re-path (2D `stuck`) |
| Stroll | A walkable cell within r; waits of 1.5-5 s (2D `wander`) |
| Idle variety | Every 8-15 s at a post, one one-shot from its role list (`yes`, `call`, `idle_fold`) |
| Head | `AvatarDrivers` look-at, 30 % toward the player within 4 m (customiser §9.4) |
| Range | Brains within 90 m of the player. Beyond that an NPC is placed at its step's spot when it comes back into range |

When the block changes, an NPC in view walks to its new spot (at most 120 m). Out of view, or on a longer path, it is placed there. Presence changes (`when`) follow 14 §3.5. NPC positions are never saved: they derive from the clock and flags.

### 1.3 Talking

- **Targeting and prompt.** 06 §5's `Interactable` and 13 §2.7's prompt. Each NPC with `talk`, a role service or a talk-to-start trainer registers one `Interactable`: kind `npc`, r 0.45, prio 2 (story 3).
- **Verbs.** 06's `verb` gains `battle` (talk-to-start trainers), `rematch` (shown with a mint `zaPennant` REMATCH), `shop` and `heal`.
- **During a box.** The NPC plays `talk` and shows `AvatarFace` expressions through the `expr` op (14). The player stays silent in `idle` with look-at (06).
- **Copy.** At most 96 characters a box and 4 boxes per NPC (01 §8, 04 §7). Keys are `npc.<id>.<n>` in `public/adventure/dialogue/en/npc-<zone>.json`.

### 1.4 Around fights

- **Yield.** At `battle:start`, any NPC inside the box plus 2 m walks at 2.2 m/s to the nearest walkable cell outside, then turns to `watch` the box centre. If it can't get out within 3 s, it fades out over 0.3 s and is back at its post after the fight.
- **Watchers.** Up to 6 watchers nearest the camera react through `SpectatorReactions` **new**, a subset of `TrainerReactions`: `cheer` when a foe faints, `yes` on a catch, `flinch` at a hit within 6 m, with a 2 s cooldown. They hop aside with `sidestepFrom(x, y, 30, -1)` (§6).
- Routines resume at `battle:end`.

## 2. Trainer battles

### 2.1 Sight

| Rule | Value |
|---|---|
| Cone | 14 m, ±18° (01 P3), from the trainer's `look` yaw |
| Eye and target | 1.9 m above the trainer's feet, to the avatar's chest 1.3 m above its feet; 07's `WorldQuery.ray` |
| Blockers | A wall or stops-shots cell (02 §9 grid flags); ground above the eye line − 0.2 m; a collider disc (trunk, boulder) across the line. Tall grass, water, low fences and NPCs don't block |
| Dwell | Instant within 10 m. At 10-14 m the player must stay 0.25 s in the cone, so grazing its tip doesn't count. A bike at 11 m/s still spends 0.7 s crossing the 7.8 m-wide end |
| Scan | Optional `sight.scan = [yawA, yawB, hold]`: hold `hold` s at each yaw, 0.6 s turns. Path trainers (05's lamplighters) look along their walk |
| Rate | 10 Hz, for armed trainers within 20 m, in 02's `full` set only |
| Off | Beaten; `when` false; `!has.partner` (04 §6); the player indoors; a foreground script running; during a fight and for 2 s after it (09); after a loss, until the player is 30 m away (09 §6); while a wild Pokémon charges the player |
| Two at once | A `tag` pair spots together and fights as 09's tag pair. Otherwise the nearer spots and the other re-tests 2 s after that fight |
| G02 | `sight.lit`: the player's cell must be lit (05's `light` hazard) |

**Decal.** An armed trainer within 30 m draws its cone on the ground:
- a 12 × 7 fan, about 170 tris, draped on the grid heights;
- `foe` `#dc5f6f` at 14 % opacity, falling to 0 at 14 m, with a 0.25 m rim at 28 %; `depthWrite` off;
- a 1.6 s breathing pulse, static under `ZA.calm`; a 0.3 s fade-out when the trainer is beaten;
- at most 6 per zone, one draw call each. 07's editor shows the same cones while authoring.

### 2.2 From spot to fight

09 §2.3 owns the timeline: the "!" at 0 s, the walk at 4.5 m/s to 12 m from 0.9 s, 1 box, `throw`, and `begin()` when the ball lands. 13 §2.7 draws the "!" (on a `foe` disc). This section adds:

- **Approach rule.** Spotted at over 12 m, the trainer walks to 12 m on the nav path. At 8-12 m it holds. Under 8 m it turns, walks at 2.2 m/s to 8 m and turns back (09's talk-start rule). With no path, or a path over 1.5 × the straight line, it challenges from where it stands. With 09's lead 2.5 m ahead and partner 1.5 m ahead, leads start 4-8 m apart (10 m at most when the NPC can't walk).
- **Camera.** The pre-battle line uses the talk 2-shot (06 §6.4, 13 §2.7). 06's 6 m speaker range must cover 12 m for `spotted` threads.
- **Bodies.** The team's bodies spawn during the 0.9 s "!", one `spawnModel` per frame. Their species were warmed when the zone became resident: `teamFor()` at the current badges feeds 02's `WarmQueue`, and runs again when a badge is won.
- **Lines.** `lines.say` (1 box), or `lines.say2` once `met.<id>` is set (14).
- **Plate.** Of `zaIntro` only the foe plate shows, for 1.4 s, during the 0.6 s blend: the class pennant in `chip` (`foeD` for the Stakehold, 04 §3.1) and the name in ZABody. No bands or shutter (01 P2).

`lib.trainer` (14 §5.5) runs this as data, with one new op. For `r02.drover.ellis` it runs:

```jsonc
["emote", "npc:r02.drover.ellis", "!"], ["approach", "npc:r02.drover.ellis", 12, 8], ["face", "player", "npc:r02.drover.ellis"],
["if", "met.r02.drover.ellis", "again"], ["say", "npc:r02.drover.ellis", "tr.r02.drover.ellis.say"],
["set", "met.r02.drover.ellis", true], ["goto", "fight"],
["label", "again"], ["say", "npc:r02.drover.ellis", "tr.r02.drover.ellis.say2"],
["label", "fight"], ["battle", "r02.drover.ellis", "foe:npc:r02.drover.ellis"],   // a loss aborts the thread (14 §5.3)
["say", "npc:r02.drover.ellis", "tr.r02.drover.ellis.lose"]
```

- **`['approach', Actor, hail, min]` new (14's op table):** walk toward the player until within `hail`, or back off to `min`; it waits until arrival, at most 3 s.
- **14 §4.2's `spotted` row** ("walks to 4 m at 3 m/s") changes to this rule and to 09's.

### 2.3 The fight and after

- **The fight** follows 09 §3.3-§3.4:
  - `cpuPickSwap` by tier; bench members sent from the NPC's spot + 2.5 m;
  - no balls and no fleeing;
  - the NPC hops aside with `sidestepFrom(x, y, 30, 1)`, fades with `lensFade()` and reacts through `TrainerReactions`.
  - `FieldBattle` finds the NPC through 14's `foe:<actor>`. NPCs use no bag items (N13).
- **Prize.** 15 §5.1: `economy.purse[pay]` × the team's top level after `teamFor()`, where `pay` is the row's own, else its `ClassDef.pay` (§3.1, §3.4). Rows with `purse: false` pay nothing.
- **Win.** 09 §5.1: the VICTORY band, then the `lose` line (1 box) while the trainer stands in `sad`, which `TrainerReactions` already set. `FieldBattle.end()` writes the purse and `beat.<id>`, plus `rm.<id>` = badges held (§2.4), before the autosave.
- **Loss.** 09 §6's whiteout. The trainer goes back to its post unbeaten.
- **Beaten.** Sight off, decal gone; talking plays `lines.after`.

### 2.4 Rematches

| Trainers | `rematch` | Available when | Team |
|---|---|---|---|
| Most route trainers | `false` | never | — |
| About 1 in 3 route trainers (Kenora flags 25 of 77) | `'badge'` | `badges > rm.<id>` and `day > beat.<id>` | The band at the current badges, at that band's largest size |
| The same trainers after `champ` | `'badge'` | once per game day | Top 62-68, 5-6 members, base tier hard (§3.5) |
| Gym, keeper and story trainers | — | 05 and 04 | — |

- Rematches are talk-to-start (verb `rematch`), never sight, and pay the full purse.
- `rm.<id>` is a numeric save flag family, declared by 14's compiler like `met.*`.

## 3. Classes, teams and tiers

### 3.1 Data

```ts
// src/data/adventure/trainers.json. The only AdvTrainerDef: route rows (here), 04 §3.4's story rows, 05 §2.4's gym trainers
// and 05 §1.4's KeeperDef, which narrows it. 04 §5 and 05 §1.4 cite this block instead of declaring their own (§6).
type Tier = 'easy' | 'normal' | 'hard' | 'champion';                // AI_TIERS, public/sim/battle.js
// PayClass: 15 §7 (src/adventure/items/types.ts): 'kid' | 'local' | 'skilled' | 'veteran' | 'gym' | 'warden' | 'staker'
//   | 'assessor' | 'proprietor' | 'rival' | 'friend' | 'ringkeeper' | 'keeper' | 'league' | 'elite' | 'champion'
interface AdvTrainerDef {
  id: string; class: string; name: string; who?: string;          // who: 04 CharacterDef id; id = the NPC's id for route trainers
  tier: Tier | 'byBadges';                                         // route rows: 'byBadges' (§3.5); story rows: a Tier (04 §3.4)
  level: { fixed: number } | { cap: number } | { wild: number } | { route: number } | { league: true };   // route: rel 0..3; league: 05 §3.1
  team?: TeamMon[];                                                // authored; the first n are used, in list order. Story, gym, keeper rows: required
  pool?: string;                                                   // ClassDef pool biome when team is absent
  start?: 'sight' | 'talk';                                        // default: sight on routes and in dungeons, talk elsewhere
  sight?: { r?: number; half?: number; scan?: [number, number, number]; lit?: true };
  tag?: string;                                                    // partner trainer: 09's tag pair
  lines?: { say: string; say2?: string; lose: string; after: string };   // 14's lib.trainer fields; required on the rows it runs
  rematch?: 'badge' | false | { ace: number };                     // { ace }: 05 §1.4's keeper rematch
  pay?: PayClass;                                                  // 15 §5.1 purse class; default: the ClassDef's
  mayLose?: true; purse?: false;                                   // 04: rival fights; no purse at all
}
type MoveAt = [move: string, level: number, tm?: true];            // 05 §1.4: knows the last four whose level <= its own
interface TeamMon { species: string; d: number; evo?: [level: number, species: string][]; moves?: string[] | MoveAt[]; item?: string; ability?: string; from?: number }
// src/data/adventure/classes.json (new, ≈ 6 KB): route classes only
interface ClassDef {
  id: string; label: string; tierOffset: -1 | 0 | 1; pay: PayClass;          // 'kid' | 'local' | 'skilled' | 'veteran' (§3.4)
  pools: Record<string, [species: string, weight: number, minBadges?: number][]>;   // keyed by 03 biome id
  looks: string[]; rest: 'idle' | 'idle_fold'; act: Activity; sight: 'fixed' | 'scan';
}
```

- **One definition.** 04 §5 and 05 §1.4 drop their own declarations and cite this one (§6). 04's rows fit as they are, plus `pay`: `tier` and `level` only widen, and story rows keep `team`. `KeeperDef extends AdvTrainerDef` still type-checks, because each field it redeclares narrows one here: `level: { cap: 0 } | { league: true }`, `team: KeeperMon[]` (a `TeamMon` with `from` set and `MoveAt[]` moves), `rematch: { ace }`.
- **`lines`** is required when `lib.trainer` runs the row: a `ZoneNpc` with `trainer` and no `talk` script of its own (route trainers, 05 §2.4's gym trainers, 14's terrace Stakers). Story and keeper rows omit it: 04's and 05's scripts speak for them and start the fight with the `battle` op.
- **`pay`** is a key into `purse` in 15's `economy.json`, never a number here. A row without `pay` takes its `ClassDef.pay`. Rows whose class has no `ClassDef` (04's and 05's) name theirs from 15 §5.1: `rival`, `friend`, `staker`, `assessor`, `proprietor`, `ringkeeper`, `gym`, `warden`, `keeper`, `league`, `elite` or `champion`. `purse: false` rows need none.

### 3.2 Levels and team size

```
CAPS = [15, 19, 24, 29, 34, 38, 42, 46, 56]                        // 03 §3.1
top  = badges == 0 && zone.opening ? min(opening.hi - 1 + rel, 11) // 03's opening bands; rel 0..2
     : champ && rematch           ? 62 + 2 * rel                   // 01 §6.4's post-game 60-70
     : min(CAPS[b] - 5 + rel, CAPS[b] - 2)                        // 2D ADVN.range('route'); rel 0..3
levels: the last member is `top`; the k-th before it is top - 1 - (k % 2)
size n: SIZE[b] = [[1,2],[1,2],[2,3],[2,3],[3,4],[3,4],[4,6],[4,6],[4,6]], post-game [5,6]   // 2D ADVN.SIZE; n by hash(id)
```

| Badges held | 0 (opening) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | post |
|---|---|---|---|---|---|---|---|---|---|---|
| Wild (03) | 3-11 | 11-15 | 16-20 | 21-25 | 26-30 | 30-34 | 34-38 | 38-42 | 48-52 | 60-70 |
| Route top | 4-11 | 14-17 | 19-22 | 24-27 | 29-32 | 33-36 | 37-40 | 41-44 | 51-54 | 62-68 |
| Members | 1-2 | 1-2 | 2-3 | 2-3 | 3-4 | 3-4 | 4-6 | 4-6 | 4-6 | 5-6 |

- **Opening tops:** T01 and R01 4-6, R02 7-9, D01a 8-10, D01b 10-11. All are under the D01 Onix (12) and level with G01's trainers (10-12, 05 §2.4).
- **Layering**, at every badge count: wild < route trainers ≤ Stakers (cap − 2, 04) < keeper ace (cap). D10's 51-54 matches 03's 50-54.

### 3.3 Team generation

`teamFor(def, badges)` in 04's `src/adventure/story/teams.ts` gains the `route` kind:

1. **Species.** `team` if present. Otherwise draw from `ClassDef.pools[biome]` by weight, honouring `minBadges`, with at most 2 of one species, using `rng(hash(id + '|' + badges + '|' + wins))` (02 `core/rng`).
2. **Size.** n from `SIZE[b]` by the same hash; take the first n.
3. **Levels** as in §3.2. Then `evolveTo(id, lv)` **new**, a port of 2D `ADVW.evolve`:
   - it follows level evolutions only (no stones, trades or friendship);
   - it stops before a Grade B or C form unless `evo` names it. Mankey stays Mankey past 28 (Primeape is Grade B), Psyduck past 33 (Golduck), Machop past 28 (Machoke).
   - Geodude, Zubat, Cubone, Abra, Doduo and the Nidoran lines evolve as usual (all Grade A, checked).
4. **Moves.** `moves` if given, else `ADVP.moves(id, lv)`: the last four level-up moves that `legalMoves()` allows (05 §2.4's rule).
5. **Ability and nature.** Ability slot 0 or 1 by hash, never hidden (hidden abilities are 05's Keeper's Lore). A neutral nature by hash (Hardy, Docile, Serious, Bashful, Quirky), so route trainers sit below the keepers' Adamant or Modest.
6. **Items.** None before 5 badges, then a Sitrus Berry on the last member. Aspirants use 05 §2.6's schedule.
7. **Grade.** Slice teams are 100 % Grade A; v1 route slots at least 80 % (04 §7 rule 8); never Grade C.

`tools/adv-check.mjs` prints every generated team, so a good one can be frozen into `team`.

### 3.4 Classes

The class names are original. Pools lead with 03 §5.4's Grade A species, each checked against `src/data/roster.json` and the Grade A set; ᴮ marks Grade B.

| Class | Archetype | Zones | Pool | Tier | Pay (15 §5.1 base) | Act | Sight |
|---|---|---|---|---|---|---|---|
| Greenwalker | youngster, lass | R01-R03, R14 | Meowth, Mankey, Doduo, Nidoran♀, Nidoran♂, Eevee, Psyduck | −1 | `kid` (16) | stand | fixed |
| Drover | rancher | R02, R07, R08 | Tauros, Doduo, Ponyta, Growlithe, Nidoran♂ | 0 | `local` (24) | fold | scan |
| Wader | fisherman | R01, R04, R06, T04's edge | Psyduck, Goldeen, Poliwhirl, Slowpoke, Staryu, Seel | 0 | `local` (24) | fish | fixed |
| Picker | picnicker | R03, R05a | Oddish, Bellsprout, Exeggcute, Eevee, Nidoran♀ | 0 | `local` (24) | farm | fixed |
| Forager | camper, bug catcher | R05b, R06, D02 | Oddish, Gloom, Venomoth, Pinsir, Weepinbell, Parasᴮ | 0 | `local` (24) | pickup | scan |
| Reedcutter | fen worker | R06 | Poliwhirl, Koffing, Gastly, Psyduck | 0 | `local` (24) | chop | fixed |
| Delver | miner, ruin explorer | D01, D04, D05 | Zubat, Geodude, Onix, Diglett, Kabuto, Omanyte, Cubone | 0 | `skilled` (36) | torch | scan |
| Fellwalker | hiker | R07, R08, R10 | Geodude, Machop, Onix, Cubone, Clefairy | 0 | `local` (24) | stand | scan |
| Deckhand | sailor | R14, S01, T04's quays | Seel, Staryu, Crabrawler, Machop, Wimpod, Psyduck | 0 | `local` (24) | rail | fixed |
| Reef Swimmer | swimmer | S01, S02, D07 | Staryu, Goldeen, Seel, Poliwhirl, Lapras (5+ badges, weight 2) | 0 | `local` (24) | swim | scan |
| Stargazer | psychic | R04, D03, D08a | Abra, Drowzee, Mr. Mime, Clefairy, Exeggcute | 0 | `skilled` (36) | stand | fixed |
| Millwright | engineer | R09, D05 | Electabuzz, Porygon, Koffing, Weezing, Machop, Magnemiteᴮ | 0 | `skilled` (36) | fix | fixed |
| Snowshoer | skier | R10, R11a, R15 | Dewgong, Crabominable, Seel, Swinubᴮ, Snoruntᴮ | 0 | `skilled` (36) | fold | scan |
| Canyoneer | ruin maniac | R12 | Sandshrew, Diglett, Cubone, Marowak, Lycanroc, Geodude | 0 | `skilled` (36) | stand | scan |
| Ashwalker | kindler | R13, D06a | Growlithe, Vulpix, Ponyta, Koffing, Magmarᴮ | +1 | `skilled` (36) | fold | fixed |
| Aspirant | ace trainer | R11b, D10, post-game | One fully evolved Grade A species per type | +1 | `veteran` (60); D10 rows `league` (60) | fold | scan |

- **Owned elsewhere.** Staker and Assessor (04); Farmhand … Kiln-warden (05 §2.4). They have no `ClassDef`, so their rows name `pay` (§3.1). Non-battling roles: Wardens (04), the Ring Steward (05), clerks, travellers.
- **Pay.** The column names 15 §5.1's classes; the bases in brackets are shown for reading and live only in 15's `economy.json`. Delvers work the dungeons and pay as `skilled`; Fellwalkers are the fells' locals. D10's Aspirants name `pay: 'league'`, 15's class for D10 trainers, at the same 60. Assume about 9 trainers a step (15 assumption 4), split evenly over each step's classes from the Zones column. Against 15 §5.2's flat base of 28, route purses then run from −24 % at step 1 (mostly `kid`) to +50 % at step 7 (`skilled` and `veteran`). Each step's total purse stays inside 15 §5.4's ±20 % (step 7: +15 %), and steps 0-7 come to +3 % in all. 15's check runs on the real list.
- **Density.** About 80 route trainers in v1 (01 §6.3), roughly 5 per km of 03's main paths: 01 §2.2's 6-8 trainers per 2-hour session.

### 3.5 CPU tiers

| Badges held | 09 base | −1 classes | 0 classes | +1 classes |
|---|---|---|---|---|
| 0-1 | easy | easy | easy | normal |
| 2-7 | normal | easy | normal | hard |
| 8, post-game | hard | normal | hard | champion |

`AI_TIERS` in `public/sim/battle.js` is untouched (05 §2.6 lists it). Easy's `swap` is 0, so a Greenwalker never swaps by choice before 8 badges.

### 3.6 Slice roster

01 §6.2 asks for 8 route trainers: 3 on R01, 3 on R02 and 2 in D01 (04 §4.4). All are Grade A, at 0 badges, tier easy.

| Id | Class, name | Spot | Team, last out at right | rel |
|---|---|---|---|---|
| `r01.wader.cass` | Wader Cass | the weir, facing the bank path | Goldeen 5, Psyduck 6 | 2 |
| `r01.green.tam` | Greenwalker Tam | ford sign | Meowth 5 | 1 |
| `r01.green.ivy` | Greenwalker Ivy | bridge-yard lane | Oddish 5, Nidoran♀ 6 | 2 |
| `r02.drover.ellis` | Drover Ellis | first sheepfold, scanning | Doduo 7 | 0 |
| `r02.green.pip` | Greenwalker Pip | stile wall | Mankey 7, Meowth 8 | 1 |
| `r02.drover.bryony` | Drover Bryony | spur top, scanning | Doduo 8, Tauros 9 | 2 |
| `d01a.delver.hollis` | Delver Hollis | barrow entry | Zubat 8, Geodude 9 | 1 |
| `d01a.delver.marn` | Delver Marn | lintel gallery | Zubat 9, Diglett 10 | 2 |

- R01's three keep their sight off while `!has.partner` (04 S03) and are met on the way home (S10): the slice's easy wins.
- Rematchable: Ivy, Bryony and Marn.
- **Prize.** 3 `kid` (Tam, Ivy, Pip), 3 `local` (Cass, Ellis, Bryony) and 2 `skilled` (Hollis, Marn) pay 1,516 in all at these tops, against 15 §5.2's slice line of 8 × 28 × 7 = 1,568.

### 3.7 If the owner picks Kenora

03 §11's importer maps its 14 trainer kinds:
- youngster and lass → Greenwalker;
- picnicker and camper → Picker or Forager, by biome; bug-catcher → Forager;
- hiker, backpacker, ranger and black-belt → Fellwalker; rancher → Drover;
- ruin-maniac → Delver; worker → Millwright; ace-trainer → Aspirant; leader → 05.

Its `rematch` column sets `rematch: 'badge'`.

## 4. Town crowds

```ts
interface CrowdDef {                   // zone.json crowds[] (new)
  id: string; pool: string[];          // crowd PresetDef ids
  count: Partial<Record<Block, number>>;   // members alive per block
  doors: string[];                     // spawn and despawn points (ZoneDef.spawns keys): doors, lane ends
  pois: { at: string; act: Activity; dwell: [number, number]; cap: number }[];
  lanes: string;                       // lane graph baked from 07 Paths marked `lane: true`
  say: string; bark?: string;          // key prefixes: 1 talk box; ambient bubbles (14's `bark`)
}
```

- **Seed.** `rng(hash(zone, clock.day, block))` picks presets, variants, walking speeds and POIs.
- **Life cycle.**
  - Members spawn at a door that is out of view and at least 25 m from the camera (the spawner's never-in-view rule).
  - They walk the lane graph to a POI with free capacity and do its activity for `dwell` (20-90 s), then pick another POI or leave by a door.
  - They despawn at a door, or out of view beyond 60 m. The live count eases toward `count`, one member every 3 s.
- **Speech.** Talking gives one `say` box picked by the member's seed. Ambient chatter is 14's `bark` bubble, at most one per zone every 20 s.
- **Yielding.** A running player (over 4 m/s, closing within 1.2 m) gets a 1 m side-step; near a fight, members yield and watch (§1.4).

| Zone | Day / night | POIs |
|---|---|---|
| t01 Brambleford | 4 / 1 | green, mill yard (`carry`), jetty rail, paddock gate |
| t02 Lanternfair | 10 / 12 (night market, `lantern`) | stalls (`call`, `chest`, `eat`), quay rail, footbridges, benches (`sit_talk`) |
| Other towns | 6 / 3 | per town |
| Routes | 0-2 travellers | the two end towns |

## 5. NPC bodies: sources, clips, cost

### 5.1 Sources

| Source | What is there | Adventure use |
|---|---|---|
| Customiser parts (`public/avatar/`, `docs/customiser/`) | Phase 0: about 250 items on `gf-teen-1` (7 MB). Phase 1: base body, dye. Phase 2: Tier B adult, kid and prop parts, `mergeAvatar()` | **Every NPC** |
| LGPE converted GLBs (`../PokeSolo/assets/converted/tr*.glb`; 26 files, 1.1-2.3 MB) | Whole rigs with textures and no clips. 21 are named characters: 04's 16 identity donors, Lt. Surge, the Rocket boss and Bruno, and the player kits Chase and Elaine (identity donors for NPCs, §5.3). The other 5 are generic classes (`tr0026`, `tr0028`, `tr0031`, `tr0033`, `tr0034`) | Donors through Tier A (teen family) and Tier B; whole bodies would need a retarget for each of 9 templates |
| LGPE rig folders (`../PokeSolo/assets/LGPE-Trainers/chara/data/tr/`, 99) | `.gfbmdl` plus DDS; no `.gfbanm` anywhere | Phase 2 Tier B: adult and kid faces, hats, glasses, gloves, held props (rod, spanner, stick, sketchbook) |
| Masters EX (`public/trainers/*.glb`, 17; sources in `../PokeSolo/assets/trainer-src/masters/`) | 583-971 KB each; measured on 3: 5.8-6.9k tris, 4-5 primitives, 80-118 joints, 8 clips | **None.** They stay in Battle vs CPU and serve as the cost reference for one whole-body person |
| Quaternius UAL1 and UAL2 Standard (`../PokeSolo/assets/trainer-src/ual/`, CC0) | 46 + 43 clips | Every NPC clip (§5.4), through `MAP` in `tools/build-trainers.py` |

### 5.2 From preset to body

```ts
// src/data/adventure/people.json (new, ≈ 40 KB at 120 presets)
interface PresetDef {
  id: string;                                       // 'adult.drover.1'
  look: { height: number; p2: Look; p0?: Look };    // as 04 CharacterDef.look
  rest: 'idle' | 'idle_fold'; voice?: string;       // 13's voice id; 04's tick stays the base pitch
  props?: string[];                                 // 'rod@RHand', 'lantern@LHand', 'sack@Spine3', 'crook@RHand', 'stake@Spine3' (04)
  vary?: { slot: Slot; designs?: string[]; dye?: string[][] }[];   // crowd variants, by the member's seed
  crowd?: true;
}
```

`src/adventure/actors/people.ts` **new**:
1. `resolveLook(look)` (customiser `look.ts`), using `p0` until Phase 2's parts exist.
2. `buildAvatar(look)`, then `mergeAvatar(body, { atlas: 512 })`, or 1024 for named characters.
   - Atlas packing and geometry concatenation run in `src/avatar/merge.worker.ts` **new** (`OffscreenCanvas`, transferable arrays).
   - The main thread only creates the `SkinnedMesh` and uploads (at most 2 ms), one body per frame, on 02's `near` lane.
   - The merged body keeps `AvatarBody`'s skeleton length, `rig.cap` = 144 bones (82 rig joints, then the chain slots; unused slots hold the `_spare` bone, `src/avatar/assemble.ts`). Every atlas is made with the same sampler settings.
3. **Cache, shared materials, clones.** A body is cached per `lookKey(look)` and variant; height is only the clone's scale (step 4).
   - The cache entry owns the merged geometry, the atlas and **one material per primitive**: the body material on that atlas, and the eye material. Every NPC of that body draws with those two, with their blended twins (`twin()` in `src/engine/toon.ts` keeps one per material) and with their ink materials (`toonOutlinePass` keys its outline material on the source material).
   - Each NPC is a `cloneSkinned()` (three's `SkeletonUtils.clone`, as `src/battle/trainer.ts` imports it). `Mesh.copy` shares geometry and materials by reference, so only the bones, the `AnimationMixer` and a `ToonFx` of plain `{ value }` holders are per copy. `TrainerModel` re-runs `toonifyCharacter()` on every clone today, which makes new uniform nodes per copy; NPCs never call it.
   - The template's meshes are cloned with empty `userData`: `Object3D.copy` JSON-copies it, which turns a `Color` into a number and would serialise `setFade`'s materials. Each clone then gets its own `userData.fx` and its own mesh list for `setFade`.
   - Per-person values are 09 B9's per-object nodes, built once at module level: `const FLASH = uniform(0).onObjectUpdate(({ object }) => object.userData.fx.flash.value)`, and the same for `tint`, `tintAmt`, `rim`, `rimAmt`, `fade` and `eye`, the blink row (0 open, 1 half, 2 closed).
   - The eye graph offsets V by `eye / 3`, since every eye sheet has 3 rows (`src/avatar/face.ts`). `AvatarFace` writes `fx.eye.value`, instead of moving the `offset` of a per-body texture clone, as `AvatarBody.make()` does today.
   - Per-preset values (baked dye, `hatClip`) are material properties read through `materialReference()`, as 23 §5.1's library does, never per-material `uniform()` nodes.
4. **Scale** is `TRAINER_SCALE` (1.4) × `AVATAR_FIT` (1.6 / rig height) × `height`: a height of 1.0 stands 2.24 m.
5. **Warm-up and node builds.** three caches node builds (`NodeManager.getForRender()`, `nodeBuilderCache`) by the render-object key: `RenderObject.getCacheKey()` in three 0.187, which is the material key plus the scene's lights and render context. That key sees:
   - nodes by their ids;
   - a texture only by mapping, channel, filters and wrapping;
   - a skeleton only by its bone count, geometry only by attribute names and sizes, and the object only by `receiveShadow` (false on every body, `toonifyCharacter()`'s rule);
   - a material number only as zero or non-zero.

   Under steps 2-3 every merged NPC matches on all of these. So:
   - `warmScene()` (23 §5.2) draws one merged NPC once in each of its passes (solid, blended twin, ink, shadow), and that covers every preset of the session.
   - `prepFade()` runs once per cached body, not per NPC.
   - Spawning an NPC of a cached body costs one clone. A preset new to the session also costs its merge and one atlas upload. Neither builds a node, so people stay out of 23 §5.3's budget of ≤ 3 builds per overworld frame, and fights see none (23 F6).

   Things that break the sharing:
   - a per-copy or per-material `uniform()` or `texture()` node, because a node's cache key is its id (perf-audit P3);
   - a morph texture, which sets `objectSpecific` and bypasses the cache;
   - an atlas with other filters or wrapping;
   - a material number that is 0 on some presets only.

   §7 check 8 tests for this. If 09 assumption 3's gate fails, NPCs take 09's fallback: owned materials per body, built ≥ 300 ms apart on the `near` lane at ≤ 3 builds a frame (23 §5.3), before the body is shown.

### 5.3 Faces

A generic preset never uses a named character's face donor (04 §3.2 rules 1 and 4) or an identity donor. 04's list misses three: `tr0010` (Lt. Surge), `tr0015` (the Rocket boss) and `tr0019` (Bruno). For NPCs, named and generic, it also misses the two player kits, `tr0001` (Chase) and `tr0002` (Elaine). They are Let's Go's named protagonists, and a crowd wearing their faces reads as them (01 P4).
- **Faces and hair.** No NPC takes a face or hair from `chase` or `elaine`. `DEFAULT_LOOK` (`src/avatar/look.ts`) is the whole Chase kit, so no preset starts from it.
- **Clothes.** The kits' tops, bottoms, hats, shoes and bags stay in the pool only when mixed: no NPC has top, bottom and shoes all from one kit with no dye. This covers 04's `p0` stand-ins too (§6).

| Phase | Faces for generic people | Rule |
|---|---|---|
| 0-1 | Camper `tr0034`, Picnicker `tr0035` and Psychic `tr0049`: 3 faces and their 3 hair parts. The Psychic's second colourway, `tr0049_02`, is an outfit only. Phase 1's dye gives each person a skin tone (8) and a hair colour (16) from the palettes of customiser §6.2. `tr0083` and `tr0084` belong to Wynn and Juno. The avatar index's `sketcher` (`tr0090`) waits for open question 4 | A variant is face × skin tone × hair colour. At most 2 visible people per variant, and 4 per face, in a zone. Without the dye each face is one variant: at most 6 generic people in view |
| 2 | About 40 more from Tier B (Adult A-D, kid templates; local-assets §2.2), minus identity donors and `tr0055`, `tr0056`, `tr0085` | At most 2 per variant per zone |

The slice fits with the dye. t01 is the busiest zone: Edda's and Hob's `p0` stand-ins, Mrs. Ashby, the angler, the child and 4 crowd members put 9 generic faces in view, against 12 slots (3 faces × 4). Without Phase 1's dye, t01's crowd peak drops from 4 to 1.

Until Phase 2, children are teen bodies at height 0.85; a real child needs the kid template ("a kid stays a kid", local-assets §7).

### 5.4 Clips

- **What NPCs share with the avatar.** 06 §7 bakes the avatar's clips onto `gf-teen-1` with `tools/build-trainers.py --rig gf` and the arm fix: walk, run, sprint, hop, talk, interact, pickup, swim and the 8 trainer clips. Its `ClipMeta` goes in `public/avatar/clips.json`. NPCs use the same `AvatarAnimator`.
- **NPC-only clips** ship in `public/avatar/clips-adv.bin`, loaded by the adventure chunk. Names below were checked in the libraries on disk.

| Clips | UAL source | Used by |
|---|---|---|
| walk_formal | UAL1 `Walk_Formal_Loop` | Wardens, Assessors |
| sit_in, sit, sit_out, sit_talk | UAL1 `Sitting_Enter`, `Sitting_Idle_Loop`, `Sitting_Exit`, `Sitting_Talking_Loop` | benches, banks, `fish` |
| push, fix, torch, drive | UAL1 `Push_Loop`, `Fixing_Kneeling`, `Idle_Torch_Loop`, `Driving_Loop` | carts, Millwrights, Delvers, the Kettering carriage |
| lantern, rail, call, carry, eat, chest, chop | UAL2 `Idle_Lantern_Loop`, `Idle_Rail_Loop`, `Idle_Rail_Call`, `Walk_Carry_Loop`, `Consume`, `Chest_Open`, `TreeChopping_Loop` | Lanternfair, jetties, mill sacks, the market, Reedcutters |
| farm, plant, water | UAL2 `Farm_Harvest`, `Farm_PlantSeed`, `Farm_Watering` | Pickers, farmhands |

- **06's unverified names.** The hop is UAL1 `Jump_Start`, `Jump_Loop` and `Jump_Land`; there is no separate fall clip.
- **Gaps.** No wave, point or fishing clip: `fish` is `sit` plus a rod prop, a wave uses `call`, a point `command`. UAL2's paid Source pack has fishing (animation.md §7).
- **Format, measured on `public/trainers/red.glb`.** Its 8 clips on 93 joints are 2,232 glTF channels: 448 KB of JSON and 60 KB of meshopt keyframes, about 64 KB a clip.
  - Repacked as `tools/pack-clips.mjs`'s `GFC1` with rotation tracks plus the root's translation (the customiser rule, §4.7), they are 183 KB: about 23 KB a clip (98 KB of meta, 85 KB of 16-bit keys).
  - The 19 NPC-only clips come to about 0.45 MB at that average; longer loops cost more. 06's avatar clips should ship the same way.

### 5.5 Budgets

| Distance from camera | Mixer | Drawn | Logic |
|---|---|---|---|
| Under 25 m | 60 Hz | yes | brain 5 Hz, movement on 06's solver |
| 25-60 m | 15 Hz | yes | same |
| 60-90 m | 0: pose frozen, bone `matrixWorldAutoUpdate` off | yes | brain 5 Hz |
| Over 90 m, or indoors with that interior closed | — | hidden | schedule only |

- **Priority** for the 16 visible slots: story, then trainers, villagers, crowd. Crowd members over the cap despawn first.
- **Shadows.** `castShadow` is never toggled (02 §5.4); far NPCs fall outside the sun's shadow map anyway.
- **Near the lens.** NPCs fade with 09's `lensFade()` (06 §6.2).

| Per zone | Budget |
|---|---|
| Skinned people resident | ≤ 24; ≤ 40 over 3 resident zones |
| Visible, avatar included | ≤ 16 (02 §5.3) |
| Distinct presets | ≤ 20 |
| NPC partner Pokémon | ≤ 4, counted in 01's 24 animated Pokémon |
| Draw calls | A merged person: 2 primitives × (main, ink, shadow) = 6. 16 people = 96, plus at most 6 decals, inside 01's 350 |
| Unmerged, for comparison | About 15 primitives, so 45 calls a person; S06's 7 people would cost 315. **`mergeAvatar()` is a slice dependency** |
| GPU memory | A 512² atlas with mips is 1.4 MB, geometry 0.2-0.4 MB; a named 1024² body about 6 MB. 20 presets + 4 named ≈ 60 MB |
| CPU | Mixers, skeletons and drivers ≤ 1.0 ms of 02's 3 ms presentation slice; brains and sight ≤ 0.3 ms of its 1.5 ms tick (movement is inside 06's 0.4 ms). Estimate: 0.05-0.15 ms per person at 60 Hz, to measure in `lab.html?crowd` **new** |
| Download | `people.json` 40 KB, `classes.json` 6 KB, `clips-adv.bin` ≈ 0.45 MB, props ≈ 0.15 MB, NPC dialogue ≈ 0.1 MB. Parts are the customiser's |

Slice zones:

| Zone | Named | Trainers | Others | Crowd peak | Visible peak |
|---|---|---|---|---|---|
| t01 | Edda, Wynn, Hob, Mrs. Ashby | 0 | angler, child, 2 clerks (indoors) | 4 | 10 |
| r01 | Tamsin, Juno, Aldous | 3 | gate Warden | 2 travellers | 9 |
| r02 | Moray, Tamsin, Juno, Aldous, Breck, Wynn | 3 | 2 Stakers | 0 | 9 (S06) |
| d01a, d01b | Wynn | 2 | — | 0 | 3 |
| g01 | Hob | 3 (05) | Ring Steward | 0 | 5 |

The slice needs about 26 presets: 8 named characters and about 18 generic people.

## 6. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/battle/trainer.ts` | Export `TRAINER_SCALE`. Besides 09's `lensFade()` and 02's `TrainerReactions`, add `SpectatorReactions` |
| 09's `adventure sidestep side` patch (`tools/sim-adventure.mjs`) | `me = -1` dodges both sides, for watchers. `sidestepFrom` has 7 side tests (5 `!== 0`, 2 `=== 0`), not 8; all must read `me` |
| `tools/build-trainers.py` | With `--rig gf` only: §5.4's clips join `CLIPS` and its loops join `LOOPS`. The 17 presets don't change |
| `tools/pack-clips.mjs` | A `--glb <in> --out <bin>` mode: glTF animations → `GFC1` with `units: 'model'`, rotation tracks plus root translation. `loadGameFreakClips()` already binds by bone name and skips the rescale for `units: 'model'` |
| Customiser `src/avatar/merge.ts` | Phase 2's `mergeAvatar()` comes into the slice, with `{ atlas: 512 \| 1024 }` and the worker path. It keeps the `rig.cap` (144) bone list and makes every atlas with the same sampler settings, so all merged bodies share one render-object key (§5.2) |
| `src/engine/toon.ts`, `src/avatar/assemble.ts`, `src/avatar/face.ts` | 09 §10.2's per-object nodes on `object.userData.fx`, plus `eye` (the blink row) in the eye graph. `AvatarBody` builds part materials from those shared nodes (customiser §8.3's `toonMaterial()`), not a `toonifyCharacter()` per part, and stops cloning eye textures; `AvatarFace` writes `fx.eye.value`. NPC clones never call `toonifyCharacter()` |
| 02 §7 systems | "NPC routines" splits into `npc-brain` (5 Hz) and `crowd` (2 Hz); "trainer sight" gains the dwell, the off rules and the decal |
| 02 §9 `ZoneDef` | `npcs[]` becomes `ZoneNpc`; new `routines[]` and `crowds[]` |
| 04 §3.2 rule 1 | Identity donors add `tr0010`, `tr0015` and `tr0019`. For NPCs, named and generic, they also add the player kits `tr0001` (Chase) and `tr0002` (Elaine): no NPC face or hair from them (§5.3) |
| 04 §3.2 `p0` column | Mixed parts, never a whole kit: no `p0` look has top, bottom and shoes all from `chase`, or all from `elaine`, with no dye. `p0` faces and hair come from §5.3's Camper, Picnicker and Psychic, plus dye. So the "Elaine kit" and "Chase kit" entries for Edda, Tamsin, Aldous, Hob and Moray change. Rule 4 holds for `p2`. In `p0` those five share 3 face donors, and two who share one differ in skin tone and hair colour |
| 04 §5 `AdvTrainerDef` | The declaration goes; 04 §5 cites §3.1 here. Story rows keep `team`, omit `lines` and add `pay` (`rival`, `friend`, `staker`, `assessor`, `proprietor`, `ringkeeper`; 15 §5.1) |
| 04 §5 `teams.ts` | `teamFor()` handles `{ route }`, `pool`, `evolveTo()` and neutral natures |
| 05 §1.4 `KeeperDef` | `extends` §3.1's `AdvTrainerDef` instead of 04 §5's; its narrowings stand (§3.1). Keeper, Elite and Champion rows name `pay` (`keeper`, `elite`, `champion`). 05 §2.4's gym trainers name `gym`, door wardens `warden`, and both carry `lines` |
| 06 §5, §6.4 | `Interactable.verb` adds `battle`, `rematch`, `shop` and `heal`; the talk rig's speaker range covers 12 m for `spotted` threads |
| 07 | `Marker.data` for `npc` and `trainer` holds `ZoneNpc`; `Path` gains `lane?: true`, and those paths bake into crowd lanes |
| 09 §2.2, §3.2 | A route trainer's tier = base + `ClassDef.tierOffset`. §3.2's prize cites 15 §5.1 (`economy.purse[pay]` × top level) instead of `ADVN.pay` |
| 14 | Op `approach`; `rm.*` declared beside `met.*`; §4.2's `spotted` row follows §2.2 here |
| 15 §5.1, §8 | §3.4 assigns the route classes `kid`, `local`, `skilled` and `veteran`. 15 §8's `pay?: PayClass` row for 04 §5 lands on §3.1's `AdvTrainerDef` |
| `src/adventure/actors/npc.ts`, `actors/people.ts`, `world/crowd.ts`, `world/sight.ts` **new** | §1, §2.1, §4, §5 |
| `public/sim/battle.js` (generated), the generated `public/ui/*.js`, `src/data/trainers.json` | None |

## 7. Checks (`tools/adv-check.mjs`, people pass)

1. **Looks.**
   - Presets resolve, and §5.3's face rules hold per zone and block.
   - No NPC look (a preset, or 04's `p0` and `p2`) takes a face or hair from `chase` or `elaine`, or has top, bottom and shoes all from one of them with no dye.
   - No Masters preset; no part from `tr0055`, `tr0056`, `tr0085`, `tr0016` or `tr0017` (04).
2. **Rows and teams.**
   - Every row has `team` or `pool`; story, gym and keeper rows have `team`. `lines` is present wherever §3.1 requires it.
   - Every row without `purse: false` resolves a `PayClass`, its own or its `ClassDef`'s, that exists in 15's `economy.json`.
   - Every trainer at 0-8 badges and in the post-game: species in the roster and in `ADV_DEX`, legal moves, §3.2's sizes and levels, §3.3's Grade rule.
3. **Sight.**
   - No sight trainer in a `kind: 'town'` zone.
   - Cones lie on fightable ground (03 §8 rule 3).
   - `cutBox` at the 12 m hail point, tried from 8 bearings, keeps at least 35 % open cells.
   - Cones of two trainers that aren't a `tag` pair are at least 40 m apart.
   - At least half of each route's sight trainers can be passed by a path that stays outside every cone.
4. **Routines.** Every spot exists and can be reached from the previous step's spot on the nav grid within 120 m.
5. **Budgets.** §5.5's limits, per zone and per block.
6. **Copy.** Keys exist; at most 96 characters a box; 04 §7's banned-names scan.
7. **Fight length.** `tools/balance-check.mjs --adv` **new** runs each band's generated teams against a reference party at 05 §2.6's expected lead level, 40 fights per band. Medians: 25-60 s at 0-1 badges, 60-120 s from 6 badges (01 §2.1).
8. **Node builds** (in the browser: `lab.html?crowd&perf` **new**, reading `?perf`'s node-build counter, `builds.total` in `src/engine/perf.ts`):
   - After `warmScene()` and one NPC drawn, spawning 10 NPCs of warmed presets adds 0 node builds.
   - Spawning 1 NPC of a preset not drawn yet this session adds 0 node builds (§5.2 step 5).
   - 10 NPCs of one preset share its 2 materials: their meshes reference the same material objects.
   - Two NPCs of one preset flash, fade and blink apart (09 assumption 3's per-object test, run on people).

## 8. Edge cases

- **Mid-hop or mid-drop.** The spot waits until the player is grounded, at most 0.5 s.
- **Surfing.** A Reef Swimmer swims up to 12 m. If `cutBox` can't reach 35 % open cells, it says one line ("Meet me on the bar!") and waits at the nearest sandbar (03 §8 rule 5).
- **Zone edge or gate.** `cutBox` shifts inward (02 §6.1), and the leads are re-placed at the box spawns.
- **Reload mid-approach.** The thread restarts (14) and positions derive from time, so the trainer is back at its post, unbeaten.
- **Timed trainers.** A trainer gated by `when` (a night-only Stargazer) keeps its `beat.<id>` while hidden.
- **Box over a door.** Interior NPCs stay inside; crowds don't use that door until the fight ends.
- **Online, post-game.** NPC and trainer state is per player (04 §8). Crowds match across clients through the shared clock and seed.

## Assumptions

1. The block hours above; the lighting work owns the exact edges, and only the names come from the region data.
2. The customiser's `mergeAvatar()` and Phase 1's dye land before the slice ships (§5.3's face rule needs the dye), and Phase 2's Tier B parts before v1. `OffscreenCanvas` works in a worker in desktop Chrome and Edge (01 assumption 4).
3. Measured: clip sizes on `red.glb` and `lyra.glb`, Grade A status of every species named here, and the UAL clip names. Read in the code: the render-object key's fields (three 0.187 `RenderObject.getCacheKey()` and `getMaterialCacheKey()`), `rig.cap` = 144 and the face donors in `public/avatar/index.json`, and the 26 converted rig names. Estimated: 0.05-0.15 ms per person, and 0.2-0.4 MB of geometry per preset. The pay figures in §3.4 assume an even class split per step.
4. `DEX.items` has `sitrusberry` (05 relies on it too).
5. Quaternius clips on `gf-teen-1`, with the arm fix, reach the quality of today's 17 presets. Native Let's Go clips (customiser O1) would replace them with no data change.
6. 06, 07, 09, 13 and 14 were still being revised; this section cites their decisions, not their details. 08, 10 and 11 were not available.
7. 09 assumption 3's gate on `uniform().onObjectUpdate()` (per-object values on shared node materials, no new pipelines) covers people too; §7 check 8 runs the same test on NPCs.

## Open questions

1. Do you approve the 16 class names and the −1 / +1 tier offsets?
2. Should the sight cone be a ground decal, as here, or a subtler cue (head turn and eye glint only)?
3. With 14 m sight and 09's 12 m hail, the walk-up is at most 2 m. Should sight reach 20 m to give the classic walk-up, or is a short walk-up fine?
4. Is `tr0090` (the avatar index's `sketcher`, a teen-family face with a sketchbook) a generic class that may join §5.3's Phase 0-1 faces as a fourth donor, or a named character to add to the identity donors?
5. If Phase 2 slips, may the slice use 4-6 whole-body generic Let's Go adults (`tr0061`, `tr0063`, `tr0064`, `tr0065`, `tr0067`, `tr0068`), retargeted like the Masters presets at about 0.3 MB each with `GFC1` clips? That goes against 01 P4.
6. Should we buy UAL2 Source ($14.99) for fishing and more idles?
7. Should rematches need a new badge each time, as here, or come back daily from the first badge?
