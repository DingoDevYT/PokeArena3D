import type { Texture } from 'three/webgpu';

/* Blinks for an avatar's face. Every Let's Go eye sheet (player and NPC) is cropped by the builder to the same three
   rows - open, half, closed - and the eye UVs cover row 0, so a blink steps the sheet's V offset by a row: open, half,
   closed, half, open over ~0.16 s, every 2.6-5.6 s (EyeController's timing). The iris layer is sampled from the raw UV,
   so it stays put while the sheet moves and only shows through the sclera holes of the open and half rows. */
export class AvatarFace {
  private maps: { t: Texture; rows: number }[] = [];
  private wait = 1.2 + Math.random() * 2;
  private p = -1;      // 0..1 through a blink, -1 between
  /** -1: blink on its own; 0, 1, 2: hold open, half or closed (QA captures) */
  hold = -1;

  set(maps: { t: Texture; rows: number }[]) { this.maps = maps; this.show(Math.max(0, this.hold)); }

  private show(row: number) { for (const m of this.maps) { m.t.offset.set(0, Math.min(row, m.rows - 1) / m.rows); m.t.updateMatrix(); } }

  update(dt: number) {
    if (this.hold >= 0) { this.show(this.hold); return; }
    if (this.p < 0) { this.wait -= dt; if (this.wait <= 0) this.p = 0; }
    if (this.p < 0) return;
    this.p += dt / 0.16;
    if (this.p >= 1) { this.p = -1; this.wait = Math.random() < 0.15 ? 0.14 : 2.6 + Math.random() * 3; this.show(0); return; }
    const k = Math.sin(this.p * Math.PI);
    this.show(k > 0.75 ? 2 : k > 0.25 ? 1 : 0);
  }
}
