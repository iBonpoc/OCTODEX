/**
 * The items a price list is missing, made with their group's supplier (spec 51 §14 С4, #3321) — the one way for «Цены и прайс» and for a
 * measurement's «Нет цены» (#4373). The parts and the sample prices are `missingItems`'; here only the supplier a new item takes.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB } from "@/data/types";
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

/** С4: the supplier's link and name (its tax is not copied: the item's price as made); an archived or gone supplier — none */
export function withSuppliers(db: DB, items: readonly CatalogItem[]): CatalogItem[] {
  return items.map((it) => {
    if (!it.supplierId) return it;
    const s = supplierOf(db, it.supplierId);
    const { supplierId: _gone, ...plain } = it;
    return s?.active ? withItemSupplier(plain, s) : plain;
  });
}
