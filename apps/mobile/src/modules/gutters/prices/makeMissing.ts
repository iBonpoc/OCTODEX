/**
 * The items a price list is missing, made with their group's supplier (spec 51 §14 С4, #3321) — the one way for «Цены и прайс» and for a
 * measurement's «Нет цены» (#4373). The parts and the sample prices are `missingItems`'; here only the supplier a new item takes.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB } from "@/data/types";
import type { DictKey } from "@/i18n";
import { priceGroupOf } from "@/data/priceGroup";
import { supplierOf } from "@/features/suppliers";
import { catalogUnitPrice } from "@/features/estimateDoc";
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
    return peer ? { ...plain, supplierId: s.id, vendor: s.name } : withItemSupplier(plain, s);
  });
}

/** #4364 (the founder 13.12: «нажал «Создать позиции» и непонятно, что произошло»): what a «Создать» made — how many took the supplier's
 *  cost (the founder's price list, #4178) and how many a sample price to set */
export function madeSummary(items: readonly Pick<CatalogItem, "placeholder">[]): { n: number; priced: number; sample: number } {
  const sample = items.filter((it) => it.placeholder).length;
  return { n: items.length, priced: items.length - sample, sample };
}

/** #4364: the items with a sample price behind the screen's rows, once each, in the rows' order */
export function sampleItems(rows: readonly { part: PartQty }[], found: (p: PartQty) => CatalogItem | undefined): CatalogItem[] {
  const out = new Map<string, CatalogItem>();
  for (const { part } of rows) {
    const it = found(part);
    if (it?.placeholder && !out.has(it.id)) out.set(it.id, it);
  }
  return [...out.values()];
}

/** #4364: the sample prices a person accepted before #5428 (module settings `samplesOk`; nothing adds to it now): the company's own */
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
 * #5428 (the founder 25.12: «все цены обязательны к заполнению»): a price the app wrote itself (`placeholder`) is an example, not
 * the company's — no sum takes it. The ones the person accepted before (`samplesOk`) are the company's: the list as it is priced.
 * Nothing kept — the same array. A kept material keeps its price to the cent and its cost stays unknown, as before (#5146: a
 * sample's cost was made up).
 */
export function ownCatalog<T extends readonly CatalogItem[]>(catalog: T, raw: unknown): T {
  const kept = samplesKept(raw);
  if (!kept.size) return catalog;
  return catalog.map((it) => (it.placeholder && kept.has(it.id)
    ? { ...it, placeholder: false, ...(it.kind === "material" ? { priceCents: catalogUnitPrice(it), costCents: undefined } : {}) }
    : it)) as readonly CatalogItem[] as T;
}

/** #5428: an item of this module whose price is still an example (ModuleDef.examplePrice) */
export const exampleItem = (it: Pick<CatalogItem, "id" | "placeholder" | "attributes">, raw: unknown): boolean =>
  !!it.placeholder && !!(it.attributes?.part || it.attributes?.work) && !samplesKept(raw).has(it.id);

/** #5428, #5457 (the founder's own numbers, shown only as «Для примера»): by the part, else by the work; cents a unit */
const EXAMPLE_CENTS: Readonly<Record<string, number>> = { rain_chain: 4000, ds_strap: 200, splash_guard: 1200, corner_cut: 2000, guard_install: 200 };

export const itemExample = (it: Pick<CatalogItem, "attributes">): number | undefined => EXAMPLE_CENTS[it.attributes?.part ?? it.attributes?.work ?? ""];
