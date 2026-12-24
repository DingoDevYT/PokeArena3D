import { BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry} from 'three/webgpu';
import { Fn, If, abs, atan, attribute, cameraFar, cameraNear, clamp, cos, dot, float, floor, fract, fwidth, length, linearDepth, max, min, mix, positionLocal, pow, sin, smoothstep, sqrt, step, time, uv, vec2, vec3, vec4, viewportLinearDepth } from 'three/tsl';

/* Every flat effect is a quad in one of two instanced batches (one draw call each): the GROUND layer (decals,
   telegraphs, shockwaves on the floor, traps) draws before everything else, the AIR layer (particles, slashes,
   flashes, bolts) after. A quad is a centre plus two half-axis vectors (U, V), so the same instance can be a
   camera billboard, a velocity-stretched streak, a ground decal, a pillar or a slash plane at any angle: the CPU
   decides the axes, the shader only draws the shape. Shapes are procedural and toon-banded (edge -> main -> white
   core in hard steps) so they sit with the cel-shaded mons; output is premultiplied, so one draw mixes additive glow
   (alpha 0) and solid smoke / leaves / decals (alpha > 0). */

export const SH = {
  // particles
  glow: 0, ring: 1, spark: 2, smoke: 3, shard: 4, streak: 5, flame: 6, drop: 7, leaf: 8, petal: 9, bubble: 10, flake: 11, bolt: 12, burst: 13,
  zzz: 14, arrow: 15, bit: 16, crescent: 17, heart: 18, swirl: 19,
  // big flat shapes
  shock: 20, reticle: 21, disc: 22, crack: 23, scorch: 24, wet: 25, hole: 26, slash: 27, claw: 28, bite: 29, speed: 30, sigil: 31, vortex: 32,
  web: 33, lane: 34, flare: 35, pillar: 36, powder: 37, band: 38,
} as const;

const TAU = Math.PI * 2;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type F = any; // TSL node (its typings are too narrow for generic helpers)
const h1 = (x: F) => fract(sin(x.mul(12.9898)).mul(43758.5453));
const h2 = (v: F) => fract(sin(dot(v, vec2(127.1, 311.7))).mul(43758.5453));
/** cheap 2D value noise in [-1, 1] */
const vnoise = (p: F) => {
  const i: F = floor(p), f: F = fract(p), u: F = f.mul(f).mul(f.mul(-2).add(3));
  const a = h2(i), b = h2(i.add(vec2(1, 0))), c = h2(i.add(vec2(0, 1))), d = h2(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y).mul(2).sub(1);
};
const seg = (p: F, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const pa: F = p.sub(vec2(ax, ay)), k: F = dot(pa, vec2(dx, dy)).div(L2).clamp(0, 1);
  return length(pa.sub(vec2(dx, dy).mul(k)));
};
/** f where m is 1, far outside where m is 0 */
const gate = (f: F, m: F) => min(f, m.mul(20).sub(10));
const easeOut = (x: F) => float(1).sub(pow(float(1).sub(x.clamp(0, 1)), 3));

const shared: (MeshBasicNodeMaterial | undefined)[] = [];
/** The quad material for a layer (per-instance data lives on each layer's geometry). The air layer is soft: glow, smoke,
   flame and light shafts fade out where they would cut into the floor or a body, instead of a hard line. */
export function quadMaterial(soft = false) {
  const had = shared[+soft]; if (had) return had;
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
  const aP = attribute('aP', 'vec4'), aU = attribute('aU', 'vec4'), aV = attribute('aV', 'vec4'), aC = attribute('aC', 'vec4'), aD = attribute('aD', 'vec4');
  m.positionNode = aP.xyz.add(aU.xyz.mul(positionLocal.x)).add(aV.xyz.mul(positionLocal.y));

  m.colorNode = Fn(() => {
    const sh = floor(aP.w), seed = fract(aP.w).mul(1.1111), t = aU.w, aux = aV.w;
    const p = uv().mul(2).sub(1), x = p.x, y = p.y, r = length(p), a = atan(y, x);
    const f = float(-1).toVar(), g = float(-1).toVar(), k = float(1).toVar(), hard = float(1).toVar();
    const is = (n: number) => sh.lessThan(n + 0.5);
    If(is(SH.glow), () => { f.assign(float(1).sub(r)); hard.assign(0); })
      .ElseIf(is(SH.ring), () => { const w = mix(float(0.24), float(0.05), t); f.assign(float(1).sub(abs(r.sub(float(1).sub(w))).div(w))); })
      .ElseIf(is(SH.spark), () => { const q = sqrt(abs(p)); f.assign(max(float(1).sub(q.x.add(q.y)), float(1).sub(r.mul(3.2)))); g.assign(f.mul(1.5)); })
      .ElseIf(is(SH.smoke), () => {
        // domain-warped two-octave billow: puffs that churn and thin out as they rise, lit from above (a flipbook's look, no sheet)
        const q = p.mul(1.5).add(seed.mul(37)).add(vec2(0, t.mul(-0.9)));
        const w = vnoise(q.mul(0.8).add(vec2(5.2, 1.3)));
        const n = vnoise(q.add(w.mul(0.9))).mul(0.65).add(vnoise(q.mul(2.3).sub(w.mul(0.6))).mul(0.35));
        f.assign(float(0.95).sub(r).sub(n.mul(0.3)).sub(t.mul(t).mul(0.5)));
        g.assign(y.mul(0.3).add(0.5).add(n.mul(0.2))); hard.assign(0.4);
      })
      .ElseIf(is(SH.shard), () => { f.assign(float(1).sub(abs(x).mul(1.8).add(abs(y)))); g.assign(f.mul(1.3).add(0.15)); })
      .ElseIf(is(SH.streak), () => {
        const w = pow(x.add(1).mul(0.5).clamp(0, 1), 0.8).mul(0.85).add(0.15);
        f.assign(min(min(float(1).sub(abs(y).div(w)), float(1).sub(x).mul(3)), x.add(1).mul(1.5)));
        g.assign(f.mul(1.4).mul(x.add(1).mul(0.5)));
      })
      .ElseIf(is(SH.flame), () => {
        const wob = vnoise(vec2(y.mul(2.2).sub(time.mul(7)), seed.mul(50))).mul(0.22).mul(y.add(1).mul(0.5));
        const qx = x.add(wob), qy = y;
        const d = length(vec2(qx.mul(max(qy, 0).mul(1.7).add(1)), qy.mul(0.82).add(0.16)));
        // licks eat the tongue's edge as it ages
        const lick = vnoise(vec2(x.mul(2.6).add(seed.mul(31)), y.mul(2.6).sub(time.mul(9)))).mul(0.16).mul(t.add(0.35));
        f.assign(float(1).sub(d).sub(t.mul(0.15)).sub(lick.max(0)));
        g.assign(f.mul(1.35).add(float(1).sub(y).mul(0.08))); hard.assign(0.6);
      })
      .ElseIf(is(SH.drop), () => {
        const d = length(vec2(x.mul(max(y, 0).mul(1.4).add(1)), y));
        f.assign(float(1).sub(d));
        g.assign(max(f.mul(0.75).add(0.2), float(1).sub(length(p.sub(vec2(-0.3, -0.05))).mul(4.5))));
      })
      .ElseIf(is(SH.leaf), () => {
        const w = float(1).sub(y.mul(y)).mul(0.5).max(0.0001);
        f.assign(min(float(1).sub(abs(x).div(w)), float(1).sub(abs(y))));
        g.assign(mix(float(0.2), float(0.6), smoothstep(0.04, 0.14, abs(x))).add(f.mul(0.1)));
      })
      .ElseIf(is(SH.petal), () => {
        const d = length(vec2(x.mul(1.45), y.add(0.12)));
        const notch = float(0.4).sub(length(p.sub(vec2(0, 1.0)))).max(0);
        f.assign(float(1).sub(d).sub(notch.mul(2.2)));
        g.assign(f.mul(1.1).add(0.25));
      })
      .ElseIf(is(SH.bubble), () => {
        const ring = float(1).sub(abs(r.sub(0.86)).div(0.12)), hl = float(1).sub(length(p.sub(vec2(-0.36, 0.36))).div(0.24));
        f.assign(float(1).sub(r));
        g.assign(max(max(ring, hl), 0.2));
        k.assign(max(max(ring, hl).clamp(0, 1), 0.22));
      })
      .ElseIf(is(SH.flake), () => {
        const s = Math.PI / 3, aq = abs(fract(a.div(s).add(0.5)).sub(0.5)).mul(s);
        const arm = float(1).sub(r.mul(sin(aq)).div(0.1));
        f.assign(max(min(arm, float(1).sub(r)), float(1).sub(r.mul(3.5))));
      })
      .ElseIf(is(SH.bolt), () => {
        const N = 6, xs = x.add(1).mul(0.5 * N), i = floor(xs), fr = fract(xs), st = floor(time.mul(22));
        const taper = sin(x.add(1).mul(Math.PI / 2));
        const j0 = h1(i.add(seed.mul(91)).add(st.mul(7.13))).sub(0.5), j1 = h1(i.add(1).add(seed.mul(91)).add(st.mul(7.13))).sub(0.5);
        const jag = mix(j0, j1, fr).mul(1.3).mul(taper);
        const d = abs(y.sub(jag));
        f.assign(gate(float(1).sub(d.div(0.2)), step(abs(x), 0.98)));
        g.assign(float(1).sub(d.div(0.11)));
      })
      .ElseIf(is(SH.burst), () => {
        const n = 9, sec = a.div(TAU).mul(n).add(seed.mul(7)), id = floor(sec), fr = fract(sec);
        const len = h1(id.add(seed.mul(13))).mul(0.55).add(0.45), spike = float(1).sub(abs(fr.sub(0.5)).mul(2));
        const R = pow(spike, 2.6).mul(len).mul(0.8).add(0.2);
        f.assign(float(1).sub(r.div(R)));
        g.assign(f.add(float(1).sub(r.mul(3)).max(0).mul(0.8)));
      })
      .ElseIf(is(SH.zzz), () => {
        const d = min(min(seg(p, -0.62, 0.7, 0.62, 0.7), seg(p, 0.62, 0.7, -0.62, -0.7)), seg(p, -0.62, -0.7, 0.62, -0.7));
        f.assign(float(1).sub(d.div(0.17))); g.assign(f.mul(0.5).add(0.45));
      })
      .ElseIf(is(SH.arrow), () => {
        const d = min(min(seg(p, -0.65, 0.0, 0.0, 0.62), seg(p, 0.0, 0.62, 0.65, 0.0)), min(seg(p, -0.65, -0.55, 0.0, 0.07), seg(p, 0.0, 0.07, 0.65, -0.55)));
        f.assign(float(1).sub(d.div(0.16))); g.assign(f.mul(0.6).add(0.4));
      })
      .ElseIf(is(SH.bit), () => { f.assign(float(1).sub(max(abs(x), abs(y)).div(0.8))); g.assign(f.add(0.3)); })
      .ElseIf(is(SH.crescent), () => {
        f.assign(min(float(1).sub(r), length(p.sub(vec2(-0.42, 0))).sub(0.86)).mul(3));
        g.assign(f.mul(1.4).add(x.mul(0.25)));
      })
      .ElseIf(is(SH.heart), () => {
        const q = p.mul(1.22).add(vec2(0, 0.18)), xx = q.x.mul(q.x), yy = q.y.mul(q.y);
        const e = xx.add(yy).sub(1), v = e.mul(e).mul(e).sub(xx.mul(yy).mul(q.y));
        f.assign(v.negate().mul(2.2)); g.assign(float(0.55).add(float(1).sub(length(p.sub(vec2(-0.3, 0.25))).mul(3)).max(0)));
      })
      .ElseIf(is(SH.swirl), () => {
        const s = sin(a.add(r.mul(7)).sub(time.mul(5)).mul(2));
        f.assign(s.sub(0.35).mul(float(1).sub(r)).mul(2.2)); g.assign(f.add(0.3));
      })
      // ---------------------------------------------------------------- big flat shapes
      .ElseIf(is(SH.shock), () => {
        const w = mix(float(0.5), float(0.05), pow(t, 0.65)), c = float(1).sub(w.mul(0.5));
        const n = vnoise(vec2(a.mul(2.5), seed.mul(40).add(t.mul(3))));
        f.assign(float(1).sub(abs(r.sub(c)).div(w.mul(0.5))).sub(n.max(0).mul(t).mul(1.3)));
        g.assign(f.mul(0.55).add(smoothstep(c.sub(w.mul(0.5)), c.add(w.mul(0.5)), r).mul(0.55)));
      })
      .ElseIf(is(SH.reticle), () => {
        const ring = float(1).sub(abs(r.sub(0.93)).div(0.055));
        const aq = abs(fract(a.div(Math.PI / 2).add(0.5)).sub(0.5)).mul(Math.PI / 2);
        const tick = min(float(1).sub(r.mul(sin(aq)).div(0.05)), min(r.sub(0.58).mul(12), float(0.86).sub(r).mul(12)));
        const dash = min(float(1).sub(abs(r.sub(0.74)).div(0.03)), step(0.5, fract(a.div(TAU).mul(18).add(time.mul(0.5)))).mul(2).sub(1));
        const rim = gate(float(1).sub(abs(r.sub(aux)).div(0.04)), step(0.02, aux));
        const lines = max(max(ring, tick), max(dash, rim));
        f.assign(max(lines, step(r, aux).mul(0.6).sub(0.1)));
        k.assign(max(smoothstep(0, 0.25, lines), step(r, aux).mul(0.3)));
        g.assign(max(lines, 0.35));
      })
      .ElseIf(is(SH.disc), () => {
        f.assign(float(1).sub(r).mul(4)); g.assign(smoothstep(0.72, 0.96, r).mul(0.6).add(0.32)); k.assign(mix(float(0.3), float(1), smoothstep(0.78, 0.95, r)));
      })
      .ElseIf(is(SH.crack), () => {
        const n = vnoise(p.mul(3).add(seed.mul(17)));
        const cr = smoothstep(0.88, 0.97, abs(sin(a.mul(5).add(n.mul(3)).add(seed.mul(9)))));
        f.assign(max(cr.mul(float(1).sub(r)).mul(1.6), smoothstep(0.38, 0.18, r.add(n.mul(0.1))).mul(0.9)).sub(0.02)); hard.assign(0); g.assign(0.2);
      })
      .ElseIf(is(SH.scorch), () => {
        const n = vnoise(p.mul(2.4).add(seed.mul(23)));
        f.assign(float(1).sub(r.add(n.mul(0.28)))); hard.assign(0.3); g.assign(n.mul(0.2).add(0.15));
      })
      .ElseIf(is(SH.wet), () => {
        const n = vnoise(p.mul(2).add(seed.mul(29)));
        f.assign(float(1).sub(r.add(n.mul(0.15))).mul(3)); g.assign(float(0.35).add(smoothstep(0.55, 0.0, length(p.sub(vec2(-0.25, 0.3)))).mul(0.4))); k.assign(0.6);
      })
      .ElseIf(is(SH.hole), () => { f.assign(float(1).sub(r.mul(1.05)).mul(4)); g.assign(smoothstep(0.6, 0.92, r).mul(0.6)); })
      .ElseIf(is(SH.slash), () => {
        const phi = atan(x, y), ph0 = -1.95, ph1 = 1.95, head = mix(float(ph0), float(ph1), easeOut(t.mul(2.4)));
        const along = head.sub(phi).div(1.9), inArc = step(0, along).mul(step(along, 1)).mul(step(ph0, phi));
        const ends = sin(phi.sub(ph0).div(ph1 - ph0).mul(Math.PI).clamp(0, Math.PI)).max(0);
        const w = pow(float(1).sub(along).clamp(0, 1), 0.7).mul(0.2).mul(sqrt(ends)).add(0.003);
        const d = abs(r.sub(float(0.8).add(along.mul(0.05))));
        f.assign(gate(float(1).sub(d.div(w)), inArc));
        g.assign(f.mul(float(1).sub(along.mul(0.55))).add(0.1));
      })
      .ElseIf(is(SH.claw), () => {
        const qx = x.add(y).mul(0.7071), qy = y.sub(x).mul(0.7071), head = mix(float(-1.1), float(1.1), easeOut(t.mul(2.6)));
        const along = head.sub(qx).div(1.7), vis = step(0, along).mul(step(along, 1)).mul(step(abs(qx), 0.95));
        const w = float(1).sub(along).clamp(0, 1).mul(0.1).mul(sqrt(float(1).sub(qx.mul(qx)).max(0))).add(0.004);
        const d = min(min(abs(qy.add(0.42)), abs(qy)), abs(qy.sub(0.42)));
        f.assign(gate(float(1).sub(d.div(w)), vis)); g.assign(f.mul(float(1).sub(along.mul(0.5))).add(0.1));
      })
      .ElseIf(is(SH.bite), () => {
        const cl = pow(t.mul(2.6).clamp(0, 1), 2), yj = mix(float(0.95), float(0.16), cl), ay = abs(y), xx = x.mul(x);
        const band = gate(float(1).sub(abs(ay.sub(yj.add(xx.mul(0.3)))).div(0.09)), step(abs(x), 0.85));
        const fx = min(min(abs(x.add(0.45)), abs(x)), abs(x.sub(0.45)));
        const fang = gate(float(1).sub(fx.div(0.15).add(yj.add(xx.mul(0.3)).sub(ay).div(0.34))), step(ay, yj.add(xx.mul(0.3))));
        f.assign(max(band, fang).mul(3)); g.assign(f.mul(0.4).add(0.45));
      })
      .ElseIf(is(SH.speed), () => {
        const sec = a.div(TAU).mul(60), id = floor(sec), fr = fract(sec);
        const on = step(0.42, h1(id.add(seed.mul(17)))), inner = h1(id.mul(1.7).add(seed.mul(5))).mul(0.45).add(0.28);
        const lw = float(0.16).mul(float(1).sub(r));
        const line = float(1).sub(abs(fr.sub(0.5)).div(lw.max(0.001)));
        f.assign(gate(min(min(line, r.sub(inner).mul(6)), float(1).sub(r).mul(6)), on));
        g.assign(f.mul(0.6).add(0.4));
      })
      .ElseIf(is(SH.sigil), () => {
        const ra = abs(r.sub(0.94)).div(0.03), rb = abs(r.sub(0.72)).div(0.025), rc = abs(r.sub(0.32)).div(0.025);
        const ang = a.add(time.mul(0.9)), rune = step(0.55, fract(ang.div(TAU).mul(20))).mul(step(0.77, r)).mul(step(r, 0.89));
        // hexagram: two triangles' edges
        const tri = (rot: number) => {
          const c = Math.cos(rot), s = Math.sin(rot); const qx = x.mul(c).sub(y.mul(s)), qy = x.mul(s).add(y.mul(c));
          const d0 = abs(qy.add(0.36)), d1 = abs(qy.mul(-0.5).add(qx.mul(0.866)).add(0.36)), d2 = abs(qy.mul(-0.5).sub(qx.mul(0.866)).add(0.36));
          return min(min(d0, d1), d2).add(step(0.72, r).mul(9));
        };
        const hex = min(tri(0), tri(Math.PI)).div(0.022);
        f.assign(max(max(float(1).sub(ra), float(1).sub(rb)), max(max(float(1).sub(rc), rune.mul(0.9)), float(1).sub(hex))));
        g.assign(f.mul(0.5).add(0.45));
      })
      .ElseIf(is(SH.vortex), () => {
        const ang = a.add(time.mul(aux)).add(r.mul(4.5)), s = sin(ang.mul(3)).mul(0.5).add(0.5);
        const flow = fract(r.mul(2.2).sub(time.mul(0.6)));
        const bands = smoothstep(0.5, 0.62, s.mul(0.65).add(flow.mul(0.35)));
        const rim = float(1).sub(abs(r.sub(0.94)).div(0.045));
        f.assign(max(bands.mul(2).sub(1).mul(0.6).min(float(1).sub(r).mul(5)), rim));
        k.assign(mix(float(0.55), float(1), rim.clamp(0, 1))); g.assign(max(bands.mul(0.55), rim).add(0.2));
      })
      .ElseIf(is(SH.web), () => {
        const s = TAU / 10, aq = abs(fract(a.div(s).add(0.5)).sub(0.5)).mul(s);
        const spoke = float(1).sub(r.mul(sin(aq)).div(0.022)), rl = float(1).sub(abs(fract(r.mul(5.5).add(sin(a.mul(10)).mul(0.06))).sub(0.5)).div(0.05));
        f.assign(gate(max(spoke, rl), step(r, 0.96))); g.assign(0.55);
      })
      .ElseIf(is(SH.lane), () => {
        const edge = float(1).sub(abs(abs(y).sub(0.9)).div(0.08));
        const dash = min(float(1).sub(abs(y).div(0.12)), step(0.45, fract(x.mul(aux).sub(time.mul(4)))).mul(2).sub(1));
        const lines = gate(max(edge, dash), step(x, 0.97));
        f.assign(max(lines, float(0.9).sub(abs(y)).mul(0.25).sub(0.02))); k.assign(max(smoothstep(0, 0.3, lines), 0.16)); g.assign(max(lines, 0.3));
      })
      .ElseIf(is(SH.flare), () => {
        const rh = float(1).sub(abs(y).div(float(1).sub(abs(x)).mul(0.07).add(0.004))), rv = float(1).sub(abs(x).div(float(1).sub(abs(y)).mul(0.07).add(0.004)));
        const dx = x.add(y).mul(0.7071), dy = y.sub(x).mul(0.7071), dl = float(0.72).sub(max(abs(dx), abs(dy)).mul(0.5));
        const rd = float(1).sub(min(abs(dx), abs(dy)).div(float(0.7).sub(max(abs(dx), abs(dy))).max(0).mul(0.06).add(0.003)));
        const rdg = gate(rd, step(0, dl));
        f.assign(max(max(rh, rv), max(rdg.mul(0.8), float(1).sub(r.mul(2.6))))); g.assign(f.mul(1.1)); hard.assign(0.6);
      })
      .ElseIf(is(SH.pillar), () => {
        const n = vnoise(vec2(x.mul(3).add(seed.mul(9)), y.mul(2.5).sub(time.mul(3.5))));
        f.assign(float(1).sub(abs(x).mul(n.mul(0.35).add(1.15))).mul(smoothstep(1, 0.45, y)).mul(smoothstep(-1, -0.85, y)));
        g.assign(f.mul(1.25).sub(abs(x).mul(0.3))); hard.assign(0.65);
      })
      .ElseIf(is(SH.powder), () => {
        const n = vnoise(p.mul(2.2).add(seed.mul(31)).add(vec2(time.mul(0.35), 0)));
        f.assign(float(1).sub(r.add(n.mul(0.25)).mul(1.05))); hard.assign(0.25); k.assign(0.75); g.assign(n.mul(0.3).add(0.45));
      })
      .Else(() => { // band: a soft glow strip, even along x (beam sheaths, light shafts)
        f.assign(float(1).sub(abs(y)).mul(smoothstep(1, 0.55, abs(x)))); hard.assign(0); g.assign(f.mul(0.6));
      });
    // derivatives only out here, in uniform control flow. The field is clamped first: only its zero crossing matters, and
    // fields with huge gradients (the flare's rays, divided by a width that shrinks to 0.004 at the quad's edge) made
    // fwidth so large that the anti-aliasing step gave ~50% coverage far outside the shape: a hard rectangle round it.
    f.assign(max(f, float(-1)));
    If(g.lessThan(-0.5), () => { g.assign(f); });
    const af = fwidth(f).mul(1.5).add(0.0015), ag = fwidth(g).mul(1.2).add(0.004);
    const cover = mix(f.mul(1.6).clamp(0, 1), smoothstep(af.negate(), af, f), hard);
    const b1 = mix(smoothstep(0.08, 0.5, g), smoothstep(float(0.3).sub(ag), float(0.3).add(ag), g), hard);
    const b2 = mix(smoothstep(0.5, 0.95, g), smoothstep(float(0.7).sub(ag), float(0.7).add(ag), g), hard);
    const c1 = aC.rgb, c2 = aD.rgb, add = aC.w;
    const peak = max(max(c1.r, c1.g), c1.b), peak2 = max(max(c2.r, c2.g), c2.b);
    const core = mix(c1, vec3(peak, peak, peak), 0.82).mul(1.3);
    // additive colour bands stay below the tone mapper's shoulder so they read saturated; only the core blooms white
    const s1 = mix(c1, c1.mul(min(float(1), float(0.7).div(peak.max(0.001)))), add), s2 = mix(c2, c2.mul(min(float(1), float(0.62).div(peak2.max(0.001)))), add);
    const col = mix(mix(s2, s1, b1), core, b2.mul(add.mul(0.85).add(0.15)));
    let A = cover.mul(aD.w).mul(k);
    if (soft) {
      // distance (m) between this fragment and the opaque scene behind it
      const gap = viewportLinearDepth.sub(linearDepth()).mul(cameraFar.sub(cameraNear));
      const isSoft = sh.lessThan(SH.glow + 0.5).or(sh.equal(SH.smoke)).or(sh.equal(SH.flame)).or(sh.equal(SH.powder)).or(sh.equal(SH.band)).or(sh.equal(SH.pillar)).or(sh.equal(SH.swirl));
      A = A.mul(mix(float(1), smoothstep(0, 0.3, gap), isSoft.select(float(1), float(0))));
    }
    return vec4(col.mul(A), A.mul(float(1).sub(add)));
  })();
  shared[+soft] = m;
  return m;
}

/** One instanced layer of quads, rewritten every frame (only the used range is uploaded). */
export class QuadBatch {
  readonly mesh: Mesh;
  n = 0;
  private P: Float32Array; private U: Float32Array; private V: Float32Array; private C: Float32Array; private D: Float32Array;
  private attrs: InstancedBufferAttribute[];

  constructor(readonly cap: number, renderOrder: number, soft = false) {
    const geo = new BufferGeometry().copy(new PlaneGeometry(2, 2));
    const mk = () => new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    const a = this.attrs = [mk(), mk(), mk(), mk(), mk()];
    ['aP', 'aU', 'aV', 'aC', 'aD'].forEach((n, i) => geo.setAttribute(n, a[i]));
    [this.P, this.U, this.V, this.C, this.D] = a.map((x) => x.array as Float32Array);
    this.mesh = new Mesh(geo, quadMaterial(soft));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    (this.mesh as Mesh & { count: number }).count = 0;
  }

  /** Append one quad; returns false when full. shape = shape id + seed (0..0.9). */
  push(px: number, py: number, pz: number, ux: number, uy: number, uz: number, vx: number, vy: number, vz: number,
    shape: number, t: number, aux: number, r: number, g: number, b: number, add: number, r2: number, g2: number, b2: number, alpha: number) {
    if (this.n >= this.cap || alpha <= 0.002) return false;
    const o = this.n++ * 4, P = this.P, U = this.U, V = this.V, C = this.C, D = this.D;
    P[o] = px; P[o + 1] = py; P[o + 2] = pz; P[o + 3] = shape;
    U[o] = ux; U[o + 1] = uy; U[o + 2] = uz; U[o + 3] = t;
    V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = aux;
    C[o] = r; C[o + 1] = g; C[o + 2] = b; C[o + 3] = add;
    D[o] = r2; D[o + 1] = g2; D[o + 2] = b2; D[o + 3] = alpha;
    return true;
  }

  /** Upload this frame's quads. An empty batch is hidden, not drawn with 0 instances: the soft layer's depth read
   *  (viewportLinearDepth) ends the scene pass and copies the depth buffer even for a draw of nothing (perf-audit P7). */
  flush() {
    const n = this.n;
    (this.mesh as Mesh & { count: number }).count = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}
