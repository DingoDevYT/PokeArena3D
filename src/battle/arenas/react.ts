import { SH } from '../fx/quads';
import { DUST, DUST_DARK } from '../fx/kit';
import { WHITE, rgb } from '../fx/style';
import type { ReactCtx } from './kit';

/* How each arena answers a big hit (G3, game-feel 4.16): a tier-4 hit or a KO shakes something loose round it, drawn through
   the effect kit (no draw call of its own). Each returns the camera trauma it adds. kit.ts done() calls one at most every
   0.5 s, with the nearest standing cover within 6 m. */
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export const REACT = {
  /** grove: leaves come down from the canopy round the hit */
  leaves(c: ReactCtx) {
    const n = Math.round(8 + 4 * c.s), A = rgb('#7fc24a'), B = rgb('#3f7a26'), Y = rgb('#e0a040');
    for (let i = 0; i < n; i++) {
      const p = c.K.pt(SH.leaf, c.x + rnd(-3, 3), c.y + rnd(3, 5), c.z + rnd(-3, 3), rnd(2.4, 3.4), rnd(0.22, 0.3), rnd(0.2, 0.26), i % 3 ? A : Y, B, 1, 0);
      if (!p) break;
      p.vx = rnd(-0.6, 0.6); p.vy = rnd(-1.6, -0.8); p.vz = rnd(-0.6, 0.6); p.grav = 0.5; p.drag = 0.8; p.spin = rnd(-5, 5); p.rot = Math.random() * 6.28; p.fadeIn = 0.15;
    }
    return 0;
  },
  /** a cave or crater: dust shaken down from above and a few pebbles falling from 6 m */
  dust(c: ReactCtx) {
    c.K.puff(c.x + rnd(-1, 1), c.y + 0.3, c.z + rnd(-1, 1), 4, DUST, DUST_DARK, 0.7, 2, 1.1, 0.5);
    for (let i = 0; i < 3; i++) c.K.rocks.fling(c.x + rnd(-2.5, 2.5), c.y + 6, c.z + rnd(-2.5, 2.5), rnd(-0.4, 0.4), rnd(-1, 0), rnd(-0.4, 0.4), rnd(0.06, 0.11), rnd(1.1, 1.5), rgb('#8a7660'));
    for (let i = 0; i < 6; i++) {
      const p = c.K.pt(SH.smoke, c.x + rnd(-2.5, 2.5), c.y + rnd(4, 6), c.z + rnd(-2.5, 2.5), rnd(1.2, 1.8), 0.3, 0.9, DUST, DUST_DARK, 1, 0);
      if (!p) break;
      p.vy = rnd(-2.2, -1.2); p.drag = 1; p.fadePow = 2; p.a = 0.45; p.rot = rnd(-0.3, 0.3);
    }
    return 0.05;
  },
  /** the pass: snow shaken off the nearest rock (or thrown up where it landed) */
  snow(c: ReactCtx) {
    const n = c.near, x = n ? n.x : c.x, z = n ? n.z : c.z, y = n ? n.y + n.top * 0.9 : c.y + 0.2;
    c.K.puff(x, y, z, 6, WHITE, rgb('#b8cce8'), n ? 0.35 + n.r * 0.3 : 0.5, 1.6, 1.1, n ? 0.2 : 0.8);
    for (let i = 0; i < 10; i++) {
      const p = c.K.pt(SH.flake, x + rnd(-0.4, 0.4), y, z + rnd(-0.4, 0.4), rnd(0.8, 1.3), 0.09, 0.05, WHITE, rgb('#cfe4ff'), 1.4);
      if (!p) break;
      p.vx = rnd(-1.6, 1.6); p.vy = rnd(0.5, 2); p.vz = rnd(-1.6, 1.6); p.grav = 3; p.drag = 1.6; p.spin = rnd(-3, 3);
    }
    return 0;
  },
  /** the power plant: an arc of sparks jumping off the nearest machine (or along the floor) */
  spark(c: ReactCtx) {
    const n = c.near, col = rgb('#8ee8ff');
    const x0 = n ? n.x : c.x, z0 = n ? n.z : c.z, y0 = n ? n.y + n.top * 0.8 : c.y + 0.3;
    const a = Math.random() * 6.28, L = rnd(1.2, 2.2), x1 = x0 + Math.cos(a) * L, z1 = z0 + Math.sin(a) * L, y1 = c.y + rnd(0.05, 0.6);
    c.K.bolt(x0, y0, z0, (x0 + x1) / 2, y0 + 0.4, (z0 + z1) / 2, 0.22, col, 0.3, 3);
    c.K.bolt((x0 + x1) / 2, y0 + 0.4, (z0 + z1) / 2, x1, y1, z1, 0.2, col, 0.3, 3);
    c.K.sparks(x1, y1, z1, 12, 0, 1, 0, 1, 5, col, 0.6, 0.06);
    c.K.flash(x0, y0, z0, 0.7, col, 0.12, 2.4);
    return 0;
  },
  /** the tower: a purple wisp rising from the ground where it landed */
  wisp(c: ReactCtx) {
    const A = rgb('#b48cff'), B = rgb('#4a2a8a');
    for (let i = 0; i < 4; i++) {
      const p = c.K.pt(SH.swirl, c.x + rnd(-0.4, 0.4), c.y + rnd(0.2, 0.6), c.z + rnd(-0.4, 0.4), rnd(1, 1.5), 0.3, 1.1, A, B, 1.6);
      if (!p) break;
      p.vy = rnd(0.8, 1.4); p.vx = rnd(-0.3, 0.3); p.vz = rnd(-0.3, 0.3); p.rot = Math.random() * 6.28; p.spin = rnd(-2, 2); p.fadeIn = 0.2;
    }
    c.K.puff(c.x, c.y + 0.3, c.z, 3, rgb('#cdb8ff'), B, 0.5, 0.8, 1.2, 0.9);
    return 0;
  },
};
