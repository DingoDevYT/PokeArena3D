/* The music and battle-cue director (docs/improve/PLAN.md AU2; audio-audit §4.3, §5.2-5.4, §6; game-feel 4.4, 4.11, 4.12, 4.14,
   4.16). install.ts ticks it once a frame after PRE_UPDATE (so the test harness's stepped frames run it too); it allocates
   nothing per frame and costs well under 0.05 ms (AUDIO.debug.director has the measured cost).

   Everything it reads is state both screens of an online match share: B.paused, B.mega, the juice log B.jx (by its n), B.ko,
   B.over, B.countdown, B.field, B.beams, B.sides' HP and act (netsync's snapshot carries each). Everything it plays is local
   (install.ts's sound(), never forwarded and never marking the guest's dedupe), so host and guest each hear one copy. Only two
   inputs are a screen's own: the lock-on (that player's camera) and the low-HP heartbeat (that player's Pokemon, juice.beat).

   - Ducks (audit §4.3), summed in dB under the lowest low-pass, one commit a frame: the countdown -3 (opening over 0.4 s at
     GO!), the pause -8 under 1.2 kHz (200 ms in, 300 ms out; Settings and Controls opened from the pause keep it), the Mega
     cinematic -12, a clash starting -6 (20 / 400 / 500 ms), a tier-4 or charged hit -6 (20 / 80 / 300 ms), a cry sounding -3,
     -1.5 dB per busy hit or move voice (at most -4), a mid-match KO -4.4 for 0.6 s (G2's beat), the final KO -10 under 700 Hz
     held into B.over's fade (0.6 s to silence), your Pokemon under 25% HP -4 under 2.2 kHz.
   - Music flow: Setup -> Loading takes the menu track out over 0.6 s (music.ts play() does the scene crossfades); at B.over the
     fade, the stinger at +0.35 s (a synth victory or defeat), the fight's track held at +0.8 s, and at +3.5 s the results bed
     (the menu track at -6 dB, in over 2 s; Setup brings it up to full, a Rematch takes it out and the fight's track restarts).
     A Restart from the pause starts the track from its top too.
   - Battle cues (audit §6, game-feel): the clash start (_hitSuper at 0.75 + Clank + a thump), its drone (synth.ts Drone) and
     win (Shatter + Tower Quake + a thump); your charge's riser and the foe's wind-up (DUN_Charge at the foe); a near miss
     (Twinkle at 1.4); weather and terrain starts that no move made (that move's sound); the lock-on blips; the hit-confirm
     tick for your hits (a second note a crit, three a KO, +2 semitones super effective); crossing 25% HP (Suspense, then the
     heartbeat on juice.beat); the weather beds; the arena's ambience every 5-12 s (never the same twice running, silent in the
     pause and the cinematics).
   - M mutes in a fight or its pause (a toast says so), never while a text field has the keys; a hidden tab suspends the
     context while OPTS.muteBg (default on).
   - [ask] answered with the PLAN's defaults: attack shouts keep the 2D game's frequency (the sim decides); no pinch music. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Battle3D } from '../battle/battle3d';
import { ac, bus, db, duckSet, duckCommit, setMuted, muted } from './engine';
import * as music from './music';
import { busy, type Voice } from './voices';
import { V, CUE_SFX } from './hooks';
import { Drone, Riser, WeatherBed, heartbeat, victory, defeat, noise } from './synth';

type Play = (src: string, vol: number, rate: number, x?: number, o?: { cat?: 'hits' | 'moves' | 'status' | 'cry' | 'ui' | 'amb' | 'stinger'; prio?: number; at?: number; pan?: number }) => Voice | null;

/** the director's own sound files (pinned with the cue sounds) */
const S = {
  suspense: 'assets/sfx/_UNK_DUN_Suspense.ogg', charge: 'assets/sfx/DUN_Charge.ogg', clank: 'assets/sfx/_UNK_DUN_Clank.ogg',
  shatter: 'assets/sfx/_UNK_DUN_Shatter_2.ogg', quake: CUE_SFX.quake, twinkle: CUE_SFX.twinkle,
};
export const DIR_SFX = Object.values(S);
/** game-feel 4.16: each arena's one-shots, [file, call volume low, high] (the 0.12-0.22 band, or the table's own figure) */
const AMB: Record<string, [string, number, number][]> = {
  grove: [['_UNK_DUN_Rustle', 0.12, 0.22], ['_UNK_DUN_Rustle_2', 0.12, 0.22]],
  shore: [['DUN_Surf', 0.12, 0.2], ['_UNK_DUN_Water_Echo_2', 0.12, 0.2]],
  crater: [['DUN_Lava_Plume', 0.12, 0.2], ['EVT_Tower_Quake', 0.08, 0.08]],
  pass: [['DUN_Howling_Wind', 0.12, 0.18], ['DUN_Icy_Wind', 0.12, 0.2]],
  // the fountain: one file in the table; the water echo keeps it from repeating
  plaza: [['_UNK_DUN_Splash', 0.12, 0.2], ['_UNK_DUN_Water_Echo_2', 0.1, 0.16]],
  victory: [['_UNK_DUN_Water_Echo_2', 0.12, 0.2], ['DUN_Rock_Throw', 0.08, 0.08]],
  plant: [['_UNK_DUN_Mecha', 0.12, 0.2], ['DUN_Discharge_2', 0.06, 0.06]],
  tower: [['DUN_Ominous_Wind', 0.12, 0.2], ['DUN_Grudge', 0.12, 0.18]],
};
const ambSrc = (f: string) => `assets/sfx/${f}.ogg`;
/** an arena's ambience files (install.ts decodes them with the fight's set) */
export const ambienceFor = (arena: string | undefined) => (AMB[arena ?? ''] ?? []).map((a) => ambSrc(a[0]));

/** [dB, low-pass Hz, attack s, release s] per duck (audit §4.3) */
const DUCK: Record<string, [number, number, number, number]> = {
  intro: [-3, 22000, 0.02, 0.4], pause: [-8, 1200, 0.2, 0.3], mega: [-12, 22000, 0.3, 0.6], clash: [-6, 22000, 0.02, 0.5],
  hit: [-6, 22000, 0.02, 0.3], cry: [-3, 22000, 0.03, 0.4], dense: [-1.5, 22000, 0.05, 0.6], komid: [-4.4, 22000, 0.05, 0.3],
  ko: [-10, 700, 0.12, 0.3], over: [-60, 22000, 0.6, 0.3], low: [-4, 2200, 0.5, 0.5],
};
const NAMES = Object.keys(DUCK);
function want(name: string, on: boolean, dB?: number) { const d = DUCK[name]; duckSet(name, on ? dB ?? d[0] : 0, d[1], d[2], d[3]); }

/** the Mega cinematic's length to its reveal (battle.js MEGA_CHARGE), and the duck's hold past it (audit §4.3: 0.6 s) */
const MEGA_DUCK = 3.64 + 0.6;
const WEATHER_MOVE: Record<string, string> = { rain: 'raindance', sun: 'sunnyday', sand: 'sandstorm', snow: 'snowscape' };
const WEATHER_BY = new Set(['raindance', 'sunnyday', 'sandstorm', 'hail', 'snowscape', 'chillyreception']);
const TERRAIN_BY = new Set(['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain']);

let play: Play;
const r3d = () => (window as unknown as { R3D?: { battle?: Battle3D } }).R3D;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---- state
let wall = 0;
let lastScene: unknown = null;
let fightScene: unknown = null;
let lastB: Battle | null = null;
let lastN = 0, playsSeen = 0;
let overT = -1, stung = false, heldOver = false, bedded = false;
let clashHold = 0, hitHold = 0, komid = 0;
let weather = '', terrain = '', weatherFireT = -9, terrainFireT = -9;
let lowWas = 0, suspT = -99, beatPh = 0, beatOn = false;
let lockWas = false;
const windup = [false, false];
let ambT = 0, ambLast = '';
let drone: Drone | null = null, riser: Riser | null = null, bed: WeatherBed | null = null;
/** the director's synths go through these (sfx, amb), so the pause can quiet them as one */
let gate: GainNode, ambGate: GainNode, gateOn = true, ambOn = true;
const stats = { ms: 0, max: 0, frames: 0, beats: 0, sum: 0 };

/** a fight is on screen: the battle scene, or Settings / Controls opened from its pause (Controls from Settings too) */
function isFight(sc: any, b: Battle | null) {
  if (!b || b.demo || !sc || typeof sc !== 'object') return false;
  if (sc.battle) { fightScene = sc; return true; }
  return fromPause(sc, b);
}
function fromPause(sc: any, b: Battle) {
  if (!b.paused || b.over || !fightScene) return false;
  for (let s = sc?.back, i = 0; s && i < 3; s = s.back, i++) if (s === fightScene) return true;
  return false;
}
/** the local player's side, or -1 (CPU vs CPU: battle3d.ts human()) */
function mine(b: Battle, v: Battle3D | undefined) {
  const i = v ? v.me : typeof meIdx === 'function' ? meIdx() : 0, s = b.sides[i];
  return s && (b.me !== undefined || (!s.cpu && !s.remote)) ? i : -1;
}

export function installDirector(p: Play) {
  play = p;
  gate = new GainNode(ac, { gain: 1 }); gate.connect(bus.sfx);
  ambGate = new GainNode(ac, { gain: 1 }); ambGate.connect(bus.amb);
  // the weather beds' noise, built while the game boots (~10 ms) rather than on a fight's first frame
  setTimeout(() => noise(ac), 1500);
  // Settings or Controls opened from the pause keep the fight's music (muffled) rather than switching to the menu's
  music.setGuard((k) => { const sc = typeof SCENE !== 'undefined' ? SCENE : null, b = typeof B !== 'undefined' ? B : null; return !!(sc && !sc.battle && b && !b.demo && fromPause(sc, b) && isMenuTrack(k)); });
  // M: mute in a fight or its pause (flow R19)
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const sc = typeof SCENE !== 'undefined' ? SCENE : null, b = typeof B !== 'undefined' ? B : null;
    if (!isFight(sc, b) || typingNow(sc)) return;
    setMuted(!muted);
    const t = (window as any).zaToast;
    if (typeof t === 'function') t(muted ? 'Sound off. Press M to turn it back on.' : 'Sound on.', !muted);
  });
  // a hidden tab: the context sleeps while OPTS.muteBg (default on), and wakes when the tab comes back
  let slept = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if ((window as any).OPTS?.muteBg !== false && ac.state === 'running') { slept = true; ac.suspend().catch(() => {}); } }
    else if (slept) { slept = false; ac.resume().catch(() => {}); }
  });
}
const isMenuTrack = (k: string) => Object.values(((window as any).MUSIC ?? {}) as Record<string, unknown>).some((m) => typeof m === 'string' && m.replace(/^\.\//, '') === k);
function typingNow(sc: any) {
  const a = document.activeElement as HTMLElement | null;
  return !!(sc?.typing || (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)));
}

/** everything off: a fight left, or a new one starting */
function quiet() {
  for (const n of NAMES) want(n, false);
  const t = ac.currentTime;
  drone?.stop(t); drone = null;
  riser?.stop(t); riser = null;
  bed?.stop(t, 1); bed = null;
}

function begin(b: Battle, sc: unknown) {
  // a new fight in the same scene: a Restart, or a Rematch, which asked for its music in the same breath as the fight (so
  // between the last tick and this one) and has started its track from the top already; a Restart asks for none
  if (lastB && sc === fightScene && music.playCount() === playsSeen) music.restart();
  quiet();
  lastB = b;
  lastN = Math.max(0, ...(b.jx ?? []).map((e) => e.n));
  overT = -1; stung = heldOver = bedded = false;
  clashHold = hitHold = komid = 0;
  weather = b.field?.weather ?? ''; terrain = b.field?.terrain ?? ''; weatherFireT = terrainFireT = -9;
  lowWas = 0; beatPh = 0; beatOn = false;
  lockWas = !!r3d()?.battle?.camera.locked;
  windup[0] = windup[1] = false;
  ambT = rnd(5, 12); ambLast = '';
}

/** each frame, after PRE_UPDATE */
export function tick(dt: number) {
  if (!ac || !play) return;
  const t0 = performance.now();
  wall += dt;
  const sc = typeof SCENE !== 'undefined' ? SCENE : null, b = typeof B !== 'undefined' ? B : null;
  if (sc !== lastScene) {
    lastScene = sc;
    // Setup -> Loading: the menu track out over 0.6 s; the loading screen is quiet but for the UI (audit §5.2)
    if (sc && typeof sc === 'object' && 'frac' in sc && !sc.battle) { const m = music.state(); if (m.playing && m.menu) music.fadeOut(0.6); }
  }
  if (isFight(sc, b)) {
    if (b !== lastB) begin(b!, sc);
    fight(b!, dt);
  } else if (lastB) { quiet(); lastB = null; fightScene = null; }
  duckCommit();
  playsSeen = music.playCount();
  const ms = performance.now() - t0;
  stats.ms += (ms - stats.ms) * 0.05; stats.max = Math.max(stats.max, ms); stats.frames++; stats.sum += ms;
}

function fight(b: Battle, dt: number) {
  const v = r3d()?.battle, me = mine(b, v), t = ac.currentTime, paused = !!b.paused, run = paused ? 0 : dt;
  const cine = !!(v && (v.dir.busy || (v.vfx?.mega.w ?? 0) > 0.3)) || !!b.mega || !!b.ko;
  // ---- the juice log: each new record once (a guest's arrive in snapshots, in n order)
  const L = b.jx as any[] | undefined;
  if (L) for (const e of L) if (e.n > lastN) { lastN = e.n; event(e, b, me); }
  // ---- the ducks
  const cd = (b.countdown ?? 0) > 0;
  want('intro', cd);
  want('pause', paused);
  want('mega', !!b.mega && (b.mega.t ?? 0) < MEGA_DUCK);
  want('clash', (clashHold -= run) > 0);
  want('hit', (hitHold -= run) > 0);
  want('komid', (komid -= run) > 0 && !b.ko);
  const bz = busy();
  want('cry', bz.cries > 0);
  want('dense', bz.dense > 0, -Math.min(4, 1.5 * bz.dense));
  const J = v?.juice, low = J && me >= 0 && !b.over && !b.ko ? J.lowHp : 0;
  want('low', low > 0);
  if (b.over) overT = overT < 0 ? 0 : overT + dt;
  want('ko', !!b.ko && !bedded);
  want('over', b.over && !bedded);
  // ---- B.over: the fade (the duck above), the stinger at +0.35 s, the fight's track held, the results bed at +3.5 s
  if (b.over) {
    if (!stung && overT >= 0.35) { stung = true; const win = me < 0 || b.winner === me; (win ? victory : defeat)(ac, bus.stinger, t + 0.02); }
    if (!heldOver && overT >= 0.8) { heldOver = true; music.fadeOut(0.05); }
    if (!bedded && overT >= 3.5) { bedded = true; const m = (window as any).MUSIC?.menu; if (m) music.bed(m, db(-6), 2); }
  }
  // ---- the director's synths: quiet in the pause and after the fight
  const gOn = !(paused || b.over), aOn = !paused;
  if (gOn !== gateOn) { gateOn = gOn; gate.gain.setTargetAtTime(gOn ? 1 : 0, t, 0.04); }
  if (aOn !== ambOn) { ambOn = aOn; ambGate.gain.setTargetAtTime(aOn ? 1 : 0, t, 0.1); }
  // the clash drone: while two lasers push at a contact point (f: how far it has been pushed toward the foe)
  let clash = false, f = 0.5;
  if (b.beams) {
    let a: any = null, c: any = null;
    const mySide = me >= 0 ? me : 0;
    for (const o of b.beams) if (o && o.laser && o.clash && !o.dead) { if (o.side === mySide) a = o; else c = o; }
    if (a && c) { clash = true; const k = a.clash, da = Math.hypot(k.x - a.x, k.y - a.y), dc = Math.hypot(c.x - k.x, c.y - k.y); f = da + dc > 0 ? da / (da + dc) : 0.5; }
  }
  if (clash && !b.over) { if (!drone) drone = new Drone(ac, gate, t); drone.set(f, t); }
  else if (drone) { drone.stop(t); drone = null; }
  // your held shot's riser
  const act = me >= 0 ? b.sides[me]?.ent?.act : null;
  const pow = act && !act.fired && act.canCharge && act.t >= act.wind ? clamp(act.pow ?? 0, 0, 1) : 0;
  if (pow > 0 && !b.over) { if (!riser) riser = new Riser(ac, gate, t); riser.set(pow, t); }
  else if (riser) { riser.stop(t); riser = null; }
  // the foe winding up a long charge (Solar Beam, Sky Attack: act.charging is a wind-up over 0.7 s), once a wind-up
  for (let i = 0; i < 2 && i < b.sides.length; i++) {
    const s = b.sides[i], a = s?.ent?.act, on = !!(a && a.charging && !a.fired) && i !== me;
    if (on && !windup[i] && !paused) play(S.charge, V(-18), 0.9, s.ent.x);
    windup[i] = on;
  }
  // weather and terrain that start with no move of theirs fired (an ability, a Setup): that move's sound
  const fw = b.field?.weather ?? '', ft = b.field?.terrain ?? '';
  if (fw !== weather) {
    if (fw && wall - weatherFireT > 1) { const mv = fw === 'snow' && b.field.hail ? 'hail' : WEATHER_MOVE[fw], s = mv && (window as any).MOVE_SFX?.moves?.[mv]; if (s) play(s, V(-18), 1, undefined, { cat: 'moves' }); }
    weather = fw;
  }
  if (ft !== terrain) {
    if (ft && wall - terrainFireT > 1) { const s = (window as any).MOVE_SFX?.moves?.[ft + 'terrain']; if (s) play(s, V(-20), 1, undefined, { cat: 'moves' }); }
    terrain = ft;
  }
  // the weather bed
  const wk = b.over ? '' : fw === 'rain' ? 'rain' : fw === 'sand' ? 'sand' : fw === 'snow' ? 'snow' : '';
  if ((bed?.kind ?? '') !== wk) { bed?.stop(t); bed = wk ? new WeatherBed(ac, ambGate, t, wk as 'rain' | 'sand' | 'snow') : null; }
  // the lock-on, yours (not on touch, where the camera always locks)
  const locked = !!v?.camera.locked;
  if (locked !== lockWas && me >= 0 && !cd && !paused && !(window as any).TOUCH?.on) {
    const blip = (window as any).MOVE_SFX?.generic?.uiBlip;
    if (blip) { if (locked) { play(blip, V(-22), 1.5, undefined, { cat: 'ui' }); play(blip, V(-22), 1.8, undefined, { cat: 'ui', at: 0.06 }); } else play(blip, V(-24), 1.2, undefined, { cat: 'ui' }); }
  }
  lockWas = locked;
  // low HP (yours): Suspense once on crossing 25%, then the heartbeat on juice.beat's lub (none in the pause, the cinematics
  // or past the fight: juice holds lowHp at 0 there)
  if (low && !lowWas && wall - suspT > 6) { suspT = wall; play(S.suspense, V(-22), 1, undefined, { cat: 'status' }); }
  lowWas = low;
  if (low && J && !paused && !cine) { if (!beatOn || J.beatPh < beatPh) { heartbeat(ac, gate, t + 0.01); stats.beats++; } beatOn = true; beatPh = J.beatPh; }
  else { beatOn = false; beatPh = 0; }
  // the arena's ambience: every 5-12 s of open play, never the same file twice running
  if (!paused && !cine && !cd && !b.over && !b.choose && (ambT -= dt) <= 0) {
    ambT = rnd(5, 12);
    const list = AMB[b.arena?.id ?? ''];
    if (list?.length) {
      const pick = list.length > 1 ? list.filter((a) => a[0] !== ambLast) : list, a = pick[(Math.random() * pick.length) | 0];
      ambLast = a[0];
      play(ambSrc(a[0]), rnd(a[1], a[2]), rnd(0.9, 1.1), undefined, { cat: 'amb', prio: 0, pan: rnd(-0.6, 0.6) });
    }
  }
}

/** one juice-log record */
function event(e: any, b: Battle, me: number) {
  switch (e.k) {
    case 'hit': {
      if (!e.tick && (e.tier >= 4 || e.ch)) hitHold = 0.1;
      if (e.ko && !e.last && me >= 0) komid = 0.6;
      // the confirm tick for your hits (game-feel 4.4): UI bus, centred, whatever the hit sound's distance
      if (e.by === me && me >= 0 && !e.tick) {
        const r = e.eff > 1 ? 2 ** (2 / 12) : 1, k = 0.4;
        play('synth:tick', k, r, undefined, { cat: 'ui' });
        if (e.ko) { play('synth:tick', k, r * 1.26, undefined, { cat: 'ui', at: 0.04 }); play('synth:tick', k, r * 1.5, undefined, { cat: 'ui', at: 0.08 }); }
        else if (e.crit) play('synth:tick', k, r * 1.5, undefined, { cat: 'ui', at: 0.04 });
      }
      return;
    }
    case 'clash': {
      clashHold = 0.42;
      const g = (window as any).MOVE_SFX?.generic;
      if (g?.hitSuper) play(g.hitSuper, V(-12), 0.75, undefined, { cat: 'hits' });
      play(S.clank, V(-16), 0.9, undefined, { cat: 'moves' });
      play('synth:thump', 1, 1, undefined, { cat: 'hits' });
      return;
    }
    case 'clashWin':
      play(S.shatter, V(-12), 0.85, undefined, { cat: 'moves' });
      play(S.quake, V(-20), 1.3, undefined, { cat: 'moves' });
      play('synth:thump', 1, 0.9, undefined, { cat: 'hits' });
      return;
    case 'dodge':
      // a near miss on your Pokemon (game-feel 4.13)
      if (e.side === me && me >= 0) play(S.twinkle, V(-20), 1.4, b.sides[me]?.ent?.x, { cat: 'moves' });
      return;
    case 'fire':
      if (WEATHER_BY.has(e.mv)) weatherFireT = wall;
      if (TERRAIN_BY.has(e.mv)) terrainFireT = wall;
      return;
  }
}

/** AUDIO.debug.director: the ducks wanted now, the flow state, the cost per frame (ms: running mean, max) */
export const debug = () => ({
  overT: +overT.toFixed(2), stung, heldOver, bedded, drone: !!drone, riser: !!riser, bed: bed?.kind ?? '', lowWas, muted,
  music: music.state(), ms: +stats.ms.toFixed(4), mean: +(stats.sum / Math.max(1, stats.frames)).toFixed(4), max: +stats.max.toFixed(3),
  frames: stats.frames, beats: stats.beats,
  reset() { stats.ms = stats.max = stats.frames = stats.beats = stats.sum = 0; },
});
