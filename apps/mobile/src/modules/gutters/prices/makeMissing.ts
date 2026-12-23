/**
 * The items a price list is missing, made with their group's supplier (spec 51 §14 С4, #3321) — the one way for «Цены и прайс» and for a
 * measurement's «Нет цены» (#4373). The parts and the sample prices are `missingItems`'; here only the supplier a new item takes.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB } from "@/data/types";
import type { DictKey } from "@/i18n";
import { priceGroupOf } from "@/data/priceGroup";
import { supplierOf } from "@/features/suppliers";
import { groupItems, groupOf, groupSupplier, readSuppliers, withItemSupplier } from "./suppliers";

/** the supplier a new item of this part takes: the module's choice for its group, else the one all the group's items have */
export function supplierForParts(raw: unknown, catalog: readonly CatalogItem[]): (p: PartQty) => string | undefined {
  const chosen = readSuppliers(raw);
  const items = groupItems(catalog);
  return (p) => {
    const g = groupOf(p.section);
    return g ? groupSupplier(items.get(g) ?? [], chosen[g]) : undefined;
  };
}

/**
 * С4: the group's supplier; an archived or gone one — none. The item is made at a final price (the founder's price list, #4178, or a sample),
 * so the supplier's tax is taken as already in its cost: the client's price stays as made (#5157 — the server would add the tax on top). A new
 * colour of a part that is there shares its price: it takes the supplier of that part — another one's tax would move the price of both.
 */
export function withSuppliers(db: DB, items: readonly CatalogItem[]): CatalogItem[] {
  return items.map((it) => {
    const { supplierId: _gone, ...plain } = it;
    const g = priceGroupOf(it);
    const peer = g ? db.catalog.find((c) => c.id !== it.id && priceGroupOf(c) === g) : undefined;
    const s = supplierOf(db, peer ? peer.supplierId : it.supplierId);
    if (!s?.active) return plain;
    return peer ? { ...plain, supplierId: s.id, vendor: s.name } : withItemSupplier(plain, s, "withTax");
  });
}

/** #4364 (the founder 13.12: «нажал «Создать позиции» и непонятно, что произошло»): what a «Создать» made — how many took the supplier's
 *  cost (the founder's price list, #4178) and how many a sample price to set */
export function madeSummary(items: readonly Pick<CatalogItem, "placeholder">[]): { n: number; priced: number; sample: number } {
  const sample = items.filter((it) => it.placeholder).length;
  return { n: items.length, priced: items.length - sample, sample };
}

/** #4364: the items with a sample price behind the screen's rows, once each, in the rows' order — «Поставить цены» opens the first */
export function sampleItems(rows: readonly { part: PartQty }[], found: (p: PartQty) => CatalogItem | undefined): CatalogItem[] {
  const out = new Map<string, CatalogItem>();
  for (const { part } of rows) {
    const it = found(part);
    if (it?.placeholder && !out.has(it.id)) out.set(it.id, it);
  }
  return [...out.values()];
}

/** #4364: «Всё верно» on the sample prices — the ids kept as they are (module settings `samplesOk`); a new sample asks again */
export function samplesKept(raw: unknown): ReadonlySet<string> {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>).samplesOk : undefined;
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
}

/** #4364: the toast of a «Создать позиции» — how many, which prices, and where they are now (DS §13.2: «сказать, куда они делись»);
 *  offline the same count, «отправится, когда будет сеть» (rule 6) */
export function madeText(t: (key: DictKey, params?: Record<string, string | number>) => string, s: { n: number; priced: number; sample: number }, where: "list" | "prices", online: boolean): string {
  if (!online) return t("mod.gutters.pr.madeOffline", { n: s.n });
  const at = t(where === "list" ? "mod.gutters.pr.madeBelow" : "mod.gutters.pr.madeInPrices");
  return !s.sample ? t("mod.gutters.pr.madePriced", { n: s.n, where: at }) : !s.priced ? t("mod.gutters.pr.madeSample", { n: s.n, where: at }) : t("mod.gutters.pr.madeMix", { n: s.n, where: at, k: s.priced, m: s.sample });
}

/**
 * #4934 п.10 (crm-review #4925): after «Поставить цены» on the measurement the price sheet opens by itself, one by one, over what is left
 * to price — the toast says so, but only when it truly opens: something was made at a sample, or the drawing already had items to price.
 * All made at the supplier's price and nothing else to price — no sheet, the toast says nothing of it.
 */
export function seriesAfterMake(made: { sample: number }, toPriceBefore: number): boolean {
  return made.sample > 0 || toPriceBefore > 0;
}

/** #4766: the price sheet open on an item — `series`: opened by «Поставить цены» of the samples' banner (it goes through them) */
export type QuickAt = { id: string; series: boolean };

/** #4766 (director's review of #4770 №1): the next of a series — an item: its sheet, still the series; a kit: no sheet, the series ends
 *  (its own editor), so a row opened later is never taken for one of the series */
export function seriesNext(n: Pick<CatalogItem, "id" | "kind">): { at: QuickAt | null; route?: string } {
  return n.kind === "kit" ? { at: null, route: `/catalog/${n.id}` } : { at: { id: n.id, series: true } };
}

/** #4766: «Сохранить» on an untouched sample in the series — the module settings with these ids kept (`samplesOk`, as «Всё верно») */
export function withSamplesKept(raw: unknown, ids: readonly string[]): Record<string, unknown> {
  const base = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { ...base, samplesOk: [...new Set([...samplesKept(raw), ...ids])] };
}
