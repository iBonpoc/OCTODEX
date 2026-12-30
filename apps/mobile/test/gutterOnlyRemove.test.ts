/** Spec 73 (PR-A): «Только снять» on the drawing and the price list — what the engine gets and how its lines are priced. */
import { describe, expect, it } from "vitest";
import { computeCustomOption, computeGutterParts as count, DEFAULT_TAX, RULES_BEFORE_18, type MeasurementInput, type PartQty } from "@octo/estimating-engine";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { goneLines, linesFromParts, resyncLines, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";
import { findCorners, runEnds, toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { findItem, priceFromOtherDegree, starterWant } from "../src/modules/gutters/prices";
import type { CatalogItem } from "../src/data/types";

/** the old system by the foot — what versions 8–17 wrote; since 18 it is one service a job (#5457, gutterRemoval5457) */
const computeGutterParts = (i: MeasurementInput) => count(i, RULES_BEFORE_18);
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
  const t2 = { key: "labor.tearoff.story2", section: "labor", qty: "1", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff", story: "2" } } as PartQty;
  const plain = item({ id: "plain", attributes: { work: "tearoff" } });
  it("the price is borrowed, and said so: the line keeps its own name", () => {
    expect(findItem([plain], t2)?.id).toBe("plain");
    expect(priceFromOtherDegree([plain], t2)).toBe(true);
  });
  it("its own storey's item is not borrowed", () => {
    expect(priceFromOtherDegree([item({ id: "s2", attributes: { work: "tearoff", story: "2" } })], t2)).toBe(false);
  });
  it("«Замена» asks the removal of no storey (#5457: an item of one is not it); a labor without storeys or with its own storey is left as is", () => {
    expect(starterWant({}, { work: "system_removal" })).toEqual({ work: "system_removal", story: "" });
    expect(starterWant({}, { work: "system_removal", story: "3" })).toEqual({ work: "system_removal", story: "3" });
    expect(starterWant({}, { work: "cleaning" })).toEqual({ work: "cleaning" });
  });
});

describe("S5g: замер с демонтажем и сеткой → строки сметы (handoff PR-A)", () => {
  // a 2nd-storey run of 30 ft «Замена» with micro-mesh and the old guards off, its downspout «Замена»; and a new 1st-storey run of 20 ft
  const D: Drawing = {
    runs: [
      { id: "r2", a: [0, 0], b: [360, 0], lengthIn: 360, attrs: { ...DEFAULT_RUN_ATTRS, story: 2, tearOff: true, tearOffGuard: true, guardsIn: 360, guardType: "micromesh" } },
      { id: "r1", a: [0, 600], b: [240, 600], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } },
    ],
    downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d2", runId: "r2", atIn: 12, tearOff: true } as Drawing["downspouts"][number]],
  };
  const parts = computeGutterParts(toMeasurement(D)).parts;
  const name = (p: PartQty) => `${p.attrs.work ?? p.attrs.part}${p.attrs.story ? ` · ${p.attrs.story}` : ""}`;
  let n = 0;
  const uid = () => `l${++n}`;
  // the company's price list: the old storeyless tear-off ($2/ft), guard installation ($3/ft), guard removal ($2/ft), haul ($100); no downspout tear-off
  const catalog = [
    item({ id: "tear", attributes: { work: "tearoff" }, priceCents: 200 }),
    item({ id: "gi", name: "Guard installation", attributes: { work: "guard_install" }, priceCents: 300 }),
    item({ id: "gr", name: "Guard removal", attributes: { work: "guard_remove" }, priceCents: 200 }),
    item({ id: "haul", name: "Haul", unit: "ea", attributes: { work: "haul" }, priceCents: 10000 }),
  ];
  const lines = linesFromParts(parts, catalog, name, uid);
  const line = (k: string) => lines.find((l) => (l.source as LineSource).key.split("|").includes(k));
  it("the storey's tear-off takes the old item's price under its own name (the storey), the rest their own items, a missing item says «нет цены»", () => {
    const t = line("work=tearoff")!;
    expect(t).toMatchObject({ catalogItemId: "tear", unitPriceCents: 200, quantity: "30", name: "tearoff · 2" });
    expect((t.source as LineSource).key).toContain("story=2");
    expect(line("work=guard_install")).toMatchObject({ catalogItemId: "gi", unitPriceCents: 300, quantity: "30" });
    expect(line("work=guard_remove")).toMatchObject({ catalogItemId: "gr", unitPriceCents: 200, quantity: "30" });
    expect(line("work=haul")).toMatchObject({ catalogItemId: "haul", unitPriceCents: 10000, quantity: "1" });
    const ds = line("work=tearoff_ds")!;
    expect(ds).toMatchObject({ unitPriceCents: 0, quantity: "20", source: { noPrice: true } }); // 10 ft × storey 2, rounded to 10 ft; «нет цены», never a silent $0
  });
  it("С2 in cents: the demolition lines add up through the engine — 30 × $2 + 30 × $3 + 30 × $2 + $100 = $310.00", () => {
    const demo = lines.filter((l) => /work=(tearoff|guard_install|guard_remove|haul)(\||$)/.test((l.source as LineSource).key));
    expect(demo).toHaveLength(4);
    const t = computeCustomOption({ id: "o", name: "O", lines: demo }, { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } });
    expect(t.subtotal).toBe(31000);
  });
  it("two storeys of tear-off on one old item: two lines, one price, their own names", () => {
    const two = computeGutterParts({ runs: [
      { ...toMeasurement(D).runs[0]!, id: "a", story: 1 },
      { ...toMeasurement(D).runs[0]!, id: "b", story: 3 },
    ], corners: [], downspouts: [] }).parts;
    const tear = linesFromParts(two, catalog, name, uid).filter((l) => (l.source as LineSource).key.split("|").includes("work=tearoff"));
    expect(tear.map((l) => l.name).sort()).toEqual(["tearoff · 1", "tearoff · 3"]);
    expect(new Set(tear.map((l) => l.unitPriceCents))).toEqual(new Set([200]));
  });
});

describe("«Обновить» an estimate of v7 with the storeyless tear-off line (handoff PR-A №3)", () => {
  const catalog = [item({ id: "tear", attributes: { work: "tearoff" }, priceCents: 200 })];
  const name = (p: PartQty) => `${p.attrs.work}${p.attrs.story ? ` · ${p.attrs.story}` : ""}`;
  let n = 0;
  const uid = () => `u${++n}`;
  const v7: PartQty = { key: "labor.tearoff", section: "labor", qty: "40", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff" } };
  const now = computeGutterParts({ runs: [{ id: "1", profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R", lengthIn: 480, tearOff: true }], corners: [], downspouts: [] }).parts;
  const next = linesFromParts(now, catalog, name, uid, undefined, undefined, undefined, "8");
  const tearOf = (ls: readonly ModuleLine[]) => ls.filter((l) => (l.source as LineSource | undefined)?.key.split("|").includes("work=tearoff"));
  it("untouched: the old line goes, the storey's line comes with the same price", () => {
    const old = linesFromParts([v7], catalog, name, uid, undefined, undefined, undefined, "7");
    const out = tearOf(resyncLines(old, next, undefined, catalog));
    expect(out.map((l) => [(l.source as LineSource).key, l.unitPriceCents, l.quantity])).toEqual([["ft|story=1|work=tearoff", 200, "40"]]);
  });
  it("its price changed by hand: the old line is kept and marked gone (the person decides) — the hand price is never lost silently", () => {
    const old = linesFromParts([v7], catalog, name, uid, undefined, undefined, undefined, "7").map((l) => ({ ...l, unitPriceCents: 250 }));
    const out = resyncLines(old, next, undefined, catalog);
    const kept = out.find((l) => (l.source as LineSource).key === "ft|work=tearoff")!;
    expect(kept.unitPriceCents).toBe(250);
    expect(goneLines(out).map((l) => l.id)).toContain(kept.id);
  });
});
