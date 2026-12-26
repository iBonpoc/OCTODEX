/**
 * #5461 (К1 second review В): a line of an older build does not say whose its cost is — the list's of before or one typed by hand. The item's cost
 * history says it, and the phone does not have it until asked. Before a recount the history of such items is read here; not read (no answer, no network) —
 * the item's lines keep the price and the cost both until the next arrival (`keepPrices`, gutters/recount.ts). Kept for this run of the app, an item is
 * asked for again only when its cost has moved since.
 */
import type { CatalogItem, CostHistoryEntry, ID } from "@/data/types";
import type { KnownCosts } from "@/modules/registry";

const WAIT_MS = 4000;

export function costMemory(waitMs = WAIT_MS) {
  const had = new Map<ID, { now: string; rows: CostHistoryEntry[] }>();
  return async (catalog: readonly CatalogItem[], ids: readonly ID[], read: (ids: ID[]) => Promise<CostHistoryEntry[] | null>): Promise<KnownCosts> => {
    const now = new Map(catalog.map((c) => [c.id, `${c.costCents}|${c.vendorTaxBps}`]));
    const here = (id: ID) => (had.get(id)?.now === String(now.get(id)) ? had.get(id) : undefined);
    const ask = ids.filter((id) => !here(id));
    if (ask.length) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), waitMs)));
      const rows = await Promise.race([read(ask).catch(() => null), late]);
      clearTimeout(timer);
      if (rows) for (const id of ask) had.set(id, { now: String(now.get(id)), rows: rows.filter((x) => x.itemId === id) });
    }
    return { rows: ids.flatMap((id) => here(id)?.rows ?? []), read: (id) => !!here(id) };
  };
}
