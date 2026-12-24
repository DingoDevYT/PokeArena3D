import type { AvatarIndex, Look, PartDef, Slot } from './types';

/* Looks: what a trainer wears, as part ids and three colours. cleanLook() keeps only the shape (it runs on saves and on
   what a peer sends, before the index may have loaded); resolveLook() applies the rules with the index; tryPick() is
   one picker step (the pick, what it refuses and why, what else it changes); randomLook() rolls a look.
   Phase 1 mixes freely: any top with any bottom (where two garments overlap, the outer one wins and the inner one is
   pulled in under it at runtime), any hair on any face (the face's painted fringe shadow is painted over), any full
   hairstyle under any hat (the hair under the crown is pulled in). What's left are the slots a look needs.
   Nothing from a look is ever used as a URL or as code: ids are only looked up in the index. */

export const DEFAULT_LOOK: Look = {
  v: 2, kit: 'lgpe', body: 'm', face: 'face.chase', hair: 'hair.chase', hat: 'hat.chase.00',
  top: 'top.chase.00', bottom: 'bottom.chase.00', shoes: 'shoes.chase.00', bag: 'bag.chase.00', skin: '#f7d9cd', hairColour: '#595758', iris: '#565656',
};

const ID = /^[a-z]+\.[a-z0-9]+(\.\d\d)?$/;
const HEX = /^#[0-9a-f]{6}$/i;
const idOr = (v: unknown) => (typeof v === 'string' && v.length <= 40 && ID.test(v) ? v : null);
const hexOr = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);

export function cleanLook(raw: unknown): Look {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    v: 2, kit: 'lgpe', body: r.body === 'f' ? 'f' : 'm',
    face: idOr(r.face), hair: idOr(r.hair), hat: idOr(r.hat), top: idOr(r.top), bottom: idOr(r.bottom), shoes: idOr(r.shoes), bag: idOr(r.bag),
    skin: hexOr(r.skin, DEFAULT_LOOK.skin), hairColour: hexOr(r.hairColour, DEFAULT_LOOK.hairColour), iris: hexOr(r.iris, DEFAULT_LOOK.iris),
  };
}

/** A stable string for a look (cache keys, "is it saved" checks). */
export const lookKey = (l: Look) => [l.body, l.face, l.hair, l.hat, l.top, l.bottom, l.shoes, l.bag, l.skin, l.hairColour, l.iris].join('|');

/** The part ids a look draws, the base body included. */
export const lookParts = (l: Look) => [`body.${l.body}`, l.face, l.hair, l.hat, l.top, l.bottom, l.shoes, l.bag].filter((x): x is string => !!x);

const tables = new WeakMap<AvatarIndex, ReturnType<typeof makeTable>>();
function makeTable(ix: AvatarIndex) {
  const by = new Map(ix.parts.map((p) => [p.id, p]));
  const slots = new Map<Slot, PartDef[]>();
  for (const p of ix.parts) { let a = slots.get(p.slot); if (!a) slots.set(p.slot, (a = [])); a.push(p); }
  return { by, of: (slot: Slot) => slots.get(slot) ?? [], get: (id: string | null | undefined, slot: Slot) => { const p = id ? by.get(id) : undefined; return p && p.slot === slot ? p : undefined; } };
}
const table = (ix: AvatarIndex) => { let t = tables.get(ix); if (!t) tables.set(ix, (t = makeTable(ix))); return t; };
/** a part of the two player kits (Chase / Elaine) */
export const playerKit = (p: PartDef) => p.donor === 'chase' || p.donor === 'elaine';
/** a hat goes over this hair: every full style; hair open on top only under a hat whose crown covers it */
export const hatFits = (hat: PartDef, hair: PartDef) => !!hat.hair?.includes(hair.id);

export type Why = Partial<Record<Slot, string>>;
export interface Resolved { look: Look; why: Why; notes: string[] }

/** The rules, with the reason for every refusal:
 *  - every required slot is filled (a part that doesn't exist falls back to the slot's default);
 *  - hair styled to go under a hat (open on top) always has a hat whose crown covers it;
 *  - the bottom may only be empty under a dress.
 *  The slot picked last (`prefer`) is kept when a slot that follows it can change (a hat appears for under-hat hair);
 *  otherwise the pick is refused and `why[prefer]` says why. */
export function resolveWhy(raw: Look, ix: AvatarIndex, prefer?: Slot): Resolved {
  const T = table(ix), L = cleanLook(raw), why: Why = {}, notes: string[] = [];
  const def = (slot: Slot) => T.get(ix.slots.find((s) => s.id === slot)?.default, slot) ?? T.of(slot)[0];
  L.face = (T.get(L.face, 'face') ?? def('face')).id;
  L.top = (T.get(L.top, 'top') ?? def('top')).id;
  const top = T.get(L.top, 'top')!;
  const bottom = T.get(L.bottom, 'bottom');
  if (!bottom) {
    if (!top.dress) { if (prefer === 'bottom' && !L.bottom) why.bottom = `${top.name} needs a bottom`; L.bottom = def('bottom').id; }
    else L.bottom = null;
  } else L.bottom = bottom.id;
  L.shoes = (T.get(L.shoes, 'shoes') ?? def('shoes')).id;
  L.bag = T.get(L.bag, 'bag')?.id ?? null;
  // hair, and a hat over it
  let hair = T.get(L.hair, 'hair') ?? def('hair');
  let hat = T.get(L.hat, 'hat');
  if (hat && !hatFits(hat, hair)) {
    if (prefer === 'hat') why.hat = `its crown doesn't cover ${hair.name}`;
    else if (prefer === 'hair') { notes.push(`${hat.name} taken off: its crown doesn't cover ${hair.name}`); }
    hat = undefined;
  }
  if (!hat && hair.fit === 'under-hat') {
    if (prefer === 'hat' && !L.hat) why.hat = `${hair.name} is styled to go under a hat`;
    // the same design of the hair donor's own cap when there is one, else any hat that covers it
    const was = T.get(raw.hat, 'hat'), design = was?.design !== undefined ? String(was.design).padStart(2, '0') : '00';
    hat = [T.get(`hat.${hair.donor}.${design}`, 'hat'), T.get(`hat.${hair.donor}.00`, 'hat'), T.get(`hat.${hair.donor}`, 'hat'), ...T.of('hat')].find((h) => h && hatFits(h, hair!));
    if (!hat) { hair = def('hair'); hat = T.get(L.hat, 'hat'); if (hat && !hatFits(hat, hair)) hat = undefined; }
  }
  L.hair = hair.id; L.hat = hat?.id ?? null;
  return { look: L, why, notes };
}

export const resolveLook = (raw: Look, ix: AvatarIndex, prefer?: Slot) => resolveWhy(raw, ix, prefer).look;

const SLOTS: Slot[] = ['face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'];
export interface Pick { ok: boolean; look: Look; why?: string; changed: Slot[]; notes: string[] }
/** One picker step: wear `id` in `slot` (null = none) over the current look. ok is false when the rules refuse it
 *  (`why` says why; the caller keeps the current look); `changed` lists the other slots that follow it. */
export function tryPick(cur: Look, ix: AvatarIndex, slot: Slot, id: string | null): Pick {
  const raw: Look = { ...cur };
  if (slot === 'body') raw.body = id === 'body.f' ? 'f' : 'm';
  else raw[slot] = id;
  const r = resolveWhy(raw, ix, slot);
  const kept = slot === 'body' ? r.look.body === raw.body : r.look[slot] === id;
  const why = r.why[slot] ?? (kept ? undefined : id ? 'the rules for this look refuse it' : 'this look needs one');
  return { ok: kept && !r.why[slot], look: r.look, why, changed: SLOTS.filter((s) => s !== slot && r.look[s] !== cur[s]), notes: r.notes };
}

/** A small seeded generator (mulberry32), so a numbered random look can be shown again. */
export function rng(seed: number) {
  // the seed is hashed first: plain mulberry32 gives neighbouring small seeds (1, 2, 3...) similar first draws
  let a = Math.imul((seed >>> 0) ^ 0x5bd1e995, 0x9e3779b1) >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next(); next();
  return next;
}

/** How many of the hair swatches are natural colours (the rest are bold); the palette lists them first. */
export const NATURAL_HAIR = 12;

/** A random look: any face, hair, top, bottom and shoes (a dress now and then without a bottom), a hat 40% of the time
 *  (always for hair styled for one), a bag 50%; skin from the palette, hair natural 80% / bold 20%, any eye colour. */
export function randomLook(ix: AvatarIndex, seed = (Math.random() * 2 ** 31) | 0): Look {
  const R = rng(seed), T = table(ix), pick = <X>(a: X[]) => a[Math.floor(R() * a.length) % Math.max(1, a.length)];
  const L: Look = { ...ix.defaultLook };
  L.body = R() < 0.5 ? 'm' : 'f';
  L.face = pick(T.of('face')).id;
  const hair = pick(T.of('hair'));
  L.hair = hair.id;
  const hats = T.of('hat').filter((h) => hatFits(h, hair));
  L.hat = hair.fit === 'under-hat' || R() < 0.4 ? pick(hats)?.id ?? null : null;
  const top = pick(T.of('top'));
  L.top = top.id;
  L.bottom = top.dress && R() < 0.5 ? null : pick(T.of('bottom')).id;
  L.shoes = pick(T.of('shoes')).id;
  L.bag = R() < 0.5 ? pick(T.of('bag')).id : null;
  const P = ix.palettes;
  L.skin = pick(P.skin);
  L.hairColour = R() < 0.8 ? pick(P.hair.slice(0, NATURAL_HAIR)) : pick(P.hair.slice(NATURAL_HAIR));
  L.iris = pick(P.iris);
  return resolveLook(L, ix);
}
