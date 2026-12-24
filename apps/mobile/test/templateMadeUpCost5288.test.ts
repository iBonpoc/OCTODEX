/**
 * #5288: «Сохранить как шаблон» from a SENT estimate — migrations 20261226180000 / 190000 cleared the drafts and the templates, a sent
 * estimate keeps its made-up cost (never rewritten): the template must not take it, a cost a person typed goes along.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { DEFAULT_TAX, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate } from "../src/data/types";
import { fromTemplate, splitCosts, templateOfEstimate } from "../src/features/estimateTemplate";
import gutters from "../src/modules/gutters/module";
import { matchKey, materialRows, missingItems, testPriceCents } from "../src/modules/gutters/prices";
import { registerModule } from "../src/modules/registry";

registerModule(gutters);

const C = "11111111-1111-4111-8111-111111111111";
const rows = materialRows({});
const TAX = 1000;
// the price list as migration 20261226180000 leaves it: samples of the module with no cost, the supplier's tax stays
const catalog: CatalogItem[] = missingItems(C, rows, [], (p: PartQty) => `${p.attrs.part ?? p.key}`).map((it) => ({ ...it, placeholder: true, costCents: undefined, vendorTaxBps: TAX }));
const paid = catalog.flatMap((it) => {
  const part = rows.find((r) => matchKey(r.part) === r.key && it.name === `${r.part.attrs.part ?? r.part.key}` && r.part.unit === it.unit)?.part;
  const sample = part ? testPriceCents(part) : 0;
  return part && sample > 0 ? [{ it, part, sample }] : [];
});
const line = (x: (typeof paid)[number], id: string, unitCostCents: number, source = true): CustomLine =>
  ({ id, name: x.it.name, group: "material", quantity: "2", unit: x.it.unit, unitPriceCents: 1234, unitCostCents, catalogItemId: x.it.id, ...(source ? { source: { module: "gutters", key: x.part.key, section: x.part.section } } : {}) }) as CustomLine;
const sent = (lines: CustomLine[]): Estimate =>
  ({ id: "e1", status: "sent", customerId: "c1", title: "T", doc: { options: [{ id: "o1", name: "O", lines }], settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } } } }) as unknown as Estimate;
const db = (over: Partial<DB> = {}) => ({ catalog, customers: [{ id: "c1" }], ...over }) as unknown as DB;
const saved = (lines: CustomLine[], d = db()) => templateOfEstimate(d, sent(lines), "Tpl")!.doc.options[0]!.lines;
const costs = (lines: CustomLine[], d = db()) => saved(lines, d).map((l) => l.unitCostCents);

describe("#5288 шаблон из отправленной сметы", () => {
  it("С1: выдуманная себестоимость образца в шаблон не идёт, цена та же — с налогом поставщика и без него", () => {
    expect(paid.length).toBeGreaterThan(5);
    const withTax = paid.map((x, i) => line(x, `a${i}`, Math.round((x.sample * (10000 + TAX)) / 10000)));
    const plain = paid.map((x, i) => line(x, `b${i}`, x.sample));
    for (const ls of [withTax, plain]) {
      expect(costs(ls)).toEqual(ls.map(() => undefined));
      expect(saved(ls).map((l) => l.unitPriceCents)).toEqual(ls.map(() => 1234));
    }
  });
  it("С1: строка пришла из старого шаблона и не помнит раздел замера — тот же ответ по самой детали", () => {
    const ls = paid.map((x, i) => line(x, `a${i}`, x.sample, false));
    expect(costs(ls)).toEqual(ls.map(() => undefined));
  });
  it("С1: новая смета из такого шаблона, когда позиции в прайсе уже нет, — «нет себестоимости»", () => {
    const { doc, costs: side } = splitCosts(templateOfEstimate(db(), sent([line(paid[0]!, "a", paid[0]!.sample)]), "Tpl")!.doc);
    expect(fromTemplate(doc, [], side, true).doc.options[0]!.lines[0]!.unitCostCents).toBeUndefined();
  });
  it("С2: вписанная сумма в шаблоне остаётся — у образца, у своей позиции и у строки без позиции", () => {
    const x = paid[0]!;
    expect(costs([line(x, "a", 444), line(x, "b", 0)])).toEqual([444, 0]);
    const own = db({ catalog: catalog.map((c) => (c.id === x.it.id ? { ...c, placeholder: false, costCents: x.sample, vendorTaxBps: 0 } : c)) });
    expect(costs([line(x, "a", x.sample)], own)).toEqual([x.sample]);
    const { catalogItemId: _i, ...free } = line(x, "a", x.sample);
    expect(costs([free as CustomLine])).toEqual([x.sample]);
  });
  it("сама смета не меняется; кому себестоимость не видна — её в шаблоне нет", () => {
    const e = sent([line(paid[0]!, "a", paid[0]!.sample), line(paid[1]!, "b", 444)]);
    const before = JSON.stringify(e);
    templateOfEstimate(db(), e, "Tpl");
    expect(JSON.stringify(e)).toBe(before);
    expect(costs(e.doc!.options[0]!.lines as CustomLine[], db({ costsVisible: false }))).toEqual([undefined, undefined]);
  });
  it("клиент без налога: налог в шаблон не переносится (как раньше)", () => {
    const d = db({ customers: [{ id: "c1", taxExempt: true }] as never });
    const e = sent([line(paid[0]!, "a", 444)]);
    e.doc!.settings = { ...e.doc!.settings, tax: { ...DEFAULT_TAX, rateBps: 1 } };
    expect(templateOfEstimate(d, e, "Tpl")!.doc.settings.tax).toEqual(DEFAULT_TAX);
  });
});
