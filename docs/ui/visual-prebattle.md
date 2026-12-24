# Visual review, pre-battle: Battle setup, Loading, Countdown

Written 2026-12-23 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named. They will drift as the file changes.

**Inputs**
- **Captures.** `reports/ui-audit/03-setup.png`, `12-loading.png`, `13-countdown.png`, plus `14-battle-start.png` for GO!.
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is CSS px at 1536×864.** That is also `u` = 1 in the kit's design frame (`zaFrame()`, `docs/ui/visual-front.md` §2.1). Code multiplies sizes by `u` and maps positions with `F.X()` / `F.Y()`.
  - Today's numbers were computed from the draw code at `S()` = 1.08 and `zaHudS()` = 1.024, then checked against the captures.
- **Z-A refs.** All seven in `tools/src/research/za-refs/`, cropped ×3-4 to read shapes and type.
- **Code read.**
  - za-theme.js:
    - L19-365: tokens, `text`, `zaSplash`, header, ground, `hint`, `backButton`, `drawMenu`, `vsCards`, `zaBar`.
    - L489-604: `LoadingScene`, `zaArenaPreview`, `zaLineup`, `SetupScene.draw`, `profileChip`.
    - L624-760 `drawHUD`; L763-833 `zaBanner`, `BattleScene`; L868-895 phone Setup.
    - L1604-1667: `onlineOverlay`, `zaCountdown`, the items wrapper, the HUD fade.
  - `public/ui/ui.js`: L298-398 (`SetupScene`, `startBattleA`, `assetSrcs`, `LoadingScene`) and L401-421 (`BattleScene`).
  - `public/ui/core.js` L185-220 (`hot`, `resolveHot`, `setScene`, `frame`); `public/ui/render.js` L619-676 (draw order), L725-728 (`AVATAR_DEFAULT`, `cleanAvatar`); `public/ui/online.js` L459-471 (`onlineOverlay`).
  - `public/sim/battle.js` L1426-1448 (`B.countdown`, `B.goT`), L199-210 (`startBattle`).
  - In `src/`: `src/r3d.ts`, `src/battle/lineup.ts`, `src/battle/battle3d.ts` L300-337 (`overlay()`, CLICK TO AIM), `src/battle/trainer.ts` L124-163 (`visibility`, `place`), `src/battle/camera.ts` (`cine`, `orbit`).
  - Data: `public/ui/world3d.js` (ARENAS, TRAINERS), `public/ui/trainer-avatars.js`, `public/assets/arenas/*.jpg` (960×540), `public/assets/hd/trainer/*.png` (512×512 transparent busts).
- **Docs this one builds on** (same tokens and helper names, no contradictions):
  - `docs/ui/visual-front.md` §2 is **the kit**: the `u` frame, tokens, faces `ZADisp` / `ZABody` / `ZABodyR`, `zaBg`, `zaCursor`, `zaPennant`, `zaDesc`, the new `backButton` and `zaHeader`, and `zaMarquee`. **Land §2 first**; everything below assumes it.
  - `docs/ui/vibecoded-tells.md`: R1 cursor and rows, R2 display type, R3 palette, R5 UI sounds, R7 case, R8 frame-rate-independent easing, R9 primary action, R10 dead screens, R13 centre choreography, R15 radii, R16 motion.
  - `docs/improve/flow-audit.md`: R2 first-run defaults, R3 Setup → FIGHT!, R4 controls on loading, R5 edit the team from Setup, R10 record, R14 loading cancel and the capture prompt, R17 battle-start bands. This doc gives those their look; their behaviour is as written there.
  - `docs/improve/game-feel.md` §4.9 and `docs/improve/wow-features.md` §9 own the 3D battle intro (aerial, throws, reveals, swoop). This doc owns only the 2D overlay on top of it. Every overlay beat is keyed to `B.countdown`, so it works with whichever intro length is chosen (§9 Q1).

**House rules kept.** Generated files (`ui.js`, `core.js`, `online.js`, `render.js`, `teambuilder.js`) are overridden from za-theme.js, never edited. 3D changes are named in `src/`. Nothing new needs downloading. Five more Phosphor glyphs come from `node_modules` (checked present). §9 lists optional asset asks.

---

## 0. Verdict and order of work

The path into a fight is three screens, and each looks like a different generic game.

1. **Setup** is a settings list beside a good lineup.
   - FIGHT! is dressed as the seventh setting.
   - Selection is shown by neon.
   - A quarter of the screen is empty.
   - The two lineup rows sit 10.8 px out of column.
2. **Loading** is a dead screen. Ten percent of its pixels carry two 97 px avatar tiles, a gold condensed-italic "VS" and a glossy bar.
   - **For 9 of the 11 CPU trainers even that disappears.** `cpuAvatar()` resolves only `red` and `blue`, so the VS cards are skipped and the screen is one word and a bar.
3. **The fight** cuts in on the gameplay camera with the HUD already up. A 215 px gradient "3" sits on the foe's HP bar and on the CLICK TO AIM pill.

Z-A already has a part for every beat:
- the **Rewards list + detail card** (`za_tm.jpg`) for Setup;
- the **Link Play art cards** (`za_za-clubmenu.jpg`) for the matchup;
- the **Royale player rows** (`za_z-aclub.jpg`) for team strips and name plates;
- the **LEVEL ring** (`za_tm.jpg`) for the countdown;
- the **RANKED BATTLE bands** (`za_battleclub-wildzone3.jpg`) for the moment the fight starts.

Built from these, the path becomes one escalating sequence: **choose → see the matchup → shutter → arena fly-in → count → GO**. No beat needs a style that is not in a reference.

| Phase | Work | Effort |
|---|---|---|
| P0 | Countdown ring and GO band; foe tag and CLICK TO AIM out of the centre; HUD held until "2" (§5). Every trainer gets a bust on Loading (§4 L1). FIGHT! as the primary bar (§3). | S |
| P1 | Setup rebuild: grid, rows, lineup, arena card, focus linkage (§3). | M |
| P2 | Loading matchup card and the shutter handoff (§4). | M |
| P3 | Intro overlay (bands, marquee, plates) synced to the 3D intro (§5); the online host wait (§4d). | M for the UI, plus game-feel §4.9 for the 3D |

---

## 1. What Z-A does for these beats (measured at 1536×864)

| Beat | Ref | What Z-A does | Used here for |
|---|---|---|---|
| List + detail | tm | **Rows.** Unselected rows are translucent. The selected one is an opaque `#fefefe` slab with charcoal `#2e2d32` text and a slanted right edge. It grows past the others to the left, a lime chevron straddles its left edge, and teal ▲▼ cues sit above and below. **Detail card.** On the right: a white header strip (r ≈ 10) with the name and a navy type chip, a translucent body, and a stats footer of label-over-value columns. A hologram of character art sits behind. | Setup: options left, matchup right, stats footer for the matchup summary |
| Tag | tm | Mint `#1ce1b6` **pennant** (pointed right end) with white wide caps ("LEVEL 8"), about 22 tall | LEAD, ARENA, YOU, trainer title, TIP |
| Primary | clubmenu | **One** flat cyan bar (`#1fd9ff`, 322×41 at x 1118). White disc glyph at the left, 1 px divider, label centred, r ≈ 4 | FIGHT! |
| Art cards | clubmenu | **Lit cards.** Blue→cyan, character art in full colour that **breaks out of the top edge by ~95** and is clipped at the sides. Wide heavy caps title in two lines, with a tracked caps sub-line at ~45% white | Loading's two trainer cards; Setup's trainer tiles (small breakout) |
| Player rows | z-aclub | A slab in the player's colour (red, green, purple) that **fades to transparent** toward the middle. Square portrait at the outer end, big number, 1 px divider, condensed name | Setup lineup rows; the intro name plates |
| Ring gauge | tm | Thick dark ring track and a lighter progress arc with a **lime tick at its end**. Tracked "LEVEL" label, big white numeral | Countdown |
| Event splash | wildzone3 | Hard black bands at 0-104 and 760-864. **Hollow gold** wide upright caps (≈186 font, cap ≈134) straddle the band edges. The two lines drift in opposite directions over a dark aerial 3D shot | Shutter, battle intro, the GO band |
| Description | clubmenu | Centre y ≈ 751: condensed text with **hairlines from the content edges** to ~17 from the text | Setup description; the loading status line, whose hairlines become the progress bar |
| Back | clubmenu | (B) glyph + "Back" at y 830, lime bar running off the right edge | All three screens |
| Sides | battles | The foe is **coral** `#dc5f6f` (callout, log rows); you are teal-blue | Side colours on every pre-battle screen |

Type, from the same refs (the kit's scale, `visual-front.md` §1):
- **Wide extended caps** (`ZADisp`) for headers, card titles, tags, numerals and the marquee.
- **Condensed semibold** (`ZABody`) for labels, names and prompts.
- **Condensed regular** (`ZABodyR`) for sentences.
- No dark outline strokes on any text.

---

## 2. Shared pre-battle pieces (add after the kit, visual-front §2)

### 2.1 Tokens

```js
// ---- pre-battle additions (docs/ui/visual-prebattle.md §2): side colours and the splash palette as tokens
Object.assign(ZA, {
  youA: '#2f86dc', youB: '#3fc6f2', you: '#4faecc',   // your side: the kit's lit-card blues; #4faecc is R3's HUD "you"
  foeA: '#dc5f6f', foeB: '#9b3047', foe: '#dc5f6f',   // the foe: Z-A's coral (za_battles.jpg foe callout and log)
  goldS: '#f6dc98', goldG: 'rgba(255,196,84,0.65)', goldF: 'rgba(140,100,36,0.28)', band: 'rgba(11,11,15,0.9)',   // splash (visual-front §2.1)
  inkT: '#0b6f86',                                    // a value on a selected white row: deep teal under charcoal labels
});
```

**Side colours are fixed across Setup, Loading, the intro plates and the HUD.** Today they change per screen:
- Setup: you green `#7cf0a4`, foe pink `#ff4f78`.
- Loading: you green, foe **blue** `#86d4ff`.
- HUD callouts: you cyan `#27b6da`, foe `#e8456b`.

### 2.2 Helpers

```js
// cover-fit an image into a rect (the code inlines this four times today)
function zaCover(im, x, y, w, h) { if (!im || !im.naturalWidth) return false; const k = Math.max(w / im.naturalWidth, h / im.naturalHeight); ctx.drawImage(im, x + (w - im.naturalWidth * k) / 2, y + (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); return true; }

// hollow gold wide caps (za_battleclub-wildzone3.jpg), baked once per string and size: no live blur per frame.
// null until ZADisp has loaded, so a fallback face is never cached.
const _zaHollow = new Map();
function zaHollowText(str, size) {
  const f = ZA.fD(size); if (document.fonts && !document.fonts.check(f)) return null;
  const k = str + '|' + Math.round(size) + '|' + DPR; let c = _zaHollow.get(k); if (c) return c;
  if (_zaHollow.size > 16) _zaHollow.clear();
  const m = document.createElement('canvas').getContext('2d'); m.font = f; m.letterSpacing = size * 0.04 + 'px';
  const pad = size * 0.2, w = Math.ceil(m.measureText(str).width + pad * 2), h = Math.ceil(size * 1.3), base = Math.round(size * 1.02);
  c = document.createElement('canvas'); c.width = Math.ceil(w * DPR); c.height = Math.ceil(h * DPR); c.w = w; c.h = h; c.base = base; c.pad = pad;
  const g = c.getContext('2d'); g.scale(DPR, DPR); g.font = f; g.letterSpacing = size * 0.04 + 'px'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  g.shadowColor = ZA.goldG; g.shadowBlur = size * 0.12; g.lineWidth = size * 0.016; g.strokeStyle = 'rgba(246,220,152,0.9)'; g.strokeText(str, pad, base);   // glow
  g.shadowBlur = 0; g.fillStyle = ZA.goldF; g.fillText(str, pad, base);                                                                              // faint fill
  g.lineWidth = size * 0.013; g.strokeStyle = ZA.goldS; g.strokeText(str, pad, base);                                                                // crisp outline
  _zaHollow.set(k, c); return c;
}
// visual-front §3d's marquee, built on the strip above: tiled across the width, drifting by dx; baseY = the caps' baseline
function zaMarquee(str, baseY, size, dx, a) {
  if (a <= 0 || !str) return; const c = zaHollowText(str + ' ', size); if (!c) return;
  const step = c.w - c.pad, x0 = ((dx % step) + step) % step - step;
  ctx.save(); ctx.globalAlpha *= a; for (let x = x0; x < VW; x += step) ctx.drawImage(c, x, baseY - c.base, c.w, c.h); ctx.restore();
}
// the event bands: hard black from the top and bottom edges, h tall each, the marquee straddling their inner edges
// (geometry from visual-front §3c: open pose 104u, caps baseline 60u inside the frame below the top band, 94u below the bottom band's edge)
function zaShutter(h, top, bot, t) {
  if (h <= 0.5) return; const u = zaFrame().u, a = Math.min(1, h / (104 * u)), drift = ZA.calm ? 0 : t * 70 * u;
  ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, h); ctx.fillRect(0, VH - h, VW, h);
  zaMarquee(top, h + 60 * u, 186 * u, drift, a); zaMarquee(bot, VH - h + 94 * u, 186 * u, -drift, a);
}
// a Royale player row (za_z-aclub.jpg): side colour, opaque at the outer end, gone by the far end. k = focus emphasis 0..1
function zaSideSlab(x, y, w, h, col, k, fromRight) {
  const g = ctx.createLinearGradient(fromRight ? x + w : x, 0, fromRight ? x : x + w, 0);
  g.addColorStop(0, col + 'c7'); g.addColorStop(0.55, col + '52'); g.addColorStop(1, col + '00');   // 0.78 → 0.32 → 0
  ctx.save(); ctx.globalAlpha *= 0.6 + 0.4 * k; zaRR(x, y, w, h, 8 * zaFrame().u); ctx.fillStyle = g; ctx.fill(); ctx.restore();
}
// glyph + verb prompts (R11), right-aligned so the last ends at rx: [[['key_q','key_e'], 'Opponent'], ...]
function zaPrompts(pairs, rx, y, u) {
  ctx.save(); ctx.font = ZA.fB(22 * u); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let x = rx;
  for (let i = pairs.length - 1; i >= 0; i--) {
    const [gl, verb] = pairs[i], gh = 28 * u, gws = gl.map(g => iconW(g, gh)), gw = gws.reduce((a, b) => a + b, 0) + (gl.length - 1) * 4 * u;
    x -= ctx.measureText(verb).width; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(verb, x, y + u);
    x -= 8 * u + gw; let gx = x; gl.forEach((g, k) => { icon(g, gx, y, gh, 'left'); gx += gws[k] + 4 * u; });
    ctx.font = ZA.fB(22 * u); x -= 28 * u;   // icon() leaves its own font behind
  }
  ctx.restore();
}
```

**Busts.** The 23 LGPE busts in `public/assets/hd/trainer/` are 512×512 with transparent backgrounds. They can be drawn large and frameless; at 430u they are a 1.05× upscale at DPR 1.25.

```js
// which way each bust looks, seen from the viewer ('l' / 'r'). Fill by eye from public/assets/hd/trainer/*.png; default 'l'
const ZA_FACE = {};
// trainers whose data sprite is somebody else's face show a neutral silhouette until real art exists (§3b S18, §9 Q2)
const ZA_BUST = { steven: null, wallace: null, zinnia: null, 'silver-hgss': null };
const zaBustSrc = (avatarId, sprite, trainerId) => (trainerId && trainerId in ZA_BUST) ? ZA_BUST[trainerId] : (avatarById(avatarId || '')?.file || sprite || null);
// draw a bust with its bottom-centre at (cx, by), h tall, turned to look `toward` ('l' | 'r'); false while loading
function zaBust(src, cx, by, h, toward, a = 1) {
  const im = src && img(src); if (!im || !im.naturalWidth) return false;
  const id = String(src).split('/').pop().replace(/\.\w+$/, ''), flip = (ZA_FACE[id] || 'l') !== toward;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, by); if (flip) ctx.scale(-1, 1); ctx.drawImage(im, -h / 2, -h, h, h); ctx.restore(); return true;
}
// silhouette: the head-and-shoulders outline avatarTile already uses (L251-255), filled, for missing or wrong art
function zaBustBlank(cx, by, h, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = 'rgba(1,22,51,0.55)'; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = Math.max(1.5, h * 0.006);
  ctx.beginPath(); ctx.arc(cx, by - h * 0.62, h * 0.17, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, by, h * 0.36, h * 0.3, 0, Math.PI, 0); ctx.fill(); ctx.stroke(); ctx.restore();
}
```

**Icons.** Add `shuffle sun cloud-rain wind snowflake` to the bold set in `tools/src/icons-src/build-icons.mjs` and to `ZI.preload` (L58). All five are in `node_modules/@phosphor-icons/core/assets/bold`. Also add `key_t: ['key', 'T']` to `ZK` (L71-80) for flow R5's edit shortcut.

### 2.3 Motion rules for this path

These are the kit's rules (visual-front §2.5) plus three of my own:
- **Every animation is timestamp-driven** (`performance.now()`), with `1 - Math.exp(-dt / tau)` smoothing for followers (R8). The countdown reads `B.countdown`, so it is exact on host and guest.
- **Design for a frozen frame on Loading.** The GPU compiling shaders behind it holds canvas frames for seconds (za-theme L290-292, battle3d.ts L128-142).
  - Its composition must read as finished when frozen.
  - Its only motion during warm-up is the CSS spinner (`zaBusy`), which runs on the compositor.
- **Hide scene switches behind the shutter.** The first `BattleScene` frames may still hitch, so they should happen behind black, not in a frozen fight.
- **`ZA.calm`** (prefers-reduced-motion):
  - the marquee is static;
  - the shutter becomes a 120 ms fade;
  - the ring does not pulse;
  - GO does not scale;
  - busts do not breathe;
  - the random-arena reveal is skipped.

---

## 3. Battle setup

### 3a. What reads as generic

- **Selection by neon.** The focused row gets a brighter blue fill, a 3 px cyan stroke with a 16 px glow, and a 3.5% scale (`drawMenu` L325-327, `zaGlass` L139). Z-A inverts the row to white and adds a lime chevron.
- **No hierarchy.** FIGHT!, the only action on the screen, is drawn as the seventh list row in the same fill as "Starting weather".
- **One rounded voice with strokes.** M PLUS Rounded 800 with a dark outline is used for labels, values, tile names, levels, the arena title and the "ARENA" kicker: a mobile-game voice, not Z-A's wide caps plus condensed grotesque.
- **Template details.**
  - `‹ value ›` guillemets typed into the text.
  - A kicker label in tracked cyan over the image.
  - Pills and rings in four colours on tiles.
  - A web-app avatar chip in the corner.
  - Line-art clip-art (sword, gift, medal, trophy) filling the void behind content.
- **Metadata confetti.** Every tile carries "Lv.80" in rounded type plus two white-rimmed saturated type discs: 24 discs in two lines.
- **A static preview.** Changing a row on the left animates nothing on the right. Nothing connects cause and effect, and the right side cannot be touched.

What is already authored and stays:
- the live head-cam lineup (R3D.headcam);
- the arena pictures;
- the `ZA_DESC` copy;
- the row order.

### 3b. Polish defects (today, `03-setup.png`)

| # | Defect | Measured | Where |
|---|---|---|---|
| S1 | **Dead quarter** | The left column ends at y 590 (FIGHT! bottom), then nothing until the description at 827: 237 × 605 px of bare ground, filled by the background's medal glyph. The right column ends at 713. The two columns' bottoms differ by 123 px | `SetupScene.draw` L587-595 |
| S2 | Selected row breaks the column | Scaled to 626 px wide: 10.6 px past both column edges. The 16 px glow crosses the 8.6 px gap onto both neighbours | `drawMenu` L325-327 |
| S3 | FIGHT! is a setting | 58 px row with the same fill as the others; label 22.2 vs 20.5 px | `drawMenu` via `SetupScene.items` |
| S4 | **Lineup rows out of column** | Your row spans x 705.1-1463.8, the foe row 715.9-1474.6. The trainer tile is separated by two gaps on one side only, so the outer columns of the mirrored rows are 10.8 px apart | `zaLineup` L578-579 |
| S5 | Names collide with the level line | Name centre 463.3 (15.1 px plus a 2.5 px stroke); badge tops at 469.3: a 2-3 px overlap. The "p" of "Lapras" touches the water disc | `zaLineup` L553-560 |
| S6 | **Display order ≠ fight order** | The lineup shows team order with LEAD on whichever tile is the lead. The fight and the HUD party row use `leadFirst()` (ui.js L302, L326) | `zaLineup` L579 |
| S7 | Four ring styles in one row | Trainer 3 px green, foe trainer 3 px pink, lead 3 px cyan, the rest 1.6 px white 55% | L543-545, L569 |
| S8 | LEAD tag covers the Pokémon | A 15.5 px cyan pill with 9.7 px text over the head-cam's lower body | L545 |
| S9 | Carets go the wrong way | The click splits at 75% of the row (x 515). On "‹ Lapras ›" the ‹ sits at x ≈ 545, so clicking it steps forward (flow F15) | `drawMenu` L324 |
| S10 | Random arena is a filmstrip | 8 slices of 96 px, 2 px white separators, each a centre crop. The stroked cyan "ARENA" kicker sits on the brightest slice | `zaArenaPreview` L515-517, L594 |
| S11 | Weather has no preview | "Starting weather" changes nothing on the right | n/a |
| S12 | Profile chip off-grid and duplicate | Chip centre y 42.1 against the header's 54 (−11.9). Right edge 1492.7 against the content edge 1474.6 (+18.1). It repeats the YOU trainer tile | L586, `profileChip` L598 |
| S13 | Header off the content edge | Ring at 61-106, text from 121; content from 61 | `zaHeader` L162 |
| S14 | Description and Back share a row | Description centre 827.3, Back centre 823.0 | `hint` L200, `backButton` L216 |
| S15 | Clip-art behind content | Sword behind the arena card and chip (x 1176-1456, y 37-317); gift behind the foe tiles (1069-1325, 474-733); medal at the bottom left, trophy at the bottom centre | `zaBuildBg` L182 |
| S16 | Five radii in view | Card 20, rows 17.5 (rh·0.3), tiles 15.6, chip 22.7 (pill), lead pill 7 | L513, L327, L540, L545 |
| S17 | Copy | "Lead Pokemon", "Pokemon Trainer Red" (no é); weather values lowercase "sun / rain"; "Champion (default)" | items, data |
| S18 | **Wrong faces** | Steven shows `giovanni.png`, Wallace `bill.png`, Zinnia `sabrina.png`, Silver `trace.png` (`src/data/trainers.json` sprite fields). The same faces appear on Loading once L1 is fixed | `zaLineup` L566 |
| S19 | Fallback tile ≠ head-cam tile | A tile still loading shows translucent navy with a Poké Ball mark; the head-cam then pops in on its type pastel | L544, `portraitTile` L259 |

### 3c. Redesign: the Rewards list beside a matchup card (`za_tm.jpg`), on the teal list ground

Setup is a list + detail screen, so it takes `zaBg('list')`: the teal ground that R3 and the kit reserve for list screens.

```
x→ 0  96                                     656 720                                                  1440 1536
 55   ⚔ BATTLE SETUP                       (kit header: glyph in the margin, text on x 96; no profile chip)
120   ┌ Your team              ‹ Red (copy) › ┐ ┌◣ARENA▷                                      [■☂ Rain]┐
186   │ Lead Pokémon              ‹ Lapras ›  │ │        arena art, cover-fit (Random: slow crossfade)      │
252  ▶█▌Opponent  [Q] Pokémon Trainer Red [E] ◣ │                                                           │
318   │ Difficulty              ‹ Champion ›  │ │ LUMIOSE PLAZA                              ZADisp 30u     │
384   │ Arena                     ‹ Random ›  │ │ An evening city square ringed by cream stone terraces…    │
450   │ Weather                     ‹ None ›  │ └──────────────────────────────────────────────────── 316 ┘
506   └───────────────────────────────────────┘ ┌──────────────────────────────────────────────────────────┐ 340
526   ┌───────────────────────────────────────┐ │▓▓▓▒▒[bust] ◣YOU▷ Lando · Red (copy)                      │
      │  Your team   │    Red     │  Record    │ │▓▓▓▒▒[ T ][Lapras][Snorlax][Venus…][Chariz…][Blast…][Pika…]│ 376-468
      │   Lv 80–88   │  Lv 80–88  │  3W 1L     │ │▓▓▒▒        Lapras  Snorlax  Venusaur ...    (names 16u)   │ 486
610   └───────────────────────────────────────┘ └──────────────────────────────────────────────────────────┘ 520
640   ┌───────────────────────────────────────┐ ───────────────────────────  VS  ──────────────────────────── 530
      │ [⏎] │               FIGHT!             │ ┌──────────────────────────────────────────────────────────┐ 540
720   └───────────────────────────────────────┘ │ Champion AI               Red ◣POKÉMON TRAINER▷ [bust]▒▒▓▓▓│
                                                │[Pika…][Blast…][Chariz…][Venus…][Snorlax][Lapras][ T ]▒▒▓▓▓│ 576-668
                                                └──────────────────────────────────────────────────────────┘ 720
754   ──────────────────────────── Choose which trainer you will face. ────────────────────────────
830                                                            [Q][E] Opponent   [Esc] Back ━━━━━━━
```

**Grid.**
- Content box x 96 → 1440, y 120 → 720. Left column x 96-656 (560), gutter 64, right column x 720-1440 (720).
- **Both columns start at 120 and end at 720 exactly.** The description is centred at 754 and Back at 830 (kit).
- The bare ground left is only the margin and the strip the kit uses for the description and Back.

**Left column**

| Piece | Geometry (u) | Look |
|---|---|---|
| Option rows | 6 rows, x 96, w 560, h 56, pitch 66, first y 120 → last bottom 506 | **R1 rows.** Unselected: `rgba(255,255,255,0.10)`, r 8, no stroke; label `ZABody` 24u white at x+28; value right-aligned 20u from the end in `ZABody` 24u `#bfefff`. **Carets** are `ph-caret-left/right` glyphs, 18u at 70% white, 10u from the value: separate targets, not text. Selected: `#fefefe` slab grown to x−8 on the left, slanted right edge (top-right w+12, bottom-right w+24), label `#2e2d32`, value `ZA.inkT`, carets `#2e2d32`. Lime cursor (`zaCursor`, 40u) with its tip at x+10. **Opponent row:** Q / E key caps (LB / RB on a pad) replace the carets, which teaches flow R3's any-row shortcut |
| Stats footer | x 96, y 526, w 560, h 84; r 8; `rgba(1,40,60,0.28)` | za_tm's "Category / Power / Cooldown Time" footer. Three columns centred at x 189, 376, 563. Labels `ZABody` 15u at 70% white at y 548; values `ZABody` 24u white at y 580. **Your team** "Lv 80–88". **<Foe>** "Lv 70–77"; its value turns `ZA.gold` when its average is 10+ levels above yours (flow R3.6). **Record** "3W 1L" from flow R10's store, or "First battle". The values swap with a 120 ms crossfade on change |
| FIGHT! | x 96, y 640, w 560, h 80 | `zaPrimaryBar` (§3d): flat `ZA.accent` `#1fd9ff`, r 4. Confirm glyph (Enter keycap / A) at x+24, 34u tall. A 1.5u divider `rgba(6,32,57,0.3)` 18u after it. "FIGHT!" in `ZADisp` 34u, tracking 0.08 em, `ZA.ink` `#062039`, centred in the space right of the divider. When focused: the lime cursor at x+10. No glow, no scale. Press: white flash at 0.9 → 0 over 160 ms, then `go()` after 110 ms |

**Right column**

| Piece | Geometry (u) | Look |
|---|---|---|
| Arena card | x 720, y 120, w 720, h 196, r 16 | The picture cover-fit. A foot gradient `rgba(1,22,51,0)` at 35% height → `0.78` at the bottom. **ARENA pennant** (`zaPennant` mint, 72×22) at (744, 140), "ARENA" in `ZADisp` 12u, tracking 1.5u, white. **Title** `ZADisp` 30u white caps with a soft shadow `rgba(1,22,51,0.5)` blur 10u, at x 744 with baseline 254. **Description** `ZABodyR` 17u at 80% white, wrapped to 600u, 2 lines max, at 276 and 298. **Random:** a crossfade through all 8 previews (1.6 s each, 0.4 s fade), a `ph-shuffle` glyph (18u) before the title "RANDOM ARENA", and the description "One of 8 arenas, picked when the fight starts." **Weather chip** when set, right-aligned at (1416, 140): za_tm's "WATER" chip. A navy `#1c2a44` 26u-tall chip, r 4, holds a 26u square in the weather colour (sun `#d4701f`, rain `#2f64b8`, sand `#a68634`, snow `#4a9cb8`, the HUD's `fieldPill` colours, L640) with a white 16u glyph (`sun`, `cloud-rain`, `wind`, `snowflake`), then the label in `ZABody` 15u |
| Your row | slab x 720, y 340, w 720, h 180 | `zaSideSlab(…, ZA.youA, focus.Y, false)`. **Header** (centre y 358), from x 826 (column 1): YOU pennant (accent fill, `ZA.ink` text, `ZADisp` 12u, 46×20), then the profile name in `ZABody` 22u white (omitted while it is the default "You"), then "· team name" in `ZABodyR` 16u at 65% |
| Tile grid | 7 columns: x = 722 + c·104 (c = 0..6), tile 92, gap 12 → 722 … 1438 | **The same grid for both rows, so every column lines up (fixes S4).** Your row: trainer card at column 0, then the team **in fight order** (`leadFirst`), lead at column 1 (fixes S6). The foe row is mirrored: trainer at column 6, its lead `tr.team[0]` at column 5, then outward. Tiles at y 376-468 (you) and 576-668 (foe) |
| Mon tile | 92×92, r 14 | Live head-cam (`R3D.headcam(id, type, x, y, 92u, 92u, 14u, mirror)`, mirrored for the foe). Ring: 1.5u `rgba(255,255,255,0.4)`; the lead's is 2.5u `#fff`. **Type discs** at the top-right inside, 18u, right to left (`zaTypeBadge`, rim on). **Level pill** at the bottom-left inside: `rgba(230,246,255,0.92)`, 18u tall, r 4, "Lv 80" in `ZABody` 13u `ZA.ink`. **Mega** at the bottom-right: a navy disc of r 12 holding `assets/ui/mega-symbol.png` at 18u (same `ITEM_WORKS` test as today). **LEAD** pennant on the lead of **both** rows: `zaPennant(x−4, y+8, 46, 18, ZA.mint)` with "LEAD" in `ZADisp` 11u, tracking 1u, white; it hangs off the tile's left edge like a ribbon. **Name** under the tile in `ZABody` 16u white, no stroke, centred at y+110, ellipsised to 92u. **Fallback** while the model loads: the 2D HOME art on `TYPE_COLOR[type]` at 22% over `rgba(255,255,255,0.85)`, close to the head-cam pastel, so the swap doesn't flash (S19) |
| Trainer card | column 0 / 6, 92×92, r 14 | Fill: a vertical gradient of the side colours (`ZA.youA→ZA.youB`, `ZA.foeA→ZA.foeB`), no stroke. **Bust** (`zaBust`) 124u tall, bottom-aligned, clipped to the card's sides and bottom only, so the head **breaks out ~32u above the card**: Link Play at small scale. You face right, the foe faces left. Missing or wrong art: `zaBustBlank`. Yours, on hover: 2u white ring and a 20u white disc with `ph-pencil-simple` (12u, ink) at its top-right; click opens Profile (`ProfileScene.back = SetupScene`). This replaces the profile chip (S12) |
| VS rule | y 530 | "VS" in `ZADisp` 16u, tracking 4u, 60% white, at x 1080. Hairlines 2u `ZA.hair` from 722 to 1050 and from 1110 to 1438. **While FIGHT! is focused** both turn gold (`ZA.goldS`, and "VS" `ZA.gold` with an 8u gold glow): the screen's "ready" state |
| Foe row | slab x 720, y 540, w 720, h 180 | `zaSideSlab(…, ZA.foeA, focus.F, true)`. **Header** (centre y 558), right-aligned to 1334 (column 5's right edge): the trainer's name in `ZABody` 22u white, then the title pennant (coral `#b8455a`, white `ZADisp` 11u caps, e.g. "POKÉMON TRAINER"). The AI tier sits at the left end (x 722) in `ZABodyR` 16u at 65%: "Champion AI" |
| Empty slots | team < 6 | `rgba(255,255,255,0.06)`, r 14. In your row, a `ph-plus` glyph (22u, 35%) that opens the editor once flow R5 lands. The grid always shows six slots |

**Focus linkage.** The row focused on the left lights the part of the right column it changes; everything else drops to 0.6. Eased with τ = 90 ms (`1 - exp(-dt/τ)`).

| Focused row | Arena card | Your row | Foe row | Extra |
|---|---|---|---|---|
| Your team | 0.6 | 1 | 0.6 | Team name in the header turns 100% white |
| Lead Pokémon | 0.6 | 1 | 0.6 | The lead tile lifts 6u (easeOutBack 1.4, 160 ms); the other five dim to 0.7 |
| Opponent | 0.6 | 0.6 | 1 | The foe bust scales 1.04 (140 ms) |
| Difficulty | 0.6 | 0.6 | 1 | "Champion AI" turns 100% white |
| Arena | 1 | 0.6 | 0.6 | n/a |
| Starting weather | 1 | 0.6 | 0.6 | The weather chip pops (scale 1.15 → 1, 200 ms) |
| FIGHT! | 1 | 1 | 1 | The VS rule turns gold |

**Dimming head-cams.** They render on the 3D canvas under a hole in the overlay, so `globalAlpha` cannot dim them. Dim with an overlay rect on each tile instead: `rgba(6,52,76, (1 − k) × 0.85)`, clipped to the tile's rounded rect, drawn after the hole is cleared. 2D pieces use `globalAlpha`.

**Direct manipulation.** The right column stops being a picture:
- **Click a tile in your row** → it becomes the lead (`st.lead = i`, blip). On hover: 3u lift, white ring, pointer cursor.
- **Lead change animation.** The tiles slide to their new columns: each tile's x follows its target with τ = 70 ms, so the new lead visibly moves next to the trainer. Reset the positions when the team changes.
- **Arena card.** Click → next arena; wheel → ±1.
- **Foe trainer card.** Click → next opponent; wheel → ±1.

**Motion** (t = seconds since the screen opened, `ZA.sceneN` as today):

| t / event | Element | Motion |
|---|---|---|
| 0 → | option rows | x −32u → 0 and alpha, 240 ms easeOutCubic, 40 ms stagger (row 6, FIGHT!, starts at 240 ms) |
| 0.06 → | arena card | x +32u → 0 and alpha, 280 ms |
| 0.12 / 0.18 → | your / foe slab | x ±40u → 0 and alpha, 280 ms. Tiles pop (scale 0.85 → 1, easeOutBack 1.3, 180 ms), 30 ms stagger outward from the trainer |
| 0.28 → | stats footer | y +12u → 0 and alpha, 260 ms |
| 0.30 → | VS rule | Hairlines grow outward from "VS", 300 ms easeOutCubic |
| 0.32 → | description | `zaDesc` grow, 300 ms |
| select | cursor / slab | The cursor pops at the new row (easeOutBack, 140 ms) and the slab fades in over 100 ms. No scale lerp |
| cycle ±1 | value | Old value x −12u·d and alpha → 0 (90 ms); new value from +12u·d (120 ms easeOutCubic). The pressed caret nudges 4u outward and back (120 ms) |
| team change | your tiles | Crossfade 120 ms and pop, 20 ms stagger |
| opponent change | foe bust and tiles | Bust out right / in from the right (180 ms); tiles crossfade and pop |
| arena change | arena card | Picture crossfade 200 ms; title slides from +16u |
| FIGHT! | bar | White flash 160 ms and the R5 confirm pair; `go()` at +110 ms |

### 3d. Code changes

1. **Items wrapper** (L1644: keep the Difficulty fix, extend the same loop):

   ```js
   { const items0 = SetupScene.items; SetupScene.items = function () {
     const it = items0.apply(this, arguments), st = this.st;
     for (const x of it) {
       if (x.label === 'Difficulty' && typeof x.value === 'string') x.value = x.value.replace(/^./, (c) => c.toUpperCase());
       if (typeof x.value === 'string') x.value = x.value.replace(/Pokemon/g, 'Pok\u00E9mon');
       if (x.label === 'Lead Pokemon') x.label = 'Lead Pok\u00E9mon';
       if (x.label === 'Starting weather') x.value = { '': 'None', sun: 'Harsh sun', rain: 'Rain', sand: 'Sandstorm', snow: 'Snow' }[WEATHERS[st.weather]] ?? x.value;   // the HUD's words (flow R18)
       if (x.label === 'Opponent') x.keys = INPUT.usingPad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'];
       if (x.label === 'FIGHT!') { const go0 = x.act; x.primary = true; x.act = () => { if (performance.now() - (st._press || 0) < 400) return; st._press = performance.now(); setTimeout(go0, 110); }; }
     }
     return it; }; }
   ZA_DESC['Lead Pok\u00E9mon'] = ZA_DESC['Lead Pokemon'];
   ```

2. **`drawMenu`** (L306-343). These changes are shared with R1, so Settings and Pause inherit the rows:
   - **Placement hook.** `const pl = state.place && state.place(i), yy = pl ? pl.y : y + (i - off) * pitch, h = pl ? pl.h : rh;`. Use `h` for the hot rect and the drawing.
   - **Rendering.** `if (it.primary) zaPrimaryBar(x0, yy, w, h, it.label, { flash: ZA.c01(1 - (now - (state._press || 0)) / 160) }); else geo = zaRow(x0, yy, w, h, it, on, u);`. Then `if (on) zaCursor(x0 + 10 * u, yy + h / 2, 'right', 40 * u, a);`.
   - **Delete** the `state._sc` scale lerp and the `zaGlass(... glow ...)` call (L325-327).
   - **Hot rects** (desktop). The row: `click: () => { state.sel = i; if (it.act) it.act(); else if (it.cycle) { it.cycle(1); uiBlip(700, 0.03); } }`. Then, registered after it so they win in `resolveHot`'s reverse scan: `if (geo.l) hot(geo.l[0], yy, geo.l[1], h, { hover: () => state.sel = i, click: () => { state.sel = i; it.cycle(-1); uiBlip(700, 0.03); } })`, and the same for `geo.r` with `+1`. This fixes S9 and flow F15.
   - **Entrance:** `dx = (1 - a) * -32 * u`, stagger 40 ms.
   - **Phones.** The compact branch keeps its pixel sizes and passes `u = 0.62` to `zaRow`.

   ```js
   // R1 list row (za_tm.jpg). Returns the caret hit boxes { l: [x, w], r: [x, w] } for drawMenu's hot().
   function zaRow(x, y, w, h, it, on, u) {
     if (on) { const L = x - 8 * u, rr = 8 * u; ctx.beginPath(); ctx.moveTo(L + rr, y); ctx.lineTo(x + w + 12 * u, y); ctx.lineTo(x + w + 24 * u, y + h); ctx.lineTo(L + rr, y + h); ctx.arcTo(L, y + h, L, y + h - rr, rr); ctx.lineTo(L, y + rr); ctx.arcTo(L, y, L + rr, y, rr); ctx.closePath(); ctx.fillStyle = '#fefefe'; ctx.fill(); }
     else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill(); }
     const cy = y + h / 2, lab = on ? ZA.inkL : '#fff', val = on ? ZA.inkT : '#bfefff', car = on ? ZA.inkL : 'rgba(255,255,255,0.7)', geo = {};
     ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = lab; ctx.fillText(it.label, x + 28 * u, cy + u);
     if (it.value === undefined) return geo;
     const v = String(it.value), rx = x + w - 20 * u; ctx.textAlign = 'right'; const vw = ctx.measureText(v).width;
     if (it.keys) {   // Opponent: Q / E (LB / RB) caps in place of the carets (flow R3)
       const kh = 26 * u, kw = iconW(it.keys[1], kh); icon(it.keys[1], rx, cy, kh, 'right');
       ctx.font = ZA.fB(24 * u); ctx.textAlign = 'right'; ctx.fillStyle = val; ctx.fillText(v, rx - kw - 10 * u, cy + u);
       icon(it.keys[0], rx - kw - 20 * u - vw, cy, kh, 'right');
       geo.l = [rx - 2 * kw - 26 * u - vw, kw + 12 * u]; geo.r = [rx - kw - 6 * u, kw + 12 * u];
     } else if (it.cycle) {
       const cw = 18 * u; ZI.draw(ctx, 'ph-caret-right', rx - cw / 2, cy, cw, car);
       ctx.fillStyle = val; ctx.fillText(v, rx - cw - 10 * u, cy + u);
       ZI.draw(ctx, 'ph-caret-left', rx - cw * 1.5 - 20 * u - vw, cy, cw, car);
       geo.l = [rx - 2 * cw - 30 * u - vw, cw + 20 * u]; geo.r = [rx - cw - 10 * u, cw + 20 * u];
     } else { ctx.fillStyle = val; ctx.fillText(v, rx, cy + u); }
     return geo;
   }
   // the screen's one primary action (za_za-clubmenu.jpg "Check News"): flat accent, ink caps, confirm glyph behind a divider
   function zaPrimaryBar(x, y, w, h, label, o = {}) {
     const u = zaFrame().u, gl = o.glyph || (INPUT.usingPad ? 'xbox_a' : 'key_enter'), cy = y + h / 2;
     zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.accent; ctx.fill();
     if (o.flash > 0) { ctx.save(); ctx.globalAlpha *= 0.9 * o.flash; ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
     icon(gl, x + 24 * u, cy, 34 * u, 'left');
     const dx = x + 24 * u + iconW(gl, 34 * u) + 18 * u; ctx.fillStyle = 'rgba(6,32,57,0.3)'; ctx.fillRect(dx, y + h * 0.22, 1.5 * u, h * 0.56);
     ctx.save(); ctx.font = ZA.fD(34 * u); ctx.letterSpacing = 2.7 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink;
     ctx.fillText(label.toUpperCase(), (dx + x + w) / 2, cy + 1.5 * u); ctx.restore();
   }
   ```

3. **`SetupScene.draw`, desktop** (replaces L584-597; the phone override at L868-895 still wraps it):

   ```js
   SetupScene.draw = function () {
     zaBg('list'); const F = zaFrame(), u = F.u, st = this.st, now = performance.now();
     if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st._tx = {}; }
     const T = (now - st._born) / 1000, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur);
     zaHeader('BATTLE SETUP');
     const items = this.items(), team = savedTeams()[st.team], tr = TRAINERS[st.opp], lead = clamp(st.lead | 0, 0, team.mons.length - 1);
     st.place = i => i < 6 ? { y: F.Y(120 + i * 66), h: 56 * u } : { y: F.Y(640), h: 80 * u };
     drawMenu(items, st, F.X(376), F.Y(120), 560 * u, 66);
     zaStatsFooter(F, team, tr, E(0.28, 0.26));                       // §3c stats footer
     const fo = zaSetupFocus(st), ar = st.arena < 0 ? null : ARENAS[st.arena];
     zaArenaCard(ar, F.X(720), F.Y(120), 720 * u, 196 * u, WEATHERS[st.weather], { a: E(0.06, 0.28), k: fo.A, t: T, st });
     zaLineup(F, st, team, lead, tr, fo, E);
     zaDesc(ZA.descNow, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(0.32, 0.2), E(0.32, 0.3)); ZA.descNow = '';
     zaPrompts([[INPUT.usingPad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'], 'Opponent']], F.X(1488) - 170 * u, F.Y(830), u);   // left of Back; add [T] Edit team with flow R5
     backButton(() => setScene(MenuScene));
   };
   ```

   - The `profileChip` call goes on desktop. The function stays for the phone layout (L872).
   - Remove the `hint(...)` call (L596). Its prose never rendered anyway: `ZA.descNow` replaced it (flow F20).

4. **`zaSetupFocus(st)`** (new). Per-region emphasis from `st.sel`, frame-rate independent:

   ```js
   function zaSetupFocus(st) {
     const f = st._fo || (st._fo = { A: 1, Y: 1, F: 1, vs: 0, lift: 0, t: 0 }), now = performance.now(), dt = Math.min(0.1, (now - (f.t || now)) / 1000), k = 1 - Math.exp(-dt / 0.09), s = st.sel; f.t = now;
     const want = { A: s >= 4 ? 1 : 0.6, Y: s <= 1 || s === 6 ? 1 : 0.6, F: s === 2 || s === 3 || s === 6 ? 1 : 0.6, vs: s === 6 ? 1 : 0, lift: s === 1 ? 1 : 0 };
     for (const key in want) f[key] += (want[key] - f[key]) * k;
     return f;
   }
   ```

5. **`zaLineup(F, st, team, lead, tr, fo, E)`** (rewrite of L534-583). The steps, per row (`you` = true, then false):
   - `col = c => F.X(722 + c * 104)`, `ts = 92 * u`, `r = 14 * u`.
   - **Order.** You: `ord = [lead, ...team.mons.map((_, k) => k).filter(k => k !== lead)]`, slot k → column `1 + k`. Foe: slot k → column `5 − k`, mon `tr.team[k]`.
   - **Slab and header** as in §3c. The header uses `zaPennant` for YOU and the title pennant, plus `ctx.font = ZA.fB(22 * u)` text.
   - **Trainer card** at column 0 or 6:
     - `zaRR` fill with the side gradient.
     - Clip with `ctx.roundRect(x, y - 40 * u, ts, ts + 40 * u, [0, 0, r, r])`.
     - `zaBust(zaBustSrc(you ? profileAvatar() : cpuAvatar(tr.id), you ? null : tr.sprite, you ? null : tr.id), x + ts / 2, y + ts, 124 * u, you ? 'r' : 'l')`, or `zaBustBlank`.
     - The hot rect and hover pencil as in §3c.
   - **Tiles.**
     - `tx = st._tx[i] ?? target; st._tx[i] = tx + (target - tx) * (1 - Math.exp(-dt / 0.07))`.
     - Lead lift: `y -= 6 * u * fo.lift` (you only).
     - Head-cam or fallback; then the dim overlay when `k < 0.995`; ring, type discs, level pill, mega, LEAD pennant, name.
     - Your tiles get `hot(..., { hover, click: () => { st.lead = i; uiBlip(700, 0.03); } })`.
   - **VS rule** between the rows (`fo.vs` drives the gold).
   - **Empty slots** fill the remaining columns.

6. **`zaArenaCard(ar, x, y, w, h, weather, o)`** (replaces `zaArenaPreview`, L512-530, and the three text lines at L592-594).
   - Random: `i = Math.floor(o.t / 1.6) % n`, `fa = ZA.c01((o.t % 1.6 - 1.2) / 0.4)`; draw `ARENAS[i]`, then `ARENAS[(i + 1) % n]` at `fa`.
   - The ar-less floor-plan fallback (L519-526) stays for arenas without a preview.
   - Hot rect: `click: () => { o.st.arena = ((o.st.arena + 2) % (ARENAS.length + 1)) - 1; }` and `wheel: d => { … ± d … }`, with the same wrap as the Arena row's `cycle` (ui.js L315).

7. **`zaStatsFooter(F, team, tr, a)`** (new): the three columns. Level ranges come from `mons.map(m => m.level || 50)`. The record reads flow R10's `STORE.get('record', {})[tr.id]` (or the key R10 settles on); absent → "First battle".

8. **`SetupScene.enter`** sets `st.sel = 6` per flow R3, so the cursor lands on FIGHT!. Nothing visual to add.

---

## 4. Loading

### 4a. What reads as generic

- **The default loading screen of every template:** a centred stack on an empty field. Two small avatar tiles, "VS", a tracked "LOADING" heading with a dark stroke, a glossy progress pill and a percentage. None of it says *where* or *who*.
- **Glossy gauge.** Vertical gradient, a 32% white gloss band and a 2.3 px white rim (`zaBar` L356-363).
- **Fighting-game VS.** Barlow Condensed ExtraBold Italic in gold with a glow: the idiom the user rejected. It is also a second VS design (the title card's is pale cyan and rounded).
- **The menu ground with its clip-art** fills 90% of the screen, so Loading reads as a menu that lost its content.

### 4b. Polish defects (today, `12-loading.png`)

| # | Defect | Measured | Where |
|---|---|---|---|
| L1 | **No VS for 9 of 11 trainers** | `if (cfg.player.avatar && cfg.cpu.avatar) vsCards(...)` (L494), but `cfg.cpu.avatar = cpuAvatar(tr.id)` (ui.js L327) resolves only `red` and `blue`: `cleanAvatar` accepts ids from `TRAINER_AVATARS` only (render.js L728). Mt. Silver Red, Lance, Silver, Steven, Wallace, Zinnia and the three Fan Teams load with no faces at all, although `cfg.cpu.sprite` holds a bust for every one | L494 |
| L2 | Dead screen | Content box x 509-1027, y 227-494: 10.4% of the frame | L490-507 |
| L3 | The arena name reads as a third player | Centre 347.8, between "YOU" (345.4) and "RED", 19.4 px cyan against 15.6 px white names | L496 |
| L4 | No face-off | The right avatar isn't mirrored; both Reds look to the viewer's left | `vsCards` L349-350 |
| L5 | Side colours | Foe ring `#86d4ff` (blue) here, pink on Setup | `vsCards` L349 |
| L6 | Three progress signals stacked | Bar (436-456), "55%" (484), DOM spinner (527, not in captures) | L501-505 |
| L7 | Uneven rhythm | VS row 227-324, names 345, "LOADING" 395, bar 436, % 484. Gaps 21 / 50 / 41 / 28 | L494-503 |
| L8 | Names truncated with a period | Over 12 characters → "XXXXXXXXXXX." | `vsCards` L352 |
| L9 | No exit, no help | Offline Esc does nothing (flow F10). Controls are never shown (F2) | ui.js L383 |
| L10 | **Hard cut into the fight** | `setScene(BattleScene)` fires the frame R3D is ready. The first fight frames can hitch (scenery compiled on the countdown, battle3d.ts L105-142) in full view | ui.js L387 |
| L11 | Background clip-art | Sword top right, gift right, medal bottom left, trophy bottom centre: around, not behind, the stack | `zaBuildBg` L182 |
| L12 | Online host overlay is a third look | 80% black, a 2D panel, a yellow `#ffde3b` bar | online.js L459-471 |

### 4c. Redesign: the matchup card (Link Play cards over the arena)

Loading becomes the screen that answers *who vs who, where*. Every element is static once in, so it reads as finished even when the GPU holds frames; the CSS spinner is the only motion during warm-up.

```
x→ 0  96              326              556       768       980              1210            1440 1536
 55   ⚔ TRAINER BATTLE                                                                  [■☂ Rain]
 90          ╭─ bust ─╮                                                       ╭─ bust ─╮     heads break out ~50u
140   ┌──────┴────────┴──────┐                                       ┌──────┴────────┴──────┐
      │                       │                  ┃                    │ ◣NORMAL▷             │
      │  lit card             │            ╔══════════╗               │  coral card           │
      │  #2f86dc → #3fc6f2    │            ║    VS    ║ hollow gold   │  #dc5f6f → #9b3047    │
      │                       │            ╚══════════╝ 120u, (768,300)│                       │
392   │                       │               ◣ARENA▷                 │                       │
428   │                       │            LUMIOSE PLAZA   28u         │                       │
456   │                       │   An evening city square ringed by…    │                       │
467   │        LANDO          │   17u, ≤ 3 lines, 392u wide           │          RED          │ ZADisp 36u
497   │  YOUR TEAM · LV 80–88 │                  ┃                    │    POKÉMON TRAINER    │ 14u, tracked, 45%
520   └───────────────────────┘                                       └───────────────────────┘
540   [L][2][3][4][5][6]   64u tiles, 12u gaps (fight order; leads outermost)     [6][5][4][3][2][L]
628   ┌ How to fight ─────────────────────────────────────────────────────────────── Fight 1 of 3 ┐
      │  [W][A][S][D] Move    [mouse] Aim    [LMB][RMB][Q][E] Moves 1–4    [Space] Dodge           │
724   └  [1]–[6] Swap    [Tab] Lock on    [wheel] Zoom    [Esc] Pause ─────────────────────────────┘
754   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ (◌) Loading the arena  55% ────────────────────────────────────
830                                                                            [Esc] Cancel ━━━━━━━
```

| Piece | Geometry (u) | Look |
|---|---|---|
| Ground | full-bleed | `zaArenaBg(cfg.arena)` (§4d): the arena's own 960×540 preview, baked once at half resolution with `blur(3px)`. Navy wash `rgba(3,24,58,0.55)` → `0.62` at 55% → `rgba(1,14,36,0.86)` at the bottom. It fades in over the teal Setup ground in 200 ms |
| Header | kit | "TRAINER BATTLE" (offline) / "LINK BATTLE" (online), glyph `sword`. Right: the weather chip from §3c when a starting weather is set |
| Your card | x 96, y 140, w 460, h 380, r 20 | Link Play lit card: vertical `ZA.youA → ZA.youB`, no stroke. **Bust** 430u tall, bottom on the card's bottom edge, centred at x 326, facing right; clipped to the card's sides and bottom so the head rises 50u above the top. Foot gradient `rgba(1,22,51,0)` at 50% → `0.72`. **Title** "LANDO" (the profile name, or "YOU" while it is the default), `ZADisp` 36u white, soft shadow, centred, baseline 467. **Sub-line** "YOUR TEAM · LV 80–88", `ZADisp` 14u, tracking 0.25 em, 45% white, baseline 497 |
| Foe card | x 980, y 140, w 460, h 380 | The same, with `ZA.foeA → ZA.foeB`, the bust facing left (`zaBustSrc(cfg.cpu.avatar, cfg.cpu.sprite, tr.id)`, **fixing L1**). Title = the trainer's name in caps; sub = their title in caps ("POKÉMON TRAINER"). **Difficulty pennant** at (996, 158): `#b8455a`, white `ZADisp` 11u ("NORMAL"). Online: the remote player's avatar and name, sub "ONLINE" |
| VS | (768, 300) | `zaHollowText('VS', 120u)`: hollow gold like the marquee, one splash language. A 2u `rgba(255,255,255,0.22)` vertical hairline from y 150 to 520 at x 768, broken 76u around the VS |
| Arena block | centre column 556-980 | Mint ARENA pennant centred at y 392 (76×22). Name `ZADisp` 28u white caps, centred at 428. Description `ZABodyR` 17u at 75% white, centred, wrapped to 392u, line height 23u, 3 lines max with an ellipsis |
| Team strips | y 540, tiles 64 × 64, gap 12 | Your six at x 104-548 and the foe's at 988-1432, **in fight order with the leads at the outer ends** (the same rule as Setup). 2D HOME portraits (already preloaded by `assetSrcs`) on `rgba(255,255,255,0.14)`, r 10. The lead tile has a 2u white ring and a LEAD pennant (40×16). **Online:** under each strip, a 3u progress hairline at y 616 (`ZA.accent` for you, `ZA.foe` for them, on a 2u 28% track) shows each side's load. That replaces the "Opponent: 72%" line |
| How to fight | x 96, y 628, w 1344, h 96 (first 3 fights) | za_tm detail card. Header strip `#fefefe`, 28u, r 10 at the top: "How to fight" in `ZABody` 18u `ZA.inkL`, and "Fight 1 of 3" right-aligned in `ZABodyR` 14u at 60% ink. Body `rgba(255,255,255,0.12)`, 68u: two rows of glyph + verb pairs from flow R4's `zaControlRows(device)` (glyph 24u, `ZABody` 17u white), evenly spaced |
| Tip (after 3 fights) | x 96, y 664, w 1344, h 44 | `rgba(255,255,255,0.10)`, r 8. Mint "TIP" pennant at x 112, then one sentence in `ZABodyR` 19u white (flow R4's list) |
| Status line | y 754 | `zaDesc`'s idiom: "Loading the arena  55%" / "Preparing the fighters" / online "Waiting for <name>". **Its hairlines are the progress bar.** A 2u `ZA.hair` track runs from 96 to the text and from the text to 1440. The progress fill, 3u `ZA.accent`, runs left to right across both segments, as if through the text. The CSS spinner (`zaBusy`, 18u) sits 22u left of the text. No percentage once warm-up starts (the fill holds at 100%) |
| Back | kit | Offline before `sc.started`: "[Esc] Cancel" → Setup (flow R14). Online: "[Esc] Leave" → `netLeave('')`. Hidden during warm-up offline |

**Random arena reveal.** When Setup had "Random" (`SetupScene.st.arena < 0`, offline):
- For the first 0.6 s, the arena block and the ground cycle through three other arenas at 150 ms each.
- They land on `cfg.arena` with a blip and a 160 ms white flash on the ARENA pennant.
- The ground bakes are cached, so this costs four one-time bakes.

**Motion** (t = seconds since Loading opened):

| t | Element | Motion |
|---|---|---|
| 0-0.2 | ground | Arena backdrop alpha 0 → 1 over the teal ground |
| 0.05-0.35 | cards | You: x −60u → 0; foe: x +60u → 0; alpha. 300 ms easeOutCubic |
| 0.15-0.47 | busts | y +28u → 0 and alpha, 320 ms easeOutCubic; the foe 60 ms later |
| 0.35-0.57 | VS | Scale 1.5 → 1 (easeOutBack 1.4, 220 ms), alpha. A second copy of the strip at alpha 0.6 → 0 over 300 ms: a gold flash |
| 0.40-0.75 | strips | Tiles pop (scale 0.8 → 1, easeOutBack 1.3, 180 ms), 35 ms stagger from the lead inward |
| 0.45-0.75 | arena block | Pennant wipes in (clip width, 200 ms); name and description rise 8u and fade in |
| 0.50-0.80 | status line | Hairlines grow outward from the text (`zaDesc` grow, 300 ms) |
| 0.55-0.85 | how to fight / tip | y +16u → 0 and alpha, 280 ms |
| idle | busts | Breathe ±2u over 3.2 s (sine); the foe 1.1 s out of phase |
| idle | VS | Glow copy alpha 0.0 ↔ 0.25 over 1.8 s (sine) |
| ready | shutter | Bands 0 → VH/2 each, 260 ms easeInCubic. "TRAINER BATTLE" rides in on the top band's edge and the arena name on the bottom band's, alpha following band height. The scene switches behind the black (§5) |
| Esc | cancel | Cards slide back out (x ∓60u, 160 ms easeInCubic), then Setup |

### 4d. Code changes

1. **`LoadingScene` wrapper** (replaces L489-509). Capture the original's switch into the fight so the shutter can play first:

   ```js
   const _LoadingScene = LoadingScene;
   LoadingScene = function (cfg) {
     const sc = _LoadingScene(cfg), up0 = sc.update, born = performance.now();
     const S0 = { f: 0, close: -1, next: null, rnd: !NET.role && SetupScene.st.arena < 0, fights: STORE.get('fights', 0) };
     const tr = !NET.role ? TRAINERS[SetupScene.st.opp] : null;
     ZA.fight = {   // one source for the loading card, the intro plates (§5) and the online wait
       you: { name: zaYouName() || 'YOU', bust: zaBustSrc(cfg.player.avatar, cfg.player.sprite), team: cfg.player.team },
       foe: { name: String(cfg.cpu.name || 'Opponent').toUpperCase(), title: NET.role ? 'ONLINE' : String(tr?.title || '').replace(/Pokemon/g, 'Pok\u00E9mon').toUpperCase(),
              tier: cfg.cpu.tier, bust: zaBustSrc(cfg.cpu.avatar, cfg.cpu.sprite, tr?.id), team: cfg.cpu.team },
     };
     S0.dur = ZA.calm ? 0.12 : 0.26;   // reduced motion: a 120 ms fade to black instead of the bands (§2.3)
     sc.update = function (dt) {
       if (S0.close >= 0) { S0.close += dt; if (S0.close >= S0.dur) { const s = S0.next; S0.close = -1; S0.next = null; setScene(s); } return; }
       if (!NET.role && !this.started && backHit()) { uiBlip(600, 0.03); return setScene(SetupScene); }   // flow R14
       const set0 = setScene; let cap = null; setScene = (s) => { cap = s; };                          // hold the switch into the fight
       try { up0.call(this, dt); } finally { setScene = set0; }
       if (cap) { if (cap.battle) { S0.next = cap; S0.close = 0; zaBusy(null); } else setScene(cap); }
     };
     sc.draw = function () { zaMatchup(cfg, sc, S0, born); };
     return sc;
   };
   ```

   - The swap works because `ui.js`'s `update` calls the global `setScene` by name (core.js L206, already rewrapped at za-theme L289).
   - `netLeave` and other non-fight switches pass straight through.
   - `B.countdown` is set inside `up0` before the capture, as today; the sim does not run during the 0.26 s close.

2. **`zaMatchup(cfg, sc, S0, born)`** (new). It draws §4c in this order:
   1. Teal ground, then `zaArenaBg` at the fade alpha.
   2. Header, weather chip, the two `zaFighterCard`s, VS, arena block, strips (online: progress hairlines).
   3. How-to-fight card or tip, then the status line.
   4. Back (Cancel / Leave), and last, while closing: `zaShutter((VH / 2) * ZA.eIn(S0.close / S0.dur), 'TRAINER BATTLE', arenaName, T)`. Under `ZA.calm`, draw a full-screen `ZA.band` at alpha `S0.close / S0.dur` instead.

   - **Progress:** `S0.f += (sc.frac - S0.f) * (1 - Math.exp(-dt / 0.08))` (R8), replacing L493's per-frame lerp.
   - **VS centring:** the strip's caps are centred on (cx, cy) with `const c = zaHollowText('VS', 120 * u); if (c) ctx.drawImage(c, cx - c.w / 2, cy + 0.36 * 120 * u - c.base, c.w, c.h);`. The 0.36 is half the face's cap height; check it once `ZADisp` is chosen. While the font is still loading (`null`), skip the VS for that frame.

3. **`zaArenaBg(ar)`** (new). A cached, blurred, navy-washed backdrop per arena id and viewport size:

   ```js
   const _zaArenaBg = new Map();
   function zaArenaBg(ar) {
     const im = ar && img(ar.preview); if (!im || !im.naturalWidth) return;
     const k = ar.id + '|' + Math.ceil(VW) + 'x' + Math.ceil(VH); let c = _zaArenaBg.get(k);
     if (!c) {
       c = document.createElement('canvas'); c.width = Math.ceil(VW / 2); c.height = Math.ceil(VH / 2); const g = c.getContext('2d');
       const s = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight) * 1.04;   // 4% overscan hides the blur's soft edge
       g.filter = 'blur(3px)'; g.drawImage(im, (c.width - im.naturalWidth * s) / 2, (c.height - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s); g.filter = 'none';
       const w = g.createLinearGradient(0, 0, 0, c.height); w.addColorStop(0, 'rgba(3,24,58,0.55)'); w.addColorStop(0.55, 'rgba(3,24,58,0.62)'); w.addColorStop(1, 'rgba(1,14,36,0.86)');
       g.fillStyle = w; g.fillRect(0, 0, c.width, c.height);
       if (_zaArenaBg.size > 10) _zaArenaBg.clear(); _zaArenaBg.set(k, c);
     }
     ctx.drawImage(c, 0, 0, VW, VH);
   }
   ```

4. **`zaFighterCard(F, x, y, w, h, p, toward, a, T)`** (new): §4c's card.
   - Clip the bust with `ctx.roundRect(x, y - 70 * u, w, h + 70 * u, [0, 0, 20 * u, 20 * u])`, so the head can leave the top edge.
   - Draw the title and sub-line with `ZA.fD` and `letterSpacing`, with a soft shadow (`shadowColor 'rgba(1,22,51,0.55)'`, blur 8u, offsetY 3u) and no stroke.

5. **`zaBusy`** (L293-304). The spinner joins the palette: `border: 2.5px solid rgba(255,255,255,0.18); border-top-color: #1fd9ff`. Size and position come from the caller (§4c).

6. **`vsCards`** (L347-355), still used by the phone online screens (L1597, L1609):
   - side colours `ZA.youA` / `ZA.foeA` for the rings;
   - mirror the right avatar;
   - `zaHollowText('VS', size * 0.55)` in place of `zaSplash`;
   - an ellipsis `\u2026` in place of the trailing period;
   - proper-case names (R7).

7. **`onlineOverlay`** (L1604-1614). The host is waiting for the guest's `ready` right after its own shutter closed.
   - Desktop and phone: draw `zaShutter(VH / 2, '', '', 0)`.
   - Then "Waiting for <name>" in `ZABody` 24u at 80% white, centred at VH/2.
   - Under it, the guest's progress as a 240u hairline (track 2u, fill 3u `ZA.foe`).
   - `zaBusy` 18u left of the text.
   - When `guestReady` flips, §5's intro opens the same bands, so there is no cut.

8. **`backButton`** (kit version) takes `opt.label` ("Cancel", "Leave").

---

## 5. Battle start: shutter, intro overlay, countdown, GO

### 5a. What reads as generic

- **The generic mobile countdown.** A giant centred number with a gradient fill, a thick outline and a coloured glow, on a dark radial "spotlight" (L1630-1639).
- **A third display voice.** The digits are M PLUS Rounded; the VS and VICTORY are Barlow italic.
- **GO!** is a gold gradient with an amber glow, fully opaque for 0.6 s and then fading. Mid-fade it is a translucent yellow blob over the fight (`14-battle-start.png`).
- **No escalation.** 3, 2 and 1 look and sound identical, so the count has no drama.
- **No start moment.** The loading bar cuts to the gameplay camera with the whole HUD already up; the fight never *begins*.

### 5b. Polish defects (today, `13-countdown.png`, `14-battle-start.png`)

| # | Defect | Measured | Where |
|---|---|---|---|
| C1 | **The "3" sits on the foe** | A 215 px digit centred at y 363 (VH·0.42) spans about 276-450. The foe's HP bar (y ≈ 278) is under it, and the foe tag (y ≈ 264) touches it. The 1.45× pop makes it 312 px for 0.14 s | `zaCountdown` L1626-1628 |
| C2 | **Collides with CLICK TO AIM** | Pill at 686-850 × 460-484 (`src/battle/battle3d.ts` L334): 9-12 px under the digit, overlapped during every pop and by GO! (flow F19) | battle3d.ts L332-336 |
| C3 | GO! lingers over the action | 246 → 283 px, alpha 1 until 0.6 s, then fading over 0.3 s | L1626-1628 |
| C4 | Spotlight disc | Radial `rgba(2,14,40,0.8) → 0`, r 236 px, at 0.55 alpha: it darkens the foe | L1630-1632 |
| C5 | Gradient text | White → `#a8fbff` for digits; `#fff6b0 → #ffb000` for GO! | L1637-1639 |
| C6 | No escalation | Same size and colour for 3, 2, 1. `uiBlip(700, 0.04)` plays the same sample each time (`freq` is ignored, R5); GO! borrows the battle stat-up sound | L1625 |
| C7 | HUD up during the count | Timer "0:00", foe balls, the card, diamonds and rings: 14 elements compete with the number | `drawHUD` |
| C8 | Countdown inside `drawHUD` | Chained at L1642, so the Mega fade wrapper (L1656) fades it, and anything drawn after the HUD covers it | L1642 |
| C9 | Own trainer in the first frame | The 3D trainer stands on the line from the centre through the spawn, 5 m behind it (`src/battle/trainer.ts` L149-157): on the chase camera's sight line. `visibility()` fades it only to 10% when it is within 4-10 m and central, so a ghost or a solid body can sit between the lens and the Pokémon at the start (the known issue) | trainer.ts L127-137, L149-157 |

### 5c. Redesign

**Layers** (top to bottom):
1. Pause / choose / results overlays.
2. **`zaIntro()` (new)**: bands, marquee, plates, ring, GO, prompts.
3. HUD (faded in during the count).
4. Floats.
5. 3D overlay (crosshair, lock-on).
6. 3D.

`zaIntro` is called in the `BattleScene` wrapper right after `drawBattle(...)`, so it sits above the HUD and below pause.

**Timeline**, keyed to `cd = B.countdown`:
- `max` is its first value: `3 + A`, where A is the intro length (§9 Q1; game-feel §4.9 proposes 1.2 s on a fight that came through Loading, 0 on Rematch / Restart).
- `el = max − cd` is the time since the fight appeared.
- The same beats run on host and guest because `B.countdown` is synced.

```
 0 ████ band: shut → 104u (A only), thins away before "3" ███████████████████████████████████████
    …ER BATTLE   TRAINER BATTLE   TRAIN…      hollow gold ZADisp 186u, cap 30-164, → 70u/s
104 ───────────────────────────────────────────────────────────────────────────────────────────
196 [▌bust▐ Lando │ Lv 80–88 ░░░░░▒▒▒▒]  you plate: left edge, slides in (A only)
               ╭────────╮
 80-220        │ READY  │   countdown ring, centre (768,150), r 70u: the arc drains each second
               │   3    │   ZADisp 84u digit, lime tick at the arc head
               ╰────────╯
                 (foe tag hidden until GO; it is drawn at about y 264 in the gameplay shot)
612                              [▒▒▒▒░░░░░ Red │ POKÉMON TRAINER ▐bust▌]   foe plate: right edge (A only)
720  …UMIOSE PLAZA   LUMIOSE PLAZA   LUMI…   ← 70u/s
760 ████ band ███████████████████████████████████████████████████████████████ [⏎] Skip (offline, A)
800                      [mouse] Click to aim    (during the count, while the mouse isn't captured)
```

| cd (or GO age) | Beat | Overlay (this doc) | 3D (game-feel §4.9 / wow-features §9) |
|---|---|---|---|
| el 0 → 0.4 (A > 0) | open | Bands VH/2 → 104u (easeInOutCubic 400 ms). Top marquee "TRAINER BATTLE" ("LINK BATTLE" online) drifts +70u/s; the bottom carries the arena name, −70u/s; alpha = band / 104u. HUD hidden | aerial |
| el 0.15 → 0.43 | plates | You: from the left edge, x −120u → 0, y 196-252. Foe: from the right edge, y 612-668, 80 ms later. 280 ms easeOutCubic. "[⏎] Skip" at the bottom band's right (1488, 840), `ZABody` 18u at 75% (offline only; game-feel owns the skip) | aerial drifts |
| cd 3.25 → 2.95 | thin | Bands 104u → 0 (easeInCubic 300 ms); the marquee rides out on the band edges. Plates out: x ∓60u and alpha, 200 ms easeInCubic | foe throw / reveal |
| cd 3.0 | "3" | The ring enters as the top band clears it: `vis = c01((80u − band) / 24u)`. Scale 0.6 → 1 (easeOutBack 1.4, 260 ms), alpha 0 → 1 in 120 ms. Tick sound 1.0 | n/a |
| cd 2.0 | "2" | Digit swap, tick 1.1. **The HUD fades in** over 400 ms with a 10u upward settle; the foe tag stays hidden | your throw / reveal |
| cd 1.0 | "1" | Digit swap, tick 1.2. **The arc turns gold** and two tick rings fire 70 ms apart | swoop to the gameplay camera (`camera.cine` w 1 → 0) |
| GO 0 → 0.75 | GO! | GO band and "GO!" (below); the ring bursts; the foe tag fades in over 200 ms; R5's rising pair | sim runs |
| A = 0 (Rematch, Restart) | shutter | From cd 3.0, bands VH/2 → 0 over 420 ms (easeInOutCubic), no marquee or plates. The ring waits for the band to clear (the `vis` rule), so "3" arrives about 200 ms in | gameplay camera |

**Countdown ring** (za_tm's LEVEL ring):

| Part | Spec |
|---|---|
| Position | Centre (VW/2, 150u). This is the top-centre status slot Z-A uses for its target bar (`za_battles.jpg`). It stays clear of the foe tag (≈ 264) and of the player's Pokémon (lower centre) |
| Inner disc | r 62u, `rgba(1,22,51,0.42)`, so the digit reads over any sky |
| Track | r 70u, 10u, `rgba(1,22,51,0.55)`. It pulses 10 → 14 → 10u over 200 ms at each tick (off under `ZA.calm`) |
| Arc | From −90°, clockwise, extent `2π · (cd − ⌈cd⌉ + 1)`: full at each new number, draining to empty. 10u, round caps. `ZA.accent` for 3 and 2; `ZA.gold` for 1 |
| Head | `ZA.lime` disc, r 6u, at the arc's end: the tick from the ref |
| Label | "READY", `ZADisp` 12u, tracking 3u, 72% white, at y −32u |
| Digit | `ZADisp` 84u, `#fff`, at y +10u. Soft shadow `rgba(1,22,51,0.6)`, blur 10u, offsetY 3u. No stroke, no gradient. Enter: scale 1.35 → 1 (easeOutBack 1.6, 220 ms), y +12u → 0, alpha in 80 ms |
| Tick ring | At each number: r 70u → 104u, line 4u → 1u, alpha 0.7 → 0, 360 ms easeOutCubic. White, or two gold rings 70 ms apart on "1" |

**GO!** (t = 0.9 − `B.goT`):

| t | Element | Motion |
|---|---|---|
| 0-0.14 | GO band | `rgba(11,11,15,0.78)`, 112u tall, centred on y 150u. Its width opens 0 → VW from the centre (easeOutCubic). It is the splash band in miniature, and it gives GO! a dark backing over any arena |
| 0-0.18 | "GO!" | `ZADisp` 128u, tracking 5u, `#fff`, gold glow (`shadowColor 'rgba(255,196,84,0.8)'`, blur 20u). Scale 1.5 → 1 (easeOutBack 1.3), alpha in 60 ms |
| 0-0.30 | ring | Gold, scale 1 → 1.8, line 10u → 2u, alpha → 0 (easeOutCubic); inner disc out in 120 ms |
| 0.50-0.75 | exit | Band height 112u → 0 (easeInCubic); "GO!" scale 1 → 1.1 and alpha → 0 |
| 0 | optional 3D | A small FOV punch through the existing punch term (camera.ts L73) |

**Capture prompt.** During the count (cd > 0), when there is no pad and no touch and `!document.pointerLockElement`:
- A slab centred at (768, 800u): 36u tall, `rgba(1,22,51,0.62)`, r 6.
- Inside: the `mouse_left` glyph (26u) + "Click to aim" in `ZABody` 20u white.
- Its alpha follows the ring's `vis`. It fades out over 200 ms after GO.
- The in-fight pill (battle3d.ts) then takes over if the mouse is still free.
- This resolves C2 and flow F19 outside the action area. Flow R14 suggested VH·0.68; that is over the player's Pokémon's back in the chase shot (y ≈ 480-560 in `13-countdown.png`), so the bottom-centre slot is used instead.

**Name plates** (za_z-aclub's rows, A only):
- 520 × 56u. A side-colour fill fading from `col + 'eb'` at the screen edge to transparent at 520u.
- A 48u light square (`rgba(255,255,255,0.18)`, r 6) holding the bust's head: the bust drawn 80u and clipped to the square.
- The name in `ZABody` 26u white, a 1u divider at 50% white (24u tall), then "Lv 80–88" in `ZABodyR` 18u at 75%.
- Content comes from `ZA.fight` (§4d).
- Online: the remote name, sub "Online".

### 5d. Code changes

1. **Delete** `zaCountdown` and its chain into `drawHUD` (L1616-1642). The new code below replaces it.

2. **`zaIntro()`** (new, next to the BattleScene wrapper):

   ```js
   // ================================================================ battle start (docs/ui/visual-prebattle.md §5) ================================================================
   const ZIS = { max: 0, n: -1, nT: 0, ringT0: 0, last: 0, foeK: 1 };   // intro state ("ZI" is already the icon module, L32)
   function zaIntro() {
     if (!B || B.demo) return;
     const cd = B.countdown || 0, go = B.goT || 0, F = zaFrame(), u = F.u, now = performance.now(), dt = Math.min(0.1, (now - (ZIS.last || now)) / 1000); ZIS.last = now;
     ZIS.foeK = cd > 0 ? 0 : Math.min(1, ZIS.foeK + dt / 0.2);                     // read by drawHUD's foe block
     if (cd <= 0 && go <= 0) { ZIS.max = 0; ZIS.n = -1; ZIS.ringT0 = 0; return; }
     if (cd > ZIS.max) ZIS.max = cd;
     const A = Math.max(0, ZIS.max - 3), intro = A > 0.05, el = ZIS.max - cd, uOpen = 104 * u;   // A is 0 or >= 1.0 in every proposal (game-feel: 1.2)
     let band = 0;
     if (cd > 0) band = intro ? (el < 0.4 ? VH / 2 + (uOpen - VH / 2) * ZA.eInOut(el / 0.4) : cd > 3.25 ? uOpen : uOpen * (1 - ZA.eIn((3.25 - cd) / 0.3)))
                              : (VH / 2) * (1 - ZA.eInOut(el / 0.42));
     band = Math.max(0, band);
     zaShutter(band, intro ? (NET.role ? 'LINK BATTLE' : 'TRAINER BATTLE') : '', intro ? String(B.arena?.name || '').toUpperCase() : '', el);
     if (intro && cd > 2.9) zaIntroPlates(F, el, cd);
     if (intro && cd > 3 && !NET.role) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Skip']], F.X(1488), F.Y(840), u);
     if (cd > 0) { zaCdRing(F, cd, band); zaCapturePrompt(F, ZA.c01((F.Y(80) - band) / (24 * u))); }
     else { if (ZIS.n !== 0) { ZIS.n = 0; if (typeof zaSfx === 'function') zaSfx('go'); else uiBlip(880, 0.3); } zaGo(F, 0.9 - go); zaCapturePrompt(F, 1 - ZA.c01((0.9 - go) / 0.2)); }
   }
   ```

   - `zaCdRing(F, cd, band)`, `zaGo(F, t)`, `zaIntroPlates(F, el, cd)` and `zaCapturePrompt(F, a)` draw §5c's tables.
   - **In `zaCdRing`, clamp the number:** `const n = Math.min(3, Math.ceil(cd)), frac = cd > 3 ? 1 : cd - n + 1;`. The ring starts fading in while the bands thin (cd 3.05-3.0), and without the clamp it would show "4" for those frames.
   - The tick sound fires when `n` changes. Use `typeof zaSfx === 'function' ? zaSfx('countdown', n) : uiBlip(700, 0.04)`. Optional chaining does not guard an undeclared name, so R5's `zaSfx` must be tested with `typeof`.
   - Every `ctx.letterSpacing` set is reset to `'0px'` after use, as the rest of the file does.

3. **`BattleScene` wrapper** (L774-776). After `drawBattle(B.paused ? 0 : 1 / 60);`, either `onlineOverlay(); return;` while the host waits (now the shut shutter, §4d), or `zaIntro();`.

4. **HUD fade wrapper** (L1656-1667). Hold the HUD until "2", and never open on a HUD that then fades out:

   ```js
   const cine = !!(typeof B !== 'undefined' && B && B.mega && !B.mega.done && !B.demo), cdv = (typeof B !== 'undefined' && B && !B.demo && B.countdown) || 0, intro = cdv > 2;
   if (cdv > 2.9) k = 0;
   k = cine || intro ? Math.max(0, k - dt / 0.25) : Math.min(1, k + dt / 0.4);
   // …and inside the save: ctx.translate(0, (1 - ZA.ease(k)) * 10 * zaFrame().u);   // the 10u settle
   ```

5. **`drawHUD` foe block** (L738). `ctx.globalAlpha = (fe.hidden ? 0.4 : 1) * ZIS.foeK;`. The tag appears after GO, not on top of the count.

6. **`src/battle/battle3d.ts` `overlay()`** (L332-336):
   - Skip the pill while the intro owns the prompt: add `&& !((b.countdown ?? 0) > 0) && !((b.goT ?? 0) > 0.15)` to the `else if`.
   - Restyle it with the tokens: fill `rgba(1,22,51,0.62)`, r 6, no `#7ff6ff` stroke. Text in `window.ZA?.fB?.(17)` white, with `ZA_ICONS.draw(c, 'ph-mouse-left-click', …)` before it.
   - The lock-on colours there (`#e8456b`) belong to the battle review; read them from `window.ZA` when that lands (R3).

7. **`src/battle/trainer.ts` `place()`** (L149-157), for C9 and the known issue. Stand the trainer **beside** the spawn line rather than on it:
   - `const px = dz, pz = -dx;`
   - `x = dx * t + px * 3.2; z = dz * t + pz * 3.2;` (clamped by the same `edge` test).
   - `3.2 m` puts the body outside `visibility()`'s central band (|NDC x| > 0.45) at the chase distance, so it no longer blocks the lens. It also gives game-feel §4.9's over-the-shoulder throw a clean angle.
   - This is a 3D change; coordinate it with the battle review, which owns that issue.

---

## 6. Transitions along the path

| From → to | What the player sees |
|---|---|
| Menu → Setup | Kit forward entrance: rows slide in from x −32u (40 ms stagger), the arena card from +32u, the lineups pop outward from their trainers, the VS rule grows, the description hairlines grow (§3c) |
| Setup → Loading (FIGHT!) | The bar flashes white (160 ms) with the confirm pair. Then the matchup card: the arena backdrop fades over the teal ground, cards slide in from their sides, busts rise, VS stamps, strips pop, the status line grows (§4c) |
| Loading → fight | When ready, the shutter shuts (260 ms) with the marquee riding in; the scene switches behind black; the fight opens with the bands parting onto the aerial (§5c). No hard cut, and the first frames' hitches happen behind the shutter (L10) |
| Loading → Setup (Esc, offline, before warm-up) | Cards slide back out (160 ms easeInCubic); Setup enters with its normal entrance |
| Online host, guest still loading | Shut shutter with "Waiting for <name>" and the guest's hairline (§4d). It opens into the same intro when `ready` arrives |
| Results → Rematch, Pause → Restart | The shutter opens from shut onto the gameplay camera (420 ms); the ring starts at "3"; no marquee or plates |
| Fight → Setup (Quit, Back to setup) | The kit's Back direction (R16) |

---

## 7. Phones (`zaC()`)

The user plays on PC; these are the minimum so phones don't fork:
- **Setup** (L868-895).
  - `drawMenu` gives the compact branch the new rows and the primary bar at its pixel sizes (FIGHT! 48 px tall).
  - The lineup: fight order (`leadFirst`), the LEAD pennant (36×14), 4 px side bars in `ZA.youA` / `ZA.foeA` in place of `#7cf0a4` / `ZA.pink`, and both rows on one column grid (`step = min(pw / 7, 60)` with an empty first column on the foe row).
- **Loading.**
  - Cards each 42% of the width; busts 70% of the card height.
  - No how-to-fight card: touch players get flow R4's touch tip line.
  - The status line and Back as on desktop.
- **Intro.** Everything scales by `u`. Ring radius `70 · max(u, 0.62)`; at u = 0.45 the marquee is 84 px, which is still legible as texture.

---

## 8. Verification

Captures at 1536×864 (the harness default, saved at 1920×1080 device px), plus 1920×1080 CSS (u = 1.25) and 1280×720 (u = 0.833). Frame-step as described in the testing memory note.

**Setup**
- Every row focused in turn (7 captures).
  - Exactly one lime cursor and one accent bar per capture.
  - The selected slab's centre pixel is `#fefefe` ±8; its label pixel is `#2e2d32` ±10.
- Column tops at 120u and bottoms at 720u (±1 px) for both columns.
- Tile x positions equal across the two rows for every column (±0.5 px).
- No pixel of any tile name inside a type disc or level pill box. No text stroke anywhere on the screen.
- Lead change (keyboard and tile click): the new lead slides to column 1 in about 200 ms. Capture at 60 ms and 200 ms.
- Click the left caret on "‹ Lapras ›", "‹ Random ›" and "‹ None ›": each steps back (S9).
- Cycle through all 11 opponents: every trainer card shows the right face or the silhouette (S18). None shows Giovanni for Steven.
- Arena: Random shows one full picture at a time; Weather Rain shows the chip.

**Loading**
- Start a fight against each of the 11 opponents: every one shows two busts and the VS (L1).
- Capture at t 0.2, 0.5, 0.9 s, during warm-up, and at shutter 0.13 s.
- Freeze test: block the main thread 3 s during warm-up (DevTools: a long task, or throttle 6× CPU). The frozen frame shows a complete card, and the spinner keeps turning.
- Random arena: the reveal lands on the arena the fight then uses.
- Esc before warm-up → Setup; the next FIGHT! loads normally (flow R14).
- Online host + guest: both progress hairlines move; the host sees the shut shutter, then the intro.

**Battle start**
- Captures at el 0.2 / 0.6 / 1.0 (intro), cd 2.9 / 2.5 / 1.5 / 0.5, and GO age 0.1 / 0.4 / 0.7.
- The ring's box never intersects the foe tag's box (the tag is hidden until GO) or the capture prompt.
- No digit or GO! pixel lies within the player's Pokémon's screen box.
- Rematch and Restart: shutter open, ring from "3", no marquee.
- The HUD's alpha is 0 at cd 2.5, rises from cd 2.0, and is 1 by cd 1.6.
- `prefers-reduced-motion`: no drift, no pulse, no scale; fades only.
- Cost: DevTools Performance at 1920×1080. The `zaIntro` self-time during the marquee stays under 0.5 ms (strips are cached, so no `shadowBlur` per frame except GO!'s 0.75 s).

---

## 9. Open questions for the user

1. **Intro length.** Three docs disagree:
   - flow-audit R17: inside the existing 3 s, no added wait;
   - game-feel §4.9: +1.2 s on a fight from Loading, skippable;
   - wow-features §9: +4.4 s.

   This doc's overlay works with any of them; **I recommend +1.2 s**. The shutter hides the scene switch, the aerial sells the arena, and Rematch / Restart stay at 3 s.
2. **Asset ask (optional).** Busts and 3D models for **Steven, Wallace, Zinnia, Silver and Johto Lance**. Their data sprites today are Giovanni, Bill, Sabrina, Trace and the LGPE Lance.
   - All five are in Pokémon Masters EX, which the 3D trainers already come from (The Models Resource).
   - Rendered once with the existing bake pipeline, they would fill `ZA_BUST`, the setup trainer cards, the loading cards and the intro plates.
   - The custom trainer the user is planning should bake a bust at save time for the same three slots.
3. **Ground.** Setup on the teal list ground (as za_tm, and as R3 assigns list screens) rather than the Link Play navy of the main menu. OK?
4. **HUD during the count.** Hidden until "2", then fading in, so GO! lands on a clean frame. Or keep it visible from "3"?
