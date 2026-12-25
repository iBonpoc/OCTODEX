/**
 * unit:estimateTax — the tax in the editor (Р6, #1097): a new estimate has none; on — on the whole amount; an old «by kind»
 * estimate asks «was / will be» before it changes; «%» puts the company's rate (#5154). The money is the engine's.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, taxRatePpm, type CustomLine, type CustomOption } from "@octo/estimating-engine";
import { newDoc, optionTotals } from "../src/features/estimateDoc";
import { estimateSavedAt, isPartialTax, prefillTaxRatePpm, salesTaxSwitched, taxChange, taxOff, taxRowShown, wholeTax } from "../src/features/estimateTax";
import type { EstimateDoc } from "../src/data/types";

const L = (id: string, group: CustomLine["group"], cents: number): CustomLine => ({ id, name: id, group, quantity: "1", unit: "ea", unitPriceCents: cents });
const opt = (): CustomOption => ({ id: "o", name: "Good", lines: [L("m", "material", 10000), L("w", "labor", 20000)] });
const docWith = (tax: Partial<EstimateDoc["settings"]["tax"]>): EstimateDoc => {
  const d = newDoc();
  return { ...d, options: [opt()], settings: { ...d.settings, tax: { ...d.settings.tax, ...tax } } };
};

describe("unit:estimateTax — a new estimate", () => {
  it("has no tax; on — every group, one rate on the whole amount after the discount (no «by kind»)", () => {
    expect(DEFAULT_TAX.enabled).toBe(false);
    const doc = docWith({});
    expect(isPartialTax(doc.settings.tax)).toBe(false);
    const ch = taxChange(doc, { enabled: true, ratePpm: 102500 });
    expect(ch.ask).toBeNull();
    expect(ch.tax).toMatchObject({ enabled: true, groups: { service: true, labor: true, material: true } });
    expect(taxRatePpm(ch.tax)).toBe(102500);
    // 10.25 % of $300.00 = $30.75, once
    const d2 = { ...doc, settings: { ...doc.settings, tax: ch.tax } };
    expect(optionTotals(d2, d2.options[0]!).tax).toBe(3075);
  });
  it("a rate with three decimals keeps them: 8.875 % → 88750 ppm and 888/889 basis points beside it (#1229)", () => {
    const t = wholeTax(DEFAULT_TAX, { enabled: true, ratePpm: 88750 });
    expect(taxRatePpm(t)).toBe(88750);
    expect(t.rateBps).toBe(888);
  });
});

describe("unit:estimateTax — an old estimate with tax only on some kinds", () => {
  const partial = { enabled: true, rateBps: 1000, groups: { service: false, labor: false, material: true } };
  it("is recognised", () => {
    expect(isPartialTax(partial)).toBe(true);
  });
  it("#4416 the switch turns «by kind» off → «Вернуть» brings back the same kinds and the same tax in cents (the engine)", () => {
    const doc = docWith(partial);
    const before = optionTotals(doc, doc.options[0]!);
    expect(before.tax).toBe(1000); // 10 % of the materials only
    const off = taxOff(doc.settings.tax);
    const offDoc = { ...doc, settings: { ...doc.settings, tax: off.tax } };
    expect(optionTotals(offDoc, offDoc.options[0]!).tax).toBe(0);
    expect(off.restore).not.toBeNull();
    const back = { ...doc, settings: { ...doc.settings, tax: off.restore! } };
    expect(back.settings.tax.groups).toEqual(partial.groups);
    expect(optionTotals(back, back.options[0]!).tax).toBe(before.tax);
    expect(optionTotals(back, back.options[0]!).total).toBe(before.total);
  });
  it("#4416 a plain tax (every kind) turns off with no «Вернуть»: on again gives it back as it was, no question", () => {
    const whole = wholeTax(partial, { enabled: true });
    expect(taxOff(whole).restore).toBeNull();
    expect(taxOff(whole).tax).toEqual({ ...whole, enabled: false });
    expect(taxOff({ ...partial, enabled: false }).restore).toBeNull();
  });
  it("turning on / a new rate changes the client's sum: it asks first, with was and will be (the engine's numbers)", () => {
    const doc = docWith(partial);
    const was = optionTotals(doc, doc.options[0]!).total; // 10 % of the materials only: $10.00
    expect(was).toBe(31000);
    const ch = taxChange(doc, {});
    expect(ch.ask).toEqual([{ name: "Good", was: 31000, will: 33000 }]);
    expect(ch.tax.groups).toEqual({ service: true, labor: true, material: true });
  });
  it("nothing changes in the sum → no question; an old estimate with the tax OFF and «only materials» asks when it is turned on", () => {
    const off = docWith({ ...partial, enabled: false });
    expect(taxChange(off, { enabled: false }).ask).toBeNull();
    expect(taxChange(off, { enabled: true }).ask).toEqual([{ name: "Good", was: 30000, will: 33000 }]);
  });
  it("the tax is one for Good / Better / Best: a change that moves only Better is asked about (not only the open option)", () => {
    const base = docWith(partial);
    const good: CustomOption = { id: "g", name: "Good", lines: [] }; // nothing to tax in it: the question would not come from it
    const better: CustomOption = { id: "b", name: "Better", lines: [L("m", "material", 10000), L("w2", "labor", 20000)] };
    const doc = { ...base, options: [good, better] };
    expect(taxChange(doc, {}).ask).toEqual([{ name: "Better", was: 31000, will: 33000 }]);
    // with only the empty option nothing moves: no question
    expect(taxChange({ ...base, options: [good] }, {}).ask).toBeNull();
  });
  it("«Не менять» is simply not applying: the document is as it was (the settings object is not touched)", () => {
    const doc = docWith(partial);
    const before = JSON.stringify(doc.settings);
    taxChange(doc, {});
    expect(JSON.stringify(doc.settings)).toBe(before);
  });
});

describe("unit:estimateTax — «the last estimate» is the last SAVED, not the last touched", () => {
  it("the document's own save mark wins; then the send time; updated_at is the last resort", () => {
    expect(estimateSavedAt({ savedAt: "2026-11-01T10:00:00Z" }, "2026-11-03T00:00:00Z", "2026-11-12T00:00:00Z")).toBe("2026-11-01T10:00:00Z");
    expect(estimateSavedAt({}, "2026-11-03T00:00:00Z", "2026-11-12T00:00:00Z")).toBe("2026-11-03T00:00:00Z");
    expect(estimateSavedAt(null, undefined, "2026-11-12T00:00:00Z")).toBe("2026-11-12T00:00:00Z");
    expect(estimateSavedAt({ savedAt: 5 }, undefined, undefined)).toBeUndefined();
  });
});

const CO = { estimate: { salesTax: { enabled: true, ratePpm: 88750 } } };
const CO_OFF = { estimate: { salesTax: { enabled: false, ratePpm: 88750 } } };

describe("unit:estimateTax — «%» puts the company's rate at once (#2456, #5154: never one of our own)", () => {
  const off = docWith({ enabled: false }).settings.tax;
  it("no rate in this estimate yet: the company's; a company without the setting — none, never 10.25 %", () => {
    expect(prefillTaxRatePpm(off, CO)).toBe(88750);
    expect(prefillTaxRatePpm(off, undefined)).toBeUndefined();
    expect(prefillTaxRatePpm(off, { estimate: {} })).toBeUndefined();
  });
  it("a rate already there (typed, then «Выкл.», then «%» again): it stays", () => {
    expect(prefillTaxRatePpm(wholeTax(off, { ratePpm: 102500 }), CO)).toBeUndefined();
  });
  it("turned on in an estimate without tax: the company's rate of the whole amount", () => {
    const doc = docWith({});
    expect(optionTotals(doc, doc.options[0]!).tax).toBe(0);
    const { tax, ask } = taxChange(doc, { enabled: true, ratePpm: prefillTaxRatePpm(doc.settings.tax, CO) });
    expect(ask).toBeNull();
    const on = { ...doc, settings: { ...doc.settings, tax } };
    expect(optionTotals(on, on.options[0]!).tax).toBe(2663); // $300.00 × 8.875 % = $26.625
  });
});

describe("unit:estimateTax — taxRowShown (#5154, founder 24.12.2026: no tax line while the company does not charge it)", () => {
  const none = docWith({ enabled: false }).settings.tax;
  it("the company does not charge it, the record has no tax: no row", () => {
    for (const co of [undefined, { estimate: {} }, CO_OFF, { estimate: { salesTax: { enabled: true, ratePpm: 0 } } }]) expect(taxRowShown(co, none)).toBe(false);
  });
  it("the company charges it: the row, also where this record has none", () => {
    expect(taxRowShown(CO, none)).toBe(true);
  });
  it("a record with its own tax keeps the row under any setting: on, or off with its rate (it can be put back)", () => {
    const own = wholeTax(none, { enabled: true, ratePpm: 95000 });
    expect(taxRowShown(CO_OFF, own)).toBe(true);
    expect(taxRowShown(undefined, { ...own, enabled: false })).toBe(true);
    expect(taxRowShown(undefined, { enabled: false, rateBps: 950 })).toBe(true); // an older phone's: basis points only
  });
});

/** #5154: the switch of the company's setting on the settings screen («Компания → Документы → Новые сметы») */
describe("salesTaxSwitched", () => {
  const plain = { validDays: 15 } as { validDays: number; salesTax?: { enabled: boolean; ratePpm: number } };

  it("on without a rate before — no rate of ours (0: to be typed)", () => {
    expect(salesTaxSwitched(plain, undefined, true).salesTax).toEqual({ enabled: true, ratePpm: 0 });
  });
  it("on and off without typing — the draft is as if untouched (no object made)", () => {
    const off = salesTaxSwitched(salesTaxSwitched(plain, undefined, true), undefined, false);
    expect(off).toEqual(plain);
    expect("salesTax" in off).toBe(false);
  });
  it("off keeps the rate; on again brings it back", () => {
    const on = { ...plain, salesTax: { enabled: true, ratePpm: 88750 } };
    const off = salesTaxSwitched(on, on.salesTax, false);
    expect(off.salesTax).toEqual({ enabled: false, ratePpm: 88750 });
    expect(salesTaxSwitched(off, on.salesTax, true).salesTax).toEqual({ enabled: true, ratePpm: 88750 });
  });
  it("the field emptied, then off — the saved rate stays", () => {
    const emptied = { ...plain, salesTax: { enabled: true, ratePpm: 0 } };
    expect(salesTaxSwitched(emptied, { enabled: true, ratePpm: 88750 }, false).salesTax).toEqual({ enabled: false, ratePpm: 88750 });
  });
});
