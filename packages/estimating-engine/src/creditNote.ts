import { dec, roundCents } from "./decimal.js";

/**
 * The credit note — «Кредит-нота» (spec 82 §15, #3867, decision of the founder #3855): a change order that takes more than
 * is left to bill and unpaid on the final leaves a credit note of the rest; the office refunds it (any way, by the job's
 * payments) or credits it to the client's invoices, in parts and mixed. Integer cents (rule 8). The server keeps the same
 * rules (migration 20261118020000: app.change_order_approve_as, public.credit_note_refund / credit_note_apply,
 * app.credit_autoapply) — the db tests T602–T616 mirror these examples.
 */

export type CreditNoteStatus = "open" | "closed";

export interface CreditNoteLike {
  amountCents: number;
  refundedCents: number;
  appliedCents: number;
}

/** The tax inside a credit note of `creditCents` (С19.h): the change order's tax in proportion, half up (the rounding of
 *  refundAllocation and app.refund_tax_part); a change order of no tax — 0; never more than the credit note. */
export function creditNoteTaxCents(creditCents: number, coAmountCents: number, coTaxCents: number): number {
  if (!(creditCents > 0) || !(coAmountCents < 0) || !(coTaxCents < 0)) return 0;
  return Math.min(creditCents, roundCents(dec(creditCents).mul(-coTaxCents).div(-coAmountCents)));
}

/** What is left of a credit note to refund or to credit, and its status (open while anything is left). */
export function creditNoteRemaining(cn: CreditNoteLike): { remainingCents: number; status: CreditNoteStatus } {
  const remainingCents = Math.max(0, cn.amountCents - cn.refundedCents - cn.appliedCents);
  return { remainingCents, status: remainingCents > 0 ? "open" : "closed" };
}

/** The most a refund by the credit note may give back (С19.b, С19.g): what is left of it, what the payment can still give
 *  back (refund_available), and what the job received net — never more than any of them, never below 0. */
export function creditRefundLimit(remainingCents: number, refundAvailableCents: number, jobReceivedNetCents: number): number {
  return Math.max(0, Math.min(remainingCents, refundAvailableCents, jobReceivedNetCents));
}

/** The most a credit may pay of an invoice (С19.c): what is left of the credit note and what the invoice still owes. */
export function creditApplyLimit(remainingCents: number, invoiceOwesCents: number): number {
  return Math.max(0, Math.min(remainingCents, invoiceOwesCents));
}

export interface CreditTargetLike {
  id: string;
  jobId?: string | null;
  propertyId?: string | null;
}

/**
 * The order the credit pays the client's invoices by itself (§15.5 credit_note_auto, С19.c): first the invoices of the same
 * job, then of the same address, then any; within each, in the order given (the oldest first). Returns the ids.
 */
export function autoApplyOrder(invoices: readonly CreditTargetLike[], of: { jobId?: string | null; propertyId?: string | null }): string[] {
  const rank = (i: CreditTargetLike) =>
    of.jobId != null && i.jobId === of.jobId ? 0 : of.propertyId != null && i.propertyId === of.propertyId ? 1 : 2;
  return invoices
    .map((i, at) => ({ i, at, r: rank(i) }))
    .sort((a, b) => a.r - b.r || a.at - b.at)
    .map((x) => x.i.id);
}

/** The line of the job's statement (§15.6): «Кредит-нота CN-… −$X: возвращено / зачтено / ждёт». */
export function creditNoteStatement(cn: CreditNoteLike): { minusCents: number; refundedCents: number; appliedCents: number; waitingCents: number } {
  return {
    minusCents: -cn.amountCents,
    refundedCents: cn.refundedCents,
    appliedCents: cn.appliedCents,
    waitingCents: creditNoteRemaining(cn).remainingCents,
  };
}
