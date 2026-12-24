# Visual plan: one Legends Z-A system for every screen

Written 2026-12-24 against `0c8b6836` plus that day's working tree, which has uncommitted edits in `src/battle/battle3d.ts` and `src/battle/trainer.ts` (the camera-near trainer fade). Line numbers are for `public/ui/za-theme.js` unless a file is named. They will drift.

**What this merges**

| Doc | Covers |
|---|---|
| `docs/ui/vibecoded-tells.md` | The tells, the 40-check rubric (baseline 19/80), recommendations R1-R19 |
| `docs/ui/visual-front.md` | Title, Main menu, Credits, and **the kit** (§2) |
| `docs/ui/visual-prebattle.md` | Battle setup, Loading, the countdown and the intro overlay |
| `docs/ui/visual-builder.md` | Teams, Trainer teams, Team editor, the 3D stage |
| `docs/ui/visual-menus.md` | Online, Wait/Status, Profile, 3D trainer, Settings, Controls |
| `docs/ui/visual-hud.md` | Battle HUD, battle log, 3D framing (trainer, lens), KO, choose-next |
| `docs/ui/visual-endcaps.md` | Pause, Results |

- `docs/ui/premium-game-ui.md` did not exist when this was written.
- Behaviour stays with `docs/improve/flow-audit.md` (R-items), `bug-audit.md` (B-items), `game-feel.md` (§4.x) and `wow-features.md`. This plan only places the items the visuals depend on.
- Checked against the refs `za_za-clubmenu.jpg`, `za_tm.jpg` and `za_battles.jpg`, and the captures `02-menu.png` and `15-battle-mid.png`.

**How to use this doc**
- §1 (tokens) and §2 (rules) are the single source of truth. Where a screen doc disagrees, this plan wins. §5 lists every override, so nobody has to hunt for them.
- The screen docs keep the detailed layouts, code sketches and measurements. Each package in §3 names the sections it implements.
- Packages own disjoint functions in `za-theme.js`, so two agents can work at the same time (§3.4).

**House rules** (unchanged)
- Never edit `core.js`, `ui.js`, `online.js`, `render.js`, `teambuilder.js` or any other file written by `tools/import-ui.mjs`. Override them from `za-theme.js`.
- 3D changes go in `src/`.
- `TUNE.DMG_SCALE` is not touched.
- No downloads without the user's OK. The three OFL font files and every rip in §6 are asks.
- Never open `KIE AI - API KEY.txt`.

---

## 0. Verdict

The theme already has the right parts:
- the HUD card, the rhombus palette and the foe tag;
- header top left, description bottom centre, Back bottom right;
- real icon sets, no emoji;
- Poké Ball placeholders and head-cam lineups.

It reads as "vibecoded" for four reasons:
1. **It is the generic version of Z-A.**
   - Selection is a neon glow ring plus a scale-up, where Z-A uses a white slab and a lime chevron.
   - Display type is condensed italic, where Z-A's is wide and upright.
   - The ground is royal blue with clip-art, where Z-A's is cerulean or teal.
   - The accent is a pale neon `#7ff6ff`, and the Battle card is violet.
2. **There is no system.** About 45 radii, 94 spacing constants, 5 scale functions, 152 hex literals, one UI sound and four per-frame lerps.
3. **In battle, floating words own the centre of the screen, and the lens is blocked.** Your own trainer, street-tree canopies and tall grass sit between the camera and your Pokémon.
4. **The end of every fight is a template**: a jam-game pause stack and four KPI tiles.

| | Today | After this plan |
|---|---|---|
| Selection | Cyan glow ring + 3.5% scale | `#fefefe` slab with a slanted end + lime `#b5d647` chevron |
| Ground | Royal blue + hatch + four clip-art glyphs | Link Play navy-cerulean (hubs) or za_tm teal (lists) |
| Type | M PLUS Rounded 800 with a dark stroke; Barlow Condensed Italic | Wide caps `ZADisp` + condensed `ZABody` / `ZABodyR`, no strokes |
| Actions | Every action looks like a list row | One flat `#1fd9ff` primary bar per screen |
| Prompts | Prose pills; two Esc prompts | Glyph + verb beside one Back with Z-A's lime bar |
| Battle centre | Up to 8 floating words and numbers | Numbers at the HP bars, words in a Z-A log, one banner per side |
| End of fight | Navy wash + KPI tiles | Hollow-gold bands, Royale team rows, record ring, one Rematch |

**Rubric.** 19/80 today. K1 and K2 alone should reach about 40. All packages together target the release bar: 64/80, with C1, C5, T1, L1, L7, A1 and P1 passing (§3.5). **T1 cannot pass until the display font files are added (§6 Q1).**

**Order:** K1 ∥ K2 → S2 ∥ H → F ∥ P → E ∥ B → M ∥ S1 → X (§3.3).

---

## 1. Design tokens

**Units.** Every size is in `u`, the scale of the 1536×864 design frame:
- u = 1 at 1536×864 CSS (the user's setup);
- u = 1.25 at 1920×1080 CSS;
- u = 0.833 at 1280×720.

**Where tokens live.** Tokens live on `ZA`. K1 adds `window.ZA = ZA` right after the object, so `src/` can read them. A top-level `const` in a classic script is not a window property.

### 1.1 Frame and grid

| Token | Value | Notes |
|---|---|---|
| `zaFrame()` | `u = min(VW/1536, VH/864)`, frame centred (letterboxed); `F.X(v)`, `F.Y(v)` map frame px | All menus. From visual-front §2.1 |
| `zaHU()` | Sizes ×u, positions measured from the real screen edges | Battle HUD only: it hugs the edges at any aspect ratio (visual-hud §2.1) |
| `zaC()` | `VH < 500` or `VW < 720` | Phones keep their compact pixel layouts. They get the new colours, rows and cursor only |
| Content edge | x 96 → 1440 | Header text, columns and description hairlines start and end here |
| Header | Glyph centre (64, 55); text from x 96, centred on y 55 | Tab bar instead: centred on x 768, text y 64, underline y 88 |
| Content box | y 120 → 720 (lists); y 180 → 708 (Link Play cards and tiles) | Nothing sits between 720 and 740, except art breaking out of a card |
| Description | Centre y 754; hairlines from 96 and 1440 to 17u from the text | `zaDesc` |
| Prompts | Right edge `F.X(1488) − 170u`, centre y 830 | `zaPrompts` |
| Back | Right edge 1488, centre y 830; lime bar 3u tall from x 1508 to the screen edge | `backButton` |
| Columns, list + detail | 96-656 \| 720-1440 (gutter 64) | Setup, Teams, Trainer teams, Settings, Pause, Results (left column), Credits |
| Columns, stage + list | 96-856 \| 888-1440 (gutter 32) | 3D trainer, Controls |
| Columns, editor | 96-424 \| 456-856 \| 888-1440 (gutters 32) | Team editor |
| Columns, Link Play | Cards 422 wide at x 96 and 540 (gap 22), tiles at 988-1440 | Main menu |
| Columns, Online | Cards 360 wide at x 96 and 480, tiles at 872-1440 | Online |
| HUD safe area | 48u left and right, 36u top and bottom | Only the log strips and the match-panel slabs bleed to the edge |

| Ground | Screens |
|---|---|
| `zaBg('link')` | Main menu, Online, Wait, Status |
| `zaBg('list')` | Setup, Teams, Trainer teams, editor, pickers, Profile, 3D trainer, Settings, Controls, Credits; also under Loading's arena backdrop |
| Over 3D (navy scrims, §1.2) | Pause, choose-next, Results, intro, host wait |

### 1.2 Colour roles

**Grounds and scrims**

| Token | Value | Job |
|---|---|---|
| `bgLink` | Base `#03183a`. Corner light `rgba(31,159,195,0.95)` (top right) and `rgba(28,158,194,0.95)` (bottom left), each fading through `rgba(2,128,168,0.5)`. White streaks at 3.5-8%. Halftone dots `#bfefff` at up to 22% | Link Play hub ground (visual-front §2.3) |
| `bgList` | Diagonal `#1b78a8 → #1590ad → #1aa7b0`, plus a radial `rgba(170,235,245,0.28)` at (0.62w, 0.4h). Streaks at half strength | za_tm list ground |
| `scrim` | `rgba(1,22,51,a)` | Every wash over 3D. Never `#000` |
| `band` | `rgba(11,11,15,0.9)`, hard edges | Splash bands and the shutter; the GO band uses 0.78 |

**Surfaces** (no borders on any of them)

| Token | Value | Job |
|---|---|---|
| `row` / `rowHov` / `rowOn` | `rgba(255,255,255,0.10)` / `0.18` / `#fefefe` | List rows: idle, hover, active (with `zaSlabPath`) |
| `ghost` / `empty` / `dis` | White at 0.06 / 0.04 / 0.05 | Ghost actions, empty slots, disabled rows |
| `slab` | `rgba(5,22,54,0.62)` | Link Play tiles |
| `slabD` | `rgba(1,40,60,0.32)`; footer `rgba(1,30,48,0.42)` | Card bodies on the list ground; backing for all small text |
| `card3D` | Body `rgba(1,22,51,0.78)`, footer `rgba(1,14,34,0.88)` | Cards drawn over 3D (pause) |
| `darkA → darkB` | `#0d2f5e → #0a1c40` at 0.94 | Unlit art card |
| `litA → litB` | `#2f86dc → #3fc6f2`, vertical | Lit card or tile, focused grid tile, "you" cards (same values as `youA → youB`) |
| `chip` | `#1c2a44` | Value and type chips (za_tm's "WATER" chip) |
| `sqW` | `#e6e9ed` | Icon square inside a white slab |
| `hudSlab` | `rgba(1,14,34,0.62)` | HUD tags, ring discs, prompt and recharge slabs |
| `strip` | `rgba(12,18,34,0.62)` | HUD log strip |
| `hudTile` / `tileOn` | `rgba(255,255,255,0.26)` with a 0.45 rim / `#5ba3bb` | Party tiles / the active party shield |

**Text and ink**

| Token | Value | Job |
|---|---|---|
| white | `#fff`; secondary 65-75%; fine print 45% | All text on dark |
| `ink` | `#062039` | Text on accent, mint, gold and light chips |
| `inkL` | `#2e2d32` | Labels on a white slab or strip |
| `inkT` | `#0b6f86` | Values and ✓ on a white slab |
| `val` | `#bfefff` | Values on idle rows |
| `penInk` | `= ink` | Text on mint pennants (§5 O2; one token to flip if the user prefers white) |

**Accents** (each has one job)

| Token | Value | Job | Never |
|---|---|---|---|
| `lime` | `#b5d647` | The cursor. Also Back's bar and the tick at a ring's head | Anything else |
| `accent` | `#1fd9ff` | The one primary bar per screen. In the HUD: held rim, ready ping, charge ring. Also progress fill, crosshair dot, timer glyph | Headings, labels, borders, rails |
| `mint` | `#1ce1b6` | Pennants (LEAD, IN USE, LV, ARENA, TIP, CONNECTED), toggle on, "Strong" | Text on white (1.67:1) |
| `cue` | `#3fd6c6` | ▲▼ scroll cues, ✓ marks, tab underline, ring arc, spinners, radar ping | |
| `gold` | `#ffd447` | Crit numbers, NEW BEST, Setup's "ready" VS, the "Not active in PokeArena yet." note, level-gap warning | Section labels, LEAD, headers |
| `hair` | `rgba(255,255,255,0.28)`, 2u | Description hairlines, the VS rule | Panel borders |

**Splash**

| Token | Value | Job |
|---|---|---|
| `goldS`, `goldG`, `goldF` | `#f6dc98`, `rgba(255,196,84,0.65)`, `rgba(140,100,36,0.28)` | Hollow-gold marquee: title, intro, VICTORY, VS (`ZA_GOLD3`) |
| `lossS`, `lossG`, `lossF` | `#cfd8e6`, `rgba(150,175,210,0.45)`, `rgba(40,60,90,0.30)` | DEFEAT marquee (`ZA_COLD3`) |

**Sides** (fixed on every screen: Setup, Loading, plates, HUD, log, results)

| Side | Banner fill | Cards | Rows, log block, result banner |
|---|---|---|---|
| You | `you #4faecc` | `youA → youB` `#2f86dc → #3fc6f2` | `youD #2a8db0` |
| Foe | `foe #dc5f6f` (also armed rows, warnings, the message line, the lock-on triangle) | `foeA → foeB` `#dc5f6f → #9b3047` | `foeD #c3455a` (also the foe's title pennant) |
| Field | | | `sys #46607a` |

**Gauges and states**

| Token | Value |
|---|---|
| HP ramp, both sides | `hpG #41cd74` (above 50%), `hpY #e6c94b` (above 20%), `hpR #ef5350`. `chunk #fb6856`. `hpTrack rgba(1,14,34,0.55)`. Heal grow `rgba(190,255,214,0.85)` |
| Lv | `lvPill #5aa6be` with `lvText #eafcff`. Used wherever a level sits on art, a tile or the HUD. The foe's Lv is plain `lvText`, with no pill |
| Moves | `cdDark #363b4e`, `cdFill rgba(191,243,255,0.8)`, locked `#2b3042`, move in use `cueM #a7ecd7`, party ◀▶ `caret #b3f3f5`, Mega segments `megaSeg #f7a6ff` |
| Stats | Nature up `#ffadb9` / down `#a9d8ff` on `slabD`; `#c23a55` / `#2a6cc0` on white. Stage chips ▲ `#7cf0a4` / ▼ `#ff9aa8` |
| Damage numbers | Normal `#fff`, super effective `#ffb36b`, crit `gold`, not very effective `#b9cfe6`, heal `#7cf0a4`, poison `#d8a6ff`, burn `#ffb27a`, other `#e6e6e6` |
| Crosshair | Arcs white; on target `#ff8a9a`; dot `accent` |
| HUD text outline | `shade rgba(1,14,34,0.5)` |
| Types | `TYPE_COLOR` (core.js) on discs and chip squares. `zaTypeDeep(t)` (pulled 22% toward `#182034`) on every rhombus, in the HUD and the editor. **Never text on a type colour** |
| Portrait pastel | `pastT #c4ecfd → pastB #f4c4dc`, pulled 16% / 30% toward the type colour (`portrait.ts` `tint()`, `zaPastel`, the stage backdrop) |
| Category discs | Physical `#e2603a`, Special `#4f7ce8`, Status `#8c8ca0` |
| Weather squares | Sun `#d4701f`, rain `#2f64b8`, sand `#a68634`, snow `#4a9cb8` |

**Retired.** None of these may appear once the packages land:
- `ZA.cyan #7ff6ff`, `cyanD`, `pink #ff4f78`, `green #3fdc6a`, `mute`, `navy`/`glass`, and `line` used as a border;
- the violet card `#6a4be0 → #2a2c9a`;
- foe-blue `#86d4ff`, and you-green `#7cf0a4` as a side colour (it stays as heal and stage-up);
- `#e8456b`, `#35e6d6` and `#7ff6ff` in `battle3d.ts`;
- `#ffe36b`, `#4cd964`, `#ffcc00` and `#ff3b30` in the pad wheel;
- gradient-filled text.

### 1.3 Type

| Token | Target face | Stopgap until the files are added | Job |
|---|---|---|---|
| `ZA.fD(px)` | `ZADisp`: Archivo, wdth 125 / wght 800. Picked by the overlay test (§6 Q1); alternatives Unbounded 700, Lexend Zetta 700 | `Bungee` alias (M PLUS Rounded 800) | Wide caps: headers, tabs, card titles, pennants, primary-bar label, numerals, marquee |
| `ZA.fB(px)` | `ZABody`: Barlow Semi Condensed 600 | `Silkscreen` alias (M PLUS Rounded 700) | Labels, names, values, prompts, description, everything in the HUD |
| `ZA.fBR(px)` | `ZABodyR`: Barlow Semi Condensed 500 | `'ZA Body'` (M PLUS Rounded 500; it already ships and is unused) | Sentences: card bodies, the log, helper lines, fine print |

**Rules**
- Code asks for `ZA.fD` / `ZA.fB` / `ZA.fBR`, never a literal family name.
- Reset `ctx.letterSpacing` to `'0px'` after every tracked draw.
- Once the user OKs the files, K1.2 also repoints the CSS aliases `Bungee` and `Silkscreen` to the `ZABody` file (Barlow Semi Condensed 600). The generated screens then follow with one CSS edit, and no fourth file is needed.

| Role | Face | Size (u) | Tracking | Notes |
|---|---|---|---|---|
| Marquee (splash bands) | D, hollow | 186 | 0.04 em | Cached strip, caps ≈134 |
| GO! | D | 128 | 5u | White, gold glow |
| VS (Loading) | D, hollow | 120 | 0.04 em | |
| Countdown digit | D | 84 | 0 | White, soft shadow |
| Title wordmark | D | 76 | 0.04 em | |
| Big value on a detail card / Wait code cells | D | 72 | 0 | |
| Record numeral | D | 64 | 0 | |
| VICTORY / DEFEAT banner word | D | 56 | 2.2u | |
| Art-card title (two lines) | D | 36 | 0.72u | |
| Primary-bar label | D | 34 (30 when long) | 0.08 em | Ink |
| Screen header, overlay title | D | 30 | 0.12 em (3.6u) | Header glow (§1.5) |
| Arena / card title, Online code cell | D | 28-30 | 0.04 em | |
| Tab label | D | 28 | 0.15 em (4.2u) | |
| Art-card sub-line | D | 14 | 0.25 em | 45-50% white |
| Section label (CAMERA, MOVES) | D | 13 | 0.2 em | 65% white |
| Pennant, chip, tag | D | 11-13 | 0.07-0.12 em | `penInk` on mint |
| Player / trainer name on a card or stage | B | 40-44 | 0 | Proper case |
| Detail-strip name, HUD Pokémon name | B | 28 | 0 | |
| Description, tile label, Back, list item names | B | 26 | 0 | |
| Option-row label and value | B | 24 | 0 | |
| Prompt verbs, tile titles, member names | B | 22 | 0 | |
| HUD move labels and HP numbers, small buttons | B | 20 | 0 | |
| HUD banners and prompts, stat labels, news-bar label | B | 18-19 | 0 | |
| Sub-lines, field tags, footer labels | B | 16-17 | 0 | |
| Column heads, Lv pill | B | 14 | 0 | The pill uses 0.84h for the number and 0.56h for "Lv." |
| Party key digit | B | 13 | 0 | Secondary hint |
| Credits and card prose | R | 22 (leading 32) | 0 | |
| HUD log | R | 19 | 0 | Sentence case |
| Card body text, sub-lines | R | 17-18 | 0 | |
| Helper lines / fine print | R | 15-16 / 14 | 0 | Fine print at 45% white |

**Floors**
- Must-read text is at least 18u (22.5 px at 1080p; XAG's PC floor is 18 px).
- Secondary text is at least 14u. Wide-caps pennants are at least 11u.
- Nothing is smaller than 11u.
- At 1280×720, secondary text must stay at or above 12 px.

**Effects**
- Menus: display and body text get no stroke. Display text over art gets a soft shadow: `rgba(1,22,51,0.45-0.6)`, blur 6-10u, offset y 3-5u.
- HUD: `zaHudText` draws a `shade` outline at 0.09 em, 0.05 em lower, then the fill. This is the only text stroke allowed anywhere.

### 1.4 Radii, cuts, strokes

| Token | u | Used for |
|---|---|---|
| `r.xs` | 4 | Primary and news bars, chips, HUD slabs and banners, the warning strip |
| `r.sm` | 6 | HUD portrait (the ref is ≈6; visual-hud used 10), party tiles, row icon squares, choose-next art clip |
| `r.md` | 8 | Option, ghost and lobby rows; small buttons; code cells; tiles up to 64u |
| `r.lg` | 14 | Detail cards (strip on top, body below), stages, head-cam tiles 92-132u, member cards, choose-next cards, the Profile card |
| `r.xl` | 20 | Link Play art cards and tiles (Menu, Online), Loading fighter cards |
| `pill` | h/2 | Lv pill, toggles, Back's hover pill |
| Gauges | 0 | HP bars (with the stepped foot), party HP lines, stat bars, progress hairlines |

**Cuts**
- Pennant point: 0.36h (`zaPennant`).
- Selected row (`zaSlabPath`): grows 8u to the left; slanted right end at +12u (top) and +24u (bottom).
- Rhombus: `zaDiamond`.
- HP bar foot: a 45° step.
- Active party shield: a V point 8u deep and 12u wide.

**Strokes.** Panels, rows, tiles and cards have none. These are the only strokes:

| Element | Stroke |
|---|---|
| Hairlines | 2u `hair` |
| Cursor edge | 0.03 × its size, `rgba(3,24,58,0.45)` |
| Rhombus rim | 2u white at 88%; 3u `accent` while held |
| HUD portrait | 2u white at 75% inside, plus a 1u navy hairline at 35% outside |
| HP bar edge | 1u `rgba(1,14,34,0.55)` |
| Crosshair | 1.75u white over 3.5u navy at 0.6 |
| Lock-on brackets | 2.5u white over 4.5u navy at 0.55 |
| Ghost key caps (Controls) | 1.5u white at 16% |

### 1.5 Shadows and glows

Anything not on this list is a bug.

| Where | Value |
|---|---|
| Header and active-tab text | `rgba(140,230,255,0.55)`, blur 14u |
| Display text over art (card titles, logo, banner word, names on busts) | `rgba(1,22,51,0.45-0.6)`, blur 6-20u, offset y 3-5u |
| Hollow marquee and VS | Baked once into cached strips (`zaHollowText`). Never blurred live |
| GO! | `rgba(255,196,84,0.8)`, blur 20u, for its 0.75 s only |
| HUD timer halo | `rgba(31,217,255,0.55)`, blur 0.35 × px |
| MEGA ring | 8u, breathing 0.7 ↔ 1 over 1.4 s |
| Setup's VS rule while FIGHT! is focused | 8u gold |

**Budget.** At most 2 live `shadowBlur` passes per frame in menus and 3 in battle (timer, one number, MEGA). Never on selection, rows, buttons, bars or rhombi.

### 1.6 Spacing

- **Base 4u.** Scale: 4, 8, 12, 16, 24, 32, 48, 64.
- **Option row:** h 56, gap 8 (pitch 64). Between groups: a 24u gap, or a 28u section label plus a 12u gap.
- **Item rows** (rows that hold art):
  - L 72 (pitch 88): Teams and Trainer teams;
  - S 50 (pitch 58): the trainer list; lobby rows use 52 (pitch 60);
  - XS 40 (pitch 46): Controls.
- **Insets:**
  - rows: label at +28u, value's right edge 20u from the end;
  - tiles: label at +24u;
  - cards: body padding 24u; strip glyph at +32u, strip title at +60u.
- **Primary bars:** column-foot hero bars sit at y 640-720 on every screen that has one (Setup, Teams, Trainer teams, 3D trainer), so they line up from screen to screen. Results' 64u bar sits at 404-468, under the team rows. The news bar is 322×41u at (1118, 115).

### 1.7 Motion

**Easings**

| Name | Curve | For |
|---|---|---|
| `ZA.ease` | easeOutCubic (exists today) | Entrances |
| `ZA.eIn` | easeInCubic | Exits, bands closing |
| `ZA.eInOut` | easeInOutCubic | State to state: bands opening, tab underline, logo morph |
| `ZA.eBack(x, c)` | easeOutBack, c 1.2-1.6 | Pops: cursor, tiles, stamps, art breakout |
| `ZA.breathe(t, p)` | Sine 0 → 1 → 0 | Idle loops |

**Durations**

| Token | Value |
|---|---|
| Row entrance | x −32u → 0 + alpha, 240 ms, 40 ms stagger |
| Right column / card entrance | x +32u (or y +16-24u) → 0, 280 ms, from +60 ms |
| Art and busts | y +40u, scale 0.96 → 1, 320-340 ms easeOutBack(1.2) |
| Tile pop | Scale 0.8-0.85 → 1, 180 ms easeOutBack(1.3), 30 ms stagger |
| Primary bar | y +12u → 0, 240 ms, from +200 ms |
| Description | Hairlines grow 300 ms, from +300 ms |
| Cursor | Arrives 180 ms easeOutBack at +360-380 ms. On move: pops 140 ms and travels 6u along its axis. Idle bob 3u, 1.2 s sine |
| Back entrance | Everything x −24u → 0 + alpha, 180 ms, no stagger |
| Scene exit | 40 ms press dip, then alpha → 0 and x ∓32u over 160 ms easeInCubic (`zaMenuGo`) |
| Overlay dismiss | 140 ms easeInCubic |
| Value cycle | Old value out −12u·d over 90 ms; new value in from +12u·d over 120 ms. The pressed caret nudges 4u out and back over 120 ms |
| Arm (delete, restart) | White → coral 120 ms + two ±3u shakes over 160 ms |
| Delete row | h → 0 + alpha, 180 ms easeInCubic; the rows below follow (τ 70 ms) |
| Primary press | White flash 0.9 → 0 over 160 ms; the action fires at +110 ms |
| Tab switch | Underline slides 220 ms easeInOutCubic; the diamond turns 90° |
| Shutter close / open | 260 ms easeInCubic / 400-420 ms easeInOutCubic |
| Marquee drift | 70u/s (title, intro, victory); 40u/s (defeat) |
| HUD events | Banner opens 140 ms, number pops 120 ms, pings 260 ms, log rows enter 200 ms |
| HP | Chunk holds 350 ms, then drains (τ 200 ms). Heals grow in (τ 120 ms). 60 ms white flash on drops of 5% or more |

**Followers** use `1 − exp(−dt/τ)`:

| τ | Follows |
|---|---|
| 35 ms | White slab |
| 60 ms | Lit card, log rows |
| 70 ms | Tiles and rows sliding (reorder, delete) |
| 90 ms | Focus linkage, stat bars |
| 250 ms | Camera framing toward `ZA_FRAME_WIN` |

**Rules**
- Every clock reads `performance.now()`. No per-frame lerp constants (R8).
- Count-ups are banned. A changed value fades in with a 6u rise.
- **`ZA.calm`** (`prefers-reduced-motion`): every slide and scale becomes a 120 ms fade. No bob, breathe, shake, tilt, marquee drift, ping, push-in, swoop or `#view3d` scale.

### 1.8 Sound

**API.** `zaSfx(kind, n)` plays `AUDIO.play(MOVE_SFX.generic.uiBlip, vol, rate)`. `AUDIO.play` (core.js L83) already multiplies by `AUDIO.vol.sfx`, and `rate` sets the pitch.

**Existing calls.** K2 overrides the global `uiBlip(freq, len)` (sim battle.js L2321) so every existing call maps onto a kind:

| uiBlip call | Kind |
|---|---|
| freq ≥ 850 and len ≥ 0.2 | `go` |
| freq ≥ 850 | `confirm` |
| freq 650-849 | `cycle` |
| freq 500-649 | `move` |
| freq 250-499 | `deny` |
| freq < 250 | `delete` |

Volumes are starting values. Tune them by ear.

| Kind | Rate | Vol | Events |
|---|---|---|---|
| `hover` | 1.0 | 0.25 | The mouse enters a new clickable rect (at least 50 ms apart). K2 overrides `resolveHot` from the theme to detect it |
| `move` | 1.0 | 0.3 | Pad or keyboard focus change |
| `cycle` / `tab` | 1.15 | 0.35 | Value cycle, tab switch, pause opens, ring numeral flips |
| `confirm` | 1.35, then 1.6 after 60 ms | 0.5 / 0.4 | OK, Resume, choose a portrait, NEW BEST stamp |
| `primary` | The confirm pair at 0.6 | | FIGHT!, Rematch, Use this trainer |
| `back` | 0.75 | 0.4 | Back, Esc, B, quit |
| `deny` | 0.55 ×2, 70 ms apart | 0.45 | Message line, arming a row, a blocked action |
| `delete` | 0.5 | 0.5 | Delete or remove confirmed |
| `countdown` | 1.0 / 1.1 / 1.2 for 3 / 2 / 1 | 0.5 | Countdown ticks |
| `go` | Rising pair, 1.35 → 1.8 | 0.6 | GO! |
| Music duck | To 40% over 200 ms; back over 300 ms | | Pause |

- The victory sting and the defeat phrase are game-feel §4.8's.
- No battle SFX in menus (today, delete uses `hitWeak` and GO! uses `statUp`).

### 1.9 Glyphs and icons

These are the additions from all six docs. They are copied by `tools/src/icons-src/build-icons.mjs` from `node_modules/@phosphor-icons/core`, so no download is needed. Also add them to `ZI.preload` (L58).

- **Bold (27):** `shuffle sun cloud-rain wind snowflake star-four target yin-yang warning-circle dots-six-vertical keyboard speaker-high speaker-slash monitor corners-out person identification-card lock-key lock-simple wifi-slash arrows-down-up scroll arrow-up arrow-down arrow-right timer pause`.
  - `identification-card` is used by the Profile tab but was in no doc's list.
- **Fill (23, as `ph-fill-<name>`):** `identification-card users-three gear-six play scroll heart music-notes person-simple-run tree cube star text-aa code globe-hemisphere-west lock-key wifi-slash keyboard game-controller speaker-high monitor person check-circle warning-circle`.
  - This needs a fill copy step in `build-icons.mjs` (visual-front §2.4).
- **`ZK` key caps (L71-80):**
  - `key_delete: ['key', 'DEL', null, 1.6]` (today it shows ⌫, and Backspace is Back);
  - `key_tab: ['key', 'TAB', null, 1.7]`;
  - `key_up` / `key_down` / `key_left` / `key_right` (arrow-glyph caps, 1.2);
  - `key_p`, `key_v`, `key_t`, and `key_ctrl: ['key', 'CTRL', null, 1.7]`;
  - a new `'mouse'` kind (`mouse`, `mouse_left`, `mouse_right`, `mouse_mid`) that replaces the near-identical Phosphor click glyphs (visual-menus §7d).
- **`ZA_HEAD`:** add `[/pause/i, 'pause']` as the second entry and `[/credit/i, 'scroll']`.
- **Rules:**
  - Phosphor bold for UI; Phosphor fill for tile silhouettes; game-icons for battle mechanics; the type glyphs; the real `public/assets/ui/mega-symbol.png` for Mega.
  - No Unicode arrows or guillemets as text (‹ › ← → ↑ ↓). Use caret glyphs and key caps.
  - No emoji.

### 1.10 Layers in battle

From top to bottom:
1. Exit (`zaLeave`)
2. Results
3. Pause
4. Choose-next
5. `zaIntro` (bands, ring, GO, plates, capture prompt)
6. HUD (through the fade wrapper)
7. HUD-anchored numbers (none under pause or results)
8. 3D overlay (crosshair, lock-on; skipped while paused or over)
9. 3D

Every overlay registers a background `hot(0, 0, VW, VH, {})` first, so the arrow cursor replaces the battle crosshair.

### 1.11 Kept from today's theme

These already work. Build on them; don't replace them:
- `ZA.ease`, the `ZA.sceneN` per-visit counter, compact mode `zaC()`;
- the `zaBusy` DOM spinner (it turns while the GPU blocks the page);
- Poké Ball placeholders (`zaBallMark`), type discs (`zaTypeBadge`), key caps (`zaKeyFace`, `iconRow`);
- head-cams (`R3D.headcam`, `ZA_PORTRAIT_RECT`), Mega names (`zaName`), `zaClampScreen`;
- the Mega HUD fade, auto-pause on blur;
- the `ZA_DESC` copy;
- the HUD's component placement (card bottom left, palette bottom right, foe tag over the foe).

---

## 2. Cross-screen consistency rules

### 2.1 One button family

| Kind | Look | Where | Never |
|---|---|---|---|
| **Primary bar** (`zaPrimaryBar`) | Flat `accent`, r 4. Confirm glyph 34u at +24u, a 1.5u divider `rgba(6,32,57,0.3)`, then the label in `ZADisp` caps, ink. 80u tall at a column's foot; 64u on Results. Press: flash, act at +110 ms | FIGHT!, BATTLE WITH THIS TEAM / START A NEW TEAM, COPY TO MY TEAMS, USE THIS TRAINER, REMATCH | Two on a screen; glow; scale |
| **News bar** | Flat `accent`, 322×41u at (1118, 115), r 4. White disc r 12u holding an ink fill glyph, a divider, the label in `ZABody` 18u ink, sentence case | Quick battle (Menu), Quick join (Online) | Showing it when there is nothing to do |
| **Option row** (`zaRow`) | 56u, states as in §2.4. Value right-aligned; carets are separate targets with their own hot rects | Every list action and every setting | Borders, scale, glow, typed ‹ › |
| **Ghost row** | 6% fill, a glyph square at 8%, label at 75% | New team, Add Pokémon, Add move, Host a public lobby | |
| **Art card / Link tile** (`zaArtCard`, `zaLinkTile`) | §2.2 | Main menu, Online | Hue per card, a border |
| **Inline glyph button** | Glyph only, 18-20u. Hover: a disc r 16u (`rgba(46,45,50,0.10)` on white, `rgba(255,255,255,0.12)` on dark); danger hover in `foe` | Trash, ▲▼ reorder, pencil, carets, stage arrows | Text labels, boxes |
| **Prompt** (`zaPrompts`) | Glyph + verb, clickable, underline on hover, at most 4 pairs | Bottom right, left of Back | Prose; glyphs for the other device |
| **Back** (`backButton(fn, { label })`) | Glyph + label + lime bar to the edge. Labels: Back, Resume, Pause, Setup, Leave, Cancel, Close lobby | Every screen | A second Esc prompt |

**Retired:**
- the `zaGlass` glow and border;
- the navy-glass `zaBtn` (K1 re-skins it as an option row);
- the `uiBtn` pulse (overridden by M);
- `dangerButton` (it becomes the armed row);
- `panel()`'s kicker and underline;
- the `hint()` pill.

### 2.2 One panel family

| Kind | Spec | Where |
|---|---|---|
| **Detail card** (`zaInfoCard`) | White strip 56u (r 14 on top; glyph 24u `inkL` at +32u, title `ZABody` 28u `inkL` at +60u, chip on the right). Body in `slabD`, or `card3D` over 3D. Optional footer 104u with label-over-value columns (17u at 70% over 26u) | Teams, editor, Settings, Credits, Pause |
| **Art card** (`zaArtCard`) | Unlit `darkA → darkB`; lit `litA → litB` with a bottom glow. Art breaks out of the top edge (40-70u on hero cards, 24u on small ones) and is clipped at the sides and bottom. Two-line title in `ZADisp` 36u, sub-line 14u. Never scaled | Menu, Online, Loading fighters, choose-next |
| **Link tile** (`zaLinkTile`) | `slab`, r 20, no border. A filled glyph about the tile's height at 26% (42% lit), cropped by the right and bottom edges. Label `ZABody` 26u at +24u | Menu, Online |
| **Side slab** (`zaSideSlab`) | Side colour at 0.78 → 0.32 → 0 from the outer end (za_z-aclub's Royale row) | Setup lineup, intro plates, HUD match panel, pause and results team rows |
| **Stage** | A rect with r 14 and a clipped 3D hole; pastel backdrop; no frame stroke | Editor, 3D trainer |
| **HUD slab** | `hudSlab`, r 4 | Field tags, prompts, recharge, ring discs |
| **Band** | `band`, hard edges | Splash, shutter, GO band |

**Rules**
- No borders, anywhere.
- Nesting depth of at most 2 (card > row or tile). No glass in glass.
- Translucency only over 3D or art, or as the za_tm row.
- Text at 17u or smaller sits only on `slabD`, on white, or on a HUD slab.

### 2.3 One header pattern, one bottom chrome

- **`zaHeader(title, x0?, icon?)`.** A 30u glyph at (64, 55) with no ring. The title in `ZADisp` 30u caps, tracking 3.6u, from x 96, with the header glow and no stroke. The compact branch stays for phones.
- **`zaTabs(F, labels, active, glyphs, a, onPick, keys?)`** for a screen with two sibling views:
  - centred on x 768, text at y 64;
  - the Q / E caps (LB / RB on a pad), or ← → on Controls;
  - a mint diamond (half-diagonal 30u) holding the active tab's glyph;
  - active label white with the glow; inactive at 30% (60% on hover);
  - underline at y 88: 3u `cue` under the active label.
- **The brand lockup** (`zaLogo` at k 0.4) stands in for the header on the main menu only.
- **Bottom of every screen:** the description at y 754 (`zaDesc`), which the coral message line replaces for 2.2 s; prompts and Back at y 830.

| Screen | Header | Glyph | Ground |
|---|---|---|---|
| Title | Logo lockup | n/a | Live 3D attract |
| Main menu | Logo lockup at k 0.4 | n/a | link |
| Battle setup | BATTLE SETUP | sword | list |
| Loading | TRAINER BATTLE / LINK BATTLE | sword | Arena backdrop over list |
| Teams / Trainer teams | Tabs: My teams · Trainer teams | users-three / user | list |
| Team editor | The team's name + pencil | users-three | list |
| Online | PLAY ONLINE | globe | link |
| Wait / Status | LOBBY OPEN / the status title | globe | link |
| Profile / 3D trainer | Tabs: Profile · 3D trainer | identification-card / person | list |
| Settings | SETTINGS | gear | list |
| Controls | Tabs: Keyboard & mouse · Controller (← → caps) | keyboard / game-controller | list |
| Credits | CREDITS | scroll | list |
| Pause | PAUSED (PAUSED · SETTINGS in the sub-list) | pause / gear | Frozen, blurred 3D + scrims |
| Choose-next | Centred title at y 200 with hairlines | n/a | 3D + scrim 0.5 |
| Results | VICTORY / DEFEAT banner from the left edge | trophy | Live 3D + scrims |

### 2.4 One selection state

| State | List row | Card / grid tile | Text | Cursor |
|---|---|---|---|---|
| Idle | `row`, r 8, no border | Unlit (`darkA → darkB` on link; `row` on list) | White | None |
| Hover (mouse) | `rowHov` over 120 ms | Hover moves focus, so the tile becomes active | White | None until focus moves. On lists and grids, hover moves focus, as today |
| **Active** (selected and focused) | `#fefefe` with `zaSlabPath`; icon square `sqW`; pennant mint with `penInk` | `litA → litB` (art cards add the bottom glow and scale the art, never the frame, to 1.04) | `inkL` label, `inkT` value | Lime chevron |
| Lit (selected, focus elsewhere) | `litA → litB` at 0.92, no slant | n/a | White | None |
| Armed | `zaSlabPath` in `foe`; the label becomes a question in white; a glyph + "Yes" at the right end; shake | n/a | White | Stays |
| Ghost | `ghost`, glyph square at 8% | n/a | 75% | As active when focused |
| Disabled | `dis`, label at 35-55%, no hot rect (an optional `zaPing` for waiting states) | n/a | | Never |
| Empty slot | `empty`, no hot rect | `empty` | | Never |
| In use | ✓ in `cue` (`inkT` on white) | Mint IN USE pennant + 2u white ring | | **Never the selection colour** |

**Cursor geometry**
- **Rows:** pointing right, 40u, tip at the row's x + 10u, so it straddles the left edge.
- **Cards and grid tiles:** pointing down, centred above, tip 10-12u inside the top edge. 45u on cards, 40u on grid tiles, 24u on small tiles (Online's lead strip).
- **Pad-driven `uiNav` screens:** a single `zaNavCursor`.

**Rules**
- Exactly one lime cursor per screen. Back's lime bar is not a cursor.
- At most one white slab and one lit slab per screen.
- Selection never scales the frame, never glows and never adds a border. The selected label starts at the same x as the others.
- Mouse hover and pad focus look identical.
- **HUD exceptions:** a held rhombus gets a 3u `accent` rim; a ready rhombus pings (1 → 1.25 over 260 ms); the move in use tints its label `cueM` and shows a chevron for 1.2 s.

### 2.5 One transition grammar

| Event | Leaving | Arriving | Sound |
|---|---|---|---|
| **Forward** (confirm into a child screen) | Press dip (0.97, 120 ms sine), then `zaMenuGo(st, fn, −1)`: alpha → 0 and x → −32u, 160 ms after a 40 ms hold | The full entrance (§1.7): left column from −32u, right column from +32u, art pops, primary bar, description, then the cursor | `confirm` |
| **Back** | `zaMenuGo(st, fn, +1)`: x → +32u, 160 ms | Back entrance: x −24u → 0, 180 ms, no stagger, focus restored on the item that opened the child | `back` |
| **Tab** | `zaMenuGo(∓1)` toward the new tab | Back-style entrance; the underline slides from the old tab (220 ms); the diamond turns 90° | `tab` |
| **Overlay opens** (pause, choose-next) | n/a | Scrim 160 ms; header 220 ms; rows staggered; card from +32u over 280 ms. Replayed on **every** open | `tab` |
| **Overlay closes** (Resume) | Content alpha → 0 with ±16u, 140 ms; scrim 160 ms. The fight resumes on the press itself | HUD back in over 400 ms | `confirm` |
| **Fight starts or restarts** | Shutter: bands 0 → VH/2 over 260 ms, the marquee riding their edges; the scene switches behind the black | Bands open VH/2 → 104u (intro, results splash) or → 0 (Restart, Rematch) over 400-420 ms | Countdown ticks, `go` |
| **Leaving a fight** (Quit, Setup, Leave) | Overlay slides +32u and fades over 160 ms; `#view3d.za-out` fades the 3D at the same time | The Back entrance | `back` |

**Never:**
- a full-screen white or black flash;
- a hard cut into a fight;
- a forward entrance replayed on Back;
- an entrance that plays only on the first visit.

**3D cannot fade with `globalAlpha`.** While a screen's alpha is below 0.6, or during an exit, draw the 2D stand-in (`zaPastel` + HOME art) instead of calling `R3D`, and pass the animated rect to `R3D` (builder §2.5).

**One visit/exit helper** (K1) replaces the boilerplate copied into every screen doc:

```js
// per-visit clock with entrance and exit (VISUAL-PLAN §2.5). zaMenuGo(st, fn, dir) only sets st.leave = { t0, fn, dir };
// zaExit sets ZA.dir just before it calls fn(), and the setScene wrapper does ZA.visitDir = ZA.dir || 0; ZA.dir = 0;
// so every visit knows whether it was entered by Back
function zaVisit(st) {
  const now = performance.now();
  if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st._back = ZA.visitDir > 0; }
  const T = (now - st._born) / 1000, back = st._back;
  const E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - (back ? 0 : d)) / (back ? 0.18 : dur));
  return { now, T, E, back };
}
// call inside ctx.save() before drawing the scene; returns true once the exit has finished and fn() has run
function zaExit(st, u) {
  if (!st.leave) return false; const L = ZA.calm ? ZA.c01((performance.now() - st.leave.t0) / 120) : ZA.eIn((performance.now() - st.leave.t0 - 40) / 160);
  if (L >= 1) { const lv = st.leave; st.leave = null; ZA.dir = lv.dir; lv.fn(); return true; }
  ctx.globalAlpha *= 1 - L; if (!ZA.calm) ctx.translate(st.leave.dir * 32 * u * L, 0); return false;
}
```

### 2.6 Copy and case

- **Caps and tracking** only on: headers, tabs, pennants, tags and chips, art-card titles and sub-lines, section labels, the primary-bar label, splash and banner words, and READY / AUTO / WINS.
- **Proper case** for Pokémon, trainer, player, move and arena names, row labels, buttons and prompts. **Sentence case** for descriptions, the log and messages.
- **Formats:**
  - levels: "Lv. 80", ranges "Lv. 80–88" (en dash); pennants read "LV 80";
  - "1,840" (`zaNum`); times "2:41"; cooldowns "8.5 s"; multipliers "1.0×";
  - "Pokémon", with the é, in every display string.
- **Descriptions.** Items carry their own `desc`; `ZA_DESC` is only the fallback by label.
  - Never write a `ZA_DESC` key that already means something else on another screen. "Settings" and "Controls" exist on the menu, the Settings screen and the pause.
  - Extend `ZA_DESC` with `Object.assign` in your own section.
- **Voice.** The world's voice, plain and specific. No hype, no instructions about keys in descriptions (those are prompts), and no file paths shown to players.

### 2.7 Input parity

- Glyphs only for the device in use. Switching device swaps them within one frame.
- The same feedback from every path: hover ticks match pad and keyboard moves; the focus visual is the same.
- The mouse reaches everything: carets, prompts, tabs, tiles and the wheel.
- Backspace means Back, so Delete always shows DEL.
- After a fight, nothing held over from it may act on a menu (flow R1). Space and RMB never confirm or go back on Results.
- No `window.prompt`: inline editing on keyboard, an on-screen keyboard on a pad (visual-menus §4d.5).

---

## 3. Fix list and packages

### 3.1 Ranked fix list

Ranked by impact over effort. Impact: **H** = changes the "vibecoded" read or fixes a bug the user sees on most screens; **M** = one screen or a detail; **L** = polish. Effort: **S** ≤ half a day, **M** 1-2 days, **L** more. "Spec" points to the screen doc section that holds the detail. "Rubric" is the vibecoded-tells §6 check it flips.

| # | Fix | Impact | Effort | Pkg | Spec | Rubric |
|---|---|---|---|---|---|---|
| 1 | Your own 3D trainer off the chase line (end line + 0.9 m, 32% lateral, arena override); fade to 0, not 10% | H | S | S2 | hud §5d.1 (replaces prebattle §5d.7) | n/a (the known issue) |
| 2 | Neon selection → white slab + lime cursor in `drawMenu` / `zaRow`; `zaGlass` loses its glow and border; no scale; `zaBtn` re-skinned | H | M | K1 | tells R1; prebattle §3d.2; builder §2.4 | S2 S5 C3 C4 M2 P2 |
| 3 | Grounds without clip-art (Link Play, teal list); the first paint uses the ground | H | S | K1 | front §2.3 | C2 L6 |
| 4 | Chrome: header on x 96 without ring or stroke; description with hairlines at 754; Back with lime bar at 830; glyph + verb prompts; prose and duplicate prompts gone | H | S | K1 | front §2.4; menus §2.6; tells R11 | L5 W2 P1 |
| 5 | Centre of the fight cleared: numbers anchored to the HP bars, words to the Z-A log, newest banner per side, no lifetime bars | H | M | H | hud §2.6, §4c.7-9, §4d.1-3, §4d.6 | L7 |
| 6 | Lens kept over the court; plaza street trees moved out; near-lens dissolve on props and grass | H | M | S2 | hud §5c-5d | n/a |
| 7 | Title never black; logo and prompt above every fade; the mouse Back bounce on the main menu | H | S | F | front §3b T1-T4, §3d | L3 |
| 8 | Pause and Results hide the HUD, foe tag and floats; the paused fight blurs and the GPU holds the frame | H | S | K2 + S2 | endcaps §2.2.2-4, §3d.3 | n/a (perf) |
| 9 | Palette tokens: `#1fd9ff` accent; `#7ff6ff`, violet and pink retired; foe HP on the ramp; glow allowlist | H | S | K1 (+F card, +H foe bar) | tells R3; §1.2 | C1 C3 C4 C5 |
| 10 | Faces and weights through `ZA.fD/fB/fBR` (stopgap now, OFL files after the OK) | H | S + ask | K1 | tells R2, R6; front §2.2 | T1 T3 |
| 11 | Countdown ring and GO band out of the centre; HUD held until "2"; foe tag after GO; capture prompt at the bottom during the count | H | S | P (+K2 seam) | prebattle §5 | L7 C6 |
| 12 | One primary bar per screen, FIGHT! first | H | S | K1 + P | tells R9; prebattle §3d | L1 |
| 13 | UI sound language: `zaSfx` kinds; hover, back and deny audible; no battle SFX in menus | H | S | K2 | tells R5 | A1 A2 A3 |
| 14 | Pad rhombus positions match the buttons (A at the bottom) | M (bug) | S | H | hud §4d.4 (H18) | n/a |
| 15 | Builder bugs: portrait smoothing (`itemIcon` override), DEL glyph, preview clip + ×1.3 framing, readable type chips, no disabled DELETE, ellipsis by width | H | S | B | builder §2.6 | n/a |
| 16 | Frame-rate-independent followers everywhere; `ZA.calm` | M | S | K1, P, H | tells R8, R16 | M3 M4 |
| 17 | Case policy and "Pokémon" | M | S | K1 + every package for its own sites | tells R7, R17 | T4 W1 |
| 18 | HUD re-finish: flat stepped HP bar, Lv pill, type discs, status pennant, tight palette with no glow, cyan cooldown level, key caps on the outer vertices, rings on the 828 line with the real Mega symbol, timer without a pill, readability seats | H | M | H | hud §4c.0-5, §4c.10 | C4 S3 T5 I2 |
| 19 | Results: splash bands, banner, Royale rows, action list with Rematch, record ring, input gate | H | M-L | E | endcaps §4 | L8 L1 |
| 20 | Pause: list + match card, armed rows coral, Esc cancels, entrance on every pause, 140 ms dismiss | H | M | E | endcaps §3 | M1 |
| 21 | Main menu as Link Play: art breakout, lit not hue, cropped fill glyphs, logo header, Quick battle, spatial navigation, exits | H | M | F | front §4 | C1 L3 M1 |
| 22 | Setup: grid, rows, lineup in fight order, arena card, focus linkage | H | M | P | prebattle §3 | L2 |
| 23 | Loading matchup card: busts for all 11 trainers, arena backdrop, hollow VS, how-to-fight, status line as progress, shutter handoff | H | M | P | prebattle §4 | L2 L3 |
| 24 | 3D stage: pastel backdrop, shadow floor, clipped hole, framing, push-in, trainer reaction | M | S-M | S1 | builder §4e; menus §5d | I3 |
| 25 | Teams + Trainer teams tab | M | M | B | builder §3 | L2 |
| 26 | Team editor rebuild | M | M | B | builder §4 | n/a |
| 27 | Lock-on brackets; crosshair on-target and mouse-free states; the chevron alert bar retired | M | S-M | S2 | hud §4c.12, §4d.11 | n/a |
| 28 | Choose-next as Link Play cards, with the auto-pick ring | M | M | H | hud §6 | n/a |
| 29 | Settings: list + detail card | M | M | M | menus §6 | L2 |
| 30 | Online as Link Play | M | L | M | menus §3 | L4 S4 |
| 31 | Profile and 3D trainer as one tabbed place | M | L | M | menus §4-5 | I3 |
| 32 | Controls: device tabs, schematic, live input | M | M-L | M | menus §7 | P1 |
| 33 | Credits as a za_tm list + card, licences complete | M | M | F | front §5 | L2 |
| 34 | Intro overlay (bands, marquee, plates) synced to the 3D intro; host wait as the shut shutter | M | M | P (overlay) + M (host wait) | prebattle §5c, §4d.7 | n/a |
| 35 | Match panel (Royale rows) | M | M | H | hud §4c.10 | n/a |
| 36 | Title attract splash + aerial camera | M | M-L | F + S2 | front §3c (needs bug-audit B02) | n/a |
| 37 | KO beat, MEGA ring with the real symbol, pad swap wheel, HUD motion polish | M | S-M | H | hud §6, §4d.9, §4d.12, §2.5 | I2 |
| 38 | Winner framing hook (`offsetLook`) | L-M | S | S2 | endcaps §4d.9 (needs game-feel §4.7-4.8) | n/a |
| 39 | Wait/Status screens, pad code entry, on-screen keyboard | L-M | M | M | menus §3d.6, §3e, §4d.5 | n/a |
| 40 | Pickers pass (never reviewed: §7) | M | M | B | §7 | n/a |
| 41 | Cleanup, STYLE SPEC header comment, `PRODUCT.md` brief (R18, needs the user's sign-off) | L | S | X | tells R18 | n/a |

### 3.2 Packages and ownership

Each package owns the functions in its row. "New code" says where its new section goes in `za-theme.js`, so no two packages' hunks touch.

| Pkg | Owns in `za-theme.js` (today's lines) | New code goes | Other files |
|---|---|---|---|
| **K1** Kit: look | L1-25 (spec comment, `ZA`, font preload); L26-112 (`ZI`, `zaTypeBadge`, `ZK`, `zaKeyFace`, `icon`); L114-143 (colour maps, `zaRR`, `rrect`, `zaGlass`, `zaDiamond`); L144-168 (`text`, `zaSplash`, `ZA_HEAD`, `zaHeader`); L170-189 (ground); L191-282 (`ZA_DESC`, `hint`, `backButton`, `dangerButton`, `hudChip`, `panel`, `avatarTile`, `portraitTile`, `zaMiniBall`, `zaBallMark`); L284-345 (`zaC`, setScene wrapper, `zaBusy`, `drawMenu`, `ctxW`); L486-487 (`zaName`, `zaYouName`); L897-916 (`zaBtn`, `zaToast`); L1179-1183 (`zaWrap`, moved up into the kit) | Section `KIT` after `ctxW` (L344) | `za-theme.css` @font-face block and `html` background; `src/ui/base.css`; `index.html` font preload; `tools/src/icons-src/build-icons.mjs` and `public/assets/ui/icons/` |
| **K2** Kit: seams, sound, data | L762-833 (the `BattleScene` wrapper; `zaBanner` stays until X); L1642 (the countdown chain into `drawHUD`); L1654-1667 (the HUD fade wrapper); new `drawBattleOverlay` guard, `uiBlip` and `resolveHot` overrides | Section `SEAMS` at the **end** of the file: it wraps final definitions, so it must stay last. Carved stubs go into their owners' regions (below) | `za-theme.css`: append the `#view3d` block |
| **F** Front door | L366-387 (`TitleScene`); L388-445 (`zaCard` → calls the kit's `zaArtCard`; `MenuScene`); L461-482 (`ZA_CREDITS`, `CreditsScene`) | Section `FRONT` after `CreditsScene` (L482) | n/a (the aerial camera is S2's) |
| **P** Pre-battle | L347-355 (`vsCards`); L489-509 (`LoadingScene`); L512-533 (`zaArenaPreview` → `zaArenaCard`); L534-583 (`zaLineup`); L584-605 (desktop `SetupScene.draw`, `profileChip`); L867-895 (phone Setup); L1616-1641 (`zaCountdown` → `zaIntro`); L1643-1644 (Setup items wrapper) | Section `PREBATTLE` after `profileChip` (L605); `zaIntro` and friends replace `zaCountdown` in place | n/a |
| **B** Builder | L918-956 (`TeamsScene`); L957-975 (`CopyScene`); L977-1037 (`EditScene`); L1038-1178 (`zaEditDraw` → `zaEditDrawC` + the new desktop draw); L1185-1414 (pickers) | Section `BUILDER` after `ItemPicker` (L1414) | n/a |
| **M** Menus | L446-460 (`SettingsScene`); L835-865 (`ControlsScene`); L1415-1447 (phone Profile); L1448-1516 (`TrainerScene`, Profile wrapper); L1517-1569 (phone Online); L1572-1603 (`WaitScene`, `StatusScene`); L1604-1614 (`onlineOverlay`, built to prebattle §4d.7's design, §5 O7) | Section `MENUS` after `onlineOverlay` (L1614) | n/a |
| **H** HUD | L606-760 (`zaHudS`, `zaRing2`, `zaClock`, `zaClampScreen`, `drawHUD`, `drawSideHUD`); `zaChooseNext` (carved by K2, placed after L760); the live branch of `drawBattleOverlay`; the `drawWheel` override | Section `HUD` after `drawSideHUD` (L760), before `zaChooseNext` | n/a (battle3d.ts items are S2's) |
| **E** Endcaps | `zaPause`, `zaResults`, `zaBattleUpdate`, `pauseItems` (all carved by K2 into the section after the `BattleScene` wrapper); L1645-1653 (`zaAutoPause`, only if B04/B05 need it) | Section `ENDCAPS` after the `BattleScene` wrapper (L833) | n/a |
| **S1** 3D stage | n/a | n/a | `src/battle/stage.ts`; `src/r3d.ts` (`showcase(…, type)`, `trainerReact`, `calm`); optionally `src/bake.ts` (`?set=trainers3d`, menu key art) |
| **S2** 3D battle view | n/a | n/a | `src/battle/trainer.ts` (on top of the uncommitted fade); `src/battle/camera.ts` (`clampBoom`, `onFoe`, shoulder A/B, `aerial`, `offsetLook`, scratch vectors); `src/battle/battle3d.ts` (`overlay()` prompt, crosshair, lock-on; `draw()` pause hold, LENS uniforms, `demoAerial`); new `src/world/lens.ts`; `src/world/props.ts` `artMaterial`; `src/battle/arenas/kit.ts` (`tallGrass`, `trainerSpot` on `ArenaView`); `src/battle/arenas/plaza.ts` (trees); `src/battle/portrait.ts` (`rect.r`); `src/game/globals.d.ts` |
| **X** Cleanup | Whatever is left unused | n/a | Font files, `PRODUCT.md` (with sign-off) |

**K1: Kit, look** (size L; this is the critical path)
- **K1.0, P0 (S-M).** Gives every screen the new look at once, before any rebuild:
  - tokens (§1.2) and `window.ZA`; `zaFrame`, the easings, `ZA.calm`;
  - grounds (`zaBuildBg(kind)`, `zaBg`, `bgFill`), with the CSS first paint;
  - `zaHeader`; the chrome (`zaDesc`, the kit `backButton`, `zaPrompts`);
  - `hint()` re-skinned: no pill; drawn in the prompt slot at y 830 in `ZABody` 18u, so unreviewed screens keep their key help until their package replaces it (§5 O17);
  - `drawMenu` → `zaRow` (cycle, open, value) + `zaPrimaryBar` + `zaCursor` + `zaSlabPath` + `zaFit`, with no scale and no per-frame lerp;
  - `zaGlass` with no glow and no border; `zaBtn` re-skinned as an option row;
  - faces through `ZA.fD/fB/fBR` (stopgap);
  - `zaName` and `zaYouName` in proper case;
  - the STYLE SPEC comment at L5-16 rewritten to point here.
- **K1.1, components (M):**
  - `zaVisit`, `zaExit`, `zaMenuGo` (+ `ZA.dir` / `ZA.visitDir`);
  - the other `zaRow` kinds: keys, meter, toggle, armed, dis, dim (prebattle §3d, builder §2.3, menus §6d, endcaps §3d.5);
  - `zaPennant`, `zaTabs` (+ keys), `zaCues`, `zaDt`, `zaMix`, `zaCover`, `zaPastel`, `zaMeter`, `zaToggle`;
  - `zaInfoCard` (+ `over3d`), `zaArtCard`, `zaLinkTile`, `zaSideSlab`;
  - `zaBust`, `zaBustSrc`, `zaBustBlank`, `ZA_FACE`, `ZA_BUST`;
  - `zaHollowText`, `zaMarquee`, `zaShutter` (palette and speed from the start);
  - `zaPortraitAs`, `zaPing`, `zaTypeDeep`, `zaHpCol`, `zaMsgLine`;
  - `zaWrap(s, x, y, w, font, lead, maxLines, color)` with an ellipsis (serves builder §4d.5 and front's `zaWrapB`);
  - `ZK` additions and the `'mouse'` kind; icon additions (§1.9).
- **K1.2, after the user approves the fetch (S):** the three font files, the `@font-face` rules, the preload, the alias repoint (§1.3). Then capture every screen and check that nothing overlaps.

**K2: Kit, seams, sound, data** (size S-M; runs in parallel with K1)
- **Carve the `BattleScene` wrapper into hooks.** Today's code moves verbatim into named function declarations placed in their owners' regions:
  - `zaChooseNext(sc)` → H's region;
  - `zaPause(sc)`, `zaResults(sc, cfg)`, `zaBattleUpdate(sc, dt, up0, cfg)` → E's region;
  - `zaIntro()` → P's region. Until P lands, it just calls `zaCountdown()`.

  The wrapper keeps only the calls. They draw bottom to top, the reverse of §1.10's top-down list:

  ```js
  sc.draw = function () { window.ZA_MOVES = null; drawBattle(B.paused ? 0 : 1 / 60);
    if (NET.role === 'host' && !NET.guestReady) { onlineOverlay(); return; }
    zaIntro(); zaChooseNext(this); zaPause(this); zaResults(this, cfg); zaHold(!!(this._pz && !this._pz.out && !zaC())); zaLeave(this); };
  ```

  `zaHold` is complete in K2: it toggles the class from the state that E's `zaPause` sets, so it does nothing until E lands. `zaLeave` starts as a no-op; E fills it in.
- **Remove the countdown chain at L1642.** The countdown now draws above the HUD, and the Mega fade no longer fades it (prebattle C8).
- **One merged HUD fade wrapper** (from prebattle §5d.4, endcaps §2.2.4 and hud §2.5):

  ```js
  const b = typeof B !== 'undefined' && B && !B.demo ? B : null, cd = b ? b.countdown || 0 : 0;
  const out = !!b && ((b.mega && !b.mega.done) || b.paused || b.over || (window.ZA_CINE || 0) > 0.5 || cd > 2);
  if (cd > 2.9) k = 0;                                   // never open on a HUD that then fades out
  k = out ? Math.max(0, k - dt / (b.paused ? 0.15 : 0.25)) : Math.min(1, k + dt / 0.4);
  if (k > 0 && !was) ZA.hudT0 = now; was = k > 0;        // the HUD's entrance clock (H reads ZA.hudT0)
  window.ZA_HUDK = k;                                     // battle3d.ts holds the paused frame at 0
  // draw inside save(): globalAlpha *= k, and translate(0, (1 - ZA.ease(k)) * 10u) unless ZA.calm
  ```

- **`drawBattleOverlay` guard:** under `B.paused || B.over` it draws with an empty `B.floats` (endcaps §2.2.3).
- **CSS `#view3d.za-hold` / `.za-out`**, plus `zaHold` and `zaV3`. The setScene wrapper clears both classes (endcaps §2.2.2).
- **Sound:** `zaSfx` and the `uiBlip` and `resolveHot` overrides (§1.8).
- **`ZA_CTL` and `zaControlRows(device)`:** one controls table (visual-menus §7c) for Controls, Loading's how-to-fight card and the pause Controls card.

**F: Front door** (size M; P0 part S)
- **P0:**
  - title never black (`TitleScene.enter/update/draw`, front §3d.1-2);
  - edge-triggered start, which fixes the mouse Back bounce (T4);
  - the BATTLE card's violet replaced by the unlit/lit pair.
- **P1:** `zaLogo` and `zaStartPrompt` (§5 O10); the Link Play menu (`ZA_MENU`, `ZA_MENU_CARDS`, `MenuScene.items` / `update` / `draw`, `zaQuickBattle`, `zaMenuCompact`).
- **P2:** the attract splash (`zaTitleSplash`, using the kit's `zaMarquee`), once bug-audit B02 lands and S2's `camera.aerial()` exists; menu key art (asset ask).
- **P3:** Credits (`zaCreditRow`, `zaCreditCard`, `zaHologram`, `zaCreditsCompact`) on the list + detail grid (§5 O24).

**P: Pre-battle** (size M-L)
- **P0:**
  - `zaIntro` with `ZIS`, `zaCdRing`, `zaGo`, `zaCapturePrompt` (prebattle §5c-5d). Leave the plates and marquee for later;
  - FIGHT! marked `primary` in the Setup items wrapper (prebattle §3d.1);
  - Loading's VS uses `zaBustSrc`, so all 11 trainers get faces (L1).
- **P1:** Setup (`zaSetupFocus`, `zaArenaCard`, `zaStatsFooter`, `zaLineup`) on the 64u pitch (§5 O8).
- **P2:** Loading (`LoadingScene` wrapper, `zaMatchup`, `zaArenaBg`, `zaFighterCard`, `ZA.fight`), with the shutter handoff.
- **P3:** the intro plates and marquee, synced to game-feel §4.9; `vsCards` restyled for the phone online screens.

**B: Builder** (size M + M)
- **P0:** B1-B6 (builder §2.6), including the `itemIcon` override and `ZK.key_delete`.
- **P1:**
  - Teams and the Trainer teams tab (`TeamsScene.items/update/del/draw`, `zaTeamCard`, `zaMemberCard`, `zaBattleWith`, `zaCopyTeam`);
  - the editor (`EditScene` with `(ti, back, slot)`, the new `zaEditDraw`, `zaStatBlock`, `zaMoveCard`, `zaMovePreview`, `zaLvPen`, `zaTypeChip`, `zaRhombus` on `zaTypeDeep`, `zaCatDisc`, `zaItemSq`).
- **P2:** motion (§2.5); S1's stage once it lands.
- **P3:** drag to reorder (§6 Q15); HD item icons (ask); the pickers pass (§7).

**M: Menus** (size L)
- **P0:**
  - delete the duplicate and prose prompts (menus §2.6);
  - drop Profile's empty scrollbar;
  - rename "Mouse sensitivity" to "Camera speed";
  - clip the 3D trainer's hole (menus §5d.1).
- **P1:** the `spinner` and `uiBtn` overrides, `ZA_LABEL`, `zaReg`, `zaNavCursor`, `zaSkel`; kit chrome on all five screens.
- **P2:** Online desktop (`ZA_ONLINE_CARDS` on the kit's `zaArtCard` and `zaLinkTile`, `zaPadCode`); Profile + 3D trainer (`zaProfileDraw/Update`, `onKey`, `zaNameEdit`, `TrainerScene` draw/update).
- **P3:** Settings (`items` with kinds, `draw`, `zaSetCard`, slider drag); Controls (`zaKbd`, `zaPad`, `zaCtlTab`, live input).
- **P4:** Wait/Status, `zaKeyboardOpen`, and the host-wait `onlineOverlay` (prebattle §4d.7's shut shutter).

**H: HUD** (size M-L)
- **P0:**
  - the live `drawBattleOverlay` (`zaDemoFloats` for the title, numbers anchored, `ZLOG` routing and the log);
  - newest-only banners (`zaCallBanner`);
  - `_zaPosPad` (A at the bottom).
- **P1:** `zaHU`, `zaHudText`, `zaTabNum`, `zaHpBar`, `zaHpFollow` (replaces `hpShow`), `zaLvPill`, `zaStatusTag`, `zaHudCard` (§5 O10), `zaParty`, `zaMoves`, `zaUtility`, `zaTimer`, `zaFieldTags`, `zaHudSeat`, `zaFoeBlock`.
- **P2:** `zaMatchPanel`, the KO beat, `zaChooseNext`.
- **P3:** motion polish, the MEGA symbol ring, the `drawWheel` override.
- Read prebattle's `ZIS.foeK` as `typeof ZIS !== 'undefined' ? ZIS.foeK : 1`, because H lands before P.

**E: Endcaps** (size M-L). Land bug-audit B04 and B05 first: both read as pause bugs.
- **P0:**
  - pause entrance on every pause, 140 ms dismiss (`zaPause` P5/P6);
  - armed rows and Esc cancels (`zaRow` armed, the `sc.update` wrapper);
  - prompts and Back;
  - `zaHold` / `zaLeave` filled in.
- **P1:** Results (`zaResultsBegin`, `zaResults`, `zaResultItems`, `zaResultsUpdate`, `zaResultsNet`, `zaTeamRow`, `zaResultBanner`, `zaRecordRing`, `zaStatPair`).
- **P2:** the pause rebuild (`zaPauseCard`, `zaPausedBy`, `zaScrim`).
- **P3:** the settings sub-list (wants M's `SettingsScene.items` and `zaSetCard`; falls back to `settingsItems()`); phones; consuming S2's winner framing.
- `zaClock(t)` becomes `zaClockStr` (§5 O10). Pause items carry their own `desc` (§5 O12).

**S1: 3D stage** (size S-M)
- Builder §4e: the gradient `backgroundNode`, the `ShadowNodeMaterial` floor, `tint(type | 'trainer' | preview)`, framing ×1.3, push-in.
- Menus §5d.2-3: the trainer tint and `trainerReact`.
- `R3D.calm` set from `ZA.calm`.
- Check the backdrop's orientation on both WebGPU and WebGL2, and its colour against the 2D stand-in (±12 per channel).

**S2: 3D battle view** (size M)
- **P0, in order:**
  1. trainer placement + a full fade (hud §5d.1);
  2. `clampBoom` + the plaza trees moved out (§5d.2-3);
  3. the lens dissolve (§5d.4);
  4. the `overlay()` compact capture prompt, hidden during the count (hud §3d.2);
  5. the pause frame hold (endcaps §3d.3).
- **P1:** read `window.ZA` tokens (with literal fallbacks); crosshair colours; `portrait.ts` `rect.r`.
- **P2:** lock-on brackets + `onFoe`; `aerial()` + `demoAerial` (front §3d.4).
- **P3:** `offsetLook` (endcaps §4d.9); the shoulder A/B flag `camShoulder` (hud §5d.5, default off).
- Build on the uncommitted `visibility()` fade; do not revert it.

**X: Cleanup** (size S, last)
- Delete `zaSplash`, `zaBanner`, `zaGlass`, `zaBar` / `zaHp`, `hudChip`, the `panel` kicker, `ZA_LINE` / `zaLineIcon`, `zaHudS`, the retired tokens, and the `ZASplash` / `ZASplashMed` @font-face rules and their files, each only once `rg` shows it unused.
- Run the full rubric.
- `PRODUCT.md` R18, after the user signs off.

### 3.3 Order and lanes

| Wave | Lane A | Lane B | Why this order |
|---|---|---|---|
| 1 | K1 | K2 | The kit re-skins every screen at once: selection, ground, chrome, sound. Disjoint regions |
| 2 | S2 | H | The fight is the most-seen screen and holds the known trainer issue. src/ vs the HUD region |
| 3 | F | P | First impression, then the path into the fight |
| 4 | E | B | The end of every fight; the builder bugs |
| 5 | M | S1 | Secondary menus; the stage they and the editor share |
| 6 | X | n/a | Cleanup and the final rubric |

- **One agent at a time:** K1 → K2 → S2 → H → F → P → E → B → M → S1 → X. Each package's P0 steps are usable on their own, so the user can stop after any of them.
- **Cross-package soft dependencies** all have fallbacks, written as `typeof` guards:
  - `ZIS.foeK` (P → H);
  - `ZA.fight` (P → E);
  - `SettingsScene.items` and `zaSetCard` (M → E);
  - `EditScene(ti, back)` (B → E);
  - `camera.aerial` (S2 → F);
  - `offsetLook` (S2 → E);
  - `R3D.showcase(…, type)` (S1 → B, M).

### 3.4 Rules for working in parallel

1. **One branch or worktree per package.** Merge to `main` in wave order.
2. **Edit only the functions in your row of §3.2.** If you need something from another package, use the documented fallback and leave a `// VISUAL-PLAN: wants <pkg>` comment. Don't edit another package's function.
3. **New code goes in your banner section** (`// ==== <NAME> (VISUAL-PLAN <pkg>) ====`) at the place §3.2 gives, so no two hunks are adjacent. K2's `SEAMS` section stays last in the file.
4. **Shared helpers come from K1 and K2 only.** If you need a new shared one, write it in your section with your prefix, and list it for X to promote. Don't change K1 helpers after wave 1 without a K1 follow-up commit.
5. **`ZA_DESC`, `ZA_HEAD`, `ZK`, `ZI.preload`:** extend them with `Object.assign` or `push` in your own section. K1 owns the literals.
6. **Overrides run in file order; the last assignment wins.** Edit an existing override in place, inside your own lines. Don't add a second override of the same global elsewhere.
7. **Name clashes are already resolved** (§5 O10). Don't reuse `zaCard`, `zaClock` or `zaPrompt`.
8. **Before handing off:**
   - capture your screens at 1536×864 (the harness default), 1920×1080 and 1280×720;
   - add pad-active captures;
   - run your screens' checks in §4;
   - run `rg -n "shadowBlur|glow:|toUpperCase|#7ff6ff"` inside your functions.

   The harness steps frames synchronously. Animations driven by `performance.now()` need a fake clock or real waits (endcaps §7). A Poké Ball where a portrait should be may just be an image still decoding.
9. **Phones:** keep every `zaC()` branch rendering without overlap.

### 3.5 Rubric forecast

| After | Checks flipped (vibecoded-tells §6) | Approx. score |
|---|---|---|
| Today | n/a | 19/80 |
| K1 + K2 | C2, C3, S2, S5, M2, M4, L5, L6, A1-A3; partial S1, W2, P1, P2, T3, T4, M3, C4 | ≈ 40 |
| + S2, H | C4, C5, S3, T5, L7 (with P), I2, M3 | ≈ 50 |
| + F, P | C1, C6, L1, L3, M1 (with E) | ≈ 57 |
| + E, B, M, S1 | L2, L4, L8, S4, I3, P1, P3, W1, W2 | ≈ 66 |
| + K1.2 fonts | T1 (required for release) | ≥ 64, with C1, C5, T1, L1, L7, A1 and P1 passing |

---

## 4. Definition of done

### 4.1 Every screen

Capture at 1536×864, 1920×1080 and 1280×720, with keyboard and with a pad.
1. The ground matches the screen table in §2.3. No clip-art glyphs. No frame of the screen is entirely black or white.
2. **Grid:**
   - the header text (or tab bar) starts at x 96 (±1 px);
   - content spans y 120 → 720 (Link Play: 180 → 708);
   - the description is centred on y 754 with hairlines ending at 96 and 1440;
   - prompts and Back are centred on y 830;
   - Back's lime bar reaches x = VW.
3. **Selection:**
   - exactly one lime chevron;
   - at most one white slab and one lit item;
   - selected and unselected labels start at the same x (±0.5 px);
   - nothing scales on selection;
   - hover and pad focus look the same.
4. **Glows and strokes:** no `shadowBlur` outside §1.5's list; no text stroke outside the HUD's `zaHudText`; no panel border.
5. **Values:** only token colours, radii from {4, 6, 8, 14, 20, pill, 0 for gauges}, sizes from §1.3, and faces through `ZA.fD/fB/fBR`.
6. **Copy:** case per §2.6; "Pokémon" with the é; no prose prompts; at most 4 glyph + verb pairs, each row 12 words or fewer; only the active device's glyphs.
7. **Motion:**
   - the entrance and exit follow §2.5; Back plays the short entrance;
   - durations match within one frame at 60 Hz and 144 Hz;
   - with `prefers-reduced-motion`: fades only, no bob.
8. **Sound:** hover, move, confirm, back and deny are audible and distinct, and give the same sequence from the mouse and the pad.
9. **The phone layout** (`zaC()`) still renders without overlap, in the new colours.

### 4.2 Per screen

**Title**
- Frame 1 after boot shows the ground, the logo and the prompt; fewer than 5% of pixels are darker than L* 5.
- Reload under "Slow 4G": no all-black or all-white frame.
- Clicking Back on the main menu lands on the Title and stays there. Clicking again opens the menu.
- The logo morphs into the menu header over 280 ms.
- No word floats over the attract; numbers only.
- After B02: the hollow-gold splash between bouts, with the caps straddling the band edges.
- The build string and the fan notice sit in the corners.

**Main menu**
- Cards are 422×528 at x 96 and 540, y 180. Tiles are 452×157 at x 988.
- Tops and bottoms are equal (±1 px) whichever item is selected.
- Hero art breaks out of the top by 40-70u; no partner Pokémon covers a trainer's face.
- No surface over 2% of the screen at H240-290, S > 35%.
- Lit and unlit cards differ by fill, not hue. Tile glyphs are filled and cropped by the tile edge.
- Quick battle shows only when a setup is saved.
- Navigation per front §4d: Down on a card does nothing; Right from ONLINE returns to the last tile row.

**Battle setup**
- Both columns run 120 → 720.
- Option rows are 56u at a 64u pitch.
- FIGHT! is the only accent bar: 80u tall at y 640. The cursor opens on it.
- Clicking the left caret on any cycle row steps back.
- Lineup tiles line up by column across both rows (±0.5 px), in fight order, with a LEAD pennant on both leads.
- Every one of the 11 opponents shows the right bust or the silhouette (Steven never shows Giovanni).
- The weather chip shows for anything but None.
- Focus linkage dims the unrelated regions to 0.6.
- No profile chip.

**Teams and Trainer teams**
- List x 96-656 with 7 slots to y 720; card 720-1440; primary bar 640-720; tab bar centred on 768.
- The trash shows only with 2+ teams. The prompt reads DEL (Backspace is still Back).
- Names are ellipsized by width, not cut at 17 characters.
- The LEAD ribbon follows Setup's lead on Setup's team; "In use" marks that team.
- Deleting a team above Setup's team keeps Setup on the same team.
- Copying returns to My teams with the new row pulsing mint for 600 ms.

**Team editor**
- Columns 96-424 | 456-856 | 888-1440, all from 120 to 720.
- Field values right-align at x 1392, stat values at 836, Power and Cooldown at 1292 and 1372.
- No stepper buttons.
- The stage has no frame, no green, and a pastel within ±12 per channel of the 2D stand-in. The model's top is at least 18u below the strip, and its contact shadow shows.
- `ctx.imageSmoothingEnabled` is `true` at the end of the draw. Item sprites draw at whole device pixels.
- No text on a type colour.
- F2, DEL and Q / E appear as prompts.

**Pickers** (not reviewed: §7)
- Kit rows, cursor, ground and prompts.
- No nearest-neighbour portraits.
- Back returns to the editor, where the changed value plays the cycle swap.

**Online**
- Cards 360×528 at x 96 and 480; tiles from x 872.
- No panel borders or kickers; no profile chip.
- The lead strip appears once, in fight order.
- Quick join is the only accent, and only while at least one lobby is open.
- Three lobby states: connecting (skeleton rows), none (cropped globe + Host button), unreachable.
- A disabled Join looks disabled, not broken.
- Errors show in the message line.
- A pad never calls `window.prompt`.

**Wait / Status / host wait**
- Code cells pop in one by one; the Copy buttons flash mint and read "Copied".
- The radar ping runs (and is off under reduced motion).
- The host's wait is the shut shutter with the guest's progress hairline, and it opens straight into the intro.

**Profile**
- Tab bar; your card is 440×600 and the bust breaks the top by at most 24u.
- The 6×4 grid fills 568-1440 × 120-720. No scrollbar.
- Exactly one IN USE pennant.
- Typing "q" switches the tab unless you are editing the name. F2 or pad X starts editing.

**3D trainer**
- The four stage corners sample as the teal ground (no leak). No `#6fa456`-family green.
- The name is `ZABody`, ink, proper case.
- ↑ ↓ move the list; ← → change the pose, and the pose is kept across trainers.
- The primary bar reads USE THIS TRAINER (a lit IN USE when it's already yours). Confirming plays `yes` once.

**Settings**
- CAMERA, AUDIO, DISPLAY and INFO sections. Every value's right edge at x 636.
- Meters match `AUDIO.vol × 10`.
- Clicking a label never changes a value.
- Toggles slide over 160 ms.
- The card shows the value large. DISPLAY is hidden when fullscreen is unavailable.

**Controls**
- The tab follows the device in your hands; only that device's glyphs show.
- A held key lights on the drawing in the same frame, and its row flashes.
- Enter and Space do not leave.
- The Move 1 and Move 2 glyphs differ; Tab reads TAB.
- The pad status shows as a pennant.

**Credits**
- 8 rows and the card on the list + detail grid.
- Every item in `public/CREDITS.txt` and `public/trainers/CREDITS.txt` appears.
- No line is longer than 640u. The fan notice is always visible.
- A / Enter does not leave the page.

**Loading**
- Every opponent shows two busts and the hollow VS. The arena backdrop fills the screen.
- How-to-fight (from `ZA_CTL`) shows for the first 3 fights, then a tip.
- The status line's hairlines are the progress bar.
- A frozen frame (main thread blocked 3 s) still reads complete, and the spinner keeps turning.
- Esc cancels offline before warm-up.
- The shutter closes before the scene switches.

**Battle start**
- The ring (768, 150u) never overlaps the foe tag or the capture prompt. No gradient text, no radial disc.
- HUD alpha is 0 at cd 2.5 and 1 by cd 1.6. The foe tag appears after GO.
- The 3-2-1 ticks rise in pitch. The palette charges with the count and pings at GO.
- Rematch and Restart open from the shut shutter at "3".

**Battle HUD**
- **Centre:** inside VW/2 ± 260u × VH/2 ± 200u, only the foe block, the two banners and the prompt. At most 2 numbers per anchor, 3 log rows and 1 banner per side.
- **HP:** both bars on the `#41cd74` / `#e6c94b` / `#ef5350` ramp; chunk `#fb6856`.
- **Card:** portrait at (48, 636, 96, 96); the foot's bottom equals the portrait's bottom (732).
- **Bottom line:** party shields and ring caps end at y 828.
- **Palette:** centre (1206, 700), edge gap 6u; no halo on any rhombus. On a pad, the bottom button fires the bottom rhombus. The MEGA ring overlaps no label.
- **Timer:** hidden until GO.
- **Safe area:** every HUD box inside 48u / 36u, except the log and match slabs.
- **Timing:** HP drain matches at 60 Hz and 144 Hz.

**3D framing**
- Your trainer's projected box never intersects your Pokémon's while its visibility is above 0.02, and there is no ghost (0.02-0.98) for more than 0.3 s.
- The lens stays within HX / HZ + 1.25 on all 8 arenas.
- No unmasked prop is nearer than 2.2 m.
- A re-shot `16-battle-mid2.png` shows your Pokémon.
- GPU time on the plaza edge rises by at most 0.2 ms.

**Choose-next**
- Scrim at 0.5 navy; the arena stays readable.
- Six Link Play cards with art breaking out by 24u; one cursor that travels between them.
- Fainted cards are grey with a coral pennant and cannot be focused.
- The auto-pick ring replaces the text line.
- No input from the fight acts before the release (flow R1).

**Pause**
- The fight is frozen and blurred. No HUD, float or foe-tag pixels.
- The list and the card share their top and bottom edges (120 and 528).
- An armed row is coral and reads "Press Enter again to restart. Esc cancels." Esc disarms before it resumes.
- The entrance plays on every pause; the dismiss takes 140 ms.
- After 3 frames paused, the 3D canvas issues no draw calls. A resize while paused re-renders (never black).
- `#view3d` has neither class after leaving.

**Results**
- Bands are gold for a win and cold for a loss, skippable from 0.4 s.
- No HUD, float or foe-tag pixels from t = 0.
- The banner starts at the screen's left edge.
- Rematch is the only accent.
- The ring's arc equals the win rate (±1°). NEW BEST shows only on a real best. No count-up.
- Input is accepted only from t ≥ 2.2 s and after a release. Space and RMB never act.
- Rematch closes the shutter and opens on "3".

---

## 5. Overrides: where this plan differs from the screen docs

| # | Topic | Screen docs said | This plan |
|---|---|---|---|
| O1 | Lv on art or tiles | Light pill with dark text (tells R4, builder §1, prebattle §3c, builder §3c) | Steel-blue `lvPill #5aa6be` with `lvText #eafcff`, sampled by hud §1.3. Used on the HUD card, Setup lineup tiles, Teams member cards and choose-next. Lists keep the mint `zaLvPen` pennant |
| O2 | Text on mint pennants | White (front credits tags, prebattle ARENA / LEAD, endcaps, builder §2.4) vs ink (builder §3c, menus) | `penInk` (= `ink`). White on mint is 1.67:1 at 11-13u. Z-A uses white at TV size; flipping it back is one token |
| O3 | Your trainer's spot | Beside the spawn line at 3.2 m (prebattle §5d.7) | End line + 0.9 m, 32% lateral, arena override, full fade (hud §5d.1) |
| O4 | Capture prompt | Restyle the pill in place (prebattle §5d.6) | During the count, prebattle's bottom-centre slab (2D, y 800u). In the fight, hud §3d.2's compact slab at VH/2 + 44u (battle3d.ts) |
| O5 | `drawBattleOverlay` | Replaced by hud §4d.1; wrapped by endcaps §2.2.3; floats spliced in front §3d.2 | One live override (H) inside K2's pause/over guard. The title demo gets numbers only through `zaDemoFloats`. The `B.floats` splice in `TitleScene.draw` is dropped |
| O6 | HUD fade wrapper | Three separate edits (prebattle §5d.4, endcaps §2.2.4, hud §2.5) | One merged wrapper in K2 (§3.2) |
| O7 | Online host-wait overlay | Shut shutter (prebattle §4d.7) vs band strip with busts (menus §3e) | The shut shutter, so the intro opens from it. M owns the code |
| O8 | Option-row pitch | 66u in Setup, Pause, Results and Credits; 64u in Settings and the editor | 64u everywhere. Setup: stats footer 516-600, FIGHT! 640-720. Pause `ZP_Y = [120, 200, 264, 344, 408, 472]`, card 120-528. Results rows at 480 / 544 / 608 |
| O9 | Radii | HUD portrait r 10; stat bars r 2; about 10 radii in the HUD | §1.4: HUD portrait r 6 (the ref is ≈6); gauges square |
| O10 | Name clashes | `zaCard` (menu card and HUD card), `zaClock` (glyph and time string), `zaPrompt` / `zaPrompts` | The kit's `zaArtCard` (Menu, Online); H's `zaHudCard`; E's `zaClockStr`; F's `zaStartPrompt` |
| O11 | Editor rhombus fill | `TYPE_COLOR` (builder §2.3) | `zaTypeDeep`, so the editor previews the real HUD button |
| O12 | Pause descriptions | Written into `ZA_DESC.Settings` / `.Controls` (endcaps §3d.6) | Carried on the items (`desc`), so the main menu's and the Settings screen's lines survive |
| O13 | Controls data | `zaControlRows` (flow R4), `ZA_CTL` (menus), the pause's own table | One `ZA_CTL` in K2 behind `zaControlRows(device)` |
| O14 | ▲▼ cue colour | `#1ce1b6` (front credits) | `cue #3fd6c6` |
| O15 | Spinners | `zaBusy` top border `#1fd9ff` (prebattle) vs canvas spinner in `ZA.cue` (menus) | Both `cue`. `accent` stays reserved for the primary and for readiness |
| O16 | Foe title pennant | `#b8455a` (prebattle) | `foeD #c3455a`: one fewer coral |
| O17 | `hint()` | Deleted per screen | K1 re-skins it into the prompt slot as a stopgap; each package replaces its strings with `zaPrompts` |
| O18 | Lv text | "Lv 80" (prebattle, builder) vs "Lv. 80" (hud) | "Lv. 80" everywhere; pennants read "LV 80" |
| O19 | Gold | Section labels, LEAD pill, tips (today) | Only the uses listed in §1.2 |
| O20 | Wrapping text | `zaWrapB` (front) and an extended `zaWrap` (builder) | One kit `zaWrap` with font, leading, ellipsis and a line count |
| O21 | VS mark | Three designs (title card, Loading, Setup) | Hollow gold for moments (Loading, splash, phone `vsCards`); a tracked `ZADisp` label for the Setup separator |
| O22 | Countdown chain | Chained after `drawHUD` (L1642) | Drawn in the `zaIntro` seam above the HUD, out of the Mega fade (K2) |
| O23 | Choose-next cards | Radius unspecified | r 14 (cards under 200u wide); hero cards r 20 |
| O24 | Credits grid | Rows 604 wide at x 96, card at x 760 (front §5c) | List + detail grid: rows 96-656, card 720-1440 (the hologram stays behind) |
| O25 | "X used Y!" in the log | Not logged (hud, game-feel §4.10) | Kept as specced, though Z-A does log it (`za_battles.jpg`). Revisit with Q2 |

---

## 6. Open questions for the user

**Blocking**
1. **Fonts.** May the implementer fetch three OFL files from Google Fonts (a display face and Barlow Semi Condensed 600 / 500)? And which display face: Archivo Expanded 800, Unbounded 700 or Lexend Zetta 700, picked by overlaying each on the "LINK PLAY" and "RANKED BATTLES" crops?
   - Default: the stopgap aliases. The rubric's T1 stays failing until this is answered.
2. **Battle words go to a Z-A log at the right edge, and numbers stay, small and anchored at the HP bars.** OK? The alternative is pure Z-A, with no numbers at all.
   - Default: log + anchored numbers.

**Not blocking** (the default is used until you answer)

| # | Question | Default |
|---|---|---|
| 3 | Intro length | +1.2 s on a fight from Loading; 0 on Rematch and Restart |
| 4 | HUD during the count | Hidden until "2" |
| 5 | Trainers stand at the end lines (not beside you) | Yes |
| 6 | Camera shoulder `0.8 + 0.3·H` | A/B flag, off |
| 7 | PC palette positions | Today's: LMB right, RMB bottom, Q top, E left |
| 8 | Match panel (Royale rows) or only the foe's pips | Royale rows |
| 9 | Choose-next "Strong" / "Risky" tags | Off until you say yes (the original never had them) |
| 10 | DEFEAT palette; splash length; pause blur; pause music | Cold steel; 1.6 s, skippable from 0.4 s; 6 px blur; duck to 40% |
| 11 | Quick battle | Hidden until the first fight |
| 12 | Trainer teams tab replaces "+ Copy a trainer team" | Yes |
| 13 | Settings order (INFO at the bottom); Controls follows your device | Yes; yes |
| 14 | Ink on mint pennants (O2) | Ink |
| 15 | Setup on the teal list ground; drag to reorder in the editor; base-stat numbers | Yes; later (P3); off |
| 16 | Online card art | Your bust on both cards; Dragonite + Eevee on PUBLIC |
| 17 | One identity later (portrait baked from the 3D trainer) | Later, with the customiser |
| 18 | Online record against named players | Offline only |

**Asset asks** (none needed by us; your own pipeline or your rips):
- bake the menu key art and the 17 3D trainers' busts with `bake.html`;
- Masters busts and models for Steven, Wallace, Zinnia, Silver and Johto Lance (today they show Giovanni, Bill, Sabrina, Trace and the LGPE Lance);
- SV or Z-A bag item icons and the category icons;
- the author line for Credits;
- music track sources.

---

## 7. Gaps no review covered

- **Pickers** (`SpeciesPicker`, `SearchList`, `MovePicker`, `ItemPicker`, L1185-1414). There is no capture and no review beyond the smoothing bug. They will inherit the kit rows and cursor through `drawMenu` only where they use it. B's P3 should include a short review against `za_tm.jpg` before building.
- **No captures** of choose-next, Wait/Status, the online states, the pause settings sub-list or the KO cinematic. Their specs come from code. Capture each once its package lands.
- **`01-title.png` is black.** That is the bug itself (front T1). Re-capture after F's P0.
- **Arena contrast.** The HUD's readability seats and log strips were checked on the plaza only. Check snow, the beach and night arenas too.
- **Touch and phone layouts** were reviewed only to the point of "doesn't fork". There is no phone DoD beyond §4.1 step 9.
- **The capture harness** needs a fake clock for timestamp-driven motion, and pad-active and reduced-motion runs.
- **Performance.** Measure `drawHUD` self-time and the GPU frame at 1920×1080 before and after H and S2. The removed glows and the pause frame hold should both lower them. That matters because the user reports a slow PC.
