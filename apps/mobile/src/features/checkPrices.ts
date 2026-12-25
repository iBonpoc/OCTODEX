/**
 * «Проверьте цены» (#5428): the prices the app wrote itself, checked in one screen. Pure. The money is the quick price's own
 * (features/quickPrice.ts): a material whose cost this person sees takes the cost and the engine counts the client price; labor,
 * a service and who does not see costs take the client price; a price counted by the server is only shown.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { priceGroupOf } from "@/data/priceGroup";
import { withCompanyMarkup } from "@/data/companyMarkup";
import { linesFromCatalog } from "@/features/estimateDoc";
import { priceLocked } from "./catalogEdit";
import { quickAsksCost, quickChanged, quickGroupIds, quickNeed, quickPriceItem, type QuickPriceInput } from "./quickPrice";

export interface CheckRow {
  /** the item as it is (a draft — as it is about to be made) */
  item: CatalogItem;
  /** the items this one price changes (#1913: a price group has one) */
  ids: string[];
  /** not in the price list yet: made by «Сохранить», nothing is made before */
  draft: boolean;
}

export type CheckInputs = Readonly<Record<string, QuickPriceInput | undefined>>;

/**
 * One row a price: the items of a price group once (`groupApplies` — the store spreads it, the cloud). A kit is never priced here.
 * A draft material is shown with the company's markup `bps`, as «Создать» puts it on (#4376). A row with no price stands first.
 */
export function checkRows(o: { items: readonly CatalogItem[]; drafts?: readonly CatalogItem[]; catalog: readonly CatalogItem[]; groupApplies: boolean; noCosts: boolean; markupBps: number }): CheckRow[] {
  const drafts = (o.drafts ?? []).map((it) => (!o.noCosts && it.kind === "material" && !it.markupFromCompany && !it.markupBps ? withCompanyMarkup(it, o.markupBps) : it));
  const all = [...o.catalog, ...drafts];
  const seen = new Set<string>();
  const out: CheckRow[] = [];
  for (const [list, draft] of [[drafts, true], [o.items, false]] as const) {
    for (const item of list) {
      if (item.kind === "kit" || seen.has(item.id)) continue;
      const ids = quickGroupIds(item, all, o.groupApplies);
      ids.forEach((id) => seen.add(id));
      out.push({ item, ids, draft });
    }
  }
  return [...out].sort((a, b) => Number(a.item.priceCents > 0) - Number(b.item.priceCents > 0));
}

/** the catalog as the rows see it: what is there and what is about to be made */
export const checkCatalog = (catalog: readonly CatalogItem[], rows: readonly CheckRow[]): CatalogItem[] => [...catalog, ...rows.filter((r) => r.draft).map((r) => r.item)];

export const checkAsksCost = (r: CheckRow, noCosts: boolean) => quickAsksCost(r.item, noCosts);
export const checkLocked = (r: CheckRow, catalog: CatalogItem[], noCosts: boolean) => priceLocked(r.item, noCosts, catalog);

/** the item as «Сохранить» would store it */
export const checkNext = (r: CheckRow, input: QuickPriceInput | undefined, catalog: CatalogItem[], noCosts: boolean): CatalogItem => quickPriceItem(r.item, input ?? {}, catalog, noCosts);

export const checkChanged = (r: CheckRow, input: QuickPriceInput | undefined, catalog: CatalogItem[], noCosts: boolean) => quickChanged(r.item, input ?? {}, noCosts, catalog);

/** what stops «Сохранить»: an untouched row with a price is accepted as it is (#5146: a cost not known is no reason to stop) */
export function checkNeed(r: CheckRow, input: QuickPriceInput | undefined, catalog: CatalogItem[], noCosts: boolean): "cost" | "price" | null {
  if (checkLocked(r, catalog, noCosts)) return null;
  if (!checkChanged(r, input, catalog, noCosts) && r.item.priceCents > 0) return null;
  return quickNeed(r.item, input ?? {}, noCosts);
}

/** what «Сохранить» does: the drafts to make, the items changed, the untouched samples taken as the company's own */
export function checkPlan(rows: readonly CheckRow[], inputs: CheckInputs, catalog: CatalogItem[], noCosts: boolean): { drafts: CatalogItem[]; changed: CatalogItem[]; accepted: string[] } {
  const changed: CatalogItem[] = [];
  const accepted: string[] = [];
  for (const r of rows) {
    if (checkChanged(r, inputs[r.item.id], catalog, noCosts)) changed.push(checkNext(r, inputs[r.item.id], catalog, noCosts));
    else if (r.item.placeholder) accepted.push(...r.ids);
  }
  return { drafts: rows.filter((r) => r.draft).map((r) => r.item), changed, accepted };
}

/** a line the screen was opened for: as it was, and the price it was then given */
export type Asked = Map<string, { was: CustomLine; put?: number }>;

/**
 * The estimate editor's way back from the screen: a line that had no price takes its item's — the price and the cost a new line
 * of that item would take; the quantity and the words stay. «Вернуть» of the prices takes the item's price away again: the line
 * goes back as it was (only while it still holds the price given). Nothing to change — null.
 */
export function syncPriced(lines: readonly CustomLine[], asked: Asked, catalog: CatalogItem[]): CustomLine[] | null {
  let any = false;
  const out = lines.map((l) => {
    const a = asked.get(l.id);
    if (!a) return l;
    const it = catalog.find((c) => c.id === a.was.catalogItemId);
    const made = it && it.priceCents > 0 ? linesFromCatalog(it, catalog)[0] : undefined;
    if (made && l.unitPriceCents === 0 && a.put === undefined) {
      any = true;
      a.put = made.unitPriceCents;
      const source = l.source ? ({ ...l.source } as Record<string, unknown>) : undefined;
      if (source) {
        delete source.noPrice;
        delete source.testPrice;
      }
      return { ...l, unitPriceCents: made.unitPriceCents, ...(made.unitCostCents === undefined ? {} : { unitCostCents: made.unitCostCents }), ...(source ? { source: source as unknown as CustomLine["source"] } : {}) };
    }
    if (!made && a.put !== undefined && l.unitPriceCents === a.put) {
      any = true;
      a.put = undefined;
      const { unitCostCents: _cost, source: _source, ...rest } = l;
      return { ...rest, unitPriceCents: a.was.unitPriceCents, ...(a.was.unitCostCents === undefined ? {} : { unitCostCents: a.was.unitCostCents }), ...(a.was.source ? { source: a.was.source } : {}) } as CustomLine;
    }
    return l;
  });
  return any ? out : null;
}

/** the items of the lines without a price that can be priced in the screen: in the price list, not a kit, with no price there */
export function unpricedItems(lines: readonly CustomLine[], lineIds: ReadonlySet<string>, catalog: readonly CatalogItem[]): string[] {
  const out = new Set<string>();
  for (const l of lines) {
    const it = lineIds.has(l.id) && l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId) : undefined;
    if (it && it.kind !== "kit" && it.priceCents === 0) out.add(it.id);
  }
  return [...out];
}

export const hasGroup = (r: CheckRow) => r.ids.length > 1 || (!!priceGroupOf(r.item) && !r.item.attributes?.color);
