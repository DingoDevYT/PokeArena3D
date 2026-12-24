import { Quaternion, type Bone, type Material, type Mesh, type Object3D, type Texture } from 'three/webgpu';
import { materials } from '../toon';
import type { AnimationController } from './AnimationController';

/* Faces: eyes and mouth, from whatever a model carries. MonView sets `expression`, `mouth` (and `jaw`) every frame;
   update() runs after the mixer, so the bone layers sit on top of the playing clip.

   EYE ATLAS (HOME rigs, Pokemon-3D-api Gen 8 models). 2 columns x 4 rows of cells, one cell drawn for both eyes. The
   layout is the same on every sheet checked (Charizard, Blastoise, Lucario, Garchomp, Dedenne, Snorlax, Bulbasaur):
       row 0  open          | angry (brows down)
       row 1  half-closed   | happy, closed ^ ^
       row 2  closed        | varies per species (a second angry eye, a worried one, a line): never used
       row 3  pained squint | solid red placeholder: never used
   Three ways in, by how the material maps it:
     fold   HOME, _ColorBaseU -0.5 with U x2 mirrored (827 of 919 eye materials): both eyes fold onto column 0 from
            opposite sides of u' = 0. Rows step V by 0.25. Column 1 is drawn pre-mirrored, so a plain +0.5 would show
            each eye flipped (an angry brow becomes a sad one); +1.0 instead gives fold(u' + 1) = 1 - |u'|, which lands
            both eyes in column 1 already flipped back - PokeSolo's per-fragment EYE_COL_CHUNK as a single offset.
     own    HOME, _ColorBaseU 0: each eye has its own column, so columns can't move (they'd swap the eyes) and row 3
            would paint one eye red. Rows 0-2 only.
     pair   Pokemon-3D-api cell meshes (UVs fill one 0.5 x 0.25 cell): rows step 0.25, columns 0.5 (the old path).
   strip    Pikachu (Ultimate Pokemon's): 1 column x 4 rows - open, half, closed, blank. Rows 0-2.

   MOUTH ATLAS (220 HOME rigs: Dedenne, Snorlax, Chikorita...; Pikachu's strip). Same fold mapping as the eyes:
       row 0  closed        | open, small
       row 1  open          | frown (the grimace)
       row 2  wide open     | often red
       row 3  closed, other | often red
   Pikachu's strip: closed, parted, open, wide.

   BONES (Scarlet/Violet and the Pokemon-3D-api Trinity rigs: eyelid bones; most rigs: a jaw). The clips the importer
   kept carry no material or UV tracks (the HOME .anim files have none at all), so poses are lifted from the model's own
   clips once per species: eyelids shut = the Blink clip's peak (else Sleep's), jaw open = the Roar clip's widest
   frame (else Attack_Special's). Each frame those bones are slerped from the clip's pose toward the lifted one. */
export const EXPRESSIONS = {
  neutral: [0, 0], sharp: [0, 1], half: [1, 0], happy: [1, 1], closed: [2, 0], pain: [3, 0], blink: [2, 0], wide: [0, 0],
} as const;
export type Expression = keyof typeof EXPRESSIONS;
export type Mouth = 'neutral' | 'open' | 'wide' | 'grimace' | 'smile' | 'pant';

const MOUTH: Record<Mouth, [number, number]> = { neutral: [0, 0], open: [1, 0], wide: [2, 0], grimace: [1, 1], smile: [1, 0], pant: [1, 0] };
const STRIP_MOUTH: Record<Mouth, number> = { neutral: 0, open: 2, wide: 3, grimace: 1, smile: 2, pant: 1 };
// how far each face shuts eyelid bones (0 open .. 1 the Blink clip's peak), and opens a jaw (0 the clip's .. 1 a full roar)
const LID: Record<Expression, number> = { neutral: 0, wide: 0, sharp: 0.3, half: 0.52, happy: 0.72, closed: 1, blink: 1, pain: 0.92 };
const JAW: Record<Mouth, number> = { neutral: 0, open: 0.5, wide: 1, grimace: 0.24, smile: 0.32, pant: 0.2 };
const IRIS = new Set<Expression>(['neutral', 'sharp', 'half', 'wide']); // lids open: the iris layer shows

export function expressionFor(clip: string): Expression {
  if (/attack|fight|buturi|tokusyu|roar/i.test(clip)) return 'sharp';
  if (/hit|damage|hurt/i.test(clip)) return 'pain';
  if (/faint|ko|down|sleep/i.test(clip)) return 'closed';
  if (/happy|hop/i.test(clip)) return 'happy';
  return 'neutral';
}

type Kind = 'fold' | 'own' | 'pair' | 'strip';
interface Cell { t: Texture; kind: Kind; u0: number; v0: number; iris?: { value: number } }
interface Drive { bone: Bone; target: Quaternion; base: Quaternion; wrote: Quaternion; has: boolean }
interface Lifted { lids: Map<string, Quaternion>; jaw: Map<string, Quaternion> }
const lifted = new WeakMap<object, Lifted>(); // per species (keyed on its shared Idle clip)

export class EyeController {
  private eyes: Cell[] = [];
  private mouths: Cell[] = [];
  private irises: Mesh[] = [];
  private lids: Drive[] = [];
  private jaws: Drive[] = [];
  private bound = false;
  expression: Expression = 'neutral';
  mouth: Mouth = 'neutral';
  /** extra jaw opening on top of the mouth's own (0..1), for rigs with a jaw */
  jaw = 0;
  blinking = true;
  private blinkT = 1.5 + Math.random() * 2.5;
  private blinkP = -1;   // 0..1 through a blink, -1 between
  private lidK = 0;
  private jawK = 0;
  private t = 0;

  constructor(private root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mat = materials(mesh)[0] as { map?: Texture | null; name: string; userData: Record<string, unknown> };
      const map = mat.map;
      if (!map) return;
      const base = map.userData.baseOffset as [number, number] | undefined;
      if (base) { // HOME binding (models.ts applyHomeBinding)
        const kind: Kind = Math.abs(base[0] + 0.5) < 1e-3 ? 'fold' : 'own';
        const cell = { t: map, kind, u0: base[0], v0: base[1], iris: mat.userData.irisVis as { value: number } | undefined };
        if (map.userData.eye) this.eyes.push(cell);
        else if (/mouth/i.test(mat.name)) this.mouths.push(cell);
        return;
      }
      if (/iris/i.test(map.name + mat.name)) { this.irises.push(mesh); return; }
      const span = uvSpan(mesh);
      if (!span) return;
      const [du, dv] = span;
      if (du > 0.35 && du <= 0.5 && dv > 0.08 && dv <= 0.25) this.eyes.push({ t: map, kind: 'pair', u0: map.offset.x, v0: map.offset.y });
      else if (du > 0.8 && dv > 0.15 && dv <= 0.26) {
        // a 1 x 4 strip: the mouth by name; cheeks / blush strips (Pikachu's BodyB) are body sheets, left alone
        if (/mouth/i.test(mat.name)) this.mouths.push({ t: map, kind: 'strip', u0: map.offset.x, v0: map.offset.y });
        else if (!/body|cheek|face/i.test(mat.name)) this.eyes.push({ t: map, kind: 'strip', u0: map.offset.x, v0: map.offset.y });
      }
    });
  }

  /** The materials of root whose maps a controller moves (eye and mouth cells, read as the constructor reads them): each
   *  copy of a body needs its own of these, and shares every other material with the other copies (models.ts spawnModel). */
  static faceMaterials(root: Object3D): Set<Material> {
    const c = new EyeController(root), maps = new Set([...c.eyes, ...c.mouths].map((x) => x.t)), out = new Set<Material>();
    root.traverse((o) => {
      const mat = (o as Mesh).isMesh ? materials(o as Mesh)[0] as Material & { map?: Texture | null } : undefined;
      if (mat?.map && maps.has(mat.map)) out.add(mat);
    });
    return out;
  }

  get found() { return this.eyes.length > 0 || this.lids.length > 0; }
  /** what this model's face can show, for the lab / QA */
  get sources() { return { eyes: this.eyes.map((e) => e.kind), mouth: this.mouths.map((m) => m.kind), lids: this.lids.length, jaw: this.jaws.length }; }

  /** Lift eyelid and jaw poses from the model's clips (once per species). Leaves the model on its idle. */
  bind(anim: AnimationController) {
    if (this.bound) return;
    this.bound = true;
    const bones: Bone[] = [];
    this.root.traverse((o) => { if ((o as Bone).isBone && !/mesh|lod/i.test(o.name)) bones.push(o as Bone); });
    const lidBones = bones.filter((b) => /eye_?lid/i.test(b.name));
    const jawBones = bones.filter((b) => /jaw/i.test(b.name));
    const idle = anim.actions.get(anim.idleName ?? '');
    if (!idle || (!lidBones.length && !jawBones.length)) return;
    let L = lifted.get(idle.getClip());
    if (!L) {
      L = { lids: new Map(), jaw: new Map() };
      const A = anim, sample = (name: string, set: Bone[]) => {
        const a = A.actions.get(name);
        if (!a || !set.length) return null;
        A.stopAll(); idle.reset().play(); idle.time = 0; A.mixer.update(0);
        const rest = set.map((b) => b.quaternion.clone());
        A.stopAll(); a.reset().play();
        const dur = a.getClip().duration, N = 24;
        let best = -1, bestD = 0, pose: Quaternion[] = [];
        for (let k = 0; k <= N; k++) {
          a.time = (k / N) * dur; A.mixer.update(0);
          let d = 0;
          set.forEach((b, i) => { d += b.quaternion.angleTo(rest[i]); });
          if (d > bestD) { bestD = d; best = k; pose = set.map((b) => b.quaternion.clone()); }
        }
        return best >= 0 && bestD > 0.12 ? pose : null; // under ~7 degrees all told: the clip doesn't really use them
      };
      const lid = sample('Blink', lidBones) ?? sample('Sleep', lidBones);
      if (lid) lidBones.forEach((b, i) => L!.lids.set(b.name, lid[i]));
      const jaw = sample('Roar', jawBones) ?? sample('Attack_Special', jawBones);
      if (jaw) jawBones.forEach((b, i) => L!.jaw.set(b.name, jaw[i]));
      anim.stopAll(); anim.play(anim.idleName!, 0); anim.mixer.update(0);
      lifted.set(idle.getClip(), L);
    }
    const drive = (b: Bone, q: Quaternion): Drive => ({ bone: b, target: q, base: new Quaternion(), wrote: new Quaternion(), has: false });
    this.lids = lidBones.filter((b) => L!.lids.has(b.name)).map((b) => drive(b, L!.lids.get(b.name)!));
    this.jaws = jawBones.filter((b) => L!.jaw.has(b.name)).map((b) => drive(b, L!.jaw.get(b.name)!));
  }

  update(dt: number) {
    this.t += dt;
    let face = this.expression;
    // blink: open eyes shut for ~0.15 s every few seconds (tired eyes blink slower and more often), half-way in and out
    const open = face === 'neutral' || face === 'sharp' || face === 'half' || face === 'wide';
    let blinkK = 0;
    if (this.blinking && open) {
      if (this.blinkP < 0) {
        this.blinkT -= dt;
        if (this.blinkT <= 0) this.blinkP = 0;
      }
      if (this.blinkP >= 0) {
        this.blinkP += dt / (face === 'half' ? 0.26 : 0.16);
        if (this.blinkP >= 1) {
          this.blinkP = -1;
          this.blinkT = Math.random() < 0.15 ? 0.12 : face === 'half' ? 1.4 + Math.random() * 1.6 : 2.6 + Math.random() * 3;
        } else {
          blinkK = Math.sin(this.blinkP * Math.PI);
          face = blinkK > 0.75 ? 'blink' : 'half';
        }
      }
    } else this.blinkP = -1;

    for (const c of this.eyes) {
      let [row, col] = EXPRESSIONS[face] as readonly [number, number];
      if (col && c.kind !== 'fold' && c.kind !== 'pair') { col = 0; if (face === 'happy') row = 2; } // no column art: happy = shut
      if (row === 3 && (c.kind === 'own' || c.kind === 'strip')) row = 2;                          // red cell / blank row
      this.cell(c, row, col);
      if (c.iris) c.iris.value = IRIS.has(face) ? 1 : 0;
    }
    for (const m of this.irises) m.visible = IRIS.has(face) && face !== 'half';

    // mouth: panting alternates open / shut about twice a second
    const mouth = this.mouth, pantShut = mouth === 'pant' && Math.sin(this.t * 13) < 0;
    for (const c of this.mouths) {
      if (c.kind === 'strip') { this.cell(c, pantShut ? 0 : STRIP_MOUTH[mouth], 0); continue; }
      let [row, col] = pantShut ? [0, 0] : MOUTH[mouth];
      if (c.kind === 'own') { col = 0; row = Math.min(row, 1); }
      this.cell(c, row, col);
    }

    // bones: eyelids toward their shut pose, the jaw toward its open one, eased so a blink or a gasp reads as motion
    if (this.lids.length) {
      const want = Math.max(LID[this.expression], blinkK);
      this.lidK += (want - this.lidK) * (1 - Math.exp(-dt * (want > this.lidK ? 40 : 22)));
      for (const d of this.lids) apply(d, this.lidK);
    }
    if (this.jaws.length) {
      const pant = mouth === 'pant' ? 0.12 * (0.5 + 0.5 * Math.sin(this.t * 13)) : 0;
      const want = Math.min(1, JAW[mouth] + pant + this.jaw);
      this.jawK += (want - this.jawK) * (1 - Math.exp(-dt * 16));
      for (const d of this.jaws) apply(d, this.jawK);
    }
  }

  private cell(c: Cell, row: number, col: number) {
    const t = c.t;
    if (c.kind === 'fold') t.offset.set(c.u0 + col, c.v0 + row * 0.25);
    else if (c.kind === 'own') t.offset.set(c.u0, c.v0 + row * 0.25);
    // Pokemon-3D-api cells: offsets are in mesh-UV atlas units; a map sampled at repeat 2 needs them scaled by its repeat
    else if (c.kind === 'pair') t.offset.set(c.u0 + col * 0.5 * t.repeat.x, c.v0 + row * 0.25 * t.repeat.y);
    else t.offset.set(c.u0, c.v0 + row * 0.25 * t.repeat.y);
  }
}

/* A bone the playing clip may or may not key: if nothing wrote it since our last frame, put back the clip's pose before
   adding ours again, or the offset would compound. */
function apply(d: Drive, k: number) {
  const q = d.bone.quaternion;
  if (d.has && q.equals(d.wrote)) q.copy(d.base);
  d.base.copy(q);
  if (k > 0.002) q.slerp(d.target, Math.min(1, k));
  d.wrote.copy(q); d.has = true;
}

/** The UV extent of a mesh's island (u span, v span), or null without UVs. */
function uvSpan(mesh: Mesh): [number, number] | null {
  const uv = mesh.geometry.getAttribute('uv');
  if (!uv) return null;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return [u1 - u0, v1 - v0];
}
