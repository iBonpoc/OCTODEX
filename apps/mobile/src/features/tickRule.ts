/**
 * The 30 s tick of a screen (features/sheets `useTick`), pure: it runs from focus to blur only — the screen in front ticks — the ones under it stay mounted,
 * and drawing all of them again every 30 s froze a slowed phone («зависло», founder 01.01). A screen come back to after the tick's
 * time is drawn again at once, so «waiting N min» is never old. `last` — when it last drew by the tick (kept by the caller).
 */
export function runTick(ms: number, last: { current: number }, fire: () => void): () => void {
  const tick = () => {
    last.current = Date.now();
    fire();
  };
  const left = ms - (Date.now() - last.current);
  if (left <= 0) tick();
  let every: ReturnType<typeof setInterval> | undefined;
  // the first one keeps the beat of the last tick — a screen left and come back to is never later than `ms`
  const first = setTimeout(
    () => {
      tick();
      every = setInterval(tick, ms);
    },
    left <= 0 ? ms : left,
  );
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
