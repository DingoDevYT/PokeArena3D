/* The slice's numbers, with no imports: the sim's globals only (DEX, legalMoves, makeMon), so tools/adv-balance.mjs can load this
   file as it is (type-stripped into the sim's vm) and test the same sets, teams and odds the game uses.
   - Sets: the sim's own { species, level, moves, ability, nature }, HP its makeMon() maxHp; nothing scaled (01 P1).
   - EXP (11, at slice size), catch odds (10 §4.1, the Gen 3-4 formula with its four shake checks), purses and the blackout cost
     (15 §5.1, §5.3 with 27 DB13), the bag's two items (15 §1.2, §1.3), the slice's route trainers and the rival's first fight
     (12 §3.6, 04 §3.4), and the encounter tables (08 §4.1). */

export interface PartyMon { species: string; level: number; moves: string[]; ability: string; nature: string; hp: number; nick?: string; exp?: number; ball?: string }

// ---------------------------------------------------------------- sets ----------------------------------------------------------------
/** what each slice species knows at its slice levels (the sim's learnsets hold no levels: these follow the main-series level-up
 *  order), kept only where the sim's legalMoves() allows them; anything missing is filled from the sim's own pool */
export const EARLY: Record<string, string[]> = {
  vulpix: ['ember', 'quickattack', 'tailwhip', 'disable'],
  psyduck: ['watergun', 'scratch', 'confusion', 'tailwhip'],
  oddish: ['absorb', 'acid', 'poisonpowder', 'growth'],
  eevee: ['tackle', 'quickattack', 'sandattack', 'tailwhip'],
  machop: ['karatechop', 'lowkick', 'leer', 'focusenergy'],
  // Smog and Payback so the Gastly partner can touch a Normal type at all: Lick and Astonish can't, and with Payback alone a fight with a
  // Meowth or a Tauros ran past five minutes (tools/adv-balance.mjs)
  gastly: ['lick', 'smog', 'payback', 'hypnosis'],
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
  geodude: ['tackle', 'defensecurl', 'mudslap', 'rockthrow'],
  spearow: ['peck', 'growl', 'leer', 'furyattack'],
  tauros: ['tackle', 'tailwhip', 'hornattack', 'rage'],
  ponyta: ['tackle', 'growl', 'tailwhip', 'ember'],
  mareep: ['tackle', 'growl', 'thundershock', 'thunderwave'],
  // the Ringbarrow (08 §4.1's d01a and d01b lists, Lv 7-11) and its two Delvers (12 §3.6)
  zubat: ['leechlife', 'supersonic', 'astonish', 'bite'],
  cubone: ['mudslap', 'tailwhip', 'headbutt', 'boneclub'],
  diglett: ['scratch', 'sandattack', 'mudslap', 'astonish'],
  mimikyu: ['scratch', 'astonish', 'shadowsneak', 'babydolleyes'],
  clefairy: ['pound', 'disarmingvoice', 'growl', 'encore'],
  kabuto: ['scratch', 'absorb', 'harden', 'mudshot'],
  omanyte: ['watergun', 'constrict', 'withdraw', 'mudshot'],
  paras: ['scratch', 'absorb', 'poisonpowder', 'furycutter'],
  // the Lintel Hall's Onix (04 S08): Rock and Ground, so Psyduck, Oddish and Machop crack it (the hint Wynn gives)
  onix: ['rockthrow', 'bind', 'harden', 'rocktomb'],
  // R03 Wardens' Gap (08 §4.2, Lv 11-15) and its trainers (12 §3.4's Greenwalker and Picker pools)
  slowpoke: ['watergun', 'confusion', 'tackle', 'disable'],
  exeggcute: ['barrage', 'confusion', 'absorb', 'hypnosis'],
  chansey: ['pound', 'disarmingvoice', 'growl', 'defensecurl'],
  ledyba: ['tackle', 'swift', 'supersonic', 'machpunch'],
  butterfree: ['confusion', 'gust', 'poisonpowder', 'stunspore'],
  // G02's ghosts (05 §2.4, §2.5: the last four level-up moves at Lv 12-16)
  sandygast: ['absorb', 'astonish', 'sandattack', 'harden'],
  litwick: ['ember', 'astonish', 'smog', 'confuseray'],
  drifloon: ['astonish', 'gust', 'payback', 'focusenergy'],
  drifblim: ['astonish', 'gust', 'payback', 'focusenergy'],
  haunter: ['lick', 'shadowpunch', 'payback', 'hypnosis'],
};
/** level-up rows (11 §3.2: a row passed is learned into a free slot), so far only the two partners whose first moves can't touch a
 *  Ghost: without them Nell won 0 % against an Eevee partner and 0-17 % against a Machop at a Lv 16-18 lead; with them Eevee 0 / 100
 *  / 100 % and Machop 21 / 79 % at 16 / 17 (tools/adv-balance.mjs), the Dark counter paying off as Machop's did against Hob. Machop's
 *  Knock Off is SV's 16 (11 §3.1); Eevee's Bite is XY-USUM's 17 (SV has it at 25, past the hall). With four moves known the slice
 *  has no learnMove overlay yet, so the row's named move goes (Focus Energy, not Leer: Leer is what wins Machop its Old Wend
 *  fights), else the first status move, else the weakest */
export const LEARN: Record<string, [level: number, move: string, forget: string][]> = {
  machop: [[16, 'knockoff', 'focusenergy']],
  eevee: [[17, 'bite', 'tailwhip']],
};
/** the rows a member passed going up from level `from` (a load catches up with from 0); returns the lines to show */
export function learnUp(p: PartyMon, from: number): string[] {
  const out: string[] = [], legal = new Set<string>(legalMoves(DEX.species[p.species]));
  for (const [lv, id, forget] of LEARN[p.species] ?? []) {
    const mv = DEX.moves[id];
    if (lv <= from || lv > p.level || !mv || !legal.has(id) || p.moves.includes(id)) continue;
    const who = monName(p), hint = mv.type === 'Dark' ? ', a Dark move: a ghost can\u2019t shrug it off' : '';
    if (p.moves.length < 4) { p.moves.push(id); out.push(`${who} learned <k>${mv.name}</k>${hint}!`); continue; }
    let k = p.moves.indexOf(forget);
    if (k < 0) k = p.moves.findIndex((m) => DEX.moves[m]?.category === 'Status');
    if (k < 0) k = p.moves.reduce((b, m, i) => ((DEX.moves[m]?.basePower ?? 0) < (DEX.moves[p.moves[b]]?.basePower ?? 0) ? i : b), 0);
    const old = DEX.moves[p.moves[k]]?.name ?? p.moves[k];
    p.moves[k] = id;
    out.push(`${who} forgot ${old} and learned <k>${mv.name}</k>${hint}!`);
  }
  return out;
}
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
  // ability slot 0 or 1 by the seed, never the hidden one (12 §3.3 rule 5; Vulpix's Drought is its hidden ability)
  const ab = (sp.abilities ?? {}) as Record<string, string>, abil = [ab['0'], ab['1']].filter(Boolean), natures = ['Hardy', 'Docile', 'Serious', 'Bashful', 'Quirky'];
  const set: PartyMon = { species, level, moves, ability: abil[seed % (abil.length || 1)] ?? '', nature: natures[seed % natures.length], hp: 0 };
  set.hp = maxHp(set);
  return set;
}
const hpCache = new Map<string, number>();
/** the sim's own max HP for a set (makeMon: level, nature, the HP curve) */
export function maxHp(s: Pick<PartyMon, 'species' | 'level' | 'nature'>) {
  const k = `${s.species}|${s.level}|${s.nature}`;
  let v = hpCache.get(k);
  if (v === undefined) { v = makeMon({ species: s.species, level: s.level, nature: s.nature, moves: [] }).maxHp as number; hpCache.set(k, v); }
  return v;
}
/** the set the sim gets (HP is set on the mon after startBattle) */
export const simSet = (p: PartyMon) => ({ species: p.species, level: p.level, moves: p.moves, ability: p.ability, nature: p.nature, item: '' });
export const monName = (p: PartyMon) => p.nick || DEX.species[p.species]?.name || p.species;

// ---------------------------------------------------------------- EXP ----------------------------------------------------------------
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

// ---------------------------------------------------------------- catching (10 §4) ----------------------------------------------------------------
/** the main series' catch rates for the slice's wild species (R in 10 §4.1) */
export const RATE: Record<string, number> = {
  psyduck: 190, doduo: 190, mankey: 190, caterpie: 255, bellsprout: 255, pidgey: 255, nidoranf: 235, nidoranm: 235, farfetchd: 45,
  geodude: 255, machop: 180, spearow: 255, tauros: 45, eevee: 45, meowth: 255, goldeen: 225, ponyta: 190, oddish: 255, vulpix: 190,
  gastly: 190, mareep: 235, abra: 200, zubat: 255, clefairy: 150, drowzee: 190,
  cubone: 190, diglett: 255, mimikyu: 45, kabuto: 45, omanyte: 45, paras: 190, onix: 45,
  slowpoke: 190, exeggcute: 90, butterfree: 45, ledyba: 255, chansey: 30,
};
const STATUS_MULT: Record<string, number> = { slp: 2, frz: 2, par: 1.5, psn: 1.5, tox: 1.5, brn: 1.5 };
/** a = ADVP.catchA: clamp(1, 255, floor(floor((3M - 2H) R ball skill / 3M) S)) */
export function catchA(species: string, hp: number, max: number, status = '', ball = 1, skill = 1) {
  const R = RATE[species] ?? 120, S = STATUS_MULT[status] ?? 1, M = Math.max(1, max), H = Math.max(1, Math.min(M, hp));
  return Math.max(1, Math.min(255, Math.floor(Math.floor(((3 * M - 2 * H) * R * ball * skill) / (3 * M)) * S)));
}
/** b = ADVP.shakeB(a) */
export const shakeB = (a: number) => (a >= 255 ? 65536 : Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680 / a)))))));
/** P(caught) = (b / 65536)^4 */
export const catchP = (a: number) => Math.min(1, (shakeB(a) / 65536) ** 4);
/** ADVP.throwBall: the four checks; the ball shows up to three shakes */
export function throwBall(a: number, rnd: () => number = Math.random) {
  if (a >= 255) return { caught: true, shakes: 3 };
  const p = shakeB(a) / 65536;
  let n = 0;
  while (n < 4 && rnd() < p) n++;
  return { caught: n >= 4, shakes: Math.min(3, n) };
}

// ---------------------------------------------------------------- the bag and money (15) ----------------------------------------------------------------
export type ItemId = 'potion' | 'revive' | 'pokeball' | 'premierball' | 'k_rubbing' | 'tm_bodyslam' | 'kingsrock' | 'tm_shadowball' | 'k_lamp';
export interface ItemDef { id: ItemId; name: string; pocket: 'medicine' | 'balls' | 'tm' | 'key'; price: number; heal?: number; revive?: number; glyph: string; desc: string; move?: string }
export const ITEMS: Record<ItemId, ItemDef> = {
  potion: { id: 'potion', name: 'Potion', pocket: 'medicine', price: 300, heal: 200, glyph: 'ph-fill-heart', desc: 'A spray-type medicine. It restores 200 HP to one Pok\u00E9mon, in a fight or out of one.' },
  // 15 §1.2: Revive (2,000): a fainted Pokemon back on its feet with half its HP; out of a fight from the Bag (D01's Offering Niche gives one)
  revive: { id: 'revive', name: 'Revive', pocket: 'medicine', price: 2000, revive: 0.5, glyph: 'ph-star-four', desc: 'A medicine that brings a fainted Pok\u00E9mon round, with half its HP. Use it from the Bag.' },
  pokeball: { id: 'pokeball', name: 'Pok\u00E9 Ball', pocket: 'balls', price: 200, glyph: 'ph-target', desc: 'A ball for catching wild Pok\u00E9mon. Weaken one first, then throw: aim with the crosshair, or lock on.' },
  // 15 §1.3, 10 §7: x1 like a Poke Ball, white with a red band; never sold, one free with every 10 balls bought at once (15 §4.4)
  premierball: { id: 'premierball', name: 'Premier Ball', pocket: 'balls', price: 0, glyph: 'ph-target', desc: 'A rare ball made in honour of an event. It catches as well as a Pok\u00E9 Ball. The Mart adds one for every ten balls bought at once.' },
  // G01's reward (05 §1.5, 11 §3: TM08, reusable): a party member that can learn Body Slam learns it from the Bag
  tm_bodyslam: { id: 'tm_bodyslam', name: 'TM08 Body Slam', pocket: 'tm', price: 0, glyph: 'ph-target', move: 'bodyslam', desc: 'Hob Garrow\u2019s mark-gift. Teaches Body Slam, a Normal dash that may paralyse. Reusable: teach it to as many as can learn it.' },
  // G02's reward (05 §1.5, 11 §3: Shadow Ball, Ghost 80, a projectile), and 17 F4's Wick Lantern, which Nell gives with the Wick Mark
  tm_shadowball: { id: 'tm_shadowball', name: 'TM30 Shadow Ball', pocket: 'tm', price: 0, glyph: 'ph-target', move: 'shadowball', desc: 'Nell Wickham\u2019s mark-gift. Teaches Shadow Ball, a Ghost orb that may lower the target\u2019s Sp. Def. Reusable: teach it to as many as can learn it.' },
  k_lamp: { id: 'k_lamp', name: 'Wick Lantern', pocket: 'key', price: 0, glyph: 'ph-lamp', desc: 'A brass lantern from Nell Wickham\u2019s bench, hooded so it shows no light until you want it. For dark workings, one day.' },
  // 04 S08: the key item from the ninth lintel (15 §1.10: key items never sell)
  // 08 §10.2's bounty for Old Wend, R03's named elder; held items come with Region v1's Bag, so for now it is kept (never sold)
  kingsrock: { id: 'kingsrock', name: 'King\u2019s Rock', pocket: 'key', price: 0, glyph: 'ph-crown-simple', desc: 'Old Wend\u2019s bounty, found where it slept by the Gorge Falls. A Pok\u00E9mon that holds it may make its foe flinch. Holding items comes with the full Bag.' },
  k_rubbing: { id: 'k_rubbing', name: 'Blank Rubbing', pocket: 'key', price: 0, glyph: 'ph-scroll', desc: 'Charcoal on paper, from the ninth lintel in the Ringbarrow. The line was chiselled off long ago, and its far end had broken away before that.' },
};
/** 15 §4.1-§4.2: the Brambleford Mart at 0 badges, at the base prices (town k 1.00). Selling pays half the base, always */
export const MART = { id: 'mart.t01', stock: ['pokeball', 'potion'] as ItemId[], k: 1 };
export const buyPrice = (id: ItemId) => Math.round((ITEMS[id].price * MART.k) / 10) * 10;
/** 15 §4.4: 10+ balls bought at once add 1 Premier Ball per 10 */
export const premierBonus = (id: ItemId, n: number) => (ITEMS[id].pocket === 'balls' && ITEMS[id].price > 0 ? Math.floor(n / 10) : 0);
export const sellPrice = (id: ItemId) => Math.floor(ITEMS[id].price / 2);
/** 15 E13: a New Journey starts with 3,000 */
export const START_MONEY = 3000;
/** 15 §5.1's purse bases; a win pays base x the team's top level */
export const PURSE = { kid: 16, local: 24, skilled: 36, veteran: 60, rival: 40, friend: 30, keeper: 100 } as const;
export type PayClass = keyof typeof PURSE;
/** 15 §5.3 with 27 DB13: lose min(pct x money, LOSS[badges] x top party level), rounded down to 10s; pct 10% on Standard */
export const LOSS = [8, 16, 24, 36, 48, 64, 80, 100, 120];
export function blackoutLoss(money: number, badges: number, topLevel: number, pct = 0.1) {
  return Math.max(0, Math.floor(Math.min(pct * money, LOSS[Math.min(badges, LOSS.length - 1)] * topLevel) / 10) * 10);
}
/** 15 E4, E5: one shared bag cooldown of 6 s fight time; per fight, 2 + the foe's team size (at most 8) uses; balls apart */
export const BAG = { cooldown: 6, busy: 1, cap: (foeTeam: number) => Math.min(8, 2 + foeTeam), ballGap: 1.2 };

// ---------------------------------------------------------------- trainers (12 §3.6, 04 §3.4) ----------------------------------------------------------------
export interface TrainerDef {
  id: string; cls: string; name: string;
  /** the CAST id (story.ts) of the one who stands for it */
  who: string;
  tier: 'easy' | 'normal';
  /** each member: species and level, and for a keeper its own moves, ability and nature (05 §1.4, §2.5) */
  team: TeamRow[];
  /** 15 §5.1's class; null: no purse (the First Ring) */
  pay: PayClass | null;
  /** sight (12 §2.1): 14 m, +-18 deg; scan = [yawA, yawB, hold s] */
  sight?: { r: number; half: number; scan?: [number, number, number] };
  /** may be lost without a blackout (04: rival fights) */
  mayLose?: boolean;
  lines: { say: string; lose: string; lose2?: string; after: string };
}
export type TeamRow = [species: string, level: number, set?: { moves?: string[]; ability?: string; nature?: string }];
const SIGHT = { r: 14, half: (18 * Math.PI) / 180 };
/** at 0 badges every route class is easy (27 §3: -1 and 0 classes easy, +1 normal); the rival's first fight is easy too */
export const TRAINERS: TrainerDef[] = [
  { id: 'r01.wader.cass', cls: 'Wader', name: 'Cass', who: 'cass', tier: 'easy', team: [['goldeen', 5], ['psyduck', 6]], pay: 'local', sight: SIGHT,
    lines: { say: 'Shh! You\u2019ll scare the Goldeen. ...Too late, they\u2019re gone. You owe me a battle.', lose: 'Reeled in. Should\u2019ve stuck to fishing.', after: 'The weir pools hold the big ones. Not that I\u2019d know today.' } },
  { id: 'r01.green.tam', cls: 'Greenwalker', name: 'Tam', who: 'tam', tier: 'easy', team: [['meowth', 5]], pay: 'kid', sight: SIGHT,
    lines: { say: 'Greenwalker Tam! I\u2019ve waited all morning for somebody to walk past this sign.', lose: 'Already? I had a whole speech ready.', after: 'The ford\u2019s shallow when the Wend runs low. It never runs low.' } },
  { id: 'r01.green.ivy', cls: 'Greenwalker', name: 'Ivy', who: 'ivy', tier: 'easy', team: [['oddish', 5], ['nidoranf', 6]], pay: 'kid', sight: SIGHT,
    lines: { say: 'You\u2019ve got a partner! Then you\u2019ve got a battle. Greenwalkers never walk past one.', lose: 'Aw, bramble-bothered! You\u2019re good. Better than me, anyway.', lose2: 'Rest your partner at the Centre before the next one. The long grass bites back.', after: 'Next time I\u2019ll have a Pok\u00E9mon that bites back. You\u2019ll see.' } },
  { id: 'r02.drover.ellis', cls: 'Drover', name: 'Ellis', who: 'ellis', tier: 'easy', team: [['doduo', 7]], pay: 'local', sight: { ...SIGHT, scan: [-1.9, -0.5, 2.2] },
    lines: { say: 'Easy now. You walk past my fold, you answer to my Doduo.', lose: 'Fair enough. The flock won\u2019t let me forget it.', after: 'A Doduo herds better than any dog. Don\u2019t tell Moray I said so.' } },
  { id: 'r02.green.pip', cls: 'Greenwalker', name: 'Pip', who: 'pip', tier: 'easy', team: [['mankey', 7], ['meowth', 8]], pay: 'kid', sight: SIGHT,
    lines: { say: 'Halt! This stile has a toll, and the toll is a battle!', lose: 'No toll today, then. Go on, climb over.', after: 'I\u2019m practising my halt. Was it scary? Be honest.' } },
  // Bryony brings her ace alone: with 12 §3.6's Doduo 8 before it the median persona won 17-21 % (27 §2.3 asks >= 85 %); team size is
  // 27 DB1's lever, inside 12 §3.2's 1-2 members at 0 badges. Tauros 9 alone: 81-83 % (tools/adv-balance.mjs)
  { id: 'r02.drover.bryony', cls: 'Drover', name: 'Bryony', who: 'bryony', tier: 'easy', team: [['tauros', 9]], pay: 'local', sight: { ...SIGHT, scan: [-0.45, -2.95, 2.4] },
    lines: { say: 'Up here the wind tells you who\u2019s coming. It said you\u2019d want a battle.', lose: 'The wind was right about the battle. Wrong about the winner.', after: 'The Old Ring\u2019s just over the rise. Moray keeps it like his own kitchen.' } },
  // Juno's First Ring, tuned to 27 §2.3's rival target (45-70 % for the median persona) with its levers: 04 §3.4's Ponyta 6 on easy won
  // 100 % of fights, and a lone Ponyta stayed at 99-100 % up to Lv 12, normal or hard. Her second member (12 §3.2 allows 2 at 0 badges)
  // is the Geodude of her juno_2 team, and the tier juno_2's normal: Geodude 11, Ponyta 12 -> 66 % against a Lv 8 partner (38 % at 7,
  // 67 % at 9; 30 fights a cell, tools/adv-balance.mjs). Vulpix and Eevee partners mostly lose it: mayLose, so no blackout
  { id: 'juno_1', cls: 'Rival', name: 'Juno', who: 'juno', tier: 'normal', team: [['geodude', 11], ['ponyta', 12]], pay: null, mayLose: true,
    lines: { say: 'Ketterings have rung at this stone for five generations. I won\u2019t be the first who loses.', lose: 'That\u2019s one to you. Write it down, Warden. I\u2019ll want it back.', after: 'One-nil. Don\u2019t get used to it.' } },
];
/** D01's two Delvers (12 §3.6): easy at 0 badges, `skilled` purses, scanning with their torches up */
TRAINERS.push(
  { id: 'd01a.delver.hollis', cls: 'Delver', name: 'Hollis', who: 'hollis', tier: 'easy', team: [['zubat', 8], ['geodude', 9]], pay: 'skilled', sight: { ...SIGHT, scan: [1.2, 1.95, 2.6] },
    lines: { say: 'Seal\u2019s broken, isn\u2019t it? Finders keepers. Whatever\u2019s down here is ours.', lose: 'Right. You can keep the finding. I\u2019ll keep my torch.', lose2: 'Mind the gallery. Marn doesn\u2019t share either.', after: 'Somebody dug clean through the floor down there. Wasn\u2019t us. Probably.' } },
  { id: 'd01a.delver.marn', cls: 'Delver', name: 'Marn', who: 'marn', tier: 'easy', team: [['zubat', 9], ['diglett', 10]], pay: 'skilled', sight: { ...SIGHT, scan: [1.35, 2.45, 2.2] },
    lines: { say: 'Eight lintels and an empty slot. Somebody\u2019s been at the ninth. Not you, I hope.', lose: 'Fine. Read your lintels. They don\u2019t say anything about treasure.', after: 'The orange-coats went down the ramp at the end. Then something down there roared, and they came back up a lot faster.' } },
);
/** R03 Wardens' Gap (12 §3.2 at 1 badge: route tops CAPS[1] - 5 + rel = 14-17, 1-2 members, easy; 12 §3.4: Greenwalkers on R01-R03,
 *  Pickers on R03's orchards). Kit watches the gorge road, Bea the gap's waystone, Hazel and Corin work the orchard rows */
TRAINERS.push(
  { id: 'r03.green.kit', cls: 'Greenwalker', name: 'Kit', who: 'kit', tier: 'easy', team: [['mankey', 14], ['doduo', 15]], pay: 'kid', sight: SIGHT,
    lines: { say: 'You came over Kingpost? Then you\u2019ve got a mark. And if you\u2019ve got a mark, you\u2019ve got a battle!', lose: 'A real keeper\u2019s mark. I knew it.', after: 'The road climbs all the way to the gap. Mind the edge by the falls.' } },
  { id: 'r03.green.bea', cls: 'Greenwalker', name: 'Bea', who: 'bea', tier: 'easy', team: [['nidoranf', 14], ['eevee', 15]], pay: 'kid', sight: { ...SIGHT, scan: [0.3, 1.6, 2.4] },
    lines: { say: 'Through the gap is through my battle. Greenwalker rules!', lose: 'Fine, fine. The orchards are that way.', after: 'Warden Ffion logs everyone who comes through. Even me. Twice a day.' } },
  { id: 'r03.pick.hazel', cls: 'Picker', name: 'Hazel', who: 'hazel', tier: 'easy', team: [['oddish', 15], ['bellsprout', 16]], pay: 'local', sight: SIGHT,
    lines: { say: 'Careful, walker, these rows are picked by hand. Battle first, then you can have an apple.', lose: 'Bruised, the lot of us. Have an apple anyway.', lose2: 'A Kettering girl went past at a gallop this morning. Didn\u2019t even stop for an apple.', after: 'Lanternfair\u2019s market takes every apple we pick. The lanterns take the rest.' } },
  { id: 'r03.pick.corin', cls: 'Picker', name: 'Corin', who: 'corin', tier: 'easy', team: [['oddish', 15], ['eevee', 16]], pay: 'local', sight: { ...SIGHT, scan: [-2.6, -1.2, 2.6] },
    lines: { say: 'Up the ladder all morning, and now a walker. Right. One battle, then back to the trees.', lose: 'Down off the ladder for that? Worth it.', after: 'From the rise you can see the whole basin. Lanternfair\u2019s bell tower, and the lake beyond.' } },
);
/** T02's claim C02 (04 §2.4): Breck's toll on the lantern quay, two Stakers, aces wild(1)[1] + 2 = 17, normal tier; talk-to-start (no
 *  sight: they hold the quay), Dunn first, Breck second. `skilled` purses (Stakehold pay) */
TRAINERS.push(
  { id: 't02.staker.dunn', cls: 'Staker', name: 'Dunn', who: 'dunn', tier: 'normal', team: [['zubat', 15], ['geodude', 17]], pay: 'skilled',
    lines: { say: 'Toll\u2019s staked, walker. A claim\u2019s a claim: a battle says who keeps it. You\u2019re welcome to try.', lose: 'Right. That\u2019s the toll\u2019s first stake answered. Breck holds the other.', after: 'Breck reads claims like other folk read the weather. Don\u2019t let him talk you dizzy.' } },
  { id: 't02.staker.breck', cls: 'Staker', name: 'Breck', who: 'breck', tier: 'normal', team: [['meowth', 15], ['machop', 17]], pay: 'skilled',
    lines: { say: 'Staker Breck, by order of the Stakehold! The quay\u2019s toll is claimed, posted and proper. Read it and weep. Or battle.', lose: 'Answered, fair and square. I\u2019ll take the stake down myself. Claims are claims.', after: 'No hard feelings, walker. I like a quay with lanterns on it too.' } },
);
export const trainer = (id: string) => TRAINERS.find((t) => t.id === id)!;
/** 08 §10.2's Old Wend: R03's named elder, a Slowpoke asleep by the Gorge Falls' pool, normal at 1 badge (05 K6), body x1.3; catchable
 *  at its rate; the bounty a King's Rock. Woken, it is a fight like any wild one (no fleeing it). 08's level (CAPS[1] - 3 + d 1 = 17)
 *  won 100 % for the median persona against a lead of 14-16 with two catches (a lone slow Slowpoke against three), so the lever is
 *  level, as for the Onix and Hob: 21 -> 92 %, 24 -> 53 % at a Lv 15 lead (28 % at 14; 16 fights a cell, tools/adv-balance.mjs),
 *  27 §2.3's boss window (45-70 %) */
export const ELDER: TrainerDef = { id: 'elder.oldwend', cls: 'Wild', name: 'Old Wend', who: '', tier: 'normal', team: [['slowpoke', 24, { moves: ['watergun', 'confusion', 'headbutt', 'yawn'], ability: 'Oblivious' }]], pay: null,
  lines: { say: '', lose: '', after: '' } };
/** S08's Lintel Hall Onix (04 §3.4 `d01_onix`): catchable, no fleeing, normal tier (27 §3 boss at 0 badges); a loss blacks out.
 *  Kept as a TrainerDef so tools/adv-balance.mjs measures it with the rest (27 §2.3: boss 45-70 % on Standard). 04's Lv 12 won 79 %
 *  for the median persona at a Lv 10 lead; Lv 13 is 67 % (57 % at 9, 76 % at 11; 30 fights a cell) */
export const BOSS: TrainerDef = { id: 'd01_onix', cls: 'Wild', name: 'Onix', who: '', tier: 'normal', team: [['onix', 13]], pay: null,
  lines: { say: '', lose: '', after: '' } };
/** S04's lunch thief: Meowth Lv 3 with Scratch only (04 §3.4 `tut_meowth`), run by adventure.js's side script, never a tier */
export function tutMeowth(): PartyMon {
  const set: PartyMon = { species: 'meowth', level: 3, moves: ['scratch'], ability: (DEX.species.meowth?.abilities as Record<string, string> | undefined)?.['0'] ?? '', nature: 'Hardy', hp: 0 };
  set.hp = maxHp(set);
  return set;
}
/** G01's three gym trainers (05 §2.4: CAPS 15, tops at -5, -4, -3, the others 1-2 below; easy, the door warden normal, 05 §2.6),
 *  talk-to-start in the Stampede Yard's practice ring and pens. Ewart, the door warden, must be beaten before Hob (05 §1.1 step 6) */
export const GYM_TRAINERS: TrainerDef[] = [
  { id: 'g01.hand.bryn', cls: 'Farmhand', name: 'Bryn', who: 'bryn', tier: 'easy', team: [['doduo', 9], ['meowth', 10]], pay: 'skilled',
    lines: { say: 'Made it over the track in one piece? Then you can take a battle in the ring. Hob\u2019s rules.', lose: 'Flattened. Like chaff under the flail.', after: 'Watch the dust, not the bulls. The dust comes first.' } },
  { id: 'g01.hand.tess', cls: 'Farmhand', name: 'Tess', who: 'tess', tier: 'easy', team: [['eevee', 10], ['doduo', 11]], pay: 'skilled',
    lines: { say: 'Practice ring\u2019s for practice. So practise losing to me.', lose: 'Fine. That was practice too.', after: 'Hob\u2019s bull stares the strength right out of a puncher. Swap out and the stare wears off.' } },
  { id: 'g01.head.ewart', cls: 'Head Hand', name: 'Ewart', who: 'ewart', tier: 'normal', team: [['farfetchd', 11], ['meowth', 12]], pay: 'skilled',
    lines: { say: 'Nobody sees Hob without seeing me first. Head Hand\u2019s privilege.', lose: 'Go on, then. The gate\u2019s yours. Mind the bull.', after: 'Hob\u2019s at the gate. He\u2019s been waiting since the barley came in.' } },
];
/** G01's keeper, Hob Garrow, at 0 badges (05 §2.5: Tauros 14 [Tail Whip, Work Up, Payback, Tackle] with Intimidate, Doduo 11 and
 *  Meowth 12; the last four level-up moves at or below each level; Adamant where base Atk > SpA, 05 §1.4; slot 2 leads, the ace last;
 *  normal tier, K5 / K6). 27 §2.3's keeper target on Standard is 45-65 % first try, prepared: at 05's levels the median persona won
 *  100 % (lead 13 with two at 11 and a full bag: the real-time sim is not 27 §4's rating model), so the lever is level, as Juno's
 *  and the Onix's were: Doduo 14, Meowth 15, Tauros 17 -> 58 % at a Lv 13 lead (26 % at 12, 86 % at 14; a Machop partner 92 %,
 *  the Fighting counter paying off; 24 fights a cell, tools/adv-balance.mjs). The moves stay 05's 0-badge sets */
export const KEEPER: TrainerDef = { id: 'g01.hob', cls: 'Keeper', name: 'Hob', who: 'hob', tier: 'normal', pay: 'keeper',
  team: [['doduo', 14, { moves: ['growl', 'peck', 'quickattack', 'furyattack'], nature: 'Adamant' }], ['meowth', 15, { moves: ['growl', 'fakeout', 'scratch', 'payday'], nature: 'Adamant' }],
    ['tauros', 17, { moves: ['tailwhip', 'workup', 'payback', 'tackle'], ability: 'Intimidate', nature: 'Adamant' }]],
  lines: { say: 'Chaff before grain, walker. Let\u2019s see what\u2019s left of you when the flail\u2019s done.', lose: 'Ha! Sound grain. That\u2019s a keeper\u2019s mark you\u2019ve earned.', after: 'That\u2019s a keeper\u2019s mark. Wear it like you mean it.' } };
/** G02's four gym trainers (05 §2.4 at 1 badge: CAPS[1] 19, tops at -6, -5, -4, -3, the others 1-2 below; easy, the door warden
 *  normal, 05 §2.6). Ada, Sol and Iver are the Lantern Walk's lamplighters: not talk-to-start (05 §1.1 step 4), they walk their loops
 *  and their sight reads lit cells (12 §2.2's sight.lit). Perrin, the float-warden, holds the keeper's door. Their sight is G02's
 *  own (map.ts G02), so they carry none here */
export const G02_TRAINERS: TrainerDef[] = [
  { id: 'g02.lamp.ada', cls: 'Lamplighter', name: 'Ada', who: 'ada', tier: 'easy', team: [['gastly', 12], ['sandygast', 13]], pay: 'skilled',
    lines: { say: 'There you are. Stand in my light long enough and you\u2019re mine to battle. Hall rules.', lose: 'Blown out. Like a wick in a draught.', after: 'Keep to the dark between the pools. We only see what the lamps show us.' } },
  { id: 'g02.lamp.sol', cls: 'Lamplighter', name: 'Sol', who: 'sol', tier: 'easy', team: [['litwick', 13], ['gastly', 14]], pay: 'skilled',
    lines: { say: 'Caught you with a lantern in your hand. Everybody gets caught with a lantern.', lose: 'Fair\u2019s fair. Take it to the culvert.', after: 'The swinging lamps never stop. Count seven, and the pool comes back.' } },
  { id: 'g02.lamp.iver', cls: 'Lamplighter', name: 'Iver', who: 'iver', tier: 'easy', team: [['drifloon', 14], ['sandygast', 15]], pay: 'skilled',
    lines: { say: 'Lit, and in my way. That\u2019s a battle where I come from.', lose: 'The Drifloon liked you. That\u2019s rarer than winning.', after: 'Nell makes every lantern in this hall. The float\u2019s ones too.' } },
  // Perrin: 05's Haunter 14, Mimikyu 15, Drifblim 16 won 2 % for the median persona (Haunter alone 58 %); team size and level are the
  // levers (27 DB1, as for Bryony): Mimikyu and Drifblim, 4 under -> 96 % at a Lv 17 lead (tools/adv-balance.mjs)
  { id: 'g02.float.perrin', cls: 'Float-warden', name: 'Perrin', who: 'perrin', tier: 'normal', team: [['mimikyu', 11], ['drifblim', 12]], pay: 'skilled',
    lines: { say: 'Three shutters, three lanterns. Nobody sees Nell without seeing me first. Float-warden\u2019s privilege.', lose: 'The door\u2019s yours, then. Mind her Haunter; it laughs.', after: 'Nell\u2019s at her door. She\u2019s been trimming wicks all morning.' } },
];
/** G02's keeper, Nell Wickham, at 1 badge (05 §2.5: Haunter 19 [Lick, Payback, Shadow Punch, Hypnosis], Mimikyu 17, Litwick 16; the
 *  last four level-up moves at or below each level; Adamant where base Atk > SpA, else Modest, 05 §1.4; slot 2 leads, the ace last;
 *  normal tier, K6). 27 §2.3's keeper target: 45-65 % first try, prepared, at the expected lead (05 §2.6: 17). 05's levels won 4 %
 *  for the median persona (Lv 17 lead, a Gastly and a Psyduck two under, a full bag; Normal and Fighting moves never touch a Ghost, and
 *  the slice's partners keep their first moves), so the lever is level, as Hob's was, the other way: Mimikyu 14, Litwick 13, Haunter
 *  16 -> 58 % at a Lv 17 lead (44 % at 16; 12 fights a cell, tools/adv-balance.mjs). Eevee and Machop partners won 0-17 % until
 *  they grew a Dark move by the hall (LEARN above; Juno's hint on the hall steps). The moves stay 05's 1-badge sets */
export const NELL: TrainerDef = { id: 'g02.nell', cls: 'Keeper', name: 'Nell', who: 'nell', tier: 'normal', pay: 'keeper',
  team: [['mimikyu', 14, { moves: ['scratch', 'astonish', 'doubleteam', 'shadowsneak'], nature: 'Adamant' }], ['litwick', 13, { moves: ['ember', 'smog', 'confuseray', 'hex'], nature: 'Modest' }],
    ['haunter', 16, { moves: ['lick', 'payback', 'shadowpunch', 'hypnosis'], nature: 'Modest' }]],
  lines: { say: 'Lamps low, walker. My ghosts don\u2019t mind the dark. Let\u2019s see if yours do.', lose: 'There. The wick takes. That\u2019s a keeper\u2019s mark you\u2019ve lit.', after: 'Every lantern on the float came off my bench. Yours will too, one night.' } };
/** the team a trainer sends out: the sets the sim gets, seeded per member so a rematch is the same team; a keeper's own moves (those the
 *  sim allows), ability and nature over the default set */
export const teamOf = (t: TrainerDef) => t.team.map(([id, lv, o], k) => {
  const s = setFor(id, lv, k + 2);
  if (o?.moves) { const legal = new Set<string>(legalMoves(DEX.species[id])), mv = o.moves.filter((m) => legal.has(m) && DEX.moves[m]); if (mv.length >= 2) s.moves = mv.slice(0, 4); }
  if (o?.ability) s.ability = o.ability;
  if (o?.nature) { s.nature = o.nature; s.hp = maxHp(s); }
  return s;
});
export const purseOf = (t: TrainerDef) => (t.pay ? PURSE[t.pay] * Math.max(...t.team.map(([, lv]) => lv)) : 0);

// ---------------------------------------------------------------- encounter tables (08 §4.1, day lists) ----------------------------------------------------------------
/** [species, weight]; the band (03: R01 3-5, R02 5-8) plus 08 §3's bonus: weight <= 5 +2 levels, <= 14 +1 */
export type WildZone = 'R01' | 'R02' | 'D01A' | 'D01B' | 'R03A' | 'R03B';
export const TABLES: Record<WildZone, { lo: number; hi: number; rows: [string, number][] }> = {
  R01: { lo: 3, hi: 5, rows: [['psyduck', 25], ['doduo', 20], ['mankey', 10], ['caterpie', 10], ['bellsprout', 8], ['pidgey', 8], ['nidoranf', 7], ['nidoranm', 7], ['farfetchd', 5]] },
  R02: { lo: 5, hi: 8, rows: [['doduo', 25], ['geodude', 20], ['machop', 15], ['mankey', 10], ['nidoranm', 10], ['spearow', 10], ['tauros', 5], ['eevee', 5]] },
  // the Ringbarrow, all hours: d01a the barrow (7-9), d01b the wet chambers (9-11, 04 §6's change: Psyduck 25 and Geodude 10, a
  // catchable 4x counter to S08's Onix on its own floor)
  D01A: { lo: 7, hi: 9, rows: [['zubat', 30], ['cubone', 20], ['gastly', 20], ['geodude', 15], ['diglett', 10], ['mimikyu', 5]] },
  D01B: { lo: 9, hi: 11, rows: [['zubat', 25], ['psyduck', 25], ['clefairy', 15], ['geodude', 10], ['kabuto', 10], ['omanyte', 10], ['paras', 5]] },
  // R03 Wardens' Gap (08 §4.2, step 1, Lv 11-15, the day list): R03A the gorge (the unlettered rows and the gorge's 'a'), R03B the
  // orchards ('b'); each row keeps its own weight, so its band's level bonus stays 08's
  R03A: { lo: 11, hi: 15, rows: [['slowpoke', 20], ['geodude', 15], ['pidgey', 10]] },
  R03B: { lo: 11, hi: 15, rows: [['slowpoke', 20], ['exeggcute', 15], ['bellsprout', 15], ['mankey', 10], ['pidgey', 10], ['butterfree', 5], ['ledyba', 5], ['chansey', 5]] },
};
export function rollTable(zone: WildZone, ok: (id: string) => boolean, r: () => number = Math.random) {
  const T = TABLES[zone], rows = T.rows.filter(([id]) => DEX.species[id] && ok(id));
  let t = r() * rows.reduce((s, [, w]) => s + w, 0), pick = rows[0] ?? T.rows[0];
  for (const row of rows) { if ((t -= row[1]) <= 0) { pick = row; break; } }
  const [species, w] = pick, bonus = w <= 5 ? 2 : w <= 14 ? 1 : 0;
  return { species, level: T.lo + Math.floor(r() * (T.hi - T.lo + 1)) + bonus };
}
