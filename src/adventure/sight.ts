import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, type Object3D } from 'three/webgpu';
import { attribute, float, max, mix, sin, smoothstep, time, uniform, uv } from 'three/tsl';
import { hex } from '../battle/arenas/kit';
import * as M from './map';

/* 12 §2.1's sight decal: an armed trainer within 30 m draws its 14 m, +-18 deg cone on the ground. A 12 x 7 fan draped on the
   ground's heights every frame (it turns as a scanner turns), foe #dc5f6f at 14 % falling to 0 at 14 m, a 0.25 m rim at 28 %,
   depthWrite off (both lifted for the bright meadows, below); a 1.6 s breathing pulse (still under reduced motion, ZA.calm); a 0.3 s fade once the trainer is beaten. At most
   six at once, one draw each (12 §5.5's budget). 12 Q2 (a decal, or only a head turn) is open: the decal is the spec's default. */

const SA = 12, SR = 7, NEAR = 0.5;
interface Cone { mesh: Mesh; geo: BufferGeometry; k: { value: number }; id: string; want: number }

export class SightCones {
  private cones: Cone[] = [];
  private calm = uniform(0);
  /** 1 on the meadows; lower in the dark of the cave, where an unlit red would glare */
  private dim = uniform(1);
  constructor(parent: Object3D, private R = 14, private half = (18 * Math.PI) / 180) {
    for (let i = 0; i < 6; i++) {
      const geo = new BufferGeometry(), n = (SA + 1) * (SR + 1), uvs = new Float32Array(n * 2), idx: number[] = [];
      for (let j = 0; j <= SR; j++) for (let a = 0; a <= SA; a++) { const v = j * (SA + 1) + a; uvs[v * 2] = a / SA; uvs[v * 2 + 1] = j / SR; }
      for (let j = 0; j < SR; j++) for (let a = 0; a < SA; a++) { const v = j * (SA + 1) + a; idx.push(v, v + SA + 1, v + 1, v + 1, v + SA + 1, v + SA + 2); }
      geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('uv', new BufferAttribute(uvs, 2)); geo.setIndex(idx);
      // on the walk (1) or up a wall or bank (0): the cone lies on the ground people stand on, never up the rock
      geo.setAttribute('onw', new BufferAttribute(new Float32Array(n).fill(1), 1));
      const k = uniform(0);
      const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
      const u = uv(), r = u.y, rr = r.mul(this.R - NEAR).add(NEAR);
      // metres in from the nearer side edge (the fan's half width at this radius is rr * tan(half))
      const side = u.x.sub(0.5).abs().mul(2).oneMinus().mul(rr.mul(Math.tan(this.half)));
      // 12 §2.1's 14 % fill and 28 % rim read as nothing on the meadows' bright grass at 1080p: both are lifted (22 %, 40 %), the fill
      // still falling to 0 at 14 m
      const fill = float(0.22).mul(r.oneMinus().pow(0.8));
      const rim = float(0.4).mul(smoothstep(0.3, 0.14, side)).mul(smoothstep(1.0, 0.72, r)).mul(smoothstep(0.0, 0.1, r));
      const pulse = sin(time.mul((Math.PI * 2) / 1.6)).mul(0.14).add(0.86);
      m.colorNode = hex('#dc5f6f');
      m.opacityNode = max(fill, rim).mul(mix(pulse, float(1), this.calm)).mul(k).mul(this.dim).mul(smoothstep(0.2, 0.9, attribute<'float'>('onw', 'float')));
      const mesh = new Mesh(geo, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2; mesh.name = 'sight-cone';
      parent.add(mesh);
      this.cones.push({ mesh, geo, k, id: '', want: 0 });
    }
  }
  /** this frame's trainers in reach: each one's id, feet, facing, and whether it is armed (a beaten one fades its cone out) */
  update(dt: number, list: { id: string; x: number; z: number; yaw: number; armed: boolean }[], calm: boolean, dim = 1) {
    this.calm.value = calm ? 1 : 0; this.dim.value = dim;
    // keep each trainer on the cone it had, hand free cones to new ones
    for (const c of this.cones) c.want = 0;
    for (const t of list) {
      let c = this.cones.find((x) => x.id === t.id) ?? this.cones.find((x) => !x.id || (x.k.value <= 0.001 && !list.some((l) => l.id === x.id)));
      if (!c) continue;
      if (c.id !== t.id) { c.id = t.id; c.k.value = 0; }
      c.want = t.armed ? 1 : 0;
      this.drape(c, t.x, t.z, t.yaw);
    }
    for (const c of this.cones) {
      // in 0.3 s, out 0.3 s (12 §2.1: the fade once beaten)
      c.k.value = c.want > c.k.value ? Math.min(c.want, c.k.value + dt / 0.3) : Math.max(c.want, c.k.value - dt / 0.3);
      if (c.k.value <= 0.001 && !list.some((l) => l.id === c.id)) c.id = '';
      c.mesh.visible = c.k.value > 0.001;
    }
  }
  /** a cone is on the ground for this trainer now (fading in or out) */
  showing(id: string) { return this.cones.some((c) => c.id === id && c.k.value > 0.001); }
  hideAll() { for (const c of this.cones) { c.mesh.visible = false; c.k.value = 0; c.id = ''; } }
  /** the fan's vertices on the ground in front of (x, z), turned to yaw */
  private drape(c: Cone, x: number, z: number, yaw: number) {
    const p = c.geo.attributes.position as BufferAttribute, a = p.array as Float32Array, ow = c.geo.attributes.onw as BufferAttribute, o = ow.array as Float32Array;
    for (let j = 0; j <= SR; j++) {
      const r = NEAR + (j / SR) * (this.R - NEAR);
      for (let i = 0; i <= SA; i++) {
        const ang = yaw - this.half + (i / SA) * this.half * 2, vx = x + Math.sin(ang) * r, vz = z + Math.cos(ang) * r, v = (j * (SA + 1) + i) * 3;
        a[v] = vx; a[v + 1] = M.heightAt(vx, vz) + 0.05; a[v + 2] = vz;
        o[v / 3] = M.sdWalk(vx, vz) < 0.1 ? 1 : 0;
      }
    }
    p.needsUpdate = true; ow.needsUpdate = true;
  }
}
