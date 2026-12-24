/* The director's synthesised sounds (docs/improve/PLAN.md AU2 items 4, 6-8; audio-audit §5.4, §6; game-feel 4.11, 4.12, 4.14):
   0 bytes of assets. Each builder takes the context and the node to play into, so the same code renders into an
   OfflineAudioContext to measure its level (AUDIO.debug.synth). Levels are set by K (below) so each lands where the mix wants it,
   measured as M max (BS.1770 momentary loudness, 400 ms) at the master with default sliders: the riser at full -22, the clash
   drone -20, the heartbeat -24, the victory stinger -16 and the defeat one -19 (music slider), the weather beds -34 (§6). */

/** gain trims, measured offline (OfflineAudioContext at 48 kHz, BS.1770 K-weighting, stereo out like the live graph, through
 *  the default slider's bus gain): before -> after M max (beds: integrated) in LUFS: riser at full -19.6 -> -22.0, drone
 *  -32.4 -> -20.0, heartbeat -25.0 -> -24.0, victory -12.8 -> -16.0, defeat -17.2 -> -19.0, rain -17.1 -> -34.0, sand
 *  -22.4 -> -34.0, snow -22.9 -> -34.0 */
export const K = { riser: 0.759, drone: 4.169, beat: 1.122, win: 0.692, lose: 0.813, rain: 0.143, sand: 0.263, snow: 0.279 };

const noiseCache = new WeakMap<BaseAudioContext, { pink: AudioBuffer; drops: AudioBuffer }>();
/** 4 s of looping pink noise (Paul Kellet's filter) and a droplet track (sparse 2-5 kHz pings) for the context (~10 ms to
 *  build: the director builds them while the game boots, not under the first weather bed) */
export function noise(ctx: BaseAudioContext) {
  let n = noiseCache.get(ctx);
  if (n) return n;
  const sr = ctx.sampleRate, len = Math.round(sr * 4);
  const pink = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: sr }), p = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, r = 0x2f6b1d3;
  const rnd = () => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return ((r >>> 0) / 4294967296) * 2 - 1; };
  for (let i = 0; i < len; i++) {
    const w = rnd();
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  // the loop's seam: the last 20 ms blend into the first
  const N = Math.round(sr * 0.02);
  for (let i = 0; i < N; i++) { const k = i / N; p[len - N + i] = p[len - N + i] * (1 - k) + p[i] * k; }
  const drops = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: sr }), d = drops.getChannelData(0);
  for (let j = 0; j < 46; j++) {
    const at = Math.floor(((rnd() + 1) / 2) * (len - sr * 0.03)), f = 2000 + ((rnd() + 1) / 2) * 3000, a = 0.25 + 0.75 * ((rnd() + 1) / 2);
    for (let i = 0; i < sr * 0.025; i++) d[at + i] += a * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (sr * 0.004));
  }
  noiseCache.set(ctx, (n = { pink, drops }));
  return n;
}

/** The heartbeat (game-feel 4.14): lub 55 Hz for 70 ms, dub 48 Hz for 60 ms 140 ms later at 0.7, each with a touch of its
 *  octave so small speakers carry it; scheduled whole at t (one call a beat, on juice.beat's lub) */
export function heartbeat(ctx: BaseAudioContext, out: AudioNode, t: number, g = 1) {
  const one = (t0: number, f: number, len: number, a: number) => {
    const e = new GainNode(ctx, { gain: 0 });
    e.connect(out);
    for (const [m, k] of [[1, 1], [2, 0.3]] as const) {
      const o = new OscillatorNode(ctx, { type: 'sine', frequency: f * m * 1.3 });
      o.frequency.setValueAtTime(f * m * 1.3, t0); o.frequency.exponentialRampToValueAtTime(f * m, t0 + 0.035);
      const h = new GainNode(ctx, { gain: k });
      o.connect(h).connect(e);
      o.start(t0); o.stop(t0 + len + 0.12);
    }
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(a, t0 + 0.006); e.gain.setTargetAtTime(0, t0 + 0.006 + len * 0.45, len / 4);
  };
  const A = 0.3 * K.beat * g;
  one(t, 55, 0.07, A); one(t + 0.14, 48, 0.06, 0.7 * A);
}

/** Your held shot's riser (game-feel 4.12): a saw through a resonant low-pass, 180 -> 540 Hz and 600 -> 3200 Hz following the
 *  charge (exponential, so the pitch climbs evenly), gain 0.025 -> 0.06; at full a shimmer (1320 Hz +-6 Hz) until it goes;
 *  off in 40 ms on the shot leaving or a cancel */
export class Riser {
  private o: OscillatorNode; private f: BiquadFilterNode; private g: GainNode;
  private s: OscillatorNode[]; private sg: GainNode;
  constructor(private ctx: BaseAudioContext, out: AudioNode, t: number) {
    this.o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 180 });
    this.f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 600, Q: 3 });
    this.g = new GainNode(ctx, { gain: 0 });
    this.o.connect(this.f).connect(this.g).connect(out);
    this.sg = new GainNode(ctx, { gain: 0 });
    this.sg.connect(out);
    this.s = [1314, 1326].map((hz) => { const o = new OscillatorNode(ctx, { type: 'sine', frequency: hz }); o.connect(this.sg); o.start(t); return o; });
    this.o.start(t);
  }
  /** pow 0..1 at time t (eased over ~30 ms, so 60 Hz steps don't zip) */
  set(pow: number, t: number) {
    const p = Math.max(0, Math.min(1, pow));
    this.o.frequency.setTargetAtTime(180 * 3 ** p, t, 0.03);
    this.f.frequency.setTargetAtTime(600 * (3200 / 600) ** p, t, 0.03);
    this.g.gain.setTargetAtTime((0.025 + 0.035 * p) * 2.2 * K.riser, t, 0.03);
    this.sg.gain.setTargetAtTime(p >= 1 ? 0.03 * 2.2 * K.riser : 0, t, 0.02);
  }
  stop(t: number) {
    this.g.gain.cancelScheduledValues(t); this.g.gain.setTargetAtTime(0, t, 0.013);
    this.sg.gain.cancelScheduledValues(t); this.sg.gain.setTargetAtTime(0, t, 0.013);
    for (const o of [this.o, ...this.s]) o.stop(t + 0.12);
  }
}

/** The clash drone (game-feel 4.11): two saws at 110 and 165 Hz through a band-pass at 400 + 1200 f (f: how far the contact
 *  point has been pushed toward the foe, 0..1), bending up 3 semitones while f > 0.6; gone within 80 ms of the clash ending */
export class Drone {
  private o: OscillatorNode[]; private bp: BiquadFilterNode; private g: GainNode;
  constructor(ctx: BaseAudioContext, out: AudioNode, t: number) {
    this.bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1000, Q: 1.6 });
    this.g = new GainNode(ctx, { gain: 0 });
    this.bp.connect(this.g).connect(out);
    this.o = [110, 165].map((hz) => { const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: hz }); o.connect(this.bp); o.start(t); return o; });
    this.g.gain.setValueAtTime(0, t); this.g.gain.linearRampToValueAtTime(0.05 * 2.5 * K.drone, t + 0.06);
  }
  set(f: number, t: number) {
    this.bp.frequency.setTargetAtTime(400 + 1200 * Math.max(0, Math.min(1, f)), t, 0.05);
    for (const o of this.o) o.detune.setTargetAtTime(f > 0.6 ? 300 : 0, t, 0.08);
  }
  stop(t: number) {
    this.g.gain.cancelScheduledValues(t); this.g.gain.setTargetAtTime(0, t, 0.018);
    for (const o of this.o) o.stop(t + 0.15);
  }
}

const NOTE = { C4s: 277.18, E4: 329.63, C5: 523.25, E5: 659.26, G5: 783.99, C6: 1046.5, E6: 1318.51, G6: 1567.98 };
const dB = (d: number) => 10 ** (d / 20);
/** one stinger note: a square at sq dB plus a sine at si dB, 5 ms attack, held len s, then a release of rel s */
function note(ctx: BaseAudioContext, out: AudioNode, hz: number, t: number, len: number, rel: number, sq: number, si: number) {
  const e = new GainNode(ctx, { gain: 0 });
  e.connect(out);
  for (const [type, d] of [['square', sq], ['sine', si]] as const) {
    const o = new OscillatorNode(ctx, { type, frequency: hz }), h = new GainNode(ctx, { gain: dB(d) });
    o.connect(h).connect(e); o.start(t); o.stop(t + len + rel + 0.05);
  }
  e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.005);
  e.gain.setValueAtTime(1, t + len); e.gain.linearRampToValueAtTime(0, t + len + rel);
}
/** The victory stand-in (audit §5.4): C5-E5-G5 at 110 ms a note, then a C6-E6-G6 chord held 0.7 s with a 250 ms release
 *  (squares at -18 dB and sines at -14, the chord's notes 4.8 dB down so it sums to one note's level), and a cymbal: white
 *  noise through a 5 kHz high-pass, decaying over 0.6 s, at -24. All through a 5 kHz low-pass to take the squares' fizz off. */
export function victory(ctx: BaseAudioContext, out: AudioNode, t: number) {
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5000, Q: 0.7 }), g = new GainNode(ctx, { gain: K.win });
  lp.connect(g).connect(out);
  [NOTE.C5, NOTE.E5, NOTE.G5].forEach((hz, i) => note(ctx, lp, hz, t + i * 0.11, 0.1, 0.02, -18, -14));
  const tc = t + 0.33;
  for (const hz of [NOTE.C6, NOTE.E6, NOTE.G6]) note(ctx, lp, hz, tc, 0.7, 0.25, -22.8, -18.8);
  const n = new AudioBufferSourceNode(ctx, { buffer: noise(ctx).pink }), hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 5000, Q: 0.7 }), cg = new GainNode(ctx, { gain: 0 });
  n.connect(hp).connect(cg).connect(g);
  cg.gain.setValueAtTime(0, tc); cg.gain.linearRampToValueAtTime(dB(-24) * 4, tc + 0.004); cg.gain.setTargetAtTime(0, tc + 0.004, 0.6 / 4);
  n.start(tc, Math.random() * 2); n.stop(tc + 0.9);
}
/** The defeat stand-in (audit §5.4): E4 -> C#4, 300 ms each, a triangle through a 2 kHz low-pass, then silence */
export function defeat(ctx: BaseAudioContext, out: AudioNode, t: number) {
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2000, Q: 0.7 }), g = new GainNode(ctx, { gain: 0.32 * K.lose });
  lp.connect(g).connect(out);
  [NOTE.E4, NOTE.C4s].forEach((hz, i) => {
    const o = new OscillatorNode(ctx, { type: 'triangle', frequency: hz }), e = new GainNode(ctx, { gain: 0 }), t0 = t + i * 0.3;
    o.connect(e).connect(lp);
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(1, t0 + 0.006);
    e.gain.setValueAtTime(1, t0 + (i ? 0.3 : 0.27)); e.gain.linearRampToValueAtTime(0, t0 + (i ? 0.45 : 0.3));
    o.start(t0); o.stop(t0 + 0.5);
  });
}

/** A weather bed (audit §6): rain is pink noise band-passed 0.6-6 kHz with droplet pings; sand and snow are noise through a
 *  band-pass breathing on a 0.1 Hz LFO (sand low and gritty, snow higher and softer). In over 2 s, out over 2 s. */
export class WeatherBed {
  readonly kind: string;
  private src: AudioScheduledSourceNode[] = [];
  private g: GainNode;
  constructor(ctx: BaseAudioContext, out: AudioNode, t: number, kind: 'rain' | 'sand' | 'snow') {
    this.kind = kind;
    const N = noise(ctx);
    this.g = new GainNode(ctx, { gain: 0 });
    this.g.connect(out);
    const loop = (b: AudioBuffer) => { const s = new AudioBufferSourceNode(ctx, { buffer: b, loop: true }); s.start(t, Math.random() * 3.5); this.src.push(s); return s; };
    if (kind === 'rain') {
      const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 600, Q: 0.6 }), lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6000, Q: 0.6 });
      loop(N.pink).connect(hp).connect(lp).connect(new GainNode(ctx, { gain: 0.9 * K.rain })).connect(this.g);
      loop(N.drops).connect(new GainNode(ctx, { gain: 0.05 * K.rain })).connect(this.g);
    } else {
      const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: kind === 'sand' ? 800 : 2200, Q: kind === 'sand' ? 0.8 : 0.6 });
      const am = new GainNode(ctx, { gain: (kind === 'sand' ? 1.3 * K.sand : 0.9 * K.snow) * 0.7 }), lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.1 });
      const depth = new GainNode(ctx, { gain: (kind === 'sand' ? 1.3 * K.sand : 0.9 * K.snow) * 0.3 });
      lfo.connect(depth).connect(am.gain); lfo.start(t); this.src.push(lfo);
      loop(N.pink).connect(bp).connect(am).connect(this.g);
    }
    this.g.gain.setValueAtTime(0, t); this.g.gain.setTargetAtTime(1, t, 2 / 3);
  }
  stop(t: number, fade = 2) {
    this.g.gain.cancelScheduledValues(t); this.g.gain.setTargetAtTime(0, t, fade / 3);
    for (const s of this.src) s.stop(t + fade * 1.5);
  }
}
