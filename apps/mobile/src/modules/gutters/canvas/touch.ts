/** What is under a finger on the canvas: ONE answer for a tap, a hold and the start of a drag (#5149 — a mark taken by its figures, «D1 · 10′», drew a new
 *  gutter: only the tap knew that a mark is as wide as its words). Pure. */
import { projectOnRun, runLengthIn, type Drawing, type P } from "../geometry";
import { hitTest, type Hit } from "./edit";
import { pillAt, type SceneDs } from "./scene";

/** `at` — the finger on the layer, px (the scene's frame), `p` — the same on the plan; `d` — without the layers that are off */
export function underFinger(d: Drawing, ds: readonly SceneDs[] | undefined, at: readonly [number, number], p: P, tolIn: number, markR: number, turn = 0): Hit | null {
  const id = ds && pillAt(ds, at[0], at[1], markR, turn);
  return id && d.downspouts.some((x) => x.id === id) ? { kind: "ds", id } : hitTest(d, p, tolIn);
}

/** how far along its gutter the finger took the downspout from its point: dragged by its figures it does not jump under the finger */
export function dsGrab(d: Drawing, id: string, p: P): P {
  const s = d.downspouts.find((x) => x.id === id), r = s && d.runs.find((x) => x.id === s.runId);
  if (!s || !r) return [0, 0];
  const L = runLengthIn(r) || 1, k = (Math.min(L, Math.max(0, projectOnRun(r, p).atIn)) - s.atIn) / L;
  return [(r.b[0] - r.a[0]) * k, (r.b[1] - r.a[1]) * k];
}
