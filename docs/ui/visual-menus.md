# Visual review, menus: Online, Profile, 3D trainer, Settings, Controls

Written 2026-12-24 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named. They will drift as the file changes.

**Inputs**
- **Captures.** `reports/ui-audit/06-online.png`, `07-profile.png`, `08-trainer-picker.png`, `09-settings.png`, `10-controls.png`.
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is CSS px at 1536×864** (device px ÷ 1.25). `u` is the kit's frame scale (visual-front §2.1): "220u" is 220 px at 1536×864 and 275 px at 1920×1080 CSS.
- **Z-A refs.** All seven in `tools/src/research/za-refs/` (640×360), cropped and upscaled ×3 to read tags, chips and glyphs.
  - None of the seven shows an options, profile or controls screen. Those designs are built from idioms the refs do show: za_tm's list + detail card + tabs, and Link Play's cards + tiles + description + Back. Anything that goes further is marked **(extrapolated)**.
- **Code.**
  - za-theme.js: L19-189 (tokens, `text`, `zaHeader`, ground), L199-258 (`hint`, `backButton`, `panel`, `avatarTile`), L306-343 (`drawMenu`), L446-460 (Settings), L836-865 (Controls), L899-908 (`zaBtn`), L1416-1569 (Profile phone, `TrainerScene`, the Profile wrapper, Online phone), L1572-1614 (Wait, Status, overlay).
  - `public/ui/online.js` L192-418 (`uiBtn`, `uiNav`, `panel`, `layout`, `spinner`, `StatusScene`, `WaitScene`, `OnlineScene`).
  - `public/ui/ui.js` L164-296 (`settingsItems`, `SettingsScene`, `profileChip`, `ProfileScene`, `ControlsScene`).
  - `public/ui/core.js` L114-186 (`KEYS`, `MOUSE`, `INPUT`, `TABL`/`TABR`).
  - `src/battle/stage.ts` (the turntable), `src/battle/trainer.ts` L12-90, `src/game/input.ts` L33-66.
- **Builds on** (same tokens and helpers, no contradictions intended):
  - `visual-front.md` §2, the kit: `zaFrame`, tokens, the `ZADisp` / `ZABody` / `ZABodyR` faces, `zaBg('link' | 'list')`, `zaCursor`, `zaPennant`, `zaDesc`, `backButton`, `zaHeader`, `zaMenuGo`, motion rules.
  - `visual-prebattle.md` §2 and §3d: `zaPrompts`, `zaBust`, `zaBustBlank`, `zaRow`, `zaPrimaryBar`, the `drawMenu` placement hook.
  - `visual-builder.md` §2-3: `slabD` / `chip` / `cue` / `sqW` tokens, `zaDt`, `zaFit`, `zaSlabPath`, `zaPastel`, `zaCues`, the states table (§2.4), `zaTabs`, the message line (§3d step 9), the Stage backdrop (§4e).
  - `vibecoded-tells.md` R1, R6, R7, R10, R11, R12, R16, R17.
  - `docs/customiser/rip-sources.md` §5: the customiser UI lands in `TrainerScene`, so the 3D trainer layout below is built to host its slot tabs.

**House rules kept.** `ui.js`, `core.js` and `online.js` are not edited. They are overridden from `za-theme.js`, as the theme already does. 3D changes go in `src/`.

---

## 0. Verdict and order of work

These five secondary screens are where the theme reads most like a generic web app. Each one copies a stock component instead of a Z-A screen:

| Screen | Reads as | Z-A idiom it should be |
|---|---|---|
| Online | An admin dashboard: four bordered glass panels, each with a caps kicker and a cyan underline. Every action is the same pale button. Glass in glass. An 8-square web spinner | **Link Play itself** (`za_za-clubmenu.jpg` *is* Z-A's online hub): two art cards, borderless tiles, one flat accent bar |
| Profile | A web form (label, text input with a focus ring, helper text, character counter, an EDIT NAME button that opens `window.prompt`) beside a 10×7 image picker that is 58% empty and has a scrollbar with nothing to scroll | A Link Play card for *you* (the bust breaking out of the frame) + a full-bleed portrait grid, under za_tm tabs |
| 3D trainer | A default three.js scene (flat sky `#4f9fd8`, green toon disc `#6fa456`) in a bordered box, eight identical caps buttons for animation names, and a condensed-italic outlined name | A pastel studio stage + a za_tm list + one primary bar |
| Settings | One centred column of identical rounded rectangles on empty ground; neon glow + scale on the selection; values as `‹ 5 ›` text | za_tm list (sections, white slab, lime cursor) + a detail card that shows the value (extrapolated) |
| Controls | A zebra spreadsheet with three arbitrary header colours, both devices always shown, and gold/pink sentences under it | Device tabs + a drawing of the device that lights up as you press (extrapolated) |

**Polish slips the user will catch:**
- Five sibling screens use five different left edges: header text at 121, content at 89 (Online, Profile), 61 (3D trainer), 361 (Settings) and 92 (Controls).
- Online and Profile panels end at y 798, 3 px above Back's top edge (801).
- Three screens show "Esc back" twice: a prose pill at the bottom centre and Back at the bottom right.
- The 3D stage's hole is a rectangle under a rounded frame, so green and sky corners leak outside the frame.
- Profile draws a 12×568 scrollbar track with no thumb.
- Settings' selected row grows 14 px wider than its column.
- On Controls, Move 1 and Move 2 show near-identical mouse glyphs, and Tab shows as `→|`.

**The fix is the same kit the other reviews use, applied to five more screens.** Online becomes Link Play. Profile and the 3D trainer become one tabbed screen. Settings and Controls become za_tm list + detail screens. One lime cursor, one white slab, no glow, no scale, no prose prompts.

| Phase | Work | Effort |
|---|---|---|
| P0 | Kill duplicate and prose prompts (§2.6). Clip the 3D hole and drop the grass (§5d.1-2). Drop the empty scrollbar (§4d). Rename "Mouse sensitivity" (it scales the stick too). Requires nothing new | S |
| P1 | Kit adoption on all five: frame at 96u, ground without clip-art, header/tabs, description at 754, Back at 830, `uiBtn` override with the R1 selection (§2) | M |
| P2 | Online rebuild (§3). Profile + 3D trainer tabs and layouts (§4, §5) | L |
| P3 | Settings list + detail card (§6). Controls device tabs, schematic, live input (§7) | M-L |
| P4 | Pad text entry without `window.prompt` (§3d.6, §4d.5). Wait/Status screens (§3e) | M |

---

## 1. What Z-A does that these screens need (measured at 1536×864)

The kit tables (visual-front §1, builder §1) cover the ground, header, cards, tiles, Back, the row slab, the pennant and the detail card. These are the extra measurements these five screens rely on:

| Element | Ref | Measured | Used for |
|---|---|---|---|
| Link Play tile | clubmenu | 452×157, r ≈18-20, `rgba(5,22,54,0.62)`, **no border**. Label in the condensed face at x+24. Filled glyph about tile height at ~30% white, **cropped by the tile's right and bottom edges** | Online's right-hand tiles; the "no lobbies" state |
| Link Play card | clubmenu | 422×528, art breaks the top edge by ≈95u, title two lines of wide heavy caps at 83.6% / 89.5% of the height, tracked sub at 93% | Online's Public / Private cards |
| Selection on cards | clubmenu | Lime chevron centred **above** the card, pointing down; the card lit, never scaled | Online cards, Profile grid tiles |
| Tabs | tm | Centred on x 768; L / R caps; wide caps ≈30 px; inactive at ~25-30% white; a mint diamond between; underline 3 px | Profile ↔ 3D trainer; Controls devices |
| Detail card | tm | 615×288 at x 844 → 1459. White header strip 56 tall (glyph, "No. 070", name, a navy type chip right). Translucent body with the description. Darker footer, 98 tall, three columns of label over value | Settings' card (and its footer facts) |
| Row cues | tm | Mint-teal ▲ / ▼ 29×14 above and below the selected slab; ✓ marks at the right end of done rows | Trainer list, lobby list |
| Description | clubmenu | One condensed line at y ≈751, hairlines from the content edges to 17u from the text | Every screen (kit `zaDesc`) |
| Back | clubmenu, tm | White disc glyph + "Back", lime bar to the right edge | Every screen (kit `backButton`) |

**Not in the refs** (stated so nobody "matches" it): text entry, an on-screen keyboard, sliders, toggles and controller diagrams. Those designs use only the ref vocabulary (white slab, pennant, mint fill, navy chip, lime cursor) so they stay in family.

---

## 2. Shared pieces for these screens (after the kit, prebattle §2 and builder §2)

### 2.1 Grid per screen (design frame, ×u)

| Screen | Ground | Header | Content box | Columns |
|---|---|---|---|---|
| Online | `zaBg('link')` | kit `zaHeader('PLAY ONLINE')` | cards y 180-708, tiles y 180-708; quick bar 115-156 | cards x 96-456 and 480-840; tiles x 872-1440 |
| Profile | `zaBg('list')` | `zaTabs` (no top-left header, like Teams) | y 120-720 | card x 96-536; grid x 568-1440 |
| 3D trainer | `zaBg('list')` | `zaTabs` | y 120-720 | stage x 96-856; list x 888-1440 |
| Settings | `zaBg('list')` | kit `zaHeader('SETTINGS')` | y 120-720 | list x 96-656; card x 720-1440 (Setup's grid) |
| Controls | `zaBg('list')` | `zaTabs` | y 120-720 | schematic x 96-856; list x 888-1440 |

On all five, the description is centred at y 754 with hairlines from 96 to 1440, and prompts plus Back sit at y 830 (kit). Nothing is drawn between 720 and 740 except card art breaking out.

Every position and size in this doc's tables and sketches is in the design frame. Convert positions with `F.X()` / `F.Y()` and multiply sizes by `u` (`const F = zaFrame(), u = F.u`), as the kit does.

Link Play ground for the online hub, the teal list ground for everything that is a list or a setting. That matches the kit's split: Menu is link; Setup, Teams and Credits are list.

### 2.2 Tokens

No new colours. These screens use the kit, prebattle and builder tokens only:
- `ZA.lime` cursor; `ZA.accent` one primary bar; `ZA.ink` / `ZA.inkL` / `ZA.inkT` on white;
- `ZA.mint` pennants and toggles; `ZA.cue` ▲▼, ✓ and the busy ring; `ZA.chip` value chips;
- `ZA.slab` (link tiles), `ZA.slabD` (list bodies), `ZA.litA` → `ZA.litB` (lit cards and tiles), `ZA.youA` → `ZA.youB` (your Profile card, as Setup's trainer card).

One addition, for Settings' value text on idle rows (`zaRow` already hard-codes it): `ZA.val = '#bfefff'`.

### 2.3 New helpers

```js
// ---- menus additions (docs/ui/visual-menus.md §2.3)
ZA.val = '#bfefff';

// register a focusable widget for online.js's uiNav (spatial pad/keys) and the mouse; returns its state.
// The scene draws ONE cursor at the end (zaNavCursor), from the focused widget's anchor.
function zaReg(sc, id, x, y, w, h, act, o = {}) {
  const dis = !!o.dis; sc.reg.push({ id, x, y, w, h, act, dis });
  if (!dis) hot(x, y, w, h, { hover: () => { sc.focus = id; }, click: () => { uiBlip(880, 0.05); act(); }, wheel: o.wheel });
  const foc = sc.focus === id && !dis;
  if (foc) sc._cur = o.cur || { x: x + 10 * zaFrame().u, y: y + h / 2, dir: 'right' };
  return { foc, hov: !dis && overRect(x, y, w, h), dis };
}
// the lime cursor for uiNav scenes: pops when the focus changes, bobs 3u along its axis (kit §2.4 / visual-front §4c motion)
function zaNavCursor(sc, a = 1) {
  const c = sc._cur; sc._cur = null; if (!c) return;
  const now = performance.now(), u = zaFrame().u; if (sc._curId !== sc.focus) { sc._curId = sc.focus; sc._curT = now; }
  const p = ZA.eBack((now - sc._curT) / 140), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2);
  zaCursor(c.x - (c.dir === 'right' ? bob : 0), c.y - (c.dir === 'down' ? bob : 0), c.dir, (c.s || 40) * u * (0.6 + 0.4 * p), a * ZA.c01(p * 2));
}

// a loading placeholder row: a faint slab with a soft band sweeping left to right (1.1 s, linear). Static under ZA.calm
function zaSkel(x, y, w, h, u, phase = 0) {
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill(); if (ZA.calm) return;
  const k = ((performance.now() / 1000 + phase) % 1.1) / 1.1, bx = x - 140 * u + k * (w + 280 * u), g = ctx.createLinearGradient(bx - 70 * u, 0, bx + 70 * u, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save(); zaRR(x, y, w, h, 8 * u); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
}

// on/off switch, 56×28u at (x, y): mint track when on, white knob. k = 0..1 (the caller eases it over 160 ms)
function zaToggle(x, y, k, onWhite, u) {
  const w = 56 * u, h = 28 * u, r = h / 2;
  zaRR(x, y, w, h, r); ctx.fillStyle = onWhite ? 'rgba(46,45,50,0.18)' : 'rgba(255,255,255,0.22)'; ctx.fill();
  if (k > 0) { ctx.save(); ctx.globalAlpha *= k; zaRR(x, y, w, h, r); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); }
  const kx = x + r + (w - h) * ZA.eInOut(k); ctx.beginPath(); ctx.arc(kx, y + r, r - 3 * u, 0, 6.283); ctx.fillStyle = '#fefefe'; ctx.fill();
  if (k > 0.5) ZI.draw(ctx, 'ph-check', kx, y + r, 12 * u, ZA.ink, (k - 0.5) * 2);
}

// a 0..10 meter, right edge xr, centred on cy. Returns its width. seg = [w, h, gap] in u
function zaMeter(xr, cy, n, onWhite, u, seg = [14, 20, 4]) {
  const [sw, sh, sg] = seg.map(v => v * u), w = 10 * sw + 9 * sg, x0 = xr - w;
  for (let i = 0; i < 10; i++) {
    zaRR(x0 + i * (sw + sg), cy - sh / 2, sw, sh, 2 * u);
    ctx.fillStyle = i < n ? (onWhite ? ZA.inkT : ZA.val) : (onWhite ? 'rgba(46,45,50,0.14)' : 'rgba(255,255,255,0.20)'); ctx.fill();
  }
  return w;
}

// za_tm's detail card: white header strip (glyph, title, chip), slabD body, darker footer of label-over-value columns
// o = { glyph, title, chip, cols: [[label, value], ...], body: (x, y, w, h) => {} }
function zaInfoCard(x, y, w, h, o, u) {
  const sh = 56 * u, fh = o.cols ? 104 * u : 0, r = 14 * u;
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [r, r, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, h - sh - fh, fh ? 0 : [0, 0, r, r]); ctx.fillStyle = ZA.slabD; ctx.fill();
  if (fh) { ctx.beginPath(); ctx.roundRect(x, y + h - fh, w, fh, [0, 0, r, r]); ctx.fillStyle = 'rgba(1,30,48,0.42)'; ctx.fill(); }
  ctx.save(); ctx.textBaseline = 'middle';
  if (o.glyph) ZI.draw(ctx, o.glyph, x + 32 * u, y + sh / 2, 24 * u, ZA.inkL);
  ctx.font = ZA.fB(28 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.fillStyle = ZA.inkL; ctx.fillText(o.title, x + 60 * u, y + sh / 2 + u);
  if (o.chip) {   // za_tm's navy "WATER" chip, here holding the current value
    ctx.font = ZA.fB(16 * u); const cw = ctx.measureText(o.chip).width + 24 * u, cx = x + w - 20 * u - cw;
    zaRR(cx, y + sh / 2 - 14 * u, cw, 28 * u, 4 * u); ctx.fillStyle = ZA.chip; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(o.chip, cx + cw / 2, y + sh / 2 + u);
  }
  if (fh) o.cols.forEach(([l, v], k, all) => {
    const cx = x + w * (2 * k + 1) / (2 * all.length); ctx.textAlign = 'center';
    ctx.font = ZA.fB(17 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText(l, cx, y + h - fh + 34 * u);
    ctx.font = ZA.fB(26 * u); ctx.fillStyle = '#fff'; ctx.fillText(v, cx, y + h - fh + 70 * u);
  });
  ctx.restore();
  if (o.body) o.body(x, y + sh, w, h - sh - fh);
}

// radar ping: "looking for someone" (Wait, Status). Two rings in the cue colour, 1.4 s, offset 0.7 s
function zaPing(cx, cy, u) {
  if (ZA.calm) return; const t = performance.now() / 1000;
  for (const o of [0, 0.7]) { const k = ((t + o) % 1.4) / 1.4; ctx.beginPath(); ctx.arc(cx, cy, (20 + 60 * ZA.ease(k)) * u, 0, 6.283); ctx.lineWidth = 2 * u; ctx.strokeStyle = `rgba(63,214,198,${0.6 * (1 - k)})`; ctx.stroke(); }
}
```

**Overrides of the generated widget kit** (these reach the phone layouts and the follow-on online screens too):

```js
// online.js L250: the 8-square web loader becomes one ring (the zaBusy look, on canvas)
spinner = function (cx, cy, r) {
  const a0 = (performance.now() / 900) * 2 * Math.PI % (2 * Math.PI);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + Math.PI * 0.6); ctx.strokeStyle = ZA.cue; ctx.stroke(); ctx.restore();
};
// online.js L192: R1's language for every uiBtn (no pulse, no yellow-era accent): idle 10% white, hover 18%, focused/selected white + ink.
// The focused one sets sc._cur, so a scene that ends with zaNavCursor(sc) shows the lime cursor there.
uiBtn = function (sc, id, x, y, w, h, o, act) {
  const st = zaReg(sc, id, x, y, w, h, act, { dis: !!o.disabled, wheel: o.wheel }), on = st.foc || !!o.selected, u = zaFrame().u, r = o.r ?? Math.min(8 * u, h / 2);
  zaRR(x, y, w, h, r); ctx.fillStyle = st.dis ? 'rgba(255,255,255,0.05)' : on ? '#fefefe' : st.hov ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.10)'; ctx.fill();
  const tc = st.dis ? 'rgba(255,255,255,0.35)' : on ? ZA.inkL : '#fff';
  if (o.draw) { o.draw(x, y, w, h, tc, on, st.foc); return; }
  if (!o.label) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  const fs = Math.min(o.size || 20 * u, h * 0.42); ctx.font = ZA.fB(fs); ctx.fillStyle = tc; ctx.fillText(zaFit(o.label, w - 24 * u), x + w / 2, y + h / 2 + (o.sub ? -9 * u : u));
  if (o.sub) { ctx.font = ZA.fBR(15 * u); ctx.fillStyle = on ? 'rgba(46,45,50,0.65)' : 'rgba(255,255,255,0.65)'; ctx.fillText(o.sub, x + w / 2, y + h / 2 + 14 * u); }
  ctx.restore();
};
```

`uiBtn` labels arrive in caps from online.js ("COPY CODE"). Pass them through a small case map, `ZA_LABEL = { 'COPY CODE': 'Copy code', 'COPY INVITE LINK': 'Copy invite link', 'CLOSE LOBBY': 'Close lobby', CANCEL: 'Cancel', 'COPIED!': 'Copied' }`, applied as `o.label = ZA_LABEL[o.label] || o.label` (R7).

### 2.4 Selection and states

The builder's states table (§2.4) applies unchanged to every list row on these screens:
- idle `rgba(255,255,255,0.10)`, hover 0.18, active = `#fefefe` `zaSlabPath` + ink text + lime cursor, lit = `ZA.litA → ZA.litB`;
- **one lime cursor per screen**, at most one white slab;
- no glows, no scale, no borders.

Cards and grid tiles (Online cards, Profile portraits) follow the Link Play rule instead: unlit `ZA.darkA → ZA.darkB` (link ground) or `rgba(255,255,255,0.10)` (list ground). Lit is `ZA.litA → ZA.litB`. The cursor sits above, pointing down, tip 10-12u inside the top edge.

"In use" (the portrait or trainer you have chosen) is never the selection colour. It is a **mint pennant** on the item plus a 2u white ring (tiles) or a ✓ (rows).

### 2.5 Motion rules

These are the kit's rules (visual-front §2.5) and the builder's table (§2.5):
- timestamps, not per-frame lerps; followers use `1 − exp(−dt/τ)`;
- entrances easeOutCubic 200-340 ms, staggers 30-80 ms;
- exits through `zaMenuGo`: 160 ms easeInCubic after 40 ms; forward slides −32u, Back +32u;
- selection: cursor pop 140 ms easeOutBack, white slab follower τ 35 ms, lit follower τ 60 ms;
- idle: cursor bob 3u at 1.2 s;
- `ZA.calm`: everything becomes a 120 ms fade, with no bob, shimmer or ping.

Today only Settings animates (the `drawMenu` slide, L317-323). Online, Profile, the 3D trainer and Controls cut in and cut out.

Three rules specific to these screens:
- **Tabs (Profile ↔ 3D trainer, Controls devices)** switch with `zaMenuGo(st, …, ±1)` toward the new tab. The new screen's underline slides from the old tab (220 ms easeInOutCubic) and the diamond glyph turns 90° (220 ms), as builder §3c.
- **3D can't fade with `globalAlpha`** (builder §2.5). While a screen's entrance alpha is < 0.6, or during its exit, draw the 2D stand-in (`zaPastel` for the stage) instead of calling `R3D`.
- **Live input feedback (Controls) has no easing in**: a held key lights on the frame it goes down. Release fades over 160 ms.

### 2.6 Prompts (P0, before any rebuild)

| Screen | Today | Change |
|---|---|---|
| Online | `hint('Click to select   Esc back')` (online.js L416), a pill at 646-890 × 811-844, plus Back | Delete. Prompts: `[Q][E] Team` (pad `[LB][RB]`). Typing: `[⏎] Join · [Esc] Stop typing` |
| Profile | `'Click a portrait   arrows or scroll browse   Enter pick   Esc back'` (ui.js L261), plus Back. Pad Y opens the 3D trainer and is never shown | Delete. `[⏎] Choose · [F2] Rename · [Q][E] 3D trainer` (pad `[A] · [X] · [LB][RB]`) |
| 3D trainer | `'Arrows: trainer and pose   Enter: choose   Esc: back'` (L1497): colons after glyphs, "Arrows" as a word, Unicode ← → as text on a pad | Delete. `[↑][↓] Trainer · [←][→] Pose · [⏎] Use · [Q][E] Profile` |
| Settings | Description only; ←/→ to change is never taught | `[←][→] Change` on cycle rows, `[⏎] Open` on Controls / Credits |
| Controls | Nothing; Enter and Space silently leave the screen | `[↑][↓] Browse · [←][→] Device` |

To do this, add arrow keys to `ZK` (L71-80): `key_up: ['key', null, 'arrow-up', 1.2]`, and likewise `key_down` / `key_left` / `key_right`. Also add `key_p: ['key', 'P']`, `key_v: ['key', 'V']` and `key_ctrl: ['key', 'CTRL', null, 1.7]`. Add `arrow-up arrow-down arrow-right` to the Phosphor list (`tools/src/icons-src/build-icons.mjs` L6; `arrow-left` is already there) and to `ZI.preload` (L58).

### 2.7 Icons to add

- **Bold** (`build-icons.mjs` L6 and `ZI.preload` L58): `keyboard speaker-high speaker-slash monitor corners-out person lock-key wifi-slash arrows-down-up scroll arrow-up arrow-down arrow-right`.
- **Fill** (the kit's `ph-fill-*` copy step, visual-front §2.4): `globe-hemisphere-west lock-key wifi-slash keyboard game-controller speaker-high monitor person check-circle warning-circle`.
- All of them exist in `node_modules/@phosphor-icons/core/assets/{bold,fill}`.

---

## 3. Online (`06-online.png`)

### 3a. What reads as generic

1. **Dashboard composition.** Four panels (`panel()` L242-246), each a 1.5 px white-28% bordered glass slab with a tracked caps title and a 36×3 cyan underline: YOUR TEAM, HOST A MATCH, JOIN WITH A CODE, OPEN LOBBIES. That is the admin-dashboard card grid. Z-A's own online hub, the Link Play ref, is two art cards and borderless tiles.
2. **No hierarchy.** PUBLIC LOBBY, PRIVATE MATCH, EDIT TEAMS and PASTE are the same pale translucent button: `uiBtn` `'#ffffff12'` → `#d6f0ff12` through `ZA_FILL`, centred caps. Hosting, the reason to be here, weighs the same as Paste.
3. **Glass in glass.** Panel > button frame > five framed code boxes (three nested borders), at 572-1446 × 290-424.
4. **Stock widgets.**
   - An 8-square loader (online.js `spinner` L250: `'#ffde3b'`, mapped to white).
   - A white pulsing focus (`uiBtn` L199: `0.18 + 0.1·sin(t/160)`).
   - A `window.prompt` for pad code entry (`editCode` L312).
5. **Filler empty states.** "More teams you build show up here / pick which one to bring", centred in grey in the middle of the team panel. The lobby list is one spinner and one sentence in an 874×358 panel.
6. **Prose legend** that repeats Back, and **clip-art** (the background gift and trophy) behind the lobby panel.

### 3b. Polish defects (today)

| # | Defect | Where (CSS px) |
|---|---|---|
| O1 | Header text x 121, panels x 89: 32 px apart. Header centre y 54, content top 119 | `zaHeader` L162; online.js `layout()` L247 |
| O2 | Panels end at y 798; Back starts at 801 (3 px), the hint pill at 810 | online.js L346, L394 |
| O3 | Team panel: the selected team card at 110-521 × 165-253, then 313 px of nothing (253 → 566) holding two grey lines at y 399 / 424 | online.js L362 |
| O4 | The same six portraits twice in one panel: on the team card (y 202-246) and in GOES OUT FIRST (660-724) | online.js L355, L365-368 |
| O5 | Every team card repeats your own avatar (28 px at its top-right, 480-509 × 171-200); every team is yours | online.js L354 |
| O6 | On the white (selected) team card the portraits sit on `rgba(4,34,84,0.6)` squares: grey-blue mud on white. za_tm's icon square is light grey `#e6e9ed` | `portraitTile` L259-265 |
| O7 | Lobby panel 572-1446 × 440-798: ≈92% empty while connecting; the background gift glyph (r ≈118 at 1198, 622) shows through it | online.js L394-400; `zaBuildBg` L182 |
| O8 | Profile chip 1129-1446 × 35-92 (317 wide) holds "You": ≈240 px of empty pill, and nothing says it opens Profile | online.js L343 |
| O9 | Disabled JOIN is a frame with 35% text (reads broken). Enabled, it turns the only green on screen (`'#5ad25a'` → `#2fcf86`) | online.js L387 |
| O10 | Instruction text in tracked caps: "CLICK THE BOXES, THEN TYPE OR PASTE" (right of the JOIN WITH A CODE title, 1173-1424 × 317) | online.js L378 |
| O11 | Two Esc prompts (pill at 768, 827 and Back at 1358-1508 × 801-845); "Click to select" teaches nothing on PC | online.js L416 |
| O12 | "6 Pokemon" without the accent (521, 753); "Lapras  Lv 80" with a double space | online.js L369-370 |
| O13 | No entrance. The only motion is the focus throb, and only after a hover | n/a |
| O14 | The error box is drawn at Y(784) = 827-864: it touches the screen's bottom edge | online.js L415 |

### 3c. Redesign: Link Play, rebuilt for online

This is the screen the Link Play ref shows. Map it one to one:

| Link Play | PokeArena |
|---|---|
| RANKED BATTLES / PRIVATE BATTLES cards | PUBLIC LOBBY / PRIVATE MATCH cards |
| Link Trade / Mystery Gift / Titles tiles | Your team / Join with a code / Open lobbies tiles |
| Check News bar | Quick join (only while a lobby is open) |

```
x→ 0  96               456 480               840 872                                          1440 1536
 55   (globe) PLAY ONLINE
115                                             ▶┌(▶)│ Join Misty's lobby · Starmie ┐   1118-1440 × 115-156, only while ≥1 lobby is open
180      ┌───────V───────┐ ┌───────────────┐   ┌ Your team                       ‹ Red (copy) › ┐ 180
         │ (hero breaks  │ │ (two busts     │   │ ◣LEAD▷[▣] [▣] [▣] [▣] [▣] [▣]        Edit teams › │ 244-292
         │  the top)     │ │  face to face) │   └─────────────────────────────────────────────┘ 304
         │               │ │                │   ┌ Join with a code                 Type or paste ┐ 328
         │ [your bust]   │ │ [you]   [Blue] │   │ [ A ][ B ][ 7 ][ ▁ ][   ]    [Paste]  [ Join ] │ 384-436
         │               │ │   (lock glyph) │   └─────────────────────────────────────────────┘ 452
         │               │ │                │   ┌ Open lobbies ◣2 OPEN▷                         ┐ 476
617/651  │    PUBLIC     │ │    PRIVATE     │   │▶█[av] Misty     [◓] Starmie   ●●●     Q7K2M  │ 524-576
         │    LOBBY      │ │    MATCH       │   │  [av] Brock     [◓] Onix      ●●●●●●  ZZ9P3  │ 584-636
676      │ LISTED FOR ALL│ │ FRIENDS ONLY   │   │  (third row, or the empty block)             │ 644-696
708      └───────────────┘ └───────────────┘   └─────────────────────────────────────────────┘ 708
754  ───────────────────── Host a lobby that anyone can join from their list. ─────────────────────
830                                                       [Q][E] Team          [Esc] Back ━━━━━━━━
```

**Cards** (two, 360×528, r 20, at x 96 and 480, y 180). They are drawn exactly like the main menu's cards (visual-front §4c and §4d step 3: unlit `ZA.darkA → ZA.darkB` at 0.94, lit crossfade to `ZA.litA → ZA.litB` with the bottom glow, art clipped to the sides and bottom only, no stroke, never scaled).

| Piece | Geometry (u) | Look |
|---|---|---|
| Title | baselines y+437 / y+471, centred | `ZADisp` 36u, tracking 0.72u, white, shadow `rgba(1,22,51,0.55)` blur 10u |
| Sub | y+496 | `ZADisp` 14u, tracking 3.5u, 50% white: "LISTED FOR ALL" / "FRIENDS ONLY" |
| PUBLIC art | box units as `ZA_MENU_CARDS` | Hero `dragonite` x 0.30, y −0.22, s 0.86. Trainer = **your** bust (`profileAvatar()`) x −0.04, y 0.30, s 1.00, facing right. Partner `eevee` x 0.58, y 0.42, s 0.40 |
| PRIVATE art | | Your bust x −0.10, y 0.26, s 0.92, facing right; `blue` x 0.36, y 0.24, s 0.92, facing left (face to face). A `ph-fill-lock-key` glyph 72u at 85% white in a navy disc (r 44u, `rgba(1,22,51,0.6)`) centred at (0.5w, 0.18h) |
| Cursor | tip (card centre x, y+12), down, 45u | `zaCursor` via `zaNavCursor` |

Starting values only. Tune them with a debug outline of each box, as visual-front §4c says. Hero art uses `zaMenuArt(id)` (512 px when shipped, else `portrait(id)`).

**Tiles** (x 872, w 568; `ZA.slab`, r 20, no border):

| Tile | Geometry (u) | Contents |
|---|---|---|
| Your team | y 180, h 124 | **Team row** (focus `team`): x 880, y 188, 552×48, r 8. "Your team" `ZABody` 22u white at x 900. The value at right edge 1412: carets + the team name, as `zaRow` cycle values (`ZA.val`; `zaFit` 260u). Focused: `zaSlabPath` white, ink text, cursor tip at (890, 212). **Lead strip:** six 48u squares at x 900 + k·58, y 244-292, r 8, **in fight order** (lead first, as Setup). Each is `zaPastel(type)` + HOME art at 44u. LEAD pennant: `zaPennant(x−4, y−8, 50, 18, ZA.mint)`, "LEAD" `ZADisp` 11u in `ZA.ink`. Focus `lead0..5`: 2u white ring, lift 3u, cursor down 24u with its tip at (cx, 242). Click → lead. **Edit teams ›** right-aligned at 1412, y 268: `ZABody` 18u at 75% + `ph-caret-right` 14u; hover 100% + 2u underline; focus `edit` |
| Join with a code | y 328, h 124 | Title "Join with a code" `ZABody` 22u at (900, 354). Helper right-aligned at 1412: "Type or paste" `ZABodyR` 16u at 65%. **Cells** (focus `code`, rect 892-1180 × 378-442): five 48×52u at x 900 + i·56, y 384, r 8. Empty `rgba(255,255,255,0.10)`; filled `#fefefe` with the character in `ZADisp` 30u `ZA.ink`. While typing the backing strip (888-1184 × 376-444, r 10) is lit and the next cell shows a 28×3u **ink caret** at y+42, alpha 0.25 ↔ 1 (sine, 1.06 s). A character outside `ONLINE.CHARS` gets a 3u `ZA.foe` underline, and the description says "Codes never use I, L, O, 0 or 1." **Paste** (focus `paste`): x 1196, y 388, 100×44, r 8, ghost; `ph-clipboard-text` 18u + "Paste" `ZABody` 20u. **Join** (focus `join`): x 1312, 100×44. Disabled: `rgba(255,255,255,0.05)`, 35% text. Ready (5 characters): `#fefefe`, `key_enter` 20u + "Join" in ink |
| Open lobbies | y 476, h 232 | Title "Open lobbies" `ZABody` 22u at (900, 500), then a count pennant `zaPennant(…, 491, w, 18, ZA.mint)` "2 OPEN" `ZADisp` 11u ink (hidden while connecting). **Rows** (focus `lob<CODE>`): 3 visible, 552×52 at x 880, y 524 / 584 / 644, r 8, builder §2.4 states. Inside: avatar 40u at (888, y+6) r 8 on `ZA.slabD` (no ring); name `ZABody` 22u at x 940, `zaFit` 170u; lead HOME art 36u centred at (1124, y+26) + lead name `ZABodyR` 16u at 75%, x 1146, `zaFit` 110u; n `zaMiniBall` pips r 4.5u at x 1268 + j·12; right end (1424, right-aligned): the code in `ZADisp` 14u, tracking 2u, 60% white. Focused or hovered: the code is replaced by `[⏎] Join` (ink on white). `zaCues(1156, 520, 700, …)` when more rows exist |

**Quick join bar** (focus `quick`, only when `open.length ≥ 1`): 1118, 115, 322×41, r 4, flat `ZA.accent`.
- A white disc (r 12u) at x+22u holding ink `ph-fill-play`, then a 1.5u divider at x+44u.
- Label "Join Misty's lobby" in `ZABody` 18u ink, `zaFit` 250u, plus " · Starmie" at 65%.
- This is the screen's one accent. Joining is the common case when someone is waiting.

**Empty states** (inside the Open lobbies tile, below its title):

| State | Look |
|---|---|
| Connecting (`lstatus` starts "Connecting") | Three `zaSkel` rows at the row rects, phases 0 / 0.12 / 0.24 s. In row 1, at x 900: "Connecting to the lobby list…" `ZABodyR` 16u at 70% |
| Connected, none | Link Play's cropped glyph: `ph-fill-globe-hemisphere-west`, size 232u, white at 0.22, centre (1440 − 0.42·232, 476 + 0.58·232), clipped to the tile. "No open lobbies right now" `ZABody` 24u white at (900, 568). "Host a public lobby and it shows up here for everyone." `ZABodyR` 17u at 70%, wrapped to 330u, from y 598. A ghost button (focus `host2`) at (900, 640), 236×40, r 8: `ph-plus` 16u + "Host a public lobby" `ZABody` 18u → `hostGame(true)` |
| Unreachable | The same block with `ph-fill-wifi-slash`. "Lobby list unreachable" / "Codes still work. Ask your friend for theirs." No button |

**Description** (`zaDesc` at 754), by focus:

| Focus | Description |
|---|---|
| hostpub | "Host a lobby that anyone can join from their list." When the name is still the default "You", add: " Set your name in Profile first: others see it." |
| hostpriv | "Host a match that only friends with your code can join." |
| team | "Pick the team you bring. Click a Pokémon to send it out first." |
| lead k | "{Lapras} goes out first." |
| code, paste | "Type or paste a friend's 5-character code." |
| lobby row | "Join {Misty}'s lobby: {3} Pokémon, leads with {Starmie}." |
| quick | "Join the newest open lobby." |
| edit | "Open the team builder." |

**Errors** (`this.msg`): the builder's message line (§3d step 9) replaces the description. It is a `ZA.foe` slab with `ph-warning-circle` and the text, faded in over 100 ms plus 2 cycles of ±3u shake over 160 ms. It stays until the next input or 6 s.

**Gone from the desktop screen:** the profile chip (your bust is on both cards now), the hint pill, the duplicate GOES OUT FIRST row, every panel kicker.

**Motion** (t = seconds since the visit started):

| t / event | Element | Motion |
|---|---|---|
| 0.04 / 0.11 | cards | Alpha, y +24u → 0, 320 ms easeOutCubic |
| 0.10 / 0.17 | card art | y +40u → 0, scale 0.96 → 1, 340 ms easeOutBack(1.2) (the art pops out of its frame) |
| 0.12 | quick bar | Alpha, x +40u → 0, 280 ms |
| 0.15 / 0.21 / 0.27 | tiles | Alpha, x +40u → 0, 280 ms; their rows follow 30 ms apart |
| 0.30 | description | `zaDesc` grow, 300 ms |
| 0.38 | cursor | Pop, 180 ms easeOutBack (on `hostpub`) |
| Back entrance | everything | x −24u → 0, 180 ms, no stagger (from Wait, Status, Teams) |
| select | cursor, fills | Cursor re-pops 140 ms; card lit τ 60 ms; row slab τ 35 ms |
| idle | cursor; lit card art | Bob 3u at 1.2 s; art y ±2u at 3.2 s |
| team ± | team name, strip | Name: cycle swap (old −12u·d and fade 90 ms, new from +12u·d 120 ms). Strip: crossfade 60 / 140 ms, pop 0.85 → 1 easeOutBack(1.3) 180 ms, 25 ms stagger |
| lead change | strip | Tiles slide to their new slots, x follower τ 70 ms; LEAD pennant pops 0.6 → 1, 160 ms easeOutBack |
| type a character | cell | Character pops 1.3 → 1, 140 ms easeOutBack; cell fill → white over 80 ms; caret x follower τ 40 ms |
| backspace | cell | Character scales to 0.6 and fades, 90 ms easeInCubic |
| 5th character | Join | Pops 1 → 1.06 → 1 over 240 ms, turns white |
| lobby appears | row | From x +24u and alpha, 220 ms easeOutCubic; a 4u mint bar on its left edge fades over 600 ms; the count pennant's number does the cycle swap |
| lobby closes | row | Height → 0 and alpha, 180 ms easeInCubic; rows below follow up (τ 70 ms) |
| host / join | lit item | Dips to 0.97 and back, 120 ms (sine), then `zaMenuGo(−1)` → `hostGame` / `joinGame` |
| Back | screen | `zaMenuGo(+1)` → Menu |

### 3d. Code changes

1. **Draw.** Today L1517-1569 is the phone layout, and its desktop branch falls through to the generated original (online.js L337-417). Keep the phone body as `_zaOnlineC` and give desktop its own draw:

   ```js
   const _zaOnlineC = OnlineScene.draw;   // L1517-1569 as today: phones only
   const ZA_ONLINE_CARDS = [
     { id: 'hostpub', title: ['PUBLIC', 'LOBBY'], sub: 'LISTED FOR ALL', act: () => hostGame(true), art: [{ mon: 'dragonite', x: 0.30, y: -0.22, s: 0.86 }, { trainer: 'me', x: -0.04, y: 0.30, s: 1.00, face: 'r' }, { mon: 'eevee', x: 0.58, y: 0.42, s: 0.40 }] },
     { id: 'hostpriv', title: ['PRIVATE', 'MATCH'], sub: 'FRIENDS ONLY', act: () => hostGame(false), art: [{ trainer: 'blue', x: 0.36, y: 0.24, s: 0.92, face: 'l' }, { trainer: 'me', x: -0.10, y: 0.26, s: 0.92, face: 'r' }, { glyph: 'ph-fill-lock-key', x: 0.5, y: 0.18, s: 72 }] },
   ];
   OnlineScene.draw = function () {
     if (zaC()) return _zaOnlineC.call(this);
     const F = zaFrame(), u = F.u, now = performance.now(), dt = zaDt(this);
     if (this._n !== ZA.sceneN) { this._n = ZA.sceneN; this._born = now; this.leave = null; this.focus = this.focus || 'hostpub'; this._rows = new Map(); this._lit = [0, 0]; }
     // exit (zaMenuGo(this, …)): L = ZA.eIn((now − t0 − 40)/160); at 1 → fn(); else globalAlpha 1 − L, translate dir·32u·L   (visual-front §4d)
     this.reg = []; zaBg('link'); zaHeader('PLAY ONLINE');
     // cards: for each ZA_ONLINE_CARDS[i] at F.X(96 + i*384), F.Y(180), 360u × 528u:
     //   const s = zaReg(this, c.id, x, y, w, h, () => zaMenuGo(this, c.act, -1), { cur: { x: x + w/2, y: y + 12*u, dir: 'down', s: 45 } });
     //   this._lit[i] += ((s.foc ? 1 : 0) - this._lit[i]) * (1 - Math.exp(-dt / 0.06)); zaCard(…) with the art table (trainer 'me' → profileAvatar())
     // quick bar (open.length > 0): zaReg 'quick' → () => zaMenuGo(this, () => { this.unwatch(); joinGame(open[0].code); }, -1)
     // tiles: zaRR(F.X(872), y, 568u, h, 20u) in ZA.slab; then their widgets through zaReg (ids above), drawn per §3c
     // lobby rows: this._rows keeps { born, gone } per code for the arrive / leave motion
     // empty states per §3c (zaSkel, the cropped globe, the ghost button 'host2')
     // description: this.msg ? zaMsgLine(this.msg, F) : zaDesc(desc(this.focus), VW / 2, F.Y(754), F.X(96), F.X(1440), u, a, grow); ZA.descNow = ''
     zaPrompts(this.typing ? [[['key_enter'], 'Join'], [['key_esc'], 'Stop typing']] : [[INPUT.usingPad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'], 'Team']], F.X(1488) - 170 * u, F.Y(830), u);
     zaNavCursor(this); backButton(() => zaMenuGo(this, () => setScene(MenuScene), 1));
   };
   ```

   `zaMsgLine(s, F)` is the builder's message line (§3d step 9) drawn directly while `this.msg` is set.

   Transient state lives on the scene object (`this.leave`, `this._rows`), **not** on `this.st`: `save()` writes `this.st` to `STORE 'online'`.

2. **Enter / update** (wrappers; online.js L292-336 stay as generated):

   ```js
   { const e0 = OnlineScene.enter, u0 = OnlineScene.update;
     OnlineScene.enter = function () { e0.call(this); this.focus = 'hostpub'; this.padCode = null; };
     OnlineScene.update = function (dt) {
       if (zaC()) return u0.call(this, dt);
       if (this.leave) return;                                                  // the exit is playing
       if (this.msg && (INPUT.menu || okHit() || MOUSE.hit)) this.msg = '';      // the message line clears on the next input
       if (this.typing) return u0.call(this, dt);                               // online.js: keys go to the code, Esc stops typing
       if (this.padCode) return zaPadCode(this);                                // step 6
       const tl = INPUT.hit('TABL'), tr = INPUT.hit('TABR');
       if (tl || tr) { const n = savedTeams().length; this.st.team = (this.st.team + (tl ? n - 1 : 1)) % n; this.st.lead = 0; this.save(); uiBlip(700, 0.03); this._teamT = performance.now(); this._teamD = tl ? -1 : 1; }
       if (backHit()) return zaMenuGo(this, () => setScene(MenuScene), 1);
       uiNav(this);                                                             // spatial focus + OK (online.js L207-223)
     };
   }
   ```

3. **Lead strip and fight order.** Draw `leadFirst(team.mons, st.lead)` (ui.js helper, also used by `me()` in online.js L52). A click on slot k sets `st.lead` to that mon's index in `team.mons`, not k.
4. **Delete** the desktop `profileChip` call (online.js L343, not reached once draw is replaced) and the `hint` (L416).
5. **`spinner` and `uiBtn` overrides** (§2.3). Nothing in the new desktop draw calls them; Wait, Status and the phone layout do.
6. **Pad code entry without `window.prompt`** (online.js `editCode` L312):

   ```js
   OnlineScene.editCode = function () { if (INPUT.usingPad) { this.code = (this.code + 'AAAAA').slice(0, 5); this.padCode = { i: 0 }; } else this.typing = true; };
   // ↑↓ change the letter (ONLINE.CHARS), ←→ move between cells, A joins, B leaves the cells (the code stays)
   function zaPadCode(sc) {
     const C = ONLINE.CHARS, p = sc.padCode, d = INPUT.menu, c = sc.code.split('');
     if (d === 'up' || d === 'down') { const k = Math.max(0, C.indexOf(c[p.i])); c[p.i] = C[(k + (d === 'down' ? 1 : C.length - 1)) % C.length]; sc.code = c.join(''); uiBlip(700, 0.03); sc._popI = p.i; sc._popT = performance.now(); }
     if (d === 'left' || d === 'right') { p.i = clamp(p.i + (d === 'left' ? -1 : 1), 0, 4); uiBlip(600, 0.03); }
     if (okHit()) { sc.padCode = null; joinGame(sc.code); }
     else if (backHit()) sc.padCode = null;
   }
   ```

   While `padCode` is set, the current cell shows mint ▲ / ▼ cues (`zaCues`) above and below it, and the prompts read `[↑][↓] Letter · [←][→] Move · [A] Join · [B] Done`.

### 3e. Follow-on screens (no capture; from code)

`WaitScene` (online.js L266-289), `StatusScene` (L251-265) and `onlineOverlay` (L459-471) still draw the 1320×800 board through `layout()`:
- a centred "LOBBY OPEN" in yellow-era `text` (stroke `#1a2a6c`);
- 104×130 code boxes with `#ffde3b` borders (→ cyan);
- `'.'.repeat` dots and the square spinner.

Give their desktop branches the same treatment (the existing za wrappers at L1572-1614 already split phone from desktop).

```
WaitScene                                                                     (link ground)
x→ 96                                   760 800                                  1440
 55  (globe) LOBBY OPEN
120  ┌ ◣PRIVATE▷  Share this code ─────────────┐ ┌───────────────────────────────────┐
     │   [ A ][ B ][ C ][ 7 ][ Q ]              │ │  [your bust]    VS    [silhouette]  │
     │   96×120u white cells, ZADisp 72u ink    │ │   Lando               (radar ping)  │
     │   [Copy code]   [Copy invite link]       │ │                  Waiting for an     │
     │                                          │ │  [▣][▣][▣][▣][▣][▣]   opponent       │
560  └──────────────────────────────────────────┘ └───────────────────────────────────┘
754  ──── Friends can open the invite link, or type the code under Join with a code. ────
830                                                       [Esc] Close lobby ━━━━━━━━
```

- **Code card** (96-760 × 120-560, `ZA.slab`, r 20):
  - Pennant `PUBLIC` / `PRIVATE` (mint, ink `ZADisp` 12u) at (92, 144), then "Share this code" `ZABody` 24u.
  - Cells 96×120u, gap 16u, from x 152, y 220. They pop in one by one: scale 0.8 → 1, easeOutBack(1.3), 180 ms, 60 ms stagger.
  - Buttons 260×52u at y 380 (`uiBtn` override): `ph-copy` "Copy code", `ph-link` "Copy invite link". On copy the button flashes mint (0.6 → 0 over 400 ms) and reads `ph-check` "Copied" for 1.5 s.
- **Matchup card** (800-1440 × 120-560):
  - Your bust (`zaBust`, 300u, facing right, bottom at 470) and a `zaBustBlank` silhouette facing left.
  - `zaPing` at the silhouette's head. "VS" `ZADisp` 16u tracked with hairlines between them.
  - "Waiting for an opponent" `ZABody` 22u (no dots). Your six tiles at 48u under your bust.
- **Back** reads "Close lobby": a kit extension, `backButton(fn, { label })`.
- **`StatusScene`:** a centred 560×300 `ZA.slab` card at (488, 250).
  - `zaPing` (or your bust when `showMe`), the title in `ZADisp` 30u, the sub in `ZABodyR` 18u at 70%.
  - Back reads "Cancel".
- **`onlineOverlay`** (host waiting for the guest's load): over the fight, a `ZA.band` strip y 300-560.
  - Busts face to face, "Waiting for {name}" `ZABody` 26u.
  - Prebattle's flat loading bar: 480×10u track at 20% white, `ZA.accent` fill, no gloss; "{n}%" `ZABody` 18u.

---

## 4. Profile (`07-profile.png`)

### 4a. What reads as generic

1. **A web form.** A "NAME" label, a text input with a permanent cyan focus ring and a blinking `_`, helper text ("Just type. Backspace deletes.") with a `0 / 12` counter, and an EDIT NAME button that opens a **browser `window.prompt`** (ui.js L209). It is a settings page, not a trainer card.
2. **A stock image picker** sized for content that isn't there: a fixed 10×7 grid (ui.js L225, `cols 10, rows 7`) for 23 portraits, with a permanent scrollbar.
3. **A feature bolted on.** "3D TRAINER" is a different button style (`zaBtn` navy, L1512) stacked under EDIT NAME (`rrect` pale, ui.js L238). Nothing on screen previews the 3D trainer.
4. **Equal-weight glass panels** with kicker underlines, as on Online.

### 4b. Polish defects

| # | Defect | Where (CSS px) |
|---|---|---|
| P1 | Grid 588-1403 × 165-732 holds 23 portraits in 3 rows (165-403): rows 4-7 (403-732) are empty, 58% of the grid | ui.js L242-251 |
| P2 | Scrollbar track 1415-1427 × 165-732 (`#ffffff18`), always drawn, no thumb (nothing scrolls) | ui.js L253-254 |
| P3 | EDIT NAME (120-511 × 627-675, `#d6f0ff14`, 1.7 px light border, r 10, h 47) vs 3D TRAINER (120-511 × 691-745, navy 0.72, 1.5 px 50% border, r 14, h 53): different fill, border, radius, height, a 16 px gap | ui.js L238; L1512 |
| P4 | "RED" twice: under the preview (220, 444) and as the grid panel's right label (1426, 144) | ui.js L231, L241 |
| P5 | Radii: preview r 39.5 (`size × 0.16` on 247 px), grid cells r 10, panels r 19, field r 12. Rings: 3 px cyan on the preview, 2.5 px on the current cell | `avatarTile` L247-258; ui.js L249 |
| P6 | The field looks focused before anything is clicked (cyan 1.7 px ring + 500 ms binary caret). The placeholder "You" at 40% looks like typed text | ui.js L233-235 |
| P7 | Helper text is the smallest on screen (12.3 px Silkscreen-alias, 60% white) and explains a non-standard interaction | ui.js L237 |
| P8 | Prose prompt + Back (two Esc). The pad's Y → 3D trainer shortcut (L1504) is never shown | ui.js L261 |
| P9 | Header x 121, panels x 89. The left panel's bottom 53 px (745-798) is empty | `zaHeader`; ui.js L229 |
| P10 | The background medal glyph (184, 674) shows behind EDIT NAME / 3D TRAINER; the gift behind the empty grid | `zaBuildBg` L182 |
| P11 | No entrance; selection snaps | n/a |

### 4c. Redesign: your trainer card + the portrait grid, under tabs

Profile and the 3D trainer are one place with two tabs. The za_tm tab bar replaces the bolted-on button, and leaves room for the customiser's slot tabs later (rip-sources §5).

```
x→ 0  96                         536 568                                                        1440 1536
 64                 [Q] PROFILE ━━━━━━━━  ‹◆›  3D TRAINER [E]          (zaTabs; no top-left header)
100        ╭── head breaks out ≤ 24u ──╮
120  ┌─────┴───────────────────────────┴─┐ ┌────┐  ┌────┐  ┌────┐  ┌────┐  ┌────┐  ┌────┐   120-252
     │◣LT. SURGE▷                         │ │bust│  │    │  │    │  │    │  │    │  │    │
     │                                    │ └────┘  └────┘  └────┘  └────┘  └────┘  └────┘
     │        [ bust, 500u tall ]         │ ┌────┐   ...  6 columns × 4 rows, tile 132u,        276-408
     │                                    │          column gap 16u, row gap 24u
     │                                    │ ┌────┐   ...                                         432-564
     │                                    │
     │  Lando  (pencil)                   │ ┌────┐  ┌────┐  ┌────┐  ┌────┐  ┌────┐  (empty)    588-720
     │  Trainer name                      │ │    │  │    │  │    │  │    │  │    │
720  └────────────────────────────────────┘ └────┘  └────┘  └────┘  └────┘  └────┘
754  ─────────── Lt. Surge. Your portrait in battle, in online lobbies and on team cards. ───────────
830                          [⏎] Choose   [F2] Rename   [Q][E] 3D trainer        [Esc] Back ━━━━━
```

| Piece | Geometry (u) | Look |
|---|---|---|
| Tabs | `zaTabs(F, ['Profile', '3D trainer'], 0, ['ph-identification-card', 'ph-person'], a, onPick)` | Builder §3c spec (centred 768, labels `ZADisp` 28u, underline y 88) |
| Your card | x 96, y 120, 440×600, r 14 | Vertical `ZA.youA → ZA.youB` at 0.9 (Setup's trainer-card colours: *you* is blue everywhere). Bottom shade `rgba(1,22,51,0)` → `0.55` over the last 45%. No stroke |
| Bust | `zaBust(zaBustSrc(this.cur), 316, 600, 500, 'r')` | Clip `ctx.roundRect(96, 96, 440, 624, [0, 0, 14, 14])`: sides and bottom only, so the cap breaks the top edge by ≤ 24u, clear of the tab underline (y 88). Idle breathe: scale 1 → 1.008 about its bottom centre, 3.2 s sine |
| Character pennant | `zaPennant(92, 140, w, 24, ZA.mint)` | The portrait's name, "LT. SURGE", in `ZADisp` 12u ink, tracking 1.2u; hangs 4u off the left edge. Replaces both "RED"s |
| Name (idle) | x 124, centre y 652 | The player's name in `ZABody` 40u white, shadow `rgba(1,22,51,0.55)` blur 8u, in proper case as typed. `ph-pencil-simple` 20u at 75% after it (+12u). Sub "Trainer name" `ZABodyR` 16u at 70% at (124, 690). Default "You": the word at 50% and the sub "Type a name. Others see it online." Hover: pencil 100%, 2u underline |
| Name (editing) | slab x 112-520, y 624-680, r 8 | `#fefefe`; the name in `ZABody` 32u `ZA.inkL` at x 128; a 3×30u `ZA.inkL` caret, alpha 0.25 ↔ 1 (sine 1.06 s); count "4 / 12" `ZABody` 15u ink at 60%, right-aligned at 508. Prompts switch to `[⏎] Done · [Esc] Cancel` |
| Grid | x 568 + c·148, y 120 + r·156, tile 132u, r 14 | 6×4 = 24 slots for 23 portraits; the 24th is an empty slot (`rgba(255,255,255,0.04)`, no hot rect). Exactly fills 568-1440 × 120-720: no scrollbar, no dead rows |
| Tile states | | Idle `rgba(255,255,255,0.10)` + the bust (`drawAvatar`, 4u inset, clipped to the tile). Hover 0.18. Focused: lit `ZA.litA → ZA.litB` at 0.92 behind the bust + cursor down 40u, tip (cx, y+10). In use: 2u white ring + `zaPennant(x−4, y+102, 74, 20, ZA.mint)` "IN USE" `ZADisp` 11u ink |
| Description | `zaDesc` | "{Name}. Your portrait in battle, in online lobbies and on team cards." On the name: "Your trainer name. Up to 12 letters." |
| Prompts | `zaPrompts` | §2.6 |

**Behaviour changes (flagged):**
- **Typing goes to the name only while it is being edited.** Today every letter types into it (ui.js L201-207), which also blocks Q / E for the tabs. Editing starts on a click on the name, F2, Enter on the focused name, or pad X.
- **Pads get an on-screen keyboard** instead of `window.prompt` (§4d step 5).
- **Back** leaves the Profile / 3D trainer group (`this.back || MenuScene`). Today the 3D trainer's Back returns to Profile.

**Motion:**

| t / event | Element | Motion |
|---|---|---|
| 0 → | tab bar | Alpha 200 ms; the active underline grows from the label centre, 240 ms |
| 0.04 | your card | x −32u → 0 + alpha, 280 ms easeOutCubic |
| 0.08 | bust | y +40u → 0, scale 0.96 → 1, 340 ms easeOutBack(1.2) |
| 0.10 → | grid tiles | Scale 0.85 → 1 + alpha, 180 ms easeOutBack(1.3), 12 ms stagger in reading order (≈ 280 ms) |
| 0.30 / 0.36 | description / cursor | Grow 300 ms / pop 180 ms |
| select | tile, cursor | Lit τ 60 ms; cursor re-pops 140 ms and travels 6u down; description text fades in from y+6u, 120 ms |
| choose | tile, card | Tile dips 0.94 → 1 (120 ms sine). IN USE pennant: out on the old tile (120 ms), pops on the new (0.6 → 1, 180 ms easeOutBack). Old bust: y +30u + fade, 140 ms easeInCubic. New bust: from y +40u, 300 ms easeOutBack(1.2). Card body flashes white 0.3 → 0 over 200 ms. Confirm blip |
| edit start / end | name | The white slab grows from the name's width to 408u, 160 ms easeOutCubic / fades 120 ms |
| type / delete | character | New character pops 1.25 → 1 from its baseline, 120 ms easeOutBack / the last one shrinks and fades, 90 ms |
| tab | screen | §2.5 tab rule |

### 4d. Code changes

1. **Desktop draw.** L1505-1513 wraps `_pd` (the compact override, whose desktop branch calls ui.js L223-262) and stacks the 3D TRAINER `zaBtn`. Replace the desktop branch with `zaProfileDraw` and keep the phone one:

   ```js
   { const _pd = ProfileScene.draw, _pu = ProfileScene.update;   // L1503: _pd = the phone override (L1417)
     ProfileScene.draw = function () { if (zaC()) { _pd.call(this); /* L1510: the phone 3D TRAINER button, unchanged */ return; } zaProfileDraw(this); };
     ProfileScene.update = function () { if (zaC()) { /* L1504 as today */ if (INPUT.hit('Y')) { TrainerScene.back = this; setScene(TrainerScene); return; } return _pu.call(this); } zaProfileUpdate(this); };
   }
   function zaProfileDraw(sc) {
     const F = zaFrame(), u = F.u, st = sc.st, A = window.TRAINER_AVATARS || [], now = performance.now();
     if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st.focus = st.focus || 'grid'; }
     sc.cols = 6; sc.rows = 4;   // ui.js update() navigates with these
     // exit wrap (zaMenuGo) as Teams (builder §3d step 4); zaBg('list');
     // zaTabs(F, ['Profile', '3D trainer'], 0, ['ph-identification-card', 'ph-person'], E(0, 0.24), k => k === 1 && zaProfileTab(sc));
     // your card, bust, pennant, name block (§4c); hot(name rect, { click: () => zaNameEdit(sc) })
     // grid: for i < 24: x = F.X(568 + (i % 6) * 148), y = F.Y(120 + Math.floor(i / 6) * 156)
     //   hot(x, y, 132u, 132u, { hover: () => { if (!zaTouch()) { st.sel = i; st.focus = 'grid'; } }, click: () => { st.sel = i; sc.choose(i); } })
     //   tile states per §4c; the cursor for st.focus === 'grid' at the selected tile, else at the name (tip (108, 652), right)
     // zaDesc, zaPrompts, backButton(() => zaMenuGo(st, () => setScene(sc.back || MenuScene), 1))
   }
   const zaProfileTab = sc => zaMenuGo(sc.st, () => { TrainerScene.back = sc.back; setScene(TrainerScene); }, -1);
   ```

2. **Update** (`zaProfileUpdate`, desktop):
   - While editing (`sc.editing`): return. `onKey` owns the keys; a click outside the name rect ends editing (a full-screen `hot` registered first, `click: () => sc.editing = false`).
   - `TABL` / `TABR` → `zaProfileTab(sc)`. `REN` (F2) or pad `X` → `zaNameEdit(sc)`.
   - Navigation: today's grid logic with `cols = 6`, keeping its WASD exclusion. Plus: Left from column 0 → `st.focus = 'name'`; Right / Down from the name → back to the grid.
   - `okHit()`: focus name → edit; grid → `sc.choose(st.sel)`. `backHit() && !sc.ate` → `zaMenuGo(st, …, 1)`.
3. **Keys** (override `ProfileScene.onKey`; `enter()` binds `e => this.onKey(e)`, so the override is picked up):

   ```js
   ProfileScene.onKey = function (e) {
     if (!this.editing || e.ctrlKey || e.metaKey || e.altKey) return;
     if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') this.setName(this._was); this.editing = false; this._edT = performance.now(); }
     else if (e.key === 'Backspace') this.setName(this.name.slice(0, -1));
     else if (e.key.length === 1 && /[\w .'-]/.test(e.key) && (e.key !== ' ' || this.name) && this.name.length < 12) { this.setName(this.name + e.key); this._popT = performance.now(); }
     else return;
     this.ate = true; e.preventDefault();   // ate: Esc / Enter / Backspace must not also fire Back / OK this frame
   };
   function zaNameEdit(sc) { if (INPUT.usingPad) return zaKeyboardOpen(sc); sc.editing = true; sc._was = sc.name; sc._edT = performance.now(); }
   ```

4. **Remove** the always-on caret (ui.js L234), the helper line (L237), EDIT NAME (L238-239), the scrollbar (L253-260) and the bolted button (L1512). They are not reached once draw is replaced; listed so nobody ports them.
5. **`zaKeyboardOpen(sc)`** (new, pads; replaces `window.prompt` in `rename`, ui.js L209):
   - An overlay over a `rgba(1,22,51,0.6)` scrim.
   - A white field slab at 468-1068 × 300-356 showing the name with the caret.
   - Under it, 4 rows × 10 keys, 56×52u, gap 6u, x 468 → 1068, y 380 → 610: `A–J`, `K–T`, `U–Z . ' - _`, `0–9`. A row of three wide keys under them: Space, ⌫ and Done.
   - Keys use builder §2.4 states (selected white + lime cursor). D-pad moves, `[A] Type · [B] Delete · [X] Space · [≡] Done`.
   - Enter animation: y +24u, 200 ms. Exit: 140 ms fade.

---

## 5. 3D trainer picker (`08-trainer-picker.png`)

### 5a. What reads as generic

1. **A default 3D scene in a box.**
   - `Stage` paints `scene.background = 0x4f9fd8` (stage.ts L32) and a toon grass disc `0x6fa456` (L38), with the horizon at y ≈ 460.
   - It sits inside a 2 px white frame (L1478).
   - It reads as a dev preview. The editor's stage has the same look (builder §4e).
2. **A debug panel.** Eight identical full-width caps buttons named after animation clips (IDLE, THROW, … ARMS FOLDED), then a CHOOSE button styled like one more of them.
3. **The rejected idiom.** The name "RED" is `zaSplash`: Barlow Condensed ExtraBold *Italic* with a 5.7 px navy outline and a cyan glow (L1485), the fighting-game look the user turned down (R2).
4. **Carousel-only browsing.** 17 trainers behind ‹ › discs and "1 / 17". You can't see what exists.

### 5b. Polish defects

| # | Defect | Where (CSS px) |
|---|---|---|
| T1 | **Corner leak.** `Stage.frame` clears a rectangle (stage.ts L49) under a rounded frame (r 18, L1478): sky and grass squares show outside all four corners (e.g. 61-75 × 781-795) | stage.ts L47-53; L1476-1478 |
| T2 | Stage 61-1070 × 112-795 starts at x 61 while the header text starts at 121 | L1473-1474 |
| T3 | Poses 158-611, then 111 px of nothing, then CHOOSE at 722-781 (navy, not a primary) | L1493-1496 |
| T4 | Arrow discs (58 px, navy + 1.5 px white 50% ring) at the stage's mid-height (424-483), on the sky/grass seam, ≈ 400 px from the trainer | L1479-1481 |
| T5 | "LOADING" in tracked caps with a dark stroke, centred over the empty sky/grass while the model streams; arrows and buttons stay live | L1477 |
| T6 | Hint: `: choose`, `: back` (colons after glyphs), "Arrows" as a word; pad hint uses Unicode ← → ↑ ↓ as text; two Esc | L1497-1498 |
| T7 | Caps on names and buttons (R7): `t.name.toUpperCase()` (L1485), `label.toUpperCase()` (L1494) | |
| T8 | The background sword and gift glyphs show through the poses panel | `zaBuildBg` L182 |
| T9 | **Two identities.** Profile's portraits are 23 LGPE busts (`TRAINER_AVATARS`); the 3D list is 17 Masters models (`TRAINER_LIST`). You can be Brock's face and Elesa's body, and nothing shows the pairing | ui.js L189; trainer.ts L12 |
| T10 | Confirming shows only a small "YOURS" pill; the trainer doesn't react | L1459, L1487 |

### 5c. Redesign: a studio stage + the trainer list + one primary bar

```
x→ 0  96                                                  856 888                                    1440 1536
 64                 [Q] PROFILE   ‹◆›  3D TRAINER ━━━━━━━━ [E]
120  ┌───────────────────────────────────────────────────┐  Trainers                               3 / 17
     │ Ash                               (pastel stage)  │ ┌[▣] Red                              ✓ ┐ 164-214
     │ 3 of 17                                           │ ▶█[▣] Ash                                ◣ 222-272   (white = shown on the stage)
     │ ◣IN USE▷                                          │ ┌[▣] Elesa                               ┐ 280-330
     │                                                   │ ┌[▣] Hau        … (7 rows visible)        ┐ 338-562
 420 │ (‹)              trainer on the turntable     (›) │                ▼
     │                                                   │ ┌ Pose                    ‹ Arms folded › ┐ 576-626
     │                (soft contact shadow)              │ ┌[⏎]│        USE THIS TRAINER             ┐ 640-720
720  └───────────────────────────────────────────────────┘ └──────────────────────────────────────────┘
754  ────────────── Stands at your side of the arena and reacts to the fight. ──────────────
830                 [↑][↓] Trainer   [←][→] Pose   [Q][E] Profile            [Esc] Back ━━━━━
```

| Piece | Geometry (u) | Look |
|---|---|---|
| Stage | x 96, y 120, 760×600, r 14 | The 3D hole **clipped to the rounded rect** (fixes T1). Backdrop: builder §4e's pastel gradient, untinted (`#c4ecfd` top → `#f4c4dc` bottom), with a **shadow-only floor** (no grass, no horizon). **No frame stroke**: pastel on teal separates by itself. While loading: draw the same untinted gradient in 2D (not `zaPastel`, which pulls toward a type colour) plus `zaBusy` 28u at the stage centre. No text |
| Name | (124, 164) | The trainer's name in `ZABody` 44u, **`ZA.ink` on the pastel** (≈14:1), proper case. "3 of 17" `ZABodyR` 18u ink at 60% at (126, 200) |
| IN USE | `zaPennant(92, 222, 84, 22, ZA.mint)` | "IN USE" `ZADisp` 12u ink; only when the shown trainer is yours |
| Arrows | discs r 24u at (140, 420) and (812, 420) | `rgba(6,32,57,0.28)`, hover 0.45 + scale 1.06 (120 ms); `ph-caret-left/right` 22u white. Same action as ↑ / ↓ |
| List label | (888, 138) | "Trainers" `ZABody` 22u white; "3 / 17" `ZABody` 17u at 70%, right-aligned at 1440 |
| Rows | 7 visible, 552×50, pitch 58, y 164 + k·58 (→ 562) | Builder §2.4 states. Icon square 38u at (x+8, y+6), r 6, on `ZA.slabD`: the trainer's baked bust when it exists (step 5), else `ph-fill-person` 26u at 60%. Name `ZABody` 24u at x+58. In use: `ph-check` 18u at x+w−24 (`ZA.cue` idle, `ZA.inkT` on white). `zaCues(1164, …)` and a 3u rail at x 1452 when scrolled |
| Pose row | x 888, y 576, 552×50 | `zaRow` cycle: "Pose" ‹ "Arms folded" ›. Values in proper case: Idle, Throw, Command, Cheer, Thumbs up, Flinch, Defeat, Arms folded |
| Primary | `zaPrimaryBar(888, 640, 552, 80, 'USE THIS TRAINER')` | Confirm glyph Enter / A. When the shown trainer is already yours the bar becomes a lit state instead (`ZA.litA → ZA.litB` at 0.95, r 4, `ph-fill-check-circle` 28u + "IN USE" `ZADisp` 30u white); pressing it gives the deny blip |
| Description | `zaDesc` | Rows: "Stands at your side of the arena and reacts to the fight." Pose row: "Preview only. In battle your trainer reacts on its own." |

**Controls (behaviour change, flagged).**
- ↑ / ↓ move the list, and the stage follows. ← / → cycle the pose. Today it is the other way round, but a vertical list should own ↑ / ↓.
- Enter = use.
- The pose is kept when the trainer changes, so you can compare bodies in one pose (today `step()` resets it, L1460).

**Built for the customiser.** rip-sources §5 adds slot tabs (BODY, HAIR, EYES, HAT, TOP, … COLOUR) to this screen:
- they become a second-level chip strip at y 120-156 in the right column, replacing the "Trainers" label: chips 28u tall, `ZABody` 16u, the active one mint with ink text, ◂ ▸ with Z / C;
- "Presets" (today's 17) stays the first chip;
- the stage, pose row and primary bar don't move.

**Motion:**

| t / event | Element | Motion |
|---|---|---|
| 0 → | tab bar | As Profile |
| 0.04 | stage | Alpha + scale 0.98 → 1, 280 ms easeOutCubic. The 2D pastel stand-in until alpha > 0.6, then `R3D.trainer` (§2.5) |
| 0.06 → | rows | x +32u → 0, 240 ms, 30 ms stagger |
| 0.20 | pose row, bar | y +12u → 0, 240 ms |
| 0.30 / 0.36 | description / cursor | Grow / pop |
| trainer change | stage | `Stage.trainer` dolly-in: `push = 1 + 0.18·(1 − appear)³`, appear over 320 ms (the builder's showcase push). The name slides 8u in the direction of travel, 120 ms. The pastel never flashes, because it's the scene background |
| pose change | model, value | Clip crossfade 0.25 s (today's `play(…, 0.25)`); the value does the cycle swap |
| use | bar, model, pennant | Bar flashes white 0.9 → 0 over 160 ms. **The trainer plays `yes` (thumbs up) once**, then returns to the selected pose. IN USE pops 0.6 → 1, 180 ms easeOutBack. Confirm sound |
| idle | model | Today's sway (`rotation.y = 0.3 + sin(t·0.5)·0.45`) |

### 5d. Code changes

1. **Clip the hole** (L1476-1478):

   ```js
   ctx.save(); zaRR(sx, top, sw, sh, 14 * u); ctx.clip();
   const ok = !!t && !!(window.R3D && R3D.trainer(t.id, sx, top, sw, sh, TRAINER_POSES[this.pose][0]));   // Stage.frame's clearRect honours the clip
   ctx.restore();
   ```

   Delete the frame stroke and the "LOADING" text. While `!ok`, draw the pastel gradient in 2D, clipped the same way, and call `zaBusy({ x: sx + sw / 2, y: top + sh / 2, size: 28 * u })`. Once `ok`, call `zaBusy(null)`.
2. **Stage backdrop** (`src/battle/stage.ts`): land builder §4e (gradient `backgroundNode`, `ShadowNodeMaterial` floor, `tint()`), then add a trainer key:

   ```ts
   // in tint(): people get the untinted studio pastel
   if (type === 'trainer') { this.bgTop.value.set('#c4ecfd'); this.bgBot.value.set('#f4c4dc'); this.floor.material = this.floorShadow; return; }
   ```

   In `trainer()` (L123), call `this.tint('trainer', false)` before `frame()`. On a new model set `this.appear = 0`, and add the push from the builder's showcase framing to the `place()` distance.
3. **One-shot reaction** (stage.ts + `src/r3d.ts` L32-34):

   ```ts
   /** Play a one-shot clip on the turntable trainer (confirm), then hand back to the selected pose. */
   trainerReact(clip: string) { const m = this.tshow?.m; if (!m) return; m.play(clip, true, 0.15); this.reactUntil = performance.now() + 1600; }
   // trainer(): re-apply the pose only after a reaction:  if (clip !== this.tclip && performance.now() > this.reactUntil) { … }
   ```

   Expose it as `R3D.trainerReact = (c) => st().trainerReact(c)`. `TrainerScene.pick` (L1459) calls `R3D.trainerReact('yes')` and sets `this.tclip`-style state so the pose comes back once the clip ends.
4. **Draw and update** (`TrainerScene.draw` L1470-1499, `update` L1461-1469):
   - The layout and the motion follow §5c. `zaTabs(…, 1, …)` replaces `zaHeader('YOUR TRAINER')`.
   - `update`: `up` / `down` → `this.step(∓1)` (without `this.pose = 0`); `left` / `right` → pose ∓1; `okHit()` → `this.pick()` (deny blip when already yours).
   - `TABL` / `TABR` → `zaMenuGo(this, () => setScene(ProfileScene), 1)`.
   - `backHit()` → `zaMenuGo(this, () => setScene(ProfileScene.back || MenuScene), 1)`.
   - The list scroll offset is `this.off`, clamped so `this.sel` stays visible.
   - Phones keep the `C` branches of today's draw (L1473-1496) with the clip fix and proper case.
5. **List icons (optional, asks no download).** Extend `src/bake.ts` to take `?set=trainers3d`. It loads `public/trainers/<id>.glb` instead of the LGPE list, keeps the same camera and outline pass, and saves `public/assets/hd/trainer3d/<id>.png`. The rows draw `img('assets/hd/trainer3d/' + id + '.png')` when present. This is also the start of T9 (§11 Q1).

---

## 6. Settings (`09-settings.png`)

### 6a. What reads as generic

1. **The template settings list.** One centred 814 px column of identical rounded rectangles on empty ground, with nothing else on screen.
2. **The neon selection.** A 3 px cyan stroke + 16 px blur + 3.5% scale (`drawMenu` L325-327, `zaGlass` L139).
3. **Values as typed text.** `‹ 1.0 ›`, `‹ 5 ›` are U+2039 / U+203A characters in the value string (L333). Volumes are bare numbers with no scale; on/off is the word "Off".
4. **No grouping, no context.** Navigation rows (Controls, Credits) mixed in with value rows.

### 6b. Polish defects

| # | Defect | Where (CSS px) |
|---|---|---|
| S1 | Column 361-1175 with 361 px of bare ground on both sides and nothing from 615 to the description: ≈55% of the content box empty | L455-457 |
| S2 | The selected row grows to 354-1182 (+7 px each side) with a glow: the column's left edge breaks at the selection; its label sits at 373 vs 387 for the others | L325-327 |
| S3 | Controls and Credits labels draw at 22.2 px (`fs × 1.08` when there is no value, L329), the value rows at 20.5 px | L329 |
| S4 | The left caret wanders with the value width: x 1086 ("1.0"), 1088 ("Off"), 1108 ("5", "7"). The carets are not targets | L333 |
| S5 | Clicking the left 75% of a value row **decrements** it (`fx < 0.75 ? −1 : 1`, L324): a click on "Music Volume" turns the music down | L324 |
| S6 | Copy: "Music Volume", "SFX Volume" vs "Mouse sensitivity", "Invert camera Y"; "SFX" is jargon. **"Mouse sensitivity" also scales the right stick** (input.ts L59-63), and Invert Y flips both | ui.js L164-169 |
| S7 | Header x 121, list x 361. The description (768, 827) sits 4 px off Back's centre line (823), with no hairlines | L455; `hint` L202 |
| S8 | The background sword shows behind rows 1-4's right ends; the gift behind Credits | `zaBuildBg` L182 |
| S9 | Controls is the first row (and the default selection) though it opens another screen; Credits the last. No ›, no grouping | L449-451 |

### 6c. Redesign: grouped za_tm list + a detail card that shows the value (extrapolated)

```
x→ 0  96                                     656 720                                                   1440 1536
 55   (gear) SETTINGS
120   CAMERA                                      ┌ (crosshair) Camera speed                       [ 1.0× ] ┐ 120-176
148  ▶█ Camera speed            ‹ 1.0× ›  ◣       │                                                         │
212   ┌ Invert camera Y              (○  ) ┐      │                       1.0×        (ZADisp 72u)           │ 176-616
300   AUDIO                                       │    Slow ━━━━━━━━━━●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ Fast     │ ZA.slabD
316   ┌ Music volume     ‹ ▮▮▮▮▮▯▯▯▯▯ ›     ┐      │               ▲ Default                                 │
380   ┌ Sound effects    ‹ ▮▮▮▮▮▮▮▯▯▯ ›     ┐      │                                                         │
468   DISPLAY                                     ├─────────────────────────────────────────────────────────┤ 616
484   ┌ Fullscreen                   (○  ) ┐      │    Default             Range              Applies to     │
572   INFO                                        │     1.0×             0.2 – 3.0      Mouse · Right stick  │
588   ┌ Controls                         › ┐      └─────────────────────────────────────────────────────────┘ 720
652   ┌ Credits                          › ┐ 708
754  ───────────── How fast the camera turns, with the mouse or the right stick. ─────────────
830                                  [←][→] Change   [⏎] Open            [Esc] Back ━━━━━
```

**Left column** (x 96, w 560; Setup's grid):

| Piece | Geometry (u) | Look |
|---|---|---|
| Section label | centre y 132 / 300 / 468 / 572 | `ZADisp` 13u, tracking 2.6u, 65% white: CAMERA, AUDIO, DISPLAY, INFO. DISPLAY is omitted when fullscreen is unavailable (touch, or no API), and the rows below move up by 92u |
| Rows | h 56, at y 148, 212, 316, 380, 484, 588, 652 | `zaRow` (prebattle §3d) with the builder's `it.open` extension and two new kinds. Labels `ZABody` 24u at x+28. **Value column right edge 636 for every row** (fixes S4). Carets are glyph targets with their own hot rects (fixes S5) |
| `kind: 'value'` | Camera speed | "1.0×" `ZABody` 24u, `ZA.val` / `ZA.inkT` on white, with carets |
| `kind: 'meter'` | Music volume, Sound effects | `zaMeter(rx − 38u, cy, n, on, u)`: 10 segments 14×20u, gap 4u (176u), between the carets |
| `kind: 'toggle'` | Invert camera Y, Fullscreen | `zaToggle(x + w − 76u, cy − 14u, k, on, u)`; no carets; click / Enter / ← / → toggle |
| `open: true` | Controls, Credits | `ph-caret-right` at rx − 9u; Enter / click → `zaMenuGo(−1)` |

**Detail card** (`zaInfoCard(720, 120, 720, 600, o, u)`): white header strip 120-176, body 176-616, footer 616-720.

| Row | Strip glyph · title · chip | Body (176-616) | Footer columns |
|---|---|---|---|
| Camera speed | `ph-crosshair` · "Camera speed" · "1.0×" | "1.0×" `ZADisp` 72u white centred at (1080, 320). Slider: track 560×6u at x 800-1360, y 430, r 3, 25% white; fill to the knob in `ZA.val`; knob 28u `#fefefe` with a 2u ink ring. A mint tick 3×14u at the default (x 960) with "Default" `ZABodyR` 15u at 70% under it; "Slow" / "Fast" `ZABodyR` 16u at 70% at the ends (y 470). Click or drag the track → `LOOK.setSens` in 0.1 steps toward the pointer | Default 1.0× · Range 0.2 – 3.0 · Applies to Mouse · Right stick |
| Invert camera Y | `ph-arrows-down-up` · "Invert camera Y" · "Off" | Two panels 300×220u at x 760 and 1100, y 250, r 14, `rgba(255,255,255,0.08)`. "Normal": `ph-mouse-simple` 64u, `ph-arrow-fat-up` 28u over it, "→ look up" `ZABody` 24u. "Inverted": the same with "→ look down". The active one is lit (`ZA.litA → ZA.litB`, 0.9), crossfading 160 ms | Default Off · Applies to Mouse · Right stick |
| Music volume / Sound effects | `ph-speaker-high` (slash at 0) · title · "5 / 10" | `ph-fill-speaker-high` 72u at (820, 396); a big meter: `zaMeter(1380, 396, n, false, u, [40, 96, 8])` (472u wide). Click a segment → that level; click the speaker → mute (0) ↔ the previous level. Sound effects plays the existing `uiBlip` on change (ui.js L168) | Default 5 / 7 · Range 0 – 10 · Saved in This browser |
| Fullscreen | `ph-monitor` · "Fullscreen" · "Off" | `ph-fill-monitor` 132u at (1080, 380) with `ph-corners-out` 48u inside; "Windowed" / "Fullscreen" `ZABody` 26u under it | Default Off · Leave with Esc or F11 · Mouse aim Still works |
| Controls | `ph-game-controller` · "Controls" · no chip | The Controls keyboard schematic (§7c) at 0.55 scale, centred, non-interactive | Devices 2 · Controller Connected / None · Open with ⏎ |
| Credits | `ph-scroll` · "Credits" | `ZA_CREDITS` (L461-466) as three short blocks: heading `ZADisp` 12u tracked, body `ZABodyR` 17u at 85%, wrapped to 640u | Icon sets 3 · Licences CC BY · MIT · CC0 |

**Copy** (wrapper over `settingsItems()`, R17):

| Row | Label | Description (at 754) |
|---|---|---|
| sensitivity | Camera speed | "How fast the camera turns, with the mouse or the right stick." |
| invert | Invert camera Y | "Flip up and down for the camera." |
| music | Music volume | "How loud the music is." |
| sfx | Sound effects | "How loud the sound effects are." |
| fullscreen | Fullscreen | "Fill the whole screen. Esc or F11 leaves it." (today's copy) |
| controls | Controls | "Every button and key, and a place to try them." |
| credits | Credits | "Who made the icons, models and sounds." |

**Motion:**

| t / event | Element | Motion |
|---|---|---|
| 0 → | section labels + rows | One sequence: x −32u → 0 + alpha, 240 ms easeOutCubic, 40 ms stagger |
| 0.06 | card | x +32u → 0, 280 ms; its body visual fades in at 0.14 (200 ms) |
| 0.30 / 0.36 | description / cursor | Grow / pop |
| select | slab, card | White slab τ 35 ms; cursor pop 140 ms. Card: strip text slides 8u in the direction of travel (120 ms), body crossfades 60 ms out / 140 ms in |
| value ± | row value | Cycle swap (−12u·d out 90 ms, +12u·d in 120 ms); the pressed caret nudges 4u outward and back, 120 ms |
| meter ± | segment | The changed segment pops on y (1.4 → 1, 140 ms easeOutBack) and fills over 80 ms; the card's big meter does the same |
| slider | knob | x follower τ 60 ms |
| toggle | knob, track | Knob slides 160 ms easeInOutCubic; track crossfades to mint over 160 ms; the check fades in over the second half |
| open | screen | `zaMenuGo(−1)` → Controls / Credits; their Back returns with `zaMenuGo(+1)` and the cursor on the same row |

### 6d. Code changes

1. **Items** (replaces L446-452; ui.js L164-169 stays generated):

   ```js
   SettingsScene.items = function () {
     const [sens, inv, mus, sfx] = settingsItems(), fsOn = !!document.fullscreenElement, go = fn => () => zaMenuGo(this.st, fn, -1);
     const toggleFs = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); };
     const setVol = (k) => v => { AUDIO.vol[k] = clamp(v / 10, 0, 1); if (k === 'music' && AUDIO.music) AUDIO.music.volume = AUDIO.vol.music; STORE.set('vol', AUDIO.vol); if (k === 'sfx') uiBlip(700); };
     return [
       Object.assign(sens, { sec: 'CAMERA', label: 'Camera speed', value: sens.value + '\u00D7', kind: 'value', glyph: 'ph-crosshair', desc: 'How fast the camera turns, with the mouse or the right stick.' }),
       Object.assign(inv, { sec: 'CAMERA', kind: 'toggle', on: inv.value === 'On', act: () => inv.cycle(1), glyph: 'ph-arrows-down-up', desc: 'Flip up and down for the camera.' }),
       Object.assign(mus, { sec: 'AUDIO', label: 'Music volume', kind: 'meter', n: +mus.value, set: setVol('music'), glyph: 'ph-speaker-high' }),
       Object.assign(sfx, { sec: 'AUDIO', label: 'Sound effects', kind: 'meter', n: +sfx.value, set: setVol('sfx'), glyph: 'ph-speaker-high' }),
       ...(document.fullscreenEnabled && !zaTouch() ? [{ sec: 'DISPLAY', label: 'Fullscreen', value: fsOn ? 'On' : 'Off', kind: 'toggle', on: fsOn, cycle: toggleFs, act: toggleFs, glyph: 'ph-monitor' }] : []),
       { sec: 'INFO', label: 'Controls', open: true, glyph: 'ph-game-controller', act: go(() => { ControlsScene.back = SettingsScene; setScene(ControlsScene); }) },
       { sec: 'INFO', label: 'Credits', open: true, glyph: 'ph-scroll', act: go(() => { CreditsScene.back = SettingsScene; setScene(CreditsScene); }) },
     ];
   };
   Object.assign(ZA_DESC, { 'Music volume': 'How loud the music is.', 'Sound effects': 'How loud the sound effects are.', Controls: 'Every button and key, and a place to try them.', Credits: 'Who made the icons, models and sounds.' });
   ```

   A toggle row's `act` makes Enter toggle. Today `inv` has only `cycle`, so Enter does nothing on it.
2. **`zaRow` kinds** (prebattle's helper, extended):
   - `it.kind === 'meter'`: draw `zaMeter` and place the carets around it. `geo.l` / `geo.r` as for cycle rows.
   - `it.kind === 'toggle'`: `zaToggle` with `k = st._tg[label]`, eased toward `it.on` over 160 ms. No carets; `geo` is empty, so the row click (`it.act`) toggles.
   - Delete the `fs × 1.08` label bump in `drawMenu` (L329): every label is 24u.
3. **Draw** (replaces L453-459, desktop; the phone branch keeps today's list with the new items):

   ```js
   SettingsScene.draw = function () {
     if (zaC()) return zaSettingsC.call(this);   // today's L454-458 body
     const F = zaFrame(), u = F.u, st = this.st, items = this.items(), now = performance.now();
     if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st.sel = clamp(st.sel | 0, 0, items.length - 1); }   // a Back entry keeps the row that opened Controls / Credits
     // exit wrap (zaMenuGo) as Teams; zaBg('list'); zaHeader('SETTINGS')
     const ys = [], labs = []; let y = 120, sec = '';
     items.forEach((it, i) => { if (it.sec !== sec) { if (sec) y += 12; sec = it.sec; labs.push([sec, y + 12]); y += 28; } ys[i] = y; y += 64; });
     st.place = i => ({ y: F.Y(ys[i]), h: 56 * u });
     labs.forEach(([s, cy], k) => { /* ZADisp 13u, tracking 2.6u, 65% white at (F.X(96), F.Y(cy)); enters with the row after it */ });
     drawMenu(items, st, F.X(376), F.Y(120), 560 * u, 64);   // prebattle's drawMenu: zaRow, cursor, per-caret hot rects, entrance
     zaSetCard(F, items[st.sel], st);                          // §6c table, through zaInfoCard; slider / meter hot rects inside
     zaDesc(ZA.descNow, VW / 2, F.Y(754), F.X(96), F.X(1440), u, a, grow); ZA.descNow = '';
     const it = items[st.sel]; zaPrompts(it.open ? [[['key_enter'], 'Open']] : it.kind === 'toggle' ? [[['key_enter'], 'Toggle']] : [[['key_left', 'key_right'], 'Change']], F.X(1488) - 170 * u, F.Y(830), u);
     backButton(() => zaMenuGo(st, () => setScene(this.back || MenuScene), 1));
   };
   ```

4. **`SettingsScene.update`**: route Back through `zaMenuGo` (ui.js L174 calls `setScene` directly): `if (st.leave) return; runMenu(st, items, dt); if (backHit()) zaMenuGo(st, …, 1);`.
5. **Slider drag**: the card registers `hot(track, { click: () => st.drag = true })`. Each frame while `st.drag && MOUSE.down`, step `LOOK.setSens(±1)` toward `0.2 + (MOUSE.x − x0) / 560u × 2.8`, rounded to 0.1. Release clears it. This is the same pattern as Profile's old scrollbar (ui.js L256-259).

---

## 7. Controls (`10-controls.png`)

### 7a. What reads as generic

1. **A spreadsheet.**
   - Zebra stripes the full content width (84-1452).
   - Three column headers in three unrelated colours: ACTION `#a9c6e6`, CONTROLLER `#7ff6ff`, KEYBOARD + MOUSE `#7cf0a4`.
   - Glyph and text fragments in cells ("hold + stick", "or P").
2. **Console output under it.** A gold sentence (the tip) and a pink sentence ("No controller detected…") at y 706 and 746 (L859-862).
3. **No device.** Shipped games show the controller or the keyboard and point at it. Both schemes are always listed, so a keyboard player reads past a column of pad glyphs.
4. **Static.** Pressing anything does nothing, except Enter and Space, which leave (ui.js L267: `okHit()` exits).

### 7b. Polish defects

| # | Defect | Where (CSS px) |
|---|---|---|
| C1 | Stripes 84-1452, content ends at ≈920 (Swap's 1-6 keys): the right 532 px (39%) of every stripe is empty; the background sword and gift show through it | L852 |
| C2 | Move 1 / Move 2: `mouse-left-click` / `mouse-right-click` Phosphor glyphs at ≈23 px in a navy disc. The pressed half is a ≈4 px wedge, so they read as one icon. The same glyphs label the HUD diamond on PC (`_zaPcI`, L608) | `ZK` L79; `zaKeyFace` L101-104 |
| C3 | Lock-on's Tab cap shows `→|` (`ph-arrow-line-right`) with no "Tab" | `ZK.key_tab` L78 |
| C4 | Header colours (C1-style rainbow) and the tip / pad lines in gold and pink | L848, L859-862 |
| C5 | Header x 121, content x 92; the column-header row at y 106 sits 52 px under the header centre and 34 px over the first row | L838-848 |
| C6 | Enter / Space (the natural "try it" keys) leave the screen | ui.js L267 |
| C7 | Mixed rhythm: "or P" as text after an ESC cap; " hold + stick" after RB; " click" after (R) | L843-846 |
| C8 | No entrance; nothing responds | n/a |

### 7c. Redesign: device tabs, a drawing of the device, a list that lights it, live input (extrapolated)

```
x→ 0  96                                                  856 888                                    1440 1536
 64          [←] KEYBOARD & MOUSE ━━━━━━━  ‹◆›  CONTROLLER [→]     (the tab follows the device you touch)
120  ┌───────────────────────────────────────────────────┐  MOVEMENT
     │ [Esc]  [1][2][3][4][5][6] ░7 ░8 ░9 ░0              │ ▶█ Move                    [W][A][S][D]  ◣ 148-188
     │ [Tab ] [Q][W][E] ░R ░T ░Y ░U ░I ░O [P]             │ ┌ Camera + aim                    (mouse) ┐ 194
     │ ░Caps   [A][S][D][F] ░G ░H ░J ░K ░L                │ ┌ Lock-on                  [TAB] · (M)   ┐ 240
     │ [Shift   ] ░Z ░X ░C ░V ░B ░N ░M                    │ ┌ Dodge jump           [SPACE] · [SHIFT]  ┐ 286
     │ ░Ctrl   [          SPACE          ]                │  BATTLE
     │                                                   │ ┌ Move 1                          (L)    ┐ 368
 470 │  TRY IT                                 ╭──┬──╮   │ ┌ Move 2                          (R)    ┐ 414
     │  Press any key or button.               │L │R │   │ ┌ Move 3                           [Q]   ┐ 460
     │  [SPACE]  Dodge jump                    │  ▯  │   │ ┌ Move 4                           [E]   ┐ 506
     │                                         │     │   │ ┌ Swap               [1][2][3][4][5][6]   ┐ 552
     │                                         ╰─────╯   │ ┌ Mega Evolve                      [F]   ┐ 598
720  └───────────────────────────────────────────────────┘  SYSTEM
                                                           ┌ Pause                     [ESC] · [P]  ┐ 680-720
754  ──────────────────────────── Walk and run around the arena. ────────────────────────────
830                                    [↑][↓] Browse   [←][→] Device        [Esc] Back ━━━━━
```

**Tabs.** `zaTabs(F, ['Keyboard & mouse', 'Controller'], st.tab, ['ph-keyboard', 'ph-game-controller'], a, k => zaCtlTab(st, k))`, with **← / → caps instead of Q / E** (Q, E, LB and RB are test keys here). That needs a kit extension: `zaTabs(…, keys)`.
- **The tab follows the device:** when `INPUT.usingPad` flips, the screen switches to that device's tab, with its tab animation.
- It opens on the current device.

**Schematic panel** (x 96-856, y 120-720, `ZA.slabD`, r 14):

| Tab | Piece | Geometry (u) | Look |
|---|---|---|---|
| Keyboard | Keys | Key unit 56 (cap 50, gap 6). Row tops 148 / 204 / 260 / 316 / 372. Row 0: Esc at 128; 1-0 from 212 step 56. Row 1: Tab 128 (w 78); Q 212, W 268, E 324 … P 716. Row 2: Caps 128 (w 92); A 226, S 282, D 338, F 394 … L 674. Row 3: Shift 128 (w 120); Z 254 … M 590. Row 4: Ctrl 128 (w 64); Space 268 (w 330) | Used keys: `zaKeyFace('key', …)` (white cap, blue lip). Unused keys: a ghost cap, 1.5u stroke at 16% white, no fill, no label, so the block reads as a keyboard. Labels: TAB, SHIFT, SPACE, CTRL, ESC as text |
| Keyboard | Mouse | x 688-800, y 470-690, top r 56; button split at y 556, centre line x 744; wheel 18×40u at (735, 486) | Body `rgba(255,255,255,0.14)` + 2u stroke at 45%; LMB / RMB / wheel zones fill when lit |
| Controller | Body | `roundRect(196, 300, 560, 210, 105)` + grips: ellipses (300, 500, 78×104) and (652, 500, 78×104), one fill `rgba(255,255,255,0.12)`, no stroke | |
| Controller | Parts | LT (276, 228) and RT (676, 228) bump caps 96×34; LB / RB at y 272, 112×30. L stick (300, 372) r 34 with a knob r 22; D-pad cross at (380, 452), arms 22×64; R stick (572, 452); face buttons centred (652, 372): Y (652, 330), X (610, 372), B (694, 372), A (652, 414), r 19, `zaKeyFace('pad')` in the Xbox colours; View (430, 340), Menu (522, 340) | Live: the stick knobs offset by `INPUT.mx/my` and `INPUT.ax/ay` × 12u |
| Controller | Pad status | `zaPennant(92, 140, w, 24, …)` + text from x 200 | Connected: mint "CONNECTED" + the pad name `ZABody` 18u (`zaFit` 600u). None: 22% white pennant "NO CONTROLLER" + "Press any button on it while this window is focused." `ZABodyR` 16u at 80%; the drawing at 0.45 alpha. Non-standard mapping: gold pennant "NON-STANDARD" + "Buttons may be labelled wrong." Replaces the pink sentence (L861-862) |
| Both | Try it | x 128-640, y 470-700 (keyboard); y 620-700 (controller) | "TRY IT" `ZADisp` 13u tracked at 65%. Until the first press: "Press any key or button." `ZABodyR` 18u at 70%. Then the last action pressed: its glyphs at 44u + the action name `ZABody` 34u white; the one before at 60% alpha, 30u / 24u |

**List** (x 888, w 552): section labels (`ZADisp` 13u, 65%) at centre y 132 / 352 / 664. Rows 552×40 at y 148, 194, 240, 286 | 368, 414, 460, 506, 552, 598 | 680 (ends 720).
- Row: label `ZABody` 22u at x+20; glyphs right-aligned at x+w−16, 30u tall, alternatives separated by a 60% white "·". Builder §2.4 states.
- Only the active device's glyphs show; the other device is one ← / → away.

**Linkage.** The focused row lights its controls on the drawing: key faces fill `ZA.accent` with ink labels, mouse zones fill, pad discs get a 3u accent ring (their colours stay), sticks get the ring. Only one row lights at a time; the description shows that row's line.

**Live input.**
- A held key / button lights on the drawing (accent, cap pushed down 2u), and the matching row flashes (white 0.35 → 0 over 300 ms).
- The Try it line updates.
- `okHit()` no longer leaves. B, Esc, right-click and Backspace still go Back (B and Esc flash on the way out).

**Data** (replaces the `rows` literal at L842-846; the touch list at L841 stays):

```js
const ZA_CTL = [   // [section, label, keyboard glyphs, pad glyphs, live test {k: keyboard targets, p: pad parts}, description]
  ['MOVEMENT', 'Move', ['key_w', 'key_a', 'key_s', 'key_d'], ['xbox_ls'], { k: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], p: ['ls'] }, 'Walk and run around the arena.'],
  ['MOVEMENT', 'Camera + aim', ['mouse'], ['xbox_rs'], { k: ['move'], p: ['rs'] }, 'Turn the camera. Your moves fire where it points. Click the arena to capture the mouse.'],
  ['MOVEMENT', 'Lock-on', ['key_tab', 'mouse_mid'], ['xbox_rs'], { k: ['Tab', 'wheel'], p: ['r3'] }, 'Keep the camera on your opponent. On a pad, press the right stick in.'],
  ['MOVEMENT', 'Dodge jump', ['key_space', 'key_shift'], ['xbox_lb'], { k: ['Space', 'ShiftLeft'], p: ['lb'] }, 'A quick hop out of harm\u2019s way.'],
  ['BATTLE', 'Move 1', ['mouse_left'], ['xbox_a'], { k: ['lmb'], p: ['a'] }, 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.'],
  ['BATTLE', 'Move 2', ['mouse_right'], ['xbox_b'], { k: ['rmb'], p: ['b'] }, 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.'],
  ['BATTLE', 'Move 3', ['key_q'], ['xbox_x'], { k: ['KeyQ'], p: ['x'] }, 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.'],
  ['BATTLE', 'Move 4', ['key_e'], ['xbox_y'], { k: ['KeyE'], p: ['y'] }, 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.'],
  ['BATTLE', 'Swap', ['key_1', 'key_2', 'key_3', 'key_4', 'key_5', 'key_6'], ['xbox_rb', 'xbox_rs'], { k: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'], p: ['rb', 'rs'] }, 'Switch Pok\u00E9mon. On a pad, hold RB and point the right stick.'],
  ['BATTLE', 'Mega Evolve', ['key_f'], ['xbox_lt', 'xbox_rt'], { k: ['KeyF'], p: ['lt', 'rt'] }, 'Mega Evolve when your Pok\u00E9mon holds its Mega Stone.'],
  ['SYSTEM', 'Pause', ['key_esc', 'key_p'], ['xbox_start'], { k: ['Escape', 'KeyP'], p: ['menu'] }, 'Pause the fight and open the menu.'],
];
```

Live tests:
- **Keyboard:** `KEYS[code]`; `lmb` = `MOUSE.down`; `rmb` = `MOUSE.downR`; `move` = the pointer moved in the last 150 ms. `wheel` has no live test: middle-click arrives as `MOUSE.down` in core.js L119.
- **Pad:** `INPUT.cur.A / B / X / Y / LB / RB / LT / RT`; `menu` = `INPUT.pad?.buttons[9]?.pressed` (`START` also includes Esc); `r3` = `INPUT.pad?.buttons[11]?.pressed` (the lock-on input, input.ts L64); `ls` = `INPUT.usingPad && Math.hypot(INPUT.mx, INPUT.my) > 0.3`; `rs` = `INPUT.aimActive`.

**Motion:**

| t / event | Element | Motion |
|---|---|---|
| 0 → | tab bar | As Profile |
| 0.04 | panel | Alpha + y +16u → 0, 280 ms |
| 0.08 → | keys / pad parts | A left-to-right wave: scale 0.8 → 1, 160 ms easeOutBack(1.3), delay 0.08 + 0.2·(x − 96)/760 s |
| 0.06 → | list rows | x +32u → 0, 240 ms, 30 ms stagger |
| 0.30 / 0.36 | description / cursor | Grow / pop |
| tab | drawing, glyphs | Old drawing x ∓24u + fade, 140 ms easeInCubic; new from ±24u, 200 ms easeOutCubic. Underline slides 220 ms; diamond turns 90°. Row glyphs crossfade 120 ms, 20 ms stagger |
| select | row, drawing | Slab τ 35 ms; the row's keys fill accent over 120 ms and lift 2u (easeOutBack 160 ms) |
| press | key / button | Lit on the frame it goes down; cap −2u; release fades 160 ms. Row flash 300 ms |
| pad connects | status | Pennant pops 0.6 → 1, 180 ms; the drawing's alpha 0.45 → 1 over 240 ms |

### 7d. Code changes

1. **Glyphs** (`ZK` L71-80, `zaKeyFace` L83-105):
   - `key_tab: ['key', 'TAB', null, 1.7]`.
   - A new `'mouse'` kind replaces the Phosphor click glyphs: `mouse: ['mouse', '']`, `mouse_left: ['mouse', 'L']`, `mouse_right: ['mouse', 'R']`, `mouse_mid: ['mouse', 'M']`.
   - The new kind draws a white body outline (w 0.62h, h 0.92h, top r 0.31h, 1.5u at 90%) on the navy disc, split at 40% height. It fills the named half (or the wheel) with `ZA.accent`. Readable at 24u, and it fixes the HUD's PC slot glyphs (`_zaPcI`, L608) too.
2. **Draw** (replaces L836-865; the `touch` rows and the compact sizes stay for phones):
   - `zaBg('list')`; `zaTabs` with the arrow caps; the panel; `zaKbd(F, st, lit)` or `zaPad(F, st, lit)`; the list through a `drawMenu` call with `st.place` (as Settings), section labels, rows built from `ZA_CTL`; `zaDesc(ZA_CTL[st.sel][5], …)`; prompts; Back.
   - `lit` is the set of drawing targets: the focused row's `{ k | p }`, plus every currently held target.
   - On each visit (`st._n !== ZA.sceneN`): `st.tab = INPUT.usingPad ? 1 : 0; st._pad = INPUT.usingPad; st.sel = 0; st.leave = null`, so the screen always opens on the device in use.
3. **Update** (ui.js L265-268 has `update() { if (backHit() || okHit()) … }`; override it):

   ```js
   ControlsScene.update = function () {
     const st = this.st || (this.st = { tab: INPUT.usingPad ? 1 : 0, sel: 0 }); if (st.leave) return;
     if (st._pad !== INPUT.usingPad) { const first = st._pad === undefined; st._pad = INPUT.usingPad; if (!first) zaCtlTab(st, INPUT.usingPad ? 1 : 0); }   // the screen follows the device in your hands
     const wasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => KEYS[k]), d = wasd ? '' : INPUT.menu;   // W / S / A / D are test keys here
     if (d === 'left' || d === 'right') zaCtlTab(st, d === 'left' ? 0 : 1);
     else if (d === 'up' || d === 'down') { st.sel = clamp(st.sel + (d === 'up' ? -1 : 1), 0, ZA_CTL.length - 1); uiBlip(600, 0.03); }
     if (backHit()) zaMenuGo(st, () => setScene(this.back || MenuScene), 1);
   };
   function zaCtlTab(st, k) { if (st.tab === k) return; st._tabFrom = st.tab; st.tab = k; st._tabT = performance.now(); uiBlip(700, 0.03); }
   ```

   `this.back` is the pause menu's battle scene when opened from Pause (ui.js L436). Back returns there and the pause overlay is simply visible again, so no entrance is needed.
4. **Delete** the tip and pad sentences (L858-862): the tip is now Move 1-4's description, the pad state is the pennant.

---

## 8. Transitions between these screens

| From → to | Exit | Enter |
|---|---|---|
| Menu → Online / Profile / Settings | Menu's `zaMenuGo(−1)` (visual-front §4c) | Each screen's forward entrance |
| Online → Wait / Status (host, join) | Card dip 120 ms, then `zaMenuGo(−1)` | Wait: code cells pop one by one (§3e) |
| Wait / Status → Online (cancel) | `zaMenuGo(+1)` | Online's Back entrance (−24u, 180 ms) with the focus where it was |
| Online → Teams (Edit teams) | `zaMenuGo(−1)` | Teams' entrance (builder §3c). Teams' Back returns to Online once flow R5's `TeamsScene.back` lands |
| Profile ↔ 3D trainer | Tab rule (§2.5): `zaMenuGo(∓1)` toward the new tab | Underline slides from the old tab, diamond turns 90°. The 3D stage shows its 2D pastel until its alpha passes 0.6 |
| Profile / 3D trainer → Back | `zaMenuGo(+1)` | The origin's Back entrance |
| Settings → Controls / Credits | `zaMenuGo(−1)` | Forward entrance |
| Controls / Credits → Settings | `zaMenuGo(+1)` | Settings' Back entrance, cursor on the row that opened them |
| Pause → Controls → Pause | Pause is an overlay: no exit | Controls forward; Back shows the paused fight again |

`ZA.calm`: every row becomes a 120 ms fade.

---

## 9. Phones (`zaC()`)

The phone layouts stay (Profile L1416-1446, Online L1517-1569, TrainerScene's `C` branches, Settings' compact list, Controls' touch rows), as the kit rules. These changes still reach them:
- the new ground (no clip-art);
- R1's selection (through `drawMenu` and the `uiBtn` override);
- the copy fixes (Camera speed, Music volume, Sound effects, proper-case poses);
- the trainer stage's pastel and clipped hole;
- the spinner ring.

The 1536 frame would make their text too small.

---

## 10. Verification

Run the hidden-pane capture at 1536×864 (frame stepping, composite of both canvases). Repeat at 1920×1080 (u = 1.25) and 1280×720 (u = 0.833). Capture pad-active versions of Profile, 3D trainer and Controls.

1. **Grid.**
   - Header text (or the tab bar) and content start at x 96 on all five screens.
   - Content spans 120 → 720 (Online cards and tiles 180 → 708).
   - Description centre y 754 with hairlines from 96 to 1440; prompts and Back at y 830 (±1 px).
2. **One cursor, no glow.**
   - Exactly one lime `#b5d647` chevron per capture (Back's bar aside).
   - `rg -n "shadowBlur|glow:" ` inside the five draws returns nothing.
   - No "Esc" glyph twice on any capture; no prose hint pill.
3. **Online.**
   - Captures in three states: connecting (skeletons, no square spinner), none (cropped globe + CTA), and two fake lobbies (inject `OnlineScene.lobbies.set('Q7K2M', {…})` in the harness): two rows, the count pennant, the Quick join bar.
   - The six lead tiles appear once.
   - No profile chip.
   - Pad: `editCode` never calls `window.prompt` (stub it to throw).
4. **Profile.**
   - 23 tiles in a 6×4 grid at x 568-1440, y 120-720; no scrollbar.
   - Exactly one IN USE pennant.
   - Typing "q" while not editing switches the tab, not the name. F2 then "q" edits the name.
5. **3D trainer.**
   - Pixels at the four stage corners (97, 121), (855, 121), (97, 719), (855, 719) sample as the teal ground, not the stage.
   - No `#6fa456`-family green anywhere.
   - The name is `ZABody`, ink, proper case.
   - Pressing Enter plays `yes` once and then the selected pose.
6. **Settings.**
   - Every value's right edge at x 636 (±1).
   - Meter segment counts match `AUDIO.vol × 10`.
   - Clicking the label "Music volume" does not lower the music.
   - Toggle knob end positions differ by 28u.
   - The card spans 720-1440 × 120-720.
7. **Controls.**
   - Hold Space: the Space cap is lit in the same frame and the Dodge jump row flashes.
   - Enter does not leave.
   - Plug a pad: the tab switches to Controller and CONNECTED pops.
   - In a 4× crop, Move 1 and Move 2 glyphs differ in more than 30% of their pixels.
8. **Motion.**
   - At 144 Hz and 30 Hz (throttled), entrance durations match within one frame.
   - With `prefers-reduced-motion`: fades only (no bob, shimmer, ping or wave).

---

## 11. Open questions for the user

1. **One identity or two?** The portrait (23 LGPE busts) and the 3D body (17 Masters models) are separate picks today. Proposal: when the customiser lands, bake the portrait from the 3D trainer (bake.ts, §5d step 5) and retire the separate grid. Until then, keep both, under one tabbed screen.
2. **Online card art.** Your own bust on both cards (proposed) or fixed key art like the main menu? Which Pokémon for PUBLIC (proposed Dragonite + Eevee)?
3. **Settings order.** Moving Controls and Credits under INFO at the bottom changes the default selection to Camera speed. OK?
4. **Controls follows the device** you touch (no tab keys, because every key is a test key). OK?
5. **Busts for the 17 3D trainers** (list icons): bake them now from the GLBs already in `public/trainers/`, or wait for the customiser?
