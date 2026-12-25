/**
 * #5330: who is offered «Send the client a copy» of a signed document, what waits in the queue before its link can be made, and
 * the words to the client. Pure: test/signedCopy.test.ts.
 */
import { changeOrderWriter } from "@/features/changeOrder/changeOrderSheetRule";
import type { SignedCopyLink, SignedDoc } from "@/cloud/signedCopyLink";
import { coSignedVia } from "@/data/changeOrders";
import { mineOf, type Owner, type OwnedItem } from "@/data/outboxOwner";
import type { ChangeOrder, DB, Estimate, ID } from "@/data/types";
import { sameClient } from "@/features/clients";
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

/** the document as the phone has it now: is the client's signature still on it, and whose document it is */
export function signedNow(db: Pick<DB, "estimates" | "changeOrders" | "jobs">, doc: SignedDoc): { signed: boolean; customerId?: ID } {
  if (doc.kind === "estimate") {
    const e = db.estimates.find((x) => x.id === doc.id);
    return { signed: !!e?.approval && (e.status === "awaiting_countersign" || e.status === "approved"), customerId: e?.customerId };
  }
  const co = (db.changeOrders ?? []).find((c) => c.id === doc.id);
  return { signed: !!co && co.status === "approved" && !!coSignedVia(co), customerId: db.jobs.find((j) => j.id === co?.jobId)?.customerId };
}

/** rule 33: what «Повторить» in the sheet does for an answer without a link — ask again, or read the server first; none for
 *  an answer that asking again cannot change (`stuck` has its own way to the queue) */
export function retryOf(kind: SignedDoc["kind"], reason: Extract<SignedCopyLink, { ok: false }>["reason"]): "ask" | "refresh" | undefined {
  if (reason === "slow" || reason === "server" || reason === "offline") return "ask";
  return reason === "none" && kind === "estimate" ? "refresh" : undefined;
}

/** the document's number as the phone has it now; a change order also its place in the job — the server numbers it later */
export function docNumberOf(db: Pick<DB, "estimates" | "changeOrders">, doc: SignedDoc): { number?: string; seq?: number } {
  if (doc.kind === "estimate") return { number: db.estimates.find((x) => x.id === doc.id)?.number };
  const co = (db.changeOrders ?? []).find((c) => c.id === doc.id);
  return { number: co?.number, seq: co?.seq ?? 1 };
}

/** the person's changes of this change order still on the phone, and a merge into its client: the server must have them first */
export const changeOrderOps = (items: readonly OwnedItem[], who: Owner | null, id: ID, customerId: ID): OwnedItem[] =>
  mineOf(items, who).filter((o) => (o.op.k.startsWith("co.") && (o.op as { id?: string }).id === id) || (o.op.k === "customer.merge" && o.op.keepId === customerId));

/**
 * The answer the person gets. A link is never given for another client or a taken-back signature, whatever came from the
 * server. Without network — or from a database without the function — the estimate's link the phone already has, when
 * nothing about it waits in the queue and it was not revoked. «Another client» and `null` are never replaced.
 */
export function settleSignedLink(db: Pick<DB, "estimates" | "changeOrders" | "jobs" | "customers">, doc: SignedDoc, seen: ID, waiting: number, got: SignedCopyLink): SignedCopyLink {
  const now = signedNow(db, doc);
  if (!now.signed) return { ok: false, reason: "unsigned" };
  if (!sameClient(db, seen, now.customerId)) return { ok: false, reason: "client_changed" };
  if (got.ok || doc.kind !== "estimate" || waiting > 0 || !(got.reason === "offline" || (got.reason === "server" && got.noFunction))) return got;
  const e = db.estimates.find((x) => x.id === doc.id);
  return e?.token && !e.linkRevokedAt ? { ok: true, token: e.token } : got;
}

/** the SMS / e-mail to the client, in the CLIENT's language (rule 7) */
export function signedCopyMessage(lang: DocLang, m: { kind: "estimate" | "changeOrder"; company: string; number?: string; seq?: number; link: string }): { text: string; subject: string } {
  const t = tFor(lang);
  const text = t(m.kind === "estimate" ? "copy5330.msg.estimate" : "copy5330.msg.changeOrder", { company: m.company, number: m.number || (m.seq ? t("copy5330.seq", { n: m.seq }) : ""), link: m.link });
  return { text: text.replace(/ {2,}/g, " "), subject: t("copy5330.msg.subject", { company: m.company }) };
}
