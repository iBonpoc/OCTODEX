/**
 * The one way an attention item is opened (#5362): its own record; a refusal with none — the sync sheet, where its card is. The old
 * settings address («/settings», the tariff card) leads to the profile, which holds no cards any more.
 */
import { router, type Href } from "expo-router";
import { openSyncSheet } from "@/ui/syncState";
import { attentionHref, NO_RECORD_HREF, type AttentionItem } from "./attention";

export function openAttention(it: AttentionItem): void {
  const href = attentionHref(it);
  if (href === NO_RECORD_HREF || href === "/settings") openSyncSheet();
  else router.push(href as Href);
}
