/* The trainer customiser's data: public/avatar/index.json, written by tools/build-avatar.mjs (docs/customiser/README.md
   Phases 0 and 1, architecture.md §8.2). Phase 1: a full base body per body type, every top with every bottom (the outer
   layer wins where two overlap), any hair under any hat, and dye for skin, hair and eyes. */

export type Slot = 'body' | 'face' | 'hair' | 'hat' | 'top' | 'bottom' | 'shoes' | 'bag';
/** the three dye colours a look carries */
export type DyeKey = 'skin' | 'hairColour' | 'iris';

export interface MatDef {
  /** base colour texture (tex/<id>.webp) */
  t: string;
  /** dye mask (mask/<id>.webp): R skin, G hair (or, with g: 'fringe', the face's painted fringe shadow), B iris. None:
   *  the texture is worn as painted */
  m?: string;
  /** each mask channel's own painted colour (#rrggbb): the dye maps it onto the look's colour */
  ref?: [string | null, string | null, string | null];
  /** what the mask's G channel is: the hair; the fringe shadow an eye sheet paints (painted over with plain skin unless
   *  the face wears its own hair); or the scalp a face sheet paints with its own hair (that hair's colour with its own
   *  hair, plain skin with any other) */
  g?: 'hair' | 'fringe' | 'scalp';
  /** what the mask's B channel is: the iris (default), or on a face sheet the shadow its own fringe casts, painted in
   *  skin tone (dyed with the skin; painted over with plain skin unless the face wears its own hair) */
  b?: 'shadow';
  /** an eye sheet: rows of open / half / closed (blink); player faces: the grey iris layer, its mask and colour */
  eye?: { rows: number; iris?: string; irisMask?: string; irisRef?: string | null };
  /** false: no ink outline (eyes, mouth and teeth sit inside the face; a hull round them reads as a dark smudge) */
  ink?: false;
  /** false: loaded but not drawn. The mouth interior and teeth: in the bind pose they sit forward of the closed lips the
   *  face sheet paints (the game's own face clips close the jaw over them), so until face clips exist they stay hidden */
  show?: false;
}

export interface PartDef {
  id: string;            // stable: 'top.chase.06', 'top.misty'
  slot: Slot;
  name: string;
  src: string;           // credit: "Let's Go: Chase"
  donor: string;
  mesh: string;          // mesh/<mesh>.glb, shared by every design of the piece
  mats: MatDef[];        // one per primitive, in file order
  body?: 'm' | 'f';      // the base bodies
  design?: number;       // player-kit pieces: which of the game's 19 designs
  eyes?: 'player' | 'npc';
  fit?: 'full' | 'under-hat';   // hair: under-hat hair is open on top, so it needs a hat
  hair?: string[];       // hat: the hair it goes over (every full style; under-hat styles whose crown it covers)
  clip?: string;         // hat: its clip map (index.hats), which pulls hair in under the crown
  /** face: it keeps the fringe (and brim) shadow its sheet paints only with these; any other hair paints it over */
  shade?: { hair: string[]; hat?: string[] };
  /** face: its scalp cap (the skin that closes the head where the face mesh is open, the vertices from `from` on in
   *  primitive `prim`), pulled in under whatever hair and hat are worn (index.hairs, index.hats) */
  cap?: { prim: number; from: number };
  dress?: boolean;       // top: reaches over the hips, so the bottom is optional
  spread?: number;       // top or bottom: extra arm spread (degrees) for a bulky robe, a cape or a wide skirt (the wider of the two worn wins)
  chain?: 'hair' | 'bag' | 'top' | 'bottom' | 'hat';   // brings its own bones into that range of the skeleton
  tris: number;
  kb: number;
}

export interface Palette { skin: string[]; hair: string[]; iris: string[] }

export interface RigJoint { n: string; p: number; t: [number, number, number]; r: [number, number, number, number]; face?: 1 }

export interface HatClip { el0: number; step: number; rows: number; cols: number; r: string }

export interface AvatarIndex {
  v: 2;
  kit: 'lgpe';
  rig: { name: string; joints: RigJoint[]; cap: number; chainBase: Record<string, number>; chainMax: Record<string, number>; height: number };
  clips: string | null;
  /** the head's centre in the bind pose (metres): the hats' clip maps are measured from it */
  headC: [number, number, number];
  palettes: Palette;
  slots: { id: Slot; name: string; required?: boolean; default: string | null }[];
  defaultLook: Look;
  parts: PartDef[];
  presets: { id: string; name: string; look: Look }[];
  /** per garment mesh and body type: the body triangles it hides (bitset, base64) */
  occl: Record<string, Partial<Record<'m' | 'f', string>>>;
  /** 'outer|inner' (mesh ids, or body_m / body_f): how far the inner layer's points move in under the outer one */
  fit: Record<string, string>;
  hats: Record<string, HatClip>;
  /** per hair mesh: its inner surface seen from the head's centre (the same map as a hat's), which a face's scalp cap
   *  stays inside */
  hairs: Record<string, HatClip>;
  /** garment pairs that overlap ('top|bottom', 'shoes|bottom' mesh ids): which one is outside */
  outer: Record<string, string>;
  bodyTris: Record<'m' | 'f', number>;
}

/** A saved look: part ids per slot plus three colours. Small (well under 500 bytes) and safe to send. */
export interface Look {
  v: 2;
  kit: 'lgpe';
  body: 'm' | 'f';
  face: string | null;
  hair: string | null;
  hat: string | null;
  top: string | null;
  bottom: string | null;   // null only under a dress
  shoes: string | null;
  bag: string | null;
  skin: string;            // '#rrggbb'
  hairColour: string;
  iris: string;
}

export const LOOK_SLOTS: Exclude<Slot, 'body'>[] = ['face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag'];
