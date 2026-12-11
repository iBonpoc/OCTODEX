/**
 * Where the water of an outlet goes (#4197 PR-2a, spec 79 §5.7). An outlet only (`outletOnly`, #4160) has no pipe: its water falls onto
 * the gutter below. Which one — the gutter a storey lower that the outlet stands over: the perpendicular from the outlet's point falls
 * on its line (between its ends). First the storey right under (s − 1), then the next ones down; on one storey — the nearest. No
 * threshold of distance (the plan is seen from above: «over it» is all the drawing knows).
 * The outlet's point: along its gutter by the typed length (`runLengthIn`, as the canvas draws it); its storey — its gutter's, not the
 * downspout's own `story`. A gutter that only comes off («Только снять», spec 73) takes no water. Pure; unit-tested
 * (test/gutterOutletNowhere.test.ts).
 */
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";

/** a storey as the drawing keeps it (geometry's `sameStory`: no storey — the first) */
const storyNo = (r: Pick<DrawnRun, "attrs">): number => Number(r.attrs.story) || 1;

/** the point of a downspout (an outlet) on its gutter, plan inches */
export function pointOn(r: DrawnRun, atIn: number): P {
  const t = Math.min(1, Math.max(0, atIn / (runLengthIn(r) || 1)));
  return [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t];
}

/** the perpendicular from `p` onto the gutter's line: its distance, or null when its foot is not between the ends (or the gutter has no length) */
export function overRun(p: P, r: Pick<DrawnRun, "a" | "b">): number | null {
  const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1];
  const len2 = dx * dx + dy * dy;
  if (!len2) return null;
  const t = ((p[0] - r.a[0]) * dx + (p[1] - r.a[1]) * dy) / len2;
  if (t < 0 || t > 1) return null;
  return Math.hypot(p[0] - (r.a[0] + dx * t), p[1] - (r.a[1] + dy * t));
}

/**
 * The gutter under an outlet (or any downspout), or undefined: none put up a storey lower under its point. A downspout off every
 * gutter has no place — undefined too (that is `ds_off_run`'s).
 */
export function runBelow(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn">): DrawnRun | undefined {
  const own = d.runs.find((r) => r.id === x.runId);
  if (!own) return undefined;
  const s = storyNo(own);
  const p = pointOn(own, x.atIn);
  let best: { r: DrawnRun; s: number; dist: number } | undefined;
  for (const r of d.runs) {
    if (r.attrs.install === false) continue;
    const rs = storyNo(r);
    if (rs >= s) continue;
    const dist = overRun(p, r);
    if (dist === null) continue;
    // the storey right under first (the higher of the lower ones), then the nearest on it
    if (!best || rs > best.s || (rs === best.s && dist < best.dist)) best = { r, s: rs, dist };
  }
  return best?.r;
}

/**
 * An outlet with nowhere for its water (`outlet_nowhere`, spec 79 §5.7): an outlet only, put up, on a gutter of the drawing that is put
 * up, with no gutter below. ONE rule for «Проверка чертежа» and the outlet's window (code review PR-2a: they must never disagree).
 */
export function outletNowhere(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn" | "outletOnly" | "install">): boolean {
  const run = d.runs.find((r) => r.id === x.runId);
  return !!run && !!x.outletOnly && x.install !== false && run.attrs.install !== false && !runBelow(d, x);
}
