import { BackSide, Box3, Color, ColorManagement, DirectionalLight, Group, HalfFloatType, HemisphereLight, MeshBasicNodeMaterial, NeutralToneMapping, NodeMaterial, NoToneMapping, PerspectiveCamera, QuadMesh, RenderTarget, Scene, SRGBColorSpace, Texture, Vector2, Vector3, Vector4, type Material, type Mesh, type Object3D } from 'three/webgpu';
import { abs, cameraProjectionMatrix, float, length, max, min, mix, modelViewMatrix, normalize, normalLocal, positionLocal, renderOutput, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { warmPipelines, type Renderer } from '../engine/renderer';
import { disposeModel, spawnModel, type Model } from '../engine/models';
import { CUSTOM, ownTrainer, peerTrainer, savedLook, spawnTrainer, trainerFor, type TrainerBody } from './trainer';
import { lookKey } from '../avatar/look';

/* Team shots: a trainer with their team posed round them like the official group art, live in 3D on the menus.
   The 2D UI calls R3D.teamShot(slot, { trainer, team, mirror, rect }) every frame it wants the group in rect (CSS px) and
   leaves that rect clear on its own canvas, the way the Setup head-cams work (lineup.ts / portrait.ts): two small draws
   per slot, straight after the call:
     1. the group alone (a scene of its own: the bodies, a soft key, a rim and a sky / ground fill, ink outlines drawn
        like renderer.ts's) into a rect-sized 4x MSAA target, transparent round the bodies;
     2. that target onto the 3D canvas inside rect (viewport + scissor), tone-mapped like the head-cams, over an optional
        backdrop.
   Composition (layout): sizes on a compressed curve (the trainer is 1, Pikachu ~0.65, Snorlax ~1.4, nothing past 1.75);
   the trainer front and centre; the biggest at the back, mid-size ones flanking, small ones at the trainer's feet; each
   turned three-quarters to the viewer and the whole group a little toward the other side (mirror flips it all). Every
   body is placed against the boxes of the ones before it and slid out until nothing intersects. A narrow-lens camera a
   little below the group looks up at it, framed so the cluster fills the rect, feet on its bottom margin, the trainer
   never more than ~62% of its height.
   Bodies load on first ask; each new one is drawn once alone into the slot's target (its shaders build on that frame, one
   body a frame, their pipelines compiling side by side in the GPU process: renderer.ts warmPipelines) before a group that
   needs it shows, and a team change keeps the old group on screen until the new one is whole, so a swap never shows half a
   team or a shader stall. Bodies a slot no longer uses are freed after KEEP_MS. A slot nobody draws for KEEP_MS (a fight)
   lets its target go but keeps its group warm, its shaders with it, so the next Setup or Loading screen shows it at once
   with nothing to build; it goes whole after PARK_MS. */

export type Rect = { x: number; y: number; w: number; h: number };
export interface TeamShotOpts {
  /** a Masters trainer id (R3D.trainers), 'custom' (the player's own from the creator), any other name (resolved like
   *  the battle's trainerFor: a Masters trainer of that name, a Let's Go character of that name such as Blue, else one
   *  picked from it), or nothing for the team alone */
  trainer?: string | null;
  /** with trainer 'custom': this look (an online opponent's, za-theme.js NET) instead of the player's saved one */
  look?: unknown;
  /** species ids (or names), up to six, in team order */
  team?: string[];
  /** the group faces left: the foe's shot, on the right of the screen */
  mirror?: boolean;
  /** where, in CSS px on the canvas */
  rect?: Rect;
  /** false: not drawn this frame (the same as not calling) */
  visible?: boolean;
  /** false: no idle animation, the picture is drawn once per team and size and reused (cheapest) */
  live?: boolean;
  /** a backdrop under the group: one CSS colour, or [top, bottom] for a vertical gradient; none by default (transparent) */
  bg?: string | [string, string] | null;
  /** rounded corners for the backdrop and the group, CSS px */
  radius?: number;
}

const FOV = 10;              // a long lens: a row further back stands nearly as tall as it is
const PITCH = -0.14;         // the camera a little above, looking down: each row back stands higher in the frame (rad)
const BIAS = 0.3;            // the whole group turned toward the other side (rad; mirror turns it the other way)
const TMIN = 0.55, TMAX = 0.65; // the trainer's share of the frame's height (a taller group crops, feet first)
const MX = 0.03, MB = 0.02, MT = 0.05; // margins (share of the frame)
const TRAINER_EQ = 1.45;     // a person on the roster's size curve (sp.height), before the box-art compression
const BACK_MIN = 1.15, FRONT_MAX = 0.9; // big enough to tower from the back row / small enough to sit at the feet
const KEEP_MS = 20000;       // unused bodies are freed after this, and undrawn slots let their target go
const PARK_MS = 600000;      // undrawn slots are freed whole after this
const RETRY_MS = 15000;      // a body that failed to load is asked again after this
const MAX_SLOTS = 2;         // a soft cap: a new slot frees the least recently drawn one if it hasn't drawn for a second
const RT_STEP = 64, RT_MAX_W = 1600, RT_MAX_H = 900;
const INK = new Color(0.07, 0.05, 0.1); // renderer.ts's outline colour
const NB = 4, NS = 16, TAU = Math.PI * 2; // footprint: height bands x angular sectors

/** display height (trainer = 1) from the roster's height: smaller ones as they are, bigger ones compressed, clamped */
export function teamShotHeight(h: number) {
  const r = h / TRAINER_EQ;
  return Math.min(1.9, Math.max(0.42, r < 1 ? r : Math.pow(r, 0.8)));
}
const toId = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
// long bodies (Lapras, Rapidash, Onix) turn further, so they show their length and not a head-on face
const LONG = new Set(['quad', 'fish', 'serpent']);

/** a body's footprint at scale 1, facing +z: per height band (NB from its lowest point up), the furthest it reaches from
 *  its middle (cx, cz) in each of NS directions. Star-shaped, so a wing over a small one's head or a tail between two
 *  bodies doesn't count as a clash the way a box would. */
interface Shape { cx: number; cz: number; y0: number; bh: number; r: Float32Array; on: boolean[]; rm: number }

interface Body {
  key: string;
  mon?: Model;
  tr?: TrainerBody;
  root?: Object3D;
  /** its own height at scale 1 (m): the model's for a Pokemon, the measured top for a trainer */
  h: number;
  /** its idle box and footprint at scale 1, facing +z, measured on its warm-up frame */
  box?: Box3;
  shape?: Shape;
  ready: boolean;
  warm: boolean;
  /** its warm-up's pipelines are compiling */
  warming?: boolean;
  used: number;
  failed?: number;
  dead?: boolean;
  /** placement: scale, facing, position */
  s: number; yaw: number; pos: Vector3;
}

// ---- one light rig for every shot: three keys its shaders by the lights' ids, so the same lights mean the same programs
const rig = new Group();
const key = new DirectionalLight(0xfff1de, 2.3);
const rim = new DirectionalLight(0xe2ecff, 1.6);
const fill = new HemisphereLight(0xeef2ff, 0xcdb79c, 1.45);
rig.add(key, rim, fill, key.target, rim.target);
rig.name = 'teamshot-lights';
/** the key from the front on the side the group faces, high; the rim from behind the other side */
function aimLights(mirror: boolean, c: Vector3) {
  const m = mirror ? -1 : 1;
  key.position.set(c.x + 2.2 * m, c.y + 3, c.z + 3.2); key.target.position.copy(c);
  rim.position.set(c.x - 2.6 * m, c.y + 1.6, c.z - 3); rim.target.position.copy(c);
}

/** a body's box and footprint: visible meshes only (effect meshes for attacks stay hidden), skinned to its current pose */
function measure(root: Object3D): { box: Box3; shape: Shape } {
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const box = new Box3(), v = new Vector3(), P: number[] = [];
  root.traverseVisible((o) => {
    const m = o as Mesh, pos = m.isMesh ? m.geometry?.attributes?.position : undefined;
    if (!pos) return;
    const step = Math.max(1, Math.ceil(pos.count / 5000));   // CPU skinning per vertex: a sample is plenty
    for (let i = 0; i < pos.count; i += step) {
      m.getVertexPosition(i, v);
      // the creator's avatar (parts rebound onto one skeleton) comes out NaN through three's CPU skinning: its bind pose
      if (!Number.isFinite(v.x + v.y + v.z)) v.fromBufferAttribute(pos, i);
      v.applyMatrix4(m.matrixWorld);
      if (Number.isFinite(v.x + v.y + v.z)) { box.expandByPoint(v); P.push(v.x, v.y, v.z); }
    }
  });
  if (box.isEmpty() || !(box.max.y - box.min.y > 1e-3)) {
    box.set(new Vector3(-0.3, 0, -0.3), new Vector3(0.3, 1, 0.3));
    return { box, shape: { cx: 0, cz: 0, y0: 0, bh: 0.25, r: new Float32Array(NB * NS).fill(0.3), on: Array(NB).fill(true), rm: 0.3 } };
  }
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, y0 = box.min.y, bh = (box.max.y - y0) / NB;
  const raw = new Float32Array(NB * NS);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i] - cx, z = P[i + 2] - cz, b = Math.min(NB - 1, Math.max(0, Math.floor((P[i + 1] - y0) / bh)));
    const s = Math.floor(((Math.atan2(z, x) + Math.PI) / TAU) * NS) % NS, d = Math.hypot(x, z), k = b * NS + s;
    if (d > raw[k]) raw[k] = d;
  }
  // close one-sector gaps, then a margin for the idle's sway and the ink
  const r = new Float32Array(NB * NS), on: boolean[] = [];
  for (let b = 0; b < NB; b++) {
    let any = false;
    for (let s = 0; s < NS; s++) {
      const k = b * NS, a = raw[k + ((s + NS - 1) % NS)], c = raw[k + ((s + 1) % NS)];
      r[k + s] = Math.max(raw[k + s], Math.min(a, c)) * 1.06;
      any ||= r[k + s] > 0;
    }
    on.push(any);
  }
  return { box, shape: { cx, cz, y0, bh, r, on, rm: r.reduce((a, v) => Math.max(a, v), 0) } };
}

/** the footprint's reach (scale 1) in band b toward local angle ang (atan2(z, x)), between sector middles */
function reach(sh: Shape, b: number, ang: number) {
  const t = ((ang + Math.PI) / TAU) * NS - 0.5, i = Math.floor(t), f = t - i;
  const r0 = sh.r[b * NS + ((i % NS) + NS) % NS], r1 = sh.r[b * NS + (((i + 1) % NS) + NS) % NS];
  return r0 + (r1 - r0) * f;
}
/** where a body's footprint middle stands, world XZ */
function mid(b: Body, out: { x: number; z: number }) {
  const sh = b.shape!, c = Math.cos(b.yaw), n = Math.sin(b.yaw), x = sh.cx * b.s, z = sh.cz * b.s;
  out.x = b.pos.x + x * c + z * n; out.z = b.pos.z - x * n + z * c;
  return out;
}
const _ma = { x: 0, z: 0 }, _mb = { x: 0, z: 0 };
/** world point (x, z) inside B's band kb */
function within(B: Body, kb: number, mb: { x: number; z: number }, x: number, z: number) {
  const dx = x - mb.x, dz = z - mb.z, c = Math.cos(B.yaw), n = Math.sin(B.yaw);
  const lx = dx * c - dz * n, lz = dx * n + dz * c;
  return Math.hypot(lx, lz) < reach(B.shape!, kb, Math.atan2(lz, lx)) * B.s;
}
/** any of A's outline points (or its middle) inside B, in a height band both reach */
function into(A: Body, B: Body) {
  const sa = A.shape!, sb = B.shape!, ma = mid(A, _ma), mb = mid(B, _mb), c = Math.cos(A.yaw), n = Math.sin(A.yaw);
  for (let ka = 0; ka < NB; ka++) {
    if (!sa.on[ka]) continue;
    const ya0 = A.pos.y + (sa.y0 + ka * sa.bh) * A.s, ya1 = ya0 + sa.bh * A.s;
    for (let kb = 0; kb < NB; kb++) {
      if (!sb.on[kb]) continue;
      const yb0 = B.pos.y + (sb.y0 + kb * sb.bh) * B.s, yb1 = yb0 + sb.bh * B.s;
      if (ya1 <= yb0 || yb1 <= ya0) continue;
      if (within(B, kb, mb, ma.x, ma.z)) return true;
      for (let s = 0; s < NS; s++) {
        const r = sa.r[ka * NS + s] * A.s;
        if (!r) continue;
        const th = ((s + 0.5) / NS) * TAU - Math.PI, lx = r * Math.cos(th), lz = r * Math.sin(th);
        if (within(B, kb, mb, ma.x + lx * c + lz * n, ma.z - lx * n + lz * c)) return true;
      }
    }
  }
  return false;
}
const _ca = { x: 0, z: 0 }, _cb = { x: 0, z: 0 };
/** the two footprints overlap: a cheap test of their bounding circles first, then each outline against the other */
function clash(A: Body, B: Body) {
  const a = mid(A, _ca), b = mid(B, _cb);
  if (Math.hypot(a.x - b.x, a.z - b.z) >= A.shape!.rm * A.s + B.shape!.rm * B.s) return false;
  return into(A, B) || into(B, A);
}

const SP = Math.sin(PITCH), CP = Math.cos(PITCH);
type Band = { x0: number; x1: number; y0: number; y1: number };
/** a body's silhouette as the camera about sees it (along -z, pitched; the lens is long): per band, its screen span */
function bands(b: Body): Band[] {
  const sh = b.shape!, m = mid(b, { x: 0, z: 0 }), c = Math.cos(b.yaw), n = Math.sin(b.yaw), out: Band[] = [];
  for (let k = 0; k < NB; k++) {
    if (!sh.on[k]) continue;
    let x0 = Infinity, x1 = -Infinity;
    for (let s = 0; s < NS; s++) {
      const r = sh.r[k * NS + s] * b.s, th = ((s + 0.5) / NS) * TAU - Math.PI, x = m.x + r * Math.cos(th) * c + r * Math.sin(th) * n;
      if (r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    }
    const y0 = b.pos.y + (sh.y0 + k * sh.bh) * b.s, y1 = y0 + sh.bh * b.s;
    out.push({ x0, x1, y0: y0 * CP + m.z * SP, y1: y1 * CP + m.z * SP });
  }
  return out;
}
/** how much of b's top half shows past the bodies in front of it and inside the frame's sides (half width hw, trainer
 *  heights; 0-1), sampled on a grid over its top two bands */
function shows(b: Body, placed: Body[], hw: number) {
  const mine = bands(b).slice(-2), z = mid(b, { x: 0, z: 0 }).z;
  const front = placed.filter((p) => mid(p, _mb).z > z + 0.05).flatMap(bands);
  let seen = 0, all = 0;
  for (const r of mine) for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) {
    const x = r.x0 + ((i + 0.5) / 10) * (r.x1 - r.x0), y = r.y0 + ((j + 0.5) / 5) * (r.y1 - r.y0);
    all++;
    if (Math.abs(x) < hw && !front.some((f) => x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1)) seen++;
  }
  return all ? seen / all : 1;
}

/** Pose the cast (cast[0] is the trainer when `trainer`) for a rect of this aspect: sets each body's s / yaw / pos,
 *  mirrored when asked. Rows by size rank: up to three of the biggest at the back, the smallest two (if small) at the
 *  feet, the rest flanking the trainer, bigger ones nearer. Each body starts at its spot and slides (out, back or
 *  forward, by row) until it touches nothing placed before it; placed trainer, flanks, back row, feet, so every row is
 *  pushed clear of the ones in front of it. A wide rect has the flanks beside the trainer, a squarer one tucks them in
 *  behind its shoulders. */
function layout(cast: Body[], trainer: boolean, mirror: boolean, aspect: number) {
  const w = Math.min(1, Math.max(0, (aspect - 1.3) / 1.3));   // 0: 1.3:1 or squarer .. 1: 2.6:1 or wider
  const hw = aspect / 0.6 / 2;                                  // about the frame's half width (trainer heights), the trainer ~60% of its height
  const placed: Body[] = [];
  const put = (b: Body, x: number, z: number, px: number, pz: number, side: number) => {
    const long = LONG.has(b.mon?.sp.arch ?? '');
    b.yaw = BIAS - side * (long ? 0.5 : 0.22) + ((hash(b.key) % 7) - 3) * 0.025;
    b.pos.set(x, 0, z);
    const hit = () => placed.some((p) => clash(b, p));
    if (hit()) {
      // out along the push in coarse steps to the first clear spot, then back toward the last touching one by halves
      const l = Math.hypot(px, pz) || 1, ux = px / l, uz = pz / l, at = (t: number) => b.pos.set(x + ux * t, 0, z + uz * t);
      let tHit = 0, tFree = -1;
      for (let t = 0.16; t < 7; t += 0.16) { at(t); if (!hit()) { tFree = t; break; } tHit = t; }
      if (tFree > 0) { for (let i = 0; i < 5; i++) { const tm = (tHit + tFree) / 2; at(tm); if (hit()) tHit = tm; else tFree = tm; } at(tFree); }
    }
    placed.push(b);
  };
  let i0 = 0;
  if (trainer) {
    const t = cast[0];
    t.s = 1 / Math.max(0.2, t.box!.max.y); t.yaw = BIAS * 0.55; t.pos.set(0, 0, 0);
    placed.push(t); i0 = 1;
  }
  const mons = cast.slice(i0).map((b, i) => ({ b, i, D: teamShotHeight(b.mon?.height ?? b.h) }));
  mons.sort((a, b) => b.D - a.D || a.i - b.i);
  for (const m of mons) m.b.s = m.D / Math.max(0.05, m.b.h);
  const n = mons.length;
  const nBack = Math.min(mons.filter((m) => m.D >= BACK_MIN).length, n >= 5 ? 3 : n >= 3 ? 2 : 1);
  const back = mons.slice(0, nBack), rest = mons.slice(nBack);
  const feet = rest.filter((m) => m.D < FRONT_MAX).slice(-2), flank = rest.filter((m) => !feet.includes(m));
  // no trainer: the biggest of the rest takes the middle
  if (!trainer && flank.length) put(flank.shift()!.b, 0, 0, 0, -1, 0);
  // flanks: right, left, right, left (the side the group faces first), inner ring then outer; a bigger one starts further back
  const fz = -0.45 + 0.4 * w, fpx = 0.35 + 0.65 * w, fpz = -0.94 + 0.89 * w;
  flank.forEach((m, i) => { const side = i % 2 ? -1 : 1, ring = i >> 1; put(m.b, side * (0.3 + ring * 0.6), fz - ring * 0.1 - Math.max(0, m.D - 1) * 0.6, side * fpx, fpz, side); });
  // the back row: an odd one out in the middle, the others either side. Each tries a few spots across, slides straight
  // back from each until clear, and keeps the one where its head and shoulders show best over the rows in front (a spot
  // nearer the middle and less deep wins a tie)
  back.forEach((m, i) => {
    const k = back.length % 2 ? i : i + 1, side = k === 0 ? 0 : k % 2 ? 1 : -1, b = m.b;
    const xs = (side ? [0.45, 0.65, 0.85, 1.05, 1.3, 1.6, 1.9].filter((x, j) => j < 2 || x < hw).map((x) => x * side) : [0, 0.22, -0.22, 0.45, -0.45]);
    let best = -Infinity, bx = 0, bz = 0;
    for (const x of xs) {
      put(b, x, -0.45, 0, -1, side || (x > 0 ? 1 : x < 0 ? -1 : 0));
      placed.pop();
      const score = shows(b, placed, hw) - 0.22 * Math.abs(b.pos.x) - 0.06 * Math.max(0, -b.pos.z);
      if (score > best) { best = score; bx = b.pos.x; bz = b.pos.z; }
    }
    b.pos.set(bx, 0, bz); placed.push(b);
  });
  // the small ones at the trainer's feet, stepping forward if they meet anyone
  feet.forEach((m, i) => { const side = i % 2 ? -1 : 1; put(m.b, side * 0.34, 0.3, side * 0.3, 0.95, side); });
  if (mirror) for (const b of cast) { b.pos.x = -b.pos.x; b.yaw = -b.yaw; }
  for (const b of cast) { const r = b.root!; r.position.copy(b.pos); r.rotation.set(0, b.yaw, 0); r.scale.setScalar(b.s); r.updateMatrixWorld(true); }
}

/** the group's outline where it stands: each body's footprint at the bottom and top of each band it fills (much tighter
 *  than boxes round wings and tails), for the camera's fit */
function outline(b: Body, out: Vector3[]) {
  const sh = b.shape!, m = mid(b, _ma), c = Math.cos(b.yaw), n = Math.sin(b.yaw);
  for (let k = 0; k < NB; k++) {
    if (!sh.on[k]) continue;
    const y0 = b.pos.y + (sh.y0 + k * sh.bh) * b.s, y1 = y0 + sh.bh * b.s;
    for (let s = 0; s < NS; s++) {
      const r = sh.r[k * NS + s] * b.s;
      if (!r) continue;
      const th = ((s + 0.5) / NS) * TAU - Math.PI, lx = r * Math.cos(th), lz = r * Math.sin(th), x = m.x + lx * c + lz * n, z = m.z - lx * n + lz * c;
      out.push(new Vector3(x, y0, z), new Vector3(x, y1, z));
    }
  }
  return out;
}

const _X = new Vector3(1, 0, 0), _Y = new Vector3(0, Math.cos(PITCH), Math.sin(PITCH)), _Z = new Vector3(0, -Math.sin(PITCH), Math.cos(PITCH));
/** Frame the outline points on cam for aspect: the trainer (tTop / tBot, its crown and feet) TMIN-TMAX of the height; as
 *  big as the group fits inside that, centred across; feet on the bottom margin, or, when the group is taller than the
 *  frame, its top on the top margin and the feet cropped. A few passes of zoom-and-shift (the lens is narrow, it settles
 *  fast). */
function fit(cam: PerspectiveCamera, pts: Vector3[], t: { top: Vector3; bot: Vector3 } | null, aspect: number) {
  const ty = Math.tan((FOV * Math.PI) / 360), tx = ty * aspect;
  const u = new Box3().setFromPoints(pts);
  const T = u.getCenter(new Vector3()), sz = u.getSize(new Vector3());
  let d = Math.max(sz.y / (2 * ty), sz.x / (2 * tx)) * 1.1 + sz.z;
  const C = new Vector3(), v = new Vector3(), q = { x: 0, y: 0 };
  const ndc = (p: Vector3) => { v.copy(p).sub(C); const z = -v.dot(_Z); q.x = v.dot(_X) / (z * tx); q.y = v.dot(_Y) / (z * ty); return q; };
  const span = () => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of pts) { ndc(p); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return [x0, x1, y0, y1]; };
  for (let it = 0; it < 10; it++) {
    C.copy(T).addScaledVector(_Z, d);
    const [x0, x1, y0, y1] = span();
    let k = Math.max((x1 - x0) / (2 - 2 * MX), (y1 - y0) / (2 - MB - MT)), cx = (x0 + x1) / 2;
    if (t) {
      const ft = (ndc(t.top).y - ndc(t.bot).y) / 2, tc = q.x;
      k = Math.min(Math.max(k, ft / TMAX), ft / TMIN);
      cx = Math.min(Math.max(cx, tc - 0.15 * k), tc + 0.15 * k);   // the trainer stays in the middle of the frame
    }
    T.addScaledVector(_X, cx * d * tx);
    d *= k;
    C.copy(T).addScaledVector(_Z, d);
    const [, , lo, hi] = span();
    // feet on the bottom margin; a group taller than the frame has its top on the top margin and the feet cropped, but
    // never more than a fifth of the trainer (then the giants' tops go instead)
    let dy = hi - lo <= 2 - MB - MT ? lo - (-1 + MB) : hi - (1 - MT);
    if (t) { const tb = ndc(t.bot).y, th = ndc(t.top).y - tb, floor = -1 - 0.2 * th; if (tb - dy < floor) dy = tb - floor; }
    T.addScaledVector(_Y, dy * d * ty);
  }
  cam.fov = FOV; cam.aspect = aspect;
  cam.position.copy(T).addScaledVector(_Z, d);
  cam.up.copy(_Y);
  cam.lookAt(T);
  const r = sz.length();
  cam.near = Math.max(0.05, d - r * 2); cam.far = d + r * 2;
  cam.updateProjectionMatrix();
  return T;
}

/** renderer.ts's ink: each toon mesh again, back faces pushed out along the normal, `thick` clip units wide */
function outlineMat(thick: Slot['thick']) {
  const o = new NodeMaterial();
  o.side = BackSide; o.name = 'TeamShot_Outline';
  const mvp = cameraProjectionMatrix.mul(modelViewMatrix);
  const pos = mvp.mul(vec4(positionLocal, 1)), pos2 = mvp.mul(vec4(positionLocal.add(normalLocal.negate()), 1));
  o.vertexNode = pos.add(normalize(pos.sub(pos2)).mul(thick).mul(pos.w));
  o.colorNode = vec4(vec3(INK.r, INK.g, INK.b), 1);
  return o;
}

type R3 = Renderer['renderer'];
const PLACEHOLDER = new Texture(); // the composite's texture until the slot has a target

/** One rect's group: its bodies (in use or kept a while), its scene, camera, target and composite. */
class Slot {
  bank: Body[] = [];
  cast: Body[] = [];
  castKey = '';
  hasTrainer = false;
  mirror = false;
  scene = new Scene();
  cam = new PerspectiveCamera(FOV, 1, 0.05, 100);
  centre = new Vector3();
  pts: Vector3[] = [];
  tpts: { top: Vector3; bot: Vector3 } | null = null;
  fitKey = '';
  rt: RenderTarget | null = null;
  stale = true;
  shotAt = 0;
  used = 0;
  t = 0;
  lookAt = 0;
  lookK = '';
  thick = uniform(0.004);
  outline: NodeMaterial;
  quad: QuadMesh;
  shot = texture(PLACEHOLDER);
  u = { size: uniform(new Vector2(1, 1)), radius: uniform(0), top: uniform(new Color()), bottom: uniform(new Color()), bgA: uniform(0) };
  bgKey = '';
  draws = 0;
  renderObject: Parameters<R3['setRenderObjectFunction']>[0];
  R?: R3;

  constructor() {
    this.scene.name = 'teamshot';
    this.outline = outlineMat(this.thick);
    this.renderObject = (object, scene, camera, geometry, material, group, lightsNode, clipping) => {
      const r = this.R!, m = material as Material & { isMeshToonNodeMaterial?: boolean; wireframe?: boolean };
      if (m.isMeshToonNodeMaterial && !m.wireframe && !m.userData.baseTransparent) r.renderObject(object, scene, camera, geometry, this.outline, group, lightsNode, clipping);
      r.renderObject(object, scene, camera, geometry, material, group, lightsNode, clipping);
    };
    // the composite: un-premultiply, Neutral tone mapping and sRGB (the head-cams' finish), over the backdrop, rounded
    const U = this.u, st = uv(), s = this.shot.sample(st);
    const px = st.mul(U.size), half = U.size.mul(0.5);
    const q = abs(px.sub(half)).sub(half).add(U.radius);
    const dd = length(max(q, vec2(0, 0))).add(min(max(q.x, q.y), float(0))).sub(U.radius);
    const mask = float(1).sub(smoothstep(float(-0.8), float(0.8), dd));
    const a = s.a.clamp(0, 1);
    const fig = renderOutput(vec4(s.rgb.div(a.max(1e-4)), 1), NeutralToneMapping, SRGBColorSpace).rgb;
    const bg = renderOutput(vec4(mix(vec3(U.top as never), vec3(U.bottom as never), st.y), 1), NoToneMapping, SRGBColorSpace).rgb;
    const A = mix(U.bgA, float(1), a);
    const rgb = fig.mul(a).add(bg.mul(U.bgA).mul(float(1).sub(a))).div(A.max(1e-4));
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    mat.colorNode = vec4(rgb, A.mul(mask));
    mat.name = 'TeamShot_Composite';
    this.quad = new QuadMesh(mat);
  }

  /** a target the rect's size in canvas px, in steps (a new one when the size changes: three kept drawing into the old
   *  extent after a setSize, portrait.ts) */
  target(pw: number, ph: number) {
    let w = Math.ceil(pw / RT_STEP) * RT_STEP, h = Math.ceil(ph / RT_STEP) * RT_STEP;
    const k = Math.min(1, RT_MAX_W / w, RT_MAX_H / h); w = Math.max(RT_STEP, Math.round(w * k)); h = Math.max(RT_STEP, Math.round(h * k));
    if (this.rt && this.rt.width === w && this.rt.height === h) return false;
    this.rt?.dispose();
    this.rt = new RenderTarget(w, h, { type: HalfFloatType, samples: 4, depthBuffer: true });
    this.shot.value = this.rt.texture;
    return true;
  }

  backdrop(bg: TeamShotOpts['bg']) {
    const k = bg == null ? '' : Array.isArray(bg) ? bg.join('|') : bg;
    if (k === this.bgKey) return;
    this.bgKey = k;
    if (!k) { this.u.bgA.value = 0; return; }
    const [a, b] = Array.isArray(bg) ? bg : [bg as string, bg as string];
    this.u.top.value.set(a); this.u.bottom.value.set(b); this.u.bgA.value = 1;
  }

  /** undrawn a while (a fight): the target goes, the group stays warm */
  park() {
    if (!this.rt) return;
    this.rt.dispose(); this.rt = null;
    this.shot.value = PLACEHOLDER; this.stale = true;
  }

  dispose() {
    for (const b of this.bank) freeBody(b);
    this.bank.length = 0; this.cast.length = 0;
    this.rt?.dispose(); this.rt = null;
    this.outline.dispose(); (this.quad.material as Material).dispose();
  }
}

function freeBody(b: Body) {
  b.dead = true;
  if (b.mon) disposeModel(b.mon);
  b.tr?.dispose();
  b.root?.removeFromParent();
  b.mon = undefined; b.tr = undefined; b.root = undefined;
}

const warmScene = new Scene(), warmCam = new PerspectiveCamera(30, 1, 0.05, 100);

export class TeamShots {
  private slots = new Map<string, Slot>();
  private timer = 0;
  private vp = new Vector4(); private sc = new Vector4(); private sz = new Vector2(); private clear = new Color();
  /** last frame's numbers, for checks: draws per slot */
  stats: Record<string, { draws: number; bodies: number; shown: number }> = {};

  constructor(private Rn: Renderer) {}

  /** The trainer's body key: '' for none, 'T:<id>' for a Masters trainer or a Let's Go character ('T:lgpe:blue'),
   *  'T:custom:<look>' for the player's own. A name resolves as in the battle (trainerFor); the foe's shot keeps off the
   *  player's own pick, as the battle does (the player picks Red, Champion Red stands in as his Let's Go self). */
  private trainerKey(s: Slot, id: string | null | undefined, now: number, foe: boolean, look?: unknown) {
    if (!id) return '';
    if (id === CUSTOM && look !== undefined) return 'T:' + peerTrainer(CUSTOM, look);   // an online opponent's own look
    if (id === CUSTOM) {
      // the saved look, read twice a second (the creator can change it while a shot shows)
      if (now - s.lookAt > 500 || !s.lookK) { s.lookAt = now; const L = savedLook(); s.lookK = L ? lookKey(L) : 'default'; }
      return 'T:' + CUSTOM + ':' + s.lookK;
    }
    return 'T:' + trainerFor({ cpu: true, sprite: id, name: id }, foe ? ownTrainer() : '');
  }

  private spawn(s: Slot, k: string, now: number): Body {
    const b: Body = { key: k, h: 1, ready: false, warm: false, used: now, s: 1, yaw: 0, pos: new Vector3() };
    s.bank.push(b);
    const fail = (e: unknown) => { if (b.failed === undefined) console.warn('[teamshot]', k, e); b.failed = performance.now(); };
    if (k.startsWith('T:')) {
      const tid = k.slice(2);
      spawnTrainer(tid.startsWith(CUSTOM + ':') ? CUSTOM : tid).then((t) => {
        if (b.dead) { t.dispose(); return; }
        b.tr = t; b.root = t.root; b.h = t.height; b.ready = true;
      }, fail);
    } else {
      spawnModel(k).then((m) => {
        if (b.dead) { disposeModel(m); return; }
        m.anim.update(((hash(k) % 97) / 97) * 1.7); // side by side, they don't breathe in step
        b.mon = m; b.root = m.root; b.h = m.height; b.ready = true;
      }, fail);
    }
    return b;
  }

  /** Draw one new body alone into the slot's target: its shaders (and its ink's) build now, a body a frame, and its box is
   *  measured in its idle pose. It counts as warm once the pipelines that draw asked for have compiled. */
  private warm(R: R3, s: Slot, b: Body) {
    const root = b.root!;
    const me = measure(root); b.box = me.box; b.shape = me.shape;
    if (b.tr) b.h = Math.max(0.3, b.box.max.y);
    const h = b.box.max.y - b.box.min.y;
    warmCam.position.set(0, b.box.min.y + h * 0.5, h * 2.6 + b.box.max.z); warmCam.lookAt(0, b.box.min.y + h * 0.5, 0); warmCam.updateProjectionMatrix();
    warmScene.add(root, rig);
    aimLights(false, new Vector3(0, h * 0.5, 0));
    const culled: Object3D[] = [];
    root.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    let p: Promise<void> = Promise.resolve();
    try { p = warmPipelines(R, () => this.shoot(R, s, warmScene, warmCam)); } catch (e) { console.warn('[teamshot] warm', b.key, e); }
    finally { for (const o of culled) o.frustumCulled = true; root.removeFromParent(); }
    b.warming = true;
    const done = () => { b.warming = false; b.warm = true; s.stale = true; };
    Promise.race([p, new Promise((r) => setTimeout(r, 10000))]).then(done, done);   // (a lost device never answers)
  }

  /** The group in rect this frame. False while its first team is still loading (show the 2D art instead). Call with null
   *  to free the slot at once. */
  draw(id: string, o: TeamShotOpts | null | undefined): boolean {
    if (!o) { this.drop(id); return false; }
    const rect = o.rect, Rn = this.Rn, R = Rn.renderer;
    if (o.visible === false || !rect || !(rect.w >= 8) || !(rect.h >= 8)) return false;
    const sz = R.getSize(this.sz);
    if (rect.x >= sz.x || rect.y >= sz.y || rect.x + rect.w <= 0 || rect.y + rect.h <= 0) return false;
    const now = performance.now();
    let s = this.slots.get(id);
    if (!s) {
      if (this.slots.size >= MAX_SLOTS) { let lru = '', t = Infinity; for (const [k, v] of this.slots) if (v.used < t) { t = v.used; lru = k; } if (now - t > 1000) this.drop(lru); }
      s = new Slot(); s.t = now; this.slots.set(id, s); this.janitor();
    }
    s.used = now; s.R = R;
    // the target first: everything below draws into it (never into the canvas)
    const pr = R.getPixelRatio(), pw = Math.round(rect.w * pr), ph = Math.round(rect.h * pr);
    if (s.target(pw, ph)) s.stale = true;

    // ---- the bodies this frame wants: the trainer, then the team; loads for the missing, retries for the failed
    const tk = this.trainerKey(s, o.trainer, now, !!o.mirror, o.look);
    const want = [...(tk ? [tk] : []), ...(o.team ?? []).slice(0, 6).map(toId).filter(Boolean)];
    const free = new Set(s.bank), picked: Body[] = [];
    let missing = 0;
    for (const k of want) {
      let b: Body | undefined;
      for (const x of free) if (x.key === k && (!b || (x.ready && !b.ready))) b = x;
      if (b && b.failed !== undefined && now - b.failed > RETRY_MS) { s.bank.splice(s.bank.indexOf(b), 1); free.delete(b); b = undefined; }
      if (!b) b = this.spawn(s, k, now);
      free.delete(b); b.used = now;
      if (b.failed !== undefined) continue;   // left out of the picture
      picked.push(b);
      if (!b.ready || !b.warm) missing++;
    }
    // one new body a frame drawn alone first (shader builds spread over frames, nothing half-built on screen)
    const cold = picked.find((b) => b.ready && !b.warm && !b.warming && b.root);
    if (cold) this.warm(R, s, cold);

    // ---- a whole new group: pose it, frame it
    const mirror = !!o.mirror, ck = picked.map((b) => b.key).join(',') + (mirror ? '|m' : '');
    if (missing <= 0 && ck !== s.castKey && picked.length) {
      for (const b of s.cast) b.root?.removeFromParent();
      s.cast = picked; s.castKey = ck; s.mirror = mirror; s.hasTrainer = !!tk && picked[0]?.key === tk;
      for (const b of s.cast) s.scene.add(b.root!);
      s.fitKey = ''; s.stale = true;
    }
    this.stats[id] = { draws: s.draws, bodies: s.bank.length, shown: s.cast.length };
    if (!s.cast.length) return false;

    // ---- idle: one step a frame for what's on show
    const dt = Math.min(0.1, Math.max(0, (now - s.t) / 1000)); s.t = now;
    const live = o.live !== false;
    if (live && dt > 0) for (const b of s.cast) { if (b.mon) { b.mon.anim.update(dt); b.mon.eyes.update(dt); } else b.tr?.update(dt); }

    // ---- the picture: the group into the target, then onto the canvas in rect
    const aspect = rect.w / rect.h, fk = s.castKey + '@' + aspect.toFixed(3);
    if (fk !== s.fitKey) {
      // pose for this shape of rect, then frame the group's outline
      s.fitKey = fk;
      layout(s.cast, s.hasTrainer, s.mirror, aspect);
      s.pts = []; for (const b of s.cast) outline(b, s.pts);
      if (s.hasTrainer) { const t = s.cast[0], m = mid(t, { x: 0, z: 0 }); s.tpts = { top: new Vector3(m.x, t.box!.max.y * t.s, m.z), bot: new Vector3(m.x, t.box!.min.y * t.s, m.z) }; } else s.tpts = null;
      s.centre.copy(fit(s.cam, s.pts, s.tpts, aspect)); s.stale = true;
    }
    // the group re-drawn at most ~40 times a second (every other frame at 60 Hz: the idles are slow, and the draw is the
    // shot's whole cost); the composite shows the last picture in between
    if (s.stale || (live && now - s.shotAt > 24)) {
      s.shotAt = now;
      this.thickFor(s, rect.h);
      s.scene.add(rig); aimLights(s.mirror, s.centre);
      this.shoot(R, s, s.scene, s.cam);
      s.stale = false;
    }
    s.backdrop(o.bg);
    this.composite(R, s, rect, (o.radius ?? 0) * pr, pw, ph);
    return true;
  }

  /** ~1.3 CSS px of ink at any rect size (the main view's is ~1.5 at 864 px) */
  private thickFor(s: Slot, h: number) { s.thick.value = Math.min(0.03, Math.max(0.0015, 2.6 / h)); }

  private shoot(R: R3, s: Slot, scene: Scene, cam: PerspectiveCamera) {
    if (!s.rt) return;
    const prevTarget = R.getRenderTarget(), prevObj = R.getRenderObjectFunction(), autoClear = R.autoClear;
    R.getClearColor(this.clear); const clearA = R.getClearAlpha();
    try {
      R.setRenderTarget(s.rt);
      R.setClearColor(0x000000, 0); R.autoClear = true;
      R.setRenderObjectFunction(s.renderObject);
      const calls = R.info.render.drawCalls;
      R.render(scene, cam);
      s.draws = R.info.render.drawCalls - calls;
    } finally {
      R.setRenderObjectFunction(prevObj);
      R.setClearColor(this.clear, clearA); R.autoClear = autoClear;
      R.setRenderTarget(prevTarget === s.rt ? null : prevTarget);
      rig.removeFromParent();
    }
  }

  /** onto the canvas inside rect only; the scissor kept inside the canvas as it is now (WebGPU rejects one outside it) */
  private composite(R: R3, s: Slot, rect: Rect, radius: number, pw: number, ph: number) {
    const sz = R.getSize(this.sz), sx = Math.max(0, rect.x), sy = Math.max(0, rect.y);
    const sw = Math.min(rect.x + rect.w, sz.x) - sx, sh = Math.min(rect.y + rect.h, sz.y) - sy;
    if (sw < 1 || sh < 1) return;
    s.u.size.value.set(pw, ph); s.u.radius.value = radius;
    R.getViewport(this.vp); R.getScissor(this.sc);
    const scTest = R.getScissorTest(), autoClear = R.autoClear, tm = R.toneMapping, cs = R.outputColorSpace;
    R.autoClear = false; R.toneMapping = NoToneMapping; R.outputColorSpace = ColorManagement.workingColorSpace;
    try {
      R.setViewport(rect.x, rect.y, rect.w, rect.h); R.setScissor(sx, sy, sw, sh); R.setScissorTest(true);
      s.quad.render(R);
    } finally {
      R.setViewport(this.vp.x, this.vp.y, this.vp.z, this.vp.w); R.setScissor(this.sc.x, this.sc.y, this.sc.z, this.sc.w); R.setScissorTest(scTest);
      R.autoClear = autoClear; R.toneMapping = tm; R.outputColorSpace = cs;
    }
  }

  /** free a slot now (its bodies, target and materials) */
  drop(id: string) {
    const s = this.slots.get(id);
    if (!s) return;
    s.dispose(); this.slots.delete(id); delete this.stats[id];
  }

  /** once a second while any slot lives: slots nobody drew for KEEP_MS let their target go (PARK_MS: they go), and bodies a
   *  slot hasn't used for KEEP_MS go */
  private janitor() {
    if (this.timer) return;
    this.timer = window.setInterval(() => {
      const now = performance.now();
      for (const [id, s] of this.slots) {
        if (now - s.used > PARK_MS) { this.drop(id); continue; }
        if (now - s.used > KEEP_MS) s.park();
        for (let i = s.bank.length - 1; i >= 0; i--) {
          const b = s.bank[i];
          if (!s.cast.includes(b) && now - b.used > KEEP_MS && (b.ready || b.failed !== undefined)) { freeBody(b); s.bank.splice(i, 1); }
        }
      }
      if (!this.slots.size) { clearInterval(this.timer); this.timer = 0; }
    }, 1000);
  }

  // ---- test hook: R3D.teamShotDemo([{ slot, opts }]) draws these shots after whatever scene shows, its 2D canvas cleared
  // under them; R3D.teamShotDemo(null) stops and frees them
  private undo?: () => void;
  private demoSlots: string[] = [];
  demo(list: { slot: string; opts: TeamShotOpts }[] | null) {
    this.undo?.(); this.undo = undefined;
    for (const id of this.demoSlots) this.drop(id);
    this.demoSlots = [];
    if (!list?.length) return;
    this.demoSlots = list.map((e) => e.slot);
    const sc = SCENE as { draw?: (...a: unknown[]) => unknown }, d0 = sc.draw, self = this;
    sc.draw = function (this: unknown, ...a: unknown[]) {
      const r = d0?.apply(this, a);
      for (const e of list) { const R = e.opts.rect; if (self.draw(e.slot, e.opts) && R) ctx.clearRect(R.x, R.y, R.w, R.h); }
      return r;
    };
    this.undo = () => { sc.draw = d0; };
  }
}
