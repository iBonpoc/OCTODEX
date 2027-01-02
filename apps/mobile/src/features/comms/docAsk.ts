/**
 * #5646 PR 2 (docs/specs/98 §7): a reminder of an invoice, or of an estimate already sent, whose window was only opened. As for a lead
 * (openAsk.ts) the question is worked out, never stored: the opening and what else happened to the document since.
 */
import type { DB, ID, OpenChannel } from "@/data/types";
import { invoiceBalance } from "@/features/invoiceStatus";

export type DocType = "invoice" | "estimate";
export interface DocOpen {
  id: ID;
  docType: DocType;
  docId: ID;
  memberId: ID;
  channel: OpenChannel;
  openedAt: string;
}

type Db = Pick<DB, "invoices" | "estimates" | "activities" | "attentionSnoozes"> & { docOpens?: DocOpen[] };

/** can the client still be reminded about it */
function open(db: Db, type: DocType, id: ID): boolean {
  if (type === "invoice") {
    const i = db.invoices.find((x) => x.id === id);
    return !!i && i.status !== "void" && invoiceBalance(i).owesCents > 0;
  }
  const e = db.estimates.find((x) => x.id === id);
  return !!e && e.status === "sent";
}

/** the question this person is asked about the document: about their latest opening */
export function pendingDocOpen(db: Db, type: DocType, id: ID, memberId: ID): DocOpen | undefined {
  const mine = (db.docOpens ?? []).filter((o) => o.docType === type && o.docId === id && o.memberId === memberId).sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0];
  if (!mine || !open(db, type, id)) return undefined;
  const key = type === "invoice" ? "invoiceId" : "estimateId";
  const said = db.activities.some((a) => a.id === mine.id || (a.meta?.[key] === id && (a.meta.confirmed_at ?? a.at) > mine.openedAt));
  const item = `${type === "invoice" ? "inv" : "est"}-${id}`;
  return said || db.attentionSnoozes?.some((s) => s.itemId === item && !!s.at && s.at > mine.openedAt) ? undefined : mine;
}
