import { NeutralToneMapping, Color, PCFShadowMap, RenderPipeline, WebGPURenderer, type Camera, type Scene } from 'three/webgpu';
import { dot, float, length, mix, renderOutput, saturation, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4, toonOutlinePass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

export interface View {
  pipeline: RenderPipeline;
  /** Battle-driven screen effects: a type-colour flash and the impact-frame strobe (0 off, 1 on, -1 inverted). */
  flash: { color: { value: Color }; amount: { value: number }; impact: { value: number } };
  /** cinematic dim (Mega Evolution): 0 off .. 1 the arena sinks to a dark violet round a lit centre */
  dim: { value: number };
  render(): void;
}

// WebGPURenderer falls back to WebGL 2 on its own when navigator.gpu is missing.
export async function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new WebGPURenderer({ canvas, antialias: false });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  await renderer.init();
  const cams = new Set<Camera>();
  // Render at most ~1080p-at-125% worth of pixels whatever the screen (a 1440p / 4K window at full DPR costs 2-4x for little
  // visible gain under outlines + bloom + FXAA); the browser scales the canvas up. autoScale() trims further if it's still slow.
  const BUDGET = 1920 * 1080 * 1.35;
  let scale = 1;
  const ratio = (w: number, h: number) => Math.max(0.5, Math.min(devicePixelRatio, 1.5, Math.sqrt(BUDGET / (w * h)))) * scale;
  const resize = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio(w, h));
    renderer.setSize(w, h, false);
    for (const c of cams) { const p = c as Camera & { aspect?: number; updateProjectionMatrix?: () => void }; if (p.aspect !== undefined) { p.aspect = w / h; p.updateProjectionMatrix?.(); } }
  };
  addEventListener('resize', resize);
  resize();
  // Dynamic resolution: call once per drawn frame. Sustained frames under ~55 fps drop the render scale (down to 60%);
  // running at the display's rate again brings it back a step at a time. (It used to wait for 72+ fps, which a 60 Hz
  // screen never shows: one rough patch - a first-load shader compile, a busy Mega - left the game blurrier for the rest
  // of the session.) It waits 10 s after a drop before trying higher (30 s if the drop came right after a step up, so a
  // scale that is truly too heavy doesn't bounce), 8 s between steps up. Gaps over 100 ms (tab hidden, a load) are ignored.
  let last = 0, acc = 0, n = 0, slow = 0, fast = 0, wait = 8, peak = 0, sec = 0, upAt = -1e9;
  const autoScale = () => {
    const now = performance.now(), dt = now - last; last = now;
    if (dt <= 0 || dt > 100) return;
    acc += dt; n++;
    if (acc < 1000) return;
    const fps = (n * 1000) / acc; acc = 0; n = 0;
    // thresholds follow the display: the best rate seen is its refresh (a 50 Hz screen never "fails" at 50 fps)
    peak = Math.max(peak, fps);
    slow = fps < Math.min(55, peak * 0.9) ? slow + 1 : 0; fast = fps >= Math.min(57.5, peak * 0.96) ? fast + 1 : 0;
    let next = scale; sec++;
    if (slow >= 2) { next = Math.max(0.6, scale - 0.1); wait = sec - upAt < 10 ? 30 : 10; }   // a step up that brought this on: wait longer
    else if (fast >= wait && scale < 1) { next = Math.min(1, scale + 0.05); upAt = sec; wait = 8; }
    if (next !== scale) { scale = next; slow = fast = 0; resize(); }
  };
  return {
    autoScale,
    get scale() { return scale; },
    renderer,
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2',
    /** A post chain for one scene + camera: toon ink outlines, bloom, vibrance, screen flash, impact frames. */
    view(scene: Scene, camera: Camera, opts: { outline?: number; bloom?: number } = {}): View {
      cams.add(camera); resize();
      const scenePass = toonOutlinePass(scene, camera, new Color(0.07, 0.05, 0.1), opts.outline ?? 0.0036, 1);
      const color = scenePass.getTextureNode('output');
      const glow = bloom(color, opts.bloom ?? 0.45, 0.35, 0.82);
      const flashColor = uniform(new Color(1, 1, 1)), flashAmt = uniform(0), impact = uniform(0);
      // saturation, not vibrance: vibrance pushes every channel away from the max, which crushes the green of a saturated orange (Charmander / Charizard came out red)
      let out = saturation(color.add(glow), 1.1);
      // cinematic dim: everything but a soft disc round the screen's middle (where the shot frames its subject) drops to a
      // desaturated deep violet, so the light show reads; the bloom of the effects themselves stays bright
      const dimAmt = uniform(0);
      const dd = length(screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1)));
      const lumC = dot(out, vec3(0.299, 0.587, 0.114));
      const darkBg = mix(vec3(lumC, lumC, lumC), out, 0.35).mul(0.3).add(vec3(0.035, 0.015, 0.07));
      out = mix(out, darkBg, dimAmt.mul(float(1).sub(smoothstep(0.62, 0.1, dd).mul(0.7))));
      out = mix(out, vec3(flashColor), flashAmt.mul(0.55));
      // impact frame: hard black / white, strobing to its negative
      const lum = out.dot(vec3(0.299, 0.587, 0.114));
      const bw = lum.greaterThan(0.33).select(float(1), float(0));
      const strobe = impact.lessThan(0).select(float(1).sub(bw), bw);
      out = mix(out, vec3(strobe), impact.abs());
      // FXAA on the finished (tone-mapped, sRGB) frame instead of 4x MSAA on the whole scene pass: far cheaper with this post chain
      const pipeline = new RenderPipeline(renderer);
      pipeline.outputColorTransform = false;
      pipeline.outputNode = fxaa(renderOutput(vec4(out, 1)));
      return { pipeline, flash: { color: flashColor, amount: flashAmt, impact }, dim: dimAmt, render: () => pipeline.render() };
    },
    resize,
  };
}
export type Renderer = Awaited<ReturnType<typeof createRenderer>>;
