/**
 * «Кто что поставляет» (docs/specs/51-gutters-estimate-purchase-docs.md §14, #3321). Pure.
 *
 * The founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем». The core already makes one purchase
 * order per supplier (features/purchaseOrders.ts `draftsForJob`: the item's variant supplier, else the item's). What the module
 * adds: one choice per GROUP of parts, written into `supplierId` of the company's items of that group — the item stays the one
 * truth for the order (§14.2 №3). The module's settings keep the choice only so the items made later get it (§14.3, С4); the
 * owner and the admin write those settings (server: module_save_settings), the office writes the items only.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, ID, Supplier } from "@/data/types";
import { pickSupplier } from "@/features/suppliers";
import { findPriced, priceFromOtherDegree, type PriceRow } from "../prices";

/** the groups in the order the estimate shows its sections; labor has no supplier (§14.3) */
export const SUPPLIER_GROUPS = ["gutter", "downspouts", "corners_caps", "fasteners", "guards", "consumables", "adapters"] as const;
export type SupplierGroup = (typeof SUPPLIER_GROUPS)[number];

/** the group of an engine section: the downspout's bottom goes with the adapters («Переходники и низ»), labor with none */
export function groupOf(section: PartQty["section"] | string): SupplierGroup | null {
  if (section === "ds_bottom") return "adapters";
  return (SUPPLIER_GROUPS as readonly string[]).includes(section) ? (section as SupplierGroup) : null;
}

/** the module settings' choice: { group: supplierId }; anything else read as nothing (old or broken settings) */
export function readSuppliers(raw: unknown): Partial<Record<SupplierGroup, ID>> {
  const s = (raw as { suppliers?: unknown } | undefined)?.suppliers;
  if (!s || typeof s !== "object") return {};
  const out: Partial<Record<SupplierGroup, ID>> = {};
  for (const g of SUPPLIER_GROUPS) {
    const v = (s as Record<string, unknown>)[g];
    if (typeof v === "string" && v.trim()) out[g] = v;
  }
  return out;
}
/** the settings with one group's choice set (null — taken off); the rest of the settings as they are */
export function withSupplier(raw: unknown, group: SupplierGroup, id: ID | null): Record<string, unknown> {
  const base = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cur = { ...readSuppliers(raw) };
  if (id) cur[group] = id;
  else delete cur[group];
  return { ...base, suppliers: cur };
}

/** the company's items of each group: an item priced for a part of that group (one item once, the first group that takes it) */
export function groupItems(catalog: readonly CatalogItem[], rows: readonly PriceRow[]): Map<SupplierGroup, CatalogItem[]> {
  const out = new Map<SupplierGroup, CatalogItem[]>(SUPPLIER_GROUPS.map((g) => [g, []]));
  const seen = new Set<string>();
  for (const { part } of rows) {
    const g = groupOf(part.section);
    if (!g) continue;
    // a part priced by another degree's item borrows it: that item is the other part's, not this group's to move
    if (priceFromOtherDegree(catalog, part)) continue;
    const it = findPriced(catalog, part).it;
    if (!it || it.kind === "kit" || seen.has(it.id)) continue;
    seen.add(it.id);
    out.get(g)!.push(it);
  }
  return out;
}

/**
 * What the group's field shows: the one supplier all its items have; none of them set — the settings' choice; items with
 * different suppliers — the supplier most of them have (the rest are «со своим поставщиком»).
 */
export function groupSupplier(items: readonly CatalogItem[], chosen: ID | undefined): ID | undefined {
  const count = new Map<ID, number>();
  for (const it of items) if (it.supplierId) count.set(it.supplierId, (count.get(it.supplierId) ?? 0) + 1);
  if (!count.size) return chosen;
  if (chosen && count.has(chosen)) return chosen;
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

/**
 * The group's items when the supplier `s` is chosen (С1, С3), each as the core's own pick makes it (`pickSupplier`: the link,
 * the name into `vendor`, the supplier's tax): those without a supplier take it; an item with ANOTHER supplier is never moved
 * silently — it is in `own` (С3), and only `all` («Поставить и им») moves it. `s` null takes the supplier off the items that had
 * the group's one (`was`), never off an item with its own.
 */
export function supplierWrites(items: readonly CatalogItem[], s: Supplier | null, opts: { was?: ID; all?: boolean } = {}): { write: CatalogItem[]; own: CatalogItem[] } {
  const write: CatalogItem[] = [];
  const own: CatalogItem[] = [];
  for (const it of items) {
    const cur = it.supplierId || undefined;
    if (cur === s?.id) continue;
    if (!s) {
      if (cur && cur === opts.was) write.push(pickSupplier(it, null));
      continue;
    }
    if (!cur || cur === opts.was || opts.all) write.push(pickSupplier(it, s));
    else own.push(it);
  }
  return { write, own };
}

/** the items of a group whose supplier is not the group's (the line under the field, С3) */
export const ownSupplier = (items: readonly CatalogItem[], id: ID | undefined): CatalogItem[] =>
  id ? items.filter((it) => !!it.supplierId && it.supplierId !== id) : [];
