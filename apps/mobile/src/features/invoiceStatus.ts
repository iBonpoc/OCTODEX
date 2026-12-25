/**
 * Invoice status — the one place for it (docs/specs/06-list-cards.md; map §5: an invoice has no stored status,
 * it is derived from the balance). Balance only through @octo/estimating-engine (invoiceOwes).
 * Lists and the invoice screen take the chip from here; signs (overdue N days, due today / tomorrow) are listSigns.invoiceSigns.
 * Unit-tested in test/invoiceStatus.test.ts.
 */
import type { StatusName } from "@octo/design-tokens";
import { invoiceOwes, sumCents } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import type { Invoice } from "@/data/types";

export type InvoiceState = "unpaid" | "partial" | "paid";
/** a paid invoice: one word on the chip, the filter and the group (DS §4.4 п.1, dictionary 2.40 «Оплачен») */
export const INVOICE_PAID: DictKey = "inv.st.paid";
const VIEW: Record<InvoiceState, { s: StatusName; l: DictKey }> = {
  unpaid: { s: "info", l: "money.awaiting" },
  partial: { s: "info", l: "card.st.partial" },
  paid: { s: "ok", l: INVOICE_PAID },
};

/** owes = total − paid, never below 0 (an overpayment owes nothing; the extra is the client's credit, PRD 18) */
export function invoiceBalance(i: Pick<Invoice, "totalCents" | "paidCents">): { owesCents: number; paidCents: number } {
  return { owesCents: invoiceOwes(i), paidCents: i.paidCents };
}

/** #5161: what came in as money — a refund taken off the invoice closes it too, but nobody paid it */
export const moneyIn = (i: Pick<Invoice, "paidCents" | "creditedCents">): number => Math.max(0, sumCents([i.paidCents, -(i.creditedCents ?? 0)]));
/** what an invoice paid in part has, in words: «оплачено $300» and «вычли возврат $500» apart; none — not paid in part */
export const paidPartWords = (i: Pick<Invoice, "totalCents" | "paidCents" | "creditedCents">, t: (k: DictKey, p?: Record<string, string>) => string, money: (c: number) => string): string[] =>
  i.paidCents <= 0 || i.paidCents >= i.totalCents
    ? []
    : [...(moneyIn(i) > 0 ? [t("inv.paidPart", { amount: money(moneyIn(i)) })] : []), ...((i.creditedCents ?? 0) > 0 ? [t("c5161.next.part", { amount: money(i.creditedCents!) })] : [])];

/** #5146: nothing known to take of an invoice whose sums did not come, and it is not paid (money on its way, a recurring one): never «$0» */
export const dueUnknown = (i: Pick<Invoice, "totalCents" | "paidCents" | "creditedCents" | "amountHidden" | "payState" | "onItsWay">): boolean =>
  !!i.amountHidden && invoiceOwes(i) === 0 && invoiceState(i) !== "paid";

export function invoiceState(i: Pick<Invoice, "totalCents" | "paidCents" | "creditedCents" | "amountHidden" | "payState" | "onItsWay">): InvoiceState {
  // #5146: its sums did not come — the server's word, or paid on this phone since (all of it only when no money of it is on its way)
  if (i.amountHidden) return i.paidCents > 0 ? (i.paidCents >= i.totalCents && !i.onItsWay ? "paid" : "partial") : (i.payState ?? "unpaid");
  const { owesCents } = invoiceBalance(i);
  if (owesCents === 0) return "paid";
  // #5161: a refund taken off lowers the balance, but nobody paid: «in part» only when money came in
  return moneyIn(i) > 0 ? "partial" : "unpaid";
}

/** status chip of an invoice: colour only from the status, always with a word */
export function invoiceStatusView(i: Pick<Invoice, "totalCents" | "paidCents" | "creditedCents" | "amountHidden" | "payState" | "onItsWay">): { s: StatusName; l: DictKey; state: InvoiceState } {
  const state = invoiceState(i);
  return { ...VIEW[state], state };
}
