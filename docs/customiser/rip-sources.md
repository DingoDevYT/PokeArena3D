# Trainer customiser: where the parts come from

Research for the "build your own trainer from ripped pieces" customiser, 2026-12-23. It answers four questions: which Pokemon
games ship trainer parts that swap on one shared skeleton, which rips include real animations, what is on The Models
Resource (TMR) today, and what the user would have to extract from their own copies.

Status legend: **[V]** = seen in a search-result listing, a TMR page title or URL, a GitHub README or source file, or
measured locally in this repo's sibling folders. **[U]** = unverified (inferred, or the page couldn't be opened; TMR sits
behind a Cloudflare check, so its pages were read through search-engine listings only). TMR URLs use the current domain
`models.spriters-resource.com/<console>/<game>/asset/<id>/`. Old `www.models-resource.com/.../model/<n>/` links are the
same entries under their pre-2025 numbers.

---

## 0. The short answer

1. **TMR has no Switch-era player-customisation kit.** Its Sword/Shield, Legends: Z-A and Let's Go pages carry only whole
   characters: unique NPCs, trainer classes and the default player models [V, section lists below]. For Scarlet/Violet,
   Legends: Arceus and BDSP, no player-part entries turned up in search either [U]. The only part-by-part kits found on
   TMR are 3DS ones: **X/Y** (Calem's 25 and Serena's 41 clothes and accessories) and **Sun/Moon** (seven *male-only*
   part sets plus "Elio (Default Clothing)", the only TMR entry in this survey that ships with real animations, as SMD
   files) [V].
2. **The base to build toward is Sword/Shield's player kit.** It's a skeleton-only body (`p1_base`, `p2_base`) with every
   hairstyle and clothing item as its own skinned file [V], made by the same Game Freak pipeline as the LGPE trainers and
   arenas we already use. It has hundreds of items and mature tools for both models and animations (`.gfbanm`) [V]. The
   catch is that it has to come from the user's own copy (section 4.2).
3. **Start this week with what's already on disk.** The LGPE trainer dump in `../PokeSolo/assets/` has 99 trainers. Their
   meshes are already split by slot (hair, cap or hat, tops, bottoms, skirt, shoes, bag, face, skin) and use Game Freak
   bone names. All 26 converted GLBs (90–149 joints) carry the same 30 core joints, *including* the forearm and
   upper-arm twist bones (`L/RArmEX`, `L/RForeArmEX`) that the Masters rigs lack, plus `loc_ob_ball` and `CamTgtHead`
   [V, measured]. Rest poses still differ per body (hero 137 units tall, Red 147), so parts need the rest check in section 5.
   `tr0001_00_hero` and
   `tr0002_00_heroine` are LGPE's own customisable player rigs [V]. Their real clips (98 for the hero) come out of an LGPE
   RomFS through PokeModelExporter's `lgpe-person --all-clips` [V README].
4. **Fix the arm clipping on the 17 preset trainers with their own motions, not more retargeting.** The clipping most
   likely comes from Quaternius clips authored for a different body being retargeted onto Masters rigs that have no
   twist bones (`tools/build-trainers.py` `CLIPS`/`MAP`) [U, diagnosis]. PokeModelExporter build 94 exports Masters EX trainers *with their game
   motions* as glTF animations (442 trainer folders checked by its author) [V]. That needs the Masters EX app data, not TMR.
5. **Run a one-hour test on Pokemon Champions** (2026, Unity, mobile) [V]. It's a battle game whose wardrobe ships with
   exactly our trainer vocabulary: 16 pre-battle poses, 13 Poke Ball throwing styles and 8 victory poses [V]. If its Android
   bundles open in AssetRipper or aelurum's AssetStudio, it jumps to rank 1 for animations. Nobody has published rips yet [V].
6. **Rigid accessories can come from any game. Skinned clothing must come from the base game's kit.** Hats, glasses and
   bags can be parented to one bone (Head, Spine3, Waist) with an offset, so they never clip through animation. Tops,
   bottoms and hair carry skin weights, and mixing them across skeletons brings back exactly the clipping the user hates.

---

## 1. What a usable source must give us

| Need | Why | Today (`public/trainers/*.glb`) | Target |
|---|---|---|---|
| One skeleton per body; parts weighted to the *same joint names and rest pose* | Parts bind to one `Skeleton` at runtime with no retarget | 17 unrelated Masters rigs, 93–102 joints, bone axes differ per rip [V] | 1 base per body type (m/f) + N part files |
| Parts split by slot | Frankenstein swapping | One joined mesh per trainer (`build-trainers.py` joins) [V] | hair, face/eyes, hat, top, jacket, bottom, legs, shoes, bag, glasses, gloves |
| Real clips on that skeleton | User rejects retargeted/procedural motion; arm clipping | 8 Quaternius UAL clips retargeted (idle 2.5 s … flinch 0.33 s) [V] | idle/ready, ball throw, command, flinch, win, lose, Mega; plus face/blink |
| Twist or helper bones in the arms | Elbows and shoulders don't collapse or clip | Masters rigs: none (only `LSleeve`/`LBand` on some) [V] | LGPE has `LArmEX`/`LForeArmEX`/`RArmEX`/`RForeArmEX` [V] |
| Style beside LGPE arenas + HOME Pokemon | Toon pass in `src/engine/toon.ts` hides some mismatch, not 3DS texel density | Masters (mobile, ~6k tris) | Game Freak Switch-era proportions |
| Poly budget | 2 trainers in battle + turntable | 5,798–6,098 tris (Masters) [V] | ≤ 15k tris assembled. LGPE hero 6,999, heroine 8,064, trainers 7.0–8.5k [V] |
| Size budget | Pages cap 1 GB, deploy ~720 MB | ~11 MB for 17 trainers [V] | ≤ 40 MB for the whole wardrobe (per-part GLBs, meshopt, 256–512 px WebP) |

---

## 2. Game-by-game findings

| Game (engine) | In-game customisation | Shared rig? | Real animations, and how | On TMR now | Style/poly fit | Verdict |
|---|---|---|---|---|---|---|
| **X / Y** (3DS) | hair, eye colour, hat, top, bottom, socks, shoes, bag, accessory [V] | Yes, player parts per gender [U] | Own 3DS dump via SPICA / Ohana3DS (DAE/SMD) [V tools]. None seen in TMR file lists [U] | `Playable Characters`: Calem (NPC), Serena (NPC). `[25] Calem's Clothes & Accessories`, `[41] Serena's Clothes & Accessories` [V] | Chibi 3DS, low-res. Poor | Skip (3DS prototype only) |
| **Omega Ruby / Alpha Sapphire** (3DS) | none (contest costume only) [V] | n/a | n/a | `Playable Characters (Overworld)`: Brendan (Contest), May (Contest) [V] | Chibi | Skip |
| **Sun / Moon** (3DS) | skin, hair, eyes, lips (f), hat, glasses, top, bottom, socks, shoes, bag, hair pins (f) [V] | Yes. Base + parts, hair has with-hat variants [V] | **Included on TMR**: Elio (Default Clothing) has SMD battle animations, cutscene animations and a Z-Move dance [V] | `[1] Playable Characters`: Elio (Default Clothing). `[7] Trainer Customization`: Bags/Glasses/Hair/Hats/Pants/Shirts/Shoes **(Male)** only [V] | Realistic-ish 3DS, ~2–4k tris [U], tiny textures. Fair-poor | TMR-only fallback, pipeline test |
| **Ultra Sun / Ultra Moon** (3DS) | superset of SM [V] | as SM [U] | Own dump; PokeModelExporter `usum-person` [V cmd, clip support undocumented] | 77 assets: Trainer Classes, Unique NPCs. No player or customisation found [V/U] | as SM | Skip |
| **Let's Go P/E** (Switch, GF) | outfits = texture sets on fixed meshes; 19 sets per slot + default, 4 skin, 4 eye, 4 hair colours (hero) [V local] | Yes by name: all 26 converted trainers share the 30 core joints (`Origin Waist Spine1-3 Neck Head L/RShoulder Arm ForeArm Hand`, `L/RArmEX`, `L/RForeArmEX`, `Hips Thigh Leg Foot Toe`, `loc_ob_ball`, `CamTgtHead`) [V local]; rest poses differ per body | Own RomFS → PokeModelExporter `lgpe-person <bin> tr0001_00_hero --all-clips` = **98 clips**, Brock 23, `lgpe-people` 106 people with battle motions + face JSON; no Oodle [V] | `[4] Playable Characters`: Chase, Elaine, Partner Pikachu/Eevee (121 assets total) [V]. We already have them locally | **Exact match** (our arenas are LGPE). 7.0–8.5k tris [V] | **Phase 0, start now** (on disk) |
| **Sword / Shield** (Switch, GF) | 2 bases. Male 11 hairstyles, 13 hair colours, ~93 hats in 11 shapes, ~96 glasses in 10 shapes, plus tops/jackets/bottoms/legwear/shoes/gloves/bags; female 15 hairstyles + 4 bangs; 19 eye colours, 3 brows; gym uniforms [V Serebii, partial] | **Yes**: `p1_base`/`p2_base` hold the skeleton only; each item is its own `.gfpak` [V]. All 151 trainers/NPCs share one ~170-bone rig [V source comment] | Own RomFS: `.gfbanm` via Shararamosh gfbanm_importer (Blender 3.1+) or ChicoEevee importer (4.x/5.x); trainers' battle/field clips via PokeModelExporter `swsh-person` (needs Oodle). Player parts not covered by that command [V] | **No player or parts.** RTB asked in the page comments why players weren't up [V]. Has `[22] Unique NPCs`, `Trainer Classes` (incl. gym trainers = gym uniforms) [V] | Same pipeline as LGPE: **excellent**. Tris [U] | **Rank 1 base** |
| **Brilliant Diamond / Shining Pearl** (Switch, Unity/ILCA) | whole outfits only (Style Shop) [V] | n/a (sets) | AssetStudio-class tools [U] | Dawn, Dawn (Platinum Style) [V] | Chibi field / realistic battle | Skip |
| **Legends: Arceus** (Switch, GF Trinity) | hair, eyes, brows, makeup + Clothier headwear/tops/bottoms/shoes/glasses [U] | Yes: `bin/archive/chara/data/pc/p1/model/tops` etc. [V] | gfbanm_importer lists Legends Arceus [V]. A 2022 forum post said its animations weren't ripped yet [V] | 29 assets (Ingo, Irida, Mai…). No player kit [V/U] | Hisui period clothes. Style off | Skip |
| **Scarlet / Violet** (Switch, GF Trinity) | uniforms (version/season sets) + bags, hats, eyewear, gloves, socks, shoes; hair/eyes/makeup [U] | Yes: `chara/model_pc_base/model/p0_base` + parts (`p0_hrs0001_defaultm`, `p1_drs0000_uniform`, `p2_drs0000_uniform`). Parts lose weights unless the base skeleton is imported first [V forum] | Own RomFS (`arc/data.trpfs`) + Oodle; motion folders mirror model folders (`model_uq` ↔ `motion_uq`) [V forum]. PokeModelExporter `person`/`chara` [V cmd] | Nemona, Penny, Arven, Iono… No player kit found [V/U] | SV look; silhouettes locked to uniforms | Nice-to-have only |
| **Legends: Z-A** (Switch/Switch 2, GF Trinity) | big brand-based wardrobe (counts [U]), **no gender locks**, 4 salons with highlights/gradient dyes [V] | NPCs use a character-creator kit: `ik_chara/model_cc_base/<body>/<body>_base.trmdl` (74 skinning bones) + `ik_chara/model_cc_vr/{drs,face,hrs}/<part>/<part>.trmdl`, recipes `ik_chara/sav_cc_vr/<class>_faNN/*.ccdata` [V source comments]. Player kit paths [U] | `.tracn` motions in `motion_cc_base/`, `motion_cc_vr/{drs,face,hrs}/`; body sets (e.g. `cc0008_tal_f`) with **battle clips** [V]. PokeModelExporter `za-person` [V cmd]. ChicoEevee importer: Z-A "not working for now" [V] | `[8] Unique Trainers` only (AZ, Emma, Jett, Lida, Lysandre, Mable, Naveen, Vinnie), Objects, Map Objects, Pokemon [V] | Matches our Z-A UI; SV-family 3D look | **Rank 2** (v2 wardrobe) |
| **Pokemon Champions** (Switch + Android/iOS, **Unity**, The Pokemon Works = TPC + ILCA) | ~78 tops, ~97 outerwear, ~97 bottoms, ~20 legwear, ~16 socks, ~16 gloves, shoes, bags, hats, glasses, headbands; 30 hairstyles; eye shape/colour, freckles, beauty spots, lips; **16 pre-battle poses, 13 throwing styles, 8 victory poses**; 4 presets per gender [V Serebii]. Outfits "slight variations on the same sportswear" (Kotaku) [V] | Expected (Unity skinned parts on one avatar rig) [U] | Unity: Animator → FBX with bound AnimationClips in AssetStudio forks; AssetRipper. Unity version listed as "?" on the VG Resource Unity wiki; encryption unknown [V/U] | **None** (Spriters Resource has 1 sprite sheet) [V] | Likely HOME/SV-styled (HOME-compatible game) [U]. Some players criticise its models [V] | **Rank 3, test first** |
| **Pokemon GO** (mobile, Unity, Niantic) | huge wardrobe; since Apr 2024 unisex + body sliders (weight, muscle, shoulder/chest/hip) [V] | Yes, with blendshape bodies [U] | Unity (AssetStudio/AssetRipper) [U]. Throw and pose animations exist in game [U] | `Non-Playable Characters` only: Blanche, Candela, Spark, Professor Willow (2018–22 and 2022–) [V]. No avatar | Niantic style; slider bodies complicate fitting | Skip (throw-reference at most) |
| **Pokemon UNITE** (mobile/Switch, Unity, TiMi) | trainer fashion [V] | [U] | Unity [U] | `Playable Pokemon` holowear only (~238 entries) [V]. No trainers | Chibi | Skip |
| **Pokemon Masters EX** (mobile, Unity, DeNA) | main character only: gender, skin, eye, hair colour (12), 8 hairstyles, hat, clothing colour [V] | No, one rig per character | **Yes, from app data**: PokeModelExporter `masters-person <folder> <actor> --clips … --set` exports game motions (build 94, 442 folders) [V]. LMD loaders: Romulion/LMD_Animation_Loader, Turk645/PokemonMasters [V] | `Trainers` (Hau, Hilbert, Rosa, Marshal, Ash, Serena, Iris, Skyla, Shauntal, Red, Hilda, Lyra, …) as DAE + PNG, no motions [V] | What we ship now | **Keep as presets; swap to native motions** |
| **Pokemon Sleep** (mobile) | no customisable 3D player [U] | n/a | n/a | No TMR page found [V] | n/a | Skip |
| **New Pokemon Snap** (Switch) | preset player looks only [U] | n/a | n/a | No TMR page found; MMD pack on DeviantArt incl. player presets [V] | n/a | Skip |
| Battle Revolution (Wii), Pokken (Wii U/Switch) | PBR: 3 body models per gender, gear for head/hair/face/glasses/top/hands/bottom/shoes/badge/bag [V]; Pokken: avatar seen in menus/lobby only [U] | PBR yes [U] | own dump [U] | PBR: Dawn, Kruger; Pokken: Pokemon only [V] | 2006-era / menu-only | Skip |

---

## 3. Ranking: best game to base the customiser on

1. **Sword / Shield.** *Parts:* hundreds of items in two designed-to-mix kits (shape counts above). *Skeleton:* skeleton-only
   `p1_base`/`p2_base` [V]. The 151 trainers share one ~170-bone rig with battle clips (`ballthrow01`, `order01`,
   `battlewait01_loop`, `lose01_start`, eye/face clips) [V]. Whether `p1_base` is that same rig is [U]. If it is, every
   trainer clip plays on the player kit natively. *Animations:* proven readers
   (`.gfbanm`) [V]. *Style:* same GF Switch pipeline as LGPE (our arenas) and the HOME models' source. *Polys:* expected
   near LGPE's 7–9k per assembled body [U]. *Blocker:* not on TMR, so it needs the user's own RomFS. The player-motion
   folder location is [U] (look for `pc/p1/anm`, which would mirror `tr/anm` [V]).
2. **Legends: Z-A.** A big unisex wardrobe, and it matches the Z-A UI we already built. The NPC creator kit (base +
   dress + face + hair, with battle-clip body sets) is literally a frankenstein system [V]. *Blockers:* own Switch dump +
   Oodle; the youngest tools (ChicoEevee: Z-A not working; `za-person` undocumented) [V]; SV-family 3D look, not LGPE.
3. **Pokemon Champions.** The best *animation* fit: a battle game whose cosmetics include throw styles, pre-battle and
   victory poses [V]. Unity means clips survive export [V for the tools]. Mobile means no console hacking. *Blockers:* zero
   public rips, unknown Unity version or bundle encryption, "same sportswear" variety [V/U]. Promote it to rank 1 if the
   test in 4.2 passes.
4. **Let's Go P/E (start here).** On disk today: 26 converted GLBs (+ 99 raw `.gfbmdl` folders) already split by slot,
   30 shared core joints including arm twist bones, 7–8.5k tris, exact arena style [V]. Hero/heroine are customisation rigs: blank `Leye`/`Reye` materials, 19 outfit texture
   sets per clothing slot, 4 skin/eye/hair variants [V]. *Limits:* player clothes are texture swaps, not new shapes. NPC
   parts were cut for their own bodies (skin hidden under each outfit), so mix tops and bottoms as *outfits* and swap
   hair, hats, bags and shoes freely. Real clips need an LGPE RomFS (`lgpe-person --all-clips`) [V].
5. **Sun / Moon.** The only kit with animations that's downloadable from TMR today (Elio (Default Clothing) + SMD clips)
   [V]. Male only, 3DS texel density, so use it as a pipeline test and don't ship it.
6. **X / Y.** TMR has 66 clothes/accessory entries + both NPC bodies [V], but chibi, 3DS, and no animations seen [U].
7. **Masters EX.** Not a parts kit. Keep the 17 (or more) as ready-made presets and rebuild them with their own motions.
8. Scarlet/Violet → 9. Legends: Arceus → 10. BDSP → 11. GO → 12. UNITE → 13. Sleep / New Snap / PBR / Pokken / ORAS (skip).

---

## 4. Shopping list

### 4.1 From The Models Resource

Path format: **Console > Game > Section > Entry**, as titled on TMR. A download saves as
`<Console> - <Game> - <Section> - <Entry>.zip` (the user's existing downloads follow that pattern).

**A. Pipeline-test kit that carries real animations.** *Nice*, or *must* if no Switch or Android extraction is possible.
Use it to prove part binding + native clips end to end. Don't ship it (style).

| Priority | Path | URL | Gives us | Status |
|---|---|---|---|---|
| must-if-no-dump | 3DS > Pokemon Sun / Moon > Playable Characters > **Elio (Default Clothing)** | models.spriters-resource.com/3ds/pokemonsunmoon/asset/304955/ | Base body + SMD battle clips, cutscene clips, Z-Move dance | [V] |
| must-if-no-dump | 3DS > Pokemon Sun / Moon > Trainer Customization > **Hair (Male)** | …/3ds/pokemonsunmoon/asset/304950/ | 69 items, each style with and without a hat variant (763.90 KB) | [V] |
| must-if-no-dump | … > Trainer Customization > **Hats (Male)** | …/3ds/pokemonsunmoon/asset/304951/ | 34 items (caps, fedoras…) | [V] |
| must-if-no-dump | … > Trainer Customization > **Bags (Male)** | …/3ds/pokemonsunmoon/asset/304947/ | 25 items (backpacks), DAE/PNG/SMD, Hallow 2017 | [V] |
| must-if-no-dump | … > Trainer Customization > **Shirts (Male)**, **Pants (Male)**, **Shoes (Male)**, **Glasses (Male)** | not indexed (IDs likely near 304947–304955) | the remaining slots | titles [V], URLs [U] |

Check: open each zip listing for `*.smd` animation files (Elio should have them) and confirm every part's `.smd`/`.dae`
skeleton names exist in Elio's.

**B. Sword/Shield donors in our art style.** *Nice*, and only useful if the SwSh base (4.2) is extracted, or as hair, hat
and bag donors onto the LGPE base after the joint check in section 5 passes. No animations in these zips [U].

| Priority | Path | URL | Gives us | Status |
|---|---|---|---|---|
| nice | Nintendo Switch > Pokemon Sword / Shield > Unique NPCs > **Leon / Nessa / Allister / Kabu / Chairman Rose** | …/nintendo_switch/pokemonswordshield/asset/315416/, /315420/, /315410/, /315415/, /315426/ | signature hair, jackets, capes as donor parts | [V] |
| nice | … > Unique NPCs > **Hop, Marnie, Bede, Raihan, Piers, Bea, Avery, Gordie, Melony, Milo, Opal, Klara, Sonia, Oleana** (22 in the section) | not indexed | more hair/outer-wear donors | titles [V], URLs [U] |
| nice | … > Trainer Classes > **Grass Gym Trainer (Male)**, **Dragon Gym Trainer (Male)**, **Fairy Gym Trainer (Female)** (+ the other types) | …/asset/318494/, …/asset/318492/, old www.models-resource.com/nintendo_switch/pokemonswordshield/model/38483/ | **Gym uniforms**, which the SwSh player can wear in-game | [V] |
| nice | … > Trainer Classes > **Backpacker**, **Model**, **Musician**, **Swimmer (Male)**, **Worker (Male)**, **Man (Tall)**, Fisher, Cook | …/asset/320325/, /318500/, /318499/, /315479/, /318495/, /318501/ | casual-wear donors (Backpacker zip 1.48 MB, 26 files) | [V] |

**C. X/Y kit.** *Skip unless a 3DS-style mode is wanted.*

| Priority | Path | URL | Gives us | Status |
|---|---|---|---|---|
| skip | 3DS > Pokemon X / Y > Playable Characters > **Calem (NPC)**, **Serena (NPC)** | …/3ds/pokemonxy/asset/292173/, …/asset/292174/ | bodies (RTB 2015; SMD/FBX/DAE; Serena's textures include hat, bag, bangle, top, bottom, shoe, sock) | [V] |
| skip | … > Calem's Clothes & Accessories (25): Bamboo Sprig Hat, Messenger Bag, Cargo Pants, Down Jackets, Fedoras, Skinny Jeans, Sunglasses, Short Hair… | …/asset/341315/, /342744/, /342746/, /342748/ | male parts | [V] |
| skip | … > Serena's Clothes & Accessories (41): Trench Dress, Mini Skirt, Fedora, Cap, Bow / Saddle Shoes, Frilly Dress, Ribbon Smock, Cycling Cap, Felt Hat, Hair Bob A/B, Hair Long A/B, Halter Top, High Tops… | …/asset/300853/, /300855/, /300856/, /300857/, /300868/, /300882/, /300888/ | female parts (Trikeboy 2016) | [V] |

**D. Not needed from TMR.** LGPE Chase (`…/pokemonletsgopikachueevee/asset/310141/`) and Elaine (`…/asset/310142/`) are
already on disk with all outfit textures [V]. More Masters trainers (`mobile/pokemonmasters`) only add presets, with no
motions. Z-A, SV, LA, BDSP, GO and UNITE entries are whole characters or Pokemon.

### 4.2 From the user's own copies (the real kit + real clips)

| Priority | Source | Extract (paths [V] unless marked) | Tool | Gives us |
|---|---|---|---|---|
| **must** | LGPE RomFS (own cartridge dump) | the `bin/` folder (people + motions) | PokeModelExporter `lgpe-person <bin-folder> tr0001_00_hero --all-clips --out …`, same for `tr0002_00_heroine`; `lgpe-people` for all 106. No Oodle needed | 98 native clips on the hero rig + `<id>_face.json` (eye/mouth atlas cells, blinks). The default `<id>_set.glb` = skeleton + renamed battle clips |
| **must** | Sword/Shield RomFS | `romfs/bin/archive/chara/data/pc/p1/mdl/` (male), `…/pc/p2/mdl/` (female): `p1_base`, `p1_face01`, `p1_hrs*`, `p1_bag*`, `p2_inn*`, … `.gfpak`; any `…/pc/p*/anm/` [U]; `…/chara/data/tr/anm/*_battle01.gfpak` + `*_field01.gfpak` | Switch Toolbox (gfpak/gfbmdl → FBX/DAE), ChicoEevee importer or Shararamosh gfbanm_importer (Blender, import the base armature *first*), PokeModelExporter `swsh-person` for trainers (needs `oo2core_9_win64.dll`, not redistributable) | the rank-1 kit + native battle clips |
| **must** (fix presets) | Masters EX app data (Android) | extracted `Trainers/` folders: `ActorConfig.json`, LMD0 model + motion files, `.material`, KTX 1.1 textures | PokeModelExporter `masters-person <folder> <actor> --clips idle,… --set`; `masters-actors` lists actors | the 17 presets rebuilt on their own motions (no retarget, so no arm clipping) |
| **test** (1 h) | Pokemon Champions (Android) | app bundles after the wardrobe has downloaded | AssetRipper, or aelurum's AssetStudio fork (Unity 1.2–7000.0; Animator → FBX with bound clip). For IL2CPP, Il2CppDumper dummy DLLs; UnityCN encryption is detect-only in moonheart's fork | pass = trainer SkinnedMeshRenderers per slot + AnimationClips named for throws/poses. Report pass/fail |
| nice (v2) | Legends: Z-A RomFS (+ update) | `ik_chara/model_cc_base/*`, `ik_chara/model_cc_vr/{drs,face,hrs}/*`, `ik_chara/sav_cc_vr/*`, `motion_cc_base/`, `motion_cc_vr/*`; player-kit folders [U] | PokeModelExporter `za-person` (Oodle) | unisex wardrobe + NPC battle clips [V]; a Mega Evolution trainer clip [U] |
| nice | Scarlet/Violet RomFS (+ update) | `arc/data.trpfd` + `data.trpfs` → `chara/model_pc_base/model/p0_base`, `p*_hrs*`, `p*_drs*`; `motion_*` folders | PokeModelExporter `person`/`chara`; ChicoEevee importer | uniforms, bags, hats |

Own copies only. PokeModelExporter's README says "Only convert files from copies you own, and don't share the output".
Shipping on a public Pages site is the same gray area as the TMR rips the repo already ships. The tool is young (2 stars,
147 commits) [V], so verify every export (section 5).

### 4.3 Tool facts (Switch / 3DS / Unity)

- **Shararamosh/gfbanm_importer**: reads `.gfbanm` from Let's Go, Sword/Shield, Legends Arceus, Scarlet/Violet. Blender 3.1+.
  The target armature must exist first; scale needs the bones' *Inherit Scale* set before import; material flags and
  event data aren't implemented [V].
- **ChicoEevee/Pokemon-Switch-Model-Importer-Blender**: Blender 4.x/5.x, Switch models + bundled gfbanm import/export;
  Z-A "not working for now"; links raw SV and Z-A NPC files [V].
- **RandomTBush/RTB-3DSMax-Scripts** `PokemonSwitch_GFBMDL-TRMDL.ms`: 3ds Max importer for LGPE/SwSh/LA/SV models.
  RTB's MEGA repository has model files only, no animations [V].
- **KillzXGaming/Switch-Toolbox**: opens `.gfpak`/`.gfbmdl` (LGPE/SwSh), exports FBX/DAE [V].
- **GoldenCarrotMLP/PokeModelExporter**: .NET CLI → GLB with skin, locators and *all clips*, plus a JSON sidecar.
  Covers SV, Z-A, SwSh, LGPE, USUM and Masters EX (people) [V].
- **3DS**: SPICA (DAE/SMD/BCH) and Ohana3DS Rebirth (DAE/SMD/OBJ) [V]. Blender 4.2 has no SMD importer; read SMD with a
  small node script (plain text: `nodes`, `skeleton` time blocks of per-bone pos + XYZ Euler radians, `triangles`).
- **Unity**: AssetStudio exports an Animator to FBX with its bound AnimationClips. The moonheart fork is frozen at
  Unity 3.4–2022.1; aelurum's fork lists 1.2–7000.0; AssetRipper is maintained [V].
- **Blender**: Collada import is gone in Blender 5.0 (a TMR comment says ">4.2") [V comment]. Keep the repo's
  **Blender 4.2** for TMR `.dae`, launched as `--background --factory-startup --disable-autoexec` on untrusted rips.

---

## 5. How it lands in the repo (file by file)

| What | Where | Change | Why | Verify |
|---|---|---|---|---|
| Part builder | `tools/build-avatar.py` (new; copy `import_any()` and the shared-UV-name fix from `tools/build-trainers.py`) | Per kit: export `public/avatar/<kit>/base.glb` (skeleton + body/skin + native clips) and `public/avatar/<kit>/<slot>/<id>.glb` (one skinned part, joints named as the base, **no** clips, **no** join). Don't merge materials. | Parts swap at runtime; `build-trainers.py` joins everything into one mesh | `node tools/glbtris.mjs public/avatar/<kit>/**/*.glb`; part ≤ 3k tris, assembled ≤ 15k |
| Joint and rest check | `tools/avatar-check.mjs` (new; @gltf-transform like `tools/glbbox.mjs`) | For every part: skin joint names ⊆ base joints; each inverse-bind matrix × base rest world ≈ identity (≤ 1 mm, ≤ 0.5°); report slot, tris, texture px | The exact check PokeModelExporter's `ZaPresets.cs` runs before assembling NPCs [V]. It catches cross-kit parts that will clip | run on LGPE first: hero ∪ donors; list failures |
| LGPE Phase 0 inputs | `../PokeSolo/assets/converted/tr*.glb`, `../PokeSolo/assets/LGPE-Trainers/chara/data/tr/<id>/` | Base = `tr0001_00_hero` / `tr0002_00_heroine`. Slots map to mesh names `*_hairSkin`, `*_capSkin`/`*_hatSkin`, `*_topsSkin`, `*_bottomsSkin`/`*_skirtSkin`, `*_shoesSkin`, `*_bagSkin`; colour sets `*_col_00…18` per slot, eyes `eye_col_00_0x` + `eye_lyc_00_0x`, skin `skin_col_00_0x`, hair `hair_col_00_0x`. GLBs are Z-up, T-pose, game units (hero 137 tall, Red 147) | Zero downloads, exact style | turntable each part on hero for all clips (below) |
| Runtime assembly | `src/battle/trainer.ts` | Add `AvatarSpec {kit, body, parts: Record<slot,id>, colours}`. New `TrainerModel` path: load `base.glb` once (cache like `loadTrainer`), `SkeletonUtils.clone`, then for each part bind its `SkinnedMesh` to the clone's bones by name (`new Skeleton(bones, part.skeleton.boneInverses)`, valid only when avatar-check passed). Keep `TRAINER_LIST` for presets. `trainerFor()` returns the spec from STORE `avatar3d` before `trainer3d` | One skeleton = one mixer, native clips, no retarget | one spec plays all clips; no console warnings about missing bones |
| Face and eyes | `src/battle/trainer.ts` (`TrainerModel.update`) | Play LGPE/SwSh face channels: eye/mouth cells chosen by material UV offset; blinks from `<id>_face.json` [V README] | LGPE player rigs render with blank eyes today (excluded from avatars for that reason) | hero blinks; eye-colour swap changes the `Leye`/`Reye` texture only |
| Hand-held ball | `src/battle/trainer.ts` `TrainerView` (`'throw'` at the send-out) | Spawn or attach the ball VFX at the rig's `loc_ob_ball` locator (on the LGPE rig [V]) | throws line up with the hand | ball leaves the hand on the release frame |
| Turntable | `src/battle/stage.ts` `trainer()` (lines 123–147) | Accept an id or an `AvatarSpec`, key the cache on `JSON.stringify(spec)`. Frame from the rig's `CamTgtHead`/`CamTgtBody` nodes [V] instead of a box | live preview while editing slots | 1536×864 screenshots: head never cropped, same framing for all bodies |
| Bridge | `src/r3d.ts` (lines 32–34) | Expose `avatarParts` (catalogue) and `avatar(spec, x, y, w, h, clip)` | `za-theme.js` reaches 3D only through `R3D` | `R3D.avatarParts.length` > 0 in the console |
| Catalogue | `src/data/avatar-parts.json` (new) | `{kit, slot, id, name, body, file, tris, hides:[…], hatHair:'<id>', tint}` with `body` = `'m'`, `'f'` or `'u'`. `hatHair` because SM ships hat/no-hat hair variants [V] (SwSh likely [U]) | UI + validation + online whitelist | every `file` exists, every `id` unique |
| Customiser UI | `public/ui/za-theme.js` `TrainerScene` (lines 1448–1500) | Keep the turntable rect + `TRAINER_POSES`. Add slot tabs (BODY, HAIR, EYES, HAT, TOP, JACKET, BOTTOM, LEGS, SHOES, BAG, GLASSES, GLOVES, COLOUR) in the Z-A style (`zaBtn`, `zaGlass`). Save to STORE `avatar3d`; presets stay one tab | the user asked for customisation, not picking | pad + mouse paths; `hint()` text per input |
| Online | `public/ui/online.js` is **generated**: `cleanPeer()` (line 47) and `me()` (lines 49–53) keep only name/sprite/avatar/team; the hello goes out at line 169 and the host rebuilds the peer at line 87 | Add `look` (validated against `avatar-parts.json` ids only) in `tools/import-ui.mjs`'s patches or the 2D source, not by hand | the remote trainer must look like the remote player's | a guest's look appears on the host |
| Presets on native clips | `tools/build-trainers.py` `CLIPS`/`MAP` (lines 26–60) | Add a `--native` mode: take Masters GLBs from `masters-person --set` and only rename clips to ours (`idle`, `throw`, `command`, `flinch`, `cheer`, `yes`, `sad`) | removes the retarget that clips the arms | scrub each clip: forearm verts never inside the torso |

Clipping QA for every kit: render each clip at 0/25/50/75 % × front/side/back on the turntable (testing memory:
1536×864 emulation, frame stepping) and compare against the same clip on the donor's own body.

---

## 6. Questions for the user before ripping

1. Can you dump your **own** Let's Go, Sword/Shield or Z-A cartridges (RomFS)? That decides rank 1 vs the TMR-only route.
2. Do you have an Android device with **Pokemon Masters EX** and/or **Pokemon Champions** installed? Masters fixes the
   presets; Champions is the animation jackpot if its bundles open.
3. Two bodies (male/female kits, as SwSh) or unisex parts (as Z-A/GO)? It changes the catalogue's `body` field and UI.
4. OK to mix games only for rigid props (hats, glasses, bags) while skinned clothes stay within one kit?

## 7. Sources consulted

- TMR listings (via search): `models.spriters-resource.com/3ds/pokemonsunmoon/` (+ assets 304947, 304950, 304951, 304955),
  `/3ds/pokemonxy/` (292173, 292174, 300853–300888, 341315, 342744–342748), `/3ds/pokemonomegarubyalphasapphire/asset/296300/`,
  `/3ds/pokemonultrasunultramoon/`, `/nintendo_switch/pokemonletsgopikachueevee/` (310141, 310142),
  `/nintendo_switch/pokemonswordshield/` (315410–320325), `/nintendo_switch/pokemonscarletviolet/` (464536, 359603),
  `/nintendo_switch/pokemonlegendsarceus/`, `/nintendo_switch/pokemonlegendsza/` (490279–490652),
  `/nintendo_switch/pokemonbrilliantdiamondshiningpearl/` (332521, 332522), `/mobile/pokemonmasters/`, `/mobile/pokemongo/`,
  `/mobile/pokemonunite/`, `/wii/pokemonbattlerevolution/`.
- GitHub: Shararamosh/gfbanm_importer; ChicoEevee/Pokemon-Switch-Model-Importer-Blender; GoldenCarrotMLP/PokeModelExporter
  (README, `Runtime/Sword/SwshPeople.cs`, `Runtime/Scarlet/ZaPresets.cs`, release build-94); RandomTBush/RTB-3DSMax-Scripts;
  KillzXGaming/Switch-Toolbox wiki; moonheart/AssetStudio; aelurum/AssetStudio; Romulion/LMD_Animation_Loader;
  Turk645/PokemonMasters.
- Forums/wikis (snippets): GBAtemp "Sword and Shield Trainer Models and Textures", "Pokemon Sword and Shield Trainer
  Models?"; VG Resource "Pokemon Model Ripping Project"; VG Resource Unity wiki; DeviantArt journal "Pokemon (Ultra)
  Sun/Moon, Sw/Sh, Sc/Vi 3D models".
- Game facts: serebii.net (swordshield/customisation, pokemonchampions/customisation), Wikipedia "Pokemon Champions",
  Bulbapedia (Trainer customization, Trainer Settings) via search, Kotaku and Insider Gaming via search.
- Local measurements: `../PokeSolo/assets/converted/tr*.glb` and `../PokeSolo/assets/LGPE-Trainers/chara/data/tr/`
  (mesh splits, joints, texture sets), `public/trainers/*.glb` (joints, clips, tris).
