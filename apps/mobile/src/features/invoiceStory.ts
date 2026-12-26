/**
 * #5205 (founder 25.12: «клиенту должно быть понятно, что и где вернули»): an invoice in the client's words — how each refund went, a price
 * reduced after the invoice, what share of the job's price it is. One rule of the paper (docPdf.ts) and of the client's page (/p/). Pure.
 */
import { sumCents } from "@octo/estimating-engine";
import type { InvoiceMoney } from "@/features/invoiceMoney";
import { paymentWayName } from "@/features/payments/payWays";
import type { DictKey } from "@/i18n";

type T = (k: DictKey, p?: Record<string, string | number>) => string;
type Pay = InvoiceMoney["payments"][number];
export type RefundRow = { at?: string; cents: number; onWay: boolean; method?: Pay["method"]; methodLabel?: string };

/** the refunds of a payment, each by its day; what has no day of its own (an old one) — without a day and a way. Days that give another sum
 *  are not believed: the sums stand without them */
export function refundRows(p: Pick<Pay, "refundedCents" | "refundOnWayCents" | "refunds" | "methodLabel">): RefundRow[] {
  const dayed = (onWay: boolean) => sumCents(p.refunds.filter((r) => r.onWay === onWay).map((r) => r.cents));
  const back = sumCents([p.refundedCents, -p.refundOnWayCents, -dayed(false)]);
  const way = sumCents([p.refundOnWayCents, -dayed(true)]);
  const known = back >= 0 && way >= 0;
  const rest = (cents: number, onWay: boolean): RefundRow[] => (cents > 0 ? [{ cents, onWay }] : []);
  if (!known) return [...rest(sumCents([p.refundedCents, -p.refundOnWayCents]), false), ...rest(p.refundOnWayCents, true)];
  return [...rest(back, false), ...p.refunds.map((r): RefundRow => ({ ...r, ...(r.method === "other" && p.methodLabel ? { methodLabel: p.methodLabel } : {}) })), ...rest(way, true)];
}

/** «Refunded to card», «Refunded in cash», «Refunded by Zelle» — the way of the refund itself; not known — «Refunded» */
export function refundWord(r: RefundRow, t: T): string {
  if (r.onWay) return t(r.method === "card" ? "doc.refundCardOnWay" : r.method === "ach" ? "doc.refundAchOnWay" : "doc.refundOnWay");
  if (r.method === "card") return t("doc.refundCard");
  if (r.method === "ach") return t("doc.refundAch");
  if (r.method === "cash") return t("doc.refundCash");
  if (r.method === "check") return t("doc.refundCheck");
  if (!r.method || (r.method === "other" && !r.methodLabel)) return t("doc.refunded");
  return t("doc.refundBy", { way: paymentWayName({ method: r.method, methodLabel: r.methodLabel }, t) });
}

/** «$80.00 was refunded on 12/23/2026» — one line a refund, said where the sum due is */
export const refundSays = (m: Pick<InvoiceMoney, "payments">, t: T, money: (c: number) => string, day: (iso: string) => string): string[] =>
  m.payments.flatMap(refundRows).map((r) =>
    r.onWay ? t("doc.refundComing", { amount: money(r.cents) }) : r.at ? t("doc.wasRefunded", { amount: money(r.cents), date: day(r.at) }) : t("doc.wasRefundedNoDay", { amount: money(r.cents) }),
  );

/** the client paid it and was given money back with the price as it was: what is due now is only that money — never «overdue», he paid. Money
 *  that came after a refund, or a refund with no day: he may owe a part he never paid — then the day stays */
export const dueByRefund = (m: InvoiceMoney, owesCents: number): boolean => {
  const byHand = sumCents([...m.payments.map((p) => p.refundedCents), -m.refundedNoteCents]);
  const last = Math.max(...m.payments.map((p) => Date.parse(p.at)));
  const rows = m.payments.flatMap(refundRows);
  return owesCents > 0 && owesCents <= byHand && rows.every((r) => !!r.at && Date.parse(r.at) >= last);
};

/** what the client still gets of the job's reductions, in words; nothing — no lines */
export const leftRows = (left: InvoiceMoney["creditLeft"], t: T): { label: string; cents: number }[] =>
  !left ? [] : [
    { label: t("doc.stillRefund"), cents: left.refundCents },
    { label: t("doc.stillNext"), cents: left.nextCents },
    { label: t("doc.stillOpen"), cents: left.openCents },
  ].filter((x) => x.cents > 0);

/** the price went down after the invoice was closed: `nowCents` — it at the new price, `elsewhereCents` — of what was paid above that, given
 *  back or credited on the job's other invoices */
export interface Reduced { nowCents: number; elsewhereCents: number }
/**
 * An invoice stays as it was issued, the reduction is a credit memo of the job (spec 82 §15). The client reads it the other way: the price
 * before, the reduction, the new price; paid − the new price = what is still his. None — the parts do not give that sum, or the invoice is
 * owed: then the rows stay as issued. `creditCents` — how much of the job's memos this invoice holds (billedAgainCents).
 */
export function reducedInvoice(o: { totalCents: number; paidCents: number; creditCents: number; money: Pick<InvoiceMoney, "refundedNoteCents" | "creditedCents" | "creditLeft"> }): Reduced | null {
  const left = o.money.creditLeft;
  // a credit put on it too: which of the memos is not told — as issued
  if (o.creditCents <= 0 || !left || o.money.creditedCents > 0 || o.paidCents < o.totalCents) return null;
  const nowCents = sumCents([o.totalCents, -o.creditCents]);
  const elsewhereCents = sumCents([o.paidCents, -o.money.refundedNoteCents, -nowCents, -left.refundCents, -left.nextCents, -left.openCents]);
  return nowCents >= 0 && elsewhereCents >= 0 ? { nowCents, elsewhereCents } : null;
}

/** «Progress: first half · 50% of $1,560.00» — a stage is a share of the price, not a sum that does not add up; `priceCents` — the job's
 *  price on the day it was sent. A name that already says the percent — «Progress 50% of $1,560.00»; not a whole percent — its name alone */
export function shareOf(title: string, cents: number, priceCents: number, t: T, money: (c: number) => string): string {
  const pct = Math.round((cents * 100) / priceCents);
  const total = money(priceCents);
  if (!(priceCents > 0) || pct <= 0 || Math.round((priceCents * pct) / 100) !== cents) return title;
  return new RegExp(`(^|\\D)${pct}\\s?%$`).test(title.trim()) ? t("doc.shareNamed", { title: title.trim(), total }) : t("doc.share", { title, pct, total });
}
