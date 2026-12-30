/** What is under a finger on the canvas: ONE answer for a tap, a hold and the start of a drag (#5149 — a mark taken by its figures, «D1 · 10′», drew a new
 *  gutter: only the tap knew that a mark is as wide as its words). The mark is small (#5521), the finger's room round it is not: `tolIn` is the finger's 44. Pure. */
import { projectOnRun, runLengthIn, type Drawing, type P } from "../geometry";
import { hitTest, type Hit } from "./edit";
import { toOuter } from "./outerTurn";
import type { Scene } from "./scene";
import { handleAt } from "./signs";

/** `at` — the finger on the layer, px (the scene's frame), `out` — the same on the screen (the signs' frame), `p` — on the plan; `d` — without the layers that are off */
export function underFinger(d: Drawing, scene: Pick<Scene, "labels" | "signs"> | null | undefined, at: readonly [number, number], out: readonly [number, number], p: P, tolIn: number, turn = 0): Hit | null {
  // the picked gutter's handle stands off its end: it is the end all over
  const h = handleAt(scene?.signs, out);
  if (h) return { kind: "end", id: h.runId, end: h.end };
  // «D1 · 10′» beside its mark is the downspout too, before the end of the gutter it stands by (a word never lies on another's sign): by an end the finger's room
  // round the end took the word — and drew a new gutter
  const own = hitTest(d, p, tolIn);
  if (own?.kind === "ds") return own;
  const l = scene?.labels.find((x) => { const q = turn ? toOuter(turn, x.x, x.y, at[0], at[1]) : { x: at[0], y: at[1] }; return x.kind === "ds" && Math.abs(q.x - x.x) <= x.w / 2 && Math.abs(q.y - x.y) <= x.h / 2; });
  if (!l) return own;
  // «2 DS» is said of a group: the one nearer to the finger
  const g = scene!.signs.groups.find((x) => x.id === l.id), id = g ? [...g.of].sort((a, b) => Math.hypot(a.at[0] - out[0], a.at[1] - out[1]) - Math.hypot(b.at[0] - out[0], b.at[1] - out[1]))[0]!.id : l.id.slice(l.id.indexOf(":") + 1);
  return d.downspouts.some((x) => x.id === id) ? { kind: "ds", id } : own;
}

/** whose words a label is: a downspout's «D1» or an outlet's «O1» */
export const dsOfLabel = (id: string | undefined): string | undefined => /^(?:ds|out):(.+)$/.exec(id ?? "")?.[1];

/** how far along its gutter the finger took the downspout from its point: dragged by its figures it does not jump under the finger */
export function dsGrab(d: Drawing, id: string, p: P): P {
  const s = d.downspouts.find((x) => x.id === id), r = s && d.runs.find((x) => x.id === s.runId);
  if (!s || !r) return [0, 0];
  const L = runLengthIn(r) || 1, k = (Math.min(L, Math.max(0, projectOnRun(r, p).atIn)) - s.atIn) / L;
  return [(r.b[0] - r.a[0]) * k, (r.b[1] - r.a[1]) * k];
}
