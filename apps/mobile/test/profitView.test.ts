/** Debt 5 of «Сметы» №1, #5516: after a tech's change the server has no share; the office sees the profit counted from its document,
 *  or «not counted» with how many lines have no cost — never an empty place. */
import { describe, expect, it } from "vitest";
import { costComplete, firstNoCostLine, profitView } from "../src/features/estimateDoc";
import type { EstimateDoc } from "../src/data/types";

const settings = { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } };
const doc = (lines: Record<string, unknown>[]): EstimateDoc =>
  ({ options: [{ id: "o", name: "A", recommended: true, lines: lines.map((l, i) => ({ id: `l${i}`, name: `L${i}`, group: "labor", unit: "ea", quantity: "1", ...l })) }], settings }) as unknown as EstimateDoc;

describe("profitView", () => {
  it("the document has no costs: the server's share alone, in whole percents", () => {
    expect(profitView({ marginPct: "39.6", doc: doc([{ unitPriceCents: 100 }]) })).toEqual({ kind: "profit", cents: null, pct: "40" });
  });
  it("every line has a cost: the sum and the share from the document, not the server's", () => {
    expect(profitView({ marginPct: null, doc: doc([{ unitPriceCents: 10000, unitCostCents: 6000 }, { unitPriceCents: 10000, unitCostCents: 4000 }]) })).toEqual({ kind: "profit", cents: 10000, pct: "50" });
    expect(profitView({ marginPct: "11.0", doc: doc([{ unitPriceCents: 184200, unitCostCents: 95600 }]) })).toEqual({ kind: "profit", cents: 88600, pct: "48" });
  });
  it("a line without a cost: not counted, with how many", () => {
    expect(profitView({ marginPct: null, doc: doc([{ unitPriceCents: 10000, unitCostCents: 6000 }, { unitPriceCents: 500 }, { unitPriceCents: 700 }]) })).toEqual({ kind: "missing", lines: 2 });
  });
  it("a quantity-0 line and an add-on the client did not take do not count", () => {
    const d = doc([{ unitPriceCents: 10000, unitCostCents: 5000 }, { unitPriceCents: 500, quantity: "0" }, { unitPriceCents: 700, optional: true }]);
    expect(profitView({ marginPct: null, doc: d })).toEqual({ kind: "profit", cents: 5000, pct: "50" });
    expect(profitView({ marginPct: null, doc: d, approval: { optionId: "o", addonIds: ["l2"] } })).toEqual({ kind: "missing", lines: 1 });
  });
  it("nothing to count: no document, no lines", () => {
    expect(profitView({ marginPct: null })).toBeNull();
    expect(profitView({ marginPct: null, doc: doc([]) })).toBeNull();
  });
  it("a discount row (a price below zero, no cost) costs $0 — one rule everywhere (#5146, #5156): the margin, «first with no cost», the saved margin", () => {
    const d = doc([{ unitPriceCents: 10000, unitCostCents: 5000 }, { unitPriceCents: -2000 }]);
    expect(profitView({ marginPct: null, doc: d })).toEqual({ kind: "profit", cents: 3000, pct: "38" });
    expect(firstNoCostLine(d.options[0]!)).toBeNull();
    expect(costComplete(d.options[0]!)).toBe(true);
    expect(costComplete(doc([{ unitPriceCents: 0 }]).options[0]!)).toBe(false);
  });
});
