# Adventure mode, section 14: Event scripting, flags and quests

Section 14 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836, revised the same day after the cross-section review: the machinery that 04's beats, 05's gyms and all town talk run on, with three complete beat scripts. "01" to "29" cite those sections; **new** marks names that do not exist yet.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| E1 | Script model | JSON op lists (02 §12) in `.jsonc` files, compiled at load to a flat program, run by a coroutine VM in the 60 Hz tick | Statically checkable (04 §7) and deterministic in the fixed tick (§1) |
| E2 | Control flow | Block `if` and `choice` compile to jumps; 02's `label` / `goto` stay | Readable branches, no parser |
| E3 | Truth | All persistent state is flags plus the rest of 01's `AdvSaveV1` (badges, `beat`, bag, party, money, position). NPC placement, props, gates, weather and quests are functions of flags | A reload rebuilds the world exactly; no script state is saved (02) |
| E4 | Quests | Derived from flags (first stage whose `when` holds), never stored | Cannot drift |
| E5 | Atomicity | Ops run in **segments** between blocking ops; a reward shares a segment with its guard flag; a fault undoes the thread to its last commit point | A reload can repeat a fight, never a reward |
| E6 | Step triggers | Fire on the rising edge of `inside && when` | A save made inside a box still fires its beat |
| E7 | Travel | `warp` is fade-covered staging inside one map (≤ 120 m); travel stays on foot; `goto` stays in the dev console | Cutscenes need marks; "nothing teleports" (02 §12) is a travel rule |
| E8 | Validation | `tools/adv-check.mjs` runs the real VM under node, exploring every `ask` and fight outcome | Checks behaviour, not only shape |
| E9 | Types | `FlagDef` rows generate TS types and a JSON Schema; a per-id family is one row expanded over its owner's id set (§3.1) | One typed key set for TS and JSON; a mistyped id fails to compile |
| E10 | Interactables | One list, `ZoneDef.uses`, whose rows are 06 §5's `Interactable` (kind `object`); `use` triggers key on a row's `id`; a row's own `when` + `script` is its default action (§4.1) | One selection rule and one prompt for people and objects (06 §5); a sign needs no trigger file |

Deliberate differences from earlier sections: E7 (02 §12 has no `warp`), the `when` fixes to 04's S04, S06 and S08 (§4.4), the checkpoint flag `b3.pask` (§10.3), and `.jsonc` script files (04 §4.3 used `.json`).

## 1. Scripting model

| Criterion | TS async functions | JSON op lists (chosen) | Tiny text language |
|---|---|---|---|
| 04 §7 checks (flags, rewards, idle, box budgets) | Needs an AST walker over closures and loops | Direct: ops are data | Direct, after parsing |
| Determinism (02 A7) | Promises resolve outside the tick | Steps inside the tick | As JSON |
| Abort, skip, rollback | A cancel token through every `await` | The VM owns the program counter | As JSON |
| Hot reload (02 §13) | HMR cannot swap a running call | Recompile, restart from entry | As JSON |
| Authoring | Best | Verbose; schema completion and block forms help | Most readable |
| Verdict | Op handlers, systems, sim side scripts only | **Chosen** | Deferred; could compile to the same JSON |

Per-frame behaviour stays TS: sim side scripts such as 04's `SIDE_SCRIPTS.meowth` drive `side.intent` inside `updateBattle()` (`public/sim/battle.js` line 1436, `if (s.script) s.script(s, dt)`), and gym hazards (05 §1.2) and NPC steering are TS systems. Event scripts only read their state, through virtual keys (§3.3).

## 2. Runtime

```
src/adventure/script/   new; erasable TS only (no enums), so node runs it with type stripping (02 §2)
  types.ts  flags.ts  flags.gen.ts (generated)  expr.ts  load.ts (JSONC → flat Instr[])  vm.ts  ops.ts (OP_SPECS)
  dispatch.ts (triggers, arbitration, queue, prewarm)  host.ts (ScriptHost: the only file that touches world, UI, camera, FieldBattle, SaveStore)
src/adventure/story/quests.ts   QuestBook (replaces 04's objective.ts)
src/adventure/dev/inspect.ts    F9 Story and Scripts tabs
```

```ts
interface OpSpec {
  name: string; args: ArgKind[]; min: number; blocks: boolean | 'go'; skip: 'run' | 'jump' | 'drop' | 'stop';
  reward?: true; idem?: true; modes: ('talk' | 'cut' | 'bg')[];
  run(t: Thread, a: unknown[], h: ScriptHost): Waiter | void;
}
type ArgKind = 'actor' | 'spot' | 'shot' | 'key' | 'expr' | 'label' | 'text' | 'trainer' | 'boss' | 'item' | 'species' | 'skill' | 'track' | 'num' | 'value' | 'ops' | 'opts';
```

**Order.** Step triggers are tested at the end of tick N (02 §7's "triggers, zone tracker"); bus events (`flag`, `heal`, `battle:end`, `catch`, `quest`) reach `dispatch.ts` at that tick's flush; new threads first step in tick N+1, one tick (16.7 ms) later.

**Budgets** (inside 02 §5.3's 1.5 ms tick): dispatcher, VM and watchers ≤ 0.25 ms per tick on average, ≤ 1 ms when one flag restages a town; compile ≤ 2 ms per zone; 1 foreground and ≤ 8 background threads; ≤ 64 ops per thread per tick (02).

## 3. Flags and variables

### 3.1 Namespaces

Every flag family, with the section that owns its meaning. Systems write through `FlagStore.set(k, v, { sys })`, scripts through `set`, `add` and `unset`.

| Family | Type | Scope | Owner | Writer | Ids (`of`) · example |
|---|---|---|---|---|---|
| Story keys | per row | save | 04 §5 | scripts | `story.json` rows, `'claims'`, `'rivals'` · `has.partner`, `rv.n`, `cl.c03`, `works.sluices`, `champ` |
| `gNN.*`, `lg.*` | per row | save | 05 §4 | gym scripts, `hazards.ts` | `'gyms'` for the `g{id}.*` rows · `g04.course`, `lg.won` |
| `trig.<trigger>` | bool | save | 14 §4.1 | VM, when a `once` run ends normally | `'once'`: triggers with `once` · `trig.d01a.l3` |
| `met.<npc>` | bool | save | 14 §4.1, 12 §2.2 | plain talkers, `lib.trainer` | `'npcs'`: `ZoneNpc` ids · `met.t01.angler` |
| `tries.<trigger>` | num | save | 14 §5.3 | VM, on a lost fight | `'fights'`: triggers whose script can lose a fight · `tries.beat.s08` |
| `ui.q.<quest>` | num: last stage index seen | save | 14 §6 | quest log | `'quests'`: `quests.json` |
| `rm.<trainer>` | num: badges held at the last win | save | 12 §2.4 | `FieldBattle.end()` | `'rematch'`: trainers with `rematch: 'badge'` |
| `pk.<zone>.<id>` | bool | save | 15 §7 | `lib.pickup` | `'pickups'`: `ZoneDef.pickups` · `pk.r01.weir` |
| `bush.<zone>.<id>` | num: game day picked | save | 15 §7 | the berry pick (`world/pickups.ts`) | `'bushes'`: `ZoneDef.bushes` |
| `bt.<i>` | num: game day of the swap | save | 15 §4.3 | `svc.shop`'s barter | `'barter'`: the stall's swap rows |
| `cut.<zone>.<id>`, `smash.<zone>.<id>` | bool | save | 17 §3.1 | 17 §4.3's Cut and Break | `'brambles'`, `'rocks'`: the gate blockers |
| `pz.<puzzle>` | bool | save | 17 §5.1 | `puzzles.ts`, on solve | `'puzzles'`: `ZoneDef.puzzles` |
| `seen.heal.<map>` | bool | save | 17 §6.3, option B only | a global `heal` trigger | `'heals'`: maps with a heal point |
| `gift.<id>` | bool | save | 22 §5.2 | the Ringpost script only | `'gifts'`: `gifts.json` |
| `sq.<nn>`; extras `sq.<nn>.best`, `.t0`, `.sp`, `.n` | num 0-9 (0 untouched, 1-8 stage, 9 done); extras per row | save | 26 §2.1 | the quest's scripts | `'side'`: `side.json`, extras from `SideMeta.extras` |
| `ws.<n>`, `lp.<n>`, `stk.<site>`, `rel.<n>`, `tp.<n>` | bool | save | 26 §4.1-§4.5 | a Waystone's `uses` row, a page pickup, a `take`, the reservoir snag, an `enter` trigger | `'waystones'` (40), `'pages'` (24), `'bundles'` (9), `'relics'` (8), `'trigpoints'` (12) |
| `dx.claimed` | num 0-9 | save | 26 §5 | Imogen's talk script | one row |
| `xc.*` | per row (26 §6.2's table) | save | 26 §6.2 | `side/exchange.ts`, the bench scripts | one row each · `xc.run`, `xc.tally`, `xc.best.open` |
| `ft.<feat>` | num: game day earned | save | 26 §8 | `side/feats.ts` | `'feats'`: `feats.json` |
| `stat.<k>` | num | save | 26 §8 | `side/stats.ts` | one row each · `stat.dodge`, `stat.m` |
| `day.<id>`, `day.rq.<i>`, `day.fair.<i>` | bool | day | 14; 26 §6.3, §7 | scripts, the Warden board, Fair Day trainers | `'requests'`, `'fair'` · `day.moray_rk` (03 SP1's daily Ring Keeper) |
| `tmp.*` | any | memory | 14 | scripts | `tmp.pick`, `tmp.knocks` (05) |
| `opt.*` | per row | save | 21 D8; keys from 05 K10, 27 §6.2 and §6.4, 28 §11, 11 §1, 01 §7.2, 10 C9 | Settings rows (28 §2); `createJourney()` alone writes `opt.oath` | `opt.tierShift`, `opt.levelCap`, `opt.oath`, `opt.retry` |

**Declaring.** A per-id family is one `FlagDef` row whose key holds `{id}` and whose `of` names the id set in the last column (§3.2). `tools/adv-gen.mjs` expands it, so `FlagTypes` lists every concrete key and a mistyped id fails to compile. This section's `flags.ts` ships the rows for `trig`, `met`, `tries`, `ui.q`, `rm`, `pk`, `bush`, `bt`, `cut`, `smash`, `pz`, `seen.heal` and `gift`: 12, 17 and 22 ask for theirs, and 15's pickup, bush and barter keys sit with them. 04, 05 and 26 write their own rows. Any other key needs a `FlagDef` row. `day.*` keys reset when `save.clock.day` advances, once no foreground thread runs.

Pickups use 15's `pk.<zone>.<id>`, replacing this section's earlier `got.<zone>.<n>`: 15 owns `PickupDef`, and an id survives a reorder where an index does not (answers 21 Q7).

### 3.2 FlagDef and FlagStore

```ts
interface FlagDef {                       // 04 §5, extended
  key: string; type: 'bool' | 'num' | 'str'; def: FlagValue; doc: string;
  scope?: 'save' | 'day' | 'tmp';         // 'tmp' exactly when the key starts with 'tmp.'
  enum?: string[];                        // 'rv.1': ['', 'won', 'lost', 'skip']
  min?: number; max?: number;             // 'cl.c03': 0..2
  bits?: string[];                        // 'lg.won': ['W', 'N', 'E', 'S']
  of?: IdSet;                             // 'g{id}.course' over 'gyms' → g01.course … g08.course
  dead?: true;                            // retired: loads, never written
}
type IdSet = 'gyms' | 'claims' | 'rivals' | 'once' | 'npcs' | 'fights' | 'quests' | 'rematch' | 'pickups' | 'bushes' | 'barter'
  | 'brambles' | 'rocks' | 'puzzles' | 'heals' | 'gifts' | 'side' | 'waystones' | 'pages' | 'bundles' | 'relics' | 'trigpoints'
  | 'feats' | 'requests' | 'fair';       // §3.1's last column: each names the table whose ids it lists ('<zone>.<id>' for zone rows)
class FlagStore {
  get<K extends FlagKey>(k: K): FlagTypes[K];
  set<K extends FlagKey>(k: K, v: FlagTypes[K], by: Writer): boolean;   // false if unchanged; emits 02's { t: 'flag' }
  add(k: NumFlagKey, d: number, by: Writer): number;                  // clamped
  reset(k: FlagKey, by: Writer): void;  keys(pattern: string): FlagKey[];
  watch(deps: readonly string[], fn: () => void): () => void;         // runs after the bus flush
  snapshot(): Record<string, FlagValue>;                              // save-scope keys ≠ def
  load(saved: Record<string, FlagValue>): { orphans: string[]; bad: string[] };
  readonly log: { tick: number; k: string; from: FlagValue; to: FlagValue; by: Writer }[];   // ring of 256
}
type Writer = { script: string; line: number } | { sys: string } | { dev: true };
```

A bad type, enum or range throws in dev and is coerced with one `console.error` in production; `FlagTypes` rejects `flags.set('rv.4', 4, w)` at compile time.

### 3.3 Virtual keys (read-only)

| Key | Source |
|---|---|
| `badges`, `badge.<gym>`; `beat.<trainer>` (game day, 0 = never) | `save.badges`, `save.beat` (01 §7.3) |
| `day`, `hour`, `block` (01's 8 time blocks) | 02 clock |
| `money`, `bag.<item>`, `party.size`, `party.ok`, `box.free`, `skill.<id>`, `caught.<species>`, `dex.seen`, `dex.caught` | save |
| `zone`, `map` | zone tracker, 03 `MapDef.zones` |
| `quest.<id>`, `quest.<id>.stage` | §6 |
| `fight.live`, `fight.t`, `fight.trainer`, `fight.hits`, `fight.dodges`, `fight.moved`, `fight.windups`, `fight.lock`, `fight.foeLeft` (0, '' or false outside a fight) | `B.time`; `B.sides[0].hits` (hits landed, battle.js line 1246); `remaining()` (line 649); `TPSCamera.locked`; dodges (`ent.dodge` set, line 1537), wind-ups and metres moved counted by 02's `battle/watch.ts` |
| `cfg.starter` (`'pen'` or `'open'`), `cfg.tier` | `src/adventure/tune.ts` (02) |
| `last.battle`, `last.caught`, `last.ask`, `run.tries`, `arg.*` | registers of the running thread, empty at its start |

**Writes.** No op writes a virtual key: `set`, `add` or `unset` on one is a compile error, and the console's `flag` refuses one. Their sources have their own writers. `FieldBattle.end()` alone writes `save.beat[id] = clock.day` (09 §5.4), with the purse and 12 §2.4's `rm.<id>`, before the autosave; `beat.<id>` is only its read-only view, so 12 §2.3's "writes `beat.<id>`" means `save.beat[id]` (§11).

### 3.4 Expressions

02 §12's condition language, pinned down:

```
expr := or    or := and ('||' and)*    and := not ('&&' not)*    not := '!' not | cmp
cmp  := sum (('=='|'!='|'<'|'<='|'>'|'>=') sum)?    sum := atom (('+'|'-') atom)*
atom := NUM | 'str' | true | false | KEY | '(' expr ')' | fn '(' expr (',' expr)* ')'
KEY  := [a-z][a-z0-9_]*('.'[a-z0-9_]+)*
fn   := count(pattern, v) | any(pattern, v) | bit(key, 'N') | between(hour, a, b) | beaten(id, …)
```

Bools are themselves, numbers are true when ≠ 0, strings when ≠ ''. `between(hour, 18, 2)` wraps midnight (C02's toll); `beaten('c03_a', 'c03_b')` counts entries in `save.beat`. Each expression compiles once to a closure and a dependency set; an unknown key, a type clash or an enum literal outside `enum` is a compile error. An op argument starting with `$` reads a key (`["mon", "$tmp.pick", 5]`, 04 §6).

### 3.5 Watchers: the world as a function of flags

| Consumer | Data | Applied |
|---|---|---|
| NPC placement | 04 `CharacterDef.at[]`, `ZoneDef.npcs[].when` | When the NPC and its target are out of view (frustum + 4 m), or under a fade or zone load; otherwise within 30 s under a 0.3 s `setFade` dissolve |
| Flag props | 04 `flagProps[]` (`claimStake()`, the T01 mill wheel, R03 falls) | Same rule |
| Blocks | 04 `blocks[]`, 03 gates | At once; a cell under the player waits until it is clear |
| Anchor weather | 03 `Anchor.weather.flag` | Next fight start; overworld weather fades over 4 s |
| Music | `ZoneDef.music` with `when` overrides | 1.2 s crossfade (01 §8) |

Watchers rerun only when a dependency changes. On load, all of them apply before the first visible frame.

## 4. Triggers

### 4.1 Definition

```ts
type Area = { box: [x0: number, z0: number, x1: number, z1: number] } | { anchor: string; r?: number } | { circle: [x: number, z: number, r: number] };
type On =                              // use: obj is a ZoneDef.uses id in the trigger's zone
  | { on: 'talk'; npc: string } | { on: 'use'; obj: string } | { on: 'spotted'; npc: string } | { on: 'enter' | 'exit'; area: Area }
  | { on: 'zone'; edge: 'enter' | 'exit'; to?: string } | { on: 'map'; edge: 'enter' | 'exit'; map: string }
  | { on: 'battle'; kind?: 'wild' | 'trainer'; trainer?: string; result?: BattleOutcome['result'][] }
  | { on: 'ko'; side?: 0 | 1 } | { on: 'catch'; species?: string } | { on: 'heal' }
  | { on: 'flag'; key: string } | { on: 'time'; at: 'hour' | 'block' | 'day'; h?: number } | { on: 'load' };
type TriggerDef = On & {
  id: string; zone?: string;           // live while that zone is resident (for 'zone' triggers: the zone entered or left); omitted = global
  when?: Expr; script: string | Op[];  // a file id or ≤ 12 inline ops
  args?: Record<string, FlagValue>;    // arg.* in the thread
  mode?: 'talk' | 'cut' | 'bg'; once?: boolean;   // once: when &&= '!trig.<id>', set when the run ends normally
  prio?: number;                       // 0-9: beats 7, talk and use 5, a uses row's own script 4, ambient 1
  queue?: boolean; cool?: number;      // queue default: true for cut, false for talk; cooldown default 2 s
};
interface ZoneUse {                    // ZoneDef.uses: one row = 06 §5's Interactable with kind 'object'
  id: string;                          // zone-local; `use` triggers key on it, and 02 §8's { t: 'use'; obj } carries it
  at: [x: number, y: number, z: number]; r: number;   // y: the floor the player stands on to use it; r: body radius
  top?: number; reach?: number;        // prompt height above `at`, default 1.2 m; reach beyond r, default 1.2 m (a counter 2.2)
  verb: 'read' | 'use' | 'turn' | 'take' | 'check' | 'open';   // 06's object verbs plus 'turn' (a wheel, valve or crank)
  hold?: number; prio?: number;        // seconds to hold (05's wheels: 1.0); 06's selection bonus, default 0
  when?: Expr; script?: string | Op[]; // the row's own action: a file id or ≤ 12 inline ops
}
```

Sources, merged per resident zone plus one global table: 04's beats; `ZoneDef.triggers` (02's `{ box, script, once }` is the `enter` case); `ZoneDef.npcs`; `ZoneDef.uses`; `src/data/adventure/triggers.json` **new** (dispatches, flag and time watchers). A plain talker needs no file: `talk: [{ when, key }]` compiles to `face` + `say` and sets `met.<npc>`.

**Interactables: one list.** `ZoneDef.uses` is the one authored list of usable objects (signs, wheels, notice boards, S04's pens); 06 §8's `ZoneDef.objects` is gone (07 §2.3 holds the field). Things whose prompt comes from other data keep it there: people (12 §1.3), pickups (15 §7), 17's gates and puzzle levers, shores and the follower. A `uses` row is 06 §5's `Interactable` without `kind`: at zone load 06 builds one `kind: 'object'` Interactable per row and selects among all of them with one rule. 06's verb union gains `'turn'`. `at` is `[x, y, z]`, as on `ZoneNpc`, `PickupDef` and `BushDef`; 07's bake writes rows from `use` and `sign` markers, with y from `Marker.y`, else the grid height at (x, z).
- A row's own `when` and `script` compile to a `{ on: 'use', obj: id }` trigger at `prio` 4, so an authored `use` trigger on the same id (default 5) wins while its `when` holds. `d05spill`'s wheel has only an authored trigger; a sign has only its own line.
- A row with no live action is not a candidate for 06's selection, so it shows no prompt.

```jsonc
// r01's ZoneDef.uses: a sign (position a placeholder; r is lg:sign's 0.2 m collider)
{ "id": "sign.ford", "at": [141, 3.2, 58], "r": 0.2, "verb": "read", "script": [["say", "sys", "sign.r01.ford"]] }
```

### 4.2 Kinds

| Kind | Rule and numbers |
|---|---|
| `talk` | E / A on 06 §5's selection: an NPC's `Interactable` within about 2.2 m (0.45 m body + 1.4 m reach + the avatar's 0.38 m) and ±50° of the avatar's facing, picked by 06's score; `zaWorldPrompt` shows the verb ("Talk", or 12 §1.3's `battle`, `rematch`, `shop`, `heal`). The highest-`prio` talk trigger whose `when` holds wins, else the NPC's lines |
| `use` | E / A on the same selection over the resident `uses` rows (§4.1: 1.2 m reach beyond `r`, ±50°); `hold` seconds fill the prompt's ring (05's wheels: 1.0 s). The highest-`prio` `use` trigger on the row's `id` whose `when` holds runs, else the row's own script; 02 §8's `{ t: 'use'; obj }` fires either way |
| `spotted` | 12 §2.1's sight (14 m, ±18°, 10 Hz, with its dwell and off rules) starts the trainer's script (default `lib.trainer`), which runs 12 §2.2's approach rule: `emote !` (0.9 s, the 2D `bang`), then `approach` (§5.2). Spotted beyond 12 m, the trainer walks to 12 m on the nav path at 4.5 m/s (09 §2.1); at 8-12 m it holds; under 8 m it backs off at 2.2 m/s to 8 m and turns back; with no path, or one over 1.5 × the straight line, it challenges from where it stands. Then 1 box, `throw` and the fight, leads 4-8 m apart. Routes and dungeons only: trainers in towns and gyms are talk-to-start (12 N6, §7) |
| `enter`, `exit` | Player only, 60 Hz, `full` set only. Rising edge of `inside && when`; `exit` on leaving while `when` holds. Hysteresis 0.25 m; not mid-hop or within 1 s of a load or fade |
| `zone`, `map` | Once the zone is resident and staged; on load the current zone counts as entered. `exit` may name `to` (04 S09) |
| `battle`, `ko` | Fights the VM did not start, delivered at `battleOut`; `ko` is `bg` only (battle-log lines) |
| `catch`, `heal`, `flag` | Bus events at the flush (04 S05's `tut.catch`, 04's heal dispatches) |
| `time` | 02's `hour` event: hour, block or day edges. Missed in a fight or menu: delivered within the same game hour, else dropped |
| `load` | After a save loads (05 §3.1's League hub reset) |

### 4.3 Arbitration

- One foreground slot (`talk` or `cut`, 02 §12). Candidates in one flush sort by `prio`, then kind (battle, flag, zone, enter, use, talk, time); the first takes the slot, the rest queue (cap 4, no duplicates) or drop. Foreground triggers wait while the mode is not `overworld` or an overlay is up.
- An encounter during a foreground script is refused unless the script started it (02 §6.2). During a `cut` script the spawner keeps 40 m clear, aggressive wild Pokemon within 25 m switch to avoid, and engagement resumes 2 s after the end.
- **Prewarm.** A trigger whose `when` holds and whose area is within 60 m (talk and use: 15 m) fetches its script, dialogue and cast rigs on the `near` lane, ≤ 2 at a time. A `cut` script whose assets are late holds under black for ≤ 3 s, then uses doll bodies (02 §10).

### 4.4 04's beats

`story.ts` turns each `BeatDef` into a `TriggerDef` (`id: 'beat.' + id`, `prio: 7`, `queue: true`): `enter` and `anchor` become `enter` areas, `zone` becomes `{ on: 'zone', edge: 'enter' }` (04's "first entry" is its `when` guard at work), `exit` becomes `{ on: 'zone', edge: 'exit', to }`. The checker compares `BeatDef.sets` with the script's writes.

**Rule: a beat's `when` tests its final flag; stage flags inside the script skip what is done.** The restart check (§9 S6) finds three 04 beats whose `when` turns false at a mid-beat save, stranding the rest:

| Beat | 04 `when` | Lost after a reload | New `when` |
|---|---|---|---|
| S04 | `!has.partner` | tutorial, `tut.fight`, balls, potions | `!tut.fight` |
| S06 | `has.partner && rv.n==0` | the sighting: `b1.seen`, `my.half`, `d01.open` | `has.partner && !b1.seen` (s06's `rv.n>=1` jump then works) |
| S08 | `d01.open && !d01.boss` | `my.cut`, `wynn.saved`, `k_rubbing` | `d01.open && !my.cut` |

## 5. Scripts and the VM

### 5.1 Files

```jsonc
{ "id": "s04", "mode": "cut",           // talk | cut | bg
  "zone": "r01",                        // spots and shots resolve here first; pinned while the thread runs
  "cast": ["tamsin", "juno", "aldous"], // claimed for the run: their routines pause
  "skip": "toInput",                    // cut only; 'none' for scenes under 20 s
  "ops": [ … ] }
```

Scripts live in `public/adventure/scripts/<group>/<id>.jsonc`, fetched with their zone (02 §9); `global/` loads when the adventure opens. Lines live in `public/adventure/dialogue/en/<id>.json` and `common.json` (04 §5), one key per box, with 04's tokens plus `{mon:<key>}`, `{item:<key>}` and `{n:<key>}` (a species, item or number held in a key). `.vscode/settings.json` maps the generated `tools/adv/script.schema.json` onto the script files.

### 5.2 Ops

A blocking op (marked ■) ends a segment.

| Op | Args | Notes |
|---|---|---|
| `say` ■ | actor or `sys`, key, `{expr?, anim?}` | 50 chars/s, as the 2D `talkStep`; hold B for ×4. `say player` is an error (04 S3) |
| `ask` ■, `choice` ■ | actor, key, option keys, result key (`tmp.*`), `{cancel?, skip?, shuffle?}`; `choice` takes `[optKey, ops[]][]` | 02 §12; `shuffle` reorders the display only; also sets `last.ask` |
| `bark` | actor, key, secs = 2.5 | Bubble on a `hudSlab`, seen within 25 m; the only speech allowed in `bg` |
| `tip` ■ | key, until-expr, `'go'`? | Mint TIP pennant (VISUAL-PLAN §1.2), one at a time |
| `banner` ■, `caption` ■ | key, secs | `zaBanner()` title cards (04 S00); a `zaInfoCard` line over the letterbox for montages (04 B4.3) |
| `overlay` ■ | id, result key? | 02's `starter`, `shop`, `box`, `party`, `bag`, `map`; `ringlog` (UI section) |
| `log` | key | Battle-log line: `callout({ idx: -1 }, text)` (battle.js line 241) |
| `move` ■ | actor, spot, `walk` or `run`, `'go'`? | A* on the 0.5 m lattice (02 `world/nav`) at 1.6 or 4.5 m/s, arrival 0.3 m; after 2 × estimate + 2 s it places the actor and warns |
| `approach` ■ | actor, hail = 12, min = 8 | 12 §2.2's rule: walks the actor toward the player on the nav path at 4.5 m/s until within `hail`, or backs it off at 2.2 m/s to `min` and turns it back; between the two it holds. With no path, or one over 1.5 × the straight line, it stays put. Waits for arrival, at most 3 s, then stops where the actor stands. A talk-start trainer only backs off (09 §2.1) |
| `face` ■, `sync` ■ | actor, target; actors | 540°/s; `sync` waits for `'go'` actions |
| `place`, `warp` ■ | actor, spot; spot, fade = 0.25 | `place` is meant for out of view or under a fade; in view it dissolves in over 0.3 s and dev warns. `warp`: player and follower, same MapDef, ≤ 120 m (E7) |
| `show`, `hide`, `summon` | actor or `props:<group>`; `wild:<tag>`, species, spot | Scene-local; placement rules return at `end`. `summon` makes a Pokemon body (02 `owmon`) that `foe:wild:<tag>` hands to a fight |
| `anim` ■, `expr`, `emote` ■ | actor, clip; face cell; `!` `?` `heart` `...` | `TrainerModel.play()` clips (`src/battle/trainer.ts`) and 01's extras; Pokemon Idle, Roar, Attack_*; `AvatarFace` cells (`docs/customiser/architecture.md` §7); emote 0.9 s |
| `cam` ■, `fade` ■, `cut` ■ | shot, `game`, `{two: [a, b]}` or `{look: a}`, blend s; `black` / `clear`, s; bool | 04's `ZoneDef.shots` (optional `to`, `dur`), 02's `CameraBlend`, cuts under `ZA.calm`. `cut`: letterbox bands of 10% VH in the `band` token over 0.35 s, HUD hidden, FSM `cutscene` (02 §4) |
| `music`, `sfx` | track or '', fade; id or `cry` + species | 02 `audio/music`; `AUDIO.play`, `AUDIO.cry` (`public/ui/core.js`) |
| `wait` ■, `until` ■ | secs; expr, timeout?, label? | |
| `roam` ■ | expr, area? | Frees input and the foreground slot until expr holds; `area` keeps the player in a box. A commit point |
| `if`, `goto`, `label`, `call` ■, `fork`, `rand` | expr, label or ops[], ops[]?; name; script, args?, `'fight'`?; key, n | `call` depth ≤ 4, args → `arg.*`; `fork` starts a `bg` thread ending with its parent or, with `'fight'`, the fight; `rand` uses the seeded `core/rng` (02) |
| `set` (setFlag), `add`, `unset` | key or pattern, value | `["set", "cl.*", 2]` expands over declared keys (04 B4.3) |
| `give`, `take`, `mon`, `money`, `teach` | item, n; species, level, opts; delta; skill | `ADVP.add(save.bag, id, n)`, `ADVP.mon(id, lv, { ot })`, `ADVP.teach(save, id)`. `mon` opts: `ball` (default `cherishball`, the gift ball of 10 §7, which 22 §5.2's gift codes rely on), `ot`, `item`, `moves`, `quiet` (no receipt). Receipts queue and show before the next box |
| `heal` | `'here'`? | `ADVP.heal()` per party mon; emits `heal`; `'here'` sets `save.lastHeal` |
| `battle` ■, `wild` ■ | trainer or 04 `BossDef`, opts | `FieldBattle` or the arena path (02 §6). Opts: `mayLose`, `arena`, `script:<id>`, `foe:<actor>`, `at:<spot>`, `ground:keeper` / `ground:walker` (05). Writes `last.battle`, `last.caught` |
| `save` | | Commit point: snapshot now, write async (02 §11) |
| `clock`, `weather`, `quest` | `'HH:MM'`; state; id, `pin` / `unpin` / `announce` | `clock` forward only, `cut` only (04 S00 at 05:40); `weather` restored at `end`; `quest` is UI only |

**Skip rules.** Speech and presentation ops (`say`, `bark`, `banner`, `caption`, `log`, `anim`, `expr`, `emote`, `sfx`) are dropped; `move`, `approach`, `face`, `sync`, `cam`, `fade` and `wait` jump to their end state; `ask` and `choice` without a `skip` option, `overlay`, a blocking `tip`, `until`, `roam`, `battle` and `wild` stop the skip; everything else runs. 02's `lock` and `unlock` stay as aliases; `end` is implicit. **Actors:** `player`, `follower`, `npc:<id>`, `mon:<npc>` (04 `CharacterDef.partner`), `wild:<tag>`, `self` (the trigger's NPC, object or Pokemon) and `sys` (no speaker plate; others use `CharacterDef.plate`, 04 §3.1). **Spots:** `<zone>.<name>` keys of `ZoneDef.spawns`, zone-local `[x, z]`, or `{ near: actor, d, deg }`. **Shots:** `ZoneDef.shots` keys.

### 5.3 Threads, segments and commit points

```ts
interface Instr { op: number; a: unknown[]; line: number }    // flat: blocks are already jumps
interface Program { id: string; mode: 'talk' | 'cut' | 'bg'; zone?: string; cast: string[]; skip: 'toInput' | 'none';
  code: Instr[]; labels: Record<string, number>; reads: string[]; writes: string[] }
interface ScriptHost {   // host.ts in the game; tools/lib/adv-sim-host.mjs in the checker
  say(who: string, text: string, o?: object): UiHandle; ask(who: string, text: string, opts: string[], o?: object): UiHandle;
  move(who: string, to: Spot, gait: 'walk' | 'run'): ActionHandle; cam(to: CamTarget, blend: number): ActionHandle;
  place(who: string, to: Spot): void; inView(what: string | Spot): boolean; overlay(id: string): UiHandle;
  battle(cfg: FieldBattleCfg): BattleHandle; save(): void;
}
interface Thread {
  id: number; prog: Program; pc: number; calls: { prog: Program; pc: number }[]; wait: Waiter | null;
  fg: boolean; trigger?: string; regs: Record<string, FlagValue>; undo: Undo[]; skipping: boolean; owned: string[]; parent?: number;
}
type Waiter = { k: 'time'; tick: number } | { k: 'ui'; h: UiHandle } | { k: 'actors'; ids: string[] } | { k: 'battle' }
  | { k: 'cond'; f: () => boolean; tick?: number } | { k: 'roam'; f: () => boolean } | { k: 'assets'; ready: () => boolean };
type Undo = { flag: string; old: FlagValue } | { bag: string; n: number } | { money: number } | { mon: AdvMon } | { skill: string };
```

- **Segments.** An op's state change happens when it starts; a blocking op closes the segment after its change. Before a segment runs, the VM pre-checks its rewards (room for each `mon`, bag ≤ 999, money ≤ 9,999,999); on a failure it shows one box ("Your party and boxes are full.") and ends the thread before the segment starts.
- **Commit points:** thread start, `save`, `roam`, and every `battle` or `wild` (a loss blacks out, and the blackout autosaves). Each clears `undo`. Autosave and the pause menu's Save run only when no foreground thread is between commit points.
- **Faults** (`fault('script')`, 02 §13) replay `undo` backwards (an `AdvMon` is removed by identity), release actors, unlock input and re-arm the trigger; 2 faults disarm it for the session. The dev `stop` does the same.
- **Losing.** A lost `battle` without `mayLose`, or a lost `wild`, aborts with no undo, adds 1 to `tries.<trigger>` and lets 02's blackout run; `run.tries` shortens a replayed intro (04 S08).
- **Limits.** 64 ops in each of 60 straight ticks without blocking is a fault. A `roam` thread whose zone unloads is cancelled and its trigger re-arms; one leaving `roam` takes the foreground slot ahead of the queue. Fights: the thread waits through `battleIn … battleOut` (02 §4) and resumes in the mode it left.

### 5.4 Skip and input

A `cut` script with `skip: 'toInput'` skips on a 1 s hold of Start or Esc (02 §4), shown as a ring filling in `accent`. The screen fades for 0.3 s, ops follow §5.2's skip rules until one stops the skip, and receipts gathered on the way show as one summary box. `talk` scripts only speed up (hold B). A tap of Esc opens pause and freezes the thread with the world.

### 5.5 Library scripts: the 2D roles

The 2D `script(n)` switch in `../COMMS/PokeArena/src/adv-scene.js` becomes shared programs in `public/adventure/scripts/global/`:

| 2D role | Program | Body |
|---|---|---|
| `nurse` | `svc.heal` | 2 boxes, the 3.4 s ball machine (2D `healStep`), `heal here`, `save` |
| `clerk`, `barter`, `pc` | `svc.shop`, `svc.box` | `overlay shop` (`arg.stock`); `overlay box` |
| `class`, `coach`, `teach` | `svc.teach` | Fee `ask` (2D `ADVP.FEE`), `money`, `teach` |
| trainer `say`, `say2`, `lose`, `after` | `lib.trainer` | Wait line while `after` is unmet; `emote !` in a `spotted` thread, then `approach` (12 §2.2; a talk start only backs off to 8 m); `say2` once `met.<npc>`; `battle`; lose line. Purse, `save.beat[id]` and `rm.<id>` come from `FieldBattle.end()` (2D `ADVN.win`; §3.3) |
| pickup | `lib.pickup` | `set pk.<zone>.<id>` (15 §7's `PickupDef`) and `give`, one segment |

## 6. Quests

```ts
// src/data/adventure/quests.json (new, bundled, ≈ 25 KB in v1)
interface QuestDef {
  id: string; kind: 'main' | 'claim' | 'gym' | 'rival' | 'errand' | 'post';
  title: string; giver?: string; map?: string;
  avail: Expr; start?: Expr; done: Expr; fail?: Expr;    // start defaults to avail
  stages: { id: string; when: Expr; text: string; map?: string; marker?: string; show?: 'heal' }[];   // first match wins
  rewards?: [kind: 'item' | 'money' | 'mon' | 'skill', id: string, n: number][];   // listed; scripts grant them
  pin?: number;
}
type QuestState = 'hidden' | 'available' | 'active' | 'done' | 'failed';
```

**State** is the first of `failed` (`fail`), `done`, `active` (`start`), `available` (`avail`) that holds, else `hidden`. **Stage** is the first whose `when` holds (04 §2.5's rule). Only `ui.q.<id>`, the stage the player has seen, is saved; the order simulation (§9 S9) fails if a state moves back or a stage index falls.

v1 has `main` (04 §2.5's 12 dispatch rows as stages; `show: 'heal'` rows are runner notes), 6 `claim` (`cl.*`), 8 `gym` (05's `gNN.*`), 1 `rival` (`rv.*`), about 20 `errand` and 5 `post` (PG1-PG5). 04's `story.objective()` becomes `quests.pinned()`: the active quest with the highest `pin`, `main` by default, shown in the pause map's `zaInfoCard` row (03 §7).

**Example, claim C03:**

```json
{ "id": "c03", "kind": "claim", "title": "q.c03", "giver": "t03.woodwright", "map": "T03_HOLLOWBOUGH",
  "avail": "cl.c03>=1", "start": "met.t03.woodwright", "done": "cl.c03==2",
  "stages": [ { "id": "find", "when": "beaten('c03_a','c03_b')==0", "text": "q.c03.s1", "marker": "t03.sawpit" },
              { "id": "one",  "when": "beaten('c03_a','c03_b')==1", "text": "q.c03.s2", "marker": "t03.sawpit" } ],
  "rewards": [["item", "k_shears", 1]] }
```

The two Stakers are talk-to-start trainers (`start: 'talk'`, 12 §3.1; 09 §2.1's `talk` row): T03 is a town, and 12 §7's people pass allows no sight trainer in a `kind: 'town'` zone. Each runs `lib.trainer` from its `talk` trigger, so either can be fought first. A global `{ on: 'battle', trainer: 'c03_b', result: ['win'], when: "beaten('c03_a','c03_b')==2 && cl.c03==1" }` trigger, and its twin for `c03_a`, runs `claim.c03`: `set cl.c03 2` and `give k_shears 1` in one segment, 2 boxes from the woodwright, `save`. 04 B4.3's `["set", "cl.*", 2]` grants the open claims' rewards in the same segment.

**UI.** A change emits `{ t: 'quest'; id; from; to; stage }` on 02 §8's bus. The UI section shows a mint pennant (NEW TASK, UPDATED, DONE) and one `ZA.fB` line for 3 s, queued during `cut` scripts, and gives the map overlay `zaTabs` "Map · Tasks" (VISUAL-PLAN §2.3) with a `zaRow` per task and a `zaInfoCard` for the selected one. No new tokens.

## 7. Save integration

- **Stored.** `save.flags` (01 §7.3) holds save-scope keys whose value is not `def`: about 500 keys in v1, ≤ 16 KB. Badges, `beat`, bag, party, money and `lastHeal` stay where 01 put them. No program counter, thread or queue is saved (02 §12); every save holds a commit point's state.
- **Load order.** `FlagStore.load()` (orphans kept and listed; a wrongly typed value falls back to `def`) → quests computed without events → watchers applied → `load` triggers → the current zone counts as entered → step triggers arm 1 s later (E6).
- **Migrations.** `MIGRATE[v]` (02 §11) applies renames from `src/data/adventure/flag-renames.json` **new** (`{ v, from, to }[]`); `dead` keys load for 2 more save versions.
- **Read-only tab** (02 §11's Web Lock): `save` shows "This save is open in another tab." and writes nothing. In the post-game online world (01 §6.4) story state stays per save; a guest never runs scripts against the host's world.

## 8. Debug tools

Dev builds and `?debug` only (02 §13). The F9 panel gains two tabs built as `drawMenu` / `runMenu` lists (`public/ui/ui.js`) whose rows `cycle` like Settings rows:

- **Story (flag inspector).** Every declared key by prefix with value, default, type, `doc` and last writer (script:line, tick); a `zaSearchBox` filter, a "changed only" toggle, orphans in `foe`. Rows cycle bools and enums and step numbers within `min..max` through `FlagStore.set` (`{ dev: true }`), so the world reacts as in play. Below: each quest's stage `when`s, term by term in green or red.
- **Scripts.** Threads (program:line, op, waiter), the queue, and the last 50 dispatch decisions with each refusal's reason. `overlay(flags)` pins up to 8 keys on screen.

| Console (backquote, 02 §13) | Does |
|---|---|
| `flag <key> [v]`, `flags <pattern>`, `unflag <key>`, `quest <id>` | Read, write as `dev`, list, reset; quest state with each `when` evaluated |
| `why <trigger>`, `trig <trigger>` | Which `when` term fails, plus residency, mode, queue, cooldown; fire now |
| `script <id> [label]`, `stop <thread>`, `bp <script>:<line>`, `next`, `cont`, `trace on` | Run, stop with undo, break, run one op of the stopped thread, resume, log each op. `next` is not 02 §13's `step(ticks)`, which keeps its name and advances the fixed loop for hidden-pane tests (05, 08, 10, 29) |
| `goto <zone> <spawn>`, `places [filter]` | The warp console: fade, load on `critical`, place; list spawn keys |
| `beat <id>` | Load the beat's story preset (flags, badges, a party on 05 §2.6's curve), then `goto` its trigger |
| `preset save` / `load` / `export <name>` | Snapshots in IndexedDB; `export` posts to the existing `/__save` route in `vite.config.ts` (`reports/adv-presets/`) |
| `here`, `spot <name>`, `shot <name>` | Print zone and cell; print a `ZoneDef.spawns` entry for this position, or a `shots` entry for this camera |

Story presets (`src/data/adventure/story-presets.json` **new**, ≈ 20 KB, dev only) come from the order simulation: the flags just before each beat fires.

## 9. Validation

`tools/adv-check.mjs` (02 §14, 04 §7) gains a script pass. It loads `public/adv/*.js` into a `vm` context as `tools/sim-check.mjs` does for `public/sim/*.js`, imports `src/adventure/script/*.ts` with type stripping, and drives them with `tools/lib/adv-sim-host.mjs` **new**: a `ScriptHost` that finishes moves, cameras and boxes at once, answers each `ask` with every option in turn, and ends each fight as win, lose and, for catchable bosses, caught. Errors print `file:line op: message` and exit 1.

1. **S1 Shape.** Ops, arity and arg kinds match `OP_SPECS`; labels resolve; `bg` programs have no dialogue ops and every loop blocks; no `cam` in an arena fight (05's `stageCine` owns it).
2. **S2 Ids.** Actors, spots, shots, trainers, bosses, items, species (`src/data/roster.json`), skills, tracks and dialogue keys exist; spots and shots are in the script's zone or one resident with it; every `use` trigger has a `zone` and names a `uses` id in it, and `uses` ids are unique per zone.
3. **S3 Keys.** Reads are declared, virtual or registers; expressions type-check; a `tmp.*` read follows a write in the same program or the `roam` that waits on it.
4. **S4 Writers.** 04 §7.1's rules; each `BeatDef.sets` equals its script's writes.
5. **S5 Rewards.** Each `give`, `mon` and positive `money` shares a segment with a write that falsifies its trigger's `when` or an enclosing guard.
6. **S6 Restart.** At every commit point, rerun the trigger with the flags as they stand: no reward repeats and the beat still completes. This finds §4.4's fixes.
7. **S7 Idle.** Between input points, `wait` + `cam` + `fade` + estimated `move` + `approach` (≤ 3 s each) ≤ 20 s (01 P5, 04 §7.4).
8. **S8 Copy.** 04 §7.3's box rules with worst-case tokens (`{name}` 12 characters, as `profileName()` in `public/ui/ui.js` cuts it) and 04 §7.6's banned-name scan.
9. **S9 Order.** 04 §7.2's simulation through the real dispatcher, badges 0 → 8 early and late: each beat fires once, no foreground trigger starves, quests only move forward, every `main` stage is reached. It writes the story presets.
10. **S10 Overlap and dead code.** Overlapping foreground step triggers whose `when` can hold together need different `prio`; unreachable ops and never-fired triggers are warnings.

`tools/adv-gen.mjs` **new** writes `flags.gen.ts` and `tools/adv/script.schema.json` (op names; enums of keys, trainers, items, per-zone spots and `uses` ids) from `story.json`, `quests.json`, the zones, the other id-set tables of §3.1 (`trainers.json`, `gifts.json`, `side.json`, `feats.json`) and `OP_SPECS`. In dev, 02's `adv:data` watcher reruns it, recompiles affected programs and restarts a running foreground script from its entry.

## 10. Example scripts

Spot, shot and box names are placeholders for the region bake; boxes are zone-local metres.

### 10.1 S04, the Kingpost gatehouse (04 §4.2)

```jsonc
{ "id": "beat.s04", "zone": "r01", "on": "enter", "area": { "box": [222, 24, 270, 64] }, "when": "!tut.fight", "script": "s04", "prio": 7 }
{ "id": "r01.pen.psyduck", "zone": "r01", "on": "use", "obj": "pen.psyduck", "when": "!has.partner && tmp.pick==''",
  "script": "s04_pen", "args": { "sp": "psyduck" } }   // one per pen species, up to 9; pen.<sp> is a r01 uses row, verb 'check', no script of its own
```

```jsonc
// public/adventure/scripts/story/s04.jsonc
{ "id": "s04", "mode": "cut", "zone": "r01", "cast": ["tamsin", "juno", "aldous"], "skip": "toInput", "ops": [
  ["if", "has.partner", "fight"],                                       // rerun after the partner was given
  ["cut", true], ["music", "ring-words", 1.2], ["cam", "r01.gate.two", 0.8],
  ["move", "player", "r01.yard.mark", "walk"], ["face", "npc:tamsin", "player"],
  ["say", "npc:tamsin", "s04.t1"], ["say", "npc:tamsin", "s04.t2"], ["say", "npc:tamsin", "s04.t3"],
  ["set", "tmp.pick", ""],
  ["if", "cfg.starter=='pen'",                                          // 01 Q8 is open: both rules ship
    [["cam", "r01.pen.wide", 1.0], ["say", "npc:tamsin", "s04.pen"], ["cut", false], ["cam", "game", 0.6],
     ["tip", "tip.pen", "tmp.pick!=''", "go"], ["roam", "tmp.pick!=''", { "box": [228, 40, 238, 48] }], ["cut", true]],
    [["overlay", "starter", "tmp.pick"]]],
  ["set", "has.partner", true], ["mon", "$tmp.pick", 5, { "ball": "cherishball", "quiet": true }],  // one segment; 10 §7's gift ball
  ["sfx", "fanfare.partner"], ["say", "sys", "s04.joined"],

  ["place", "npc:juno", "r01.yard.road"], ["place", "npc:aldous", "r01.yard.road2"], ["cam", "r01.yard.wide", 0.6],
  ["move", "npc:juno", "r01.yard.juno", "walk", "go"], ["move", "npc:aldous", "r01.yard.aldous", "walk"], ["sync", "npc:juno"],
  ["face", "npc:juno", "player"], ["say", "npc:juno", "s04.j1"], ["say", "npc:juno", "s04.j2"],
  ["move", "npc:juno", "r01.yard.north", "walk", "go"], ["move", "npc:aldous", "r01.yard.north", "walk", "go"],

  ["label", "fight"],
  ["cut", true], ["cam", "r01.gate.two", 0.6],
  ["summon", "wild:meowth", "meowth", "r01.yard.satchel"], ["emote", "npc:tamsin", "!"], ["say", "npc:tamsin", "s04.t4"],
  ["fork", "s04_tips", {}, "fight"],
  ["battle", "tut_meowth", "script:meowth", "foe:wild:meowth"],         // SIDE_SCRIPTS.meowth flees at 35 % HP: always a win
  ["hide", "npc:juno"], ["hide", "npc:aldous"], ["face", "npc:tamsin", "player"],
  ["set", "tut.fight", true], ["set", "dex.on", true], ["give", "pokeball", 5], ["give", "potion", 3],     // one segment
  ["say", "npc:tamsin", "s04.t5"], ["say", "npc:tamsin", "s04.t6"], ["say", "npc:tamsin", "s04.t7"],
  ["set", "story.act", 1], ["quest", "main", "announce"], ["cut", false], ["save"]
]}
```

```jsonc
// story/s04_pen.jsonc (self = the pen Pokemon) and story/s04_tips.jsonc (04's TIP order)
{ "id": "s04_pen", "mode": "talk", "zone": "r01", "ops": [
  ["face", "player", "self"], ["sfx", "cry", "$arg.sp"], ["anim", "self", "Roar", "go"],
  ["ask", "sys", "s04.take", ["opt.yes", "opt.no"], "tmp.a", { "cancel": 1 }],
  ["if", "tmp.a==0", [["set", "tmp.pick", "$arg.sp"]]] ]}
{ "id": "s04_tips", "mode": "bg", "ops": [
  ["tip", "tip.move", "fight.moved>=3"], ["tip", "tip.aim", "fight.hits>=1"],
  ["until", "fight.windups>=1"], ["tip", "tip.dodge", "fight.dodges>=1"],
  ["until", "fight.t>=20"], ["tip", "tip.lock", "fight.lock"] ]}
```

```json
{ "s04.t2": "The Wardens lend partners to walkers on Ringing Day. You keep it safe; it keeps you honest.",
  "s04.take": "Walk your First Ring with {mon:arg.sp}?",
  "s04.joined": "{partner} is your partner now.",
  "s04.j2": "See you at the Old Ring, {name}. Bring {partner}, and try to keep up.",
  "s04.t4": "Oi! That's my lunch! Right, walker. Lesson one: get it back." }
```

11 boxes plus one merged receipt (04's cap is 14). At the `battle` commit point `has.partner` is set and `tut.fight` is not, so a rerun jumps to `fight` and never gives a second partner. The longest stretch without input is Juno's walk-in, about 8 s.

### 10.2 S08 and S09, the Lintel Hall and the grotto end

```jsonc
{ "id": "beat.s08", "zone": "d01b", "on": "enter", "area": { "box": [96, 112, 160, 160] }, "when": "d01.open && !my.cut", "script": "s08", "prio": 7 }
{ "id": "beat.s09", "on": "zone", "edge": "exit", "zone": "d01b", "to": "r01", "when": "my.cut && !d01.done", "script": "s09", "prio": 7 }
{ "id": "d01b.lintel9", "zone": "d01b", "on": "use", "obj": "lintel9", "when": "my.cut", "script": [["say", "sys", "s08.l9a"]] }   // lintel9: a uses row, verb 'read'
```

```jsonc
// story/s08.jsonc. Wynn's at rule holds him at d01b.lintel.w while d01.open && !my.cut
{ "id": "s08", "mode": "cut", "zone": "d01b", "cast": ["wynn"], "skip": "toInput", "ops": [
  ["if", "d01.boss!=''", "lintel"],                                     // the fight is saved: straight to the lintel
  ["cut", true], ["music", "", 0.8], ["cam", "d01b.hall", 0],
  ["summon", "wild:onix", "onix", "d01b.coil"], ["anim", "wild:onix", "Roar", "go"],
  ["if", "run.tries>0",
    [["say", "npc:wynn", "s08.again"]],                                 // after a blackout: 1 box (04 S08)
    [["move", "player", "d01b.mark", "walk"], ["emote", "npc:wynn", "!"], ["say", "npc:wynn", "s08.w1"], ["say", "npc:wynn", "s08.w2"]]],
  ["wild", "d01_onix", "foe:wild:onix"],                                // Lv 12, catchable, noFlee; a loss blacks out
  ["if", "last.battle=='caught'", [["set", "d01.boss", "caught"]], [["set", "d01.boss", "won"]]],
  ["save"],
  ["label", "lintel"],
  ["cut", true], ["cam", "d01b.lintel", 1.2], ["face", "npc:wynn", "player"],
  ["say", "npc:wynn", "s08.w3"], ["say", "npc:wynn", "s08.w4"], ["move", "npc:wynn", "d01b.grotto", "run", "go"],
  ["move", "player", "d01b.lintel.p", "walk"], ["face", "player", "d01b.lintel9"],
  ["say", "sys", "s08.l9a"], ["say", "sys", "s08.l9b"],
  ["set", "my.cut", true], ["set", "wynn.saved", true], ["give", "k_rubbing", 1],     // one segment
  ["hide", "npc:wynn"], ["cut", false], ["save"]
]}
```

```jsonc
// story/s09.jsonc. Tamsin's at rule holds her at r01.grotto.t while d01.open && !d01.done
{ "id": "s09", "mode": "talk", "zone": "r01", "cast": ["tamsin"], "ops": [
  ["face", "npc:tamsin", "player"], ["cam", { "two": ["player", "npc:tamsin"] }, 0.6],
  ["say", "npc:tamsin", "s09.t1"], ["say", "npc:tamsin", "s09.t2"], ["say", "npc:tamsin", "s09.t3"],
  ["set", "d01.done", true], ["save"] ]}
```

A catch joins through `FieldBattle`'s catch flow, not `mon`. A loss blacks out to `lastHeal` with `tries.beat.s08 = 1`, and the next entry plays the 1-box intro. A reload after the fight's `save` reaches `lintel` only because `when` now tests `my.cut`. 7 boxes, as 04 budgets.

### 10.3 B3.3, the Spillway

```jsonc
{ "id": "beat.b3.3", "zone": "d05spill", "on": "enter", "area": { "anchor": "spillway", "r": 34 }, "when": "b3.in && !b3.done", "script": "b3_3", "prio": 7 }
{ "id": "d05spill.wheel", "zone": "d05spill", "on": "use", "obj": "wheel", "when": "b3.in && rv.n>=4 && !works.sluices", "script": "b3_wheel" }
{ "id": "b3.j4.last", "on": "ko", "side": 1, "mode": "bg", "once": true, "when": "fight.trainer=='juno_4' && fight.foeLeft==1", "script": [["log", "b33.j_last"]] }
```

New flag `{ "key": "b3.pask", "type": "bool", "def": false, "doc": "B3.3 checkpoint: Pask beaten" }`. Juno's `at` rule holds her at `d05spill.juno` while `b3.in && !b3.done`; the two Works Stakers stand on the terraces under the same rule as `lib.trainer` sight trainers (D05 is a dungeon, where 12 N6 allows sight; §4.2's approach rule applies).

```jsonc
// story/b3_3.jsonc
{ "id": "b3_3", "mode": "cut", "zone": "d05spill", "cast": ["juno", "pask", "silas", "tamsin"], "skip": "toInput", "ops": [
  ["if", "b3.pask", "crest"], ["if", "works.sluices", "pask"], ["if", "rv.n>=4", "heal"],
  ["cut", true], ["music", "juno", 1.2], ["cam", "d05spill.terrace", 0.8],
  ["move", "player", "d05spill.p1", "run"], ["face", "npc:juno", "player"], ["say", "npc:juno", "b33.j1"], ["say", "npc:juno", "b33.j2"],
  ["if", "rv.n<1", [["set", "rv.1", "skip"]]], ["if", "rv.n<2", [["set", "rv.2", "skip"]]], ["if", "rv.n<3", [["set", "rv.3", "skip"]]],   // 04 §2.3
  ["battle", "juno_4", "mayLose"],                                      // dry: works.sluices is false since B3.0
  ["set", "rv.n", 4],
  ["if", "last.battle=='win'",
    [["set", "rv.4", "won"], ["add", "rv.wins", 1], ["say", "npc:juno", "b33.j_lost"]],
    [["set", "rv.4", "lost"], ["say", "npc:juno", "b33.j_won"]]],
  ["save"],
  ["label", "heal"],
  ["cut", true], ["face", "npc:juno", "player"], ["say", "npc:juno", "b33.j3"], ["heal"], ["say", "npc:juno", "b33.j4"],
  ["cut", false], ["cam", "game", 0.6], ["tip", "b33.tip", "works.sluices", "go"],
  ["roam", "works.sluices"],                                            // past the Stakers to the wheel
  ["label", "pask"],
  ["cut", true], ["music", "proprietor", 1.0], ["cam", "d05spill.sluice", 0.8],
  ["place", "npc:pask", "d05spill.stair.top"], ["move", "npc:pask", "d05spill.pask", "walk"], ["face", "player", "npc:pask"],
  ["say", "npc:pask", "b33.p1"], ["say", "npc:pask", "b33.p2"],
  ["battle", "pask"],                                                   // a loss blacks out; works.sluices is saved, the rerun starts here
  ["set", "b3.pask", true], ["save"],
  ["label", "crest"],
  ["cut", true], ["fade", "black", 0.4],
  ["place", "npc:silas", "d05spill.crest"], ["place", "npc:tamsin", "d05spill.crest.t0"],
  ["warp", "d05spill.crest.p", 0], ["cam", "d05spill.crest.wide", 0], ["fade", "clear", 0.6],
  ["music", "proprietor", 1.0], ["face", "player", "npc:silas"],
  ["say", "npc:silas", "b33.s1"], ["say", "npc:silas", "b33.s2"], ["say", "npc:silas", "b33.s3"], ["say", "npc:silas", "b33.s4"],
  ["move", "npc:silas", "d05spill.crest.out", "walk", "go"], ["move", "npc:tamsin", "d05spill.crest.t", "walk"],
  ["face", "npc:tamsin", "player"], ["say", "npc:tamsin", "b33.t1"],
  ["set", "silas.met", true], ["set", "b3.done", true], ["set", "story.act", 3],
  ["hide", "npc:silas"], ["cut", false], ["save"]
]}
```

```jsonc
// story/b3_wheel.jsonc. d05spill's uses row { "id": "wheel", "at": […], "r": 1.1, "verb": "turn", "hold": 1.0 } has no script of its own
{ "id": "b3_wheel", "mode": "cut", "zone": "d05spill", "skip": "none", "ops": [
  ["anim", "player", "interact"], ["sfx", "sluice.wheel"],
  ["set", "works.sluices", true],                    // §3.5: SP2 rain (03), the T01 mill wheel, R03 falls, T02 stalls
  ["cam", "d05spill.falls", 1.0], ["wait", 2.5], ["cam", "game", 0.8], ["save"] ]}
```

Lines follow 04 §3.3 (Pask's two sample lines; Tamsin's "Sluices are a Warden matter. Claims aren't. Yet."; Silas's four boxes on Old Wendholm and "a young Warden named Pell"). Reruns: a Staker loss during `roam` resumes at `heal`, a Pask loss at `pask`, a reload after Pask at `crest`, where fade, `place` and `warp` stage the scene from anywhere in the zone. Longest gap without input: Pask's walk, about 9 s.

## 11. Changes to existing code and to other sections

| File (exists today) | Change |
|---|---|
| `src/game/globals.d.ts` | Declare `callout(side: { idx: number }, s: string): void` and `remaining(side: Side): number` (battle.js lines 241, 649), `uiBlip`, `zaBanner`, `zaPrompts`, `zaSearchBox`, `drawMenu`, `runMenu`; type the `ADVP` members used (`add`, `mon`, `heal`, `teach`, `item`) |
| `vite.config.ts` | 02's `adv:data` watcher also covers `public/adventure/{scripts,dialogue}/**` and `src/data/adventure/{story,quests,triggers}.json`, and runs `tools/adv-gen.mjs` when FlagDefs or zones change. The `/__save` route serves presets unchanged |
| `package.json` | Scripts `adv-check`, `adv-gen` |
| `public/ui/za-theme.js`, `public/ui/{core,ui}.js`, `public/sim/battle.js`, `src/battle/*` | None beyond 02 §14 and 05 §5. The dialogue box, bubble, pennants and Tasks tab are the UI section's, from VISUAL-PLAN package K1 (`zaPennant`, `zaInfoCard`, `zaTabs`); the VM only reads `B` and calls `callout()` |

| Design (not yet built) | Change |
|---|---|
| 02 §12 | Replaced by §5: op table, block forms, script header, restricted `warp`, `.jsonc` |
| 02 §8 bus | Add `{ t: 'quest' }`, `{ t: 'use'; obj }`, `{ t: 'script'; id; ev: 'start' \| 'end' \| 'fault' }` |
| 02 §9 `ZoneDef`; §6.2 `FieldBattleCfg` | `uses[]` (§4.1's `ZoneUse`, the only interactable list); `triggers[]` take `TriggerDef`; `npcs[].talk` may be `{ when, key }[]`. `FieldBattleCfg.foe?: string`, an actor whose body the target adopts |
| 02 §11, §13 | Commit points (§5.3); §8's console commands, with `next` beside 02's `step(ticks)` |
| 04 §5 | `FlagDef` gains `scope`, `enum`, `min`, `max`, `bits`, `of` (an `IdSet`), `dead`; `objective.ts` becomes `quests.ts`; `DispatchDef` rows become `main`'s stages |
| 04 beats | §4.4's `when` fixes for S04, S06 and S08; `b3.pask`; s06's rite `ask`s get `{ "skip": 0 }` (04 §8's skipped-ask rule); S04's partner arrives in a `cherishball` (10 §11.3) |
| 05 §4 | `lg.won` gets `bits`; `tmp.knocks` scope `tmp`; `HazardDef.when` compiles with `expr.ts` |
| 06 §5, §8 | `ZoneDef.objects` goes: §4.1's `uses` rows are 06's `kind: 'object'` Interactables. `Interactable.verb` gains `'turn'`; on object rows `top` and `reach` default to 1.2 m, and `script` is optional (a file id or ≤ 12 inline ops), since `use` triggers can supply the action |
| 07 §2.3 | `ZoneUse` is §4.1's: `at` becomes `[x, y, z]` (y from `Marker.y`, else the grid at bake), plus `reach`, `prio`, `when` and `script`. The clash row's "takes `when` and the script from 14's `use` triggers" also takes the row's own, at `prio` 4 |
| 12 §2.3, §6 | "`FieldBattle.end()` writes the purse and `beat.<id>`" → "writes the purse, `save.beat[id]` and `rm.<id>`"; `beat.<id>` stays a read-only key (§3.3). §6's 14 row is done: op `approach` (§5.2), `rm.*` (§3.1), the `spotted` row (§4.2) |
| 15 §4.3, §7 | `pk.*`, `bush.*` and `bt.*` are declared here (§3.1); this section's `got.*` is gone |
| 17 §7, 22 §10, 26 §2.1 | Their families are in §3.1 with owner, type and scope; 26's id sets are `IdSet` members (§3.2), as its "`FlagDef.of` gains their names" asks |
| 21 Q7 | Answered: pickups use 15's `pk.<zone>.<id>` |
| 25 §6.2 | The Story row's `step` becomes `next` |
| 29 §15, Q8 | Answered: the VM's command is `next`; 02's `step(ticks)` keeps its name |

New files: §2's modules, `tools/adv-gen.mjs`, `tools/lib/adv-sim-host.mjs`, `tools/adv/script.schema.json` (generated), `.vscode/settings.json`, `src/data/adventure/{quests,triggers,flag-renames,story-presets}.json`, `public/adventure/scripts/global/*.jsonc`.

## 12. Edge cases

- **Two step triggers in one tick:** `prio`, then the area centre nearest the player.
- **A wild charge under way** (P3's 0.8 s warning) when a `cut` script starts: the avoid switch cancels it first.
- **No healthy party at a script's `battle`:** one box ("Your Pokémon can't fight."); the thread aborts with no undo and re-arms.
- **Day rollover or an hour edge mid-script:** `day.*` resets and `time` triggers wait for the thread to end.
- **Missing dialogue key or rig:** the raw key with one `console.error`; a doll body (02 §9, §10).
- **`ZA.calm`:** camera moves become cuts and emotes fade in (04 §8).

## Assumptions

1. 02's runtime is built as designed (fixed tick, bus flush, overlays, `FieldBattle`, `CameraBlend`, `SaveStore`); this section replaces only 02 §12's op list.
2. The UI section builds the dialogue box, bubble, pennants and Tasks tab from the VISUAL-PLAN kit, and adds Text speed (30 / 50 / 90 chars/s / instant) and Auto-advance rows to the adventure pause settings.
3. 02's `battle/watch.ts` can count dodges, foe wind-ups and metres moved per fight.
4. The customiser rig has `interact` and `talk` clips (01 assumption 1) and `AvatarFace` cells.
5. Node ≥ 22.6 runs the script modules with type stripping (02 §2).
6. v1 has about 1,300 boxes (04 §9), 260 script files and 500 flag keys.

## Open questions

1. Starter: the Partner Pen or the list (01 Q8, 04 Q2)? S04 ships both behind `cfg.starter`.
2. Is fade-covered `warp` inside one map (E7) acceptable, or should cutscenes always walk the player?
3. Skippable cutscenes on first viewing (P5 suggests yes), or only on replays?
4. Text speed: 50 chars/s (the 2D value) or faster by default on PC?
5. Quest log: a Tasks tab on the map overlay, or only 04's objective line?
6. About 20 errand quests in v1, or only the 6 claims?
7. Build the deferred text front-end for scripts once content volume is known?
8. Should `opt.tierShift` (05 K10) move from save flags to `STORE`, as a preference? 21 D8 and 28 A1 keep it a save flag, and §3.1 follows them until the owner says otherwise.
