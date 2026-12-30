/**
 * The approved change orders in what a job needs (#5318, docs/specs/90 §3.9). The client agreed to 20 ft more and pays for them: they are
 * needed — once. A module that counts from a drawing says how much its own count grew since the estimate was signed (`grown`):
 * - the drawing is as signed → the change is not in it: added;
 * - it grew by as much as the change → it was drawn for it: nothing to add;
 * - by another amount → nobody can tell: both numbers go to the row («by the order» / «by the drawing»), a person says which. Until then the
 *   larger one counts: never less than needed.
 * Drafts, sent and declined change orders are not needs. Pure; quantities by the engine's decimals.
 */
import { dec } from "@octo/estimating-engine";
import { coNameOf } from "@/data/changeOrders";
import type { CatalogItem, ChangeOrderLine, DB, ID, JobMaterial } from "@/data/types";
import { resolveMerged } from "./catalogMatch";
import { isItemName } from "./itemName";
import { needKey, normVariant, type Variant } from "./jobMaterialRecord";

export type Dec = ReturnType<typeof dec>;
const zero = dec(0);
const most = (a: Dec, b: Dec) => (a.gte(b) ? a : b);
/** as the server keeps a quantity: four places */
const qtyText = (q: Dec): string => String(Math.round(Number(q.toString()) * 10000) / 10000);

export type NeedBy = NonNullable<JobMaterial["pick"]>["by"];
/** the two numbers of a need the app cannot choose between; `by` — a person did, about exactly these two */
export interface NeedTwo {
  /** what the client signed: the estimate and the approved changes */
  order: string;
  /** what the module counts now (the drawing) */
  measured: string;
  by?: NeedBy;
}
export interface NeedChange {
  item: CatalogItem;
  variant?: Variant;
  /** in the item's unit; less than nothing — taken out of the job */
  qty: Dec;
}

/** the item a line of a change order is of. A line made before the item was written in it, or whose item is not in the
 *  price list any more (deleted and made again, #5522) — by its name, when one item has it; never where the
 *  prices did not come: that a line was taken out is told by its price there */
function itemOf(db: Pick<DB, "catalog">, l: ChangeOrderLine, blind: boolean): CatalogItem | undefined {
  const own = l.item && db.catalog.find((c) => c.id === l.item!.id);
  if (own) return own;
  const name = blind ? "" : coNameOf(l.name);
  if (!name) return undefined;
  const found = new Map(db.catalog.filter((c) => c.kind === "material" && isItemName(c, name)).map((c) => [resolveMerged(db.catalog, c).item.id, c]));
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** the materials of the job's approved change orders; `unclear` — by the need's key: what cannot be counted (another unit was typed) */
export function approvedChanges(db: Pick<DB, "catalog" | "changeOrders">, jobId: ID): { changes: NeedChange[]; unclear: Map<string, string> } {
  const changes: NeedChange[] = [];
  const unclear = new Map<string, string>();
  for (const co of db.changeOrders ?? []) {
    if (co.jobId !== jobId || co.status !== "approved") continue;
    for (const l of co.lines) {
      if (l.isOptional && !l.selected) continue;
      const found = itemOf(db, l, !!co.priceHidden);
      const m = found && resolveMerged(db.catalog, found);
      if (!m || m.item.kind !== "material") continue;
      const variant = normVariant(m.variant);
      const unit = l.item?.unit ?? l.unit;
      let qty: Dec | undefined;
      try {
        qty = dec(l.quantity.trim());
      } catch {
        // told below
      }
      if (!qty || (unit && unit.trim().toLowerCase() !== m.item.unit.trim().toLowerCase())) unclear.set(needKey(m.item.id, variant), m.item.name);
      else changes.push({ item: m.item, ...(variant ? { variant } : {}), qty: l.item?.out || l.unitPriceCents < 0 ? qty.times(-1) : qty });
    }
  }
  return { changes, unclear };
}

/** the need with the change: `counted` — as counted now, `grown` — how much of it came after the signing (none — the module does not say); `signed` —
 *  as it was bought for the signed drawing, when the module knows (its corners and waste are not in the feet the client's change is said in) */
export function withChange(counted: Dec, grown: Dec | undefined, change: Dec, signed: Dec = counted.minus(grown ?? zero), /** #5457: sold in whole units — up */ whole = false): { qty: string; two?: { order: string; measured: string } } {
  // (0.002 — what adding fractions up leaves, as the module rounds)
  const say = (q: Dec) => qtyText(whole ? most(zero, q.minus("0.002").ceil()) : q);
  const order = most(zero, signed.plus(change));
  // less than one of its unit apart (20 ft agreed, 20′ 2″ drawn) — the same thing
  if (grown && change.minus(grown).abs().lt(1)) return { qty: say(most(most(zero, counted.minus(grown).plus(change)), counted)) };
  if (grown && grown.abs().lt(1)) return { qty: say(most(zero, counted.plus(change))) };
  const two = { order: say(order), measured: say(counted) };
  return two.order === two.measured ? { qty: two.measured } : { qty: say(most(order, counted)), two };
}
