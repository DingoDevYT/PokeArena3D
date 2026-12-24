import { mix, mx_fractal_noise_float, mx_worley_noise_float, sin, smoothstep, time, vec3 } from 'three/tsl';
import { Group } from 'three/webgpu';
import { courtCorner, hex, particles, type ArenaView } from './kit';
import { buildLgpe } from './lgpe';
import { REACT } from './react';

/* Power Plant: the generator hall of Let's Go's Power Plant (public/world/maps/plant.glb), partitions stripped so the whole
   floor is one fighting hall inside the original shell. Cold blue-white work lights, a dark control-room haze outside,
   sparks drifting off the machines. Generators are the cover, oil drums break, coolant spills soak, cable weeds hide. */
export function buildPlant(ar: any): Promise<ArenaView> {
  return buildLgpe(ar, {
    id: 'plant', seed: 9102,
    fog: { color: '#0b1520', near: 70, far: 170 },
    light: { sky: '#c4dcff', ground: '#6f7f94', hemi: 1.5, sun: '#eaf3ff', sunI: 2.1, dir: [-0.35, 0.95, 0.4], ambient: 0.12 },
    sky: (dir, elev, haze) => {
      const c = mix(haze, vec3(0.03, 0.07, 0.11), smoothstep(-0.1, 0.7, elev));
      const flick = mx_fractal_noise_float(vec3(dir.x.mul(5), dir.z.mul(5), time.mul(0.25)), 3, 2, 0.5).mul(0.5).add(0.5);
      return mix(c, vec3(0.1, 0.28, 0.42), smoothstep(0.7, 0.95, flick).mul(0.25).mul(smoothstep(0.1, 0.5, elev)));
    },
    under: '#4c5560',
    make: (o, r, tpl) => {
      if (o.prop === 'gen') return { obj: tpl('gen', r, 1.05), col: '#8a96a4' };
      const g = new Group();   // an oil-drum cluster
      for (const [dx, dz] of [[0, 0], [0.55, 0.15], [0.15, -0.6]]) { const b = tpl('barrel', r, 0.55); b.position.set(dx * r, 0, dz * r); b.rotation.y = dx * 9; g.add(b); }
      return { obj: g, kind: 'barrel', col: '#5c6670' };
    },
    grass: { lo: '#10252a', mid: '#2f7a6c', hi: '#8aeed0' },
    pool: (q, d) => {
      const cau = smoothstep(0.14, 0.0, mx_worley_noise_float(vec3(q.mul(1.2), time.mul(0.35))).sub(0.02));
      const pulse = sin(time.mul(1.6)).mul(0.5).add(0.5);
      return mix(mix(hex('#0f6e86'), hex('#3ad3ea'), smoothstep(0.2, 0.95, d)), hex('#d9fbff'), cau.mul(0.3).add(pulse.mul(0.06))) as never;
    },
    extra: (w) => {
      particles(w, { count: 90, area: [30, 22, 7], mode: 'rise', speed: 0.14, size: [0.06, 0.14], color: '#7fe8ff', color2: '#ffffff', opacity: 1, additive: true, sway: 1.4, y0: 0.2 });
    },
    // the hall's end walls stand on the end lines (inner faces at |x| 30.08, 3.6 m tall) and machines line the north wall
    // (inner faces at z -22.4): the trainers take the corners. Looking in through a wall the lens may pass it like any
    // arena's edge, and the shell near it opens (kit.ts lensShell), so a Pokemon backed up to its end wall is still filmed
    // from behind, not from overhead; running along a wall it stays in front of it
    view: { trainerSpot: courtCorner, lensPad: { x: 0.9, z: 1.2 }, lensPadIn: { x: -0.3, z: 0.3 }, lensShell: { x: 30.05, z: 22.35 }, react: REACT.spark, hudSeat: 0.3 },
  });
}
