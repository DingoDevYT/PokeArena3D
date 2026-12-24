# Visual review, battle HUD: the fight as you play it

Written 2026-12-24 against `0c8b6836` plus that day's working tree. Line numbers refer to `public/ui/za-theme.js` unless a file is named; they will drift as the file changes.

The working tree carries an uncommitted camera-near fade for the 3D trainers (`src/battle/trainer.ts` `visibility()`, `src/battle/battle3d.ts` `warmBodies` / `draw`). It was written after the captures (21:44 against 21:39-21:41), so `15-battle-mid.png` shows the trainer before that fade. §5 reviews the fade as it stands in the tree.

**Inputs**
- **Captures.** `reports/ui-audit/14-battle-start.png`, `15-battle-mid.png`, `16-battle-mid2.png`, `18-mid-fight.png`, `18-ko-callout.png`, with `13-countdown.png` for context.
  - The PNGs are 1920×1080 device px: the 1536×864 CSS viewport at DPR 1.25.
  - **Every coordinate in this doc is CSS px at 1536×864** (device px ÷ 1.25). `u` is the kit's frame scale (`visual-front.md` §2.1): "48u" is 48 px at 1536×864 and 60 px at 1920×1080 CSS.
  - Today's numbers were computed from the draw code at `zaHudS()` = 1.024 (so `mg` = 20.5) and checked against the captures.
  - The harness steps frames synchronously and never captures the mouse. So CLICK TO AIM shows in every frame and the crosshair in none. All portraits in these five captures had loaded (no Poké Ball placeholders).
- **Z-A refs.** All seven in `tools/src/research/za-refs/`. `za_battles.jpg` and `za_z-aclub.jpg` were cropped ×4-6 and pixel-sampled (§1). The others set the type and the splash language.
- **Code read.**
  - za-theme.js:
    - L19-365: tokens, `text`, `zaSplash`, `hudChip`, `portraitTile`, `zaMiniBall`, `zaBar`, `zaHp`.
    - L606-760: `drawHUD`.
    - L763-833: `zaBanner`, the `BattleScene` wrapper (choose-next, pause, results).
    - L1616-1667: `zaCountdown`, the Mega HUD fade.
  - `public/ui/render.js` L595-615 (`drawWheel`), L657-676 (`drawBattleOverlay`: the floats).
  - `public/sim/battle.js`:
    - L229-241 (`floatText`, `callout`) and L1248-1265 (hit feedback and its colours);
    - L1452-1453 (lifetimes: numbers 0.9 s, words 1.3 s, callouts 1.6 s);
    - L1321 (`freeSwap`), L759 (`choice`), L931 (`recharge`).
  - `public/sim/netsync.js` L162, L236-238 (the guest's floats and callouts are rebuilt from snapshots).
  - `public/ui/core.js` L130-181 (pad mapping, `INPUT.hit/held`).
  - In `src/`:
    - `src/battle/battle3d.ts` (`overlay()`, `toScreen`, `draw`, `warmBodies`);
    - `src/battle/camera.ts` (`place`, `update`, `crosshairPoint`);
    - `src/battle/trainer.ts` (`place`, `visibility`);
    - `src/battle/portrait.ts` L199-202, L318-323;
    - `src/battle/arenas/kit.ts` L180-317 (`solids` crown fades, `tallGrass`), `src/battle/arenas/plaza.ts` L211-216 (street trees);
    - `src/world/props.ts` L124-131 (`artMaterial`), L257-284 (`instanceProps`);
    - `node_modules/three` 0.187: `NodeMaterial.maskNode`, `screenCoordinate`, `Discard`.
- **Builds on** (same tokens and helpers; where this doc differs it says so in §1.3):
  - `visual-front.md` §2, the kit: `zaFrame`, tokens, the faces `ZADisp` / `ZABody` / `ZABodyR` (`ZA.fD/fB/fBR`), `ZA.calm`, `zaCursor`, `zaPennant`, and the motion rules.
  - `visual-prebattle.md` §2 and §5. It owns the countdown ring, GO, the capture prompt during the count, holding the HUD until "2", and hiding the foe tag until GO (`ZIS.foeK`). It also supplies `ZA.you` / `ZA.foe`, `zaSideSlab` and `zaPrompts`. It hands the trainer issue to this review (its C9).
  - `visual-builder.md` §2.1-2.3: `zaDt`, `zaMix`, `zaFit`, `zaPastel`, `zaLvPen`.
  - `vibecoded-tells.md` R3, R4, R7, R8, R11, R12, R13, R15, R16, R19, plus the "Battle log" calibration item.
  - `docs/improve/game-feel.md`: §3 (juice log), 4.4 (hit marker), 4.7 (KO cinematic), 4.10 (log, number colours), 4.11 (clash), 4.12 (charge ring), 4.13 (dodge), 4.14 (HP trail timing). This doc gives those their look. Their behaviour is as written there.

**House rules kept.** The generated files (`render.js`, `ui.js`, `core.js`, `online.js`, `teambuilder.js`) are overridden from za-theme.js, never edited; `drawBattleOverlay` and `drawHUD` are global functions, so reassigning them works (the theme already does this). 3D changes are named in `src/`. Nothing new is downloaded: the five extra Phosphor glyphs are already in `node_modules/@phosphor-icons/core/assets/bold` (checked), and `public/assets/ui/mega-symbol.png` already ships.

---

## 0. Verdict and order of work

Component for component, the HUD is the closest thing in the game to Z-A: a card at the bottom left, a rhombus palette at the bottom right and a tag over the foe. **In play it still reads as a generic mobile action game**, because of what sits on top of those components and what the camera does.

1. **The centre of the screen belongs to floating words, not to the fight.**
   - Hits *you take* print over *your own* Pokémon. It is the fighter closest to the camera, so the text gets the largest scale (×1.2-1.6): 46-72 px numbers and 36-61 px words, right in the line of sight to the foe.
   - `16-battle-mid2.png` has 8 at once: "Super effective!" ×3, "Critical!", 50, 88, 75 and +13.
   - Old ones are left where they spawned while the fighters move, so they scatter.
   - Z-A shows **no damage numbers at all**. Its words go into a log at the right edge (`za_battles.jpg`).
2. **The camera is blocked in four of the five captures.**
   - The player's own trainer stands between the lens and the Pokémon (`15`).
   - The lens is inside a street-tree canopy that fills 45-60% of the frame (`16`, `18`, `18-ko`).
   - A tall-grass bed fills the lower-left quadrant (`15`), and a lamp post and fence sit in the foreground (`18-ko`).
3. **The Z-A parts carry generic finishes.**
   - Glossy pill HP bars with a white rim; a sticker portrait (r 18, 3 px white rim); heavy 4-5 px black outlines on every word; ALL-CAPS names.
   - Four rhombi floating 40 px apart, each with a coloured neon glow.
   - Two navy pills for the clock and the foe's balls.
4. **Polish slips the user will catch** (measured, §4b):
   - The SPACE key cap ends 6 px and the party digits 7 px from the screen's bottom edge, while the card keeps 20 px.
   - The MEGA ring lands on the right move label whenever a Mega Stone is held.
   - On a pad, every rhombus is drawn at the wrong button's position (A is shown right, but it is the bottom button).
   - Move banners stack over the foe, each with a white "loading bar".
   - The foe's HP bar is pink at every HP.
   - CLICK TO AIM sits on the crosshair and under GO!.

**The fix is three moves, all straight from the refs.**
- **(a) Empty the centre.**
  - Numbers anchor to the HP bars they change.
  - Words go to the Z-A log.
  - Only the newest move banner is shown.
  - The prompt drops below the crosshair.
- **(b) Unblock the lens.**
  - The trainer moves off the chase line.
  - The camera stays over the court.
  - Near-lens props and grass dissolve.
- **(c) Re-finish every component** to the sampled Z-A values: flat stepped HP bar, steel-blue Lv pill, proper case, the tight rhombus cluster with a cyan cooldown liquid, Z-A's timer, Royale rows for the score, bracket lock-on.

| Phase | Work | Effort |
|---|---|---|
| P0 | Numbers re-anchored + word floats routed to the log (§4d.1-3). Newest banner only, no lifetime bars (§4d.6). Pad rhombus positions (§4d.4). Trainer off the chase line (§5d.1). Lens kept over the court and the plaza trees moved out (§5d.2-3). Near-lens dissolve for props and grass (§5d.4). Compact capture prompt (§3d.2) | M |
| P1 | Tokens and helpers (§2). Card, party, palette, utility rings, foe block and timer restyle (§4d.5-9). Readability seats (§4d.10) | M |
| P2 | Match panel (Royale rows, §4c.10). Bracket lock-on and crosshair states (§4d.11). KO beat (§6). Choose-next rebuild (§6) | M |
| P3 | Motion polish: entrance and exit, pings, card shake (§2.5). MEGA ring with the real symbol (§4c.5). Pad swap wheel (§4d.12). Shoulder-offset A/B (§5d.5) | S-M |

---

## 1. What Z-A's battle HUD does (measured at 1536×864)

### 1.1 Layout and shapes

Refs are 640×360, so every value below is ×2.4.

| Element | Ref | Measured | Today |
|---|---|---|---|
| **Card portrait** | battles, z-aclub | 99×99 at x 69, y 630-729. Radius ≈6. 2 px light rim. Pastel ground: blue-grey `#98b2d3` top → rose `#d18c85` → peach `#edbd95` bottom (sampled; `portrait.ts` `tint()` already renders this family) | 94×94 at (20.5, 704). r 18.4. **3 px solid white rim** |
| **Lv** | battles, z-aclub | Pill 78×24 at x 183, y 636. **Steel-blue `#6fa8b6`-`#82b5ca` with near-white text `#cafaff`-`#defaff`**. "Lv." smaller than the number. Then a 24 px gender disc | Navy chip `rgba(4,28,72,.85)`, white text. Then two full type pills "WATER" "ICE" (≈ 140 px) |
| **Name** | battles | "Chikorita": proper case, condensed semibold, white `#edf8fa`, glyphs 21-24 tall (≈ 30 px font) at x 186. Soft shadow, no outline | "LAPRAS", M PLUS Rounded 800, 27.6 px, 4.6 px dark stroke |
| **HP bar** | battles, z-aclub | **Flat** green `#41cd74` (`#49f67a` over dark grass). x 183-414 (231). Main 18 tall at y 699-717; a **foot** under the left 48 px reaching y 729 (bottom of the portrait) with a 45° step. Lost HP as a **coral chunk** `#f27b63`-`#ff7862`. "39/43" in white, right-aligned at x ≈ 408, **straddling the bar's bottom edge**. No rim, no gloss | Rounded pill 235×15, gradient + 32% white band + 85% white rim, white trail. Numbers 12 px *under* the bar |
| **Party** | battles, z-aclub | Tiles 51×48, step 61.5, at x 63+, y 765-813. Frosted light fill (white ≈30-45%). A **3 px green line under each tile**. Empty slots are outline only. **Active slot: teal `#5ba3bb` tile, a white glyph instead of the face**, shield point at the bottom (battles). Pale-cyan ◀ ▶ (`#b3f3f5`) at x 33-57 and 432-450 | Tiles 31×31 at x 36.9 + 37i. A sliver bar *inside* the tile. Active = cyan 3 px ring + 5 px lift. Digits 10.2 px under the row |
| **Move palette** | battles | Four rhombi ≈ 68-72 wide (half-diagonal ≈ 34), **edges nearly touching** (gap ≈ 3-6). Cluster centre ≈ (1216, 708). **Muted type fills** (grass `#5a9a4e`-`#608e4e`, fairy `#a1518c`), thin light rim, large white type glyph. **Cooldown: dark slate `#403e4b` with a light-cyan `#bff3ff` level rising from the bottom.** Labels at the outer tips in a condensed semibold ≈ 20 px, white with a soft shadow; the move in use is tinted **mint-cyan `#a7ecd7`** with **cyan chevrons** (`#73c4be`-`#7be6d4`) ▶ label ◀◆. No key glyphs (the four positions *are* the face buttons) | Centre (1259.5, 708.3), half-diagonal 36.9, centre distance 65.6: **edge gap 40.6 px**, plus a centre dot. Glossy gradient, **type-colour glow** (`shadowBlur` 14.7) on each ready rhombus, 2.5 px white rims, a 25.8 px key glyph inside the bottom tip. Cooldown fill in the type colour. Labels 16.4 px with a dark stroke |
| **Foe info** | battles | Over the foe, stacked tightly: "Lv. 15 ♂" in plain white text (no pill, **no name**), then the move banner when it acts, then a short HP bar ≈ 87×12 with the **normal ramp** (yellow `#e0ca5d` at low HP) on a dark track `#3e3f44` | "Lv.80" navy chip, "LAPRAS" caps with stroke, **pink bar at every HP**. Banners stack *above* the tag |
| **Move banners** | battles | Foe: flat coral slab `#bf5265`-`#c05857`, ≈ 225×36, square corners, white text ≈ 28 px, **no "!"**. Yours: teal `#49a6c5`-`#55a5bc`, ≈ 171×34, over your Pokémon | Rounded slab (r 6k), 2 px white rim, "Ice Beam!" with "!", a white **lifetime bar** under each, **up to 4 stacked** |
| **Battle log** | battles | Right edge, y 249-465: **three rows ≈ 66 tall**, 9 apart. Each row is a **side-coloured block** (foe `#c3455a`, you `#177b9b`-`#327d9d`) holding the Pokémon's portrait, then a **dark translucent strip** (`#292c3b`-ish) running **off the right edge**, with white sentence-case text ≈ 26 px: "It's not very effective on Chikorita." Newest at the bottom | None: floating words |
| **Lock-on** | battles | Two thin white **bracket arcs** "( )" ≈ 120×66 round the target, plus a small yellow double chevron | A pink ring that pulses 26-36 px, a pink triangle, and a 440×28 pink chevron bar with an eye at the top centre |
| **Top banner** | battles | The pink chevron bar with an eye: Z-A's **"a wild Pokémon has spotted you"** alert, not lock-on | Used as the lock-on indicator |
| **Timer** | z-aclub | **No pill.** Cyan stopwatch glyph (30 px) + "1:26.62" in white `#edffff` with a soft **cyan halo** `#8ad2e1`. Digits ≈ 24 tall (≈ 32 px font); right edge x 1468, centre y ≈ 86 | Navy pill 120.8×38.9 at (1394.7, 20.5), 21.5 px digits |
| **Score rows** | z-aclub | A cyan banner bleeding from the left edge with a big "2". Player rows `#94505b` / `#50a240` / `#6c4f9f`, **opaque at the outer end, fading out**: portrait square, number, 1 px divider, name | The foe's balls in a navy pill left of the clock; nothing for you |
| **Ring gauge** | z-aclub | Bottom-right corner (≈ 1440, 792): dark disc, **4 pink segments `#fab8ff`** with gaps | Dodge/swap/mega rings in navy with cyan arcs; MEGA rim cycles a rainbow `hsl()` |
| **Damage numbers** | battles, z-aclub | **None** | 46-72 px over the target, with a black stroke |

### 1.2 Type and colour roles, from the same refs

- **One body face** (condensed semibold) for everything in the fight: names, labels, banners, log, numbers. There is **no rounded face and no heavy outline**; legibility over 3D comes from soft dark shadows and from solid slabs (banners, log blocks, Lv pill).
- **Side colour is the only identity colour.** Coral = the foe (banners, log block); teal-blue = you. Green / yellow / red mean HP, on both sides. Cyan marks focus or readiness (chevrons, cooldown level, ◀ ▶, timer halo). Type colours appear only inside rhombi and type discs.
- **Density:** the HUD lives in four corners and one right-edge column. The **centre third of the screen holds only the foe's info and the two move banners.**

### 1.3 Corrections to other docs (from the pixel samples)

- **The Lv pill has light text on a mid steel-blue**, not dark text on a light pill. `vibecoded-tells.md` R4 and `visual-builder.md` §1 say "dark text". In the sample, the pill is `#6fa8b6`-`#82b5ca` and the glyphs are `#cafaff`-`#defaff`. This doc uses `#5aa6be` with `#eafcff`: about 3:1, slightly deeper than Z-A for small PC sizes. Builder's `zaLvPen` (za_tm's mint pennant) stays as it is for lists.
- **Log rows are dark strips with a side-coloured portrait block**, not "white rounded rows" (`game-feel.md` §4.10). Everything else in 4.10 stands.
- **Z-A shows no damage numbers.** This doc keeps PokeArena's numbers but anchors them to HUD bars (§4c.8), which is the smallest change that keeps the arena-fighter feel. §9 Q2 asks the user.
- **The chevron-and-eye bar is an alert banner.** It is the "you've been spotted" signal, so it should not be the lock-on indicator (`battle3d.ts` L310-321).

---

## 2. Shared HUD pieces (after the kit and prebattle §2)

### 2.1 Frame and safe area

The HUD hugs the real screen edges at any aspect ratio, so it does **not** use the kit's letterboxed `F.X()` / `F.Y()`. Sizes are ×`u`; positions are measured from the edges.

```js
// ---- battle HUD (docs/ui/visual-hud.md §2): sizes in u (the kit frame scale), positions from the screen edges
function zaHU() { const u = zaFrame().u; return { u, L: x => x * u, R: x => VW - x * u, T: y => y * u, B: y => VH - y * u }; }
```

**Safe area:** 48u left and right, 36u top and bottom. Two kinds of element may break it: the log strips and the match-panel slabs bleed to the edge by design (Z-A does the same).

**Grid** (u = 1, CSS px at 1536×864):

```
 x→ 0  48   100      160               392           768            1111 1130   1206   1282 1301        1488 1536
y 36  ░▐av▌ Lando ●●●●●●░░░░                                                                    ⏱ 0:24   (timer: right 1488, cy 52)
  84  ░▐av▌ Red   ●●●○●●░░░░                                                              [☂ Rain 4s]    (field tags from y 84)
                                       Lv. 80  Lapras            ┐
                                      ┌─ Ice Beam ─┐             │ foe block (follows the foe, §4c.6)
                                      ▬▬▬▬▬▬▬▬▬▬▬▬  88           ┘ numbers you deal at the bar's right end
 296                                                                   ██▌It's super effective on Lapras! ░░░░░░  ┐ log: 3 rows 48u,
 352                                      ( · )                        ██▌Lapras is paralyzed!            ░░░░░░  │ pitch 56u, newest
 408                                        ⊕  (768,432)               ██▌A critical hit on Lapras!       ░░░░░░  ┘ at the bottom
 476                                  [🖱 Click to aim]                   (only while the mouse is free)
 498-528                              ┌ Hydro Pump ┐                     (your banner, never above VH/2 + 66u)
 596  [1-6] Switch out ▁▁▁▁▁                                                           [Q]  Thunderbolt (cy 600)
 636  ┌───────┐ (Lv. 80)(W)(I)[PAR›                                                     ◆
      │ head- │ Lapras                                               Psychic  [E]◆   ◆[🖱] Hydro Pump   (cy 700)
      │ cam   │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬                                                      ◆
 732  └───────┘ ▙▬▬▬        1850/2009 −74                                               [🖱]
 764  ▛▀▀▀▜ ▢ ▢ ▢ ▢ ▢                                                              Ice Beam (cy 800)  (◎)  (◎)  (◎)
 828  ▙▄▼▄▟ ▔ ▔ ▔ ▔ ▔                                                                            [F] [1-6] [SPACE]
      party 44u, HP lines under                                       palette centre (1206, 700)   rings: bottoms at 828
```

### 2.2 Tokens

```js
// ---- battle HUD tokens (visual-hud §2.2), sampled from za_battles.jpg / za_z-aclub.jpg
Object.assign(ZA, {
  hpG: '#41cd74', hpY: '#e6c94b', hpR: '#ef5350',   // HP ramp, both sides (> 50%, > 20%, else)
  chunk: '#fb6856',                                   // lost-HP chunk (sampled #f27b63-#ff7862)
  hpTrack: 'rgba(1,14,34,0.55)',                      // empty part of a bar
  lvPill: '#5aa6be', lvText: '#eafcff',               // za_battles Lv pill (light text, §1.3)
  youD: '#2a8db0', foeD: '#c3455a', sys: '#46607a',   // log blocks: you / foe / field (prebattle's ZA.you #4faecc and ZA.foe #dc5f6f stay the banner fills)
  strip: 'rgba(12,18,34,0.62)',                       // log strip, prompt slab
  tile: 'rgba(255,255,255,0.26)', tileRim: 'rgba(255,255,255,0.45)', tileOn: '#5ba3bb',   // party tiles
  cdDark: '#363b4e', cdFill: 'rgba(191,243,255,0.8)', // rhombus on cooldown, the rising level
  cueM: '#a7ecd7', caret: '#b3f3f5',                  // move in use (label tint and chevron), party ◀ ▶
  shade: 'rgba(1,14,34,0.5)',                         // the HUD text shadow-outline (§2.4)
  megaSeg: '#f7a6ff',                                 // Z-A's mega ring segments
});
const zaHpCol = fr => fr > 0.5 ? ZA.hpG : fr > 0.2 ? ZA.hpY : ZA.hpR;
// type colours as Z-A's palette shows them: the standard TYPE_COLOR pulled 22% toward navy (Grass #7AC74C -> #63a146, sampled #5a9a4e-#608e4e)
const _zaDeep = {};
const zaTypeDeep = t => { const k = zaTypeKey(t) || 'normal'; return _zaDeep[k] ??= zaMix(TYPE_COLOR[k[0].toUpperCase() + k.slice(1)], '#182034', 0.22); };
```

`zaHp` (L364) and `zaBar` (L356-363) stay for menus (loading bar, choose-next until §6 lands). The HUD stops using them.

### 2.3 Type scale (×u; kit faces)

| Use | Face | Size | Notes |
|---|---|---|---|
| Timer digits | `ZABody` | 30 | Tabular cells (`zaTabNum`), cyan halo |
| Card name | `ZABody` | 28 | Proper case (R7). Mega: "Mega Charizard X" via `zaName` |
| Move labels | `ZABody` | 20 | Ellipsized at 150u (`zaFit`) |
| Card HP numbers | `ZABody` | 20 | Tabular cells, straddling the bar's bottom edge |
| Lv pill | `ZABody` | 19 (number) / 13 ("Lv.") | `ZA.lvText` on `ZA.lvPill` |
| Foe Lv / name | `ZABody` | 16 / 18 ("Lv." 12) | Scaled by the foe's distance factor k (0.85-1.25) |
| Banners | `ZABody` | 19 | No "!" |
| Log text | `ZABodyR` | 19 | Sentence case |
| Damage numbers | `ZABody` | hit 26, super-effective 32, crit 34 (tilted −8°), not very effective 22, heal and chip 20 | Colours in §4c.8 |
| Prompts | `ZABody` | 18 | Glyph 22-26u before the verb (R11) |
| Party key digit | `ZABody` | 13 | In the tile's top-left corner, keyboard only |
| Status pennant | `ZADisp` | 11, tracking 0.08 em | "PAR", with its glyph |
| Stage / screen chips | `ZABody` | 14 | "Atk ▲1", "Reflect 4" |
| Field tags | `ZABody` | 16 | "Rain 4s" |
| Match-panel names | `ZABody` | 20 | |

- Until the kit's fonts land, `ZA.fB = px => `${px}px Silkscreen, sans-serif`` (M PLUS Rounded 700, already shipped) is the stopgap. It is never the 800 weight.
- **XAG check at 1080p (u = 1.25):** every primary text is ≥ 18u = 22.5 px. The party digit (16.3 px) and the status pennant (13.8 px, wide caps) are secondary hints and are accepted. Today the party digits are 12.8 px and `LOCKED` 12.8 px (vibecoded-tells §3.2).

### 2.4 Helpers

```js
// HUD text over live 3D: the body face, a thin navy shadow-outline 0.09 em, nudged down 0.05 em (a soft drop shadow).
// Exception to the kit's no-stroke rule, for the HUD only: today's strokes are 4-5 px pure black; this is 1.5-2.5 px at 50%.
function zaHudText(s, x, y, px, col = '#fff', align = 'left', face = 'B') {
  ctx.save(); ctx.font = face === 'D' ? ZA.fD(px) : face === 'R' ? ZA.fBR(px) : ZA.fB(px); ctx.letterSpacing = '0px';
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, px * 0.09); ctx.strokeStyle = ZA.shade; ctx.strokeText(s, x, y + px * 0.05);
  ctx.fillStyle = col; ctx.fillText(s, x, y); ctx.restore();
}
// digits in fixed cells (Barlow's figures are proportional), right-aligned at xr: the clock and HP numbers don't jitter. Returns the width.
function zaTabNum(s, xr, y, px, col = '#fff', glow = null) {
  ctx.save(); ctx.font = ZA.fB(px); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const cw = ctx.measureText('0').width, ch = [...String(s)], xs = []; let x = xr;
  for (let i = ch.length - 1; i >= 0; i--) { const w = /\d/.test(ch[i]) ? cw : ctx.measureText(ch[i]).width; x -= w; xs[i] = x + w / 2; }
  ctx.lineWidth = Math.max(1.5, px * 0.09); ctx.strokeStyle = ZA.shade; ch.forEach((c, i) => ctx.strokeText(c, xs[i], y + px * 0.05));
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = px * 0.35; }
  ctx.fillStyle = col; ch.forEach((c, i) => ctx.fillText(c, xs[i], y));
  ctx.restore(); return xr - x;
}

// Z-A's HP bar (za_battles.jpg): flat, a deeper "foot" under the left end with a 45° step, the lost chunk in coral, no gloss, no rim.
// (x, y) = top-left of the main bar; w x h = main bar; fw / fh = foot width / extra depth (0 = a plain bar: the foe's)
function zaHpPath(x, y, w, h, fw, fh) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h);
  if (fw > 0 && fh > 0) { ctx.lineTo(x + fw + fh, y + h); ctx.lineTo(x + fw, y + h + fh); ctx.lineTo(x, y + h + fh); } else ctx.lineTo(x, y + h);
  ctx.closePath();
}
function zaHpBar(x, y, w, h, hp, fw, fh, u) {   // hp = zaHpFollow() state
  ctx.save(); zaHpPath(x, y, w, h, fw, fh); ctx.fillStyle = ZA.hpTrack; ctx.fill(); ctx.clip();
  if (hp.chunk > hp.fr) { ctx.fillStyle = ZA.chunk; ctx.fillRect(x + w * hp.fr, y, w * (hp.chunk - hp.fr), h + fh); }
  if (hp.up < hp.fr) { ctx.fillStyle = 'rgba(190,255,214,0.85)'; ctx.fillRect(x + w * hp.up, y, w * (hp.fr - hp.up), h + fh); }   // a heal grows in
  ctx.fillStyle = zaHpCol(hp.fr); ctx.fillRect(x, y, w * Math.min(hp.fr, hp.up), h + fh);
  if (hp.flash > 0) { ctx.globalAlpha = hp.flash; ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w * hp.fr, h + fh); ctx.globalAlpha = 1; }   // 60 ms on drops >= 5% (game-feel 4.14)
  ctx.restore();
  zaHpPath(x, y, w, h, fw, fh); ctx.lineWidth = Math.max(1, u); ctx.strokeStyle = 'rgba(1,14,34,0.55)'; ctx.stroke();   // 1u dark edge: holds on bright floors
}
// Frame-rate-independent HP followers (R8; game-feel 4.14's timing): the chunk holds 0.35 s, then drains (tau 0.2 s); a heal grows in (tau 0.12 s)
function zaHpFollow(st, fr, dt) {
  if (st.fr === undefined) Object.assign(st, { fr, chunk: fr, up: fr, hold: 0, flash: 0, hitT: -9 });
  if (fr < st.fr - 1e-4) { if (st.fr - fr >= 0.05) st.flash = 1; if (st.fr - fr >= 0.08) st.hitT = performance.now(); st.hold = 0.35; st.up = Math.min(st.up, fr); }
  st.fr = fr;
  if ((st.hold -= dt) <= 0) st.chunk += (fr - st.chunk) * (1 - Math.exp(-dt / 0.2));
  if (st.chunk < fr) st.chunk = fr;
  st.up += (fr - st.up) * (1 - Math.exp(-dt / 0.12)); if (st.up > fr) st.up = fr;
  st.flash = Math.max(0, st.flash - dt / 0.06);
  return st;
}

// za_battles Lv pill: steel blue, light text, "Lv." smaller than the number. Returns its width
function zaLvPill(x, y, h, lv, u) {
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  ctx.font = ZA.fB(h * 0.56); const a = ctx.measureText('Lv.').width; ctx.font = ZA.fB(h * 0.84); const b = ctx.measureText(String(lv)).width;
  const w = 9 * u + a + 4 * u + b + 9 * u; zaRR(x, y, w, h, h / 2); ctx.fillStyle = ZA.lvPill; ctx.fill();
  ctx.fillStyle = ZA.lvText; ctx.font = ZA.fB(h * 0.56); ctx.fillText('Lv.', x + 9 * u, y + h / 2 + u);
  ctx.font = ZA.fB(h * 0.84); ctx.fillText(String(lv), x + 9 * u + a + 4 * u, y + h / 2 + u);
  ctx.restore(); return w;
}
// status pennant (kit zaPennant): status colour, its game-icons glyph, wide caps. Returns its width
function zaStatusTag(x, y, h, label, col, u) {
  ctx.save(); ctx.font = ZA.fD(11 * u); ctx.letterSpacing = 0.9 * u + 'px'; const tw = ctx.measureText(label).width, w = 6 * u + h * 0.8 + 4 * u + tw + h * 0.36 + 8 * u;
  zaPennant(x, y, w, h, col); ZI.draw(ctx, ZA_STATUS_ICON[label] || 'gi-spiral-bloom', x + 6 * u + h * 0.4, y + h / 2, h * 0.72);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 10 * u + h * 0.8, y + h / 2 + u);
  ctx.restore(); return w;
}
// a portrait as a white silhouette (the active party slot) or in grey (fainted): baked once per image
const _zaSil = new Map();
function zaPortraitAs(im, mode) {   // mode 'white' | 'grey'
  if (!im || !im.naturalWidth) return null; const k = im.src + '|' + mode; let c = _zaSil.get(k); if (c) return c;
  if (_zaSil.size > 48) _zaSil.clear();
  c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
  if (mode === 'grey') g.filter = 'grayscale(1) brightness(0.8)';
  g.drawImage(im, 0, 0, 96, 96); g.filter = 'none';
  if (mode === 'white') { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, 96, 96); }
  _zaSil.set(k, c); return c;
}
```

The grey cache also closes R19's "`ctx.filter` per fainted portrait per frame" (L685, L792).

**Icons.** Add `lock-simple timer` to the Phosphor list in `tools/src/icons-src/build-icons.mjs` L6 and to `ZI.preload` (L58). Prebattle §2.2 already adds `sun cloud-rain wind snowflake`. All of these exist in `node_modules/@phosphor-icons/core/assets/bold`.

### 2.5 Motion rules for the fight

These are the kit's rules (visual-front §2.5), plus:

- **One HUD clock.** `ZH.t0` is set when the HUD starts to show: the rising edge of the fade wrapper's `k`. With prebattle §5, that is "2" in the countdown; without it, the first battle frame. Entrance staggers are offsets from `ZH.t0`. `ZH.dt` is the measured frame time, so every follower uses `1 − exp(−dt/τ)` (R8).
- **Nothing in the centre third moves unless the fight did.** No idle loops sit near the crosshair; breathing is reserved for prompts and the MEGA ring.
- **Event beats stay under 300 ms.** Banners open in 140 ms, numbers pop in 120 ms, pings last 260 ms, log rows enter in 200 ms.

| Element | Enter (from `ZH.t0`) | Idle | On change | Exit (`B.over`, Mega, KO cine) |
|---|---|---|---|---|
| Card | x −24u → 0 + alpha, 320 ms easeOutCubic | none | Hit ≥ 8% max HP: x ±4u damped sine (18 Hz, τ 60 ms), 180 ms | x −24u + alpha, 200 ms easeInCubic |
| Party tiles | Scale 0.8 → 1 easeOutBack(1.4), 220 ms, staggered 30 ms from 60 ms | none | Swap: the pennant slides to the new slot, 160 ms easeInOutCubic. Faint: the tile greys over 300 ms with one coral rim pulse | With the card |
| Rhombi | Scale 0.6 → 1 easeOutBack(1.4), 240 ms, in the order top, left, right, bottom, 40 ms apart from 80 ms. Labels: alpha 200 ms from 200 ms | Charging: cyan rim, inner outline grows with `pow` (game-feel 4.12) | Press: scale dip to 0.92 and back (sine), 140 ms. Ready: cyan ping 1 → 1.25 rhombus, 260 ms easeOutCubic. Cooldown level rises linearly | Scale 0.9 + alpha, 200 ms |
| Utility rings | Scale 0.8 → 1 + alpha, 220 ms from 240 ms | MEGA glow breathes 0.7 ↔ 1 (1.4 s sine) | Ready: ping as the rhombi (game-feel 4.13) | With the rhombi |
| Timer | y −12u → 0 + alpha, 260 ms | none | none | alpha 200 ms |
| Match rows | x −40u → 0, 300 ms easeOutCubic, 60 ms stagger | none | Faint: the pip pops 1.3 → 1 (160 ms) with a coral flash | alpha 200 ms |
| Foe block | alpha 200 ms after GO (`ZIS.foeK`, prebattle) | none | Banner opens; HP chunk hold + drain. Faint: holds 650 ms, then fades over 300 ms | alpha 200 ms |
| Banners | Width 20% → 100% from the centre, 140 ms easeOutCubic; text alpha from 60 ms | Hold until t = 1.3 s | A newer one replaces it: the old one exits in 100 ms | alpha + y −6u, 200 ms easeInCubic |
| Damage numbers | Pop 1.35 → 1, 120 ms; crit tilted −8° | Rise 16u over 0.8 s easeOutCubic | Merge (sim adds into it): re-pop 1.15 → 1, 90 ms | Fade 0.54 → 0.9 s |
| Log rows | x +48u → 0 + alpha, 200 ms easeOutCubic; rows above slide up (τ 60 ms) | none | A repeat refreshes its row (no new row) | alpha + x +24u, 220 ms easeInCubic; a 4th row sends the oldest out in 120 ms |
| Lock brackets | Radius 1.4R → R, easeOutBack(1.4), 180 ms | Radius breathes ±3% (1.2 s) | none | Radius → 1.2R + alpha, 120 ms |
| Prompts | alpha 160 ms | alpha breathes 0.8 ↔ 1 (1.6 s) | none | alpha 160 ms |

**`ZA.calm`** (prefers-reduced-motion): every translate and scale becomes a 120 ms fade, with no breathing, no shake and no tilt.

### 2.6 Routing: where every float and callout goes

The sim keeps creating `B.floats` and `B.callouts` exactly as now. Host and guest both have them (netsync rebuilds the guest's from snapshots), so all routing happens on the drawing side.

| Source (sim) | Today | Goes to | Look |
|---|---|---|---|
| Damage number on the foe (`'^\d+$'`, at the foe) | Over the foe, 46-54 px | **Foe block**: the right end of its HP bar, max 2 | §4c.8, colour by kind: `#ffef5a` crit, `#ff7a59` super effective, `#bbb` not very effective, `#fff` normal |
| Damage number on you | **Over your Pokémon, mid-screen, up to 72 px** | **Your card**: right of the HP numbers, max 2 | Same, 0.85× |
| `+N` heal, `-N` chip (psn `#d38cff`, brn `#ffa860`) | Floating | The same anchors as numbers | Mint `#7cf0a4` / lilac `#d8a6ff` / amber `#ffb27a`, 20u |
| Super effective / Not very effective / Critical! / No effect / Immune / Floating! | Floating, stacking | **Log** (defender's side colour) | "It's super effective on Lapras!" (§4d.2 table) |
| Status: BRN PAR PSN TOX SLP FRZ, Confused, Seeded, Taunted, Drowsy... | Floating ("PAR" in grey in `15`) | **Log**, plus the status pennant on the card or the foe block (pops) | "Lapras is paralyzed!" |
| Stat change `ATK+1` … | Floating | **Log**, plus chips on the card or the foe block | "Lapras's Attack rose!" |
| Protected!, Hung on!, Endured!, Flinched, Interrupted, Woke up!, Thawed, Balloon popped!, Knocked off X, Traced X, Lum Berry!, Shed Skin!, Slept & healed!, X up!, Dragged out!, Blown away!, ATK maxed!, Unaffected, Absorbed spikes, Doused!, Needs snow | Floating | **Log** | §4d.2 table; unknown strings are logged as written |
| `Dodged!` | Floating | **Stamp** in the dodger's banner slot, 0.8 s | White slab, side-colour text, "Dodged" (game-feel 4.13's "DODGE!" for perfect dodges uses the same slot) |
| `CLASH!` | Floating 26 | game-feel 4.11's splash. Until that lands: a stamp in your banner slot | |
| Callout `{Move}!` | Banner over the user, **up to 4 stacked** | **Banner**, newest per side only, without "!" | §4c.7 |
| Callout "Go! X!", "X fainted!", "X Mega Evolved!", "X transformed into Y!", "Hazards cleared!" | Banner over the fighter | **Log**. The foe's "Go! X!" reads "Red sent out X!" | |
| Callout side −1 (weather, terrain) | Stroked text at the top centre (L642) | **Log**, neutral block with the weather glyph or the terrain's type glyph | "It started to rain!" |
| `freeSwap > 0` | Stroked text at the bottom centre (L731) | **Prompt slab** above the card | §4c.11 |
| `vol.recharge > 0` | Stroked text at the bottom centre (L732) | **Slab on the palette** | §4c.4 |

---

## 3. Battle start (`14-battle-start.png`)

### 3a. What reads as generic

- The whole HUD is already up on the first frame, so the fight never assembles. The countdown and GO! carry all of the start's drama, and prebattle §5 redesigns those.
- **A boxed tutorial pill, "CLICK TO AIM", sits at the crosshair**, the most valuable pixel on screen. It is a web-onboarding idiom.
- During the count the palette is drawn "unavailable" (dim, labels at 65%; `13-countdown.png`) and then snaps to ready at GO. It reads as a bug, not as a beat.

### 3b. Polish defects (today)

| # | Defect | Measured | Where |
|---|---|---|---|
| S1 | GO! covers the foe tag and CLICK TO AIM | GO! is centred at y 363, 246-283 px tall. Foe tag at about (700-805, 263-290); pill at 686-850 × 460-484 | `zaCountdown` L1626-1628 (prebattle C1-C3) |
| S2 | The timer reads "0:00" through the count | Pill at (1394.7, 20.5) | L629-631 |
| S3 | The palette looks broken during the count, then flips at GO | Labels at alpha 0.65, rhombi dim in `13`; all four ready together in `14` with no beat | L703-718 (`ready = canUse(...)` is false while `B.countdown > 0`) |
| S4 | The pill's cyan stroke `#7ff6ff` and navy fill are off-token | `rgba(6,32,80,.75)`, r 12 | `battle3d.ts` L334-335 |
| S5 | Your trainer is in the shot at the start (prebattle C9) | See §5 | `trainer.ts` L149-157 |

### 3c. Redesign

- **Countdown and GO**: exactly prebattle §5c, with its ring at (768, 150u), the GO band, the HUD held until "2", the foe block hidden until GO, and the capture prompt at the bottom centre during the count.
- **HUD entrance at "2"**, per §2.5. The card slides in from the left. The party pops in with a 30 ms stagger. The rhombi pop top, left, right, bottom, 40 ms apart, and the labels follow. The timer drops 12u. The match rows slide in from the left.
- **The count charges the palette.** While `B.countdown > 0`, every rhombus draws its cooldown style with level `1 − cd / 3` (cd = `B.countdown`), so the cyan rises with 3-2-1. At GO all four **ping** (§2.5, top → left → right → bottom, 40 ms apart) and their labels flash `ZA.cueM` for 300 ms. The palette becomes the start signal for your hands, just as GO is for your eyes.
- **Timer hidden until GO.** It fades in over 200 ms at GO, already counting.
- **No CLICK TO AIM pill at the centre**, ever. During the count, prebattle's bottom-centre prompt is used. In the fight, §4c.12's compact prompt appears only while the mouse is actually free.

### 3d. Code changes

1. **Palette charge.** In `zaMoves` (§4d.5): `const cdN = B.countdown > 0 ? B.countdown : 0; const lv = cdN ? 1 - ZA.c01(cdN / 3) : 1 - ZA.c01(cd / max);` and treat `cdN > 0` as "cooling". On the frame `B.countdown` reaches 0, set `st.rdy[i] = now + 40 * ORDER[i]`, where `ORDER = { top: 0, left: 1, right: 2, bottom: 3 }` by position, so the pings fire in sequence.
2. **Capture prompt** (`src/battle/battle3d.ts` `overlay()` L332-336). Replace the `else if` branch:

   ```ts
   } else if (!this.camera.locked && !touchOn() && !((b.countdown ?? 0) > 0) && !((b.goT ?? 0) > 0.15)) {
     // the mouse is free mid-fight: a compact glyph + verb under the (dimmed) crosshair, never a box on it (visual-hud §4c.12)
     const u = Math.min(VW / 1536, VH / 864), y = VH / 2 + 44 * u, t = performance.now() / 1000, a = 0.8 + 0.2 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI / 1.6));
     c.save(); c.globalAlpha *= a; c.font = `${18 * u}px ZABody, "Arial Narrow", sans-serif`;
     const tw = c.measureText('Click to aim').width, w = 22 * u + 8 * u + tw + 24 * u, x = VW / 2 - w / 2;
     c.beginPath(); c.roundRect(x, y - 15 * u, w, 30 * u, 6 * u); c.fillStyle = 'rgba(1,22,51,0.62)'; c.fill();
     (window as any).ZA_ICONS?.draw(c, 'ph-mouse-left-click', x + 12 * u + 11 * u, y, 22 * u, '#fff');
     c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Click to aim', x + 12 * u + 22 * u + 8 * u, y + u);
     c.restore();
   }
   ```

   The crosshair (L324) also draws, at alpha 0.45, while the mouse is free (§4d.11), so the player can see where the aim will be.

   **`src/` can't see za-theme's tokens yet.** `const ZA` at the top level of a classic script is a global *lexical* binding, not a `window` property; only `window.ZA_ICONS` is published (L57). Add `window.ZA = ZA;` after L23 so the TypeScript side can read `ZA.calm` and the colours (§4d.11). Prebattle §5d.6's `window.ZA?.fB` needs it too.
3. **Timer hidden until GO**: in `zaTimer` (§4d.8), `if ((B.countdown || 0) > 0) return;` and `alpha = ZA.c01((0.9 - (B.goT || 0)) / 0.2)` while `B.goT > 0`.

---

## 4. The fight HUD (`15-battle-mid.png`, `16-battle-mid2.png`, `18-mid-fight.png`)

### 4a. What reads as generic

- **Floating combat text.** Big rounded numerals with thick black outlines, rising from whoever was hit, plus a pile of exclamations ("Super effective!" ×3). It is the default "RPG damage text" of a thousand mobile games, and it is anchored to the wrong body: *your* Pokémon, near the lens.
- **The same finish everywhere.** Every element is a rounded navy pill or a rounded rect with a light rim: the Lv chip, the type pills, the timer, the foe's balls, the CLICK TO AIM box, the key caps and the ring gauges. That is the "nested rounded rectangles, one radius, one glass" tell (vibecoded-tells §2.1).
- **Glow as emphasis.** Each ready rhombus glows in its type colour (`shadowBlur` 14.7), the MEGA rim cycles a rainbow, and the countdown and GO glow. Z-A's palette is flat.
- **ALL CAPS + outline on names** ("LAPRAS"), the "arcade" voice. Z-A says "Chikorita".
- **Decorations that do nothing.** The ◀ ▶ party carets do nothing on PC (swaps are 1-6). The centre dot of the palette means nothing. The white lifetime bars under banners only count down a timer.
- **Two hard-coded colour systems.** The overlay in `battle3d.ts` uses `#e8456b`, `#35e6d6` and `#7ff6ff`, while the HUD uses `ZA.pink` / `ZA.cyan` (R3).

### 4b. Polish defects (today)

| # | Defect | Measured | Where |
|---|---|---|---|
| H1 | **Incoming damage and words float over your own Pokémon at the screen centre** | Sizes `(16 + 1.6·size)·Z·pop` for numbers and `(13 + 1.4·size)·Z·pop` for words. Your Pokémon is about 5 m from the lens (Z ≈ 1.2-1.6), so numbers are 46-72 px and words 36-61 px, with pop up to ×1.7. In `16`: 8 items in x 416-760, y 264-544. In `18`: "Critical!", "Not very effective", "172" at x 640, y 290-377 | `render.js` L660-674 (`drawBattleOverlay`); spawn points `battle.js` L1262-1265 |
| H2 | **Word pile-ups** | The sim dedupes a word only within 0.6 s and 40 px (L236). Laser ticks and multi-hits spawn new ones. The overlap pass (L669) pushes each newer one up, which builds columns | `render.js` L668-670 |
| H3 | **Scatter** | `toScreen` snaps a float to a fighter's head only within 70 px (`battle3d.ts` L287). Older floats stay where the fighter was: "Super effective!" at x 428, 480 and 644 in `15` | `battle3d.ts` L281-291 |
| H4 | **The status word duplicates the chip** | "PAR" float in grey at (564, 438) in `15` while the PAR chip shows at (20.5, 676) | `battle.js` L467 |
| H5 | HP bars glossy | Vertical gradient + white band at 32% height + 85% white rim; white 70% trail | `zaBar` L356-363 |
| H6 | **HP numbers sit under the bar** | Bar at y 763.3-778.7; "1850/2009" at y 790.9 (16.4 px) | L667-669 |
| H7 | Sticker portrait | r 18.4, 3 px solid white rim at (20.5, 704), 94.2² | L651-654; `portrait.ts` L202 hard-codes `18 * S` |
| H8 | Caps name with a heavy stroke | "LAPRAS", 27.6 px, stroke `max(2, size/6)` = 4.6 px | L658, L666; `text()` L150 |
| H9 | Navy Lv chip + two full type pills | Row from x 127 to about 330, 21.5 tall | L656-657 |
| H10 | **Status and stage chips float outside the card** | Chips at (20.5, 676.4) above the portrait, not on the Lv row (x 127). Screens as 12 px text lines above them | L672-677 |
| H11 | **Party digits 7 px from the screen bottom, 10.2 px tall** | Digits at y 851.7; tiles 31² at y 812.5; carets at x 26.6 / 258.9 | L679-690 |
| H12 | **Ring key caps 6 px from the bottom edge** | SPACE cap 835-857.7; 1-6 cap 829.6-848.8. The card's margin is 20.5 | `zaRing2` L616-619, L725-729 |
| H13 | **MEGA ring on the right move label** (Mega Stone held; from code) | Ring at (1484.9, 724), r 23.9 → x 1461-1509, y 700-748. The "Hydro Pump" label is left-aligned at x 1372.2, y 708.3, 16.4 px, about 100 px wide → it reaches 1472. Any right-slot name over 89 px collides | L730, L717 |
| H14 | **The palette floats apart** | Centre distance R = 1.78·hd = 65.6 with hd 36.9 → edge gap √2·(R − hd) = **40.6 px**, plus a centre dot | L699, L723 |
| H15 | **Glow + gloss on ready rhombi** | `shadowBlur` 14.7 in the type colour, up to 4 blur passes per frame; white → type gradient | L705-708 |
| H16 | Key glyph inside the rhombus | 25.8 px at y + 19.2, over the lower half of the type glyph | L715 |
| H17 | Cooldown fill is the type colour | Z-A: dark + cyan level | L709 |
| H18 | **Pad positions do not match the buttons** | Standard mapping: A = `buttons[0]` = the **bottom** face button, B right, X left, Y top (`core.js` L130, L148). The palette puts A **right**, B **bottom**, X **top**, Y **left** (`_zaPos` L609, the Switch layout). Every slot is drawn at the wrong place for every pad | L608-609 |
| H19 | `LOCKED` in 10.2 px pink under a choice-locked rhombus | Below XAG | L721 |
| H20 | **Move banners stack, each with a lifetime bar** | Foe: `up = 108k + slot·36k`; up to 4 (`B.callouts` cap). White bar `(w − 6)·(1 − t/1.6)` under each. "Ice Beam!" keeps the "!" | L746-758 |
| H21 | Foe HP pink at every HP | `['#ff8aa6', '#e8456b']` / `['#ff8aa6', '#d92b4b']` | L742 |
| H22 | Foe tag scale range ×0.8-1.95 | `k = clamp(p.k, 0.8, 1.5)·S·1.3` | L737 |
| H23 | Timer and foe balls in two pills | Pills of 147.3 and 120.8 × 38.9, 7.3 apart; the foe's party is the only score on screen | L628-637 |
| H24 | Field callouts as stroked text at the top centre | `text(c.s, VW/2, mg + 20·S + i·24·S, 18·S)` | L642 |
| H25 | Free-swap and recharge as stroked text at the bottom centre | y = VH − 80·S = 782 | L731-732 |
| H26 | **CLICK TO AIM on the crosshair** | 164 × 24 at (686, 460), 28 px under the screen centre, every frame the mouse is free | `battle3d.ts` L332-336 |
| H27 | Lock-on uses the alert bar | A 440 × 28 pink bar at the top centre, animated chevrons, the whole time you are locked on | `battle3d.ts` L315-321 |
| H28 | Crosshair dot `#35e6d6` | A fourth cyan | `battle3d.ts` L330 |
| H29 | About ten radii in one HUD | Portrait 18.4, party 8.2, chips 7.7 (h·0.36), pills h/2, banners 6k, timer 19.5, CLICK pill 12, rings round, rhombi sharp | L630-757 |
| H30 | Frame-rate-dependent HP trail | `lerp(hpShow, fr, 0.08)` per draw: 2.4× faster at 144 Hz | L659, L741 |

### 4c. Redesign: `za_battles.jpg`, element by element

Every position below is CSS px at 1536×864 (u = 1). Positions are measured from the edges with `zaHU()`.

**4c.0 Readability seats.** Two soft radial darkenings sit under the bottom clusters, centred on the bottom corners: `rgba(1,14,34,0.34)` → 0 over r 520u (left) and r 560u (right). Z-A's floors read darker at the bottom; this makes white text hold on PokeArena's pale plaza stone and snow without outlines. They are invisible on dark arenas.

**4c.1 The card (you), bottom left**

| Part | Spec |
|---|---|
| Portrait | x 48, y 636, 96 × 96, r 10. The head-cam renders under it; it publishes `ZA_PORTRAIT_RECT = { x, y, w, h, r }`. Rim: 2u `rgba(255,255,255,0.75)` inside, then a 1u `rgba(1,14,34,0.35)` hairline outside. Not live yet: `zaPastel(x, y, 96, 96, type, 10)` (builder §2.3) and the PMD face, clipped |
| Row 1 (y 640-662) | `zaLvPill(160, 640, 22u)`. Then type discs, 22u (`zaTypeBadge`, rim 1.5u), 4u apart: icons only, no pills (the Z-A gender-disc slot). Then the status pennant (`zaStatusTag`, 22u, status colour `ZA_STATUS`). Then stage chips: 22u slabs `rgba(1,14,34,0.62)` r 4u with a ▲ mint `#7cf0a4` / ▼ coral `#ff9aa8` glyph and "Atk 1", `ZABody` 14u. Screens follow as "Reflect 4". **Overflow past x 440** wraps to a row at y 606 above the portrait, left edge 48 |
| Name | x 160, centre y 685, `ZABody` 28u, white, `zaHudText`, proper case (`zaName(m.sp)`). Illusion `(as X)` follows in `ZABodyR` 20u at 70% |
| HP bar | `zaHpBar(160, 703, 232, 15, hp, 44, 14, u)`: main 703-718, foot under x 160-204 down to y 732, **the same bottom edge as the portrait**. Ramp `ZA.hpG/Y/R`, chunk `ZA.chunk`, track `ZA.hpTrack` |
| HP numbers | `zaTabNum('1850/2009', 388, 725, 20u)`: right-aligned at x 388 and centred on y 725, so the digits straddle the bar's bottom edge (718) as in the ref |
| Incoming numbers | Left-aligned at x 398, centre y 712 (just past the bar's end). §4c.8 |
| Hit shake | `hp.hitT` (a drop ≥ 8% max HP) shakes the whole card group, §2.5 |

**4c.2 Party row**

| Part | Spec |
|---|---|
| Tiles | 44 × 44, r 6, x = 48 + 52i, y 768. Fill `ZA.tile`, 1u rim `ZA.tileRim`, portrait inset 3u. **The first tile's left edge lines up with the portrait's (x 48)** |
| HP line | Under each tile at y 817, full tile width, 3u. Track `ZA.hpTrack`, fill `zaHpCol`. Fainted: track only, with a 1u coral `#ff9aa8` cap at the left end |
| Active slot | A shield over the tile: x 48 + 52i, y 764-820 with a V point to y 828 (8u deep, 12u wide). Fill `ZA.tileOn`. **The Pokémon as a white silhouette** (`zaPortraitAs(im, 'white')`, 36u). No lift, no cyan ring |
| Fainted | Grey cached portrait at alpha 0.5, fill `rgba(1,14,34,0.4)` |
| Key digit | Keyboard only: "1"-"6" in `ZABody` 13u, white 85%, at (x + 6u, y + 9u), left-aligned via `zaHudText`. The row under the tiles goes |
| Carets ◀ ▶ | **Pad only**, at x 30 and x 370, y 790, 16u, `ZA.caret`. They then mean "hold RB to swap", so the RB glyph (`xbox_rb`, 20u) sits beside ▶ at x 392. On keyboard and touch, none |
| Bottom | Shield points at 828, HP lines end at 820: **36u bottom margin**, the same line as the utility caps (§4c.5) |

**4c.3 Prompts above the card.** These are transient, on the y 596-626 band, left edge 48.
- **Free swap** (`me.freeSwap > 0`, from U-turn or Volt Switch). A slab `ZA.strip`, r 4, 30u tall, holding the "1-6" key cap (or `xbox_rb` on a pad) and "Switch out" in `ZABody` 18u. A 2u mint underline drains with `freeSwap / 2.5`. The alpha breathes. Every non-fainted party tile also gets a 1.5u mint rim while it shows.
- **Recharging** does not live here; see §4c.4.

**4c.4 Move palette, bottom right**

| Part | Spec |
|---|---|
| Geometry | Centre (VW − 330u, VH − 164u) = **(1206, 700)**. Half-diagonal 36u. **Edge gap 6u**: centre distance R = 36 + 6/√2 = 40.2u. Extents x 1130-1282, y 624-776. No centre dot |
| Positions | **Keyboard and mouse:** today's (LMB right, RMB bottom, Q top, E left; §9 Q3 offers a keyboard-logical alternative). **Pad:** by standard mapping, **A bottom, B right, X left, Y top**, so each glyph is where the button is (fixes H18) |
| Fill | Ready: flat `zaTypeDeep(type)`, 2u rim `rgba(255,255,255,0.88)`, white type glyph 40u. **No glow, no gradient** |
| Cooldown | Fill `ZA.cdDark`; the level `ZA.cdFill` rises from the bottom (`1 − cd/max`), clipped to the rhombus; type glyph at 55%. When cd ≥ 1 s, the whole seconds show in `ZABody` 17u under the glyph (glyph raised 6u). Under 1 s, only the liquid |
| Ready | Cyan `ZA.accent` ping: rhombus outline 1 → 1.25, 2u, alpha 0.8 → 0, 260 ms; the label flashes `ZA.cueM` for 200 ms |
| Held / charging | Rim 3u `ZA.accent`. game-feel 4.12's inner charge rhombus (outline from 0.35hd to 0.9hd with `pow`, 2u cyan) |
| In use | On press, the label turns `ZA.cueM` for 1.2 s, and a 9u cyan chevron sits between the label and the key cap, pointing at the rhombus (Z-A's ▶ label ◀◆). It fades over the last 300 ms |
| Locked (Choice) | Fill `#2b3042`, the `ph-lock-simple` glyph 26u at 85% instead of the type glyph, label at 50%. The `LOCKED` text goes |
| Key cap | **On the outer vertex** of each rhombus: centred on the tip, 22u (`icon()`), half inside and half outside. This keeps the type glyph clean and gives the key the same spatial place as the move |
| Label | At the cap's outer side, 8u away: top centred at y 600, bottom at y 800, left right-aligned at x 1111, right left-aligned at x 1301, all y-centred at 700. `ZABody` 20u, `zaFit` 150u, `zaHudText`. Not ready: 60% white |
| Recharge | While `m.vol.recharge > 0`, all four rhombi draw locked-dim without the lock glyph. A slab 132 × 30u, `rgba(1,14,34,0.72)`, r 4, centred on the cluster, reads "Recharging" in `ZABody` 18u, with a 2u cyan underline draining `recharge / 1.3` |

**4c.5 Utility rings, bottom-right corner**

These sit in one row whose **key caps share the bottom line y 828**, the same as the party shields. Each cap is 20u tall with its centre at 818. Each ring sits 10u above its cap.

| Ring | Centre | r | Glyph | Key |
|---|---|---|---|---|
| Dodge | (VW − 74u, 772) = (1462, 772) | 26u | `gi-dodging` | SPACE, or `xbox_lb` on a pad |
| Swap | (1398, 776) | 22u | `gi-cycle` | "1-6", or `xbox_rb` |
| Mega (when `megaTarget(m) && !me.megaUsed`) | (1334, 776) | 22u | `public/assets/ui/mega-symbol.png`, 30u | F, or `xbox_lt` |

- **Style.** A disc `rgba(1,14,34,0.62)`; a 4u track `rgba(255,255,255,0.16)` inset 2u; the progress arc from −90°, clockwise, `ZA.accent` while charging and white when ready; glyph at 55% while charging.
- **Mega** has **4 segments** in `ZA.megaSeg` with 6° gaps (`za_z-aclub.jpg`), all lit. Its glow breathes (shadowBlur 8u, alpha 0.7 ↔ 1, 1.4 s; off under `ZA.calm`). The rainbow `hsl()` rim and `gi-dna1` go.
- **Clearances.** The rings start at y 746, 36u under the right label (690-710), and at x 1312, 50u right of the bottom label (≤ 1262). This **fixes H12 and H13**.

**4c.6 Foe block (over the foe)**

- **Anchor.** `worldToScreen(fe.x, fe.y)`, the same head point as today.
- **Scale.** `K = clamp(p.k, 0.85, 1.25)·u`: about ±20% with distance, instead of today's ×0.8-1.95.
- **Clamp.** `zaClampScreen` with `mx = bw/2 + 24u`, `my = 70u`. Off-screen, a 26K `ph-caret-right` in `ZA.foe` points at the foe, as now.

Bottom to top, centred on x:

| Part | Spec |
|---|---|
| HP bar | 128K × 8K, centre 16K above the anchor. `zaHpBar(..., 0, 0, u)` (no foot): **the normal ramp** (fixes H21), coral chunk, dark track. Locked on: a 1.5u `ZA.foe` outline 2u outside the bar |
| Stage chips | Rare. Under the bar, centred, 16K tall: up to 3 "Atk ▲1" chips, `ZABody` 12K |
| Banner | The foe's newest move call (§4c.7), 30K tall, 4K above the bar. The block grows upward while it shows (Z-A's Lv, banner, HP order) |
| Lv + name | One line 4K above the banner (or above the bar when there is no banner). "Lv." `ZABody` 12K and "80" 16K in `ZA.lvText`, no pill (Z-A's plain "Lv. 15"). Then 6K and the name in `ZABody` 18K, white, proper case. The status pennant (`zaStatusTag`, 18K) goes left of the Lv text. The name stays even though Z-A omits it: mirror matches and switch-ins need it |
| Numbers you deal | Left-aligned 10K right of the bar's end, centred on the bar. If that is past VW − 60u, they flip to right-aligned 10K left of the bar's start (§4c.8) |
| Alpha | `(fe.hidden ? 0.4 : 1) · ZIS.foeK` (prebattle) · the faint fade (§6) |
| Rect | The function returns its box so the log can yield (§4c.9) |

**4c.7 Move banners (both sides) and stamps**

- **Banner.** A flat slab, 30K tall, r 3u, side fill (`ZA.foe` `#dc5f6f` for the foe, `ZA.you` `#4faecc` for you), no rim. The move name in `ZABody` 19K white, **without "!"**, padded 16K each side.
- **Only the newest per side.** A newer call replaces the old, which exits in 100 ms.
- **Motion.** It opens from the centre (width 20% → 100%, 140 ms) with the text from 60 ms, holds to t 1.3 s, then exits upward (§2.5). **No lifetime bar.**
- **Your banner.** It sits over your Pokémon's projected head, x clamped to VW/2 ± 300u, and its **bottom edge never above VH/2 + 96u** (528). So it lives below the crosshair and the prompt (§4c.12), on your Pokémon's back.
- **Stamps** ("Dodged", the clash stopgap) use the same slot and shape with a `#fefefe` fill and side-colour text (`ZA.youD` / `ZA.foeD`). They live 0.8 s and win over a banner for that time.

**4c.8 Damage numbers (anchored)**

| Kind (the sim's colour) | Colour | Size (×K at the foe, ×u·0.85 at your card) | Extra |
|---|---|---|---|
| Normal `#fff` | `#ffffff` | 26 | none |
| Super effective `#ff7a59` | `#ffb36b` | 32 | 2u underline in the move's type colour (`zaTypeDeep`) |
| Critical `#ffef5a` | `ZA.gold` `#ffd447` | 34 | Tilted −8°. Its first two frames draw white |
| Not very effective `#bbb` | `#b9cfe6` | 22 | none |
| Heal `+N` | `#7cf0a4` | 20 | none |
| Poison `-N` `#d38cff` / burn `#ffa860` / other `#ddd` | `#d8a6ff` / `#ffb27a` / `#e6e6e6` | 20 | none |

- **Count.** At most **2 per anchor**: the two with the lowest `f.t`. The second is offset 26K up at 70% alpha.
- **Motion.** As §2.5. `zaHudText`, so the outline is thin (no 4-5 px black stroke).
- **Merging.** The sim's merge (laser ticks add into one number, `battle.js` L232-233) shows as a re-pop.
- **Hit-confirm audio and the marker at the crosshair** are game-feel 4.4. They complement this: the crosshair says "hit", the number at the tag says "how much".

**4c.9 Battle log, right edge**

- **Rows.** 48u tall, pitch 56u, **at most 3**, newest at the bottom: bottom row y 408-456, then 352-400, then 296-344.
- **Block.** 48 × 48 at the row's left, filled `ZA.foeD` / `ZA.youD` / `ZA.sys` by the *subject's* side (for effectiveness lines, the defender's). It holds the subject's portrait at 42u, or for field rows a 26u glyph (`ph-sun`, `ph-cloud-rain`, `ph-wind`, `ph-snowflake`, or the terrain's type glyph).
- **Strip.** From the block's right edge **to the screen's right edge**, `ZA.strip`, square corners. Row width = clamp(48 + 14 + text + 32, 380, 560)u, so x0 = VW − width.
- **Text.** `ZABodyR` 19u white at x0 + 62u, `zaFit` to the strip.
- **Yielding.** A row whose box intersects the foe block's rect eases to 35% alpha (τ 80 ms) and back.
- **Clearances.** The log never overlaps the timer and field tags (y ≤ 140) or the palette's top label (y ≥ 590).
- **Lifetime.** 3.2 s. Repeats within 1.2 s refresh the existing row.
- **Phrases** are in §4d.2. "X used Y!" is **not** logged; the banner says it (game-feel 4.10).

**4c.10 Top: timer, field tags, match panel**

- **Timer** (fixes H23). No pill. `zaTabNum(clock, VW − 48u, 52u, 30u, '#fff', 'rgba(31,217,255,0.55)')`, which is Z-A's cyan halo. A `ph-timer` glyph, 26u `ZA.accent`, centred 20u left of the digits. Touch keeps today's 64 px offset for the pause button.
- **Field tags** are right-aligned at VW − 48u from y 84, 26u tall, 6u apart. Each is a slab `rgba(1,14,34,0.62)`, r 4, with a 26u coloured square at the left: today's weather and terrain colours (L640-641), holding the white glyph. Then "Rain 4s" in `ZABody` 16u. Permanent weather drops the seconds.
- **Match panel** (P2; Royale rows, `za_z-aclub.jpg`). This **replaces the foe-ball pill**.
  - Two rows: you at y 36-76, the foe at y 84-124, 40u tall.
  - Each row is `zaSideSlab(0, y, 420u, 40u, ZA.youD | ZA.foeD, 1, false)` (prebattle helper), opaque at the left edge and fading out.
  - Inside: the trainer avatar `avatarTile(side.avatar || AVATAR_DEFAULT, 48, y, 40u)`; the name in `ZABody` 20u at x 100 (`zaFit` 150u); then six `zaMiniBall` pips, r 6u, pitch 16u, from x 270. Fainted are grey, the one out gets a 1.5u `ZA.accent` ring.
  - A faint pops its pip (§2.5).
  - **Fallback** if the panel is deferred: the foe's six pips, without a pill, right-aligned under the timer at y 84, before the field tags.

**4c.11 Field and state prompts.** Already covered: free swap in §4c.3, recharge in §4c.4, field callouts in the log (§4c.9).

**4c.12 Crosshair, prompt, lock-on** (`battle3d.ts` `overlay()`)

- **Crosshair.**
  - Today's four arcs at r 13, as a 1.75u white stroke over 3.5u `rgba(1,14,34,0.6)`. The dot is `ZA.accent` `#1fd9ff`, not `#35e6d6`.
  - **On target:** while the aim ray hits the foe's body (`camera.onFoe`, §4d.11), the arcs turn `#ff8a9a`, the classic "aim is on the enemy" cue.
  - **Mouse free:** the whole crosshair draws at 45% alpha and the prompt shows below it (§3d.2): a slab 30u tall centred at VH/2 + 44u, glyph + "Click to aim".
- **Lock-on brackets** (Z-A).
  - Two arcs of a circle round the foe's body centre: left 150°-210°, right −30°-30°. The circle radius is `R = clamp(0.62 × on-screen body height, 34u, 160u)`, where the on-screen height ≈ `foe.height × 120 × p.k`.
  - Stroke 2.5u white over 4.5u `rgba(1,14,34,0.55)`, plus a 10u `ZA.foe` triangle 12u above the circle, pointing down.
  - Motion as in §2.5.
  - **The top-centre chevron bar goes** (fixes H27). It returns later as an *alert* only, for example game-feel 4.4's "off-screen threat".
  - The foe block's HP bar gets the coral outline while locked (`window.ZA_LOCK`).

### 4d. Code changes

1. **Take the floats over** (P0). After `drawSideHUD` (L760):

   ```js
   // the floats leave the 3D overlay: numbers are drawn at the HP bars, words go to the log (visual-hud §2.6)
   drawBattleOverlay = function () {
     if (window.R3D) R3D.overlay();
     if (B.demo) { zaDemoFloats(); return; }   // the title's attract fight: small numbers at the heads, no words
     drawHUD();
   };
   function zaDemoFloats() {   // render.js L662-674 at 0.6x, numbers only, the HUD text style
     for (const f of B.floats) { if (!/^\d+$/.test(f.s)) continue; const p = worldToScreen(f.x, f.y); if (p.x < -900) continue;
       const q = f.t / 0.9, Z = clamp(p.k || 1, 0.7, 1.2), a = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
       ctx.save(); ctx.globalAlpha *= a; zaHudText(f.s, p.x, p.y - q * 30, 22 * Z, '#fff', 'center'); ctx.restore(); }
   }
   ```

   The title demo has no HUD and should stay quiet; if the front-door review wants no numbers there at all, delete the call.
2. **Routing and the log** (P0). Next to the HUD:

   ```js
   // ================================================================ battle log (za_battles.jpg; visual-hud §4c.9) ================================================================
   const ZLOG = { rows: [], seen: new Map(), subj: new Map(), stamps: [] };
   let _zaMoveCalls = null;
   const zaIsMoveCall = s => (_zaMoveCalls ||= new Set(Object.values(DEX.moves).map(mv => mv.name + '!'))).has(s);
   const ZA_STAT_LONG = { ATK: 'Attack', DEF: 'Defense', SPA: 'Sp. Atk', SPD: 'Sp. Def', SPE: 'Speed', ACC: 'accuracy', EVA: 'evasiveness' };
   const ZA_LOG_WORDS = [
     [/^Super effective!$/, n => `It's super effective on ${n}!`], [/^Not very effective$/, n => `It's not very effective on ${n}.`],
     [/^Critical!$/, n => `A critical hit on ${n}!`], [/^(No effect|Immune|Floating!)$/, n => `It doesn't affect ${n}...`],
     [/^(BRN|PAR|PSN|TOX|SLP|FRZ)$/, (n, m) => ({ BRN: `${n} was burned!`, PAR: `${n} is paralyzed!`, PSN: `${n} was poisoned!`, TOX: `${n} was badly poisoned!`, SLP: `${n} fell asleep!`, FRZ: `${n} was frozen solid!` })[m[1]]],
     [/^Confused$/, n => `${n} became confused!`], [/^Seeded$/, n => `${n} was seeded!`], [/^Taunted$/, n => `${n} fell for the taunt!`], [/^Drowsy\.\.\.$/, n => `${n} grew drowsy!`],
     [/^(ATK|DEF|SPA|SPD|SPE|ACC|EVA)([+-])(\d)$/, (n, m) => `${n}'s ${ZA_STAT_LONG[m[1]]} ${m[2] === '+' ? (m[3] > 1 ? 'rose sharply' : 'rose') : (m[3] > 1 ? 'harshly fell' : 'fell')}!`],
     [/^Protected!$/, n => `${n} protected itself!`], [/^Hung on!$/, n => `${n} hung on!`], [/^Endured!$/, n => `${n} endured the hit!`],
     [/^Flinched$/, n => `${n} flinched!`], [/^Interrupted$/, n => `${n} was interrupted!`], [/^Woke up!$/, n => `${n} woke up!`], [/^Thawed$/, n => `${n} thawed out!`],
     [/^Balloon popped!$/, n => `${n}'s Air Balloon popped!`], [/^Knocked off (.+)$/, (n, m) => `${n} lost its ${m[1]}!`], [/^Traced (.+)$/, (n, m) => `${n} traced ${m[1]}!`],
     [/^Lum Berry!$/, n => `${n}'s Lum Berry cured it!`], [/^Shed Skin!$/, n => `${n} shed its skin!`], [/^Slept & healed!$/, n => `${n} slept and became healthy!`],
     [/^(.+) up!$/, (n, m) => `${m[1]} protects ${n}'s side!`], [/^Dragged out!$/, n => `${n} was dragged out!`], [/^Blown away!$/, n => `${n} was blown away!`],
     [/^ATK maxed!$/, n => `${n} maxed out its Attack!`], [/^Unaffected$/, n => `${n} is unaffected!`],
   ];
   const ZA_STAMPS = { 'Dodged!': 'Dodged', 'CLASH!': 'Clash!' };
   // whose float: the fighter it was spawned over (floats ride 36-76*SS px above the target's feet), fixed at first sight
   function zaFloatSide(f) {
     const k = f.s + '|' + (f.x >> 3) + '|' + (f.y >> 3), hit = ZLOG.subj.get(k); if (hit) return hit.s;
     let s = -1, bd = 160; B.sides.forEach((sd, i) => { const e = sd.ent; if (!e) return; const d = Math.abs(f.x - e.x) + Math.abs(f.y + 50 * SS - e.y) * 0.5; if (d < bd) { bd = d; s = i; } });
     ZLOG.subj.set(k, { s, t: performance.now() }); return s;
   }
   function zaLogPush(kind, text, mon, glyph) {
     const now = performance.now(), dup = ZLOG.rows.find(r => r.text === text && !r.out && now - r.t0 < 1200);
     if (dup) { dup.life = now; return; }   // laser ticks and repeats refresh one row's life (no re-entry, no new row)
     const live = ZLOG.rows.filter(r => !r.out); if (live.length >= 3) { live[0].out = now; live[0].fast = true; }
     ZLOG.rows.push({ kind, text, spr: mon ? spriteKey(mon) : null, glyph, t0: now, life: now, y: null, out: 0, k: 1 });
   }
   function zaLogScan(mi0) {
     const now = performance.now();
     for (const M of [ZLOG.seen, ZLOG.subj]) for (const [k, v] of M) if (now - (v.t ?? v) > 2500) M.delete(k);
     for (const f of B.floats) {
       if (/^[+-]?\d+$/.test(f.s) || f.t > 0.35) continue;                    // numbers: zaNumbers. Stale: a guest joining late
       const key = f.s + '|' + (f.x >> 3) + '|' + (f.y >> 3); if (ZLOG.seen.has(key)) continue; ZLOG.seen.set(key, now);
       const si = zaFloatSide(f);
       if (ZA_STAMPS[f.s]) { ZLOG.stamps.push({ side: si < 0 ? mi0 : si, s: ZA_STAMPS[f.s], t0: now }); continue; }
       const sd = B.sides[si], mon = sd && activeMon(sd), n = mon ? zaName(mon.sp) : 'It', rule = ZA_LOG_WORDS.find(([re]) => re.test(f.s));
       zaLogPush(si < 0 ? 'sys' : si === mi0 ? 'you' : 'foe', rule ? rule[1](n, rule[0].exec(f.s)) : f.s, mon);
     }
     for (const c of B.callouts) {
       if (c.t > 0.35) continue; const key = 'c|' + c.side + '|' + c.s; if (ZLOG.seen.has(key)) continue; ZLOG.seen.set(key, now);
       if (c.side >= 0 && zaIsMoveCall(c.s)) continue;                         // banners (§4c.7)
       const sd = B.sides[c.side], mine = c.side === mi0, go = /^Go! (.+)!$/.exec(c.s);
       const text = sd && !mine && go ? `${sd.name || 'Your opponent'} sent out ${go[1]}!` : c.s;
       zaLogPush(c.side < 0 ? 'sys' : mine ? 'you' : 'foe', text, sd ? activeMon(sd) : null, c.side < 0 ? zaFieldGlyph(c.s) : null);
     }
   }
   const zaFieldGlyph = s => /sun/i.test(s) ? 'ph-sun' : /rain/i.test(s) ? 'ph-cloud-rain' : /sand/i.test(s) ? 'ph-wind' : /snow/i.test(s) ? 'ph-snowflake'
     : /Electric/.test(s) ? 'type-electric' : /Grassy/.test(s) ? 'type-grass' : /Psychic/.test(s) ? 'type-psychic' : /Misty/.test(s) ? 'type-fairy' : 'ph-list-bullets';
   function zaLogDraw(H, now, avoid) {
     const u = H.u, rh = 48 * u, pitch = 56 * u, yb = H.T(456), fs = 19 * u;
     for (const r of ZLOG.rows) if (!r.out && now - r.life > 3200) r.out = now;
     ZLOG.rows = ZLOG.rows.filter(r => !r.out || now - r.out < (r.fast ? 120 : 220));
     let slot = 0;
     for (let i = ZLOG.rows.length - 1; i >= 0; i--) {
       const r = ZLOG.rows[i], ty = yb - rh - slot * pitch; if (!r.out) slot++;
       r.y = r.y == null ? ty : r.y + (ty - r.y) * (1 - Math.exp(-ZH.dt / 0.06));
       const ein = ZA.ease((now - r.t0) / 200), eout = r.out ? ZA.eIn((now - r.out) / (r.fast ? 120 : 220)) : 0;
       ctx.save(); ctx.font = ZA.fBR(fs); ctx.letterSpacing = '0px';
       const tw = ctx.measureText(r.text).width, w = Math.max(380 * u, Math.min(560 * u, rh + 14 * u + tw + 32 * u)), x = VW - w + (1 - ein) * 48 * u + eout * 24 * u;
       const hit = avoid && x < avoid.x + avoid.w && r.y < avoid.y + avoid.h && avoid.y < r.y + rh;
       r.k += ((hit ? 0.35 : 1) - r.k) * (1 - Math.exp(-ZH.dt / 0.08));
       ctx.globalAlpha *= ein * (1 - eout) * r.k;
       ctx.fillStyle = ZA.strip; ctx.fillRect(x + rh, r.y, VW - x - rh + 1, rh);
       ctx.fillStyle = r.kind === 'foe' ? ZA.foeD : r.kind === 'you' ? ZA.youD : ZA.sys; ctx.fillRect(x, r.y, rh, rh);
       const im = r.spr && img(spriteOf(r.spr)?.portrait);
       if (im) ctx.drawImage(im, x + 3 * u, r.y + 3 * u, rh - 6 * u, rh - 6 * u); else if (r.glyph) ZI.draw(ctx, r.glyph, x + rh / 2, r.y + rh / 2, 26 * u);
       ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(zaFit(r.text, w - rh - 46 * u), x + rh + 14 * u, r.y + rh / 2 + u);
       ctx.restore();
     }
   }
   ```

   - **Reset per battle.** `ZLOG.rows.length = 0; ZLOG.seen.clear(); ZLOG.subj.clear(); ZLOG.stamps.length = 0;` when `ZH.b !== B` (step 3).
   - **Clear on overlays.** Clear the log on `B.choose` entry and skip drawing it while `B.paused` or `B.choose`.
   - **Juice log.** When game-feel §3's juice log (`B.jx`) lands, switch `hit` records (crit, eff, ko) to come from it. Then the routing stops depending on float strings; keep the float path for everything else.
3. **`drawHUD` rewrite** (L624-759). Keep the function name, so the countdown chain (L1642) and the Mega fade wrapper (L1656) still wrap it:

   ```js
   const ZH = { t0: 0, b: null, dt: 0, last: 0 };   // HUD clock (§2.5)
   drawHUD = function () {
     const mi0 = B.sides[meIdx()] ? meIdx() : 0, me = B.sides[mi0], foe = B.sides[1 - mi0]; if (!me || !foe) return;
     const m = activeMon(me); if (!m || !m.sp) return;
     const now = performance.now(); ZH.dt = Math.min(0.1, (now - (ZH.last || now)) / 1000); ZH.last = now;
     if (ZH.b !== B) { ZH.b = B; ZH.t0 = now; ZLOG.rows.length = 0; ZLOG.seen.clear(); ZLOG.subj.clear(); ZLOG.stamps.length = 0; }
     const H = zaHU(), touch = zaTouch(), pad = INPUT.usingPad;
     zaHudSeat(H);                                                  // §4c.0
     const foeRect = zaFoeBlock(foe, mi0, H, now);                  // §4c.6, + the numbers you deal, + its banner
     zaMyBanner(me, mi0, H, now);                                   // §4c.7
     if (!B.paused && !B.choose) { zaLogScan(mi0); zaLogDraw(H, now, foeRect); }
     zaTimer(H, touch); zaFieldTags(H, touch);                      // §4c.10
     zaMatchPanel(me, foe, H, now);                                 // §4c.10 (P2; fallback: pips under the timer)
     zaCard(me, m, H, now, touch);                                  // §4c.1 (+ incoming numbers) and §4c.2 party, §4c.3 prompts
     if (touch) window.ZA_MOVES = { /* today's L701 object, unchanged */ };
     else { window.ZA_MOVES = null; zaMoves(me, m, H, pad, now); zaUtility(me, m, H, pad, now); }   // §4c.4, §4c.5
   };
   ```

   The functions each draw their part of §4c, with these shared details:
   - **Entrance.** Each wraps its drawing in `ctx.save(); ctx.translate(...)` with its offset from `ZH.t0`.
   - **Portrait rect.** `zaCard` publishes `window.ZA_PORTRAIT_RECT = { x: H.L(48), y: H.B(228), w: 96 * u, h: 96 * u, r: 10 * u }`. In `src/battle/portrait.ts` L202, pass `rect.r ?? 18 * S` instead of `18 * S`, and add `r?: number` to its `Rect` type, so the head-cam's rounded clip always equals the 2D rim (fixes H7).
   - **HP state.** It lives on the side objects, `me._zaHp = zaHpFollow(me._zaHp || {}, fr, ZH.dt)` (and `foe._zaHp`). This replaces `me.hpShow` / `foe.hpShow` and their per-frame lerps (fixes H30).
   - **Numbers** (`zaNumbers(sideIdx, ax, ay, K, align)`). It filters `B.floats` for `/^[+-]?\d+$/` with `zaFloatSide(f) === sideIdx`, sorts by `f.t`, takes 2, and draws them per §4c.8.
4. **Pad positions** (P0, fixes H18). L609: `const _zaPosPC = [[1, 0], [0, 1], [0, -1], [-1, 0]], _zaPosPad = [[0, 1], [1, 0], [-1, 0], [0, -1]];` (pad: A bottom, B right, X left, Y top). `zaMoves` uses `pad ? _zaPosPad : _zaPosPC`. The touch DOM layout (`touch.js`) is not affected.
5. **`zaMoves`** (P1). It replaces L698-723:

   ```js
   function zaMoves(me, m, H, pad, now) {
     const u = H.u, hd = 36 * u, R = hd + 6 * u / Math.SQRT2, cx = H.R(330), cy = H.B(164), pos = pad ? _zaPosPad : _zaPosPC;
     const st = me._zaMv || (me._zaMv = { press: [], rdy: [], cd0: 0 }), cdN = B.countdown > 0 ? B.countdown : 0, rec = m.vol.recharge > 0;
     if (st.cd0 > 0 && cdN <= 0) pos.forEach(([ox, oy], i) => { st.rdy[i] = now + 40 * (oy < 0 ? 0 : ox < 0 ? 1 : ox > 0 ? 2 : 3); });   // GO: pings top, left, right, bottom
     st.cd0 = cdN;
     const tE = (now - ZH.t0) / 1000;
     m.moves.forEach((mv, i) => {
       const [ox, oy] = pos[i], ord = oy < 0 ? 0 : ox < 0 ? 1 : ox > 0 ? 2 : 3, x = cx + ox * R, y = cy + oy * R;
       const cd = m.cds[i], max = cooldownFor(mv, m) || 1, locked = me.choice >= 0 && me.choice !== i, cooling = cdN > 0 || cd > 0;
       const ready = !cooling && !rec && !locked && canUse(me, i), held = INPUT.held(_zaHeld[i]);
       if (INPUT.hit(_zaHeld[i])) st.press[i] = now;
       if (cd > 0 && !cdN) st.rdy[i] = 0; else if (st.rdy[i] === 0) st.rdy[i] = now;
       const pop = ZA.calm ? 1 : ZA.eBack(ZA.c01((tE - 0.08 - ord * 0.04) / 0.24), 1.4), dip = st.press[i] ? 1 - 0.08 * Math.sin(Math.PI * ZA.c01((now - st.press[i]) / 140)) : 1;
       ctx.save(); ctx.translate(x, y); ctx.scale(pop * dip, pop * dip);
       zaDiamond(0, 0, hd); ctx.fillStyle = locked || rec ? '#2b3042' : cooling ? ZA.cdDark : zaTypeDeep(mv.type); ctx.fill();
       if (cooling && !locked) { const lv = cdN ? 1 - ZA.c01(cdN / 3) : 1 - ZA.c01(cd / max); ctx.save(); zaDiamond(0, 0, hd); ctx.clip(); ctx.fillStyle = ZA.cdFill; ctx.fillRect(-hd, hd - 2 * hd * lv, 2 * hd, 2 * hd * lv); ctx.restore(); }
       zaDiamond(0, 0, hd); ctx.lineJoin = 'round'; ctx.lineWidth = (held ? 3 : 2) * u; ctx.strokeStyle = held ? ZA.accent : 'rgba(255,255,255,0.88)'; ctx.stroke();
       if (locked) ZI.draw(ctx, 'ph-lock-simple', 0, 0, 26 * u, '#fff', 0.85);
       else ZI.draw(ctx, 'type-' + (zaTypeKey(mv.type) || 'normal'), 0, cd >= 1 && !cdN ? -6 * u : 0, 40 * u, '#fff', ready ? 1 : 0.55);
       if (cd >= 1 && !cdN && !locked) zaHudText(String(Math.ceil(cd)), 0, 16 * u, 17 * u, '#fff', 'center');
       ctx.restore();
       if (st.rdy[i] > 0 && now >= st.rdy[i] && now - st.rdy[i] < 260 && !ZA.calm) { const p = (now - st.rdy[i]) / 260; ctx.save(); ctx.globalAlpha *= 0.8 * (1 - p); zaDiamond(x, y, hd * (1 + 0.25 * ZA.ease(p))); ctx.lineWidth = 2 * u; ctx.strokeStyle = ZA.accent; ctx.stroke(); ctx.restore(); }
       // key cap on the outer vertex, label beyond it
       const kh = 22 * u, vx = x + ox * hd, vy = y + oy * hd, la = ZA.c01((tE - 0.2) / 0.2);
       icon((pad ? _zaPadI : _zaPcI)[i], vx, vy, kh);
       const off = kh / 2 + 8 * u, lx = ox ? vx + ox * off : vx, ly = oy ? vy + oy * (off + 7 * u) : vy, al = ox > 0 ? 'left' : ox < 0 ? 'right' : 'center';
       const used = st.press[i] && now - st.press[i] < 1200, fresh = st.rdy[i] > 0 && now - st.rdy[i] < 200;
       ctx.save(); ctx.globalAlpha *= la * (ready || used ? 1 : 0.6) * (locked ? 0.83 : 1); ctx.font = ZA.fB(20 * u);
       zaHudText(zaFit(mv.name, 150 * u), lx, ly, 20 * u, used || fresh ? ZA.cueM : '#fff', al); ctx.restore();
       if (used) { const a = 1 - ZA.c01((now - st.press[i] - 900) / 300); /* 9u chevron, ZA.cueM, between label and cap, pointing at the rhombus */ }
     });
     if (rec) { /* §4c.4 Recharging slab at (cx, cy), underline = m.vol.recharge / 1.3 */ }
   }
   ```

   `_zaPos` (L609) is replaced by step 4's pair; delete the centre dot (L723).
6. **Banners** (P0, fixes H20). `zaCallBanner(c, x, yBottom, K, fill)`:
   - It draws one banner per §4c.7: `s = c.s.replace(/!$/, '')`, opening `ZA.ease(c.t / 0.14)`, exit `ZA.eIn((c.t - 1.3) / 0.2)`.
   - It returns the drawn height, so the foe block can stack the Lv line above it.
   - The newest call per side is `[...B.callouts].reverse().find(c => c.side === idx && zaIsMoveCall(c.s))`.
   - A live stamp for that side (`ZLOG.stamps`, ≤ 0.8 s old) wins.
   - Delete L746-758: the stacking loop, `slot[]` and both lifetime-bar `zaRR` calls.
7. **Card and party** (P1, fixes H5-H11). These are the `zaCard` / `zaParty` / `zaHudPrompt` parts of §4c.1-3:
   - Delete the L679-680 carets, which reappear for pads only.
   - Delete the L690 digit row.
   - Keep the L692-695 touch `hot()` rects, recomputed for the new tile pitch: `hot(x + q/2 − step/2, ...)` with `step = 52u`.
   - For touch, keep today's `kT` geometry (§7) with the new finishes.
8. **Timer, field tags, match panel** (P1/P2, fixes H23, H24). `zaTimer`, `zaFieldTags` and `zaMatchPanel` per §4c.10. Delete L628-642. The side −1 callouts now arrive through the log.
9. **Utility rings** (P1, fixes H12, H13). `zaUtility` per §4c.5, and delete `zaRing2` (L611-621) and L725-732.
   - Free-swap and recharge prompts move to §4c.3 and §4c.4.
   - The ready ping reads `dodgeCd`/`swapCd` crossing 0, as game-feel 4.13 asks.
   - MEGA uses `img('assets/ui/mega-symbol.png')`.
10. **Seats** (P1). `zaHudSeat(H)`, two radial gradients per §4c.0. Optionally bake them once per size, like `zaBg`.
11. **Crosshair and lock-on** (P2, `src/battle/battle3d.ts` `overlay()` L308-331, `src/battle/camera.ts`):
    - camera.ts: add `onFoe = false;` and, in `crosshairPoint()` L112-116, set `this.onFoe = false` before the test and `this.onFoe = true` where the cylinder hit is accepted.
    - Lock-on (L308-322):

      ```ts
      if (this.camera.locked && foe.model) {
        const p = this.project(this.tmp.copy(foe.root.position).setY(foe.root.position.y + foe.height * 0.55)), u = Math.min(VW / 1536, VH / 864), now = performance.now();
        this.lockT0 ||= now;
        const k = Math.min(1, (now - this.lockT0) / 180), back = 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2, calm = !!(window as any).ZA?.calm;
        const R = Math.max(34 * u, Math.min(160 * u, foe.height * 120 * p.k * 0.62)) * (calm ? 1 : (1.4 - 0.4 * back) * (1 + 0.03 * Math.sin(now / 1000 * 2 * Math.PI / 1.2)));
        c.save(); c.translate(p.x, p.y); c.lineCap = 'round';
        for (const [w, col] of [[4.5 * u, 'rgba(1,14,34,0.55)'], [2.5 * u, '#fff']] as const) { c.lineWidth = w; c.strokeStyle = col;
          c.beginPath(); c.arc(0, 0, R, Math.PI * 5 / 6, Math.PI * 7 / 6); c.stroke(); c.beginPath(); c.arc(0, 0, R, -Math.PI / 6, Math.PI / 6); c.stroke(); }
        c.fillStyle = '#dc5f6f'; c.beginPath(); c.moveTo(-5 * u, -R - 22 * u); c.lineTo(5 * u, -R - 22 * u); c.lineTo(0, -R - 12 * u); c.closePath(); c.fill();
        c.restore();
      } else this.lockT0 = 0;
      (window as any).ZA_LOCK = this.camera.locked;
      ```

      Declare `private lockT0 = 0;` on the class.
    - Crosshair (L324-331): stroke colour `this.camera.onFoe ? '#ff8a9a' : '#fff'`; dot `'#1fd9ff'`; whole crosshair at `globalAlpha 0.45` when `!Input.pointerLocked && !INPUT.usingPad` (so drop the pointer-lock condition from its `if`).
12. **Pad swap wheel** (P3, R12): override `drawWheel` from za-theme.js. The drawing still lives in `render.js` L595-615 and `drawWheel3D` keeps calling it.
    - The black ellipse becomes `rgba(1,14,34,0.62)`.
    - Tiles: 2u white rims, the lime `ZA.lime` ring on the selected tile instead of `#ffe36b`.
    - The aim line in `ZA.lime`.
    - HP lines in `zaHpCol`, 3 px under each tile.

---

## 5. 3D framing: trainer, foliage, grass, camera (`15`, `16`, `18`, `18-ko`, `14`)

### 5a. What reads as generic

- **The camera is a first prototype's camera.** It follows a fixed boom through anything: trees, a lamp post, its own trainer. A shipped TPS (Z-A included) treats the space between the lens and the player character as sacred.
- **"Collision" by fading the obstruction to a ghost.** The working-tree trainer fade stops at 10%, so a translucent person stands in the middle of the shot. It reads as a bug, not a design.

### 5b. Defects

| # | Defect | Measured | Where |
|---|---|---|---|
| F1 | **Your trainer between the lens and your Pokémon** (`15`) | An opaque body at x 636-744, y 608-864, centre-bottom. The trainer stands `l + 5 m` out along the centre → spawn line (spawn (−22, 0), trainer (−27, 0); the court half is 34 × 26). The chase boom is 3.1 + 1.25·H ≈ 5.1-5.6 m. So the lens sits on the trainer at the start, and any backward or sideways step puts the trainer in the shot | `trainer.ts` L148-163 |
| F2 | **The working-tree fade leaves a ghost** | `1 − 0.9 · near · central`: 10% opacity within 4 m when central; hidden only within 2.2 m | `trainer.ts` L127-138 |
| F3 | **The lens inside street-tree canopies** (`16`: about 60% of the frame solid green, your Pokémon invisible; `18`: about 45%; `18-ko`: about 40% plus the trunk) | The plaza street trees stand at `HZ + 3.2` and `HX + 3` (plaza.ts L214-215), **instanced**, so they never join `solids()`' crown fade (kit.ts L204-243). The camera receives the arena `half` but ignores it (`void half;`, camera.ts L95), so near any edge the 5-6 m boom puts the lens outside the court, inside those canopies | `camera.ts` L44-96, L195-212; `plaza.ts` L214-216 |
| F4 | **Tall grass fills the lower-left quadrant** (`15`) | Blades up to `0.85 · HH · K` = 0.85 × 0.8 × 1.9 ≈ 1.3 m tall around a low lens; x 0-640, y 576-864 | `kit.ts` `tallGrass` L285-317 |
| F5 | **Foreground lamp post and fence** (`18-ko`) | Post at x 330-520 across the full height; fence across y 750-864 | Props near the lens, no near-lens rule |
| F6 | **Your Pokémon covers the centre-bottom** (`14`) | Lapras at x 472-828, y 448-864. The shoulder offset `0.45 + 0.22·H` (≈ 0.8 m) leaves the body over the centre line, so the foe (≈ 20 px tall at spawn distance) sits just above its head | `camera.ts` L202-209 |

### 5c. Redesign

The **lens-to-mon line is never blocked**, enforced in three layers:

1. **People stand where the lens can't go.** Each trainer stands at its **end line, 0.9 m outside the court**, offset **32% of the court's half-width** to the side opposite the chase camera's shoulder (the camera's left).
   - Spawns at (∓22, 0) give trainers at (∓34.9, ∓8.3) on the plaza.
   - The lens stays over the court (layer 2), and the court is convex, so **a trainer outside it can never stand between the lens and your Pokémon**.
   - Your trainer is behind you while you fight (seen in the intro, game-feel 4.9). The foe's trainer stands at the far end in the foe's half of the frame: Z-A's composition, where the opponent is visible and the self is not.
   - Arenas whose outside is water or a cliff override the spot (5d.1).
2. **The lens stays over the court.** The boom is clamped to `|x| ≤ HX + 1.2`, `|z| ≤ HZ + 1.2`. A clamped boom shortens (to no less than 35% of its length) and rises by up to 1.2 m, so the view looks down over the Pokémon instead of into its back. Smoothing is the existing `pos.lerp`.
   - **Plaza:** move the street trees out to `HZ + 5.5` / `HX + 5.5`. The terraces start at +16, so there is room, and the lens then can't reach a canopy.
3. **Near-lens dissolve** (every prop material and tall grass). The fragment-discard rule, its dither and its default on/off state are specified in §5d.4.
   - **Removed zone:** any prop fragment within 2.2 m of the lens (ramping in from 1.0 m), or inside a 0.85 m cylinder on the segment from the lens to your Pokémon's body (excluding the last 15% of it near the body).
   - **Look:** it dissolves in a screen-space ordered dither (interleaved gradient noise), with no blending or sorting; MSAA smooths it.
   - **What it fixes:** foreground grass (F4), lamp posts and fences (F5), and any crown the lens still meets (F3).
   - **Hiding still works:** the foe hiding in grass stays hidden, because only *your* sight line is cut.
- **Trainer fade becomes a backstop.** Fade fully, not to 10%.
- **Framing** (A/B, §9 Q4). Raise the shoulder to `0.8 + 0.3·H` (Lapras: 0.8 → 1.3 m). Your Pokémon then sits at about 35% of the screen width, as Z-A's trainer does at 42%, and the centre line to the foe stays clear. Aim is unaffected: `crosshairPoint` casts from the camera.

### 5d. Code changes

1. **`src/battle/trainer.ts` `place()`** (L148-163):

   ```ts
   /** At this side's end line, just outside the court and to the left of the chase camera's line: never between the lens
    *  (kept over the court by camera.ts) and its own Pokemon, still in the other side's view. An arena may override the spot. */
   private place(half: { x: number; z: number }, spot?: { x: number; z: number } | null) {
     const e = this.side.ent;
     let dx = wx(e.x), dz = wz(e.y);
     if (Math.hypot(dx, dz) < 0.5) { dx = 0; dz = this.side.idx ? -1 : 1; }
     const l = Math.hypot(dx, dz); dx /= l; dz /= l;
     const OUT = 0.9, LAT = 0.32;
     const edge = Math.min(Math.abs(dx) > 1e-3 ? (half.x + OUT) / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-3 ? (half.z + OUT) / Math.abs(dz) : 1e9);
     const lat = LAT * (Math.abs(dx) >= Math.abs(dz) ? half.z : half.x);       // across the court from the end line
     const x = spot ? spot.x : dx * edge - dz * lat, z = spot ? spot.z : dz * edge + dx * lat, r = this.model!.root;
     r.position.set(x, groundY(x, z), z);
     r.scale.setScalar(TRAINER_SCALE);
     this.yaw = Math.atan2(-x, -z); r.rotation.y = this.yaw;
     this.placed = true;
   }
   ```

   - `(-dz, dx)` is the left of a camera looking from the end line inwards along `-(dx, dz)`.
   - Add `trainerSpot?(sideIdx: number): { x: number; z: number } | null` to `ArenaView` (kit.ts L40 area) and pass `arena.trainerSpot?.(this.side.idx)` from `Battle3D.draw` through `update()`.
   - Check each of the 8 arenas from the aerial (game-feel 4.9's shot or the title orbit). Where end line + 0.9 m is water, a cliff or inside a prop, return a court corner, `(±(half.x − 1.5), ±(half.z − 1.5))`, on the same side.
   - In `visibility()`, change `return 1 - 0.9 * near * central;` to `return 1 - near * central;`. The fade becomes a backstop with no ghost.
2. **`src/battle/camera.ts`** (L63, L95, L195-212):

   ```ts
   // update(): this.place(me, dt, this.zoom, half);   (delete `void half;`)
   private place(me: MonView, dt: number, zoom: number, half?: { x: number; z: number }) {
     /* ...as today up to `desired`... */
     if (half) clampBoom(tgt, desired, half.x + 1.2, half.z + 1.2);   // the lens stays over the court: out of street trees and facades
     keepClear(tgt, desired);
     /* ...as today... */
   }
   /** Pull the boom in so the lens stays within |x| <= hx, |z| <= hz; a shortened boom rises (up to +1.2 m) to look down over the mon. */
   function clampBoom(tgt: Vector3, want: Vector3, hx: number, hz: number) {
     const dx = want.x - tgt.x, dz = want.z - tgt.z; let k = 1;
     if (Math.abs(want.x) > hx && Math.abs(dx) > 1e-4) k = Math.min(k, (Math.sign(dx) * hx - tgt.x) / dx);
     if (Math.abs(want.z) > hz && Math.abs(dz) > 1e-4) k = Math.min(k, (Math.sign(dz) * hz - tgt.z) / dz);
     k = Math.max(0.35, k);
     if (k < 1) want.set(tgt.x + dx * k, tgt.y + (want.y - tgt.y) * k + (1 - k) * 1.2, tgt.z + dz * k);
   }
   ```

   The look-ahead point `ahead` is unchanged, so the aim stays where the crosshair is. Fold in game-feel 4.6's drive-by fix as well: reuse scratch vectors instead of the four `new Vector3` per frame in `place()`.
3. **`src/battle/arenas/plaza.ts` L214-215**: `z: sgn * (HZ + 5.5)` and `x: sgn * (HX + 5.5)`.
4. **Near-lens dissolve** (new `src/world/lens.ts`):

   ```ts
   import { Vector3 } from 'three/webgpu';
   import { float, fract, max, positionWorld, screenCoordinate, smoothstep, uniform } from 'three/tsl';
   /* The battle lens's see-through: props near the camera, or on the line from it to your Pokemon, dissolve in an ordered
      pattern (alpha-test style: no blending, no sorting). on = 0 outside battles. Battle3D.draw sets the uniforms. */
   export const LENS = { on: uniform(0), cam: uniform(new Vector3()), focus: uniform(new Vector3()), near: uniform(2.2), r: uniform(0.85) };
   const P = positionWorld, C = LENS.cam, F = LENS.focus, seg = F.sub(C);
   const t = P.sub(C).dot(seg).div(max(seg.dot(seg), float(1e-4))).clamp(0, 1);
   const nearCut = smoothstep(LENS.near, LENS.near.mul(0.45), P.distance(C));                 // reversed edges, as kit.ts L352 already uses
   const segCut = smoothstep(LENS.r, LENS.r.mul(0.45), P.sub(C.add(seg.mul(t))).length()).mul(smoothstep(0.98, 0.85, t));
   const ign = fract(float(52.9829189).mul(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)))));
   /** maskNode: true where the fragment stays */
   export const LENS_KEEP = ign.greaterThanEqual(max(nearCut, segCut.mul(0.85)).mul(LENS.on));
   ```

   - **Props.** In `src/world/props.ts` `artMaterial()` (L124), set `m.maskNode = LENS_KEEP;` before returning, so every prop material gets it: trees, bushes, lamp posts, fences, crates. three 0.187's `NodeMaterial.maskNode` discards when false.
   - **Grass.** In `kit.ts` `tallGrass()` (L304), set `mat.maskNode = LENS_KEEP;`.
   - **Ground.** The floor and terrain materials stay unmasked.
   - **`Battle3D.draw()`** (before `this.view.render()`):
     ```ts
     LENS.on.value = b.demo ? 0 : 1;
     LENS.cam.value.copy(this.camera.cam.position);
     LENS.focus.value.copy(me.root.position).setY(me.root.position.y + me.height * 0.55);
     ```
     Set `LENS.on.value = 0` when the battle is not drawn (`idle > 2`).
   - **Shadows.** The mask uses the *main* camera's position (a uniform), not the shadow camera's. Dissolved foliage therefore stops casting its shadow too, which stays consistent with what is visible.
   - **Shader warm-up.** The new nodes compile in `load()`'s warm-up like everything else.
5. **Framing A/B** (P3, §9 Q4). `camera.ts` L202: `const shoulder = 0.8 + H * 0.3;` behind a `STORE` flag `camShoulder` (default off until the user picks), for a side-by-side.

---

## 6. KO beat and choose-next (`18-ko-callout.png` + code)

### 6a. What reads as generic

- **The KO is told in two pink stickers stacked over the corpse.** "Lapras fainted!" sits over "Ice Beam!", each with a white countdown bar, over a foe tag whose bar is empty. The moment is spent on labels instead of on the fall.
- **Choose-next** (L780-799, no capture) is the mobile "choose your fighter" modal:
  - a 0.72 navy curtain over the whole arena;
  - the condensed italic banner `zaBanner` (the face R2 rejects);
  - six rounded cards with a cyan glow on the selected one, caps names, and a 10 px lift;
  - "AUTO-PICK IN 5" as plain text.

### 6b. Polish defects

| # | Defect | Measured | Where |
|---|---|---|---|
| K1 | Fainted foe keeps its full tag | Lv chip, name and an empty pink bar at (1166-1294, 368-398) until the next send-out | L736-745 |
| K2 | KO and move banners stack, with lifetime bars | Banners at (1166-1294, 298-322) and (1186-1274, 328-352) | L746-758 |
| K3 | The foe's Leftovers "+13" is drawn behind the tag | Ghost at about (1194, 378), under the HP bar | float draw order (`render.js` L672) |
| K4 | Words still mid-screen during the KO | "Not very effective", "15", "+13" at x 642, y 323-447 | H1 |
| K5 | The foe's ball dims with no beat | First pip grey in the pill at (1239-1386, 20-59) | L637 |
| K6 | Choose-next curtain | `rgba(2,20,56,0.72)` over everything | L782 |
| K7 | Choose cards | 134 × 163 (`cw = min(124·s, …)`, ×1.22), r 17.3; selected white + cyan glow + 10 px lift; names caps 13 px; "FAINTED" pink text over grey art | L785-797 |

### 6c. Redesign

**KO beat (mid-match).** game-feel 4.7 owns the 3D side; this is the HUD's part.
1. The foe's bar drains with the normal chunk.
2. **650 ms after the faint, the foe block fades out** over 300 ms. It returns with the next Pokémon (fade-in 200 ms once `!fm.fainted`).
3. The log adds "Lapras fainted!" in the foe block colour. When the foe sends out its next, it adds "Red sent out Charizard!".
4. The foe's pip in the match panel pops 1.3 → 1 with a coral flash (160 ms).
5. No banner shows for a faint.

On the final KO, game-feel's `ZA_CINE` fades the whole HUD (the existing Mega wrapper, generalised).

**Choose-next** (Link Play cards over the arena, `za_za-clubmenu.jpg`):

| Part | Spec |
|---|---|
| Curtain | `rgba(1,14,34,0.5)`: the arena stays readable behind |
| Title | Centred on (768, 200u): "CHOOSE YOUR NEXT POKÉMON" in `ZADisp` 30u, tracking 0.12 em, soft cyan glow (kit `zaHeader` style), no band. With kit `zaDesc`-style hairlines from x 300 to 1236 |
| Cards | Six, 148 × 196u, 16u apart, centred: x 276 → 1260, y 280-476. Unlit `ZA.darkA → ZA.darkB`; the focused card lit `ZA.litA → ZA.litB`. **The art breaks out of the card's top by 24u** (the HOME portrait, 132u, bottom at y 412). Name in `ZABody` 22u at y 432, proper case. Type discs 20u at y 452. A plain HP bar (`zaHpBar`, 112 × 8u, no foot) at y 462 |
| Cursor | Kit `zaCursor`, lime, centred above the focused card, tip 10u inside its top edge, pointing down. It travels between cards in 120 ms (easeInOutCubic) |
| Fainted | Grey art (`zaPortraitAs(im, 'grey')`) at 0.5, a coral `ZA.foe` "Fainted" pennant (kit `zaPennant`, 22u) across the art's foot, not focusable |
| Matchup tag | Under each live card at y 492, a pennant 22u. With `off = max over typesOf(m) of typeEff(t, foeMon)` and `def = max over typesOf(foeMon) of typeEff(t, m)`: "Strong" in `ZA.mint` if `off ≥ 2 && def ≤ 1`; "Risky" in `ZA.foe` if `def ≥ 2 && off ≤ 1`; otherwise none. This is flow-audit's "choose-next type matchups" (§9 Q6) |
| Auto-pick | Prebattle's countdown ring at 0.5 scale, right of the row at (1330, 378u): r 36u, the arc draining over the remaining `c.t`, the whole seconds in `ZADisp` 26u, "AUTO" in `ZADisp` 11u above. It replaces the text line |
| Prompts | Bottom right, kit `zaPrompts`: `[1-6] Pick  [⏎ / A] Send out`. Mouse: click a card |
| Motion | Curtain alpha 0 → 1 over 200 ms. Cards rise 24u → 0, 50 ms stagger, 260 ms easeOutCubic; the title fades in from 80 ms. Confirm: the chosen card flashes white for 80 ms and scales to 1.04, the others drop 16u and fade (160 ms easeInCubic), and the curtain fades out over 200 ms as the throw plays |

### 6d. Code changes

1. **Foe block faint fade.** In `zaFoeBlock`: `st.ko ||= fm.fainted ? now : 0; if (!fm.fainted) st.ko = 0; want = fm.fainted && now - st.ko > 650 ? 0 : 1; st.a += (want - st.a) * (1 - Math.exp(-ZH.dt / (want ? 0.07 : 0.1)));`
2. **Faint log lines** come through §4d.2's callout routing; no extra code. Draw order fixes K3: the heal shows as a number at the foe bar, above the bar.
3. **Pip pop.** In `zaMatchPanel`, keep `side._zaPips` (a fainted flag per slot). On a false → true change, store `t`, then scale that pip by `1 + 0.3·(1 − ZA.ease((now − t)/160))` and flash a coral ring.
4. **Choose-next.** Replace L780-799 inside the `BattleScene` wrapper with `zaChooseNext(c, side, now)` per §6c. Keep `hot()` → `confirmChoose()`, and keep `c.sel` as the focus. Input gating is flow-audit R1 (unchanged). `typeEff` is the sim's global (`battle.js` L274).

---

## 7. Phones (`zaC()` and touch)

The user plays on PC. These are the minimum so phones don't fork:
- **Touch keeps today's `kT` geometry** (L645-664): the portrait `62·kT`, the 128·kT bar, the DOM move buttons in `touch.js`. Only the finishes change: the Lv pill, the flat ramp bar (`zaHpBar` without a foot), proper-case names, `zaHudText`.
- **Log:** at most 2 rows, 34 px tall, 13 px text, right edge, from y 70. Phone screens are short, so rows live 2.4 s.
- **Numbers:** the same anchors, ×0.75.
- **Timer:** keeps the 64 px pause offset. The match panel is replaced by the pip fallback under the timer.
- **Prompts:** "Tap your party to switch out!" becomes the slab "Tap a Pokémon to switch" above the card.

---

## 8. Verification

Captures at 1536×864 (the harness default, saved at 1920×1080 device px), 1920×1080 CSS (u = 1.25) and 1280×720 (u = 0.833). Frame-step per the testing memory note. The lens and trainer checks need real camera motion, so script the player's movement in the harness (`KEYS.KeyS` held, mouse-look deltas through `Input.look`).

**Centre clear**
- On the frames of `15`, `16` and `18` (same seeds), no text pixel lies in the box VW/2 ± 260u × VH/2 ± 200u except the foe block, the two banners and the capture prompt.
- Count text elements on screen: today up to 8 floats; target ≤ 2 numbers per anchor, ≤ 3 log rows, ≤ 1 banner per side.

**Log**
- Drive a laser through a super-effective target for 2 s: exactly one "It's super effective on …!" row, refreshed, not stacked.
- Weather change, status, stat change, faint, send-out: each gives one row in the right side colour.
- Host and guest: the same rows within one snapshot (netsync L236-238).
- Rows never intersect the timer, the field tags or the palette's top label at any of the three sizes.

**Card and palette geometry** (u = 1, ±1 px)
- Portrait (48, 636, 96, 96).
- HP-bar foot bottom = portrait bottom = 732.
- Numbers' vertical centre 725, right edge 388.
- Party tile 0 at x 48; shield bottom 828; ring caps' bottoms 828.
- Palette centre (1206, 700); edge gap 6.0 between neighbours.
- With a Mega Stone held, the MEGA ring box does not intersect any label box (H13).
- Every HUD box lies inside x 48 → VW − 48 and y 36 → VH − 36, except the log strips and match slabs.

**Pad.** With an Xbox pad and a Switch Pro pad (standard mapping), pressing the physical bottom button fires the move drawn at the bottom (H18).

**Colours** (pixel samples)
- HP fill `#41cd74` ±6 at > 50%, `#e6c94b` at 30%, `#ef5350` at 10%, on both bars (foe included).
- Chunk `#fb6856`.
- Lv pill `#5aa6be`.
- No ready rhombus has a type-coloured halo pixel beyond its rim.

**Timing** (R8). At 60 Hz and 144 Hz emulation, the HP chunk holds 0.35 s and drains to 5% within 0.95 s ± 0.05 at both rates.

**Lens**
- Over 120 s of scripted play on each of the 8 arenas, the lens stays within `HX + 1.25`, `HZ + 1.25` on every frame.
- A 16 × 9 ray grid from the lens finds no unmasked prop hit nearer than 2.2 m on any frame.
- `16` re-shot (same seed) shows your Pokémon.

**Trainer**
- Over the same runs, the own trainer's projected bounding box never intersects your Pokémon's while `vis > 0.02`, and never shows at 0.02-0.98 for more than 0.3 s in a row (no lingering ghost).
- Both trainers stand on solid ground (`groundY` against the arena's water level) on all 8 arenas.

**Prompts.** With the mouse free mid-fight, the prompt box is centred at VH/2 + 44u and the crosshair shows at 45%. During the count, there is no pill at the centre (prebattle's bottom prompt instead).

**Cost**
- DevTools Performance at 1920×1080: `drawHUD` self-time at or under today's. Glows go from up to 5 `shadowBlur` passes per frame (4 rhombi + countdown) to the timer halo plus at most one number.
- The lens mask adds no draw calls; check the GPU frame time on the plaza at the edge (before/after ≤ +0.2 ms).

---

## 9. Open questions for the user

1. **Words go to a Z-A battle log at the right edge** instead of floating over the fighters. This is Z-A's own HUD, and `game-feel.md` 4.10 recommends it. `vibecoded-tells.md` asked that it be put to you first. OK?
2. **Damage numbers.** Z-A has none. This doc keeps them, small and anchored: the numbers you deal at the foe's HP bar, the ones you take at your own. The alternative is Z-A-pure with no numbers, where the HP chunk and game-feel's hit markers carry the feel. **I recommend anchored numbers.**
3. **PC palette positions.** Keep today's (LMB right, RMB bottom, Q top, E left), or keyboard-logical (Q left, E right, LMB top, RMB bottom)? Pads switch to their real button positions either way (H18).
4. **Camera shoulder.** Try `0.8 + 0.3·H` (your Pokémon at about 35% of the width, the centre line to the foe clear) against today's, side by side?
5. **Trainers at the end lines**, just outside the court and off-centre. Arenas where that is water or a cliff use a court corner. OK, or do you want them visible beside you while you fight (which needs a different camera)?
6. **Choose-next "Strong" / "Risky" tags** from type matchups against the foe's current Pokémon: a gameplay hint the original never had. Keep?
7. **Match panel** (Royale rows, top left, both trainers with their six pips), or only the foe's pips under the timer?
