# Adventure mode, section 09: Battle integration

Section 09 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day after the cross-section review: how encounters become fights on the existing real-time engine, the rules during and after them, and every function that must change. "01"-"29" cite those sections; their ids, level rules and module names are used unchanged. Catching belongs to 10, evolution to 11, CPU tiers to 27 and bindings to 28: this section points to them and owns only the field-fight glue around them. Line numbers are at 0c8b6836; **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| B1 | Host | In place on a carved box (02's field stage) for wild, route, rival and story fights; an authored arena behind a door (02 §6.3) for keepers, Elite Four and Champion | §1 |
| B2 | Sim | Rules unchanged; 3 named patches (`tools/sim-adventure.mjs` **new**), inert unless `B.arena.world` or a new argument | CPU routing, NPC dodge (§10.1); 02 A4 planned none |
| B3 | Doubles | Cut; pile-ons and tag pairs instead | §4 |
| B4 | Start | No load, no 3-2-1: `B.countdown = 0.6` under a 0.6 s camera blend; adopted bodies skip `sendOut`'s entrance (§2.2) | Start stall ≤ 100 ms (01 §6.6); 02 §6.2's "adopt, no pop" |
| B5 | Catch | 10's design (10 §3-§5): tap R or LT to throw, hold for the stance; 10 §4's odds; a capture hold during which the sim runs on (10 C6) | One owner. The 2D freeze (`updateFxOnly`) would leave shots, beams and CPU thinking hanging mid-air |
| B6 | EXP | 11 §1.2's `award()`, run in `result` after the fight: every KO and every catch pays (10 C11); participants in full, other conscious members half (11 P4); × 27 §5.2's `pace()` | No mid-fight stat rebuild (P1); one EXP rule across 10, 11 and 27 |
| B7 | Results | Wild ≤ 0.8 s plus a non-blocking EXP panel; trainer: band; boss: marquee | 25-35 fights per 2 h (01 §2.2) |
| B8 | Follower | The party lead returns as follower; another active Pokémon is recalled | Party order stays the player's |
| B9 | Bodies | Per-object toon uniforms; adoption creates no material | 02 Q6's ~1 ms clone ignores ~45 node builds at first draw (~100 ms, `warmBodies()` comment) |
| B10 | Music | Zone out 0.4 s, battle in 0.25 s, fanfare once, zone back 1.2 s | premium-game-ui B4; 2D `ADVM` |
| B11 | Side scripts | `FieldBattle` is the only writer of `side.script`: one `SideScripts` composer per CPU side, a base plus ordered layers (§3.7) | `updateBattle` runs one function per side (L1436), and four features need that slot |
| B12 | CPU tier | `tierFor()` per 27 §3: by badges and temperament, shifted by the preset | 27 DB5 replaced the by-level wild rule: it made wild fights too hard and too long for 01's 15-45 s |

Deliberate differences from 02: B2, B8 (02 §6.2 keeps the active body), B9 (replaces `ownMaterials`, 02 §14 item 7), `B.adv` becomes `'field' | 'arena'`, and `result` lasts 0.3-2.4 s by kind (§5.1).

## 1. In place, or a generated arena

| | A. In place (field stage) | B. Cut to a generated arena (Battle vs CPU's path) |
|---|---|---|
| Start | Same frame, ≤ 10 ms of new work (§11) | `Battle3D.load()` behind a screen; prefetched, still 0.25 s fade + ≤ 1.5 s (05 §8) |
| Continuity | Same ground, light, weather; mates walk in; fleeing is running | Scene cut; pile-ons and fleeing become menus; breaks P2 |
| Ground | Lattice ≥ 35 % open, ≤ 12 m relief (03 §8); anchors for set pieces | Arenas tuned by `sim-check` / `balance-check` |
| Cost | One scene and post chain (02 A6); box, curtain, origin offset, camera clamp, 3 patches | A second scene or a rebuild per fight (the 951629bc leak class) |

**Choice:** A wherever a fight starts in the open, with 03 §6's anchors for story fights; B only behind doors (gyms, League), which also gives keepers balance-tested ground (05 §7).

## 2. From encounter to fight

### 2.1 Triggers

| Trigger | Source | Start positions |
|---|---|---|
| `send` | Target (Tab, middle mouse, R3; ≤ 25 m, ±35° of view centre), then LMB or RT within 18 m | Partner in place, ≥ 1.5 m ahead of the avatar; target in place |
| `contact` | Aggressive or territorial charge within 1.6 m | Partner 1.5 m before the avatar, wild 3 m from it; `ENTRY_IFRAMES` 1.0 s |
| `ambush` | A tall-grass lurker's trigger after its 0.7 s rustle (08 W1, §6.2, §7.3; 01 P3's warning). It replaces the 2D roll (3 % per 32 px) | Wild 2.5 m ahead, then as `contact` |
| `sight` | Route trainer, 14 m ±18° (01): "!", walks at 4.5 m/s to 12 m, 1 box, `throw` (0.5 s ball) | NPC lead 2.5 m ahead of it, partner 1.5 m ahead: ≈ 8 m apart |
| `talk` | Gym trainers, rivals, claim Stakers | Anchor `spawns` (§9), else the NPC backs off 8 m |
| `script` | `battle` / `wild` ops (02 §12, 04 §6): `mayLose`, `script:<id>`, `boss` | Anchor spawns |
| `sneak` (v1, 01 Q5) | 10 §6's overworld throw at an unaware wild (×1.5 calm, ×1.5 back strike) | A catch needs no fight; a break-out reacts by temperament (10 §5.2), and a charger's contact starts as `contact` |

Refused during a foreground script it did not start (02 §6.2), on deep water (03 §12), with no healthy party member (the wild bumps you 1 m, backs off 4 s), or in the target's 2 s post-fight ignore window. A bike dismounts at once (2D `dismount()`); `focus.suppressHeld()` (02 §3) stops the engaging press firing move 1.

### 2.2 `FieldBattle.begin()`

`cutBox(grid, P, T, { noFlee, anchor })` (02 §6.1, 03 §9) runs first; a wild fight is refused below 35 % open after slide and shrink. Side 0 is the party in `order` (healthy first, else party order). The wild side is the target, then same-species mates within 20 m (≤ 6), each its actor's spawn-time `ADVP.mon(id, lv)` set (so a catch is that same Pokémon) with any kept hurt state (§3.6). Trainers use `teamFor(def, badges)` (04 §5); a tag pair (v1) is A's team then B's.

```ts
const cfg = { arena, weather: simWeather(zone),             // rain/storm → rain, snow, sandstorm → sand, harsh sun → sun (02 §6.1)
  player: { name: save.name, team: order.map((i) => save.party[i]) },
  cpu: { name: foeName, cpu: true, tier: c.tier ?? tierFor(cat, BASE[cat](badges), save), team: foeTeam } };   // 27 §3, §7
Battle3D.bodies(); startBattle(cfg);                        // runs sendOut() for both sides (L221)
order.forEach((pi, k) => { const s = save.party[pi], m = B!.sides[0].team[k];       // 2D startFight() carry-over
  m.hp = Math.min(m.maxHp, s.hp); m.status = s.status; if (!(s.hp > 0)) { m.fainted = true; m.hp = 0; } });
for (const s of B!.sides) if (adopted(s)) unpop(s);        // adopt, no pop (below)
Object.assign(B!, { countdown: 0.6, adv: 'field' });        // sim holds; za-theme draws no 3-2-1
B!.sides[1].queue = c.kind === 'wild' || !!c.tag;           // in order, never a voluntary swap
scripts = new SideScripts(B!.sides[1], c.script ? SIDE_SCRIPTS[c.script] : cpuThink);   // §3.7; 04 §6: makeSide() drops script
if (ballsAllowed(c)) scripts.push(BALL_SENSE);              // 10 §5.3: wild fights and catchable bosses
if (escapeAllowed(c, save)) scripts.push(ESCAPE);           // §3.6: skittish, v1, from 3 catches
R3D.battle.attach({ stage: field, adopt, warm: false });    // §10.2
```

`battle:start` fires; music (§8), curtain and camera blend (§7) start this frame; the player has control at +0.6 s.

**Adopt, no pop** (02 §6.2). `startBattle()` runs `sendOut()` for both sides (L221), and `sendOut` stages an entrance from a ball: `enterT = 0.35` (L517), which `MonView` turns into a grow from 0.05 scale under a white flash (`src/battle/mon.ts` L279) while the countdown ticks it down (L1427); a cry (L520); and a white ring and burst in `B.fx` (L521). An adopted body is already standing there, so right after `startBattle()`:

```ts
const SENDOUT_FX = new Set(['Circle_White_Out', 'Puff_White']);   // sendOut's ring(…, '#fff') and burst(…, '#fff', 14), via spawnFx (L242-263)
function unpop(s: Side) {                                         // the body already stands there: no entrance from a ball
  s.ent.enterT = 0;                                               // L517 set 0.35; iframes keep ENTRY_IFRAMES (1.0 s)
  B!.fx = B!.fx.filter((f) => !(SENDOUT_FX.has(f.name) && f.t === 0 && Math.abs(f.x - s.ent.x) < 1));   // its 2 entries (L521)
}
```

- **Adopted:** the wild target (and a boss standing in the world), and the partner when it is the follower (B8). The two cries stay as the start cue.
- **Presentation.** With `b.adv` set, `MonView`'s i-frame blink waits for the countdown to end (§10.2). Otherwise, at `b.time` 0 it would hold both bodies at 45 % fade through the blend. `TrainerReactions` starts with the adopted index as its `cur`, so the avatar plays no `throw` (§3.3).
- **The pop stays** wherever a Pokémon really leaves a ball: an NPC trainer's lead, every swap-in, a break-out (10 §5.1), and the partner when no follower is out. That last case is 17 §4.5's bike recall: a `contact` or `ambush` just after dismounting. Then the avatar throws and `sendOut`'s 0.35 s grow, ring and burst play as in Battle vs CPU.

**CPU tier.** `tierFor(cat, BASE[cat](badges), save)` (27 §3, §7), where `cat` is 27 §3's row: for a wild side its temperament (08 §2.3), for an NPC its kind.
- **Standard bases.** Passive or skittish wild: easy at 0-3 badges, normal from 4. Aggressive or territorial wild: easy at 0-1, normal at 2-5, hard from 6. Route trainers: by badges plus 12 N10's class offset. Rivals, bosses, gym trainers and keepers: 27 §3's rows.
- **Shifts.** The preset (27 §6.1; 28 §11's Opponent skill, `opt.tierShift`) moves every category one step, except that Fierce leaves calm wild alone. 27 §6.3's one-fight offer and 10 C8's riled +1 apply on top. The tutorial has no tier (04 S04).
- **Why.** This replaces the first draft's by-level wild rule (Lv ≤ 15 easy, ≤ 35 normal, ≤ 60 hard, else champion). 27 DB5 measured a hard-tier wild 4 levels down beating a median player in 40 % of 1v1s and lasting 44 s, against 01's 15-45 s.

## 3. During the fight

### 3.1 Wild 1v1, swaps, pile-ons

You control one partner, as in Battle vs CPU. Swaps use 1-6 or the RB wheel (`SWAP_CD` 8 s); the incoming Pokémon appears where the outgoing one stood, with `MonView`'s recall ghost and the avatar's `throw`. A faint opens `B.choose` (8 s auto-pick) in the carved `zaChooseNext(c)` (02 §14 item 16). Mega Evolution needs a held stone and a model, warmed when the stone is equipped because `load()` never runs here. The wild side never swaps by choice: `side.queue` makes `cpuPickSwap` return −1 unless forced (L2164).

**Pile-ons.**
- **Joining.** Mates within 20 m join at `begin()`. Later arrivals are appended at their waiting spot: 12 m from the box centre along their bearing, ≥ 2 m inside the edge and ≥ 6 m from both fighters.
- **Waiting.** Waiting mates are outside the sim and dodge with `sidestepFrom(x, y, 30, 1)` (patch 1). Each frame `FieldBattle` writes their local px to `team[k].at`, so `sendOut` brings them in from where they stand (L519).
- **Arrival cues.** A newcomer gets a body from `MonView.appendBody()`, a ball in the HUD foe row and the callout "Another Mankey joins in!".
- **No pop.** The mate walking in is a world body too. On the frame `afterKO` sends it in (`watch.diff()` sees `side.cur` change), `FieldBattle` runs `unpop()` on it. It also drops `sendOut`'s "Go! Mankey!" callout (L522), which reads as a trainer's throw. The mate keeps `SWAP_IFRAMES` (0.7 s).

### 3.2 Trainer fights

| Fight | Team | Swaps | Balls | Flee | Loss |
|---|---|---|---|---|---|
| Wild | Queue, ≤ 6 | Never | Yes | Yes | Whiteout |
| Route or town trainer | `teamFor(def, badges)` | `cpuPickSwap` by tier | No | No | Whiteout |
| Tag pair (v1) | A then B, `queue` | Never | No | No | Whiteout |
| Rival `juno_n` (`mayLose`) | 04 §2.3 | By tier | No | No | Story continues; party healed |
| Boss (`d01_onix`, `silas`) | 04 §3.4 | By tier | If `catchable` | No (`noFlee`) | Whiteout; beat re-arms (04 §8) |
| Keeper, Elite, Champion | 05, arena path | By tier | No | No | Whiteout; League round resets (05 §3.1) |

Items are allowed everywhere.
- **Send-outs.** Each frame every healthy bench member gets `at` = the NPC's spot + 2.5 m toward the fight, so send-outs leave the trainer. This is the 2D rule; 2D trainers used `queue`, these use `cpuPickSwap` like 05's keepers.
- **Balls.** A ball at a trainer's Pokémon is refused and kept.
- **Ring.** `noFlee` rings the mask with 2. After 0.8 s of pushing, "No stepping out of a trainer's ring." shows and the clock resets to −2 s.
- **Prize.** `ADVN.pay` (class base × highest team level); keepers use 05's purse.

### 3.3 The avatar and the NPC trainer

The avatar is a world actor, not a sim entity (01 P4).
- **Place.** It walks at 3 m/s to 4.5 m behind the partner and 3 m to the camera's left, else to the nearest walkable cell within 8 m.
- **Dodging.** It hops 0.38 s along `sidestepFrom(localX, localY, 30)`, then rests 0.45 s (2D `trainerStep`).
- **Fading.** It fades within 2.2 m of the lens or over the partner (`TrainerView.visibility()`, exported as `lensFade()`).

`TrainerReactions` (02 item 10) keeps `TrainerView.update()`'s triggers:
- `throw` on send-out. A send-out is detected as `side.cur` changing (`src/battle/trainer.ts` L162); the reactions start with `cur` at the adopted index, so an adopted partner draws no throw at `begin()` (§2.2).
- `command` on moves (3.5 s cooldown), `flinch` on hits over 10 % HP, `sad` on its faint, `yes` on a foe KO, `cheer` or `sad` at the end.

The NPC trainer mirrors it with `sidestepFrom(x, y, 30, 1)` and throws its lead, which keeps its entrance.

### 3.4 Item wheel

The 2D wheel (`ADVUI.wheelUpdate`) as 02's `itemWheel` overlay, in `drawWheel3D`'s style. 15 §2.1-§2.3 own its slots and timelines; 28 §4.1 and §4.3 own its bindings.
- **Input.** Hold C or D-pad ↑ to open; the mouse, a stick or 1-6 picks; release uses; RMB or B cancels; a tap uses slot 1.
- **While open.** The sim runs ×0.2 and `side.itemWheel` freezes your intent (L1459), freeing 1-6.
- **Bag cooldown.** Medicine, berries and battle items share one 6 s bag cooldown (15 E4, 2D `itemCd`), shown as a BAG ring (`zaRing2`).
- **Effects.** `ADVP.useOn(m, id, m.maxHp, m.stats.hp)` writes `hp` and `status` directly, so `HEAL_MULT` does not halve it. Revive targets a fainted bench member. The avatar plays `command`.

**Balls are not bag uses.**
- **Quick throw.** A tap of R or LT (released within 0.2 s) throws the loaded ball at the crosshair; a hold is the stance (28 §4.1, 10 §2-§3.1). A quick throw is 1 input (P5 allows 3).
- **Own clock.** Releases are 1.2 s apart with one ball in flight (10 §3.1), outside the 6 s bag cooldown. A heal never blocks a throw, and a throw never delays a heal. Balls don't count toward 15 E5's per-fight cap either.
- **From the wheel.** Picking a ball in the wheel loads it and enters the stance (10 §2).

### 3.5 Catching

Catching: 10 §3-§5 (`FieldBattle.throwBall(mode)`, the capture hold). 10 owns:
- the inputs (§3.4), the arc and the hit tests;
- the odds (10 §4.4's table);
- the 3.5 s capture timeline from the hit (shake k at 0.80 + 0.85(k − 1) s);
- break-outs and aggro, ball dodging, the UI and the result pages.

The first draft's own odds table, arc and frozen timeline are withdrawn.

**The fight runs on through a capture** (10 C6):
- **The target.** From the catching hit it has `ent.hidden = 99`, so `canHit` fails and nothing reaches it. Its side runs the `holdStill` layer (§3.7), which replaces the base script and every other layer: it neither moves nor thinks.
- **The sim.** `updateBattle` keeps its full rate (§3.6's frame order). Shots, beams, waves and sweeps already released resolve, and cooldowns tick on both sides.
- **The partner** stays live: it walks and dodges, with moves, swaps and Mega masked (10 §5.1).
- **No `updateFxOnly`.** `FieldBattle` never calls it on its own. It advances only fx, floats, callouts, decals and rock flashes (L1445-1456), so projectiles, beams, sweeps and CPU thinking would hang for up to 4.35 s (15 §2.5's longest sequence).

**This section adds:**
- **Where.** Wild fights and `catchable` bosses (§3.2). At a trainer's Pokémon, R gives 10 §12's toast and the ball is kept.
- **When.** Not during `B.choose`, `B.over`, pause or a capture hold, and only with room in the party or a box (01 §6.7, 10 §10).
- **End.** A catch ends the fight (10 C12) with `end('caught')` 4.3 s after the hit (10 §5.1). Queued mates break off, and the group reacts per 08 §8.3.
- **EXP.** The caught foe joins `BattleOutcome.kos` with `caught: true` and pays like a KO through 11's `award()` (§5.2).

### 3.6 Fleeing and weather

**Fleeing (wild only):**
- **How.** Push outward (intent > 0.3) within 1.2 m (48 px) of the box edge for 0.8 s, or stay > 15 m (600 px) from the foe for 1.5 s.
- **Feedback.** From 0.3 s a `zaMeter` ("GETTING AWAY") shows and that curtain edge glows ×2.
- **Success.** `end('fled')`, "You got away.", zone music back over 1.2 s.
- **After.** The wild wanders again (4 s cooldown, 2 s ignore window). It keeps `hurt = { hp, status }` until it despawns or 300 s pass, so leaving does not undo weakening it.

**Skittish escape (v1 only; never in the Vertical Slice).** A wild side whose active species is skittish gets the `escape` layer (§3.7). Skittish species come from 08 §2.3: 109 in the 2D `ADV_TEMPER`, with Doduo, Nidoran♀, Bellsprout, Cubone and Eevee among the slice's. The layer is pushed only once the save has 3 catches (26 §8's `stat.catch >= 3`), so a new player learns to catch on targets that never run. This answers 08 Q6 (20 %) with 15 %.
- **Trigger.** The active Pokémon drops below 15 % HP (`BT.ESC_HP`). That is weaker than any HP a player is pointed at: 10 §9's TIP fires from 50 %, and 29's bot throws under 35 %. A careful catch is never cut short.
- **Run.** It steers to the nearest box edge where fleeing works (the curtain's `cue` segments, §7) and stops attacking (`I.use = -1`). It still dodges moves: the base's `I.dodge` stands.
- **Unaware.** While it flees it counts as unaware (10 §4.2's ×1.5), so it doesn't dodge balls (10 §5.3). 10 §5.2's 6 s after a break-out still overrides this, unless the target is asleep or frozen.
- **Escape.** After 2.0 s (`BT.ESC_EDGE_S`) within 1.2 m (48 px) of that edge, the escape completes:
  - `m.escaped = m.fainted = true` and `hp = 0`, without `faint()` (no cry, no hitstop);
  - `side.koT = 0.2` sends the next mate in;
  - `MonView.release()` returns the body to run off.

  No EXP. The outcome is `'escaped'` if nobody is left.
- **Pauses.** The edge timer holds while a ball of yours is in flight or the stance is held (10 §3.1), so a committed throw always resolves. A capture hold stops the layer outright (`holdStill`). The timer restarts from 0 when the target leaves the edge band or is entering (`enterT > 0`: a break-out).
- **Cues.** The foe block's UNAWARE pennant (10 §9) lights while it runs. The first escape attempt per save shows a mint TIP pennant (04's style): "It's running: throw now, it can't dodge".

```ts
// the escape layer's run (src/adventure/battle/scripts.ts); `esc` is per active mon, reset when side.cur changes
run(s, dt) {
  const m = activeMon(s), e = s.ent;
  if (m.hp > m.maxHp * BT.ESC_HP) { esc.on = false; esc.t = 0; return; }       // 15 %
  esc.on = true;                                                               // unaware while on (10 §4.2), unless riled (10 §5.2)
  esc.field ??= cellDist(terr(), nearestFleeCell(e));                          // L1082, the CPU route field; flee cells: the cue edge
  Object.assign(s.intent, downhill(esc.field, e), { use: -1 });                // run for it, never attack; the base's dodge stands
  if (edgeDist(e) > 48 || e.enterT > 0) esc.t = 0;                             // 1.2 m: the player's flee band
  else if (!ballInFlight() && !stanceHeld()) esc.t += dt;                      // held, not reset, while a throw is coming
  if (esc.t >= BT.ESC_EDGE_S) escapeNow(s, m);                                 // 2.0 s
}
```

**Weather:** `cfg.weather` is permanent (`weatherT` 1e9). A weather move replaces it for 30 s; just before that ends, `FieldBattle` restores the zone's weather ("The rain returns."), so the sim never clears it under rain. The world's `WeatherField` follows `effWeather()`; `Vfx` is built `{ weather: false }`; terrain moves use `Vfx.setFloor`.

**Frame order** (`FieldBattle.update`, each fixed step):
1. Skip while `B.paused`.
2. Weather keep, then `updateBattle(wheel ? dt × 0.2 : dt)` on every step, capture holds included (10 C6). It calls `side.script`, which is §3.7's composer (L1436), and its own `updateFxOnly` (L1422); nothing else calls `updateFxOnly`.
3. 10's ball and capture step (`catch/throw.ts`, `catch/capture.ts`): flight sweep, hit, hold timeline, break-out or `end('caught')`.
4. Pile-ons, `at` writes, people.
5. `watch.diff()`: KOs, catches and escapes into `kos`, EXP callouts, `unpop()` for a mate sent in this step (§3.1).
6. Flee or edge hold.
7. `end()` at `B.endT` ≥ 0.3 s (win) or 1.2 s (loss), or at 10 §5.1's 4.3 s after a catching hit.

### 3.7 Side scripts: one composer

`updateBattle` runs one function per side: `if (s.script) s.script(s, dt); else if (s.cpu) cpuThink(s, dt)` (L1436). Four features want that slot:
- 04's tutorial (`SIDE_SCRIPTS.meowth`);
- §3.6's escape;
- 10 §5.3's `ballSense`;
- 10 §5.1's `holdStill`.

If each assigned `side.script`, the last would silently drop the others; a capture during an escape would lose the escape when the script is restored. So `FieldBattle` builds one `SideScripts` per CPU side at `begin()` and is the only writer of `side.script`. Features push and pop layers.

```ts
// src/adventure/battle/scripts.ts (new)
type SideFn = (s: Side, dt: number) => void;
type LayerId = 'holdStill' | 'escape' | 'ballSense';
interface SideLayer { id: LayerId; run: SideFn; reset?: () => void }   // reset: clear the layer's own clocks on pop
const AFTER_BASE: LayerId[] = ['escape', 'ballSense'];                 // fixed order after the base
export class SideScripts {
  private on = new Map<LayerId, SideLayer>();
  constructor(side: Side, private base: SideFn) { side.script = this.run; }        // base: SIDE_SCRIPTS[id] (04 §6) or cpuThink
  push(l: SideLayer) { this.on.set(l.id, l); }                                    // the same id again replaces only that layer
  pop(id: LayerId) { this.on.get(id)?.reset?.(); this.on.delete(id); }
  has(id: LayerId) { return this.on.has(id); }
  run: SideFn = (s, dt) => {
    const hold = this.on.get('holdStill');
    if (hold) { hold.run(s, dt); return; }      // inside a ball: zero intent; the base and the other layers wait, clocks stopped
    this.base(s, dt);                           // writes s.intent as cpuThink does
    for (const id of AFTER_BASE) this.on.get(id)?.run(s, dt);   // escape rewrites move and use; ballSense may add a dodge
  };
}
```

| Layer | Owner | Pushed | Popped | Does |
|---|---|---|---|---|
| base | 04 §6 / the sim | `begin()`: `SIDE_SCRIPTS[c.script]`, else `cpuThink` | never | Thinks, aims, picks moves |
| `escape` | §3.6 | `begin()`, for an eligible skittish side | never (inert above 15 %) | Runs for the edge, no attacks; marks the target unaware |
| `ballSense` | 10 §5.3 | `begin()`, wherever balls are allowed | never | Dodges a ball unless the target is unaware, so not while fleeing (outside 10 §5.2's riled 6 s) |
| `holdStill` | 10 §5.1 | the catching hit | the break-out | Zero intent; replaces everything above |

The escape layer reads `activeMon(s)` each frame, so a mate sent in after an escape or KO starts fresh. The tutorial keeps its base under any layer. Battle vs CPU never builds a `SideScripts`; the Team Builder's move preview keeps its own `side.script`. §11's check 4 runs all three layers at once.

## 4. Double battles: cut

The sim is 1v1 to its core:
- `foeOf(s) = B.sides[1 - s.idx]` (31 calls);
- `activeMon(s)` (63 calls) and one `side.ent` (102 uses);
- `separate()` takes exactly two entities (L1662);
- projectiles test only `foeOf(side)` (L1682-1690);
- `cpuThink`, `TPSCamera`, lock-on, the HUD and `TrainerView` each assume one foe.

Doubles would need multi-entity sides everywhere, real-time targeting and new balance tools, and would break P1 (Battle vs CPU stays 1v1). Instead:
- pile-ons (§3.1);
- tag pairs (v1: two trainers, queued teams, each member thrown from its own trainer, for 04's paired Stakers);
- back-to-back trainers (sight is off during a fight, back 2 s after).

## 5. Battle end

### 5.1 Outcomes

| Outcome | `result` beat (sim frozen) | Then, over the live world | Blocks |
|---|---|---|---|
| Wild win | `endT` ≥ 0.3 s; toast "Wild Mankey fainted." | EXP panel | Forget a move |
| Caught | `end('caught')` 4.3 s after the hit (10 §5.1); `zaMarquee` CAUGHT, 1.2 s (10 §9) | Dex card if new (§5.4), EXP panel, "Mankey joined your party." | Nickname `ask` (11 §6), forget a move |
| Fled, escaped | None | Toast | None |
| Trainer win | 1.6 s endcaps VICTORY banner (`youD`) | Lose line (1 box), "+$N", EXP panel | As wild |
| Boss, rival, keeper win | 2.4 s `zaMarquee` VICTORY (`ZA_GOLD3`) | Script continues | As wild |
| `mayLose` loss | 1.2 s DEFEAT (`ZA_COLD3`) | Script, `last.battle = 'lose'` | None |
| Loss | 1.2 s | §6 | n/a |

The HUD fades on `b.over` (VISUAL-PLAN K2) before `B = null`. The order:
1. `end()` → `BattleOutcome`.
2. `rewards.apply()` (prize, 11's `award()` and `applyExp`, the catch's placement), then an autosave with unresolved pages in `save.pending`.
3. `battleOut` (0.6 s): curtain down, camera back, bodies released, the lead returns per B8, fanfare.
4. Non-blocking pages, then forget pages in party order.
5. The script resumes.

Evolutions are not result pages. A passed check sets `AdvMon.evo`, and 11 §4.4 plays the scene at the next overworld frame with no foreground script, in party order (§5.3).

### 5.2 Write-back, EXP, moves

```ts
order.forEach((pi, k) => {                        // the 2D settle()
  const m = B.sides[0].team[k], s = save.party[pi];
  s.hp = m.fainted ? 0 : Math.max(1, Math.round(m.hp));
  s.status = ({ par: 'par', brn: 'brn', psn: 'psn', tox: 'psn' } as const)[m.status] ?? '';   // sleep and freeze end
  if (!m.item && s.item && CONSUMED(s.item)) s.item = '';   // /berry$/, focussash, airballoon, whiteherb, mentalherb, weaknesspolicy
});
```

Stages, volatiles, Mega form, Transform and Trace drop with the sim Mon; non-consumables return (knocked-off Leftovers too); a `mayLose` loss heals the party at no cost.

**EXP** is 11 §1.2's `award(out, party, save)`, which `rewards.apply()` runs in `result` after the write-back above. Each member's award is multiplied by 27 §5.2's `pace()`.
- **What pays.** Every row of `out.kos` pays: each KO, and the caught foe, which `watch.ts` adds as `{ species, level, by, exp, caught: true }` (10 §10; 10 C11, 11 P4).
- **Who gets it.** Members in `by` (active while that foe was active) get s = 1; every other conscious member gets s = 2 (11 P4, `opt.benchShare`). Fainted members get nothing, and an escaped foe is not a row.
- **Applying it.** All rows use the fight-start levels. 11's `applyExp` then applies the totals:
  - levels, with `ADVP.rescale` keeping the HP fraction;
  - `learnAt` rows, into a free slot or a forget page;
  - a passed `level` check, which sets `AdvMon.evo` (§5.3).

  Each step yields a `GrowEvent` for the pages.
- **Callout.** At each KO or catch, a callout ("+38 EXP") shows the active member's share (11 §1.2, the 2D `award()` callout).

The table is per participant (s = 1), before `pace()` and a Lucky Egg, with base EXP 61-64 and medium-fast growth:

| Partner Lv | Foe Lv | EXP wild / trainer | To next level | KOs per level |
|---|---|---|---|---|
| 5 | 4 | 43 / 64 | 91 | 2.1 |
| 15 | 13 | 146 / 219 | 721 | 4.9 |
| 30 | 27 | 309 / 463 | 2,791 | 9.0 |
| 45 | 40 | 448 / 671 | 6,211 | 13.9 |

**Pages** (VISUAL-PLAN kit, no new tokens):
- **EXP panel**, bottom left: a `zaRow` per gainer with a `zaMeter` filling over 1.2 s and a mint "LV UP" `zaPennant`.
- **Level card**: a `zaInfoCard`, 6 stats before → after, for 2.5 s.
- **Free move slot**: a toast.
- **Full move slots**: 02's `learnMove` overlay lists the 4 moves (type, power, `cooldownFor()` seconds, archetype) and "Don't learn", with the new move above. Forgetting uses an armed row (press twice).

### 5.3 Evolution

11 §4.4 owns evolution (`src/adventure/progress/evolve.ts`):
- fights never evolve (01 §6.7);
- when the levels apply in `result`, a passed `level` check sets `AdvMon.evo`;
- the 7.5 s scene plays at the next overworld frame with no foreground script, in party order: 2 → 8 Hz silhouette swaps until 4.8 s, the reveal at 5.0 s;
- only holding Back for 0.6 s before 4.8 s cancels it, and the check runs again at the next level gain.

`ADVP.gain` and `ADVP.evolve` are never called (11 §8). The scene's audio is 20 §7's, its reduced-motion crossfade 28 §8's and its end card 16 §4.3's, all hung on 11 §4.4's timeline. This section adds three things around it:
- **Early warm-up.** At each KO or catch, `watch.ts` runs 11's `applyExp` on a copy of each gainer, with the EXP `award()` would pay so far, then `evoFor(copy, 'level', ctx)`.
  - On a hit, the target species goes to the front of the WarmQueue at once (11's `Assets.species(to, 'near')`), mid-fight.
  - Its download and parse then overlap the rest of the fight, and its compile starts at `result`, since 23 §5.3 builds nothing in `battle`. That leaves the result beat and `battleOut` ahead of 11 §4.4's 3 s cap and doll fallback, which still apply.
- **Input hygiene.** The scene calls `focus.suppressHeld()` (02 §3) when it starts.
  - Back or B presses begun on the result pages never count. Players mash those pages, and 13 §2.5's held B fast-forwards them. The 0.6 s hold must start inside the scene.
  - A fill ring on the Back key cap shows the hold (28 §4.3's hold-action ring). A release before 0.6 s empties it.
  - Auto-advance (13 §3.4) is ignored for the scene's 7.5 s.
- **Staging.** The evolving member is the follower body, or a bench member summoned 2.5 m before the avatar (`e.ball` regrow) and recalled after; 11 §4.4's shots frame it.

### 5.4 Catch result, money, save

The new `AdvMon` and its placement are 10 §10's:
- **The mon.** The wild set plus `ball`, `ot: save.name`, `met { zone, day, level }`, `friend` 70 and `hp = max(1, round(m.hp))`. `par`, `brn` and `psn` are kept; `slp` and `frz` are cleared. It keeps its held item.
- **Placement.** The party if it has room, else the first box with room ("Sent to Box N."), with 10 §9's "Swap into party".
- **Dex card.** A first catch shows a non-blocking 2.5 s `zaInfoCard` (10 §9's dex card): a mint "NEW", a head-cam tile, types, dex number and a nickname `zaRow`.

**Head-cam tiles without a stall.** A body's first head-cam draw is cold. `Portrait` renders into its own 4× multisampled tile target (`src/battle/portrait.ts` L44) with its own ink pass, so it needs pipelines the main view never built. That first frame stalled up to 2 s (`warmBodies()` comment, `src/battle/battle3d.ts` L157). 23 §5.2 warms these pipelines at load only for the avatar, follower and party. A fresh catch would stall on the catch card, or as a new party member, in the live world. Two parts close it:
- **Warm.** 23 §5.3's WarmQueue gains a head-cam step for every spawnable species.
  - After the solid and fade-twin draws, `Portrait.warm(R, model)` **new** draws each mesh of the shared body once into the tile target, solid then faded. These are the two passes `warmBodies()` makes (battle3d.ts L158-162), but as step 1 of `still()` alone (portrait.ts L253): no composite onto the canvas (portrait.ts L283), so nothing shows.
  - The step stays inside 23 §5.3's ≤ 3 node builds and ≤ 4 ms a frame, and never runs in `battleIn` or `battle`.
  - In the adventure, `R3D.headcam` (`Lineup`) draws `spawnModel(id, { shared: true })` instead of an own-material copy (`src/battle/lineup.ts` L21). The catch card and 16's party screens then reuse those pipelines.
  - Gifts and trades, which never spawned, put their species at the front of the queue on arrival.
- **Fallback.** Until that species' head-cam step is done (`WarmQueue.done(id, 'headcam')` **new**), the card's tile shows `portraitTile()`: the 2D HOME art (`public/ui/online.js` L231). `zaLineup` already does this while `R3D.headcam` returns false (`public/ui/za-theme.js` L541-544). The live tile replaces it once warm.

Prize money is paid and `save.beat[id] = clock.day`; story fights set `last.battle` (04 §6); `save.pending` replays unresolved pages on load, so a closed tab never loses a result.

## 6. Whiteout and respawn

| t (s) | Step |
|---|---|
| 0 | `B.over`, winner 1; the last faint plays |
| 1.2 | The avatar plays `sad`; music and screen fade to black over 1.0 s |
| 2.2 | `end('lose')` and the resets below |
| + load | Avatar at the Centre door, follower at heel; fade in 0.6 s; zone music back over 1.2 s |
| then | Attendant, 1 box ("{name}, your team's rested. Mind the road."); toast "Lost $N"; autosave |

The resets:
- the party is written back fainted, then healed;
- money drops by `floor(money × 0.10)`;
- position moves to the `lastHeal` Centre spawn (`loading` only if that zone isn't resident);
- the wild group recovers;
- the NPC trainer is unbeaten at its post, with sight off until you are 30 m away;
- the story beat re-arms (04 §8).

Exceptions: `mayLose` (§5.2); the League (L01 Centre, round reset, 05 §3.1); gym progress persists (05 §8).

## 7. Transitions, camera, HUD

**Curtain** (`battle/curtain.ts` **new**), 01 P2's marked edge:
- four 2.5 m strips on the box rectangle, their foot on the lattice every 0.5 m (832 triangles, 1 draw call);
- additive, no depth write;
- alpha 0.35 at the foot to 0 at the top, × a 1.2 s scan band × distance (full within 14 m, 0.25 at 40 m);
- `cue` `#3fd6c6` where fleeing works, `foe` `#dc5f6f` where the edge holds, absent over mask-2 cells;
- rises and falls in 0.4 s; warmed at load.

**Camera.** `CameraBlend` (02 §5.2) eases explore → `TPSCamera` over 0.6 s (cubic in-out) and back at `battleOut`. The blend is spherical about the partner: shortest-path yaw, pitch, distance, look point, and FOV 55° → 62°. It feeds `TPSCamera.cine(1, pos, look)`. A linear blend would cut through the avatar on turns past 90°.

**HUD.**
- The overworld party row fades out (0.2 s) as `drawHUD` fades in via `ZA_HUDK`; the minimap stays.
- Wild fights add the BAG ring and 10 §9's ball ring: the loaded ball, its count and the R / LT key cap; it locks when every box is full. On touch these are `hot()` tiles.
- Pause offers Resume, Party (read only), Controls, Settings and an armed Quit to title; no Run.

## 8. Music

| Fight | Track | Fanfare |
|---|---|---|
| Wild | `battle-wild` | `win-wild` (≤ 4 s) |
| Trainer, gym trainer, Staker | `battle-trainer` (`stakehold` sting first for Stakers) | `win-trainer` (≤ 6 s) |
| Rival, boss | `juno`, `proprietor` | `win-trainer` |
| Keeper, Elite, Champion | `gym-leader`, `elite`, `champion` (+ `champion-last`) | `win-keeper` (≤ 10 s) |
| Catch (10 §8), evolution (11 §4.4) | Battle track until the click, then out over 0.4 s / zone ducks to 40 % | `caught` (≤ 3 s) at +0.2 s; `evolve` (≤ 4 s) at the 5.0 s reveal (20 §7) |

`src/data/adventure/battle-music.json` **new** holds this table.
- **Start:** `begin()` calls `music.to(track, { out: 0.4, in: 0.25 })`; a last-Pokémon layer crosses in over 1.2 s at `remaining(B.sides[1]) === 1`.
- **End:** the fanfare plays once (2D `ADVM.to(name, true)`), then the zone track returns over 1.2 s. Fleeing skips it; a whiteout fades to silence. Pause and low HP use the shared music-bus filter (premium-game-ui B4).
- **Ownership:** only `ADVM` plays music. Entry calls `AUDIO.playMusic('')`, keeping Battle vs CPU's mainline tracks out (01 §8). Flowery is not in adventure data, so `drawBattle`'s takeover cannot fire.
- **Size:** 2 slice tracks (within 04 §4.4's six) plus ≈ 0.5 MB of cues.

## 9. Data

```ts
// src/adventure/battle/types.ts (new); extends 02 §6.2 and 04 §6
interface FieldBattleCfg {
  kind: 'wild' | 'trainer'; trigger: 'send' | 'contact' | 'ambush' | 'sight' | 'talk' | 'script' | 'sneak'; at: Vec3;
  group?: number; target?: number; trainer?: string; tag?: string;   // tag = second trainer (v1)
  boss?: string; script?: string; anchor?: string;
  noFlee: boolean; mayLose?: boolean; noCatch?: boolean; music?: string;
  tier?: 'easy' | 'normal' | 'hard' | 'champion';                    // a script's override; else tierFor() (27 §3)
}
type GrowEvent = { t: 'lv'; idx: number; from: number; to: number; before: Stats6; after: Stats6 }
  | { t: 'learn' | 'forget'; idx: number; mv: string } | { t: 'evo'; idx: number; to: string };   // from 11's applyExp
interface BattleOutcome {
  result: 'win' | 'lose' | 'fled' | 'caught' | 'escaped' | 'aborted'; kind: 'wild' | 'trainer'; trainer?: string;
  kos: { species: string; level: number; by: number[]; exp: number[]; caught?: true }[];   // a catch is a row (10 §10, 11 §1.2)
  party: { hp: number; status: AdvMon['status']; item: string }[];
  caught?: AdvMon; money: number; seconds: number; growth: GrowEvent[];
}
// added fields: WildState.hurt?: { hp, status, until } · AdvSaveV1.pending?: GrowEvent[] (optional, no migration)
// Anchor.spawns?: [[x, z], [x, z]] and Anchor.trainerSpots?: [[x, z], [x, z]] (03 §7, box-local metres)
// SideScripts, SideLayer: §3.7
```

Every number in this section lives in `src/adventure/tune.ts` as `BT`: `SEND_M` 18, `HOLD_S` 0.6, `FLEE_EDGE_S` 0.8, `ITEM_CD_S` 6, `JOIN_M` 20, `ESC_HP` 0.15, `ESC_EDGE_S` 2.0, `ESC_CATCHES` 3, `LOSS_MONEY` 0.10, and so on. Catch numbers are 10's `CATCH`, evolution's are 11's `PROG.EVO`.

## 10. Changes to existing code

### 10.1 Sim

No hand edits to `public/sim/battle.js`. `tools/sim-adventure.mjs` exports `ADVENTURE_PATCHES`, and `tools/import-sim.mjs` pushes them before `DAMAGE_PATCHES` (still last).

| Patch | Function | Change |
|---|---|---|
| `adventure sidestep side` | `sidestepFrom` (L2290) | `(x, y, pad = 30, me = 0)`; its 7 `side !== 0` / `side === 0` tests compare with `me`. Existing calls unchanged; `me = 1` serves the NPC and waiting mates |
| `adventure cpu mask` | `terr()`, `cellStep`, `walkLine`, `steerClear` | When `B.arena.world`, `terr()` keeps `T.mask = B.arena.mask` (same 120 × 88 cells), and masked cells block CPU paths, so CPUs route around houses and water instead of relying on the 0.6 s unstick |
| `adventure cpu los` | `losClear` | When `B.arena.world && ADVB.los`, a mask-2 cell blocks the line. `ADVB.los` **new** is a ≤ 200-cell DDA (`rayLen` would cost 400 steps × 64 rocks per frame) |

Used as they stand:
- `startBattle` (both send-outs, L221);
- `updateBattle`: `B.countdown` (L1426), which ticks `enterT` (L1427); `side.script` (L1436); its own `updateFxOnly` call (L1422);
- `sendOut`: `m.at` (L519); its entrance is undone for adopted bodies (§2.2);
- `doSwap`, `afterKO`, `confirmChoose`, `faint`, `remaining`, `cellDist`;
- `playerIntent` (`itemWheel`), `cpuThink`, `cpuPickSwap` (`queue`);
- `clampToArena` / `shotWall` (`ADVB`), `effWeather`.

`FieldBattle` never calls `updateFxOnly` directly (§3.5). `TUNE` is untouched; `sim-check`, `terrain-check` and `balance-check` must pass with the patches.

### 10.2 Presentation

| File · function | Today | Change |
|---|---|---|
| `src/battle/battle3d.ts` `attach()` | Spawns bodies; `trainerFor()`, `camera.reset()`, `warmBodies()` (2 renders + head-cams) | `attach(o?: { stage?, adopt?, warm? })`. Field: adopt pooled party and foe bodies, skip `warmBodies()` and `TrainerView`, set the origin (02 §5.1) |
| `battle3d.ts` `draw()` | Returns while `!ready` | Field: renders anyway, so the blend never hitches; `LENS.shell` uses box-local `cp` |
| `battle3d.ts` `releaseBodies()` **new** | n/a | Returns adopted bodies; fainted wild bodies dissolve (0.6 s) and are disposed |
| `battle3d.ts` `load()` | `trainerFor()`, `loadTrainer()` | Arena path: `cfg.player.look` / `cfg.cpu.look` spawn customiser rigs |
| `src/battle/mon.ts` `update()` | `e.hidden` sinks the body (L283-288); `enterT` grows it from 0.05 (L279); the i-frame blink fades it to 0.45 (L319-320) | Presentation-only `e.ball = { k, at }` shrinks it into a ball or regrows it (swaps, 17 §4.5's bike recall, `battleOut`). Captures use 10 §11.2's `absorb()` / `emerge()`. Plus `adopt`, `release`, `appendBody` (02 item 8). With `b.adv`, the blink waits for `b.countdown` to end, so adopted bodies stay opaque through the blend (§2.2) |
| `src/engine/toon.ts` `toonifyCharacter()` | Per-material `flash`, `tint`, `rimAmt`, `fade` | Per-object via `uniform().onObjectUpdate(({ object }) => …)` on `object.userData.fx`, so shared bodies flash and fade alone; `ownMaterials()` dropped |
| `src/battle/camera.ts` `place()` / `clampBoom()` | Clamps `abs(x) ≤ half.x` about the world origin | Clamps `tgt − origin`; `TPSCamera(aspect, cam?)` |
| `src/battle/trainer.ts` | `visibility()` private; a send-out is `s.cur !== this.cur` (L162) | Export `lensFade()`; `TrainerReactions`, started at the adopted index (§2.2); `throw` fires `onRelease(locator('loc_ob_ball'))` |
| `src/battle/portrait.ts` | `still()` = step 1 (body into the 4× MSAA target, L253) + step 2 (composite into the rect, L283) | `warm(R, model)` **new**: step 1 alone, solid and faded, for WarmQueue's head-cam step (§5.4) |
| `src/battle/lineup.ts` `draw()` | `spawnModel(id)`: an own-material copy per species (L21) | Adventure: `spawnModel(id, { shared: true })`, the WarmQueue-warmed materials (§5.4) |
| `src/battle/vfx.ts` | Own `WeatherField`; `buildTerrain()` is a 60 × 60 m plane at y 0.03 | `{ weather: false }`; `setFloor(origin, heights)` builds a 120 × 88 grid over the box |
| Balls: meshes, flight, capture, send-out throws | n/a | 10 §7-§8 and §11.1-§11.2: `src/adventure/catch/` and `public/adventure/balls/balls.glb` (the six LGPE balls). The first draft's procedural `src/battle/fx/ball.ts` is dropped |
| `src/game/input.ts` | `INPUT.UP` merges W, ArrowUp, D-pad | `Input.padHit(btn)` reads raw buttons 12/13; 02's claims |
| `coords.ts`, `terrain.ts`, `r3d.ts` | n/a | As 02 §14 items 3, 4, 14 |

### 10.3 UI, globals, modules

**`public/ui/za-theme.js`:** `zaCountdown()` returns when `B.adv === 'field'` (arena fights keep `zaIntro`); `zaChooseNext(c)` is carved out; `ZA_DESC` gains medicine lines (10 §11.2 adds the balls'). `drawHUD` is unchanged.

**`src/game/globals.d.ts`** adds `Battle.adv`, `Side.queue / itemWheel`, `Mon.at / escaped`, `Ent.ball`, `cpuThink`, `cellDist`, `sidestepFrom`, `remaining`, `ADVB` and `ADVP`.

`core.js`, `ui.js`, `render.js`, `touch.js` and `online.js` are not edited.

**New modules** (02's `src/adventure/` tree):
- `battle/engage.ts` **new** (§2.1);
- `battle/field.ts` (§2.2-§3);
- `battle/scripts.ts` **new** (§3.7: `SideScripts` and the `escape` layer);
- `battle/rewards.ts` (§5.2: prize, then 11's `award()` and `applyExp`);
- `battle/trainer.ts`, `battle/curtain.ts` **new**;
- `ui/extras.ts` (wheel, BAG ring), `ui/result.ts` (§5);
- `audio/music.ts` (`ADVM` port).

Catching is 10 §11.1's `src/adventure/catch/` (`throw.ts`, `ball.ts`, `capture.ts`, `sense.ts`, …); there is no `battle/catch.ts`. Evolution is 11's `progress/evolve.ts`.

### 10.4 Changes to other sections

Follow-ups for the owners of other sections:

| Section | Change |
|---|---|
| 10 §4.2 | The Unaware row adds "fleeing: §3.6's escape layer is steering", so a fleeing target takes ×1.5 and doesn't dodge balls (10 §5.2's riled 6 s still overrides it) |
| 10 §5.1, §5.3 | `side.script = holdStill` and the `ballSense` wrapper become `SideScripts.push()` layers (§3.7); a break-out pops `holdStill` |
| 15 §2.5 | Cites 09 §3.5, and through it 10 §3-§5, instead of restating the 2D rule: no `updateFxOnly` on the catch path, balls off the bag cooldown |
| 16 §4.3, 28 §8 | Cite 11 §4.4 for the evolution scene (7.5 s, 2 → 8 Hz swaps); this section no longer has one |
| 28 §11 | Cites 27 §3 for wild tiers instead of "09 §2's tiers by level" |
| 08 Q6 | Answered by §3.6: 15 % HP, 2.0 s at the edge, v1 only, from 3 catches |
| 23 §5.3 | The WarmQueue's head-cam step (§5.4) |
| 26 §8 | `stat.catch` is read at `begin()` (§3.6) |

## 11. Budgets and checks

**Fight start**, one frame, ≤ 10 ms of CPU and no node builds:
- `cutBox` ≤ 2 ms;
- `startBattle` with both 121 × 89 terrain decodes ≤ 2 ms;
- `attach` ≤ 2 ms;
- curtain ≤ 0.5 ms;
- first HUD draw ≤ 3 ms.

Party bodies, `Vfx`, the curtain and 10's ball bodies are warmed at load (02 §5.4, 23 §5.2), against 01's p95 ≤ 100 ms over 50 starts.

**No pop** (§2.2), on the same 50 starts across `send`, `contact`, `ambush` and `sight`:
- after `begin()`, each adopted side has `enterT` 0, `iframes` 1.0 and no send-out ring or burst in `B.fx`;
- through the 0.6 s blend, each adopted body keeps scale 1, `fx.flash` 0 and fade 1, and the avatar plays no `throw`;
- a partner thrown with no follower out still grows 0.05 → 1 in 0.35 s.

**In a fight:** only `battle` systems run (02 §7); other wild actors animate at 15 Hz past 20 m and hide past 60 m; ≤ 450 draw calls.

**`tools/adv-battle-check.mjs` new** (headless, node):
1. **Fights.** 200 CPU-vs-CPU fights on boxes from R01, R02 and D01: no entity in a masked cell over 0.5 s, no CPU stalled 3 s out of range, every fight over within 180 s.
2. **Capture hold** (10 C6): 200 seeded catching hits mid-fight.
   - Projectiles, beams, waves and sweeps in flight at the hit keep moving and resolve.
   - The target neither moves nor takes a hit while `hidden = 99`.
   - The partner stays hittable and can dodge.
   - `updateFxOnly` runs only inside `updateBattle`.

   Odds and timings are 10 §11.4's checks (29's `rules/catch.test.mjs`).
3. **Settle and EXP.** The 2D `adv-check` settle and EXP cases, ported to 11's `award()`. A catch pays as a KO; an escaped foe and a foe left by fleeing pay nothing; KOs before a flee or a `mayLose` loss still pay (11 §1.2).
4. **Side-script layers** (§3.7), seeded, on a `cpuThink` base and on 04's `SIDE_SCRIPTS.meowth`, with all three layers active at once. The run: a skittish target under 15 % flees (`escape`); a ball flies at it (`ballSense`, no dodge: unaware); the ball hits (`holdStill`); it breaks out. Asserts:
   - while held, intent is zero and neither the base nor any layer runs;
   - after the break-out, the base, `escape` and `ballSense` run again in order, and the escape's edge timer restarts;
   - popping any one layer leaves the others;
   - no code outside `SideScripts` writes `side.script`.
5. **Adopted starts** (§2.2), the sim half of the no-pop check: `enterT`, `iframes` and `B.fx` as above, on 50 `begin()` calls per trigger.

## 12. Edge cases

- **Target lost** before the click (past 18 m, despawned): the prompt clears.
- **Zone seams:** the box uses the partner's zone; other zones' cells are mask 2 (03 §12).
- **Two contacts in one tick:** the nearer wins; the other avoids the box.
- **Late pile-on** inside the 1.6 s `koT` window: appended, so `afterKO` sends it in, without the pop (§3.1).
- **Wheel:** ignored during `B.choose`, `B.over` or a capture hold; a useless item is kept.
- **Party and boxes full:** the ball ring locks and throws are refused (10 §9-§10).
- **Reload mid-fight:** back to the pre-fight autosave; `save.pending` pages replay first.
- **Escape and KO in one frame:** the KO wins.
- **Catch during an escape:** the capture hold stops the escape layer. After a break-out the edge timer restarts, and for 6 s the riled target takes no unaware bonus while fleeing (10 §5.2), unless asleep or frozen.
- **Flee during a capture hold:** the flee clock holds until the capture resolves; a catch ends the fight first.
- **No follower out** at a `contact` or `ambush` (17 §4.5's bike recall, just after dismounting): the partner is thrown and keeps `sendOut`'s entrance (§2.2).
- **Flier over deep water:** it may hover over deep mask-1 cells (03 §9); ranged moves decide the fight.
- **No room for the avatar** within 8 m: it stays put and fades.

## Assumptions

1. 02's FSM, `FieldBattle`, `cutBox`, `ADVB`, stages, WarmQueue and overlays are built as designed. So are 03's anchors, 04's trainers and `SIDE_SCRIPTS`, 05's arena path, 10's `src/adventure/catch/` modules, 11's `progress/` and 27's `tierFor()`.
2. The customiser rig has `loc_ob_ball` and a `throw` clip that releases about 0.30 s in, measured per clip at load.
3. three r187's `uniform().onObjectUpdate()` gives per-object values on shared node materials without new pipelines; a pipeline-count test on 6 copies of one species gates B9. Fallback: owned twins built ≥ 300 ms apart as actors come within 40 m.
4. `ADV_DEX` has `catchRate`, `baseExp` and `growthRate`; checked: Mankey 190 / 61, Onix 45 / 77, Meowth 255 / 58.
5. 28 §4.1's bindings stand: the wheel on C / D-pad ↑ and the ball on R / LT (15 §2.1's G and D-pad ↓ dropped, 28 §12).
6. The music is original or cleared (01 Q3).
7. 26 §8's `stat.catch` counts the save's catches and is readable at `begin()`.
8. 10's throw module exposes whether a ball is in flight and whether the stance is held, for §3.6's pause.

## Open questions

1. Closed: a catch pays like a KO (10 C11, 11 P4; §5.2).
2. Closed: 11 P4 pays the bench half (`opt.benchShare`); 11 Q1 keeps whether that toggle starts on.
3. Closed: the fight runs during a capture (10 C6, §3.5).
4. Skittish escapes: should they ship in v1 with §3.6's limits (under 15 %, 2.0 s at the edge, unaware while fleeing, from 3 catches, never in the slice), or be cut?
5. 04's paired Stakers: tag pairs or back-to-back fights?
6. Closed: the presets cover every adventure CPU side (27 DB6, 28 §11's Opponent skill).
7. Nickname prompt optional, or on every catch?
8. Whiteout cost: 10 % of money (01) or half (2D)?
9. After a fight, the last active Pokémon (02) or the lead (B8) as follower?
10. Items in keeper and League fights?
