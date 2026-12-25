/* ?perf: a dev overlay for measuring the battle frame (docs/improve/perf-audit.md P0). Off, and free, unless the page URL has
   ?perf. Then:
   - GPU ms from timestamp queries (createRenderer asks for them; resolved every 10th frame to keep the readbacks cheap;
     Chrome quantises them to 0.1 ms without chrome://flags/#enable-webgpu-developer-features), one drawn frame's passes;
   - the frame interval and fps, from the rAF timestamps of frames that came from requestAnimationFrame (frames stepped by
     hand, as in the hidden test pane, have none: the overlay says "stepped"), and the JS from PRE_UPDATE to the end of the
     3D draw, split into spans: the sim (SCENE.update, between PRE_UPDATE and the draw), the bodies, the arena, the
     trainers, the effects, the juice director, the render call and the HUD head-cam;
   - draw calls and triangles per frame, node (shader) builds per frame and since GO!, renderer memory, the render scale;
   - A/B switches, ?perf=flat-terrain,flat-sky,no-shadow,no-bloom,no-soft,no-props: the GPU delta of each is that bucket's
     cost (renderer.ts view() leaves bloom out; Battle3D applies the rest to each arena it shows and says what each one
     found there: "n/a" when an arena has nothing it applies to, so a delta of 0 isn't read as a measurement);
     no-inkmerge puts back three's own ink pass and shadow map, one outline and one shadow draw per body part (ink.ts),
     for the draw-count delta; no-asyncwarm makes the load's warm-up frames create their pipelines synchronously, as three
     does (renderer.ts warmPipelines), and no-plainshadow gives every material its own shadow shader again (renderer.ts
     primeShadowNodes): PF5's A/Bs.
   Shown as p50 / p95 over the last 300 frames in a DOM <pre> (not the 2D canvas, so the probe doesn't add to what it
   measures); R3D.perf returns the same numbers. */
import type { Renderer } from './renderer';

const query = new URLSearchParams(location.search);
/** the page was opened with ?perf (or ?perf=switch,switch) */
export const PERF = query.has('perf');
export type PerfSwitch = 'flat-terrain' | 'flat-sky' | 'no-shadow' | 'no-bloom' | 'no-soft' | 'no-props' | 'no-inkmerge' | 'no-asyncwarm' | 'no-plainshadow';
const SWITCHES = new Set((query.get('perf') ?? '').split(',').map((s) => s.trim()).filter(Boolean));
/** an A/B switch is on (only ever under ?perf) */
export const perfSwitch = (k: PerfSwitch) => PERF && SWITCHES.has(k);

const N = 300;
class Ring {
  private buf = new Float64Array(N);
  private n = 0;
  private i = 0;
  last = 0;
  push(v: number) { this.buf[this.i] = this.last = v; this.i = (this.i + 1) % N; this.n = Math.min(N, this.n + 1); }
  stats() {
    if (!this.n) return { p50: 0, p95: 0, last: 0, n: 0 };
    const s = Array.from(this.buf.subarray(0, this.n)).sort((a, b) => a - b), at = (q: number) => s[Math.min(this.n - 1, Math.floor(q * this.n))];
    return { p50: at(0.5), p95: at(0.95), last: this.last, n: this.n };
  }
}
const SPANS = ['sim', 'mons', 'arena', 'trainers', 'vfx', 'juice', 'render', 'portrait'] as const;
type Span = (typeof SPANS)[number];
type Info = { frame: number; render: { drawCalls: number; triangles: number }; memory: { textures: number; geometries: number } };

class Perf {
  readonly on = PERF;
  private rings = new Map<string, Ring>();
  private open = new Map<string, number>();
  private t0 = 0;        // this frame's PRE_UPDATE
  private tPre = -1;     // the end of this frame's PRE_UPDATE (in a fight)
  private frameT = -1;   // the rAF timestamp of the last frame (core.js lastT)
  private rafT = -1;     // the timestamp the probe's last requestAnimationFrame callback got
  private probing = false;
  /** the last frame came from requestAnimationFrame (false: stepped by hand) */
  private real = false;
  /** what each A/B switch found on the arena on screen (Battle3D.perfSwitches): how many things it changed */
  private found: Partial<Record<PerfSwitch, number>> = {};
  private d0 = 0; private tri0 = 0; private b0 = 0;
  private builds = 0;    // node builds since the page loaded
  private sinceGo = 0;
  private battle: unknown = null;
  private frames = 0;
  private gpuBusy = false;
  private R?: Renderer;
  private el?: HTMLPreElement;
  /** the view's ink pass counts for its last render (ink.ts InkPassNode.stats), set by renderer.ts view() */
  ink: { merged: number; parts: number; single: number; shadowMerged: number; shadowParts: number } | null = null;

  private ring(k: string) { let r = this.rings.get(k); if (!r) this.rings.set(k, (r = new Ring())); return r; }

  /** PRE_UPDATE starts: the frame starts */
  frameStart() {
    if (!this.on) return;
    const now = performance.now();
    // The frame interval comes from the rAF timestamps core.js frame(t) gets (lastT), and only from frames rAF ran: a probe
    // queued here runs first in the next rAF batch (core.js queues its frame after PRE_UPDATE), so a real frame finds the
    // probe holding its own timestamp. A frame stepped by hand gets a made-up one (and in the hidden pane rAF never runs).
    const t = typeof lastT === 'number' ? lastT : now, real = t === this.rafT;
    if (real && this.real && t > this.frameT) this.ring('frame').push(t - this.frameT);
    this.real = real; this.frameT = t;
    if (!this.probing) { this.probing = true; requestAnimationFrame((ts) => { this.probing = false; this.rafT = ts; }); }
    this.t0 = now; this.tPre = -1;
  }

  /** Battle3D.perfSwitches: what each switch changed on the arena now on screen */
  switchesFound(found: Partial<Record<PerfSwitch, number>>) { if (this.on) this.found = found; }
  /** PRE_UPDATE is done in a fight: the sim runs next */
  preEnd() { if (this.on) this.tPre = performance.now(); }
  begin(k: Span) { if (this.on) this.open.set(k, performance.now()); }
  end(k: Span) { if (!this.on) return; const t = this.open.get(k); if (t !== undefined) this.ring(k).push(performance.now() - t); }

  /** the 3D draw starts (after any early return for a held or not-ready frame) */
  drawStart(R: Renderer) {
    if (!this.on) return;
    this.install(R);
    if (this.tPre >= 0) { this.ring('sim').push(performance.now() - this.tPre); this.tPre = -1; }
    const info = R.renderer.info as unknown as Info;
    // three files each pass's GPU timestamps under info.frame, which only its own rAF loop advances: frames stepped by hand
    // all fell in one bucket, and each readback summed every pass since the last one (10-100x a frame). Each drawn frame
    // gets its own, the node frame (three's loop sets info.frame to the very same value; nothing else reads it)
    const nf = (R.renderer as unknown as { _nodes?: { nodeFrame?: { frameId: number } } })._nodes?.nodeFrame?.frameId;
    if (nf !== undefined && info.frame !== nf) info.frame = nf;
    this.d0 = info.render.drawCalls; this.tri0 = info.render.triangles; this.b0 = this.builds;
  }

  /** the 3D draw is done; b is the battle it drew */
  drawEnd(R: Renderer, b: Battle) {
    if (!this.on) return;
    const info = R.renderer.info as unknown as Info, now = performance.now();
    // three resets these once a frame from its own rAF loop, never mid-draw: a drop means it reset just before this draw
    const dc = info.render.drawCalls, tr = info.render.triangles;
    this.ring('draws').push(dc >= this.d0 ? dc - this.d0 : dc);
    this.ring('tris').push(tr >= this.tri0 ? tr - this.tri0 : tr);
    const nb = this.builds - this.b0;
    this.ring('builds').push(nb);
    if (b !== this.battle) { this.battle = b; this.sinceGo = 0; }
    if (!b.demo && !((b.countdown ?? 0) > 0)) this.sinceGo += nb;
    if (this.t0) this.ring('js').push(now - this.t0);
    // GPU time: every 10th frame, one readback of the passes since the last (the newest frame's sum)
    const be = R.renderer.backend as unknown as { trackTimestamp?: boolean };
    if (++this.frames % 10 === 0 && be.trackTimestamp && !this.gpuBusy) {
      this.gpuBusy = true;
      R.renderer.resolveTimestampsAsync('render').then((ms) => { if (typeof ms === 'number' && ms > 0 && ms < 1000) this.ring('gpu').push(ms); }, () => {}).finally(() => { this.gpuBusy = false; });
    }
    if (this.frames % 15 === 0) this.show();
  }

  /** node builds: one per shader the renderer had to generate (a mid-fight stutter); wraps three's private hook once */
  private install(R: Renderer) {
    if (this.R) return;
    this.R = R;
    const nodes = (R.renderer as unknown as { _nodes?: { _createNodeBuilder?: (...a: unknown[]) => unknown } })._nodes;
    const make = nodes?._createNodeBuilder;
    if (nodes && typeof make === 'function') {
      const self = this;
      nodes._createNodeBuilder = function (this: unknown, ...a: unknown[]) { self.builds++; return make.apply(this, a); };
    }
  }

  /** the numbers (R3D.perf): p50 / p95 / last of each, over the last 300 frames */
  report() {
    if (!this.on) return null;
    const R = this.R, info = R?.renderer.info as unknown as Info | undefined, st = (k: string) => this.ring(k).stats();
    const spans: Record<string, ReturnType<Ring['stats']>> = {};
    for (const k of SPANS) spans[k] = st(k);
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    return {
      backend: R?.backend ?? '', scale: R?.scale ?? 1,
      /** the frames are stepped by hand (no rAF): frame ms and fps have no meaning, and GPU ms comes from a background page */
      stepped: !this.real,
      frame: st('frame'), gpu: st('gpu'), js: st('js'), spans, draws: st('draws'), tris: st('tris'),
      builds: { frame: st('builds'), sinceGo: this.sinceGo, total: this.builds },
      memory: { textures: info?.memory.textures ?? 0, geometries: info?.memory.geometries ?? 0, heapMB: heap ? heap / 1048576 : 0 },
      /** the last render's merged ink and shadow draws per body (ink.ts), and the parts they stand for */
      ink: this.ink ? { ...this.ink } : null,
      switches: [...SWITCHES],
      /** per switch, how many things it changed on the arena on screen (0: nothing there to change, shown "n/a") */
      found: { ...this.found },
    };
  }

  private show() {
    const r = this.report();
    if (!r) return;
    if (!this.el) {
      this.el = document.createElement('pre');
      this.el.id = 'perf-overlay';
      Object.assign(this.el.style, {
        position: 'fixed', left: '10px', top: '10px', zIndex: '60', margin: '0', padding: '8px 10px', pointerEvents: 'none',
        font: '11px/1.35 ui-monospace, Consolas, "Cascadia Mono", monospace', color: '#e8f4ff', background: 'rgba(1, 14, 34, 0.78)',
        borderRadius: '6px', whiteSpace: 'pre', fontVariantNumeric: 'tabular-nums',
      });
      document.body.appendChild(this.el);
    }
    const f = (v: number, d = 2) => v.toFixed(d).padStart(7);
    const row = (k: string, s: { p50: number; p95: number; n: number }, d = 2) => `${k.padEnd(10)}${s.n ? f(s.p50, d) + f(s.p95, d) : '-'.padStart(7) + '-'.padStart(7)}`;
    const k = (v: number) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(v));
    const rate = r.stepped ? 'stepped, no fps' : r.frame.p50 > 0 ? `${(1000 / r.frame.p50).toFixed(0)} fps` : '';
    const lines = [
      `?perf ${r.backend}  scale ${r.scale.toFixed(2)}  ${rate}`,
      `${''.padEnd(10)}${'p50'.padStart(7)}${'p95'.padStart(7)}`,
      row('frame ms', r.frame), row('gpu ms', r.gpu), row('js ms', r.js),
      ...SPANS.map((s) => row(' ' + s, r.spans[s])),
      `${'draws'.padEnd(10)}${k(Math.round(r.draws.p50)).padStart(7)}${k(Math.round(r.draws.p95)).padStart(7)}`,
      `${'tris'.padEnd(10)}${k(Math.round(r.tris.p50)).padStart(7)}${k(Math.round(r.tris.p95)).padStart(7)}`,
      `builds    ${r.builds.frame.last} now  ${r.builds.sinceGo} since GO  ${r.builds.total} all`,
      `memory    tex ${r.memory.textures}  geo ${r.memory.geometries}${r.memory.heapMB ? `  heap ${r.memory.heapMB.toFixed(0)} MB` : ''}`,
    ];
    // the bodies' merged draws: ink (parts it stands for, toon meshes still inked one by one) and shadow
    if (r.ink) lines.push(`ink       ${r.ink.merged} (${r.ink.parts} parts) +${r.ink.single}  shadow ${r.ink.shadowMerged} (${r.ink.shadowParts})`);
    // each switch with what it changed here: a count, or n/a when this arena has nothing it applies to
    const sw = r.switches.map((s) => { const n = r.found[s as PerfSwitch]; return n === undefined ? s : `${s} ${n > 0 ? n : 'n/a'}`; });
    for (let i = 0; i < sw.length; i += 3) lines.push((i ? '' : 'switches').padEnd(10) + sw.slice(i, i + 3).join('  '));
    this.el.textContent = lines.join('\n');
  }
}

export const perf = new Perf();
