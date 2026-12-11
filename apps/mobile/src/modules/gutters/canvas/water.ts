/**
 * Where the water of an outlet only goes (#4197, spec 79 §5.7; #4160 — an outlet with no downspout: «через аутлет вода перетекает в
 * нижний гаттерс»). Pure; unit-tested (test/gutterWater.test.ts).
 *
 * The gutter below: put up (not «Только снять»), on a LOWER storey than the outlet's gutter (the gutter's storey, not the downspout's
 * own — it goes stale when a pipe becomes an outlet, and the outlet's window hides it), and under the outlet on the plan — the outlet's
 * point falls square onto the gutter's line (its foot within the line, 1″ either way). No distance limit: a lower roof is as deep as it
 * is (the gutters «один над другим» are almost one line on the plan). The storey right below first, then the nearest.
 * Known gap (code review PR-2a, «не взято»): a lower gutter on the far side of the house (a back porch under a front outlet) still
 * counts — which side is «out» needs the house's side, and its automatic guess (`houseSides`, the centre of the points) is wrong on a
 * drawing of two lines one over the other (the founder's case): a false «nowhere» there is worse than a missed one.
 */
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";

const storyOf = (r: Pick<DrawnRun, "attrs">) => Number(r.attrs.story) || 1;
const putUp = (x: { install?: boolean }) => x.install !== false;
/** the ends of a line within this much still count as «under» (the drawing's joins — geometry's `tolIn`) */
const EDGE_IN = 1;

/** the outlet's point on its gutter: along the TYPED length (`atIn` is in `runLengthIn` units, as `projectOnRun`) */
export function pointOn(r: DrawnRun, atIn: number): P {
  const L = runLengthIn(r);
  const t = L > 0 ? Math.min(1, Math.max(0, atIn / L)) : 0;
  return [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t];
}

/** the point's foot on the line a→b: how far from it (inches of the drawing), or null when the foot is off the line */
function under(p: P, r: Pick<DrawnRun, "a" | "b">): number | null {
  const vx = r.b[0] - r.a[0], vy = r.b[1] - r.a[1];
  const L = Math.hypot(vx, vy);
  if (L === 0) return null;
  const along = ((p[0] - r.a[0]) * vx + (p[1] - r.a[1]) * vy) / L;
  if (along < -EDGE_IN || along > L + EDGE_IN) return null;
  return Math.abs((p[0] - r.a[0]) * vy - (p[1] - r.a[1]) * vx) / L;
}

/** the gutter an outlet only drains into, or none; a downspout with a pipe, one that only comes off, or one off every gutter — none */
export function lowerGutter(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn" | "outletOnly" | "install">): DrawnRun | undefined {
  if (!x.outletOnly || !putUp(x)) return undefined;
  const r = d.runs.find((y) => y.id === x.runId);
  if (!r || !putUp(r.attrs)) return undefined;
  const s = storyOf(r);
  const p = pointOn(r, x.atIn);
  let best: { r: DrawnRun; story: number; gap: number } | undefined;
  for (const o of d.runs) {
    if (o.id === r.id || !putUp(o.attrs) || storyOf(o) >= s) continue;
    const gap = under(p, o);
    if (gap === null) continue;
    const so = storyOf(o);
    // the storey right below first (the highest lower one), then the nearest on the plan
    if (!best || so > best.story || (so === best.story && gap < best.gap)) best = { r: o, story: so, gap };
  }
  return best?.r;
}
