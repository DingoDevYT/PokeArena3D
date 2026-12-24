# Visual review, front door: Title, Main menu, Credits

Written 2026-12-23 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named. They will drift as the file changes.

**Inputs**
- **Captures.** `reports/ui-audit/01-title.png`, `02-menu.png`, `11-credits.png` (also `12-loading.png` for comparison).
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is in CSS px at 1536×864** (device px ÷ 1.25). `u` is the scale of that frame (§2.1).
- **Z-A refs.** All seven in `tools/src/research/za-refs/` (640×360).
  - Cropped and measured with PIL, then ×2.4 to 1536×864.
  - They are JPEGs, so one ref pixel = ±2.4 px here.
- **Code.**
  - za-theme.js: L19-189 (tokens, text, splash, header, ground), L199-221 (`hint`, `backButton`), L367-482 (title, menu, settings, credits).
  - `public/ui/ui.js` L44-161 (`TitleScene`, `MenuScene`) and `public/ui/core.js` L117-220 (mouse, `hot`, `setScene`, `frame`).
  - `src/battle/camera.ts` `orbit()` (L140-179) and `src/battle/battle3d.ts` L218.
  - `src/ui/base.css` and `index.html`.
  - `public/CREDITS.txt`, `public/trainers/CREDITS.txt`, `public/assets/ui/icons/CREDITS.txt`.
- **Docs this one agrees with** (same tokens, no contradictions):
  - `docs/ui/vibecoded-tells.md`: R1 cursor, R2 display type, R3 palette, R10 dead screens, R16 motion.
  - `docs/improve/flow-audit.md`: F18/R9 (title never black), F21 (menu labels and navigation), R11 (Quick battle).
  - `docs/improve/bug-audit.md` B02: title bouts play in the *next* bout's arena. B02 must land before the attract loop in §3 can be judged.

**House rules kept.** `ui.js`, `core.js` and `online.js` are not edited. Their behaviour is overridden from `za-theme.js`, as the theme already does. 3D changes go in `src/`. The only new assets are two OFL font files and Phosphor *fill* glyphs, which are already in `node_modules`.

---

## 0. Verdict and order of work

The front door is where the "vibecoded" read is strongest.

1. **The first thing a player sees is nothing.**
   - A white page, then `#07070c`, then a title screen painted 100% black for as long as the first demo bout takes to load. `01-title.png` is entirely black.
   - The logo's 0.7 s entrance plays under that black, so nobody ever sees it.
2. **When it does show, it uses generic idioms, not Z-A's:**
   - a typeset logo in condensed italic with a cyan glow and a "[3D]" chip;
   - a glowing, pulsing PRESS ENTER pill;
   - an anime speed-line VS card with square, white-framed portraits;
   - selection by cyan glow ring plus 3.5% scale;
   - a violet card;
   - a uniform hatch with four clip-art glyphs;
   - rounded 800-weight type with dark strokes on everything.
3. **Polish slips the user will catch:**
   - The scaled selected card breaks the row's top and bottom lines and the title baselines (≈10 px).
   - Background glyphs tangle with tile glyphs and sit behind the description.
   - Header text and content start at different x (121 vs 61).
   - The description and Back are 3 px apart vertically.
   - Credits is 60% empty, with 1,140 px lines and a file path as copy.
   - **A mouse click on the main menu's Back bounces straight back to the menu.**

The fix is not a new style. Three refs are measured and rebuilt at 1536×864:
- Z-A's **Link Play** screen (`za_za-clubmenu.jpg`);
- the **Rewards** list (`za_tm.jpg`);
- the **RANKED BATTLE** splash (`za_battleclub-wildzone3.jpg`), used as the attract loop's between-bout card.

Build one shared kit first (§2), then the three screens from it.

| Phase | Work | Effort |
|---|---|---|
| P0 (today) | Title never black (§3 T1-T3). Mouse Back bounce (T4). Ground without clip-art (§2.3). | S |
| P1 | Kit (§2). Menu rebuild (§4). Logo lockup (§3c). | M |
| P2 | Attract splash + aerial camera (§3c, needs B02). Menu key art (§4c). | M-L |
| P3 | Credits as a Z-A list (§5). | M |

---

## 1. What Z-A does on these surfaces (measured, at 1536×864)

| Element | Ref | Measured | Today |
|---|---|---|---|
| Content box | clubmenu | x 96 → 1440 (margins 96 both sides). Cards and tiles share top 180 and bottom 708. | Cards x 61 → 1475, y 112 → 734 |
| Header | clubmenu | Glyph centre (64, 55), 30 px, no ring. Text starts **x 96, on the content edge**. Wide extended caps, cap 21-22 px (≈30 px font). Soft white-cyan glow, no outline. | Ring glyph at x 61-106, text x 121. Rounded 800 with a 5 px dark stroke |
| Primary bar ("Check News") | clubmenu | x 1118-1435, y 115-156 (322×41). Flat cyan, white disc glyph left, 1 px divider, label centred. Radius ≈ 4 | None |
| Big cards | clubmenu | 422×528 at x 96 and 540, gap 22. Radius ≈ 20. **Art breaks out of the top edge by ~95 px** and is clipped at the sides. Selected = **lit** (blue → cyan gradient). Unselected = dark navy. Art is full colour in both. | 403×622, gap 28. Radius 26. Art clipped inside. Hue per card (violet / teal). Glow ring + scale |
| Cursor | clubmenu, tm | **Lime chevron `#b5d647`**, 45×29. Centred above the selected card, tip ~12 px inside its top edge. In lists, at the row's left edge pointing right. | None |
| Card title | clubmenu | Two lines of wide upright heavy caps, cap 25-26 px (≈36 px font). Baselines at 83.6% and 89.5% of card height. Sub line (wide caps ≈14 px, tracked ~0.25 em, white ~45%) at 93%. Soft shadow, no outline. | One line, Barlow Condensed ExtraBold Italic 74.6 px, 9 px navy outline, cyan glow |
| Tiles | clubmenu | x 990-1435 (≈452 wide), rows 180/365/552, height 157, gaps 28-29. Translucent navy. **No border.** Radius ≈ 18-20. Label is a condensed semibold, cap 19 px (≈26 px font), at x+24. **Filled glyph about tile height, ~30% white, cropped by the tile's right/bottom edge** | 551 wide, rows 197 tall, radius 21.6. 1.5 px white 28% border. Outline glyph at 60% of height, 16%, fully inside |
| Description | clubmenu | Centre y 751, just under the content. Condensed semibold, cap ≈20 px (≈26-28 px font), no stroke. **Hairlines from the content edges (96, 1440) to ~17 px from the text** | y 827 at the screen bottom. Rounded 800 at 18.4 px with a dark stroke. No hairlines |
| Back | clubmenu, tm | White disc glyph (≈22 px), centre (1422, 830). "Back" x 1432-1486, condensed ≈26 px. **Lime bar 3 px tall from x ≈1507 to the screen edge** | ESC keycap + "Back" with stroke at y 823. No lime bar |
| Ground (Link Play) | clubmenu | Deep navy centre (`#000f2d`-`#0b2c4c` behind content). Cerulean light from the **top-right** (`#1c9ec2`) and **bottom-left** (`#1c9dc2`). Top-left and bottom-right stay dark (`#0a3a5d`, `#0d3050`). Thin soft streaks rising to the right. Halftone dot fields in those two bright corners. | Royal-blue vertical gradient, bright in the middle (H≈205). Uniform 2 px hatch every 46 px. Four clip-art glyphs (sword, gift, medal, trophy) |
| Ground (list) | tm | Teal: `#207baa` top-left → `#2d9ab5` centre → `#28b6b8` bottom-right. A translucent scan-lined character "hologram" behind the content. | Same royal blue on every screen |
| List row, selected | tm | Opaque white slab, charcoal text, light-grey icon square, mint **pennant** tag (pointed right end), **slanted right edge**, lime chevron straddling the left edge | n/a |
| Event splash | wildzone3 | Hard black bands 0-103 and 758-864. **Hollow gold** wide caps (cap ≈134 px, ≈186 px font) straddling each band's inner edge by ~40%. Gold glow. Top and bottom lines offset like a marquee. Dark aerial 3D shot between the bands. | Title VS card: speed lines, slanted type-colour panels, square framed portraits, pale-cyan rounded "VS" |

**Type scale derived from the table** (×`u`; used everywhere below):

| Size | Face | Used for |
|---|---|---|
| 186 | display | marquee |
| 76 | display | title wordmark |
| 36 | display | card title |
| 30 | display | header |
| 28 | body | title prompt |
| 26 | body | tile label, description, Back |
| 24 | body | list row |
| 22 | body regular | prose |
| 18 | body | sub-labels |
| 14 | display, tracked | card sub |
| 14 | body regular | fine print |

---

## 2. Shared kit (build once; every screen below uses it)

### 2.1 Design frame and tokens

Lay the front door out in a fixed 1536×864 frame, scaled by `u` and centred. At 1920×1080 CSS, u = 1.25. At 1280×720, u = 0.833. At 16:10 the frame is letterboxed vertically.

Phones (`zaC()`) keep today's compact layouts with the new colours and cursor. The frame would make their text too small.

Add after `zaDiamond` (L142):

```js
// ---- front-door kit (docs/ui/visual-front.md §2): a 1536x864 design frame, scaled by u and centred
function zaFrame() { const u = Math.min(VW / 1536, VH / 864), ox = (VW - 1536 * u) / 2, oy = (VH - 864 * u) / 2; return { u, X: v => ox + v * u, Y: v => oy + v * u }; }
Object.assign(ZA, {
  lime: '#b5d647', accent: '#1fd9ff', ink: '#062039', inkL: '#2e2d32', mint: '#1ce1b6', hair: 'rgba(255,255,255,0.28)',
  slab: 'rgba(5,22,54,0.62)', litA: '#2f86dc', litB: '#3fc6f2', darkA: '#0d2f5e', darkB: '#0a1c40',
  fD: px => `${px}px ZADisp, Bungee, sans-serif`,                 // wide display caps
  fB: px => `${px}px ZABody, "Arial Narrow", sans-serif`,          // condensed semibold: labels, Back, prompt, description
  fBR: px => `${px}px ZABodyR, ZABody, "Arial Narrow", sans-serif`, // condensed regular: prose, fine print
  calm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
  c01: x => Math.max(0, Math.min(1, x)),
});
ZA.eIn = x => Math.pow(ZA.c01(x), 3);                                                          // easeInCubic
ZA.eInOut = x => { x = ZA.c01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };   // easeInOutCubic
ZA.eBack = (x, c = 1.70158) => { x = ZA.c01(x); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };   // easeOutBack
ZA.breathe = (t, period) => 0.5 - 0.5 * Math.cos(t * 2 * Math.PI / period);                    // 0..1..0, sine in-out
```

Colour roles (the same values as `vibecoded-tells.md` R3; the front door uses only these):

| Role | Value | Notes |
|---|---|---|
| cursor | `#b5d647` lime | The only lime on screen, apart from the Back bar |
| primary | `#1fd9ff` accent | Exactly one flat bar per screen; ink text `#062039` on it |
| lit card / tile | `#2f86dc` → `#3fc6f2` | Vertical |
| unlit card | `#0d2f5e` → `#0a1c40` at 0.94 | |
| unlit tile | `rgba(5,22,54,0.62)` | No border |
| text | `#fff`; secondary 65%; fine print 45% | |
| hairline | `rgba(255,255,255,0.28)` 2u | |
| list slab | selected `#fefefe` with `#2e2d32` text; unselected `rgba(255,255,255,0.10)` | Tag mint `#1ce1b6` |
| splash | band `rgba(11,11,15,0.9)`; text stroke `#f6dc98`; glow `rgba(255,196,84,0.65)`; inner fill `rgba(140,100,36,0.28)` | |
| shadows | text shadow `rgba(1,22,51,0.45-0.6)` | Never a dark outline stroke on display text |

### 2.2 Type: two faces with one job each

Two faces replace "M PLUS Rounded 800 + stroke" for display and body text on these screens. Rounded stays for the HUD until the R2 work reaches it.

| Alias | File | Source (OFL, Google Fonts; fetched by the implementer) | Job |
|---|---|---|---|
| `ZADisp` | `public/assets/ui/fonts/archivo-exp-800.woff2` | **Archivo**, static instance at wdth 125 / wght 800, latin subset (`css2?family=Archivo:wdth,wght@125,800`). Fallback candidates from R2: Unbounded 700, Lexend Zetta 700. Pick by overlaying each at equal cap height on the "LINK PLAY" and "RANKED BATTLES" crops. | Logo, headers, card titles, tags, marquee |
| `ZABody` | `barlow-sc-600.woff2` | **Barlow Semi Condensed 600**, upright (the family already ships, italic only) | Labels, Back, prompt, description |
| `ZABodyR` | `barlow-sc-500.woff2` | Barlow Semi Condensed 500 | Prose, fine print, credits body |

`public/ui/za-theme.css`, after the existing `@font-face` rules:

```css
@font-face { font-family: ZADisp;  font-weight: 400; font-display: block; src: url(../assets/ui/fonts/archivo-exp-800.woff2) format('woff2'); }
@font-face { font-family: ZABody;  font-weight: 400; font-display: block; src: url(../assets/ui/fonts/barlow-sc-600.woff2) format('woff2'); }
@font-face { font-family: ZABodyR; font-weight: 400; font-display: swap;  src: url(../assets/ui/fonts/barlow-sc-500.woff2) format('woff2'); }
```

Two more small changes:
- za-theme.js L24 preload list: add `'20px ZADisp', '20px ZABody', '20px ZABodyR'`.
- `index.html`: add a `<link rel="preload" ... as="font">` for `archivo-exp-800.woff2`, because the boot splash and the title show it first.

Rules:
- Display text never gets a stroke; it gets a soft shadow.
- Body text never gets a stroke either.
- Tracking: display headers 0.12 em, card titles 0.02 em, tags and sub-lines 0.12-0.25 em, body 0.

### 2.3 Ground: Link Play, plus the teal list variant

This replaces `_zaBg`, `ZA_LINE`, `zaLineIcon`, `zaBuildBg` and `bgFill` (L170-189). The four clip-art glyphs (L182) go: they collide with tiles, the description and the loading bar on every screen. Also delete the `_zaBg.w = 0` re-bake in `ZI.load` (L36): the ground no longer contains icons.

```js
// ---------- ground: Link Play (navy centre, cerulean light from the top-right and bottom-left corners, soft streaks, halftone dots)
// and the teal list ground of the Rewards screen. Baked once per size and kind.
const _zaBg = {};
const ZA_STREAKS = [[0.52, 0.00, -0.30, 0.75, 0.08], [0.60, 0.12, -0.22, 0.65, 0.06], [0.72, 0.26, -0.36, 0.45, 0.05],
  [0.00, 0.78, -0.18, 0.60, 0.07], [0.04, 0.95, -0.28, 0.55, 0.06], [0.28, 0.58, -0.24, 0.90, 0.035]];   // x0, y0 (fractions), angle (rad, < 0 rises to the right), length (x w), alpha
function zaBuildBg(kind) {
  const b = _zaBg[kind] || (_zaBg[kind] = { cv: document.createElement('canvas'), w: 0, h: 0 }), c = b.cv;
  c.width = b.w = Math.ceil(VW); c.height = b.h = Math.ceil(VH);
  const g = c.getContext('2d'), w = c.width, h = c.height, u = Math.min(w / 1536, h / 864);
  if (kind === 'list') {
    const lg = g.createLinearGradient(0, 0, w, h); lg.addColorStop(0, '#1b78a8'); lg.addColorStop(0.55, '#1590ad'); lg.addColorStop(1, '#1aa7b0');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
    const rg = g.createRadialGradient(w * 0.62, h * 0.4, 0, w * 0.62, h * 0.4, h * 0.75); rg.addColorStop(0, 'rgba(170,235,245,0.28)'); rg.addColorStop(1, 'rgba(170,235,245,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  } else {
    g.fillStyle = '#03183a'; g.fillRect(0, 0, w, h);
    const glow = (cx, cy, r, c0) => { const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, c0); rg.addColorStop(0.45, 'rgba(2,128,168,0.5)'); rg.addColorStop(1, 'rgba(2,128,168,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); };
    glow(w * 0.88, -h * 0.12, w * 0.8, 'rgba(31,159,195,0.95)'); glow(w * 0.1, h * 1.12, w * 0.7, 'rgba(28,158,194,0.95)');
    const mid = g.createLinearGradient(0, h * 0.3, 0, h * 0.75); mid.addColorStop(0, 'rgba(1,14,36,0)'); mid.addColorStop(0.5, 'rgba(1,14,36,0.3)'); mid.addColorStop(1, 'rgba(1,14,36,0)');
    g.fillStyle = mid; g.fillRect(0, 0, w, h);   // the content band stays the darkest part, as in the ref
    g.fillStyle = '#bfefff';
    const dots = (cx, cy, R) => { for (let y = 12 * u; y < h; y += 24 * u) for (let x = 12 * u; x < w; x += 24 * u) { const d = Math.hypot(x - cx, y - cy) / R; if (d < 1) { g.globalAlpha = 0.22 * (1 - d) * (1 - d); g.beginPath(); g.arc(x, y, 1.8 * u, 0, 6.283); g.fill(); } } g.globalAlpha = 1; };
    dots(w, 0, w * 0.42); dots(0, h, w * 0.3);
  }
  for (const [x0, y0, a, len, al] of ZA_STREAKS) {   // soft light streaks; half strength on the list ground
    const sx = x0 * w, sy = y0 * h, ex = sx + Math.cos(a) * len * w, ey = sy + Math.sin(a) * len * w, A = kind === 'list' ? al / 2 : al, lg = g.createLinearGradient(sx, sy, ex, ey);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${A})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = lg; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
  }
}
function zaBg(kind = 'link') { const b = _zaBg[kind]; if (!b || b.w !== Math.ceil(VW) || b.h !== Math.ceil(VH)) zaBuildBg(kind); ctx.drawImage(_zaBg[kind].cv, 0, 0, VW, VH); }
bgFill = function () { window.ZA_PORTRAIT_RECT = null; zaBg('link'); };   // the originals pass colours; they are ignored, as today
```

**First paint uses the same ground**, so boot → title is a continuation, not a flash:
- `public/ui/za-theme.css` is linked in `<head>` and render-blocking. Add:

  ```css
  /* the colour may only sit in the last background layer */
  html, html body { background: radial-gradient(80% 90% at 88% -12%, rgba(31,159,195,.95), rgba(2,128,168,.5) 45%, rgba(2,128,168,0) 100%), radial-gradient(70% 80% at 10% 112%, rgba(28,158,194,.95), rgba(2,128,168,0) 100%) #03183a; }
  ```

- `src/ui/base.css`: delete `background: #07070c` from `html, body`, or set it to `#03183a`. base.css is injected later by Vite, so as it stands it flips the page to near-black when `main.ts` loads. The `html body` selector above outranks its `body` rule either way.
- flow-audit R9's `#boot` splash should use this ground and the `ZADisp` wordmark, placed exactly where the title logo will appear (§3c) so the handoff is seamless. Use CSS `--u: min(100vw / 1536, 100vh / 864)`, then `left: calc((100vw - 1536 * var(--u)) / 2 + 96 * var(--u))` and `top: calc((100vh - 864 * var(--u)) / 2 + 84 * var(--u))`.

### 2.4 Components

**Cursor** (replaces every selection glow on these screens):

```js
// Z-A cursor: the lime chevron. (x, y) = its tip; s = its long side (45 at u = 1); 'down' above cards, 'right' at row/tile edges
function zaCursor(x, y, dir, s, a = 1) {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); if (dir === 'right') ctx.rotate(-Math.PI / 2);
  const w = s / 2, h = s * 0.64, t = s * 0.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w, -h); ctx.lineTo(-w + t, -h); ctx.lineTo(0, -h * 0.42); ctx.lineTo(w - t, -h); ctx.lineTo(w, -h); ctx.closePath();
  ctx.fillStyle = ZA.lime; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.03); ctx.strokeStyle = 'rgba(3,24,58,0.45)'; ctx.stroke(); ctx.restore();
}
```

**Pennant** (za_tm's "LEVEL 8" tag; also the logo's "3D"):

```js
function zaPennant(x, y, w, h, fill) { const p = h * 0.36; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w - p, y); ctx.lineTo(x + w, y + h / 2); ctx.lineTo(x + w - p, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
```

**Description with hairlines** (the Link Play line under the content; also the fine-print line on Credits):

```js
// s centred at (cx, y); hairlines run from the content edges x0 / x1 to 17u from the text. a = alpha; grow 0..1 draws the lines outward from the text
function zaDesc(s, cx, y, x0, x1, u, a = 1, grow = 1) {
  if (!s || a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.font = ZA.fB(26 * u); ctx.letterSpacing = '0px';
  const tw = ctx.measureText(s).width, g = 17 * u, l = cx - tw / 2 - g, r = cx + tw / 2 + g;
  ctx.fillStyle = ZA.hair; ctx.fillRect(l - (l - x0) * grow, y - u, (l - x0) * grow, 2 * u); ctx.fillRect(r, y - u, (x1 - r) * grow, 2 * u);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = 'rgba(1,22,51,0.55)'; ctx.shadowBlur = 6 * u; ctx.fillStyle = '#fff'; ctx.fillText(s, cx, y + u);
  ctx.restore();
}
```

**Back** (desktop branch of `backButton`, L216-220; the compact branch is unchanged). It uses a glyph + word in the corner and the lime bar running off the right edge:

```js
  const F = zaFrame(), u = F.u, y = F.Y(830), gl = INPUT.usingPad ? 'xbox_b' : 'key_esc', gh = 30 * u, gw = iconW(gl, gh);
  ctx.font = ZA.fB(26 * u); ctx.letterSpacing = '0px'; const tw = ctx.measureText('Back').width, tx = F.X(1488) - tw, gx = tx - 8 * u - gw;
  const hx = gx - 10 * u, hw = tw + gw + 28 * u, hov = overRect(hx, y - 24 * u, hw, 48 * u);
  if (hov) { zaRR(hx, y - 22 * u, hw, 44 * u, 22 * u); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill(); }
  icon(gl, gx, y, gh, 'left');
  ctx.font = ZA.fB(26 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Back', tx, y + u);
  ctx.fillStyle = ZA.lime; ctx.fillRect(F.X(1508), y - 1.5 * u, VW - F.X(1508), 3 * u);   // runs off the right edge (za_za-clubmenu.jpg)
  hot(hx, y - 24 * u, hw, 48 * u, { click: fn });
```

`hint()` (L199-208) draws `ZA.descNow` at the screen bottom. The front-door screens call `zaDesc` themselves and set `ZA.descNow = ''`, so the description and Back no longer share a row 3 px apart.

**Header** (`zaHeader`, L162-167). The glyph hangs in the margin, the words sit on the content edge, the display face gets a soft glow, and there is no ring and no stroke. The compact branch keeps today's code.

```js
function zaHeader(title, x0) {
  const ic = (ZA_HEAD.find(([re]) => re.test(title)) || [0, 'list-bullets'])[1];
  if (zaC()) { /* today's compact branch (L163-166 with C = true), unchanged */ return; }
  const F = zaFrame(), u = F.u, x = x0 ?? F.X(96), y = F.Y(55);
  ZI.draw(ctx, 'ph-' + ic, x - 32 * u, y, 30 * u, '#fff');
  ctx.save(); ctx.font = ZA.fD(30 * u); ctx.letterSpacing = 3.6 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(140,230,255,0.55)'; ctx.shadowBlur = 14 * u; ctx.fillStyle = '#fff'; ctx.fillText(title.toUpperCase(), x, y + 1.5 * u); ctx.restore();
}
```

Screens whose content still starts at `Math.max(26, VW * 0.04)` pass that as `x0` until they move to the 96u edge. The rule is: the header text x always equals the screen's content x.

Also add `[/credit/i, 'scroll']` to `ZA_HEAD` (L161). Credits currently falls back to `list-bullets`.

**Fill glyphs.** Phosphor's fill weight is already in `node_modules/@phosphor-icons/core/assets/fill`.
- In `tools/src/icons-src/build-icons.mjs`, copy these as `ph-fill-<name>.svg`: `identification-card users-three gear-six play scroll heart music-notes person-simple-run tree cube star text-aa code`. Use the same width/height and `#fff` rewrite as the bold set.
- Add them to `ZI.preload` (L58).

### 2.5 Motion rules for the front door

- **Timing.** Timestamps (`performance.now()`), never per-frame lerps. Where smoothing is needed, use `1 - Math.exp(-dt / tau)` with a measured `dt`. This follows R8.
- **Easing.** Entrances use easeOutCubic (`ZA.ease`). Pops use easeOutBack(1.2-1.4). Exits use easeInCubic. Moves between two rest states use easeInOutCubic. Idle loops use sine.
- **Durations.** Elements 200-340 ms. Staggers 35-80 ms. Exits 160-200 ms. Selection changes 120-160 ms.
- **Direction.** Forward exits slide left 32u; Back exits slide right 32u.
- **No full-screen white or black flashes on these screens.**
- **`ZA.calm`** (`prefers-reduced-motion`): every slide or scale becomes a 120 ms fade. The bob, sheen, marquee drift and camera swoop are off.

---

## 3. Title

### 3a. What reads as generic

- **The logo is typeset, not designed.**
  - "POKEARENA" is set in Barlow Condensed ExtraBold Italic 104 px with a 12.5 px navy outline and a 36 px cyan glow (L375).
  - It is followed by a rounded cyan box holding "3D" (L377-378): the "word + [chip]" template lockup.
  - Condensed italic is the fighting-game idiom the user already rejected.
- **Tagline.** "REAL-TIME POKÉMON BATTLES" is a tracked-caps kicker in pale cyan with a dark stroke (L379), the pattern under every template hero.
- **"PRESS ENTER" in a glowing pill whose whole alpha pulses** 0.6-1.0 about every 2 s (L381-384). Generic, and it says ENTER although a click also starts.
- **The VS card was never themed** (`ui.js` `drawCard` L80-113; za-theme only recolours it). It stacks three visual languages:
  - 46 anime speed lines at 900-1400 px/s;
  - 40%-alpha slanted type-colour panels;
  - square portraits with 4 px white frames and hard 6 px black drop shadows (the only square-cornered elements in the UI);
  - rounded-caps names with strokes;
  - a **pale-cyan rounded "VS"** (the original `#ffde3b` through `ZA_TEXT`). The loading screen's VS is gold condensed italic (`12-loading.png`), so the game has two VS designs.
- **Hard flashes.**
  - 50% white on the VS slam (`ui.js` L110).
  - 100% white into every bout (L111-112, then the `in` fade).
  - 100% black out of every bout (`out`).

### 3b. Polish defects

| # | Defect | Where |
|---|---|---|
| T1 | **Black first impression.** The cold boot is a white page (base.css loads only with `main.ts`), then `#07070c`, then `TitleScene.enter()` sets `fade = 1`, `fadeCol '#000'`, mode `load`. `update` never lowers the fade while loading, and `draw` paints it **last** over everything (L385). So the screen is 100% black until the first duo's arena and models load: seconds on a cold cache. `01-title.png` is a fully black capture. | `ui.js` L61, L73; za-theme L385; `src/ui/base.css` |
| T2 | **Every loop blacks out the brand.** `out` fades to full black and holds there until `nextReady` (`ui.js` L78). The fade covers the logo and prompt (F18). | L385 |
| T3 | **The logo entrance is never seen.** `ah = ZA.ease(this.t / 0.7)` counts from `enter()`, so on a cold boot it finishes under the black. | L373-374 |
| T4 | **The menu's Back button bounces (mouse).** `mousedown` sets `MOUSE.down` and `MOUSE.hit` (`core.js` L119). The next frame resolves the Back hot-rect, which calls `setScene(TitleScene)`. `TitleScene.update` then runs in the same frame and tests `MOUSE.down`, a level not an edge (`ui.js` L72). The button is still held, so it goes straight back to the menu. Clicking Back looks broken; only Esc works. | `ui.js` L72 |
| T5 | **Blurry portraits on the VS card.** 256 px HOME renders (`assets/hd/pokemon/*.webp`) are drawn at PW = min(0.3·VW, 0.5·VH) = 432 px, i.e. 540 device px: a 2.1× upscale. | `ui.js` L99-102 |
| T6 | **The VS card sits on the menu ground, clip-art included.** `drawCard` asks for `bgFill('#0a0a14', '#14101e')`, but the theme's `bgFill` ignores its arguments. | `ui.js` L82, za-theme L185 |
| T7 | **Prompt copy.** "PRESS  A" uses a double space to fake a glyph gap. "PRESS ENTER" ignores the mouse. There is no pointer cursor, so nothing says the screen is clickable. | L384 |
| T8 | **Heavy grade.** The top gradient is 0.75 → 0 over 40% of the height and the bottom 0 → 0.85 over 38%, so 78% of the 3D attract is dimmed. | L371-372 |
| T9 | **Damage numbers and "Super effective!" labels float over the attract** in rounded type. `drawBattleOverlay` skips only the HUD for the demo. | `render.js` L662-675 |
| T10 | **Scenery mismatch** while the next duo loads: B02 (two arenas in shot, fog change, a hitch). | `bug-audit.md` B02 |
| T11 | No build string and no fan-project notice anywhere on the front door. | n/a |

### 3c. Redesign

**Phases.** All are timestamp-driven, and the logo and prompt are never under a fade:

```
load   ground + logo stamp-in + prompt                (first duo loading; frame 1 is already branded)
close  0.30 s  black bands shut over whatever is behind; logo and prompt fade out (0.15 s)
card   1.80 s  bands open on an AERIAL 3D shot of the next arena; hollow-gold marquee (sim frozen)
go     0.30 s  bands slide off; camera swoops from aerial into the orbit; sim runs; logo and prompt fade back (0.24 s)
play   <= 18 s, or KO + 0.8 s, and the next duo is ready -> close ...   (not ready: keep fighting)
leave  0.28 s  on Start: prompt pops, logo shrinks into the menu header, menu ground fades in -> MenuScene
```

**Attract layout (play / load), 1536×864:**

```
x→ 0    96                                      768                                       1440  1536
 0 ┌────────────────────────────────────────────────────────────────────────────────────────────┐
   │ grade rgba(1,22,51,.55) → 0 over y 0-259                                                     │
84 │    POKEARENA ◣3D▷        wordmark ZADisp 76u, cap top 84, cap 55; pennant 98×52u, +16u        │
173│    ─── REAL-TIME POKéMON BATTLES     hairline 96-152 (2u, 70%); ZABody 20u, tracked 4u, 85%    │
   │                                                                                            │
   │                       live CPU-vs-CPU bout, orbit camera (camera.ts orbit)                 │
   │                                                                                            │
570│ grade 0 → rgba(1,22,51,.7) over y 570-864                                                    │
768│                ────────────  [⏎] Start  ────────────     ZABody 28u; glyph 32u; hairlines 96-120u │
840│    Build 2026.12-xxxx                     Fan-made and non-commercial. Pokémon © Nintendo / … │
864└────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Matchup splash (close / card / go).** This replaces `drawCard` and is the `za_battleclub-wildzone3.jpg` look:

```
  0 ┌████████████ band rgba(11,11,15,.9), 0-104u ███████████████████████████████████████████████┐
 30 │  …ARIZARD  VS  BLASTOISE  CHARIZARD  VS  BLAS…   ZADisp 186u hollow gold, cap 30-164, → 70u/s │
104 ├──────────────── (the text straddles the band's edge by ~40% of its cap) ─────────────────────┤
    │             aerial shot of the arena (camera.aerial), navy wash rgba(4,20,48,.35)            │
720 │  …UMIOSE PLAZA   LUMIOSE PLAZA   LUMIOSE …       cap 720-854, ← 70u/s                       │
760 ├████████████ band 760-864u ███████████████████████████████████████████████████████████████████┤
864 └──────────────────────────────────────────────────────────────────────────────────────────────┘
```

- The top band carries the two species ("CHARIZARD  VS  BLASTOISE"). The bottom band carries the arena name (`cur.arena.name`).
- Both bands drift in opposite directions at 70u/s.

**Logo lockup** (`zaLogo`; the same function draws the menu header at k = 0.4):
- Wordmark "POKEARENA": `ZADisp` 76u, white, tracking 0.04 em. Shadow `rgba(1,22,51,0.6)`, blur 20u, offset y 5u. No outline, no glow.
- "3D": a **pennant**, `#1fd9ff`, 98×52u, 16u after the wordmark, centred on the cap height. "3D" in `ZADisp` 40u, `#011633`. This is the Z-A tag shape, replacing the template chip.
- Kicker: hairline 56×2u at 70% white, then "REAL-TIME POKÉMON BATTLES" in `ZABody` 20u, tracking 0.2 em, white 85%, 34u under the cap baseline. The kicker is hidden at k < 0.6.

**Prompt** (`zaPrompt`):
- A glyph and a verb:
  - keyboard: `key_enter` keycap + "Start";
  - pad: `xbox_a` + "Start";
  - touch: "Tap to start".
- `ZABody` 28u, white, soft shadow, **no pill, no glow**.
- Hairlines on both sides, 24u from the content. They breathe: length 96↔120u and alpha 0.25↔0.6, over 1.8 s (sine). The text stays still.
- A full-screen `hot()` rect gives the pointer cursor.

**Corners:** `ZABodyR` 14u, white 45%, at y 840u.
- Left (x 96u): the build string `window.ZA_BUILD`. Optional: `main.ts` sets it from a Vite `define` (date + short hash).
- Right, right-aligned at 1488u: "Fan-made and non-commercial. Pokémon © Nintendo / Creatures / GAME FREAK."

**Motion timeline** (title visible from frame 1; t = seconds since `enter`):

| t | Element | Motion |
|---|---|---|
| 0-0.54 | wordmark letters | Each drops from −18u and fades in: 260 ms easeOutBack(1.4), 35 ms stagger |
| 0.42-0.66 | "3D" pennant | Wipes in left → right (clip width, easeOutCubic 240 ms); fill flashes white → `#1fd9ff` over 160 ms |
| 0.60-0.80 | kicker hairline | Grows 0 → 56u (easeOutCubic) |
| 0.68-0.88 | kicker text | Alpha 0 → 0.85, x +8u → 0 |
| 0.90-1.14 | prompt | Fades in; hairlines grow 0 → 96u (easeOutCubic 320 ms) |
| every 6 s | wordmark sheen | A 70u band of white at 35% (skewed −20°, `source-atop` on a cached copy of the word) crosses the wordmark in 700 ms easeInOutSine |
| idle | prompt hairlines | Breathe (above) |
| close | bands | Grow 0 → VH/2 over 300 ms (easeInCubic); marquee alpha follows band height; logo and prompt alpha 1 → 0 over 150 ms |
| card 0.15-0.55 | bands | Open VH/2 → 104u (easeInOutCubic 400 ms). The shot behind is the aerial camera; `attach()` warm-ups happen while the bands are shut |
| card | camera | Aerial orbit drifts 4°/s; marquee drifts ±70u/s |
| go 0-0.30 | bands | Slide off (top up, bottom down) by 104u (easeInCubic). Camera glides into `orbit()` (its existing `1-exp(-2.5·dt)` smoothing, ~1.2 s). Logo and prompt alpha 0 → 1 over 240 ms, no re-stamp |
| leave 0-0.09 | prompt | Text scale 1 → 1.08, then back by 0.21 s (easeOutCubic); confirm sound |
| leave 0-0.28 | logo | Morphs into the menu header pose: k 1 → 0.4, cap top 84u → 44u (easeInOutCubic); kicker fades by 0.15 s; menu ground fades in over the bout (easeInOutCubic) |

There is no white or black full-screen frame anywhere in the loop.

### 3d. Code changes

1. **Retire the original draw paths.** `za-theme.js` replaces `TitleScene.enter`, `update` and `draw`. It keeps `prep()`, `card()`, `begin()`, `TITLE_DUOS` and `nextReady` from `ui.js`. `drawCard` is never called again.

   ```js
   // ================================================================ title: the attract loop (docs/ui/visual-front.md §3) ================================================================
   {
     const enter0 = TitleScene.enter;
     TitleScene.enter = function () {
       enter0.call(this); this.fade = 0; this.ph = 0; this.seen = 0; this.leave = -1;   // no black: ground, logo and prompt on frame 1
       this.morph = ZA.from === 'menu' ? 0 : -1; ZA.from = null;                          // back from the menu: the header lockup grows into the logo
     };
     TitleScene.update = function (dt) {
       this.t += dt; this.ph += dt; this.seen += dt; if (this.morph >= 0) this.morph += dt;
       const live = B && B.demo;
       if (this.leave >= 0) { this.leave += dt; if (live && this.mode !== 'card') updateBattle(dt); if (this.leave >= 0.28) { ZA.from = 'title'; setScene(MenuScene); } return; }
       // edge-triggered start: a click held over from the previous screen (the menu's Back) must not bounce straight back (ui.js L72 tested MOUSE.down)
       if (this.seen > 0.25 && (okHit() || INPUT.hit('START'))) { uiBlip(880, 0.05); this.leave = 0; return; }
       if (this.mode === 'load') { if (this.nextReady) { this.card(); this.mode = 'close'; this.ph = 0; } return; }
       if (this.mode === 'close') { if (live) updateBattle(dt); if (this.ph >= 0.3) { this.begin(); this.fade = 0; B.demoAerial = true; this.mode = 'card'; this.ph = 0; } return; }
       if (this.mode === 'card') { if (this.ph >= 1.8) { B.demoAerial = false; this.mode = 'go'; this.ph = 0; } return; }   // sim frozen; PRE_UPDATE still moves the camera
       this.clock += dt; updateBattle(dt);
       if (this.mode === 'go') { if (this.ph >= 0.3) this.mode = 'play'; return; }
       if ((this.clock > 18 || (B.over && B.endT > 0.8)) && this.nextReady) { this.card(); this.mode = 'close'; this.ph = 0; }
     };
   }
   ```

   `begin()` sets `mode = 'in'` and a white `fade = 1`. Both are overwritten on the same line, so `in` and `out` never run.

2. **`TitleScene.draw`** (replaces L367-386):

   ```js
   TitleScene.draw = function () {
     const F = zaFrame(), u = F.u, m = this.mode, live = B && B.demo && m !== 'load';
     if (live) { for (let i = B.floats.length - 1; i >= 0; i--) if (!B.floats[i].num) B.floats.splice(i, 1); drawBattle(1 / 60); } else bgFill();   // T9: numbers stay, word labels go
     let g = ctx.createLinearGradient(0, 0, 0, VH * 0.3); g.addColorStop(0, 'rgba(1,22,51,0.55)'); g.addColorStop(1, 'rgba(1,22,51,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH * 0.3);
     g = ctx.createLinearGradient(0, VH * 0.66, 0, VH); g.addColorStop(0, 'rgba(1,22,51,0)'); g.addColorStop(1, 'rgba(1,22,51,0.7)'); ctx.fillStyle = g; ctx.fillRect(0, VH * 0.66, VW, VH * 0.34);
     if (m === 'close' || m === 'card' || m === 'go') zaTitleSplash(this, F);
     let a = m === 'close' ? 1 - ZA.c01(this.ph / 0.15) : m === 'card' ? 0 : m === 'go' ? ZA.c01(this.ph / 0.24) : 1;
     const lt = this.leave >= 0 ? ZA.eInOut(this.leave / 0.28) : this.morph >= 0 ? 1 - ZA.eInOut(this.morph / 0.28) : 0;   // 0 = title pose, 1 = menu-header pose
     const settled = this.leave >= 0 || this.morph >= 0, pa = a * ZA.c01((this.seen - (settled ? 0.1 : 0.9)) / 0.24) * (this.leave >= 0 ? 1 - ZA.eIn(this.leave / 0.15) : 1);
     zaPrompt(VW / 2, F.Y(768), u, this.t, pa, this.leave >= 0 ? this.leave : -1);
     zaTitleCorners(F, pa);
     if (this.leave >= 0) { ctx.save(); ctx.globalAlpha = lt; bgFill(); ctx.restore(); }   // the menu's ground arrives under the moving logo
     zaLogo(F.X(96), F.Y(84 + (44 - 84) * lt), (1 - 0.6 * lt) * u, settled ? 9 : this.seen, { a: Math.max(a, lt), kicker: 1 - lt });
     hot(0, 0, VW, VH, { click: () => { if (this.seen > 0.25 && this.leave < 0) { uiBlip(880, 0.05); this.leave = 0; } } });   // pointer cursor + click to start
   };
   ```

3. **New helpers** next to the title code:
   - `zaLogo(x, y, k, t, o)`: the lockup as specified in §3c.
     - Letters are drawn one by one: measure each glyph with `letterSpacing = '0px'` and add tracking by hand.
     - The pennant uses `zaPennant` inside a clip rect of width `pw * ZA.ease((t - 0.42) / 0.24)`.
     - The sheen draws the word once into an offscreen canvas per size, then composites a skewed linear gradient over it with `source-atop` when `(t % 6) < 0.7`.
   - `zaPrompt(cx, y, u, t, a, press)`:
     - Breathing value `br = ZA.breathe(t, 1.8)`.
     - Hairline length `(96 + 24 * br) * u`, alpha `(0.25 + 0.35 * br) * a`.
     - Glyph via `icon(gl, x, y, 32 * u, 'left')`, text `ZA.fB(28 * u)`.
     - When `press >= 0`, scale the group by `1 + 0.08 * Math.sin(ZA.c01(press / 0.21) * Math.PI)`.
   - `zaTitleCorners(F, a)`: the two 14u lines.
   - `zaTitleSplash(sc, F)`:
     - Band height `h`: close `(VH / 2) * ZA.eIn(ph / 0.3)`; card `VH / 2 + (104u - VH / 2) * ZA.eInOut((ph - 0.15) / 0.4)`; go 104u with offset `104u * ZA.eIn(ph / 0.3)`.
     - In `card`, add the navy wash `rgba(4,20,48,0.35)` over the shot.
     - Then the two bands, then `zaMarquee(top, F.Y(164) - off, 186 * u, sc.t * 70 * u, alpha)` and `zaMarquee(arenaName, F.Y(854) + off, 186 * u, -sc.t * 70 * u, alpha)`, where `alpha = min(1, h / 104u)`.
   - `zaMarquee(str, baseY, size, dx, a)`: tiles one cached strip across the screen.
     - Build the strip once per string and size into an offscreen canvas at DPR. Layers: glow stroke (`shadowBlur` 0.12·size, `rgba(246,220,152,0.9)`, lineWidth 0.016·size), then fill `rgba(140,100,36,0.28)`, then a crisp stroke `#f6dc98` at lineWidth 0.013·size.
     - Each frame costs 2-3 `drawImage` calls per band and no live blur. Keep at most 8 strips cached.
     - Reuse it later for the battle start banner (`zaBanner` L763, vibecoded-tells R2).

4. **Aerial camera** (`src/battle/camera.ts`, after `orbit()`):

   ```ts
   /** Title matchup splash (za_battleclub-wildzone3.jpg): a high, slow orbit looking down on the arena. Leaves orbitInit set, so
    *  orbit() glides down from here when the bout starts instead of snapping. */
   aerial(dt: number, a: MonView, b: MonView) {
     this.orbitT = (this.orbitT ?? 0) + dt;
     const pa = a.root.position, pb = b.root.position, mid = this.tmp.copy(pa).add(pb).multiplyScalar(0.5);
     const d = Math.hypot(pb.x - pa.x, pb.z - pa.z), R = 8 + d * 0.5, H = 11 + d * 0.6, g0 = groundY(mid.x, mid.z);   // ~50° down
     const ang = Math.atan2(pb.x - pa.x, pb.z - pa.z) + Math.PI / 2 + this.orbitT * 0.07;                            // side-on, drifting 4°/s
     this.pos.set(mid.x + Math.sin(ang) * R, g0 + H, mid.z + Math.cos(ang) * R); this.look.set(mid.x, g0, mid.z);
     this.cam.position.copy(this.pos); this.cam.lookAt(this.look);
     if (Math.abs(this.cam.fov - 50) > 1e-3) { this.cam.fov = 50; this.cam.updateProjectionMatrix(); }
     this.yaw = Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z); this.orbitInit = true;
   }
   ```

   In `src/battle/battle3d.ts` L218: `if (b.demo) { if (b.demoAerial) this.camera.aerial(dt, me, foe); else this.camera.orbit(dt, me, foe); }`.

   Add `demoAerial?: boolean` next to `demo?: boolean` in `src/game/globals.d.ts`. Clamp `pos` to the arena bounds the same way `orbit()` does (L164-169).

5. **First paint:** the za-theme.css and base.css changes in §2.3.

6. **Dependency.** B02 (arena registry, attach by `B.arena.id`) must land first. Until it does, the aerial shot and the bout can show the wrong scenery.

---

## 4. Main menu

### 4a. What reads as generic

- **Selection by neon.** The selected card gets a 4 px cyan stroke with a 22 px glow (L403). Selected tiles get a 3 px stroke with 16 px blur (`zaGlass` L139). Both also scale up 3-3.5%. Z-A lights the card and puts a lime chevron on it.
- **A violet card.** BATTLE is `#6a4be0 → #2a2c9a` (L425), the most-cited AI-gradient tell. ONLINE is teal. The hue changes per card instead of signalling selection.
- **Sticker collage.** Three images pasted in fixed boxes over a decorative translucent circle (`rgba(255,255,255,0.1)`, radius w/2, L396).
  - Pikachu stands on Red's cap.
  - Charizard is tucked behind Red and cut by the card edge.
  - Lapras's head hides behind Blue's hair.
  - Pikachu is as big as Charizard.
  - The circle's edge runs behind Red's face.
- **Condensed italic card titles**, 74.6 px with a 9 px navy outline and a glow (L404). Sub-labels are pale cyan with a dark stroke (L405).
- **"MAIN MENU"**, a literal label, in a white ring with a stroked rounded font (`zaHeader`).
- **Glassmorphism border** on every unselected card (2 px, 40%) and tile (1.5 px, 28%). The two strokes also differ (L403, L436).
- **Clip-art ground**: a uniform hatch plus four outline glyphs.
- **The description is a stroked caption pinned to the screen bottom.**

### 4b. Polish defects (coordinates in CSS px at 1536×864)

| # | Defect | Measured |
|---|---|---|
| M1 | **Row edges misalign.** The selected card scales 1.035 about its centre, so its top is at 101 against 112 for the other card and the tiles, and its bottom at 745 against 734. | `02-menu.png`: selected card y 100-746, the others 112-734 |
| M2 | **Card titles and sub-labels misalign** for the same reason. "BATTLE" sits ≈6 px below "ONLINE"; "VS A CPU TRAINER" sits ≈10 px below "PLAY OTHER PLAYERS". | Sub-label centres ≈700 vs 690 |
| M3 | **Background glyphs collide.** The sword (centre 1321,173, 346 px) crosses behind the Profile tile and tangles with its person glyph. The gift (1198,622, 294 px) sits behind "Settings" and the gear. The trophy (645,778) is behind the first words of the description and cut by the screen edge. A medal fragment peeks under the BATTLE card. | L182 |
| M4 | **Two left edges.** Header text at x 121; cards at 61. | `zaHeader` L163, `layout` L409 |
| M5 | **Description and Back off by 3 px vertically** (centres 827 vs 824) on the same row. | `hint` L200, `backButton` L216 |
| M6 | **Dead band.** 93 px of empty ground between the card bottoms (734) and the description (827), holding only clip-art fragments. | n/a |
| M7 | **Wrong proportions** against the ref. Cards are 403×622 (0.65:1) against 422×528. The tile column is 551 wide, 37% wider than a card, against roughly equal. | `layout` L409 |
| M8 | **Two radii.** Cards 26 (L392), tiles 21.6 (L436). | n/a |
| M9 | **Tile glyphs too faint and small.** Outline glyphs at 16% alpha and 60% of tile height, fully inside the tile. The ref uses filled glyphs at ~tile height, ~30%, cropped by the edge. | L437 |
| M10 | **"Profile / You".** The default name is printed as a cyan sub-label (flow-audit F21). | L438-439 |
| M11 | **Navigation is not spatial.** Down from either card jumps to Profile; Up from Profile jumps to ONLINE; Right from ONLINE always lands on Profile (L414-417, F21). A visible cursor would make this obvious. | n/a |
| M12 | **No press feedback and no exit.** Confirm cuts to the next scene. The header, description and Back have no entrance, so they are simply there while the cards rise. | L427-435 |
| M13 | **The empty top-right slot** is where Z-A puts its primary bar. flow-audit R11 puts Quick battle there. | n/a |
| M14 | **Soft art.** The 256 px HOME renders are drawn at 242-250 px (≈310 device px). At the larger hero sizes below they would be visibly blurry. | L397-398 |

### 4c. Redesign (the Link Play screen, measured)

```
x→ 0  48 96                518 540                962 988                          1440 1488 1536
 44   POKEARENA ◣3D▷   (zaLogo k = 0.4: cap 44-66, ≈270u wide)
115                                                       ▶┌[▶]│ Quick battle · vs Blue (Normal) ┐  1118-1440 × 115-156
 85        ▲ hero art may rise to y≈85
180       ┌─────V──────────┐   ┌────────────────────┐   ┌───────────────────────────────┐
          │  (hero breaks  │   │  (hero breaks      │   │ Profile                  ▓▓▓▓ │ 180-337
          │   the top)     │   │   the top)         │   └───────────────────────────────┘
          │                │   │                    │   ┌───────────────────────────────┐
          │ [trainer bust] │   │ [trainer bust]     │   │ Team Builder             ▓▓▓▓ │ 366-523
          │                │   │                    │   └───────────────────────────────┘
437/471   │      CPU       │   │      ONLINE        │   ┌───────────────────────────────┐
          │    BATTLES     │   │      BATTLES       │   │ Settings                 ▓▓▓▓ │ 551-708
496       │ VS 17 TRAINERS │   │ PUBLIC LOBBY · CODE│   └───────────────────────────────┘
708       └────────────────┘   └────────────────────┘
754  ─────────────────────────── Fight a CPU trainer in a real-time arena battle. ───────────────────────────
830                                                                              [Esc] Back ━━━━━━━━
```

(Title baselines 437/471 and the sub at 496 are card-relative: card top 180 + those values.)

| Piece | Geometry (u) | Look |
|---|---|---|
| Header | `zaLogo(X(96), Y(44), 0.4u, …)`, no glyph | Brand lockup in place of "MAIN MENU" |
| Quick battle (only when `STORE 'setup'` exists) | 1118, 115, 322×41, r 4 | Flat `#1fd9ff`. White disc (r 12u) at x+22u with ink `ph-fill-play`. 1.5u divider at x+44u. "Quick battle · vs Blue (Normal)" in `ZABody` 18u, ink `#062039`. Selected: lime chevron at its left edge (tip x 1114) plus a 2u white inner stroke |
| Cards | x 96 and 540, y 180, 422×528, r 20 | Unlit: `#0d2f5e → #0a1c40` at 0.94. Lit: crossfade to `#2f86dc → #3fc6f2`, plus a bottom glow `rgba(160,240,255,0.5)` (radius 0.7w at 0.5w, 0.9h). No stroke, no glow, **frame never scales** |
| Card art | Clip: sides and bottom of the card, top open to −0.3h | Back to front: hero Pokémon (breaks the top by 40-70u), trainer bust (cut edge below the card bottom), partner Pokémon (≤ half the hero's size, never over the trainer's face). Art scales 1.00 → 1.04 about the card's bottom centre when lit |
| Card title | baselines y+437 / y+471, centred | `ZADisp` 36u white, tracking 0.72u, shadow `rgba(1,22,51,0.55)` blur 10u. Sub at y+496: `ZADisp` 14u, tracking 3.5u, white 50%. Bottom shade `rgba(3,16,40,0)` → `0.55` over the last 40% |
| Card copy | n/a | "CPU / BATTLES" + `VS ${TRAINERS.length} TRAINERS`; "ONLINE / BATTLES" + "PUBLIC LOBBY · PRIVATE CODE". Same rhythm as "RANKED / BATTLES" + "Z-A BATTLE CLUB" |
| Tiles | x 988, rows 180 / 366 / 551, 452×157, r 20 | `rgba(5,22,54,0.62)`, no border. Lit: `#2f86dc → #3fc6f2` at 0.95. Label `ZABody` 26u at x+24u, centred (−11u with a sub line). Sub (the profile name, only when set) `ZABodyR` 18u at 65%. Text shadow `rgba(1,22,51,0.45)` blur 6u |
| Tile glyph | Centre (x + w − 0.42h, y + 0.58h), size = h, clipped by the tile | Fill glyphs: `ph-fill-identification-card`, `ph-fill-users-three`, `ph-fill-gear-six`. White at 0.26, 0.42 when lit. Leans 6u left when lit |
| Cursor | Cards: tip (card centre x, y+12), down, 45u. Tiles: tip (x+12, row centre), right, 45u | `zaCursor` |
| Description | `zaDesc(desc, X(768), Y(754), X(96), X(1440), u)` | Hairlines to the content edges |
| Back | `backButton` (§2.4), y 830 | Glyph + "Back" + lime bar to the edge |

**Card art table** (`ZA_MENU_CARDS`; boxes in card units: `x`, `y` = top-left as fractions of w and h, `s` = box side as a fraction of w).

Starting values only. Tune with a debug outline of each box, against a capture cropped next to the ref at the same scale.

| Card | Hero | Trainer | Partner |
|---|---|---|---|
| BATTLE | `charizard` x 0.28, y −0.30, s 0.95 | `profileAvatar()` x −0.06, y 0.30, s 1.02 | `pikachu` x 0.60, y 0.33, s 0.42 |
| ONLINE | `gyarados` x 0.22, y −0.12, s 0.98 | `blue` x 0.02, y 0.30, s 1.00 | `lapras` x 0.56, y 0.30, s 0.50 |

Checks for the tuning: the HOME render alpha boxes are Charizard y 61-252/256, Gyarados 5-252, Pikachu 28-228, Lapras 35-253. Trainer busts are 512² with the cap touching the top.

**Key art.** At these sizes the 256 px webp sources upscale 2× on a 1.25-DPR screen. Two options:
- Ship 512 px versions of the four species as `public/assets/hd/menu/<id>.webp`, i.e. the original PokeAPI HOME PNG size; or
- (better) render them with `bake.html` / `src/bake.ts` from the game's own 3D models in a battle pose, at 1024², using the toon look. The same tool can bake the Masters trainers full-body for the cards.

`zaMenuArt(id)` returns that image, or falls back to `portrait(id)`.

**Motion** (t = since the visit started; all timestamped):

| t / event | Element | Motion |
|---|---|---|
| 0-0.20 | header lockup | Alpha 0 → 1, x −16u → 0 (easeOutCubic). Skipped when arriving from the title: the logo has just morphed into place |
| 0.04 / 0.11 | card 1 / card 2 frames | Alpha 0 → 1, y +24u → 0, 320 ms easeOutCubic |
| 0.10 / 0.17 | card art | y +40u → 0, scale 0.96 → 1, 340 ms easeOutBack(1.2): the art pops out of its frame |
| 0.12 | Quick battle bar | Alpha, x +40u → 0, 280 ms |
| 0.15 / 0.21 / 0.27 | tiles | Alpha, x +40u → 0, 280 ms. Glyphs travel an extra 20u (parallax) |
| 0.30-0.56 | description | Hairlines draw outward from the text (`grow`), text alpha over 200 ms |
| 0.32 | Back | Alpha over 220 ms |
| 0.38 | cursor | Pops: scale 0.6 → 1 and alpha, 180 ms easeOutBack |
| select | cursor | Re-pops at the target: 140 ms easeOutBack, travelling 6u along its pointing axis. The old one is gone the same frame |
| select | lit fill | `lit += (on − lit)·(1 − e^(−dt/0.06))` (≈160 ms). Art scale 1 → 1.04; tile glyph alpha and lean |
| select | description | New text fades in over 120 ms from y+6u |
| idle | cursor | Bobs 3u along its axis, 1.2 s period (sine) |
| idle | lit card art | y ±2u, 3.2 s period |
| confirm | lit item | Dips to 0.97 and back over 120 ms (sine); confirm sound |
| confirm, 40-200 ms | whole menu | Alpha → 0, x → −32u (easeInCubic), then `setScene`. Back slides +32u instead, and the title's logo grows out of the header (§3c `morph`) |

### 4d. Code changes

1. **Items** (override after `MenuScene` in za-theme.js; `ui.js` L150-158 stays as generated):

   ```js
   { const items0 = MenuScene.items;
     MenuScene.items = function () {
       const it = items0.call(this), n = profileName(); it[2].value = /^you$/i.test(n) ? '' : n;   // no "Profile / You" (F21)
       const sv = STORE.get('setup', null);
       if (sv) { const tr = TRAINERS[clamp(sv.opp | 0, 0, TRAINERS.length - 1)], tier = sv.diff ? DIFFS[sv.diff] : tr.difficulty;
         it.push({ label: 'Quick battle', sub: `vs ${tr.name} (${tier[0].toUpperCase() + tier.slice(1)})`, desc: `Fight ${tr.title} ${tr.name} again with your last setup.`, act: zaQuickBattle }); }
       return it;
     };
   }
   function zaQuickBattle() {   // flow-audit R11: go() indexes savedTeams() directly, so clamp first
     const st = SetupScene.st; Object.assign(st, STORE.get('setup', {}), { sel: 0 });
     st.team = clamp(st.team | 0, 0, savedTeams().length - 1); st.lead = clamp(st.lead | 0, 0, savedTeams()[st.team].mons.length - 1); SetupScene.go();
   }
   ```

2. **Update** (replaces L412-421): spatial navigation, plus confirm and back routed through the exit.

   ```js
   MenuScene.update = function () {
     const st = this.st, items = this.items(), qb = items.length > 5 ? 5 : -1, d = INPUT.menu, s0 = st.sel;
     if (st.leave) return;   // the exit is playing; draw finishes it
     st.row = st.row || 2;   // the last tile row, so Right from ONLINE returns to it
     if (d === 'left') st.sel = st.sel <= 1 ? 0 : 1;
     else if (d === 'right') st.sel = st.sel === 0 ? 1 : st.sel === 1 ? st.row : st.sel;
     else if (d === 'up') st.sel = st.sel === 2 && qb > 0 ? qb : st.sel === 3 || st.sel === 4 ? st.sel - 1 : st.sel;
     else if (d === 'down') st.sel = st.sel === qb ? 2 : st.sel === 2 || st.sel === 3 ? st.sel + 1 : st.sel;
     if (st.sel >= 2 && st.sel <= 4) st.row = st.sel;
     if (st.sel !== s0) uiBlip(600, 0.03);
     if (okHit() && items[st.sel].act) zaMenuGo(st, items[st.sel].act, -1);
     if (backHit()) zaMenuGo(st, () => { ZA.from = 'menu'; setScene(TitleScene); }, 1);
   };
   function zaMenuGo(st, fn, dir) { if (st.leave) return; uiBlip(dir < 0 ? 880 : 600, 0.05); st.leave = { t0: performance.now(), fn, dir }; }
   ```

3. **Draw** (replaces `zaCard` L389-407, `MenuScene.layout` L408-411 and `MenuScene.draw` L422-444).

   Constants:

   ```js
   const ZA_MENU = { cardX: [96, 540], cardY: 180, cardW: 422, cardH: 528, tileX: 988, tileW: 452, tileH: 157, tileY: [180, 366, 551], qb: [1118, 115, 322, 41] };
   const ZA_MENU_CARDS = [
     { title: ['CPU', 'BATTLES'], sub: () => `VS ${TRAINERS.length} TRAINERS`, art: [{ mon: 'charizard', x: 0.28, y: -0.30, s: 0.95 }, { trainer: 'me', x: -0.06, y: 0.30, s: 1.02 }, { mon: 'pikachu', x: 0.60, y: 0.33, s: 0.42 }] },
     { title: ['ONLINE', 'BATTLES'], sub: () => 'PUBLIC LOBBY \u00B7 PRIVATE CODE', art: [{ mon: 'gyarados', x: 0.22, y: -0.12, s: 0.98 }, { trainer: 'blue', x: 0.02, y: 0.30, s: 1.00 }, { mon: 'lapras', x: 0.56, y: 0.30, s: 0.50 }] },
   ];
   const ZA_TILE_GLYPH = { 2: 'ph-fill-identification-card', 3: 'ph-fill-users-three', 4: 'ph-fill-gear-six' };
   ```

   `MenuScene.draw` outline, in this order:
   - **Compact first.** `if (zaC()) return zaMenuCompact.call(this);`. That is today's L422-444 body with three changes: the cursor in place of `glow`, frames that never scale, and the new card colours.
   - **Visit start.** When `st._n !== ZA.sceneN`, reset `_born`, `lit = []`, `cur`, `leave`. Set `fromTitle = (ZA.from === 'title')`, then `ZA.from = null`.
   - **Timing.** `dt` from `st._last`. Use `E(delay, dur, f)` for entrance curves.
   - **Exit.** When `st.leave`, compute `L = ZA.eIn((now − t0 − 40) / 160)`. At `L ≥ 1`, call `fn()` and return. Otherwise wrap everything in `globalAlpha = 1 − L` and `translate(dir · 32u · L, 0)`.
   - **Lit values.** Update `st.lit[i]` for i = 0…5 with `1 − exp(−dt/0.06)`.
   - **Ground and header.** `bgFill()`, then `zaLogo(X(96) − 16u·(1−e), Y(44), 0.4u, 9, { a: e, kicker: 0 })`.
   - **Cards.** For each card: `hot(card rect, { hover, click: zaMenuGo(…, −1) })`, then `zaCard(...)`, which draws:
     1. the unlit body;
     2. the lit body at `globalAlpha = lit` with the bottom glow;
     3. the art clipped by `ctx.roundRect(x, y − 0.3h, w, 1.3h, [0, 0, r, r])`, scaled `1 + 0.04·ease(lit)` about (x + w/2, y + h);
     4. the bottom shade, clipped to the card;
     5. the two title lines and the sub.
   - **Tiles.** Body, lit body, the clipped glyph (`ZI.draw(ctx, ZA_TILE_GLYPH[i], x + w − 0.42h − 6u·lit, y + 0.58h, h, '#fff', 0.26 + 0.16·lit)`), then the label and sub.
   - **Quick battle bar**, if `items[5]`.
   - **Cursor.**
     - Target: card → `{ X(cardX + 211), Y(192), 'down' }`; tile → `{ X(1000), Y(tileY + 78.5), 'right' }`; bar → `{ X(1114), Y(135.5), 'right' }`.
     - When `st.cur.i !== st.sel`, re-arm with `t0 = now`.
     - `cp = ZA.eBack((now − t0)/140)`, `bob = 3u·ZA.breathe(T, 1.2)`.
     - Call `zaCursor(tx + along, ty, dir, 45u·(0.6 + 0.4·cp), E(0.38, 0.18)·cp)`.
   - **Description.** `zaDesc(it.desc || ZA_DESC[it.label], X(768), Y(754), X(96), X(1440), u, a, grow)`.
   - **Back.** `ZA.descNow = ''; backButton(() => zaMenuGo(st, () => { ZA.from = 'menu'; setScene(TitleScene); }, 1))`.
   - Remove the `hint('')` call: the description is drawn above.

4. Delete `zaLineIcon`/`ZA_LINE` (only the old ground and old tiles used them) and `zaCard`'s `zaSplash` call. `zaGlass`'s `glow` stays for other screens until R1 reaches them.

5. **Copy** (`ZA_DESC`, L192-198):
   - Profile: 'Your name, portrait and 3D trainer.'
   - Settings: 'Camera, audio, controls and credits.'
   - The other lines are already good.

---

## 5. Credits

### 5a. What reads as generic

- **A dead page dressed with clip-art.** Four short sections fill the top-left 40%. The other 60% is the hatch plus four big faint glyphs (medal, gift, trophy, sword), which become the page's main "content".
- **Neon kickers and one weight.**
  - Section heads are `ZA.cyan` `#7ff6ff` tracked caps (L475): the accent used as a heading colour.
  - The prose is rounded 800 at 17.3 px, the same weight as every label (L476-478).
- **Run-on "·" lists** instead of entries.
- **Developer copy**: "Full list with links: assets/ui/icons/CREDITS.txt and the CREDITS files beside the models." That is a repo path shown to players, and there are no links.

### 5b. Polish defects

| # | Defect | Where |
|---|---|---|
| C1 | Content y 130-342; 522 px of empty ground below it | `CreditsScene.draw` L471-479 |
| C2 | Background glyphs are the largest shapes on the page (medal 242 px, gift 294 px) | L182 |
| C3 | Measure: the "MODELS (CC BY)" line runs 61 → 1201 (≈125 characters); the wrap width is VW − 2x − 20 = 1393 | L472, L477 |
| C4 | Two left edges: body at x 61, header text at x 121 (§4b M4) | n/a |
| C5 | **Incomplete.** Missing items that the shipped CREDITS files already state: the Nintendo / Creatures / GAME FREAK notice and "fan project, not for sale" (`public/CREDITS.txt`), Pokémon Masters EX trainer models and the Quaternius animation libraries (`public/trainers/CREDITS.txt`), the SwSh/LGPE game rips, the Mega symbol source, the fonts, three.js, three.quarks, PeerJS, `@pkmn/dex` data, and the PMDCollab particles and sounds. `public/CREDITS.txt` even says what the in-game screen should list | `ZA_CREDITS` L461-466 |
| C6 | Header glyph is the `list-bullets` fallback in a ring | `ZA_HEAD` L161 |
| C7 | `okHit()` exits Credits (L469): A/Enter, "select", leaves the page | n/a |
| C8 | `st.off` is declared and unused; longer content would run off the bottom | L468 |

### 5c. Redesign: the Rewards list (`za_tm.jpg`) on the teal ground

```
x→ 0  48 96                                    700 760                                    1440 1488
 55  [≡] CREDITS                                (zaHeader, glyph ph-scroll)
132  ▶[■] PokeArena 3D                 ◣GAME▷        ┌ hologram: your trainer render, teal, scanlines ┐
198   [■] Pokémon & music               ◣ © ▷         │ x 820-1280, y 60-500, behind the card           │
264   [■] 3D trainers                   ◣ © ▷         └────────────────────────────────────────────────┘
330   [■] Arena models                  ◣CC BY▷
380                                                  ┌─ ■ Pokémon & music ─────────────────── [■ ©] ┐  white strip 56u
396   [■] Free 3D assets                ◣CC0▷        │ Pokémon, their names, models, cries and music │
462   [■] Icons                         ◣CC BY·MIT▷  │ are © Nintendo / Creatures Inc. / GAME FREAK  │  body ZABodyR 22u / 32u
528   [■] Fonts                         ◣OFL▷        │ inc. / The Pokémon Company. …                 │
594   [■] Built with                    ◣MIT▷        ├─ Links: poly.pizza · quaternius.com ─────────┤  footer 40u
708                                                  └──────────────────────────────────────────────┘
754  ──────────── Fan-made and non-commercial. Pokémon © Nintendo / Creatures / GAME FREAK. ────────────
830                                                                              [Esc] Back ━━━━━━━━
```

| Piece | Geometry (u) | Look |
|---|---|---|
| Ground | n/a | `zaBg('list')` (teal) |
| Rows | x 96, w 604, h 56, pitch 66, first y 132; 8 rows end at 650 | Unselected: `rgba(255,255,255,0.10)`, r 8, white text, icon square `rgba(255,255,255,0.14)` 40u at x+8u with the fill glyph 24u white 85%, tag pennant mint at 55%. Selected: `#fefefe` slab with a **slanted right edge** (top-right at w+12u, bottom-right at w+24u), icon square `#e9eef2`, glyph and label `#2e2d32`, opaque mint tag, lime chevron tip at x+10u |
| Row text | Label at x+60u | `ZABody` 24u. Tag: `ZADisp` 12u, tracking 1.5u, white, in a 22u pennant right-aligned 16u from the row end |
| Card | x 760, y 380, w 680, h 328 | Header strip `#fefefe` 56u (r 10 top): glyph 26u + name `ZABody` 26u `#2e2d32`. Licence chip at the right: navy `#1c2a44` with a mint square holding the glyph and a white `ZADisp` 13u label (the "WATER" chip idiom). Body `rgba(255,255,255,0.14)`, padding 24u, `ZABodyR` 22u white, 32u leading, wrapped to 632u (≈60 characters). Footer `rgba(1,40,60,0.28)` 40u, `ZABodyR` 16u white 75% |
| Hologram (optional, S) | 460u square, x 820, y 60 | `img(avatarById(profileAvatar()).file)` tinted `#a8f4ff` (cached `source-in`), alpha 0.22, 1.5u gaps every 3u (cached `destination-out`), 2u glow `rgba(168,244,255,0.35)`. This is za_tm's hologram, made from the player's own art |
| Fine print | `zaDesc(…, Y(754))` | The fan notice, always visible |
| Back | §2.4 | n/a |

**Content** (`ZA_CREDITS`; the wording comes from the shipped CREDITS files; ask the user for the author line):

| Row | Tag | Glyph | Lines |
|---|---|---|---|
| PokeArena 3D | GAME | heart | "A real-time 3D Pokémon arena battler." · "Made by <credit line, ask the user>." · "Built on PokeArena, the 2D original." |
| Pokémon & music | © | music-notes | "Pokémon, their names, models, cries and music are © Nintendo / Creatures Inc. / GAME FREAK inc. / The Pokémon Company." · "Fan-made and non-commercial; not affiliated with or endorsed by them." · "Portraits: Pokémon HOME renders via the PokeAPI sprites repository." · "Mega Evolution symbol via Bulbapedia." |
| 3D trainers | © | person-simple-run | "Pokémon Masters EX trainer models © DeNA / The Pokémon Company / Nintendo / Creatures / GAME FREAK; fan rips shared on The Models Resource, textures converted by Klohinx using jugol's tool." · "Avatars rendered from the Let's Go Pikachu / Eevee trainer models." · "Animations: Universal Animation Library 1 and 2 by Quaternius (CC0)." |
| Arena models | CC BY | tree | "Fountain" by Poly by Google · "Parasol" by Zsky · "Red/White Beach Umbrella" and "Orange Chaise Lounge Chair" by S. Paul Michael, via Poly Pizza. Battle maps and props from Let's Go and Sword / Shield, © Nintendo / Creatures / GAME FREAK. Footer: "Links: poly.pizza" |
| Free 3D assets | CC0 | cube | Quaternius (Downtown City, Medieval Village and Stylized Nature MegaKits; street props) · Kay Lousberg / KayKit (Post Lantern, Iron Fence) · iPoly3D (Transmission Tower, Crystals) · Voxel_dev (Wooden Log). Footer: "quaternius.com · kaylousberg.com" |
| Icons | CC BY · MIT | star | game-icons.net by Lorc, Carl Olsen, sbed and Delapouite (CC BY 3.0) · Phosphor Icons (MIT) · Pokémon type icons by duiker101 |
| Fonts | OFL | text-aa | M PLUS Rounded 1c · Barlow / Barlow Semi Condensed · Archivo (or the chosen display face) |
| Built with | MIT | code | three.js · three.quarks · PeerJS · battle data from `@pkmn/dex` (Pokémon Showdown data) · move particles and sounds from PMDCollab (credits per PMDCollab). Verify the licence wording before shipping |

**Motion:**

| t / event | Element | Motion |
|---|---|---|
| entrance | rows | x −32u → 0 and alpha, 240 ms easeOutCubic, 40 ms stagger |
| 0.12 | card | y +24u → 0, 300 ms |
| 0.20 | hologram | Alpha 0 → 0.22 over 400 ms while a clip rect sweeps top → bottom: a scan-in |
| 0.30 | fine-print hairlines | Grow outward |
| select | row slab and cursor | Pop at the new row (cursor 140 ms easeOutBack) |
| select | card content | Old text alpha → 0 in 80 ms; new text in over 160 ms from y+8u. The strip and the chip swap instantly |
| scroll | rows | If rows ever exceed 8: a wheel list. The selected row stays at the 3rd slot, the others slide 66u per step over 140 ms easeOutCubic, and teal ▲▼ cues (14×8u, `#1ce1b6`) appear above and below the slab, as in the ref |

### 5d. Code changes

1. **Data and scene.** Replace `ZA_CREDITS` (L461-466) with the table above as `{ name, tag, glyph, lines: [...], foot }`. Replace `CreditsScene` (L467-482) with:

   ```js
   const CreditsScene = {
     back: null, st: { sel: 0 },
     update() {
       const st = this.st, n = ZA_CREDITS.length;
       if (INPUT.menu === 'up') { st.sel = (st.sel + n - 1) % n; uiBlip(600, 0.03); }
       if (INPUT.menu === 'down') { st.sel = (st.sel + 1) % n; uiBlip(600, 0.03); }
       if (backHit()) setScene(this.back || SettingsScene);   // A / Enter no longer leaves the page (C7)
     },
     draw() {
       if (zaC()) return zaCreditsCompact.call(this);   // phones: rows, with the card under the selected row
       zaBg('list'); const F = zaFrame(), u = F.u, st = this.st, now = performance.now();
       if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.cS = st.sel; st.cT = now; }
       const T = (now - st._born) / 1000, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur);
       zaHeader('CREDITS');
       zaHologram(F, E(0.2, 0.4));
       ZA_CREDITS.forEach((c, i) => zaCreditRow(F, i, c, i === st.sel, E(i * 0.04, 0.24)));
       if (st.cS !== st.sel) { st.cS = st.sel; st.cT = now; }
       zaCreditCard(F, ZA_CREDITS[st.sel], E(0.12, 0.3), ZA.c01((now - st.cT) / 160));
       zaDesc('Fan-made and non-commercial. Pok\u00E9mon \u00A9 Nintendo / Creatures / GAME FREAK.', F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.26));
       ZA.descNow = ''; backButton(() => setScene(this.back || SettingsScene));
     },
   };
   ```

2. **`zaCreditRow(F, i, c, on, e)`.**
   - `hot(row, { hover: sel = i, click: sel = i, wheel: d => sel = clamp(sel + d, …) })`.
   - The slab: a slanted polygon when `on`, else `roundRect`.
   - Icon square, glyph, label, then the pennant tag via `zaPennant`.
   - When `on`, `zaCursor(x + 10u, y + h/2, 'right', 40u, e)`.

3. **`zaCreditCard(F, c, e, swap)`.**
   - Header strip with `roundRect(..., [10u, 10u, 0, 0])`, body, footer.
   - Body lines wrap with a new `zaWrapB(s, x, y, w, size, lead, maxLines)`. It is a copy of `zaWrap` (L1179-1183) that uses `ZA.fBR(size)` and plain `fillText`, so there is no stroke.
   - `swap` drives the 80/160 ms content crossfade.

4. **`zaHologram(F, a)`.** Cache the tinted, scan-lined avatar per avatar id and size in one offscreen canvas; draw it with `globalAlpha = 0.22·a`.

5. **`ZA_HEAD`:** add `[/credit/i, 'scroll']`. The Settings row label "Credits" stays (L451).

---

## 6. Transitions between the three screens

| From → to | What the player sees |
|---|---|
| Page load → title | The CSS ground and boot wordmark (§2.3) match the title's first frame. The logo stamps in over the ground. The 3D bout arrives later through the band splash, never through black |
| Title → menu | Prompt pops. Logo shrinks into the header (280 ms). The menu ground fades in under it. Then cards rise and tiles slide in (§4c). One continuous move |
| Menu → Battle setup / Online / Profile / Teams / Settings | Item press dip, then the menu exits left 32u (160 ms). The next screen's existing entrance plays (`drawMenu` rows already slide in, L317-323) |
| Sub-screen → menu (Back) | Today the forward entrance replays. Target: the menu enters from the right (x −40u → 0 mirrored); keep the forward version until R16 adds direction |
| Menu → title (Back) | The menu exits right. The header lockup grows into the title logo (`morph`). Ground first; the bout arrives with the next splash |
| Settings → Credits → back | Credits' rows slide in from the left; Back returns to Settings with its rows |

---

## 7. Verification

Captures: 1536×864 (the harness default, saved at 1920×1080 device px), plus 1920×1080 and 1280×720 CSS. Frame-step as in the testing memory note.

**Title**
- Frame 1 after `BOOT`: under 5% of pixels darker than L* 5, and the logo, prompt and ground are present.
- Throttle to "Slow 4G" and reload: no frame of the page or the title is all black or all white. Record it.
- Capture `close` at 0.15 s, `card` at 0.2 / 0.9 / 1.7 s, `go` at 0.15 s, `play`, and `leave` at 0.14 s.
  - The marquee caps straddle the band edge.
  - No full-frame flash.
  - The logo sits above every fade.
- Mouse: click Back on the main menu → the title shows and stays. Click again → the menu.
- `prefers-reduced-motion`: no drift, no swoop, fades only.

**Menu**
- Exactly one lime cursor on every capture, for each of the 6 selections, with the mouse and with a pad.
- The top y of both cards and the first tile are equal within 1 px. The bottom y of both cards and the last tile are equal within 1 px, whichever item is selected.
- The card title baselines are equal across the two cards.
- Description hairlines end at x 96 and 1440 (±1 px). The description centre is 754, Back 830, and the lime bar reaches x = VW.
- No background glyph intersects any widget rect (there are none left).
- Ground samples:
  - (0.9W, 0.05H): hue 185-200;
  - (0.1W, 0.95H): hue 185-200;
  - (0.5W, 0.5H): L* < 20.
- Card art: the hero's top is 40-70u above the card top; no trainer cut edge is visible; no partner covers a trainer face. Crop BATTLE next to `za_za-clubmenu.jpg` at the same scale.
- Navigation: Down on either card does nothing; Up on Profile goes to Quick battle (or stays); Right from ONLINE returns to the last tile row.

**Credits**
- All 8 rows visible, the card filled; no line longer than 640u.
- Every item in `public/CREDITS.txt` and `public/trainers/CREDITS.txt` appears.
- A/Enter does not leave; Esc / B / Back do.

---

## 8. Open questions for the user

1. **Display face.** Archivo Expanded 800 against Unbounded 700, decided by the overlay test on the two ref crops (R2 lists more).
2. **Credit line.** The exact author name for the "PokeArena 3D" row.
3. **Music.** Track sources for `public/assets/music/flower-man.mp3` and the PMD tracks, if they should be named individually.
4. **Quick battle.** Hidden until the first fight (this doc), or shown from first run with the R2 defaults (flow-audit R11)?
5. **Key art.** Is baking the four menu Pokémon and two full-body trainers with `bake.html` acceptable? It is the user's own pipeline, run by them; no downloads.
