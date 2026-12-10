/**
 * #3459 (founder's document 02.12 «голос подрядчика»: «при пустом прайсе холст молчит, а в итоге „Нет в прайсе: 26“»; design- and
 * crm-reviewer 10.12, variant B): the measurement card says, before «Открыть смету», that some of its lines have no price in the
 * company's list — the estimate comes out without them. Who sees what (both reviewers: «Цены ›» to a technician is a dead end — he
 * cannot change prices, PricesScreen `staff`):
 *  - those who change prices (every role but the technician) — warn, in the total's card, with «Цены» to the module's prices;
 *  - the technician (no money on the card, `canSeeClientMoney`) — info, no action: the office sets the prices;
 *  - nothing without a price — nothing.
 * The count is the card's own (`measurementTotal().noPrice`, #4133): the same lines as the estimate's.
 */
import type { Role } from "@/data/types";

export type NoPriceBanner = null | { tone: "warn"; prices: true } | { tone: "info"; prices: false };

export function noPriceBanner(role: Role, noPrice: number): NoPriceBanner {
  if (noPrice <= 0) return null;
  return role === "tech" ? { tone: "info", prices: false } : { tone: "warn", prices: true };
}
