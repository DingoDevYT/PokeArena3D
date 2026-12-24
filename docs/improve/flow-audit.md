# Menu flow and onboarding audit

Scope: every screen from page load to the first fight, between fights, and around online matches: boot, title, main menu,
battle setup, loading, countdown, pause, choose-next, results, team builder, online lobby, profile + 3D trainer picker,
settings, controls, credits.

Read for this audit: `public/ui/ui.js`, `public/ui/za-theme.js`, `public/ui/online.js`, `public/ui/teambuilder.js`,
`public/ui/render.js`, `public/ui/core.js`, `public/ui/touch.js`, `src/main.ts`, `src/r3d.ts`, `src/game/input.ts`,
`src/battle/battle3d.ts`, `src/battle/camera.ts`, `src/engine/renderer.ts`, `public/sim/battle.js` (AI tiers, KO flow),
`src/data/trainers.json`. Screens checked against `reports/ui-audit/*.png` (1920x1080 captures of every screen) and the
real Z-A references in `tools/src/research/za-refs/`. Line numbers ("L123") refer to the tree at commit 0c8b6836;
counts and timings are read from the code paths, not measured in a running build.

Ground rules kept by every recommendation:
- `core.js`, `ui.js`, `online.js`, `teambuilder.js`, `render.js` and `public/sim/*` are generated (tools/import-ui.mjs,
  tools/import-sim.mjs). Every change lands in `public/ui/za-theme.js` as a wrapper (the file already wraps
  `LoadingScene`, `BattleScene`, `EditScene`, `SetupScene.items` the same way), in `src/`, in `index.html` /
  `src/ui/base.css`, or, where no wrapper can reach, as a named patch in `tools/import-ui.mjs`.
- `TUNE.DMG_SCALE` is never touched. Difficulty defaults below change which CPU tier a first-time player meets, not
  damage pace.
- Visuals reuse the existing Z-A kit only (`zaGlass`, `zaBtn`, `zaSplash`, `zaHeader`, `drawMenu`, the bottom
  description line, the "(B) Back" corner) and the reference screens (Link Play menu, Rewards tab header, battle-start
  bands). No new style.

---

## 0. Top changes, ranked

| # | Change | Main place | Impact | Effort |
|---|--------|-----------|--------|--------|
| R1 | Input gate on CHOOSE NEXT and RESULTS: fight inputs (WASD auto-repeat, Space, pad A/B, RMB) stop leaking into menus; 1-6 pick directly | za-theme.js `BattleScene` wrapper L771-833 | high | S |
| R2 | First fight is not a Champion-tier mirror match: first-run defaults Blue / Normal; honest difficulty label | za-theme.js `SetupScene.enter` + items wrapper L1644 | high | S |
| R3 | Setup: cursor starts on FIGHT!, FIGHT! drawn as the primary action, Enter on any row jumps to it, Q/E (LB/RB) change opponent from any row, pad Start fights | za-theme.js `SetupScene.draw` L584, new update wrapper | high | S |
| R4 | Controls card on the loading screen (the only screen on every path, invite-link guests included), hold H / View for a controls overlay mid-fight, first-fight HUD chips | za-theme.js `LoadingScene` wrapper L490, `drawHUD` wrapper L1656 | high | M |
| R5 | Back paths: Team Builder returns to where it was opened from; edit the selected team from Setup (T / Y) and from Results | za-theme.js `setScene` wrapper L289, `TeamsScene`, `EditScene(ti, back)` L981 | high | S |
| R6 | Pause gets inline Settings (sensitivity, volume, FOV), a controls panel and Quit to main menu | za-theme.js `BattleScene` wrapper pause block L800 | high | M |
| R7 | Settings split into Z-A L/R tabs with the missing options (stick sensitivity, FOV, distance, master/cries sliders, graphics preset, flashing, shake, colour assist, HUD size, mute in background) | za-theme.js `SettingsScene`, src/game/input.ts, src/battle/camera.ts, src/battle/battle3d.ts, src/engine/renderer.ts | high | L |
| R8 | Value rows: the arrows are real buttons (clicking "<" currently increments short values), right-click on a row steps back instead of leaving, volumes become sliders | za-theme.js `drawMenu` L306-343 | medium | S |
| R9 | Boot splash with an error path; title fade never covers the logo and prompt | index.html, src/ui/base.css, src/main.ts, za-theme.js `TitleScene.draw` L367 | medium | S |
| R10 | Results: HUD hidden underneath, team summary row, W-L record and best time per trainer, NEXT TRAINER on a win, CHANGE TEAM | za-theme.js results block L808-830, HUD wrapper L1656 | medium | M |
| R11 | QUICK BATTLE pill on the main menu (Z-A "Check News" pill), F / X shortcut | za-theme.js `MenuScene.draw/update` L412-444 | medium | S |
| R12 | Online: guest can ask for a rematch, host picks the arena, invite link no longer races boot, default name "You" not sent | za-theme.js wrappers of `onData`, `hostStart`, `window.BOOT` | medium | M |
| R13 | Team quick actions: + Random team at the opponent's level, FIGHT with this team, + New team opens the species grid, optional Levels rule in Setup | za-theme.js `TeamsScene.items/draw`, `SetupScene` wrappers | medium | S |
| R14 | Offline loading can be cancelled; the CLICK TO AIM pill stops colliding with 3-2-1 / GO! | za-theme.js `LoadingScene` wrapper, src/battle/battle3d.ts `overlay()` L329 | medium | S |
| R15 | Replace `window.prompt` (team rename, pad name entry, pad join code) with inline typing + a Z-A on-screen keyboard | za-theme.js | medium | M |
| R16 | One trainer identity: Profile shows the 3D trainer, portrait follows it; Profile becomes the hub the trainer creator will live in | za-theme.js Profile wrappers L1502-1514, `TrainerScene.pick` L1459 | medium | M |
| R17 | Battle-start bands (Z-A "RANKED BATTLE" intro) inside the existing 3 s countdown, no added wait | za-theme.js `zaCountdown` L1620, src/battle/battle3d.ts `preUpdate` L215 | medium | M |
| R18 | Label and nav fixes batch (weather values, sensitivity name, controller warning, "Profile: You", main-menu up/down, success toasts) | za-theme.js | low | S |
| R19 | M mutes in a fight; music pauses with a hidden tab | za-theme.js next to `zaAutoPause` L1647 | low | S |

---

## 1. The flow as built

### 1.1 Map

```
page load
  |  #07070c black page until WebGPU init + loadSvIndex() resolve (src/main.ts L9); no feedback, no error path
  v
TITLE  (CPU-vs-CPU demo loop; its transition fade is drawn over the logo and the prompt)
  |  Enter / Space / A / left or middle click / Esc / P / pad Start      (ui.js L72)
  v
MAIN MENU  [BATTLE card] [ONLINE card] | Profile | Team Builder | Settings          Esc -> TITLE
  |
  +-- BATTLE ------> SETUP  7 rows, cursor reset to row 1 "Your team"; FIGHT! is row 7  Esc -> MAIN MENU
  |                   |  profile chip -> PROFILE (back -> SETUP)
  |                   |  (no route to the team editor)
  |                   v  FIGHT!
  |                 LOADING  VS cards, arena name, bar, "Preparing the fighters"; no cancel offline
  |                   v
  |                 FIGHT  3-2-1 (+ "CLICK TO AIM" pill for mouse players)
  |                   |-- Esc / P / Start --> PAUSE [Resume | Controls | Restart* | Quit to setup*]   *press twice
  |                   |                          Controls -> CONTROLS -> back to PAUSE
  |                   |-- your Pokemon KO'd --> CHOOSE NEXT (8 s auto-pick; cannot pause here)
  |                   '-- one side out ------> RESULTS (buttons after 1.5 s) [REMATCH | BACK TO SETUP]
  |
  +-- ONLINE ------> LOBBY [4 teams | EDIT TEAMS | goes out first | PUBLIC | PRIVATE | code + JOIN | PASTE | lobbies]
  |                   |  EDIT TEAMS -> TEAMS -> Esc -> MAIN MENU (lobby context lost)
  |                   |  PUBLIC / PRIVATE -> STATUS "Opening a lobby" -> WAIT (code, copy link) -> LOADING -> FIGHT
  |                   |  JOIN -> STATUS "Joining" -> STATUS "Connected" -> LOADING -> FIGHT
  |                   '  results: host [REMATCH | LEAVE]   guest [WAITING FOR HOST (inert, styled primary) | LEAVE]
  |   ?join=CODE: setTimeout(600 ms) -> LOBBY -> JOIN, racing boot() -> TITLE (online.js L475-476, ui.js L680)
  |
  +-- Profile -----> PROFILE [name, 23 Kanto portraits, 3D TRAINER] -- Y / button --> TRAINER PICKER (17 models)
  +-- Team Builder -> TEAMS [teams, + New team, + Copy a trainer team] -> EDIT -> SPECIES / MOVE / ITEM pickers
  '-- Settings ----> SETTINGS [Controls, Mouse sensitivity, Invert camera Y, Music, SFX, Fullscreen, Credits]
```

### 1.2 Screen inventory

| Screen | Code | Back / exit goes to | Findings |
|---|---|---|---|
| Boot | index.html, src/main.ts L9-12 | - | F17 |
| Title | ui.js `TitleScene` L59-124, za-theme.js draw L367-386 | Enter/click -> Main menu | F18 |
| Main menu | ui.js `MenuScene` L147-161, za-theme.js L408-444 | Esc -> Title | F21, F24 |
| Battle setup | ui.js `SetupScene` L304-356, za-theme.js L584-597 (phone L868-895), items wrapper L1644 | Esc -> Main menu | F1, F5, F8, F15, F20, F21 |
| Loading | ui.js `LoadingScene` L372-398, za-theme.js L489-509 | none offline; Esc online -> `netLeave` | F2, F10 |
| Fight + countdown | ui.js `BattleScene` L401-492, za-theme.js L771-833, `zaCountdown` L1620 | - | F3, F16, F19 |
| Pause | ui.js `pauseItems` L430-440, za-theme.js L800-807 | Esc/B/RMB -> resume | F9 |
| Choose next | ui.js L420-426, za-theme.js L780-799 | - | F13 |
| Results | ui.js L415-419, za-theme.js L808-830 | Esc/B/RMB/P -> Setup | F11, F14, F23 |
| Controls | ui.js `ControlsScene` L265-296, za-theme.js L836-865 | `.back` or Main menu | F3, F21 |
| Settings / Credits | za-theme.js L446-482 | `.back` or Main menu | F25 |
| Profile | ui.js `ProfileScene` L189-263, za-theme.js L1416-1446, L1502-1514 | `.back` or Main menu | F4, F6, F22 |
| 3D trainer picker | za-theme.js `TrainerScene` L1451-1500 | Profile | F4 |
| Teams / Copy | za-theme.js L919-975 | always Main menu / Teams | F7 |
| Team editor + pickers | za-theme.js `EditScene` L981-1178, pickers L1208-1413 | always Teams | F8, F22 |
| Online lobby | online.js `OnlineScene` L290-418, za-theme.js phone L1516-1569 | Main menu | F7, F12 |
| Status / Wait | online.js L251-289, za-theme.js L1572-1603 | `netLeave` -> Lobby | F11, F26 |

---

## 2. Input budgets (counted from the code paths)

Counting rules: keyboard counts every key press; "capture" is the extra click the browser needs before mouse-look
(`src/game/input.ts` L41-45 swallows it, so it never fires move 1). Setup on keyboard / pad: the cursor always lands on
row 1 (ui.js L306), FIGHT! is row 7; the hidden shortcut is Up (wraps to FIGHT!, ui.js L128); the honest count is Down x6.

| Task | Mouse now | Keyboard now | Pad now | Proposed (all devices) |
|---|---|---|---|---|
| Launch -> controlling your Pokemon, first run | 3 clicks + capture = 4 | Enter, Enter, Down x6, Enter + capture = 10 (5 with the wrap) | A, A, Down x6, A = 9 (4 with the wrap) | Quick battle: 2 (+ capture); or Enter, Enter, Enter = 3 (R3, R11) |
| Rematch | 1 (after 1.5 s) | 1 | 1 | 1, but no accidental trigger (R1) |
| Next CPU trainer after a win | Back to setup, opponent row, FIGHT! = 3 + full load | Esc, Down x2, Right, Down x4, Enter = 9 | 9 | NEXT TRAINER = 1 (R10) |
| Different trainer after a loss | 3 | 9 | 9 | Setup, E, Enter = 3 (R3) |
| Edit your team between fights | 8 + edits | 13-19 + edits | 13-19 + edits | CHANGE TEAM, Esc (x1-2), Enter = 3-4 + edits (R5, R10) |
| Change mouse sensitivity mid-fight | impossible without abandoning the fight (pause has no Settings) | same | same | Esc, Down, Enter, adjust, Esc, Esc = 5 + steps; mouse 4 + steps; fight kept (R6) |
| Host a private match from the title | title, ONLINE, PRIVATE MATCH, COPY INVITE LINK = 4 | Enter, Right, Enter + a focus walk (uiNav's first press only focuses the first team tile) | same | unchanged |
| Friend joins by invite link | 0, but may land on the title mid-join; never sees controls | - | - | 0, controls shown on loading (R4, R12) |

Time to control on a fresh load: boot (silent) + title + loading (model fetch, then the pipeline warm-up that
`Battle3D.load` / `attach` now run behind the loading screen: the comment at battle3d.ts L128-130 measured that backlog
at "3-6 s on a fresh load"; hard fallback 12 s, ui.js L387) + 3 s countdown + 0.9 s GO.

---

## 3. Findings

### Onboarding

- **F1 The first fight is a mirror match at the top AI tier.** `SetupScene.st` starts `{ team: 0, opp: 0, diff: 0 }`
  (ui.js L305). Team 0 is the fallback "Red (copy)" (ui.js L34, Lv 80-88); opponent 0 is Red; difficulty 0 = "default",
  and all 11 trainers ship `"difficulty": "champion"` (src/data/trainers.json, 11 of 11). Champion = react 0.13 s,
  aim error 0.04, dodge 0.82 (public/sim/battle.js L2118). reports/ui-audit/03-setup.png shows exactly this:
  Red (copy) vs Pokemon Trainer Red, Champion (default).
- **F2 No path into a fight shows the controls.** Controls live at Main menu > Settings > Controls (two levels) or behind
  pause. A friend opening an invite link skips the title and menus entirely (online.js L475-476) and is in PvP without
  ever seeing a key. The loading screen is the one screen every path crosses (CPU: `SetupScene.go`, ui.js L330; host:
  `hostStart`, online.js L118; guest: `onData` 'start', online.js L101) and it is seconds of dead time showing only a
  bar (12-loading.png).
- **F3 Undocumented controls.** Mouse-wheel zoom exists (camera.ts L46, 0.7-1.6) but is on no screen; the HUD shows
  glyphs for moves, dodge, swap and mega but not lock-on (Tab / R3) or pause; the pad has no zoom at all (D-pad is unused
  in a fight, battle.js `playerIntent` L1457-1494), against PRODUCT.md's "equal citizens" principle.
- **F4 Two unrelated "your trainer" identities.** Profile's "YOUR TRAINER" panel picks one of 23 2D Kanto portraits
  (`TRAINER_AVATARS`), used on the main-menu BATTLE card, the profile chip, the setup lineup, the loading VS cards and
  lobby rows; "3D TRAINER" opens a second "YOUR TRAINER" screen with 17 different models (src/battle/trainer.ts L12).
  Only `red` exists in both, so the arena can show Serena while the VS card says Red.
- **F5 New teams start 30 levels down.** `blankSet` makes Lv 50 sets (ui.js L41) for "+ New team" and "ADD POKEMON"; every
  CPU trainer is Lv 70-88. Nothing warns beyond small "Lv." labels on the setup lineup.
- **F6 "You" is sent as a name.** `profileName()` returns "You" when unset (ui.js L179) and `me()` sends it (online.js
  L49-53): two new players see each other as "YOU".

### Dead ends and back paths

- **F7 Team Builder always exits to the main menu.** `TeamsScene.update` / back button go to `MenuScene` (za-theme.js
  L931, L955) even when opened from the lobby's EDIT TEAMS (online.js L363, za-theme.js L1540); the lobby list watcher
  stops on exit, so the player has to navigate back and reconnect.
- **F8 No route from Setup or Results to the team editor.** `EditScene` always returns to `TeamsScene` (za-theme.js
  L1018, L1075, L1177); fixing a move between fights costs 8 clicks / 13-19 presses (table above).
- **F9 Pause cannot change settings and cannot reach the main menu.** Items are Resume, Controls, Restart, Quit to setup
  (ui.js L430-440). A wrong sensitivity means abandoning the fight.
- **F10 Offline loading has no exit.** Back is handled only `if (NET.role)` (ui.js L383); a slow load sits up to the
  12 s `R3D.ready` fallback (L387) with no way out.
- **F11 The guest's results button does nothing.** "WAITING FOR HOST" is drawn as the primary, glowing button with an
  empty action (za-theme.js L822); the guest cannot ask for a rematch.
- **F12 The host cannot choose the arena.** `hostStart` uses `pick(ARENAS)` (online.js L112); the lobby has no arena or
  weather row although offline setup has both.

### Accidental input

- **F13 CHOOSE NEXT reads fight inputs as menu input.** W/A/S/D map to menu up/down/left/right (core.js L156) with
  auto-repeat every 0.08 s once held 0.35 s (L173-176). Holding W when your Pokemon faints spins the selection at ~12 Hz;
  Space (dodge) is OK (L154) and confirms whatever is highlighted. A locked-cursor click on the KO frame can also land on
  a card hot-rect at the stale cursor position. 1-6 (the swap keys) do nothing here (ui.js L420-426).
- **F14 RESULTS accept move buttons.** After `B.endT > 1.5` (ui.js L417): pad A (move 1), Space (dodge), Enter = REMATCH;
  pad B (move 2), RMB (move 2), Backspace, Esc, P = BACK TO SETUP (core.js L153-155). "Hold to fire" means players are
  pressing exactly these at the KO.
- **F15 Value rows lie about their arrows.** A row click goes -1 left of 75% of the row width, +1 right of it
  (za-theme.js L324). The "<" glyph is drawn right of that line on short values: on Settings at 1536x864 "< 1.0 >" puts
  "<" at ~0.90 of the row, so clicking it raises sensitivity; on Setup "< Lapras >", "< Random >", "< None >" go the wrong
  way while "< Red (copy) >" and "< Pokemon Trainer Red >" go the right way. Right-click is Back everywhere (core.js
  L155), so right-clicking a value row to step it back leaves the screen.
- **F16 Resuming with Esc costs a click.** Esc grants no user activation (HTML spec), so `preUpdate` cannot re-capture
  the mouse (battle3d.ts L210) and "CLICK TO AIM" returns; Resume by click or Enter re-captures. Same after an auto-pick
  on CHOOSE NEXT (the lock is released while it is open, L208-212).

### Loading feedback

- **F17 Boot is a silent black page.** index.html holds two empty canvases on `#07070c` (src/ui/base.css); main.ts awaits
  `createRenderer` + `loadSvIndex` with no try/catch, so a browser that cannot start 3D stays black forever.
- **F18 The title fade covers the logo and the prompt.** `TitleScene.draw` paints the transition fade last (za-theme.js
  L385). In the `out` phase the fade holds at full black until the next demo pair has loaded (ui.js L78), so the title can
  sit fully black with no logo and no PRESS ENTER; reports/ui-audit/01-title.png is a fully black capture.
- **F19 CLICK TO AIM collides with the countdown.** The pill sits at VH/2 + 28 (battle3d.ts L330-332); the 3-2-1 glyph is
  210 x hudScale tall at VH x 0.42 (za-theme.js L1628). 13-countdown.png: the "3" touches the pill; 14-battle-start.png:
  "GO!" runs over it.

### Labels and discoverability

- **F20 Setup hides its own help and its main action.** `hint()` prints the selected row's description when there is one
  (za-theme.js L202), so Setup's control hint ("Click a row ... left side -, right side +", L596) never renders; Enter / A
  on a value row does nothing (runMenu only calls `act`, ui.js L132); FIGHT! is drawn exactly like the six rows above it;
  the cursor resets to row 1 on every visit, including Results > BACK TO SETUP.
- **F21 Labels.** "Champion (default)": "default" is a fifth option equal to Champion for every trainer. Weather values
  read "None" then lowercase "sun / rain / sand / snow" (ui.js L316) while the HUD says HARSH SUN / SANDSTORM. "Mouse
  sensitivity" also scales the stick (input.ts L63). Controls prints "No controller detected..." in error pink for every
  keyboard player (za-theme.js L861). Main menu reads "Profile / You". Main-menu Down from either card jumps to Profile and
  Up from Profile jumps to ONLINE (za-theme.js L416-417).
- **F22 Native prompts.** Team rename (za-theme.js L989, everyone), name entry on pad (ui.js L209 via X) and join code on
  pad (online.js L312) use `window.prompt`: off-theme, keyboard-only, and they can drop fullscreen and pointer lock.
- **F23 Results show no progress and leave the HUD up.** Only TIME / HITS / DAMAGE / MONS LEFT; nothing is recorded. The
  HUD keeps drawing under the 74% dim, so the foe's "Lv.80 LAPRAS" tag floats beside the stat cards (19-results.png).

### Quick actions

- **F24 Missing:** quick battle with the saved setup, next trainer, change team from results, random team,
  fight-with-this-team from Team Builder, edit team from Setup, change opponent without walking the list, mute key.

### Settings

- **F25 Five options in all.** Mouse sensitivity (0.2-3.0), Invert Y, Music 0-10, SFX 0-10, Fullscreen. Missing: stick
  sensitivity, FOV (camera.ts `baseFov` L29 = 62), camera distance default (the wheel zoom, camera.ts L46, is never
  saved), master and cries volume, sliders, graphics preset (renderer.ts BUDGET L26 and the dynamic scale L43-56 are
  fixed), FPS readout, flashing (on every big hit the whole picture becomes a hard black/white frame that flips to its
  negative every 1/30 s for 0.10-0.16 s: battle.js `impact()` L268, battle3d.ts L272, renderer.ts L80-83; PRODUCT.md asks
  to respect prefers-reduced-motion and nothing reads it), screen shake (camera.ts L69), colour assist, HUD size,
  menu motion, mute in background (`zaAutoPause` pauses the fight on blur, but music keeps playing).

### Online

- **F26 Invite links race boot.** online.js schedules the auto-join 600 ms after parse; `boot()` runs only after WebGPU
  init and then calls `setScene(TitleScene)` (ui.js L680). On a cold load the join scene is replaced by the title and the
  player is later yanked to "Connected" from wherever they are.

---

## 4. Tightened flow

### 4.1 Map

```
boot splash (logo + spinner, error text if 3D fails)
  v
TITLE (logo + prompt always above fades)
  v Enter / A / click
MAIN MENU  [BATTLE] [ONLINE] | Profile (trainer hub) | Team Builder | Settings     [> QUICK BATTLE  vs Blue . Normal  (F/X)]
  |                                                                                     |
  +-- BATTLE --> SETUP (cursor on FIGHT!; Enter twice = fight; Q/E opponent; T/Y edit team) --+
  |                                                                                     v
  |                                              LOADING (controls card first 3 fights, then one tip; Esc cancels)
  |                                                                                     v
  |                                              FIGHT  (bands + 3-2-1 in the same 3 s; capture prompt under the number;
  |                                                      hold H / View = controls overlay)
  |                                                 |-- Esc --> PAUSE [Resume | Settings > | Controls | Restart | Quit to setup | Main menu]
  |                                                 |-- KO --> CHOOSE NEXT (1-6 / arrows / click, input gate)
  |                                                 '-- end --> RESULTS [REMATCH | NEXT TRAINER (win) | CHANGE TEAM | SETUP]
  +-- ONLINE --> LOBBY (+ arena row for the host) -- EDIT TEAMS --> TEAMS --> back to LOBBY
  |                results: host REMATCH, guest REMATCH? (request) / host sees "wants a rematch"
  +-- Team Builder --> TEAMS (+ Random team, > FIGHT per row, + New team opens the species grid)
  '-- Settings --> tabs: CONTROLS . CAMERA . AUDIO . VIDEO . ACCESSIBILITY
```

### 4.2 Main menu (Z-A Link Play layout kept; one pill added where Z-A has "Check News")

```
 (o) MAIN MENU                                   [ > QUICK BATTLE   vs Blue . Normal     F ]
 +----------------+ +----------------+ +------------------------------------------+
 |                | |                | | Profile                                  |
 |   art          | |   art          | | Set your name                       (o)  |
 |                | |                | +------------------------------------------+
 |                | |                | | Team Builder                        (oo) |
 |    BATTLE      | |    ONLINE      | +------------------------------------------+
 |  VS A CPU      | |  PLAY OTHER    | | Settings                            (*)  |
 |  TRAINER       | |  PLAYERS       | |                                          |
 +----------------+ +----------------+ +------------------------------------------+
              Fight a CPU trainer in a real-time arena battle.                [ESC] Back
```

### 4.3 Battle setup

```
 (x) BATTLE SETUP                                                     [avatar  You  >]
 +- Your team            < Red (copy) > -+   +- ARENA ------------------------------+
 |  Goes out first         < Lapras >    |   |  RANDOM ARENA                        |
 |  Opponent       Q < Champion Blue > E |   +--------------------------------------+
 |  Difficulty             < Normal >    |   | YOU  [trainer][6 head-cams]  [T EDIT]|
 |  Arena                  < Random >    |   |                                      |
 |  Weather                < None >      |   | BLUE . CHAMPION  [6 head-cams][trnr] |
 |  Levels              < As built >     |   | 3W 1L vs Blue (Normal) . best 1:42   |
 +=======================================+   +--------------------------------------+
 ||  > FIGHT!                  [Enter]  ||   <- filled cyan + glow even unselected; cursor starts here
 +=======================================+
   Your team Lv 80-88 . Blue Lv 70-77                                       [ESC] Back
```

### 4.4 Loading (first 3 fights; later the panel shrinks to one TIP line)

```
                 [YOU]        VS        [BLUE]
                          LUMIOSE PLAZA
                            LOADING
              [########################..........]  72%
   +- HOW TO FIGHT ---------------------------------------------------------+
   |  [W][A][S][D]  Move              [mouse]  Aim (click to capture)       |
   |  [LMB][RMB][Q][E]  Moves 1-4: hold to fire the moment they are ready   |
   |  [SPACE]  Dodge-jump             [1]-[6]  Swap                         |
   |  [TAB]  Lock-on    [wheel] Zoom  [ESC] Pause   [H] Show this mid-fight |
   +------------------------------------------------------------------------+
                                                                      [ESC] Cancel
```
Pad and touch get their own rows (same source as the Controls page, see R4).

### 4.5 Pause

```
 ===================================== PAUSED =====================================
      +- Resume -----------------+        +- CONTROLS -------------------------+
      |  Settings  >             |        |  Move WASD      Aim mouse          |
      |  Controls                |        |  Moves LMB RMB Q E   Dodge SPACE   |
      |  Restart                 |        |  Swap 1-6   Lock TAB   Zoom wheel  |
      |  Quit to setup           |        |  Mega F (when offered)             |
      |  Quit to main menu       |        +------------------------------------+
      +--------------------------+
 Settings > swaps the list in place: Camera sensitivity <1.0>, Invert Y, Field of view <62>,
 Music [#####.....], Sound effects [#######...], Back.  Esc in the sub-list returns to the main list.
```

### 4.6 Results

```
 ===================================== VICTORY =====================================
                                 Blue was defeated!
          [ 0:24 TIME ] [ 12 HITS ] [ 1,840 DAMAGE ] [ 4 / 6 LEFT ]
          YOUR TEAM  [Lapras ###.] [Snorlax X] [Venusaur ####] [Charizard ##..] [...]
          vs Blue . Normal: 4W 1L . best 0:24  NEW BEST
     [ > REMATCH ]   [ NEXT: LANCE > ]   [ CHANGE TEAM ]   [ SETUP ]
                   [Enter] rematch   [ESC] setup                (HUD hidden underneath)
```

### 4.7 Settings (Z-A tab header: L / R glyphs either side, as the Rewards / Requests header)

```
 (*) SETTINGS
      [Q]  CONTROLS   CAMERA   AUDIO   VIDEO   ACCESSIBILITY  [E]
      +- Camera sensitivity (mouse)                  < 1.0 > -+
      |  Camera sensitivity (stick)                  < 1.0 >  |
      |  Invert camera Y                             < Off >  |
      |  Field of view                               < 62 >   |
      |  Camera distance                         < Default >  |
      |  Lock-on                                  < Toggle >  |
      |  Screen shake                              < 100% >   |
      |  Reset this tab                                       |
      +-------------------------------------------------------+
             How fast the camera turns with the mouse.                    [ESC] Back
```

---

## 5. Recommendations

Shared plumbing used by several items (add once, near the top of za-theme.js "scenes" section):
- `ZA.prev`: set inside the existing `setScene` wrapper (L289) before switching, so a scene can learn where it was
  opened from.
- `zaFirstRun()`: `STORE.get('setup', null) === null`.
- `window.OPTS`: one object read by both za-theme.js and TS (declare it in src/game/globals.d.ts), loaded from STORE at
  script load and written on change, for the settings in R7.
- `zaControlRows(kind)`: the rows array now inline in `ControlsScene.draw` (L841-846), moved into a function so the
  Controls page, the loading card, the pause panel and the hold-H overlay show one source of truth.
- A release gate helper: `zaGate(obj, minAge)` returns true while any fight input is still held or `minAge` seconds have
  not passed since `obj` was first seen. Fight inputs: `KEYS.KeyW/A/S/D`, `Space`, `ShiftLeft`, `MOUSE.down`,
  `MOUSE.downR`, `INPUT.held('A'/'B'/'X'/'Y'/'LB'/'RB')`, `Math.hypot(INPUT.mx, INPUT.my) > 0.3`.

### R1. Input gate on CHOOSE NEXT and RESULTS (F13, F14)
- Files: public/ui/za-theme.js `BattleScene` wrapper (L771-833).
- Change: wrap `sc.update`. While `B.choose` (any role) and the gate is up (0.35 s and all fight inputs released): clear
  `INPUT.menu` and set `INPUT.prev.OK = INPUT.cur.OK; INPUT.prev.A = INPUT.cur.A` so `okHit()` cannot fire; register the
  card `hot()` rects (L788) only once the gate is down. After that, `INPUT.hit('S1'..'S6')` selects that slot if it is not
  fainted and calls `confirmChoose()`; arrows / click / Enter keep working; WASD never navigate this overlay (same guard
  the species grid uses, za-theme.js L1230). Under "AUTO-PICK IN n" add one hint row: `[<][>] choose  [Enter] send out
  [1]-[6] quick pick`. On RESULTS (`B.over`, offline and online): same gate with 0.6 s after the buttons appear;
  REMATCH only from Enter / pad A / click, BACK only from Esc / pad B / Backspace / click (drop Space and RMB here);
  register the button `hot()`s (L826) only after the gate.
- Why: fight buttons are menu buttons in core.js; "hold to fire" guarantees they are down at the KO.
- Verify: QA stepping (as tools/qa-harness.js): start an offline fight, `KEYS.KeyW = true`, set the active mon's hp to 0,
  step 120 frames: `B.choose.sel` unchanged; release W, `KEYS.Digit3 = true` for one frame: slot 3 is out. End a fight
  with `MOUSE.downR` held and re-pressed at `B.endT = 1.6`: still on results.

### R2. First fight: not a Champion mirror (F1, F21)
- Files: za-theme.js, a new wrapper of `SetupScene.enter` (original ui.js L306) beside the items wrapper (L1644).
- Change: when `zaFirstRun()`: `st.opp = 1` (Blue, Lv 70-77, so the default Red (copy) at Lv 80-88 is favoured),
  `st.diff = 2` (Normal), `st.arena = -1`. Difficulty value: show the four real tiers and mark the trainer's own with a
  suffix, e.g. "Champion (Blue's own)", instead of a separate "default" entry; keep `st.diff` indices as they are so saved
  setups still load. Returning players keep whatever they saved.
- Why: a new friend's first minute is currently the hardest AI in the game, in a mirror match.
- Verify: delete localStorage `pokearena3d.setup`; Main menu > Battle: Opponent Blue, Difficulty Normal; with a saved
  setup the rows are unchanged.

### R3. Setup gets you to FIGHT! (F20, F24)
- Files: za-theme.js `SetupScene.draw` (L584-597) and phone draw (L869-895); new `SetupScene.update` wrapper (original
  ui.js L332); the `SetupScene.enter` wrapper from R2.
- Change: (1) `enter` sets `st.sel = 6` (FIGHT!) on every visit. (2) Draw FIGHT! as the primary action: fill
  `rgba(30,130,210,0.92)` with the cyan glow even when not selected, 1.25x row height, 10 x S() gap above it, the Enter /
  A glyph at its right edge (the `icon()` key faces already in za-theme.js). (3) Enter / A on a value row moves the cursor
  to FIGHT! with the usual blip; on FIGHT! it fights. (4) Pad Start fights from any row: `INPUT.hit('START') &&
  !KEYS.Escape && !KEYS.KeyP` (START also carries Esc and P, core.js L153). (5) Q/E and LB/RB (`TABL`/`TABR`, core.js
  L158) step the opponent from any row; draw small Q / E key caps either side of the opponent value. (6) Print the level
  comparison line under the lineup ("Your team Lv 80-88 . Blue Lv 70-77") in `ZA.mute`, gold when your average is 10+
  levels lower.
- Why: most visits are "fight again"; keyboard and pad currently need Down x6 and Enter does nothing on six of seven rows.
- Verify: Results > BACK TO SETUP > Enter starts loading; E changes the opponent with the cursor still on FIGHT!;
  screenshot at 1536x864 and 1920x1080: FIGHT! reads as the primary action, nothing overlaps the lineup.

### R4. Teach the controls where everyone passes (F2, F3)
- Files: za-theme.js `LoadingScene` wrapper (L490-509), `ControlsScene.draw` (L836-865, rows factored into
  `zaControlRows`), the HUD fade wrapper (L1656-1667), a new `startBattleA` wrapper (ui.js L359 is a global function
  declaration, reassignable the same way `LoadingScene` is at L489); src/battle/camera.ts for pad zoom.
- Change: (1) Count fights: the `startBattleA` wrapper increments `STORE 'fights'` for non-demo fights. (2) Loading:
  below the bar, a `zaGlass` panel "HOW TO FIGHT" with `zaControlRows(INPUT.usingPad ? 'pad' : zaTouch() ? 'touch' :
  'pc')` in two columns while `fights < 3`; afterwards one "TIP" line picked when the LoadingScene is created. Candidate
  tips, each to be checked against the sim before shipping: hold a move to fire on cooldown; lasers that meet clash and
  push; Tab / R3 lock-on aims at the body; a KO gives a free swap (`freeSwap`); tall grass hides you (`insideGrass`); the
  wheel zooms; Esc frees the mouse and pauses offline fights. (3) Hold H (keyboard; also F1 with `preventDefault`) or pad
  View (`INPUT.held('BACK')`, unused in fights) draws the same card at 85% over the fight without pausing. (4) First 3
  fights: a "TAB lock on" chip under the crosshair and "ESC pause" beside the clock. (5) Controls page: add "Zoom" (mouse
  wheel / D-pad up-down) and "Show controls" (H / View) rows; bind D-pad up/down to `camera.zoom` (camera.ts L46) so the
  pad can zoom.
- Why: the loading screen is the only screen on every route into a fight, including invite links, and it is idle time.
- Verify: clear `pokearena3d.fights`, play 4 fights (CPU, host, guest): card on 1-3, tip on 4; hold H mid-fight: card
  shows and `B.time` keeps advancing.

### R5. Back paths: Team Builder and the editor return to their origin (F7, F8)
- Files: za-theme.js `setScene` wrapper (L289), a wrapper of `TeamsScene.enter` (ui.js L497, keep its music call),
  `TeamsScene.update` (L927-932) and draw back button (L955), `EditScene` (L981-1037, returns at L1018, L1075, L1177),
  `zaLineup` (L571-581) for the button.
- Change: in the `TeamsScene.enter` wrapper: `if (ZA.prev === OnlineScene || ZA.prev === SetupScene) this.back =
  ZA.prev; else if (ZA.prev === MenuScene) this.back = null` (returning from `EditScene` or `CopyScene` keeps it). Back
  goes to `this.back || MenuScene`. `EditScene = function (ti, back)`: every `setScene(TeamsScene)` becomes `setScene(back || TeamsScene)`.
  Setup: T (keyboard), Y (pad) or an "EDIT" `zaBtn` with `ph-pencil-simple` at the right end of the YOU row header opens
  `EditScene(st.team, SetupScene)`. Results get CHANGE TEAM (R10) with the same call.
- Why: today the lobby's EDIT TEAMS drops you at the main menu, and Setup has no way to the editor at all.
- Verify: Online > EDIT TEAMS > Esc lands on Online with "Connecting to the lobby list" then lobbies; Setup > T >
  change a move > Esc > Setup with `savedTeams()[st.team]` holding the new move.

### R6. Pause: settings in place, controls at a glance, a way home (F9, F16)
- Files: za-theme.js `BattleScene` wrapper: replace `sc.pauseItems` offline; draw additions in the pause block
  (L800-807); `sc.update` wrapper.
- Change: rebuild the offline list as Resume, Settings >, Controls, Restart, Quit to setup, Quit to main menu, with its
  own arm logic. Do not splice into the original: its `ask(i, ...)` arm indices are positional (ui.js L433) and `update`
  clears the arm whenever `arm !== sel` (L410), so inserting a row breaks both confirmations. Settings > sets
  `pause.sub = 'settings'` and the same `drawMenu` shows `zaSettingsRows('quick')` (camera sensitivity, invert Y, FOV,
  music, SFX) plus Back; in the sub-list Esc / B returns to the main list (consume the hit before the original resumes,
  L412: `INPUT.prev.BACKK = INPUT.prev.START = true`). Draw a `zaGlass` controls panel right of the menu from
  `zaControlRows`. Under Resume's description add "Click or Enter re-captures the mouse" when `!INPUT.usingPad`.
- Why: tuning sensitivity or volume should not cost the fight; the pause overlay is half empty (17-pause.png).
- Verify: Esc mid-fight > Settings > sensitivity 1.0 to 1.4 > Esc > Resume: `LOOK.sens === 1.4`, `B.time` continues from
  the paused value; Restart and Quit still need two presses.

### R7. Settings: tabs and the missing options (F25)
- Files: za-theme.js `SettingsScene.items/draw` (L446-459) plus a `SettingsScene.update` wrapper for Q/E, LB/RB tab
  switching; src/game/input.ts (stick sensitivity), src/battle/camera.ts (FOV, distance, shake), src/battle/battle3d.ts
  (flashing, lock-on mode), src/engine/renderer.ts + src/r3d.ts (graphics preset, FPS), za-theme.js (audio, HUD size,
  colour assist, menu motion). Full row list in section 6.
- Change: a tab header drawn like the Z-A Rewards / Requests header (L / R glyph either side, current tab in white, the
  others in `ZA.mute`); `drawMenu` rows per tab from `zaSettingsRows(tab)`; "Reset this tab" at the bottom of each.
  Sliders for every volume (R8). Every value persists through STORE.
- Why: a PC action game with free aim needs FOV, a stick/mouse split and a flashing option; the full-screen black/white
  impact strobe (flips every 1/30 s) is the one item here that matters for safety, not taste.
- Verify: each row changes its live value and survives a reload; Flashing Off: a charged hit shows no inverted frames
  (capture 10 frames around `impact()`).

### R8. Value rows behave like their arrows (F15)
- Files: za-theme.js `drawMenu` (L306-343); update wrappers of Setup, Settings and the pause.
- Change: after a row's `hot()`, register two more `hot()`s over the "<" and ">" glyphs (they win because `resolveHot`
  scans last-first, core.js L192): "<" calls `it.cycle(-1)`, ">" calls `it.cycle(1)`; a click on the row body calls
  `it.cycle(1)`. Right-click over a value row calls `it.cycle(-1)` and swallows that frame's Back (`INPUT.prev.BACKK =
  true` in the scene's update wrapper when `MOUSE.hitR` is over `state.geo` rows); right-click elsewhere stays Back. Rows
  with `it.slider = { get, set, min, max, step }` draw a `zaBar` track in the value area; click or drag sets the value
  from the pointer, left/right still step.
- Why: the arrows are the only affordance and today half of them go the wrong way.
- Verify: Settings at 1536x864: click "<" on sensitivity 1.0 gives 0.9; right-click the row gives 0.8 and stays on
  Settings; right-click empty space goes back.

### R9. Boot and title never show an empty black screen (F17, F18)
- Files: index.html, src/ui/base.css, src/main.ts, za-theme.js `TitleScene.draw` (L367-386) and a `window.BOOT` wrapper.
- Change: index.html gets `<div id="boot">` with "POKEARENA 3D" in the splash face and a CSS spinner on the menu
  gradient (`#0b79c4` to `#083278`, as `zaBuildBg` L177); main.ts wraps `createRenderer` in try/catch and writes
  "3D could not start (reason). A current Chrome or Edge is needed." into `#boot`; the za-theme BOOT wrapper removes
  `#boot` before calling the original. Title: paint the fade right after the scene layer (move L385 up to follow L370),
  before the gradients, logo and prompt; while `mode === 'out' && fade >= 1 && !nextReady` paint `bgFill()` instead of
  flat black.
- Why: first impression; a failed 3D start currently gives no message at all.
- Verify: DevTools network "Slow 4G", reload: splash on first paint, title appears without a black frame; force
  `navigator.gpu` off and WebGL off: the splash shows the message.

### R10. Results: clean, with progress and next steps (F23, F24)
- Files: za-theme.js results block (L808-830), HUD fade wrapper (L1656-1667), STORE 'record'.
- Change: (1) add `(B.over && B.endT > 0.8)` to the wrapper's `cine` condition so the HUD and its head-cam fade out under
  the results, the same way they fade for the Mega cutscene. (2) A team row under the stat cards: six portraits with an HP
  sliver or a fainted mark, and KOs per Pokemon if the sim exposes them (otherwise HP only). (3) Once per fight
  (flag on `sc`), offline only: `record['<trainerId>:<tier>'] = { w, l, best }`; show "vs Blue . Normal: 4W 1L . best
  0:24" and a "NEW BEST" tag. (4) Offline buttons: REMATCH (primary), NEXT: <name> (wins only: `SetupScene.st.opp =
  (opp + 1) % TRAINERS.length; SetupScene.go()`), CHANGE TEAM (`setScene(EditScene(SetupScene.st.team, SetupScene))`),
  SETUP; online keeps REMATCH / LEAVE plus R12. (5) Setup's opponent row shows the same record in `ZA.mute` after the
  name.
- Why: the result is the moment players decide what to do next; today it offers two choices and no memory.
- Verify: win a fight: HUD gone, "1W 0L"; NEXT goes straight to loading with the next trainer; CHANGE TEAM > Esc lands on
  Setup with the cursor on FIGHT!.

### R11. QUICK BATTLE on the main menu (F24)
- Files: za-theme.js `MenuScene.draw` (L422-444), `MenuScene.update` (L412-421).
- Change: a pill right-aligned over the list column, between the header and the cards (the place of Z-A's "Check News"):
  play glyph, "QUICK BATTLE", sub-line "vs Blue . Normal . Random arena" from the saved setup (or the R2 defaults), and the
  F / X key face. Action: `Object.assign(SetupScene.st, STORE.get('setup', firstRunDefaults))`, clamp `st.team` and
  `st.lead` (`go()` indexes `savedTeams()` directly, ui.js L321; only `items()` clamps, L309), then `SetupScene.go()`.
- Why: returning players go title > menu > setup > FIGHT! every session; the saved setup already has everything.
- Verify: Main menu > F: loading screen with the saved matchup; first run: Blue / Normal.

### R12. Online loose ends (F6, F11, F12, F26)
- Files: za-theme.js: wrapper of `onData` (online.js L73), replacement of `hostStart` (L111-119), wrappers of
  `onlineRematch` (L472) and `window.BOOT`; the results block (L822); `OnlineScene.enter/draw` (the desktop draw is
  generated: wrap it and draw one extra row). All of these are function declarations or object properties, so they can be
  reassigned from za-theme.js; `me()` (online.js L49) and `profileName()` (ui.js L179) are `const` arrows and cannot.
- Change: (1) Guest results: the inert "WAITING FOR HOST" becomes "REMATCH?" which sends `{ t: 'again' }` and then reads
  "ASKED"; the `onData` wrapper on the host sets `NET.again = true`, the host's REMATCH shows "<name> wants a rematch",
  the `onlineRematch` wrapper clears it. Unknown message types are ignored by older clients, so `ONLINE.VERSION` can stay 3.
  (2) Host arena: an ARENA cycle row (Random + 8) in the lobby's HOST A MATCH panel stored in `OnlineScene.st.arena`;
  `hostStart` is replaced by a copy of its 8 lines that reads it instead of `pick(ARENAS)` (the guest already receives the
  index in `start.ai`). (3) Invite race: `const b0 = window.BOOT; window.BOOT = () => { const keep = NET.role ? SCENE :
  null; b0(); if (keep) setScene(keep); }` keeps an in-progress join on screen (cleaner long-term: a tools/import-ui.mjs
  patch that runs the AUTOJOIN block from `boot()`). (4) Name: on the first Online visit with no `playerName` saved, open
  the name entry (R15) prefilled with the portrait's name (e.g. "Red"); the name has to come from STORE because the
  senders are `const`.
- Verify: two browser tabs: guest REMATCH? shows the host badge; host arena choice reaches both; `?join=CODE` with
  "Slow 4G": the status screen is never replaced by the title.

### R13. Team quick actions and the level gap (F5, F24)
- Files: za-theme.js `TeamsScene.items/draw` (L919-956), `SetupScene.items` wrapper (L1644), a `SetupScene.go` wrapper.
- Change: (1) "+ Random team": six distinct species from the species grid's list (same filter as L1209-1210),
  `blankSet(id)` each, level = rounded average of the current setup opponent's team. (2) Per team row, a small "> FIGHT"
  `zaBtn` left of DELETE: sets the saved setup's `team = i` and opens Setup (cursor on FIGHT!). (3) "+ New team" opens
  `SpeciesPicker(edit, 0)` directly instead of the editor with a placeholder Bulbasaur. (4) Optional Setup row "Levels":
  As built / All Lv 50 / All Lv 100, applied in the `go` wrapper to cloned sets of both sides (never written back).
- Why: a homemade team is 30 levels under every CPU trainer by default.
- Verify: Teams > + Random team: 6 species at the opponent's level; Levels All Lv 50: the loading VS and the fight HUD read
  Lv.50 on both sides; the saved team is unchanged.

### R14. Loading cancel and the countdown prompt (F10, F19)
- Files: za-theme.js `LoadingScene` wrapper (L490-509), src/battle/battle3d.ts `overlay()` (L329-333).
- Change: offline, Esc / B / the Back corner before `sc.started` returns to Setup. Leaving the scene is enough: only
  `LoadingScene.update` calls `startBattleA` (ui.js L386), so nothing starts behind Setup. `Battle3D.load` has no cancel;
  it finishes in the background (its species and warm-up land in the caches the next load reuses, and the
  `mine === this.arenaP` guard at battle3d.ts L91-92 already lets a newer arena win). During `B.countdown > 0` draw the
  capture pill at VH x 0.68 and word it "CLICK TO CAPTURE THE MOUSE"; after GO it returns to its current place.
- Verify: Esc mid-load returns to Setup and the next FIGHT! loads normally (also with a different arena picked right
  away); 1536x864 captures at 3 and GO!: no overlap.

### R15. No native prompts (F22)
- Files: za-theme.js: `EditScene.rename` (L989), overrides of `ProfileScene.rename` (ui.js L209) and
  `OnlineScene.editCode` (online.js L312).
- Change: keyboard: type straight into the team name in the editor header (the Profile `onKey` pattern, ui.js L201-207,
  with a caret and a 24-character counter). Pad: a `zaKeyboard(title, value, max, charset, onDone, back)` scene: a 10 x 4
  glass key grid plus DEL / SPACE / OK, A types, X deletes, Start confirms, B cancels; used for names, team names and the
  5-character join code (charset `ONLINE.CHARS`).
- Verify: with only a pad: rename a team, set a name, join by code.

### R16. One trainer identity, ready for the creator (F4)
- Files: za-theme.js Profile wrappers (L1502-1514), phone Profile draw (L1416-1446), `TrainerScene.pick` (L1459).
- Change: Profile's left panel shows the chosen 3D trainer on the turntable (`R3D.trainer`, as TrainerScene L1476) with
  the name under it; "Portrait" (the 2D card used on VS cards and lobby rows) becomes a secondary choice with "Match my
  trainer" as its first entry; picking a 3D trainer whose id is in `TRAINER_AVATARS` sets that portrait too. Keep Profile
  as the single hub so the planned part-by-part trainer creator replaces the turntable panel and can be offered on first
  run without new navigation.
- Verify: pick a 3D trainer: Profile, Setup lineup trainer tile and the loading VS card all show the same person where a
  portrait exists.

### R17. Battle start like Z-A, no extra wait
- Files: za-theme.js `zaCountdown` (L1620-1641); src/battle/battle3d.ts `preUpdate` (L215, `camera.orbit` already drives
  the title demo).
- Change: on a fresh load (not rematch / restart), the first second of the existing 3 s countdown shows two huge `zaSplash`
  bands scrolling in opposite directions ("<NAME> VS <TRAINER>" and the arena name), as in za_battleclub-wildzone3.jpg,
  over a short orbit of the arena; then the behind-the-back camera, "2", "1", GO. Any key skips to "2".
- Verify: capture at countdown 2.6 s: bands + orbit; Restart and Rematch start at "3" with the normal camera.

### R18. Labels and navigation batch (F21)
- Files: za-theme.js items wrapper (L1644), `ControlsScene.draw` (L861), `MenuScene.draw/update` (L412-444), `zaToast`
  (L910-916).
- Change: weather values None / Harsh sun / Rain / Sandstorm / Snow (the HUD's words, L640); "Mouse sensitivity" renamed
  "Camera sensitivity" until R7 splits it; the controller line in `ZA.mute`: "Controller: none connected (optional)";
  main-menu Profile sub-line "Set your name" while unset; main-menu Up/Down on the cards do nothing, Right from ONLINE goes
  to the list row level with it; `zaToast(s, ok)` cyan variant for "Copied Red's team", "Team deleted", "Saved"; results
  hint words in the same case as the buttons.

### R19. Audio quick actions
- Files: za-theme.js next to `zaAutoPause` (L1647-1653).
- Change: M during a fight or pause toggles mute (a toast; never while a text field is active, so only when
  `SCENE.battle`); "Mute in background" (R7, default on): `visibilitychange` pauses `AUDIO.music` and resumes it on return.

---

## 6. Settings spec

| Tab | Row | Values (default) | STORE key | Hook |
|---|---|---|---|---|
| CONTROLS | Controls page | opens `ControlsScene` | - | exists |
| CONTROLS | Show controls in battle (H / View) | On / Off (On) | `ctlHint` | R4 overlay |
| CONTROLS | Key bindings (later) | per action | `binds` | capture-phase keydown in za-theme.js that sets `KEYS[mapped]` and stops the original; M effort |
| CAMERA | Camera sensitivity (mouse) | 0.2-3.0, 0.1 (1.0) | `sens` | `LOOK.setSens`, input.ts L33 |
| CAMERA | Camera sensitivity (stick) | 0.2-3.0, 0.1 (1.0) | `stickSens` | input.ts `pollLook` L63 uses it instead of `s` |
| CAMERA | Invert camera Y | Off / On (Off) | `invertY` | exists |
| CAMERA | Field of view | 50-80, 2 (62) | `fov` | camera.ts `baseFov` L29, read each frame from `OPTS` |
| CAMERA | Camera distance | Near 0.8 / Default 1.0 / Far 1.3 | `camZoom` | camera.ts `zoom` L30 initial value; wheel changes saved (debounced) |
| CAMERA | Lock-on | Toggle / Hold (Toggle) | `lockMode` | battle3d.ts L217: Hold sets `camera.locked` from the held state |
| CAMERA | Screen shake | 0 / 25 / 50 / 75 / 100% (100) | `shake` | camera.ts L69 multiplies `sh` |
| AUDIO | Master volume | slider 0-10 (10) | `vol.master` | za-theme.js wrap of `AUDIO.play` and music volume |
| AUDIO | Music | slider 0-10 (4.5) | `vol.music` | exists |
| AUDIO | Sound effects | slider 0-10 (7) | `vol.sfx` | exists |
| AUDIO | Pokemon cries | slider 0-10 (10) | `vol.cry` | wrap `AUDIO.cry` (core.js L101) |
| AUDIO | Mute in background | On / Off (On) | `muteBg` | R19 |
| VIDEO | Fullscreen | Off / On | - | exists |
| VIDEO | Graphics | Auto / Performance / Quality (Auto) | `gfx` | renderer.ts: Auto = today; Performance = BUDGET 1280x720, scale floor 0.5; Quality = BUDGET 2560x1440, `autoScale` off. Expose `R3D.setQuality` (src/r3d.ts) |
| VIDEO | Show FPS | Off / On | `fps` | renderer.ts `autoScale` already measures fps (L48): expose it, draw top-left in `ZA.mute` |
| ACCESSIBILITY | Flashing effects | Full / Reduced / Off (Full; Reduced when `prefers-reduced-motion`) | `flash` | battle3d.ts L270-272: Reduced = flash x 0.4 and no impact strobe; Off = both 0 |
| ACCESSIBILITY | Colour assist | Off / On | `cvd` | foe accents move from pink to amber (callout fill za-theme.js L753, foe HP bar L742, `ZA.pink` row marks, lock-on ring battle3d.ts L308-318); `zaBar` HP bars get notches at 50% and 20%. Type colours stay canonical; type glyphs already carry the type |
| ACCESSIBILITY | HUD size | 80-130%, 10 (100) | `hudScale` | multiply `zaHudS()` (za-theme.js L610) |
| ACCESSIBILITY | Menu motion | Full / Reduced (from `prefers-reduced-motion`) | `motion` | `drawMenu` slide-in (L323), main-menu card entrance (L427-435), title speed lines (ui.js L93-96) |

---

## 7. Verification plan (re-run after each batch)

Use the dev page with frame stepping as tools/qa-harness.js does (`PRE_UPDATE`, `SCENE.update`, `SCENE.draw`, snaps via
`/__bake`), captures at 1536x864 and 1920x1080 like reports/ui-audit/, and one pass on a phone-sized window (`zaC()`).

| # | Flow | Pass condition |
|---|---|---|
| V1 | First run (clear `pokearena3d.*`): load > title > menu > Battle > FIGHT! | splash, never a black title; Blue / Normal; cursor on FIGHT!; controls card on loading; 3 inputs + capture |
| V2 | Rematch x3 | 1 input each; no rematch or exit from Space / RMB / pad A / B held across the KO |
| V3 | Win > NEXT TRAINER; lose > SETUP > E > Enter | 1 input; 3 inputs |
| V4 | Results > CHANGE TEAM > edit a move > Esc > Enter | back on Setup, cursor on FIGHT!, new move in the fight |
| V5 | Pause > Settings > sensitivity / FOV / music > Resume | values live and saved; fight time continues |
| V6 | Choose next with W held and Space mashed; with 1-6 | no spin, no random confirm; 1-6 send out that slot |
| V7 | Online host + guest in two tabs; guest REMATCH?; host arena | badge on host; chosen arena on both |
| V8 | `?join=CODE` with network throttling | join status never replaced by the title |
| V9 | Pad only, whole loop incl. team rename and join code | no keyboard or mouse needed anywhere |
| V10 | Keyboard only (plus the capture click) | no screen needs the mouse except the capture |

---

## 8. Notes for other workstreams

- Adventure mode: when it lands, keep the Z-A Link Play layout (two art cards + three rows) by giving the first card to
  ADVENTURE and folding BATTLE and ONLINE into one VERSUS card with an in-card choice, or moving ONLINE to a row; the
  QUICK BATTLE pill stays. First-run onboarding (name, trainer, first fight) then belongs to the adventure intro.
- Trainer creator: R16 makes Profile the single entry point, so the creator replaces one panel instead of adding a screen.
- HUD work (battle log like za_battles.jpg, choose-next type matchups) is outside this audit; R1 and R10 only touch the
  overlays' input and visibility.
- PRODUCT.md is stale and contradicts the current direction: it still lists the rejected "modern fighting game" UI
  direction under Brand Commitments, a 12-species roster, one arena and "Adventure mode is out of scope". Agents that read
  it (the impeccable skill does) will design against the user's decisions; update it to the Z-A direction, the full
  roster and 8 arenas.
