# Vibecoded UI: the tells, what they mean for a game, and an audit of the Z-A layer

Written 2026-12-23 against commit `0c8b6836` plus the working tree of that day. Line numbers are for `public/ui/za-theme.js` unless a file is named, and will drift as the file changes.

**Inputs**
- Web research: 26 sources, listed in §9. They are design-blog field guides, Anthropic's own frontend-design skill and post, tooling repos that scan for AI tells, game-UI writing and platform guidelines (Xbox XAG, Steam Deck).
- The seven Legends Z-A reference captures in `tools/src/research/za-refs/*.jpg` (640×360). I cropped them and sampled their colours with PIL. They are JPEGs, so treat sampled hex values as ±10 ΔE.
- All 1,667 lines of `public/ui/za-theme.js`, plus `za-theme.css` and the parts of `render.js`, `ui.js`, `online.js`, `core.js`, `public/sim/battle.js` and `src/battle/battle3d.ts` that the theme relies on.
- The 21 captures in `reports/ui-audit/*.png` (1920×1080, taken 2026-12-23, untracked). `01-title.png` is black, so the title screen is not audited here.

**Constraints this doc respects**
- The UI direction is Legends Z-A, matched to real screenshots. The earlier "modern fighting game" redesign was rejected.
- `core.js`, `ui.js`, `online.js`, `render.js`, `teambuilder.js`, `world3d.js`, `portraits.js`, `sprites.js` and `trainer-avatars.js` are all written by `tools/import-ui.mjs`. Every UI change goes into `za-theme.js`/`za-theme.css` as an override, or into `src/`.
- `TUNE.DMG_SCALE` is not touched.

---

## 0. Verdict

Against the loudest web tells, the Z-A layer already does well:
- no emoji anywhere (scan of `public/ui`, `src`, `index.html`);
- no Inter, Geist or system-font defaults;
- no hype copy;
- real icon sets (Phosphor bold, game-icons, type glyphs);
- consistent screen chrome (header top-left, Back bottom-right, description bottom-centre);
- staggered entrances that are actually choreographed (cards before tiles);
- Poké Ball placeholders while art streams in.

It reads as vibecoded in two other ways:

1. **It is the generic version of Z-A, not Z-A itself.** Five places drift from the refs:
   - Selection is a cyan glow ring plus a 3.5% scale. Z-A uses a white slab and a lime chevron cursor.
   - Splash type is condensed italic, the fighting-game idiom. Z-A's is wide, upright and hollow-outlined.
   - The ground is royal blue. Z-A's is teal-cerulean.
   - The accent is a pale neon `#7ff6ff`. Z-A's is a saturated `#1fd9ff`.
   - The main menu has a violet-indigo gradient card.
   
   These are exactly the surface traits the web catalogue flags: neon-on-dark glow, purple gradients, condensed-italic "game" type.
2. **The game-feel systems behind the visuals are missing.**
   - One sound for every UI action, back is silent, and mouse hover is silent.
   - No cursor travel and no exits.
   - Per-frame lerps make HP drain 2.4× faster on 144 Hz screens.
   - 45 corner radii, 94 spacing constants and 5 scale functions, with no token system.
   - Prose hints instead of glyph + verb prompts.
   - Several 2D holdovers ignore the theme: the pad swap wheel, the floating combat text, and the Online desktop buttons.

Baseline on the 40-check rubric in §6: **19 / 80**. The top 10 items in §5 would flip about 22 checks.

---

## 1. The catalogue: what "vibecoded UI" looks like (2025-2026)

### 1.1 Why it happens
- **Distributional convergence.** When a design decision is left open, it falls to the training-data median. For a landing page that median was Inter plus a purple gradient on white, with minimal motion ([S1], Anthropic, Nov 2025).
- **Toolchain defaults emitted unmodified.** Tailwind, shadcn, Lucide and Framer Motion ship defaults, and generators emit them as-is. The purple has a traceable origin: Tailwind UI's demo `bg-indigo-500` buttons, which Tailwind's co-founder publicly apologised for ([S3], [S6], [S11]).
- **Preference tuning and the feedback loop.** Output tuned to be centred, saturated and symmetric gets indexed and becomes training data again ([S3]).
- **Bans just move the default.** Ban purple and Inter, and you get cream + serif + terracotta, near-black + acid green, emerald, Geist or Space Grotesk ([S2], [S3], [S7], [S9]).

**The key idea:** a tell is an *unchosen default*, not a forbidden colour. One tell proves nothing. Stacks of them are the signal ([S3], [S5], [S7]).

### 1.2 Tells by category

Sources are numbered in §9.

**Colour**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Purple/indigo gradients | `#6366F1`/`#8B5CF6`/`#A855F7` washes, gradient buttons, a violet glow behind the hero | It is the median of every Tailwind tutorial, not a brand decision | S1 S3 S4 S6 S11 |
| Neon-on-dark with coloured glow | Cyan/violet/pink on near-black, `box-shadow: 0 0 20px rgba(139,92,246,.5)` | Borrowed "premium" from crypto/AI launch pages; the glow means nothing | S3 S4 S7 |
| Neon palette with no priority | 5-6 saturated colours at equal volume | Nothing is emphasised; dominant colour + sharp accent beats an even spread | S1 S4 |
| Gradient text | `bg-clip-text` on headlines and numbers | Decoration with no semantic job | S3 S7 S9 |
| Status dots / side stripes in random colours | Coloured dots and 3-4 px left borders on every block | They borrow the look of state without encoding any state | S4 S3 |
| Tinted near-black standing in for black, dark mode only | `#0B0B0B`/`#111`, no light theme | Defaults, not choices | S2 S5 |

**Type**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Inter/Roboto/system everywhere; Geist, Space Grotesk, Instrument Serif in the second wave | One unchosen face | The tell is the lack of a decision, not the font | S1 S3 S6 |
| One family, one weight, flat scale | 400 vs 600, sizes close together | No hierarchy; the advice is extremes (100/200 vs 800/900) | S1 S3 S7 |
| Tracked ALL-CAPS eyebrows above every heading, pill badges, mono data labels, "A · B · C" meta strings, "→" on every CTA, one accented word in a headline | Template chrome | Structure that encodes nothing | S2 S3 S5 |
| Title Case Everything | Labels and buttons alike | Uniformity without intent | S3 |

**Layout and hierarchy**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Stock order | Hero + 2 CTAs, logos, 3 feature cards, testimonials, 3-tier pricing, gradient CTA | Interchangeable between products | S3 S5 S7 |
| Three equal cards / bento | Icon tile, 2-word title, vague sentence | Equal weight means no hierarchy | S3 S6 S7 |
| Everything centred, uniform rhythm | Same padding and height per section | No pace | S7 |
| Big-number stat tiles | "500K users", "+20.1% from last month" | Dashboard filler; often fabricated | S2 S3 S9 |
| Decorative text that restates the prompt | e.g. a dot-separated list of the app's own features under its title | Space spent saying nothing | S5 |
| Every button primary | No ghost or secondary actions | Hierarchy lost | S10 |

**Surfaces**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| `rounded-2xl` on everything | 16-24 px radius on cards, inputs, images | Inherited from shadcn; radius stops meaning anything | S3 S8 |
| Ghost card | 1 px light border **and** a wide soft shadow | Two depth cues doing one job | S2 S3 S8 |
| Cards for every block; cards in cards | Nesting 3-4 deep | When everything is boxed, nothing is important | S4 S10 |
| Reflexive glassmorphism | Frosted blur plus glow borders where nothing needs layering | Decoration posing as depth | S3 S7 S8 |
| Gradient border strokes | Translucent 1 px gradient edge | Redundant second edge | S8 |

**Icons and imagery**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Emoji as icons/bullets | 🚀 ⚙️ ✨ in nav and headings | Skips decisions about meaning and weight | S3 S4 S13 |
| The Lucide five | Sparkles, Zap, Shield, Check, ArrowRight | One worn kit | S3 |
| Sparkle = AI badge | ✦ | Users don't reliably read it as AI | S12 S3 |
| Icon-in-tinted-square above every heading | | Template chrome | S3 S10 |
| Blobs, orbs, fake terminals, plastic 3D | | Stand-ins for the real product | S3 S7 |

**Motion**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| The same fade-up on everything | `opacity:0, y:20` with a uniform stagger | No choreography; the advice is one orchestrated moment | S1 S2 S3 S7 |
| Hover lift on every card, bounce/elastic easing, count-up numbers, typing headlines | | Dated, attention-seeking | S9 S10 |
| Motion incoherence | Snappy buttons beside elaborate cards; dead hover states; a spinner as the only loading state | No system | S3 |

**Copy**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Buzzword layer | Unleash, Elevate, Seamless, Supercharge, Empower, Robust | Each sentence does nothing | S3 S9 |
| Weightless slogans | "Build faster. Ship smarter.", "Fast. Secure. Simple." | Could describe anything | S3 S7 |
| Fake social proof | "Trusted by 10,000+ teams", "Sarah K., CEO" | Invented | S7 S9 |
| Generic CTAs | "Submit", "Get started" | Prefer the specific verb | S2 |

**Interaction and states**

| Tell | What it looks like | Why it reads as generic | Src |
|---|---|---|---|
| Missing focus states, no keyboard path, hover-only affordances | | Models learn from static code, not from use | S3 S6 S9 |
| Custom everything except the scrollbar, validation or empty states | | Unfinished edges | S5 S6 |

**Code-level fingerprints**
- Verbatim class stacks such as `rounded-2xl shadow-lg p-6` and `from-blue-600 to-purple-500`.
- Spacing only in `gap-4`/`p-6` steps.
- Builder traces (shadcn import paths, `.lovable.app`).

Sources: [S3], [S5].

### 1.3 What "authored" means instead
The sources converge on four points ([S1], [S2], [S14]):
1. Write a small token system first: 4-6 named colours, type roles, a radius and a spacing scale.
2. Derive it from the subject's own world, not from a category.
3. Spend boldness in one place.
4. Let structure encode information.

---

## 2. Translating the catalogue to game UI

### 2.1 Game-specific vibecoded tells

From [S13] (vibe-coded games) and [S14] (vibe-coded Roblox games), plus what the captures show here:
- Nested rounded rectangles with margins between them.
- Translucent buttons tinted with their own text colour.
- Neon glows and outlines on UI elements.
- Emoji in the interface.
- A lore modal on first launch.
- Huge panels and huge rounded rects.
- Inconsistent padding.
- Random gradients and too many colours.
- **Different button styles in different menus.**
- Generic labels and unnecessary explanatory text.
- Elements that overlap at some resolutions.
- **Silent interactions.**
- Effects that don't reinforce player actions.
- Placeholder-looking stages.
- No recognisable identity.

### 2.2 Vibecoded vs authored, dimension by dimension

| Dimension | Vibecoded game UI | Authored game UI | Grounding |
|---|---|---|---|
| Visual language | Each screen improvised; 3+ "selected" looks; buttons differ per menu | One kit of cursor, slab, tag, bar, ring and banner, reused everywhere. Persona-level teams still design per screen, but inside one language | S14 S15 |
| Motifs | Generic glows, glass, clip-art icons | World-derived motifs: Z-A's lime chevron, pennant tags, Poké Ball, type icons, the Mega symbol, ring gauges, diagonal city light | refs, S2 |
| Hierarchy | Every action is the same rounded box | One primary per screen; the art is the hero; big type for one thing | S2 S10 |
| Motion | Fade/slide-in on everything; per-frame lerps; no exits; selection pops | Entrances and exits choreographed by importance; the cursor travels; event moments (banners, countdown) have their own timing; frame-rate independent | S23 S24 S16 |
| Sound | Silent, or one beep for everything | Distinct cues for move, confirm, back, deny and tab, consistent in level and family; sound can carry series identity | S18 S14 |
| Input parity | Mouse-first habits: hover-only reveals, wrong-device glyphs | Pad and KB/M equal: device-correct glyphs only, the same focus visual, everything reachable by digital input | S20 S21 |
| Density | A centred column floating on an empty field with clip-art in the background | Dense but ordered: list plus art plus detail card plus gauge (the Z-A TM screen) | refs, S7 |
| Feedback / juice | Generic hover glow | Pressed states, impact, HUD reactions tied to events, never random | S25 S14 |
| Legibility in motion | Thin text over 3D; tiny chips | Outlines or backplates. XAG minimums: PC 18 px, console 26 px at 1080p. Steam Deck floor 9 px (12 px recommended) at 1280×800 | S19 S21 |
| Copy | Tutorial paragraphs, hype | A terse verb plus a glyph, in the world's voice | S13 S14 |

Sakurai's point applies: every UI has its own aim, so style vs speed is a deliberate trade, not a default ([S17]). Atlus checked battle UI frame by frame with programmers ([S16]) and iterated menus until they were legible ([S15]).

### 2.3 What "authored" means here: Legends Z-A, measured from the refs

| Element | Ref file | Measured / observed | Theme today |
|---|---|---|---|
| Menu ground | `za_za-clubmenu.jpg`, `za_tm.jpg` | Cerulean `#0280a8` (H194) to navy corners `#011633`; teal list ground `#16a6b1`/`#0890a6` (H184-188); soft diagonal light streaks | `#1687ce`→`#0a346f` (H203-215), ΔE≈19; uniform 2 px hatch every 46 px; 4 Phosphor clip-art glyphs (`zaBuildBg` l.174-184) |
| Cursor | `za_tm.jpg` (left of row, pointing right); `za_za-clubmenu.jpg` (above card, pointing down) | **Lime chevron `#b5d647`** (H74) | None. Cyan glow ring `shadowBlur 16` + scale 1.035 (`zaGlass` l.139, `drawMenu` l.325-327) |
| Selected list row | `za_tm.jpg` | Opaque white slab `#fefefe`, charcoal text `#2e2d32`, icon in a light-grey square, slightly slanted right edge, small radius; teal ▲▼ scroll cues | Blue `rgba(30,110,190,.85)` + cyan glow. The file's own spec (l.9) says white rows with dark text |
| Unselected rows | `za_tm.jpg` | Translucent, lighter teal (`#2198b0`-ish) with white text | Dark navy glass `rgba(5,30,80,.5)` |
| Tags | `za_tm.jpg` | Pennant tag (pointed right end), mint `#1ce1b6`, white caps "LEVEL" | Rounded pills |
| Primary bar | `za_za-clubmenu.jpg` "Check News" | Flat saturated cyan `#1fd9ff`, white circle glyph at the left | No primary style; FIGHT! is drawn like an option row |
| Mode cards | `za_za-clubmenu.jpg` | Character art **breaks out of the card frame**; wide upright heavy caps title plus a tracked caps sub-label; unselected card looks dimmer (verify in motion) | Art clipped inside the card; BATTLE card is a violet gradient (`#6a4be0`→`#2a2c9a`, l.425) |
| Side tiles | `za_za-clubmenu.jpg` | Dark navy translucent; a big **filled** glyph silhouette at ~30% opacity **cropped by the tile's right edge**; condensed grotesque label | Close: line icons at 16%, fully inside (l.437) |
| Header / tabs | `za_tm.jpg`, `za_za-clubmenu.jpg` | Wide extended caps, large tracking, soft glow, no hard outline; active tab underlined, inactive dimmed | M PLUS Rounded 800 caps with a dark stroke, icon in a ring (l.162-167) |
| Event splash | `za_battleclub-wildzone3.jpg` | Wide **upright** caps, **hollow** (outline only) with a gold glow, on a hard-edged black band; two lines offset like a marquee | Barlow Condensed 800 **Italic**, filled white, cyan glow, soft-edged navy band (`zaSplash` l.154, `zaBanner` l.763) |
| HP bar | `za_battles.jpg` | **Flat** green `#40cf77`, **red damage chunk** `#fb6856`, "39/43" overlaid at the bar's right end, no rim | Gradient + 32% white gloss band + white rim + white trail; numbers under the bar (`zaBar` l.356-363) |
| Lv / name | `za_battles.jpg` | Light-blue pill "Lv. 15" with dark text plus gender disc; name in **proper case** "Chikorita" | Navy chip with white text; name `.toUpperCase()` (l.656-658) |
| Party row | `za_battles.jpg` | Light translucent tiles with tiny HP bars under each; active tile is a pennant/shield shape; cyan ◂ ▸ | Close (l.679-696) |
| Move palette | `za_battles.jpg` | Type-coloured rhombi, white glyph; cooldown = dark fill with **cyan rising**; labels in proper case; cyan chevron on the active move | Close, but every ready diamond glows in its type colour (`shadowBlur 14·S`, l.705) and the cooldown fill is the type colour |
| Foe info | `za_battles.jpg` | "Lv. 15" as plain text, coral `#dc5f6f` slab with the move in use, small HP bar that appears to use the normal ramp (yellow at low HP) | Pink chip + pink HP bar at every HP (l.742) |
| Log | `za_battles.jpg` | Right edge: coral (foe) and teal (you) rows, portrait at the left, sentence-case text | None; floating words over the fighters (`render.js` `drawBattleOverlay`) |
| Timer | `za_z-aclub.jpg` | Clock glyph + time, outlined text, no pill | Pill (l.629-631) |
| Back prompt | `za_za-clubmenu.jpg` | "(B) Back", glyph + word, bottom right | Matches (`backButton` l.209-221) |

### 2.4 Things that look like tells but are authentic Z-A (keep them)
- **Cyan and teal accents and grounds.** The tell is *pale neon glowing on near-black*. Z-A's cyan is flat and saturated on teal. Calibrate it, don't remove it.
- **Wide-tracked caps on screen headers, tabs and splash.** These are Z-A's own. The fix is to stop using caps on names and body text.
- **Rounded translucent tiles with a huge faint glyph.** These are the Link Play side tiles.
- **Diagonal light lines in the ground.** In Z-A they are soft and uneven, not a uniform hatch.
- **Rainbow on Mega.** It is canonical. The real symbol already ships as `public/assets/ui/mega-symbol.png` and is used by `src/battle/fx/mega.ts`. The HUD MEGA ring uses `gi-dna1` with a cycling `hsl()` rim instead (l.730).
- **Glow on splash/event text.** In Z-A it is gold, on hollow text, in a black band.

---

## 3. Code audit of `public/ui/za-theme.js`

### 3.1 Inventory

| Item | Count / value | Where |
|---|---|---|
| Size | 1,667 lines, 148.6 KB | |
| Gradients | 14 linear, 3 radial, 1 conic | Linear: l.177, 360, 371, 372, 393, 401, 520, 528, 566, 651, 706, 766, 1083, 1637. Radial: 179, 183, 1631. Conic: 548 |
| Glow sites (`shadowBlur`) | 5 | l.139 `zaGlass` glow 16 px; l.157 `zaSplash` 0.35·size; l.403 `zaCard` 22 px; l.705 move diamonds 14·S (up to 4 per HUD frame); l.1636 countdown 34·s |
| Glass slabs | `zaGlass` used at 30 sites | |
| Translucent fills | 75 distinct `rgba()` strings over 26 base colours | White alone appears at 20 alpha levels (0.045 to 0.95) |
| Hex literals | 152 distinct | |
| Corner radii | 16 distinct `r:` values for `zaGlass` and 30 distinct radius args for `zaRR`, about 45 in all | `rrect` also forces r ≥ 6 for h ≥ 10 (l.131) |
| Spacing/size constants | 453 literals × a scale, 94 distinct values | |
| Scale functions | 5 | `S()` (ui.js:5: min(1.35, VW/1400, VH/800)); `zaHudS` (l.610); `u` in the editor and pickers (clamp(min(VW/1280, VH/720), .5, 1.25)); `kT` (l.645, touch); `ls` (l.373, title) |
| Edge margins | 3 values | max(26, VW·0.04 / 0.045 / 0.06) |
| Fonts declared | 5 | `za-theme.css` |
| Fonts used | 3 | mplus-800 as "Bungee", mplus-700 as "Silkscreen", barlow-800i as "ZASplash" |
| Dead fonts | 2 | `'ZA Body'` (mplus-500, 13.6 KB) is only a fallback in the stack at l.148, so it is never selected. `ZASplashMed` (barlow-700i, 18.2 KB): `o.med` is never passed |
| Case | 39 `.toUpperCase()` calls; 23 tracking sites (`ZA.track`) | |
| Emoji | 0 | Unicode ‹ › for cycle values (l.333) and ← → ↑ ↓ as hint text (l.1497) |
| Icons | Phosphor bold 48, game-icons 11, type 18 | `public/assets/ui/icons` |
| Motion | `ZA.ease` (ease-out cubic) at 8 sites | Entrances 240-380 ms with 45-80 ms staggers. **No exits**: the `setScene` wrapper (l.289) only bumps a counter. **4 per-frame lerps** (l.325, 493, 659, 741). No `prefers-reduced-motion` check anywhere in `public/` or `src/` |
| Sound | 16 `uiBlip` calls | All route through `public/sim/battle.js:2321` to **one** sample, `_uiBlip.mp3`. Delete gets the battle `hitWeak`; GO! gets the battle `statUp`. Back, deny and mouse hover make no sound |

### 3.2 Findings with line references

**Colour**
- **Violet gradient card.** MenuScene card colours (l.425): `['#6a4be0', '#2a2c9a']`, H252 S67, the indigo/violet tell. Sampled in `02-menu.png` as `#5e45d3`.
- **Accent too pale and everywhere.** `ZA.cyan = '#7ff6ff'` (l.20) is S50, against the ref's `#1fd9ff` S88. It is used for focus glow, scroll rails, kicker labels, section underlines (`panel` l.244), arrows, the clock, the title "3D" box, ring gauges and the lead tag. That breaks the accent budget ([S1], [S4]).
- **Ground off-hue.** The ground gradient (l.177) is `#0b79c4`/`#0a58a8`/`#083278`, plus a radial `rgba(70,200,255,.32)` (l.179). In the captures it is H203-215; the refs are H184-199.
- **Foe HP always pink.** The foe HP bar (l.742) is pink at every HP, so the state colour is lost. Your bar uses green/yellow/red (`zaHp` l.364).
- **Rainbow MEGA rim.** The MEGA ring rim is `hsl(${B.time*120%360},90%,60%)` (l.730), a cycling rainbow. Canonical-ish, but the real symbol asset exists.
- **Gradient text.** The countdown fills its text with a gradient: white→`#a8fbff`, or gold `#fff6b0`→`#ffb000` for GO! (l.1637-1639) ([S3], [S7]).
- **Off-palette overlay colours in `src/battle/battle3d.ts`.** Lock-on `#e8456b` (l.316, 321), crosshair dot `#35e6d6` (l.330) and the CLICK TO AIM stroke `#7ff6ff` (l.334) are a third and fourth cyan/pink outside the `ZA` table.

**Type**
- **Wrong splash face.** `zaSplash` (l.154-160) uses Barlow Condensed ExtraBold Italic. Its comment calls this "the RANKED BATTLE look", but the reference is wide, upright and hollow. Condensed italic is the fighting-game idiom that was rejected.
- **One weight for everything.** Every `text()` (l.148) and `ctxW` (l.344) draws in mplus 800, or 700 through the "Silkscreen" alias. That includes descriptions (`ZA_DESC`, move/item `shortDesc` via `zaWrap` l.1179), hints and credits: the "single weight, flat hierarchy" tell.
- **Caps on proper nouns.** Names the refs show in proper case are upper-cased:
  - HUD name (l.658), foe name (l.740)
  - choose-next names (l.794), VS names (l.352)
  - lineup and setup labels (l.582, 592, 879, 893)
  - picker title name (l.1267), avatar name (l.1425), trainer name (l.1485)
  - pose buttons (l.1494), the 3D TRAINER label (l.1508)
- **HUD text below the guidelines.** Sizes at 1920×1080 (zaHudS = 1.28):
  - Party slot numbers `max(8, 10·S)` = 12.8 px (l.690); `LOCKED` 12.8 px (l.721); Lv/type chips about 15.6 px (l.656-657); key-cap labels about 11-14 px.
  - All are below XAG's PC 18 px ([S19]).
  - At 1280×800 the slot numbers are 8.5 px, under Steam Deck's 9 px floor ([S21]).
  - Primary numbers (HP 20.5 px, move names 20.5 px, cooldowns 24 px) pass.

**Surfaces**
- **Three depth cues on selection.** `zaGlass` (l.136-141) stacks fill + 1.5 px light line; selection adds a 3 px stroke + 16 px blur + scale. That is three depth cues ([S8]).
- **Glass in glass.** The desktop Online screen nests panel glass > button glass > code boxes (`06-online.png`).
- **Glossy bars.** `zaBar` (l.356-363) adds a vertical gradient + a 32% white top band + an 85% white rim: a glossy gauge. The ref bar is flat.
- **Generic kicker.** `panel()` (l.242-246) draws a caps title plus a 36×3 cyan underline above every panel, the "kicker above every heading" pattern.

**Layout and hierarchy**
- **No primary action on Setup.** FIGHT! is an ordinary `drawMenu` row (`SetupScene.draw` l.588; `03-setup.png`).
- **Dead screens.**
  - Teams: three rows, about 70% empty (`04`).
  - Settings: one centred column (`09`).
  - Credits (`11`).
  - Loading: two 90 px avatars and a bar on an empty field (`12`).
  - Profile: the right panel is about 60% empty (`07`).
- **Background clip-art collides with content.** The bg glyphs (sword, gift, medal, trophy, l.182) sit behind the selected rows in `04` and `09`, behind the lobby panel in `06`, and behind the loading bar area in `12`.
- **KPI tiles on results.** Four big-number tiles (l.814-819; `19-results.png`). That capture also shows 0 hits / 0 damage after a win, probably forced by the harness, so confirm in a real fight.
- **Centre-screen collisions.** The countdown (l.1628, `y = VH·0.42`) covers the foe tag and the CLICK TO AIM pill (`13`, `14`). Floating words stack up to 7 deep in a frame, including 3× "Super effective!" (`16-battle-mid2.png`).

**Motion**
- **Per-frame lerps:**
  - `state._sc[i] = lerp(…, 0.3)` (l.325)
  - `f = lerp(f, sc.frac, 0.25)` (l.493)
  - `me.hpShow = lerp(…, 0.08)` (l.659) and `foe.hpShow` (l.741)
  
  These all depend on frame rate ([S24]).
- **No exits, and Back looks like forward.** Every screen cuts in; Back replays the same entrance as forward navigation.
- **No cursor travel.** Selection snaps; only a scale lerp eases it.

**Sound**
- `uiBlip(freq, len)` ignores `freq`. `len ≤ 0.05` gives `'uiBlip'`, so move (600/.03), cycle (700/.03) and confirm (880/.05) all play the same file.
- Back is silent. `zaToast` (deny) is silent. Mouse hover is silent, while pad and keyboard navigation tick.

**Input parity**
- **Wrong-device glyphs on Copy.** CopyScene's hint is a static `'A / click copy   B / right-click back'` (l.974). `hint()` turns A and B into Xbox glyphs for keyboard users too, which breaks [S21]'s rule.
- **Focus looks different per device.** On the compact Profile grid, hover shows a white glow and the current item a cyan glow (l.1441). The editor shows hover as a lighter fill and selection as a cyan glow.
- **2D holdovers never themed:**
  - Pad swap wheel `drawWheel` (`render.js`): black ellipse, yellow `#ffe36b` ring, iOS `#4cd964`/`#ffcc00`/`#ff3b30` HP.
  - `uiBtn` (`online.js:192`): a white pulsing focus at `0.18 + 0.1·sin(t/160)`.
  - Float colours (`#ff9a59`, `#ffe66b`, `#ddd`, `#bbb`, …) mostly pass straight through the `ZA_TEXT` map.

**Copy**
- **Spelling.** "Pokemon" in 13+ display strings (e.g. l.194, 992, 1057, 1251, 1263; `ui.js` 312/449/607/651; `online.js` 370; `teambuilder.js` 204) against "Pokémon" in the title tagline (l.379), the choose banner (l.784) and the credits.
- **Settings label case.** "Music Volume"/"SFX Volume" against "Mouse sensitivity"/"Invert camera Y".
- **Prose hints.** e.g. "Click a field to edit   click either half or scroll to change a value   right-click back" (l.1176), plus l.955 and l.1274.
- **The rest is good:** `ZA_DESC` is plain and specific, with no hype words.

**Performance** (the "optimise" angle)
- **Blur passes.** Each `shadowBlur` fill or stroke costs a blur pass on the 2D overlay, every frame. The HUD can draw 4 glowing diamonds per frame, and the countdown uses a 34·s blur on very large text.
- **Filters per frame.** `ctx.filter = 'grayscale(1)'` runs per fainted portrait per frame (l.685, 792).
- **Fix.** Removing the generic glows (R1, R3) and caching grey portraits (R19) cuts overlay cost. Measure `drawHUD` self-time in DevTools before and after.

---

## 4. Screen-by-screen (from `reports/ui-audit`, 1920×1080)

| Capture | Notes |
|---|---|
| `01-title` | Black capture. Re-take it. |
| `02-menu` | Violet BATTLE card; glow-ring selection; art clipped inside the cards (Z-A's breaks out); faint bg clip-art. Good: header, description, Back. |
| `03-setup` | FIGHT! styled like "Starting weather". Lineup (head-cams, Lv, type discs) and arena strip are the most authored parts. |
| `04-teams` | Three rows, about 70% empty; bg sword behind the selected row; prose hint. |
| `05-edit-team` | Dense and useful, the closest to authored. The preview stage is flat sky + flat grass; prose hint. |
| `06-online` | Glass in glass; two Esc prompts (hint pill and Back); empty "Your team" panel; cyan underline kickers on every panel. |
| `07-profile` | Right grid about 60% empty; EDIT NAME and 3D TRAINER have equal weight. |
| `08-trainer-picker` | Flat blue + flat green stage (placeholder look); 8 identical caps buttons. |
| `09-settings` | Centred column, about 50% empty; bg sword; mixed label case. |
| `10-controls` | Good table. Gold and pink sentences under it. |
| `11-credits` | Fine for credits: cyan caps kickers, · separators. |
| `12-loading` | Dead screen; the arena name sits on the same baseline as the YOU/RED labels; glossy bar. |
| `13`/`14` | "3"/"GO!" cover the foe tag and the CLICK TO AIM pill; gradient digits. |
| `15`/`16`/`18` | HUD close to the ref. Pink foe HP; glowing diamonds; floating-word pile-ups. |
| `17-pause` | Fine. Floating words show through the overlay. |
| `19`/`20` | KPI tiles; key hint duplicated under the buttons. |

**Outside this doc's scope:** in `16`, `18` and `19` the third-person camera is blocked by tree foliage, so a camera occlusion or foliage fade is needed.

---

## 5. Recommendations, ranked

Every item is implemented in `public/ui/za-theme.js` or `za-theme.css` unless it names another file. Generated files are overridden, never edited.

### R1. One Z-A cursor and selection language (replace glow + scale) [impact high, effort M]
- **Files:**
  - `zaGlass` (l.136-141), `drawMenu` (l.306-343), `zaCard` (l.389-407), `MenuScene.draw` (l.422-444), `zaBtn` (l.899-908)
  - choose-next cards (l.790), `zaEditDraw` party and field rows (l.1056, 1128), `SpeciesPicker` (l.1258), `SearchList` (l.1335)
  - compact Profile grid (l.1441), `TrainerScene` poses (l.1494)
  - an override of `uiBtn` (`online.js:192`)
- **Change:**
  1. Add `zaCursor(x, y, dir, size)`: a lime `#b5d647` double-stroke chevron.
  2. List rows: selected = opaque `#fefefe` slab + `#2e2d32` text + chevron at the left edge pointing right + a slightly slanted right edge. Unselected = light translucent teal slab + white text.
  3. Cards and tiles: chevron centred above the card pointing down. Unselected cards dim (alpha about 0.85) instead of the selected one glowing.
  4. Tween the chevron between items (120 ms ease-out). Drop the per-item scale lerp.
  5. Remove `glow:` from every selection call; keep it only for the primary CTA (R9).
- **Why:** The glow ring is the neon-outline tell ([S3], [S4], [S13]). The file's own spec (l.9) already calls for white rows. It also removes per-frame blur passes.
- **Verify:**
  - Capture `02`, `03`, `05`, `07`, `09`, `17` and choose-next: exactly one chevron per screen.
  - The selected row's centre pixel is `#fefefe` ±8 and its text is `#2e2d32` ±10.
  - Crop it next to `za_tm.jpg`.
  - `rg "glow:" public/ui/za-theme.js` leaves only the primary-CTA site.

### R2. Display type: wide, upright, hollow, not condensed italic [high, S-M]
- **Files:**
  - `za-theme.css` (`@font-face ZASplash` / `ZASplashMed`)
  - `zaSplash` (l.154-160), `zaHeader` (l.162-167), `zaBanner` (l.763-770)
  - `zaCard` title (l.404), `TitleScene` (l.375-378), `vsCards` (l.354), `TrainerScene` name (l.1485), `zaCountdown` (l.1620-1641)
- **Change:**
  1. Replace barlow-800i with a wide, upright, heavy geometric face. Candidates, all OFL on Google Fonts: Montserrat 800/900, Lexend Exa/Zetta 700, Unbounded 700.
  2. Choose by overlaying each at equal cap height on the "RANKED BATTLES" (`za_za-clubmenu.jpg`) and "RANKED BATTLE" (`za_battleclub-wildzone3.jpg`) crops.
  3. Drop the italic. Tracking: about 0.04-0.08 em on splash, about 0.12 em on headers and tabs.
  4. Banners: hollow text (stroke only) + gold glow on a hard-edged black band at about 0.85, with an optional two-line marquee.
  5. Use the same face for `zaHeader` (no black stroke; soft glow instead) and for the countdown digits.
  6. Delete `ZASplashMed` and `barlow-700i.woff2` (never requested).
- **Why:** Condensed italic is the fighting-game look that was rejected. One display voice across title, header, splash and countdown ([S1], [S2]).
- **Verify:**
  - Overlay test against the ref crops.
  - Capture `02`, `12`, `13`, `14`, `17`, `19`.
  - Network panel: one display woff2 (the old one was 18.3 KB, so expect the same order of size).

### R3. Palette from the refs, as tokens; remove the violet card [high, M]
- **Files:**
  - `ZA` const (l.19-23), `zaBuildBg` (l.174-184), MenuScene cards (l.425), `zaHp` (l.364), `zaBar` (l.356-363)
  - foe bar (l.742), callouts (l.753), `zaArenaPreview` fallback (l.520), gradients at l.566 and l.651
  - `src/battle/battle3d.ts` l.311-334: read the colours from `window.ZA`
- **Change:** Tokens from the samples:

  | Token | Value |
  |---|---|
  | ground | `#0280a8` → `#0d668e` → `#011633` (Link Play); teal `#16a6b1` for list screens |
  | slab | `#2198b0` at 0.55 |
  | slabOn | `#fefefe` |
  | ink | `#2e2d32` |
  | cursor | `#b5d647` |
  | accent | `#1fd9ff` |
  | tag | `#1ce1b6` |
  | you | `#4faecc` |
  | foe | `#dc5f6f` |
  | hp ramp | `#40cf77` / about `#e6c94b` / red |
  | trail | `#fb6856` |
  | hudGlass | navy, only over 3D |

  BATTLE card: art-led on the ground colour, or a hue 200-215 fill; no violet. Then replace literals with tokens step by step: 75 `rgba()` strings and 152 hex literals today.
- **Why:** The purple gradient is the most cited web tell ([S1], [S3], [S6], [S11]). The ground and accent sit about ΔE 19 off the refs. Too many colours is a game tell ([S14]).
- **Verify (§6.1 sampler):**
  - Ground hue 185-200.
  - Accent within ΔE < 10 of `#1fd9ff`.
  - No surface over 2% of the screen at H240-290 S > 35%, except type colours.
  - The literal count falls.

### R4. HUD matches `za_battles.jpg`: flat bars, damage chunk, Lv pill, proper case, foe HP ramp [high, S]
- **Files:** `zaBar` (l.356-363), `zaHp` (l.364), `drawHUD` (l.651-670, 656-658, 737-743), the Lv use of `hudChip` (l.228-241).
- **Change:**
  1. Flat fill: drop the white band (l.361) and the white rim (l.362) for a 1 px dark track edge.
  2. Trail in `#fb6856` instead of white 0.7 (l.359).
  3. HP numbers right-aligned over the bar's end.
  4. Lv as a light pill with dark text.
  5. Name in proper case.
  6. Foe bar on the same green/yellow/red ramp; foe identity stays in its coral tag.
  7. Optional: cooldown fill rises in cyan, as in the ref.
- **Why:** The ref bar is flat, and the gloss band is the glossy-gauge look. HP colour is a glance signal (PRODUCT.md principle 2).
- **Verify:** Crop `15-battle-mid.png` next to `za_battles.jpg` at the same scale. A foe below 50% shows yellow; below 20% shows red.

### R5. A UI sound language, with no new assets [high, S]
- **Files:**
  - new `zaSfx(kind)`, plus an override of the global `uiBlip` (defined at `public/sim/battle.js:2321`; the sim is not edited)
  - `backButton` (l.209-221), a `backHit` wrapper, `zaToast` (l.911), a `hot()` wrapper for hover
  - `TeamsScene.del` (l.937), `zaCountdown` (l.1625)
- **Change:** Use `AUDIO.play(MOVE_SFX.generic.uiBlip, vol, rate)`, where the rate changes the pitch:

  | Action | Rate | Volume / notes |
  |---|---|---|
  | move / hover | 1.0 | 0.25 |
  | confirm | 1.35 | 0.5, plus 1.6 after 60 ms |
  | back | 0.75 | |
  | deny | 0.55 | ×2, 70 ms apart |
  | tab / cycle | 1.15 | |
  | delete | 0.5 | |
  | countdown | 1.0 / 1.1 / 1.2 | |
  | GO! | | a rising pair |

  - Map the existing `(freq, len)` calls onto these kinds so every call site keeps working.
  - Hover ticks fire only when the hovered *clickable* rect changes, at least 50 ms apart.
  - Everything follows `AUDIO.vol.sfx`.
  - If the user later rips Z-A or SV menu sounds, swap them in one table.
- **Why:** "Silent interactions" is a named tell ([S14]). Hover should be lightest, confirm rising, back falling, deny a low double buzz ([S18]). Today delete and GO! reuse battle hit/stat sounds.
- **Verify:** Count `zaSfx` calls per kind while walking Menu→Setup→Back→Teams→Delete ×2 with the mouse, then with a pad. Both devices give the same sequence.

### R6. Weight hierarchy: sentences in 500, labels in 800 [medium, S]
- **Files:** `text()` (l.145-153: add a `'Body'` font option), `zaWrap` (l.1179-1183), `hint`/`descNow` (l.199-208), credits body (l.476-478), Controls notes (l.859-862), `SearchList` side descriptions (l.1385, 1409), editor description (l.1098-1099), loading status (l.503).
- **Change:** Draw descriptions, hints and helper text in `'ZA Body'` (mplus-500), which already ships and is declared at `za-theme.css:7`. Labels and values stay at 800.
- **Why:** Single weight, flat hierarchy ([S1], [S3], [S7]). Z-A's detail text is regular weight (`za_tm.jpg`).
- **Verify:** mplus-500 appears in the Network panel. Capture `05`, `10`, `11`.

### R7. Case policy: proper case for names; caps for headers, tabs, tags and splash [medium, S]
- **Files:** l.352, 496, 582, 592, 658, 740, 794, 879, 893, 1044, 1267, 1425, 1485, 1494, 1508.
- **Change:** Remove `.toUpperCase()` from proper nouns and button labels. Tracking stays on caps only.
- **Why:** The refs say "Chikorita", "Razor Leaf", "Mystery Gift". All-caps chrome is a template tell ([S2], [S3]). XAG asks for sentence case on lines of text ([S19]).
- **Verify:** `rg -c toUpperCase` drops to the header, tag and splash set. Capture `03`, `13`, `15`.

### R8. Frame-rate-independent smoothing (PC 144 Hz) [high, S]
- **Files:** l.325, 493, 659, 741. Reuse the dt measured in the Mega HUD wrapper (l.1658-1659) as a shared `ZA.dt`.
- **Change:** `lerp(a, b, 1 - Math.exp(-rate * ZA.dt))` ([S24]).
- **Why:** The HP trail drains 2.4× faster at 144 Hz than at 60 Hz, and selection easing changes speed with frame time.
- **Verify:** Frame-step at dt 1/60 and 1/144. The time for `hpShow` to reach 95% must match within 5%.

### R9. One primary action per screen [high, S]
- **Files:** `SetupScene.draw` (l.584-597) with a `primary` flag on the FIGHT! item; results buttons (l.822-827); `TrainerScene` CHOOSE (l.1496); a `zaBtn` `o.primary` option.
- **Change:** A full-width flat `#1fd9ff` bar with charcoal display-face text and the confirm glyph inside (Z-A's "Check News" idiom), set 16·s below the options.
- **Why:** FIGHT! looks like "Starting weather". Every action having equal weight is a hierarchy tell ([S7], [S10]).
- **Verify:** Blur the capture by 8 px: the primary is the single brightest block. One accent bar per screen.

### R10. Fill dead screens with the game's own art; drop the background clip-art [high, M]
- **Files:** `zaBuildBg` (l.180-182), `TeamsScene.draw` (l.939-956), `SettingsScene.draw` (l.453-459), `LoadingScene` (l.490-509), the desktop Profile wrapper (l.1505), `CreditsScene`.
- **Change:**
  1. Remove the four bg glyphs (l.182).
  2. Replace the uniform hatch (l.180-181) with 3-5 soft diagonal light bands, concentrated top right.
  3. Tile glyphs become filled silhouettes cropped by the tile's right edge.
  4. Teams: the list left at about 45% width; the selected team as a head-cam lineup on the right (`R3D.headcam`, as `zaLineup` does).
  5. Loading: full-bleed arena preview (`ar.preview`/`thumb`) under a navy gradient, the two trainers large on either side, and the marquee band with the arena name.
  6. Settings: the list left, a context panel right.
- **Why:**
  - Empty fields with floating clip-art are the "centred column plus decoration" look ([S4], [S7]).
  - Z-A screens are art-led (refs).
  - Lead with the most characteristic thing in the subject's world ([S2]).
- **Verify:** No capture has more than 45% bare ground between header and footer, and no background glyph intersects a widget rect.

### R11. Prompts: glyph + verb, correct device, no duplicates [medium, S]
- **Files:** `hint` (l.199-208) and its strings at l.596, 828, 955, 974, 1176, 1274, 1344, 1497; the Online desktop prompt (override).
- **Change:**
  - At most 4 `[glyph] Verb` pairs, beside Back, in Z-A's "(B) Back" form. No prose.
  - The glyph goes inside the result buttons; drop the hint row under them.
  - Remove the second Esc prompt on Online.
  - Make CopyScene's hint (l.974) device-aware.
- **Why:**
  - Wordy explanations are a game tell ([S13], [S14]).
  - Glyphs for the inactive device fail Steam Deck ([S21]).
  - Prompts belong in one consistent place ([S20]).
- **Verify:** Each hint has 12 words or fewer. Switching device mid-screen swaps the glyphs within one frame.

### R12. Theme the 2D holdovers [medium, M]
- **Files:** overrides in `za-theme.js` for `drawWheel` (`render.js`), the float-label drawing in `drawBattleOverlay` (`render.js` about l.662), and `uiBtn` (`online.js:192`).
- **Change:**
  - Wheel: navy glass disc, the Z-A HP ramp, a lime cursor.
  - Floats: add their source colours to `ZA_TEXT`, and show at most 2 word labels per target (dedupe "Super effective!").
  - `uiBtn`: the `zaBtn` look plus the R1 cursor.
- **Why:** Menus that don't share a design language are the top game tell ([S14]).
- **Verify:** Capture while holding RB on a pad, a multi-hit laser, and the Online desktop screen.

### R13. Centre-screen choreography in battle [medium, S]
- **Files:** `zaCountdown` (l.1620-1641), the `drawHUD` foe block (l.735-745), `src/battle/battle3d.ts` l.332-336.
- **Change:**
  - During `B.countdown`/`B.goT`, fade the foe tag and CLICK TO AIM to 0.3 or hide them.
  - Digits use the display face: flat fill + outline + glow. No gradient fill (l.1637-1639) and no radial disc (l.1631).
  - Place the countdown at about VH·0.36.
- **Why:** Three elements are fighting for the centre (`13`, `14`), and gradient text is a tell ([S3], [S7]).
- **Verify:** Frame-step at 1920×1080 and 1280×720. The countdown box overlaps neither the foe tag nor the prompt.

### R14. Results: show the fight, not KPI tiles [medium, S-M]
- **Files:** BattleScene results (l.808-830).
- **Change:**
  - Show your six portraits or head-cams: fainted ones greyed, with an HP sliver.
  - Add one Z-A ring gauge for mons left (`za_tm.jpg` "LEVEL 8" ring).
  - Time goes on a small line.
- **Why:** Big-number plus small-label rows are the dashboard tell ([S2], [S9]).
- **Verify:** Capture `19`. The ring matches the ref ring: thick teal arc with a big centred number.

### R15. Tokens for radius, spacing and scale [medium, M]
- **Files:** every `zaRR`/`zaGlass` caller; `zaHudS` (l.610); the per-scene `u`/`ls`; wrap `S()` from `ui.js`.
- **Change:**
  - Radius: tag 4, row 8, tile 14, pill = h/2, times the scale. Z-A rows get the slanted edge, not a larger radius.
  - Spacing: 4/8/12/16/24/32/48.
  - One UI scale plus a HUD multiplier.
- **Why:**
  - About 45 radii, 94 spacing constants and 5 scale functions means no system ([S8]).
  - "Define a visual system" is the first fix for a vibe-coded game ([S14]).
  - At 1080p the same component renders at S 1.35, u 1.25 or ls 1.0 depending on the screen.
- **Verify:** A script counts distinct radius args: 6 or fewer. `03` and `05` rows match in height and radius.

### R16. Motion: exits, Back direction, reduced motion [medium, S]
- **Files:** the `setScene` wrapper (l.289), entrance code in `drawMenu` and `MenuScene` (l.317-323, 427-435), `ZA.ease`.
- **Change:**
  - Exits of 120-150 ms: fade plus a slide in the opposite direction.
  - Back enters from the left instead of replaying the forward entrance.
  - `ZA.calm = matchMedia('(prefers-reduced-motion: reduce)').matches` turns slides, scales and the marquee into fades.
- **Why:** Offset and delay create hierarchy ([S23]). Motion should answer user actions ([S2]). Incoherent motion is a tell ([S3]).
- **Verify:** Record 2 transitions. In DevTools, emulate reduced motion.

### R17. Copy consistency [low, S]
- **Files:** `ZA_DESC` (l.192-198), l.992, 1057, 1251, 1263; a `settingsItems` label wrapper (like the Difficulty fix at l.1644).
- **Change:** "Pokémon" in every display string; sentence case for settings labels.
- **Why:** Mixed spelling and case read as unreviewed generated copy.
- **Verify:** `rg "Pokemon"` finds no display strings.

### R18. Update the stale brief [medium, S]
- **Files:** `PRODUCT.md`.
- **Change:**
  - Brand Commitments: state the Z-A direction and that the fighting-game direction was rejected.
  - Capabilities: roster 971, Mega present, the arena list, adventure planned.
- **Why:** It still says the UI direction is "modern fighting game (SF6/Smash/Pokkén)". Agents and skills that read PRODUCT.md (Impeccable does) will steer back toward the rejected look.
- **Verify:** The user signs off on the wording.

### R19. Overlay cost [low-medium, S]
- **Files:** the glow sites (l.139, 403, 705, 1636); grey portraits (l.685, 792).
- **Change:**
  - Drop the generic glows (falls out of R1, R3 and R13).
  - Cache grey versions of portraits in a per-image canvas instead of setting `ctx.filter` every frame.
- **Verify:** DevTools Performance: `drawHUD` self-time at 1920×1080, before and after.

### Calibration backlog (needs a side-by-side first)
- **Body face.** The refs' body text ("Mystery Gift", "Whirlpool") reads as a bold condensed grotesque, not a rounded face. Try M PLUS 1 (the non-rounded sibling) or Barlow Semi Condensed 600 against those crops before changing anything.
- **Battle log.** A Z-A log on the right edge for word labels ("Super effective!", "Critical!"), keeping PokeArena's damage numbers. This changes the feel, so propose it to the user first.
- **Trainer stage.** The trainer picker and editor preview stages (flat sky + grass, `08`, `05`) need a designed backdrop. Coordinate with the trainer-customisation work.

---

## 6. Rubric: 40 checks to run against captures

### 6.1 How to run
1. **Captures.** Use the 21 screens of `reports/ui-audit` at 1920×1080, plus 1280×720 (and the 1536×864 harness default).
   - Take pad-active versions of 02, 03, 05 and a battle frame.
   - Capture one frame each of: countdown, multi-hit, RB wheel, choose-next and results.
2. **Pixel checks.** Run from the repo root:
   `python -I -c "import colorsys,sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');x,y=map(int,sys.argv[2:4]);r,g,b=im.getpixel((x,y));h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255);print('#%02x%02x%02x'%(r,g,b),round(h*360),round(s*100),round(v*100))" reports/ui-audit/02-menu.png 960 20`
   Compare against §2.3. Allow ±10 ΔE, because the refs are JPEG.
3. **Code checks.** `rg -c` for `shadowBlur`, `createLinearGradient`, `toUpperCase`, `rgba(` and `glow:` in `public/ui/za-theme.js`.
4. **Scoring.** PASS = 2, PARTIAL = 1, FAIL = 0. Report the total out of 80 and the score per category.
   **Release bar:** at least 64/80, and none of C1, C5, T1, L1, L7, A1 or P1 failing.

### 6.2 Checks (baseline 2026-12-23)

| ID | Check | Pass criterion / how to measure | Baseline | Evidence | Fix |
|---|---|---|---|---|---|
| **C1** | No decorative purple/indigo | No surface over 2% of the screen at H240-290 S > 35%, except type colours | FAIL | `02` BATTLE card `#5e45d3` | R3 |
| **C2** | Ground matches the refs | Menu ground hue 185-200, corners towards `#011633` | FAIL | `02` H203-215 | R3 |
| **C3** | One interaction accent, calibrated | The cursor/accent colour appears only on focus and the primary CTA; ΔE < 12 to `#b5d647` (cursor) or `#1fd9ff` (bars) | FAIL | `#7ff6ff` on rails, kickers, arrows, rings | R1 R3 |
| **C4** | Glow budget | At most 1 glowing element per frame outside splash text | PARTIAL | Menus: 1. Battle: up to 4 diamonds | R1 R4 |
| **C5** | HP colour is semantic for both sides | Both bars use the same green/yellow/red ramp | FAIL | Foe pink (l.742) | R4 |
| **C6** | No gradient-filled text | Big text is flat fill + outline (+ glow) | FAIL | `13`, `14` | R13 |
| **T1** | Display face matches the refs | Wide, upright, heavy caps on splash, headers and mode titles; no condensed italic | FAIL | `02`, `17`, `19` | R2 |
| **T2** | At most 2 families, each with one job | Count faces in the Network panel | PASS | mplus + Barlow | — |
| **T3** | Weight contrast | At least 2 weights on text-heavy screens; sentences in 400-500 | FAIL | All 800/700 | R6 |
| **T4** | Case and tracking policy | Proper case for names and moves; caps plus tracking only on headers, tabs, tags and splash | FAIL | `15` "LAPRAS", `03` lineup | R7 |
| **T5** | Legibility minimums | Must-read HUD text at least 18 px at 1080p, nothing under 12 px; at least 9 px at 1280×800 | PARTIAL | Slot numbers 12.8 px (8.5 px at 1280×800) | R15 |
| **T6** | Text over 3D has an outline or backplate | Visual | PASS | `text()` stroke | — |
| **L1** | One dominant primary action | Blur test: a single brightest CTA | FAIL | `03` FIGHT!, `07` | R9 |
| **L2** | No dead zones | Less than 45% bare ground between header and footer | FAIL | `04`, `09`, `11`, `12`, `07` | R10 |
| **L3** | The game's art is the hero | Mode, landing and loading screens lead with portraits, models, arenas or trainers; art may break the frame | PARTIAL | `02` clipped art; `12` none | R10 |
| **L4** | Nesting depth of 2 or less | No glass in glass, no card in card | PARTIAL | `06` panel > button > box | R12 |
| **L5** | Consistent chrome | Header top-left, description bottom-centre, one Back bottom-right on every screen ([S20]) | PARTIAL | `06` two Esc prompts; editor header differs | R11 |
| **L6** | Background never collides | Background decoration intersects no widget rect | FAIL | `04`, `09`, `06`, `12` | R10 |
| **L7** | Centre exclusivity in battle | At most one centre element at a time; the foe tag is never covered | FAIL | `13`, `14`, `16` | R13 R12 |
| **L8** | No KPI-tile summaries | Results show team state, not number tiles | FAIL | `19` | R14 |
| **S1** | Radius scale | At most 4 radius tokens visible per screen | FAIL | About 45 in code | R15 |
| **S2** | One depth cue per surface | Idle surfaces don't stack border + shadow + gradient | PARTIAL | Selection = fill + stroke + blur + scale | R1 |
| **S3** | Flat gauges | No gloss band or white rim on bars | FAIL | `zaBar` | R4 |
| **S4** | Glass is justified | Translucency only over 3D or art, or as Z-A light rows; never glass in glass | PARTIAL | `06`, `07` panels | R12 R15 |
| **S5** | Selection changes shape or fill | Selected = a different slab (white) plus the cursor, not only a brighter border | FAIL | Every list | R1 |
| **I1** | No emoji, one icon family per job | Scan plus visual | PASS | 0 emoji | — |
| **I2** | World glyphs over generic ones | Poké Ball, type, Mega symbol and items wherever a generic glyph stands in | PARTIAL | MEGA uses `gi-dna1`; `mega-symbol.png` exists | R12 |
| **I3** | No placeholder stages | 3D previews have a designed backdrop | FAIL | `08`, `05` | backlog |
| **M1** | Choreographed in **and** out | Entrance stagger 40-80 ms over 200-320 ms; exits at most 150 ms; Back reverses | PARTIAL | Entrances only | R16 |
| **M2** | Cursor travel | The focus indicator tweens between items (80-140 ms) | FAIL | Snaps | R1 |
| **M3** | Frame-rate independence | No per-frame lerp constants | FAIL | l.325, 493, 659, 741 | R8 |
| **M4** | Reduced motion respected | Slides and scales become fades when the OS asks | FAIL | No check | R16 |
| **A1** | Distinct cues per action class | Move, confirm, back, deny and tab each sound different | FAIL | One sample | R5 |
| **A2** | Same feedback from every input path | Mouse hover and click give the same cues as pad and keyboard navigation | FAIL | Hover silent | R5 |
| **A3** | No battle SFX reused in menus | | FAIL | Delete → `hitWeak`; GO! → `statUp` | R5 |
| **P1** | Glyphs match the active device only | Switch device; no inactive-device glyphs ([S21]) | PARTIAL | CopyScene l.974 | R11 |
| **P2** | Focus visual identical across devices | Hover and pad focus render the same | PARTIAL | Profile grid, editor | R1 |
| **P3** | Full state coverage | Hover, focus, **pressed**, disabled, loading, empty and error designed for every control type | PARTIAL | No pressed state | R1 |
| **W1** | Plain, consistent copy | No hype words; one spelling ("Pokémon"); one case style | PARTIAL | Hype: none. Spelling and case mixed | R17 |
| **W2** | Prompts are glyph + verb | At most 12 words per hint row; no instruction prose | FAIL | l.1176, 955, 1274 | R11 |

**Baseline score: 19/80.**
- PASS: T2, T6, I1.
- PARTIAL: C4, T5, L3, L4, L5, S2, S4, I2, M1, P1, P2, P3, W1.
- Everything else fails.

Most of the fails are about fidelity to Z-A, or about game-feel systems (sound, cursor, motion). The theme already avoids the loudest web-slop tells.

---

## 7. Don'ts
- Don't replace the Z-A direction with a new style. Every fix above moves the theme closer to the refs.
- Don't edit generated files. Override them from `za-theme.js`.
- Don't remove PokeArena's damage numbers without asking: they are part of the original game's feel. Restyle and dedupe them instead.
- Don't touch `TUNE.DMG_SCALE` or the pace of the fight.
- Don't ban things in the abstract. Cyan, caps headers and translucent tiles stay where the refs use them (§2.4).
- The house rules mean no downloads during research. New fonts or sounds (R2, R5) are added by whoever implements them: OFL fonts, or the user's own rips.

---

## 8. Reference images used
`tools/src/research/za-refs/`:
- `za_za-clubmenu.jpg` (Link Play menu)
- `za_tm.jpg` (rewards list)
- `za_battles.jpg` (battle HUD)
- `za_z-aclub.jpg` (Z-A Royale HUD)
- `za_battleclub-wildzone3.jpg` (RANKED BATTLE splash)
- `za_megaevolution.jpg`
- `za_battleclubitems.jpg`

---

## 9. Sources
- [S1] Anthropic, "Improving frontend design through Skills" (2025-11-12): https://claude.com/blog/improving-frontend-design-through-skills
- [S2] anthropics/skills, `frontend-design/SKILL.md`: https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
- [S3] febbhav, "signs-of-ai-design" field guide: https://github.com/febbhav/signs-of-ai-design
- [S4] The Fountain Institute, "7 Signs a UI Has Been Vibe Coded": https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui
- [S5] MakeUseOf, "The 6 telltale signs of a vibe-coded website" (2026-12-01): https://www.makeuseof.com/telltale-signs-of-vibe-coded-website/
- [S6] prg.sh, "Why Your AI Keeps Building the Same Purple Gradient Website" (2025-10-26): https://prg.sh/ramblings/Why-Your-AI-Keeps-Building-the-Same-Purple-Gradient-Website
- [S7] Codex Design, "AI UI design tells" (2026-11-21): https://codexdesign.io/guides/ai-ui-design-tells
- [S8] uxskill, "Why AI design defaults to rounded-2xl and soft shadows" (2026-05-29): https://uxskill.laithjunaidy.com/blog/ai-design-rounded-corners-shadows.html
- [S9] avoid-ai-design (scanner and 93-tell catalogue): https://github.com/funboy322/avoid-ai-design
- [S10] Impeccable README (anti-patterns): https://cdn.jsdelivr.net/npm/impeccable@2.3.2/README.repo.md
- [S11] DEV, "Why every AI-built website looks the same: blame Tailwind's indigo-500": https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p
- [S12] Nielsen Norman Group, the sparkles icon problem: https://www.nngroup.com/articles/ai-sparkles-icon-problem/
- [S13] The Paper Pilot, "Recognizing Vibe Coded Games" (2026): https://paperpilot.dev/garden/recognizing-vibe-coded-games
- [S14] Hobbias, "How to Make Your Vibe-Coded Roblox Game Not Look Vibe Coded" (2026-10-06): https://hobbias.com/resources/how-to-make-vibe-coded-roblox-game-not-look-vibe-coded
- [S15] Kotaku, Hashino on Persona / Metaphor menus (2024-10-07): https://kotaku.com/-metaphor-refantazio-persona-5-menu-ui-hashino-1851667088
- [S16] PlayStation LifeStyle, Atlus CEDEC 2017 UI talk (2017-11-13): https://www.playstationlifestyle.net/?p=615973
- [S17] Source Gaming, Sakurai's Famitsu column 515, "The aims of UI": https://sourcegaming.info/2016/11/24/the-aims-of-ui-sakurais-famitsu-column-vol-515/
- [S18] Morphic, game UI sound effects: https://morphic.com/resources/sounds/game-ui-sound-effects
- [S19] Xbox Accessibility Guideline 101, text display: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101
- [S20] Xbox Accessibility Guideline 112, UI navigation: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/112
- [S21] Steamworks, Steam Deck compatibility: https://partner.steamgames.com/doc/steamdeck/compat
- [S22] Game Accessibility Guidelines: https://gameaccessibilityguidelines.com/
- [S23] UX in Motion manifesto (Willenskomer), UX Magazine: https://uxmag.com/articles/creating-usability-with-motion-the-ux-in-motion-manifesto
- [S24] Scott Lembcke, "Improved lerp smoothing": https://howlingmoonsoftware.com/improved-lerp-smoothing/
- [S25] GDC Vault, "Juice It or Lose It" (Jonasson and Purho): https://gdcvault.com/play/1016487/
- [S26] Game Developer, UI design in video games (Fagerholt and Lorentzon's diegetic / non-diegetic / spatial / meta model): https://gamedeveloper.com/design/user-interface-design-in-video-games
