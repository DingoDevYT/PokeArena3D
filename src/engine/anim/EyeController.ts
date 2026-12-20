import type { Mesh, Object3D, Texture } from 'three/webgpu';
import { materials } from '../toon';

/* Game Freak eye atlas: 2 columns x 4 rows, each cell holding both eyes. An expression is a UV scroll of
   (col * 0.5, row * 0.25) from the shipped cell. [3,1] is a solid red placeholder in every model; never select it.
   On the official HOME rigs (texture.userData.eye) the eyes are mapped through the .mat's mirrored U and column
   offset; some rigs give each eye its own column, so a column shift there would swap the eyes onto each other's art
   (and can land on the red cell). HOME eyes only ever step ROWS; column expressions fall back to their row twin. */
export const EXPRESSIONS = {
  neutral: [0, 0], sharp: [0, 1], half: [1, 0], happy: [1, 1],
  closed: [2, 0], wide: [2, 1], blink: [3, 0],
} as const;
export type Expression = keyof typeof EXPRESSIONS;

const OPEN = new Set<Expression>(['neutral', 'sharp', 'wide', 'half', 'happy']); // lids open: the iris shows

export function expressionFor(clip: string): Expression {
  if (/attack|fight|buturi|tokusyu|roar/i.test(clip)) return 'sharp';
  if (/hit|damage/i.test(clip)) return 'blink';
  if (/faint|ko|down|sleep/i.test(clip)) return 'closed';
  if (/happy|hop/i.test(clip)) return 'happy';
  return 'neutral';
}

export class EyeController {
  private eyes: Texture[] = [];
  private homeEyes: { t: Texture; iris?: { value: number } }[] = [];
  private irises: Mesh[] = [];
  expression: Expression = 'neutral';
  blinking = true;
  private blinkT = 2 + Math.random() * 2;
  private closed = false;

  constructor(root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mat = materials(mesh)[0] as { map?: Texture | null; name: string; userData: Record<string, unknown> };
      const map = mat.map;
      if (!map) return;
      if (map.userData.eye) { this.homeEyes.push({ t: map, iris: mat.userData.irisVis as { value: number } | undefined }); return; }
      if (/iris/i.test(map.name + mat.name)) this.irises.push(mesh);
      else if (isAtlasCell(mesh)) this.eyes.push(map);
    });
  }

  get found() { return this.eyes.length > 0 || this.homeEyes.length > 0; }

  update(dt: number) {
    if (!this.found) return;
    let face = this.expression;
    if (this.blinking && (face === 'neutral' || face === 'sharp' || face === 'wide')) {
      this.blinkT -= dt;
      if (this.blinkT <= 0) {
        this.closed = !this.closed;
        this.blinkT = this.closed ? 0.11 : 3.5 + Math.random() * 2.5;
      }
      if (this.closed) face = 'blink';
    }
    const [row, col] = EXPRESSIONS[face];
    // Offsets are in mesh-UV atlas units; a map sampled at repeat 2 needs them scaled by its repeat.
    for (const t of this.eyes) t.offset.set(col * 0.5 * t.repeat.x, row * 0.25 * t.repeat.y);
    for (const m of this.irises) m.visible = OPEN.has(face) && face !== 'half';
    for (const { t, iris } of this.homeEyes) {
      const [u0, v0] = t.userData.baseOffset as [number, number];
      t.offset.set(u0, v0 + row * 0.25);
      if (iris) iris.value = OPEN.has(face) ? 1 : 0;
    }
  }
}

// An eye mesh's UVs fill exactly one atlas cell: ~0.5 wide, ~0.25 tall. Name-free, since several exports call it "Material #34".
function isAtlasCell(mesh: Mesh) {
  const uv = mesh.geometry.getAttribute('uv');
  if (!uv) return false;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return u1 - u0 > 0.35 && u1 - u0 <= 0.5 && v1 - v0 > 0.08 && v1 - v0 <= 0.25;
}
