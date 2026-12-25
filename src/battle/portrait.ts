import { BackSide, Color, ColorManagement, DirectionalLight, Group, HalfFloatType, HemisphereLight, MeshBasicNodeMaterial, NeutralToneMapping, NodeMaterial, NoToneMapping, PerspectiveCamera, QuadMesh, RenderTarget, SRGBColorSpace, Vector2, Vector3, Vector4, type Material, type Object3D } from 'three/webgpu';
import { abs, cameraProjectionMatrix, float, length, luminance, max, min, mix, modelViewMatrix, normalize, normalLocal, positionLocal, renderOutput, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Renderer } from '../engine/renderer';
import type { Model } from '../engine/models';
import { findHead, type Head } from './anchor';
import type { MonView } from './mon';

/** The head-cam's render layer: the active Pokemon's meshes and the portrait's lights, nothing else. */
export const PORTRAIT_LAYER = 5;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const AZ = -0.42, EL = 0.1, FOV = 24; // 3/4 front from the Pokemon's right (it looks toward the screen's middle), a touch above
const INK = new Color(0.07, 0.05, 0.1); // renderer.ts's outline colour
const UP = new Vector3(0, 1, 0);
const RT_SIZE = 288;

/** a tile (CSS px); r: its corner radius, when the HUD gives one (za-theme publishes 6u, VISUAL-PLAN §1.4 / O9) */
type Rect = { x: number; y: number; w: number; h: number; r?: number };
type W = Window & { ZA_PORTRAIT_RECT?: Rect | null; ZA_PORTRAIT_LIVE?: boolean; zaHudS?: () => number };

/* The HUD head-cam: a live close-up of the player's active Pokemon in the bottom-left portrait tile (za-theme.js leaves
   the tile clear and publishes its rect in window.ZA_PORTRAIT_RECT). It is the battle's own model, so every clip, flinch,
   face, faint topple and send-out shows here as it happens.
   Two small draws after the main frame:
     1. the model alone (its root rendered as the scene, camera on PORTRAIT_LAYER only, its own key / fill / rim lights,
        ink outlines drawn the way renderer.ts's toonOutlinePass does them) into a tile-sized 4x MSAA target, transparent
        where the Pokemon isn't;
     2. that target onto the canvas inside the tile (viewport + scissor), over a Z-A pastel gradient tinted by the
        Pokemon's type, clipped to the tile's rounded corners, tone-mapped like the main view.
   No shadows, no bloom, nothing allocated per frame. The camera holds a fixed 3/4 angle to the body's facing and frames
   the head (anchor.ts findHead) by its size, eased so idle bobbing and aim turns don't jitter. On a faint it follows the
   topple part-way, then holds on the downed head, greyed out. */
// bodies whose idle holds a wing or arm across the face from the usual front 3/4: filmed from the other front 3/4
const OTHER_SIDE = new Set(['skarmory']);
/** A body's head (measured once per model) and which side the head-cam takes. */
// bodies with no head of their own to frame (a star, a clutch of eggs): the whole body, like the head-less rigs
const WHOLE_BODY = new Set(['staryu', 'starmie', 'exeggcute']);
// bodies that lie flat with their eyes on top (Stunfisk: 0.35 m tall, 2.8 x 3 m across): the frame's 1.25 x height cap made a
// 0.4 m close-up of one eye from near level, and the tile filled with a wall of hide. el: the camera's angle above level
// (radians); fh: the frame's least size in body heights (the cap rises with it)
const FRAMING: Record<string, { el: number; fh: number }> = { stunfisk: { el: 0.62, fh: 3.4 } };
type Framed = Head & { side?: number; el?: number; fh?: number };
// mon.ts measures a battle body's head ahead (faceSetup) without these: a head with no `side` yet takes them here (and a
// WHOLE_BODY species is measured again whole), or the battle's head-cam never saw the per-species framing
const headOf = (mod: Model): Framed => {
  const h = mod.root.userData.head as Framed | undefined, id = mod.sp?.id ?? '';
  if (h && h.side !== undefined) return h;
  const base = h && !WHOLE_BODY.has(id) ? h : findHead(mod.root, mod.spin, mod.height, WHOLE_BODY.has(id));
  return (mod.root.userData.head = Object.assign(base, { side: OTHER_SIDE.has(id) ? -1 : 1, el: FRAMING[id]?.el ?? EL, fh: FRAMING[id]?.fh ?? 0 }));
};

export class Portrait {
  private cam = new PerspectiveCamera(FOV, 1, 0.02, 80);
  // one fixed size, never resized: three kept drawing into the old extent for a while after a setSize (the shot came out
  // shrunk into a corner). 288 is ~1.5-2x the tile's canvas pixels at any HUD scale; the composite filters it down.
  private rt = new RenderTarget(RT_SIZE, RT_SIZE, { type: HalfFloatType, samples: 4, depthBuffer: true });
  private rig = new Group();
  private rim: DirectionalLight;
  private quad: QuadMesh;
  private outline: NodeMaterial;
  private thick = uniform(0.03);
  private u = {
    size: uniform(new Vector2(92, 92)), radius: uniform(18),
    top: uniform(new Color()), bottom: uniform(new Color()), glow: uniform(new Color()),
    ko: uniform(0), hurt: uniform(0), low: uniform(0), show: uniform(0), flip: uniform(0),
  };
  private model?: Model;
  private head?: Head;
  private yaw = 0;
  private rel = new Vector3();      // eased head centre relative to the body's position
  private hold = new Vector3();     // the head where the faint began
  private faintT = -1;
  private roll = 0;
  private hurtK = 0;
  private lastFlash = 0;
  private type = '';
  private tmpA = new Vector3();
  private tmpB = new Vector3();
  private tmpC = new Vector3();
  private tmpA2 = new Vector3(); private tmpB2 = new Vector3(); private tmpC2 = new Vector3(); private tmpD = new Vector3();
  private px = new Float32Array(0); private py = new Float32Array(0); private srt = new Float32Array(0);
  private F = 1;
  private look = new Vector3();
  private dir = new Vector3();
  private vp = new Vector4();
  private sc = new Vector4();
  private sz = new Vector2();
  private clear = new Color();
  private renderObject: Parameters<Renderer['renderer']['setRenderObjectFunction']>[0];
  live = false;
  /** draw calls the last head-cam pass made: 0 while its pipelines are still compiling (the tile then shows its backdrop alone) */
  draws = 0;

  constructor() {
    this.cam.layers.set(PORTRAIT_LAYER);
    // lights in the Pokemon's own frame (+Z its front): a warm key high on the camera's side, wide enough that the cel
    // ramp's terminator falls across the far cheek; sky / ground fill; a type-tinted rim from behind the far side that
    // lifts the silhouette off the pastel
    const key = new DirectionalLight(0xfff1de, 2.2); key.position.set(-1.7, 1.6, 0.7);
    this.rim = new DirectionalLight(0xffffff, 1.7); this.rim.position.set(1.5, 0.7, -1.3);
    const fill = new HemisphereLight(0xeef2ff, 0xcdb79c, 1.45); // the arenas' own sky / ground warmth (a cool bounce turns orange red)
    for (const l of [key, this.rim, fill]) { l.layers.set(PORTRAIT_LAYER); this.rig.add(l); }
    this.rig.add(key.target, this.rim.target);
    this.rig.name = 'portrait-lights';

    // ink outlines: renderer.ts's toonOutlinePass draws each toon mesh again, back faces pushed out along the normal
    const o = new NodeMaterial();
    o.side = BackSide; o.name = 'Portrait_Outline';
    const mvp = cameraProjectionMatrix.mul(modelViewMatrix);
    const pos = mvp.mul(vec4(positionLocal, 1)), pos2 = mvp.mul(vec4(positionLocal.add(normalLocal.negate()), 1));
    o.vertexNode = pos.add(normalize(pos.sub(pos2)).mul(this.thick).mul(pos.w));
    o.colorNode = vec4(vec3(INK.r, INK.g, INK.b), 1);
    this.outline = o;
    this.renderObject = (object, scene, camera, geometry, material, group, lightsNode, clipping) => {
      const r = this.R!;
      const m = material as Material & { isMeshToonNodeMaterial?: boolean; wireframe?: boolean };
      if (m.isMeshToonNodeMaterial && !m.wireframe && !(m.userData.baseTransparent)) r.renderObject(object, scene, camera, geometry, this.outline, group, lightsNode, clipping);
      r.renderObject(object, scene, camera, geometry, material, group, lightsNode, clipping);
    };

    // the composite: pastel gradient, the Pokemon over it, rounded corners
    const U = this.u, st = vec2(mix(uv().x, float(1).sub(uv().x), U.flip), uv().y); // flip: mirrored (the opponent's side faces the other way)
    const shot = texture(this.rt.texture, st);
    const px = st.mul(U.size), half = U.size.mul(0.5);
    const q = abs(px.sub(half)).sub(half).add(U.radius);
    const d = length(max(q, vec2(0, 0))).add(min(max(q.x, q.y), float(0))).sub(U.radius);
    const mask = float(1).sub(smoothstep(float(-0.8), float(0.8), d));
    // background: top -> bottom pastel, a soft light behind the head, a faint edge vignette; red pulses when hurt / low
    const gy = st.y.mul(0.85).add(st.x.mul(0.15));
    const cen = st.sub(vec2(0.46, 0.4)).mul(vec2(1, 1.15));
    let bg = mix(vec3(U.top as never), vec3(U.bottom as never), smoothstep(float(0), float(1), gy));
    bg = mix(bg, vec3(U.glow as never), smoothstep(float(0.55), float(0), length(cen)).mul(0.55));
    const edge = smoothstep(float(0.32), float(0.72), length(st.sub(0.5)));
    bg = bg.mul(float(1).sub(edge.mul(0.16)));
    const pulse = U.hurt.max(U.low.mul(edge.add(0.25)));
    bg = mix(bg, vec3(0.95, 0.16, 0.2), pulse.mul(0.55));
    // the Pokemon: un-premultiply, Neutral tone mapping and sRGB like the main view (not its vibrance: on these lit HDR
    // values it pushed channels below zero and turned Charizard's orange red), greyed out when KO'd
    const a = shot.a.clamp(0, 1).mul(U.show);
    let mon = renderOutput(vec4(shot.rgb.div(a.max(1e-4)), 1), NeutralToneMapping, SRGBColorSpace).rgb;
    mon = mix(mon, vec3(luminance(mon).mul(0.92)), U.ko.mul(0.8));
    let bgOut = renderOutput(vec4(bg, 1), NoToneMapping, SRGBColorSpace).rgb;
    bgOut = mix(bgOut, vec3(luminance(bgOut).mul(0.78)), U.ko.mul(0.85));
    const out = mix(bgOut, mon, a);
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    mat.colorNode = vec4(out, mask);
    mat.name = 'Portrait_Composite';
    this.quad = new QuadMesh(mat);
  }

  private R?: Renderer['renderer'];
  private tick = 0;

  /* No warm-up pass: drawn cold, every body tested (HOME, Scarlet/Violet, Pokemon-3D-api, Flowery) made its draws on its
     very first head-cam frame, during the send-out flash. (compileAsync can't help anyway: called with a render target
     set, it puts that target back on the renderer between its awaits, and the main view then draws into the tile.)
     `draws` still gates the composite, so a frame whose pipelines aren't ready shows the backdrop alone. */

  /** After the main view's render: draw the head-cam into the HUD tile, if the HUD shows one. Returns whether it drew. */
  draw(Rn: Renderer, mon: MonView | undefined, b: Battle, dt: number): boolean {
    const w = window as W, rect = w.ZA_PORTRAIT_RECT, mod = mon?.model;
    // a rect left over from a larger window (the HUD publishes it as it draws): off the canvas now, skip this frame
    const off = !!rect && (rect.x >= Rn.renderer.getSize(this.sz).x || rect.y >= this.sz.y);
    if (!rect || !mon || !mod || b.demo || rect.w < 8 || rect.h < 8 || off) { w.ZA_PORTRAIT_LIVE = this.live = false; return false; }
    const R = (this.R = Rn.renderer), m = activeMon(mon.side), e = mon.side.ent;

    // ---- a new body (swap, mega): measure its head, snap the camera
    let snap = false;
    if (mod !== this.model) {
      this.model = mod; snap = true; this.faintT = -1;
      if (!mod.root.userData.portrait) { mod.root.userData.portrait = true; mod.root.traverse((o: Object3D) => o.layers.enable(PORTRAIT_LAYER)); }
      this.head = headOf(mod);
    }
    const type = (m.sp?.types?.[0] ?? 'Normal') as string;
    if (type !== this.type) { this.type = type; this.tint(type); }
    const head = this.head!, H = mod.height;

    // ---- follow: body position exactly, the head's offset from it and the facing eased. The matrices are this frame's
    // already (MonView.update, then the main render): no second walk of the side here (perf-audit P13)
    const rootW = this.tmpA.setFromMatrixPosition(mon.root.matrixWorld);
    const headW = this.tmpB.copy(head.off).applyMatrix4(head.node.matrixWorld);
    const rel = headW.sub(rootW);
    if (m.fainted) {
      if (this.faintT < 0) { this.faintT = 0; this.hold.copy(this.rel); }
      this.faintT += dt;
      // follow the toppling head part of the way down, then hold: the body falls through the frame, the face stays in it
      // (never further than ~0.22 of the frame from the middle: a long neck swings Charizard's head a body length)
      if (this.faintT < 2.2) { // a flier keeps dropping after the topple
        const goal = this.tmpC.copy(rel).sub(this.hold).multiplyScalar(0.65).add(this.hold), off = goal.distanceTo(rel), lim = 0.22 * this.F;
        if (off > lim) goal.sub(rel).multiplyScalar(lim / off).add(rel);
        this.rel.lerp(goal, 1 - Math.exp(-dt * 10));
      }
    } else {
      this.faintT = -1;
      if (snap) { this.rel.copy(rel); this.yaw = mon.root.rotation.y; }
      else {
        this.rel.lerp(rel, 1 - Math.exp(-dt * 6));
        this.yaw += angDiff(mon.root.rotation.y, this.yaw) * (1 - Math.exp(-dt * 8));
      }
    }
    // on a faint, roll part-way with the body so the downed face isn't left lying on its side
    this.roll += ((m.fainted ? 0.4 * mod.body.rotation.z : 0) - this.roll) * (snap ? 1 : 1 - Math.exp(-dt * 6));
    this.aim(head, H, rootW, rect);

    // ---- status into the composite: hurt flash, low-HP pulse, KO grey
    if (e.flash > 0 && this.lastFlash <= 0) this.hurtK = 1;
    this.lastFlash = e.flash;
    this.hurtK = Math.max(0, this.hurtK - dt * 3.2);
    const hp = m.maxHp ? m.hp / m.maxHp : 1;
    this.u.hurt.value = this.hurtK * 0.8;
    this.u.low.value = !m.fainted && hp < 0.25 ? 0.18 + 0.14 * Math.sin(b.time * 5) : 0;
    this.u.ko.value += ((m.fainted ? clamp(this.faintT / 0.8, 0, 1) : 0) - this.u.ko.value) * (snap ? 1 : 1 - Math.exp(-dt * 8));

    // the tile's own corner radius (6u, VISUAL-PLAN §1.4 / O9): at 18u the picture's corners fell short of the tile's rim
    const S = typeof w.zaHudS === 'function' ? w.zaHudS() : rect.w / 92;
    this.u.flip.value = 0;
    this.tick = (this.tick + 1) % 2;
    this.pass(R, mod, rect, rect.r ?? 6 * S, snap || this.tick === 0 || m.fainted || this.hurtK > 0);
    w.ZA_PORTRAIT_LIVE = this.live = true;
    return true;
  }

  /** Point the camera at the head (this.rel from the body at rootW, facing this.yaw, rolled this.roll) for a tile of rect's shape. */
  /* Frame the head by its own silhouette as this camera sees it (head.cloud through the head bone, projected on the view
     plane; 6-94th percentile, so a stray fin or tongue can't swing it): the head fills the same share of every tile, its
     middle a little above the tile's, whatever the species - a big crest, a long neck or a head near the ground frame
     alike. Then the floor: the shot never reaches below the feet, so nothing floats in an empty tile (the head sits lower
     instead). A Pokemon that is all head (no head bone) is framed whole. */
  private aim(head: Framed, H: number, rootW: Vector3, rect: Rect) {
    const side = head.side ?? 1;   // the other front 3/4 for bodies that hide their face (OTHER_SIDE)
    const el = head.el ?? EL;      // a higher camera for the flat bodies (HEAD_EL)
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), lx = side * Math.sin(AZ) * Math.cos(el), lz = Math.cos(AZ) * Math.cos(el);
    this.dir.set(lx * cy + lz * sy, Math.sin(el), -lx * sy + lz * cy);                 // toward the camera
    const right = this.tmpA2.crossVectors(this.tmpB2.copy(this.dir).negate(), UP).normalize(), up = this.tmpB2.crossVectors(right, this.tmpC2.copy(this.dir).negate());
    // the head's extent across and up the view, about its anchor
    const node = head.node, M = node.matrixWorld, anchor = this.tmpC2.copy(head.off).applyMatrix4(M), n = head.cloud.length;
    const X = this.px.length >= n ? this.px : (this.px = new Float32Array(n)), Y = this.py.length >= n ? this.py : (this.py = new Float32Array(n));
    for (let i = 0; i < n; i++) { const p = this.tmpD.copy(head.cloud[i]).applyMatrix4(M).sub(anchor); X[i] = p.dot(right); Y[i] = p.dot(up); }
    const x0 = this.pct(X, n, 0.1), x1 = this.pct(X, n, 0.9), y0 = this.pct(Y, n, 0.1), y1 = this.pct(Y, n, 0.9);
    const share = head.kind === 'body' ? 0.8 : 0.46, asp = rect.w / Math.max(1, rect.h);
    const fh = head.fh ?? 0, cap = Math.max(1.25, fh) * H;   // a flat body's frame: at least fh heights (FRAMING)
    let F = clamp(Math.max((y1 - y0) / share, ((x1 - x0) / share) / asp * 0.85, 0.05, fh * H), 0.2 * H, cap);
    // the crown (ears, horns, crests, left out of the box so they can't pull the face off centre) still fits under the
    // tile's top edge: Noivern's ears made a tight close-up of half a face, Garchomp's fin and Goodra's horns were cut.
    // Widened at most 1.7x, so a giant crest can't shrink the face to nothing.
    if (head.kind !== 'body' && head.top > 0) F = Math.min(Math.max(F, (head.top + 0.04 * H - (y0 + y1) / 2) / 0.43), F * 1.7, cap);
    // the head box's middle 7% of the frame above the tile's middle (eye level reads naturally there), centred across
    this.look.copy(this.rel).add(rootW).addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2 - (head.kind === 'body' ? 0 : 0.07 * F));
    // never below the feet: lift the shot until the tile's bottom edge meets the ground under it
    const bottom = this.look.y - 0.5 * F * up.y;
    if (bottom < rootW.y && up.y > 0.2) this.look.addScaledVector(up, (rootW.y - bottom) / up.y);
    // the camera stays outside the body: past the furthest point of it toward the camera (Metagross's head sits in the middle
    // of a wide disc; a tight head shot put the lens inside it), zooming out as much as that needs
    const SM = head.spin.matrixWorld, nb = head.body.length;
    let reach = 0;
    for (let i = 0; i < nb; i++) reach = Math.max(reach, this.tmpD.copy(head.body[i]).applyMatrix4(SM).sub(this.look).dot(this.dir));
    const tanH = Math.tan((FOV * Math.PI) / 360);
    F = Math.max(F, ((reach + 0.06 * H) * 2 * tanH));
    this.F = F;
    const dist = (F * 0.5) / tanH;
    this.cam.position.copy(this.look).addScaledVector(this.dir, dist);
    this.cam.lookAt(this.look);
    if (this.roll) this.cam.rotateZ(this.roll);
    this.cam.near = Math.max(0.02, dist - H * 2); this.cam.far = dist + H * 3;
    this.cam.aspect = asp;
    this.cam.updateProjectionMatrix();
  }
  /** The q-th quantile of a[0..n): a sorted copy in a scratch typed array (numeric order, nothing allocated a frame) */
  private pct(a: Float32Array, n: number, q: number) {
    if (this.srt.length < n) this.srt = new Float32Array(n);
    const s = this.srt.subarray(0, n);
    s.set(a.subarray(0, n)); s.sort();
    return s[Math.floor((n - 1) * q)] ?? 0;
  }
  /** The two draws: the body alone into the target, then the target onto the canvas inside rect (rounded by radius CSS px). */
  private pass(R: Renderer['renderer'], mod: Model, rect: Rect, radius: number, redraw = true) {
    // ---- 1: the Pokemon into the tile-sized target (the HUD's in-battle tile skips this every other frame: step 2 shows
    // the last picture again, half the head-cam's cost for a small tile at 30 fps)
    const pr = R.getPixelRatio(), cw = Math.round(rect.w * pr), ch = Math.round(rect.h * pr);
    if (redraw || cw !== this.lastW || ch !== this.lastH) { this.lastW = cw; this.lastH = ch; this.shoot(R, mod, rect); }
    this.composite(R, rect, radius, pr, cw, ch);
  }
  private lastW = 0; private lastH = 0;
  private shoot(R: Renderer['renderer'], mod: Model, rect: Rect) {
    this.thick.value = 3.0 / rect.h; // ~1.5 CSS px of ink, a touch heavier than the main view's: the tile is small
    const fade = mod.fx.fade.value;
    mod.fx.fade.value = 1;           // the head-cam keeps a downed or blinking body solid
    mod.root.add(this.rig);
    const prevTarget = R.getRenderTarget(), prevObj = R.getRenderObjectFunction();
    R.getClearColor(this.clear); const clearA = R.getClearAlpha();
    try {
      R.setRenderTarget(this.rt);
      R.setClearColor(0x000000, 0);
      R.setRenderObjectFunction(this.renderObject);
      const calls = R.info.render.drawCalls;
      R.render(mod.root, this.cam);
      this.draws = R.info.render.drawCalls - calls;
    } finally {
      R.setRenderObjectFunction(prevObj);
      R.setClearColor(this.clear, clearA);
      R.setRenderTarget(prevTarget === this.rt ? null : prevTarget);
      this.rig.removeFromParent();
      mod.fx.fade.value = fade;
    }
  }
  private composite(R: Renderer['renderer'], rect: Rect, radius: number, pr: number, cw: number, ch: number) {
    // ---- 2: onto the canvas, inside the tile only. The scissor must lie inside the canvas as it is now: the HUD published
    // the rect during its last frame, and a window that shrank since (1080p -> 720p) leaves it partly or wholly outside,
    // which WebGPU rejects with the whole command buffer. The viewport keeps the tile's own rect, so the picture isn't squashed
    const sz = R.getSize(this.sz), sx = Math.max(0, rect.x), sy = Math.max(0, rect.y);
    const sw = Math.min(rect.x + rect.w, sz.x) - sx, sh = Math.min(rect.y + rect.h, sz.y) - sy;
    if (sw < 1 || sh < 1) return;
    this.u.show.value = this.draws > 0 ? 1 : 0;
    this.u.size.value.set(cw, ch); this.u.radius.value = radius * pr;
    R.getViewport(this.vp); R.getScissor(this.sc);
    const scTest = R.getScissorTest(), autoClear = R.autoClear, tm = R.toneMapping, cs = R.outputColorSpace;
    R.autoClear = false; R.toneMapping = NoToneMapping; R.outputColorSpace = ColorManagement.workingColorSpace;
    try {
      R.setViewport(rect.x, rect.y, rect.w, rect.h); R.setScissor(sx, sy, sw, sh); R.setScissorTest(true);
      this.quad.render(R);
    } finally {
      R.setViewport(this.vp.x, this.vp.y, this.vp.z, this.vp.w); R.setScissor(this.sc.x, this.sc.y, this.sc.z, this.sc.w); R.setScissorTest(scTest);
      R.autoClear = autoClear; R.toneMapping = tm; R.outputColorSpace = cs;
    }
  }

  /** A Pokemon outside any battle (the battle setup's team tiles): the same head-and-shoulders shot of its idling body, front
   *  3/4, on its type's pastel. The caller animates the model; dt eases the head's bob out of the framing. Returns whether it drew. */
  still(Rn: Renderer, mod: Model, rect: Rect, type: string, radius: number, dt: number, mirror = false): boolean {
    if (rect.w < 8 || rect.h < 8) return false;
    const R = (this.R = Rn.renderer);
    if (!mod.root.userData.portrait) { mod.root.userData.portrait = true; mod.root.traverse((o: Object3D) => o.layers.enable(PORTRAIT_LAYER)); }
    const head = headOf(mod);
    if (type !== this.type) { this.type = type; this.tint(type); }
    mod.root.updateMatrixWorld(true);
    const rootW = this.tmpA.setFromMatrixPosition(mod.root.matrixWorld);
    const rel = this.tmpB.copy(head.off).applyMatrix4(head.node.matrixWorld).sub(rootW);
    const ud = mod.root.userData as { stillRel?: Vector3 };
    if (!ud.stillRel) ud.stillRel = rel.clone(); else ud.stillRel.lerp(rel, 1 - Math.exp(-dt * 6));
    this.rel.copy(ud.stillRel); this.yaw = mod.root.rotation.y; this.roll = 0;
    this.aim(head, mod.height, rootW, rect);
    this.u.hurt.value = 0; this.u.low.value = 0; this.u.ko.value = 0; this.u.flip.value = mirror ? 1 : 0;
    this.pass(R, mod, rect, radius);
    return this.draws > 0;
  }

  /** Z-A's pastel tile (sky blue over rose), pulled toward the Pokemon's type colour. Stored linear. */
  private tint(type: string) {
    const tc = new Color(TYPE_COLOR[type] ?? '#a8a878');
    const white = new Color(1, 1, 1);
    this.u.top.value.set('#c4ecfd').lerp(tc, 0.16);
    this.u.bottom.value.set('#f4c4dc').lerp(tc, 0.3);
    this.u.glow.value.set('#ffffff').lerp(tc, 0.08);
    this.rim.color.copy(tc).lerp(white, 0.7);
  }

  dispose() { this.rt.dispose(); this.outline.dispose(); (this.quad.material as Material).dispose(); }
}
