import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dsMarkKind, dsMarkPath, isRibbed, isSquare, dsRibsPath, RIBS_FROM } from "../src/modules/gutters/canvas/dsMark";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { drawingPrint as DP } from "@octo/design-tokens";
import { tFor } from "../src/i18n/translate";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { pagesProblem, type DocPrim } from "../src/features/docPages";
import type { Drawing } from "../src/modules/gutters/geometry";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

// #4157 (founder 10.12): a downspout on the drawing is marked by its kind — round, square, round ribbed, square ribbed (variant Б′)
describe("the mark of a downspout by its kind (#4157)", () => {
  it("С1. the kind comes from the downspout's shape and style; a new one (2×3 rect) is a plain square; an old one without them too", () => {
    expect(dsMarkKind("rect", "plain")).toBe("rectPlain");
    expect(dsMarkKind("rect", "corrugated")).toBe("rectRibbed");
    expect(dsMarkKind("round", undefined)).toBe("roundPlain");
    expect(dsMarkKind("round", "corrugated")).toBe("roundRibbed");
    expect(dsMarkKind(DEFAULT_DS_ATTRS.shape, DEFAULT_DS_ATTRS.dsStyle)).toBe("rectPlain");
    expect(dsMarkKind(undefined, undefined)).toBe("rectPlain");
    expect([isSquare("rectRibbed"), isSquare("roundPlain"), isRibbed("roundRibbed"), isRibbed("rectPlain")]).toEqual([true, false, true, false]);
  });
  it("С2. a square or a disc, the size across, centred on the downspout; ribs — two lines inside, from 9 px on (#5521)", () => {
    const ds = (["rectPlain", "rectRibbed", "roundPlain", "roundRibbed"] as const).map((k) => [dsMarkPath(k, 100, 50, 12), dsRibsPath(k, 100, 50, 12), dsRibsPath(k, 100, 50, RIBS_FROM - 1)]);
    for (const [d] of ds) expect(d).toMatch(/^M[\d.-]+ [\d.-]+.*Z$/);
    expect(ds[0]![0]).toBe(ds[1]![0]);
    expect(ds[2]![0]).toBe(ds[3]![0]);
    expect(ds[0]![0]).not.toBe(ds[2]![0]);
    expect(ds.map((x) => [!!x[1], !!x[2]])).toEqual([[false, false], [true, false], [false, false], [true, false]]);
    // a plain disc is half the size exactly
    expect(nums(ds[2]![0]!).slice(0, 4)).toEqual([94, 50, 6, 6]);
    // the ribs stay inside the mark
    for (const k of [1, 3]) for (const [, x, y] of ds[k]![1]!.matchAll(/M([\d.]+) ([\d.]+)/g)) expect(Math.max(Math.abs(+x! - 100), Math.abs(+y! - 50))).toBeLessThanOrEqual(6);
  });
  it("С3. the canvas draws the mark by the scene's kind, findable by id `ds-<id>`; the PDF drawing marks the kind as well", () => {
    const painter = src("src/modules/gutters/canvas/SvgPainter.tsx");
    expect(painter).toContain("dsMarkPath(src.kind, x, y, size)");
    expect(painter).toMatch(/id=\{`ds-\$\{d\.id\}`\}/);
    const scene = src("src/modules/gutters/canvas/scene.ts");
    expect(scene).toContain("kind: dsMarkKind(s.shape, s.dsStyle, s.chain)");
    const bp = src("src/modules/gutters/view/blueprint.ts");
    expect(bp).toContain("dsMarkKind(s.shape, s.dsStyle, s.chain)");
  });
  it("С4. the PDF drawing: a filled square (its outline and strokes inside, #5521) or a circle; ribs — two white slits in the square, ticks round the circle", () => {
    const one = (shape: "rect" | "round", dsStyle: "plain" | "corrugated"): DocPrim[] => {
      const d: Drawing = { runs: [{ id: "a", a: [0, 0], b: [240, 0], attrs: DEFAULT_RUN_ATTRS }], downspouts: [{ ...DEFAULT_DS_ATTRS, shape, dsStyle, id: "d1", runId: "a", atIn: 120 }] };
      return blueprint(d, tFor("en"), { company: "Test Gutters LLC", address: "1 Main St", date: "12/11/2026", rough: true }).items;
    };
    const circles = (xs: DocPrim[]) => xs.filter((p) => p.t === "c" && p.r === DP.dsR).length;
    const thin = (xs: DocPrim[]) => xs.filter((p) => p.t === "l" && p.ink === "ink" && p.sw === DP.thinW).length;
    const sq = (xs: DocPrim[]) => xs.filter((p) => p.t === "l" && p.ink === "ink" && p.sw === DP.thinW * 1.5).length;
    const [rp, rr, op, or] = [one("rect", "plain"), one("rect", "corrugated"), one("round", "plain"), one("round", "corrugated")];
    // the rest of the sheet (title block, dimension lines) is the same for all four: compare with the plain circle
    expect([circles(op), circles(or), circles(rp), circles(rr)]).toEqual([1, 1, 0, 0]);
    expect([sq(rp) - sq(op), sq(rr) - sq(op), sq(or) - sq(op)]).toEqual([4, 4, 0]);
    expect([thin(rp) - thin(op), thin(rr) - thin(op), thin(or) - thin(op)]).toEqual([0, 0, 8]);
    const slits = (xs: DocPrim[]) => xs.filter((p) => p.t === "r" && p.w === DP.thinW).length;
    expect([slits(rp), slits(rr)]).toEqual([0, 2]);
    // only the primitives a PDF page takes (the server checks the same list)
    for (const items of [rp, rr, op, or]) expect(pagesProblem([{ id: "gutters:x", title: "x", w: 800, h: 800, items }])).toBeNull();
  });
});
