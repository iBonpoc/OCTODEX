/**
 * #5330: who is offered «Send the client a copy» of a signed document, what waits in the queue before its link can be made, and
 * the words to the client. Pure: test/signedCopy.test.ts.
 */
import { changeOrderWriter } from "@/features/changeOrder/changeOrderSheetRule";
import { coSignedVia } from "@/data/changeOrders";
import { mineOf, type Owner, type OwnedItem } from "@/data/outboxOwner";
import type { ChangeOrder, DB, Estimate, ID } from "@/data/types";
import { canSeeClientLinkOf } from "@/features/estimateSign";
import { foreignJob, isForeign } from "@/features/foreignDeal";
import { tFor, type DocLang } from "@/i18n/translate";
import type { Role } from "@/data/types";

/** the estimate the client signed; the office side only, a salesman — his own deal (the server's rights) */
export function offersEstimateCopy(db: Pick<DB, "leads" | "me">, role: Role, e: Estimate): boolean {
  return (e.status === "awaiting_countersign" || e.status === "approved") && !!e.approval && !isForeign(e) && canSeeClientLinkOf(db, role, e);
}

/** an approved change order WITH the client's signature (one agreed by word has no signed copy); never the technician; a closed
 *  job keeps its link, a cancelled one has none */
export function offersChangeOrderCopy(db: Pick<DB, "jobs" | "visits" | "me" | "estimates" | "leads">, role: Role, co: ChangeOrder): boolean {
  if (role === "tech" || co.status !== "approved" || !coSignedVia(co)) return false;
  const job = db.jobs.find((j) => j.id === co.jobId);
  return !!job && !job.cancelledAt && !foreignJob(db, job.id) && changeOrderWriter(db, role, job.id);
}

/** the person's changes of this change order still on the phone, and a merge into its client: the server must have them first */
export const changeOrderOps = (items: readonly OwnedItem[], who: Owner | null, id: ID, customerId: ID): OwnedItem[] =>
  mineOf(items, who).filter((o) => (o.op.k.startsWith("co.") && (o.op as { id?: string }).id === id) || (o.op.k === "customer.merge" && o.op.keepId === customerId));

/** …they leave their «Undo» window at once (a past «at»), as releaseOpsOf does for an estimate */
export function releaseChangeOrderOps<T extends OwnedItem>(items: readonly T[], who: Owner | null, id: ID, customerId: ID): T[] {
  const past = new Date(0).toISOString();
  const now = new Set(changeOrderOps(items, who, id, customerId).map((o) => o.id));
  return items.map((o) => (now.has(o.id) && o.at !== past ? { ...o, at: past } : o));
}

/** the SMS / e-mail to the client, in the CLIENT's language (rule 7) */
export function signedCopyMessage(lang: DocLang, m: { kind: "estimate" | "changeOrder"; company: string; number?: string; link: string }): { text: string; subject: string } {
  const t = tFor(lang);
  const text = t(m.kind === "estimate" ? "copy5330.msg.estimate" : "copy5330.msg.changeOrder", { company: m.company, number: m.number ?? "", link: m.link });
  return { text: text.replace(/ {2,}/g, " "), subject: t("copy5330.msg.subject", { company: m.company }) };
}
