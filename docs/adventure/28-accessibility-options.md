# Adventure mode, section 28: Accessibility and options

Section 28 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day after the cross-section review. It covers every player option the adventure adds or touches, where each sits in the menus, and how each is stored. §2 is the only options list in these documents; 16 §11.1 keeps none and points here.
- "01" to "29" cite those sections; **new** marks names that do not exist yet.
- Most options are game-wide. The fight is the same fight (01 P1), so an assist that helps in Cirra also helps in Battle vs CPU.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| A1 | Stores | Game-wide options in `STORE 'opts'` (`window.OPTS`, PLAN K2 item 15); adventure comfort in `adv.prefs` and `adv.text` (21 §2.4, 13 §3.6); outcome rules in `opt.*` save flags (21 D8); `binds`; volumes stay in `vol` | Builds on the planned `OPTS`; rules travel with the `.sav`, comfort stays with the device |
| A2 | Menus | One row list (§2): main menu Settings shows the game-wide sections; the adventure pause's Options adds PLAY, TEXT, CHALLENGE | No row exists twice. The rows 05 K10, 19 §8 and 27 §6.5 describe are entries in §2, and 16 §11.1 points here |
| A3 | Colour | Nothing by colour alone; one "Red-green" token swap; no tritan palette | Measured in §7 |
| A4 | Remapping | A post-pass on core.js's `INPUT.poll` rewrites the bits the sim reads; adventure code reads actions | No generated-file edits; every mode |
| A5 | Toggles | Latches in the input layer; the sim sees a held button | `battle.js` reads `INPUT.held` |
| A6 | Aim assist | Camera-side: friction, a wider aim hit-test, tracking | Sim hit-boxes and `TUNE` untouched (P1) |
| A7 | Difficulty | One CHALLENGE list: Opponent skill (27 §6.1's preset) on every adventure fight, Level cap, Lost fights (an optional retry that carries 27 §6.3's struggle offer), the read-only Walker's Oath, Slower gym hazards, Day length | 27 owns the levers, all inside P1; this section owns the rows, their names and how they meet (§11) |
| A8 | Captions | Information-carrying sounds, plus direction arcs | Every line is already text (01 §6.5) |
| A9 | Flash floor | ≤ 3 full-screen flash onsets a second in every mode | WCAG 2.3.1 |
| A10 | OS defaults | `prefers-reduced-motion` sets Motion and Screen flashes; `prefers-contrast: more` sets Text backing | Right on first boot |
| A11 | Field heal | The item wheel opens in the world as in a fight: hold C (a tap still toggles walk) or hold D-pad ↑. Pad zoom moves to D-pad ↓; the pad's field Bag is Y | One heal gesture everywhere, in ≤ 3 inputs on both devices (01 P5) |

## 1. What exists today

- **Settings.** `settingsItems()` (`public/ui/ui.js` L164-169, generated): Mouse sensitivity (`LOOK.setSens`, 0.2-3.0, STORE `sens`), Invert camera Y (STORE `invertY`), Music and SFX volume (`AUDIO.vol`, linear 0-1, STORE `vol`). za-theme's `SettingsScene.items` (L765) adds Fullscreen and Credits; `ControlsScene` (ui.js L265) is a static table.
- **Look.** `pollLook()` (`src/game/input.ts` L58-67): mouse 0.0022 rad/px × `sens`; right stick dead zone 0.15, squared, 3.4 / 2.2 rad/s yaw / pitch × the same `sens`; invert flips both devices. Lock-on is Tab or middle mouse (L45, L48) or R3 (L64), always a toggle (`TPSCamera.toggleLock()`).
- **Bindings.** M1-M4, DODGE and MEGA are literals in `INPUT.poll` (`public/ui/core.js` L147-158; today's values are §4.1's defaults). Middle and side mouse buttons also set `MOUSE.down` (L119), so they fire move 1.
- **Holds.** `INPUT.held(M1-M4)` re-fires a move at cooldown end and charges a chargeable shot up to `TUNE.CHARGE_MAX` 1.2 s (`playerIntent`, `public/sim/battle.js` L1489-1495, L1563); `INPUT.held('RB')` runs the pad swap wheel (L1501); `B.choose.t = 8` (L659) is the only fight timer, with the sim frozen meanwhile (L1431).
- **Motion, flash, feel.** `ZA.calm` is `prefers-reduced-motion` only (`public/ui/za-theme.js` L17, L50, L57). `View.flash` (`src/engine/renderer.ts` L81-86) mixes up to 55 % of a type colour; `impact` strobes black and white (`src/battle/battle3d.ts` L311-314). `Juice` (`src/battle/juice.ts`) owns shake, FOV punch, kicks, colour-only hit markers (`COL`), off-screen damage arcs and the low-HP heartbeat.
- **Planned, not built:** `window.OPTS`, `zaSetOpt` and one `INPUT.poll` hook chain (PLAN K2 items 11, 15); M.P3's Settings and Controls screens (row kinds, `zaSetCard`, `ZA_CTL`; `docs/ui/visual-menus.md` §6-7); AU1's buses and slider law; G1's flash policy.

## 2. Where every option lives

**Sections.** Main menu → Settings shows CONTROLS, CAMERA, AUDIO, DISPLAY, ACCESSIBILITY and INFO. The adventure pause → Options shows the same rows, then PLAY, TEXT and CHALLENGE, then INFO. Q / E jump between sections (16 §11.1).

**One list.** This table is every option row. 05 K10's dial, 27 §6.5's CHALLENGE rows, 10 C1's Assisted throws, 01 §7.2's and 19 §8's adventure rows and 21 §2.4's player settings are rows here, under the names used here; 16 §11.1 keeps no table of its own.

| Section | Row: values (default first) | Stored | Notes |
|---|---|---|---|
| CONTROLS | Controls and remapping › | `binds` | §4.2 |
| | Move buttons: Hold · Toggle | `opts.moveMode` | §4.3 |
| | Lock-on: Toggle · Hold | `opts.lockMode` (PLAN) | Fights and field targeting |
| | Auto lock-on: Off · Fight start · Always | `opts.autoLock` | Touch stays locked, as today |
| | Swap wheel: Hold · Toggle | `opts.wheelMode` | Shown with a pad |
| | Aim assist, controller: Standard · Strong · Off · Light | `opts.assistPad` | §5 |
| | Aim assist, mouse: Off · Light · Standard | `opts.assistMouse` | §5 |
| | Ball throws: Aimed · Assisted | `opts.ballThrow` | 10 C1, §3.1: Assisted sends a quick throw at the body centre, led, and never scores a bullseye (10 §4). Fixed at Assisted on touch; listed only inside the adventure (its pause and its fights' pause) |
| | Vibration: 100 % (0-100, step 25) | `opts.rumble` | Shown with a pad |
| | Button prompts: Auto · Xbox · PlayStation | `opts.glyphs` | §4.2 |
| | Stick dead zone: 0.15 (0.08-0.30) · Stick response: Curved · Linear | `opts.deadzone`, `opts.stickCurve` | §5 |
| CAMERA | Camera speed, mouse: 1.0× (0.2-3.0) | `sens` (kept) | |
| | Camera speed, stick: `sens` at first run | `opts.stickSens` (PLAN) | |
| | Invert camera Y: Off · Mouse · Controller · Both | `opts.invertY` | Legacy `invertY` mirrored |
| | Invert camera X: Off · On | `opts.invertX` | |
| | Field of view · Camera distance · Screen shake | `opts.fov`, `camZoom`, `shake` (PLAN) | Distance also sets the explore rig (§5) |
| AUDIO | Master 10 · Music 5 · Sound effects 7 · Pokémon cries 8 · Ambience 8 · Voices 10 · Interface 7 | `vol.*` | §10 |
| | Mono audio: Off · On · Dynamic range: Full · Night · Mute in background: On · Off | `opts.mono`, `range`, `muteBg` | |
| DISPLAY | PLAN's Fullscreen, Show FPS, HUD size, Battle intro, Effect lights; 23's Graphics (Auto · High · Medium · Low) and Frame cap (60 · 120 · Off) | as PLAN; STORE `adv.tier` (23) | Screen flashes moves to ACCESSIBILITY |
| ACCESSIBILITY | Text size: Standard · Large · Largest | `opts.textSize` | §6 |
| | Text backing: Standard · Solid | `opts.textBack` | §6 |
| | Colour assist: Off · Red-green | `opts.cvd` | §7 |
| | Motion: Auto · Full · Reduced | `opts.motion` | §8 |
| | Screen flashes: Full · Reduced · Off | `opts.flash` (PLAN) | §8 |
| | Sound captions: Off · Important · All · Sound direction: Off · On | `opts.captions`, `soundDirs` | §9 |
| | Crosshair: Standard · Large | `opts.cross` | §7 |
| | Narration: Off · Menus · Menus and text | `opts.narrate` | Hidden without `speechSynthesis` voices |
| | Next-Pokémon timer: 8 s · 20 s · Off | `opts.chooseT` | Offline fights only |
| PLAY | Sprint: Hold · Toggle · Walk: Toggle · Hold | `adv.prefs.sprint`, `.walk` (21's `.sneak`) | §4.3; 06 C2's words. Walk: Hold moves the field item wheel to a hold of I (§4.1) |
| | Item wheel · Ball aim: Hold · Toggle | `adv.prefs.wheel`, `.stance` | §4.3 |
| | Hold actions: Hold · Tap · Skip scenes: Hold · Press twice | `adv.prefs.holdActs`, `.skip` | §4.3 |
| | Camera follow: Auto · Off · Low · High | `adv.prefs.follow` | Auto = 06's low on mouse, high on pad |
| | Minimap · Objective marker · Catch meter · Nickname prompt | `adv.prefs` (16, 21) | |
| | Riding rhythm: Timed · Easy · Steady | `adv.prefs.timing` | §4.3 |
| | Weather effects: Full · Reduced · Night brightness 1.25 (1.0-1.5) | `adv.prefs.weather`, `.night` | 19 §8; Reduced while Motion is Reduced |
| TEXT | Text speed: Normal · Fast · Instant · Slow | `adv.text.speed` (13) | §6 |
| | Auto-advance: Off · On · Slow · Voice blips: On · Off | `adv.text.auto`, `.blips` | §6 |
| CHALLENGE | Opponent skill: Standard · Gentle · Fierce | flag `opt.tierShift` | §11: 27 §6.1's preset on every adventure fight. Set first on the Journey rules card (27 §6.5, 16 §11.3) |
| | Level cap: Paced · Free · Strict | flag `opt.levelCap` | 27 §6.2; its `desc` is 27 §6.5's sentence, and 27 §5.4's TIP and §6.3's offer name the row. Replaces the Ring Rule (`opt.ringRule` is dead, 27 §7) |
| | Lost fights: Back to the Centre · Offer a retry | flag `opt.retry` **new** | §11; the retry card carries 27 §6.3's struggle offer. Fixed at Back to the Centre while the oath runs |
| | Walker's Oath (read-only): Off · On · Kept · Ended; Abandon the oath › (armed, one-way, while it runs) | flag `opt.oath`, `save.oath` | 27 §6.4; chosen only at New Journey, because `createJourney()` is the flag's only writer |
| | Slower gym hazards: Off · On | `adv.prefs.slowHazards` (21) | 05 §1.2; stored in the browser, so its footer reads "This browser" |
| | Day length: 24 · 48 · 72 min | flag `opt.dayLen` (21) | 01 §7.2, 19 T2 |

**Not rows.** The Ring Rule is gone: `opt.ringRule` is dead and Level cap's Strict is its successor (27 §7, 11 P5). Bench EXP has no row: 11 P4 pays the bench on every journey and 27 §5.1's curve counts on it, so `opt.benchShare` keeps 21's default `true` and nothing writes it. If 11 Q1 makes it a toggle, it returns here as "Bench EXP: On · Off". `opt.sneak` (21 §2.4) is the slice's feature gate for sneak throws (10 C9), not a player row.

**Rules for every row:**
- A one-sentence `desc` at y 754; the card footer reads "Default · Range · Saved in: This browser" or "This journey", so the scope is always visible.
- Changes apply on the next frame; text re-paginates keeping the revealed count (13 §3.5); Opponent skill and Level cap apply at the next fight start or EXP award (27 §10); Day length changes the clock's rate from the current game hour (19 T2).
- The battle pause (every mode) opens Settings with the game-wide rows. In an adventure fight, CHALLENGE rows are disabled: "Change this outside a fight."
- **Code.** za-theme's `zaSettingsRows()` **new** returns the game-wide items in M.P3's row kinds (`value`, `meter`, `toggle`, `open`); the adventure's `menus/options.ts` (16) appends its rows in TS. Both draw through `drawMenu` and `zaSetCard`.

**Comfort check** (**new**; step 3 of 16 §11.3's New Journey flow). Before 04's S00 on the first New Journey in a browser (`opts.seen` without `'advSetup'`): Text size, Text speed, Sound captions, Motion, Screen flashes and Colour assist, the primary bar START JOURNEY, and the description "Every one of these is in Options." It does not repeat Opponent skill: the Journey rules card just before it (27 §6.5, 16 §11.3 step 2) sets Opponent skill, Level cap and the Walker's Oath, under those names.

## 3. Stores

```ts
// STORE 'opts' = window.OPTS: PLAN K2 item 15's keys (fov, camZoom, stickSens, lockMode, shake, flash, hudScale,
// intro, lights, gfx, fps, muteBg), with rumble widened, plus:
interface OptsV2 {
  v: 2; rumble: number;                                         // 0-1 step 0.25 (PLAN's boolean: true -> 1)
  moveMode: 'hold' | 'toggle'; autoLock: 'off' | 'start' | 'always'; wheelMode: 'hold' | 'toggle';
  assistPad: 'off' | 'light' | 'standard' | 'strong'; assistMouse: 'off' | 'light' | 'standard';
  ballThrow: 'aimed' | 'assisted';                              // 10 C1; read as 'assisted' on touch
  glyphs: 'auto' | 'xbox' | 'ps'; deadzone: number; stickCurve: 'curved' | 'linear';
  invertY: 'off' | 'mouse' | 'pad' | 'both'; invertX: boolean; mono: boolean; range: 'full' | 'night';
  textSize: 'standard' | 'large' | 'largest'; textBack: 'standard' | 'solid'; cvd: 'off' | 'rg';
  motion: 'auto' | 'full' | 'reduced'; captions: 'off' | 'important' | 'all'; soundDirs: boolean;
  cross: 'standard' | 'large'; narrate: 'off' | 'menus' | 'all'; chooseT: 8 | 20 | 0; seen: string[];
}
interface AdvPrefsV2 {                                          // STORE 'adv.prefs' (21 §2.4 + new fields)
  v: 2; sprint: 'hold' | 'toggle'; walk: 'toggle' | 'hold'; minimap: 'rotate' | 'north'; marker: 'brief' | 'always' | 'off';
  slowHazards: boolean; catchMeter: boolean; nickPrompt: boolean; wheel: 'hold' | 'toggle'; stance: 'hold' | 'toggle';
  holdActs: 'hold' | 'tap'; skip: 'hold' | 'double'; follow: 'auto' | 'off' | 'low' | 'high';
  timing: 'timed' | 'easy' | 'steady'; weather: 'full' | 'reduced'; night: number;
}
interface AdvTextV2 { v: 2; speed: 'slow' | 'normal' | 'fast' | 'instant'; auto: 'off' | 'on' | 'slow'; blips: boolean; lang: string }  // 13 minus `large`
interface Vol { master: number; music: number; sfx: number; cry: number; amb: number; voice: number; ui: number }      // STORE 'vol', 0-1
type BindInput = string;   // KeyboardEvent.code ('KeyQ'), 'Mouse0'-'Mouse4', 'Wheel+' / 'Wheel-', pad 'B0'-'B16', axis half 'A2+';
                           // a '@tap' / '@hold' suffix splits one input between two actions (§4.1): 'KeyC@hold', 'B12@tap'
interface BindsV1 {                                             // STORE 'binds': overrides over a preset; [] = unbound
  v: 1; kbPreset: 'default' | 'arrows'; padPreset: 'default' | 'southpaw';
  kb: Partial<Record<ActionId, BindInput[]>>; pad: Partial<Record<ActionId, BindInput[]>>;
}
// Save flags (21 §2.4, 27 §7), CHALLENGE's journey rows: opt.tierShift -1 | 0 | 1 (Opponent skill, every adventure fight, §11);
// opt.levelCap 'paced' | 'free' | 'strict'; opt.oath boolean (createJourney() only); opt.retry boolean (new, default false);
// opt.dayLen 24 | 48 | 72. No row writes opt.benchShare (stays true, 11 P4) or opt.ringRule (dead, 27 §7)
```

- **Writes.** `zaSetOpt(k, v)` validates against `ZA_OPTS_SPEC[k]` (enum list or `[min, max, step]`), writes `opts` and dispatches a `window` event `opts` `{ k, v }`, which `binds.ts`, `Juice`, captions and AdvAudio listen to.
- **Migration** (first boot of this build): `stickSens` = STORE `sens`; `invertY` = STORE `invertY` ? `'both'` : `'off'`; `rumble` true → 1; `textBack`, `flash` and `motion` from the OS queries; 13's `adv.text.large: true` → `textSize: 'large'`; 21's `adv.prefs.sneak` → `adv.prefs.walk` (16 §11.1: 06 has no sneak mode); `ballThrow` starts `'aimed'`. 16's `adv.opt` is never created.
- **Legacy keys.** `sens` stays the mouse speed; `invertY` is rewritten as `mode !== 'off'`, so the generated row stays truthful until M.P3 replaces it.
- `binds` stores only differences from the preset, so later default changes reach players who never touched a row. Sizes: `opts` < 1 KB, `binds` < 2 KB, `adv.prefs` < 400 B.

## 4. Controls

### 4.1 Default bindings (the parity table)

`src/game/binds-default.ts` **new**:

```ts
type Ctx = 'fight' | 'advFight' | 'field' | 'dialogue' | 'menu';   // advFight: adventure extras inside a fight
interface ActionDef {
  id: ActionId; ctx: Ctx | Ctx[]; label: string; kb: BindInput[]; pad: BindInput[];
  fixed?: true; toggle?: string;                                   // the option path that switches hold / toggle
  holdS?: number | Partial<Record<Ctx, number>>;                   // where its '@hold' inputs start; the '@tap' partner acts on release
  drives?: 'M1' | 'M2' | 'M3' | 'M4' | 'DODGE' | 'MEGA' | 'START' | `S${number}`;   // the INPUT.cur bit it rewrites
}
// e.g. { id: 'wheel', ctx: ['advFight', 'field'], label: 'Item wheel', kb: ['KeyC@hold'], pad: ['B12@hold'],
//        holdS: { advFight: 0.2, field: 0.25 }, toggle: 'adv.prefs.wheel' }   // Walk: Hold swaps the field's 'KeyC@hold' for 'KeyI@hold'
```

| Verb | Ctx | Keyboard + mouse | Pad | Hold/toggle row | Notes |
|---|---|---|---|---|---|
| Move · Look and aim | fight, field | WASD · mouse | LS · RS | — | Fixed; analog on pad |
| Move 1-4 | fight | LMB, RMB, Q, E | A, B, X, Y | Move buttons | |
| Dodge jump | fight | Space · Left Shift | LB | — | |
| Lock-on / target | fight, field | Tab · MMB | R3 | Lock-on | |
| Swap 1-6 · swap wheel | fight | 1-6 | hold RB + stick | Swap wheel | |
| Mega Evolve | fight | F | LT + RT | — | The only chord: RT while LT is down fires Mega and cancels LT's throw |
| Item wheel | advFight | hold C (tap: quick use) | hold D-pad ↑ (tap: quick use) | Item wheel | 09 §3.4, 15 §2.1; tap and hold split at 0.2 s |
| Item wheel | field | hold C ≥ 0.25 s (tap: walk); hold I with Walk: Hold | hold D-pad ↑ ≥ 0.25 s (tap: quick use) | Item wheel | The field wheel, below |
| Ball | advFight, field | R (tap: quick throw; hold: aim) | LT | Ball aim | 10; replaces 06's RMB and 15's G / D-pad ↓ |
| Next / previous ball | advFight | X / Z | D-pad → / ← | — | 15 |
| Hop · Use, talk | field | Space · E | LB · A | Hold actions | |
| Sprint · Walk | field | Left Shift · C (tap) | B (L3 in toggle mode) · stick tilt | Sprint · Walk | 06 §2 |
| Send out | field | LMB while targeting | RT while targeting | — | |
| Lead 1-6 · Ride / bike | field | 1-6 · F | RB + RS · X | Hold actions (fly) | |
| Zoom | field, advFight | Wheel | D-pad ↓ (steps 3 distances) | — | Wheel: 06 §6.2's 0.6 m notches in the field, TPS `zoom` in a fight; pad: below |
| Auto-run **new** | field | V | none (bindable) | — | §4.4 |
| Map · Bag · Quick chat | field | M · I · T | View · Y · D-pad → | — | 15 §2.6, 22 |
| Advance · Fast-forward · Log | dialogue | E, Enter, Space, LMB · Shift, RMB · Tab | A · B · Y | — | 13 §2.5 |
| Skip scene | dialogue | hold Esc / P 1 s | hold Start 1 s | Skip scenes | |
| Pause | all | Esc (fixed) · P | Start (fixed) | — | |
| Menu verbs | menu | 16 §12 | 16 §12 | — | Fixed |

- **Contexts.** Within a context an input drives one action, plus Pause. `fight` and `advFight` count as one context. `field` and `fight` never run at once (02 §4), so E is talk in the world and move 4 in a fight.
- **Tap/hold pairs**, the one exception: an input may split between a tap action, acted on release, and a hold action, acted at the hold action's `holdS`. The pairs are C and D-pad ↑ in a fight (quick use / item wheel at 0.2 s, 15 §2.1), R and LT (quick throw / stance at 0.2 s, 10 §2), C in the field (walk / item wheel at 0.25 s), D-pad ↑ in the field (quick use / item wheel at 0.25 s), and I in the field under Walk: Hold only (Bag / item wheel at 0.25 s). `wheel` is one `ActionId` in both contexts, so 04's `<g=wheel>` draws C or D-pad ↑ either way.
- **Walk stays on C.** 16 Q5's Left Ctrl is rejected: a held Ctrl plus W closes the browser tab. A tap of C toggles walk; holding it past 0.25 s opens the item wheel instead, as it does in a fight. With Walk: Hold, C is walk alone, and the field wheel opens from a 0.25 s hold of I, whose tap still opens the Bag.
- **Field wheel.** 15 §2.2's wheel without the 0.2× slow motion: the world ticks, the avatar stands, look pauses, and 1-6 pick slots instead of the lead.
  - **Target.** A pick applies to the member 15 §2.6's Use would focus: the lowest HP fraction it would heal, the first with that status, the first fainted, or the lead for Lantern Toffee. A heal between fights is 3 inputs with no menu.
  - **When.** It opens in `overworld` with no overlay up. A fight start closes it.
  - **Bag → Use** (15 §2.6) stays the second route.
- **Pad layout in the field.** D-pad ↑ is the item wheel. Y opens the Bag: it is unbound in the field, and a press beats a hold of View, whose tap stays the map. D-pad → is quick chat and D-pad ← stays free.
- **Pad zoom.** D-pad ↓ steps through Camera distance's three values (§5) to the next one out, wrapping from the farthest to the nearest: the explore rig 5.6 → 7 → 9.1 m, clamped by the zone profile (06 §6.2), and in adventure fights `TPSCamera.zoom` 0.8 → 1 → 1.3. The option itself is unchanged. Battle vs CPU keeps the working tree's uncommitted held zoom on D-pad ↑ / ↓ (`Input.padZoom` → `camera.zoomHeld`, `battle3d.ts` L238), since no wheel needs ↑ there.
- **Parity check** (`tools/adv-check.mjs`, binds pass, under node), run once per Walk mode:
  - every non-fixed action has a default on each device (auto-run excepted on pad, whose stick is analog);
  - no duplicate or reserved input in a context except a tap/hold pair, and no pair whose tap half is a Hold-mode verb;
  - every `<g=id>` in strings (13 §3.2) names an `ActionId`;
  - 01 P5's three verbs cost ≤ 3 inputs on each device, in `field` and in a fight, counted from the defaults. Each press, pick (pointer, stick or number key) and committing release counts 1; a hold threshold counts 0.
    - **Heal:** hold C, D-pad ↑ or I, then pick, then release = 3; a pad tap = 1; Bag → Use: I or Y, then Use, then apply = 3.
    - **Lead:** 1-6 = 1; hold RB, point, release = 3.
    - **Ball:** a tap of R or LT = 1, or 2 with Tab or R3 to target in the field (10 §2).

  Together these give 01 §10 criterion 1: pad-only and keyboard-and-mouse-only runs, with a field heal in 3 inputs on both.

### 4.2 Remapping

- **Layer.** `src/game/binds.ts` **new** runs as hook 0 of K2's `INPUT.poll` chain, before the NAV repeat and the fight gate; until K2 lands it wraps `INPUT.poll` itself.
  - **Reads:** `KEYS`, its own listeners for mouse buttons 0-4, `INPUT.pads` and `TOUCH.h` (touch keeps today's pad names).
  - **Writes:** `INPUT.cur` M1-M4, DODGE, MEGA, S1-S6, START (P only), and `INPUT.mx/my` when the move keys or preset differ.
  - `prev` already holds last frame's rewritten bits, so `INPUT.hit()` keeps working. With an untouched table it writes nothing.
- **Adventure reads.** `act.down(id)`, `hit(id)`, `up(id)`, `held(id, s)` and `glyphs(id, device)`, never `KEYS`. 06 §2's raw reads (Space, LB, `MOUSE.down`, RT) move onto actions, and `focus.suppressHeld()` (02) works on actions.
- **Screen.** Controls is visual-menus §7c's device tabs and `ZA_CTL` list, built from `ActionDef`s. It gains EXPLORE and ADVENTURE sections once `adv.index` exists.
  - On a row: [⏎] Change, [R] Reset row, [DEL] Clear the second input.
  - Last rows: a Preset cycle (keyboard Default · Arrows; pad Default · Southpaw, which swaps the sticks) and an armed "Reset all".
  - **Arrows** (left-handed mouse): move on the arrow keys, move 3 `/`, move 4 and use Enter, dodge and hop Right Shift, lock-on `.`, sprint `;`, walk `,`, ball `'`, swap 7-0, `-`, `=`, Mega `]`.
- **Capture.** Change turns the row white, with a mint PRESS A KEY or PRESS A BUTTON pennant and a 5 s `cue` ring. The next key, mouse button 0-4, wheel notch, pad button or trigger past 0.5 on the tab's device binds. Esc cancels; on a pad a 1 s hold of B cancels (a short press binds B). A clash in the context arms the row: "Also Dodge jump. Swap them?" [⏎] Swap. `binds` is written at once, and Try it shows the action firing. A tap/hold pair is two rows; a key left holding one half acts on press, except that a lone `@hold` still waits its `holdS`.
- **Reserved** (refused with "The browser uses this key."): Esc, F5, F11, F12, both Ctrl, Alt and Meta keys, ContextMenu, PrintScreen, pad Start and Guide.
- **Browser hygiene.**
  - Bound keys get `preventDefault` while the canvas has focus (Backspace, `/` and `'` start browser actions otherwise).
  - `blur` and `visibilitychange` release every key, latch and auto-run, because core.js never clears `KEYS` on blur.
- **Labels.** Key caps show the layout's own label from `navigator.keyboard.getLayoutMap()` (an AZERTY player sees Z Q S D on the WASD positions; fallback: the code's letter). `ZK` gains a generic `key:<code>` cap and PlayStation faces (cross, circle, square, triangle as paths); Auto picks them for a `054c` vendor id or DualSense / DUALSHOCK / Wireless Controller in `pad.id`.
- **HUD.** `_zaPcI` / `_zaPadI` (za-theme L1081) come from `act.glyphs()`. A move bound to a face button sits at that button's rhombus position (A bottom, B right, X left, Y top), else at its default spot. Capture records raw button indices, so remapping also repairs NON-STANDARD pads.

### 4.3 Hold or toggle

A toggled verb's virtual button stays down from one press to the next, so `battle.js` and the adventure see an ordinary hold. Latches clear on a swap, `B.choose`, pause, fight end and `focus.suppressHeld()`.

| Verb | Hold (default) | Toggle or tap |
|---|---|---|
| Move buttons | Held: charge (≤ 1.2 s) or re-fire at cooldown end | A press latches; the same key releases (a partial charge fires); another move key moves the latch; a full charge self-fires at `CHARGE_MAX` + 0.6 s, as held (L1563) |
| Lock-on | Today's toggle | Hold mode: locked while held |
| Swap wheel | Hold RB, point, release | Tap RB opens; stick points; A or RB confirms; B cancels (`side.wheel.sel = -1` first); closes after 3 s |
| Sprint · Walk | Hold Shift / B · a tap of C toggles walk | Tap toggles the sprint (ends as 06 §2) · walk while C is held, and the field wheel moves to a hold of I |
| Item wheel | Hold C / D-pad ↑ (0.2 s in a fight, 0.25 s in the field), point, release uses; a tap is quick use (C in the field: walk) | A tap opens it (15 E6's 2.5 s close) and the next tap uses the pick; quick use = double tap within 0.3 s. Where a tap of C walks (keyboard, field), the 0.25 s hold opens it and it stays open |
| Ball aim | Hold R / LT ≥ 0.2 s, release throws | A long press latches; R / LT throws; Esc, B or RMB cancels; a tap still quick-throws |
| Hold actions | E 1 s, cut 0.4 s, break 0.6 s, levers 1 s, pet 0.8 s, fly F 0.4 s | A tap starts the fill ring, which completes itself; movement or Back cancels; double tap = hold verb (18's pet). Glide: Space toggles it. Climb: each press hoists 1 m |
| Skip scenes | Hold Start, Esc or P 1 s | Press twice within 2 s |
| Riding rhythm (17 §4.2, 18 §6.7) | Timed: ±0.20 s window, ±0.07 s perfect | Easy: windows × 1.6. Steady: no meter, cruise 0.85 × base, no spurs (a perfect rider reaches 1.35 ×); answers 18 Q3 |

**Next-Pokémon timer.** Offline, `opts.chooseT` rewrites `B.choose.t` when `B.choose` appears. Online keeps 8 s.

### 4.4 Auto-run

- **Start.** V toggles it on the ground, bike, ride and surf. It injects forward intent (W held, camera-relative as in 06 §2) at the gait current at the press, so it combines with toggled sprint.
- **Steering.** Look turns the camera and so the heading; A / D or the stick's x add a sideways part. Back input (forward part < −0.3) cancels.
- **It ends on** V again; Use, target, send-out or ball; any overlay, dialogue or mode change; 0.5 s blocked (under 0.5 m/s while pushing); a wild Pokémon turning `alert` toward you within 15 m (08) or a trainer's sight; deep water without surf. Ledge hops still happen (06 §3.3).
- **HUD.** A mint AUTO-RUN pennant with the V cap in the TIP slot (16 §2.6, y 596).

## 5. Aim assist, lock-on and camera

Assist lives in `TPSCamera`. It changes only the aim the sim receives (`he.aimT`, `aimDir`, `aimPitch`, battle3d.ts L236-241); the sim's hit-boxes are untouched.

| Level | Friction (look × in the zone) | Hit-test margin m | Tracking |
|---|---|---|---|
| Light | 0.8 (mouse 0.9) | 2° | 0.25 (pad only) |
| Standard (pad default) | 0.65 (mouse 0.8) | 3.5° | 0.4 (pad only) |
| Strong (pad only) | 0.5 | 5° | 0.6 |

- **Zone.** The crosshair ray within `atan(r/d) + m` of the foe's body cylinder (`foe.radius`, `foe.height`), with the foe alive and not hidden (`ent.hidden ≤ 0`).
- **Friction** multiplies `L.dx + L.sx` in `update()`'s free-aim branch (camera.ts L64-65).
- **Hit-test margin.** `crosshairPoint()` and `crosshairPitch()` (L115-144) test the cylinder at `r + d·tan(m)`, capped at `2.5r + 0.6 m`. A hit inside the margin aims at the body axis at that height, so shots and laser pitch go to the foe while the crosshair stays where the camera points.
- **Tracking.** While look or move input is non-zero, yaw += the change in bearing to the foe × the factor. Never with no input, so a hands-off camera never drifts.
- **Off:** during `B.countdown`, the swap and item wheels, and ball aim. Balls have their own assist, §2's Ball throws row (10 C1).
- **Auto lock-on.** Fight start locks when `b.goT` first rises (adventure: at control, +0.6 s). Always also re-locks when the next foe comes out, replacing L53's unlock. The lock still drops while the foe is hidden.
- **Look** (`pollLook()`). Mouse: `dx · 0.0022 · sens`, negated by Invert X; `dy` inverted for Mouse or Both. Stick: dead zone `opts.deadzone` (the move stick uses it + 0.07, replacing core.js's 0.22 in the post-pass), response v² (Curved) or v (Linear), × 3.4 / 2.2 rad/s × `stickSens`, inverted for Controller or Both. 06's explore rig reads the same `Input.look`, so the world and fights feel identical.
- **Camera distance** sets TPS `zoom` 0.8 / 1 / 1.3 and the explore rig's default 5.6 / 7 / 9.1 m; the wheel range is unchanged. A pad's D-pad ↓ steps through the same three values (§4.1) without changing the option.

## 6. Text

- **Speed** (13 §3.4): Slow 30, Normal 50, Fast 90 characters/s, or Instant.
- **Auto-advance** waits max(1.2 s, 0.9 s + 0.035 s × characters); Slow multiplies that by 1.6. A press still advances, and choices are never answered for you.
- **Size** (`ZA.tScale` 1 / 1.2 / 1.4):

| Text | Standard | Large | Largest |
|---|---|---|---|
| Dialogue (13 §2.1) | `ZA.fBR(28)`, box y 584-720 | 34, box 556-720 | 39, box 528-720, lines on 590 and 648 |
| Captions, log, notices, TIP, description | as specified | × 1.2 | × 1.4; wraps after 2 lines |
| Floors in `ZA.fB` / `ZA.fBR`: must-read / secondary / minimum | 18 / 14 / 11u (VISUAL-PLAN §1.3) | 22 / 17 / 13u | 25 / 20 / 15u |
| HUD labels | `hudScale` | × min(tScale, 1.2) | same |

- **Layout.** Rows keep their 56u height and values go through `zaFit`; descriptions wrap to 2 lines; dialogue re-paginates (13 §3.5), so Largest adds boxes and never overflows; phones (`zaC()`) cap at Large.
- **Text backing.** Solid sets `card3D`, `hudSlab`, `strip` and the caption slab to alpha 0.96.
- **Narration.** `speechSynthesis` speaks the focused row (label, value, description) on each focus change in `drawMenu`, and in Menus and text each dialogue box as it opens (rate 1.0; 0.85 at Slow, 1.25 at Fast text speed). The next focus or box cancels it. No download is needed.

## 7. Colour

**The rule.** Nothing is shown by colour alone. Figures: Machado et al. (2009) simulation at full severity plus CIEDE2000, on the shipped token values. The 18 `TYPE_COLOR` hues give 14 pairs under ΔE 10 for protanopia, 16 for deuteranopia and 5 for tritanopia (Fire/Rock 2.1, Water/Flying 2.1, Poison/Ghost 3.3, Grass/Ground 3.5). No palette separates 18 hues for these players, so type is always carried by its glyph or name, and the colours stay canonical.

| Signal | Colour today | Added channel (always on) |
|---|---|---|
| Type | `TYPE_COLOR` | The glyph on every disc and rhombus and the name on chips (both exist); the editor's move bars (za-theme L1557) gain the glyph |
| HP | `hpG` / `hpY` / `hpR` | Length and numbers (exist), plus notches at 50 % and 20 % in `zaBar` |
| Status | `ZA_STATUS` dots (16 §2.5) | The `ZA_STATUS_ICON` glyph on a 14u disc |
| Effectiveness, crit | Float colours (battle.js L1266) | The words exist (L1268-1270); H's numbers add ▲▲ / ▼ / ✦ from the juice `hit` record |
| Hit marker | `Juice.COL` (L66) | Shape: 4 ticks; plus outer chevrons for super effective; 8 ticks for a crit; an X at 1.6× for a KO |
| Crosshair on target | `crossOn` | The four arcs close into a ring and the dot grows from 2.2u to 3.5u (battle3d.ts L427-429). Large crosshair: × 1.5 |
| Trainer sight cone (12 §2.1) | `foe` at 14 % on the ground | A 0.12 m rim in `#062039` at 45 % and chevrons every 2 m pointing out |
| Minimap wild pips (16 §2.2) | 6u `foe` dot | Aggressive ▲ 8u, territorial ■ 7u |
| Elder vs objective | `gold` vs `cue` diamond | The elder becomes `ph-crown-simple` at 14u |

**Colour assist, Red-green.** `zaApplyCvd()` swaps `ZA` tokens and reverts them from a frozen copy:
- `foe` / `foeA` `#dc5f6f` → `#e07b28`; `foeB` `#9b3047` → `#9a4a12`; `foeD` `#c3455a` → `#b8641c`; `crossOn` → `#e07b28`;
- `hpG` `#41cd74` → `#4fb3ff`; `hpY` `#e6c94b` → `#f5d547`; `hpR` `#ef5350` → `#c2401a`. `zaHp()`'s literal gradients (L668) become token-driven.

Every foe-coloured literal moves onto tokens first: the foe HP bar (L1215), the `ZA.pink` caret (L1216), the callout `#e8456b` (L1226), `Juice.COL`, the sight decal and the minimap pips.

| Pair: lowest ΔE over protan, deutan, tritan | Standard | Red-green |
|---|---|---|
| You vs foe | 25.9 | 43.4 |
| HP high vs low | 9.1 | 56.0 |
| HP high vs mid | 7.9 | 42.8 |
| HP mid vs low | 17.0 | 29.5 |
| Crosshair on target vs off | 20.8 | 34.8 |

- **Tritanopia.** Standard tokens already give you/foe 62.5, HP 72.2 / 46.4 / 26.7, crosshair 33.0; the pairs left (super effective vs crit 8.9, poison vs badly poisoned 7.4) have glyphs, so there is no third palette.
- **Sight cones.** Any warm hue on grass stays at ΔE ≤ 13.8 (orange 5.9 for protanopes): the rim and chevrons are the fix, not a colour.

## 8. Motion and flashes

`ZA.calm = motion === 'reduced' || (motion === 'auto' && media query)`, set at za-theme L50 and L57. `R3D.calm` mirrors it.

**Reduced motion** adds, on top of VISUAL-PLAN §1.7 and 04, 06, 10, 12, 13, 16 and 19:
- **Fights:** no FOV punch (`Juice.fovMul`, camera.ts L80's `c.punch`), no roll or pitch kicks, trauma × min(`shake`, 0.25), no speed lines.
- **World:** no speed FOV ramps (06 §6.2; 17's bike, ride and fly) and no heavy-landing dip.
- **Evolution** (09 §5): the 4 → 10 Hz silhouette swaps become one 0.6 s crossfade.

**Screen shake** (`shake` 0-1) scales `Juice.addTrauma` and the sim's `B.cam.shake` floor.

**Flash policy, every mode:**

| | Full | Reduced | Off |
|---|---|---|---|
| Full-screen flash (`View.flash.amount`) | × 1 | × 0.4 | 0 |
| Gap between flash onsets | ≥ 0.34 s (≤ 3 a second) | ≥ 1.0 s | — |
| Impact frame (`View.flash.impact`) | G1's single inversion | none | none |
| Lightning exposure (19) | ≤ 1 per 6 s | none | none |
| Evolution swaps | ≤ 3 a second at full brightness; faster swaps in the model's own shading | crossfade | crossfade |
| UI white flashes (primary press, HP drop) | yes | yes | no |

**The gate** (battle3d.ts L311-314): a rising `b.flashT` is an onset; an onset inside the gap stays muted for its life. The 3-a-second floor is not a setting, and it also stops the clash's 3.6 Hz pulse (game-feel F5) before G1 lands.

## 9. Captions and sound direction

- **Source.** `SfxDef` (20 §8.2) and battle cues gain `cc?: { key: string; cat: 'cue' | 'story' | 'amb'; pri: 1 | 2 | 3 }`, with text in `dialogue/<lang>/ui.json` `cc.*`. AdvAudio calls `CAPTIONS.push(cc, pos?)` (`src/game/captions.ts` **new**) for one heard at ≥ −40 dB at the listener. Important shows `cue` and `story`; All adds `amb`.

| Key | Text | Cat · priority | Source |
|---|---|---|---|
| `cc.cry.alert` | "{mon} cries out" | cue 3 | 08 alert, 20 §4.4 |
| `cc.rustle` | "Rustling in the grass" | cue 3 | P3's ≥ 0.6 s warning |
| `cc.spotted` | "{trainer} spotted you" | cue 3 | 12 §2.2 |
| `cc.siren`, `.hiss`, `.creak`, `.rumble`, `.hooves`, `.crack` | "Siren: a surge is coming" and similar | cue 2 | 05 hazard cues |
| `cc.elder` | "A deep roar" | cue 3 | 08 elders |
| `cc.sting.stakehold` | "♪ A tense sting" | story 2 | 04 S06 |
| `cc.music` | "♪ {track}" | story 1 | 20, zone changes |
| `cc.thunder`, `.bell`, `.foghorn`, `.follower` | "Thunder", "A bell rings", "{partner} chirps happily" | amb 1 | 19, 20 §4.5, 11 |

The slice ships 14 keys and v1 about 30.

- **Lane.** Centred on x 768, ≤ 760u wide, bottom at y 724 (y 548 while a dialogue box is up), ≤ 3 rows, newest at the bottom. `ZA.fBR(22u × tScale)` on a `strip` slab (r 4, 12u padding), led by a glyph (`ph-music-note` for story, else `ph-ear`) and a caret ◀ ▶ ▼ from the source's bearing (▼ is behind). Life 1.5 s + 0.05 s per character, ≤ 5 s; the same key merges and refreshes; a full lane drops the lowest priority.
- **Sound direction.** A `cue` caption with a source also draws an arc at r 200u round the screen centre: 40° wide, 6u white over `hudSlab`, with the caption glyph at its middle. It reuses `Juice.arc()`'s projection, generalised as `screenBearing(src, cam)`. At most 4, each for its sound's life. In fights, `Juice.arcs` already marks off-screen hits.
- **Vibration** doubles the cues: an alert (0.3, 0.1, 120 ms) and a hazard warning (0.2, 0, 80 ms, twice), scaled by `rumble`.

## 10. Audio

- **Seven meters** 0-10 on AU1's slider law, 30·log10(s/10) dB (0 mutes): Master; Music; Sound effects (with foley and world under it, 20 §6.1); Pokémon cries; Ambience (beds, emitters, one-shots); Voices (13's blips); Interface (`zaSfx`). They are stored ×0.1 in `vol`, so today's 0.45 and 0.7 keep their values.
- **Mono** (answers 20 Q10): a `GainNode { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' }` between master and destination, which up-mixes to both ears. Panning is lost, so the row's description suggests Sound direction.
- **Night range.** A `DynamicsCompressorNode` on master (threshold −24 dB, knee 12, ratio 4, attack 3 ms, release 0.25 s) with +6 dB make-up.
- **Missing buses.** A row whose bus doesn't exist yet stays hidden (PLAN UI-16's rule).

## 11. Difficulty

27 owns the levers and their numbers (27 DB1, §6); this section owns the CHALLENGE rows, their names and how they meet. P1 allows only level, team, items, CPU tier and place. Foe levels follow CAPS by badges held (03 §3.1) and no row moves them (27 DB1); Level cap's Strict only fights the player's own members at the cap (27 §6.2).

**Opponent skill** (`opt.tierShift`; 27 DB6, §6.1):
- **Name.** One name for one flag. 05 K10's "Keeper difficulty", 21 §2.4's row and the "Difficulty" row of 27 §6.5 and of 16 §11.3's Journey rules card are all this row, and it covers every adventure fight, not keepers only. 09 §2.2 already reads so.
- **Effect.** 27 §6.1's preset: −1, 0 or +1 tier on every CPU side the adventure starts, with the preset's bundle (pace anchor, bag uses, foe items and team size, the blackout `pct`). It reaches:
  - wild fights, on 27 §3's tiers by badges and temperament (27 DB5, which replaced 09's first by-level rule); Fierce leaves calm wild alone;
  - route and town trainers, Stakers, rivals, elders and story bosses;
  - keepers, the Elite Four and the Champion.

  Clamped to easy … champion; the scripted tutorial (04 S04) has no tier. Per journey, read by `tierFor()` at each fight's start (27 §3).
- **Example** (`AI_TIERS`, 05 §2.6): Silas at B4.3 plays hard on Standard until 29 G3's fit passes (27 DB12). Gentle makes him normal, so he reacts in 0.38 s instead of 0.22 s and dodges 30 % of the time instead of 60 %. At 0-1 badges most fights are already easy (27 §3). There Gentle moves the normal-tier ones to easy: the keeper Hob, the D01 Onix, wardens, Stakers, named elders and class +1 route trainers.

**Level cap and the Walker's Oath** are 27 §6.2 and §6.4; §2 only places their rows. Level cap changes at any time outside a fight. The oath row is read-only because `createJourney()` is `opt.oath`'s only writer, and its armed Abandon row is one-way.

**Lost fights** (`opt.retry`):
- **Card.** With Offer a retry, a lost trainer, boss, keeper, Elite or Champion fight holds 09 §6's whiteout at 1.2 s, as the avatar plays `sad`. A `zaInfoCard` (VISUAL-PLAN kit, no new tokens) offers TRY AGAIN (the primary bar, first focus) and Back to the Centre, which resumes 09 §6 at its fade.
- **Retry** restores the snapshot `FieldBattle.begin()` (02 §6.2) takes (party HP, status and held items, the bag, money) and repeats the fight with the same team (`teamFor` at the current badges), ground and weather, with no fine.
- **With 27's struggle offer** (27 DB11, §6.3):
  - **Counting.** Both read the same losses: `save.assist[id]` counts every loss to that fight, retried losses included, and a win clears it.
  - **On the card.** When Offer a retry is on, the offer appears on the retry card instead of in a box. When a loss brings the count to 2, the card's description becomes 27's line ("That one's had the better of you twice.") and its rows above Back to the Centre become 27's options:
    - "Try again, one tier gentler": TRY AGAIN with `tmp.gentle` for that fight only, or "Try again with 2 more bag uses" when the foe is already easy;
    - "Lift the level cap (Free)", listed under 27's condition (the cap is not Free and the lead's `pace()` is under 1). It writes `opt.levelCap = 'free'` and shows 27's second line in the description; the card stays open for TRY AGAIN or Back to the Centre, which is the way to go and train;
    - TRY AGAIN itself is 27's "No": the fight as it stands.
  - **Once.** The card is 27's one ask, so no box follows at the next start. The retried fight's tier is `tierFor()`'s: the base, then Opponent skill's shift, then the offer's −1, clamped (27 §3). Gentle plus the offer is two steps under Standard.
  - **Without retry.** With Back to the Centre, 27 §6.3's box asks at the next start of that fight, as 27 says.
- **League** (05 §3.1). On Gentle and Standard, TRY AGAIN re-enters the lost court from its door snapshot, with no heal and `lg.won` kept. On Fierce the card is not shown: the blackout resets the round.
- **Walker's Oath.** While the oath runs, the row is fixed at Back to the Centre ("The oath ends on a blackout."). A retry would undo 27 §6.4's retirements and the blackout that ends the oath.
- **Unchanged:** wild fights (no retry and no offer) and `mayLose` rival fights (the story goes on; 27 still counts the loss).

**Also in CHALLENGE:**
- **Slower gym hazards** (05 §1.2): speeds × 0.75 and warnings × 1.5. 05's hints stay on, and the Steward offers a hand across after 8 knocks on a segment instead of 15. The hand across is the course's counterpart to Offer a retry: always there, with no penalty, never on hard branches or 26 SQ01's par runs.
- **Day length** (19 T2): 24, 48 or 72 real minutes per game day. It changes the clock, never a fight.
- **Not rows:** the Ring Rule (dead, 27 §7) and Bench EXP (on for every journey, §2).

Assists, toggles, Steady riding and the timer never change a fight's rules.

## 12. Changes to existing code and earlier sections

| File | Change |
|---|---|
| `src/game/binds.ts`, `binds-default.ts` **new** | §4: registry, `INPUT.poll` post-pass, `act` API, capture, presets, layout labels, latches, the LT + RT chord, tap/hold pairs (`@tap` / `@hold` at `holdS`) and Walk: Hold's C → I swap, `preventDefault`, blur release; `window.BINDS` for za-theme |
| `src/game/captions.ts` **new** | §9: queue, merge, priority, bearings |
| `src/game/input.ts` | §5's look options in `pollLook()`; lock-on from `act.hit('lock')` / `act.down` (Hold) instead of L45, L48, L64; `LOOK.setSens` mouse-only |
| `src/battle/camera.ts` | §5: friction, inflated hit-test, tracking, Hold-mode lock, re-lock for Always (L53) |
| `src/battle/battle3d.ts` | L231: Hold mode, auto lock-on. L311-314: §8's factor and gate (`impact` 0 unless Full). L427-429: on-target ring, Large crosshair. The working tree's uncommitted pad zoom (L238): `camera.zoomHeld` takes `Input.padZoom` only while `!B.adv`; adventure fights step `camera.zoom` through 0.8 / 1 / 1.3 on `act.hit('zoom')` (§4.1) |
| `src/adventure/camera/director.ts` (06) | §4.1: `act.hit('zoom')` (D-pad ↓) steps the explore rig through Camera distance's three values, clamped by the zone profile |
| `src/adventure/ui/extras.ts`, `items/fight.ts` (15 §7) | §4.1's field wheel: the overlay also opens in `overworld`, with no 0.2× slow motion and 15 §2.6's targets; the pad's quick use works there too |
| `src/adventure/battle/field.ts` (09), `ui/menus/retry.ts` **new** | §11's retry card: holds 09 §6 at 1.2 s; TRY AGAIN restores `begin()`'s snapshot; at a count of 2 it carries 27 §6.3's offer (`tmp.gentle`, or `opt.levelCap = 'free'`), so `begin()` asks no box after it. Not shown while the oath runs or on Fierce in the League |
| `src/battle/juice.ts` | Trauma × `shake`; kicks and `fovKick` off under calm; `COL` from `ZA` tokens; rumble × `rumble`; `arc()` generalised to `screenBearing()` |
| `public/ui/za-theme.js` | `OPTS` defaults, `ZA_OPTS_SPEC`, `opts` event; `ZA.calm` override; `zaApplyCvd()` and §7's tokens and cues; text floors, `ZA.tScale`; `zaSettingsRows()` (Ball throws listed only inside the adventure), the remap UI, `BINDS` glyphs, `ZK` additions; `zaCaptions`; narration in `drawMenu` |
| `src/r3d.ts` · `src/main.ts` · `src/game/globals.d.ts` | `R3D.calm` · `import './game/binds'` and `'./game/captions'` before `window.BOOT!()` · declare `OPTS`, `zaSetOpt`, `BINDS`, `CAPTIONS` |
| `public/ui/{core,ui,online,render,touch}.js`, `public/sim/battle.js` | None |

**Earlier sections:**
- **05 K10 and Q3, 21 §2.4, 27 §6.5, 16 §11.3:** "Keeper difficulty" and "Difficulty" become Opponent skill: one row for `opt.tierShift`, over every adventure CPU side (27 DB6; answers 05 Q3). 09 §2.2 and B12 already read so.
- **27 §6.3, §6.5:** its CHALLENGE rows are §2's. Slower gym hazards stays in CHALLENGE, stored in the browser with a "This browser" footer, instead of moving to PLAY. A loss that ends in TRY AGAIN counts in `save.assist`, and with Offer a retry on, the struggle offer's options are rows on the retry card, which is its one ask (§11).
- **27 §7, 11 P5 and Q1:** the Ring Rule has no row (`opt.ringRule` is dead); Bench EXP has none while 11 P4 pays the bench on every journey.
- **05 §1.2, §3.1:** the hand across sits beside Lost fights, and the League retry follows §3.1 (§11), as 05's change table asks.
- **06 §2, 09 §3.4, 15 §2.1:** the ball is R / LT (10); 06's RMB and 15's G and D-pad ↓ are dropped; walk stays on a tap of C; auto-run is V.
- **06 §2, 15 E6, §2.2, §2.6, 16 §12:** the item wheel also opens in the field (§4.1), as 15's first draft had it, beside Bag → Use. Pad zoom is D-pad ↓ in three steps, and the pad's field Bag is Y. This answers 15 Q10 and Q11.
- **10 C1, §2:** Assisted throws is CONTROLS' Ball throws row (`opts.ballThrow`).
- **13 §3.6:** `adv.text.large` becomes `opts.textSize`; `auto` gains `'slow'`; Largest gets a layout.
- **16 §1, §11, §15:** `adv.opt` becomes `adv.prefs`, `adv.text` and `opts`, in §2's sections. PLAY's row reads Sprint and stores `adv.prefs.walk`, as 16 asked; the comfort check leaves Opponent skill to the Journey rules card; the screen map gains `retry`; minimap pips and the elder marker take §7's shapes.
- **12 §2.1:** the sight decal gets a rim and chevrons, coloured from `ZA.foe`.
- **17, 18:** Riding rhythm (answers 18 Q3). **19 §8:** Day length in CHALLENGE, the weather rows in PLAY, Ambience in AUDIO. **20 Q10:** Mono audio ships. **21 §2.4:** `AdvPrefsV2` (`.sneak` becomes `.walk`), the flag `opt.retry` and the row name Opponent skill.

## 13. Edge cases

- **Settings mid-fight.** A change made from the battle pause applies on resume; a latch or lock in progress is released, never flipped. A pad that disconnects with a latch down releases it, and auto-run stops.
- **Unbound actions** read "Not set" and the card warns. Pause and menu navigation are fixed, so the menus are always reachable. Changing a preset keeps the overrides; Reset all clears them.
- **Steady riding.** It must not block a ride gap (17: ≤ 5 m at ≥ 9 m/s). A Steady jump at a marked gap launches at 9 m/s or more, so no gate depends on timing.
- **Tap mode.** G06's three damper wheels take three taps within the 40 s limit. Ball aim and the item wheel are exclusive: opening one releases the other's latch.
- **Tap/hold pairs.** A tap acts on release, so the field's walk toggle and the pad's quick use wait up to 0.25 s; a hold acts at its threshold, before release. A key held across a mode change reads false (02 `focus.suppressHeld()`), so a C held into a fight opens no wheel.
- **Live token swaps.** Colour assist swaps tokens on the next frame; `zaGrad` cache keys include the token values.
- **Another device.** A `.sav` brings the flags (Opponent skill, Level cap, Lost fights, the oath, Day length) but no comfort options, Slower gym hazards included; the comfort check shows there once.
- **Oath and retry.** While the oath runs, Lost fights reads Back to the Centre and is disabled. When the oath ends or is abandoned, the stored `opt.retry` applies again.
- **Online.** Duels (the Online mode and 22's link duels) ignore Opponent skill and retry and keep the 8 s Next-Pokémon timer and 22's level rules (27 §6.5). In Walk together each player's fights run in their own world, so their own CHALLENGE rows apply, and a host-owned wild group follows the preset of the member it was spawned for (27 §6.5). Aim assist, toggles and remaps apply for both players.

## Assumptions

1. K2 lands `window.OPTS`, `zaSetOpt` and the `INPUT.poll` hook chain; until then `binds.ts` wraps `INPUT.poll` and za-theme creates `OPTS`.
2. M.P3's Settings and Controls screens (row kinds, `zaSetCard`, `ZA_CTL`) land first; until then rows draw as today's `drawMenu` cycle rows.
3. AU1's buses exist for the 7 meters; a missing bus hides its row.
4. Chrome and Edge on GitHub Pages (a secure origin) provide `navigator.keyboard.getLayoutMap()` and `speechSynthesis` voices; without them labels come from codes and Narration hides.
5. Machado et al. (2009) at severity 1.0 is a fair proxy for dichromats, and ΔE2000 ≥ 20 reads as different at a glance.
6. G1's flash policy lands; §8's gate works with or without it.
7. 21's split holds: outcome rules in save flags, comfort in `STORE`.
8. 15 restores its field wheel (the first draft's §2.6: no slow motion, suggested targets) on §4.1's field row, and keeps Bag → Use as the second route.
9. 27 keeps the levers it owns: the preset bundle, Level cap, the oath and the struggle offer. A change there changes a row's description here, not its place or name.

## Open questions

1. **Online assist:** available to both players (as here), capped at Light, or off in PvP?
2. **Retry:** is Offer a retry acceptable under P1 and P5?
3. *Closed.* **Opponent skill** covers every adventure fight under that one name (27 DB6, 09 §2.2, §11).
4. **Text speed default:** 50 characters/s, or 90 on PC (14 Q4)?
5. **Readable font:** add Atkinson Hyperlegible (OFL)? It needs a font file download.
6. **Colour assist:** also move "you" to blue `#3d8be6` (lowest you-vs-foe ΔE 43.4 → 53)?
7. **Captions default:** Off (as here), or Important?
8. **Mouse side buttons:** default bindings, or bindable only?
9. **Narration:** v1, or later?
10. **Pad Bag in the field:** Y (as here, and as 15 §2.6 asks), or a 0.4 s hold of View with its tap kept for the map?
11. **Bench EXP:** on for every journey with no row (as here, 11 P4), or 11 Q1's toggle in CHALLENGE?
