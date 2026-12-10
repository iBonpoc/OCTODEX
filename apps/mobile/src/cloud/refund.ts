/**
 * A refund on the server (step 20д, docs/specs/35-stripe.md §4в). Needs the network: the server decides (PRD 16 §105) —
 * never queued offline. A record (cash, check, Zelle, …) → public.refund_record; a Stripe payment → the edge function
 * stripe-refund. The same key on a retry: never a second refund. Our words only — never the server's or Stripe's text.
 */
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config/backend";
import { refundError, type RefundError, type RefundKind } from "@/features/payments/refund";
import { supabase } from "./client";

const CALL_MS = 25_000;
export interface RefundAsk {
  paymentId: string;
  amountCents: number;
  reasonKind: RefundKind;
  reason: string | null;
  key: string;
  /** #3867: a refund by a credit note (stripe-refund → credit_note_stripe_refund_open) */
  creditNoteId?: string;
}
export type RefundAnswer =
  | { ok: true; status: "succeeded" | "pending" | "failed" | "canceled"; taxCents: number; netCents: number }
  | { ok: false; error: RefundError; /** the server's own word (#3867: the credit note reads its refusals by it) */ word?: string };

const fromRow = (r: Record<string, unknown> | null | undefined): RefundAnswer | null => {
  if (!r || typeof r !== "object" || typeof r.status !== "string") return null;
  const status = r.status as "succeeded" | "pending" | "failed" | "canceled";
  // Stripe said no to this one: a failed refund, nothing moved
  if (status === "failed" || status === "canceled") return { ok: false, error: "stripe_refused" };
  return { ok: true, status, taxCents: Number(r.tax_cents ?? 0), netCents: Number(r.net_cents ?? 0) };
};

export async function refundRecord(a: RefundAsk): Promise<RefundAnswer> {
  try {
    const { data, error } = await supabase.rpc("refund_record", {
      p_payment_id: a.paymentId, p_amount_cents: a.amountCents, p_reason_kind: a.reasonKind, p_reason: a.reason, p_key: a.key,
    });
    // no SQLSTATE = no answer from the database (the network, a gateway): the refund may have been kept — the same key again
    if (error) {
      if (!error.code) return { ok: false, error: "retry_later" };
      // 42501 is also «the company is closed» (refund_guard): its own words, not «only the owner» (spec 35 §4г)
      if (error.code === "42501") return { ok: false, error: /company is closed/.test(error.message ?? "") ? "company_closed" : "not_allowed" };
      return { ok: false, error: refundError(error.message) };
    }
    return fromRow(data as Record<string, unknown>) ?? { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "retry_later" };
  }
}

export async function refundStripe(a: RefundAsk): Promise<RefundAnswer> {
  const { data } = await supabase.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) return { ok: false, error: "not_allowed" };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/stripe-refund`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt}`, apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(a),
      signal: ctl.signal,
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.status === 403) return { ok: false, error: body?.error === "company_closed" ? "company_closed" : "not_allowed" };
    if (body?.error) {
      const error = refundError(body.error);
      // a word the refund does not know (#3867: the credit note's own) travels as it is — the credit note reads it
      return error === "failed" ? { ok: false, error, word: String(body.error) } : { ok: false, error };
    }
    if (res.status >= 500 || !body) return { ok: false, error: "retry_later" };   // a gateway, a crash: the row may wait — same key
    return fromRow(body?.refund as Record<string, unknown>) ?? { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "retry_later" };   // no answer: the refund may be on its way; the same key resumes it
  } finally {
    clearTimeout(timer);
  }
}
