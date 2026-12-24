# Trainer customiser: architecture

How to turn the 3D trainer picker into a creator that builds your own trainer from ripped pieces ("frankenstein"), end to end:
slots, the shared skeleton, the build pipeline that moves rip parts onto it, seams, colour, faces, packaging, runtime assembly in
three.js, save and online formats, the Z-A creator screen, and a phased plan that starts with parts already on disk.

Written 2026-12-24 against `0c8b6836` and that day's working tree. Two lanes are editing `public/ui/za-theme.js` (K1) and
`src/battle/*` (S2) right now, so functions are named, not line-numbered. Read `docs/customiser/rip-sources.md` first: this
doc builds on its game survey and only repeats what the design needs.

**Legend.** **[M]** measured locally for this doc (scripts in a scratch folder: GLB joint/rest/mesh dumps with
`@gltf-transform/core`, Blender 4.2 renders, `sharp` WebP sizes). **[V]** read in source or docs. **[U]** unverified.

---

## 0. Decisions on one screen

1. **One skeleton for everyone: the Let's Go player rig.** Chase (`tr0001_00_hero`) and Elaine (`tr0002_00_heroine`) have the
   same 82 joints at the same rest positions (max difference 0.000 units) [M]. Call it **`gf-teen-1`**. Male and female are
   one skeleton; "body type" only swaps the leg sculpt.
2. **Fourteen Let's Go characters already stand on that skeleton** (census of all 99 trainer folders, §16): ten exactly
   (body joints within 0.02 units, local rest rotations within 1.6°: Chase, Elaine, Trace, Misty, Agatha, Camper, Picnicker,
   the Psychic and the two "juvenile" NPCs) and four at +6% size (Red, Blue, `tr0089`, `tr0090`) [M]. Their hair, faces,
   hats, shoes, bags and outfits are drop-ins. **Phase 0 needs no download and no Blender refit.**
3. **Two build tiers.** Tier A (node, exact): same-skeleton donors are re-bound by joint name through their own inverse
   binds. Tier B (Blender 4.2): other skeletons go through per-bone scaled skinning into the canonical rest, a push-out against
   the canonical body, and weight transfer. Both write the same part format.
4. **A part is a geometry GLB shared by all its colourways + WebP textures**, listed in one `public/avatar/index.json`. Saves
   and online messages carry part ids only.
5. **One vertex layout and one material graph for every part** (plus one for the player eyes), so any look uses the same
   few GPU pipelines: no new shader stalls when an item changes. Colours are uniforms.
6. **Hiding is an index rebuild, not a shader trick**: per-part occlusion bitsets over the base body's triangles. A
   `positionNode` would cost every part its own outline material (§1 F13).
7. **Faces**: the player faces' eye sheet (open / half / closed) + the separate iris layer, through the iris path `toon.ts`
   already has; NPC faces' 2×4 sheets with painted irises. Blinks and expressions by UV cell.
8. **Clips**: stopgap = today's 8 clips baked once onto `gf-teen-1`, with runtime twist-bone drivers for the arm clipping.
   The real fix is native Game Freak clips on this exact rig (own Let's Go RomFS), or Sun/Moon clips if their bones match.
9. **UI**: `TrainerScene` becomes the creator on VISUAL-PLAN's stage + list grid (menus §5c, "built for the customiser"):
   slot chips, item grid, detail strip, swatch row, pose control on the stage, one primary bar. Package M owns it, after K1.1.
10. **Phases**: 0 = Let's Go parts on disk, tops and bottoms as outfit sets → 1 = full base body, free mixing, dye → 2 =
    Tier B parts (glasses, coats, gloves), battle merge → 3 = native clips → 4 = more kits (Sword/Shield, Z-A).

---

## 1. Measured facts that drive the design

| # | Fact | Consequence |
|---|---|---|
| F1 | All 26 GLBs in `../PokeSolo/assets/converted/tr*.glb` share **82 joint names** under their `tr<id>` root node (spine, jaw and lip joints, 30 finger joints, `L/RArmEX`, `L/RForeArmEX`, `loc_*` locators, `CamTgt*`). Each file's inverse binds match its rest to ≤ 2e-4 [M] | One naming scheme for every Let's Go donor; their binds can be trusted for re-binding |
| F2 | Chase vs Elaine: identical rest positions and rotations on all 82 compared joints [M] | M and F share `gf-teen-1`; their parts cross over with no maths |
| F3 | Same skeleton as Chase (body joints ≤ 0.02 units, rest rotations ≤ 1.6°, only lip and face locators differ by 0.75-5 units): Trace `tr0003`, Misty `tr0009`, Agatha `tr0020`, Camper `tr0034`; and four folders not in `converted/`: Picnicker `tr0035_00_girlscout`, `tr0049_00_psychic` (+ a `_02` colourway), `tr0083_00_juvenilem`, `tr0084_00_juveniles` [M] | Eight drop-in donors besides the two player kits |
| F4 | Red `tr0022`, Blue `tr0023`, and `tr0089_00_blue`, `tr0090_00_fairy` (not converted yet): same joint axes, about 6% bigger (body joints +7 to +8 units) [M] | Drop-ins after an inverse-bind rebind (Tier A step 3) |
| F5 | Other templates (§16): adult (Brock, Erika, Bill, the swimmers…) rest rotations 5-17° off at Spine3, shoulders and arms, 155-196 tall; kid (Bug Catcher, Youngster, child m/f) 102-109 tall [M] | Tier B, except rigid props (§4.4) |
| F6 | One body sculpt under the clothes: 86-88% of Trace's and Elaine's arm-skin vertices lie within 0.05 units of Chase's; Misty's 67% (her piece adds shoulders and midriff). Legs differ by sex (3.5% shared) [M] | A base body can be unioned from donor skin pieces; "body type" matters below the hips only |
| F7 | Let's Go bodies are cut to their outfit. Elaine's skin is hands, forearms, neck and lower legs only; Misty's adds shoulders, upper arms and the midriff; nobody in the teen family has chest, pelvis or upper-thigh skin. The adult swimmers carry full skins (4,114 and 4,208 tris) [M, renders] | Phase 0 sells top + bottom + skin as one outfit; a full base body needs Tier B on a swimmer (Phase 1) |
| F8 | Chase's hair is open on top under the cap (render with the cap hidden) [M] | Hair needs `fit: 'under-hat'`; hats need a hair clip volume |
| F9 | Player eyes: `eye_col` holds 3 cells of 512×256 (open, half, closed) in the left half of a 1024² sheet, sclera alpha 0; the iris is a separate `eye_lyc` 512×256 layer (4 colours, `_00` grey); the 4 `eye_col` variants match the 4 skin sheets (same skin colour within 2 levels) and paint the hair's shadow on the forehead as a darker skin shade, so they follow skin tone, not hair colour. NPC eyes (Misty): a 2×4 sheet with painted irises: open, half, closed, angry \| sad [M] | Two face layouts in metadata; the iris goes through `toon.ts`'s existing `layer1` path with `under: true` |
| F10 | Per player body: 19 painted designs for each of tops, bottoms, cap, shoes and bag (new patterns, not recolours), plus 4 skin, 4 hair and 4 iris textures. All of Chase's as WebP q85: 1.13 MB; Elaine's 1.22 MB [M] | About 190 items from two bodies for 2.4 MB |
| F11 | Geometry only (no vertex colours, no extra UV sets), quantised + meshopt: 139-193 KB per whole trainer of 7.0-8.5k tris [M] | About 15-25 KB per part |
| F12 | Let's Go vertex colours are shading data, not colour (`src/bake.ts` switches them off) [V] | Strip `COLOR_0` at build |
| F13 | `toonOutlinePass` draws every toon material twice and shares **one** outline material, unless the material has a `positionNode` (three's `ToonOutlinePassNode._getOutlineMaterial`) [V] | No vertex-collapse hiding; hide with the index buffer |
| F14 | Online guest: the `start` branch of `onData` (online.js) builds `NET.cfg` with no `cpu` / `remote` flag on either side, `makeSide` (sim battle.js) copies those flags as false, and `trainerFor()` treats every side without them as the local player's, so a guest who has picked a 3D trainer sees it on **both** sides. The host never sees the guest's pick (nothing sends it) [V] | Fix it while adding looks: decide "mine" by side index |
| F15 | The rig ships `CamTgtHead / CamTgtBust / CamTgtBody / CamTgtFoot` targets and `loc_ob_ball` on the right hand [M] | Stage framing per slot; the thrown ball starts in the hand |
| F16 | PokeSolo's own converter (`WEBSITE/engine/tools/gfbmdl/conv.py`, Blender 3.2 + its patched `io_gfbmdl`) converts the 73 Let's Go folders that `batchall.sh` skipped. Run with `--background --factory-startup --disable-autoexec` into a scratch folder, skipping `pipeline.sh`'s DDS → PNG step (it writes sidecars into the rip folders), so the scan GLBs carry no textures: all 73 converted (two are Pokémon ghost rigs, not people) [M] | The donor pool grows without a download (§15 R1, §16) |

---

## 2. Slots

"Req" = always filled (a default if the look names none). "P0" = Phase 0 items from the teen-template donors on disk.

| Slot | Req | Binding | P0 sources | Hides on the base body | Rules | Colour |
|---|---|---|---|---|---|---|
| Body | yes | skinned skin pieces | `m`: Chase's skin; `f`: Elaine's hand, leg and neck pieces | n/a | Picks the leg sculpt and the stance (`idle` or `idle_fold`) | Skin tone: the 4 Let's Go tones now, dye in Phase 1 |
| Face | yes | skinned: Head, jaw, lips | Player faces: Chase, Elaine. Painted faces: Trace, Misty, Red, Blue, Camper, Agatha, Picnicker, the Psychic, `tr0083`, `tr0084`, `tr0089`, `tr0090` (14 in all) | n/a | Brings face skin, eyes, mouth and teeth | Skin tone; iris on player faces |
| Hair | yes | skinned: Head + hair chains | The same 14 donors (Elaine's and `tr0089`'s are two meshes; Misty's adds a side tail) | scalp | `fit: 'under-hat'` hair (Chase, Red, Camper) is listed only while a hat is on | 4 player hair textures now, dye later |
| Hat | no | rigid on Head | Chase cap ×19, Elaine cap ×19, Red's cap, the Camper/Picnicker hat (one mesh, two textures) | n/a | Clips hair inside its volume (§5.5) | Designs |
| Glasses | no | rigid on Head, placed by `loc_eff_eye` | none (P2: Blaine, Lorelei, swimmer goggles) | n/a | | Dye |
| Top | yes | skinned | Chase ×19, Elaine ×19 | chest, belly, back, upper arms (occlusion) | P0: other donors' tops only inside an Outfit | Designs; dye in P2 |
| Outer | no | skinned + chains | Agatha's cape (inside her outfit in P0) | the top's sleeves (P2) | `spread` | Dye |
| Bottom | yes | skinned | Chase ×19, Elaine ×19 | pelvis, thighs | `excl` with one-piece outfits | Designs |
| Legs | no | a texture layer on the body (tights, socks); geometry for thick socks | none (P2: Youngster socks) | shins, feet | | Dye |
| Shoes | yes | skinned: Foot, Toe (+ Leg for boots) | Chase ×19, Elaine ×19, Trace, Misty, Red, Blue, Agatha, Camper/Picnicker boots, `tr0083`, `tr0089`, `tr0090` (48) | feet (+ shins) | | Designs |
| Bag | no | skinned: Spine3 / shoulder + bag chains | Chase ×19, Elaine ×19, Trace, Red, Blue, `tr0089`, `tr0090` (43) | n/a | | Designs |
| Gloves | no | skinned: hand, fingers | none (P2: four adult rigs, §16) | hands | | Dye |
| Extras | no | rigid or skinned | Camper's and Picnicker's neckerchiefs; Agatha's ribbons; `tr0090`'s sketchbook (a held prop on the hand) | n/a | at most 2 | Dye |
| Outfit (P0 only) | | top + bottom + their skin pieces from one NPC | Trace, Misty, Red, Blue, Camper, Picnicker, Agatha, the Psychic (aura meshes dropped), `tr0083`, `tr0084`, `tr0089`, `tr0090` (12) | replaces the body skin | excludes Top and Bottom | as painted |

The Outfit slot exists because of F7: an NPC's top only looks right over that NPC's own cut skin. Phase 1's full base body
retires it into Top and Bottom.

---

## 3. The canonical skeleton `gf-teen-1`

**Recommendation S1. Build it from Chase, keep Game Freak names, ship it as `public/avatar/rig.glb` + `rig.json`.**
- **Change:** `tools/build-avatar.mjs` `loadRig()` (new). Read `../PokeSolo/assets/converted/tr0001_00_hero.glb`; compute every
  joint's world rest, including the root node `tr0001_00` (rotation −0.5, −0.5, −0.5, 0.5); drop the 10 mesh-named joints
  (`tr0001_00_*Skin`) and Chase's own chains (`HairA`, `HairB`, `Bag`, `BagA1-3`, `BagB1-4`); bake the root rotation into the
  rest so the exported root is identity; scale ×0.01 (game units are centimetres: Chase is 1.37 m with the cap, 1.26 m without).
  Facing stays +Z, which is what `TrainerView`'s yaw (`atan2(-x, -z)`) expects.
- **The 82 joints:** `Origin`; `Waist → Spine1 → Spine2 → Spine3 → Neck → Head`; `Waist → Hips → L/R Thigh → Leg → Foot → Toe`;
  `Spine3 → L/R Shoulder → Arm (+ArmEX) → ForeArm (+ForeArmEX) → Hand → Finger A-E 1-3` (A thumb … E little);
  `Head → UpperJaw (UpperLip, L/RUpperLipA, UpperTeeth)`, `LowerJaw (LowerLip, L/RLowerLipA, LowerTeeth)`, `L/RSideLip`;
  locators `loc_eff_head/eye/mouth`, `loc_bd_01-03`, `loc_ob_obj`, `loc_ob_ball`; `CamTgtBody/Bust/Head/Foot`.
- **Part bones** (hair, skirt, cape and bag chains) are not in the rig. Each part GLB carries its own, named
  `p<slot>_<donor>_<bone>` (e.g. `phair_misty_Hair1`) so no two parts collide, parented to a rig joint by name.
- **Clips** key rotations on rig joints, translation on `Waist` (and `Origin`) only, no scale. `L/RArmEX` and `L/RForeArmEX`
  are driven at runtime when a clip doesn't key them (§9.4).
- **Bone axes:** a child sits along +Y of its parent's frame (`LForeArm` at (0, 17.29, −1.8) in `LArm`), so the twist axis is
  local +Y. Measure it per joint at load (`child.position` normalised) rather than hard-coding it.
- **Why:** F1-F4. Every Let's Go donor already uses these names, and Sword/Shield, Z-A and the 3DS games come from the same
  studio pipeline [U for their names: verify per kit with `avatar-check`].
- **Verify:** `node tools/avatar-check.mjs --rig` prints 82 joints, height 1.37 m, root identity; loading `rig.glb` in
  `lab.html` next to the Chase GLB shows the joints on top of each other.

**S2. Name maps for other sources** live in `tools/avatar/maps/<source>.json` (rig name ← source name):

| `gf-teen-1` | Masters EX rips | Quaternius UAL1 / UAL2 (stopgap clips) |
|---|---|---|
| `Waist` (+ `Hips` left at rest) | `Hips` | `DEF-hips` / `pelvis` |
| `Spine1`, `Spine2`, `Spine3` | `Spine0`, (none), `Spine1` | `DEF-spine.001`, `.002`, `.003` / `spine_01`, `_02`, `_03` |
| `Neck`, `Head` | same | `DEF-neck`, `DEF-head` / `neck_01`, `Head` |
| `L/RShoulder`, `L/RArm`, `L/RForeArm`, `L/RHand` | same | `DEF-shoulder/upper_arm/forearm/hand.L` / `clavicle/upperarm/lowerarm/hand_l` |
| `L/RFingerA-E 1-3` | `L/RFinger?0-2`, letters re-sorted by position, thumb first (`finger_names()` in `build-trainers.py`) | `DEF-thumb.01-03`, `DEF-f_index…` / `thumb_01-03`, `index_01…` |
| `L/RThigh`, `L/RLeg`, `L/RFoot`, `L/RToe` | same | `DEF-thigh/shin/foot/toe` / `thigh/calf/foot/ball` |

Masters rips need the `ch\d+_\d+_<name>_` prefix stripped first (the regex in `build()` of `build-trainers.py`).

---

## 4. Build pipeline (parts from rips onto the shared skeleton)

### 4.1 Files

| File | Kind | Job |
|---|---|---|
| `tools/avatar/sources.json` | hand-written | Donors, which of their meshes make which part, flags |
| `tools/build-avatar.mjs` | node (`@gltf-transform/*`, `sharp`, `meshoptimizer`: already dev dependencies) | Rig, Tier A rebind, texture crop and WebP, packing, `index.json` |
| `tools/avatar/refit.py` | Blender 4.2, `--background --factory-startup --disable-autoexec` | Tier B refit for other skeletons; writes `tools/avatar/out/<id>.glb` for `build-avatar.mjs` to pack |
| `tools/avatar/masks.mjs` | node + `sharp` | Dye masks, reference luminance, automatic item names |
| `tools/avatar-check.mjs` | node | Validation; fails the build |
| `tools/avatar/maps/*.json`, `tools/avatar/names.json`, `tools/avatar/regions.json` | data | Bone maps, name overrides, body regions |
| `tools/build-trainers.py` | Blender | Gains a `--rig gf` mode for the stopgap clips (§4.7) |
| `src/bake.ts` | dev page | `?set=avatarParts` thumbnails, `?set=trainers3d` preset busts |

Source rips stay outside the repo. The 17 Masters rips sit in another session's temp folder today, which a reboot can wipe:
move them next to `../PokeSolo/assets/` before Phase 2 needs them.

### 4.2 `sources.json`

```jsonc
{
  "kit": "lgpe",
  "rig": { "from": "../PokeSolo/assets/converted/tr0001_00_hero.glb", "drop": ["^tr\\d+_\\d+_", "^Hair[AB]$", "^Bag"] },
  "donors": {
    "chase": { "glb": "../PokeSolo/assets/converted/tr0001_00_hero.glb", "tex": "../PokeSolo/assets/LGPE-Trainers/chara/data/tr/tr0001_00_hero" },
    "misty": { "glb": "../PokeSolo/assets/converted/tr0009_00_water.glb" },
    "red":   { "glb": "../PokeSolo/assets/converted/tr0022_00_red.glb" },
    "lorelei": { "glb": "../PokeSolo/assets/converted/tr0018_00_ice.glb", "tier": "B", "map": "lgpe-adult" }
  },
  "parts": [
    { "id": "lg.chase.top", "slot": "top", "donor": "chase", "meshes": ["tops"], "body": "m", "variants": "tops_col_(\\d\\d)" },
    { "id": "lg.chase.hair", "slot": "hair", "donor": "chase", "meshes": ["hair"], "fit": "under-hat", "variants": "hair_col_00_(\\d\\d)" },
    { "id": "lg.chase.cap", "slot": "hat", "donor": "chase", "meshes": ["cap"], "rigid": "Head", "variants": "cap_col_(\\d\\d)" },
    { "id": "lg.misty.face", "slot": "face", "donor": "misty", "meshes": ["face", "mouth", "tooth"], "eyes": "npc" },
    { "id": "lg.misty.outfit", "slot": "outfit", "donor": "misty", "meshes": ["tops", "bottoms", "skin", "leg"], "excl": ["top", "bottom"] },
    { "id": "lg.lorelei.glasses", "slot": "glasses", "donor": "lorelei", "meshes": ["glasses"], "rigid": "Head", "place": "loc_eff_eye" }
  ]
}
```

`meshes` match the converted node names `tr<id>_<name>Skin`. `variants` is a regex over the donor's texture folder; each
match becomes an item that shares the mesh. `col_99` equals `col_00_00` and is skipped.

### 4.3 Tier A: same-skeleton donors (`tools/build-avatar.mjs`)

| Step | Function | What it does | Verify |
|---|---|---|---|
| A1 | `loadRig()` | §3 S1; writes `public/avatar/rig.glb` (joint nodes, no mesh) and `rig.json` (names, parents, local TRS, world rest, height, locators) | `avatar-check --rig` |
| A2 | `extractPart(donor, spec)` | The named primitives only; keep exactly `POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0` (drop `COLOR_0`, F12, and the `TEXCOORD_1/2` the Blender 3.2 converter adds) | attribute list in the check |
| A3 | `rebind(prim, donorSkin, rig)` | Per vertex `M = Σ wᵢ · R(nameᵢ) · IBMᵈᵢ` (R = rig world rest, IBMᵈ = the donor's inverse bind): positions × M, normals × M⁻ᵀ. For F3 donors M ≈ I; for Red and Blue it carries the +6% delta. Joint indices remapped by name; donor-only joints become part bones whose rest = M of their nearest rig ancestor × donor rest. New inverse binds = inverse of the new world rests. Then ×0.01 and the baked root rotation | every IBM × rig rest ≈ I (A7) |
| A4 | `cropTexture(prim, img)` | NPC parts share one `body_col` 1024² sheet (F7 renders): crop to the part's UV islands + 8 px, remap UVs, resize to ≤ 512 (≤ 256 for hats, shoes and glasses), WebP q85 / alpha q90. Player-kit sheets (one 512² per slot) are kept whole | sizes in `index.json` |
| A5 | `writeMesh()` | `weld`, `dedup`, `quantize` (position 14, normal 8, UV 12), `meshopt` → `public/avatar/mesh/<meshId>.glb`; textures → `public/avatar/tex/<texId>.webp` | ≤ 30 KB per mesh (F11) |
| A6 | `writeIndex()` | `public/avatar/index.json` (§8.2) | schema check |
| A7 | run `tools/avatar-check.mjs` | §4.6 | exit code 0 |

### 4.4 Tier B: other skeletons (`tools/avatar/refit.py`)

Arguments: `--canon public/avatar/rig.glb --body tools/avatar/base-body.glb --donor <file> --map tools/avatar/maps/<src>.json
--part <spec.json> --out tools/avatar/out/<id>.glb`. Reuse `import_any()` (Collada UV-name fix, texture sidecars),
`facing_fix()` and the prefix regex from `build-trainers.py`.

1. **Fit transform per donor bone:** `Fᵦ = C(c) · Sᵦ · D(b)⁻¹`, with C and D the canonical and donor world rests and `Sᵦ` a
   scale in the canonical bone's frame:
   - along the bone (+Y): canonical length / donor length, from each bone to its mapped child;
   - across: girth ratio = median distance from the bone axis of the body vertices weighted ≥ 0.5 to it, clamped 0.8-1.25;
   - `Head`: uniform, from the inter-eye distance (`loc_eff_eye` + eye-mesh box);
   - unmapped donor bones (hair, skirt, coat tails) inherit the nearest mapped ancestor's F.
2. **Skin into the canonical rest:** `v' = Σ wᵢ Fᵦᵢ v`; `n' = normalize(Σ wᵢ Fᵦᵢ⁻ᵀ n)`. This is the bind-pose fit: the
   donor's own weights carry each vertex with its bone, so sleeves follow the canonical arm lengths.
3. **Push-out:** `mathutils.bvhtree.BVHTree.FromObject(base_body, depsgraph)`. For each part vertex, `find_nearest()` gives
   point and normal; when the signed distance is below the margin (0.004 m for tight parts, 0.006 m for an outer layer
   measured against the default top), move it to point + normal × margin. Then 3 Laplacian passes over the displacement
   only, so no creases.
4. **Weights:**
   - tight parts (tops, bottoms, gloves, legwear, shoes): `DataTransfer` modifier from the base body (`VGROUP_WEIGHTS`,
     `POLYINTERP_NEAREST`, `REPLACE`), core groups only. The garment then bends exactly like the skin under it, which is what
     stops sleeves and arms crossing;
   - loose parts (skirt flaps, capes, coat tails): keep the donor's chain weights where they exceed 0.3 and blend
     `w = mix(transfer, donor, looseness)`;
   - rigid parts: one group at weight 1.
5. **Clean-up:** `vertex_group_clean(limit=0.01)` → `vertex_group_limit_total(limit=4)` → `vertex_group_normalize_all()`.
6. **Chains:** add the part's bones to a copy of the canonical armature with F applied to heads and tails, named per §3.
7. **Export** the part (skin, no animation, no vertex colours); `build-avatar.mjs` packs it like a Tier A part.
8. **QA:** pose the canonical armature in 6 test poses (arms 60° down, arms forward, arms crossed, crouch, forearm twist ±60°,
   cheer) and count part vertices with negative signed distance to the body. Fail above 0.5% in any pose.

**Rigid accessories need no Blender.** A hat, glasses or goggles from any Let's Go template is one similarity transform:
`R(Head) · S · D(Head)⁻¹`, with S from the inter-eye distance and the translation snapped `loc_eff_eye` to `loc_eff_eye`.
Put it in `build-avatar.mjs` as `rigidFit()`.

### 4.5 Masks, names, thumbnails (`tools/avatar/masks.mjs`, `src/bake.ts`)

- **Skin** (every skin-material texture): texels within ΔE 18 of the sheet's dominant skin colour (median under the
  skin-weighted triangles), minus the dark-red mouth interior.
- **Player eye sheets:** R = every texel that differs between `eye_col_00_00` and `eye_col_00_03` (skin and the forehead
  shadow, F9), so the sheet dyes with the skin and the four per-tone sheets collapse into one.
- **Hair:** every texel within 40° hue of the dominant hair colour (ties and clips stay painted).
- **Fabric** (Phase 2, NPC parts): k-means, k ≤ 3, on the UV-covered texels; keep clusters above 8% coverage and 0.15
  saturation → R, G, B. Store each channel's mean luminance as `ref`.
- **Names:** dominant cluster colour → nearest of 24 colour names + the slot noun ("Navy cap", "Red jacket"); NPC parts get
  "Misty's top"; overrides in `tools/avatar/names.json`. The 190 player-kit designs have no names in the rip.
- **Thumbnails:** `src/bake.ts` `?set=avatarParts` renders each item on the default look at 128² →
  `public/avatar/thumb/<partId>.webp` (about 4 KB). `?set=trainers3d` (menus §5d step 5) does the 17 presets.

### 4.6 `tools/avatar-check.mjs`

Fails on any of:
- a skin joint that is neither in `rig.json` nor in the part's `bones`;
- an inverse bind × rig world rest off identity by more than 1 mm or 0.5° (decode quantisation first);
- more than 4 influences, weights not summing to 1 ± 1e-3, any weight under 0.005;
- attributes other than the five in A2, or different component types between parts (one vertex layout, §8.3);
- more than one material, vertex colours, or an alpha mode other than OPAQUE / MASK;
- tris above 3,000 per part (face 1,200, hair 2,400), a texture above 512² (eye sheets 512×768);
- duplicate ids, a required slot without a default, an `under-hat` hair with no hat, an `occl` length that isn't the base
  body's triangle count / 32;
- the default look above 15,000 tris, or `public/avatar` above 40 MB.

### 4.7 Clips

| File | When | How |
|---|---|---|
| `public/avatar/clips-ual.glb` | Phase 0 stopgap | `tools/build-trainers.py --rig gf`: `MAP` keys renamed to §3's names (`Waist` takes the UAL hips and root motion, `Hips` stays at rest), `AIM` likewise, finger chains `A-E 1-3`. Bake once onto `rig.glb`, export the clips without a mesh |
| `public/avatar/clips-lgpe.glb` | Phase 3 | Native clips (§15 R2). No retarget: same skeleton |
| `tools/avatar/clipmap.json` | always | Native clip names → `TrainerView`'s vocabulary: `idle, idle_fold, throw, command, flinch, cheer, yes, sad` |

Strip translation tracks from every clip except `Waist` and `Origin` (scale those by leg-length ratio when a clip comes from
another skeleton), so a clip never drags joints back to its source's proportions.

---

## 5. Seams and hiding

### 5.1 Regions

21 coarse regions for UI logic and debugging: `neck, chestU, chest, belly, backU, backL, pelvis, armUL, armUR, armLL, armLR,
handL, handR, thighL, thighR, shinL, shinR, footL, footR, scalp, ears`. Assigned per base-body triangle by majority skin
weight (`Spine3` → chest or upper back by normal, `Spine1/2` → belly or lower back, `Hips/Waist` → pelvis, `LArm` → `armUL`…),
then hand-fixed in Blender as a face attribute `region`. Stored in `tools/avatar/regions.json`.

### 5.2 Occlusion bitsets (what actually hides)

- **Build** (`build-avatar.mjs` `occlusion(part, body)`, Phase 1): a body triangle is hidden by a part when its 3 vertices
  and centroid, cast outward along the body normal, all hit the part within 0.03 m **and** the hit lies at least 0.015 m from
  the part's open boundary edges. That margin is the overlap at neck, waist, wrists and ankles: skin stays under every hem,
  so bending never opens a gap. Stored as base64 `occl` (one bit per body triangle; about 500 bytes at 4k tris).
- **Runtime** (`src/avatar/assemble.ts` `applyHides()`): `hidden = OR(occl of every equipped part)`; the body's index buffer
  is rebuilt from the visible triangles (Uint16, under 0.2 ms at 4k tris) on every equip. The geometry's attributes stay
  shared; only the index is per character.
- **Why not a shader mask:** F13; and hidden triangles cost no fill.

### 5.3 Layer order

`body 0 < legs 1 < shoes 2 < bottom 3 < top 4 < outer 5 < bag, gloves 6 < hair 7 < hat 8 < glasses 9`. A top with
`tucked: true` sits under the bottom (3 / 4 swap). Tier B pushes each layer at least 0.004 m outside the one below. In
Phase 2 a part may also carry `occlParts` bitsets against a lower part (an open jacket hiding the top's sleeves).

### 5.4 Waist and cuffs

Rest-pose overlap of 0.02 m between a top's hem and a bottom's waistband, checked by `avatar-check` on the default pair. At
wrists and ankles the body skin always continues 0.015 m under the cuff (§5.2 margin).

### 5.5 Hats and hair

- A hat carries `clip`: an ellipsoid in `Head` space (centre and radii, fitted at build to the crown's inside, shrunk 2%).
  Every part material has a `hatClip` uniform; hair fragments inside the ellipsoid are discarded. Radius 0 = off, so the
  graph is the same for every part (§8.3).
- Hair with `fit: 'under-hat'` (F8) shows only with a hat. When the hat comes off, `resolveLook()` swaps to its `full`
  partner when it has one, otherwise to the slot default.

### 5.6 Skirts, capes and bulky sleeves

Their chains come with the part (Let's Go `L/RSkirtA-C1-3`, cape bones). `spread` (degrees, per part) widens the arms
(§9.4); Phase 2 adds spring chains.

---

## 6. Colour

### 6.1 Phase 0: texture variants

The 19 designs per slot are items (F10), and skin tone, hair colour and iris are 4-way texture swaps. No shader work.

### 6.2 Phase 1: dye in the toon material

**Recommendation C1.** `src/engine/toon.ts`: split `toonifyCharacter`'s inner `conv()` into an exported
`toonMaterial(src, fx, extra?)`, so avatars build their materials through the same code. Add a dye path to it:

```ts
// dye: R/G/B mask channels recolour to the part instance's colours; painted shading survives through luminance
const D = extra?.dye;                                   // { mask: Texture, ref: [number, number, number] }
const c = [uniform(new Color()), uniform(new Color()), uniform(new Color())];
const m = texture(D?.mask ?? BLACK_1x1, uv());
const base = materialColor, lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
const dyed = (u: typeof c[0], ref: number) => vec3(u).mul(lum.div(Math.max(ref, 0.02))).min(vec3(1));
let rgb = mix(base.rgb, dyed(c[0], D?.ref[0] ?? 1), m.r);
rgb = mix(rgb, dyed(c[1], D?.ref[1] ?? 1), m.g);
rgb = mix(rgb, dyed(c[2], D?.ref[2] ?? 1), m.b);
t.colorNode = vec4(rgb, base.a);                        // compose after the iris layer when both exist
t.userData.dye = c;                                     // AvatarBody.colour() writes these
```

- **Same graph for every part:** non-dyeable parts get a 1×1 black mask, so the pipeline is shared (§8.3). Uniforms live on
  the material, not on `ToonFx`: each part has its own colours.
- **Dye, not an HSV shift, by default.** A hue rotation keeps a pattern's own hue spread but lands on a colour nobody picked;
  the luminance dye lands exactly on the swatch. Where a painted part should keep its two-tone pattern (a gradient scarf), a
  per-channel `mode` uniform (0 dye, 1 hue shift + saturation and value scale in TSL) switches it, still in the same graph.
- **Lips:** the skin mask's G channel can carry the painted lips (separate from the mouth interior), for a lip colour swatch.
- **Skin unification:** every skin-material part (faces, body pieces, ears) gets the skin mask, with `ref` = its own sheet's
  skin luminance. Each donor's painted tone then converges on the chosen tone while its blush and shading stay.
- **Palettes** in `index.json`: skin 8 (including the 4 sampled Let's Go tones), hair 16 (8 natural, 8 bold), iris 10,
  fabric 24.
- **Why:** free colour without per-colour textures; luminance keeps the painted ink lines dark and the highlights light.
- **Verify:** at each skin tone, sample face and forearm in a 1536×864 capture: ΔE under 3 between them. All 24 fabric
  swatches on Chase's top: the outline and fold shading stay visible.

---

## 7. Faces

**Recommendation E1. `src/avatar/face.ts` `AvatarFace`**, a slim cousin of `EyeController` driven by face metadata:

| Layout | Cells (row, column); V step 0.25, U step 0.5 | Iris |
|---|---|---|
| `player` (Chase, Elaine) | open (0,0), half (1,0), closed (2,0) | `eye_lyc` layer |
| `npc` (Misty etc.) | open (0,0), half (1,0), closed (2,0), sharp (3,0), sad (0,1) | painted |

- **Iris:** on the part's source material set `userData.layer1 = { map: eye_lyc, xf: [2, 4, 0, 0], amount: 1, under: true }`
  before `toonMaterial()`; the existing iris composite in `toon.ts` puts it under the sclera holes, and the raw UV keeps it
  still while the sheet's offset steps rows. The composite must return alpha 1 (today it returns the sheet's alpha, 0 in the
  holes), or a fade or any later `alphaTest` would punch through the eyes. Gaze: nudge `xf[2]` by ±0.04 toward the camera.
  Phase 1: `eye_lyc_00` is grey, so an iris-colour uniform multiplied into the layer gives any eye colour from one file.
- **Blink:** `EyeController`'s timing (every 2.6-5.6 s, 0.16 s, half rows in and out).
- **Expressions per clip:** `flinch` → sharp (player faces: half), `sad` → sad (player: half), `command` → sharp, `cheer` →
  closed + jaw open (no ^ ^ cell in Let's Go sheets), `yes` → open.
- **Mouth:** `LowerJaw` offsets (open 14°, wide 22°) and ±0.4 cm `L/RSideLip` for smile and frown, with `EyeController`'s
  `apply()` drive so a clip's own keys win. This is a small procedural layer; native face data (`<id>_face.json` from §15 R2)
  replaces it.
- **Verify:** 30 s on the turntable with each face: blinks seen, no iris showing through closed lids, the iris doesn't slide
  when the sheet steps.

**Atlases, not separate eye, brow and mouth meshes.** Every Let's Go face is a face mesh + eye meshes reading a cell sheet
(eyes, lashes and brows painted together) + a bone-driven mouth mesh. Separate brow or eye meshes would need geometry and
UVs no rip has, plus 2-3 more draw calls per character. So the Face slot swaps whole face units, and mixing eyes across faces
comes later as **eye styles**: an NPC's cells re-laid at build time onto the player face's eye UV layout (an affine per face,
from the two eye meshes' UV boxes), with their painted irises and the iris layer switched off. Phase 2, and only if the
warped cells read well on the turntable.

---

## 8. Packaging

### 8.1 Layout

```
public/avatar/
  index.json        slots, palettes, parts, presets (about 80 KB at 300 parts)
  rig.glb           82 joints (locators included), no mesh (about 20 KB)
  clips-ual.glb     the 8 stopgap clips on the rig (Phase 0)
  clips-lgpe.glb    native clips (Phase 3)
  mesh/<meshId>.glb one skinned part, quantised + meshopt, no texture (15-30 KB)
  tex/<texId>.webp  base colour, ≤ 512² (eyes 512×768), q85 (5-20 KB)
  mask/<texId>.webp dye masks (Phase 1)
  thumb/<partId>.webp 128² item tiles (about 4 KB)
public/trainers/    the 17 Masters presets, unchanged
```

### 8.2 `index.json` and the types

```ts
// src/avatar/types.ts
export type Slot = 'body' | 'face' | 'hair' | 'hat' | 'glasses' | 'top' | 'outer' | 'bottom' | 'legs' | 'shoes' | 'bag' | 'gloves' | 'extra' | 'outfit';
export interface PartDef {
  id: string;                 // stable and never reused: 'lg.chase.top.06'
  slot: Slot; name: string; src: string;          // 'Navy jacket', "Let's Go: Chase" (credits + description)
  kit: 'lgpe';                // parts mix within a kit; a future Sword/Shield kit gets its own rig
  body?: 'm' | 'f';           // fits one leg sculpt only
  mesh: string; tex: string; mask?: string;
  dye?: { n: 1 | 2 | 3; ref: number[]; def: string[] };
  occl?: string;              // base64 bitset over the base body's triangles (Phase 1)
  layer: number; tucked?: boolean;
  rigid?: string;             // joint name for rigid parts
  bones?: string[];           // part bones it brings
  spread?: number;            // arm abduction in degrees for bulky layers
  fit?: 'full' | 'under-hat'; full?: string;      // hair
  clip?: [number, number, number, number, number, number];   // hat: ellipsoid in Head space
  eyes?: 'player' | 'npc'; iris?: string;         // face
  needs?: Slot[]; excl?: Slot[];
  tris: number; kb: number;
}
export interface Look {
  v: 1; kit: 'lgpe';
  preset?: string;            // a whole Masters preset (TRAINER_LIST id): everything else ignored
  body: 'm' | 'f'; skin: number; idle?: 'idle' | 'idle_fold';
  parts: Partial<Record<Slot, string>>;
  col?: Partial<Record<Slot, string[]>>;          // '#rrggbb', up to 3 per slot
  iris?: string;
}
export type TrainerSpec = { kind: 'preset'; id: string } | { kind: 'avatar'; look: Look; key: string };
```

`index.json` = `{ v, kit, rig, clips, height, slots: [{ id, name, glyph, required, default, focus, palette }], palettes,
parts: PartDef[], presets: [{ id, name, look } | { id, name, whole: 'trainers/red.glb' }] }`. Recipe presets (Chase, Elaine,
Misty, Red, Blue…) are looks; the 17 Masters trainers are whole presets.

### 8.3 One vertex layout, shared material graphs

Every part: the five attributes of A2 with the same quantised types; one `MeshToonNodeMaterial` built by `toonMaterial()`
with the dye and `hatClip` nodes always present, opaque, no `alphaTest`, DoubleSide. No Let's Go part texture has alpha below
0.5 except the player eye sheets' sclera holes (3.5% of the sheet), which the iris composite fills [M]; the caps' MASK flag
cuts nothing, so export them as OPAQUE. Two graphs in all: parts, and the player eyes with the iris layer. Then any look
draws with the same main, blended-twin (`setFade`), outline and shadow pipelines, so
`Battle3D.load()` warms them once per session instead of once per trainer. **Verify:** open the creator, equip 20 items in a
row, and watch the console and frame times: no pipeline build after the first avatar.

### 8.4 Budget

| Item | Phase 0 | Phase 1 | Cap |
|---|---|---|---|
| Player-kit textures, both bodies (F10, measured) | 2.4 MB | 2.4 MB | |
| NPC part textures (about 60 crops × 15-30 KB) | 1.4 MB | 1.8 MB | |
| Geometry (about 90 meshes × 15-30 KB) | 2.0 MB | 3.0 MB | |
| Rig, clips, index, thumbnails (about 300 × 4 KB) | 1.5 MB | 1.8 MB | |
| **Total** | **≈ 7 MB** | **≈ 9 MB** | 40 MB (rip-sources §1); the site stays under 1 GB |

Battle memory: about 10 textures of 512² per trainer (≈ 13 MB of GPU memory with mips).

---

## 9. Runtime assembly (three.js)

### 9.1 Modules

| File | Exports |
|---|---|
| `src/avatar/types.ts` | §8.2 |
| `src/avatar/index.ts` | `loadAvatarIndex()`, `partById()`, `loadRig()` (cached `rig.glb` + clips), `loadMesh(meshId)`, `loadTex(texId)` (caches: one promise per file; textures `flipY = false`, sRGB, as `GLTFLoader` sets them) |
| `src/avatar/look.ts` | `DEFAULT_LOOK`, `cleanLook(raw)`, `resolveLook(look)` (defaults, `body` / `excl` / `needs` / `fit` rules, hide bitset, spread), `randomLook(seed, keep?)`, `lookKey(look)` (stable string) |
| `src/avatar/assemble.ts` | `buildAvatar(look, opts?)` → `AvatarBody`; `bindPart()`; `applyHides()` |
| `src/avatar/face.ts` | `AvatarFace` (§7) |
| `src/avatar/drivers.ts` | `AvatarDrivers`: twist bones, arm spread, springs (Phase 2), head look-at |
| `src/avatar/merge.ts` | Phase 2: `mergeAvatar(body)` |

### 9.2 `AvatarBody`

```ts
export interface AvatarBody {
  readonly root: Group;            // rig joints + every part mesh; TrainerModel adds this
  readonly clips: AnimationClip[];
  readonly fx: ToonFx;             // one flash / tint / rim / fade set for the whole body
  readonly face: AvatarFace; readonly drivers: AvatarDrivers;
  readonly height: number;         // rest height in metres, before TRAINER_SCALE
  locator(name: 'CamTgtHead' | 'CamTgtBust' | 'CamTgtBody' | 'CamTgtFoot' | 'loc_ob_ball'): Object3D | undefined;
  equip(slot: Slot, id: string | null): Promise<void>;   // swaps in place: the old mesh stays until the new one is ready
  colour(slot: Slot, k: number, hex: string): void;      // live dye
  dispose(): void;                 // own materials, index buffers and part bones; never shared geometry or textures
}
```

### 9.3 One skeleton per character, parts bound to it

Every part on a character binds to **one** `Skeleton`: the 82 rig joints in `rig.json` order, then the chain bones of the
parts that bring any. One bone-matrix upload per character per frame, one set of bones for the mixer.

- **Load time, once per part file** (`index.ts` `prepareMesh()`): remap `skinIndex` from the part's own joint list to rig
  order by name; chain joints get placeholder indices `82 + k`. Part skins stay minimal (only the joints they use) so the
  files don't each carry 82 inverse binds. The cached geometry is then ready for any character.
- **Per character** (`assemble.ts`): `bones = [...rigJoints, ...chains]`, `inverses = [...rigInverses, ...chainInverses]`.
  When the set of chain parts changes, rebuild the `Skeleton` and re-bind every mesh; a chain part gets a per-instance copy of
  `skinIndex` with its `82 + k` placeholders moved to its chain's offset. Parts with no chains share the cached attribute.

```ts
// tex: the item's base colour (loadTex(def.tex)), awaited first: mesh GLBs carry no texture
function bindPart(av: AvatarRig, part: PreparedMesh, fx: ToonFx, def: PartDef, tex: Texture): SkinnedMesh {
  const geo = new BufferGeometry();                    // shares the cached attributes; owns its index (hides)
  for (const [k, a] of Object.entries(part.geometry.attributes)) geo.setAttribute(k, a);
  geo.setIndex(part.geometry.index);
  if (part.chain.length) geo.setAttribute('skinIndex', offsetChain(part, av.chainOffset(def.id)));
  const mesh = new SkinnedMesh(geo, toonMaterial(part.material, fx, { map: tex, ...extrasFor(def) }));
  mesh.bind(av.skeleton, new Matrix4());               // rig inverses for core joints: avatar-check pinned every part to them
  mesh.frustumCulled = false;                          // skinned bounds lie; a body is one small thing
  av.root.add(mesh); toonTrack(fx, mesh, true);
  return mesh;
}
```

- Only the `SkinnedMesh` joins the character, never the part GLB's node tree: its copies of `Head` would give the mixer two
  targets with one name. Chain bones are cloned once per character under their rig parent, with their unique names.
- `toonTrack(fx, mesh, add)` (new in `toon.ts`) keeps `setFade`'s mesh list right when parts come and go.
- Rigid parts (`def.rigid`) are plain meshes parented to that joint; their one-joint skin exists only for `avatar-check`.
- **Verify:** `av.skeleton.bones.length` = 82 + the equipped chains; equipping a hat or a top doesn't rebuild the skeleton;
  `lab.html?avatar` counts one distinct `Skeleton` under each character.

### 9.4 Per-frame drivers (after `mixer.update`)

- **Twist** (`L/RArmEX`, `L/RForeArmEX`) when the playing clip has no tracks for them: swing-twist split of the hand's local
  rotation about the forearm's +Y; `ForeArmEX` takes 0.6 of the twist, `ArmEX` takes −0.5 of the upper arm's. Without this,
  a hand twist pinches the wrist and the cuff cuts into the forearm (one cause of the "arms clipping" report).
- **Spread:** `max(spread)` over equipped parts, applied as abduction about the body's forward axis, scaled by how far the arm
  hangs (none when it's raised).
- **Look-at:** head 30% and iris toward the camera on the turntable; toward its own Pokémon in battle.
- **Springs** (Phase 2, a setting, off on low quality): damped springs on part chains only when the clip doesn't key them.
- **Verify:** `lab.html?avatar` runs every clip × 24 frames, CPU-skins the arm and torso vertices
  (`SkinnedMesh.getVertexPosition`) and counts forearm and hand vertices inside capsules round `Spine1-3`. Report per clip,
  and compare against today's Masters trainers: the new rig must clip less on every clip.

### 9.5 Battle merge and LOD (Phase 2)

Two trainers of 10-14 parts are about 30 primitives × (main + outline + shadow). If `renderer.info.render.drawCalls` or the
GPU frame shows them, `mergeAvatar()` merges every part except the eyes into one `SkinnedMesh` on a unified bone list, packs
the textures into a fixed-slot 2048² atlas on a 2D canvas, and bakes the dye into that atlas behind the loading screen (about
40 ms). That leaves 2 primitives per trainer. The creator keeps unmerged parts for live swaps. There is no geometric LOD:
7-9k tris is already cheap, and the near trainer fades out.

---

## 10. Integration with today's code, file by file

| File, function | Change | Why | Verify |
|---|---|---|---|
| `src/battle/trainer.ts` `trainerFor()` | Becomes `trainerFor(p, avoid, mine: boolean): TrainerSpec`. For `mine`: STORE `avatar3d` (a valid look), else `trainer3d` (a preset id). For the other side: `p.look` when it has one; a CPU whose sprite names a recipe preset (Red, Blue in `trainers.json`) gets that Let's Go look, in the arenas' own art style; else today's sprite match and name hash. The `!p.cpu && !p.remote` test goes (F14) | Looks become the default; presets keep working | Profile with each kind; both pick paths |
| `src/battle/trainer.ts` `TrainerModel` | Constructor takes `(key, body: Object3D, clips, rest, fx)`; `static spawn(spec)` builds presets as today (`loadTrainer`, `cloneSkinned`, `toonifyCharacter`) or avatars via `buildAvatar()`; `update(dt)` runs the mixer, then `face.update` and `drivers.update`; `dispose()` calls `AvatarBody.dispose()` | One trainer class for both kinds, same `play()` / `busy()` | Throw, flinch, cheer, sad all fire on an avatar in battle |
| `src/battle/trainer.ts` scale | `AVATAR_FIT = 1.6 / rigHeight` before `TRAINER_SCALE` (Let's Go teens are 1.37 m, the Masters presets about 1.65 m) | Avatars and presets read the same size at the arena edge | Side-by-side capture of Red (preset) and a look |
| `src/battle/trainer.ts` `TrainerView` | Takes a spec. On `throw`, the ball VFX starts at `locator('loc_ob_ball')` when there is one | The ball leaves the hand | Frame-step the send-out |
| `src/battle/battle3d.ts` `load()` | `const me = cfg.me ?? 0`; `this.specs = [0, 1].map((i) => specForSide(cfg, i, me))`, where side `me` uses my look and the other side uses `cleanLook(cfg[side].look)` or a preset. Preload rig, clips, meshes and textures; warm-up key `'avatar'` once per session (§8.3) | Fixes F14 and syncs online looks | Guest and host each see both looks; no second warm-up for a new look |
| `src/battle/battle3d.ts` `attach()` | `new TrainerView(s, this.world, this.specs[s.idx])` instead of re-picking from `Side` flags | `makeSide` drops `look` and, on a guest, both flags | as above |
| `src/battle/stage.ts` | New `avatar(look, x, y, w, h, { clip, focus, yaw })`: keeps one `AvatarBody`, diffs the look and calls `equip` / `colour` (no rebuild, no flash). Framing from `CamTgtHead` (face, hair, hat, glasses), `CamTgtBust` (top, outer, bag, gloves), `CamTgtBody` (bottom, legs), `CamTgtFoot` (shoes), whole body otherwise; 320 ms easeInOutCubic dolly; the user's drag yaw on top of today's sway. Keep `trainer(id, …)` for presets. S1's pastel backdrop and shadow floor apply to both | Live creator preview | 1536×864 captures per slot focus: head never cropped |
| `src/r3d.ts` | Add `avatarIndex` (null until `loadAvatarIndex()` resolves), `avatar(look, x, y, w, h, opts)`, `avatarReact(clip)`, `cleanLook(raw)`, `randomLook(seed?)`, and in Phase 2 `avatarBust(look, x, y, w, h)` | `za-theme.js` reaches 3D only through `R3D` | `R3D.avatarIndex.parts.length > 0` in the console |
| `src/engine/toon.ts` | `toonMaterial()` split out of `toonifyCharacter`; dye and `hatClip` nodes (§6.2, §5.5); `toonTrack()` | §8.3 | §6.2 verify |
| `src/bake.ts` | `?set=avatarParts`, `?set=trainers3d` (§4.5) | Item tiles, preset tiles | Files under `public/avatar/thumb/` |
| `src/lab.ts` | `?avatar`: clip QA table (§9.4) + a grid of random looks | Polish evidence | Table and grid saved via `/__save` |
| `src/game/globals.d.ts` | Type `R3D` and `Look` for the UI-facing calls | Typos caught | `tsc` |

---

## 11. Save format (STORE)

| Key | Value | Notes |
|---|---|---|
| `avatar3d` | `Look` (§8.2), saved by the primary bar | Loaded through `cleanLook()`; an invalid or missing part falls back to the slot default, never throws |
| `trainer3d` | preset id (today) | Kept. On first load with no `avatar3d`, the look becomes `{ v: 1, kit: 'lgpe', preset: trainer3d, … }` |
| `avatar3dSaved` | up to 8 named looks (Phase 3) | "Saved looks" chip |

Undo is an in-memory stack of 20 looks per visit, not stored. STORE writes go to localStorage (core.js `STORE`): a look is
under 500 bytes.

---

## 12. Online

**Recommendation O1.** `public/ui/online.js` is generated, so the change goes into `tools/import-ui.mjs`'s `online.js` patch
list, three anchors, each matching once:
- `cleanPeer`: after `cleanSprite(p?.sprite), team` add `look: window.R3D && R3D.cleanLook ? R3D.cleanLook(p?.look) : null`;
- `me()`: add `look: STORE.get('avatar3d', null)` to the returned object;
- the guest's `hello` (`NETSYNC.send({ t: 'hello', … avatar: m.avatar, team: m.team })`): add `look: m.look`.

The host's `start` message already sends `host: h` (from `me()`) and the cleaned `guest`, so both looks reach both screens
with no new message type.
- **Validation:** `cleanLook()` keeps the shape (short id strings per known slot, `#rrggbb` colours, an in-range skin index,
  a preset id from `TRAINER_LIST`) and drops everything else; it runs before the index may have loaded. `resolveLook()` then
  drops ids the index doesn't know. Nothing from a peer is used as a URL or code (the rule written above `cleanTeam` in
  online.js).
- **Version skew:** an unknown id (the peer has newer parts) falls back to that slot's default. Old clients ignore `look`.
  No `ONLINE.VERSION` bump.
- **Size:** about 300-500 bytes of JSON per look; the existing `part` splitting is not needed.
- **Verify:** host and guest with different looks: each screen shows both, at the right ends of the arena (after F14's fix).

---

## 13. The creator screen (Z-A, VISUAL-PLAN)

Package **M** owns `TrainerScene` (VISUAL-PLAN §3.2). It lands with or after M's P2 ("Profile + 3D trainer"), on K1.1's
helpers (`zaTabs`, `zaRow`, `zaPrimaryBar`, the cursor, `zaPennant`, `zaDesc`, `zaPrompts`, `zaCues`, `zaVisit/zaExit`,
`zaMenuGo`) and S1's stage backdrop. New code goes in M's `MENUS` section; any missing kit helper is used behind a `typeof`
guard with a `// VISUAL-PLAN: wants K1` note (§3.4).

### 13.1 Layout (design frame 1536×864, u)

```
x→ 0  96                                                 856 888                                        1440
 64              [Q] PROFILE   ‹◆›  3D TRAINER ━━━━━━ [E]                                    (zaTabs, as today's plan)
120  ┌──────────────────────────────────────────────────┐ [Presets][Body][Face][Hair][Hat][Glasses][Top] ▸ [⇄]  120-156
     │ Player                               (pastel)    │ ┌─[glyph] Navy cap ───────────── LET'S GO · CHASE ┐ 168-224
     │ Custom trainer                                   │ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐                       236-308
     │ ◣IN USE▷                                         │ │  ││✓ ││  ││  ││  ││  ││  │  7 × 72u tiles, pitch 80
     │                                                  │  …                                                 316, 396, 476
     │              avatar on the turntable             │                                      ▼             (zaCues)
     │                                          [zoom]  │ ┌ Colour   ● ● ● ●✓● ● ● (palette)  ┐               576-626
     │            ‹  Idle  ›   (pose, on the stage)     │ ┌[⏎]│       USE THIS LOOK          ┐                640-720
720  └──────────────────────────────────────────────────┘
754  ────────────── Navy cap. From Chase's wardrobe in Let's Go. ──────────────
830          [⏎] Wear   [Z][C] Slot   [R] Randomise   [Ctrl][Z] Undo                   [Esc] Back ━━━━━
```

| Piece | Geometry (u) | Look and behaviour |
|---|---|---|
| Tabs | `zaTabs(F, ['Profile', '3D trainer'], 1, ['ph-identification-card', 'ph-person'], …)` | As menus §5c; Q / E (pad LB / RB) |
| Stage | x 96, y 120, 760×600, r 14, clipped 3D hole (menus §5d step 1) | `R3D.avatar(look, …, { clip, focus, yaw })`. Pastel backdrop, shadow floor, no stroke. Drag to turn (the sway resumes 3 s after release); wheel or the zoom glyph switches body ↔ the slot's focus. Loading: the 2D pastel + `zaBusy`, no text |
| Name block | (124, 164) | Player name `ZABody` 44u ink, sub "Custom trainer" or the preset's name `ZABodyR` 18u ink 60%; mint `IN USE` pennant when the draft equals the saved look |
| Pose | centred at (476, 684), 50u slab `rgba(255,255,255,0.55)`, r 8 | `‹ Idle ›` in `ZABody` 20u ink; inline caret glyph buttons; values in proper case (Idle, Throw, Command, Cheer, Thumbs up, Flinch, Defeat, Arms folded); focusable |
| Slot chips | y 120-156, 28u tall, `ZABody` 16u, gap 6u | Active chip mint with ink text; Z / C (pad LT / RT); scrolls to keep the active one in view; the `ph-shuffle` inline glyph at the right end randomises. Glyphs: users-three, person, smiley, scissors, baseball-cap, eyeglasses, t-shirt, hoodie, pants, sock, sneaker, backpack, hand, sparkle (all in `@phosphor-icons/core`; add to `build-icons.mjs` and `ZI.preload`) |
| Detail strip | x 888, y 168, 552×56, `zaInfoCard`'s white strip only | Slot glyph 24u `inkL` at +32u, item name `ZABody` 28u `inkL` at +60u, source chip right (`chip #1c2a44`, `ZADisp` 12u: "LET'S GO · CHASE", "MASTERS EX") |
| Item grid | 7 × 4 visible, 72u tiles at pitch 80, from (888, 236) | Tile r 8, idle `row`, the 128² thumbnail inset 4u; focused = lit `litA → litB` + the cursor pointing down (24u, small tiles); in use = ✓ in `cue` at top right. Optional slots start with a None tile (`ph-prohibit`). Disabled items (`under-hat` hair with no hat, the wrong body) = `dis` with no hot rect. `zaCues` + rail when it scrolls |
| Colour row | x 888, y 576, 552×50, a `zaRow` | Label "Colour" (or "Colour 1/2/3" cycling with carets for multi-channel parts); 8 swatch discs r 14u from x 1080, pitch 40; ✓ inside the one in use (ink or white by contrast); the focused disc gets the cursor; a `ph-palette` disc opens the full palette card over a scrim. Hidden when the item has no dye and no variants |
| Primary | `zaPrimaryBar(888, 640, 552, 80, 'USE THIS LOOK')` | Saves to STORE, `R3D.avatarReact('yes')`; when the draft equals the saved look it shows the lit `IN USE` state (menus §5c) |
| Description | `zaDesc` | "{Item}. From {donor}'s wardrobe in Let's Go." / slot lines / "Red. A complete trainer from Pokémon Masters EX. Its pieces can't be changed." |
| Prompts | `zaPrompts`, at most 4 | Keyboard: `[⏎] Wear · [Z][C] Slot · [R] Randomise · [Ctrl][Z] Undo`. Pad: `[A] Wear · [LT][RT] Slot · [Y] Randomise · [X] Undo` |

### 13.2 Behaviour

- **Focus regions:** chips → strip (not focusable) → grid → colour row → primary; pose on the stage is reachable with ←
  from the grid's first column. One lime cursor per screen (§2.4).
- **Override of menus §5c, flagged:** in a slot view ↑ ↓ ← → move in the grid; the pose cycles only when the pose control has
  focus. The trainer list of §5c becomes the Presets chip's grid.
- **Wear** applies to the draft at once (the stage swaps the part in place); the primary bar saves. Back with an unsaved draft
  arms Back (§2.4 armed state: "Leave without saving? Esc again"), and Esc again leaves.
- **Presets chip:** tiles for the recipe presets (the 14 Let's Go characters as they appear in the game) and the 17 Masters
  trainers (busts from `?set=trainers3d`). A whole preset disables the other chips (`dis`); wearing any part from
  another chip switches the look back to parts, starting from the default.
- **Randomise** (`randomLook`): the body, skin tone and face first, then hair (under-hat only with a hat), a hat 45% of the
  time, an outfit or player top and bottom, shoes, a bag 60%; hair natural 85% / bold 15%; fabric colours from an analogous
  or complementary pair of the palette; then `resolveLook()`. One undo step.
- **Motion:** §1.7 tokens: tiles pop 0.85 → 1 over 180 ms, 30 ms stagger, on a chip change; the strip's name swaps with the
  value-cycle motion; the stage dolly 320 ms. Sounds: `zaSfx` `move` / `cycle` / `confirm` / `primary` / `back` / `deny`.
- **Mouse:** hover moves focus, the wheel scrolls the grid, drag turns the stage, wheel over the stage zooms.
- **Phone (`zaC()`):** stage on the top 45%, chips, a 5-column grid, the colour row; tap to wear, drag to turn.

### 13.3 Verify (adds to VISUAL-PLAN §4.2 "3D trainer")

- 1536×864, 1920×1080, 1280×720, keyboard and pad: columns 96-856 | 888-1440; chips 120-156; primary 640-720; one lime cursor;
  no stroke around the stage; the stage corners sample as the teal ground.
- 12 random looks × 8 poses: no hole, no clipping visible at 1536×864.
- Every grid tile has a thumbnail (no Poké Ball placeholder after 1 s).
- Equip 20 items in a row: no frame over 33 ms after the first avatar.

---

## 14. Phased plan

Each phase is usable on its own. Effort: S ≤ half a day, M 1-2 days, L more.

### Phase 0: a real customiser from the Let's Go parts on disk (no downloads)

| Step | Files | Effort | Gate |
|---|---|---|---|
| 0.1 Convert, with textures, the six teen-axes folders not in `converted/` (`tr0035`, `tr0049`, `tr0083`, `tr0084`, `tr0089`, `tr0090`) with PokeSolo's own pipeline into a durable folder (§15 R1) | PokeSolo `batchall.sh` list (with the user's OK) | S | Joint dumps match §16 |
| 0.2 Rig + Tier A for the 14 donors | `tools/avatar/sources.json`, `tools/build-avatar.mjs`, `tools/avatar-check.mjs` | M | Check passes; index ≈ 14 faces, 14 hair, 41 hats, 38 tops, 38 bottoms, 12 outfits, 48 shoes, 43 bags |
| 0.3 Stopgap clips + twist drivers | `tools/build-trainers.py --rig gf`, `src/avatar/drivers.ts` | M | Clip QA (§9.4) clips less than today's Masters trainers on all 8 clips |
| 0.4 Runtime | `src/avatar/*`, `toon.ts` (`toonMaterial`, `toonTrack`, iris on player faces) | M | Default look ≤ 15k tris; blink and iris OK (§7) |
| 0.5 Integration | `trainer.ts`, `stage.ts`, `r3d.ts`, `battle3d.ts` (F14 fix) | M | Avatar and presets both fight; one warm-up |
| 0.6 Creator UI | `za-theme.js` `TrainerScene` (package M, after K1.1) | M-L | §13.3 |
| 0.7 Save + online | STORE `avatar3d`; `tools/import-ui.mjs` patches | S | §11, §12 verify |

### Phase 1: free mixing and colour (no downloads; Blender)

| Step | Files | Effort | Gate |
|---|---|---|---|
| 1.1 Base body m / f: Tier B on the swimmers (`tr0036`, `tr0037`, converted in this research) for chest, pelvis and thighs, unioned with the teen pieces (F6), welded, regions painted | `tools/avatar/refit.py`, `tools/avatar/base-body.glb`, `regions.json` | L | No hole at any region border in 6 QA poses |
| 1.2 Occlusion bitsets, index rebuild, layers; the Outfit slot splits into Top and Bottom | `build-avatar.mjs` `occlusion()`, `assemble.ts` `applyHides()` | M | 200 random looks: no body triangle through clothes at rest or in the QA poses |
| 1.3 Dye: skin (faces, body pieces, the player eye sheets), hair, the grey iris layer | `masks.mjs`, `toon.ts` | M | §6.2 verify |
| 1.4 Hat clip volumes; under-hat pairing | `build-avatar.mjs`, `toon.ts`, `look.ts` | S | Every hat × every hair: no strand through a crown |
| 1.5 Thumbnails, names, Randomise, Undo | `bake.ts`, `names.json`, `look.ts`, `za-theme.js` | S-M | Every tile named and pictured |

### Phase 2: parts from other skeletons, battle merge

- Tier B for Let's Go adult and kid parts: glasses (Blaine `tr0014`, Lorelei `tr0018`), the swimmer's goggles and cap, coats
  (Blaine's `coat`/`coatIn`), capes (Lance's `mantA/B`), earrings (Jessie `tr0016`), socks (Youngster `tr0027`). Fabric dye.
- `merge.ts` if the draw-call or GPU numbers ask for it (§9.5). Spring chains as a setting.
- Profile identity (VISUAL-PLAN §6 Q17): `R3D.avatarBust` for the Profile card and Loading's VS.
- Optional: split the Masters rips into parts by connected component and majority bone (Head → hat, Spine → top, Thigh/Leg →
  bottom, Foot → shoes), then Tier B. Only if the user wants the 17 presets editable.

### Phase 3: real animations (the fix the user asked for)

1. Native Let's Go clips on this exact skeleton (§15 R2): `clips-lgpe.glb`, mapped by `clipmap.json`; the face JSON drives
   `AvatarFace`. No retarget at all.
2. Otherwise the Sun/Moon test (§15 R3): if Elio's joint names and rest axes match `gf-teen-1` within 2°, copy rotation
   tracks as they are; if not, retarget once with the world-space method from `build-trainers.py`.
3. Masters EX native motions for the 17 presets (rip-sources §4.2).

### Phase 4: more kits

Sword/Shield (`p1_base` / `p2_base` + parts) or Z-A as a second `kit` with its own rig, parts that mix within the kit, and its
own clips. Pokémon Champions if its bundles open (rip-sources §3). Pose, throw and victory clips become slots ("Stance",
"Throw", "Victory").

---

## 15. Rip requests for the user

| # | What | From | Why | Status |
|---|---|---|---|---|
| R1 | Let PokeSolo's own pipeline (`pipeline.sh`, with its DDS → PNG step, so textures come along) convert the 71 unconverted person rigs: `batchall.sh` with a longer list, writing to a new folder such as `../PokeSolo/assets/converted-avatar/` | Already on disk | More donors with zero downloads (F16, §16). The six teen-axes ones first (Phase 0.1) | Needs the user's OK: it writes PNG sidecars into the rip folders and new GLBs into PokeSolo |
| R2 | **The Let's Go motion files** for `tr0001_00_hero` and `tr0002_00_heroine` (98 clips for the hero, plus face data), via PokeModelExporter `lgpe-person <bin> tr0001_00_hero --all-clips` | The user's own Let's Go RomFS. The `LGPE-Trainers` archive on disk has no motion files (PokeSolo's converter README says so), and none turned up on The Models Resource | Real Game Freak animation on the exact skeleton: the clean fix for the arm clipping | Ask |
| R3 | 3DS > Pokémon Sun / Moon > Playable Characters > **Elio (Default Clothing)** (`models.spriters-resource.com/3ds/pokemonsunmoon/asset/304955/`) | The Models Resource | The only trainer entry there with real animations (SMD battle clips). A test only: are Game Freak's 3DS joints the same as `gf-teen-1`? Send the zip's file list first | [V] listed; joint match [U] |
| R4 | Nintendo Switch > Pokémon Sword / Shield > Unique NPCs and Trainer Classes from rip-sources §4.1 B | The Models Resource | Phase 4 hair, outerwear and uniform donors (Tier B) | Later |
| R5 | Masters EX app data (Android) | Own device | Native motions for the 17 presets | Later |

Not needed: the X / Y and Sun / Moon clothing packs (3DS chibi style, male-only on Sun / Moon), more Masters models (presets
only, no motions).

---

## 16. Let's Go template census (PokeSolo converter scan)

All 99 folders of `../PokeSolo/assets/LGPE-Trainers/chara/data/tr` [M]: the 26 in `converted/` plus the other 73, converted
for this doc into a scratch folder (§1 F16; a reboot may clear it, so re-run R1 into a durable folder). Grouped by skeleton:
"teen axes" = local rest rotations within 3° of Chase's at `Spine3`, `LShoulder`, `LArm` and `Neck`; then the `Waist` and
`Head` heights.

| Template | Waist / Head (units) | Rigs | Members (folder ids; names where certain) | Route |
|---|---|---|---|---|
| **`gf-teen-1` exact** | 58.7 / 99.3 | 11 | Chase `tr0001`, Elaine `tr0002`, Trace `tr0003`, Misty `tr0009`, Agatha `tr0020`, Camper `tr0034`, Picnicker `tr0035`, `tr0049_00/02_psychic`, `tr0083_00_juvenilem`, `tr0084_00_juveniles` | Tier A, no maths |
| `gf-teen-1` axes, +6% | 63.7-65.6 / 107.7 | 4 | Red `tr0022`, Blue `tr0023`, `tr0089_00_blue`, `tr0090_00_fairy` | Tier A rebind (A3) |
| Adult A | 78.0 / 126.2 | 32 | Bill, Koga, Blaine, James, Lance; `doctor`, `swimmerm`, `pokemaniac`, `angler`, `denkigroup`, `engineer`, `researcher` ×2, `gang`, `beasttamer`, `gambler`, `juggler`, `gentleman`, `scientist`, `rocketm`, `adultm`, `middlem`, `gym`, `clerkm`, `guard`, `president`, `staffm`, `captain`, `rocketcheif`, `nresearcher`, `gostaff`, `cook` | Tier B; rigid props by `rigidFit()` |
| Adult B | 72.8 / 121.4 | 22 | Erika, Sabrina, Jessie, Lorelei; `miniskirt` ×2, `woman`, `mother`, `elitef` ×2, `swimmerf` ×2, `shaman`, `rocketf`, `youngf`, `adultf`, `oldf`, `middlef`, `pc`, `clerkf`, `policef`, `stafff` | Tier B |
| Adult C | 72.8 / 122.1 | 9 | Brock, Mr. Fuji; `elitem` ×3, `birdkeeper` ×2, `youngm`, `oldm` | Tier B |
| Adult D | 70.0 / 125.7 | 7 | `wondervogel` ×2, `thief`, `sailor`, `skinhead`, `fat`, `safari` | Tier B |
| Big | 78.3 / 135.2 | 4 | Lt. Surge; `karate` ×2, `muscle` | Tier B |
| Single | 85.2 / 148.5; 89.1 / 153.5 | 2 | Giovanni, Bruno | Tier B |
| Kid | 36.5 / 68.2 | 6 | `bugcatcher` ×2, `shortpants` ×2, `childm`, `childf` | Tier B |
| Not people | n/a | 2 | `pghostl`, `pghosts` (37 joints) | skip |

**What the other templates add** (by mesh name, Phase 2): glasses on Blaine, Lorelei, `researcher`, `scientist`, `gym`,
`clerkm`, `nresearcher`, `gostaff`, `thief`; head wear on `swimmerm` (cap, goggles), `gentleman`, `rocketm`, `rocketf`,
`captain`, `policef`, `engineer` (helmet), `wondervogel`, `sailor`, and the kids' caps and hats: all rigid, so node-only
through `rigidFit()`. Gloves on `denkigroup`, `engineer`, `policef`, `rocketcheif`; capes on Lance and `juggler`; earrings on
Jessie and `woman`; bags on `woman` and `policef`; hand props (`tr0090`'s sketchbook, the Fisherman's rod, a spanner, a
whip, a hiking stick) for an Extras "held item". Full adult skins on both swimmers for the Phase 1 base body.

---

## 17. Risks and open questions

**Risks**
- **Stopgap clips still clip with bulky parts.** Mitigation: twist drivers, `spread`, tight-garment weight transfer, the clip
  QA gate; the real fix is R2.
- **Tier B quality across big proportion changes** (adult → teen). Start with rigid and loose parts; refit tight adult tops
  only after the QA gate passes on them.
- **Shader stalls** come back if one part breaks the single layout or graph. `avatar-check` enforces it.
- **Two lanes editing now.** The UI waits for K1.1; S2 owns `trainer.ts` today, so §10's trainer changes land after S2's P0
  (placement and fade), on top of it.
- **Public repo.** Shipping these rips is the same grey area as the ones already shipped (rip-sources §4.2).

**Questions for the user** (defaults in brackets)
1. One list for everyone, with Body choosing the leg sculpt? [yes; no gender locks, as in Z-A]
2. Scale avatars to the presets' height (1.6 m before `TRAINER_SCALE`)? [yes]
3. Use the 8 current clips on the new rig until native clips arrive? [yes, with the twist drivers and the QA gate]
4. Can you dump your own Let's Go (R2)? It decides how fast the animations become real.
5. May the converter write into `../PokeSolo/assets/` (R1)? [a new `converted-avatar/` folder]
6. Free colour picking, or only the games' designs? [both: designs now, dye in Phase 1]
