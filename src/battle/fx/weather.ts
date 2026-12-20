import { Color, CustomBlending, DoubleSide, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Vector3, type Object3D } from 'three/webgpu';
import { Fn, If, abs, distance, float, fract, instanceIndex, length, mod, positionLocal, positionWorld, sin, smoothstep, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

/* Weather as one procedural instanced draw: every drop / flake / grain is placed by the vertex shader from its
   instance index and the time, wrapped in a box that follows the camera. Nothing is simulated on the CPU. */

const N = 2400;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h1 = (x: any) => fract(sin(x.mul(12.9898)).mul(43758.5453));

export const WMODE: Record<string, number> = { rain: 0, snow: 1, hail: 1, sand: 2, sun: 3 };

export class WeatherField {
  readonly mesh: Mesh;
  private u = {
    mode: uniform(0), amt: uniform(0), cam: uniform(new Vector3()), right: uniform(new Vector3(1, 0, 0)), axis: uniform(new Vector3(0, 1, 0)),
    vel: uniform(new Vector3(0, -20, 0)), size: uniform(new Vector3(0.02, 0.4, 0)), col: uniform(new Color(1, 1, 1)), clock: uniform(0),
  };
  private amt = 0;
  private kind = '';
  constructor(parent: Object3D) {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
    m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
    const u = this.u, BOX = 30, H = 12;
    const id = float(instanceIndex);
    const on = smoothstep(id.sub(1), id, u.amt.mul(N));
    const hp = vec3(h1(id.mul(1.13).add(0.1)), h1(id.mul(2.31).add(0.5)), h1(id.mul(3.77).add(0.2)));
    const sway = vec3(sin(u.clock.mul(1.3).add(id)).mul(0.6), 0, sin(u.clock.mul(1.1).add(id.mul(1.7))).mul(0.6)).mul(u.mode.equal(1).select(float(1), float(0)));
    const p0 = hp.mul(vec3(BOX, H, BOX)).add(vec3(u.vel as never).mul(u.clock.mul(h1(id.mul(5.1)).mul(0.35).add(0.8)))).add(sway);
    const base = vec3(u.cam as never).sub(vec3(BOX / 2, 0, BOX / 2)).mul(vec3(1, 0, 1));
    const rel = mod(p0.sub(base), vec3(BOX, H, BOX));
    const centre = base.add(rel).add(vec3(0, -0.5, 0));
    const sz = vec3(u.size as never).mul(h1(id.mul(7.3)).mul(0.6).add(0.7)).mul(on);
    m.positionNode = centre.add(vec3(u.right as never).mul(positionLocal.x.mul(sz.x))).add(vec3(u.axis as never).mul(positionLocal.y.mul(sz.y)));
    m.colorNode = Fn(() => {
      const p = uv().mul(2).sub(1), r = length(p);
      const near = smoothstep(3.5, 8.0, distance(positionWorld, vec3(u.cam as never)));
      const c = vec3(u.col as never);
      const rgb = vec3(0, 0, 0).toVar(), a = float(0).toVar();
      If(u.mode.lessThan(0.5), () => { // rain streak
        const k = smoothstep(1, 0.2, abs(p.x)).mul(smoothstep(1, 0.3, abs(p.y))).mul(0.42);
        a.assign(k); rgb.assign(c.mul(k));
      }).ElseIf(u.mode.lessThan(1.5), () => { // snow / hail flake
        const k = smoothstep(1, 0.55, r).mul(0.95);
        a.assign(k); rgb.assign(c.mul(k));
      }).ElseIf(u.mode.lessThan(2.5), () => { // sand grain streak
        const k = smoothstep(1, 0.1, length(vec2(p.x, p.y.mul(1.0)))).mul(0.3);
        a.assign(k); rgb.assign(c.mul(k));
      }).Else(() => { // sun motes: additive sparkle
        const k = smoothstep(1, 0.0, r).pow(2).mul(sin(u.clock.mul(3).add(positionWorld.x.mul(3.1)).add(positionWorld.z.mul(1.7))).mul(0.5).add(0.5));
        rgb.assign(c.mul(k).mul(2));
      });
      return vec4(rgb.mul(near), a.mul(near));
    })();
    void abs; void time;
    this.mesh = new Mesh(new PlaneGeometry(2, 2), m);
    (this.mesh as Mesh & { count: number }).count = N;
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; this.mesh.visible = false;
    parent.add(this.mesh);
  }

  private tv = new Vector3();
  update(dt: number, kind: string, camPos: Vector3, camR: Vector3, camU: Vector3) {
    if (kind && kind !== this.kind && WMODE[kind] !== undefined) this.kind = kind;
    const want = kind && WMODE[kind] !== undefined ? 1 : 0;
    this.amt += (want - this.amt) * Math.min(1, dt * 1.5);
    const u = this.u;
    this.mesh.visible = this.amt > 0.01 && !!this.kind;
    if (!this.mesh.visible) return;
    u.clock.value += dt;
    const k = this.kind, mode = WMODE[k];
    u.mode.value = mode; u.cam.value.copy(camPos); u.right.value.copy(camR);
    if (k === 'rain') { u.vel.value.set(2.5, -24, 1); u.size.value.set(0.01, 0.3, 0); u.col.value.setRGB(0.72, 0.82, 1); u.amt.value = this.amt * 0.9; }
    else if (k === 'snow') { u.vel.value.set(0.6, -1.5, 0.3); u.size.value.set(0.07, 0.07, 0); u.col.value.setRGB(1, 1, 1); u.amt.value = this.amt * 0.55; }
    else if (k === 'hail') { u.vel.value.set(1.5, -12, 0.5); u.size.value.set(0.06, 0.09, 0); u.col.value.setRGB(0.85, 0.95, 1); u.amt.value = this.amt * 0.45; }
    else if (k === 'sand') { u.vel.value.set(11, -0.4, 2.5); u.size.value.set(0.4, 0.06, 0); u.col.value.setRGB(0.85, 0.66, 0.38); u.amt.value = this.amt * 0.75; }
    else { u.vel.value.set(0.2, 0.25, 0.1); u.size.value.set(0.05, 0.05, 0); u.col.value.setRGB(1.0, 0.85, 0.5); u.amt.value = this.amt * 0.12; }
    // rain streaks lie along their fall; flakes and motes face the camera; sand streaks along the wind
    if (k === 'rain' || k === 'hail') u.axis.value.copy(u.vel.value).normalize();
    else if (k === 'sand') { u.right.value.copy(this.tv.copy(u.vel.value).normalize()); u.axis.value.copy(camU); }
    else u.axis.value.copy(camU);
  }
}
