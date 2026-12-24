# Adventure mode, section 04: Story and characters

Section 04 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the plot, the cast, the beats mapped to 03's map ids, the vertical-slice script and the story data.
- Two-digit numbers ("01", "14", "28") cite those sections of `docs/adventure/`.
- Short ids (T01, R02, D03) stand for 03's `MapDef` ids (`T01_BRAMBLEFORD`, `R02`, `D03_GALE_SPIRE`).
- **new** marks names that do not exist yet.
- Quoted dialogue is draft copy inside the §7 budget.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| S1 | Antagonist | **The Stakehold**: wins *ring claims* (duels under the old charter) over shared works | The stakes stay local (01 §8), and every confrontation is a sim fight (P1) |
| S2 | Mentor | **Warden Tamsin Orrell**, not a professor | The Wardens already own the gates (03 G4) |
| S3 | Player | Silent; answers through `ask`. Addressed as `{name}`, "you" or "walker", never by pronoun | Any name, any look |
| S4 | Rivals | **Juno Kettering**: 5 fights (03 §3.5). **Wynn Ashby**: a friend who joins the Stakehold | Two temptations of the claim law: privilege and being left behind |
| S5 | Pacing | Beats key off badge count plus the previous beat's flag, never off a named gym | Gyms in any order (03 G2) |
| S6 | Starter | Chosen at the Kingpost gatehouse (R01), in the world | The partner arrives in the story. Changes 02 §4's `title → loading` row |
| S7 | Climax | A claim duel in the Brazier crater, "the fire ring". No eruption | A villain erupting a volcano is a mainline plot |
| S8 | Mystery | The cut ninth line of the Ring Words, answered in the post-game | The post-game gets a purpose, and the 8-badge rule a meaning |
| S9 | B3 | Water blockade: the sluices shut and the mill wheel at home stops | The threat reaches home for two flag props |
| S10 | Signposting | A Warden dispatch plays inside the badge award (or beat) that makes it due; heal points are only a fallback. Plus an objective line on the pause map | The objective and the gate it points at change in the same segment. No new overlay |
| S11 | Losing | Rival fights are `mayLose`; a lost boss fight is a blackout; a forced story fight first offers "Not yet" to a hurt party (§8); the tutorial (`side.script`) can't be lost | 01 P1, §6.7 |
| S12 | Teaching | A TIP chain for every verb the first two hours use (§4.5), re-readable in the Ring Log's Tips tab. Ring Words 1-3 are taught in S01, before the S06 rite asks for them | Nothing is asked before it has been shown |
| S13 | Look donors | One list file, `tools/adv/identity-donors.json`, read by this section, 12 and 24 | Five named rigs were missing from the list here; one file read by three checks can't drift |

## 1. The story

### 1.1 Premise

Cirra has settled things with partner battles inside stone rings since before writing (03 §1). The Founding Charter, carved in the Founding Ring on Driftholm (D08), says that a claim won in a ring binds both sides. The League made the rings a sport two centuries ago, but nobody ever repealed the claim clause.

This year the **Stakehold** started using that clause. Its members challenge the owners and keepers of shared works to ring claims, win, and mark what they won with iron stakes flying orange pennants. The player sets out on Ringing Day, when Brambleford's new walkers ring for the first time, and keeps running into them.

### 1.2 The Ring Words

The Ring Words are recited at every First Ring. Brambleford children learn lines 1-3 at home: Edda recites them in S01, and they are cut inside the band of the Walker's Ring (`k_ringtoken`). Lines 1-8 are carved on the barrow lintels in D01.

| # | Line | Use in the story |
|---|---|---|
| 1 | Two walk in, and the ring keeps both. | Taught in S01 (Edda, the Walker's Ring); rite (S06); Silas's last line (B4.3) |
| 2 | No blow beyond the stones. | Taught in S01; rite |
| 3 | The partner fights; the walker answers for it. | Taught in S01; rite; the reason the trainer stands on the field (01 P4) |
| 4 | What the ring settles stays settled. | Why claims hold |
| 5 | No ring, no road. | The Wardens' badge gates (03 §1) |
| 6 | A ring unanswered is a ring given. | Silas's challenge (B4.0) |
| 7 | The ring is no one's; the ring is kept. | What a ring-keeper (gym leader) is |
| 8 | Leave the stones as you found them. | — |
| 9 | Who holds the fire ring holds all eight, *once all eight have let them through.* | The Stakehold quotes only the first half. The full line is read in PG2 |

The second half of line 9 is the League's 8-badge rule. The Stakehold's shortcut is exactly what it forbids.

### 1.3 Home and motivation

The player lives at Brambleford mill (T01) with their grandmother, **Edda Pell**, a miller and retired Warden. The goal is to walk the First Ring, earn the road past Kingpost Bridge (line 5), and win the eight keepers' marks.

The personal stakes arrive in four steps:
1. a stake planted in your own Old Ring (S06);
2. your friend in an orange tabard (B2.2);
3. your mill wheel stopped (B3.0);
4. your grandmother's secret (B3.2).

### 1.4 The Stakehold

| Aspect | Spec |
|---|---|
| Creed | "What the ring gives, the stake holds." |
| Public aim | Make ring claims law again. This wins over the people the works age left behind: laid-off foundry hands, and the upland families whose valley, **Old Wendholm**, the Forgewater dam drowned 120 years ago |
| Leader's aim | Hold the fire ring, and with it "all eight": overrule the League, return the Basin's water rights upstream, and clear his mother's name |
| Ranks | Stakers (grunts; about 25 trainer fights in v1), two Assessors (admins), and the Proprietor (boss) |
| Look | Slate work clothes under a hi-vis orange tabard (a two-tone dyed top), a survey chain at the hip, and an iron stake with a pennant across the back. Assessors wear long slate coats with an orange sash |
| Pokémon | Working stock, all Grade A (03 §5.4): Machop, Geodude, Diglett, Koffing, Sandshrew, Zubat, Meowth |
| Props | `claimStake()` **new**: a 1.1 × 0.03 m iron stake with a 0.30 × 0.20 m pennant (`#e8742a`). `claimBoard()` **new**: a 2.0 × 1.4 m board. Both are procedural, instanced and switched by flags. The emblem, a ring pierced by a stake, appears only on pennants and boards (64² WebP) |
| Music | `stakehold` |

### 1.5 The mystery: what did line nine say, and who cut it?

**Answer.** The ninth lintel lost its right end centuries ago. Fifty years ago Marguerite Brandreth, Silas's mother, copied what was left. She then called "the fire ring" at the Crucible, Forgewater's foundry ring and now gym G06, mistaking a forge for the fire.

A young Warden, Edda Pell, answered and won. She chiselled the line off so nobody would try again, and the lintel fell into the cave below. The whole line survived only under a capstone on Driftholm, so only the worse half lived on, in Marguerite's notes. The theme: read the whole line.

| # | Where | Beat | Learned | Flag |
|---|---|---|---|---|
| 1 | R02 Old Ring | S06 | The Stakers quote the first half of line 9 | `my.half` |
| 2 | D01 `d01a` | S07 | Lintels 1-8 can be read; the ninth slot is empty | `my.lintels` 0-8 |
| 3 | D01 `d01b` | S08-S09 | Lintel 9 is chiselled (old marks). Its end broke away far earlier, so the line was longer than anyone quotes | `my.cut` |
| 4 | T01 mill | S11 | Edda changes the subject | `my.edda`=1 |
| 5 | D03 roof | B2.3 | The Ring of Winds dial points its ninth mark, "where the fire went", 131° and 3.0 km to Brazier Peak | `my.bearing` |
| 6 | D08a | M1 | Driftholm's line 9 lies under a fallen capstone | `my.capstone` |
| 7 | T06 Crucible | gym crumb | The keeper's predecessor once saw "a young Warden answer a claimant" | — |
| 8 | D05 office | B3.2 | A Warden's report, signed E. Pell, answering M. Brandreth and cutting line 9 | `my.report` |
| 9 | T01 mill | B3.4 | Edda confesses | `my.edda`=2 |
| 10 | D08b | PG2 | The full line | `my.full` |

### 1.6 Climax, resolution, post-game hook

- **Climax (B4).** Silas posts the ninth claim on every Claim Board, calling the eight to answer at the fire ring by line 6. The League sends no one, so the player answers. Silas loses, and by his own reading the player now holds every claim he held. The player releases them, and the stakes come down across Cirra.
- **Resolution.** Silas concedes ("Then the ring keeps both of us"). The Works go back to the Ketterings and Wynn joins the Wardens. Juno's last fight has nothing at stake, and the League closes Act 5.
- **Post-game hook.** The full line is read (PG2). The player then holds the fire ring properly (PG3, earning "Keeper of the Fire Ring") and Wynn finally rings (PG4). Edda's hearth tale points to D06c and D09 (PG5).

## 2. Acts and beats

### 2.1 Acts

| Act (`story.act`) | Badges | Maps | Beats | Music |
|---|---|---|---|---|
| 0 Prologue | 0 | T01, R01 | S00-S04 | `ring-words` |
| 1 First Ring | 0-1 | R02, D01, T01/G01, R01 | S05-S14 | `ring-words`; `stakehold` sting |
| 2 The Claims | 1-4 | T02, R05, D03, T04, D08a, towns | B2.0-B2.3, R2, R3, M1, C02-C08 | `stakehold`, `juno` |
| 3 The Works | 5-6 | T06, D05, T01 | B3.0-B3.4, R4 | `proprietor` |
| 4 The Fire Ring | 7 | T08, R13, D06a/b | B4.0-B4.3 | `proprietor` |
| 5 The League | 8 | R11, D10, L01 | B5.0, R5, B5.1 | League section |
| 6 Post-game | Champion | T01, D08b, D06b, R02, D06c, D09 | PG1-PG5 | `ring-words` |

### 2.2 Beats after the slice

The slice beats are in §4.

**Trigger kinds:** `enter` (a box or anchor radius), `zone` (first entry), `talk`, `heal` (any Centre or heal point) and `exit` (one or more ways out, S09). `when` uses 02 §12's expression language.

**Dispatches.** B2.1, B3.0 and B4.0 are one script, `story/disp.jsonc`, `call`ed wherever one of their `when`s can first come true: at the end of 05 §1.5's badge award, and at the end of B2.3 and B3.3 (which set the `b2.done` and `b3.done` the next dispatch needs). The call flag, the runner's note and the objective row (§2.5) therefore change in one segment, before the player can open the map. The `heal` trigger stays only as a fallback for saves made before this rule.

```jsonc
// public/adventure/scripts/story/disp.jsonc. Called by 05 §1.5's award, by B2.3 and B3.3; heal is the fallback trigger
{ "id": "disp", "mode": "talk", "ops": [
  ["if", "badges>=2 && !b2.call", [["set", "b2.call", true], ["say", "sys", "disp.b2"]]],
  ["if", "badges>=5 && b2.done && !b3.call", [["set", "b3.call", true], ["set", "works.sluices", false], ["say", "sys", "disp.b3"]]],
  ["if", "badges>=7 && b3.done && !b4.call", [["set", "b4.call", true], ["set", "b4.day", "$day"], ["say", "sys", "disp.b4"]]],
  ["save"] ]}
```

Each flag is set before its note's box, so both fall in one segment (14 §5.3). `disp.b2` reads "A Warden runner's note: Stakers on the Gale Spire. The roof door is yours. T.O." (79 characters). The note is `sys` text, so it needs no runner body in the gym zone.

| Id | Map · where | Trigger · `when` | Cast | Outcome | Sets | Unlocks |
|---|---|---|---|---|---|---|
| B2.0 | T02 Warden post | zone · `gate.g1 && !b2.board` | Tamsin (now posted here), Claim Board | 4 boxes: what a claim is. The board lists every live `cl.*` | `b2.board`, `story.act=2` | — |
| B2.1 | any | `call disp` from the badge award; heal as fallback · `badges>=2 && !b2.call` | runner's note | Dispatch: Stakers on the Gale Spire | `b2.call` | D03 roof door; Stakers on D03 |
| B2.2 | D03 f2-f4 | zone · `b2.call` | Breck, a Staker, Wynn in a tabard | 3 fights; the last is W1, against Wynn | `wynn.staker`, `w.1` | — |
| B2.3 | D03 roof | enter · `b2.call && !b2.done` | Odile at a theodolite | Fight `odile`. The dial marks the eight keeper rings and a ninth at 131°. Ends with `call disp` (B3.0 may now be due) | `b2.done`, `my.bearing` | R13 survey camp (`cl.r13=1`) |
| M1 | D08a (optional: surf + shears) | talk capstone | Driftholm fisher | "A stone no one alive has lifted." | `my.capstone` | — |
| B3.0 | any | `call disp` from the badge award or the end of B2.3; heal as fallback · `badges>=5 && b2.done && !b3.call` | runner's note | The Stakehold won the Works by claim and shut the sluices | `b3.call`, `works.sluices=false` | Blockade props: T01 mill wheel, R03 falls, T02 stalls |
| B3.1 | T06 promenade | zone · `b3.call && !b3.in` | Aldous, Wynn | Aldous: "I accepted his challenge. I lost." Wynn turns and opens the foundry: Lanternfair's quays are mud, his mother's stall with them. He gives `k_cablekey` | `wynn.turn`, `b3.in`, `b3.key` | D05 |
| B3.2 | D05 office | talk desk | — | `give k_report`: "Brandreth's claim answered at the Crucible. Line nine cut by my own hand. E. Pell, Warden." | `my.report` | B3.4 |
| B3.3 | D05 Spillway (SP2) | enter anchor · `b3.in && !b3.done` | Juno, 2 Stakers, Pask, Silas, Tamsin | J4, fought dry → Juno heals your party → you turn the sluice wheel (`works.sluices=true`, rain per 03 SP2) → Pask → Silas on the dam crest, 4 boxes (Old Wendholm; "a young Warden named Pell") → Tamsin: "Sluices are a Warden matter. Claims aren't. Yet." → `call disp` (B4.0 may now be due) | `rv.4`, `b3.done`, `silas.met`, `story.act=3` | Wheel and falls restored; B4 |
| B3.4 | T01 mill | talk Edda · `my.report && my.edda<2` | Edda, Slowbro | Confession, 6 boxes | `my.edda=2` | — |
| B4.0 | any | `call disp` from the badge award or the end of B3.3; heal as fallback · `badges>=7 && b3.done && !b4.call` | runner's note | Silas's challenge appears on every board | `b4.call`, `b4.day=$day` | D06b (with climb). Boards count "Day N unanswered", cosmetic, up to 8 |
| B4.1 | T08 vent field | zone · `b4.call && !b4.brief` | Kilnridge keeper, Juno, Wynn | No keeper will answer. Juno: "You beat me at the Spillway. The ring says you go." | `b4.brief` | — |
| B4.2 | R13, D06a | zone | 4 Stakers | Gauntlet. The Wardens' rim camp at (52,31) heals and becomes `lastHeal` | — | — |
| B4.3 | D06b basalt ring | enter · `b4.call && !b4.done` | Silas, Tamsin | `ask` "Will you answer it?" → fight `silas` → release `ask` → 12 s montage of stakes pulled → "Then the ring keeps both of us." | `b4.done`, all `cl.*=2`, `story.act=4` | D10 gate |
| B5.0 | R11 camp (48,12) | enter · `badges>=8 && b4.done` | Tamsin, Wynn | Send-off, 3 boxes | `story.act=5` | — |
| B5.1 | L01 | League section | Elite Four, Moray | Champion fight; credits ≤ 180 s | `champ`, `story.act=6` | Post-game |
| PG1 | T01 mill | talk Edda · `champ` | Edda | "Driftholm. The Founding Ring. Bring your boots." | `pg.letter` | — |
| PG2 | D08b | zone · `champ` | Edda, Tamsin, Silas, Moray | Your partner and Moray's Arcanine heave the capstone, and the full line is read. Edda: "I cut the half I could see. The half that mattered was out here all along." | `my.full` | PG3, PG5 |
| PG3 | D06b | enter · `my.full && !pg.fire` | Silas; the eight keepers watching | Fight `silas_pg`; the title is earned | `pg.fire` | `juno_pg` and `silas_pg` in Battle vs CPU (01 §7.2) |
| PG4 | R02 Old Ring | talk Wynn · `champ` | Wynn, Tamsin, Edda | Wynn's First Ring: `wynn_pg`, `mayLose`, no purse | `wynn.rung` | Wynn becomes a gatehouse cadet |
| PG5 | D06c, D09 | talk Edda · `my.full` | Edda | The hearth tale. The encounters section owns the fights; proposed: Moltres (D06c, Grade A) and Articuno (D09, Grade B) | `pg.tale` | Objectives |

### 2.3 Rival schedule

| n | Min badges | Site | Fallback | Trainer | Team | Ace | AI |
|---|---|---|---|---|---|---|---|
| 1 | 0 | R02 Old Ring (27,30), in S06 | — | `juno_1` | 1 | Lv. 6 | easy |
| 2 | 2 | R05a Saddle Stone | T02 Market Hall steps | `juno_2` | 3 | cap − 2 | normal |
| 3 | 3 | T04 net-loft yard | T02 Market Hall steps | `juno_3` | 4 | cap − 2 | normal |
| 4 | 5 | D05 Spillway, in B3.3 | — | `juno_4` | 5 | cap − 2 | hard |
| 5 | 8 | D10c summit gate | — | `juno_5` | 6 | cap − 2 | hard |

**Rules.**
- `cap` is `CAPS[badges]` at the start of the fight (03 §3.1).
- The pending fight is `rv.n + 1`. It fires at its site once `badges >= min`, or at its fallback once `badges >= min + 1`.
- A fight started by a beat marks every lower pending fight as `skip`.
- Every rival fight is `mayLose`. Each sets `rv.k` to `'won'`, `'lost'` or `'skip'`, and `rv.wins` keeps Juno's score.
- In the post-game, `juno_pg` waits on the T06 promenade, once per game day.

### 2.4 Town claims

These are each town's side task (01 §2.2).
- All open at `gate.g1`.
- Each has two Stakers (ace `wild(b)[1] + 2`, AI tier normal) and at most 8 boxes.
- B4.3 settles any that are still open: the stakes go, and the reward is handed over without a fight.
- `cl.*` takes three values: 0 none, 1 staked, 2 cleared.

| Id | Town | Staked | Gives |
|---|---|---|---|
| C02 | T02 | A toll on the lantern quay, 18:00-02:00 (Breck) | The lantern-float scene |
| C03 | T03 | The sawpit and the woodwright's shears | `k_shears` (03 §3.3) |
| C04 | T04 | A tithe at the fish-market weigh-beam | A free fishing lesson |
| C05 | T05 | The incline railway's winding house | `k_pick` |
| C07 | T07 | The bathhouse door at the warm spring | A free bath (heal) on every visit |
| C08 | T08 | The firing book of the shared kilns | Fire Stone |

### 2.5 Dispatches and the objective line

`story.objective()` returns the first row whose `when` holds. The pause map (03 §7) marks that row's map and shows its text in a `zaInfoCard` row.
- `award` rows are the three dispatches. Their `when` tests the call flag that `disp` (§2.2) sets in the same segment as the runner's note, so the line can never point at a shut roof door or an empty Works.
- `heal` rows play once at the next heal, as a runner's note.
- A row may carry a `marker` (14 §6's stage marker). `npc:<id>` follows that character's current `at` spot.

| Id | `when` | Shown | Text | Map |
|---|---|---|---|---|
| o.partner | `!has.partner` | — | Ask the Warden at Kingpost Bridge for a partner. | R01 |
| o.ring | `has.partner && rv.n==0` | — | Walk your First Ring at the Old Ring. | R02 |
| o.report | `my.cut && !d01.done` | — | Report to Tamsin at the barrow. | R01 or R02, marker `npc:tamsin` (S09) |
| o.barrow | `b1.seen && !d01.done` | — | Find out who broke the barrow seal. | D01_RINGBARROW |
| o.mark | `d01.done && badges==0` | — | Earn Hob's mark at the Threshing Barn. | T01_BRAMBLEFORD |
| o.road | `badges>=1 && !gate.g1` | — | Kingpost Bridge. | R01 |
| d.lantern | `gate.g1 && !b2.board` | heal | Report to the Warden post in Lanternfair. | T02_LANTERNFAIR |
| d.spire | `b2.call && !b2.done` | award | Stakers on the Gale Spire. | D03_GALE_SPIRE |
| d.works | `b3.call && !b3.done` | award | The Forgewater sluices are shut. | T06_FORGEWATER |
| d.fire | `b4.call && !b4.done` | award | The challenge at the fire ring stands unanswered. | D06_BRAZIER_PEAK |
| d.league | `badges>=8 && b4.done && !champ` | heal | The Vantage road is open. | R11 |
| d.home | `champ && !my.full` | heal | Edda: "Come home. Bring your boots." | T01_BRAMBLEFORD |
| o.gyms | `true` | — | Keepers' marks: {left} to go. | Nearest gym not yet won |

## 3. Characters

### 3.1 Cast

| Id | Name, age | Role | Personality | Arc | Partner | Plate |
|---|---|---|---|---|---|---|
| `edda` | Edda Pell, 72 | Home; miller; retired Warden | Dry and warm; deflects with chores | Has hidden the chisel for 50 years. Confesses (B3.4) | Slowbro | `chip` |
| `tamsin` | Warden Tamsin Orrell, 34 | Mentor: Kingpost Bridge, then Lanternfair | Brisk and exact; jokes in log entries | Trusts records, until she learns her teacher cut one | Kangaskhan | `chip` |
| `juno` | Juno Kettering, 15 | Rival | Formal; keeps score aloud | Her family loses the Works to a claim, and she is tempted to claim them back. Her last fight is "for nothing" | Ponyta → Rapidash | `chip` |
| `wynn` | Wynn Ashby, 15 | Friend, then Staker | Jokey, sore underneath | Failed his First Ring. Joins the Stakehold, turns at B3, rings at last (PG4) | Doduo (it bolted at his First Ring) | `foeD` while `wynn.staker && !wynn.turn` |
| `silas` | Silas Brandreth, 61, "the Proprietor" | Boss | Courteous; quotes the law; never raises his voice | Saw his mother lose at 11. Loses by his own rule | Ninetales (his mother's) | `foeD` |
| `odile` | Assessor Odile Marchbank, 44 | Admin, B2 | Speaks in bearings and distances | Surveys for the Wardens after B4 | Kadabra | `foeD` |
| `pask` | Assessor Hendry Pask, 56 | Admin, B3 | Blunt foreman, nursing a grievance | Laid off by the Ketterings; Juno rehires him | Weezing | `foeD` |
| `aldous` | Aldous Kettering, 52 | Juno's father; owner of the Works | Proud old money, then humbled | Accepts Pask's claim "to end it" and loses | — | `chip` |
| `hob` | Hob Garrow, 47 | Brambleford's ring-keeper; the gym section owns his team | Booming; speaks in proverbs | — | Tauros | `chip` |
| `moray` | Moray Dunlin, 58 | Champion; shepherd; the Old Ring's daily Ring Keeper (03 SP1) | Unhurried; talks to his dog | No reveal: everyone knows he is the Champion | Arcanine, Mareep flock | `chip` |
| `breck` | Staker Breck, 30 | Recurring grunt (S06, B2.2, C02) | Chirpy; reads claims like notices | Ends up selling tea in Lanternfair | Machop | `foeD` |

Other people:
- Marguerite Brandreth is mentioned but never seen.
- Mrs. Ashby, the Wardens, the Stakers and the Delvers are generic presets.

Plates are VISUAL-PLAN §1.2 tokens. `foeD` ("the foe's title pennant") is used only for the Stakehold.

### 3.2 Looks

Every character is a customiser `Look` (`docs/customiser/architecture.md` §8.2), resolved with `resolveLook()` and drawn at `TRAINER_SCALE` × `AVATAR_FIT` × `height`. Part ids follow that doc's `lg.<donor>.<slot>[.NN]` scheme, with donors from `docs/customiser/local-assets.md` Appendix B. A `p2` look needs Phase 2's Tier B adult parts; a `p0` look is the stand-in until then.

| Id | Height | Face · hair | Clothes and props (dye) | Stance · gesture | `p0` |
|---|---|---|---|---|---|
| edda | 0.95 | `tr0065 oldf`; bun `#c9c4bb` | oldf cardigan `#b8a98a`, skirt `#4a5566` | `idle_fold` · `yes` | Elaine kit |
| tamsin | 1.0 | `tr0063 adultf`; `tr0060 youngf` hair `#8a4b2a` | `tr0035` wide-brim hat and `stafff` top in Warden green `#3e5b3a`; `clerkf` trousers; satchel `#7a5a3a` | `idle` · `command` | Elaine kit + Picnicker hat |
| juno | 0.94 | `tr0084 juveniles`, black hair | Elaine jacket `#7a2228`, trousers `#2b2b33`, boots, brass bag `#c9a25a` | `idle` · `command` | as `p2` |
| wynn | 0.94 | `tr0083 juvenilem`; `tr0034` hair, sandy | Chase jersey `#2b3d5c`/`#e9e2cf`, rolled trousers. As a Staker: Staker top + `ext.stake` | `idle` · `sad` | as `p2` |
| silas | 1.02 | `tr0067 middlem`, silver `#b9b9b9` | `tr0078` suit `#3b3f46` with an orange sash; `tr0044` glasses; `tr0032` stick as a surveyor's rod | `idle_fold` · slow `yes` | — (v1 only) |
| odile | 1.0 | `tr0072 clerkf`, hair `#2c2b33` | clerkf top `#4a5566` with sash; glasses; `tr0090` sketchbook as a field book | `idle` · `command` | — |
| pask | 1.06 | `tr0079 staffm` | `tr0042` engineer helmet `#e8742a`, gloves and spanner; Staker top | `idle_fold` | — |
| aldous | 1.04 | `tr0053 gentleman`, with its moustache and hat | president top `#7a2228` | `idle` · `sad` | Chase kit |
| hob | 1.08 | `tr0061 adultm`; president beard | middlem shirt `#c7b07a`, denim `#4b5b78` | `idle` · `cheer` | Chase kit |
| moray | 1.0 | `tr0043 birdkeeper` | wondervogel hat, bag and crook `#6f5b7a`; shirt `#8a8f6a` | `idle_fold` | Chase kit + Camper hat |
| Stakers | 1.0 | `tr0059 youngm` (Breck), generic adults | Staker top: `staffm`/`stafff` dyed R `#e8742a`, G `#4a5566`; engineer gloves; `ext.stake` **new** | `idle` | Kit top dyed (Phase 1) |

**Rules, enforced by `tools/adv-check.mjs` for every look: the named cast here, 12's generic presets and 24's people rows.**
1. No look takes a face, hair or eye atlas from an identity donor. Let's Go eye atlases paint the fringe (local-assets §0 item 6), so the three go together. The donors are the whole `tr0003`-`tr0023` block plus `tr0085` and `tr0089`:
   - the rival, the professor (`tr0004_00_doctor`: lab coat with `pocket`, `penA`, `penB`) and the hero's mother (`tr0005_00_mother`);
   - two named townsfolk, seven gym leaders and the villain boss (`tr0015_00_rocketboss`), the villain pair, four Elite, and the original player pair;
   - the villain admin `tr0085` and the named trainer `tr0089`.
   This adds `tr0010` (volt), `tr0015` (rocketboss) and `tr0019` (combat), which 12 §5.3 found missing, and `tr0004` and `tr0005`, found missing when the list was checked against the 99 rig folders (local-assets Appendix B). No look in §3.2 used any of the five. `tr0001` and `tr0002` are exempt: they are the customiser's base kit, and 12 §5.3 limits their faces instead.
2. No part at all comes from `tr0015`, `tr0016`, `tr0017`, `tr0055`, `tr0056` or `tr0085`. Villain-team outfits still read as mainline when dyed.
3. No adventure character uses a Masters preset (`public/trainers/*.glb` or `TRAINER_LIST` in `src/battle/trainer.ts`; 01 P4).
4. No two named characters share a face donor.
5. `ext.stake` is built by `primitivePart()` **new** in `tools/build-avatar.mjs`: rigid on `Spine3`, about 60 triangles.

Rules 1 and 2 read one file. Nobody keeps a copy: §7 rule 7, 12 §7 rule 1 and 24's asset pass all load it. Part ids name donors by id or by folder suffix (`lg.tr0065.face`, `oldf`, `elaine`), and the check resolves both through Appendix B's folder names (`tr0065_00_oldf`), so an alias such as `volt` can't slip past.

```jsonc
// tools/adv/identity-donors.json (new): the only copy
{ "v": 1,
  "faceHair": ["tr0003", "tr0004", "tr0005", "tr0006", "tr0007", "tr0008", "tr0009", "tr0010", "tr0011", "tr0012", "tr0013", "tr0014",
               "tr0015", "tr0016", "tr0017", "tr0018", "tr0019", "tr0020", "tr0021", "tr0022", "tr0023", "tr0085", "tr0089"],   // rule 1
  "anyPart":  ["tr0015", "tr0016", "tr0017", "tr0055", "tr0056", "tr0085"],                                                     // rule 2
  "exempt":   ["tr0001", "tr0002"] }                                                                                             // base kit (12 §5.3)
```

Gestures use only the trainer clips (`idle, idle_fold, throw, command, flinch, cheer, yes, sad`; `TrainerModel.play()`), the adventure extras (01 assumption 1), and `AvatarFace` expressions (customiser §7) through the `expr` op.

### 3.3 Voices

| Id | Voice | Sample lines (one box each) |
|---|---|---|
| edda | Few words; mill talk | "Kettle's on, bread's out, and you're late for your own Ringing Day. Up." · "Some lines are better left in the stone. Now, are those sacks carrying themselves?" |
| tamsin | Log entries; "Noted." | "Ring Log, entry one: new walker, one partner, no sense of direction yet. Noted." · "A Warden doesn't cut pages from a log. Not even the pages she hates." |
| juno | Clipped; keeps score | "Ketterings have rung at this stone for five generations. I won't be the first who loses." · "That's three to two. Write it down, Warden. I want it in your log." |
| wynn | Jokes first, earnest when it counts | "Ringing Day again. Last year mine ended with my Doduo halfway to the sea." · "They pay in coin and nobody asks about rings. That's more than the road ever did for me." |
| silas | Soft; quotes exactly | "I'm not taking anything, walker. I'm reading the law aloud." · "A ring unanswered is a ring given. I've waited {days} days. Will you answer it?" |
| odile | Numbers; corrects you | "Bearing one-three-one. Give or take your interruption." · "Everything can be measured. You, for instance: a short stride and a long temper." |
| pask | Short, aggrieved | "Thirty years I fed those hammers. Then the Ketterings bought a machine and sent me home." · "Sluices stay shut till the Basin signs. Water's got a price now." |
| aldous | Formal, then humbled | "The Old Ring, Juno. Not some municipal court. We are Ketterings." · "I accepted his challenge. I lost. The ring keeps what it's given." |
| hob | Booming proverbs | "Ring first, then my barn. Chaff before grain, walker." · "That's a keeper's mark. Brambleford's ring stands behind you now." |
| moray | Talks to the dog | "Mind the dog. He herds anything slower than him, which is everything." · "Champion? Only in summer. In spring I'm mostly lambing." |
| breck | Claims read as notices | "Survey mark. Pending claim. Please don't trip on it." · "Nothing personal. It's in the charter. Line nine. Look it up." |

### 3.4 Story trainers

**Levels.**
- `cap` sets the ace to `CAPS[b] + d`, with CAPS = [15, 19, 24, 29, 34, 38, 42, 46, 56] (03 §3.1).
- Each member's level is the ace plus its offset.
- `evo` switches a species at the given level.
- Moves come from the sim's `legalMoves()`.
- There is no extra HP and no stat boost (01 P1).

| Id | Fight | Ace | Team (offset) | AI | Levels at the expected badge count |
|---|---|---|---|---|---|
| `tut_meowth` | S04 | 3 | Meowth (Scratch only), `script: meowth` | — | 3 |
| `d01_onix` (boss) | S08 | 12 | Onix, catchable | normal | 12 |
| `juno_1` | R1 | 6 | Ponyta | easy | 6 |
| `juno_2` | R2 | cap − 2 | Ponyta 0, Geodude −2, Electabuzz −3 | normal | b2: 22 / 20 / 19 |
| `juno_3` | R3 | cap − 2 | as before + Exeggcute −4; Geodude → Graveler at 25 | normal | b3: 27 / 25 / 24 / 23 |
| `juno_4` | R4 | cap − 2 | Ponyta → Rapidash at 34, Graveler → Golem at 36, Electabuzz −3, Exeggcute → Exeggutor at 33, Snorlax −2 | hard | b5: 36 / 34 / 33 / 33 / 34 |
| `juno_5` | R5 | cap − 2 | as `juno_4` + Lycanroc −3 | hard | b8: 54 / 52 / 51 / 51 / 52 / 51 |
| `wynn_1` | B2.2 | cap − 4 | Doduo 0, Mankey −2, Psyduck −2 | normal | b2: 20 / 18 / 18 |
| `odile` | B2.3 | cap | Kadabra → Alakazam at 40, Golbat −2, Farfetch'd −2 | hard | b2: 24 / 22 / 22 |
| `pask` | B3.3 | cap | Weezing 0, Magneton (Grade B) −2, Porygon −3, Hitmonchan −2 | hard | b5: 38 / 36 / 35 / 36 |
| `silas` | B4.3 | cap + 2 | Ninetales 0 (Charcoal), Gyarados −2, Kabutops −2, Omastar −3, Starmie −3, Hypno −2 | champion | b7: 48 / 46 / 46 / 45 / 45 / 46 |
| `moray_rk` | Old Ring, daily | cap − 4 | Mareep line (Grade B) 0, Growlithe −2 | normal | b1: 15 / 13 |
| post-game | PG3, PG4, rematch | fixed | `silas_pg` 70 (the rest 68), `wynn_pg` 62 (Dodrio, Primeape, Golduck), `juno_pg` 66 | champion / hard | — |
| Stakers | claims, beats | wild + 2 | 2-3 Pokémon from the Stakehold stock | normal | b2: 22 |

## 4. Vertical slice: the first 60-90 minutes

### 4.1 Timeline

| Beat | Map | Critical min | Full min |
|---|---|---|---|
| S00-S01 cold open, loft | R02 → T01 | 2 | 2 |
| S02 Brambleford | T01 | 1 | 5 |
| S03 meadows, no partner | R01 | 2 | 3 |
| S04 gatehouse | R01 bridge yard (31,31) | 6 | 7 |
| S05 Shepherd's Spur | R02 | 10 | 15 |
| S06 the Old Ring | R02 SP1 | 5 | 5 |
| S07 the barrow | D01 `d01a` | 6 | 9 |
| S08 the Lintel Hall | D01 `d01b` | 5 | 6 |
| S09 out of the barrow | R01 (30,33), or R02 (28,31) | 1 | 1 |
| S10 meadows home | R01 | 7 | 11 |
| S11 the mill | T01 | 0 | 1 |
| S12 the Threshing Barn | G01 | 15 | 20 |
| S13 Kingpost opens | R01 bridge yard | 2 | 3 |
| **Total** | | **62** | **88** |

### 4.2 Beats

**S00 New game and cold open** (≤ 15 s)
- New game goes title → slot → name: Profile's name is used, and an empty name opens Profile. There is no starter step (S6). The critical lane loads `r02`, `t01`, the avatar, Edda and Slowbro.
- The cold open is letterboxed, and holding Start for 1 s skips it.
  - At 05:40, shot `r02.cold` looks at the Old Ring from 22 m south-east and 5 m up (FOV 45°), pushing in at 0.6 m/s.
  - Two Doduo, a Tauros and four Mareep stand inside the ring. A Doduo pecks at an orange-pennanted stake on a menhir (`stake.oldring` defaults to `'edge'`).
  - Title card "Cirra" (`zaBanner`), `music ring-words`, then a 0.4 s fade.

**S01 The mill loft** (T01, ≤ 60 s, 6 boxes)
- At 07:00 Edda is at the ladder and Slowbro is snoring below.
- She says it's Ringing Day: "your mother rang at that stone, and her mother before". Go to Kingpost and ask Warden Orrell for a partner.
- `give k_ringtoken` (Walker's Ring). Edda recites Ring Words 1-3 over it, "like your mother did", in 2 boxes:
  - "Two walk in, and the ring keeps both. No blow beyond the stones." (64 characters)
  - "The partner fights; the walker answers for it. Say them at the stone." (69)
- The Ring Log's lines 1-3 fill in (card: "Recited by Edda; inside the Walker's Ring"). The ring's Read text (15 §1.10; `ZA_DESC`, §6) carries the same three lines, so the S06 rite never asks for a line the player hasn't been shown.
- Sets `story.act=0`. First autosave. When the last box closes, the walk TIP shows (§4.5).

**S02 Brambleford** (free)
- Wynn, on the jetty (3 boxes): "There's people paying coin for ring-folk who don't need a road. Stakehold, they call it." Sets `wynn.met`.
- Hob: "Ring first, then my barn." The gym opens at `rv.n>=1`.
- Moray's Arcanine sleeps across the R02 stile at (27,33): "The big dog won't budge. It's waiting for someone with a partner." It is a `blocks` cell while `!has.partner`.

**S03 Wend Meadows without a partner** (R01, 540 m)
- While `!has.partner`, the spawner is calm: passive and skittish temperaments only. R01's three trainers picnic and fish with their sight off.
- Points of interest: the weir, Psyduck in the reeds, the ford sign, the Kettering carriage in the bridge yard (`when: '!gate.g1'`) and the covered bridge.

**S04 Kingpost gatehouse** (R01 bridge yard, 11 boxes + the nickname `ask`)
1. **Trigger and greeting.** Entering the yard with `!has.partner` starts it, on shot `r01.gate.two`. Tamsin (3 boxes): Ring Log entry one; the Wardens lend partners to walkers.
2. **Choice.**
   - Curated (01 Q8): the Partner Pen, 10 × 8 m, holds up to 9 Grade A base-stage species. The suggested six are Vulpix, Psyduck, Oddish, Eevee, Machop and Gastly. Walk up and press E; an `ask` ("Walk your First Ring with {mon}?") confirms, then `mon`.
   - **Info card.** The pen `ask` carries `card: { mon: $arg.sp, lv: 5 }`, and the dialogue box draws a `zaInfoCard` at x 232-856 × y 200-568, left of the choice rows (13 §2.1). It shows:
     - the type chips (`zaTypeChip`);
     - the 4 moves `ADVP.mon(sp, 5)` would know, each with its `archWord()` and its cooldown (`cooldownFor()`, as Team Builder's `moveCd`);
     - the first evolution: "Evolves at Lv 21" (Oddish), "Evolves with a stone" (Vulpix, Eevee).
   - Psyduck, Oddish and Machop hit S08's Rock/Ground Onix super-effectively; Vulpix, Eevee and Gastly do not. The type chips show it, S08's hint names it, and d01b gets more Psyduck (§6).
   - Open: `overlay starter`, then `mon $tmp.pick 5`. Each overlay row shows the same card.
   - **Nickname.** After `mon` comes the nickname step a catch gets (11 §6): an `ask`, then 13 §2.4's `name` entry. It is skipped while the Nickname prompt option is off (`pref.nick`, 28's `AdvPrefsV2.nickPrompt`).
3. **Juno arrives** with Ponyta (2 boxes), then heads up the Spur with Aldous.
4. **Tutorial:** `battle tut_meowth script:meowth`, Tamsin's lunch thief.
   - Mint TIP pennants appear in order (VISUAL-PLAN §1.2):
     - move, until 3 m moved;
     - aim and attack, until a hit;
     - dodge-jump, from the first wind-up until a dodge;
     - lock-on, after 20 s.
   - Meowth holds 7 m (280 sim px) and strafes at 30 % speed. Every 3.2 s it closes in for Scratch, whose wind-up is the telegraph.
   - It stops attacking while your partner is under 30 % HP. At 35 % HP it flees, and `FieldBattle` ends the fight as a win.
5. **Tamsin (3 boxes):** `give pokeball 5`, `give potion 3`, `dex.on`. "Weaken it, then throw." "I'll witness you at the Old Ring."
6. **Sets** `has.partner`, `tut.fight` and `story.act=1`. Arcanine moves to the bothy, and the spawner and trainers go back to normal. Autosave.

**S05 Shepherd's Spur** (R02, about 450 m)
- Three route trainers; wild Lv. 5-8.
- Moray's bothy at about (29,30): Moray, Arcanine and the Mareep flock (2 boxes). Healing there sets `lastHeal`.
- The first `catch` sets `tut.catch`.

**S06 The Old Ring** (SP1 (27,30), 13 boxes + 3 asks)
1. **Trigger:** within 22 m of the anchor, with `has.partner && rv.n==0`.
2. **Rite (40 s).** Tamsin stands at the north aisle, Juno at the west and Aldous by the menhirs; the player is moved to the east aisle. Three call-and-response `ask`s on Ring Words 1-3 follow: lines Edda taught in S01, which the Walker's Ring and the Ring Log still show. A wrong pick gets "Close." and the right line.
3. **Fight:** `battle juno_1 mayLose`, with the box snapped to SP1.
   - A win sets `rv.1='won'`, `rv.wins=1`; a loss sets `rv.1='lost'`.
   - Either way, Tamsin: "No purse at a First Ring." Then `give potion 2`, `rv.n=1` and `save`.
4. **Sighting (50 s, `stakehold` sting).**
   - Breck and two Stakers enter by the north aisle and move the stake to the centre stone (`stake.oldring='centre'`).
   - Breck: "Survey mark. Pending claim. Please don't trip on it." Tamsin: "There is no ninth line." Breck: "There was. 'Who holds the fire ring holds all eight.' Look it up, Warden."
   - They leave south for the barrow. Wynn `emote '!'`s and follows.
5. **Tamsin:** "That barrow's sealed by Warden order. If the seal's broken, I want to know." / "I'll meet you at whichever end you come out."
6. **Sets** `b1.seen`, `my.half` and `d01.open`. Autosave. The longest stretch without input is 14 s.

**S07 The barrow** (`d01a`)
- The Warden's seal on the door at (28,31) is broken. This is not 03's pick-sealed chamber.
- Eight lintels: talking to each adds 1 to `my.lintels`, and the Ring Log's Ring Words page fills in lines 4-8. Lines 1-3 are already there from S01; their lintels only change the card to "D01 lintel n".
- Two Delver trainers: "Seal's broken, isn't it? Finders keepers."
- The ninth lintel slot is empty, and the floor beneath it has fallen into a ramp to `d01b`.

**S08 The Lintel Hall** (`d01b`, 8 boxes)
1. **Trigger:** `d01.open && !d01.boss`, on shot `d01b.hall`. If the party is hurt, §8's pre-fight check asks first; "Not yet" ends the beat with nothing set, and it re-arms when the player walks back into the hall. Wynn is backed against the fallen lintel with an Onix (3.2 m) coiled around it: "Don't laugh. They dug, it woke, they ran." / "It's all rock. Water, grass or fighting moves crack it."
2. **Fight:** `wild d01_onix`: Lv. 12, catchable, `noFlee`, and the box shrinks to fit (01 §6.7). A loss is a blackout to `lastHeal`, and the beat replays with 1 box: Wynn's hint again ("Water, grass or fighting. Hurry.").
3. **After:** a KO sets `d01.boss='won'` and a catch sets `'caught'`. Wynn: "They wanted line nine. Said it makes you lord of every ring." He leaves.
4. **Lintel 9:** "Line nine is chiselled off: old marks, smooth with damp. The far end broke away long before." `give k_rubbing` (Blank Rubbing).
5. **Sets** `my.cut` and `wynn.saved`.

**S09 Out of the barrow** (R01 (30,33) or R02 (28,31), 3 boxes)
- **Trigger:** the first exit from D01 by either mouth while `my.cut && !d01.done`:
  - d01b → r01, through the grotto: the critical lane's second loop;
  - d01a → r02, the door the player came in by.
  `BeatDef.trigger` lists both ways (§5); 14 compiles them to `beat.s09` and `beat.s09.1`. Leaving early, before `my.cut`, fires nothing.
- **Where Tamsin waits.** Her `at` rule puts her outside the mouth of the floor the player is on. The player is underground, so she is out of view and the watcher moves her at once (14 §3.5):
  - `d01.open && !d01.done && (zone=='d01a' || zone=='r02')` → `r02.barrow.t`, by the d01a door;
  - `d01.open && !d01.done` → `r01.grotto.t`.
  Until S09 plays, objective row `o.report` (§2.5) names her and its marker follows her.
- Tamsin: "Blank. Of course it's blank." "Those marks are older than me. Someone cut that line on purpose." "Hob's barn is yours when you're ready."
- Sets `d01.done`.
- **The grotto stair.** 17 §5.2's four 0.6-0.75 m hop faces are the first hop faces on the critical lane. If the player hasn't hopped yet, the hop TIP (§4.5) shows at the lowest face. The stair is no longer the only way to S09.

**S10 Wend Meadows, going home.** The three trainers are active, and the ford pocket can be explored. A player who left by d01a skips this leg: R02's stile at (27,33) leads straight to T01.

**S11 The mill (optional).** Talking to Edda with `my.cut && my.edda==0` plays her evasive line and `emote '...'`, and sets `my.edda=1`.

**S12 The Threshing Barn.** The gym section owns it. The story adds three hooks:
- Hob talks only once `rv.n>=1`.
- After the badge: "That's a keeper's mark…"
- With `!d01.done`: "Tamsin's still waiting on your barrow report."

**S13 Kingpost opens** (12 s cutscene + 3 boxes)
- Trigger: `badges>=1 && d01.done && !gate.g1`, in the bridge yard.
- Wardens unbar the bridge to a horn. Tamsin: "No ring, no road. You've rung." A runner leaves for the Gullcliff rockfall.
- Juno's note on the post: "Gone ahead to Lanternfair. Don't keep me waiting. J.K." In T01, Mrs. Ashby: "Wynn took the cliff path last night."
- Sets `gate.g1` (opening R01↔R03 and R14) and `story.act=2`. Autosave.

**S14 Slice build end.** At the R03 edge a splash band reads "Kingpost Bridge is open in Region v1". The slice zones stay playable.

### 4.3 Script example

```jsonc
// public/adventure/scripts/story/s06.json. Ops: 02 §12 plus §6. tmp.* flags are never saved.
{ "id": "s06", "lock": true, "ops": [
  ["if", "rv.n>=1", "sighting"],
  ["music", "ring-words", 1.2], ["cam", "r02.ring.wide", 2.5],
  ["move", "player", "r02.ring.e", "walk"], ["say", "npc:tamsin", "s06.t1"],
  ["ask", "npc:tamsin", "rw.1a", ["rw.1b", "s06.x1", "s06.y1"], "tmp.a"],
  ["if", "tmp.a!=0", "fix1"], ["goto", "q2"], ["label", "fix1"], ["say", "npc:tamsin", "s06.fix1"], ["label", "q2"],
  // … questions 2 and 3 alike …
  ["battle", "juno_1", "mayLose"],
  ["if", "last.battle=='lose'", "lost"], ["set", "rv.1", "won"], ["add", "rv.wins", 1], ["goto", "purse"],
  ["label", "lost"], ["set", "rv.1", "lost"],
  ["label", "purse"], ["say", "npc:tamsin", "s06.purse"], ["give", "potion", 2], ["set", "rv.n", 1], ["save"],
  ["label", "sighting"], ["music", "stakehold", 0.4], ["cam", "r02.ring.north", 3],
  ["move", "npc:breck", "r02.ring.c", "walk"], ["set", "stake.oldring", "centre"],
  ["say", "npc:breck", "s06.b1"], ["expr", "npc:tamsin", "sharp"], ["say", "npc:tamsin", "s06.t9"], ["say", "npc:breck", "s06.b2"],
  ["emote", "npc:wynn", "!"], ["move", "npc:breck", "r02.barrow", "walk", "go"], ["move", "npc:wynn", "r02.barrow", "run", "go"],
  ["say", "npc:tamsin", "s06.t10"],
  ["set", "b1.seen", true], ["set", "my.half", true], ["set", "d01.open", true], ["save"], ["end"]
]}
```

The `rv.n` guard and the explicit `save` after the fight mean a reload never repeats the fight or the potions.

### 4.4 Against the slice manifest (01 §6.2)

| 01 asks | This section |
|---|---|
| Intro ≤ 2 min | S00 ≤ 15 s + S01 ≤ 60 s |
| 1 rival fight; 1 faction sighting | Both in S06 |
| 8 route trainers; 3 gym trainers + the leader | R01 3, R02 3, D01 2; G01 is the gym section's |
| 15 NPCs | Edda, Wynn, Mrs. Ashby, Hob, the angler, 2 clerks, a child, Tamsin, Juno, Aldous, Moray, Breck, 2 Stakers |
| 6 music tracks | Town, route, barrow, wild battle, trainer battle, `ring-words` (`stakehold` is a 6 s sting) |
| Badge 1 in 60-90 min | 62 / 88 min |

### 4.5 TIP chain

S04's four fight TIPs (14 §10.1 `s04_tips`: move, aim, dodge, lock-on) and 10 §9's catch TIPs cover only part of what the first two hours ask for. Before S04 the player must already look, walk and talk. Before S05's core loop they need target and send out (01 §2.1 step 3). Sprint is needed for R01's 540 m, G01's Tauros, 08 §6.1's chargers (they catch the 4.5 m/s run, never the 6.5 m/s sprint) and 17's D03 wells. Hop is needed at the grotto stair and G01's bales; flee (09 §3.6), the item wheel and swaps are needed in the first long wild fight. These rows teach them. They live in `story.json` as `tips` (§5) and show through 14's `tip` op.

| Key | Shows when (`show`) | Text (`dialogue/en/tips.json`) | Leaves when (`until`) | Ctx |
|---|---|---|---|---|
| `tip.walk` | `bag.k_ringtoken>0`: right after S01 | "<g=move> moves, <g=look> looks around." | `since.m>=5` | field |
| `tip.talk` | `near.npc<=3`: Edda in the loft, or Wynn on the jetty | "Walk up to people and press <g=talk> to talk." | `since.talks>=1` | field |
| `tip.sprint` | `zone=='r01'`: R01's first straight, past the T01 gate | "Hold <g=sprint> to sprint." | `since.sprint>=3` | field |
| `tip.send` | `tut.fight && near.wild<=25`: S05, or the bridge yard after S04 | "<g=lock> targets a wild Pokémon; <g=send> sends {partner} out." | `fight.cause=='send'` | field |
| `tip.hop` | `ow.face`: a tagged hop face blocks the move (06 §3.3). The first is D01's grotto stair (17 §5.2) or a G01 bale | "<g=hop> hops up ledges." | `since.hops>=1` | field |
| `tip.flee` | `fight.flee && (fight.t>=20 \|\| fight.hp<0.3)`: a wild fight past 20 s, or the partner under 30 % | "Push into the glowing edge to get away." | `!fight.live` | fight |
| `tip.wheel` | `fight.live && fight.hp<0.5 && bag.potion>0` | "Hold <g=wheel> for items." | `since.items>=1` | fight |
| `tip.swap` | `fight.faints>=1` | "<g=swap> swaps in another Pokémon." | `since.swaps>=1` | fight |

**Rules.**
- **Runner.** `src/adventure/story/tips.ts` **new** checks the rows at 10 Hz in the `overworld` and `battle` modes (02 §4). It never checks under `ZA_CINE` (dialogue, cutscene) or while `B.choose`, the item wheel or a catch is up.
  - The first row whose `show` holds and that isn't done starts a `bg` thread `[["tip", key, until]]`.
  - One TIP shows at a time (16 §2.6). A waiting `field` row is dropped if its `show` stops holding, and comes back the next time it holds.
- **Lifetime.** A `fight` TIP leaves at `battleOut` at the latest. A `field` TIP hides during a fight and leaves after 30 s on screen (shown, not done).
- **Counters.** The `since.*` keys count from the moment the TIP on screen appeared (14 §3.3 additions, §6). `fight.flee` is false in `noFlee` and trainer fights, so S08's Onix never shows the flee TIP.
- **Seen and done.** The `tip` op itself writes `save.ui.tips[key]`: +1 each time it shows, −1 once its `until` holds. A row is done at −1, or after 3 showings. Because the op does the writing, S04's, 10 §9's and B3.3's scripted TIPs are counted too.
- **Read again.** The Ring Log gains a Tips tab (16 §8). It lists every key in `save.ui.tips` in first-shown order, rendered through 13 §3.1's pipeline, so each `<g=…>` draws the device in hand and the current binding (28 §4.2).
- **Glyphs.** Every `<g=id>` is a 28 §4.1 `ActionId`; 28's binds pass fails an unknown one. 16 §2.1's sample TIP becomes "Hold [Shift] to sprint": Shift is sprint and run is the default gait (06 C2).

**Order in a typical slice run:** walk (T01 loft) → talk (Edda) → sprint (R01) → S04's four → send (bridge yard or R02) → 10 §9's catch TIPs → wheel or flee (the first long wild fight) → hop (grotto stair or G01) → swap (the first faint).

## 5. Data

```ts
// src/adventure/story/types.ts (new); data in src/data/adventure/story.json (new, bundled, ≈ 30 KB)
type Expr = string;                                         // 02 §12 conditions
type FlagValue = boolean | number | string;
type PlaceRef = { map: string; zone: string; spawn: string };   // 03 MapDef id, 02 ZoneDef id, ZoneDef.spawns key
type Plate = 'chip' | 'foeD';
interface StoryDef {
  v: 1; ringWords: string[];                                // dialogue keys rw.1 … rw.9b
  characters: CharacterDef[]; beats: BeatDef[]; rivals: RivalDef[]; dispatches: DispatchDef[];
  claims: ClaimDef[]; bosses: BossDef[]; flags: FlagDef[]; tips: TipDef[];
}
interface CharacterDef {
  id: string; name: string; short: string; role: string;
  plate: Plate | { when: Expr; on: Plate; off: Plate };
  look: { height: number; p2: Look; p0?: Look };            // Look: customiser architecture §8.2
  rest: 'idle' | 'idle_fold'; tick: number;                 // text-tick pitch for zaSfx
  partner?: { species: string; follow: 'heel' | 'post' };
  at: { when: Expr; place: PlaceRef }[];                    // where they stand; first match wins
}
interface BeatDef {
  id: string; act: number; map: string; zone: string;      // zone '' for an exit beat: it stages in the zone it exits to
  trigger: { kind: 'enter'; box: [number, number, number, number] } | { kind: 'anchor'; anchor: string; r: number }
         | { kind: 'zone' } | { kind: 'talk'; npc: string } | { kind: 'heal' }
         | { kind: 'exit'; ways: [from: string, to: string][] };   // S09: [['d01b', 'r01'], ['d01a', 'r02']]
  when: Expr; script: string; cast: string[]; sets: Record<string, FlagValue>; unlocks: string[];
  callers?: string[];                                       // scripts that `call` this beat's script (B2.1: 05's award; B3.0: + b2_3)
  budget: { boxes: number; idle: number };
}
interface RivalDef { n: number; min: number; site: PlaceRef; fallback?: PlaceRef; beat?: string; trainer: string }
interface DispatchDef { id: string; when: Expr; show: 'heal' | 'award' | 'never'; text: string; map: string; marker?: string }   // marker: 'npc:tamsin'
interface TipDef {                                          // §4.5; run by src/adventure/story/tips.ts (new)
  key: string;                                              // dialogue key in dialogue/en/tips.json; also its save.ui.tips key
  ctx: 'field' | 'fight'; show: Expr; until: Expr;
}
interface ClaimDef { id: string; map: string; flag: string; stakers: string[]; gives?: [string, number][]; hours?: [number, number] }
interface BossDef { id: string; species: string; level: number; tier: string; catchable: boolean; noFlee: boolean }
interface FlagDef { key: string; type: 'bool' | 'num' | 'str'; def: FlagValue; doc: string }

// src/data/adventure/trainers.json: owned by the trainers section; story rows use this shape
interface AdvTrainerDef {
  id: string; class: string; name: string; who?: string;    // who: CharacterDef id
  tier: 'easy' | 'normal' | 'hard' | 'champion';            // AI_TIERS, public/sim/battle.js
  level: { fixed: number } | { cap: number } | { wild: number };
  team: { species: string; d: number; evo?: [number, string][]; moves?: string[]; item?: string }[];
  mayLose?: true; purse?: false;
}
```

For example, Juno's `look.p2` is `{ v: 1, kit: 'lgpe', body: 'f', skin: 1, parts: { face: 'lg.tr0084.face', hair: 'lg.tr0084.hair', top: 'lg.elaine.top.07', … }, col: { top: ['#7a2228'] } }`.

**Dialogue.** Lines live in `public/adventure/dialogue/en/<script>.json` as `{ key: text }`. The tokens are `{name}`, `{partner}`, `{left}` and `{days}`.

**Module.** `src/adventure/story/` **new** contains:
- `story.ts`: registers beats as zone triggers and listens for `heal`, `talk`, `zone` and `battle:end`;
- `rivals.ts`;
- `objective.ts`;
- `teams.ts`: `teamFor(def, badges)` from `region.caps`;
- `side-scripts.ts`: `SIDE_SCRIPTS.meowth`;
- `tips.ts`: §4.5's TIP runner.

Besides the beat scripts, this section adds two shared scripts: `story/disp.jsonc` (§2.2) and `global/lib.ready.jsonc` (§8).

Nothing in the module imports three or the DOM, so `tools/adv-check.mjs` can run it under node.

## 6. Changes to existing code and to other sections' designs

**Files that exist today**

| File | Change |
|---|---|
| `public/sim/battle.js` | None. The tutorial uses the existing `side.script` hook in `updateBattle()` (`if (s.script) s.script(s, dt)`). `FieldBattle` sets it after `startBattle()`, because `makeSide()` doesn't copy it. The script drives `side.intent` (`mx`, `my`, `use`, `dodge`) the same way `cpuThink()` does |
| `src/battle/trainer.ts` | Nothing beyond 02 §14 item 10 and `docs/customiser/architecture.md` §10. The adventure never calls `trainerFor()` or reads `TRAINER_LIST` |
| `src/world/props.ts` | Add `claimStake()` and `claimBoard()` **new**, instanced with `instanceMatrices()` (`src/world/assets.ts`) per 128 m block |
| `public/ui/za-theme.js` | Add `Object.assign(ZA_DESC, …)` entries for `k_ringtoken`, `k_rubbing`, `k_cablekey` and `k_report`. The Walker's Ring's Read text is 2 boxes: "An iron walker's ring. Inside, worn smooth: Two walk in, and the ring keeps both." / "No blow beyond the stones. The partner fights; the walker answers for it." The dialogue box (UI section) draws the speaker pennant in its `plate` token |
| `src/data/trainers.json` | None. The post-game trainers reach Battle vs CPU through `save.unlocks.cpu` (01 §7.2) |

**Other sections' designs (not yet built)**

| Design | Change |
|---|---|
| 02 §12 ops | Add `expr` (an `AvatarFace` expression), `wild`, `objective`, `overlay` and `add`, plus the `'...'` emote. `move` gains an optional `'go'` that doesn't wait. `battle` gains `'script:<id>'` and writes `last.battle`. `$flag` and `$day` arguments are substituted. `tmp.*` flags are never saved |
| 02 §8 bus | Add `{ t: 'heal'; at: string }` |
| 02 §9 `ZoneDef` | Add `npcs[].when` and `triggers[].when`. Add `flagProps: { when; list }[]` and `blocks: { when; cells }[]` (mask-2 rectangles). Add `shots: Record<string, { pos; look; fov }>` for `cam` |
| 02 §6.2 `FieldBattleCfg` | `script?: string` sets `B.sides[1].script = SIDE_SCRIPTS[id]`. `boss?: string` reads `story.bosses` |
| 02 §7 spawner | While `!has.partner`, only passive and skittish temperaments spawn, and trainer sight is off |
| 02 §4 FSM | New game loses its starter step (S6) |
| 03 `region.json` | Gates: <br>• R01↔R03 and the R14 rockfall: `[{badges:1},{flag:'gate.g1'}]` <br>• D01 mouth: `d01.open` <br>• D03 roof: `b2.call` <br>• D05: `b3.in` (cable tunnel `b3.key`) <br>• D06b: climb + `b4.call` <br>• D10a: 8 badges + `b4.done` <br>• D08b: `champ` <br>The "badges ≥ 1" row in 03 §3.4 becomes "badges ≥ 1 and `d01.done`" |
| 03 §7 pause map | Shows `story.objective()` |
| Customiser `tools/build-avatar.mjs` | Add `primitivePart()` for `ext.stake` |
| `src/data/adventure/tiers.json` | Add `slice.story = { rivalFights: 1, sightings: 1, introSec: 120 }`, for `tools/adv-tier-check.mjs` |
| 05 §1.5 award | Ends with `["call", "disp"]` (§2.2), so the 2nd, 5th and 7th badges set their call flags, and the objective row, at once |
| 08 §4.1 `d01b` | Psyduck 15 → 25, Geodude 20 → 10. The list still sums to 100 and the A % stays 95; it puts a catchable 4× counter on the floor of S08's Onix |
| 12 §5.3, §7 rule 1; 24 §2's asset pass | Load `tools/adv/identity-donors.json` (§3.2) instead of keeping their own donor lists |
| 13 §2.3 | An `ask` with `card: { mon, lv }` draws a `zaInfoCard` at x 232-856 × y 200-568 (S04's pen) |
| 14 §3.3 virtual keys | `since.m`, `since.sprint` (s), `since.hops`, `since.talks`, `since.items`, `since.swaps`: counted from the moment the TIP on screen appeared, 0 when none. `near.npc`, `near.wild`: metres to the nearest talkable NPC (06 §5) or wild group (08), 30 when none is closer. `ow.face`: 06 §3.3's hop-up test finds a tagged face within 1.25 m. `fight.kind` (`'wild'`, `'trainer'`), `fight.cause` (09 §2.1's trigger), `fight.flee` (09 §3.2's Flee column), `fight.hp` (the active partner's HP fraction), `fight.faints` (your faints this fight). `party.hp`: the party's summed HP fraction, fainted members counting 0. `pref.nick`: 28's `AdvPrefsV2.nickPrompt` |
| 14 §4.4, §10.2 | S09 has two exit ways (`beat.s09`, `beat.s09.1`), and `s09` drops its pinned `zone`. `s08` gains Wynn's hint box and `lib.ready` after its resume jump: 8 boxes |
| 14 §5.2 | `ask` opts gain `card`. The `tip` op writes `save.ui.tips`. Scripts `story/disp.jsonc` and `global/lib.ready.jsonc` join the set |
| 14 §6, 16 §2.4 | A stage `marker` may name an actor (`npc:tamsin`); the marker then follows that actor's `at` spot |
| 16 §2.1 | The sample TIP reads "Hold [Shift] to sprint." |
| 16 §8 | Ring Log tabs: Ring Words · Story · Tips (§4.5). Ring Words rows 1-3 show from S01, with the card "Recited by Edda; inside the Walker's Ring" until a D01 lintel replaces it |
| 16 §15 | `AdvUiSave.tips?: Record<string, number>`: times shown, −1 once done. Optional, so no migration |

## 7. Checks (`tools/adv-check.mjs`, story pass)

1. **Flags.** Every flag read is declared (or `tmp.*`) and written somewhere. A `bool` or `str` flag has one writer.
2. **Order.** Simulate badges 0 → 8, firing each beat as soon as it can fire, then again with every beat held back until 8 badges. Each beat fires once, each rival fight is fought or skipped, each gate opens, and D10 opens only after `b4.done`. At every step of both runs the objective row (§2.5) must lead somewhere live: its map is reachable through open gates, and a beat there has a `when` that holds. The old heal-only dispatches fail this right after the 2nd badge.
3. **Copy.**
   - A box is at most 96 characters (two lines at the `zaC()` width).
   - A speaker gets at most 4 boxes in a row; a beat gets at most 14 boxes (PG2: 16).
   - The player is "you", `{name}` or "walker".
4. **Idle.** Between ops that take input, `wait` + `cam` + estimated `move` time (1.6 m/s walking, 4.5 m/s running) is at most 20 s (01 P5).
5. **Rewards.** Each `give`, `mon` and `money` is behind a flag that the same script sets before its next blocking op.
6. **Names.** Every string is scanned against `tools/adv/banned-names.txt` **new**, about 1,500 mainline names and catchphrases.
7. **Looks.** §3.2's rules, loaded from `tools/adv/identity-donors.json`; 12 §7's people pass and 24's asset pass load the same file. A part whose donor alias doesn't resolve through local-assets Appendix B fails.
8. **Teams.** Every species must be in `src/data/roster.json`. Slice fights use Grade A only; v1 story teams are at least 80 % Grade A.
9. **Forced fights.** Every `battle` or `wild` op without `mayLose`, in a beat whose trigger is `enter`, `anchor` or `zone`, follows `["call", "lib.ready"]` and its `!tmp.go` exit, placed after the beat's resume jumps (§8).
10. **TIPs.** Every `TipDef` `show` and `until` compiles. Every TIP text fits one strip line (16 §2.6) with its glyphs measured. Every `<g=…>` names an `ActionId` (28's binds pass).

## 8. Edge cases

- **Reload mid-beat.** The script restarts from its entry (02 §12). A beat that contains a fight saves right after setting the fight's flags (§4.3).
- **Losing.**
  - A lost rival fight continues the story, and Juno's lines branch on `last.battle`.
  - A lost boss fight means a blackout to `lastHeal`. The beat re-arms with a 1-box intro.
- **Hurt party before a forced fight.** A step or zone trigger starts a fight the player can't decline, and a blackout costs 10 % of their money and a replay. So every beat fight without `mayLose` first runs `lib.ready`, as 05 §8's Steward does at a keeper's door.
  - If any member has fainted or the party's HP is under 60 % (`party.ok<party.size || party.hp<0.6`), one `sys` box asks: "Your team is hurt, and there's no backing out once this starts. Go in?" The options are Go now / Not yet, with focus on Not yet.
  - Not yet ends the thread before any flag is set. The trigger re-arms on the next entry (14 §5.3; E6's rising edge), with nothing replayed and `tries` unchanged.
  - In v1 this covers S08, B2.2, B2.3, B4.3 and PG3. B3.3 needs none: J4 is `mayLose`, and Juno heals the party before Pask.

```jsonc
// public/adventure/scripts/global/lib.ready.jsonc. A beat runs ["call", "lib.ready"], ["if", "!tmp.go", [["end"]]] after its resume jumps
{ "id": "lib.ready", "mode": "talk", "ops": [
  ["set", "tmp.go", true],
  ["if", "party.ok<party.size || party.hp<0.6", [
    ["ask", "sys", "ready.q", ["ready.go", "ready.wait"], "tmp.a", { "cancel": 1, "def": 1 }],
    ["if", "tmp.a==1", [["set", "tmp.go", false]]] ]] ]}
```

- **Party full when Onix is caught.** It goes to the box (01 §6.7).
- **Leaving the barrow.** S09 fires at whichever mouth the player leaves by once `my.cut` holds, and Tamsin is already outside it (§4.2). Leaving before `my.cut` fires nothing; she waits outside that mouth with a plain line: "The seal's broken. Find out who did it."
- **Badges ahead of the story.**
  - With 5 badges and no B2 done, B3 waits. Its dispatch plays at the end of B2.3, through `call disp`.
  - With 8 badges and B2-B4 still to do, all three run in order at 8-badge levels (Silas's ace: 58). Each one's dispatch plays at the end of the one before.
- **Rival sites missed.** Juno waits at T02. Later fights skip earlier ones, and her lines read `rv.k`.
- **G01 before D01.** This is allowed. Kingpost stays shut until `d01.done`, and both Hob and the objective line say why.
- **Cutscene skips.** A skip stops at the next `ask`, `battle` or `wild`. A skipped `ask` takes option 0.
- **Spillway weather.** It follows `works.sluices`: dry for J4, rain for Pask.
- **Online, after the League.** Story state is per player (the 2D rule in `../COMMS/PokeArena/docs/ADVENTURE.md`). NPCs, stakes and boards read only the local save.
- **`ZA.calm`.** Camera moves in cutscenes become cuts.

## 9. Budget

| Item | Slice | v1 |
|---|---|---|
| `story.json` + scripts + English dialogue (≈ 275 / 1,320 boxes and TIP lines) | 58 KB | 217 KB |
| Story music: `ring-words`, then `stakehold`, `juno`, `proprietor` (≤ 1.6 MB each) | 1.6 MB | 6.4 MB |
| Procedural props, pennant texture, `ext.stake` | 10 KB | 10 KB |

This fits inside 03 §10's limits: 0.5 / 2 MB for data and dialogue, and 12 / 35 MB for music.

## Assumptions

1. 03's ids, anchors and gates stand. The story adds only flag gates.
2. 02's script VM, event bus, overlays and `FieldBattle` are built as designed.
3. The customiser's Phase 2 adult faces land before the slice ships. Until then, the `p0` stand-ins draw adults as tall teenagers.
4. Either starter rule works (01 Q8): the Partner Pen, or the `starter` overlay.
5. "Grade A" means `public/models/sv/index.json` minus `SV_USE_HOME` (`src/engine/models.ts`), 112 species. Every story species was checked against that set and against `src/data/roster.json`.
6. The story music cues come from an original or cleared source (01 Q3).
7. A web search found no Pokémon team called "Stakehold" and no Bulbapedia character with these names. The name scan in §7 is still the real gate.
8. Timings assume 03's running speed of 6.5 m/s.
9. 28's `ActionId`s for the TIP glyphs are `move`, `look`, `talk`, `sprint`, `lock`, `send`, `hop`, `wheel` and `swap`. Its binds pass fails any other name, so a rename there shows up as a check failure, not a blank glyph.
10. `tr0004_00_doctor` is the Let's Go professor, going by its slot between the rival and the mother and its lab coat with pens. `tr0005_00_mother` is the Let's Go hero's mother. Both join §3.2 rule 1 on that reading; no look loses a part by it.

## Open questions

1. Do you approve the Stakehold premise, the cast and the names?
2. Should the starter be chosen at Kingpost, as here, or on the title screen, as 02 has it? And from a curated six or an open choice?
3. Should the League road also need `b4.done`?
4. Is a grandmother at home, instead of a parent, fine?
5. Is the Champion as an openly known shepherd, with no reveal, fine?
6. For the post-game pair: Moltres and Articuno, or other species?
7. May claims C03 and C05 hold back `k_shears` and `k_pick` until the Stakers there are beaten?
8. Should the "Keeper of the Fire Ring" title show on the Profile card?
9. Should Juno and Silas join Battle vs CPU (01 Q9)?
10. Is Wynn's arc, in which he joins the faction for a while, in tone for the audience?
11. Should the slice wait for Phase 2 adult faces?
