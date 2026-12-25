import { CanvasTexture, CustomBlending, DoubleSide, IcosahedronGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, SRGBColorSpace, Vector3, type Camera, type Object3D } from 'three/webgpu';
import { Fn, abs, atan, cameraPosition, cos, dot, float, mix, mx_noise_float, normalWorld, normalize, positionLocal, positionWorld, pow, sin, smoothstep, texture, time, uniform, uv, vec3, vec4 } from 'three/tsl';
import { MODE, SH, type Particles } from '../particles';
import type { Kit } from './kit';
import { OV } from './orbs';
import { LS, LaserRig } from './beams';
import { WHITE, rgb, type RGB } from './style';
import type { MonView } from '../mon';
import { motionScale } from '../juice';
import { rockNear, rocksBlock } from '../camera';

/* Mega Evolution, staged like the games (X / Y, Omega Ruby / Alpha Sapphire): the fight freezes and the arena sinks to a
   dark violet; the camera cuts to a slow orbit on the Pokemon; its Mega Stone glints; rainbow strands spiral in from
   all round in double helices and wrap the body; a prismatic cocoon of light closes over it, the body white-hot inside;
   the shell pulses and cracks... and shatters into rainbow crystal, the Mega form standing in the flash with the Mega
   mark flaring behind it, roaring, the ground ringing out in shockwaves; then the camera eases back to the fight.

   Timing is the sim's (B.mega.t, synced to guests): the shell breaks exactly when battle.js megaFlash swaps the species,
   which is the frame MonView swaps in the Mega model. Everything else here is looks only. */

/* The Mega Evolution sound (public/assets/sfx/mega-evolve.mp3) builds for 3.64 s to one big hit: that hit IS the evolution,
   so the charge lasts exactly that long and the shell breaks on it. The show was designed on a 1.7 s charge (DESIGN):
   its charge beats stretch to fit; the camera cut, the dim and the reveal keep their own pace. */
const MEGA_SFX = 'assets/sfx/mega-evolve.mp3', MEGA_SFX_HIT = 3.64, DESIGN = 1.7;
export const MEGA_CHARGE = MEGA_SFX_HIT, MEGA_END = MEGA_CHARGE + 0.95; // tools/sim-mega.mjs sets the sim to the same beats
/** the Key Stone beat on the trainer (s of the charge), and where the strands then start on the design timeline */
const KEY_END = 0.8, STRAND_T_KEY = 0.38;
const RAINBOW: RGB[] = ['#ff4d6d', '#ffa53a', '#ffe45c', '#5cff8a', '#4dd2ff', '#a77bff'].map(rgb);
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const backOut = (x: number) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const SN = 24; // points along a strand
const CORE: RGB = [1.7, 1.7, 1.75];

// the game's audio (public/ui/core.js, src/audio/install.ts). The cinematic's sound is a local presentation sound (AUDIO.fx,
// never forwarded): each side of an online match plays its own once, from the synced B.mega. The reveal cry is the sim's
// (battle.js megaFlash), which a host forwards to its guest, so the guest doesn't play one of its own (audio-audit F11).
declare const AUDIO: { play(src: string, vol?: number, rate?: number, x?: number): void; fx?(src: string, o?: { vol?: number; rate?: number }): unknown } | undefined;
const sfx = (src: string, vol: number, rate = 1) => { try { if (typeof AUDIO !== 'undefined') { if (AUDIO.fx) AUDIO.fx(src, { vol, rate }); else AUDIO.play(src, vol, rate); } } catch { /* no audio yet */ } };
interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; c: RGB; life: number; age: number; seed: number }

/** The Mega Evolution mark: the games' own symbol (public/assets/ui/mega-symbol.png, Bulbapedia's 56 x 74 copy), blown up
 *  to 512 with smooth colour and re-sharpened edges (alpha re-thresholded after the upscale), on a white halo and a soft
 *  glow. The texture fills in once the image has loaded (a fraction of a second, long before any Mega). */
function emblemTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace;
  const im = new Image();
  im.onload = () => {
    const g = cv.getContext('2d')!;
    const h = S * 0.8, w = (h * im.naturalWidth) / im.naturalHeight, x = (S - w) / 2, y = (S - h) / 2;
    // the symbol, upscaled smoothly, edges re-sharpened
    const sc = document.createElement('canvas'); sc.width = sc.height = S;
    const sg = sc.getContext('2d')!; sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
    sg.drawImage(im, x, y, w, h);
    const d = sg.getImageData(0, 0, S, S), p = d.data;
    for (let i = 3; i < p.length; i += 4) { const a = p[i] / 255, k = Math.min(1, Math.max(0, (a - 0.3) / 0.4)); p[i] = Math.round(k * k * (3 - 2 * k) * 255); }
    sg.putImageData(d, 0, 0);
    // a soft glow, a white halo hugging the shape, then the symbol
    const glow = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    glow.addColorStop(0, 'rgba(255,255,255,0.5)'); glow.addColorStop(0.4, 'rgba(215,195,255,0.2)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    const halo = document.createElement('canvas'); halo.width = halo.height = S;
    const hg = halo.getContext('2d')!; hg.drawImage(sc, 0, 0); hg.globalCompositeOperation = 'source-in'; hg.fillStyle = '#ffffff'; hg.fillRect(0, 0, S, S);
    g.save(); g.filter = 'blur(14px)'; g.drawImage(halo, 0, 0); g.drawImage(halo, 0, 0); g.restore();
    g.save(); g.filter = 'blur(3px)'; g.drawImage(halo, 0, 0); g.restore();
    g.drawImage(sc, 0, 0);
    t.needsUpdate = true;
  };
  im.src = `${import.meta.env.BASE_URL}assets/ui/mega-symbol.png`;
  return t;
}
const premul = (m: MeshBasicNodeMaterial) => { m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor; return m; };

export class MegaCine {
  private glowK = 0;
  /** G3's effect lights: how bright the closing cocoon is (0 when none shows), its centre into `out` */
  glow(out: Vector3) {
    const c = this.cocoon;
    if (!c.visible || c.position.y < -10) return 0;
    out.copy(c.position);
    return this.glowK;
  }
  private cocoon: Mesh;
  private emblem: Mesh;
  private u = { k: uniform(0), crack: uniform(0) };
  private eu = { k: uniform(0) };
  private shards: Shard[] = [];
  private cur: object | null = null;
  private broke = false;
  private glint = false;
  private cue = 0;   // which sound cues have played this Mega
  /** which way round the orbit sweeps (+1 the usual, -1 mirrored), picked once per Mega: 0 = not yet */
  private azSide = 0;
  private t = 0;
  private mon?: MonView;
  readonly camPos = new Vector3();
  readonly camLook = new Vector3();
  get active() { return this.cur !== null; }
  /** camera blend (0 = gameplay camera) and the arena dim, for battle3d this frame; fov: the shot's (the Key Stone beat's 40) */
  w = 0;
  dim = 0;
  fov: number | undefined = undefined;
  /** the Mega Evolving side's trainer (Battle3D sets it each frame): the Key Stone beat films it raising its wrist (G2 item 6) */
  trainer?: { root: Object3D; hand(out: Vector3, side?: 'R' | 'L'): Vector3 } | null;
  private wrist = new Vector3();
  private hasWrist = false;
  private flareT = 0;
  private tv = new Vector3();
  private strands: LaserRig[] = [];
  private sX = new Float32Array(SN); private sY = new Float32Array(SN); private sZ = new Float32Array(SN); private sR = new Float32Array(SN);
  private mainK: RGB[] = RAINBOW.map(() => [0, 0, 0] as RGB);

  constructor(root: Object3D) {
    const u = this.u;
    for (let i = 0; i < 6; i++) { const r = new LaserRig(root); r.mesh.visible = false; this.strands.push(r); }
    const m = premul(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false }));
    m.colorNode = Fn(() => {
      const p = positionLocal;
      const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(normalWorld);
      const fres = float(1).sub(abs(dot(N, V)));
      const flow = mx_noise_float(p.mul(2.2).add(vec3(0, time.mul(-1.6), time.mul(0.4))));
      // prismatic: the hue runs round the rim and up the shell, drifting
      const h = fres.mul(1.3).add(p.y.mul(0.55)).add(flow.mul(0.35)).add(time.mul(0.45));
      const prism = vec3(0.5, 0.5, 0.5).add(cos(h.mul(6.2832).add(vec3(0, 2.094, 4.189))).mul(0.5));
      // bright bands of light spiralling round it
      const band = pow(abs(sin(atan(p.z, p.x).mul(3).add(p.y.mul(5)).sub(time.mul(6)))), 16);
      // cracks: thin bright lines along the noise's zero crossings, spreading as it is about to break
      const cn = mx_noise_float(p.mul(3.4).add(vec3(7.3, 1.1, 4.2)));
      const crack = smoothstep(u.crack.mul(0.07), float(0), abs(cn)).mul(u.crack);
      const rim = pow(fres, 2.2);
      const body = float(0.14).add(rim.mul(0.95)).add(band.mul(0.55)).add(flow.mul(0.06));
      const col = mix(prism.mul(1.5), vec3(1.7, 1.7, 1.8), rim.mul(0.35)).mul(body).add(vec3(2.6, 2.5, 2.8).mul(crack));
      const a = body.mul(0.8).add(crack).clamp(0, 1).mul(u.k);
      return vec4(col.mul(u.k), a);
    })();
    this.cocoon = new Mesh(new IcosahedronGeometry(1, 5), m);
    this.cocoon.renderOrder = 23; this.cocoon.visible = false; this.cocoon.frustumCulled = false;
    root.add(this.cocoon);
    const tex = emblemTexture(), eu = this.eu;
    const em = premul(new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })); // depth-tested: the mark stands behind the body
    em.colorNode = Fn(() => { const c = texture(tex, uv()); return vec4(c.rgb.mul(c.a).mul(eu.k), c.a.mul(eu.k).mul(0.85)); })();
    this.emblem = new Mesh(new PlaneGeometry(1, 1), em);
    this.emblem.renderOrder = 24; this.emblem.visible = false; this.emblem.frustumCulled = false;
    root.add(this.emblem);
  }

  /** each frame: dt real seconds (the fight is frozen meanwhile) */
  update(dt: number, b: Battle, mons: MonView[], P: Particles, K: Kit, cam: Camera) {
    const g = b.mega as { side: { idx: number }; t: number; done?: boolean } | null;
    if (!g) { this.stop(); this.tickShards(dt, K); return; }
    const mon = mons.find((v) => v.side.idx === g.side.idx);
    if (!mon) return;
    if (g !== this.cur) { this.cur = g; this.broke = false; this.glint = false; this.mon = mon; this.cue = 0; this.azSide = 0; }
    // sound: one designed sound, its hit landing as the shell breaks (the reveal cry is the sim's, forwarded to a guest)
    if (this.cue === 0) { this.cue = 1; sfx(MEGA_SFX, 1); }
    if (this.cue === 1 && (g.done || g.t >= MEGA_CHARGE)) this.cue = 3;
    // T: time on the 1.7 s design the charge beats were laid out on (stretched to the sound), then real time after the break
    const t = (this.t = g.t), T = t < MEGA_CHARGE ? t * (DESIGN / MEGA_CHARGE) : t - MEGA_CHARGE + DESIGN, H = mon.height, F = mon.centre, yaw = mon.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const R = Math.max(H * 0.62, mon.radius * 1.25, 0.55);
    // ---- camera + dim
    this.w = sstep(0, 0.3, t) * (1 - sstep(MEGA_END - 0.45, MEGA_END, t));
    this.dim = sstep(0.04, 0.45, t) * (t < MEGA_CHARGE ? 0.85 : 0.85 * (1 - sstep(MEGA_CHARGE, MEGA_CHARGE + 0.4, t)));
    // (stood back for the shell, not just the height: a wide body's shell (Kyogre's fins: R 4.3 m round a 1.6 m body) filled
    // the frame edge to edge from a height-sized orbit, and Primal Kyogre broke out of it off screen)
    const Hc = Math.max(H, R / 0.75);
    const dAt = (tt: number) => (Hc * 1.5 + 2.3) * (1.32 - 0.2 * sstep(0, MEGA_CHARGE, tt)) * (1 + 0.28 * sstep(MEGA_CHARGE, MEGA_CHARGE + 0.25, tt));
    // the sweep goes the way round with fewer rocks of the cover between the lens and the shell (a shore boulder filled Primal
    // Kyogre's whole charge from the usual side)
    if (!this.azSide) {
      let best = Infinity;
      for (const s of [1, -1]) {
        let cost = 0;
        for (const tt of [0.8, 1.8, 2.8, 3.7, 4.4]) { const a = yaw + s * (0.6 + tt * 0.24), d = dAt(tt); this.tv.set(F.x + Math.sin(a) * d, F.y, F.z + Math.cos(a) * d); cost += (rocksBlock(F, this.tv) > 0.3 ? 1 : 0) + 0.3 * rockNear(this.tv); }
        if (cost < best - 0.05) { best = cost; this.azSide = s; }
      }
    }
    const az = yaw + this.azSide * (0.6 + t * 0.24), D = dAt(t);
    this.camLook.set(F.x, F.y + H * 0.06, F.z);
    this.camPos.set(F.x + Math.sin(az) * D, F.y + H * 0.1 + 0.3 + D * 0.1, F.z + Math.cos(az) * D);
    this.fov = undefined;
    // the Key Stone (wow-features #5): the first ~0.8 s on the trainer, low 3/4 in front, wide enough that its arms read (FOV 40),
    // the stone flaring at its wrist; the strands then shoot from that wrist to the Pokemon. The 3.64 s sync is untouched
    const tr = this.trainer, root = tr?.root;
    this.hasWrist = !!tr;
    if (tr && root) {
      tr.hand(this.wrist, 'L');
      if (t < KEY_END) {
        const ty = root.rotation.y, s = root.scale.y, tfx = Math.sin(ty), tfz = Math.cos(ty), Ht = 1.6 * s;
        this.camLook.set(root.position.x, root.position.y + Ht * 0.62, root.position.z);
        const dd = 2.6 + Ht * 0.9, side = 0.9;
        this.camPos.set(root.position.x + tfx * dd + tfz * dd * 0.45 * side, root.position.y + Ht * 0.38, root.position.z + tfz * dd - tfx * dd * 0.45 * side);
        this.fov = 40;
        // the stone's flare: a pulse of rainbow light at the wrist, every 0.16 s
        if ((this.flareT -= dt) <= 0) { this.flareT = 0.16; const w = this.wrist; K.flash(w.x, w.y, w.z, 0.16 + 0.14 * sstep(0.1, KEY_END, t), RAINBOW[(t * 12 | 0) % 6], 0.2, 2.4); }
        P.bill(1, this.wrist.x, this.wrist.y, this.wrist.z, 0.22, 0.22, t * 3, SH.flare, 0, 0, WHITE, 2.2, 1, RAINBOW[(t * 9 | 0) % 6], 2, 0.7);
      }
    }
    // (by the Screen shake setting, none under reduced motion: juice.ts motionScale)
    const shake = (t > MEGA_CHARGE ? 0.14 * (1 - sstep(MEGA_CHARGE, MEGA_CHARGE + 0.55, t)) : T > 1.3 ? 0.02 * sstep(1.3, DESIGN, T) : 0) * motionScale();
    if (shake) this.camPos.add(this.tv.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shake));

    if (t < MEGA_CHARGE && !g.done) this.charge(T, dt, mon, F, H, R, fx, fz, P, K);
    else {
      this.cocoon.visible = false;
      for (const r of this.strands) r.mesh.visible = false;
      if (!this.broke) { this.broke = true; this.shatter(F, H, R, mon, K); }
      this.reveal(t - MEGA_CHARGE, F, H, R, cam, P, K);
    }
    this.tickShards(dt, K);
  }

  private charge(t: number, dt: number, mon: MonView, F: Vector3, H: number, R: number, fx: number, fz: number, P: Particles, K: Kit) {
    // the Mega Stone glints on its chest
    const sx = F.x + fx * R * 0.55, sy = F.y + H * 0.08, sz = F.z + fz * R * 0.55;
    if (!this.glint && t > 0.05) {
      this.glint = true;
      K.flash(sx, sy, sz, 0.55, RAINBOW[4], 0.3, 3);
      const p = K.pt(SH.flare, sx, sy, sz, 0.5, 0.9, 1.6, WHITE, RAINBOW[5], 2.6); if (p) { p.fadePow = 1.2; p.rot = 0.4; }
    }
    const tw = 0.6 + 0.4 * Math.sin(t * 30);
    P.bill(1, sx, sy, sz, 0.22 * tw, 0.22 * tw, t * 2, SH.flare, 0, 0, WHITE, 2.2, 1, RAINBOW[(t * 9 | 0) % 6], 2, 0.6 * (1 - sstep(1.0, 1.4, t)));

    // rainbow strands: six (three double helices) spiralling in from all round, then wrapping the shell; glowing tubes
    const arrive = 0.95, N = SN - 1, fade = 1 - sstep(1.45, DESIGN, t);
    // with a trainer: they start once the Key Stone beat cuts to the Pokemon (T 0.38, not 0.14), streaming out of its wrist, their
    // tails letting go of it as they wrap the shell
    const st = this.hasWrist ? STRAND_T_KEY : 0.14, W = this.wrist;
    for (let i = 0; i < 6; i++) {
      const rig = this.strands[i], c = RAINBOW[i], p0 = clamp((t - st - i * 0.035) / (arrive - st), 0, 1);
      if (p0 <= 0 || fade <= 0) { rig.mesh.visible = false; continue; }
      const head = 1 - Math.pow(1 - p0, 2.2), a0 = (i / 6) * TAU + (i % 2 ? Math.PI * 0.5 : 0), y0 = ((i % 3) - 1) * H * 0.9 + H * 0.3;
      const far = H * 2.4 + 2.6, spin = t > arrive ? (t - arrive) * 7 : 0, X = this.sX, Y = this.sY, Z = this.sZ, Rr = this.sR;
      let L = 0;
      for (let k = 0; k <= N; k++) {
        const s = Math.max(0, head - (k / N) * 0.42);
        // after arriving, the strand keeps spinning round the shell as a helix
        const r = far + (R * 1.06 - far) * s, ang = a0 + s * 5.2 + spin + (k / N) * (t > arrive ? 2.2 : 0);
        X[k] = F.x + Math.cos(ang) * r; Z[k] = F.z + Math.sin(ang) * r;
        Y[k] = F.y + y0 * (1 - s) + Math.sin(ang * 2 + i) * R * 0.45 * s; // from high / level / low, weaving up and down the shell
        if (this.hasWrist) {
          // the part not yet arrived comes from the wrist (a hold that lets go as the strand closes in)
          const wk = (1 - s) ** 2 * (1 - sstep(arrive - 0.1, arrive + 0.25, t));
          X[k] += (W.x - X[k]) * wk; Y[k] += (W.y - Y[k]) * wk; Z[k] += (W.z - Z[k]) * wk;
        }
        if (k) L += Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1], Z[k] - Z[k - 1]);
        Rr[k] = (0.025 + 0.05 * (1 - k / N)) * Math.max(0.7, H * 0.45);
      }
      rig.build(X, Y, Z, Rr, SN);
      const m = this.mainK[i]; m[0] = c[0] * 2.2; m[1] = c[1] * 2.2; m[2] = c[2] * 2.2;
      rig.set(m, c, CORE, RAINBOW[(i + 1) % 6], LS.aurora, fade);
      rig.u.len.value = L; rig.mesh.visible = true;
      P.bill(1, X[0], Y[0], Z[0], 0.34, 0.34, 0, SH.glow, 0, 0, WHITE, 2.4, 1, c, 2, 0.9 * fade);
    }
    // the cocoon closes over it: prismatic shell, the body white-hot inside, pulsing faster as it cracks
    const k = sstep(0.55, 1.15, t), crack = sstep(1.2, DESIGN - 0.04, t);
    this.u.k.value = k; this.u.crack.value = crack;
    const pulse = 1 + 0.05 * Math.sin(t * (10 + crack * 30)) * (0.3 + crack);
    this.cocoon.visible = k > 0.01;
    this.glowK = k * (1 + crack);
    this.cocoon.position.set(F.x + (crack ? rnd(-1, 1) * 0.02 * crack : 0), F.y, F.z);
    this.cocoon.scale.set(R * pulse, R * pulse * 1.08, R * pulse);
    if (mon.model) mon.model.fx.flash.value = Math.max(mon.model.fx.flash.value, sstep(0.5, 1.2, t) * 0.92);
    if (k > 0.2) P.bill(1, F.x, F.y, F.z, R * 2.6, R * 2.6, 0, SH.glow, 0, 0, WHITE, 1.4, 1, RAINBOW[(t * 4 | 0) % 6], 1.2, 0.3 * k);
    // rainbow motes drawn into it
    if (t > 0.3 && Math.random() < dt * 40) {
      const a = Math.random() * TAU, e = rnd(-0.8, 1), r = R * rnd(2.2, 3.2), L = 0.45, c = RAINBOW[Math.random() * 6 | 0];
      const p = K.pt(SH.spark, F.x + Math.cos(a) * r, F.y + e * R, F.z + Math.sin(a) * r, L, 0.12, 0.03, WHITE, c, 2.6);
      if (p) { p.vx = -Math.cos(a) * r / L; p.vy = -e * R / L; p.vz = -Math.sin(a) * r / L; }
    }
  }

  private shatter(F: Vector3, H: number, R: number, mon: MonView, K: Kit) {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * TAU, e = rnd(-0.6, 1), sp = rnd(5, 11) * Math.max(0.8, H * 0.45);
      const nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e);
      this.shards.push({ x: F.x + nx * R, y: F.y + ny * R, z: F.z + nz * R, vx: nx * sp, vy: ny * sp + 2, vz: nz * sp, s: rnd(0.06, 0.16) * Math.max(0.8, H * 0.5), c: RAINBOW[i % 6], life: rnd(0.7, 1.2), age: 0, seed: Math.random() });
    }
    K.flash(F.x, F.y, F.z, R * 1.5, RAINBOW[4], 0.24, 2.6);
    for (let i = 0; i < 4; i++) K.ringB(F.x, F.y, F.z, R * 0.6, R * (3.2 + i * 1.3), 0.5 + i * 0.08, RAINBOW[(i * 2) % 6], 1.8, i * 0.06);
    const g0 = mon.root.position.y + 0.06;
    for (let i = 0; i < 3; i++) K.shock(F.x, F.z, R * 0.5, R * (3.5 + i * 2.2), 0.6 + i * 0.1, i ? RAINBOW[(i * 3) % 6] : WHITE, 2.4, i * 0.09, g0);
    const sp = K.pt(SH.speed, F.x, F.y, F.z, 0.3, R * 2, R * 4.2, WHITE, RAINBOW[5], 1.4); if (sp) { sp.rot = Math.random() * 6; sp.fadePow = 1; sp.a = 0.6; }
    const pl = K.pt(SH.pillar, F.x, g0, F.z, 0.55, R * 1.4, R * 0.6, WHITE, RAINBOW[5], 2.4); if (pl) { pl.mode = MODE.pillar; pl.asp = 6; pl.fadePow = 1.2; }
    K.sparks(F.x, F.y, F.z, 30, 0, 0, 0, 1, 9, RAINBOW[2], 0.6, 0.09, 3);
  }

  private reveal(tf: number, F: Vector3, H: number, R: number, cam: Camera, P: Particles, K: Kit) {
    // the Mega mark flares up behind it, overshoots, holds, fades
    const k = 0.8 * sstep(0.04, 0.16, tf) * (1 - sstep(0.6, 0.92, tf));
    this.eu.k.value = k; this.emblem.visible = k > 0.01;
    if (this.emblem.visible) {
      const back = this.tv.copy(F).sub(cam.position).setY(0).normalize();
      const s = (R * 2.1 + 1.0) * (0.25 + 0.75 * backOut(clamp(tf / 0.32, 0, 1)));
      this.emblem.position.set(F.x + back.x * R * 1.8, F.y + H * 0.3, F.z + back.z * R * 1.8);
      this.emblem.quaternion.copy(cam.quaternion);
      this.emblem.scale.set(s, s, 1);
    }
    // a lingering prismatic glow and a few rising sparkles
    if (tf < 0.5) P.bill(1, F.x, F.y, F.z, R * 2.2, R * 2.2, 0, SH.glow, 0, 0, WHITE, 1, 1, RAINBOW[(tf * 10 | 0) % 6], 1, 0.2 * (1 - tf / 0.5));
    if (tf < 0.8 && Math.random() < 0.5) { const a = Math.random() * TAU, r = R * rnd(0.6, 1.4); const p = K.pt(SH.spark, F.x + Math.cos(a) * r, F.y + rnd(-0.5, 0.5) * H, F.z + Math.sin(a) * r, 0.6, 0.1, 0.02, WHITE, RAINBOW[Math.random() * 6 | 0], 2.4); if (p) p.vy = 1.4; }
  }

  private tickShards(dt: number, K: Kit) {
    const S = this.shards;
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i];
      s.age += dt;
      if (s.age >= s.life) { S.splice(i, 1); continue; }
      const drag = Math.exp(-dt * 2.2);
      s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - 7 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const a = 1 - sstep(s.life * 0.55, s.life, s.age);
      K.crystals.push(s.x, s.y, s.z, s.s, 2.2, s.vx, s.vy, s.vz, OV.crystal, 0, s.seed, 0, s.c, 1.6, 0.5, WHITE, 1.2, a, 0.75);
    }
  }

  /** the battle's first frames (vfx warmUp): everything shown once, out of sight, so its shaders compile before any Mega */
  warm(show: boolean) {
    for (const r of this.strands) r.mesh.visible = show;
    this.cocoon.visible = show; this.emblem.visible = show;
    if (show) { this.cocoon.position.set(0, -50, 0); this.emblem.position.set(0, -50, 0); this.u.k.value = 0.001; this.eu.k.value = 0.001; }
  }

  private stop() {
    this.cur = null; this.w = 0; this.dim = 0;
    for (const r of this.strands) r.mesh.visible = false;
    this.cocoon.visible = false; this.emblem.visible = false; this.u.k.value = 0; this.eu.k.value = 0;
  }
}
