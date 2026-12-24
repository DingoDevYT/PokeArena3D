# Adventure mode, section 13: Dialogue and cutscenes

Section 13 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the dialogue overlay (box, name plates, portraits, choices, number and name entry, barks, emotes), the text engine, voice blips, string tables, the cutscene layer on 14's script VM (timelines, shots, actors and the ops it adds), authoring checks, skipping, and ends with the complete script for beat S06.
- Two-digit numbers ("06", "14 §5.2") cite the other sections of `docs/adventure/`. Short map ids (R02, T01) are 03's `MapDef` ids.
- **Ownership.** 13 owns the dialogue overlay, barks, emotes, the log, the text engine, voice blips, string tables, `CutCam` and its shots, and how a skip looks. 14 owns the script VM: the script header, `OP_SPECS` (with §6.2's additions), threads, waiters, skip rules, flags and triggers. 06 §5 owns choosing what a press talks to and its prompt (`zaWorldPrompt`). 28 §4.1 holds the final bindings, taken from §2.5.
- Frame positions are px in the 1536 × 864 design frame (`zaFrame()`); sizes are in u (VISUAL-PLAN §1.1).
- **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| C1 | One engine | Dialogue and cutscenes run on 14's script VM (14 §5, which replaces 02 §12). A cutscene is a foreground script with `mode: 'cut'`; timelines are `cue` blocks inside the op list. This section adds rows to 14's `OP_SPECS` (§6.2) and defines no script header or waiter type of its own | One loader, one header, one save rule (flags, never a program counter), one checker; 04's s06 already has this shape |
| C2 | Box | A dark over-3D slab (`card3D`) with white sentence text; the speaker in a pennant in 04's plate token; choices are kit option rows | The kit allows one white slab per screen (VISUAL-PLAN §2.4), and that is the selected choice |
| C3 | Portraits | None by default: the camera frames the speaker. A live head-cam (`Portrait`, `src/battle/portrait.ts`) only for an off-camera speaker | The speakers are on screen in 3D; a portrait would show them twice |
| C4 | Pace | 50 characters/s; the first press completes the box; hold to fast-forward ×4 | The 2D adventure's agreed rules (`talkStep()` in `../COMMS/PokeArena/src/adv-scene.js`) |
| C5 | Voice | Blips synthesized per character on Web Audio; Pokémon speak with their cry | 0 bytes, a recognisable voice per character; 01 §6.5 rules out voice acting and lip-sync |
| C6 | Strings | One `{ key: text }` table per script per language (04 §5), with markup tags and `{tokens}`; pagination at runtime | Translations change length; the runtime re-paginates, the author doesn't |
| C7 | Camera | Named shots per zone driven through 02's `CameraBlend`, using `MegaCine`'s `w / pos / look` contract | The repo's one working cinematic (`src/battle/fx/mega.ts`) already blends over a gameplay camera this way |
| C8 | Skips | In a `cut` script with `skip: 'toInput'` (14 §5.1), hold Start for 1.0 s; the VM runs instantly to its next stop point (a decision, a fight, the end), applying every state change | P5 (nothing unskippable over 20 s); P1 (a skip never resolves a fight) |
| C9 | Battle barks | A line spoken during a fight becomes a Z-A battle-log row, never a box | No overlay over a live fight; Z-A puts battle words in the log (`za_battles.jpg`) |
| C10 | Format | Scripts are `.jsonc` files in `public/adventure/scripts/` (14 E1); string tables are plain `.json` (§5). Inline `"=Text"` drafts in dev, moved into the tables by a tool | Authors comment scripts; one extension and one format in dev and in the build |

## 1. What it builds on

- **Kit** (`public/ui/za-theme.js`): the `window.ZA` tokens; `zaFrame()`, `zaEdges()`, `zaSlotR()`; `zaRow()`, `zaSlabPath()`, `zaCursor()`, `zaFit()`, `zaPrompts()`; `ZI.draw()` and the `ZK` caps with `icon()` / `iconW()`; `zaToast()`. Still to land: K1.1's `zaPennant`, `zaInfoCard`, `zaShutter`; K2's `zaSfx`, `ZA_CTL`; H's `zaLogPush` (visual-hud §4c.9).
- **Input** (`public/ui/core.js`): `INPUT.hit / held` on `OK` (A, Enter, Space), `BACKK` (B, Esc, Backspace, RMB) and `START` (Start, Esc, P); `INPUT.menu`'s 0.35 s / 0.08 s repeat; `hot()`. touch.js turns a tap into `MOUSE.hit` and hides its buttons while `SCENE.uis` is not empty.
- **Audio:** `AUDIO.cry()`, `AUDIO.ac`, `AUDIO.vol.sfx`; K2's Web Audio UI bus (docs/improve/PLAN.md, K2 item 8).
- **3D:** `Portrait` (a 288² head-cam, 30 fps since 139d5e9a); `TPSCamera.cine(w, pos, look)`, fed by `MegaCine` in `Battle3D.draw()`; `LENS` and `lensMask()` in `src/world/lens.ts` (the battle's prop dissolve, whose uniforms `Battle3D.draw()` sets every frame); `TrainerModel.play(name, once, fade)`; the Pokémon clip names in `models.ts`; `EyeController`'s jaw, sampled from `Roar`.
- **Designs:** 14's VM (§5: the script header, `OP_SPECS`, `ScriptHost`, threads, segments and skip rules; §4: triggers); 02's overlays, FSM and `CameraBlend`; 06 §5's `Interactable` selection and `zaWorldPrompt`, and 06 §6.2's `LENS` set-up; 07 §2.3's `spawns` and `shots`; 11 §6's `nick()`; 04's `CharacterDef` and copy budget (2 lines and 96 characters a box, 4 boxes a run, 14 a beat); the customiser's `AvatarFace` (cells open, half, closed, sharp, sad; jaw 14° / 22°), `AvatarDrivers` head look-at, locators `CamTgtHead` and `loc_ob_obj`.
- **2D precedent** (owner-agreed): `ADVUI.say / pages / choice` in `../COMMS/PokeArena/src/adv-ui.js`: two-line boxes, a name tab, answers over the box's right end.
- **Refs:** none of the 7 `za-refs` shows Z-A's dialogue box. The closest are `za_tm.jpg`'s subtitle strip (white text on a dark bar; a trailer subtitle, not game UI), `za_battles.jpg`'s log rows and `za_z-aclub.jpg`'s name tags over trainers.

## 2. The dialogue overlay

`src/adventure/ui/dialogue.ts` **new** is 02's `Overlay` with id `dialogue`: `blocksWorld: false`, `pausesBattle: false`, `opaque: false`. It draws through `src/adventure/ui/za.ts` (02's typed facade over za-theme).

### 2.1 Layout

| Element | Position and size | Look |
|---|---|---|
| Box | x 232-1304, y 584-720 (1072 × 136), r 14 | `card3D`; no border, glow or blur |
| Text | 2 lines from x 280, 976 wide, centred on y 632 and 674 | `ZA.fBR(28)` white; keyword spans `val` |
| Name pennant | x 256, y 560-596 (h 36), point 0.36h | plate token; short name in `ZA.fD(15)` caps, tracking 1.5u, white, 16u inset |
| More caret | centre (1268, 696), 22u | `ph-caret-down` in `cue`; bob 3u over 1.2 s |
| Head-cam | 112² at (248, 596), r 14; text then starts at x 384 (872 wide) | `Portrait` on the pastel `pastT → pastB`, type-tinted for a Pokémon |
| Choices | x 888-1304; rows 56 tall on a 64 pitch, the last ending at y 568 | `zaRow`: idle `card3D` (r 8); active white slab (`zaSlabPath`) and the 40u lime cursor |
| Number entry | cycle row y 512-568; total row y 448-504 | `zaRow` cycle; total as a `dis` row |
| Prompts | right edge `zaSlotR(E)`, y 830 | `zaPrompts`: ≤ 4 glyph + verb pairs, active device only |
| Letterbox | bands y 0-104 and 760-864 | `band`, hard edges |
| Large text (setting) | box y 556-720; `ZA.fBR(34)`, lines on 604 and 656 | pennant 28u higher |

- The box stays in the content band (y ≤ 720) in both modes, clear of the lower letterbox band at 760.
- While up, the overlay sets `window.ZA_CINE = 1`: the overworld HUD fades out in 250 ms, as the battle HUD does under K2's wrapper.

### 2.2 Speakers

| Speaker ref | Pennant | Voice | Portrait |
|---|---|---|---|
| `npc:<id>` with a `CharacterDef` (04 §3.1) | its `short` name in its plate (`chip`, `foeD`; the `{ when, on, off }` form for Wynn) | its `voice` (§4) | head-cam when off-camera |
| `npc:<zone>.<name>`, a zone NPC (12 §1.1 `ZoneNpc`) | its `name` ("Angler"), or the trainer's class and name | its preset's `voice` (12 §5.2 `PresetDef.voice`, a §4 voice id) | same |
| `mon:<npc>`, `wild:<tag>`, `follower` (14 §5.2's actors) | species or nickname after a 22u type disc (`zaTypeBadge`) | its cry once per run of boxes; no blips | head-cam when off-camera |
| `self` on a `read` use (a sign: 14 §4.1's `uses`, 07's `sign` markers; a line said as `sys` gets no pennant) | the sign's title key after `ph-signpost` | none | none |
| `sys` (narration, notices, key items) | none | none; `zaSfx('cycle')` on open | the item icon for a key-item `give` |

- The player never speaks (04 S3). Answers are choices, never boxes.
- **Off-camera** means the speaker's `CamTgtHead` projects outside x 0.08-0.92 or y 0.08-0.62 of the screen, is over 24 m away, or a ray from the lens meets a grid wall cell first. `say` forces it with `off: true` (a voice behind a door, a runner's dispatch at a heal point, 04 §2.5).

### 2.3 Choices (`ask`)

- The question is the box's text; `ask` and 14's `choice` (an `ask` with inline branches) draw the same rows. The options enter when it has typed out: x +32u → 0 over 240 ms with a 40 ms stagger, then the cursor at +180 ms (VISUAL-PLAN §1.7).
- 2-4 options, each ≤ 28 characters in `ZA.fB(24)`. An option can be `{ k, glyph?, tag? }`: a 24u glyph (a weather square) at +20u, and a mint pennant (`ZA.fD(12)`, `penInk`) at the right end. 05 §5's ground ask uses both.
- `shuffle` orders the options with a seed from the save and the script id, so a replay shows the same order. The value written is always the data index.
- `def` sets the first focus (default 0). `cancel: i` makes Back choose option `i`; without it Back plays `deny`.
- `card: { mon, lv }` draws a `zaInfoCard` at x 232-856 × y 200-568, left of the rows (04 S04's Partner Pen; asked for in 04 §6).
- No timer and no auto-pick. Auto-advance never answers.

### 2.4 Number and name entry

- **`num`:** one cycle `zaRow` ("Quantity", "×12"), plus a total row ("Total 1,200") when `price` is set.
  - ←/→ step 1 and ↑/↓ step 10 (stick, d-pad, WASD, arrows, with `INPUT.menu`'s repeat); the wheel steps 1.
  - Typed digits replace the value; Backspace deletes a digit, and on an empty field cancels.
  - OK confirms; values clamp to `min..max`; a cancel writes −1.
  - The Mart's quantity row is the same widget (`src/adventure/ui/numrow.ts` **new**).
- **`name`** (a nickname after a catch, 11 §6; also a map pin's label, 16 §7): the keyboard edits inline in the box.
  - Input is checked by 11 §6's `nick()`: NFC, trimmed, spaces collapsed; 1-12 Latin letters (ASCII and Latin-1 accents), digits, spaces and `.'!?-`. For a nickname, empty or the species name stores `''`. "Zoë!" is accepted.
  - Profile's narrower rule (`[\w .'-]`, ≤ 12, `profileName()`, visual-menus §4d) is the trainer name's only, `{name}` (§3.3). Neither set admits the markup characters `< > { }`.
  - A pad opens M's `zaKeyboardOpen`. A phone taps a `hot(…, { field: true })` rect, which opens its keyboard (touch.js `T.kbd()`).

### 2.5 Input

| Action | Keyboard + mouse | Pad | Touch |
|---|---|---|---|
| Complete the box, then next | E, Enter, Space, LMB anywhere | A | tap |
| Fast-forward ×4 (hold) | Shift or RMB | B | press ≥ 0.35 s |
| Move between choices | W/S, ↑/↓, wheel, hover; 1-4 choose at once | stick, d-pad | tap a row |
| Confirm / cancel a choice | E, Enter, Space, click / Backspace, RMB | A / B | tap / none |
| Log | Tab | Y | Log pill |
| Skip the scene (hold 1.0 s) | Esc or P | Start | Skip pill, held |
| Pause | Esc or P, released in < 0.25 s | Start, same | pause pill |

- Presses must be fresh (`INPUT.hit`), and a box ignores them for its first 0.15 s, so a mashed key never skips a box unread.
- Opening and closing both call `focus.suppressHeld()` (02 §3): Shift or B held from running can't fast-forward, and E, Space or LMB held at the end can't hop or send out.
- START is read before BACKK, so Esc never fast-forwards or cancels.
- A background `hot(0, 0, VW, VH, { click: next })` goes first, the choice rows after (VISUAL-PLAN §1.10). There is no pointer-lock claim; the click that closes the last box re-requests the lock in its own handler (user activation).

### 2.6 Motion and sound

| Event | Motion | Sound |
|---|---|---|
| Box opens | y +16u → 0 with alpha, 200 ms `ZA.ease`; pennant x −24u → 0, 180 ms from +60 ms; typing from +120 ms | voice blips |
| Speaker changes | pennant out −12u in 90 ms, the new one in from +12u in 120 ms (the §1.7 value cycle); the box stays | |
| Next box | the text clears and types again | `zaSfx('cycle')` |
| Choice focus / confirm / cancel / refused | cursor pop 140 ms | `move` / `confirm` / `back` / `deny` |
| Box closes | alpha → 0 and y +8u, 140 ms `ZA.eIn` | |
| Letterbox | in 400 ms `ZA.eInOut`, out 260 ms `ZA.eIn` | |
| `ZA.calm` | every motion above becomes a 120 ms fade; no bob, no shake | |

### 2.7 Emotes and barks

- **Selection and prompt:** 06 §5 (`zaWorldPrompt` **new**). Which NPC, sign or pickup a press talks to, and the chip that says so, are 06's; 16 §2.5 lists that chip as the HUD's one world prompt, with its verbs. This section draws no talk prompt of its own.
- **Emote.** A `hudSlab` disc (r 20u) 0.35 m over the head with a 24u glyph: `!` `ph-exclamation-mark` (on a `foe` disc when a trainer spots you), `?` `ph-question`, `heart` `ph-fill-heart`, `...` `ph-dots-three`. Pop 180 ms (`ZA.eBack`), hold 0.9 s (P3's floor is 0.6 s), out 140 ms.
- **Bark** (ambient chatter, follower reactions): a name tag in the speaker's plate over one line (`ZA.fBR(19)`, ≤ 56 characters, ≤ 420u, on a `hudSlab`), like `za_z-aclub.jpg`'s tags. It stays for the `bark` op's `secs` (14 §5.2), or for 2.4 s + 0.04 s per character when `secs` is omitted (§6.2). 3 blips; within 18 m and in view only; at most 2 at once; no input.
- **In a fight** a bark is a log row instead: `zaLogPush(kind, short + ': ' + text, null, 'ph-chat-circle-dots')`, inside the log's 3-row cap.
- **Placement.** Emotes and barks are placed with `R3D.adventure.toScreen` (02); `zaClampScreen` keeps an emote inside the screen.

### 2.8 Talk framing and phones

- **The 2-shot.** A `say` with no scripted shot uses an `over` shot (06 §6.1 runs it for an `npc:*` speaker within 6 m, or 12 m in a `spotted` thread; signs and objects keep the explore rig): lens 1.5 m behind, 0.6 m beside and 0.15 m above the player's `CamTgtHead`, aimed 0.1 m below the speaker's head, FOV 40°, blended in over 0.6 s (cubic in-out, 02 `CameraBlend`).
  - Both heads must project into x 0.2-0.8 and y 0.18-0.55 of the screen, above the box; failing that, the other shoulder, then 06 §6.4's fallback: the talk rig stands down and the explore rig pulls in to 4 m behind the avatar, which now faces the speaker.
  - The player turns to the speaker in 0.25 s, the NPC to the player in 0.3 s; the follower stops at heel. On close, the explore rig takes over from its pre-talk yaw in 0.6 s.
- **Phones (`zaC()`).** Box from x 12 to VW − 12, 12 px off the bottom; 16 px text on a 22 px pitch (`TEXT_MIN` 14 while drawing); pennant 24 px in `ZA.fD(11)`; choice rows 44 px tall, min(VW × 0.5, 320) wide; no key prompts; Log and Skip as 40 × 28 px pills top right.

## 3. Text engine

`src/adventure/text/` **new** holds `strings.ts`, `markup.ts`, `layout.ts` and `typer.ts`. Only `layout.ts` measures, through an injected `measure(s, px)`: canvas `measureText` in the game, a width table (`src/data/adventure/text-metrics.json` **new**) in `tools/adv-check.mjs`.

### 3.1 Pipeline

`strings.get(lang, key)` (fallback lang → `en` → `⟦key⟧` and one `console.error`) → plural form (§5) → tokens (§3.3) → `markup.parse()` → runs and marks → `layout.paginate()` → boxes of ≤ 2 lines → `Typer`.

```ts
interface Run { t: string; c: 'w' | 'k' | 'x' | 'q'; glyph?: string; shake?: true; rate?: number }   // white, keyword, warning, aside
interface Mark { at: number; kind: 'pause' | 'expr' | 'anim' | 'sfx'; v: string | number }        // at: grapheme index in the box
interface Box { lines: { runs: Run[]; x: number[] }[]; n: number; marks: Mark[] }                  // x: each run's left edge, measured once
interface Typer { box: Box; shown: number; done: boolean; update(dt: number, fast: boolean): void; complete(): void }
```

### 3.2 Tags

| Tag | Effect |
|---|---|
| `<k>…</k>` | keyword in `val`: places, key items, the Ring Words |
| `<x>…</x>` | warning in `foe` |
| `<q>…</q>` | an aside or a remembered line: white at 70 % |
| `<p=0.4>` | pause, 0.05-2.0 s |
| `<s=0.5>…</s>` | typing speed × 0.25-2 for the span |
| `<shake>…</shake>` | per-glyph jitter of 1.5u at 18 Hz; off under `ZA.calm` |
| `<g=talk>` | the active device's glyph for an action in `ZA_CTL` (`talk`, `ok`, `back`, `dodge`, `lock`, `move1`, ...): one grapheme, `iconW(name, 28u)` wide |
| `<e=sharp>` | the speaker's `AvatarFace` cell when typing reaches it |
| `<a=yes>` | a one-shot clip on the speaker when reached |
| `<sfx=gen:statUp>` | a sound when reached, at most one per box (§6.2 `sfx` ids) |

A colour tag may wrap `<s>` or `<shake>`; nothing else nests. An unknown tag fails the check and prints as text at runtime.

### 3.3 Tokens

| Token | Value |
|---|---|
| `{name}` | `save.name`: 1-12 characters of `[\w .'-]`, as `profileName()` allows (Profile's rule, trainer name only) |
| `{partner}` | the lead's nickname (11 §6's `nick()` rule, §2.4), else its species name (`zaName`) |
| `{left}`, `{days}` | 04's: keepers' marks to go; days unanswered |
| `{mon:onix}`, `{item:potion}`, `{place:R02}` | display names: the language's `names.json`, then `DEX`, `ADVP.info()`, `region.json`. After the colon comes an id, or a key that holds one (14 §5.1: `{mon:arg.sp}` names the species in `arg.sp`) |
| `{n}` or any `{var}`; `{n:<key>}` | a value from `say`'s `v`, or a number held in a key (`{n:<key>}`, 14 §5.1); numbers through `Intl.NumberFormat(lang)`; a value `"@key"` inserts that string (S06's `{line}`) |

### 3.4 Timing

| Text speed | Characters/s | After `. ! ?` | After `, ; :` |
|---|---|---|---|
| Slow | 30 | 0.26 s | 0.10 s |
| Normal (default) | 50 | 0.20 s | 0.08 s |
| Fast | 90 | 0.10 s | 0.04 s |
| Instant | the whole box at once | | |

- An ellipsis types each dot at a sixth of the speed.
- Fast-forward (held) types ×4 and drops punctuation pauses; `<p>` pauses still play at a quarter.
- A press while typing completes the box; the next press advances (C4).
- **Auto-advance** (a setting) moves on max(1.2 s, 0.9 s + 0.035 s × characters) after a box completes. It never answers a choice, and a press still advances at once.
- The typer runs on the frame `dt` that core.js `frame()` passes, not wall time, so the pause overlay and a hidden tab stop it.

### 3.5 Layout

- Lines are 976u wide (872u beside a head-cam). They break at spaces, by `Intl.Segmenter(lang, { granularity: 'word' })` in languages without them, and by grapheme inside a word wider than a line. `\n` forces a line, `\f` a box.
- Text past 2 lines continues in a new box, which ends at a sentence end in its second line when there is one.
- Run positions are measured once per box, cached by language, key, values, size, device and u. A resize, the text-size setting or a device switch (`<g>` widths) re-lays out and keeps the revealed count. Drawing is one `fillText` per visible run prefix; `<shake>` spans keep per-grapheme positions.

### 3.6 Settings and the log

- STORE `adv.text` = `{ speed: 'slow' | 'normal' | 'fast' | 'instant'; auto: boolean; blips: boolean; large: boolean; lang: string }`, default normal, off, on, off, and `navigator.language` if shipped (else `en`).
- Four cycle rows join the adventure's Settings list (01 §7.2): Text speed, Auto-advance, Voice blips, Dialogue text.
- **Log** (Tab / Y): the session's last 80 boxes, newest at the bottom, in a `zaInfoCard` over 3D (x 232-1304, y 120-568, titled "Log" with `ph-clock-counter-clockwise`). Rows: the speaker in `ZA.fB(18)` at 65 %, the text in `ZA.fBR(22)`; skipped lines at 60 % with a SKIPPED chip. Stick or wheel scrolls; Back, Tab or Y closes. Not saved.

## 4. Voice blips

`src/adventure/audio/voice.ts` **new**. A blip is an `OscillatorNode` → a low-pass `BiquadFilterNode` at 3.2 kHz → a gain → K2's UI bus, all on `AUDIO.ac`. Once AU1's engine lands, blips get their own `voice` bus **new** beside its `ui` bus.

```ts
interface VoiceDef { wave: 'sine' | 'triangle' | 'square' | 'sawtooth'; base: number; spread: number; every: 1 | 2 | 3; len: number; vol: number }
// base: Hz. spread: ± semitones. every: one blip per n letters. len: ms. 04's CharacterDef.tick is shorthand for base.
```

- **When:** on revealing a letter or digit (never a space or punctuation), every `every`th one, at least 45 ms apart (≤ 22 a second). Fast-forward: every 4th, ≤ 10 a second. Instant: one per box.
- **Pitch:** base × 2^(o/12), with o = ((codePoint × 2654435761) >>> 0) % (2 × spread + 1) − spread. The same line sounds the same every time. A box ending in `?` raises its last 6 blips by 3 semitones; `<shake>` doubles the spread.
- **Envelope:** attack 3 ms, exponential decay to 0.001 at `len`. Gain 0.16 × `vol` × `AUDIO.vol.sfx`, or 0 with blips off. At most 2 live blips; a third steals the oldest with a 10 ms fade.
- **Mouth:** each blip opens the speaker's `AvatarFace` jaw to 14° for `len`, closing in 60 ms; 22° inside `<shake>`. This is a flap, not lip-sync (01 §6.5).
- **Pokémon:** `AUDIO.cry(id, 0.7, x)` once per run of boxes; `EyeController` opens the jaw from `Roar`, as it does today.
- **Fallback** (no context, `file://`): `zaSfx('move')` on every third blip.

`src/data/adventure/voices.json` **new** (vol 1.0, sawtooth 0.7):

| Voice | Wave | Base Hz | Spread | Every | Len ms |
|---|---|---|---|---|---|
| edda | triangle | 190 | 2 | 3 | 60 |
| tamsin | square | 330 | 2 | 2 | 45 |
| juno | square | 440 | 1 | 2 | 40 |
| wynn | triangle | 300 | 4 | 2 | 45 |
| silas | sine | 160 | 1 | 3 | 70 |
| odile | square | 390 | 0 | 2 | 35 |
| pask | sawtooth | 150 | 2 | 3 | 55 |
| aldous | triangle | 210 | 1 | 3 | 55 |
| hob | sawtooth | 130 | 3 | 3 | 60 |
| moray | sine | 175 | 2 | 3 | 65 |
| breck | square | 360 | 3 | 2 | 40 |
| kid / teen / adult / elder | square / triangle / triangle / sine | 520 / 400 / 280 / 200 | 4 / 3 / 2 / 2 | 2 / 2 / 2 / 3 | 35 / 40 / 45 / 60 |

## 5. String tables and localisation

- **Files.** `public/adventure/dialogue/<lang>/<script>.json` (04 §5), plus `common.json` (the Ring Words, shared replies), `ui.json` (prompts, settings, system lines) and `names.json` (people, places, display names). Script tables load with their zone (02 §9); the other three at adventure entry.
- **Values.** A string, or plural forms such as `{ "$n": "left", "one": "…", "other": "…" }`. Any CLDR category may appear; `Intl.PluralRules(lang).select(v[$n])` picks one. Translator notes go in `"_notes": { key: note }`, which the build strips.
- **Keys.** `[a-z0-9_.]`, shaped `<script>.<speaker initial><n>` (`s06.t1`); shared ones `rw.*` and `ui.*`.
  - A key's meaning never changes: a new meaning gets a new key. Rewording the English keeps the key.
  - `tools/adv-strings.mjs` **new** writes `dialogue/_hash.json`, an 8-hex hash of each English value. A translation made against an older hash is stale: still shown, and listed by the checker and the dev overlay.
- **Language** is chosen on the title screen, never mid-script.
- **Fonts.** Barlow (K1.2) is Latin only; the stopgap `ZA Body` (M PLUS Rounded) also covers Japanese. A language's `ui.json` may add `"$font"`, appended to the `ZA.fBR` stack. Right-to-left scripts are out of scope.
- **Length.** Boxes re-paginate (§3.5), so a 35 % longer translation adds boxes instead of overflowing. Text that cannot paginate (options ≤ 28 characters, pennants ≤ 16) is checked per language, with `zaFit()` as the last resort.
- **The slice ships English only.** Tables, plural forms and checks exist from the first commit, so a language is data.

## 6. Cutscene sequencer

### 6.1 Execution model

- **VM:** 14's (§5; `src/adventure/script/vm.ts`): one foreground thread and ≤ 8 background ones, ≤ 64 ops per thread per tick, segments and commit points (14 §5.3); saves keep flags, never a program counter. A script file carries 14 §5.1's header and nothing else; §6.5 maps this section's former header fields onto it.
- **Detached ops.** A blocking op whose `OpSpec.blocks` is `'go'` takes a trailing `'go'` and does not wait. A `'#tag'` after the `'go'` names it for `['join', '#tag']`. A thread holds at most 16 detached handles: 14's `sync` waits on an actor's, `join` on a tag's or on all of them.
- **`cue`** is the timeline: `['cue', [[t, op], …], until?]` starts each op `t` seconds after the block starts, on scene time, which keeps running while a box inside the cue waits for input. `until` is `'all'` (default) or a number of seconds, after which unfinished entries carry on detached. Cues don't nest.
  - An entry is never a decision (`ask`, `choice`, `num`, `name`), a fight, a reward (`give`, `take`, `mon`, `money`, `teach`), `save`, `roam`, `until`, `overlay` or `call`, so a cue never spans a commit point (14 §5.3). Its flag writes belong to the segment the cue closes.
  - The VM waits on a `cue`, and on a `join`, through 14's `{ k: 'cond' }` waiter: no new waiter kind.
- **Presentation.** `mode` (14 §5.1) sets arbitration and skipping, not the look.
  - Every foreground script draws its boxes with this overlay, framed by §2.8's 2-shot until a `cam` op names a shot. The world runs 02's `ambient` tick until `cut` is raised.
  - `cut true` (alias `letterbox on`) raises §2.1's letterbox, hides the HUD and enters FSM mode `cutscene` (02 §4: the game clock stops); `cut false` or the end leaves it.
  - A script that stages (letterbox, fades, cues) is authored with `mode: 'cut'`, so it can be skipped (§8). A talk trigger may run one (14 §4.1's `mode`).
- **Cast.** `cast` actors (14 §5.1) leave their routines for the run and are fetched by 14 §4.3's prewarm. A member that its `npcs[].when` keeps absent spawns hidden until `place` or `show`. At the end presence follows `when` again: an NPC no longer present finishes its last move and despawns once out of view or 40 m away (`setFade`, 0.3 s).
- **End.** On 14's `{ t: 'script', ev: 'end' }` the camera returns to the explore rig (0.6 s), the letterbox drops if the script left it up and, unless the header says `music: 'keep'`, the zone theme crossfades back in 1.2 s (20 §2.3's script slot pops). A `cut` script's normal end adds 1 to the flag `played.<id>` (§10).

### 6.2 Ops

14 §5.2's `OP_SPECS` is the one op set: arguments, blocking (■), modes and skip rules. This section adds the rows below to it, as `OpSpec`s in 14's `src/adventure/script/ops.ts`. Every other op (`say`, `ask`, `move`, `face`, `place`, `anim`, `expr`, `emote`, `cam`, `fade`, `cut`, `music`, `sfx`, `call`, `rand`, `battle`, `wild` and the rest) is 14's, some with the merged options below. 14's skip words map onto `OpSpec.skip`: dropped = `'drop'`, end state = `'jump'`, stops = `'stop'`, runs = `'run'`.

**New ops**

| Op | Args | Blocks | Skip (§8) | Modes | What it does |
|---|---|---|---|---|---|
| `cue` | entries `[t, op][]`, until? (`'all'` or s) | ■ until `until` | `run`: entries in time order, each by its own rule | talk, cut | §6.1's timeline |
| `join` | `'#tag'` or `'all'` | ■ until those handles finish | `jump` | talk, cut, bg | waits on detached handles by tag, or on all of them; 14's `sync` waits by actor |
| `look` | actor; actor, point or `null` | no: the head eases over 0.3 s | `jump` | talk, cut, bg | `AvatarDrivers` head look-at (±70° yaw, ±30° pitch); `null` releases it |
| `num` | actor, key, result key, `{ min, max, def?, price? }` | ■ until a value is confirmed | `stop` | talk, cut | §2.4's quantity row; a cancel writes −1 |
| `name` | result key, max (≤ 12), def? | ■ until a value is confirmed | `stop` | talk, cut | §2.4's entry; writes 11 §6's `nick()` result |
| `toast` | key, `v`? | no | `drop` | talk, cut, bg | the coral message line (`zaToast`, 16 §2.6) |
| `amb` | bed or `''`, fade | no | `jump`: the last bed at full volume | talk, cut, bg | 20 §3's ambience |
| `sting` | id | no | `drop` | talk, cut | a jingle; ducks the music 8 dB for its length, restored over 0.6 s (20 §2.3's stinger lane) |
| `duck` | level, s | no | `drop` | talk, cut | takes the music to `level` over `s` (the pause uses 40 % over 200 ms, VISUAL-PLAN §1.8) |

**Aliases.** `load.ts` rewrites them, so `OP_SPECS` holds one row per op.

| Alias | Op |
|---|---|
| `letterbox on` / `off` | `cut true` / `false`. The bands are §2.1's (y 0-104 and 760-864), in over 0.4 s and out over 0.26 s (§2.6) |
| `pick key n` | `rand key n` (14's seeded `core/rng`) |

**Options merged into 14's ops**

| Op | Merged form |
|---|---|
| `say` | `{ v?, to?, off?, expr?, anim? }`: token values (§3.3), whom the speaker looks at (§6.4) and a forced head-cam (§2.2), beside 14's face cell and clip at the box start |
| `ask`, `choice` | An option may be `{ k, glyph?, tag? }` (05 §5's ground ask). Opts are `{ cancel?, skip?, shuffle?, def?, card? }` (§2.3) |
| `anim` | A trailing `'loop'` loops the clip and does not block; a one-shot blocks until its end |
| `face` | The target may also be a yaw in degrees (0 faces +z) |
| `fade` | `black` washes to `ZA.scrim(1)`, never `#000` (VISUAL-PLAN §1.2); a trailing `'shutter'` uses the kit's `zaShutter` (close 260 ms, open 400 ms), for arena loads (02 §6.3) and the cold open. 13's former `out` and `in` are gone: scripts write `black` and `clear` |
| `cam` | The shot may be an inline `ShotDef` (§6.3). `'game'` hands back to the explore or room rig (06 §6.4); 13's former `'release'` is gone. A trailing `'go'` lets a dolly run on under a `cue` (S06) |
| `bark` | With `secs` omitted, the bubble stays 2.4 s + 0.04 s per character (§2.7) |
| `call` | May name a `subs` block of the same file (§6.5) |

- **In a skip**, a dropped `say` still enters the log, marked SKIPPED (§8); `music` and `amb` leave their last track playing at full volume; `sting`, `sfx` and `duck` drop.
- `sfx` ids reuse what exists: `gen:<name>` (`MOVE_SFX.generic`), `move:<id>`, `cry:<species>`; 20 §7 lists the rest.
- `played.<script>`, readable in any expression, counts a `cut` script's finished runs (§6.1).

### 6.3 Shots and the camera

```ts
type V3 = [number, number, number];
type Aim = V3 | string;                     // a point, or an actor ref: its CamTgtHead (people) or centre (Pokémon)
type ShotDef = { rel?: string; fov?: number } & (   // rel: an Anchor id (03 §7); points are then anchor-local, x east, z south, y up from its floor
  | { k: 'fix'; pos: V3; look: Aim }
  | { k: 'dolly'; from: V3; to: V3; look: Aim; dur: number; ease?: 'io' | 'in' | 'out' | 'lin' }
  | { k: 'orbit'; at: Aim; r: number; h: number; yaw: [number, number]; dur: number }
  | { k: 'over'; from: string; to: string; side?: 1 | -1 }    // over the shoulder, §2.8's numbers
  | { k: 'two'; a: string; b: string; side?: 1 | -1 }         // side on, both full bodies
  | { k: 'follow'; who: string; off: V3; look?: Aim });
```

- **Where they live:** `ZoneDef.shots: Record<string, ShotDef>`, widening 04 §6's `{ pos, look, fov }` (07 §2.3's `ZoneDefV1` takes this form). A script names its zone's shots (`ring.wide`), another zone's (`r02.ring.wide`), or writes a `ShotDef` inline.
- **The rig:** `CutCam` (`src/adventure/camera/cut.ts` **new**) evaluates the shot each frame into `pos`, `look`, `fov` and a weight `w`: `MegaCine`'s contract. 02's `CameraBlend` eases from the outgoing pose, cubic in-out, with the FOV on the same curve. Default FOVs: 45° for scene shots, 40° for `over` and `two`; the explore rig keeps 55°.
- **Safety, every frame:** the lens stays ≥ 0.35 m above the grid's ground (as `keepClear()` does in `camera.ts`) and out of wall and roof cells. Otherwise it rises up to 3 m, and failing that holds its last good pose.
- **Occlusion:** props between the lens and `look` dissolve through `LENS` (`src/world/lens.ts`), as in fights and on the explore rig (06 C8, §6.2). Outside fights only 06's director writes the uniforms, inside `draw` (02 §3, chain guarantee 3). While `CutCam` is its active rig, it writes them from `CutCam`'s pose each frame: `on` 1, `cam` = the lens, `focus` = the shot's `look` point, and `rFocus`, `grass` and `foot` as 06 §6.2 does, measured to `look`. The zone props carry 06 §6.2's masks, given by `lensMask()` through kit.ts's `maskProp()` **new** (06 §9). Cast members never fade; other people use `lensFade()` **new** (`TrainerView.visibility()`'s test, exported: 06 §6.2, 09 §10.2).
- **Reduced motion** (`ZA.calm`): blends become cuts, and dollies and orbits hold their end pose (04 §8).

### 6.4 Actors

- **Refs** are 14 §5.2's actors: `player`, `follower` (the lead), `npc:<id>` (a 04 `CharacterDef` id, or a zone NPC's `<zone>.<name>`, 12 §1.1), `mon:<npc>` (an NPC's partner, 04 `CharacterDef.partner`), `wild:<tag>` (a `summon`ed body: a boss, a scripted wild Pokémon), `self` and `sys`. `show` and `hide` also take `props:<group>`.
- **Spots** are 14's `spot` args: keys of `ZoneDef.spawns`, which 07 §2.3 made the one record for script positions (this section's former `marks` live there now). A value is `[x, z, yaw?]` zone-local or `[anchor, dx, dz, yaw?]`, so staging moves with its anchor. Authored yaw is in degrees with 0 facing +z, as `TPSCamera.yaw`; the bake stores radians (07 §2.1).
- **Moving** is 14's `move` (A* on the 0.5 m lattice at 1.6 or 4.5 m/s, arrival within 0.3 m, its timeout and its fallback). This section adds only the last turn, to the spot's yaw at 540°/s.
- **Clips:**
  - People: the trainer set (`idle`, `idle_fold`, `throw`, `command`, `flinch`, `cheer`, `yes`, `sad`) and the adventure extras (`walk`, `run`, `talk`, `interact`, `hop-aside`; 01 assumption 1).
  - Pokémon: `models.ts`'s names (`Idle`, `Walk_Loop`, `Run_Loop`, `Roar`, `Happy`, `Hurt`, `Sleep`, `Attack_Physical`, `Attack_Special`).
  - A missing clip falls back (`Happy` → `Roar`, `talk` → rest). The checker validates every name against the actor's rig.
- **Speaking:** while a box types, the speaker loops `talk` on the upper body when the rig has it. Its head looks at `to` (default the player) through `AvatarDrivers` (±70° yaw, ±30° pitch). Cast members within 6 m look at the speaker after 0.2 s.
- **Props:** a `ZoneDef.flagProps` entry (04 §6; 07 §2.3 keeps only these in `flagProps`) may carry `on: { actor, loc }` to show at a locator (`loc_ob_obj`) instead of a spot.

### 6.5 Types

14 owns the script header, `OpSpec`, `Program`, `Thread` and `Waiter` (14 §2's `src/adventure/script/types.ts`, 14 §5.1-5.3). This section defines no `ScriptDef` and no `Waiter`. A script file is 14 §5.1's header plus two fields this section needs, asked of 14 in §10: `subs` (local blocks for `call`, each compiled to its own `Program`, so `call`'s depth limit of 4 holds) and `music: 'keep'` (§6.1's end; 20 §2.3 reads it).

| 13's former `ScriptDef` field | 14 §5.1's header |
|---|---|
| `pres: 'talk'` / `'scene'` | `mode: 'talk'` / `'cut'` |
| `skip: true` / `false` | `skip: 'toInput'` / `'none'` (`'none'` only under §7 rule 4) |
| `lock: false` (not foreground) | `mode: 'bg'` |
| `cast` | `cast`, as bare ids (`tamsin`, `r02.staker_a`) |
| `music`, `subs` | the same names, added to the header |
| `v` | dropped: 14's header carries no format version |
| (none) | `zone`: spawns and shots resolve there first |

What 14's `ScriptHost` (`host.ts`) calls on this section's side. Every call returns 14's `UiHandle` or `ActionHandle`, which the VM wraps as its own waiters; §10 lists what this section needs those handles to carry.

```ts
// src/adventure/ui/dialogue.ts and src/adventure/camera/cut.ts (new). The VM sees only these interfaces, so node runs it against 14 §9's stub host.
interface SayOpts { v?: Record<string, string | number>; to?: string; off?: boolean; expr?: string; anim?: string }   // §6.2's merged say
type Option = string | { k: string; glyph?: string; tag?: string };
interface AskOpts { cancel?: number; skip?: number; shuffle?: boolean; def?: number; card?: { mon: string; lv: number } }
interface DialogueApi {
  say(who: string, key: string, o?: SayOpts): UiHandle;                         // key: 14's `text` arg
  ask(who: string, key: string, opts: Option[], o?: AskOpts): UiHandle;         // value: the data index
  num(who: string, key: string, o: { min: number; max: number; def?: number; price?: number }): UiHandle;   // value; −1 on cancel
  name(max: number, def?: string): UiHandle;                                   // value: nick()'s result
  emote(who: string, kind: '!' | '?' | 'heart' | '...'): UiHandle;             // done after 0.9 s
  bark(who: string, key: string, secs?: number): void;
  toast(key: string, v?: Record<string, string | number>): void;
}
interface CutCamApi {
  play(s: ShotDef, blend: number): ActionHandle;
  release(blend: number): ActionHandle;                                        // serves ['cam', 'game', t]
  readonly w: number; readonly pos: Vector3; readonly look: Vector3; readonly fov: number;
}
```

## 7. Authoring format and checks

- **Files.** Scripts are `public/adventure/scripts/<group>/<id>.jsonc` (14 §5.1), in groups such as `story/`, `npc/<zone>/`, `sign/<zone>/`, `gym/` and 14's `global/`. String tables are §5's plain `.json`. One extension each, in dev and in the build.
  - Script files are JSONC (14 E1): `//` comments, trailing commas. `script/load.ts` reads them with a 30-line `parseJsonc()`, whose `{ lines: true }` line map feeds 25's error records; 25's `advJsonc()` minifies them in the build and keeps their names.
  - Script ids are `[a-z0-9_.]+` and unique (14 §5.5's `svc.heal`, `lib.trainer`); `subs` names are local to their file.
- **Drafting.** In dev, `say`, `ask` and `bark` may take `"=Text"` instead of a key. `tools/adv-strings.mjs --extract <id>` moves each literal into `en/<id>.json` under the next free `<id>.<initial><n>` and writes the key back. The release check refuses literals.
- **Hot reload** (02 §13 `adv:data`): a changed table re-lays out the open box in place; a changed script is recompiled and restarts from its entry (14 §9).
- **Dev console** (02 §13): 14 §8's `script <id> [label]` runs a script, from a label if given; `say(key, who?)` previews a string; `cuts()` lists scripts with their idle and box estimates; `?lang=xx` forces a language; `?textcheck` outlines the box and the worst-case `{name}`.

`tools/adv-check.mjs` dialogue pass. It runs inside 14 §9's script pass, on the same VM and `tools/lib/adv-sim-host.mjs`, alongside 04 §7:
1. **Shape.** 14's S1 checks every op against `OP_SPECS`, §6.2's rows and aliases included. This pass adds: keys exist in `en`; tokens and tags are known; spawns, shots, actors and clips exist in their zone and rig; no `cue` nests or holds an op §6.1 refuses; `call` depth ≤ 4.
2. **Fit.** Every box fits 2 lines at 1280 × 720 in the widest face (the stopgap), with `{name}` as `WWWWWWWWWWWW` and other tokens at their longest. Every option fits 360u; every pennant is ≤ 16 characters.
3. **Budgets** (04): 96 characters a box, 4 boxes a run, 14 a beat. An `ask` answer ends a speaker's run.
4. **Idle.** No stretch without input lasts over 20 s (01 P5; 14's S7), counting moves at 1.6 / 4.5 m/s, `cue` lengths, `wait`s, letterbox and fade times, and blends. `skip: 'none'` (14 §5.1: scenes under 20 s) also needs every such stretch ≤ 8 s.
5. **Paths.** 14's sim host runs the script in skip mode once per path: every `ask` option, `num` at min and max, every `battle` won and lost, every `rand` value. No path faults or fails to reach the end. Rewards follow 14's S5: each `give`, `mon` and `money` shares a segment with the write that guards it (04 §7 rule 5).
6. **Staging.** A `place` of an actor in view, outside a fade or a same-tick cut, is a warning.
7. **Languages.** Every table holds the `en` keys; a missing key is a warning, a stale one is listed.

## 8. Skipping

- **How.** Hold Start (Esc or P) for 1.0 s. The Skip prompt's underline fills in `cue` while it is held, and a release cancels. A tap under 0.25 s opens the pause menu instead, which then lists an armed **Skip scene** row.
- **When.** The prompt shows in a `cut` script whose header says `skip: 'toInput'` (14 §5.1, §5.4), on a first viewing too (P5). A `talk` script only fast-forwards (§2.5); a script that stages is authored as `cut` (§6.1).
- **What happens.** This is the look of 14 §5.4's skip; the rules are 14's.
  1. A 0.25 s fade out to the scrim.
  2. The VM runs 14 §5.2's skip rules, with §6.2's additions, up to the next stop: an `ask` or `choice` without `skip`, `num`, `name`, `overlay` (shops included), a blocking `tip`, `until`, `roam`, `battle`, `wild`, or the end. Every op applies its skip effect in order, so state always changes: `set`, `add`, `give`, `mon`, `money`, `save`, `place`, flag props, the final music and ambience.
  3. The camera cuts to the shot live at the stop point, or to the explore rig at the end.
  4. A 0.4 s fade in. Receipts gathered on the way show as one box (14 §5.4).
- **Guards.** Skip mode runs at most 4,096 ops per frame; a backward `goto` loop over 1,000 passes is a fault (02 §13, 14 §5.3). A skip never ends a fight or answers a decision.
- **Log.** Skipped boxes go to the log, marked SKIPPED.
- **Replays.** The flag `played.<id>` (§6.1) lets a script shorten a scene the player has already finished. A boss beat re-armed after a loss plays its 1-box intro through 14's `run.tries` instead (04 §8, 14 §5.3).

## 9. Sample: S06, the Old Ring

Beat S06 (04 §4.2) fires within 22 m of anchor `oldring` (03 SP1) when `has.partner && !b1.seen`. That is 14 §4.4's fix of 04's `rv.n==0`, which would strand the sighting after a reload between the fight and the end. The beat holds the Ring Words rite, the first rival fight (`juno_1`, `mayLose`) and the faction sighting. It replaces 04 §4.3's partial version and keeps its flags. Every file below is in 14's form, so it loads beside 14 §10's scripts.

**Trigger**, as `story.ts` makes it from 04's `BeatDef` (14 §4.1, §4.4):

```jsonc
{ "id": "beat.s06", "zone": "r02", "on": "enter", "area": { "anchor": "oldring", "r": 22 }, "when": "has.partner && !b1.seen", "script": "s06", "prio": 7, "queue": true }
```

**Staging**: r02's `spawns`, `shots` and `flagProps`, in the shape the bake writes into `public/adventure/zones/r02/zone.json` (07 §2.3). They are authored as `spawn` and `shot` markers, in anchor-local metres, in `content/adventure/zones/r02.zone.json`. Spawn yaws are listed in degrees, as authored; the bake stores radians (07 §2.1). `r02.barrow` is a zone-local spawn at the D01 door, cell (28, 31).

```jsonc
"spawns": {
  "ring.c": ["oldring", 0, -3.6, 180],      "ring.e": ["oldring", 11, 0, 270],     "ring.e2": ["oldring", 12.6, 1.2, 270],
  "ring.w": ["oldring", -11, 0, 90],        "ring.n": ["oldring", 0, -7.5, 0],     "ring.n2": ["oldring", -3.5, -7, 30],
  "ring.n1": ["oldring", -2, -9.5, 0],      "ring.n3": ["oldring", 2.5, -10, 0],   "ring.m": ["oldring", -15, 11, 60],
  "ring.wynn": ["oldring", 15.5, 12.5, 300], "ring.nOut": ["oldring", 0, -17, 0],
  "ring.nOutL": ["oldring", -2.2, -18.5, 0], "ring.nOutR": ["oldring", 2.2, -18.8, 0]
},
"shots": {
  "ring.wide":  { "k": "dolly", "rel": "oldring", "from": [24, 9, 22], "to": [18, 7, 17], "look": [0, 1.2, 0], "dur": 6, "fov": 45 },
  "ring.rite":  { "k": "over", "from": "player", "to": "npc:tamsin", "side": -1 },
  "ring.juno":  { "k": "over", "from": "player", "to": "npc:juno", "side": 1 },
  "ring.north": { "k": "fix", "rel": "oldring", "pos": [5.5, 3.2, 2.5], "look": [0, 1.4, -12], "fov": 42 },
  "ring.stake": { "k": "fix", "rel": "oldring", "pos": [3.4, 1.7, -0.4], "look": [0, 0.8, -3.6], "fov": 36 },
  "ring.exit":  { "k": "fix", "rel": "oldring", "pos": [-5, 2.8, -6], "look": [5, 1.2, 16], "fov": 50 }
},
// 04's 'edge' and 'centre' stakes stay; 'carried' puts the stake in Breck's hand
"flagProps": [{ "when": "stake.oldring=='carried'", "list": ["claimStake"], "on": { "actor": "npc:breck", "loc": "loc_ob_obj" } }]   // 07 §2.3's entry shape (§6.4)
```

**Script**, `public/adventure/scripts/story/s06.jsonc`:

```jsonc
{ "id": "s06", "mode": "cut", "zone": "r02", "skip": "toInput",   // 14 §5.1's header; spawns and shots resolve in r02 first
  "cast": ["tamsin", "juno", "aldous", "wynn", "breck", "r02.staker_a", "r02.staker_b"],   // bare ids, as 14's cast
  "subs": {
    "stage": [   // after the fight, or after a reload: everyone but the Stakehold, under a fade
      ["place", "player", "ring.e"], ["place", "follower", "ring.e2"], ["place", "npc:tamsin", "ring.n"],
      ["place", "npc:juno", "ring.w"], ["place", "npc:aldous", "ring.m"], ["place", "npc:wynn", "ring.wynn"],
      ["set", "tmp.staged", true] ]
  },
  "ops": [
    ["set", "tmp.staged", false], ["cut", true],         // tmp.* is memory, so it is written before it is read (14 S3); letterbox up on every path
    ["if", "rv.n>=1", "sighting"],                       // fought already (a reload): straight to the sighting
    // ---- the rite, about 40 s
    ["fade", "black", 0.3],
    ["place", "player", "ring.e"], ["place", "follower", "ring.e2"],
    ["place", "npc:tamsin", "ring.n"], ["place", "npc:juno", "ring.w"], ["place", "npc:aldous", "ring.m"],
    ["music", "ring-words", 1.2], ["cam", "ring.wide", 0, "go"], ["fade", "clear", 0.5],   // 'go': the 6 s dolly runs on under the cue
    ["cue", [
      [0.0, ["anim", "npc:aldous", "idle_fold", "loop"]],
      [0.6, ["look", "npc:juno", "player"]],
      [2.4, ["cam", "ring.rite", 1.4]],
      [2.8, ["look", "player", "npc:tamsin"]] ]],
    ["say", "npc:tamsin", "s06.t1"],
    ["say", "npc:tamsin", "s06.t2"],
    ["ask", "npc:tamsin", "rw.1a", ["rw.1b", "s06.x1", "s06.y1"], "tmp.a", { "skip": 0, "shuffle": true }],
    ["if", "tmp.a!=0", "fix1"], ["anim", "npc:tamsin", "yes", "go"], ["goto", "q2"],
    ["label", "fix1"], ["say", "npc:tamsin", "s06.fix", { "v": { "line": "@rw.1" } }],
    ["label", "q2"],
    ["ask", "npc:tamsin", "rw.2a", ["rw.2b", "s06.x2", "s06.y2"], "tmp.a", { "skip": 0, "shuffle": true }],
    ["if", "tmp.a!=0", "fix2"], ["anim", "npc:tamsin", "yes", "go"], ["goto", "q3"],
    ["label", "fix2"], ["say", "npc:tamsin", "s06.fix", { "v": { "line": "@rw.2" } }],
    ["label", "q3"],
    ["ask", "npc:tamsin", "rw.3a", ["rw.3b", "s06.x3", "s06.y3"], "tmp.a", { "skip": 0, "shuffle": true }],
    ["if", "tmp.a!=0", "fix3"], ["anim", "npc:tamsin", "yes", "go"], ["goto", "ring"],
    ["label", "fix3"], ["say", "npc:tamsin", "s06.fix", { "v": { "line": "@rw.3" } }],
    ["label", "ring"],
    ["say", "npc:tamsin", "s06.t3"], ["anim", "npc:tamsin", "command", "go"],
    // ---- the fight: the box snaps to SP1, battleIn drops the letterbox, the script waits for the outcome
    ["battle", "juno_1", "mayLose"],
    ["cut", true], ["fade", "black", 0.3], ["call", "stage"],
    ["music", "ring-words", 1.2], ["cam", "ring.juno", 0], ["fade", "clear", 0.4],
    ["if", "last.battle=='lose'", "lost"],
    ["set", "rv.1", "won"], ["add", "rv.wins", 1], ["anim", "npc:juno", "sad", "go"], ["say", "npc:juno", "s06.jw"], ["goto", "purse"],
    ["label", "lost"], ["set", "rv.1", "lost"], ["anim", "npc:juno", "yes", "go"], ["say", "npc:juno", "s06.jl"],
    ["label", "purse"], ["cam", "ring.rite", 0.8],
    ["say", "npc:tamsin", "s06.purse"], ["give", "potion", 2], ["set", "rv.n", 1], ["save"],
    // ---- the sighting, about 35 s
    ["label", "sighting"],
    ["if", "tmp.staged", "sight"],
    ["fade", "black", 0.3], ["call", "stage"], ["fade", "clear", 0.4],
    ["label", "sight"],
    ["music", "", 0.4],
    // placed in the same tick as the cut below, so nobody pops in on screen
    ["place", "npc:breck", "ring.nOut"], ["place", "npc:r02.staker_a", "ring.nOutL"], ["place", "npc:r02.staker_b", "ring.nOutR"],
    ["set", "stake.oldring", "carried"],
    ["cue", [
      [0.0, ["sting", "stakehold"]],
      [0.0, ["cam", "ring.north", 0]],
      [0.3, ["move", "npc:breck", "ring.c", "walk"]],              // 13.4 m: arrives at 8.7 s
      [0.6, ["look", "npc:tamsin", "npc:breck"]],
      [0.7, ["move", "npc:r02.staker_a", "ring.n1", "walk"]],
      [0.8, ["look", "player", "npc:breck"]],
      [0.9, ["move", "npc:r02.staker_b", "ring.n3", "walk"]],
      [1.0, ["look", "npc:juno", "npc:breck"]],
      [1.4, ["move", "npc:tamsin", "ring.n2", "walk"]],             // out of Breck's way by 3.6 s
      [6.8, ["cam", "ring.stake", 1.0]] ]],
    ["cue", [
      [0.0, ["anim", "npc:breck", "interact"]],
      [0.7, ["set", "stake.oldring", "centre"]],
      [0.7, ["sfx", "gen:hitWeak"]] ]],
    ["say", "npc:breck", "s06.b1", { "to": "npc:tamsin" }],
    ["expr", "npc:tamsin", "sharp"], ["cam", "ring.north", 0.6],
    ["say", "npc:tamsin", "s06.t9", { "to": "npc:breck" }],
    ["say", "npc:breck", "s06.b2", { "to": "npc:tamsin" }],
    ["cue", [
      [0.0, ["cam", "ring.exit", 1.2]],
      [0.2, ["move", "npc:breck", "r02.barrow", "walk"]],
      [0.5, ["move", "npc:r02.staker_a", "r02.barrow", "walk"]],
      [0.7, ["move", "npc:r02.staker_b", "r02.barrow", "walk"]],
      [1.4, ["emote", "npc:wynn", "!"]],
      [2.4, ["move", "npc:wynn", "r02.barrow", "run"]],
      [2.6, ["look", "player", "npc:wynn"]] ], 3.6],               // the walkers carry on and despawn out of view (§6.1)
    ["cam", "ring.rite", 0.8], ["expr", "npc:tamsin", "open"], ["look", "player", "npc:tamsin"],
    ["say", "npc:tamsin", "s06.t10"],
    ["say", "npc:tamsin", "s06.t11"],
    ["set", "b1.seen", true], ["set", "my.half", true], ["set", "d01.open", true], ["cut", false], ["save"]   // end is implicit (14 §5.2)
  ] }
```

**Strings**, `public/adventure/dialogue/en/s06.json` (a plain `.json` table, §5), and the lines it uses from `common.json`:

```jsonc
{
  "s06.t1": "Ring Log, entry two: First Ring at the Old Ring. Walkers, to your aisles.",
  "s06.t2": "I call each line of the Ring Words. You answer it, out loud.",
  "s06.fix": "Close. <k>{line}</k>",
  "s06.x1": "and the bravest walks out.",        "s06.y1": "and the crowd keeps score.",
  "s06.x2": "…beyond the second bell.",         "s06.y2": "…unless the keeper says so.",
  "s06.x3": "the walker keeps the purse.",      "s06.y3": "the walker stays out of it.",
  "s06.t3": "Then ring. Partners out, and mind the stones.",
  "s06.jw": "One to you. Write it down, Warden. I'll want it in your log.",
  "s06.jl": "One to me. Don't sulk, {name}. Somebody always loses a First Ring.",
  "s06.purse": "No purse at a First Ring. Take these instead, and see to {partner}.",
  "s06.b1": "Survey mark. Pending claim. Please don't trip on it.",
  "s06.t9": "This is a Warden ring. There is no ninth line.",
  "s06.b2": "There was. <k>'Who holds the fire ring holds all eight.'</k> Look it up, Warden.",
  "s06.t10": "That barrow's sealed by Warden order. If the seal's broken, I want to know.",
  "s06.t11": "Come out by the grotto end. I'll be waiting.",
  "_notes": { "s06.b2": "Breck quotes only the first half of Ring Words line 9 (common.json rw.9a), word for word.",
              "s06.fix": "{line} is a whole Ring Words line (rw.1 to rw.3)." }
}
// common.json (excerpt)
{ "rw.1": "Two walk in, and the ring keeps both.", "rw.1a": "Two walk in,", "rw.1b": "and the ring keeps both.",
  "rw.2": "No blow beyond the stones.", "rw.2a": "No blow…", "rw.2b": "…beyond the stones.",
  "rw.3": "The partner fights; the walker answers for it.", "rw.3a": "The partner fights;", "rw.3b": "the walker answers for it." }
```

**Against 04's budget** (S06: 13 boxes + 3 asks, the longest stretch without input 14 s):

| Part | Boxes | Longest stretch without input |
|---|---|---|
| Arrival: letterbox 0.4 s, fades 0.8 s, cue 3.8 s | none | 5.0 s, then `s06.t1` |
| Rite: t1, t2, 3 asks, 0-3 fixes, t3 | 3-6 + 3 asks | under 2 s between boxes |
| Fight: `juno_1` | none | 0.6 s (`battleIn`) |
| After: `battleOut` 0.6 s, letterbox 0.4 s, fades 0.7 s | 2 (`jw` or `jl`, purse) | 1.7 s |
| Sighting: walk cue 8.7 s, plant cue 1.2 s | 3 (b1, t9, b2) | 9.9 s, then `s06.b1`; 11.0 s after a reload (letterbox and staging fades first) |
| Exit: cue 3.6 s, blend 0.8 s | 2 (t10, t11) | 4.4 s |
| **Total** | **10-13 + 3 asks** | **9.9 s** (11.0 s after a reload) |

- Tamsin's longest run is 3 boxes (t1, t2, the first call), because each answer ends a run.
- With `{name}` and `{partner}` at 12 W's, the longest line (`s06.jl`) is 72 characters, inside 96.
- A skip takes every rite answer as index 0, the right line, so no fix box plays, and stops at `battle`. Holding Start again after the fight skips the rest to the end.
- 14's checker sees: rewards guarded in their segment (`give potion 2` with `set rv.n 1`, behind the `rv.n>=1` jump; S5); `tmp.staged` written before every read (S3); every spawn, shot and actor resolvable in r02 (S2).

## 10. Changes to existing code and to other sections

**Files that exist today**

| File | Change |
|---|---|
| `public/ui/za-theme.js` | In an adventure banner section (VISUAL-PLAN §3.4 rule 3): `Object.assign(ZA_DESC, …)` for Text speed, Auto-advance, Voice blips and Dialogue text; `ZI.preload` of `ph-exclamation-mark`, `ph-question`, `ph-dots-three`, `ph-signpost`, `ph-fast-forward`, `ph-clock-counter-clockwise`, `ph-fill-heart`. A K1 follow-up: a `zaPrompts` pair takes an optional 4th element `{ fill }` that draws its underline in `cue` at that fraction (the Skip hold) |
| `tools/src/icons-src/build-icons.mjs` | The six bold names above. `heart` is already on VISUAL-PLAN §1.9's fill list; all are in `@phosphor-icons/core` |
| `src/battle/portrait.ts` | `Portrait` takes a subject `{ root, head(): Vector3, height, type? }` instead of only a `Model`. `headOf()` stays the Pokémon path; avatars use `locator('CamTgtHead')`. One instance serves the HUD in fights and dialogue outside them |
| `src/game/globals.d.ts` | Declare `zaRow`, `zaSlabPath`, `zaCursor`, `zaPrompts`, `zaFit`, `zaFrame`, `zaEdges`, `zaSlotR`, `zaClampScreen`, `zaTypeBadge`, `icon`, `iconW`, `ZK`, `zaToast`, `KEYS`, `MOUSE`, and the guarded `zaLogPush` (on top of 02 §14 item 1) |
| `public/ui/core.js`, `ui.js`, `touch.js`, `render.js`, `public/sim/battle.js` | None |
| `src/battle/camera.ts`, `battle3d.ts` | None beyond 02 §14: `CutCam` drives the one shared camera through 02's `CameraBlend` |
| `src/world/lens.ts` | None. 06's director writes `LENS` for `CutCam` shots as it does for the explore rig (02 §3, chain guarantee 3); 06 §9's comment-only change covers both |

**New:** `src/adventure/ui/{dialogue,choice,numrow,bark,letterbox,log,skip}.ts` (`skip.ts`: §8's hold, fill and fades); `src/adventure/text/{strings,markup,layout,typer}.ts`; `src/adventure/audio/voice.ts`; `src/adventure/script/cue.ts` and §6.2's `OpSpec` rows in 14's `ops.ts` (no `types.ts` of this section's own); `src/adventure/camera/cut.ts`; `src/data/adventure/{voices,text-metrics}.json`; `public/adventure/dialogue/en/{common,ui,names}.json` and `dialogue/_hash.json`; `tools/adv-strings.mjs`; the dialogue pass in `tools/adv-check.mjs`.

**Other sections' designs**

| Design | Change |
|---|---|
| 14 §3.1, §3.2 | A family `played.<script>`: num, save scope, owner 13 §6.1, written only by the VM (+1 when a `cut` run ends normally), ≤ 2 KB. Its ids are a new `IdSet` member `'cuts'` (scripts with `mode: 'cut'`). A prefix of its own, clear of 17's `seen.heal.<map>`; it replaces the `seen` save record this section asked of 02 §11 |
| 14 §4.1 | The sample sign (`sign.ford`) says its line as `self`, not `sys`, so it gets §2.2's sign pennant |
| 14 §4.2 | Done in 14's revision of 2026-12-24: the `talk` and `use` rows select through 06 §5's `Interactable` rules (14 E10) and show `zaWorldPrompt`; their old 2.2 m / ±50° and 1.6 m / ±60° figures and the `zaPrompts` "Talk" are gone. Nothing more is asked |
| 14 §5.1 | The header gains `subs?: Record<string, Op[]>` (each block compiled to its own `Program`, so `call`'s depth of 4 holds) and `music?: 'keep'` (§6.1; 20 §2.3 reads it) |
| 14 §5.2 | `OP_SPECS` gains §6.2's rows (`cue`, `join`, `look`, `amb`, `sting`, `duck`, `num`, `name`, `toast`), its aliases (`letterbox` → `cut`, `pick` → `rand`) and its merged options (`say`, `ask`, `choice`, `anim`, `face`, `fade`, `cam`, `bark`, `call`). `cam` takes a trailing `'go'`, and any `'go'` a `'#tag'`. `cut`'s bands are §2.1's (y 0-104 and 760-864), in over 0.4 s and out over 0.26 s, not 10 % VH over 0.35 s; `fade black` is the scrim. `ScriptHost` gains `num`, `name`, `emote`, `bark`, `toast` and `look`, and the `amb`, `sting` and `duck` calls; its `ask` takes `Option[]` |
| 14 §5.3 | `UiHandle` carries `done`, `skip()` (to its end state) and `value` (the pick, the number or the name); `ActionHandle` carries `done` and `skip()`. A `Thread` holds ≤ 16 detached handles, by actor and by `'#tag'`, for `sync` and `join` |
| 14 §5.4 | A skip looks as §8 says: the Skip prompt's underline fills in `cue` while held (not a ring in `accent`); out over 0.25 s and in over 0.4 s (not 0.3 s). `num` and `name` also stop it |
| 14 §9 | The dialogue pass (§7) runs inside the script pass, on the same VM and sim host |
| 21 §2.2 `normalise()` | A `nickname` is repaired with 11 §6's `nick()`; `name` keeps Profile's rule (`profileName()`: `[\w .'-]`, ≤ 12). Both rules already drop control characters and the markup characters `< > { }` |
| 12 §1.2, §1.3, §2.2 | The talk prompt is 06 §5's `zaWorldPrompt` (13 §2.7 now points there); the 0.3 s talk turn and the pre-battle 2-shot are 13 §2.8's |
| 07 §2.3 `ZoneDefV1` | Nothing more: `spawns` already takes the anchor form (this section's former `marks`), `shots` is `Record<string, ShotDef>`, and `flagProps` entries carry `on: { actor, loc }` |
| 02 §4 | Dialogue: `View.dim` 0, not 0.5 (the speakers must read), and 30 fps only while the camera and actors are still. Cutscene: the game clock stops (02's table runs it), so a time block never relights a scene halfway; input adds Fast and Log |
| 02 §5.4 `WarmQueue` | A beat's `cast` is warmed when its trigger is within 40 m and its `when` holds |
| 04 §5 | `CharacterDef.voice: string \| VoiceDef` (`tick` stays as the base pitch); `Plate` gains `'sys' \| 'none'`; the Ring Words keys are `rw.1`-`rw.8`, `rw.9a`, `rw.9b`, plus the rite halves `rw.1a`-`rw.3b` |
| 04 §7, §8 | An `ask` answer ends a speaker's run; box fit uses `{name}` as 12 W's; a skip stops at an `ask` unless it names `skip` (S06's rite asks take 0) |
| 04 §4.3 | Replaced by §9 |
| 05 §5 | The ground ask is an `ask` with `{ k, glyph, tag }` options |

## 11. Budgets

| Item | Budget |
|---|---|
| Overlay | ≤ 0.35 ms CPU a frame, inside 02 §5.3's 1.5 ms overlay share; layout ≤ 0.3 ms once per box |
| Head-cam | one 288² pass at 30 Hz, ≤ 0.25 ms GPU |
| Talk mode | 30 fps while still; full rate during blends and moves |
| Camera and VM | `CutCam` ≤ 0.05 ms; the VM is 14's (≤ 64 ops per thread per tick, ≤ 0.25 ms a tick with its dispatcher) |
| Voice | ≤ 22 blips a second, 3 nodes each, ≤ 2 live |
| Data | slice ≈ 57 KB of scripts and English (04 §9); v1 ≈ 215 KB; about +120 KB per added language in v1 |
| Assets | 0 bytes: no fonts, no voice files; icons come from `@phosphor-icons/core` |

## 12. Edge cases

- **Resize or device switch mid-box:** the box re-lays out and keeps the revealed count. A switch to the pad swaps `<g>` glyphs within one frame (VISUAL-PLAN §2.7).
- **Pause or a hidden tab:** the typer, cue clocks, blends and blips stop (they run on `dt`); music keeps playing.
- **A speaker's model fails** (02 §10): the doll body, or none. The box still plays, without a head-cam.
- **Cast not loaded at the trigger:** the trigger waits up to 1.5 s while the player keeps walking, then starts under a 0.25 s fade in from the scrim.
- **Encounters** are refused during a foreground script unless it starts them (02 §6.2). Ambient barks are muted meanwhile, except the cast's.
- **Reload mid-scene:** the script restarts at its entry (14 §5.3); guards like S06's `rv.n` jump and its `!b1.seen` trigger (14 §4.4) prevent repeats.
- **A fault in a scene:** 14 §5.3 undoes the thread back to its last commit point (02 §13's `fault`) and re-arms the trigger; the letterbox and camera release in 0.3 s.
- **A fight from a scene:** `battleIn` lowers the letterbox and takes no skip; the script raises it again afterwards.
- **Long names, long translations:** boxes re-paginate; options and pennants are held to §7 rule 2.
- **Two things in reach:** 06 §5's score picks one (distance over reach, angle over the cone, `prio`, with −0.25 of hysteresis for the current pick), and only it shows a prompt.
- **Online (post-game):** dialogue and cutscenes are local. Other players see a `...` emote over a talking player.

## Assumptions

1. 14's VM (§5: header, `OP_SPECS`, `ScriptHost`, threads, segments, skip rules) is built as 14 designs it, with §10's additions; 06's `Interactable` selection, `zaWorldPrompt` and `LENS` set-up (06 §5, §6.2) are built as 06 designs them.
2. None of the 7 refs shows Z-A's dialogue box (§1), so the box is built from kit tokens only.
3. K1.1 (`zaPennant`, `zaInfoCard`, `zaShutter`), K2 (`zaSfx`, `ZA_CTL`) and H (`zaLogPush`) land before the adventure UI. Until then `src/adventure/ui/za.ts` draws guarded fallbacks with the same tokens.
4. The customiser delivers `AvatarFace` (cells and jaw), `AvatarDrivers` head look-at, the locators `CamTgtHead` and `loc_ob_obj`, and the `talk` and `interact` clips (01 assumption 1).
5. 03's SP1 has a pond at (0, 0), so 04's "centre stone" is taken to be the pond's north rim: spawn `ring.c` at (0, −3.6).
6. `r02.staker_a` and `r02.staker_b` are r02 `npcs` (12 §1.1's `<zone>.<name>` ids) on the Staker preset. `stakehold` is 04 §4.4's 6 s sting in the slice.
7. The deployed site is https, so Web Audio and `AUDIO.ac` are there; `file://` gets the fallback.
8. Widths are checked against the stopgap face (M PLUS Rounded), which is wider than Barlow, so the check still holds after K1.2.

## Open questions

1. Could you share one capture (or a description) of a real Z-A dialogue box? The refs have none, and this design picks a dark box, a pennant and a caret from the kit alone.
2. Should a cutscene be skippable on a first viewing (chosen, per P5), or only on replays?
3. Should voice blips be on by default, synthesized per character as here?
4. Should held Shift, RMB or B fast-forward, or should presses only complete boxes?
5. While you talk to an NPC, should the world clock and NPC routines freeze (02's `ambient`), or should the town keep moving?
6. Should head-cam portraits show only for off-camera speakers, as here?
7. Which languages, if any, before v1? Barlow is Latin only.
8. Do you want trainer lines in the battle log during fights, or no words in fights at all?
9. Should the rite's answers be shuffled, or always in the same order?
10. Should auto-advance stay off by default?
