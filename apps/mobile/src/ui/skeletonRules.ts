/**
 * #5132 (DS §13 «Скелетон»): when the skeleton stands in the content's place. No React here — `useSkeleton` (skeleton.tsx)
 * keeps the two moments and asks again at `wake`.
 * - `blank` — nothing to show yet and `spinnerDelayMs` not passed: neither a skeleton nor a false «пусто»;
 * - `skeleton` — still nothing after the delay, or it was shown less than `skeletonMinMs` ago (the data came: no blink);
 * - `content` — the screen's own content.
 */
export type SkeletonPhase = "blank" | "skeleton" | "content";

export function skeletonStep(s: {
  /** there is nothing to show and the read is on its way */
  waiting: boolean;
  /** when this waiting began; null — not waiting */
  since: number | null;
  /** when the skeleton appeared; null — not on screen */
  shownAt: number | null;
  now: number;
  delayMs: number;
  minMs: number;
}): { phase: SkeletonPhase; wake: number | null } {
  if (s.shownAt !== null) {
    const left = s.shownAt + s.minMs - s.now;
    if (s.waiting) return { phase: "skeleton", wake: null };
    return left > 0 ? { phase: "skeleton", wake: left } : { phase: "content", wake: null };
  }
  if (!s.waiting) return { phase: "content", wake: null };
  const left = (s.since ?? s.now) + s.delayMs - s.now;
  return left > 0 ? { phase: "blank", wake: left } : { phase: "skeleton", wake: null };
}
