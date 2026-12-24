/**
 * #5190: the day an invoice was paid in full — the latest of ALL that closed it: the money received and the credit applied from a credit
 * note (a credit pays like money). One rule for the cloud's invoices, the demo and a payment written on this phone; the server says the
 * same on the client's page (portal_change_order). Pure: test/invoicePaidAt.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import type { CreditApplication, Invoice } from "@/data/types";

type Paid = Pick<Invoice, "totalCents" | "paidCents" | "creditedCents">;

/** `money` — when each payment was received (one refunded in full by a credit note counts: the invoice stays closed); `credits` — the
 *  credit standing on this invoice. Not closed — none. The credit is not all here (a tech does not see it) — none: no day rather than a
 *  wrong one. No payment and no credit known (marked paid by hand) — none. */
export function invoicePaidAt(inv: Paid, money: readonly string[], credits: readonly Pick<CreditApplication, "amountCents" | "createdAt">[]): string | undefined {
  if (inv.paidCents < inv.totalCents) return undefined;
  if (sumCents(credits.map((c) => c.amountCents)) < (inv.creditedCents ?? 0)) return undefined;
  return [...money, ...credits.map((c) => c.createdAt)].reduce<string | undefined>((last, at) => (at && (!last || Date.parse(at) > Date.parse(last)) ? at : last), undefined);
}

/** the same of what the phone holds */
export const paidAtIn = (db: { payments: readonly { invoiceId: string | null; at: string }[]; creditApplications?: readonly CreditApplication[] }, inv: Paid & Pick<Invoice, "id">) =>
  invoicePaidAt(inv, db.payments.filter((p) => p.invoiceId === inv.id).map((p) => p.at), (db.creditApplications ?? []).filter((a) => a.invoiceId === inv.id));
