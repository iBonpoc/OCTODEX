/** #4243: `fitLabels` — each label of the canvas at the plan point it stands at, with its offset in px and its size */
import { describe, expect, it } from "vitest";
import { fitLabels } from "../src/modules/gutters/canvas/fitLabels";

describe("#4243: fitLabels", () => {
  const v = { k: 2, ox: 100, oy: 400 }; // screen = (100 + 2x, 400 − 2y)
  const d = { runs: [{ id: "r1", a: [0, 0] as [number, number], b: [100, 0] as [number, number] }] } as never;
  it("a length at its gutter's middle, a downspout's word at the downspout, a corner's degrees at the corner, the rest at its own place", () => {
    const scene = {
      labels: [
        { id: "len:r1", x: 200, y: 380, w: 90, h: 20, text: "", kind: "len" as const },
        { id: "ds:d1", x: 130, y: 430, w: 30, h: 20, text: "", kind: "ds" as const },
        { id: "corner:c1", x: 310, y: 410, w: 24, h: 14, text: "", kind: "corner" as const },
        { id: "x:e1", x: 50, y: 60, w: 10, h: 10, text: "", kind: "len" as const },
      ],
      ds: [{ id: "d1", at: [120, 400] }],
      corners: [{ id: "c1", at: [300, 400] }],
    } as never;
    const [len, ds, cor, x] = fitLabels(scene, d, v);
    expect(len).toEqual({ at: [50, 0], off: [0, -20], w: 90, h: 20 });
    expect(ds!.at.map((n) => n + 0)).toEqual([10, 0]);
    expect(ds!.off).toEqual([10, 30]);
    expect(cor!.at.map((n) => n + 0)).toEqual([100, 0]);
    expect(cor!.off).toEqual([10, 10]);
    expect(x!.off.map((n) => n + 0)).toEqual([0, 0]);
  });
});
