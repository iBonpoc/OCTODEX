/**
 * #4133 (found taking #3459 apart, 10.12; crm-reviewer: «блокирует»): the measurement card said «Итого по замеру $310.58 · по прайсу
 * компании» while the estimate from the same parts came out $0.00 — the card took sample rates for a part with no item in the list.
 * The card's total is now the estimate's: the same lines (`linesFromParts`), summed by the engine (rule 8); a part with no price is not
 * in the sum, it is counted beside it.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { computeCustomOption, computeGutterParts, DEFAULT_TAX } from "@octo/estimating-engine";
import { linesFromParts, measurementTotal } from "../src/modules/gutters/estimate";
import { laborRows, matchAttrs, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
const CARD_TOTAL = measurementTotal; // what the card shows (view/ViewScreen.tsx)

const C = "00000000-0000-4000-8000-000000000001";
const name = () => "n";
const parts = computeGutterParts(sampleJob({})).parts;
// the estimate's own sum, as the estimate counts it (the engine's option, tax off): the subtotal of its lines
const estimateSum = (catalog: Parameters<typeof linesFromParts>[1]) =>
  computeCustomOption({ id: "o", name: "", lines: linesFromParts(parts, catalog, name, () => "u") }, { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } }).subtotal;
const noPriceN = (catalog: Parameters<typeof linesFromParts>[1]) => linesFromParts(parts, catalog, name, () => "u").filter((l) => l.source?.noPrice).length;

describe("the measurement card's total = the estimate's from the same parts (#4133)", () => {
  it("an empty price list: $0.00, as the estimate — never sample rates; every line counted as «no price»", () => {
    const r = CARD_TOTAL(parts, []);
    expect(r.totalCents).toBe(estimateSum([]));
    expect(r.totalCents).toBe(0);
    expect(r.noPrice).toBe(noPriceN([]));
    expect(r.noPrice).toBeGreaterThan(0);
  });
  it("every part in the list at a real price: the same sum as the estimate, nothing without a price", () => {
    const real = missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234 } : {}) }));
    const r = CARD_TOTAL(parts, real);
    expect(r.totalCents).toBe(estimateSum(real));
    expect(r.totalCents).toBeGreaterThan(0);
    expect(r.noPrice).toBe(0);
  });
  it("some parts priced, some not: only the priced ones in the sum, the rest counted", () => {
    const some = missingItems(C, [...materialRows({}), ...laborRows()], [], name).slice(0, 2).map((it) => ({ ...it, placeholder: false, priceCents: 500, ...(it.kind === "material" ? { costCents: 500 } : {}) }));
    const r = CARD_TOTAL(parts, some);
    expect(r.totalCents).toBe(estimateSum(some));
    expect(r.noPrice).toBe(noPriceN(some));
    expect(r.noPrice).toBeGreaterThan(0);
  });
  it("sample items made by «Создать позиции сразу» ($0 placeholders): the estimate says «нет цены», so does the card", () => {
    const made = missingItems(C, [...materialRows({}), ...laborRows()], [], name);
    const r = CARD_TOTAL(parts, made);
    expect(r.totalCents).toBe(estimateSum(made));
    expect(r.noPrice).toBe(noPriceN(made));
  });
  it("in cents: one gutter part at $10.00 + 10.25 % + 10 % a foot (catalogUnitPrice) — its billed feet × $12.13, nothing else", () => {
    const g = parts.find((p) => p.key.startsWith("gutter."))!;
    const it = { id: "g", kind: "material" as const, name: "G", unit: "ft", priceCents: 0, costCents: 1000, vendorTaxBps: 1025, markupBps: 1000, attributes: matchAttrs(g) };
    const [line] = linesFromParts([g], [it], name, () => "u");
    expect(measurementTotal([g], [it])).toEqual({ totalCents: Math.round(Number(line!.quantity) * 1213), noPrice: 0, lines: 1 });
  });
});
