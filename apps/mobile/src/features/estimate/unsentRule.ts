/**
 * #5381: an estimate the client already has was edited and left without «Готово» — the edits are on this phone only (features/estimateDraft),
 * the client still has the estimate as it was sent. The estimate's and the lead's card say so, and so does the editor. The rule alone;
 * the look — UnsentEdits.tsx.
 */
import type { Estimate } from "@/data/types";
import type { DictKey } from "@/i18n";
import { isEstimateEditable, sentOnceAt } from "../estimateStatus";
import { findDraft, type EstimateDraft } from "../estimateDraft";

/** what it means for the client: he can still sign at the old price · he has signed it already · he has nothing to sign now */
export type UnsentKind = "canSign" | "signed" | "notSent";
type Sent = Pick<Estimate, "id" | "status" | "sentAt" | "lastSentAt" | "validUntil" | "linkRevokedAt">;

/** what the client can do with the version he has; undefined — it never went to him, or he declined. `today` — the company's day */
export function clientHolds(e: Sent, today: string): UnsentKind | undefined {
  // signed by both too: the edits are still on the phone, and the editor asks what to do with them (a copy, or drop them)
  if (e.status === "awaiting_countersign" || e.status === "approved") return "signed";
  if (!isEstimateEditable(e.status)) return undefined;
  if (e.status === "sent") return !e.linkRevokedAt && !(e.validUntil && e.validUntil < today) ? "canSign" : "notSent";
  // back in draft after a send: the client's page says «being updated», there is nothing to sign
  return sentOnceAt(e) ? "notSent" : undefined;
}

/** the edits of this estimate kept on the phone, and what the client can do meanwhile; undefined — nothing to say */
export function unsentEdits(drafts: readonly EstimateDraft[], e: Sent, now: number, today: string): { kind: UnsentKind; at: string } | undefined {
  const kind = clientHolds(e, today);
  const d = kind && findDraft(drafts, `edit|${e.id}`, now, () => true);
  return d ? { kind, at: d.at } : undefined;
}

export const UNSENT_HINT: Record<UnsentKind, DictKey> = { canSign: "uns5381.canSign", signed: "uns5381.signed", notSent: "uns5381.notSent" };

/** the editor's state line: with edits not taken yet it never says «сохранено 12:00» (the estimate's own save, before them) */
export const savedOnPhone = (s: { dirty: boolean; keptAside: boolean; writeFailed: boolean }): "phone" | "none" | "saved" =>
  !s.dirty || s.keptAside ? "saved" : s.writeFailed ? "none" : "phone";
