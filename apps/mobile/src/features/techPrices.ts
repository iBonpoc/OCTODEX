/**
 * #5146 (founder 24.12: «Прятать от мастера цены — решай сам»; decided: hidden): the technician does not see the prices of positions — in a
 * job's lines, in the price list, in an estimate the office made, in the parts of an invoice. What stays his: the sum to take on the visit,
 * the deposit, the invoice's «к оплате» and «оплачено», his own payments, an estimate he made himself (he prices it on site) and the sum
 * the client signs in a change order (#3744). A hidden price is never «$0»: the screen shows no sum at all or «—» (foreignDeal.ts).
 * By the app's role: an owner who switched to «Мастер» sees what a technician sees. Pure; test/techPrices.test.ts.
 */
import type { Estimate, ID, Role } from "@/data/types";

/** the prices of positions: a job's lines, the price list, an invoice's parts */
export const hidesPrices = (role: Role): boolean => role === "tech";

/**
 * An estimate whose prices this person does not see: the technician — any but his own (`createdBy`; none known — not his). He does not change it
 * either. The client signs it on his phone on the document WITH its prices, opened by its own button (the card itself has none): the client reads
 * what they sign.
 */
export const officeEstimate = (e: Pick<Estimate, "createdBy" | "pricesHidden">, w: { role: Role; me: ID }): boolean =>
  // it came without prices (also on a phone of a person made office before the first reload)
  !!e.pricesHidden || (hidesPrices(w.role) && !(!!e.createdBy && e.createdBy === w.me));
