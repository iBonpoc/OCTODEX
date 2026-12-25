/**
 * #5330: a signature goes with the consent the client saw (`p_consent_version`, `p_consent_lang`, migration 20261226330000). A server
 * before it has no such door (PostgREST «no such function», PGRST202): the same door without the two — the signature is never lost to it.
 */
import type { ConsentShown } from "@/data/esign";
import { supabase } from "./client";

export const consentArgs = (shown: ConsentShown) => ({ p_consent_version: shown.version, p_consent_lang: shown.lang });

export async function rpcShown(fn: string, args: Record<string, unknown>, shown: ConsentShown | undefined) {
  if (!shown) return supabase.rpc(fn, args);
  const r = await supabase.rpc(fn, { ...args, ...consentArgs(shown) });
  return r.error?.code === "PGRST202" ? supabase.rpc(fn, args) : r;
}
