# Audio audit: mix, music, missing sounds

Scope: every sound the game makes, from the menus to the results screen. That covers the engine (`AUDIO` in `public/ui/core.js`), the sim's sound calls (`public/sim/battle.js`, `public/sim/netsync.js`), the UI layer (`public/ui/*.js`, `za-theme.js`), the 3D layer (`src/battle/battle3d.ts`, `src/battle/fx/mega.ts`) and the 1,922 files under `public/assets/{music,sfx,sfx-move,cry}`.

How it was measured: every file was decoded with ffmpeg and run through `ebur128` (integrated loudness, max momentary loudness "M max", true peak), `astats` (per-channel RMS, mid/side) and `silencedetect` (−40 dBFS). Loop points were found by onset autocorrelation and then verified sample by sample on ~60 windows per track. The scripts were scratch work; §7.10 turns the useful ones into `tools/` scripts. Nothing was downloaded and no build or dev server was run.

Ground rules (same as the other docs):
- `public/ui/{core,ui,online,render,teambuilder,world3d}.js` and `public/sim/{battle,netsync}.js` are generated. Don't edit them. Every change below is an override installed from `src/` (a new `src/audio/` folder that neither build lane owns), or a small hook in `za-theme.js` or `src/battle/*` that names its lane and package.
- No sim changes. Damage, cooldowns and `TUNE.DMG_SCALE` (0.5) are untouched. Items that change feel the 2D game chose on purpose are marked **[ask]**.
- Builds on: VISUAL-PLAN §1.8 (the `zaSfx` UI kinds; kept as they are), game-feel §4.4/4.7/4.8/4.11-4.14/4.16/4.18 (the hit tick, KO hold, stinger, clash, charge, dodge and low-HP sounds, ambience, hit pitch), wow-features §6 (pinch music), flow-audit R7/R19 (audio settings, mute in background) and visual-endcaps Q5 (pause music). This doc supplies the engine those items need and fixes what they assume works but doesn't.

---

## 0. Ranked plan

Impact H/M/L. Effort S (under a day), M (1-3 days), L (more).

| # | Item | Impact | Effort | Main files | § |
|---|---|---|---|---|---|
| 1 | Downmix every SFX to mono before panning. 220 of 552 move SFX are one-channel rips, and so are 8 of the 13 generic sounds: every UI blip, the countdown and GO! play in the left ear only | H | S | `src/audio/bank.ts` (interim: `src/audio/install.ts`) | F1, 4.1 |
| 2 | Web Audio buffer engine: preload per battle, cut the ~94 ms of leading silence, voice caps and same-frame dedupe | H | M | `src/audio/{engine,bank,voices,install}.ts`, `src/main.ts` | F2, F8, F9, 4.4, 4.6 |
| 3 | Fix 3D panning. It ignores the sim's y, so it is ~0 at the opening framing. Add distance roll-off | H | S | `src/audio/voices.ts` (retires the `AUDIO.panFor` override in `battle3d.ts`) | F3, 4.5 |
| 4 | Buses, per-file loudness normalisation, a master limiter, and a music level that sits under the hits (hits are ~6 LU below the battle music today) | H | M | `src/audio/engine.ts`, `tools/audio-meta.mjs`, `src/data/audio-meta.json` | F4, 4.2 |
| 5 | Battle music loops on measured loop points. Today every battle track fades out 90-129 s in and restarts its intro | H | S | `src/audio/music.ts`, `src/data/music.json` | F5, 5.1 |
| 6 | Restore the 132 missing move SFX. 144 learnable moves are silent today. `AUDIO.move` must report a missing file so the fallback runs | H | S | assets, `src/audio/install.ts`, `tools/audio-check.mjs` | F6, 6 |
| 7 | A battle-first `uiBlip` table: dodge, full charge, clash, blocked swap, rocks, Mega. Today they play menu blips, stat jingles or hit sounds. K2's UI mapping would turn them into UI kinds | H | S | `src/audio/hooks.ts` (coordinate with K2 in `za-theme.js`) | F7, 6 |
| 8 | Music flow: crossfades, menu-track resume, loading fade, pause/Mega/KO ducks, fade at `B.over`, results bed, Grove's empty track | H | M | `src/audio/{music,director}.ts`, `src/data/arenas.json` | F10, 5.2-5.3 |
| 9 | Victory and defeat stingers, plus the final-KO audio beat | M-H | S | `src/audio/director.ts` (asset ask optional) | 5.4 |
| 10 | Online: Mega SFX and Mega cry play twice on the guest. Split forwarded and local sounds, add `synth:` pseudo-sources and a guest-side dedupe | M | S | `src/audio/install.ts`, `src/battle/fx/mega.ts` | F11, 4.7 |
| 11 | Clash audio: impact at the start, a drone instead of menu-blip spam, a blast when one side wins | M | S | `src/audio/{hooks,director}.ts` | 6 |
| 12 | Charge riser and the foe's wind-up warning | M | S | `src/audio/director.ts` | 6 |
| 13 | Settings: master, music, SFX and cries, plus mute in background. A perceptual slider law, and one volume path (no more writes to `AUDIO.music.volume`) | M | S | `src/audio/engine.ts`, `za-theme.js` `SettingsScene.items` | F12, 4.8 |
| 14 | Dynamic music: low-HP filter and heartbeat, last-Pokémon pinch track (the 2 unused tracks, 0 new bytes), density ducking | M | M | `src/audio/{music,director}.ts`, `src/data/trainers.json` | 5.5 |
| 15 | Small missing cues: sleep, heals, weather/terrain starts and beds, spikes, rock breaks, lock-on, near-miss | M | S | `src/audio/{hooks,director}.ts` | 6 |
| 16 | Cry policy: one cry voice per side, softer attack shouts **[ask]** | M | S | `src/audio/voices.ts` | F8, 4.4 |
| 17 | Title demo on a −12 dB "demo" bus; a hint for gamepad-only players that audio needs a click or key | L-M | S | `src/audio/engine.ts`, `za-theme.js` (F) | F9, 4.2 |
| 18 | Bytes and memory: an LRU decode budget, battle tracks trimmed with `-c copy` (−3.8 MB), unused tracks used or removed, phone fixes | M | S | `tools/`, `public/assets/music`, `src/audio/bank.ts` | F9, 9 |

Order: **A** (one PR, no asset changes) = 1, 3, 6 (code part), 7, 10 using the interim patch (§7.0). Then **B** = 2, 4, 5, 13. Then **C** = 8, 9, 11, 12, 15, 16, 17. Then **D** = 14, 18 and the asset parts of 6.

---

## 1. How sound works today

### 1.1 The engine (`public/ui/core.js`, generated)

- `AUDIO.play(src, vol, rate, x)`:
  - It keeps a pool of `HTMLAudioElement`s per `src`. It reuses a paused one, creates up to 6, and **silently drops** the 7th overlapping play.
  - Over http(s), each element runs `createMediaElementSource → StereoPanner → destination`. There is no master gain, no bus and no limiter.
  - Volume is `a.volume = vol × AUDIO.vol.sfx`. Pitch is `playbackRate` with `preservesPitch = false`.
- `AUDIO.move/gen/sfx/cry` all resolve a path and call `this.play`. `move(id)` returns `!!MOVE_SFX.moves[id]`, which is true whenever a table entry exists, **even if the file is missing**.
- `AUDIO.playMusic(src)`: one bare `new Audio(src)` with `loop = true` and `volume = vol.music`, not routed through Web Audio. A track change is `pause()` plus a new element: a hard cut, and the old track's position is lost. `playMusic('')` stops music.
- The `AudioContext` is created lazily inside the first `play()`. `unlockAudio()` (keydown/mousedown) only resumes the music element.
- `public/sim/core.js` is a dead copy that is never loaded (bug-audit already notes it).

### 1.2 Callers

| Where | What |
|---|---|
| `battle.js` `sendOut` | `AUDIO.cry(id, 0.55, e.x)` on every send-out, including the first ones, which play under the loading screen (game-feel F9) |
| `battle.js` `doSwap` | `AUDIO.gen('recall', 0.6, e.x)`; on cooldown or trapped, `uiBlip(160)` |
| `battle.js` `fireMove` | `AUDIO.move(id, 0.8)`, else `fx.sound` via `AUDIO.sfx`, else `uiBlip(300-400, 0.06, 'square')`. Plus the `behaviour.voice`. Plus an attack "shout" cry (70% chance, at least 1.4 s apart per side, rate 0.75-1.4 by archetype) |
| `battle.js` `hitFoe` → `hitSound(frac, eff, x)` | `_hit` / `_hitSuper` / `_hitWeak` at `0.45 + frac`. Laser and gust ticks are loud on every 3rd tick |
| `battle.js` `inflict`, stat boost code | `AUDIO.gen(status)` (there is no `slp` entry, so sleep is silent); `statUp` / `statDown` |
| `battle.js` `faint` | cry 0.7, then `_faint` 0.5 s later |
| `battle.js` `tryMega`, `megaFlash` | `uiBlip(330, 0.35)`, then the cry and `uiBlip(880, 0.25)` |
| `battle.js` `updateSide`, `clashFx`, `hitRock`, `updateHazards` | `uiBlip` for dodge, full charge, clash ticks, rock break, Stealth Rock (table 1.3) |
| `ui.js` scenes | `AUDIO.playMusic(MUSIC.menu / MUSIC.builder / cfg.music)` in `enter()`; menu `uiBlip`s; the Settings rows write `AUDIO.vol` and `AUDIO.music.volume` |
| `render.js` | Flowery on the field swaps the music to `flower-man.mp3` (checked every frame through `AUDIO.musicSrc`) |
| `teambuilder.js` `pvMuted` | Swaps `AUDIO.play` and `window.uiBlip` for no-ops around the live move preview |
| `netsync.js` `N.begin` | Host only: wraps `AUDIO.play` to forward every call (`[src, vol, rate, x]`, at most 40 per message) to the guest, which replays them in `N.applyFx`. Effects are dropped when the link backs up |
| `za-theme.js` `zaCountdown` | `uiBlip(700, 0.04)` for 3/2/1 and `uiBlip(880, 0.3)` for GO! |
| `src/battle/battle3d.ts` constructor | Overrides `AUDIO.panFor` (F3) |
| `src/battle/fx/mega.ts` | `AUDIO.play(MEGA_SFX)` (5.0 s, its hit at 3.64 s). On a guest it also plays the reveal cry (F11) |

### 1.3 What the sim's `uiBlip(freq, len, type, vol)` actually plays

`uiBlip` maps a synth-style call onto one of four samples:
- `len <= 0.05` or `freq === 700` → `_uiBlip`;
- else `freq >= 600` → `_statUp`;
- else `freq < 200` → `_hit`;
- else `_hitWeak`.

The volume is `min(1, vol × 4)`, so 0.48 by default.

| Call site (signature) | Event | Plays today |
|---|---|---|
| `updateSide` `(520, 0.04, 'triangle')` | dodge | `_uiBlip`: the menu blip |
| `updateSide` `(990, 0.08, 'square')` | held shot reaches full | `_statUp`: a 1.55 s stat-boost jingle |
| `clashFx` `(200-500, 0.05, 'square', 0.05)` | beam clash, 35% of the 14 Hz ticks | `_uiBlip` at 0.2: menu-blip spam, about 5 per second |
| `hitRock` `(90, 0.12, 'sawtooth')` | rock destroyed | `_hit` |
| `updateHazards` `(140, 0.08, 'square')` | Stealth Rock | `_hit` |
| `fireMove` `(300-400, 0.06, 'square')` | move without a sound | `_hitWeak`, at fire time |
| `tryMega` `(330, 0.35)` / `megaFlash` `(880, 0.25)` | Mega start / reveal | `_hitWeak` / `_statUp`, layered on mega.ts's designed sound |
| `doSwap` `(160)` | swap refused | `_hit`: a hit sound for a menu-style refusal |
| `zaCountdown` `(700, 0.04)` ×3, `(880, 0.3)` | 3-2-1, GO! | `_uiBlip` three times, then `_statUp` |
| UI `(600, 0.03)` `(700, 0.03)` `(880, 0.05)` `(700)` `(200, 0.1)` | move / cycle / confirm / SFX preview / delete | `_uiBlip`, `_uiBlip`, `_uiBlip`, `_uiBlip`, `_hitWeak` |

---

## 2. Assets: inventory and measurements

### 2.1 Inventory (59.2 MB of the 595 MB `public/`)

| Folder | Files | MB | Format | Channels | Duration p50 (range) |
|---|---|---|---|---|---|
| `assets/music` | 12 | 23.84 | 10 mp3 (121-169 kbps) + 2 ogg | stereo 44.1 kHz | 116 s (79-192) |
| `assets/sfx-move` (Gen 5 rips, `MOVE_SFX`) | 552 | 21.72 | mp3 ~128-150 kbps | stereo, 44.1 kHz (`_uiBlip` 48 kHz) | 2.2 s (0.1-10.6) |
| `assets/cry` | 971 | 8.16 | mp3 18-75 kbps | mono (1 stereo) at 48 kHz (514), 44.1 (436), 32 (14), 24 (5), 16 (`tatsugiri`), **8 kHz (`pawmot`)** | 1.1 s (0.3-3.3) |
| `assets/sfx` (PMD, `VFX.sounds`) | 387 | 5.50 | 386 ogg + `mega-evolve.mp3` | stereo but centred (373 of 377), 10 mono | 0.7 s (0.1-5.0) |

### 2.2 Loudness, peaks, lead-in

| Folder | M max p5 / p50 / p95 (LUFS) | Outliers | True peak > −0.1 dBTP | Leading silence |
|---|---|---|---|---|
| sfx-move | −12.8 / −8.7 / −6.3 | quietest: `_frz` −21.3, `meditate` −19.0, `raindance` −18.3, `endure` −18.3, `constrict` −17.8, `coil` −17.0. Loudest: `solarbeam` −4.7 | 374 files (max +3.5) | **546 files ≥ 30 ms, 519 ≥ 80 ms. Median 94 ms** (p10 86, p90 102). Worst: `banefulbunker` 461 ms, `anchorshot` 342, `beakblast` 193 |
| cry | −15.1 / −11.1 / −8.5 | quietest: `bombirdier` −26.8, `bramblin` −23.7, `tandemaus` −21.2, `maushold` −21.0, `nacli` −20.5, `gholdengo` −20.4. Loudest: `primarina` −5.4 | 51 | 99 files ≥ 30 ms (`drednaw` 111) |
| sfx | −14.7 / −10.1 / −6.8 | Flowery: `sfx_jarona` −23.8, `sfx_prism` −21.4 | 77 | ~0 |

The generic sounds used by everything:

| File | Integrated / M max | Lead-in | Channels |
|---|---|---|---|
| `_hit` | −13.1 / −11.4 | 94 ms | centred |
| `_hitSuper` | −14.8 / −11.6 (no louder than `_hit`) | 94 ms | centred |
| `_hitWeak` | −14.8 / −14.0 | 103 ms | centred |
| `_faint` | −13.6 / −11.7 | 46 ms | **left only** |
| `_recall` | −13.8 / −11.7 | 91 ms | leans left 6 dB |
| `_statUp` | −16.2 / −14.7 | 95 ms | **left only** |
| `_statDown` | −13.9 / −12.4 | 89 ms | **right only** |
| `_brn` / `_par` / `_psn` / `_frz` | M max −13.9 / −14.3 / −9.3 / **−21.3** | 102 / 103 / 0 / 0 ms | right only / right only / right only / centred |
| `_heal` (never played) | −11.3 / −8.5 | 91 ms | left only |
| `_uiBlip` (0.09 s) | RMS −17.5 dBFS | 0 | **left only** |

### 2.3 Music tracks

| Track | Used by | Integrated LUFS | True peak | Duration | Lead-in | Ending |
|---|---|---|---|---|---|---|
| `sm-trainer.mp3` | Shore (online only) | **−7.0** | +2.6 | 129.2 s | 0 | fades out from ~122 s |
| `oras-rival.mp3` | Steven, Wallace, Zinnia; Crater | −7.5 | +2.0 | 109.2 s | 73 ms | fades from ~102.5 s |
| `xy-rival.mp3` | Plant (online only) | −8.3 | +1.6 | 98.6 s | 26 ms | fades from ~92.5 s |
| `xy-trainer.mp3` | both fan trainers; Plaza | −8.8 | +1.5 | 122.5 s | 10 ms | fades from ~116 s |
| `hgss-kanto-trainer.mp3` | Silver, fan (HGSS); Victory | −9.7 | +1.4 | 134.7 s | 217 ms | fades from ~128.5 s |
| `bw-rival.mp3` | Blue; Pass | −9.9 | +1.3 | 97.4 s | 0 | fades from ~90 s |
| `spl-elite4.mp3` | Red, Red (HGSS), Lance; Tower | −11.7 | +0.2 | 153.5 s | 212 ms | short fade in the last ~3 s |
| `flower-man.mp3` | Flowery takeover | −12.0 | +1.3 | 192.2 s | 114 ms | none |
| `pmdo-base-town.ogg` | `MUSIC.menu` | −16.2 | −1.1 | 124.6 s | 0 | none (loops cleanly) |
| `pmdo-shop.ogg` | `MUSIC.builder` | **−17.4** | −2.1 | 79.0 s | **500 ms** | none |
| `sm-rival.mp3` | **unused** (1.80 MB) | −8.1 | +1.7 | 102.2 s | 48 ms | fades from ~95 s |
| `bw2-kanto-gym-leader.mp3` | **unused** (1.64 MB) | −9.6 | +2.1 | 99.0 s | 0 | fades from ~93 s |

### 2.4 Missing, unused, dead

- **132 move SFX files are missing.** `MOVE_SFX` (`public/sim/sfx.js`, which is byte-identical to the 2D game's `data/sfx.js`) points 144 move entries at them.
  - All 144 moves are in some learnset, so players can pick them in the Team Builder. 20 of them are damaging: `beatup belch bide counter fissure fling freezeshock guillotine horndrill iceburn lastresort lightofruin metalburst mirrorcoat naturalgift shadowbone sheercold shelltrap snore spitup`.
  - All 132 files exist in the original 2D PokeArena project's `assets/sfx-move/` (684 files there, 552 here). They total 25.0 MB at its 320 kbps, or about 5.2 MB at the 128 kbps this repo uses (commit 8858d22a's ratio).
  - Shared files make it worse. `acupressure.mp3` alone serves 9 moves (`acupressure courtchange doodle filletaway revivalblessing shedtail stuffcheeks teatime tidyup`).
- The 2 unused battle tracks (3.4 MB) are already shipped: free material for pinch or Grove music (§5.5).
- Grove's `music` is `""` in `src/data/arenas.json`. Online picks a random arena and uses `arena.music`, so **1 in 8 online fights has no music**, and the menu music stops too.
- `MOVE_SFX.generic.heal` is never played. No `slp` generic exists, so falling asleep is silent.

---

## 3. Findings

**F1. One-channel samples.**
- 220 of the 552 `sfx-move` files are hard-panned: one channel is at least 40 dB down (81 left only, 139 right only). Another 79 lean by 6-40 dB. These Gen 5 rips keep the DS battle-screen panning.
- So does `_uiBlip`, which plays every menu sound, the countdown and the dodge. VISUAL-PLAN §1.8 builds the whole UI sound language on it, so **every UI sound plays in the left ear only**. GO!, full charge and stat boosts (`_statUp`) and the KO thud (`_faint`) are left only too; status and stat-down sounds are right only.
- A `StereoPannerNode` fed stereo only rebalances it. At pan 0 a left-only file stays left only, and today's pan is about 0 most of the time (F3). On headphones the soundscape is lopsided and random.
- Fix: downmix to mono at decode, then pan ourselves (§4.1). PMD files and cries are already centred or mono.

**F2. Every hit is about 94 ms late.**
- `_hit`, `_hitSuper` and `_hitWeak` start with 94-103 ms of silence, and so do 519 of the move SFX. That is about 6 frames after the impact frame and the screen shake, before the media element's own start latency (about 20-100 ms) and the first fetch.
- This is the largest single game-feel loss in audio. The fix is free: start each buffer at its measured lead-in (§4.6).

**F3. 3D panning is broken and there is no distance roll-off.**
- `Battle3D`'s `AUDIO.panFor` computes `(wx(x) − cam.x) · right.x / 9`. The sim only passes `x`, so the z term (the sim's y) is missing.
- Camera right is `(−cos yaw, 0, sin yaw)`, and `camera.reset` aims along world X because the spawns are `[480,1040]` and `[2240,1040]`. So at the opening framing `right.x ≈ 0`, and **every sound pans to about 0**. When the camera does turn, the pan uses the wrong axis.
- Volume ignores distance: the foe's move 30 m away is as loud as yours. A guest's replayed sounds carry `Math.round(x)`, so any fix must match positions with a tolerance, not by equality.

**F4. The mix is upside down, and nothing limits it.**
- At default sliders (music 0.45, SFX 0.7):
  - the battle music plays at about −14 to −19 LUFS integrated (track −7.0 to −11.7, minus 6.9 dB), with momentary peaks around −11;
  - a typical hit is `_hit` M max −11.4 × (0.45 + frac ≈ 0.5) × 0.7 ≈ **−20.5 LUFS momentary, about 6 LU under the music**, so hits disappear in dense passages;
  - move SFX land at about −13.7.
- Menu music (−16.2/−17.4 LUFS) is 4.5-10 dB quieter than the battle tracks, so a fight can start with a jump of up to +9 dB (into `sm-trainer`).
- Status sounds span 12 dB (`_psn` −9.3, `_frz` −21.3 M max). Super-effective (`_hitSuper` −11.6) is no louder than a neutral hit. Cries span 21 dB.
- 374 move SFX and 10 of the 12 tracks have true peaks above 0 dBTP (up to +3.5). With no master limiter, any stack of music, move, cry and hit clips at the output.

**F5. Battle music fades out and restarts.**
- 8 of the 9 battle-style rips are "intro + 2 loops + fade" (§2.3). `spl-elite4` has no repeat and a 3 s end fade. `loop = true` on the element plays the whole file: a 6-10 s fade into silence that starts 90-129 s in, then the intro again. That leaves a dead spot in every fight longer than about 1.5 minutes.
- `pmdo-shop` opens with 0.5 s of silence, which becomes a gap at every loop.
- §5.1 gives measured loop points.

**F6. Missing and misrouted move sounds.** These are §2.4's 132 files. `AUDIO.move()` returns `true` for a path that 404s, so the PMD `fx.sound` fallback, which 108 of the 144 moves have, is never reached. Every one of the 144 is silent when it fires.

**F7. Battle events borrow menu and stat sounds** (table 1.3):
- dodge plays the menu blip, and so do the clash ticks (spammed);
- full charge plays the 1.55 s stat-up jingle, which is also GO! and also a stat boost, so three meanings share one sound;
- a refused swap plays a hit;
- the Mega blips stack on the designed Mega sound.

VISUAL-PLAN K2 plans a frequency-band `uiBlip` override, and it would map these battle signatures onto UI kinds: dodge 520 → `move`, full charge 990 → `confirm`, Mega 330 → `deny`, clash 200-500 → `deny`/`delete`. That breaks its own "no battle SFX in menus" rule in reverse. The battle signatures must be matched first (§7.6).

**F8. Pile-ups and drops.**
- Same-source stacking: multi-hits and laser ticks every 0.36 s each start a new 1.02 s `_hit`, so 3-5 copies sound at once (+5 to +7 dB, with comb filtering when starts land within a few ms). The 7th copy is dropped.
- No voice cap, and no priorities.
- Cries: send-out, faint, Mega, plus attack shouts at 70% chance and at least 1.4 s apart per side. That is about 1 cry per second in a 1v1, and the shouts land on top of the move SFX.
- The title-screen demo bout plays the full battle soundscape (cries, moves, hits) under the menu music.

**F9. Latency, decoding and memory.**
- Nothing is preloaded. `LoadingScene`'s `assetSrcs(cfg)` is images only. The first use of each cry and move fetches over the network: GitHub Pages RTT, then `max-age=600` revalidations after 10 minutes.
- The element pool grows by up to 6 elements per distinct sound, each with its own media pipeline and Web Audio nodes, and is never freed. Chromium may suspend idle paused players, so a later `play()` pays a re-initialisation: intermittent late sounds.
- Chrome on Android caps live media players per page, at about 75 ("Blocked attempt to create a WebMediaPlayer..."), so a long session there goes silent.
- iOS ignores `HTMLMediaElement.volume`: on iPhone every slider and per-call volume is 1.0.
- Safari's Ogg Vorbis support is recent and patchy. Test the 386 PMD `.ogg` files and both menu tracks on the phone.
- Gamepad presses are not user-activation events in Chromium. A pad-only player who presses A on the title never unlocks audio.

**F10. Music flow.**
- Every track change is a hard cut:
  - menu ↔ Teams (the menu track restarts from 0 each time);
  - Setup → Loading (the menu music plays on, then cuts at `BattleScene.enter`);
  - Quit / Back to setup (cut).
- Pause doesn't duck the music (visual-endcaps Q5 is still open). The Mega cinematic and the KO don't duck either.
- The battle loop runs on under VICTORY/DEFEAT, and there is no stinger.
- Rematch continues the old track mid-phrase.
- On alt-tab, `zaAutoPause` pauses the fight but the music keeps playing.

**F11. Online duplicates.**
- On the host, `mega.ts` plays `MEGA_SFX` through `AUDIO.play`, which the netsync wrapper forwards. The guest's own `mega.ts` also plays it, so the 5 s Mega sound plays twice on the guest, offset by the latency (a flam).
- The host's `megaFlash` cry is forwarded too, while `mega.ts` plays the reveal cry on the guest as well, so the cry doubles.
- Any presentation sound the 3D layer plays through `AUDIO.play` will repeat this bug.

**F12. Settings.**
- There are two linear sliders, Music and SFX, in 0.1 steps of gain. The bottom steps are huge (0.1 → 0.2 is +6 dB) and the top ones inaudible (0.9 → 1.0 is +0.9 dB).
- There is no master, no cries slider and no mute in background (flow-audit R7/R19).
- `ui.js`'s Music row and visual-endcaps' planned `zaPauseAudio` both write `AUDIO.music.volume` directly, which fights any routed graph. `STORE` volumes are trusted (bug-audit B09).

---

## 4. Target architecture

### 4.1 Graph

```
source (AudioBuffer, mono for SFX/cries/UI, stereo for music/stingers)
  └ voice: gain(file trim + call vol) → StereoPanner(pan) → Biquad lowpass(distance) → category bus
category buses: hits, moves, status, env → SFX group │ cries │ ui │ amb │ demo (title bout, −12 dB)
group buses × slider gain × duck gain → master gain (master slider) → limiter (DynamicsCompressor) → destination
music: track sources → per-track gain (LUFS trim) → duck gain → lowpass (pause/low-HP/KO) → music bus → master
stingers: own bus → master (never ducked by the music duckers)
```

Limiter: `threshold −3 dB, knee 0, ratio 20, attack 2 ms, release 120 ms`. On a 60 s capture it must keep true peak at or below −1 dBTP.

### 4.2 Buses and loudness targets (default sliders, measured at master before the limiter)

| Bus | Contents (classified by `src` path) | Target | Ducked by |
|---|---|---|---|
| music | `assets/music/*` | battle and menu bed **−22 LUFS** integrated, so menu → battle is 0 dB | pause, Mega, KO, clash start, tier-4 hits, send-out cries, SFX density |
| hits | `sfx-move/_hit*` | M max: tier 1 −17, tier 2 −15, tier 3 −13, tier 4 −11 | none |
| moves | `sfx-move/*` (not generic), `sfx/*` | M max −14 | none |
| status / env | `_brn _par _psn _frz _statUp _statDown _heal _recall _faint`, weather, hazards | M max −17 | none |
| cries | `assets/cry/*` | send-out and faint −15; attack shouts −19 | none |
| ui | `_uiBlip`, `synth:tick` | −20 (hover −26) | never (pause menus must stay clear) |
| amb | arena and weather beds | −34 LUFS bed, one-shots −28 | KO, pause (−∞) |
| stinger | victory, defeat, last-Pokémon | −16 LUFS short-term | none |

Every file gets a pre-gain to a reference: SFX, cries and UI to M max −10 LUFS, measured on the mono downmix (files under 0.4 s use RMS + 2 dB); music to −14 LUFS integrated. The bus constants then place each category on target: start from music −3.4 dB and moves +0.8 dB, and tune with the meter (§8). Clamp pre-gains to −10/+14 dB. `bombirdier` would need +17 and should be re-sourced instead.

### 4.3 Ducking rules (music duck gain = the product of active ducks; all ramps `setTargetAtTime`)

| Trigger | Music | Attack / hold / release | Filter |
|---|---|---|---|
| Pause (`B.paused`) | −8 dB (40%, resolves endcaps Q5) | 200 ms / held / 300 ms | low-pass 1.2 kHz (muffled, like an in-game menu) |
| Mega cinematic (`B.mega && !B.mega.done`) | −12 dB | 300 ms / until 0.6 s after the reveal / 600 ms | none |
| Beam clash start | −6 dB | 20 / 400 / 500 ms | none |
| Tier-4 hit (frac ≥ 0.22, or charged) | −6 dB | 20 / 80 / 300 ms (game-feel 4.18) | none |
| Send-out cry | −3 dB | 30 / cry length / 400 ms | none |
| SFX density | −1.5 dB per active hit or move voice above −20 dB, at most −4 dB | 50 / 0 / 600 ms | none |
| Final KO hold | −10 dB | 120 ms / hold / then the `B.over` fade | low-pass 700 Hz |
| `B.over` | fade to silence | 0.6 s | stinger at +0.35 s (§5.4) |
| Your HP < 25% | −4 dB | 500 ms / held / 500 ms | low-pass 2.2 kHz (game-feel 4.14) |
| Tab hidden | `ac.suspend()` (mute in background, default on) | | |

### 4.4 Voice rules

- **Caps.** At most 32 voices (SFX 20, cries 4, UI 4, amb 4). At most 3 per `src`: the oldest is stolen with a 15 ms fade.
- **Dedupe.** A `src` restarted within 35 ms of its last start is merged: the existing voice gets +1.5 dB, capped at +3. This removes same-frame stacks (multi-hit, spread ticks, netsync bursts).
- **Steal priority.** UI 5 > KO, faint and Mega 4 > hit 3 > move 2 > attack shout 1 > ambience 0.
- **Cries.** One voice per side: a new cry fades the previous one out in 60 ms. **[ask]** Attack shouts play only:
  - on the first damaging move after a send-out;
  - on a move with BP ≥ 90 or a charge of pow ≥ 0.6;
  - otherwise at 20% chance with at least 3 s between shouts.
  A cry is a shout when `AUDIO.cry` runs inside `fireMove`: the §7.6 wrapper sets `FIRING`, which also supplies the move's base power and `act.pow`. Shouts also always pass `rate ≠ 1`. The 2D game shouts more; keep its policy behind a setting if the user prefers it.
- **Long voices** (over 0.6 s) that belong to a fighter update their pan and distance at 30 Hz, so beams and dashes stay where they are.

### 4.5 Spatial model

- **Listener:** your active Pokémon's root (`R3D.battle.mons[R3D.battle.me].root.position`), oriented by the camera: `right = (−cos yaw, 0, sin yaw)`, `forward = (sin yaw, 0, cos yaw)` (`TPSCamera.yaw`). Your own sounds sit centred and full.
- **Source:** the sim passes only `x`. `sourceAt(x)` takes the side whose `ent.x` is within 2.5 px (guests receive rounded x) and uses that MonView's root, height included. If nothing matches, the sound is non-spatial. Rocks, hazards and UI are non-spatial.
- **Pan:** `clamp(dot(src − listener, right) / 8 m, −1, 1) × 0.65`.
- **Distance gain:** `1 / (1 + 0.035 × max(0, d − 5))`, which is −4.6 dB at 30 m.
- **Air low-pass:** 20 kHz → 5 kHz between 15 m and 45 m.
- **Behind the camera** (`dot(src − listener, forward) < −1 m`): −2 dB and low-pass ≤ 9 kHz, a cheap cue for "behind you".
- No HRTF: its per-voice cost is high and it sounds odd on speakers.

### 4.6 Decode, preload, cache (`src/audio/bank.ts`)

- **Decode.** `fetch` → `decodeAudioData`, 6 at a time. SFX and cries are downmixed to mono, `0.5·(L+R)`, then the per-file pre-gain from `src/data/audio-meta.json` applies. That pre-gain was measured on the same downmix, so hard-panned files don't lose 6 dB.
- **Trim.** Store `lead` (first sample above −50 dBFS, minus 4 ms) and `end` (last sample above −60 dBFS, plus 20 ms) per buffer. `source.start(t, lead, end − lead)`. That is about 94 ms earlier for the hit sounds and 519 move SFX. Audition the long ones: `banefulbunker` 461 ms, `anchorshot` 342 ms.
- **Preload per battle.** Wrap `R3D.load` in `install.ts`, so `LoadingScene` and the title demo wait for audio too with no generated-file edit:
  `R3D.load = (cfg, p) => Promise.all([load0(cfg, p), bank.preload(battleSet(cfg))]).then(([v]) => v)`.
  `battleSet(cfg)` contains:
  - for both teams, each species' cry (the base species for Megas);
  - each move's `MOVE_SFX` entry, or its `fx.sound`, plus its `MOVE_BEHAVIOUR` voices;
  - the 13 generic sounds;
  - the sound-map files (§6, about 20);
  - the weather and arena sounds;
  - the battle track (decoded by `music.ts`).

  That is about 32 MB decoded per battle, and about 2 MB downloaded.
- **Misses** (Metronome, Assist, Transform...): play through the old element path at once, and decode in the background for next time. Never play a decoded buffer more than 150 ms late.
- **Budget.** LRU with a byte budget: 64 MB, or 24 MB when `navigator.deviceMemory ≤ 4`. Generic and UI buffers are pinned. Battle sets are released on leaving the battle.
- **Unlock.** Create the context at boot, suspended. Resume on the first `pointerdown` / `keydown` / `touchend` (capture phase). Expose `AUDIO.locked` for a "Click or press a key for sound" hint on the title (F package) while a pad is in use.

### 4.7 Online rules

- `AUDIO.play` stays the **forwarded** path. netsync wraps it, and `pvMuted` swaps it, so every sim-triggered event sound (wrapped globals, `hitSound`, `uiBlip` table) must go through it, and `move/gen/cry/sfx` must keep calling `this.play`.
- Presentation sounds from `src/` use a new **local** `AUDIO.fx(src, opts)` that is never forwarded. This covers the Mega SFX, director synths, ambience, lock-on and hit confirm, and each client derives them from synced state (`B.mega`, `B.beams`, HP, `B.over`, `B.countdown`).
- Synth one-shots that must travel use pseudo-sources: `AUDIO.play('synth:thump', g, 1, x)`. The engine synthesises them, and the old element path ignores `synth:`.
- Guest dedupe: a forwarded `src` that the guest already played locally in the last 400 ms is skipped. This closes F11 even before `mega.ts` changes.

### 4.8 Settings (rows owned by flow-audit R7; the engine part here)

- Keys:
  - `AUDIO.vol.master` (1.0)
  - `vol.music` (0.7)
  - `vol.sfx` (0.8; UI follows it)
  - `vol.cry` (0.8)
  - `STORE 'muteBg'` (on)
  - Existing saved `vol.music` / `vol.sfx` values carry over unchanged.
- Law: slider `s` (0-10) → `s === 0 ? −∞ : 30·log10(s/10)` dB. So 5 → −9 dB and 7 → −4.6 dB, with even steps.
- The engine reads `AUDIO.vol` every frame (this survives `?mute` reassigning the object) and validates it: finite, clamped 0-1 (B09).
- **Single write path.** `AUDIO.music` becomes a facade, `{ paused, play(), pause(), volume }`. Its `volume` setter is a no-op: the music bus follows `vol.music`.
  - `ui.js`'s row keeps working.
  - `unlockAudio()`'s `AUDIO.music.paused` / `play()` resumes the context.
  - `zaPauseAudio` (visual-endcaps) becomes `AUDIO.duck('pause', on)`.

---

## 5. Music

### 5.1 Loop points (verified: 57-64 windows of 0.75 s each correlate > 0.85 at the median lag)

`loopStart` sits 1 s inside the verified repeat, and `loopEnd = loopStart + L`. Any start inside the verified region works, so a constant decoder offset between browsers (up to 1 MP3 frame) cannot break the seam. Only L has to be exact, and it is to about ±0.1 ms.

| Track | Loop length L (s) | Repeat verified from (s) | loopStart | loopEnd | Needed vs file |
|---|---|---|---|---|---|
| `bw-rival` | 38.1934 | 14.80 | 15.800 | 53.993 | 54.5 of 97.4 s |
| `hgss-kanto-trainer` | 81.6532 | 13.08 | 14.080 | 95.733 | 96.2 of 134.7 s |
| `oras-rival` | 54.8462 | 14.39 | 15.390 | 70.236 | 70.7 of 109.2 s |
| `sm-trainer` | 80.9073 | 8.33 | 9.330 | 90.237 | 90.7 of 129.2 s |
| `xy-rival` | 50.8320 | 7.91 | 8.910 | 59.742 | 60.2 of 98.6 s |
| `xy-trainer` | 74.6672 | 7.58 | 8.580 | 83.247 | 83.7 of 122.5 s |
| `sm-rival` (unused) | 50.7692 | 10.97 | 11.970 | 62.739 | 63.2 of 102.2 s |
| `bw2-kanto-gym-leader` (unused) | 44.3574 | 14.63 | 15.630 | 59.987 | 60.5 of 99.0 s |
| `spl-elite4` | no repeat found (best corr 0.13) | n/a | 0.212 | ~150.2 | loop the whole file with a 1.5 s equal-power crossfade; set by ear |
| `flower-man` | whole file, no fade | n/a | 0.114 | 192.2 | n/a |
| `pmdo-base-town` | whole file, clean | n/a | 0 | 124.6 | n/a |
| `pmdo-shop` | whole file | n/a | 0.500 | 79.0 | n/a |

- **Playback.** Battle tracks are AudioBuffers with `source.loop = true; loopStart; loopEnd`, which is sample-exact. Menu tracks stay on a media element routed into the music bus (`MediaElementSource`). They loop whole, so memory stays low, and their position is kept between visits. If `deviceMemory < 4`, use the element path with a two-element 120 ms crossfade at `loopEnd`.
- **Trim (optional).** `ffmpeg -t <loopEnd+0.5> -c copy` (no re-encode) cuts the 6 used looped tracks from 11.2 MB to 7.4 MB, a saving of 3.8 MB. Decoded memory falls to 20-36 MB per track; `spl-elite4` stays at 58 MB and `flower-man` at 72 MB, so stream those two through the element path.

### 5.2 Scene transitions

| From → to | Music action |
|---|---|
| Title ↔ Menu ↔ Setup ↔ Profile ↔ Settings ↔ Online lobby | Same track. It continues and never restarts |
| Menu ↔ Teams | Equal-power crossfade, 0.8 s. Each menu track resumes where it left off |
| Setup → Loading | Fade the menu track to silence over 0.6 s. Loading is quiet apart from UI sounds |
| Loading → Battle (`BattleScene.enter`) | Start the battle track at 0 with a 50 ms fade-in, at "3". Its intro plays under the count |
| In battle, Flowery appears (`render.js`) | 1.0 s crossfade to `flower-man`, not a cut |
| Battle → results (`B.over`) | §4.3 fade, then the stinger, then the results bed: the menu track fades in to −6 dB over 2 s from `B.endT` 3.5 s |
| Results → Setup | The bed is already the menu track: it continues and rises to 0 dB over 0.8 s |
| Results → Rematch (`startBattleA` + `playMusic(cfg.music)`) | The bed fades out over 0.4 s. The battle track **restarts** from 0, because its state is `ended`, not `playing` |
| Pause → Quit / Setup | Fade the battle track out over 0.4 s, then fade the menu track in from its saved position |
| Online: arena without music | Data fix: Grove gets `sm-rival.mp3`, a shipped but unused track. Engine fallback: `playMusic('')` while a battle scene is up keeps a default battle track |

### 5.3 Battle states → music

| State (read every frame by the director) | Action |
|---|---|
| Countdown (`B.countdown > 0`) | Intro at −3 dB, opening to 0 at GO! over 0.4 s |
| Neutral | Loop; density ducking (4.3) |
| Clash (`B.beams` with `clash`) | Clash-start duck, then the drone on top (§6) |
| Mega | Mega duck |
| Danger (your active Pokémon < 25% HP) | Low-pass and −4 dB, plus the heartbeat (game-feel 4.14). Restore over 0.5 s on heal, swap or faint |
| Last Pokémon (either side sends out its last) | §5.5 pinch |
| Final KO hold, then `B.over` | KO duck, then the fade, the stinger and the bed |
| Pause | Pause duck. Ambience is suspended |

### 5.4 Stingers

- **Timing.** At `B.over`, fade the music over 0.6 s and start the stinger at +0.35 s. This refines game-feel §4.8's 1.0 s fade: a stinger under a still-loud loop clashes in key.
- **Asset ask** (optional; game-feel §8 item 2 already lists it). A ripped trainer-battle victory jingle (about 0.5 MB, `public/assets/music/victory.mp3`) and a defeat phrase.
- **Synth stand-in** (0 bytes, stinger bus):
  - Victory: C5-E5-G5 at 110 ms per note, then a C6-E6-G6 chord held 0.7 s with a 250 ms release. Square at −18 dB plus sine at −14 dB, 5 ms attacks. Add a cymbal: white noise through a high-pass at 5 kHz, 0.6 s exponential decay, −24 dB.
  - Defeat: E4 → C♯4, 300 ms each, triangle through a 2 kHz low-pass, then silence.
- **Last-Pokémon callout.** Audition `sfx/_UNK_EVT_073.ogg` (1.71 s, M max −9.9) or `_UNK_DUN_Suspense.ogg` (1.46 s) at −18 when the banner shows.

### 5.5 Dynamic ideas (with what is already shipped)

- **Pinch track** (wow-features §6 with 0 new bytes): add a `pinch` field to `src/data/trainers.json`, defaulting to `sm-rival.mp3` or `bw2-kanto-gym-leader.mp3`. On the first send-out that leaves either side with one Pokémon, crossfade over 1.2 s; both tracks loop on §5.1's points. **[ask]** As an alternative with the same song, at the next `loopEnd` restart the loop at `playbackRate 1.0595` (+1 semitone, the classic "hurry" lift). A Settings row "Pinch music: Track / Lift / Off".
- **Low HP:** game-feel 4.14's heartbeat and low-pass, driven from the director and used for your Pokémon only.
- **Density ducking:** the music gives way when the fight is busy and comes back in lulls (4.3), so no stems are needed.
- **Real intensity layers** need stems (an asset ask: tracks with separable channels). Not proposed now.

---

## 6. Sound map: missing and wrong sounds

The sources are files already in `public/assets`. Measured M max is in brackets; "−18" means the target level after normalisation.

| Event | Today | Proposal | Hook | Online |
|---|---|---|---|---|
| Countdown 3-2-1 | `_uiBlip` ×3, identical, left ear | VISUAL-PLAN `countdown` kind on the mono blip (rate 1.0/1.1/1.2). The battle track starts at "3" | `zaCountdown` (K2/P) | `B.countdown` is synced; each client plays its own |
| GO! | `_statUp` (stat jingle, left ear, 95 ms late) | `go` kind, plus a `synth:thump` at 70 Hz for 140 ms, −20 | same | same |
| First send-outs | Cries under the loading screen | Queue cries while no battle scene is up, and play them when the fight shows, 0.6 s apart. Throw `sfx/DUN_Throw_Start.ogg`, then 0.35 s later the pop `_UNK_DUN_Spreading_Light.ogg` (rate 1.25, −22), then the cry +80 ms | `install.ts` (`AUDIO.cry` while `!SCENE.battle && B && !B.demo`) | each client plays its own `sendOut` |
| Swap | `_recall` (2.0 s, leans left) + cry | `_recall` mono and trimmed; add a ball pop `_UNK_DUN_Spreading_Light` (rate 1.3, −22) | wrap the global `sendOut` (not first) | forwarded |
| Swap refused | `_hit` | `deny` UI kind | `uiBlip` table | n/a (local player only) |
| Dodge | menu blip | `_UNK_DUN_Whip.ogg` (0.24 s) at rate 1.25 ±4%, −16, spatial. Landing for H > 1.5 m: `EVT_Tackle.ogg` at rate 1.7, −26 | `uiBlip` table (dodge) | forwarded |
| Dodged! (near miss, your Pokémon) | silent | `_UNK_DUN_Twinkle.ogg` [−14.3] at rate 1.4, −20 | `floatText` wrapper (`'Dodged!'`) | forwarded; the guest plays it only if the side is its own |
| Held charge | burst only | game-feel 4.12 riser (synth), your Pokémon only | director: `act.canCharge && !act.fired`, `act.pow` | derived |
| Full charge | `_statUp` jingle | `_UNK_DUN_Twinkle` at rate 1.0, −18 | `uiBlip` table | forwarded |
| Foe wind-up (`act.charging`, wind > 0.7 s) | burst only | `DUN_Charge.ogg` [−8.5] at rate 0.9, −18, at the foe | director (a new `e.act` with `charging`) | derived |
| Hit tiers | 3 samples, `0.45 + frac`, no crit cue, super ≈ neutral | Rate 1.06 / 1.0 / 0.94 / 0.88 (±3%) and gain −3 / 0 / +2 / +3 dB by tier (frac < 0.05 / < 0.12 / < 0.22 / ≥ 0.22). Super-effective +2 dB plus `_UNK_DUN_Echo_Hit` [−10.7] at rate 1.1, −20. Crit: `_UNK_DUN_Twinkle` at rate 1.6, −18. Not very effective: −4 dB, rate 0.9. Tier ≥ 3: `synth:thump` (50 Hz, 90 ms) | `hitSound` override; a `floatText('Critical!')` flag that `hitSound` reads in the same frame | forwarded (pseudo-src for the synth) |
| Your hit confirmed | none | game-feel 4.4 tick (2.6 kHz, 25 ms), UI bus, not spatial | engine: a hit generic whose `sourceAt(x)` is the local player's foe | derived on each client |
| Clash start | silent | `_hitSuper` at rate 0.75, −12, plus `_UNK_DUN_Clank.ogg` [−15.4] at rate 0.9, −16, plus thump; clash duck | director: a beam gains `clash` | derived |
| Clash sustain | menu-blip spam | Silence the blips. game-feel 4.11 drone, plus `_UNK_DUN_Echo_Hit` alternating rate 1.0/1.12 at −24 on the sim's 0.28 s beat | `uiBlip` table (clash → none) and director | derived |
| Clash won | silent | `_UNK_DUN_Shatter_2.ogg` [−8.1] at rate 0.85, −12, plus `EVT_Tower_Quake.ogg` at rate 1.3, −20, plus thump | director (the clash ends with a dead beam) | derived |
| KO (mid-match) | cry, then `_faint` (left only) | Keep, with `_faint` mono; music −6 dB for 0.6 s | `faint` wrapper | forwarded |
| Final KO / results | nothing changes | KO duck and low-pass, `B.over` fade, stinger, results bed (§5) | director | derived |
| Fell asleep | silent (no `slp` generic) | `sfx/DUN_Sleep.ogg` [−9.5], −17 | engine alias `gen('slp')` | forwarded |
| Status inflicted | one-sided, 12 dB spread | Mono and normalised to −17 | bank | n/a |
| Heal (items, drain, Leftovers) | silent; `_heal` never used | `_heal` at −18 when the gain is ≥ 4% of max HP, at most once per 1.5 s per side | wrap the global `heal(m, amt, x, y)` (its return value) | forwarded |
| Weather starts (ability or Setup) | banner only | The weather move SFX at −18, not spatial: `raindance` (needs +8 dB), `sunnyday`, `sandstorm`, `hail` | wrap the global `setWeather` | forwarded |
| Weather bed | none | Synth. Rain: pink noise band-passed 0.6-6 kHz at −34 LUFS plus droplet ticks. Sand and snow: noise band-passed with a 0.1 Hz LFO. Fades 2 s in and out | director (`B.field.weather`) | derived |
| Terrain starts | banner only | `electricterrain` / `grassyterrain` / `mistyterrain` / `psychicterrain` at −20 | wrap `setTerrain` | forwarded |
| Stealth Rock / Spikes | `_hit` / silent | `_UNK_DUN_Break.ogg` [−10.0] at rate 1.2, −16 / `DUN_Throw_Spike.ogg` at rate 1.1, −18 | `uiBlip` table / wrap `chip` (`why === 'hazard'`) | forwarded |
| Rock destroyed | `_hit` | `_UNK_DUN_Break` at rate 0.9, −14, plus `EVT_Tower_Quake` at rate 1.6, −26 | `uiBlip` table | forwarded (not spatial: `uiBlip` has no x) |
| Mega | designed sound plus 2 stray blips; doubled on the guest | Silence both blips. `MEGA_SFX` through `AUDIO.fx`; Mega duck | `uiBlip` table, `mega.ts` | local on each client |
| Move without a file | silent, or `_hitWeak` at fire time | First restore the 132 files. Then a category whoosh: Physical `_UNK_DUN_Whip` at rate 0.9; Special `_UNK_DUN_Energy.ogg` [−10.0]; Status `_UNK_DUN_Twinkle` at rate 0.8 | `AUDIO.move` manifest check plus the `uiBlip` table. The category and position come from a `fireMove(side)` wrapper that records the firing side for the duration of the call | forwarded |
| Lock-on on / off | silent | blip pair at rate 1.5 → 1.8, −22 / single blip at rate 1.2, −24 | director: the edge of `R3D.battle.camera.locked` | local |
| Low HP, crossing 25% (yours) | none | `_UNK_DUN_Suspense.ogg` [−15.7], −22, once; then the heartbeat | director | derived |
| Arena ambience | none | game-feel 4.16 one-shots on the amb bus | director | derived |
| Title demo bout | full soundscape | demo bus at −12 dB, attack shouts off, no director sounds | engine (`B.demo`) | n/a |
| Team Builder move preview | muted (`pvMuted`) | Optional: let `AUDIO.move` through once per loop on the UI bus at −12 (override `pvMuted`, a global) | `hooks.ts` | n/a |

---

## 7. Code changes by file

### 7.0 Phase 0: interim patch (1-2 h, before the full engine)

In `src/audio/install.ts`, replace `AUDIO.play` with a copy of the element version that:
1. inserts `GainNode{channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers'}` between the `MediaElementSource` and the panner. This is the mono downmix and fixes F1;
2. pans with the corrected formula from §4.5 (fixes F3);
3. sets `a.currentTime = META[src]?.lead ?? 0` (fixes F2);
4. checks a manifest in `move()` (F6).

Add the `uiBlip` battle table (§7.6) and the guest dedupe (§4.7). Verify each with the §8 checks.

### 7.1 `src/audio/engine.ts` (new)

The context, the §4.1 graph, buses, ducks, the limiter, slider polling, visibility suspend and gesture unlock.

```ts
export const ac = new AudioContext({ latencyHint: 'interactive' });
const db = (d: number) => (d <= -90 ? 0 : 10 ** (d / 20));
const limiter = new DynamicsCompressorNode(ac, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.12 });
export const master = new GainNode(ac); master.connect(limiter).connect(ac.destination);
const mk = (to: AudioNode, d = 0) => { const g = new GainNode(ac, { gain: db(d) }); g.connect(to); return g; };
export const bus = { sfx: mk(master), cry: mk(master), ui: mk(master), amb: mk(master), stinger: mk(master), demo: mk(master, -12) };
export const musicLP = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 22050 }); musicLP.connect(mk(master));
export const musicDuck = new GainNode(ac); musicDuck.connect(musicLP);
const ducks = new Map<string, number>();   // name -> dB
export function duck(name: string, d: number, tc = 0.1) {
  ducks.set(name, d);
  let sum = 0; for (const v of ducks.values()) sum += v;
  musicDuck.gain.setTargetAtTime(db(sum), ac.currentTime, tc);
}
const slider = (v: number) => (v <= 0 ? 0 : db(30 * Math.log10(Math.min(1, v))));   // §4.8 law
export function tick() {   // every frame, from director.ts
  const v = AUDIO.vol, ok = (x: unknown, d: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x as number)) : d);
  master.gain.setTargetAtTime(slider(ok(v.master, 1)), ac.currentTime, 0.03);
  // ...music, sfx, cry, ui the same way, each times its §4.2 calibration constant
}
addEventListener('pointerdown', () => ac.resume(), true); addEventListener('keydown', () => ac.resume(), true);
document.addEventListener('visibilitychange', () => { if (STORE.get('muteBg', true)) document.hidden ? ac.suspend() : ac.resume(); });
```

Why: it fixes F4, F10 (ducks) and F12, and gives one place to tune. Verify with §8 (meter, pause duck, alt-tab).

### 7.2 `src/audio/bank.ts` (new)

Fetch and decode with a concurrency of 6. Mono downmix for every non-music source. Pre-gain from `src/data/audio-meta.json`. `lead`/`end` trim. LRU byte budget, `preload(set)`, `exists(src)` (manifest), and an element fallback on a miss. Why: F1, F2, F6, F9. Verify: the latency and memory checks (§8).

### 7.3 `src/audio/voices.ts` (new)

`start({src, kind, vol, rate, pos})` with the caps, dedupe, steal and per-side cry slot from §4.4, the spatial model from §4.5, and 30 Hz updates for long voices.

```ts
export function sourceAt(x?: number) {          // the sim passes only x; guests receive Math.round(x)
  if (x === undefined || typeof B === 'undefined' || !B?.sides || !R3D?.battle?.ready) return null;
  let best = -1, bd = 2.5;
  for (let i = 0; i < B.sides.length; i++) { const d = Math.abs(B.sides[i].ent.x - x); if (d < bd) { bd = d; best = i; } }
  return best < 0 ? null : R3D.battle.mons[best].root.position;   // world position, height included
}
export function spatial(p: { x: number; z: number }) {
  const b = R3D.battle, L = b.mons[b.me].root.position, yaw = b.camera.yaw;
  const dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz);
  const pan = Math.max(-1, Math.min(1, (dx * -Math.cos(yaw) + dz * Math.sin(yaw)) / 8)) * 0.65;
  let gain = 1 / (1 + 0.035 * Math.max(0, d - 5)), lp = d < 15 ? 20000 : 20000 - 15000 * Math.min(1, (d - 15) / 30);
  if (dx * Math.sin(yaw) + dz * Math.cos(yaw) < -1) { gain *= 0.8; lp = Math.min(lp, 9000); }
  return { pan, gain, lp };
}
```

Why: F3, F8. Verify: the pan test and the stack test (§8).

### 7.4 `src/audio/music.ts` (new) and `src/data/music.json` (new)

`music.json` holds `{ src, lufs, loopStart, loopEnd, kind: 'buffer' | 'element', pinch? }` per track, from §2.3 and §5.1.

`music.ts` provides:
- `play(src, { fade, at })`: equal-power crossfade, resume positions for `element` tracks, restart when the current state is `ended`;
- `fadeOut(s)`, `stinger(kind)` and the pinch switch.

It installs as `AUDIO.playMusic`, keeps `AUDIO.musicSrc` up to date (`render.js` reads it every frame) and exposes the `AUDIO.music` facade (§4.8).

```ts
function startBuffer(t: Track, at = 0, fade = 0.05) {
  const s = new AudioBufferSourceNode(ac, { buffer: t.buf, loop: t.loopEnd > 0, loopStart: t.loopStart, loopEnd: t.loopEnd });
  const g = new GainNode(ac, { gain: 0 }); s.connect(g).connect(musicDuck);
  g.gain.setTargetAtTime(db(-14 - t.lufs), ac.currentTime, fade / 3);
  s.start(ac.currentTime + 0.02, at); return { s, g, t0: ac.currentTime - at };
}
```

Why: F5, F10. Verify: the seam audition and transition checks (§8).

### 7.5 `src/audio/director.ts` (new)

This runs on its own `requestAnimationFrame`, at under 0.05 ms per frame. It reads `B`, `SCENE` and `R3D.battle` (`me`, `camera.yaw`, `camera.locked`, `mons`). It drives:
- the ducks of §4.3 and the states of §5.3;
- `B.over` → fade, stinger, bed;
- the cry queue during loading;
- the charge riser, the foe wind-up warning and the clash drone, start and win;
- the low-HP heartbeat and the weather and arena beds;
- the lock-on edges and the demo bus.

Everything is derived from synced state, so host and guest agree. Use the game-feel `B.jx` juice log when it exists. Until then, derive events from state and from the `hooks.ts` wrappers.

### 7.6 `src/audio/hooks.ts` (new): wraps sim globals

Top-level functions in classic scripts are writable global properties: `teambuilder.js` already reassigns `window.uiBlip`. So no sim patch is needed. Install after `za-theme.js`, which `main.ts` guarantees, and wrap whatever is current, so K2's override stays the UI fallback.

```ts
type K = 'dodge' | 'chargeFull' | 'clash' | 'rock' | 'stealthRock' | 'noSfx' | 'megaStart' | 'megaReveal' | 'swapDenied';
const BATTLE_BLIPS: [(f: number, l?: number, t?: string, v?: number) => boolean, K][] = [
  [(f, l, t) => f === 520 && l === 0.04 && t === 'triangle', 'dodge'],          // updateSide
  [(f, l, t) => f === 990 && l === 0.08 && t === 'square', 'chargeFull'],       // updateSide
  [(f, l, t, v) => l === 0.05 && t === 'square' && v === 0.05, 'clash'],        // clashFx
  [(f, l, t) => f === 90 && l === 0.12 && t === 'sawtooth', 'rock'],            // hitRock
  [(f, l, t) => f === 140 && l === 0.08 && t === 'square', 'stealthRock'],      // updateHazards
  [(f, l, t) => l === 0.06 && t === 'square' && f >= 300 && f < 400, 'noSfx'],  // fireMove fallback
  [(f, l) => f === 330 && l === 0.35, 'megaStart'],                             // tryMega
  [(f, l) => f === 880 && l === 0.25, 'megaReveal'],                            // megaFlash
  [(f, l) => f === 160 && l === undefined, 'swapDenied'],                       // doSwap
];
const ui0 = window.uiBlip;
window.uiBlip = (f: number, l?: number, t?: string, v?: number) => {
  const k = BATTLE_BLIPS.find(([m]) => m(f, l, t, v))?.[1];
  return k ? battleCue(k) : ui0(f, l, t, v);   // battleCue: §6 rows; 'clash', 'megaStart', 'megaReveal' play nothing
};
```

Also wrap:
- `fireMove(side)`: set `FIRING = side` for the duration of the call, so the `noSfx` cue and the attack-shout policy (§4.4) know the move's category, base power, `act.pow` and position;
- `hitSound(frac, eff, x)`: tiers, layers, `synth:thump`;
- `floatText` (a cheap string check for `'Critical!' 'Dodged!' 'Hung on!' 'Endured!' 'No effect'`);
- `heal`, `setWeather`, `setTerrain`, `sendOut` (ball pop), `chip` (hazards), `faint` (KO duck and last-Pokémon detection via the global `remaining(side)`).

Every event sound goes through `AUDIO.play` so netsync forwards it (§4.7). Verify with the stereo, dodge and clash checks (§8). Coordinate with K2: its `zaSfx` and frequency-band mapping stay as the UI fallback.

### 7.7 `src/audio/install.ts` (new) and `src/main.ts`

- Replace `AUDIO.play/move/gen/sfx/cry/playMusic`, keeping the method names and `this.play` routing, so netsync and `pvMuted` still intercept.
- Add `AUDIO.fx`, `AUDIO.duck`, `AUDIO.preload` and `AUDIO.locked`.
- Wrap `R3D.load` for preloading (§4.6).
- Add the `gen` aliases: `slp → assets/sfx/DUN_Sleep.ogg`.
- `src/main.ts`: `import { installAudio } from './audio/install';` and call `installAudio()` right after `createR3D(R)`, before `window.BOOT!()`.

### 7.8 Lane 3D (after S2.P0)

- `src/battle/fx/mega.ts`:
  - `sfx()` → `AUDIO.fx(MEGA_SFX, ...)`, local;
  - delete the guest-only reveal cry, because the host's `megaFlash` cry is forwarded (F11);
  - call `AUDIO.duck('mega', ...)`, or leave it to the director.
- `src/battle/battle3d.ts`: delete the `AUDIO.panFor` override once `voices.ts` lands. It goes unused immediately, so this is cleanup only.

### 7.9 Lane UI (`public/ui/za-theme.js`)

- K2 `zaSfx`: unchanged. It gets mono, panning and the UI bus for free because it plays `_uiBlip` through `AUDIO.play`.
- `zaCountdown`: keep calling `zaSfx('countdown', n)` / `zaSfx('go')` (prebattle §5).
- `SettingsScene.items`: master, music, sound effects, cries and mute-in-background rows (flow-audit R7). They write `AUDIO.vol.*` and `STORE` only; never `AUDIO.music.volume`.
- visual-endcaps' `zaPauseAudio`: replace the volume writes with `AUDIO.duck('pause', on)`, or drop it, since the director sees `B.paused`.
- F package: draw the "Click or press a key for sound" hint while `AUDIO.locked && INPUT.usingPad`.

### 7.10 Tools and data

- `tools/audio-meta.mjs` (new; needs ffmpeg on PATH). For every file under `public/assets/{sfx,sfx-move,cry}`, decode to mono, then record M max (`ebur128`), the RMS fallback, `lead` and `end` (`silencedetect`), and which channel is silent. Write `src/data/audio-meta.json`, rounded to 0.1 dB and 1 ms: about 60 KB, about 15 KB gzipped. It runs in about 60 s with 4 workers. Re-run it after any asset change, as `tools/home-webp.mjs` is.
- `tools/audio-check.mjs` (new; node only, in the style of `sim-check`). Fail if:
  - any path in `MOVE_SFX`, `VFX.sounds`, `MOVE_BEHAVIOUR` voices or the arena and trainer music is missing;
  - a used track has no `music.json` entry;
  - a battle-blip signature in `hooks.ts` no longer appears in `battle.js` (it greps the literal calls).
- `tools/music-loops.mjs` (new). The loop finder behind §5.1: onset autocorrelation, then a per-window waveform check. Run it on any new track and paste its output into `music.json`.
- `src/data/arenas.json`: give Grove `"music": "assets/music/sm-rival.mp3"`, then re-run the importer that writes `public/ui/world3d.js`. `src/data/trainers.json`: an optional `pinch` field.
- Assets:
  - restore the 132 files from the 2D project at 128 kbps (+~5.2 MB);
  - optionally trim the 6 looped battle tracks with `-c copy` (−3.8 MB);
  - `pawmot` (8 kHz) and `bombirdier` (−26.8 M max) are worth re-ripping.
  - After any change, re-run `tools/deploy-ignore.mjs` and check the 1 GB budget (§9).

---

## 8. Verification

| Check | How | Pass |
|---|---|---|
| Stereo (F1) | Headphones: menu blips, countdown, GO!, a burn, a stat drop. In the console, `bank.get('assets/sfx-move/_uiBlip.mp3').numberOfChannels` | Centred; 1 channel |
| Lead-in (F2) | Frame-step a hit with `AUDIO.debug = true`, which logs the call time and `source.start` time plus `ac.baseLatency + ac.outputLatency`. Old path: listen for the element's `playing` event | Under 40 ms from call to sound (today 120-200 ms) |
| Pan (F3) | At the opening framing, `AUDIO.play('assets/sfx-move/_hit.mp3', 1, 1, B.sides[1].ent.x)` with the foe left of the crosshair, then right of it | Audibly left, then right; your own Pokémon's sounds centred |
| Mix (F4) | Record 60 s of CPU vs CPU on Shore (`sm-trainer`) and Tower (`spl-elite4`) with OBS. Run `ffmpeg -af ebur128=peak=true` on it, and on a music-only pass (`vol.sfx = 0`) | Bed −22 ±2 LUFS on both arenas; menu → battle within 2 LU; true peak ≤ −1 dBTP; hits clearly above the bed |
| Loops (F5) | `AUDIO.music.seek(loopEnd − 3)` (dev only) on each track in `music.json` | No click, gap or jump; no fade heard in a 3-minute fight |
| Missing files (F6) | `node tools/audio-check.mjs` | 0 missing; a Counter or Sheer Cold makes a sound |
| Battle blips (F7) | Dodge, full charge, clash, a refused swap, a rock break and a Mega in one session | None of them sounds like a menu or a stat boost |
| Stacking (F8) | Bullet Seed ×5 and a 2 s laser into the dummy, with `AUDIO.debug.voices` | At most 3 `_hit` voices at once; no level jump above tier 4; no dropped hits |
| Memory (F9) | `AUDIO.bank.bytes` after 10 battles with different teams; Chrome task manager | At or under the 64 MB budget; flat across the battles |
| Online (F11) | Host and guest, a Mega Evolution. Count `MEGA_SFX` plays on the guest by logging `AUDIO.fx` and `AUDIO.play` | Exactly 1 Mega sound and 1 reveal cry |
| Music flow (F10) | Menu → Teams → Menu; Setup → fight → pause → resume → win → rematch → back; alt-tab mid-fight | Crossfades, no cuts; menu resumes its position; rematch restarts the intro; muted while the tab is hidden |
| Phone | iPhone: Music slider at 0 and at 10; a fight on Grove online. Android: the console during a 10-battle session | Audible change; music plays; no WebMediaPlayer warnings |
| Sim untouched | `node tools/sim-check.mjs 20` | Same results as before (audio has no sim edits) |

---

## 9. Budgets

- **CPU.** At most 32 voices, each a BufferSource, a Gain, a StereoPanner and (for spatial voices) a Biquad, with no per-frame allocation in the director. The synth voices (riser, drone, heartbeat, beds) add about 8 nodes. Audio-thread load stays well under 1% on a desktop. Decoding runs off the main thread during `LoadingScene`, which already waits on the 3D load.
- **Memory.** SFX bank: about 32 MB per battle, 64 MB budget, mono halving SFX memory compared with today's stereo. Music: one battle buffer of 20-36 MB once trimmed, plus one more during a crossfade. `spl-elite4` and `flower-man` stream through an element. The element pools are gone.
- **Bytes.** +5.2 MB (restored SFX) −3.8 MB (trimmed tracks) +~15 KB gzipped (meta) ≈ **+1.4 MB**. Removing the two unused tracks instead of using them would save 3.4 MB; this doc uses them.

---

## 10. Open questions

1. **[ask]** Cry shouts: keep the 2D game's frequency (70% chance, at least 1.4 s apart) or use §4.4's policy?
2. **[ask]** Pinch music: a different track (0 bytes; the two unused tracks), the +1 semitone lift, or off?
3. Victory/defeat: the synth stand-in now, or wait for a ripped jingle (game-feel §8 item 2)?
4. Grove's track: `sm-rival` (proposed), or another track the user prefers.
5. Pause music: duck to 40% with the muffle (proposed; it resolves visual-endcaps Q5), or mute.
