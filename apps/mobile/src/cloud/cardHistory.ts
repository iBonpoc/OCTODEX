/**
 * «История» of a card from the server (#5639, spec 96 §6.2) → public.card_history: 50 lines a time, by the key of the last one. A server
 * before the feed has no such function: `old` — the screen shows what the phone knows, as before.
 */
import type { CardKind, CardPage } from "@/features/card/historyLines";
import { supabase } from "./client";

export const PAGE = 50;
const TIMEOUT_MS = 20_000;
export type CardAnswer = { ok: true; page: CardPage } | { ok: false; old: boolean };

export async function readCardHistory(type: CardKind, id: string, o: { before?: { at: string; id: string }; notes?: boolean } = {}): Promise<CardAnswer> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const { data, error } = await supabase
      .rpc("card_history", { p_type: type, p_id: id, p_before: o.before?.at ?? null, p_before_id: o.before?.id ?? null, p_limit: PAGE, p_notes: !!o.notes })
      .abortSignal(ctl.signal);
    if (error) return { ok: false, old: error.code === "PGRST202" };
    const r = data as Partial<CardPage> | null;
    if (!r || !Array.isArray(r.items)) return { ok: false, old: false };
    return { ok: true, page: { items: r.items, pinned: Array.isArray(r.pinned) ? r.pinned : [], more: !!r.more, total: r.total ?? null } };
  } catch {
    return { ok: false, old: false };
  } finally {
    clearTimeout(timer);
  }
}
