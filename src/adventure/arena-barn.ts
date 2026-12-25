import {
  AdditiveBlending, BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, type BufferGeometry,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { float, floor, fract, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionWorld, sin, smoothstep, time, uv, vec2, vec3 } from 'three/tsl';
import { done, fog, hex, lift, lights, particles, solids, tallGrass, terrain, world, type ArenaView } from '../battle/arenas/kit';
import { addTheme } from '../battle/arena';
import { plank } from '../world/props';
import { noise2 } from '../world/noise';
import { addMerged, stoneGeo } from './gym';

/* G01's keeper arena (05 §2.3: `g01`, the hall theme), the fight on Hob's threshing floor: the sim's 60 x 44 m court laid in the barn's
   packed earth with the threshing floor's flagstones at its heart, board walls 4.5 m past the court on every side under tie-beams and
   king-post trusses, the great doors open on the north to a bright yard, bales stacked against the walls and on the loft shelves.
   Shared layout (05 §2.3): the threshing stone (r 1.4), four posts, two troughs. Keeper's ground `g01.k`, Swept: 2 bales and 4 straw
   heaps (the bulls charge freely). Walker's ground `g01.w`, Stacked: 8 breakable bales that stop the dashes, 2 heaps. The straw heaps
   are the sim's tall grass (hide in them), drawn as the kit's blades in straw colours. Registered with the battle's arena themes
   (src/battle/arena.ts addTheme) under both ids. The 1.2 m loft shelves are the sim's own terrain (arena-data.ts), drawn as decking. */

import { SHELF, barnArena, sdShelf, shelfHeight } from './arena-data';
export { barnArena };

export async function buildBarnArena(ar: any): Promise<ArenaView> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const w = world(ar, 4471);
  const { root, R, HX, HZ } = w;
  // the floor: the sim's shelves inside the court (lift), carried on out to the walls along the north and south (the shelves run the
  // barn's whole length); 0 elsewhere
  const heightAt = w.heightAt = (x: number, z: number) => (Math.abs(x) <= HX && Math.abs(z) <= HZ ? lift(w, x, z) : shelfHeight(Math.max(-HX, Math.min(HX, x)), Math.max(-HZ, Math.min(HZ, z))));
  // ---------- inside the barn: warm hay-dust haze, the sky light carrying it, the sun low through the great doors' side ----------
  fog(w, '#b8b2a6', 70, 230);
  const sun = lights(w, { sky: '#f4f2ee', ground: '#a8906e', hemi: 1.85, sun: '#fff0d6', sunI: 1.7, dir: [0.25, 0.8, -0.55], ambient: 0.18, shadowFar: 200 });
  const WX = HX + 4.5, WZ = HZ + 4.5, WH = 6.4, RIDGE = 13.5;

  // ---------- the floor: packed earth, straw, the threshing floor's flagstones round the stone ----------
  terrain(w, {
    size: 160, res: 256, grid: 40, height: heightAt, masks: [sdShelf, null, null], range: 2,
    // the shelves' faces: upright boards on a dark sill, nailed to posts every 2 m
    cliff: ({ xz }) => {
      const k = xz.x.add(xz.y).mul(4.2), seam = smoothstep(0.0, 0.1, fract(k)).mul(smoothstep(1.0, 0.9, fract(k)));
      const post = smoothstep(0.06, 0.0, fract(xz.x.add(xz.y).mul(0.5)).sub(0.5).abs().sub(0.04));
      return mix(hex('#4a3322'), mix(hex('#8a6440'), hex('#a57a52'), mx_noise_float(vec3(xz.mul(3), 1)).mul(0.5).add(0.5)), seam).mul(mix(float(1), float(0.6), post));
    },
    shade: ({ xz, a }) => {
      const low = mx_fractal_noise_float(vec3(xz.mul(0.14), 2), 3, 2, 0.5).mul(0.5).add(0.5), mid = mx_noise_float(vec3(xz.mul(0.8), 4)).mul(0.5).add(0.5);
      let earth = mix(hex('#86705a'), hex('#ad9676'), low.mul(0.7).add(mid.mul(0.3)));
      earth = earth.mul(mix(float(1), float(0.82), smoothstep(0.1, 0.02, mx_worley_noise_float(vec2(xz.mul(1.8))))));
      // the flagstones: a ring of slabs round the stone, worn pale where the flails came down
      const r = xz.length(), ang = xz.y.atan(xz.x).mul(10).div(Math.PI);
      const ring = smoothstep(4.6, 4.4, r).mul(smoothstep(1.2, 1.5, r));
      const cell = vec2(floor(ang), floor(r.mul(1.1))), h = sin(cell.x.mul(12.9).add(cell.y.mul(78.2))).mul(43758.5).fract();
      const joint = smoothstep(0.0, 0.06, fract(ang)).mul(smoothstep(1.0, 0.94, fract(ang))).mul(smoothstep(0.0, 0.08, fract(r.mul(1.1))));
      const flag = mix(hex('#8d877c'), hex('#c4bdae'), h).mul(mix(float(0.55), float(1), joint));
      earth = mix(earth, flag, ring);
      // straw strewn thick by the walls, thin across the court
      const strand = smoothstep(0.62, 0.9, mx_noise_float(vec3(xz.x.mul(9), xz.y.mul(1.6), 3)).max(mx_noise_float(vec3(xz.x.mul(1.6), xz.y.mul(9), 7))));
      const edge = smoothstep(HX - 6, HX + 2, xz.x.abs()).max(smoothstep(HZ - 6, HZ + 2, xz.y.abs()));
      const floorC = mix(earth, mix(hex('#cfa850'), hex('#f0d98a'), mid), strand.mul(edge.mul(0.6).add(0.3)).mul(float(1).sub(ring)));
      // the loft shelves and their ramps: worn decking boards (across the barn), straw caught in the joints
      const deck = mix(plank('#a27a50', '#6a4a30', 0.32, positionWorld.x) as unknown as ReturnType<typeof hex>, hex('#d8b65e'), strand.mul(0.35));
      return mix(floorC, deck, smoothstep(0.08, -0.08, a));
    },
  });
  // the shelves' front edges: a timber kerb along each, the two hay ramps' side rails
  {
    const kerb: BufferGeometry[] = [], edgeZ = HZ - SHELF.depth;
    for (const s of [-1, 1]) {
      // (gaps where the ramps come down)
      const ramps = SHELF.ramps.map(([a, b]) => (s < 0 ? [a, b] : [-b, -a]) as [number, number]).sort((p, q) => p[0] - q[0]);
      let x = -HX - 4.5;
      for (const [a, b] of [...ramps, [HX + 4.5, HX + 4.5] as [number, number]]) {
        if (a - x > 0.3) { const g = new BoxGeometry(a - x, 0.22, 0.3); g.translate((a + x) / 2, SHELF.h + 0.02, s * (edgeZ + 0.12)); kerb.push(g); }
        x = b;
      }
    }
    addMerged(root, kerb, woodM('#6a4a32', '#3e2a1c', 0.4), 'shelf-kerb');
  }

  // ---------- the barn: walls, posts, tie-beams, trusses, the roof, the great doors, the loft shelves ----------
  const boardsM = woodM('#9a7550', '#62462f', 0.3, positionWorld.y), frameM = woodM('#6a4a32', '#3e2a1c', 0.4);
  const roofM = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide });
  roofM.colorNode = plank('#8a6646', '#56402c', 0.3, positionWorld.x);
  const boards: BufferGeometry[] = [], frame: BufferGeometry[] = [], roofs: BufferGeometry[] = [];
  const box = (list: BufferGeometry[], a: number, b: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0) => { const g = new BoxGeometry(a, b, c); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); list.push(g); };
  const T = 0.4, door = 9;
  box(boards, WX * 2 + T, WH, T, 0, WH / 2, WZ + T / 2);
  for (const s of [-1, 1]) box(boards, WX - door, WH, T, s * (WX + door) / 2, WH / 2, -WZ - T / 2);
  box(boards, door * 2, WH - 5, T, 0, 5 + (WH - 5) / 2, -WZ - T / 2);
  for (const s of [-1, 1]) box(boards, T, WH, WZ * 2 + T * 2, s * (WX + T / 2), WH / 2, 0);
  for (let x = -WX; x <= WX + 0.01; x += 8) for (const s of [-1, 1]) box(frame, 0.5, WH + 0.2, 0.5, x, WH / 2, s * WZ);
  for (let z = -WZ + 8; z < WZ; z += 8) for (const s of [-1, 1]) box(frame, 0.5, WH + 0.2, 0.5, s * WX, WH / 2, z);
  for (let x = -WX + 4; x < WX; x += 8) {
    box(frame, 0.36, 0.44, WZ * 2, x, WH + 0.2, 0);                                     // tie-beam
    box(frame, 0.32, RIDGE - WH - 0.4, 0.32, x, (WH + RIDGE) / 2, 0);                   // king post
    const run = WZ, ang = Math.atan2(RIDGE - WH, run), len = Math.hypot(run, RIDGE - WH);
    for (const s of [-1, 1]) box(frame, 0.3, 0.36, len, x, (WH + RIDGE) / 2, s * run / 2, s * ang);
    for (const s of [-1, 1]) box(frame, 0.24, 0.28, 4.2, x, WH + 2.3, s * 3.6, -s * 0.85);
  }
  box(frame, WX * 2 + 1, 0.4, 0.4, 0, RIDGE - 0.2, 0);
  {
    const run = WZ + 0.8, rise = RIDGE - WH + 0.3, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const s of [-1, 1]) box(roofs, WX * 2 + 1.6, 0.18, len, 0, WH - 0.2 + rise / 2 + 0.1, s * run / 2, s * ang);
  }
  // the loft shelves along the north and south walls, 3 m up, with their bales
  for (const s of [-1, 1]) {
    box(boards, WX * 2, 0.24, 3.2, 0, 3, s * (WZ - 1.6));
    box(frame, WX * 2, 0.42, 0.4, 0, 2.8, s * (WZ - 3.2));
    for (let x = -WX + 4; x < WX; x += 8) box(frame, 0.36, 3, 0.36, x, 1.5, s * (WZ - 3.2));
  }
  // the great doors' leaves, swung out
  for (const s of [-1, 1]) box(frame, door - 0.4, 4.8, 0.16, s * (door + 4.2), 2.4, -WZ - 2.4, 0, s * 1.35);
  addMerged(root, boards, boardsM, 'barn-boards');
  addMerged(root, frame, frameM, 'barn-frame');
  addMerged(root, roofs, roofM, 'barn-roof', false);
  // the yard beyond the great doors: bright daylight (unlit), and the light falling in across the floor
  {
    const day = new MeshBasicNodeMaterial({ fog: false }); day.colorNode = mix(hex('#fff4dc'), hex('#cfe6ff'), uv().y);
    const m = new Mesh(new PlaneGeometry(door * 2, 5), day); m.position.set(0, 2.5, -WZ - 3); root.add(m);
    const pool = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const q = uv().sub(vec2(0.5, 1)).mul(vec2(2, 1));
    pool.colorNode = hex('#ffdca0'); pool.opacityNode = smoothstep(1.0, 0.2, q.length()).mul(0.13);
    const pm = new Mesh(new PlaneGeometry(door * 2.4, 14), pool); pm.rotation.x = -Math.PI / 2; pm.position.set(0, 0.03, -WZ + 7); pm.renderOrder = 2; pm.name = 'pool';
    root.add(pm);
  }
  // bales against the walls and on the shelves (decor: outside the court)
  {
    const strawM = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
    strawM.colorNode = strawNode();
    const list: BufferGeometry[] = [];
    const bale = (x: number, y: number, z: number, yaw: number) => { const g = new RoundedBoxGeometry(1.5, 0.75, 0.85, 2, 0.12); g.rotateY(yaw + R.range(-0.06, 0.06)); g.translate(x, y + 0.375, z); list.push(g); };
    for (let x = -WX + 1.5; x < WX - 1; x += 1.6) for (const s of [-1, 1]) { if (R() < 0.75) bale(x, 3.12, s * (WZ - 1.2), 0); if (R() < 0.55) bale(x + 0.3, 3.87, s * (WZ - 1.5), 0); }
    for (const sx of [-1, 1]) for (let z = -WZ + 2; z < WZ - 1; z += 1.7) { if (Math.abs(z) < 4) continue; for (let lv = 0; lv < 1 + ((z * 3) & 1); lv++) bale(sx * (WX - 1.0), lv * 0.75 + heightAt(sx * (WX - 1.0), z), z, Math.PI / 2); }
    addMerged(root, list, strawM, 'bales');
  }
  // ---------- the cover the sim has: the stone, the posts, the troughs, the bales ----------
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }); stoneM.colorNode = mix(hex('#8e887c'), hex('#b5ae9f'), mx_noise_float(vec3(positionWorld.mul(1.4))).mul(0.5).add(0.5));
  const postM = frameM, troughM = woodM('#7d5a3c', '#4a3322', 0.3);
  const baleM = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 }); baleM.colorNode = strawNode();
  const baleGeo = new RoundedBoxGeometry(1.7, 0.95, 1.0, 2, 0.14), stoneGeom = stoneGeo(2.8, 0.8, 2.8, R, 0.25, 2), postGeo = new CylinderGeometry(0.22, 0.26, WH + 0.2, 10), troughGeo = new BoxGeometry(2.2, 0.7, 0.9);
  stoneGeom.translate(0, 0.38, 0); baleGeo.translate(0, 0.47, 0); postGeo.translate(0, (WH + 0.2) / 2, 0); troughGeo.translate(0, 0.35, 0);
  {
    // a round stone, not a box: the threshing stone is a millstone laid flat
    const g = new CylinderGeometry(1.4, 1.5, 0.75, 32, 2); g.translate(0, 0.37, 0);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = noise2(p.getX(i) * 2, p.getZ(i) * 2 + p.getY(i)) * 0.04; p.setXYZ(i, p.getX(i) * (1 + k), p.getY(i), p.getZ(i) * (1 + k)); }
    g.computeVertexNormals(); stoneGeom.dispose(); (stoneGeomRef.g = g);
  }
  solids(w, (o, _x, _z, r) => {
    const g = new Group();
    if (o.prop === 'stone') { g.add(new Mesh(stoneGeomRef.g!, stoneM)); return { obj: g }; }
    if (o.prop === 'post') { g.add(new Mesh(postGeo, postM)); return { obj: g }; }
    if (o.prop === 'trough') { const m = new Mesh(troughGeo, troughM); m.rotation.y = 0.2; g.add(m); return { obj: g }; }
    if (o.prop === 'bale') { const m = new Mesh(baleGeo, baleM); m.rotation.y = R() * Math.PI; m.scale.setScalar(r / 0.95); g.add(m); return { obj: g, col: '#d9b45a', kind: 'barrel' }; }
    return null;
  });
  // the straw heaps: the sim's tall grass, in straw
  tallGrass(w, { lo: '#8f6a2c', mid: '#cfa64e', hi: '#f2dc8e', height: 0.95, K: 1.5 });
  // dust in the light, chaff drifting down from the loft
  particles(w, { count: 120, area: [HX, HZ, 7], mode: 'drift', speed: 0.03, size: [0.03, 0.08], color: '#ffe7b8', opacity: 0.5, additive: true, sway: 1.4, y0: 0.5 });
  particles(w, { count: 50, area: [HX, 3, 5], mode: 'fall', speed: 0.04, size: [0.03, 0.06], color: '#f2d892', opacity: 0.55, sway: 1.2, y0: 0, origin: [0, -WZ + 4] });
  void time;
  return done(w, sun, { hudSeat: 0.36, lensShell: { x: WX, z: WZ } });
}
const stoneGeomRef: { g?: BufferGeometry } = {};

function strawNode() {
  const p = positionWorld;
  const fib = mx_noise_float(vec3(p.x.mul(18), p.y.mul(3), p.z.mul(18))).mul(0.5).add(0.5).max(mx_noise_float(vec3(p.x.mul(3), p.y.mul(18), p.z.mul(3))).mul(0.5).add(0.5));
  return mix(hex('#b98d3c'), hex('#ecd287'), smoothstep(0.3, 0.85, fib)).mul(mix(float(0.86), float(1.06), mx_noise_float(vec3(p.mul(0.9))).mul(0.5).add(0.5)));
}
function woodM(base: string, dark: string, board: number, along?: Parameters<typeof plank>[3]) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  m.colorNode = plank(base, dark, board, along);
  return m;
}

/** the two G01 grounds join the battle's arena themes (05 §1.3) */
let added = false;
export function registerBarn() {
  if (added) return;
  added = true;
  addTheme('g01.k', buildBarnArena); addTheme('g01.w', buildBarnArena);
}
