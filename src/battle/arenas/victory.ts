import { mix, mx_fractal_noise_float, mx_worley_noise_float, smoothstep, time, vec3 } from 'three/tsl';
import { hex, particles, type ArenaView } from './kit';
import { buildLgpe } from './lgpe';
import { REACT } from './react';

/* Victory Road: the sandy chamber of Let's Go's Victory Road (public/world/maps/victory.glb, cut from the user's map rip by
   tools/build-maps.mjs), lit like a torch-lit cave: warm light from above, cold dark rock all round, dust in the air.
   The carved stone pillars of the rip are the cover (tall ones unbreakable, short blocks break); cave water soaks; moss hides. */
export function buildVictory(ar: any): Promise<ArenaView> {
  return buildLgpe(ar, {
    id: 'victory', seed: 7731,
    fog: { color: '#22160f', near: 60, far: 150 },
    light: { sky: '#f1e6d6', ground: '#8c7b66', hemi: 1.35, sun: '#fff0da', sunI: 1.7, dir: [-0.45, 0.9, 0.3], ambient: 0.1 },
    sky: (_dir, elev, haze) => {
      const c = mix(haze, vec3(0.16, 0.1, 0.07), smoothstep(-0.2, 0.6, elev));
      const rock = mx_fractal_noise_float(vec3(_dir.x.mul(3).add(time.mul(0.003)), _dir.z.mul(3), 1), 4, 2, 0.5).mul(0.5).add(0.5);
      return mix(c, vec3(0.05, 0.035, 0.03), smoothstep(0.4, 0.8, rock).mul(0.6));
    },
    under: '#6a5238',
    tint: (n) => (/^cliff/.test(n) ? '#e8dccb' : undefined),
    make: (o, r, tpl) => {
      if (o.prop === 'pillarA') return { obj: tpl('rockA', r, 1.0) };
      if (o.prop === 'pillarB') return { obj: tpl('rockC', r, 1.0) };
      return { obj: tpl(o.prop === 'block' ? 'rockB' : 'rockD', r, 1.0), col: '#b49a78' };
    },
    grass: { lo: '#1d2c14', mid: '#4a6a2a', hi: '#a8c862' },
    pool: (q, d) => {
      const cells = mx_worley_noise_float(vec3(q.mul(1.1), time.mul(0.25)));
      return mix(mix(hex('#2f5560'), hex('#7ab2b8'), smoothstep(0.2, 0.95, d)), hex('#d8f2f0'), smoothstep(0.16, 0.0, cells).mul(0.25)) as never;
    },
    extra: (w) => {
      particles(w, { count: 120, area: [34, 26, 9], mode: 'drift', speed: 0.03, size: [0.05, 0.11], color: '#e8c590', opacity: 0.4, sway: 1.6, y0: 0.2 });
    },
    // the trainers stand on the ledges past the end lines (the default spot); the next cliff step rises from |x| 30.9, so
    // the lens stops half a metre past the end lines
    view: { lensPad: { x: 0.5, z: 1.2 }, react: REACT.dust, hudSeat: 0.36 },
  });
}
