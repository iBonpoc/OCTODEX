/**
 * The credit note's doors on the server (spec 82 §15, #3867; migration 20261118020000). Online only — the server decides
 * (PRD 16 §105), never queued offline. «Вернуть»: a record (cash, check, Zelle, …) → public.credit_note_refund; a Stripe
 * payment → the edge function stripe-refund with `creditNoteId`. «Зачесть» → public.credit_note_apply; «Зачесть в следующий»
 * → public.credit_note_auto; «Вернём деньгами» → public.credit_note_pay_back. The same key on a retry of a refund: never a second one. Our words only — never the server's text.
 */
import { creditNoteError, type CreditNoteError } from "@/features/payments/creditNote";
import { refundStripe } from "./refund";
import { supabase } from "./client";

export type CreditNoteAnswer = { ok: true; remainingCents: number; status: "open" | "closed" } | { ok: false; error: CreditNoteError };

const fromNote = (n: unknown): CreditNoteAnswer => {
  const r = n as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || (r.status !== "open" && r.status !== "closed")) return { ok: false, error: "failed" };
  return { ok: true, remainingCents: Number(r.remaining_cents ?? 0), status: r.status };
};
const fail = (error: { code?: string; message?: string } | null): CreditNoteAnswer => {
  // no SQLSTATE = no answer from the database (the network, a gateway): it may have been kept — the same call again
  if (!error?.code) return { ok: false, error: "retry_later" };
  if (error.code === "42501") return { ok: false, error: /company is closed/.test(error.message ?? "") ? "company_closed" : "not_allowed" };
  return { ok: false, error: creditNoteError(error.message) };
};

/** rule 6: the doors are the server's only — without the network the person is told «нужна сеть» at once, nothing is sent
 *  and nothing is queued (spec 82 §15.7: offline the actions are inactive) */
const OFFLINE: CreditNoteAnswer = { ok: false, error: "offline" };

export async function creditNoteRefund(a: { creditNoteId: string; paymentId: string; amountCents: number; reason: string | null; key: string; online: boolean }): Promise<CreditNoteAnswer> {
  if (!a.online) return OFFLINE;
  try {
    const { data, error } = await supabase.rpc("credit_note_refund", {
      p_credit_note_id: a.creditNoteId, p_payment_id: a.paymentId, p_amount_cents: a.amountCents, p_reason: a.reason, p_key: a.key,
    });
    if (error) return fail(error);
    return fromNote((data as Record<string, unknown> | null)?.credit_note);
  } catch {
    return { ok: false, error: "retry_later" };
  }
}

/** a card / ACH payment Stripe took: through stripe-refund (the note's sums come with the next load). Review К1 п.1: the
 *  edge's refusals are read as the credit note's words (credit_note_closed, above_remaining, …), never «failed» */
export async function creditNoteRefundStripe(a: { creditNoteId: string; paymentId: string; amountCents: number; reason: string | null; key: string; online: boolean }): Promise<CreditNoteStripeAnswer> {
  if (!a.online) return OFFLINE as { ok: false; error: CreditNoteError };
  const r = await refundStripe({ paymentId: a.paymentId, amountCents: a.amountCents, reasonKind: "other", reason: a.reason, key: a.key, creditNoteId: a.creditNoteId });
  if (r.ok) return { ok: true, status: r.status === "pending" ? "pending" : "succeeded" };
  return { ok: false, error: creditNoteError(r.word ?? r.error) };
}
export type CreditNoteStripeAnswer = { ok: true; status: "succeeded" | "pending" } | { ok: false; error: CreditNoteError };

export async function creditNoteApply(a: { creditNoteId: string; invoiceId: string; amountCents: number; online: boolean }): Promise<CreditNoteAnswer> {
  if (!a.online) return OFFLINE;
  try {
    const { data, error } = await supabase.rpc("credit_note_apply", { p_credit_note_id: a.creditNoteId, p_invoice_id: a.invoiceId, p_amount_cents: a.amountCents });
    if (error) return fail(error);
    return fromNote((data as Record<string, unknown> | null)?.credit_note);
  } catch {
    return { ok: false, error: "retry_later" };
  }
}

/** #5161: «give it back as money» — a mark only, no money moves */
export async function creditNotePayBack(a: { creditNoteId: string; on: boolean; online: boolean }): Promise<CreditNoteAnswer> {
  if (!a.online) return OFFLINE;
  try {
    const { data, error } = await supabase.rpc("credit_note_pay_back", { p_credit_note_id: a.creditNoteId, p_on: a.on });
    if (error) return fail(error);
    return fromNote((data as Record<string, unknown> | null)?.credit_note);
  } catch {
    return { ok: false, error: "retry_later" };
  }
}

export async function creditNoteAuto(a: { creditNoteId: string; on: boolean; online: boolean }): Promise<CreditNoteAnswer> {
  if (!a.online) return OFFLINE;
  try {
    const { data, error } = await supabase.rpc("credit_note_auto", { p_credit_note_id: a.creditNoteId, p_on: a.on });
    if (error) return fail(error);
    return fromNote((data as Record<string, unknown> | null)?.credit_note);
  } catch {
    return { ok: false, error: "retry_later" };
  }
}
