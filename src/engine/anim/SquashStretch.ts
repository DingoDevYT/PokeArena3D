import { Bone, Object3D, SkinnedMesh, Vector3 } from 'three/webgpu';

/* Procedural squash & stretch for ANY clip (Game Freak's or ours), driven by the skeleton's centre of mass:
   - vertical: a damped spring follows vertical acceleration. Pushing off or landing (accelerating up) squashes,
     flying up / falling stretches, then it wobbles back.
   - forward: fast motion along the facing axis (+Z: lunges, dashes) stretches the body along it.
   Volume-preserving, applied to a pivot at the feet so the model stays planted. Positions are read in the pivot's
   own space, so the pivot's scaling never feeds back into the signal. */
const K = 260, DAMP = 2 * Math.sqrt(K) * 0.45; // ~2.6 Hz, underdamped: a little follow-through wobble
const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));

class Spring {
  s = 0; v = 0;
  step(target: number, dt: number) {
    this.v += (K * (target - this.s) - DAMP * this.v) * dt;
    this.s = clamp(this.s + this.v * dt, 0.3);
  }
}

export class SquashStretch {
  strength = 1;
  enabled = true;
  private bones: Bone[] = [];
  private prev = new Vector3();
  private vel = new Vector3(); // smoothed COM velocity, model heights / s
  private up = new Spring();
  private fwd = new Spring();
  private primed = false;
  private com = new Vector3();
  private tmp = new Vector3();

  constructor(private pivot: Object3D, model: Object3D, private height: number) {
    let all: Bone[] = [];
    model.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh && !all.length) all = (o as SkinnedMesh).skeleton.bones; });
    // Only bones on the body: Game Freak parks hidden parts (Bulbasaur's vines) ~300k units away, and a few of those
    // would swamp the centre of mass. Keep bones within 1.5 body-heights of the median bone position.
    pivot.updateMatrixWorld(true);
    const pos = all.map((b) => b.getWorldPosition(new Vector3()));
    const median = new Vector3(...(['x', 'y', 'z'] as const).map((k) => pos.map((p) => p[k]).sort((a, b) => a - b)[pos.length >> 1] ?? 0));
    this.bones = all.filter((_, i) => pos[i].distanceTo(median) < 1.5 * height);
  }

  update(dt: number) {
    if (dt <= 0 || dt > 0.1 || !this.bones.length) { this.primed = false; return; } // hitches would read as impacts
    this.com.set(0, 0, 0);
    for (const b of this.bones) this.com.add(b.getWorldPosition(this.tmp));
    const p = this.pivot.worldToLocal(this.com.divideScalar(this.bones.length));
    if (!this.primed) { this.prev.copy(p); this.vel.set(0, 0, 0); this.primed = true; return; }
    const v = this.tmp.subVectors(p, this.prev).divideScalar(dt * this.height);
    this.prev.copy(p);
    // Clips are keyed linearly at 24-30 fps, so raw velocity steps at every key; smooth before differentiating.
    const a = 1 - Math.exp(-dt / 0.05);
    const accelY = ((this.vel.y + (v.y - this.vel.y) * a) - this.vel.y) / dt;
    this.vel.lerp(v, a);

    const k = this.enabled ? this.strength : 0;
    this.up.step(clamp(-accelY * 0.006 * k, 0.3), dt);
    this.fwd.step(clamp(Math.abs(this.vel.z) * 0.12 * k, 0.25), dt);

    // (a, y, a) for vertical x (b, b, z) for forward: x*y*z stays 1.
    const y = 1 + this.up.s, z = 1 + this.fwd.s;
    const ay = 1 / Math.sqrt(y), bz = 1 / Math.sqrt(z);
    this.pivot.scale.set(ay * bz, y * bz, ay * z);
  }

  get stretch() { return this.up.s; }
  get forwardStretch() { return this.fwd.s; }
}
