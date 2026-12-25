import { speciesById } from '../engine/models';
import { catchA, catchP, learnUp, rollTable, START_MONEY, type ItemId, type PartyMon, type WildZone } from './rules';

/* Slice data the 3D side needs beside rules.ts: the save, the cast's looks, the encounter roll (a species needs a 3D body), the
   catch odds the HUD shows. Numbers follow docs/adventure: wild Lv 3-5 on R01 and 5-8 on R02 (03 §3.1, 08 §4.1), partners at
   Lv 5 (04 S04), the route trainers and Juno in rules.ts (12 §3.6, 04 §3.4). The sim's rules are untouched. */

export * from './rules';

export interface SaveV1 {
  v: 1; t: number; name: string;
  pos: { x: number; z: number; yaw: number };
  party: PartyMon[];
  flags: Record<string, number | boolean | string>;
  steps: number;
  /** slice 2 (older saves read as the defaults): money (15 E13), the bag (15 §1), the last heal point (a blackout goes there) */
  money?: number;
  bag?: Partial<Record<ItemId, number>>;
  lastHeal?: 'centre' | 'bothy' | 't02';
  /** slice 3: the zone the walker was saved in (absent: the overworld); slice 4: or G01's barn and paddock; part 5: or R03; part 6: or T02 */
  zone?: 'cave' | 'gym' | 'r03' | 't02' | 'g02';
  /** slice 4: the keepers' marks won, by gym id (01 §7.3 save.badges) */
  badges?: string[];
}
const KEY = 'adv.save';

export const hasSave = () => { const s = STORE.get<SaveV1 | null>(KEY, null); return !!(s && s.v === 1 && Array.isArray(s.party)); };
export const readSave = (): SaveV1 | null => {
  const s = STORE.get<SaveV1 | null>(KEY, null);
  if (!(s && s.v === 1 && Array.isArray(s.party))) return null;
  // a first-slice save: the starting money, and Tamsin's gift if the partner was already chosen (04 S04 step 5)
  // (and a save made before a level-up row existed catches up with it: rules.ts LEARN)
  for (const p of s.party) learnUp(p, 0);
  return { ...s, money: s.money ?? START_MONEY, bag: s.bag ?? (s.flags?.partner ? { pokeball: 5, potion: 3 } : {}), lastHeal: s.lastHeal ?? 'centre' };
};
export const writeSave = (s: SaveV1) => STORE.set(KEY, s);

// ---------------------------------------------------------------- the wild ----------------------------------------------------------------
/** a wild Pokemon for a tall-grass patch's route (08 §4.1's day list); a species without a 3D body in this build is left out */
export const rollWild = (zone: WildZone, r = Math.random) => rollTable(zone, (id) => !!speciesById(id), r);
/** the chance one plain ball holds it at this HP and status (10 §4.1, no skill bonus): what the throw prompt shows */
export const catchChance = (species: string, hp: number, max: number, status = '') => catchP(catchA(species, hp, max, status));
/** steps in tall grass between encounters: about one every 12 m walked through it, none for the first 6 after a fight; in the
 *  Ringbarrow's dark (no grass: anywhere but by the mouths, on the ramp and stair, and in the Lintel Hall) one every 22 m */
export const ENCOUNTER = { perMetre: 1 / 12, grace: 6, cavePerMetre: 1 / 22 };

// ---------------------------------------------------------------- the cast ----------------------------------------------------------------
/** The creator's generic presets as townsfolk (never a named character's face: 04 §3.2 rule 1; no villain-team outfit, rule 2),
 *  with their own colours and, for the new faces, outfit parts from the base kit's variants. Named characters keep a face each
 *  (rule 4): Edda elaine, Wynn juvm, Hob camper, Tamsin picnicker, Juno juvf, Moray chase, Breck sketcher. */
export interface CastDef { name: string; short: string; preset: string; dye?: Record<string, string | null>; rest?: string; plate?: 'chip' | 'foeD' }
export const CAST: Record<string, CastDef> = {
  edda: { name: 'Edda Pell', short: 'EDDA', preset: 'elaine', dye: { hairColour: '#c9c4bb' }, rest: 'idle_fold' },
  wynn: { name: 'Wynn Ashby', short: 'WYNN', preset: 'juvm', dye: { hairColour: '#c8a46a' } },
  hob: { name: 'Hob Garrow', short: 'HOB', preset: 'camper', dye: { hairColour: '#5a3c22' }, rest: 'idle_fold' },
  nurse: { name: 'Centre Keeper', short: 'KEEPER', preset: 'psychic', dye: { hairColour: '#d86a7a' } },
  tamsin: { name: 'Warden Tamsin Orrell', short: 'TAMSIN', preset: 'picnicker', dye: { hairColour: '#8a4b2a' } },
  ivy: { name: 'Greenwalker Ivy', short: 'IVY', preset: 'juvf', dye: { hairColour: '#3d6b35' } },
  // R01's other two (12 §3.6)
  cass: { name: 'Wader Cass', short: 'CASS', preset: 'camper', dye: { hairColour: '#2f2a26', top: 'top.chase.03', hat: 'hat.chase.03', bottom: 'bottom.chase.06' } },
  tam: { name: 'Greenwalker Tam', short: 'TAM', preset: 'juvm', dye: { hairColour: '#e0b45e', top: 'top.chase.07', hat: 'hat.chase.07', bottom: 'bottom.chase.03' } },
  // Shepherd's Spur
  ellis: { name: 'Drover Ellis', short: 'ELLIS', preset: 'camper', dye: { hairColour: '#3b2a1f', top: 'top.chase.09', hat: 'hat.chase.09', bottom: 'bottom.chase.09' }, rest: 'idle_fold' },
  pip: { name: 'Greenwalker Pip', short: 'PIP', preset: 'juvf', dye: { hairColour: '#b5532f', top: 'top.elaine.12', hat: 'hat.elaine.12', bottom: 'bottom.elaine.13' } },
  bryony: { name: 'Drover Bryony', short: 'BRYONY', preset: 'elaine', dye: { hairColour: '#6b3a26', top: 'top.elaine.09', hat: 'hat.elaine.09', bottom: 'bottom.elaine.10', bag: null } },
  moray: { name: 'Moray Dunlin', short: 'MORAY', preset: 'chase', dye: { hairColour: '#8d8782', top: 'top.chase.12', hat: 'hat.camper', bottom: 'bottom.chase.09', bag: null }, rest: 'idle_fold' },
  juno: { name: 'Juno Kettering', short: 'JUNO', preset: 'juvf', dye: { hairColour: '#1d191c', top: 'top.elaine.04', bottom: 'bottom.elaine.01' } },
  // the Stakehold's hi-vis orange over slate (04 §1.4), from the base kit's orange variant (never the villain-team ones, rule 2)
  breck: { name: 'Staker Breck', short: 'BRECK', preset: 'sketcher', dye: { hairColour: '#3a3430', top: 'top.elaine.10', bottom: 'bottom.elaine.04' }, plate: 'foeD' },
  // Brambleford's Mart clerk (15 §4.2), in the Mart's sky blue
  clerk: { name: 'Mart Clerk', short: 'CLERK', preset: 'camper', dye: { hairColour: '#2a2a30', top: 'top.chase.13', hat: 'hat.chase.13', bottom: 'bottom.chase.06' } },
  // D01's two Delvers (12 §3.6: miners, ruin explorers), in work mustard
  hollis: { name: 'Delver Hollis', short: 'HOLLIS', preset: 'camper', dye: { hairColour: '#6b4a2e', top: 'top.chase.08', hat: 'hat.chase.08', bottom: 'bottom.chase.09' } },
  marn: { name: 'Delver Marn', short: 'MARN', preset: 'elaine', dye: { hairColour: '#20242a', top: 'top.elaine.08', hat: 'hat.elaine.08', bottom: 'bottom.elaine.10', bag: null } },
  // G01 (05 §1.1, §2.4): the Ring Steward in the foyer, Hob's three hands in the Stampede Yard
  steward: { name: 'Ring Steward', short: 'STEWARD', preset: 'psychic', dye: { hairColour: '#3c3a52', top: 'top.chase.11', bottom: 'bottom.chase.04' } },
  bryn: { name: 'Farmhand Bryn', short: 'BRYN', preset: 'juvm', dye: { hairColour: '#7a4a28', top: 'top.chase.05', hat: 'hat.chase.05', bottom: 'bottom.chase.05' } },
  tess: { name: 'Farmhand Tess', short: 'TESS', preset: 'juvf', dye: { hairColour: '#d6a24c', top: 'top.elaine.06', hat: 'hat.elaine.06', bottom: 'bottom.elaine.06' } },
  ewart: { name: 'Head Hand Ewart', short: 'EWART', preset: 'chase', dye: { hairColour: '#4a3424', top: 'top.chase.15', hat: 'hat.chase.15', bottom: 'bottom.chase.15', bag: null }, rest: 'idle_fold' },
  // S13: Wynn's mother on the jetty, and the Warden runner Tamsin sends to the Gullcliff rockfall
  ashby: { name: 'Mrs. Ashby', short: 'ASHBY', preset: 'elaine', dye: { hairColour: '#b88a5a', top: 'top.elaine.14', bottom: 'bottom.elaine.14', bag: null } },
  // (Warden green: chase.12's leaf-green polo, its leaf cap and khaki cargo shorts, as Imogen wears it below)
  runner: { name: 'Warden Runner', short: 'WARDEN', preset: 'juvm', dye: { hairColour: '#2a2a2a', top: 'top.chase.12', hat: 'hat.chase.12', bottom: 'bottom.chase.12' } },
  // R03 Wardens' Gap: the Warden at the gap (in the runner's Warden green), the ferryman, two Greenwalkers and two Pickers (12 §3.4)
  ffion: { name: 'Warden Ffion Rees', short: 'FFION', preset: 'elaine', dye: { hairColour: '#1f1a18', top: 'top.chase.12', hat: 'hat.chase.12', bottom: 'bottom.chase.12', bag: null }, rest: 'idle_fold' },
  abel: { name: 'Ferryman Abel', short: 'ABEL', preset: 'chase', dye: { hairColour: '#b9b2a6', top: 'top.chase.03', hat: 'hat.chase.03', bottom: 'bottom.chase.06', bag: null }, rest: 'idle_fold' },
  kit: { name: 'Greenwalker Kit', short: 'KIT', preset: 'juvm', dye: { hairColour: '#3a2416', top: 'top.chase.07', hat: 'hat.chase.07', bottom: 'bottom.chase.05' } },
  bea: { name: 'Greenwalker Bea', short: 'BEA', preset: 'juvf', dye: { hairColour: '#e0b45e', top: 'top.elaine.13', hat: 'hat.elaine.13', bottom: 'bottom.elaine.13' } },
  hazel: { name: 'Picker Hazel', short: 'HAZEL', preset: 'elaine', dye: { hairColour: '#7a3b22', top: 'top.elaine.06', hat: 'hat.elaine.06', bottom: 'bottom.elaine.06', bag: null } },
  corin: { name: 'Picker Corin', short: 'CORIN', preset: 'camper', dye: { hairColour: '#4a3424', top: 'top.chase.05', hat: 'hat.chase.05', bottom: 'bottom.chase.09' } },
  // T02 Lanternfair: Imogen Leat, Warden naturalist (26 Q6), in Warden green; the Centre's keeper and the Mart's clerk; the toll's
  // second Staker (04 §2.4: two a claim) in Breck's orange; two townsfolk at the market
  // (not chase.16, the kit's ice-blue polo and sky camo: Warden green is chase.12, as the runner and Ffion wear it)
  imogen: { name: 'Warden Imogen Leat', short: 'IMOGEN', preset: 'juvf', dye: { hairColour: '#c88a3a', top: 'top.chase.12', hat: 'hat.chase.12', bottom: 'bottom.chase.12', bag: null } },
  keeper2: { name: 'Centre Keeper', short: 'KEEPER', preset: 'psychic', dye: { hairColour: '#8a5ac8' } },
  clerk2: { name: 'Mart Clerk', short: 'CLERK', preset: 'juvf', dye: { hairColour: '#2a2a30', top: 'top.chase.13', hat: 'hat.chase.13', bottom: 'bottom.chase.06' } },
  dunn: { name: 'Staker Dunn', short: 'DUNN', preset: 'camper', dye: { hairColour: '#2f2a26', top: 'top.elaine.10', bottom: 'bottom.elaine.04' }, plate: 'foeD' },
  townsfolk1: { name: 'Stallholder Maud', short: 'MAUD', preset: 'elaine', dye: { hairColour: '#9a6a4a', top: 'top.elaine.09', hat: 'hat.elaine.09', bottom: 'bottom.elaine.10', bag: null }, rest: 'idle_fold' },
  townsfolk2: { name: 'Lamplighter Owain', short: 'OWAIN', preset: 'chase', dye: { hairColour: '#5a5048', top: 'top.chase.12', bottom: 'bottom.chase.09', bag: null } },
  // G02 the Market Hall (05 §2.2, §2.4): the hall's Ring Steward (G01's generic preset), three lamplighters in the hall's plum
  // waistcoats, Perrin the float-warden in navy, and the keeper, Nell Wickham (05 §2.1: indigo, a face of her own: the lass preset)
  steward2: { name: 'Ring Steward', short: 'STEWARD', preset: 'psychic', dye: { hairColour: '#3c3a52', top: 'top.chase.11', bottom: 'bottom.chase.04' } },
  ada: { name: 'Lamplighter Ada', short: 'ADA', preset: 'juvf', dye: { hairColour: '#2a2422', top: 'top.elaine.15', bottom: 'bottom.elaine.15' } },
  sol: { name: 'Lamplighter Sol', short: 'SOL', preset: 'juvm', dye: { hairColour: '#c8a46a', top: 'top.chase.15', hat: 'hat.chase.15', bottom: 'bottom.chase.15' } },
  iver: { name: 'Lamplighter Iver', short: 'IVER', preset: 'camper', dye: { hairColour: '#3b2a1f', top: 'top.chase.15', hat: 'hat.chase.15', bottom: 'bottom.chase.04' } },
  perrin: { name: 'Float-warden Perrin', short: 'PERRIN', preset: 'chase', dye: { hairColour: '#8d8782', top: 'top.chase.06', hat: 'hat.chase.06', bottom: 'bottom.chase.06', bag: null }, rest: 'idle_fold' },
  nell: { name: 'Nell Wickham', short: 'NELL', preset: 'lass', dye: { hairColour: '#2b2236', top: 'top.elaine.06', bottom: 'bottom.elaine.06' }, rest: 'idle_fold' },
};
/** Greenwalker Ivy's id (12 §3.6) */
export const IVY = { id: 'r01.green.ivy' };

/** the Partner Pen's card: what the first evolution needs (04 S04) */
export const EVOLVES: Record<string, string> = {
  vulpix: 'Evolves with a stone', psyduck: 'Evolves at Lv 33', oddish: 'Evolves at Lv 21', eevee: 'Evolves with a stone', machop: 'Evolves at Lv 28', gastly: 'Evolves at Lv 25',
};
