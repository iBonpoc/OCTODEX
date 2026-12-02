/** Spec 73 (PR-A): «Только снять» on the drawing and the price list — what the engine gets and how its lines are priced. */
import { describe, expect, it } from "vitest";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { findCorners, runEnds, toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { findItem, LABOR_PARTS, missingItems, laborRows, priceFromOtherDegree, starterWant } from "../src/modules/gutters/prices";
import type { CatalogItem } from "../src/data/types";

const C = "11111111-1111-4111-8111-111111111111";
const item = (o: Partial<CatalogItem>): CatalogItem => ({ id: "i", companyId: C, kind: "labor", name: "Tear-off", unit: "ft", priceCents: 200, ...o }) as CatalogItem;

describe("a straight gutter, half new, half only removed (review PR-A №1)", () => {
  const D: Drawing = {
    runs: [
      { id: "new", a: [0, 0], b: [240, 0], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "old", a: [240, 0], b: [480, 0], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, install: false, tearOffGuard: true } },
    ],
    downspouts: [],
  };
  it("the removed half is no neighbour: the new half ends with a cap there; the removed half keeps its join", () => {
    const ends = runEnds(D, findCorners(D));
    expect(ends["new"]!.map((e) => e.kind)).toEqual(["cap", "cap"]);
  });
  it("the measurement carries «Только снять» and «Была сетка» to the engine (rule 16: nothing is dropped)", () => {
    const m = toMeasurement(D);
    expect(m.runs.find((r) => r.id === "old")).toMatchObject({ install: false, tearOffGuard: true });
    const p = computeGutterParts(m).parts;
    const q = (k: string) => p.find((x) => x.key === k)?.qty;
    expect(q("labor.tearoff.story1")).toBe("20");
    expect(q("labor.guard_remove")).toBe("20");
    expect(p.filter((x) => x.attrs.part === "end_cap").reduce((n, x) => n + Number(x.qty), 0)).toBe(2);
  });
  it("both new: a join in the middle as before (no caps there)", () => {
    const both: Drawing = { ...D, runs: D.runs.map((r) => ({ ...r, attrs: { ...DEFAULT_RUN_ATTRS } })) };
    expect(runEnds(both, findCorners(both))["new"]![1].kind).toBe("join");
  });
});

describe("С5: a storey's tear-off and the company's old item without a storey", () => {
  const t2 = LABOR_PARTS.find((x) => x.key === "labor.tearoff.story2")! as PartQty;
  const plain = item({ id: "plain", attributes: { work: "tearoff" } });
  it("the price is borrowed, and said so: the line keeps its own name, the price list shows the storey's item missing", () => {
    expect(findItem([plain], t2)?.id).toBe("plain");
    expect(priceFromOtherDegree([plain], t2)).toBe(true);
    const made = missingItems(C, laborRows(), [plain], (p) => p.key);
    expect(made.some((x) => x.attributes?.work === "tearoff" && x.attributes?.story === "2")).toBe(true);
  });
  it("its own storey's item is not borrowed", () => {
    expect(priceFromOtherDegree([item({ id: "s2", attributes: { work: "tearoff", story: "2" } })], t2)).toBe(false);
  });
  it("«Замена» asks the 1st storey's tear-off first; a labor without storeys or with its own storey is left as is", () => {
    expect(starterWant({}, { work: "tearoff" })).toEqual({ work: "tearoff", story: "1" });
    expect(starterWant({}, { work: "tearoff", story: "3" })).toEqual({ work: "tearoff", story: "3" });
    expect(starterWant({}, { work: "cleaning" })).toEqual({ work: "cleaning" });
  });
});
