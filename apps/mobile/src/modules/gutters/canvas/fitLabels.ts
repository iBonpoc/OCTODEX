/**
 * #4243: the labels of the canvas as the fit of a turned view counts them (`fitTurned`): each at the plan point it stands at — a gutter's
 * length at its middle, a downspout's word at the downspout, a corner's degrees at the corner (anything else — at its own place) — with its
 * centre's offset from that point as the layout has it now (px, inner frame) and its size. Pure: no react-native (vitest, rule of `*Rule.ts`).
 */
import type { Drawing } from "../geometry";
import type { FitLabel } from "./outerTurn";
import { toPlan, toScreen, type Scene, type View } from "./scene";

export function fitLabels(scene: Pick<Scene, "labels" | "ds" | "corners">, d: Pick<Drawing, "runs">, v: View): FitLabel[] {
  const runs = new Map(d.runs.map((r) => [r.id, r]));
  const ds = new Map(scene.ds.map((x) => [x.id, x.at]));
  const corners = new Map(scene.corners.map((x) => [x.id, x.at]));
  return scene.labels.map((l) => {
    const [kind, id] = [l.id.slice(0, l.id.indexOf(":")), l.id.slice(l.id.indexOf(":") + 1)];
    const run = kind === "len" ? runs.get(id) : undefined;
    const onScreen = kind === "ds" || kind === "out" ? ds.get(id) : kind === "corner" ? corners.get(id) : undefined;
    const at: [number, number] = run ? [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2] : toPlan(v, onScreen ?? [l.x, l.y]);
    const s = toScreen(v, at);
    return { at, off: [l.x - s[0], l.y - s[1]], w: l.w, h: l.h };
  });
}
