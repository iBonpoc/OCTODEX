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
import { fromTemplate } from "../src/features/estimateTemplate";
import { companyTax, salesTaxOf } from "../src/features/estimateTax";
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
    const out = companyToDb({ ...c, estimate: { ...c.estimate, salesTax: { enabled: false, ratePpm: 88750 } } }, { estimate_settings: { other: 1, sales_tax: { enabled: true, rate_ppm: 88750 } } }).estimate_settings;
    expect(out).toMatchObject({ other: 1, valid_days: 15, sales_tax: { enabled: false, rate_ppm: 88750 } });
    expect(companyTax(read({ enabled: false, rate_ppm: 88750 })).enabled).toBe(false);
  });
  it("a phone that does not know the setting never wipes another admin's", () => {
    const out = companyToDb(read(), { estimate_settings: { sales_tax: { enabled: true, rate_ppm: 88750 } } }).estimate_settings;
    expect(out).toMatchObject({ sales_tax: { enabled: true, rate_ppm: 88750 } });
    expect("sales_tax" in companyToDb(read(), {}).estimate_settings).toBe(false);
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
