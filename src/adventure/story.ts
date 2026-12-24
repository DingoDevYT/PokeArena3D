import { speciesById } from '../engine/models';

/* Slice data: the party and its sets, the Wend Meadows encounter table, the route trainer, the cast's looks and lines, and the
   save. Numbers follow docs/adventure: wild Lv 3-5 on R01 (03 §3.1, 08 §4.1's R01 day table), partners at Lv 5 (04 S04),
   Greenwalker Ivy's Oddish 5 and Nidoran (F) 6 at the easy tier (12 §3.6). The sim's rules are untouched: a set is the sim's own
   { species, level, moves, ability, nature }, HP is the sim's makeMon() maxHp, and nothing is scaled. */

export interface PartyMon { species: string; level: number; moves: string[]; ability: string; nature: string; hp: number; nick?: string; exp?: number }
export interface SaveV1 {
  v: 1; t: number; name: string;
  pos: { x: number; z: number; yaw: number };
  party: PartyMon[];
  flags: Record<string, number | boolean | string>;
  steps: number;
}
const KEY = 'adv.save';

export const hasSave = () => { const s = STORE.get<SaveV1 | null>(KEY, null); return !!(s && s.v === 1 && Array.isArray(s.party)); };
export const readSave = (): SaveV1 | null => { const s = STORE.get<SaveV1 | null>(KEY, null); return s && s.v === 1 && Array.isArray(s.party) ? s : null; };
export const writeSave = (s: SaveV1) => STORE.set(KEY, s);

// ---------------------------------------------------------------- sets ----------------------------------------------------------------
/** what each slice species knows at its slice levels (the sim's learnsets hold no levels: these follow the main-series level-up
 *  order), kept only where the sim's legalMoves() allows them; anything missing is filled from the sim's own pool */
const EARLY: Record<string, string[]> = {
  vulpix: ['ember', 'quickattack', 'tailwhip', 'disable'],
  psyduck: ['watergun', 'scratch', 'confusion', 'tailwhip'],
  oddish: ['absorb', 'acid', 'poisonpowder', 'growth'],
  eevee: ['tackle', 'quickattack', 'sandattack', 'tailwhip'],
  machop: ['karatechop', 'lowkick', 'leer', 'focusenergy'],
  gastly: ['lick', 'astonish', 'hypnosis', 'confuseray'],
  doduo: ['peck', 'quickattack', 'growl', 'furyattack'],
  mankey: ['scratch', 'lowkick', 'karatechop', 'leer'],
  caterpie: ['tackle', 'bugbite', 'stringshot'],
  bellsprout: ['vinewhip', 'absorb', 'growth', 'wrap'],
  pidgey: ['tackle', 'gust', 'quickattack', 'sandattack'],
  nidoranf: ['scratch', 'poisonsting', 'growl', 'tailwhip'],
  nidoranm: ['peck', 'poisonsting', 'leer', 'hornattack'],
  farfetchd: ['peck', 'leer', 'furycutter', 'sandattack'],
  meowth: ['scratch', 'bite', 'growl', 'fakeout'],
  goldeen: ['peck', 'tailwhip', 'watergun', 'supersonic'],
};
const SAFE_STATUS = new Set(['growl', 'tailwhip', 'leer', 'sandattack', 'poisonpowder', 'stringshot', 'growth', 'defensecurl', 'harden', 'withdraw', 'focusenergy', 'supersonic', 'disable']);

export function setFor(species: string, level: number, seed = 0): PartyMon {
  const sp = DEX.species[species];
  const legal = new Set<string>(legalMoves(sp));
  let moves = (EARLY[species] ?? []).filter((m) => legal.has(m) && DEX.moves[m]);
  if (moves.filter((m) => DEX.moves[m].category !== 'Status').length < 2) {
    // the sim's pool: low-power damaging moves, its own types first, then one safe status move
    const dmg = [...legal].map((m) => DEX.moves[m]).filter((m) => m && m.category !== 'Status' && m.basePower > 0 && m.basePower <= 55 && !m.banned)
      .sort((a, b) => Number(sp.types.includes(b.type)) - Number(sp.types.includes(a.type)) || a.basePower - b.basePower);
    for (const m of dmg) { if (moves.length >= 3) break; if (!moves.includes(m.id)) moves.push(m.id); }
    const st = [...legal].find((m) => SAFE_STATUS.has(m) && !moves.includes(m));
    if (st && moves.length < 4) moves.push(st);
  }
  // a fourth move where the list ran short: a safe status move the species can learn
  for (const m of ['confuseray', 'growl', 'leer', 'sandattack', 'defensecurl', 'harden']) { if (moves.length >= 4) break; if (legal.has(m) && DEX.moves[m] && !moves.includes(m)) moves.push(m); }
  moves = moves.slice(0, 4);
  const abil = Object.values(sp.abilities ?? {}) as string[], natures = ['Hardy', 'Docile', 'Serious', 'Bashful', 'Quirky'];
  const set: PartyMon = { species, level, moves, ability: abil[seed % Math.min(2, abil.length || 1)] ?? abil[0] ?? '', nature: natures[seed % natures.length], hp: 0 };
  set.hp = maxHp(set);
  return set;
}
const hpCache = new Map<string, number>();
/** the sim's own max HP for a set (makeMon: level, nature, the HP curve) */
export function maxHp(s: Pick<PartyMon, 'species' | 'level' | 'nature'>) {
  const k = `${s.species}|${s.level}|${s.nature}`;
  let v = hpCache.get(k);
  if (v === undefined) { v = makeMon({ species: s.species, level: s.level, nature: s.nature, moves: [] }).maxHp; hpCache.set(k, v); }
  return v;
}
/** the set the sim gets (HP is set on the mon after startBattle) */
export const simSet = (p: PartyMon) => ({ species: p.species, level: p.level, moves: p.moves, ability: p.ability, nature: p.nature, item: '' });
export const monName = (p: PartyMon) => p.nick || DEX.species[p.species]?.name || p.species;

// ---------------------------------------------------------------- Wend Meadows ----------------------------------------------------------------
/** 08 §4.1's R01 day table, Lv 3-5; a species without a 3D body in this build is left out */
const R01: [string, number][] = [['psyduck', 25], ['doduo', 20], ['mankey', 10], ['caterpie', 10], ['bellsprout', 8], ['pidgey', 8], ['nidoranf', 7], ['nidoranm', 7], ['farfetchd', 5]];
export function rollWild(r = Math.random): { species: string; level: number } {
  const rows = R01.filter(([id]) => DEX.species[id] && speciesById(id));
  let t = r() * rows.reduce((s, [, w]) => s + w, 0), id = rows[0]?.[0] ?? 'psyduck';
  for (const [s, w] of rows) { if ((t -= w) <= 0) { id = s; break; } }
  return { species: id, level: 3 + Math.floor(r() * 3) };
}
/** EXP (docs/adventure/11, at slice size): the Gen 5 formula, the base yield read as a fifth of the species' base stat total, every
 *  standing member shares in it, one medium-fast curve (n^3). A level kept the HP it had lost; moves stay as they are */
export function expFor(foe: { species: string; level: number }, own: number, trainer: boolean) {
  const sp = DEX.species[foe.species], b = sp ? Object.values(sp.baseStats as Record<string, number>).reduce((s, v) => s + v, 0) / 5 : 60;
  const L = foe.level, k = Math.pow((2 * L + 10) / (L + own + 10), 2.5);
  return Math.floor((b * L / 5) * k * (trainer ? 1.5 : 1)) + 1;
}
export const expAt = (lv: number) => (lv <= 1 ? 0 : lv * lv * lv);
/** add EXP to a member; returns the levels it gained */
export function gainExp(p: PartyMon, n: number) {
  p.exp = (p.exp ?? expAt(p.level)) + n;
  let up = 0;
  while (p.level < 100 && p.exp >= expAt(p.level + 1)) {
    const was = maxHp(p); p.level++; up++;
    p.hp = Math.min(maxHp(p), p.hp + (maxHp(p) - was));
  }
  return up;
}
/** catch rates (the main series' own) for the slice's wild species; 10's full design (aimed throws, ball types) comes later */
const RATE: Record<string, number> = { psyduck: 190, doduo: 190, mankey: 190, caterpie: 255, bellsprout: 255, pidgey: 255, nidoranf: 235, nidoranm: 235, farfetchd: 45 };
/** the chance one Poke Ball holds it (the Gen 3+ formula, a plain ball: a = (3M - 2H) x rate x status / 3M, then four shake checks) */
export function catchChance(species: string, hp: number, maxHp: number, status = '') {
  const rate = RATE[species] ?? 120, st = status === 'slp' || status === 'frz' ? 2 : status ? 1.5 : 1;
  const a = Math.min(255, ((3 * maxHp - 2 * Math.max(1, hp)) * rate * st) / (3 * maxHp));
  return a >= 255 ? 1 : Math.pow(a / 255, 0.75);
}
/** steps in tall grass between encounters: about one every 12 m walked through it, none for the first 6 after a fight */
export const ENCOUNTER = { perMetre: 1 / 12, grace: 6 };

// ---------------------------------------------------------------- the cast ----------------------------------------------------------------
/** the creator's generic presets as townsfolk (never a named character's face: 04 §3.2 rule 1), with their own colours */
export const CAST: Record<string, { name: string; short: string; preset: string; dye?: Record<string, string>; rest?: string }> = {
  edda: { name: 'Edda Pell', short: 'EDDA', preset: 'elaine', dye: { hairColour: '#c9c4bb' }, rest: 'idle_fold' },
  wynn: { name: 'Wynn Ashby', short: 'WYNN', preset: 'juvm', dye: { hairColour: '#c8a46a' } },
  hob: { name: 'Hob Garrow', short: 'HOB', preset: 'camper', dye: { hairColour: '#5a3c22' }, rest: 'idle_fold' },
  nurse: { name: 'Centre Keeper', short: 'KEEPER', preset: 'psychic', dye: { hairColour: '#d86a7a' } },
  tamsin: { name: 'Warden Tamsin Orrell', short: 'TAMSIN', preset: 'picnicker', dye: { hairColour: '#8a4b2a' } },
  ivy: { name: 'Greenwalker Ivy', short: 'IVY', preset: 'juvf', dye: { hairColour: '#3d6b35' } },
};
/** Greenwalker Ivy (12 §3.6: r01.green.ivy, the bridge-yard lane) */
export const IVY = { id: 'r01.green.ivy', title: 'Greenwalker', name: 'Ivy', team: [['oddish', 5], ['nidoranf', 6]] as [string, number][], tier: 'easy', sight: 10 };

/** the Partner Pen's card: what the first evolution needs (04 S04) */
export const EVOLVES: Record<string, string> = {
  vulpix: 'Evolves with a stone', psyduck: 'Evolves at Lv 33', oddish: 'Evolves at Lv 21', eevee: 'Evolves with a stone', machop: 'Evolves at Lv 28', gastly: 'Evolves at Lv 25',
};
