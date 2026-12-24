/* Network loads that can't hang (docs/improve/bug-audit.md B06). No loader had a timeout: one stalled request (a bad connection,
   a deploy cache mismatch) left LOADING or GET READY up for good. Each loader wraps its request in withTimeout, so a stall
   rejects into that loader's own fallback (the plain arena floor, the doll stand-in, an index left out). */

/** Settles as `job` does, or rejects once `ms` pass with no news. `job` may be a function taking `kick`: pass it as a loader's
 *  progress callback and every chunk that arrives restarts the clock, so a slow line that is still moving isn't a stall. The
 *  request itself runs on; a late answer is dropped. */
export function withTimeout<T>(job: Promise<T> | ((kick: () => void) => Promise<T>), ms = 30000, what = 'request'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let timer = 0, done = false;
    const arm = () => { if (done) return; clearTimeout(timer); timer = window.setTimeout(() => { done = true; reject(new Error(`${what}: no answer in ${ms / 1000} s`)); }, ms); };
    const end = () => { done = true; clearTimeout(timer); };
    arm();
    let p: Promise<T>;
    try { p = typeof job === 'function' ? job(() => arm()) : job; } catch (e) { end(); reject(e); return; }
    p.then((v) => { end(); resolve(v); }, (e) => { end(); reject(e); });
  });
}

/** A promise started early and awaited later (an arena builder starts every download at its top): a rejection that lands before
 *  the await isn't reported as unhandled. Awaiting `p` still throws. */
export function quiet<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}

/** The download cache mode for small index files: revalidated (ETag) in production, never stored in dev. */
export const INDEX_CACHE: RequestCache = import.meta.env.DEV ? 'no-store' : 'no-cache';
