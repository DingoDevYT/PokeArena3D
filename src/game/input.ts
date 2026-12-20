/* Camera look + lock-on for the 3D battle. Everything else (moves, dodge, swap, menus) is PokeArena's own INPUT
   (public/ui/core.js), read unchanged. PC: the mouse looks while the cursor is captured (click the fight to capture it;
   Esc frees it, which pauses), wheel zooms, Tab or middle mouse = lock-on. Pad: right stick looks, R3 = lock-on. */

const mouse = { dx: 0, dy: 0, lockHit: false };
let canvas: HTMLCanvasElement | null = null;
let lostLock = false, prevR3 = false;

export const Input = {
  /** camera look this frame: radians to add (mouse) and a rate (stick, rad/s) */
  look: { dx: 0, dy: 0, sx: 0, sy: 0 },
  wheel: 0,
  /** lock-on pressed this frame */
  lock: false,
  sensitivity: STORE.get('sens', 1) as number,
  invertY: STORE.get('invertY', false) as boolean,
  get usingPad() { return INPUT.usingPad; },
  /** the fight wants the cursor captured for mouse-look */
  wantPointerLock: false,
  get pointerLocked() { return !!canvas && document.pointerLockElement === canvas; },
  requestLock() {
    if (!canvas || this.pointerLocked || INPUT.usingPad) return;
    try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* needs a click first */ }
  },
  releaseLock() { if (this.pointerLocked) document.exitPointerLock(); },
  /** the browser freed the cursor mid-fight (Esc): the battle pauses */
  takeLostLock() { const v = lostLock; lostLock = false; return v; },
};

/** Settings rows in the original menus (ui.js) read this. */
const LOOK = {
  get sens() { return Input.sensitivity; },
  setSens(d: number) { Input.sensitivity = Math.round(Math.min(3, Math.max(0.2, Input.sensitivity + d * 0.1)) * 10) / 10; STORE.set('sens', Input.sensitivity); },
  get invertY() { return Input.invertY; },
  toggleInvert() { Input.invertY = !Input.invertY; STORE.set('invertY', Input.invertY); },
};
(window as unknown as { LOOK: typeof LOOK }).LOOK = LOOK;

export function initInput(c: HTMLCanvasElement) {
  canvas = c;
  // capture phase on window: the click that captures the cursor never reaches core.js as a move-1 press
  addEventListener('mousedown', (e) => {
    if (e.target !== canvas) return;
    if (Input.wantPointerLock && !Input.pointerLocked && !INPUT.usingPad) { Input.requestLock(); e.stopPropagation(); return; }
    if (e.button === 1) { mouse.lockHit = true; e.preventDefault(); }
  }, true);
  addEventListener('mousemove', (e) => { if (Input.pointerLocked) { mouse.dx += e.movementX; mouse.dy += e.movementY; } });
  addEventListener('keydown', (e) => { if (e.code === 'Tab' && !e.repeat) mouse.lockHit = true; });
  document.addEventListener('pointerlockchange', () => { if (!Input.pointerLocked && Input.wantPointerLock) lostLock = true; });
}

const pad = () => {
  const all = [...(navigator.getGamepads?.() ?? [])].filter(Boolean) as Gamepad[];
  return all.find((g) => g.mapping === 'standard') ?? all[0];
};

/** Once a frame, before the sim. */
export function pollLook() {
  const s = Input.sensitivity, inv = Input.invertY ? -1 : 1;
  Input.look.dx = mouse.dx * 0.0022 * s; Input.look.dy = mouse.dy * 0.0022 * s * inv; mouse.dx = mouse.dy = 0;
  const p = pad(), dz = (v: number, d = 0.15) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
  const rx = dz(p?.axes[2] || 0), ry = dz(p?.axes[3] || 0);
  Input.look.sx = Math.sign(rx) * rx * rx * 3.4 * s; Input.look.sy = Math.sign(ry) * ry * ry * 2.2 * s * inv;
  const r3 = !!p?.buttons[11]?.pressed;
  Input.lock = mouse.lockHit || (r3 && !prevR3); prevR3 = r3; mouse.lockHit = false;
  Input.wheel = MOUSE.wheel;
}

/** Raw stick (screen space) for the pad swap wheel. */
export function rawSticks() {
  const p = pad();
  return p ? { lx: p.axes[0] || 0, ly: p.axes[1] || 0, rx: p.axes[2] || 0, ry: p.axes[3] || 0 } : { lx: 0, ly: 0, rx: 0, ry: 0 };
}
