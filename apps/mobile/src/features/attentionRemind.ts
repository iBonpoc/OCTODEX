/**
 * #5126: «Напомнить» of «Требует внимания» stands only where something can really be sent, and leads to the send window of the
 * record — the same as on its card (an estimate with no answer — `?send=1`, an overdue invoice — `?remind=1`). Everything else
 * (and a client with no phone and no email, a role that does not send) says «Открыть».
 */
import type { DB, Role } from "@/data/types";
import type { AttentionItem } from "./attention";
import { canServe } from "./clients";
import { isUniversal } from "./estimateDoc";
import { canSeeClientLinkOf } from "./estimateSign";
import { isForeign } from "./foreignDeal";

export function remindHref(db: DB, role: Role, it: Pick<AttentionItem, "kind" | "refId">): string | undefined {
  const reachable = (customerId: string) => {
    const c = db.customers.find((x) => x.id === customerId);
    return !!(c?.phone || c?.email);
  };
  if (it.kind === "estimate") {
    const e = db.estimates.find((x) => x.id === it.refId);
    // an old estimate without a document has no send window on its card
    return e && isUniversal(e) && !isForeign(e) && canServe(db, e.customerId) && canSeeClientLinkOf(db, role, e) && reachable(e.customerId) ? `/estimate/${e.id}?send=1` : undefined;
  }
  if (it.kind === "overdue") {
    const inv = db.invoices.find((x) => x.id === it.refId);
    return inv && role !== "tech" && reachable(inv.customerId) ? `/invoice/${inv.id}?remind=1` : undefined;
  }
  return undefined;
}
