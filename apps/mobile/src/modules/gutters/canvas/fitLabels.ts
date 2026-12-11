/**
 * #4243: the labels of the canvas as the fit of a turned view counts them (`fitTurned`): each at the plan point it stands at — a gutter's
 * length at its middle, a downspout's word at the downspout, a corner's degrees at the corner (anything else — at its own place) — with its
 * centre's offset from that point as the layout has it now (px, inner frame) and its size. Pure: no react-native (vitest, rule of `*Rule.ts`).
 */
import type { Drawing } from "../geometry";
import type { FitLabel } from "./outerTurn";
import { toPlan, toScreen, type Scene, type View } from "./scene";

/** #4248: a gutter's length and a downspout's word are counted where they WANT to stand — across the gutter, outside from the house (DS
 *  §3.4), as the layout tries them first — not where they stand now: by the edge they stand inside (no room outside), and the fit then
 *  left no room for them outside; after a turn their places now are of the old layout (memo Gutters №26 п.5). `th` — the turn the fit is
 *  for (a label is level on the screen there), `gap` — the labels' gap; without `want` the places now (the bench, old callers) */
export function fitLabels(scene: Pick<Scene, "labels" | "ds" | "corners"> & Partial<Pick<Scene, "runs">>, d: Pick<Drawing, "runs" | "downspouts">, v: View, want?: { th: number; gap: number; dsPad: number }): FitLabel[] {
  const runs = new Map(d.runs.map((r) => [r.id, r]));
  const seen = new Map((scene.runs ?? []).map((r) => [r.id, r]));
  const dsRun = new Map((d.downspouts ?? []).map((x) => [x.id, x.runId]));
  /** the unit normal of a drawn run toward its face (inner px) and the face's distance */
  const outward = (id: string | undefined): { n: [number, number]; fl: number } | null => {
    const r = id ? seen.get(id) : undefined;
    if (!r) return null;
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    if (!(L > 0)) return null;
    let n: [number, number] = [-(r.b[1] - r.a[1]) / L, (r.b[0] - r.a[0]) / L];
    const fx = r.face[0][0] - r.a[0], fy = r.face[0][1] - r.a[1];
    if (n[0] * fx + n[1] * fy < 0) n = [-n[0], -n[1]];
    return { n, fl: Math.hypot(fx, fy) };
  };
  /** the offset (inner px) of a box w×h, level on the screen turned by th, standing off the line along n by `pad` beyond its half */
  const off = (n: [number, number], w: number, h: number, pad: number, th: number): [number, number] => {
    const c = Math.cos(th), s = Math.sin(th);
    const sx = c * n[0] - s * n[1], sy = s * n[0] + c * n[1];
    const reach = Math.abs(sx) * (w / 2) + Math.abs(sy) * (h / 2) + pad;
    return [n[0] * reach, n[1] * reach];
  };
  const ds = new Map(scene.ds.map((x) => [x.id, x.at]));
  const corners = new Map(scene.corners.map((x) => [x.id, x.at]));
  return scene.labels.map((l) => {
    const [kind, id] = [l.id.slice(0, l.id.indexOf(":")), l.id.slice(l.id.indexOf(":") + 1)];
    const run = kind === "len" ? runs.get(id) : undefined;
    const onScreen = kind === "ds" || kind === "out" ? ds.get(id) : kind === "corner" ? corners.get(id) : undefined;
    const at: [number, number] = run ? [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2] : toPlan(v, onScreen ?? [l.x, l.y]);
    const s = toScreen(v, at);
    if (want && (kind === "len" || kind === "ds")) {
      const o = outward(kind === "len" ? id : dsRun.get(id));
      if (o) return { at, off: off(o.n, l.w, l.h, want.gap + (kind === "len" ? o.fl : want.dsPad), want.th), w: l.w, h: l.h };
    }
    return { at, off: [l.x - s[0], l.y - s[1]], w: l.w, h: l.h };
  });
}
