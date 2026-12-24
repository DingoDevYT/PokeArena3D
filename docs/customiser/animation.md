# Trainer animation: arm clipping, the build fix, a runtime fix for the customiser, better clip sources

Research and prototype, 2026-12-24. It answers the user's complaint that "the animations have a lot of model clipping,
especially on the arms". It measures the clipping on all 17 shipped trainers, finds why it happens, and gives the exact
patch for `tools/build-trainers.py`. The patch was prototyped on copies outside the repo and measured before and after on
all 17 trainers. The doc also designs a runtime correction for the customiser and surveys better sources for trainer and
adventure-mode clips. Read with `docs/customiser/rip-sources.md`, which covers where the customiser's parts come from.

No repo file other than this one was changed. Units: **cm at build scale** (trainers are 1.47-1.89 m tall). Battles draw
trainers at `TRAINER_SCALE = 1.4` (`src/battle/trainer.ts`), so on screen every depth here is 1.4x larger. **[V]** means
measured or read at the source. **[U]** means unverified or inferred.

---

## 0. Short answer

1. **Every shipped trainer clips, in nearly every clip.** On the shipped GLBs, the arm sinks at least 1 cm into the
   trainer's own body in 131 of 136 trainer-clips (17 trainers x 8 clips). The forearm/hand's worst depth averages
   4.4 cm per clip; the deepest is 12.6 cm. 80 % of all frames are more than 1 cm deep. `idle` clips on 98 % of its frames for all 17
   trainers: hands in the thighs, hips and skirts. `idle_fold` puts the forearms into the chest (Marshal 11.9 cm).
   Measured with a new mesh-accurate checker (section 1, full code in Appendix A) [V].
2. **Cause 1 is a retarget bug, not proportions.** `build()` copies every bone's *absolute* world direction from the
   Quaternius rig. Rigify's clavicle (`DEF-shoulder.L`) runs 38 deg backward from the sternum, while every Masters
   clavicle runs straight out. So in every frame, every trainer's clavicles are swung back 31-43 deg. That pulls the
   shoulder joints 2.4-11.6 cm back and 0.7-4.1 cm in, and the arms hang into backpacks (Red, Ash, Hau, Hilbert), the
   back and the sides. The same copy tilts the pelvis 5-14.5 deg (and every skirt with it) and flattens heels by up to
   20.6 deg (Elesa) [V].
3. **Cause 2 is proportions.** The mannequin the clips were authored on is 1.83 m tall, with its shoulder joints at
   10.5 % of its height off the midline and its hips 0.86x that offset. The trainers' shoulder joints sit at 4.1-11 % of
   their height, and their hips, shorts and skirts are 0.9-3.0x that offset. Copying the mannequin's arm directions puts
   their hands inside their own hips [V].
4. **Cause 3 is the missing twist bones.** Masters forearms have no twist joint. The clips pronate the forearm up to
   118 deg at the elbow (`throw`), so the elbow skin collapses and sleeves fold through themselves [V].
5. **The fix: three changes in `tools/build-trainers.py`, patch in section 4.**
   - **(A)** Torso, clavicle and foot bones copy the source's rotation *change*, not its direction: 3 lines, `DELTA`.
   - **(B)** A collision pass. Each frame it finds the smallest shoulder rotation (then elbow) that clears convex-hull
     slices of the trainer's own torso, hips, skirt, bags and thighs. Hands at the hips are pushed straight out
     sideways. The fixes are Gaussian-smoothed over time in two rounds, and loops wrap around their seam.
   - **(C)** The forearm's twist is split 50/50 with the wrist.
   - **Result on all 17:**
     clips under 1 cm go from 5/136 to 100/136, frames over 1 cm from 80 % to 15 %, and the mean per-frame worst depth
     from 3.34 to 0.55 cm. The elbow twist max goes from 118 to 71 deg. Section 3.
6. **Runtime fix for the customiser** (section 5): `src/battle/armfix.ts`, a post-mixer port of (B). Each outfit part
   carries a `bulk` value that inflates the base body's volumes, and the solver rotates the upper arm out (fast in,
   slow out). Estimated at about 0.1 ms per trainer per frame.
7. **What the fix can't do** (sections 3.4, 6): arms through long hair in `throw` (Iris, Korrina, Hex Maniac: 9-12.5 cm), and
   rigid bell sleeves that ride on the forearm (Iris). The way out is the game's own clips (LGPE, SwSh, Masters) and a
   gravity hang for sleeve bones. Side findings: Shauntal's book and pen lie at her feet in every clip, and Skyla's bag
   hangs from `Origin` [V].
8. **Better clip sources** (section 7): the game's native clips first (they need the user's own dumps). For gaps, the
   full Quaternius UAL1/UAL2 (CC0, 120+ and 130+ clips), KayKit (CC0, 133), 100STYLE (CC BY 4.0, 100 walk/run/idle
   styles), CMU (free with credit; a 2,000+ clip retargeted pack exists) and Bandai Namco's dataset (CC BY-NC 4.0, fine
   for a non-commercial fan game). Avoid LAFAN1 (no derivatives) and AMASS (research only).

---

## 1. How it was measured

`tools/arm-clip-check.mjs` (proposed new file; the code is in Appendix A) reads any skinned trainer GLB, including the
shipped meshopt-compressed ones. It samples every clip at 30 fps, skins every vertex on the CPU (glTF linear blend
skinning, the same maths as three.js), and then measures:

- **Arm vertices.** Vertices whose strongest joint is the forearm, hand, fingers or anything parented under them, plus the
  upper arm past 50 % of its length. The proximal half is the armpit, which always folds into the torso under linear
  blend skinning; `--tmin 0.6` moves the cut.
- **Body triangles.** Triangles whose three vertices' strongest joints are outside both arms and the shoulder caps
  (everything under `L/RShoulder` that isn't the arm is the arm's junction). They are tagged by region: torso
  (`Spine0`/`Spine1`), hips (`Hips`), skirt (other bones riding on `Hips`), legs (`L/RThigh` and below), bag (`*Bag*`)
  and head (`Head` and below, so hair counts).
- **Inside test.** A vertex is inside when the closest body triangle faces away from it (within 60 deg of its inward
  normal; coincident back-to-back faces count as outside) *and* a ray going deeper leaves the body again within 60 cm.
  The second test rejects open shells and flipped normals: Korrina's skirt layer and stretched chest triangles in
  bent-over `throw` frames gave false 15 cm readings without it. Depth is the distance to that triangle, counted from
  5 mm up to 15 cm.
- **Outputs.** Per clip: the forearm+hand max depth, the distal-upper-arm max depth, the share of frames over 1 cm, the
  max depth per region, and the elbow and wrist twist relative to the bind pose (twist about the elbow-to-wrist and
  wrist-to-knuckles lines).

Run it for all 17 (about 7 min; Korrina and Hex Maniac take 60-100 s each because of their hair):

```
node tools/arm-clip-check.mjs --json clip-report.json public/trainers/*.glb
node tools/arm-clip-check.mjs --clips idle --debug idle --frame 20 public/trainers/red.glb   # which vertices, where
```

Sanity checks done: the uncompressed GLBs from the original build give the same numbers as the shipped ones (Red `idle`
4.4 vs 5.0 cm, Hilda 5.8 vs 5.8). Quantised weights shift it by under 1 cm. Workbench renders of the same frames show
the same contacts: hands inside Rosa's and Serena's skirts, Marshal's and James's folded forearms inside their chests.

### 1.1 Shipped trainers, per clip (all 17)

| clip (Quaternius source) | trainers > 1 cm | mean of per-trainer max, forearm+hand / upper arm (cm) | worst | frames > 1 cm | regions hit (number of trainers) |
|---|---|---|---|---|---|
| `idle` (UAL1 `Idle_Loop`) | 17/17 | 5.5 / 1.8 | hexmaniac 9.4 | 98 % | legs 16, hips 16, skirt 6, bag 5, torso 5, head 1 |
| `idle_fold` (UAL2 `Idle_FoldArms_Loop`) | 17/17 | 3.2 / 3.5 | marshal 11.9 | 100 % | torso 16, head 2 |
| `throw` (UAL2 `OverhandThrow`) | 17/17 | 5.8 / 3.9 | iris 13.1 | 51 % | legs 16, hips 7, bag 5, torso 5, skirt 5, head 5 |
| `command` (UAL1 `Spell_Simple_Enter+Shoot+Exit`) | 16/17 | 3.8 / 1.9 | hexmaniac 8.1 | 53 % | legs 15, hips 7, bag 5, torso 5, skirt 5, head 1 |
| `flinch` (UAL1 `Hit_Chest`) | 17/17 | 4.7 / 2.2 | hexmaniac 8.7 | 94 % | hips 17, legs 15, torso 6, skirt 6, bag 5, head 3 |
| `cheer` (UAL1 `Dance_Loop`) | 13/17 | 2.3 / 1.8 | red 6.4 | 51 % | hips 13, torso 6, bag 5, skirt 4, head 1, legs 1 |
| `yes` (UAL2 `Yes`) | 17/17 | 4.6 / 3.3 | hexmaniac 8.8 | 95 % | hips 17, legs 15, torso 12, skirt 6, bag 5, head 2 |
| `sad` (UAL2 `Idle_No_Loop`) | 17/17 | 5.1 / 1.8 | hexmaniac 9.4 | 97 % | legs 16, hips 16, skirt 6, bag 5, torso 5, head 1 |

---

## 2. Why it clips

### 2.1 Cause 1: absolute-direction copy on bones whose rest direction is a rig convention

`build()` computes each trainer bone's world rotation as

`qw = qs @ Srest[sn][1].inverted() @ align[n].inverted() @ Trest[n][1]`

`align[n]` turns the source bone's rest direction onto the trainer's. With it, the trainer bone always points exactly
where the source bone points: at the source's rest, the trainer is posed into the *source's* rest pose. For arms and legs
that is the intent: both rigs have near-identical T-pose limb directions (0.2-3.4 deg apart). For bones whose rest
direction is a rig *convention*, it imposes the mannequin's skeleton shape on every frame. Rest-pose diagnostics on the
rips, in Blender, normalised exactly as `build()` does [V]:

| trainer | height m | clavicle m | clavicle off (deg) | shoulder pulled back / in (cm) | pelvis off (deg) | Spine1 off | Neck off | foot off | shoulder offset m (% of height) | hip half-width / shoulder offset |
|---|---|---|---|---|---|---|---|---|---|---|
| ash | 1.65 | 0.097 | 38.5 | 6.0 / 2.1 | 14.5 | 1.9 | 10.9 | 8.1 | 0.114 (6.9 %) | 0.91 |
| elesa | 1.89 | 0.078 | 38.5 | 4.9 / 1.7 | 14.5 | 2.2 | 10.9 | 20.6 | 0.096 (5.1 %) | 1.25 |
| hau | 1.59 | 0.082 | 43 | 5.6 / 2.2 | 13.7 | 1.5 | 0.5 | 5.1 | 0.098 (6.2 %) | 1.74 |
| hexmaniac | 1.59 | 0.064 | 38.5 | 4.0 / 1.4 | 14.5 | 1.2 | 0.3 | 13 | 0.079 (5.0 %) | 2.67 |
| hilbert | 1.51 | 0.087 | 38.5 | 5.4 / 1.9 | 14.5 | 1.9 | 10.9 | 1 | 0.102 (6.7 %) | 1.81 |
| hilda | 1.58 | 0.062 | 33.4 | 3.4 / 1.0 | 9.5 | 10.9 | 10.9 | 7.6 | 0.079 (5.0 %) | 2.97 |
| iris | 1.65 | 0.052 | 32.6 | 2.8 / 0.8 | 5.3 | 11.4 | 14.5 | 7.2 | 0.068 (4.1 %) | 2.50 |
| james | 1.78 | 0.153 | 38.5 | 9.5 / 3.3 | 14.5 | 8 | 9.9 | 0 | 0.170 (9.5 %) | 0.99 |
| korrina | 1.78 | 0.062 | 38.5 | 3.9 / 1.3 | 9.5 | 11.6 | 10.9 | 7.6 | 0.079 (4.4 %) | 1.42 |
| lyra | 1.47 | 0.047 | 31.4 | 2.4 / 0.7 | 9.5 | 11.1 | 10.9 | 7.2 | 0.064 (4.4 %) | 1.95 |
| marshal | 1.85 | 0.187 | 38.5 | 11.6 / 4.1 | 14.5 | 2.2 | 10.9 | 13.8 | 0.204 (11.0 %) | 1.33 |
| morty | 1.79 | 0.116 | 38.5 | 7.2 / 2.5 | 14.5 | 10.2 | 3 | 11.1 | 0.134 (7.5 %) | 1.11 |
| red | 1.63 | 0.097 | 38.5 | 6.0 / 2.1 | 14.5 | 1.9 | 10.9 | 1 | 0.112 (6.9 %) | 1.41 |
| rosa | 1.47 | 0.062 | 38.5 | 3.9 / 1.3 | 9.5 | 9.8 | 10.9 | 7.6 | 0.079 (5.4 %) | 2.43 |
| serena | 1.65 | 0.065 | 32.6 | 3.5 / 1.0 | 9.5 | 8.3 | 6.1 | 2.6 | 0.084 (5.1 %) | 1.98 |
| shauntal | 1.65 | 0.071 | 38.5 | 4.4 / 1.5 | 14.5 | 3.9 | 4.8 | 10.7 | 0.085 (5.2 %) | 1.88 |
| skyla | 1.74 | 0.094 | 38.5 | 5.9 / 2.0 | 14.5 | 4.6 | 0.6 | 1.6 | 0.110 (6.3 %) | 1.45 |
| Quaternius mannequin | 1.83 | 0.221 (38 deg back) | - | - | - | - | - | - | 0.192 (10.5 %) | 0.86 |

The clavicle column is the big one. Rigify's `DEF-shoulder` starts at the front of the chest and runs 38.3 deg backward
to the shoulder joint, while every Masters `L/RShoulder` runs straight out (0-7 deg). Copying the direction swings each
trainer's clavicle back by 31-43 deg in every frame of every clip. The shoulder joint moves back by `L·sin(a)` and in by
`L·(1-cos a)`. In the shipped Red `idle` at frame 11, the right shoulder joint is 5.4 cm behind the hips' plane and the
right elbow 17 cm behind the body centre, inside his backpack (measured joint positions). Hips 5-14.5 deg: Rigify's
pelvis leans forward, so every trainer's pelvis (and every skirt bone riding on it) is tilted. Feet: Elesa's heels are
pressed flat by 20.6 deg, and Marshal, Hex Maniac, Morty and Shauntal's by 11-14 deg.

**Fix (A):** for `DELTA = {Hips, Spine0, Spine1, Neck, Head, L/RShoulder, L/RFoot, L/RToe}`, drop `align` and copy only
the source's world-space rotation *change* from its rest:
`qw = qs @ Srest[sn][1].inverted() @ Trest[n][1]`. Each trainer keeps its own clavicle, spine and heel shape. Limbs and
fingers still copy absolute directions, so arm and leg poses still match the clip.

### 2.2 Cause 2: narrow shoulders, wide hips

The mannequin's hip half-width is 0.86x its shoulder offset, so its idle arms, hanging about 10 deg out, clear its hips.
The Masters trainers are anime-proportioned. Their shoulder joints sit 4.1-11 % of their height off the midline (median
5.4 %), and at the `Hips` joint height their body, with shorts, skirts and bags, is 0.9-3.0x that offset (table above,
measured on non-arm vertices within 2 cm of the joint height). With the mannequin's arm directions, the hands land in
the thighs (16/17 trainers in `idle`), hips (16/17) and skirts (6/17). No single "arm spread" constant fits. Section
3.2 shows the per-trainer per-clip spread the solver needed: 0-35 deg at the shoulder.

### 2.3 Cause 3: no twist bones in the Masters arms

Each Masters forearm is one bone, with `LSleeve`/`LBand` riding on it on some rigs. The clips pronate the forearm at the
elbow: elbow twist relative to the bind pose reaches 118 deg (`throw`), and the mean of per-clip maxima is 48 deg. The
wrist reaches 37 deg [V]. Linear blend skinning shrinks a joint twisted by `t` to about `cos(t/2)` of its radius, so at
118 deg the elbow collapses to half its thickness and sleeves fold through. The LGPE rigs have `L/RArmEX` and
`L/RForeArmEX` twist bones (rip-sources.md section 0), so the customiser base will not need this.

**Fix (C):** `split_twist()` measures the hand's twist about the elbow-to-wrist line against an untwisted forearm. It
gives the forearm half (`--twist 0.5`) and leaves the hand's world rotation alone, so the wrist takes the other half.
The axis is the actual elbow-to-wrist line: a Collada bone's local Y axis needn't point at its child. The first
prototype used bone Y, swung the hands into the hips, and was caught by the checker.

### 2.4 What each clip does

- `idle` (`Idle_Loop`), `sad` (`Idle_No_Loop`), `yes` (`Yes`): arms hang loosely, about 10 deg out, so hands go into the
  thighs, hips and skirts. On backpack trainers the elbows also go into the bag, from cause 1.
- `idle_fold` (`Idle_FoldArms_Loop`): forearms cross at the mannequin's chest depth. Deeper chests, jackets and
  shoulders pulled back by cause 1 bury them: Marshal 11.9, James 8.7, Red 7.9 cm.
- `throw` (`OverhandThrow`): the wind-up puts the arm behind the head, through long hair (Iris 13.1, Korrina 10.9, Hex
  Maniac 9.8 cm). The follow-through crosses the body.
- `command` (`Spell_Simple_*`) and `flinch` (`Hit_Chest`): the idle arm hangs into the hips; `Hit_Chest` pulls both
  arms in.
- `cheer` (`Dance_Loop`): fast swings past the hips. This is the hardest clip to fix, because the push direction flips
  every few frames (section 3.3).

---

## 3. The fix, measured

### 3.1 Before and after, every trainer and clip

Cells are `forearm+hand / distal upper arm` max depth in cm: shipped, then patched (the section 4 patch with its
defaults, uncompressed build output). Bold cells still clip:

| trainer | `idle` | `idle_fold` | `throw` | `command` | `flinch` | `cheer` | `yes` | `sad` |
|---|---|---|---|---|---|---|---|---|
| ash | 4.7/2.5 → **2.4/0** | 2.8/3.8 → 0 | 4.4/1.9 → 0 | 2.6/1.9 → 0 | 4.2/2.1 → 0 | 2.7/3.5 → 0 | 4.5/3.1 → **1/0** | 4.7/2.5 → **2.3/0** |
| elesa | 4.8/0 → **2/0** | 0/3.6 → 0 | 2.7/0 → 0 | 2.6/0 → 0 | 3.7/0 → 0 | 0/0 → 0 | 3/0.5 → 0 | 3.2/0.6 → **1.1/0.6** |
| hau | 3.9/5.1 → 0 | 0.7/2.9 → 0 | 5.1/4.3 → 0 | 2.8/4.5 → 0 | 3.7/4.7 → 0 | 2.8/4.2 → 0 | 3/6.1 → 0 | 3.8/5.1 → 0 |
| hexmaniac | 9.4/5.9 → **0/1.5** | 5/4.7 → 0 | 12.2/9.8 → **5.7/8.9** | 8.1/7.9 → **1.6/5.1** | 8.7/7.6 → **5.5/6.2** | 4.1/4.8 → **2/0.6** | 8.8/5.7 → **0/1.2** | 9.4/5.4 → **0/1.1** |
| hilbert | 5.4/1.7 → 0 | 3.8/3.7 → 0 | 4.4/2.4 → 0 | 2.9/2.2 → 0 | 4.2/2.5 → 0 | 3.1/2.2 → **4.4/1.9** | 4.5/3.1 → 0 | 5/1.7 → 0 |
| hilda | 5.8/0 → 0 | 0.7/2.3 → 0 | 4.1/0.7 → **2/0** | 3.8/0 → 0 | 4.4/0.8 → 0 | 1.9/0 → **0.7/0** | 4.1/1.5 → 0 | 5/0 → 0 |
| iris | 6.4/4.4 → **4.5/2.1** | 5.1/0 → **4.5/0** | 12.6/13.1 → **12.5/12.1** | 5.6/2.8 → **4.4/3.8** | 6/7.7 → **7.8/7.7** | 6.1/5.2 → **4.8/0** | 6.4/5.3 → **4.2/2.2** | 6.4/4.4 → **4.5/2.4** |
| james | 3.7/0 → 0 | 8.7/3.2 → 0 | 3.1/0 → **0.8/0** | 1.6/0 → 0 | 2.6/0 → 0 | 0/0 → 0 | 2.8/1.6 → 0 | 3.4/0 → 0 |
| korrina | 5/0 → 0 | 0/2.8 → 0 | 10.9/10.2 → **9.3/8.3** | 4/0 → 0 | 4.5/0 → 0 | 1.2/0 → 0 | 4.5/1 → 0 | 4.6/0 → 0 |
| lyra | 5.2/0 → 0 | 0/1.2 → 0 | 4.1/0 → 0 | 3.6/0 → 0 | 4.5/0 → 0 | 1.1/0 → 0 | 4/1 → 0 | 4.4/0 → 0 |
| marshal | 8.5/4.7 → 0 | 11.9/11.1 → 0 | 9.8/3.3 → **0/0.7** | 6.2/3.3 → 0 | 7.2/5.2 → 0 | 4.6/4.6 → **0/1.2** | 7.3/8.3 → **0/1.1** | 8.8/4.7 → 0 |
| morty | 2.1/0 → 0 | 3.2/4.6 → 0 | 2.4/0 → 0 | 0/0 → 0 | 2.9/0.7 → 0 | 0.8/0 → 0 | 2.9/2.2 → **0/0.5** | 2/0 → 0 |
| red | 5/5.9 → 0 | 3.3/7.9 → 0 | 4.7/5.2 → 0 | 4.7/5 → 0 | 4.7/5.5 → 0 | 5.8/6.4 → **0/3.1** | 5/6.5 → **0/2.5** | 5/5.9 → 0 |
| rosa | 5.9/0 → 0 | 0/2.4 → 0 | 4.3/1 → **2.3/2.6** | 4/0 → 0 | 4.5/0 → **2.4/1.7** | 1.1/0 → 0 | 4.2/1.2 → 0 | 5.2/0 → 0 |
| serena | 6.3/0 → 0 | 2.8/0.9 → **1.9/2.6** | 4.5/7.5 → **0/4.7** | 4/0 → 0 | 4.8/1.1 → 0 | 3.1/0 → **0/0.8** | 4.2/1.1 → 0 | 5.3/0 → 0 |
| shauntal | 6.1/0 → 0 | 4.1/2 → **1.7/2.7** | 4.7/6.2 → **4/5.1** | 4.3/5.1 → **0/3.7** | 5.1/0 → 0 | 0/0 → **0/4.1** | 4.5/4.4 → **0/3.4** | 5.3/0 → 0 |
| skyla | 4.9/0 → 0 | 2.5/3.2 → 0 | 4.5/0 → **0.8/0** | 4/0 → 0 | 4.6/0 → 0 | 1.2/0 → 0 | 4.3/2.8 → 0 | 4.9/0 → 0 |

| all 17 x 8 clips | mean per-clip max, forearm+hand | mean per-clip max, upper arm | mean per-frame worst | frames > 1 cm | clips under 1 cm | elbow twist max (mean of clip max) | wrist twist max (mean) |
|---|---|---|---|---|---|---|---|
| shipped | 4.38 cm (worst 12.6) | 2.52 cm (worst 13.1) | 3.34 cm | 80 % | 5/136 | 118 deg (48) | 37 deg (13) |
| patched | 0.74 cm (worst 12.5) | 0.78 cm (worst 12.1) | 0.55 cm | 15 % | 100/136 | 71 deg (24) | 72 deg (25) |

### 3.2 What each part buys (6 trainers: Hilda, Iris, James, Korrina, Marshal, Red, all 8 clips)

| build | mean per-clip max, forearm+hand (cm) | mean per-clip max, upper arm (cm) | mean per-frame worst (cm) | frames > 1 cm | clips under 1 cm |
|---|---|---|---|---|---|
| shipped | 5.16 | 3.34 | 4.04 | 86 % | 1/48 |
| (A) delta only (`--collide 0 --twist off`) | 3.16 | 2.06 | 2.66 | 70 % | 9/48 |
| (B) collision only (`--delta 0 --twist off`, first solver) | 1.95 | 1.42 | 1.38 | 38 % | 17/48 |
| (A)+(B), first solver | 1.72 | 1.24 | 1.17 | 30 % | 26/48 |
| **(A)+(B)+(C), final patch** | 1.25 | 0.98 | 0.87 | 19 % | 34/48 |

(A) alone removes most of James's and Red's clipping (long clavicles; Red's backpack). (B) alone fixes most hips and
thighs but needs bigger rotations. Both together beat either. (C) changes clipping by less than 0.1 cm and halves the elbow twist: max 118 to 71 deg, mean of
clip maxima 48 to 24 deg. The wrist takes the rest (max 72 deg).

Shoulder correction the solver applied (max over the clip, left/right, in deg) and the hull model's worst overlap before
it (cm). This is the "per-character arm spread" the clips needed, from `log(tid, clip, fix_arms(...))`:

| trainer | idle | idle_fold | throw | flinch | cheer | max elbow fix |
|---|---|---|---|---|---|---|
| ash | 4/3.8 (3.1) | 7.1/11.1 (1.8) | 2.3/3.5 (3) | 0/3.6 (2.6) | 8.1/6.6 (3) | 0 |
| elesa | 2.7/3.8 (3.8) | 0/4 (0.9) | 1.4/1 (1.6) | 1.1/3.2 (3) | 0/0 (0) | 0 |
| hau | 35/24.5 (5.9) | 2.5/29.5 (2.6) | 31.4/19.9 (5.1) | 30.7/29.1 (5.3) | 35/27.2 (7) | 0 |
| hexmaniac | 11/15 (12.5) | 4.1/16 (3) | 10.5/13.1 (11) | 8.9/13.1 (11.2) | 5.9/5.2 (3.1) | 0 |
| hilbert | 22.7/7.1 (7.6) | 0/3.2 (0.5) | 22.5/2.9 (7.6) | 22.3/6.4 (7.4) | 24.3/2.7 (8.3) | 25.2 (`throw`) |
| hilda | 14.2/15.1 (9.1) | 0/5.1 (0.8) | 16.4/13.7 (8) | 14.8/14.5 (8.8) | 18.7/0 (7.5) | 14.6 (`cheer`) |
| iris | 28/13.3 (9.5) | 0/4.7 (0.6) | 19.1/10.1 (10.9) | 23.5/20.8 (8.8) | 25.9/19.5 (7.9) | 0 |
| james | 0/0 (0) | 12/13.6 (5.3) | 0/0 (0) | 0/0 (0) | 0/0 (0) | 0 |
| korrina | 10.7/15 (10.8) | 0/3.3 (0.5) | 10.3/13.2 (9.9) | 10.2/13.3 (9.9) | 5.5/0 (3.7) | 0 |
| lyra | 6.5/13.6 (8.3) | 0/0 (0) | 5.2/8.9 (6.1) | 5.8/10.7 (7.5) | 6.2/0 (3.2) | 0 |
| marshal | 12.2/12.9 (7.1) | 18.4/16.7 (6.7) | 10.2/8.8 (5.2) | 10.2/12.2 (6.7) | 11.9/14.6 (4.4) | 0 |
| morty | 0/1.4 (1) | 0/0 (0) | 0/0 (0) | 7.2/0 (3.3) | 26/2.8 (6) | 14.3 (`cheer`) |
| red | 16.9/16.5 (3.7) | 6/20.6 (2.7) | 14.8/14.6 (3.2) | 14.8/15.2 (3.2) | 18.8/15.3 (3.6) | 0 |
| rosa | 14.7/15.2 (6.6) | 0/0 (0) | 11.1/7.2 (4.2) | 10.4/16.8 (8.4) | 12.7/5 (5.8) | 0 |
| serena | 9.9/13.4 (10.8) | 0/4.8 (1) | 9.4/10.8 (9.6) | 9.2/11.7 (9.9) | 5.7/0 (3) | 0 |
| shauntal | 26.6/18.5 (12.4) | 35/32.3 (6.6) | 35/35 (11.3) | 28/20.5 (10.2) | 19.6/35 (8.6) | 30 (`throw`) |
| skyla | 3.3/8.4 (6.2) | 0/4.2 (0.8) | 0/5.5 (4.8) | 0/6.9 (5.9) | 2.4/0 (1.2) | 0 |

`BUDGET['Arm'] = 35 deg` is the cap. Hau (baggy shorts, wide shirt) and Shauntal (dress) hit it. Their arms now read as
"elbows out" in `idle`: a render check showed Hau's arms clearly spread but clean, where before his hands were inside
his shorts. Lower Hau's budget if that reads stiff. Per-trainer overrides can go in a dict next to `BUDGET`.

### 3.3 How the collision pass works (and what failed on the way)

- **Volumes** (`arm_setup()`). Every non-arm vertex is grouped by the carrier bone it rides on (`Spine1`, `Spine0`,
  `Hips`, `L/RThigh`) and by accessory kind: body, `skirt` (skirt, dress, cloth, hem, jacket, pants, scarf) or one group
  per other accessory (`Bag0`, ribbons). Hair, shins and shoulder caps are skipped. Each group is cut into 2 cm
  horizontal slices at rest, and each slice is the 2D convex hull of its vertices (plus a bounding box for a quick
  reject).
- **Arm samples.** Spheres along the distal upper arm (t = 0.6, 0.8, 1), forearm (0.25-1) and hand, with radius the 80th
  percentile of the arm's own vertex distances (capped at 8 cm). Plus 8 farthest-point-sampled vertices per segment
  (r = 6 mm) that ride on their own bones, for cuffs, gloves and fingers.
- **Per frame** (`pen_worst()`, `solve()`). Each sample is mapped back to the rest pose through each carrier's own motion
  and tested against that height's slice. The deepest overlap sets a push. A hand inside the hips, thighs or skirt is
  pushed straight out sideways (`poly_exit` along the arm's own side). Elsewhere it is pushed along the hull's outward
  normal. The fix is the smallest rotation about the shoulder that moves the sample by the overlap (axis = lever x push,
  angle = atan(overlap / lever)). Once the shoulder's 35 deg budget is spent, the elbow (30 deg) takes it for forearm
  and hand samples. This repeats up to 12 times.
- **Smoothing** (`fix_arms()`, `smooth()`). The per-frame fixes are stored as rotations in the parent's frame
  (`local_delta`), Gaussian-blurred (sigma 1.5 frames, wrapping on `LOOPS`), re-applied, solved again, and blurred
  again. The total is capped at the budgets, and a final unsmoothed pass of at most 4 deg cleans up. Only the `L/RArm` and
  `L/RForeArm` local keys change, so ride-along bones and all other keys are untouched.
- **Failed variants, so nobody repeats them:**
  - Dilate-then-blur, with each frame's largest fix spread to its neighbours. On `cheer` the push flips between forward
    and backward as the hand passes the hip, and neighbours were pushed the wrong way: Hilda `cheer` went from 1.9 to
    7.7 cm. Lateral pushes plus two rounds fixed it (0.7 cm).
  - Vertex samples on ride-along sleeve bones. Iris's bell sleeves hang into her body in any pose, and the solver flung
    her arms out by 70 deg.
  - Twist about bone Y. See 2.3.

### 3.4 What is left

- **Hair** (`throw`, `flinch`): Iris 12.5, Korrina 9.3 and Hex Maniac 8.9 cm. The arm passes through hair hanging behind
  the head. Hair is excluded from the volumes, because convex hulls of U-shaped hair curtains would swallow the torso.
  Options: a per-trainer `throw` choice in `TRAINER_LIST` (e.g. no overhand throw for long-haired trainers), a capsule
  for the hair mass on the `Head` carrier, or native clips (section 7).
- **Rigid bell sleeves** (Iris, all clips, 4-5 cm). `LSleeve` rides on the forearm, so it swings into the body whenever
  the arm hangs. Fix: in `build()`, after `rechain`, rotate each `*Sleeve*` bone toward world down. Use the smallest
  rotation that maps its rest "down" to world down, clamped to 60 deg and smoothed like the arm fixes. Untested.
- **Upper arm near the armpit** (Red `cheer` 3.1 cm, Serena `throw` 4.7, Shauntal 2.7-5.1). Part of this is linear
  blend skinning folding the inner upper arm into the torso between 50 and 60 % of its length, which no rotation fixes.
  Only corrective shapes or a helper bone (like LGPE's `ArmEX`) do. `--tmin 0.6` leaves that band out: an earlier build
  read 0.9-2.3 cm instead of 2.5-3.5 cm on Red.
- **Fingertips** graze the thigh by 1-2.4 cm on 24-47 % of `idle` frames (Ash, Elesa): curled fingers between sample
  points.

### 3.5 Side findings in the same rigs (not arm clipping, but visible)

- **Shauntal's book and pen lie at her feet in every clip.** `Pen` and `Note0` are children of `Origin` with zero
  offset [V, joint hierarchy of `public/trainers/shauntal.glb`]; Masters attaches them to the hand at runtime. Fix in
  `build()` before the bake: re-parent `Pen`/`Note0` to `RHand` (or `LHand`, whichever holds the book in Masters [U]) at
  the `REffBall` locator. Use `edit_bones[...].parent = ...` in edit mode, keeping the bones' rest. Or delete their
  vertices. Verify on the turntable that the book is in her hand in every clip.
- **Skyla's `Bag0` hangs from `Origin`** at 0.47 m, not from the hips, so it stays put while the clip moves her hips.
  Re-parent it to `Hips`.

---

## 4. The patch for `tools/build-trainers.py`

Tested as a whole on all 17 trainers (section 3). `git apply --check` passes against the current file. Apply:

```
git apply trainers-armfix.patch          # the diff below, saved to a file
```

```diff
diff --git a/tools/build-trainers.py b/tools/build-trainers.py
--- a/tools/build-trainers.py
+++ b/tools/build-trainers.py
@@ -7,7 +7,11 @@ onto each trainer's own skeleton and baked into one GLB per trainer.
 The rips share one humanoid core (Hips, Spine0/1, Neck, Head, arms, five-finger hands, legs) but each was re-exported with
 different tools, so their bone axes differ: a clip can't be copied across as local rotations. Each bone is retargeted in
 world space instead: the source bone's rotation away from its rest pose (after lining its rest direction up with the
-trainer's bone) is applied to the trainer bone's rest rotation. Bones outside the core (hair, skirts, bags) ride along."""
+trainer's bone) is applied to the trainer bone's rest rotation. Bones outside the core (hair, skirts, bags) ride along.
+
+Arm clean-up (docs/customiser/animation.md): torso, clavicle and foot bones copy the source's rotation change rather than
+its direction (--delta 0 turns that off), the forearm's twist is shared with the wrist (--twist off|<share>, default 0.5),
+and each frame's arms are pushed out of the trainer's own torso, hips, skirt and bags (--collide 0 turns that off)."""
 import bpy, sys, os, re, math
 from mathutils import Matrix, Quaternion, Vector
 
@@ -63,6 +67,329 @@ AIM = {
     'LThigh': 'LLeg', 'LLeg': 'LFoot', 'LFoot': 'LToe', 'LToe': None,
     'RThigh': 'RLeg', 'RLeg': 'RFoot', 'RFoot': 'RToe', 'RToe': None,
 }
+# Bones whose rest direction differs between the rigs by convention, not by pose: Rigify's clavicle runs 38 deg backward
+# from the sternum while a Masters clavicle runs straight out, its pelvis leans 14 deg, heeled feet point down. Copying
+# the source's absolute direction there drags every trainer's shoulders 2-12 cm back and in, so the arms hang into
+# backpacks, hair and the torso. These bones copy the source's world-space rotation *change* from its rest and keep the
+# trainer's own rest direction; arms, legs and fingers keep copying the source's absolute direction.
+DELTA = set() if opts.get('delta') == '0' else {'Hips', 'Spine0', 'Spine1', 'Neck', 'Head', 'LShoulder', 'RShoulder', 'LFoot', 'RFoot', 'LToe', 'RToe'}
+LOOPS = {'idle', 'idle_fold', 'cheer', 'sad'}  # clips the game loops: their arm fixes are smoothed across the seam
+COLLIDE = opts.get('collide') != '0'
+# A Masters forearm has no twist bone: a clip's pronation twists the whole forearm at the elbow (118 deg in 'throw'), the
+# elbow skin collapses and the sleeve folds through itself. The forearm carries this share of the upper-arm-to-hand
+# twist; the hand keeps its world rotation, so the wrist takes the rest.
+TWIST_SHARE = None if opts.get('twist') == 'off' else float(opts.get('twist', 0.5))
+
+# ---- arm collision: the arms must clear the trainer's own torso, hips, skirt and bags (the Quaternius mannequin they
+# were authored on has shoulders 1.2x its hip width; a Masters trainer's are 0.3-1.1x) ----
+CARRIERS = ('Spine1', 'Spine0', 'Hips', 'LThigh', 'RThigh')  # body bones whose geometry the arms must clear
+SKIP_UNDER = ('Head', 'LArm', 'RArm', 'LShoulder', 'RShoulder', 'LLeg', 'RLeg')  # hair, the arms, shoulder caps, shins
+SLICE, MIN_PEN = 0.02, 0.002
+BUDGET = {'Arm': math.radians(35), 'ForeArm': math.radians(30)}   # most the shoulder / elbow may move per frame
+RESIDUAL = {'Arm': math.radians(4), 'ForeArm': math.radians(4)}    # unsmoothed clean-up after the smoothing
+
+
+def hull2d(pts):
+    """convex hull, counter-clockwise (Andrew's monotone chain)"""
+    pts = sorted(set(pts))
+    if len(pts) < 3:
+        return pts
+    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
+    lo, hi = [], []
+    for p in pts:
+        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
+            lo.pop()
+        lo.append(p)
+    for p in reversed(pts):
+        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
+            hi.pop()
+        hi.append(p)
+    return lo[:-1] + hi[:-1]
+
+
+def poly_exit(poly, x, y, dx, dy):
+    """how far a point inside a convex CCW polygon must move along (dx, dy) to leave it"""
+    t = 1e9
+    for i in range(len(poly)):
+        ax, ay = poly[i]
+        bx, by = poly[(i + 1) % len(poly)]
+        ex, ey = bx - ax, by - ay
+        L = math.hypot(ex, ey) or 1e-9
+        nx, ny = ey / L, -ex / L
+        dn = dx * nx + dy * ny
+        if dn > 1e-9:
+            t = min(t, -((x - ax) * nx + (y - ay) * ny) / dn)
+    return max(t, 0.0)
+
+
+def poly_signed(poly, x, y):
+    """signed distance from (x, y) to a convex CCW polygon (negative inside) and the outward direction"""
+    inside, best, bn, od, on = True, -1e9, (0.0, 0.0), 1e9, (0.0, 0.0)
+    for i in range(len(poly)):
+        ax, ay = poly[i]
+        bx, by = poly[(i + 1) % len(poly)]
+        ex, ey = bx - ax, by - ay
+        L2 = ex * ex + ey * ey or 1e-12
+        L = math.sqrt(L2)
+        nx, ny = ey / L, -ex / L
+        d = (x - ax) * nx + (y - ay) * ny
+        if d > best:
+            best, bn = d, (nx, ny)
+        if d > 0:
+            inside = False
+        t = max(0.0, min(1.0, ((x - ax) * ex + (y - ay) * ey) / L2))
+        cx, cy = ax + ex * t, ay + ey * t
+        dd = math.hypot(x - cx, y - cy)
+        if dd < od:
+            od, on = dd, (((x - cx) / dd, (y - cy) / dd) if dd > 1e-9 else (nx, ny))
+    return (best, bn) if inside else (od, on)
+
+
+def arm_setup(T, mesh, fingers):
+    """Collision volumes from the trainer's own skinned mesh at rest: for each carrier bone (and each bag, skirt or other
+    accessory riding on it) 2 cm horizontal slices, each the convex hull of that group's vertices. Arm samples: spheres
+    along the distal upper arm, the forearm and the hand, sized from the arm's own vertices."""
+    bpy.context.view_layer.update()
+    Tmw, mw, bones = T.matrix_world.copy(), mesh.matrix_world.copy(), T.data.bones
+    gname = {g.index: g.name for g in mesh.vertex_groups}
+    under = {n: {n} | {c.name for c in bones[n].children_recursive} for n in bones.keys()}
+    arms = under['LArm'] | under['RArm']
+    groups, armpts = {}, {}
+    for v in mesh.data.vertices:
+        if not v.groups:
+            continue
+        n = gname.get(max(v.groups, key=lambda x: x.weight).group)
+        if n not in bones:
+            continue
+        p = mw @ v.co
+        if n in arms:
+            armpts.setdefault(n, []).append(p)
+            continue
+        b, acc = bones[n], None
+        while b and b.name not in CARRIERS and b.name not in SKIP_UNDER:
+            acc, b = b.name, b.parent
+        if not b or b.name in SKIP_UNDER:
+            continue
+        kind = 'body' if acc is None or re.search('breast|collar|pocket|belt', acc, re.I) else \
+            'skirt' if re.search('skirt|dress|cloth|hem|jaket|jacket|coat|pants|scarf', acc, re.I) else acc
+        groups.setdefault((b.name, kind), []).append(p)
+    vols = []
+    for (car, kind), pts in groups.items():
+        if len(pts) < 20:
+            continue
+        z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
+        sl = []
+        for i in range(int((z1 - z0) / SLICE) + 1):
+            zc = z0 + i * SLICE
+            h = hull2d([(round(p.x, 4), round(p.y, 4)) for p in pts if abs(p.z - zc) <= 0.75 * SLICE])
+            sl.append(h if len(h) >= 3 else None)
+        rest = Tmw @ bones[car].matrix_local
+        box = [(min(p[0] for p in h), max(p[0] for p in h), min(p[1] for p in h), max(p[1] for p in h)) if h else None for h in sl]
+        vols.append(dict(carrier=car, kind=kind, z0=z0, slices=sl, box=box, rest=rest, rest_rot=rest.decompose()[1]))
+    samples = {}
+    for s in 'LR':
+        head = lambda n: Tmw @ bones[n].head_local
+        segs = [(s + 'Arm', head(s + 'Arm'), head(s + 'ForeArm'), (0.6, 0.8, 1.0), 'upper'),
+                (s + 'ForeArm', head(s + 'ForeArm'), head(s + 'Hand'), (0.25, 0.5, 0.75, 1.0), 'fore')]
+        mid = fingers.get(s, {}).get('middle')
+        if mid:
+            segs += [(s + 'Hand', head(s + 'Hand'), head(mid[0]), (0.5, 1.0), 'hand'), (mid[0], head(mid[0]), head(mid[1]), (1.0,), 'hand')]
+        out = []
+        for bone, a, b, ts, seg in segs:
+            ax = b - a
+            d = ax.normalized()
+            mine = [p for n_, ps in armpts.items() if n_ in under[bone] for p in ps]
+            for t in ts:
+                c = a + ax * t
+                rs = sorted(((p - c) - d * (p - c).dot(d)).length for p in mine if abs((p - c).dot(d)) < 0.025)
+                r = rs[int(len(rs) * 0.8)] if len(rs) >= 5 else 0.03
+                out.append(dict(bone=bone, seg=seg, r=min(r, 0.08), local=(Tmw @ bones[bone].matrix_local).inverted() @ c))
+        # plus the arm's outermost vertices (farthest-point sampled), each riding on its own bone: cuffs, gloves and spread
+        # fingers stick out past any sphere around the bone. Only the arm's own bones: a sleeve or ribbon riding on the
+        # forearm (LSleeve...) hangs into the body in any arm pose, and chasing it flings the arm out (Iris: 70 deg)
+        a0, e0 = head(s + 'Arm'), head(s + 'ForeArm')
+        own = {s + 'Arm', s + 'ForeArm', s + 'Hand'} | {n_ for ch in fingers.get(s, {}).values() for n_ in ch}
+        pick = {'upper': [], 'fore': [], 'hand': []}
+        for n_, ps in armpts.items():
+            if n_ not in own:
+                continue
+            seg = 'hand' if n_ in under[s + 'Hand'] else 'fore' if n_ in under[s + 'ForeArm'] else 'upper'
+            for p in ps:
+                if seg != 'upper' or (p - a0).dot(e0 - a0) >= 0.5 * (e0 - a0).length_squared:
+                    pick[seg].append((p, n_))
+        for seg, lst in pick.items():
+            chosen, dist = [], [1e9] * len(lst)
+            for _ in range(min(8, len(lst))):
+                i = max(range(len(lst)), key=lambda j: dist[j])
+                chosen.append(lst[i])
+                dist = [min(dist[j], (lst[j][0] - lst[i][0]).length) for j in range(len(lst))]
+            for p, n_ in chosen:
+                out.append(dict(bone=n_, seg=seg, r=0.006, local=(Tmw @ bones[n_].matrix_local).inverted() @ p))
+        samples[s] = out
+    chains = {s + j: sorted(under[s + j]) for s in 'LR' for j in ('Arm', 'ForeArm')}
+    # which way is "out" for each arm (rest world X): hands in the hips, thighs or skirt are pushed straight out to the
+    # side (an arm spread), so a hand swinging past the hip never flips between being pushed forward and backward
+    lat = {s: 1.0 if (Tmw @ bones[s + 'Arm'].head_local).x > (Tmw @ bones['Hips'].head_local).x else -1.0 for s in 'LR'}
+    log('collision', ' '.join(f"{v['carrier']}/{v['kind']}" for v in vols), 'radii', [round(x['r'], 3) for x in samples['L']])
+    return dict(vols=vols, samples=samples, chains=chains, lat=lat)
+
+
+def pen_worst(P, setup, side, Tmw, cache):
+    """deepest overlap of one arm's samples with the body volumes this frame: (depth, sample, push dir (world), point)"""
+    best = None
+    for s in setup['samples'][side]:
+        pw = Tmw @ P[s['bone']] @ s['local']
+        for g in setup['vols']:
+            car = g['carrier']
+            if car not in cache:
+                M = Tmw @ P[car]
+                cache[car] = (M.inverted(), M.decompose()[1])
+            inv, rot = cache[car]
+            q = g['rest'] @ inv @ pw  # back to the rest pose through the carrier's own motion
+            i = int(round((q.z - g['z0']) / SLICE))
+            if i < 0 or i >= len(g['slices']) or g['slices'][i] is None:
+                continue
+            bx = g['box'][i]
+            r = s['r']
+            if q.x < bx[0] - r or q.x > bx[1] + r or q.y < bx[2] - r or q.y > bx[3] + r:
+                continue
+            d, (nx, ny) = poly_signed(g['slices'][i], q.x, q.y)
+            pen = s['r'] - d
+            if d < 0 and car in ('Hips', 'LThigh', 'RThigh'):
+                nx, ny = setup['lat'][side], 0.0
+                pen = s['r'] + poly_exit(g['slices'][i], q.x, q.y, nx, ny)
+            if pen > (best[0] if best else MIN_PEN):
+                best = (pen, s, ((rot @ g['rest_rot'].inverted()) @ Vector((nx, ny, 0.0))).normalized(), pw)
+    return best
+
+
+def solve(P, setup, side, Tmw, Tinv, budget):
+    """push one arm out of the body: the smallest rotation about the shoulder that clears the deepest sample, then the
+    elbow for forearm/hand samples once the shoulder's budget is spent. Edits P (armature-space pose) in place."""
+    used, cache = {'Arm': 0.0, 'ForeArm': 0.0}, {}
+    for _ in range(12):
+        w = pen_worst(P, setup, side, Tmw, cache)
+        if not w:
+            return 0.0
+        pen, s, nw, pw = w
+        for j in ('Arm', 'ForeArm'):
+            if (j == 'ForeArm' and s['seg'] == 'upper') or used[j] >= budget[j] - 1e-4:
+                continue
+            pivot = (Tmw @ P[side + j]).translation
+            lever = pw - pivot
+            axis = lever.cross(nw)
+            if axis.length < 1e-6:
+                continue
+            axis.normalize()
+            lp = (lever - axis * lever.dot(axis)).length
+            ang = min(math.atan2(pen + 0.002, lp), budget[j] - used[j])
+            M = Tinv @ Matrix.Translation(pivot) @ Quaternion(axis, ang).to_matrix().to_4x4() @ Matrix.Translation(-pivot) @ Tmw
+            for n in setup['chains'][side + j]:
+                P[n] = M @ P[n]
+            used[j] += ang
+            break
+        else:
+            return pen
+    w = pen_worst(P, setup, side, Tmw, cache)
+    return w[0] if w else 0.0
+
+
+def split_twist(P, T, side):
+    """move part of the forearm's twist (about its own axis) to the wrist; the hand's world rotation is untouched"""
+    b = T.data.bones
+    a, f, h = b[side + 'Arm'], b[side + 'ForeArm'], b[side + 'Hand']
+    # the elbow->wrist line in the forearm's own frame (a Collada bone's Y axis needn't point at its child)
+    d = (f.matrix_local.inverted() @ h.head_local).normalized()
+    axis = (P[f.name].to_quaternion() @ d).normalized()
+    pred = P[a.name].to_quaternion() @ (a.matrix_local.inverted() @ f.matrix_local).to_quaternion()
+    ref = (pred @ d).rotation_difference(axis) @ pred  # the forearm with no twist of its own
+    dq = P[h.name].to_quaternion() @ (ref @ (f.matrix_local.inverted() @ h.matrix_local).to_quaternion()).inverted()
+    tw = 2 * math.atan2(Vector((dq.x, dq.y, dq.z)).dot(axis), dq.w)  # the hand's twist about the forearm
+    tw = (tw + math.pi) % (2 * math.pi) - math.pi
+    P[f.name] = Matrix.Translation(P[f.name].translation) @ (Quaternion(axis, tw * TWIST_SHARE) @ ref).to_matrix().to_4x4()
+
+
+def rechain(P, order, mapped):
+    """re-derive each bone's head from its parent (and ride-along bones' whole pose) after an edit"""
+    for tb in order:
+        n = tb.name
+        if not tb.parent or n == 'Hips':
+            continue
+        c = P[tb.parent.name] @ tb.parent.matrix_local.inverted() @ tb.matrix_local
+        P[n] = Matrix.Translation(c.translation) @ P[n].to_quaternion().to_matrix().to_4x4() if n in mapped else c
+
+
+def local_delta(P0, P1, parent, bone):
+    """the rotation, in the parent's frame, that turns the bone's old local rotation into its new one"""
+    r = lambda P, n: P[n].decompose()[1]
+    return (r(P1, parent).inverted() @ r(P1, bone)) @ (r(P0, parent).inverted() @ r(P0, bone)).inverted()
+
+
+def apply_delta(P, parent, bone, dq, chain):
+    rp = P[parent].decompose()[1]
+    piv = P[bone].translation.copy()
+    M = Matrix.Translation(piv) @ (rp @ dq @ rp.inverted()).to_matrix().to_4x4() @ Matrix.Translation(-piv)
+    for n in chain:
+        P[n] = M @ P[n]
+
+
+def smooth(qs, loop, sigma=1.5):
+    """Gaussian-blur per-frame fixes (rotation vectors), so the arm eases out before it would touch and back after;
+    a looping clip wraps around its seam"""
+    rv = []
+    for q in qs:
+        q = -q if q.w < 0 else q
+        ax, an = q.to_axis_angle()
+        rv.append(Vector(ax) * an)
+    n = len(rv)
+    m = n - 1 if loop and n > 2 else n  # a looping clip's last frame repeats its first
+    idx = (lambda i: i % m) if loop else (lambda i: min(max(i, 0), n - 1))
+    K = int(3 * sigma + 0.5)
+    g = [math.exp(-k * k / (2 * sigma * sigma)) for k in range(-K, K + 1)]
+    out = []
+    for i in range(n):
+        v = Vector((0.0, 0.0, 0.0))
+        for k, gk in zip(range(-K, K + 1), g):
+            v += rv[idx(i + k)] * gk
+        v /= sum(g)
+        out.append(Quaternion(v.normalized(), v.length) if v.length > 1e-9 else Quaternion())
+    return out
+
+
+def fix_arms(poses, setup, T, loop, rounds=2):
+    """per frame minimal shoulder/elbow fixes, smoothed over time (twice: the second round fixes what the blur gave
+    back), then a small unsmoothed clean-up; edits poses"""
+    Tmw = T.matrix_world.copy()
+    Tinv = Tmw.inverted()
+    st = {}
+    for side in 'LR':
+        par = T.data.bones[side + 'Arm'].parent.name
+        ch_a, ch_f = setup['chains'][side + 'Arm'], setup['chains'][side + 'ForeArm']
+        tot_sh, tot_el, pre = [Quaternion() for _ in poses], [Quaternion() for _ in poses], []
+        for rnd in range(rounds):
+            ex_sh, ex_el = [], []
+            for i, P in enumerate(poses):
+                Q = dict(P)
+                apply_delta(Q, par, side + 'Arm', tot_sh[i], ch_a)
+                apply_delta(Q, side + 'Arm', side + 'ForeArm', tot_el[i], ch_f)
+                Q0 = dict(Q)
+                if rnd == 0:
+                    w = pen_worst(Q, setup, side, Tmw, {})
+                    pre.append(w[0] if w else 0.0)
+                solve(Q, setup, side, Tmw, Tinv, BUDGET)
+                ex_sh.append(local_delta(Q0, Q, par, side + 'Arm'))
+                ex_el.append(local_delta(Q0, Q, side + 'Arm', side + 'ForeArm'))
+            cap = lambda q, a: q if q.angle <= a else Quaternion(q.axis, a)
+            tot_sh = [cap(e @ t, BUDGET['Arm']) for e, t in zip(smooth(ex_sh, loop), tot_sh)]
+            tot_el = [cap(e @ t, BUDGET['ForeArm']) for e, t in zip(smooth(ex_el, loop), tot_el)]
+        post = []
+        for i, P in enumerate(poses):
+            apply_delta(P, par, side + 'Arm', tot_sh[i], ch_a)
+            apply_delta(P, side + 'Arm', side + 'ForeArm', tot_el[i], ch_f)
+            post.append(solve(P, setup, side, Tmw, Tinv, RESIDUAL))
+        st[side] = dict(pre_cm=round(max(pre) * 100, 1), post_cm=round(max(post) * 100, 1),
+                        shoulder_deg=round(max(math.degrees(q.angle) for q in tot_sh), 1), elbow_deg=round(max(math.degrees(q.angle) for q in tot_el), 1))
+    return st
 
 
 def log(*a):
@@ -231,6 +558,7 @@ def build(tid, path, libs):
     Trot = Tmw.decompose()[1].normalized()
     Tsc = Tmw.to_scale()
 
+    setup = arm_setup(T, skinned[0], fingers) if COLLIDE else None
     made = []
     for clip, spec in CLIPS.items():
         lib = spec[0]
@@ -290,6 +618,7 @@ def build(tid, path, libs):
         k = (Trest['Hips'][0].z) / max(1e-6, Srest[hip_src][0].z)
         keys = {n: [] for n in mp}
         hip_loc = []
+        poses = []
         for act, f in frames:
             S.animation_data.action = act
             bpy.context.scene.frame_set(f)
@@ -308,16 +637,28 @@ def build(tid, path, libs):
                     continue
                 sn = mp[n]
                 qs = Sw[sn].decompose()[1].normalized()
-                qw = qs @ Srest[sn][1].inverted() @ align[n].inverted() @ Trest[n][1]
+                qw = qs @ Srest[sn][1].inverted() @ (Quaternion() if n in DELTA else align[n].inverted()) @ Trest[n][1]
                 q_arm = (Trot.inverted() @ qw).normalized()
                 pos = chain.translation.copy()
                 if n == 'Hips':
                     d = Sw[sn].translation - Srest[sn][0]
                     wpos = Trest['Hips'][0] + d * k
                     pos = Tmw.inverted() @ wpos
-                Pm = Matrix.Translation(pos) @ q_arm.to_matrix().to_4x4()
-                P[n] = Pm
-                basis = chain.inverted() @ Pm
+                P[n] = Matrix.Translation(pos) @ q_arm.to_matrix().to_4x4()
+            if TWIST_SHARE is not None:
+                for s_ in 'LR':
+                    split_twist(P, T, s_)
+                rechain(P, order, mp)
+            poses.append(P)
+        if setup:
+            log(tid, clip, fix_arms(poses, setup, T, clip in LOOPS))
+        for P in poses:
+            for tb in order:
+                n = tb.name
+                if n not in mp:
+                    continue
+                chain = P[tb.parent.name] @ tb.parent.matrix_local.inverted() @ tb.matrix_local if tb.parent else tb.matrix_local
+                basis = chain.inverted() @ P[n]
                 keys[n].append(basis.to_quaternion().normalized())
                 if n == 'Hips':
                     hip_loc.append(basis.translation.copy())
```

Rebuild all 17, 4-6 min with Blender 4.2 (the collision pass adds about 15 s per trainer). Untrusted rips: `--factory-startup --disable-autoexec`. `<rips>` is the
folder the Masters rips were extracted to; the job list is in Appendix B:

```
blender --background --factory-startup --disable-autoexec --python tools/build-trainers.py -- \
  --out <build-dir> --ual1 <AnimationLibrary_Godot_Standard.glb> --ual2 <UAL2_Standard.glb> <17 jobs, Appendix B>
```

Then compress into the repo, as the shipped files were. They were written by glTF-Transform 4.5.1 with
`EXT_meshopt_compression` + `KHR_mesh_quantization` [V, the GLB headers]; the exact flags used are [U]:

```
for f in <build-dir>/*.glb; do npx gltf-transform meshopt "$f" "public/trainers/$(basename "$f")"; done
```

Verify:

1. `node tools/arm-clip-check.mjs public/trainers/*.glb`. Expect section 3.1's "after" numbers. Quantisation shifts
   them by under 1 cm.
2. The build log prints `[trainers] <id> <clip> {'L': {'pre_cm', 'post_cm', 'shoulder_deg', 'elbow_deg'}, 'R': ...}`
   per clip. `post_cm` should be 0 except Hilbert and Hilda `cheer`.
3. Visual: Profile, 3D TRAINER turntable (`Stage.trainer()`), each clip at 0/25/50/75 % from the front, side and back,
   1536x864 per the testing notes. In battle, the player's own trainer is seen from behind, so check backpacks and hair
   from the back.
4. Size: the raw builds are 1.0-2.0 MB each, as before, so the compressed set stays about 11 MB.

Variants for A/B checks: `--delta 0`, `--collide 0`, `--twist off` (or `--twist 0.3`).

---

## 5. Runtime post-mixer correction for the customiser

The baked fix (B) works per preset. A customised trainer mixes parts with different bulk, such as a puffer jacket or a
flared skirt, on one base body with one clip set. Native clips (LGPE, SwSh) are authored for the default outfit, so
bulkier parts need a correction at runtime, after the mixer.

**Data, once per base body.** Port `arm_setup()` to TS and run it on the loaded base at its bind pose, cached per GLTF.
That gives the carrier volumes (bind-pose hull slices, as Float32Arrays in model space, Y up), the arm samples (spheres
only: 10 per arm) and each carrier's bind matrix. **Per outfit:** `bulk = {chest, waist, hip, thigh}`, the maximum over
the worn parts. Each part's value is computed offline by `tools/avatar-check.mjs` (proposed in rip-sources.md section 5):
how far the part's vertices stick out of the base body's slice hulls in each band. It is stored in
`src/data/avatar-parts.json` as `bulk` (metres). Bands follow the carrier: `Spine1` = chest, `Spine0` = waist, `Hips`
and the skirts on it = hip, `L/RThigh` = thigh. With LGPE names: `Spine3`/`Spine2` = chest, `Spine1` = waist,
`Waist`/`Hips` = hip.

**Per frame**, in `TrainerModel.update(dt)` after `this.mixer.update(dt)`:

```ts
// src/battle/armfix.ts (sketch: a port of fix_arms/pen_worst/solve from tools/build-trainers.py; untested in the browser)
import { Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three/webgpu';

export interface Bulk { chest: number; waist: number; hip: number; thigh: number }   // metres, model units
interface Vol { bone: Bone; bind: Matrix4; bindInv: Matrix4; y0: number; slices: (Float32Array | null)[]; band: keyof Bulk; lateral: boolean }
interface Ball { bone: Bone; local: Vector3; r: number }
interface Arm { up: Bone; balls: Ball[]; out: number; fix: Quaternion }   // out: +1/-1, which way is "outward" in bind X

const SLICE = 0.02, I = new Quaternion();
const _p = new Vector3(), _q = new Vector3(), _piv = new Vector3(), _ax = new Vector3(), _lev = new Vector3(), _n = new Vector3();
const _qw = new Quaternion(), _qp = new Quaternion(), _ql = new Quaternion(), _tot = new Quaternion(), _q0 = new Quaternion(), _m = new Matrix4();
const toBind = new Map<Vol, Matrix4>();

export class ArmFix {
  bulk: Bulk = { chest: 0, waist: 0, hip: 0, thigh: 0 };
  constructor(private vols: Vol[], private arms: Arm[], private scale = 1) {}

  /** After mixer.update(): push each upper arm out of the body by the smallest rotation about the shoulder. Eased in
   *  fast (30 ms) and out slow (150 ms); the mixer rewrites bone.quaternion every frame, so the fix never accumulates. */
  update(dt: number, root: Object3D) {
    root.updateMatrixWorld(true);
    for (const v of this.vols) (toBind.get(v) ?? toBind.set(v, new Matrix4()).get(v)!).copy(v.bone.matrixWorld).invert().premultiply(v.bind);
    for (const a of this.arms) {
      const want = this.solve(a);
      const k = 1 - Math.exp(-dt / (want.angleTo(I) > a.fix.angleTo(I) ? 0.03 : 0.15));
      a.fix.slerp(want, k);
      a.up.quaternion.premultiply(a.fix);
      a.up.updateMatrixWorld(true);
    }
  }

  private solve(a: Arm): Quaternion {
    _q0.copy(a.up.quaternion); _tot.identity();
    for (let it = 0; it < 3; it++) {
      const hit = this.deepest(a); if (!hit) break;
      a.up.getWorldPosition(_piv);
      _lev.subVectors(hit.p, _piv); _ax.crossVectors(_lev, hit.n); if (_ax.lengthSq() < 1e-12) break; _ax.normalize();
      const lp = _lev.addScaledVector(_ax, -_lev.dot(_ax)).length();
      _qw.setFromAxisAngle(_ax, Math.atan2(hit.pen * this.scale + 0.002, lp));     // world rotation about the shoulder
      a.up.parent!.getWorldQuaternion(_qp);
      _ql.copy(_qp).invert().multiply(_qw).multiply(_qp);                         // the same rotation, parent frame
      a.up.quaternion.premultiply(_ql); a.up.updateMatrixWorld(true); _tot.premultiply(_ql);
    }
    a.up.quaternion.copy(_q0); a.up.updateMatrixWorld(true);
    return _tot.clone();
  }

  private deepest(a: Arm) {
    let best = 0.002, hit: { pen: number; p: Vector3; n: Vector3 } | null = null;
    for (const b of a.balls) {
      _p.copy(b.local).applyMatrix4(b.bone.matrixWorld);
      for (const v of this.vols) {
        _q.copy(_p).applyMatrix4(toBind.get(v)!);                                   // back to the bind pose via this carrier
        const poly = v.slices[Math.round((_q.y - v.y0) / SLICE)]; if (!poly) continue;
        let [d, nx, nz] = polySigned(poly, _q.x, _q.z), pen = b.r + this.bulk[v.band] - d;
        if (d < 0 && v.lateral) { nx = a.out; nz = 0; pen = b.r + this.bulk[v.band] + polyExit(poly, _q.x, _q.z, nx, 0); }
        if (pen > best) {
          best = pen;
          _n.set(nx, 0, nz).transformDirection(_m.copy(v.bone.matrixWorld).multiply(v.bindInv));   // bind -> now
          hit = { pen, p: _p.clone(), n: _n.clone() };
        }
      }
    }
    return hit;
  }
}
// polySigned / polyExit: straight ports of poly_signed / poly_exit (slices stored as [x0, z0, x1, z1, ...], CCW in x-z)
```

- **Wiring.** `TrainerModel` constructor: build or fetch the cached `ArmFix` data from the cloned body *before* the first
  `play()` (the skeleton must still be at bind; call `skinnedMesh.skeleton.pose()` first). Map bones by name on each
  clone. `TrainerModel.update(dt)`: `this.mixer.update(dt); this.armfix?.update(dt, this.root)`. Customiser:
  `TrainerModel.setOutfit(spec)` sets `armfix.bulk`. `scale` is the root's world scale (`TRAINER_SCALE` in battle, the
  turntable's in `Stage.trainer()`).
- **Presets.** Their clips already carry the baked fix, so the runtime pass only catches crossfade blends. It's cheap
  enough to leave on.
- **Cost (estimate).** 2 arms x 10 balls x 6-9 volumes per pass, a bounding-box reject before each hull test, at most
  3 passes. About 0.02-0.1 ms per trainer per frame. Measure with `performance.now()` around `update` over 600 frames;
  budget 0.1 ms.
- **Cheapest fallback** (no volumes). Spread each arm by `atan2(bulk.hip, armLength)` about the body's forward axis,
  weighted by how much the arm hangs (`smoothstep(0.3, 0.9, -upperArmDir.y)`). That fixes skirts and baggy trousers,
  but not chest bulk with folded arms.
- **Verify.** A `?armfix=debug` flag that draws each slice as a `LineLoop` on its carrier and turns balls red while
  they overlap. Turntable screenshots of the bulkiest outfit at 0/25/50/75 % of each clip (front, side, back). Toggle
  the fix to compare.

---

## 6. Where the residuals go: native clips beat retargeting

Retargeting can only approximate. Clips authored for a body never clip on that body. rip-sources.md section 4.2 lists the
sources; for animation:

| rig | real clips, how | what they fix here |
|---|---|---|
| Masters EX (the 17 presets) | own app data, then PokeModelExporter `masters-person <folder> <actor> --clips ... --set` [V README, per rip-sources] | every preset on its own motions: no retarget, no clipping, real hair and sleeve motion. Add a `--native` mode to `build-trainers.py` that only renames clips (rip-sources.md section 5) |
| LGPE hero / heroine (customiser base) | own RomFS, then `lgpe-person <bin> tr0001_00_hero --all-clips` = 98 clips [V README] | twist bones (`L/RArmEX`, `L/RForeArmEX`), native throw, idle, field walk/run; parts on one skeleton |
| SwSh trainers / player | own RomFS; `.gfbanm` via gfbanm_importer or PokeModelExporter `swsh-person` [V] | `ballthrow01`, `order01`, `battlewait01_loop`, `lose01_start`, field clips [V names] |
| Sun/Moon Elio (TMR) | SMD battle, cutscene and Z-Move clips on TMR [V] | pipeline test only (3DS style) |
| Pokemon Champions | Unity bundles (AssetRipper / AssetStudio), untested [U] | 13 throw styles, 16 pre-battle and 8 victory poses [V Serebii], if the bundles open |

---

## 7. Better animation sources (trainers now, adventure mode later)

Needs: trainer battle set (idle and variants, ball throw, command/point, cheer/victory, flinch, nod, sad/lose, Mega
pose); adventure (walk, run, idle variants, talk, sit, interact, carry, climb, swim, fish). Everything retargeted goes
through the patched `build-trainers.py` (add entries to `CLIPS`), so (A)-(C) apply.

| source | licence | trainer / adventure clips (relevant ones) | rig, format | effort here | verdict |
|---|---|---|---|---|---|
| **Quaternius UAL1 Standard** (on disk) | CC0 [V License.txt] | 45: `Idle_Loop`, `Idle_Talking_Loop`, `Idle_Torch_Loop`, `Walk_Loop`, `Walk_Formal_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Sitting_Enter/Idle_Loop/Talking_Loop/Exit`, `Interact`, `PickUp_Table`, `Push_Loop`, `Dance_Loop`, `Hit_Chest/Head`, `Spell_Simple_*`, `Punch_*`, `Jump_*`, `Roll`, `Crouch_*`, `Swim_*`, `Driving_Loop`, `Fixing_Kneeling`, `Death01` [V] | Rigify `DEF-*`, GLB | none: in `MAP` | keep; covers adventure walk/run/talk/sit today |
| **Quaternius UAL2 Standard** (on disk) | CC0 [V] | 43: `Idle_FoldArms_Loop`, `Idle_No_Loop`, `Yes`, `OverhandThrow`, `Idle_TalkingPhone_Loop`, `Idle_Rail_Call/Loop`, `Idle_Lantern_Loop`, `Consume`, `Chest_Open`, `Walk_Carry_Loop`, `LayToIdle`, `ClimbUp_1m_RM`, `NinjaJump_*`, `Slide_*`, `Farm_*`, `TreeChopping_Loop`, `Hit_Knockback`, `Sword_*`, `Shield_*`, `Zombie_*` [V] | UE-style (`pelvis`, `clavicle_l`), GLB | none | keep |
| UAL1 full / UAL2 Source | CC0; UAL2 Source $14.99 [V itch] | UAL1 120+, UAL2 130+ incl. fishing, parkour, combos [V]; exact names [U] (Quaternius animation viewer) | same rigs | none | cheapest upgrade: fishing, more idles and emotes |
| **KayKit Character Animations** | CC0 [V] | 133 humanoid clips for `Rig_Medium` (1.1 added 28 tool clips) [V]; names [U] | KayKit rig | add a `MAP` entry per rig | gesture and emote variety; chunkier style |
| **100STYLE** | CC BY 4.0, credit "The 100STYLE Dataset - Ian Mason" [V] | 100 locomotion styles, each fwd/back/sidestep walk + run, idle, transitions; 60 fps, 28-bone skeleton, BVH (+ FBX retargeted to a skinned character) [V] | BVH | Blender BVH import + `MAP` + foot-lock cleanup | adventure NPC walk/idle variety (Proud, Old, Happy...) |
| **CMU Graphics Lab mocap** | free incl. commercial, credit requested ("obtained from mocap.cs.cmu.edu") [V secondary quotes; live FAQ unreachable] | about 2,600 trials: walks, runs, sits, gestures, throws, dances | ASF/AMC, BVH (cgspeed) | heavy cleanup (noise, foot slide) | raw material only |
| **Rancid Milk "Massive Library of Free 3D Character Animations"** (CMU, retargeted) | custom permissive: use, modify, redistribute, but don't sell as animations; credit CMU [V itch page] | 2,000+ CMU clips on a CC0 Quaternius model, glTF/FBX; root motion, no fingers, some jitter [V] | "a Quaternius model" via Auto-Rig Pro [V]; same bones as UAL [U] | if UAL bones, `MAP` reuse | best bulk source for talk/wave/point/cheer variants |
| **Bandai Namco Research Motion Dataset 1 + 2** | CC BY-NC 4.0 [V README] | DS1: 17 content types (daily, fighting, dance) x 15 styles; DS2: 10 types (locomotion, hand actions) x 7 styles, 384,931 frames; BVH [V] | BVH | cleanup + `MAP` | fine for this non-commercial fan game with credit; styled gestures |
| Mixamo | Adobe terms: royalty-free in projects, no redistribution of the raw files [U exact text]; needs the user's Adobe ID | thousands incl. waving, pointing, cheering, throws, sitting, talking; per-clip **Character Arm-Space** slider (avoids body clipping at download) [V community] | Mixamo rig, FBX | `MAP` entry | fills gaps; licence grey for a public repo |
| LAFAN1 (Ubisoft) | CC BY-NC-ND 4.0 [V] | 77 sequences: locomotion, fights, dances | BVH | - | **skip**: ND forbids shipping a retargeted derivative |
| AMASS | non-commercial research only [V] | - | SMPL | - | **skip** |

Credits: add every non-CC0 source to `public/trainers/CREDITS.txt` (and to the credits screen if clips ship).

---

## Appendix A: `tools/arm-clip-check.mjs`

Uses only packages already in `package.json` (`@gltf-transform/*`, `meshoptimizer`), like `tools/glbbox.mjs`. Prototype
run on all 17 shipped GLBs and on every variant above.

```js
// Arm-clipping check for the 3D trainers (docs/customiser/animation.md): skins every frame of every clip on the CPU and
// measures how far the arm sinks below the trainer's own body surface (torso, hips, skirt, legs, bag, head/hair).
//   node tools/arm-clip-check.mjs [--json out.json] [--fps 30] [--clips idle,throw] [--tmin 0.5] <a.glb> [b.glb ...]
//   node tools/arm-clip-check.mjs --clips idle --debug idle --frame 20 public/trainers/red.glb   (the clipping vertices)
// Per clip it prints forearm+hand / distal-upper-arm max depth in cm and the share of frames deeper than 1 cm.
// Arm = vertices whose strongest joint is the forearm, hand, fingers or anything under them, plus the upper arm past
// --tmin of its length (the armpit always folds into the torso). Body = triangles whose three vertices' strongest joints
// are outside both arms and the shoulder caps. A vertex is inside when the closest body triangle faces away from it
// (< 60 deg from its inward normal; back-to-back faces count as outside) and a ray going deeper leaves the body again
// within 60 cm (rejects open shells and flipped normals); depth = distance to that triangle, counted from 5 mm to 15 cm.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const args = process.argv.slice(2), opt = {}, files = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else files.push(args[i]);
const FPS = +(opt.fps ?? 30), ONLY = opt.clips ? opt.clips.split(',') : null;
const PEN = 0.005; // a vertex counts as clipping past 5 mm

// ---------- small column-major mat4 helpers ----------
const M4 = () => new Float64Array(16);
function compose(t, r, s, o) {
  const [x, y, z, w] = r, x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0]; o[3] = 0;
  o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1]; o[7] = 0;
  o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2]; o[11] = 0;
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o;
}
function mul(a, b, o) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function invert(m, o) { // general 4x4 inverse
  const a = m, b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5];
  const b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12];
  const b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
function slerp(a, b, t, o) {
  let [ax, ay, az, aw] = a, [bx, by, bz, bw] = b, c = ax * bx + ay * by + az * bz + aw * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t, k1 = t;
  if (c < 0.9995) { const th = Math.acos(c), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s; }
  o[0] = ax * k0 + bx * k1; o[1] = ay * k0 + by * k1; o[2] = az * k0 + bz * k1; o[3] = aw * k0 + bw * k1;
  const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; for (let i = 0; i < 4; i++) o[i] /= l; return o;
}
function m3q(m) { // rotation part of a column-major 4x4 -> quaternion [x,y,z,w] (columns normalised first)
  const c = [0, 4, 8].map((o) => { const l = Math.hypot(m[o], m[o + 1], m[o + 2]) || 1; return [m[o] / l, m[o + 1] / l, m[o + 2] / l]; });
  const m00 = c[0][0], m10 = c[0][1], m20 = c[0][2], m01 = c[1][0], m11 = c[1][1], m21 = c[1][2], m02 = c[2][0], m12 = c[2][1], m22 = c[2][2], tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y, z, w];
}
const floats = (acc) => { const n = acc.getCount(), e = acc.getElementSize(), out = new Float64Array(n * e), tmp = []; for (let i = 0; i < n; i++) { acc.getElement(i, tmp); for (let k = 0; k < e; k++) out[i * e + k] = tmp[k]; } return out; };

// closest point on triangle (Ericson, Real-Time Collision Detection 5.1.5); writes into o, returns o
function closest(px, py, pz, P, ia, ib, ic, o) {
  const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2], bx = P[ib * 3], by = P[ib * 3 + 1], bz = P[ib * 3 + 2], cx = P[ic * 3], cy = P[ic * 3 + 1], cz = P[ic * 3 + 2];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { o[0] = ax; o[1] = ay; o[2] = az; return o; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { o[0] = bx; o[1] = by; o[2] = bz; return o; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); o[0] = ax + v * abx; o[1] = ay + v * aby; o[2] = az + v * abz; return o; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { o[0] = cx; o[1] = cy; o[2] = cz; return o; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); o[0] = ax + w * acx; o[1] = ay + w * acy; o[2] = az + w * acz; return o; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); o[0] = bx + w * (cx - bx); o[1] = by + w * (cy - by); o[2] = bz + w * (cz - bz); return o; }
  const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn;
  o[0] = ax + abx * v + acx * w; o[1] = ay + aby * v + acy * w; o[2] = az + abz * v + acz * w; return o;
}

// does the ray o + t*d (t in (1 mm, maxT)) leave the body through some triangle (its outward normal along d)?
function exits(ox, oy, oz, dx, dy, dz, P, tris, fn, maxT) {
  for (let t = 0; t < tris.length; t += 3) {
    if (fn[t] * dx + fn[t + 1] * dy + fn[t + 2] * dz <= 0) continue; // entering face
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, sx = ox - P[a], sy = oy - P[a + 1], sz = oz - P[a + 2], u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt > 1e-3 && tt < maxT) return true;
  }
  return false;
}

async function check(file) {
  const doc = await io.read(file), root = doc.getRoot();
  const nodes = root.listNodes(), idx = new Map(nodes.map((n, i) => [n, i])), parent = new Int32Array(nodes.length).fill(-1);
  for (const n of nodes) for (const c of n.listChildren()) parent[idx.get(c)] = idx.get(n);
  const order = []; const visit = (i) => { order.push(i); for (const c of nodes[i].listChildren()) visit(idx.get(c)); };
  for (let i = 0; i < nodes.length; i++) if (parent[i] < 0) visit(i);
  const meshNode = nodes.find((n) => n.getSkin() && n.getMesh()), skin = meshNode.getSkin();
  const joints = skin.listJoints().map((j) => idx.get(j)), jname = skin.listJoints().map((j) => j.getName());
  const ibmA = floats(skin.getInverseBindMatrices()), IBM = joints.map((_, j) => ibmA.subarray(j * 16, j * 16 + 16));
  const jOf = new Map(jname.map((n, j) => [n, j]));
  // joint sets by hierarchy: each arm chain (Arm and below), the lower arm (ForeArm and below), body regions
  const under = (top) => { const s = new Set(), ti = idx.get(skin.listJoints()[jOf.get(top)]); for (let j = 0; j < joints.length; j++) { let p = joints[j]; while (p >= 0 && p !== ti) p = parent[p]; if (p === ti) s.add(j); } return s; };
  const armL = under('LArm'), armR = under('RArm'), lowL = under('LForeArm'), lowR = under('RForeArm');
  const head = jOf.has('Head') ? under('Head') : new Set(), legs = new Set([...(jOf.has('LThigh') ? under('LThigh') : []), ...(jOf.has('RThigh') ? under('RThigh') : [])]);
  const spine = jOf.has('Spine0') ? under('Spine0') : new Set();
  const caps = new Set([...(jOf.has('LShoulder') ? under('LShoulder') : []), ...(jOf.has('RShoulder') ? under('RShoulder') : [])].filter((j) => !armL.has(j) && !armR.has(j)));
  const region = (j) => head.has(j) ? 'head' : legs.has(j) ? 'legs' : /bag/i.test(jname[j]) ? 'bag' : spine.has(j) ? 'torso' : (jname[j] === 'Hips' || jname[j] === 'Waist' || jname[j] === 'Origin') ? 'hips' : 'skirt';
  // geometry (all primitives of the skinned mesh as one vertex list)
  let P0 = [], N0 = [], J = [], W = [], I = [], base = 0;
  for (const prim of meshNode.getMesh().listPrimitives()) {
    const pos = floats(prim.getAttribute('POSITION')), nor = floats(prim.getAttribute('NORMAL')), n = pos.length / 3;
    const sets = []; for (let s = 0; prim.getAttribute(`JOINTS_${s}`); s++) sets.push([floats(prim.getAttribute(`JOINTS_${s}`)), floats(prim.getAttribute(`WEIGHTS_${s}`))]);
    for (let v = 0; v < n; v++) { P0.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N0.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); const jj = [], ww = []; for (const [js, ws] of sets) for (let k = 0; k < 4; k++) if (ws[v * 4 + k] > 0) { jj.push(js[v * 4 + k]); ww.push(ws[v * 4 + k]); } J.push(jj); W.push(ww); }
    const ind = prim.getIndices() ? floats(prim.getIndices()) : Float64Array.from({ length: n }, (_, i) => i);
    for (const k of ind) I.push(k + base);
    base += n;
  }
  const NV = base, dom = new Int32Array(NV);
  for (let v = 0; v < NV; v++) { let b = -1, bw = -1; for (let k = 0; k < J[v].length; k++) if (W[v][k] > bw) { bw = W[v][k]; b = J[v][k]; } dom[v] = b; }
  // bind-space joint heads (inverse of each inverse-bind matrix) for the upper-arm distal test
  const bindHead = (name) => { const m = invert(IBM[jOf.get(name)], M4()); return [m[12], m[13], m[14]]; };
  const tArm = new Float64Array(NV); const kind = new Int8Array(NV); // 0 body, 1 L lower, 2 R lower, 3 L upper distal, 4 R upper distal, -1 ignored (armpit)
  for (const [side, arm, low, kL, kU] of [['L', armL, lowL, 1, 3], ['R', armR, lowR, 2, 4]]) {
    const a = bindHead(side + 'Arm'), e = bindHead(side + 'ForeArm'), d = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    for (let v = 0; v < NV; v++) {
      if (caps.has(dom[v])) { kind[v] = -1; continue; }
      if (!arm.has(dom[v])) continue;
      if (low.has(dom[v])) { kind[v] = kL; continue; }
      const t = ((P0[v * 3] - a[0]) * d[0] + (P0[v * 3 + 1] - a[1]) * d[1] + (P0[v * 3 + 2] - a[2]) * d[2]) / dd;
      tArm[v] = t; kind[v] = t >= +(opt.tmin ?? 0.5) ? kU : -1;
    }
  }
  const tris = []; for (let t = 0; t < I.length; t += 3) if (kind[I[t]] === 0 && kind[I[t + 1]] === 0 && kind[I[t + 2]] === 0) tris.push(I[t], I[t + 1], I[t + 2]);
  const triRegion = []; for (let t = 0; t < tris.length; t += 3) triRegion.push(region(dom[tris[t]]));
  const armVerts = []; for (let v = 0; v < NV; v++) if (kind[v] > 0) armVerts.push(v);
  // twist about the bone axis, relative to the bind pose: elbow (ForeArm vs Arm) and wrist (Hand vs ForeArm)
  const twists = [];
  for (const s of ['L', 'R']) {
    const fing = jname.map((n, j) => [n, j]).filter(([n]) => new RegExp('^' + s + 'Finger[A-Z]0$').test(n)).map(([, j]) => j);
    const nextHand = fing.length ? fing.map((j) => bindHead(jname[j])).reduce((a, b) => a.map((x, k) => x + b[k] / fing.length), [0, 0, 0]) : null;
    for (const [c, p, nx, tag] of [[s + 'ForeArm', s + 'Arm', bindHead(s + 'Hand'), 'elbow'], [s + 'Hand', s + 'ForeArm', nextHand, 'wrist']]) {
      if (!jOf.has(c) || !jOf.has(p) || !nx) continue;
      const ci = jOf.get(c), pi = jOf.get(p), Ic = IBM[ci], ax = [0, 1, 2].map((r) => Ic[r] * nx[0] + Ic[4 + r] * nx[1] + Ic[8 + r] * nx[2] + Ic[12 + r]);
      const l = Math.hypot(...ax); twists.push({ tag: s + tag, ci, pi, ax: ax.map((x) => x / l), bindInv: invert(mul(IBM[pi], invert(Ic, M4()), M4()), M4()) });
    }
  }
  // animation channels
  const rest = nodes.map((n) => ({ t: n.getTranslation(), r: n.getRotation(), s: n.getScale() }));
  const clips = [];
  for (const a of root.listAnimations()) {
    if (ONLY && !ONLY.includes(a.getName())) continue;
    let dur = 0; const ch = [];
    for (const c of a.listChannels()) {
      const s = c.getSampler(), inp = floats(s.getInput()), out = floats(s.getOutput()), n = c.getTargetPath() === 'rotation' ? 4 : 3;
      dur = Math.max(dur, inp[inp.length - 1]);
      ch.push({ node: idx.get(c.getTargetNode()), path: c.getTargetPath(), inp, out, n, interp: s.getInterpolation() });
    }
    clips.push({ name: a.getName(), dur, ch });
  }
  const P = new Float64Array(NV * 3), Nn = new Float64Array(NV * 3), world = nodes.map(() => M4()), local = M4(), jm = joints.map(() => M4()), tmp = [0, 0, 0, 0], cp = [0, 0, 0];
  const res = {};
  for (const clip of clips) {
    const frames = Math.max(1, Math.round(clip.dur * FPS)), per = [];
    for (let f = 0; f <= frames; f++) {
      const time = Math.min(clip.dur, f / FPS), trs = rest.map((r) => ({ t: r.t, r: r.r, s: r.s }));
      for (const c of clip.ch) {
        const { inp, out, n } = c; let i = 0; while (i < inp.length - 2 && inp[i + 1] <= time) i++;
        const cub = c.interp === 'CUBICSPLINE', st = cub ? 3 * n : n, off = cub ? n : 0;
        const v0 = Array.from(out.subarray(i * st + off, i * st + off + n));
        let v = v0;
        if (inp.length > 1 && time > inp[i] && c.interp !== 'STEP') {
          const u = Math.min(1, (time - inp[i]) / (inp[i + 1] - inp[i])), v1 = Array.from(out.subarray((i + 1) * st + off, (i + 1) * st + off + n));
          v = n === 4 ? slerp(v0, v1, u, [0, 0, 0, 0]) : v0.map((x, k) => x + (v1[k] - x) * u);
        }
        const o = trs[c.node]; trs[c.node] = { ...o, [c.path === 'translation' ? 't' : c.path === 'rotation' ? 'r' : 's']: v };
      }
      for (const i of order) { compose(trs[i].t, trs[i].r, trs[i].s, local); if (parent[i] >= 0) mul(world[parent[i]], local, world[i]); else world[i].set(local); }
      for (let j = 0; j < joints.length; j++) mul(world[joints[j]], IBM[j], jm[j]);
      const tw = {}; for (const t of twists) { const cur = mul(invert(world[joints[t.pi]], M4()), world[joints[t.ci]], M4()), d = m3q(mul(t.bindInv, cur, M4())); let a = 2 * Math.atan2(d[0] * t.ax[0] + d[1] * t.ax[1] + d[2] * t.ax[2], d[3]) * 180 / Math.PI; a = ((a + 540) % 360) - 180; tw[t.tag] = a; }
      for (let v = 0; v < NV; v++) {
        let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0; const px = P0[v * 3], py = P0[v * 3 + 1], pz = P0[v * 3 + 2], qx = N0[v * 3], qy = N0[v * 3 + 1], qz = N0[v * 3 + 2];
        for (let k = 0; k < J[v].length; k++) { const m = jm[J[v][k]], w = W[v][k]; x += w * (m[0] * px + m[4] * py + m[8] * pz + m[12]); y += w * (m[1] * px + m[5] * py + m[9] * pz + m[13]); z += w * (m[2] * px + m[6] * py + m[10] * pz + m[14]); nx += w * (m[0] * qx + m[4] * qy + m[8] * qz); ny += w * (m[1] * qx + m[5] * qy + m[9] * qz); nz += w * (m[2] * qx + m[6] * qy + m[10] * qz); }
        P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; Nn[v * 3] = nx; Nn[v * 3 + 1] = ny; Nn[v * 3 + 2] = nz;
      }
      // grid of body triangles
      const CELL = 0.05, grid = new Map(), key = (a, b, c) => (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
      const fn = new Float64Array(tris.length); // face normals (outward by the vertex normals)
      for (let t = 0; t < tris.length; t += 3) {
        const a = tris[t], b = tris[t + 1], c = tris[t + 2];
        const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const sx = Nn[a * 3] + Nn[b * 3] + Nn[c * 3], sy = Nn[a * 3 + 1] + Nn[b * 3 + 1] + Nn[c * 3 + 1], sz = Nn[a * 3 + 2] + Nn[b * 3 + 2] + Nn[c * 3 + 2];
        if (nx * sx + ny * sy + nz * sz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        fn[t] = nx; fn[t + 1] = ny; fn[t + 2] = nz;
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (const q of [a, b, c]) { x0 = Math.min(x0, P[q * 3]); x1 = Math.max(x1, P[q * 3]); y0 = Math.min(y0, P[q * 3 + 1]); y1 = Math.max(y1, P[q * 3 + 1]); z0 = Math.min(z0, P[q * 3 + 2]); z1 = Math.max(z1, P[q * 3 + 2]); }
        for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) for (let gy = Math.floor(y0 / CELL); gy <= Math.floor(y1 / CELL); gy++) for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          const k = key(gx, gy, gz); let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(t);
        }
      }
      const fr = { f, L: 0, R: 0, UL: 0, UR: 0, n: 0, reg: '', by: {}, tw }; let worst = 0, rejected = 0;
      for (const v of armVerts) {
        const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], gx = Math.floor(px / CELL), gy = Math.floor(py / CELL), gz = Math.floor(pz / CELL);
        let best = Infinity, bt = -1, inside = false; const seen = new Set();
        for (let ring = 0; ring <= 3; ring++) {
          for (let ix = gx - ring; ix <= gx + ring; ix++) for (let iy = gy - ring; iy <= gy + ring; iy++) for (let iz = gz - ring; iz <= gz + ring; iz++) {
            if (Math.max(Math.abs(ix - gx), Math.abs(iy - gy), Math.abs(iz - gz)) !== ring) continue;
            const L = grid.get(key(ix, iy, iz)); if (!L) continue;
            for (const t of L) {
              if (seen.has(t)) continue; seen.add(t);
              closest(px, py, pz, P, tris[t], tris[t + 1], tris[t + 2], cp);
              const dx = px - cp[0], dy = py - cp[1], dz = pz - cp[2], d = Math.hypot(dx, dy, dz);
              const cosv = d > 1e-9 ? (dx * fn[t] + dy * fn[t + 1] + dz * fn[t + 2]) / d : 1, isIn = cosv < -0.5;
              if (d < best - 5e-4) { best = d; bt = t; inside = isIn; } else if (d < best + 5e-4 && !isIn) inside = false; // back-to-back faces: outside wins
            }
          }
          if (best <= ring * CELL) break;
        }
        if (!inside || bt < 0 || best < PEN || best > 3 * CELL) continue;
        // confirm: going deeper (against the closest face's outward normal) must leave the body again within 60 cm,
        // else the vertex sits outside an open shell or a face with flipped normals
        if (!opt['no-ray'] && !exits(px, py, pz, -fn[bt], -fn[bt + 1], -fn[bt + 2], P, tris, fn, 0.6)) { rejected++; continue; }
        const k = kind[v]; fr.n++;
        if (opt.debug && clip.name === opt.debug && f === +(opt.frame ?? 0)) (fr.dbg ??= []).push([+(best * 100).toFixed(1), jname[dom[v]], jname[dom[tris[bt]]], jname[dom[tris[bt + 1]]], triRegion[bt / 3], [px, py, pz].map((x) => +x.toFixed(3)), 'bind', [P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]].map((x) => +x.toFixed(3)), J[v].map((j, k) => jname[j] + ':' + W[v][k].toFixed(2)).join(' '), 't=' + tArm[v].toFixed(2)]);
        if (k === 1) fr.L = Math.max(fr.L, best); else if (k === 2) fr.R = Math.max(fr.R, best); else if (k === 3) fr.UL = Math.max(fr.UL, best); else fr.UR = Math.max(fr.UR, best);
        if (best > worst) { worst = best; fr.reg = triRegion[bt / 3]; }
        const rg = triRegion[bt / 3] + (k <= 2 ? '' : '^'); fr.by[rg] = Math.max(fr.by[rg] ?? 0, best);
      }
      fr.rej = rejected; per.push(fr);
      if (fr.dbg) {
        const wp = (n) => { const m = world[joints[jOf.get(n)]]; return [m[12], m[13], m[14]].map((x) => +x.toFixed(3)); };
        console.log('joints', ['Hips', 'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand'].filter((n) => jOf.has(n)).map((n) => n + ' ' + wp(n)).join(' | '));
        fr.dbg.sort((a, b) => b[0] - a[0]); console.log(clip.name, f, 'height', Math.max(...Array.from({ length: NV }, (_, v) => P[v * 3 + 1])).toFixed(3), JSON.stringify(fr.dbg.slice(0, 25))); }
    }
    const low = per.map((p) => Math.max(p.L, p.R)), up = per.map((p) => Math.max(p.UL, p.UR)), any = per.map((p, i) => Math.max(low[i], up[i]));
    const wf = any.indexOf(Math.max(...any)), regs = {}; for (const p of per) if (p.reg) regs[p.reg] = (regs[p.reg] || 0) + 1;
    res[clip.name] = {
      frames: per.length, lowMax: +(Math.max(...low) * 100).toFixed(1), upMax: +(Math.max(...up) * 100).toFixed(1),
      maxAt: wf, meanMax: +(any.reduce((a, b) => a + b, 0) / per.length * 100).toFixed(2), over1cm: +(any.filter((d) => d > 0.01).length / per.length).toFixed(2),
      verts: Math.max(...per.map((p) => p.n)), rejected: Math.max(...per.map((p) => p.rej)), regions: regs, twist: Object.fromEntries(twists.map((t) => [t.tag, Math.round(Math.max(...per.map((p) => Math.abs(p.tw[t.tag] ?? 0))))])), regMax: Object.fromEntries([...new Set(per.flatMap((p) => Object.keys(p.by)))].map((r) => [r, +(Math.max(...per.map((p) => p.by[r] ?? 0)) * 100).toFixed(1)])), Lmax: +(Math.max(...per.map((p) => p.L)) * 100).toFixed(1), Rmax: +(Math.max(...per.map((p) => p.R)) * 100).toFixed(1),
    };
  }
  return { file: file.split(/[\\/]/).pop(), verts: NV, bodyTris: tris.length / 3, armVerts: armVerts.length, clips: res };
}

const all = [];
for (const f of files) {
  const t0 = Date.now(), r = await check(f); all.push(r);
  const cells = Object.entries(r.clips).map(([k, v]) => `${k} ${v.lowMax}/${v.upMax}${v.over1cm ? ` (${Math.round(v.over1cm * 100)}%)` : ''}`).join(' | ');
  console.log(`${r.file.padEnd(16)} ${cells}  [${((Date.now() - t0) / 1000).toFixed(1)} s]`);
}
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(all, null, 1));
```

## Appendix B: the 17 jobs

`<rips>` is the folder the Masters rips were extracted to (per trainer `<Name>/.../<file>.dae`). These are the files the
shipped GLBs came from: joint counts match, Iris and Serena use the DAE (97/102 joints), not the FBX.

```
"ash=<rips>/AshKetchum/Ash Ketchum/ch0264_00_satoshi.dae" \
"elesa=<rips>/ElesaClassic/Elesa/Elesa.dae" \
"hau=<rips>/Hau/Hau.dae" \
"hexmaniac=<rips>/HelenaHexManiac/Hex Maniac/Hex Maniac.dae" \
"hilbert=<rips>/Hilbert/Hilbert.dae" \
"hilda=<rips>/Hilda/Hilda/Hilda.dae" \
"iris=<rips>/Iris/Iris/ch0092_00_iris.dae" \
"james=<rips>/James/James/James.dae" \
"korrina=<rips>/Korrina/Korrina/Korrina.dae" \
"lyra=<rips>/Lyra/Lyra/Lyra.dae" \
"marshal=<rips>/Marshal/Marshal.dae" \
"morty=<rips>/Morty/Morty/Morty.dae" \
"red=<rips>/Red/Red/Red.dae" \
"rosa=<rips>/Rosa/Mei.dae" \
"serena=<rips>/Serena/Serena/ch0130_00_serena.dae" \
"shauntal=<rips>/Shauntal/Shauntal/Shauntal.dae" \
"skyla=<rips>/Skyla/Skyla/Skyla.dae"
```
