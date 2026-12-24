# Trainer customiser: what the rips already on disk can do

Forensics for the "build your own trainer from ripped pieces" customiser, 2026-12-24. Companion to
`docs/customiser/rip-sources.md` (which games ship part kits and where to get them). This doc answers a narrower question:
**which parts we already have can be swapped onto which bodies, cleanly, and what breaks.**

Inputs, all read-only:

- the 26 converted LGPE trainer GLBs, `../PokeSolo/assets/converted/tr*.glb`
- all 99 LGPE trainer folders, `../PokeSolo/assets/LGPE-Trainers/chara/data/tr/<id>/` (`.gfbmdl` + `.dds`), parsed directly
  (layout in section 8)
- the 17 shipped Masters trainers, `public/trainers/*.glb` (built by `tools/build-trainers.py`)
- their 17 source rips (Collada/FBX + PNG), extracted to a session scratchpad (`pm/<Name>/`), **outside the repo**

GLBs were read with `@gltf-transform/core`, `.gfbmdl` with a FlatBuffers walk, and `.dae` as text. Nothing was opened in
Blender. Units: LGPE = game centimetres; Masters GLBs = metres (quoted here in cm). "H" means the height of the whole
model, crown or hat included. The raw tables are in appendices A (LGPE GLBs), B (all 99 LGPE folders) and C (Masters).

---

## 0. The short answer

1. **LGPE is already a Frankenstein kit.** 97 of the 99 LGPE trainers share one rig: 82 joints with the same names and
   the same parents. That's 28 body joints including the arm twist bones `L/RArmEX` and `L/RForeArmEX`, 30 finger joints,
   12 face joints and 12 locators, plus the `trNNNN_NN` root. The only two that don't are the ghost costumes
   `tr0091`/`tr0092`. In all 26 converted GLBs, rest pose = bind pose, Y is up, the model faces +Z, it stands in a T-pose,
   and every bone uses the same axis convention.
2. **You swap parts within a body template.** The 97 humans use only **11 body templates (T0–T10)**. Inside a template,
   every one of the 58 core and finger joints sits at the same rest position, to within 0.02 units. The base meshes are
   shared too: 96–98 % of the hand vertices of hero, heroine, rival and boyscout coincide exactly. So a part bound by joint
   name to another member of its template needs no refitting at all.
3. **The player template T2 (hero, 137 cm) has 11 members**: hero, heroine, rival, water, ghost, boyscout, girlscout,
   psychic ×2, juvenilem and juveniles. Five of those are still unconverted. Hero and heroine have the *identical*
   skeleton, so all player parts are unisex.
4. **Head parts move between all LGPE templates.** In all 26 GLBs the head joint points the same way in world space
   (0° difference), and heads are almost the same size on every body: the face mesh is 30.5–36.2 units wide on bodies
   109–196 units tall. Caps, hats, glasses and earrings put 100 % of their weight on `Head`, or on a bone under `Head`
   (`Hat1`, `PartsA`). Hair puts 8–100 % on `Head` and the rest on bone chains that hang from `Head`.
5. **Clothing can't move between templates.** Shoulder width runs 16.7–51.5 units and crotch height 30–77 across the
   templates. Even inside a template, clothing is limited by skin coverage: each body's skin mesh exists only where its
   own outfit shows skin (section 3.2).
6. **Faces and hair are tied together.** LGPE eye atlases paint the fringe, and on Red even the cap's shadow, so a
   hairstyle belongs with its own face. Each of the hero's four `eye_col` variants pairs one skin tone with one fringe
   colour. The converted GLBs also drop the iris layer (`CharaEyeShader` L1 = `eye_lyc`), which is why the player rigs
   showed blank eyes. Everything needed to restore it is already in each material's `extras.gfb` (section 3.4).
7. **Masters is not a kit.** It has 17 different skeletons, and the bone axes flip by 90° or 180° from rip to rip,
   because four different exporters were used. Each outfit is a single `G_body` mesh. Only hair, hats, bags and props
   could be swapped, and each pair would need a refit. Keep Masters as presets.
8. **LGPE and Masters parts can't be mixed.** The proportions differ: LGPE crotch height is a median 0.40 × H, Masters
   0.50 × H. LGPE puts the chin at 0.74 × H, Masters at 0.80 × H. The spines differ too: LGPE has `Waist` plus three
   spine joints, Masters `Hips` plus two. Masters has no twist bones. The face systems differ: LGPE paints the fringe and
   uses a two-layer eye, Masters uses one face sheet with 16 expression cells.
9. **There are no animations anywhere on disk.** No `.gfbanm` exists under `../PokeSolo/assets/` (`LGPE-Misc/` included),
   and the Masters Collada files carry no clips. Real clips still need the RomFS or app-data route in rip-sources §4.2.
   `LGPE-Misc/chara/data/ob/` does contain Poke Ball props (`ob0201`–`ob0216`) to hang on the rig's `loc_ob_ball`.
10. **Canonical skeleton: the LGPE 82-joint rig, with T2 (`tr0001_00_hero`) as the base body.** Add T7 (teen,
    `tr0022_00_red` / `tr0023_00_green`), T1 (adult female, 22 donors) and T0 (adult male, 32 donors) later as more body
    types.

---

## 1. Inventory

| Source | Count | Format | Skeleton | Clips | Textures | Tris | On disk |
|---|---|---|---|---|---|---|---|
| LGPE converted (`../PokeSolo/assets/converted/tr*.glb`) | 26 | GLB (Blender 3.2 glTF I/O + the patched `io_gfbmdl` importer), PNG embedded, GF material record in `material.extras.gfb` | GF rig, 90–149 joints (82 shared + mesh bones + extras) | none | NPC: `body_col` 1024², `skin_col` 512×1024, `eye_col` 1024², `hair_col` 512² (+`obj`/`bag`). Player: one 512² texture per slot (`shoes` 256²) | 5,684–10,672 | 41 MB |
| LGPE raw (`../PokeSolo/assets/LGPE-Trainers/chara/data/tr/`) | 99 | `.gfbmdl` + `.dds` (only the 26 above have `.png` sidecars) | 97 on the shared rig, 2 ghosts on a 37-bone rig | none | same names; the player kit carries 20 colourways per clothing slot, plus 5 each for eye, skin and hair (`_00_00…_00_03` + `_99`) and the iris layer `eye_lyc_00_0N` | n/a | — |
| LGPE props (`../PokeSolo/assets/LGPE-Misc/chara/data/ob/`) | 29 | `.gfbmdl` + `.dds` | rigid | none | `ob0201` master, `0202` ultra, `0203` great, `0204` monster, `0212` premier, `0216` cherish ball; berries, phone, flute… | small | — |
| Masters shipped (`public/trainers/*.glb`) | 17 | GLB, meshopt + quantised + WebP, **one joined mesh** (one primitive per material) | 17 different rigs, 75–118 joints (64 shared names + `L/REffBall`) | 8 retargeted Quaternius clips (idle 2.5 s … flinch 0.33 s) | body atlas + face atlas, 1024² WebP, 31–79 KB each | 5,339–7,690 | 11.1 MB |
| Masters source rips (scratchpad `pm/<Name>/`) | 17 | `.dae` (3 also `.fbx`), Z-up; 3ds Max OpenCOLLADA (Ash, Iris, Serena; inch units), Blender 2.79 (Hau, Hilbert, Marshal, Rosa), 2.80 (Korrina), 3.2.2 (the other 9) | as above | none | `<id>_co` + `<id>_face_co` (1024² PNG, or 2048² `.ktx.png`) + ao/rf maps | as above | **temporary**: a reboot can clear it, and the shipped GLBs are joined (R12) |

---

## 2. LGPE skeleton forensics

### 2.1 One rig for 97 trainers

Every human LGPE trainer has these 82 joints with the same parent for each:

- **Root and body:** `Origin` → `Waist`. `Waist` → `Hips` → `L/RThigh` → `Leg` → `Foot` → `Toe`, and
  `Waist` → `Spine1` → `Spine2` → `Spine3`. `Spine3` → `Neck` → `Head`, and `Spine3` → `L/RShoulder` → `Arm` → `ForeArm`
  → `Hand`.
- **Twist helpers:** `L/RArmEX` sits under `Arm` at +0.01, at the shoulder. `L/RForeArmEX` sits under `ForeArm` at the
  wrist.
- **Fingers:** `[LR]Finger[A–E][1–3]`.
- **Face:** `UpperJaw`, `LowerJaw`, `Upper/LowerLip`, `L/RSideLip`, `L/RUpperLipA`, `L/RLowerLipA` and `Upper/LowerTeeth`,
  all under `Head`.
- **Locators:** `CamTgtBody/Bust/Head/Foot` under `Origin`, `loc_ob_ball` and `loc_ob_obj` under `RHand`,
  `loc_eff_eye/head/mouth`, `loc_bd_01..03`.

Each mesh also has its own bone, `trNNNN_NN_<slot>Skin`. Per-character extras are leaf chains:
`Hair*`, `Skirt[ABC]#`, `Bag*`, `Parts*`, `Feeler*`, `Hat1`. Appendix B lists them, and table 3.1 says where each hangs.
Checked two ways: by name and parent in all 99 `.gfbmdl` files (97/99 identical; the two ghosts differ), and by name in
all 26 GLBs (81 shared nodes).

All 26 GLBs are consistent: rest world × inverse bind matrix = identity (largest deviation 4e-5). So **rest = bind**, and
a part can be rebound with its own IBMs.

### 2.2 Body templates: the unit of swapping

Clustering on the rest positions of the 28 core and 30 finger joints (tolerance 0.05 units, 0.5°) gives this. Shoulder
width is `LArm`–`RArm`.

| Template | Members | Head joint Y | Shoulder / hip width | Arm / leg length | H (converted) | Converted already |
|---|---|---|---|---|---|---|
| **T2 kid/player** | 11: 0001 hero, 0002 heroine, 0003 rival, 0009 water, 0020 ghost, 0034 boyscout, 0035 girlscout, 0049 psychic (+_02), 0083 juvenilem, 0084 juveniles | 99.3 | 20.0 / 11.6 | 32.8 / 44.0 | 136.6–142.4 | 6 (not 0035, 0049, 0049_02, 0083, 0084) |
| T7 teen | 2: 0022 red, 0023 green | 107.7 | 21.7 / 12.6 | 35.6 / 50.4 | 146.6–155.4 | 2 |
| T8 teen | 2: 0089 blue, 0090 fairy (T7 with `Waist`/`Hips`/`Spine1` 1.9 units off) | 107.7 | 21.7 / 12.6 | 35.6 / 50.4 | — | 0 |
| **T1 adult F** | 22: 0005 mother, 0011 grass, 0013 esper, 0016 musashi, 0018 ice, 0028 miniskirt (+_02), 0030 elitef (+_01), 0033 woman, 0037 swimmerf (+_02), 0050 shaman, 0056 rocketf, 0060 youngf, 0063 adultf, 0065 oldf, 0068 middlef, 0069 pc, 0072 clerkf, 0074 policef, 0080 stafff | 121.4 | 22.5 / 14.2 | 40.7 / 55.0 | 156.2–169.0 | 6 |
| **T0 adult M** | 32: 0004 doctor, 0006 masaki, 0012 poison, 0014 fire, 0017 kojiro, 0021 dragon, 0036 swimmerm, 0039 pokemaniac, 0040 angler, 0041 denkigroup, 0042 engineer, 0044 researcher (+_02), 0046 gang, 0048 beasttamer, 0051 gambler, 0052 juggler, 0053 gentleman, 0054 scientist, 0055 rocketm, 0061 adultm, 0067 middlem, 0070 gym, 0071 clerkm, 0075 guard, 0078 president, 0079 staffm, 0082 captain, 0085 rocketcheif, 0086 nresearcher, 0087 gostaff, 0088 cook | 126.2 | 30.0 / 16.2 | 44.9 / 56.3 | 160.3–172.5 | 5 |
| T3 adult M2 | 9: 0007 fuji, 0008 rock, 0029 elitem (+_01, _02), 0043 birdkeeper (+_02), 0059 youngm, 0064 oldm | 122.1 | 25.1 / 14.8 | 39.1 / 54.8 | 156.0–160.8 | 2 |
| T4 big M | 7: 0032 wondervogel (+_02), 0038 thief, 0045 sailor, 0047 skinhead, 0066 fat, 0081 safari | 125.7 | 41.0 / 23.4 | 45.3 / 47.3 | — | 0 |
| T6 muscle | 4: 0010 volt, 0031 karate (+_02), 0062 muscle | 135.2 | 43.6 / 20.2 | 47.2 / 54.5 | 171.9–174.3 | 2 |
| T5 child | 6: 0026 bugcatcher (+_02), 0027 shortpants (+_02), 0057 childm, 0058 childf | 68.2 | 16.7 / 10.3 | 22.8 / 24.6 | 109.2 | 1 |
| T9, T10 | 0015 rocketboss; 0019 combat | 148.5; 153.5 | 43.2; 51.5 | — | 182.1; 196.2 | 2 |

Members of a template differ from each other by at most 0.018 units over those 58 joints. The `_01`/`_02` folders are
alternate versions with the same mesh list.

### 2.3 Bone axes and posture: why clips can be shared

- **Inside a template, local rest rotations are identical** (0.0° for T2, 0.5° between T7 and the hero). A clip made for
  one member plays on every part from that template, with no correction.
- **Across templates the axes still agree**, only the posture differs. The local rest rotation of the adult and child
  templates differs from the hero's by 5° at `Spine2`, 8–12° at `Spine3`, 3–10° at `Neck`, 1–4° at `Head`, 15–17° at
  `L/RShoulder`, 11–14° at `L/RArm`, ≤ 4° from `ForeArm` to `Hand` and ≤ 2° in the legs (appendix A4). Bone directions
  (child offsets) agree to within 17°, and `L/RArm` and `Head` point exactly the same way in world space on every body.
  So a clip moves to another template with an exact per-joint local correction,
  `q' = q_clip · q_rest_src⁻¹ · q_rest_dst`, plus `Waist` translation scaled by the ratio of hip heights. That's a rest
  fix-up, not a retarget.
- **The twist bones are weighted.** In the hero's tops, `L/RArmEX` carries 3.9 % of the weight (17 vertices above 0.5);
  in the skin, `L/RForeArmEX` carries 2.4 % (16 vertices). The game's own clips drive them. Any stopgap that doesn't
  (like the Quaternius retarget) will pinch the wrist and shoulder, the same arm problem the user has complained about.

### 2.4 Seams line up within a template

Nearest-vertex test, comparing the region of one part against another (`seam.cjs`, section 8):

| Comparison | Exact (< 0.01) | Mean distance |
|---|---|---|
| hero `skin` vs heroine `hand`, hands x > 40 | 420/439 | 0.004 |
| hero `skin` vs rival `skin`, hands | 432/439 | 0.001 |
| hero `skin` vs boyscout `skin`, hands | 420/439 | 0.004 |
| T1: grass `base` vs woman `body`, arms x > 30 | 424/483 | 0.058 |
| hero `face` vs heroine `face` | 294/495 (+145 within 0.5) | 0.240 |
| hero `skin` vs `tr0022_00_red` `body`, hands (T2 vs T7) | 0/439 | 5.324 |

Bodies in the same template are cut from one base mesh, so borders between parts from different donors meet. Bodies in
different templates don't.

---

## 3. LGPE part forensics

### 3.1 Slots, what they're weighted to, and how far they travel

From the weights of every primitive (appendix A5) and the parent of every extra bone chain:

| Slot (mesh names) | Weighted to | Binding class | Travels |
|---|---|---|---|
| `cap`, `hat`, `helmet`, `ribbon` (Lorelei), `earring`, `top` (karate headband) | 100 % `Head` (`RIGID(Head)`); Red's `hat` 100 % `Hat1` (← `Head`) | rigid on head | any LGPE template |
| `glasses`, `goggles` | `PartsA` (← `Head`) 90–100 % | rigid on head | any LGPE template |
| `hair`, `hair1/2`, `fronthair`, `pony`, `l/rsidehair`, `antenna` | `Head` 8–100 % + `Hair*`/`HairA–E`/`L/RHair*` chains (← `Head`), ≤ 13 % `Neck` | skinned, head subtree | any template once its own chain bones are added; `Neck` weights stretch slightly |
| `face` (`skin` + `Leye`/`Reye` or `eye`), `mouth`, `tooth` | `Head` 73–100 % + jaw/lip bones (12 joints) | skinned, head subtree; face bones move per character (23 face classes in 26 models) | any template, carrying the donor's local face-bone rest transforms |
| `bag` (incl. straps), `bugbasket` | `Bag#`, `BagA/B#`, `L/RBag#` chains (← `Spine3`, `LShoulder` or `RShoulder`) | own chain | same template; straps assume the donor's torso |
| `skirt`, `skirtback`, coat tails | 6 standard chains `L/RSkirtA/B/C#` (← `Hips`), 1–3 segments; also `Hips`/`Thigh` | skinned + chains | same template (20 of the 22 T1 bodies have them) |
| `tops`, `shirt`, `cloth`, `wear`, `coat`, `collar`, `tie` | `Spine1–3`, `Shoulder`, `Arm`, `ArmEX`, sometimes `ForeArm` | skinned body | same template, if the skin coverage fits (3.2) |
| `bottoms`, `pant`, `skirt` | `Hips`, `Thigh`, `Leg` | skinned body | same template, if the skin coverage fits |
| `body`, `body1/2`, `base` (full outfit) | everything | skinned body | same template, as a whole outfit |
| `shoes`, `boot`, `shoe` | `Foot`, `Toe`, `Leg` (8–30 %) | skinned limb | same template, if the leg skin reaches the shoe top |
| `skin`, `hand`, `leg`, `neck` | exposed limbs only | skinned body | belongs to an outfit (3.2) |
| props: `obj*`, `whip`, cane (`tr0020 obj1`), `pen`, `ring00/01`, belt `ball` (volt) | 100 % `Parts` (← `RHand`), or a spine joint, or one finger | rigid | anywhere (`loc_ob_ball` for balls) |

### 3.2 Skin coverage: what limits swapping inside a template

No LGPE body has full skin. Each character's skin pieces cover only what its own outfit leaves bare. T2 members, by
rest-pose Y band:

| T2 member | skin pieces (Y band) | tops (Y, half-width X) | bottoms or outfit | shoes (Y top) |
|---|---|---|---|---|
| hero | `skin` 6.0–101.2: hands, forearms, part of upper arm, lower legs, neck | 54.8–96.6, ±20.8 (sleeve ends mid upper arm; elbow at x 27.3) | 27.0–55.4 (shorts) | 11.2 |
| heroine | `hand` 81.6–91.4 (whole arms), `leg` 6.0–49.2, `neck` 89.3–101.2 | 59.4–93.2, ±18.1 | 45.0–60.1 | 10.9 |
| rival | `skin` 81.6–101.2 (arms + neck) | — | `body` 6.1–98.2 (one piece) | 10.8 |
| water | `skin` 61.2–101.2 (arms + midriff), `leg` 6.0–47.1 | 70.6–93.0, ±9.5 | 44.8–62.9 | 11.8 |
| boyscout | `skin` 25.8–101.2 | — | `body` 35.6–97.4 | 27.9 |
| ghost | `hand` 81.6–90.7, `leg` 21.4–42.9, `neck` 93.2–101.2 | 65.5–97.9 | `skirt` 14.8–66.4 | 25.3 |

What breaks: the hero's shoes (top at 11.2) on the boyscout body (skin starts at 25.8) leave 14.6 units of missing shin.
Water's top on the hero leaves the midriff open, because the hero's skin has no torso. No T2 skin covers the pelvis
(49–61), but every outfit has bottoms there. The fix is in R4: build a full-coverage base skin per template, and give
every part a `covers` list so the base can hide what's underneath.

### 3.3 Textures

- **Player kit (hero, heroine).** One texture per slot: `bag`, `bottoms`, `cap`, `tops` 512², `shoes` 256², `hair` 512²,
  `skin` 512×1024, `eye` 1024² + `eye_lyc` (iris) 512×256. There are **20 colourways** per clothing slot (`_col_00_00`,
  `_01`…`_18`, `_99` = default), and 4 (+`_99`) for `eye`, `skin` and `hair`. Outfits are texture swaps on fixed meshes.
  Part UVs fill 53–82 % of their own texture.
- **NPCs.** Clothes, shoes and hats share one 1024² `body_col` atlas per character. A single part uses only part of it:
  Brock's `tops` 41 %, `bottoms` 29 %, `shoes` 9 %; Red's `hat` 21 %, `tops` 38 %, `shoes` 10 %; woman's `skirt` 5 %.
  Extract parts with a **crop to the part's UV bounding box and a UV remap** (R3), or every swapped part carries a full
  atlas.
- **`skin_col` 512×1024.** The top half is the head (ears, nose, mouth; face UVs v 0–0.49). The bottom half is the
  body's skin, with shading drawn to match that character's own hems (the shadow under the hero's shorts, for example).
  Skin from two donors meets with a visible tone or shading change.

### 3.4 Faces and eyes

- `face`/`Leye`/`Reye` use `CharaEyeShader`. Its layers, in material `extras.gfb`:
  - `L0ColTex = eye_col`: a 1024² atlas of expression cells. The hero has 3 (angry, neutral, closed), Red has 6. **The
    character's fringe is painted into every cell**, and Red's cells even include the cap shadow.
  - `L1ColTex = eye_lyc`: the iris and pupil on white, sampled at `uv × (L1ScaleU 2, L1ScaleV 4)` + `L1UVTranslate`.
  - `L0UVTranslate`: picks the cell.
  - The eye primitives' UVs sit at v −1.00…−0.75 (one 0.25-tall cell, repeat wrap).
- The converter (`../PokeSolo/WEBSITE/engine/tools/gfbmdl/README.md`: "Materials get the first texture map only")
  dropped L1. **That is the "blank eyes" on the player rigs.** NPC eye atlases paint the irises in, so they look fine.
- The hero's `eye_col_00_00…_00_03` each pair a skin tone with a fringe colour (`_00_00` light skin with red-brown
  fringe, `_00_03` dark skin with dark-brown fringe). Skin tone and hair colour can't be chosen independently without
  recolouring a fringe mask.
- For swapping, this means **hair and face are one unit** (the "head unit": face + eyes + mouth + teeth + hair, plus the
  donor's hat if its shadow is painted). A different hairstyle over a face with a painted fringe shows two fringes.

### 3.5 Swappable meshes per template (all 99 folders)

| Template | Models | hair | hat/cap/helmet | glasses | bag | tops split | bottoms split | shoes split | outfit only as one `body` | hair ornaments | skirt chains |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T0 | 32 | 31 | 5 | 9 | 1 | 18 | 17 | 21 | 12 | 1 | 10 |
| T1 | 22 | 22 | 2 | 1 | 2 | 12 | 17 | 10 | 10 | 8 | 20 |
| T2 | 11 | 11 | 4 | 0 | 3 | 4 | 4 | 8 | 7 | 3 | 3 |
| T3 | 9 | 8 | 0 | 0 | 0 | 5 | 3 | 3 | 3 | 0 | 0 |
| T4 | 7 | 6 | 3 | 1 | 0 | 4 | 4 | 5 | 3 | 1 | 0 |
| T5 | 6 | 6 | 4 | 0 | 2 | 4 | 4 | 4 | 2 | 0 | 1 |
| T6 | 4 | 4 | 0 | 0 | 0 | 3 | 3 | 0 | 1 | 0 | 0 |
| T7 / T8 | 2 / 2 | 2 / 2 | 1 / 0 | 0 | 2 / 2 | 2 / 1 | 2 / 1 | 2 / 2 | 0 | 0 | 1 / 1 |

The 11 glasses (T0 9, T1 1, T4 1) and 19 hats are rigid on `Head` (measured on the converted ones: Blaine, Lorelei,
hero, heroine, boyscout, bugcatcher, Red), so they should all work on the T2 player body too. That's the cheapest variety
we have.

---

## 4. Masters forensics

- **Skeletons.** All 17 are different. Even allowing 5 cm on the 22 core joints, only Hilbert and Rosa group together
  (4.7 cm apart), and with the fingers included none do. They share 64 body joint names (22 core, 30 fingers
  `A0–E2` and 12 face, with the *same* face names as LGPE) plus `L/REffBall`. The hierarchy is `Origin` → `Hips` → `Spine0` → `Spine1`, with no `Waist`, no
  `Spine2/3` and no twist bones. Only some rigs have `L/RSleeve`, `LBand`, `L/RLegAdd`, `Lknee`.
- **Bone axes differ between rips.** World rest orientations differ from `red` by 0°, 90° or 180° per joint (appendix
  C4), because each exporter wrote its own bone frames. A clip or part has to be re-expressed in world space for each
  pair: the retarget in `tools/build-trainers.py` `build()`.
- **Proportions.** H 147–189 cm; crotch 0.45–0.60 × H; shoulder width 57–183 % of Red's. Nothing lines up between bodies.
- **Mesh objects per rip** (appendix C6). The usual set:
  - `G_head` (head skin), `G_head.001` (face plate), `G_hair`, `G_mouth`, `G_tooth`.
  - `G_body`: the **whole outfit as one mesh**, tops, bottoms and shoes together.
  - `G_body.001`: skin.
  - Extras such as `G_bag`, `G_hat` (Ash), `G_cap` (Rosa), `G_metal` (Elesa's headphones), `G_rose` (James),
    `G_note`/`G_pen` (Shauntal), `G_Skirt`/`G_Ribbon` (Iris), `G_body_006` (Rosa's watch).

  **Hilda, Lyra and Red came as one pre-joined object, and Skyla as two.** Their parts can only be separated by material
  or by weights.
- **Textures.** One body atlas (`_co`) and one face sheet (`_face_co`, a 4×4 grid of 16 expressions with no fringe
  painted; Hilbert's was viewed) per character. Blinking is a UV jump to the closed-eye cell. The shipped GLBs show one
  fixed cell.
- **What could be swapped.** Only head-subtree parts: hair, hats, glasses, headphones. Masters hair isn't painted on
  the face, so it is decoupled from the face, but heads differ in size (face plate 15.6–19.7 cm) and axes. Bags and
  props could move too. **Tops and bottoms can't be swapped**, because they are one `G_body`.

## 5. LGPE vs Masters (why parts can't be mixed)

| Measure | LGPE (26 GLBs) | Masters (17 GLBs) |
|---|---|---|
| crotch height / H | 0.278–0.418, median 0.396 (hero 0.376) | 0.450–0.598, median 0.503 |
| chin height / H | 0.605–0.783, median 0.739 (hero 0.701) | 0.712–0.843, median 0.796 |
| spine | `Waist`, `Hips`, `Spine1–3` (legs hang off `Hips`, spine off `Waist`) | `Hips`, `Spine0–1` (both off `Hips`) |
| arm twist | `L/RArmEX`, `L/RForeArmEX` (weighted) | none |
| fingers | `A1–E3` | `A0–E2` |
| face | painted fringe + 2-layer eye shader + jaw/lip bones | 16-cell face sheet + the same jaw/lip bone names |
| bone axes | one convention | 4 exporter conventions |
| texture density | NPC 1024² body + 512×1024 skin + 1024² eyes for ~8k tris | 1024² body + 1024² face for ~6k tris |

A skinned part moved across would be off by about 25 % in leg length and 1.3–1.5× in relative head size (the head and
hair above the chin take 0.26–0.30 of H in LGPE, 0.20 in Masters). Even a rigid hat would need a scale of roughly 0.65
and a hand fit for each head. **Don't mix the two families. Use Masters for presets only.**

---

## 6. Feasibility table

**yes** = bind by joint name with the donor's own inverse binds, no refit. **fit** = works after a build-time step (named
in the cell). **no** = would clip or tear, or the art style breaks.

| Slot | Within an LGPE template | Across LGPE templates | Within Masters | LGPE ↔ Masters |
|---|---|---|---|---|
| Head unit (face + eyes + mouth + teeth + hair) | yes | **fit-lite**: copy the donor's face, hair and hat bone rests under the target `Head`. `Head` world orientation is identical, head widths are within −6/+12 % of the hero's. Reweight `Neck` to `Head` for hair (≤ 13 %). | fit: rebind to the target `Head` frame (90/180° flips) + scale; face sheets differ | no |
| Hair only (keep the face) | fit: only between donors whose painted fringes are compatible (player kit: 4 hair colours paired with matching `eye_col`) | fit-lite (as above) | fit (as above) | no |
| Hat, cap, helmet, glasses, earrings, ornaments | yes | **yes** (rigid `Head`/`Hat1`/`PartsA`); check `underHat` hair (R9) | fit (rebind + scale) | fit but off-style (scale ~0.65) |
| Tops | yes, when coverage holds (3.2) or with the R4 base skin | no | no (one `G_body`) | no |
| Bottoms, skirts | yes (add the donor's `Skirt*` chains) | no | no | no |
| Whole outfit (the donor's tops, bottoms and skin) | **yes**, cleanest | no | no (17 different bodies) | no |
| Shoes | yes, when the body's leg skin starts at or below the shoe top | no (foot size, leg length) | no | no |
| Bags | yes (add the donor's `Bag*` chain) | fit: strap length; T2↔T7 likely fine | fit | no |
| Held props (Poke Balls, cane, rod) | yes (`loc_ob_ball` / `Parts`) | yes | yes (`L/REffBall`) | yes |
| Colourways | yes, player kit only: 20 per clothing slot, 4 eye, 4 skin+fringe, 4 hair | n/a | n/a | n/a |
| Native clips (once ripped) | yes, no change | yes, with the rest fix-up (2.3) | no (per-rig retarget) | no |

**Canonical skeleton:** the LGPE 82-joint rig. **Default body:** T2 `tr0001_00_hero` / `tr0002_00_heroine`. Why:

- it is LGPE's own customisation rig, with 20-colourway clothes and a separate iris layer for eye colour
- it has the most donors at player scale (11)
- it has twist bones
- the game ships 98 real clips for it (`lgpe-person tr0001_00_hero --all-clips`, rip-sources §4.2)
- it matches the arena art (LGPE)

Hero and heroine share the skeleton exactly, so a single base serves both.

---

## 7. Recommendations (in build order)

Each: files and functions → change → why → how to verify.

**R1. Rig check tool.** New `tools/avatar-check.mjs`, built with `@gltf-transform/core` like `tools/glbbox.mjs`.
- **Change.**
  - Load a base GLB and N part GLBs.
  - (a) The part's joint names must be a subset of the base's, plus its declared extra chains.
  - (b) For each body joint in the part's skin, `base restWorld × part IBM` must be identity within 0.05 units and 0.5°
    (same template).
  - (c) In `--head` mode, joints in the `Head` subtree may instead show a pure translation (cross-template head unit).
  - Report template id, tris and texture px. Reuse the template classifier from section 8.
- **Why.** It is the only cheap guard against binding parts that tear.
- **Verify.** Hero base with the heroine, rival, water, ghost and boyscout parts: all pass, residual ≤ 0.02. `tr0022_00_red`
  parts fail (its joints sit 5–8 units from the hero's: `Hips` 5.0, `LHand` 8.3, `Head` 8.4). `public/trainers/*.glb` fail at the 90/180° flips.

**R2. Convert the rest of the donors.** Use the existing pipeline,
`../PokeSolo/WEBSITE/engine/tools/gfbmdl/pipeline.sh <gfbmdl> <out.glb>` (Blender 3.2 + the patched `io_gfbmdl`;
`dds2png.js` for BC1/BC3; it keeps `extras.gfb`).
- **Change.** T2 first: `tr0035_00_girlscout`, `tr0049_00/02_psychic`, `tr0083_00_juvenilem`, `tr0084_00_juveniles`.
  Then T8 (`tr0089_00_blue`, `tr0090_00_fairy`), then T1 and T0. Also the Poke Ball props `ob0201`–`ob0216` from
  `LGPE-Misc/chara/data/ob/`.
- **Why.** Five of the 11 T2 donors are still DDS + `.gfbmdl` only.
- **Verify.** Rerun the forensics:
  - joint count = `.gfbmdl` bone count
  - rest = bind
  - the template classifier puts each one in its template
  - `node tools/glbtris.mjs` tris match the `.gfbmdl`

  Batch runs use Blender on the user's PC and are heavy, so check with the user before running the whole set.

**R3. Part builder.** New `tools/build-avatar.mjs` (node, `@gltf-transform/core` + functions + meshoptimizer; ImageMagick
for crops). Blender isn't needed: splitting is graph surgery, and node keeps `extras.gfb` and joint order exactly.
- **Change.** For each donor GLB and each `*Skin` mesh node:
  - Write `public/avatar/lgpe/<T>/<slot>/<donor>.glb` containing the skin (only the joints it uses, plus their
    ancestors), the mesh, the material with `extras.gfb`, and its own textures.
  - Crop the NPC `body_col`/`obj_col` atlas to the part's UV bounding box, remap the UVs, and write 512 px WebP.
  - Leave meshes un-joined. `tools/build-trainers.py` `build()` joins every piece into one mesh, which is exactly what a
    customiser can't use.
  - Write `public/avatar/lgpe/<T>/base.glb`: skeleton + base skin (R4) + clips once they exist (R10).
- **Why.** Runtime swapping of individual parts at a small download size.
- **Verify.** `node tools/glbtris.mjs public/avatar/**/*.glb`: part ≤ 3k tris, assembled ≤ 15k. `tools/avatar-check.mjs`
  passes on every part. Each part's bind-pose box equals its box inside the donor (A5 Y band) within 0.1.

**R4. A full base skin per template, and coverage masks.**
- **Change.** In `tools/build-avatar.mjs`, assemble the T2 base skin from donors on the same base mesh (2.4):
  - arms from heroine `hand` (81.6–91.4; whole arms)
  - torso from water `skin` (61.2–101.2)
  - legs from heroine `leg` (6.0–49.2)
  - neck from heroine `neck`

  Split it into regions (`arms`, `forearms`, `hands`, `torso`, `pelvis`, `thighs`, `shins`, `feet`, `neck`) by dominant
  joint. Every clothing part gets `covers: [regions]`, computed from its vertices' dominant joints, and at assembly the
  base regions it covers are hidden. Shins under a `boot` that reaches 25 units, for example.
- **Why.** No LGPE body has full skin (3.2). Without masks, swaps leave holes (hero shoes on boyscout: 14.6 units of
  missing shin) or poke-through.
- **Verify.** Turntable screenshots (1536×864, testing memory) of 3 tops × 3 bottoms × 3 shoes on T2. No background shows
  through the body at 0/90/180/270°. Every frame of every clip has no skin poking through clothes, checked at 0/25/50/75 %.
- **Interim, if R4 slips.** Make `outfit` (the donor's tops + bottoms + skin pieces + shoes) the clothing slot. Hair, hat,
  glasses, bag, props and colourways stay free.

**R5. Part catalogue.** New `src/data/avatar-parts.json`.
- **Change.** One entry per part: `{kit:'lgpe', template:'T2', slot, donor, file, tris, bones:[extra chains], rigid:'Head'|null, covers:[], needsSkin:[], headUnit:'<donor>'|null, underHat:bool, colourways:N, tex:{px}}`.
  `slot` is one of `head` (face, eyes, mouth, teeth), `hair`, `hat`, `glasses`, `ornament`, `tops`, `bottoms`, `outfit`,
  `shoes`, `bag`, `prop`.
- **Why.** The UI, validation and the online whitelist (rip-sources §5 "Online") all read the same list.
- **Verify.** A node check: every `file` exists, every id is unique, every `needsSkin` region is covered by the base or by
  another slot.

**R6. Runtime assembly.** `src/battle/trainer.ts`.
- **Change.** Add `AvatarModel` next to `TrainerModel`, with the same `play`/`busy`/`update`/`dispose` surface so
  `TrainerView` and `Stage.trainer()` can take either:
  - Load `base.glb` once (a cache like `loadTrainer()`) and `cloneSkinned` it.
  - For each part: add its extra chain bones under the named body bone with the donor's local rest, then
    `skinned.bind(new Skeleton(names.map(byName), part.skeleton.boneInverses), skinned.matrixWorld)`.
  - For head units, also copy the donor's face-bone local rests onto the clone. Every LGPE head unit carries its own,
    because there are 23 face classes.
  - One `AnimationMixer` on the base, then `toonifyCharacter()`.

  `trainerFor()` returns the avatar spec from STORE `avatar3d` before `trainer3d`. Keep `TRAINER_LIST` (presets).
- **Why.** One skeleton means one mixer, native clips and no retarget.
- **Verify.**
  - no "bone not found" warnings
  - after binding, each part's world box at rest equals the donor's within 0.1
  - hero + heroine `hair2` (`HairB*` chain) moves with the head when the clip plays

**R7. Restore the irises.** `src/engine/toon.ts` `toonifyCharacter()`.
- **Change.** When a material's `userData.gfb`, parsed from the extras JSON string, has
  `shaderGroup === 'CharaEyeShader'`, build the node graph `L0(uv + L0UVTranslate) × L1(uv × (L1ScaleU, L1ScaleV) +
  L1UVTranslate)`. Ship `eye_lyc` as a second texture in the part GLB (R3), with uniforms for the cell (blink) and the
  gaze. The composite is a multiply: the iris layer's background is white. Confirm it visually; it's inferred from the
  textures, not read from GF code.
- **Why.** The player rigs render blank-eyed today. Eye colour is a customiser slot: `eye_lyc_00_00…_00_03`.
- **Verify.** Hero turntable shows dark irises. Swapping `lyc` variants changes only the iris. Stepping the V offset by
  one cell (0.25) blinks.

**R8. Keep face and hair together.**
- **Change.** In `src/data/avatar-parts.json`, NPC `hair` gets `headUnit: '<donor>'`, so the UI swaps face and hair
  together. Player hair (hero/heroine) pairs `hair_col_00_0N` with `eye_col_00_0N` and `skin_col_00_0N` (one N, four
  looks).
- **Why.** Fringes are painted into the eye atlases (3.4). A different hairstyle over that face shows two fringes.
- **Verify.** Screenshot every head unit from the front at eye level: no doubled fringe.

**R9. Hats over hair.**
- **Change.** In `tools/build-avatar.mjs`, give each hair part `underHat: true` when it came from a donor who wears a hat
  (the 19 hat meshes in 3.5: hero, heroine, boyscout, girlscout, Red, bugcatcher ×2, shortpants ×2, rocketm, rocketf,
  captain, policef, engineer, sailor, wondervogel ×2, swimmerm, gentleman). Also test every hair × hat pair: count hair
  vertices outside the hat's inner hull, pushed out 0.5 units along the normals.
- **Why.** Hair modelled without a hat pokes through caps.
- **Verify.** The table of compatible pairs feeds the UI: incompatible hats are greyed out with a hint.

**R10. Clips.** Nothing local can supply them. In priority order:
1. Get the LGPE player clips (`lgpe-person tr0001_00_hero --all-clips`, rip-sources §4.2). They play unchanged on all
   T2 parts. For T7/T1/T0, bake the rest fix-up of 2.3 in `tools/build-avatar.mjs`, not at runtime.
2. If a stopgap is ever needed, it must drive `L/RArmEX` and `L/RForeArmEX` (about half the twist of `Arm` and `Hand`),
   or the arm clipping comes back. Treat it as a user decision: the user has rejected retargeted motion before.
- **Verify.** Play the same clip on a T2 body and a T1 body side by side: hand world positions differ only by
  proportion, and the wrists don't candy-wrap.

**R11. Poke Ball in hand.**
- **Change.** In `src/battle/trainer.ts` `TrainerView.update()`, the send-out branch that calls
  `m.play('throw', true, 0.15)`: attach the converted `ob0204_00_monsterball` (or the side's ball) to the avatar's
  `loc_ob_ball` (under `RHand`), and detach it at the release frame.
- **Why.** It's the same art set, and the rig already carries the socket.
- **Verify.** The ball leaves the hand on the release frame, viewed from the chase camera and the turntable.

**R12. Masters stay presets, and their sources need saving.**
- **Change.** Keep `public/trainers/*.glb` and `TRAINER_LIST`. Copy the 17 `pm/<Name>/` source rips somewhere durable
  outside the deployed tree (for example `../PokeSolo/assets/Masters/`).
- **Why.** The scratchpad can be cleared, and the shipped GLBs are joined. Hats, bags and props sit inside the `body`
  primitive there, so they can't be recovered later. If Masters-only hair or hat swaps are ever wanted, they need a
  rebind to the target `Head` frame plus scale in Blender for each pair; don't plan on it.
- **Verify.** The copy has all 17 `.dae` with their textures.

**R13. Turntable framing and scale.** `src/battle/stage.ts` `Stage.trainer()` and `TrainerView.place()` (`TRAINER_SCALE`).
- **Change.** For avatars, frame from the rig's `CamTgtHead` and `CamTgtBody` nodes (present on every LGPE body;
  `CamTgtHead` Y: T2 108, T7 117.5, T1 131.3, T0 138.2) instead of the posed-box `height`. Scale the avatar root from
  game centimetres to metres (×0.01), then by `TRAINER_SCALE`. Keep the templates' relative heights: a kid stays a kid.
- **Why.** Box framing jumps with hats and ponytails (H 136.6–142.4 within T2).
- **Verify.** 1536×864 turntable screenshots of every template: same head position on screen, head never cropped.

**R14. Customiser UI.** `public/ui/za-theme.js` `TrainerScene` (with `TRAINER_POSES` and the `ProfileScene.update` Y
hook).
- **Change.**
  - First tab: BODY (template: T2 kid, then T7 teen, T1 adult F, T0 adult M as they're converted).
  - Then slot tabs filtered by template: HEAD, HAIR, HAT, GLASSES, TOP, BOTTOM or OUTFIT, SHOES, BAG, COLOUR.
  - Presets (Masters) stay as their own tab.
  - Save to STORE `avatar3d`, and reach 3D only through the `R3D` bridge (`src/r3d.ts` `createR3D()`: add
    `avatarParts` and `avatar(spec, x, y, w, h, clip)` next to `trainers`/`trainer`).
  - Style per `docs/ui/VISUAL-PLAN.md` (the Z-A direction): `zaBtn`/`zaGlass` patterns, pad and mouse equal.
- **Why.** The user asked for customisation, not a model picker.
- **Verify.** Pad-only and mouse-only runs through every tab. `hint()` text appears for each input.

**R15. Size budget.**
- **Change.** Per-part GLBs with meshopt + quantisation + WebP at 512 px or less: about 200 KB per donor. That's mesh
  ~50 KB, plus body, skin, eye and hair textures ~150 KB at the 31–79 KB per 1024² WebP that the Masters presets get.
  - T2, 11 donors: about 2.2 MB.
  - Player colourways: 190 at 512² × about 20 KB ≈ 3.8 MB.
  - All 97 humans: about 20 MB.

  Today: 26 converted GLBs = 41 MB raw PNG; the 17 Masters presets = 11.1 MB.
- **Why.** The site has to stay under 1 GB (about 720 MB today).
- **Verify.** `du` on `public/avatar` after R3, and `tools/deploy-ignore.mjs` excludes nothing that's needed.

**What not to do:**
- Don't move skinned clothing across templates.
- Don't mix LGPE with Masters.
- Don't join part meshes.
- Don't ship NPC parts that carry their whole 1024² atlas.
- Don't let a hairstyle sit on a face whose painted fringe doesn't match it.

**For ripping requests.** Every LGPE trainer is already on disk. The LGPE pages on The Models Resource only add Chase
and Elaine, which are `tr0001`/`tr0002` and also already here. So the local gap is **animations, not models**. More
skinned clothing for the LGPE rig would have to come from an LGPE RomFS, because no other game's kit is known to bind to
it. Sword/Shield (rip-sources rank 1) is from the same studio but uses a rig of about 170 bones, so treat it as a
separate kit with its own base, and check it with R1 before mixing anything.

---

## 8. Method, and the `.gfbmdl` layout (enough to rebuild the tools)

- **GLBs** (`forensics.cjs`, `compare.cjs`, `classes.cjs`, `slots.cjs`, `anchors.cjs`, `uvcov.cjs`, `seam.cjs`):
  - joint rest world = node TRS chain; skinned vertices go to rest space through `restWorld_j × IBM_j` per weight
  - template classes = equal world positions of the 28 core + 30 finger joints (≤ 0.05 units, local rotation ≤ 0.5°)
  - local rotation deltas use quaternion angles
  - seam tests: nearest-vertex distance in a region

  The scripts sit in the session scratchpad (temporary); R1 is their durable form.
- **`.gfbmdl`** (`gfparse.cjs`, `lgpe-raw.cjs`). FlatBuffers, root table at `u32[0]`. Root fields:
  - 2: texture names
  - 3 and 5: material names
  - 6: materials (field 0 = name)
  - 7: groups
  - 8: meshes
  - 9: **bones**

  Bone table fields:
  - 0: name
  - 1: type (1 on most joints; absent, so 0, on the root, `Origin` and the `*Skin` mesh bones)
  - 2: parent index (root −1)
  - 4: visible
  - 5: scale (vec3)
  - 6: rotation (Euler radians; compose **Rz·Ry·Rx**)
  - 7: translation (vec3)
  - 8, 9: radius start and end

  Composed that way, the raw bones give the GLB's rest-world positions exactly (hero `LHand` 42.63, 88.34, −1.70). GF
  space = the GLB's: Y up, +Z forward, character's left = +X.
- **Collada** (`dae.cjs`): `library_geometries` (tris per `<triangles>`/`<polylist>`), `library_controllers` (skin
  `Name_array`, `vertex_weights` → per-joint weight sums), and the `library_visual_scenes` instances. 3ds Max exports
  name the controller joints `jointN`.
- **Images viewed:** hero `eye_lyc_00_00`, `eye_col_00_00`, `eye_col_00_03`, `skin_col_00_00`; Red `eye_col`; Masters
  Hilbert `face_co`.

---

## Appendix A. LGPE converted GLBs (`../PokeSolo/assets/converted/tr*.glb`, 26 files)

All 26: rest pose == bind pose (restWorld x IBM = identity to 4e-5), Y up, facing +Z, left arm on +X, T-pose (arm drop 0 deg), units = game centimetres. Columns are rest-world Y heights or lengths; `faceTop`/`headH`/`faceW` come from the `*_faceSkin` skin primitive (Blaine `tr0014` has a `head` mesh instead, so NaN).

### A1. Bind-pose measurements

| id | H | minY | head | neck | chest | hips | crotch | knee | ankle | shoulderW | hipW | upperArm | foreArm | thigh | shin | faceTop | headH | faceW | armDrop | armSide | facing |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tr0001_00_hero | 137 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20 | 11.6 | 17.4 | 15.4 | 22 | 22 | 116.9 | 22.6 | 32.4 | 0 | +X | +Z |
| tr0002_00_heroine | 137.2 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20 | 11.6 | 17.4 | 15.4 | 22 | 22 | 122.2 | 27.9 | 32.4 | 0 | +X | +Z |
| tr0003_00_rival | 142.4 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20.1 | 11.6 | 17.4 | 15.4 | 22 | 22 | 125.5 | 31.2 | 32.4 | 0 | +X | +Z |
| tr0006_00_masaki | 167.2 | 0 | 126.2 | 119.9 | 103.6 | 78 | 66.3 | 38.2 | 10.1 | 30 | 16.2 | 22.8 | 22.1 | 28.2 | 28.2 | 151.7 | 31.8 | 33.6 | 0 | +X | +Z |
| tr0007_00_fuji | 156 | 0 | 122.1 | 116.1 | 100.2 | 72.7 | 64 | 36.3 | 9.4 | 25.1 | 14.8 | 20.1 | 19.1 | 27.7 | 27.1 | 156 | 39.9 | 33.2 | 0 | +X | +Z |
| tr0008_00_rock | 160.8 | 0 | 122.1 | 116.1 | 100.2 | 72.7 | 64 | 36.3 | 9.4 | 25.1 | 14.8 | 20.1 | 19.1 | 27.7 | 27.1 | 147.6 | 31.5 | 32.1 | 0 | +X | +Z |
| tr0009_00_water | 139.5 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20 | 11.6 | 17.4 | 15.4 | 22 | 22 | 123.4 | 29.2 | 32.4 | 0 | +X | +Z |
| tr0010_00_volt | 174.3 | 0 | 135.2 | 126.2 | 109.6 | 78.2 | 65 | 35.8 | 10.5 | 43.6 | 20.2 | 24.2 | 23 | 29.2 | 25.3 | 157.7 | 31.5 | 33.2 | 0 | +X | +Z |
| tr0011_00_grass | 158.3 | 0 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 145.3 | 30.1 | 31.4 | 0 | +X | +Z |
| tr0012_00_poison | 167.5 | 0 | 126.2 | 119.9 | 103.6 | 78 | 66.3 | 38.2 | 10.1 | 30 | 16.2 | 22.8 | 22.1 | 28.2 | 28.2 | 152.6 | 32.7 | 34.7 | 0 | +X | +Z |
| tr0013_00_esper | 157 | -0.1 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 135 | 19.7 | 31.4 | 0 | +X | +Z |
| tr0014_00_fire | 160.3 | 0 | 126.2 | 119.9 | 103.6 | 78 | 66.3 | 38.2 | 10.1 | 30 | 16.2 | 22.8 | 22.1 | 28.2 | 28.2 | NaN | NaN | NaN | 0 | +X | +Z |
| tr0015_00_rocketboss | 182.1 | 0 | 148.5 | 139.5 | 122.9 | 85.2 | 76.1 | 43.6 | 11.1 | 43.2 | 21.4 | 26.9 | 26.2 | 32.5 | 32.5 | 174 | 34.5 | 34.1 | 0 | +X | +Z |
| tr0016_00_musashi | 158.1 | 0 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 145.6 | 30.3 | 31.4 | 0 | +X | +Z |
| tr0017_00_kojiro | 163 | 0 | 126.2 | 119.9 | 103.6 | 78 | 66.3 | 38.2 | 10.1 | 30 | 16.2 | 22.8 | 22.1 | 28.2 | 28.2 | 151.4 | 31.5 | 33.1 | 0 | +X | +Z |
| tr0018_00_ice | 169 | 0 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 147.6 | 32.4 | 31.4 | 0 | +X | +Z |
| tr0019_00_combat | 196.2 | -0.1 | 153.5 | 144 | 125.5 | 89.1 | 76.6 | 44 | 11.3 | 51.5 | 25 | 28.7 | 25.9 | 32.6 | 32.8 | 180.2 | 36.2 | 36.2 | 0 | +X | +Z |
| tr0020_00_ghost | 136.6 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20 | 11.6 | 17.4 | 15.4 | 22 | 22 | 122.8 | 28.5 | 32.4 | 0 | +X | +Z |
| tr0021_00_dragon | 172.5 | 0 | 126.2 | 119.9 | 103.6 | 78 | 66.3 | 38.2 | 10.1 | 30 | 16.2 | 22.8 | 22.1 | 28.2 | 28.2 | 153.7 | 33.8 | 30.9 | 0 | +X | +Z |
| tr0022_00_red | 146.6 | 0 | 107.7 | 102.3 | 87.8 | 63.7 | 58.5 | 34.4 | 8.2 | 21.7 | 12.6 | 18.9 | 16.7 | 24.1 | 26.2 | 125.6 | 23.3 | 32.9 | 0 | +X | +Z |
| tr0023_00_green | 155.4 | -0.1 | 107.7 | 102.3 | 87.8 | 63.7 | 58.5 | 34.4 | 8.2 | 21.7 | 12.6 | 18.9 | 16.7 | 24.1 | 26.2 | 125 | 22.7 | 31.8 | 0 | +X | +Z |
| tr0026_00_bugcatcher | 109.2 | 0 | 68.2 | 65.6 | 56.5 | 36.5 | 30.4 | 17.8 | 5.8 | 16.7 | 10.3 | 12 | 10.8 | 12.6 | 12 | 93.7 | 28.1 | 30.5 | 0 | +X | +Z |
| tr0028_00_miniskirt | 156.2 | 0 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 148.4 | 33.1 | 31.4 | 0 | +X | +Z |
| tr0031_00_karate | 171.9 | -0.1 | 135.2 | 126.2 | 109.6 | 78.2 | 65 | 35.8 | 10.5 | 43.6 | 20.2 | 24.2 | 23 | 29.2 | 25.3 | 164.1 | 37.8 | 34.1 | 0 | +X | +Z |
| tr0033_00_woman | 159.3 | 0 | 121.4 | 115.3 | 100.2 | 72.7 | 64 | 36.5 | 9.2 | 22.5 | 14.2 | 20.1 | 20.6 | 27.5 | 27.5 | 145.6 | 30.3 | 31.4 | 0 | +X | +Z |
| tr0034_00_boyscout | 136.7 | 0 | 99.3 | 94.3 | 80.9 | 58.7 | 51.6 | 29.6 | 7.7 | 20 | 11.6 | 17.4 | 15.4 | 22 | 22 | 122.3 | 28 | 32.4 | 0 | +X | +Z |

### A2. Proportions vs `tr0001_00_hero` (percent; 100 = identical)

| id | H | head | neck | chest | hips | crotch | knee | shoulderW | hipW | upperArm | foreArm | thigh | shin | headH | faceW | headH/H | upperArm+foreArm / H |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tr0001_00_hero | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 0.165 | 0.239 |
| tr0002_00_heroine | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 123 | 100 | 0.203 | 0.239 |
| tr0003_00_rival | 104 | 100 | 100 | 100 | 100 | 100 | 100 | 101 | 100 | 100 | 100 | 100 | 100 | 138 | 100 | 0.219 | 0.230 |
| tr0006_00_masaki | 122 | 127 | 127 | 128 | 133 | 128 | 129 | 150 | 140 | 131 | 144 | 128 | 128 | 141 | 104 | 0.190 | 0.269 |
| tr0007_00_fuji | 114 | 123 | 123 | 124 | 124 | 124 | 123 | 126 | 128 | 116 | 124 | 126 | 123 | 177 | 102 | 0.256 | 0.251 |
| tr0008_00_rock | 117 | 123 | 123 | 124 | 124 | 124 | 123 | 126 | 128 | 116 | 124 | 126 | 123 | 139 | 99 | 0.196 | 0.244 |
| tr0009_00_water | 102 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 129 | 100 | 0.209 | 0.235 |
| tr0010_00_volt | 127 | 136 | 134 | 135 | 133 | 126 | 121 | 218 | 174 | 139 | 149 | 133 | 115 | 139 | 102 | 0.181 | 0.271 |
| tr0011_00_grass | 116 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 133 | 97 | 0.190 | 0.257 |
| tr0012_00_poison | 122 | 127 | 127 | 128 | 133 | 128 | 129 | 150 | 140 | 131 | 144 | 128 | 128 | 145 | 107 | 0.195 | 0.268 |
| tr0013_00_esper | 115 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 87 | 97 | 0.125 | 0.259 |
| tr0014_00_fire | 117 | 127 | 127 | 128 | 133 | 128 | 129 | 150 | 140 | 131 | 144 | 128 | 128 | NaN | NaN | NaN | 0.280 |
| tr0015_00_rocketboss | 133 | 150 | 148 | 152 | 145 | 147 | 147 | 216 | 184 | 155 | 170 | 148 | 148 | 153 | 105 | 0.189 | 0.292 |
| tr0016_00_musashi | 115 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 134 | 97 | 0.192 | 0.257 |
| tr0017_00_kojiro | 119 | 127 | 127 | 128 | 133 | 128 | 129 | 150 | 140 | 131 | 144 | 128 | 128 | 139 | 102 | 0.193 | 0.275 |
| tr0018_00_ice | 123 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 143 | 97 | 0.192 | 0.241 |
| tr0019_00_combat | 143 | 155 | 153 | 155 | 152 | 148 | 149 | 258 | 216 | 165 | 168 | 148 | 149 | 160 | 112 | 0.185 | 0.278 |
| tr0020_00_ghost | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 126 | 100 | 0.209 | 0.240 |
| tr0021_00_dragon | 126 | 127 | 127 | 128 | 133 | 128 | 129 | 150 | 140 | 131 | 144 | 128 | 128 | 150 | 95 | 0.196 | 0.260 |
| tr0022_00_red | 107 | 108 | 108 | 109 | 109 | 113 | 116 | 109 | 109 | 109 | 108 | 110 | 119 | 103 | 102 | 0.159 | 0.243 |
| tr0023_00_green | 113 | 108 | 108 | 109 | 109 | 113 | 116 | 109 | 109 | 109 | 108 | 110 | 119 | 100 | 98 | 0.146 | 0.229 |
| tr0026_00_bugcatcher | 80 | 69 | 70 | 70 | 62 | 59 | 60 | 84 | 89 | 69 | 70 | 57 | 55 | 124 | 94 | 0.257 | 0.209 |
| tr0028_00_miniskirt | 114 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 146 | 97 | 0.212 | 0.261 |
| tr0031_00_karate | 125 | 136 | 134 | 135 | 133 | 126 | 121 | 218 | 174 | 139 | 149 | 133 | 115 | 167 | 105 | 0.220 | 0.275 |
| tr0033_00_woman | 116 | 122 | 122 | 124 | 124 | 124 | 123 | 113 | 122 | 116 | 134 | 125 | 125 | 134 | 97 | 0.190 | 0.255 |
| tr0034_00_boyscout | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 124 | 100 | 0.205 | 0.240 |

### A3. Skeleton vs `tr0001_00_hero` (70 body joints = 28 core + 30 finger + 12 face)

`local rot delta`: angle between the node rest quaternions of the same-named joint; `t dir delta`: angle between the joints' local offsets (bone direction); `bone length ratio`: |t| / |t_hero| over body joints with |t_hero| > 0.5.

| id | joints | shared names | body joints present | parent diffs (body) | local rot delta body max/mean deg (worst) | local t dir delta max deg (worst) | bone length ratio min-max (body) | extra joints (not in ref) |
|---|---|---|---|---|---|---|---|---|
| tr0001_00_hero | 103 | 103 | 70/70 | 0 | 0.0/0.0 (LLeg) | 0.0 (RLowerLipA) | 1.00-1.00 | 0:  |
| tr0002_00_heroine | 118 | 91 | 70/70 | 0 | 0.0/0.0 (LLeg) | 0.0 (RFingerE3) | 1.00-1.00 | 22: HairA1 HairA2 HairA3 HairB1 HairB2 HairB3 HairB4 LHairB2 LHairB3 LHairB4 RHairB2 RHairB3 RHairB4 Bag1 Bag2 Bag3 LBag1 LBag2 LBag3 RBag1 RBag2 RBag3 |
| tr0003_00_rival | 101 | 91 | 70/70 | 0 | 1.5/0.2 (LowerJaw) | 3.6 (LSideLip) | 0.98-1.05 | 9: Bag1 Bag2 Bag3 RBag1 RBag2 RBag3 LBag1 LBag2 LBag3 |
| tr0006_00_masaki | 93 | 90 | 70/70 | 0 | 16.7/1.8 (LShoulder) | 15.0 (UpperJaw) | 1.07-1.54 | 0:  |
| tr0007_00_fuji | 90 | 88 | 70/70 | 0 | 16.8/1.7 (LShoulder) | 11.4 (LowerJaw) | 0.79-1.35 | 0:  |
| tr0008_00_rock | 91 | 90 | 70/70 | 0 | 16.8/1.9 (LShoulder) | 8.7 (RToe) | 0.82-1.35 | 0:  |
| tr0009_00_water | 94 | 90 | 70/70 | 0 | 0.0/0.0 (LLeg) | 0.0 (RFingerE3) | 1.00-1.00 | 1: Hair |
| tr0010_00_volt | 91 | 90 | 70/70 | 0 | 17.2/1.9 (LShoulder) | 25.4 (UpperJaw) | 0.84-1.90 | 0:  |
| tr0011_00_grass | 123 | 87 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 29: LHair RHair LParts RParts Parts RPartsA LPartsA RPartsB1 RPartsB2 LPartsB1 LPartsB2 LSkirtA1 LSkirtA2 LSkirtA3 RSkirtA1 RSkirtA2 RSkirtA3 LSkirtB1 LSkirtB2 LSkirtB3 RSkirtB1 RSkirtB2 RSkirtB3 LSkirtC1 LSkirtC2 LSkirtC3 RSkirtC1 RSkirtC2 RSkirtC3 |
| tr0012_00_poison | 104 | 87 | 70/70 | 0 | 16.7/1.8 (LShoulder) | 15.0 (UpperJaw) | 1.09-1.54 | 14: LPartsA1 LPartsA2 LPartsA3 LPartsA4 LPartsA5 RPartsA1 RPartsA2 RPartsA3 RPartsA4 RPartsA5 LFeeler1 LFeeler2 RFeeler1 RFeeler2 |
| tr0013_00_esper | 109 | 88 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 15: LHair RHair Hair1 Hair2 Hair3 Hair4 Hair5 Hair6 Hair7 LSkirtA1 RSkirtA1 LSkirtB1 RSkirtB1 LSkirtC1 RSkirtC1 |
| tr0014_00_fire | 113 | 88 | 70/70 | 0 | 16.7/2.8 (LShoulder) | 6.9 (UpperJaw) | 0.94-1.54 | 17: PartsA PartsB LParts RParts Parts LSkirtA1 LSkirtA2 RSkirtA1 RSkirtA2 LSkirtB1 LSkirtB2 RSkirtB1 RSkirtB2 LSkirtC1 LSkirtC2 RSkirtC1 RSkirtC2 |
| tr0015_00_rocketboss | 91 | 88 | 70/70 | 0 | 17.0/2.0 (RShoulder) | 24.6 (UpperJaw) | 0.86-1.94 | 0:  |
| tr0016_00_musashi | 107 | 90 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 15: Hair1 Hair2 Hair3 Hair4 Hair5 Hair6 Hair7 Hair8 Hair9 LSkirtA1 RSkirtA1 LSkirtB1 RSkirtB1 LSkirtC1 RSkirtC1 |
| tr0017_00_kojiro | 97 | 86 | 70/70 | 0 | 16.7/1.8 (LShoulder) | 15.0 (UpperJaw) | 1.07-1.54 | 4: Hair LHair RHair Parts |
| tr0018_00_ice | 121 | 91 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 21: HairC HairD1 HairD2 HairD3 PartsA LHair1 LHair2 RHair1 RHair2 LSkirtA1 LSkirtA2 RSkirtA1 RSkirtA2 LSkirtB1 LSkirtB2 RSkirtB1 RSkirtB2 LSkirtC1 LSkirtC2 RSkirtC1 RSkirtC2 |
| tr0019_00_combat | 107 | 88 | 70/70 | 0 | 16.0/2.0 (LShoulder) | 32.2 (UpperJaw) | 0.84-2.21 | 13: Hair1 Hair2 Parts PartsA PartsB PartsC PartsD LParts RParts LFeelerA LFeelerB RFeelerA RFeelerB |
| tr0020_00_ghost | 149 | 89 | 70/70 | 0 | 3.2/0.1 (LowerJaw) | 9.6 (LSideLip) | 1.00-1.02 | 46: LHairA1 LHairA2 LHairB RHairA1 RHairA2 RHairB LFeelerB1 LFeelerB2 LFeelerA1 LFeelerA2 Parts RFeelerB1 RFeelerB2 RFeelerA1 RFeelerA2 Parts1 Parts2 LFeeler1 LFeeler2 RFeeler1 RFeeler2 Feeler LPartsA LPartsB1 LPartsB2 RPartsA RPartsB1 RPartsB2 LSkirtA1 LSkirtA2 LSkirtA3 LSkirtB1 LSkirtB2 LSkirtB3 LSkirtC1 LSkirtC2 LSkirtC3 RSkirtA1 RSkirtA2 RSkirtA3 RSkirtB1 RSkirtB2 RSkirtB3 RSkirtC1 RSkirtC2 RSkirtC3 |
| tr0021_00_dragon | 121 | 90 | 70/70 | 0 | 16.7/1.9 (LShoulder) | 13.9 (LSideLip) | 0.95-1.54 | 28: Parts1 Parts2 Parts3 Parts4 LParts1 LParts2 LParts3 LParts4 RParts1 RParts2 RParts3 RParts4 LPartsA1 LPartsA2 LPartsA3 LPartsA4 RPartsA1 RPartsA2 RPartsA3 RPartsA4 LPartsB1 LPartsB2 LPartsB3 LPartsB4 RPartsB1 RPartsB2 RPartsB3 RPartsB4 |
| tr0022_00_red | 107 | 91 | 70/70 | 0 | 0.5/0.1 (RLeg) | 11.5 (RThigh) | 0.88-1.19 | 14: Hat1 Bag1 Bag2 Bag3 LBag1 LBag2 LBag3 RBag1 RBag2 RBag3 LParts1 RParts1 LSkirt1 RSkirt1 |
| tr0023_00_green | 110 | 102 | 70/70 | 0 | 0.5/0.0 (RLeg) | 11.5 (RThigh) | 0.88-1.19 | 7: HairC HairD HairE Parts1 Parts2 Parts3 Parts4 |
| tr0026_00_bugcatcher | 101 | 90 | 70/70 | 0 | 14.7/1.3 (LShoulder) | 8.4 (LSideLip) | 0.53-1.22 | 6: Bag1 Bag2 Bag3 Parts1 Parts2 Parts3 |
| tr0028_00_miniskirt | 110 | 88 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 20: LHairA1 LHairA2 RHairA1 RHairA2 LHairB1 LHairB2 RHairB1 RHairB2 LSkirtA1 LSkirtA2 RSkirtA1 RSkirtA2 LSkirtB1 LSkirtB2 RSkirtB1 RSkirtB2 LSkirtC1 LSkirtC2 RSkirtC1 RSkirtC2 |
| tr0031_00_karate | 96 | 87 | 70/70 | 0 | 17.2/1.9 (LShoulder) | 36.6 (UpperJaw) | 0.93-1.90 | 4: LParts1 LParts2 RParts1 RParts2 |
| tr0033_00_woman | 108 | 91 | 70/70 | 0 | 16.9/1.7 (LShoulder) | 23.3 (UpperJaw) | 0.72-1.35 | 14: HairA1 HairA2 HairC1 HairC2 HairC3 Bag1 Bag2 Bag3 LSkirtA1 RSkirtA1 LSkirtB1 RSkirtB1 LSkirtC1 RSkirtC1 |
| tr0034_00_boyscout | 93 | 89 | 70/70 | 0 | 1.5/0.0 (LowerJaw) | 7.6 (LSideLip) | 0.96-1.00 | 1: Parts |

### A4. Local rest-rotation delta vs hero per core joint (degrees)

| id | Origin | Waist | Hips | Spine1 | Spine2 | Spine3 | Neck | Head | LShoulder | LArm | LArmEX | LForeArm | LForeArmEX | LHand | RShoulder | RArm | RArmEX | RForeArm | RForeArmEX | RHand | LThigh | LLeg | LFoot | LToe | RThigh | RLeg | RFoot | RToe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tr0001_00_hero | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0002_00_heroine | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0003_00_rival | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0006_00_masaki | 0 | 0 | 0 | 0 | 5 | 10 | 9 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0007_00_fuji | 0 | 0 | 0 | 0 | 5 | 9 | 3 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0008_00_rock | 0 | 0 | 0 | 0 | 5 | 9 | 3 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0009_00_water | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0010_00_volt | 0 | 0 | 0 | 0 | 5 | 12 | 10 | 4 | 17 | 13 | 0 | 2 | 2 | 2 | 17 | 13 | 0 | 2 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0011_00_grass | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0012_00_poison | 0 | 0 | 0 | 0 | 5 | 10 | 9 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0013_00_esper | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0014_00_fire | 0 | 0 | 0 | 0 | 5 | 10 | 9 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0015_00_rocketboss | 0 | 0 | 0 | 0 | 5 | 12 | 10 | 4 | 17 | 13 | 0 | 2 | 2 | 2 | 17 | 13 | 0 | 2 | 2 | 2 | 0 | 2 | 2 | 0 | 0 | 2 | 2 | 0 |
| tr0016_00_musashi | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0017_00_kojiro | 0 | 0 | 0 | 0 | 5 | 10 | 9 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0018_00_ice | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0019_00_combat | 0 | 0 | 0 | 0 | 5 | 12 | 10 | 4 | 16 | 11 | 0 | 2 | 2 | 2 | 16 | 11 | 0 | 2 | 2 | 2 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0020_00_ghost | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0021_00_dragon | 0 | 0 | 0 | 0 | 5 | 10 | 9 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 17 | 14 | 0 | 4 | 4 | 4 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0022_00_red | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0023_00_green | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0026_00_bugcatcher | 0 | 0 | 0 | 0 | 5 | 8 | 4 | 1 | 15 | 13 | 0 | 0 | 0 | 0 | 15 | 13 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0028_00_miniskirt | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0031_00_karate | 0 | 0 | 0 | 0 | 5 | 12 | 10 | 4 | 17 | 13 | 0 | 2 | 2 | 2 | 17 | 13 | 0 | 2 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tr0033_00_woman | 0 | 0 | 0 | 0 | 5 | 9 | 5 | 1 | 17 | 14 | 0 | 3 | 3 | 3 | 17 | 14 | 0 | 3 | 3 | 3 | 0 | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| tr0034_00_boyscout | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

World-space rest orientation deltas (not tabled) are 0 deg everywhere except Spine2 5, Spine3 2-7, Neck 1-4, L/RShoulder 11-14 and L/RForeArm 2-4 on the adult and child templates: posture, not axis convention (L/RArm world delta is 0 on every body).


### A5. Every primitive: slot, material, texture, tris, height band, weights

`regions` = body areas with >= 1 % of the weight; `top` = the four heaviest joints (% of all weight); `extra` = non-body bones it needs (chains: `#` = numbered); `RIGID(x)` = >= 99 % on one joint. Slot = mesh name minus `trNNNN_NN_` and `Skin`.

| model | slot | material | texture (px) | tris | Y band | regions | top weights % | extra bones | note |
|---|---|---|---|---|---|---|---|---|---|
| tr0001_00 hero | bag | bag | bag_col_99 (512x512) | 922 | 58-95 |  | BagB3 30, BagA2 28, BagA3 27, BagB4 6 | BagB# BagA# |  |
| tr0001_00 hero | bottoms | bottoms | bottoms_col_99 (512x512) | 554 | 27-55 | hips+thigh+shin | Hips 30, LThigh 27, RThigh 27, LLeg 8 |  |  |
| tr0001_00 hero | cap | cap | cap_col_99 (512x512) | 460 | 111-137 | head | Head 100 |  | RIGID(Head) |
| tr0001_00 hero | face | skin | skin_col_99 (512x1024) | 592 | 96-117 | head+neck | Head 78, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0001_00 hero | face | Leye | eye_col_99 (1024x1024) | 79 | 104-122 | head | Head 100 |  | RIGID(Head) |
| tr0001_00 hero | face | Reye | eye_col_99 (1024x1024) | 79 | 104-122 | head | Head 100 |  | RIGID(Head) |
| tr0001_00 hero | hair | hair | hair_col_99 (512x512) | 717 | 99-126 | head | Head 89, HairA 5, HairB 5, Neck 1 | HairA HairB |  |
| tr0001_00 hero | mouth | skin | skin_col_99 (512x1024) | 152 | 100-102 | head | LowerJaw 43, UpperJaw 38, UpperLip 4, LowerLip 4 |  |  |
| tr0001_00 hero | shoes | shoes | shoes_col_99 (256x256) | 552 | -0-11 | foot+shin | LFoot 34, RFoot 34, LLeg 8, RLeg 8 |  |  |
| tr0001_00 hero | skin | skin | skin_col_99 (512x1024) | 1994 | 6-101 | hand+shin+forearm+torso+upperarm+neck+thigh | LHand 5, RHand 5, LLeg 5, RLeg 5 |  |  |
| tr0001_00 hero | tooth | skin | skin_col_99 (512x1024) | 120 | 100-103 | head | UpperTeeth 34, LowerTeeth 34, UpperJaw 16, LowerJaw 16 |  |  |
| tr0001_00 hero | tops | tops | tops_col_99 (512x512) | 778 | 55-97 | torso+hips+upperarm | Spine3 32, Spine1 11, Hips 10, Spine2 9 |  |  |
| tr0002_00 heroine | bag | bag | bag_col_99 (512x512) | 1106 | 56-94 |  | Bag3 32, Bag2 27, Bag1 14, LBag2 5 | Bag# LBag# RBag# |  |
| tr0002_00 heroine | bottoms | bottoms | bottoms_col_99 (512x512) | 386 | 45-60 | hips+thigh+torso | Hips 61, LThigh 19, RThigh 17, Spine1 2 |  |  |
| tr0002_00 heroine | cap | cap | cap_col_99 (512x512) | 444 | 111-137 | head | Head 100 |  | RIGID(Head) |
| tr0002_00 heroine | face | skin | skin_col_99 (512x1024) | 564 | 96-122 | head+neck | Head 76, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0002_00 heroine | face | Reye | eye_col_99 (1024x1024) | 70 | 104-118 | head | Head 100 |  | RIGID(Head) |
| tr0002_00 heroine | face | Leye | eye_col_99 (1024x1024) | 79 | 104-120 | head | Head 100 |  | RIGID(Head) |
| tr0002_00 heroine | hair1 | hair | hair_col_99 (512x512) | 831 | 94-127 | head+neck | Head 73, HairA3 14, HairA2 5, HairA1 5 | HairA# |  |
| tr0002_00 heroine | hair2 | hair | hair_col_99 (512x512) | 1088 | 94-121 | head | HairB4 23, HairB1 13, HairB3 9, LHairB4 9 | HairB# LHairB# RHairB# |  |
| tr0002_00 heroine | hand | skin | skin_col_99 (512x1024) | 1608 | 82-91 | hand+forearm+upperarm | LHand 7, RHand 7, LForeArm 4, RForeArm 4 |  |  |
| tr0002_00 heroine | leg | skin | skin_col_99 (512x1024) | 368 | 6-49 | shin+thigh+foot+hips | LLeg 28, RLeg 28, LThigh 17, RThigh 17 |  |  |
| tr0002_00 heroine | mouth | skin | skin_col_99 (512x1024) | 152 | 100-102 | head | LowerJaw 43, UpperJaw 38, UpperLip 4, LowerLip 4 |  |  |
| tr0002_00 heroine | neck | skin | skin_col_99 (512x1024) | 106 | 89-101 | torso+neck+head+upperarm | Spine3 48, Neck 26, Head 15, RShoulder 6 |  |  |
| tr0002_00 heroine | shoes | shoes | shoes_col_99 (256x256) | 528 | -0-11 | foot+shin | LFoot 35, RFoot 35, LToe 8, RToe 8 |  |  |
| tr0002_00 heroine | tooth | skin | skin_col_99 (512x1024) | 120 | 100-103 | head | UpperTeeth 34, LowerTeeth 34, UpperJaw 16, LowerJaw 16 |  |  |
| tr0002_00 heroine | tops | tops | tops_col_99 (512x512) | 614 | 59-93 | torso+upperarm+hips | Spine3 25, Spine1 12, LShoulder 11, RShoulder 11 |  |  |
| tr0003_00 rival | bag | bag | bag_col (512x512) | 824 | 60-94 |  | Bag3 38, Bag1 17, Bag2 15, LBag2 6 | Bag# LBag# RBag# |  |
| tr0003_00 rival | body | body | body_col (1024x1024) | 1538 | 6-98 | hips+torso+shin+thigh+upperarm+neck+foot | Hips 16, Spine3 14, LLeg 10, RLeg 10 |  |  |
| tr0003_00 rival | face | skin | skin_col (512x1024) | 688 | 96-126 | head | Head 82, RSideLip 4, LSideLip 4, LowerLip 3 |  |  |
| tr0003_00 rival | face | eye | eye_col (1024x1024) | 228 | 101-117 | head | Head 100, LSideLip 0 |  | RIGID(Head) |
| tr0003_00 rival | hair | hair | hair_col (512x512) | 1582 | 99-142 | head | Head 86, HairA 14, Neck 1 | HairA |  |
| tr0003_00 rival | mouth | skin | skin_col (512x1024) | 152 | 100-103 | head | LowerJaw 48, UpperJaw 27, LSideLip 6, RSideLip 6 |  |  |
| tr0003_00 rival | shoes | body | body_col (1024x1024) | 548 | -0-11 | foot+shin | LFoot 36, RFoot 36, RToe 8, LToe 8 |  |  |
| tr0003_00 rival | skin | skin | skin_col (512x1024) | 1632 | 82-101 | hand+forearm+upperarm+neck | RHand 7, LHand 7, RForeArm 4, LForeArm 4 |  |  |
| tr0003_00 rival | tooth | skin | skin_col (512x1024) | 120 | 100-103 | head | UpperTeeth 27, UpperJaw 26, LowerJaw 24, LowerTeeth 23 |  |  |
| tr0006_00 masaki | body | skin | skin_col (512x1024) | 1948 | 103-129 | hand+forearm+upperarm+torso+neck | LHand 7, RHand 7, LForeArm 5, RForeArm 5 |  |  |
| tr0006_00 masaki | bottoms | body | body_col (1024x1024) | 828 | 9-83 | hips+thigh+shin+torso+foot | Hips 32, RThigh 14, LThigh 14, LLeg 14 |  |  |
| tr0006_00 masaki | face | skin | skin_col (512x1024) | 712 | 122-152 | head+neck | Head 84, LSideLip 3, RSideLip 3, LowerLip 2 |  |  |
| tr0006_00 masaki | face | eye | eye_col (1024x1024) | 210 | 134-147 | head | Head 100 |  | RIGID(Head) |
| tr0006_00 masaki | hair | hair | hair_col (512x512) | 2522 | 127-167 | head | Head 100 |  | RIGID(Head) |
| tr0006_00 masaki | mouth | skin | skin_col (512x1024) | 152 | 126-130 | head | Head 44, LowerJaw 28, LSideLip 6, RSideLip 6 |  |  |
| tr0006_00 masaki | pen | body | body_col (1024x1024) | 104 | 105-110 | torso+upperarm | Spine3 58, LShoulder 24, Spine2 17, Spine1 2 |  |  |
| tr0006_00 masaki | pocket | body | body_col (1024x1024) | 194 | 98-108 | torso+upperarm | Spine3 49, Spine2 34, Spine1 9, LShoulder 8 |  |  |
| tr0006_00 masaki | shoes | body | body_col (1024x1024) | 420 | -0-12 | foot+shin | LFoot 29, RFoot 29, LToe 15, RToe 15 |  |  |
| tr0006_00 masaki | tooth | skin | skin_col (512x1024) | 120 | 126-130 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0006_00 masaki | tops | body | body_col (1024x1024) | 782 | 83-124 | torso+upperarm+neck+hips | Spine3 26, Spine2 13, Spine1 11, LArm 10 |  |  |
| tr0007_00 fuji | face | skin | skin_col (512x1024) | 1118 | 117-156 | head | Head 89, LSideLip 2, RSideLip 2, LowerLip 2 |  |  |
| tr0007_00 fuji | face | eye | eye_col (1024x1024) | 236 | 127-141 | head | Head 100, LSideLip 0, RSideLip 0 |  | RIGID(Head) |
| tr0007_00 fuji | mouth | skin | skin_col (512x1024) | 148 | 121-124 | head | LowerJaw 33, Head 24, UpperJaw 19, UpperLip 6 |  |  |
| tr0007_00 fuji | pant | body | body_col (1024x1024) | 652 | 7-73 | hips+thigh+shin+foot+torso | Hips 29, RThigh 17, LThigh 17, LLeg 15 |  |  |
| tr0007_00 fuji | shoes | body | body_col (1024x1024) | 480 | -0-14 | foot+shin | LFoot 28, RFoot 28, LToe 11, RToe 11 |  |  |
| tr0007_00 fuji | skin | skin | skin_col (512x1024) | 1926 | 100-124 | hand+forearm+upperarm+torso+neck | LHand 7, RHand 7, LForeArm 5, RForeArm 5 |  |  |
| tr0007_00 fuji | skirt | body | body_col (1024x1024) | 1004 | 67-119 | torso+hips+upperarm+neck | Spine3 22, Hips 18, Spine1 10, LShoulder 9 |  |  |
| tr0007_00 fuji | tooth | skin | skin_col (512x1024) | 120 | 121-125 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0008_00 rock | body | skin | skin_col (512x1024) | 1946 | 100-126 | hand+forearm+upperarm+torso+neck | LHand 6, RHand 6, LForeArm 5, RForeArm 5 |  |  |
| tr0008_00 rock | bottoms | body | body_col (1024x1024) | 736 | 7-69 | hips+thigh+shin+foot | Hips 26, LThigh 17, RThigh 17, LLeg 17 |  |  |
| tr0008_00 rock | face | skin | skin_col (512x1024) | 694 | 118-148 | head | Head 83, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0008_00 rock | face | eye | eye_col (1024x1024) | 242 | 127-139 | head | Head 99, LSideLip 0, RSideLip 0, LUpperLipA 0 |  | RIGID(Head) |
| tr0008_00 rock | hair | hair | hair_col (512x512) | 592 | 121-161 | head+neck | Head 96, Neck 4, Spine3 0 |  |  |
| tr0008_00 rock | mouth | skin | skin_col (512x1024) | 148 | 123-126 | head | Head 45, LowerJaw 29, LSideLip 6, RSideLip 6 |  |  |
| tr0008_00 rock | shoes | body | body_col (1024x1024) | 620 | -0-15 | foot+shin | LFoot 25, RFoot 25, LToe 13, RToe 13 |  |  |
| tr0008_00 rock | tooth | skin | skin_col (512x1024) | 120 | 123-127 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0008_00 rock | tops | body | body_col (1024x1024) | 758 | 65-122 | torso+hips+upperarm+neck | Spine3 28, Hips 13, Spine2 11, LShoulder 9 |  |  |
| tr0009_00 water | bottoms | body | body_col (1024x1024) | 520 | 45-63 | hips+thigh+torso | Hips 54, LThigh 18, RThigh 18, Spine1 10 |  |  |
| tr0009_00 water | face | skin | skin_col (512x1024) | 595 | 96-123 | head+neck | Head 78, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0009_00 water | face | eye | eye_col (1024x1024) | 160 | 104-120 | head | Head 100 |  | RIGID(Head) |
| tr0009_00 water | hair1 | hair | hair_col (512x512) | 1916 | 98-137 | head+neck | Head 96, Neck 4 |  |  |
| tr0009_00 water | hair2 | hair | hair_col (512x512) | 526 | 121-140 | head | Hair 73, Head 27 | Hair |  |
| tr0009_00 water | leg | skin | skin_col (512x1024) | 408 | 6-47 | shin+thigh+foot+hips | LLeg 25, RLeg 25, LThigh 20, RThigh 20 |  |  |
| tr0009_00 water | mouth | skin | skin_col (512x1024) | 152 | 100-102 | head | LowerJaw 42, UpperJaw 38, UpperLip 4, LSideLip 4 |  |  |
| tr0009_00 water | shoes | body | body_col (1024x1024) | 688 | -0-12 | foot+shin | LFoot 34, RFoot 32, LToe 9, RToe 9 |  |  |
| tr0009_00 water | skin | skin | skin_col (512x1024) | 2130 | 61-101 | torso+hand+forearm+upperarm+neck+hips | Spine3 8, LHand 5, RHand 5, Spine1 3 |  |  |
| tr0009_00 water | tooth | skin | skin_col (512x1024) | 120 | 100-102 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0009_00 water | tops | body | body_col (1024x1024) | 496 | 71-93 | torso+upperarm | Spine3 49, Spine2 33, Spine1 12, LShoulder 3 |  |  |
| tr0010_00 volt | ball | ball | ball_col (128x256) | 448 | 81-88 | torso+hips | Spine1 58, Spine2 38, Hips 5 |  |  |
| tr0010_00 volt | bottoms | body | body_col (1024x1024) | 1512 | -0-71 | shin+foot+thigh+hips | LLeg 24, RLeg 24, LFoot 9, RFoot 9 |  |  |
| tr0010_00 volt | face | skin | skin_col (512x1024) | 752 | 129-158 | head+neck | Head 81, LSideLip 4, RSideLip 4, LowerLip 2 |  |  |
| tr0010_00 volt | face | eye | eye_col (1024x1024) | 158 | 143-154 | head | Head 100 |  | RIGID(Head) |
| tr0010_00 volt | hair | hair | hair_col (512x512) | 596 | 137-174 | head | Head 99, Neck 1 |  | RIGID(Head) |
| tr0010_00 volt | mouth | skin | skin_col (512x1024) | 152 | 134-137 | head | Head 32, LowerJaw 29, LSideLip 8, RSideLip 8 |  |  |
| tr0010_00 volt | skin | skin | skin_col (512x1024) | 1354 | 107-139 | forearm+hand+upperarm+torso+head+neck | LForeArm 6, RForeArm 6, LFingerA3 5, RFingerA3 5 |  |  |
| tr0010_00 volt | tooth | skin | skin_col (512x1024) | 120 | 133-141 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 17 |  |  |
| tr0010_00 volt | tops | body | body_col (1024x1024) | 2362 | 65-136 | torso+upperarm+hips+hand+forearm+neck | Spine1 11, Spine3 10, Spine2 8, LArm 6 |  |  |
| tr0011_00 grass | base | skin | skin_col (512x1024) | 1674 | 100-124 | hand+torso+forearm+neck+head | LHand 7, RHand 7, LFingerA3 4, RFingerA3 4 |  |  |
| tr0011_00 grass | cloth | body | body_col (1024x1024) | 1108 | 83-118 | torso+forearm+upperarm | Spine3 23, Spine2 12, LForeArm 10, RForeArm 10 | RParts LParts |  |
| tr0011_00 grass | face | skin | skin_col (512x1024) | 746 | 118-145 | head | Head 73, LSideLip 5, RSideLip 5, UpperLip 4 |  |  |
| tr0011_00 grass | face | eye | eye_col (1024x1024) | 246 | 126-141 | head | Head 100 |  | RIGID(Head) |
| tr0011_00 grass | hair | hair | hair_col (512x512) | 1388 | 116-158 | head | Head 74, LHair 13, RHair 13, Neck 0 | LHair RHair |  |
| tr0011_00 grass | leg | skin | skin_col (512x1024) | 364 | 14-61 | shin+thigh+hips | LLeg 29, RLeg 29, LThigh 19, RThigh 19 |  |  |
| tr0011_00 grass | leg | body | body_col (1024x1024) | 568 | -0-14 | foot+shin | LFoot 24, RFoot 24, LToe 21, RToe 21 |  |  |
| tr0011_00 grass | lowerribon | body | body_col (1024x1024) | 296 | 61-91 |  | Parts 35, RPartsB2 18, LPartsB2 18, RPartsB1 15 | Parts RPartsB# LPartsB# |  |
| tr0011_00 grass | mouth | skin | skin_col (512x1024) | 152 | 121-124 | head | Head 44, LowerJaw 22, LSideLip 7, RSideLip 7 |  |  |
| tr0011_00 grass | skirtback | body | body_col (1024x1024) | 416 | 11-52 |  | RSkirtC3 14, LSkirtA3 14, LSkirtC3 14, RSkirtA3 14 | RSkirtC# LSkirtA# LSkirtC# RSkirtA# RSkirtB# LSkirtB# |  |
| tr0011_00 grass | skirt | body | body_col (1024x1024) | 620 | 11-83 | torso+hips | RSkirtC3 12, LSkirtC3 11, LSkirtA3 11, RSkirtA3 11 | RSkirtC# LSkirtC# LSkirtA# RSkirtA# RSkirtB# LSkirtB# |  |
| tr0011_00 grass | tooth | skin | skin_col (512x1024) | 120 | 121-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0011_00 grass | upperribon | body | body_col (1024x1024) | 340 | 79-102 |  | Parts 47, LPartsA 27, RPartsA 26 | Parts LPartsA RPartsA |  |
| tr0012_00 poison | body | body | body_col (1024x1024) | 1950 | 60-120 | hips+forearm+torso+hand+upperarm | Hips 13, RForeArm 8, LForeArm 7, Spine3 7 | LFeeler# RFeeler# |  |
| tr0012_00 poison | bottoms | body | body_col (1024x1024) | 1608 | -0-76 | shin+hips+foot+thigh | LLeg 17, RLeg 17, Hips 14, LFoot 11 |  |  |
| tr0012_00 poison | facecloth | body | body_col (1024x1024) | 430 | 121-137 | head+neck | Head 84, LowerJaw 11, Neck 5, UpperJaw 0 |  |  |
| tr0012_00 poison | face | eye | eye_col (1024x1024) | 242 | 133-148 | head | Head 100 |  | RIGID(Head) |
| tr0012_00 poison | face | skin | skin_col (512x1024) | 234 | 128-153 | head | Head 100 |  | RIGID(Head) |
| tr0012_00 poison | hair | hair | hair_col (512x512) | 1552 | 127-167 | head | Head 99, Neck 0, Spine3 0 |  | RIGID(Head) |
| tr0012_00 poison | neck | body | body_col (1024x1024) | 726 | 110-127 | torso+neck+head+upperarm | Spine3 32, Neck 8, LPartsA2 8, RPartsA2 8 | LPartsA# RPartsA# |  |
| tr0012_00 poison | skin | skin | skin_col (512x1024) | 1150 | 103-118 | forearm+hand | LForeArm 7, RForeArm 7, LFingerA3 5, RFingerA3 5 |  |  |
| tr0013_00 esper | base | skin | skin_col (512x1024) | 1712 | 100-124 | hand+forearm+neck+head | LHand 7, RHand 7, LForeArm 5, RForeArm 5 |  |  |
| tr0013_00 esper | base | body | body_col (1024x1024) | 1336 | 4-113 | hips+thigh+shin+upperarm+hand+torso+foot+forearm | Hips 12, LThigh 9, RThigh 9, LLeg 9 |  |  |
| tr0013_00 esper | body | body | body_col (1024x1024) | 838 | 55-120 | torso+neck+hips+upperarm | Spine3 23, Spine2 21, Spine1 20, Neck 7 | LSkirtC# RSkirtC# LSkirtA# RSkirtA# LSkirtB# RSkirtB# |  |
| tr0013_00 esper | boot | body | body_col (1024x1024) | 732 | -0-19 | shin+foot | LLeg 30, RLeg 30, LFoot 14, RFoot 14 |  |  |
| tr0013_00 esper | face | skin | skin_col (512x1024) | 590 | 118-135 | head+neck | Head 76, LSideLip 4, RSideLip 4, LowerJaw 3 |  |  |
| tr0013_00 esper | face | eye | eye_col (1024x1024) | 358 | 126-146 | head | Head 100 |  | RIGID(Head) |
| tr0013_00 esper | fronthair | hair | hair_col (512x512) | 444 | 132-156 | head | Head 74, HairA 10, LHair 8, RHair 8 | HairA LHair RHair |  |
| tr0013_00 esper | hair | hair | hair_col (512x512) | 1224 | 1-157 | head | Head 45, Hair6 10, Hair3 10, Hair4 9 | Hair# |  |
| tr0013_00 esper | mouth | skin | skin_col (512x1024) | 152 | 121-124 | head | Head 41, LowerJaw 22, LSideLip 8, RSideLip 8 |  |  |
| tr0013_00 esper | part | body | body_col (1024x1024) | 384 | 81-119 | torso+neck+hips+head | Spine1 34, Spine2 30, Neck 20, Spine3 7 | RSkirtC# |  |
| tr0013_00 esper | skirt | body | body_col (1024x1024) | 132 | 55-74 | hips+torso | LSkirtC1 17, RSkirtC1 17, LSkirtA1 16, RSkirtA1 16 | LSkirtC# RSkirtC# LSkirtA# RSkirtA# LSkirtB# RSkirtB# |  |
| tr0013_00 esper | tooth | skin | skin_col (512x1024) | 120 | 122-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0014_00 fire | body | skin | skin_col (512x1024) | 1600 | 103-130 | hand+forearm+torso+neck+head | LHand 8, RHand 8, LFingerA3 4, RFingerA3 4 |  |  |
| tr0014_00 fire | bottoms | body | body_col (1024x1024) | 788 | 8-77 | hips+thigh+shin+foot | Hips 34, RThigh 14, LThigh 14, LLeg 14 |  |  |
| tr0014_00 fire | coatIn | body | body_col (1024x1024) | 484 | 37-102 | torso | Spine2 16, Spine1 14, LSkirtB1 8, RSkirtB1 8 | LSkirtB# RSkirtB# LSkirtC# RSkirtC# LSkirtA# RSkirtA# |  |
| tr0014_00 fire | coat | body | body_col (1024x1024) | 1594 | 37-123 | torso+forearm+upperarm | Spine3 14, Spine2 11, LForeArm 8, RForeArm 8 | LSkirtA# RSkirtA# LSkirtB# RSkirtB# LSkirtC# RSkirtC# |  |
| tr0014_00 fire | glasses | eye | eye_col (1024x1024) | 28 | 136-143 |  | PartsA 100 | PartsA | RIGID(PartsA) |
| tr0014_00 fire | glasses | body | body_col (1024x1024) | 408 | 135-144 | head | PartsA 90, Head 10 | PartsA |  |
| tr0014_00 fire | head | skin | skin_col (512x1024) | 1038 | 121-160 | head+neck | Head 88, LSideLip 2, RSideLip 2, Neck 2 |  |  |
| tr0014_00 fire | head | eye | eye_col (1024x1024) | 308 | 131-160 | head | Head 99, UpperLip 1, LUpperLipA 0, RUpperLipA 0 |  |  |
| tr0014_00 fire | moustache | body | body_col (1024x1024) | 316 | 124-132 | head | PartsB 36, LParts 30, RParts 30, Head 4 | PartsB LParts RParts |  |
| tr0014_00 fire | mouth | skin | skin_col (512x1024) | 156 | 127-131 | head | Head 27, LowerJaw 27, UpperJaw 16, LSideLip 7 |  |  |
| tr0014_00 fire | pocket | body | body_col (1024x1024) | 127 | 91-105 | torso+upperarm | Spine2 39, Spine3 31, Spine1 16, LShoulder 12 | LSkirtA# LSkirtB# |  |
| tr0014_00 fire | shoes | body | body_col (1024x1024) | 548 | -0-15 | foot+shin | LFoot 33, RFoot 33, LToe 11, RToe 11 |  |  |
| tr0014_00 fire | tie | body | body_col (1024x1024) | 342 | 76-118 | torso | Parts 41, Spine3 27, Spine2 17, Spine1 12 | Parts |  |
| tr0014_00 fire | tooth | skin | skin_col (512x1024) | 120 | 127-131 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0014_00 fire | tops | body | body_col (1024x1024) | 454 | 76-126 | torso+hips+neck+upperarm | Spine3 28, Hips 21, Spine2 17, Spine1 15 |  |  |
| tr0015_00 rocketboss | body | body | body_col (1024x1024) | 2924 | -0-148 | torso+hips+foot+forearm+thigh+shin+upperarm+neck | Spine3 12, Hips 10, LFoot 8, RFoot 8 |  |  |
| tr0015_00 rocketboss | face | skin | skin_col (512x1024) | 734 | 143-174 | head+neck | Head 84, RSideLip 3, LSideLip 3, LowerLip 2 |  |  |
| tr0015_00 rocketboss | face | eye | eye_col (1024x1024) | 186 | 148-167 | head | Head 97, RSideLip 2, LSideLip 1, LowerJaw 0 |  |  |
| tr0015_00 rocketboss | hair | hair | hair_col (512x512) | 530 | 149-182 | head | Head 99, Neck 1, Spine3 0 |  | RIGID(Head) |
| tr0015_00 rocketboss | mouth | skin | skin_col (512x1024) | 156 | 147-151 | head | Head 43, LowerJaw 28, RSideLip 7, LSideLip 7 |  |  |
| tr0015_00 rocketboss | ring00 | body | body_col (1024x1024) | 124 | 127-132 | hand | LFingerC1 100 |  | RIGID(LFingerC1) |
| tr0015_00 rocketboss | ring01 | body | body_col (1024x1024) | 32 | 127-131 | hand | LFingerD1 100 |  | RIGID(LFingerD1) |
| tr0015_00 rocketboss | skin | skin | skin_col (512x1024) | 1516 | 117-150 | hand+forearm+neck+head | LHand 8, RHand 8, LFingerA3 4, RFingerA3 4 |  |  |
| tr0015_00 rocketboss | tooth | skin | skin_col (512x1024) | 120 | 147-151 | head | UpperTeeth 30, LowerTeeth 29, UpperJaw 21, LowerJaw 19 |  |  |
| tr0016_00 musashi | body | skin | skin_col (512x1024) | 334 | 49-124 | thigh+torso+hips+neck+head | RThigh 19, LThigh 19, Spine1 19, Spine2 15 |  |  |
| tr0016_00 musashi | bottoms | body | body_col (1024x1024) | 366 | 56-79 | torso+hips+thigh | Spine1 13, LSkirtC1 13, RSkirtC1 13, LSkirtA1 11 | LSkirtC# RSkirtC# LSkirtA# RSkirtA# RSkirtB# LSkirtB# |  |
| tr0016_00 musashi | earring | body | body_col (1024x1024) | 200 | 124-128 | head | Head 100 |  | RIGID(Head) |
| tr0016_00 musashi | face | skin | skin_col (512x1024) | 696 | 118-146 | head+neck | Head 81, LSideLip 4, RSideLip 4, LowerJaw 3 |  |  |
| tr0016_00 musashi | face | eye | eye_col (1024x1024) | 240 | 126-141 | head | Head 100, LSideLip 0, RSideLip 0, LUpperLipA 0 |  | RIGID(Head) |
| tr0016_00 musashi | hair | hair | hair_col (512x512) | 1986 | 47-158 | head | Hair9 33, Head 27, Hair7 6, Hair6 6 | Hair# |  |
| tr0016_00 musashi | mouth | skin | skin_col (512x1024) | 152 | 121-124 | head | Head 41, LowerJaw 21, LSideLip 9, RSideLip 9 |  |  |
| tr0016_00 musashi | shoes | body | body_col (1024x1024) | 740 | -0-49 | foot+shin+thigh | LFoot 16, RFoot 16, LLeg 16, RLeg 16 |  |  |
| tr0016_00 musashi | tooth | skin | skin_col (512x1024) | 120 | 122-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0016_00 musashi | tops | body | body_col (1024x1024) | 2846 | 91-119 | torso+upperarm+hand+forearm+neck | Spine3 11, Spine2 8, LArm 6, RArm 6 |  |  |
| tr0017_00 kojiro | body1 | body | body_col (1024x1024) | 2668 | 88-124 | torso+forearm+hand+upperarm+neck | Spine3 8, Spine2 7, Spine1 5, LForeArm 5 |  |  |
| tr0017_00 kojiro | body2 | body | body_col (1024x1024) | 1356 | -0-100 | hips+shin+thigh+torso+foot | Hips 23, LLeg 11, RLeg 11, LThigh 10 |  |  |
| tr0017_00 kojiro | face | skin | skin_col (512x1024) | 688 | 122-151 | head+neck | Head 84, LSideLip 3, RSideLip 3, LowerLip 2 |  |  |
| tr0017_00 kojiro | face | eye | eye_col (1024x1024) | 278 | 133-147 | head | Head 100 |  | RIGID(Head) |
| tr0017_00 kojiro | hair1 | hair | hair_col (512x512) | 1432 | 122-163 | head | Head 85, RHair 8, LHair 8, Neck 0 | RHair LHair |  |
| tr0017_00 kojiro | hair2 | hair | hair_col (512x512) | 102 | 130-157 | head | Head 51, Hair 49 | Hair |  |
| tr0017_00 kojiro | mouth | skin | skin_col (512x1024) | 152 | 126-130 | head | Head 42, LowerJaw 32, LSideLip 6, RSideLip 6 |  |  |
| tr0017_00 kojiro | neck | skin | skin_col (512x1024) | 48 | 118-129 | neck+torso+head | Neck 42, Spine3 29, Head 28, RShoulder 0 |  |  |
| tr0017_00 kojiro | obj1 | obj | obj_col (256x512) | 1533 | 101-114 |  | Parts 100 | Parts | RIGID(Parts) |
| tr0017_00 kojiro | obj2 | obj | obj_col (256x512) | 390 | 106-111 |  | Parts 100 | Parts | RIGID(Parts) |
| tr0017_00 kojiro | tooth | skin | skin_col (512x1024) | 120 | 126-130 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0018_00 ice | antenna | hair | hair_col (512x512) | 136 | 155-169 | head | HairA 68, Head 32 | HairA |  |
| tr0018_00 ice | body | skin | skin_col (512x1024) | 2232 | 3-124 | shin+hand+thigh+forearm+foot+neck+hips+head | LLeg 6, RLeg 6, LHand 5, RHand 5 |  |  |
| tr0018_00 ice | collar | body | body_col (1024x1024) | 258 | 102-118 | torso+upperarm+neck | Spine3 63, LShoulder 12, RShoulder 12, Spine2 5 |  |  |
| tr0018_00 ice | face | skin | skin_col (512x1024) | 714 | 118-148 | head+neck | Head 83, LSideLip 3, RSideLip 3, LowerJaw 3 |  |  |
| tr0018_00 ice | face | eye | eye_col (1024x1024) | 262 | 126-141 | head | Head 100 |  | RIGID(Head) |
| tr0018_00 ice | glasses | body | body_col (1024x1024) | 508 | 128-135 |  | PartsA 100 | PartsA | RIGID(PartsA) |
| tr0018_00 ice | hair | hair | hair_col (512x512) | 662 | 106-157 | head | Head 65, RHair2 13, LHair2 13, LHair1 5 | RHair# LHair# |  |
| tr0018_00 ice | lsidehair | hair | hair_col (512x512) | 439 | 131-160 | head | Head 91, HairC 9 | HairC |  |
| tr0018_00 ice | mouth | skin | skin_col (512x1024) | 152 | 121-124 | head | Head 41, LowerJaw 22, LSideLip 8, RSideLip 8 |  |  |
| tr0018_00 ice | pony | hair | hair_col (512x512) | 474 | 92-131 | head | HairD3 69, HairD2 19, Head 7, HairD1 6 | HairD# |  |
| tr0018_00 ice | ribbon | body | body_col (1024x1024) | 162 | 125-134 | head | Head 100 |  | RIGID(Head) |
| tr0018_00 ice | rsidehair | hair | hair_col (512x512) | 326 | 125-158 | head | Head 82, HairB 18 | HairB |  |
| tr0018_00 ice | shoes | body | body_col (1024x1024) | 540 | -0-10 | foot+shin | RFoot 27, LFoot 27, LToe 15, RToe 15 |  |  |
| tr0018_00 ice | skirt | body | body_col (1024x1024) | 210 | 43-63 | hips+thigh | Hips 12, LSkirtC2 12, LSkirtA2 12, RSkirtC2 12 | LSkirtC# LSkirtA# RSkirtC# RSkirtA# LSkirtB# RSkirtB# |  |
| tr0018_00 ice | tooth | skin | skin_col (512x1024) | 120 | 122-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0018_00 ice | tops | body | body_col (1024x1024) | 1500 | 43-120 | torso+forearm+upperarm+hips+neck | Spine2 15, Spine3 15, Spine1 13, LForeArm 5 | LSkirtB# LSkirtC# RSkirtC# RSkirtB# LSkirtA# RSkirtA# |  |
| tr0019_00 combat | belt | body | body_col (1024x1024) | 644 | 80-96 |  | PartsC 32, PartsA 29, PartsB 20, PartsD 20 | PartsC PartsA PartsB PartsD |  |
| tr0019_00 combat | bottomsacc | body | body_col (1024x1024) | 176 | 7-24 | shin | LLeg 50, RLeg 50 |  |  |
| tr0019_00 combat | bottoms | body | body_col (1024x1024) | 1124 | 21-105 | hips+torso+shin+thigh | Hips 27, Spine1 18, LLeg 15, RLeg 15 | RParts LParts LFeelerA RFeelerA LFeelerB RFeelerB Parts PartsA |  |
| tr0019_00 combat | face | skinA | skinA_col (512x1024) | 718 | 147-180 | head+neck | Head 82, LSideLip 4, RSideLip 4, LowerLip 2 |  |  |
| tr0019_00 combat | face | eye | eye_col (1024x1024) | 150 | 162-175 | head | Head 100 |  | RIGID(Head) |
| tr0019_00 combat | hair1 | hair | hair_col (512x512) | 1391 | 147-196 | head+neck | Head 93, Neck 7 |  |  |
| tr0019_00 combat | hair2 | hair | hair_col (512x512) | 1068 | 110-164 | head | Hair1 46, Hair2 46, Head 8 | Hair# |  |
| tr0019_00 combat | leg | skinB | skinB_col (512x512) | 1120 | -0-38 | foot+shin | LToe 27, RToe 27, LFoot 16, RFoot 16 |  |  |
| tr0019_00 combat | mouth | skinA | skinA_col (512x1024) | 152 | 151-156 | head | Head 45, LowerJaw 29, LSideLip 6, RSideLip 6 |  |  |
| tr0019_00 combat | ring | body | body_col (1024x1024) | 900 | 17-142 | shin+forearm+hand | LLeg 26, RLeg 26, LForeArm 17, RForeArm 17 |  |  |
| tr0019_00 combat | skin | skinA | skinA_col (512x1024) | 2234 | 119-146 | hand+upperarm+forearm | LHand 6, RHand 6, LArm 5, RArm 5 |  |  |
| tr0019_00 combat | skin | skinB | skinB_col (512x512) | 586 | 91-157 | torso+upperarm+neck+hips+head | Spine3 31, Spine2 17, Spine1 15, LShoulder 9 |  |  |
| tr0019_00 combat | tooth | skinA | skinA_col (512x1024) | 120 | 152-156 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0020_00 ghost | arm | body | body_col (1024x1024) | 452 | 82-94 | forearm+upperarm+hand+torso | LForeArm 27, RForeArm 27, RArm 13, LArm 13 |  |  |
| tr0020_00 ghost | bottomribbon | body | body_col (1024x1024) | 160 | 38-66 |  | Feeler 24, LPartsB2 23, RPartsB2 23, LPartsB1 15 | Feeler LPartsB# RPartsB# |  |
| tr0020_00 ghost | capeacc | body | body_col (1024x1024) | 1970 | 65-83 | upperarm | LFeelerB1 13, RFeelerB1 13, LShoulder 9, RShoulder 9 | LFeelerB# RFeelerB# LFeeler# RFeeler# LFeelerA# RFeelerA# |  |
| tr0020_00 ghost | cape | body | body_col (1024x1024) | 684 | 76-96 | torso+upperarm | Spine3 21, Parts1 12, LShoulder 12, RShoulder 12 | Parts# RFeelerB# LFeelerB# LFeeler# RFeeler# LFeelerA# RFeelerA# |  |
| tr0020_00 ghost | face | skin | skin_col (512x1024) | 648 | 96-123 | head+neck | Head 79, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0020_00 ghost | face | eye | eye_col (1024x1024) | 170 | 104-116 | head | Head 99, LSideLip 0, RSideLip 0 |  | RIGID(Head) |
| tr0020_00 ghost | hair | hair | hair_col (512x512) | 1410 | 93-137 | head | Head 53, LHairB 13, RHairB 13, LHairA2 7 | LHairB RHairB LHairA# RHairA# |  |
| tr0020_00 ghost | hand | skin | skin_col (512x1024) | 1372 | 82-91 | hand+forearm | LHand 8, RHand 8, LFingerA3 5, RFingerA3 5 |  |  |
| tr0020_00 ghost | leg | skin | skin_col (512x1024) | 176 | 21-43 | thigh+shin+hips | LThigh 27, RThigh 27, LLeg 22, RLeg 22 |  |  |
| tr0020_00 ghost | mouth | skin | skin_col (512x1024) | 152 | 100-103 | head | LowerJaw 42, UpperJaw 33, LSideLip 6, RSideLip 6 |  |  |
| tr0020_00 ghost | neck | skin | skin_col (512x1024) | 48 | 93-101 | torso+head+neck | Spine3 46, Head 27, Neck 27 |  |  |
| tr0020_00 ghost | obj1 | obj00 | obj_col (512x512) | 584 | 11-80 |  | Parts 100 | Parts | RIGID(Parts) |
| tr0020_00 ghost | obj2 | obj01 | obj_col (512x512) | 12 | 67-70 |  | Parts 100 | Parts | RIGID(Parts) |
| tr0020_00 ghost | ribbon | body | body_col (1024x1024) | 324 | 65-82 |  | Parts2 60, Parts1 40 | Parts# |  |
| tr0020_00 ghost | shoes | body | body_col (1024x1024) | 880 | -0-25 | shin+foot | LLeg 22, RLeg 22, RFoot 19, LFoot 19 |  |  |
| tr0020_00 ghost | skirtback | body | body_col (1024x1024) | 308 | 15-41 | thigh | LSkirtB3 8, RSkirtB3 8, LSkirtA3 8, RSkirtA3 8 | LSkirtB# RSkirtB# LSkirtA# RSkirtA# LSkirtC# RSkirtC# |  |
| tr0020_00 ghost | skirt | body | body_col (1024x1024) | 500 | 15-66 | torso+hips | Spine1 11, LSkirtB3 6, RSkirtB3 6, LSkirtA3 5 | LSkirtB# RSkirtB# LSkirtA# RSkirtA# LSkirtC# RSkirtC# |  |
| tr0020_00 ghost | tooth | skin | skin_col (512x1024) | 120 | 100-103 | head | UpperTeeth 34, LowerTeeth 34, UpperJaw 16, LowerJaw 16 |  |  |
| tr0020_00 ghost | topsacc | body | body_col (1024x1024) | 250 | 87-95 | torso+upperarm | Spine3 95, LShoulder 2, RShoulder 2 |  |  |
| tr0020_00 ghost | tops | body | body_col (1024x1024) | 260 | 65-98 | torso+neck+upperarm | Spine3 49, Spine2 21, Spine1 20, Neck 4 |  |  |
| tr0020_00 ghost | upperribbon | body | body_col (1024x1024) | 192 | 56-68 |  | LPartsA 34, RPartsA 33, Feeler 33 | LPartsA RPartsA Feeler |  |
| tr0021_00 dragon | body | skin | skin_col (512x1024) | 1600 | 103-131 | hand+forearm+torso+neck+head | LHand 8, RHand 8, LFingerA3 4, RFingerA3 4 |  |  |
| tr0021_00 dragon | bottoms | body | body_col (1024x1024) | 576 | 26-77 | hips+thigh+shin+torso | Hips 29, LThigh 26, RThigh 26, RLeg 9 |  |  |
| tr0021_00 dragon | face | skin | skin_col (512x1024) | 804 | 125-154 | head+neck | Head 82, LSideLip 5, RSideLip 5, LowerLip 2 |  |  |
| tr0021_00 dragon | face | eye | eye_col (1024x1024) | 260 | 136-147 | head | Head 100 |  | RIGID(Head) |
| tr0021_00 dragon | hair | hair | hair_col (512x512) | 1670 | 128-173 | head | Head 99, Neck 1, Spine3 0 |  | RIGID(Head) |
| tr0021_00 dragon | mantA | obj | obj_col (512x1024) | 900 | 6-127 | torso+upperarm+neck+head | Spine3 11, RShoulder 7, LShoulder 7, Parts1 6 | Parts# LParts# RParts# LPartsB# RPartsB# LPartsA# RPartsA# |  |
| tr0021_00 dragon | mantB | obj | obj_col (512x1024) | 764 | 6-123 | torso+upperarm+neck | Spine3 12, LShoulder 8, RShoulder 8, Parts1 6 | Parts# LParts# RParts# LPartsB# RPartsB# LPartsA# RPartsA# |  |
| tr0021_00 dragon | mouth | skin | skin_col (512x1024) | 152 | 129-132 | head | LowerJaw 40, UpperJaw 34, Head 6, LSideLip 5 |  |  |
| tr0021_00 dragon | shoes | body | body_col (1024x1024) | 904 | -0-34 | shin+foot | LLeg 26, RLeg 26, LFoot 15, RFoot 15 |  |  |
| tr0021_00 dragon | tooth | skin | skin_col (512x1024) | 120 | 129-133 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0021_00 dragon | tops | body | body_col (1024x1024) | 1460 | 62-123 | hips+torso+forearm+upperarm+neck+thigh | Hips 14, Spine3 14, Spine2 9, LForeArm 8 |  |  |
| tr0022_00 red | bag | obj | obj_col (512x512) | 1054 | 64-102 |  | Bag3 43, Bag2 30, Bag1 7, LBag1 4 | Bag# LBag# RBag# |  |
| tr0022_00 red | body | skin | skin_col (512x1024) | 1710 | 88-110 | hand+forearm+torso+upperarm+neck+head | LHand 6, RHand 6, LForeArm 4, RForeArm 4 |  |  |
| tr0022_00 red | bottoms | body | body_col (1024x1024) | 682 | 10-62 | hips+shin+thigh+foot | Hips 27, LLeg 18, RLeg 18, LThigh 17 |  |  |
| tr0022_00 red | face | skin | skin_col (512x1024) | 592 | 104-126 | head+neck | Head 78, RSideLip 4, LSideLip 4, LowerLip 3 |  |  |
| tr0022_00 red | face | eye | eye_col (1024x1024) | 158 | 112-131 | head | Head 100, LSideLip 0, RSideLip 0 |  | RIGID(Head) |
| tr0022_00 red | hair | hair | hair_col (512x512) | 1493 | 107-131 | head | Head 95, Hat1 4, Neck 1, Spine3 0 | Hat# |  |
| tr0022_00 red | hat | body | body_col (1024x1024) | 514 | 123-147 |  | Hat1 100 | Hat# | RIGID(Hat1) |
| tr0022_00 red | mouth | skin | skin_col (512x1024) | 152 | 108-111 | head | LowerJaw 43, UpperJaw 38, UpperLip 4, LowerLip 4 |  |  |
| tr0022_00 red | shoes | body | body_col (1024x1024) | 684 | 0-14 | foot+shin | LFoot 24, RFoot 24, LLeg 19, RLeg 19 |  |  |
| tr0022_00 red | tooth | skin | skin_col (512x1024) | 120 | 108-111 | head | UpperTeeth 34, LowerTeeth 34, UpperJaw 16, LowerJaw 16 |  |  |
| tr0022_00 red | tops | body | body_col (1024x1024) | 1382 | 59-108 | torso+hips+upperarm+head+neck | Spine3 27, Hips 13, Spine1 11, RShoulder 7 | LSkirt# RSkirt# LParts# RParts# |  |
| tr0023_00 green | bag | obj | obj_col (512x512) | 694 | 72-102 |  | BagA3 35, BagA2 33, BagB3 10, BagB4 7 | BagA# BagB# |  |
| tr0023_00 green | bottoms | body | body_col (1024x1024) | 674 | 18-63 | hips+shin+thigh | Hips 28, LLeg 19, RLeg 19, LThigh 17 |  |  |
| tr0023_00 green | face | skin | skin_col (512x1024) | 594 | 105-125 | head+neck | Head 78, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0023_00 green | face | eye | eye_col (1024x1024) | 208 | 112-130 | head | Head 100 |  | RIGID(Head) |
| tr0023_00 green | hair | hair | hair_col (512x512) | 1445 | 105-155 | head | Head 80, HairA 6, HairE 4, HairB 3 | HairA HairE HairB HairD HairC |  |
| tr0023_00 green | mouth | skin | skin_col (512x1024) | 152 | 108-111 | head | LowerJaw 43, UpperJaw 34, LSideLip 5, RSideLip 5 |  |  |
| tr0023_00 green | parts | obj | obj_col (512x512) | 226 | 81-102 |  | Parts4 44, Parts3 21, Parts1 19, Parts2 16 | Parts# |  |
| tr0023_00 green | shoes | body | body_col (1024x1024) | 728 | -0-18 | shin+foot | LLeg 24, RLeg 24, LFoot 19, RFoot 19 |  |  |
| tr0023_00 green | skin | skin | skin_col (512x1024) | 1478 | 88-110 | hand+torso+forearm+neck+head | LHand 7, RHand 7, LFingerA3 4, RFingerA3 4 |  |  |
| tr0023_00 green | tooth | skin | skin_col (512x1024) | 120 | 108-111 | head | UpperTeeth 34, LowerTeeth 34, UpperJaw 16, LowerJaw 16 |  |  |
| tr0023_00 green | tops | body | body_col (1024x1024) | 994 | 59-102 | torso+hips+forearm+upperarm | Spine3 18, Hips 11, LForeArm 9, RForeArm 9 |  |  |
| tr0026_00 bugcatcher | body | skin | skin_col (512x1024) | 2204 | 54-70 | hand+forearm+upperarm+torso+neck | LHand 6, RHand 6, LForeArm 5, RForeArm 5 |  |  |
| tr0026_00 bugcatcher | bottoms | body | body_col (1024x1024) | 380 | 20-37 | hips+thigh+torso | Hips 46, LThigh 26, RThigh 26, Spine1 2 |  |  |
| tr0026_00 bugcatcher | bugbasket | objA | objA_col (512x512) | 984 | 21-65 |  | Bag3 72, Bag1 16, Bag2 12 | Bag# |  |
| tr0026_00 bugcatcher | face | skin | skin_col (512x1024) | 644 | 66-94 | head+neck | Head 83, LSideLip 3, RSideLip 3, LowerLip 2 |  |  |
| tr0026_00 bugcatcher | face | eye | eye_col (1024x1024) | 284 | 73-88 | head | Head 99, LSideLip 0, RSideLip 0, LUpperLipA 0 |  | RIGID(Head) |
| tr0026_00 bugcatcher | hair | hair | hair_col (512x512) | 882 | 66-102 | head+neck | Head 95, Neck 5 |  |  |
| tr0026_00 bugcatcher | hat | body | body_col (1024x1024) | 528 | 70-103 | head | Head 100 |  | RIGID(Head) |
| tr0026_00 bugcatcher | Insectrepellentnet | objB | objB_col (512x512) | 1350 | 56-109 |  | Parts1 47, Parts3 37, Parts2 16 | Parts# |  |
| tr0026_00 bugcatcher | leg | skin | skin_col (512x1024) | 294 | 4-23 | shin+thigh+foot | LLeg 30, RLeg 30, LThigh 14, RThigh 14 |  |  |
| tr0026_00 bugcatcher | mouth | skin | skin_col (512x1024) | 188 | 70-73 | head | LowerJaw 48, UpperJaw 30, LSideLip 5, RSideLip 5 |  |  |
| tr0026_00 bugcatcher | shoes | body | body_col (1024x1024) | 400 | -0-7 | foot+shin | LFoot 25, RFoot 25, LToe 19, RToe 19 |  |  |
| tr0026_00 bugcatcher | tooth | skin | skin_col (512x1024) | 120 | 70-73 | head | UpperTeeth 30, LowerTeeth 28, LowerJaw 22, UpperJaw 20 |  |  |
| tr0026_00 bugcatcher | tops | body | body_col (1024x1024) | 562 | 35-65 | torso+hips+upperarm | Spine3 26, Spine2 19, Hips 17, LShoulder 13 |  |  |
| tr0028_00 miniskirt | body | skin | skin_col (512x1024) | 2376 | 16-124 | hand+forearm+shin+thigh+upperarm+hips+torso+neck | LHand 5, RHand 5, LForeArm 4, RForeArm 4 |  |  |
| tr0028_00 miniskirt | face | skin | skin_col (512x1024) | 700 | 118-148 | head | Head 80, LSideLip 4, RSideLip 4, LowerJaw 3 |  |  |
| tr0028_00 miniskirt | face | eye | eye_col (1024x1024) | 246 | 126-141 | head | Head 100, LSideLip 0, RSideLip 0, LUpperLipA 0 |  | RIGID(Head) |
| tr0028_00 miniskirt | hair | hair | hair_col (512x512) | 1943 | 103-156 | head | Head 36, LHairA2 11, RHairA2 11, LHairB2 11 | LHairA# RHairA# LHairB# RHairB# |  |
| tr0028_00 miniskirt | mouth | skin | skin_col (512x1024) | 154 | 121-124 | head | Head 39, LowerJaw 25, LSideLip 9, RSideLip 9 |  |  |
| tr0028_00 miniskirt | skirt | body | body_col (1024x1024) | 130 | 56-64 | hips | RSkirtA2 17, LSkirtC2 17, LSkirtA2 17, RSkirtC2 17 | RSkirtA# LSkirtC# LSkirtA# RSkirtC# LSkirtB# RSkirtB# |  |
| tr0028_00 miniskirt | tooth | skin | skin_col (512x1024) | 120 | 121-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0028_00 miniskirt | tops | body | body_col (1024x1024) | 2026 | -0-118 | torso+foot+neck+shin+upperarm | Spine3 26, RFoot 12, LFoot 12, Spine2 8 | LSkirtC# RSkirtC# LSkirtA# RSkirtA# LSkirtB# RSkirtB# |  |
| tr0031_00 karate | body | skin | skin_col (512x1024) | 3696 | -0-139 | foot+torso+upperarm+hand+forearm+shin+neck | LToe 12, RToe 12, Spine3 4, LArm 3 |  |  |
| tr0031_00 karate | face | skin | skin_col (512x1024) | 750 | 129-164 | head+neck | Head 80, LSideLip 5, RSideLip 5, LowerJaw 2 |  |  |
| tr0031_00 karate | face | eye | eye_col (1024x1024) | 206 | 141-154 | head | Head 100, LSideLip 0, RSideLip 0 |  | RIGID(Head) |
| tr0031_00 karate | hair | hair | hair_col (512x512) | 1338 | 137-172 | head | Head 99, Neck 1 |  | RIGID(Head) |
| tr0031_00 karate | handband | body | body_col (1024x1024) | 130 | 112-122 | forearm | LForeArmEX 31, RForeArmEX 28, RForeArm 22, LForeArm 19 |  |  |
| tr0031_00 karate | mouth | skin | skin_col (512x1024) | 152 | 133-137 | head | Head 40, LowerJaw 33, LSideLip 6, RSideLip 6 |  |  |
| tr0031_00 karate | pant | body | body_col (1024x1024) | 502 | 12-84 | hips+shin+thigh+torso | Hips 29, LLeg 19, RLeg 19, LThigh 13 |  |  |
| tr0031_00 karate | tooth | skin | skin_col (512x1024) | 120 | 134-137 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0031_00 karate | top | body | body_col (1024x1024) | 80 | 149-155 | head | Head 100 |  | RIGID(Head) |
| tr0031_00 karate | wear | body | body_col (1024x1024) | 970 | 65-137 | torso+hips+upperarm+neck | Spine1 37, Hips 16, Spine3 12, Spine2 9 | RParts# LParts# |  |
| tr0033_00 woman | bag | obj | obj_col (512x512) | 530 | 52-114 |  | Bag3 72, Bag1 15, Bag2 13 | Bag# |  |
| tr0033_00 woman | body | skin | skin_col (512x1024) | 2880 | 3-124 | shin+hand+forearm+thigh+upperarm+torso+foot | LLeg 4, RLeg 4, LHand 4, RHand 4 |  |  |
| tr0033_00 woman | earring | body | body_col (1024x1024) | 200 | 123-127 | head | Head 100 |  | RIGID(Head) |
| tr0033_00 woman | face | skin | skin_col (512x1024) | 686 | 118-146 | head+neck | Head 81, LSideLip 4, RSideLip 4, LowerJaw 3 |  |  |
| tr0033_00 woman | face | eye | eye_col (1024x1024) | 250 | 125-141 | head | Head 99, RSideLip 1, LSideLip 0, RUpperLipA 0 |  | RIGID(Head) |
| tr0033_00 woman | hair | hair | hair_col (512x512) | 2491 | 87-159 | head | Head 42, HairC3 23, HairC2 20, HairB 6 | HairC# HairB HairA# |  |
| tr0033_00 woman | mouth | skin | skin_col (512x1024) | 152 | 121-124 | head | Head 40, LowerJaw 26, LSideLip 7, RSideLip 7 |  |  |
| tr0033_00 woman | shoes | body | body_col (1024x1024) | 544 | -0-13 | foot+shin | LFoot 21, RFoot 21, LLeg 18, RLeg 18 |  |  |
| tr0033_00 woman | skirt | body | body_col (1024x1024) | 66 | 56-62 | thigh+hips | LThigh 16, RThigh 16, Hips 16, LSkirtC1 11 | LSkirtC# RSkirtC# LSkirtA# RSkirtA# LSkirtB# RSkirtB# |  |
| tr0033_00 woman | tooth | skin | skin_col (512x1024) | 120 | 122-124 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |
| tr0033_00 woman | tops | body | body_col (1024x1024) | 608 | 56-120 | torso+neck+hips+upperarm | Spine3 26, Spine2 19, Spine1 15, Neck 8 | LSkirtB# RSkirtB# LSkirtC# RSkirtC# LSkirtA# RSkirtA# |  |
| tr0034_00 boyscout | body | body | body_col (1024x1024) | 1788 | 36-97 | hips+upperarm+torso+thigh | Hips 18, RArm 14, LArm 14, Spine3 12 |  |  |
| tr0034_00 boyscout | face | skin | skin_col (512x1024) | 658 | 96-122 | head | Head 81, LSideLip 4, RSideLip 4, LowerLip 3 |  |  |
| tr0034_00 boyscout | face | eye | eye_col (1024x1024) | 160 | 104-120 | head | Head 100, LUpperLipA 0, RUpperLipA 0, LSideLip 0 |  | RIGID(Head) |
| tr0034_00 boyscout | hair | hair | hair_col (512x512) | 800 | 97-120 | head+neck | Head 87, Neck 13 |  |  |
| tr0034_00 boyscout | hat | body | body_col (1024x1024) | 566 | 110-137 | head | Head 100 |  | RIGID(Head) |
| tr0034_00 boyscout | mouth | skin | skin_col (512x1024) | 152 | 100-102 | head | LowerJaw 46, UpperJaw 16, Head 12, RSideLip 6 |  |  |
| tr0034_00 boyscout | ribbon | body | body_col (1024x1024) | 281 | 70-89 | torso | Parts 54, Spine3 46, LShoulder 0, RShoulder 0 | Parts |  |
| tr0034_00 boyscout | shoes | body | body_col (1024x1024) | 1192 | -0-28 | foot+shin | LFoot 30, RFoot 30, LToe 11, RToe 11 |  |  |
| tr0034_00 boyscout | skin | skin | skin_col (512x1024) | 1822 | 26-101 | hand+forearm+thigh+torso+neck+upperarm+shin | RHand 6, LHand 6, LForeArm 4, RForeArm 4 |  |  |
| tr0034_00 boyscout | tooth | skin | skin_col (512x1024) | 120 | 100-103 | head | UpperTeeth 30, LowerTeeth 30, UpperJaw 20, LowerJaw 20 |  |  |

### A6. Texture sets in the GLBs

| model | images (name px) |
|---|---|
| tr0001_00 hero | bag_col_99 512x512, bottoms_col_99 512x512, cap_col_99 512x512, skin_col_99 512x1024, eye_col_99 1024x1024, hair_col_99 512x512, shoes_col_99 256x256, tops_col_99 512x512 |
| tr0002_00 heroine | bag_col_99 512x512, bottoms_col_99 512x512, cap_col_99 512x512, skin_col_99 512x1024, eye_col_99 1024x1024, hair_col_99 512x512, shoes_col_99 256x256, tops_col_99 512x512 |
| tr0003_00 rival | bag_col 512x512, body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0006_00 masaki | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0007_00 fuji | skin_col 512x1024, eye_col 1024x1024, body_col 1024x1024 |
| tr0008_00 rock | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0009_00 water | body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0010_00 volt | ball_col 128x256, body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0011_00 grass | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0012_00 poison | body_col 1024x1024, eye_col 1024x1024, skin_col 512x1024, hair_col 512x512 |
| tr0013_00 esper | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0014_00 fire | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024 |
| tr0015_00 rocketboss | body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0016_00 musashi | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0017_00 kojiro | body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512, obj_col 256x512 |
| tr0018_00 ice | hair_col 512x512, skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024 |
| tr0019_00 combat | body_col 1024x1024, skinA_col 512x1024, eye_col 1024x1024, hair_col 512x512, skinB_col 512x512 |
| tr0020_00 ghost | body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512, obj_col 512x512 |
| tr0021_00 dragon | skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512, obj_col 512x1024 |
| tr0022_00 red | obj_col 512x512, skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0023_00 green | obj_col 512x512, body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0026_00 bugcatcher | skin_col 512x1024, body_col 1024x1024, objA_col 512x512, eye_col 1024x1024, hair_col 512x512, objB_col 512x512 |
| tr0028_00 miniskirt | skin_col 512x1024, eye_col 1024x1024, hair_col 512x512, body_col 1024x1024 |
| tr0031_00 karate | skin_col 512x1024, eye_col 1024x1024, hair_col 512x512, body_col 1024x1024 |
| tr0033_00 woman | obj_col 512x512, skin_col 512x1024, body_col 1024x1024, eye_col 1024x1024, hair_col 512x512 |
| tr0034_00 boyscout | body_col 1024x1024, skin_col 512x1024, eye_col 1024x1024, hair_col 512x512 |

## Appendix B. All 99 LGPE trainer folders (`../PokeSolo/assets/LGPE-Trainers/chara/data/tr/<id>/`), parsed from the `.gfbmdl`

Each folder = one `.gfbmdl` + `.dds` textures (the 26 converted ones also carry `.png` sidecars). No `.gfbanm` anywhere under `../PokeSolo/assets/` (nor in `LGPE-Misc/`, which holds 29 held objects in `chara/data/ob/` (Poke Balls `ob02xx`, berries, phone...) and 50 cutscene/effect models). Template = identical world positions of the 28 core + 30 finger joints (<= 0.05 units). `slots` = per-mesh bones (`*Skin`), `extra` = non-standard bone families, `tex` = colour-map slot names with colourway counts (only the 26 converted folders have PNGs; the rest are DDS-only, so their `tex` column is empty).


**T0** (32 models; Head joint Y 126.2, CamTgtHead 138.2, shoulder width 30, hip width 16.2, arm 44.9, leg 56.3)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0004_00_doctor | 107 | hair, face, mouth, tooth, body, tops, topsIn, bottoms, shoes, pocket, penA, penB | SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0006_00_masaki | 93 | face, hair, mouth, tooth, body, tops, pen, pocket, bottoms, shoes |  | skin, eye, hair, body | body, eye, hair, skin |
| tr0012_00_poison | 104 | facecloth, face, neck, bottoms, skin, hair, body | PartsA, Feeler | body, eye, skin, hair | body, eye, hair, skin |
| tr0014_00_fire | 113 | head, moustache, glasses, coat, coatIn, tie, tops, pocket, body, bottoms, shoes, mouth, tooth | PartsA, PartsB, Parts, SkirtA, SkirtB, SkirtC | skin, eye, body | body, eye, skin |
| tr0017_00_kojiro | 97 | hair1, hair2, face, neck, body1, body2, tooth, mouth, obj1, obj2 | Hair, Parts | hair, skin, eye, body, obj | eye, hair, obj, skin, body |
| tr0021_00_dragon | 121 | hair, face, tooth, mouth, tops, body, mantA, mantB, bottoms, shoes | Parts, PartsA, PartsB | hair, skin, eye, body, obj | body, eye, hair, obj, skin |
| tr0036_00_swimmerm | 91 | mouth, tooth, skin, costume, hair, goggles, face, cap |  | skin, body, hair, eye |  |
| tr0039_00_pokemaniac | 92 | hair, face, tooth, mouth, skin, body | Parts | hair, skin, eye, body |  |
| tr0040_00_angler | 102 | face, mouth, tooth, hair, body, skin, fishingRod, fishingReelHandle, fishingReelRotor, coolerBox | Bag, Parts, PartsA, PartsB, PartsC | eye, skin, hair, body, objA, objB |  |
| tr0041_00_denkigroup | 97 | face, mouth, tooth, tops, bottoms, obj, gloves, hair, body, shoes | Hair, Parts | skin, eye, body, obj, hair |  |
| tr0042_00_engineer | 94 | helmet, hair, face, mouth, tooth, skin, glove, tops, shoes, spanner | Parts | obj, hair, eye, skin, body |  |
| tr0044_00_researcher | 105 | face, hair, glasses, mouth, tooth, body, tops, bottoms, shoes | Parts, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0044_02_researcher | 105 | face, hair, glasses, mouth, tooth, body, tops, bottoms, shoes | Parts, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0046_00_gang | 95 | hair, face, tooth, mouth, skin, body | Hair, HairA, HairB, HairC, Parts | hair, skin, eye, body |  |
| tr0048_00_beasttamer | 111 | face, mouth, tooth, hair, body, skin, whip, candyMotif | Hair, Parts, SkirtA, SkirtB | skin, eye, hair, body, objA, objB |  |
| tr0051_00_gambler | 102 | face, tooth, mouth, hair, skin, body, objA, objB | PartsA, PartsB, Parts, SkirtA, SkirtB, SkirtC | skin, eye, hair, body, objA, objB |  |
| tr0052_00_juggler | 116 | hairband, hair, face, mouth, tooth, body, tops, collar, topsBackcloth, mantA, mantB, bottoms, shoes, ballA, ballB, ballC, ballD | Hair, Parts, PartsA, PartsB, PartsC, PartsD | obj, hair, skin, eye, body, ball |  |
| tr0053_00_gentleman | 96 | face, mouth, tooth, hair, mustache, objA, objB, skin, hat, shoes, body | Parts | skin, eye, hair, objA, objB, body |  |
| tr0054_00_scientist | 101 | hair, face, tooth, mouth, skin, glasses, body, obj | HairA, HairB, HairC, HairD, Parts | hair, skin, eye, body, obj |  |
| tr0055_00_rocketm | 91 | face, tooth, mouth, skin, hair, hat, shoes, body |  | skin, eye, hair, body |  |
| tr0061_00_adultm | 91 | face, hair, mouth, tooth, body, tops, bottoms, shoes |  | skin, eye, hair, body |  |
| tr0067_00_middlem | 91 | mouth, tooth, skin, face, hair, shirt, pant, shoe |  | skin, eye, hair, body |  |
| tr0070_00_gym | 92 | hair, face, glasses, skin, mouth, tooth, shoes, body | Parts | hair, skin, eye, body |  |
| tr0071_00_clerkm | 106 | hair, face, mouth, tooth, body, backCloth, shoes, bottoms, tops, glasses | Parts, SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0075_00_guard | 89 | face, mouth, tooth, hair, body, skin |  | skin, eye, hair, body |  |
| tr0078_00_president | 92 | top, face, hair, mouth, tooth, body, bottoms, shoes, beard |  | body, skin, eye, hair |  |
| tr0079_00_staffm | 91 | face, hair, top, mouth, tooth, body, bottoms, shoes |  | skin, eye, hair, body |  |
| tr0082_00_captain | 93 | mustache, hair, buckle, mouth, tooth, body, pant, cap, shoe, face |  | hair, body, skin, eye |  |
| tr0085_00_rocketcheif | 91 | hair, face, mouth, teeth, skin, body, glove, shoes |  | hair, skin, eye, body |  |
| tr0086_00_nresearcher | 105 | hair, face, glasses, mouth, tooth, body, tops, bottoms, shoes | Parts, SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0087_00_gostaff | 106 | hair, face, mouth, tooth, body, backCloth, shoes, bottoms, tops, glasses | Parts, SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0088_00_cook | 102 | face, mouth, tooth, hair, body, shirt, skin | SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |

**T1** (22 models; Head joint Y 121.4, CamTgtHead 131.3, shoulder width 22.5, hip width 14.2, arm 40.7, leg 55)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0005_00_mother | 103 | face, hair, mouth, tooth, body, tops, skirt, ribbon | SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0011_00_grass | 123 | base, cloth, face, hair, mouth, tooth, skirt, skirtback, lowerribon, upperribon, leg | Hair, Parts, PartsA, PartsB, SkirtA, SkirtB, SkirtC | skin, body, eye, hair | body, eye, hair, skin |
| tr0013_00_esper | 109 | face, mouth, tooth, body, fronthair, skirt, boot, hair, base, part | HairA, Hair, SkirtA, SkirtB, SkirtC | skin, eye, body, hair | body, eye, hair, skin |
| tr0016_00_musashi | 107 | hair, face, tooth, mouth, earring, body, tops, bottoms, shoes | Hair, SkirtA, SkirtB, SkirtC | hair, skin, eye, body | body, eye, hair, skin |
| tr0018_00_ice | 121 | mouth, tooth, skirt, pony, ribbon, shoes, collar, hair, rsidehair, lsidehair, antenna, tops, body, face, glasses | HairA, HairB, HairC, HairD, PartsA, Hair, SkirtA, SkirtB, SkirtC | skin, body, hair, eye | body, eye, hair, skin |
| tr0028_00_miniskirt | 110 | body, face, hair, mouth, tooth, tops, skirt | HairA, HairB, SkirtA, SkirtB, SkirtC | skin, eye, hair, body | body, eye, hair, skin |
| tr0028_02_miniskirt | 110 | body, face, hair, mouth, tooth, tops, skirt | HairA, HairB, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0030_00_elitef | 101 | face, mouth, tooth, hair, body, skin, skirt | HairA, HairB, HairC, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0030_01_elitef | 101 | face, mouth, tooth, hair, body, skin, skirt | HairA, HairB, HairC, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0033_00_woman | 108 | hair, face, mouth, tooth, body, tops, skirt, shoes, earring, bag | HairA, HairB, HairC, Bag, SkirtA, SkirtB, SkirtC | hair, skin, eye, body, obj | body, eye, hair, obj, skin |
| tr0037_00_swimmerf | 89 | face, mouth, tooth, skin, body, hair |  | skin, eye, body, hair |  |
| tr0037_02_swimmerf | 89 | face, mouth, tooth, skin, body, hair |  | skin, eye, body, hair |  |
| tr0050_00_shaman | 139 | hair, hairband, face, mouth, tooth, body, tops, topsBack, skirt, skirtBack, shoes, objA, objB, objC | Hair, Parts, Feeler, PartsA, PartsB, PartsC, SkirtA, SkirtB, SkirtC | hair, body, skin, eye, obj |  |
| tr0056_00_rocketf | 100 | hair, hat, tooth, mouth, face, skirt, skin, body, shoes | HairA, SkirtA, SkirtB, SkirtC | hair, body, skin, eye |  |
| tr0060_00_youngf | 97 | hair, face, tooth, mouth, skin, body, bodyIn | Hair, SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0063_00_adultf | 102 | face, hair, mouth, tooth, body, tops, skirt | SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0065_00_oldf | 111 | hair, face, mouth, tooth, skin, tops, skirt, insideskirt, shoes, hairornament | SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0068_00_middlef | 102 | hair, face, mouth, tooth, skin, body, bodyin | SkirtA, SkirtB, SkirtC | hair, skin, eye, body |  |
| tr0069_00_pc | 108 | face, mouth, tooth, body, hair, skirt, skin | PartsA, PartsB, SkirtA, SkirtB, SkirtC | skin, eye, body, hair |  |
| tr0072_00_clerkf | 105 | body, hair, face, tops, bottoms, mouth, tooth, backCloth, shoes, barrette | SkirtA, SkirtB, SkirtC | skin, hair, eye, body |  |
| tr0074_00_policef | 103 | mouth, tooth, face, hair, skin, body, cap, shoe, glove, skirtInside, bag | HairA, HairB, HairC, SkirtA, SkirtB, SkirtC | skin, eye, hair, body |  |
| tr0080_00_stafff | 107 | face, mouth, tooth, band, bottom, skirt, top, ribbon, shoes, body, hair | Hair, SkirtA, SkirtB, SkirtC | skin, eye, body, hair |  |

**T2** (11 models; Head joint Y 99.3, CamTgtHead 108, shoulder width 20, hip width 11.6, arm 32.8, leg 44)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0001_00_hero | 103 | face, hair, cap, mouth, tooth, skin, tops, bottoms, shoes, bag | HairA, HairB, Bag, BagA, BagB | skin, Leye, Reye, hair, cap, tops, bottoms, shoes, bag | bag x20, bottoms x20, cap x20, eye x5, hair x5, shoes x20, skin x5, tops x20 |
| tr0002_00_heroine | 118 | bag, bottoms, cap, face, hair1, hair2, hand, leg, mouth, neck, shoes, tooth, tops | HairA, HairB, Bag | bag, bottoms, cap, skin, Reye, Leye, hair, shoes, tops | bag x20, bottoms x20, cap x20, eye x5, hair x5, shoes x20, skin x5, tops x20 |
| tr0003_00_rival | 101 | mouth, tooth, skin, body, face, hair, bag, shoes | HairA, Bag | skin, body, eye, hair, bag | bag, body, eye, hair, skin |
| tr0009_00_water | 94 | bottoms, leg, mouth, shoes, tooth, face, hair1, hair2, skin, tops | Hair | body, skin, eye, hair | body, eye, hair, skin |
| tr0020_00_ghost | 149 | arm, bottomribbon, cape, capeacc, face, hair, hand, leg, mouth, neck, obj1, obj2, ribbon, shoes, skirt, skirtback, tooth, tops, topsacc, upperribbon | HairA, HairB, FeelerB, FeelerA, Parts, Feeler, PartsA, PartsB, SkirtA, SkirtB, SkirtC | body, skin, eye, hair, obj00, obj01 | body, eye, hair, obj, skin |
| tr0034_00_boyscout | 93 | mouth, tooth, hair, hat, skin, shoes, body, ribbon, face | Parts | skin, hair, body, eye | body, eye, hair, skin |
| tr0035_00_girlscout | 98 | mouth, tooth, face, shoes, ribbon, body, skin, hair, hat | HairA, Parts | skin, eye, body, hair |  |
| tr0049_00_psychic | 129 | face, mouth, tooth, body, hair, skin, ballL, ballR, auraRB, auraRC, auraRABack, auraRBBack, auraRCBack, auraRDBack, auraREBack, auraRFBack, auraLB, auraLC, auraLABack, auraLBBack, auraLCBack, auraLDBack, auraLEBack | Hair, SkirtA, SkirtB, SkirtC, Parts, PartsA, PartsB, PartsC | skin, eye, body, hair, objA, objB |  |
| tr0049_02_psychic | 129 | face, mouth, tooth, body, hair, skin, ballL, ballR, auraRB, auraRC, auraRABack, auraRBBack, auraRCBack, auraRDBack, auraREBack, auraRFBack, auraLB, auraLC, auraLABack, auraLBBack, auraLCBack, auraLDBack, auraLEBack | Hair, SkirtA, SkirtB, SkirtC, Parts, PartsA, PartsB, PartsC | skin, eye, body, hair, objA, objB |  |
| tr0083_00_juvenilem | 90 | body, mouth, face, tooth, hair, skin, shoe |  | body, skin, eye, hair |  |
| tr0084_00_juveniles | 89 | hair, face, tooth, mouth, skin, body |  | hair, skin, eye, body |  |

**T3** (9 models; Head joint Y 122.1, CamTgtHead 132.3, shoulder width 25.1, hip width 14.8, arm 39.1, leg 54.8)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0007_00_fuji | 90 | skin, mouth, tooth, face, pant, shoes, skirt |  | skin, eye, body | body, eye, skin |
| tr0008_00_rock | 91 | face, hair, body, tops, bottoms, shoes, mouth, tooth |  | skin, eye, hair, body | body, eye, hair, skin |
| tr0029_00_elitem | 90 | face, mouth, tooth, hair, body, shirt, skin |  | skin, eye, hair, body |  |
| tr0029_01_elitem | 90 | face, mouth, tooth, hair, body, shirt, skin |  | skin, eye, hair, body |  |
| tr0029_02_elitem | 90 | face, mouth, tooth, hair, body, shirt, skin |  | skin, eye, hair, body |  |
| tr0043_00_birdkeeper | 94 | hair, face, tooth, mouth, skin, body, obj | Hair, Parts | hair, skin, eye, body, obj |  |
| tr0043_02_birdkeeper | 94 | hair, face, tooth, mouth, skin, body, obj | Hair, Parts | hair, skin, eye, body, obj |  |
| tr0059_00_youngm | 92 | face, hair, tops, body, bottoms, legs, shoes, mouth, tooth |  | eye, skin, hair, body |  |
| tr0064_00_oldm | 90 | mouth, tooth, body, hair, skin, face | Parts | skin, body, hair, eye |  |

**T4** (7 models; Head joint Y 125.7, CamTgtHead 138.4, shoulder width 41, hip width 23.4, arm 45.3, leg 47.3)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0032_00_wondervogel | 102 | hair, face, tooth, mouth, skin, tops, bottom, shoes, hat, objA, objB, stick | Hair, Parts, Bag, BagA, BagB, Feeler | hair, skin, eye, body, objA, objB |  |
| tr0032_02_wondervogel | 102 | hair, face, tooth, mouth, skin, tops, bottom, shoes, hat, objA, objB, stick | Hair, Parts, Bag, BagA, BagB, Feeler | hair, skin, eye, body, objA, objB |  |
| tr0038_00_thief | 97 | hair, face, glass, skin, tooth, mouth, body, obj | Bag, Feeler | hair, skin, eye, body, obj |  |
| tr0045_00_sailor | 97 | hair, skin, shoe, scarfInside, ribbon, body, tooth, face, hat, mouth | Parts, Feeler | hair, skin, body, eye |  |
| tr0047_00_skinhead | 90 | tooth, mouth, face, skin, bracelet, body | Feeler | skin, eye, body |  |
| tr0066_00_fat | 92 | face, skin, bottom, shoes, hair, tooth, mouth, tops | Feeler | skin, eye, body, hair |  |
| tr0081_00_safari | 95 | face, tooth, mouth, bottom, shoes, id, top, hair, body | Parts, Feeler | skin, eye, body, hair |  |

**T5** (6 models; Head joint Y 68.2, CamTgtHead 78.7, shoulder width 16.7, hip width 10.3, arm 22.8, leg 24.6)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0026_00_bugcatcher | 101 | face, hair, hat, body, tops, bottoms, leg, shoes, tooth, mouth, bugbasket, Insectrepellentnet | Bag, Parts | skin, eye, hair, body, objA, objB | body, eye, hair, objA, objB, skin |
| tr0026_02_bugcatcher | 101 | face, hair, hat, body, tops, bottoms, leg, shoes, tooth, mouth, bugbasket, Insectrepellentnet | Bag, Parts | skin, eye, hair, body, objA, objB |  |
| tr0027_00_shortpants | 94 | face, hair, cap, body, tops, bottoms, leg, socks, shoes, tooth, mouth |  | eye, skin, hair, body |  |
| tr0027_02_shortpants | 94 | face, hair, cap, body, tops, bottoms, leg, socks, shoes, tooth, mouth |  | eye, skin, hair, body |  |
| tr0057_00_childm | 89 | hair, face, teeth, mouth, skin, body |  | hair, skin, eye, body |  |
| tr0058_00_childf | 104 | face, mouth, tooth, skirtInside, hair, skin, body | Hair, SkirtA, SkirtB, SkirtC | skin, eye, body, hair |  |

**T6** (4 models; Head joint Y 135.2, CamTgtHead 145.6, shoulder width 43.6, hip width 20.2, arm 47.2, leg 54.5)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0010_00_volt | 91 | face, hair, mouth, tooth, skin, tops, bottoms, ball |  | skin, eye, hair, body, ball | ball, body, eye, hair, skin |
| tr0031_00_karate | 96 | hair, face, mouth, tooth, body, top, handband, wear, pant | Parts | hair, skin, eye, body | body, eye, hair, skin |
| tr0031_02_karate | 96 | hair, face, mouth, tooth, body, top, handband, wear, pant | Parts | hair, skin, eye, body |  |
| tr0062_00_muscle | 90 | face, hair, head, mouth, tooth, skin, body |  | skin, eye, hair, body |  |

**T7** (2 models; Head joint Y 107.7, CamTgtHead 117.5, shoulder width 21.7, hip width 12.6, arm 35.6, leg 50.4)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0022_00_red | 107 | hat, face, mouth, tooth, hair, tops, body, bag, bottoms, shoes | Hat, Bag, Parts, Skirt | body, skin, eye, hair, obj | body, eye, hair, obj, skin |
| tr0023_00_green | 110 | face, mouth, tooth, hair, skin, tops, parts, bag, bottoms, shoes | HairA, HairB, HairC, HairD, HairE, Bag, BagA, BagB, Parts | skin, eye, hair, body, obj | body, eye, hair, obj, skin |

**T8** (2 models; Head joint Y 107.7, CamTgtHead 116.9, shoulder width 21.7, hip width 12.6, arm 35.6, leg 50.4)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0089_00_blue | 111 | bag, face, mouth, tooth, body, bottoms, hair1, hair2, skin, shoes | HairA, HairB, Hair, Bag, SkirtB, SkirtA | bag, skin, eye, body, hair |  |
| tr0090_00_fairy | 106 | hair, teeth, mouth, face, skin, tops, sketchbook, bottomsacc, shoes, topsacc, leg, bag | Hair, Parts, Feeler, Bag, UpperBag, LowerBag | hair, skin, eye, body, objA, objB |  |

**T9** (1 models; Head joint Y 148.5, CamTgtHead 159.5, shoulder width 43.2, hip width 21.4, arm 53.1, leg 65)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0015_00_rocketboss | 91 | body, face, mouth, hair, tooth, ring00, ring01, skin |  | body, skin, eye, hair | body, eye, hair, skin |

**T10** (1 models; Head joint Y 153.5, CamTgtHead 164.1, shoulder width 51.5, hip width 25, arm 54.6, leg 65.4)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0019_00_combat | 107 | mouth, tooth, leg, face, skin, ring, bottomsacc, bottoms, belt, hair2, hair1 | Hair, Parts, PartsA, PartsB, PartsC, PartsD, FeelerA, FeelerB | skinA, skinB, eye, body, hair | body, eye, hair, skinA, skinB |

**T11** (1 models; Head joint Y null, CamTgtHead null, shoulder width null, hip width null, arm null, leg null)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0091_00_pghostl | 37 | ball, body, hand | Feeler, Hip, Tail | bodyA, bodyC, bodyB |  |

**T12** (1 models; Head joint Y null, CamTgtHead null, shoulder width null, hip width null, arm null, leg null)

| id | bones | mesh slots | extra bone families | materials | colour maps |
|---|---|---|---|---|---|
| tr0092_00_pghosts | 37 | body, ball, hand | Feeler, Hip, Tail | bodyA, bodyC, bodyB |  |

## Appendix C. Masters EX trainers

### C1. `public/trainers/*.glb` bind-pose measurements (centimetres after `tools/build-trainers.py` normalisation)

All 17: rest == bind, Y up, facing +Z, T-pose (arm drop -0.3 deg, James -1.1). The last column is the rest-world x IBM matrix: a uniform 0.73-1.02 scale left by the build script's object rescale (harmless, but parts cut from these GLBs inherit it).

| id | H | minY | head | neck | chest | hips | crotch | knee | ankle | shoulderW | hipW | upperArm | foreArm | thigh | shin | faceTop | headH | faceW | armDrop | armSide | facing | Cident |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ash | 165 | 0 | 131.2 | 122.7 | 105.9 | 74.3 | 74.3 | 48.1 | 12.4 | 22.8 | 17 | 21 | 21.6 | 26.2 | 35.7 | 148.8 | 26.1 | 18.3 | -0.3 | +X | +Z | C=0.83,0.00,0.00,0.00,0.00,0.83,0.00,0.00,0.00,-0.00,0.83,0.00,-0.00,0.83,-0.02,1.00 |
| elesa | 188.6 | 0 | 161.9 | 155.7 | 133.7 | 112.7 | 112.7 | 69.8 | 14.6 | 19.3 | 18 | 25.1 | 29.4 | 42.9 | 55.2 | 175.8 | 20.1 | 17.3 | -0.3 | +X | +Z | C=0.94,0.00,0.00,0.00,0.00,0.94,0.00,0.00,0.00,-0.00,0.94,0.00,-0.00,0.94,0.01,1.00 |
| hau | 158.9 | 0 | 123.1 | 115.1 | 93.1 | 71.4 | 71.4 | 45.2 | 12.7 | 19.5 | 19.9 | 20.7 | 21.6 | 26.3 | 32.7 | 143.2 | 28.1 | 18.9 | -0.3 | +X | +Z | C=0.79,0.00,0.00,0.00,0.00,0.79,0.00,0.00,0.00,-0.00,0.79,0.00,-0.00,0.79,-0.04,1.00 |
| hexmaniac | 159.5 | 0 | 127.7 | 122.1 | 101.6 | 80.7 | 80.7 | 48.9 | 13.3 | 15.7 | 15 | 20.8 | 22.8 | 31.8 | 35.6 | 143.1 | 21 | 16.5 | -0.3 | +X | +Z | C=0.80,0.00,0.00,0.00,0.00,0.80,0.00,0.00,0.00,-0.00,0.80,0.00,-0.00,0.80,-0.05,1.00 |
| hilbert | 151.4 | 0 | 121.9 | 115.3 | 98.3 | 75.8 | 75.8 | 47.7 | 11 | 20.4 | 15 | 21.2 | 20.2 | 28.1 | 36.8 | 136.8 | 21.5 | 16.2 | -0.3 | +X | +Z | C=0.76,0.00,0.00,0.00,0.00,0.76,0.00,0.00,0.00,-0.00,0.76,0.00,-0.02,0.76,-0.02,1.00 |
| hilda | 157.7 | 0 | 119 | 112.6 | 98.8 | 80.1 | 76.7 | 45.5 | 10.6 | 15.8 | 16 | 20.6 | 20.2 | 31.3 | 34.9 | 133.1 | 20.5 | 16.7 | -0.3 | +X | +Z | C=0.79,0.00,0.00,0.00,0.00,0.79,0.00,0.00,0.00,-0.00,0.79,0.00,0.00,0.79,0.00,1.00 |
| iris | 165 | 0 | 120.1 | 113.6 | 99.7 | 81.7 | 78.5 | 47.3 | 11.7 | 13.6 | 15.2 | 20.5 | 20.1 | 31.2 | 35.6 | 136.9 | 23.3 | 19.7 | -0.3 | +X | +Z | C=0.82,0.00,0.00,0.00,0.00,0.82,0.00,0.00,0.00,-0.00,0.82,0.00,-0.01,0.83,-0.10,1.00 |
| james | 178.2 | 0 | 147.5 | 139.4 | 118.8 | 91.3 | 90.8 | 52.7 | 10.1 | 33.9 | 18.7 | 19.4 | 22 | 38.1 | 42.6 | 163.9 | 24.5 | 18.9 | -1.1 | +X | +Z | C=0.89,0.00,0.00,0.00,0.00,0.89,0.00,0.00,0.00,-0.00,0.89,0.00,0.15,0.89,-0.04,1.00 |
| korrina | 177.6 | 0 | 133.3 | 126.3 | 113.2 | 94.5 | 91.1 | 59.8 | 25 | 15.8 | 16 | 20.6 | 20.2 | 31.3 | 34.9 | 146.1 | 19.8 | 18.3 | -0.3 | +X | +Z | C=0.89,0.00,0.00,0.00,0.00,0.89,0.00,0.00,-0.00,-0.00,0.89,0.00,-0.04,0.89,-0.19,1.00 |
| lyra | 146.6 | 0 | 117.3 | 111.1 | 97.5 | 79 | 75.7 | 44.9 | 10.5 | 12.7 | 15.8 | 20.3 | 19.9 | 30.8 | 34.4 | 129.9 | 18.8 | 17.1 | -0.3 | +X | +Z | C=0.73,0.00,0.00,0.00,0.00,0.73,0.00,0.00,0.00,-0.00,0.73,0.00,0.00,0.73,0.00,1.00 |
| marshal | 185 | 0 | 160.3 | 150.8 | 128.6 | 94.5 | 92.4 | 54 | 9.7 | 40.9 | 35 | 29.1 | 26.2 | 38.3 | 44.4 | 175.1 | 24.3 | 18.8 | 0 | +X | +Z | C=1.02,0.00,0.00,0.00,0.00,1.02,0.00,0.00,0.00,-0.00,1.02,0.00,0.00,0.92,-0.00,1.00 |
| morty | 179.5 | 0 | 149.5 | 141 | 118.4 | 94.3 | 90.3 | 55.8 | 10.8 | 26.8 | 22 | 23.2 | 23.5 | 34.5 | 45 | 160 | 19 | 18.1 | -0.3 | +X | +Z | C=0.90,0.00,-0.00,0.00,0.00,0.90,0.00,0.00,-0.00,-0.00,0.90,0.00,-0.02,0.90,-0.01,1.00 |
| red | 163.3 | 0 | 133.8 | 126 | 103.1 | 82.2 | 77.6 | 47.6 | 10.8 | 22.4 | 16 | 21.5 | 21 | 30.1 | 36.8 | 147.7 | 21.6 | 17.2 | -0.3 | +X | +Z | C=0.82,0.00,0.00,0.00,0.00,0.82,-0.00,0.00,-0.00,0.00,0.82,0.00,0.00,0.82,-0.00,1.00 |
| rosa | 147.2 | 0 | 119 | 114 | 98.8 | 80.1 | 76.7 | 45.5 | 10.6 | 15.8 | 16 | 20.6 | 20.2 | 31.3 | 34.9 | 133.7 | 19.6 | 15.6 | -0.3 | +X | +Z | C=0.74,0.00,0.00,0.00,0.00,0.74,0.00,0.00,0.00,-0.00,0.74,0.00,-0.04,0.74,-0.04,1.00 |
| serena | 165 | 0 | 135.7 | 127.7 | 112 | 90.9 | 87.1 | 51.4 | 12.2 | 16.8 | 17.3 | 23.1 | 22.6 | 35.7 | 39.2 | 151.5 | 23.8 | 19 | -0.3 | +X | +Z | C=0.83,0.00,0.00,0.00,0.00,0.83,0.00,0.00,0.00,-0.00,0.83,0.00,-0.00,0.83,-0.07,1.00 |
| shauntal | 164.7 | 0 | 138.2 | 131.3 | 111.4 | 89.1 | 89.1 | 53.6 | 13.7 | 17.4 | 16 | 21.5 | 22.9 | 35.6 | 39.9 | 152.9 | 21.6 | 19 | -0.3 | +X | +Z | C=0.82,0.00,0.00,0.00,0.00,0.82,0.00,0.00,0.00,-0.00,0.82,0.00,0.00,0.82,-0.11,1.00 |
| skyla | 174.1 | 0 | 136.8 | 127.3 | 109.6 | 87.4 | 87.4 | 51.8 | 12 | 21.9 | 16.2 | 22.9 | 21.8 | 35.6 | 39.9 | 154 | 26.7 | 17.8 | -0.3 | +X | +Z | C=0.87,0.00,0.00,0.00,0.00,0.87,0.00,0.00,0.00,-0.00,0.87,0.00,-0.00,0.87,-0.01,1.00 |

### C2. Proportions vs `red` (percent)

| id | H | head | neck | chest | hips | crotch | knee | shoulderW | hipW | upperArm | foreArm | thigh | shin | headH | faceW | headH/H | upperArm+foreArm / H |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ash | 101 | 98 | 97 | 103 | 90 | 96 | 101 | 102 | 106 | 98 | 103 | 87 | 97 | 121 | 106 | 0.158 | 0.258 |
| elesa | 115 | 121 | 124 | 130 | 137 | 145 | 147 | 86 | 113 | 117 | 140 | 143 | 150 | 93 | 101 | 0.107 | 0.289 |
| hau | 97 | 92 | 91 | 90 | 87 | 92 | 95 | 87 | 124 | 96 | 103 | 87 | 89 | 130 | 110 | 0.177 | 0.266 |
| hexmaniac | 98 | 95 | 97 | 99 | 98 | 104 | 103 | 70 | 94 | 97 | 109 | 106 | 97 | 97 | 96 | 0.132 | 0.273 |
| hilbert | 93 | 91 | 92 | 95 | 92 | 98 | 100 | 91 | 94 | 99 | 96 | 93 | 100 | 100 | 94 | 0.142 | 0.273 |
| hilda | 97 | 89 | 89 | 96 | 97 | 99 | 96 | 71 | 100 | 96 | 96 | 104 | 95 | 95 | 97 | 0.130 | 0.259 |
| iris | 101 | 90 | 90 | 97 | 99 | 101 | 99 | 61 | 95 | 95 | 96 | 104 | 97 | 108 | 115 | 0.141 | 0.246 |
| james | 109 | 110 | 111 | 115 | 111 | 117 | 111 | 151 | 117 | 90 | 105 | 127 | 116 | 113 | 110 | 0.137 | 0.232 |
| korrina | 109 | 100 | 100 | 110 | 115 | 117 | 126 | 71 | 100 | 96 | 96 | 104 | 95 | 92 | 106 | 0.111 | 0.230 |
| lyra | 90 | 88 | 88 | 95 | 96 | 98 | 94 | 57 | 99 | 94 | 95 | 102 | 93 | 87 | 99 | 0.128 | 0.274 |
| marshal | 113 | 120 | 120 | 125 | 115 | 119 | 113 | 183 | 219 | 135 | 125 | 127 | 121 | 112 | 109 | 0.131 | 0.299 |
| morty | 110 | 112 | 112 | 115 | 115 | 116 | 117 | 120 | 138 | 108 | 112 | 115 | 122 | 88 | 105 | 0.106 | 0.260 |
| red | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 0.132 | 0.260 |
| rosa | 90 | 89 | 90 | 96 | 97 | 99 | 96 | 71 | 100 | 96 | 96 | 104 | 95 | 91 | 91 | 0.133 | 0.277 |
| serena | 101 | 101 | 101 | 109 | 111 | 112 | 108 | 75 | 108 | 107 | 108 | 119 | 107 | 110 | 110 | 0.144 | 0.277 |
| shauntal | 101 | 103 | 104 | 108 | 108 | 115 | 113 | 78 | 100 | 100 | 109 | 118 | 108 | 100 | 110 | 0.131 | 0.270 |
| skyla | 107 | 102 | 101 | 106 | 106 | 113 | 109 | 98 | 101 | 107 | 104 | 118 | 108 | 124 | 103 | 0.153 | 0.257 |

### C3. Skeleton vs `red` (64 body joints = 22 core + 30 finger + 12 face)

| id | joints | shared names | body joints present | parent diffs (body) | local rot delta body max/mean deg (worst) | local t dir delta max deg (worst) | bone length ratio min-max (body) | extra joints (not in ref) |
|---|---|---|---|---|---|---|---|---|
| ash | 88 | 72 | 64/64 | Origin<Armature> | 180.0/54.1 (LThigh) | 90.0 (Hips) | 0.33-0.33 | 16: LBagBelt0 LBagBelt1 LBagBelt1_end RBagBelt0 RBagBelt1 RBagBelt1_end LCollar LCollar_end RCollar RCollar_end LLegAdd RLegAdd RJakets RJakets_end LJakets LJakets_end |
| elesa | 93 | 67 | 64/64 | 0 | 180.0/43.4 (Spine0) | 180.0 (Hips) | 1.37-1.37 | 26: LHeadphone RCord0 RCord1 RCord2 RCord3 RCord4 RCord5 RCord6 RCord6_end RHeadphone LCord0 LCord1 LCord2 LCord3 LCord4 LCord5 LCord6 LCord6_end CamPos G_mouth G_tooth G_head G_hair G_metal G_body_ura G_body |
| hau | 89 | 71 | 64/64 | 0 | 180.0/41.9 (Spine0) | 178.2 (Hips) | 0.87-0.87 | 18: LPants LHem RPants RHem LHair0 LHair1_end RHair0 RHair1_end BHair BHair_end Bag_end Cord Cord_end CamPos G_tooth G_hair G_body G_mouth |
| hexmaniac | 118 | 67 | 64/64 | 0 | 180.0/50.0 (LThigh) | 180.0 (Hips) | 0.98-0.98 | 51: LHairA LHairA_end RHairA RHairA_end FHairA FHairA_end LHairB0 LHairB1 LHairB1_end BHair0 BHair1 BHair1_end LBHairB LBHairB_end RBHairB RBHairB_end LBHairA LBHairA_end RBHairA RBHairA_end FHairB FHairB_end RHairB0 RHairB1 RHairB1_end LFDress0 LFDress1 LFDress2 LFDress2_end LDress0 LDress1 LDress2 LDress2_end RFDress0 RFDress1 RFDress2 RFDress2_end RDress0 RDress1 RDress2 RDress2_end BDress0 BDress1 BDress2 BDress2_end CamPos G_body G_hair G_tooth G_mouth G_head |
| hilbert | 80 | 70 | 64/64 | 0 | 180.0/40.6 (Spine0) | 180.0 (Hips) | 0.92-0.92 | 10: LHair LHair_end RHair RHair_end CamPos G_head G_mouth G_tooth G_body_a G_body_b |
| hilda | 80 | 70 | 64/64 | 0 | 180.0/33.8 (LThigh) | 180.0 (Hips) | 0.97-0.97 | 10: LSHair0 LSHair1 LSHair2_end THair0 THair1 THair2 THair3_end RSHair0 RSHair1 RSHair2_end |
| iris | 97 | 69 | 64/64 | 0 | 180.0/53.9 (LThigh) | 90.0 (Hips) | 0.36-0.36 | 28: LHair LHair_end BHair0 BHair1 BHair2 BHair2_end RHair RHair_end Ribbon LSkirtA LSkirtA_end LSkirtB LSkirtB_end LSkirtC LSkirtC_end RSkirtA RSkirtA_end RSkirtB RSkirtB_end RSkirtC RSkirtC_end CamPos G_mouth G_tooth G_Skirt G_Ribbon G_Hair G_body |
| james | 75 | 66 | 64/64 | Origin<Armature.390> | 180.0/33.6 (LThigh) | 180.0 (Hips) | 1.11-1.11 | 9: FHair FHair_end LHair LHair_end RHair RHair_end BHair BHair_end Rose |
| korrina | 95 | 66 | 64/64 | Origin<Armature> | 180.0/62.1 (Spine0) | 0.0 (Hips) | 1.15-1.15 | 29: LTireB LTireA RTireB RTireA FHair FHair_end LHair0 LHair1 LHair1_end RHair0 RHair1 RHair1_end BHair0 BHair1 BHair2 BHair3 BHair3_end LSkirtA LSkirtA_end LSkirtB LSkirtB_end LSkirtC LSkirtC_end RSkirtA RSkirtA_end RSkirtB RSkirtB_end RSkirtC RSkirtC_end |
| lyra | 80 | 68 | 64/64 | Origin<Armature.005> | 180.0/40.2 (LLowerLipA) | 180.0 (Hips) | 0.96-0.96 | 12: LHair LHair_end RHair RHair_end Bag2 Bag3 G_bag G_body_a G_body_b G_face G_mouth G_tooth |
| marshal | 113 | 75 | 64/64 | 0 | 180.0/40.6 (Spine0) | 180.0 (Hips) | 1.15-1.15 | 38: Rknee RLegAdd RLegAdd_end RFHem RRHem RLHem RLegDisc RThighAdd RkneeBack Lknee LLegAdd LFHem LLegAdd_end LLHem LRHem LLegDisc LThighAdd LkneeBack LEyebrowsA REyebrowsA LEyebrowsB REyebrowsB LString LString_end RString RString_end LBand0 LBand1 LBand1_end RBand0 RBand1 RBand1_end CamPos G_mouth G_tooth G_body G_hair G_head |
| morty | 90 | 68 | 64/64 | Origin<Armature.350> | 180.0/46.5 (Spine0) | 0.0 (Hips) | 1.14-1.14 | 22: FrontHair FrontHair_end SideHairLA SideHairLA_end SideHairLB SideHairLB_end TopHair TopHair_end BackHair BackHair_end BackTopHair BackTopHair_end BackScarf0 BackScarf1 BackScarf_end SideScarfL SideScarfL_end SideScarfR SideScarfR_end FrontScarf0 FrontScarf1 FrontScarf_end |
| red | 93 | 93 | 64/64 | 0 | 0.0/0.0 (LShoulder) | 0.0 () | 1.00-1.00 | 0:  |
| rosa | 87 | 67 | 64/64 | 0 | 180.0/40.5 (Spine0) | 180.0 (Hips) | 0.97-0.97 | 20: LSHair0 LSHair_end RSHair0 RSHair_end LTHair0 LTHair1 LTHair2 LTHair3_end RTHair0 RTHair1 RTHair2 RTHair3_end LRibbon RRibbon CamPos G_cap G_hair G_ye G_body G_mouth |
| serena | 102 | 69 | 64/64 | 0 | 180.0/42.2 (LThigh) | 90.0 (Hips) | 0.40-0.40 | 33: BHair0 BHair1 BHair2 BHair2_end LHair0 LHair1 LHair1_end RHair0 RHair1 RHair1_end Bag2 Bag3 LSkirtA LSkirtA_end LSkirtB LSkirtB_end LSkirtC LSkirtC_end RSkirtA RSkirtA_end RSkirtB RSkirtB_end RSkirtC RSkirtC_end CamPos G_head G_hair G_mouth G_tooth G_body_a G_body_b G_body_ura G_bag |
| shauntal | 98 | 67 | 64/64 | 0 | 180.0/53.1 (Spine0) | 179.9 (Hips) | 1.06-1.06 | 31: LHairA LHairB RHairA RHairB BHair FCloth LClothA LClothB LClothC RClothA RClothB RClothC BCloth LRibbon RRibbon LSkirtA LSkirtA_end LSkirtB LSkirtB_end LSkirtC LSkirtC_end RSkirtA RSkirtA_end RSkirtB RSkirtB_end RSkirtC RSkirtC_end Pen Note0 Note1 Note2 |
| skyla | 89 | 69 | 64/64 | 0 | 180.0/49.6 (RShoulder) | 180.0 (Hips) | 1.06-1.06 | 20: RSideHair0 RSideHair1 RSideHair2 RSideHair3 RSideHair3_end LSideHair0 LSideHair1 LSideHair2 LSideHair3 LSideHair3_end THair Thair_end FHairA FHairA_end FHairB FHairB_end LBreast LBreast_end RBreast RBreast_end |

### C4. World rest-orientation delta vs `red` per core joint (degrees): the 90/180 deg axis flips between rips

| id | Origin | Hips | Spine0 | Spine1 | Neck | Head | LShoulder | LArm | LForeArm | LHand | RShoulder | RArm | RForeArm | RHand | LThigh | LLeg | LFoot | LToe | RThigh | RLeg | RFoot | RToe |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ash | 90 | 90 | 90 | 90 | 90 | 120 | 160 | 90 | 145 | 144 | 90 | 90 | 136 | 137 | 120 | 120 | 120 | 120 | 120 | 120 | 120 | 120 |
| elesa | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 90 | 90 | 90 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| hau | 180 | 180 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| hexmaniac | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 180 | 0 | 0 | 0 |
| hilbert | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| hilda | 180 | 0 | 11 | 11 | 9 | 9 | 180 | 180 | 180 | 180 | 90 | 90 | 90 | 90 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 |
| iris | 90 | 90 | 120 | 120 | 120 | 177 | 90 | 90 | 90 | 90 | 90 | 180 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 |
| james | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 |
| korrina | 0 | 0 | 180 | 180 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 |
| lyra | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 0 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 |
| marshal | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| morty | 90 | 180 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| red | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| rosa | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| serena | 90 | 120 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 | 90 |
| shauntal | 180 | 0 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 180 | 180 | 90 | 90 | 0 | 0 | 0 | 0 | 180 | 0 | 0 | 0 |
| skyla | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### C5. Primitives in the built GLBs (one joined mesh, one primitive per material)

| trainer | primitives (material: tris) | images | clips (s) |
|---|---|---|---|
| ash | body_003: 3492, skin_003: 1730, face_003: 548, mouth_003: 280, hair_003: 501 | ch0264_00_satoshi_co 1024x1024 46 KB, ch0264_00_satoshi_face_co 1024x1024 67 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| elesa | skin: 1960, body_yellow: 732, body: 956, metal: 1112, hair: 362, face: 508, metal_blue: 48, mouth: 280 | ch0106_80_kamitsure_co.ktx 1024x1024 44 KB, ch0106_40_kamitsure_01_face_co.ktx 1024x1024 54 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| hau | body: 3274, mouth: 280, skin: 1796, face: 596 | ch0098_00_hau_co 1024x1024 37 KB, ch0098_00_hau_face_co 1024x1024 46 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| hexmaniac | body: 2237, mouth: 280, skin: 1466, hair: 2401, face: 548 | ch0521_60_hexmaniac_co.ktx 1024x1024 40 KB, ch0521_60_hexmaniac_face_co.ktx 1024x1024 49 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| hilbert | body: 3109, mouth: 280, face: 500, skin: 1094, hair: 356 | ch0020_00_toya_co 1024x1024 64 KB, ch0020_00_toya_face_co 1024x1024 70 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| hilda | mouth: 280, body: 2433, hair: 712, skin: 2078, face: 512 | ch0004_00_toko_co.ktx 1024x1024 46 KB, ch0004_00_toko_face_co.ktx 1024x1024 54 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| iris | skin_003: 1642, hair_003: 1682, body_003: 1956, face_003: 492, mouth_003: 280 | ch0092_00_iris_co 1024x1024 31 KB, ch0092_00_iris_face_co 1024x1024 51 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| james | body: 3154, hair: 910, skin: 396, face: 444, mouth: 280, green: 198 | ch0241_00_kojiro_co.ktx 1024x1024 35 KB, ch0241_00_kojiro_face_co.ktx 1024x1024 66 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| korrina | body: 2940, mouth: 302, hair: 646, skin: 1630, face: 496 | ch0012_00_corni_co 1024x1024 42 KB, ch0012_00_corni_face_co 1024x1024 44 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| lyra | mouth: 280, body: 3738, skin: 1407, face: 528 | ch0002_00_kotone_co.ktx 1024x1024 33 KB, ch0002_00_kotone_face_co.ktx 1024x1024 51 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| marshal | body: 2740, mouth: 300, skin: 2032, hair: 154, face: 740 | ch0063_00_renbu_co 1024x1024 32 KB, ch0063_00_renbu_face_co 1024x1024 46 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| morty | body: 3179, hair: 843, skin: 1172, face: 518, mouth: 280 | ch0148_00_matsuba_co.ktx 1024x1024 58 KB, ch0148_00_matsuba_face_co.ktx 1024x1024 33 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| red | mouth: 276, hair: 410, body: 3248, skin: 1474, face: 390 | ch0000_10_red_01_co.ktx 1024x1024 45 KB, ch0000_80_red_face_co.ktx 1024x1024 55 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| rosa | M_skin: 1472, M_hair: 1622, M_yellow: 1138, M_m_pink: 156, M_s_pink: 108, M_s_white: 168, M_face: 552, M_pink: 238, M_blue: 1138, M_white: 494, M_black: 516, M_watch: 88 | ch0101_00_mei_co 1024x1024 62 KB, ch0101_00_mei_face_co 1024x1024 68 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| serena | body: 2778, skin: 1782, hair: 774, face: 512, mouth_003: 252 | ch0130_00_serena_co 1024x1024 42 KB, ch0130_00_serena_face_co 1024x1024 62 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| shauntal | body: 4224, glasses: 38, hair: 416, skin: 444, face: 528, mouth: 280 | ch0024_00_shikimi_co.ktx 1024x1024 37 KB, ch0024_00_shikimi_face_co.ktx 1024x1024 79 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |
| skyla | mouth: 280, hair: 650, body: 3394, skin: 1132, face: 578 | ch0016_00_huuro_co.ktx 1024x1024 41 KB, ch0016_00_huuro_face_co.ktx 1024x1024 47 KB | idle 2.5, idle_fold 2.5, throw 1.333, command 1.533, flinch 0.333, cheer 1, yes 2.5, sad 2.5 |

### C6. Source rips (session scratchpad `pm/<Name>/`, not in the repo): separate mesh objects per character

Collada parsed as text. `skinJ` = joints in the skin controller, `top` = heaviest joints (3ds Max exports name joints `jointN` in the controller). Every rip ships `<id>_co` (body atlas, 1024^2 PNG or 2048^2 `.ktx.png`) + `<id>_face_co` (16-cell expression atlas) + ao/rf maps, and no animations.

| rip | exporter | up / unit | JOINT nodes | mesh objects: node (material, tris, top weights) |
|---|---|---|---|---|
| Ash Ketchum | OpenCOLLADA for 3ds Max | Z_UP / 0.0254 | 78 | G_head.001 (skin, 358, joint4 77 joint5 10 joint8 9); G_body.001 (skin, 1372, joint49 8 joint46 8 joint42 6); G_head (face, 548, joint4 68 joint55 6 joint51 5); G_body (body, 2092, joint2 17 joint8 14 joint45 10); G_bag (body, 958, joint73 33 joint74 28 joint72 16); G_hat (body, 442, joint4 93 joint75 7); G_mouth (mouth, 160, joint4 26 joint0 20 joint52 9); G_tooth (mouth, 120, joint76 50 joint77 50); G_hair (hair, 501, joint4 99 joint5 1) |
| Elesa | Blender 3.2.2 | Z_UP / 1 | 93 | G_body.147 (skin, 1668, Spine1 14 LForeArm 9 RForeArm 9); G_body.148 (body_yellow, 678, Spine1 43 Hips 29 Spine0 12); G_body.149 (body, 908, RLeg 17 LLeg 17 Spine1 14); G_body.150 (metal, 276, RFoot 25 LFoot 25 RLeg 14); G_body_ura.013 (body_yellow, 54, Hips 34 LThigh 33 RThigh 33); G_hair.088 (hair, 362, Head 97 Neck 3 Spine1 0); G_head.153 (skin, 292, Head 85 Neck 9 LowerJaw 5); G_head.154 (face, 508, Head 71 LowerLip 5 UpperLip 4); G_metal (metal, 836, Head 31 LHeadphone 18 RHeadphone 18); G_metal.001 (metal_blue, 48, RCord4 22 LCord4 22 RCord5 14); G_metal.002 (body, 48, Head 100); G_mouth.095 (mouth, 160, Head 35 UpperLip 16 LowerJaw 14); G_tooth.088 (mouth, 120, UpperTeeth 50 LowerTeeth 50) |
| Hau | Blender 2.79.0 | Z_UP / 1 | 89 | G_tooth (mouth, 120, UpperTeeth 50 LowerTeeth 25 LowerJaw 18); G_hair (body, 248, BHair 77 Head 23); G_mouth (mouth, 160, Head 48 LowerJaw 22 UpperLip 12); G_body (body, 3026, Head 24 Spine1 10 Bag0 8); G_body_001 (skin, 1796, Head 20 LHand 5 RHand 5); G_body_002 (face, 596, Head 74 LowerLip 5 RSideLip 4) |
| Hex Maniac | Blender 3.2.2 | Z_UP / 1 | 118 | G_tooth.102 (mouth, 120, UpperTeeth 50 LowerTeeth 50); G_mouth.077 (mouth, 160, LowerJaw 35 UpperJaw 30 RSideLip 6); G_body.106 (body, 2192, Spine1 12 BDress2 9 LForeArm 8); G_body.107 (skin, 1194, LHand 10 RHand 10 LLeg 6); G_hair.102 (hair, 2401, BHair0 29 Head 19 BHair1 16); G_hair.103 (body, 45, Head 100); G_head.230 (skin, 272, Head 88 LowerJaw 10 Neck 2); G_head.231 (face, 548, Head 69 LowerJaw 5 LSideLip 5) |
| Hilbert | Blender 2.79.0 | Z_UP / 1 | 80 | G_mouth (mouth, 160, Head 46 LowerJaw 21 UpperLip 12); G_tooth (mouth, 120, UpperJaw 25 UpperTeeth 25 LowerTeeth 25); G_body_b (body, 1021, Spine1 33 Bag1 18 Spine0 14); G_head (face, 500, Head 70 LowerLip 6 LSideLip 5); G_head_001 (skin, 256, Head 75 Neck 12 LowerJaw 8); G_body_a (body, 2088, Head 13 Hips 11 LLeg 11); G_body_a_001 (hair, 356, Head 91 LHair 4 RHair 4); G_body_a_002 (skin, 838, LHand 10 RHand 10 LFingerA2 3) |
| Hilda | Blender 3.2.2 | Z_UP / 1 | 80 | Hilda (Tepig) (mouth+4, 6015, Head 18 Spine1 7 Hips 6) |
| Iris | OpenCOLLADA for 3ds Max | Z_UP / 0.0254 | 79 | G_body.003 (hair, 518, joint9 18 joint5 18 joint10 16); G_Hair.001 (hair, 1164, joint11 29 joint18 29 joint19 23); G_body.002 (body, 1404, joint13 11 joint20 10 joint24 10); G_Hair (body, 72, joint19 44 joint15 17 joint18 16); G_Ribbon (body, 174, joint28 100); G_Skirt (body, 306, joint31 19 joint30 16 joint32 15); G_body.001 (face, 492, joint19 69 joint39 6 joint42 5); G_body (skin, 1642, joint19 22 joint13 8 joint76 5); G_tooth (mouth, 120, joint78 56 joint77 26 joint36 19); G_mouth (mouth, 160, joint19 50 joint42 21 joint35 12) |
| James | Blender 3.2.2 | Z_UP / 1 | 75 | G_body.281 (body, 2962, Hips 17 Spine1 10 RLeg 4); G_hair.184 (hair, 910, Head 74 BHair 17 RHair 3); G_head.343 (skin, 396, Head 85 LowerJaw 8 Neck 6); G_head.344 (face, 444, Head 69 LSideLip 5 RSideLip 5); G_mouth.191 (mouth, 160, Head 39 LowerLip 17 UpperLip 10); G_rose (green, 198, Rose 100); G_rose.001 (body, 192, Rose 100); G_tooth.183 (mouth, 120, UpperTeeth 50 LowerTeeth 50) |
| Korrina | Blender 2.80.75 | Z_UP / 1 | 95 | G_tooth (mouth, 138, UpperTeeth 37 UpperJaw 24 LowerTeeth 22); G_body_ura (body, 120, Hips 22 LSkirtB 14 RSkirtB 14); G_mouth (mouth, 164, Head 49 LowerJaw 20 UpperLip 10); G_hair (hair, 536, BHair3 21 BHair0 18 BHair1 14); G_body (body, 2238, Spine1 14 Hips 9 LFoot 9); G_body.001 (skin, 1416, LArm 10 RArm 10 LLeg 6); G_gear (hair, 18, Head 58 FHair 42); G_gear.001 (body, 40, LHand 100); G_head (body, 542, Head 98 LowerJaw 2); G_head.001 (skin, 214, Head 70 Spine1 18 Neck 11); G_head.002 (hair, 92, Head 99 Neck 2); G_head.003 (face, 496, Head 72 LSideLip 5 RSideLip 5) |
| Lyra | Blender 3.2.2 | Z_UP / 1 | 80 | Lyra (Chikorita) (mouth+3, 5953, Head 27 Spine1 7 Bag3 7) |
| Marshal | Blender 2.79.0 | Z_UP / 1 | 113 | G_mouth (mouth, 160, Head 31 LowerJaw 24 UpperJaw 20); G_tooth (mouth, 140, LowerTeeth 33 UpperJaw 22 UpperTeeth 22); G_body (body, 2740, Hips 20 Spine1 9 RHand 5); G_body_001 (skin, 1496, RArm 11 LArm 11 Spine1 7); G_hair (hair, 154, Head 100); G_hair_001 (skin, 150, Head 100); G_head (skin, 386, Head 93 LowerJaw 7); G_head_001 (face, 740, Head 65 UpperLip 5 LowerLip 4) |
| Morty | Blender 3.2.2 | Z_UP / 1 | 90 | G_body.231 (body, 2218, Hips 13 Spine1 9 LForeArm 7); G_bodyparts.012 (body, 961, Spine1 47 Head 24 BackScarf1 6); G_hair.150 (hair, 843, Head 67 BackHair 17 SideHairLB 4); G_hand.002 (skin, 832, LHand 7 RHand 7 LFingerA2 4); G_head.265 (skin, 340, Head 55 LowerJaw 25 Spine1 12); G_head.266 (face, 518, Head 60 LowerJaw 11 LowerLip 7); G_mouth.153 (mouth, 160, Head 31 LowerJaw 28 UpperLip 9); G_tooth.146 (mouth, 120, LowerTeeth 43 UpperTeeth 39 UpperJaw 9) |
| Red | Blender 3.2.2 | Z_UP / 1 | 93 | Red (Snorlax) (mouth+4, 5798, Head 21 Hips 6 Bag0 6) |
| Rosa | Blender 2.79.0 | Z_UP / 1 | 87 | G_hair (M_hair, 1622, Head 77 RTHair2 4 LTHair2 4); G_ye (M_yellow, 910, Hips 56 RThigh 22 LThigh 21); G_mouth (M_m_pink, 156, UpperJaw 30 Head 24 LowerJaw 21); G_cap (M_s_pink, 108, Head 100); G_cap_001 (M_s_white, 168, Head 100); G_body (M_skin, 1472, Head 24 RHand 7 LHand 6); G_body_001 (M_face, 552, Head 81 LowerLip 4 LSideLip 4); G_body_002 (M_pink, 238, Spine1 39 LRibbon 19 RRibbon 19); G_body_003 (M_blue, 1138, Spine1 13 LLeg 10 RLeg 10); G_body_004 (M_white, 494, Spine1 53 Hips 24 Spine0 18); G_body_005 (M_black, 516, RThigh 24 LThigh 24 Hips 23); G_body_006 (M_watch, 88, LForeArm 100); G_body_007 (M_yellow, 228, LFoot 50 RFoot 50) |
| Serena | OpenCOLLADA for 3ds Max | Z_UP / 0.0254 | 82 | G_body_a.001 (skin, 1464, joint21 7 joint40 7 joint20 6); G_head (skin, 318, joint46 60 joint42 18 joint47 13); G_body_a (body, 1562, joint46 28 joint42 13 joint50 13); G_hair.001 (body, 16, joint54 50 joint56 50); G_bag (body, 364, joint57 56 joint58 22 joint60 11); G_body_ura (body, 146, joint44 16 joint66 15 joint61 15); G_body_b (body, 690, joint44 29 joint20 29 joint43 9); G_hair (hair, 774, joint46 28 joint54 16 joint69 12); G_head.001 (face, 512, joint46 71 joint75 5 joint79 4); G_tooth (mouth, 120, joint80 50 joint81 50); G_mouth (mouth, 132, joint46 43 joint45 20 joint71 12) |
| Shauntal | Blender 3.2.2 | Z_UP / 1 | 98 | G_body_a.007 (body, 3814, Spine1 8 Hips 7 Spine0 5); G_body_a.008 (glasses, 38, Head 100); G_body_b.003 (body, 220, Hips 16 RSkirtB 15 LSkirtB 14); G_hair.007 (hair, 416, Head 84 LHairB 3 RHairB 3); G_head.013 (skin, 444, Head 58 Spine1 24 Neck 7); G_head.014 (face, 528, Head 71 LowerLip 6 RSideLip 4); G_mouth.008 (mouth, 160, Head 47 LowerJaw 21 UpperLip 12); G_note (body, 100, Note1 43 Note2 43 Note0 15); G_pen (body, 90, Pen 100); G_tooth.008 (mouth, 120, UpperTeeth 50 LowerTeeth 50) |
| Skyla | Blender 3.2.2 | Z_UP / 1 | 89 | Bag.001 (mouth+4, 168, Bag1 68 Bag0 32); Skyla (mouth+4, 5866, Head 24 Spine1 8 Hips 5) |
