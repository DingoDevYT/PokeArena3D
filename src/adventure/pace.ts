/** How a zone's build shares the main thread (bug hunt S3: the Ringbarrow's ran 1.4 s in one go): `budget` ms of work, then it
 *  waits for the next frame. A build fetched ahead while the walker nears a way in runs a few ms a frame beside the walk; one behind
 *  the black runs in long slices (index.ts raises the budget when the door is taken with the build still under way). */
export interface Pace { budget: number }

/** a generator's work (kit.ts vertexNormals, say) run to its end, `slice` awaited at each of its yields */
export async function sliced(it: Iterator<unknown>, slice: () => Promise<void>) { while (!it.next().done) await slice(); }

/** the build's yield point: await it between pieces of work (it returns at once while the slice's budget lasts) */
export function pacer(pace: Pace) {
  let t = performance.now();
  return async () => {
    if (performance.now() - t < pace.budget) return;
    await new Promise<void>((res) => {
      // behind the black only the event loop is let through; beside the walk, the next frame (or 0.1 s, in a hidden tab)
      if (pace.budget >= 40) { setTimeout(res, 0); return; }
      let done = false;
      const go = () => { if (!done) { done = true; setTimeout(res, 0); } };
      requestAnimationFrame(go); setTimeout(go, 100);
    });
    t = performance.now();
  };
}
