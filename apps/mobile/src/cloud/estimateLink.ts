/**
 * #4828: the estimate's client link made LIVE on the server before it leaves the phone (server 20261219220000: publish_estimate_link).
 * It makes (or returns) the link and sends NOTHING — the status stays; the send itself (`estimate.send`) comes after the window with
 * the same token. Online only: the answer is the server's token (the phone never invents it here); a refusal is told by its kind.
 */
import { supabase } from "./client";

/** how long the server may think before «Сервер не ответил» */
export const RPC_TIMEOUT_MS = 10_000;

export type PublishLink = { ok: true; token: string } | { ok: false; reason: "offline" | "no_service" | "slow" | "stuck" | "server" | "client_changed" };

/** `customerId` — whom the person sees on the sheet (#5243): the estimate given to another client meanwhile — no link, «client_changed» */
export async function publishEstimateLinkRpc(id: string, customerId?: string): Promise<PublishLink> {
  try {
    // the server does not answer in time — «slow» (the sheet says so), never a hang
    const old = () => supabase.rpc("publish_estimate_link", { p_estimate_id: id }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    let r = customerId ? await supabase.rpc("publish_estimate_link_to", { p_estimate_id: id, p_customer_id: customerId }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS)) : await old();
    // a server before 20261226160000
    if (customerId && r.error?.code === "PGRST202") r = await old();
    const { data, error } = r;
    if (error) {
      const m = `${error.message ?? ""} ${(error as { hint?: string }).hint ?? ""}`;
      if (/estimate_client_changed/i.test(m)) return { ok: false, reason: "client_changed" };
      if (/customer_do_not_service/i.test(m)) return { ok: false, reason: "no_service" };
      if (/timeout|abort/i.test(m)) return { ok: false, reason: "slow" };
      if (/fetch|network/i.test(m)) return { ok: false, reason: "offline" };
      return { ok: false, reason: "server" };
    }
    return typeof data === "string" && data.length >= 20 ? { ok: true, token: data } : { ok: false, reason: "server" };
  } catch (e) {
    return { ok: false, reason: /timeout|abort/i.test(String((e as Error)?.name ?? e)) ? "slow" : "offline" };
  }
}
