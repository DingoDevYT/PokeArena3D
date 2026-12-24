import { Group, Scene, Vector3 } from 'three/webgpu';
import type { Renderer } from '../engine/renderer';
import type { Battle3D } from '../battle/battle3d';
import { Input, pollLook } from '../game/input';
import { LENS } from '../world/lens';
import { setPushers } from '../world/wind';
import { savedLook } from '../battle/trainer';
import { buildWorld, type SliceWorld } from './world';
import { FollowCam } from './camera';
import { Follower, Mon, Person, presetLook } from './actors';
import * as M from './map';
import * as S from './story';
import type { PartyMon, SaveV1 } from './story';

/* Adventure mode, vertical slice (docs/adventure/README.md §5, cut to one town and one route): Brambleford and Wend Meadows in 3D on
   the battle's renderer, post chain and light rig; the player's own trainer walking with a follow camera; the townsfolk to talk
   to; the Partner Pen at Kingpost; tall grass that starts a wild fight and a route trainer who spots you, both in the real-time
   battle (cfg, startBattle, R3D.load / attach and the BattleScene, through public/ui/adventure.js); the party's HP carried in and
   out of every fight, a heal point, a blackout, and a save in localStorage.
   This module is the world and the story; public/ui/adventure.js is the AdventureScene (the classic scene core.js runs) and every
   2D piece of UI, drawn with the Z-A kit. They talk through R3D.adventure (this object, once loaded) and window.ADVUI. */

type Who = { name: string; short: string; plate?: string } | null;
type FightResult = 'win' | 'lose' | 'run' | 'caught';
interface UI {
  say(who: Who, text: string): Promise<void>;
  ask(who: Who, text: string, options: string[], o?: { card?: unknown; cancel?: number }): Promise<number>;
  name(title: string, value: string): Promise<string | null>;
  banner(title: string, sub?: string): void;
  toast(text: string, ok?: boolean): void;
  fade(to: number, secs: number): Promise<void>;
  fight(cfg: unknown, meta: unknown): Promise<FightResult>;
}
const ui = () => window.ADVUI as UI;
const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
/** script time: resolved by the frame loop (Slice.update), so a script waits on frames, not the wall clock */
const timers: { t: number; res: () => void }[] = [];
const sleep = (s: number) => new Promise<void>((res) => timers.push({ t: s, res }));

interface Talkable { id: string; x: number; z: number; r: number; verb: string; label: string; run: () => Promise<void> }
interface Emote { at: () => Vector3; glyph: string; t0: number; foe?: boolean; life: number }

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
  follower!: Follower;
  party: PartyMon[] = [];
  flags: SaveV1['flags'] = {};
  name = 'You';
  steps = 0;
  emotes: Emote[] = [];
  place = '';
  prompt: Talkable | null = null;
  private vel = { x: 0, z: 0 };
  private grassAcc = 0;
  private grace = 0;
  private titleT = 0;
  private loading?: Promise<void>;
  private root = new Group();
  private tmpV = new Vector3();
  private talkKey = false;
  private caught: PartyMon | null = null;
  /** level-ups from the last fight, said once the walk is back */
  private levelUps: string[] = [];
  private frameN = 0;

  constructor(private R: Renderer, private battle: Battle3D) {
    this.scene.add(this.root);
  }

  // ------------------------------------------------------------------ loading ------------------------------------------------------------------
  load() {
    return (this.loading ??= this.build().catch((e) => { this.state = 'failed'; console.error('[adventure] load', e); throw e; }));
  }
  private async build() {
    this.state = 'loading';
    const w = await buildWorld((f) => { this.progress = f * 0.6; });
    this.world = w;
    // the shared light rig and fog come into this scene (the battle takes them back for its fights)
    w.view.show(this.scene);
    this.player = new Person(savedLook(), this.root, 'you');
    for (const [id, c] of Object.entries(S.CAST)) {
      const p = new Person(presetLook(c.preset, c.dye), this.root, id);
      p.rest = c.rest ?? 'idle';
      const s = M.SPOTS[id];
      if (s) p.at(s.x, s.z, s.yaw);
      this.people[id] = p;
    }
    this.pen = M.PARTNERS.map((id, i) => { const s = M.partnerSpot(i); return new Mon(id, this.root).at(s.x, s.z, s.yaw); });
    this.slowbro = new Mon('slowbro', this.root).at(M.SPOTS.slowbro.x, M.SPOTS.slowbro.z, M.SPOTS.slowbro.yaw);
    this.slowbro.pose = 'Sleep';
    this.follower = new Follower(this.root);
    let n = 0;
    const all = [this.player.load(), ...Object.values(this.people).map((p) => p.load()), ...this.pen.map((m) => m!.load()), this.slowbro.load()];
    await Promise.all(all.map((p) => p.catch(() => null).then(() => { this.progress = 0.6 + 0.3 * (++n / all.length); })));
    // every body and the ground compiled now, behind the title, so walking in builds nothing
    const s0 = M.SPOTS.start;
    this.player.at(s0.x, s0.z, s0.yaw);
    this.tickActors(0);
    this.cam.behind(s0.yaw); this.cam.update(0, s0.x, M.standY(s0.x, s0.z), s0.z, null);
    try { await this.R.renderer.compileAsync(this.scene, this.cam.cam); } catch { /* compiles on first draw */ }
    for (const a of [0, 1.6, 3.2, 4.7]) { this.cam.behind(a); this.cam.update(0, -4, 0, 80, null); this.render(); await wait(0.03); }
    // the townsfolk's see-through twins (a person at the lens fades), built now rather than the first time one is passed
    for (const p of Object.values(this.people)) p.fade(0.5);
    this.render(); await wait(0.03);
    for (const p of Object.values(this.people)) p.fade(1);
    this.progress = 1;
    this.state = 'ready';
  }

  // ------------------------------------------------------------------ the journey ------------------------------------------------------------------
  /** New Journey: a fresh party-less walker at the mill */
  newGame(name: string) {
    this.name = name || 'You';
    this.party = []; this.flags = {}; this.steps = 0;
    this.resetWorld();
    const s = M.SPOTS.start; this.player.at(s.x, s.z, s.yaw); this.cam.behind(s.yaw);
    this.mode = 'world';
    this.run(() => this.intro());
  }
  /** Continue: the saved walker, party and flags */
  continue(): boolean {
    const s = S.readSave();
    if (!s) return false;
    this.name = s.name || 'You';
    this.party = s.party.map((p) => ({ ...p, hp: Math.max(0, Math.min(S.maxHp(p), Math.round(p.hp))) }));
    this.flags = { ...s.flags }; this.steps = s.steps | 0;
    this.resetWorld();
    const p = M.moveWalker({ x: s.pos.x, z: s.pos.z }, 0, 0, 0.4);
    this.player.at(p.x, p.z, s.pos.yaw); this.cam.behind(s.pos.yaw);
    this.follower.mon?.at(p.x - Math.sin(s.pos.yaw) * 2, p.z - Math.cos(s.pos.yaw) * 2);
    this.mode = 'world';
    this.place = '';
    return true;
  }
  /** the pen and the follower as the flags say */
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
    this.emotes = []; this.busy = false; this.grace = S.ENCOUNTER.grace;
  }
  save(): boolean {
    if (this.mode !== 'world') return false;
    S.writeSave({ v: 1, t: Date.now(), name: this.name, pos: { x: this.player.x, z: this.player.z, yaw: this.player.yaw }, party: this.party.map((p) => ({ ...p })), flags: { ...this.flags }, steps: this.steps });
    return true;
  }
  /** the save the title offers to continue (null: none) */
  saveInfo() { const s = S.readSave(); return s ? { name: s.name, t: s.t, place: M.placeAt(s.pos.x, s.pos.z).name, party: s.party.map((p) => ({ species: p.species, level: p.level })) } : null; }

  /** run a script with the walker held; one at a time */
  private async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true; this.vel.x = this.vel.z = 0; this.player.speed = 0;
    try { await fn(); } catch (e) { console.error('[adventure] script', e); }
    finally { this.busy = false; this.cam.talk(null); for (const p of Object.values(this.people)) p.wantYaw = null; this.restFacing(); }
  }
  private restFacing() { for (const [id, p] of Object.entries(this.people)) { const s = M.SPOTS[id]; if (s && p.x === s.x && p.z === s.z) p.wantYaw = s.yaw; } }
  private who(id: string): Who { const c = S.CAST[id]; return c ? { name: c.name, short: c.short, plate: 'chip' } : null; }
  /** turn the two to each other and frame them */
  private face(id: string) {
    const p = this.people[id]; if (!p) return;
    p.face(this.player.x, this.player.z); this.player.face(p.x, p.z);
    this.cam.talk(this.tmpV.set(this.player.x, this.player.y, this.player.z), new Vector3(p.x, p.y, p.z));
  }
  private say = (id: string | null, t: string) => ui().say(id ? this.who(id) : null, t.replace(/\{name\}/g, this.name).replace(/\{partner\}/g, this.party[0] ? S.monName(this.party[0]) : 'your partner'));
  private emote(at: () => Vector3, glyph: string, foe = false) { this.emotes.push({ at, glyph, t0: performance.now(), foe, life: 1.3 }); }

  // ---- S01: Edda at the mill
  private async intro() {
    await ui().fade(0, 0.8);
    ui().banner('Brambleford', 'Ringing Day');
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
    await this.say('edda', 'So that\u2019s your partner. Bring {partner} home for supper now and then.');
    if (this.party.some((p) => p.hp < S.maxHp(p))) { await this.say('edda', 'Sit a minute. Kettle\u2019s on.'); await this.heal(); }
  }
  private async talkWynn() {
    this.face('wynn');
    if (!this.flags.wynn) {
      await this.say('wynn', 'Ringing Day again. Last year mine ended with my Doduo halfway to the sea.');
      await this.say('wynn', 'There\u2019s people paying coin for ring-folk who don\u2019t need a road. <k>Stakehold</k>, they call it.');
      await this.say('wynn', 'Don\u2019t look at me like that. I\u2019m only saying.');
      this.flags.wynn = true;
    } else await this.say('wynn', this.flags.partner ? 'A partner, then. Good for you. Really.' : 'Go on, then. Kingpost\u2019s that way, up the river.');
  }
  private async talkHob() {
    this.face('hob');
    this.people.hob.play('command', true);
    await this.say('hob', 'Ring first, then my barn. Chaff before grain, walker.');
    await this.say('hob', 'The <k>Threshing Barn</k> opens to walkers who\u2019ve rung at the Old Ring. That\u2019s not today.');
  }
  private async talkNurse() {
    this.face('nurse');
    if (!this.party.length) { await this.say('nurse', 'Welcome to the Brambleford Centre. Come back once you\u2019ve a partner to look after.'); return; }
    const k = await ui().ask(this.who('nurse'), 'Welcome to the Brambleford Centre. Shall I look after your Pok\u00E9mon?', ['Yes, please', 'No, thanks'], { cancel: 1 });
    if (k !== 0) { await this.say('nurse', 'Mind how you go.'); return; }
    await this.heal();
    this.people.nurse.play('yes', true);
    await this.say('nurse', 'Your Pok\u00E9mon are fighting fit. Come back any time.');
  }
  private async heal() {
    await ui().fade(1, 0.35);
    for (const p of this.party) p.hp = S.maxHp(p);
    try { AUDIO.gen('heal', 0.6); } catch { /* no sound */ }
    await sleep(0.5);
    await ui().fade(0, 0.35);
    this.save();
    ui().toast('Party healed \u00B7 Saved', true);
  }
  // ---- S04: Kingpost and the Partner Pen
  private async talkTamsin() {
    this.face('tamsin');
    if (!this.flags.partner) {
      if (!this.flags.tamsin) {
        await this.say('tamsin', 'Ring Log, entry one: new walker, one partner, no sense of direction yet. Noted.');
        await this.say('tamsin', 'The Wardens lend partners to walkers on their Ringing Day. The pen\u2019s just there.');
        this.flags.tamsin = true;
      }
      await this.say('tamsin', 'Walk up to one and say hello. Take your time. They\u2019re choosing you too.');
      return;
    }
    if (this.party.some((p) => p.hp < S.maxHp(p))) {
      await this.say('tamsin', 'Hold still. Warden\u2019s kit.');
      await this.heal();
    }
    await this.say('tamsin', this.flags.ivy ? 'Kingpost stays barred till you\u2019ve earned a keeper\u2019s mark. No ring, no road.' : 'Greenwalker Ivy\u2019s on the lane south of here, spoiling for a battle. Noted.');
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
    this.party = [set];
    this.pen[i] = null;
    this.follower.adopt(m);
    this.flags.partner = true;
    m.roar();
    await this.say(null, `${S.monName(set)} joined {name}!`);
    // Tamsin's word on the way out
    this.face('tamsin');
    await this.say('tamsin', 'A fine pair. Noted.');
    await this.say('tamsin', 'Wend Meadows is thick with wild Pok\u00E9mon in the long grass. Your partner fights; you answer for it.');
    await this.say('tamsin', 'If {partner} gets hurt, the Centre in Brambleford will patch you both up. Or come and find me.');
    this.grace = S.ENCOUNTER.grace;
    this.save();
    ui().toast('Saved', true);
  }

  // ---- fights
  private arena(name: string) {
    const a = ARENAS.find((x) => x.id === 'grove') ?? ARENAS[0];
    return { ...a, name };
  }
  /** a fight in the real-time battle: the party in order, healthy members first; HP and fainting carried in and out */
  private async fight(kind: 'wild' | 'trainer', foe: { name: string; preset?: string; team: PartyMon[]; tier: string }) {
    const idx = this.party.map((_, i) => i), order = [...idx.filter((i) => this.party[i].hp > 0), ...idx.filter((i) => this.party[i].hp <= 0)];
    if (!this.party.some((p) => p.hp > 0)) return 'lose' as const;
    const team = order.map((i) => S.simSet(this.party[i]));
    const cfg = {
      arena: this.arena(M.placeAt(this.player.x, this.player.z).name), weather: '',
      player: { name: this.name, avatar: safe(() => profileAvatar(), ''), sprite: safe(() => avatarSprite(profileAvatar()), ''), team },
      cpu: { name: foe.name, cpu: true, tier: foe.tier, team: foe.team.map(S.simSet) },
      music: '',
    };
    window.ADV_TRAINERS = { you: 'custom', foe: foe.preset ? 'lgpe:' + foe.preset : '' };
    // the battle's arena takes the light rig back for its warm-up; this scene isn't drawn until the fight is over
    this.battle.arena?.show(this.battle.scene);
    this.away = true;
    let res = 'lose' as FightResult;
    try {
      res = await ui().fight(cfg, {
        kind, foe: foe.name, canCatch: kind === 'wild' && this.party.length < 6,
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
      // a win pays EXP to every member still standing
      if (res === 'win' && b) {
        for (const p of this.party) {
          if (p.hp <= 0) continue;
          const n = foe.team.reduce((s, f) => s + S.expFor(f, p.level, kind === 'trainer'), 0), up = S.gainExp(p, n);
          if (up) this.levelUps.push(`${S.monName(p)} grew to Lv ${p.level}!`);
        }
      }
      // a catch (10, in miniature): the wild one joins with the HP it had left
      if (res === 'caught' && b && foe.team[0]) {
        const w = b.sides[1].team[0], p = { ...foe.team[0], hp: Math.max(1, Math.round(w.hp)) };
        this.party.push(p);
        this.caught = p;
      }
    } finally {
      window.ADV_TRAINERS = null;
      this.away = false;
      this.world?.view.show(this.scene);
      this.grace = S.ENCOUNTER.grace;
    }
    if (res === 'lose' || this.party.every((p) => p.hp <= 0)) { this.levelUps = []; await this.blackout(); return 'lose' as const; }
    for (const s of this.levelUps.splice(0)) await this.say(null, s);
    this.save();
    return res;
  }
  private async wild() {
    const w = S.rollWild(), sp = DEX.species[w.species];
    try { AUDIO.cry(w.species, 0.6); } catch { /* no sound */ }
    const r = await this.fight('wild', { name: `Wild ${sp.name}`, team: [S.setFor(w.species, w.level, (Math.random() * 5) | 0)], tier: 'easy' });
    if (r === 'win') ui().toast(`The wild ${sp.name} was defeated`, true);
    else if (r === 'run') ui().toast('Got away safely');
    else if (r === 'caught' && this.caught) {
      const p = this.caught; this.caught = null;
      await this.say(null, `Gotcha! ${sp.name} was caught! It joins {name}\u2019s party with ${p.hp} HP.`);
      this.save();
      ui().toast('Saved', true);
    }
  }
  // ---- Greenwalker Ivy spots you (12 §2: sight 10 m along her facing) and walks up
  private async ivySpots() {
    const p = this.people.ivy;
    this.emote(() => p.head(new Vector3()), '!', true);
    try { AUDIO.gen && AUDIO.gen('statUp', 0.4); } catch { /* no sound */ }
    this.player.face(p.x, p.z);
    await sleep(0.9);
    // she walks to 2 m from the walker
    while (Math.hypot(this.player.x - p.x, this.player.z - p.z) > 2.4) {
      const dx = this.player.x - p.x, dz = this.player.z - p.z, d = Math.hypot(dx, dz);
      p.x += (dx / d) * 0.075; p.z += (dz / d) * 0.075; p.speed = 4.5; p.face(this.player.x, this.player.z);
      await sleep(1 / 60);
    }
    p.speed = 0;
    await this.ivyBattle();
  }
  private async ivyBattle() {
    this.face('ivy');
    await this.say('ivy', 'You\u2019ve got a partner! Then you\u2019ve got a battle. Greenwalkers never walk past one.');
    const team = S.IVY.team.map(([id, lv], k) => S.setFor(id, lv, k + 2));
    const r = await this.fight('trainer', { name: 'Ivy', preset: S.CAST.ivy.preset, team, tier: S.IVY.tier });
    if (r !== 'win') return;
    this.flags.ivy = true;
    this.face('ivy');
    this.people.ivy.play('sad', true);
    await this.say('ivy', 'Aw, bramble-bothered! You\u2019re good. Better than me, anyway.');
    await this.say('ivy', 'Rest your partner at the Centre before the next one. The long grass bites back.');
    this.save();
    ui().toast('Saved', true);
  }
  private async blackout() {
    await ui().fade(1, 0.5);
    const s = M.SPOTS.blackout;
    for (const p of this.party) p.hp = S.maxHp(p);
    this.player.at(s.x, s.z, s.yaw); this.cam.behind(s.yaw);
    this.follower.mon?.at(s.x + 1.2, s.z + 1.5);
    this.vel.x = this.vel.z = 0;
    this.save();
    await sleep(0.4);
    await ui().fade(0, 0.6);
    this.face('nurse');
    await this.say(null, '{name} hurried back to the Centre, shielding {partner} the whole way.');
    await this.say('nurse', 'There now, all patched up. Don\u2019t push your partner past what it can take.');
  }

  /** everything the walker can talk to or use, this frame */
  private talkables(): Talkable[] {
    const P = this.people, out: Talkable[] = [];
    const person = (id: string, run: () => Promise<void>) => { const p = P[id]; if (p) out.push({ id, x: p.x, z: p.z, r: 3.2, verb: 'Talk', label: S.CAST[id].name, run }); };
    person('edda', () => this.talkEdda());
    person('wynn', () => this.talkWynn());
    person('hob', () => this.talkHob());
    person('nurse', () => this.talkNurse());
    person('tamsin', () => this.talkTamsin());
    person('ivy', () => (this.flags.partner && !this.flags.ivy ? this.ivyBattle() : (this.face('ivy'), this.say('ivy', this.flags.ivy ? 'Next time I\u2019ll have a Pok\u00E9mon that bites back. You\u2019ll see.' : 'No partner? No battle. Greenwalker rules.'))));
    this.pen.forEach((m, i) => { if (m) out.push({ id: 'pen' + i, x: m.x, z: m.z, r: 3.2, verb: 'Choose', label: DEX.species[m.id]?.name ?? m.id, run: () => (this.flags.partner ? this.say(null, `${DEX.species[m.id]?.name} is waiting for another walker.`) : this.pickPartner(i)) }); });
    for (const s of M.SIGNS) out.push({ id: 'sign:' + s.title, x: s.x, z: s.z, r: 2.2, verb: 'Read', label: s.title, run: () => this.say(null, s.text) });
    if (this.slowbro) out.push({ id: 'slowbro', x: this.slowbro.x, z: this.slowbro.z, r: 2.6, verb: 'Look', label: 'Slowbro', run: () => this.say(null, 'Edda\u2019s Slowbro is snoring in the sun. It doesn\u2019t look like it\u2019ll move today.') });
    return out;
  }

  // ------------------------------------------------------------------ the frame ------------------------------------------------------------------
  /** PRE_UPDATE while the adventure is on screen (in place of the battle's): look input and the cursor */
  preUpdate(dt: number) {
    this.battle.idle++;   // the battle is off screen: its loads may warm all round
    pollLook();
    const roam = this.mode === 'world' && !this.busy && !this.away && !window.ADVUI?.open;
    Input.wantPointerLock = roam;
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
    // ---- the walker
    const P = this.player;
    let wantX = 0, wantZ = 0, maxV = 0;
    if (roam) {
      const mx = INPUT.mx, my = INPUT.my, mag = Math.min(1, Math.hypot(mx, my));
      if (mag > 0.05) {
        const mv = this.cam.moveVec(mx, my), l = Math.hypot(mv.x, mv.z) || 1;
        const sprint = !!(KEYS.ShiftLeft || KEYS.ShiftRight || INPUT.held('B'));
        maxV = INPUT.usingPad && mag < 0.5 ? 1.6 : sprint ? 6.5 : 4.5;
        wantX = (mv.x / l) * maxV * (INPUT.usingPad ? Math.max(0.35, mag) : 1); wantZ = (mv.z / l) * maxV * (INPUT.usingPad ? Math.max(0.35, mag) : 1);
      }
    }
    const acc = Math.hypot(wantX, wantZ) > Math.hypot(this.vel.x, this.vel.z) ? 12 : 16;
    this.vel.x += (wantX - this.vel.x) * Math.min(1, dt * acc); this.vel.z += (wantZ - this.vel.z) * Math.min(1, dt * acc);
    const solids = this.solidPeople();
    const before = { x: P.x, z: P.z }, p = M.moveWalker({ x: P.x, z: P.z }, this.vel.x * dt, this.vel.z * dt, 0.42, solids);
    const moved = Math.hypot(p.x - before.x, p.z - before.z);
    P.x = p.x; P.z = p.z;
    P.speed = dt > 0 ? moved / dt : 0;
    if (Math.hypot(this.vel.x, this.vel.z) > 0.3) P.wantYaw = Math.atan2(this.vel.x, this.vel.z);
    this.steps += moved;
    // ---- the rest of the world
    this.tickActors(dt);
    // ---- tall grass: wild Pokemon, once there's a partner to fight them
    if (roam && this.flags.partner && moved > 0 && M.inGrass(P.x, P.z) && this.party.some((m) => m.hp > 0)) {
      this.grassAcc += moved;
      while (this.grassAcc >= 1) {
        this.grassAcc -= 1;
        if (this.grace > 0) { this.grace--; continue; }
        if (Math.random() < S.ENCOUNTER.perMetre) { this.grassAcc = 0; void this.run(() => this.wild()); break; }
      }
    }
    // ---- Greenwalker Ivy's sight line
    const ivy = this.people.ivy;
    if (roam && ivy && this.flags.partner && !this.flags.ivy && this.party.some((m) => m.hp > 0)) {
      const dx = P.x - ivy.x, dz = P.z - ivy.z, d = Math.hypot(dx, dz), fx = Math.sin(ivy.yaw), fz = Math.cos(ivy.yaw);
      if (d < S.IVY.sight && (dx * fx + dz * fz) / (d || 1) > 0.72) void this.run(() => this.ivySpots());
    }
    // ---- what a press would talk to: the nearest in reach, in front of the walker
    this.prompt = null;
    if (roam) {
      let best = Infinity;
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      for (const t of this.talkables()) {
        const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz);
        if (d > t.r || (d > 0.8 && (dx * fx + dz * fz) / d < 0.2)) continue;
        if (d < best) { best = d; this.prompt = t; }
      }
      const hit = INPUT.hit('OK') || (!INPUT.usingPad && INPUT.hit('M4'));
      if (hit && this.prompt && !this.talkKey) { const t = this.prompt; void this.run(t.run); }
      this.talkKey = false;
    }
    // ---- the place
    const pl = M.placeAt(P.x, P.z).name;
    if (pl !== this.place) { if (!this.busy) ui().banner(pl, pl === 'Brambleford' ? 'Mill town on the Wend' : pl === 'Kingpost Bridge' ? 'Warden gatehouse' : 'Route 1 \u00B7 Willow water meadows'); this.place = pl; }
    // ---- the camera
    const moving = P.speed > 0.8 ? Math.atan2(this.vel.x, this.vel.z) : null;
    this.cam.update(dt, P.x, P.y, P.z, moving);
    this.emotes = this.emotes.filter((e) => performance.now() - e.t0 < e.life * 1000);
  }
  /** people, the pen's partners and Slowbro block the walker */
  private solidPeople(): M.Circle[] {
    const out: M.Circle[] = [];
    for (const p of Object.values(this.people)) out.push({ x: p.x, z: p.z, r: 0.45 });
    for (const m of this.pen) if (m) out.push({ x: m.x, z: m.z, r: Math.max(0.4, m.model?.radius ?? 0.5) });
    if (this.slowbro) out.push({ x: this.slowbro.x, z: this.slowbro.z, r: 0.9 });
    return out;
  }
  private tickActors(dt: number) {
    this.world?.tick(dt);
    this.player?.update(dt);
    // people and Pokemon far from the walker animate at a sixth of the rate (their clips, faces and bones cost main-thread time)
    const n = ++this.frameN, P = this.player, near = (a: { x: number; z: number }) => !P || this.mode !== 'world' || Math.hypot(a.x - P.x, a.z - P.z) < 55;
    const tick = (a: { x: number; z: number; update(dt: number): void }, k: number) => { if (near(a)) a.update(dt); else if ((n + k) % 6 === 0) a.update(dt * 6); };
    Object.values(this.people).forEach((p, k) => tick(p, k));
    this.pen.forEach((m, k) => { if (m) tick(m, k + 3); });
    if (this.slowbro) tick(this.slowbro, 5);
    if (this.player) this.follower?.update(dt, this.player.x, this.player.z, [...Object.values(this.people).map((p) => ({ x: p.x, z: p.z, r: 0.45 }))]);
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
    const w = this.world; if (!w) return;
    const P = this.player, c = this.cam.cam;
    // the sun's shadow box follows the walker (lights() kept it 64 m across)
    const sun = w.view.sun, fx = P?.x ?? -4, fz = P?.z ?? 76;
    sun.position.set(fx - 0.55 * 80, 0.92 * 80, fz + 0.38 * 80); sun.target.position.set(fx, 0, fz); sun.target.updateMatrixWorld();
    // the kit's per-frame hooks (the wind's parting grass); the walker and the lead part the tall grass
    const fake = { sides: [], rocks: [], soakT: 0, field: { weather: '' } } as unknown as Battle;
    for (const f of w.w.tick) f(1 / 60, fake, c.position, this.tmpV.set(fx, 0, fz));
    // a townsperson at the lens fades out (nobody stands inside the camera)
    if (this.mode === 'world') for (const p of Object.values(this.people)) {
      const y = Math.min(Math.max(c.position.y, p.y), p.y + p.height), d = Math.hypot(p.x - c.position.x, y - c.position.y, p.z - c.position.z);
      p.fade(d < 1.5 ? 0 : d < 2.6 ? (d - 1.5) / 1.1 : 1);
    }
    const fm = this.follower?.mon;
    setPushers(P ? [{ x: P.x, z: P.z, radius: 1.3 }, ...(fm ? [{ x: fm.x, z: fm.z, radius: 1.1 }] : [])] : []);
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
    if (bl) { bl.strength.value = 0.35; bl.threshold.value = 0.86; }
    v.use(this.scene, c);
    try { v.render(); } finally { v.use(); if (bl && keep) { bl.strength.value = keep[0]; bl.threshold.value = keep[1]; } }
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
    };
  }
  /** the title hands over: the walk begins (New Journey) or resumes (Continue) */
  get ready() { return this.state === 'ready'; }
  /** back to the title (Quit): the walker stops */
  toTitle() { this.mode = 'title'; this.busy = false; this.prompt = null; LENS.on.value = 0; }
  /** a talk key pressed to close a menu must not also talk this frame */
  swallowTalk() { this.talkKey = true; }
}

function safe<T>(f: () => T, d: T): T { try { return f() ?? d; } catch { return d; } }

export function createAdventure(R: Renderer, battle: Battle3D) { return new Slice(R, battle); }
