/**
 * unit:companySalesTax — #5154 (founder 24.12: no tax line by default, one setting of the company turns it on). The setting is
 * companies.estimate_settings.sales_tax { enabled, rate_ppm }; a new estimate and a copy into a new one take the tax from it, on the
 * whole amount; a saved estimate counts as it was written, to the cent, whatever the setting. The money is the engine's.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_TAX, taxRatePpm, type CustomLine } from "@octo/estimating-engine";
import { companyFromDb, companyToDb } from "../src/cloud/companyMap";
import { copyOfRejectedEstimate } from "../src/data/rejectedEstimateCopy";
import { exemptDoc, newDoc, optionTotals } from "../src/features/estimateDoc";
import { fromTemplate, templateForEdit } from "../src/features/estimateTemplate";
import { companyTax, salesTaxDiffers, salesTaxForSave, salesTaxOf } from "../src/features/estimateTax";
import type { EstimateDoc } from "../src/data/types";

const row = (sales_tax?: unknown) => ({ id: "co-1", name: "Co", estimate_settings: { valid_days: 15, ...(sales_tax === undefined ? {} : { sales_tax }) } });
const read = (v?: unknown) => companyFromDb(row(v), undefined, [], []);
const L = (id: string, group: CustomLine["group"], cents: number): CustomLine => ({ id, name: id, group, quantity: "1", unit: "ea", unitPriceCents: cents });
const lines = () => [L("m", "material", 10000), L("w", "labor", 20000), L("s", "service", 3333)];
const withLines = (d: EstimateDoc): EstimateDoc => ({ ...d, options: [{ ...d.options[0]!, lines: lines() }] });
const totals = (d: EstimateDoc) => optionTotals(d, d.options[0]!);
const on = { enabled: true, ratePpm: 88750 };

describe("unit:companySalesTax — the setting", () => {
  it("never set, or junk on the server: absent, and the tax is off", () => {
    for (const v of [undefined, null, "yes", [], {}, { enabled: true }, { enabled: true, rate_ppm: 0 }, { enabled: true, rate_ppm: -1 }, { enabled: true, rate_ppm: 1.5 }, { enabled: true, rate_ppm: "95000" }, { enabled: true, rate_ppm: 1_000_001 }]) {
      expect(read(v).estimate.salesTax, JSON.stringify(v)).toBeUndefined();
      expect(companyTax(read(v))).toEqual(DEFAULT_TAX);
    }
    expect(companyTax(undefined)).toEqual(DEFAULT_TAX);
  });
  it("on without a rate is not a setting — nothing is put in for the person (no 10.25 %)", () => {
    expect(salesTaxOf({ enabled: true, ratePpm: 0 })).toBeUndefined();
    expect(companyTax({ estimate: { salesTax: { enabled: true, ratePpm: 0 } } })).toEqual(DEFAULT_TAX);
  });
  it("read and written back; off keeps the rate; the other keys stay", () => {
    const c = read({ enabled: true, rate_ppm: 88750 });
    expect(c.estimate.salesTax).toEqual(on);
    const out = companyToDb({ ...c, estimate: { ...c.estimate, salesTax: { enabled: false, ratePpm: 88750 } } }, { estimate_settings: { other: 1, sales_tax: { enabled: true, rate_ppm: 88750, later: 1 } } }, false, true).estimate_settings;
    expect(out).toMatchObject({ other: 1, valid_days: 15, sales_tax: { enabled: false, rate_ppm: 88750, later: 1 } });
    expect(companyTax(read({ enabled: false, rate_ppm: 88750 })).enabled).toBe(false);
  });
  it("a phone that does not know the setting never wipes another admin's", () => {
    const out = companyToDb(read(), { estimate_settings: { sales_tax: { enabled: true, rate_ppm: 88750 } } }).estimate_settings;
    expect(out).toMatchObject({ sales_tax: { enabled: true, rate_ppm: 88750 } });
    expect("sales_tax" in companyToDb(read(), {}, false, true).estimate_settings).toBe(false);
  });
  it("a phone with an old copy that saves something else (an older op has no flag either): another admin's «off» stays", () => {
    const stored = { estimate_settings: { sales_tax: { enabled: false, rate_ppm: 95000 } } };
    for (const flag of [false, undefined]) expect(companyToDb(read({ enabled: true, rate_ppm: 88750 }), stored, false, flag).estimate_settings).toMatchObject(stored.estimate_settings);
  });
  it("changed or not: by the values, not by the object", () => {
    expect(salesTaxDiffers(on, { ...on })).toBe(false);
    expect(salesTaxDiffers(undefined, undefined)).toBe(false);
    for (const x of [undefined, { ...on, enabled: false }, { ...on, ratePpm: 1 }]) expect(salesTaxDiffers(on, x)).toBe(true);
  });
});

describe("unit:companySalesTax — a new estimate", () => {
  it("the setting off or absent: no tax, as today", () => {
    expect(newDoc(1000)).toMatchObject({ settings: { tax: DEFAULT_TAX } });
    expect(totals(withLines(newDoc(1000, companyTax(read()))))).toMatchObject({ tax: 0, total: 33333 });
  });
  it("on: the company's rate on the whole amount — 8.875 % of $333.33 = $29.58", () => {
    const d = withLines(newDoc(1000, companyTax(read({ enabled: true, rate_ppm: 88750 }))));
    expect(d.settings.tax.groups).toEqual({ service: true, labor: true, material: true });
    expect(taxRatePpm(d.settings.tax)).toBe(88750);
    expect(totals(d)).toMatchObject({ tax: 2958, total: 36291 });
  });
  it("the tax is counted after the discount: $333.33 − $33.33 = $300.00, 8.875 % of it = $26.63", () => {
    const d = withLines(newDoc(1000, companyTax({ estimate: { salesTax: on } })));
    expect(totals({ ...d, settings: { ...d.settings, discount: { kind: "fixed", cents: 3333 } } })).toMatchObject({ tax: 2663, total: 32663 });
  });
  it("a tax-exempt client: none, whatever the setting", () => {
    expect(totals(exemptDoc(withLines(newDoc(1000, companyTax({ estimate: { salesTax: on } }))), true))).toMatchObject({ tax: 0, total: 33333 });
  });
  it("from a template: the company's tax, never the template's", () => {
    const tpl = withLines({ ...newDoc(), settings: { ...newDoc().settings, tax: { ...DEFAULT_TAX, enabled: true, rateBps: 500, ratePpm: 50000 } } });
    expect(totals(fromTemplate(tpl, [], {}, false).doc).tax).toBe(0);
    expect(totals(fromTemplate(tpl, [], {}, false, false, [], companyTax({ estimate: { salesTax: on } })).doc).tax).toBe(2958);
  });
  it("two estimates never share one tax object", () => {
    const tax = companyTax(undefined);
    tax.groups.material = false;
    expect(DEFAULT_TAX.groups.material).toBe(true);
    expect(newDoc(1000, DEFAULT_TAX).settings.tax.groups).not.toBe(DEFAULT_TAX.groups);
    const given = companyTax({ estimate: { salesTax: on } });
    const tpl = withLines(newDoc());
    const made = [newDoc(1000, given), fromTemplate(tpl, [], {}, false, false, [], given).doc, copyOfRejectedEstimate({ title: "T", customerId: "c", propertyId: "p", doc: tpl }, () => crypto.randomUUID(), given).doc];
    made.forEach((d) => (d.settings.tax.groups.labor = false));
    expect(given.groups.labor).toBe(true);
  });
});

describe("unit:companySalesTax — an estimate already saved", () => {
  const old = withLines({ ...newDoc(), settings: { ...newDoc().settings, tax: { enabled: true, rateBps: 950, groups: { service: false, labor: false, material: true } } } });
  const edit = { title: "T", customerId: "c", propertyId: "p", doc: old };
  let n = 0;
  const id = () => `n${++n}`;
  it("a copy into a new one: the company's tax when it is given; the original keeps its own to the cent", () => {
    const before = JSON.stringify(old);
    expect(totals(old)).toMatchObject({ tax: 950, total: 34283 });
    expect(totals(copyOfRejectedEstimate(edit, id, companyTax(undefined)).doc)).toMatchObject({ tax: 0, total: 33333 });
    expect(totals(copyOfRejectedEstimate(edit, id, companyTax({ estimate: { salesTax: on } })).doc)).toMatchObject({ tax: 2958, total: 36291 });
    expect(totals(copyOfRejectedEstimate(edit, id).doc)).toMatchObject({ tax: 950, total: 34283 });
    expect(JSON.stringify(old)).toBe(before);
  });
});

describe("unit:companySalesTax — the editor of a template (#5154)", () => {
  it("a tax an older template kept is neither shown nor counted there; the template itself is not touched", () => {
    const doc = withLines(newDoc(1000, companyTax({ estimate: { salesTax: { enabled: true, ratePpm: 88750 } } })));
    const tpl = { id: "t", name: "T", doc } as unknown as Parameters<typeof templateForEdit>[0];
    expect(totals(templateForEdit(tpl, false))).toMatchObject({ tax: 0, total: 33333 });
    expect(totals(tpl.doc).tax).toBeGreaterThan(0);
  });
});

describe("unit:companySalesTax — a company screen saves the tax only when it was changed there (#5154)", () => {
  const ON = { enabled: true, ratePpm: 88750 };
  const OFF = { enabled: false, ratePpm: 88750 };
  it("opened before another director's change, something else saved: the company's setting of now stays, both ways", () => {
    expect(salesTaxForSave({ validDays: 30, salesTax: ON }, ON, OFF)).toEqual({ validDays: 30, salesTax: OFF });
    expect(salesTaxForSave({ validDays: 30, salesTax: OFF }, OFF, ON)).toEqual({ validDays: 30, salesTax: ON });
    expect(salesTaxForSave<{ validDays: number; salesTax?: typeof ON }>({ validDays: 30 }, undefined, ON)).toEqual({ validDays: 30, salesTax: ON });
    expect(salesTaxForSave({ validDays: 30, salesTax: ON }, ON, undefined)).toEqual({ validDays: 30 });
  });
  it("…so nothing about the tax is sent", () => {
    expect(salesTaxDiffers(OFF, salesTaxForSave<{ salesTax?: typeof ON }>({ salesTax: ON }, ON, OFF).salesTax)).toBe(false);
  });
  it("changed on this screen: the screen's own is saved", () => {
    expect(salesTaxForSave({ salesTax: OFF }, ON, ON)).toEqual({ salesTax: OFF });
    expect(salesTaxForSave({ salesTax: ON }, undefined, undefined)).toEqual({ salesTax: ON });
  });
});
