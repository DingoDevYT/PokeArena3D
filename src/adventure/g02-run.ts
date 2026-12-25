import { Vector3 } from 'three/webgpu';
import type { Renderer } from '../engine/renderer';
import type { FollowCam } from './camera';
import type { Person } from './actors';
import { buildG02, type G02World } from './g02';
import type { Pace } from './pace';
import { hallArena } from './arena-data';
import { registerHall } from './arena-hall';
import * as M from './map';
import * as S from './story';
import type { ItemId, PartyMon, SaveV1, TrainerDef } from './story';

/* G02 the Market Hall's story and its Lantern Walk (05 §1-§2, at slice scale), run beside index.ts's Slice: the zone's build behind
   the black on first entry, the lamplighters' loops and their sight (12 §2.2's sight.lit: 14 m, +-18 deg, and only on a lit cell),
   the float lanterns carried to the culvert, the keeper's door's shutters, the Bell Gallery and its watch lamp, the door warden,
   Nell's fight on her own ground or the walker's, the Wick Mark. index.ts hands itself over as the host (its own members, by these
   names: the edits there stay a few lines). */

type Who = { name: string; short: string; plate?: string } | null;
interface UI {
  say(who: Who, text: string): Promise<void>;
  ask(who: Who, text: string, options: string[], o?: { cancel?: number }): Promise<number>;
  banner(title: string, sub?: string): void;
  toast(text: string, ok?: boolean): void;
  fade(to: number, secs: number): Promise<void>;
  award(o: { badge: string; keeper: string; gym: string; type: string; tm: string; lore: string; purse: number; count: number }): Promise<void>;
}
const ui = () => window.ADVUI as UI;
/** the Slice members G02 uses (index.ts passes itself) */
export interface G02Host {
  R: Renderer; scene: import('three/webgpu').Scene; cam: FollowCam;
  player: Person; people: Record<string, Person>; party: PartyMon[];
  flags: SaveV1['flags']; badges: string[]; money: number;
  busy: boolean; zone: M.Zone; sightOff: number;
  air: { y: number };
  sleep(s: number): Promise<void>;
  say(id: string | null, t: string): Promise<void>;
  who(id: string): Who;
  face(id: string): void;
  run(fn: () => Promise<void>): Promise<void>;
  setZone(z: M.Zone): void;
  arrive(k: string): void;
  save(): boolean;
  emote(at: () => Vector3, glyph: string, foe?: boolean): void;
  walkTo(p: Person, x: number, z: number, speed?: number, stop?: number): Promise<void>;
  trainerBattle(t: TrainerDef, arena?: unknown): Promise<string>;
  fight(kind: 'trainer', foe: { name: string; who?: string; team: PartyMon[]; tier: string; music: string; trainer?: TrainerDef; arena?: unknown }): Promise<string>;
  alive(): boolean;
  give(id: ItemId, n: number): void;
  count(id: ItemId): number;
  addPerson(id: string): Person;
  placeAll(): void;
  ensureT02(): Promise<unknown>;
  warmT02(): Promise<void>;
  folk(k: string, cast: string[]): Promise<void>;
  paceFor(p: Pace, started: boolean, ahead: boolean): Pace;
  warmFrame(label: string): Promise<void>;
}
interface Talkable { id: string; x: number; z: number; r: number; verb: string; label: string; run: () => Promise<void>; y?: number }

/** G02's own people: built with its world, the first time the hall's door is walked through */
export const G02_CAST = ['steward2', 'ada', 'sol', 'iver', 'perrin', 'nell'];
const LIGHTERS = ['ada', 'sol', 'iver'] as const;
const BOSS_MUSIC = 'assets/music/bw2-kanto-gym-leader.mp3';
const G = M.G02;

export class G02Run {
  world?: G02World;
  private P?: Promise<G02World>;
  private warmed = false;
  /** the hall's clock (the lamps, the watch lamp) */
  private t = 0;
  /** each lamplighter's place on its loop (arc length), and whether it is walking back to it after a fight */
  private loop: Record<string, { s: number; back: boolean }> = { ada: { s: 0, back: false }, sol: { s: 0, back: false }, iver: { s: 0, back: false } };
  private seen: Record<string, number> = {};
  /** the float lantern in hand (0-2), or -1 */
  carry = -1;
  /** the float lanterns set on the culvert, drifting to the door: which, how far along (m from the slip), done */
  private drift: { k: number; d: number; done: boolean }[] = [];
  private caught = 0;
  private lamps = M.g02Lamps(0);

  constructor(private h: G02Host) { registerHall(); }

  // ------------------------------------------------------------------ the zone ------------------------------------------------------------------
  /** the hall's world, built ahead (index.ts prefetch()) or the first time its door is walked through (behind the black), then kept;
   *  its people at the door (index.ts folk()) */
  private pace: Pace = { budget: 50 };
  ensure(ahead = false) {
    const pace = this.h.paceFor(this.pace, !!this.P, ahead);
    const world = (this.P ??= buildG02(undefined, pace).then((g) => { this.world = g; return g; }, (e) => { this.P = undefined; throw e; }));
    return ahead ? world : world.then(async (g) => { await this.h.folk('g02', G02_CAST); return g; });
  }
  /** the shutters and the door as the flags have them; the first time, every shader compiled behind the black */
  async warm() {
    this.sync();
    if (this.warmed) return;
    this.warmed = true;
    // (the hand lanterns compile with the rest: shown for the compile)
    for (let k = 0; k < 6; k++) this.world?.lantern(k, this.h.player.x, 1, this.h.player.z - 3, true);
    this.world?.lamps(this.lamps, []);
    await this.h.warmFrame('g02');
  }
  private floated() { return [0, 1, 2].filter((k) => this.h.flags['g02.l' + k]).length; }
  private sync() {
    this.carry = -1; this.drift = [];
    const n = this.floated();
    M.g02Open(n >= 3);
    this.world?.shutters(n, true);
    for (const k of [0, 1, 2]) if (this.h.flags['g02.l' + k]) this.drift.push({ k, d: 1e9, done: true });
  }
  /** in by the Market Hall's door from Lanternfair's square (05 §1.1: entering autosaves) */
  async enter() {
    const h = this.h;
    await ui().fade(1, 0.4);
    try { await this.ensure(); } catch (e) { console.error('[adventure] g02', e); await ui().fade(0, 0.4); ui().toast('The Market Hall could not be built'); return; }
    h.setZone('g02');
    h.arrive('g02@door');
    await this.warm();
    await h.sleep(0.15);
    await ui().fade(0, 0.5);
    h.save();
    if (!h.flags.g02in) { h.flags.g02in = true; await this.stewardIntro(); }
  }
  /** out onto the hall's steps (a lantern in hand goes back on its hook) */
  async exit() {
    const h = this.h;
    await ui().fade(1, 0.4);
    this.carry = -1;
    // (a Continue in the hall has not built Lanternfair yet: it is, behind this black)
    try { await h.ensureT02(); } catch (e) { console.error('[adventure] t02', e); await ui().fade(0, 0.4); ui().toast('Lanternfair could not be built'); return; }
    h.setZone('t02');
    h.arrive('g02@out');
    await h.warmT02();
    await h.sleep(0.15);
    await ui().fade(0, 0.5);
    h.save();
  }

  // ------------------------------------------------------------------ each frame ------------------------------------------------------------------
  /** a lit cell (12 §2.2's sight.lit, 05 §2.2): a lamp's pool (the gallery's three up there, the floor's twelve below), within 4 m of
   *  a lamplighter, or a lantern in hand */
  lit(x: number, z: number, y: number) {
    if (this.carry >= 0) return true;
    const up = y > G.gallery.y - 1;
    for (const l of this.lamps) if ((l.y0 > 1) === up && Math.hypot(x - l.x, z - l.z) < l.r) return true;
    if (!up) for (const id of LIGHTERS) { const p = this.h.people[id]; if (p && !p.hidden && Math.hypot(x - p.x, z - p.z) < 4) return true; }
    return false;
  }
  tick(dt: number, roam: boolean, ready: boolean) {
    const h = this.h, P = h.player, W = this.world;
    if (h.zone !== 'g02' || !W) { this.carry = -1; return; }
    this.t += dt;
    this.lamps = M.g02Lamps(this.t);
    // ---- the lamplighters walk their loops at 1.4 m/s (held while a script runs; after a fight, back to the loop first)
    const V = G.lighterV;
    for (const id of LIGHTERS) {
      const p = h.people[id], L = this.loop[id]; if (!p || p.hidden) continue;
      if (h.busy) { if (!L.back) p.speed = 0; continue; }
      const at = M.loopAt(id, L.s);
      if (L.back) {
        const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz);
        if (d > 0.15) { const k = Math.min(d, V * dt); p.x += (dx / d) * k; p.z += (dz / d) * k; p.speed = V; p.wantYaw = Math.atan2(dx, dz); continue; }
        L.back = false;
      }
      L.s += V * dt;
      const nx = M.loopAt(id, L.s);
      p.x = nx.x; p.z = nx.z; p.speed = V; p.wantYaw = nx.yaw;
    }
    // ---- the lanterns: on their hooks, in hand, drifting down the culvert, gathered at the door; the lamplighters' own
    const glows: { x: number; y: number; z: number; r: number }[] = [];
    const C = G.culvert, cz = (C.z0 + C.z1) / 2, endX = (k: number) => -G.bridge.hw - 0.8 - k * 0.75;
    for (const k of [0, 1, 2]) {
      const hk = G.hooks[k], dr = this.drift.find((q) => q.k === k);
      if (this.carry === k) {
        const y = h.air.y, sx = Math.sin(P.yaw + 0.6) * 0.5, sz = Math.cos(P.yaw + 0.6) * 0.5;
        W.lantern(k, P.x + sx, y + 1.0, P.z + sz, true);
        glows.push({ x: P.x, y, z: P.z, r: 1.7 });
      } else if (dr) {
        if (!dr.done) {
          dr.d += 2.4 * dt;
          if (G.slip.x + dr.d >= endX(k)) { dr.done = true; this.arrived(); }
        }
        const x = dr.done ? endX(k) : G.slip.x + dr.d;
        W.lantern(k, x, C.y + 0.42 + Math.sin(this.t * 1.8 + k) * 0.03, cz + Math.sin(this.t * 0.7 + k * 2) * 0.25, true);
      } else {
        W.lantern(k, hk.x + 0.8, 2.12, hk.z, true);
        glows.push({ x: hk.x + 0.8, y: 0, z: hk.z, r: 1.2 });
      }
    }
    LIGHTERS.forEach((id, i) => {
      const p = h.people[id]; if (!p || p.hidden) { W.lantern(3 + i, 0, 0, 0, false); return; }
      const sw = Math.sin(this.t * 3.1 + i) * 0.04 * Math.min(1, p.speed);
      W.lantern(3 + i, p.x + Math.cos(p.yaw) * 0.42, p.y + 0.95 + sw, p.z - Math.sin(p.yaw) * 0.42, true);
      glows.push({ x: p.x, y: 0, z: p.z, r: 4 });
    });
    W.lamps(this.lamps, glows);
    const wy = M.g02Watch(this.t);
    W.watch(wy);
    if (h.busy || !roam) { for (const id of LIGHTERS) this.seen[id] = 0; return; }
    // ---- out of the south door
    if (P.z > G.hall.z1 - 1.3 && Math.abs(P.x) < 2.2) { void h.run(() => this.exit()); return; }
    if (!ready || h.sightOff > 0) return;
    // ---- the lamplighters' eyes: in the cone and on a lit cell; inside 10 m at once, 10-14 m after 0.25 s
    const y = h.air.y;
    for (const id of LIGHTERS) {
      const t = S.G02_TRAINERS.find((q) => q.who === id)!, p = h.people[id];
      if (!p || p.hidden || h.flags['beat.' + t.id]) continue;
      const dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz);
      let da = Math.atan2(dx, dz) - p.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (d < 14 && Math.abs(da) < (18 * Math.PI) / 180 && Math.abs(y) < 2 && this.lit(P.x, P.z, y)) this.seen[id] = (this.seen[id] ?? 0) + dt; else this.seen[id] = 0;
      if (this.seen[id] > 0 && (d < 10 || this.seen[id] >= 0.25)) { this.seen[id] = 0; void h.run(() => this.spotted(t)); return; }
    }
    // ---- the Bell Gallery: the watch lamp's beam sees what it touches, and a lit cell near it, unless a crate stack is in the way
    if (y > G.gallery.y - 0.6 && M.g02Watched(P.x, P.z, this.t, this.lit(P.x, P.z, y))) void h.run(() => this.galleryCaught());
  }
  /** the armed lamplighters' sight cones (index.ts's SightCones), within `r` m of the walker */
  cones(r = 30) {
    const h = this.h, P = h.player, out: { id: string; x: number; z: number; yaw: number; armed: boolean }[] = [];
    if (h.zone !== 'g02') return out;
    for (const id of LIGHTERS) {
      const t = S.G02_TRAINERS.find((q) => q.who === id)!, p = h.people[id];
      if (!p || p.hidden || Math.hypot(p.x - P.x, p.z - P.z) > r) continue;
      out.push({ id: t.id, x: p.x, z: p.z, yaw: p.yaw, armed: !h.flags['beat.' + t.id] && !h.busy && h.alive() });
    }
    return out;
  }

  // ------------------------------------------------------------------ the Lantern Walk ------------------------------------------------------------------
  /** a lamplighter saw the walker on a lit cell (05 §2.2: spotted means a fight; the lantern stays in hand) */
  private async spotted(t: TrainerDef) {
    const h = this.h, p = h.people[t.who], P = h.player;
    h.emote(() => p.head(new Vector3()), '!', true);
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    P.face(p.x, p.z);
    this.loop[t.who].back = true;
    await h.sleep(0.9);
    await h.walkTo(p, P.x, P.z, 3.2, 2.2);
    await h.trainerBattle(t, hallArena('w'));
  }
  private async talkLighter(t: TrainerDef) {
    const h = this.h;
    h.face(t.who);
    this.loop[t.who].back = true;
    if (h.flags['beat.' + t.id]) { await h.say(t.who, t.lines.after); return; }
    if (!h.alive()) { await h.say(t.who, 'Your partner\u2019s spent. Rest it first. The lamps will keep.'); return; }
    await h.trainerBattle(t, hallArena('w'));
  }
  private async take(k: number) {
    const h = this.h;
    if (this.carry >= 0) { await h.say(null, 'Both hands are full. One lantern at a time.'); return; }
    this.carry = k;
    try { AUDIO.gen('statUp', 0.25); } catch { /* no sound */ }
    ui().toast('Float lantern in hand \u00B7 you are lit', false);
    if (!h.flags['g02.took']) { h.flags['g02.took'] = true; await h.say(null, 'A paper float lantern, its wick burning. Held up like this, every lamplighter in the hall can see you by it.'); }
  }
  private async setOnWater() {
    const h = this.h, k = this.carry;
    if (k < 0) return;
    this.carry = -1;
    h.flags['g02.l' + k] = true;
    this.drift.push({ k, d: 0, done: false });
    try { AUDIO.gen('heal', 0.3); } catch { /* no sound */ }
    const n = this.floated();
    await h.say(null, n < 3 ? `{name} sets the lantern on the water. The culvert carries it toward the keeper\u2019s door. (${n} of 3)` : '{name} sets the last lantern on the water. It drifts away toward the keeper\u2019s door.');
    h.save();
  }
  /** a lantern reached the door: a shutter goes up; with the third, the door is open */
  private arrived() {
    const n = this.drift.filter((d) => d.done).length;
    this.world?.shutters(n);
    try { AUDIO.gen('hit', 0.3); } catch { /* no sound */ }
    if (n >= 3) { M.g02Open(true); ui().toast('The keeper\u2019s door is open', true); }
    else ui().toast(`A shutter lifts \u00B7 ${n} of 3`, true);
  }
  private async galleryCaught() {
    const h = this.h, P = h.player;
    h.emote(() => P.head(new Vector3()), '!', true);
    try { AUDIO.gen('hit', 0.4); } catch { /* no sound */ }
    await h.sleep(0.5);
    await ui().fade(1, 0.3);
    this.carry = -1;
    h.arrive('g02@stair');
    await h.sleep(0.1);
    await ui().fade(0, 0.3);
    if (++this.caught === 3) ui().toast('Bell Gallery: wait in the dark between the lamps, and cross when the beam swings away', false);
  }
  private async ringBell() {
    const h = this.h, B = G.bell;
    h.player.face(B.x, B.z - 0.6);
    this.world?.ring();
    try { AUDIO.gen('statUp', 0.5); } catch { /* no sound */ }
    await h.sleep(0.5);
    if (h.flags['g02.set']) { await h.say(null, 'The bell swings, and its note hangs in the rafters.'); return; }
    h.flags['g02.set'] = true;
    await h.say(null, 'The hall bell rings out over the stalls. Down by the culvert, somebody claps.');
    ui().toast('Walker\u2019s ground earned \u00B7 Lamps up', true);
    await h.say(null, 'Nell will let you choose the ground at her door: her <k>Lamps low</k>, or the walker\u2019s <k>Lamps up</k>, the fog lifted and fewer curtains to hide behind.');
    h.save();
  }

  // ------------------------------------------------------------------ the Steward, the door warden, the keeper ------------------------------------------------------------------
  private async stewardIntro() {
    const h = this.h;
    h.face('steward2');
    await h.say('steward2', 'Welcome to the Market Hall. Nell keeps the mark here; the Lantern Walk keeps the way to her.');
    await h.say('steward2', 'Her lamplighters only see what\u2019s lit: a lamp\u2019s pool, the glow of their own lanterns, or a lantern in your hand. Three float lanterns hang on hooks. Set each on the culvert by the north wall, and it opens one of her door\u2019s three shutters.');
    await h.say('steward2', 'Nell fights with <k>Ghost</k> Pok\u00E9mon. <k>Ghost</k> and <k>Dark</k> moves hit them hard, and <k>Normal</k> and <k>Fighting</k> moves pass straight through them.');
  }
  private async talkSteward() {
    const h = this.h;
    h.face('steward2');
    if (h.badges.includes('g02')) {
      await h.say('steward2', 'The Wick Mark suits you. The lamps will swing for whoever comes next.');
      if (h.count('tm_shadowball')) await h.say('steward2', 'TM30 can be taught from your Bag. It isn\u2019t used up: teach Shadow Ball to every partner that can learn it.');
      await this.lore();
      return;
    }
    if (h.party.some((p) => p.hp <= 0 || p.hp < S.maxHp(p) * 0.5)) { await h.say('steward2', 'Your party\u2019s worn. The Centre\u2019s over the west arm, and the lamps will wait.'); return; }
    await h.say('steward2', 'Watch a lamp swing before you cross its pool. Seven beats, and it comes back.');
    if (!h.flags['g02.set']) await h.say('steward2', 'The hard way\u2019s the Bell Gallery, up the east stair. Ring its bell and Nell lets you pick the ground. Mind the watch lamp: what it lights, it sees.');
  }
  /** 05 §1.5's Keeper's Lore at G02: a Ghost-type member switched between its ability and its hidden one (ABILITY_WORKS) */
  private async lore() {
    const h = this.h, works = (window as unknown as { ABILITY_WORKS?: (a: string) => boolean }).ABILITY_WORKS;
    const rows = h.party.map((p) => ({ p, sp: DEX.species[p.species] })).filter(({ sp }) => sp?.types.includes('Ghost') && sp.abilities?.H && sp.abilities.H !== sp.abilities['0'] && (!works || works(sp.abilities.H)));
    if (!rows.length) { await h.say('steward2', 'Keeper\u2019s Lore is for Ghost types. Bring me one and I\u2019ll show it a thing or two.'); return; }
    const label = (r: (typeof rows)[number]) => { const H = r.sp.abilities.H as string, now = r.p.ability; return `${S.monName(r.p)}: ${now} \u2192 ${now === H ? r.sp.abilities['0'] : H}`; };
    const k = await ui().ask(h.who('steward2'), 'Keeper\u2019s Lore: the Ghost type\u2019s old knack. Shall I teach one of yours?', [...rows.map(label), 'Not now'], { cancel: rows.length });
    const r = rows[k]; if (!r) return;
    const H = r.sp.abilities.H as string;
    r.p.ability = r.p.ability === H ? (r.sp.abilities['0'] as string) : H;
    try { AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    await h.say(null, `${S.monName(r.p)}\u2019s ability is now <k>${r.p.ability}</k>.`);
    h.save();
  }
  private async talkPerrin() {
    const h = this.h, t = S.G02_TRAINERS[3];
    h.face('perrin');
    if (h.flags['beat.' + t.id]) { await h.say('perrin', t.lines.after); return; }
    if (!h.alive()) { await h.say('perrin', 'Not with that partner. The float waits for no one, but Nell will.'); return; }
    await h.trainerBattle(t, hallArena('w'));
  }
  private async talkNell() {
    const h = this.h, N = h.people.nell;
    h.face('nell');
    if (h.badges.includes('g02')) { await h.say('nell', S.NELL.lines.after); return; }
    if (!h.flags['beat.' + S.G02_TRAINERS[3].id]) { await h.say('nell', 'Perrin first, walker. He keeps my door; he\u2019ll want a word.'); return; }
    if (!h.alive()) { await h.say('nell', 'Rest your partner. The lamps will still be low tomorrow.'); return; }
    if (!h.flags.nellMet) {
      h.flags.nellMet = true;
      N.play('command', true);
      await h.say('nell', 'Three lanterns down my culvert, and not a lamplighter the wiser. Or most of them.');
      await h.say('nell', 'A ghost is only a light nobody looked at long enough. Let\u2019s see what my lanterns make of you.');
    }
    const k = await ui().ask(h.who('nell'), 'Ready for my floor? Three of mine against yours.', ['Ready', 'Not yet'], { cancel: 1 });
    if (k !== 0) { await h.say('nell', 'Trim your wicks, then. I\u2019ll be here.'); return; }
    // 05 K4, §1.1 step 6: with the hall bell rung, the walker picks the ground (`g02.walker`); else it is the keeper's
    let ground: 'k' | 'w' = 'k';
    if (h.flags['g02.set']) {
      const g = await ui().ask(h.who('nell'), 'You rang my bell, so the ground\u2019s yours. My lamps low, or the lamps up?', ['Lamps low: Nell\u2019s ground', 'Lamps up: the walker\u2019s ground'], { cancel: 0 });
      ground = g === 1 ? 'w' : 'k'; h.flags['g02.walker'] = ground === 'w';
      await h.say('nell', ground === 'w' ? 'Lamps up, then. My ghosts will have to stand in the light. Fair\u2019s fair.' : 'Lamps low. Brave. My Haunter does like the dark.');
    }
    await h.say('nell', S.NELL.lines.say);
    h.cam.talk(null);
    const r = await h.fight('trainer', { name: 'Keeper Nell', who: 'nell', team: S.teamOf(S.NELL), tier: S.NELL.tier, music: BOSS_MUSIC, trainer: S.NELL, arena: hallArena(ground) });
    if (r !== 'win') return;   // a loss blacked out (05 §8: the lanterns floated and the beaten lamplighters stay so)
    await this.award();
  }
  /** 05 §1.5 / §5: the Wick Mark, TM30 Shadow Ball, the Keeper's Lore, the purse (100 x the ace's level), and 17 F4's Wick Lantern */
  private async award() {
    const h = this.h, t = S.NELL, purse = S.purseOf(t);
    h.flags['beat.' + t.id] = true;
    if (!h.badges.includes('g02')) h.badges.push('g02');
    h.money = Math.min(9999999, h.money + purse);
    h.give('tm_shadowball', 1);
    h.face('nell');
    h.people.nell.play('sad', true);
    await h.say('nell', t.lines.lose);
    try { AUDIO.gen('statUp', 0.6); } catch { /* no sound */ }
    await ui().award({ badge: 'Wick Mark', keeper: 'Nell Wickham', gym: 'G02 Market Hall', type: 'Ghost', tm: 'TM30 Shadow Ball', lore: 'Keeper\u2019s Lore: Ghost', purse, count: h.badges.length });
    h.face('nell');
    h.people.nell.play('yes', true);
    await h.say('nell', 'The Wick Mark. I cut the first one from a lantern\u2019s brass. Keep it out of the rain.');
    await h.say('nell', 'And this. Shadow Ball: a light that hits like a stone. Teach it from your Bag.');
    if (!h.count('k_lamp')) { h.give('k_lamp', 1); await h.say(null, '{name} received the <k>Wick Lantern</k>! Nell hoods it so it shows no light until it\u2019s wanted.'); }
    h.save();
    ui().toast('Saved', true);
    // Nell sees the walker out onto the hall's steps
    await this.exit();
  }

  // ------------------------------------------------------------------ talkables ------------------------------------------------------------------
  talkables(out: Talkable[]) {
    const h = this.h, P = h.people, person = (id: string, run: () => Promise<void>, verb = 'Talk', r = 3.2) => { const p = P[id]; if (p && !p.hidden && p.zone === 'g02') out.push({ id, x: p.x, z: p.z, r, verb, label: S.CAST[id].name, run }); };
    person('steward2', () => this.talkSteward());
    for (const t of S.G02_TRAINERS.slice(0, 3)) person(t.who, () => this.talkLighter(t), h.flags['beat.' + t.id] ? 'Talk' : 'Battle');
    person('perrin', () => this.talkPerrin(), h.flags['beat.' + S.G02_TRAINERS[3].id] ? 'Talk' : 'Battle');
    if (G.open) person('nell', () => this.talkNell(), h.badges.includes('g02') ? 'Talk' : 'Battle', 3.6);
    // the hooks, the slip, the door out, the shutters, the bell up on the gallery
    G.hooks.forEach((hk, k) => { if (!h.flags['g02.l' + k] && this.carry !== k) out.push({ id: 'hook' + k, x: hk.x + 0.8, z: hk.z, r: 2.2, verb: 'Take', label: 'Float lantern', run: () => this.take(k) }); });
    if (this.carry >= 0) out.push({ id: 'slip', x: G.slip.x, z: G.slip.z, r: 2.6, verb: 'Set', label: 'Lantern on the water', run: () => this.setOnWater() });
    else out.push({ id: 'slip', x: G.slip.x, z: G.slip.z, r: 2.2, verb: 'Look', label: 'The culvert', run: () => h.say(null, `The culvert runs east under the north wall to the keeper\u2019s door. A painted post: <k>LANTERNS HERE.</k> ${this.floated()} of 3 floated.`) });
    if (!G.open) out.push({ id: 'shutters', x: 0, z: G.culvert.z1 - 0.6, r: 2.6, verb: 'Look', label: 'Keeper\u2019s door', run: () => h.say(null, `The keeper\u2019s door, behind three wooden shutters. ${this.floated()} of them lifted. Lantern light shows through the cracks.`) });
    const D = G.hall;
    out.push({ id: 'g02-door', x: 0, z: D.z1 - 1.6, r: 2.4, verb: 'Leave', label: 'Lanternfair', run: () => this.exit() });
    const B = G.bell;
    out.push({ id: 'hall-bell', x: B.x, z: B.z + 0.4, r: 2.4, y: G.gallery.y, verb: 'Ring', label: 'Hall bell', run: () => this.ringBell() });
    return out;
  }
}
