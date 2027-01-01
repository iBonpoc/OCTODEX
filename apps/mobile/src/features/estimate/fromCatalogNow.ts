/**
 * #5569 (founder 31.12: «сохранено, но все равно не исчезает вот это вот себестоимость»): the person went from the open estimate to an item
 * of the price list — back in it, the item's lines take what it says now, in every option, both lines of one item. Only the items the person went to: what comes from
 * another phone meanwhile changes nothing under his hands (nor on a screen shown to the client). ONE rule: the cost is taken when the line has none or its cost was the list's,
 * the price when it changed meanwhile and nobody typed one; what was typed by hand stays. Nothing is ever wiped: an item with no cost, or no price, now gives none. A line a
 * module wrote is asked of the module (`ModuleDef.catalogLine`). Pure; the editor (features/estimate/EstimateBuilder.tsx) says who may and when.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, EstimateDoc } from "@/data/types";
import { catalogUnitCost, catalogUnitPrice } from "@/features/estimateDoc";
import { applyPatch, canHide, hiddenAtZero, shownAgain, withHidden } from "@/features/estimateRows";

/** what the rule reads of an item: kept as it was when the person went to it (catalogTrips.ts) */
export type ItemMoney = Pick<CatalogItem, "id" | "kind" | "unit" | "priceCents" | "costCents" | "vendorTaxBps" | "markupBps">;
export const itemMoney = ({ id, kind, unit, priceCents, costCents, vendorTaxBps, markupBps }: ItemMoney): ItemMoney => ({ id, kind, unit, priceCents, costCents, vendorTaxBps, markupBps });
/** what of the phone's storage is such an item (a broken one is dropped alone) */
export const isItemMoney = (x: unknown): x is ItemMoney => {
  const i = x as Partial<ItemMoney> | null;
  const num = (v: unknown) => v === undefined || typeof v === "number";
  return !!i && typeof i === "object" && typeof i.id === "string" && typeof i.kind === "string" && typeof i.unit === "string" && typeof i.priceCents === "number" && num(i.costCents) && num(i.vendorTaxBps) && num(i.markupBps);
};
const full = (i: ItemMoney) => i as CatalogItem;

/** the client's price of the item is another than when the person went to it: only looked — no line changes its price (a measurement's is counted again by #5461) */
export const priceMoved = (was: ItemMoney, now: ItemMoney) => catalogUnitPrice(full(was)) !== catalogUnitPrice(full(now));

/** an ordinary line of the item `now`, `was` — the item before; null — nothing to take */
export function lineOfItem(l: CustomLine, was: ItemMoney, now: CatalogItem, history: readonly CostHistoryEntry[] = []): CustomLine | null {
  // the line counts in another unit: the item's sums are not of it
  if (l.unit !== now.unit || now.kind === "kit") return null;
  // the item as it was, and as it cost before (what of its history is on this phone)
  const before = [full(was), ...history.filter((h) => h.itemId === now.id && h.costCents !== undefined).map((h) => ({ ...full(was), costCents: h.costCents, vendorTaxBps: h.vendorTaxBps ?? was.vendorTaxBps }))];
  const cost = catalogUnitCost(now), price = catalogUnitPrice(now);
  const patch: Partial<CustomLine> = {};
  if (cost !== undefined && cost !== l.unitCostCents && (l.unitCostCents === undefined || before.some((b) => catalogUnitCost(b) === l.unitCostCents))) patch.unitCostCents = cost;
  if (priceMoved(was, now) && price > 0 && price !== l.unitPriceCents && before.some((b) => catalogUnitPrice(b) === l.unitPriceCents)) patch.unitPriceCents = price;
  return Object.keys(patch).length ? { ...l, ...patch } : null;
}

export interface TakeInput {
  /** the items the person went to from the estimate, as they were then (changed or not: the line may be the older) */
  visited: readonly ItemMoney[];
  catalog: readonly CatalogItem[];
  history?: readonly CostHistoryEntry[];
  /** a module's line: its own answer (null — nothing); undefined — not a module's */
  module: (l: CustomLine, was: ItemMoney) => CustomLine | null | undefined;
  /** a field with a text that is not a number yet: the person is in it */
  typing?: (lineId: string) => boolean;
}
/** a line before and after */
export interface Taken { was: CustomLine; now: CustomLine }
export interface Took {
  doc: EstimateDoc;
  lines: Taken[];
  /** hidden at $0, they have a price now: the client sees them — said on the row */
  unhidden: string[];
}

/** a line hidden at $0 that got a price is seen by the client; the way back — hidden again */
const priced = (l: CustomLine): CustomLine => (hiddenAtZero(l) && !canHide(l) ? withHidden(l, false) : l);

/** the document with what its lines take; null — nothing changes */
export function takeFromCatalog(doc: EstimateDoc, { visited, catalog, history = [], module, typing }: TakeInput): Took | null {
  const lines: Taken[] = [];
  for (const l of doc.options.flatMap((o) => o.lines)) {
    const was = visited.find((v) => v.id === l.catalogItemId), now = was && catalog.find((c) => c.id === was.id);
    // deleted from the list: the line keeps its sums
    if (!was || !now || typing?.(l.id)) continue;
    const own = module(l, was), next = own === undefined ? lineOfItem(l, was, now, history) : own;
    if (!next) continue;
    lines.push({ was: l, now: priced(applyPatch(next, {})) });
  }
  return lines.length ? { doc: putTaken(doc, lines), lines, unhidden: lines.filter((x) => shownAgain(x.was, x.now)).map((x) => x.now.id) } : null;
}

/** a module's marks compared by what they say: each count of a line writes a new object, a save may turn the order */
const says = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? "";
const isAs = (l: CustomLine, t: CustomLine) =>
  l.id === t.id && l.catalogItemId === t.catalogItemId && l.unitCostCents === t.unitCostCents && l.unitPriceCents === t.unitPriceCents && says(l.source) === says(t.source);

/** each line that is as `was` says gets the sums (and the module's marks) of `now`; one edited since stays as edited; its name and quantity are its own */
export function putTaken(doc: EstimateDoc, lines: readonly Taken[]): EstimateDoc {
  return {
    ...doc,
    options: doc.options.map((o) => ({
      ...o,
      lines: o.lines.map((l) => {
        const t = lines.find((x) => isAs(l, x.was));
        if (!t) return l;
        const { unitCostCents: _c, source: _s, forgot: _f, ...rest } = l;
        // hidden or shown as the line is now; a price shows it, and «Вернуть» of that hides it back
        const line = priced(applyPatch({
          ...rest,
          unitPriceCents: t.now.unitPriceCents,
          ...(t.now.unitCostCents !== undefined ? { unitCostCents: t.now.unitCostCents } : {}),
          ...(t.now.source ? { source: t.now.source } : {}),
          ...(t.now.forgot ? { forgot: true as const } : {}),
        } as CustomLine, {}));
        return shownAgain(t.now, t.was) ? withHidden(line, true) : line;
      }),
    })),
  };
}
/** «Вернуть»: the same the other way */
export const putTakenBack = (doc: EstimateDoc, lines: readonly Taken[]): EstimateDoc => putTaken(doc, lines.map(({ was, now }) => ({ was: now, now: was })));
