/**
 * «Впишите цены» (#5428): the company writes every price the app only gave an example of, in one screen — a part at a time if
 * it likes. Pure. The money is the quick price's own
 * (features/quickPrice.ts): a material whose cost this person sees takes the cost and the engine counts the client price; labor,
 * a service and who does not see costs take the client price; a price counted by the server is only shown.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { priceGroupOf } from "@/data/priceGroup";
import { withCompanyMarkup } from "@/data/companyMarkup";
import { linesFromCatalog } from "@/features/estimateDoc";
import { priceLocked } from "./catalogEdit";
import { quickAsksCost, quickGroupIds, quickPriceItem, type QuickPriceInput } from "./quickPrice";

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

/** the item with what was written */
export const checkNext = (r: CheckRow, input: QuickPriceInput | undefined, catalog: CatalogItem[], noCosts: boolean): CatalogItem => quickPriceItem(r.item, input ?? {}, catalog, noCosts);

/** the example under an empty field, cents: the cost where the cost is asked, else the price; none — no example */
export const checkExample = (r: CheckRow, noCosts: boolean): number | undefined => (checkAsksCost(r, noCosts) ? r.item.costCents ?? r.item.priceCents : r.item.priceCents) || undefined;

/** the person wrote this row's price (the same number as the example counts: it is theirs now) */
export const checkFilled = (r: CheckRow, input: QuickPriceInput | undefined, catalog: CatalogItem[], noCosts: boolean): boolean =>
  !checkLocked(r, catalog, noCosts) && ((checkAsksCost(r, noCosts) ? input?.costCents : input?.priceCents) ?? 0) > 0;

/** what «Сохранить» does: the drafts to make (as examples), the items the person priced; nothing written — nothing to do */
export function checkPlan(rows: readonly CheckRow[], inputs: CheckInputs, catalog: CatalogItem[], noCosts: boolean): { drafts: CatalogItem[]; changed: CatalogItem[] } {
  const changed = rows.filter((r) => checkFilled(r, inputs[r.item.id], catalog, noCosts)).map((r) => ({ ...checkNext(r, inputs[r.item.id], catalog, noCosts), placeholder: false }));
  return { drafts: changed.length ? rows.filter((r) => r.draft).map((r) => r.item) : [], changed };
}

/** a line the screen was opened for: as it was, and the price it was then given */
export type Asked = Map<string, { was: CustomLine; put?: number }>;

/**
 * The way back from the screen: a line that had no price (or an example one, still as it was) takes what the price list says now — a module's line as its module
 * prices it (`priced`), else as a new line of its item; the quantity and the words stay. «Вернуть» of the prices takes the
 * price away again: the line goes back as it was (only while it still holds the price given). Nothing to change — null.
 */
export function syncPriced(lines: readonly CustomLine[], asked: Asked, catalog: CatalogItem[], priced?: (l: CustomLine) => CustomLine | undefined): CustomLine[] | null {
  let any = false;
  const out = lines.map((l) => {
    const a = asked.get(l.id);
    if (!a) return l;
    const next = priced?.(a.was) ?? pricedByItem(a.was, catalog);
    if (next && l.unitPriceCents === a.was.unitPriceCents && a.put === undefined) {
      any = true;
      a.put = next.unitPriceCents;
      return { ...next, quantity: l.quantity, name: l.name };
    }
    if (!next && a.put !== undefined && l.unitPriceCents === a.put) {
      any = true;
      a.put = undefined;
      return { ...a.was, quantity: l.quantity, name: l.name };
    }
    return l;
  });
  return any ? out : null;
}

function pricedByItem(was: CustomLine, catalog: CatalogItem[]): CustomLine | undefined {
  const it = catalog.find((c) => c.id === was.catalogItemId);
  const made = it && !it.placeholder && it.priceCents > 0 ? linesFromCatalog(it, catalog)[0] : undefined;
  if (!made) return undefined;
  const source = was.source ? ({ ...was.source } as Record<string, unknown>) : undefined;
  if (source) {
    delete source.noPrice;
    delete source.testPrice;
  }
  return { ...was, unitPriceCents: made.unitPriceCents, ...(made.unitCostCents === undefined ? {} : { unitCostCents: made.unitCostCents }), ...(source ? { source: source as unknown as CustomLine["source"] } : {}) };
}

/**
 * Where the lines without a price are priced: a module's measurement — its own screen, else the items of the price list behind
 * them (not a kit; no price there, or an example). None — no screen for them (a line typed by hand).
 */
export function pricesWay(lines: readonly CustomLine[], lineIds: ReadonlySet<string>, catalog: readonly CatalogItem[], o: { example?: (it: CatalogItem) => boolean; moduleHref?: (lines: readonly CustomLine[]) => string | undefined } = {}): { href: string; asked: Asked } | undefined {
  const mine = lines.filter((l) => lineIds.has(l.id));
  const ids = new Set<string>();
  for (const l of mine) {
    const it = l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId) : undefined;
    if (it && it.kind !== "kit" && (it.priceCents === 0 || o.example?.(it))) ids.add(it.id);
  }
  const href = o.moduleHref?.(mine) ?? (ids.size ? `/catalog/edit?ids=${[...ids].join(",")}` : undefined);
  return href ? { href, asked: new Map(mine.map((l) => [l.id, { was: l }])) } : undefined;
}

export const hasGroup = (r: CheckRow) => r.ids.length > 1 || (!!priceGroupOf(r.item) && !r.item.attributes?.color);
