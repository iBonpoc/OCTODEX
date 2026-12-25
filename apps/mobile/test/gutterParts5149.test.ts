import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { toMeasurement, type Drawing, type P } from "../src/modules/gutters/geometry";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { fittingsOf, guardFeet, guardOnAll, guardPatch, guardsBack, guardShare, keepFullGuards } from "../src/modules/gutters/canvas/partKind";
import { setLength, setRunAttrs } from "../src/modules/gutters/canvas/edit";
import { guardTicks } from "../src/modules/gutters/canvas/dsMark";
import { pipeOf } from "../src/modules/gutters/three/fittings";

/** #5149 (the founder 24.12): the gutter guard put in the window, and the elbows as they are drawn. */
const run = (id: string, a: P, b: P, more: object = {}) => ({ id, a, b, attrs: { ...DEFAULT_RUN_ATTRS, story: 1, ...more } });
const box = (more: object = {}): Drawing => ({ runs: [run("w0", [0, 0], [480, 0]), run("w1", [480, 0], [480, 360]), run("w2", [480, 360], [0, 360], more), run("w3", [0, 360], [0, 0])] as Drawing["runs"], downspouts: [] });

describe("the gutter guard", () => {
  it("picked in the window: the whole length, in the plate's feet and in the estimate's parts; «Нет» — none, the drawing as before it", () => {
    const d = box(), on = setRunAttrs(d, "w0", guardPatch(d.runs[0]!, "micromesh"));
    expect(on.runs[0]!.attrs).toMatchObject({ guardsIn: 480, guardType: "micromesh" });
    expect(guardFeet(on.runs)).toBe(40);
    const parts = (x: Drawing) => JSON.stringify(computeGutterParts(toMeasurement(x), {}).parts);
    expect(parts(d)).not.toMatch(/micromesh/);
    expect(parts(on)).toMatch(/micromesh/);
    const off = setRunAttrs(on, "w0", guardPatch(on.runs[0]!, null));
    expect(guardFeet(off.runs)).toBe(0);
    expect(toElements(off, "m")).toEqual(toElements(d, "m"));
    expect(fromElements(toElements(on, "m")).runs[0]!.attrs.guardsIn).toBe(480);
  });
  it("«Поставить на все gutters»: each on its whole length, none on one that only comes off; «Вернуть» keeps the edits made since", () => {
    const d = setRunAttrs(box({ install: false }), "w1", { guardsIn: 120, guardType: "screen" });
    const all = guardOnAll(d, "hinged");
    expect(all.runs.map((r) => r.attrs.guardsIn)).toEqual([480, 360, undefined, 360]);
    expect(guardFeet(all.runs)).toBe(100);
    expect(guardOnAll(all, "hinged")).toBe(all);
    const later = setRunAttrs(all, "w0", { story: 2 });
    const back = guardsBack(later, d);
    expect(back.runs.map((r) => [r.attrs.guardsIn, r.attrs.guardType])).toEqual([[undefined, undefined], [120, "screen"], [undefined, undefined], [undefined, undefined]]);
    expect(back.runs[0]!.attrs.story).toBe(2);
  });
  it("the length changed: a guard on the whole of it stays on the whole of it, a part stays that part", () => {
    const d = setRunAttrs(setRunAttrs(box(), "w0", { guardsIn: 480, guardType: "screen" }), "w1", { guardsIn: 120, guardType: "screen" });
    let next = keepFullGuards(d, setLength(d, "w0", 600));
    expect(guardShare(next.runs[0]!)).toBe(1);
    next = keepFullGuards(d, setLength(d, "w0", 240));
    expect(next.runs[0]!.attrs.guardsIn).toBe(240);
    expect(keepFullGuards(d, setLength(d, "w1", 480)).runs[1]!.attrs.guardsIn).toBe(120);
  });
  it("its ticks go as far as the guard does", () => {
    const n = (share?: number) => guardTicks([0, 0], [240, 0], share).split("M").length - 1;
    expect([n(), n(0.5), n(0)]).toEqual([30, 15, 0]);
  });
});

describe("elbows drawn by the count of the estimate", () => {
  const ds = { ...DEFAULT_DS_ATTRS, id: "d", runId: "w0", atIn: 40, dsStyle: "corrugated" as const };
  it("the company's three; an outlet alone, a chain and an old pipe — none", () => {
    expect(fittingsOf(ds)).toEqual({ elbows: 3, offsets: 0 });
    for (const more of [{ outletOnly: true }, { chain: {} }, { install: false }]) expect(fittingsOf({ ...ds, ...more } as never)).toEqual({ elbows: 0, offsets: 0 });
  });
  it("from the outlet to the wall, down, and out from the wall at the bottom — one line, none of it lost; no elbows — a straight pipe", () => {
    for (const elbows of [0, 1, 2, 3, 5]) for (const offsets of [0, 1, 2]) for (const bottom of [0, 80]) {
      const p = pipeOf({ id: "d", story: 1 }, [40, -5, 120], [40, 0], [0, -1], bottom, { elbows, offsets });
      p.slice(1).forEach((q, i) => expect(q.pts[0]).toEqual(p[i]!.pts[1]));
      expect(p[0]!.pts[0]).toEqual([40, -5, 120]);
      for (const q of p) expect(q.pts[1]![2]).toBeLessThanOrEqual(q.pts[0]![2]);
      expect(p[p.length - 1]!.pts[1]![2]).toBeGreaterThanOrEqual(bottom);
      expect(p.some((q) => q.kind === "ds")).toBe(true);
      expect(p.some((q) => q.kind === "elbow")).toBe(elbows + offsets > 0);
      if (elbows) expect(p[p.length - 1]!.pts[1]![1]).toBeLessThan(p[p.length - 1]!.pts[0]![1]);
    }
  });
});
