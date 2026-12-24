# Visual review, endcaps: Pause and Results

Written 2026-12-24 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named. They will drift as the file changes.

**Inputs**
- **Captures.** `reports/ui-audit/17-pause.png`, `19-results.png`, `20-results-later.png`.
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is CSS px at 1536×864** (device px ÷ 1.25). That is `u` = 1 in the kit's design frame (`zaFrame()`, `visual-front.md` §2.1). Code multiplies sizes by `u` and maps positions with `F.X()` / `F.Y()`.
  - Today's numbers were computed from the draw code at `S()` = 1.08 and then checked against the captures by sampling pixel rows with PIL.
  - The harness forced the win in `19` / `20`: "0 hits, 0 damage, 6 / 6 left at 0:24" is not a bug. The two captures differ only in the HUD portrait tile (2D art in `19`, the live 3D head-cam in `20`), which is itself a finding (§4b R3).
- **Z-A refs.** All seven in `tools/src/research/za-refs/` (640×360), cropped ×2-4. The Royale banner and rows (`za_z-aclub.jpg`) and the LEVEL ring (`za_tm.jpg`) were pixel-sampled (§1). None of the seven shows Z-A's pause menu or a battle result screen; both designs below are assembled from idioms the refs do show, and the few extrapolations are marked.
- **Code read.**
  - za-theme.js: L19-365 (tokens, `text`, `zaSplash`, `zaHeader`, `hint`, `backButton`, `drawMenu`, `zaBar`), L289 (`setScene` wrapper), L762-833 (`zaBanner`, the `BattleScene` wrapper: choose-next, **pause L800-807, results L808-830**), L1645-1667 (`zaAutoPause`, the HUD fade wrapper).
  - `public/ui/ui.js` L401-440 (`BattleScene`: pause update L408-413, results update L415-418, `pauseItems` L430-440), L127-133 (`runMenu`), L304-359 (`SetupScene`, `startBattleA`).
  - `public/ui/online.js` L420-472 (`netPause`, `netResume`, `onlineBattleUpdate`, `onlineRematch`); `public/ui/core.js` L131-220 (`INPUT`, `hot`, `resolveHot`, `setScene`, `frame`); `public/ui/render.js` L619-676 (`drawBattle`, `drawBattleOverlay`).
  - `public/sim/battle.js` L197-214 (`makeSide`: `hits`, `dealt`), L637-655 (`faint`, `remaining`, `afterKO`), L1246, L1420-1424 (`B.endT`); `public/sim/netsync.js` L155, L209 (`over`, `winner`, `endT` ride the snapshots).
  - `src/battle/battle3d.ts` L207-278 (`preUpdate`, `draw`), L301-337 (`overlay`); `src/engine/renderer.ts` L63-89 (the post chain, `dim`); `src/battle/camera.ts` L98-104 (`cine`); `src/battle/lineup.ts` (head-cams draw straight onto `#view3d`); `src/ui/base.css`; `src/game/globals.d.ts` L78; `public/ui/world3d.js` (TRAINERS, ARENAS).
- **Builds on** (same tokens and helper names; where this doc extends a helper it says so):
  - `visual-front.md` §2, the kit: `zaFrame`, tokens (`ZA.lime`, `ZA.accent`, `ZA.ink`, `ZA.inkL`, `ZA.mint`, `ZA.hair`), faces `ZADisp` / `ZABody` / `ZABodyR` (`ZA.fD/fB/fBR`), `ZA.calm`, easings, `zaCursor`, `zaPennant`, `zaDesc`, `backButton`, `zaHeader`, `zaMenuGo`.
  - `visual-prebattle.md` §2, §3d, §4d, §5: `ZA.band`, the gold splash tokens, `zaHollowText`, `zaMarquee`, `zaShutter`, `zaSideSlab`, `zaPrompts`, `zaBust`, `zaBustBlank`, `zaBustSrc`, `ZA.fight`, `zaRow`, `zaPrimaryBar`, the `drawMenu` placement hook, `backButton(fn, { label })`, `zaIntro` and its A = 0 shutter path for Restart / Rematch.
  - `visual-builder.md` §2: `zaSlabPath`, `zaFit`, `zaDt`, the states table (idle / active / armed), `ZA.chip`, `ZA.cue`, `ZA.slabD`.
  - `visual-menus.md` §2.3, §6: `zaInfoCard`, `zaPing`, `zaMeter`, `ZA.val`, `SettingsScene.items()` with kinds, `zaSetCard`.
  - `visual-hud.md` §2.2-2.5, §6: `ZA.youD` / `ZA.foeD`, `zaHpCol`, `zaPortraitAs`, the match panel's Royale rows, the HUD motion table (exit on `B.over`), choose-next.
  - `vibecoded-tells.md` R1, R2, R5, R7, R8, R9, R11, R14, R16.
  - `docs/improve/flow-audit.md` R1 (input gate), R6 (pause content), R10 (results content and record), R12 (online rematch); `game-feel.md` §4.7-4.8 (final-KO cinematic, outro, music); `wow-features.md` §1-2 (bullet-time KO, victory pose); `bug-audit.md` B04, B05 (stuck input, double Resume). **Those docs own behaviour; this one gives it its look**, plus the few behaviours the look needs (entrance timing, input gating per selection, exits).

**House rules kept.** Generated files (`ui.js`, `core.js`, `online.js`, `render.js`, `teambuilder.js`) are overridden from za-theme.js, never edited. 3D changes are named in `src/`. Nothing is downloaded: the two extra Phosphor glyphs (`pause`, `warning-circle`) are in `node_modules/@phosphor-icons/core/assets/bold` (checked).

---

## 0. Verdict and order of work

The two screens that end every fight are the most template-shaped screens left in the game.

1. **Pause** is the stock game-jam pause: a giant word in a soft-edged band, a centred stack of four identical glass buttons with a neon focus ring, and a 78% navy wash over a sharp, busy scene. The live HUD and **frozen damage words show through the buttons**. It tells you nothing about the fight you paused, and nothing says Esc resumes.
2. **Results** is the stock game-over card: VICTORY in condensed italic, **four KPI tiles** (the dashboard tell), two buttons and a hint pill that repeats them. The moment of victory is a navy wash over the back of your own Pokémon, with the HUD, the foe's tag and the clock still drawn under it. There is no winner, no trainer, no arena, no record, and no next step except Setup.

Z-A has a part for every beat:
- **the RANKED BATTLE bands** (`za_battleclub-wildzone3.jpg`) for the VICTORY / DEFEAT moment;
- **the Royale banner and player rows** (`za_z-aclub.jpg`) for who won and what each team has left;
- **the LEVEL ring and its pennant column** (`za_tm.jpg`) for the record and the numbers;
- **the Rewards list + detail card** (`za_tm.jpg`) for the pause menu and its match card;
- **Link Play's primary bar, description line and Back** (`za_za-clubmenu.jpg`) for Rematch and the prompts.

Built from these, the end of a fight becomes: **KO → hollow-gold bands → the winner shot framed between a results column and a record ring → one primary Rematch**. Pause becomes **a za_tm list beside a match card over a frozen, blurred fight**.

| Phase | Work | Effort |
|---|---|---|
| P0 | Hide the HUD, the foe tag and frozen floats under pause and results (§2.2.3-4). Freeze + blur the paused 3D, which also stops a full GPU frame per refresh while paused (§2.2.2, §3d.3). Replay the pause entrance on every pause and fade it out on Resume (§3d.9). Armed rows visible, Esc cancels (§3d.6-8). Prompts and Back (§3d.9). Land bug-audit B04 / B05 first: both bite the pause | S |
| P1 | Results rebuild: splash bands, banner, Royale rows, action list with the cursor, ring and pennant column, input per selection, exits (§4) | M-L |
| P2 | Pause rebuild: list + match card, controls and settings bodies, online states (§3) | M |
| P3 | Winner framing hook in `src/battle/camera.ts` for game-feel's outro shot (§4d.9). Settings sub-list (flow R6) with `zaSetCard` (§3d.10). Phones (§6) | S-M |

---

## 1. What Z-A does for these beats (measured at 1536×864)

The refs are 640×360, so every value below is ×2.4.

| Beat | Ref | Measured | Used here for |
|---|---|---|---|
| Event splash | wildzone3 | Hard black bands 0-103 and 758-864. **Hollow gold** wide upright caps (≈186 font, cap ≈134) straddling each band's inner edge by ~40%, gold glow, the two lines drifting in opposite directions over a dark 3D shot | The VICTORY / DEFEAT beat (§4c) |
| Royale banner | z-aclub | A teal-cyan banner bleeding in from the **left screen edge**, y ≈ 247-300 (53 tall). Sampled `#2296af` / `#1a849c` / `#2391aa` (≈0.85 over grass, H ≈ 192), fading to transparent by x ≈ 360. A white glyph (≈34) then a numeral whose cap nearly fills the banner | The result banner. `ZA.youD` `#2a8db0` is within the JPEG error of the sample, so no new token |
| Royale rows | z-aclub | Rows 51 tall, pitch 72. Side colour (`#94505b` / `#50a240` / `#6c4f9f`) **opaque at the left end, gone by x ≈ 312**. Portrait square 50 at x 69, big numeral at x 166, 1 px divider at 214, condensed name at 234 | Team rows in the results column and the pause card (`zaTeamRow`, §2.2.7) |
| LEVEL ring | tm | Centre ≈ (1358, 159), track radius ≈ 96, 15 wide, dark teal `#07778b` on the `#0e99ac` ground. Arc **mint `#2fd2bf`**, clockwise from 12 o'clock, a **lime tick at its head**. "LEVEL" tracked wide caps in mint `#36c5c3` above a white numeral (cap ≈ 60). Under the ring: a mint pennant "NEXT LV." `#2ad8b7` with white caps, then "800pts" | The record ring and the pennant column (§4c) |
| List + detail card | tm | Kit tables (`visual-front.md` §1, `visual-menus.md` §1): white selected slab with a slanted right end and a lime chevron; detail card = white header strip, translucent body, darker footer of label-over-value columns | Pause list + match card (§3c) |
| Primary bar | clubmenu | One flat `#1fd9ff` bar, white disc glyph at the left, 1 px divider, label centred, r ≈ 4 | Rematch |
| Description, Back | clubmenu | Description centred at y ≈ 751 with hairlines from the content edges; "(B) Back" at y 830 with a lime bar running off the right edge | Both screens |
| Side colours | battles | Coral = the foe, teal-blue = you; green / yellow / red = HP on both sides | Rows, banners, warnings |

**Not in the refs**, so built from the vocabulary above only: a pause menu over gameplay, a match summary, a win/loss record, a defeat palette. A frozen, blurred backdrop under an in-game menu is standard on Switch first-party games but is **extrapolated** here.

---

## 2. Shared endcap pieces (add after the kit, prebattle §2, builder §2, menus §2.3 and HUD §2.2)

### 2.1 Tokens

```js
// ---- endcaps (docs/ui/visual-endcaps.md §2.1): DEFEAT's splash is the gold construction in cold steel
Object.assign(ZA, { lossS: '#cfd8e6', lossG: 'rgba(150,175,210,0.45)', lossF: 'rgba(40,60,90,0.30)' });
const ZA_GOLD3 = { s: ZA.goldS, g: ZA.goldG, f: ZA.goldF }, ZA_COLD3 = { s: ZA.lossS, g: ZA.lossG, f: ZA.lossF };
```

Colour roles on these two screens (nothing else is introduced):

| Role | Value | Notes |
|---|---|---|
| Splash bands | `ZA.band` `rgba(11,11,15,0.9)` | prebattle §2.1 |
| VICTORY marquee | `ZA_GOLD3` | prebattle's gold |
| DEFEAT marquee | `ZA_COLD3` | Same construction, cold. The only new colours |
| VICTORY banner | `ZA.youD` `#2a8db0` | = the Royale banner sample |
| DEFEAT banner, warnings | `ZA.foeD` `#c3455a` | The foe's log colour (HUD §2.2) |
| Team rows | `ZA.youD` / `ZA.foeD` via `zaSideSlab` | Same as the HUD match panel, so the end of a fight matches its top-left panel |
| Ring | track `rgba(1,22,51,0.55)`, inner disc `rgba(1,22,51,0.42)`, arc `ZA.cue` `#3fd6c6`, head `ZA.lime`, label `ZA.cue` | = the sampled ring (arc `#2fd2bf`, label `#36c5c3`) |
| Pennants | `ZA.mint` with white caps; NEW BEST `ZA.gold` with `ZA.ink` caps | |
| Cards over 3D | strip `#fefefe`; body `rgba(1,22,51,0.78)`; footer `rgba(1,14,34,0.88)` | `ZA.slabD` is tuned for the teal list ground. Over a bright arena sky (Tidepool Shore), even blurred and dimmed, it would give an estimated 3.5:1 for 17u text, so over 3D the body is navy (estimated ≥ 8:1) |
| Scrims | `rgba(1,22,51,a)` | The kit's navy, never `#000` |

### 2.2 Helpers

**1. Splash palette and speed** (extensions of prebattle §2.2):
- `zaHollowText(str, size, pal = ZA_GOLD3)`: the cache key gains `'|' + pal.s`; `ZA.goldG` / `ZA.goldF` / `ZA.goldS` become `pal.g` / `pal.f` / `pal.s`.
- `zaMarquee(str, baseY, size, dx, a, pal)` passes `pal` through.
- `zaShutter(h, top, bot, t, o = {})`: `drift = ZA.calm ? 0 : t * (o.speed ?? 70) * u`, and both `zaMarquee` calls pass `o.pal`.

**2. The frozen fight.** Two CSS classes on the 3D canvas, toggled from the theme. `za-hold` blurs the paused fight on the compositor; `za-out` fades the fight to the page ground when you leave it. Add to `public/ui/za-theme.css`:

```css
/* endcaps (docs/ui/visual-endcaps.md §2.2): the paused fight, frozen and blurred on the compositor; the fight fading out on exit */
#view3d { transition: filter 200ms cubic-bezier(0.215, 0.61, 0.355, 1), transform 200ms cubic-bezier(0.215, 0.61, 0.355, 1), opacity 160ms cubic-bezier(0.55, 0.055, 0.675, 0.19); }
#view3d.za-hold { filter: blur(6px) saturate(0.6) brightness(0.72); transform: scale(1.03); }   /* the 3% overscan hides the blur's soft edge */
#view3d.za-out { opacity: 0; }
@media (prefers-reduced-motion: reduce) { #view3d { transition: filter 120ms linear, opacity 120ms linear; } #view3d.za-hold { transform: none; } }
```

```js
// za-theme.js, after zaBusy (L293-304)
let _zaV3 = null;
const zaV3 = () => _zaV3 || (_zaV3 = document.getElementById('view3d'));
function zaHold(on) { const v = zaV3(); if (v && v.classList.contains('za-hold') !== on) v.classList.toggle('za-hold', on); }
```

The `setScene` wrapper (L289) must clear both classes, because menus draw head-cams straight onto `#view3d` (`src/battle/lineup.ts`) and must never get them blurred or hidden:

```js
{ const set0 = setScene; setScene = function (s) { ZA.sceneN++; zaBusy(null); zaV3()?.classList.remove('za-hold', 'za-out'); return set0(s); }; }
```

**3. Floats belong to the live fight.** Frozen "Super effective!" and damage numbers must not bleed through the pause rows, or sit beside the results. Next to the HUD wrappers:

```js
{ const o0 = drawBattleOverlay; drawBattleOverlay = function () {
  if (!B || !(B.paused || B.over)) return o0.apply(this, arguments);
  const f = B.floats; B.floats = []; try { return o0.apply(this, arguments); } finally { B.floats = f; }   // R3D.overlay() and drawHUD still run
}; }
```

If `visual-hud.md` §4d's rewrite of `drawBattleOverlay` lands, put the same condition inside it instead. Its log already skips `B.paused`.

**4. HUD fade wrapper** (L1656-1667; merge with prebattle §5d.4's intro change). The HUD, its head-cam and the foe tag leave under pause and results, as flow R10 (1) asks:

```js
const cine = !!(typeof B !== 'undefined' && B && !B.demo && ((B.mega && !B.mega.done) || B.paused || B.over || (window.ZA_CINE || 0) > 0.5));
k = cine ? Math.max(0, k - dt / (B.paused ? 0.15 : 0.25)) : Math.min(1, k + dt / 0.4);
window.ZA_HUDK = k;   // battle3d.ts holds its frame only once the head-cam is gone (§3d.3)
```

Note: `ZA` is a top-level `const` in a classic script, so it is **not** `window.ZA`; the 3D module must read `window.ZA_HUDK` (a window property, like `ZA_PORTRAIT_RECT`).

**5. Scrims.**

```js
// navy scrims over the fight. pause: even + left-weighted + bottom; results: left, right and bottom only, so the winner stays clear
function zaScrim(kind, a) {
  if (a <= 0) return; const F = zaFrame(); ctx.save(); ctx.globalAlpha *= a;
  const lin = (x0, y0, x1, y1, st) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, al]) => g.addColorStop(o, `rgba(1,22,51,${al})`)); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); };
  if (kind === 'pause') { ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fillRect(0, 0, VW, VH); lin(0, 0, F.X(900), 0, [[0, 0.38], [1, 0]]); }
  else { lin(0, 0, F.X(760), 0, [[0, 0.8], [0.74, 0.55], [1, 0]]); lin(F.X(1180), 0, VW, 0, [[0, 0], [1, 0.6]]); }
  lin(0, F.Y(640), 0, VH, [[0, 0], [1, kind === 'pause' ? 0.35 : 0.55]]);
  ctx.restore();
}
```

**6. Leaving the fight.** Menus leave through the kit's `zaMenuGo(st, fn, dir)` (visual-front §4d), which sets `st.leave = { t0, fn, dir }`. Restart and Rematch close the shutter instead, so prebattle §5's A = 0 path can open it on the new fight:

```js
function zaShutGo(st, fn) { if (st.leave) return; uiBlip(880, 0.05); st.leave = { t0: performance.now(), fn, shut: true }; }
const zaLeaveL = sc => sc.leave && !sc.leave.shut ? ZA.eIn((performance.now() - sc.leave.t0 - 40) / 160) : 0;   // slide exit, 0..1
function zaLeave(sc) {   // the last thing BattleScene draws
  const lv = sc.leave; if (!lv) return; const now = performance.now();
  if (lv.shut) {
    const k = ZA.calm ? ZA.c01((now - lv.t0) / 120) : ZA.eIn((now - lv.t0) / 260);
    if (ZA.calm) { ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, VH); ctx.restore(); } else zaShutter((VH / 2) * k, '', '', 0);
    if (k >= 1) { sc.leave = null; lv.fn(); }
    return;
  }
  zaV3()?.classList.add('za-out');                               // the fight fades to the page ground with the overlay
  if (zaLeaveL(sc) >= 1) { sc.leave = null; lv.fn(); }
}
// while an exit plays, nothing pressed may act (ui.js / online.js update still run for the sim and the link)
function zaSwallowMenu() { for (const k of ['OK', 'A', 'B', 'BACKK', 'START']) INPUT.prev[k] = INPUT.cur[k]; INPUT.menu = ''; }
```

**7. Royale team row.** One function for the results column and the pause card:

```js
// za_z-aclub's player row: side slab (opaque at the left), bust square, Pokémon left, divider, name (+ crown), six party squares with HP lines
// o = { foe, name, bust, win, a, pop } ; pop = seconds since the row entered (survivor squares pop), or -1 for none
function zaTeamRow(x, y, w, h, sd, o, u) {
  const col = o.foe ? ZA.foeD : ZA.youD, left = remaining(sd), n = sd.team.length, q = h;
  ctx.save(); ctx.globalAlpha *= o.a ?? 1;
  zaSideSlab(x, y, w, h, col, o.win ? 1 : 0.75, false);
  zaRR(x, y, q, q, 6 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  ctx.save(); zaRR(x, y, q, q, 6 * u); ctx.clip(); if (!zaBust(o.bust, x + q / 2, y + q * 1.55, q * 1.65, o.foe ? 'l' : 'r')) zaBustBlank(x + q / 2, y + q, q * 0.9); ctx.restore();
  ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  ctx.font = ZA.fD(30 * u); ctx.textAlign = 'center'; ctx.fillStyle = left ? '#fff' : 'rgba(255,255,255,0.45)'; ctx.fillText(String(left), x + q + 28 * u, y + h / 2 + 2 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + q + 56 * u, y + h / 2 - 12 * u, u, 24 * u);
  const sq = 36 * u, gap = 6 * u, sx0 = x + w - n * sq - (n - 1) * gap, nx = x + q + 70 * u;
  ctx.font = ZA.fB(24 * u); ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
  const nm = zaFit(o.name, sx0 - nx - (o.win ? 40 : 14) * u); ctx.fillText(nm, nx, y + h / 2 + u);
  if (o.win) ZI.draw(ctx, 'ph-crown-simple', nx + ctx.measureText(nm).width + 16 * u, y + h / 2, 20 * u, ZA.gold);
  sd.team.forEach((m, i) => {
    const bx = sx0 + i * (sq + gap), by = y + (h - sq) / 2 - 3 * u, fr = clamp(m.hp / m.maxHp, 0, 1), im = img(spriteOf(m.sp?.sprite)?.portrait);
    const p = o.pop >= 0 && !m.fainted ? 0.8 + 0.2 * ZA.eBack((o.pop - i * 0.03) / 0.18, 1.4) : 1;
    ctx.save(); ctx.translate(bx + sq / 2, by + sq / 2); ctx.scale(p, p); ctx.translate(-sq / 2, -sq / 2);
    zaRR(0, 0, sq, sq, 4 * u); ctx.fillStyle = m.fainted ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)'; ctx.fill();
    if (im) { if (m.fainted) { ctx.globalAlpha *= 0.55; ctx.drawImage(zaPortraitAs(im, 'grey') || im, 2 * u, 2 * u, sq - 4 * u, sq - 4 * u); } else ctx.drawImage(im, 2 * u, 2 * u, sq - 4 * u, sq - 4 * u); }
    else zaBallMark(sq / 2, sq / 2, sq);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(bx, by + sq + 4 * u, sq, 3 * u);
    if (!m.fainted) { ctx.fillStyle = zaHpCol(fr); ctx.fillRect(bx, by + sq + 4 * u, sq * fr, 3 * u); }
  });
  ctx.restore();
}
```

**8. Result banner.**

```js
// za_z-aclub's banner, bleeding in from the left screen edge: VICTORY on your colour, DEFEAT on the foe's. k = wipe 0..1, ta = text 0..1
function zaResultBanner(win, y, h, k, ta, u) {
  const L = 820 * u, w = L * k, col = win ? ZA.youD : ZA.foeD; if (w <= 1) return;
  const g = ctx.createLinearGradient(0, 0, L, 0); g.addColorStop(0, col + 'eb'); g.addColorStop(0.42, col + 'e0'); g.addColorStop(1, col + '00');
  ctx.save(); ctx.beginPath(); ctx.rect(0, y, w, h); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(0, y, L, h);
  ctx.globalAlpha *= ta; const tx = zaFrame().X(96) - 24 * u * (1 - ta);
  if (win) ZI.draw(ctx, 'ph-trophy', tx + 18 * u, y + h / 2, 36 * u, '#fff');
  ctx.font = ZA.fD(56 * u); ctx.letterSpacing = 2.2 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(1,22,51,0.45)'; ctx.shadowBlur = 8 * u; ctx.shadowOffsetY = 3 * u; ctx.fillStyle = '#fff';
  ctx.fillText(win ? 'VICTORY' : 'DEFEAT', tx + (win ? 50 * u : 0), y + h / 2 + 2 * u); ctx.restore();
}
```

**9. Record ring.**

```js
// za_tm's LEVEL ring as the record against this trainer and tier: "WINS", the count, the arc = win rate, animated from the old rate.
// rc = { w0, l0, w1, l1 } (before / after this fight), T = seconds since the ring appeared
function zaRecordRing(cx, cy, r, rc, T, u) {
  if (T <= 0) return;
  const a = ZA.c01(T / 0.12), sc = ZA.calm ? 1 : 0.6 + 0.4 * ZA.eBack(T / 0.26, 1.4);
  const r0 = rc.w0 + rc.l0 ? rc.w0 / (rc.w0 + rc.l0) : 0, r1 = rc.w1 / Math.max(1, rc.w1 + rc.l1), f = r0 + (r1 - r0) * ZA.eInOut((T - 0.15) / 0.6);
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, cy); ctx.scale(sc, sc);
  ctx.beginPath(); ctx.arc(0, 0, r - 7 * u, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fill();
  ctx.lineWidth = 14 * u; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.strokeStyle = 'rgba(1,22,51,0.55)'; ctx.stroke();
  if (f > 0.002) {
    const ha = -Math.PI / 2 + 6.283 * f; ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, ha); ctx.strokeStyle = ZA.cue; ctx.stroke();
    ctx.save(); ctx.rotate(ha); ctx.fillStyle = ZA.lime; ctx.fillRect(r - 9 * u, -2 * u, 18 * u, 4 * u); ctx.restore();   // the ref's tick at the arc head
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = ZA.fD(14 * u); ctx.letterSpacing = 3.5 * u + 'px'; ctx.fillStyle = ZA.cue; ctx.fillText('WINS', 1.75 * u, -34 * u);
  const flip = T >= 0.45, k = rc.w1 > rc.w0 && flip ? 1 + 0.25 * (1 - ZA.eBack((T - 0.45) / 0.18)) : 1;
  ctx.font = ZA.fD(64 * u); ctx.letterSpacing = '0px'; ctx.fillStyle = '#fff'; ctx.translate(0, 10 * u); ctx.scale(k, k); ctx.fillText(String(flip ? rc.w1 : rc.w0), 0, 0);
  ctx.restore();
}
```

**10. Pennant + value** (the ring's column in za_tm):

```js
// a mint pennant over a value, optional sub-line; o.gold = NEW BEST. Centred on cx, top at y; returns the height used
function zaStatPair(cx, y, label, val, sub, o, u) {
  ctx.save(); ctx.globalAlpha *= o.a ?? 1; ctx.textBaseline = 'middle';
  ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 1.6 * u + 'px'; const pw = ctx.measureText(label).width + 30 * u, ph = 22 * u, s = o.stamp ?? 1;
  ctx.save(); ctx.translate(cx, y + ph / 2); ctx.scale(s, s); zaPennant(-pw / 2, -ph / 2, pw, ph, o.gold ? ZA.gold : ZA.mint);
  ctx.fillStyle = o.gold ? ZA.ink : '#fff'; ctx.textAlign = 'left'; ctx.fillText(label, -pw / 2 + 10 * u, u); ctx.restore();
  ctx.font = ZA.fB(30 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(1,22,51,0.6)'; ctx.shadowBlur = 6 * u;
  ctx.fillStyle = '#fff'; ctx.fillText(val, cx, y + ph + 24 * u - 6 * u * (1 - (o.a ?? 1)));
  if (sub) { ctx.font = ZA.fBR(16 * u); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(sub, cx, y + ph + 50 * u); }
  ctx.restore(); return ph + (sub ? 62 : 44) * u;
}
```

**11. Small shared bits.**

```js
const zaClock = t => { t = Math.floor(t); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };   // (rename if the HUD's zaClock glyph helper L622 is still there)
const zaNum = v => Number(v || 0).toLocaleString('en-US');
const zaFoeTitle = () => { if (NET.role) return B.sides[1 - meIdx()]?.name || 'Opponent'; const tr = TRAINERS[SetupScene.st.opp]; return `${tr.title} ${tr.name}`.replace(/Pokemon/g, 'Pok\u00E9mon'); };
const zaTier = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const zaWeatherName = w => ({ sun: 'Harsh sun', rain: 'Rain', sand: 'Sandstorm', snow: 'Snow' })[w] || '';
// flow R1's gate: nothing held over from the fight (move buttons are menu buttons in core.js) may act on a menu
const zaFightInputsUp = () => !(KEYS.KeyW || KEYS.KeyA || KEYS.KeyS || KEYS.KeyD || KEYS.Space || KEYS.ShiftLeft || MOUSE.down || MOUSE.downR || ['A', 'B', 'X', 'Y', 'LB', 'RB'].some(k => INPUT.held(k)) || Math.hypot(INPUT.mx, INPUT.my) > 0.3);
```

`zaClock` clashes with the existing glyph helper `zaClock(x, y, r)` at L622; the HUD rewrite deletes that one. Until it does, name this `zaClockStr`.

### 2.3 Layers in `BattleScene`

Top to bottom:

1. **Exit** (`zaLeave`): the closing shutter, or the slide-out trigger.
2. **Results** (`zaResults`, §4).
3. **Pause** (`zaPause`, §3).
4. Choose-next (`visual-hud.md` §6).
5. `zaIntro` (prebattle §5).
6. HUD: faded out under 3 and 2 (§2.2.4).
7. Floats: not drawn under 3 and 2 (§2.2.3).
8. 3D overlay (crosshair, lock-on): already skipped while `B.paused || B.over` (battle3d.ts L306).
9. 3D (`#view3d`): live under the results; frozen and blurred under the pause.

Every overlay also registers a **background hot rect first**, `hot(0, 0, VW, VH, {})`. `resolveHot` scans last-first (core.js L192), so it is hit only where nothing else is, and the mouse cursor becomes the arrow instead of the battle crosshair (core.js L201).

### 2.4 Motion rules for the endcaps

The kit's rules (visual-front §2.5) apply: timestamps, easeOutCubic entrances, easeInCubic exits, easeOutBack pops, sine idles, `ZA.calm` turns slides and scales into 120 ms fades. Plus:

- **Clocks start at rising edges**: the frame `B.paused` turns on, the frame `B.over` is first seen. Never `B.endT`: on a guest it arrives with the snapshots (netsync.js L209) and would step at 20-30 Hz.
- **Resume is instant for the fight.** Only the overlay animates out (140 ms). The player is never kept waiting by a menu animation.
- **One event beat per fight end.** The splash holds 1.6 s and can be skipped after 0.4 s.
- **No count-up numbers** (a named tell, vibecoded-tells §1.2). Values fade in with a 6u rise.
- **Sounds** (R5 kinds, through `zaSfx` when it exists, else `uiBlip`):

  | Event | Sound |
  |---|---|
  | Pause opens | `tab` |
  | Resume | `confirm` |
  | Arm a row | `deny` |
  | Ring numeral flips | `tab` |
  | NEW BEST stamps | `confirm` |
  | Rematch | the confirm pair |
  | Setup / Leave | `back` |

  The victory sting and the defeat phrase are game-feel §4.8's.
- **Music** ducks to 40% over 200 ms while paused and comes back over 300 ms (`AUDIO.music.volume` scaled from `AUDIO.vol.music`). wow-features says 0.5 and game-feel says mute; §8 Q5.

---

## 3. Pause (`17-pause.png`)

### 3a. What reads as generic

1. **The jam-game pause template.** A giant word in a banner, a centred column of identical rounded glass buttons, and a dark wash over the game. Nothing in it says Pokémon or Z-A. Z-A's in-game menus are a list with a detail card and screen chrome (header top left, description, (B) Back).
2. **Focus is neon.** The selected row is blue glass with a 3 px cyan border, a 16 px glow and a 3.5% scale (`drawMenu` L325-327, `zaGlass` L139). Z-A's focus is a white slab and a lime chevron (R1).
3. **The display face the user rejected.** "PAUSED" is Barlow Condensed ExtraBold Italic, 85 px, with a 10 px navy outline and a 30 px cyan glow (`zaSplash` L154-160): the fighting-game idiom (R2). The same banner is used for PAUSED, CHOOSE YOUR NEXT POKÉMON and VICTORY, so three different moments look identical.
4. **A menu with no content.** Four verbs and nothing about the fight: no teams, HP, time, arena or controls. The za_tm idiom always pairs the list with a card about the selected item.
5. **Glass over glass over noise.** 50%-alpha rows over a 78% wash over a sharp scene (foliage, windows, the frozen HUD). The rows read murky (sampled `#071b2c`-`#183b4f`) and whatever sits behind them reads through.
6. **Motion without intent.** The wash snaps on, the band fades in, and the rows slide in only on the first pause of a fight. Resume removes everything in one frame.

### 3b. Polish defects (today, measured)

| # | Defect | Measured (CSS px) | Where |
|---|---|---|---|
| P1 | **Frozen floats bleed through the rows** | "Super effective!" inside Resume's slab at (532-764, 286); "50" at (652, 340); "Super effective!" across Controls' left edge at (429-598, 390); "Critical!" across Restart's left edge at (506-596, 425); "88" (622, 468); "Super effective!" across Quit's left edge at (374-544, 483); "75" inside Quit at (584, 516) | `drawBattleOverlay` (render.js L662-674) draws floats under the wash; rows are `rgba(5,30,80,0.5)` |
| P2 | **The foe tag and a move callout sit in the menu** | "Thunderbolt!" pink callout at (848-960, 242-262), in the 52 px gap between the band and Resume; the foe tag "Lv.80 LAPRAS" and its bar at (844-968, 280-310), inside Resume's right half | `drawHUD` L735-758 |
| P3 | **The HUD stays up** | The bottom-left card (Lapras 1663/2009, PAR, WATER, ICE), the party row, four rhombi with labels, two rings with key caps, the timer pill and the foe's ball pill: 14 inert elements under the wash that still look usable | HUD fade wrapper L1660 only fades for Mega |
| P4 | **The selected label jumps left** | "Resume" starts at x 562 against 568-570 for the other labels (device 703 against 710-712), because the 1.035 scale pivots on the row centre. The selected slab also overhangs the column by 8 px on both sides (533-1003 against 541-995) | `drawMenu` L325-327 |
| P5 | **The entrance plays once per fight** | `drawMenu` keys `_born` to `ZA.sceneN` (L317), which pausing never bumps. From the second pause on, the rows snap in while the band is still fading; returning from Controls replays it | L317 |
| P6 | **No fade in, no fade out** | `rgba(2,20,56,0.78)` is full on frame 1 (L801) while the band takes 380 ms; Resume clears everything in one frame (`this._pt = 0`, L807) | L801-807 |
| P7 | **Arming hides the warning** | Restart / Quit become "Sure? Press again" in the same blue slab (ui.js L433). `ZA_DESC` has no entry for that label, so the description line goes blank exactly when the player needs to read it | ui.js L433; L336 |
| P8 | **No prompts, no Back** | Nothing says Esc / B resumes or Enter / A selects. The bottom line is the description only: "Back to the battle." centred at y 827, M PLUS 800 18.4 px with a 3 px stroke. Every other menu has the kit's Back at the bottom right | L806 `hint('')` |
| P9 | **Dead space** | 291 px of wash between the last row (bottom 527) and the description (818 top). The left and right thirds hold only the dimmed HUD | L805 |
| P10 | **Soft-edged band** | 104 px tall at y 121-225, transparent at the screen edges and full only from 12% (184 px) in. Z-A's bands are hard-edged | `zaBanner` L766 |
| P11 | **No screen chrome** | No header at the top left (every other menu has one at (61-106, 55)) and no Back | L803 |
| P12 | **Online, paused by the opponent** | The list shrinks to one row, "Leave match". "Red paused the game" floats at y 248 (19 px white, stroked) between the band and the row, with no waiting cue. The player who paused sees no status at all | L804 |
| P13 | **The GPU renders a frozen frame every refresh** | `R3D.draw(0)` still runs the full post chain (toon outline, bloom, FXAA) every display refresh while nothing moves: a whole frame of GPU work per refresh on a pause screen | battle3d.ts L254-278 (`view.render()` L276) |
| P14 | **Crosshair cursor over the menu** | The pointer is freed while paused, but over anything that is not a row it is the battle crosshair | core.js L201 |

Out of scope, noted: the lens in `17` is inside a street tree's canopy (left half of the frame). `visual-hud.md` §5 owns that; the blur below hides it on this screen.

### 3c. Redesign: za_tm's list beside a match card, over the frozen fight

```
x→ 0    96                                656  720                                              1440 1536
 55 │ (⏸) PAUSED          [◉ RED PAUSED]  ← online, opponent paused only (coral pennant + ping)              │
120 │▶█ Resume ████████████████████████◣    ┌ (⚔) Pokémon Trainer Red ───────────────────── [Champion] ┐ 120-176 strip
    │                                       │ Lumiose Plaza · Rain                                       │ 206
200 │  ┌ Settings                      › ┐  │ [▣] 4 │ Lando            [■][■][■][■][□][■] ▔▔▔ ▔▔▔ ▔▔▔     │ 228-284
266 │  ┌ Controls                      › ┐  │ [▣] 3 │ Red              [■][■][□][□][■][■]                 │ 296-352
    │                                       │ [! Progress in this fight is lost.]  ← destructive rows    │ 372-416
346 │  ┌ Restart                         ┐  ├────────────────────────────────────────────────────────────┤ 430
412 │  ┌ Quit to setup                   ┐  │   Time        Hits      Damage dealt     Damage taken      │
478 │  ┌ Quit to main menu               ┐  │   2:41         37          1,840            1,204          │
534 │                                       └────────────────────────────────────────────────────────────┘ 534
    │            (frozen fight: blur 6px, saturate 0.6, brightness 0.72, scale 1.03 · navy scrims)          │
754 │ ─────────────────────────────────── Back to the battle. ───────────────────────────────────────────── │
830 │                                                          [⏎] Select     [Esc] Resume ━━━━━━━━━━━━━━━━━│
864 └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Backdrop and chrome**

| Part | Geometry (u) | Look |
|---|---|---|
| 3D | full screen | Frozen (§3d.3) under `#view3d.za-hold`: blur 6 px, saturate 0.6, brightness 0.72, scale 1.03 |
| Scrims | full screen | `zaScrim('pause')`: an even `rgba(1,22,51,0.42)`, plus 0.38 at x 0 fading to 0 at x 900, plus 0 → 0.35 over y 640-864 |
| HUD, floats | — | Gone (§2.2.3-4). Their information moves into the card |
| Header | glyph centre (64, 55), text from x 96 | Kit `zaHeader('PAUSED')`: `ZADisp` 30u, tracking 0.12 em, soft cyan glow, glyph `ph-pause` 30u (new `ZA_HEAD` entry). In the settings sub-list it reads "PAUSED · SETTINGS" and the glyph becomes the gear |
| Paused-by pennant (online) | 16u after the header text; 24u tall, centred on y 55 | Only when the **other** player paused: `zaPennant` in `ZA.foe` with "RED PAUSED" in `ZADisp` 13u, tracking 1.6u, white; a small `zaPing` (u × 0.35) at its left end. Description: "Waiting for Red to resume." |

**List** (left column, Setup's and Settings' grid)

| Part | Geometry (u) | Look |
|---|---|---|
| Rows | x 96, w 560, h 56, at y **120 · 200, 266 · 346, 412, 478**: three groups (play on / options / end), 24u between groups, 10u inside them. No section labels; three groups of short verbs don't need names | Prebattle's `zaRow` through `drawMenu` (`state.place`). Idle `rgba(255,255,255,0.10)`, r 8, no border. Active: `#fefefe` `zaSlabPath` (grows 8u left, slanted right end +12/+24u), `ZA.inkL` label, lime cursor tip at x 106. Labels `ZABody` 24u at x + 28. Settings and Controls carry `open: true` (› at the right, builder's extension) |
| Armed row (Restart, Quit to setup, Quit to main menu) | same | Builder's armed state: `zaSlabPath` filled `ZA.foe` `#dc5f6f`; the label becomes a question in white ("Restart this fight?", "Leave for battle setup?", "Leave for the main menu?"); at the right end, `icon(ok glyph)` 26u + "Yes" in `ZABody` 20u white. The cursor stays lime |
| Online lists | rows at y 120, 200 | The pauser: Resume, Leave match. The other player: Leave match only |

**Card** (right column): x 720-1440, y 120-534 (720 × 414u), drawn with `zaInfoCard` and the over-3D fills (§2.1).
- Strip 120-176, `#fefefe`, top corners r 14.
- Body 176-430, `rgba(1,22,51,0.78)`.
- Footer 430-534, `rgba(1,14,34,0.88)`, bottom corners r 14.
- The card's top and bottom edges equal the list's (120 and 534): a shared frame, not two floating blocks.

Its contents follow the selected row (za_tm's detail card):

| Selected row | Strip: glyph · title · chip | Body | Footer |
|---|---|---|---|
| Resume, Restart, Quit to setup, Quit to main menu: **match** | `ph-sword` 24u `ZA.inkL` at x + 32 · "Pokémon Trainer Red" (`zaFoeTitle()`, `ZABody` 28u, `ZA.inkL`) · `ZA.chip` "Champion" (`zaTier(foe.tier)`; online: "Online") | Sub-line at y 206: "Lumiose Plaza · Rain" (`B.arena.name`, `zaWeatherName(B.field.weather)`), `ZABodyR` 18u, 75% white, x 752. Your `zaTeamRow` at y 228-284, the foe's at 296-352, both x 736-1424 (w 688). On the three destructive rows, a warning strip at 372-416: `ZA.foeD`, r 8, x 736-1424, `ph-warning-circle` 22u white at x 760, "Progress in this fight is lost." `ZABody` 20u white at x 784 | Time · Hits · Damage dealt · Damage taken: labels `ZABody` 17u at 70%, values `ZABody` 26u white (`zaInfoCard` cols) |
| Controls | `ph-game-controller` · "Controls" · "Keyboard + mouse" / "Controller" (`INPUT.usingPad`) | Body and footer as one panel (no footer fill): the control rows in two columns of six, pitch 34u from y 206. Column 1 x 752-1060, column 2 x 1100-1408. Action `ZABody` 18u at 85% white at the left; glyphs (`iconRow`, 24u) right-aligned at the column's end. Rows from flow R4's `zaControlRows(kind)` (today's table in `ControlsScene.draw` L842-846, factored out) | none |
| Settings | `ph-gear` · "Settings" · no chip | Four lines at y 216, 266, 316, 366 (x 752-1408): label `ZABody` 22u white; value right-aligned in `ZA.val`: "1.0×", "Off", and a small `zaMeter(1408, cy, n, false, u, [10, 16, 3])` for the two volumes | none |

**Bottom**

| Part | Geometry (u) | Look |
|---|---|---|
| Description | centre y 754, hairlines 96 → 1440 | Kit `zaDesc`. Copy in §3d.6. **Armed**: "Press Enter again to restart. Esc cancels." (pad: "Press A again … B cancels."), so the warning is in words, not only in colour |
| Prompts | right edge `F.X(1488) − 170u`, y 830 | `zaPrompts([[['key_enter'], 'Select']])`; pad `['xbox_a']` |
| Back | y 830 | Kit `backButton` with `{ label: 'Resume' }`: Esc / B glyph, "Resume", the lime bar to the edge. The sub-list says "Pause". Hidden for the player who didn't pause online (they can't resume) |

**Settings sub-list** (flow R6). Entered from the Settings row.
- The list becomes the Settings screen's own CAMERA and AUDIO rows: `SettingsScene.items()` from menus §6d, filtered to `sec === 'CAMERA' || sec === 'AUDIO'`. They sit at the same positions as on that screen: section labels at y 132 / 300, rows at 148, 212, 316, 380.
- The card becomes menus' `zaSetCard` for the selected row, in this doc's 720 × 414u rect (§3d.10).
- Prompts: `[←][→] Change`. Esc / B goes back to the main list with the cursor on Settings.

**Motion** (t = ms since the pause opened)

| t | Element | Motion |
|---|---|---|
| 0 | 3D | `za-hold` on: blur 0 → 6 px, saturate 1 → 0.6, brightness 1 → 0.72, scale 1 → 1.03 over 200 ms, CSS easeOutCubic. The render holds after the HUD is gone (§3d.3) |
| 0 | scrims | alpha 0 → 1, 160 ms easeOutCubic |
| 0 | HUD | out over 150 ms (wrapper); floats gone at once |
| 0 | sound / music | `tab`; music ducks to 40% over 200 ms |
| 0-220 | header (+ pennant) | x −16u → 0 + alpha, 220 ms easeOutCubic |
| 40 + 40·i | rows | x −32u → 0 + alpha, 240 ms easeOutCubic (prebattle's `drawMenu` entrance), replayed **every** pause |
| 80 | card | x +32u → 0 + alpha, 280 ms easeOutCubic; the body content fades in from 160 ms (200 ms) |
| 200 | cursor | pops on Resume: 40u × (0.6 + 0.4·easeOutBack), 140 ms; then bobs 3u over 1.2 s (sine) |
| 160 | description | hairlines grow 300 ms easeOutCubic; text alpha 200 ms |
| 200 | prompts, Back | alpha 160 ms; Back's lime bar grows in from the right edge, 240 ms easeOutCubic |
| select | slab, card | Builder §2.5: the white slab follows (τ 35 ms), the cursor pops (140 ms). The card's strip text slides 8u along the travel direction (120 ms); its body crossfades (60 ms out, 140 ms in); the warning strip slides up 12u + alpha, 180 ms easeOutCubic |
| arm | row, description | White → coral crossfade 120 ms plus two ±3u x-shakes over 160 ms (builder); `deny`; the description crossfades to the question (120 ms) |
| disarm | row | Coral → white, 120 ms |
| Resume | overlay | The fight resumes on the press. Header, rows, card, description and prompts: alpha 1 → 0 with x −16u (left column) / +16u (card), 140 ms easeInCubic. Scrims out over 160 ms. `za-hold` off (the CSS transition reverses over 200 ms). The HUD fades back in over 400 ms. `confirm`; music back over 300 ms |
| Restart (confirmed) | screen | The row flashes white 80 ms; `zaShutGo`: bands 0 → VH/2 over 260 ms easeInCubic, no marquee; `startBattleA(cfg)` behind black; prebattle §5's A = 0 path opens the shutter on "3" (420 ms) |
| Quit (confirmed) | screen | `zaMenuGo(sc, fn, +1)`: overlay alpha → 0 and x +32u, 160 ms easeInCubic after 40 ms; `#view3d.za-out` fades the frozen fight to the page ground over the same 160 ms; then the scene switches and Setup / Menu enter with the kit's Back entrance |
| Controls | screen | `zaMenuGo(sc, …, −1)`; it returns with the Back entrance (builder: x −24u → 0, 180 ms, no stagger) and the cursor on Controls |

`ZA.calm`: no scale on `#view3d`, no slides, no shake, no bob; every element is a 120 ms fade.

### 3d. Code changes

1. **CSS and `zaHold`** (§2.2.2).
2. **HUD fade and float guard** (§2.2.3-4).
3. **`src/battle/battle3d.ts` `draw()`** (L254-278). Hold the frame while paused once the HUD is gone. This fixes P13, and it is the endcaps' answer to "my PC is slow".

   ```ts
   private held = 0; private heldSz = 0;
   draw(dtIn: number) {
     const resumed = this.idle > 1; // another scene drew in between (pause -> Controls -> back): render fresh before holding
     this.idle = 0;
     const b = B, sz = innerWidth * 1e4 + innerHeight;
     // Paused, with the HUD and its head-cam faded out: keep the frame already on the canvas instead of re-rendering a frozen
     // fight every refresh (za-theme.css blurs it). Two fresh frames first; a resize renders again, because it clears the canvas.
     if (b && this.ready && b.paused && !b.demo && !resumed && sz === this.heldSz && (window.ZA_HUDK ?? 1) <= 0.001) { if (++this.held > 2) return; }
     else { this.held = 0; this.heldSz = sz; }
     this.R.autoScale();
     // …the rest of draw() unchanged, from `if (!b || !this.ready || !this.arena)` on
   }
   ```

   - In `src/game/globals.d.ts` L78, add `ZA_HUDK?: number` to `interface Window`.
   - The hold returns before `autoScale()`, so a held pause never counts as fast frames and never changes the render scale (which would clear the held canvas).
   - wow-features §24's photo mode must bypass the hold with its own flag (`b.photo`).
   - Holding works on both backends: the canvas keeps its last presented frame, as the existing early return at L258 already relies on.
4. **`ZA_HEAD`** (L161): insert `[/pause/i, 'pause']` as the **second** entry, right after `[/setting/i, 'gear']`. `find()` takes the first match, so "PAUSED" gets the pause glyph and "PAUSED · SETTINGS" still gets the gear. Add `pause` and `warning-circle` to the `phosphor` list in `tools/src/icons-src/build-icons.mjs` and to `ZI.preload` (L58).
5. **`zaRow` armed and disabled states** (prebattle §3d, builder's extension):

   ```js
   if (it.armed) {   // builder §2.4 "armed": coral slab, white question, a Yes prompt at the right end
     zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.foe; ctx.fill();
     ctx.font = ZA.fB(24 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(it.armLabel, x + 28 * u, y + h / 2 + u);
     const g = INPUT.usingPad ? 'xbox_a' : 'key_enter', rx = x + w - 20 * u; ctx.font = ZA.fB(20 * u); ctx.textAlign = 'right'; ctx.fillText('Yes', rx, y + h / 2 + u);
     icon(g, rx - ctx.measureText('Yes').width - 8 * u, y + h / 2, 26 * u, 'right'); return {};
   }
   if (it.dis) {     // not focusable: a faint slab, 55% label, optional radar ping (online waiting states)
     zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill(); if (it.ping) zaPing(x + 30 * u, y + h / 2, u * 0.3);
     ctx.font = ZA.fB(22 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(it.label, x + (it.ping ? 56 : 28) * u, y + h / 2 + u); return {};
   }
   ```

6. **Offline pause items** (replace `sc.pauseItems` inside the `BattleScene` wrapper; flow R6's list, with its own arm logic, as flow R6 requires):

   ```js
   const pi0 = sc.pauseItems;
   sc.pauseItems = function () {
     if (NET.role) return pi0.call(this);   // ui.js L431: Resume for the pauser only, Leave match
     const p = this.pause, ask = (i, label, q, verb, fn) => ({ label, armLabel: q, verb, warn: true, armed: p.arm === i && p.sel === i,
       act: () => { if (p.arm === i) { p.arm = -1; fn(); } else { p.arm = i; if (typeof zaSfx === 'function') zaSfx('deny'); } } });
     return [
       { label: 'Resume', act: () => { B.paused = false; } },
       { label: 'Settings', open: true, act: () => { p.sub = 'settings'; p.sel0 = p.sel; p.sel = 0; p._n = -1; } },
       { label: 'Controls', open: true, act: () => zaMenuGo(this, () => { ControlsScene.back = this; setScene(ControlsScene); }, -1) },
       ask(3, 'Restart', 'Restart this fight?', 'restart', () => zaShutGo(this, () => startBattleA(cfg))),
       ask(4, 'Quit to setup', 'Leave for battle setup?', 'leave', () => zaMenuGo(this, () => setScene(SetupScene), 1)),
       ask(5, 'Quit to main menu', 'Leave for the main menu?', 'leave', () => zaMenuGo(this, () => setScene(MenuScene), 1)),
     ];
   };
   Object.assign(ZA_DESC, {
     Resume: 'Back to the battle.', Settings: 'Camera and sound, without leaving the fight.', Controls: 'Every button and key.',
     Restart: 'Start this fight again from 3, 2, 1. Same teams, opponent and arena.',
     'Quit to setup': "Leave this fight for battle setup. It isn't recorded.", 'Quit to main menu': "Leave this fight for the main menu. It isn't recorded.",
     'Leave match': 'Leave the match. Your opponent goes back to the lobby.',
   });
   ```

   - `ui.js` L410 still clears `arm` when the selection moves, so the arm indices only have to match this list's positions (3, 4, 5).
   - Mouse users get " Click to aim again." appended to Resume's line (flow R6). The pointer is always free while paused, and Esc is not a user activation, so after an Esc-resume the next click recaptures.
7. **`sc.update` wrapper** (new, inside the `BattleScene` wrapper next to `sc.draw`):

   ```js
   const up0 = sc.update;
   sc.update = function (dt) {
     const p = this.pause;
     if (this.leave) { zaSwallowMenu(); if (NET.role || B.over) up0.call(this, dt); return; }   // an exit is playing
     if (B.paused && !NET.role) {
       if (p.sub === 'settings') {                                                            // flow R6 sub-list
         runMenu(p, zaPauseSettings(), dt);
         if (backHit() || INPUT.hit('START')) { p.sub = null; p.sel = p.sel0 ?? 1; p._n = -1; }
         return;
       }
       if (p.arm >= 0 && (backHit() || INPUT.hit('START'))) { p.arm = -1; return; }          // Esc / B cancels the question instead of resuming
       return up0.call(this, dt);                                                             // ui.js L408-413
     }
     if (B.over && !NET.role) return zaResultsUpdate(this, dt, cfg);                          // §4d.6
     if (B.over && NET.role) { zaResultsNet(this); zaSwallowMenu(); }                         // §4d.6, then online.js keeps the link going
     return up0.call(this, dt);
   };
   ```

   `zaPauseSettings()` returns the filtered `SettingsScene.items()` (menus §6d). Until that lands, it returns `settingsItems()` (ui.js L164), which `drawMenu` already draws as cycle rows.
8. **Arming copy.** The description uses the armed item's `verb`: ``Press ${INPUT.usingPad ? 'A' : 'Enter'} again to ${it.verb}. ${INPUT.usingPad ? 'B' : 'Esc'} cancels.``
9. **`zaPause(sc)`** (new; replaces L800-807 in the wrapper's draw):

   ```js
   // ================================================================ pause (docs/ui/visual-endcaps.md §3) ================================================================
   const ZP_Y = [120, 200, 266, 346, 412, 478], ZP_SUB = { ys: [148, 212, 316, 380], secs: [['CAMERA', 132, 0], ['AUDIO', 300, 2]] };
   function zaPause(sc) {
     const now = performance.now(), p = sc.pause, on = !!(B.paused && !B.over);
     if (on && (!sc._pz || sc._pz.out)) { sc._pz = { t0: now, out: 0 }; p._n = -1; p.sub = null; zaPauseAudio(true); }   // every pause replays the entrance (P5)
     if (!on && sc._pz && !sc._pz.out) { sc._pz.out = now; zaPauseAudio(false); }                                   // Resume: 140 ms out (P6)
     const z = sc._pz; if (!z) return;
     const X = z.out ? (ZA.calm ? ZA.c01((now - z.out) / 120) : ZA.eIn((now - z.out) / 140)) : 0; if (X >= 1) { sc._pz = null; return; }
     if (zaC()) return zaPauseC(sc, z, X);                                                                           // §6
     const F = zaFrame(), u = F.u, T = (now - z.t0) / 1000, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur);
     const L = zaLeaveL(sc), sub = p.sub === 'settings', online = !!NET.role, other = online && B.pausedBy !== meIdx();
     hot(0, 0, VW, VH, {});                                                                                          // arrow cursor (P14)
     ctx.save(); ctx.globalAlpha = (1 - X) * (1 - L); ctx.translate((sc.leave?.dir || 0) * 32 * u * L, 0);
     zaScrim('pause', E(0, 0.16));                                                                                   // the outer alpha already carries the exit
     ctx.save(); ctx.globalAlpha *= E(0, 0.22); ctx.translate(-16 * u * (1 - E(0, 0.22) + X), 0);
     zaHeader(sub ? 'PAUSED \u00B7 SETTINGS' : 'PAUSED'); if (other) zaPausedBy(F, B.sides[B.pausedBy]?.name || 'Your opponent', u); ctx.restore();
     const items = sub ? zaPauseSettings() : sc.pauseItems(), ys = sub ? ZP_SUB.ys : online ? ZP_Y.slice(0, 2) : ZP_Y;
     p.place = i => ({ y: F.Y(ys[Math.min(i, ys.length - 1)]), h: 56 * u });
     if (sub) zaSecLabels(F, ZP_SUB.secs, p, u);                                                                     // menus §6c labels, entering with the row after them
     ctx.save(); ctx.translate(-16 * u * X, 0); drawMenu(items, p, F.X(376), F.Y(ys[0]), 560 * u, 64); ctx.restore();
     const it = items[p.sel] || items[0], ca = E(0.08, 0.28);
     ctx.save(); ctx.globalAlpha *= ca; ctx.translate(32 * u * (1 - ca) + 16 * u * X, 0);
     if (sub) zaSetCard(F, it, p, { x: 720, y: 120, w: 720, h: 414 }); else zaPauseCard(F, it, u);
     ctx.restore();
     const ok = INPUT.usingPad ? 'A' : 'Enter', no = INPUT.usingPad ? 'B' : 'Esc';
     let d = it && it.armed ? `Press ${ok} again to ${it.verb}. ${no} cancels.` : other ? `Waiting for ${B.sides[B.pausedBy]?.name || 'your opponent'} to resume.` : ZA.descNow;
     if (it && it.label === 'Resume' && !INPUT.usingPad) d += ' Click to aim again.';
     zaDesc(d, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(0.16, 0.2), E(0.16, 0.3)); ZA.descNow = '';
     ctx.save(); ctx.globalAlpha *= E(0.2, 0.16);
     zaPrompts(sub ? [[INPUT.usingPad ? ['xbox_dpad'] : ['key_left', 'key_right'], 'Change']] : [[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], F.X(1488) - 170 * u, F.Y(830), u);
     if (!other) backButton(() => zaPauseBack(sc), { label: sub ? 'Pause' : 'Resume' });
     ctx.restore();
     ctx.restore();
   }
   const zaPauseBack = sc => { const p = sc.pause; if (p.sub) { p.sub = null; p.sel = p.sel0 ?? 1; p._n = -1; } else if (NET.role) netResume(); else B.paused = false; };
   function zaPauseAudio(on) { if (!AUDIO.music) return; ZA._duck = { from: AUDIO.music.volume / Math.max(0.001, AUDIO.vol.music), to: on ? 0.4 : 1, t0: performance.now(), dur: on ? 200 : 300 }; }
   ```

   - **Back from Controls.** Store `z.n = ZA.sceneN` when the pause opens. If it differs on a later frame (the player came back from Controls), set `z.n = ZA.sceneN; z.t0 = now; z.back = true`, and while `z.back`, `E()` plays the kit's short Back entrance instead: every element x −24u → 0 + alpha, 180 ms, no stagger, no sound.
   - `zaPausedBy(F, name, u)` draws the coral pennant and ping (§3c).
   - `zaSecLabels(F, secs, st, u)` draws `ZADisp` 13u labels at 65% white, entering with the row after them.
   - `zaPauseAudio` is applied once per frame in the wrapper's draw: `AUDIO.music.volume = AUDIO.vol.music × lerp(from, to, ease)`.
   - In `sc.draw`: replace L800-807 with `zaPause(this);`. After the results call, add `zaHold(!!(this._pz && !this._pz.out && !zaC()));` then `zaLeave(this);`. Remove the `hint('')` call.
   - **Delete** `zaBanner`'s use here. `zaBanner` itself (L763-770) is deleted once choose-next moves to `visual-hud.md` §6.
10. **`zaPauseCard(F, it, u)`** (new):
    - Match mode: `zaInfoCard(F.X(720), F.Y(120), 720 * u, 414 * u, { glyph: 'ph-sword', title: zaFoeTitle(), chip: NET.role ? 'Online' : zaTier(foe.tier), cols: [['Time', zaClock(B.time)], ['Hits', zaNum(me.hits)], ['Damage dealt', zaNum(me.dealt)], ['Damage taken', zaNum(foe.dealt)]], over3d: true, body }, u)`. The `body` callback draws the arena line, two `zaTeamRow`s and, when `it.warn`, the warning strip. Busts come from `ZA.fight?.you.bust` / `ZA.fight?.foe.bust` (prebattle §4d); online uses `zaBustSrc(foe.avatar)`. Names come from `B.sides[i].name`, in proper case (R7), not `ZA.fight`'s upper-cased copy.
    - Controls mode and Settings mode per §3c.
    - **`zaInfoCard` extension** (menus §2.3): with `o.over3d`, the body fill is `rgba(1,22,51,0.78)` and the footer `rgba(1,14,34,0.88)` instead of `ZA.slabD` and `rgba(1,30,48,0.42)`.
    - **`zaSetCard` extension** (menus §6d): an optional rect. With `h < 600u`, keep the strip (56u) and the footer (104u), and draw the body visual scaled by `min(1, bodyH / 440u)` about the body's centre.
11. **B04 and B05 first** (bug-audit): stuck keys after Alt+Tab cycle the pause cursor, and the first Resume after an Alt+Tab pauses again. Both read as pause-menu bugs to the player.

---

## 4. Results (`19-results.png`, `20-results-later.png`)

### 4a. What reads as generic

1. **The game-over template.** A big word, four KPI tiles, two buttons and a hint pill. Big-number-over-small-caps-label tiles are the most cited dashboard tell (vibecoded-tells §1.2, R14).
2. **The fight is thrown away.** The climax of a 2-4 minute battle is a 74% navy wash over the back of your own Pokémon's shell. The winner's Happy clip, its face and the trainers' cheer (mon.ts L214, L327; trainer.ts L182-186) all play unseen (game-feel F10).
3. **No identity, no memory.** The same card for every opponent: no trainer, no portraits, no side colours, no arena, no difficulty, no record against this trainer, no best time. "Red was defeated!" / "Red wins." are the only words.
4. **One choice and a way out.** REMATCH or BACK TO SETUP; nothing for "fight the next trainer" or "fix my team" (flow R10). With the mouse on BACK TO SETUP, both buttons glow.
5. **Victory and defeat are the same screen** with a cyan or pink glow: no difference in rhythm, colour family, sound or what is offered next.
6. **Motion without hierarchy.** The word slides in 160 px from the right and the tiles rise in a stagger; then, at 1.5 s, the buttons and hint cut in within a single frame, while the last tile is still rising.

### 4b. Polish defects (today, measured)

| # | Defect | Measured (CSS px) | Where |
|---|---|---|---|
| R1 | **The HUD stays up under the results** | The bottom-left card (Lapras 1756/2009, PAR), the party row, four rhombi with labels, two rings with key caps, the timer pill "0:24" (duplicating the TIME tile) and the foe's grey balls | HUD fade wrapper L1660 |
| R2 | **The foe's tag reads as a fifth tile** | "Lv.80 LAPRAS" with an empty pink bar at (1170-1298, 368-396): on the tiles' row, 40 px right of MONS LEFT (which ends at 1130) | `drawHUD` L735-745 |
| R3 | **The head-cam keeps rendering** | `19` and `20` differ only in the portrait tile (2D art, then the live 3D head-cam at an odd angle): a 30 fps 3D pass under a static screen | HUD fade wrapper; `portrait.draw` |
| R4 | **The title block is bottom-heavy** | Band 154-295. VICTORY caps 173-254 (115 px Barlow italic, 40 px cyan glow). Sub-line rows 265-284. That is 18 px above the caps, 11 px under the sub-line and 10 px between them | `zaBanner` L768-769 |
| R5 | **Uneven rhythm** | Band → tiles 68 px; tiles → buttons 110 px; buttons → hint 22 px | L813, L821, L828 |
| R6 | **No shared edges** | Tiles span 406-1130 (724 wide); buttons 498-1038 (540); hint pill ≈ 602-934 (333). None of the three groups shares an edge | L813, L823 |
| R7 | **KPI tiles** | 4 × 173×71 glass tiles (r 15). Values 27 px white; labels 13 px caps `#a8fbff`, under the 18 px PC floor. "MONS LEFT" is slang | L813-819 |
| R8 | **The hint repeats the buttons** | "[⏎] rematch [ESC] back to setup" in lowercase under caps buttons | L828 |
| R9 | **Focus is ambiguous** | REMATCH always glows (primary); BACK TO SETUP glows on hover, so two buttons glow. There is no keyboard focus: Enter always rematches and the arrows do nothing (`res.sel` exists in ui.js L404 but is unused) | L824; ui.js L417 |
| R10 | **Cut-in buttons** | The buttons and hint appear at `endT` 1.5 in a single frame with no animation, while the last tile is still rising (until ≈ 1.57) | L820 |
| R11 | **Splash face and band** | Condensed italic with a cyan (win) / pink (loss) glow, on the same soft-edged band as PAUSED (transparent at the screen edges, full from 12% in) | L763-770 |
| R12 | **Generic copy** | "Red was defeated!" / "Red wins.": no title ("Pokémon Trainer"), no difficulty, no arena | L812 |
| R13 | **Parked camera** | The chase camera stays behind your Pokémon: a lamp post, a tree and the back of Lapras' shell fill the centre | battle3d.ts / camera.ts (game-feel §4.7) |
| R14 | **Fake primary for the guest** | Online, the guest's "WAITING FOR HOST" is drawn as the glowing primary button with an empty action (flow F11) | L822 |
| R15 | **Space and right-click act** | After 1.5 s, Space (dodge, also `OK`) rematches and RMB (`BACKK`) leaves. Players mashing through the KO trigger them (flow F14) | ui.js L417 |

### 4c. Redesign: the RANKED BATTLE bands, then the winner between a results column and a record ring

**The beat** (t = seconds since `B.over` was first seen). Game-feel §4.7's KO cinematic runs before this. If it has landed, its letterbox (stored as `ZA.lb`, CSS px) is where the bands start.

```
 0.0-0.4   bands grow from the letterbox (or 0) to 104u (easeInOutCubic). Hollow marquee: VICTORY gold ±70u/s, DEFEAT cold ±40u/s
 0.4-1.6   hold over the winner shot (game-feel 4.7-4.8 / wow-features 2). Enter, A or a click after 0.4 s skips to 1.6
 1.6-1.9   bands thin away (easeInCubic 300 ms); the marquee rides out on their edges; the results build in (table below)
```

```
x→ 0    96                                    656  680                            1220 1260        1440 1536
  0 ┌──────────────────────────────────────────────────────────────────────────────────────────────────────┐
    │                                                                                    ╭─────────╮       │
120 │▓▓▓▓▓▓▓[🏆] VICTORY ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▒▒▒▒▒▒░░░░░ (to 820)                               │  WINS   │ ring   │
196 │                                                                                    │    5    │ (1350, │
222 │ You defeated Pokémon Trainer Red                                                   ╰─────────╯  196)  │
252 │ [▣]  4 │ Lando ♛              [■][■][■][■][□][□]                                   [NEW BEST]   312   │
316 │ [▣]  0 │ Red                  [□][□][□][□][□][□]        the winner (3D),              2:41      358   │
    │                                                         framed inside            was 2:58     384   │
404 │▶[ ⏎ │            REMATCH            ]                    x 680-1220,               [DAMAGE]     420   │
480 │  ┌ Next: Champion Blue           › ┐                    y 110-700                   1,840      466   │
546 │  ┌ Change team                   › ┐                                     37 hits · took 1,204   492   │
612 │  ┌ Battle setup                    ┐                                                               │
754 │ ──────────────── Fight Pokémon Trainer Red again with the same teams and arena. ──────────────────── │
830 │                                                              [⏎] Select     [Esc] Setup ━━━━━━━━━━━━│
864 └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Splash**

| Part | Spec |
|---|---|
| Bands | `zaShutter(band, word, word, T, { pal, speed })`: hard `ZA.band` from the top and bottom edges, open pose 104u. VICTORY: `ZA_GOLD3`, 70u/s. DEFEAT: `ZA_COLD3`, 40u/s (slower, quieter). The middle shows the 3D shot unwashed |
| Marquee | Prebattle's strip: `ZADisp` 186u hollow caps (cap ≈ 134), top baseline at band + 60u, bottom at VH − band + 94u, the two lines drifting opposite ways. "VICTORY" or "DEFEAT" on both lines, as the ref repeats "RANKED BATTLE" |
| Skip | A full-screen `hot()` rect during the splash; Enter / A / click after 0.4 s (and only after every fight input has been released once) jumps the clock to 1.6 |
| Sound | Game-feel §4.8: the victory sting, or the defeat phrase, at t = 0 |

**Results** (from 1.6 s)

| Part | Geometry (u) | Look |
|---|---|---|
| Scrims | left 0 → 760, right 1180 → edge, bottom 640 → 864 | `zaScrim('results')`. The middle stays clear for the winner |
| Banner | x 0 (the **screen** edge) → 820, y 120-196 | `zaResultBanner`. `ZA.youD` (VICTORY) / `ZA.foeD` (DEFEAT) at 0.92 → 0.88 at 42% → 0. `ph-trophy` 36u at x 114 (victory only). "VICTORY" / "DEFEAT" `ZADisp` 56u, tracking 2.2u, white, soft shadow (blur 8u, offset 3u), at x 146 (victory) / 96 (defeat). No outline, no glow |
| Sub-line | x 96, centre y 222 | `ZABody` 24u, 90% white. "You defeated Pokémon Trainer Red" / "Pokémon Trainer Red won". Online: "You defeated Lando" / "Lando won" |
| Team rows | x 96, w 560, h 56; you 252-308, the foe 316-372 | `zaTeamRow`. You first, always (as in the HUD match panel). The winner's slab at full strength with a gold `ph-crown-simple` after the name; the loser's at 0.75. Squares 36u, gap 6u, right-aligned at 656, HP lines 3u, 4u under each. Fainted: grey art at 0.55 on a faint square, no HP fill |
| Actions | x 96, w 560. Primary 404-468 (64u). Rows 56u at 480, 546, 612 | Prebattle's `drawMenu` with `zaPrimaryBar` for Rematch (flat `ZA.accent`, `ZADisp` 34u ink caps, the confirm glyph behind a divider) and `zaRow` for the rest. The cursor starts on Rematch. **One** accent bar on the screen |
| Offline, victory | | Rematch · "Next: Champion Blue" (`open`; the next trainer in `TRAINERS`) · "Change team" (`open`) · "Battle setup" |
| Offline, defeat | | Rematch · "Change team" (`open`) · "Battle setup". No Next: after a loss, the likely moves are "again" or "fix my team" |
| Online, host | | Rematch · Leave |
| Online, guest | | A disabled status slab in the primary's place (404-468): `zaPing` + "Waiting for Lando…" at 55% (the `it.dis` row). Then Leave, focused. With flow R12: the primary becomes "Ask for a rematch"; once asked, the slab reads "Asked Lando for a rematch…". The host then sees a mint pennant "LANDO WANTS A REMATCH" (`ZADisp` 13u) sitting on Rematch's top edge at its right end |
| Record ring (offline) | centre (1350, 196), r 78, track 14u | `zaRecordRing`: wins against this trainer and tier (flow R10's record). Arc = win rate, animated from before to after; numeral flips on a win |
| Pennant column | centre x 1350. TIME at y 312 (value 358, sub 384); DAMAGE at y 420 (value 466, sub 492). Online (no ring): TIME at 120, DAMAGE at 228 | `zaStatPair`. **TIME**: "2:41", sub "Best 2:12" when a best exists. On a new best the pennant is gold "NEW BEST" with the time, sub "was 2:58". **DAMAGE**: "1,840", sub "37 hits · took 1,204" (`me.dealt`, `me.hits`, `foe.dealt`) |
| MVP (hook) | | If game-feel's juice log lands (per-attacker damage), a gold `zaPennant` "MVP" (`ZADisp` 11u, 18u tall) over that Pokémon's square. Nothing else changes |
| Winner | its box inside x 680-1220, y 110-700 | The 3D shot. Its owner (game-feel §4.7-4.8, wow-features §2) reads `window.ZA_FRAME_WIN = { nx, ny, h }` from this screen and frames the winner there (§4d.9). Until that shot exists, this layout sits over the chase camera, where your own trainer can stand in the middle (prebattle §5d.7 / HUD §5d.1 own that fix) |
| Description | centre y 754, hairlines 96 → 1440 | Kit `zaDesc` with the selected action's line (§4d.7) |
| Prompts / Back | y 830 | `zaPrompts([[ok], 'Select'])`. Back: `backButton(…, { label: 'Setup' })` offline, `{ label: 'Leave' }` online |

**Motion** (t = seconds since `B.over` was seen; ZR timings)

| t | Element | Motion |
|---|---|---|
| 0-0.40 | bands, marquee | Grow (easeInOutCubic); marquee alpha = band / 104u; drift starts at once |
| 0.40-1.60 | — | Hold. Optional on victory: a 70u, 35% white sheen crosses the top marquee strip once, 0.5-0.9 s (easeInOutSine), using the title wordmark's `source-atop` trick (visual-front §3c) |
| 1.60-1.90 | bands | 104u → 0 (easeInCubic); the marquee rides out on the band edges |
| 1.60-1.92 | scrims | alpha 0 → 1 (easeOutCubic) |
| 1.70 + 40 ms·i | actions | Primary: y +12u → 0 + alpha, 240 ms. Rows: x −32u → 0 + alpha, 240 ms (`drawMenu`'s entrance, re-armed at 1.70) |
| 1.78-2.10 | banner | Wipes in from the left screen edge (clip width, easeOutCubic). It starts at 1.78 rather than 1.6 because until ≈ 1.82 the top marquee's caps still reach below y 120 |
| 1.88-2.12 | banner text | x −24u → 0 + alpha |
| 1.92 | sub-line | alpha, 200 ms |
| 1.95 / 2.01 | team rows | x −40u → 0 + alpha, 300 ms easeOutCubic |
| 2.15 + 30 ms·i | the winner's surviving squares | Pop 0.8 → 1, easeOutBack(1.4), 180 ms ("counting the survivors"); fainted squares settle to grey over 200 ms |
| 2.05 | ring | Scale 0.6 → 1, easeOutBack(1.4), 260 ms; alpha in 120 ms |
| 2.20-2.80 | ring arc | Old win rate → new (easeInOutCubic); the lime tick rides the arc head |
| 2.50 | ring numeral | Flips to the new count on a win: pop 1.25 → 1 (easeOutBack, 180 ms), `tab` |
| 2.30 / 2.38 | pennant pairs | Pennant wipes in left → right (clip, 200 ms); value alpha + 6u rise (200 ms). **No count-up** |
| 2.70 | NEW BEST | Gold pennant stamp: scale 1.4 → 1, easeOutBack(1.6), 180 ms; one gold ring from the pennant centre (r 0 → 40u, line 3u → 1u, alpha 0.8 → 0, 300 ms); `confirm` |
| 2.10 | description | Hairlines grow 300 ms; text alpha 200 ms |
| 2.15 | prompts, Back | alpha 160 ms; the lime bar grows in from the edge |
| ≥ 2.20 | input | The list accepts input once t ≥ 2.20 **and** every fight input has been released since `B.over` (flow R1) |
| idle | cursor; banner | The cursor bobs 3u at 1.2 s. On victory, a sheen crosses the banner text every 6 s (700 ms). The 3D winner shot drifts at 6°/s (game-feel) |
| Rematch | screen | Primary flash (160 ms, `zaPrimaryBar` `o.flash`) and the confirm pair; `zaShutGo`: bands shut over 260 ms; `startBattleA(cfg)`; prebattle's A = 0 path opens on "3" |
| Next / Change team | screen | `zaMenuGo(sc, …, −1)`: the overlay slides left and fades (160 ms easeInCubic after 40 ms); `#view3d.za-out` fades the fight to the ground; Loading or the editor enters |
| Setup / Leave | screen | `zaMenuGo(sc, …, +1)`: the same to the right |

**Defeat** uses the same structure with a quieter grammar:
- cold marquee at 40u/s;
- coral banner, no trophy, no sheen;
- the ring arc shrinks and its numeral does not change;
- no NEW BEST;
- no Next;
- game-feel's descending phrase instead of the sting.

### 4d. Code changes

1. **Remove** the results block (L808-830) and its `zaBanner` call. In `sc.draw`: `if (B.over) zaResults(this, cfg); else { this._rs = null; window.ZA_FRAME_WIN = null; }`.
2. **`zaResultsBegin(sc, mi)`** (new). It runs once per fight, on the first frame `B.over` is drawn. It writes flow R10's record before the ring reads it, so the ring can animate from the old value:

   ```js
   function zaResultsBegin(sc, mi) {
     const win = B.winner === mi, r = { t0: performance.now(), b: B, win, lb: ZA.lb || 0, rec: null, best: null, list: false };
     sc.res.sel = NET.role === 'guest' ? 1 : 0; sc.res.arm = -1;
     if (!NET.role && !B.demo) {   // flow R10: record['<trainerId>:<tier>'] = { w, l, best }
       const tr = TRAINERS[SetupScene.st.opp], key = tr.id + ':' + B.sides[1].tier, all = STORE.get('record', {}), o = all[key] || { w: 0, l: 0, best: 0 };
       const nb = win && (!o.best || B.time < o.best), n = { w: o.w + (win ? 1 : 0), l: o.l + (win ? 0 : 1), best: nb ? B.time : o.best };
       all[key] = n; STORE.set('record', all);
       r.rec = { w0: o.w, l0: o.l, w1: n.w, l1: n.l }; r.best = { old: o.best, isNew: nb };
     }
     return r;
   }
   ```

   If flow R10's own write lands first, keep a single writer: read the "before" values in `zaResultsBegin`, and let R10 write.
3. **`zaResults(sc, cfg)`** (new; the order of §4c):

   ```js
   // ================================================================ results (docs/ui/visual-endcaps.md §4) ================================================================
   const ZR = { band: 0.4, thin: 1.6, list: 1.7, gate: 2.2 };
   function zaResults(sc, cfg) {
     const mi = B.sides[meIdx()] ? meIdx() : 0, me = B.sides[mi], foe = B.sides[1 - mi];
     if (!sc._rs || sc._rs.b !== B) sc._rs = zaResultsBegin(sc, mi);
     const r = sc._rs, win = r.win, now = performance.now(), T = (now - r.t0) / 1000;
     if (zaC()) return zaResultsC(sc, r, T, cfg);                                                     // §6
     const F = zaFrame(), u = F.u, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur), L = zaLeaveL(sc);
     hot(0, 0, VW, VH, {});
     const word = win ? 'VICTORY' : 'DEFEAT', H = 104 * u, h0 = Math.min(H, r.lb);
     const band = T < ZR.band ? h0 + (H - h0) * ZA.eInOut(T / ZR.band) : T < ZR.thin ? H : H * (1 - ZA.eIn((T - ZR.thin) / 0.3));
     if (band > 0.5) zaShutter(band, word, word, T, { pal: win ? ZA_GOLD3 : ZA_COLD3, speed: win ? 70 : 40 });
     if (T < ZR.thin) { window.ZA_FRAME_WIN = null; hot(0, 0, VW, VH, { click: () => zaResultsSkip(r) }); return; }
     window.ZA_FRAME_WIN = { nx: 2 * F.X(950) / VW - 1, ny: 1 - 2 * F.Y(405) / VH, h: 0.55 };     // §4d.9
     ctx.save(); ctx.globalAlpha = 1 - L; ctx.translate((sc.leave?.dir || 0) * 32 * u * L, 0);
     zaScrim('results', E(ZR.thin, 0.32));
     zaResultBanner(win, F.Y(120), 76 * u, E(1.78, 0.32), E(1.88, 0.24), u);
     ctx.save(); ctx.globalAlpha *= E(1.92, 0.2); ctx.font = ZA.fB(24 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
     ctx.fillText(win ? `You defeated ${zaFoeTitle()}` : `${zaFoeTitle()} won`, F.X(96), F.Y(222)); ctx.restore();
     [[me, false, 1.95], [foe, true, 2.01]].forEach(([sd, isFoe, t0], k) => {
       const a = E(t0, 0.3), mine = sd === me;
       zaTeamRow(F.X(96) - 40 * u * (1 - a), F.Y(252 + 64 * k), 560 * u, 56 * u, sd,
         { foe: isFoe, name: sd.name, bust: mine ? ZA.fight?.you.bust : (NET.role ? zaBustSrc(sd.avatar) : ZA.fight?.foe.bust), win: B.winner === sd.idx, a, pop: B.winner === sd.idx ? T - 2.15 : -1 }, u);
     });
     if (T >= ZR.list) {
       if (!r.list) { r.list = true; sc.res._n = -1; }                                               // drawMenu's entrance plays from here
       const items = zaResultItems(sc, cfg), p0 = items[0].primary || items[0].dis ? 1 : 0;
       sc.res.place = i => i < p0 ? { y: F.Y(404), h: 64 * u } : { y: F.Y(480 + (i - p0) * 66), h: 56 * u };
       drawMenu(items, sc.res, F.X(376), F.Y(404), 560 * u, 66);
     }
     zaResultsRight(F, r, T, me, foe, u);                                                           // ring + pennant column (§4c)
     zaDesc(ZA.descNow, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(2.1, 0.2), E(2.1, 0.3)); ZA.descNow = '';
     ctx.save(); ctx.globalAlpha *= E(2.15, 0.16);
     zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], F.X(1488) - 170 * u, F.Y(830), u);
     backButton(() => NET.role ? zaMenuGo(sc, () => netLeave(''), 1) : zaMenuGo(sc, () => setScene(SetupScene), 1), { label: NET.role ? 'Leave' : 'Setup' });
     ctx.restore(); ctx.restore();
   }
   const zaResultsSkip = r => { const T = (performance.now() - r.t0) / 1000; if (T > 0.4 && T < ZR.thin && r.gate) r.t0 -= (ZR.thin - T) * 1000; };
   ```

   - `zaResultsRight(F, r, T, me, foe, u)` draws `zaRecordRing(F.X(1350), F.Y(196), 78 * u, r.rec, T - 2.05, u)` when `r.rec` exists, then the two `zaStatPair`s at 312 / 420 (online: 120 / 228). Pass `o.a = E(2.30, 0.2)` / `E(2.38, 0.2)`, and for NEW BEST `o.gold = true, o.stamp = 1 + 0.4 * (1 - ZA.eBack((T - 2.7) / 0.18, 1.6))` once T ≥ 2.7.
   - `r.gate` is set by the update (step 6) when every fight input has been up at least once since `B.over`.
4. **`zaResultItems(sc, cfg)`** (new):

   ```js
   function zaResultItems(sc, cfg) {
     const mi = meIdx(), win = B.winner === mi, foeName = B.sides[1 - mi]?.name || 'your opponent';
     if (NET.role) return NET.role === 'host'
       ? [{ label: 'Rematch', primary: true, act: () => zaShutGo(sc, onlineRematch), desc: `Fight ${foeName} again.` }, { label: 'Leave', act: () => zaMenuGo(sc, () => netLeave(''), 1) }]
       : [{ label: `Waiting for ${foeName}\u2026`, dis: true, ping: true, desc: 'Only the host can start a rematch.' }, { label: 'Leave', act: () => zaMenuGo(sc, () => netLeave(''), 1) }];   // flow R12 swaps the first for "Ask for a rematch"
     const st = SetupScene.st, nx = TRAINERS[(st.opp + 1) % TRAINERS.length], nxName = `${nx.title} ${nx.name}`.replace(/Pokemon/g, 'Pok\u00E9mon');
     return [
       { label: 'Rematch', primary: true, desc: `Fight ${zaFoeTitle()} again with the same teams and arena.`, act: () => zaShutGo(sc, () => { startBattleA(cfg); AUDIO.playMusic(cfg.music); }) },
       ...(win ? [{ label: `Next: ${nxName}`, open: true, desc: `Take on ${nxName}, with the same team and arena settings.`, act: () => zaMenuGo(sc, () => { st.opp = (st.opp + 1) % TRAINERS.length; SetupScene.go(); }, -1) }] : []),
       { label: 'Change team', open: true, desc: 'Edit your team, then carry on from battle setup.', act: () => zaMenuGo(sc, () => setScene(EditScene(st.team, SetupScene)), -1) },
       { label: 'Battle setup', desc: 'Change your team, opponent or arena.', act: () => zaMenuGo(sc, () => setScene(SetupScene), 1) },
     ];
   }
   ```

   `EditScene(ti, back)` is flow R5's signature. Until R5 lands, Change team opens `EditScene(st.team)` and returns to Teams.
5. **`zaPrimaryBar` disabled look.** The guest's status slab is a `zaRow` `it.dis` row placed in the primary's 64u slot, so no bar is ever drawn without an action (fixes R14).
6. **Input.** These are called from the update wrapper (§3d.7).

   ```js
   function zaResultsUpdate(sc, dt, cfg) {   // offline; replaces ui.js L415-418
     updateBattle(dt);
     const r = sc._rs; if (!r || sc.leave) return;
     r.gate ||= zaFightInputsUp();
     if (KEYS.Space && !KEYS.Enter) INPUT.prev.OK = INPUT.cur.OK;                                        // flow R1: Space is dodge, not confirm, here
     if (MOUSE.downR && !KEYS.Escape && !KEYS.Backspace && !INPUT.cur.B) INPUT.prev.BACKK = INPUT.cur.BACKK;   // …and RMB is move 2, not Back
     const T = (performance.now() - r.t0) / 1000;
     if (T < ZR.thin) { if (okHit()) zaResultsSkip(r); return; }
     if (T < ZR.gate || !r.gate) return;
     runMenu(sc.res, zaResultItems(sc, cfg), dt);
     if (backHit() || INPUT.hit('START')) zaMenuGo(sc, () => setScene(SetupScene), 1);
   }
   function zaResultsNet(sc) {   // online: our list first, then online.js L453-456 is fed nothing (zaSwallowMenu)
     const r = sc._rs; if (!r) return; r.gate ||= zaFightInputsUp();
     const T = (performance.now() - r.t0) / 1000; if (T < ZR.gate || !r.gate || sc.leave) return;
     runMenu(sc.res, zaResultItems(sc, null), 1 / 60);
     if (backHit()) zaMenuGo(sc, () => netLeave(''), 1);
   }
   ```

   Note: `runMenu` would let the cursor rest on the guest's disabled slab (it has no `act`). Start the guest on Leave (`sel = 1`, set in `zaResultsBegin`), and skip `dis` rows by stepping again in a small wrapper around `runMenu` when the new `sel` is disabled.
7. **`ZA_DESC`**: each result item carries its own `desc` (above). Static lines: `Leave: 'Leave the match and go back to the lobby.'`.
8. **Music**: game-feel §4.8 (fade the battle music over 1.0 s at `B.over`, then the sting or phrase).
9. **Winner framing** (`src/battle/camera.ts`, for the outro shot that game-feel §4.7-4.8 / wow-features §2 add). The results ask for the winner's box inside x 680-1220u, y 110-700u, published as `window.ZA_FRAME_WIN = { nx, ny, h }` (screen NDC of the box centre and its wanted height as a fraction of VH). A helper shifts the shot's look point so the subject lands there:

   ```ts
   /** Put a shot's subject at screen NDC (nx, ny) instead of the centre (docs/ui/visual-endcaps.md §4d.9): the results keep their
    *  columns left and right and leave the middle for the winner. Returns the look point to pass to cine(). */
   offsetLook(pos: Vector3, subject: Vector3, nx: number, ny: number, out = new Vector3()) {
     const fwd = this.tmpA.copy(subject).sub(pos), d = fwd.length() || 1; fwd.divideScalar(d);
     const right = this.tmpB.crossVectors(fwd, UP).normalize(), up = this.tmpC.crossVectors(right, fwd), t = Math.tan((this.cam.fov * Math.PI) / 360);
     return out.copy(subject).addScaledVector(right, -nx * t * this.cam.aspect * d).addScaledVector(up, -ny * t * d);
   }
   ```

   - The shot's owner eases toward the target: `k += (1 − k)·(1 − exp(−dt/0.25))`, `look = offsetLook(pos, chest, fw.nx·k, fw.ny·k)`.
   - It picks the distance so the box is `fw.h` of the screen height: `d = clamp(boxH / (2·tan(fov/2)·fw.h), 2.5, 16)` (then `keepClear`, camera.ts L230).
   - Before 1.6 s `ZA_FRAME_WIN` is null, so the splash beat stays centred. Phones never set it.
   - Add `ZA_FRAME_WIN?: { nx: number; ny: number; h: number } | null` to `interface Window` (globals.d.ts L78).
   - `tmpA`, `tmpB`, `tmpC` and `UP` (`new Vector3(0, 1, 0)`) are module scratch vectors.
10. **Copy** (R7, R17): proper-case names from `B.sides[i].name`; trainer titles through `zaFoeTitle()` with "Pokémon"; numbers through `zaNum`; "Pokémon left" is never abbreviated.

---

## 5. Transitions

| From → to | What the player sees |
|---|---|
| Fight → Pause | Blur and scale on the frozen frame (200 ms), the HUD out (150 ms), the overlay builds in over 360 ms (§3c) |
| Pause → Fight (Resume, Esc, B) | The fight runs at once; the overlay fades out in 140 ms; the HUD fades back in over 400 ms |
| Pause → Controls → Pause | `zaMenuGo(−1)`; Controls enters; its Back returns to the pause with the short Back entrance and the cursor on Controls. The frozen frame re-renders twice, then holds (`resumed` rule, §3d.3) |
| Pause → Restart, Results → Rematch | The shutter shuts (260 ms easeInCubic), the fight restarts behind black, prebattle §5's A = 0 path opens it on "3" (420 ms). Online, the host closes its own shutter; the guest cuts when the `rematch` message arrives |
| Pause → Quit, Results → Setup / Leave | Overlay slides +32u and fades, `#view3d.za-out` fades the fight to the page ground (160 ms), then the kit's Back entrance on Setup / Menu / Online |
| Results → Next / Change team | The same, to the left (forward); Loading's matchup card or the editor enters |
| KO → Results | Game-feel §4.7's cinematic (HUD out, letterbox), then the bands grow out of that letterbox into the splash: one continuous black frame, no cut |

---

## 6. Phones (`zaC()`)

The user plays on PC. These are the minimum so phones don't fork:
- **Pause** (`zaPauseC`): today's centred compact list through `drawMenu`'s compact branch, which carries the new rows (white slab, cursor, armed coral). No card, no blur (`zaHold` is skipped on phones: CSS blur on a phone GPU costs more than it shows), the even scrim at 0.6, the compact header, and the compact Back pill (top right) labelled "Resume".
- **Results** (`zaResultsC`):
  - Splash bands 48 px with a 96 px marquee, 1.2 s, skippable.
  - Then one full-screen column: banner 44 px tall at y 8; the two team rows at 40 px; one stats line in `ZABodyR` 13 px ("2:41 · 37 hits · 1,840 damage"); compact list rows (44 px).
  - No ring, no right column, no `ZA_FRAME_WIN`.

---

## 7. Verification

Captures at 1536×864 (the harness default, saved at 1920×1080 device px), 1920×1080 CSS (u = 1.25) and 1280×720 (u = 0.833). Frame-step as the testing memory note describes, but **use real timestamps for the endcap clocks**: they read `performance.now()`, so a synchronous stepper must advance a fake clock or sleep between frames.

**Pause**
- Capture at 0.05, 0.15, 0.35 and 0.6 s after Esc; with each row selected; with Restart armed; in the settings sub-list; online paused by the opponent.
- No pixel of a float, the foe tag, a callout or the HUD (sample the old HUD boxes: the card at (20-90, 704-798), the rhombi around (1206, 700), the timer pill at (1394-1515, 20-59)). Each must read as scrim over blurred 3D.
- Selected and unselected labels start at the same x (±0.5 px). The list's top and bottom equal the card's (120 / 534u, ±1 px). Exactly one lime cursor; at most one white slab.
- Armed: the slab's centre pixel is `#dc5f6f` ±10, and the description reads "Press Enter again to restart. Esc cancels." Esc disarms without resuming; a second Esc resumes.
- Pause, resume, pause again: the rows slide in both times (P5).
- **GPU:** DevTools Performance, 5 s paused at 1920×1080. After the first three frames, no `GPUQueue.submit` / WebGL draw calls come from the 3D canvas. Resize the window while paused: the frozen frame re-renders (never black).
- After Restart and Quit, `#view3d` has neither `za-hold` nor `za-out` once the next scene shows.

**Results**
- Victory and defeat, offline; host and guest online. Capture at t = 0.2, 0.9, 1.75, 2.0, 2.4 and 3.0 s.
- No HUD, foe tag or float pixels from t = 0; no marquee pixels inside the banner rect (0-820 × 120-196) once the banner has begun.
- The winner's projected box (`R3D.battle.project` on its bounds) lies inside x 680-1220u, y 110-700u at t ≥ 2.0 (once the outro shot exists).
- Ring: arc extent equals the win rate ±1°; NEW BEST only when `B.time` beats the stored best; the numeral changes only on a win.
- Input: hold Enter, Space, RMB or pad A through the KO; nothing fires before t = 2.2 and a release; Space and RMB never act on this screen; Enter at 0.5 s skips to 1.6 s and does not rematch.
- Rematch: the shutter closes, the new fight opens from shut, and the countdown ring starts at "3".
- One accent bar; one lime cursor. No neon: no `zaGlass` glow and no coloured `shadowColor` on either screen, except the cached hollow strips and the kit header's soft glow.
- `prefers-reduced-motion`: no drift, no pops, no shake, no scale on `#view3d`; fades only.

---

## 8. Open questions for the user

1. **DEFEAT's palette.** Cold-steel hollow letters at a slower drift (proposed), or the same gold as VICTORY?
2. **Hide the HUD while paused?** Proposed yes: the match card shows both teams' HP, the clock and the damage, and a sharp HUD over a blurred fight reads as still live.
3. **Splash length.** 1.6 s, skippable from 0.4 s, adds about 0.5 s before Rematch compared with today. For back-to-back rematches, 1.0 s may suit you better.
4. **Blur on the paused fight.** 6 px on the compositor, with the 3D frozen under it. If a weak GPU stutters on the transition, a Settings toggle can turn it into a plain dim.
5. **Pause music.** Duck to 40% (proposed), 50% (wow-features) or mute (game-feel)?
6. **Record online.** Offline only (flow R10). Online could count wins against a named player instead.
