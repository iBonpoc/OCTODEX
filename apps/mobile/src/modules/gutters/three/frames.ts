/**
 * The steps of a finger, taken once a frame (#5478): an iPhone sends up to 120 a second, and a step that comes while the last picture is still being drawn
 * waited in line — the house went on turning after the finger. Now all that came since the last frame are one step. `busy(true)` with the first of them,
 * `busy(false)` once the hand has rested `restMs` or let go (`rest`).
 */
export interface Frames<T> { add: (f: (x: T) => T) => void; rest: () => void; stop: () => void }
export function framesOf<T>(put: (f: (x: T) => T) => void, busy: (on: boolean) => void, restMs: number): Frames<T> {
  let wait: ((x: T) => T)[] = [], frame = 0, timer: ReturnType<typeof setTimeout> | undefined, on = false;
  const flush = () => {
    frame = 0;
    const all = wait;
    wait = [];
    if (all.length) put((x) => all.reduce((y, f) => f(y), x));
  };
  const rest = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (frame) { cancelAnimationFrame(frame); flush(); }
    if (on) { on = false; busy(false); }
  };
  return {
    add: (f) => {
      wait.push(f);
      if (!on) { on = true; busy(true); }
      if (timer) clearTimeout(timer);
      timer = setTimeout(rest, restMs);
      if (!frame) frame = requestAnimationFrame(flush);
    },
    rest,
    stop: () => { if (timer) clearTimeout(timer); if (frame) cancelAnimationFrame(frame); wait = []; frame = 0; timer = undefined; },
  };
}
