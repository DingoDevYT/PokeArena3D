import { AnimationMixer, LoopOnce, type AnimationAction, type AnimationClip, type Object3D } from 'three/webgpu';

// Game Freak naming: jump_s = start, jump_l = airborne LOOP, jump_e = landing.
const ONE_SHOT = /attack|hit|hurt|faint|ko|fight|jump_[se]|throw|wave|roar|happy|blink|_start$|_end$/i;
const STAYS_DOWN = /faint|ko/i;
const IDLE = /idle/i;

/* Game Freak loops omit the closing frame: the last key is one frame BEFORE the first pose and their engine blends
   last -> first (Bulbasaur's run is 36 deg off at the seam). three.js snaps instead, so re-add the first key one
   frame after the end. Skipped when the loop is already closed (e.g. Blender exports), which would add a hold. */
function closeLoop(clip: AnimationClip) {
  if (clip.userData.loopClosed) return; // clips are cached with the gltf; only patch once
  clip.userData.loopClosed = true;
  const open = clip.tracks.some((t) => {
    const n = t.getValueSize(), last = t.values.length - n;
    for (let i = 0; i < n; i++) if (Math.abs(t.values[i] - t.values[last + i]) > 1e-3) return true;
    return false;
  });
  if (!open) return;
  const step = Math.min(...clip.tracks.map((t) => (t.times.length > 1 ? t.times[1] - t.times[0] : Infinity)));
  const end = clip.duration + (Number.isFinite(step) ? step : 1 / 30);
  for (const t of clip.tracks) {
    const n = t.getValueSize();
    const times = new Float32Array(t.times.length + 1);
    times.set(t.times); times[t.times.length] = end;
    const values = new Float32Array(t.values.length + n);
    values.set(t.values); values.set(t.values.subarray(0, n), t.values.length);
    t.times = times; t.values = values;
  }
  clip.duration = end;
}

// Wraps one model's mixer. Clip names are shown without the Blender "Armature|" prefix.
/* Blending is done here rather than with three's crossFadeTo: an interrupted crossfade (idle -> walk -> idle inside the
   fade, every few frames when the AI jinks) reset() the clip being faded out, so its pose jumped to frame 0, and the
   weights stopped summing to 1, which blends the bind pose (arms out, a HOME rig's root turned 90 deg) into the body.
   Here every playing clip has a weight that eases toward 1 (the current clip) or 0 (the rest), the mixer sees them
   normalised, and a loop picked up again mid-fade keeps its phase. */
export class AnimationController {
  readonly mixer: AnimationMixer;
  readonly actions = new Map<string, AnimationAction>();
  current?: AnimationAction;
  fade = 0.25;
  private weights = new Map<AnimationAction, number>();
  private rate = 4; // weight per second toward the target

  constructor(private root: Object3D, clips: AnimationClip[]) {
    this.mixer = new AnimationMixer(root);
    for (const clip of clips) {
      const name = clip.name.split('|').pop()!;
      // Close the loop BEFORE clipAction: the action's interpolants keep the track arrays they were made with, so a
      // frame appended afterwards lengthened the clip without the interpolants knowing; every seam glitched for a frame.
      if (!ONE_SHOT.test(name)) closeLoop(clip);
      const action = this.mixer.clipAction(clip);
      if (ONE_SHOT.test(name)) { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; }
      this.actions.set(name, action);
    }
    // One-shots (attacks, hit reacts) return to idle; faint/KO holds its last pose.
    this.mixer.addEventListener('finished', (e) => {
      const name = this.nameOf(e.action);
      if (name && !STAYS_DOWN.test(name) && e.action === this.current) this.play(this.idleName ?? name);
    });
  }

  get names() { return [...this.actions.keys()]; }
  get idleName() { return this.names.find((n) => IDLE.test(n)) ?? this.names.find((n) => !ONE_SHOT.test(n)); }

  /** Blend to a clip over `fade` seconds (attacks want a short one, so the blow isn't still half-blended). */
  play(name: string, fade = this.fade) {
    const next = this.actions.get(name);
    if (!next || (next === this.current && next.loop !== LoopOnce)) return;
    const live = this.weights.has(next);
    if (next.loop === LoopOnce || !live) next.reset(); // a loop still fading out carries on from where it is
    next.play();
    if (!live) this.weights.set(next, this.current ? 0 : 1);
    this.current = next;
    this.rate = fade > 0 ? 1 / fade : Infinity;
    if (fade <= 0) this.settle(0);
    this.apply();
  }

  /** Blended clip.userData.lift (fraction of the body's height to raise it by: models.ts liftLoops). */
  lift() {
    let sum = 0, v = 0;
    for (const [a, w] of this.weights) { sum += w; v += w * ((a.getClip().userData.lift as number | undefined) ?? 0); }
    return sum > 0 ? v / sum : 0;
  }

  /** Stop everything (no blend): the next play() starts clean. */
  stopAll() {
    this.mixer.stopAllAction();
    this.weights.clear();
    this.current = undefined;
  }

  update(dt: number) {
    this.settle(dt);
    this.apply();
    this.mixer.update(dt);
  }

  dispose() {
    this.stopAll();
    this.mixer.uncacheRoot(this.root);
  }

  private settle(dt: number) {
    const step = this.rate === Infinity ? 1 : dt * this.rate;
    for (const [a, w] of this.weights) {
      const nw = a === this.current ? Math.min(1, w + step) : Math.max(0, w - step);
      if (nw <= 0) { this.weights.delete(a); a.stop(); } else this.weights.set(a, nw);
    }
  }

  private apply() {
    let sum = 0;
    for (const w of this.weights.values()) sum += w;
    for (const [a, w] of this.weights) a.setEffectiveWeight(sum > 0 ? w / sum : 0);
  }

  private nameOf(action: AnimationAction) {
    for (const [n, a] of this.actions) if (a === action) return n;
  }
}
