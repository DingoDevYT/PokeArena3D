import { NeutralToneMapping, Color, PCFShadowMap, RenderPipeline, UnsignedByteType, Vector2, WebGPURenderer, type Camera, type Node, type Scene } from 'three/webgpu';
import { abs, atan, Discard, dot, float, floor, Fn, fract, length, mix, not, renderOutput, rtt, saturation, screenSize, screenUV, sin, smoothstep, step, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { PERF, perf, perfSwitch } from './perf';
import { inkPass, type InkPassNode } from './ink';

export interface View {
  pipeline: RenderPipeline;
  /** Battle-driven screen effects (the juice director's post state, battle3d.ts draw(); docs/improve/game-feel.md §4.3):
   *  color / amount: a full-screen flash, amount being the mix weight itself (0.30 at most for your own big move);
   *  impact: the Full impact frame, one inversion (1 hard black / white, -1 its negative, 0 off);
   *  lite: the Lite impact frame (0..1: 60% desaturated, 0.12 white);
   *  lines / impUV / impSeed: speed lines bursting from a screen point (screenUV, 0..1 from the top left), 0..1 strength. */
  flash: {
    color: { value: Color }; amount: { value: number }; impact: { value: number }; lite: { value: number };
    lines: { value: number }; impUV: { value: Vector2 }; impSeed: { value: number };
  };
  /** edge vignette: a colour over the edges only (hit edge flashes, the foe's big move, low HP), amount 0..1 at the corners */
  vig: { color: { value: Color }; amount: { value: number } };
  /** cinematic dim (Mega Evolution): 0 off .. 1 the arena sinks to a dark violet round a lit centre */
  dim: { value: number };
  /** letterbox (G2's cinematics): 0 off .. 1 a navy bar 9% of the screen's height over the top and the bottom */
  bars: { value: number };
  /** the bloom's strength and its luminance threshold (G3's sunny weather lowers it), both uniforms; null under ?perf=no-bloom */
  bloom: { strength: { value: number }; threshold: { value: number } } | null;
  /** Draw another scene + camera through this same chain (perf P17: the menus' Stage shares the battle's view, never
   *  rendering in the same frame); no arguments puts back the scene and camera the view was made for. */
  use(scene?: Scene, camera?: Camera): void;
  render(): void;
  /** the scene pass (ink.ts): one ink draw and one shadow-map draw per body; .merge = false is three's own toonOutlinePass
   *  and shadow map (A/B), .shadows = false the shadow map alone as three draws it, .stats the last render's merged draws */
  ink: InkPassNode;
}

/** The graphics presets (Settings > Graphics, OPTS.gfx; R3D.setQuality). budget: the most pixels drawn (the browser scales
 *  the canvas up); floor: how far autoScale may lower the render scale when frames run slow; auto: whether it does at all.
 *  Auto is the game as it always was; Performance draws 720p worth of pixels and may drop to half that; Quality draws up to
 *  1440p worth and never trims (flow-audit R7). */
export type Quality = 'auto' | 'performance' | 'quality';
const PRESETS: Record<Quality, { budget: number; floor: number; auto: boolean }> = {
  auto: { budget: 1920 * 1080 * 1.35, floor: 0.6, auto: true },
  performance: { budget: 1280 * 720, floor: 0.5, auto: true },
  quality: { budget: 2560 * 1440, floor: 1, auto: false },
};

/* The shadow map draws each material through three's shadow material with a colour node made for that material
   (Renderer._getShadowNodes: the map's alpha, through a reference node to it). That reference node makes its texture node
   the first time it is built, and the shadow shader's cache key counts that child: so every material's first shadow draw
   was keyed one way and every later one another. The warm-up copies (battle3d.ts load) held the first key, each fight's
   own bodies built the second afresh (109-137 shader builds at every fight start) and dropped it with the fight. Made up
   front, the node keys the same from the first draw.
   An opaque material with no alpha test or alpha map draws its shadow without its colour (PF5): that colour node only carries
   the alpha (vec4(0, colour.a)), and the sun's shadow map keeps depth alone (its colour target is read only for transmitted
   shadows, which this renderer leaves off), so it changed nothing drawn. But it held the material's whole colour graph (a
   terrain's noise, a prop's art direction), so each material built a shadow shader of its own: 10-20 more per new arena, all
   alike. Now an unmasked one has none, and a masked one (the lens dissolve, world/lens.ts: three cuts the shadow where it cuts
   the prop) keeps the same discard over a plain colour, one node per mask: they share a handful of shaders (by mask, side,
   skinning, instancing), across arenas too. ?perf=no-plainshadow (perf.ts) puts the per-material ones back, for the A/B. */
type RefNode = { node?: unknown; updateReference?(s: object): unknown; updateValue?(): void };
type ShadowMat = { transparent?: boolean; alphaTest?: number; alphaMap?: unknown; maskNode?: Node | null; maskShadowNode?: Node | null; castShadowNode?: unknown; transmission?: number; transmissionNode?: unknown; backdropNode?: unknown };
const depthOnly = (m: ShadowMat) => !m.transparent && !((m.alphaTest ?? 0) > 0) && !m.alphaMap && !m.castShadowNode
  && !((m.transmission ?? 0) > 0) && !m.transmissionNode && !m.backdropNode;
const maskedDepth = new Map<Node, Node>();
/** three's masked shadow colour (Renderer._getShadowNodes: the mask's discard, then the colour) over a constant colour */
const maskOnly = (mask: Node) => maskedDepth.get(mask) ?? maskedDepth.set(mask, Fn(() => { Discard(not(mask as Node<'bool'>)); return vec4(0, 0, 0, 1); })()).get(mask)!;
function primeShadowNodes(renderer: WebGPURenderer) {
  const R = renderer as unknown as { _getShadowNodes?: (m: object) => { colorNode: { traverse(cb: (n: RefNode) => void): void } | null; primed?: boolean } };
  const get = R._getShadowNodes;
  if (typeof get !== 'function') return;
  R._getShadowNodes = function (this: unknown, material: object) {
    const r = get.call(this, material);
    if (r && !r.primed) {
      r.primed = true;
      const m = material as ShadowMat, mask = m.maskShadowNode || m.maskNode;
      if (renderer.shadowMap.transmitted !== true && !perfSwitch('no-plainshadow') && depthOnly(m)) r.colorNode = mask ? maskOnly(mask) as never : null;
      // a ReferenceNode (r187 has no isReferenceNode flag): its uniform node is made on its first build or update
      r.colorNode?.traverse((n) => { if (n.node === null && n.updateReference && n.updateValue) { n.updateReference({}); n.updateValue(); } });
    }
    return r;
  };
}

/* Warm-up renders (battle3d.ts load and attach) draw a frame only so three builds every shader and pipeline it asks for. A
   render makes each new pipeline synchronously (device.createRenderPipeline), and the GPU process compiles those one after
   another on its main thread: a new arena's shadow and ink variants and a team's bodies, 100-200 of them, held it 5-10 s,
   and with it every frame of the page, the loading screen's too (PF5). Inside warmPipelines() three makes them with
   createRenderPipelineAsync instead, as compileAsync does: the GPU process compiles them on its worker threads, side by side,
   while frames go on. A draw whose pipeline is still compiling is skipped that frame (three's Pipelines.isReady), which a
   warm-up frame never shows. `draw` runs synchronously; the promise settles when every pipeline it started is ready. (The
   WebGL 2 fallback draws as before: its programs link in its own way.) */
type PipelineCache = { getForRender(ro: unknown, promises?: Promise<unknown>[] | null): unknown; updateForRender(ro: unknown): void };
export function warmPipelines(renderer: WebGPURenderer, draw: () => void): Promise<void> {
  const P = (renderer as unknown as { _pipelines?: PipelineCache })._pipelines;
  const gpu = !!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend && !perfSwitch('no-asyncwarm');
  if (!gpu || !P || typeof P.getForRender !== 'function' || typeof P.updateForRender !== 'function') { draw(); return Promise.resolve(); }
  const made: Promise<unknown>[] = [], own = Object.prototype.hasOwnProperty.call(P, 'updateForRender'), prev = P.updateForRender;
  P.updateForRender = function (this: PipelineCache, ro: unknown) { this.getForRender(ro, made); };
  try { draw(); } finally { if (own) P.updateForRender = prev; else delete (P as Partial<PipelineCache>).updateForRender; }
  return Promise.all(made).then(() => undefined);
}

// WebGPURenderer falls back to WebGL 2 on its own when navigator.gpu is missing.
export async function createRenderer(canvas: HTMLCanvasElement) {
  // ?perf (engine/perf.ts): GPU timestamp queries for the overlay's GPU ms
  // ?webgl: the WebGL 2 fallback on a machine that has WebGPU (a dev aid: test what browsers without it draw)
  const renderer = new WebGPURenderer({ canvas, antialias: false, trackTimestamp: PERF, forceWebGL: new URLSearchParams(location.search).has('webgl') });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  await renderer.init();
  primeShadowNodes(renderer);
  const cams = new Set<Camera>();
  // Render at most the preset's budget of pixels whatever the screen (Auto: ~1080p-at-125%; a 1440p / 4K window at full DPR
  // costs 2-4x for little visible gain under outlines + bloom + FXAA); the browser scales the canvas up. autoScale() trims
  // further if it's still slow.
  let quality: Quality = 'auto', preset = PRESETS.auto;
  let scale = 1;
  const ratio = (w: number, h: number) => Math.max(0.5, Math.min(devicePixelRatio, 1.5, Math.sqrt(preset.budget / (w * h)))) * scale;
  const resize = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio(w, h));
    renderer.setSize(w, h, false);
    for (const c of cams) { const p = c as Camera & { aspect?: number; updateProjectionMatrix?: () => void }; if (p.aspect !== undefined) { p.aspect = w / h; p.updateProjectionMatrix?.(); } }
  };
  addEventListener('resize', resize);
  resize();
  // Dynamic resolution: call once per drawn frame. It measures the frame rate (R3D.fps) under every preset; under Auto and
  // Performance, sustained frames under ~55 fps drop the render scale (down to the preset's floor: 60%, 50%);
  // running at the display's rate again brings it back a step at a time. (It used to wait for 72+ fps, which a 60 Hz
  // screen never shows: one rough patch - a first-load shader compile, a busy Mega - left the game blurrier for the rest
  // of the session.) It waits 10 s after a drop before trying higher (30 s if the drop came right after a step up, so a
  // scale that is truly too heavy doesn't bounce), 8 s between steps up. Gaps over 100 ms (tab hidden, a load) are ignored.
  let last = 0, acc = 0, n = 0, slow = 0, fast = 0, wait = 8, peak = 0, sec = 0, upAt = -1e9, fpsNow = 0;
  const autoScale = () => {
    const now = performance.now(), dt = now - last; last = now;
    if (dt <= 0 || dt > 100) return;
    acc += dt; n++;
    if (acc < 1000) return;
    const fps = fpsNow = (n * 1000) / acc; acc = 0; n = 0;
    if (!preset.auto) return;
    // thresholds follow the display: the best rate seen is its refresh (a 50 Hz screen never "fails" at 50 fps)
    peak = Math.max(peak, fps);
    slow = fps < Math.min(55, peak * 0.9) ? slow + 1 : 0; fast = fps >= Math.min(57.5, peak * 0.96) ? fast + 1 : 0;
    let next = scale; sec++;
    if (slow >= 2) { next = Math.max(preset.floor, scale - 0.1); wait = sec - upAt < 10 ? 30 : 10; }   // a step up that brought this on: wait longer
    else if (fast >= wait && scale < 1) { next = Math.min(1, scale + 0.05); upAt = sec; wait = 8; }
    if (next !== scale) { scale = next; slow = fast = 0; resize(); }
  };
  /** Switch the graphics preset (an unknown name is Auto); the render scale starts again from 1. Returns the preset now on. */
  const setQuality = (q: string): Quality => {
    const k: Quality = q === 'performance' || q === 'quality' ? q : 'auto';
    if (k === quality) return k;
    quality = k; preset = PRESETS[k];
    scale = 1; slow = fast = 0; upAt = -1e9; wait = 8;
    resize();
    return k;
  };
  return {
    autoScale,
    setQuality,
    get quality() { return quality; },
    /** frames per second over the last second the battle drew (autoScale's measurement); 0 before the first */
    get fps() { return fpsNow; },
    get scale() { return scale; },
    renderer,
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2',
    /** A post chain for one scene + camera: toon ink outlines, bloom, vibrance, screen flash, edge vignette, impact frames and
     *  speed lines. Every battle effect is a uniform on this one graph (game-feel §6): nothing is added or removed at run
     *  time, so no effect ever compiles a shader mid-fight. */
    view(scene: Scene, camera: Camera, opts: { outline?: number; bloom?: number } = {}): View {
      cams.add(camera); resize();
      // the ink outlines and the shadow map with one draw per body instead of one per mesh (ink.ts); ?perf=no-inkmerge is three's
      const scenePass = inkPass(scene, camera, new Color(0.07, 0.05, 0.1), opts.outline ?? 0.0036, 1);
      // own pass and shadow map
      if (perfSwitch('no-inkmerge')) scenePass.merge = false;
      perf.ink ??= scenePass.stats;   // the ?perf overlay's ink line: the first view's (the battle's, which the adventure and menus share)
      const color = scenePass.getTextureNode('output');
      // ?perf=no-bloom: the chain without it, so the GPU delta is bloom's cost
      const glow = perfSwitch('no-bloom') ? null : bloom(color, opts.bloom ?? 0.45, 0.35, 0.82);
      const flashColor = uniform(new Color(1, 1, 1)), flashAmt = uniform(0), impact = uniform(0), lite = uniform(0);
      const lines = uniform(0), impUV = uniform(new Vector2(0.5, 0.5)), impSeed = uniform(0);
      const vigCol = uniform(new Color(1, 1, 1)), vigAmt = uniform(0);
      // saturation, not vibrance: vibrance pushes every channel away from the max, which crushes the green of a saturated orange (Charmander / Charizard came out red)
      let out = saturation(glow ? color.add(glow) : color, 1.1);
      // cinematic dim: everything but a soft disc round the screen's middle (where the shot frames its subject) drops to a
      // desaturated deep violet, so the light show reads; the bloom of the effects themselves stays bright
      const dimAmt = uniform(0);
      const dd = length(screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1)));
      const lumC = dot(out, vec3(0.299, 0.587, 0.114));
      const darkBg = mix(vec3(lumC, lumC, lumC), out, 0.35).mul(0.3).add(vec3(0.035, 0.015, 0.07));
      out = mix(out, darkBg, dimAmt.mul(float(1).sub(smoothstep(0.62, 0.1, dd).mul(0.7))));
      // full-screen flash: the weight is the uniform itself (the battle sets 0.30 at most: your own big move). A colour uniform
      // is a vec3 in the shader; its node type just doesn't say so (vfx.ts reads its terrain colour the same way)
      out = mix(out, vec3(flashColor as never), flashAmt);
      // edge vignette: the colour over the edges and corners only, the middle (the crosshair, the fight) left clear
      out = mix(out, vec3(vigCol as never), vigAmt.mul(smoothstep(0.5, 1.05, dd)));
      // Lite impact frame: one frame 60% desaturated with a little white
      const lum = out.dot(vec3(0.299, 0.587, 0.114));
      out = mix(mix(out, vec3(lum, lum, lum), lite.mul(0.6)), vec3(1), lite.mul(0.12));
      // Full impact frame: one hard black / white frame, then one of its negative (impact 1, then -1), never a strobe
      const bw = lum.greaterThan(0.33).select(float(1), float(0));
      const inv = impact.lessThan(0).select(float(1).sub(bw), bw);
      out = mix(out, vec3(inv), impact.abs());
      // speed lines from the hit (the 2D game's impact frame, render.js): 120 angular sectors round impUV, about a quarter of
      // them lit, each a thin wedge (a manga concentration line: a hair at its inner end, ~7 px at the screen's edge) from its
      // own inner radius to its own outer one, so they burst rather than rule the screen (aspect-correct: they stay straight)
      const d = screenUV.sub(impUV).mul(vec2(screenSize.x.div(screenSize.y), 1)), r = length(d);
      const sec = atan(d.y, d.x).div(6.2832).add(0.5).mul(120), id = floor(sec);
      const on = step(0.74, fract(sin(id.mul(12.9898).add(impSeed)).mul(43758.5453)));
      const r0 = fract(sin(id.mul(78.233).add(impSeed)).mul(23421.631)).mul(0.16).add(0.07);
      const r1 = r0.add(0.3).add(fract(sin(id.mul(39.425).add(impSeed)).mul(17371.913)).mul(0.9));
      const thin = smoothstep(0.14, 0.04, abs(fract(sec).sub(0.5)));
      // white over the picture; over a black / white impact frame, the inverse of what is under them, so they cross both
      const ink = mix(vec3(1), vec3(1).sub(out), impact.abs());
      out = mix(out, ink, on.mul(thin).mul(smoothstep(r0, r0.add(0.08), r)).mul(smoothstep(r1, r1.sub(0.2), r)).mul(lines));
      // letterbox: the bars slide in from the top and bottom edges (their height is the uniform), the ZA navy
      const barsAmt = uniform(0), bh = barsAmt.mul(0.09), edge = float(1).sub(abs(screenUV.y.sub(0.5)).mul(2)).mul(0.5);
      out = mix(out, vec3(0.008, 0.03, 0.09), step(edge, bh).mul(step(0.001, bh)));
      // FXAA on the finished (tone-mapped, sRGB) frame instead of 4x MSAA on the whole scene pass: far cheaper with this post chain.
      // The finished frame is display-referred 8-bit from here on, so FXAA reads it from an 8-bit target, not the half-float
      // one fxaa() makes by default: half the bandwidth of a full-resolution pass (perf-audit P18)
      const pipeline = new RenderPipeline(renderer);
      pipeline.outputColorTransform = false;
      pipeline.outputNode = fxaa(rtt(renderOutput(vec4(out, 1)), null, null, { type: UnsignedByteType }));
      // the scene pass draws once per node frame: a second scene through the same chain within one frame would get the first
      // one's picture, so a render of another scene + camera than the last one this frame starts a node frame of its own
      const nf = (renderer as unknown as { _nodes: { nodeFrame: { frameId: number; update(): void } } })._nodes.nodeFrame;
      let lastId = -1, lastScene: unknown = null, lastCam: unknown = null;
      return {
        pipeline, ink: scenePass, flash: { color: flashColor, amount: flashAmt, impact, lite, lines, impUV, impSeed }, vig: { color: vigCol, amount: vigAmt },
        dim: dimAmt, bars: barsAmt, bloom: glow ? { strength: glow.strength, threshold: glow.threshold } : null,
        use: (s?: Scene, c?: Camera) => { scenePass.scene = s ?? scene; scenePass.camera = c ?? camera; },
        render: () => {
          if (nf.frameId === lastId && (scenePass.scene !== lastScene || scenePass.camera !== lastCam)) nf.update();
          lastId = nf.frameId; lastScene = scenePass.scene; lastCam = scenePass.camera;
          pipeline.render();
        },
      };
    },
    resize,
  };
}
export type Renderer = Awaited<ReturnType<typeof createRenderer>>;
