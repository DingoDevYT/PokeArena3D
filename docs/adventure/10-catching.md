# Adventure mode, section 10: Catching in real-time combat

Section 10 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers throwing, hit detection, catch odds, the capture sequence, break-outs, sneak throws, balls, feedback, UI, Pokédex registration and storage.
- "01" to "05" cite those sections. Map, zone and flag ids are theirs.
- **new** marks names that do not exist yet.
- Every number here lives in `src/adventure/tune.ts` (02 §2) as `CATCH`, never in the sim's `TUNE` (01 P1).

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| C1 | Aiming | The battle's crosshair (`TPSCamera.aimPoint`); the trainer throws. The 2D auto-throw survives as **Assisted throws** | The 2D "auto-throw, no aiming" (`../COMMS/PokeArena/docs/ADVENTURE.md`) suited a game without free aim; in 3D aim is the fight's core skill. Changes 01 §6.2 |
| C2 | Who throws | The trainer (01 P4). **Quick throw** (tap): the partner fights on. **Stance** (hold): the partner holds while you walk the trainer to a flank | The CPU faces its foe, so only a flank reaches its back (§4.2) |
| C3 | Physics | An adventure-side object, not in `B.proj`; fixed speed, low arc, 120 Hz steps | No sim patch; clashes, reflects and CPU reads never see it |
| C4 | Hitbox | The sim's hurt cylinder (`hurtRadius(side)` from `src/data/hurt.json` via `BODY3D`; span from `window.BODYV3D`), gated by `canHit(side)` | Balls hit what moves hit, evasion included |
| C5 | Odds | `ADVP.catchA / shakeB / throwBall` unchanged (Gen 3-4); skill scales the ball argument | One source of truth (02 A9) |
| C6 | Capture hold | The sim runs on; the target is hidden and pinned through `side.script` | The 2D freeze (`updateFxOnly`) would leave shots hanging mid-air |
| C7 | Ball dodging | At the tier's `dodge` rate, via a `side.script` wrapper on `cpuThink` | Zero sim patches (P1) |
| C8 | Aggro | A break-out raises the CPU tier for 6 s; never stats | P1 |
| C9 | Sneak throws | v1; `opt.sneak` in the slice | 01 Q5 |
| C10 | Mesh | One procedural `ballMesh(kind)` in `src/battle/fx/ball.ts` (09 §10.2) draws every ball, coloured by its `balls.json` row (§7); no ripped model | 0 bytes. LGPE-Misc stays excluded (07 §4.2); the LGPE ball rips come back only if the owner approves them (24 Q4, Q6) |
| C11 | Rewards | Catches pay KO EXP (Gen 6+); misses can be picked up | Catching costs neither progress nor money |
| C12 | Fight end | A catch ends the fight; pile-on members break off | 2D `endFight` |

## 1. One catch, start to finish

A Lv. 7 Doduo on R02 at 30% HP:
1. **Tap R.** The trainer, about 5 m behind the partner, throws at the crosshair. Doduo is strafing (normal tier) and wins its 15% dodge roll; the ball rests as a pickup.
2. **Tap R again** while Doduo winds up Peck: its `e.act` is live, so it is **unaware** (×1.5) and can't dodge. a = 228, so P(caught) ≈ 100% (§4.1).
3. Absorb (0.32 s), drop (rest at 0.80 s), three shakes and a click at 3.5 s; then "CAUGHT", a dex card, EXP and "Doduo joined your party."

## 2. Controls

| Action | Keyboard + mouse | Pad | Touch (phone, secondary) |
|---|---|---|---|
| Quick throw (fight) | Tap R (released within 0.2 s) | Tap LT | Ball button, always assisted |
| Stance (fight and overworld) | Hold R ≥ 0.2 s; release throws | Hold LT | — |
| Cycle the loaded ball | Mouse wheel while holding R | D-pad left/right while holding LT | Item wheel |
| Cancel the stance | Space or Left Shift | LB | — |
| Load from the item wheel (02 `itemWheel`) | Picking a ball loads it and enters the stance | same | Picking throws it, assisted |

- **Free keys.** R and LT alone are unbound in a fight (`public/ui/core.js` `INPUT.poll`). The controls section owns the final map.
- **Mega chord** (`b.MEGA = b.LT && b.RT`). A ball input resolves on LT release (tap) or after 0.2 s (stance); RT while LT is down voids it. In the stance, `focus.mask()` (02 §3) clears `MEGA`, and the wheel cycles balls while `TPSCamera.zoom` holds.
- **Overworld.** Hold only. A tap with a wild Pokémon targeted (Tab / R3) is an assisted throw at it; with nothing targeted it opens the stance.

## 3. Throwing

### 3.1 Quick throw and stance (fights)

**Quick throw.** The trainer turns toward the aim point (0.12 s) and plays `throw` from `tRel − 0.18 s`, so the ball leaves `loc_ob_ball` 0.18 s after the input. Target point: with free aim, `TPSCamera.aimPoint` at release, no lead; locked on (Tab) or with Assisted throws, the body centre (`MonView.centre`) led by its velocity (`e.vx, e.vy` ÷ 40) over the flight time, solved twice.

**Stance** (held ≥ 0.2 s):
- **Partner.** `B.sides[0].itemWheel = true`, the 2D hook in `playerIntent` (`battle.js` L1459): it stands still, can't act or dodge, and can be hit. Ending the stance clears it the same frame, so a cancel by dodge dodges at once.
- **Trainer.** The camera and crosshair stay the battle's. WASD / left stick move the **trainer** camera-relative (`TPSCamera.moveVec`) at 4.5 m/s, inside the box's open cells (`ADVB.solidAt`), ≤ 25 m from the partner and ≥ 2.5 m from the foe's axis. Off screen, a 26u caret in `ZA.you` points to it. It holds the `throw` pose at `tRel − 0.12 s`; on release the ball leaves 0.12 s later. An arc preview runs from the hand (§9).
- **No throw** if the partner faints, `B.choose` opens, or the fight pauses or ends.

**Cooldown.** 1.2 s between releases; one ball in flight; no throws during a capture hold.

### 3.2 Arc

```
p0   loc_ob_ball at the release frame (≈ 2.0 m up on the 2.2 m avatar, 01 §8)
p1   the target point (§3.1);  d = horizontal distance;  dh = p1.y − p0.y
v0   21 m/s, g 15 m/s²   (Dart Ball: 32, 9)
θ    = atan((v0² − √(v0⁴ − g·(g·d² + 2·dh·v0²))) / (g·d))       the low solution
     no real root: 45° along the aim yaw; the ball falls short and the preview's end ring turns coral
step 120 Hz: p += v·h; v.y −= g·h; spin 14 rad/s about the ball's right axis
```

Flight to a body centre 0.8 m up, on flat ground (range on the flat: 29.4 m):

| d | 5 m | 8 m | 12 m | 16 m | 20 m | 25 m | 30 m |
|---|---|---|---|---|---|---|---|
| Launch angle | −8.7° | −0.8° | 6.1° | 11.8° | 17.4° | 25.3° | 38.1° |
| Flight time | 0.24 s | 0.38 s | 0.57 s | 0.78 s | 1.00 s | 1.32 s | 1.81 s |
| Apex | 2.0 m | 2.0 m | 2.2 m | 2.6 m | 3.3 m | 4.7 m | 7.6 m |
| Dart Ball flight | 0.16 s | 0.25 s | 0.38 s | 0.50 s | 0.63 s | 0.78 s | 0.94 s |

That is the projectile moves' speed band (10-22 m/s): a ball is as dodgeable as a shot. Radius 0.055 m in the hand, 0.12 m after release (grown over 0.08 s; flight, capture, pickups, snares); the unit-radius `ballMesh()` (§7) is scaled to these. At the battle camera's FOV 62° on 1536 × 864, the flying ball is about 10 px across at 16 m and 6 px at 30 m; hidden within 0.6 m of the lens.

### 3.3 Hit detection

Each sub-step sweeps the ball (radius r = 0.12 m) and takes the earliest contact.

| Collider | Shape (world metres) | Result |
|---|---|---|
| The active wild foe | Vertical cylinder at `(wx(e.x), wz(e.y))`, radius `hurtRadius(side)/40 + r`, from `BODYV3D[1].foot/40 − 0.4` to `.top/40 + 0.4` (`vTouch`'s 16 px slack) | Hit when `canHit(side)` (not fainted; `iframes`, `hidden`, `enterT` ≤ 0); `e.protect > 0` deflects |
| Your partner | none | Passes through; its body fades to 0.5 meanwhile |
| Pile-on members, other wild Pokémon, people | Cylinders: `hurt.json` radius and model height | Deflects |
| Cover: `B.rocks` with hp > 0, field `rock` obstacles | Cylinder `k.r/40`, height `k.h/40` or 1.6 m; trunks (`world: true`) 8 m | Bounces |
| Ground | `groundY` (`stage.ground` in field fights) | Bounces |
| Walls (mask 2) | Cell faces from `ADVB.shotHit(ar, x, y)` | Bounces |
| Deep water (grid `deep`) | Surface plane | Splash; the ball is lost |

Overworld throws sweep the zone grid (heights, `wall` and `stops shots` flags) and every wild body within 45 m.

**Recorded at a hit** (`HitInfo`, §11.1): `dirH`, the ball's horizontal direction; `impact` = `b/(R + r)`, the horizontal distance from the body's axis to the ball's line of travel (0 = dead centre); `hFrac`, the contact height through the body (0 feet, 1 top); `side`, a side or top entry.

**Bounces.** Normal ×−0.35, tangent ×0.7; after 3 bounces it rolls (4 m/s² friction) and rests below 0.4 m/s or after 3 s.

### 3.4 Misses

A resting ball is a **pickup** (a `cue` diamond, visible within 20 m). In a fight, pickups within 8 m of the box return to the bag at `battle:end` ("Picked up 2 Poké Balls"), and a ball in flight at the end becomes one. In the overworld, walk within 1.2 m to collect; it vanishes after 60 s or when its zone unloads; at most 8 exist (a ninth collects the oldest). A ball that hits and breaks open is used up.

## 4. Catch odds

### 4.1 Formula

```
a = ADVP.catchA(M, H, R, ball × skill, status)
  = clamp(1, 255, ⌊ ⌊(3M − 2H) · R · ball · skill / 3M⌋ · S ⌋)      a ≥ 255 always catches (Master Ball: ball = 255)
b = ADVP.shakeB(a) = ⌊1048560 / ⌊√⌊√⌊16711680 / a⌋⌋⌋⌋
P(caught) = (b / 65536)^4      ADVP.throwBall: four checks; the ball shows up to three shakes
```

- **M, H:** HP in sim units (`m.maxHp`, `m.hp`); an overworld body has H = M.
- **R:** `ADV_DEX[species].catchRate`; all 1,174 entries in the 2D `pokedata.js` have one (missing: 45, and `check()` fails).
- **S:** `ADVP.STATUS_MULT`: `slp`, `frz` 2; `par`, `psn`, `tox`, `brn` 1.5. **ball:** §7 `ballMod(def, ctx)`. **skill:** §4.2, 1 to 2.25.

Left out: the Gen 5 grass penalty, the Gen 8 low-level bonus and level-gap penalties; badge-band levels (03 §3.1) already keep wild Pokémon near the cap (Q4).

### 4.2 Skill multipliers

| Bonus | × | In a fight | Sneak throw (§6) |
|---|---|---|---|
| **Back strike** | 1.5 | `dot(dirH, facing) ≥ cos 60°`: the ball travels within ±60° of the way the target faces (`MonView.facing` **new**, the rendered yaw). The CPU faces its foe (`e.aimX`, `e.aimY`), so a back strike needs a stance flank or a Snare | The same, with the wild body's yaw |
| **Unaware** | 1.5 | Committed or helpless at impact: `e.act` (wind-up, fire or follow-through), `e.laser`, `e.dash`, `e.lock > 0.05`, `e.stun > 0`, `m.vol.recharge > 0`, or status `slp` / `frz`. Off for 6 s after a break-out, unless asleep or frozen | `WildAware.aware === 'calm'` at release and at impact |

- Both together: ×2.25.
- An unaware target never dodges a ball (§5.3).

### 4.3 Critical capture

Rolled at impact, before the shake checks:

```
P(crit) = ⌊a · D / 6⌋ / 256  +  (bullseye ? (positional ? 0.40 : 0.20) : 0)     the bullseye term is halved when R ≤ 3
D (by Pokédex caught count): 0-14 → 0 · 15-39 → 0.5 · 40-79 → 1 · 80-119 → 1.5 · 120-159 → 2 · 160+ → 2.5
```

- **D:** mainline's dex tiers, rescaled to a 150-200 species regional dex (01 §6.3).
- **Bullseye:** free aim (not locked on or assisted), side entry, `impact ≤ 0.35`, `hFrac` 0.25-0.75. **Positional:** a back strike or an unaware hit.
- **Effect:** one check (P = b/65536), one shake.

The mainline term alone adds 1-3 points to hard catches; the bullseye term is what makes precision pay:

| Case | a | Plain | Bullseye | Bullseye + positional |
|---|---|---|---|---|
| R 45, 20% HP, Poké Ball | 39 | 17% | 26% | 36% |
| R 45, 20% HP, Great Ball, unaware | 87 | 41% | 49% | 57% |
| R 45, full HP, sneak, unaware + back | 33 | 14% | 24% | 33% |
| R 3, 1 HP, asleep, Ultra Ball, ×2.25, D 2.5 | 26 | 12% | 17% | 22% |

### 4.4 Reference odds

P(caught) in %, without critical captures, for a Poké Ball unless named. "×1.5" and "×2.25" are the skill multipliers; sneak columns are at full HP.

| R (examples) | Full HP | 50% | 20% | 1 HP | 20% par | 20% slp | 20% ×1.5 | 20% ×2.25 | 20% Great | 20% Ultra | Sneak ×1.5 | Sneak ×2.25 asleep |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 255 (Meowth, Zubat, Geodude) | 34 | 78 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 50 | 100 |
| 190 (Doduo, Psyduck, Gastly) | 28 | 50 | 78 | 78 | 100 | 100 | 100 | 100 | 100 | 100 | 41 | 100 |
| 120 | 17 | 34 | 41 | 50 | 62 | 100 | 62 | 100 | 62 | 100 | 28 | 78 |
| 45 (Eevee, Onix, Tauros) | 6.2 | 12 | 17 | 20 | 23 | 34 | 23 | 41 | 23 | 34 | 9.3 | 28 |
| 25 (Snorlax) | 3.1 | 7.1 | 9.3 | 11 | 12 | 17 | 14 | 20 | 14 | 20 | 4.9 | 14 |
| 3 (legendaries) | 0.4 | 0.8 | 0.8 | 0.8 | 1.2 | 1.6 | 1.2 | 2.1 | 1.2 | 2.1 | 0.4 | 1.6 |

Stacking can reach a = 255, which always catches: R 45 at 20% HP, Great Ball, asleep, unaware and back-struck. That takes a sleep move and a stance flank, and still falls short of 255 for R ≤ 25. Expected Great Balls for R 45 at 20% HP: 4.3 plain, 2.4 unaware, 1.6 unaware + back.

## 5. Capture sequence

### 5.1 Timeline from the hit (t = 0)

| t (s) | Ball | Target | Fight state |
|---|---|---|---|
| 0 | Lid opens 70° in 0.08 s; hovers at the hit point | Absorb: red tint `(1, 0.15, 0.1)`, shrinks toward the ball | `ent.hidden = 99`; `side.script = holdStill`; the roll is made |
| 0.32 | Lid closes | Gone | |
| 0.32-0.80 | Drops at g 15 with two bounces (0.12 m, 0.04 m) and rests | | |
| 0.80 + 0.85(k − 1) | Shake k: a ±24° tilt over 0.45 s, the button glows red; pip k lights at its end | | |
| 3.50 | Caught after 3 shakes: a click, the button flashes white, 6 gold stars | | `FieldBattle.end('caught')` at 4.3 s |
| 0.95 + 0.85n | Break-out after n shakes (0-3): the lid pops, 10 white shards | Emerges from the ball in 0.25 s, white flash 1 → 0 | `hidden = 0`, `enterT = 0.35`, `iframes = 0.8` (the 2D values); moved to the ball's spot through `ADVB.clamp`; riled (§5.2) |
| 1.55 | Critical: one 0.6 s shake with a full turn, then the result | | |

A full catch is 3.5 s from hit to click (the 2D took 5.55 s). **During the hold:**
- The partner can walk and dodge; `focus.mask()` clears moves (M1-M4), swaps (S1-S6) and Mega.
- Released projectiles, waves, areas and traps resolve normally; the target's laser, beam and dash end, as at a faint. Cooldowns tick for both sides.
- The hold clock stops while `B.paused` (also `zaAutoPause`). `TPSCamera.update` drops the lock-on while the target is hidden; a break-out restores it.

### 5.2 Break-outs and aggro

| Where | Reaction |
|---|---|
| Fight | **Riled** 6 s (+3 s per further break-out, cap 12 s): `side.tier` one step up after 05 K10's shift (cap champion), `side.ai.thinkT = 0`, no unaware bonus unless asleep or frozen, ball-dodge chance doubled, `RILED` pennant |
| Overworld, passive | Wary 8 s: faces you and backs off 3 m; the next throw can't be unaware |
| Overworld, skittish | Flees with its group (2D `setAll(g, 'flee')`); despawns 6 s out of view |
| Overworld, aggressive, or territorial near home | Alert 0.8 s (pose and cry, P3), then charges; contact starts a field fight with the partner sent out and the target riled 6 s |

### 5.3 Wild CPUs dodge balls

`FieldBattle.begin()` wraps the wild side's thinking:

```ts
const base = side.script ?? cpuThink;           // a scripted side (04's tutorial) keeps its script
side.script = (s, dt) => { base(s, dt); ballSense(s, dt); };
```

`ballSense`, per ball in flight toward the target: when the predicted time to contact is under `0.35 + T.react × 0.3` s and the predicted miss distance under `R + r + 0.3` m, if the target isn't unaware and `s.dodgeCd ≤ 0`, one roll: `T.dodge × 0.5` before any break-out, `× 1.0` while riled, `× 0.6` against a Dart Ball. Success sets `I.dodge = true`, perpendicular to the ball and away from its line. The dodge is the sim's own (5.25 m in 0.38 s, `DODGE_IFRAMES`, `dodgeCd`), so the ball misses.

| Tier (`AI_TIERS` dodge) | Before a break-out | Riled |
|---|---|---|
| easy (0.08) | 4% | 8% |
| normal (0.3) | 15% | 30% |
| hard (0.6) | 30% | 60% |
| champion (0.82) | 41% | 82% |

`ballSense` also steers the target clear of an armed Snare (§7), with probability `T.iq × 0.5` per approach.

## 6. Sneak throws (overworld)

v1; in the slice only behind `opt.sneak`.

**Stance** (hold R / LT). The explore rig (02 §5.2) blends in 0.22 s to an aim preset (boom 3.2 m, shoulder 0.6 m right, FOV 50°) and the battle's crosshair drawing appears, aimed by the same ray tests as `TPSCamera.crosshairPoint` (wild bodies within 45 m, then the zone grid). The avatar aim-walks at 2.4 m/s facing the aim yaw; the follower stops 2 m behind and makes no noise.

**Awareness.** Catching reads one field; the wild-AI section owns the model and may retune the defaults.

```ts
interface WildAware {          // added to 02's WildState
  aware: 'calm' | 'wary' | 'alert' | 'fleeing' | 'engaged' | 'held';   // held: inside a ball
  noticeT: number;             // 0..1; 'calm' while below 0.5
  asleep: boolean;             // night idle with a sleep clip (Grade A species)
}
```

| Input | Default |
|---|---|
| Sight | ±60°; 16 m day, 12 m dawn and dusk, 8 m night; halved while you are in tall grass; blocked by `stops shots` cells and terrain (1 m ray march); off asleep |
| Hearing (your gait) | Run 10 m, walk 5 m, stance 3 m, still 0, bike 16 m, hop landing 6 m, missed ball 4 m (Hush: 0); ×0.4 asleep |
| Notice | `noticeT` +`dt/0.6` seen, +`dt/1.0` heard, −`dt/2` otherwise. At 1 the 2D temperament rule fires (`adv-wild.js`): skittish flee, aggressive alert, territorial alert near home, passive wary |

**Odds.** H = M; S = 2 asleep; ×1.5 calm, ×1.5 back strike. R 190 (Doduo): 41% calm, 62% calm from behind, 100% asleep from behind. R 45: 9.3%, 14%, 28%.

**Outcomes.**
- **Caught:** no fight. Group mates within 12 m with line of sight react by temperament as if they had noticed you (not with a Hush Ball).
- **Break-out:** §5.2. **Miss:** the landing makes noise (4 m).
- **EXP:** the lead earns half the KO EXP (`ADVP.expGain(...) × 0.5`), so sneaking isn't the best way to train.

**Not sneak-catchable:** Pokémon in or queued for a fight (2D `st` `fight` / `wait`); `BossDef` rows (04 §5), which start by script; swimmers more than 2 m from shore (nearer, the ball floats while it shakes). A ball that hits a person deflects.

## 7. Balls

```ts
// src/data/adventure/balls.json (new); every throwable row also joins 02's items registry with cat 'ball'
interface BallDef {
  id: string; name: string; tier: 'slice' | 'v1' | 'post';
  look: BallLook;                        // ballMesh()'s colours (Mesh, below)
  mod: number; rules?: BallRule[];       // the highest rule that applies replaces mod
  flight?: { v0: number; g: number };    // default 21, 15
  hush?: true; snare?: { r: number; s: number };
  throwable: boolean; price: number;     // 0 = not sold
  info: string;                          // at most 96 characters
}
interface BallLook {                     // top and band are 15 §7's ItemDef.ball pair
  top: string; band: string;             // upper shell; band, seam discs and button rim
  base?: string;                         // lower shell and button face; default '#ffffff'
  mark?: { k: 'patches' | 'bars' | 'bumps'; c: string };   // painted on the upper shell in the shader, 0 triangles
}
type BallRule =
  | { when: 'moving'; mps: number; x: number }                            // target ground speed at impact
  | { when: 'parried'; s: number; x: number }                             // within s seconds of your partner's dodge negating a hit
  | { when: 'weather'; any: ('rain' | 'sand' | 'snow')[]; x: number }    // effWeather(); overworld: the zone's weather slot
  | { when: 'sneak'; x: number };
```

| Ball | `look`: top / band, extras | Effect | Source (the shops section owns this) | Price |
|---|---|---|---|---|
| Poké Ball | `#ff4f6d` / `#0b1530` (`zaMiniBall`'s colours) | ×1 | Any Mart; 5 from Tamsin (04 S04) | 200 |
| Great Ball | `#3f7fe0` / `#0b1530`; `patches` `#ff4f6d` | ×1.5 | Marts from 1 badge (the 2D `ADVP.STOCK`) | 600 |
| Ultra Ball | `#2b2d36` / `#0b1530`; `bars` `#ffd24a` | ×2 | Marts from 5 badges | 1,200 |
| Master Ball | `#7b4fd0` / `#0b1530`; `bumps` `#ff7ab8` | Always catches on a hit, but can still be dodged | One, at the Hall of Fame (04 B5.1) | — |
| Premier Ball | `#ffffff` / `#ff4f6d` | ×1 | 1 free for every 10 balls bought at once | — |
| Cherish Ball | `#e0344a` / `#0b1530`; base `#8a1f33` | Not throwable. It is the ball of gift Pokémon: the Wardens' partner and the script op `mon` | — | — |
| **Dart Ball** | `#2fb7a8` / `#0b1530` | Flat and fast (v0 32, g 9); ×2 when the target moves at ≥ 3 m/s at impact | T04 Gullwharf net loft | 800 |
| **Parry Ball** | `#f08a24` / `#0b1530` | ×4 within 1.0 s after your partner's dodge negates a hit | T06 Forgewater works store | 1,000 |
| **Snare Ball** | `#7a8a2e` / `#0b1530` | ×1. A miss arms a 1.2 m snare where it rests, for 6 s; a target that steps in is caught as an unaware hit (×1.5). One snare at a time | T05 Cairnfell quarry store | 900 |
| **Hush Ball** | `#5b5f8f` / `#0b1530` | ×2 on sneak throws. Its misses and catches make no noise and alert no group mates | T03 Hollowbough woodwright | 700 |
| **Squall Ball** | `#5f7f96` / `#0b1530` | ×3 in rain, sandstorm or snow | T07 Rimewell ice-cutters' sheds | 1,000 |

- **Why originals, not Quick, Dusk, Net or Timer Balls.** The originals cover what only real-time play has: speed, timing, zoning, stealth, and weather the player can set (Rain Dance). No name is in the mainline ball list; all still pass 04 §7's banned-names scan. The mesh no longer decides it: with one tinted mesh any standard ball is just a `look` row, so 15 §1.3's Quick, Timer, Net, Dusk and the rest are a content choice (Q5).
- **Parry detection.** The sim already spawns a "Dodged!" float at the dodger (`battle.js` L1192, L1214); 02's `watch.ts` looks in `B.floats` for one within 40 px of side 0. If that proves fragile, one named patch in `tools/sim-adventure.mjs` adds `B.onDodge?.(side)` at both sites, a hook that changes no rule.

**Mesh.** `ballMesh(kind)` **new**, in `src/battle/fx/ball.ts` beside the move VFX (09 §10.2), draws every ball: in the hand, in flight, in a capture, as a pickup or snare, and at send-outs (§11.2). It ships no file and no texture; `../PokeSolo/assets/LGPE-Misc` stays excluded (07 §4.2).
- **Geometry.** Built once at unit radius and shared by every kind. `upper` and `lower` shells of 16 segments × 4 rings (112 triangles each) stop 0.05 short of the equator, each closed by a 16-gon seam disc (16 each, in `band`, so an open lid shows a dark inside). A band strip (r 0.99) spans the gap (32), and an 8-sided button (r 0.24, 0.06 proud) sits on the band at the front, +Z (24). Total 312 triangles, 09's ≈ 320. Two vertex attributes: `part` (0 lower shell, 1 upper shell, 2 band, discs and button rim, 3 button face) and `lid` (1 on the upper shell and its disc). Scaled per §3.2: 0.055 m on `loc_ob_ball`, 0.12 m after release.
- **Material.** A `MeshToonNodeMaterial` on `toonRamp()` (`src/engine/toon.ts`), so `toonOutlinePass` (`src/engine/renderer.ts`) inks it like a body. `colorNode` maps `part` 0-3 to `base`, `top`, `band`, `base`, and `mark` paints the upper shell: `patches`, two 0.45 rad caps at ±80° yaw and 30° up (Great Ball); `bars`, two stripes over the top at 0.3 ≤ |x| ≤ 0.6 (Ultra Ball); `bumps`, two 0.25 rad discs at ±60° yaw and 40° up (Master Ball, no letter). Emissive adds `glow` on the button face (red `(1, 0.15, 0.1)`, §5.1's shakes) and `flash` (white, the catch). The lid hinges in `positionNode`: a `Fn` turns `lid` vertices and their `normalLocal` by `open` (0-70°, §5.1) about the X axis through the upper shell's back edge (0, 0.05, −1), as skinning does. three's `ToonOutlinePassNode._getOutlineMaterial` copies a material's `positionNode` into its outline material, so the ink follows the lid.
- **Per ball.** One material serves every ball: the colours, the mark, `open`, `glow` and `flash` are object uniforms (`uniform().onObjectUpdate()` reading `object.userData.ball`), 09 B9's mechanism. If B9's pipeline test fails, each kind gets its own material and each live ball (≤ 4) a twin, warmed with `BallFx` at load (09 §11). A visible ball costs a main, an outline and a shadow draw (§11.5).

## 8. Feedback

**VFX.** Effects go through `Vfx.P` and `Vfx.K`, the existing instanced batches. The only new draw calls are each visible ball's own.

| Moment | Effect |
|---|---|
| Flight | Spin, and a 0.25 s streak (`Particles.line`, white → `look.top`) |
| Hit | `flash(0.12)` on `B`; camera punch 0.1; 12 red-white streaks from the body to the ball; `MonView.absorb()` |
| Shake | Tilt; a `glow` pulse on the button (§7); a dust puff on the first bounce |
| Caught | 6 gold `star` particles out to 1.2 m. A `stageCine` (05 §5) push toward the ball, w 0 → 0.35 → 0 over 0.6 s; none under `ZA.calm` |
| Critical | A gold ground ring, r 0 → 2 m over 0.3 s; the full-turn shake |
| Break-out | 10 white `shard` particles; `MonView.emerge()` |
| Armed snare | A flat ring in `look.top`, r 1.2 m, pulsing at 1 Hz for 6 s |
| Pickup | A `cue` diamond 0.4 m above the ball, bobbing 3 cm (still under `ZA.calm`) |

**SFX.** No new files: `AUDIO.sfx` keys from `public/sim/vfx.js`, `AUDIO.gen` from `MOVE_SFX.generic`, and VISUAL-PLAN's `zaSfx`.

| Event | Sound | Vol |
|---|---|---|
| Release | `DUN_Throw_Start`, panned (`AUDIO.panFor`) | 0.55 |
| Flight | `DUN_Throw_Arc` | 0.35 |
| Hit | `generic.recall`, the 2D catch hit | 0.6 |
| Bounce | `generic.hitWeak` at rate 1.6 | 0.25 |
| Shake | `uiBlip` at rate 0.8 | 0.35 |
| Caught | `zaSfx('confirm')` pair + `_UNK_DUN_Twinkle` | 0.5 |
| Critical | `DUN_Heal_Bell` | 0.45 |
| Break-out | `DUN_Trapbust_Orb` + `AUDIO.cry(species)` | 0.6 / 0.8 |

Stance on: `zaSfx('cycle')`; refused: `zaSfx('deny')`. A `catch` jingle (≤ 4 s, picked by the audio section) ducks the battle music (01 §8).

## 9. UI

The UI uses only the VISUAL-PLAN kit and tokens: `ZA.accent`, `mint`, `cue`, `gold`, `foeD` and `hudSlab`; `zaPennant`, `zaMarquee`, `zaInfoCard`, `zaPrompts`, `zaToast` and visual-hud §4c.7's stamp. It is drawn by `src/adventure/ui/extras/catch.ts` **new** through the za-theme globals (02 A2).

| Piece | Spec |
|---|---|
| **Ball ring** (wild fights) | At (1052, 772), r 26u, left of the move palette, key cap at y 818 like the utility rings (visual-hud §4c.5); clear of the palette's left label (y 690-710) and bottom label (x ≥ 1131). Glyph: the loaded ball's 2D item icon. Arc: `accent` over the 1.2 s cooldown, white when ready. Stance: 3u `accent` rim; capture hold: 55%; no balls: glyph 35%; boxes full: `ph-lock-simple`. Label "Great Ball ×12" right-aligned at x 1018, `ZABody` 17u, 75% white, value-cycle motion. Hidden in trainer fights and until `dex.on` (04 S04) |
| **Crosshair** | The battle's own (`Battle3D.overlay()`). Its arcs turn `#ff8a9a` when the predicted contact is the target, as they do for moves |
| **Arc preview** (stance) | 24 dots, 0.04 s of flight apart, white at 70%, up to the first contact. There, an 18u ellipse on the surface: white on the ground, `#ff8a9a` on the target, `gold` for a back strike, coral when out of range |
| **Foe block** (visual-hud §4c.6) | A 10K ball mark (as `zaBallMark`) before the name if the species is caught. A **catch meter** under the HP bar: 4 pips of 8K, filled `cue` for P(caught) < 10, 10-30, 30-60, ≥ 60%, from the loaded ball, HP, status and current unaware state (not back strikes or crits); shown while a ball is ready (`opt.catchMeter`, default on). A pennant above the name: `RILED` (`foeD`) while riled, else `UNAWARE` (mint) while unaware |
| **Stamps** | `BACK STRIKE`, `UNAWARE`, `BULLSEYE`, `CRITICAL`: 0.8 s each in the stamp slot, stacked 34K |
| **Shake pips** | 3 discs of 10u over the projected ball, `hudSlab`, turning `cue` as each shake ends; all gold on a catch, coral and fading on a break-out |
| **Result** (fight) | 02's `result` mode: `zaMarquee` "CAUGHT" in hollow gold, 1.2 s; a dex card if new; EXP pages; "Doduo joined your party." or "Doduo was sent to Box 2.", with the `zaPrompts` action "Swap into party" when the party is full |
| **Sneak card** | A `zaInfoCard` 560u wide rising from y 840 over 280 ms: portrait, name, mint `NEW` pennant, Lv, ball, place, EXP. The world keeps running; any action or 4 s dismisses it |
| **Toasts** (`zaToast`) | "You can't catch another trainer's Pokémon." · "No balls left." · "Your boxes are full. Make room at a Centre PC." |
| **Tutorial** | 04's mint TIP pennants in 16 §2.6's slot, one at a time, raised by `catch.ts`; `[R]` is an inline key cap (`icon()`), LT on a pad. (1) "Tap [R] to throw a ball" when a wild foe drops below 50% HP, until a ball is thrown. (2) "Throw while it attacks: it can't dodge" after a dodged ball, until a ball hits. (3) "Weaker and asleep is easier" after the first break-out, until the next throw. (1)-(3) stop at `tut.catch` (the first catch, 04 S05). (4) "Hold [R] to aim from its side (your partner holds still)" only once `stat.catch >= 3` (26 §8) and while `tut.stance` **new** is unset, when a wild foe drops below 50% HP, until a stance release or 10 s; the first stance release, or its third showing, sets `tut.stance`. The tap is taught first because the stance freezes the partner while the foe keeps attacking (§3.1) |

Add `eye` and `eye-closed` to `tools/src/icons-src/build-icons.mjs` and `ZI.preload`, for the overworld target tag's awareness glyph.

## 10. Pokédex, party and box

- **Seen.** 08 §8.4 owns the rule: a lock-on, or 1 s in view within 30 m, adds the species to `save.dex.seen`, in fights too (the battle lock-on counts). Catching adds no trigger of its own; a catch sets `seen` along with `caught` (next bullet). The rule emits `{ t: 'seen', species }` **new** (§11.3).
- **Caught.** The species joins `save.dex.caught` (and `seen`).
- **Dex card.** Regional number (`region.dex` order), national `DEX.species.num`, name, type chips, `weightkg`, and where it was met (zone, day, level, ball). No mainline Pokédex text is used; the menus section owns the screen.
- **The new `AdvMon`** (01 §7.3) is the wild set plus `ball`, `ot: save.name`, `met { zone, day, level }`, `friend` (11 §5's start: `ADV_DEX[species].happy`, mostly 70, 50 or 0; 150, `PROG.FRIEND.friendBall`, in 15 §1.3's Friend Ball), `hp = max(1, round(m.hp))`, status `par`/`brn`/`psn` kept (`slp`, `frz` cleared) and its held item.
- **Placement.** The party if it has fewer than 6, else the first box with room (Box 1-8; the slice has 1), where it is healed on arrival. **Swap into party** sends a chosen member to the box instead: one extra input (P5). With every box full, the ring locks and throws are refused (01 §6.7); a pending capture reserves the last slot.
- **EXP.** A catch adds `{ species, level, by, caught: true }` to `BattleOutcome.kos` and pays KO EXP, split the same way; 05 §7's curve check counts it.

## 11. Data and code

### 11.1 Modules and types

`src/adventure/catch/` **new**: `types.ts`; `odds.ts` (pure, runs under node); `throw.ts` (solve, preview, sweep); `body.ts` (`BallBody` pool: 4 live, 8 pickups, each drawn by `ballMesh()`; named so that `src/battle/fx/ball.ts` stays the only `ball.ts`); `capture.ts` (timeline, hold, break-out); `sense.ts` (`ballSense`); `sneak.ts`; `balls.ts` (reads `balls.json`, hands each `look` to `ballMesh()`).

```ts
export type ThrowMode = 'quick' | 'stance' | 'assist' | 'sneak';
export interface HitInfo {
  at: Vec3; dirH: { x: number; z: number }; impact: number; hFrac: number;
  side: boolean; back: boolean; unaware: boolean; bullseye: boolean;
}
export interface BallCtx { fightT: number; weather: string; mps: number; sinceParry: number; sneak: boolean }
export interface OddsIn {
  maxHp: number; hp: number; rate: number; status: string; ball: BallDef; ctx: BallCtx;
  back: boolean; unaware: boolean; bullseye: boolean; dexCaught: number;
}
export interface CatchRoll {
  a: number; b: number; crit: boolean; pCrit: number; shakes: 0 | 1 | 2 | 3; caught: boolean;
  mods: { ball: number; skill: number; status: number; hp: number };
}
export interface CatchTarget { kind: 'fight' | 'wild'; species: string; level: number; side?: Side; wild?: number }
export function rollCatch(i: OddsIn, rnd: () => number): CatchRoll;      // ADVP.catchA / shakeB inside
export function solveThrow(p0: Vec3, p1: Vec3, v0: number, g: number): { vel: Vec3; t: number } | null;
export function ballMod(def: BallDef, ctx: BallCtx): number;
```

Rolls use 02's seeded `rng.ts` stream `catch`, so tests (and a later online host) can reproduce them.

```json
{ "id": "dartball", "name": "Dart Ball", "tier": "v1", "look": { "top": "#2fb7a8", "band": "#0b1530" }, "mod": 1,
  "rules": [{ "when": "moving", "mps": 3, "x": 2 }], "flight": { "v0": 32, "g": 9 }, "throwable": true, "price": 800,
  "info": "Flies flat and fast. Twice as good on a Pokémon on the move." }
```

### 11.2 Changes to existing code

| File | Change |
|---|---|
| `src/battle/mon.ts` | `get facing()` (the private `yaw`); `absorb(to, s = 0.32)` and `emerge(from, s = 0.25)`, built from the recall ghost (`updateGhost`), overriding the Dig-style `hidden` sink while set; `fadeFor(s)` for a ball passing the partner |
| `src/battle/camera.ts` | Export `rayGround`; a new `rayCylinder(o, d, c, r, y0, y1)` factored out of `crosshairPoint` / `crosshairPitch` for the preview and the overworld aim; `zoomHold` |
| `src/battle/battle3d.ts` | `overlay()` reads `catchUi?.reticle` to tint the crosshair arcs |
| `src/battle/fx/ball.ts` **new** | `ballMesh(kind)` (§7), the only ball mesh; 09 §10.2's `BallFx` shares the file |
| `src/battle/trainer.ts` | `TrainerModel.play(name, once, fade, from = 0)`; `pose(name, t)` holds a frame; per-clip `events` (`throw.release`, measured once). A `ballMesh()` on `loc_ob_ball` when the rig has one, in place of customiser R11's converted `ob0204`: the loaded ball, or for a send-out the Pokémon's `ball` |
| `src/game/globals.d.ts` | Declare `canHit`, `vTouch`, `cpuThink`, `Side.ai`, `Side.itemWheel`, `Mon.vol`, `window.BODYV3D` |
| `public/ui/za-theme.js` | `Object.assign(ZA_DESC, …)` for the 11 balls. Nothing else |
| `tools/src/icons-src/build-icons.mjs` | Add `eye`, `eye-closed` |
| `public/sim/battle.js`, `src/data/hurt.json` | None |

### 11.3 Changes to other designs

| Design | Change |
|---|---|
| 01 §6.2 | "The trainer throws automatically" → aimed quick and stance throws; **Assisted throws** (Settings; off on PC, forced on with touch) keeps the 2D behaviour |
| 01 §6.3, Q5 | Sneak throws per §6: unaware ×1.5 as proposed, plus back strike and sleep |
| 02 §4 | `battle` gains sub-states `aim` (stance; lock claim `battle`) and `capture`; `result` gains the catch pages; `overworld` gains `aim` |
| 02 §6.2 | `FieldBattle.throwBall(mode)`, the capture hold, `ballSense`; `BattleOutcome.caught` filled; `kos[].caught` |
| 02 §7 | `WildState` gains `WildAware` (§6) |
| 02 §8 | Events `{ t: 'throw'; ball; mode }`, `{ t: 'catch:hit'; species; roll }`, `{ t: 'catch:break'; species; shakes }`, `{ t: 'seen'; species }`; `catch` gains `ball`, `crit`, `sneak` |
| 02 §11, §13 | Autosave after every catch. Console: `ball <id> <n>`, `odds` (§4's terms for the target), `catch force|fail` |
| 04 S04-S05 | §9's TIP pennants and a `FlagDef` row for `tut.stance` **new**; the partner's `ball` is `cherishball`; `d01_onix` stays catchable (R 45) |
| 05 §7 | The curve check counts catch EXP |
| 08 §8.4 | Its seen rule (a lock-on, or 1 s in view within 30 m) is the only one: it also runs in fights, where the battle lock-on counts, and emits `{ t: 'seen'; species }`. §10's former 0.5 s rule is gone |
| 09 §5.4 | `friend: 70` becomes 11 §5's start value, as in §10 |
| 09 §10.2 | `ballMesh(kind)` is §7's: unit radius scaled per §3.2, `BallLook` colours, 312 triangles |
| 15 §6, §7 | The second procedural mesh (`src/adventure/battle/ball.ts`, r 0.16 m, ≈ 420 triangles) goes; pickups use `ballMesh()`. `ItemDef.ball` takes §7's `BallLook` |
| 24 B6, §1, §3, §6.2, §12 R5, §13, §14, §15 | No `balls.glb`: the `balls` row and its 0.2 MB line go (balls become CODE, 0 MB), R5 keeps berries, gift and bucket only, production step 9 and `tools/adv-balls.mjs` go, and balls leave `tiers.json`'s `kits` cap and the `rip` rows. The hand prop is `ballMesh()` |
| 25 §1, §5.1 | The `adv-balls` rows go |
| `docs/customiser/local-assets.md` R2, R11 | `ob0201`-`ob0216` leave R2's conversion list; R11 hangs `ballMesh()` on `loc_ob_ball` |

If the owner approves the LGPE ball rips instead (Q6, 24 Q4), the 24, 25 and customiser rows are void (the 15 row stands: one procedural fallback, not two): 07 §4.2 whitelists `ob0201`-`ob0216` out of LGPE-Misc, 25 §5.2's `AssetRow` gains a `rip` licence and an `ok` flag (as 24 §2's has), and `tools/adv-balls.mjs` bakes a 0.2 MB `balls.glb`, with `ballMesh()` kept as the fallback.

### 11.4 Checks (`tools/adv-check.mjs`, catch pass)

1. **Odds.** `odds.ts` reproduces §4.3 and §4.4 exactly (golden values; `ADVP` from `public/adv/party.js`).
2. **Rates.** Every spawnable species has `ADV_DEX.catchRate`.
3. **Balls.** Unique ids; a valid `look` (6-digit hex colours, `mark.k` one of the three kinds); valid rules; `info` ≤ 96 characters; names pass the banned-names scan (the six standard names allow-listed).
4. **Physics.** `solveThrow` lands within 0.05 m of static points at 2-29 m and 0-6 m of rise; with 02's `step(ticks)`, 200 bot throws at a still Grade A target 10 m away hit ≥ 99%.
5. **Timing.** Catch ≤ 3.6 s, critical ≤ 1.6 s, break-out after n shakes at 0.95 + 0.85n s.
6. **Saves.** A caught Pokémon round-trips (ball, met, ot, friend, hp, status); its `friend` starts at `ADV_DEX[species].happy`, or 150 from a Friend Ball.

### 11.5 Budget

| Item | Size |
|---|---|
| `balls.json` and `src/adventure/catch/` (adventure chunk) | ≈ 30 KB |
| `ballMesh()` in `src/battle/fx/ball.ts`: geometry and shader built in code, no file, no texture | ≈ 3 KB of code |
| Audio | 0 (reused) |

Runtime: ≤ 1 ball in flight and 8 pickups; the 120 Hz sweep costs about 0.02 ms per ball; 2-3 draw calls per visible ball (main, outline, shadow) on one shared 312-triangle geometry; trails ride the existing particle batch and the preview draws on the 2D overlay.

## 12. Edge cases

- **No ball ring** in trainer fights, the tutorial (`tut_meowth`), gyms, the League, Battle vs CPU and Online; in a trainer fight, R gives the trainer toast.
- **Untouchable targets** (fainted, Dig, Fly, Phantom Force, entering, dodging) fail `canHit`: the ball passes. Protect deflects it. A transformed Ditto is caught as its `set.species`.
- **The partner faints during the hold:** the sequence finishes; a catch is `caught`, a break-out with no Pokémon left is a loss.
- An armed snare at the fight's end becomes a pickup. A ball under water is gone; one on a slope rolls ≤ 3 s.
- **Online (post-game):** only the player who started the fight can throw (2D rule).
- **Riled and K10** stack, capped at champion. **Point-blank** (< 1.5 m) throws are flat and still hit.
- **Overworld:** whichever wild body the ball touches first gets the attempt. The Squall Ball reads `effWeather()`, so Cloud Nine cancels it (05 §8).

## Assumptions

1. 02's `FieldBattle`, `focus.mask()`, `Input.claim`, explore rig, `rng.ts`, `watch.ts`, `ownMaterials()` (to absorb an overworld body) and items registry are built as designed.
2. The customiser ships `AvatarRig.locator('loc_ob_ball')` and a `throw` clip with a measurable release frame; until then the presets' `OverhandThrow` stands in (release default 0.42 s, to be measured).
3. three r187's `uniform().onObjectUpdate()` gives each ball its own colours, lid angle, glow and flash on one shared material (09 assumption 3); if not, §7's per-kind materials and live-ball twins stand in. The outline following the lid is not assumed: `ToonOutlinePassNode` copies `positionNode` (checked in `node_modules/three`).
4. `window.BODYV3D[1]` and `hurtRadius(side)` stay the sim's hit truth, and `ADV_DEX.catchRate` (the 2D `pokedata.js`) the catch-rate source.
5. The regional dex has 150-200 species, ordered by a `region.dex` list from the encounters section.
6. The wild-AI section adopts `WildAware`, or something catching can map to.
7. `touch.js`'s adventure layout can show a ball button under a pad name; if not, phones throw from the item wheel.
8. Every sound needed already ships.

## Open questions

1. Aimed throws by default, or the 2D auto-throw? Assisted throws keeps both.
2. In the stance, should the partner hold still (as here) or fight on at easy tier?
3. Sneak throws in the slice too, or v1 only (01 Q5)?
4. A level-gap penalty for bosses or post-game legendaries?
5. Are the five original balls, names and towns approved? Should 15 §1.3's standard situational balls (Quick, Timer, Repeat, Luxury, Nest, Friend, Heal, Net, Dive, Dusk) join or replace them? With one tinted mesh, each is only a `look` row.
6. Balls: the procedural `ballMesh()` (here and 09 §10.2), or the six LGPE rips (24 Q4)? The rips need 07 §4.2 to whitelist `ob0201`-`ob0216` and 25 §5.2 a `rip` licence with an `ok` flag (§11.3); an own Blender ball is the other route that needs no rip.
7. Should a Master Ball be dodgeable?
8. Catch EXP: full in a fight, half for a sneak catch?
9. Should a catch end the fight with pile-on members queued (2D rule), or send the next one out?
10. Show the catch meter, or keep odds hidden as the mainline games do?
11. Heal Pokémon when they arrive in a box?
