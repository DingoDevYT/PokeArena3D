import { ToonOutlinePassNode, Vector3, type Material, type NodeMaterial } from 'three/webgpu';
import { float, fract, max, positionWorld, screenCoordinate, smoothstep, step, uniform } from 'three/tsl';

/* The battle lens's see-through (docs/ui/visual-hud.md §5d.4): props near the camera, or on the line from it to your
   Pokemon, dissolve in an ordered dither (interleaved gradient noise), alpha-test style: no blending, no sorting.
   Battle3D.draw sets the uniforms every frame; `on` is 0 outside battles, which keeps every fragment.
   - Removed: anything within `near` of the lens (ramping in from 0.45 x near), and anything inside an `r` cylinder round
     the segment lens -> your Pokemon's body (widening to `rFocus` at a big body), except its last 15% (the foe hiding in
     grass stays hidden, and so do the blades at your own Pokemon's feet). The cylinder's core is cut whole; only its rim
     is stippled.
   - Tall grass (LENS_KEEP_GRASS) is low and the lens rides ~4 m up, so a sphere round the lens never reaches it: its near
     cut is a disc on the ground round the lens's foot instead, reaching to just short of your Pokemon and at least 3.5 m
     (`grass`, set from the lens-to-Pokemon distance each frame), so the foreground is clear; the clump at its feet stays.
   - The Power Plant's hall walls stand on the court's end lines (LENS_KEEP_SHELL): the lens may pass them, and once it has
     (`shell`), the part of the shell near it (above the floor) opens.
   - three applies a material's maskNode in the shadow pass too (Renderer._getShadowNodes), so a dissolved crown stops
     casting its shadow, consistent with what is on screen.
   - Ground, water and sky never get it (kit.ts done() picks the props). */
export const LENS = {
  on: uniform(0),
  cam: uniform(new Vector3()),
  focus: uniform(new Vector3()),
  near: uniform(2.2),
  r: uniform(0.85),
  /** the cylinder widens toward your Pokemon to this radius (half its height, Battle3D.draw), so a big body seen through
   *  cover isn't cut down to a 0.85 m window; never narrower than r */
  rFocus: uniform(0.85),
  /** tall grass: the radius (m, on the ground round the lens's foot) inside which it is cut; Battle3D.draw sets it */
  grass: uniform(3.5),
  /** ... but not within this radius of your Pokemon (its body's): a Pokemon standing in tall grass stays in it */
  foot: uniform(1),
  /** 1 while the lens is past one of the arena's wall lines (ArenaView.lensShell), so the wall between it and the court
   *  opens; 0 inside them, where the walls beside the lens are only backdrop (the court is convex: they can't hide the mon) */
  shell: uniform(0),
  /** where along the lens-to-focus segment the tube stops cutting (0.85: the last 15% keeps its cover), and the share of the
   *  tube's radius cut whole before its stippled rim (0.45). A cinematic that keeps the line to a subject clear (the foe's
   *  trainer behind tall grass in the intro) sets 0.97 / 0.8: the tube reaches the subject and its rim is a thin edge, not a
   *  0.6 m band of dither over the trainer's legs */
  tail: uniform(0.85),
  core: uniform(0.45),
};

const P = positionWorld, C = LENS.cam, F = LENS.focus, seg = F.sub(C);
const t = P.sub(C).dot(seg).div(max(seg.dot(seg), float(1e-4))).clamp(0, 1);
const nearCut = float(1).sub(smoothstep(LENS.near.mul(0.45), LENS.near, P.distance(C)));
const rr = LENS.r.add(LENS.rFocus.sub(LENS.r).max(0).mul(t));
const segCut = float(1).sub(smoothstep(rr.mul(LENS.core), rr, P.sub(C.add(seg.mul(t))).length())).mul(float(1).sub(smoothstep(LENS.tail, LENS.tail.add(0.13).min(1.001), t)));
const ign = fract(float(52.9829189).mul(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)))));
/** maskNode: true where the fragment stays */
export const LENS_KEEP = ign.greaterThanEqual(max(nearCut, segCut).mul(LENS.on));
// grass: the disc on the ground (cut whole within grass - 1.2 m, ramping out to `grass`) except round your Pokemon's own
// feet (`foot`), plus the sphere and the tube
const flat = P.xz.sub(C.xz).length();
const grassCut = float(1).sub(smoothstep(LENS.grass.sub(1.2), LENS.grass, flat)).mul(smoothstep(LENS.foot.mul(0.8), LENS.foot.mul(1.25), P.xz.sub(F.xz).length()));
export const LENS_KEEP_GRASS = ign.greaterThanEqual(max(max(nearCut, grassCut), segCut).mul(LENS.on));
// shell: everything above the floor (walls, the pipes and frames along them, the machines), cut whole within near and gone
// by 1.25 x near, so the hole round a lens at a wall has no stippled rim in the view; the floor (y 0) never opens
const shellCut = float(1).sub(smoothstep(LENS.near, LENS.near.mul(1.25), P.distance(C))).max(segCut).mul(step(0.05, P.y));
export const LENS_KEEP_SHELL = ign.greaterThanEqual(shellCut.mul(LENS.on).mul(LENS.shell));

/** Give a node material the dissolve (idempotent): `mask` is LENS_KEEP (props), LENS_KEEP_GRASS or LENS_KEEP_SHELL. */
export function lensMask(m: Material, mask = LENS_KEEP) {
  const n = m as NodeMaterial;
  if (!n.isNodeMaterial || n.maskNode === mask) return false;
  n.maskNode = mask;
  n.needsUpdate = true;
  return true;
}
const MASKS = new Set([LENS_KEEP, LENS_KEEP_GRASS, LENS_KEEP_SHELL]);

/* Toon props (the Let's Go arenas' cover) are inked by renderer.ts's toonOutlinePass: each toon mesh is drawn a second
   time as a back-face hull with the pass's own outline material, which knows nothing of the mask, so a dissolved prop would
   leave a solid ink silhouette behind. The pass already keeps one outline material per toon material that has a
   positionNode; masked ones get one of their own too, carrying the same mask. (three 0.187's ToonOutlinePassNode: if its
   private methods are ever renamed this does nothing, and kit.ts leaves toon props unmasked.) */
type OutlinePass = {
  _materialCache: Map<Material, NodeMaterial>;
  _createMaterial(): NodeMaterial;
  _onMaterialDispose: (e: unknown) => void;
  _getOutlineMaterial(m: NodeMaterial): NodeMaterial;
};
const proto = ToonOutlinePassNode.prototype as unknown as OutlinePass & { lensMasked?: boolean };
export const LENS_TOON = typeof proto._getOutlineMaterial === 'function' && typeof proto._createMaterial === 'function';
if (LENS_TOON && !proto.lensMasked) {
  const get0 = proto._getOutlineMaterial;
  proto._getOutlineMaterial = function (this: OutlinePass, m: NodeMaterial) {
    if (!m.maskNode || !MASKS.has(m.maskNode as never)) return get0.call(this, m);
    let o = this._materialCache.get(m);
    if (!o) {
      o = this._createMaterial();
      this._materialCache.set(m, o);
      m.addEventListener('dispose', this._onMaterialDispose as never);
    }
    if (o.maskNode !== m.maskNode || o.positionNode !== (m.positionNode ?? null)) {
      o.maskNode = m.maskNode; o.positionNode = m.positionNode ?? null; o.needsUpdate = true;
    }
    return o;
  };
  proto.lensMasked = true;
}
