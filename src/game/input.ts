/* Camera look + lock-on for the 3D battle. Everything else (moves, dodge, swap, menus) is PokeArena's own INPUT
   (public/ui/core.js), read unchanged. PC: the mouse looks while the cursor is captured (click the fight to capture it;
   Esc frees it, which pauses), wheel zooms, Tab or middle mouse = lock-on. Pad: right stick looks, R3 = lock-on, D-pad
   up / down zooms. */

type Opts = NonNullable<Window['OPTS']>;
let optsFallback: Opts | null = null;
/** The player's options: window.OPTS (za-theme.js K2 builds it from STORE 'opts'; docs/improve/PLAN.md §1.4), or until that
 *  lands the saved STORE 'opts' itself, read once. Readers take every key with its own default (globals.d.ts lists them). */
export function opts(): Opts {
  if (window.OPTS) return window.OPTS;
  if (!optsFallback) { const o = STORE.get<unknown>('opts', {}); optsFallback = o && typeof o === 'object' ? (o as Opts) : {}; }
  return optsFallback;
}
/** Write one option: through K2's zaSetOpt when it exists (it validates and saves), else into the object opts() returns and
 *  STORE 'opts', which K2 reads at boot. */
export function setOpt<K extends keyof Opts>(k: K, v: Opts[K]) {
  if (window.zaSetOpt) { window.zaSetOpt(k, v); return; }
  const o = opts(); o[k] = v;
  if (!window.OPTS) { const saved = STORE.get<unknown>('opts', {}); STORE.set('opts', { ...(saved && typeof saved === 'object' ? saved : {}), [k]: v }); }
}
/** a number option, finite and clamped, else its default (a hand-edited or old save can hold anything: bug-audit B09) */
export function optNum(k: keyof Opts, def: number, lo: number, hi: number) {
  const v = Number(opts()[k] ?? def);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
}
/** reduced motion: the theme's ZA.calm (prefers-reduced-motion), or the media query itself before the theme is up */
const rm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const calm = () => window.ZA?.calm ?? !!rm?.matches;

const mouse = { dx: 0, dy: 0, lockHit: false, mid: false };
let canvas: HTMLCanvasElement | null = null;
let lostLock = false, prevR3 = false;
/** saved mouse sensitivity, finite and within the Settings row's 0.2-3 (null, a string or NaN killed mouse look: B09) */
const sens0 = () => { const v = Number(STORE.get<unknown>('sens', 1)) || 1; return Math.round(Math.min(3, Math.max(0.2, v)) * 10) / 10; };

export const Input = {
  /** camera look this frame: radians to add (mouse) and a rate (stick, rad/s) */
  look: { dx: 0, dy: 0, sx: 0, sy: 0 },
  wheel: 0,
  /** lock-on pressed this frame */
  lock: false,
  /** lock-on held (Tab, middle mouse, R3): OPTS.lockMode 'hold' locks on only while it is */
  lockHeld: false,
  /** pad D-pad zoom held: -1 up (in), +1 down (out), 0 */
  padZoom: 0,
  sensitivity: sens0(),
  invertY: !!STORE.get('invertY', false),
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
  // capture phase on window: the click that captures the cursor never reaches core.js as a move-1 press. The middle button
  // is lock-on only: core.js counts every button but the right one as the left (move 1), so it never sees it, down or up
  // (a held middle button fired move 1, and its release let go of a held left button)
  addEventListener('mousedown', (e) => {
    if (e.target !== canvas) return;
    if (e.button === 1) { mouse.lockHit = mouse.mid = true; e.preventDefault(); e.stopPropagation(); return; }
    if (Input.wantPointerLock && !Input.pointerLocked && !INPUT.usingPad) { Input.requestLock(); e.stopPropagation(); }
  }, true);
  addEventListener('mouseup', (e) => { if (e.button === 1) { mouse.mid = false; e.stopPropagation(); } }, true);
  addEventListener('blur', () => { mouse.mid = false; });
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
  // the right stick has its own sensitivity (OPTS.stickSens, 0.2-3); until it is set (Settings has no row for it yet), the
  // saved look sensitivity, the one Settings row a pad player can change
  const p = pad(), dz = (v: number, d = 0.15) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d)), ss = optNum('stickSens', s, 0.2, 3);
  const rx = dz(p?.axes[2] || 0), ry = dz(p?.axes[3] || 0);
  Input.look.sx = Math.sign(rx) * rx * rx * 3.4 * ss; Input.look.sy = Math.sign(ry) * ry * ry * 2.2 * ss * inv;
  const r3 = !!p?.buttons[11]?.pressed;
  // the player's bindings (za-theme's Controls screen): while any differs from the defaults in a fight, lock-on and the pad zoom
  // come from them (window.ZA_BIND), so Tab, the middle button, R3 and the D-pad act only as bound; otherwise null
  const zb = (window as { ZA_BIND?: () => { lock: boolean; lockHit: boolean; zoom: number } | null }).ZA_BIND?.();
  if (zb) { Input.lock = zb.lockHit; Input.lockHeld = zb.lock; prevR3 = r3; mouse.lockHit = false; Input.padZoom = INPUT.usingPad ? zb.zoom : 0; }
  else {
    Input.lock = mouse.lockHit || (r3 && !prevR3); prevR3 = r3; mouse.lockHit = false;
    Input.lockHeld = !!KEYS.Tab || mouse.mid || r3;
    Input.padZoom = INPUT.usingPad && p ? (p.buttons[13]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed ? 1 : 0) : 0;
  }
  Input.wheel = MOUSE.wheel;
}

/** Raw stick (screen space) for the pad swap wheel. */
export function rawSticks() {
  const p = pad();
  return p ? { lx: p.axes[0] || 0, ly: p.axes[1] || 0, rx: p.axes[2] || 0, ry: p.axes[3] || 0 } : { lx: 0, ly: 0, rx: 0, ry: 0 };
}
