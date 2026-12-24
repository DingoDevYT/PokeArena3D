import { AnimationClip, NormalAnimationBlendMode, type Object3D } from 'three/webgpu';
import { withTimeout } from '../timeout';

/* Load Game Freak clips converted from the HOME rip (tools/unity-anim.mjs) and bind them to a model by bone LEAF
   name (HOME says "Waist"; some exports say "Waist_6"). Verified on Bulbasaur: at frame 0 the converted idle matches
   the model's own idle to 0.09 deg across 31 bones, so rotations carry over as-is. Positions are rescaled to the
   model's units by the median ratio of the model's rest bone offsets to the clip's frame-0 offsets. */
interface ClipJSON { name: string; duration: number; loop: boolean; units?: 'model'; flying?: boolean; tracks: { name: string; type: string; times: ArrayLike<number>; values: ArrayLike<number> & { map(f: (v: number) => number): ArrayLike<number> } }[] }

/* tools/pack-clips.mjs's binary: 'GFC1' | metaLength | meta JSON | data. Still tracks keep one key in the meta, evenly
   spaced keys give t0 + dt, values are 16-bit between each component's min and max. */
interface PackedTrack { name: string; type: string; stride: number; times?: number[]; values?: number[]; n?: number; t0?: number; dt?: number; timesAt?: number; valuesAt?: number; min?: number[]; max?: number[] }
function unpack(buf: ArrayBuffer): ClipJSON[] {
  const dv = new DataView(buf), len = dv.getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as (Omit<ClipJSON, 'tracks'> & { tracks: PackedTrack[] })[];
  const data = 8 + len + ((4 - ((8 + len) % 4)) % 4);
  return meta.map((c) => ({
    ...c, tracks: c.tracks.map((t) => {
      if (t.values) return { name: t.name, type: t.type, times: t.times!, values: t.values };
      const n = t.n!, times = t.timesAt !== undefined ? new Float32Array(buf, data + t.timesAt, n) : Float32Array.from({ length: n }, (_, i) => t.t0! + i * t.dt!);
      const q = new Uint16Array(buf, data + t.valuesAt!, n * t.stride), values = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) { const k = i % t.stride; values[i] = t.min![k] + (q[i] / 65535) * (t.max![k] - t.min![k]); }
      return { name: t.name, type: t.type, times, values };
    }),
  }));
}

/** A clip file's data, not yet bound to a model: models.ts downloads it alongside the model (perf-audit P5). A file that isn't
 *  there is no clips (null); a stall rejects after 30 s (bug-audit B06). */
export async function fetchGameFreakClips(url: string): Promise<GameFreakClips | null> {
  return withTimeout(async (kick) => {
    const res = await fetch(url);
    kick();
    if (!res.ok) return null;
    return url.endsWith('.bin') ? unpack(await res.arrayBuffer()) : ((await res.json()) as ClipJSON[]);
  }, 30000, url);
}
export type GameFreakClips = ClipJSON[];

export async function loadGameFreakClips(url: string, model: Object3D): Promise<AnimationClip[]> {
  return bindGameFreakClips(await fetchGameFreakClips(url), model);
}

/** Bind clip data to the model's bones (none for no data, or data that doesn't fit). */
export function bindGameFreakClips(clips: GameFreakClips | null, model: Object3D): AnimationClip[] {
  if (!clips) return [];
  try { return bind(clips, model); } catch (e) { console.warn('clips', e); return []; }
}

function bind(clips: ClipJSON[], model: Object3D): AnimationClip[] {
  const exact = new Map<string, Object3D>(), leaves = new Map<string, Object3D>();
  model.traverse((o) => { exact.set(o.name, o); const leaf = o.name.replace(/_\d+$/, ''); if (o.name && !leaves.has(leaf)) leaves.set(leaf, o); });
  // Retargeted clips name tracks by our full node name ("Spine1_40"), raw HOME clips by leaf ("Spine1"): try both.
  const nodes = { get: (bone: string) => exact.get(bone) ?? leaves.get(bone.replace(/_\d+$/, '')) };

  const ratios: number[] = [];
  for (const c of clips) if (c.units !== 'model') for (const t of c.tracks) { // retargeted clips are already in our units
    const [bone, prop] = t.name.split('.');
    const n = nodes.get(bone);
    const clipLen = Math.hypot(t.values[0], t.values[1], t.values[2]);
    if (prop === 'position' && n && clipLen > 1e-6 && n.position.length() > 1e-6) ratios.push(n.position.length() / clipLen);
  }
  ratios.sort((a, b) => a - b);
  const k = ratios.length ? ratios[ratios.length >> 1] : 1;

  return clips.map((c) => {
    const clip = AnimationClip.parse({
      name: c.name, duration: c.duration, uuid: crypto.randomUUID(), blendMode: NormalAnimationBlendMode, tracks: c.tracks.flatMap((t) => {
        const [bone, prop] = t.name.split('.');
        const n = nodes.get(bone);
        if (!n) return [];
        return [{ ...t, name: `${n.name}.${prop}`, values: prop === 'position' && c.units !== 'model' ? t.values.map((v) => v * k) : t.values }];
      }) as never,   // typed arrays from a packed file: KeyframeTrack takes them as they are
    });
    clip.userData.loop = c.loop;
    clip.userData.flying = c.flying ?? false; // HOME keeps it airborne the whole clip (Charizard): hover, don't land
    return clip;
  });
}
