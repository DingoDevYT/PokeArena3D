# Trainer customiser: the decision and the plan

This page covers how we get to "build your own trainer from ripped pieces": which game's skeleton we build on, what to
rip, what we can build today, how the arm clipping gets fixed, and in what order. Written 2026-12-24. It summarises four
research docs in this folder. Their numbers are quoted here, and the evidence is in them:

| Doc | What it answers |
|---|---|
| [rip-sources.md](rip-sources.md) | Which Pokemon games ship swappable trainer parts and real animations, and what The Models Resource (TMR) has |
| [local-assets.md](local-assets.md) | What the Let's Go and Masters rips already on disk can and can't do (skeletons, slots, skin, faces) |
| [architecture.md](architecture.md) | The full design: skeleton, part builder, runtime, save and online, the Z-A creator screen |
| [animation.md](animation.md) | Why the 17 trainers' arms clip, the measured fix for `tools/build-trainers.py`, better clip sources |

**[V]** = verified (measured on disk, read in source, or seen in a listing). **[U]** = unverified. "Checked today" =
re-checked on 2026-12-24 while writing this page.

---

## 1. The decision

1. **Build on the Let's Go Pikachu/Eevee player skeleton.** That's Chase (`tr0001_00_hero`) and Elaine
   (`tr0002_00_heroine`), called `gf-teen-1` in the design. It's on disk and it's the game's own customisation rig. Eight
   more Let's Go characters stand on exactly the same skeleton, and four more on a 6 % bigger copy of it. Their hair,
   faces, hats, shoes, bags and outfits drop on with no refitting.
2. **The 17 Masters trainers stay as presets**, in a Presets tab of the creator, and get the arm-clipping fix now
   (section 5). They can't become parts: each has its own skeleton, and each outfit is one mesh.
3. **Phase 0 needs no downloads.** It gives about 250 items from rips already on disk (section 4).
4. **Real animation comes from Let's Go itself.** The game has 98 clips for Chase's skeleton, so they play with no
   retargeting at all. They have to come from your own Let's Go dump, because TMR doesn't carry them. Until then the
   customiser can use the 8 current clips with the arm fix and twist-bone drivers. That's your call (section 8).
5. **From TMR: one test zip now, more later.** Sun/Moon's Elio is the only trainer on TMR with animations. Sword/Shield
   characters come later as donor parts (section 3).
6. **Sword/Shield and Z-A come later as second kits** with their own skeletons (Phase 4), not as the base.

---

## 2. Why Let's Go is the base

| Candidate | On disk now | Parts share one skeleton | Real animations | Arm twist bones | Fits our arenas | Role |
|---|---|---|---|---|---|---|
| **Let's Go** (Chase, Elaine) | Yes: 99 trainer rigs, 26 already GLB [V, checked today] | Yes: 97 of 99 rigs share the same 82 joint names; 11 rigs are exactly the player skeleton, 4 more are 6 % bigger [V] | 98 for Chase in the game, via your own dump [V, tool README] | Yes: `L/RArmEX`, `L/RForeArmEX`, weighted [V] | Exact: our arenas are Let's Go rips | **Base (kit 1)** |
| Sword/Shield player kit | No. Not on TMR; needs your own dump (and, for some tools, a DLL we can't ship) | Yes: skeleton-only `p1_base`/`p2_base` plus one file per item [V] | Readers exist; where the player's clips live is [U] | [U] | Same studio pipeline | Kit 2, Phase 4 |
| Legends: Z-A | No. TMR has 8 whole characters only [V] | Yes: a character-creator kit [V] | In the game [V]; extraction tools still immature [V] | [U] | Scarlet/Violet-style 3D (matches our UI, not our arenas) | Later |
| Pokemon Champions | No public rips anywhere [V] | Expected [U] | 16 pre-battle poses, 13 throwing styles, 8 victory poses [V] | [U] | Likely HOME/Scarlet-Violet style [U] | 1-hour test |
| Sun/Moon (Elio) | On TMR [V] | Male-only part packs | Yes: SMD clips in the TMR zip [V] | [U] | 3DS, low-res textures | Animation test only |
| Masters EX (our 17) | Yes | No: 17 different skeletons, bone axes flip 90 or 180 deg between rips, each outfit one mesh [V] | From the app's data on your own device [V, tool README] | No | Fine as whole characters | Presets only |

rip-sources.md ranked Sword/Shield first, because it has the biggest designed-to-mix wardrobe. That ranking assumed we
can get its player kit. We can't from TMR, and its roughly 170-bone rig isn't known to take Let's Go parts. If you can
dump Sword/Shield, it becomes kit 2.

Let's Go also wins on the details that matter for polish:

- Chase and Elaine have identical skeletons (82 joints, 0.000 units apart), so every part is unisex [V].
- The rig carries `CamTgtHead/Bust/Body/Foot` for turntable framing and `loc_ob_ball` in the right hand for the throw [V].
- Rest pose equals bind pose in all 26 converted GLBs, so parts re-bind with their own inverse binds [V].

---

## 3. Rip shopping list

### 3.1 From The Models Resource

The Models Resource sits behind a Cloudflare check that our browsers can't pass. These entries come from search-engine
listings read on 2026-12-23; a direct fetch today returned 403. Page paths are written as TMR titles them
(Console > Game > Section > Entry).

| # | Priority | Page | URL | What it gives us | Status |
|---|---|---|---|---|---|
| T1 | **Get now** (a test) | 3DS > Pokemon Sun / Moon > Playable Characters > **Elio (Default Clothing)** | `https://models.spriters-resource.com/3ds/pokemonsunmoon/asset/304955/` | The only trainer on TMR with real animations: SMD battle clips, cutscene clips and a Z-Move dance. **The test:** do Game Freak's 3DS joint names and rest axes match our Let's Go skeleton within 2 deg? If they do, its clips play with a per-joint rest fix-up, not a retarget. We wouldn't ship the model itself (3DS style). Send me the zip's file list first (look for `*.smd`). | Listing [V]; joint match [U] |
| T2 | Later (Phase 4) | Nintendo Switch > Pokemon Sword / Shield > Unique NPCs > **Leon**, **Nessa**, **Allister**, **Kabu**, **Chairman Rose** | `https://models.spriters-resource.com/nintendo_switch/pokemonswordshield/asset/315416/`, `.../315420/`, `.../315410/`, `.../315415/`, `.../315426/` | Signature hair, jackets and capes as donor parts | [V] |
| T3 | Later | ... > Trainer Classes > **Grass Gym Trainer (Male)**, **Dragon Gym Trainer (Male)**, **Fairy Gym Trainer (Female)** | `.../asset/318494/`, `.../asset/318492/`, old link `www.models-resource.com/nintendo_switch/pokemonswordshield/model/38483/` | Gym uniforms (the Sword/Shield player wears them in the game) | [V] |
| T4 | Later | ... > Trainer Classes > **Backpacker**, **Model**, **Musician**, **Swimmer (Male)**, **Worker (Male)**, **Man (Tall)** | `.../asset/320325/`, `/318500/`, `/318499/`, `/315479/`, `/318495/`, `/318501/` (listed in this order) | Casual-wear donors | Titles and ids [V]; which id is which title [U] |
| T5 | Later | ... > Unique NPCs > Hop, Marnie, Bede, Raihan, Piers, Bea and the rest (22 in the section) | not indexed | More hair and outerwear | Titles [V], URLs [U] |

Sword/Shield characters are whole models on a different, roughly 170-bone skeleton, with no animations in the zips [U].
Their hats and glasses go straight onto our body as rigid pieces. Their hair and clothes need the Blender refit built
in Phase 2. That's why T2-T5 are "later".

### 3.2 Not on TMR: from your own copies (the real unlock)

The biggest gap on disk is **animations, not models**. Every Let's Go trainer is already here, and no `.gfbanm` exists
anywhere under `../PokeSolo/assets/` [V].

| # | Priority | What | From | Tool | What it fixes | Status |
|---|---|---|---|---|---|---|
| O1 | **Must** | Let's Go motion files for `tr0001_00_hero` and `tr0002_00_heroine` | Your own Let's Go RomFS (the `bin/` folder) | PokeModelExporter `lgpe-person <bin-folder> tr0001_00_hero --all-clips --out ...` (same for the heroine; `lgpe-people` does all 106 people). No Oodle DLL needed | 98 Game Freak clips on our exact skeleton, plus face data (blinks, mouth). No retarget, so the arm clipping is gone at the source | Command and clip count [V, tool README]; not run here |
| O2 | Must, for the presets | Pokemon Masters EX app data | An Android device with the game installed | PokeModelExporter `masters-person <folder> <actor> --clips ... --set` | Each of the 17 presets on its own game motions, with real hair and sleeve motion | [V, tool README] |
| O3 | Test (1 hour) | Pokemon Champions app bundles, after the wardrobe has downloaded | Android | AssetRipper, or aelurum's AssetStudio fork | If the bundles open: a battle-trainer wardrobe with throw, pose and victory clips | Game facts [V]; extraction [U] |
| O4 | Later | Sword/Shield RomFS: `romfs/bin/archive/chara/data/pc/p1/mdl/` and `.../pc/p2/mdl/` (player kit), `.../chara/data/tr/anm/` (trainer clips) | Your own cartridge | Switch Toolbox, gfbanm importer, PokeModelExporter `swsh-person` (needs the Oodle DLL, which can't be redistributed) | Kit 2 | Model paths [V]; player clip folder [U] |

PokeModelExporter's README says to convert only copies you own and not to share the output. Shipping the result on a
public Pages site is the same grey area as the rips the repo already ships. The tool is young (2 stars), so every export
goes through `tools/avatar-check.mjs` before use.

### 3.3 Don't bother

- **LGPE Chase** (`.../pokemonletsgopikachueevee/asset/310141/`) **and Elaine** (`.../asset/310142/`): already on disk as
  `tr0001`/`tr0002`, with every outfit texture.
- **Sun/Moon "Trainer Customization" packs and the X/Y clothes**: 3DS chibi style, and the Sun/Moon packs are male-only.
- **More Masters EX trainers**: presets only, with no motions and outfits that can't be split.
- **Z-A, Scarlet/Violet, Legends: Arceus, BDSP, GO, UNITE pages**: whole characters or Pokemon only.

---

## 4. What we can build now from what's on disk

All of this is on disk today [V, checked today]. Phase 0 needs no download.

| What | Count | Where | State |
|---|---|---|---|
| The skeleton | 82 joints with twist bones; Chase and Elaine identical | `../PokeSolo/assets/converted/tr0001_00_hero.glb` | Ready |
| Donors on the exact skeleton | 11 rigs: Chase, Elaine, Trace, Misty, Agatha and Camper are converted; Picnicker `tr0035`, Psychic `tr0049` (2 versions) and the two juveniles `tr0083`/`tr0084` are not yet | `../PokeSolo/assets/LGPE-Trainers/chara/data/tr/` | 6 ready; 5 need PokeSolo's own converter (your OK, section 8) |
| Donors 6 % bigger | Red `tr0022` and Blue `tr0023` (converted), `tr0089`, `tr0090` (not yet) | same | Re-bind, then QA (section 7) |
| Chase and Elaine's wardrobe | 19 painted designs each for top, bottom, cap, shoes and bag, per body (about 190 items); 4 skin tones, 4 hair colours, 4 iris colours | their texture folders | 2.4 MB as WebP [V] |
| Phase 0 catalogue (target) | about 14 faces, 14 hair, 41 hats, 38 tops, 38 bottoms, 12 whole outfits, 48 shoes, 43 bags | all of the above | After the 5 conversions |
| Rigid head items from any Let's Go body | 19 hats and 11 glasses (Blaine, Lorelei, the researchers...), plus earrings | all 97 human rigs | Node-only fit (`rigidFit()`); most need converting first |
| Poke Balls for the throwing hand | Poke, Great, Ultra, Master, Premier, Cherish | `../PokeSolo/assets/LGPE-Misc/chara/data/ob/ob0201`-`ob0216` | Need converting |
| Animations | none | - | Stopgap clips, or your dump (O1) |

**What Phase 0 can and can't do:**

- **Works:**
  - Whole outfits from up to 12 characters (the 4 bigger ones after QA, section 7).
  - Chase and Elaine's own tops, bottoms, caps, shoes and bags, mixed freely (same meshes, 19 designs each).
  - Hair, hats, shoes and bags across donors.
  - Skin, hair and iris colour from the game's 4 options each.
  - Blinking eyes with coloured irises. The "blank eyes" on the player rigs come from the converter dropping the iris
    layer; the fix goes in `toonifyCharacter()` in `src/engine/toon.ts`.
- **Waits for Phase 1:** one character's top with another's bottom. No Let's Go body has full skin: each is cut to its
  own outfit, so Misty's top on Chase leaves his midriff open, and Chase's shoes on Camper leave 14.6 units of shin
  missing [V]. Free colour (dye) also waits for Phase 1.
- **Waits for Phase 2:** coats, capes and gloves from the adult bodies, which need the Blender refit.

**Faces and hair, settled today.** local-assets.md said each face sheet paints its own hair's fringe; architecture.md
said it paints a shadow in skin tone. I checked Chase's 4 face sheets against his 4 hair textures. The forehead paint is a
darker shade of each sheet's own skin, not the hair colour: on sheet 01 it's `#a65350`, while hair texture 01 is
cream-blond `#e5d4bc`. So hair colour is free. The shadow's *shape* still follows the donor's own fringe (Misty's sheet
too), so each hair-on-face pair needs a front-view check. Phase 0 gives every NPC face its own hair by default.

---

## 5. The arm clipping

### 5.1 What's wrong (measured)

A mesh-accurate checker (CPU skinning of every vertex, every clip at 30 fps, all 17 trainers x 8 clips) found:

- **131 of 136 trainer-clips** push an arm at least 1 cm into the trainer's own body, on **80 % of all frames**.
- `idle` clips on 98 % of its frames, with hands inside thighs, hips and skirts.
- `idle_fold` buries forearms in chests (Marshal 11.9 cm).
- The worst is Iris in `throw`, at 12.6-13.1 cm.

Depths are at build scale. In battle, trainers are drawn 1.4x bigger (`TRAINER_SCALE`).

| # | Cause | Evidence | What fixing only this buys (6-trainer test, mean per-frame worst depth) |
|---|---|---|---|
| 1 | **A retarget bug.** `build()` in `tools/build-trainers.py` copies every bone's absolute direction from the Quaternius mannequin, including bones whose direction is a rig convention. The mannequin's collarbone runs 38 deg backward; a Masters collarbone runs straight out | Every trainer's collarbones swing back 31-43 deg in every frame. Shoulders move 2.4-11.6 cm back and 0.7-4.1 cm in, so arms hang into backpacks (Red, Ash, Hau, Hilbert). Pelvis tilted 5-14.5 deg, heels flattened by up to 20.6 deg (Elesa) | 4.04 to 2.66 cm |
| 2 | **Proportions.** The mannequin's shoulders sit 10.5 % of its height off the midline, its hips at 0.86x that. Masters shoulders sit at 4.1-11 % (median 5.4 %), with hips, skirts and bags at 0.9-3.0x | Hands land in the thighs (16/17 trainers in `idle`), hips (16/17) and skirts (6/17). No single "arm spread" fits: the solver needed 0-35 deg per trainer per clip | 4.04 to 1.38 cm |
| 3 | **No twist bones** in Masters forearms | Elbow twist reaches 118 deg in `throw`. The elbow collapses to about half its thickness and sleeves fold through | Under 0.1 cm, but halves the elbow twist |

### 5.2 The patch

Three changes to `tools/build-trainers.py`. The full diff is in animation.md section 4. **Checked today:** it still
applies cleanly to the current file (`git apply --check`), and that file has no local edits.

- **(A) `DELTA`.** Hips, spine, neck, head, collarbones, feet and toes copy the clip's rotation *change* instead of its
  absolute direction. Every trainer keeps its own collarbone, spine and heel shape. This one is 3 lines.
- **(B) A collision pass** (`arm_setup()`, `fix_arms()`, `solve()`):
  - Each frame, it finds the smallest shoulder rotation, then elbow rotation, that clears 2 cm convex-hull slices of the
    trainer's own torso, hips, skirt, bags and thighs.
  - Hands at the hips are pushed straight out sideways.
  - Budgets are 35 deg at the shoulder and 30 deg at the elbow.
  - Fixes are Gaussian-smoothed in two rounds, and loops wrap around their seam.
  - Only the `L/RArm` and `L/RForeArm` keys change.
- **(C) `split_twist()`.** The forearm takes half of the hand's twist, measured about the real elbow-to-wrist line. The
  wrist takes the rest.
- **A/B flags:** `--delta 0`, `--collide 0`, `--twist off` (or `--twist 0.3`).

### 5.3 Before and after (all 17 trainers x 8 clips)

| Measure | Shipped | Patched |
|---|---|---|
| Clips under 1 cm | 5 / 136 | **100 / 136** |
| Frames over 1 cm | 80 % | **15 %** |
| Mean per-frame worst depth | 3.34 cm | **0.55 cm** |
| Mean per-clip max, forearm + hand | 4.38 cm | 0.74 cm |
| Mean per-clip max, upper arm | 2.52 cm | 0.78 cm |
| Worst single clip | 13.1 cm (Iris `throw`) | 12.5 cm (Iris `throw`: the arm passes through her hair) |
| Elbow twist, max (mean of clip maxima) | 118 deg (48) | 71 deg (24) |

Hau and Lyra come out at 0 cm in every clip. The per-trainer, per-clip table is animation.md section 3.1.

### 5.4 How to apply it to all 17

`tools/` and `public/trainers/` sit outside both lanes editing the code right now, so this can land before either lane
finishes.

1. **Save the sources first (needs your OK).** The 17 Masters source rips (`pm/<Name>/`) and both Quaternius clip
   libraries live in a temporary session folder. A reboot can wipe it, and the shipped GLBs are joined, so they can't
   be rebuilt from `public/trainers/`. Copy them somewhere durable outside the deployed tree, for example
   `../PokeSolo/assets/Masters/`. Checked today: all 17 job files and both libraries are still there.
2. Save the diff from animation.md section 4 as `trainers-armfix.patch`, then run `git apply trainers-armfix.patch`.
3. Add the checker `tools/arm-clip-check.mjs`. Its code is in animation.md appendix A, and it uses only packages
   already in `package.json`.
4. Rebuild all 17 with Blender 4.2. It takes 4-6 min; the collision pass adds about 15 s per trainer. The 17 jobs are
   listed in animation.md appendix B.
   ```
   blender --background --factory-startup --disable-autoexec --python tools/build-trainers.py -- \
     --out <build-dir> --ual1 <AnimationLibrary_Godot_Standard.glb> --ual2 <UAL2_Standard.glb> <17 jobs>
   ```
5. Compress into the repo, as the shipped files were:
   `npx gltf-transform meshopt <build-dir>/<id>.glb public/trainers/<id>.glb` for each file.
6. In the same pass, fix two visible bugs in `build()` that aren't in the patch:
   - Shauntal's book and pen lie at her feet in every clip. Re-parent `Pen`/`Note0` from `Origin` to her hand.
   - Skyla's bag hangs from `Origin`, so it doesn't follow her hips. Re-parent `Bag0` to `Hips`.
7. Verify, using the Phase A checks in section 6.

### 5.5 What the patch can't fix

| Residual | Who | Depth | Way out |
|---|---|---|---|
| Arm through long hair in the overhand `throw` | Iris, Korrina, Hex Maniac | 12.5 / 9.3 / 8.9 cm | A per-trainer throw choice in `TRAINER_LIST`, or their native Masters clips (O2) |
| Rigid bell sleeves riding on the forearm | Iris, every clip | 4-5 cm | Rotate `*Sleeve*` bones toward world down in `build()` (untested) |
| Inner upper arm folding into the torso | Red `cheer` 3.1, Serena `throw` 4.7, Shauntal 2.7-5.1 cm | - | A skinning limit. Only helper bones (Let's Go has them) or native clips fix it |
| Fingertips grazing the thigh | Ash, Elesa `idle` | 1-2.4 cm, on 24-47 % of frames | Minor |

**For the customiser** the new skeleton has twist bones, so cause 3 goes away once runtime twist drivers fill them in.
Bulky outfits get a post-mixer arm correction, `ArmFix` in `src/battle/armfix.ts` (animation.md section 5). It's
estimated at 0.02-0.1 ms per trainer per frame. Native clips (O1) end the problem.

---

## 6. Build plan

Effort: S = up to half a day, M = 1-2 days, L = more. Each phase ships something usable on its own. **Lanes:** lane 3D
owns `src/battle/trainer.ts` until its S2.P0 lands, and package M owns `TrainerScene` after K1.1 (docs/ui/VISUAL-PLAN.md).
Runtime and UI work waits for those; tool and data work doesn't.

### Phase A: the 17 presets stop clipping (now, no downloads, S)

Steps 1-6 of section 5.4. **Done when:**

- `node tools/arm-clip-check.mjs public/trainers/*.glb` shows:
  - at least 100/136 clips under 1 cm
  - at most 15 % of frames over 1 cm
  - mean per-frame worst depth of 0.6 cm or less
  - no trainer-clip more than 1 cm worse than its "after" cell in animation.md section 3.1 (that's the quantisation
    margin)
- The build log shows `post_cm` 0 everywhere except Hilbert's and Hilda's `cheer`.
- On the Profile turntable, each clip at 0/25/50/75 % from the front, side and back at 1536x864 shows:
  - no hand inside hips or skirts in `idle`
  - Shauntal's book in her hand
  - Skyla's bag moving with her hips
- `public/trainers/` stays about 11 MB.

### Phase 0: a real customiser from the Let's Go parts on disk (no downloads, M-L)

| Step | Files | Effort |
|---|---|---|
| 0.1 Convert the unconverted teen donors (`tr0035`, `tr0049`, `tr0083`, `tr0084`, `tr0089`, `tr0090`) with PokeSolo's own pipeline into a new folder (your OK) | PokeSolo `batchall.sh` list | S |
| 0.2 The rig and the part builder, plus the validator | `tools/build-avatar.mjs`, `tools/avatar/sources.json`, `tools/avatar-check.mjs` | M |
| 0.3 Clips: the stopgap (if you say yes) plus twist drivers and `ArmFix` | `tools/build-trainers.py --rig gf`, `src/avatar/drivers.ts`, `src/battle/armfix.ts` | M |
| 0.4 Runtime: one skeleton per trainer, parts bound by name, the iris restored | `src/avatar/*`, `src/engine/toon.ts` | M |
| 0.5 Battle and turntable integration. This also fixes an online bug where a guest sees their own 3D trainer on both sides | `trainer.ts`, `stage.ts`, `r3d.ts`, `battle3d.ts` (after S2.P0) | M |
| 0.6 The creator screen in the Z-A style | `public/ui/za-theme.js` `TrainerScene` (package M, after K1.1) | M-L |
| 0.7 Save and online | STORE `avatar3d`; patches in `tools/import-ui.mjs` (online.js is generated) | S |

**Done when:**

- `tools/avatar-check.mjs` exits 0 on every part: joints in the rig, inverse binds within 1 mm and 0.5 deg, at most 4
  weights, one vertex layout.
- The catalogue holds about 14 faces, 14 hair, 41 hats, 38 tops, 38 bottoms, 12 outfits, 48 shoes and 43 bags.
- The default look is at most 15k tris, and `public/avatar/` is about 7 MB (cap 40 MB).
- Chase and Elaine blink and show coloured irises.
- The clip QA (`lab.html?avatar`) shows less clipping than today's Masters trainers on all 8 clips.
- 12 random looks x 8 poses at 1536x864 show no holes and no visible clipping.
- Equipping 20 items in a row causes no frame over 33 ms after the first avatar.
- Online, host and guest each see both looks.
- Pad-only and mouse-only runs reach every slot.

### Phase 1: free mixing and colour (no downloads; Blender, M-L)

- A full base body for chest, pelvis and thighs: Blender refit of the two swimmers' full skins, joined to the teen pieces.
- Hiding by index rebuild, so the Outfit slot splits into Top and Bottom.
- Dye for skin, hair and iris.
- Hat clip volumes.
- Thumbnails, item names, Randomise and Undo.

**Done when:**

- There's no hole at any body-region border in 6 test poses.
- 200 random looks show no body through clothes at rest or in the test poses.
- Skin colour differs by less than 3 delta-E between face and forearm.
- No hair strand shows through a crown, for every hat x hair pair.
- Every grid tile has a name and a picture.

### Phase 2: parts from other skeletons, battle merge (L)

- Blender refit for the adult and kid Let's Go parts: glasses, goggles, coats, capes, earrings, socks and gloves.
- Fabric dye.
- Merging parts into one mesh, only if draw calls or GPU time show the need.
- A 3D bust for the Profile card and the Loading screen's VS.

**Done when:**

- Refit parts have under 0.5 % of their vertices inside the body in each of 6 test poses.
- After a merge (if one is needed), each trainer draws as 2 primitives.

### Phase 3: real animations (needs O1; O2 for the presets)

- Let's Go's own clips on the exact skeleton, mapped to our 8 clip names by `tools/avatar/clipmap.json`.
- Face data drives blinks and the mouth.
- If there's no dump, the Elio test (T1) instead.
- The presets on their own Masters motions, via a `--native` mode in `build-trainers.py`.

**Done when:**

- `idle`, `idle_fold`, `throw`, `command`, `flinch`, `cheer`, `yes` and `sad` each map to a native clip.
- Nothing in the avatar path is retargeted.
- The default look has no forearm or hand vertex deeper than 1 cm in any clip.
- The Poke Ball leaves `loc_ob_ball` on the release frame.

### Phase 4: more kits

- Sword/Shield (O4) or Z-A as a second kit, with its own skeleton and clips. Pokemon Champions joins if its bundles open
  (O3).
- Throw, pose and victory clips become slots ("Throw", "Stance", "Victory").

**Done when** the new kit passes `avatar-check` on its own rig, and parts never mix across kits (the `kit` field
enforces it).

---

## 7. Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| The Masters source rips are in a temporary folder | A reboot wipes them, and the shipped GLBs can't be split back apart | Copy them now (section 5.4 step 1) |
| The stopgap clips are still retargeted | You've rejected retargeted motion before | Your call (section 8). The arm patch, twist drivers and a clip-QA gate keep it clean, and the native clips replace it with no part changes (same skeleton) |
| The real clips need your own Let's Go dump | TMR doesn't carry them; nothing on disk does | O1. Otherwise the Elio test (T1) |
| No Let's Go body has full skin | Mixing one character's top with another's bottom leaves holes | Phase 0 sells whole outfits; Phase 1 builds a full base body |
| Red and Blue's parts are 6 % bigger | local-assets.md says their clothing doesn't move across bodies; architecture.md re-binds it | Ship their faces, hair, hats and bags after `avatar-check`; their whole outfits only if they pass the turntable QA |
| Hair shadows are painted into faces | A different hairstyle can show the old fringe's shadow | NPC faces keep their own hair by default; check every hair-on-face pair from the front |
| One odd part brings back shader stalls | Every part must share one vertex layout and one material graph | `avatar-check` fails the build; the warm-up runs once per session |
| Two lanes are editing now | Collisions in `trainer.ts` and `TrainerScene` | Phase A and the tools first; runtime after S2.P0, UI after K1.1 |
| Converting 71 rigs is heavy on your PC | Blender batch runs | Ask first; the 6 teen donors only, one at a time |
| Blender 5.0 dropped Collada import | The Masters `.dae` won't open | Keep Blender 4.2 for the rebuild |
| Public repo | Shipping rips | Same grey area as the rips already shipped; credits in `public/trainers/CREDITS.txt` |
| Size | The site must stay under 1 GB (about 720 MB today) | About 7 MB in Phase 0 and 9 MB in Phase 1, against a 40 MB cap |

---

## 8. What I need from you

Defaults in brackets.

1. **May I copy the 17 Masters source rips and the two Quaternius libraries** to a durable folder such as
   `../PokeSolo/assets/Masters/`? [yes: without it the preset fix can't be rebuilt after a reboot]
2. **May PokeSolo's converter write the unconverted Let's Go rigs** to a new folder, `../PokeSolo/assets/converted-avatar/`?
   It also writes PNG files next to the rips. [yes, the 6 teen donors first]
3. **Ship the creator with the 8 patched clips** on the new skeleton until real ones arrive, or hold it back until
   then? [ship it: the animation swap needs no other change]
4. **Can you dump your own Let's Go cartridge (RomFS)?** That's the real animation fix: 98 clips on the exact skeleton.
5. **Do you have an Android device** with Masters EX (real motions for the 17 presets) or Pokemon Champions (the
   throw and pose test)?
6. **Grab the Elio zip from TMR** (T1) and send me its file list.
7. One list for everyone, with Body choosing the leg shape, as in Z-A? [yes, no gender locks]
8. Scale custom trainers to the presets' height (1.6 m before `TRAINER_SCALE`; the Let's Go teens are 1.37 m)? [yes]
9. Free colour picking on top of the games' own designs? [yes, in Phase 1]
