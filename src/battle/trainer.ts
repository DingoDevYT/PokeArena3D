import { AnimationMixer, Group, LoopOnce, LoopRepeat, type AnimationAction, type Material, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { materials, toonifyCharacter } from '../engine/toon';
import { wx, wz } from '../game/coords';
import { groundY } from './terrain';

/* 3D trainers: the people standing at the arena's edge, reacting to their Pokemon. Each public/trainers/<id>.glb is a
   rigged trainer with the same clip set baked onto its own skeleton (tools/build-trainers.py): idle, idle_fold, throw,
   command, flinch, cheer, yes, sad. */
export const TRAINER_LIST: { id: string; name: string; idle?: string }[] = [
  { id: 'red', name: 'Red', idle: 'idle_fold' }, { id: 'ash', name: 'Ash' }, { id: 'hilbert', name: 'Hilbert' }, { id: 'hilda', name: 'Hilda' },
  { id: 'lyra', name: 'Lyra' }, { id: 'rosa', name: 'Rosa' }, { id: 'serena', name: 'Serena' }, { id: 'hau', name: 'Hau' },
  { id: 'iris', name: 'Iris' }, { id: 'elesa', name: 'Elesa' }, { id: 'skyla', name: 'Skyla' }, { id: 'korrina', name: 'Korrina' },
  { id: 'morty', name: 'Morty', idle: 'idle_fold' }, { id: 'marshal', name: 'Marshal', idle: 'idle_fold' }, { id: 'shauntal', name: 'Shauntal' },
  { id: 'hexmaniac', name: 'Hex Maniac' }, { id: 'james', name: 'James' },
];
const IDS = TRAINER_LIST.map((t) => t.id);
const TRAINER_SCALE = 1.4;
const BASE = import.meta.env.BASE_URL;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

export function loadTrainer(id: string): Promise<GLTF> {
  let p = cache.get(id);
  if (!p) { p = loader.loadAsync(`${BASE}trainers/${id}.glb`); p.catch(() => cache.delete(id)); cache.set(id, p); }
  return p;
}

/** Which trainer a fighter shows: the player's pick (Profile), a trainer named by the fighter's sprite (Red), or one picked
 *  from its name, never the same as `avoid` (the other side) when there's a choice. */
export function trainerFor(p: { cpu?: boolean; remote?: boolean; name?: string; sprite?: string; trainerSprite?: string }, avoid = ''): string {
  if (!p.cpu && !p.remote) { const c = STORE.get('trainer3d', ''); if (IDS.includes(c)) return c; }
  const spr = String(p.sprite ?? p.trainerSprite ?? '').split('/').pop()!.replace(/\.\w+$/, '');
  if (IDS.includes(spr) && spr !== avoid) return spr;
  let h = 7; for (const ch of String(p.name ?? 'cpu')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = IDS.filter((i) => i !== avoid);
  return pool[h % pool.length];
}

/** One trainer body with its clips: loops (idle, cheer...) and one-shots that hand back to `rest` when they end. */
export class TrainerModel {
  readonly root = new Group();
  readonly mixer: AnimationMixer;
  readonly actions = new Map<string, AnimationAction>();
  readonly height: number;
  rest: string;
  current = '';
  private cur?: AnimationAction;
  private once = false;
  private mats: Material[] = [];

  constructor(readonly id: string, gltf: GLTF) {
    const body = cloneSkinned(gltf.scene) as Object3D;
    this.root.add(body);
    toonifyCharacter(body);
    body.traverse((o) => { const m = o as Mesh; if (m.isMesh) this.mats.push(...materials(m)); });
    this.mixer = new AnimationMixer(body);
    for (const c of gltf.animations) this.actions.set(c.name, this.mixer.clipAction(c));
    this.rest = TRAINER_LIST.find((t) => t.id === id)?.idle ?? 'idle';
    this.mixer.addEventListener('finished', (e) => { if (e.action === this.cur && this.once) this.play(this.rest, false, 0.35); });
    this.play(this.rest, false, 0);
    this.mixer.update(Math.random() * 2); // trainers side by side don't breathe in step
    // posed height (the compressed geometry's own box is in quantised units, so measure the skinned, world-space box)
    let top = 0; body.updateMatrixWorld(true);
    body.traverse((o) => { const sm = o as SkinnedMesh; if (sm.isSkinnedMesh) { sm.computeBoundingBox(); top = Math.max(top, sm.boundingBox!.clone().applyMatrix4(sm.matrixWorld).max.y); } });
    this.height = top > 0.5 && top < 3 ? top : 1.6;
  }

  static async spawn(id: string) { return new TrainerModel(id, await loadTrainer(id)); }

  /** Play a clip: looping, or once and back to `rest`. A one-shot replays from the start if asked again. */
  play(name: string, once = false, fade = 0.2) {
    const a = this.actions.get(name);
    if (!a) return;
    if (a === this.cur && !once) return;
    a.reset();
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

  update(dt: number) { this.mixer.update(dt); }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root.children[0]);
    this.root.removeFromParent();
    // the textures belong to the cached glTF every copy shares: only this copy's own materials go
    for (const m of new Set(this.mats)) m.dispose();
  }
}

/* A fighter's trainer in the battle: at the arena's edge behind where its side started, watching its Pokemon. */
export class TrainerView {
  model?: TrainerModel;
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

  constructor(readonly side: Side, private world: Group, readonly id: string) {}

  async load() {
    const m = await TrainerModel.spawn(this.id);
    this.model = m;
    this.world.add(m.root);
    m.root.visible = false;
    return m;
  }

  /** Stand a few metres behind where this side started (on the line out from the centre), inside the arena's edge. */
  private place(half: { x: number; z: number }) {
    const e = this.side.ent;
    let dx = wx(e.x), dz = wz(e.y);
    if (Math.hypot(dx, dz) < 0.5) { dx = 0; dz = this.side.idx ? -1 : 1; }
    const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const M = -1.5, edge = Math.min(Math.abs(dx) > 1e-3 ? (half.x + M) / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-3 ? (half.z + M) / Math.abs(dz) : 1e9);
    const t = Math.min(edge, l + 5);
    const x = dx * t, z = dz * t, r = this.model!.root;
    r.position.set(x, groundY(x, z), z);
    // the battle draws Pokemon on a squashed size scale (Pikachu 1.05 m, Charizard 2.3 m): a person on the same curve is ~2.2 m
    r.scale.setScalar(TRAINER_SCALE);
    this.yaw = Math.atan2(-x, -z);
    r.rotation.y = this.yaw;
    this.placed = true;
  }

  update(dt: number, b: Battle, half: { x: number; z: number }, me: { x: number; z: number }) {
    const m = this.model;
    if (!m) return;
    if (!this.placed) this.place(half);
    m.root.visible = true;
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
        // a send-out: the first at the start, then every switch
        this.cur = s.cur; this.fainted = false; this.hpRef = mon.hp; this.act = null;
        m.play('throw', true, 0.15); this.cool = 1.4;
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

  dispose() { this.model?.dispose(); this.model = undefined; }
}
