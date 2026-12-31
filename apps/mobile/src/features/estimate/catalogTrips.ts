/**
 * #5569: the items of the price list the person went to from an open estimate («Открыть в каталоге»), as they were then — by the place the editor was opened
 * from (`draftCtx`). Kept on the phone: the app closed over the price list, the lines take the change when the estimate is opened again. Not in the draft: to go
 * and look is not an edit — no «изменения не сохранены», no draft, the recount of closed drafts goes on. One list per person and company; a sign-out
 * (cloud/signOutWipe.ts) and the account's deletion (deleteAccount.ts) take it. Pure parts: test/fromCatalogNow5569.test.ts.
 */
import { useCallback } from "react";
import { usePersistentState } from "@/data/persist";
import { DRAFT_DAYS, DRAFTS_PREFIX } from "@/features/estimateDraft";
import { isItemMoney, type ItemMoney } from "./fromCatalogNow";

export const TRIPS_PREFIX = "octo.trips.v1.";
export const MAX_TRIPS = 10;
/** beside the person's drafts: the same company and person */
export const tripsKey = (drafts: string) => TRIPS_PREFIX + drafts.slice(DRAFTS_PREFIX.length);

export interface CatalogTrip { ctx: string; at: string; items: ItemMoney[] }

/** what is stored, checked: a broken trip or item is dropped alone */
export const cleanTrips = (v: unknown): CatalogTrip[] =>
  (Array.isArray(v) ? v : []).flatMap((x: Partial<CatalogTrip> | null) => {
    const items = x && Array.isArray(x.items) ? x.items.filter(isItemMoney) : [];
    return x && typeof x.ctx === "string" && typeof x.at === "string" && items.length ? [{ ctx: x.ctx, at: x.at, items }] : [];
  });
const fresh = (x: CatalogTrip, now: number) => now - Date.parse(x.at) < DRAFT_DAYS * 86_400_000;
/** where the person went from this place; one older than the drafts are kept is not read */
export const tripOf = (list: readonly CatalogTrip[], ctx: string | null, now: number): ItemMoney[] => list.find((x) => x.ctx === ctx && fresh(x, now))?.items ?? [];

/** the person went to `item` (the first time says how it was); null — they are back; the same list when nothing changes */
export function withTrip(list: CatalogTrip[], ctx: string, item: ItemMoney | null, now: number): CatalogTrip[] {
  const was = tripOf(list, ctx, now);
  if (item ? was.some((x) => x.id === item.id) : !was.length) return list;
  const others = list.filter((x) => x.ctx !== ctx && fresh(x, now));
  return item ? [{ ctx, at: new Date(now).toISOString(), items: [...was, item] }, ...others].slice(0, MAX_TRIPS) : others;
}

export function useCatalogTrips(drafts: string) {
  const [raw, setRaw, ready] = usePersistentState<CatalogTrip[]>(tripsKey(drafts), [], { validate: Array.isArray });
  const set = useCallback((ctx: string, item: ItemMoney | null) => setRaw((l) => withTrip(cleanTrips(l), ctx, item, Date.now())), [setRaw]);
  return { of: (ctx: string | null) => tripOf(cleanTrips(raw), ctx, Date.now()), set, ready };
}
