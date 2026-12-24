# Premium game UI: what VISUAL-PLAN does not specify yet

Written 2026-12-24 against `0c8b6836` plus that day's working tree. Lanes UI (K1.0) and 3D (S2.P0) were editing at the time, so this doc names functions, not line numbers. Function and package names follow `docs/ui/VISUAL-PLAN.md` §3.2.

**Scope.** VISUAL-PLAN fixes the look: tokens, shapes, selection, chrome, entrance durations, sound kinds and the packages. This doc adds only what it lacks:
- the invisible layer that makes a UI feel expensive: time, input, audio latency, crispness;
- motion *behaviours* the plan's duration tables do not cover: interruption, pressed states, stagger order, continuity between screens, wheel lists;
- sound pairing, HUD readability you can measure, and pad focus details.

Nothing here adds a colour, radius, face, glow or new visual style. Every item names its package (VISUAL-PLAN §3.2), the functions to add or change, why, and how to verify it. House rules are unchanged: no edits to generated files, `TUNE.DMG_SCALE` untouched, no downloads.

---

## 0. Verdict

In Smash Ultimate, Street Fighter 6, Persona 5 and Legends: Z-A, what players call "polish" breaks down into five properties. VISUAL-PLAN specifies the two you can see in a screenshot. The other three are missing:

| Property | What it means here | Covered by the plan? |
|---|---|---|
| **Look** | Tokens, shapes, one selection state, one chrome | Yes (§1-§2) |
| **Choreography** | Entrances, exits, followers, shutter, marquee | Yes (§1.7, §2.5, screen docs) |
| **Instant** | Press, sound and focus change land in the same frame; no animation makes the player wait; hitches pause motion instead of skipping it | **No** (A1-A4, B1) |
| **Continuous** | The latest input wins (nothing queues); elements hand over between screens; lists scroll like Z-A's | **Partly** (D1-D5) |
| **Crisp and measured** | Edges at rest sit on device pixels; HUD contrast is a number per arena; attention follows importance | **No** (C1-C2, E1-E3) |

Why "instant" comes first: Pokémon's own 2026 release was faulted for exactly this. Reviews of Pokémon Champions call its menus "clunky and slow to navigate", note input lag, and compare them to the 3DS era. A Scarlet/Violet review made the same complaint about its main menu. Z-A runs at 60 fps on Switch 2, and its UI is restrained. The premium layer for this game is mostly invisible.

**Ranked additions** (impact over effort; package in brackets)

| # | Item | Impact | Effort | Pkg |
|---|---|---|---|---|
| 1 | A1 One hitch-tolerant UI clock (`ZA.now`), with slow-mo and a fake clock for captures | H | S | K1 + K2 |
| 2 | A2 The first input finishes any entrance within 80 ms | H | S | K1 (+E, H) |
| 3 | B1 UI sounds on Web Audio buffers: low latency, overlapping, scheduled, varied | H | S | K2 |
| 4 | A3 Navigation feel: accelerating repeat, stick hysteresis, wrap only on a fresh press, end bump | H | S | K2 + K1 |
| 5 | C1 Crisp at rest: snap static geometry to device pixels (DPR 1.25 on the user's setup) | H | S | K1 (+H, P, E) |
| 6 | A4 Mouse and pad arbitration; no OS pointer under the pad; no web hand cursor | M-H | S | K2 |
| 7 | D1 Interruptible motion: the latest input wins | M-H | S | K1 |
| 8 | D2 Pressed states (rubric P3): key caps and pad discs answer the physical press | M | S | K1 |
| 9 | B4 Music crossfades, a fade under the shutter, a low-pass muffle under pause | M-H | S | K2 (+E, P) |
| 10 | D5 za_tm wheel lists for long lists (measured slant, falloff, expanded row) | M-H | M | K1 + B (+F, M) |
| 11 | E1 + E2 HUD contrast measured per arena; seat strength per arena and during flashes | M | M | H + S2 (+X) |
| 12 | E3 HUD attention ladder: motion follows importance; big moments suppress small ones | M | S | H (+P, E) |
| 13 | B3 Sound on the impact frame; pitch ladders for short staggers | M | S | K2 (+P, E, H) |
| 14 | D3 Diagonal-wave stagger with a 240 ms budget | M | S | K1 (+M, P, H, B) |
| 15 | D4 The next screen's header travels from the item you chose | M | S-M | K1 + F (+M, E) |
| 16 | C2 Re-bake cached text strips when fonts finish loading | M | S | K1 |
| 17 | B2 A distinct sound contour per action class (rubric A1), after an A/B audition | M | S | K2 |
| 18 | B5 Optional pad haptics for UI | L | S | K2 |

---

## 1. Evidence

### 1.1 New measurements from `za_tm.jpg`

`za_tm.jpg` (640×360, ×2.4 to the 1536 frame) is the only scrolling list in the refs. Luminance profiles of rows, edges and text show four things the plan does not use yet. Method: per-row column profiles for the edges, and the 99th-percentile text luminance minus the 30th-percentile ground for contrast. The scripts were throwaway scratch files.

| Feature | Measured | In the 1536 frame |
|---|---|---|
| **Slanted axis** | Row left edges and the thin rail left of the rows move right by 0.19-0.20 px per px down. Text stays upright | ≈ 11°; ≈ 20u right per row at the ref's 101u pitch |
| **Fade with distance from the selection** | Name-text contrast at ±1 row: 79-98 L. At ±2: 45-76. At ±3: 8-41. At ±4: about 7. Symmetric about the selected row, so this is not an entrance in progress | ±1 100%, ±2 ≈ 70%, ±3 ≈ 30%, ±4 ≈ 8% |
| **The selected row opens a gap** | Pitch is 42 px. Around the selection it is 56 and 54 px. The slab is 48 px tall. The ▲▼ cues sit in the extra gap | Slab ≈ 1.14 pitch tall; neighbours pushed ≈ 0.3 pitch on each side |
| **The selected row leaves the column** | The slab's left edge is ≈ 35 px left of the row axis at its height. Its icon square is larger than the others | ≈ 0.8 pitch (≈ 80u at the ref's pitch) toward the chevron |

Caveat: this is one frame from a video (a subtitle is burnt in). The fade is symmetric about the selection and the rail shares the rows' slant, so both are layout, not an entrance caught mid-way. Still, check them against footage before D5 is built.

`za_battles.jpg` confirms details the plan already has: the cyan chevron on the move in use, the cooldown fill rising inside the rhombus, the HP numbers straddling the bar's foot. Nothing to add.

### 1.2 What the genre leaders teach

| Source | Technique | Lesson for PokeArena | Used here |
|---|---|---|---|
| Pokémon Champions (2026) reviews | Menus faulted as slow and clunky, with input lag. The battle UI was praised as minimal | Latency is the first thing players notice in a Pokémon menu. Restraint in battle is right | A1-A3, B1 |
| Scarlet/Violet reviews | Main-menu input lag called out | Same | A1-A3 |
| Z-A previews (finalboss.io) | HUD readability suffers at handheld distances; they suggest thicker outlines and scalable text | Measure contrast instead of judging by eye (HUD size is already flow-audit R7) | E1-E2 |
| Persona 5 / Strikers (Kotaku; CEDEC 2017 coverage) | Screens flow into one another instead of hard-cutting. One signature accent. Lines guide the eye. Every menu is its own program | Continuity between screens. The plan already keeps one accent per job | D4 |
| Street Fighter 6 (Rolling Stone interview) | The UI language comes from the game's world (graffiti, "street") | Ours comes from Z-A's Lumiose. Do not import SF6's paint wipes | §F |
| Astral Chain (PlatinumGames blog) | Every UI element animates its appearance, its disappearance and its response to input. End states must read at once | Pressed states and exits matter as much as entrances | D2, A2 |
| League of Legends clarity posts (Riot) | The attention an element grabs must match its importance. Readability beats theme | An explicit attention ladder for HUD events | E3 |
| ZZZ / Honkai: Star Rail | Award-winning UI craft (ZZZ won a CEDEC 2025 Visual Arts award). Reviews are split on how fast you can read ZZZ's dense menus. There are few public breakdowns of either game's motion | Density costs scan speed. Their CRT noise, thin sci-fi linework and glow are outside Z-A | §F |
| web.dev, "Developing game audio with the Web Audio API" | The `<audio>` tag has no fine-grained timing. Buffer sources scheduled on `currentTime` play many precise overlapping sounds. Vary `playbackRate` | Move UI sounds off `<audio>` | B1, B3 |
| MDN, "Optimizing canvas" | Non-integer coordinates force anti-aliasing. Pre-render static parts. Avoid `shadowBlur` | Snap at rest; bake strips | C1, C2 |
| Josh Sutphin, "Doing thumbstick dead zones right" | Scaled radial dead zone, 0.1-0.25 | Stick navigation thresholds | A3 |

### 1.3 Facts in today's code that drive the items

- **Clocks.** `frame()` (core.js) clamps the sim's dt to 50 ms. The theme's 20 `performance.now()` clocks, and every sketch in the plan, use wall time. After a 300 ms stall the sim has advanced 50 ms and the UI 300 ms.
- **Input.** `INPUT.poll` (core.js) behaves as follows:
  - Menu repeat waits 350 ms, then repeats at a flat 80 ms.
  - The stick engages at ±0.6 with no hysteresis. Up and down are tested before left and right.
  - `usingPad` turns off on keydown and mousedown only, never on mouse movement.
  - `runMenu` (ui.js) wraps even on held repeats.
- **Mouse.** `resolveHot` ignores the mouse while `usingPad` is set. Over every clickable it sets `cursor: pointer`, the web's hand cursor.
- **Sound.** `AUDIO.play` creates an `<audio>` element per voice, at most 6 per file; further plays are dropped silently. It seeks to 0 and has no scheduling. The UI blip is an MP3 (`assets/sfx-move/_uiBlip.mp3`, 2.4 KB), so it starts with the encoder's leading silence. VISUAL-PLAN §1.8 routes `zaSfx` through this path.
- **Music.** `AUDIO.playMusic` pauses the old track and starts the new one at full volume, a hard cut:
  - Menu ↔ Teams switches between `pmdo-base-town` and `pmdo-shop`;
  - Loading → `BattleScene.enter` switches from the menu track to the trainer track.
- **Pixels.** `resize()` gives DPR 1.25 at the user's 1536×864 CSS. A 2u hairline is therefore 2.5 device px, and y 754 lands on 942.5 device px.

---

## 2. Already specified: do not re-spec

These were checked against VISUAL-PLAN, the six screen docs and `docs/improve/*`. Build them as written.
- Easings, durations, followers, cursor pop, travel and bob, value-cycle swap, arm shake, delete collapse, primary press flash, tab underline, shutter, marquee drift, wordmark and banner sheen. These are VISUAL-PLAN §1.7 and §2.5, plus front, builder, menus and endcaps.
- **Count-ups are banned** (§1.7). Changed values fade in with a 6u rise; Results pennants wipe in (endcaps). This doc keeps the ban.
- Exits lock input (`if (st.leave) return;`, `zaSwallowMenu`). Focus is restored on Back. The input gates after a fight are flow-audit R1.
- UI sound kinds, rates, the `uiBlip` mapping and hover spacing (§1.8).
- Battle feel belongs to game-feel:
  - hitstop, input buffer, impact frames, trauma shake (§4.1-4.6);
  - rumble profiles and the `rumble()` helper (§4.15);
  - the low-HP vignette, heartbeat and music low-pass (§4.14);
  - the music routing chain, hit-pitch jitter and ducking (§4.18);
  - the victory sting (§4.8).
- HUD: centre exclusivity, at most 2 numbers per anchor, number merging as a re-pop, readability seats, card shake and pings (visual-hud §2.5, §4c). HUD size is flow-audit R7.
- `ZA.calm` (prefers-reduced-motion) everywhere.

---

## 3. Additions

### A. Time and input: the foundation

#### A1. One UI clock that pauses through hitches (K1 + K2) · H / S

**Screens:** all (menus, overlays, intro, HUD, results).

**Problem.** A WebGPU pipeline compile or a model upload on a slow PC stalls a frame for 100-500 ms. Because every theme clock reads `performance.now()`, an entrance jumps from 10% to done, and HUD banners and pings run ahead of the sim (which advanced at most 50 ms). The capture harness also has no fake clock (VISUAL-PLAN §7; endcaps §7 asks for one).

**Spec**
- `ZA.now()` returns ms that advance by `min(real gap, 50 ms)` per frame, the same clamp `frame()` gives the sim. It ticks exactly once per frame, at the top of `INPUT.poll`.
- `zaDt()` (K1.1) returns that same clamped frame dt.
- Dev only: `?uislow=N` divides UI time by N (review choreography in slow motion). `ZA.frozen = true` plus `ZA.step(ms)` lets the harness step UI time with its frames.
- Wall time stays only for network timeouts, the `zaBusy` CSS spinner and Web Audio scheduling (`ac.currentTime`).
- **Amends VISUAL-PLAN §1.7.** "Every clock reads `performance.now()`" becomes "every UI clock reads `ZA.now()`". The intent is unchanged: time-based, no per-frame lerp constants. K1.0's new STYLE SPEC comment at the top of `za-theme.js` repeats the old rule in its `units` line, so that line changes too. Land it in K1.0, before the packages add many new call sites (the screen docs' sketches all use `performance.now()`).

```js
// K1 KIT: one UI clock (ms). Real time, but never more than 50 ms per frame, like the sim's dt (core.js frame()).
ZA.slow = +new URLSearchParams(location.search).get('uislow') || 1;
ZA._t = 0; ZA._w = performance.now(); ZA._dt = 1 / 60; ZA.frozen = false;
ZA.tick = () => { const w = performance.now(), g = Math.min(50, Math.max(0, w - ZA._w)); ZA._w = w;
  if (!ZA.frozen) { ZA._t += g / ZA.slow; ZA._dt = g / 1000 / ZA.slow; } };
ZA.now = () => ZA._t;
ZA.step = ms => { ZA._t += ms; ZA._dt = ms / 1000; };          // harness: ZA.frozen = true; ZA.step(1000 / 60) per stepped frame
// K2 SEAMS: tick once per frame, before anything reads input or draws
{ const p0 = INPUT.poll; INPUT.poll = function (dt) { ZA.tick(); return p0.call(this, dt); }; }
```

**Owner.** K1 owns `ZA.now`, `ZA.tick`, `ZA.step` and `ZA.slow`, and makes `zaVisit`, `zaExit`, `zaMenuGo` and `zaDt` read the clock. K2 owns the `INPUT.poll` hook in SEAMS. Every package writes `ZA.now()` wherever its screen doc says `performance.now()`.

**Verify**
- A dev hook `?uihitch=300` busy-waits 300 ms every 90th frame. Frame-step Menu → Setup: every entrance phase appears in order, with no frame where rows jump from below 20% to 100%.
- In a fight with the hitch on, a banner's on-screen life tracks `B.time` within one frame.
- With `?uislow=4`, Setup's cursor arrives after ≈ 2.2 s (4 × ≈ 550 ms) and the sounds fire at the slowed visual times.

#### A2. No animation makes the player wait (K1, + E and H) · H / S

**Screens:** every screen with an entrance (`zaVisit` users), the pause, choose-next.

**Problem.** §1.7 brings the cursor in at +360-380 ms with a 180 ms pop, so focus is fully visible only ≈ 550 ms after arrival. A pad user who presses Down at +150 ms moves focus on a half-built screen with no cursor. Both Pokémon releases above lost reviewers right here.

**Spec**
- The first nav, confirm, back, click or wheel during an entrance compresses what is left of it into 80 ms. Every tween's progress becomes `max(own, k)`, where `k` ramps 0 → 1 over 80 ms from that input.
- The input still acts in the same frame: focus moves, confirm fires.
- Hover is not an input here. A resting or sweeping mouse never shortens the show.
- Untouched entrances play exactly as specified.
- Budgets this doc holds the build to:

| Moment | Budget | Today | Plan as written | Fixed by |
|---|---|---|---|---|
| Press → visible change | Same frame | Yes | Yes | n/a |
| Press → sound onset | ≤ 20 ms plus device output latency | `<audio>` seek and the MP3 head | Same path | B1 |
| Confirm → next screen's first frame | ≤ 220 ms (rows), ≤ 320 ms (primary bars) | Cut | ≈ 200 / ≈ 310 ms | Meets it |
| First input on a new screen → focus visible | ≤ 80 ms | No entrance | Up to ≈ 550 ms | A2 |
| Hold → first repeat | 300 ms | 350 ms | Core | A3 |
| Repeat rate | 11/s, rising to 20/s after ≈ 1 s | 12.5/s flat | Core | A3 |
| A 300 ms stall | Pauses motion | Skips it | Skips it | A1 |

```js
// K2 SEAMS, in the INPUT.poll hook after p0: stamp the last real input (keys, pad)
if (INPUT.menu || INPUT.hit('OK') || INPUT.hit('A') || INPUT.hit('BACKK') || INPUT.hit('TABL') || INPUT.hit('TABR') || INPUT.hit('DEL')) ZA.lastIn = ZA.now();
cv.addEventListener('mousedown', () => { ZA.lastIn = ZA.now(); }); cv.addEventListener('wheel', () => { ZA.lastIn = ZA.now(); }, { passive: true });
// K1 zaVisit, after T is known: an input during the entrance finishes it in 80 ms
if (!st._hurry && ZA.lastIn > st._born && T < 0.6) st._hurry = ZA.lastIn;
const k = st._hurry ? ZA.c01((now - st._hurry) / 80) : 0;
// E(d, dur) returns Math.max(k, <the §2.5 curve>)
```

**Owner.** K1 owns `zaVisit` and exposes the same floor as `zaHurry(st)`. E's `zaPause` and H's `zaChooseNext` use it on their own entrance clocks. K2 owns `ZA.lastIn`.

**Verify.** Frame log: on a forward entry into Setup, press Down at +120 ms. The cursor is fully visible by +200 ms, on the new row. A capture diff of an untouched entrance is zero.

#### A3. Navigation feel (K2 + K1, + B and M) · H / S

**Screens:** every list or grid driven by `INPUT.menu`: `runMenu` users, `uiNav` screens, pickers, the Profile grid, Controls, choose-next.

**Problem** (core.js `INPUT.poll`, ui.js `runMenu`):
- the repeat is slow to start and never speeds up, so the 971-species picker is a chore;
- a stick resting near 0.6 chatters into repeated fresh presses;
- diagonals always resolve to up or down;
- holding Down on Settings flies back to the top.

**Spec**
- **Repeat.** Delay 300 ms. Then repeats 90 ms apart up to the 4th, 65 ms apart up to the 10th (≈ 1 s in), then 50 ms. The same for keys, d-pad and stick.
- **Stick.**
  - A scaled radial dead zone of 0.25.
  - A direction engages at 0.55 and releases at 0.35.
  - To engage, the main axis must be at least 1.3× the other.
  - Once engaged, the direction holds until release, so a diagonal cannot flicker between up and right.
- **Flags.** `INPUT.menuFresh` is set on the first step and `INPUT.menuRep` on repeats.
- **Wrap only on a fresh press.** A held repeat that reaches an end stops there with one bump, once per hold:
  - the slab and cursor nudge 4u toward the edge and back (120 ms, sine);
  - `zaSfx('move')` plays at rate 0.8, vol 0.2.

  A new press wraps.
- **Page jumps** in lists longer than two screens (species, moves, items, Credits):
  - TABL / TABR page by the visible row count on screens without tabs;
  - LT / RT and Home / End on tabbed screens;
  - the slab cuts (D1) and `cycle` plays.

```js
// K2 SEAMS, in the INPUT.poll hook after p0 (replaces core's INPUT.menu; NAV = { dir: '', t: 0, n: 0 })
const b = this.cur, sx = this.usingPad ? this.mx : 0, sy = this.usingPad ? this.my : 0;
let want = b.UP ? 'up' : b.DOWN ? 'down' : b.LEFT ? 'left' : b.RIGHT ? 'right' : '';                  // d-pad, arrows, WASD
if (!want) { const ax = Math.abs(sx), ay = Math.abs(sy), vert = NAV.dir === 'up' || NAV.dir === 'down';
  const keep = NAV.dir && (vert ? ay > 0.35 && (sy < 0) === (NAV.dir === 'up') : ax > 0.35 && (sx < 0) === (NAV.dir === 'left'));
  want = keep ? NAV.dir : ay > 0.55 && ay >= 1.3 * ax ? (sy < 0 ? 'up' : 'down') : ax > 0.55 && ax >= 1.3 * ay ? (sx < 0 ? 'left' : 'right') : ''; }
this.menu = ''; this.menuRep = this.menuFresh = false;
if (want !== NAV.dir) { NAV.dir = want; NAV.n = 0; NAV.t = 0.30; if (want) { this.menu = want; this.menuFresh = true; } }
else if (want && (NAV.t -= ZA._dt) <= 0) { NAV.n++; NAV.t = NAV.n < 4 ? 0.09 : NAV.n < 10 ? 0.065 : 0.05; this.menu = want; this.menuRep = true; }
```

**Owner**
- K2: the `NAV` state and flags in SEAMS.
- K1:
  - a `runMenu` override in KIT (wrap only when `menuFresh`, otherwise `zaBump(st, d)`);
  - the bump offset in `zaRow` and `zaCursor`.
- B: page jumps in `SpeciesPicker`, `SearchList`, `MovePicker` and `ItemPicker`.
- M: `uiNav` callers apply the same wrap rule.

**Verify**
- A log of `INPUT.menu` while holding Down for 1.5 s shows steps at 0, 300, 390, 480, 570, 635, 700, 765, 830, 895 and 960 ms, then every 50 ms.
- The stick held at 0.5 gives no step; at 0.6, one step and then repeats. A 45° diagonal gives none.
- Settings: holding Down stops on the last row with one bump; pressing Down again wraps.

#### A4. Mouse and pad arbitration, and the pointer (K2) · M-H / S

**Screens:** all menus and overlays. Not the live fight.

**Problem**
- After you use a pad, moving the mouse leaves pad glyphs up and hover dead until you click.
- While the pad drives, the OS arrow still sits on screen.
- Every clickable shows the hand cursor, a web-page tell in a console-styled UI.

**Spec**
- **Switching to the mouse.** At least 8 CSS px of mouse travel within 150 ms sets `INPUT.usingPad = false`, so the glyphs swap that frame (rubric P1). Conditions:
  - the pointer is not locked;
  - no live fight is running: not (`SCENE.battle && !B.paused && !B.over`).

  A 2-3 px desk bump does not switch.
- **Pad driving.** While `usingPad` is set, `cv.style.cursor = 'none'` and hover never moves focus.
- **No hand cursor.** Clickables keep the arrow (`'default'`), because the hover slab is the affordance. An optional themed arrow can be a CSS cursor image: it is a hardware cursor, so it adds no latency. Never draw a cursor on the canvas.
- **Order.** Land bug-audit B13 (phantom pads) first, or a resting HOTAS axis will ping-pong the device.

```js
// K2 SEAMS
{ let acc = 0, t0 = 0;
  cv.addEventListener('mousemove', e => {
    if (!INPUT.usingPad || document.pointerLockElement || (SCENE && SCENE.battle && B && !B.paused && !B.over)) return;
    const n = performance.now(); if (n - t0 > 150) acc = 0; t0 = n; acc += Math.hypot(e.movementX, e.movementY);
    if (acc >= 8) { INPUT.usingPad = false; acc = 0; } }); }
// in K2's resolveHot override: if (INPUT.usingPad) { cv.style.cursor = 'none'; return; }   and 'default' where core sets 'pointer'
```

**Owner.** K2, in SEAMS: the `resolveHot` override (already planned in §1.8) and the `mousemove` listener.

**Verify**
- With the pad driving the main menu, the OS cursor is hidden.
- A 3 px nudge changes nothing. A 10 px move brings back KB/M glyphs and the arrow in that frame.
- No hand cursor anywhere.
- In a fight, moving the mouse while using a pad does not switch devices.

### B. Sound

#### B1. UI sounds on Web Audio buffers (K2) · H / S

**Screens:** all; every `zaSfx` kind and the `uiBlip` override.

**Problem.** See §1.3. Hover ticks start late and can be dropped, and the 60 ms confirm pair is timed by `setTimeout`. That is audible.

**Spec**
- **Decode once.** Decode `MOVE_SFX.generic.uiBlip` once into an `AudioBuffer` and skip its leading silence: start at the first sample above −48 dBFS.
- **Graph.** Each play is an `AudioBufferSourceNode` → gain → a UI bus → the destination.
  - Share core's `AUDIO.ac` (create it with `latencyHint: 'interactive'` if absent).
  - Gain is `vol × AUDIO.vol.sfx`, read at play time.
- **Schedule on `ac.currentTime`.** The confirm pair is `start(t)` and `start(t + 0.06)`, and so are the countdown ticks and the GO pair. `zaSfx` takes an optional delay (B3).
- **Variation.** Hover and move play at rate × (1 ± 0.03), never the same rate twice in a row.
- **Voices.** At most 4 live per kind; a 5th steals the oldest with a 10 ms fade. §1.8's 50 ms hover spacing stays.
- **Unlock and fallback.**
  - Resume the context on the first `pointerdown` or `keydown`. Pads may not count as a user gesture, so the title's start prompt must also accept a click or key.
  - Until the buffer is decoded, and on `file://` where fetch is blocked, fall back to `AUDIO.play`.
  - The §1.8 API is unchanged.

```js
// K2: UI voices. ZS = { buf: null, head: 0, bus: null, live: {} }
function zaSfxInit() {
  if (ZS.bus || !location.protocol.startsWith('http')) return;
  const ac = AUDIO.ac || (AUDIO.ac = new AudioContext({ latencyHint: 'interactive' }));
  ZS.bus = ac.createGain(); ZS.bus.connect(ac.destination);
  fetch(MOVE_SFX.generic.uiBlip).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(b => {
    const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < 0.004) i++;   // skip the MP3's leading silence
    ZS.buf = b; ZS.head = i / b.sampleRate; }).catch(() => {});
}
function zaVoice(rate, vol, when = 0) {   // false → caller falls back to AUDIO.play
  const ac = AUDIO.ac; if (!ZS.buf || !ac || ac.state !== 'running') return false;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = ZS.buf; s.playbackRate.value = rate;
  g.gain.value = vol * AUDIO.vol.sfx; s.connect(g).connect(ZS.bus); s.start(ac.currentTime + when, ZS.head); return true;
}
```

**Owner.** K2: the internals of `zaSfx` (`ZS`, `zaSfxInit`, `zaVoice`); the `uiBlip` override routes through it.

**Verify**
- Scheduling: log `ac.currentTime` at `start()` against the keydown's `e.timeStamp` mapped through `ac.getOutputTimestamp()`. Expect ≤ 15 ms plus `ac.outputLatency`.
- Polyphony: sweep the mouse over 12 rows in 0.6 s. You hear 12 ticks, none dropped.
- Timing: a loopback recording shows the confirm pair's onsets 60 ± 1 ms apart.

#### B2. A distinct contour per action class (K2) · M / S, after an audition

**Problem.** Rubric A1 asks that move, confirm, back, deny and tab each sound different. §1.8 pitches one sample at rates 0.5-1.8, so at speed the classes blur into one blip.

**Spec.** Short synthesized layers on top of the blip. They are 0 bytes, need nothing downloaded, and are tuned by ear:

| Kind | Contour | Layer on top of the §1.8 blip |
|---|---|---|
| `hover` / `move` | Tick | None. Hover is the blip −6 dB with its tail shortened by 20 ms |
| `confirm` / `primary` | Up | A sine "ting" at 1.97 kHz with the second blip: 2 ms attack, 120 ms exponential decay, −14 dB |
| `back` | Down | A triangle glide 900 → 600 Hz over 70 ms, −16 dB |
| `deny` | Flat double | Two 45 ms square pulses at 220 Hz through a 1.2 kHz low-pass, 70 ms apart, −18 dB |
| `cycle` / `tab` | Swish | 50 ms of band-passed noise, centre 1.5 → 4 kHz, −20 dB |
| `delete` | Down, heavy | A 60 Hz sine thump, 80 ms, −14 dB (instead of today's battle `hitWeak`) |

**Rules.**
- Every UI sound is under 150 ms.
- Nothing below 150 Hz except the delete thump.
- Everything goes through the UI bus.

**Owner.** K2: `zaTone(f0, f1, dur, type, vol, when)` and `zaNoise(fc0, fc1, dur, vol, when)` inside `zaSfx`. **Ask first (§6 Q2).** The default is the plain §1.8 blip.

**Verify.** In a blind test, a listener names the class of 5 random plays at least 90% of the time. Re-score rubric A1.

#### B3. Sound on the impact frame, and ladders for short staggers (K2, + P, E, H, M) · M / S

**Problem.** A sound fired when an animation starts lands before what the eye reads as the hit. An easeOutBack pop peaks at ≈ 55-60% of its duration; a stamp hits at its end. Being 100-180 ms early reads as sloppy.

**Spec**
- **Impact time.** `zaSfx(kind, n, { at })` takes a delay in ms, scheduled through B1. Callers pass the impact time:
  - the NEW BEST stamp at contact (E);
  - the hollow VS when its scale reaches 1 (P);
  - each tile at 0.55 × its pop duration.
- **Ladders.**
  - Staggers of 6 items or fewer tick each item at its own impact. The rate rises one semitone (× 1.0595) per item from 1.0, at vol 0.18. This covers the Setup lineups, Online's lead strip, choose-next cards and Results team rows.
  - Larger sets (the Profile grid, the species grid) get one `tab` swish at the first item and no ticks.
- **Merge.** One sound per kind per 16 ms.

**Owner.** K2 schedules. Callers:
- P: `zaLineup` and the VS in `zaMatchup`;
- E: the `zaResults` stamp and team rows;
- H: `zaChooseNext`;
- M: Online's lead strip.

**Verify.** In a `?uislow=4` capture with audio, every tick lines up with its tile's overshoot frame (±1 frame). No entrance plays more than 6 ticks.

#### B4. Music: crossfade, fade under the shutter, muffle under pause (K2, + E, P) · M-H / S

**Problem.** See §1.3: hard cuts between tracks. §1.8 ducks the pause music to 40% but leaves it bright.

**Spec**
- **Crossfade.** The old track's volume falls to 0 over 400 ms (easeInCubic), then it pauses.
  - The new track rises from 0 to `vol.music` over 600 ms for menu tracks and 250 ms for battle tracks, which keeps their intros punchy.
  - The same src is a no-op, as today.
  - The Flowery takeover crossfades too.
- **FIGHT!**
  - The menu track starts its 400 ms fade when the shutter starts closing (P's Loading handoff).
  - Loading stays quiet.
  - The battle track starts at `BattleScene.enter` as today, under the intro's bands.
- **Pause.**
  - Duck to 40% (§1.8) plus a low-pass from 22 kHz down to 1.2 kHz over 200 ms. Resume restores both over 300 ms.
  - The filter is game-feel §4.18's music chain (`MediaElementSource → BiquadFilter → Gain`), built once and shared with game-feel's low-HP (2.2 kHz) and KO (700 Hz) states. The lowest requested cutoff wins.
- **On `file://`** (no Web Audio for media elements): fade with `element.volume` steps and skip the filter.

**Owner**
- K2: an `AUDIO.playMusic` wrapper (`zaMusicTo(src, ms)`) and the music bus. Build game-feel §4.18's chain here, once.
- E: `zaPause` calls `zaMusicFx('pause', on)`.
- P: the shutter handoff calls `zaMusicTo(null, 400)`.

**Verify**
- An `AnalyserNode` RMS log of Menu → Teams → Menu → Setup → FIGHT! shows no step larger than 6 dB within 20 ms.
- Pause sounds muffled within 200 ms and recovers on Resume.

#### B5. Optional: pad haptics for UI (K2) · L / S

Only if game-feel §4.15's `rumble()` lands, it respects its toggle, and the input is a pad:
- primary confirm (FIGHT!, Rematch, Use this trainer): weak 0.12, strong 0, 25 ms;
- arming a destructive row: weak 0, strong 0.25, 40 ms;
- nothing on moves or hover.

The Z-A refs give no evidence either way, so the default is off (§6 Q3).

### C. Crispness

#### C1. Crisp at rest: snap to device pixels (K1, + H, P, E) · H / S

**Problem.** At DPR 1.25 (and at u = 1.25 on a DPR-1 1080p screen), many coordinates land between device pixels. Hairlines, slab edges, HP-bar feet and text anchors draw as soft two-pixel ramps.

Exponential followers (§1.7) make it worse. They approach their target forever, so a resting slab or HP bar keeps moving by hundredths of a pixel and its edge shimmers.

**Spec**
- **Helpers.**
  - `ZA.px(v) = Math.round(v * DPR) / DPR` snaps positions of static geometry.
  - `ZA.lw(w) = Math.max(1, Math.round(w * DPR)) / DPR` snaps stroke widths.
  - A stroke with an odd device width is centred on a pixel centre.
- **Snap only at rest:** after `zaVisit`'s entrance has finished and while no exit runs. Moving elements stay sub-pixel, so motion stays smooth.
- **Followers settle.** When `|target − v| < 0.25 / DPR`, set `v = target`. This applies in K1's follower helper and H's `zaHpFollow`.
- **Where:**
  - K1: hairlines in `zaDesc`, the text anchor in `zaHeader`, `zaRow` and `zaSlabPath` rects, Back's lime bar in `backButton`, `zaPrimaryBar`, `zaMeter`;
  - H: `zaHpBar`, the party lines in `zaParty`;
  - P and E: the edges in `zaShutter`.

**Owner.** K1 owns the helpers and kit functions; H the gauges; P and E the bands.

**Concrete case.** K1.0's `zaDesc` fills each hairline as `fillRect(…, y − u, …, 2 * u)`. At u = 1, DPR 1.25 and y = 754, that covers device rows 941.25 to 943.75: four rows, two of them partial, instead of two or three solid ones.

**Verify**
- Device-pixel crops from the harness (1920×1080 device px at 1536×864 CSS) of the 754 hairline, a row edge and the HP bar: each edge has at most one row or column of intermediate intensity.
- Two consecutive frames of a static screen are pixel-identical (no shimmer).

#### C2. Re-bake caches when fonts arrive (K1) · M / S

**Problem.** §1.5 bakes the hollow marquee and the VS into cached strips (`zaHollowText`), and width caches may exist in `zaFit`. A strip baked before `ZADisp` (or the stopgap face) has loaded stays in the fallback face for the rest of the session. This happens on a first visit, on a slow connection, and in the title's first frames.

**Spec**
- `ZA.fontGen` increments on `document.fonts` `loadingdone`, and every bitmap or width cache keys on it: `zaHollowText`, `zaBuildBg`, `zaFit`.
- Optional: hold the first menu frame's text for at most 400 ms on `document.fonts.load(ZA.fD(30))` while the CSS ground shows. That is the plan's first paint, so the screen is never blank.

**Verify.** Load the title on "Slow 4G" with the cache disabled. Once the fonts finish, the marquee and VS strips match a warm-cache capture (pixel diff under 1%).

### D. Motion behaviours

#### D1. Interruptible motion: the latest input wins (K1) · M-H / S

**Problem.** §1.7's tweens are written as one-shots, and fast input breaks one-shots:
- 5 taps of Right in 300 ms queue up or stutter;
- a wrap from the last row to the first sends a position-following slab through every row;
- the description flickers during a fast scroll.

**Spec**
- **Value cycle.** A press during a swap skips the rest of the out-phase. The incoming value starts its 120 ms in-phase from where the current one is. Never draw more than two values.
- **Slab and cursor.** If K1 builds the slab as a position follower (§1.7, τ 35 ms), then:
  - a jump of more than 2 rows (wrap, page, a mouse jump) cuts the slab and pops the cursor (140 ms);
  - moves of 1-2 rows follow.

  Per-row "on" crossfades (builder §2.5) need nothing.
- **Hover (mouse).** In over 60 ms, out over 160 ms, instead of 120 ms both ways. The row under the pointer answers at once, and the row it left fades, so a sweep leaves a short trail. This overrides §2.4's symmetric 120 ms.
- **Description** (`zaDesc`). Treat it as a value:
  - new text fades in with the 6u rise over 120 ms;
  - old text goes at once;
  - a change during the fade continues from the current alpha.
- **Tabs.** A second tab press during the 220 ms underline slide retargets from the underline's current x.

**Owner.** K1: `zaRow` (cycle swap, slab, `rowHov`), `zaDesc`, `zaTabs`, `zaCursor`.

**Verify** (frame logs)
- Right ×5 in 300 ms: the final value has settled ≤ 120 ms after the last press, and three values are never on screen at once.
- Wrapping: no frame shows the slab between rows 2 and N−1.
- Scrolling 10 rows at 20 steps/s: the description is never blank for more than one frame.

#### D2. Pressed states (rubric P3) (K1) · M / S

**Problem.** Rubric P3 is PARTIAL because nothing has a pressed state, and §2.4's state table has no "pressed" row. The prompts show glyphs for the very keys the player is pressing, and nothing on screen answers.

**Spec**
- **Glyphs answer while the input is held** (0 ms in, 80 ms out):
  - key caps drop 0.08h onto their lip (`zaKeyFace` already draws the lip);
  - pad discs scale to 0.92 and darken 12%;
  - mouse glyphs fill the pressed button in `accent`.

  This applies to `zaPrompts`, `backButton`, the HUD's key caps on rhombi and rings (H), and the Controls drawing (M already lights held keys there).
- **Back.** When Back fires, the lime bar grows 12u to the left and returns (120 ms, easeOutCubic then easeInCubic), in the frame of the `back` sound.
- **Confirm on a row.** The lime chevron thrusts 8u along its pointing direction and returns (60 ms out, 120 ms back), overlapping §2.5's 0.97 press dip.
- **Primary bar.** The confirm glyph inside the bar presses like a key cap during the 110 ms before the action fires.

```js
// K1 KIT: which physical input each glyph stands for (extend with Object.assign, §3.4 rule 5)
const ZA_PRESS = {
  key_esc: () => KEYS.Escape, key_enter: () => KEYS.Enter, key_space: () => KEYS.Space, key_q: () => KEYS.KeyQ, key_e: () => KEYS.KeyE,
  key_delete: () => KEYS.Delete, key_tab: () => KEYS.Tab, key_f2: () => KEYS.F2, key_left: () => KEYS.ArrowLeft, key_right: () => KEYS.ArrowRight,
  key_up: () => KEYS.ArrowUp, key_down: () => KEYS.ArrowDown, mouse_left: () => MOUSE.down, mouse_right: () => MOUSE.downR,
  xbox_a: () => INPUT.held('A'), xbox_b: () => INPUT.held('B'), xbox_x: () => INPUT.held('X'), xbox_y: () => INPUT.held('Y'),
  xbox_lb: () => INPUT.held('LB'), xbox_rb: () => INPUT.held('RB'), xbox_lt: () => INPUT.held('LT'), xbox_rt: () => INPUT.held('RT') };
// zaKeyFace(kind, label, ico, cx, cy, w, h, col, pressed): 'key' → cap at ky + 0.08h, lip hidden; 'pad' → scale 0.92 about (cx, cy), fill darkened 12%
```

**Where to do it.** Read `ZA_PRESS[name]?.()` once, inside K1's `icon()` override, and pass it to `zaKeyFace`. Every glyph then gets the pressed state with no per-screen code: `zaPrompts`, `zaPrimaryBar`, `backButton`, the HUD caps and Controls.

**Owner.** K1: `ZA_PRESS`, `icon`, `zaKeyFace`, `backButton` (the bar), `zaCursor` (the thrust; callers pass the offset). H and M need no work beyond calling `icon()`.

**Verify**
- Hold Q on a tabbed screen: the Q cap stays down exactly as long as the key is held.
- Press B on a pad: the B disc dips in the same frame as the `back` sound.
- Captures with and without the press differ only in those glyphs.

#### D3. Diagonal-wave stagger with a 240 ms budget (K1, + M, P, H, B) · M / S

**Problem.** §1.7 staggers by index at 30-40 ms per item. On a grid that is reading order:
- a 6×4 grid takes 720 ms at the kit's rate, or ≈ 280 ms at visual-menus' 12 ms;
- the wave runs like typewriter text, against Z-A's slant.

**Spec**
- `zaStagger(i, cols, rows, step = 30, budget = 240)` returns `min(step, budget / (cols + rows − 2)) × (col + row)`.
- The wavefront runs along the anti-diagonal, top left first. That matches the streaks rising to the right and the slanted slab ends.
- Nothing starts later than 240 ms.
- Single rows and columns reduce to the plan's stagger, with the same cap.

**Use**
- M: the Profile 6×4 grid.
- P: the Setup lineups (they keep their "outward from the trainer" order, capped at 240 ms).
- H: the choose-next cards.
- B: the Teams member cards and the editor's type chips.

**Owner.** K1 writes the helper; each consumer package uses it in its own screen.

**Verify.** In a `?uislow=4` capture, the last tile starts ≤ 960 ms (4 × 240) after the first, and the wavefront is a diagonal.

#### D4. The next header comes from what you chose (K1 + F, + M, E) · M / S-M

**Problem.** Forward navigation replaces the screen in place, and nothing connects the card you chose to the screen you get. The plan already morphs the logo into the menu header, but only there. Persona 5 Strikers' menus flow from screen to screen instead of hard-cutting.

**Spec**
- **On confirm,** the source item writes `ZA.handoff = { title, x, y, size, t0: ZA.now() }`: the centre and drawn size of its label (art-card title, tile label or row label).
- **In the child.** When `ZA.handoff.title === title` and the handoff is under 260 ms old, `zaHeader(title)`:
  - draws the header text travelling from (x, y, size) to (96, 55, 30u) with easeInOutCubic;
  - fades the text in over the first 120 ms;
  - fades the glyph in at its slot over the last 120 ms.
- **One label at a time.** The source label is already fading with §2.5's exit, so exactly one label shows per frame.
- **Scope.** Forward entries only. Back keeps §2.5's short entrance. Under `ZA.calm` the header simply fades in over 120 ms.

**Owner**
- K1: `zaHeader` and `ZA.handoff`.
- F: `MenuScene` card and tile confirm.
- M: Online cards.
- E: the pause rows that open Settings and Controls.

**Verify**
- Frame-step Menu → Settings: the header label's box moves monotonically from the tile label to (96, 55), with exactly one label per frame.
- Back plays no handoff.

#### D5. za_tm wheel lists for long lists (K1 + B, + F, M) · M-H / M · needs sign-off

**Problem.** §7 of the plan says the pickers were never reviewed and B's P3 should first be reviewed against `za_tm.jpg`. §1.1 above is that review. The ref list is a slanted wheel with a falloff. Front §4c mentions a wheel only for more than 8 rows, without the slant, the falloff or the expanded row.

**Spec.** For lists that scroll: the species, move and item pickers, Credits with more than 8 rows, and the trainer list. Short lists (Setup, Settings, Pause, Results) keep §1.1's straight columns.
- **Axis.** `x(slot) = xAxis + 0.2 × (y(slot) − yFocus)`. Content stays upright.
- **Focus slot (pad and keys).**
  - The focus slot is pinned: slot 3 or 4 of 7-8 visible.
  - Each step slides every row along the axis by one pitch: 140 ms easeOutCubic (front's wheel timing), interruptible (D1).
- **Mouse.** The list does not pin: hover moves focus within the visible window without scrolling, and the wheel scrolls. A pinned wheel under a hovering pointer feeds back on itself, because the row under the pointer changes as the list moves.
- **Selected row.**
  - It is 1.14 pitch tall, and its neighbours move ≈ 0.3 pitch away on each side (followers, τ 70 ms).
  - The ▲▼ cues sit in that gap.
  - Its left edge comes out ≈ 0.8 pitch toward the chevron.
- **Distance alpha.** ±1: 1.0, ±2: 0.7, ±3: 0.35, ±4: 0.1.
- **Rail.** A 2u rail at 45% white along the axis, left of the rows.

**Owner**
- K1: `zaWheel(items, st, xAxis, yFocus, pitch, drawRow)` beside `zaRow`, reusing its states.
- B: the pickers.
- F: Credits.
- M: the trainer list in `TrainerScene`.

**Verify.** Overlay a capture of a picker on `za_tm.jpg` scaled ×2.4:
- the slope is within ±0.03;
- the alpha steps are within ±0.1;
- the selected row's gap and protrusion are within ±10% of §1.1.

### E. HUD readability over a busy 3D scene

#### E1. Measure HUD contrast per arena (H + X) · M / M

**Problem.** VISUAL-PLAN §7: the seats and log strips were checked on the plaza only. Z-A's own previews flagged HUD readability. "Readable" is judged by eye, on one arena, in calm frames.

**Spec**
- **Metric.** For each HUD text box (Pokémon name, HP numbers, move labels, log rows, banners, foe tag):
  1. Sample the 3D canvas without the HUD under the box.
  2. Take the 90th-percentile relative luminance Lb.
  3. White text contrast is `1.05 / (Lb + 0.05)`. It must be at least 4.5 for must-read text (HP numbers, move labels, name) and at least 3.0 for secondary text (log, field tags).

  `zaHudText`'s outline gets no credit, which is conservative.
- **Set.** All 8 arenas (grove, shore, crater, pass, plaza, victory, plant, tower), plus night variants if wow-features §17 is built. Each one calm and mid-fight with VFX, 3 frames each.
- **Tool.**
  - H fills `window.ZA_HUD_RECTS` with these rects each frame when `?hudqa` is set.
  - A harness function `QA.hudContrast()`, in the style of `tools/qa-harness.js`: draw `#view3d` alone into an offscreen canvas, as `snap()` does, read the pixels under each rect, and write a CSV through `/__bake`.

**Verify.** The CSV shows every row passing. Failures set E2's per-arena values.

#### E2. Seat strength per arena, and a boost during flashes (S2 + H) · M / S

**Spec**
- **Per arena.** S2 adds an optional `ArenaView.hudSeat` (`src/battle/arenas/kit.ts`):
  - it defaults to 0.34, visual-hud §4c.0's value;
  - each arena builder can override it;
  - S2 exposes it as `R3D.hudSeat` (`src/r3d.ts`).

  `zaHudSeat(H)` multiplies its alpha by `R3D.hudSeat / 0.34`. The values come from E1. Expect pale stone and snow at 0.40-0.46 and dark night scenes at 0.20-0.26.
- **During flashes.** During a full-screen impact flash (game-feel §4.3), `R3D.flashK` (0-1, set by `battle3d.ts`) adds `0.12 × flashK` to the seat alpha, so the HP numbers keep their backing on white frames.

**Owner.** S2: `ArenaView.hudSeat`, `R3D.hudSeat`, `R3D.flashK`. H: `zaHudSeat`.

**Verify.** E1 passes on every arena. On a frame-stepped tier-4 hit, contrast under the HP numbers stays at least 4.5.

#### E3. Attention ladder for HUD events (H, + P, E) · M / S

**Problem.** Riot's clarity rule says the attention an element grabs must match its importance. The plan times each HUD event (§1.7, "HUD events"), but nothing says what wins when a KO beat, a ready ping, a number pop and a banner land in the same frame.

**Spec**

| Level | Motion allowed | Events (all from the plan) |
|---|---|---|
| L0 | None: the value changes in place | Party HP lines, timer digits, cooldown fills |
| L1 | Fade + rise ≤ 6u, ≤ 200 ms | Log rows, field tags, status pennant |
| L2 | Pop ≤ 1.25×, ≤ 260 ms | Rhombus ready ping, damage numbers, utility ring ready |
| L3 | Shake ≤ 3u, or a 60 ms flash | Your HP dropping 5% or more (card shake, bar flash), the faint pennant |
| L4 | Full screen or centre | Countdown and GO band, KO beat, Mega reveal, choose-next, results splash |

**Rules**
- At most one L4 at a time.
- While an L4 runs, L2-L3 events are dropped, not queued: their state still updates at L0, so nothing bursts when the L4 ends.
- At most one L3 per side per 400 ms.
- Idle loops only on elements waiting for input (prompts, the MEGA ring), as visual-hud already requires.

**Owner**
- H: `zaAttn(level)`, a gate used by `zaMoves`, `zaParty`, `zaHudCard` and `zaFoeBlock`. It reads `ZA.l4`.
- P: `zaIntro` sets `ZA.l4` through the count and GO.
- E: the results splash sets `ZA.l4`.
- `window.ZA_CINE > 0.5` (game-feel's KO and Mega) counts as L4.

**Verify.** Log HUD events through GO and a KO beat: no L2 or L3 visual fires inside them. Afterwards the HUD shows the current state without a catch-up burst.

### F. Considered and rejected

| Technique | Seen in | Why not |
|---|---|---|
| Tilted panels, ransom-note type, jagged red/black shapes | Persona 5 | Z-A is upright and calm. The plan's slants stay at the slab ends and the wheel axis |
| CRT noise, scanlines, glitch transitions | ZZZ | Not Z-A. Extra fill cost on a slow PC |
| Thin sci-fi linework, glowing frames | Honkai: Star Rail | The glow budget (§1.5) and "no borders" (§2.2) |
| Spray-paint wipes, splats | Street Fighter 6 | Not Z-A. §2.5 keeps the shutter and forbids full-screen flashes |
| Count-up numbers | Many | Banned (§1.7). Values fade in with a 6u rise |
| Cards tilting or parallaxing with the mouse | Many PC menus | Z-A has no pointer. A resting mouse leaves cards leaning. Art breakout already gives depth |
| Tracking-in headers, typewriter text | Many | The per-letter drop is reserved for the logo (front §3c). Headers enter as one block |
| Motion blur and speed lines on UI | P5, SF6 | Not Z-A. Fill cost |
| A cursor drawn on the canvas | Some web games | One frame of extra latency. Use a CSS cursor image if any (A4) |
| Hold-to-confirm on menu actions | ZZZ, HSR | Armed rows (press twice, §2.4) are faster and already specified |

---

## 4. Package hand-off

| Pkg | Adds | Functions | Lands with |
|---|---|---|---|
| **K1** | A1 clock; A2 `zaHurry`; A3 wrap rule and bump; C1; C2; D1; D2; D3 helper; D4 reader; D5 `zaWheel` | `ZA.now/tick/step/slow`, `zaVisit`, `zaExit`, `zaMenuGo`, `zaDt`, `runMenu` (override in KIT), `zaBump`, `ZA.px`, `ZA.lw`, followers, `ZA.fontGen`, `zaHollowText`, `zaFit`, `zaRow`, `zaDesc`, `zaTabs`, `zaCursor`, `ZA_PRESS`, `icon`, `zaKeyFace`, `backButton`, `zaStagger`, `zaHeader`, `ZA.handoff`, `zaWheel` | A1 and C1 in **K1.0** (before call sites multiply); the rest in K1.1 |
| **K2** | A1 hook; A2 `ZA.lastIn`; A3 `NAV`; A4; B1-B5; the music bus | The `INPUT.poll` hook, `NAV`, `INPUT.menuRep/menuFresh`, the `resolveHot` override, the `mousemove` listener, `zaSfx` (`ZS`, `zaSfxInit`, `zaVoice`, `zaTone`, `zaNoise`), the `AUDIO.playMusic` wrapper (`zaMusicTo`, `zaMusicFx`) | Wave 1 |
| **H** | C1 gauges; D3 choose-next; E1 rects; E2 seat; E3 (D2 arrives through `icon()`) | `zaHpBar`, `zaHpFollow`, `zaParty`, `zaMoves`, `zaUtility`, `zaChooseNext`, `zaHudSeat`, `zaAttn`, `ZA_HUD_RECTS` | Wave 2 |
| **S2** | E2 | `ArenaView.hudSeat` (kit.ts and 8 builders), `R3D.hudSeat`, `R3D.flashK` (`src/r3d.ts`, `src/battle/battle3d.ts`) | Wave 2 |
| **F** | D4 writer | `MenuScene` confirm → `ZA.handoff` | Wave 3 |
| **P** | B3 VS and lineup ticks; B4 shutter fade; D3 lineups; E3 `ZA.l4` | `zaLineup`, `zaMatchup`, the `LoadingScene` wrapper, `zaIntro` | Wave 3 |
| **E** | A2 on pause; B3 stamp; B4 pause muffle; D4 from pause rows; E3 results | `zaPause`, `zaResults` | Wave 4 |
| **B** | A3 page jumps; D3 member cards and chips; D5 pickers | `SpeciesPicker`, `SearchList`, `MovePicker`, `ItemPicker`, `zaTeamCard`, `zaTypeChip` | Wave 4 |
| **M** | A3 for `uiNav` users; D3 Profile grid; D4 Online cards; D5 trainer list | `zaProfileDraw`, `ZA_ONLINE_CARDS`, `TrainerScene` | Wave 5 |
| **X** | E1 tool | `QA.hudContrast()` in `tools/qa-harness.js` | Any |

**Overrides this doc proposes to VISUAL-PLAN** (for K1 to accept or reject; numbered after §5's O25):

| # | Plan says | Proposed |
|---|---|---|
| O26 | §1.7: every clock reads `performance.now()` | Every UI clock reads `ZA.now()` (A1) |
| O27 | §2.4: hover crossfades in 120 ms | In 60 ms, out 160 ms (D1) |
| O28 | §1.8: `zaSfx` plays through `AUDIO.play` | Web Audio buffers; `AUDIO.play` as the fallback (B1) |
| O29 | §1.1: straight columns everywhere | Long, scrolling lists use the za_tm wheel (D5, after sign-off) |
| O30 | §2.4: no pressed state | A pressed state for glyphs, Back, the chevron and the primary bar (D2) |

---

## 5. Verification kit

Dev-only hooks. Gate them on the query string so the GitHub Pages build never runs them:
- `?uislow=N`: UI time runs N× slower (A1). Use it for every choreography review.
- `?uihitch=MS`: busy-wait MS every 90th frame (A1, A2).
- `ZA.frozen = true` with `ZA.step(ms)`: the fake clock the harness needs (VISUAL-PLAN §7, endcaps §7).
- `?hudqa`: H fills `window.ZA_HUD_RECTS`; `QA.hudContrast()` writes the CSV (E1).
- A sound log: `zaSfx` pushes `{ kind, at: ac.currentTime }` to `ZS.log` while `?uiaudio` is set. This extends vibecoded-tells' mouse/pad sequence check with timing (B1, B3).
- A NAV log: `INPUT.menu`, `menuRep` and `menuFresh` per frame (A3).

**Run per package** (VISUAL-PLAN §3.4 rule 8):
- A1-A2 with the hitch hook on;
- C1 device-pixel crops;
- the D1 frame logs;
- E1 on all 8 arenas.

Captures stay at 1536×864, 1920×1080 and 1280×720, with keyboard and with a pad.

---

## 6. Questions for the user

1. **Wheel lists (D5).** Should long lists (pickers, Credits, the trainer list) use the slanted, fading za_tm wheel measured in §1.1? Default: yes for the pickers, which have not been reviewed yet; straight everywhere else.
2. **UI sound layers (B2).** Short synthesized layers that give confirm, back, deny and tab their own contours, or only the plan's pitched blip? Default: the blip until a side-by-side audition.
3. **UI rumble (B5).** Light pad rumble on FIGHT!, Rematch and arming a delete? Default: off.

---

## Sources

- Pokémon Champions reviews: [Nintendo Everything](https://nintendoeverything.com/pokemon-champions-is-off-to-a-rough-start-heres-why/), [Instant Gaming](https://news.instant-gaming.com/en/articles/22415-pokemon-champions-review-a-long-awaited-victory), [Nintendo Life](https://www.nintendolife.com/reviews/switch-eshop/pokemon-champions). Scarlet/Violet: [TechRadar review](https://techradar.com/reviews/pokemon-scarlet-and-violet-review-ambitious-bold-and-full-of-bugs).
- Z-A previews: [finalboss.io preview](https://finalboss.io/pokemon-legends-z-a-preview-real-time-battles), [finalboss.io hands-on](https://finalboss.io/pokemon-legends-z-a-hands-on-on-switch).
- Persona: [Kotaku on Persona 5 Strikers' menus](https://kotaku.com/persona-5-strikers-menus-are-as-vibrantly-alive-as-its-1846340592), [Siliconera on Atlus's CEDEC 2017 UI talk](https://www.siliconera.com/atlus-reveals-design-secrets-behind-persona-5s-distinctive-ui/), [PC Gamer on Hashino and menu cost](https://www.pcgamer.com/games/rpg/persona-series-director-says-atluss-flashy-menus-are-actually-really-annoying-to-design).
- Street Fighter 6: [Rolling Stone interview](https://www.rollingstone.com/culture/rs-gaming/street-fighter-6-what-we-learned-1234746230/).
- Astral Chain UI: [PlatinumGames blog](https://www.platinumgames.com/official-blog/article/10397).
- Riot clarity: [Clarity in League](https://www.leagueoflegends.com/en-us/news/dev/clarity-in-league/).
- ZZZ: [Denfaminicogamer interview (CEDEC 2025 award)](https://news.denfaminicogamer.jp/interview/250819z/1), [Gfinity review](https://gfinityesports.com/reviews/zenless-zone-zero-review).
- Engineering: [web.dev, game audio with Web Audio](https://web.dev/articles/webaudio-games), [MDN, Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas), [Doing thumbstick dead zones right](https://www.gamedeveloper.com/business/doing-thumbstick-dead-zones-right).
