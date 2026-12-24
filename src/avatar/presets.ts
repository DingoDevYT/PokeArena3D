import { loadAvatarIndex } from './index';
import type { Look } from './types';

/* Named characters: the Let's Go people the creator's parts library has whole (their own face, hair and outfit). A fighter
   that goes by one of these names and has no 3D trainer model of its own (battle/trainer.ts trainerFor: Champion Blue)
   wears that character: the index's preset of that id, which tools/build-avatar.mjs writes from the character's own
   parts, with their body type and their painted colours. Red has a Masters model, which wins; his Let's Go look stands
   in only when the other side already shows that model. */

/** a fighter's name, folded (lower case, letters and digits) -> the index preset id */
const NAMED = new Map(Object.entries({
  blue: 'blue', green: 'green', red: 'red', misty: 'misty', agatha: 'agatha', trace: 'trace',
  chase: 'chase', elaine: 'elaine', camper: 'camper', picnicker: 'picnicker', psychic: 'psychic', sketcher: 'sketcher',
}));
/** a name as the tables match it: lower case, letters and digits only ('Hex Maniac' -> 'hexmaniac') */
export const foldName = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** The character a fighter's name names ('Blue', 'misty'), as an index preset id, or null. */
export const characterFor = (name?: string | null): string | null => NAMED.get(foldName(name)) ?? null;

/** That character's look (the catalogue loads first). Throws when the catalogue has no such preset. */
export async function characterLook(id: string): Promise<Look> {
  const look = (await loadAvatarIndex()).presets.find((p) => p.id === id)?.look;
  if (!look) throw new Error(`avatar preset ${id}: not in the catalogue`);
  return look;
}
