import { BufferGeometry, InstancedBufferAttribute, Vector2, Vector4, type Node } from 'three/webgpu';
import { attribute, float, positionGeometry, positionLocal, sin, smoothstep, time, uniform, uniformArray, vec3 } from 'three/tsl';

/* One shared breeze for all foliage. Each swaying instance carries a 'wind' attribute = (x, base y, z, height) of its
   own root, so every vertex knows its height above the base (0 at the root: nothing slides) and every plant gets its
   own phase from where it stands. A slow travelling gust leans things downwind; a quick small flutter adds life.
   Pushers (player, Pokémon) bend tall grass away from them: up to 4, fed by island.setPushers(). */
export const WIND = {
  strength: uniform(1),
  dir: uniform(new Vector2(0.86, 0.5)),
  pushers: uniformArray(Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0)), 'vec4'), // x, z, radius, strength
};

/** Points to part the tall grass around (radius m, default 0.9); missing entries switch off. */
export function setPushers(points: { x: number; z: number; radius?: number }[]) {
  WIND.pushers.array.forEach((v, i) => {
    const p = points[i];
    (v as Vector4).set(p?.x ?? 0, p?.z ?? 0, p?.radius ?? 0.9, p ? 1 : 0);
  });
}

/** Wraps a geometry for one InstancedMesh: same vertex buffers (no copy), plus a per-instance 'wind' attribute. */
export function withWind(src: BufferGeometry, roots: [x: number, y: number, z: number, height: number][]) {
  const g = new BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  g.index = src.index;
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.setAttribute('wind', new InstancedBufferAttribute(new Float32Array(roots.flat()), 4));
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  return g;
}

/** positionNode for a swaying material. `flex` scales the bend (grass is floppier than a tree), `push` enables parting. */
export function swayNode(flex = 1, push = false): Node<'vec3'> {
  const root = attribute<'vec4'>('wind', 'vec4');
  const height = root.w.max(0.05);
  const k = positionLocal.y.sub(root.y).div(height).clamp(0, 1);
  const bend = k.mul(k); // stiff near the root, free at the tip
  const amp = height.mul(0.012).add(0.055).mul(flex).mul(WIND.strength); // ~7 cm for grass, ~14 cm at a tree top
  const along = root.x.mul(WIND.dir.x).add(root.z.mul(WIND.dir.y)); // gusts roll across the island
  const gust = sin(time.mul(0.62).sub(along.mul(0.23))).mul(0.6).add(sin(time.mul(0.27).sub(along.mul(0.11)).add(1.3)).mul(0.4)).add(0.45);
  const flutter = sin(time.mul(3.1).add(root.x.mul(12.9)).add(root.z.mul(7.3)).add(positionGeometry.x.add(positionGeometry.z).mul(5)));
  const sway = gust.add(flutter.mul(0.22)).mul(amp).mul(bend);
  let offset: Node<'vec3'> = vec3(WIND.dir.x.mul(sway), float(0), WIND.dir.y.mul(sway));
  if (push) {
    for (let i = 0; i < 4; i++) {
      const p = WIND.pushers.element(i) as unknown as Node<'vec4'>;
      const away = root.xz.sub(p.xy);
      const w = smoothstep(p.z, p.z.mul(0.25), away.length()).mul(p.w); // full bend near the walker, none at radius
      const dir = away.div(away.length().max(0.05));
      offset = offset.add(vec3(dir.x.mul(0.42), float(-0.3), dir.y.mul(0.42)).mul(w).mul(k).mul(height));
    }
  }
  return positionLocal.add(offset);
}
