/** #5555: the houses the photo page is tried on — A and B of the picture the founder approved (30.12), and the hard ones. Inches, y up; feet in the lists, y down as in the picture */
import { computeGutterParts, GUTTER_PARTS_VERSION, DEFAULT_TAX } from "@octo/estimating-engine";
import type { EstimateDoc } from "../src/data/types";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";

type Ring = readonly [story: number, closed: boolean, pts: readonly (readonly [number, number])[]];
type Pipe = readonly [x: number, y: number, story: number];
export const pt = (x: number, y: number): P => [x * 12, -y * 12];

export function house(rings: readonly Ring[], pipes: readonly Pipe[] = [], o: { run?: Partial<DrawnRun["attrs"]>; ds?: Partial<DrawnDownspout> } = {}): Drawing {
  const runs: DrawnRun[] = [];
  rings.forEach(([story, closed, ps], i) => ps.forEach((a, j) => {
    const b = ps[j + 1] ?? (closed ? ps[0] : undefined);
    if (b) runs.push({ id: `r${i}-${j}`, a: pt(...a), b: pt(...b), byPhoto: true, attrs: { ...DEFAULT_RUN_ATTRS, story, ...o.run } });
  }));
  const downspouts = pipes.map(([x, y, story], i): DrawnDownspout => {
    const p = pt(x, y), off = (r: DrawnRun) => Math.abs(Math.hypot(p[0] - r.a[0], p[1] - r.a[1]) + Math.hypot(p[0] - r.b[0], p[1] - r.b[1]) - Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1]));
    const r = runs.filter((q) => q.attrs.story === story).sort((q, w) => off(q) - off(w))[0]!;
    return { ...DEFAULT_DS_ATTRS, id: `d${i + 1}`, runId: r.id, atIn: Math.round(Math.hypot(p[0] - r.a[0], p[1] - r.a[1])), ...o.ds };
  });
  return { runs, downspouts };
}

/** a house with a porch and a garage: 238 ft, 6 downspouts, 8 corners (1 inside) */
export const A = house(
  [[2, true, [[12, 10], [56, 10], [56, 42], [36, 42], [36, 36], [12, 36]]], [1, false, [[14, 37], [14, 48], [34, 48], [34, 37]]], [1, false, [[62, 50], [62, 72]]], [1, false, [[84, 50], [84, 72]]]],
  [[18, 48, 1], [62, 69, 1], [84, 69, 1], [12, 14, 2], [56, 14, 2], [56, 38, 2]],
);
/** three storeys, a bay, a porch, a garage: 399 ft, 9 downspouts, 22 corners (4 inside) */
export const B = house(
  [[2, true, [[10, 12], [34, 12], [34, 8], [46, 8], [46, 12], [62, 12], [62, 44], [44, 44], [44, 38], [28, 38], [28, 44], [10, 44]]], [3, true, [[20, 18], [52, 18], [52, 32], [20, 32]]], [1, false, [[30.5, 40], [30.5, 50], [41.5, 50], [41.5, 40]]], [1, true, [[66, 52], [88, 52], [88, 74], [66, 74]]]],
  [[36, 50, 1], [66, 70, 1], [88, 70, 1], [10, 16, 2], [62, 16, 2], [62, 40, 2], [10, 40, 2], [20, 29, 3], [52, 29, 3]],
);

let n = 0;
/** the estimate the module writes for a drawing: one option, the lines of the engine's parts */
export function docOf(d: Drawing, id = "m1", version: string = GUTTER_PARTS_VERSION): EstimateDoc {
  const lines = linesFromParts(computeGutterParts(toMeasurement(d)).parts, [], (p) => p.key, () => `l${++n}`, undefined, id, undefined, version);
  return { options: [{ id: "o1", name: "Option 1", lines }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } } as unknown as EstimateDoc;
}
