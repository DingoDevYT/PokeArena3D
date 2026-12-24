# Visual review, builder: Teams list and Team editor

Written 2026-12-23 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named. They will drift as the file changes.

**Inputs**
- **Captures.** `reports/ui-audit/04-teams.png`, `05-edit-team.png`.
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is CSS px at 1536×864.** That is `u` = 1 in the kit's design frame (`zaFrame()`, `docs/ui/visual-front.md` §2.1). Code multiplies sizes by `u` and maps positions with `F.X()` / `F.Y()`.
  - Today's numbers were computed from the draw code at `S()` = 1.08 (Teams) and the editor's own `u` = 1.2 (`clamp(min(VW/1280, VH/720), .5, 1.25)`), then checked pixel by pixel against the captures.
- **Z-A refs.** All seven in `tools/src/research/za-refs/` (640×360), cropped ×3 with PIL and measured, then ×2.4 to 1536×864. One ref pixel = ±2.4 px here.
  - `za_tm.jpg` carries both screens: the list rows, the detail card, the tab bar.
  - `za_za-clubmenu.jpg` gives the primary bar, the description line, Back and the art breakout.
  - `za_battles.jpg` gives the Lv pill and the type rhombi of the move palette.
- **Code read.**
  - za-theme.js:
    - L19-23 tokens; L64-69 `zaTypeBadge`; L71-112 key glyphs and `icon`; L128-141 `zaRR`, `rrect`, `zaGlass`; L145-153 `text`.
    - L162-167 `zaHeader`; L174-189 ground; L199-221 `hint`, `backButton`; L228-241 `hudChip`; L259-265 `portraitTile`; L306-343 `drawMenu`.
    - L534-583 `zaLineup` (how a head-cam hole is cut); L698-722 the HUD move rhombi.
    - L899-916 `zaBtn`, `zaToast`; L918-975 `TeamsScene`, `CopyScene`; L977-1183 `EditScene`, `zaEditDraw`, `zaWrap`.
  - `public/ui/ui.js`: L5 `S()`; L33-36 `savedTeams`; L127-133 `runMenu`; L305-327 the Setup state (`STORE 'setup'`, `leadFirst`); L495-548 the base `TeamsScene` and `CopyScene`.
  - `public/ui/teambuilder.js`: L14-21 `itemIcon`; L22-43 `CAT`, `ARCH_INFO`, `archWord`, `moveCd`; L106-128 `drawMovePreview`.
  - `public/ui/core.js`:
    - L115-182: the input map. `TABL` = Q / PageUp, `TABR` = E / PageDown, `DEL` = Delete, `REN` = F2, `MEGA` = F. **`BACKK` includes Backspace.**
    - L184-202 `hot`, `resolveHot`; L208-220 `frame`, which turns image smoothing back on once per frame; L242 `TYPE_COLOR`.
  - In `src/`:
    - `src/battle/stage.ts`: the editor's 3D stage.
    - `src/battle/portrait.ts` L282-326: the head-cam composite and Z-A's pastel `tint()`.
    - `src/battle/lineup.ts`; `src/engine/renderer.ts` L63-89 (the post chain); `src/r3d.ts` L29-31.
  - `public/ui/item-icons.js`: PokeSprite pixel art, 32 px cells.
- **Docs this one builds on** (same tokens and helper names, no contradictions):
  - `docs/ui/visual-front.md` §2 is **the kit**. It defines:
    - `zaFrame`, the tokens, the faces `ZADisp` / `ZABody` / `ZABodyR`, `zaBg('list')`;
    - `zaCursor`, `zaPennant`, `zaDesc`, `zaHeader`, `backButton`, the motion rules;
    - and, in §4d, `zaMenuGo`.
    - **Land the kit first.**
  - `docs/ui/visual-prebattle.md` §2-3: tokens `you*`, `foe*`, `inkT`; helpers `zaCover`, `zaBust`, `zaPrompts`, `zaRow`, `zaPrimaryBar`; the lineup tile spec.
    - Setup and Teams use **one grid**: x 96-656 | 720-1440, y 120-720.
  - `docs/ui/vibecoded-tells.md`:
    - R1 (cursor and white rows), R3 (palette), R4 (flat bars, Lv pill), R7 (case), R8 (frame-rate-independent easing), R9 (one primary action).
    - **R10.4: "Teams: the list left at about 45% width; the selected team as a head-cam lineup on the right."**
    - R11 (glyph + verb prompts), R15 (radii 4 / 8 / 14, spacing 4-48, "03 and 05 rows match in height and radius"), R16 (exits, reduced motion), R17 (copy).
  - `docs/improve/flow-audit.md` R5 (back paths, `EditScene(ti, back)`), R13 (Random team, fight with this team, New team opens the grid) and R15 (inline rename, no `window.prompt`). This doc gives them their look; their behaviour is as written there.
  - `docs/improve/bug-audit.md` B08: the stage leaks a model per species. Fix it before judging stage memory.
  - `docs/improve/wow-features.md` (the shiny toggle): §4c leaves it a slot.

**House rules kept.**
- Generated files (`ui.js`, `core.js`, `online.js`, `render.js`, `teambuilder.js`) are overridden from za-theme.js, never edited.
- 3D changes are in `src/battle/stage.ts` and `src/r3d.ts`.
- No downloads: five more Phosphor glyphs come from `node_modules` (checked present). §8 lists optional asset asks.

---

## 0. Verdict and order of work

These are the densest screens in the game, and they read as an admin panel, not a game menu.

1. **Teams is a centred column in a void.**
   - Three equal rows fill the top 39% of the screen; below them is 478 px of bare ground plus clip-art.
   - Selection is shown by neon glow + 3.5% scale.
   - The two actions are typed as text ("+ New team") and styled like data.
   - The only team carries a **disabled** DELETE button.
   - A prose tutorial pill explains the controls. **Its "Delete" glyph is a Backspace key, and Backspace means Back**: following the glyph leaves the screen.
2. **The editor is a web form in three columns that end at three heights** (671, ≈550, 746).
   - A `-10 | - | 80 | + | +10` stepper; grey caps labels; values at four different x positions (starting at 967, 1007 and 1025, and the level centred at 1334).
   - Pill soup: a gold LEAD pill, blue SPECIAL pills, and type chips with white text on pastel fills (Electric 1.50:1, Ice 1.59:1).
   - Nature shown by colour alone; stats floating over clip-art.
   - A preview box of flat sky and green grass whose square 3D corners poke past its rounded frame.
   - **A smoothing bug draws five of the six party portraits nearest-neighbour.**

Z-A already has every part, and `za_tm.jpg` alone covers most of them:
- **List rows:** icon square, a pennant over the name, an opaque white slab with a slanted end for the selection, a lime chevron, ▲▼ cues, mint ✓ marks.
- **Detail card:** white header strip with "No." + name + navy type chip, translucent body, and a footer of **Category / Power / Cooldown Time**. Those are exactly the three numbers our move rows show.
- **Tab bar** with L / R glyphs.

`za_za-clubmenu.jpg` adds the primary bar, the description line and Back. The HUD (`za_battles.jpg`) adds the Lv pill and the type rhombi. `portrait.ts` already has Z-A's pastel portrait tile.

| Phase | Work | Effort |
|---|---|---|
| P0 (today) | Bugs a player sees (B1-B6 in §2.6): portrait smoothing and crisp item sprites, the Delete glyph, preview corners and framing, type-chip contrast, the disabled DELETE, the 17-character truncation | S |
| P1 | Builder kit pieces (§2). Teams rebuild + Trainer teams tab (§3). Editor rebuild (§4a-d) | M + M |
| P2 | The 3D stage: pastel backdrop, shadow floor, framing, push-in (§4e). Motion pass (§2.5, §5) | S + S |
| P3 | Drag to reorder (party, moves). HD item icons (asset ask, §8) | M |

---

## 1. What Z-A does for list + detail data (measured at 1536×864)

| Element | Ref | Measured | Today |
|---|---|---|---|
| Selected list row | tm | Opaque `#fefefe` slab, x 84 → 696, h 118. Right end slanted (the bottom-right sits further right). A light-grey icon panel `≈#e6e9ed` fills its left ~120 px. Charcoal name `#2e2d32`, condensed semibold, cap 24 (≈34 px font) | Blue fill + 3 px cyan glow + 3.5% scale (`drawMenu` L325-327, `zaGlass` L139) |
| Pennant | tm | Mint `#1ce1b6`, 202×32, pointed right end, over the name. Two faces: "LEVEL" in wide tracked caps (cap ≈16) + "8" in the condensed face. Unselected rows: the same pennant in translucent white | Gold rounded pill "LEAD", Silkscreen face (L1067) |
| Unselected rows | tm | No full slab, only a faint band. Icon square ≈60, darker translucent. Pennant 28 tall. Name ≈28 px font, white ~85%. Pitch ≈104-113 | Navy glass `rgba(5,30,80,.55)` + 1.5 px white 28% border on every row |
| Cursor | tm | Lime `#b5d647` chevron, 26×43, **straddling the slab's left edge** (x 74-101 against the edge at 84) | None |
| Scroll cues | tm | Mint-teal ▲ above and ▼ below the selected slab, 29×14, at ~45% of its width | None |
| Status mark | tm | Mint ✓ at the right end of rows already earned (x ≈563) | None |
| Detail card | tm | x 844 → 1459, y 504 → 792 (615×288), r ≈16. **White header strip** h 56: glyph + "No. 070" (≈20 px) + name (≈28 px), charcoal. Right of it, a **navy `#1c2a44` type chip** 120×28: a 28 px square in the type colour with the white glyph, then "WATER" in white wide caps | Stats float on the ground; type chips are `hudChip` pills with white text on the type colour |
| Card body | tm | Translucent white over teal. Description in condensed regular ≈19 px, line pitch 32, 3 lines | Description drawn under the stats only when a field is focused |
| Card footer | tm | A darker band, h 98. **Three columns, label over value: "Category" / "Power" / "Cooldown Time"**. Labels ≈22 px, values ≈34 px, centred | "SPECIAL" pill + "POW 110" + "CD 8.5s" inline in each move row |
| Tabs | tm | Centred on x 768, text centre y 68. "L" cap 24 wide; "REWARDS" wide caps ≈30 px, tracking ≈0.15 em; a 74-wide mint diamond with a glyph and faint ‹ › between the tabs; inactive tab at ~25% white; underline 3 px at y 90 (mint under the active tab and both caps, faint under the inactive one) | None ("+ Copy a trainer team" is a row that opens another screen) |
| Primary bar | clubmenu | **One** flat `#1fd9ff` bar, glyph + divider + ink label (kit, prebattle `zaPrimaryBar`) | None. Actions are rows |
| Description | clubmenu | One condensed line at y ≈751, hairlines from the content edges (kit `zaDesc`) | A prose pill at y 827 |
| Lv | battles | A light pill with dark text, "Lv. 15" | Cyan text "Lv 80" |
| Move type | battles | A type-coloured **rhombus** with the white type glyph (the HUD palette, L706-714) | A round type disc in move rows |
| Portrait ground | battles, z-aclub | Pastel sky blue over rose (in code: `portrait.ts` `tint()`, `#c4ecfd` → `#f4c4dc` pulled toward the type colour) | The editor's stage: flat `#4f9fd8` sky + a `#6fa456` toon grass disc (`stage.ts` L32, L38) |

za_tm is a sparse list at TV scale. The builder keeps its proportions (pennant over name, white slab, header strip, label-over-value footer) at about 0.75× so six party rows and nine fields fit.

---

## 2. Shared builder pieces (add after the kit and prebattle §2)

### 2.1 Tokens

```js
// ---- builder additions (docs/ui/visual-builder.md §2): dense-screen slabs, za_tm chip and cues, nature colours, the portrait pastel
Object.assign(ZA, {
  slabD: 'rgba(1,40,60,0.32)',          // za_tm's footer / card body: the darker slab that every small text sits on
  chip: '#1c2a44',                      // za_tm type chip
  cue: '#3fd6c6',                       // za_tm ▲▼ cues, tab underline, ✓ marks
  sqW: '#e6e9ed',                       // the icon square inside a white slab (za_tm light grey)
  up: '#ffadb9', dn: '#a9d8ff',         // nature raised / lowered, on slabD (3.6:1 / 4.1:1)
  upW: '#c23a55', dnW: '#2a6cc0',       // the same on a white slab
  pastT: '#c4ecfd', pastB: '#f4c4dc',   // portrait.ts tint(): Z-A's portrait pastel, top / bottom
});
```

**Contrast**, measured (WCAG ratio):

| Pair | Ratio | Rule |
|---|---|---|
| White on `TYPE_COLOR` (12 of 18 types) | **1.50** (Electric) … 3.15 (Psychic) | Never put text on a type colour. Type colour holds only a glyph |
| White on the `#1c2a44` chip | 14.3 | Type labels go here |
| White on the list ground `#1590ad` | 3.73 | Only text ≥ 22 px on the bare ground or the 10% row slab |
| White on `slabD` over the ground (≈`#0e6c86`) | ≈6.0 | Everything ≤ 17 px sits on `slabD` or white |
| `ZA.inkL` on `#fefefe` | 13.5 | |
| `ZA.inkT` on `#fefefe` | 5.7 | Values and the ✓ on white slabs |
| Mint `#1ce1b6` on white | 1.67 | Mint is a fill, never text on white |
| Today's stat tints `#ff9db4` / `#86d4ff` on the ground | 1.91 / 2.29 | Replaced by `up` / `dn` on `slabD`, plus ▲▼ glyphs |

### 2.2 Type and numbers on dense screens

The kit's faces and its no-stroke rule apply. Sizes below are ×`u`.

| Size | Face | Used for |
|---|---|---|
| 30 | `ZADisp`, tracking 0.12 em | header (kit), tab labels (28) |
| 28 | `ZABody` | card header names |
| 26 | `ZABody` | list row names, party names |
| 24 | `ZABody` | field labels and values (= Setup's `zaRow`), move names, Power and Cooldown values |
| 22 | `ZABody` | stat values, member names, prompts (kit) |
| 19 | `ZABody` | stat labels, the number in a pennant |
| 17 | `ZABodyR` | move descriptions in the card |
| 15 | `ZABodyR` | sub-lines (move style, "In use") |
| 14 | `ZABody` | column heads, the Lv pill |
| 12-13 | `ZADisp`, tracking 0.07 em | "LV" in pennants, LEAD |
| 11 | `ZADisp`, tracking 0.05 em | type-chip labels, footer tags |

Rules:
- **Numbers are right-aligned** in a fixed column. Barlow's figures are proportional, so right-aligning keeps the ones digit still.
- **Labels and values are separate columns.** Never one string like "POW 110": the label moves with the number's width.
- **Never shrink type to fit.** Ellipsize at the column edge with `…` (`zaFit`, §2.3). Today's move names and field values shrink (L1138, L1167), so equal fields render at different sizes.
- **Case:** proper case for labels ("Sp. Atk", "Ability", "Add Pokémon"); caps only in tabs, pennants, tags and section heads (R7).
- **Small text** (≤ 17 px) sits only on `slabD` or on white (§2.1).
- **Radii:** tag and chip 4, row 8, card and tile 14 (R15). Pennants have square corners and a point.

### 2.3 Helpers

```js
const zaDt = o => { const now = performance.now(), d = Math.min(0.1, (now - (o._t || now)) / 1000); o._t = now; return d; };   // frame time per state: call once per draw
const zaMix = (a, b, t) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
// ellipsize s to maxW in the current ctx.font
function zaFit(s, maxW) { s = String(s); if (ctx.measureText(s).width <= maxW) return s; let t = s; while (t.length > 1 && ctx.measureText(t + '\u2026').width > maxW) t = t.slice(0, -1); return t + '\u2026'; }

// R1's selected-row shape (za_tm): grows 8u to the left, slanted right end (+12u top, +24u bottom). zaRow (prebattle §3d) calls it too
function zaSlabPath(x, y, w, h, u) { const L = x - 8 * u, r = 8 * u; ctx.beginPath(); ctx.moveTo(L + r, y); ctx.lineTo(x + w + 12 * u, y); ctx.lineTo(x + w + 24 * u, y + h); ctx.lineTo(L + r, y + h); ctx.arcTo(L, y + h, L, y + h - r, r); ctx.lineTo(L, y + r); ctx.arcTo(L, y, L + r, y, r); ctx.closePath(); }

// za_tm's "LEVEL 8" pennant: "LV" in the wide face + the number in the body face. Returns its width.
function zaLvPen(x, y, h, lv, fill, col, u) {
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = ZA.fD(h * 0.54); ctx.letterSpacing = h * 0.07 + 'px'; const aw = ctx.measureText('LV').width;
  ctx.font = ZA.fB(h * 0.8); ctx.letterSpacing = '0px'; const bw = ctx.measureText(lv).width, w = 10 * u + aw + 7 * u + bw + h * 0.36 + 8 * u;
  zaPennant(x, y, w, h, fill); ctx.fillStyle = col;
  ctx.font = ZA.fD(h * 0.54); ctx.letterSpacing = h * 0.07 + 'px'; ctx.fillText('LV', x + 10 * u, y + h / 2 + u);
  ctx.font = ZA.fB(h * 0.8); ctx.letterSpacing = '0px'; ctx.fillText(lv, x + 10 * u + aw + 7 * u, y + h / 2 + u);
  ctx.restore(); return w;
}

// za_tm's "WATER" chip: navy chip, a type-coloured square holding the white glyph, wide caps label. Returns its width.
function zaTypeChip(type, x, y, h, u) {
  const k = zaTypeKey(type); if (!k) return 0;
  const lab = k.toUpperCase(); ctx.save(); ctx.font = ZA.fD(h * 0.42); ctx.letterSpacing = h * 0.05 + 'px';
  const w = h + 8 * u + ctx.measureText(lab).width + 10 * u;
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.chip; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y, h, h, [4 * u, 0, 0, 4 * u]); ctx.fillStyle = TYPE_COLOR[k[0].toUpperCase() + k.slice(1)]; ctx.fill();
  ZI.draw(ctx, 'type-' + k, x + h / 2, y + h / 2, h * 0.66);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(lab, x + h + 8 * u, y + h / 2 + u);
  ctx.restore(); return w;
}

// the HUD's move rhombus (L706-714), flat: type colour, a thin rim, the white type glyph. hd = half diagonal
function zaRhombus(type, x, y, hd, rim, u) {
  const k = zaTypeKey(type) || 'normal';
  zaDiamond(x, y, hd); ctx.fillStyle = TYPE_COLOR[k[0].toUpperCase() + k.slice(1)]; ctx.fill();
  if (rim) { ctx.lineWidth = 1.5 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = rim; ctx.stroke(); }
  if (hd >= 8 * u) ZI.draw(ctx, 'type-' + k, x, y, hd * 1.1);   // the 6u coverage rhombi on member cards are colour only
}

// category as a glyph disc (mainline's burst / rings / swirl), so the move row needs no 89 px pill
const ZA_CAT = { Physical: ['ph-star-four', '#e2603a'], Special: ['ph-target', '#4f7ce8'], Status: ['ph-yin-yang', '#8c8ca0'] };
function zaCatDisc(cat, x, y, r) { const [g, c] = ZA_CAT[cat] || ZA_CAT.Status; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = c; ctx.fill(); ZI.draw(ctx, g, x, y, r * 1.3); }

// a held item in a small square; the sprite is pixel art, so itemIcon (below) draws it at an integer device scale
function zaItemSq(item, cx, cy, s, fill, u) { zaRR(cx - s / 2, cy - s / 2, s, s, 4 * u); ctx.fillStyle = fill; ctx.fill(); if (item) itemIcon(item, cx, cy, s * 0.86); }

// portrait.ts tint() in 2D: the stand-in while a 3D model loads, so the 3D backdrop arrives without a flash
function zaPastel(x, y, w, h, type, r) {
  const tc = TYPE_COLOR[type] || '#a8a878', g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, zaMix(ZA.pastT, tc, 0.16)); g.addColorStop(1, zaMix(ZA.pastB, tc, 0.3));
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = g; ctx.fill();
}

// za_tm's ▲▼ cues just outside the selected slab: there are more items that way
function zaCues(cx, yTop, yBot, up, dn, u, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ZA.cue; const w = 8 * u, h = 7 * u;
  if (up) { ctx.beginPath(); ctx.moveTo(cx - w, yTop); ctx.lineTo(cx + w, yTop); ctx.lineTo(cx, yTop - h); ctx.closePath(); ctx.fill(); }
  if (dn) { ctx.beginPath(); ctx.moveTo(cx - w, yBot); ctx.lineTo(cx + w, yBot); ctx.lineTo(cx, yBot + h); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
```

**`itemIcon` override.** This is bug B1 (§2.6). teambuilder.js L18 sets `ctx.imageSmoothingEnabled = false` and never restores it. It also draws the 32 px sprite at 32 CSS px, which is 40 device px at DPR 1.25, so the pixels are uneven.

```js
itemIcon = function (name, x, y, h = 24) {
  const I = window.ITEM_ICONS, id = toId(name), c = I && (I.cells[id] ?? (DEX.items[id]?.megaStone ? I.cells[Object.keys(I.cells).find(k => DEX.items[k]?.megaStone)] : undefined)), im = c !== undefined && img(I.file);
  if (!im) return 0;
  const k = Math.max(1, Math.round(h * DPR / I.size)), w = I.size * k / DPR, sm = ctx.imageSmoothingEnabled;   // whole device pixels per sprite pixel
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, (c % I.cols) * I.size, Math.floor(c / I.cols) * I.size, I.size, I.size, Math.round((x - w / 2) * DPR) / DPR, Math.round((y - w / 2) * DPR) / DPR, w, w);
  ctx.imageSmoothingEnabled = sm; return w;
};
```

**Kit and prebattle extensions** (small, additive):
- **`zaHeader(title, x0, icon)`**: a third argument overrides the `ZA_HEAD` lookup. The editor passes `'users-three'`, because a team called "Red (copy)" matches nothing and falls back to `list-bullets`.
- **`zaRow`** (prebattle §3d):
  - The first line becomes `if (on) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = '#fefefe'; ctx.fill(); }`.
  - Add an `it.open` branch, a picker row: `ph-caret-right` at `rx − 9u` and the value right-aligned at `rx − 28u` (the same right edge as a cycle row's value). No left caret.
  - Return `geo.vx`, the left edge of the value (or of the left caret on cycle rows), so callers can hang an item square or a note off it.
  - Accept `it.dim` (value at 55%).
- **`zaPrompts`** (prebattle §2.2): the third element of a pair is an optional click handler. This makes prompts clickable on PC, which matters once rows lose their per-row buttons. Hover underlines the verb.

  ```js
  // inside the loop, replacing its body
  const [gl, verb, fn] = pairs[i], gh = 28 * u, gws = gl.map(g => iconW(g, gh)), gw = gws.reduce((a, b) => a + b, 0) + (gl.length - 1) * 4 * u, xr = x;
  x -= ctx.measureText(verb).width; const hov = fn && overRect(x - 8 * u - gw, y - 20 * u, xr - x + 8 * u + gw, 40 * u);
  ctx.fillStyle = hov ? '#fff' : 'rgba(255,255,255,0.85)'; ctx.fillText(verb, x, y + u); if (hov) ctx.fillRect(x, y + 13 * u, xr - x, 2 * u);
  x -= 8 * u + gw; let gx = x; gl.forEach((g, k) => { icon(g, gx, y, gh, 'left'); gx += gws[k] + 4 * u; });
  if (fn) hot(x - 4 * u, y - 20 * u, xr - x + 8 * u, 40 * u, { click: fn });
  ctx.font = ZA.fB(22 * u); x -= 28 * u;
  ```

- **`zaDesc(s, …)`** (kit): accept `[text, note]`. The note is drawn after the text in `ZA.gold`, at the same size; the builder uses it for "Not active in PokeArena yet.". Text wider than `x1 − x0 − 2 × (17u + 80u)` drops to 22u, then 20u, then ellipsizes.
- **`zaMenuGo`** (visual-front §4d): set `ZA.dir = dir` just before it calls `fn()`. Entrances read it to play the short Back version (§2.5).
- **`ZK.key_delete`** (L77): `['key', 'DEL', null, 1.6]`. Today it draws a ⌫ glyph, and ⌫ is Back (bug B2).
- **Icons.** Add `star-four target yin-yang warning-circle dots-six-vertical` (plus prebattle's `shuffle`) to the `phosphor` list in `tools/src/icons-src/build-icons.mjs` L6 and to `ZI.preload` (L58).

### 2.4 States: one selection language for every list in the builder

| State | Slab | Icon square | Pennant | Name | Cursor |
|---|---|---|---|---|---|
| idle | `rgba(255,255,255,0.10)`, r 8, **no border** | `ZA.slabD` | `rgba(255,255,255,0.16)`, white text | white | none |
| hover (mouse) | `rgba(255,255,255,0.18)`, 120 ms | as idle | as idle | white | none |
| **lit**: selected, focus in the other column | `ZA.litA → ZA.litB` vertical at 0.92, r 8, no slant | `rgba(255,255,255,0.22)` | `rgba(255,255,255,0.28)` | white | none |
| **active**: selected and focused | `#fefefe`, `zaSlabPath` | `ZA.sqW` | `ZA.mint`, white text | `ZA.inkL` | lime chevron, tip at x + 10u, 40u, bob 3u · `ZA.breathe(T, 1.2)` (kit) |
| armed (delete pending) | `zaSlabPath` in `ZA.foe` `#dc5f6f` | `rgba(255,255,255,0.22)` | hidden | white question | stays |
| ghost action (New team, Add Pokémon, Add move) | `rgba(255,255,255,0.06)` | `rgba(255,255,255,0.08)` holding a glyph | none | 75% white | as active when selected |
| empty slot | `rgba(255,255,255,0.04)`, no hot rect | none | none | none | never |

The rules:
- **One lime cursor per screen**, in the focused column.
- **At most one white slab** (the active row) and one lit slab (the selection in the other column).
- **No glows, no scale, no borders on rows.** `rg "shadowBlur" ` over `TeamsScene.draw`, `CopyScene.draw` and `zaEditDraw` returns nothing.

### 2.5 Motion rules for the builder

The kit's rules apply (visual-front §2.5):
- timestamps, not per-frame lerps; followers use `1 − exp(−dt/τ)`;
- entrances easeOutCubic, pops easeOutBack, exits easeInCubic, idle loops sine;
- `ZA.calm` turns every slide and scale into a 120 ms fade.

| Event | Element | Motion |
|---|---|---|
| Enter (forward) | left column rows | x −32u → 0 + alpha, 240 ms, 40 ms stagger |
| | right column (Teams card) / fields (editor) | x +32u → 0, 280 ms, delay 60 ms; field rows staggered 30 ms |
| | editor card | y +16u → 0 + alpha, 280 ms, delay 60 ms |
| | member cards | scale 0.92 → 1, easeOutBack(1.3), 180 ms, 30 ms stagger |
| | primary bar | y +12u → 0, 240 ms, delay 200 ms |
| | description | `zaDesc` grow, 300 ms, delay 300 ms |
| Enter (Back, `ZA.dir > 0`) | everything | x −24u → 0, 180 ms, no stagger |
| Selection move | slabs | Per-row "on" followers, τ 35 ms (≈100 ms crossfade). Text switches colour at on = 0.5 |
| | cursor | Pops at the new row: size 40u × (0.6 + 0.4 · `ZA.eBack((now − t0)/140)`) |
| | ▲▼ cues | Fade in 120 ms at the new slab |
| Value cycle (ability, nature, level) | value | Old: x −12u·d, alpha → 0, 90 ms. New: from +12u·d, 120 ms easeOutCubic. State lives in `st._vs[field] = { v, prev, t, d }` |
| | pressed caret | Nudges 4u outward and back, 120 ms |
| Stats change (level, nature, species) | bars | Width follower, τ 90 ms |
| | values | Count from old to new, 160 ms easeOutCubic |
| | label tint | Fades in over 200 ms when a stat becomes raised or lowered |
| Reorder (party Q/E, moves Q/E) | the two rows | Each starts at its old y and follows with τ 70 ms, so they visibly pass. On `partySwap(i, d)`: `st._py[j] = −d·102u`, `st._py[i] = d·102u`, decayed each frame by `exp(−dt/0.07)`. Moves the same with 64u |
| Remove / delete | row | h → 0 + alpha → 0, 180 ms easeInCubic. The rows below start +pitch low and follow up (τ 70 ms) |
| Arm delete | row | White → coral crossfade 120 ms, plus 2 cycles of ±3u x-shake over 160 ms |
| Primary bar | bar | White flash 0.9 → 0 over 160 ms (`zaPrimaryBar` `o.flash`); the action fires at +110 ms |
| Exit | whole screen | `zaMenuGo`: alpha 1 → 0 and x ∓32u, 160 ms easeInCubic after 40 ms. Forward slides left, Back right |
| 3D (stage, head-cams) | | **They cannot fade with `globalAlpha`.** While the screen's entrance alpha < 0.6, or during an exit, draw the 2D stand-in (`zaPastel` + HOME art) instead of calling `R3D`. Pass the animated rect to `R3D` so the 3D moves with its card |

### 2.6 P0 bugs a player sees (land before the redesign)

| # | Bug | Fix |
|---|---|---|
| B1 | **Party portraits 2-6 and the Species field portrait draw nearest-neighbour.** `itemIcon` (teambuilder.js L18) leaves `imageSmoothingEnabled = false` for the rest of the frame, and the HOME art is downscaled ≈2.5×. Item sprites are also scaled ×1.25 with uneven pixel widths | The `itemIcon` override (§2.3) |
| B2 | **The Teams hint shows ⌫ for "Delete"**, but Backspace is `BACKK` (core.js L155): pressing what the glyph shows leaves the screen | `ZK.key_delete` label `'DEL'` |
| B3 | The preview's hole is a rectangle (398-790 × 87-313). The frame is a rounded rect, r 14, at 396-792 × 85-315. Each hole corner lies 17 px from its arc centre, so 3D pixels show outside the frame in ~3 px triangles at all four corners. The model also touches the top edge (Lapras's head ≈2 px below it) | Clip before the call: `ctx.save(); zaRR(mx, bodyY, mw, pvh, 14); ctx.clip(); R3D.showcase(…); ctx.restore();`. `clearRect` honours the clip, including the one in `Stage.frame()`. Framing ×1.3: §4e. The rebuild removes the rounded hole altogether (§4c) |
| B4 | Type chips are white text on the type colour: Electric 1.50:1, Ice 1.59, Ground 1.77, Steel 1.97 (the capture shows "ICE") | `zaTypeChip` (14.3:1) |
| B5 | A **disabled DELETE** is drawn on the only team (35% alpha) while the hint still teaches deleting | Draw no trash control when `teams.length < 2` |
| B6 | Team names cut at 17 characters with "." (`TeamsScene.items` L922), though the row has ≈400 px free. Names can be 24 characters | Pass the full name; ellipsize by width with `zaFit` |

---

## 3. Teams (and the Trainer teams tab)

### 3a. What reads as generic

- **A centred column in a void.** Three equal rows, 831 px wide, in the middle of the screen. Nothing below them for 478 px but the hatch and four clip-art glyphs (sword, gift, medal, trophy). This is the "centred card list plus decoration" web template (vibecoded-tells R10). Z-A screens are list + detail, art-led.
- **Selection by neon.** A cyan glow ring with a 16 px blur plus a 3.5% scale (`drawMenu` L325-327). Z-A inverts the row to white and points a lime chevron at it.
- **Actions dressed as data.** "+ New team" and "+ Copy a trainer team" are typed with a "+" character. They use the same fill and height as the team row, and their labels are 8% *larger* than the team's name. Nothing marks the screen's one real action.
- **"You can't" UI.** A disabled DELETE on the only team, explained by a hint that teaches deleting.
- **A tutorial sentence in a pill.** "Click a team to edit it trash button or ⌫ key removes it (press twice)": run-on, lower-case, 611 px wide, and with the wrong glyph (B2).
- **Data-poor rows.** The only information per team is six loose sprites: no levels, no lead, no sign of which team Battle setup will use.
- **One rounded voice** (M PLUS Rounded 800) for header, rows and buttons, with a dark outline stroke on the header and Back.

Already authored, and kept:
- the HOME portraits;
- the two-press delete;
- the header glyph idea;
- Back bottom-right.

### 3b. Polish defects (today, `04-teams.png`)

| # | Defect | Measured | Where |
|---|---|---|---|
| T1 | **Dead space** | Rows end at y 332.6. Nothing until the hint pill at 810.3: 478 px × the full width. 70% of the content area is bare | `TeamsScene.draw` L941-943 |
| T2 | Header off the content edge | Ring 61-106, text from x 121. The rows start at x 352 (231 px further in) | `zaHeader` L162 |
| T3 | **Selection breaks the column** | Scaled 1.035 about its centre, the row spans 337.9-1198.1 (14.5 px past both edges). Its label jumps left 13.6 px (378.3 → 364.7). The DELETE button and the portraits are not scaled, so the row grows around them | `drawMenu` L325-327 |
| T4 | Name smaller than the action labels | Team row 20.5 px (it has `value: ''`). "+ New team" 22.2 px (`fs * 1.08` when `value === undefined`) | `TeamsScene.items` L922, `drawMenu` L329 |
| T5 | Truncation | 17 characters + "." with ≈400 px free (B6) | L922 |
| T6 | Disabled delete | DELETE drawn at 35% on the only team (B5) | L949 |
| T7 | Wrong key glyph | ⌫ for Delete; ⌫ is Back (B2) | `hint` L204, `ZK` L77 |
| T8 | Hint and Back off one line | Pill centre y 827.3, Back 823.0. The pill is a fixed 34 px tall against Back's 43.2 | `hint` L206, `backButton` L216 |
| T9 | Loose portraits | 43.2 px, 2 px gaps, no tiles. Visual sizes vary (Pikachu reads small, Charizard wide). They sit 10 px from DELETE | L951-952 |
| T10 | Clip-art behind content | The sword's strokes (≈1160-1456 × 37-320) run behind the rows' right ends and the glow. Gift and medal at the bottom; the trophy behind the hint pill | `zaBuildBg` L182 |
| T11 | Four radii | Rows 17.5 (`rh·0.3`), DELETE 13.1, pill 17, header ring | L327, L900, L206 |
| T12 | Mixed stroke rule | The header and "Back" have a 5 px dark stroke; the row labels have none | `text` calls L166, L219 |
| T13 | No in-use or level info | Battle setup's team (`STORE 'setup'.team`) is not marked; no levels anywhere | n/a |
| T14 | **Delete shifts Battle setup's team** | `del` splices the array, but `STORE 'setup'.team` is an index. Deleting a team above the setup team silently swaps Battle setup to the next team. A ✓ mark (§3c) would expose this | `TeamsScene.del` L937 |

### 3c. Redesign: za_tm list + a selected-team card, on the teal list ground

Teams is a list + detail screen, so it takes `zaBg('list')`. It uses **Setup's grid**: list x 96-656, card x 720-1440, both from y 120 to y 720. The header is za_tm's tab bar, because the screen has two sources of teams: yours, and trainers' teams to copy.

```
x→ 0       96                                        656  720                                                      1440 1536
 64                 [Q] MY TEAMS ━━━━━━━━  ‹◆›  TRAINER TEAMS [E]            (za_tm tabs, centred on 768; underline y 88)
120  ┌▶█[lead]◣LV 80–88▷ ✓ In use                       ┐   ┌ Red (copy)                        6 Pokémon · Lv 80–88 ┐ 120
     │  [sq ]  Red (copy)        [▫][▫][▫][▫][▫][▫]  🗑 │   ├────────────────────────────────────────────────────────┤ 168
192  └─────────────── ▼ ──────────────────────────────────┘   │ ◣LEAD▷──────┐ ┌────────────┐ ┌────────────┐            │
208  ┌ [ + ]  New team                                    ┐   │ │ head-cam   │ │ head-cam   │ │ head-cam   │  184-304   │
280  └────────────────────────────────────────────────────┘   │ │ 196×120    │ │            │ │            │            │
296  ┌ [ ⇄ ]  Random team       ◣LV 70▷  (flow R13)       ┐   │ │Lapras  Lv80│ │Snorlax Lv82│ │Venusaur    │  y+146     │
368  └────────────────────────────────────────────────────┘   │ │●● ◆◆◆◆  [i]│ │            │ │            │  y+178     │
384  ┌ (empty slot, 4%)                                   ┐   │ └────────────┘ └────────────┘ └────────────┘  384      │
472  ┌ (empty slot)                                       ┐   │ ┌────────────┐ ┌────────────┐ ┌────────────┐  400-600 │
560  ┌ (empty slot)                                       ┐   │ │ Charizard  │ │ Blastoise  │ │ Pikachu    │            │
648  ┌ (empty slot)                                       ┐   │ └────────────┘ └────────────┘ └────────────┘            │
720  └────────────────────────────────────────────────────┘   └────────────────────────────────────────────────────────┘ 616
                                                              ┌ [F] │            BATTLE WITH THIS TEAM                  ┐ 640
                                                              └─────────────────────────────────────────────────────────┘ 720
754  ───────────────────── 6 Pokémon, levels 80 to 88. Battle setup is using this team. ─────────────────────
830                                               [⏎] Edit   [F] Battle   [DEL] Delete        [Esc] Back ━━━━━━
```

**Tab bar** (`zaTabs`, §3d):
- Laid out centred on x 768, text centre y 64.
- Order: the Q cap (26u; LB on a pad), gap 24u, the label, gap 30u, a mint diamond (half-diagonal 30u, `ZA.mint`) holding the active tab's glyph (`ph-users-three` / `ph-user`, 24u white), gap 30u, the other label, gap 24u, the E cap (RB).
- Faint ‹ › carets (`ph-caret-left/right`, 14u, `ZA.cue` at 45%) hug the diamond.
- Labels: `ZADisp` 28u, tracking 4.2u.
  - Active: white with the kit header's soft glow (`rgba(140,230,255,0.55)`, blur 14u).
  - Inactive: 30% white; 60% on hover.
- Underlines at y 88:
  - active: 3u `ZA.cue`, from label left − 24u to label right + 16u, and a cap-wide one under both keycaps;
  - inactive: 1.5u at 18% white across its label.
- Click a label or press Q / E to switch.

**List** (7 visible slots, h 72, pitch 88, at y 120 + k·88, k = 0…6; the last ends at 720):

| Piece | Geometry (u) | Look |
|---|---|---|
| Team row | x 96, w 560, h 72 | §2.4 states. **Icon square** 56×56 at (x+12, y+8), r 4, with the team's lead HOME portrait at 52. **Pennant** `zaLvPen(x+84, y+10, 22, '80–88', …)`: one number when all levels match; `\u2013` between two. **In-use mark** for `STORE 'setup'.team`: after the pennant + 12u, `ph-check` 16u in `ZA.cue` and "In use" in `ZABodyR` 15u at 85% white. On the white slab the glyph is `ZA.inkT` and the word `ZA.inkL` at 70%. **Name** `ZABody` 26u at (x+84, y+51), `zaFit` to the strip's left − 16u. **Party strip**: six HOME portraits at 34u, step 38u (224 wide), right edge x+w−16, centre y+36. On the selected or hovered row it eases to x+w−52 (τ 70 ms) to make room for the trash |
| Trash | centre (x+w−28, y+36), hit 36×48 | Only on the selected or hovered row, and only when there are 2+ teams (B5). `ph-trash` 20u: `ZA.inkL` 60% on white, white 70% on translucent, `ZA.foe` on hover |
| Armed | same row | `zaSlabPath` in `ZA.foe`. The pennant and strip are replaced by "Delete \u201CRed (copy)\u201D?" (`ZABody` 24u, white, at x+84, centred) and, right-aligned to x+w−16, the prompt pair `[DEL] Delete` (pad `[X]`). It disarms when the selection moves (as today) |
| New team | ghost row | Square at 8% with `ph-plus` 26u white. "New team" `ZABody` 26u, vertically centred, no pennant |
| Random team | ghost row, only once flow R13 lands | `ph-shuffle` 24u. "Random team". Pennant `LV <the setup opponent's average>` |
| Empty slots | after the action rows, up to 7 | `rgba(255,255,255,0.04)`, r 8, no hot rect. The column always reaches y 720 |
| Cues | x+180 | `zaCues(F.X(276), slabTop − 2u, slabBot + 2u, sel > 0, sel < n − 1, u)`, in the 16u gaps |
| Rail | x 80, 120-720, only when n > 7 | Track 3u `rgba(255,255,255,0.18)`, thumb `rgba(255,255,255,0.85)`, r 1.5u. Replaces CopyScene's "n more" text. Not cyan: the accent belongs to the primary bar |

**Card** (x 720 → 1440, y 120 → 616) for the selected row:

| Piece | Geometry (u) | Look |
|---|---|---|
| Header strip | 120-168, top corners r 14 | `#fefefe`. Team name `ZABody` 28u `ZA.inkL` at x 744, `zaFit` to 980. Right-aligned to 1416: "6 Pokémon · Lv 80–88" in `ZABody` 17u, `ZA.inkL` at 65%. Click the strip → edit (`EditScene(i)`) |
| Body | 168-616, bottom corners r 14 | `ZA.slabD` |
| Member cards | 2 × 3, x = 744 + c·232 (w 208), y = 184 + r·216 (h 200) | A slab `rgba(255,255,255,0.08)`, r 14. **Head-cam** `R3D.headcam(id, type, x+6, y+6, 196, 120, 10)`; then clear its hole as `zaLineup` does (L542). Stand-in while loading: `zaPastel` + the HOME art at 112u (prebattle S19). **Name** `ZABody` 22u white at (x+14, y+146), `zaFit` to x+w−76. **Lv pill** (`za_battles.jpg`): `rgba(230,246,255,0.92)`, r 4, h 20, "Lv 80" in `ZABody` 14u `ZA.ink`, right edge x+w−12, centre y+146. **Line 2** (y+178): type discs `zaTypeBadge(t, x+24 + j·24, …, 20u, false)`; the four move types as `zaRhombus(type, x+84 + j·18, y+178, 6u, null, u)`, the team's coverage at a glance; the held item `zaItemSq(item, x+w−26, y+178, 28u, ZA.slabD, u)` |
| LEAD ribbon | on the real lead | `zaPennant(x−4, y+14, 52, 20, ZA.mint)`, "LEAD" `ZADisp` 12u. **Text `ZA.ink`**: white on mint is 1.67:1 (§2.1); prebattle's lineup ribbon should take the same ink. **The lead is `STORE 'setup'.lead` when this is Battle setup's team, else slot 0.** Today the editor and this card would claim slot 0 even when Setup leads with another |
| Empty member slot | team < 6 | `rgba(255,255,255,0.05)` card, `ph-plus` 28u at 35%. Click → `EditScene(i, null, team.mons.length)`: the editor opens on its "Add Pokémon" slot |
| Click a member | | `EditScene(i, null, k)`: the editor opens with this Pokémon selected (§4d step 1) |

**Primary bar** (x 720-1440, y 640-720, the y and height of Setup's FIGHT!): `zaPrimaryBar`. One per screen (R9); its label depends on the selected row:
- **Team row:** "BATTLE WITH THIS TEAM", glyph `key_f` (pad `xbox_y`). Flow R13: sets `STORE 'setup'` `{ team: i, lead: 0 }` and opens Setup on FIGHT!. Enter stays "edit", the list's own confirm.
- **New team:** "START A NEW TEAM" (⏎).
- **Random team:** "ROLL A RANDOM TEAM" (⏎).
- At 30u the longest label is ≈546 px, which fits the 720 bar beside its glyph block.

**Description** (`zaDesc` at y 754, hairlines from 96 to 1440):
- Team row: "6 Pokémon, levels 80 to 88." When it is Setup's team, add " Battle setup is using this team.".
- New team: "Start an empty team and pick its first Pokémon from the Pokédex."
- Random team: "Six random Pokémon at your opponent's level, ready to edit."

**Prompts** (`zaPrompts`, right edge `F.X(1488) − 170u`, y 830, clickable):
- Team row: `[⏎] Edit · [F] Battle · [DEL] Delete` (pad `[A] Edit · [Y] Battle · [X] Delete`). Delete is omitted with one team.
- Action rows: `[⏎] Create`.

**Direct manipulation.**
- Wheel over the list moves the selection.
- Hovering a row selects it, as today.
- Click the trash: the first click arms, the second deletes.

**Trainer teams tab** (CopyScene, same grid):
- **Rows** are the 11 trainers.
  - Icon square: the trainer's 2D avatar (`avatarTile(cpuAvatar(tr.id), …)` clipped to the square). Pennant: `LV 70–77`.
  - Name in `ZABody` 26u, then the title in `ZABodyR` 16u at 65% white ("Pokémon Trainer"). Party strip as above.
  - Seven visible, so the list scrolls with cues and the rail.
- **Card header strip:** the title (17u, 60%) and the name (28u).
  - The trainer's **bust breaks out** of the strip's right end, Link Play style: `zaBust(zaBustSrc(cpuAvatar(tr.id), tr.sprite, tr.id), F.X(1360), F.Y(168), 136u, 'l')`, clipped at y ≥ `F.Y(24)` and x ≤ `F.X(1440)`. Its head rises ≈88u above the card (Link Play ≈95).
  - Head-cams as above, unmirrored.
- **Primary bar:** "COPY TO MY TEAMS" (⏎). Today's Enter behaviour.
- **Description:** "Adds a copy of Red's team to My teams. The original stays as it is."
- **After copying:** return to My teams with the copy selected. Its row pulses: mint fill 0.35 → 0 over 600 ms.

**Motion** (on top of §2.5):

| t / event | Element | Motion |
|---|---|---|
| 0 → | tab bar | Alpha 200 ms; the active underline grows outward from the label centre, 240 ms easeOutCubic |
| 0.04 → | rows | §2.5 (−32u, 40 ms stagger) |
| 0.06 → | card | x +32u → 0, 280 ms. Header text +8u. Member cards pop with a 30 ms stagger |
| 0.20 → | primary bar | y +12u → 0, 240 ms |
| select | card content | The header strip's text slides 8u in the direction of travel (120 ms). Member cards crossfade: 60 ms out, 140 ms in, 25 ms stagger. A new head-cam may pop in later as its model loads; that is fine |
| tab switch | screen | `zaMenuGo(st, …, ±1)`. The content leaves toward the new tab's side. The new scene's underline slides from the old tab (easeInOutCubic 220 ms); the diamond turns 90° (220 ms) |
| delete | row | §2.5 collapse; the card crossfades to the next selection |

### 3d. Code changes

1. **Items** (replaces L919-926):

   ```js
   TeamsScene.items = function () {
     const st = this.st, teams = savedTeams(), go = fn => () => zaMenuGo(st, fn, -1);
     return [
       ...teams.map((t, i) => ({ label: t.name, team: i, act: go(() => setScene(EditScene(i))) })),
       { label: 'New team', glyph: 'ph-plus', bar: 'START A NEW TEAM', desc: 'Start an empty team and pick its first Pok\u00E9mon from the Pok\u00E9dex.',
         act: go(() => { const t = savedTeams(); t.push({ name: `Team ${t.length + 1}`, mons: [blankSet()] }); saveTeams(t); setScene(EditScene(t.length - 1)); }) },   // flow R13 (3): open the grid instead
       // flow R13 (1): { label: 'Random team', glyph: 'ph-shuffle', bar: 'ROLL A RANDOM TEAM', … }
     ];
   };
   ```

   "+ Copy a trainer team" leaves the list: the tab replaces it.

2. **Update** (replaces L927-932):

   ```js
   TeamsScene.update = function (dt) {
     const st = this.st; if (st.leave) return;   // the exit is playing (zaMenuGo); draw finishes it
     const items = this.items(), teams = savedTeams(); if (st.del !== st.sel) st.del = -1;
     runMenu(st, items, dt);
     if (INPUT.hit('TABL') || INPUT.hit('TABR')) return zaMenuGo(st, () => setScene(CopyScene), -1);
     if ((INPUT.hit('Y') || INPUT.hit('MEGA')) && st.sel < teams.length) zaBattleWith(st, st.sel);   // MEGA is the F key (core.js L150)
     if ((INPUT.hit('X') || INPUT.hit('DEL')) && st.sel < teams.length) this.del(st.sel);
     if (backHit()) zaMenuGo(st, () => setScene(MenuScene), 1);   // flow R5: this.back || MenuScene
   };
   function zaBattleWith(st, i) {   // flow R13 (2)
     zaMenuGo(st, () => { const sv = STORE.get('setup', null) || {}; Object.assign(sv, { team: i, lead: 0 }); STORE.set('setup', sv); Object.assign(SetupScene.st, { team: i, lead: 0 }); setScene(SetupScene); }, -1);
   }
   ```

3. **Delete** (replaces L933-938). Same two-press logic, plus T14 and the collapse:

   ```js
   TeamsScene.del = function (i) {
     const st = this.st, teams = savedTeams();
     if (teams.length < 2) { zaToast('You need at least one team.'); st.del = -1; return; }
     if (st.del !== i) { st.del = i; st._arm = performance.now(); uiBlip(300, 0.05); return; }
     teams.splice(i, 1); saveTeams(teams); st.del = -1; st.sel = Math.max(0, i - 1); uiBlip(200, 0.1);
     const sv = STORE.get('setup', null);   // Battle setup stores an index: keep it on the same team (T14)
     if (sv) { if (sv.team > i) sv.team--; else if (sv.team === i) { sv.team = 0; sv.lead = 0; } STORE.set('setup', sv); Object.assign(SetupScene.st, { team: sv.team, lead: sv.lead }); }
     const u = zaFrame().u; for (let k = i; k < teams.length + 2; k++) st._py[k] = 88 * u;   // the rows below start one pitch low and follow up
   };
   ```

4. **Draw** (replaces L939-956). Today's body becomes `_zaTeamsC` and keeps the phone layout. The desktop outline:

   ```js
   const _zaTeamsC = TeamsScene.draw;
   TeamsScene.draw = function () {
     if (zaC()) return _zaTeamsC.call(this);
     const F = zaFrame(), u = F.u, st = this.st, now = performance.now(), dt = zaDt(st);
     if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st._py = {}; st._on = {}; st._cur = null; }
     const T = (now - st._born) / 1000, back = ZA.dir > 0, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - (back ? 0 : d)) / (back ? 0.18 : dur));
     let L = 0; if (st.leave) { L = ZA.eIn((now - st.leave.t0 - 40) / 160); if (L >= 1) { ZA.dir = st.leave.dir; return st.leave.fn(); } }
     zaBg('list'); ctx.save(); ctx.globalAlpha = 1 - L; if (st.leave) ctx.translate(st.leave.dir * 32 * u * L, 0);
     zaTabs(F, ['My teams', 'Trainer teams'], 0, ['ph-users-three', 'ph-user'], E(0, 0.24), k => k === 1 && zaMenuGo(st, () => setScene(CopyScene), -1));
     const teams = savedTeams(), items = this.items(), n = items.length, sv = STORE.get('setup', null), inUse = sv ? sv.team | 0 : 0;
     let off = st.off | 0; if (st.sel < off) off = st.sel; if (st.sel > off + 6) off = st.sel - 6; st.off = off = clamp(off, 0, Math.max(0, n - 7));
     // rows: for k = 0..6, i = off + k; y = F.Y(120 + k * 88) + (st._py[i] = (st._py[i] || 0) * Math.exp(-dt / 0.07)); a = E(0.04 + k * 0.04, 0.24); x = F.X(96) - (1 - a) * 32 * u
     //   st._on[i] follows (i === st.sel) with τ 35 ms → idle slab, then the white (or coral, if st.del === i) zaSlabPath at alpha st._on[i]
     //   team rows: icon square + lead portrait, zaLvPen, in-use mark (i === inUse), name (zaFit), party strip, trash (teams.length > 1 && (selected || hover))
     //   action rows: glyph square + label; empty slots: 4% slab, no hot()
     //   hot(x, y, 560u, 72u, { hover: () => st.sel = i, click: () => { st.sel = i; items[i].act(); }, wheel: d => st.sel = clamp(st.sel + d, 0, n - 1) })
     //   trash: hot(…, { click: () => { st.sel = i; this.del(i); } }) registered after the row so it wins in resolveHot's reverse scan
     // cursor: zaCursor(F.X(106), rowMid, 'right', 40u × pop, a) + bob; cues: zaCues(F.X(276), slabTop − 2u, slabBot + 2u, st.sel > 0, st.sel < n − 1, u)
     // rail: if n > 7 (F.X(80), F.Y(120), 600u)
     // card: zaTeamCard(F, items[st.sel], teams, sv, E(0.06, 0.28), L > 0)   (L > 0: 2D stand-ins instead of head-cams, §2.5)
     // bar:  zaPrimaryBar(F.X(720), F.Y(640) + (1 - E(0.2, 0.24)) * 12 * u, 720 * u, 80 * u, it.bar || 'BATTLE WITH THIS TEAM', { glyph: it.team != null ? (INPUT.usingPad ? 'xbox_y' : 'key_f') : null, flash })
     //       + hot(bar rect, { click: it.team != null ? () => zaBattleWith(st, it.team) : it.act })
     // desc: zaDesc(desc, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.3)); ZA.descNow = ''
     // prompts: zaPrompts([...], F.X(1488) - 170 * u, F.Y(830), u)   (§3c), each with its click handler
     ctx.restore();
     zaToastDraw(); backButton(() => zaMenuGo(st, () => setScene(MenuScene), 1));
   };
   ```

5. **`zaTabs(F, labels, active, glyphs, a, onPick)`** (new, also used by CopyScene):
   - Measure both labels in `ZA.fD(28u)` with `letterSpacing` 4.2u.
   - Total = `kw + 24u + w0 + 30u + 60u + 30u + w1 + 24u + kw`; start at `F.X(768) − total / 2`.
   - Draw the caps with `icon(key, x, F.Y(64), 26u, 'left')`, then reset `ctx.font` (icon leaves its own font).
   - Draw the labels, the diamond (`zaDiamond(cx, F.Y(64), 30u)` in `ZA.mint`, glyph 24u), the faint carets, and the underlines at `F.Y(88)`.
   - `hot()` each label: `{ click: () => onPick(k) }`.
   - All under `ctx.globalAlpha *= a`.
6. **`zaTeamCard(F, it, teams, sv, a, flat)`** (new): the header strip, the `slabD` body and six `zaMemberCard` calls, per §3c.
   - For a ghost row (New / Random) the strip reads the row's label, and the body shows six empty slots at 5%.
   - **`zaMemberCard(m, x, y, w, h, u, lead, flat)`**: `flat` forces the 2D stand-in. Otherwise, call `R3D.headcam` and, when it returns true, cut the hole (`ctx.save(); zaRR(…10u); ctx.clip(); ctx.clearRect(…); ctx.restore()`).
7. **CopyScene** (L957-975):
   - `CopyScene.update` gains the tab keys and `zaMenuGo` on Back, and copies via `zaCopyTeam`:

     ```js
     CopyScene.update = function (dt) {
       const st = this.st; if (st.leave) return;
       if (INPUT.hit('TABL') || INPUT.hit('TABR') || backHit()) return zaMenuGo(st, () => setScene(TeamsScene), 1);
       runMenu(st, TRAINERS.map(() => ({})), dt);
       if (okHit()) zaCopyTeam(st, st.sel);
     };
     function zaCopyTeam(st, i) {
       const tr = TRAINERS[i], t = savedTeams(); t.push({ name: tr.name + ' (copy)', mons: JSON.parse(JSON.stringify(tr.team)) }); saveTeams(t);
       TeamsScene.st.sel = t.length - 1; ZA.added = { i: t.length - 1, t: performance.now() };   // the Teams row pulses mint for 600 ms
       zaMenuGo(st, () => setScene(TeamsScene), 1);
     }
     ```

   - `CopyScene.draw`: the same skeleton as Teams with `active = 1`. Rows from `TRAINERS`, the card from `tr.team`, the bust breakout, the bar "COPY TO MY TEAMS". Today's body becomes the phone branch.
8. **`ZK.key_delete`** (L77) → `['key', 'DEL', null, 1.6]` (B2).
9. **`zaToast` / `zaToastDraw`** (L910-916) become the **message line** (also used by the editor):
   - For 2.2 s it replaces the description at y 754: a `ZA.foe` slab, r 4u, h 40u, centred.
   - Inside: `ph-warning-circle` 20u, then the message in `ZABody` 22u white.
   - Fade in 100 ms; fade out from 1.8 s.
   - While it shows, the scene's `zaDesc` call is skipped. Copy ends with a full stop.

---

## 4. Team editor

### 4a. What reads as generic

- **A settings form.**
  - Grey tracked caps labels ("SPECIES", "ABILITY") with values beside them, every row the same dark glass box with a light border.
  - A four-button stepper `-10 | - | 80 | + | +10`, with hyphens as minus signs.
  - This is the admin-panel pattern, not a game screen.
- **Selection by neon,** in two columns at once (party and fields, L1056, L1128).
- **Pill soup:**
  - a gold LEAD pill in another face (Silkscreen);
  - a blue "SPECIAL" pill on every move;
  - type chips with white text on the type colour;
  - a gold section label "MOVES". Gold is not a Z-A list colour; Z-A keeps gold for splash.
- **Metadata confetti.** Four unlabeled colour dashes under each party name (the move types).
- **A default-scene preview.** A 2 px white frame around a flat blue sky and a green toon disc. It reads like a three.js starter scene, not a Pokémon summary.
- **Showdown-style stats.** "HP / ATK / DEF / SPA / SPD / SPE" in caps; left-aligned numbers; generic rounded progress bars; nature shown by tint alone; no container.
- **Instructions in the layout.** "use the arrows to reorder" in a lower-case sentence, plus a three-instruction prose pill at the bottom.
- **A one-off header.** A cyan bar, stroked caps and a glass RENAME button: a different header from every other screen.

Already authored, and kept:
- the three-column structure (party | Pokémon | fields);
- the live 3D model and the live move preview, both standout features;
- the binding glyphs on the move rows (LMB, RMB, Q, E);
- the archetype words ("Laser", "Tracking strike");
- the ability / item "does nothing yet" honesty.

### 4b. Polish defects (today, `05-edit-team.png`)

| # | Defect | Measured | Where |
|---|---|---|---|
| E1 | **Three column bottoms** | Party ends at 671, stats ≈553, fields 746, while the body runs to 775.2. Under the stats lies **222 px × 396 px of dead space**, with the trophy clip-art in it | `zaEditDraw` L1040-1041, L1052, L1097, L1112 |
| E2 | **Header unlike every other screen** | Text x 41, centre y 40.5, 34 px, 5.7 px stroke (`zaHeader` elsewhere: x 121, y 54, 30.2 px). A 4×68 cyan bar runs from y 5.5 (5 px from the top edge) to 73.5 | L1044-1048 |
| E3 | RENAME moves with the name | Its x = 41 + name width + 14 (268 for "RED (COPY)"); its weight equals a primary button's | L1050 |
| E4 | **Portraits 2-6 nearest-neighbour** | B1 | `itemIcon` (teambuilder.js L18) |
| E5 | **Item icon jumps and collides** | The party item moves 40 px left on hover or select (centre 336 → 296). On the selected row its box (280-312 × 105-137) overlaps the ▼ button (297-331 × 133-167) by 15×5 px; the drawn pixels touch | L1065, L1069-1072 |
| E6 | Uneven item pixels | 32 px sprite → 32 CSS = 40 device px, nearest-neighbour: every 4th pixel doubled | L1065, L1156 |
| E7 | Action cluster changes shape | Row 1: trash + ▼; rows 2-5: trash + ▲ + ▼; row 6: trash + ▲ | L1069-1072 |
| E8 | LEAD | A gold pill (r 6) in Silkscreen at a fixed x 198 on the level line. It always marks slot 0, **even when Battle setup leads with another Pokémon** (`STORE 'setup'.lead`) | L1067 |
| E9 | **Ragged value column** | Values start at 967 (ability, nature), 1007 (item, after the 32 px sprite), 1025 (species, after a 54 px portrait). The level value floats at 1334 inside the stepper. A left caret exists on only two rows (x 948) | L1151-1171 |
| E10 | Preview | B3 (corners, top touch). The horizon (the toon disc's edge) is aliased. The sky `#4f9fd8` is a different blue from the ground | L1080-1088, `stage.ts` L32-38, L115-117 |
| E11 | Type chips | B4: "ICE" is 1.59:1 | L1090, `hudChip` L228 |
| E12 | **Stats** | Values left-aligned at 465.6, so right edges are ragged ("2009" ≈506, "148" ≈496). HP is the arena-scaled value (2009) beside 125-181 with no cue. Bars show base / 200 while the numbers are level + nature stats, unexplained; most bars sit under 70%. Nature shown only by tint (`#ff9db4`, `#86d4ff`, 1.9:1 / 2.3:1 on the ground); the minus blue is near white. 9.6 px pill bars, no section head, no slab | L1100-1104 |
| E13 | Nature note | "+SPA -ATK" all in pale pink `#ffd6de`, while the stat list uses pink for plus and blue for minus | L1169 |
| E14 | **Move row columns** | "POW 110" / "POW 90" are single right-aligned strings, so the label "POW" starts at ≈1225 vs ≈1235. Names shrink to fit (`fsz × min(1, avail/w)`, avail 167 px), so long names render smaller. "SPECIAL" pills are 89×26, r 13 | L1138-1145 |
| E15 | Mixed glyph column | Navy discs (mouse) and white keycaps (Q, E) share the slot column | L1130-1132 |
| E16 | Dead buttons | ▲ on move 1 and ▼ on move 4 drawn at 35%, on every row, always | L1147-1148 |
| E17 | Prose hints | "use the arrows to reorder" (14 px, lower case, at 1507 right). A 656 px prose pill. Back 4.3 px off the pill's line | L1124, L1176-1177 |
| E18 | Clip-art behind data | The gift glyph (≈1051-1345 × 475-769) shows through the 0.55 move rows; the medal sits behind party rows 5-6, the sword behind the top fields | `zaBuildBg` L182 |
| E19 | Radii | Rows 14, buttons 8, pills 11-13, LEAD 6, preview 14: five values | throughout |
| E20 | Copy | "ADD POKEMON", "A team needs at least one Pokemon" (no é, no full stop), "(none)" for no item, "(empty)" | L1057, L992, L1153, L1133 |

### 4c. Redesign: za_tm's list | detail card | option rows, on the teal list ground

The columns follow the party → Pokémon → details order the player reads in. All three start at y 120 and **end at y 720**.

```
x→ 0  64 96                 424 456                                856 888                                          1440 1536
 55   ⚇  RED (COPY) ✎                                              (kit header: glyph in the margin, title on x 96)
120   ◣LEAD▷──────────────┐ ┌ No. 131  Lapras      [≋ WATER][❄ ICE] ┐ ▶█ Species                          Lapras  › ┐ 120
     ▶█[sq ]◣LV 80▷ ●●   🗑│ ├──────────────────────────────────────┤  │ Level                             ‹ 80 ›    │ 184
      │      Lapras    ▲ ▼ │ │                                      │  │ Ability                 ‹ Water Absorb ›    │ 248
210   └────────────────────┘ │      Lapras, live 3D, on Z-A's       │  │ Item                  [i] Leftovers  ›      │ 312
222   ┌ [sq ]◣LV 82▷ ●  [i]┐ │      pastel portrait backdrop        │  │ Nature  ▲Sp. Atk ▼Attack  ‹ Modest ›        │ 376-432
      │      Snorlax       │ │      (sky blue over rose)            │    MOVES                      Power  Cooldown    452
312   └────────────────────┘ │                                      │  │(LMB) ◆ Hydro Pump      ◉   110    8.5 s  ▲▼ │ 472
324   ┌ … Venusaur         ┐ ├──────────────────────────────────────┤  │(RMB) ◆ Ice Beam        ◉    90    5.5 s     │ 536
426   ┌ … Charizard        ┐ │ Stats          Base            Lv 80 │  │ [Q]  ◆ Thunderbolt     ◉    90    4.3 s     │ 600
528   ┌ … Blastoise        ┐ │ HP          ███████████░░░░    2009  │  │ [E]  ◆ Psychic         ◉    90    3.3 s     │ 664-720
630   ┌ … Pikachu          ┐ │ Attack ▼    ███████░░░░░░░      148  │  └─────────────────────────────────────────────┘
720   └────────────────────┘ └──────────────────────────────────────┘ (… Defense, Sp. Atk ▲, Sp. Def, Speed)
754   ─────────────────────────── The Pokémon marked Lead goes out first. ───────────────────────────
830                                [⏎] Edit  [Q][E] Reorder  [DEL] Remove  [F2] Rename        [Esc] Back ━━━━━━
```

**Grid.**
- Party x 96-424 (328), gutter 32, card x 456-856 (400), gutter 32, fields x 888-1440 (552).
- The gutters are 32 so the white slab's slanted end (+24u) stays 8u clear of the next column, and the fields' lime cursor (from x 872) stays 16u clear of the card.

**Header** (kit `zaHeader(team.name, undefined, 'users-three')`):
- Glyph centre (64, 55); title in `ZADisp` 30u caps at x 96.
- A `ph-pencil-simple` 20u at 60% white sits at the title's end + 16u. On hover: pencil 100%, plus a 2u underline at 40% under the title.
- Click the title or pencil → `scene.rename()`. Until flow R15 lands that is today's `window.prompt`; R15 types inline here, with a caret and a "12/24" counter pennant (`zaPennant`, mint) after the title.
- **A slot for the shiny toggle** (wow-features) at the header's right: right-aligned to 1440 at y 55.

**Party column** (6 slots, h 90, pitch 102, y = 120 + i·102 → the last ends at 720):

| Piece | Geometry (u, from the row's x 96, y) | Look |
|---|---|---|
| Row | w 328, h 90 | §2.4 states. **Active** when `st.col === 0`; **lit** when the focus is in the fields |
| Icon square | (x+16, y+12) 66×66, r 4 | HOME portrait at 60, smoothing on (B1 fixed) |
| LEAD ribbon | `zaPennant(x+10, y+6, 52, 20, ZA.mint)` | "LEAD" `ZADisp` 12u `ZA.ink`. On Battle setup's lead (E8, §3c) |
| Pennant | `zaLvPen(x+96, y+16, 24, '80', …)` | §2.4 fills |
| Type discs | after the pennant + 14u, y+28 | `zaTypeBadge(t, …, 20u, false)`, step 24u. **They replace the four colour dashes** (E4 confetti) |
| Name | `ZABody` 26u at (x+96, y+64) | `zaFit` to x+w−56 (x+w−88 on the active row) |
| Item | `zaItemSq(item, x+w−31, y+45, 30u, …)` | `ZA.slabD` idle, `rgba(255,255,255,0.2)` lit. **Hidden on the active row**: the Item field shows it, and its place takes the actions. Fixes E5 |
| Actions (active row only) | trash centre (x+w−28, y+28); ▲ (x+w−60, y+64); ▼ (x+w−28, y+64); hit 32×36 each | Glyphs only, 20u, `ZA.inkL` at 70%. Hover: a disc r 16u `rgba(46,45,50,0.10)` + glyph 100%; trash hover in `ZA.foe`. **Always the same three**: ▲ on slot 0 and ▼ on the last at 20%, no hot rect (E7) |
| Add Pokémon | ghost row | Square at 8% with `ph-plus` 26u; "Add Pokémon" `ZABody` 24u at 75%, centre y+45 |

**Card** (x 456-856):

| Piece | Geometry (u) | Look |
|---|---|---|
| Header strip | 120-168, top r 14 | `#fefefe`. **Pokémon focus:** "No. 131" (`ZABody` 17u, `ZA.inkL` at 60%) at x 476, then the name (`ZABody` 28u `ZA.inkL`) after +10u. **Move focus:** the slot glyph (`icon(PC/PAD_ICONS[k], 476, 144, 24u, 'left')`), then the move name. Type chips (`zaTypeChip`, h 26, gap 6u) right-aligned to 836 at y 131: the Pokémon's types, or the move's type |
| Stage | 168-470 (400×302) | **No frame.** The strip above and the body below edge it; a plain rect, so B3's corner leak cannot happen. Pokémon focus: `R3D.showcase(sp.id, F.X(456), F.Y(168), 400u, 302u, sp.types[0])` (§4e). Move focus: `zaMovePreview(set, id, …)` with the same rect (a wrapper that drops `drawMovePreview`'s black frame, §4d). While a model streams: `zaPastel` + the HOME art at 220u, centred |
| Body | 470-720, bottom r 14 | `ZA.slabD`. **Stats** (Pokémon focus) or **move card** (move focus), below |
| Empty slot selected | | The strip reads "Add a Pokémon". The stage is `zaPastel(…, 'Normal')` with `ph-plus` 64u at 40% ink and "Choose from the Pokédex" (`ZABody` 20u, ink 60%). Fields at 4%, no text |

**Stats block** (in the body; columns label | bar | value):
- **Head row** (y 492): "Stats" at x 476, "Base" at x 580 (over the bars), "Lv 80" right-aligned to 836. All `ZABody` 14u at 65%. The heads explain what the bars and numbers measure (E12).
- **Rows** at y = 522 + j·32 (j = 0..5): HP, Attack, Defense, Sp. Atk, Sp. Def, Speed.
  - Label `ZABody` 19u at x 476. White; `ZA.up` when raised, `ZA.dn` when lowered.
  - On a raised or lowered row, `ph-caret-up` / `ph-caret-down` 14u in the same colour, at the label's end + 12u.
  - Bar: x 580-772 (192), h 8, **r 2** (flat, R4). Track `rgba(1,40,60,0.45)`. Fill `min(1, base / 180)`, colour white at 92%, `ZA.up` or `ZA.dn`. 180 instead of 200, so typical stats fill 40-75% instead of 35-65%.
  - Value: `ZABody` 22u, **right-aligned to 836**, in the label's colour. HP shows the arena value (2009), the number the HUD uses; the "Lv 80" head carries it.

**Move card** (in the body, move focus):
- Style pennant `zaPennant(476, 482, w, 22, ZA.mint)`, holding `archWord(mv)` in `ZADisp` 12u caps, `ZA.ink` ("LASER").
- The move's `shortDesc` in `ZABodyR` 17u at 88% white, wrapped to 360u, at most 3 lines at y 520 / 545 / 570, ellipsized.
- **Footer band** (`za_tm.jpg`): y 612-720, `rgba(1,40,60,0.28)` over the body, bottom r 14. Three columns centred at x 523 / 656 / 789.
  - Labels "Category", "Power", "Cooldown" in `ZABody` 15u at 70%, y 640.
  - Values at y 682:
    - Category: a tag 84×24, r 4, in the `CAT` colour, "SPECIAL" in `ZADisp` 11u white.
    - Power: `ZABody` 28u, "110"; "—" for status moves.
    - Cooldown: `ZABody` 28u, "8.5 s".

**Field rows** (x 888, w 552, h 56; y = 120 + i·64 → 120, 184, 248, 312, 376). Built with prebattle's `zaRow`, the **same component, height and radius as Setup** (R15):

| Field | `zaRow` item | Notes |
|---|---|---|
| Species | `{ label: 'Species', value: sp.name, open: true }` | `›` into the grid. No portrait in the row: the party row and the stage show it (E9) |
| Level | `{ label: 'Level', value: '80', cycle }` | `‹ 80 ›`. **The four-button stepper goes.** Carets and the wheel step ±1; Shift-click or Shift-wheel ±10; Q / E (LB / RB) ±10, as today. The prompt bar shows `[Q][E] −10 / +10` while Level is focused |
| Ability | `{ label: 'Ability', value, cycle, dim: !ABILITY_WORKS(…) }` | `‹ Water Absorb ›`. Dim = 55% value; the description adds the gold note |
| Item | `{ label: 'Item', value: set.item \|\| 'None', open: true, dim }` | `zaItemSq(item, geo.vx − 25u, mid, 30u, …)` left of the value. `ZA.sqW` on the active slab |
| Nature | `{ label: 'Nature', value, cycle }` | The note right-aligned to `geo.vx − 14u`: `ph-caret-up` 12u + "Sp. Atk", 12u gap, `ph-caret-down` + "Attack", in `ZABody` 16u, `ZA.up` / `ZA.dn` (`upW` / `dnW` on white). "Neutral" in 60% when plus = minus. Fixes E13 |

All values are **right-aligned at x 1392**, in one column, carets at 1411 (E9).

**Moves** (section head 432-472; rows h 56 at y = 472 + j·64):
- **Head:** "MOVES" in `ZADisp` 13u, tracking 1.5u, 75% white, at x 896, centre y 452. Column heads in `ZABody` 14u at 60%: "Power" right-aligned at 1292, "Cooldown" at 1372. No sentence; the prompt bar teaches reordering.
- **Row**, offsets from x 888:
  - Slot glyph `icon(PC_ICONS[k] / PAD_ICONS[k], x+20, cy, 30u, 'left')`.
  - Rhombus `zaRhombus(mv.type, x+76, cy, 16u, rim)`: the **HUD palette's own shape**, so the row previews the button the player will see. The rim is 1.5u white at 85% on translucent rows, `rgba(46,45,50,0.25)` on white.
  - Name `ZABody` 24u at (x+104, cy−8), `zaFit` to x+290.
  - Style `ZABodyR` 15u at (x+104, cy+14), 65% white (`#5d5c62` on white).
  - Category `zaCatDisc(mv.category, x+318, cy, 11u)`.
  - Power `ZABody` 24u, right-aligned at x+404.
  - Cooldown `ZABody` 24u, right-aligned at x+484: `${moveCd(mv).toFixed(1)} s`.
- **Reorder:** on the focused or hovered row only, `ph-caret-up` / `ph-caret-down` 18u at (x+510, cy) / (x+536, cy), hit 26×44. At 20% when blocked (E16). The slot glyphs keep their own shapes, but share one 30u box and centre line (E15).
- **Add move** (`k === moves.length`):
  - slot glyph at 40%;
  - the rhombus as an outline only (1.5u, 35% white) holding `ph-plus` 14u;
  - "Add move" in `ZABody` 22u at 70%.
- **Unused slots** beyond that: slot glyph 25% + an outline rhombus at 20%, no text. They keep their hot rect (it opens the picker for the next free slot, as today).

**Description line** (`zaDesc` at y 754): help for the focused thing, never instructions about keys (those are prompts).

| Focus | Text |
|---|---|
| Party | "The Pokémon marked Lead goes out first." |
| Species | "Change this Pokémon. Its level, nature and item stay." |
| Level | "Level 1 to 100. Higher levels raise every stat." |
| Ability, Item | The `shortDesc`. When it does not work yet, the note " Not active in PokeArena yet." in `ZA.gold` |
| Nature | "Raises Sp. Atk, lowers Attack." or "No stat changes." |
| Move | `ARCH_INFO[archetype(mv)][1]`, how the style plays. The move's own text is in the card |

**Prompts** (clickable, right edge `F.X(1488) − 170u`, y 830):
- **Party:** `[⏎] Edit · [Q][E] Reorder · [DEL] Remove · [F2] Rename`. On a pad: `[A] [LB][RB] [X] [Y]`.
- **Level:** `[Q][E] −10 / +10`.
- **Move:** `[Q][E] Reorder`.
- **Species, Item:** `[⏎] Choose`.
- **Ability, Nature:** `[⏎] Next`.

These are today's key bindings (`EditScene.update` L1006-1033), made visible. On keyboard, F2, Delete and Q / E are undiscoverable today.

**Messages** (`zaToast`): the coral message line replaces the description for 2.2 s (§3d step 9). "A team needs at least one Pokémon."

**Motion** (on top of §2.5):

| Event | Motion |
|---|---|
| Enter | Header x −16u → 0, 200 ms. Party rows −32u with a 40 ms stagger. Card y +16u, 280 ms, delay 60 ms; the stage shows the 2D stand-in until the card's alpha passes 0.6. Fields +32u with a 30 ms stagger, delay 80 ms. Description at 300 ms |
| Party selection | The strip's name and number slide 10u from the direction of travel (120 ms). Type chips pop (scale 0.8 → 1, easeOutBack, 160 ms, 40 ms stagger). Stats follow (§2.5). The 3D model pushes in (§4e) |
| Focus moves column (⏎ / → / ←) | The party row goes white → lit (120 ms); the cursor pops at the field row |
| Move focus on / off | Strip text slides 10u; body crossfades stats ↔ move card (140 ms). The stage switches renderer at once; there is no 3D crossfade |
| Cycle | §2.5 value swap. A nature change flashes the affected stat rows' labels |
| Reorder party / moves | §2.5 slide-past, τ 70 ms. The LEAD ribbon re-pins with a 160 ms pop when the lead changes |
| Remove | §2.5 collapse |
| Back | `scene.save()`, then `zaMenuGo(st, …, 1)`: the screen slides right 32u |

### 4d. Code changes

1. **`EditScene`** (L981-1037). Edit in place: it is za-theme.js code.
   - Signature `EditScene = function (ti, back, slot = 0)`. Flow R5 adds `back`; `slot` lets a Teams member card open the editor on that Pokémon.
   - `const st = { slot: clamp(slot, 0, team.mons.length), f: 0, col: 0, off: 0, follow: false, ti };` — `ti` drives the LEAD lookup.
   - **`partySwap`**: after the swap, `const u = zaFrame().u; st._py = { ...st._py, [j]: -d * 102 * u, [i]: d * 102 * u };`.
   - **`moveSwap`**: `st._my[j] = -d * 64 * u; st._my[k] = d * 64 * u`.
   - **`update`:**
     - Add `if (st.leave) return;` at the top.
     - Replace both `setScene(TeamsScene)` calls with `zaMenuGo(st, () => setScene(TeamsScene), 1)`. Flow R5 adds the `back` argument.
     - `removeMon`'s toast: 'A team needs at least one Pok\u00E9mon.'
2. **`zaEditDraw`** (L1038-1178). Rename today's function `zaEditDrawC`; it stays the phone layout. The new desktop function, in draw order:

   ```js
   function zaEditDraw(scene, st, team) {
     if (zaC()) return zaEditDrawC(scene, st, team);
     const F = zaFrame(), u = F.u, now = performance.now(), dt = zaDt(st), pad = INPUT.usingPad, touch = zaTouch();
     if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st._py = {}; st._my = {}; st._on = {}; st._vs = {}; st._an = {}; st._cur = null; }
     const T = (now - st._born) / 1000, back = ZA.dir > 0, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - (back ? 0 : d)) / (back ? 0.18 : dur));
     let L = 0; if (st.leave) { L = ZA.eIn((now - st.leave.t0 - 40) / 160); if (L >= 1) { ZA.dir = st.leave.dir; return st.leave.fn(); } }
     const set = scene.set(), sp = set && DEX.species[toId(set.species)], f = ZA_FIELDS[st.f], mk = st.col === 1 && f.startsWith('move') ? +f[4] : -1, mv = mk >= 0 && set.moves[mk];
     const sv = STORE.get('setup', null), leadI = sv && sv.team === st.ti ? clamp(sv.lead | 0, 0, team.mons.length - 1) : 0;
     zaBg('list');
     // (1) 3D first: Stage.frame() clears its rect on this canvas, so everything 2D is drawn after it and outside the rect
     const ca = E(0.06, 0.28), sx = F.X(456), sy = F.Y(168) + (1 - ca) * 16 * u, sw = 400 * u, sh = 302 * u, live = window.R3D && !st.leave && ca > 0.6;
     if (set) {
       if (mv && live) zaMovePreview(set, mv, sx, sy, sw, sh);
       else if (!(live && !mv && R3D.showcase(sp.id, sx, sy, sw, sh, sp.types[0]))) {   // the 2D stand-in fades with the card; the 3D cannot
         ctx.save(); ctx.globalAlpha = ca * (1 - L); zaPastel(sx, sy, sw, sh, sp.types[0], 0); const im = portrait(sp.id), s2 = 220 * u; if (im) ctx.drawImage(im, sx + (sw - s2) / 2, sy + (sh - s2) / 2, s2, s2); ctx.restore();
       }
     }
     ctx.save(); ctx.globalAlpha = 1 - L; if (st.leave) ctx.translate(st.leave.dir * 32 * u * L, 0);
     // (2) header: zaHeader(team.name, undefined, 'users-three') + pencil + hot(title rect, { click: scene.rename })
     // (3) party: for i < nSlots: y = F.Y(120 + i * 102) + (st._py[i] = (st._py[i] || 0) * Math.exp(-dt / 0.07)); state = i === st.slot ? (st.col === 0 ? 'active' : 'lit') : hover ? 'hover' : 'idle'
     //     hot(row, { click: () => { st.slot = i; st.col = 0; if (!team.mons[i]) scene.addMon(); } }); the action glyphs' hot() after it (they win)
     // (4) card: strip (roundRect [14u,14u,0,0] #fefefe; text; zaTypeChip ×n right-aligned) at sy - 48u; body (roundRect [0,0,14u,14u] ZA.slabD) at sy + sh
     //     mv ? zaMoveCard(F, set, mk, mv, …) : zaStatBlock(F, sp, set, st, dt, …)
     // (5) fields: zaRow ×5 at F.X(888), F.Y(120 + i * 64), 552u × 56u; on = st.col === 1 && st.f === i; item square / nature note off geo.vx
     //     hot(row, { hover: () => { if (!touch) focus(i); }, click: () => { focus(i); it.open ? scene.open(fn) : it.cycle(1); }, wheel: d => it.cycle && (focus(i), it.cycle(-d * big(fn))) })
     //     geo.l / geo.r carets: hot(…, { click: () => { focus(i); it.cycle(∓big(fn)); uiBlip(700, 0.03); } })   big = fn => fn === 'level' && (KEYS.ShiftLeft || KEYS.ShiftRight) ? 10 : 1
     //     moves head + 4 move rows (offsets in §4c), y += (st._my[j] = (st._my[j] || 0) * Math.exp(-dt / 0.07))
     // (6) cursor: one zaCursor, at the active party row (x 106) or the focused field row (x 898); pop on change, bob
     ctx.restore();
     // (7) message line or zaDesc (§4c table); zaPrompts (§4c); backButton(() => { scene.save(); zaMenuGo(st, () => setScene(TeamsScene), 1); })
   }
   ```

3. **`zaStatBlock(F, sp, set, st, dt, a)`** (new). Head row, then six rows per §4c:

   ```js
   const ZA_STATS = [['hp', 'HP'], ['atk', 'Attack'], ['def', 'Defense'], ['spa', 'Sp. Atk'], ['spd', 'Sp. Def'], ['spe', 'Speed']];
   // inside, per row j: lv = set.level || 50; stats = calcStats(sp, lv, toId(set.nature)); nm = DEX.natures[toId(set.nature)]
   //   up = nm && nm.plus === k && nm.minus !== k; dn = nm && nm.minus === k && nm.plus !== k; col = up ? ZA.up : dn ? ZA.dn : '#fff'
   //   val = k === 'hp' ? Math.round(stats.hp * hpScale(lv)) : stats[k]; fr = Math.min(1, sp.baseStats[k] / 180)
   //   st._an[k] = st._an[k] == null ? fr : st._an[k] + (fr - st._an[k]) * (1 - Math.exp(-dt / 0.09))
   //   label (ZA.fB(19u), left, x 476); caret glyph if up/dn; track + fill (zaRR r 2u, x 580, w 192u, h 8u); value (ZA.fB(22u), right, x 836)
   ```

4. **`zaMoveCard(F, set, k, mv, a)`** (new): the pennant, the wrapped `shortDesc` (`zaWrap` in `ZA.fBR(17u)`, 3 lines max) and the footer (§4c).
5. **`zaWrap`** (L1179-1183): take a font argument (default `ZA.fBR`), ellipsize the last line, and return the number of lines drawn.
6. **`zaMovePreview`** (new). `drawMovePreview` frames itself in black (teambuilder.js L108); the card frames it now:

   ```js
   function zaMovePreview(set, id, x, y, w, h) { const rr = rrect; rrect = () => {}; try { drawMovePreview(set, id, x, y, w, h); } finally { rrect = rr; } }
   ```

7. **`hudChip`** stays for the HUD. The editor stops calling it (L1090) and uses `zaTypeChip`.
8. **Delete** `zaBtn` calls L1050, L1070-1072, L1147-1148 and L1159-1163, the gold LEAD (L1067), the move dashes (L1064), the MOVES sentence (L1124) and the `hint(...)` call (L1176). They are replaced by the pieces above.

### 4e. The 3D stage (`src/battle/stage.ts`, `src/r3d.ts`)

Today the stage has `scene.background = new Color(0x4f9fd8)` (L32) and a `MeshToonNodeMaterial` grass disc, `0x6fa456` (L38). It is framed at `fit × 1.15`, looking at `H × 0.48` (L115-117), so a tall model's head touches the top.

The change gives the showcase **the pastel portrait backdrop Z-A uses for every Pokémon tile**, the same one `portrait.ts` `tint()` already renders for the HUD and Setup head-cams. A shadow-only floor replaces the grass. The move preview keeps a solid floor on a dark teal so its effects read.

```ts
import { CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshToonNodeMaterial, PerspectiveCamera, Scene, ShadowNodeMaterial, Vector3, Vector4 } from 'three/webgpu';
import { mix, screenUV, uniform } from 'three/tsl';
…
  // backdrop: a vertical gradient across the overlay rect (screenUV spans the window, so the rect comes in as 0..1 fractions)
  private bgTop = uniform(new Color('#c4ecfd'));
  private bgBot = uniform(new Color('#f4c4dc'));
  private bgRect = uniform(new Vector4(0, 0, 1, 1));
  private tintKey = '';
  private floorShadow = new ShadowNodeMaterial({ opacity: 0.26 });
  private floorToon!: MeshToonNodeMaterial;
  private appear = 1;

  constructor(R: Renderer) {
    this.scene.backgroundNode = mix(this.bgTop, this.bgBot, screenUV.y.sub(this.bgRect.y).div(this.bgRect.w).clamp(0, 1));
    …
    this.floorToon = new MeshToonNodeMaterial({ color: 0x2c6f8f, gradientMap: toonRamp() });   // the move preview's stage floor: dark teal, not grass
    this.floor = new Mesh(new CircleGeometry(9, 48), this.floorShadow);
    …
  }
  private frame(x: number, y: number, w: number, h: number) {
    …   // as today, plus:
    this.bgRect.value.set(x / innerWidth, y / innerHeight, w / innerWidth, h / innerHeight);
  }
  /** portrait.ts tint(): Z-A's sky blue over rose, pulled toward the type colour; the move preview gets a dark stage */
  private tint(type: string, preview: boolean) {
    const key = preview ? '#preview' : type; if (key === this.tintKey) return; this.tintKey = key;
    if (preview) { this.bgTop.value.set('#1f6f99'); this.bgBot.value.set('#0c2d4e'); this.floor.material = this.floorToon; return; }
    const tc = new Color(TYPE_COLOR[type] ?? '#a8a878');
    this.bgTop.value.set('#c4ecfd').lerp(tc, 0.16); this.bgBot.value.set('#f4c4dc').lerp(tc, 0.3); this.floor.material = this.floorShadow;
  }
```

- **`preview(…)`**: call `this.tint('', true)` first.
- **`showcase(id, x, y, w, h, type = 'Normal')`**:
  - Call `this.tint(type, false)`.
  - In the spawn promise set `this.appear = 0` when the model is added.
  - Replace the framing lines:

    ```ts
    const H = m.height, fit = Math.max(H, m.radius * 2 * (h / w)) * 1.3;                 // was 1.15: the head touched the frame
    const dist = fit / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.appear = Math.min(1, this.appear + dt / 0.32);
    const push = 1 + 0.18 * Math.pow(1 - this.appear, 3);                                // easeOutCubic dolly-in when a new Pokémon arrives (off under reduced motion)
    this.place(new Vector3(0, H * 0.46, 0), dist * push, H * 0.58 + dist * 0.1);
    ```

- **`src/r3d.ts` L29**: `showcase: (id, x, y, w, h, type?) => st().showcase(id, x, y, w, h, type)`.
- **Checks:**
  - **Orientation:** if the rose shows at the top on one backend, use `screenUV.y.oneMinus()`. Check WebGPU and the WebGL2 fallback (`renderer.backend`).
  - **Colour:** the post chain (saturation 1.1, Neutral tone mapping) shifts the pastel. Sample the stage's top and bottom rows: the targets are `#c4ecfd` / `#f4c4dc` (type-tinted), ±12 per channel. Tune the two hexes until the 3D and its 2D stand-in (`zaPastel`) match.
  - **Reduced motion:** pass it in (`R3D.calm = ZA.calm`) and skip `push`.
  - **Cost (no visual change):** the stage renders the whole window with the camera's view offset every frame, though only 400×302 shows. A scissor like `portrait.ts` `composite()` uses would cut its GPU cost on this screen. Leave it to a perf pass.

---

## 5. Transitions between Teams, the editor and the pickers

| From → to | Exit | Enter |
|---|---|---|
| Menu → Teams | Kit (menu) | Forward entrance (§3c motion) |
| Teams → Editor (⏎, click, New team) | `zaMenuGo(−1)`: slide left 32u, 160 ms | Forward entrance (§4c). The selected party slot comes from the click (member card → that slot) |
| Editor → Teams (Esc, Back) | `scene.save()`, `zaMenuGo(+1)` | Back entrance (−24u, 180 ms, no stagger). The edited team stays selected |
| Teams ↔ Trainer teams (Q / E, tab click) | `zaMenuGo(∓1)` toward the new tab | Back-style quick entrance. The underline slides between the tabs |
| Trainer teams → Teams (copy) | `zaMenuGo(+1)` | The copy selected; its row pulses mint for 600 ms |
| Editor → species / move / item picker | `zaMenuGo(−1)` | The pickers' own entrance (out of scope here) |
| Picker → Editor | the picker's Back | Back entrance. The changed field's value plays the cycle swap (§2.5) |
| Teams → Setup (primary bar) | Bar flash 160 ms, then `zaMenuGo(−1)` | Setup's entrance (prebattle §3c) with the cursor on FIGHT! |

`ZA.calm`: every row above becomes a 120 ms fade.

---

## 6. Phones (`zaC()`)

The phone layouts stay as they are (`_zaTeamsC`, CopyScene's old body, `zaEditDrawC`), as the kit rules. Three changes still land there:
- the B1-B6 fixes;
- `zaTypeChip` in place of `hudChip`;
- once R1 lands in `zaGlass` and `drawMenu`, the white slab + cursor instead of the glow.

The 1536 frame would make their text too small.

---

## 7. Verification

Run the hidden-pane capture at 1536×864 (frame stepping, composite of both canvases). Then repeat at 1920×1080 (DPR 1, u = 1.25) and 1280×720 (u = 0.833).

1. **Grid.**
   - Teams: list x 96-656, card 720-1440; rows and card start at y 120; the last slot and the bar end at y 720 (±1 px).
   - Editor: 96-424 | 456-856 | 888-1440; all three columns 120 → 720.
   - Header text at x 96; description centre y 754; prompts and Back at y 830.
2. **One cursor, one white slab.**
   - Count lime `#b5d647` chevrons: exactly one per capture (Back's lime bar aside).
   - No `shadowBlur` in `TeamsScene.draw`, `CopyScene.draw` or `zaEditDraw` (`rg -n shadowBlur` within those functions).
3. **Smoothing (B1).**
   - Crop Snorlax (party row 2) and the Species area. Edges must show no stair-steps, the same filtering as row 1.
   - Programmatic: log `ctx.imageSmoothingEnabled` at the end of `zaEditDraw`; it must be `true`.
4. **Item sprites.** In a 4× crop, every sprite pixel is exactly 1 device px (or 2) wide; there are no mixed 1/2 runs.
5. **Contrast.**
   - Type-chip label pixels are white on `#1c2a44`.
   - Stat label pixels on `slabD` reach ≥ 4.5:1 against the slab sample.
   - No text pixel sits on a type-colour fill.
6. **Columns.**
   - Field values share one right edge (x 1392 ±1).
   - Stat values share one right edge (836 ±1).
   - Power and Cooldown values right-align at 1292 / 1372 in all four rows.
7. **Stage.**
   - No green anywhere (`#6fa456` family).
   - The top row ≈ `#c4ecfd`, type-tinted.
   - For Lapras, Wailord, Onix, Pikachu and Gyarados: the model's top is ≥ 18 px below y 168, and its contact shadow is visible.
   - The move preview shows the dark teal stage and no black frame.
8. **Delete.**
   - With 1 team: no trash, and no Delete prompt.
   - With 2 teams: trash on the selected or hovered row; the first press turns the row coral, the second deletes.
   - Delete the team above Battle setup's team: Setup still opens on the same team (T14).
   - The prompt shows `DEL`; Backspace still means Back.
9. **Lead.** Set Lead Pokémon = 3 in Setup, FIGHT, quit, open Teams and the editor: the LEAD ribbon is on that Pokémon in both.
10. **Motion.**
    - At 144 Hz and at 30 Hz (throttled), entrance durations match within one frame (timestamps, R8).
    - With `prefers-reduced-motion`: fades only, no bob, no shake, no push-in.
11. **Pad only.** Teams: LB / RB switch tabs, Y battles, X deletes. Editor: LB / RB reorder and ±10, X removes, Y renames. Every prompt shows the pad glyph.

---

## 8. Open questions and asset asks

1. **HD item icons.**
   - The PokeSprite items are 32 px pixel art. Crisp after B1, they still clash with the HOME portraits and the 3D.
   - If you want, rip the **Scarlet/Violet (or Legends Z-A) bag item icons** from The Spriters Resource, filed under the game's "Items" or "Bag" sheets. `tools/build-item-icons.mjs` would pack them into the same `items.png` cell format, so no draw code changes.
2. **Category icons.** `ph-star-four`, `ph-target` and `ph-yin-yang` stand in for the mainline Physical / Special / Status icons. The real ones are on the same SV UI sheets.
3. **The Trainer teams tab** replaces the "+ Copy a trainer team" row. OK? It changes one navigation step (Q / E, or click the tab).
4. **Stats.** The bars show base stats (/ 180); the numbers are the real stats at this level and nature (HP as the arena value). Also print base numbers at the bars' ends? (Denser; off by default.)
5. **Drag to reorder** (party and moves) for the mouse, P3: press on a row, lift it 4u with a shadow, let the others slide (τ 70 ms), drop to commit. Worth it?
6. The type face depends on the kit's `ZADisp` pick (visual-front §2.2 overlay test).
