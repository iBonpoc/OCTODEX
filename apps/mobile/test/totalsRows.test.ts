import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, computeAllOptional, computeCustomOption, type CustomLine, type CustomSettings } from "@octo/estimating-engine";
import { allOptionalFor, totalsRows } from "@/features/estimate/totalsRows";
import { exemptDoc } from "@/features/estimateDoc";
import { signedText } from "@/i18n/translate";

describe("signedText", () => {
  it("signedText keeps a formatted percent's decimals, and a number as before", () => {
    expect(signedText("-20.0")).toBe("−20.0");
    expect(signedText(-218.2)).toBe("−218.2");
    expect(signedText(5)).toBe("5");
    expect(signedText(-0)).toBe("0");
  });
});

// «Итого ˅» (DS §8.9, #1362): the rows, from the engine's totals only
const L = (id: string, cents: number, over: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "service", quantity: "1", unit: "ea", unitPriceCents: cents, ...over });
const S = (over: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" }, ...over });
const opt = (lines: CustomLine[]) => ({ id: "o", name: "Good", lines });
const keys = (r: { key: string }[]) => r.map((x) => x.key);

describe("totalsRows", () => {
  it("a plain estimate: subtotal and total only; no add-ons — no «если включит»", () => {
    const o = opt([L("a", 10000, { unitCostCents: 4000 })]);
    const r = totalsRows({ totals: computeCustomOption(o, S()), allOptional: computeAllOptional(o, S()) });
    expect(keys(r)).toEqual(["subtotal", "total"]);
  });
  it("discount, tax, deposit and add-ons: each its row; «если включит» = the engine's total with them in", () => {
    const o = opt([L("a", 100000), L("b", 50000, { optional: true })]);
    const s = S({ discount: { kind: "pct", value: "0.1" }, tax: { enabled: true, rateBps: 1025, groups: { service: true, labor: true, material: true } }, deposit: { kind: "pct", bps: 1000 } });
    const all = computeAllOptional(o, s);
    const r = totalsRows({ totals: computeCustomOption(o, s), allOptional: all });
    expect(keys(r)).toEqual(["subtotal", "discount", "tax", "total", "deposit", "ifAll"]);
    expect(r.find((x) => x.key === "ifAll")!.cents).toBe(all!.total);
    expect(r.find((x) => x.key === "ifAll")!.cents).toBe(148838);
  });
});

describe("the editor's wiring (review of #1362, К1)", () => {
  const taxOn = S({ tax: { enabled: true, rateBps: 1025, groups: { service: true, labor: true, material: true } } });
  const o = opt([L("a", 100000), L("b", 50000, { optional: true })]);
  it("a tax-exempt client: $Y has no tax, like the total above it (the screen passes the counted settings)", () => {
    const doc = { options: [o], settings: taxOn };
    const counted = exemptDoc(doc, true);
    expect(allOptionalFor(counted, o, false)!.total).toBe(150000);
    expect(allOptionalFor(counted, o, false)!.tax).toBe(0);
    // not exempt: with the tax
    expect(allOptionalFor(exemptDoc(doc, false), o, false)!.total).toBe(165375);
  });
  it("a signed estimate: no «если включит» (the client has decided)", () => {
    expect(allOptionalFor({ settings: S() }, o, true)).toBeNull();
  });
  it("«если включит» equal to the total (a $0 add-on adds nothing): no row", () => {
    const t = computeCustomOption(opt([L("a", 1000)]), S());
    expect(totalsRows({ totals: t, allOptional: t }).map((r) => r.key)).toEqual(["subtotal", "total"]);
  });
});

describe("review of #1380 (director, К1): through the screen's own path", () => {
  it("an add-on with a price and quantity 0: no «если включит» row (the sum does not change)", () => {
    const o = opt([L("a", 100000), L("b", 25000, { optional: true, quantity: "0" })]);
    const settings = S();
    const rows = totalsRows({ totals: computeCustomOption(o, settings), allOptional: allOptionalFor({ settings }, o, false) });
    expect(rows.map((r) => r.key)).toEqual(["subtotal", "total"]);
  });
  it("a priced add-on flagged hidden: the client sees it, so «если включит» counts it", () => {
    const o = opt([L("a", 100000), L("b", 30000, { optional: true, clientVisible: false })]);
    const settings = S();
    const rows = totalsRows({ totals: computeCustomOption(o, settings), allOptional: allOptionalFor({ settings }, o, false) });
    expect(rows.find((r) => r.key === "ifAll")?.cents).toBe(130000);
  });
});
