import { opts } from './input';

/* Pad rumble (docs/improve/game-feel.md §4.15). The juice director (src/battle/juice.ts) calls rumble() for the local
   player's events only: hits by tier (TIERS.rumble), the countdown, the Mega reveal, clashes, charging, dodges, near
   misses, your Pokemon fainting. Chromium's dual-rumble on the first pad that has a vibration actuator; elsewhere a no-op.
   - never without a pad in use, never in the title demo, never with OPTS.rumble off;
   - a weaker effect doesn't cut into a stronger one still playing;
   - at most one playEffect call per 50 ms (about 20 a second): a call that comes sooner waits for the slot (the strongest
     of those waiting wins), flushed by rumbleTick() each frame. */

type Fx = { weak: number; strong: number; ms: number };
let until = 0, w0 = 0, s0 = 0, lastCall = -1e9;
let pending: Fx | null = null;
const later: (Fx & { at: number })[] = [];
const GAP = 50;

type Actuator = { playEffect(kind: string, p: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number }): Promise<unknown> };
function actuator(): Actuator | null {
  const all = [...(navigator.getGamepads?.() ?? [])].filter(Boolean) as (Gamepad & { vibrationActuator?: Actuator | null })[];
  const g = all.find((p) => p.connected && p.mapping === 'standard' && p.vibrationActuator) ?? all.find((p) => p.connected && p.vibrationActuator);
  return g?.vibrationActuator ?? null;
}
function allowed() {
  if (typeof INPUT === 'undefined' || !INPUT.usingPad || opts().rumble === false) return false;
  const b = typeof B !== 'undefined' ? B : null;
  return !!b && !b.demo;
}
function play(f: Fx, now: number) {
  actuator()?.playEffect('dual-rumble', { startDelay: 0, duration: f.ms, weakMagnitude: f.weak, strongMagnitude: f.strong }).catch(() => {});
  until = now + f.ms; w0 = f.weak; s0 = f.strong; lastCall = now;
}

/** One effect: weak (high-frequency) and strong (low-frequency) motor 0..1, for ms. */
export function rumble(weak: number, strong: number, ms: number) {
  if (!allowed()) return;
  const now = performance.now(), f = { weak: Math.min(1, weak), strong: Math.min(1, strong), ms };
  if (now < until && f.weak <= w0 && f.strong <= s0) return;          // a stronger effect is still playing
  if (now - lastCall < GAP) { if (!pending || f.weak + f.strong > pending.weak + pending.strong) pending = f; return; }
  pending = null;
  play(f, now);
}

/** An effect after delayMs (the final KO's long tail). */
export function rumbleLater(delayMs: number, weak: number, strong: number, ms: number) {
  if (allowed()) later.push({ at: performance.now() + delayMs, weak, strong, ms });
}

/** Once a frame: plays a call that waited for its slot, and any delayed effect that is due. */
export function rumbleTick() {
  if (!allowed()) { pending = null; later.length = 0; return; }
  const now = performance.now();
  for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= now) { const f = later.splice(i, 1)[0]; rumble(f.weak, f.strong, f.ms); }
  if (pending && now - lastCall >= GAP) { const f = pending; pending = null; if (!(now < until && f.weak <= w0 && f.strong <= s0)) play(f, now); }
}
