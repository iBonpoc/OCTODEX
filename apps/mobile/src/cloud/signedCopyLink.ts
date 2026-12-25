/**
 * #5330: the link to the SIGNED document for the client's copy (server 20261226300000: signed_estimate_link,
 * signed_change_order_link). The phone names the client it sends to; the server compares (`*_client_changed`). null — there is
 * no such link (not signed, agreed by word, the job cancelled, closed by the office, the technician). The answer — a link that
 * opens the client's document — is never logged.
 */
import { supabase } from "./client";
import { RPC_TIMEOUT_MS } from "./estimateLink";

export interface SignedDoc {
  kind: "estimate" | "changeOrder";
  id: string;
}

/** `unsigned` — the phone's own answer (the signature was taken back); `noFunction` — a database older than 20261226300000 */
export type SignedCopyLink = { ok: true; token: string } | { ok: false; reason: "none" | "unsigned" | "client_changed" | "offline" | "slow" | "stuck" | "server"; noFunction?: true };

export async function signedCopyLinkRpc(doc: SignedDoc, customerId: string): Promise<SignedCopyLink> {
  try {
    const signal = AbortSignal.timeout(RPC_TIMEOUT_MS);
    const call =
      doc.kind === "estimate"
        ? supabase.rpc("signed_estimate_link", { p_estimate_id: doc.id, p_customer_id: customerId })
        : supabase.rpc("signed_change_order_link", { p_id: doc.id, p_customer_id: customerId });
    const { data, error } = await call.abortSignal(signal);
    if (error) {
      const m = `${error.message ?? ""} ${(error as { hint?: string }).hint ?? ""}`;
      if (/(estimate|change_order)_client_changed/i.test(m)) return { ok: false, reason: "client_changed" };
      if (/timeout|abort/i.test(m)) return { ok: false, reason: "slow" };
      if (/fetch|network/i.test(m)) return { ok: false, reason: "offline" };
      const missing = (error as { code?: string }).code === "PGRST202" || /could not find the function/i.test(m);
      return { ok: false, reason: "server", ...(missing ? { noFunction: true as const } : {}) };
    }
    if (data === null) return { ok: false, reason: "none" };
    return typeof data === "string" && /^[A-Za-z0-9_-]{20,128}$/.test(data) ? { ok: true, token: data } : { ok: false, reason: "server" };
  } catch (e) {
    return { ok: false, reason: /timeout|abort/i.test(String((e as Error)?.name ?? e)) ? "slow" : "offline" };
  }
}
