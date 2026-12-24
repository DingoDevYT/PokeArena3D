/* Battle cues on the sim's own calls (docs/improve/audio-audit.md §1.3, §6, §7.6; PLAN AU1 item 5). The sim's sound calls are
   global functions of a classic script, so they are wrapped here with no sim patch (teambuilder.js already swaps uiBlip):
   - uiBlip: the 9 call signatures battle.js uses for fight events played menu blips, the 1.55 s stat-up jingle or hit
     sounds (audit F7). They become battle cues; every other call (menus, the countdown) goes on to whatever uiBlip was
     before this wrapper (za-theme.js K2's UI sounds, when that lands, or the sim's own);
   - fireMove: FIRING holds the side for the length of the call, so a move with no sound file gets its category's whoosh
     at the right fighter;
   - hitSound: the hit by its tier, read from the juice log (B.jx, written just before hitSound by tools/sim-juice.mjs):
     rate 1.06 / 1.0 / 0.94 / 0.88 from light to massive (+-3%; a laser tick 1.05), -3 / 0 / +2 / +3 dB, super effective
     +2 dB with an echo layer, critical with a high twinkle, not very effective -4 dB at rate 0.9, and a sub thump from
     heavy up (PLAN AU1 item 5).
   Every cue goes through AUDIO.play, so on a host netsync forwards it to the guest (audit §4.7); the refused swap is the
   local player's own and stays local. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { db } from './engine';

/** the hit sound by tier (0 tick, 1 light, 2 medium, 3 heavy, 4 massive: the sim's hitTier, as the juice log records it):
 *  playback rate (PLAN AU1 item 5; juice.ts TIERS' own rates drive the screen, not this) and gain in dB */
const HIT_RATE = [1.05, 1.06, 1, 0.94, 0.88], HIT_DB = [-3, -3, 0, 2, 3];

type Cue = 'dodge' | 'chargeFull' | 'clash' | 'rock' | 'stealthRock' | 'noSfx' | 'megaStart' | 'megaReveal' | 'swapDenied';
/** The 9 signatures, each with the literal call battle.js makes (tools/audio-check.mjs fails when one is gone from it). */
export const BATTLE_BLIPS: { k: Cue; call: string; m: (f: number, l?: number, t?: string, v?: number) => boolean }[] = [
  { k: 'dodge', call: "uiBlip(520, 0.04, 'triangle')", m: (f, l, t) => f === 520 && l === 0.04 && t === 'triangle' },
  { k: 'chargeFull', call: "uiBlip(990, 0.08, 'square')", m: (f, l, t) => f === 990 && l === 0.08 && t === 'square' },
  { k: 'clash', call: "uiBlip(200 + Math.random() * 300, 0.05, 'square', 0.05)", m: (_f, l, t, v) => l === 0.05 && t === 'square' && v === 0.05 },
  { k: 'rock', call: "uiBlip(90, 0.12, 'sawtooth')", m: (f, l, t) => f === 90 && l === 0.12 && t === 'sawtooth' },
  { k: 'stealthRock', call: "uiBlip(140, 0.08, 'square')", m: (f, l, t) => f === 140 && l === 0.08 && t === 'square' },
  { k: 'noSfx', call: "uiBlip(300 + Math.random() * 100, 0.06, 'square')", m: (f, l, t) => l === 0.06 && t === 'square' && f >= 300 && f < 400 },
  { k: 'megaStart', call: 'uiBlip(330, 0.35)', m: (f, l) => f === 330 && l === 0.35 },
  { k: 'megaReveal', call: 'uiBlip(880, 0.25)', m: (f, l) => f === 880 && l === 0.25 },
  { k: 'swapDenied', call: 'uiBlip(160)', m: (f, l) => f === 160 && l === undefined },
];

/** the PMD sounds the cues use (public/assets/sfx), preloaded and pinned with the generic sounds */
export const CUE_SFX = {
  whip: 'assets/sfx/_UNK_DUN_Whip.ogg', twinkle: 'assets/sfx/_UNK_DUN_Twinkle.ogg', brk: 'assets/sfx/_UNK_DUN_Break.ogg',
  quake: 'assets/sfx/EVT_Tower_Quake.ogg', echo: 'assets/sfx/_UNK_DUN_Echo_Hit.ogg', energy: 'assets/sfx/_UNK_DUN_Energy.ogg',
  mega: 'assets/sfx/mega-evolve.mp3', sleep: 'assets/sfx/DUN_Sleep.ogg',
};
const S = CUE_SFX;
/** the call volume for an assets/sfx file (the moves category) at `target` LUFS M max on the audit's §6 scale, where a move
 *  at 0.8 is -14 (engine.ts CAL then sets the whole fight 2.5 dB under that scale, these cues with it) */
export const V = (target: number) => 0.8 * db(target + 14);
/** AU2's sim-event cues (audit §6): Spikes biting on entry, and a heal */
const SPIKE = 'assets/sfx/DUN_Throw_Spike.ogg';
export const HOOK_SFX = [SPIKE];
const jit = (k: number) => 1 + (Math.random() * 2 - 1) * k;
const play = (src: string, vol: number, rate: number, x?: number) => AUDIO.play(src, vol, rate, x);

/** the side firing a move right now (fireMove's wrapper), else null */
let FIRING: Side | null = null;
const fullSeen = new WeakSet<object>();

function lastJx() { const L = typeof B !== 'undefined' && B ? B.jx : undefined; return L && L.length ? L[L.length - 1] : undefined; }

function cue(k: Cue) {
  const b = typeof B !== 'undefined' ? B : null;
  if (!b) return;
  switch (k) {
    case 'dodge': {
      // updateSide logs dodgeStart, then blips: the newest log record names the side
      const e = lastJx(), s = e && e.k === 'dodgeStart' ? b.sides[e.side as number] : undefined;
      play(S.whip, V(-16), 1.25 * jit(0.04), s?.ent.x);
      return;
    }
    case 'chargeFull': {
      const s = b.sides.find((q) => { const a = q.ent.act; return a && a.full && !a.fired && !fullSeen.has(a); });
      if (s) fullSeen.add(s.ent.act);
      play(S.twinkle, V(-18), 1, s?.ent.x);
      return;
    }
    case 'rock': play(S.brk, V(-14), 0.9); play(S.quake, V(-26), 1.6); return;
    case 'stealthRock': play(S.brk, V(-16), 1.2); return;
    case 'noSfx': {
      const s = FIRING, c = s?.ent.act?.move?.category;
      const [src, rate] = c === 'Physical' ? [S.whip, 0.9] : c === 'Status' ? [S.twinkle, 0.8] : [S.energy, 1];
      play(src, V(-14), rate, s?.ent.x);
      return;
    }
    case 'swapDenied': deny(); return;
    // clash: AU2's drone; Mega start / reveal: the Mega sound itself (mega.ts) and the sim's reveal cry
    default: return;
  }
}

/** a refused swap: K2's deny when it is there, else the same pair (the UI blip at 0.55, twice 70 ms apart), local only */
function deny() {
  const z = (window as any).zaSfx;
  if (typeof z === 'function') { z('deny'); return; }
  const s = (window as any).MOVE_SFX?.generic?.uiBlip;
  if (s && AUDIO.fx) { AUDIO.fx(s, { vol: 0.45, rate: 0.55 }); AUDIO.fx(s, { vol: 0.45, rate: 0.55, at: 0.07 }); }
}

/** the juice log's record for the hit hitSound is sounding: the newest hit at this x (it was logged a moment ago) */
function hitRecord(x: number) {
  const L = typeof B !== 'undefined' && B ? B.jx : undefined;
  if (!L) return null;
  for (let i = L.length - 1; i >= Math.max(0, L.length - 4); i--) {
    const e = L[i] as any;
    if (e.k === 'hit' && Math.abs(e.x - x) <= 1.5) return e as { tier: number; eff: number; crit: number };
  }
  return null;
}

/** battle.js hitSound(frac, eff, x), replaced */
function hitSound(frac: number, eff: number, x: number) {
  const r = hitRecord(x);
  // no record (an old sim without the log): the sim's own hitTier from what hitSound is given
  const tier = r ? r.tier | 0 : frac >= 0.22 ? 4 : frac >= 0.12 || eff > 1 ? 3 : frac >= 0.05 ? 2 : 1;
  const ti = Math.max(0, Math.min(4, tier)), e = r ? r.eff : eff, crit = !!r?.crit;
  let gain = HIT_DB[ti], rate = HIT_RATE[ti];
  if (e > 1) gain += 2;
  else if (e < 1) { gain -= 4; rate = 0.9; }
  const g = (window as any).MOVE_SFX?.generic ?? {};
  play(e > 1 ? g.hitSuper : e < 1 ? g.hitWeak : g.hit, db(gain), rate * jit(0.03), x);
  if (e > 1) play(S.echo, V(-20), 1.1, x);
  if (crit) play(S.twinkle, V(-18), 1.6, x);
  if (ti >= 3) play('synth:thump', ti >= 4 ? 1 : 0.7, 1, x);
}

export function installHooks() {
  const w = window as any;
  if (typeof w.uiBlip === 'function') {
    const ui0 = w.uiBlip;
    w.uiBlip = function (this: unknown, f: number, l?: number, t?: string, v?: number) {
      for (const s of BATTLE_BLIPS) if (s.m(f, l, t, v)) { try { cue(s.k); } catch (err) { console.error(err); } return; }
      // eslint-disable-next-line prefer-rest-params
      return ui0.apply(this, arguments);
    };
  }
  if (typeof w.fireMove === 'function') {
    const fm0 = w.fireMove;
    w.fireMove = function (this: unknown, side: Side) {
      const prev = FIRING;
      FIRING = side;
      // eslint-disable-next-line prefer-rest-params
      try { return fm0.apply(this, arguments); } finally { FIRING = prev; }
    };
  }
  if (typeof w.hitSound === 'function') w.hitSound = hitSound;
  // AU2 (audit §6): these run where the sim runs (offline, or the host), so AUDIO.play forwards them to a guest
  // - heal(m, amt, x, y): a gain of 4% of max HP or more plays _heal at -18, at most once per 1.5 s per side
  if (typeof w.heal === 'function') {
    const heal0 = w.heal, last = [-9, -9];
    w.heal = function (this: unknown, m: Mon) {
      // eslint-disable-next-line prefer-rest-params
      const g = heal0.apply(this, arguments);
      try {
        const b = typeof B !== 'undefined' ? B : null, i = b ? b.sides.findIndex((s) => activeMon(s) === m) : -1, now = performance.now() / 1000;
        if (b && !b.demo && i >= 0 && g >= 0.04 * m.maxHp && now - last[i] >= 1.5) { last[i] = now; play(w.MOVE_SFX?.generic?.heal, V(-18), 1, b.sides[i].ent.x); }
      } catch (err) { console.error(err); }
      return g;
    };
  }
  // - chip(side, m, amt, 'hazard'): Spikes (4% of max HP; Stealth Rock's share is 1.5-24% and has its own cue) on entry
  if (typeof w.chip === 'function') {
    const chip0 = w.chip;
    w.chip = function (this: unknown, side: Side, m: Mon, amt: number, why: string) {
      const hp = m?.hp;
      // eslint-disable-next-line prefer-rest-params
      const r = chip0.apply(this, arguments);
      // (Magic Guard takes nothing: no sound)
      try { if (why === 'hazard' && m && m.hp < hp && Math.abs(amt / m.maxHp - 0.04) < 1e-6 && !(typeof B !== 'undefined' && B?.demo)) play(SPIKE, V(-18), 1.1, side?.ent?.x); } catch (err) { console.error(err); }
      return r;
    };
  }
}
