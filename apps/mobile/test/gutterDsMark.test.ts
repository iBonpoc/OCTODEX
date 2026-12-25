import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dsMarkKind, dsMarkPath, isRibbed, isSquare, teethPoints, TEETH } from "../src/modules/gutters/canvas/dsMark";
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
  it("С2. four different outlines, each inside the old disc's box (so «D1» fits as before) and centred on the downspout", () => {
    const r = 12;
    const ds = (["rectPlain", "rectRibbed", "roundPlain", "roundRibbed"] as const).map((k) => dsMarkPath(k, 100, 50, r));
    expect(new Set(ds).size).toBe(4);
    for (const d of ds) expect(d).toMatch(/^M[\d.-]+ [\d.-]+.*Z$/);
    // the square and its notches: absolute points stay within the radius (teeth may stand out a little — under 10 %)
    const abs = (d: string) => [...d.matchAll(/[MHVLQ]([-\d. ]+)/g)].flatMap((m) => m[1].trim().split(/\s+/).map(Number));
    for (const v of abs(ds[0]!).concat(abs(ds[1]!))) expect(Math.abs(v - (Math.abs(v - 100) < Math.abs(v - 50) ? 100 : 50))).toBeLessThanOrEqual(r);
    // a ribbed square has a notch on the left and the right side: in, along, out on each side (h v h), none on a plain one
    expect((ds[1]!.match(/[hv]/g) ?? []).length).toBe(6);
    expect((ds[0]!.match(/[hv]/g) ?? []).length).toBe(0);
    // a gutter across the screen: the notches go on the top and the bottom (its line enters the left and the right side and filled them)
    const across = dsMarkPath("rectRibbed", 100, 50, r, true);
    expect(across).not.toBe(ds[1]);
    expect(across).toMatch(/^M[\d.]+ [\d.]+H[\d.]+v[\d.]+h/); // the top side dips in at once
    expect(ds[1]).toMatch(/^M[\d.]+ [\d.]+H[\d.]+Q/); // up the screen: the top side is straight
    expect(dsMarkPath("rectPlain", 100, 50, r, true)).toBe(ds[0]);
    // a plain disc is the radius exactly
    expect(nums(ds[2]!).slice(0, 4)).toEqual([88, 50, 12, 12]);
  });
  it("С2. the teeth of a ribbed disc: points out and in in turn, all within 10 % of the radius", () => {
    const pts = teethPoints(0, 0, 10);
    expect(pts).toHaveLength(TEETH * 2);
    const d = pts.map(([x, y]) => Math.hypot(x, y));
    d.forEach((v, i) => (i % 2 ? expect(v).toBeLessThan(10) : expect(v).toBeGreaterThan(10)));
    expect(Math.max(...d)).toBeLessThanOrEqual(10.81);
  });
  it("made wider for its length (#5149): the same mark, its ends moved apart — every kind, inside its box; none — as it was", () => {
    for (const k of ["rectPlain", "rectRibbed", "roundPlain", "roundRibbed"] as const) for (const along of [false, true]) {
      expect(dsMarkPath(k, 100, 50, 10, along, [0, 0])).toBe(dsMarkPath(k, 100, 50, 10, along));
      expect(dsMarkPath(k, 100, 50, 10, along, [5, 30])).not.toMatch(/NaN|undefined/);
    }
    expect(dsMarkPath("roundPlain", 100, 50, 10, false, [5, 30])).toBe("M95 40H130a10 10 0 0 1 0 20H95a10 10 0 0 1 0 -20Z");
    expect(dsMarkPath("rectPlain", 100, 50, 10, false, [0, 30])).toMatch(/H136\.65Q139\.5 /);
    const xs = [...dsMarkPath("roundRibbed", 100, 50, 10, false, [5, 30]).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => +m[1]!);
    expect([Math.min(...xs) < 86, Math.max(...xs) > 139, xs.length]).toEqual([true, true, TEETH * 2 + 2]);
  });
  it("С3. the canvas draws the mark by the scene's kind, findable by id `ds-<id>`; the PDF drawing marks the kind as well", () => {
    const painter = src("src/modules/gutters/canvas/SvgPainter.tsx");
    expect(painter).toContain("dsMarkPath(d.kind, x, y, r, d.alongX, p?.more)");
    expect(painter).toMatch(/id=\{`ds-\$\{d\.id\}`\}/);
    const scene = src("src/modules/gutters/canvas/scene.ts");
    expect(scene).toContain("kind: dsMarkKind(s.shape, s.dsStyle, s.chain)");
    const bp = src("src/modules/gutters/view/blueprint.ts");
    expect(bp).toContain("dsMarkKind(s.shape, s.dsStyle, s.chain)");
  });
  it("С4. the PDF drawing: a square (a paper box and four lines) or a circle; ribs — two lines inside the square, ticks round the circle", () => {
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
    expect([thin(rp) - thin(op), thin(rr) - thin(op), thin(or) - thin(op)]).toEqual([0, 2, 8]);
    // only the primitives a PDF page takes (the server checks the same list)
    for (const items of [rp, rr, op, or]) expect(pagesProblem([{ id: "gutters:x", title: "x", w: 800, h: 800, items }])).toBeNull();
  });
});
