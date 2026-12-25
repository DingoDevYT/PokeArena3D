import { Frustum, Group, Matrix4, Scene, Sphere, Vector3, type Mesh } from 'three/webgpu';
import { warmPipelines, type Renderer } from '../engine/renderer';
import { withTimeout } from '../engine/timeout';
import type { Battle3D } from '../battle/battle3d';
import { Input, pollLook } from '../game/input';
import { LENS } from '../world/lens';
import { setPushers } from '../world/wind';
import { CUSTOM, peerTrainer, savedLook } from '../battle/trainer';
import { buildWorld, type SliceWorld } from './world';
import { FollowCam } from './camera';
import { Follower, Mon, Person, presetLook } from './actors';
import { BallThrow } from './throw';
import { buildCave, PICKUPS, type CaveWorld, type Pace } from './cave';
import { SightCones } from './sight';
import { segDist3 } from '../battle/arenas/kit';
import { buildGym, type GymWorld } from './gym';
import { barnArena, registerBarn } from './arena-barn';
import { buildR03, SIGNS3, TOWN3, type R03World } from './r03';
import { buildT02, SIGNS2, type T02World } from './t02';
import { G02Run, G02_CAST, type G02Host } from './g02-run';
import * as M from './map';
import * as S from './story';
import { speciesById } from '../engine/models';
import type { ItemId, PartyMon, SaveV1, TrainerDef, WildZone } from './story';

/* Adventure mode, vertical slice (docs/adventure/README.md §5, cut to a town and two routes): Brambleford, Wend Meadows and
   Shepherd's Spur in 3D on the battle's renderer, post chain and light rig; the player's own trainer walking with a follow camera;
   the townsfolk to talk to; the Partner Pen at Kingpost; tall grass that starts a wild fight and route trainers who spot you, in
   the real-time battle (cfg, startBattle, R3D.load / attach and the BattleScene, through public/ui/adventure.js); the First Ring
   at the Old Ring against Juno, and the Stakehold's stake; the party's HP carried in and out of every fight, a bag (Potions and
   Poke Balls), money from trainer wins, two heal points, a blackout, and a save in localStorage. Slice 3: S04's tutorial fight
   with Tamsin's lunch thief, Brambleford's Mart, the trainers' sight cones, and D01 the Ringbarrow (S07-S09): its own zone
   behind the barrow door and the R01 grotto, with its Delvers, the eight lintels, Breck running, Wynn and the Onix in the Lintel
   Hall, and Tamsin waiting outside whichever mouth you come out of.
   This module is the world and the story; public/ui/adventure.js is the AdventureScene (the classic scene core.js runs) and every
   2D piece of UI, drawn with the Z-A kit. They talk through R3D.adventure (this object, once loaded) and window.ADVUI. */

type Who = { name: string; short: string; plate?: string } | null;
type FightResult = 'win' | 'lose' | 'run' | 'caught';
interface UI {
  say(who: Who, text: string): Promise<void>;
  /** the Mart (15 §4.4): resolves when it is closed */
  shop(o: { title: string }): Promise<void>;
  ask(who: Who, text: string, options: string[], o?: { card?: unknown; cancel?: number }): Promise<number>;
  name(title: string, value: string): Promise<string | null>;
  banner(title: string, sub?: string): void;
  toast(text: string, ok?: boolean): void;
  fade(to: number, secs: number): Promise<void>;
  fight(cfg: unknown, meta: unknown): Promise<FightResult>;
  /** 05 §5's badge award: the gold band, then the card (badge, TM, Lore, purse); resolves when dismissed */
  award(o: { badge: string; keeper: string; gym: string; type: string; tm: string; lore: string; purse: number; count: number }): Promise<void>;
  /** 04 S14's splash band */
  splash(text: string, sub?: string): void;
}
const ui = () => window.ADVUI as UI;
const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
/** script time: resolved by the frame loop (Slice.update), so a script waits on frames, not the wall clock */
const timers: { t: number; res: () => void }[] = [];
const sleep = (s: number) => new Promise<void>((res) => timers.push({ t: s, res }));
const num = (n: number) => Math.round(n).toLocaleString('en-US');

/** UD-05 is still open (no original music): the game's own tracks stand in, through AUDIO.playMusic (src/audio/music.ts), the
 *  overworld on the menu's town theme (adventure.js), the fights on these */
const MUSIC = { wild: 'assets/music/hgss-kanto-trainer.mp3', trainer: 'assets/music/xy-trainer.mp3', rival: 'assets/music/bw-rival.mp3', boss: 'assets/music/bw2-kanto-gym-leader.mp3' };

/** something to talk to or use; y: the height it is reached from (the setting bell up on the loft), else the ground under it */
interface Talkable { id: string; x: number; z: number; r: number; verb: string; label: string; run: () => Promise<void>; y?: number }
interface Emote { at: () => Vector3; glyph: string; t0: number; foe?: boolean; life: number }

/** before you have a partner, the route trainers just talk */
const NO_PARTNER: Record<string, string> = {
  cass: 'Shh. The Goldeen bite best before noon. Come back with a partner and I\u2019ll give you a battle.',
  tam: 'Greenwalkers battle anyone with a partner. You haven\u2019t got one yet!',
  ivy: 'No partner? No battle. Greenwalker rules.',
  ellis: 'No partner, no business with my fold.', pip: 'The toll\u2019s a battle, and you can\u2019t pay it. No partner!', bryony: 'Come back when you\u2019ve rung, walker.',
};

export class Slice {
  readonly scene = new Scene();
  readonly cam = new FollowCam();
  world?: SliceWorld;
  state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  progress = 0;
  /** 'title': the flyover behind the adventure's title; 'world': walking */
  mode: 'title' | 'world' = 'title';
  /** a script (talk, cutscene, fight) has the walker */
  busy = false;
  /** Esc freed the cursor while walking: adventure.js opens the pause */
  pauseAsked = false;
  /** the fight is on screen: nothing here updates or draws */
  away = false;
  player!: Person;
  people: Record<string, Person> = {};
  pen: (Mon | null)[] = [];
  slowbro?: Mon;
  /** the other Pokemon about the world: Moray's Arcanine and two of his Mareep, Juno's Ponyta */
  extras: Mon[] = [];
  dog?: Mon;
  ponyta?: Mon;
  follower!: Follower;
  party: PartyMon[] = [];
  flags: SaveV1['flags'] = {};
  name = 'You';
  steps = 0;
  money = S.START_MONEY;
  bag: Partial<Record<ItemId, number>> = {};
  lastHeal: 'centre' | 'bothy' | 't02' = 'centre';
  emotes: Emote[] = [];
  place = '';
  prompt: Talkable | null = null;
  private vel = { x: 0, z: 0 };
  private grassAcc = 0;
  private grace = 0;
  /** seconds the route trainers' eyes stay shut after a fight (12 §2.1) */
  private sightOff = 0;
  private seen: Record<string, number> = {};
  private scan: Record<string, { t: number; i: number }> = {};
  private titleT = 0;
  private loading?: Promise<void>;
  private root = new Group();
  private tmpV = new Vector3();
  private talkKey = false;
  private caught: PartyMon | null = null;
  /** level-ups from the last fight, said once the walk is back */
  private levelUps: string[] = [];
  private frameN = 0;
  private throwRig?: BallThrow;
  /** each townsperson's look, once resolved: a trainer wears it in the fight too (trainer.ts peerTrainer) */
  private looks: Record<string, unknown> = {};
  /** the ground the walker is on (map.ts ZONE): the overworld, or the Ringbarrow */
  zone: M.Zone = 'over';
  /** the Ringbarrow, built the first time a door is walked through (behind the black) */
  cave?: CaveWorld;
  private caveP?: Promise<CaveWorld>;
  private cones?: SightCones;
  /** S04's lunch thief and S08's Onix: bodies in the world while their beats are on */
  private meowth?: Mon;
  private onix?: Mon;
  private caveAcc = 0;
  /** the lead’s lens fade (render) */
  private followK = 1;
  /** G01's barn and paddock, built the first time its door is walked through (behind the black), then kept */
  gym?: GymWorld;
  private gymP?: Promise<GymWorld>;
  private gymWarm = false;
  /** the Stampede Yard's three Tauros (05 §2.2), and the course: its clock, the checkpoint reached, knocks per segment, hints given */
  private bulls: Mon[] = [];
  private course = { t: 0, cp: 0, knocks: [0, 0, 0, 0], hinted: [0, 0, 0, 0] };
  /** the keepers' marks won (01 §7.3), by gym id */
  badges: string[] = [];
  /** S14's splash band, once per walk out onto the bridge */
  private splashed = false;
  /** the walker's feet (06 §3.3): height, vertical speed, on the ground; the coyote and hop-buffer timers */
  private air = { y: 0, vy: 0, on: true, coyote: 0, buf: 0, top: 0 };
  private spacePrev = false;
  /** G01's Loft Run (05 §2.2's hard branch): the hooks' clock, a knock's stun, falls (a hint after three), the arch's hint shown */
  private loft = { t: 0, stun: 0, falls: 0, arch: false };
  /** the stick or keys' wish this frame (m/s): what a push against a block reads */
  private want = { x: 0, z: 0 };
  /** 17 §5.2's Offering Niche: each block's cell, its collider, a slide in progress, the push being held, resets, the slab's opening */
  private nicheS = { at: [] as [number, number][], boxes: [] as M.Box[], slide: null as null | { k: number; fx: number; fz: number; tx: number; tz: number; t: number }, push: { k: -1, dx: 0, dz: 0, t: 0 }, resets: 0, slabT: 0 };

  constructor(private R: Renderer, private battle: Battle3D) {
    this.scene.add(this.root);
  }
  /** script time (frames), for g02-run.ts */
  readonly sleep = sleep;
  /** G02 the Market Hall: its zone, the Lantern Walk and Nell (g02-run.ts runs it with this Slice as its host) */
  readonly g02r = new G02Run(this as unknown as G02Host);

  // ------------------------------------------------------------------ loading ------------------------------------------------------------------
  load() {
    return (this.loading ??= this.build().catch((e) => { this.state = 'failed'; console.error('[adventure] load', e); throw e; }));
  }
  private async build() {
    this.state = 'loading';
    const w = await buildWorld((f) => { this.progress = f * 0.6; });
    this.world = w;
    // where a walker stands on coming out of the Threshing Barn's door (world.ts knows the door from the model's size)
    { const d = w.doors.barn; if (d) M.SPOTS['barn@out'] = { x: d.x + 1.4, z: d.z, yaw: Math.PI / 2 }; }
    // the shared light rig and fog come into this scene (the battle takes them back for its fights)
    w.view.show(this.scene);
    this.player = new Person(savedLook(), this.root, 'you');
    // (R03's people come with R03's world, the first time its seam is crossed)
    for (const id of Object.keys(S.CAST)) if (!R03_CAST.includes(id) && !T02_CAST.includes(id) && !G02_CAST.includes(id)) this.addPerson(id);
    this.pen = M.PARTNERS.map((id, i) => { const s = M.partnerSpot(i); return new Mon(id, this.root).at(s.x, s.z, s.yaw); });
    this.slowbro = new Mon('slowbro', this.root).at(M.SPOTS.slowbro.x, M.SPOTS.slowbro.z, M.SPOTS.slowbro.yaw);
    this.slowbro.pose = 'Sleep';
    this.dog = new Mon('arcanine', this.root); this.dog.pose = 'Sleep';
    this.ponyta = new Mon('ponyta', this.root);
    const flock = [new Mon('mareep', this.root).at(-84.5, -65.5, 0.6), new Mon('mareep', this.root).at(-81.5, -69, 2.2)];
    // S04's Meowth (by Tamsin's satchel while the tutorial runs) and S08's Onix (coiled in the Lintel Hall until it is beaten)
    this.meowth = new Mon('meowth', this.root);
    this.onix = new Mon('onix', this.root); this.onix.zone = 'cave';
    // G01's three Tauros, lapping the Stampede Yard (index.ts runs them; they draw only in the gym's zone)
    this.bulls = [0, 1, 2].map(() => { const m = new Mon('tauros', this.root); m.zone = 'gym'; return m; });
    this.extras = [this.dog, this.ponyta, ...flock, this.meowth, this.onix, ...this.bulls];
    registerBarn();
    this.follower = new Follower(this.root);
    this.cones = new SightCones(this.root);
    this.placeAll();
    // the routes' wild Pokemon (08 W1): a body per species of R01's and R02's lists, loaded and compiled with the rest, behind the title
    const routeIds = [...new Set([...S.TABLES.R01.rows, ...S.TABLES.R02.rows].map(([id]) => id))].filter((id) => DEX.species[id] && speciesById(id));
    for (const id of routeIds) if (!this.wildPool.has(id)) { const m = new Mon(id, this.root); m.zone = 'over'; m.hidden = true; this.wildPool.set(id, m); this.extras.push(m); }
    let n = 0;
    const all = [this.player.load(), ...Object.values(this.people).map((p) => p.load()), ...this.pen.map((m) => m!.load()), this.slowbro.load(), ...this.extras.map((m) => m.load())];
    await Promise.all(all.map((p) => p.catch(() => null).then(() => { this.progress = 0.6 + 0.3 * (++n / all.length); })));
    this.initRouteWild();
    // every body and the ground compiled now, behind the title, so walking in builds nothing
    const s0 = M.SPOTS.start;
    this.player.at(s0.x, s0.z, s0.yaw);
    for (const o of [...Object.values(this.people), ...this.extras]) o.hidden = false;
    this.tickActors(0);
    this.cam.behind(s0.yaw); this.cam.update(0, s0.x, M.standY(s0.x, s0.z), s0.z, null);
    try { await this.R.renderer.compileAsync(this.scene, this.cam.cam); } catch { /* compiles on first draw */ }
    for (const a of [0, 1.6, 3.2, 4.7]) { this.cam.behind(a); this.cam.update(0, -4, 0, 80, null); this.render(); await wait(0.03); }
    // the townsfolk's see-through twins (a person at the lens fades), built now rather than the first time one is passed
    // (and the six partners’: whichever is chosen fades at the lens as the lead)
    for (const p of Object.values(this.people)) p.fade(0.5);
    for (const m of this.pen) m?.fade(0.5);
    this.render(); await wait(0.03);
    for (const p of Object.values(this.people)) p.fade(1);
    for (const m of this.pen) m?.fade(1);
    this.placeAll();
    // (the route's wild bodies were out for the compile only: they come out where the spawner puts them)
    for (const m of this.wildPool.values()) { m.hidden = true; m.prepFade(); }
    this.progress = 1;
    this.state = 'ready';
  }

  /** a townsperson in their look (a trainer wears it in the fight too) */
  private addPerson(id: string) {
    const c = S.CAST[id];
    const look = presetLook(c.preset, c.dye);
    look.then((l) => { this.looks[id] = l; }, () => null);
    const p = new Person(look, this.root, id);
    p.rest = c.rest ?? 'idle';
    this.people[id] = p;
    return p;
  }

  // ------------------------------------------------------------------ who stands where ------------------------------------------------------------------
  /** where a person is by the flags (a SPOTS key), or null: not in the world now. Tamsin goes up to the Old Ring and Wynn with her
   *  once there is a partner (04 S04-S06); Juno waits at the ring for her First Ring; after it, Wynn follows the Stakers into the
   *  barrow and Juno goes ahead (S06, S13); Breck only walks on in S06's sighting. */
  private spotOf(id: string): string | null {
    const f = this.flags, ring = !!f.ring;
    switch (id) {
      // S09: once the barrow is open and until it is reported, Tamsin waits outside the mouth nearer the walker: the barrow door
      // while they are on the Spur or the barrow's upper floor, else the grotto on Wend Meadows (04 §4.2's at rule)
      // after S13 she takes her new post in Lanternfair (04 B2.0: "Tamsin, now posted here")
      case 'tamsin': return f.gate1 ? 'tamsin@t02' : f.partner && !ring ? 'tamsin@ring' : f.d01open && !f.d01done ? (this.nearBarrow() ? 'tamsin@barrow' : 'tamsin@grotto') : 'tamsin';
      // ...and Juno went ahead to Lanternfair (S13's note): on the Market Hall's steps until she has spoken there
      case 'juno': return f.partner && !ring ? 'juno@ring' : f.gate1 && !f['t02.juno'] ? 'juno@t02' : null;
      // Wynn followed the Stakers into the barrow (S06) and is cornered in the Lintel Hall until S08 frees him
      case 'wynn': return !f.partner ? 'wynn' : !ring ? 'wynn@ring' : !f.cut ? 'wynn@hall' : null;
      // Breck and Dunn hold the lantern quay's toll (C02) from gate.g1 until it is answered
      case 'breck': return f.gate1 && f['cl.c02'] !== 2 ? 'breck@t02' : null;
      case 'dunn': return f.gate1 && f['cl.c02'] !== 2 ? 'dunn' : null;
      // Hob waits at his barn's door until the First Ring, at the keeper's gate in the paddock until his mark is won, then outside again
      case 'hob': return f.ring && !this.badges.includes('g01') ? 'hob@gym' : 'hob';
      // Wynn's mother on the jetty once he has gone (S13); the Warden runner only in S13's cutscene
      case 'ashby': return f.gate1 ? 'ashby' : null;
      case 'runner': return null;
      case 'dog': return f.partner ? 'dog@bothy' : 'dog';
      default: return M.SPOTS[id] ? id : null;
    }
  }
  /** the walker is nearer the barrow's door than the grotto (S09's at rule): on the Spur, or on the cave's upper floor */
  private nearBarrow() {
    const P = this.player; if (!P) return true;
    if (this.zone === 'cave') return M.caveFloor(P.x, P.z) === 'a';
    return M.placeAt(P.x, P.z).id === 'R02';
  }
  /** the zone a spot is in */
  private zoneOf(k: string | null): M.Zone { return (k && M.SPOTS[k]?.zone) || 'over'; }
  /** one person to where the flags put them (a zone built ahead of its door places its own people so, moving no one mid-scene) */
  private placeOne(id: string) {
    const p = this.people[id], k = this.spotOf(id), s = k ? M.SPOTS[k] : null;
    p.hidden = !s; p.fadeK = 1;
    if (s) { p.at(s.x, s.z, s.yaw); p.wantYaw = null; p.zone = this.zoneOf(k); }
  }
  /** everyone to where the flags put them, now (a load, a New Journey, a Continue) */
  private placeAll() {
    for (const id of Object.keys(this.people)) this.placeOne(id);
    const d = M.SPOTS[this.spotOf('dog')!];
    this.dog?.at(d.x, d.z, d.yaw);
    this.placePonyta();
    if (this.meowth) this.meowth.hidden = true;
    this.placeOnix();
    // Old Wend sleeps by the falls' pool until it is beaten or caught
    const O = this.oldWend;
    if (O) { const s = M.SPOTS.oldwend; O.hidden = !!this.flags['elder.oldwend']; if (!O.hidden) { O.at(s.x, s.z, s.yaw); O.pose = 'Sleep'; } }
  }
  /** S08's Onix lies coiled before Wynn until it is beaten or caught */
  private placeOnix() {
    const o = this.onix; if (!o) return;
    const s = M.SPOTS['onix@hall'];
    o.hidden = !(this.flags.ring && !this.flags.d01boss);
    if (!o.hidden && !this.busy) o.at(s.x, s.z, s.yaw);
  }
  private placePonyta() {
    const j = this.people.juno, p = this.ponyta;
    if (!p || !j) return;
    p.hidden = j.hidden;
    // at her side while she stands; on the move it trails a step behind her, so it follows her own line through the pen's gap and
    // never clips the fence beside it (bug hunt V7)
    const tx = j.speed > 0.5 ? j.x - Math.sin(j.yaw) * 1.9 : j.x + Math.cos(j.yaw) * 1.6, tz = j.speed > 0.5 ? j.z - Math.cos(j.yaw) * 1.9 : j.z - Math.sin(j.yaw) * 1.6;
    const d = Math.hypot(tx - p.x, tz - p.z);
    if (d > 4 || p.hidden) p.at(tx, tz, j.yaw);
    else { const k = Math.min(1, 0.12 + (j.speed > 0.5 ? 0.3 : 0)); p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.yaw = j.yaw; }
    p.speed = j.speed > 0.5 ? j.speed : d > 0.3 ? 2 : 0;
  }
  /** someone whose place changed with the story moves there once nobody is looking (out of sight, beyond the cull) */
  private relocate() {
    if (this.busy) return;
    for (const [id, p] of Object.entries(this.people)) {
      const k = this.spotOf(id), s = k ? M.SPOTS[k] : null;
      if (!s) { if (!p.root.visible || p.fadeK < 0.01) p.hidden = true; continue; }
      if ((Math.hypot(p.x - s.x, p.z - s.z) > 0.5 || p.hidden) && (!p.root.visible || p.hidden)) { p.at(s.x, s.z, s.yaw); p.zone = this.zoneOf(k); p.hidden = false; p.fadeK = 1; p.wantYaw = null; }
    }
    const dk = M.SPOTS[this.spotOf('dog')!];
    if (this.dog && Math.hypot(this.dog.x - dk.x, this.dog.z - dk.z) > 0.5 && !this.dog.root.visible) this.dog.at(dk.x, dk.z, dk.yaw);
    this.placePonyta();
  }

  // ------------------------------------------------------------------ the journey ------------------------------------------------------------------
  /** New Journey: a fresh party-less walker at the mill */
  newGame(name: string) {
    this.name = name || 'You';
    this.party = []; this.flags = {}; this.steps = 0; this.badges = [];
    this.money = S.START_MONEY; this.bag = {}; this.lastHeal = 'centre';
    this.setZone('over');
    this.resetWorld();
    const s = M.SPOTS.start; this.player.at(s.x, s.z, s.yaw); this.cam.behind(s.yaw); this.feet();
    this.mode = 'world';
    this.run(() => this.intro());
  }
  /** Continue: the saved walker, party, flags, purse and bag. Resolves once the walk can be shown (a save in the Ringbarrow builds
   *  the cave first, behind the title's black); null when there is no save */
  continue(): Promise<void> | null {
    const s = S.readSave();
    if (!s) return null;
    this.name = s.name || 'You';
    this.party = s.party.map((p) => ({ ...p, hp: Math.max(0, Math.min(S.maxHp(p), Math.round(p.hp))) }));
    this.flags = { ...s.flags }; this.steps = s.steps | 0;
    // a save from before slice 3 that already had a partner had the gift without the tutorial: it counts as done
    if (this.flags.partner && this.flags.tut === undefined) this.flags.tut = true;
    this.money = Math.max(0, Math.round(s.money ?? S.START_MONEY)); this.bag = { ...(s.bag ?? {}) }; this.lastHeal = s.lastHeal ?? 'centre';
    this.badges = [...(s.badges ?? [])];
    this.mode = 'world';
    this.place = '';
    this.busy = true;
    const zone: M.Zone = s.zone === 'cave' || s.zone === 'gym' || s.zone === 'r03' || s.zone === 't02' || s.zone === 'g02' ? s.zone : 'over';
    const ready = zone === 'cave' ? this.ensureCave() : zone === 'gym' ? this.ensureGym() : zone === 'r03' ? this.ensureR03() : zone === 't02' ? this.ensureT02() : zone === 'g02' ? this.g02r.ensure() : Promise.resolve();
    return ready.then(() => undefined).then(async () => {
      this.setZone(zone);
      this.resetWorld();
      const p = M.moveWalker({ x: s.pos.x, z: s.pos.z }, 0, 0, 0.4);
      this.player.at(p.x, p.z, s.pos.yaw); this.player.zone = zone; this.cam.behind(s.pos.yaw); this.feet();
      this.follower.warp(p.x - Math.sin(s.pos.yaw) * 2, p.z - Math.cos(s.pos.yaw) * 2, zone);
      if (zone !== 'over') { this.tickActors(0); this.cam.update(0, p.x, M.standY(p.x, p.z), p.z, null); await (zone === 'cave' ? this.warmCave() : zone === 'r03' ? this.warmR03() : zone === 't02' ? this.warmT02() : zone === 'g02' ? this.g02r.warm() : this.warmGym()); }
      this.busy = false;
    });
  }
  /** the pen, the follower and the people as the flags say */
  private resetWorld() {
    const lead = this.party[0]?.species ?? null;
    this.pen.forEach((m, i) => {
      if (!m) return;
      const s = M.partnerSpot(i);
      if (m.id === lead && this.flags.partner) { this.follower.adopt(m); this.pen[i] = null; }
      else m.at(s.x, s.z, s.yaw);
    });
    if (lead && this.follower.mon?.id !== lead) this.follower.set(lead, this.player.x, this.player.z);
    if (!lead) this.follower.mon = null;
    this.placeAll();
    this.world?.stakeAt(this.flags.stake === 'centre' ? 'centre' : 'edge');
    // S13: Kingpost Bridge's bar comes off with gate.g1
    M.GATE.g1 = !!this.flags.gate1; this.world?.gateOpen(M.GATE.g1);
    // the Threshing Barn's doors stand open from the First Ring (04 S02: the gym opens at rv.n >= 1)
    this.world?.barnOpen(!!this.flags.ring);
    this.course.cp = 0; this.course.knocks = [0, 0, 0, 0]; this.course.hinted = [0, 0, 0, 0];
    this.emotes = []; this.busy = false; this.grace = S.ENCOUNTER.grace; this.sightOff = 0;
    this.cones?.hideAll();
    // the cave's finds already taken stay gone; the Offering Niche as the flags have it
    if (this.cave) for (const p of PICKUPS) this.cave.pickups[p.id].visible = !this.flags[p.id];
    this.nicheReset();
  }
  save(): boolean {
    if (this.mode !== 'world') return false;
    // (in the gym, a save puts the walker back at the last checkpoint reached, off the track: 05 §8 restarts the course from its door)
    const cp = this.zone === 'gym' ? this.safeSpot() : null;
    S.writeSave({ v: 1, t: Date.now(), name: this.name, pos: cp ?? { x: this.player.x, z: this.player.z, yaw: this.player.yaw }, party: this.party.map((p) => ({ ...p })), flags: { ...this.flags }, steps: this.steps, money: this.money, bag: { ...this.bag }, lastHeal: this.lastHeal, badges: [...this.badges], ...(this.zone !== 'over' ? { zone: this.zone } : {}) });
    return true;
  }
  /** the save the title offers to continue (null: none) */
  saveInfo() {
    const s = S.readSave(); if (!s) return null;
    const was = M.ZONE.cur; M.ZONE.cur = s.zone === 'cave' || s.zone === 'gym' || s.zone === 'r03' || s.zone === 't02' || s.zone === 'g02' ? s.zone : 'over';
    const place = M.placeAt(s.pos.x, s.pos.z).name; M.ZONE.cur = was;
    return { name: s.name, t: s.t, place, money: s.money ?? S.START_MONEY, party: s.party.map((p) => ({ species: p.species, level: p.level })) };
  }

  // ------------------------------------------------------------------ the bag (15) ------------------------------------------------------------------
  /** what the Bag screen lists: every item held, Medicine first */
  bagList() {
    return (Object.keys(S.ITEMS) as ItemId[]).filter((id) => (this.bag[id] ?? 0) > 0).map((id) => ({ ...S.ITEMS[id], count: this.bag[id] ?? 0 }));
  }
  count(id: ItemId) { return this.bag[id] ?? 0; }
  give(id: ItemId, n: number) { this.bag[id] = Math.min(999, (this.bag[id] ?? 0) + n); }
  /** take one; false if there was none */
  take(id: ItemId) { const n = this.bag[id] ?? 0; if (n <= 0) return false; this.bag[id] = n - 1; return true; }
  /** what using `id` on party member k would do, for the Bag's picker: '+200 HP', 'Not able', 'Fainted' */
  itemPreview(id: ItemId, k: number) {
    const p = this.party[k], it = S.ITEMS[id];
    // a TM (11 §3): can this one learn its move?
    if (it.move) {
      if (!p) return { ok: false, text: 'Not able' };
      if (p.moves.includes(it.move)) return { ok: false, text: 'Knows it' };
      return legalMoves(DEX.species[p.species]).includes(it.move) ? { ok: true, text: 'Able' } : { ok: false, text: 'Not able' };
    }
    // a Revive: only for a fainted member, back with half its HP (15 §1.2)
    if (it.revive) return !p ? { ok: false, text: 'Not able' } : p.hp > 0 ? { ok: false, text: 'Not fainted' } : { ok: true, text: `+${Math.floor(S.maxHp(p) * it.revive)} HP` };
    if (!p || !it.heal) return { ok: false, text: 'Not able' };
    if (p.hp <= 0) return { ok: false, text: 'Fainted' };
    const max = S.maxHp(p), gain = Math.min(it.heal, max - p.hp);
    return gain > 0 ? { ok: true, text: `+${gain} HP` } : { ok: false, text: 'Full HP' };
  }
  /** Bag -> Use out of a fight (15 §2.6): a Potion on member k. Returns what to say */
  useItem(id: ItemId, k: number): { ok: boolean; text: string } {
    const v = this.itemPreview(id, k), p = this.party[k];
    if (!v.ok || !p) return { ok: false, text: 'It won\u2019t have any effect.' };
    if (!this.take(id)) return { ok: false, text: 'There are none left.' };
    if (S.ITEMS[id].revive) { p.hp = Math.max(1, Math.floor(S.maxHp(p) * (S.ITEMS[id].revive ?? 0.5))); try { AUDIO.gen('heal', 0.5); } catch { /* no sound */ } return { ok: true, text: `${S.monName(p)} came round with ${p.hp} HP.` }; }
    const max = S.maxHp(p), gain = Math.min(S.ITEMS[id].heal ?? 0, max - p.hp);
    p.hp += gain;
    try { AUDIO.gen('heal', 0.5); } catch { /* no sound */ }
    return { ok: true, text: `${S.monName(p)} got back ${gain} HP.` };
  }
  /** Bag -> a TM on member k (11 §3; reusable): learned outright with a free slot, else the walker picks the move to forget */
  teachTM(id: ItemId, k: number) {
    void this.run(async () => {
      const p = this.party[k], it = S.ITEMS[id], mv = it.move && DEX.moves[it.move];
      if (!p || !it.move || !mv || !this.itemPreview(id, k).ok) return;
      const who = S.monName(p);
      if (p.moves.length < 4) { p.moves.push(it.move); try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ } await this.say(null, `${who} learned <k>${mv.name}</k>!`); this.save(); return; }
      const names = p.moves.map((m) => DEX.moves[m]?.name ?? m);
      const c = await ui().ask(null, `${who} wants to learn <k>${mv.name}</k>, but already knows four moves. Forget which one?`, [...names, 'Don\u2019t learn it'], { cancel: 4 });
      if (c < 0 || c >= 4) { await this.say(null, `${who} did not learn ${mv.name}.`); return; }
      const old = names[c]; p.moves[c] = it.move;
      try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
      await this.say(null, `1, 2 and\u2026 poof! ${who} forgot ${old} and learned <k>${mv.name}</k>!`);
      this.save();
    });
  }
  /** aimed throws in a wild fight (10 §3): the adventure's ball, on the fight's scene; adventure.js drives it */
  get ballThrow() { return (this.throwRig ??= new BallThrow(this.battle)); }

  // ------------------------------------------------------------------ the Mart (15 §4) ------------------------------------------------------------------
  /** the shop screen's rows: Buy, the Mart's stock at the town's price; Sell, what the bag holds at half the base (key items
   *  never sell) */
  shopList(mode: 'buy' | 'sell') {
    const ids = mode === 'buy' ? S.MART.stock : (Object.keys(S.ITEMS) as ItemId[]).filter((id) => (this.bag[id] ?? 0) > 0 && S.ITEMS[id].pocket !== 'key' && S.ITEMS[id].price > 0);
    return ids.map((id) => ({ ...S.ITEMS[id], count: this.bag[id] ?? 0, price: mode === 'buy' ? S.buyPrice(id) : S.sellPrice(id) }));
  }
  /** how many of `id` a purse and the 999 stack allow at once (the shop's 1-99 stepper clamps to this) */
  canBuy(id: ItemId) { return Math.max(0, Math.min(99, Math.floor(this.money / Math.max(1, S.buyPrice(id))), 999 - (this.bag[id] ?? 0))); }
  /** Premier Balls the last purchase added (15 §4.4), for the shop's line */
  lastBonus = 0;
  buy(id: ItemId, n: number) {
    const cost = S.buyPrice(id) * n;
    this.lastBonus = 0;
    if (n < 1 || n > this.canBuy(id) || cost > this.money) return false;
    this.money -= cost; this.give(id, n);
    const pb = S.premierBonus(id, n);
    if (pb) { this.give('premierball', pb); this.lastBonus = pb; }
    return true;
  }
  sell(id: ItemId, n: number) {
    const have = this.bag[id] ?? 0;
    if (n < 1 || n > have || S.ITEMS[id].pocket === 'key' || S.ITEMS[id].price <= 0) return false;
    this.bag[id] = have - n; this.money = Math.min(9999999, this.money + S.sellPrice(id) * n);
    return true;
  }
  private async talkClerk() {
    this.face('clerk');
    this.people.clerk.play('yes', true);
    await this.say('clerk', this.flags.mart ? 'Welcome back! What\u2019ll it be?' : 'Welcome to the Brambleford Mart! Pok\u00E9 Balls and Potions, fresh off the Kettering barge.');
    this.flags.mart = true;
    this.cam.talk(null);
    await ui().shop({ title: 'Brambleford Mart' });
    // 15 §4.4: closing a shop autosaves
    this.save();
    ui().toast('Saved', true);
  }
  /** the Ring Words read so far, of nine (S01 taught 1-3; each D01 lintel adds its line) */
  ringWords() { if (!this.flags.intro) return 0; let n = 3; for (let k = 4; k <= 8; k++) if (this.flags['lintel' + k]) n++; return n; }

  // ------------------------------------------------------------------ zones: the overworld and the Ringbarrow ------------------------------------------------------------------
  /** the zone's 3D world: shown in this scene, the other taken out (the shared light rig takes this one's values) */
  private setZone(z: M.Zone) {
    M.ZONE.cur = z; this.zone = z; this.cam.tight = z !== 'over'; this.cam.jump();
    const views = { over: this.world?.view, cave: this.cave?.view, gym: this.gym?.view, r03: this.r03?.view, t02: this.t02?.view, g02: this.g02r.world?.view };
    for (const k of ['over', 'cave', 'gym', 'r03', 't02', 'g02'] as const) if (k !== z) views[k]?.hide();
    views[z]?.show(this.scene);
    this.cones?.hideAll(); this.caveAcc = 0; this.grassAcc = 0; this.place = '';
    for (const w of [...this.wilds]) this.despawnWild(w);
    if (z !== 'gym') for (let k = 0; k < 3; k++) this.gym?.dust(k, 0, 0, 0, 0);
  }
  private get here() { return this.zone === 'cave' && this.cave ? this.cave : this.zone === 'gym' && this.gym ? this.gym : this.zone === 'r03' && this.r03 ? this.r03 : this.zone === 't02' && this.t02 ? this.t02 : this.zone === 'g02' && this.g02r.world ? this.g02r.world : this.world; }
  /** a zone build's pace: a few ms a frame when fetched ahead (prefetch()), long slices behind the black (a door taken while the build
   *  is still under way hurries it; an ahead call never slows a build the door started) */
  private paceFor(p: Pace, started: boolean, ahead: boolean) { if (!started || !ahead) p.budget = ahead ? 5 : 50; return p; }
  private ahead = new Set<string>();
  /** each zone is built ahead, a few ms a frame, once its way in is open and the walker nears it (bug hunt S3: the Ringbarrow's first
   *  entry stood 13 s behind the black, G01's 5 s, R03's 8.5 s); a build that fails here is tried again at the door */
  private prefetch() {
    if (this.mode !== 'world') return;
    const P = this.player, near = (x: number, z: number, r: number) => Math.hypot(P.x - x, P.z - z) < r;
    const go = (k: string, open: boolean, build: () => Promise<unknown>) => {
      if (!open || this.ahead.has(k)) return;
      this.ahead.add(k); build().catch(() => { /* built again behind the black */ });
    };
    if (this.zone === 'over') {
      const d = this.world?.doors.barn, Kb = M.BRIDGE;
      go('cave', !!this.flags.d01open && (near(M.BARROW.x, M.BARROW.z, 60) || near(M.GROTTO.x, M.GROTTO.z, 60)), () => this.ensureCave(true));
      go('gym', !!this.flags.ring && !!d && near(d.x, d.z, 50), () => this.ensureGym(true));
      go('r03', M.GATE.g1 && near(Kb.x1, Kb.z, 60), () => this.ensureR03(true));
    } else if (this.zone === 'r03') go('t02', P.z < M.R03.endZ + 60, () => this.ensureT02(true));
    else if (this.zone === 't02') { const H = M.T02.hall; go('g02', this.badges.includes('g01') && near(H.x - H.hx, H.z, 45), () => this.g02r.ensure(true)); }
  }
  private gymPace: Pace = { budget: 50 };
  /** G01's world, built ahead or the first time its door is walked through (behind the black), then kept */
  private ensureGym(ahead = false) {
    const pace = this.paceFor(this.gymPace, !!this.gymP, ahead);
    return (this.gymP ??= buildGym(undefined, pace).then((g) => { this.gym = g; return g; }, (e) => { this.gymP = undefined; throw e; }));
  }
  private async warmGym() {
    if (this.gymWarm) return;
    this.gymWarm = true;
    await this.warmFrame('gym');
  }
  /** a zone's first frame behind the black, drawn inside warmPipelines (the battle's way): every pipeline it asks for, the post chain's
   *  passes and the sun's shadow map too, compiles side by side in the GPU process. compileAsync took 10 s in the cave (bug hunt S3)
   *  and 4-6 s in G01 and R03: the frames drawn while it yielded made their pipelines one by one, which the GPU process compiled in a
   *  row. The draw is done on return (bodies stood out for it can go back); the promise settles when the pipelines are ready */
  private warmFrame(label: string): Promise<void> {
    let warm: Promise<void> = Promise.resolve();
    try {
      (this.R.renderer as unknown as { _nodes?: { nodeFrame?: { update(): void } } })._nodes?.nodeFrame?.update();
      warm = warmPipelines(this.R.renderer, () => this.render());
    } catch (e) { console.warn('[adventure] ' + label + ' warm', e); }
    return withTimeout(warm, 10000, label + ' pipelines').catch(() => { /* the first frames draw what is ready */ });
  }
  /** into the Threshing Barn by its side door (05 §1.1: entering autosaves; the keeper's grounds build behind the same black) */
  private async enterGym() {
    await ui().fade(1, 0.4);
    try { await this.ensureGym(); } catch (e) { console.error('[adventure] gym', e); await ui().fade(0, 0.4); ui().toast('The Threshing Barn could not be built'); return; }
    this.setZone('gym');
    this.arrive('gym@door');
    this.course.cp = 0;
    await this.warmGym();
    await sleep(0.15);
    await ui().fade(0, 0.5);
    this.save();
    if (!this.flags.g01in) {
      this.flags.g01in = true;
      await this.stewardIntro();
    }
  }
  /** out of the barn's side door, onto Brambleford's green by the barn */
  private async exitGym() {
    await ui().fade(1, 0.4);
    this.setZone('over');
    this.arrive('barn@out');
    await sleep(0.15);
    await ui().fade(0, 0.5);
    this.save();
  }
  // ------------------------------------------------------------------ R03 Wardens' Gap (03 §4.2; Region v1's first route) ------------------------------------------------------------------
  r03?: R03World;
  private r03P?: Promise<R03World>;
  private r03Warm = false;
  /** R03's named elder (08 §10.2): Old Wend, a big Slowpoke asleep by the Gorge Falls' pool */
  private oldWend?: Mon;
  /** R03's world, built ahead or the first time the bridge's east end is crossed (behind the black), then kept; its people, wild
   *  bodies and Old Wend at the door (a model's set-up is one 30-70 ms task: folk()) */
  private r03Pace: Pace = { budget: 50 };
  private r03WildP?: Promise<void>;
  private ensureR03(ahead = false) {
    const pace = this.paceFor(this.r03Pace, !!this.r03P, ahead);
    const world = (this.r03P ??= buildR03(undefined, pace).then((r) => { this.r03 = r; return r; }, (e) => { this.r03P = undefined; throw e; }));
    return ahead ? world : world.then(async (r) => { await Promise.all([this.folk('r03', R03_CAST), this.r03WildP ??= this.r03Wild()]); return r; });
  }
  private async r03Wild() {
    const ow = this.oldWend = new Mon('slowpoke', this.root); ow.zone = 'r03'; ow.pose = 'Sleep'; this.extras.push(ow);
    const ids = [...new Set([...S.TABLES.R03A.rows, ...S.TABLES.R03B.rows].map(([id]) => id))].filter((id) => DEX.species[id] && speciesById(id));
    for (const id of ids) if (!this.wildPool.has(id)) { const m = new Mon(id, this.root); m.zone = 'r03'; m.hidden = true; this.wildPool.set(id, m); this.extras.push(m); }
    await Promise.all([ow.load(), ...[...this.wildPool.values()].map((m) => m.load())].map((p) => p.catch(() => null)));
    ow.root.scale.setScalar(1.3);
    for (const m of this.wildPool.values()) m.prepFade();
    this.initR03Wild();
  }
  /** a zone's own people, made and loaded at its door (behind the black, with the world's warm-up to come): a body's assembly is one
   *  45-60 ms task, too long for a frame beside the walk, so a zone built ahead brings its world only. They are placed as the flags
   *  say (everyone else is placed again at the door) */
  private folkP: Record<string, Promise<void>> = {};
  private folk(k: string, cast: string[]) {
    return (this.folkP[k] ??= (async () => {
      const fresh = cast.filter((id) => !this.people[id]).map((id) => this.addPerson(id));
      for (const p of fresh) p.hidden = true;
      await Promise.all(fresh.map((p) => p.load().catch(() => null)));
      for (const p of fresh) { p.fade(0.5); p.fade(1); }
      for (const id of cast) this.placeOne(id);
    })());
  }
  private async warmR03() {
    if (this.r03Warm) return;
    this.r03Warm = true;
    // the wild bodies and the folk stand before the lens for the compile (a hidden one compiles nothing), then back where they belong
    const P = this.player, pool = [...this.wildPool.values()].filter((m) => m.hidden);
    pool.forEach((m, i) => { m.at(P.x + Math.sin(this.cam.yaw) * (5 + (i % 4)) + ((i % 3) - 1) * 1.6, P.z + Math.cos(this.cam.yaw) * (5 + (i % 4))); m.zone = 'r03'; m.y = P.y; m.hidden = false; m.root.visible = true; m.update(0); });
    const warm = this.warmFrame('r03');
    for (const m of pool) { m.hidden = true; m.root.visible = false; }
    await warm;
  }
  /** off Kingpost Bridge's east end into R03 (S14's seam: a dark door, 0.4 s each way) */
  private async enterR03() {
    await ui().fade(1, 0.4);
    try { await this.ensureR03(); } catch (e) { console.error('[adventure] r03', e); await ui().fade(0, 0.4); ui().toast('Wardens\u2019 Gap could not be built'); return; }
    this.setZone('r03');
    this.arrive('r03@bridge');
    await this.warmR03();
    await sleep(0.15);
    await ui().fade(0, 0.5);
    if (!this.flags.r03in) { this.flags.r03in = true; await this.say(null, 'The far end of Kingpost Bridge. The road climbs north up the Wend\u2019s gorge, toward the gap in the hills.'); }
    this.save();
  }
  private async exitR03() {
    await ui().fade(1, 0.4);
    this.setZone('over');
    this.arrive('bridge@east');
    await sleep(0.15);
    await ui().fade(0, 0.5);
    this.save();
  }
  /** R03's walk: where wild ones may appear (R03A the gorge, R03B the orchards), and a lurker in each tall-grass patch */
  private initR03Wild() {
    const was = M.ZONE.cur; M.ZONE.cur = 'r03';
    const R3 = M.R03, spots: (M.XZ & { f: WildZone })[] = [], keep = [...R03_CAST, 'oldwend'].map((k) => M.SPOTS[k]).filter(Boolean);
    for (let x = -30; x <= 32; x += 3) for (let z = -132; z <= 128; z += 3) {
      if (M.sdR03(x, z) > -1.8 || M.lineDist(x, z, R3.lanes[0].pts) < 5 || M.lineDist(x, z, R3.lanes[1].pts) < 5.5 || R3.grass.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 1.5)) continue;
      if (keep.some((s) => Math.hypot(x - s.x, z - s.z) < 8) || Math.hypot(x - R3.pool.x, z - R3.pool.z) < 14) continue;
      spots.push({ x, z, f: z > 5 ? 'R03A' : 'R03B' });
    }
    this.wildSpots.r03 = spots;
    M.ZONE.cur = was;
    this.lurkersBy.r03 = R3.grass.map((g) => ({ g: { ...g, zone: (g.z > 5 ? 'R03A' : 'R03B') as WildZone }, t: 4 + Math.random() * 6, sp: '', lv: 0, x: g.x, z: g.z, rust: -1 }));
  }
  /** the Warden at the gap logs the walker through (first time near the post), and heals from the Warden's kit after (R03 has no Centre) */
  private async ffionLogs() {
    this.flags['r03.ffion'] = true;
    const F = this.people.ffion, s = M.SPOTS['player@ffion'];
    this.emote(() => F.head(new Vector3()), '!', false);
    await sleep(0.5);
    await this.walkTo(this.player, s.x, s.z, 3.4);
    this.face('ffion');
    F.play('command', true);
    await this.say('ffion', 'Hold up, walker. Warden Ffion Rees, Wardens\u2019 Gap. Tamsin\u2019s runner came through at dawn: you\u2019ll be the Pell walker.');
    await this.say('ffion', 'Keeper\u2019s mark, rung at the Old Ring. Gap Log, entry one: walker through, all in order. Noted.');
    await this.say('ffion', 'Lanternfair\u2019s over the orchards and down the rise. Report to the Warden post there. Tamsin went down this morning: it\u2019s her post now.');
    if (this.hurt()) { await this.say('ffion', 'And you\u2019ve been in the long grass. Hold still. Warden\u2019s kit.'); await this.heal(this.lastHeal); }
    this.save();
  }
  private async talkFfion() {
    this.face('ffion');
    if (!this.flags['r03.ffion']) { await this.ffionLogs(); return; }
    await this.say('ffion', this.flags.r03reveal ? 'Seen the basin from the rise? Lanternfair\u2019s the hub. Every gap road meets there.' : 'The Pickers battle anyone with a mark. They\u2019re fair about it. Mostly.');
    if (this.hurt()) { await this.say('ffion', 'Hold still. Warden\u2019s kit.'); await this.heal(this.lastHeal); }
  }
  /** 03 §3.3: the R03 ferryman teaches Surf (6,000, or 500 and a hard lesson, from 1 badge): the river is in spate this season */
  private async talkAbel() {
    this.face('abel');
    if (!this.flags['r03.abel']) {
      this.flags['r03.abel'] = true;
      await this.say('abel', 'Abel Brack. I ferry folk over the Wend and I teach their partners to swim it. Surf, the walkers call it.');
      await this.say('abel', 'Six thousand for the gentle lesson. Five hundred if your partner\u2019s brave enough for the hard one.');
    }
    await this.say('abel', 'Not this season, mind. The Wend\u2019s in spate from the hills. Come back when the water drops, and bring a partner who likes it wet.');
  }
  /** Old Wend: asleep by the pool; woken, a fight (no fleeing it); beaten, the bounty under it; caught, it joins */
  private async talkOldWend() {
    const O = this.oldWend; if (!O) return;
    this.player.face(O.x, O.z);
    const k = await ui().ask(null, 'A Slowpoke as big as a boat, asleep with its tail in the plunge pool. The Wardens call it <k>Old Wend</k>. Wake it?', ['Wake it', 'Let it sleep'], { cancel: 1 });
    if (k !== 0) return;
    if (!this.alive()) { await this.say(null, 'Not with your partner in that state.'); return; }
    O.pose = ''; O.roar();
    try { AUDIO.cry('slowpoke', 0.8); } catch { /* no sound */ }
    this.emote(() => O.head(new Vector3()), '?', false);
    await sleep(1.0);
    const t = S.ELDER;
    const r = await this.fight('wild', { name: 'Old Wend', team: S.teamOf(t), tier: t.tier, music: MUSIC.boss, boss: true });
    if (r !== 'win' && r !== 'caught') { O.pose = 'Sleep'; return; }
    this.flags['elder.oldwend'] = r === 'caught' ? 'caught' : 'ko';
    O.hidden = true;
    if (r === 'caught' && this.caught) { const p = this.caught; this.caught = null; await this.say(null, `Gotcha! Old Wend was caught! It joins {name}\u2019s party with ${p.hp} HP.`); }
    else await this.say(null, 'Old Wend yawns enormously, rolls into the pool and sinks out of sight.');
    if (!this.flags['elder.oldwend.bounty']) {
      this.flags['elder.oldwend.bounty'] = true;
      this.give('kingsrock', 1);
      try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
      await this.say(null, 'Where it slept, something glints in the shallows. {name} found a <k>King\u2019s Rock</k>!');
    }
    this.save();
  }
  /** 03 §4.2's reveal: from the crest the basin opens below, Lanternfair round its bell tower (once) */
  private async reveal() {
    this.flags.r03reveal = true;
    const P = this.player;
    await this.walkTo(P, 0.3, M.R03.crestZ - 3, 3.0);
    P.face(TOWN3.x, TOWN3.z);
    this.cam.frame(new Vector3(P.x - 3.5, P.y + 3.4, P.z + 6.5), new Vector3(TOWN3.x, TOWN3.y + 10, TOWN3.z));
    await sleep(1.3);
    ui().banner('Lanternfair', 'The hub of Cirra, where the four gap roads meet');
    await sleep(1.6);
    await this.say(null, 'Below the rise the land opens like a bowl: the lake, the Wend\u2019s two arms, and the roofs of <k>Lanternfair</k> round its bell tower.');
    await this.say(null, 'Somewhere down there is the Warden post, and a Kettering who doesn\u2019t like to be kept waiting.');
    this.save();
  }
  /** R03's talkables: its people, Old Wend, the signs */
  private r03Talkables(out: Talkable[]) {
    const P = this.people, person = (id: string, run: () => Promise<void>, verb = 'Talk', r = 3.2) => { const p = P[id]; if (p && !p.hidden && p.zone === 'r03') out.push({ id, x: p.x, z: p.z, r, verb, label: S.CAST[id].name, run }); };
    person('ffion', () => this.talkFfion());
    person('abel', () => this.talkAbel());
    const O = this.oldWend;
    if (O && !O.hidden && O.zone === 'r03') out.push({ id: 'oldwend', x: O.x, z: O.z, r: 3.8, y: O.y, verb: 'Look', label: 'Old Wend', run: () => this.talkOldWend() });
    for (const s of SIGNS3) out.push({ id: 'sign3:' + s.title, x: s.x, z: s.z, r: 2.2, verb: 'Read', label: s.title, run: () => this.say(null, s.text) });
    return out;
  }

  // ------------------------------------------------------------------ T02 Lanternfair (03 §4.1; Region v1's hub) ------------------------------------------------------------------
  t02?: T02World;
  private t02P?: Promise<T02World>;
  private t02Warm = false;
  /** T02's world, built ahead or the first time R03's rise is walked down (behind the black), then kept; its people at the door */
  private t02Pace: Pace = { budget: 50 };
  private ensureT02(ahead = false) {
    const pace = this.paceFor(this.t02Pace, !!this.t02P, ahead);
    const world = (this.t02P ??= buildT02(undefined, pace).then((t) => { this.t02 = t; return t; }, (e) => { this.t02P = undefined; throw e; }));
    return ahead ? world : world.then(async (t) => { await this.folk('t02', T02_CAST); t.stake(this.flags['cl.c02'] !== 2); return t; });
  }
  private async warmT02() {
    if (this.t02Warm) return;
    this.t02Warm = true;
    // (the float's lanterns compile with the rest: shown for the warm-up frame, hidden again)
    this.t02?.float(true);
    const warm = this.warmFrame('t02');
    this.t02?.float(false);
    await warm;
  }
  /** down R03's rise into Lanternfair by the gap road (a dark door, 0.4 s each way) */
  private async enterT02() {
    await ui().fade(1, 0.4);
    try { await this.ensureT02(); } catch (e) { console.error('[adventure] t02', e); await ui().fade(0, 0.4); ui().toast('Lanternfair could not be built'); this.arrive('r03@end'); return; }
    this.setZone('t02');
    this.arrive('t02@south');
    await this.warmT02();
    await sleep(0.15);
    await ui().fade(0, 0.5);
    if (!this.flags.t02in) {
      this.flags.t02in = true;
      this.place = 'Lanternfair';
      ui().banner('Lanternfair', 'The hub, where the four gap roads meet');
      await sleep(1.2);
      await this.say(null, 'Lanternfair: roofs round a bell tower, the Wend running either side of the town in two arms, and paper lanterns strung over every street.');
      if (!this.flags['b2.board']) await this.say(null, 'The Warden post is over the west arm. Tamsin will be waiting.');
    }
    this.save();
  }
  private async exitT02() {
    await ui().fade(1, 0.4);
    this.setZone('r03');
    this.arrive('r03@end');
    await sleep(0.15);
    await ui().fade(0, 0.5);
    this.save();
  }
  /** T02's walk each frame: the south gate, B2.0, Juno's word on the Market Hall's steps */
  private t02Tick(roam: boolean, ready: boolean) {
    const P = this.player;
    if (this.busy || !roam) return;
    if (P.z > M.T02.exitZ) { void this.run(() => this.exitT02()); return; }
    const T = this.people.tamsin, J = this.people.juno;
    if (!this.flags['b2.board'] && T && !T.hidden && T.zone === 't02' && Math.hypot(P.x - T.x, P.z - T.z) < 9) { void this.run(() => this.claimsBrief()); return; }
    if (ready && !this.flags['t02.juno'] && J && !J.hidden && J.zone === 't02' && Math.hypot(P.x - J.x, P.z - J.z) < 8) void this.run(() => this.junoWaits());
  }
  /** 04 B2.0: Tamsin at her new post, the Claim Board: what a claim is (4 boxes); act 2 begins */
  private async claimsBrief() {
    this.flags['b2.board'] = true;
    const T = this.people.tamsin, s = M.SPOTS['player@tamsin'];
    this.emote(() => T.head(new Vector3()), '!', false);
    await sleep(0.4);
    await this.walkTo(this.player, s.x, s.z, 3.2);
    this.face('tamsin');
    T.play('command', true);
    await this.say('tamsin', 'There you are. Warden Orrell, Lanternfair post, as of this morning. Ring Log, entry five: the Pell walker reports. Noted.');
    const B = M.T02.board;
    this.cam.frame(new Vector3(B.x + 5.5, 2.6, B.z + 3.2), new Vector3(B.x, 1.5, B.z));
    await this.say('tamsin', 'That\u2019s the Claim Board. The Stakehold has a new trick: they stake a thing, a toll, a door, a yard, and post a claim on it. By old ring law, a claim stands until somebody answers it.');
    await this.say('tamsin', 'Answering means a battle. Two Stakers guard each claim. Beat them both and the stake comes down. Lose, and the claim stands another day.');
    await this.say('tamsin', 'Wardens can\u2019t answer claims. We log them. But a walker with a keeper\u2019s mark can. Every town on the ring roads has one posted. Ours is on the lantern quay.');
    this.cam.talk(null);
    await this.say('tamsin', 'Breck\u2019s put a toll on the quay where the lanterns are set. Nobody\u2019s floated a lantern in a week. If you\u2019re minded to answer it, that\u2019s where they are.');
    this.flags.act = 2;
    this.save();
    ui().toast('Saved', true);
  }
  /** the Claim Board: every live claim (04 §2.4), from the flags */
  private readBoard() {
    const c02 = this.flags['cl.c02'] === 2;
    const rows = [
      `<k>C02 Lanternfair</k>: a toll on the lantern quay. ${c02 ? 'ANSWERED by the Pell walker.' : 'Staked by Breck. Unanswered.'}`,
      '<k>C03 Hollowbough</k>: the sawpit and the woodwright\u2019s shears. Staked.',
      '<k>C04 Gullwharf</k>: a tithe at the fish market\u2019s weigh-beam. Staked.',
      'C05 Cairnfell, C07 Rimewell, C08 Kilnridge: posted, the roads not yet open to you.',
    ];
    return this.say(null, 'THE CLAIM BOARD. Claims posted under ring law, kept by the Wardens.\n' + rows.join('\n'));
  }
  private async talkTamsinT02() {
    this.face('tamsin');
    if (this.flags['cl.c02'] === 2) await this.say('tamsin', 'Ring Log, entry six: the quay toll answered. Lanterns on the water again. I\u2019ve never been so glad to write something down.');
    else await this.say('tamsin', 'The quay toll\u2019s on the board. Breck and Dunn, on the lantern quay north of the square. Two battles; heal at the Centre first.');
    if (this.hurt()) { await this.say('tamsin', 'Hold still. Warden\u2019s kit.'); await this.heal(this.lastHeal); }
  }
  /** Juno on the Market Hall's steps (S13's note: "Gone ahead to Lanternfair"): no battle at one mark; she goes west (rival 2's site) */
  private async junoWaits() {
    this.flags['t02.juno'] = true;
    const J = this.people.juno, s = M.SPOTS['player@juno'];
    this.emote(() => J.head(new Vector3()), '!', false);
    await sleep(0.4);
    await this.walkTo(this.player, s.x, s.z, 3.2);
    this.face('juno');
    await this.say('juno', 'Took you long enough. I\u2019ve been here since the market opened.');
    await this.say('juno', 'The Market Hall\u2019s keeper, Nell Wickham, keeps her lamps low. You cross her hall in the dark, or her lamplighters battle you for it.');
    await this.say('juno', 'And her ghosts laugh off Normal and Fighting moves. My Ponyta\u2019s Tackles went straight through them. Bring something with a bite.');
    J.play('yes', true);
    await this.say('juno', 'So I\u2019m going west, over the Saddle Stone. Win another mark, Pell, and I\u2019ll be waiting there. Then we settle one-nil.');
    this.cam.talk(null);
    // (south of the grain market, clear of Maud and the stalls: a straight line west cuts through the grain market's posts)
    await this.walkTo(J, 6, 6, 4.2);
    await this.walkTo(J, -2, 10.5, 4.2);
    await this.walkTo(J, -24, 10.5, 5.5);
    await this.fadeOut(J, 0.5);
    J.hidden = true;
    this.save();
  }
  /** C02: the lantern quay's toll. Dunn first, then Breck (04 §2.4: two Stakers, normal); both beaten -> the stake down, the float */
  private async talkStaker(id: 'dunn' | 'breck') {
    const t = S.trainer(id === 'dunn' ? 't02.staker.dunn' : 't02.staker.breck');
    this.face(t.who);
    if (!this.flags['b2.board']) { await this.say(t.who, id === 'breck' ? 'Toll\u2019s posted, walker. If you don\u2019t know what a claim is, ask a Warden. The post\u2019s over the west arm.' : 'Read the Claim Board first. Then come and argue.'); return; }
    if (this.flags['beat.' + t.id]) { await this.say(t.who, t.lines.after); return; }
    if (id === 'breck' && !this.flags['beat.t02.staker.dunn']) { await this.say('breck', 'Dunn holds the first stake. Answer that and then we\u2019ll talk.'); return; }
    if (!this.alive()) { await this.say(t.who, 'Your partner can\u2019t stand. Claims keep. Go to the Centre.'); return; }
    // (the shared trainer battle: its purse, the beat flag, the save; the Stakers' own fight used to skip the purse)
    if ((await this.trainerBattle(t)) !== 'win') return;
    if (id === 'breck') { await this.claimAnswered(); this.save(); }
  }
  /** C02 answered: the stake comes down, and that evening the lanterns float (04 §2.4's reward: the lantern-float scene) */
  private async claimAnswered() {
    this.flags['cl.c02'] = 2;
    const B = this.people.breck, D = this.people.dunn, P = this.player, tw = this.t02;
    B.play('throw', true);
    await sleep(0.8);
    tw?.stake(false);
    try { AUDIO.gen('hit', 0.45); } catch { /* no sound */ }
    await this.say(null, 'Breck pulls the stake out of the quay and rolls up the toll notice. <k>The lantern quay claim is answered.</k>');
    await Promise.all([this.walkTo(B, 30, -20, 4), this.walkTo(D, 28, -22, 4)]);
    await Promise.all([this.fadeOut(B, 0.4), this.fadeOut(D, 0.4)]);
    B.hidden = D.hidden = true;
    // the float: dusk over the quay (the cut lands in the late afternoon, and the light goes on falling through the first shot), the
    // lanterns set on both arms and drifting south
    await ui().fade(1, 0.8);
    tw?.dusk(0.4, 0);
    tw?.dusk(1, 3.6);
    tw?.float(true);
    const s = M.SPOTS['player@quay']; P.at(s.x, s.z, s.yaw); this.feet();
    // (over the east arm itself, south of the quay bridge: 9 m west of it the lens sat inside the Market Hall's roof)
    this.cam.frame(new Vector3(M.T02.arms[1].x, 6.5, M.T02.lakeZ + 40), new Vector3(M.T02.arms[1].x - 1, -0.6, M.T02.lakeZ + 8));
    await sleep(0.4);
    await ui().fade(0, 1.2);
    ui().banner('The Lantern Float', 'Lanternfair \u00B7 Every night, again');
    await sleep(2.6);
    await this.say(null, 'That evening the quay fills. One by one the lanterns go onto the water, and the Wend carries them south toward the gap.');
    this.cam.frame(new Vector3(M.T02.arms[0].x + 8, 5.5, M.T02.lakeZ + 46), new Vector3(M.T02.arms[0].x, -0.6, M.T02.lakeZ + 24));
    await sleep(2.4);
    await this.say(null, 'Somebody presses a lantern into {name}\u2019s hands. <k>{partner}</k> watches it bob away on the dark water.');
    await ui().fade(1, 0.8);
    tw?.float(false);
    // (the morning light comes back under the black and the fade up)
    tw?.dusk(0, 1.1);
    this.cam.talk(null);
    await sleep(0.3);
    await ui().fade(0, 0.8);
    const pay = 1000;
    this.money += pay;
    await this.say(null, `The stallholders pass a hat round the quay for the walker who answered the toll. {name} got <k>${num(pay)}</k>.`);
  }
  /** 26 Q6: Imogen Leat, Warden naturalist: the Register's first tier (3 kinds caught) pays */
  private async talkImogen() {
    this.face('imogen');
    const kinds = new Set(this.party.map((p) => p.species)).size;
    if (!this.flags['dx.claimed']) {
      await this.say('imogen', 'Imogen Leat, Warden naturalist. I keep the Register: every kind of Pok\u00E9mon walkers bring past this post.');
      if (kinds >= 3) {
        this.flags['dx.claimed'] = 1;
        this.give('pokeball', 5);
        try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
        await this.say('imogen', `${kinds} kinds in your party already! That\u2019s the Register\u2019s first tier. Here: <k>5 Pok\u00E9 Balls</k>, Warden issue.`);
        this.save();
        return;
      }
      await this.say('imogen', `Bring me three kinds and I\u2019ll pay the first tier. You have ${kinds}. The long grass on the gap road is a good start.`);
      return;
    }
    await this.say('imogen', 'Every kind you catch goes in the Register. The next tier comes with the full Register. Keep looking.');
  }
  private async talkKeeper2() {
    this.face('keeper2');
    if (!this.party.length) { await this.say('keeper2', 'Welcome to the Lanternfair Centre. Come back with a partner.'); return; }
    const k = await ui().ask(this.who('keeper2'), 'Welcome to the Lanternfair Centre. Shall I look after your Pok\u00E9mon?', ['Yes, please', 'No, thanks'], { cancel: 1 });
    if (k !== 0) { await this.say('keeper2', 'Mind the quays after dark.'); return; }
    await this.heal('t02');
    this.people.keeper2.play('yes', true);
    await this.say('keeper2', 'All fighting fit. If you black out on the ring roads, you\u2019ll wake up here now.');
  }
  private async talkClerk2() {
    this.face('clerk2');
    this.people.clerk2.play('yes', true);
    await this.say('clerk2', this.flags.mart2 ? 'Back again? Take your time.' : 'Welcome to the Lanternfair Mart! Same prices as Brambleford, and nobody haggles here. Mostly.');
    this.flags.mart2 = true;
    this.cam.talk(null);
    await ui().shop({ title: 'Lanternfair Mart' });
    this.save();
    ui().toast('Saved', true);
  }
  /** T02's talkables: its people, the board, the hall's door, the grain market, the tower, the signs */
  private t02Talkables(out: Talkable[]) {
    const P = this.people, person = (id: string, run: () => Promise<void>, verb = 'Talk', r = 3.2) => { const p = P[id]; if (p && !p.hidden && p.zone === 't02') out.push({ id, x: p.x, z: p.z, r, verb, label: S.CAST[id].name, run }); };
    person('tamsin', () => (this.flags['b2.board'] ? this.talkTamsinT02() : this.claimsBrief()));
    person('imogen', () => this.talkImogen());
    person('keeper2', () => this.talkKeeper2(), 'Talk', 3.8);
    person('clerk2', () => this.talkClerk2(), 'Shop', 3.8);
    person('dunn', () => this.talkStaker('dunn'), this.flags['beat.t02.staker.dunn'] || !this.flags['b2.board'] ? 'Talk' : 'Battle');
    person('breck', () => this.talkStaker('breck'), this.flags['beat.t02.staker.breck'] || !this.flags['beat.t02.staker.dunn'] ? 'Talk' : 'Battle');
    person('juno', () => this.junoWaits());
    person('townsfolk1', async () => { this.face('townsfolk1'); await this.say('townsfolk1', this.flags['cl.c02'] === 2 ? 'Lanterns on the water again! I sold forty last night. Forty!' : 'Lanterns, walker? Nobody\u2019s buying. What\u2019s the use, with a toll on the quay?'); });
    person('townsfolk2', async () => { this.face('townsfolk2'); await this.say('townsfolk2', 'I light every lamp in town at dusk, and the bell tower tells me when. Eighty-one lamps. I counted them twice.'); });
    const T = M.T02, B = T.board, H = T.hall, G = T.grain, Tw = T.tower;
    out.push({ id: 'claimboard', x: B.x + 1.0, z: B.z, r: 2.4, verb: 'Read', label: 'Claim Board', run: () => this.readBoard() });
    // G02 (g02-run.ts): open to a walker with a keeper's mark
    if (this.badges.includes('g01')) out.push({ id: 'hall-door', x: H.x - H.hx - 1.2, z: H.z, r: 2.6, verb: 'Enter', label: 'Market Hall', run: () => this.g02r.enter() });
    else out.push({ id: 'hall-door', x: H.x - H.hx - 1.2, z: H.z, r: 2.6, verb: 'Look', label: 'Market Hall', run: () => this.say(null, 'MARKET HALL. Keeper: N. Wickham, Ghost type. A notice on the door: <k>\u201CLamps low. Walkers with a keeper\u2019s mark only.\u201D</k> The hall is dark inside.') });
    out.push({ id: 'grain', x: G.x + G.hx + 0.8, z: G.z, r: 3, verb: 'Look', label: 'Grain market', run: () => this.say(null, 'The old grain market: an open hall, roped off, sacks stacked under its beams. A board says the Wardens mean to make it a battle hall one day, for Champions only.') });
    out.push({ id: 'tower', x: Tw.x, z: Tw.z + Tw.h / 2 + 1.2, r: 2.6, verb: 'Look', label: 'Bell tower', run: async () => { try { AUDIO.cry('bronzong', 0.35); } catch { /* no sound */ } await this.say(null, 'Lanternfair\u2019s bell tower. It rings the hours for the market, and the lamplighters go out at its last stroke before dark.'); } });
    for (const s of SIGNS2) out.push({ id: 'sign2:' + s.title, x: s.x, z: s.z, r: 2.4, verb: 'Read', label: s.title, run: () => this.say(null, s.text) });
    return out;
  }
  /** D01's world, built ahead (`ahead`: a few ms a frame, update() starts it as the walker nears a way in) or the first time a door
   *  is walked through (behind the black, in long slices: a build still under way is hurried), then kept */
  private cavePace: Pace = { budget: 50 };
  private ensureCave(ahead = false) {
    const pace = this.paceFor(this.cavePace, !!this.caveP, ahead);
    return (this.caveP ??= buildCave(undefined, pace).then(async (c) => {
      this.cave = c;
      for (const p of PICKUPS) c.pickups[p.id].visible = !this.flags[p.id];
      // the Offering Niche's blocks get their colliders (they move: index.ts slides them)
      this.nicheS.boxes = M.NICHE.blocks.map(() => { const b: M.Box = { x: 0, z: 0, hx: M.NICHE.half, hz: M.NICHE.half, rot: 0 }; M.addBox(b, 'cave'); return b; });
      this.nicheReset();
      await this.initCaveWild();
      return c;
    }, (e) => { this.caveP = undefined; throw e; }));
  }
  private caveWarm = false;
  /** the first frame in the cave builds its shaders: done here, still behind the black */
  private async warmCave() {
    if (this.caveWarm) return;
    this.caveWarm = true;
    // the cave's wild bodies stand in front of the lens for the warm-up frame (a hidden one draws nothing), then go back to the pool
    const P = this.player, ids = new Set([...S.TABLES.D01A.rows, ...S.TABLES.D01B.rows].map(([id]) => id));
    const pool = [...this.wildPool.entries()].filter(([id, m]) => ids.has(id) && m.hidden).map(([, m]) => m), was = pool.map((m) => m.zone);
    pool.forEach((m, i) => { m.at(P.x + Math.sin(this.cam.yaw) * (4 + (i % 4)) + ((i % 3) - 1) * 1.5, P.z + Math.cos(this.cam.yaw) * (4 + (i % 4))); m.y = P.y; m.zone = 'cave'; m.hidden = false; m.root.visible = true; m.update(0); });
    const warm = this.warmFrame('cave');
    pool.forEach((m, i) => { m.hidden = true; m.root.visible = false; m.zone = was[i]; });
    await warm;
  }
  /** the walker (and the lead at heel) stand at a spot after a door: the camera behind them, everyone where the flags say */
  private arrive(k: string) {
    const s = M.SPOTS[k], z = this.zone;
    this.player.at(s.x, s.z, s.yaw); this.player.zone = z; this.vel.x = this.vel.z = 0; this.feet();
    this.follower.warp(s.x - Math.sin(s.yaw) * 1.8, s.z - Math.cos(s.yaw) * 1.8, z);
    this.placeAll();
    this.tickActors(0);
    this.cam.behind(s.yaw); this.cam.jump(); this.cam.update(0, s.x, M.standY(s.x, s.z), s.z, null);
    this.grace = S.ENCOUNTER.grace;
  }
  /** through the barrow door (from the Spur) or the R01 grotto, into the Ringbarrow (07: a dark door, 0.4 s each way) */
  private async enterCave(via: 'door' | 'grotto') {
    await ui().fade(1, 0.4);
    try { await this.ensureCave(); } catch (e) { console.error('[adventure] cave', e); await ui().fade(0, 0.4); ui().toast('The Ringbarrow could not be built'); return; }
    this.setZone('cave');
    this.arrive(via === 'door' ? 'cave@door' : 'cave@grotto');
    await this.warmCave();
    await sleep(0.15);
    await ui().fade(0, 0.5);
    if (!this.flags.d01in) {
      this.flags.d01in = true;
      await this.say(null, via === 'door' ? 'Cold air, and the smell of wet stone. The barrow goes back much further than any barrow should.' : 'Worn steps go down from the grotto into the dark. Somewhere below, water drips.');
    }
    this.save();
  }
  /** out of the Ringbarrow by either mouth; S09 plays there once line nine has been found */
  private async exitCave(via: 'door' | 'grotto') {
    await ui().fade(1, 0.4);
    this.setZone('over');
    this.arrive(via === 'door' ? 'barrow@out' : 'grotto@out');
    await sleep(0.15);
    await ui().fade(0, 0.5);
    if (this.flags.cut && !this.flags.d01done) await this.reportBarrow();
    this.save();
  }
  // ---- S07: the eight lintels, the ninth's empty slot, the finds
  private async readLintel(n: number) {
    const ord = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][n - 1], line = RING_WORDS[n - 1];
    this.player.face(M.CAVE.lintels.find((l) => l.n === n)!.x, M.CAVE.lintels.find((l) => l.n === n)!.z);
    await this.say(null, `The ${ord} lintel. Cut deep, in the old hand: <k>\u201C${line}\u201D</k>`);
    if (n <= 3) await this.say(null, 'Edda\u2019s words, to the letter. The same line is cut inside the Walker\u2019s Ring.');
    if (!this.flags['lintel' + n]) {
      this.flags['lintel' + n] = true;
      const read = M.CAVE.lintels.filter((l) => this.flags['lintel' + l.n]).length;
      this.flags.lintels = read;
      try { AUDIO.gen('statUp', 0.3); } catch { /* no sound */ }
      if (n > 3) ui().toast(`Ring Words line ${n} \u00B7 ${this.ringWords()} of 9 known`, true);
      if (read === 8) await this.say(null, 'Eight lintels, eight lines. At the gallery\u2019s end the ninth slot stands empty.');
    }
  }
  private async takePickup(p: (typeof PICKUPS)[number]) {
    this.flags[p.id] = true;
    if (this.cave) this.cave.pickups[p.id].visible = false;
    this.give(p.item, p.n);
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    await this.say(null, `{name} found <k>${p.n > 1 ? p.n + ' ' : 'a '}${S.ITEMS[p.item].name}${p.n > 1 ? 's' : ''}</k>!`);
    this.save();
  }
  // ---- 17 §5.2: the Offering Niche, two blocks onto two plates (8 pushes at best); solved, the niche opens on a Revive and a lore note
  /** the blocks where they began (or on the plates, once solved), the slab shut or open, the find there or taken */
  private nicheReset() {
    const N = this.nicheS, C = this.cave; if (!C || !N.boxes.length) return;
    const solved = !!this.flags['pz.niche'];
    N.at = (solved ? M.NICHE.plates : M.NICHE.blocks).map(([i, j]) => [i, j] as [number, number]);
    N.slide = null; N.push = { k: -1, dx: 0, dz: 0, t: 0 }; N.slabT = solved ? 1 : 0;
    N.at.forEach(([i, j], k) => { const c = M.NICHE.cell(i, j); N.boxes[k].x = c.x; N.boxes[k].z = c.z; C.niche.blocks[k].position.set(c.x, M.caveFloorY(c.x, c.z), c.z); });
    C.niche.slab.position.x = M.NICHE.niche.x + (solved ? 1.95 : 0);
    C.niche.ball.visible = solved && !this.flags['pz.niche.got'];
  }
  private nicheTick(dt: number) {
    const N = this.nicheS, C = this.cave, P = this.player; if (!C || !N.boxes.length) return;
    // (after a push, a short rest before the next one can build: it wears off with time, pushing or not)
    if (N.push.t < 0) N.push.t = Math.min(0, N.push.t + dt);
    // a slide in progress: 2 m in 0.6 s (17 §4.3), eased
    if (N.slide) {
      const s = N.slide; s.t = Math.min(1, s.t + dt / 0.6); const e = s.t * s.t * (3 - 2 * s.t), x = s.fx + (s.tx - s.fx) * e, z = s.fz + (s.tz - s.fz) * e;
      N.boxes[s.k].x = x; N.boxes[s.k].z = z; C.niche.blocks[s.k].position.set(x, M.caveFloorY(x, z), z);
      if (s.t >= 1) { N.slide = null; if (!this.flags['pz.niche'] && M.nicheSolved(N.at)) void this.run(() => this.nicheSolved()); }
    }
    // the plates glow while weighed down; after three resets the plates pulse, so the goal shows (17 §5.1)
    const pulse = N.resets >= 3 && !this.flags['pz.niche'] ? 0.35 + 0.35 * Math.sin(performance.now() / 300) : 0;
    M.NICHE.plates.forEach(([i, j], k) => { const on = N.at.some(([a, b]) => a === i && b === j) && !N.slide ? 1 : pulse; const u = C.niche.plates[k]; u.value += (on - u.value) * Math.min(1, dt * 6); });
    if (this.flags['pz.niche'] && N.slabT < 1) { N.slabT = Math.min(1, N.slabT + dt / 1.4); const e = N.slabT * N.slabT * (3 - 2 * N.slabT); C.niche.slab.position.x = M.NICHE.niche.x + 1.95 * e; }
    // a push: the walker leaning on a block's face, square to it, for 0.35 s
    const wl = Math.hypot(this.want.x, this.want.z);
    if (this.busy || N.slide || this.flags['pz.niche'] || wl < 0.5 || this.air.y > 0.6) { N.push.t = Math.min(N.push.t, 0); return; }
    const ux = this.want.x / wl, uz = this.want.z / wl, H = M.NICHE.half;
    let hit = -1, dx = 0, dz = 0;
    N.at.forEach(([i, j], k) => {
      const c = M.NICHE.cell(i, j), ox = P.x - c.x, oz = P.z - c.z;
      if (Math.abs(ox) >= Math.abs(oz)) { if (Math.abs(oz) < 0.8 && Math.abs(ox) < H + 0.65 && -Math.sign(ox) * ux > 0.75) { hit = k; dx = -Math.sign(ox); dz = 0; } }
      else if (Math.abs(ox) < 0.8 && Math.abs(oz) < H + 0.65 && -Math.sign(oz) * uz > 0.75) { hit = k; dx = 0; dz = -Math.sign(oz); }
    });
    if (hit < 0) { N.push.t = Math.min(N.push.t, 0); return; }
    if (N.push.k !== hit || N.push.dx !== dx || N.push.dz !== dz) N.push = { k: hit, dx, dz, t: Math.min(N.push.t, 0) };
    if (N.push.t >= 0 && (N.push.t += dt) < 0.35) return;
    if (N.push.t < 0.35) return;
    N.push.t = -0.3;
    const [i, j] = N.at[hit], ni = i + dx, nj = j + dz;
    if (M.nicheFree(ni, nj, N.at, hit)) {
      N.at[hit] = [ni, nj];
      const f = M.NICHE.cell(i, j), t = M.NICHE.cell(ni, nj);
      N.slide = { k: hit, fx: f.x, fz: f.z, tx: t.x, tz: t.z, t: 0 };
      try { AUDIO.gen('hit', 0.3); } catch { /* no sound */ }
    } else { try { AUDIO.gen('hit', 0.12); } catch { /* no sound */ } }
  }
  private async nicheSolved() {
    this.flags['pz.niche'] = true;
    try { AUDIO.gen('statUp', 0.5); } catch { /* no sound */ }
    this.emote(() => new Vector3(M.NICHE.niche.x, 2.4, M.NICHE.niche.z - 0.6), '!', false);
    await sleep(0.4);
    await this.say(null, 'Both plates sink a finger\u2019s depth with a grinding sigh. In the south wall, the stone slab over the niche slides aside.');
    if (this.cave) this.cave.niche.ball.visible = !this.flags['pz.niche.got'];
    this.save();
  }
  private async nicheTake() {
    const N = M.NICHE.niche;
    this.player.face(N.x, N.z);
    if (!this.flags['pz.niche.got']) {
      this.flags['pz.niche.got'] = true;
      if (this.cave) this.cave.niche.ball.visible = false;
      this.give('revive', 1);
      try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
      await this.say(null, '{name} found a <k>Revive</k>!');
      await this.say(null, 'Under it, a slate scratched in the old hand: <k>\u201CWHAT THE RING SETTLES STAYS SETTLED.\u201D</k>');
      await this.say(null, 'Below, in a dozen hands and none of them new: <k>left one, took one. Walk well.</k> The walkers of Cirra left their first winnings here, and took a stranger\u2019s for the road.');
      this.save();
      return;
    }
    await this.say(null, 'The slate in the niche: <k>\u201CWHAT THE RING SETTLES STAYS SETTLED.\u201D</k> Left one, took one. Walk well.');
  }
  /** the ring-stone by the way in (17 §5.1's reset marker) */
  private async nicheResetStone() {
    if (this.flags['pz.niche']) { await this.say(null, 'A ring is cut in the stone, worn smooth by hands. The offering has been made.'); return; }
    const k = await ui().ask(null, 'A ring is cut in the stone, worn smooth by hands. Put the blocks back where they began?', ['Yes', 'No'], { cancel: 1 });
    if (k !== 0) return;
    await ui().fade(1, 0.3);
    this.nicheS.resets++;
    this.nicheReset();
    try { AUDIO.gen('hit', 0.25); } catch { /* no sound */ }
    await sleep(0.1);
    await ui().fade(0, 0.3);
    if (this.nicheS.resets === 3) ui().toast('The two plates glow: a block on each', false);
  }
  // ---- S07: Breck comes up the ramp at a run (they dug, it woke, they ran)
  private async breckRuns() {
    this.flags.breckRan = true;
    const Bk = this.people.breck, s = M.SPOTS['breck@ramp'];
    Bk.at(s.x, s.z, s.yaw); Bk.zone = 'cave'; Bk.hidden = false; Bk.fadeK = 1; Bk.y = M.standY(s.x, s.z);
    try { AUDIO.cry('onix', 0.35); } catch { /* no sound */ }
    await sleep(0.5);
    this.emote(() => Bk.head(new Vector3()), '!', true);
    this.player.face(Bk.x, Bk.z);
    await this.walkTo(Bk, -11, 1.2, 6.2);
    await this.walkTo(Bk, this.player.x - 2.2, this.player.z + (this.player.z > 0 ? -1.6 : 1.6), 5.5, 0.3);
    this.face('breck');
    await this.say('breck', 'Survey suspended! Pending a, um, structural review!');
    await this.say('breck', 'It was asleep when we started digging. Nobody said the lintel was holding anything up. Nobody said it was alive!');
    this.cam.talk(null);
    await this.walkTo(Bk, Bk.x + 6, 0.4, 6.5);
    await this.walkTo(Bk, 24, 0.6, 6.5);
    await this.fadeOut(Bk, 0.4);
  }
  // ---- S08: the Lintel Hall. Wynn backed against the fallen lintel, the Onix coiled before him; the fight; line nine
  private hallHold = false;
  private async lintelHall() {
    const W = this.people.wynn, O = this.onix!;
    // 04 §8's pre-fight check: a hurt party is asked first; "Not yet" holds the beat until the walker leaves the hall and comes back
    if (this.hurt()) {
      this.player.face(O.x, O.z);
      const k = await ui().ask(null, 'Something huge shifts in the dark ahead, and stone grinds on stone. Go on?', ['Go on', 'Not yet'], { cancel: 1 });
      if (k !== 0) { this.hallHold = true; return; }
    }
    const s = M.SPOTS['player@hall'];
    await this.walkTo(this.player, s.x, s.z, 3.2);
    this.player.face(O.x, O.z);
    O.roar();
    try { AUDIO.cry('onix', 0.8); } catch { /* no sound */ }
    this.emote(() => W.head(new Vector3()), '!', false);
    await sleep(0.6);
    this.face('wynn');
    if (this.flags.s08) await this.say('wynn', 'Water, grass or fighting. Hurry.');
    else {
      await this.say('wynn', 'Don\u2019t laugh. They dug, it woke, they ran.');
      await this.say('wynn', 'It\u2019s all rock. Water, grass or fighting moves crack it.');
    }
    this.flags.s08 = true;
    this.cam.talk(null);
    const t = S.BOSS, sp = DEX.species.onix;
    try { AUDIO.cry('onix', 0.6); } catch { /* no sound */ }
    const r = await this.fight('wild', { name: `Wild ${sp?.name ?? 'Onix'}`, team: S.teamOf(t), tier: t.tier, music: MUSIC.boss, boss: true });
    if (r !== 'win' && r !== 'caught') return;   // a loss blacked out: the beat replays with Wynn's one box
    this.flags.d01boss = r === 'caught' ? 'caught' : 'won';
    O.hidden = true;
    if (r === 'caught' && this.caught) { const p = this.caught; this.caught = null; await this.say(null, `Gotcha! ${sp?.name ?? 'Onix'} was caught! It joins {name}\u2019s party with ${p.hp} HP.`); }
    else if (r === 'win') await this.say(null, 'The Onix shudders, uncoils, and grinds away into a crack in the hall\u2019s wall.');
    this.save();
    await this.lineNine();
  }
  private async lineNine() {
    const W = this.people.wynn, F = M.SPOTS['lintel9@hall'];
    // he comes out from behind the fallen lintel to the walker
    if (Math.hypot(W.x - this.player.x, W.z - this.player.z) > 3.2) await this.walkTo(W, this.player.x, this.player.z, 3.2, 2.4);
    this.face('wynn');
    await this.say('wynn', 'They wanted line nine. Said it makes you lord of every ring.');
    await this.say('wynn', 'I\u2019m going out the grotto way. Don\u2019t tell Mum I was down here. Or Tamsin. Especially Tamsin.');
    this.cam.talk(null);
    const out = (async () => { await this.walkTo(W, 2, 49, 5.5); await this.walkTo(W, 13, 53.5, 5.5); await this.fadeOut(W, 0.4); })();
    await this.walkTo(this.player, F.x, F.z, 2.6);
    this.player.face(M.CAVE.fallen.x, M.CAVE.fallen.z);
    await sleep(0.3);
    await this.say(null, 'The fallen lintel. Line nine is chiselled off: old marks, smooth with damp. The far end broke away long before.');
    this.give('k_rubbing', 1);
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    await this.say(null, '{name} took a rubbing of what is left, and received the <k>Blank Rubbing</k>!');
    await out;
    this.flags.cut = true; this.flags.wynnSaved = true;
    this.save();
    ui().toast('Saved', true);
  }
  // ---- S09: out of the barrow by either mouth, with line nine's rubbing; Tamsin is waiting there
  private async reportBarrow() {
    const T = this.people.tamsin;
    if (!T || T.hidden || T.zone !== 'over' || Math.hypot(T.x - this.player.x, T.z - this.player.z) > 12) return;
    this.face('tamsin');
    await this.say(null, '{name} showed Tamsin the Blank Rubbing.');
    await this.say('tamsin', 'Blank. Of course it\u2019s blank.');
    await this.say('tamsin', 'Those marks are older than me. Someone cut that line on purpose.');
    await this.say('tamsin', 'Hob\u2019s barn is yours when you\u2019re ready. Ring Log, entry three: barrow seal broken, walker sound. Noted.');
    this.flags.d01done = true;
    ui().toast('Ringbarrow reported', true);
  }

  // ------------------------------------------------------------------ G01 the Threshing Barn (05 §1-§2; 04 S12) ------------------------------------------------------------------
  /** the Ring Steward's foyer boxes (05 §1.1 step 2: at most 3; 16 §6.3: the keeper's type and the gym's two counters) */
  private async stewardIntro() {
    this.face('steward');
    await this.say('steward', 'Welcome to the Threshing Barn. Hob keeps the mark here; the Stampede Yard keeps the way to him.');
    await this.say('steward', 'Three bulls lap the track. Watch for their dust: it runs a second ahead of them. Cross three times to reach the pens. A knock only sends you back.');
    await this.say('steward', 'Hob fights with <k>Normal</k> Pok\u00E9mon. <k>Fighting</k> moves hit them hard, and <k>Ghost</k> Pok\u00E9mon can\u2019t be touched by their Normal moves.');
  }
  private async talkSteward() {
    this.face('steward');
    if (this.badges.includes('g01')) {
      await this.say('steward', 'The Flail Mark suits you. The bulls will keep running for whoever comes next.');
      if (this.count('tm_bodyslam')) await this.say('steward', 'TM08 can be taught from your Bag. It isn\u2019t used up: teach Body Slam to every partner that can learn it.');
      await this.keepersLore();
      return;
    }
    // 05 §8: a weak party at the door gets one box of warning
    const weak = this.party.some((p) => p.hp <= 0 || p.hp < S.maxHp(p) * 0.5);
    if (weak) { await this.say('steward', 'Your party\u2019s worn. The Centre\u2019s two minutes up the lane, and the bulls will wait.'); return; }
    await this.say('steward', 'His bull stares the strength out of a puncher. Swap it out and the stare wears off.');
    if (!this.flags['g01.set']) { await this.say('steward', 'The hard way\u2019s the Loft Run: up the bales, along the beam under the hay hooks. Ring the bell at the far end and Hob lets you pick the ground.'); return; }
    await this.say('steward', 'Watch the dust, then go. The bulls never run faster than you do.');
  }
  /** 05 §1.5's Keeper's Lore: at the gym, the Steward switches a Normal-type party member between its ability and its hidden one
   *  (where the battle's ABILITY_WORKS passes for it), free and as often as asked */
  private async keepersLore() {
    const works = (window as unknown as { ABILITY_WORKS?: (a: string) => boolean }).ABILITY_WORKS;
    const rows = this.party.map((p, k) => ({ p, k, sp: DEX.species[p.species] })).filter(({ sp }) => sp?.types.includes('Normal') && sp.abilities?.H && sp.abilities.H !== sp.abilities['0'] && (!works || works(sp.abilities.H)));
    if (!rows.length) { await this.say('steward', 'Keeper\u2019s Lore is for Normal types. Bring me one and I\u2019ll show it a thing or two.'); return; }
    const label = (r: (typeof rows)[number]) => { const H = r.sp.abilities.H as string, now = r.p.ability, to = now === H ? (r.sp.abilities['0'] as string) : H; return `${S.monName(r.p)}: ${now} \u2192 ${to}`; };
    const k = await ui().ask(this.who('steward'), 'Keeper\u2019s Lore: the Normal type\u2019s old knack. Shall I teach one of yours?', [...rows.map(label), 'Not now'], { cancel: rows.length });
    const r = rows[k]; if (!r) return;
    const H = r.sp.abilities.H as string;
    r.p.ability = r.p.ability === H ? (r.sp.abilities['0'] as string) : H;
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    await this.say(null, `${S.monName(r.p)}\u2019s ability is now <k>${r.p.ability}</k>.`);
    this.save();
  }
  /** a gym trainer (talk-to-start, 05 §1.1): the fight in the practice ring's ground, the walker's layout of the keeper's arena */
  private async talkGymTrainer(t: TrainerDef) {
    this.face(t.who);
    if (this.flags['beat.' + t.id]) { await this.say(t.who, t.lines.after); return; }
    if (!this.alive()) { await this.say(t.who, 'Your partner\u2019s spent. Rest it first. The ring isn\u2019t going anywhere.'); return; }
    await this.trainerBattle(t, barnArena('w'));
  }
  /** S12: Hob at the keeper's gate. The door warden first (05 §1.1 step 6), then the keeper's arena on his own ground (Swept) */
  private async talkKeeper() {
    const H = this.people.hob;
    this.face('hob');
    if (this.badges.includes('g01')) { await this.say('hob', S.KEEPER.lines.after); return; }
    if (!this.flags['beat.g01.head.ewart']) { await this.say('hob', 'Ewart first. Head Hand\u2019s privilege; he\u2019ll tell you so himself.'); return; }
    if (!this.alive()) { await this.say('hob', 'Not with that partner. Rest it. My barn\u2019s been here two hundred years.'); return; }
    if (!this.flags.hobMet) {
      this.flags.hobMet = true;
      H.play('command', true);
      await this.say('hob', 'So. You crossed my yard. Three times, and still on your feet.');
      await this.say('hob', 'On the threshing floor the flail sorts the grain from the chaff. Let\u2019s see which you are.');
    }
    const k = await ui().ask(this.who('hob'), 'Ready for the threshing floor? Three of mine against yours.', ['Ready', 'Not yet'], { cancel: 1 });
    if (k !== 0) { await this.say('hob', 'Sharpen up, then. I\u2019ll be here.'); return; }
    const t = S.KEEPER;
    // 05 K4, §1.1 step 6: with the setting bell rung, the walker picks the ground (`g01.walker`); else it is the keeper's
    let ground: 'k' | 'w' = 'k';
    if (this.flags['g01.set']) {
      const g = await ui().ask(this.who('hob'), 'You rang my bell, so the ground\u2019s yours to pick. My floor swept clean for the bulls, or yours, stacked with bales?', ['Swept: Hob\u2019s ground', 'Stacked: the walker\u2019s ground'], { cancel: 0 });
      ground = g === 1 ? 'w' : 'k'; this.flags['g01.walker'] = ground === 'w';
      await this.say('hob', ground === 'w' ? 'Stacked it is. Eight bales; my bulls will have to go round. Fair\u2019s fair.' : 'Swept, then. Brave. The bulls like room to run.');
    }
    await this.say('hob', t.lines.say);
    this.cam.talk(null);
    const r = await this.fight('trainer', { name: 'Keeper Hob', who: 'hob', team: S.teamOf(t), tier: t.tier, music: MUSIC.boss, trainer: t, arena: barnArena(ground) });
    if (r !== 'win') return;   // a loss blacked out to the Centre (05 §8: the course and the beaten hands stay beaten)
    await this.badgeAward();
  }
  /** 05 §1.5 / §5: the badge, TM08 Body Slam, the Keeper's Lore and the purse (100 x the ace's level); then Hob, and S12's hooks */
  private async badgeAward() {
    const t = S.KEEPER, purse = S.purseOf(t);
    this.flags['beat.' + t.id] = true;
    if (!this.badges.includes('g01')) this.badges.push('g01');
    this.money = Math.min(9999999, this.money + purse);
    this.give('tm_bodyslam', 1);
    this.face('hob');
    this.people.hob.play('sad', true);
    await this.say('hob', t.lines.lose);
    try { AUDIO.gen('statUp', 0.6); } catch { /* no sound */ }
    await ui().award({ badge: 'Flail Mark', keeper: 'Hob Garrow', gym: 'G01 Threshing Barn', type: 'Normal', tm: 'TM08 Body Slam', lore: 'Keeper\u2019s Lore: Normal', purse, count: this.badges.length });
    this.face('hob');
    this.people.hob.play('yes', true);
    await this.say('hob', 'That\u2019s a keeper\u2019s mark\u2026 My grandfather cut that flail. Wear it like you mean it.');
    await this.say('hob', 'And take this. Body Slam: the whole weight behind it, like a sheaf off the cart. Teach it from your Bag.');
    // 04 S10: the Warden dispatch rides in the award that makes the next beat due
    if (this.flags.d01done) await this.say(null, 'A Warden runner\u2019s note is pinned by the gate: <k>KINGPOST BRIDGE OPENS TO A WALKER WITH A KEEPER\u2019S MARK. \u2014 T. ORRELL</k>');
    else await this.say('hob', 'Tamsin\u2019s still waiting on your barrow report. Wardens first, then the bridge.');
    this.save();
    ui().toast('Saved', true);
    // Hob sees the walker out of the side gate
    await ui().fade(1, 0.45);
    this.setZone('over');
    this.arrive('barn@out');
    await sleep(0.2);
    await ui().fade(0, 0.5);
    this.save();
  }
  /** the walker's feet set down on whatever is under them (a door, a warp, a knock) */
  private feet() { const P = this.player; Object.assign(this.air, { y: M.standY(P.x, P.z), vy: 0, on: true, coyote: 0, buf: 0, top: M.standY(P.x, P.z) }); P.yAir = this.air.y; P.y = this.air.y; }
  /** 06 §3.3 at slice size: on the ground the feet follow it (a step up of a tread eases; off an edge more than 0.35 m down they
   *  fall); a hop launches at 7.14 m/s under g 29.75 (apex 0.85 m, 0.48 s), a fall lands on the ground or a raised floor (PLATS) */
  private vertical(dt: number) {
    const A = this.air, P = this.player, G = 29.75;
    A.buf -= dt; A.coyote -= dt;
    const g = M.groundUnder(P.x, P.z, A.y);
    if (A.on) {
      if (g < A.y - 0.35) { A.on = false; A.vy = 0; A.coyote = 0.1; A.top = A.y; }
      else if (g > A.y + 1.2) A.y = g;
      else if (g > A.y) A.y = Math.min(g, A.y + (g - A.y) * Math.min(1, dt * 16) + dt * 1.5);
      else A.y = g;
    }
    if (A.buf > 0 && (A.on || A.coyote > 0) && !this.busy) { A.vy = 7.14; A.on = false; A.buf = 0; A.coyote = 0; A.top = A.y; }
    if (!A.on) {
      A.vy -= G * dt; A.y += A.vy * dt; A.top = Math.max(A.top, A.y);
      const g2 = M.groundUnder(P.x, P.z, A.y);
      if (A.vy <= 0 && A.y <= g2) {
        const drop = A.top - g2;
        A.y = g2; A.vy = 0; A.on = true;
        // a long drop: a thump, and on the Loft Run a fall counted (three earn a hint)
        if (drop > 1.6) {
          try { AUDIO.gen('hit', 0.25); } catch { /* no sound */ }
          if (this.zone === 'gym' && g2 < 0.5 && P.z < M.GYM.loft.z1 + 12 && ++this.loft.falls === 3) ui().toast('Loft Run: cross under a hook just as it swings away from the beam', false);
        }
      }
    }
    P.yAir = A.y;
  }
  /** G01's Loft Run each frame: the two hay hooks swing (05 §2.2: 3.2 s, a 6 m arc, <= 5.9 m/s); one that meets a walker up on the
   *  beam knocks them off it, sideways the way it swings (a fall to the floor, no respawn); the arch names the sprint and the hop */
  private loftTick(dt: number) {
    const L = this.loft, P = this.player, A = this.air, Ly = M.GYM.loft.y;
    L.t += dt;
    const hs = M.hooksAt(L.t);
    hs.forEach((h, k) => this.gym?.hook(k, h.a));
    if (this.busy) return;
    const Ar = M.GYM.run.arch, dA = Math.hypot(P.x - Ar.x, P.z - Ar.z);
    if (dA < 3 && !L.arch && A.y < 0.4) { L.arch = true; ui().toast(INPUT.usingPad ? 'Loft Run \u00B7 hold B to sprint, LB to hop' : 'Loft Run \u00B7 hold Shift to sprint, Space to hop', true); }
    else if (dA > 9) L.arch = false;
    if (A.y < Ly - 0.6 || L.stun > 0) return;
    for (const h of hs) {
      if (Math.abs(P.x - h.x) < 0.8 && Math.abs(P.z - h.z) < 0.78 && Math.abs(A.y + 1.1 - h.y) < 1.3) {
        L.stun = 0.45; this.vel.x *= 0.3; this.vel.z = h.dir * 5.2; A.vy = 2.6; A.on = false; A.top = A.y;
        this.emote(() => P.head(new Vector3()), '!', true);
        try { AUDIO.gen('hit', 0.5); } catch { /* no sound */ }
        break;
      }
    }
  }
  /** the setting bell at the Loft Run's end (05 K4, §1.1 step 5: `g01.set`): Hob will let the walker choose the ground at his gate */
  private async ringBell() {
    const B = M.GYM.run.bell;
    this.player.face(B.x, B.z);
    this.gym?.ring();
    try { AUDIO.gen('statUp', 0.5); } catch { /* no sound */ }
    await sleep(0.5);
    if (this.flags['g01.set']) { await this.say(null, 'The bell swings, and its note rolls round the barn again.'); return; }
    this.flags['g01.set'] = true;
    await this.say(null, 'The setting bell rings out over the threshing floor. Out in the pens, somebody whoops.');
    ui().toast('Walker\u2019s ground earned \u00B7 Stacked', true);
    await this.say(null, 'Hob will let you choose the ground at his gate: his <k>Swept</k> floor, or the walker\u2019s <k>Stacked</k> one, eight bales that stop a bull\u2019s charge.');
    this.save();
  }
  /** where a gym save or a knock puts the walker: the last checkpoint reached */
  private safeSpot() { const c = M.GYM.checkpoints[this.course.cp] ?? M.GYM.checkpoints[0]; return { x: c.x, z: c.z, yaw: c.yaw }; }
  /** which part of the course a point is in: 0 the barn's strip, 1 the practice ring, 2 the side strip, 3 the pens; -1 the barn, or on the track */
  private courseRegion(x: number, z: number) {
    if (z < M.GYM.pad.z0 + 0.2) return -1;
    const n = M.trackNear(x, z);
    if (Math.abs(n.d) < M.GYM.track.hw + 0.6) return -1;
    if (n.d < 0) return z < M.GYM.baleZ ? 1 : 3;
    return z < M.GYM.stripZ ? 0 : 2;
  }
  /** the Stampede Yard each frame: the bulls lap at 4.0 m/s, 10 s apart (05 §2.2), their dust 1.0 s ahead; a walker on the track
   *  within reach of one is knocked (05 §1.2: flinch 0.5 s, fade 0.3 s, back to the last checkpoint, fade in) */
  private courseTick(dt: number) {
    const C = this.course, P = this.player, V = 4.0;
    C.t += dt;
    let hit: Mon | null = null;
    this.bulls.forEach((b, k) => {
      const s = C.t * V - k * 10 * V, t = M.trackAngleAt(s), p = M.trackAt(t);
      const dx = -M.GYM.track.a * Math.sin(t), dz = M.GYM.track.b * Math.cos(t);
      b.at(p.x, p.z, Math.atan2(dx, dz)); b.speed = V; b.hidden = false; b.zone = 'gym';
      this.gym?.dust(k, p.x, p.z, Math.atan2(dx, dz), 1);
      if (!this.busy && Math.hypot(P.x - p.x, P.z - p.z) < 1.75) hit = b;
    });
    const r = this.courseRegion(P.x, P.z);
    if (r >= 0) C.cp = r;
    if (hit && !this.busy && Math.abs(M.trackNear(P.x, P.z).d) < M.GYM.track.hw + 0.7) void this.run(() => this.knock(hit!));
  }
  private async knock(b: Mon) {
    const C = this.course, seg = C.cp, P = this.player;
    try { AUDIO.gen('hit', 0.6); AUDIO.cry('tauros', 0.35); } catch { /* no sound */ }
    b.roar();
    // the flinch: thrown a step clear of the bull's path
    const ax = P.x - b.x, az = P.z - b.z, l = Math.hypot(ax, az) || 1;
    this.emote(() => P.head(new Vector3()), '!', true);
    for (let i = 0; i < 18; i++) { const p = M.moveWalker({ x: P.x, z: P.z }, (ax / l) * 0.12, (az / l) * 0.12, 0.42); P.x = p.x; P.z = p.z; P.speed = 0; await sleep(1 / 60); }
    await sleep(0.2);
    await ui().fade(1, 0.3);
    const c = this.safeSpot();
    P.at(c.x, c.z, c.yaw); this.vel.x = this.vel.z = 0; this.feet();
    this.follower.warp(c.x - Math.sin(c.yaw) * 1.8, c.z - Math.cos(c.yaw) * 1.8, 'gym');
    this.cam.behind(c.yaw); this.cam.jump();
    this.tickActors(0);
    await sleep(0.1);
    await ui().fade(0, 0.3);
    C.knocks[seg] = (C.knocks[seg] ?? 0) + 1;
    const n = C.knocks[seg];
    // 05 §1.2's hints: after 5 knocks the Steward names the timing; after 15, a hand across (no penalty, the same badge)
    if (n >= 5 && C.hinted[seg] < 1) { C.hinted[seg] = 1; await this.say('steward', 'From the barn door: wait for a bull\u2019s dust to pass you, then go. The next is ten seconds behind it.'); }
    // (Not yet: asked again after five more)
    if (n >= 15 && (n - 15) % 5 === 0 && seg < 3) {
      const k = await ui().ask(this.who('steward'), 'Want a hand across?', ['Yes', 'Not yet'], { cancel: 1 });
      if (k === 0) {
        await ui().fade(1, 0.3);
        C.cp = seg + 1; const d = this.safeSpot();
        P.at(d.x, d.z, d.yaw); this.feet(); this.follower.warp(d.x - Math.sin(d.yaw) * 1.8, d.z - Math.cos(d.yaw) * 1.8, 'gym'); this.cam.behind(d.yaw); this.cam.jump();
        this.flags['g01.assist'] = ((this.flags['g01.assist'] as number) | 0) | (1 << seg);
        await sleep(0.1); await ui().fade(0, 0.3);
      }
    }
  }
  /** the gym's talkables: its people, the side door out, the keeper's gate */
  private gymTalkables(out: Talkable[]) {
    const P = this.people, person = (id: string, run: () => Promise<void>, verb = 'Talk', r = 3.2) => { const p = P[id]; if (p && !p.hidden && p.zone === 'gym') out.push({ id, x: p.x, z: p.z, r, verb, label: S.CAST[id].name, run }); };
    person('steward', () => this.talkSteward());
    for (const t of S.GYM_TRAINERS) person(t.who, () => this.talkGymTrainer(t), this.flags['beat.' + t.id] ? 'Talk' : 'Battle');
    person('hob', () => this.talkKeeper(), this.badges.includes('g01') ? 'Talk' : 'Battle');
    const D = M.GYM.door;
    out.push({ id: 'gym-door', x: D.x - 1.2, z: D.z, r: 2.6, verb: 'Leave', label: 'Brambleford', run: () => this.exitGym() });
    const R0 = M.GYM.ring;
    out.push({ id: 'gym-ring', x: R0.x, z: R0.z, r: 2.4, verb: 'Look', label: 'Practice ring', run: () => this.say(null, 'A ring chalked on the turf, scuffed where the farmhands practise. Two walk in, and the ring keeps both.') });
    // the Loft Run: its arch, and the setting bell on the east landing (reached from up there only)
    const Ar = M.GYM.run.arch, Bl = M.GYM.run.bell;
    out.push({ id: 'loft-arch', x: Ar.x, z: Ar.z + 0.6, r: 2.2, verb: 'Read', label: 'Loft Run', run: () => this.say(null, `LOFT RUN. Up the bales, along the beam, ring the bell. Mind the hooks. <k>${INPUT.usingPad ? 'Hold B to sprint, LB to hop' : 'Hold Shift to sprint, Space to hop'}.</k> \u2014 H. Garrow`) });
    out.push({ id: 'bell', x: Bl.x, z: Bl.z + 0.35, r: 2.4, y: M.GYM.loft.y, verb: 'Ring', label: 'Setting bell', run: () => this.ringBell() });
    return out;
  }

  // ------------------------------------------------------------------ S13 Kingpost opens, S14 the slice's end (04 §4.2) ------------------------------------------------------------------
  private async kingpostOpens() {
    const T = this.people.tamsin, Rn = this.people.runner, P = this.player;
    this.flags.gate1 = true;   // set first: a script that fails half-way never plays twice
    ui().banner('Kingpost Bridge', 'No ring, no road');
    const tp = M.SPOTS['tamsin@bar'], pp = M.SPOTS['player@bar'], rp = M.SPOTS.runner;
    // Tamsin goes to the bar; the walker comes up; the runner waits by the gatehouse
    Rn.at(rp.x, rp.z, rp.yaw); Rn.zone = 'over'; Rn.hidden = false; Rn.fadeK = 1;
    const a = this.walkTo(T, tp.x, tp.z, 3.4), b = this.walkTo(P, pp.x, pp.z, 3.2);
    await Promise.all([a, b]);
    T.face(M.BRIDGE.x0, M.BRIDGE.z); P.face(M.BRIDGE.x0 + 2, M.BRIDGE.z);
    this.cam.frame(new Vector3(P.x - 5.5, 3.4, P.z + 4.2), new Vector3(M.BRIDGE.x0 + 1, 1.2, M.BRIDGE.z));
    await sleep(0.8);
    // the horn (20 §4: 110 / 165 / 220 Hz under 900 Hz, 2.2 s): the game's own low cry stands in
    try { AUDIO.cry('tauros', 0.5); AUDIO.gen('statUp', 0.5); } catch { /* no sound */ }
    T.play('throw', true);
    await sleep(0.7);
    this.world?.gateOpen(true); M.GATE.g1 = true;
    try { AUDIO.gen('hit', 0.45); } catch { /* no sound */ }
    await sleep(1.0);
    this.face('tamsin');
    await this.say('tamsin', 'No ring, no road. You\u2019ve rung. Ring Log, entry four: Kingpost Bridge open to the Pell walker. Noted.');
    await this.say('tamsin', 'Runner! The Gullcliff rockfall. Tell them the first mark\u2019s been won and the road\u2019s to be cleared.');
    this.cam.talk(null);
    this.emote(() => Rn.head(new Vector3()), '!', false);
    await this.walkTo(Rn, M.BRIDGE.x0 + 1, M.BRIDGE.z + 0.6, 6.2);
    await this.walkTo(Rn, M.BRIDGE.x1 - 2, M.BRIDGE.z + 0.4, 6.5);
    await this.fadeOut(Rn, 0.4);
    this.face('tamsin');
    await this.say('tamsin', 'And somebody left you a note on the post. Kettering hand, unless I\u2019m much mistaken.');
    await this.readNote();
    this.flags.act = 2;
    this.save();
    ui().toast('Saved', true);
  }
  private readNote() { return this.say(null, 'A note pinned to the bar\u2019s post: <k>\u201CGone ahead to Lanternfair. Don\u2019t keep me waiting. J.K.\u201D</k>'); }
  private async talkAshby() {
    this.face('ashby');
    await this.say('ashby', 'Wynn took the cliff path last night. Said he\u2019d a debt to pay at the Stakehold, and he\u2019d be back by the harvest.');
    await this.say('ashby', 'If you\u2019re going that way, walker\u2026 tell him his mother said to eat something.');
  }

  /** run a script with the walker held; one at a time */
  private async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true; this.vel.x = this.vel.z = 0; this.player.speed = 0;
    try { await fn(); } catch (e) { console.error('[adventure] script', e); }
    finally { this.busy = false; this.cam.talk(null); for (const p of Object.values(this.people)) { p.wantYaw = null; p.talk(false); } this.restFacing(); }
  }
  private restFacing() {
    for (const [id, p] of Object.entries(this.people)) { const k = this.spotOf(id), s = k ? M.SPOTS[k] : null; if (s && Math.hypot(p.x - s.x, p.z - s.z) < 0.3) p.wantYaw = s.yaw; }
  }
  private who(id: string): Who { const c = S.CAST[id]; return c ? { name: c.name, short: c.short, plate: c.plate ?? 'chip' } : null; }
  /** turn the two to each other and frame them */
  private face(id: string) {
    const p = this.people[id]; if (!p) return;
    p.face(this.player.x, this.player.z); this.player.face(p.x, p.z);
    for (const q of Object.values(this.people)) if (q !== p) q.talk(false);
    p.talk(true);
    this.cam.talk(this.tmpV.set(this.player.x, this.player.y, this.player.z), new Vector3(p.x, p.y, p.z));
  }
  private say = (id: string | null, t: string) => ui().say(id ? this.who(id) : null, t.replace(/\{name\}/g, this.name).replace(/\{partner\}/g, this.party[0] ? S.monName(this.party[0]) : 'your partner'));
  private emote(at: () => Vector3, glyph: string, foe = false) { this.emotes.push({ at, glyph, t0: performance.now(), foe, life: 1.3 }); }
  /** walk someone to (x, z) at `speed` m/s, frame by frame, facing the way; stops `stop` m short */
  private async walkTo(p: Person, x: number, z: number, speed = 4.5, stop = 0) {
    for (let i = 0; i < 900; i++) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d <= stop + 0.05) break;
      const step = Math.min(d - stop, speed / 60);
      p.x += (dx / d) * step; p.z += (dz / d) * step; p.speed = speed; p.wantYaw = Math.atan2(dx, dz);
      await sleep(1 / 60);
    }
    p.speed = 0;
  }
  /** a Pokemon walked or run to (x, z) by a script */
  private async walkMon(m: Mon, x: number, z: number, speed = 4.5) {
    for (let i = 0; i < 600; i++) {
      const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz);
      if (d <= 0.05) break;
      const step = Math.min(d, speed / 60);
      m.x += (dx / d) * step; m.z += (dz / d) * step; m.speed = speed; m.yaw = Math.atan2(dx, dz);
      await sleep(1 / 60);
    }
    m.speed = 0;
  }
  private async fadeOut(p: Person, secs = 0.5) { for (let t = 0; t < secs; t += 1 / 60) { p.fadeK = 1 - t / secs; await sleep(1 / 60); } p.fadeK = 0; p.hidden = true; }
  private hurt() { return this.party.some((p) => p.hp < S.maxHp(p)); }
  private alive() { return this.party.some((p) => p.hp > 0); }

  // ---- S01: Edda at the mill
  private async intro() {
    await ui().fade(0, 0.8);
    ui().banner('Brambleford', 'Ringing Day'); this.place = 'Brambleford';
    await sleep(0.4);
    this.face('edda');
    this.people.edda.play('yes', true);
    await this.say('edda', 'Kettle\u2019s on, bread\u2019s out, and you\u2019re late for your own Ringing Day. Up.');
    await this.say('edda', 'Your mother rang at that stone, and her mother before. Go to <k>Kingpost</k> and ask Warden Orrell for a partner.');
    await this.say(null, '{name} received the <k>Walker\u2019s Ring</k>!');
    await this.say('edda', 'Two walk in, and the ring keeps both. No blow beyond the stones.');
    await this.say('edda', 'The partner fights; the walker answers for it. Say them at the stone, like your mother did.');
    await this.say('edda', 'Kingpost Bridge is north, up <k>Wend Meadows</k>. Follow the river.');
    this.flags.intro = true;
    this.save();
    ui().toast('Saved');
  }
  private async talkEdda() {
    this.face('edda');
    if (!this.flags.partner) { await this.say('edda', 'Kingpost\u2019s up the meadows, past the weir. Go on, the Warden won\u2019t wait all day.'); return; }
    await this.say('edda', this.flags.ring ? 'Rung at the Old Ring, have you? Then the ring keeps you both. Mind it does.' : 'So that\u2019s your partner. Bring {partner} home for supper now and then.');
    if (this.hurt()) { await this.say('edda', 'Sit a minute. Kettle\u2019s on.'); await this.heal('centre'); }
  }
  private async talkWynn() {
    this.face('wynn');
    if (this.spotOf('wynn') === 'wynn@ring') {
      await this.say('wynn', 'Your First Ring! I came up to watch. Not that I\u2019m nervous for you. Much.');
      await this.say('wynn', 'Mine was here last year. Doduo took one look at the stones and ran for the sea.');
      return;
    }
    if (!this.flags.wynn) {
      await this.say('wynn', 'Ringing Day again. Last year mine ended with my Doduo halfway to the sea.');
      await this.say('wynn', 'There\u2019s people paying coin for ring-folk who don\u2019t need a road. <k>Stakehold</k>, they call it.');
      await this.say('wynn', 'Don\u2019t look at me like that. I\u2019m only saying.');
      this.flags.wynn = true;
    } else await this.say('wynn', this.flags.partner ? 'A partner, then. Good for you. Really.' : 'Go on, then. Kingpost\u2019s that way, up the river.');
  }
  private async talkHob() {
    this.face('hob');
    // S12's hooks after the badge: the mark, and the barrow report if it is still owed
    if (this.badges.includes('g01')) {
      await this.say('hob', S.KEEPER.lines.after);
      if (this.flags.d01open && !this.flags.d01done) await this.say('hob', 'Tamsin\u2019s still waiting on your barrow report.');
      else if (!this.flags.gate1) await this.say('hob', 'Kingpost\u2019s yours now, if Tamsin\u2019s had her report. Go and show her.');
      return;
    }
    this.people.hob.play('command', true);
    await this.say('hob', 'Ring first, then my barn. Chaff before grain, walker.');
    await this.say('hob', this.flags.ring ? 'Rung at the Old Ring, eh? Good. The <k>Threshing Barn</k> opens when the barn\u2019s swept. Not today.' : 'The <k>Threshing Barn</k> opens to walkers who\u2019ve rung at the Old Ring. That\u2019s not today.');
    // S12's hook: the barrow report first
    if (this.flags.d01open && !this.flags.d01done) await this.say('hob', 'And Tamsin\u2019s still waiting on your barrow report. Wardens first, barns after.');
  }
  private async talkNurse() {
    this.face('nurse');
    if (!this.party.length) { await this.say('nurse', 'Welcome to the Brambleford Centre. Come back once you\u2019ve a partner to look after.'); return; }
    const k = await ui().ask(this.who('nurse'), 'Welcome to the Brambleford Centre. Shall I look after your Pok\u00E9mon?', ['Yes, please', 'No, thanks'], { cancel: 1 });
    if (k !== 0) { await this.say('nurse', 'Mind how you go.'); return; }
    await this.heal('centre');
    this.people.nurse.play('yes', true);
    await this.say('nurse', 'Your Pok\u00E9mon are fighting fit. Come back any time.');
  }
  private async heal(at: 'centre' | 'bothy' | 't02') {
    await ui().fade(1, 0.35);
    for (const p of this.party) p.hp = S.maxHp(p);
    this.lastHeal = at;
    try { AUDIO.gen('heal', 0.6); } catch { /* no sound */ }
    await sleep(0.5);
    await ui().fade(0, 0.35);
    this.save();
    ui().toast('Party healed \u00B7 Saved', true);
  }
  // ---- Moray at his bothy (04 S05): the Spur's heal point
  private async talkMoray() {
    this.face('moray');
    if (!this.flags.moray) {
      await this.say('moray', 'Mind the dog. He herds anything slower than him, which is everything.');
      await this.say('moray', 'Moray Dunlin. I keep the Old Ring, mornings. Champion? Only in summer. In spring I\u2019m mostly lambing.');
      this.flags.moray = true;
    }
    if (this.party.length && this.hurt()) {
      const k = await ui().ask(this.who('moray'), 'Your partner\u2019s had a morning of it. Sit by the stove a minute?', ['Yes, please', 'No, thanks'], { cancel: 1 });
      if (k === 0) { await this.heal('bothy'); await this.say('moray', 'There. The flock won\u2019t mind the company.'); return; }
    }
    await this.say('moray', this.flags.ring ? 'Stakes at my ring. Hm. The dog didn\u2019t like them either.' : 'The Old Ring\u2019s over the rise. Walk in when you\u2019re ready; the stones aren\u2019t going anywhere.');
  }
  // ---- S04: Kingpost and the Partner Pen
  private async talkTamsin() {
    this.face('tamsin');
    const at = this.spotOf('tamsin');
    if (at === 'tamsin@ring') {
      if (!this.alive()) { await this.say('tamsin', 'Your partner\u2019s in no state to ring. The Centre, or Moray\u2019s stove. Then come back.'); return; }
      await this.say('tamsin', 'Step between the stones when you\u2019re ready. I\u2019ll log it.');
      return;
    }
    // S04, picked up again: the tutorial was left unfinished
    if (this.flags.partner && this.flags.tut === 'pending') { await this.say('tamsin', 'That Meowth\u2019s back at my satchel. Walker? Lesson one.'); await this.lunchThief(); await this.tamsinGift(); return; }
    // S09: waiting outside the barrow's mouths
    if (at === 'tamsin@barrow' || at === 'tamsin@grotto') {
      if (this.flags.cut) { await this.reportBarrow(); this.save(); return; }
      await this.say('tamsin', this.flags.d01in ? 'The seal\u2019s broken. Find out who did it. And find Wynn while you\u2019re at it.' : 'The seal\u2019s broken. Find out who did it.');
      if (this.hurt()) { await this.say('tamsin', 'Hold still. Warden\u2019s kit.'); await this.heal(this.lastHeal); }
      return;
    }
    if (!this.flags.partner) {
      if (!this.flags.tamsin) {
        await this.say('tamsin', 'Ring Log, entry one: new walker, no partner yet, no sense of direction either. Noted.');
        await this.say('tamsin', 'The Wardens lend partners to walkers on their Ringing Day. The pen\u2019s just there.');
        this.flags.tamsin = true;
      }
      await this.say('tamsin', 'Walk up to one and say hello. Take your time. They\u2019re choosing you too.');
      return;
    }
    if (this.hurt()) {
      await this.say('tamsin', 'Hold still. Warden\u2019s kit.');
      await this.heal('centre');
    }
    if (this.flags.d01done) { await this.say('tamsin', 'Hob\u2019s barn is yours when you\u2019re ready. Kingpost stays barred till you\u2019ve earned a keeper\u2019s mark.'); return; }
    if (this.flags.ring) { await this.say('tamsin', 'Kingpost stays barred till you\u2019ve earned a keeper\u2019s mark. No ring, no road.'); return; }
    if (this.flags['beat.r01.green.ivy']) { await this.say('tamsin', 'The Old Ring\u2019s up Shepherd\u2019s Spur, west of the yard. I\u2019ll be there.'); return; }
    await this.say('tamsin', 'Greenwalker Ivy\u2019s on the lane south of here, spoiling for a battle. Noted.');
    // a type hint where the partner is badly matched (tools/adv-balance.mjs: a lone Machop wins 13 % against her poison pair)
    const lead = this.party[0], types: string[] = lead ? DEX.species[lead.species]?.types ?? [] : [];
    if (types.includes('Fighting')) await this.say('tamsin', 'She raises Poison types. Fists don\u2019t sting them much. Catch a friend for {partner} first, or come back a few levels stronger.');
  }
  private async pickPartner(i: number) {
    const m = this.pen[i]; if (!m) return;
    const set = S.setFor(m.id, 5, i), sp = DEX.species[m.id];
    this.player.face(m.x, m.z);
    {
      // the partner framed from beside the walker, low, so the walker's back doesn't hide it
      // (the look point sits left of the partner and under it, so it stands right of centre, clear of the card and over the choices)
      const dx = this.player.x - m.x, dz = this.player.z - m.z, l = Math.hypot(dx, dz) || 1, a = Math.atan2(dx / l, dz / l) + 0.75;
      const cx = m.x + Math.sin(a) * 3.6, cz = m.z + Math.cos(a) * 3.6, fx = (m.x - cx) / 3.6, fz = (m.z - cz) / 3.6;
      this.cam.frame(new Vector3(cx, m.y + 1.3 + m.height * 0.4, cz), new Vector3(m.x + fz * 1.4, m.y + m.height * 0.25 - 0.35, m.z - fx * 1.4));
    }
    m.roar();
    try { AUDIO.cry(m.id, 0.7); } catch { /* no sound */ }
    const card = { species: m.id, level: 5, types: sp.types, moves: set.moves, evolves: S.EVOLVES[m.id] ?? '', hp: set.hp };
    const k = await ui().ask(null, `Walk your First Ring with <k>${sp.name}</k>?`, ['Yes', 'Not yet'], { card, cancel: 1 });
    if (k !== 0) return;
    let nick = '';
    const kn = await ui().ask(null, `Give ${sp.name} a nickname?`, ['Yes', 'No'], { cancel: 1 });
    if (kn === 0) nick = ((await ui().name('Nickname', sp.name)) ?? '').replace(/[^\p{L}\p{N} .'!?-]/gu, '').trim().slice(0, 12);
    if (nick && nick !== sp.name) set.nick = nick;
    set.ball = 'pokeball';
    this.party = [set];
    this.pen[i] = null;
    this.follower.adopt(m);
    this.flags.partner = true;
    m.roar();
    await this.say(null, `${S.monName(set)} joined {name}!`);
    this.face('tamsin');
    await this.say('tamsin', 'A fine pair. Noted.');
    await this.junoArrives();
    this.face('tamsin');
    await this.say('tamsin', 'Kettering. Always early. Always in a hurry.');
    await this.lunchThief();
    await this.tamsinGift();
  }
  /** S04 step 4, the tutorial: Tamsin's lunch thief, a Meowth Lv 3 with Scratch only, run by adventure.js's side script (it holds
   *  7 m, strafes, closes in to scratch every 3.2 s, never while the partner is under 30 %, and bolts at 35 %: always a win) */
  private async lunchThief() {
    this.flags.tut = 'pending';
    const T = this.people.tamsin, m = this.meowth!, s = M.SPOTS['meowth@yard'], P = this.player;
    // over to Tamsin first: out of the pen by its open east side, to a few metres off her satchel
    this.cam.talk(null);
    if (Math.abs(P.x - M.PEN.x) < M.PEN.hx && Math.abs(P.z - M.PEN.z) < M.PEN.hz) await this.walkTo(P, M.PEN.x + M.PEN.hx + 1.6, M.PEN.z, 3.4);
    await this.walkTo(P, s.x - 3.2, s.z + 0.4, 3.4);
    m.at(s.x, s.z, s.yaw); m.zone = 'over'; m.hidden = false; m.y = M.standY(s.x, s.z);
    try { AUDIO.cry('meowth', 0.7); } catch { /* no sound */ }
    m.roar();
    this.emote(() => T.head(new Vector3()), '!', false);
    await sleep(0.6);
    this.face('tamsin');
    await this.say('tamsin', 'Oi! That\u2019s my lunch! Right, walker. Lesson one: get it back.');
    this.cam.talk(null);
    this.player.face(m.x, m.z);
    await this.fight('tutorial', { name: 'Wild Meowth', team: [S.tutMeowth()], tier: 'easy', music: MUSIC.wild, mayLose: true });
    // it bolts, empty-pawed, out of the yard
    m.roar();
    await this.walkMon(m, m.x - 4, m.z + 12, 6.5);
    m.hidden = true;
    this.flags.tut = true;
  }
  /** S04 step 5: Tamsin's gift and the way on */
  private async tamsinGift() {
    this.face('tamsin');
    await this.say('tamsin', 'And it\u2019s dropped my lunch. That\u2019s lesson one: your partner fights, you think. You\u2019ll do.');
    this.give('pokeball', 5); this.give('potion', 3);
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    await this.say(null, '{name} received <k>5 Pok\u00E9 Balls</k> and <k>3 Potions</k>!');
    await this.say('tamsin', 'Warden issue. Weaken a wild one, then throw. Potions for when it bites back.');
    await this.say('tamsin', 'Walk your First Ring at the <k>Old Ring</k>, up Shepherd\u2019s Spur. The lane starts at this yard\u2019s west end. I\u2019ll witness you there.');
    await this.say('tamsin', 'If {partner} gets hurt, the Centre in Brambleford will patch you both up. So will Moray, at his bothy on the Spur.');
    this.grace = S.ENCOUNTER.grace;
    this.save();
    ui().toast('Saved', true);
  }
  /** S04 step 3: Juno comes up the yard from the Spur's end with Ponyta, says her piece and heads back up */
  private async junoArrives() {
    const j = this.people.juno, s = M.SPOTS['juno@yard'];
    if (!j) return;
    j.at(s.x, s.z, s.yaw); j.hidden = false; j.fadeK = 1; this.placePonyta();
    // up the yard and in through the pen's open east side (nobody walks through its fence)
    const inPen = Math.abs(this.player.x - M.PEN.x) < M.PEN.hx && Math.abs(this.player.z - M.PEN.z) < M.PEN.hz;
    // (in through the middle of the gap, well clear of the fence's ends)
    if (inPen) { await this.walkTo(j, M.PEN.x + M.PEN.hx + 3.5, M.PEN.z, 4.5); await this.walkTo(j, M.PEN.x + M.PEN.hx - 1.5, M.PEN.z, 4.5); }
    await this.walkTo(j, this.player.x, this.player.z, 4.5, 2.6);
    this.face('juno');
    try { AUDIO.cry('ponyta', 0.5); } catch { /* no sound */ }
    await this.say('juno', 'So you\u2019re the Pell walker. Juno Kettering. I ring at the Old Ring today too.');
    await this.say('juno', 'Ketterings have rung at that stone for five generations. Father\u2019s waiting up the Spur. Don\u2019t keep the stones waiting.');
    this.cam.talk(null);
    // back out, round the pen's north side, toward the Spur's lane at the yard's west end
    if (inPen) { await this.walkTo(j, M.PEN.x + M.PEN.hx - 1.5, M.PEN.z, 5); await this.walkTo(j, M.PEN.x + M.PEN.hx + 3.5, M.PEN.z, 5); }
    await this.walkTo(j, M.PEN.x + M.PEN.hx + 3.5, M.PEN.z - M.PEN.hz - 4, 5);
    await this.walkTo(j, M.YARD.x0 + 3, M.PEN.z - M.PEN.hz - 4, 5);
    await this.fadeOut(j, 0.5);
    if (this.ponyta) this.ponyta.hidden = true;
  }

  // ---- fights
  private arena(name: string) {
    // the meadows and the Spur fight on the Grove; the Ringbarrow on Victory Road's torch-lit chamber, the nearest cave there is
    const a = ARENAS.find((x) => x.id === (this.zone === 'cave' ? 'victory' : 'grove')) ?? ARENAS[0];
    return { ...a, name };
  }
  /** a fight in the real-time battle: the party in order, healthy members first; HP and fainting carried in and out */
  private async fight(kind: 'wild' | 'trainer' | 'tutorial', foe: { name: string; who?: string; team: PartyMon[]; tier: string; music: string; mayLose?: boolean; trainer?: TrainerDef; boss?: boolean; arena?: unknown }) {
    const idx = this.party.map((_, i) => i), order = [...idx.filter((i) => this.party[i].hp > 0), ...idx.filter((i) => this.party[i].hp <= 0)];
    if (!this.alive()) return 'lose' as const;
    const team = order.map((i) => S.simSet(this.party[i]));
    const cfg = {
      arena: foe.arena ?? this.arena(M.placeAt(this.player.x, this.player.z).name), weather: '',
      player: { name: this.name, avatar: safe(() => profileAvatar(), ''), sprite: safe(() => avatarSprite(profileAvatar()), ''), team },
      // a cast member's bust (their look, baked in bake.html?looks) for the HUD and Loading; a wild Pokemon has none
      cpu: { name: foe.name, cpu: true, tier: foe.tier, team: foe.team.map(S.simSet), sprite: foe.who && S.CAST[foe.who] ? `assets/hd/trainer/adv/${foe.who}.webp` : undefined },
      music: foe.music,
    };
    const look = foe.who ? this.looks[foe.who] : null, fc = foe.who ? S.CAST[foe.who] : null;
    window.ADV_TRAINERS = { you: 'custom', foe: look ? peerTrainer(CUSTOM, look) : fc ? 'lgpe:' + fc.preset : '' };
    // the battle's arena takes the light rig back for its warm-up; this scene isn't drawn until the fight is over
    this.battle.arena?.show(this.battle.scene);
    this.away = true;
    let res = 'lose' as FightResult;
    try {
      res = await ui().fight(cfg, {
        kind: kind === 'trainer' ? 'trainer' : 'wild', foe: foe.name, canCatch: kind === 'wild' && this.party.length < 6, foeTeam: foe.team.length,
        // S04's tutorial runs the foe on a side script (adventure.js SIDE_SCRIPTS.meowth); it and S08's boss can't be run from
        tut: kind === 'tutorial' ? 'meowth' : '', noFlee: kind === 'tutorial' || !!foe.boss,
        catchChance: () => { const m = B?.sides[1]?.team[0]; return m ? S.catchChance(m.sp.id, m.hp, m.maxHp, m.status) : 0; },
        onStart: (b: Battle) => {
          // HP carried in: the sim made each mon at full health; it starts the fight with what it had, and a fainted one stays down
          b.sides[0].team.forEach((m, k) => {
            const p = this.party[order[k]]; if (!p) return;
            if (p.hp <= 0) { m.hp = 0; m.fainted = true; } else m.hp = Math.max(1, Math.min(m.maxHp, p.hp));
          });
        },
      });
      const b = B;
      if (b) b.sides[0].team.forEach((m, k) => { const p = this.party[order[k]]; if (p) p.hp = m.fainted ? 0 : Math.max(0, Math.round(m.hp)); });
      // a win (or a catch: 10 C11, KO EXP) pays EXP to every member still standing
      if ((res === 'win' || res === 'caught') && b) {
        for (const p of this.party) {
          if (p.hp <= 0) continue;
          const n = foe.team.reduce((s, f) => s + S.expFor(f, p.level, kind === 'trainer'), 0), up = S.gainExp(p, n);
          if (up) this.levelUps.push(`${S.monName(p)} grew to Lv ${p.level}!`, ...S.learnUp(p, p.level - up));
        }
      }
      // a catch: the wild one joins with the HP it had left, in the ball that caught it
      if (res === 'caught' && b && foe.team[0]) {
        const w = b.sides[1].team[0], p = { ...foe.team[0], hp: Math.max(1, Math.round(w.hp)), ball: this.throwRig?.lastKind ?? 'pokeball' };
        this.party.push(p);
        this.caught = p;
      }
    } finally {
      window.ADV_TRAINERS = null;
      this.away = false;
      this.here?.view.show(this.scene);
      this.grace = S.ENCOUNTER.grace;
      this.sightOff = 2;
    }
    if ((res === 'lose' || !this.alive()) && !foe.mayLose) { this.levelUps = []; await this.blackout(); return 'lose' as const; }
    for (const s of this.levelUps.splice(0)) await this.say(null, s);
    this.save();
    return res;
  }
  private async wild(zone: WildZone, pick?: { species: string; level: number }) {
    const w = pick ?? S.rollWild(zone), sp = DEX.species[w.species];
    try { AUDIO.cry(w.species, 0.6); } catch { /* no sound */ }
    const r = await this.fight('wild', { name: `Wild ${sp.name}`, team: [S.setFor(w.species, w.level, (Math.random() * 5) | 0)], tier: 'easy', music: MUSIC.wild });
    if (r === 'win') ui().toast(`The wild ${sp.name} was defeated`, true);
    else if (r === 'run') ui().toast('Got away safely');
    else if (r === 'caught' && this.caught) {
      const p = this.caught; this.caught = null;
      await this.say(null, `Gotcha! ${sp.name} was caught! It joins {name}\u2019s party with ${p.hp} HP.`);
      this.save();
      ui().toast('Saved', true);
    }
    return r;
  }

  // ---- D01's wild Pokemon, seen walking (08 W1 at slice size: every wild one is an actor, placed out of view; the dark's step roll is
  // dropped). A body per species of the two floors' lists, loaded with the cave; at most four out at once, each spawned 16-45 m from
  // the walker where the lens isn't looking, wandering round its spot. Close in and its temperament answers: the bold charge (never
  // faster than the walker's sprint, 08 W4), the shy bolt, the rest watch. Touch one and the fight is with that one.
  private wildPool = new Map<string, Mon>();
  private wilds: { m: Mon; sp: string; lv: number; zone: WildZone; home: M.XZ; tx: number; tz: number; st: 'idle' | 'walk' | 'charge' | 'flee' | 'watch'; t: number; seen: boolean }[] = [];
  /** where wild ones may appear, per zone, with the table each point rolls (08 W6: baked once) */
  private wildSpots: Partial<Record<M.Zone, (M.XZ & { f: WildZone })[]>> = {};
  private wildT = 0;
  private async initCaveWild() {
    const ids = [...new Set([...S.TABLES.D01A.rows, ...S.TABLES.D01B.rows].map(([id]) => id))].filter((id) => DEX.species[id] && speciesById(id));
    for (const id of ids) if (!this.wildPool.has(id)) { const m = new Mon(id, this.root); m.zone = 'cave'; m.hidden = true; this.wildPool.set(id, m); this.extras.push(m); }
    await Promise.all([...this.wildPool.values()].map((m) => m.load().catch(() => null)));
    for (const m of this.wildPool.values()) m.prepFade();
    const spots: (M.XZ & { f: WildZone })[] = [];
    for (let x = -40; x <= 70; x += 2.5) for (let z = -30; z <= 72; z += 2.5) { const f = M.caveWild(x, z); if (f && M.sdCave(x, z) < -1.6) spots.push({ x, z, f }); }
    this.wildSpots.cave = spots;
  }
  /** R01's and R02's open ground (08 W1): off the lanes, out of the town, the bridge yard and the tall grass (the lurkers' own), clear
   *  of the Old Ring, the bothy, the two mouths and every trainer's spot; each point rolls its route's list */
  private initRouteWild() {
    const was = M.ZONE.cur; M.ZONE.cur = 'over';
    const spots: (M.XZ & { f: WildZone })[] = [], keep = ['cass', 'tam', 'ivy', 'ellis', 'pip', 'bryony', 'moray', 'tamsin@grotto', 'tamsin@barrow'].map((k) => M.SPOTS[k]).filter(Boolean);
    for (let x = -112; x <= 30; x += 3) for (let z = -122; z <= 46; z += 3) {
      if (z > M.TOWN.z0 - 8 || (z < M.YARD.z1 + 4 && x > M.YARD.x0 - 2) || M.sdWalkOver(x, z) > -2.5 || M.sdPath(x, z) < 1.4 || M.sdWater(x, z) < 3) continue;
      if (Math.hypot(x - M.RING.x, z - M.RING.z) < M.RING.r + 7 || Math.hypot(x - M.BOTHY.x, z - M.BOTHY.z) < 12 || Math.hypot(x - M.BARROW.x, z - M.BARROW.z) < M.BARROW.r + 5) continue;
      if (Math.hypot(x - M.GROTTO.x, z - M.GROTTO.z) < 8 || M.GRASS.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 1.5) || keep.some((s) => Math.hypot(x - s.x, z - s.z) < 8)) continue;
      const id = M.placeAt(x, z).id;
      if (id === 'R01' || id === 'R02') spots.push({ x, z, f: id });
    }
    this.wildSpots.over = spots;
    M.ZONE.cur = was;
    this.lurkersBy.over = M.GRASS.map((g) => ({ g, t: 4 + Math.random() * 6, sp: '', lv: 0, x: g.x, z: g.z, rust: -1 }));
  }
  /** 08 W1's one hidden kind: a lurker in each tall-grass patch. Armed, it sits at a point in the patch; a walker within 4 m makes the
   *  grass rustle for 0.7 s (08 §7.3), then it steps out: a shy one bolts, any other starts the fight (09's ambush). 45 s to re-arm */
  private lurkersBy: Partial<Record<M.Zone, { g: M.Circle & { zone: WildZone }; t: number; sp: string; lv: number; x: number; z: number; rust: number }[]>> = {};
  private get lurkers() { return this.lurkersBy[this.zone] ?? []; }
  private lurkTick(dt: number, ready: boolean) {
    const P = this.player;
    for (const L of this.lurkers) {
      if (L.rust >= 0) {
        L.rust += dt;
        if (L.rust < 0.7) continue;
        L.rust = -1; L.t = 45;
        const m = this.wildPool.get(L.sp);
        if (!m || this.busy || !ready) { L.sp = ''; continue; }
        m.at(L.x, L.z, Math.atan2(P.x - L.x, P.z - L.z)); m.zone = this.zone; m.y = M.heightAt(L.x, L.z); m.hidden = false; m.speed = 0; m.fade(1);
        const w = { m, sp: L.sp, lv: L.lv, zone: L.g.zone, home: { x: L.x, z: L.z }, tx: L.x, tz: L.z, st: 'idle' as const, t: 3, seen: true };
        this.wilds.push(w);
        try { AUDIO.cry(L.sp, 0.55); } catch { /* no sound */ }
        if ((TEMPER[L.sp] ?? 'calm') === 'shy') { this.emote(() => m.head(new Vector3()), '!', false); (w as { st: string }).st = 'flee'; w.t = 3; }
        else { this.emote(() => m.head(new Vector3()), '!', true); const ww = w; void this.run(async () => { const r = await this.wild(ww.zone, { species: ww.sp, level: ww.lv }); if (r !== 'lose') this.despawnWild(ww); }); }
        L.sp = '';
        continue;
      }
      if ((L.t -= dt) > 0) continue;
      if (!L.sp) {
        // armed: a species not already out, hidden at a point well inside the patch
        const roll = S.rollTable(L.g.zone, (id) => this.wildPool.has(id) && !this.wilds.some((w) => w.sp === id));
        const a = Math.random() * Math.PI * 2, r = Math.random() * Math.max(0.5, L.g.r - 2);
        L.sp = roll.species; L.lv = roll.level; L.x = L.g.x + Math.cos(a) * r; L.z = L.g.z + Math.sin(a) * r;
      }
      if (ready && !this.busy && this.sightOff <= 0 && Math.hypot(P.x - L.x, P.z - L.z) < 4 && Math.hypot(P.x - L.g.x, P.z - L.g.z) < L.g.r + 0.5 && !this.wilds.some((w) => w.sp === L.sp)) {
        // the rustle's telegraph: the blades thrash (render's pusher) and a "…" rises over the spot
        L.rust = 0;
        const lx = L.x, lz = L.z;
        this.emote(() => this.tmpV.set(lx, M.heightAt(lx, lz) + 1.3, lz), '\u2026', false);
      }
    }
  }
  private inView(x: number, y: number, z: number, r = 2) { return this.frustum.intersectsSphere(this.fsph.set(this.tmpV.set(x, y + 1, z), r)); }
  private despawnWild(w: (typeof this.wilds)[number]) { w.m.hidden = true; w.m.speed = 0; this.wilds = this.wilds.filter((x) => x !== w); }
  private wildTick(dt: number, ready: boolean) {
    const P = this.player;
    // (08 W1: out of view; the cave's chambers are close, so 16-45 m there; on the routes 24-55 m, inside the 62 m the bodies draw to)
    const spots = this.wildSpots[this.zone] ?? [], cave = this.zone === 'cave', near = cave ? 16 : 24, far = cave ? 45 : 55, cap = cave ? 4 : 3;
    for (const w of [...this.wilds]) { const d = Math.hypot(w.m.x - P.x, w.m.z - P.z); if (d > far + 10 && !this.inView(w.m.x, w.m.y, w.m.z)) this.despawnWild(w); }
    if ((this.wildT -= dt) <= 0 && this.wilds.length < cap && spots.length) {
      this.wildT = 1.2;
      for (let tries = 0; tries < 12; tries++) {
        const s = spots[(Math.random() * spots.length) | 0], d = Math.hypot(s.x - P.x, s.z - P.z);
        if (d < near || d > far || this.inView(s.x, M.heightAt(s.x, s.z), s.z, 3) || this.wilds.some((w) => Math.hypot(w.home.x - s.x, w.home.z - s.z) < 8)) continue;
        const roll = S.rollTable(s.f, (id) => this.wildPool.has(id) && !this.wilds.some((w) => w.sp === id) && !this.lurkers.some((l) => l.sp === id && l.rust >= 0));
        const m = this.wildPool.get(roll.species); if (!m) continue;
        m.at(s.x, s.z, Math.random() * Math.PI * 2); m.y = M.heightAt(s.x, s.z); m.hidden = false; m.speed = 0; m.fade(1); m.zone = this.zone;
        this.wilds.push({ m, sp: roll.species, lv: roll.level, zone: s.f, home: { x: s.x, z: s.z }, tx: s.x, tz: s.z, st: 'idle', t: 1 + Math.random() * 2, seen: false });
        break;
      }
    }
    for (const w of this.wilds) {
      const m = w.m, dx = P.x - m.x, dz = P.z - m.z, d = Math.hypot(dx, dz), temper = TEMPER[w.sp] ?? 'calm';
      // noticing: within 8 m, or 12 m in front of it, while the walker is out and about
      if (ready && !this.busy && w.st !== 'charge' && w.st !== 'flee' && (d < 8 || (d < 12 && Math.cos(Math.atan2(dx, dz) - m.yaw) > 0.6))) {
        if (!w.seen) { w.seen = true; this.emote(() => m.head(new Vector3()), temper === 'bold' ? '!' : temper === 'shy' ? '!' : '?', temper === 'bold'); try { AUDIO.cry(w.sp, 0.3); } catch { /* no sound */ } }
        w.st = temper === 'bold' ? 'charge' : temper === 'shy' ? 'flee' : 'watch'; w.t = temper === 'shy' ? 3.5 : 6;
      }
      let sp = 0, gx = w.tx, gz = w.tz;
      if (w.st === 'idle') { if ((w.t -= dt) <= 0) { for (let k = 0; k < 6; k++) { const a = Math.random() * 6.283, r = 1.5 + Math.random() * 4, x = w.home.x + Math.cos(a) * r, z = w.home.z + Math.sin(a) * r; if (M.sdWalk(x, z) < -0.8 && (cave || (M.sdPath(x, z) > 0.5 && z < M.TOWN.z0 - 4))) { w.tx = x; w.tz = z; w.st = 'walk'; break; } } w.t = 1.5 + Math.random() * 2; } }
      else if (w.st === 'walk') { sp = 1.1; if (Math.hypot(w.tx - m.x, w.tz - m.z) < 0.3) { w.st = 'idle'; w.t = 1.5 + Math.random() * 2.5; } }
      else if (w.st === 'charge') { sp = 3.4; gx = P.x; gz = P.z; if ((w.t -= dt) <= 0 || d > 16) { w.st = 'idle'; w.seen = false; w.home = { x: m.x, z: m.z }; w.t = 2; } }
      else if (w.st === 'flee') { sp = 3.8; gx = m.x - dx; gz = m.z - dz; if ((w.t -= dt) <= 0) { w.st = 'idle'; w.home = { x: m.x, z: m.z }; w.t = 2; w.seen = false; } }
      else if (w.st === 'watch') { m.yaw += Math.atan2(Math.sin(Math.atan2(dx, dz) - m.yaw), Math.cos(Math.atan2(dx, dz) - m.yaw)) * Math.min(1, dt * 4); if (TEMPER[w.sp] === 'curious' && d > 3) { sp = 1.0; gx = P.x; gz = P.z; } if ((w.t -= dt) <= 0 && d > 9) { w.st = 'idle'; w.seen = false; } }
      if (sp > 0) {
        const ex = gx - m.x, ez = gz - m.z, l = Math.hypot(ex, ez) || 1, p = M.moveWalker({ x: m.x, z: m.z }, (ex / l) * sp * dt, (ez / l) * sp * dt, 0.45);
        const moved = Math.hypot(p.x - m.x, p.z - m.z);
        if (moved > 1e-4) m.yaw = Math.atan2(p.x - m.x, p.z - m.z);
        m.x = p.x; m.z = p.z; m.speed = dt > 0 ? moved / dt : 0;
        if (moved < sp * dt * 0.2 && w.st === 'walk') { w.st = 'idle'; w.t = 1; }
      } else m.speed = 0;
      // touched: the fight is with this one
      if (ready && !this.busy && d < (m.model?.radius ?? 0.5) + 0.95) { const ww = w; void this.run(async () => { const r = await this.wild(ww.zone, { species: ww.sp, level: ww.lv }); if (r !== 'lose') this.despawnWild(ww); else { ww.st = 'idle'; ww.seen = false; } }); break; }
    }
  }
  // ---- route trainers (12 §2): one spots you (14 m, +-18 deg), the "!", walks up, one line, the fight, the purse
  private async trainerSpots(t: TrainerDef) {
    const p = this.people[t.who];
    this.emote(() => p.head(new Vector3()), '!', true);
    try { AUDIO.gen && AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    this.player.face(p.x, p.z);
    await sleep(0.9);
    await this.walkTo(p, this.player.x, this.player.z, 4.5, 2.4);
    await this.trainerBattle(t);
  }
  private async trainerBattle(t: TrainerDef, arena?: unknown) {
    this.face(t.who);
    this.flags['met.' + t.id] = true;
    await this.say(t.who, t.lines.say);
    const r = await this.fight('trainer', { name: t.name, who: t.who, team: S.teamOf(t), tier: t.tier, music: t.id.startsWith('juno') ? MUSIC.rival : MUSIC.trainer, mayLose: t.mayLose, trainer: t, arena });
    if (r !== 'win') return r;
    this.flags['beat.' + t.id] = true;
    const purse = S.purseOf(t);
    this.money = Math.min(9999999, this.money + purse);
    this.face(t.who);
    this.people[t.who].play('sad', true);
    await this.say(t.who, t.lines.lose);
    if (t.lines.lose2) await this.say(t.who, t.lines.lose2);
    if (purse) { await this.say(null, `{name} got <k>${num(purse)}</k> for winning!`); try { AUDIO.gen('statUp', 0.3); } catch { /* no sound */ } }
    this.save();
    ui().toast('Saved', true);
    return r;
  }
  private async talkTrainer(t: TrainerDef) {
    this.face(t.who);
    if (this.flags['beat.' + t.id]) { await this.say(t.who, t.lines.after); return; }
    if (!this.flags.partner) { await this.say(t.who, NO_PARTNER[t.who] ?? 'Come back with a partner.'); return; }
    if (!this.alive()) { await this.say(t.who, 'Your partner\u2019s worn out. Rest it first, then we\u2019ll battle.'); return; }
    await this.trainerBattle(t);
  }
  // ---- S06: the First Ring at the Old Ring, and the Stakehold's sighting
  private async rite() {
    const T = this.people.tamsin, J = this.people.juno, W = this.people.wynn, R = M.RING;
    ui().banner('The Old Ring', 'First Ring'); this.place = 'The Old Ring';
    const e = M.SPOTS['player@ring'];
    await this.walkTo(this.player, e.x, e.z, 3.2);
    this.player.face(R.x, R.z);
    this.face('tamsin');
    await this.say('tamsin', 'Ring Log, entry two. First Ring at the Old Ring: Pell and Kettering. Witnessed, Warden Orrell. Noted.');
    await this.say('tamsin', 'Walker. Say the words with me, the way Edda taught you.');
    const lines: [string, string[], string][] = [
      ['The first line.', ['Two walk in, and the ring keeps both.', 'Two walk in; the stronger walks out.', 'Two walk in, and none walk out.'], 'Two walk in, and the ring keeps both.'],
      ['The second.', ['No ring without a road.', 'No blow beyond the stones.', 'No partner left behind.'], 'No blow beyond the stones.'],
      ['And the third.', ['The walker fights; the partner answers.', 'The ring decides; the walker obeys.', 'The partner fights; the walker answers for it.'], 'The partner fights; the walker answers for it.'],
    ];
    for (const [q, opts, right] of lines) {
      const k = await ui().ask(this.who('tamsin'), q, opts);
      if (opts[k] === right) await this.say('tamsin', `\u201C${right}\u201D Good.`);
      else await this.say('tamsin', `Close. \u201C${right}\u201D`);
    }
    this.face('juno');
    J.play('command', true);
    const t = S.trainer('juno_1');
    const r = await this.trainerBattleRival(t);
    this.flags.rv1 = r === 'win' ? 'won' : 'lost';
    this.face('tamsin');
    await this.say('tamsin', 'No purse at a First Ring. Here, for the road.');
    this.give('potion', 2);
    await this.say(null, '{name} received <k>2 Potions</k>!');
    if (!this.alive() || this.hurt()) { await this.say('tamsin', 'Hold still. Warden\u2019s kit.'); await this.heal(this.lastHeal); }
    this.flags.ring = true;
    this.world?.barnOpen(true);
    this.save();
    // ---- the sighting (50 s): Breck moves the stake onto the centre stone
    const Bk = this.people.breck, b0 = M.SPOTS.breck;
    Bk.at(b0.x, b0.z, b0.yaw); Bk.hidden = false; Bk.fadeK = 1;
    await sleep(0.3);
    this.emote(() => T.head(new Vector3()), '!', false);
    const a = -Math.PI * 0.75, sx = R.x + Math.sin(a) * (R.r + 0.8), sz = R.z + Math.cos(a) * (R.r + 0.8);
    await this.walkTo(Bk, sx, sz, 2.2, 0.9);
    Bk.play('throw', true);
    await sleep(0.5);
    await this.walkTo(Bk, R.x + 1.2, R.z - 1.2, 2.2, 0.3);
    this.world?.stakeAt('centre'); this.flags.stake = 'centre';
    try { AUDIO.gen('hit', 0.4); } catch { /* no sound */ }
    this.face('breck');
    await this.say('breck', 'Survey mark. Pending claim. Please don\u2019t trip on it.');
    this.face('tamsin');
    await this.say('tamsin', 'Stakehold. There is no claim on a ring. There is no ninth line.');
    this.face('breck');
    await this.say('breck', 'There was. \u201CWho holds the fire ring holds all eight.\u201D Look it up, Warden.');
    await this.say('breck', 'Nothing personal. It\u2019s in the charter.');
    this.cam.talk(null);
    const out = this.walkTo(Bk, M.BARROW.x + M.BARROW.r + 1, M.BARROW.z + 3, 3);
    this.emote(() => W.head(new Vector3()), '!', false);
    await sleep(0.6);
    const run = this.walkTo(W, M.BARROW.x + M.BARROW.r + 2, M.BARROW.z + 5, 5.5);
    await Promise.all([out, run]);
    await Promise.all([this.fadeOut(Bk, 0.4), this.fadeOut(W, 0.4)]);
    this.face('tamsin');
    await this.say('tamsin', 'Wynn! ...That barrow\u2019s sealed by Warden order. If they\u2019ve broken the seal, I want to know.');
    await this.say('tamsin', 'I\u2019ll be waiting at whichever end you come out.');
    this.flags.b1seen = true; this.flags.half = true; this.flags.d01open = true;
    this.save();
    ui().toast('Saved', true);
  }
  /** Juno's fight at the ring: may be lost (no blackout); her line by who won */
  private async trainerBattleRival(t: TrainerDef) {
    await this.say(t.who, t.lines.say);
    const r = await this.fight('trainer', { name: t.name, who: t.who, team: S.teamOf(t), tier: t.tier, music: MUSIC.rival, mayLose: true, trainer: t });
    this.face(t.who);
    if (r === 'win') { this.people.juno.play('sad', true); await this.say(t.who, t.lines.lose); }
    else { this.people.juno.play('yes', true); await this.say(t.who, 'One to me. Write it down, Warden. I want it in your log.'); }
    return r;
  }
  private async blackout() {
    await ui().fade(1, 0.5);
    const top = Math.max(1, ...this.party.map((p) => p.level)), loss = S.blackoutLoss(this.money, 0, top);
    this.money -= loss;
    const bothy = this.lastHeal === 'bothy', lf = this.lastHeal === 't02' && !!this.t02;
    for (const p of this.party) p.hp = S.maxHp(p);
    // out of the Ringbarrow too: the heal points are all outside (Lanternfair's Centre is in its own zone)
    if (lf) { if (this.zone !== 't02') this.setZone('t02'); } else if (this.zone !== 'over') this.setZone('over');
    this.hallHold = false;
    this.arrive(lf ? 'blackout@t02' : bothy ? 'blackout@bothy' : 'blackout');
    // the HUD's place pennant names where the walker woke, not the route they fell on (bug hunt P7)
    this.place = M.placeAt(this.player.x, this.player.z).name;
    this.save();
    await sleep(0.4);
    await ui().fade(0, 0.6);
    this.face(lf ? 'keeper2' : bothy ? 'moray' : 'nurse');
    await this.say(null, `{name} hurried back to ${bothy ? 'Moray\u2019s bothy' : lf ? 'the Lanternfair Centre' : 'the Centre'}, shielding {partner} the whole way${loss ? `, and dropped <k>${num(loss)}</k> in the scramble` : ''}.`);
    if (bothy) await this.say('moray', 'Easy. Sit down before you fall down. The stove\u2019s lit.');
    else await this.say(lf ? 'keeper2' : 'nurse', 'There now, all patched up. Don\u2019t push your partner past what it can take.');
  }

  /** everything the walker can talk to or use, this frame */
  private talkables(): Talkable[] {
    const P = this.people, out: Talkable[] = [];
    const person = (id: string, run: () => Promise<void>, verb = 'Talk', r = 3.2) => { const p = P[id]; if (p && !p.hidden && p.zone === this.zone) out.push({ id, x: p.x, z: p.z, r, verb, label: S.CAST[id].name, run }); };
    for (const t of S.TRAINERS) if (t.sight) person(t.who, () => this.talkTrainer(t));
    if (this.zone === 'cave') return this.caveTalkables(out);
    if (this.zone === 'r03') return this.r03Talkables(out);
    if (this.zone === 't02') return this.t02Talkables(out);
    if (this.zone === 'gym') return this.gymTalkables(out);
    if (this.zone === 'g02') return this.g02r.talkables(out);
    person('clerk', () => this.talkClerk(), 'Shop', 3.8);   // across the counter
    person('edda', () => this.talkEdda());
    person('wynn', () => this.talkWynn());
    person('hob', () => this.talkHob());
    person('nurse', () => this.talkNurse());
    person('tamsin', () => this.talkTamsin());
    person('moray', () => this.talkMoray());
    person('ashby', () => this.talkAshby());
    // the Threshing Barn's door (G01): open once the walker has rung (04 S02: the gym opens at rv.n >= 1)
    {
      const d = this.world?.doors.barn;
      if (d) out.push({ id: 'barn-door', x: d.x, z: d.z, r: 3, verb: this.flags.ring ? 'Enter' : 'Look', label: 'Threshing Barn', run: () => (this.flags.ring ? this.enterGym() : this.say(null, 'The Threshing Barn\u2019s great doors are barred. Chalked across them in Hob\u2019s hand: <k>RING FIRST.</k>')) });
    }
    // S13: Juno's note on the bar's post, once the bridge is open
    if (this.flags.gate1) out.push({ id: 'note', x: M.BRIDGE.x0 + 0.1, z: M.BRIDGE.z - M.BRIDGE.hw - 0.6, r: 2.2, verb: 'Read', label: 'Note on the post', run: () => this.readNote() });
    person('juno', async () => {
      if (this.spotOf('juno') !== 'juno@ring') return;
      if (!this.alive()) { this.face('juno'); await this.say('juno', 'Your partner can barely stand. I don\u2019t win like that. Go and rest.'); return; }
      await this.rite();
    });
    this.pen.forEach((m, i) => { if (m) out.push({ id: 'pen' + i, x: m.x, z: m.z, r: 3.2, verb: 'Choose', label: DEX.species[m.id]?.name ?? m.id, run: () => (this.flags.partner ? this.say(null, `${DEX.species[m.id]?.name} is waiting for another walker.`) : this.pickPartner(i)) }); });
    for (const s of M.SIGNS) out.push({ id: 'sign:' + s.title + s.z, x: s.x, z: s.z, r: 2.2, verb: 'Read', label: s.title, run: () => this.say(null, s.text) });
    if (this.slowbro) out.push({ id: 'slowbro', x: this.slowbro.x, z: this.slowbro.z, r: 2.6, verb: 'Look', label: 'Slowbro', run: () => this.say(null, 'Edda\u2019s Slowbro is snoring in the sun. It doesn\u2019t look like it\u2019ll move today.') });
    const d = this.dog;
    if (d) out.push({ id: 'dog', x: d.x, z: d.z, r: 3.4, verb: 'Look', label: 'Arcanine', run: () => this.say(null, this.flags.partner ? 'Moray\u2019s Arcanine thumps its tail twice and goes back to sleep.' : 'A huge Arcanine is asleep across the stile. It won\u2019t budge. It seems to be waiting for someone with a partner.') });
    for (const m of this.extras) if (m.id === 'mareep') out.push({ id: 'mareep' + m.x, x: m.x, z: m.z, r: 7, verb: 'Look', label: 'Mareep', run: () => this.say(null, 'One of Moray\u2019s flock. Its wool crackles as you lean on the wall.') });
    {
      const dx = M.BARROW.x + M.BARROW.r - 1.2;
      // open (S06), the door is walked through (update()); this is the look before it is
      if (!this.flags.d01open) out.push({ id: 'barrow', x: dx + 0.8, z: M.BARROW.z, r: 3, verb: 'Look', label: 'Ringbarrow door', run: () => this.say(null, 'The Ringbarrow\u2019s door, under its lintel. A green Warden\u2019s seal is pressed across the crack: SEALED BY WARDEN ORDER.') });
      else out.push({ id: 'barrow', x: dx + 0.8, z: M.BARROW.z, r: 3, verb: 'Enter', label: 'The Ringbarrow', run: () => this.enterCave('door') });
      const G = M.GROTTO;
      if (!this.flags.d01open) out.push({ id: 'grotto', x: G.x + 1.2, z: G.z, r: 3, verb: 'Look', label: 'Wend Grotto', run: () => this.say(null, 'The grotto runs back into the rock. A Warden\u2019s rope hangs across it, and cold air breathes out under it.') });
      else out.push({ id: 'grotto', x: G.x + 1.2, z: G.z, r: 3, verb: 'Enter', label: 'Wend Grotto', run: () => this.enterCave('grotto') });
    }
    if (this.flags.partner || this.flags.stake) {
      const a = -Math.PI * 0.75, c = this.flags.stake === 'centre', x = c ? M.RING.x + 0.9 : M.RING.x + Math.sin(a) * (M.RING.r + 0.8), z = c ? M.RING.z + 0.4 : M.RING.z + Math.cos(a) * (M.RING.r + 0.8);
      out.push({ id: 'stake', x, z, r: 2.4, verb: 'Look', label: 'Iron stake', run: () => this.say(null, 'An iron stake with an orange pennant. Its tag reads: SURVEY MARK. PENDING CLAIM. THE STAKEHOLD.') });
    }
    return out;
  }

  /** the Ringbarrow's: its people, the eight lintels and the ninth's slot, the fallen lintel, the finds, the way out */
  private caveTalkables(out: Talkable[]) {
    for (const l of M.CAVE.lintels) out.push({ id: 'lintel' + l.n, x: l.x, z: l.side * 5.7, r: 2.6, verb: 'Read', label: `Lintel ${l.n}`, run: () => this.readLintel(l.n) });
    const N = M.CAVE.ninth;
    out.push({ id: 'ninth', x: N.x + 0.6, z: N.z, r: 3.4, verb: 'Look', label: 'Empty slot', run: () => this.say(null, 'Two uprights, broken off at the top, and nothing across them: the ninth lintel\u2019s slot is empty. Beneath it the floor has fallen into a ramp of rubble, down into the dark.') });
    if (this.flags.cut) out.push({ id: 'fallen', x: M.CAVE.fallen.x + 1.4, z: M.CAVE.fallen.z, r: 3, verb: 'Read', label: 'Fallen lintel', run: () => this.say(null, 'The ninth lintel, where it fell. Line nine is chiselled off: old marks, smooth with damp. The far end broke away long before.') });
    for (const p of PICKUPS) if (!this.flags[p.id]) out.push({ id: p.id, x: p.x, z: p.z, r: 2, verb: 'Pick up', label: 'Item', run: () => this.takePickup(p) });
    // the Offering Niche: the sealed niche (then its find), the ring-stone that resets the blocks
    const Nn = M.NICHE, solved = !!this.flags['pz.niche'];
    out.push({ id: 'niche', x: Nn.niche.x, z: Nn.niche.z - 1.4, r: 2.4, verb: solved ? (this.flags['pz.niche.got'] ? 'Read' : 'Take') : 'Look', label: 'Offering Niche', run: () => (solved ? this.nicheTake() : this.say(null, 'A niche in the wall under a carved lintel, sealed with a stone slab. Two worn plates are set in the floor, each cut with a ring, and two ring-cut blocks stand nearby. They look like they would slide.')) });
    out.push({ id: 'niche-reset', x: Nn.reset.x, z: Nn.reset.z, r: 2.2, verb: 'Touch', label: 'Ring-stone', run: () => this.nicheResetStone() });
    const D = M.CAVE.door, Mo = M.CAVE.mouth;
    out.push({ id: 'door', x: D.x - 1, z: D.z, r: 2.4, verb: 'Leave', label: 'Shepherd\u2019s Spur', run: () => this.exitCave('door') });
    out.push({ id: 'mouth', x: Mo.x - 1.2, z: Mo.z + 0.6, r: 2.6, verb: 'Leave', label: 'Wend Meadows', run: () => this.exitCave('grotto') });
    return out;
  }

  // ------------------------------------------------------------------ the frame ------------------------------------------------------------------
  /** PRE_UPDATE while the adventure is on screen (in place of the battle's): look input and the cursor */
  preUpdate(dt: number) {
    this.battle.idle++;   // the battle is off screen: its loads may warm all round
    pollLook();
    const roam = this.mode === 'world' && !this.busy && !this.away && !window.ADVUI?.open;
    Input.wantPointerLock = roam && !window.TOUCH?.on;
    if (!roam) { Input.releaseLock(); Input.takeLostLock(); }
    else if (Input.takeLostLock()) this.pauseAsked = true;   // Esc freed the cursor: pause, as in a fight
    if (this.mode !== 'world') return;
    const L = Input.look, locked = Input.pointerLocked, can = !this.away && !window.ADVUI?.open;
    const ky = (KEYS.ArrowLeft ? 1 : 0) - (KEYS.ArrowRight ? 1 : 0), kp = (KEYS.ArrowDown ? 1 : 0) - (KEYS.ArrowUp ? 1 : 0);
    if (can) this.cam.input(locked ? L.dx : 0, locked ? L.dy : 0, L.sx - ky * 2.2, L.sy + kp * 1.2, Input.wheel + Input.padZoom * 0.25, dt);
  }

  update(dt: number) {
    if (this.state !== 'ready' || this.away) return;
    for (let i = timers.length - 1; i >= 0; i--) { const t = timers[i]; t.t -= dt; if (t.t <= 0) { timers.splice(i, 1); t.res(); } }
    if (this.mode === 'title') { this.titleT += dt; this.tickActors(dt); return; }
    const roam = !this.busy && !window.ADVUI?.open;
    // ---- the walker: keys run, a stick (pad or touch) walks below half tilt
    const P = this.player, analog = INPUT.usingPad || !!(window.TOUCH?.on && (window.TOUCH.sx || window.TOUCH.sy));
    let wantX = 0, wantZ = 0, maxV = 0;
    this.loft.stun = Math.max(0, this.loft.stun - dt);
    if (roam && this.loft.stun <= 0) {
      const mx = INPUT.mx, my = INPUT.my, mag = Math.min(1, Math.hypot(mx, my));
      if (mag > 0.05) {
        const mv = this.cam.moveVec(mx, my), l = Math.hypot(mv.x, mv.z) || 1;
        const sprint = !!(KEYS.ShiftLeft || KEYS.ShiftRight || INPUT.held('B'));
        maxV = analog && mag < 0.5 ? 1.6 : sprint ? 6.5 : 4.5;
        wantX = (mv.x / l) * maxV * (analog ? Math.max(0.35, mag) : 1); wantZ = (mv.z / l) * maxV * (analog ? Math.max(0.35, mag) : 1);
      }
    }
    // (in the air the walker keeps most of its way: steering eases, as 06 §3.3's hop carries the run)
    this.want.x = wantX; this.want.z = wantZ;
    const acc = (Math.hypot(wantX, wantZ) > Math.hypot(this.vel.x, this.vel.z) ? 12 : 16) * (this.air.on ? 1 : 0.35);
    if (this.loft.stun <= 0) { this.vel.x += (wantX - this.vel.x) * Math.min(1, dt * acc); this.vel.z += (wantZ - this.vel.z) * Math.min(1, dt * acc); }
    const before = { x: P.x, z: P.z };
    if (!this.busy) {
      const p = M.moveWalker({ x: P.x, z: P.z }, this.vel.x * dt, this.vel.z * dt, 0.42, this.solidPeople(), this.air.y);
      P.x = p.x; P.z = p.z;
      const moved = Math.hypot(p.x - before.x, p.z - before.z);
      P.speed = dt > 0 ? moved / dt : 0;
      if (Math.hypot(this.vel.x, this.vel.z) > 0.3 && this.loft.stun <= 0) P.wantYaw = Math.atan2(this.vel.x, this.vel.z);
      this.steps += moved;
    }
    const moved = Math.hypot(P.x - before.x, P.z - before.z);
    this.prefetch();
    // ---- the hop and the fall (06 §3.3: Space or LB, v0 7.14 m/s, apex 0.85 m, 0.48 s; coyote 0.1 s, buffer 0.12 s); Space talks instead
    // when there is someone to talk to
    {
      const sp = !!KEYS.Space, spEdge = sp && !this.spacePrev; this.spacePrev = sp;
      if (roam && this.mode === 'world' && ((spEdge && !this.prompt) || INPUT.hit('LB'))) this.air.buf = 0.12;
      this.vertical(dt);
    }
    // ---- the rest of the world
    this.tickActors(dt);
    this.relocate();
    this.sightOff = Math.max(0, this.sightOff - dt);
    const ready = roam && this.flags.partner && this.alive();
    // ---- wild Pokemon, walking where they can be seen (08 W1: the 2D grass roll is gone): the routes' and the Ringbarrow's, and a
    // lurker in each tall-grass patch
    void moved;
    if (this.zone !== 'gym') this.wildTick(dt, !!ready && roam);
    if (this.zone === 'over' || this.zone === 'r03') this.lurkTick(dt, !!ready && roam);
    // ---- the route trainers' eyes (12 §2.1): scanners turn between two yaws; inside 10 m a look is enough, 10-14 m takes 0.25 s
    for (const t of S.TRAINERS) {
      if (!t.sight || this.flags['beat.' + t.id]) continue;
      const p = this.people[t.who]; if (!p || p.hidden || p.zone !== this.zone) continue;
      const sp = M.SPOTS[t.who];
      if (t.sight.scan && sp && !this.busy && Math.hypot(p.x - sp.x, p.z - sp.z) < 0.3) {
        const sc = (this.scan[t.id] ??= { t: 0, i: 0 });
        if ((sc.t += dt) > t.sight.scan[2]) { sc.t = 0; sc.i ^= 1; }
        p.wantYaw = t.sight.scan[sc.i];
      }
      if (!ready || this.sightOff > 0 || this.busy) { this.seen[t.id] = 0; continue; }
      const dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz);
      let da = Math.atan2(dx, dz) - p.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (d < t.sight.r && Math.abs(da) < t.sight.half) this.seen[t.id] = (this.seen[t.id] ?? 0) + dt; else this.seen[t.id] = 0;
      if (this.seen[t.id] > 0 && (d < 10 || this.seen[t.id] >= 0.25)) { this.seen[t.id] = 0; void this.run(() => this.trainerSpots(t)); break; }
    }
    // ---- S06: walking up to the Old Ring with a partner starts the rite (within 22 m of its centre)
    if (this.zone === 'over' && ready && !this.busy && !this.flags.ring && this.spotOf('juno') === 'juno@ring' && !this.people.juno.hidden && Math.hypot(P.x - M.RING.x, P.z - M.RING.z) < 22) void this.run(() => this.rite());
    if (this.zone === 'cave') this.nicheTick(dt);
    if (this.zone === 'cave' && !this.busy && roam) {
      const H = M.CAVE.rooms[2], dH = Math.hypot(P.x - H.x, P.z - H.z);
      // the Offering Niche's one hint, the first time in: pushing is walking into a block
      if (!this.flags.nicheSeen && P.x > 2 && P.x < 14 && P.z > 13.5 && P.z < 23) { this.flags.nicheSeen = true; ui().toast('Walk into a block and keep going to push it', false); }
      // ---- S07: at the gallery's west end, Breck comes up the ramp at a run (once, before line nine)
      if (!this.flags.breckRan && !this.flags.cut && P.x < 7 && M.caveFloor(P.x, P.z) === 'a') void this.run(() => this.breckRuns());
      // ---- S08: into the Lintel Hall while the Onix holds it (a declined pre-fight check holds it until the walker leaves the hall)
      else if (this.flags.d01open && !this.flags.cut && this.alive() && dH < H.r - 2 && !this.hallHold) void this.run(() => (this.flags.d01boss ? this.lineNine() : this.lintelHall()));
      if (this.hallHold && dH > H.r + 2) this.hallHold = false;
      // ---- walking out into the daylight at either mouth
      if (!this.busy && P.x > M.CAVE.door.x - 0.2) void this.run(() => this.exitCave('door'));
      else if (!this.busy && Math.hypot(P.x - M.CAVE.mouth.x, P.z - M.CAVE.mouth.z) < 1.3) void this.run(() => this.exitCave('grotto'));
    }
    // ---- G01: the Stampede Yard's bulls and knocks; walking out of the side door
    if (this.zone === 'gym') {
      this.courseTick(dt);
      this.loftTick(dt);
      if (!this.busy && roam && P.x > M.GYM.door.x - 0.95 && Math.abs(P.z - M.GYM.door.z) < 1.4) void this.run(() => this.exitGym());
    }
    // ---- S13: into Kingpost's yard with a keeper's mark and the barrow reported (04 §4.2)
    if (this.zone === 'over' && ready && !this.busy && !this.flags.gate1 && this.flags.d01done && this.badges.includes('g01') && P.z < M.YARD.z1 + 2 && P.x > M.YARD.x0 + 8) void this.run(() => this.kingpostOpens());
    // ---- S14: off the open bridge's east end, the seam into R03 Wardens' Gap (Region v1's first route)
    if (this.zone === 'over' && M.GATE.g1 && !this.busy && roam && P.x > M.BRIDGE.x1 - 2.2 && M.onBridge(P.x, P.z)) void this.run(() => this.enterR03());
    // ---- R03: back west onto the bridge; the Warden at the gap; the reveal at the crest; the end of this build at the rise's far side
    if (this.zone === 'r03') {
      const R3 = M.R03;
      if (!this.busy && roam && P.z > 137 && P.x < -9.6) void this.run(() => this.exitR03());
      else if (!this.busy && ready && !this.flags['r03.ffion'] && Math.hypot(P.x - M.SPOTS.ffion.x, P.z - M.SPOTS.ffion.z) < 11) void this.run(() => this.ffionLogs());
      else if (!this.busy && roam && !this.flags.r03reveal && P.z < R3.crestZ + 5) void this.run(() => this.reveal());
      // ---- down the rise's far side, the seam into T02 Lanternfair (part 6: the end banner is gone)
      else if (!this.busy && roam && P.z < R3.endZ - 1) void this.run(() => this.enterT02());
    }
    // ---- T02: back south to R03; B2.0 at the Warden post; Juno on the Market Hall's steps
    if (this.zone === 't02') this.t02Tick(!!roam, !!ready);
    // ---- G02: the Lantern Walk (g02-run.ts)
    this.g02r.tick(dt, !!roam, !!ready);
    // ---- 12 §2.1's sight cones: each armed trainer within 30 m, in this zone; none while a script runs
    if (this.cones) {
      const list: { id: string; x: number; z: number; yaw: number; armed: boolean }[] = [];
      if (this.flags.partner) for (const t of S.TRAINERS) {
        if (!t.sight) continue;
        const p = this.people[t.who]; if (!p || p.hidden || p.zone !== this.zone || Math.hypot(p.x - P.x, p.z - P.z) > 30) continue;
        const armed = !this.flags['beat.' + t.id] && !this.busy && this.alive();
        if (armed || this.cones.showing(t.id)) list.push({ id: t.id, x: p.x, z: p.z, yaw: p.yaw, armed });
      }
      for (const c of this.g02r.cones()) if (c.armed || this.cones.showing(c.id)) list.push(c);
      this.cones.update(dt, list, !!(window.ZA as { calm?: boolean } | undefined)?.calm, this.zone === 'cave' ? 0.75 : 1);
    }
    // ---- what a press would talk to: the nearest in reach, in front of the walker
    this.prompt = null;
    if (roam) {
      let best = Infinity;
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      for (const t of this.talkables()) {
        const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz);
        if (d > t.r || (d > 0.8 && (dx * fx + dz * fz) / d < 0.2)) continue;
        // (only what is at the walker's own height: up on the loft, not the people on the floor below)
        if (Math.abs((t.y ?? M.standY(t.x, t.z)) - this.air.y) > 1.6) continue;
        if (d < best) { best = d; this.prompt = t; }
      }
      const hit = INPUT.hit('OK') || (!INPUT.usingPad && INPUT.hit('M4'));
      if (hit && this.prompt && !this.talkKey) this.talkNow();
      this.talkKey = false;
    }
    // ---- the place
    const pl = M.placeAt(P.x, P.z).name;
    // (not during a script: the place's banner comes once it is over, through a door too)
    if (pl !== this.place && !this.busy) { ui().banner(pl, SUB[pl] ?? ''); this.place = pl; }
    // ---- the camera (under the covered bridge's roof its boom is cut as in the cave and the barn)
    this.cam.tight = this.zone !== 'over' || (M.GATE.g1 && M.onBridge(P.x, P.z));
    const moving = P.speed > 0.8 ? (this.busy ? P.yaw : Math.atan2(this.vel.x, this.vel.z)) : null;
    this.cam.update(dt, P.x, P.y, P.z, moving);
    this.emotes = this.emotes.filter((e) => performance.now() - e.t0 < e.life * 1000);
  }
  /** the talk prompt was pressed (a key, a pad button, or tapped on a phone) */
  talkNow() { const t = this.prompt; if (t && !this.busy) void this.run(t.run); }
  /** people, the pen's partners, Slowbro, and Moray's dog block the walker */
  private solidPeople(): M.Circle[] {
    const out: M.Circle[] = [];
    for (const p of Object.values(this.people)) if (!p.hidden && p.zone === this.zone) out.push({ x: p.x, z: p.z, r: 0.45 });
    if (this.zone === 'cave') { const o = this.onix; if (o && !o.hidden) out.push({ x: o.x, z: o.z, r: 1.6 }); return out; }
    if (this.zone === 'gym' || this.zone === 'g02') return out;
    if (this.zone === 'r03') { const O = this.oldWend; if (O && !O.hidden) out.push({ x: O.x, z: O.z, r: 1.3 }); return out; }
    if (this.zone === 't02') return out;
    for (const m of this.pen) if (m) out.push({ x: m.x, z: m.z, r: Math.max(0.4, m.model?.radius ?? 0.5) });
    if (this.slowbro) out.push({ x: this.slowbro.x, z: this.slowbro.z, r: 0.9 });
    if (this.dog) out.push({ x: this.dog.x, z: this.dog.z, r: this.flags.partner ? 1.2 : 2.6 });
    return out;
  }
  private tickActors(dt: number) {
    this.here?.tick(dt);
    this.player?.update(dt);
    // people and Pokemon far from the walker animate at a sixth of the rate (their clips, faces and bones cost main-thread time)
    const n = ++this.frameN, P = this.player, near = (a: { x: number; z: number }) => !P || this.mode !== 'world' || Math.hypot(a.x - P.x, a.z - P.z) < 55;
    // (only the walker's zone moves: the other's heights would be read off this zone's ground)
    const tick = (a: { x: number; z: number; hidden: boolean; zone: M.Zone; update(dt: number): void }, k: number) => { if (a.hidden || a.zone !== this.zone) return; if (near(a)) a.update(dt); else if ((n + k) % 6 === 0) a.update(dt * 6); };
    Object.values(this.people).forEach((p, k) => tick(p, k));
    this.pen.forEach((m, k) => { if (m) tick(m, k + 3); });
    if (this.slowbro) tick(this.slowbro, 5);
    this.placePonyta();   // Juno's Ponyta keeps at her side
    this.extras.forEach((m, k) => tick(m, k + 1));
    if (this.player && this.follower) {
      // a talk shot frames the walker over the shoulder: the lead steps up beside the walker on the far side from the lens, where the
      // frame shows it at the walker's side instead of filling the bottom of the picture (part 4 polish)
      const T = this.cam.talkPair, fm = this.follower.mon;
      if (T && fm && this.busy) {
        const ux0 = T.b.x - T.a.x, uz0 = T.b.z - T.a.z, l = Math.hypot(ux0, uz0) || 1, ux = ux0 / l, uz = uz0 / l, k = 1.25 + (fm.model?.radius ?? 0.5);
        this.follower.park = { x: T.a.x - uz * k + ux * 1.0, z: T.a.z + ux * k + uz * 1.0, look: { x: (T.a.x + T.b.x) / 2, z: (T.a.z + T.b.z) / 2 } };
      } else this.follower.park = null;
      // (the pen's partners block the lead too: it walked out of the pen through them, bug hunt V7)
      const pen = this.zone === 'over' ? this.pen.filter((m): m is Mon => !!m && m !== this.follower.mon).map((m) => ({ x: m.x, z: m.z, r: Math.max(0.4, m.model?.radius ?? 0.5) })) : [];
      this.follower.update(dt, this.player.x, this.player.z, [...Object.values(this.people).filter((p) => !p.hidden && p.zone === this.zone).map((p) => ({ x: p.x, z: p.z, r: 0.45 })), ...pen]);
    }
  }

  /** the 3D frame, through the battle's post chain (as the menus' studio does: perf P17) */
  draw() {
    if (this.state !== 'ready' || this.away) return;
    if (this.mode === 'title') {
      // the title's flyover: a slow circle over Brambleford's green
      const t = this.titleT * 0.05, cx = -6, cz = 76, R = 46;
      this.cam.cam.position.set(cx + Math.sin(t) * R, 21 + Math.sin(t * 0.7) * 3, cz + Math.cos(t) * R);
      this.cam.cam.lookAt(cx, 3, cz);
      const asp = innerWidth / Math.max(1, innerHeight);
      if (Math.abs(this.cam.cam.aspect - asp) > 1e-4) { this.cam.cam.aspect = asp; this.cam.cam.updateProjectionMatrix(); }
      this.cam.cam.updateMatrixWorld();
    }
    this.render();
    this.R.autoScale();
  }
  private render() {
    const w = this.here; if (!w) return;
    // the shared light rig and fog: a battle's arena load (the menus' demo bout, any fight) takes them back into its own scene, and
    // the adventure's title or walk drew unlit until a zone change (bug hunt V1): whenever the rig has left, this view takes it again
    if (w.view.sun.parent !== w.w.root || w.w.root.parent !== this.scene) w.view.show(this.scene);
    const P = this.player, c = this.cam.cam, cave = this.zone === 'cave';
    // the sun's shadow box follows the walker (lights() kept it 64 m across); in the cave it stands almost overhead (03 §5)
    const sun = w.view.sun, fx = P?.x ?? -4, fz = P?.z ?? 76, fy = cave ? (P?.y ?? 0) : 0, D = cave ? SUN_CAVE : this.zone === 'gym' ? SUN_GYM : SUN_OVER;
    sun.position.set(fx + D[0] * 80, fy + D[1] * 80, fz + D[2] * 80); sun.target.position.set(fx, fy, fz); sun.target.updateMatrixWorld();
    // a building kind wholly outside the sun's 64 m box casts nothing there anyway: its shadow draws are skipped (an instanced kind's
    // sphere spans all its houses, so the far ones were drawn into the shadow map for nothing: 6-12 draws on the Spur)
    if (this.zone === 'over' && this.world) for (const f of this.world.far) { const d = Math.hypot(c.position.x - f.x, c.position.z - f.z); f.o.visible = f.o.visible ? d < 104 : d < 98; }
    if (this.zone === 'over' && this.world) for (const im of this.world.buildings) { const s = im.boundingSphere; if (s) im.castShadow = Math.hypot(s.center.x - fx, s.center.z - fz) - s.radius < 40; }
    // the kit's per-frame hooks (the wind's parting grass); the walker and the lead part the tall grass
    const fake = { sides: [], rocks: [], soakT: 0, field: { weather: '' } } as unknown as Battle;
    for (const f of w.w.tick) f(1 / 60, fake, c.position, this.tmpV.set(fx, 0, fz));
    // a townsperson at the lens fades out (nobody stands inside the camera); a script's fade on top
    for (const p of Object.values(this.people)) {
      let k = 1;
      if (this.mode === 'world') { const y = Math.min(Math.max(c.position.y, p.y), p.y + p.height), d = Math.hypot(p.x - c.position.x, y - c.position.y, p.z - c.position.z); k = d < 1.5 ? 0 : d < 2.6 ? (d - 1.5) / 1.1 : 1; }
      p.fade(Math.min(k, p.fadeK));
    }
    this.cullActors(c.position);
    const fm = this.follower?.mon;
    // the lead at the lens, or between the lens and whoever it frames, goes see-through (people do the same above); its fade eases
    if (fm?.model) {
      let k = 1;
      if (this.mode === 'world') {
        const H = fm.height, r = fm.model.radius ?? 0.5, cy = fm.y + H * 0.5;
        const y = Math.min(Math.max(c.position.y, fm.y), fm.y + H), d = Math.hypot(fm.x - c.position.x, y - c.position.y, fm.z - c.position.z) - r * 0.6;
        k = d < 0.5 ? 0 : d < 1.7 ? (d - 0.5) / 1.2 : 1;
        const T = this.cam.talkPair, look = this.cam.lookAt;
        const blocks = (tx: number, ty: number, tz: number) => segDist3(fm.x, cy, fm.z, c.position, tx, ty, tz) < r * 0.85 + H * 0.2 && Math.hypot(tx - c.position.x, tz - c.position.z) > Math.hypot(fm.x - c.position.x, fm.z - c.position.z) + r;
        if (blocks(look.x, look.y, look.z) || (T && (blocks(T.a.x, T.a.y + 1.5, T.a.z) || blocks(T.b.x, T.b.y + 1.5, T.b.z)))) k = 0;
      }
      this.followK += (k - this.followK) * (k < this.followK ? 0.25 : 0.12);
      if (Math.abs(this.followK - k) < 0.01) this.followK = k;
      fm.fade(this.followK);
    }
    // (a lurker's 0.7 s rustle takes a slot of its own: the blades thrash round its hidden spot, 08 §7.3)
    const rustle = this.zone === 'over' || this.zone === 'r03' ? this.lurkers.filter((l) => l.rust >= 0).map((l) => ({ x: l.x + Math.sin(this.frameN * 0.9) * 0.45, z: l.z + Math.cos(this.frameN * 1.3) * 0.45, radius: 1.3 })) : [];
    setPushers(P ? [{ x: P.x, z: P.z, radius: 1.3 }, ...(fm ? [{ x: fm.x, z: fm.z, radius: 1.1 }] : []), ...rustle].slice(0, 4) : []);
    // the near-lens dissolve: props at the lens or between it and the walker go see-through
    const world = this.mode === 'world' && P;
    LENS.on.value = world ? 1 : 0;
    if (world) {
      LENS.cam.value.copy(c.position);
      LENS.focus.value.set(P.x, P.y + 1.2, P.z);
      LENS.rFocus.value = 0.9;
      LENS.grass.value = Math.max(3.5, Math.hypot(P.x - c.position.x, P.z - c.position.z) - 0.6);
      LENS.foot.value = 0.8;
      LENS.shell.value = 0;
    }
    const v = this.battle.view, bl = v.bloom, keep = bl ? [bl.strength.value, bl.threshold.value] : null;
    v.flash.amount.value = 0; v.flash.impact.value = 0; v.flash.lite.value = 0; v.flash.lines.value = 0;
    v.vig.amount.value = 0; v.dim.value = 0; v.bars.value = 0;
    // (the cave lets its crystals, flames and shafts bloom a little more)
    if (bl) { bl.strength.value = cave ? 0.5 : 0.35; bl.threshold.value = cave ? 0.72 : 0.86; }
    v.use(this.scene, c);
    try { v.render(); } finally { v.use(); if (bl && keep) { bl.strength.value = keep[0]; bl.threshold.value = keep[1]; } }
  }

  /** People and Pokemon beyond 62 m of the lens are hidden (23 §7: bodies past 60 m hide; a body is ~20 draws with its ink and
   *  shadow, and the far pen alone cost 130 of the route's 350), back in at 56 m so one standing on the line doesn't flicker.
   *  The walker and the lead always draw. */
  private frustum = new Frustum();
  private fm4 = new Matrix4();
  private fsph = new Sphere();
  private cullActors(cp: Vector3) {
    const P = this.player, c = this.cam.cam;
    // the view, for shadows: a body well outside it (3 m round its middle) can't cast into it
    this.frustum.setFromProjectionMatrix(this.fm4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    const inView = (a: { x: number; z: number }) => this.frustum.intersectsSphere(this.fsph.set(this.tmpV.set(a.x, (a as { y?: number }).y ?? 0, a.z).setY(((a as { y?: number }).y ?? 0) + 1), 3));
    const one = (a: { x: number; z: number; root: Group; hidden: boolean; zone: M.Zone } | null | undefined, rS = 14) => {
      if (!a) return;
      if (a.hidden || a.zone !== this.zone) { a.root.visible = false; return; }
      const d = Math.hypot(a.x - cp.x, a.z - cp.z);
      a.root.visible = a.root.visible ? d < 62 : d < 56;
      // a body far from the walker casts no shadow: past 14 m its shadow is a few texels of the sun's 64 m box (it follows the walker),
      // and skinned bodies skip the shadow pass's culling, so they are switched off by hand (8 draws a person; 26 m left the spur
      // top with the ring folk, Moray's flock and Juno's Ponyta at 377 draws, over 23 §3's 350). The Mart's clerk stands under the
      // awning's shade: none at all
      if (a.root.visible && P) shadow(a.root, Math.hypot(a.x - P.x, a.z - P.z) < rS && a !== this.people.clerk && inView(a));
    };
    for (const p of Object.values(this.people)) one(p);
    for (const m of this.pen) one(m);
    one(this.slowbro);
    for (const m of this.extras) one(m, 10);   // (Moray's flock, his dog, Juno's Ponyta: low bodies, shorter shadows)
    // the lead at heel always draws (it may have been culled while it waited in the far pen), and casts its shadow
    const f = this.follower?.mon;
    if (f) { f.root.visible = true; shadow(f.root, true); }
  }

  // ------------------------------------------------------------------ for the 2D UI ------------------------------------------------------------------
  /** CSS px of a world point (x = y = -999 behind the lens) */
  toScreen(p: Vector3) {
    const v = this.tmpV.copy(p).project(this.cam.cam);
    if (v.z > 1) return { x: -999, y: -999 };
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  /** what the HUD shows */
  hud() {
    return {
      place: this.place,
      party: this.party.map((p) => ({ species: p.species, name: S.monName(p), level: p.level, hp: p.hp, maxHp: S.maxHp(p), types: DEX.species[p.species]?.types ?? [] })),
      prompt: this.prompt && !this.busy ? { verb: this.prompt.verb, label: this.prompt.label } : null,
      emotes: this.emotes.map((e) => { const s = this.toScreen(e.at()); return { x: s.x, y: s.y, glyph: e.glyph, foe: !!e.foe, age: (performance.now() - e.t0) / 1000, life: e.life }; }),
      busy: this.busy,
      money: this.money,
      balls: this.count('pokeball'),
      potions: this.count('potion'),
      ring: !!this.flags.ring,
      badges: this.badges.length,
    };
  }
  /** the title hands over: the walk begins (New Journey) or resumes (Continue) */
  get ready() { return this.state === 'ready'; }
  /** back to the title (Quit): the walker stops */
  toTitle() {
    this.mode = 'title'; this.busy = false; this.prompt = null; LENS.on.value = 0;
    // the title's flyover is over Brambleford, whatever zone the walk was quit in (bug hunt V2), and lit by the shared rig (V1)
    if (this.world) this.setZone('over');
  }
  /** leaving the adventure for the menus: the shared light rig and fog go back to the battle's arena (its demo bout draws next) */
  release() { this.here?.view.hide(); this.battle.arena?.show(this.battle.scene); }
  /** a talk key pressed to close a menu must not also talk this frame */
  swallowTalk() { this.talkKey = true; }
}

/** the sun's direction, normalised: the overworld's late morning, the cave's pale light almost straight down (03 §5's cave look) */
const SUN_OVER = norm3(-0.55, 0.92, 0.38), SUN_CAVE = norm3(0.2, 1, 0.1), SUN_GYM = norm3(-0.45, 0.85, 0.5);
function norm3(x: number, y: number, z: number) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l] as const; }
/** how D01's wild ones meet a walker (08 §2.3's temperaments at slice size: 98's corrections, Clefairy curious, Zubat bold in its roost) */
const TEMPER: Record<string, 'bold' | 'shy' | 'calm' | 'curious'> = {
  zubat: 'bold', geodude: 'bold', cubone: 'bold', paras: 'bold', diglett: 'shy', kabuto: 'shy', omanyte: 'shy', psyduck: 'calm', gastly: 'calm', mimikyu: 'curious', clefairy: 'curious',
  // the routes (R01, R02, R03): the fighters and the bull charge, the small fliers and the Nidoran♀ bolt, the rest watch or come close
  mankey: 'bold', machop: 'bold', spearow: 'bold', tauros: 'bold', nidoranm: 'bold', doduo: 'curious', eevee: 'curious', farfetchd: 'curious',
  pidgey: 'shy', caterpie: 'shy', nidoranf: 'shy', butterfree: 'shy', ledyba: 'shy', chansey: 'shy', bellsprout: 'calm', exeggcute: 'calm', slowpoke: 'calm',
};
/** the Ring Words lines 1-8, as the D01 lintels carry them (04 §1.2) */
const RING_WORDS = ['Two walk in, and the ring keeps both.', 'No blow beyond the stones.', 'The partner fights; the walker answers for it.', 'What the ring settles stays settled.',
  'No ring, no road.', 'A ring unanswered is a ring given.', 'The ring is no one\u2019s; the ring is kept.', 'Leave the stones as you found them.'];

const SUB: Record<string, string> = {
  Brambleford: 'Mill town on the Wend', 'Kingpost Bridge': 'Warden gatehouse', 'Wend Meadows': 'Route 1 \u00B7 Willow water meadows',
  'Shepherd\u2019s Spur': 'Route 2 \u00B7 Grazing ridge', 'The Old Ring': 'Shepherd\u2019s Spur \u00B7 Where walkers first ring',
  'The Ringbarrow': 'Under Shepherd\u2019s Spur \u00B7 The barrow', 'The Offering Niche': 'The Ringbarrow \u00B7 Left one, took one', 'Ringbarrow Depths': 'Under Shepherd\u2019s Spur \u00B7 Limestone chambers', 'The Lintel Hall': 'Ringbarrow Depths',
  'The Threshing Barn': 'G01 \u00B7 Hob Garrow, Normal-type Keeper', 'Stampede Yard': 'G01 \u00B7 Mind the bulls', 'The Pens': 'G01 \u00B7 The keeper\u2019s gate',
  'Wardens\u2019 Gap': 'Route 3 \u00B7 The gorge road', 'Gorge Falls': 'Wardens\u2019 Gap \u00B7 Where Old Wend sleeps', 'The Warden Post': 'Wardens\u2019 Gap \u00B7 No ring, no road',
  'Gap Orchards': 'Route 3 \u00B7 Picked by hand', 'Lanternfair Rise': 'Route 3 \u00B7 The basin below',
  Lanternfair: 'The hub, where the four gap roads meet', 'The Lantern Quay': 'Lanternfair \u00B7 Glassmere\u2019s shore', 'Lanternfair Warden Post': 'Lanternfair \u00B7 The Claim Board',
  'Lanternfair Centre': 'Lanternfair \u00B7 Rest for walkers', 'Mart Lane': 'Lanternfair \u00B7 The east bank', 'Gap Road': 'Lanternfair \u00B7 South to Wardens\u2019 Gap',
  'The Market Hall': 'G02 \u00B7 Nell Wickham, Ghost-type Keeper', 'The Lantern Walk': 'G02 \u00B7 Keep to the dark', 'The Bell Gallery': 'G02 \u00B7 Mind the watch lamp', 'The Keeper\u2019s Door': 'G02 \u00B7 Nell Wickham',
};
/** R03's people: built with its world, the first time the bridge's east end is crossed */
const R03_CAST = ['ffion', 'abel', 'kit', 'bea', 'hazel', 'corin'];
/** T02's own people: built with its world, the first time the rise's far side is walked down */
const T02_CAST = ['imogen', 'keeper2', 'clerk2', 'dunn', 'townsfolk1', 'townsfolk2'];

function safe<T>(f: () => T, d: T): T { try { return f() ?? d; } catch { return d; } }

/** a body's meshes cast shadows or not (traversed only when that changes) */
function shadow(root: Group, on: boolean) {
  if (root.userData.sh === on) return;
  root.userData.sh = on;
  root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; m.userData.cs0 ??= m.castShadow; m.castShadow = on && m.userData.cs0; });
}

export function createAdventure(R: Renderer, battle: Battle3D) { return new Slice(R, battle); }
