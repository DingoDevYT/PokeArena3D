# Adventure mode, section 19: Time of day, weather and ambient life

Section 19 of `docs/adventure/`, draft of 2026-12-24 against `main` at 0c8b6836 (working tree read the same day): the game clock, lighting per time, weather per area and its effect on spawns, fights and people, time-gated events, ambient life, the state ambience audio reads, and the cost of each. Two-digit numbers ("08", "20") cite those sections; map ids are 03's; **new** marks names that do not exist yet. 08 owns the encounter tables and the wild AI, and 20 owns ambience: §3.4 and §7 list only what this section feeds them and restate none of their numbers.

## 0. Decisions

| # | Topic | Choice | Rationale |
|---|---|---|---|
| T1 | Clock | A game clock in the save (01 `save.clock`), ticked by 02's fixed loop | Story times (04 S00 at 05:40); pause stops time (01 §6.7); deterministic tests |
| T2 | Day length | 24 real minutes by default (1 game minute = 1 s, 02 §7); Settings 24 / 48 / 72 (01 §7.2). Numbers here are game hours | 01, 02 and the 2D game agree |
| T3 | Blocks | 12's eight blocks and edges, confirmed | 12 left the edges to this section |
| T4 | Light | One evaluator, `src/world/daylight.ts` **new**, for the overworld and arenas; values only | 02 §5.4, 07 W9; 05's Champion blue hour, PLAN 3D-7 (`docs/improve/PLAN.md`) |
| T5 | Weather | A pure function of region, slot and zone weights: the 2D `ADVWX` roll, 4 slots a day, with fronts; never saved | Same sky on every client; reload-exact |
| T6 | Fights | Sim weather fixed at `begin()` (09 §3.6); night, fog and cloud change no rule | P1 |
| T7 | Spawns | 08 owns tables, roll, density and wild AI; this section supplies the block, the weather at a point and the events that re-check them (§3.4). No type default and no density factor: a table's `wx` row is the only weather weight | One owner; 08 §4's cells are what rolls |
| T8 | People | 12's routines gain weather filters and shelters | No new NPC model |
| T9 | Ambient life | Anonymous insects, birds, fish shadows: never a Pokémon, GPU-instanced, ≤ 5 draws | Life that never blurs P3 |
| T10 | Time skip | Rest at heal points, once per game day | No waiting for windows (P5) |
| T11 | Ambience | 20 §3 owns the sound, its levels (20 §6.1) and its bytes; this section writes only the state ambience reads and the `lightning` event (§7) | One owner for audio (20 U7) |

Deliberate differences: the clock stops in cutscenes (13's change to 02 §7); §3.1 replaces 07 §10.4's weather multipliers; 07's `light.ts` calls the engine-level evaluator.

## 1. The clock

### 1.1 Which clock

| | **A. Game clock (chosen)** | B. 2D compressed wall clock (`ADVW.hour()`: local real minutes mod 24) | C. Real time 1:1 |
|---|---|---|---|
| Pause, menus, hidden tab | Stops | Runs on | Runs on |
| Story at set times | `clock` op (14) | Impossible | Impossible |
| Waiting for a window | ≤ 24 min, or Rest (§1.4) | ≤ 24 min | ≤ 24 h |
| Shared sky online | Host clock (post-game) | Free | Free per timezone |
| Tests (02 `step(ticks)`) | Deterministic | Wall-clock bound | Wall-clock bound |

### 1.2 Model

```ts
// src/adventure/core/clock.ts (02 core/clock). Node-runnable: no three, no DOM.
type Block = 'sunrise' | 'morning' | 'midday' | 'afternoon' | 'sunset' | 'twilight' | 'midnight' | 'late_night';   // 12 §1.1
type Phase = 'dawn' | 'day' | 'dusk' | 'night';
interface ClockSave { day: number; hour: number; rest?: number }   // 01 save.clock; hour to 1/60; rest: day of the last rest
interface Clock {
  readonly day: number; readonly hour: number; readonly block: Block; readonly phase: Phase; readonly slot: number;   // slot: §3.2
  rate: number;                                  // game hours per real second = 24 / (60 × dayLen): 1/60 at 24 min
  tick(h: number): void;                         // 02 FixedLoop step; whole minutes plus an accumulator, no float drift
  set(hhmm: string, why: 'script' | 'rest' | 'dev'): void;   // forward only; emits 02's hour event with jump: true
}
```

- **Runs** only in 02 §7's `full` and `battle` sets: it stops in cutscenes (13: no scene relights halfway), dialogue, menus, pause, results, loading, a hidden tab and a read-only tab (02 §11).
- **Events.** Each hour emits 02's `{ t: 'hour'; h }` (`jump?: true` after `set`), carrying block and day edges to 14's `time` triggers, which fire once per jump. At 24:00 `day += 1` and `day.*` reset (14).
- **Start:** day 1, 05:40 (04 S00). **Online** (post-game): the host's clock (2D `adv-net`). **Dev:** `time 18:30`, `time +3`, `time speed 20`.

### 1.3 Hour rules in one place

| Block | Hours | Phase | Encounter shorthand (08 §2.1) | Crowd count (12 §4) | Music (`ZoneDef.music`) |
|---|---|---|---|---|---|
| sunrise | 05-07 | dawn | day | day | day |
| morning | 07-11 | day | day | day | day |
| midday | 11-14 | day | day | day | day |
| afternoon | 14-17 | day | day | day | day |
| sunset | 17-19 | dusk | night | day | day |
| twilight | 19-22 | night | night | night | night |
| midnight | 22-02 | night | night | night | night |
| late_night | 02-05 | night | night | night | night |

Rules owned elsewhere keep their hours: evolution "day" 06:00-17:59 (11), Dusk Ball 20:00-04:00 (15), night market and C02's toll 18:00-02:00 (15, 04). The 2D night (20:00-06:00) is superseded; lamps follow the light (§2.2).

Who reads which column: 08 picks its `day` or `night` list by the encounter shorthand (08 §2.1) and its `SpeciesOw.active` hours by block (08 §2.3). 20 keys its night track, night mix and one-shot shorthands on the music column through `MUSIC_NIGHT` (20 §2.3, §3.1), and that night is exactly the blocks whose phase is `night`. 14's `phase` key and §4's follower read the phase. Wild sight by time of day is 08 §7.1's, which replaces 10 §6's placeholder ranges.

### 1.4 Rest

- **Where:** heal points (03 `MapDef.heal`) and inns, via `svc.rest` **new** (`public/adventure/scripts/global/`), a `cut` script, so 14's forward-only `clock` op serves it.
- **Choice:** morning 07:00, midday 12:00, evening 18:00 or night 22:00, next occurrence. **Run:** 0.6 s to black; set the clock; lights snap, NPCs are placed (12), wild groups that no longer qualify go and the spawner refills (§3.4), weather and wetness jump to target, ambience snaps (20 §11); 0.6 s back.
- **Limit:** once per game day (`save.clock.rest`; again when `day > rest`), so day edges come at most every ~17 real minutes and daily resets can't be farmed. Refused in foreground scripts, League rounds (05 §3.1) and gym zones.

### 1.5 Readout

The UI section owns the HUD. A sky chip under 01 §4's minimap: a glyph (`sun`, `sun-horizon`, `moon-stars`, `cloud`, `cloud-rain`, `cloud-lightning`, `cloud-fog`, `snowflake`, `wind`) and "14:20" in `zaTabNum`; the four sim weathers sit on VISUAL-PLAN's weather squares, which pop (1.15 → 1, 200 ms) only when a fight's weather would change.

## 2. Lighting

### 2.1 Evaluator

Today `kit.ts lights()` returns only the sun (the hemisphere and ambient lights it adds are not returned), arena sky shades bake constants (`grove.ts`'s `haze.r`), `renderer.ts view()` fixes bloom radius and threshold (0.35, 0.82; strength 0.45 by default) and saturation 1.1, and `toon.ts` adds a fixed fresnel rim (`#fff7e6` × 0.32) over a 3-step ramp sampled by N·L, so bands follow the light's direction and intensity only scales them. `portrait.ts` has its own lights, so night never reaches the HUD head-cam.

```ts
// src/world/daylight.ts (new). Engine-level, like WIND: the overworld, arena themes and lab.html use it.
export const DAY = {                         // shared TSL uniforms; resetDay() restores the arena defaults below
  night: uniform(0), lampK: uniform(1), wet: uniform(0), snowAmt: uniform(0), rimK: uniform(1),
  sunDir: uniform(new Vector3()), moonDir: uniform(new Vector3()), skyTop: uniform(new Color()), skyHor: uniform(new Color()),
  cloud: uniform(0), stars: uniform(0), wxAmt: uniform(0), wxCol: uniform(new Color()), flash: uniform(0), rainbow: uniform(0),
};
export interface LightPreset { sky: string; ground: string; hemi: number; sun: string; sunI: number; dir: [number, number, number];
  ambient: number; fog: [color: string, near: number, far: number]; skyTop: string; skyHorizon: string }   // 07 §10.2; 03 §5.1 noon values
export interface DayKey { h: number; el?: number; az?: number; body: 'sun' | 'moon' | 'swap'; sunK: number; tint?: string; hemiK: number;
  sky?: [top: string, hor: string, mix: number]; fog?: [tint: string, mix: number, farK: number]; night: number; exposure: number; sat: number }
export interface LightRig { sun: DirectionalLight; hemi: HemisphereLight; amb: AmbientLight }   // from kit.ts lights() (§10)
// LightOut: sun colour, intensity, direction; hemi sky, ground, intensity; ambient; fog colour, near, far; background; DAY values; grade; bloom
export function evalLight(p: LightPreset, hour: number, wx: WxLook, indoor: number, fight: boolean, out: LightOut): LightOut;
export function applyLight(rig: LightRig, scene: Scene, view: View, o: LightOut): void;   // writes values; never adds or removes
export function resetDay(): void;
```

`WxLook` is §3.1's row, eased. `src/adventure/world/light.ts` (02, 07) evaluates at 10 Hz (preset blended over 50 m at biome seams, clock, weather, indoor blend) and eases each frame by `1 − exp(−dt/τ)`: τ 0.5 s, 0.15 s at doors, 0 under a fade. The keys (`DayKey[]`) and §3.1's table live in `src/data/daylight.json` **new**, hot-reloaded by Vite's JSON HMR.

### 2.2 Day keys

07 §10.2's hours, elevations, `sunK` and `night` stand; this adds azimuth (compass: 90 east, 180 south), two handover keys, colours and the grade (`exposure`, `sat` → `View.grade`: night is day-for-night). Tints multiply the preset's noon colours; `sky` and `fog` mix toward absolute colours by the given amount.

| h | el° | az° | body | sunK | tint | hemiK | sky top / horizon, mix | fog tint, mix, far × | night | exposure | sat |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 35 | 180 | moon | 0.18 | `#9fb4ff` | 0.35 | `#070d24` / `#1a2448`, 1 | `#1c2540`, 0.85, 0.8 | 1 | 1.25 | 0.82 |
| 5 | 8 | 255 | moon | 0.2 | `#9fb4ff` | 0.4 | `#101a40` / `#3b3a63`, 1 | `#2a2f4c`, 0.75, 0.75 | 0.9 | 1.2 | 0.85 |
| 5.75 | — | — | swap | 0.04 | — | 0.55 | interpolated | interpolated | 0.6 | 1.12 | 0.92 |
| 6.5 | 4 | 75 | sun | 0.55 | `#ffb27a` | 0.7 | `#5d7cc4` / `#ffb488`, 0.7 | `#e8b294`, 0.6, 0.85 | 0.3 | 1.05 | 1.0 |
| 9 | 30 | 120 | sun | 0.9 | `#fff0dc` | 0.95 | preset | preset, 0, 1 | 0 | 1 | 1.1 |
| 12 | 58 | 180 | sun | 1 | `#ffffff` | 1 | preset | preset, 0, 1 | 0 | 1 | 1.1 |
| 16 | 38 | 240 | sun | 0.95 | `#fff2df` | 1 | preset | preset, 0, 1 | 0 | 1 | 1.1 |
| 18.5 | 6 | 285 | sun | 0.6 | `#ff9a5a` | 0.65 | `#4a5fae` / `#ff8f5e`, 0.75 | `#e59a78`, 0.6, 0.95 | 0.4 | 1.05 | 1.05 |
| 19.25 | — | — | swap | 0.04 | — | 0.5 | interpolated | interpolated | 0.7 | 1.12 | 0.92 |
| 20 | 12 | 100 | moon | 0.18 | `#9fb4ff` | 0.4 | `#0d1638` / `#2a3462`, 1 | `#202a4a`, 0.8, 0.8 | 0.9 | 1.2 | 0.85 |
| 22 | 30 | 135 | moon | 0.18 | `#9fb4ff` | 0.35 | `#080e27` / `#1c264a`, 1 | `#1c2540`, 0.85, 0.8 | 1 | 1.25 | 0.82 |

- **Direction** to the light: (sin az · cos el, sin el, −cos az · cos el), x east, z south (03). The shadowed light uses `max(el, 14°)`, so dawn shadows never streak across 07's ±40 m shadow box; the sky disc uses the true elevation.
- **Handover.** Across a swap key the outgoing body keeps its last direction and the incoming one takes its next; the light switches at `sunK` 0.04 while hemisphere and ambient carry the scene, so the shadow jump is invisible. Nothing is added or removed (02 §5.4).
- **Fill:** hemisphere sky → `#22325e` and ground → `#141821` by `night`; ambient + 0.06 × `night`, so moon shadows are never black.
- **Lamps:** `lampK = max(smoothstep(0.2, 0.6, night), wx.lamps)`; a lamp lights when `lampK > 0.2 + 0.6 × hash(id)`, so a town lights over ~40 game minutes (§4's lamplighters override this).
- **Fight floor** (field fights, eased over 09's 0.6 s blend): at night `hemiK ≥ 0.6`, `exposure ≥ 1.2`, rim 1 and bloom strength 0.45 → 0.6 so moves blaze (wow #17); in any weather fog near ≥ 18 m and far ≥ 90 m.
- **Rim:** `DAY.rimK` is 0.55 at night (else 1), tinted toward `#9fb4ff` by `night × 0.5`; `Portrait` sets it to 1 for its own pass.
- **Indoors:** 07's `interior` preset with hemi × (1 − 0.25 × `night`) and `lampK` 1 at night, 0.3 by day. Caves ignore the clock.

### 2.3 Sky

`skyShade(dir, elev)` in `daylight.ts` shades the overworld dome (`kit.skyDome()`, 500 m, following the camera, 07) from uniforms: the `skyHor → skyTop` gradient by `smoothstep(−0.02, 0.45, elev)`; sun disc (`dot > 0.99975`) and glow (`pow(dot, 64) × 0.6`); moon disc (`0.99985`); clouds from `public/arena/tex/skydome01.png` by azimuth (as `grove.ts`), tinted toward `#2b3558` by `night`, darkened by `cloud`, drifting along `WIND.dir`; stars from a hash on `dir × 420` (~900), × `night × (1 − cloud)`; 03's skyline strip with its lamp channel × `lampK`; `wxCol` by `wxAmt` (PLAN 3D-7); `flash`; and `rainbow`, a 6-band arc 42° from the anti-solar point. 03's landmark proxies take `skyHor` on their colour and `lampK` on their emissive parts.

### 2.4 Night hooks

07 §10.3 stands (materials tagged `night: 'window' | 'lamp'` get `emissiveNode × NIGHT`; instanced halos and 4 m ground pools; no point lights), with `NIGHT` = `DAY.lampK`. Added: windows switch by instance hash, 70 % lit at twilight, 35 % at midnight, 10 % in the late night.

## 3. Weather

### 3.1 Kinds and looks

03's eight kinds. Multipliers apply to the time-of-day light. Rain, sun and sandstorm use PLAN 3D-7's numbers, so field and arena fights look alike; 07 §10.4's rain values (sun × 0.45, fog × 0.6) are replaced.

| Kind | Sim | sunK × | hemi × | Fog | Sky `wxCol`, amt; cloud | `WIND.strength` | `WeatherField` | wet / snow | lamps |
|---|---|---|---|---|---|---|---|---|---|
| clear | '' | 1 | 1 | preset | —; 0.25 | 1 | — | dries | 0 |
| cloudy | '' | 0.55 | 0.95 | far × 0.85; `#b8c2cf` 0.3 | `#aab4c2`, 0.5; 0.8 | 1.3 | — | dries | 0.1 |
| rain | rain | 0.35 | 0.7, cooler | far × 0.5, near × 0.8; `#6f7f96` 0.5 | `#6f7f96`, 0.75; 1 | 1.4 | rain 0.6 + splashes | wet in 20 s | 0.55 |
| storm | rain | 0.2 | 0.6 | far × 0.4, near × 0.7; `#4f5a6e` 0.6 | `#3f485a`, 0.9; 1 | 2.2 | rain 1, slant × 2; lightning | wet in 12 s | 0.85 |
| fog | '' | 0.6 | 1 | far × 0.35, near × 0.25; `#d8dde4` 0.8 | `#d8dde4`, 0.7; 0.5 | 0.4 | — | wet → 0.3 | 0.2 |
| snow | snow | 0.6, `#e8f0ff` | 1.1 | far × 0.6; `#dfe6f2` 0.6 | `#cfd8e6`, 0.7; 0.9 | 0.6 | snow 0.55 | snow in 60 s | 0.25 |
| sandstorm | sand | 0.6, `#ffb070` | 0.9 | near 8 m, far 45 m; `#c9a066` | `#c9a066`, 0.85; 0.6 | 3.0 | sand 0.75 | dries | 0.25 |
| sun | sun | 1.35, `#fff2d0` | 1.05 | far × 1.1; bloom threshold 0.72 | `#fff2d6`, 0.2; 0.1 | 0.7 | motes 0.12 | dries in 30 s | 0 |

Each kind's sound (beds, filters, thunder, the music dips) is 20's (§3.3, §2.3 rule 10); it cross-fades on this table's weights (§7).

- **Integrators:** `wet` dries in 90 s (30 s in sun), `snowAmt` melts in 180 s outside snow biomes. They feed 07 §5.3's splat (`mix(col, col × (0.62, 0.68, 0.8), wet × 0.7)`, roughness `mix(1, 0.4, wet)`) and arena terrains through `soak`.
- **Lightning** (storm, `k > 0.6`): every 6-14 s, the 2D envelope 0.5 / 0 / 0.35 / 0.14 over 0.34 s on `DAY.flash` plus 0.25 × that on exposure; a 24-segment additive bolt for 0.22 s at 170-1,700 m, and the event `{ t: 'lightning'; d }` (§7), on which 20 §3.3 plays thunder d / 343 s later: 0.5-5 s, 20's window, so the delay always matches the distance seen. Sky-only in fights, under `ZA.calm` and with "Weather effects: Reduced"; `View.flash` stays the sim's.
- **Rainbow:** a rain or storm slot ending in clear or cloudy between 07:00 and 17:00, sun under 42°: `rainbow` 0 → 1 → 0 over 90 s.

### 3.2 State: regions, slots, roll

Weather regions group 03's maps along the passes, so weather changes at a gap, never mid-town:

| Region | Outdoor maps |
|---|---|
| `south` | T01, R01, R02, R14, T04, S01, S02, I01, D08 |
| `basin` | T02, R03, R04a, R05a, R09a, R12a, D03 roof |
| `west` | R05b, T03, R06, D02 |
| `north` | R04b, R07, T05, R08, D04 pit, T06, R09b |
| `alpine` | R10, T07, R11a, D10b-c, L01, R15, D09 |
| `east` | R11b, R12b, T08, R13, D06a-b, S03 |

Caves, tower floors, interiors, exclusive and gym zones are `indoor`: clear, '' in fights (03 §12); `d05spill` has only its anchor weather. A zone's weights are its 03 band (`BiomeDef.weather`), overridable by `ZoneDef.weather`.

```ts
// src/adventure/world/weather.ts (new); pure, so tools/adv-check.mjs runs it under node
export type WxKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'sandstorm' | 'fog' | 'sun';
const AXIS: WxKind[] = ['sun', 'clear', 'cloudy', 'fog', 'rain', 'snow', 'sandstorm', 'storm'];   // fair → foul
const FOG_X = [3, 1, 1, 1.5];                       // per quarter: dawn mist (2D: slots from 4:00-10:00 × 3), night × 1.5
export const slotOf = (day: number, h: number) => day * 4 + (h < 5 ? -1 : h < 11 ? 0 : h < 17 ? 1 : h < 22 ? 2 : 3);
const h01 = (...k: (string | number)[]) => fnv1a(k.join('|')) / 2 ** 32;                            // as 2D ADVWX.rand
const roll = (reg: string, s: number) => (h01(reg, s, 'f') < 0.5 ? h01('cirra', s) : h01(reg, s));  // fronts
const kept = (reg: string, s: number) => (h01(reg, s, 'p') < 0.35 ? roll(reg, s - 1) : roll(reg, s)); // persistence
export function weatherAt(z: { region: string; indoor?: boolean; w: Partial<Record<WxKind, number>> }, day: number, h: number): WxKind {
  const s = slotOf(day, h);
  if (z.indoor || s < 8) return 'clear';                       // day 1's slots, to 05:00 on day 2, are fair everywhere
  const q = ((s % 4) + 4) % 4, w = AXIS.map((k) => (z.w[k] ?? 0) * (k === 'fog' ? FOG_X[q] : 1));
  let t = w.reduce((a, b) => a + b, 0) * kept(z.region, s);
  for (let i = 0; i < AXIS.length; i++) if ((t -= w[i]) < 0) return AXIS[i];
  return 'clear';
}
interface WxRuntime {                                // not saved
  zone: WxKind; kind: WxKind; k: number; from: WxKind; fk: number;   // two kinds cross-fading
  wet: number; snow: number; sim: '' | 'sun' | 'rain' | 'sand' | 'snow';
  pin?: { kind: WxKind; by: 'script' | 'anchor' | 'dev' };
}
```

- **Slots:** 4 a day, from 05:00, 11:00, 17:00 and 22:00: 5-7 real minutes each at 24-minute days (the 2D slot was 20 game hours). A 10-minute session sees 2-3 slots, a 2-hour one 20.
- **Fronts.** One number per region and slot, read through each zone's cumulative weights from fair to foul: at r = 0.97 the coast storms, the basin rains, the alpine band snows, the east has a sandstorm. Marginals stay uniform, so 03's percentages hold.
- **Precedence:** script `weather` op (14, restored at `end`) > anchor weather inside its footprint (03 `Anchor.weather`, SP2's `works.sluices`) > `ZoneDef.wxWhen` **new** (`{ when, kind }[]`) > the roll.
- **Transitions:** at a slot change the old kind fades out in 4 s and the new one in over 6 s (the 2D two-stage fade, longer); entering a zone with another kind, or an anchor flip, 4 s (14 §3.5); a dark or black door, 0.4 s with 07's preset blend; load, Rest and `goto`, instant.
- **Holes:** `WeatherField` drops particles inside up to 8 boxes (in-place `interior` footprints and porches within 40 m), so no rain falls into a room whose roof has faded. Forest zones (`ZoneDef.canopy` **new**, 0.5 in R05b, T03, R06a, D02) scale precipitation by 1 − canopy.

### 3.3 Weather in fights

- `simWeather()` (09 §2.2) returns `SIM[kind]` for the kind with `k ≥ 0.5` at the box centre: rain and storm → `rain`, snow → `snow`, sandstorm → `sand`, sun → `sun`, the rest ''. `startBattle` holds it (`weatherT` 1e9); 09 restores it after a weather move.
- The slot keeps rolling during a fight; precipitation follows `effWeather()` (09) while sky and light follow the slot, so Cloud Nine stops the rain without the sky flickering. At `battleOut` the world eases to the current slot in 4 s.
- With the fight floor (18 / 90 m), a foe 44 m away in fog is 64 % visible. The sim's own weather rules apply unchanged (`public/sim/battle.js`: Water and Fire × 1.5 / × 0.5 in rain and sun, Thunder, Hurricane and Blizzard hitboxes × 1.4, the speed abilities, sand chip of 1/16 per 2 s turn, Rock Sp. Def and Ice Defence × 1.5); the adventure adds none.

### 3.4 Time and weather in spawns

08 owns the encounter tables, the roll, density, despawn and the wild AI (08 §2-§7). This section owns the clock and the weather they read; it adds no spawn rule and restates none of 08's numbers. 08 §2.2's types import this section's `Block` and `WxKind`, so the two cannot drift. The fields that read them, and the one query 08 calls:

```ts
// 08 §2.2 (src/adventure/world/spawner.ts, new): the fields that read this section's types; 08 owns the shapes
import type { Block } from '../core/clock';          // §1.2
import type { WxKind as Wx } from './weather';        // §3.2
interface SpawnEntry { sp: string; w: number; sub?: string[]; when?: Block[]; only?: Wx[]; fixed?: true; group?: [number, number] }
interface EncounterTable {                            // id, map, zones, step, level, density, town, elder: 08 §2.2
  day?: SpawnEntry[]; night?: SpawnEntry[]; all?: SpawnEntry[]; surf?: SpawnEntry[]; fish?: SpawnEntry[];
  wx?: Partial<Record<Wx, Record<string, number>>>;   // weight multipliers by kind and species: the roll's only weather factor
}

// src/adventure/world/weather.ts (§3.2), new beside weatherAt(), pure
export function wxAt(rt: WxRuntime, pins: readonly WxPin[], p: { x: number; z: number }): WxKind;
//   a script or dev pin (rt.pin) wins; else a pin whose box holds p; else rt.zone (wxWhen, else the roll)
interface WxPin { box: [x0: number, z0: number, x1: number, z1: number]; kind: WxKind }   // the zone's 03 Anchor.weather footprints
```

| 08 reads | This section supplies |
|---|---|
| Which list, `day` or `night`, beside `all`, `surf` and `fish` (08 §2.1) | `clock.block`, through §1.3's encounter shorthand |
| `SpawnEntry.when` | `clock.block` |
| `SpawnEntry.only` and `EncounterTable.wx` (08 §3's roll) | `wxAt()` at the spawn point: the target kind, not the eased one, since spawns sit out of view |
| `SpeciesOw.active` and the sleep archetype (08 §2.3, §6.2) | `clock.block` |
| Senses (08 §7.1): day and night species, its weather factors, "away from lamps" | `clock.block`; `wxAt()` at the member; `lampLit(p)` **new** in `src/adventure/world/light.ts`: true within 4 m (§2.4's ground pool) of a `ZoneDef.lamps` lamp that §2.2's stagger or §4's lamplighters have lit, so "near a lamp" is where the player sees light |
| Elder and static presence (08 §10.2's `present`, §10.4) | `clock.block`; `wxAt()` at the den or anchor |
| Re-checks (08 §5.3's "Hours or weather" row) | 02's `hour` at each block edge and `{ t: 'weather'; zone; from; to; sim }` (§10). Rolled weather changes only at block edges (the slot edges 05, 11, 17 and 22 are block edges), so apart from zone entries, anchor flips and script pins a zone re-checks at most 8 times a game day |

Day 1 is fair everywhere (§3.2), so a new game rolls 08's clear-weather weights until 05:00 on day 2.

- **No type default.** 08 §3's roll ("keep the block's entries that fit the point, apply `wx`, then draw") multiplies by the table's `wx` row and by nothing else: this section adds no type affinity on top of a row or under it. On top, it would double rows 08 already wrote type-wide (R13's sun row, "every Fire entry ×1.5", would become ×2.25; R01's rain Psyduck ×3). Under it, as a default for species a row does not name, it would move every unnamed species (in R01's rain, Caterpieᴮ × 0.6 and Pidgeyᴮ × 0.7), so 08 §4's cells would stop being what rolls and 08 §13's Grade A shares would shift where no check looks. §10 asks 08 §3 to say so.
- **No density factor.** 08 §5.2's target has no night or weather term, and this section adds none. 08 makes storms and fog worth going out in (R04's Electabuzz ×4 and the Boathouse Bolt elder in storms, R09's storm-only Jolteon, Gastly ×2 in fog on R02, R04 and R08), so a storm cut to × 0.6 would remove exactly those encounters. Weather reaches the wild through 08 §7.1's senses instead: shorter sight in fog and rain makes stalking easier, not the routes emptier.
- **Clock jumps.** On `hour` with `jump: true` (Rest, a `clock` op under a cut, dev `time`), groups whose entries stopped qualifying go at once, removed under Rest's fade or out of view, with no 0-90 s `leave`; the spawner then refills as at load (08 §14: placed before the first frame, ≥ 25 m away and out of view). A Rest to 22:00 never opens on the day list. §10 asks 08 §5.3 for it.
- **Fog guard (01 P3), as a check.** A charger must be visible when it alerts. The weather pass of `tools/adv-check.mjs` takes each aggressive or territorial species in a zone's tables and its farthest alert under 08 §7.1 (sight with that section's flier and weather factors; hearing of the loudest gait allowed in the zone), and fails if that distance exceeds 0.6 × the fog far of any kind the zone's band can roll (§3.1's multipliers on 03 §5.1's preset). The numbers stay in 08: the check reads them from `src/adventure/world/awareness.ts` (08 §12). On the values of 2026-12-24 the tightest case is D02 in fog: at most 19.8 m (a territorial hearing a bike) against 0.6 × 42 = 25.2 m, where the fog leaves a body 62 % visible.
- **Worked example** (08 §4.1's R01, region `south`, band 45/25/20/5/0/0/5/0). Day 3, 14:20, in an 11:00-17:00 slot that rolled rain: block `afternoon`, so the day list. At an open-grass point the reed-bed (`b`) entries do not fit, leaving Psyduck 25, Doduo 20, Pidgeyᴮ 8, Nidoran♀ 7, Nidoran♂ 7 and Farfetch'd 5 (72). The table's rain row makes Psyduck 50 and Doduo 10 (87 in all): Psyduck rises from 35 % to 57 % of those spawns and Doduo falls from 28 % to 11 %; every other weight is as printed. At 17:00 block and slot turn together: the night list takes over and day-list groups that no longer qualify get 08 §5.3's `leave`. A weather-only entry (R03's rain Psyduck, R09's storm-only Jolteon) leaves the same way when its weather ends.
- **Affinity lint** (an authoring aid for 08's `wx` rows, never read by the roll). The weather pass warns, and never fails, when a multiplier above 1 or an `only` entry meets only − marks among its species' types for that kind, or a multiplier below 1 meets only + marks. The core marks are the sim's own weather rules (`public/sim/battle.js`: Water × 1.5 and Fire × 0.5 in rain, the reverse in sun; sand chip spares Rock, Ground and Steel, and sand raises Rock's Sp. Def × 1.5; snow raises Ice's Defence × 1.5), so a species the weather favours in a fight is one that comes out in it; the rest are flavour. 08's tables of 2026-12-24 raise no warning: every row agrees with at least one of its species' types (R14's storm Wingullᴮ × 0.3 agrees through Flying). D03's "night" multiplier is not a weather row; the key check catches it instead (§10).

| Type | + (comes out) | − (stays in) |
|---|---|---|
| Water | rain, storm | sandstorm, sun |
| Fire | sun | rain, storm, snow |
| Electric | storm | |
| Grass | rain, sun | snow, sandstorm |
| Bug | sun | rain, storm, snow, sandstorm |
| Ice | snow, fog | sun |
| Rock, Ground | sandstorm, sun | |
| Steel | sandstorm | |
| Ghost | rain, storm, fog | sun |
| Flying | sun | rain, storm, snow, sandstorm, fog |
| Poison | rain, fog | |

## 4. People: schedules, time and weather

12 owns the NPC model (`ZoneNpc`, `RoutineDef`, crowds, 5 Hz brains). Added:

```ts
interface RoutineStep {                      // 12 RoutineDef.steps[], extended
  blocks: Block[]; days?: number[]; when?: Expr;
  wx?: ('dry' | 'wet' | WxKind)[];           // new. wet = rain | storm, dry = anything else. First match wins
  at: string | PlaceRef | 'home' | 'shelter';// new 'shelter': nearest ZoneDef.spawns key 'shelter.*' within 60 m, else home
  act: Activity; move?: ZoneNpc['move']; face?: number | `npc:${string}`;
  prop?: 'umbrella' | 'lantern';             // new: held prop for this step
}
```

- **Default overlay** for villagers and crowds (trainers move only by authored `wx` steps, so route-trainer counts hold): in wet weather outdoor acts (`farm`, `plant`, `water`, `chop`, `fish`, `sit`) go to `shelter`; half the walkers carry an umbrella (v1: a `primitivePart()` canopy, ~70 tris on `RHand`) in `lantern`'s pose via 06's `mask: 'upper'`. Storm sends walkers home.
- **Crowds** (12 §4): rain × 0.6, storm × 0.4, fog × 0.8, sandstorm × 0.5, snow × 0.7 outside snow towns. A weather change re-evaluates steps under 12 §1.2's rule (walk in view ≤ 120 m, else place).
- **Services:** Centres and Marts 24 h (healing is never time-locked, P5); speciality shops 07:00-20:00 ("Opens at 07:00"); night market 18:00-02:00 (15).
- **Lamplighters** (T01, T02): a `lantern` routine at 18:30-19:30 walks `ZoneDef.lamps`, lighting each within 2 m; elsewhere §2.2's stagger applies.
- **Follower** (2D `ADVF`): `wx` and `phase` feed the 2D mood keys (`rain_fire`, `snow_ice`, `night_ghost`… in `../COMMS/PokeArena/data/adv/follower-moods.js`); at night it sleeps after 10 s idle, not 25 s (2D rule).
- **Expressions** (14 §3.3) gain virtual keys `wx`, `wet`, `phase` and `sim.wx`.

## 5. Time-gated events

Rules, linted by `tools/adv-check.mjs`: nothing on the critical path reads `hour`, `block`, `phase` or `wx` (a beat that needs a time sets it with `clock` under a cut); optional windows last ≥ 3 game hours; Rest reaches every window.

| Event | Where | Window | Weather | Gate | What | Tier |
|---|---|---|---|---|---|---|
| Cold open, loft | R02, T01 | 05:40, 07:00 | clear (day 1) | new game | 04 S00, S01 | slice |
| Ring Keeper | R02 SP1 | 10:00-16:00 | not storm | `!day.moray_rk` | Moray's daily fight (03 SP1, 04) | slice |
| Dusk herd | R02 SP1 | 17:00-22:00 | dry | — | 03's territorial group comes home | slice |
| Night market, quay toll | T02 | 18:00-02:00 | any | toll: `cl.c02==1` | 15 §4.3; 04 C02 | v1 |
| Lantern float | T02, the Wend | 20:30-21:30 | dry | `cl.c02!=1` | 40 emissive lanterns at the river's `flow` (07 §6), 1 draw | v1 |
| Stargazers | R04, D03 roof, D08a | 19:00-05:00 | clear, cloudy | — | 12's night trainers; `beat.<id>` kept while hidden | v1 |
| Murmuration | basin, vale | 17:30-19:00 | clear, cloudy | — | one flock of 60 (§6.3) | v1 |
| Rainbow | outdoors | 07:00-17:00 | rain → clear | — | §3.1 | v1 |
| Night set pieces | T08, T04 | 19:00-02:00; `lampK > 0.5` | any | — | kilns glow × 1.5 with sparks; the breakwater beam sweeps every 10 s | v1 |
| Tides | D07 | low water ± 2 h at 09:00, 21:00 | — | `champ` | entrance open (03 Q9) | post |

Daily resets ride the day edge: 14's `day.*`, 12's rematch days, 05's daily rematches, 15's rotation and barter, 11's bath, 04's "Day N unanswered" boards (`day − b4.day`).

## 6. Ambient life

### 6.1 Rules

Decorative only: no collision, fights or catching; never a Pokémon species, never close or detailed enough to read as one. Insects ≤ 0.18 m; birds never land within 6 m of the avatar; fish show only as shadows and splashes. Life inside a live battle box fades out in 1 s (a `boxRect` uniform), and ground birds within 30 m take off at `battle:start`. Everything steps down under load (§9).

### 6.2 Insects and motes

`LifeField` **new** (`src/world/life.ts`) copies `WeatherField`'s pattern: placement in the vertex shader from instance index, time and a wrap box; no per-particle CPU. Two instances:
- **Motes:** 03's per-biome particles (pollen, leaves `#e3873d`, spray, seeds, sparks, ash, embers, dust, petals, flurries, shaft dust) in a 40 × 16 m box round the camera, ≤ 600 quads, with `amount` from time and weather (pollen × (1 − wet), embers × (0.6 + 0.4 × night)).
- **Creatures:** ≤ 256 quads round up to 32 spots in a `uniformArray` (as `WIND.pushers`), picked at 2 Hz from the nearest spots within 60 m: 07 `Marker`s of kind `ambience`, plus automatic ones at flowers, water edges, tall grass and lamps.

| Creature | Look | When | Where | Motion |
|---|---|---|---|---|
| butterfly | 0.14 m, 4 dyes, 8 Hz flap | 07:00-17:00, dry, wind < 2 | flowers, meadow (material 2) | loops r 1.5-4 m at 0.8-1.6 m; scatters within 2 m of the avatar |
| firefly | 0.05 m, additive | 19:30-04:00, dry or fog | tall grass, water edges: vale, basin, forest, fen | drifts 0.3 m/s at 0.3-2 m; on 0.4 s, off 1.5-4 s |
| dragonfly | 0.18 m, iridescent | 09:00-17:00, clear or sun | water edges | darts 4 m/s, hovers 0.4-1.2 s |
| moth | 0.06 m, pale | `lampK > 0.5` | 3 at each of the 6 nearest lamps | orbits r 0.3-0.6 m |
| midges | swarm of 24 | 17:00-21:00, dry, wind < 1.2 | fen, water edges | a 1 m column bobbing at 0.5 Hz |

### 6.3 Birds

`src/adventure/world/birds.ts` **new**: one `InstancedMesh` of ≤ 64 procedural birds (14 triangles; wings flapped in the vertex shader), toon-shaded and inked, no shadows.
- **Sky flocks:** 1-3 flocks of 6-20, 40-160 m from the camera and 25-70 m up, at 9-14 m/s on baked loops or transits; the CPU moves leaders at 10 Hz, members follow by seed. 06:00-20:00; none in storm, fog or sandstorm; half in rain. Coast gulls, vale and basin finches (the murmuration takes 60 of the 64), one fell raptor circling at r 40 m.
- **Ground flush:** 6-12 birds pecking on open grass, paths and beaches lift off when the avatar is within 7 m (11 m running, 14 m biking), climbing 4 m/s and leaving at 6 m/s; they return 90 s later out of view.

### 6.4 Fish

`src/adventure/world/fish.ts` **new**: ≤ 24 dark ellipse decals (0.5-1.4 m) 0.02 m above the water at alpha 0.28 × depth fade, ≤ 6 per water body within 40 m, wandering at 0.4 m/s where water is deeper than 0.3 m and darting away at 3 m/s from an avatar within 4 m (night × 0.5). One jump per water body every 8-20 s within 50 m (× 2 at dawn and dusk, none in storm): a 0.4 m silhouette arc over 0.6 s, a ring and 6 droplets from the splash pool. A 1.6 m shadow marks 03's fishing spots; the field-abilities section owns casting.

## 7. Ambience: the state it reads

20 §3 owns ambience: beds synthesized once per session by `src/adventure/audio/synth.ts` (`OfflineAudioContext`, 0 bytes), CC0 one-shots, emitters baked from zone data, the `amb` bus levels (20 §6.1, the only loudness targets ambience has) and its memory, CPU and bytes (20 §8.4, §10). This section designs no sound and budgets none (§9). It writes the state below, which 20's `amb.ts` reads in `AdvAudio.tick` (20 §8.2), and emits one event; 20 reads nothing else of this section.

| State or event | Type | Written by | What 20 does with it |
|---|---|---|---|
| `clock.block`; 02's `hour` (`jump?`) | `Block` | §1.2 | Weights one-shot sets per block, and switches the night track and night mix on §1.3's music column through `MUSIC_NIGHT` (20 §2.3, §3.1, assumption 2). That night is exactly the blocks whose phase is `night`, so sound turns with the sky; a jump snaps both under Rest's fade (20 §11) |
| `clock.hour` | 0-24 | §1.2 | 20 §4.4's emitter `hours` (T02's market walla 07-02), wrapping as §11's `between()` |
| `WxRuntime`: `kind`, `k`, `from`, `fk` | `WxKind`; 0-1 | §3.2 | 20 §3.3's weather beds and filters, cross-faded on the sky's own weights, so every §3.2 transition moves sound and sky together (4 s for a zone or anchor change, 4 s out and 6 s in at a slot, 0.4 s at a dark or black door, instant on load and Rest); 20 §2.3 rule 10's rain and storm dips. Indoor zones are `clear` (§3.2), so caves get no weather bed |
| `WxRuntime.sim` | `'' \| 'sun' \| 'rain' \| 'sand' \| 'snow'` | §3.3 | 20 §3.3's field-fight rule: AU2's weather bed plays only when `B.field.weather` differs from it |
| `wet` (`DAY.wet`) | 0-1 | §3.1 | 20 §4.1's splashing steps, keyed on `wet` (§10), so steps splash while the ground looks wet and stop as it dries |
| `WIND.strength` | 0.4-3.0 | §3.1 | 20 §3.1's `wind` generator, × `gustAt()` (20 §8.3) |
| `roof` **new** | boolean | §3.2 | True while 20 §5's listener stands in one of the ≤ 8 hole boxes, where no rain falls: 20 §3.3's low-passed rain under a roof |
| `{ t: 'lightning'; d }` **new** | 02 bus event; d in metres | §3.1 | 20 §3.3's thunder, d / 343 s after the flash. Bolts land 170-1,700 m away, so the delay stays inside 20's 0.5-5 s |

No setting of this section changes ambience: "Weather effects: Reduced" (§8) changes only what is drawn, and the Ambience volume row is 20's.

## 8. Settings and accessibility

Adventure Settings rows (01 §7.2, `ZA_DESC` entries; 28 groups them, Day length under CHALLENGE and the weather rows under PLAY): **Day length** 24 / 48 / 72; **Weather effects** Full / Reduced (no lightning exposure flash, no screen tint, particles × 0.5; states, spawns and fight weather unchanged, so no rule depends on a setting); **Night brightness**, the night exposure floor, 1.0-1.5 (default 1.25). The **Ambience** volume row is 20's (`AUDIO.vol.amb`, 20 §8.3), in 28's AUDIO group. Lightning flashes at most once per 6 s, far under 3 per second. `ZA.calm` implies Reduced.

## 9. Cost

Estimates for a mid-range PC at 1536 × 864, to be measured with `?perf` (`src/engine/perf.ts`: GPU timestamps, draw calls, node builds per frame), whose `PerfSwitch` gains `no-weather` and `no-life`.

| Feature | Tier | CPU / frame | GPU | Draws | Memory, download | Days |
|---|---|---|---|---|---|---|
| Clock, blocks, Rest, readout | slice | < 0.01 ms | — | — | — | 2 |
| Light evaluator (10 Hz) and apply | slice | 0.03 ms | — | — | 3 KB data | 2 |
| Sky shade | slice | — | +0.15 ms | existing dome | — | 2 |
| Grade, bloom and rim uniforms | slice | — | — | — | — | 0.5 |
| Night windows, halos, pools | slice | — | +0.1 ms | ≤ 6 | < 1 MB GPU | 1 |
| Weather roll, transitions, integrators | slice | 0.02 ms | — | — | — | 1.5 |
| `WeatherField` (4,096 quads), holes | slice | < 0.01 ms | 0.2-0.4 ms in storm | 1 | — | 1 |
| Rain splashes and rings (96, CPU-placed) | slice | 0.05 ms | 0.05 ms | 1 | — | 0.5 |
| Lightning | v1 | 0.01 ms | 0.02 ms | 1 | — | 0.5 |
| Wet and snow terrain terms | slice | — | +0.02 ms | — | — | 1 |
| `LifeField` motes and creatures | slice | 0.03 ms | 0.15 ms | 2 | — | 3 |
| Birds | slice flush, v1 flocks | 0.05 ms | 0.05 ms | 1 + ink | — | 2 |
| Fish | slice | 0.03 ms | 0.03 ms | 1 | — | 1.5 |
| NPC weather routines | slice (umbrella v1) | 0.02 ms | — | — | 0.1 MB, 2 KB | 1.5 |
| Lantern float, beam, kilns | v1 | 0.01 ms | 0.03 ms | 2 | — | 1 |
| **Total** | | **≤ 0.27 ms** of 02's 8 ms | **≤ 1.0 ms** worst | **≤ 16** of 350 | **< 1.1 MB memory; ≈ 5 KB download** | **≈ 21** |

- **Pipelines:** about 9 new materials (sky, field, splash, 2 life, birds, fish, halos, float), compiled in 02 §5.4's loading warm-up with every layer shown for one shot, as `Vfx.warmUp()` does. Time and weather change uniforms only: `?perf` must show 0 node builds over a full day and all 8 kinds.
- **Quality steps** while `autoScale` stays under 0.8 for 5 s: creatures × 0.5 → flocks off → splashes off → `WeatherField` at 2,048 quads; restored after 30 s at 1.0.
- **Audio:** none in this table. Ambience's CPU (`AdvAudio.tick`), memory and bytes are 20's (20 §8.4, §10), inside 03 §10's music-and-ambience line; this section only writes the state §7 lists.
- **Review:** 07's editor Time panel calls `evalLight` and `weatherAt`; `lab.html?sky` **new** captures 8 blocks × 8 kinds per biome at 1536 × 864.

## 10. Changes to existing code and to other sections

| File or design | Change |
|---|---|
| `src/battle/arenas/kit.ts` | `lights()` stores `w.rig = { sun, hemi, amb }` (optional `World.rig`, as PLAN 3D-7 wants) and still returns `sun`, so no theme changes. `particles()` takes `o.amount?: Node<'float'>` into its opacity. `done().update` eases `soak` to `max(soakT term, DAY.wet)`: one wetness for arena rain (PLAN 3D-7) and the overworld |
| `src/engine/renderer.ts` | `View.grade = { exposure, sat, tint }` uniforms applied as `saturation(…, sat) × exposure × tint` before `renderOutput` (defaults 1, 1.1, white keep today's frame); `View.bloom` exposes the `BloomNode`'s `strength` and `threshold` |
| `src/engine/toon.ts` | The rim in `toonifyCharacter()` becomes `rim × rimAmt × DAY.rimK`, tinted by `DAY.night`: one graph change, then uniforms |
| `src/battle/battle3d.ts`, `src/battle/portrait.ts` | `load()` calls `resetDay()`, so Battle vs CPU and Online never inherit the night; `Portrait` sets and restores `DAY.rimK` |
| `src/battle/fx/weather.ts` | Options `{ n, box, h }` (overworld 4,096, 40 m, 16 m; arenas keep 2,400, 30, 12); `update(…, k = 1)`; `WMODE.storm = 0`, velocity (5, −30, 2), amount 1; drift along `WIND.dir × WIND.strength`; `setHoles(boxes)` (≤ 8, vertex-side) |
| `src/battle/vfx.ts` | `{ weather: false }` (09); `weather()`'s rain splashes move to `src/world/splash.ts` **new**, shared: a 0.9 s ring on water, a 0.3 s splash on dry ground (2D rule) |
| `src/world/wind.ts`, `src/engine/perf.ts` | None from this section for wind (weather writes `WIND.strength`; storm slots turn `WIND.dir` ± 30° by hash; 20 §8.3 adds `gustAt()`); `PerfSwitch` adds `no-weather`, `no-life` |
| `public/ui/za-theme.js` | §8's `ZA_DESC` rows; `ZI.preload` and `tools/src/icons-src/build-icons.mjs` add `moon-stars`, `cloud`, `cloud-fog`, `cloud-lightning`, `sun-horizon` (all in `@phosphor-icons/core` bold) |
| `public/sim/battle.js`, `public/ui/{core,ui,online}.js` | None |
| 02 §7-§9 | Clock in `full` and `battle` only; systems `weather` (1 Hz roll) and `life` (2 Hz). 02 §7's `ambience` (10 Hz) entry goes: 20's `AdvAudio.tick` reads §7's state. `hour` gains `jump?`; events `{ t: 'weather'; zone; from; to; sim }` and `{ t: 'lightning'; d }`; `ZoneDef` gains `wxRegion`, `canopy?`, `wxWhen?`, `lamps?` (baked from `night: 'lamp'` props), `shelter.*` spawn keys |
| 03 §7 | `MapDef.wxRegion`; `BiomeDef.life` (motes, creatures). Ambience per biome is 20's `amb.json` (`AmbBiome`, 20 §8.2), not a `BiomeDef` field |
| 07 §10 | §2.2 extends the day curve; §3.1 replaces §10.4's table; `light.ts` drives `src/world/daylight.ts` |
| 08 §3, §5.2 | The roll's only weather factor is the table's `wx` row, with no type default on top of it or under it, and the target has no night or weather density term (§3.4). Every `wx` key and `only` value is a `WxKind` and every `when` value a `Block`: D03's "night: Gastly ×2, Pidgey line ×0.3" is a time multiplier `wx` cannot hold, so it becomes `day` and `night` lists or `when` entries |
| 08 §5.3, §14 | A clock jump (`hour` with `jump: true`) clears groups whose entries stopped qualifying at once, under Rest's fade or out of view, with no 0-90 s `leave`; the spawner refills as at Load (§3.4) |
| 08 §7.1, §10 | Weather at a point is `wxAt()`; "away from lamps" means no lamp lit by `lampLit()` within 4 m (§3.4) |
| 12, 14 | As §1.2, §1.3 and §4 state |
| 20 §3, §4.1 | §7's state is all 20 reads from this section. Thunder plays on `{ t: 'lightning'; d }`, d / 343 s after the flash (bolts at 170-1,700 m, inside 20 §3.3's 0.5-5 s). §4.1's step splashes key on `wet` instead of the rain kind, so they last while the ground looks wet |
| 24 §0, §1, §11.2 | §11.2 keeps only the recordings 20 §3 names (CC0 one-shots and the 12 s market walla for T02 and T04, 20 §3.2) and drops its bed rows (`amb.meadow`, `amb.water`, `amb.cave`, `amb.rain`, `amb.storm`, `amb.wind`, `amb.night`, `amb.forest`, `amb.coast`, `amb.town`), which 20 synthesizes or bakes as emitters (20 §3.1, §4.4). B8 drops `../PokeSolo/AMBIENCE` (20 §1); levels are 20 §6.1's; §1's ambience bytes are 20 §10's |
| `tools/adv-check.mjs` | Weather pass: 10,000 slots per zone match band weights ± 2 %; §5's lint; every `when`, `only` and `wx` key in 08's tables is a `Block` or `WxKind`; §3.4's fog guard (fails) and affinity lint (warns) |

## 11. Edge cases

- **Load and clock jumps** (Rest, `clock`, dev `time`): weather recomputed, `wet` and `snow` at target, lights snap, NPCs placed, wild groups that no longer qualify go at once and the spawner refills as at load (§3.4, 08 §14), ambience snaps under the fade (20 §11), `time` triggers fire once.
- **Midnight:** `between(hour, 22, 2)` wraps; hours before 05:00 belong to the previous day's night slot.
- **A fight across a slot change** keeps its sim weather; the world eases after `battleOut`. Across dusk the fight floor keeps it readable.
- **A weather seam inside a box:** the box takes the weather at its centre. **Script and anchor pins together:** the script wins and restores at `end` (14).
- **Arenas** light themselves; the Champion arena runs `evalLight` on its scripted 17:30 → blue hour over 480 s of `B.time` (05 §3.4).
- **Tab hidden or paused:** clock and weather stop; ambience follows 20 (§6.2's `menu` snapshot, §11's hidden tab).

## Assumptions

1. 08's draft of 2026-12-24 holds where §3.4 cites it: `SpawnEntry` and `EncounterTable` (08 §2.2), the roll (§3), the spawner's target (§5.2), despawn (§5.3), sleep (§2.3, §6.2) and senses (§7.1). §3.4 restates none of their numbers; its fog guard reads them from `src/adventure/world/awareness.ts` (08 §12).
2. The 2D `ADVWX` (`../COMMS/PokeArena/src/adv-weather.js`) is an approved design that may be ported, like 01's other 2D rules.
3. three r187 reads light colour, intensity and position, `scene.fog`, `scene.background`, `BloomNode` strength and threshold and other uniforms without recompiling (07 assumption 1; PLAN 3D-7's "0 node builds" check).
4. 20's ambience reads this section only through §7's state: `clock.block` via §1.3's music column (20 assumption 2) and `WxRuntime` for its weather beds. §7's `wet` and `lightning` rows rely on the 20 changes in §10.
5. GPU figures are estimates; `?perf` measures them on `r01` first.
6. The six weather regions are a new grouping of 03's maps; the bands and weights are 03's.
7. Anonymous non-Pokémon critters fit the setting (open question 4).

## Open questions

1. Game clock (here), or the 2D compressed wall clock?
2. Default day length 24 minutes (here, 01, 02, the 2D game) or 48 (01 Q6)?
3. Rest at heal points, once per game day: acceptable?
4. Ambient birds, insects and fish as anonymous critters (here), distant Pokémon silhouettes, or none?
5. Four weather slots a day (here), or the 2D's 20-game-hour slot?
6. Should the first game day always be fair?
7. Night fights: keep the exposure and hemisphere floor, or let them be as dark as the world?
8. Lantern float, murmuration, rainbow and the night set pieces in v1, or post-game?
9. Clock-driven tides for D07 (03 Q9)?
10. Weather in spawns: only the per-table rows 08 writes (here), or a type-wide default under them as well (§3.4 says why not)?
