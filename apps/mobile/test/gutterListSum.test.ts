/**
 * #4469 (#4461, 16.12: «$0.00» on the Gutters tab): a measurement's row says «Без цены» for an estimate with no price, the sum in whole
 * dollars otherwise (rule 31; the core's rule #4134 `totalShown`).
 */
import { describe, expect, it } from "vitest";
import type { Estimate, EstimateDoc } from "../src/data/types";
import { newDoc } from "../src/features/estimateDoc";
import { moneyWholeText } from "../src/i18n/translate";
import { listSum } from "../src/modules/gutters/list/listSum";

const line = (id: string, unitPriceCents: number, noPrice?: true) => ({ id, name: id, group: "material", quantity: "2", unit: "ea", unitPriceCents, ...(noPrice ? { source: { module: "gutters", measurementId: "m1", key: id, noPrice: true } } : {}) });
const est = (lines: unknown[], status: Estimate["status"] = "draft", totalCents = 0): Estimate =>
  ({ id: "e1", status, totalCents, doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines }] } as unknown as EstimateDoc }) as Estimate;

describe("unit:gutterListSum — the Gutters tab's sum (#4469)", () => {
  it("С1: no line has a price — «Без цены», never $0.00", () => {
    expect(listSum(est([line("a", 0, true), line("b", 0, true)]))).toEqual({ kind: "noPrice" });
    expect(moneyWholeText(0)).toBe("$0.00"); // what the row said before
  });
  it("С2: priced — the sum, whole dollars on the overview", () => {
    const r = listSum(est([line("a", 12345)], "draft", 24690));
    expect(r).toEqual({ kind: "sum", cents: 24690 });
    expect(moneyWholeText(24690)).toBe("$247");
  });
  it("С3: some lines priced — the sum of the priced (as the estimate's card)", () => {
    expect(listSum(est([line("a", 500), line("b", 0, true)], "draft", 1000))).toEqual({ kind: "sum", cents: 1000 });
  });
});
