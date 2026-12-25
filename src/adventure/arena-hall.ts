import {
  AdditiveBlending, BoxGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, TorusGeometry, type BufferGeometry,
} from 'three/webgpu';
import { float, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, positionWorld, sin, smoothstep, time, uv, vec2, vec3 } from 'three/tsl';
import { chains, done, fog, hex, lights, particles, pools, solids, world, type ArenaView } from '../battle/arenas/kit';
import { addTheme } from '../battle/arena';
import { plank } from '../world/props';
import { addMerged } from './gym';
import { hallArena } from './arena-data';
export { hallArena };

/* G02's keeper arena (05 §2.3: `g02`, the hall theme), the fight on Nell's floor in the Market Hall: the sim's 60 x 44 m court on the
   hall's flags between the stall rows, plaster and timber walls 4.5 m past it under a plum-boarded roof, a culvert channel along the
   north wall. Shared layout: 6 lamp posts (iron, a lantern on each), 4 stall counters (the sim's 4 m log chains), 4 crates (they
   break), 2 culvert pools. Keeper's ground `g02.k`, Lamps low: a heavy indigo haze (fog 10 / 55 m), the light at x 0.55, 8 curtains
   (the sim's tall grass) to vanish behind, drawn as lantern-makers' paper strips hung to dry. Walker's ground `g02.w`, Lamps up:
   the haze lifted (40 / 180 m), full light, 3 curtains. Registered with the battle's arena themes under both ids. */

export async function buildHallArena(ar: any): Promise<ArenaView> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const low = ar.id !== 'g02.w';
  const w = world(ar, 6202);
  const { root, R, HX, HZ } = w;
  w.heightAt = () => 0;
  const k = low ? 0.55 : 1;
  fog(w, low ? '#1a1b2c' : '#4a4658', low ? 10 : 40, low ? 55 : 180);
  const sun = lights(w, { sky: low ? '#7a7cb8' : '#e8dcc8', ground: '#5a4636', hemi: 1.7 * k, sun: low ? '#c8c0ff' : '#ffe2b8', sunI: 1.5 * k, dir: [0.3, 0.85, -0.45], ambient: 0.16 * k, shadowFar: 200 });
  const WX = HX + 4.5, WZ = HZ + 4.5, WH = 7.5, RIDGE = 14;

  // ---------- the floor: worn flags, the court's lines in faded chalk ----------
  {
    const geo = new PlaneGeometry(WX * 2 + 2, WZ * 2 + 2); geo.rotateX(-Math.PI / 2);
    const m = new MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
    const xz = positionWorld.xz, q = xz.mul(vec2(0.6, 0.85)), cell = q.floor(), f = q.fract();
    const h1 = sin(cell.x.mul(127.1).add(cell.y.mul(311.7))).mul(43758.5).fract();
    const jt = smoothstep(0.0, 0.05, f.x).mul(smoothstep(1.0, 0.95, f.x)).mul(smoothstep(0.0, 0.05, f.y)).mul(smoothstep(1.0, 0.95, f.y));
    const lo = mx_fractal_noise_float(vec3(xz.mul(0.12), 2), 3, 2, 0.5).mul(0.5).add(0.5);
    let col = mix(hex('#4a4440'), mix(hex('#8a8077'), hex('#aa9e90'), h1.mul(0.6).add(lo.mul(0.4))), jt.mul(0.8).add(0.2));
    // the court's edge and its middle line, chalked long ago
    const line = smoothstep(0.09, 0.03, xz.x.abs().sub(HX).abs()).mul(smoothstep(HZ + 0.1, HZ - 0.1, xz.y.abs()))
      .max(smoothstep(0.09, 0.03, xz.y.abs().sub(HZ).abs()).mul(smoothstep(HX + 0.1, HX - 0.1, xz.x.abs())))
      .max(smoothstep(0.08, 0.03, xz.x.abs()).mul(smoothstep(HZ, HZ - 0.1, xz.y.abs())));
    col = mix(col, hex('#d8d0c0'), line.mul(smoothstep(0.3, 0.6, mx_noise_float(vec3(xz.mul(3), 1)).mul(0.5).add(0.5)).mul(0.5).add(0.3)));
    m.colorNode = col;
    const floor = new Mesh(geo, m); floor.receiveShadow = true; floor.name = 'terrain';
    root.add(floor);
  }
  // the culvert pools: dark water in a stone kerb
  pools(w, (q, d) => mix(hex('#1a3a48'), hex('#0a1820'), d.mul(0.8)).add(mx_noise_float(vec3(q.mul(1.4), time.mul(0.3))).mul(0.04)), { y: 0.03, extra: 0.2, rough: 0.06 });
  {
    const kerb: BufferGeometry[] = [];
    for (const p of w.ponds) { const g = new TorusGeometry(p.r + 0.35, 0.18, 6, 40); g.rotateX(Math.PI / 2); g.translate(p.x, 0.06, p.z); kerb.push(g); }
    const stone = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }); stone.colorNode = mix(hex('#5a5652'), hex('#8a847a'), mx_noise_float(vec3(positionWorld.mul(2))).mul(0.5).add(0.5));
    addMerged(root, kerb, stone, 'pool-kerb', false);
  }

  // ---------- the hall: walls, posts, tie-beams and trusses, the plum roof, the culvert channel along the north wall ----------
  const boards: BufferGeometry[] = [], frame: BufferGeometry[] = [], roofs: BufferGeometry[] = [];
  const box = (list: BufferGeometry[], a: number, b: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const g = new BoxGeometry(a, b, c); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); list.push(g); };
  const T = 0.4;
  box(boards, WX * 2 + T, WH, T, 0, WH / 2, -WZ - T / 2); box(boards, WX * 2 + T, WH, T, 0, WH / 2, WZ + T / 2);
  for (const s of [-1, 1]) box(boards, T, WH, WZ * 2 + T * 2, s * (WX + T / 2), WH / 2, 0);
  for (let x = -WX; x <= WX + 0.01; x += 8) for (const s of [-1, 1]) box(frame, 0.45, WH + 0.2, 0.45, x, WH / 2, s * WZ);
  for (let x = -WX + 4; x < WX; x += 8) {
    box(frame, 0.36, 0.44, WZ * 2, x, WH + 0.2, 0);
    box(frame, 0.32, RIDGE - WH - 0.4, 0.32, x, (WH + RIDGE) / 2, 0);
    const run = WZ, ang = Math.atan2(RIDGE - WH, run), len = Math.hypot(run, RIDGE - WH);
    for (const s of [-1, 1]) box(frame, 0.3, 0.36, len, x, (WH + RIDGE) / 2, s * run / 2, s * ang);
  }
  box(frame, WX * 2 + 1, 0.4, 0.4, 0, RIDGE - 0.2, 0);
  { const run = WZ + 0.8, rise = RIDGE - WH + 0.3, len = Math.hypot(run, rise), ang = Math.atan2(rise, run); for (const s of [-1, 1]) box(roofs, WX * 2 + 1.6, 0.18, len, 0, WH - 0.2 + rise / 2 + 0.1, s * run / 2, s * ang); }
  // stall rows along the walls beyond the court (scenery), their awnings
  const awn: BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let x = -WX + 3; x < WX - 2; x += 3.2) { box(frame, 2.8, 0.95, 1.4, x, 0.475, s * (WZ - 1.4)); box(awn, 3.0, 0.05, 2.0, x, 2.4, s * (WZ - 1.6), s * 0.22); for (const dx of [-1.3, 1.3]) box(frame, 0.1, 2.4, 0.1, x + dx, 1.2, s * (WZ - 0.7)); }
  const wallM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const p = positionWorld, plaster = mix(hex('#b2a48e'), hex('#cec2aa'), mx_noise_float(vec3(p.mul(0.7))).mul(0.5).add(0.5));
    const stone = mix(hex('#5a5450'), hex('#86807a'), mx_noise_float(vec3(p.mul(1.6))).mul(0.5).add(0.5));
    const stud = smoothstep(0.1, 0.06, p.x.add(p.z).mul(0.5).fract().sub(0.5).abs().sub(0.42).abs());
    wallM.colorNode = mix(stone, mix(plaster, hex('#4a3424'), stud), smoothstep(2.1, 2.2, p.y));
  }
  addMerged(root, boards, wallM, 'hall-walls', false);
  addMerged(root, frame, woodM('#6a4a32', '#3e2a1c', 0.4), 'hall-frame');
  const plum = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }); plum.colorNode = plank('#3e2c44', '#24182a', 0.3, positionWorld.x);
  addMerged(root, roofs, plum, 'hall-roof', false);
  const stripe = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: DoubleSide });
  stripe.colorNode = mix(hex('#5a3a6e'), hex('#e6dcc4'), smoothstep(0.45, 0.55, sin(positionWorld.x.mul(5)).mul(0.5).add(0.5)));
  addMerged(root, awn, stripe, 'awnings', false);

  // ---------- the cover the sim has: lamp posts, crates; the counters (log chains) ----------
  const ironM = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.5 }); ironM.colorNode = hex('#2c2a28');
  const glowM = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0 }); glowM.colorNode = hex('#ffd9a0'); glowM.emissiveNode = hex('#ffb862').mul(low ? 2.6 : 1.6);
  const postGeo = new CylinderGeometry(0.1, 0.16, 3.2, 8); postGeo.translate(0, 1.6, 0);
  const headGeo = new CylinderGeometry(0.28, 0.22, 0.5, 6); headGeo.translate(0, 3.5, 0);
  const capGeo = new CylinderGeometry(0.05, 0.36, 0.22, 6); capGeo.translate(0, 3.86, 0);
  const crateGeo = new BoxGeometry(1.1, 1.0, 1.1); crateGeo.translate(0, 0.5, 0);
  const crateM = woodM('#9a7650', '#5a4030', 0.28);
  solids(w, (o) => {
    const g = new Group();
    if (o.prop === 'lamppost') { g.add(new Mesh(postGeo, ironM), new Mesh(headGeo, glowM), new Mesh(capGeo, ironM)); return { obj: g }; }
    if (o.prop === 'crate') { const m = new Mesh(crateGeo, crateM); m.rotation.y = R() * Math.PI; g.add(m); return { obj: g, col: '#9a7650', kind: 'barrel' }; }
    return null;
  });
  {
    const g = new BoxGeometry(1, 0.95, 0.9); g.translate(0, 0.475, 0);
    chains(w, 'counter', g, woodM('#7a5638', '#4a3424', 0.3), () => 0, 0);
  }
  // the lamp posts' pools on the flags (one draw)
  {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    m.colorNode = hex('#ffa848'); m.opacityNode = smoothstep(1.0, 0.0, uv().sub(vec2(0.5, 0.5)).length().mul(2)).pow(1.6).mul(low ? 0.4 : 0.18);
    const lamps = w.obs.filter((o) => o.prop === 'lamppost'), pg = new PlaneGeometry(5.2, 5.2); pg.rotateX(-Math.PI / 2);
    const im = new InstancedMesh(pg, m, lamps.length); lamps.forEach((o, i) => im.setMatrixAt(i, new Matrix4().makeTranslation(w.wx(o.x), 0.03, w.wz(o.y))));
    im.computeBoundingSphere(); im.renderOrder = 2; im.name = 'pool'; root.add(im);
  }
  // ---------- the curtains: paper strips hung to dry on rails, a thicket of them over each patch (the sim's tall grass) ----------
  {
    const strips: BufferGeometry[] = [], rails: BufferGeometry[] = [];
    for (const p of w.grassP) {
      for (let x = p.x - p.r; x <= p.x + p.r; x += 0.42) for (let z = p.z - p.r; z <= p.z + p.r; z += 0.55) {
        const jx = x + R.range(-0.12, 0.12), jz = z + R.range(-0.15, 0.15);
        if (Math.hypot(jx - p.x, jz - p.z) > p.r - 0.1) continue;
        const hgt = R.range(1.7, 2.1), g = new PlaneGeometry(0.32, hgt, 1, 4); g.translate(0, 2.4 - hgt / 2, 0); g.rotateY(R.range(-0.4, 0.4)); g.translate(jx, 0, jz);
        strips.push(g);
      }
      for (const dz of [-0.6, 0, 0.6]) box(rails, p.r * 2, 0.06, 0.06, p.x, 2.45, p.z + dz * p.r);
      for (const s of [-1, 1]) box(rails, 0.08, 2.5, 0.08, p.x + s * p.r, 1.25, p.z);
    }
    const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide });
    // (a slow sway: the strips' lower ends drift in the hall's draught)
    const sag = float(2.4).sub(positionLocal.y).max(0);
    m.positionNode = positionLocal.add(vec3(sin(time.mul(0.9).add(positionLocal.x.mul(1.7)).add(positionLocal.z)).mul(0.05).mul(sag), 0, 0));
    m.colorNode = mix(mix(hex('#d8c8a8'), hex('#c88a5a'), mx_noise_float(vec3(positionWorld.xz.mul(1.3), 2)).mul(0.5).add(0.5)), hex('#6a4a6e'), smoothstep(0.62, 0.7, mx_noise_float(vec3(positionWorld.xz.mul(0.8), 5)).mul(0.5).add(0.5)).mul(0.5));
    addMerged(root, strips, m, 'tall-grass', true);
    addMerged(root, rails, woodM('#5a3e2a', '#3a2818', 0.4), 'curtain-rails', false);
  }
  // paper lanterns strung over the court, glowing more with the lamps low
  {
    const paper = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
    paper.colorNode = mix(hex('#6a3a5e'), hex('#d8884a'), uv().y); paper.emissiveNode = hex('#ff9a52').mul(low ? 0.9 : 0.35);
    const g = new CylinderGeometry(0.2, 0.2, 0.4, 8), hang: Matrix4[] = [];
    for (const z of [-14, -4, 6, 16]) for (let x = -WX + 2; x <= WX - 2; x += 2.6) hang.push(new Matrix4().makeTranslation(x, 6.4 - Math.sin(((x + WX) / (WX * 2)) * Math.PI) * 0.9, z));
    const im = new InstancedMesh(g, paper, hang.length); hang.forEach((m4, i) => im.setMatrixAt(i, m4)); im.computeBoundingSphere(); im.name = 'lanterns'; im.castShadow = false;
    root.add(im);
  }
  particles(w, { count: 110, area: [HX, HZ, 6], mode: 'drift', speed: 0.03, size: [0.03, 0.08], color: '#ffd9a8', opacity: low ? 0.55 : 0.35, additive: true, sway: 1.4, y0: 0.5 });
  void mx_fractal_noise_float;
  return done(w, sun, { hudSeat: 0.36, lensShell: { x: WX, z: WZ } });
}
function woodM(base: string, dark: string, board: number, along?: Parameters<typeof plank>[3]) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  m.colorNode = plank(base, dark, board, along);
  return m;
}

/** the two G02 grounds join the battle's arena themes (05 §1.3) */
let added = false;
export function registerHall() {
  if (added) return;
  added = true;
  addTheme('g02.k', buildHallArena); addTheme('g02.w', buildHallArena);
}
