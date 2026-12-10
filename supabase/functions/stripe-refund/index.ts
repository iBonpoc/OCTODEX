// stripe-refund — the Deno entry of the edge function (step 20д, docs/specs/35-stripe.md §4в). The logic is in handler.ts.
// Deployed by .github/workflows/release.yml after the migrations; verify_jwt = true (supabase/config.toml): only a signed-in
// person; owner/admin is checked by public.stripe_refund_open.
// Secrets (Supabase → Edge Functions → Secrets; the founder sets them, never in chat or the repo): STRIPE_SECRET_KEY — test only.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { DbError, handleRefund, type Opened, type StripeAnswer } from "./handler.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const STRIPE_VERSION = "2024-06-20";
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new DbError(error.code ?? null, error.message ?? "");
  return data as T;
}
const keyMode = !KEY ? null : /^(sk|rk)_test_/.test(KEY) ? "test" : "live";

async function stripe(method: "GET" | "POST", path: string, account: string, form?: Record<string, string>, idempotencyKey?: string): Promise<StripeAnswer> {
  const headers: Record<string, string> = { Authorization: `Bearer ${KEY}`, "Stripe-Version": STRIPE_VERSION, "Stripe-Account": account };
  if (form) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const r = await fetch(`https://api.stripe.com${path}`, {
    method, headers,
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(10000),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as Record<string, unknown> | null };
}

Deno.serve(async (req: Request) => {
  const res = await handleRefund(
    { method: req.method, header: (n) => req.headers.get(n), text: () => req.text() },
    {
      userOf: async (jwt) => (await admin.auth.getUser(jwt)).data.user?.id ?? null,
      // #3867: a refund by a credit note — its own door (the same stripe_refund_open inside, the row tied to the note)
      open: (userId, b) => b.creditNoteId
        ? rpc<Opened>("credit_note_stripe_refund_open", {
            p_user_id: userId, p_credit_note_id: b.creditNoteId, p_payment_id: b.paymentId, p_amount_cents: b.amountCents,
            p_reason: b.reason, p_key: b.key,
          })
        : rpc<Opened>("stripe_refund_open", {
            p_user_id: userId, p_payment_id: b.paymentId, p_amount_cents: b.amountCents,
            p_reason_kind: b.reasonKind, p_reason: b.reason, p_key: b.key,
          }),
      inflight: (userId, paymentId, key) => rpc("stripe_refund_inflight", { p_user_id: userId, p_payment_id: paymentId, p_key: key }),
      settle: (refundId, s) => rpc("stripe_refund_settle", { p_refund_id: refundId, p_stripe: s }),
      rate: (userId) => rpc<number | null>("refund_rate_take", { p_user_id: userId }),
      stripe: KEY ? stripe : null,
      keyMode,
      log: (m) => console.warn(m),
    },
  );
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
});
