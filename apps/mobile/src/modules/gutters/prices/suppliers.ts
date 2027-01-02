/**
 * «Кто что поставляет» (docs/specs/51-gutters-estimate-purchase-docs.md §14, #3321). Pure.
 *
 * The founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем». The core already makes one purchase
 * order per supplier (features/purchaseOrders.ts `draftsForJob`: the item's variant supplier, else the item's). What the module
 * adds: one choice per GROUP of parts, written into `supplierId` of the company's items of that group — the item stays the one
 * truth for the order (§14.2 №3). The module's settings keep the choice so the items made later get it (С4); those settings
 * are the owner's and the admin's (server: module_save_settings), so the block is theirs to change.
 */
import { type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, ID, Supplier } from "@/data/types";
import { mergedInto } from "@/features/catalogMatch";
import { priceGroupOf } from "@/data/priceGroup";
import { catalogUnitPrice } from "@/features/estimateDoc";
import { atListCost } from "../founderPrices";
import { atTax, unevenGroup } from "./groups";

/** the groups in the order the estimate shows its sections; labor has no supplier (§14.3) */
export const SUPPLIER_GROUPS = ["gutter", "downspouts", "corners_caps", "fasteners", "guards", "consumables", "adapters"] as const;
export type SupplierGroup = (typeof SUPPLIER_GROUPS)[number];

/** the group of an engine section: the downspout's bottom goes with the adapters («Переходники и низ»), labor with none */
export function groupOf(section: PartQty["section"] | string): SupplierGroup | null {
  if (section === "ds_bottom") return "adapters";
  return (SUPPLIER_GROUPS as readonly string[]).includes(section) ? (section as SupplierGroup) : null;
}

/**
 * The group of a module item by what it is (`attributes.part`, the engine's part words — gutterParts.ts / gutterKits.ts): every
 * item of the company's price list, not only the parts of one sample job (code review №2 of 51-4а: a 6″ or half-round gutter is
 * a gutter too). A part the table does not know (a newer engine) — no group: it keeps its supplier as set in the catalog.
 */
export const PART_GROUP: Record<string, SupplierGroup> = {
  gutter: "gutter", section: "gutter",
  downspout: "downspouts", elbow: "downspouts", offset: "downspouts", rain_chain: "downspouts", dsstick: "downspouts",
  end_cap: "corners_caps", miter: "corners_caps", strip_miter: "corners_caps", slip_joint: "corners_caps", expansion_joint: "corners_caps",
  hanger: "fasteners", wedge: "fasteners", shank: "fasteners", circle: "fasteners", bolt: "fasteners", spike: "fasteners", ferrule: "fasteners", flat_coil: "fasteners", ds_strap: "fasteners", ds_strap_made: "fasteners",
  guard: "guards", guard_run: "guards", outlet_screen: "guards",
  screw: "consumables", anchor: "consumables", rivet: "consumables", sealant: "consumables", soldering_kit: "consumables", touch_up_paint: "consumables",
  outlet: "adapters", end_outlet: "adapters", reducer: "adapters", funnel: "adapters", conductor_head: "adapters", y_funnel: "adapters", leader_head: "adapters",
  diverter: "adapters", eave_box: "adapters", wye: "adapters", splash_guard: "adapters", drain_adapter: "adapters", rain_chain_adapter: "adapters",
  splash_pan: "adapters", splash_block: "adapters", extension: "adapters", flex: "adapters",
};
export function itemGroup(it: CatalogItem): SupplierGroup | null {
  if (it.kind === "kit" || it.kind === "labor" || mergedInto(it)) return null;
  const a = it.attributes ?? {};
  if (a.work) return null;
  // a guard's estimate line carries `guard` and no `part` (the engine's guard.<type>)
  const part = a.part ?? (a.guard ? "guard" : undefined);
  return part ? PART_GROUP[part] ?? null : null;
}

/** the company's items of each group (every item of the module's kinds — the order reads them all) */
export function groupItems(catalog: readonly CatalogItem[]): Map<SupplierGroup, CatalogItem[]> {
  const out = new Map<SupplierGroup, CatalogItem[]>(SUPPLIER_GROUPS.map((g) => [g, []]));
  for (const it of catalog) {
    const g = itemGroup(it);
    if (g) out.get(g)!.push(it);
  }
  return out;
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

/**
 * The group's supplier: the one chosen for it (the module's settings); none chosen — the one supplier EVERY item of the group
 * has (set by hand in the catalog before); else none. Never «the most items' one» (code review №1 of 51-4а: that moved an
 * item with its own supplier silently).
 */
export function groupSupplier(items: readonly CatalogItem[], chosen: ID | undefined): ID | undefined {
  if (chosen) return chosen;
  const ids = new Set(items.map((it) => it.supplierId || ""));
  return items.length && ids.size === 1 && !ids.has("") ? [...ids][0] : undefined;
}

/**
 * An item with the supplier `s` set: the link, its name into `vendor` (old phones read it) and its purchase tax — the server puts that tax on the
 * item whatever the phone says (t94 / t13 of 20261117350000), so the phone does the same at once (#5157). What is paid in all — the cost with its
 * tax — stays, so the client's price stays too: a supplier chosen is no change of price, and nothing is asked (the founder 23.12.2026). The cost
 * is whole cents (until #1926 on the phone): of the nearest ones the one that keeps the price. A cost of the supplier's price list is another matter
 * (#5482, the founder 26.12): it is without the tax for certain, so it stays and the supplier's tax goes on top — the price follows. null — the link goes, `vendor` stays as typed.
 */
export function withItemSupplier(it: CatalogItem, s: Supplier | null): CatalogItem {
  if (!s) return it.supplierId ? { ...it, supplierId: "" } : it;
  const next: CatalogItem = { ...it, supplierId: s.id, vendor: s.name, ...(s.taxBps !== undefined ? { vendorTaxBps: s.taxBps } : {}) };
  if (s.taxBps !== undefined && atListCost(it)) return { ...next, priceCents: catalogUnitPrice(next) };
  return s.taxBps === undefined || !it.costCents ? next : { ...atTax(it, s.taxBps), supplierId: s.id, vendor: s.name };
}

/** the items of one price group (#1913: the same part in other colours) — the server keeps ONE cost for them, each with its own supplier's tax */
const peersOf = (items: readonly CatalogItem[], it: CatalogItem): CatalogItem[] => {
  const g = priceGroupOf(it);
  return g ? items.filter((x) => priceGroupOf(x) === g) : [it];
};

/**
 * The group's items when the supplier `s` is chosen (С1, С3): those without a supplier and those with the group's one (`was`)
 * take it; an item with ANOTHER supplier is never moved silently — it is in `own` (С3), and only `all` («Поставить и им») moves
 * it. `s` null takes the supplier off the items that had the group's one, never off an item with its own.
 * `held` (#5157) — the items that would take it but share one cost with a colour that stays, or that has another tax now: one cost cannot keep
 * both prices, so they stay as they are, and the screen says so. `uneven` (#5182) — those of them whose colours can be brought to one
 * price first (`onePrice` — the groups «Одна цена на все цвета» offers); `costs` — those whose price is one and the cost under it is not:
 * there is no price to choose, the cost is made one in the part's card.
 */
export function supplierWrites(items: readonly CatalogItem[], s: Supplier | null, opts: { was?: ID; all?: boolean; onePrice?: ReadonlySet<string> } = {}): { write: CatalogItem[]; own: CatalogItem[]; held: CatalogItem[]; uneven: CatalogItem[]; costs: CatalogItem[] } {
  const take: CatalogItem[] = [];
  const own: CatalogItem[] = [];
  for (const it of items) {
    const cur = it.supplierId || undefined;
    if (cur === s?.id) continue;
    if (!s) {
      if (cur && cur === opts.was) take.push(it);
      continue;
    }
    if (!cur || cur === opts.was || opts.all) take.push(it);
    else own.push(it);
  }
  if (!s) return { write: take.map((it) => withItemSupplier(it, null)), own, held: [], uneven: [], costs: [] };
  const ids = new Set(take.map((it) => it.id));
  const tax = (it: CatalogItem) => it.vendorTaxBps ?? 0;
  // the tax does not change on any of them — nothing to keep; else they move whole, from one and the same tax. «Not set» is not 0 %: the server writes
  // the 0 % there, and that write takes its cost to the other colours (#5182)
  const moves = (it: CatalogItem) => {
    const taken = peersOf(items, it).filter((x) => ids.has(x.id));
    if (s.taxBps === undefined || taken.every((x) => x.vendorTaxBps === s.taxBps)) return true;
    const peers = peersOf(items, it);
    return !unevenGroup(peers) && peers.every((x) => ids.has(x.id) && tax(x) === tax(it));
  };
  const held = take.filter((it) => !moves(it));
  const offered = (it: CatalogItem) => !!opts.onePrice?.has(priceGroupOf(it) ?? "");
  return { write: take.filter((it) => !held.includes(it)).map((it) => withItemSupplier(it, s)), own, held, uneven: held.filter(offered), costs: held.filter((it) => !offered(it) && unevenGroup(peersOf(items, it))) };
}

/** the items of a group whose supplier is another one than the group's (the group's sheet lists them, С3) */
export const ownSupplier = (items: readonly CatalogItem[], id: ID | undefined): CatalogItem[] =>
  items.filter((it) => !!it.supplierId && it.supplierId !== id);
