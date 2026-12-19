/**
 * #4828: the estimate's client link made LIVE on the server before it leaves the phone (server 20261219220000: publish_estimate_link).
 * It makes (or returns) the link and sends NOTHING — the status stays; the send itself (`estimate.send`) comes after the window with
 * the same token. Online only: the answer is the server's token (the phone never invents it here); a refusal is told by its kind.
 */
import { supabase } from "./client";

/** how long the server may think before «Сервер не ответил» */
export const RPC_TIMEOUT_MS = 10_000;

export type PublishLink = { ok: true; token: string } | { ok: false; reason: "offline" | "no_service" | "slow" | "stuck" | "server" };

export async function publishEstimateLinkRpc(id: string): Promise<PublishLink> {
  try {
    // the server does not answer in time — «slow» (the sheet says so), never a hang
    const { data, error } = await supabase.rpc("publish_estimate_link", { p_estimate_id: id }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
    if (error) {
      const m = `${error.message ?? ""} ${(error as { hint?: string }).hint ?? ""}`;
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
