/**
 * The client's link of a sent change order (#3131 В2; server 20261117890000). The server makes the token, so the phone
 * cannot know it offline: it asks send_change_order, which for a change order already `sent` answers the same live link
 * and changes nothing (T529). Called only for a `sent` one whose own send is not waiting in the queue (store
 * changeOrderLink) — never to send. null: no network, no right, not sent (any refusal: the screen says «нет сети»).
 */
import { linkTokenOf } from "@/data/changeOrders";
import { supabase } from "./client";


export async function fetchChangeOrderLink(id: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("send_change_order", { p_id: id });
    return error ? null : linkTokenOf(data);
  } catch {
    return null;
  }
}
