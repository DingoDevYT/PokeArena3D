import {
  AdditiveBlending, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry,
  type BufferGeometry, type Material, type Object3D,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  atan, attribute, cameraPosition, clamp, float, mix, normalWorld, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { done, fog, hex, lights, particles, sc, skyDome, world, type ArenaView, type World } from '../battle/arenas/kit';
import { instanceProps, loadProps, plank, type Placement } from '../world/props';
import { tex } from '../engine/tex';
import { quiet } from '../engine/timeout';
import { noise2, type Rng } from '../world/noise';
import * as M from './map';

/* G01 the Threshing Barn in 3D (05 §2.2, at slice scale): its own zone, shown in place of the overworld while the walker is inside
   (index.ts swaps the views as for the Ringbarrow). Built with the arena kit for the shared light rig, fog and sky.
   - The barn: board walls on a timber frame, tie-beams and king-post trusses under a shingle roof whose missing shingles let
     three shafts of afternoon in; the loft along the north wall, stacked bales, the threshing stone, troughs. Its great doors
     stand open onto the paddock.
   - The paddock: dry-stone walls round 64 x 64 m of turf; the Stampede Yard's oval track worn into it, hurdles along both its
     edges with the three crossings' gaps, the bale wall across the infield, the practice ring's chalk circle, the pens and the
     keeper's gate. Trees and hedges stand outside the walls.
   - The three Tauros are index.ts's (actors), each kicking a dust streak 4 m ahead of it (1.0 s at 4 m/s: 05 §1.2's telegraph),
     drawn here as one decal each.
   Everything is procedural or from the world kit already shipped (props.glb): nothing is downloaded. */

export interface GymWorld {
  view: ArenaView;
  w: World;
  tick(dt: number): void;
  /** the k-th Tauros' dust: at (x, z), heading yaw, strength 0..1 (0 hides it) */
  dust(k: number, x: number, z: number, yaw: number, a: number): void;
}

const W = M.GYM;

export async function buildGym(onProgress?: (f: number) => void): Promise<GymWorld> {
  const BASE = import.meta.env.BASE_URL;
  const propsP = quiet(loadProps(`${BASE}world/props.glb`));
  const ar = { id: 'adv-gym', name: 'Threshing Barn', w: 300 * 40, h: 300 * 40, wall: 0, obstacles: [] as unknown[] };
  const w = world(ar, 7101);
  w.heightAt = M.heightGym;
  const { root, R } = w;
  // ---------- the afternoon: the overworld's light, a touch warmer and lower (the barn's shade carries the inside) ----------
  const haze = fog(w, '#d7e6ef', 90, 260);
  const sun = lights(w, { sky: '#a8bcf2', ground: '#dcb898', hemi: 1.55, sun: '#ffe9cc', sunI: 2.45, dir: [-0.45, 0.85, 0.5], ambient: 0.12, mapSize: 2048 });
  w.light!.cam = { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 200 };
  {
    const skyTex = tex('arena/tex/skydome01.png');
    skyDome(w, (dir, elev) => {
      const az = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
      const strip = texture(skyTex, vec2(az.mul(2), clamp(elev.div(0.5), 0, 1).oneMinus().mul(0.98).add(0.01))).level(float(0)).rgb;
      return mix(mix(vec3(haze.r, haze.g, haze.b), strip, smoothstep(-0.02, 0.06, elev)), vec3(0.16, 0.55, 0.93), smoothstep(0.45, 0.9, elev));
    });
  }
  onProgress?.(0.05);

  // ---------- the ground: one heightfield, its parts weighed per vertex ----------
  {
    const X0 = -90, X1 = 90, Z0 = -90, Z1 = 100, S = 0.5;
    const nx = Math.round((X1 - X0) / S), nz = Math.round((Z1 - Z0) / S);
    const geo = new PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz); geo.rotateX(-Math.PI / 2); geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    const pos = geo.attributes.position, n = pos.count;
    const aT = new Float32Array(n), aB = new Float32Array(n), aO = new Float32Array(n), aC = new Float32Array(n), aF = new Float32Array(n);
    const B = W.barn, P = W.pad;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const inBarn = x > B.x0 - 0.3 && x < B.x1 + 0.3 && z > B.z0 - 0.3 && z < B.z1 + 0.25;
      const outPad = Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1);
      // outside: the land beyond the walls rolls up a little, and the barn's floor sits on its sill
      let h = inBarn ? (z < W.loft.z1 ? 0.04 : 0.04) : M.heightGym(x, z);
      pos.setY(i, h);
      const tn = M.trackNear(x, z);
      aT[i] = inBarn || outPad > 0 ? 0 : M.smooth(W.track.hw + 0.45, W.track.hw - 0.35, Math.abs(tn.d));
      aB[i] = inBarn ? 1 : 0;
      aO[i] = M.smooth(-0.5, 1.5, outPad);
      const Rg = W.ring; aC[i] = inBarn ? 0 : M.smooth(0.16, 0.04, Math.abs(Math.hypot(x - Rg.x, z - Rg.z) - Rg.r));
      // straw strewn: thick in the barn, by the bale wall, the pens and the troughs
      aF[i] = inBarn ? 0.55 + 0.45 * M.smooth(10, 3, Math.hypot(x - 0, z - (-31))) : M.smooth(3.5, 0.5, Math.abs(z - W.baleZ)) * 0.6 + (z > W.baleZ && tn.d < -2.5 ? 0.25 : 0);
    }
    geo.setAttribute('aT', new BufferAttribute(aT, 1)); geo.setAttribute('aB', new BufferAttribute(aB, 1)); geo.setAttribute('aO', new BufferAttribute(aO, 1));
    geo.setAttribute('aC', new BufferAttribute(aC, 1)); geo.setAttribute('aF', new BufferAttribute(aF, 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mat = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    const T = attribute<'float'>('aT', 'float'), Bn = attribute<'float'>('aB', 'float'), O = attribute<'float'>('aO', 'float'), C = attribute<'float'>('aC', 'float'), F = attribute<'float'>('aF', 'float');
    const xz = positionWorld.xz;
    const low = mx_fractal_noise_float(vec3(xz.mul(0.13), 2), 3, 2, 0.5).mul(0.5).add(0.5), mid = mx_fractal_noise_float(vec3(xz.mul(0.6), 5), 2, 2, 0.5).mul(0.5).add(0.5);
    // turf (the paddock's, cropped short) and the meadow beyond the walls
    let grass = mix(hex('#5f9c3a'), hex('#8fc254'), low.mul(0.6).add(mid.mul(0.4)));
    const dabs = mx_noise_float(vec3(xz.x.mul(3.2), xz.y.mul(7.5), 11)).mul(0.5).add(0.5);
    grass = grass.mul(mix(float(0.9), float(1.08), smoothstep(0.25, 0.75, dabs)));
    grass = mix(grass, mix(hex('#467f34'), hex('#6c9a3e'), low), O.mul(0.7));
    // the track: churned earth, hoof-pocked, paler down its middle where the bulls run
    const hoof = smoothstep(0.12, 0.02, mx_worley_noise_float(vec2(xz.mul(2.2))));
    let dirt = mix(hex('#a26a40'), hex('#d1a06e'), low.mul(0.7).add(mid.mul(0.3))).mul(mix(float(1), float(0.78), hoof));
    dirt = mix(dirt, hex('#7a5232'), smoothstep(0.75, 0.2, T).mul(0.5));
    // the barn's floor: wide boards, scuffed, with straw over them
    const plankC = plank('#b08a62', '#6e543c', 0.34, positionWorld.x) as unknown as ReturnType<typeof hex>;
    let col = mix(grass, dirt, T);
    col = mix(col, plankC, Bn);
    // straw scattered over the floor and the pens: thin bright strands in two directions
    const strand = smoothstep(0.62, 0.9, mx_noise_float(vec3(xz.x.mul(9), xz.y.mul(1.6), 3)).max(mx_noise_float(vec3(xz.x.mul(1.6), xz.y.mul(9), 7))));
    col = mix(col, mix(hex('#d8b458'), hex('#f1d98a'), mid), strand.mul(F).mul(0.85));
    // the practice ring's chalk line
    col = mix(col, hex('#efeae0'), C.mul(smoothstep(0.25, 0.6, mx_noise_float(vec3(xz.mul(6), 1)).mul(0.5).add(0.5)).mul(0.4).add(0.6)));
    mat.colorNode = col;
    const ground = new Mesh(geo, mat); ground.receiveShadow = true; ground.castShadow = false; ground.name = 'terrain';
    root.add(ground);
  }
  onProgress?.(0.25);

  // ---------- materials ----------
  const woodM = wood('#9a7652', '#5f4632', 0.26), darkWoodM = wood('#7a5a3e', '#463224', 0.4), boardsM = wood('#b48a60', '#77573c', 0.3, positionWorld.y);
  const roofM = new MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0, side: DoubleSide });
  {
    // shingles in courses down the slope, each a slightly different red-brown; the shafts' gaps cut through (the shadow too)
    const row = positionWorld.y.mul(3.4).floor(), cell = positionWorld.x.mul(1.6).add(row.mul(0.5)).floor();
    const h1 = sin(cell.mul(91.7).add(row.mul(13.1))).mul(43758.5).fract();
    const edge = smoothstep(0.0, 0.12, positionWorld.y.mul(3.4).fract());
    const shingles = mix(hex('#6e3226'), hex('#9a4a32'), h1.mul(0.7).add(mx_noise_float(vec3(positionWorld.mul(0.4))).mul(0.15))).mul(mix(float(0.62), float(1), edge));
    // from inside, the roof's underside is its boarding, not its shingles
    const under = plank('#7a5a3e', '#4e3828', 0.3, positionWorld.x) as unknown as typeof shingles;
    roofM.colorNode = mix(under, shingles, smoothstep(-0.05, 0.05, normalWorld.y));
    let keep: ReturnType<typeof smoothstep> = float(1) as never;
    for (const [sx, sz, r] of SHAFTS) keep = keep.mul(smoothstep(r * 0.82, r, positionWorld.xz.sub(vec2(sx, sz)).length()));
    roofM.maskNode = keep.greaterThan(0.5);
  }
  const strawM = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, vertexColors: true });
  {
    const p = positionWorld;
    const fib = mx_noise_float(vec3(p.x.mul(18), p.y.mul(3), p.z.mul(18))).mul(0.5).add(0.5).max(mx_noise_float(vec3(p.x.mul(3), p.y.mul(18), p.z.mul(3))).mul(0.5).add(0.5));
    const base = mix(hex('#b98d3c'), hex('#ecd287'), smoothstep(0.3, 0.85, fib));
    strawM.colorNode = base.mul(vec3(attribute<'vec3'>('color', 'vec3'))).mul(mix(float(0.86), float(1.06), mx_noise_float(vec3(p.mul(0.9))).mul(0.5).add(0.5)));
  }
  const stoneM = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, vertexColors: true });
  {
    const n1 = mx_noise_float(vec3(positionWorld.mul(1.7))).mul(0.5).add(0.5), n2 = mx_fractal_noise_float(vec3(positionWorld.mul(5.5)), 2, 2, 0.5).mul(0.5).add(0.5);
    const lich = smoothstep(0.62, 0.8, mx_noise_float(vec3(positionWorld.mul(2.6))).mul(0.5).add(0.5));
    stoneM.colorNode = mix(vec3(attribute<'vec3'>('color', 'vec3')).mul(mix(float(0.84), float(1.1), n1)).mul(mix(float(0.93), float(1.05), n2)), hex('#8a9a5c'), lich.mul(0.35));
  }

  // ---------- the barn: frame, boards, loft, trusses, roof ----------
  const B = W.barn, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, WH = 5.2, RIDGE = 11.2;
  const frame: BufferGeometry[] = [], boards: BufferGeometry[] = [], darks: BufferGeometry[] = [], roofs: BufferGeometry[] = [];
  const box = (list: BufferGeometry[], w0: number, h0: number, d0: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
    const g = new BoxGeometry(w0, h0, d0); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); list.push(g); return g;
  };
  {
    const T = 0.36;   // wall thickness
    // the long walls (north, south with the great doors), the gable walls (east with the side door, west)
    box(boards, B.x1 - B.x0 + T, WH, T, cx, WH / 2, B.z0 - T / 2);
    for (const [a, b] of [[B.x0, W.doorS[0]], [W.doorS[1], B.x1]]) box(boards, b - a, WH, T, (a + b) / 2, WH / 2, B.z1 + T / 2);
    box(boards, W.doorS[1] - W.doorS[0], WH - 4.4, T, 0, 4.4 + (WH - 4.4) / 2, B.z1 + T / 2);   // over the great doors
    const dz0 = W.door.z - 1.5, dz1 = W.door.z + 1.5;
    for (const [a, b] of [[B.z0, dz0], [dz1, B.z1]]) box(boards, T, WH, b - a, B.x1 + T / 2, WH / 2, (a + b) / 2);
    box(boards, T, WH - 3.1, dz1 - dz0, B.x1 + T / 2, 3.1 + (WH - 3.1) / 2, W.door.z);
    box(boards, T, WH, B.z1 - B.z0, B.x0 - T / 2, WH / 2, cz);
    // the gables: triangles of boards up to the ridge
    for (const x of [B.x0 - T / 2, B.x1 + T / 2]) {
      boards.push(prism(x, T, WH, RIDGE, cz, (B.z1 - B.z0) / 2 + T));
    }
    // corner and door posts, the sill beam, the wall plates
    for (const [x, z] of [[B.x0, B.z0], [B.x1, B.z0], [B.x0, B.z1], [B.x1, B.z1], [W.doorS[0], B.z1], [W.doorS[1], B.z1], [B.x1, dz0], [B.x1, dz1]]) box(frame, 0.5, WH + 0.1, 0.5, x, WH / 2, z);
    for (const z of [B.z0, B.z1]) box(frame, B.x1 - B.x0 + 0.6, 0.4, 0.5, cx, WH - 0.1, z);
    for (const x of [B.x0, B.x1]) box(frame, 0.5, 0.4, B.z1 - B.z0 + 0.6, x, WH - 0.1, cz);
    box(frame, W.doorS[1] - W.doorS[0] + 0.6, 0.45, 0.6, 0, 4.45, B.z1 + 0.2);
    // the inside: two rows of posts carrying the tie-beams, a king-post truss on each bay line
    for (let x = B.x0 + 8; x < B.x1 - 1; x += 8) {
      for (const z of [-35.5, -24]) { box(frame, 0.42, WH, 0.42, x, WH / 2, z); M.addSolid({ x, z, r: 0.42 }, 'gym'); }
      box(frame, 0.34, 0.42, B.z1 - B.z0, x, WH + 0.1, cz);                                              // the tie-beam
      box(frame, 0.3, RIDGE - WH - 0.4, 0.3, x, (WH + RIDGE) / 2 - 0.1, cz);                              // the king post
      const run = (B.z1 - B.z0) / 2, ang = Math.atan2(RIDGE - WH, run), len = Math.hypot(run, RIDGE - WH);
      for (const s of [-1, 1]) box(frame, 0.28, 0.34, len, x, (WH + RIDGE) / 2, cz + s * run / 2, 0, s * ang);   // the principal rafters
      for (const s of [-1, 1]) box(frame, 0.22, 0.26, 3.6, x, WH + 2.0, cz + s * 3.1, 0, -s * 0.85);              // the struts
    }
    box(frame, B.x1 - B.x0 + 0.8, 0.36, 0.36, cx, RIDGE - 0.2, cz);                                       // the ridge beam
    // the roof: two slopes from the eaves (overhanging 0.7 m) to the ridge
    {
      const run = (B.z1 - B.z0) / 2 + 0.9, rise = RIDGE - WH + 0.35, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
      for (const s of [-1, 1]) box(roofs, B.x1 - B.x0 + 1.6, 0.16, len, cx, WH - 0.2 + rise / 2 + 0.1, cz + s * run / 2, 0, s * ang);
    }
    // the loft: its floor 3 m up along the north wall, the beam along its edge, its posts, a rail, the ladder at its east end
    const L = W.loft;
    box(boards, B.x1 - B.x0, 0.22, L.z1 - L.z0, cx, L.y - 0.11, (L.z0 + L.z1) / 2);
    box(frame, B.x1 - B.x0, 0.42, 0.4, cx, L.y - 0.3, L.z1);
    for (let x = B.x0 + 4; x < B.x1 - 1; x += 8) { box(frame, 0.38, L.y, 0.38, x, L.y / 2, L.z1); M.addSolid({ x, z: L.z1 + 0.1, r: 0.4 }, 'gym'); }
    box(frame, B.x1 - B.x0, 0.12, 0.12, cx, L.y + 1.0, L.z1 + 0.05);
    for (let x = B.x0 + 2; x < B.x1; x += 2) box(frame, 0.1, 1.0, 0.1, x, L.y + 0.5, L.z1 + 0.05);
    for (const s of [-1, 1]) box(frame, 0.1, 3.6, 0.1, B.x1 - 3 + s * 0.3, 1.7, L.z1 + 0.55, 0, -0.18);
    for (let k = 0; k < 8; k++) box(frame, 0.7, 0.07, 0.07, B.x1 - 3, 0.35 + k * 0.42, L.z1 + 0.2 + k * 0.075);
    // the great doors, swung open flat against the south wall outside; the side door open inward
    for (const s of [-1, 1]) box(darks, 0.16, 4.3, 6.2, s * 9.8, 2.15, B.z1 + 0.5, Math.PI / 2);
    box(darks, 0.12, 2.9, 2.6, B.x1 - 1.4, 1.45, W.door.z - 1.2, -1.1);
    // the threshing floor's stone and two troughs by the east wall
    {
      const g = new CylinderGeometry(1.3, 1.4, 0.7, 24); g.translate(-4, 0.35, -31); stones.push(paint(g, '#c9c2b4'));
      M.addSolid({ x: -4, z: -31, r: 1.45 }, 'gym');
      for (const z of [-21, -26]) { box(frame, 2.6, 0.7, 0.9, 20.5, 0.35, z); M.addBox({ x: 20.5, z, hx: 1.35, hz: 0.5, rot: 0 }, 'gym'); }
    }
    // colliders: the walls (the walk's edge stands inside them), the great doors' jambs, the side door's jambs
    for (const [a, b] of [[B.x0, W.doorS[0]], [W.doorS[1], B.x1]]) M.addBox({ x: (a + b) / 2, z: B.z1 + 0.15, hx: (b - a) / 2, hz: 0.35, rot: 0 }, 'gym');
  }
  onProgress?.(0.4);

  // ---------- bales: stacks in the barn, the bale wall across the infield, seats round the practice ring ----------
  const bales: BufferGeometry[] = [];
  const bale = (x: number, y: number, z: number, yaw: number, s = 1) => {
    const g = new RoundedBoxGeometry(1.5 * s, 0.75 * s, 0.85 * s, 2, 0.12 * s);
    const p = g.attributes.position, nrm = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const k = noise2(p.getX(i) * 4 + x, p.getY(i) * 4 + p.getZ(i) * 3 + z) * 0.03 * s; p.setXYZ(i, p.getX(i) + nrm.getX(i) * k, p.getY(i) + nrm.getY(i) * k, p.getZ(i) + nrm.getZ(i) * k); }
    g.rotateY(yaw + R.range(-0.05, 0.05)); g.translate(x, y + 0.375 * s, z);
    bales.push(paintStraw(g, R));
  };
  {
    // the barn: stacks against the west wall and in the north-east corner under the loft's ladder
    for (let k = 0; k < 6; k++) for (let lv = 0; lv < 3 - (k % 2); lv++) bale(B.x0 + 1.0, lv * 0.75, -36 + k * 1.6, Math.PI / 2);
    for (let k = 0; k < 4; k++) for (let lv = 0; lv < 2; lv++) bale(B.x0 + 1.95, lv * 0.75, -35.2 + k * 1.6, Math.PI / 2);
    M.addBox({ x: B.x0 + 1.5, z: -32, hx: 1.2, hz: 5.2, rot: 0 }, 'gym');
    for (let k = 0; k < 5; k++) bale(8 + k * 1.6, 0, -38.4, 0);
    for (let k = 0; k < 4; k++) bale(8.8 + k * 1.6, 0.75, -38.4, 0);
    M.addBox({ x: 11.2, z: -38.4, hx: 4.1, hz: 0.6, rot: 0 }, 'gym');
    // on the loft: a long stack (seen from below)
    for (let x = B.x0 + 2; x < B.x1 - 5; x += 1.6) for (let lv = 0; lv < 2; lv++) if ((x * 7 + lv) % 3 > 0.6) bale(x, W.loft.y + lv * 0.75, -44.5, 0);
    // the bale wall across the infield (two high, staggered), from hurdle to hurdle
    const zb = W.baleZ, half = 22.9;
    for (let x = -half + 0.75; x < half; x += 1.55) { bale(x, 0, zb - 0.25, 0); bale(x + 0.7, 0.75, zb + 0.15, 0, 0.98); }
    M.addBox({ x: 0, z: zb, hx: half + 0.3, hz: 0.75, rot: 0 }, 'gym');
    // seats round the practice ring
    for (const a of [0.4, 1.9, 3.5, 5.2]) { const x = W.ring.x + Math.cos(a) * (W.ring.r + 1.4), z = W.ring.z + Math.sin(a) * (W.ring.r + 1.4); bale(x, 0, z, -a); M.addSolid({ x, z, r: 0.75 }, 'gym'); }
  }

  // ---------- the paddock's dry-stone walls, the hurdles and gaps, the strips' cross-fences, the pens, the keeper's gate ----------
  const P = W.pad;
  {
    const pal = ['#a39a8a', '#b3a998', '#928a7c', '#bcb3a2', '#9d9384', '#878071'];
    const wallRun = (ax: number, az: number, bx: number, bz: number) => {
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, yaw = Math.atan2(ux, uz) - Math.PI / 2;
      let y = 0, row = 0;
      while (y < 1.25) {
        const rh = Math.min(1.35 - y, R.range(0.26, 0.38));
        let s = row % 2 ? R.range(0.2, 0.5) : 0;
        while (s < L) {
          const len = Math.min(L - s, R.range(0.55, 1.05)), c = s + len / 2;
          if (len > 0.18) {
            const g = stoneGeo(len - 0.04, rh - 0.03, 0.62 + R.range(-0.08, 0.08), R, 0.22, 1);
            g.rotateZ(R.range(-0.04, 0.04)); g.rotateY(yaw + R.range(-0.04, 0.04));
            g.translate(ax + ux * c, y + rh / 2, az + uz * c);
            stones.push(paint(g, pal[Math.floor(R() * pal.length)]));
          }
          s += len;
        }
        y += rh; row++;
      }
      // the coping: stones on edge along the top
      for (let s = 0.2; s < L; s += 0.34) { const g = stoneGeo(0.26, 0.36, 0.5, R, 0.25, 1); g.rotateY(yaw); g.rotateX(R.range(-0.12, 0.12)); g.translate(ax + ux * s, y + 0.16, az + uz * s); stones.push(paint(g, pal[Math.floor(R() * pal.length)])); }
    };
    const e = 0.45;
    wallRun(P.x0 - e, P.z1 + e, P.x1 + e, P.z1 + e);
    wallRun(P.x0 - e, P.z0, P.x0 - e, P.z1 + e);
    wallRun(P.x1 + e, P.z0, P.x1 + e, P.z1 + e);
    wallRun(P.x0 - e, P.z0 - e, B.x0 - 0.3, P.z0 - e);
    wallRun(B.x1 + 0.3, P.z0 - e, P.x1 + e, P.z0 - e);
  }
  const fenceM = woodM;
  {
    // a hurdle line: posts every ~2.3 m, two rails between, a collider per span; none over a crossing's gap
    const hurdles = (off: number) => {
      const n = Math.round(M.TRACK_LEN / 2.3);
      for (let k = 0; k < n; k++) {
        const s0 = (k / n) * M.TRACK_LEN, s1 = ((k + 1) / n) * M.TRACK_LEN, t0 = M.trackAngleAt(s0), t1 = M.trackAngleAt(s1), tm = M.trackAngleAt((s0 + s1) / 2);
        const a = offAt(t0, off), b = offAt(t1, off);
        if (!M.inGap(t0, 1.7) && !(k > 0 && M.inGap(M.trackAngleAt(((k - 1) / n) * M.TRACK_LEN), 1.7) && M.inGap(t0, 2.6))) post(a.x, a.z);
        if (M.inGap(tm, 1.9)) continue;
        const L = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        for (const y of [0.55, 1.0]) { const g = new BoxGeometry(0.09, 0.14, L + 0.1); g.rotateY(yaw); g.translate(mx, y, mz); fence.push(g); }
        M.addBox({ x: mx, z: mz, hx: 0.16, hz: L / 2 + 0.06, rot: -yaw }, 'gym');
      }
    };
    const fence: BufferGeometry[] = [];
    const post = (x: number, z: number) => { const g = new CylinderGeometry(0.08, 0.1, 1.25, 7); g.translate(x, 0.6, z); fence.push(g); };
    hurdles(-W.fence); hurdles(W.fence);
    // the cross-fences that close the side strips off from the barn's strip
    for (const s of [-1, 1]) {
      const xo = offAt(Math.atan2(-(W.track.z - W.stripZ) / (W.track.b + W.fence), s * Math.sqrt(Math.max(0, 1 - ((W.track.z - W.stripZ) / (W.track.b + W.fence)) ** 2))), W.fence).x;
      const a = Math.min(xo, s * (P.x1 + 0.4)), b = Math.max(xo, s * (P.x1 + 0.4)), L = b - a;
      for (let x = a; x <= b + 0.01; x += L / Math.max(1, Math.round(L / 2.3))) post(x, W.stripZ);
      for (const y of [0.55, 1.0]) { const g = new BoxGeometry(L, 0.14, 0.09); g.translate((a + b) / 2, y, W.stripZ); fence.push(g); }
      M.addBox({ x: (a + b) / 2, z: W.stripZ, hx: L / 2, hz: 0.16, rot: 0 }, 'gym');
    }
    // the keeper's gate behind Hob: two tall posts, a lintel with the flail hung on it, its gate leaves open
    {
      const gx = -7.2, gz = 28.6;
      for (const s of [-1, 1]) { const g = new BoxGeometry(0.34, 3.4, 0.34); g.translate(gx + s * 1.7, 1.7, gz); fence.push(g); M.addSolid({ x: gx + s * 1.7, z: gz, r: 0.3 }, 'gym'); }
      { const g = new BoxGeometry(4.2, 0.36, 0.42); g.translate(gx, 3.35, gz); fence.push(g); }
      for (const s of [-1, 1]) { const g = new BoxGeometry(1.6, 1.15, 0.08); g.rotateY(s * 1.2); g.translate(gx + s * 2.1, 0.75, gz - 0.55); fence.push(g); }
      // the flail: a handle and its swingle on a short strap
      { const g = new CylinderGeometry(0.045, 0.05, 1.3, 6); g.rotateZ(0.25); g.translate(gx - 0.35, 2.55, gz + 0.25); fence.push(g); }
      { const g = new CylinderGeometry(0.06, 0.06, 0.8, 6); g.rotateZ(-0.35); g.translate(gx + 0.42, 2.25, gz + 0.25); fence.push(g); }
      // the pens: two little hurdle pens either side of the gate, a trough in each
      for (const s of [-1, 1]) {
        const px = gx + s * 5.6, pz = 30.2;
        for (const [ax, az, bx, bz] of [[px - 2, pz - 1.6, px + 2, pz - 1.6], [px - 2, pz - 1.6, px - 2, pz + 1.6], [px + 2, pz - 1.6, px + 2, pz + 1.6]] as const) {
          const L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
          post(ax, az); post(bx, bz);
          for (const y of [0.5, 0.95]) { const g = new BoxGeometry(0.08, 0.12, L); g.rotateY(yaw); g.translate((ax + bx) / 2, y, (az + bz) / 2); fence.push(g); }
          M.addBox({ x: (ax + bx) / 2, z: (az + bz) / 2, hx: 0.15, hz: L / 2, rot: -yaw }, 'gym');
        }
        const t = new BoxGeometry(2.0, 0.55, 0.7); t.translate(px, 0.28, pz + 0.6); fence.push(t);
      }
    }
    addMerged(root, fence, fenceM, 'hurdles');
  }
  onProgress?.(0.55);

  // ---------- one draw per material ----------
  addMerged(root, frame, darkWoodM, 'barn-frame');
  addMerged(root, boards, boardsM, 'barn-boards');
  addMerged(root, darks, darkWoodM, 'barn-doors');
  addMerged(root, roofs, roofM, 'barn-roof');
  addMerged(root, bales, strawM, 'bales');
  addMerged(root, stones, stoneM, 'walls');
  // the paddock's wall colliders (the walk's edge sits inside them)

  // ---------- light through the roof: three shafts of dusty afternoon in the barn ----------
  {
    const tubes: BufferGeometry[] = [];
    for (const [sx, sz, r] of SHAFTS) {
      // the sun's direction tilts each shaft: from the roof gap down to the floor
      const top = 9.5, g = new CylinderGeometry(r * 0.7, r * 0.95, top, 18, 1, true);
      g.translate(0, top / 2, 0);
      const k = new Float32Array(g.attributes.position.count);
      for (let i = 0; i < k.length; i++) k[i] = g.attributes.position.getY(i) / top;
      g.setAttribute('k', new BufferAttribute(k, 1));
      // lean along the sun: x -0.45, z 0.5 over 0.85 up (lights() above)
      const lean = (y: number) => [(-0.45 / 0.85) * y, (0.5 / 0.85) * y];
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), [lx, lz] = lean(y - top); p.setXYZ(i, p.getX(i) + sx + lx, y, p.getZ(i) + sz + lz); }
      tubes.push(g);
    }
    const merged = mergeGeometries(tubes, false)!;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false });
    const k = attribute<'float'>('k', 'float'), streak = mx_noise_float(vec3(positionWorld.x.mul(1.3).add(positionWorld.z.mul(0.9)), k.mul(2).sub(time.mul(0.06)), 4)).mul(0.5).add(0.5);
    m.colorNode = hex('#ffe6b8');
    const lensIn = cameraPosition.distance(positionWorld);
    m.opacityNode = smoothstep(1.0, 0.2, k).mul(smoothstep(0.0, 0.12, k)).mul(streak.mul(0.6).add(0.4)).mul(0.085).mul(smoothstep(1.5, 4.5, lensIn));
    const shafts = new Mesh(merged, m); shafts.name = 'particles'; shafts.renderOrder = 3;
    root.add(shafts);
    for (const [sx, sz, r] of SHAFTS.slice(0, 2)) particles(w, { count: 40, area: [r * 1.2, r * 1.2, 6], mode: 'fall', speed: 0.02, size: [0.03, 0.07], color: '#fff2d6', opacity: 0.5, sway: 0.8, y0: 0, origin: [sx - 1.5, sz + 1.5] });
  }
  // chaff drifting over the paddock
  particles(w, { count: 60, area: [30, 30, 5], mode: 'drift', speed: 0.05, size: [0.03, 0.07], color: '#f2dc9a', opacity: 0.45, sway: 1.6, y0: 0.4, origin: [0, 16] });

  // ---------- the Tauros' dust: a streak on the track ahead of each bull ----------
  const dusts: Mesh[] = [];
  {
    const geo = new PlaneGeometry(2.8, 5.6, 1, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0.08, 1.6);
    for (let k = 0; k < 3; k++) {
      const a = uniform(0);
      const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
      const q = uv().sub(vec2(0.5, 0.5)).mul(vec2(2, 2)), d = q.length();
      const n = mx_fractal_noise_float(vec3(positionWorld.xz.mul(0.9), time.mul(1.6).add(k * 3)), 3, 2, 0.5).mul(0.5).add(0.5);
      m.colorNode = mix(hex('#b88a5c'), hex('#e6c79c'), n);
      m.opacityNode = smoothstep(1.0, 0.35, d).mul(smoothstep(0.3, 0.75, n)).mul(0.75).mul(a);
      const mesh = new Mesh(geo, m); mesh.visible = false; mesh.renderOrder = 2; mesh.name = 'pool';
      mesh.userData.a = a;
      root.add(mesh); dusts.push(mesh);
    }
  }

  // ---------- outside the walls: trees, hedges, a field fence; flowers along the walls' feet ----------
  const props = await propsP;
  const place: Placement[] = [];
  const Pp = (name: string, x: number, z: number, s: number, tint?: number) => { if (props.get(name)) place.push({ name, x, z, rot: R() * Math.PI * 2, scale: sc(name, s), tint }); };
  for (let i = 0; i < 900 && place.length < 150; i++) {
    const x = (R() - 0.5) * 170, z = (R() - 0.5) * 180 + 5, out = Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1);
    const nearBarn = x > B.x0 - 6 && x < B.x1 + 6 && z > B.z0 - 8 && z < B.z1;
    if (out < 4 || nearBarn) continue;
    Pp(R.pick(['Tree_1', 'Tree_2', 'Tree_3', 'Tree_5', 'Pine_1', 'Pine_3']), x, z, R.range(1.0, 1.45), Math.floor(R() * 5));
  }
  for (let i = 0; i < 600; i++) {
    const x = (R() - 0.5) * 80, z = (R() - 0.5) * 80 + 16, out = Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1);
    if (out < 0.9 || out > 4 || (x > B.x0 - 1 && x < B.x1 + 1 && z < B.z1 + 1)) continue;
    Pp(R.pick(['Bush_1', 'Bush_with_Flowers_1', 'Fern_1', 'Plant_Big_1', 'Flower_Group_1']), x, z, R.range(0.9, 1.3), Math.floor(R() * 5));
  }
  // inside: tufts along the walls' feet and the hurdles, clover in the turf
  for (let i = 0; i < 900; i++) {
    const x = P.x0 + R() * (P.x1 - P.x0), z = P.z0 + R() * (P.z1 - P.z0), tn = M.trackNear(x, z);
    if (Math.abs(tn.d) < W.track.hw + 0.6 || z < B.z1 + 1 || Math.abs(z - W.baleZ) < 1.4 || Math.hypot(x - W.ring.x, z - W.ring.z) < W.ring.r + 0.6) continue;
    Pp(R.pick(['Clover_1', 'Grass_Wispy_1', 'Grass_1', 'Flower_Single_1', 'Clover_2']), x, z, R.range(0.7, 1.05));
  }
  root.add(instanceProps(props, place, (x, z) => (Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1) > 0 ? groundOut(x, z) : M.heightGym(x, z))));
  onProgress?.(0.85);

  const view = done(w, sun, { hudSeat: 0.34 });
  onProgress?.(1);
  return {
    view, w,
    tick() { /* shafts, dust and chaff run on time() in their shaders */ },
    dust(k, x, z, yaw, a) {
      const d = dusts[k]; if (!d) return;
      d.visible = a > 0.01; if (!d.visible) return;
      d.position.set(x, M.heightGym(x, z), z); d.rotation.y = yaw;
      (d.userData.a as { value: number }).value = a;
    },
  };
}

/** the roof's missing shingles: where the three shafts come in (x, z, radius) */
const SHAFTS: [number, number, number][] = [[-12, -27, 1.3], [6, -34, 1.1], [14, -24, 0.9]];
/** the stones of the barn's threshing floor and the paddock's walls (one merged draw) */
const stones: BufferGeometry[] = [];
/** the land beyond the paddock's walls (gym.ts's ground rolls up there) */
function groundOut(x: number, z: number) {
  const P = W.pad, out = Math.max(P.x0 - x, x - P.x1, P.z0 - z, z - P.z1);
  return out > 0 ? M.heightGym(x, z) : M.heightGym(x, z);
}
/** a point off the track's middle line by `off` m (out of the oval positive), at angle t */
function offAt(t: number, off: number) {
  const T = W.track, nx = T.b * Math.cos(t), nz = T.a * Math.sin(t), l = Math.hypot(nx, nz) || 1, p = M.trackAt(t);
  return { x: p.x + (nx / l) * off, z: p.z + (nz / l) * off };
}
/** a gable: a triangular slab of thickness t at x, from the wall plate (y0) to the ridge (y1), half-width hz about cz */
function prism(x: number, t: number, y0: number, y1: number, cz: number, hz: number) {
  const a = x - t / 2, b = x + t / 2;
  const v = [[a, y0, cz - hz], [a, y0, cz + hz], [a, y1, cz], [b, y0, cz - hz], [b, y0, cz + hz], [b, y1, cz]];
  const tri = [[0, 1, 2], [3, 5, 4], [0, 2, 3], [3, 2, 5], [1, 4, 2], [4, 5, 2], [0, 3, 1], [1, 3, 4]];
  const pos: number[] = [];
  for (const f of tri) for (const i of f) pos.push(...v[i]);
  const g = new BoxGeometry(1, 1, 1).toNonIndexed();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g.computeVertexNormals();
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
const wood = (base: string, dark: string, board: number, along?: Parameters<typeof plank>[3]) => {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  m.colorNode = plank(base, dark, board, along);
  return m;
};
/** merged into one mesh (every geometry made unindexed first, so mixed kinds merge) */
export function addMerged(root: Object3D, geos: BufferGeometry[], mat: Material, name: string, shadow = true) {
  if (!geos.length) return null;
  const list = geos.map((g) => { const u = g.index ? g.toNonIndexed() : g; if (u !== g) g.dispose(); return u; });
  const keep = ['position', 'normal', 'uv', ...(list.every((g) => g.attributes.color) ? ['color'] : [])];
  for (const g of list) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  for (const g of list) if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  if (!merged) { console.warn('[gym] merge failed', name); return null; }
  merged.computeBoundingSphere();
  const mesh = new Mesh(merged, mat); mesh.castShadow = mesh.receiveShadow = shadow; mesh.name = name;
  root.add(mesh);
  return mesh;
}
/** a stone's vertex colour, a shade either way */
function paint(g: BufferGeometry, col: string): BufferGeometry {
  const u = g.index ? g.toNonIndexed() : g;
  if (u !== g) g.dispose();
  const c = new Color(col), n = u.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  u.setAttribute('color', new Float32BufferAttribute(a, 3));
  return u;
}
/** a bale's tint: fresh gold to last year's grey-brown */
function paintStraw(g: BufferGeometry, R: Rng) {
  const v = R(), col = v < 0.7 ? '#ffffff' : v < 0.88 ? '#e8d8b8' : '#c9b89a';
  return paint(g, col);
}
/** A dressed stone w x h x d, centred: a rounded box (seg segments on its arrises) whose faces are a little lumpy (cave.ts's) */
export function stoneGeo(w: number, h: number, d: number, R: Rng, round = 0.2, seg = 2) {
  const r = Math.max(0.02, Math.min(w, h, d) * round * R.range(0.8, 1.15));
  const g = new RoundedBoxGeometry(w, h, d, seg, r);
  const pos = g.attributes.position, nor = g.attributes.normal, ox = R.range(0, 90), oz = R.range(0, 90), amp = Math.min(0.03, Math.min(w, h, d) * 0.07);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = noise2(x * 2.6 + ox + z * 1.7, y * 2.6 + oz - z * 1.3) * amp + noise2(x * 7 + oz, y * 7 + z * 5 + ox) * amp * 0.35;
    pos.setXYZ(i, x + nor.getX(i) * k, y + nor.getY(i) * k, z + nor.getZ(i) * k);
  }
  return g;
}
