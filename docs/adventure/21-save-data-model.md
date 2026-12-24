# Adventure mode, section 21: Save system and data model

Section 21 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836. It covers the complete save schema (including the fields 13, 16, 19, 22, 25 and 27 own), storage, slots, autosave, versions and migrations, corruption protection, the `.sav` file, and how saves sit beside the existing `STORE`. "01"-"29" cite those sections, and their map, zone, flag, item and trainer ids are used unchanged. **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| D1 | Backend | IndexedDB `pokearena3d-adv` holds slot records; `localStorage` is only a fallback backend and a small compressed mirror; memory, with export only, is the last resort | localStorage is ~5 MB, synchronous, and shared by every Pages site on the owner's github.io origin (01 §6.7, 02 A11) |
| D2 | Record | The body is one JSON string; a separate head holds generation, CRC-32, length, summary and thumbnail | One byte-exact form for checksum, export and fallback; the slot list never parses a body |
| D3 | Redundancy | Per slot, manual saves are double-buffered (cells `a`/`b`) and autosaves rotate through `auto0-2`; the newest valid generation loads | A torn write, a bad state or three autosaves after a mistake never cost the last manual save |
| D4 | Checksum | CRC-32 (IEEE) over the body's UTF-8 bytes, checked on every read and after every write | ~0.4 ms for 171 KB, synchronous, no `crypto.subtle` needed (LAN http on a phone); tamper resistance is the `.sav` file's job |
| D5 | Versions | `v` = schema (code, `MIGRATE`); `cv` = content (id remaps in `save-remap.json`) | Ids change often and are data; schema changes are rare and are code |
| D6 | Unknown data | `normalise()` hides what this build can't use, never deletes it | A removed species or item comes back with the content |
| D7 | Tabs | One writer per slot (Web Locks); a second tab is offered a takeover, read-only only as the fallback | A session that silently can't save is worse than a prompt |
| D8 | Settings | Outcome rules are `opt.*` save flags; comfort settings are device `STORE` keys | A `.sav` plays by the same rules elsewhere; comfort stays with the player |
| D9 | Identity | `AdvMon.uid` (unique per journey) beside 11's `pid`; `save.jid` per journey | Pending pages, undo (14 §5.3) and later trades need identity; `pid` is a coin flip, not a key |
| D10 | HP | `AdvMon.hp` stays in sim units (01 §7.3, 11 P2), plus `hpMax`, the max it was written against | A `TUNE.HP_MULT` or base-stat change rescales by fraction instead of looking like damage |
| D11 | Look | The live Profile look (STORE `avatar3d`) wins; the save keeps a snapshot | 01 §7.2's single identity, and a `.sav` still brings the look to a new device |
| D12 | `.sav` | The 2D `ADVS` envelope (PBKDF2 + AES-256-GCM), magic `PA3D-ADV1`, wrapping `{ file, fv, save }` | Owner-approved, with a pure-JS twin; the wrapper versions the file apart from `v` |
| D13 | Later fields | The fields other sections add (`seen`, `ui`, `link`, `dev`, `oath`, `assist`, `clock.rest`; `AdvMon.rib`, `wins`, `via`) are optional members of §2.1-§2.2, each with a `normalise()` default. Each datum has one home: 17's map pin is `ui.track`, and box names live only in `ui` | No `v` bump before or after the freeze (§6.1); nothing stored twice can disagree |

The deliberate differences from 01, 02, 09-11, 13, 14, 16, 17, 22, 25 and 27 are listed in §10.

## 1. What exists today

- **`STORE`** (`public/ui/core.js` L223-226, typed in `src/game/globals.d.ts` L42): `get(k, d)` returns `JSON.parse(localStorage['pokearena3d.' + k])`, or `d` on any error; `set(k, v)` swallows every error. `tools/import-ui.mjs` patches the prefix in ("own saves"); the 2D game uses `pokearena.` on the same origin.
- **Keys in use:** `teams` (`savedTeams()` / `saveTeams()`, `ui.js` L34-35), `setup`, `online`, `vol`, `playerName` (`profileName()` L179: `[\w .'-]`, ≤ 12), `playerAvatar`, `trainer3d` (`src/battle/trainer.ts` L40), `sens`, `invertY` (`src/game/input.ts`). Planned: `avatar3d` (customiser §11), `adv.index` (01 §7.3), `adv.text` (13 §3.6).
- **The 2D save** (`../COMMS/PokeArena/src/adv-save.js`): `ADVS.seal` / `open` (magic line + base64(salt16 | iv12 | AES-GCM), PBKDF2-SHA256 × 100,000 over a constant secret), the pure-JS twin `ADVC`, and `check()`, which fills fields old saves lack. 02 §14 item 17 imports the crypto half into `public/adv/savefile.js`.
- **`touch.js`** reads `SCENE.save.party`, `bag.bike` and `skills.fly` (through `ADVP.mountKind`), so the live save keeps those shapes. **`makeMon(set)`** (`public/sim/battle.js` L123) takes Team Builder set fields with IVs 31 and EVs 0, so a save stores neither (11 P1).

Saves don't go through `STORE`: a failed write must be noticed (01 §6.7), a 171 KB `setItem` blocks the main thread and eats the shared quota, and two keys can't be written atomically.

## 2. Schema

### 2.1 The journey

```ts
// src/adventure/core/save/schema.ts (new). Erasable TS, no DOM: tools/adv-check.mjs runs it under node (02 §2).
export const SAVE_V = 1, SAVE_CV = 1, SLOTS = 3, BOX_SIZE = 30;   // BOX_COUNT: slice 1, v1 8 (01 §6.2-6.3), in tune.ts
export type SlotId = 0 | 1 | 2;
export type FlagValue = boolean | number | string;
export interface AdvSaveV1 {
  v: 1; cv: number; build: string;            // schema version, content version (§6), __BUILD__ of the writer
  region: string;                             // RegionDef.id: 'cirra' (03 G1)
  jid: string;                                // journey id: 16 hex chars, random at New Journey
  seed: number; sessions: number;             // u32 world seed; loads so far. 02's rng streams seed from both
  nextUid: number;                            // the next AdvMon.uid
  name: string; look: Look; made: string;     // OT name (profileName() at New Journey, then fixed); customiser look snapshot; 'YYYY-MM-DD'
  playSec: number;                            // whole seconds played
  pos: AdvPos; lastHeal: string;              // §2.3
  clock: { day: number; hour: number; rest?: number };   // 19 §1.2 ClockSave: day >= 1; hour in [0, 24) at 1/60 steps; rest: day of the last Rest (19 §1.4)
  money: number;                              // 0-9,999,999 (15 EconomyDef.max)
  badges: string[];                           // gym ids in the order won (05 §1.5)
  beat: Record<string, number>;               // trainer id → game day beaten (12 ids)
  skills: Record<string, true>;               // 03 Skill ids
  flags: Record<string, FlagValue>;           // FlagStore.snapshot(): save- and day-scope keys ≠ def, plus orphans (14 §7)
  dex: { seen: string[]; caught: string[] };  // species ids; caught ⊆ seen
  party: AdvMon[];                            // 0-6; 0 only while !has.partner (04 S04)
  boxes: (AdvMon | null)[][];                 // BOX_COUNT × 30 slots; nulls keep the player's layout (names: ui.boxNames)
  bag: Record<string, number>;                // item id → 1..ItemDef.max (15 §1)
  bagUi?: BagUi; repel?: { id: string; left: number };   // 15 §7 AdvSaveV1Items
  unlocks: { cpu: string[]; arenas: string[] };          // Battle vs CPU additions (01 §7.2, 05 §1.5)
  hof?: { day: number; party: { species: string; level: number }[] }[];   // 05 §3.4; ≤ 20, oldest dropped
  wild?: { elders: Record<string, { state: 'live' | 'down' | 'caught'; day: number }>; tally: Record<string, number> };   // 08
  pending?: GrowEvent[];                      // 09: unresolved result pages, each with the mon's uid
  f: { events: { k: string; t: number }[] };  // follower moods (02 §11): the 2D ring of 10 (ADVF.EV_KEEP)
  // Owned by later sections (D13). Optional, so none bumps v (§6.1); §2.2 gives each one's default.
  seen?: Record<string, number>;              // 13 §6.1: script id → runs that reached `end`; scripts read it as seen.<id>
  ui?: AdvUiSave;                             // 16 §15: map, pins, tracking, title, box names, menu memory
  link?: LinkSave;                            // 22 §8: Link identity, friends, blocks, open trades
  dev?: { n: number; first: string; cmds: string[] };   // 25 §6.4: mutating console commands run; ISO time of the first; the newest 20
  oath?: OathSave;                            // 27 §6.4, §7: the Walker's Oath
  assist?: Record<string, number>;            // 27 §6.3: trainer or beat id → losses since its last win
}
export type AdvSave = AdvSaveV1;

export type Track = 'quest' | `pin:${number}` | `elder:${string}`;   // 16 §15
export interface AdvUiSave {                  // 16 §15, with 17 §7's map pin folded in
  visited: string[];                          // MapDef ids in first-visit order (26 §8's Every Road reads it)
  pins: { id: number; x: number; z: number; label: string }[];   // region metres; ≤ UI.PINS (5); label ≤ 12 chars
  track: Track;                               // 'pin:<id>' also drives 17 §6.1's pillar, minimap arrow and flight bearing (was 17's nav.pin)
  title: string;                              // title id: 16 §8's Walker, Keeper of the Fire Ring, Champion, plus 26 §8's feat titles
  boxNames: string[];                         // one per box, ≤ 12 chars; '' shows 'Box N' (was 21's top-level boxNames)
  dex: { order: 'regional' | 'national' | 'name'; show: 'all' | 'caught' | 'seen' };
  last: { pause: number; party: number; box: number; dex: string; zoom: 1 | 2 | 3 };   // menu cursors
}
export const UI_DEFAULT: AdvUiSave = { visited: [], pins: [], track: 'quest', title: 'walker', boxNames: [],
  dex: { order: 'regional', show: 'all' }, last: { pause: 0, party: 0, box: 0, dex: '', zoom: 1 } };
export interface LinkSave {                   // 22 §8
  tid: string;                                // 16 hex, apart from jid: the Link identity that friends and blocks key on
  friends: { tid: string; name: string; last: string; trades: number; duels: [won: number, lost: number] }[];   // ≤ 32, newest first
  blocked: string[];                          // tids, ≤ 64
  journal: TradeRecord[];                     // 22 §3.2: ≤ 8 open trades; get is the incoming AdvMon
  stats: { trades: number; gifts: number; duels: number; wins: number };
}
export interface OathSave {                   // 27 §7
  since: string; dupes: boolean;              // 'YYYY-MM-DD'; the dupes clause
  maps: Record<string, 'caught' | 'fled' | 'ko' | 'escaped' | 'lost' | 'dupe'>;   // MapDef id → how its one encounter ended
  stones: (AdvMon & { rested: { map: string; day: number } })[];   // retired members, read-only in the box
  reloads: number;                            // reloads mid-fight, shown on the trainer card (27 §6.4)
  live?: { map: string; kind: 'wild' | 'trainer'; trainer?: string };   // the fight in progress (§3.4, §5)
  done?: { how: 'champ' | 'blackout' | 'abandoned'; day: number; badges: number };
}
```

17 §7's `nav?: { pin }` is not a field: a map pin is a `ui.pins` entry, and tracking it is `ui.track = 'pin:<id>'`, so the pause map, the HUD and the pillar read one value.

### 2.2 The Pokémon instance

```ts
export interface AdvMon {                     // a Team Builder set (makeMon's input) plus journey fields
  uid: number;                                // unique in the journey, never reused (save.nextUid++)
  species: string; nickname?: string;         // DEX id; ≤ 12 chars, '' or absent = the species name
  level: number; exp: number;                 // 1-100; total EXP, expFor(rate, level) <= exp < expFor(rate, level + 1)
  nature: string; ability: string;            // 'Adamant'; an ability name of the species (slot 0, 1 or H)
  item: string; moves: string[];              // held item id or ''; 1-4 move ids in legalMoves()
  hp: number; hpMax: number;                  // sim HP units, 0 = fainted; the max at the time it was written
  status: '' | 'par' | 'brn' | 'psn';         // sleep and freeze end with the fight; tox is stored as psn (09 §5.2)
  friend: number;                             // 0-255 (11 P10)
  ot: string; otId: string;                   // OT name and the jid of the journey that caught it
  ball: string;                               // ball item id
  met: { zone: string; day: number; level: number; how: 'starter' | 'catch' | 'gift' | 'trade' };
  gender?: 'M' | 'F' | ''; pid?: number;      // 11 §8
  shiny?: true; scale?: number;               // 08 §9-10
  cnt?: { walk?: number; ragefist?: number; bisharp?: number }; evo?: string; taught?: string[];   // 11 §8
  rib?: string[]; wins?: number;              // 16 §15: ribbon ids (ribbons.json); fights won while in the party
  via?: { tid: string; name: string; day: number };   // 22 §3.4: a trade arrival's sender (link tid, name) and the game day
}
```

**Stored mons** are the party, the boxes, `oath.stones` and each `link.journal[].get`. `normalise()`, `validate()` and the remaps (§6.3) treat them alike. `uid` is unique across the first three only: a journal mon is the peer's until it arrives, and then takes `nextUid` (D9).

`normalise()` (`src/adventure/core/save/normalise.ts`, **new**) repairs instead of rejecting. Every repair is logged to `fixes[]`, and dev builds show the list in the console.

| Field | Missing or invalid becomes |
|---|---|
| `uid` | The next `nextUid`. Duplicates across the party, boxes and `oath.stones` are renumbered; a journal mon keeps the peer's until it arrives |
| `species` | An unknown id is kept: the mon moves from the party to the first free box slot and shows as "Unknown Pokémon", so `makeMon` never throws |
| `level`, `exp` | Clamped to 1-100; `exp` snapped into its level's band |
| `hp`, `hpMax` | A non-finite value becomes the max. If `hpMax ≠ ADVP.max(s)`, then `hp = round(hp × max / hpMax)`, and a conscious mon keeps at least 1 |
| `moves` | Illegal or banned moves are dropped. A mon left with none gets `startMoves(species, level)` (11 §8) |
| `nature`, `ability` | Unknown values become `'Hardy'` and slot 0 |
| `item`, `ball` | An unknown id is kept but has no effect |
| `status`, `friend` | Anything else becomes `''`; `friend` is clamped to 0-255 |
| `nickname`, `name` | NFC, with control characters and `< > { }` stripped (13's markup and `{name}` tokens), ≤ 12 characters. The same cleaning applies to `ui.pins[].label`, `ui.boxNames`, `via.name` and `link.friends[].name` |
| `met` | Missing becomes `{ zone: pos.zone, day: 1, level, how: 'catch' }` |
| `rib` | Absent means none. Duplicates are dropped; an unknown ribbon id is kept and not shown (D6) |
| `wins` | Absent means 0; otherwise an integer clamped to 0-1,000,000 (22 §3.3's count range) |
| `via` | Absent on a mon this journey caught or was given. A `tid` that isn't 16 hex, or a `day` below 0, drops the field; `met` still records the trade |
| Save level | Boxes are padded to BOX_COUNT. `caught ⊆ seen` is enforced. A party with no known species, after `has.partner`, takes the first known box mon |

The optional save fields (D13) get these defaults. A field the table calls absent is left absent, so a journey that never links, cheats or takes the oath carries no `link`, `dev` or `oath`:

| Field | Absent | Present but invalid |
|---|---|---|
| `clock.rest` | Never rested, so Rest is offered (19 §1.4) | Not an integer in 1..`day`: dropped, which offers one Rest |
| `seen` | `{}`: every script counts as unseen, so a re-armed boss intro (04 §8) plays in full once | Counts become integers 1-9,999 (counting stops there); others are dropped; an unknown script id is kept (D6) |
| `ui` | `UI_DEFAULT`, with `visited` rebuilt from the MapDefs (`region.json`) of `lastHeal`, `pos.zone` and each `met.zone` on a mon whose `otId` is `jid`, so the region map and 26 §8's Every Road don't start blank | A missing or wrong-typed member takes its `UI_DEFAULT` value. `pins`: ≤ 5, finite `x` and `z`, duplicate ids renumbered. `track`: `'quest'` when it names a pin that doesn't exist or an elder 08 doesn't define. `title`: `'walker'` when unknown. `boxNames`: cleaned; `''` shows "Box N". `last`: out-of-range indexes become 0 |
| `link` | No Link yet: the Link hub creates it with a random `tid` (22 §2) | A `tid` that isn't 16 hex is rebuilt from `jid` (FNV-1a 64 of `jid + '/link'`), so `normalise()` stays deterministic. `friends` keeps the newest 32, `blocked` the first 64. Journal records are never dropped, and each `get` is a stored mon. `stats` counts become integers ≥ 0 |
| `dev` | Untainted | Never removed, here or by export and import. `n` ≥ `cmds.length`; `cmds` keeps the newest 20, each cut to 80 characters |
| `oath` | No oath. With `opt.oath` true: `{ since: made, dupes: true, maps: {}, stones: [], reloads: 0 }`. The oath runs while `opt.oath` is true and `done` is absent | `stones` are stored mons, never dropped. A `maps` value outside 27 §7's six reads as `'fled'`, so the map stays closed. `reloads` becomes an integer ≥ 0. A malformed `live` is dropped; a malformed `done` becomes `{ how: 'abandoned', day, badges }`, so an ended oath never restarts |
| `assist` | `{}` | Counts become integers 1-99; others are dropped; an unknown trainer or beat id is kept (D6) |

Only shape errors reject a record: the body isn't an object, `v` isn't an integer, `name` isn't a string, or `party`, `boxes`, `bag`, `flags`, or a present `oath.stones` or `link.journal`, has the wrong JSON type. Those hold Pokémon or story state, so the record is held (§3.2) and an older generation loads rather than anything being emptied. Any other optional field of the wrong type takes its default.

### 2.3 Place, time and playtime

```ts
export interface AdvPos {
  zone: string;                               // 02 ZoneDef id ('r01'); its MapDef comes from region.json
  x: number; y: number; z: number; yaw: number;   // zone-local metres (2 dp) and radians (3 dp)
  mode: 'foot' | 'bike' | 'surf' | 'ride'; mount?: number;   // mount = a party uid; flight saves as foot at its landing cell
}
```

Load rules, in order:
1. The zone is remapped (§6.3). An unknown zone falls back to `lastHeal`.
2. A zone with `resume: 'entry'` (a **new** `ZoneDef` field, set on gyms per 05 §8) puts the player at its `spawns.entry`.
3. The cell must suit `mode`: `surf` needs a deep cell and `skills.surf`, `bike` a bikeable one. Otherwise the player moves to the nearest valid cell by a spiral search out to 48 cells (24 m; 02's `ADVB.clamp` spiral, widened), and failing that to `spawns.heal`.
4. `y` snaps to the ground (one floor per zone, 03 §8 rule 9), the camera yaw is `pos.yaw`, and the follower appears at heel.

**`lastHeal`** is the id of a zone with a `spawns.heal` point: the Centres, plus the R02 and R08 bothies, the R07 hut, the R11 camp and the D06 rim camp. `tools/adv-check.mjs` asserts exactly one such point per zone. An unknown id falls back to `t01`.

**Clock.** A journey starts at day 1, 05:40 (§2.6). `day` starts at 1, so `beat` and `day.*` never store 0, which 14 §3.3 reads as "never". `rest` is the day of the last Rest (19 §1.4): Rest is offered again once `day > rest`, and absent means never. Weather is a function of region, day and hour alone (19 §3.2), market rotation and spawns of `(seed, zone, day, hour)`; none is stored.

**`playSec`** counts real time while `SCENE === AdventureScene` and the page is visible, menus included. It stops in `fault` and in a tab that handed over.

### 2.4 Settings: what travels with the journey

| Setting | Section | Stored | Key | Default |
|---|---|---|---|---|
| Keeper difficulty | 05 K10 | save flag | `opt.tierShift` | 0 |
| Level cap (replaces the Ring Rule: `opt.ringRule` is `dead` and reads as `paced`, 27 §7); bench EXP | 27 §6.2, 11 §1 | save flags | `opt.levelCap`, `opt.benchShare` | `paced`, true |
| Walker's Oath | 27 §6.4 | save flag, plus `oath` (§2.1) | `opt.oath`, written only by `createJourney()` (§2.6) | false |
| Day length (24, 48 or 72 min) | 01 §7.2 | save flag | `opt.dayLen` | 24 |
| Sneak throws (slice gate) | 10 C9 | save flag | `opt.sneak` | false |
| Text speed, auto-advance, blips, size, language | 13 §3.6 | STORE | `adv.text` | 13's |
| Sprint hold or toggle; sneak hold or toggle | 06, 08 | STORE | `adv.prefs.sprint`, `.sneak` | hold, toggle |
| Minimap rotation | 01 §7.2 | STORE | `adv.prefs.minimap` | rotate |
| Slower gym hazards | 05 §1.2 | STORE | `adv.prefs.slowHazards` | false |
| Catch meter; nickname prompt | 10, 11 | STORE | `adv.prefs.catchMeter`, `.nickPrompt` | true, true |
| Sensitivity, invert, volumes | today | STORE | `sens`, `invertY`, `vol` | shared with Battle |

```ts
// STORE 'adv.prefs' (new, < 300 B)
interface AdvPrefs { v: 1; sprint: 'hold' | 'toggle'; sneak: 'toggle' | 'hold'; minimap: 'rotate' | 'north'; slowHazards: boolean; catchMeter: boolean; nickPrompt: boolean }
```

### 2.5 Size

| Part | v1 worst case | Typical at the League |
|---|---|---|
| 246 `AdvMon`s (6 + 8 × 30) at ≈ 340 B; an empty slot is 5 B. `oath.stones` count inside the 246: the oath allows one wild catch per map, and ≈ 30 maps have wild tables (03 §4.2-4.3: 15 routes, 3 seaways, 10 dungeons), so an oath journey never comes near full boxes | 84 KB | 21 KB (60 mons) |
| `rib`, `wins`, `via` on those mons: `wins` on all 246, ≈ 150 ribbons (each comes from a party-time event, 16 §15), 60 traded arrivals | 9 KB | 1 KB |
| Flags (≈ 500 keys, 14 §7) | 16 KB | 12 KB |
| Dex (971 ids, twice) | 23 KB | 5 KB |
| `seen`: one count per script, and v1 has 260 (25 §4.4) | 5 KB | 3 KB |
| `link`: 32 friends, 64 blocks, 8 journal records with their mons | 9 KB | 1 KB |
| `ui` (≈ 45 visited maps, 5 pins, 8 box names), `oath` without stones, `assist` (≤ 200 trainers), `dev` (20 lines), `clock.rest` | 7 KB | 1 KB |
| `beat`, `bag`, `wild`, `hof`, `pending`, `look`, the rest | 18 KB | 8 KB |
| **Body** | **171 KB** (01 §6.6 cap: 256 KB) | **52 KB** |
| Head plus thumbnail, per record | 9 KB | 9 KB |

The D13 fields add 30 KB to the worst case, 6 KB to the typical one. A body over 256 KB logs a dev warning. Over 1 MB it isn't written: the game shows a toast and offers an export.

### 2.6 New Journey

`createJourney(slot, { name, look, rules })` builds the save in memory: `jid` and `seed` from `crypto.getRandomValues`, `sessions` and `nextUid` 1, `pos` = `t01` spawn `mill.loft` on foot (04 S01), `lastHeal: 't01'`, money 3,000 (15 E13), an empty party, bag, flags and dex (04's scripts hand out the Walker's Ring, balls and potions), BOX_COUNT empty boxes and `ui: UI_DEFAULT`. `seen`, `link`, `dev`, `assist` and `clock.rest` start absent.

- **Clock: day 1, 05:40**, 19 §1.2's start and the time of 04 S00's cold open. The clock stops in cutscenes (19 §1.2), so S00 stays at 05:40; S01's script then sets 07:00 with 14 §5.2's forward-only `clock` op, inside day 1. A 07:00 start would have no forward path to 05:40 except day 2, so the story would open on day 2: 19 §3.2's fair first day would be lost, and every day number that `day.*` resets, `beat`, rematches and 26 §7's every-7th-day Fair Day count from would be one off.
- **Rules** come from 27 §6.5's Journey rules card, shown after the name: `type JourneyRules = { tierShift: -1 | 0 | 1; levelCap: 'paced' | 'free' | 'strict'; oath: boolean }`, default `{ tierShift: 0, levelCap: 'paced', oath: false }` (Standard · Paced · Off, one input). They become `opt.tierShift`, `opt.levelCap` and `opt.oath`; `createJourney()` is `opt.oath`'s only writer (27 §6.4). With the oath on it also sets `oath = { since: made, dupes: true, maps: {}, stones: [], reloads: 0 }`.

Nothing is written until S01's `save` op (04 S01, "First autosave"), so a tab closed during the ≤ 75 s cold open leaves the slot empty, and the first record reads day 1, 07:00.

## 3. Storage

### 3.1 Backends

| Backend | Chosen when | Holds | Limits |
|---|---|---|---|
| `idb` | `indexedDB.open('pokearena3d-adv', 1)` succeeds within 4 s, and a probe put and get on `kv` pass | every cell (§3.2) | the origin's quota (large); `durability: 'strict'` where supported |
| `ls` | IDB is missing, blocked, erroring or timing out, and a localStorage probe passes | only cells `a` and `b` per slot, gzip + base64, no thumbnails | ≤ 128 KB per value; autosaves stop when a 64 KB headroom probe fails |
| `mem` | both fail (storage disabled) | the live journey only | Save becomes "Export journey (.sav)", under a banner: "This browser isn't keeping saves." |

The backend is chosen per page load (`adv.index.backend`). When `idb` works again, `init()` moves `ls` cells into IDB as newer generations, reads them back, then deletes them.

**IDB**, database version 1 (later versions only add stores; `onupgradeneeded` copies before it drops): `heads` (keyPath `key`, a `SaveHead` with its thumbnail Blob), `bodies` (keyPath `key`, `{ key, json }`) and `kv` (keyPath `k`: `device` with `persisted` and `askedPersist`, and `probe`). `onversionchange` closes the connection and shows "Reload to continue"; `onblocked` shows "Close other PokeArena 3D tabs to finish updating".

**localStorage keys**, written through `lsRaw`, never `STORE.set`: `pokearena3d.adv.c.<slot>.<a|b>` (fallback cells); `pokearena3d.adv.m.<slot>` (under `idb`, a mirror of the slot's newest record, ≤ 48 KB or skipped, at most once per 60 s except for manual saves); `pokearena3d.adv.lock.<slot>` (heartbeat, only without Web Locks). Each `ls` value is one `setItem`, so each write is atomic:

```
PA3DC1 <gen> <crc32 hex8> <len> <kind> <savedAt ms> g
<base64(gzip(UTF-8 body))>        (CompressionStream('gzip'); flag j and raw JSON where it is missing)
```

### 3.2 Records, cells and generations

```ts
// src/adventure/core/save/records.ts (new)
export type CellId = 'a' | 'b' | 'auto0' | 'auto1' | 'auto2' | 'premig' | 'trash';
export type SaveKind = 'manual' | 'auto' | 'import' | 'recovered';
export type SaveWhy = 'manual' | 'quit' | 'zone' | 'fight' | 'pages' | 'catch' | 'heal' | 'blackout' | 'shop' | 'box'
  | 'menu' | 'script' | 'timer' | 'hidden' | 'handoff' | 'device' | 'import' | 'recover';
export interface SaveHead {
  key: `${SlotId}:${CellId}`; slot: SlotId; cell: CellId;
  gen: number;                                // per slot, +1 per write; the highest valid gen is "the save"
  kind: SaveKind; why: SaveWhy; v: number; cv: number; build: string; savedAt: number;
  len: number; crc: number;                   // UTF-8 byte length and CRC-32 of bodies[key].json
  sum: AdvSlotSummary;                        // §4.3
  thumb?: Blob;                               // 160 × 90 JPEG at quality 0.7, ≈ 8 KB (02 §11)
}
```

| Cells | Written by | Rule |
|---|---|---|
| `a`, `b` | `manual`, `quit`, `import`, `recover` | The one with the lower gen, empty first. The other always holds the previous manual save |
| `auto0-2` | every other `why` | A ring: the lowest gen, empty first |
| `premig` | load | A copy of the raw newest record, made before its first migrated write. The next migration replaces it |
| `trash` | Delete | The newest valid record. Cleared when a journey is started or imported into the slot |

Continue loads the highest valid gen among `a`, `b` and `auto0-2`, then tries the mirror, then `premig`.

A record skipped at load because it failed validation (not its CRC) is **held**: no write may pick its cell this session, and Older saves lists it, so a validator bug can't destroy the newest progress. A CRC failure frees its cell.

### 3.3 Write path

Every write happens at a commit point (§5), on the tick boundary after 02's `bus.flush()`.

| Step | Thread | Budget |
|---|---|---|
| 1. `snapshot()`: `{ ...live, flags: flags.snapshot(), clock, pos: player.savePos(), playSec, look: cleanLook(STORE avatar3d), v, cv, build }` | main | ≤ 0.5 ms |
| 2. `validate()`: shapes, ranges, and `Number.isFinite` on every number. JSON writes NaN as `null`, which would reload as a fainted Pokémon at 0 HP | main | ≤ 0.5 ms |
| 3. `JSON.stringify`, `TextEncoder`, `crc32()`. A CRC equal to the last write's skips an unforced write | main | ≤ 3 ms |
| 4. Choose the cell and gen. One `readwrite` transaction over `heads` and `bodies`, `{ durability: 'strict' }` | async | ≤ 250 ms p95 |
| 5. Read the body back and compare it to the string written | async | ≤ 10 ms |
| 6. Update STORE `adv.index` and the mirror; post `{ t: 'saved', slot, gen }` on `BroadcastChannel('pa3d-adv')`; emit the bus `saved` event | main | ≤ 1 ms, plus async gzip for the mirror |

The main thread spends at most 4 ms (p95) at 171 KB, measured as the `?perf` span `save`. One write is in flight at a time; a newer request replaces the queued one, and a queued `manual` stays manual.

**Failures** (`QuotaExceededError`, a closed database, an abort, a 10 s timeout, a read-back mismatch, failed validation) keep the previous records, turn the HUD pip `foe`, and put the cause in the coral message line at most once per 60 s (quota: "Couldn't save: browser storage is full. Export your journey from Pause."). After 3 in a row, the write is also tried on `ls` if it fits, and Export gets the mint `BACK UP` pennant.

### 3.4 Read path

`open(slot)`, ≤ 60 ms at 171 KB:
1. Read the slot's heads (`IDBKeyRange.bound(slot + ':', slot + ':\uffff')`) and take cells `a`, `b` and `auto0-2`, newest gen first.
2. If the newest has `v > SAVE_V` or `cv > SAVE_CV`, the slot is `newer`: "This journey was saved by a newer version. Reload the page." [Reload]. No fallback to older gens, which would roll progress back and then outrank it.
3. Per head: read the body, check `len` and `crc`, `JSON.parse`, `upgrade()` (§6), `normalise()`, `validate()`; the first that passes wins. If it isn't the newest: "Your last save couldn't be read. Loaded the one from 14:32."
4. Nothing passes: try the mirror, then `premig`; else the slot is `damaged`, and its card offers Import, Older saves, Export raw data (heads and bodies as plain JSON, for a bug report) and Delete. Nothing is deleted automatically.
5. `sessions += 1`; flags load in 14 §7's order. An `oath.live` left by a reload mid-fight resolves before the first tick, as 27 §6.4 says: a wild fight's map closes as `fled`, a trainer re-arms, nothing retires, and `oath.reloads` goes up by 1. The next write stores the result without `live`.

### 3.5 Failures and defences

| Failure | Defence |
|---|---|
| Tab killed mid-write; bit rot; a partial value | Atomic IDB transactions and single-key `ls` writes; CRC-32 and length → the next gen |
| A bug writes a wrong state, or the validator itself is wrong | Validation before writing, older gens, held records, Older saves, Export raw data |
| Quota full; IDB corrupted or unopenable | Old records kept, error shown, `ls` attempt and mirror, export offered |
| A bad migration | The `premig` copy; fixtures (§11) |
| Storage evicted or cleared | The slot shows `missing` (index without records); the backup reminder (§7) |
| An edited `.sav`; a stale tab after a deploy; two tabs | The GCM tag; the `newer` refusal; the Web Lock (§4.2) |

## 4. Slots, tabs and screens

### 4.1 Life cycle

- **Slots.** There are 3 (01). The ADVENTURE card continues `slots[last]`, or starts a NEW JOURNEY when none exist; a prompt on it opens Journeys.
- **New Journey** takes the first empty slot, else Journeys picks one to overwrite with an armed row ("Replace Sam's journey? It can't be undone. Press again. Esc cancels.") beside an Export prompt. Overwriting deletes every cell, `trash` included. If `profileName()` still returns the default `'You'`, Profile opens first (04 S00); then 27 §6.5's Journey rules card supplies `rules` (§2.6).
- **Delete** (armed) moves the newest valid record to `trash`, deletes the other cells and sets the index slot to `null` with `trash: true`; while the slot stays empty, its row offers Restore.
- **Older saves** lists up to 7 records (`a`, `b`, `auto0-2`, `premig`, `trash`) newest first, with time, place, badges, kind and a coral `DAMAGED` pennant on a failing one. Loading one writes it at once as a `recover` manual save, so it becomes the newest gen. While the Walker's Oath runs, Older saves is hidden (27 §6.4): an older record would bring back a retired Pokémon.

### 4.2 One writer per slot

- **The lock.** `navigator.locks.request('pa3d-adv-' + slot, { ifAvailable: true }, held)` (02 §11), held until `close()` or page exit. Open, write, delete and import need it.
- **Taken.** A modal `zaInfoCard`: "This journey is open in another tab." [Play here] [Back]. Play here posts `{ t: 'takeover', slot, tab }` on `BroadcastChannel('pa3d-adv')`; the owner tab writes `why: 'handoff'` if it is at a commit point (mid-fight it keeps its last write), releases the lock and shows an opaque "Continued in another tab" screen with Return to title. The new tab waits ≤ 6 s (`AbortSignal.timeout(6000)`), then loads the newest gen.
- **Owner hung.** [Force] steals the lock (`steal: true`; the old tab's lock promise rejects and it turns read-only), or [Read-only] plays as 14 §7 says: Save shows "This save is open in another tab." and writes nothing, under a coral `READ-ONLY` pennant on the pause header.
- **No Web Locks:** a heartbeat in `adv.lock.<slot>` (`{ tab, t }` every 2 s, stale after 6 s). Other tabs refresh their ADVENTURE card on the `storage` event for `pokearena3d.adv.index`.

### 4.3 Index and screens

```ts
// STORE 'adv.index' (01 §7.3, extended): a cache of each slot's newest valid head. init() rebuilds it from the backend.
interface AdvIndex { v: 1; last: number; backend: 'idb' | 'ls' | 'mem'; slots: (AdvSlotSummary | null)[] }
interface AdvSlotSummary {
  name: string; badges: number; playSec: number; lead: string; place: string; savedAt: string; build: string;   // 01
  state: 'ok' | 'damaged' | 'newer' | 'missing'; gen: number; kind: SaveKind; jid: string;
  party: string[]; dex: [seen: number, caught: number]; champ: boolean;
  unlocks: { cpu: string[]; arenas: string[] };   // read synchronously at boot (§8)
  exported?: { at: string; playSec: number }; trash?: true;
  oath?: 'on' | 'kept'; dev?: true;               // the OATH pennant (27 §6.4) and the DEV pennant (25 §6.4)
}
```

Each slot's summary is at most 600 B. `place` is the `region.json` MapDef name of `pos.zone`, and `lead` is `party[0]?.species ?? ''`.

Screens use the `docs/ui/VISUAL-PLAN.md` kit only, with no new tokens:
- **ADVENTURE card** (za-theme `MenuScene`, 01 §7.1) reads `STORE.get('adv.index', null)`: `ok` → "CONTINUE ★3 4H 12M"; `damaged` → "JOURNEY NEEDS ATTENTION" (opens Journeys); `newer` → "RELOAD TO UPDATE".
- **Journeys** (02's `slots` overlay): `zaHeader('JOURNEYS', …, 'map-trifold')`; three `zaRow`s (name or "Empty slot", value "★3 · 4h 12m", pennant LAST, DAMAGED or UPDATE); a `zaInfoCard` for the selected slot (thumbnail at 320 × 180u or the lead's `portrait()`, party portraits, "Saved today 14:32 · autosave", Dex counts, build, an OATH pennant with the badge count or "Oath kept" (27 §6.4) and a DEV pennant (25 §6.4) when the summary says so; footer Playtime · Badges · Dex); one `zaPrimaryBar` (CONTINUE or START A NEW JOURNEY); `zaPrompts` Older saves · Export · Import · Delete (armed). A `.sav` dropped on the screen imports.
- **Pause → Save** (02's `save` overlay): Save (value "Saved 2 min ago"; a `dis` row with its reason, such as "Finish the conversation first", away from a commit point), Export journey (.sav), Save and quit, and Quit without saving (armed: "Lose 1 min of play? Press again. Esc cancels.").
- **HUD:** a 24u `ph-floppy-disk` pip on the minimap ring's lower-right edge from request to completion, at least 0.6 s; `foe` on failure.

## 5. Autosave

| `why` | When | Source |
|---|---|---|
| `zone` | First tick in a new zone, once its `onEnter` scripts end. Includes gym entry | 01 §2.2, 05 §1.1 |
| `fight` | In `result`, right after `rewards.apply()`, with unresolved pages in `pending`. Includes League court wins. Under the Walker's Oath, also forced on the tick `FieldBattle.begin()` sets `oath.live` | 09 §5.1, 05 §3.1, 27 §6.4 |
| `pages` | The result page queue empties (levels, moves, evolutions), which clears `pending` | 09, 11 |
| `catch` | A sneak catch outside a fight | 10 |
| `heal` | A Centre, a bothy, or the `heal` op | 01, 14 |
| `blackout` | After the respawn resets (forced) | 09 §6 |
| `shop`, `box`, `menu` | Closing a shop, a PC, or any menu that changed the save | 15, 11 P13 |
| `script` | The `save` op, inside a cutscene too, since it is a commit point (forced) | 04, 14 §5.3 |
| `timer` | 120 s of `full`-set ticks since the last write | 01, 02 |
| `hidden` | `visibilitychange` → hidden, at least 10 s after the last write (forced) | new |
| `handoff`, `device` | A takeover (§4.2); a lost WebGPU device, before the reload screen | 02 §13 |
| `manual`, `quit` | Pause → Save, and Save and quit. Always written, even when nothing changed, so `a`/`b` hold it | 01 |

**Thumbnails** come only with `manual`, `quit` and `zone` writes, captured on the same frame right after `view.render()`: `createImageBitmap(R.renderer.domElement, { resizeWidth: 160, resizeHeight: 90 })` → `OffscreenCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 })`. The pause overlay's `enter()` requests one and its dim starts a frame later; other writes reuse the slot's last thumbnail.

**Throttle:** unforced writes come ≥ 5 s apart; a later one waits for the 5 s mark. **Never** in `loading`, `battleIn`, `battle`, `battleOut` or `fault`; in `result` before `rewards.apply()` or `blackout` before the respawn; while a foreground thread is between commit points (14 §5.3); read-only or under `mem`; or at fight start (01 §6.6's 100 ms stall: scripts `save` before story fights, 04 §4.3, and a reload mid-fight returns to the last write, 09 §12). The one exception is an oath journey's `begin()` write, without which a reload would reopen the map's one encounter: its ≤ 4 ms of main thread fits the 100 ms stall, and its IDB work finishes during `battleIn`. The most a closed tab loses is 120 s of walking, or the fight in progress.

## 6. Versions and migrations

### 6.1 Rules

- **Freeze.** `v` is frozen at the slice's first public build; until then v1 changes in place and dev saves may be wiped (`saves.wipe()`).
- **After it**, an optional field with a default needs no bump (`normalise()` fills it, as 08, 09, 11, 13, 15, 16, 19, 22, 25 and 27 assume; D13). A rename, move, removal, or type or unit change bumps `v` and adds `MIGRATE[v - 1]` plus a fixture (§11).
- **Content ids** (species, moves, items, zones, maps, trainers, flags, skills, gyms, arenas, scripts, ribbons, titles) change only through `save-remap.json` and `cv`, never in code.
- **Reverts** keep `SAVE_V` and `SAVE_CV` at least as high as the build they replace (revert content, not counters), or that build's saves read as `newer`.

### 6.2 Code migrations

```ts
// src/adventure/core/save/migrate.ts (new): pure, tested under node
export const MIGRATE: Record<number, (o: any) => any> = {};   // MIGRATE[1] turns a v1 object into v2, and so on
export function upgrade(o: any): { save: unknown; steps: string[] } {
  if (!Number.isInteger(o?.v) || o.v < 1) throw new SaveShapeError('version');
  const steps: string[] = [];
  while (o.v < SAVE_V) { o = MIGRATE[o.v](o); steps.push('v' + o.v); }
  for (const r of REMAP) if (r.cv > (o.cv ?? 1)) steps.push(applyRemap(o, r));   // §6.3, in file order
  o.cv = SAVE_CV; return { save: o, steps };
}
```

### 6.3 Content remaps

```json
// src/data/adventure/save-remap.json (new). Ordered; SAVE_CV equals the highest cv in it (checked)
[ { "cv": 2, "kind": "zone", "from": "d01", "to": "d01a" },
  { "cv": 3, "kind": "item", "from": "ringtoken", "to": "k_ringtoken" },
  { "cv": 3, "kind": "flag", "from": "rv.count", "to": "rv.n" } ]
```

| `kind` | Rewrites | `to: null` (retired) |
|---|---|---|
| `species` | every stored mon (§2.2), dex, `evo`, `hof`, `wild.tally`, `pending` | The mon stays, shown as unknown |
| `move` | `moves`, `taught` of every stored mon | Dropped; a mon left with none gets `startMoves()` |
| `item` | bag (counts merged and capped), every stored mon's `item` and `ball`, `bagUi`, `repel` | Refunded to `money` at its sell price |
| `zone`, `map` | Zones: `pos.zone`, `lastHeal`, `met.zone`. Maps: `ui.visited`, `oath.maps` keys, `oath.live.map`, `stones[].rested.map` | `pos` falls back to `lastHeal`; `met.zone`, `rested.map` and `oath.maps` keys are kept; a `ui.visited` entry is dropped |
| `trainer` | `beat`, `unlocks.cpu`, `assist` keys, `oath.live.trainer`, and the `met.*` and `rm.*` flag keys | The entry is dropped |
| `flag` | `flags` keys (replaces 14's `flag-renames.json`) | Kept as an orphan for two more `v` (14 `dead`) |
| `skill`, `gym`, `arena` | `skills`; `badges` and the `gNN.*` flags; `unlocks.arenas` | Dropped |
| `script`, `ribbon`, `title` | `seen` keys; every stored mon's `rib`; `ui.title` | Dropped; dropped; `'walker'` |

Rows apply only when `cv > save.cv`, and applying the whole file twice is a no-op.

## 7. The `.sav` file

```
PA3D-ADV1
<base64( salt 16 | iv 12 | AES-256-GCM( UTF-8 JSON of SavFile ) )>
```

```ts
interface SavFile { file: 'pa3d-adv'; fv: 1; exportedAt: string; build: string; save: AdvSave }   // fv: file format, apart from v
```

- **Key.** PBKDF2-SHA256(secret, salt, 100,000) → AES-256-GCM, as the 2D `ADVS.key()`, with `ADVC` when `crypto.subtle` is missing. The secret is a new constant (`crypto.randomUUID()` once, at implementation) that never changes; changing it would need an `fv` bump that keeps the old one for reading. It sits in public code, so the GCM tag only rejects edited and damaged files: it isn't security, and nothing online trusts a save (online parties are Team Builder snapshots, 01 §7.2).
- **Name** `cirra-<name>-<yyyy-mm-dd>.sav` (`[a-z0-9]`, else `trainer`); about 1.33 × the body, ≤ 230 KB.
- **Export** (Pause after a manual save, or Journeys): the newest valid record, normalised, through a `Blob` and `<a download>` (URL revoked after 10 s); `exported` goes into the summary.
- **Import** (Journeys → Import, or a drop): text ≤ 2 MB → `ADVS.open()` → `file`, `fv` → `v` and `cv` not newer, `region` matches → `upgrade()`, `normalise()`, `validate()` → a preview `zaInfoCard` (name, badges, playtime, lead, place, saved date) → written as `import` into `a`/`b` of an empty slot, or of a used one after an armed overwrite. A `jid` shared with another slot is allowed; the card says "Same journey as slot 2 (saved 35 min later)".
- **Errors** (coral message line): `KENORA-SAV1` → "That's a PokeArena 2D save. Journeys can't move between the games."; other magic → "That is not a PokeArena 3D journey file."; a tag failure → "This file was edited or damaged, so it can't be loaded."; newer → "Saved by a newer version. Reload the page first."; another region → "This journey is from another region."
- **Backup reminder:** a mint `BACK UP` pennant on Export (Pause and Journeys) after ≥ 2 h of new playtime and 7 days since the last export (30 if `navigator.storage.persisted()`); no pop-up. `navigator.storage.persist()` is asked once, after a new journey's first write; the answer goes to `kv`.

## 8. Beside `STORE` and the other modes

| Key (`pokearena3d.` + …) | Owner | Adventure use |
|---|---|---|
| `playerName` | Profile | Copied to `save.name` at New Journey only; a later rename changes Profile, not the OT |
| `avatar3d` (`trainer3d`) | customiser §11 | The live look, snapshotted into `save.look`; when empty (an import on a new machine), the save's look is written to it once |
| `teams` | Team Builder | "Copy party to Team Builder" (Pause → Party) appends `{ name, mons, from: { adv: slot, at } }` (01 §7.3) with `saveTeams()` and reads `savedTeams()` back; failure: "Couldn't copy: storage is full" |
| `vol`, `sens`, `invertY` / `setup`, `online`, `playerAvatar` | Settings / others | Shared / not used |
| `adv.index`, `adv.prefs`, `adv.text` (13) | 21, 13 | Through `STORE`: small, rebuildable or defaultable |
| `adv.c.*`, `adv.m.*`, `adv.lock.*` | 21 | Through `lsRaw` (§3.1) |

- **`lsRaw`** (`src/adventure/core/save/backend-ls.ts`): `set(k, s)` returns the caught error, then `getItem(k)` must equal `s`. Each mirror or fallback write is followed by a 64 KB headroom probe (`adv.probe`, removed at once); if it fails, the mirrors go first, because `STORE.set` swallows quota errors and Team Builder's `teams` must keep room.
- **Boot.** With an `adv.index` present, the stub (02 §2) runs `SaveStore.init()` in `requestIdleCallback` (a stale card is corrected within ~100 ms). If any slot lists `unlocks`, it imports a small chunk of rematch teams and appends their union to `TRAINERS` and `ARENAS` (05 §1.5). Without an index nothing runs, so Battle and Online players download nothing (02 A10). Online never reads a save.

## 9. API

```ts
// src/adventure/core/save/store.ts (new): replaces 02 §11's SaveStore
export interface SaveStore {
  readonly backend: 'idb' | 'ls' | 'mem'; readonly readOnly: boolean;
  init(): Promise<void>; index(): AdvIndex;
  create(slot: SlotId, o: { name: string; look: Look; rules?: JourneyRules }): Promise<AdvSave>;   // takes the lock; rules: §2.6
  open(slot: SlotId, cell?: CellId): Promise<Opened | { problem: 'empty' | 'damaged' | 'newer' | 'missing' | 'locked' }>;
  records(slot: SlotId): Promise<{ head: SaveHead; ok: boolean; why?: string }[]>;
  request(why: SaveWhy): void;                                      // autosave at the next commit point
  saveNow(why: 'manual' | 'quit' | 'script' | 'blackout' | 'hidden' | 'handoff' | 'device' | 'fight'): Promise<WriteResult>;   // 'fight': the oath's begin() write (§5)
  remove(slot: SlotId): Promise<void>; restore(slot: SlotId): Promise<void>;
  exportSav(slot: SlotId): Promise<{ name: string; blob: Blob }>;
  readSav(f: File): Promise<{ save: AdvSave; sum: AdvSlotSummary } | { err: string }>;
  importSav(slot: SlotId, save: AdvSave, overwrite: boolean): Promise<WriteResult>;
  close(): Promise<void>;                                            // releases the lock
}
type Opened = { save: AdvSave; head: SaveHead; fixes: string[]; fellBack: boolean };
type WriteResult = { ok: true; gen: number; cell: CellId; ms: number; bytes: number }
  | { ok: false; err: 'quota' | 'closed' | 'timeout' | 'verify' | 'invalid' | 'readonly' | 'size'; msg: string };
```

**Files** in `src/adventure/core/save/` **new**, replacing 02's `core/save.ts` and `core/idb.ts`: `schema`, `normalise`, `validate`, `migrate`, `crc32`, `records`, `backend-idb`, `backend-ls`, `backend-mem`, `store`, `autosave`, `lock`, `savfile` (wraps `window.ADVS`) and `thumb`. Only `backend-idb`, `backend-ls`, `lock` and `thumb` touch the DOM.

**Live state.** `AdventureScene.save` (02 §3) is the live `AdvSave`, mutated in place by the systems. FlagStore, the clock, the player and the playtime counter own their parts until `snapshot()` gathers them.

## 10. Changes to existing code and earlier sections

**Files that exist today**

| File | Change |
|---|---|
| `vite.config.ts` | `define: { __BUILD__: JSON.stringify(id) }`, where `id` is the first 8 characters of `process.env.GITHUB_SHA` (set in the Actions run of `.github/workflows/pages.yml`, which needs no change), else of `git rev-parse HEAD`, else `'dev'` |
| `src/game/globals.d.ts` | Declare `__BUILD__`, `ADVS` (`seal(o, soft?)`, `open(text, soft?)`), `profileName`, `savedTeams`, `saveTeams`, `TRAINERS` and `ARENAS` |
| `public/ui/za-theme.js` | The ADVENTURE card states of §4.3, read from `adv.index`. `ZI.preload` gains `ph-floppy-disk`, `ph-download-simple`, `ph-upload-simple` and `ph-warning-circle`; `ZA_DESC` gains Journeys, Export and Import |
| `tools/src/icons-src/build-icons.mjs` | The Phosphor list gains those four glyphs |
| `.gitignore` | `!tools/fixtures/` (save fixtures, with no local paths) and 02's `!tools/adv-check.mjs` |
| `public/ui/core.js` (`STORE`), `ui.js`, `touch.js`, `online.js`, `tools/import-ui.mjs` | None |

**Designs not yet built**

| Design | Change |
|---|---|
| 01 §6.6, §7.3 | `AdvSaveV1` gains `cv`, `jid`, `seed`, `sessions`, `nextUid`, `look` and D13's optional fields; `boxes` are fixed 30-slot arrays with nulls; `lastHeal` names a zone with `spawns.heal`; `AdvSlotSummary` gains §4.3's fields; no `adv.slot0-2` keys (02 A11). The worst-case v1 body is ≈ 171 KB with D13's fields (§2.5), not 141 KB, under the same 256 KB cap |
| 01 §6.7, 02 §11, 14 §7 | Two tabs: Web Lock with takeover (§4.2); heartbeat only without Web Locks |
| 02 §2, §11 | `core/save/` (§9) replaces `core/save.ts` and `core/idb.ts`; stores `heads`, `bodies`, `kv` and §3.2's cells replace `slots` |
| 02 §8 | `saved` gains `gen`, `why`; new `{ t: 'saveFail'; err: WriteResult['err'] }` |
| 02 §9 `ZoneDef` | `resume?: 'here' \| 'entry'`; reserved `spawns` keys `heal`, `entry` |
| 02 §13 | Console `saves.list`, `.dump <slot>`, `.corrupt <slot> <cell>`, `.fixture <name> <slot>`, `.selftest`, `.wipe`; `?saveBackend=ls\|mem` |
| 02 §14 item 17 (`tools/import-adv.mjs`) | `public/adv/savefile.js` patches: `MAGIC` → `'PA3D-ADV1'`, `SECRET` → the new constant, `open()` returns `JSON.parse(...)` without `this.check`, PokeArena 3D messages; drop `fresh`, `check`, `towns`, `town`, `door`, `front`, `atDoor`, `inTown`, `fileName` and the trailing `ADV.scaleWorld()`; keep `ADVC`, `b64`, `unb64`, `key`, `seal`, `open` byte for byte |
| 09 §9 | `GrowEvent` gains `uid` (replay maps it to the party index; a missing `uid` drops the event) |
| 10 | `opt.catchMeter` → `adv.prefs.catchMeter` |
| 11 §6, §8 | `createMon(save, …)` sets `uid`, `otId`, `hpMax`; nicknames compare `otId` with `save.jid`, not names |
| 14 §7, Q8 | Flag renames move to `save-remap.json`; `opt.tierShift` stays a save flag |
| 05 §4 | `hof` keeps ≤ 20 entries |
| 13 §10 | `seen` as specified; at v1's 260 scripts (25 §4.4) it reaches ≈ 5 KB, not 2 KB |
| 14 §5.2 | A `clock` op to the current time moves zero minutes, so S00's 05:40 on a new journey (§2.6) stays in day 1 |
| 16 §7, §9, §15 | `AdvUiSave` is in §2.1 with §2.2's defaults; `boxNames` lives only there; the tracked pin also serves 17's pillar |
| 17 §6.1, §7 | No `nav`: a map pin is a `ui.pins` entry (16 §7's point pin, not a place id), and the pillar, minimap arrow and flight bearing follow `ui.track = 'pin:<id>'` |
| 22 §3.4, §8 | `link` is created at the first Link, not at New Journey or on read: most journeys never link, and `normalise()` stays deterministic for fixtures. A trade arrival takes `save.nextUid` (D9) |
| 25 §6.4 | `dev.cmds` keeps the newest 20 lines of ≤ 80 characters; `normalise()`, export and import never remove `dev`; the summary's `dev` shows the DEV pennant |
| 27 §6.3-§6.5, §7; 11 §10 | `oath` and `assist` are in §2.1; `createJourney()` takes the Journey rules (§2.6); an oath journey forces a `fight` write at `begin()` (§5); Older saves is hidden while the oath runs (§4.1); the summary's `oath` shows the OATH pennant; `opt.levelCap` replaces `opt.ringRule` in §2.4 |

## 11. Checks (`tools/adv-check.mjs`, save pass)

The pass runs on `backend-mem` with fault injection and the fixtures in `tools/fixtures/adv-saves/`:
- `slice-start` (S01's first write) and `slice-end`;
- `v1-full`: 8 full boxes, 500 flags, 971 species seen, and every D13 field filled to its cap: `clock.rest`; `seen` for all 260 v1 scripts; `ui` with every v1 map visited, 5 pins (one tracked), 8 box names and a non-default title, dex view and cursors; 32 friends, 64 blocks and 8 journal records; a 20-line `dev`; 200 `assist` rows; `wins` on every mon, 150 ribbons and 60 `via`;
- `v1-bare`: a mid-game journey with every D13 field absent;
- `v1-oath`: an oath run with 12 stones, a `dupe` map and a wild `oath.live`;
- one per future `v`.

1. **Round trip:** `createJourney` → write → open gives an equal save; `normalise()` is idempotent. A new journey reads day 1, 05:40, and `slice-start` reads day 1, 07:00: S01's forward-only `clock` stayed in day 1.
2. **Fixtures** upgrade to `SAVE_V` / `SAVE_CV`, validate and match their golden output; `save-remap.json` applied twice equals once. `v1-bare` gains exactly §2.2's defaults: `ui` from `UI_DEFAULT` with `visited` rebuilt, `seen` and `assist` empty, no `clock.rest`, `link`, `dev` or `oath`, and no `rib`, `wins` or `via`; with `opt.oath` set it gains the empty `oath`. `v1-oath` opens with its map `fled`, `reloads` + 1 and no new stone (§3.4).
3. **Unknown data:** an unknown species, item, flag and field survive a load and a write, in `oath.stones` and a `link.journal[].get` too, as do an unknown ribbon, script id and `assist` id.
4. **Size and speed:** `v1-full` ≤ 256 KB (§2.5 estimates 171 KB); the write path ≤ 4 ms of main thread on the reference PC (`?perf`), ≤ 15 ms under node as a smoke bound.
5. **Corruption:** 1,000 random byte flips in the newest body, or a truncated `ls` value, each load the previous gen.
6. **Double buffer:** a manual save survives 3 autosaves; two manual saves keep both `a` and `b`.
7. **Quota** halfway through a write: old records intact, `err: 'quota'`.
8. **Newer:** a newest record at `v` + 1 opens as `newer`, with no fallback.
9. **Held:** a record failing only validation keeps its cell through the next 5 writes.
10. **Values:** non-finite numbers are caught before `JSON.stringify`; the party is empty only while `!has.partner`; `uid`s are unique across the party, boxes and `oath.stones`; `caught ⊆ seen`; `tmp.*` is never saved, `day.*`, `opt.*` and orphans are; `ui.track` names a pin that exists, else reads `'quest'`; `dev` survives `normalise()`, export and import.
11. **Ported 2D cases:** soft and hard crypto cross-decrypt both ways; a change to any character is rejected; foreign and 2D files are rejected; the file name format holds.
12. **Browser:** `saves.selftest()` in the hidden pane: IDB write, read-back and delete, a BroadcastChannel echo, a Web Lock acquired and stolen.

## 12. Edge cases

- **Before the partner:** a party of 0 is valid until `has.partner`; the card's `lead` is `''` and its art shows the avatar alone.
- **A whole party fainted with `has.partner` set** (shouldn't exist: nothing saves between a loss and the blackout write): the load heals it at `lastHeal` without the money loss.
- **Mixed builds:** if the new build takes over, the stale tab's handoff write is migrated; if the stale build takes over, the newest record reads as `newer` and is refused.
- **Storage gone:** "Clear site data" for github.io wipes every Pages site of the owner at once; Safari may delete script-written storage after 7 days without a visit unless the site is installed; a private window keeps it until it closes. The backup reminder is for these.
- **Iframe embeds** partition storage, so saves made there don't show at the direct URL; export and import move them.
- **Clock skew or daylight saving:** `gen` orders records; `savedAt` is display only.
- **Pending evolution on a boxed Pokémon:** keyed by `uid`; it plays when the Pokémon rejoins the party (11 §12).
- **The same journey in two slots** is allowed; the copies evolve independently.

## Assumptions

1. Web Locks, BroadcastChannel, `CompressionStream`, `AbortSignal.timeout` and IDB `durability` exist in desktop Chrome and Edge (01 assumption 4); elsewhere §3-§4's fallbacks apply.
2. 02's FSM, bus, ticks and `ZoneDef`, 14's FlagStore and commit points, and 09's result order are built as designed.
3. The customiser delivers `Look`, `cleanLook()` and STORE `avatar3d` (`docs/customiser/architecture.md` §8.2, §11).
4. `tools/import-adv.mjs` keeps `adv-save.js`'s crypto code unchanged, so the 2D cross-tests still apply.
5. The HUD section keeps the minimap ring top left (01 §4), with room for the save pip; its default rotation is `rotate`.
6. Gzip shrinks a body to about a fifth (repeated JSON keys); the 48 KB mirror cap assumes it (171 KB → ≈ 34 KB gzipped, ≈ 46 KB in base64).
7. No service worker caches the app, so a reload fetches the newest build; GitHub Pages' ~10-minute cache is what makes stale tabs possible.

## Open questions

1. Keep local autosave plus `.sav` export (01 Q7's recommendation, used here), or the 2D game's rule of manual `.sav` files only? The `mem` backend with export is exactly that mode, so it could also be a Settings choice.
2. Three slots, or five? The index and the Journeys list take five with no layout change.
3. Should each journey have its own trainer look, instead of one Profile look for all of them (01 §7.2)?
4. Should the `BACK UP` reminder exist at all, and is 7 days the right threshold?
5. Should Continue load the newest save of either kind (as here), or the newest manual save, with autosaves offered under Older saves?
6. Should a 2D PokeArena party be importable as a starting box? This section refuses 2D files.
7. Pickup flags: 14's `got.<zone>.<n>` or 15's `pk.<zone>.<id>`? One family should win before the freeze.
