/**
 * The client's link of a sent change order (#3131; server 20261117920000, #3731: change_order_link). It only READS — the
 * live link, or null (a draft, approved / declined, the job closed) — and never sends: send_change_order would send a draft
 * (the review of #3730). The server makes the token, so offline there is none: null (the screen says «нет сети»).
 */
import { linkTokenOf } from "@/data/changeOrders";
import { supabase } from "./client";

export async function fetchChangeOrderLink(id: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("change_order_link", { p_id: id });
    return error ? null : linkTokenOf(data);
  } catch {
    return null;
  }
}
