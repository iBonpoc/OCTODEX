/**
 * #4134: an estimate with lines without a price — the banner's count, «Без цены» / the sum + «без цены: N» in the total.
 * The count is the send check's (`sendIssues`, П23.9): quantity 0 and empty lines never count. Sums stay the engine's (rule 8).
 */
import { describe, expect, it } from "vitest";
import type { EstimateDoc } from "../src/data/types";
import { estimateNoPrice, totalShown } from "../src/features/estimate/noPrice";

const src = (x: Record<string, unknown>) => ({ module: "gutters", key: `k.${Math.random()}`, ...x });
const line = (id: string, x: Record<string, unknown> = {}) => ({ id, group: "material", name: id, quantity: "10", unit: "ft", unitPriceCents: 500, ...x });
const noPrice = (id: string, x: Record<string, unknown> = {}) => line(id, { unitPriceCents: 0, source: src({ noPrice: true }), ...x });
const doc = (...options: Array<Array<ReturnType<typeof line>>>) => ({ options: options.map((lines, i) => ({ id: `o${i}`, name: "", lines })) }) as unknown as EstimateDoc;

describe("unit:estimateNoPrice — an estimate without prices (#4134)", () => {
  it("С1: no line has a price — every counted line is without one, the total says «Без цены»", () => {
    const d = doc([noPrice("a"), noPrice("b"), noPrice("c")]);
    const n = estimateNoPrice(d);
    expect(n).toEqual({ all: 3, lines: 3, noPrice: 3 });
    expect(totalShown({ totalCents: 0, noPrice: n.noPrice, lines: n.lines })).toEqual({ kind: "noPrice" });
  });
  it("С2: some lines without a price — the engine's total and how many are not in it", () => {
    const n = estimateNoPrice(doc([line("a"), noPrice("b"), line("c")]));
    expect(n).toEqual({ all: 1, lines: 3, noPrice: 1 });
    expect(totalShown({ totalCents: 13800, noPrice: n.noPrice, lines: n.lines })).toEqual({ kind: "sum", cents: 13800, noPrice: 1 });
  });
  it("С3: all priced — the sum alone, nothing to warn about", () => {
    const n = estimateNoPrice(doc([line("a"), line("b")]));
    expect(n).toEqual({ all: 0, lines: 2, noPrice: 0 });
    expect(totalShown({ totalCents: 10000, noPrice: 0, lines: 2 })).toEqual({ kind: "sum", cents: 10000, noPrice: 0 });
  });
  it("quantity 0 is how a part is left out: never counted (П23.9)", () => {
    const n = estimateNoPrice(doc([line("a"), noPrice("z", { quantity: "0" })]));
    expect(n).toEqual({ all: 0, lines: 1, noPrice: 0 });
  });
  it("a $0 line typed by hand is not «без цены»: only a module's mark is", () => {
    expect(estimateNoPrice(doc([line("free", { unitPriceCents: 0 })])).noPrice).toBe(0);
  });
  it("a line that got its price is no longer without one", () => {
    expect(estimateNoPrice(doc([noPrice("b", { unitPriceCents: 900 })])).noPrice).toBe(0);
  });
  it("the banner counts every option; the total — the shown one", () => {
    const d = doc([line("a")], [noPrice("b"), noPrice("c")]);
    expect(estimateNoPrice(d, "o0")).toEqual({ all: 2, lines: 1, noPrice: 0 });
    expect(estimateNoPrice(d, "o1")).toEqual({ all: 2, lines: 2, noPrice: 2 });
  });
  it("no counted line at all — the sum, never «Без цены» for an empty estimate", () => {
    expect(totalShown({ totalCents: 0, noPrice: 0, lines: 0 })).toEqual({ kind: "sum", cents: 0, noPrice: 0 });
  });
});
