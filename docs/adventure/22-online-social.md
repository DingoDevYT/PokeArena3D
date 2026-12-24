# Adventure mode, section 22: Online and social

Section 22 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836: trading, friendly battles with adventure parties, gifts and codes, co-op exploration and the trust stance, on the PeerJS stack Online already runs. "01"-"26" cite those sections; **new** marks names that do not exist yet. Duel traffic figures are the 2D measurements in `../COMMS/PokeArena/docs/ONLINE.md`, whose netcode `public/sim/netsync.js` carries unchanged.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| L1 | Shape | **Link**: 1:1 by a 5-symbol code, for trade, friendly battle, gifts and trainer cards. **Walk together**: a star of ≤ 4 players sharing presence | Most social play is two friends; a 1:1 link needs no world authority |
| L2 | Transport | Online's stack through its globals: `loadLib(ONLINE.PEER, 'Peer')` (PeerJS 1.5.4), JSON channels `ctl` (reliable) + `fast` (unreliable), the `part` split, `ONLINE.CHARS`. Own peer prefixes `pa3d-link-`, `pa3d-walk-`. No MQTT listing | Proven paths; Online and the adventure never pair; code-only suits friends |
| L3 | Battle netcode | `NETSYNC` unchanged; a duel swaps its four send slots and restores them | Pure, host-authoritative, already predicts the guest |
| L4 | Tier | Link and gift codes: **v1, built last**. Walk together: **post-game build**, then open to anyone with `has.partner` | Deliberate change from 01 §6.4 / §7.2 (trading was post-game): Link is small and reuses everything |
| L5 | Trade commit | Both pick, both confirm twice (2D `N.trade`), then the **link host commits first**; a journal in both saves finishes an interrupted trade at the next link | No server, no atomic swap; one 0.1-0.3 s window remains, repaired by relinking |
| L6 | Trade placement | **Slot swap**: the arrival takes the given Pokémon's party or box slot | No "boxes full" case |
| L7 | Friendly battles | Adventure parties at **Free**, **Even** (default) or **Flat 50** levels; held items on, bag off; no EXP, money, friendship or HP consequence; W/L per friend. Arenas: the five code-built layouts or the host's unlocked keeper's grounds, never `victory`, `plant` or `tower` (§4.1) | Level and nature are the only stat inputs (11 P1), so normalising is exact. Those three themes load Let's Go map rips (03 G8) |
| L8 | Gifts | Link gifts (items, or one Pokémon). **Gift codes**: 12 symbols, matched by SHA-256 against `public/adventure/gifts.json`, delivered at the Centre's Ringpost counter | No server, no private key; the save is the trust boundary (§7) |
| L9 | Co-op scope | Presence, chat, shared hour and weather, host-owned wild groups, watching fights, face-to-face links. **Not** visiting a friend's world, co-op fights, shared story, 16 players, host migration | Every world is already local; a host leaving costs presence, not progress |
| L10 | Trust | Validate for safety and legality, never provenance; duels trust their host | Friends only, nothing at stake; `.sav` keys are public anyway |
| L11 | Privacy | Code only; the host accepts each joiner; block list; a note that peer-to-peer shows your network address | Strangers can't find a link |
| L12 | Names | Friends' nicknames and names shown after the chat filter; public Online keeps species names | Answers 11 Q9 |
| L13 | Public Online | Unchanged but for one arena fix and one hardening patch (§10); no "verified adventure party" flag | Nothing is verifiable without a server (answers 01 Q10) |

## 1. What is reused

| Existing | Where | Used for |
|---|---|---|
| `loadLib`, `ONLINE` (`PEER`; `CHARS`, 31 symbols without I, L, O, 0, 1; `MAX_MSG` 15,000) | `public/ui/online.js` L6-16 | Library loading, code alphabet, message cap |
| `rawSend`'s 12,000-char `part`s (≤ 64) and `onData`'s re-assembly | online.js L21-31, L75-81 | Ported into `link.ts` (both are bound to `NET.conn`) |
| The peer trust rule ("nothing is trusted as code or a URL"), `cleanTeam`, `cleanName`, `cleanAvatar` | online.js L40-47; `render.js` | The pattern for every validator |
| `NETSYNC` (`begin`, `end`, `reset`, `rematch`, `harvest`, `hostTick`, `guestTick`, `apply*`, `onInput`, `onPress`) | `public/sim/netsync.js` | Duels, unchanged |
| `onlineBattleUpdate`, `netPause`, `netResume`, `onlineRematch`, `onData`'s host branch | online.js L83-94, L423-472 | Ported to TS as `LinkDuel`: the originals call `netLeave()`, which jumps to `OnlineScene` |
| `startBattle(cfg)` with `cfg.me` / `cfg.guest`; `side.remote` → `remoteScript` | `public/sim/battle.js`; netsync.js `N.begin` | Side ownership |
| 2D `ADVNET` (`trade`, `pvp`, `filter`, `cleanMon`; wire `p`, `ps`, `w`, `claim`, `grant`, `bv`) | `../COMMS/PokeArena/src/adv-net.js`, `docs/ONLINE-ADV.md` | Protocols and the word filter, ported to TS |
| `R3D.cleanLook` / `resolveLook` | `docs/customiser/architecture.md` §12 | Looks from peers |
| touch.js's `SCENE.typing`, `SCENE.chatOn()`, `chat` button, `T.kbd()` | `public/ui/touch.js` | Phone chat, no touch.js edit |
| 02's arena path, `SaveStore` + Web Lock, script VM | 02 §6.3, §11, §12 | Duels, journal writes, gift delivery |
| `window.ARENAS` (8 rows in `public/ui/world3d.js`, from `src/data/arenas.json`), `buildArena()` and its `THEMES` table | `src/battle/arena.ts` L9-23 | Link duel arenas: five of the eight (§4.1) |
| `save.jid`, `AdvMon.uid` / `otId` / `pid` | 21 §2.1-§2.2, D9 | Every link identity: friends, blocks, journals, duplicates (§8) |

All Link and Walk code sits in the adventure's dynamic chunk (02 A10): Battle and Online players download nothing new.

## 2. Link sessions

### 2.1 Where

- **In the world**, at any heal point where the box is writable (11 §7.1): Pause → **Link**. Elsewhere the row is disabled: "Links open at a Centre or heal point."
- **From the slot screen**, with the save open (Web Lock held) and the world not loaded. An invite `?link=CODE` lands here after the slot pick.
- Needs `has.partner` (04 S04) and a writable save; a read-only tab (02 §11) can't link.

### 2.2 Handshake

1. **Host:** Open a link → peer `pa3d-link-` + 5 symbols (31^5 ≈ 28.6 M codes), retried 5 times on `unavailable-id` as `hostGame` does. The code lives 10 min.
2. **Guest:** Join → `ctl` and `fast` connections exactly as `joinGame` opens them; 15 s timeout with its wording.
3. Guest sends `hi`. The host sees an accept card (name, look bust, badges, dex, last linked) for 30 s: ACCEPT or an armed Decline. Blocked `jid`s (21 §2.1's journey id, sent in `hi`) are declined unseen.
4. Host answers `hi`. Both check `v` and the **dex signature** (FNV-1a over the sorted ids of `DEX.species`, `DEX.moves`, `ADV_DEX` and `items.json`). A mismatch ends the link: "Your games differ. Both refresh the page."
5. The **Link room** opens: Trade · Friendly battle · Give · Trainer card · Chat · Leave link. Requests arrive as a `zaToast` plus an Accept / Decline `ask`.

### 2.3 Limits

| Item | Value |
|---|---|
| Heartbeat | `hb` every 5 s on `ctl`; 15 s with no message = link lost (duel traffic counts) |
| Requests | One activity at a time; an `ask` lapses after 20 s (2D); ≤ 1 per 3 s |
| Rate caps | ≤ 30 `ctl` messages/s per peer, else the link drops; chat ≤ 1/s (burst 3); offers ≤ 2/s |
| Sizes | ≤ 15,000 chars per message; ≤ 64 parts; unknown `t` ignored |
| Traffic | Trade, gift, card: < 4 KB each. Duel: host upload ≈ 12 KB/s (ONLINE.md) |

## 3. Trading

### 3.1 Flow

1. One side asks, the other accepts.
2. **Offer:** one Pokémon each, from party or boxes (party only face to face in the field, §6). Not offerable: a `keep: true` gift (11 §7.1), one in an open journal record, the last conscious party member in the field.
3. Offers travel as `TradeMonWire` (§8) and are validated (§3.3). Changing an offer clears both confirmations (2D rule).
4. **Confirm** (`c1`), then **Final check** (`c2`). Each carries `mine` and `theirs`: FNV-1a hashes of both offers as that side sees them. Any mismatch clears the confirmations.
5. **Commit** (§3.2), then a 6 s scene on the `Stage` turntable (yours recalls, a ball crosses, theirs emerges, `zaMarquee` "{species} arrived from {name}!"), skippable after 1 s. The save is already written.

### 3.2 Commit and journal

```
guest: journal {id, st:'sent', give, get: hostMon} → SaveStore.write → send c2
host:  own c2 sent + guest c2 hashes match → swap + journal {st:'applied'} in one write → send commit{id}
       write fails → send abort{id}; nothing changed
guest: commit → swap, drop the record, write → send ack{id}        abort → drop the record
host:  ack → drop its record at the next write
```

| Link lost | Host | Guest | Next link with the same `jid` (`tj` exchange) | Never relinked |
|---|---|---|---|---|
| Before the host has the guest's `c2` | unchanged | `sent` | Host answers `abort`; guest drops it | "Forget it" on the guest's card: consistent |
| After the host applied, before `commit` arrives | `applied` | `sent` | Host answers `commit`; guest applies | Guest keeps its own, lacks the host's: the one inconsistent window (one-way latency plus a write, 0.1-0.3 s) |
| After the guest applied, before `ack` | `applied` | done | Guest reports nothing open; host drops it | Consistent |

Host records keep 7 days, guest records until resolved or forgotten. At most 8 open records per save: a ninth trade waits.

### 3.3 Validating an arrival (`cleanTradeMon`, pure)

Validators build fresh objects from allow-listed fields. **Refuse** rejects the offer ("Their Pokémon can't be received: {why}"); **fix** repairs the field.

| Field | Rule |
|---|---|
| JSON size | ≤ 2,048 chars, else refuse |
| `species` | In `DEX.species`, in `src/data/roster.json` (has a model), in `ADV_DEX`; not `flowery` (11 §7.4). Else refuse |
| `level` | Integer 1-100, else refuse |
| `exp` | Clamped into `[expFor(L), expFor(L+1) − 1]` for its growth rate (fix) |
| `moves` | 1-4 distinct ids in `legalMoves(sp)`; invalid ones dropped; none left → refuse |
| `ability` | One of the species' abilities, hidden included (05 K7); else slot 0 |
| `item` | `''` or a held item in `DEX.items`; never `k_*`, `tm_*` or a bag-only item; else `''` |
| `pid`, `otId` | `pid` a u32; `otId` 16 hex, the `jid` of the journey that caught it (21 §2.2), kept as sent. Else refuse |
| `nature`, `ball`, `gender` | A `DEX.natures` key, else `hardy`; a ball id or `cherishball`, else `pokeball`; gender must fit `ADV_DEX[sp].genderRatio`, else recomputed from `pid` (11 P11) |
| `ot`, `nickname` | `ot`: `[\w .'-]`, 1-12; nickname: 11 §6's `nick()`; both through the chat filter |
| `met` | 21 §2.2's shape: `{ zone: known id or 'link', day ≥ 1, level 1-100, how: 'starter' \| 'catch' \| 'gift' \| 'trade' }`, else `{ zone: 'link', day: today, level: L, how: 'trade' }` |
| `taught`, `cnt` | Legal tutor / heirloom moves only; integer counts 0-1e6 |
| `uid`, `hp`, `hpMax`, `status`, `evo` | Ignored: the receiver gives the arrival its own `uid` (`save.nextUid++`, 21 §2.2), full HP (`hp = hpMax`, 21 D10) and no status; evolution is re-checked |
| Duplicate | `(otId, pid)` already in the receiver's party or boxes → refuse: "You already have this Pokémon." It is the only pair a trade preserves (`uid` is per journey, 21 D9). A false match needs two Pokémon from one journey with the same 32-bit `pid`, and costs one refused trade |

### 3.4 On arrival

- **Trade evolutions** (11 P9): `on: 'cord'` edges fire with no Ringcord (15 E10; 11's Linking Cord); a held trade item (King's Rock, Metal Coat …) fires its edge and is consumed; Karrablast for Shelmet evolves both; an Everstone blocks. 11 §4.4's evolution follows the trade scene.
- **Identity:** `ot`, `otId`, `pid`, `ball`, `met` kept; a new `uid` from the receiver's `nextUid`; `via = { jid, name, day }` added (the sender's journey); `friend` resets to `ADV_DEX[sp].happy` (the bond is with whoever raised it); the nickname stays, locked (11 §6).
- Dex seen and caught; the follower swaps if slot 0 changed (02 `MonView.adopt`); autosave; `friends[jid].trades++`; bus event `trade`.

## 4. Friendly battles

### 4.1 Rules

The host sets them; the guest sees them before accepting.

| Rule | Options | Default |
|---|---|---|
| Levels | Free (own levels) · Even · Flat 50 | Even |
| Team | Full party · Pick 3 | Full party |
| Arena | The five code-built layouts, `LINK_BASE` (§8): Sunlit Grove (`grove`), Tidepool Shore (`shore`), Ember Crater (`crater`), Frostpeak Pass (`pass`) and Lanternfair Square (`plaza`, tower hidden, 03 §9). Plus any `gNN.k` in the host's `save.unlocks.arenas` (05 §1.5, 21 §2.1). Never `victory`, `plant` or `tower` | Random of the five |

- **Even:** `cap = min(top level of party A, top level of party B)`; each member fights at `min(level, cap)`. Example: 44/41/40 against 22/20/19 becomes 22/22/22 against 22/20/19.
- **Flat 50:** every member at 50, Team Builder's default (`blankSet`).
- Moves, ability, item and nature are kept; `makeMon()` rebuilds stats and HP from species, level and nature alone (no IVs or EVs, 11 P1).
- **Pick 3:** both see both parties (portrait, level after the rule, held-item square) and pick 3 within 45 s; a timeout takes the first 3 in party order.
- **Arena list:** `LINK_BASE` is an allow-list, not `ARENAS` minus a deny-list, so a theme added to `src/data/arenas.json` later stays out of Link duels until someone lists it. The three rows left out resolve through `THEMES` (`src/battle/arena.ts` L9-18, looked up by `ar.id` at L21) to `buildVictory`, `buildPlant` and `buildTower`, which call `buildLgpe()` (`src/battle/arenas/lgpe.ts` L55); its `loadMap()` fetches `public/world/maps/<id>.glb` (L41), a Let's Go map rip. 03 G8 and §8 rule 13 keep them out of adventure content, and 26 Q8 drops them from the Exchange for the same reason.
- **Resolving:** both sides build the arena with `linkArena(id)` (`duel.ts`). `plaza` becomes 03 §9's `{ ...row, adv: true, name: 'Lanternfair Square' }`, so the tower hides on both screens and every Link screen shows that name, never the Battle vs CPU one; a `gNN.k` comes from `src/data/adventure/arenas.json`, whatever the guest has unlocked (§12). `cleanDuelRules` (`wire.ts`) refuses any other id in `ask.rules`, and the guest refuses a `du:start` whose `arena` breaks the accepted rule (`'random'` must give one of `LINK_BASE`), so a modified or mismatched host build can't send its guest into a map rip. Public Online is untouched and keeps all 8 (§10).

### 4.2 On NETSYNC

- **Teams** travel as Team Builder sets (01 §7.3) built from the party at full HP: fainted members play, nothing is written back. Each side applies the level rule to both raw teams and refuses a mismatch. `cleanLinkTeam` checks species (DEX + roster), moves (`legalMoves`), ability (the species'), item, nature and 1-6 members.
- **Start:** the host sends `du:start`, with a `'random'` arena rule drawn from `LINK_BASE` at that moment. Both run 02's arena path (0.25 s fade, `setStage(null)`, `Battle3D.load(cfg)`) with `cfg = { arena: linkArena(du.arena), weather: '', player: hostSide, cpu: { ...guestSide, remote: true } }`; the guest runs `NETSYNC.reset()` and adds `me: 1, guest: true`, as `hostStart` and `onData`'s `start` branch do. Progress travels as `{t:'load', p}`; the host waits for `ready` (cap 120 s, as `onlineBattleUpdate`), then sets `B.countdown = 3`. Looks go through `R3D.cleanLook`.
- **Send slots:** `LinkDuel.begin()` saves `NETSYNC.send`, `sendFast`, `backlog` and `ctlBacklog` and points them at the link (`ctl`, `fast`, `dataChannel.bufferedAmount`). `end()` calls `NETSYNC.end()` (which also restores `AUDIO.play`) and puts the slots back. `NET` is never written, so `netLeave()` never runs inside the adventure.
- **Per frame:** host `updateBattle(dt)`, `NETSYNC.harvest()`, `NETSYNC.hostTick(dt)`; guest `NETSYNC.guestTick(dt)`. Pause is the host's `B.paused`; the pause overlay offers Resume to whoever paused, and Leave link battle.
- **End:** no item wheel or ball ring during the fight (Online parity). Results use VISUAL-PLAN's `zaResultsNet` (REMATCH for the host, LEAVE); only `friends[jid].duels` and `stats` are written; the arena stage is released. A lost link ends it with no record.

### 4.3 Field duels (Walk together only)

Walk up to a friend (≤ 4 m), E → Challenge. The challenger hosts over a direct link (2D rule). Both must share a resident zone, outside fights and cutscenes.
- **Box:** each side runs `cutBox(grid, a, b, { noFlee: true })` (02 §6.1, pure) from `{zone, a, b}` in cm and compares an FNV-1a of `mask` + `terrain.h`; on a mismatch the host sends its `FieldArena` (≈ 30 KB, 3 parts).
- The zone's weather; `B.countdown = 3` with no `B.adv`, so the 3-2-1 plays; §4.1's rules without Arena. Others watch through `bv` (§6.3).

## 5. Gifts and gift codes

### 5.1 Link gifts

From the Link room, one way, through §3.2's commit (`give` or `get` null):
- **Items:** ≤ 10 kinds, ≤ 99 each, only rows with `giftable` in `items.json`: medicine, balls, berries, held and evolution items, treasures. Never key items, TMs or money. Overflow past a stack cap is paid at the sell price (15's overflow rule).
- **One Pokémon:** §3.3 and §3.4 apply.

This is a deliberate exception to 15's "Online never changes the bag".

### 5.2 Gift codes

- **Format:** 12 symbols from `ONLINE.CHARS`, shown `RX7K-4QPM-W2ZD` (59.5 bits). Input is upper-cased and separators dropped; a symbol outside the set gets "Codes use A-Z and 2-9, without I, L or O."
- **Lookup:** `SHA-256('pa3d-gift|' + code)` (`crypto.subtle.digest`, or the pure-JS `ADVC` from `public/adv/savefile.js`) against `public/adventure/gifts.json`, fetched `no-cache` when the Link hub opens (≤ 16 KB). Only hashes ship.
- **Checks:** `from` / `until` against the device clock; `need`, a 02 §12 expression over flags; not yet redeemed in this save (`gift.<id>`). Five wrong codes lock the field for 30 s.
- **Delivery:** at the Ringpost counter (the Centre clerk) or the slot screen, a generated script runs `say`, `give` / `mon` (02 §12), `['set', 'gift.<id>', true]`, `['save']`: 04 §7's reward-behind-a-flag rule. A Pokémon comes in a Cherish Ball (10) with the gift's `ot` and, unless listed, 11 §3.2's creation moves. With party and boxes full, the parcel waits.
- **Issuing:** `tools/adv-gift.mjs` **new** (path-free): `node tools/adv-gift.mjs code <id>` draws a code with `crypto.randomInt`, writes its hash into that row and prints the code once. `tools/adv-check.mjs` validates every row (roster species, legal moves, known items, a compiling `need`).

Proposed rows (the owner sets the real ones):

| Id | Need | Contents |
|---|---|---|
| `ringday` | `has.partner` | Great Ball ×10, Potion ×5, Mill Loaf ×3 |
| `nightfloat` | `badges>=1` | Lantern Toffee ×3, Spell Tag |
| `wardenpup` | `has.partner` | Growlithe Lv. 10, Cherish Ball, OT "Wardens", holding Charcoal |
| `keeperring` | `champ` | Ringcord ×2, Rare Candy ×3 |

### 5.3 What codes are not

Anyone can read `gifts.json` and edit a save (§7); a changed device clock opens a dated gift. Codes stop casual discovery and make a shared moment; they are not access control. Each save slot redeems once.

## 6. Walk together (co-op exploration)

### 6.1 Scope

| Capability | Status | Why |
|---|---|---|
| See friends: look, follower, nameplate, emotes `!` `?` heart `...` (13) | Ships | 10 Hz positions |
| Chat: 16 quick phrases and emotes, plus text (80 chars) | Ships | 2D design |
| Shared hour, weather and crowds; host-owned wild groups | Ships | §6.4-§6.5; two friends never fight one Pokémon |
| Watching a friend's fight: 2 puppets at 8 Hz, HP ring, FIGHTING pennant | Ships, light | 2D `bv`; no move effects |
| Face-to-face trade, field duel, gift; friends on the pause map | Ships | §3-§5; friends meet on foot (no warps, 02 §12) |
| **Visit**: join at a friend's heal point, your story paused | Deferred (Q3) | Gates, skills and story are per save |
| Joining a friend's fight | Cut | Needs 3+ sides (09 B3) |
| Shared story, trainers, pickups, statics, elders | Cut | Per save (04 §8, 08 W10) |
| More than 4, server list, host migration | Cut | Friends only; 01's body budget; nothing to migrate |

**Estimated cost, one developer:** Link (§2-§5) 2-3 weeks; Walk together 4-6 weeks more, mostly host-side spawning, remote bodies and the 4-client test; Visit about 2 weeks on top.

### 6.2 Session

- **Host:** Link → Walk together → a code (`pa3d-walk-` + 5). Guests join from anywhere in their own world; the host accepts each one. Cap 4: a fifth gets `deny 'full'`.
- **Topology:** a star over `ctl` / `fast`. Every player also has its own PeerJS id (`pa3d-walk-` + 8 random) in the roster, so face-to-face links connect directly.
- **Worlds:** everyone plays their own save in their own world; only presence is shared. Story, NPCs, gates and scripts stay local, and others see `...` over a talking player (13).
- **Host loss:** 6 s silent (2D `LOST`). Remote bodies fade over 0.5 s, the local spawner adopts visible host-owned groups (no pop), local fights carry on: "{name} left. You're on your own again."
- **Hidden tabs:** a hidden host sends `hb` at 1 Hz (browsers throttle timers to about 1/s) and ends the session after 15 s. A guest silent for 60 s is dropped.

### 6.3 Wire

Ported from 2D `ADVNET`. Positions are region metres in dm.

| Msg | Direction, channel | Rate | Content |
|---|---|---|---|
| `p` | guest → host, `fast` | 10 Hz | seq, zone, x y z, yaw, gait, camera yaw and pitch, state (free · talk · fight · menu · away), follower x z yaw gait |
| `ps` | host → guest, `fast` | 10 Hz within 200 m, else 1 Hz | the other players |
| `w` | host → guest, `fast` | 8 Hz | wild members within 120 m: a keyframe every 2 s (`[gid, sp, form, shiny]`), then moved members (`[id, x, z, yaw, anim]`) |
| `hold`, `claim`, `grant`, `eng`, `bend` | `ctl` | events | §6.5 |
| `bv` | fighter → host → nearby, `fast` | 8 Hz | box centre once; 2 × `[sp, x, z, yaw, anim, hp%]` |
| `clk` | host → all, `ctl` | every 10 s and on join | game-hour total, rate (the host's day length) |
| `ro`, `look`, `say`, `emo` | `ctl` | events | roster; look (≤ 2 KB, `cleanLook`); chat; emote |

**Budgets:**
- Network: per-guest download ≤ 6 KB/s (the 2D target); host upload ≤ 24 KB/s at 4 players; host CPU ≤ 1 ms per frame extra.
- Bodies: drawn 150 ms behind, snapping past 8 m; ≤ 3 remote avatars, 3 followers and 4 fight puppets (2 fights; more get only the pennant), inside 01's 24-body cap. 01 §6.6's distances apply (full rate to 40 m, 15 Hz to 80 m, a pin past 90 m), only in the viewer's resident zones, and in an interior only for viewers in the same footprint.
- Warm-up: species and looks go through 02's `WarmQueue`; until warm, a body stays hidden and its pin shows.

### 6.4 Clock, weather, spawning

- **Clock:** the world reads the host's hour and rate; crowds (12 N12) and weather use the host's day. Your save's `clock.day` keeps counting your own days and never goes back, so rematches, the night market and `day.*` flags stay per save.
- **Weather:** `weatherAt(zone, slot)` is seeded by region and slot index, not the save's `rng` (a change to 02 §7 if it was save-seeded).
- **Clusters:** the host runs 08's spawner once per **cluster** (players within 90 m of each other) at one player's density, rejecting points in any member's camera frustum (from `p`). Guests' zones run from grids alone (`grid.bin.gz` + `spawnPts`; ≤ 9 extra, ≤ 16 MB).
- **Tags:** each group is spawned *for* one member in turn: that player's badges set level and form (08 §3), their Repel filters it, their shiny tally counts, and only they draw its aggression. Anyone may target it.
- **Local only:** statics, elders, bosses and `wild` script ops. Guests' own spawners are off while connected.

### 6.5 Engaging a shared group

- **Hold:** lock-on sends `hold {g}`; the host grants it if the group is free (TTL 5 s, renewed every 2 s while locked).
- **Claim:** a send-out with a hold starts at once, locally, and turns the hold into a claim, so 01's ≤ 100 ms start stall holds. Without a hold: "Someone else is going for it."
- **Host-started:** contacts and ambushes are the host's decisions. It sends `eng {g, pid, kind}` at the start of the 0.8 s telegraph (01 P3), and the target's client starts the fight on contact.
- **During:** the fight runs on the starter's machine (answers 02 Q4), and only the starter throws balls (10).
- **After:** `bend {g, res}` removes or releases members with 08 §5.3's cool-downs. A claimer silent for 6 s releases its group.

## 7. Security and cheating stance

There are no accounts, no ranking and no shared economy. The trust boundary is each player's own save, which they can already edit. The design keeps every client safe from bad data and keeps link features consistent. It does not try to stop a friend from cheating.

| Threat | Stance | Mechanism |
|---|---|---|
| Malformed or hostile messages (crash, NaN, huge payloads, `__proto__` keys) | Never breaks the game | Allow-listed fields copied into fresh objects, never `Object.assign(x, peerObj)`; `Number.isFinite`; size caps; unknown types ignored; try/catch per message |
| Injection | Impossible by construction | Canvas `text()` only; every id looked up in our own tables; no URL or path from a peer |
| Strangers | Kept out | No listing; codes live 10 min; the host accepts each joiner; block list (≤ 64 `jid`s) |
| Edited saves, forged Pokémon | Allowed | `.sav` is sealed with a key in public code (01 §6.7): tamper-evident, not secret. Only shape and legality are checked |
| Duplication through trades | Minimised | Coordinated commit, journal, the `(otId, pid)` refusal |
| A host altering its duel sim; co-op speed hacks | Accepted | Nothing at stake; claims are first come |
| Chat abuse | Mitigated | 2D `ADVNET.filter`, rate cap, mute, block |
| Network exposure | Disclosed | WebRTC shows each peer's address to the other and to the PeerJS cloud; first-use note; no MQTT |
| Gift-code guessing | Impractical | ≈ 4 × 10^17 hashes per code on average; payloads are public anyway |
| Version skew | Refused | `v` and the dex signature |

## 8. Data

```ts
// src/adventure/net/types.ts (new). The validators in wire.ts are pure, so tools/link-check.mjs runs them under node (02 §2).
type Jid = AdvSave['jid'];                             // 21 §2.1: 16 hex from crypto.getRandomValues at New Journey. Links add no id of their own
interface LinkSave {                                   // AdvSaveV1.link?: optional with a default, so no `v` bump (21 §6.1; as 05's save.hof)
  friends: { jid: Jid; name: string; last: string; trades: number; duels: [won: number, lost: number] }[];   // ≤ 32 journeys, newest first; a friend's second journey is its own row
  blocked: Jid[];                                      // ≤ 64
  journal: TradeRecord[];                              // ≤ 8
  stats: { trades: number; gifts: number; duels: number; wins: number };
}
interface TradeRecord {
  id: string; with: Jid; name: string; role: 'host' | 'guest'; st: 'sent' | 'applied'; at: string;
  give: { uid: number } | null;                        // null: I only receive. Mine, by 21's uid; not offerable while the record is open
  get: TradeMonWire | null;                            // null: I only give. Cleaned (§3.3); it takes my next uid when applied
}
interface AdvMon { via?: { jid: Jid; name: string; day: number } }   // added to 21 §2.2's AdvMon, whose otId (required) is the catching journey's jid
type TradeMonWire = Omit<AdvMon, 'uid' | 'hp' | 'hpMax' | 'status' | 'evo'>;   // uid is per journey (21 D9): the receiver assigns its own
interface TeamSet { species: string; level: number; moves: string[]; ability: string; item: string; nature: string }
export const LINK_BASE = ['grove', 'shore', 'crater', 'pass', 'plaza'] as const;   // §4.1: code-built themes; none calls buildLgpe()
type LinkArenaId = (typeof LINK_BASE)[number] | `g0${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}.k`;   // gNN.k: the host's unlocks (05 §1.5)
interface DuelRules { level: 'free' | 'even' | 'flat50'; team: 'full' | 'pick3'; arena: LinkArenaId | 'random' }   // random: drawn from LINK_BASE at du:start
interface CardWire { name: string; badges: number; dex: number; playH: number; lead: string; title?: string; idNo: number }   // idNo: parseInt(jid.slice(0, 8), 16) % 100000, shown as 5 digits
type LinkMsg =
  | { t: 'hi'; v: 1; dex: string; jid: Jid; mode: 'link' | 'walk'; card: CardWire; look: unknown }
  | { t: 'ok' } | { t: 'deny'; why: 'full' | 'version' | 'data' | 'declined' | 'busy' } | { t: 'hb' } | { t: 'bye' }
  | { t: 'ask'; k: 'trade' | 'duel' | 'gift'; rules?: DuelRules } | { t: 'ans'; k: 'trade' | 'duel' | 'gift'; ok: boolean }
  | { t: 'tr'; k: 'offer'; mon: TradeMonWire | null } | { t: 'tr'; k: 'c1' | 'c2'; mine: string; theirs: string }
  | { t: 'tr'; k: 'commit' | 'abort' | 'ack'; id: string } | { t: 'tr'; k: 'x' }
  | { t: 'tj'; open: { id: string; st: TradeRecord['st'] }[] }
  | { t: 'gf'; items: [id: string, n: number][] }
  | { t: 'du'; k: 'start'; rules: DuelRules; arena: LinkArenaId; host: TeamSet[]; guest: TeamSet[]; looks: [unknown, unknown] }   // raw sets; both sides apply rules.level; arena is never 'random'
  | { t: 'du'; k: 'pick'; idx: number[] }
  | { t: 'say'; s: string } | { t: 'emo'; e: '!' | '?' | 'heart' | '...' };
// a duel also carries NETSYNC's own messages unchanged: in, act, s, teams, fx, pause, resume, pick, ready, load, rematch
```

```jsonc
// public/adventure/gifts.json (new; fetched, not bundled, so a gift ships with one pushed file)
{ "v": 1, "salt": "pa3d-gift",
  "gifts": [
    { "id": "wardenpup", "hash": "<64 hex, written by tools/adv-gift.mjs>", "need": "has.partner", "text": "gift.wardenpup",
      "from": "2027-01-01", "until": "2027-02-28",                                  // optional, device clock
      "items": [["greatball", 10]],                                                  // optional: [item id, count][]
      "mon": { "species": "growlithe", "level": 10, "ot": "Wardens", "ball": "cherishball", "item": "charcoal" } } ] }   // moves optional
```

**Settings rows:** Link chat (Text · Quick phrases · Off), Show friends' nicknames (on). **Controls** (proposed; the controls section owns them): Enter opens text chat; T or D-pad right holds the quick-chat radial (D-pad up and down stay the wheel and ball, 09 §3.4).

## 9. UI

VISUAL-PLAN kit only, with no new tokens.

| Screen | Build |
|---|---|
| Link hub | `zaHeader('LINK')` with `ph-link` on `zaBg('link')`. Left: `zaArtCard`s OPEN A LINK and JOIN A LINK in Online's columns (360u at x 96 and 480). Right: `zaRow`s Walk together, Gift code, Recent friends (value "2 days ago"; no online status without a server) |
| Code wait and entry | The Wait layout: 5 cells in `ZADisp` 72u, COPY CODE, COPY INVITE LINK (`?link=`). Inline typing on a keyboard, `zaKeyboardOpen` on a pad, never `window.prompt` (VISUAL-PLAN §2.7) |
| Accept | Trainer card in a `zaInfoCard` (`zaBust`, badges, dex, ID No., link record), `zaPrimaryBar` ACCEPT, armed Decline |
| Trade | List + detail (96-656 · 720-1440): `zaTabs` Party · Boxes on the left; their offer as a `zaInfoCard` with the `R3D.showcase` turntable and 4 `zaMoveCard`s; mint `zaPennant`s OFFERED, THEY CONFIRMED; `zaPrimaryBar` CONFIRM TRADE, then FINAL: {A} FOR {B} |
| Duel rules, Pick 3, Give | `zaRow` cycles (Arena: Random, the five layouts by name, then the host's unlocked grounds) and carets (1-99); `zaSideSlab` rows with `zaLvPill`s; a 45 s `zaMeter`. Gift code: 3 cells of 4 |
| Walk together HUD | Nameplates in `ZABody` 18u on `hudSlab` within 40 m; minimap pins; a chat `strip`, 6 lines, fading after 8 s; the quick-chat radial in `drawWheel3D`'s style |

New glyph: Phosphor `arrows-left-right` (trade). `ph-link`, `ph-gift`, `ph-users-three` and `ph-chat-circle-dots` already ship in `public/assets/ui/icons/`.

## 10. Changes to existing code and designs

**Existing files**

| File | Change |
|---|---|
| `tools/import-ui.mjs`, online.js patch list (L168-176) | **`base arenas`:** `hostStart`'s `pick(ARENAS)` (online.js L112) → `pick(ARENAS.filter(a => !a.adv))`. Public Online keeps today's 8 layouts and stops drawing the gym arenas 05 §1.5 appends for players with unlocks; it is not adventure content, so its list is otherwise unchanged. This is not the Link filter: Link duels never call `hostStart`, and §4.1's list (`LINK_BASE` plus unlocked `gNN.k`, no `buildLgpe()` theme) is enforced by `duel.ts` and `cleanDuelRules`. **`arena id`:** `start` (L117) adds `aid: arena.id`; the guest (L96) resolves `ARENAS.find(a => a.id === m.aid) \|\| ARENAS[m.ai \| 0] \|\| ARENAS[0]`. Today a host could pick one of 05 §1.5's per-save gym arenas that its guest lacks. **`ability check`** (hardening): `cleanTeam` blanks an ability the species lacks |
| `public/ui/za-theme.js` | `zaAutoPause` also returns while `window.R3D?.adventure?.netLive`, as it does for `NET.role`; `Object.assign(ZA_DESC, …)` for Link, Trade, Friendly battle, Give, Gift code and Walk together |
| `src/game/globals.d.ts` | Declare `loadLib`, `ONLINE`, `NET`, `confirmChoose`, `updateBattle`, and a typed `NETSYNC` (the §1 members) in place of `any` |
| `src/r3d.ts` | 02's `Adventure` gains `readonly netLive: boolean` |
| `tools/src/icons-src/build-icons.mjs` | Add `arrows-left-right` |
| `.gitignore` | Whitelist `tools/adv-gift.mjs` and `tools/link-check.mjs` |
| `public/sim/netsync.js`, `battle.js`; `public/ui/online.js` beyond the patches; `core.js`, `ui.js`, `touch.js`, `render.js` | None |

**New:** `src/adventure/net/` (`types.ts`, `link.ts`, `wire.ts`, `trade.ts`, `duel.ts`, `gift.ts`, `walk.ts`, `remote.ts`, `chat.ts`); `src/adventure/ui/menus/` (`link.ts`, `trade.ts`, `duel.ts`, `give.ts`, `card.ts`); `public/adventure/gifts.json`; `public/adventure/dialogue/en/gift.json`; `tools/adv-gift.mjs`; `tools/link-check.mjs`.

**Designs**

| Design | Change |
|---|---|
| 01 §6.2-6.4, §7.2 | Link and gift codes move to v1 (built last); Walk together caps at 4, no host migration. Trades and gifts are the exception to "online results never touch a save" |
| 01 §10 | Post-game online criterion: 4 clients, one grant per contested group, solo fallback ≤ 6.5 s, ≤ 6 KB/s per guest |
| 02 §3 | `typing: boolean` (code, chat or gift entry open); `chatOn()` true while walking together; duels report `mode: 'battle'` |
| 02 §4 | Overlays `link`, `linkWait`, `linkAccept`, `linkRoom`, `trade`, `tradeScene`, `duelRules`, `duelPick`, `give`, `giftCode`, `chat`; `Fsm.net?: 'host' \| 'guest'`; the arena path also runs from the slot screen |
| 02 §7 | Spawner `remote` mode fed by `w`; wild AI split into a pure brain and a view (shadow zones); weather seeded by region |
| 02 §8 | Events `{ t: 'link'; st: 'up' \| 'down'; with: Jid }`, `{ t: 'trade'; gave: string; got: string; with: Jid }`, `{ t: 'gift'; id: string }` |
| 03 §8 rule 13 | Its arena scan also covers `LINK_BASE` and every `LinkArenaId` (§4.1, §8): Link duels are adventure content |
| 05 §1.5 | Arenas appended to `window.ARENAS` carry `adv: true` |
| 08 §5 | Cluster spawning and per-member tags (§6.4) |
| 11 P9, §5, §6 | Real trades fire `cord` edges; friendship resets to base on arrival; arrivals' nicknames are locked |
| 14 §3.1 | A `gift.*` family: save scope, written only by the Ringpost script |
| 15 §1 | `ItemDef.giftable?: boolean`; link gifts change the bag |
| 21 §2.1-§2.2 (superseding 01 §7.3, 11 §8) | `AdvSaveV1.link?`; `AdvMon.via?`. No identity of 22's own: friends, blocks, journals and the card's ID No. use 21's `jid`, journals find Pokémon by `uid`, an arrival takes the receiver's next `uid`, and `otId` stays 21's required field |

## 11. Checks

`tools/link-check.mjs` **new**, under node, over an in-memory pair (80 ms one way, 5 % loss on `fast`):
1. **Trades:** 2,000 trades, the link cut after each message in turn. After a relink each Pokémon is in exactly one save; without one, only §3.2's second row differs.
2. **Validators:** 20,000 mutated `TradeMonWire`, `TeamSet` and `DuelRules` payloads (wrong types, NaN, 1 MB strings, `__proto__` keys, unknown ids): no exception, no prototype change, every output passes 02 §11's save validator.
3. **Duels:** the 2D `tools/net-check.mjs` profiles through `LinkDuel`: both trees end equal; the slots are restored.
4. **Codes:** tool and client hashes agree; every `gifts.json` row validates.
5. **Walk together** (the 2D `tools/adv-net-check.mjs` at 4 clients): one grant per contested hold; ≤ 6 KB/s per guest, ≤ 24 KB/s host upload; after a host drop, every guest is solo within 6.5 s and no wild body pops.
6. **Arenas:** every `LinkArenaId` resolves through `THEMES[ar.theme ?? ar.id]` to a builder with no `buildLgpe(` call (03 §8 rule 13's scan); an `ask` or `du:start` naming `victory`, `plant`, `tower` or an unknown id is refused, as is a `du:start` that breaks its accepted rule; `linkArena('plaza')` carries `adv: true` and the name Lanternfair Square.

## 12. Edge cases

- **Trading slot 0:** the follower swaps after the trade scene; arrivals are at full HP, so none arrives fainted.
- **Unequal teams** (1 against 6): allowed, as in Online. Pick 3 brings what it has.
- **A host's gym arena** is built by the guest from `src/data/adventure/arenas.json`, whatever its own unlocks.
- **Code before `need`:** "This parcel can't be delivered yet." The code stays unused.
- **A save write fails during a trade:** the host sends `abort`; on the guest, 02 §11's failure path (toast and `.sav` export) keeps the record in memory.
- **A host offers `victory`, `plant` or `tower`** (a modified or mismatched build): the guest's `cleanDuelRules` answers the `ask` with `ok: false` before it is shown, and the host's toast reads "They can't use those battle rules."
- **A blocked player starts a new journey:** new `jid`, not blocked (best effort). An imported copy of a blocked journey (21 §7) keeps its `jid` and stays blocked.
- **Two copies of one journey link** (21 §12): both send the same `jid`. Allowed; §3.3's duplicate rule refuses any Pokémon both copies still hold.
- **A coded Link while walking together** closes the walk session first, after a prompt; face-to-face links don't.

## Assumptions

1. The PeerJS cloud and public STUN stay free and reachable; strict NATs fail as in Online (no TURN server).
2. 02's pure modules (`cutBox`, the grid, the save validator) give identical results on every client with the same data.
3. The customiser ships `R3D.cleanLook` (customiser §12), and all looks warm once per session.
4. 08's spawner and wild brains can run without a renderer, given a grid and `spawnPts`.
5. Weather slots can be seeded by region (02 is silent).
6. A Centre clerk NPC can host the Ringpost script (12). Gifts carry no look unlocks: the customiser has no locked parts.
7. Classic-script top-level bindings (`loadLib`, `ONLINE`, `NETSYNC`, `NET`) are reachable from TS by bare name (02 assumption 7).
8. `crypto.subtle` exists on the HTTPS site; `ADVC` covers plain-http dev.

## Open questions

1. Link in v1 (built last), or post-game with the rest of online (01 §6.4)?
2. Walk together for 4 players (here) or 16 (01, the 2D design)?
3. Add **Visit** (join at a friend's heal point, your story, pickups and trainers paused, home again on leaving) for about 2 more weeks?
4. Default friendly-battle levels: Even, Flat 50 or Free?
5. Friendship reset on trade (here), or kept?
6. Should traded Pokémon earn EXP × 1.5, as a reason to trade?
7. An opt-in "friends online" list on the public MQTT broker, to join without a code?
8. Money in link gifts: none (here) or capped?
9. Who issues gift codes, and may a gift carry a species outside Cirra's spawn tables?
10. Friends' nicknames shown by default?
