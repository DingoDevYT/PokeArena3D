# Implementation plan: one backlog for both lanes

Written 2026-12-24 against `0c8b6836` plus that day's working tree, while lane UI was building K1.0 and lane 3D was building S2.P0. Functions are named, not numbered, because both lanes are editing. Paths are repo-relative.

**What this merges**

| Doc | Role here |
|---|---|
| `docs/ui/VISUAL-PLAN.md` | **The authority for look and layout.** Its 11 packages (K1, K2, S2, H, F, P, E, B, M, S1, X) are adopted as they are: same function ownership (§3.2), same tokens (§1), same rules (§2), same definition of done (§4). It already merges `vibecoded-tells.md` and the six `visual-*.md` screen docs; those keep the detailed layouts and code sketches each item points to |
| `docs/ui/premium-game-ui.md` | Written after VISUAL-PLAN. Items A1-E3 fold into the visual package that owns each function |
| `docs/improve/ui-code-audit.md` | Code defects in `za-theme.js`. Folded into the owning visual package |
| `docs/improve/game-feel.md` | New packages G1, G2, G3; HUD parts folded into H |
| `docs/improve/audio-audit.md` | New packages AU1, AU2; the UI blip folded into K2 |
| `docs/improve/perf-audit.md` | New packages PF1, PF2; P0 in G1, P2/P4/P5/P12 in LD, P15 in H, P17 in S1 |
| `docs/improve/bug-audit.md` | New packages LD, DEV, NET; B01 in K2, B04 in E, B05 in G1, B08 in S1, B17 in PF2 |
| `docs/improve/flow-audit.md` | Every R-item folded into the screen package that owns its code (map in §8) |
| `docs/improve/wow-features.md` | In-scope items in G2 and G3; new modes are in §6 (not doing) |

**How to use this doc**
- §1 is the build order: one queue per lane, one package at a time per lane. §3 and §4 hold every package in that order.
- Each package lists what it owns, its items in build order, impact (H/M/L), effort (S ≤ 1 day, M 1-3 days, L more), how to verify it in the browser, and what it waits on.
- For a visual package, "Base" is VISUAL-PLAN's list (build it from the screen-doc sections named there). "Folded in" is what the other docs add; those items are written out in full, so nobody has to re-read the audits.
- Where docs disagree, §5 says what wins. §2 holds the rules every package follows.

---

## 0. Summary

- **The fight is where the big win is, so both lanes start there.**
  - Lane UI clears the centre of the screen and re-finishes the HUD (H.P0, H.P1).
  - Lane 3D makes every hit land (G1: local hitstop, one clean impact frame instead of a 15 Hz full-screen strobe, camera shake that no longer moves your aim, hit markers, rumble). It then fixes the sound (AU1: today every UI sound plays in the left ear, hits sound 94 ms late and the battle music fades out 90-129 s into a fight). Then come the moments players remember (G2: Poké Ball throws, the intro fly-over, the final-KO cinematic, the victory shot).
- **Then the screens around the fight:** the title is never black (F.P0); the kit and seams (K2, K1.1); pause and results (E); setup and loading (P); the menus (F, B, M).
- **Then perf** (PF1, PF2; the terrain bake and the sky draw order alone are worth an estimated 3-6 ms of GPU per frame on a GTX 1060-class card at 1080p) **and robustness** (DEV, NET).
- **Exceptions to that order**, each because a session can brick or something else waits on it:
  - B01 (any exception stops the game loop for good) rides in K2.
  - B04 (stuck keys after Alt+Tab) rides in E.P0; B05 (double Resume) is G1's first commit.
  - LD (wrong-arena title bouts, ghost bodies in live fights, endless loading, invisible fights) runs before G2 and F.P2, because both build on its arena registry.
- **10 new packages:** G1, AU1, LD, G2, G3, AU2, PF1, PF2 and DEV in lane 3D, NET in lane UI. Everything else folds into the 11 visual packages.

---

## 1. Build order

### 1.1 Lane UI (`public/ui/za-theme.js`, `za-theme.css`, `touch.js`, `index.html`, `src/ui/base.css`, icons)

| # | Package | Why it is here | Effort | Waits on |
|---|---|---|---|---|
| UI-1 | **K1.0** Kit: look (building now) + tail | Re-skins every screen at once | S left | none |
| UI-2 | **F.P0** The title is never black | The first screen anyone sees is black today (`01-title.png`) | S | K1.0 |
| UI-3 | **H.P0** Clear the battle centre | The most-seen screen; up to 8 floating words over your own Pokémon | M | K1.0 |
| UI-4 | **K2** Kit: seams, sound, data | Hides the HUD under pause and results; the UI sound language; the B01 safety net | M | H.P0 item 1 |
| UI-5 | **B.P0** Builder bugs | Nearest-neighbour portraits; the ⌫ glyph that leaves the screen | S | K1.0, K2 |
| UI-6 | **K1.1** Kit: components | Every later screen is built from them | L | K2 |
| UI-7 | **H.P1** HUD re-finish | On screen for every second of every fight | M | K1.1 |
| UI-8 | **P.P0** The fight starts clean | Every fight start; first-run defaults; offline loading can be left | S-M | K1.1 |
| UI-9 | **E.P0-P1** Pause fixes; results rebuilt | Every fight ends here; fight inputs stop leaking into menus | M-L | K1.1, G1 item 0 |
| UI-10 | **M.P0** Menu quick fixes | The online join code is lost on Esc; duplicate prompts | S | K1.0 |
| UI-11 | **F.P1** Link Play main menu | Every session; Quick battle | M | K1.1 |
| UI-12 | **P.P1-P2** Setup and Loading rebuilt | Every fight; how-to-fight on Loading | L | P.P0 |
| UI-13 | **H.P2-P3** Choose-next, match panel, KO beat, HUD polish | | M | H.P1, E.P0-P1 |
| UI-14 | **E.P2-P3** Pause rebuilt; settings inside the pause | | M | E.P0-P1 |
| UI-15 | **B.P1-P3** Teams and editor rebuilt | | L | B.P0 |
| UI-16 | **M.P1-P4** Online, Profile, Settings, Controls | | L | M.P0 |
| UI-17 | **P.P3** Intro overlay | Draws over lane 3D's intro | M | G2 |
| UI-18 | **F.P2-P3** Attract splash; Credits | Needs the arena registry and the aerial camera | M-L | LD, S2.P1-P3 |
| UI-19 | **NET** Online and saved-data robustness | Robustness goes last | M | K2, E.P0-P1, M.P1-P4 |
| UI-20 | **K1.2** Fonts | Blocked on the user's OK; jumps the queue the moment it comes | S | user |
| UI-21 | **X** Cleanup and the final rubric | Last | S-M | all |

### 1.2 Lane 3D (`src/*`, plus the `tools/` scripts a package names)

| # | Package | Why it is here | Effort | Waits on |
|---|---|---|---|---|
| 3D-1 | **S2.P0** Battle view: unblock the lens (building now) | Your own trainer and tree canopies sit between the camera and your Pokémon | M | none |
| 3D-2 | **G1** Hits that land | The biggest feel win: every hit, every fight | L | S2.P0 |
| 3D-3 | **AU1** Audio engine: fix the mix | The audible half of G1; broken in every fight today | M-L | K2 (soft) |
| 3D-4 | **LD** Loads you can trust | Visible breakage on the title and at fight start; G2 and F.P2 build on it | M-L | G1 |
| 3D-5 | **S2.P1-P3** Battle view: crosshair, lock-on, aerial, winner framing | G2 uses the aerial; E uses the winner framing | M | G1 |
| 3D-6 | **G2** Big moments: balls, intro, final KO, victory | The "way cooler" package | L | LD, S2.P1-P3 |
| 3D-7 | **G3** The world reacts | Effect lights, cover that shatters, weather you can see | M-L | G1, LD |
| 3D-8 | **S1** 3D stage | The builder and the trainer picker use it | S-M | none |
| 3D-9 | **AU2** Music flow and battle cues | Crossfades, ducks, stingers, clash and charge sounds | M | AU1, G2 |
| 3D-10 | **PF1** Perf: cheap wins | Perf after polish | M | G1 (`?perf`) |
| 3D-11 | **PF2** Perf: the big ones | | L | PF1 |
| 3D-12 | **DEV** Input and device hardening | Robustness goes last | S-M | none |

### 1.3 Approximate alignment

Durations vary, so this is a guide to which packages tend to meet, not a schedule.

| Wave | Lane UI | Lane 3D |
|---|---|---|
| 1 | K1.0, F.P0, H.P0 | S2.P0 |
| 2 | K2, B.P0, K1.1 | G1 |
| 3 | H.P1, P.P0, E.P0-P1 | AU1, LD |
| 4 | M.P0, F.P1, P.P1-P2 | S2.P1-P3, G2 |
| 5 | H.P2-P3, E.P2-P3, B.P1-P3 | G3, S1 |
| 6 | M.P1-P4, P.P3, F.P2-P3 | AU2, PF1 |
| 7 | NET, K1.2 (when OK'd), X | PF2, DEV |

### 1.4 Contracts between the lanes

Every cross-lane read is guarded (`typeof x !== 'undefined'`, `window.X ?? fallback`), so either side can land first.

| Contract | Written by | Read by | Fallback until it lands |
|---|---|---|---|
| `window.ZA` tokens | K1.0 (done) | S2.P1-P3, G1, G2, G3 | Literal values |
| `window.ZA_HUDK` (HUD fade 0-1) | K2 | S2.P0 pause hold (done) | Paused is enough |
| `window.ZA_CINE` (0-1) | G2 | K2's fade wrapper | 0 |
| `window.OPTS` + `zaOpt` / `zaSetOpt` | K2 (declared in `src/game/globals.d.ts` by G1) | G1, G3, PF1, AU1, M.P1-P4 | Defaults in each reader |
| `ZA_CTL` / `zaControlRows(device)` | K2 | P.P1-P2, H.P2-P3, E.P2-P3, M.P1-P4 | Today's inline Controls rows |
| `zaGateFight()`, `ZA.chooseGate` | K2 / E.P0-P1 | E, H.P2-P3 | Today's behaviour |
| `B.jx` juice event log (sim, synced) | G1 | H.P2-P3 (DODGE stamp), E.P0-P1 (MVP), AU2 (ducks) | Feature omitted |
| `B.ko` final-KO hold (sim, synced) | G2 | AU2 | No KO duck |
| `R3D.battle.intro = { phase, t, len }` | G2 | P.P3 | No intro overlay |
| `R3D.hudSeat`, `R3D.flashK` | S2.P1-P3 | H.P1 | 0.34 and 0 |
| `camera.aerial()`, `camera.offsetLook()` | S2.P1-P3 | G2, F.P2-P3, E.P2-P3 | No splash camera; centred winner |
| `AUDIO.ac`, `ZS.bus` (one AudioContext, one UI bus) | K2 | AU1 adopts both | AU1 creates them |
| `AUDIO.fx`, `AUDIO.duck`, `AUDIO.locked` | AU1 | G2, G3, F.P1 | `AUDIO.play`; no duck; no hint |
| `R3D.showcase(…, type)`, `R3D.trainerReact` | S1 | B.P1-P3, M.P1-P4 | Today's stage |
| `R3D.setQuality`, `R3D.fps` | PF1 | M.P1-P4 | Row hidden |
| `window.R3D_ERROR`, `window.R3D_LOST` | DEV | NET | No message |
| `B.sides[i].tr3d` | NET | DEV `trainerFor` | Today's pick |
| `EditScene(ti, back)` | B.P1-P3 | P.P1-P2, E.P0-P1 | Opens Teams |
| `SettingsScene.items`, `zaSetCard` | M.P1-P4 | E.P2-P3 | `settingsItems()` |
| `zaKeyboardOpen` | M.P1-P4 | B.P1-P3, NET | `window.prompt` stays on pad |
| `ZA.prev` (scene the current one was opened from) | K1.1 | B.P1-P3 | Back goes to the menu |
| `ZIS.foeK` | P.P0 | H | 1 |

---

## 2. Rules for every package

### 2.1 House rules
- **Generated files are never edited by hand.** Change the importer's patch list, or override from `za-theme.js` / `src/`:
  - `tools/import-ui.mjs` writes `public/ui/core.js`, `render.js`, `ui.js`, `teambuilder.js`, `online.js` (patched copies of the 2D game), `world3d.js`, `portraits.js`, `sprites.js` and `trainer-avatars.js`. It also copies `public/ui/ui-icons.js`, `item-icons.js` (with their images) and `public/assets/music/pmdo-shop.ogg`.
  - `tools/import-sim.mjs` writes `public/sim/battle.js` and `netsync.js` from the patch modules `tools/sim-*.mjs`. Each anchor must match exactly once; the importer throws otherwise.
  - `tools/import-assets.mjs` copies `public/sim/dex.js`, `move-behaviour.js`, `vfx.js` and `sfx.js`, and writes `public/sim/sprites.js`.
  - `tools/sync-arenas-ui.mjs` rewrites only the `ARENAS` and `TRAINERS` lines of `public/ui/world3d.js`. Use it for arena and trainer data changes instead of a full UI import.
  - After running any importer, `git diff --stat public/` must show only the files the package meant to change. The 2D source can drift.
  - Hand-written: `public/ui/za-theme.js`, `za-theme.css`, `touch.js` (no importer writes it), `public/sim/custom-species.js` and everything in `src/`.
- `TUNE.DMG_SCALE` (0.5, `tools/sim-damage.mjs`) is not touched. `sim-damage.mjs` stays the last damage patch; new sim patches (G1, G2) only add logging, hitstop, the input buffer and the KO hold.
- The Legends Z-A direction is fixed: build only from VISUAL-PLAN's tokens and kit and the refs in `tools/src/research/za-refs/`. No new style.
- No downloads without the user's OK (fonts, rips, vendored libraries). Copying files from the user's own 2D project (the `PA` path in `tools/import-sim.mjs`) is not a download.
- Never open `KIE AI - API KEY.txt`. No absolute paths into the user's home folder, and not the user's name, in repo files.
- Site budget: under 1 GB on GitHub Pages (about 720 MB today). A package that adds bytes says how many and re-runs `tools/deploy-ignore.mjs`.

### 2.2 Working in parallel
- **Lane UI** follows VISUAL-PLAN §3.4 unchanged:
  - one banner section per package, at the place §3.2 gives;
  - edit only your own functions;
  - extend `ZA_DESC`, `ZA_HEAD`, `ZK` and `ZI.preload` with `Object.assign` / `push` in your own section;
  - one override per global, edited in place;
  - K2's `SEAMS` section stays last in the file. NET's section sits immediately before it.
- **Lane 3D**: several packages edit `battle3d.ts`, `camera.ts`, `arenas/kit.ts`, `vfx.ts`, `mon.ts` and `renderer.ts`. That is safe because the lane runs one package at a time, in the order of §1.2. Each package names the functions it changes, and "shared" marks a file an earlier package also edits.
- **Phases.** A visual package's phases are scheduled separately where the order needs it (VISUAL-PLAN §3.3: each P0 is usable on its own). Ownership never changes.

### 2.3 Verification kit (used by every "Verify" below)
- **Dev server.** Use the user's own server (usually port 5192) or the `tools/src/snap` mirror. Never start a second Vite in the repo folder.
- **Hidden browser pane.** requestAnimationFrame stalls there, so stub `frame` and step it by hand, advancing `renderer._nodes.nodeFrame` before each step (`Battle3D.frame()` does the same).
  - `B`, `NET` and `SCENE` are bare names, not `window` properties.
- **Captures.**
  - 1536×864 (the user's 1080p screen at 125%), 1920×1080 and 1280×720, plus one phone landscape size (844×390 or 667×375);
  - keyboard and pad;
  - for motion, `?uislow=4` once K1 has the clock.
- **Shader builds.** Wrap `renderer._nodes._createNodeBuilder` and count the builds: 0 after GO! in a 6v6 fight. Once G1 lands, `?perf` shows the count.
- **Sim patches.**
  - `node tools/sim-check.mjs 20`: 0 errors, and the same seconds per KO;
  - `node tools/balance-check.mjs` where a patch could touch balance.
- **Polish rule** (from the project's history). Render many cases side by side and fix outliers with a rule that holds for all of them, never a per-case hack. The cases: light and heavy Pokémon, both teams, desktop first, then a phone.

---

## 3. Lane UI packages, in build order

### UI-1 · K1.0 · Kit: look (building now)
- **Impact** H · **Effort** S for what is left · **Waits on** none
- **Owns** VISUAL-PLAN §3.2 row K1:
  - `ZA`, `ZI`, `ZK`, `zaKeyFace`, `icon`, the colour maps, `zaRR`, `rrect`, `zaGlass`, `zaDiamond`, `text`, `zaSplash`, `ZA_HEAD`, `zaHeader`;
  - the grounds, `ZA_DESC`, `hint`, `backButton`, `dangerButton`, `hudChip`, `panel`, `avatarTile`, `portraitTile`, `zaMiniBall`, `zaBallMark`;
  - `zaC`, the `setScene` wrapper, `zaBusy`, `drawMenu`, `ctxW`, `zaName`, `zaYouName`, `zaBtn`, `zaToast`, `zaWrap`, and the KIT section;
  - in `za-theme.css`, the `@font-face` block and the `html` background; `src/ui/base.css`; the font preload in `index.html`;
  - `tools/src/icons-src/build-icons.mjs` and `public/assets/ui/icons/`.
- **Base** (VISUAL-PLAN K1.0):
  - tokens and `window.ZA` (done); `zaFrame`, the easings, `ZA.calm` (done);
  - the grounds (`zaBuildBg`, `zaBg`, `bgFill`) and the CSS first paint;
  - `zaHeader`, `zaDesc`, the kit `backButton`, `zaPrompts`; `hint()` re-skinned into the prompt slot;
  - `drawMenu` → `zaRow` + `zaPrimaryBar` + `zaCursor` + `zaSlabPath` + `zaFit`, with no scale and no per-frame lerp;
  - `zaGlass` without glow or border; `zaBtn` as an option row; faces through `ZA.fD/fB/fBR`; `zaName` in proper case;
  - the STYLE SPEC comment.
- **Tail.** Add these to K1.0 if it has not merged yet; otherwise they are K1.1's first commits. premium-game-ui asks for them before new call sites multiply.
  1. **One UI clock** (premium A1).
     - `ZA.now()` advances by at most 50 ms per frame, the same clamp `frame()` gives the sim. `ZA.tick()` advances it; `ZA.step(ms)` and `ZA.frozen` give the harness a fake clock; `?uislow=N` slows UI time N×.
     - The STYLE SPEC "units" line becomes "every UI clock reads `ZA.now()`".
     - Wall time stays only for network timeouts, the `zaBusy` CSS spinner and Web Audio scheduling.
  2. **Crisp at rest** (premium C1).
     - `ZA.px(v) = Math.round(v * DPR) / DPR` and `ZA.lw(w) = Math.max(1, Math.round(w * DPR)) / DPR`.
     - Snap static geometry once its entrance has finished: the `zaDesc` hairlines, the `zaHeader` text anchor, `zaRow` and `zaSlabPath` rects, Back's lime bar, `zaPrimaryBar`.
     - Followers snap to their target when they are within 0.25 / DPR of it.
- **Verify in the browser**
  - VISUAL-PLAN §4.1 steps 1-6 on Menu, Setup, Settings and Teams at the three sizes, with keyboard and with a pad.
  - `rg -n "shadowBlur|glow:|toUpperCase|#7ff6ff"` over K1's functions.
  - A device-pixel crop of the y 754 hairline at DPR 1.25 has at most one row of intermediate intensity.
  - Two consecutive frames of a static screen are pixel-identical (no shimmer).

### UI-2 · F.P0 · The title is never black
- **Impact** H · **Effort** S · **Waits on** K1.0
- **Owns** VISUAL-PLAN row F: `TitleScene`, `zaCard` (calling the kit's `zaArtCard`), `MenuScene`, `ZA_CREDITS`, `CreditsScene`, and the FRONT section. It also owns the new `#boot` element in `index.html` and its rules in `src/ui/base.css`; K1 keeps the font preload and the `html` background.
- **Items**
  1. **The title is never black** (visual-front §3d.1-2).
     - In `TitleScene.draw`, paint the transition fade right after the scene layer, before the gradients, logo and prompt.
     - While the fade holds at full (`mode === 'out'`, the next pair not loaded), paint `bgFill()` (the ground), never flat black. The logo and the prompt always sit above every fade.
  2. **Edge-triggered start** (T4). The title acts only on a press that began on the title, so a mouse click on the main menu's Back lands on the Title and stays there.
  3. **No violet.** The BATTLE card's violet `#6a4be0 → #2a2c9a` becomes the unlit/lit pair (`darkA → darkB` / `litA → litB`).
  4. **Boot splash** (flow R9).
     - `<div id="boot">`: "POKEARENA 3D" in the display face and a CSS spinner in `cue`, on the list-ground colours.
     - F's section removes it on the first frame where `SCENE` exists, using a 50 ms poller that clears itself. It does not override `window.BOOT`: NET owns the only `BOOT` wrapper.
     - If 3D fails, the splash stays up instead of a black page; DEV later writes the reason into it.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Title: frame 1 after boot shows the ground, the logo and the prompt, with under 5% of pixels darker than L* 5.
  - Reload under DevTools "Slow 4G", capturing every 100 ms for 5 s: no all-black or all-white frame.
  - Click Back on the main menu: the Title stays. Click again: the menu opens.
  - Rubric C1: no surface over 2% of the menu at H240-290 with S > 35%.

### UI-3 · H.P0 · Clear the battle centre
- **Impact** H · **Effort** M · **Waits on** K1.0 · **Unblocks** K2 (its fade wrapper needs item 1)
- **Owns** VISUAL-PLAN row H:
  - `zaHudS`, `zaRing2`, `zaClock`, `zaClampScreen`, `drawHUD`, `drawSideHUD`;
  - `zaChooseNext` (carved by K2);
  - the live branch of `drawBattleOverlay`, the `drawWheel` override, and the HUD section.
- **Items**
  1. **Alpha multiplies** (ui-code #1, rule R1). This is the first commit, because K2's merged fade wrapper depends on it.
     - At the top of `drawHUD`: `const A0 = ctx.globalAlpha`.
     - Every `ctx.globalAlpha = x` becomes `A0 * x`, every `= 1` becomes `= A0`, and inside `save()`d blocks use `*=`.
     - Today the Mega fade fades only the left card: the palette, rings, foe tag and banners pop.
  2. **The live `drawBattleOverlay` override** (visual-hud §4d.1-3; routing table §2.6).
     - **Damage numbers** anchor to the HP bar they change: yours to the right of your HP numbers at 0.85×, the foe's at the right end of its bar. At most 2 per anchor; a merge re-pops.
     - **Number colours** come from VISUAL-PLAN §1.2: normal `#fff`; super effective `#ffb36b`; crit `#ffd447`, +30%, tilted −8°; not very effective `#b9cfe6` at 85%; heal `#7cf0a4`; poison `#d8a6ff`; burn `#ffb27a`; other `#e6e6e6`.
     - **Words go to a Z-A log at the right edge**: super effective, not very effective, critical, no effect, status, stat changes and the misc strings in the §2.6 table.
       - At most 3 rows, newest at the bottom, on the `strip` slab, in `ZABodyR` 19u sentence case, with the defender's side-colour block.
       - Rows live 3.0 s; a repeat within 1 s refreshes its row.
       - "X used Y!" is not logged (O25).
     - "Dodged!" and "CLASH!" become a 0.8 s stamp in that side's banner slot.
     - `zaDemoFloats` gives the title demo numbers only. Drop the `B.floats` splice in `TitleScene.draw` (O5).
  3. **Newest-only banners** (`zaCallBanner`).
     - One banner per side. It opens from 20% to 100% width in 140 ms, with no lifetime bar; a newer one replaces it in 100 ms.
     - Field callouts (weather, terrain) go to the log with their glyph.
  4. **`_zaPosPad`.** On a pad the rhombi sit at the real button positions: A bottom, B right, X left, Y top.
- **Verify in the browser**
  - The VISUAL-PLAN §4.2 Battle HUD "Centre" check over a 60 s CPU fight, captured every 2 s: inside VW/2 ± 260u × VH/2 ± 200u, only the foe block, two banners and the prompt. At most 2 numbers per anchor, 3 log rows and 1 banner per side.
  - The alpha test from ui-code §2.1: draw the HUD at 30% from the console and everything is at 30%. Mega Evolve: the whole HUD fades over 0.25 s and returns over 0.45 s.
  - On a pad, the bottom button fires the bottom rhombus.

### UI-4 · K2 · Kit: seams, sound, data
- **Impact** H · **Effort** M · **Waits on** H.P0 item 1, K1.0
- **Owns** VISUAL-PLAN row K2: the `BattleScene` wrapper, the countdown chain, the HUD fade wrapper, the `drawBattleOverlay` guard, the `uiBlip` and `resolveHot` overrides, `ZA_CTL`, the `SEAMS` section (kept last) and the `#view3d` block in `za-theme.css`. New in SEAMS: the `frame()` guard, the one `INPUT.poll` hook chain, a `navigator.getGamepads` filter, `window.OPTS`.
- **Base** (VISUAL-PLAN K2)
  1. **Carve the `BattleScene` wrapper** into hooks placed in their owners' regions, with the wrapper's draw order exactly as VISUAL-PLAN §3.2 sketches:
     - `zaChooseNext` → H;
     - `zaPause`, `zaResults`, `zaBattleUpdate` → E;
     - `zaIntro` → P, calling `zaCountdown` until P lands.
  2. **Countdown out of the HUD.** Remove the countdown chain inside `drawHUD`; `zaIntro` draws above the HUD, outside the Mega fade (O22).
  3. **One merged HUD fade wrapper** (§3.2 sketch).
     - The HUD is out under Mega, pause, over, `ZA_CINE > 0.5` or `cd > 2`.
     - It publishes `window.ZA_HUDK` (S2.P0's pause hold reads it) and `ZA.hudT0`.
  4. **`drawBattleOverlay` guard.** Under `B.paused || B.over` it draws with an empty `B.floats`.
  5. **`#view3d.za-hold` / `.za-out`**, with `zaHold` and `zaV3`. The `setScene` wrapper clears both classes (VISUAL-PLAN assigns this edit to K2).
  6. **`zaSfx(kind, n, opts)`** with the §1.8 kinds and the `uiBlip` override (§1.8 table).
  7. **`ZA_CTL` and `zaControlRows(device)`**: one controls table (visual-menus §7c).
- **Folded in**
  8. **UI sounds on Web Audio** (premium B1, audio-audit F1/F2).
     - Decode `MOVE_SFX.generic.uiBlip` once into an `AudioBuffer`. **Sum its channels to mono**: the file is left-channel only, which is why every UI sound plays in the left ear today. Start each play at the first sample above −48 dBFS.
     - Graph: `AudioBufferSourceNode` → gain (`vol × AUDIO.vol.sfx`) → `ZS.bus` (the UI bus) → destination.
     - Share `AUDIO.ac`; create it with `latencyHint: 'interactive'` if absent. AU1 adopts both the context and the bus later.
     - Schedule on `ac.currentTime`: the confirm pair at t and t + 0.06, the countdown ticks, the GO pair.
     - Variation: hover and move at rate × (1 ± 0.03), never the same rate twice in a row.
     - Voices: at most 4 per kind; a 5th steals the oldest with a 10 ms fade. One sound per kind per 16 ms.
     - `zaSfx(kind, n, { at })` takes a delay in ms (premium B3).
     - Resume the context on the first `pointerdown` or `keydown`.
     - Fallback: `AUDIO.play` until the buffer is decoded, and on `file://`.
  9. **Battle blips pass through** (audio-audit F7, §7.6). The `uiBlip` override maps only UI calls to kinds; these 9 sim signatures go to the original `uiBlip` untouched, and AU1 maps them later:
     - dodge (520, 0.04, triangle); full charge (990, 0.08, square);
     - clash ticks (len 0.05, square, vol 0.05);
     - rock destroyed (90, 0.12, sawtooth); Stealth Rock (140, 0.08, square);
     - move without a sound (300-399, 0.06, square);
     - Mega (330, 0.35) and (880, 0.25); swap refused (160, no length).
  10. **`resolveHot` override** (§1.8, premium A4).
      - A hover tick when the mouse enters a new clickable (at least 50 ms apart).
      - While `INPUT.usingPad`: `cv.style.cursor = 'none'`.
      - Clickables keep the arrow cursor, never the web hand.
      - Expose `zaSfx('move')` for the packages that tick on focus changes (ui-code #23).
  11. **One `INPUT.poll` hook chain**, in this order:
      - `ZA.tick()` (premium A1);
      - the `NAV` repeat curve and stick hysteresis (premium A3; code in premium §A3):
        - delay 300 ms, then repeats 90 ms apart up to the 4th, 65 ms apart up to the 10th, then 50 ms;
        - stick: radial dead zone 0.25, engage at 0.55, release at 0.35, main axis at least 1.3× the other;
        - sets `INPUT.menuFresh` and `INPUT.menuRep`;
      - the `ZA.lastIn` stamp (premium A2);
      - the fight gate (ui-code #2): `zaGateFight()` clears M1-M4, DODGE and MEGA, this frame and after, until every fight button is up.
  12. **Phantom pads** (bug-audit B13, UI half).
      - A `navigator.getGamepads` filter returns a Proxy per pad: `axes` are rebased against a baseline taken the first time the pad is seen, so an axis counts only once it moves more than 0.3 from rest. A non-standard pad counts only after a button press.
      - Every other property passes through, so `vibrationActuator` still works for G1's rumble.
      - On `gamepaddisconnected` with no pads left, set `INPUT.usingPad = false`.
  13. **Back to the mouse** (premium A4, ui-code #8). At least 8 CSS px of mouse travel within 150 ms sets `INPUT.usingPad = false`, but not under pointer lock and not in a live fight. It needs item 12 first, or a resting axis ping-pongs the device.
  14. **`frame()` guard** (bug-audit B01).
      - Wrap `frame` in try/catch. On a throw: `console.error`, then `zaToast('Something went wrong - recovered (see console)')`, `ctx.reset()` (or `restore()`), clear `MOUSE.hit`, `MOUSE.hitR` and `MOUSE.wheel`, and keep the rAF chain alive.
      - After 20 consecutive throws in a fight: `netLeave('The match hit an error.')` online, `setScene(MenuScene)` offline.
      - Log `unhandledrejection`. Call `zaToastDraw()` once per frame here, so toasts show on every screen.
      - `?strict` rethrows, for development.
      - After the scene draws, call `window.zaSysDraw?.()` (NET draws system overlays there).
  15. **`window.OPTS`** (flow §5 plumbing).
      - `window.OPTS = Object.assign({ fov: 62, camZoom: 1, stickSens: 1, lockMode: 'toggle', shake: 1, flash: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full', rumble: true, hudScale: 1, intro: 'full', lights: 4, gfx: 'auto', fps: false, muteBg: true }, STORE.get('opts', {}))`.
      - `zaOpt(k)` and `zaSetOpt(k, v)` write through to `STORE`. Lane 3D reads `window.OPTS?.x ?? default`.
  16. **`ZA_CTL` additions** (flow R4.5): the rows "Zoom" (mouse wheel / D-pad up-down) and "Show controls" (H / View).
- **Verify in the browser**
  - VISUAL-PLAN §4.1 step 8: hover, move, confirm, back and deny are audible and distinct, and give the same sequence from the mouse and the pad. On headphones they are centred.
  - Sweep the mouse over 12 rows in 0.6 s: 12 ticks.
  - The `NAV` log while holding Down for 1.5 s: steps at 0, 300, 390, 480, 570, 635, 700, 765, 830, 895 and 960 ms, then every 50 ms. A stick held at 0.5 gives no step.
  - The B13 phantom stub (`navigator.getGamepads = () => [{ id: 'phantom', index: 0, connected: true, mapping: '', axes: [0, 0, -1, -1], buttons: [] }]`) before K2's filter installs: menus still take the mouse.
  - The B01 repro `R3D.battle.draw = () => { throw new Error('boom') }`: the game keeps running and shows the toast.
  - The fight-gate QA steps in ui-code §2.2.
  - Pause and results: no HUD, float or foe-tag pixels.

### UI-5 · B.P0 · Builder: the bugs a player sees
- **Impact** H · **Effort** S · **Waits on** K1.0, K2 (`zaSfx`; falls back to `uiBlip`)
- **Owns** VISUAL-PLAN row B: `TeamsScene`, `CopyScene`, `EditScene`, `zaEditDraw` (→ `zaEditDrawC` + the new desktop draw), the pickers, and the BUILDER section.
- **Base** (VISUAL-PLAN B.P0 = visual-builder §2.6)
  1. **B1** — an `itemIcon` override that restores `imageSmoothingEnabled`, so party portraits 2-6 stop drawing nearest-neighbour. Item sprites draw at whole device pixels.
  2. **B2** — `ZK.key_delete = ['key', 'DEL', null, 1.6]`, extended in B's own section. Today the glyph is ⌫, and Backspace is Back.
  3. **B3** — clip the preview hole: `ctx.save(); zaRR(mx, bodyY, mw, pvh, 14); ctx.clip(); R3D.showcase(…); ctx.restore();`. Frame the model at ×1.3.
  4. **B4** — `zaTypeChip`: ink on the chip and the type colour only on a square, never text on a type colour.
  5. **B5** — no trash control while `teams.length < 2`.
  6. **B6** — team names ellipsized by width with `zaFit`, not cut at 17 characters.
- **Folded in**
  7. **Disabled ▲▼ block the click** (ui-code #4). The editor's disabled ▲ and ▼ register a blocking hot rect that plays `deny`, so clicking Move 1's ▲ no longer opens the Move picker.
  8. **Sorting and filtering from the keyboard** (ui-code #16). `SearchList` passes an `extra` to `zaPickKeys`: Tab / Shift+Tab steps the type filter, `]` the next sort column, `[` reverses the current one. All three show as prompts.
  9. **Removing a Pokémon arms first** (ui-code #12).
     - In `EditScene`, the first X, Delete or trash click arms the slot (coral), and the message line reads "Press X again to remove Pikachu.". The second removes it; any move, Esc or B disarms.
     - `TeamsScene.update` gets `if (this.st.del >= 0 && backHit()) { this.st.del = -1; return; }` before its Back check.
  10. **Navigation ticks** (ui-code #23). `zaSfx('move')` when `sel`, `slot` or `f` changes in `EditScene`, `SpeciesPicker` and `SearchList`.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Team editor: `ctx.imageSmoothingEnabled === true` at the end of the draw, and smooth portraits in a zoomed 1536×864 crop.
  - The preview's four corners show no 3D pixels outside the frame.
  - No text sits on a type colour.
  - One team: no trash. A 24-character name: ellipsized by width.
  - Keyboard only, in the MOVE picker: Tab steps TYPE, `]` cycles TYPE, NAME, CATEGORY, POWER, COOLDOWN, and `[` flips the caret.
  - X arms and X removes; arm then Esc stays in the editor.

### UI-6 · K1.1 · Kit: components
- **Impact** H · **Effort** L · **Waits on** K2 (`ZA.lastIn`, the `NAV` flags, `zaSfx`)
- **Owns** K1's functions (as UI-1) and the KIT section.
- **Base** (VISUAL-PLAN K1.1)
  - `zaVisit`, `zaExit`, `zaMenuGo`, with `ZA.dir` and `ZA.visitDir`.
  - The other `zaRow` kinds: keys, meter, toggle, armed, dis, dim.
  - `zaPennant`, `zaTabs` (+ keys), `zaCues`, `zaDt`, `zaMix`, `zaCover`, `zaPastel`, `zaMeter`, `zaToggle`.
  - `zaInfoCard` (+ `over3d`), `zaArtCard`, `zaLinkTile`, `zaSideSlab`.
  - `zaBust`, `zaBustSrc`, `zaBustBlank`, `ZA_FACE`, `ZA_BUST`.
  - `zaHollowText`, `zaMarquee`, `zaShutter`.
  - `zaPortraitAs`, `zaPing`, `zaTypeDeep`, `zaHpCol`, `zaMsgLine`.
  - `zaWrap(s, x, y, w, font, lead, maxLines, color)` with an ellipsis.
  - The `ZK` additions and the `'mouse'` kind.
  - The §1.9 icons: 27 bold and 23 fill, plus the fill copy step in `build-icons.mjs` and `ZI.preload`.
- **Folded in** (all in K1's own functions)
  1. The K1.0 tail (A1 clock, C1 snapping), if K1.0 merged without it.
  2. **`zaHurry(st)`** (premium A2). The first nav, confirm, back, click or wheel during an entrance compresses the rest of it into 80 ms, and the input still acts in that frame. Hover does not count.
  3. **A `runMenu` override** (premium A3, ui-code #9).
     - Wrap only on `INPUT.menuFresh`. A held repeat that reaches an end stops there with one bump: a 4u nudge for 120 ms and `zaSfx('move')` at rate 0.8, vol 0.2.
     - The same override routes primary and forward rows through `zaPress(state, fn)`: it sets `state._press`, fires `fn` 110 ms later, and ignores further confirms while one is pending.
  4. **Re-bake when fonts arrive** (premium C2). `ZA.fontGen` increments on `document.fonts` `loadingdone`; `zaHollowText`, `zaBuildBg` and the width cache key on it.
  5. **The latest input wins** (premium D1, override O27).
     - A press during a value swap skips the rest of the out-phase; never more than 2 values on screen.
     - The slab and cursor cut on jumps of more than 2 rows.
     - Hover comes in over 60 ms and leaves over 160 ms.
     - `zaDesc` fades new text in over 120 ms with a 6u rise; the old text goes at once.
     - A second tab press retargets the underline from where it is.
  6. **Pressed states** (premium D2, O30).
     - `ZA_PRESS` (glyph → held input) is read once inside the `icon()` override and passed to `zaKeyFace(…, pressed)`: key caps drop 0.08h onto their lip, pad discs scale to 0.92 and darken 12%, mouse glyphs fill the pressed button in `accent`.
     - Back's lime bar grows 12u when Back fires. The chevron thrusts 8u on confirm. The primary bar's glyph presses during the 110 ms before its action.
  7. **`zaStagger(i, cols, rows, step = 30, budget = 240)`** (premium D3): an anti-diagonal wave, nothing later than 240 ms.
  8. **The header comes from what you chose** (premium D4). `ZA.handoff` is read in `zaHeader`: on forward entries the header travels from the chosen label to (96, 55) over 260 ms, one label per frame.
  9. **`zaWheel(items, st, xAxis, yFocus, pitch, drawRow)`** (premium D5, O29; default yes for the pickers, premium Q1).
     - Slope 0.2. A pinned focus slot for pad and keys; the mouse does not pin.
     - The selected row is 1.14 pitch tall, with its neighbours pushed 0.3 pitch away.
     - Alpha ±1 1.0, ±2 0.7, ±3 0.35, ±4 0.1. A 2u rail at 45% white.
  10. **Disabled blocks** (ui-code #4, rule R2). `zaBtn` registers a blocking hot rect that plays `deny` when disabled. Amend VISUAL-PLAN §2.4 to match.
  11. **`drawMenu` scrolls on desktop too** (ui-code #5).
      - `bottom = state.maxY ?? F.Y(720)`, with the phone branch's offset follow and clamp.
      - `wheelAll` scrolls rows without `cycle`. ▲▼ `zaCues` show while anything is out of view.
  12. **One unit** (ui-code #6, rule R3): in `drawMenu`, `u = C ? 0.62 : Math.min(zaFrame().u, s)`.
  13. **Wheel convention** (ui-code #7, rule R4).
      - Never wheel a toggle; one step per 90 ms using `Math.sign` only.
      - Meters: wheel up raises. Lists: wheel down goes to the next item.
  14. **Back's real width** (ui-code #10). `zaBackW(label)` is shared by `backButton`, `hint` and `zaPrompts`, and the prompts end at `min(F.X(1488) − 170u, backLeft − 24u)`.
  15. **One white slab per screen** (ui-code #11). `zaBtn({ on })` draws lit (`litA → litB` at 0.92, white label); a new `o.focus` draws the white slab.
  16. **Measure once** (ui-code #17, rule R5).
      - `zaW(s, font, track)`: a width cache cleared at 4000 entries and on `ZA.fontGen`.
      - `zaFit` binary-searches through it; `zaWrap` caches its line breaks; `zaFrame` is cached per (VW, VH).
  17. **Bake what doesn't change** (ui-code #18, rule R6).
      - `zaHeader` is baked into an offscreen canvas per (title, icon, u, DPR), so menus have 0 live blurs.
      - `zaPortraitAs(im, mode, px)` returns a canvas at device pixels (LRU of about 256).
  18. **4K and DPR changes** (ui-code #19, bug-audit nit).
      - A resize listener registered after core's sets `cv.style.imageRendering = DPR < devicePixelRatio − 0.01 ? 'auto' : 'pixelated'`.
      - A `matchMedia('(resolution: Xdppx)')` listener re-runs `resize` when the DPR changes without a resize.
  19. **Phones** (ui-code #20): compact caret targets at least 44 px wide.
  20. **`zaName`** (ui-code #22): accept `-Mega-[XYZ]`, and drop `-M`, `-F`, `-Curly`, `-Droopy` and `-Stretchy` before "Mega".
  21. **Hot rects match the drawing** (ui-code §3.3, rule R8): add the entrance `dx` to `geo.l` / `geo.r`, or skip the caret rects while `a < 1`.
  22. **Small costs** (ui-code §5.4).
      - `zaBusy` writes its styles only when they change.
      - `ZI`'s cache becomes an LRU (no whole-cache clear at 600).
      - Never pass animated colour strings to `ZI.draw`.
  23. **`ZA.prev`** (flow R5 plumbing): set in the `setScene` wrapper before switching.
  24. **Value rows** (flow R8).
      - "<" and ">" are their own hot rects (−1 / +1); the row body steps +1.
      - A right-click over a value row steps −1 and swallows that frame's Back.
      - Meter rows take a click or a drag.
  25. **`zaToast(s, ok)`** (flow R18): a mint variant for "Copied", "Team deleted" and "Saved".
  26. **Record the rules.** Write rules R1-R8 (ui-code §7) and overrides O26-O30 (premium §4) into the STYLE SPEC comment and into VISUAL-PLAN.md §2 and §5.
- **Verify in the browser**
  - VISUAL-PLAN §4.1 step 7: entrances and exits follow §2.5, Back plays the short entrance, durations match at 60 Hz and 144 Hz, and reduced motion gives fades only.
  - ui-code §4.2: seed 12 teams, then open Teams at 1366×768 and 1536×864. No row below 720u; Down past the 7th row scrolls; the wheel scrolls.
  - Setup at 2560×1440 shows every value in full.
  - A `measureText` counter reads about 0 per frame after the first on Settings and Setup. A `shadowBlur` setter counter reads 0 per menu frame.
  - The `zaName` console test in ui-code §2.10.
  - A frame log: Down at +120 ms into Setup's entrance, and the cursor is fully visible by +200 ms.
  - Right ×5 within 300 ms settles at most 120 ms after the last press, never with three values on screen.
  - Hold Q: its key cap stays down exactly as long as the key does.

### UI-7 · H.P1 · HUD re-finish
- **Impact** H · **Effort** M · **Waits on** K1.1, K2; soft S2.P1-P3 (`R3D.hudSeat`, `R3D.flashK`)
- **Owns** row H (as UI-3).
- **Base** (VISUAL-PLAN H.P1; visual-hud §4c.0-5, §4c.10, §4d.5-10)
  - `zaHU`: sizes ×u, positions measured from the real screen edges, and the 48u / 36u safe area.
  - `zaHudText`: a `shade` outline at 0.09 em, the only text stroke anywhere. `zaTabNum`.
  - `zaHpBar`:
    - flat, with a 45° stepped foot, on the `hpG` / `hpY` / `hpR` ramp on both sides;
    - the chunk `#fb6856` holds 350 ms, then drains (τ 200 ms); heals grow in (τ 120 ms);
    - a 60 ms white flash on drops of 5% or more.
  - `zaHpFollow` (replaces `hpShow`).
  - `zaLvPill`: `#5aa6be` with `#eafcff` text; the foe's Lv is plain `lvText`, no pill.
  - `zaStatusTag`.
  - `zaHudCard`: portrait at (48, 636, 96, 96), r 6; the foot's bottom at 732.
  - `zaParty`: shields, with the active one's V point.
  - `zaMoves`: a tight cluster centred at (1206, 700), edge gap 6u, no halo, the `cdFill` cooldown level, key caps on the outer vertices.
  - `zaUtility`: rings on the 828 line, using the real `mega-symbol.png`.
  - `zaTimer`: no pill, hidden until GO, with the `accent` halo.
  - `zaFieldTags`, `zaHudSeat` (readability seats) and `zaFoeBlock`.
- **Folded in**
  1. **HP trail at any frame rate** (game-feel F7/4.14). `zaHpFollow` uses a 0.35 s hold, then `1 − exp(−dt·5)`; heals snap up; both bars. The code is in game-feel §4.14.
  2. **Charge ring** (game-feel 4.12). A held rhombus's inner ring fills clockwise with `act.pow`, with a white flash at full.
  3. **Ready pings** (game-feel 4.13). When `dodgeCd` or `swapCd` crosses 0: a 0.25 s white flash on the ring and a scale of 1.12 → 1.
  4. **Off-screen threat** (game-feel 4.4). While the foe is off-screen and winding up (`e.act && !e.act.fired`), the foe tag's edge caret pulses between 26 and 40 px (× its scale) at 4 Hz in the move's type colour.
  5. **Labels never collide** (ui-code #13).
     - LOCKED becomes a lock glyph inside the rhombus.
     - Each move label is fitted with `zaFit` to the room between its rhombus and either the MEGA ring (8u gap) or the 48u edge.
     - On touch, the centre prompt and "Recharging..." sit above the DOM block: `y = VH − (10 + 2 × 54k + 6) − 24`, with k from `touch.js` `layout`.
  6. **Touch DOM lookups** (ui-code §5.4). `touch.js` `paintMoves` caches its pill element references (three `querySelector` calls per pill per frame today). `touch.js` is hand-written, so edit it directly.
  7. **Crisp gauges** (premium C1): px snapping in `zaHpBar` and `zaParty`, and followers settle on their target.
  8. **Contrast probe** (premium E1). Under `?hudqa`, fill `window.ZA_HUD_RECTS` with every HUD text box each frame (X's tool reads them).
  9. **Seat strength** (premium E2). `zaHudSeat` multiplies its alpha by `(R3D.hudSeat ?? 0.34) / 0.34` and adds `0.12 × (R3D.flashK ?? 0)`.
  10. **Cache static strips** (perf P15).
      - Offscreen canvases keyed by their inputs: the rhombus face per type × ready × held × size, the key caps, the Lv and type chips, the names.
      - Fainted portraits go grey once through `zaPortraitAs`, never `ctx.filter` per frame.
      - Gradients are created once per size. At most 3 live `shadowBlur` passes per battle frame (§1.5).
  11. **No per-frame garbage** (perf P16, `za-theme.js` part): no arrays, regexes or template strings built per frame in `drawHUD`.
  12. **HUD span** (perf P0). Under `?perf`, `performance.mark` / `measure` around `drawHUD`.
  13. **Off the wire** (bug-audit online note): `side.hudRdy` becomes `side._hudRdy`, because netsync skips `_` keys.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Battle HUD:
    - the HP ramp on both sides; the card portrait at (48, 636, 96, 96) and the foot's bottom at 732; the bottom line at 828; the palette centred at (1206, 700);
    - the MEGA ring overlaps no label; the timer is hidden until GO;
    - every box sits inside the safe area;
    - the HP drain is identical at 60 Hz and 144 Hz (about 0.35 s hold plus 0.6 s drain).
  - A Choice Band set: the bottom move name is clean.
  - `drawHUD` self time at most 0.5 ms at 1920×1080 (the `?perf` span).
  - At 667×375, the touch prompt clears DODGE and the A pill.

### UI-8 · P.P0 · The fight starts clean
- **Impact** H · **Effort** S-M · **Waits on** K1.1 (`zaBust*`, `zaWrap`), K2 (the `zaIntro` seam, the fade wrapper, `zaSfx`)
- **Owns** VISUAL-PLAN row P:
  - `vsCards`, the `LoadingScene` wrapper, `zaArenaPreview` → `zaArenaCard`, `zaLineup`;
  - desktop `SetupScene.draw`, `profileChip`, the phone Setup, `zaCountdown` → `zaIntro`, the Setup items wrapper, and the PREBATTLE section;
  - new in P's section: the `SetupScene.enter`, `SetupScene.update` and `SetupScene.go` wrappers.
- **Base** (VISUAL-PLAN P.P0)
  1. **`zaIntro`** with `ZIS`, `zaCdRing`, `zaGo` and `zaCapturePrompt` (visual-prebattle §5c-5d).
     - The ring sits at (768, 150u): never over the foe tag or the capture prompt, no gradient text, no radial disc.
     - The GO band runs at 0.78.
     - The capture prompt is a bottom-centre slab at y 800u during the count; after GO it is S2.P0's 3D compact prompt (O4).
     - The HUD is held until "2" (K2's wrapper); the foe tag appears after GO (`ZIS.foeK`).
     - Sounds: `zaSfx('countdown', n)` at rate 1.0 / 1.1 / 1.2, then `zaSfx('go')`.
  2. **FIGHT!** is marked `primary` in the Setup items wrapper.
  3. **Busts on Loading.** Loading's VS uses `zaBustSrc`, so all 11 trainers show a bust or the silhouette (Steven never shows Giovanni).
- **Folded in**
  4. **First fight and bad saves** (flow R2, bug-audit B09 setup part). The `SetupScene.enter` wrapper:
     - On a first run (no `STORE` `'setup'`): opponent Blue (`opp` 1), Normal (`diff` 2), random arena (−1). Red (copy) at Lv. 80-88 is then favoured, instead of a Champion mirror match.
     - On every visit, clamp `opp`, `arena`, `diff`, `weather`, `team` and `lead` into range, so a bad saved value never throws.
     - The difficulty values show the four real tiers and mark the trainer's own, e.g. "Champion (Blue's own)". The indices are unchanged, so saved setups still load.
  5. **Setup gets you to FIGHT!** (flow R3)
     - The cursor starts on FIGHT! on every visit.
     - Enter / A on a value row moves the cursor to FIGHT! (with the move tick).
     - Pad Start fights from any row: `INPUT.hit('START') && !KEYS.Escape && !KEYS.KeyP`.
     - Q / E and LB / RB step the opponent from any row.
  6. **Loading never traps you** (flow R14, bug-audit B06 UI part). In the `LoadingScene` wrapper:
     - Offline, Esc, B or Back before `sc.started` returns to Setup; `Battle3D.load` finishes in the background.
     - After 45 s without `sc.started`, the message line reads "Couldn't load this battle. Esc to go back.".
  7. **Fight counter** (flow R4). The `LoadingScene` wrapper increments `STORE` `'fights'` once per non-demo fight; P.P2's how-to-fight card reads it.
  8. **Arena description fits** (ui-code #14). Setup's arena description wraps to 2 lines with `zaWrap` (ellipsis on line 2), and the arena name lifts one line.
  9. **Weather values** (flow R18): None / Harsh sun / Rain / Sandstorm / Snow.
  10. **Attention ladder** (premium E3): `zaIntro` sets `ZA.l4` through the count and GO.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Battle start: the ring never overlaps the foe tag or the capture prompt; HUD alpha is 0 at cd 2.5 and 1 by cd 1.6; the foe tag appears after GO; the ticks rise in pitch.
  - Battle setup: FIGHT! is the only accent bar, and the cursor opens on it.
  - Loading: every one of the 11 opponents shows a bust.
  - Flow V1: clear `pokearena3d.*`, then Menu → Battle shows Blue / Normal with the cursor on FIGHT!.
  - `localStorage['pokearena3d.setup'] = '{"opp":999,"arena":99}'`: Setup opens with defaults.
  - Esc during a throttled load returns to Setup, and the next FIGHT! loads normally.
  - All 8 arena descriptions end inside the card at 1366, 1536 and 1920.

### UI-9 · E.P0-P1 · Pause that behaves; results worth seeing
- **Impact** H · **Effort** M-L · **Waits on** K2, K1.1, and G1 item 0 (bug-audit B05, lane 3D); soft G1 (`B.jx`), B.P1-P3 (`EditScene(ti, back)`)
- **Owns** VISUAL-PLAN row E: `zaPause`, `zaResults`, `zaBattleUpdate`, `pauseItems` (carved by K2), `zaAutoPause`, and the ENDCAPS section.
- **Base** (VISUAL-PLAN E.P0, E.P1; visual-endcaps §3d, §4)
  1. **Pause (E.P0).**
     - The entrance replays on every pause (compressible with `zaHurry`); the dismiss takes 140 ms.
     - Armed rows: a coral slab reading "Press Enter again to restart. Esc cancels.", with a shake. Esc disarms before it resumes.
     - Prompts and Back. `zaHold` and `zaLeave` filled in.
  2. **Results (E.P1).**
     - The functions: `zaResultsBegin`, `zaResults`, `zaResultItems`, `zaResultsUpdate`, `zaResultsNet`, `zaTeamRow` (Royale rows), `zaResultBanner` (from the left edge), `zaRecordRing` (arc = win rate ±1°), `zaStatPair`.
     - Hollow-gold bands for a win and cold ones for a loss, 1.6 s, skippable from 0.4 s.
     - Rematch is the only accent: a 64u bar at y 404-468.
     - Input is accepted only from t ≥ 2.2 s and after a release. Rematch closes the shutter and opens on "3".
  3. `zaClock` becomes `zaClockStr` (O10); pause items carry their own `desc` (O12).
- **Folded in**
  4. **Release held input on blur** (bug-audit B04). Beside `zaAutoPause`:
     - `zaReleaseHeld()` sets every `KEYS` entry false, clears `KEYS_HIT` and sets `MOUSE.down` and `MOUSE.downR` false.
     - It runs on window `blur` and on `visibilitychange` when hidden.
  5. **Resuming never fires a move** (ui-code #2). `zaGateFight()` on every path that closes the pause: Resume's act, the START/Back path and `netResume`.
  6. **Fight inputs never act on these overlays** (flow R1, update side).
     - **Choose-next**, for 0.35 s after it opens and until every fight input is released:
       - clear `INPUT.menu` and block OK / A;
       - WASD never navigate it;
       - 1-6 pick that slot if it isn't fainted, then call `confirmChoose()`;
       - publish `ZA.chooseGate`, so H only registers card hot rects once it drops.
     - **Results**: the same gate, for 0.6 s after the buttons appear. Rematch acts only from Enter, pad A or a click; Back only from Esc, pad B, Backspace or a click. Space and RMB never act.
  7. **Progress and next steps** (flow R10).
     - Once per fight (a flag on `sc`), offline only, save `STORE` `'record'` = `{ '<trainerId>:<tier>': { w, l, best } }`.
     - The ring shows the record. "NEW BEST" (gold) shows only on a real best.
     - Offline actions: REMATCH (primary); NEXT: <name> on a win (`SetupScene.st.opp = (opp + 1) % TRAINERS.length; SetupScene.go()`); CHANGE TEAM (`setScene(EditScene(SetupScene.st.team, SetupScene))`, guarded until B.P1); SETUP.
     - Online keeps REMATCH / LEAVE.
  8. **MVP** (game-feel 4.8). A mint "MVP" pennant on the team row of the Pokémon that dealt the most damage, summed from G1's `B.jx` hit records as `frac × maxHp` per attacker. Omit it when `B.jx` is absent.
  9. **The guest's button** (flow F11). It is drawn disabled ("Waiting for host"), never as an inert primary. NET adds the rematch request later; read `NET.asked` / `NET.again` with guards.
  10. **Sounds on impact** (premium B3): the NEW BEST stamp sounds at contact (`zaSfx('confirm', 0, { at })`), and the team rows tick in a ladder (6 at most).
  11. **Attention ladder** (premium E3): the results splash sets `ZA.l4`.
  12. **Pause music: nothing to do here.** AU2's director ducks and muffles the music from `B.paused` (§5 C3).
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Pause and Results.
  - B04: hold W and LMB, Alt+Tab, release outside the window, come back and Resume. The Pokémon stands still, and the pause cursor didn't move while you were away.
  - The QA steps in ui-code §2.2.
  - Flow V2: three rematches; holding Space, RMB, pad A or pad B across the KO never rematches or exits.
  - Flow V3: a win → NEXT → loading with the next trainer.
  - Flow V6: on choose-next, hold W and mash Space: no spin, no random confirm; 1-6 send out that slot.
  - After a win the ring reads "1W 0L".

### UI-10 · M.P0 · Menus: quick fixes
- **Impact** M-H · **Effort** S · **Waits on** K1.0
- **Owns** VISUAL-PLAN row M: `SettingsScene`, `ControlsScene`, the phone Profile, `TrainerScene` and the Profile wrapper, the phone Online, `WaitScene`, `StatusScene`, `onlineOverlay`, and the MENUS section. New in M's section: the `OnlineScene.onKey` and `OnlineScene.update` wrappers.
- **Base** (VISUAL-PLAN M.P0)
  - Delete the duplicate and prose prompts (visual-menus §2.6).
  - Drop Profile's empty scrollbar.
  - Rename "Mouse sensitivity" to "Camera speed".
  - Clip the 3D trainer's hole (visual-menus §5d.1).
- **Folded in**
  1. **The join code survives Esc and Backspace** (ui-code #3; code in ui-code §2.3). Esc and Backspace while typing only end the typing; the code is kept.
  2. **Fullscreen from a pad** (ui-code #15). When `!navigator.userActivation?.isActive`, `toggleFs` shows "Press F11, or click the row, to go fullscreen." instead of failing silently.
  3. **Phone poses** (ui-code #20). On `zaC()`, `TrainerScene` puts its 8 poses in two columns of 4, clear of CHOOSE.
  4. **No storage reads per frame** (bug-audit nit). `TrainerScene` and the Profile draws read `STORE` once per visit.
  5. **Controller line** (flow R18): "Controller: none connected (optional)" in secondary ink, not error pink. M.P3 later turns it into a pennant.
- **Verify in the browser**
  - ui-code §2.3: click the code cells, type AB, press Backspace twice, then Esc. You are still on Online, the cells are empty and typing is off. Esc again: the main menu.
  - Pad A on Fullscreen shows the message.
  - The four stage corners sample as the frame.
  - At 667×375, the poses clear CHOOSE.
  - Profile has no scrollbar.

### UI-11 · F.P1 · The Link Play main menu
- **Impact** H · **Effort** M · **Waits on** K1.1, F.P0; soft AU1 (`AUDIO.locked`)
- **Owns** row F (as UI-2).
- **Base** (VISUAL-PLAN F.P1; visual-front §3c, §4)
  - `zaLogo` and `zaStartPrompt` (O10).
  - The Link Play menu (`ZA_MENU`, `ZA_MENU_CARDS`, `MenuScene.items/update/draw`, `zaQuickBattle`, `zaMenuCompact`):
    - cards 422×528 at x 96 and 540, y 180; tiles 452×157 at x 988;
    - art breaks the top edge by 40-70u; lit and unlit differ by fill, not hue;
    - filled glyphs are cropped by the tile edges.
  - The logo morphs into the menu header over 280 ms.
  - Spatial navigation per visual-front §4d: Down on a card does nothing; Right from ONLINE returns to the last tile row.
- **Folded in**
  1. **Quick battle** (flow R11).
     - A news bar with the F key / pad X, and the sub-line "vs Blue · Normal · Random arena", read from the saved setup or the first-run defaults.
     - Its action clamps `st.team` and `st.lead` before `SetupScene.go()`.
     - Hidden until the first fight (VISUAL-PLAN Q11).
  2. **Navigation fixes** (flow R18).
     - Up and Down on the cards do nothing.
     - The Profile tile's sub-line reads "Set your name" while no name is set.
  3. **Ticks only on a move** (ui-code #23): a move tick only when focus changes, and `deny` at an edge.
  4. **Header handoff** (premium D4): a card or tile confirm writes `ZA.handoff`.
  5. **Baked logo** (ui-code #18): `zaLogo` is baked into an offscreen canvas at its largest size.
  6. **Sound hint** (audio-audit §4.6). While `AUDIO.locked && INPUT.usingPad`, the title shows "Click or press a key for sound".
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Main menu: sizes and positions; tops and bottoms equal whichever item is selected; no partner covers a trainer's face; Quick battle only with a saved setup.
  - Flow V1: Enter, Enter, Enter plus the capture click reaches a fight.
  - Frame-step Menu → Settings: the header label moves from the tile to (96, 55), one label per frame.

### UI-12 · P.P1-P2 · Setup and Loading rebuilt
- **Impact** H · **Effort** L (M + M) · **Waits on** P.P0, K1.1; soft B.P1-P3 (`EditScene(ti, back)`)
- **Owns** row P (as UI-8).
- **Base**
  1. **Setup (VISUAL-PLAN P.P1; visual-prebattle §3)**, on the 64u pitch (O8):
     - `zaSetupFocus`: focus linkage dims unrelated regions to 0.6;
     - `zaArenaCard`; `zaStatsFooter` at 516-600;
     - `zaLineup`: tiles in fight order, LEAD pennants on both leads, columns aligned ±0.5 px;
     - FIGHT! 80u tall at y 640-720; no profile chip; a weather chip for anything but None.
  2. **Loading (VISUAL-PLAN P.P2; visual-prebattle §4)**: the `LoadingScene` wrapper rebuilt with `zaMatchup` (two busts and a hollow VS), `zaArenaBg`, `zaFighterCard` and `ZA.fight`.
     - The status line's hairlines are the progress bar.
     - A frame frozen for 3 s still reads complete, and the spinner keeps turning.
     - The shutter closes before the scene switches.
- **Folded in**
  3. **Opponent keys** (flow R3.5): Q / E key caps either side of the opponent value.
  4. **Level gap** (flow R3.6). Under the lineup: "Your team Lv. 80–88 · Blue Lv. 70–77", in gold (the level-gap token) when your average is 10 or more levels lower.
  5. **Edit the team from Setup** (flow R5): T on the keyboard, Y on a pad, opens `EditScene(st.team, SetupScene)`.
  6. **Optional Levels row** (flow R13.4): As built (default) / All Lv. 50 / All Lv. 100. A `SetupScene.go` wrapper applies it to cloned sets of both sides and never writes it back.
  7. **How to fight** (flow R4).
     - On Loading, a how-to-fight card from `zaControlRows(device)` for the first 3 fights (`STORE` `'fights'` < 3).
     - After that, one TIP line picked when the scene is created. Check each against the sim before shipping:
       - hold a move to fire it the moment it is ready;
       - lasers that meet clash;
       - Tab / R3 locks on;
       - a KO gives a free swap;
       - tall grass hides you;
       - the wheel zooms;
       - Esc frees the mouse and pauses offline fights.
  8. **Names by width** (ui-code #21): in `zaLineup` and the phone Setup tiles.
  9. **Sounds and motion** (premium B3, D3): ladder ticks on the lineup, the VS sound when its scale reaches 1, and the lineup stagger capped at 240 ms.
  10. **Music into Loading: nothing to do here.** AU2's director fades the menu track when Loading opens.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Battle setup and Loading.
  - Flow V3: after a loss, SETUP → E → Enter (3 inputs).
  - Flow V4: Results → CHANGE TEAM → edit a move → Esc lands on Setup with the cursor on FIGHT!.
  - Clear `pokearena3d.fights`: the card shows on fights 1-3 and a tip on the 4th.
  - Levels All Lv. 50: the Loading cards and the HUD read Lv. 50, and the saved team is unchanged.

### UI-13 · H.P2-P3 · Choose-next, match panel, KO beat, HUD polish
- **Impact** M-H · **Effort** M · **Waits on** H.P1, E.P0-P1 (`ZA.chooseGate`); soft G1 (`B.jx`)
- **Owns** row H.
- **Base**
  1. **VISUAL-PLAN H.P2.**
     - `zaMatchPanel`: Royale rows (Q8 default).
     - The KO beat (visual-hud §6).
     - `zaChooseNext`:
       - Link Play cards at r 14 with art breaking out by 24u, and one cursor that travels between them;
       - fainted cards grey with a coral pennant, and unfocusable;
       - the auto-pick ring replaces the text line; the scrim sits at 0.5.
  2. **VISUAL-PLAN H.P3.**
     - Motion polish per visual-hud §2.5: entrances from `ZA.hudT0`, a card shake on hits of 8% or more, pings.
     - The MEGA ring with the real symbol: 8u, breathing 0.7 ↔ 1 over 1.4 s.
     - The `drawWheel` override: navy disc, the HP ramp, the lime cursor.
- **Folded in**
  3. **Fight inputs never act on choose-next** (flow R1, draw side).
     - Card hot rects register only after `ZA.chooseGate` drops.
     - A glyph hint row: choose, send out, 1-6 quick pick.
     - A `confirmChoose` wrapper calls `zaGateFight()` (ui-code #2).
  4. **Names fit** (ui-code #21). Choose-next names are fitted; at 667×375, "MEGA KANGASKHAN" overflows today.
  5. **Clash meter** (game-feel 4.11), shown while any beam has `clash` and hidden otherwise.
     - Centred under the timer, inside the safe area.
     - You `#4faecc` and foe `#dc5f6f`, split at `f = |k − a| / (|k − a| + |c − k|)`, with a white diamond marker and `zaTypeBadge` at both ends.
     - S2.P2 retires the 3D lock-on bar that sat in that slot.
  6. **Perfect dodges** (game-feel 4.13). A "DODGE!" stamp in the banner slot when G1's `dodge` event has `age < 0.12` s; otherwise "Dodged".
  7. **Controls in the fight** (flow R4).
     - Holding H (or F1, with `preventDefault`) or the pad's View button draws the `zaControlRows` card at 85% over the fight, without pausing.
     - For the first 3 fights: a "TAB lock on" chip under the crosshair and "ESC pause" by the timer.
  8. **Choreography** (premium A2, D3, B3): `zaHurry` on choose-next, a card stagger and card ladder ticks.
  9. **Attention ladder** (premium E3). `zaAttn(level)`, using premium §E3's L0-L4 table:
     - at most one L4 at a time; L2 and L3 events are dropped, not queued, while an L4 runs;
     - at most one L3 per side per 400 ms;
     - `ZA_CINE > 0.5` counts as an L4.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Choose-next; flow V6.
  - Two lasers meeting: the meter tracks the contact point.
  - Hold H mid-fight: the card shows, and `B.time` keeps advancing.
  - Log HUD events through GO and through a KO beat: no L2 or L3 visual fires inside them.

### UI-14 · E.P2-P3 · Pause rebuilt; settings inside the pause
- **Impact** M · **Effort** M · **Waits on** E.P0-P1; soft M.P1-P4 (`SettingsScene.items`, `zaSetCard`), S2.P1-P3 (`offsetLook`)
- **Owns** row E.
- **Base**
  1. **VISUAL-PLAN E.P2**: the pause rebuild with `zaPauseCard`, `zaPausedBy` and `zaScrim`.
     - The list and the match card share their top and bottom edges: `ZP_Y = [120, 200, 264, 344, 408, 472]`, card 120-528.
     - The fight is frozen and blurred (6 px, Q10).
  2. **VISUAL-PLAN E.P3.**
     - The settings sub-list (M's rows, falling back to `settingsItems()`).
     - Phones.
     - The winner framed between the results column and the ring, through S2's `offsetLook`.
- **Folded in**
  3. **A way home from the pause** (flow R6).
     - The offline list: Resume, Settings ›, Controls, Restart, Quit to setup, Quit to main menu.
     - It has its own arm logic. Never splice into the generated `pauseItems`: its arm indices are positional.
     - Settings › shows camera speed, invert Y, FOV, music, SFX and Back.
     - In the sub-list, Esc / B returns to the main list; consume the hit with `INPUT.prev.BACKK = INPUT.prev.START = true`.
     - A controls panel from `zaControlRows` sits right of the list.
     - Under Resume's description, when not on a pad: "Click or Enter re-captures the mouse".
  4. **Header handoff** (premium D4): from the pause rows to Settings and Controls.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Pause.
  - Flow V5: Esc → Settings → camera speed 1.0 → 1.4 → Esc → Resume. `LOOK.sens === 1.4`, and `B.time` continues from where it paused.
  - Restart and both Quits still need two presses.

### UI-15 · B.P1-P3 · Teams and the editor rebuilt
- **Impact** M-H · **Effort** L · **Waits on** K1.1, B.P0; soft S1 (`R3D.showcase(…, type)`), M.P1-P4 (`zaKeyboardOpen`)
- **Owns** row B.
- **Base**
  1. **VISUAL-PLAN B.P1, Teams + the Trainer teams tab** (`TeamsScene.items/update/del/draw`, `zaTeamCard`, `zaMemberCard`, `zaBattleWith`, `zaCopyTeam`):
     - the list at x 96-656 with 7 slots down to y 720; the card at 720-1440;
     - the primary bar at 640-720; the tab bar centred on 768.
  2. **VISUAL-PLAN B.P1, the editor**: `EditScene(ti, back, slot)`, the new `zaEditDraw`, `zaStatBlock`, `zaMoveCard`, `zaMovePreview`, `zaLvPen`, `zaTypeChip`, `zaRhombus` on `zaTypeDeep` (O11), `zaCatDisc`, `zaItemSq`.
     - Columns 96-424 | 456-856 | 888-1440. No stepper buttons.
  3. **B.P2**: motion (visual-builder §2.5), and S1's stage once it lands.
  4. **B.P3**: drag to reorder (Q15); HD item icons (asset ask); the pickers pass, reviewed against `za_tm.jpg` first (VISUAL-PLAN §7).
- **Folded in**
  5. **Back goes where you came from** (flow R5).
     - A `TeamsScene.enter` wrapper (keep its music call) sets `this.back = ZA.prev` when Teams was opened from Online or Setup, and null from the menu.
     - Back goes to `this.back || MenuScene`; every `EditScene` exit goes to `back || TeamsScene`.
  6. **Team quick actions** (flow R13).
     - "+ Random team": 6 distinct species from the species grid's list, `blankSet` each, at the rounded average level of the current opponent's team.
     - A FIGHT action per row: sets the saved setup's team and opens Setup with the cursor on FIGHT!.
     - "+ New team" opens `SpeciesPicker` directly.
  7. **No `window.prompt`** (flow R15). The team name is typed inline in the editor header, with a caret and a 24-character counter. On a pad, M's `zaKeyboardOpen` (guarded).
  8. **Page jumps** (premium A3) in `SpeciesPicker`, `SearchList`, `MovePicker` and `ItemPicker`: TABL / TABR or LT / RT, Home / End.
  9. **Choreography** (premium D3): staggers for the member cards and the type chips.
  10. **Wheel lists in the pickers** (premium D5), with K1's `zaWheel`.
  11. **Layer canvases** (ui-code #18). The `SpeciesPicker` grid and the Teams rows draw into a layer canvas rebuilt only on scroll, filter, selection or an image load; the cursor and the focused cell draw live on top.
  12. **Names by width** (ui-code #21) in the `SpeciesPicker` grid.
  13. **Fixed item square** (ui-code §3.3). The editor's item square stays put; today it jumps 40 px when the hover glyphs appear.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Teams, Trainer teams, Team editor and Pickers.
  - Flow V4.
  - Online → EDIT TEAMS → Esc lands back on Online.
  - Copying a team returns to My teams with the new row pulsing mint for 600 ms.
  - `SpeciesPicker` frame time drops under 4× CPU throttling.
  - Overlay a picker capture on `za_tm.jpg` scaled ×2.4: slope within ±0.03 and alpha steps within ±0.1.

### UI-16 · M.P1-P4 · Online, Profile, Settings, Controls
- **Impact** M · **Effort** L · **Waits on** K1.1, M.P0; soft S1, PF1 (`R3D.setQuality`), G1/G3 (`OPTS` readers), AU1 (the slider law)
- **Owns** row M.
- **Base** (VISUAL-PLAN M.P1-P4)
  1. **M.P1**: the `spinner` and `uiBtn` overrides, `ZA_LABEL`, `zaReg`, `zaNavCursor`, `zaSkel`, and the kit chrome on all five screens.
  2. **M.P2, Online desktop**: `ZA_ONLINE_CARDS` on `zaArtCard` / `zaLinkTile`, and `zaPadCode`.
     - Three lobby states: connecting (skeleton rows), none (a cropped globe and the Host button), unreachable.
     - Quick join is the only accent, and only while a lobby is open.
  3. **M.P2, Profile + 3D trainer tabs**: `zaProfileDraw/Update`, `onKey`, `zaNameEdit`, `TrainerScene` draw/update.
     - A 6×4 grid filling 568-1440 × 120-720.
     - Exactly one IN USE pennant.
  4. **M.P3, Settings**: items with kinds, `draw`, `zaSetCard`, slider drag.
     - Sections CAMERA, AUDIO, DISPLAY and INFO; every value's right edge at x 636.
  5. **M.P3, Controls**: `zaKbd`, `zaPad`, `zaCtlTab`, live input. The tab follows the device in your hands.
  6. **M.P4**: Wait / Status, `zaKeyboardOpen`, and the host-wait `onlineOverlay` as the shut shutter (O7).
- **Folded in**
  7. **The settings rows** (flow R7 / §6, arranged in VISUAL-PLAN's sections, not flow's tabs: §5 C6).
     - Each row hides when its hook is missing. Rows write `window.OPTS` through `zaSetOpt`, or `AUDIO.vol` plus `STORE`; never `AUDIO.music.volume`.
     - Each row carries a one-sentence `desc`.
     - **CAMERA**:
       - Camera speed (mouse), 0.2-3.0 (`LOOK.setSens`);
       - Stick speed, 0.2-3.0 (`stickSens`);
       - Invert camera Y;
       - Field of view, 50-80 in steps of 2 (default 62);
       - Camera distance: Near 0.8 / Default 1.0 / Far 1.3;
       - Lock-on: Toggle / Hold;
       - Screen shake, 0-100% in steps of 25.
     - **AUDIO**: Master, Music, Sound effects, Pokémon cries (meter rows 0-10, on AU1's slider law); Mute in background (default On).
     - **DISPLAY**:
       - Fullscreen;
       - Graphics: Auto / Performance / Quality (`R3D.setQuality`);
       - Show FPS;
       - Screen flashes: Full / Reduced / Off (Reduced by default under prefers-reduced-motion);
       - HUD size, 80-130% (multiplies `zaHU`'s u);
       - Controller rumble (shown with a pad);
       - Battle intro: Full / Off;
       - Effect lights: 4 / 2 / Off ("applies next battle").
     - **INFO**: Controls, Credits.
  8. **Online loose ends** (flow R12).
     - **R12.2**: an ARENA cycle row (Random + 8) in the lobby's host panel, stored in `OnlineScene.st.arena`; NET's `hostStart` copy reads it.
     - **R12.4**: the first Online visit with no saved name opens the name entry, prefilled with the portrait's name.
  9. **No `window.prompt`** (flow R15).
     - Profile: the name is typed inline; F2 or pad X starts editing.
     - `zaKeyboardOpen`: a 10×4 key grid plus DEL / SPACE / OK. A types, X deletes, Start confirms, B cancels.
     - The join code uses `ONLINE.CHARS`.
  10. **One trainer identity** (flow R16).
      - Profile's card shows the chosen 3D trainer (`R3D.trainer`) with the name.
      - The 2D portrait becomes a secondary choice, with "Match my trainer" first.
      - Picking a 3D trainer whose id is in `TRAINER_AVATARS` sets that portrait too.
  11. **Controls rows** (flow R4, R18): "Zoom" and "Show controls"; the pad status as a pennant.
  12. **Kit behaviours** (premium A3, D3, D4, D5).
      - `uiNav` callers wrap only on a fresh press.
      - The Profile grid staggers; the Online cards write `ZA.handoff`; the trainer list is a wheel.
  13. **Names by width** (ui-code #21): the online team rows.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Online, Wait / Status / host wait, Profile, 3D trainer, Settings and Controls.
  - Flow V5, V9 and V10. V9 is pad-only: rename a team, set a name, join by code, with no keyboard or mouse anywhere.
  - Every Settings row changes its live value and survives a reload.
  - Screen flashes Off: a charged hit shows no inverted frame (needs G1).
  - Meters match `AUDIO.vol × 10`.

### UI-17 · P.P3 · The intro overlay
- **Impact** H (with G2) · **Effort** M · **Waits on** G2 (`R3D.battle.intro`), P.P1-P2, K1.1 (`zaMarquee`)
- **Owns** row P.
- **Base** (VISUAL-PLAN P.P3), synced to game-feel §4.9 through G2's `R3D.battle.intro = { phase, t, len }`:
  - hollow-gold marquee bands reading "TRAINER BATTLE" (or "LINK BATTLE"), drifting at 70u/s in opposite directions;
  - the arena chip;
  - name plates (`zaSideSlab`, the Lv pill, type discs) sliding in at each reveal;
  - countdown digits drawn smaller while the intro runs;
  - `vsCards` restyled for the phone online screens.
- **Folded in**
  - Flow R17: the bands on a fresh fight only; Restart and Rematch start at "3".
  - Premium B3: plate sounds on impact.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Battle start: Rematch and Restart open from the shut shutter at "3".
  - A capture at cd 2.6 of a fresh fight shows the bands over the aerial.
  - The plates never cover a throw.

### UI-18 · F.P2-P3 · Attract splash; Credits
- **Impact** M · **Effort** M-L · **Waits on** LD (bug-audit B02), S2.P1-P3 (`camera.aerial()`), K1.1
- **Owns** row F.
- **Base**
  1. **VISUAL-PLAN F.P2.**
     - The attract splash (`zaTitleSplash` on `zaMarquee`): the hollow-gold splash between bouts, with the caps straddling the band edges.
     - Menu key art (asset ask).
  2. **VISUAL-PLAN F.P3**, Credits on the list + detail grid (`zaCreditRow`, `zaCreditCard`, `zaHologram`, `zaCreditsCompact`; O24):
     - every item in `public/CREDITS.txt` and `public/trainers/CREDITS.txt`;
     - lines no longer than 640u; the fan notice always visible; A / Enter doesn't leave.
- **Folded in**: premium D5. Credits becomes a wheel when it has more than 8 rows.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 Title: the splash between bouts, after B02.
  - VISUAL-PLAN §4.2 Credits.

### UI-19 · NET · Online and saved-data robustness (new)
- **Impact** M · **Effort** M · **Waits on** K2 (the `frame` guard calls `zaSysDraw`), E.P0-P1, M.P1-P4; DEV (the flags) works in either order
- **Owns** a new section `// ==== NET + DATA (PLAN NET) ====` immediately before K2's SEAMS. It holds the only wrappers of these globals:
  - data and boot: `savedTeams`, `STORE.set`, `window.BOOT`, `joinGame`;
  - the sim's networking: `NETSYNC.onInput`, `NETSYNC.hostTick`, `NETSYNC.input`, `NETSYNC.send`, snapshot tagging, `aimAt`;
  - the online flow: `onData`, `hostStart`, `onlineRematch`, `startBattleA`;
  - plus the new `zaSysDraw`.
- **Items**
  1. **Saved data** (bug-audit B09, data part).
     - The `savedTeams` wrapper drops non-arrays, teams without `name` or `mons` and unknown species (`DEX.species[toId(m.species)]`), and caps teams at 6. It falls back to the Red copy, and caches by the raw string so the list is parsed once per change.
     - After BOOT, clamp `AUDIO.vol.*` to finite values in 0..1.
     - The `STORE.set` wrapper toasts once, "Can't save: browser storage is full or blocked", on QuotaExceeded or SecurityError.
  2. **Hidden players** (bug-audit B10).
     - **Host:** `NETSYNC.onInput` stamps `NETSYNC._inAt`; the wrapped `hostTick` zeroes `rin` `mx`/`my`/`hold` after 400 ms of silence.
     - **Guest, when its tab is hidden:** send a zero input, then `{ t: 'pause' }`.
     - **Host, when its tab is hidden:** `B.paused = true`, `B.pausedBy = 0`, and push a snapshot at once.
     - **Both:** "Waiting for <name>…" in the message line after 3 s of silence, and `netLeave('Connection lost.')` after 30 s of visible time.
  3. **Guest aim** (bug-audit B11).
     - The guest's `NETSYNC.input` adds `ap` (aim pitch) and `at: [x, y, h]` from its own side.
     - The host validates them (finite, `|ap| ≤ 1.3`, `at` inside the arena box) and writes `aimPitch`, `aimT` and `_aimAt` on side 1.
     - `aimAt` is reassigned to accept remote sides whose aim is under 250 ms old.
     - No `ONLINE.VERSION` bump: old peers simply omit the fields.
  4. **Trainer picks** (bug-audit B12, UI half).
     - `tr3d` (`STORE` `'trainer3d'`) rides `hello` and `start`, and is stored as `cfg.player.tr3d` / `cfg.cpu.tr3d`.
     - The `startBattleA` wrapper copies them onto `B.sides[i].tr3d`; DEV's `trainerFor` prefers them.
  5. **Invite links** (bug-audit B16, flow R12.3).
     - `joinGame` queues the code until boot; the `BOOT` wrapper runs the queued join right after `boot()`.
     - The title demo's `prep()` is skipped while a join is queued.
  6. **Protocol races** (bug-audit online notes).
     - Snapshots carry a match counter, and mismatches are dropped (the rematch race).
     - A second `start` is ignored once `NET.cfg` is set.
  7. **Online rematch and arena** (flow R12.1-2).
     - The guest's REMATCH? sends `{ t: 'again' }` and then reads "Asked". The host's `onData` sets `NET.again`, and E's host button shows "<name> wants a rematch"; the `onlineRematch` wrapper clears it.
     - `hostStart` is replaced by a copy that reads `OnlineScene.st.arena` instead of `pick(ARENAS)`. The guest already receives the arena index.
  8. **3D failure messages** (bug-audit B15, UI half).
     - When `window.R3D_ERROR` is set, `zaSysDraw` shows "3D graphics unavailable. Turn on hardware acceleration or update the browser." on the title, and Battle and Online are blocked.
     - When `window.R3D_LOST` is set mid-fight: auto-pause offline and show "Graphics were reset" with a Reload button.
- **Verify in the browser**, with two windows for the online steps:
  - B09: `localStorage['pokearena3d.vol'] = '{"music":"x","sfx":"x"}'` → sounds play at the default volume.
  - B10: the guest holds D and minimises, and the host sees it stop within 0.4 s. The host minimises, and the guest is paused at once.
  - B11: the guest fires a laser at the sky, and the host draws it pitched up.
  - B12: the guest picks Hilda and the host Red. Both screens show Red on the host's side and Hilda on the guest's.
  - B15: run `R3D.battle.R.renderer.backend.device.destroy()` in a fight: the overlay shows and the fight pauses.
  - B16: open `/?join=XXXXX` under Fast 3G: the join status is never replaced by the title.
  - Flow V7 and V8.

### UI-20 · K1.2 · Fonts (blocked on the user)
- **Impact** H (rubric T1, required for release) · **Effort** S · **Waits on** the user's OK to fetch three OFL files, and their pick of display face (VISUAL-PLAN §6 Q1)
- **Items** (VISUAL-PLAN K1.2)
  - The three font files, the `@font-face` rules and the preload.
  - Repoint the aliases: `Bungee` and `Silkscreen` → `ZABody`.
  - `ZA.fontGen` re-bakes every cached strip.
  - Capture every screen and check that nothing overlaps.
- **Verify in the browser**: rubric T1; the overlap check on every screen at the three sizes.

### UI-21 · X · Cleanup and the final rubric
- **Impact** M · **Effort** S-M · **Waits on** everything else
- **Base** (VISUAL-PLAN X)
  - Delete each of these once `rg` shows it unused: `zaSplash`, `zaBanner`, `zaGlass`, `zaBar` / `zaHp`, `hudChip`, the `panel` kicker, `ZA_LINE` / `zaLineIcon`, `zaHudS`, the retired tokens, and the `ZASplash` / `ZASplashMed` `@font-face` rules and their files.
  - Run the full rubric.
  - `PRODUCT.md` (tells R18), after the user signs off. It also clears flow-audit §8's stale brief, which still names the rejected direction.
- **Folded in**
  1. **Dead code** (ui-code §6):
     - never read: `ZA.desc` and `ZA.backFn`; never used: `_CopyUpd`;
     - `zaRing2`'s `tw` arithmetic; `hudChip`'s transparent fill; `drawHUD`'s `cl.out ? 0 : 0`; `ItemPicker.drawRow`'s discarded `ctxW`;
     - `zaPickKeys` becomes `searchKeys` plus the `extra` hook;
     - the unused `ZI.preload` icons.
  2. **The HUD contrast tool** (premium E1). `QA.hudContrast()` in `tools/qa-harness.js`:
     - draw `#view3d` alone into an offscreen canvas;
     - sample under each `ZA_HUD_RECTS` box;
     - write a CSV through `/__bake`.
     - Failures set S2's per-arena `hudSeat` values.
  3. **Rule checks**: `rg -n "globalAlpha = "` (rule R1), and `rg "Pokemon"` over display strings.
- **Verify in the browser**
  - Rubric at least 64/80, with C1, C5, T1, L1, L7, A1 and P1 all passing.
  - The E1 CSV passes on all 8 arenas, calm and mid-fight.

---

## 4. Lane 3D packages, in build order

### 3D-1 · S2.P0 · Battle view: unblock the lens (building now)
- **Impact** H · **Effort** M · **Waits on** none
- **Owns** VISUAL-PLAN row S2:
  - `src/battle/trainer.ts` (on top of the uncommitted `visibility()` fade; do not revert it);
  - `src/battle/camera.ts`: `clampBoom`, `onFoe`, shoulder A/B, `aerial`, `offsetLook`, the scratch vectors;
  - `src/battle/battle3d.ts`: `overlay()` (prompt, crosshair, lock-on) and `draw()` (pause hold, LENS uniforms, `demoAerial`);
  - `src/world/lens.ts`; `src/world/props.ts` `artMaterial`;
  - `src/battle/arenas/kit.ts`: `tallGrass`, `maskNearProps`, `trainerSpot` on `ArenaView`;
  - `src/battle/arenas/plaza.ts` (trees); `src/battle/portrait.ts` `rect.r`; `src/game/globals.d.ts`.
- **Items** (VISUAL-PLAN S2.P0)
  1. Trainer placement (end line + 0.9 m, 32% lateral, per-arena override) with a full fade.
  2. `clampBoom`, and the plaza trees moved out.
  3. The lens dissolve.
  4. The `overlay()` compact capture prompt, hidden during the count.
  5. The pause frame hold.
  - In the working tree on 2026-12-24, items 1, 2, 3 and 5 are visible (`trainerSpot`, `clampBoom`, `maskNearProps` / `LENS`, the held frames read `ZA_HUDK`). Item 4 is to be confirmed.
- **Verify in the browser**
  - VISUAL-PLAN §4.2 3D framing:
    - your trainer's projected box never intersects your Pokémon's while its visibility is above 0.02, and no ghost (visibility 0.02-0.98) lasts more than 0.3 s;
    - the lens stays within HX / HZ + 1.25 on all 8 arenas; no unmasked prop is nearer than 2.2 m;
    - a re-shot `16-battle-mid2.png` shows your Pokémon; GPU time on the plaza edge rises by at most 0.2 ms.
  - VISUAL-PLAN §4.2 Pause: no 3D draw calls after 3 paused frames; a resize while paused re-renders (never black).

### 3D-2 · G1 · Hits that land (new)
- **Impact** H · **Effort** L · **Waits on** S2.P0; soft K2 (`window.OPTS`)
- **Owns**
  - **New**: `src/battle/juice.ts`, `src/game/rumble.ts`, `src/engine/perf.ts` (the `?perf` overlay) and `tools/sim-juice.mjs`.
  - **Shared, edited after S2.P0**:
    - `tools/import-sim.mjs`: import the juice patches, push `JUICE_PATCHES` after `DAMAGE_PATCHES`, and add `JUICE_NETSYNC` to the netsync list. It regenerates `public/sim/battle.js` and `netsync.js`.
    - `src/engine/renderer.ts` `view()`.
    - `src/battle/camera.ts` `update()`, plus a new `shake()`.
    - `src/battle/battle3d.ts`: `preUpdate`, `draw`, `overlay`.
    - `src/battle/mon.ts` `update()`; `src/battle/vfx.ts` `status()` and the hit cue; `src/game/input.ts`; `src/r3d.ts`; `src/game/globals.d.ts`.
- **Items**
  0. **bug-audit B05, the first commit** (E.P0 waits on it). In `preUpdate`, drop the stale lock flag on every non-live path: `Input.takeLostLock()` in the not-ready branch, and `Input.releaseLock(); Input.takeLostLock();` when not live. One Resume then resumes.
  1. **Measure first: the `?perf` overlay** (perf P0). It is the measuring stick for every later package.
     - `createRenderer` gets `trackTimestamp: true` under `?perf`.
     - A DOM `<pre>` (not the 2D canvas) shows p50 and p95 over 300 frames of:
       - GPU ms (`renderer.resolveTimestampsAsync('render')` every 10th frame);
       - `renderer.info.render.drawCalls` and `triangles`;
       - JS spans around `m.update`, `arena.update`, the trainers, `vfx.update`, `view.render`, `portrait.draw` and `SCENE.update`;
       - node builds per frame (wrap `renderer._nodes._createNodeBuilder`);
       - `renderer.info.memory`, and `R.scale`.
     - A/B switches: `?perf=flat-terrain,flat-sky,no-shadow,no-bloom,no-soft,no-props`.
     - `R3D.perf` returns the numbers.
  2. **The juice event log** (game-feel §3.1, code there). `tools/sim-juice.mjs` holds these patches, each anchor matching exactly once after every earlier patch's output:
     - `juice log`: `hitTier()`, `juice()`, and `HITSTOP = [0, 0.03, 0.05, 0.07, 0.10]`;
     - `juice hit`: one record per hit — who, whom, tier, frac, crit, eff, type, tick, KO, last, charged, position, direction, move;
     - `juice hitstop`: hitstop by tier, replacing the `clamp(0.015 + frac × 0.3)` line. Keep the "shorter impact freeze" patch only as a floor;
     - `juice dodge`;
     - `juice clash`: the HUD draws the word;
     - `juice clash beat`: no more 3.6 Hz full-screen flashes;
     - `juice clash win`;
     - `juice flash owner`: `B.flashBy = side.idx`;
     - `juice buffer` and `juice buffer use`;
     - `JUICE_NETSYNC`: `jx` and `fb` in the snapshot, plus the guest-presses patch. The `ko` fields come in G2.
  3. **`src/battle/juice.ts`, the director** (game-feel §3.2).
     - It keeps its own cursor into `B.jx` per battle (reset when `B` changes), the tier table (game-feel §4.5), `trauma`, the kick springs, `fovMul`, `marker`, `arcs`, and the derived states (low HP, charge, dodge start, swaps).
     - It skips everything but the VFX when `b.demo`.
     - Order inside `Battle3D.draw`: mons → arena → trainers → vfx → `juice.update` → `camera.cine(…)` → `camera.shake(juice)` → `view.render()` → portrait.
  4. **Local hitstop** (game-feel F1/4.1). Two clocks:
     - `wall = dtIn > 0 ? dtS : 0`;
     - `fight = b.hitstop > 0 ? wall × juice.cinema × (b.ko ? 1 : 0) : wall`.
     - Fighters get `fight`; a body mid-Mega keeps `wall`. The arena, trainers, vfx (which slows itself to 0.25× during hitstop) and portrait get `wall`.
     - **Victim hit-shake** in `mon.ts`, while `b.hitstop > 0`:
       - `amp = clamp(0.012 + frac × 0.25, 0.012, 0.07) × clamp(H / 1.5, 0.7, 1.6)` m, along the knockback direction in body space;
       - `body.position.x/z = dir × amp × sin(2π × 32 × now) × (b.hitstop / T0)`, reset on the first live frame;
       - skipped while hidden or fainted.
  5. **Input buffer through hitstop** (game-feel F2/4.2). Dodge presses during a freeze are kept 0.25 s and move presses use `side.buffer` (0.3 s); both decay during the freeze. A guest keeps sending presses while frozen.
  6. **Impact frames 2.0 and a flash policy** (game-feel F3-F5/4.3). This is the photosensitivity fix: no 15 Hz strobe.
     - **One inversion per impact**, detected by `B.impact.seed` changing: 1/30 s black/white, 1/30 s negative, then off.
     - **Speed lines from the hit point**: uniforms `impUV` (the hit projected with `Battle3D.project()`), `impSeed` and `lines`. `lines` goes 0.85 → 0 over 0.12 s on tier-3+ hits; TSL in game-feel §4.3.
     - **Full impact frame** only for: the final KO; a crit or charged hit with frac ≥ 0.15; clash start and clash win. Other tier-4 hits and every KO get **Lite**: one frame of 60% desaturation, 0.12 white and the speed lines.
     - **Edge vignette uniform**: `vigCol` and `vigAmt`, masked by `smoothstep(0.5, 1.05, dd)`.
     - **Flashes**: your own big move flashes the screen at 0.30 (was 0.55). The foe's big move gives no full-screen flash, but an edge glow of 0.35 in its type colour for 0.15 s. Clash beats: no flash.
     - **Settings**: `OPTS.flash` Full / Reduced / Off. Reduced (the default under prefers-reduced-motion) is Lite for everything at half-strength flashes; Off is both at 0.
     - **Edge flashes on hits** (game-feel 4.10): on hits you deal, super effective sets `vigAmt` 0.25 in the move colour for 0.12 s, and a crit 0.18 white for 0.1 s. Tier-3+ hits you take: 0.3 in `hpR` `#ef5350` for 0.15 s.
  7. **Camera** (game-feel F6/4.6).
     - **Aim from the unshaken pose**: position, `lookAt`, `crosshairPoint` / `crosshairPitch`, and only then shake. Remove the translation shake.
     - **Rotational trauma shake**: `shake = trauma²`, with `trauma −= 1.9 × dt`. Yaw 1.6°, pitch 1.2° and roll 2.4° times shake, through smooth 1D noise at 18 Hz (hits taken) or 26 Hz (hits dealt).
     - **Hits you deal shake roll only**, so the crosshair stays on target.
     - **Directional kick** (springs k 220, d 18): roll away from the hit by 0.6 / 1.0 / 1.6 / 2.4° for tiers 1-4. Your BP ≥ 100 or full-charge shots add a +0.4° pitch recoil.
     - **Punch envelope**: attack `1 − exp(−dt·40)`, release `1 − exp(−dt·7)`. The view widens +0.7-1.3% on hits taken.
     - **Distance falloff** for events not involving you: `clamp(1.3 − d / 20, 0.25, 1)`.
     - The sim's `B.cam.shake` stays as a floor: `trauma = max(trauma, shake / 30)`.
     - `OPTS.shake` multiplies trauma and kick.
  8. **Hit confirmation** (game-feel 4.4), in `overlay()`.
     - **Hit markers** on the crosshair, or on the lock ring when locked:
       - 4 ticks at 45°, from 7 to 15 px (20 for a KO), 2.5 px over a 4.5 px navy outline;
       - a pop from 1.35 to 1 in 60 ms; life 0.16 s (0.35 s for a KO);
       - colours from the tokens (§5 C2): white, `#ffb36b` super effective, gold `#ffd447` crit, `foe` `#dc5f6f` KO.
     - **Damage-direction arcs** for hits from sources off-screen or behind: a 50° `foe`-colour arc at 42% of the screen's short side, fading over 0.6 s; at most 3.
  9. **Charge tension** (game-feel 4.12).
     - The FOV pushes in by 3.5% × `pow` while you charge.
     - On release: a +2.5% punch-out over 0.12 s, the pitch recoil, a `K.ringDir` muzzle shockwave (r 0.2 → 1.4 × pow m over 0.22 s), and a body recoil of `rx −0.12 × pow`.
  10. **Dodge** (game-feel F8/4.13, visual parts).
      - A 3D afterimage ribbon in `Vfx.status` (`this.ribbon(…)` in `accent`, no new draw call).
      - A `K.shock` landing dust ring (r 0.3 → 1.0 m, 0.25 s).
      - On a near miss: a ring at the feet and a 0.2 s rim flash in `accent`.
  11. **Low HP** (game-feel 4.14): an `hpR` edge vignette, 0.22 + 0.12 × beat below 25% HP and 0.30 + 0.15 × beat below 10%. Edges only, at most 1.6 Hz, your Pokémon only. `juice.beat` drives it; AU2's heartbeat and the portrait's low pulse share that beat.
  12. **Rumble** (game-feel 4.15, `src/game/rumble.ts`; code in §4.15).
      - Profiles from the tier table, plus:
        - countdown digits (0.15, 0, 30) and GO! (0.4, 0.2, 120);
        - the Mega reveal (0.8, 0.8, 300);
        - clash start (0.7, 0.4, 120), sustain (0.25, 0.1) every 100 ms, win (1.0, 1.0, 220);
        - full charge (0.55, 0, 40); dodge (0.2, 0, 40); near miss (0.45, 0, 60);
        - your Pokémon fainting (0.5, 0.9, 300).
      - Your own player only, at most about 20 calls a second, never in the title demo, and off with `OPTS.rumble`.
  13. **Option readers** (flow R7 hooks).
      - Camera: `OPTS.fov` (50-80), `OPTS.camZoom` (wheel changes saved, debounced) and `OPTS.lockMode` (Hold sets `camera.locked` from the held state).
      - `input.ts`: `OPTS.stickSens`, and the stored `sens` clamped to 0.2-3 (`Number(STORE.get('sens', 1)) || 1`, bug-audit B09).
      - D-pad up/down zooms on a pad (flow R4.5).
  14. **Drive-bys in the touched functions** (perf P16): `project()` reuses a scratch vector, and `mon.ts` stops creating `new Color(rimCol)` per frame.
- **Verify in the browser**
  - Frame-step a forced heavy hit (`hitFoe(B.sides[0], B.sides[0].team[B.sides[0].cur].moves[0], null, { mul: 8 })`), 6 frames at 1536×864:
    - the victim's offset alternates along the hit direction;
    - the spark ring grows;
    - rain and ambient particles move;
    - the fighters' clips hold.
  - A charged hit: frame N is black/white with lines, N+1 negative, N+2 normal. At most 2 flips per impact over a 60 s fight; never periodic.
  - A CPU Hyper Beam at you: the centre keeps its colours, and the edges glow orange.
  - Shake 0 vs shake 10: `camera.aimPoint` is identical over 60 frames of a laser.
  - Offline: `B.hitstop = 0.2`, Space held for one frame, 20 steps, then `ent.dodge` is set. Online, the guest's buffered dodge fires after the freeze.
  - `node tools/sim-check.mjs 20`: 0 errors, the same seconds per KO, and wall time per KO up by at most 0.4 s.
  - `?perf`: 0 node builds after GO! in a 6v6 fight.
  - An Xbox pad in Chrome: each event is felt, the toggle silences it, and the title demo never rumbles.

### 3D-3 · AU1 · Audio engine: fix the mix (new)
- **Impact** H · **Effort** M-L · **Waits on** none hard; soft K2 (it adopts `AUDIO.ac` and `ZS.bus`)
- **Owns**
  - **New**: `src/audio/engine.ts`, `bank.ts`, `voices.ts`, `install.ts`, `hooks.ts`, `music.ts`; `src/data/audio-meta.json`, `src/data/music.json`; `tools/audio-meta.mjs` (needs ffmpeg on PATH), `tools/audio-check.mjs`, `tools/music-loops.mjs`.
  - **Edited**:
    - `src/main.ts`: `installAudio()` right after `createR3D(R)`, before `window.BOOT()`;
    - `src/battle/battle3d.ts`: delete the `AUDIO.panFor` override;
    - `src/battle/fx/mega.ts`: `sfx()` → `AUDIO.fx`, and drop the guest-only reveal cry;
    - `src/data/arenas.json` (Grove's track), applied with `tools/sync-arenas-ui.mjs`;
    - `public/assets/sfx-move/` (132 restored files).
- **Items** (audio-audit §4, §5.1, §7; code sketches there)
  1. **`engine.ts`**: one `AudioContext` (adopt `AUDIO.ac` if K2 made it; otherwise create it with `latencyHint: 'interactive'` and publish it).
     - Buses: hits, moves, status/env → sfx; cries; ui (adopts `ZS.bus`); amb; stinger; demo at −12 dB.
     - A master gain into a limiter (threshold −3 dB, knee 0, ratio 20, attack 2 ms, release 120 ms).
     - The music low-pass and duck gain.
     - The slider law `30·log10(s/10)` dB.
     - `tick()` validates `AUDIO.vol` every frame (finite, 0..1).
     - Gesture unlock, and `AUDIO.locked`.
  2. **`bank.ts`**: fetch and decode, 6 at a time.
     - **Mono downmix** for every non-music file: 220 of 552 move sounds and 8 of 13 generic sounds are one-channel rips.
     - The per-file pre-gain from `audio-meta.json`.
     - **Lead and end trims**: hits start about 94 ms earlier.
     - An LRU byte budget: 64 MB, or 24 MB when `deviceMemory ≤ 4`.
     - `preload(set)`, `exists(src)` from the manifest, and the element path as a fallback on a miss.
  3. **`voices.ts`**.
     - **Caps**: 32 voices (SFX 20, cries 4, UI 4, amb 4), at most 3 per `src`; the oldest is stolen with a 15 ms fade.
     - **Dedupe**: a restart within 35 ms merges (+1.5 dB, at most +3).
     - **Steal priority**: UI > KO / faint / Mega > hit > move > shout > ambience.
     - **One cry voice per side.**
     - **Spatial model** (§4.5):
       - listener at your Pokémon, panned on the camera's yaw;
       - `sourceAt(x)` matches the sim's x within 2.5 px;
       - pan `clamp(dot / 8 m) × 0.65`; gain `1 / (1 + 0.035 × max(0, d − 5))`;
       - air low-pass 20 → 5 kHz between 15 and 45 m; behind you, −2 dB and at most 9 kHz;
       - long voices update at 30 Hz.
  4. **`install.ts`**.
     - Replace `AUDIO.play/move/gen/sfx/cry` and keep the `this.play` routing, so netsync forwarding and `pvMuted` still intercept.
     - Add `AUDIO.fx` (local, never forwarded), `AUDIO.duck`, `AUDIO.preload` and `synth:` pseudo-sources.
     - **Guest dedupe (F11)**: a forwarded `src` the guest played locally within 400 ms is skipped.
     - The alias `gen('slp')` → `assets/sfx/DUN_Sleep.ogg`.
     - **`move()` checks the manifest**, so the PMD `fx.sound` fallback runs (F6).
     - Wrap `R3D.load` to preload `battleSet(cfg)`: both teams' cries, the moves' sounds and voices, the 13 generic sounds, the sound map, and the weather and arena sounds.
  5. **`hooks.ts`** (wraps whatever is current, so K2's override stays the UI fallback).
     - **The 9 battle `uiBlip` signatures** (§5 C5) map to battle cues:
       - dodge → `_UNK_DUN_Whip` at rate 1.25 ± 4%;
       - full charge → `_UNK_DUN_Twinkle`;
       - rock → `_UNK_DUN_Break` + `EVT_Tower_Quake`; Stealth Rock → `_UNK_DUN_Break`;
       - a move without a sound → a category whoosh;
       - swap refused → `deny`;
       - clash and Mega → nothing (AU2's drone; Mega's own sound).
     - **`fireMove` sets `FIRING`.**
     - **The `hitSound` override**:
       - rate 1.06 / 1.0 / 0.94 / 0.88 (±3%) and gain −3 / 0 / +2 / +3 dB by tier;
       - super effective: +2 dB plus an `_UNK_DUN_Echo_Hit` layer;
       - crit: `_UNK_DUN_Twinkle` at rate 1.6 (a `floatText('Critical!')` flag);
       - not very effective: −4 dB at rate 0.9;
       - tier 3+: `synth:thump`.
  6. **`music.ts` + `music.json`** (§5.1).
     - Battle tracks become `AudioBuffer`s looping on the measured points: e.g. `bw-rival` 15.800-53.993 s, `xy-trainer` 8.580-83.247 s. `spl-elite4` loops whole with a 1.5 s crossfade.
     - Menu tracks stay elements routed into the music bus, and keep their position.
     - A track restarts when it has ended.
     - The `AUDIO.music` facade: its `volume` setter is a no-op, so the music bus follows `vol.music`. `AUDIO.musicSrc` is kept (`render.js` reads it).
  7. **Tools.**
     - `audio-meta.mjs`: M max, RMS, lead and end, and the silent channel per file → `audio-meta.json`, about 60 KB.
     - `audio-check.mjs` fails on a missing `MOVE_SFX` / `VFX.sounds` / voice / music path, or on a battle-blip signature that no longer appears in `battle.js`.
     - `music-loops.mjs`.
  8. **Data and assets.**
     - Grove's `music` becomes `assets/music/sm-rival.mp3`, a shipped but unused track. Today 1 in 8 online fights has no music.
     - Restore the 132 missing move sounds from the 2D project's `assets/sfx-move/`, re-encoded at 128 kbps (+about 5.2 MB). Re-run `tools/deploy-ignore.mjs` and check the 1 GB budget.
- **Verify in the browser** (audio-audit §8)
  - **Stereo**: on headphones, menu blips, the countdown, GO!, a burn and a stat drop are centred, and `numberOfChannels` is 1.
  - **Latency**: call to sound under 40 ms (120-200 ms today).
  - **Pan**: at the opening framing, the foe's sounds pan left or right with it, and yours stay centred.
  - **Mix**: 60 s of CPU vs CPU on Shore and Tower, metered with `ebur128`: the bed at −22 ± 2 LUFS, menu → battle within 2 LU, true peak at most −1 dBTP.
  - **Loops**: seek to `loopEnd − 3` on each track: no click or gap, and no fade in a 3-minute fight.
  - **Missing files**: `node tools/audio-check.mjs` reports 0 missing; Counter and Sheer Cold make a sound.
  - **Stacking**: Bullet Seed ×5 shows at most 3 `_hit` voices.
  - **Memory**: at most 64 MB, flat over 10 battles.
  - **Online**: one Mega sound and one reveal cry on the guest.
  - **Sim**: `node tools/sim-check.mjs 20` unchanged.

### 3D-4 · LD · Loads you can trust (new)
- **Impact** H · **Effort** M-L · **Waits on** G1 (shares `battle3d.ts`)
- **Owns**, all shared (edited after G1):
  - `src/battle/battle3d.ts`: `load`, `attach`, `warmBodies`, and the outer try/catch of `draw` and `preUpdate`;
  - `src/battle/arena.ts` (the build dispatcher); `src/battle/arenas/kit.ts` (`world`, `fog`, `lights`, the `terrain` mask loop, `skyDome`, `done`, a new `buildFallbackArena`);
  - every arena builder (`grove`, `shore`, `crater`, `pass`, `plaza`, `victory`, `plant`, `tower`, `lgpe`);
  - `src/world/props.ts` `loadProps`; `src/world/assets.ts` `loadAssets`;
  - `src/engine/models.ts` (`loadSvIndex`, `loadSpecies`, timeouts); `src/engine/anim/gameFreakClips.ts`;
  - `src/battle/mon.ts` `modelFor`; `src/battle/trainer.ts` `load` / `dispose`; `src/battle/lineup.ts`; `src/game/coords.ts`.
- **Items**
  1. **A load token** (bug-audit B03).
     - `const my = ++this.loadGen`; after every await, a stale load returns (`onProgress?.(1)`).
     - Never render warm-up shots while a battle is on screen (`this.ready && this.idle <= 2`); `attach()` renders them behind the loading overlay instead.
     - A `warming` Set, so a parallel load doesn't warm the same species again.
  2. **An arena registry** (bug-audit B02). Today the title-demo bouts play in the next bout's arena: fighters walk through rocks and float or sink.
     - `Map<id, Promise<ArenaView>>` holds the current arena plus one pending.
     - Arenas build detached: `world()` no longer adds the root to the scene, `fog()` stores fog and background on the view, and `lights()` belongs to the view.
     - `ArenaView.show(scene)` / `hide()`.
     - `attach()` shows the arena whose id is `B.arena.id`, sets the arena origin (bug-audit B20: `coords.ts` takes it from `B.arena` here, not from a build), and disposes the rest except the newest pending one.
  3. **Loading never hangs** (bug-audit B06, 3D part).
     - `buildArena(…).catch(e => { console.error(e); this.arenaId = ''; return buildFallbackArena(this.scene, cfg.arena); })`. The fallback is `world()`, `lights()`, a flat floor and `done()`, with no network; a failure doesn't stick to that arena.
     - The warm-up runs in try/finally: always remove `tmp`, restore the camera and call `onProgress(1)`.
     - `withTimeout(p, 30000)` around the network loaders in `models.ts`, `lgpe.ts`, `props.ts`, `assets.ts` and `gameFreakClips.ts`.
  4. **One failed model never blanks a fight** (bug-audit B07).
     - In `modelFor`: `spawnModel(id).catch(e => { console.warn('model', id, e); return spawnModel('missing:' + id, speciesById(id)?.height); })`, i.e. the doll stand-in.
     - `attach()` gets a `.catch`, so `ready` always lands.
     - `attach()` sets `window.BODYV3D = []` first thing.
  5. **3D faults stay local** (bug-audit B01, 3D part). Try/catch around the bodies of `Battle3D.draw` and `preUpdate`: log once and skip the 3D frame, so the 2D menus and HUD stay usable.
  6. **Late trainers are disposed** (bug-audit B19). `TrainerView` gets a `dead` flag in `dispose()`; a model that resolves afterwards is disposed at once.
  7. **No request storm** (bug-audit B18). A failed lineup slot stays `{ failed: now }` and retries after 15 s.
  8. **The terrain mask bake** (perf P4 steps 1-2; measured at 280-520 ms per arena build).
     - Write the three channels directly, without a per-texel array, and loop the ponds without a spread.
     - Cache the encoded `Uint8Array` per arena id at module level, which covers title-demo cycling and rematches.
  9. **Prop packs are cached** (perf P12). A module-level `Map<url, Promise<…>>` in `loadProps` and `loadAssets`; cached geometries are marked `userData.shared` and skipped by `done().dispose`.
  10. **Parallel loads** (perf P5.1-3).
      - The three index fetches run under `Promise.all`, with `cache: 'no-cache'` in production (ETag) and `'no-store'` in dev.
      - `loadSpecies` starts the HOME json, the GameFreak clips and the custom clips together with the GLB.
      - Each arena builder starts every `loadProps` / `loadAssets` promise at the top, before `terrain()`.
  11. **The sky draws after the opaque scene** (perf P2). In `skyDome`, `sky.renderOrder = 1000`: depth test stays on and depth write off, so covered pixels fail early-z. Worth 1-2 ms on plaza, crater, shore, victory and tower. It rides here because LD already owns the arena build path.
- **Verify in the browser**
  - The B02 logger (`setInterval(() => console.log(B && B.arena.id, R3D.battle.arena && R3D.battle.arena.root.name), 1000)`) always matches over 3 title bouts. Shore, crater and victory bouts keep their feet on the ground.
  - Leave the title mid-card and start a fight: no flashes, and no stray groups in `R3D.battle.scene.children`.
  - Block `*world/props.glb` in DevTools and pick Sunlit Grove: the fight starts on the fallback floor, or Back works. Unblock: Grove loads.
  - Block `*models/sv/*`: doll stand-ins fight in a visible arena.
  - `console.time` around the masks: under 5 ms on a second build. No long task over 50 ms at a title arena swap.
  - The Fast 4G cold waterfall: parallel index fetches, and HOME species in two phases.
  - `?perf=flat-sky`: the GPU delta drops, and screenshots are identical.

### 3D-5 · S2.P1-P3 · Battle view: crosshair, lock-on, aerial, winner framing
- **Impact** M · **Effort** M · **Waits on** S2.P0, G1 (the `overlay()` hit-marker hook)
- **Owns** row S2 (as 3D-1).
- **Base** (VISUAL-PLAN S2)
  1. **P1.**
     - Read `window.ZA` tokens with literal fallbacks; retire `#e8456b`, `#35e6d6` and `#7ff6ff` in `battle3d.ts`.
     - Crosshair: white arcs, `#ff8a9a` on target, an `accent` dot, 1.75u white over 3.5u navy.
     - `portrait.ts` `rect.r` = 6 (O9).
  2. **P2.**
     - Lock-on brackets: 2.5u white over 4.5u navy at 0.55, radius 1.4R → R in 180 ms; plus `onFoe`.
     - The chevron alert bar is retired; the clash meter moves to H.P2-P3.
     - `aerial()` and `demoAerial` (visual-front §3d.4).
  3. **P3.** `offsetLook` (visual-endcaps §4d.9); the `camShoulder` A/B flag, default off.
- **Folded in**
  4. **HUD seat strength per arena** (premium E2).
     - `ArenaView.hudSeat`: default 0.34, with per-arena overrides from X's contrast CSV. Expect 0.40-0.46 on pale stone and snow, 0.20-0.26 on dark scenes.
     - `R3D.hudSeat`, and `R3D.flashK` (0-1, from `battle3d.ts`'s flash and impact amount).
  5. G1's hit markers follow the lock brackets.
- **Verify in the browser**
  - VISUAL-PLAN S2 and §4.2 3D framing.
  - A lock-on capture at 1536×864.
  - The aerial clears the cliffs on all 8 arenas.

### 3D-6 · G2 · Big moments: Poké Balls, the intro, the final KO, the victory (new)
- **Impact** H · **Effort** L · **Waits on** LD (the load/attach structure, the `fresh` flag), S2.P1-P3 (`aerial`, `offsetLook`), G1 (juice, cinema clock); soft AU1 (`AUDIO.fx`, `AUDIO.duck`)
- **Owns**
  - **New**: `src/battle/director.ts`, `src/battle/pokeball.ts`, `src/battle/fx/ko.ts`, `src/battle/fx/intro.ts`.
  - **Shared**:
    - `camera.ts`: `cine(w, pos, look, fov?, roll?)`, plus `keepClear` and the rock test exported as one occlusion helper;
    - `renderer.ts`: a letterbox `bars` uniform;
    - `battle3d.ts`: Director precedence, `ZA_CINE`, the intro arm and skip, the warm ball;
    - `mon.ts`: `reveal()` with `held`, and `celebrate()`;
    - `trainer.ts`: the `TrainerActor` interface;
    - `vfx.ts`: the ball in `warmUp`, the recall tether;
    - `fx/mega.ts`;
    - `tools/sim-juice.mjs` (the KO patches), regenerating `battle.js` and `netsync.js`;
    - `src/game/globals.d.ts`.
- **Ground rules**
  - **Cinematic cameras only while the sim is held** (game-feel F11): the countdown, the KO hold, `B.over`, Mega. Aim always comes from the gameplay pose.
  - **Trainers are framed wide or from behind**: their arms clip today. Everything talks to `TrainerActor { root; play(name, once); hand(out); releaseAt(clip) }`, so the planned part-based trainer plugs in later.
- **Items**
  1. **The Director** (wow F0).
     - `class Director { busy; hideHud; skippable; play(name, shots, opts); update(realDt, ctx); skip() }`.
     - Shot blends: cut, ease, whip. Shots: `twoShot`, `heroLow`, `overShoulder`, `orbitPoint`, `pullBack`, plus S2's `aerial()`.
     - Every shot runs the shared occlusion test (flip the arc, or pull in, when blocked) and `keepClear`.
     - Precedence: Mega > Director > gameplay.
     - The letterbox uniform goes 0 → 9% of VH in 0.2 s.
     - `window.ZA_CINE` publishes 0-1; K2's fade hides the HUD.
  2. **The final-KO cinematic** (game-feel 4.7; timeline there).
     - **Sim patches** (`juice ko`, `juice ko clock` and the netsync `ko` field): `KO_HOLD = 1.0`, then `koT 0.6`, so KO to `B.over` stays about 1.6 s, as today.
     - **0-0.08 s**: a full freeze, the full impact frame, trauma +0.6.
     - **0.08-1.0 s**: cinema time at 0.25× for both fighters. The `KoCine` orbits the fainting Pokémon: `D = H × 1.5 + 2.4`, starting 70° off the attacker-to-victim bearing, sweeping 40° with ease-out, FOV 48, `dim` 0.35.
     - **1.0-1.6 s**: cinema ramps back to 1×. A 0.2 s blend to the winner shot: `camPos = centre + facing × (H × 1.3 + 2.8) + right × 0.8`, FOV 52. The winner plays Happy if it has the clip, else Roar once, with a cry; their trainer plays `yes`.
     - **A double KO** orbits the midpoint of the pair. Guests get all of this through `B.ko`.
     - **A mid-match KO** keeps the 0.18 s hold, with no camera takeover: a 0.06 s freeze, then cinema 0.5×, and trauma +0.5.
     - Music: `AUDIO.duck?.('ko', …)`.
  3. **The outro** (game-feel 4.8, wow #2).
     - The winner shot drifts at 6°/s under the results, framed by `offsetLook` so E's column and ring leave the winner visible.
     - `MonView.celebrate()` plays Roar once, with a hold flag so `update()` doesn't re-pick Idle.
     - Two confetti bursts (`SH.bit` / `SH.petal`) in the winner's side colour (`you` `#4faecc` or `foe` `#dc5f6f`).
     - The loser's trainer plays `sad`.
  4. **Poké Balls** (wow #3), `pokeball.ts`.
     - A procedural toon ball: `#e8342c` / `#f4f4f4` hemispheres, a black band and a white button, about 400 triangles at 0.16 m. The lid pivots open 0 → 110° in 0.12 s.
     - `throwArc(from, to, apex, dur, onOpen)`, `streak`, `pop`, `recall`.
     - `TrainerModel.handW(out, 'R' | 'L')`. The throw's release time is measured once per GLTF at the peak `RHand` speed, the way `measureSpecies` measures attack impacts.
     - Mid-fight swaps get a 0.15 s streak plus a pop at the body while it grows; recalls a red tether (a `LaserRig` with a red palette, 0.3 s) to the ghost.
     - The ball is warmed in `Vfx.warmUp`.
  5. **The battle intro** (game-feel 4.9; VISUAL-PLAN Q3: +1.2 s on a fight from Loading, none on Rematch or Restart).
     - **Arming.** A fight is fresh when `load()` ran since the last `attach()`. On its first frame with `B.countdown ≥ 2.9` (offline or host only; guests get `cd`), add 1.2 s.
     - **Phases** (timeline and shot positions in game-feel §4.9):
       - aerial and marquee;
       - the foe's throw, burst and reveal, with Roar and a cry;
       - your side, from behind your trainer;
       - the swoop into the gameplay pose.
     - `MonView` stays hidden until `reveal()`, and `TrainerView` doesn't auto-throw on the first send-out.
     - **Skip**, offline only: OK, M1 or DODGE during the first phases sets `B.countdown = min(cd, 1.0)`.
     - **First cries** (game-feel F9). While a fresh fight isn't on screen yet, `AUDIO.cry` calls queue, and the intro plays them at each reveal; with the intro off, they play at GO.
     - `OPTS.intro` Full / Off.
     - Publish `R3D.battle.intro = { phase, t, len }` for P.P3.
     - Add the aerial pose to the warm-up shots.
  6. **Mega with the Key Stone** (wow #5).
     - A first beat of about 0.8 s on the trainer, low 3/4 front at FOV 40, with a `K.flash` flare at `LHand`.
     - The strands start at the wrist; their start in the design timeline moves from T 0.14 to about 0.38.
     - The 3.64 s sync with the Mega sound is kept.
- **Verify in the browser**
  - Force the last KO (`activeMon(B.sides[1]).hp = 1`, then hit) and frame-step `B.ko.t` through 0-1.6 s on all 8 arenas: the camera never enters terrain or rocks, the letterbox clears, and the HUD fades.
  - `sim-check`: `B.over` arrives about 1.6 s after the KO.
  - Every intro phase on all 8 arenas; a Rematch has no intro; skip works offline only.
  - Host and guest stay in lock-step for the KO and the intro.
  - Spam swaps 1-6 on grove: the ball reaches fliers too, and the first throw causes 0 shader builds.
  - The framing matrix: Pikachu, Gyarados, Snorlax, an airborne Charizard, Exeggutor and Staryu, on grove and victory, at 1536×864 and one phone size.

### 3D-7 · G3 · The world reacts (new)
- **Impact** M-H · **Effort** M-L · **Waits on** G1 (tiers and events), LD (kit structure); soft AU1 (`AUDIO.fx`)
- **Owns**, all shared:
  - `src/battle/vfx.ts`: the light pool and `lightPass`, `shatter`, skid / slam / landing;
  - `src/battle/fx/kit.ts`: a ring buffer of recent `flash()` events;
  - `src/battle/arenas/kit.ts`: `solids()` break events, `lights()` keeping its base values, `skyDome` weather uniforms, `done().update` easing the weather, `ArenaView.react(x, z, strength)`;
  - the arena builders (their react recipes, and the snow tint in the terrain shade);
  - `src/engine/renderer.ts` (the bloom threshold as a uniform); `src/world/wind.ts`;
  - `src/battle/battle3d.ts` (drains the arena events; lightning).
- **Rules**
  - Lights are a fixed pool, created in the `Vfx` constructor before the warm-up compile. Never add, remove or hide one mid-battle; drive intensity only.
  - Weather and night looks are uniforms only, never new shader permutations.
- **Items**
  1. **Moves light the arena** (wow #4).
     - Four `PointLight`s, with no shadows, about 9 m range, decay 2 and intensity 0.
     - `lightPass()` takes the top 4 by strength over distance to the camera: laser mouths and contact points, charging orbs, big projectiles, `K.flash` events and the Mega cocoon.
     - Intensity eases 30 ms up and 150 ms down, in `palOf(type).main`.
     - `OPTS.lights` 4 / 2 / Off is read before load. If `?perf` shows more than +1 ms on plaza or crater, or `autoScale` steps down, the default becomes 2.
  2. **Cover that shatters** (wow #7).
     - The first frame a rock goes missing, `solids()` pushes an event and hides the prop (no more sinking).
     - `Vfx.shatter(e)`:
       - stone: `K.rockBurst(x, y, z, 10, 5, r × 0.35, colour, 5)`, a `K.puff` of dust, a `K.shock` ring and a small camera kick;
       - barrels: Fire type bits, an orange flash and smoke;
       - tombs: a purple swirl.
     - Sounds through `AUDIO.fx`: `_UNK_DUN_Break.ogg`, `_UNK_DUN_Shatter.ogg`.
  3. **Weather changes the world** (wow #14). `wxAmt` and `wxCol` in `skyDome` and `lights()`, easing toward `B.field.weather` over 2.5 s:
     - **Rain**: sun ×0.35, a cooler hemisphere ×0.7, fog distance ×0.5 in slate, `w.soak` → 1. Lightning every 6-14 s (`view.flash` blue-white, 0.12 s), with `thunder.mp3` 0.6 s later.
     - **Sun**: sun ×1.35 and warmer, bloom threshold down.
     - **Sand**: ochre fog from 8 m (near) to 45 m (far), an orange sun ×0.6, wind ×3.
     - **Snow**: pale fog, hemisphere ×1.1, terrain tops whitening over 20 s through `snowAmt`.
  4. **Arenas react to big hits** (game-feel 4.16). Tier-4 hits and KOs within 6 m:
     - grove: leaves fall;
     - victory and crater: dust, pebbles and trauma +0.05;
     - pass: a snow puff;
     - plant: a spark arc;
     - tower: a purple wisp.
     - At most one per 0.5 s.
  5. **Weight** (game-feel 4.17).
     - Skid puffs and a ground streak while knockback is above 260 px/s.
     - A slam (puffs, debris, trauma +0.12, `EVT_Tackle.ogg`) when knockback speed drops 60% within 0.6 m of a rock or the wall. Cosmetic only, no damage.
     - A heavy landing (H > 2 m) gives a `K.shock` ring of 1.4 × radius and trauma +0.08.
- **Verify in the browser**
  - `?perf` on plaza and crater before and after: effect lights at most +1 ms, and `autoScale` holds 1.0.
  - 0 node builds the first time a light or a weather engages.
  - Flamethrower on pass and plaza: pale bodies (Lapras, Snorlax's belly) are not blown out.
  - Each weather on all 8 arenas at 1536×864.
  - Break every breakable kind on victory, plant and tower.
  - A Close Combat next to a rock shows a skid, then a slam.

### 3D-8 · S1 · The 3D stage
- **Impact** M · **Effort** S-M · **Waits on** none
- **Owns** VISUAL-PLAN row S1: `src/battle/stage.ts`, `src/r3d.ts` (`showcase(…, type)`, `trainerReact`, `calm`), optionally `src/bake.ts`.
- **Base** (VISUAL-PLAN S1; visual-builder §4e, visual-menus §5d.2-3)
  - The gradient `backgroundNode`, the `ShadowNodeMaterial` floor, `tint(type | 'trainer' | preview)`, framing ×1.3 and the push-in.
  - The trainer tint and `trainerReact`.
  - `R3D.calm` set from `ZA.calm`.
- **Folded in**
  1. **No model leaks** (bug-audit B08).
     - `showcase()` disposes the previous model (`disposeModel`), and disposes a late arrival when the selection has already moved on.
     - `preview()` stamps a `used` time and evicts views unused for 30 s (or keeps at most 3).
  2. **Share the post chain** (perf P17). One `View` shared with `Battle3D` (they never render in the same frame: swap `scene` and `camera`), or dispose the Stage's pipeline on scene exit. Today about 65 MB of targets stay allocated.
  3. **Origin** (bug-audit B20): `Stage.preview()` sets the arena origin from the preview battle's arena.
- **Verify in the browser**
  - VISUAL-PLAN S1: the backdrop's orientation on WebGPU and WebGL2; its colour within ±12 per channel of the 2D stand-in.
  - Flip between editor slots 20 times: `renderer.info.memory` stays flat.
  - `renderer.info.memory` after leaving the builder is back near the battle-only numbers.

### 3D-9 · AU2 · Music flow and battle cues (new)
- **Impact** M-H · **Effort** M · **Waits on** AU1, G2 (`B.ko`, the intro's cries); soft G1 (`B.jx`, `juice.beat`)
- **Owns**
  - **New**: `src/audio/director.ts`.
  - **Shared**: `src/audio/music.ts`; `src/data/trainers.json` (a `pinch` field, only after the user says yes), with `tools/sync-arenas-ui.mjs`.
  - **Optional**: `public/assets/music` trims with `ffmpeg -t <loopEnd + 0.5> -c copy` (−3.8 MB).
- **Items** (audio-audit §4.3, §5.2-5.5, §6)
  1. **`director.ts`** on its own requestAnimationFrame (under 0.05 ms per frame). It reads `B`, `SCENE` and `R3D.battle`, and is derived entirely from synced state, so host and guest agree.
  2. **Ducks** (§4.3):
     - **Pause**: −8 dB plus a 1.2 kHz low-pass, in over 200 ms and back over 300 ms.
     - **Mega**: −12 dB.
     - **Clash start**: −6 dB. **Tier-4 hits**: −6 dB (20 / 80 / 300 ms).
     - **Send-out cries**: −3 dB. **SFX density**: −1.5 dB per busy voice, at most −4.
     - **Final KO**: −10 dB plus a 700 Hz low-pass.
     - **`B.over`**: fade over 0.6 s.
     - **Your HP under 25%**: −4 dB plus a 2.2 kHz low-pass.
     - **Hidden tab**: `ac.suspend()` while `OPTS.muteBg`.
  3. **Scene flow** (§5.2):
     - one track across the hub screens;
     - Menu ↔ Teams crossfades over 0.8 s, and each resumes its position;
     - Setup → Loading fades the menu track over 0.6 s;
     - the battle track starts at "3" with a 50 ms fade;
     - Flowery crossfades over 1.0 s;
     - `B.over` → stinger → the results bed (the menu track at −6 dB over 2 s);
     - Rematch restarts the battle track; Quit fades.
  4. **Stingers** (§5.4). The music fades, then the stinger plays at +0.35 s. Synth stand-ins:
     - victory: C5-E5-G5 at 110 ms a note, then a C6-E6-G6 chord, plus a noise cymbal;
     - defeat: E4 → C♯4 on a filtered triangle.
     - A ripped jingle replaces the synth if the user supplies one.
  5. **Battle states** (§5.3): the intro plays at −3 dB, opening to 0 at GO! over 0.4 s.
  6. **Clash audio** (game-feel 4.11).
     - Start: `_hitSuper` at rate 0.75, plus `_UNK_DUN_Clank`, plus a thump.
     - Sustain: a drone of two saws at 110 and 165 Hz through a band-pass at `400 + 1200 × f`, bending up 3 semitones while `f > 0.6`.
     - Win: `_UNK_DUN_Shatter_2` plus `EVT_Tower_Quake`.
     - The drone stops within 80 ms of the clash ending.
  7. **Charge** (game-feel 4.12).
     - Your riser: a saw through a low-pass, 180 → 540 Hz and 600 → 3200 Hz following `pow`, with a shimmer at full.
     - The foe's wind-up warning: `DUN_Charge.ogg` at the foe.
  8. **Small cues** (§6 table):
     - near miss: Twinkle at rate 1.4;
     - heals of 4% or more: `_heal`;
     - weather and terrain starts: their move sounds;
     - spikes: `DUN_Throw_Spike`;
     - lock-on on and off: blip pairs;
     - crossing 25% HP: `_UNK_DUN_Suspense`, then the heartbeat, which follows `juice.beat` (game-feel 4.14);
     - weather beds: synthesised noise;
     - the confirm tick for your hits: 2.6 kHz for 25 ms, plus 2 semitones for super effective, two notes for a crit, three for a KO (game-feel 4.4).
  9. **Arena ambience** (game-feel 4.16 table): one-shots every 5-12 s on the amb bus, never the same twice in a row, silent in cinematics and the pause.
  10. **The title demo** runs on the −12 dB demo bus, with attack shouts off.
  11. **Mute key** (flow R19): M toggles mute during a fight or the pause, with a toast; never while a text field is active.
  12. **[ask] Cry policy** (§4.4): one cry voice per side always. Shout frequency keeps the 2D game's (70%, at least 1.4 s apart) until the user picks the quieter policy.
  13. **[ask] Pinch music** (wow #6, §5.5): a crossfade over 1.2 s to `sm-rival` or `bw2-kanto-gym-leader` (0 new bytes) when either side is down to its last Pokémon. Default Off until the user answers.
- **Verify in the browser** (audio-audit §8 Music flow; premium B4)
  - Menu → Teams → Menu → Setup → fight → pause → resume → win → rematch → back, plus an Alt+Tab mid-fight:
    - crossfades, not cuts; the menu track resumes its position; the rematch restarts the intro;
    - muted while the tab is hidden.
  - An `AnalyserNode` RMS log of the same path shows no step larger than 6 dB within 20 ms.
  - The pause sounds muffled within 200 ms.
  - A clash drone; the stingers; ambience never repeats back to back.

### 3D-10 · PF1 · Perf: cheap wins (new)
- **Impact** M · **Effort** M · **Waits on** G1 (`?perf` to measure)
- **Owns**, all shared:
  - `src/battle/fx/quads.ts`, `src/battle/particles.ts`;
  - `src/battle/mon.ts` (`modelFor`, `prepMega`, `update`); `src/battle/portrait.ts` (`draw`, `aim`);
  - `src/battle/arenas/kit.ts` (the `tallGrass` tick, `lights()` shadow extents); `src/world/props.ts` `instanceProps`;
  - `src/battle/vfx.ts` (`status`, `buildTerrain`); `src/battle/arenas/pass.ts`, `crater.ts`;
  - `src/engine/renderer.ts` (the composite target, quality presets, fps); `src/r3d.ts` (`setQuality`, `fps`); `src/engine/models.ts`, `src/engine/tex.ts` (anisotropy);
  - `tools/import-assets.mjs` and `tools/import-ui.mjs` (the data emit only) and `tools/deploy-ignore.mjs`;
  - the build config, for the Draco duplicate.
- **Items** (perf-audit)
  1. **Soft particles** (P7 steps 1-2).
     - `QuadBatch.flush` sets `mesh.visible = n > 0`, so empty frames skip the 8 MB depth copy and the pass restart.
     - Split the air batch: a hard batch for most shapes, and a small soft batch (glow, smoke, flame, powder, band, pillar, swirl) hidden when empty.
  2. **Bench bodies out of the scene graph** (P13).
     - Only the active body (and a recalling ghost) stays attached.
     - `update()` calls `mod.root.updateMatrixWorld(true)` after `root.updateMatrix()`, and `Portrait.draw` reads `head.node.matrixWorld` without re-walking the side.
     - `warmBodies` attaches every body for its two frames.
  3. **Per-frame garbage** (P16).
     - `portrait.ts` `aim`: a `Float32Array` scratch with `subarray().sort()`.
     - One reusable `BODYV3D` entry per side.
     - The `tallGrass` tick's `filter`/`map`, and `vfx.ts` `status` closures.
  4. **Fewer shadow casters** (P8 steps 1 and 3).
     - `instanceProps` stops casting shadows from props under about 0.35 m (`Rock_Path_*`, `Fern_1`, `Mushroom_*`, `Plant_1`, `Plant_2`).
     - The shadow camera shrinks from `HX + 10` / `HZ + 14` to the court plus about 8 m.
  5. **GPU nits** (P18).
     - The composite RTT becomes `UnsignedByteType` after `renderOutput`.
     - The field-terrain overlay uses a texture lookup instead of a Perlin per pixel.
     - Pass: fewer, larger haze sprites, fading within 4 m of the camera.
     - Crater lava and the 3D-Worley pools use a 2D Worley with a time offset.
     - Anisotropy 4 on touch devices.
  6. **Quality presets and FPS** (flow R7 hooks).
     - `R3D.setQuality('auto' | 'performance' | 'quality')`: Performance = BUDGET 1280×720 with a scale floor of 0.5; Quality = BUDGET 2560×1440 with `autoScale` off.
     - `R3D.fps` from `autoScale`'s measurement. Both are read from `OPTS` at boot.
  7. **Faster boot** (P14; measured about 200 → 35 ms).
     - The importers emit `window.SPRITES = JSON.parse('…')`, and `dex.js`'s learnsets become a lazy getter.
     - Change the importers only, then diff `public/`: only `public/ui/sprites.js` and `public/sim/dex.js` may change.
  8. **Site weight** (P19).
     - Keep three's default Draco decoders out of `dist` (the game loads `public/draco/`).
     - Drop `public/arena/*.glb` from the deploy once `lab.html` is checked.
     - **Keep `public/sim/core.js` and `public/sim/sprites.js`**: `tools/sim-check.mjs`, `balance-check.mjs` and `terrain-check.mjs` load both. Only exclude them from the deploy.
- **Verify in the browser**
  - `?perf=no-soft` delta before and after; a WebGPU capture shows one scene pass on quiet frames.
  - Draw calls (main and shadow) drop; the `updateMatrixWorld` self time drops.
  - The Memory panel's MB/s over a 60 s fight drops.
  - The Performance panel's "Evaluate script" for the two data files: about 200 → 35 ms.
  - Screenshots unchanged.

### 3D-11 · PF2 · Perf: the big ones (new)
- **Impact** M-H · **Effort** L · **Waits on** PF1, LD
- **Owns**
  - **Shared**:
    - `src/battle/arenas/kit.ts` `terrain`, plus the `shade` / `emissive` / `cliff` callbacks in `grove.ts`, `shore.ts`, `crater.ts` and `pass.ts`;
    - `src/engine/toon.ts`, `fxmat.ts`, `anim/EyeController.ts`, `models.ts`;
    - `src/battle/mon.ts`, `anchor.ts`, `battle3d.ts` (`attach`, `warmBodies`), `lineup.ts`, `portrait.ts`;
    - `kit.ts` `solids` / `ownCopy`; `tools/make-arena.mjs`.
  - **New**: `tools/body-meta.mjs`, `src/data/body-meta.json`.
- **Items** (perf-audit)
  1. **Bake the terrain** (P1; est. 2.5-4.5 ms on a GTX 1060-class GPU, 7-12 ms on an Iris Xe).
     - At the end of `terrain()`, render the static shade once in UV space into a 2048² RGBA8 target with mips (`vertexNode = vec4(uv().mul(2).sub(1), 0, 1)`).
     - The live material samples it and recomputes only the soak mix, shore `wetD`, crater `throb` and pass `sparkle`.
     - About +22 MB of VRAM per arena, freed by `dispose`.
  2. **Share character node graphs** (P3; est. 1-1.5 s per 6v6 start).
     - Module-level uniforms with `onObjectUpdate` reading `object.userData.toon` (flash, tint, tintAmt, rim, rimAmt, fade).
     - `materialReference` for the iris map, transform and visibility; `fxMaterial` colours the same way.
     - Then simplify `warmBodies` and `load`.
  3. **Body data computed offline** (P6).
     - `tools/body-meta.mjs` writes per species: the loop lifts, the attack impact times and durations, the idle box, and the mouth, back and head anchors as bone name + offset.
     - At runtime, use the file when present and copy anchors from the first copy of a species by bone name.
  4. **Instance the cover** (P8 step 2). Hit flash becomes an instance colour, and the break sink lives in the instance matrix. Check first whether `solids()`'s crown fades are still needed now that the lens dissolve ships.
  5. **Battle-setup head-cams** (P9).
     - One atlas target (4×3 cells, at most 1152×864).
     - Re-shoot 3 tiles per frame, round-robin (15 Hz each); a blink forces its tile.
     - Composite from the atlas every frame.
  6. **Restart and Rematch reuse the bodies** (P10). When both sides field the same species and trainers, `rebind(side)` the existing views and reset their state, and skip `warmBodies`.
  7. **Share textures** (P11 = bug-audit B17).
     - Clone only the eye and mouth maps `EyeController` moves; `disposeModel` frees only owned clones (`userData.ownCopy`).
     - `applyHomeBinding` keys prepared textures by (sheet, channel, wrap, repeat, offset).
     - Warm-up copies drop their owned textures and mixers but keep their materials.
     - An LRU of about 40 on `speciesCache` and `gltfCache` that skips ids with live copies.
     - Drop every lineup slot in `attach()`.
  8. **Masks offline** (P4 step 3). `tools/make-arena.mjs` writes the masks as a PNG next to the terrain data (about 100-250 KB each).
- **Verify in the browser**
  - `?perf=flat-terrain` delta on grove, crater and pass; screenshot pairs with a mean absolute difference of at most 2/255 on the floor; `autoScale` holds 1.0 through a 2-minute fight.
  - Node builds from `attach()` to ready: about 0 for species already shown this session.
  - A Rematch reaches the countdown at least 1 s sooner.
  - Two copies of one species: hit one and only it flashes; their eyes move independently.
  - `renderer.info.memory.textures` after 5 battles is about the same as after 1.
  - Setup-screen draw calls fall to about a quarter.

### 3D-12 · DEV · Input and device hardening (new)
- **Impact** M · **Effort** S-M · **Waits on** none
- **Owns**, all shared:
  - `src/game/input.ts` (`pad()`, the mouse deltas, `requestLock`);
  - `src/battle/camera.ts` (the non-finite guard, the single crosshair march);
  - `src/battle/battle3d.ts` (`preUpdate`'s finite guards, the dev warning);
  - `src/main.ts` (boot error path); `src/engine/renderer.ts` (`onDeviceLost`, the DPR listener);
  - `src/battle/trainer.ts` `trainerFor`.
- **Items**
  1. **Phantom pads, 3D side** (bug-audit B13): `pad()` uses standard pads only, or the same "has been active" filter as K2.
  2. **Camera spikes and NaN** (bug-audit B14).
     - Drop non-finite deltas, deltas over 300 px, and the first event after each lock.
     - `requestPointerLock({ unadjustedMovement: true })`, retried without options when rejected.
     - `camera.update()` resets via `this.reset(me, foe)` (and logs once) when yaw, pitch, dist, pos or look goes non-finite.
     - `preUpdate` writes aim into the sim only when it is `Number.isFinite`.
  3. **Renderer failure and device loss** (bug-audit B15, 3D side).
     - `main.ts` catches a `createRenderer` failure, still runs `initInput` and `BOOT`, sets `window.R3D_ERROR`, and writes "3D could not start (reason). A current Chrome or Edge is needed." into `#boot`.
     - `renderer.onDeviceLost = (info) => { window.R3D_LOST = info.message; }`.
  4. **Trainer picks, 3D side** (bug-audit B12). `trainerFor` prefers an explicit `p.tr3d` (checked against `TRAINER_LIST`), and reads `STORE` only for the side at `meIdx()`.
  5. **Nits** (bug-audit).
     - `crosshairPoint` and `crosshairPitch` march the ray once.
     - `renderer.ts` listens to `matchMedia('(resolution: …dppx)')`.
     - Warn in dev when three's private `_nodes.nodeFrame` is missing.
- **Verify in the browser**
  - `R3D.battle.camera.yaw = NaN` mid-fight: the camera recovers on the next frame.
  - `dispatchEvent(new MouseEvent('mousemove', { movementX: 5000 }))` while captured: no jump.
  - The B13 phantom stub: the camera doesn't spin.
  - Throw inside `createRenderer`: a message instead of a black page (with NET: the title message).
  - The B12 two-window test.

---

## 5. Where the docs disagree, and what this plan does

| # | Topic | The docs said | This plan |
|---|---|---|---|
| C1 | Damage-number colours | visual-hud §2.6: crit `#ffef5a`, super effective `#ff7a59`, not very effective `#bbb`. game-feel 4.10: `#ff9a59`, `#a9c6e6` | VISUAL-PLAN §1.2 wins: `#ffd447`, `#ffb36b`, `#b9cfe6` |
| C2 | Colours in the improve docs | `#7ff6ff` (dodge ribbon and rim), `ZA.pink` (KO marker, arcs), `#27b6da` / `#e8456b` (clash meter), `#ff1e3c` / `#ff2a4a` (low HP, hits taken), a gold MVP chip | Tokens only: `accent` (dodge), `foe` `#dc5f6f` (KO marker, arcs, foe half of the meter), `you` `#4faecc`, `hpR` `#ef5350` (low HP, hits taken). MVP is a mint pennant |
| C3 | Who owns music | premium B4: a K2 wrapper of `AUDIO.playMusic`. game-feel 4.18 and wow #6: music routed in `za-theme.js`. audio-audit: `src/audio` | **One music graph in `src/audio` (AU1, AU2).** K2 does not wrap `playMusic`. E's pause muffle and P's fade into Loading are driven by AU2's director from state |
| C4 | Who owns UI sound | premium B1: K2's Web Audio voices. audio-audit: the engine's UI bus | K2 builds the UI voices on `AUDIO.ac` and `ZS.bus`; AU1 adopts both. One AudioContext |
| C5 | The sim's `uiBlip` calls | VISUAL-PLAN §1.8 maps every call by frequency band | K2 passes the 9 battle signatures through untouched; AU1 maps them to battle sounds (audio-audit F7) |
| C6 | Settings layout | flow R7: five tabs (CONTROLS, CAMERA, AUDIO, VIDEO, ACCESSIBILITY) | VISUAL-PLAN M: one list with CAMERA, AUDIO, DISPLAY and INFO sections and a detail card; flow's rows kept (M.P1-P4 item 7) |
| C7 | KO → results timing | wow #1: a 0.9 s freeze plus slow motion, so the match ends about 3.3 s after the hit | game-feel 4.7: `KO_HOLD` 1.0 s, then `koT` 0.6 s, so `B.over` still arrives about 1.6 s after the KO |
| C8 | Intro length | wow #9: +4.4 s (Full), 1.6 s (Short) on rematches. flow R17: inside the 3 s | VISUAL-PLAN Q3: +1.2 s on a fight from Loading, none on Rematch or Restart. Settings: Full / Off |
| C9 | Results backdrop | game-feel 4.8: a left gradient. wow #2: a 0.45 dim or a side panel | VISUAL-PLAN E: bands, then the winner between the results column and the record ring; G2's winner shot is framed by `offsetLook` |
| C10 | Mouse ↔ pad switch | ui-code #8: 4 px | premium A4: 8 px within 150 ms, not under pointer lock or in a live fight |
| C11 | HUD alpha fix | ui-code: "H's first commit, K2 depends on it" | H.P0 runs before K2 in lane UI, so ownership stays with H |
| C12 | The CLASH word | game-feel 4.11: a two-tone splash at the contact point | A stamp in the banner slot (visual-hud §2.6): centre exclusivity (rubric L7), and `zaSplash` is being retired. The tug meter stays, in H.P2-P3 |
| C13 | Cries under the loading screen | game-feel: a `za-theme.js` stub of `AUDIO.cry` inside `startBattleA`. audio-audit: an engine queue | G2's src queue only: the intro plays them at each reveal, or at GO when the intro is off. AU2 adds no second queue |
| C14 | Removing the boot splash | flow R9: a `BOOT` wrapper | F's poller. NET owns the only `BOOT` wrapper (bug-audit B16) |
| C15 | `public/sim/core.js` and `public/sim/sprites.js` | bug-audit and perf P19: unused, delete them | Keep both: the headless checks (`tools/sim-check.mjs`, `balance-check.mjs`, `terrain-check.mjs`) load them. Exclude them from the deploy only |
| C16 | `touch.js` | ui-code §5.4: cache through an import-ui patch | `touch.js` is hand-written (no importer writes it): H.P1 edits it directly |
| C17 | Adding the intro time to the countdown | wow #9: patch `tools/import-ui.mjs` (regenerates `ui.js`) | G2 adds it from `src` on the first frame of a fresh fight, so lane 3D never regenerates `ui.js` while lane UI wraps it |
| C18 | Hitstop length | game-feel 4.5: 30-100 ms by tier | Kept, as wall time only: damage, `B.time` and `DMG_SCALE` untouched; at most +0.4 s of wall time per KO (`sim-check`). If the user objects, the `HITSTOP` table goes back to today's 15-60 ms and local hitstop stays |
| C19 | World data in `world3d.js` | audio-audit §7.10: re-run the UI importer | `tools/sync-arenas-ui.mjs`, which rewrites only the `ARENAS` and `TRAINERS` lines |
| C20 | Effect lights default | wow #4: 4 lights | 4, dropping to 2 if `?perf` shows more than +1 ms or `autoScale` stepping down on plaza or crater (the user's PC is slow) |

---

## 6. Not doing, and why

| Item | Source | Why not |
|---|---|---|
| Any change to damage pace, `TUNE.DMG_SCALE` or per-move balance | all | The user's own dial. Changed only when they ask |
| Beam Struggle (mash to push a clash) | wow #11, game-feel 4.11 [ask] | A rules change. Needs the user's yes and a balance check first |
| Super-move cut-ins, with a 0.35 s freeze | game-feel 4.19, wow #10 | Z-A has no cut-ins, so it is a style risk; it covers the screen and changes timing. Show the user a capture first |
| Perfect-dodge slow motion | game-feel 4.13 [ask] | A timing change. Offline opt-in at most, and only if asked |
| A centre "CLASH!" splash | game-feel 4.11 | Centre exclusivity; replaced by the banner-slot stamp (C12) |
| Colour assist (foe accents to amber, HP notches) | flow R7 | A new colour outside VISUAL-PLAN §1.2. The HP ramp and type glyphs already carry the meaning. Ask; if yes, add a token pair in K1 first |
| Synthesised UI sound contours | premium B2 | Default is the plain pitched blip until a side-by-side audition (premium Q2) |
| UI rumble on menu confirms | premium B5 | Default off (premium Q3) |
| Pure Z-A with no damage numbers | visual-hud Q2 | VISUAL-PLAN Q2 keeps small anchored numbers |
| Count-up numbers; tilted panels, CRT noise, paint wipes, glowing linework, canvas-drawn cursors | premium §F | Banned or not Z-A |
| Chromatic aberration | wow F0 | Extra texture samples on every frame, even when off (game-feel §6) |
| HRTF spatial audio; music intensity layers | audio-audit §4.5, §5.5 | Per-voice cost; layers need stems (an asset ask) |
| New modes: Kanto League ladder, bonus cards, cosmetics and boutique, Exhibition, Alpha battles, replays, photo mode, spectators, stage events | wow #15, #16 (Exhibition), #18, #19, #21-#25 | Outside the locked scope (Battle vs CPU + Team Builder, Online, Profile, Settings). #21 and #23 also change rules. Kept as proposals for the user |
| New arenas and arena variants: Kanto gyms with crowds, night battles | wow #17, #20 | The scope note says arenas are extended only when the user asks. Night battles would be uniforms on G3's weather path if wanted |
| Shiny Pokémon | wow #12 | Needs new HOME texture fetches (downloads) and 15-25 MB |
| Trainer emotes; a plaza crowd | wow #13, game-feel 4.16 | The trainer clips clip (user verdict, 2026-12-23). Wait for the part-based trainer in `docs/customiser/` |
| A trainer standing on the field beside you | wow, cut list | It would sit between the camera and your Pokémon |
| Key rebinding | flow §6 | Later; not needed for the current layouts |
| Vendoring PeerJS and MQTT into `public/vendor` | bug-audit online notes | A download; ask first |
| Online record against named players | VISUAL-PLAN Q18 | Offline only |
| Choose-next "Strong" / "Risky" tags | VISUAL-PLAN Q9 | Off; the original never had them |
| Asset rips (Poké Ball model, victory fanfare, final-Pokémon arrangements, crowd sounds, trainer clips, five Masters busts, SV item icons, key art) | game-feel §8, wow, VISUAL-PLAN §6 | Wait for the user's own rips. Procedural or synth stand-ins are specified wherever one exists |

---

## 7. Questions for the user

**Blocking**
1. **Fonts (K1.2).** May the builder fetch three OFL files from Google Fonts? Which display face: Archivo Expanded 800, Unbounded 700 or Lexend Zetta 700? Until then the stopgap aliases stay, and rubric T1 fails.
2. **Battle words (H.P0).** Words go to a Z-A log at the right edge, and numbers stay small and anchored at the HP bars. Default: yes.

**Not blocking** (the default is used until you answer)

| # | Question | Default |
|---|---|---|
| 3 | VISUAL-PLAN §6 Q3-Q18 (intro length, HUD in the count, trainer spots, shoulder, palette positions, match panel, tags, defeat look, Quick battle, Trainer teams tab, Settings order, pennant ink, Setup ground, online card art, one identity, online record) | As VISUAL-PLAN §6 |
| 4 | Long lists (pickers, Credits, trainer list) as the slanted za_tm wheel? | Yes for the pickers; straight elsewhere |
| 5 | Attack-shout cries: the 2D game's frequency, or the quieter policy (first move after a send-out, big moves, else 20%)? | The 2D game's |
| 6 | Pinch music when a side is down to its last Pokémon (a shipped track or a one-semitone lift)? | Off |
| 7 | Victory and defeat stingers: synth now, or wait for a ripped jingle? | Synth now |
| 8 | Grove's battle track | `sm-rival.mp3` |
| 9 | Hitstop 30-100 ms by tier (about +0.3 s of wall time per KO, damage unchanged)? | Yes |
| 10 | Effect lights on by default (4)? | Yes, unless the perf gate trips |
| 11 | Optional Levels row in Setup (As built / All Lv. 50 / All Lv. 100)? | Shown, "As built" |

---

## 8. Where every source item went

**VISUAL-PLAN fix list (§3.1):** #1-41 go to the packages its own table names. Its phases are scheduled in §1 above.

**premium-game-ui.md**

| Item | Package |
|---|---|
| A1 UI clock | K1.0 tail (or K1.1) + K2 (the `INPUT.poll` tick) |
| A2 entrances never make you wait | K1.1 `zaHurry` + K2 `ZA.lastIn`; used by E and H |
| A3 navigation feel | K2 `NAV` + K1.1 `runMenu`; B (page jumps), M (`uiNav`) |
| A4 mouse/pad arbitration | K2 |
| B1 UI sounds on Web Audio | K2 |
| B2 contours | Not doing (ask) |
| B3 sounds at impact | K2 scheduling; P, E, H, M callers |
| B4 music crossfades and muffle | AU2 (C3) |
| B5 UI rumble | Not doing (default off) |
| C1 crisp at rest | K1.0 tail (or K1.1), H.P1, P, E |
| C2 re-bake on font load | K1.1 |
| D1-D5 motion behaviours | K1.1 helpers; consumers in F, P, H, E, B, M |
| E1 contrast measure | H.P1 (rects) + X (tool) |
| E2 seat per arena | S2.P1-P3 + H.P1 |
| E3 attention ladder | H.P2-P3, with P.P0 and E.P0-P1 |

**ui-code-audit.md:**
- #1 → H.P0
- #2 → K2, E.P0-P1, H.P2-P3
- #3 → M.P0
- #4 → K1.1, B.P0
- #5, #6, #7, #9, #10, #11, #17, #18, #19, #22 → K1.1
- #8 → K2
- #12 → B.P0
- #13 → H.P1
- #14 → P.P0
- #15 → M.P0
- #16 → B.P0
- #20 → M.P0, K1.1
- #21 → P, B, M, H (each its own sites)
- #23 → K2, B.P0, F.P1
- #24 → X
- Rules R1-R8 → K1.1 (written into the STYLE SPEC and VISUAL-PLAN §2)

**game-feel.md:**
- Juice log §3.1 → G1 (KO patches in G2)
- Director §3.2 → G1
- Settings §3.3 → K2 (`OPTS`), M (rows), G1 (readers)
- 4.1, 4.2, 4.3, 4.5, 4.6, 4.15 → G1
- 4.4 → G1 (markers, arcs), H.P1 (off-screen caret), AU2 (tick)
- 4.7 → G2 (+ AU2 duck)
- 4.8 → G2, E.P0-P1, AU2
- 4.9 → G2, P.P3 (cries: C13)
- 4.10 → H.P0, G1 (edge flashes), AU1 (layers)
- 4.11 → H.P2-P3 (meter), G1 (no flashes), AU2 (sound)
- 4.12 → G1, H.P1, AU2
- 4.13 → G1, H.P1, H.P2-P3, AU1
- 4.14 → G1 (vignette), H.P1 (trail), AU2 (heartbeat)
- 4.16 → G3, AU2; the crowd is not done
- 4.17 → G3
- 4.18 → AU1, AU2
- 4.19 → not doing
- §6 drive-bys → G1, PF1

**perf-audit.md:**
- P0 → G1 (+ H.P1 span)
- P1, P3, P6, P9, P10, P11 → PF2
- P2 → LD
- P4 → LD (steps 1-2), PF2 (step 3)
- P5 → LD (steps 1-3); step 4 (prefetch) later
- P7, P13, P14, P16 (src), P18, P19 → PF1
- P8 → PF1 (steps 1, 3), PF2 (step 2)
- P12 → LD
- P15, P16 (za-theme) → H.P1
- P17 → S1

**bug-audit.md:**
- B01 → K2 (+ LD for the 3D side)
- B02, B03, B07, B18, B19, B20 → LD (B20's Stage line in S1)
- B04 → E.P0-P1
- B05 → G1 item 0
- B06 → LD (3D), P.P0 (UI)
- B08 → S1
- B09 → P.P0 (setup), NET (teams, volumes, save failures), G1 (`sens`)
- B10, B11, B16 → NET
- B12 → NET (UI), DEV (`trainerFor`)
- B13 → K2 (UI), DEV (`pad()`)
- B14 → DEV
- B15 → DEV (3D), NET (messages)
- B17 → PF2
- Online notes → NET, H.P1 (`_hudRdy`); vendoring is not done
- Nits → DEV, K1.1, M.P0, PF1, G1; `public/sim/core.js` stays (C15)

**flow-audit.md:**
- R1 → E.P0-P1 (input), H.P2-P3 (draw)
- R2 → P.P0
- R3 → P.P0, P.P1-P2
- R4 → P.P0 (counter), P.P1-P2 (Loading card), H.P2-P3 (hold H, chips), K2 (`zaControlRows`), G1 (pad zoom), M (rows)
- R5 → K1.1 (`ZA.prev`), B.P1-P3, P.P1-P2, E.P0-P1
- R6 → E.P2-P3
- R7 → M.P1-P4 (rows), K2 (`OPTS`), G1, G3, PF1, AU1 (hooks)
- R8 → K1.1
- R9 → F.P0 (+ DEV's error text)
- R10 → E.P0-P1
- R11 → F.P1
- R12 → NET, E.P0-P1, M.P1-P4
- R13 → B.P1-P3, P.P1-P2 (Levels row)
- R14 → P.P0, S2.P0
- R15 → B.P1-P3, M.P1-P4
- R16 → M.P1-P4
- R17 → G2, P.P3
- R18 → P.P0, M.P0, F.P1, K1.1, E
- R19 → AU2
- §8's stale `PRODUCT.md` → X (with sign-off)

**audio-audit.md:**
- #1-7, #10, #13, the bus parts of #17 and #18 → AU1
- #1 for the UI blip → K2
- #8, #9, #11, #12, #14, #15, #16 → AU2
- #17's hint → F.P1

**wow-features.md:**
- F0, #1, #2, #3, #5, #9 → G2 (#2 with E, #9 with P.P3)
- #4, #7, #14 → G3
- #6 → AU2 (ask)
- #8 → G1
- #10-#13, #15-#25 → §6. The title's attract camera from #16 uses S2's aerial in F.P2-P3.

**vibecoded-tells.md:**
- Merged through VISUAL-PLAN.
- R18 → X.
- The calibration backlog: body face → K1.2; battle log → H.P0 (question 2); trainer stage → S1.
