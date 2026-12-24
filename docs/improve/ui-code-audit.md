# UI code audit: `za-theme.js` and the scenes it wraps

Written 2026-12-24 against `0c8b6836` plus the working tree. Lane UI was writing VISUAL-PLAN K1.0 into
`public/ui/za-theme.js` during the audit (the KIT section: `zaFrame`, `zaCursor`, `zaSlabPath`, `zaFit`, `zaRow`,
`zaPrimaryBar`, `zaDesc`, `zaPrompts`; the new `drawMenu`, `hint`, `backButton`, `zaBtn`, `zaToastDraw`, `zaHeader`,
the grounds). Functions are named, not numbered. Every finding was re-checked against the file as it stood at the end.
Nothing was run in the game and no code was changed.

**Scope.** `public/ui/za-theme.js` end to end, `public/ui/za-theme.css`, `index.html`, `src/ui/base.css`, and the
generated code it wraps or leans on: `core.js` (`INPUT.poll`, `resolveHot`, `resize`), `ui.js` (`runMenu`,
`BattleScene`, `ProfileScene`, `SetupScene.items`, `CopyScene`), `online.js` (`OnlineScene`, `uiBtn`, `uiNav`),
`teambuilder.js` (`itemIcon`, `searchKeys`), `render.js` (`drawBattle`, `drawBattleOverlay`), `touch.js`, and
`public/sim/battle.js` `playerIntent` where menu input meets the fight.

**How the numbers were made.** The overlap and overflow checks re-implement each function's geometry at 1366×768,
1536×864, 1920×1080, 2560×1440 and two phones (844×390, 667×375). Text widths are real advance widths from
`public/assets/ui/fonts/mplus-700.woff2` (the face `ZA.fB` resolves to until K1.2) and `mplus-800.woff2`. Names come
from `public/sim/dex.js` (971 pickable species, 95 Mega and Primal forms, 827 moves), `public/ui/world3d.js`
(11 trainers, 8 arenas) and the 17 3D trainers in `src/battle/trainer.ts`. u is the frame unit (`zaFrame().u`),
s is `S()`.

**Not repeated here.** These are owned elsewhere; this doc only adds to them:
- **VISUAL-PLAN:** tokens, the kit, the glow budget and the generic glows, the grey-portrait cache (`zaPortraitAs`),
  per-frame lerps (tells R8), case and copy, wrong-device glyphs, the `uiBtn` pulse.
- **bug-audit:** B01 (a throw stops the loop), B04 (keys stick on blur), B05, B09 (saved data), B13 (phantom pads,
  unplugging), `STORE.get` every frame, a DPR change without a resize.
- **flow-audit:** R1 (input gate *into* choose-next and results), R3, R8 (value-row arrows, RMB on rows), R14, R15
  (`window.prompt`).

---

## 1. Fix list

Ranked by impact over effort. **Pkg** is the VISUAL-PLAN package that owns the function (§3.2).
- **Impact:** H = most players meet it, or the next package builds on the defect; M = one screen or a narrower case;
  L = polish.
- **Effort:** S ≤ half a day.

| # | Fix | Pkg | Impact | Effort | Function(s) |
|---|---|---|---|---|---|
| 1 | HUD alpha is assigned, not multiplied. The Mega fade (and K2's merged HUD fade) fades only the left card; the palette, rings, foe tag and banners pop | H (K2 depends on it) | H | S | `drawHUD` |
| 2 | The press that resumes a paused fight fires a move: LMB or pad A fires Move 1, pad B or RMB fires Move 2 | K2 seam, used by E | H | S | `INPUT.poll` wrapper; the pause branch of `BattleScene.update` (`zaBattleUpdate`), `pauseItems` |
| 3 | Online join code: Esc while typing leaves Online; a second Backspace leaves Online; the code is lost | M | H | S | `OnlineScene.onKey` and `update` wrappers |
| 4 | A disabled control passes its click to the row under it. In the editor, the greyed ▲ on Move 1 (or ▼ on the last move) opens the Move picker. VISUAL-PLAN §2.4's "no hot rect" spreads the pattern | K1 (+B) | H | S | `zaBtn`; §2.4; `zaEditDraw` |
| 5 | `drawMenu` scrolls only on phones. Teams leaves the content box at 7 teams and runs under Back and off the screen at 9 | K1 | H | S-M | `drawMenu` (`TeamsScene.draw` reads `geo`) |
| 6 | `drawMenu` sizes rows in s and type in u. At 2560×1440, Setup values ellipsize ("Hoenn Champion…") | K1 | M | S | `drawMenu`, `zaRow` |
| 7 | Mouse wheel on value rows: toggles flip on every notch (Invert camera Y; Fullscreen exits); trackpads move volumes 5 steps a frame; the direction is the opposite of the editor's | K1 (+M) | M | S | `drawMenu` wheel handlers, `zaRow` kinds, `settingsItems` |
| 8 | Moving the mouse never leaves pad mode: no hover, no hover tick, pad glyphs until a click | K2 | M | S | new `mousemove` seam beside the `resolveHot` override |
| 9 | Press feedback is not wired: `state._press` is never set and actions fire on mousedown. The planned +110 ms act needs an input lock | K1 | M | S | `drawMenu`, a `runMenu` wrapper, `zaPrimaryBar` |
| 10 | The prompt slot ignores Back's width: "Close lobby", "Leave match" and "Back to setup" overlap the prompts by 26-74u | K1 | M | S | `backButton`, `hint`, `zaPrompts` |
| 11 | `zaBtn({ on })` is now the white slab, so the 3D trainer, species grid and move list each show two white slabs | K1 | M | S | `zaBtn` |
| 12 | The editor removes a Pokémon at once (X, Delete, the hover trash); Teams arms first; Esc on an armed team leaves the screen | B | M | S | `EditScene`, `zaEditDraw`, `TeamsScene.update` |
| 13 | HUD overlaps: LOCKED sits on the bottom move's name; the right move's name runs into the MEGA ring; on phones, the centre prompt sits on the DODGE button and the A pill | H | M | S | `drawHUD` (`zaMoves` when rebuilt) |
| 14 | Setup's arena description runs off the screen (7 of 8 arenas at 1366-1920) | P | M | S | `SetupScene.draw` (desktop) |
| 15 | Fullscreen from a pad fails silently (a pad press is not a user activation) | M | M | S | `SettingsScene.items` `toggleFs` |
| 16 | Move and item lists: sort and type filter work only on a pad (X, Y, LT, RT) | B | M | S | `SearchList`, `zaPickKeys` |
| 17 | Text is measured every frame: `zaFit` is a linear loop of `measureText`, `zaWrap` measures word by word, `zaFrame` allocates on every call | K1 | L-M | S | `zaFit`, `zaWrap`, `ctxW`, `zaFrame` |
| 18 | Static decoration and big images are redrawn every frame: the header glow, the title logo, 256 px portraits and 512 px avatars resampled per tile | K1 (+F, B, M) | L-M | S-M | `zaHeader`, F's `zaLogo`, `zaPortraitAs`, the grids |
| 19 | At 4K the UI canvas is capped at 3.7 MP and stretched 1.5× with `image-rendering: pixelated` | K1 | L-M | S | a resize listener after `core.js` `resize` |
| 20 | Phones: the 3D trainer's CHOOSE covers the last one or two pose buttons; value-row carets are 24-30 px targets | M, K1 | L-M | S | `TrainerScene.draw`, `zaRow` (compact) |
| 21 | Names cut by character count at 6 sites; on small phones, Mega names overflow the choose-next cards | owners (K1 `zaFit`) | L | S | see §4.3 |
| 22 | `zaName` misses `-Mega-Z` ("ABSOL-MEGA-Z") and keeps form tags ("Mega Meowstic-M"). Latent: none of these Megas has a model in `src/data/megas.json` yet | K1 | L | S | `zaName` |
| 23 | Navigation ticks: the editor, species grid and move and item lists are silent; the main menu ticks when nothing moves | K2 (+B, F) | L | S | `zaSfx('move')` on a focus change |
| 24 | Dead code | X | L | S | §6 |

---

## 2. Input bugs

### 2.1 HUD alpha is assigned, not multiplied (#1, H; K2 depends on it)

**Where.** `drawHUD`. The Mega fade wrapper at the end of `za-theme.js` draws it inside `ctx.globalAlpha *= k`, but
`drawHUD` assigns alpha outright 11 times, in 7 places:
- the global callouts: `ctx.globalAlpha = clamp((1.6 - c.t) * 3, 0, 1)`, then `= 1`;
- a fainted party tile (`= 0.5`);
- the cooldown fill (`= 0.85`, then `= 1`) and the ready flash (`= 0.7 * …`, then `= 1`), inside each diamond's clip;
- the move labels: `ctx.globalAlpha = ready ? 1 : 0.65`, then `= 1`;
- the foe tag (`ctx.globalAlpha = fe.hidden ? 0.4 : 1`);
- the callout banners (`ctx.globalAlpha = a`).

**What happens.**
- The first assignment throws the wrapper's k away. With no global callout, the timer, foe balls, field pills and the
  left card fade. From the first move label on, the other three diamonds, the rings, the foe tag and the banners draw at
  full alpha, then vanish in one frame when k ≤ 0.001.
- With a global callout up ("It started to rain!"), almost the whole HUD ignores k.
- VISUAL-PLAN §1.11 lists this fade as working.
- K2's merged wrapper (§3.2) uses the same `*= k` for the countdown, pause, results and cine. Once K2 lands, the right
  half of the HUD will pop in at every fight start and pop out on every pause.
- The same habit in the `BattleScene` wrapper (choose-next cards, results tiles, `zaBanner`) defeats E's `zaLeave` fade
  until E P1 replaces those draws.

**Fix.** At the top of `drawHUD`, `const A0 = ctx.globalAlpha;`. Every `ctx.globalAlpha = x` becomes `= A0 * x`, every
`= 1` becomes `= A0`, and inside `save()`d blocks use `*=`. Make it H's first commit, since K2's fade depends on it.
Add rule R1 (§7).

**Verify.** In a fight, run this in the console, then capture:
```js
const h0 = drawHUD; drawHUD = function () { ctx.save(); ctx.globalAlpha *= 0.3; h0.apply(this, arguments); ctx.restore(); };
```
- Before: the palette, rings and foe tag are opaque while the card is at 30%.
- After: everything is at 30%.
- Then Mega Evolve: the whole HUD fades over 0.25 s and returns over 0.45 s.

### 2.2 Resuming fires a move (#2, K2 seam; E uses it)

**Where.**
- `ui.js` `BattleScene.update`, paused branch: Resume's `act` (via `runMenu`), or `INPUT.hit('START') || backHit()`.
- `core.js` `INPUT.poll`: `M1 = A || MOUSE.down`, `M2 = B || MOUSE.downR`, and `BACKK` includes pad B and RMB.
- `battle.js` `playerIntent` fires any held move as soon as it can:
  `const h = keys.findIndex((k, i) => INPUT.held(k) && canUse(side, i)); if (h >= 0) I.use = h;`.

**What happens.**
- A click on Resume acts on mousedown, inside `resolveHot`, after that frame's `INPUT.poll`. The same frame's
  `updateBattle` sees `hit('M1')` (`MOUSE.down` is new this frame) and fires Move 1; `held('M1')` would fire it a frame
  later anyway. `src/game/input.ts` swallows only the capture click of a *live* fight, not a click made while paused.
  Pad A on Resume does the same.
- Pad B or RMB (Back resumes) fires Move 2.
- Keyboard Enter, Esc and P don't leak.
- Choose-next confirmed with A or a click is mostly masked by `sendOut`'s 0.35 s `lock`, but a longer press fires too.
- Flow R1 gates the way *into* choose-next and results, not the way out. E's spec resumes "on the press itself".

**Fix** (K2 `SEAMS`). After a menu press hands control back to the fight, move inputs wait until every fight button is
up:
```js
ZA.fightGate = false;
const ZA_FIGHT_KEYS = ['M1', 'M2', 'M3', 'M4', 'DODGE', 'MEGA'];
function zaGateFight() { ZA.fightGate = true; for (const k of ZA_FIGHT_KEYS) INPUT.cur[k] = false; }   // this frame too: menus act after the poll
{ const poll0 = INPUT.poll; INPUT.poll = function (dt) { poll0.call(this, dt); if (!ZA.fightGate) return;
    const c = this.cur; if (!(c.M1 || c.M2 || c.M3 || c.M4 || c.DODGE || c.MEGA || c.RB)) { ZA.fightGate = false; return; }
    for (const k of ZA_FIGHT_KEYS) c[k] = false; }; }
```
- E calls `zaGateFight()` on every path that closes the pause: Resume's `act`, the START/Back path and `netResume`.
- H calls it in a `confirmChoose` wrapper.

**Verify.** QA stepping, in an offline fight:
1. `B.paused = true; MOUSE.down = true; SCENE.pauseItems()[0].act();`
2. Step 10 frames: `activeMon(B.sides[0]).cds[0] === 0` and `B.sides[0].ent.act === null`.
3. `MOUSE.down = false`, step 1 frame, then `MOUSE.down = true`, step 2 frames: Move 1 fires.

### 2.3 Online join code: Esc and Backspace leave Online (#3, M)

**Where.**
- `online.js` `OnlineScene.onKey`: Escape sets `typing = false; ate = true`. Backspace deletes a character but sets no
  `ate`.
- `OnlineScene.update`:
  `if (this.typing) { if (backHit() && !this.ate) this.typing = false; this.ate = false; return; } this.ate = false; uiNav(this); if (backHit()) setScene(MenuScene);`

**What happens.**
- **Esc:** `onKey` has already cleared `typing`, so `update` skips the typing branch. `backHit()` sees Esc (it is
  `BACKK`) and sends you to the main menu.
- **Backspace:** the first press deletes a character and ends typing; the second press leaves Online.
- `enter()` resets the code, so the code is lost either way.
- Desktop only: `touch.js` sends keyup at once, so `BACKK` never sees its synthetic keys.
- visual-menus' rebuild keeps `if (this.typing) return u0.call(this, dt)`, so the bug survives it.

**Fix** (M's section; `enter()` binds `e => this.onKey(e)`, so an override is picked up):
```js
{ const k0 = OnlineScene.onKey, u0 = OnlineScene.update;
  OnlineScene.onKey = function (e) { const was = this.typing; k0.call(this, e); if (was && (e.key === 'Escape' || e.key === 'Backspace')) this._eat = true; };
  OnlineScene.update = function (dt) { if (this._eat) { this._eat = false; INPUT.prev.BACKK = INPUT.cur.BACKK; } return u0.call(this, dt); }; }
```

**Verify.** On desktop Online:
1. Click the code cells, type `AB`, press Backspace twice, then Esc. You are still on Online, the cells are empty and
   typing is off.
2. Press Esc again: the main menu.

### 2.4 A disabled control passes its click through (#4, K1 + B)

**Where.**
- `zaBtn`: `if (!o.dis || o.hotDis) hot(...)` registers nothing for a disabled button.
- `resolveHot` scans from the last rect registered, so the click goes to whatever sits underneath.
- `zaEditDraw` registers each field row's rect (`click: … scene.open(fn)`) before that row's ▲ and ▼ `zaBtn`s, which
  are `dis` on the first and last move.
- The same pattern is in `uiBtn` (`online.js`) and in VISUAL-PLAN §2.4 ("Disabled: … no hot rect").

**What happens.**
- Clicking the greyed ▲ on Move 1, or the ▼ on the last move, opens the Move picker.
- Every future disabled row or button laid over a card, tile or row inherits this: K1.1's `zaRow` `dis` kind, B's member
  cards, M's `uiBtn` override.

**Fix.**
- In `zaBtn`, a disabled button blocks instead:
  `else hot(x, y, w, h, { dis: true, click: () => uiBlip(300, 0.06) })`. Use `zaSfx('deny')` once K2 adds it; K2's
  `resolveHot` override shows the default cursor for `h.dis`.
- Amend §2.4: "Disabled: … a blocking hot rect that plays deny, never a pass-through" (rule R2, §7).

**Verify.** In the editor, focus a set with 4 moves and click Move 1's ▲ and Move 4's ▼: nothing opens, and deny plays.

### 2.5 Wheel on value rows (#7, K1 + M)

**Where.**
- `drawMenu` row and caret rects: `wheel: d => it.cycle && !C ? it.cycle(d) : …`.
- `core.js` adds `Math.sign(deltaY)` per wheel event, and `resolveHot` passes the frame's sum.
- `settingsItems` Invert camera Y: `cycle: () => LOOK.toggleInvert()`. `SettingsScene.items` Fullscreen:
  `cycle: toggleFs`.

**What happens.**
- Every notch over Invert camera Y flips it.
- Over Fullscreen, the first notch exits fullscreen and the next can't re-enter: a wheel event is not a user activation.
- A trackpad swipe sends many events per frame, so `cycle(5)` moves a volume by half its range.
- Wheel down raises volume and sensitivity here, but the builder's rebuild (visual-builder §4d) uses `cycle(-d)`. That
  is two directions in one game.

**Fix** (in `drawMenu` and `zaRow`):
- Never wheel a toggle. Use `it.kind === 'toggle'` once K1.1 adds kinds; until then, `it.cycle.length === 0` marks
  today's toggles.
- One step per 90 ms, using `Math.sign(d)` only.
- One convention, written into §2.7 (rule R4):
  - meters (volume, sensitivity, level): wheel up raises;
  - lists (team, opponent, arena): wheel down goes to the next item.

**Verify.**
- In Settings, 10 notches over Invert camera Y and over Fullscreen change nothing.
- Wheel up over Music raises it one step per notch. A trackpad swipe moves it at most one step per 90 ms.
- The editor's level and the Settings volume go the same way.

### 2.6 Moving the mouse never leaves pad mode (#8, K2)

**Where.** `core.js` sets `INPUT.usingPad = false` only on keydown and mousedown. `resolveHot` returns at once while
`usingPad`, and `overRect` is false while `usingPad`.

**What happens.**
- After any pad input, moving the mouse shows no hover and no hand cursor. Once K2 lands, it also gives no hover tick.
- The prompts and Back keep pad glyphs until a click or a key.
- VISUAL-PLAN §2.7 asks for the swap "within one frame". B13 covers phantom pads and unplugging, not this.

**Fix** (K2 `SEAMS`; on `window`, like `src/game/input.ts`, so it also hears a locked pointer):
```js
addEventListener('mousemove', e => {
  if (INPUT.usingPad && Math.abs(e.movementX) + Math.abs(e.movementY) > 4) INPUT.usingPad = false;
});
```
- The 4 px threshold ignores sensor jitter. Under pointer lock this also hands the camera back to the mouse.
- It needs B13's edge-triggered pad activity, or a resting phantom axis flips it straight back.

**Verify.** Move through Settings with a pad, then move the mouse 5 px. Within one frame the hovered row takes focus and
the glyphs switch to keyboard. A resting mouse never flips it.

### 2.7 Editor deletes without arming; Esc doesn't disarm Teams (#12, B)

**Where.**
- `EditScene.update`, party column: `(INPUT.hit('X') || INPUT.hit('DEL')) && set` calls `scene.removeMon(st.slot)`.
- `zaEditDraw`: the hover trash `() => scene.removeMon(i)`, and the phone trash.
- `TeamsScene.update` checks `backHit()` even while `st.del` is armed.

**What happens.**
- One key or one click deletes a configured Pokémon (moves, item, nature), with no undo.
- Pad X deletes at once here but arms first on Teams.
- The hover trash appears under the pointer as it enters the slot.
- On Teams, Esc after arming leaves the screen instead of disarming.

**Fix.**
- `EditScene` gets `st.arm`:
  - the first X, Delete or trash click arms the row: it turns coral and the message line reads
    "Press X again to remove Pikachu.";
  - the second removes it;
  - any move, Esc or B disarms it.
- `TeamsScene.update`: add `if (this.st.del >= 0 && backHit()) { this.st.del = -1; return; }` before the Back check.
- B P1's armed row behaves the same.

**Verify.**
- Editor: X on slot 2 arms it and all 6 are still there; X again removes it; arm then Esc disarms it and you stay in
  the editor.
- Teams: Delete, then Esc: you stay on Teams.

### 2.8 Fullscreen from a pad (#15, M)

**Where.** `SettingsScene.items`, `toggleFs`: `requestFullscreen(...)?.catch?.(() => {})`, reached through `runMenu`
left, right and A.

**What happens.**
- A gamepad press is not a user activation; in HTML only keydown, mousedown, pointer events and touchend are. So the
  request rejects, the catch swallows it, and the row stays Off with no message.
- Under F11 browser fullscreen, `document.fullscreenElement` is null, so the row reads Off.

**Fix.** In `toggleFs`, when entering and `navigator.userActivation && !navigator.userActivation.isActive`, call
`zaToast('Press F11, or click the row, to go fullscreen.')` and return. Exiting needs no activation.

**Verify.** A pad's A on Fullscreen shows the message line. Enter on a keyboard, or a click, goes fullscreen.

### 2.9 Move and item lists: sort and filter only on a pad (#16, B)

**Where.** `SearchList.update` reads `INPUT.hit('X')` (sort), `'Y'` (reverse) and `'LT'`/`'RT'` (type filter). All
four are pad-only in `INPUT.poll`. `zaPickKeys` sends letters to the search box.

**What happens.**
- With a keyboard alone, the MOVE picker can't change the sort or the TYPE filter.
- Typing a type name half-works, because `match` tests `type.startsWith(q)`.
- The mouse can click the headers.

**Fix.** Pass an `extra` to `zaPickKeys` in `SearchList`, as `SpeciesPicker` does for its generation:
- Tab / Shift+Tab: type filter ±1 (Tab is already the species grid's generation key);
- `]`: next sort column (`setSort((st.sort + 1) % n)`); `[`: reverse the current one (`setSort(st.sort)`), the same
  calls pad X and Y make.

None of these type: `zaPickKeys` accepts only `[a-z0-9.' :-]`, and `core.js` already stops Tab's default. Show them as
prompts (`ZK` key caps `'['` and `']'`).

**Verify.** In the MOVE picker with a keyboard alone: Tab steps TYPE through FIRE, WATER, …; `]` cycles TYPE, NAME,
CATEGORY, POWER, COOLDOWN; `[` flips the current column's caret.

### 2.10 `zaName` misses Z Megas and keeps form tags (#22, K1; latent)

**Where.** `zaName`: `/^(.+?)-(Mega|Primal)(?:-([XY]))?$/`. The HUD name, the foe tag, choose-next and the lineups all
read it.

**What happens.**
- `Absol-Mega-Z`, `Garchomp-Mega-Z` and `Lucario-Mega-Z` don't match, so they would show as "ABSOL-MEGA-Z".
- `Meowstic-M-Mega` becomes "Mega Meowstic-M" and `Tatsugiri-Curly-Mega` becomes "Mega Tatsugiri-Curly". The games say
  "Mega Meowstic" and "Mega Tatsugiri".
- Latent today. The dex has their stones (`absolitez`, `garchompitez`, `lucarionitez`, `meowsticite`,
  `tatsugirinite`), but `megaTarget` needs `MEGA_MODELS`, and none of the five is in `src/data/megas.json`. The 50 Megas
  that have models all convert cleanly; the longest is "Mega Charizard X". The bug shows the day a Z-A Mega gets a
  model.

**Fix.** Accept `([XYZ])`, and drop the base's form tag before `-Mega`: `m[1].replace(/-(M|F|Curly|Droopy|Stretchy)$/, '')`,
or a 5-entry table.

**Verify.** In the console:
`['Absol-Mega-Z', 'Garchomp-Mega-Z', 'Lucario-Mega-Z', 'Meowstic-M-Mega', 'Tatsugiri-Curly-Mega', 'Charizard-Mega-X'].map(n => zaName({ name: n }))`
returns "Mega Absol Z", "Mega Garchomp Z", "Mega Lucario Z", "Mega Meowstic", "Mega Tatsugiri", "Mega Charizard X".

---

## 3. States: pressed, hover, focus, disabled

### 3.1 Press feedback is not wired (#9, K1)

**Where.**
- `drawMenu` passes `flash: ZA.c01(1 - (now - state._press) / 160)` to `zaPrimaryBar`, but nothing in the file sets
  `state._press`.
- Rows act inside the click handler (on mousedown) and inside `runMenu`'s `okHit()`.

**What happens.**
- No control shows a pressed state: rows, bars, `zaBtn`, Back and prompts.
- When §1.7's "act at +110 ms" lands, a second click or Enter inside the window fires twice (two `setScene` calls, two
  Loading scenes) unless input is locked.

**Fix.** One helper for both paths, `zaPress(state, fn)`:
- it sets `state._press = now` and `state._pend = { t: now + 110, fn }`;
- it ignores further confirms while `_pend` is set;
- `drawMenu` runs `fn` when it is due.

Wrap `runMenu` so `okHit()` on a primary or forward row calls `zaPress` instead of `it.act()`. Cycles stay immediate.

**Verify.** Mark FIGHT! primary (P0) and click it: the white flash shows for at least 2 frames, and Loading starts about
110 ms later. Enter twice within 150 ms raises `ZA.sceneN` by 1 only.

### 3.2 `zaBtn`'s `on` is the white slab (#11, K1)

**Where.** K1.0's `zaBtn` maps `o.on` to the `#fefefe` slab with ink text. Callers use `on` for a selected value, not
for focus:
- `SpeciesPicker`'s generation tabs;
- `SearchList`'s sort headers;
- `TrainerScene`'s pose list and its YOUR TRAINER button.

**What happens.** Two white slabs on one screen, against §2.4's "at most one white slab and one lit slab":
- 3D trainer: the pose, plus YOUR TRAINER.
- Species grid: the tab, while the focused cell is a blue `zaGlass`.
- Move list: the sort header, while the focused row is blue.

**Fix.** `o.on` becomes lit (`ZA.litA → ZA.litB` at 0.92, white label). Add `o.focus` for the white slab; callers pass
focus only for the item the cursor is on.

**Verify.** Run rubric §4.1 step 3 on the 3D trainer, species grid and move list: one white slab on each.

### 3.3 Other state gaps

- **Disabled rows don't block clicks:** §2.4 above.
- **Hover-revealed actions:** the editor's party slot shows trash, ▲ and ▼ only on hover or selection, and
  `itemIcon` jumps 40 px left when they appear. B P1 replaces the layout: keep the item square fixed and reserve the
  glyph strip.
- **Compact hit areas:** `zaRow`'s caret rects are `cw + 20u` and `cw + 30u` wide. That is 24 and 30 px at u = 0.62,
  under the 40 px target the compact branch promises (#20). On phones a slightly-left tap on "‹" lands on the row, which
  cycles +1. Widen both to at least 44 px when `zaC()`.
- **Entrance offset:** during `drawMenu`'s 240 ms entrance, the caret rects come from `zaRow`'s untranslated geometry
  while the row draws at `translate(dx)`, so they sit up to 32u to the right of the carets. Add `dx` to `geo.l` and
  `geo.r`, or skip caret rects while `a < 1`.

### 3.4 Navigation ticks (#23, K2 + B + F)

**Where.**
- `EditScene.update`, `SpeciesPicker.update` and `SearchList.update` move focus with no `uiBlip` at all.
- `MenuScene.update` calls `uiBlip(600, 0.03)` for any direction, including Right on the list and Down on the last
  tile, where the selection doesn't change.
- `runMenu` and `TrainerScene.step` wrap, so they always tick.

**What happens.** The same key ticks on Setup and Settings, is silent in the editor and pickers, and ticks on the main
menu when nothing moves. K2's `uiBlip` override maps 600 Hz to `move` but can't know whether focus moved.

**Fix.**
- K2 exposes `zaSfx('move')`.
- B calls it in the three editor and picker updates when `sel`, `slot` or `f` changes.
- F's spatial navigation calls `move` only on a change and `deny` at an edge.

**Verify.** With a keyboard, walk the editor fields, the species grid and the move list: one tick per focus change. On
the main menu, Right from the list makes no tick, or a deny.

---

## 4. Layout: overflow and overlap

### 4.1 Measured

"Covered" means a package's spec or DoD already fixes it; the numbers are here for verification.

| Function | What | 1366×768 | 1536×864 | 1920×1080 | 2560×1440 | Phones | Pkg | Covered |
|---|---|---|---|---|---|---|---|---|
| `drawMenu` (Teams) | Rows past the content box (720u) / under Back and off-screen | 7 / 9 teams | 7 / 9 | 7 / 9 | 11 / 14 | scrolls | K1 | no (#5) |
| `drawMenu` + `zaRow` (Setup values) | Value room vs text | fits | fits | fits | 326 px room: "Hoenn Champion Wallace" 439 px, "Champion (default)" 346 px, ellipsized | n/a | K1 | no (#6) |
| `backButton` vs prompt slot | Overlap with Back "Close lobby" / "Leave match" / "Back to setup" (keyboard; pad) | 44 / 58 / 74u (26 / 40 / 56u) | same in u | same | same | n/a | K1 | no (#10) |
| `drawHUD` bottom move | Name vs "LOCKED" (choice lock) | y 728-745 vs 726-737 | 819-838 vs 817-829 | 1024-1047 vs 1021-1036 | 1380-1406 vs 1378-1394 | n/a (DOM pills) | H | no (#13) |
| `drawHUD` right move | "Stomping Tantrum" vs the MEGA ring | x 1219-1355 vs ring 1297-1343, same y | 1371-1523 vs 1459-1511 | 1714-1904 vs 1825-1889 | 2342-2543 vs 2460-2528 | n/a | H | DoD "The MEGA ring overlaps no label" |
| `drawHUD` (touch) | "Tap your party to switch out!" / "Recharging..." vs the DOM DODGE and A pill (`touch.js` `layout`) | n/a | n/a | n/a | n/a | 844×390: the prompt touches DODGE at x 511. 667×375: x 244-423 covers DODGE (345-403) and the A pill (413-532); "Recharging..." covers DODGE | H | no (#13) |
| `SetupScene.draw` | Arena description, one line, no clip | card ends 1311, text ends 1606 | 1475 / 1807 | 1843 / 2259 | fits | n/a | P | P1 (`zaArenaCard` wraps to 2 lines) |
| `LoadingScene` wrapper | Arena name (y VH/2 − 78s) vs fighter names (y VH/2 − 80s) | overlaps names of 9+ characters ("Johto Run", "Torchic Run", a long player name) | same | same | same | also "Wallace" | P | P2 (new matchup layout) |
| Choose-next (`BattleScene` wrapper) | Longest reachable names (971 species, the 50 Megas with models) vs card width | fits | fits | fits | fits | 844×390 fits; 667×375: "MEGA KANGASKHAN" +7 px, "MEGA CHARIZARD X/Y" and "MEGA AERODACTYL" +5 | H | no: `zaChooseNext` must fit names |
| `TrainerScene.draw` (compact) | CHOOSE vs pose buttons | n/a | n/a | n/a | n/a | 844×390: covers pose 8; 667×375: covers poses 7-8 | M | no (#20) |
| `zaEditDraw` header | Team name (caps, 2 px tracking) vs RENAME, placed after `min(width, 600)` | a 24-wide-caps name overlaps by 51 px | 131 px | 151 px | 151 px | n/a | B | B P1 (header + pencil) |
| `drawMenu` compact (Setup) | Label vs a 24-character team name | n/a | n/a | n/a | n/a | was −1 px at 667×375 | K1 | fixed by K1.0's `zaRow` (value ≤ 62%, both ellipsized) |

### 4.2 Fixes

- **#5, `drawMenu` scrolls on desktop too (K1).**
  - Desktop branch: `const bottom = state.maxY ?? zaFrame().Y(720);` then
    `vis = Math.max(1, Math.min(items.length, Math.floor((bottom - y + pitch - rh) / pitch)))`, with the phone branch's
    `off` follow and clamp.
  - `wheelAll` scrolls on desktop for rows without `cycle`.
  - ▲▼ `zaCues` at the column centre while `off > 0` or `off + vis < items.length`.
  - Verify: `STORE.set('teams', Array.from({ length: 12 }, (_, i) => ({ name: 'Team ' + (i + 1), mons: [blankSet()] })))`,
    then Teams at 1366×768 and 1536×864: no row below 720u; Down past the 7th row scrolls; the wheel scrolls; each
    DELETE stays on its row; "+ Copy a trainer team" is reachable.
- **#6, one unit in `drawMenu` (K1).**
  - Until each caller moves to `F.X/F.Y` (P1, E P2, M P3), use `const u = C ? 0.62 : Math.min(zaFrame().u, s)`.
  - Nothing changes at or below 1920×1080 (u ≤ s there). 4K at 150% has the same CSS size as 2560×1440.
  - Verify: Setup at 2560×1440 shows every Opponent and Difficulty value in full; 1536×864 is pixel-identical.
- **#10, Back's real width (K1).**
  - Add `zaBackW(label)` = glyph + 8u + label + 28u, shared by `backButton`, `hint` and `zaPrompts`.
  - The prompt row ends at `min(F.X(1488) - 170u, backLeft - 24u)`.
  - Verify: the Wait screen with Back "Close lobby" and two prompts, at 1366, 1536 and 1920, keyboard and pad: at least
    24u between the last verb and Back's hover pill.
- **#13, HUD (H, in `zaMoves` and the touch branch).**
  - LOCKED becomes a lock glyph inside the diamond.
  - Fit each move label with `zaFit` to the room between its diamond and either the MEGA ring (8u gap) or the 48u safe
    edge.
  - On touch, lift the centre prompt above the DOM block: y = `VH - (10 + 2 × 54k + 6) - 24`, with k from `touch.js`
    `layout`.
  - Verify: choice-lock a set (Choice Band): the bottom name reads clean. Hold a Mega Stone: every move name ends at
    least 8u before the ring. At 667×375 the prompt clears DODGE and the pills.
- **#14, Setup description now (P).**
  - Pull P1's 2-line wrap forward: replace the one-line `text(ar.desc, …)` with K1.1's
    `zaWrap(ar.desc, x0 + 22s, …, pw - 44s, …, 2)` (ellipsis on line 2), and lift the arena name one line.
  - Until K1.1 lands, `zaFit` it to one line.
  - It shows on every Setup visit at the user's 1536×864.
  - Verify: all 8 arenas at 1366, 1536 and 1920 end inside the card.
- **#20, phones (M, K1).**
  - `TrainerScene`: on `zaC()` put the 8 poses in two columns of 4 (2 × 78 px wide, 34 px tall). They end at y 231,
    well above CHOOSE (y 313 at 667×375).
  - `zaRow`: the compact caret targets (§3.3).
  - Verify at 844×390 and 667×375.

### 4.3 Names cut by character count (#21, owners; `zaFit` exists since K1.0)

`nm.length > N ? nm.slice(…) + '.'` cuts names that would fit and lets wide names overflow. Swap each one for
`zaFit(name, tileW - pad)` with the tile's font set:

| Site | Cut at | Pkg |
|---|---|---|
| `vsCards` | 12 | P (P3 restyle) / M (phone online) |
| `zaLineup` tile names | 11 | P (P1) |
| `TeamsScene.items` | 17 | B (B already lists "ellipsis by width") |
| `SpeciesPicker` grid | 11 / 8 | B (P3 pickers pass) |
| Phone `SetupScene.draw` row tiles | 8 | P |
| `online.js` team rows (through a `uiBtn` override) | 22 / 14 | M |

Choose-next names have no cut: they fit on PC but overflow at 667×375 (§4.1). H's `zaChooseNext` fits them.

---

## 5. Per-frame cost

The user reports a slow PC. The glow removals and grey-portrait cache in VISUAL-PLAN cut the largest blur and filter
passes. These are the remaining code-level costs. Measure first: DevTools Performance with 4× CPU throttling, frame
time and `drawHUD` / scene draw self-time, before and after.

### 5.1 Text measuring every frame (#17, K1)

**What.**
- `zaFit` measures once per removed character: about 10 `measureText` calls for a 24-character value cut to 15, per
  row, per frame.
- `zaWrap` measures word by word every frame: the editor description, both picker side panels, Credits.
- `ctxW`, `hint` and `zaPrompts` re-measure static strings.
- `zaFrame()` allocates an object and two closures per call, about 20-40 times a frame.

**Fix.**
- `zaW(s, font, track)`: a `Map` keyed by `font|track|s`, cleared at 4000 entries and on `document.fonts` `loadingdone`
  (widths change once the real faces load).
- `zaFit` does a binary search over `zaW`.
- `zaWrap` caches its line breaks by `(s, font, w, maxLines)`.
- `zaFrame` is cached per `(VW, VH)`.

**Verify.** In the console, wrap `CanvasRenderingContext2D.prototype.measureText` with a counter. On Settings and Setup
the count per frame drops to about 0 after the first frame.

### 5.2 Static decoration and big images (#18, K1 + F + B + M)

**What.**
- K1.0's `zaHeader` sets `shadowBlur = 14u` on every menu frame, for text that never changes.
- The title draws `zaSplash('POKEARENA')` with a blur of 0.35 × size (about 36 px) and two `strokeText` passes every
  frame, over the live 3D demo.
- Portraits are 256×256 WebP (`public/assets/hd/pokemon/`) and trainer avatars 512×512 PNG
  (`public/assets/hd/trainer/`). They are resampled at 26-100 px per tile per frame with `imageSmoothingQuality = 'high'`
  (set in `core.js` `frame`):
  - `SpeciesPicker` draws up to 70 cells (14 × 5 at 1536×864);
  - Profile draws 23 avatars;
  - Teams draws 6 per row;
  - the Online lobby rows draw more.

**Fix.**
- Bake `zaHeader`'s glyph, title and glow into an offscreen canvas per `(title, icon, u, DPR)` and blit it. That leaves
  0 live blurs in menus. F's `zaLogo` does the same at its largest size.
- Extend K1.1's `zaPortraitAs(im, mode)` to `zaPortraitAs(im, mode, px)`, returning a canvas at device pixels (LRU
  about 256).
- The grids (`SpeciesPicker`, Profile, Teams) draw into a layer canvas that is rebuilt only on scroll, filter,
  selection or image load. The cursor and the focused cell draw live on top.

**Verify.** A `shadowBlur` setter counter reads 0 per menu frame. `SpeciesPicker` frame time drops under 4× throttling.
Portraits look the same at 100% zoom.

### 5.3 4K: capped and nearest-neighbour stretched (#19, K1)

**What.**
- `core.js` `resize` sets `DPR = min(devicePixelRatio, 2, max(1, sqrt(3.7e6 / (innerWidth · innerHeight))))` and
  `cv.style.imageRendering = 'pixelated'`.
- 4K at 150% (2560×1440 CSS) gets DPR 1.0018 and a 2565×1443 backing store shown at 3840×2160. 4K at 200% gets DPR 1.336
  and the same store.
- The whole UI is stretched 1.5× with nearest-neighbour: every glyph and stem gets uneven pixel widths. `ZI` rasterises
  its icons at the same DPR.
- The user's 1536×864 at DPR 1.25 is not capped.

**Fix.** From `za-theme.js`, add a resize listener registered after core's (listeners run in order):
```js
cv.style.imageRendering = DPR < (devicePixelRatio || 1) - 0.01 ? 'auto' : 'pixelated';
```
Bilinear reads better than nearest-neighbour at 1.5×. Alternatively, raise the 2D cap once the frame budget allows. The
other route is an import-ui patch.

**Verify.** DevTools device toolbar at 2560×1440, DPR 1.5: a zoomed capture of the header shows even stems, and
`getComputedStyle(cv).imageRendering` is `auto`.

### 5.4 Smaller items

- **`zaBusy`** writes 5 style properties every Loading frame. Skip the write when the values haven't changed.
- **`touch.js` `paintMoves`** runs `querySelector` three times per pill per frame. Cache the element references through
  an import-ui patch.
- **`ZI`'s cache** is cleared whole at 600 entries, which re-rasterises every glyph on the next frame. Use an LRU.
- **Animated colour strings:** never pass one to `ZI.draw`; use its `alpha` argument. Each colour string is a new cache
  entry.
- **`battle3d.ts` `project`** clones a Vector3 per projected label. This is S2's and already a bug-audit nit.

---

## 6. Dead code (#24, X; delete once `rg` shows no use)

- `ZA.desc`, `ZA.backFn`: never read.
- `_CopyUpd`: never used.
- `zaRing2`: `const tw = 0` and the `tw && kw` arithmetic.
- `hudChip`: `ctx.fillStyle = 'rgba(0,0,0,0.0)'` after the type badge.
- `drawHUD`: `- (cl.out ? 0 : 0)`.
- `ItemPicker.drawRow`: `ctxW(it.name, …)` measures every row every frame and discards the result.
- `zaPickKeys` is `teambuilder.js` `searchKeys` line for line. Call `searchKeys` and keep the `extra` hook.
- `ZI.preload` fetches `ph-crosshair`, `ph-star`, `ph-clipboard-text`, `ph-arrow-left`, `ph-crown-simple` and
  `gi-eye-target`, which are never drawn. Since K1.0's ground, `ph-gift` and `ph-medal` are reached only through
  `ZA_LINE`'s unused kinds.
- `ZA_LINE` and `zaLineIcon` now serve only `MenuScene`'s tiles; they go with F.
- The retired aliases `ZA.cyan`, `ZA.pink`, `ZA.mute` and `ZA.line`, plus `zaSplash`, `zaBanner` and `zaBar`/`zaHp`,
  are already on X's list.

---

## 7. Code rules to add to VISUAL-PLAN §2

These are short, testable rules that the items above keep breaking. Each package runs them on its own functions before
hand-off (§3.4 step 8).

- **R1. Alpha multiplies.** Inside any draw function, `ctx.globalAlpha *= x`, never `= x`. Fades, exits and the HUD
  wrapper all multiply from outside.
  - Check: `rg -n "globalAlpha = " public/ui/za-theme.js`. The only hits allowed are a saved-and-restored base.
- **R2. Disabled blocks.** A disabled or empty control registers a blocking `hot()` that plays deny. It is never a
  pass-through.
- **R3. One unit.** Kit sizes are in u. A caller still in s goes through `Math.min(u, s)` until its package moves it.
- **R4. Wheel convention.** Meters: wheel up raises. Lists: wheel down goes to the next item. Toggles ignore the wheel.
  At most one step per 90 ms.
- **R5. Fit by width, measure once.** Every name, value and label goes through `zaFit` or `zaWrap` against its real box.
  Measurements go through the `zaW` cache.
- **R6. Bake what doesn't change.** Glowing or stroked static text (headers, logo, marquee) and resampled images are
  drawn once into canvases at device pixels.
- **R7. Gate input both ways.** A press that opens or closes an overlay is consumed: flow R1 on the way in, the
  `ZA.fightGate` seam on the way out.
- **R8. Hot rects match the drawing.** Hot rects move with entrance translates and clip to scroll viewports. This
  includes the buttons of a partly scrolled-out row: today the phone editor's partly visible move rows register their
  ▲▼ above `bodyY`.

---

## 8. Checked, no action needed

- **Stale hover under a pad:** `overRect` is false while `usingPad`, so a resting mouse never shows hover.
- **Key listeners:** the per-scene keydown listeners (Profile, Online, `SpeciesPicker`, `SearchList`) are paired in
  `enter`/`exit`.
- **Battle dt:** `drawBattle(B.paused ? 0 : 1 / 60)` uses the 1/60 only as a flag. `battle3d.draw` uses the smoothed
  real dt (`dtS`).
- **K1.0 `zaRow`:** fixes the phone Setup label and value collision.
- **K1.0 description line:** clears the Setup lineup (lowest element 712 px vs the line at 741 px at 1536×864; 891 vs
  926 at 1920×1080) and the main menu cards (its `MenuScene` case).
- **K1.0 ground:** bakes at device resolution (`zaBuildBg` reads `DPR`), so the soft ground at DPR 1.25 is gone.
- **`_zaMapCache`:** bounded by the originals' fixed colour literals.
- **Phone layouts:** Online, Wait, Status and Profile fit at 667×375 and 844×390.
- **`SpeciesPicker` hover:** never sets `follow`, so the grid doesn't chase the pointer. `CopyScene` re-centres on the
  hovered row, but with 11 trainers that shifts the list at most one row on PC (up to four on phones), and B's Trainer
  teams tab replaces it.
- **Header hijack in `text()`:** a centred yellow title ≥ 40s near the top becomes `zaHeader`. It holds for the three
  generated titles (Profile, Online, Lobby) at every size measured.
