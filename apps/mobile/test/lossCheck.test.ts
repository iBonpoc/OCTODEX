/**
 * #1832 (founder 02.12: «запрещать не надо, но нужно предупреждать… при сохранении диалоговое окно»): what the save warns of.
 * Red before the module (no such file), green after. The screen — e2e 1832.
 */
import { describe, expect, it } from "vitest";
import { lossCheck } from "../src/features/estimate/lossCheck";
import { newDoc, newLine } from "../src/features/estimateDoc";
import type { EstimateDoc } from "../src/data/types";

const line = (price: number, cost: number | undefined, over = {}) => newLine("material", { name: "Gutter", unitPriceCents: price, unitCostCents: cost, ...over });
const docOf = (lines: ReturnType<typeof line>[], discount: EstimateDoc["settings"]["discount"] = null): EstimateDoc => {
  const d = newDoc();
  return { ...d, settings: { ...d.settings, discount }, options: [{ ...d.options[0]!, lines }] };
};

describe("unit:lossCheck — the warning at the save (#1832)", () => {
  it("С1: a line below its cost — one line in the red, the estimate's profit in the red", () => {
    expect(lossCheck(docOf([line(100000, 120000)]), true)).toEqual({ lines: 1, profit: -20000 });
  });
  it("С2: priced above the cost — nothing to warn of", () => {
    expect(lossCheck(docOf([line(100000, 60000)]), true)).toBeNull();
  });
  it("С3: the discount takes a priced-right estimate below its cost — the profit in the red, no line", () => {
    expect(lossCheck(docOf([line(100000, 90000)], { kind: "fixed", cents: 20000 }), true)).toEqual({ lines: 0, profit: -10000 });
  });
  it("С4: one line in the red, the estimate in profit — the line is still warned of", () => {
    expect(lossCheck(docOf([line(10000, 12000), line(100000, 10000)]), true)).toEqual({ lines: 1, profit: null });
  });
  it("С5: who does not see costs (the tech) — never warned", () => {
    expect(lossCheck(docOf([line(100000, 120000)]), false)).toBeNull();
  });
  it("С6: a line with no cost — no loss known: no warning, the profit «—»", () => {
    expect(lossCheck(docOf([line(100000, undefined)]), true)).toBeNull();
  });
  it("С7: a hidden line (the client pays $0) is not a line in the red, as on the row", () => {
    expect(lossCheck(docOf([line(0, 5000, { clientVisible: false }), line(100000, 10000)]), true)).toBeNull();
  });
  it("С8: several options — the lines of all, the deepest profit below zero", () => {
    const d = docOf([line(100000, 120000)]);
    const two: EstimateDoc = { ...d, options: [d.options[0]!, { ...d.options[0]!, id: "o2", name: "Better", lines: [line(100000, 150000)] }] };
    expect(lossCheck(two, true)).toEqual({ lines: 2, profit: -50000 });
  });
});
