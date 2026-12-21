import { Color } from 'three/webgpu';

/* Colour language for every effect. Each type has a 4-step toon palette: core (white-hot centre), main (the type's
   colour), edge (darker rim band) and deep (shadow / smoke). Colours are linear RGB so they go straight into the
   instance attributes; additive effects multiply them up past 1 so bloom picks them out. */

export type RGB = [number, number, number];
const tmp = new Color();
const rgbCache = new Map<string, RGB>();
/** linear RGB of a css colour; cached, so it is free in per-frame code (never mutate the result) */
export const rgb = (css: string): RGB => { let v = rgbCache.get(css); if (!v) { tmp.set(css); v = [tmp.r, tmp.g, tmp.b]; rgbCache.set(css, v); } return v; };
export const WHITE: RGB = [1, 1, 1];
export const BLACK: RGB = [0, 0, 0];

export interface Pal { core: RGB; main: RGB; edge: RGB; deep: RGB }
const pal = (core: string, main: string, edge: string, deep: string): Pal => ({ core: rgb(core), main: rgb(main), edge: rgb(edge), deep: rgb(deep) });

export const PAL: Record<string, Pal> = {
  Normal: pal('#ffffff', '#fff4d6', '#c9b98a', '#6a6450'),
  Fire: pal('#fff6c8', '#ff9a1f', '#e8401a', '#3a1a10'),
  Water: pal('#f0fcff', '#52a8f0', '#1f5fd0', '#0d2a66'),
  Electric: pal('#ffffff', '#ffe25a', '#f0a000', '#4a3a00'),
  Grass: pal('#f2ffd8', '#84d95c', '#2f9a2a', '#163d12'),
  Ice: pal('#ffffff', '#aef4ff', '#4ab8e0', '#1a4a66'),
  Fighting: pal('#fff4e0', '#f08a45', '#cc3a30', '#4a1210'),
  Poison: pal('#fae0ff', '#b86ae2', '#7a2aa8', '#2a0e3a'),
  Ground: pal('#fff4d8', '#e6c070', '#a0742e', '#4a3418'),
  Flying: pal('#ffffff', '#d8ecff', '#8fb0ff', '#3a4a7a'),
  Psychic: pal('#fff0f8', '#f070b4', '#c02a78', '#4a0e2e'),
  Bug: pal('#faffd8', '#c4d844', '#6e8a10', '#2a3606'),
  Rock: pal('#fff4dc', '#d2b070', '#8a6a32', '#3a2a14'),
  Ghost: pal('#f0e4ff', '#9c7af0', '#5a2ab0', '#160a2a'),
  Dragon: pal('#eef4ff', '#8f7cf0', '#4a26d0', '#140a40'),
  Dark: pal('#ffe0f0', '#c04a8a', '#5a1a5a', '#0c0610'),
  Steel: pal('#ffffff', '#dce4f4', '#8a96b0', '#3a4050'),
  Fairy: pal('#fff4fc', '#f6a6d8', '#e05aa8', '#4a1a3a'),
};
export const palOf = (t: string) => PAL[t] ?? PAL.Normal;

/** Simple per-type behaviour families used by projectiles, auras and impacts. */
export type Fam = 'energy' | 'fire' | 'water' | 'elec' | 'dark' | 'goo' | 'ice' | 'rock' | 'leaf' | 'wind' | 'star';
const FAM: Record<string, Fam> = {
  Normal: 'energy', Fire: 'fire', Water: 'water', Electric: 'elec', Grass: 'energy', Ice: 'ice', Fighting: 'energy', Poison: 'goo',
  Ground: 'goo', Flying: 'wind', Psychic: 'energy', Bug: 'energy', Rock: 'rock', Ghost: 'dark', Dragon: 'fire', Dark: 'dark', Steel: 'energy', Fairy: 'energy',
};
export const famOf = (t: string) => FAM[t] ?? 'energy';

/** Colours of named sim cues (PMDO sheet names) when nothing better is known. */
const CUE_COL: [RegExp, string][] = [
  [/Fire|Flame|Ember|Lava|Heat|Burn|Red|Flare|Eruption/i, 'Fire'], [/Water|Aqua|Hydro|Bubble|Surf|Blue|Brine|Splash/i, 'Water'], [/Thunder|Spark|Electric|Shock|Volt|Yellow|Discharge|Charge_Beam/i, 'Electric'],
  [/Ice|Frost|Snow|Blizzard|Icicle/i, 'Ice'], [/Leaf|Grass|Petal|Seed|Green|Solar|Vine|Energy_Ball|Absorb/i, 'Grass'], [/Poison|Sludge|Acid|Toxic|Purple|Gunk/i, 'Poison'],
  [/Psych|Pink|Confus/i, 'Psychic'], [/Shadow|Ghost|Night|Curse/i, 'Ghost'], [/Dark|Black|Crunch|Bite/i, 'Dark'], [/Rock|Stone|Brown|Mud|Sand|Dust|Earth/i, 'Ground'],
  [/Dragon/i, 'Dragon'], [/Steel|Metal|Iron|Flash_Cannon/i, 'Steel'], [/Gust|Wind|Air|Feather/i, 'Flying'], [/Focus|Aura|Close_Combat|Fist|Punch|Chop/i, 'Fighting'],
];
export function cueType(name: string): string { for (const [r, t] of CUE_COL) if (r.test(name)) return t; return 'Normal'; }

/** Nearest type for a css colour (status traps, sim sparks). */
const TYPE_RGB = Object.entries(PAL).map(([t, p]) => [t, p.main] as const);
const cssCache = new Map<string, RGB>();
export function cssRGB(css: string): RGB { let v = cssCache.get(css); if (!v) { v = rgb(css); cssCache.set(css, v); } return v; }
export function nearestType(css: string): string {
  const c = cssRGB(css); let best = 'Normal', bd = Infinity;
  for (const [t, m] of TYPE_RGB) { const d = (m[0] - c[0]) ** 2 + (m[1] - c[1]) ** 2 + (m[2] - c[2]) ** 2; if (d < bd) { bd = d; best = t; } }
  return best;
}
export const lerp3 = (out: RGB, a: RGB, b: RGB, k: number): RGB => { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; };
