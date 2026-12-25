import { AnimationMixer, Group, LoopOnce, LoopRepeat, Vector3, type AnimationAction, type Camera, type Material, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { materials, prepFade, releaseDraws, setFade, toonifyCharacter, type ToonFx } from '../engine/toon';
import { wx, wz } from '../game/coords';
import { AvatarBody } from '../avatar/assemble';
import { loadAvatarIndex } from '../avatar/index';
import { cleanLook, lookKey } from '../avatar/look';
import { characterFor, characterIdle, characterLook, foldName } from '../avatar/presets';
import type { Look } from '../avatar/types';
import { groundY } from './terrain';
import { withTimeout } from '../engine/timeout';

type XZ = { x: number; z: number };
/** Where a trainer stands: the arena's court half-size, its drawn ground and its override (arenas/kit.ts ArenaView). */
export interface TrainerGround { half: XZ; heightAt?(x: number, z: number): number; trainerSpot?(side: number, def: XZ, half: XZ): XZ | null }
/** What the lens keeps in view: the player's Pokemon (battle3d.ts passes its MonView: body centre, height, trunk radius). */
export interface LensSubject { centre: Vector3; height: number; radius: number }

/* 3D trainers: the people standing at the arena's edge, reacting to their Pokemon. Each public/trainers/<id>.glb is a
   rigged trainer with the same clip set baked onto its own skeleton (tools/build-trainers.py): idle, idle_fold, throw,
   command, flinch, cheer, yes, sad. */
const MASTERS: { id: string; name: string; idle?: string }[] = [
  { id: 'red', name: 'Red', idle: 'idle_fold' }, { id: 'ash', name: 'Ash' }, { id: 'hilbert', name: 'Hilbert' }, { id: 'hilda', name: 'Hilda' },
  { id: 'lyra', name: 'Lyra' }, { id: 'rosa', name: 'Rosa' }, { id: 'serena', name: 'Serena' }, { id: 'hau', name: 'Hau' },
  { id: 'iris', name: 'Iris' }, { id: 'elesa', name: 'Elesa' }, { id: 'skyla', name: 'Skyla' }, { id: 'korrina', name: 'Korrina' },
  { id: 'morty', name: 'Morty', idle: 'idle_fold' }, { id: 'marshal', name: 'Marshal', idle: 'idle_fold' }, { id: 'shauntal', name: 'Shauntal' },
  { id: 'hexmaniac', name: 'Hex Maniac' }, { id: 'james', name: 'James' },
];
const IDS = MASTERS.map((t) => t.id);
/** a Let's Go character worn by the creator's avatar (avatar/presets.ts): 'lgpe:<preset id>', e.g. 'lgpe:blue' */
export const LGPE = 'lgpe:';
/** The named Let's Go characters the creator's catalogue has whole (their own face, hair and outfit: the index's presets),
 *  ready-made beside the Masters trainers. Red has a Masters model too: his Let's Go self is listed by its game. */
const LETS_GO: { id: string; name: string; idle?: string }[] = [
  ['chase', 'Chase'], ['elaine', 'Elaine'], ['trace', 'Trace'], ['blue', 'Blue'], ['green', 'Green'], ['red', "Red (Let's Go)"],
  ['misty', 'Misty'], ['sabrina', 'Sabrina'], ['giovanni', 'Giovanni'], ['agatha', 'Agatha'], ['lance', 'Lance'], ['bill', 'Bill'],
].map(([id, name]) => ({ id: LGPE + id, name, idle: characterIdle(id) }));
const LGPE_IDS = new Set(LETS_GO.map((t) => t.id));
/** Every ready-made trainer (R3D.trainers: the Profile's picker, the Loading shot, the online picks): the Masters trainers,
 *  then the Let's Go characters ('lgpe:<id>') */
export const TRAINER_LIST: { id: string; name: string; idle?: string }[] = [...MASTERS, ...LETS_GO];
/** a ready-made trainer's id (a Masters model or a listed Let's Go character) */
const isReady = (id: unknown): id is string => typeof id === 'string' && (IDS.includes(id) || LGPE_IDS.has(id));
/** the player's own trainer from the creator (Profile): STORE 'trainer3d' is this, the look is STORE 'avatar3d' */
export const CUSTOM = 'custom';
const TRAINER_SCALE = 1.4;
const BASE = import.meta.env.BASE_URL;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

export function loadTrainer(id: string): Promise<GLTF> {
  let p = cache.get(id);
  if (!p) { p = loader.loadAsync(`${BASE}trainers/${id}.glb`); p.catch(() => cache.delete(id)); cache.set(id, p); }
  return p;
}
/** an online opponent's own trainer from their creator: 'look:' + its lookKey, registered by peerTrainer as it arrives */
export const PEER = 'look:';
const PEER_LOOKS = new Map<string, Look | undefined>();
/** The trainer a peer sent (za-theme.js NET: `tr3d` a Masters id, or 'custom' with `look3d` their creator look), or '' for
 *  none. A look is only ever cleaned and looked up in the catalogue (cleanLook), never used as a path. */
export function peerTrainer(tr3d: unknown, look3d?: unknown): string {
  if (tr3d === CUSTOM) {
    const look = look3d && typeof look3d === 'object' ? cleanLook(look3d) : undefined, id = PEER + (look ? lookKey(look) : 'default');
    if (!PEER_LOOKS.has(id)) { if (PEER_LOOKS.size >= 16) PEER_LOOKS.delete(PEER_LOOKS.keys().next().value!); PEER_LOOKS.set(id, look); }
    return id;
  }
  return isReady(tr3d) ? tr3d : '';
}
const isAvatar = (id: string) => id === CUSTOM || id.startsWith(LGPE) || id.startsWith(PEER);
/** The download a trainer needs before the fight (an avatar: the creator's catalogue; its parts load with it). */
export const preloadTrainer = (id: string): Promise<unknown> => (!id ? Promise.resolve(null) : isAvatar(id) ? loadAvatarIndex() : loadTrainer(id));
/** The look saved by the creator (Profile), or undefined for the default. */
export function savedLook(): Look | undefined { const raw = STORE.get<unknown>('avatar3d', null); return raw ? cleanLook(raw) : undefined; }
/** A trainer body: a Masters model, the player's own from the creator, or a Let's Go character in the creator's parts. */
export const spawnTrainer = (id: string): Promise<TrainerBody> =>
  !id ? Promise.reject(new Error('no trainer on this side'))
  : id === CUSTOM ? AvatarTrainer.spawn(savedLook())
    : id.startsWith(PEER) ? AvatarTrainer.spawn(PEER_LOOKS.get(id))
    : id.startsWith(LGPE) ? characterLook(id.slice(LGPE.length)).then((l) => AvatarTrainer.spawn(l)).then((t) => {
      const idle = characterIdle(id.slice(LGPE.length));
      if (idle !== t.rest) { t.rest = idle; t.play(idle, false, 0); }
      return t;
    })
      : TrainerModel.spawn(id);
/** The player's own pick on the Profile (a ready-made id or 'custom'), or '' when they haven't picked. */
export function ownTrainer(): string { const c = STORE.get<string>('trainer3d', ''); return c === CUSTOM || isReady(c) ? c : ''; }

/** Which trainer a fighter shows, never the same as `avoid` (the other side) when there's a choice:
 *  1. the player's pick (Profile: a Masters trainer or their own);
 *  2. the Masters trainer the fighter's sprite or name names (Red);
 *  3. the Let's Go character its name names, worn by the creator's avatar (Champion Blue, Green, Misty; avatar/presets.ts);
 *  4. a Masters trainer picked from its name.
 *  Online, the other player's pick rides the hello / start messages as `tr3d` (+ `look3d`, their creator look) on their cfg and
 *  side (za-theme.js NET), and wins over all of these; your own side never carries one, so it falls to 1. */
export function trainerFor(p: { cpu?: boolean; remote?: boolean; name?: string; sprite?: string; trainerSprite?: string; tr3d?: unknown; look3d?: unknown }, avoid = ''): string {
  // the adventure (src/adventure) names both sides' bodies while its fight loads and runs: the walker's own look, a townsperson's
  // preset, or '' for none (a wild Pokemon has no trainer at the arena's edge)
  const adv = (window as { ADV_TRAINERS?: { you: string; foe: string } | null }).ADV_TRAINERS;
  if (adv) return p.cpu || p.remote ? adv.foe : adv.you;
  if (p.tr3d) { const t = peerTrainer(p.tr3d, p.look3d); if (t) return t; }
  if (!p.cpu && !p.remote) { const c = ownTrainer(); if (c) return c; }
  const spr = String(p.sprite ?? p.trainerSprite ?? '').split('/').pop()!.replace(/\.\w+$/, '');
  if (isReady(spr) && spr !== avoid) return spr;   // a ready-made id (the Loading shot passes the player's pick as it is)
  const named = MASTERS.find((t) => foldName(t.name) === foldName(p.name))?.id;
  if (named && named !== avoid) return named;
  const who = characterFor(p.name);
  if (who && LGPE + who !== avoid) return LGPE + who;
  let h = 7; for (const ch of String(p.name ?? 'cpu')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = IDS.filter((i) => i !== avoid);
  return pool[h % pool.length];
}

/** What G2's cinematics need of a trainer (PLAN G2, the TrainerActor): where its hands are and when a throw lets go, so a
 *  part-based trainer plugs in later with no change to the intro or the send-outs. */
export interface TrainerActor {
  readonly root: Group;
  /** play a clip; `at` starts it that far in (s) */
  play(name: string, once?: boolean, fade?: number, at?: number): void;
  /** world position of the throwing hand (R) or the other (L); the body's chest when it has no hand bones */
  hand(out: Vector3, side?: 'R' | 'L'): Vector3;
  /** seconds into `clip` when the ball leaves the hand: the hand's peak speed, measured once per model */
  releaseAt(clip: string): number;
}
/** What the battle, the turntable and the warm-up need of a trainer body (a Masters model or the creator's avatar). */
export interface TrainerBody extends TrainerActor {
  readonly height: number;
  readonly fx: ToonFx;
  rest: string;
  current: string;
  busy(k?: number): boolean;
  /** it has a clip of that name (the creator's avatar walks and runs; a Masters model doesn't) */
  hasClip(name: string): boolean;
  update(dt: number): void;
  dispose(): void;
}

/** seconds into a clip when its throw lets go, per model id and clip (the peak hand speed) */
const RELEASE = new Map<string, number>();
const HAND = /^(R|L)Hand$/;
/** Sample a clip 48 times and return when `hand` moves fastest (the release of a throw), seconds in. The mixer is left stopped. */
function measureRelease(mixer: AnimationMixer, a: AnimationAction, body: Object3D, hand: Object3D) {
  const dur = a.getClip().duration, p = new Vector3(), q = new Vector3();
  mixer.stopAllAction(); a.reset(); a.setLoop(LoopRepeat, Infinity); a.play();
  let best = dur * 0.45, top = -1;
  for (let s = 0; s <= 48; s++) {
    a.time = Math.min(dur - 1e-3, (s / 48) * dur); mixer.update(0); body.updateMatrixWorld(true);
    p.setFromMatrixPosition(hand.matrixWorld);
    if (s > 0) { const v = p.distanceTo(q); if (v > top && s / 48 > 0.15 && s / 48 < 0.9) { top = v; best = a.time; } }
    q.copy(p);
  }
  mixer.stopAllAction();
  return best;
}
const handOf = (root: Object3D, side: 'R' | 'L') => { let h: Object3D | undefined; root.traverse((o) => { if (!h && HAND.test(o.name) && o.name[0] === side) h = o; }); return h; };

/** the Let's Go teen rig stands 1.37 m: scaled to about the Masters trainers' height */
const AVATAR_SCALE = 1.15;
/** The player's own trainer: the creator's avatar (src/avatar) wearing the saved look, inside a root the battle places. */
export class AvatarTrainer implements TrainerBody {
  readonly root = new Group();
  readonly height: number;
  readonly fx: ToonFx;
  get current() { return this.av.current; }
  get rest() { return this.av.rest; }
  set rest(v: string) { this.av.rest = v; }
  constructor(readonly av: AvatarBody) {
    av.root.scale.setScalar(AVATAR_SCALE);
    this.root.add(av.root);
    this.fx = av.fx;
    this.height = av.height * AVATAR_SCALE;
  }
  static async spawn(look?: Look) { return new AvatarTrainer(await AvatarBody.create(look, { clips: true })); }
  /** the same clip names as the Masters trainers; AvatarBody.play holds the clips (or stands relaxed without them) */
  play(name: string, once = false, fade = 0.2, at = 0) {
    this.av.play(name, once, fade);
    if (at > 0) { const a = this.inner().actions?.get(name); if (a) a.time = at; }
  }
  /** the avatar's clip mixer (AvatarBody keeps it to itself; read for the throw's release and a clip started part-way) */
  private inner() { return this.av as unknown as { mixer?: AnimationMixer | null; actions?: Map<string, AnimationAction> }; }
  private handB: Partial<Record<'R' | 'L', Object3D | null>> = {};
  hand(out: Vector3, side: 'R' | 'L' = 'R') {
    const h = this.handB[side] !== undefined ? this.handB[side] : (this.handB[side] = this.av.locator(`${side}Hand`) ?? handOf(this.av.root, side) ?? null);
    if (h) { h.updateWorldMatrix(true, false); return out.setFromMatrixPosition(h.matrixWorld); }
    return out.copy(this.root.position).setY(this.root.position.y + this.height * this.root.scale.y * 0.55);
  }
  releaseAt(clip: string) {
    const key = 'custom:' + clip;
    let v = RELEASE.get(key);
    if (v === undefined) {
      const I = this.inner(), a = I.actions?.get(clip), h = this.av.locator('RHand') ?? handOf(this.av.root, 'R');
      v = I.mixer && a && h ? measureRelease(I.mixer, a, this.av.root, h) : 0.5;
      RELEASE.set(key, v);
      if (I.mixer) this.av.play(this.av.rest, false, 0);
    }
    return v;
  }
  busy(k = 0.75) { return this.av.busy(k); }
  hasClip(name: string) { return this.av.hasClip(name); }
  /** Walk, run or sprint at `speed` (world m/s over the ground; every scale above the body is taken out), blended over the
   *  clip play() runs and back to it at 0. Call each frame before update(). False when the clip set has no locomotion
   *  (keep a procedural gait then). AvatarBody.setLocomotion. */
  setLocomotion(speed: number) { return this.av.setLocomotion(speed); }
  /** 0 standing .. 1 fully in the walk / run */
  get moving() { return this.av.moving; }
  update(dt: number) { this.av.update(dt); }
  dispose() { this.av.dispose(); this.root.removeFromParent(); }
}

/** One trainer body with its clips: loops (idle, cheer...) and one-shots that hand back to `rest` when they end. */
export class TrainerModel implements TrainerBody {
  readonly root = new Group();
  readonly mixer: AnimationMixer;
  readonly actions = new Map<string, AnimationAction>();
  readonly height: number;
  /** the body's toon uniforms: fade (setFade) hides it when it stands in front of the camera */
  readonly fx: ToonFx;
  rest: string;
  current = '';
  private cur?: AnimationAction;
  private once = false;

  constructor(readonly id: string, gltf: GLTF) {
    const body = cloneSkinned(gltf.scene) as Object3D;
    this.root.add(body);
    this.fx = toonifyCharacter(body);
    // the blended twins the camera fade swaps in (toon.ts setFade): no ink hull, which would stay opaque round a
    // see-through body (a dark silhouette for the length of the fade)
    prepFade(this.fx);
    body.traverse((o) => {
      const mesh = o as Mesh, f = mesh.userData.fadeMat as Material | Material[] | undefined;
      if (!mesh.isMesh || !f) return;
      const solid = materials(mesh);
      (Array.isArray(f) ? f : [f]).forEach((m, i) => { if (m !== solid[i]) (m as Material & { isMeshToonNodeMaterial?: boolean }).isMeshToonNodeMaterial = false; });
    });
    this.mixer = new AnimationMixer(body);
    for (const c of gltf.animations) this.actions.set(c.name, this.mixer.clipAction(c));
    this.hands = { R: handOf(body, 'R'), L: handOf(body, 'L') };
    // the throw's release, once per model (before the rest pose plays: the measure leaves the mixer stopped)
    const thr = this.actions.get('throw');
    if (thr && this.hands.R && !RELEASE.has(id + ':throw')) RELEASE.set(id + ':throw', measureRelease(this.mixer, thr, body, this.hands.R));
    this.rest = MASTERS.find((t) => t.id === id)?.idle ?? 'idle';
    this.mixer.addEventListener('finished', (e) => { if (e.action === this.cur && this.once) this.play(this.rest, false, 0.35); });
    this.play(this.rest, false, 0);
    this.mixer.update(Math.random() * 2); // trainers side by side don't breathe in step
    // posed height (the compressed geometry's own box is in quantised units, so measure the skinned, world-space box)
    let top = 0; body.updateMatrixWorld(true);
    body.traverse((o) => { const sm = o as SkinnedMesh; if (sm.isSkinnedMesh) { sm.computeBoundingBox(); top = Math.max(top, sm.boundingBox!.clone().applyMatrix4(sm.matrixWorld).max.y); } });
    this.height = top > 0.5 && top < 3 ? top : 1.6;
  }

  static async spawn(id: string) { return new TrainerModel(id, await loadTrainer(id)); }

  private hands: Partial<Record<'R' | 'L', Object3D>>;
  hand(out: Vector3, side: 'R' | 'L' = 'R') {
    const h = this.hands[side];
    if (h) { h.updateWorldMatrix(true, false); return out.setFromMatrixPosition(h.matrixWorld); }
    return out.copy(this.root.position).setY(this.root.position.y + this.height * this.root.scale.y * 0.55);
  }
  releaseAt(clip: string) { return RELEASE.get(this.id + ':' + clip) ?? (this.actions.get(clip)?.getClip().duration ?? 1) * 0.45; }

  /** Play a clip: looping, or once and back to `rest`. A one-shot replays from the start if asked again; `at` starts it that
   *  far in. */
  play(name: string, once = false, fade = 0.2, at = 0) {
    const a = this.actions.get(name);
    if (!a) return;
    if (a === this.cur && !once) return;
    a.reset();
    if (at > 0) a.time = Math.min(at, a.getClip().duration - 1e-3);
    a.setLoop(once ? LoopOnce : LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1);
    if (this.cur && this.cur !== a && fade > 0) a.crossFadeFrom(this.cur, fade, false);
    else if (this.cur && this.cur !== a) this.cur.stop();
    a.play();
    this.cur = a; this.once = once; this.current = name;
  }

  /** a one-shot still in its first `k` of its length (so a lesser reaction doesn't cut it off) */
  busy(k = 0.75) { return this.once && !!this.cur && this.cur.time < this.cur.getClip().duration * k; }
  hasClip(name: string) { return this.actions.has(name); }

  update(dt: number) { this.mixer.update(dt); }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root.children[0]);
    releaseDraws(this.root);   // the ink and shadow passes' draws too (toon.ts)
    this.root.removeFromParent();
    // its materials (and their fade twins) are the trainer's, shared by every copy (toon.ts toonifyCharacter): they stay
  }
}

/* A fighter's trainer in the battle: at the arena's edge behind where its side started, watching its Pokemon. */
export class TrainerView {
  model?: TrainerBody;
  private cur = -2;
  private hpRef = -1;
  private hpT = 0;
  private act: unknown = null;
  private cool = 0;
  private fainted = false;
  private foeFainted = false;
  private mega = false;
  private over = false;
  private placed = false;
  private yaw = 0;
  private vis = 1;
  private hidden = false;
  private static readonly v = new Vector3();
  private static readonly base = new Vector3();
  private static readonly A = { x0: 0, x1: 0, y0: 0, y1: 0, d: 0 };
  private static readonly S = { x0: 0, x1: 0, y0: 0, y1: 0, d: 0 };
  /** the intro scripts this trainer's first throw (fx/intro.ts): its first send-out doesn't throw by itself */
  scripted = false;
  /** a cinematic frames this trainer: the near-lens and in-front-of-your-Pokemon fades are off (the intro's shot from behind) */
  framed = false;
  /** the send-out seen this frame: 0 none, 1 the first, 2 a later one (fx/intro.ts throws the ball); recalled: the Pokemon
   *  that went back was still standing (a swap: the recall tether) */
  sent = 0;
  recalled = false;
  /** facing (radians, as the root's rotation.y) */
  get facing() { return this.yaw; }

  constructor(readonly side: Side, private world: Group, readonly id: string, private pool?: TrainerPool) {}

  /** Screen box (NDC) and view depth of an upright box round (p.x, p.z), from its base y up h, r wide either side.
   *  False when none of it is in front of the lens. Corners behind the lens are left out. */
  private static box(cam: Camera, p: Vector3, r: number, h: number, out: typeof TrainerView.A) {
    const v = TrainerView.v;
    out.x0 = out.y0 = Infinity; out.x1 = out.y1 = -Infinity;
    v.set(p.x, p.y + h / 2, p.z).applyMatrix4(cam.matrixWorldInverse); out.d = -v.z;
    let n = 0;
    for (let i = 0; i < 8; i++) {
      v.set(p.x + (i & 1 ? r : -r), p.y + (i & 2 ? h : 0), p.z + (i & 4 ? r : -r)).applyMatrix4(cam.matrixWorldInverse);
      if (v.z > -0.05) continue;
      v.applyMatrix4(cam.projectionMatrix); n++;
      out.x0 = Math.min(out.x0, v.x); out.x1 = Math.max(out.x1, v.x); out.y0 = Math.min(out.y0, v.y); out.y1 = Math.max(out.y1, v.y);
    }
    return n > 0;
  }

  /** 0 or 1, the fade's target: the trainer stands outside the court (place), so the chase lens rarely meets it. As a
   *  backstop it goes entirely - no 10% ghost - while the lens is at it, or while it stands between the lens and the
   *  player's Pokemon (nearer the lens, its screen box over the Pokemon's). The player's own trainer (`own`) also goes
   *  while its box overlaps the Pokemon's at any depth: the self is never in the shot with its Pokemon (an arena whose
   *  spot is inside the court, Pokemon Tower's or a court corner, can put it there). Anywhere else it is fully there. A
   *  small margin before it comes back keeps it from flickering on the edge. */
  private visibility(cam: Camera, subj?: LensSubject, own = false) {
    const m = this.model!, r = m.root, h = m.height * r.scale.y, w = 0.32 * r.scale.y, v = TrainerView.v;
    v.copy(r.position); v.y = Math.min(Math.max(cam.position.y, r.position.y), r.position.y + h);   // the body's nearest point to the lens
    if (Math.hypot(v.x - cam.position.x, v.y - cam.position.y, v.z - cam.position.z) < 2.2 + w) return 0;
    if (!subj) return 1;
    const A = TrainerView.A, S = TrainerView.S;
    const sb = TrainerView.base.copy(subj.centre); sb.y -= subj.height / 2;
    if (!TrainerView.box(cam, r.position, w, h, A) || !TrainerView.box(cam, sb, Math.max(subj.radius, subj.height * 0.35), subj.height, S)) return 1;
    const e = this.hidden ? 0.06 : 0;
    return (own || A.d < S.d) && A.x0 < S.x1 + e && A.x1 > S.x0 - e && A.y0 < S.y1 + e && A.y1 > S.y0 - e ? 0 : 1;
  }

  async load() {
    // the last fight's body of this trainer, kept (release): back on its own idle, solid
    if (!this.id) throw new Error('no trainer on this side');   // an adventure fight against a wild Pokemon
    const kept = this.pool?.get(this.id)?.pop();
    if (kept) {
      const ud = kept.root.userData as { rest0?: string };
      kept.rest = ud.rest0 ?? kept.rest; kept.play(kept.rest, false, 0); setFade(kept.fx, 1);
      kept.fx.flash.value = 0; kept.fx.tintAmt.value = 0;
      this.model = kept; this.world.add(kept.root); kept.root.visible = false;
      return kept;
    }
    // a stalled download gives up (attach() goes on without a trainer, bug-audit B06); one that lands after this view was
    // torn down (Restart, Rematch on a cold cache) is freed at once, not left in the world (bug-audit B19)
    const p = spawnTrainer(this.id);
    let gaveUp = false;
    p.then((late) => { if (gaveUp) late.dispose(); }, () => {});
    const m = await withTimeout(p, 30000, `trainer ${this.id}`).catch((e) => { gaveUp = true; throw e; });
    if (this.dead) { m.dispose(); return m; }
    (m.root.userData as { rest0?: string }).rest0 = m.rest;   // its own idle, for a next fight that keeps it (the end sets cheer / sad)
    this.model = m;
    this.world.add(m.root);
    m.root.visible = false;
    return m;
  }

  /** At this side's end line, 0.9 m outside the court and 32% of its half-width to the left of the chase camera's line
   *  (the camera looks in from the end line, its shoulder offset to the right): the lens, kept over the court (camera.ts),
   *  never has it between itself and its own Pokemon, and the other side still sees it beyond theirs. An arena whose
   *  outside is water, a cliff or a wall moves it (ArenaView.trainerSpot). Feet on the drawn ground there. */
  private place(g: TrainerGround) {
    const e = this.side.ent, half = g.half;
    let dx = wx(e.x), dz = wz(e.y);
    if (Math.hypot(dx, dz) < 0.5) { dx = 0; dz = this.side.idx ? -1 : 1; }
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const OUT = 0.9, LAT = 0.32;
    const edge = Math.min(Math.abs(dx) > 1e-3 ? (half.x + OUT) / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-3 ? (half.z + OUT) / Math.abs(dz) : 1e9);
    const lat = LAT * (Math.abs(dx) >= Math.abs(dz) ? half.z : half.x);       // across the court from the end line
    const def = { x: dx * edge - dz * lat, z: dz * edge + dx * lat };      // (-dz, dx): the left of a camera looking in along -(dx, dz)
    const at = g.trainerSpot?.(this.side.idx, def, half) ?? def, r = this.model!.root;
    r.position.set(at.x, g.heightAt ? g.heightAt(at.x, at.z) : groundY(at.x, at.z), at.z);
    // the battle draws Pokemon on a squashed size scale (Pikachu 1.05 m, Charizard 2.3 m): a person on the same curve is ~2.2 m
    r.scale.setScalar(TRAINER_SCALE);
    this.yaw = Math.atan2(-at.x, -at.z);
    r.rotation.y = this.yaw;
    this.placed = true;
  }

  /** `me` is where this trainer's own Pokemon is (it watches it); `subject` the Pokemon the camera follows, kept clear;
   *  `own`: this is that Pokemon's trainer (the player's). */
  update(dt: number, b: Battle, g: TrainerGround, me: { x: number; z: number }, cam?: Camera, subject?: LensSubject, own = false) {
    const m = this.model;
    if (!m) return;
    if (!this.placed) this.place(g);
    const show = cam && !this.framed ? this.visibility(cam, subject, own) : 1;
    this.hidden = show === 0;
    // ~0.25 s from one end to the other, so a backstop fade never lingers as a ghost
    this.vis += (show - this.vis) * (1 - Math.exp(-Math.max(dt, 1 / 120) * 16));
    if (Math.abs(show - this.vis) < 0.02) this.vis = show;
    setFade(m.fx, this.vis > 0.98 ? 1 : this.vis);
    m.root.visible = this.vis > 0.02;
    const s = this.side, mon = activeMon(s), foe = b.sides[1 - s.idx], foeMon = foe && activeMon(foe);
    this.cool -= dt;
    // watch its own Pokemon (never turning its back on the arena)
    const r = m.root, want = Math.atan2(me.x - r.position.x, me.z - r.position.z);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-dt * 3));
    r.rotation.y = this.yaw;

    if (b.over && !this.over) {
      this.over = true;
      m.rest = b.winner === s.idx ? 'cheer' : 'sad';
      m.play(m.rest, false, 0.4);
    } else if (!this.over) {
      if (s.cur !== this.cur) {
        // a send-out: the first at the start, then every switch. A later one starts the throw just before it lets go, so the
        // ball (fx/intro.ts) leaves the hand at once and reaches the body while it grows; the intro throws the first itself
        const first = this.cur === -2;
        this.sent = first ? 1 : 2; this.recalled = !first && !this.fainted;
        this.cur = s.cur; this.fainted = false; this.hpRef = mon.hp; this.act = null;
        if (!(first && this.scripted)) { m.play('throw', true, 0.12, first ? 0 : Math.max(0, m.releaseAt('throw') - 0.06)); this.cool = 1.4; }
      } else if (mon.fainted && !this.fainted) {
        this.fainted = true; m.play('sad', true, 0.3); this.cool = 2.5;
      } else if (!mon.fainted) {
        // a heavy blow taken: flinch
        this.hpT += dt;
        if (mon.hp < this.hpRef - mon.maxHp * 0.1 && !m.busy(0.6)) { m.play('flinch', true, 0.1); this.cool = Math.max(this.cool, 0.8); this.hpRef = mon.hp; }
        if (this.hpT > 0.5 || mon.hp > this.hpRef) { this.hpT = 0; this.hpRef = mon.hp; }
        // Mega Evolution, then the move calls
        const mg = b.mega as { side: Side; done?: boolean } | null;
        if (mg && mg.side === s && !this.mega) { this.mega = true; m.play('command', true, 0.15); this.cool = 2.5; }
        const e = s.ent as Ent & { act?: { move?: unknown } };
        if (e.act && e.act !== this.act) {
          this.act = e.act;
          if (this.cool <= 0 && !m.busy()) { m.play('command', true, 0.2); this.cool = 3.5; }
        }
      }
      // the other side's Pokemon goes down: a nod
      if (foeMon?.fainted && !this.foeFainted) { this.foeFainted = true; if (!m.busy(0.5)) m.play('yes', true, 0.25); }
      if (foeMon && !foeMon.fainted) this.foeFainted = false;
    }
    m.update(dt);
  }

  private dead = false;
  dispose() { this.dead = true; this.model?.dispose(); this.model = undefined; }
  /** The fight is over and the next starts (Battle3D.attach): the body goes into `pool` for the next fight's trainer of the
   *  same id (perf-audit P10: nothing spawned, built or set up again). */
  release(pool: TrainerPool) {
    this.dead = true;
    const m = this.model;
    this.model = undefined;
    if (!m) return;
    m.root.removeFromParent(); m.root.visible = false;
    let a = pool.get(this.id);
    if (!a) pool.set(this.id, (a = []));
    a.push(m);
  }
}

/** Trainer bodies kept from the last fight for the next one, by trainer id (TrainerView.release / load). */
export type TrainerPool = Map<string, TrainerBody[]>;
/** Free what no trainer took. */
export function drainTrainers(pool: TrainerPool) { for (const a of pool.values()) for (const m of a) m.dispose(); pool.clear(); }
