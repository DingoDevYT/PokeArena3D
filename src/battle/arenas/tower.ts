import { mix, mx_fractal_noise_float, smoothstep, time, vec3 } from 'three/tsl';
import { hex, particles, type ArenaView } from './kit';
import { buildLgpe } from './lgpe';
import { REACT } from './react';

/* Pokémon Tower: the green-tiled graveyard floor of Let's Go's Pokémon Tower (public/world/maps/tower.glb) with its arched
   stained-glass wall. A violet haze, cold moonlight and wisps floating up from the stones. The rip's gravestones are the
   cover (the large ones unbreakable, the little ones break), spirit pools soak, pale dead grass hides. */
export function buildTower(ar: any): Promise<ArenaView> {
  return buildLgpe(ar, {
    id: 'tower', seed: 6613,
    fog: { color: '#1b1230', near: 45, far: 130 },
    light: { sky: '#b8a6ee', ground: '#5d4a82', hemi: 1.45, sun: '#d6c8ff', sunI: 1.7, dir: [-0.4, 0.9, 0.35], ambient: 0.12 },
    sky: (dir, elev, haze) => {
      const c = mix(haze, vec3(0.06, 0.04, 0.14), smoothstep(-0.1, 0.6, elev));
      const mist = mx_fractal_noise_float(vec3(dir.x.mul(2.2).add(time.mul(0.01)), dir.z.mul(2.2), 3), 4, 2, 0.5).mul(0.5).add(0.5);
      return mix(c, vec3(0.28, 0.18, 0.42), smoothstep(0.45, 0.85, mist).mul(0.5).mul(smoothstep(0.0, 0.3, elev)));
    },
    under: '#66786a',
    make: (o, r, tpl) => ({ obj: tpl(o.prop === 'tombB' ? 'tombB' : 'tomb', r, o.prop === 'tombB' ? 1.0 : 1.05), kind: 'tomb', col: '#8e8c9c' }),
    grass: { lo: '#2a2644', mid: '#6a6aa0', hi: '#c9c6ee' },
    pool: (q, d) => {
      const n = mx_fractal_noise_float(vec3(q.mul(0.9), time.mul(0.12)), 3, 2, 0.5).mul(0.5).add(0.5);
      return mix(mix(hex('#2a1d52'), hex('#7c5fd0'), smoothstep(0.2, 0.95, d)), hex('#d8ccff'), smoothstep(0.62, 0.9, n).mul(0.35)) as never;
    },
    extra: (w) => {
      particles(w, { count: 110, area: [32, 24, 9], mode: 'rise', speed: 0.05, size: [0.12, 0.3], color: '#c9b8ff', color2: '#ffffff', opacity: 0.55, additive: true, sway: 2.0, y0: 0.2 });
    },
    // past the end lines, and in the corners, there is no floor (the tiles' outline steps in; only the bare underlay is
    // there): each trainer stands on the tiles nearest its end-line spot, 0.6 m in from the end line, clear of the cover and
    // the tall grass (found by casting rays down onto the map: the west strip of floor runs z -5.8 .. -7.0, the east one
    // z 6.2 .. 8.4)
    view: { react: REACT.wisp, hudSeat: 0.3, trainerSpot: (_side, def) => (def.x < 0 ? { x: -29.4, z: -6.4 } : { x: 29.4, z: 7.3 }) },
  });
}
