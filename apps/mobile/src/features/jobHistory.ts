/**
 * History of a job (docs/specs/13 §3.4 «История», 17-job §7.1): visits (cancelled ones with the reason), the signed
 * estimate, invoices and payments, status and assignment events, notes, calls and messages — newest first.
 * Filters: Всё · Действия · Заметки · Звонки. Amounts only for roles that see job money (canSeeProfit); the technician
 * sees the events of his job without sums. Private notes of others are left out.
 */
import { isClientSigned } from "@/features/estimateStatus";
import type { DB, Photo, Role, Visit } from "@/data/types";
import type { DictKey } from "@/i18n";
import type { IconKey } from "@/ui/primitives";
import { findJob } from "@/data/jobs";
import { docLanguageFor } from "@/data/people";
import { tFor } from "@/i18n/translate";
import { photoStageOf } from "@/features/checklist";
import { onVisit } from "@/features/visitStatus";
import { canSeeProfit } from "@/nav/roles";

export type JobHistoryFilter = "all" | "action" | "note" | "call";
export interface JobHistoryItem {
  id: string;
  at: string;
  kind: Exclude<JobHistoryFilter, "all">;
  icon: IconKey;
  title: DictKey;
  detail?: string;
  /** a reason word key (cancelled visit) shown after the detail */
  reason?: DictKey;
  href?: string;
  cents?: number;
}

type D = Pick<DB, "jobs" | "cancelledJobs" | "visits" | "cancelledVisits" | "estimates" | "invoices" | "payments" | "notes" | "activities" | "me">;

export function jobHistory(db: D, jobId: string, role: Role): JobHistoryItem[] {
  const job = findJob(db, jobId);
  if (!job) return [];
  const money = canSeeProfit(role);
  const out: JobHistoryItem[] = [];
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  if (est?.approvedAt) out.push({ id: `est-${est.id}`, at: est.approvedAt, kind: "action", icon: "signature", title: isClientSigned(est) ? "job3.h.estimateSigned" : "c5332.hApproved", detail: est.number, href: role === "tech" ? undefined : `/estimate/${est.id}`, cents: money && !est.moneyHidden && !est.pricesHidden ? est.totalCents : undefined });
  for (const v of db.visits.filter((x) => x.jobId === job.id)) {
    out.push({ id: `visit-${v.id}`, at: v.start, kind: "action", icon: "plan", title: v.step === "paid" || v.step === "done" ? "job3.h.visitDone" : "job3.h.visit", href: `/visit/${v.id}` });
    // «В пути» (17-job §11.1): when the tech left, from the visit itself (works offline); one line per visit
    if (v.enRouteAt) out.push({ id: `enroute-${v.id}`, at: v.enRouteAt, kind: "action", icon: "route", title: "job5.h.enRoute", href: `/visit/${v.id}` });
  }
  for (const v of (db.cancelledVisits ?? []).filter((x) => x.jobId === job.id)) {
    out.push({ id: `vcan-${v.id}`, at: v.cancelledAt, kind: "action", icon: "close", title: "job3.h.visitCancelled", detail: v.cancelText, reason: `vc.r.${v.cancelReason}` as DictKey });
  }
  for (const i of db.invoices.filter((x) => x.jobId === job.id && x.sentAt)) {
    out.push({ id: `inv-${i.id}`, at: i.sentAt!, kind: "action", icon: "invoice", title: "job3.h.invoice", detail: i.number, href: `/invoice/${i.id}`, cents: money ? i.totalCents : undefined });
  }
  const invIds = new Set(db.invoices.filter((x) => x.jobId === job.id).map((x) => x.id));
  for (const p of db.payments.filter((x) => invIds.has(x.invoiceId))) {
    out.push({ id: `pay-${p.id}`, at: p.at, kind: "action", icon: "dollar", title: "job3.h.payment", detail: p.receiptNumber, href: `/receipt/${p.id}`, cents: money ? p.amountCents : undefined });
  }
  for (const n of db.notes.filter((x) => x.subjectType === "job" && x.subjectId === job.id)) {
    if (n.visibility === "private" && n.authorId !== db.me) continue;
    out.push({ id: `note-${n.id}`, at: n.at, kind: "note", icon: "note", title: "job3.h.note", detail: n.body });
  }
  for (const a of db.activities.filter((x) => x.subjectType === "job" && x.subjectId === job.id)) {
    if (a.kind === "call" || a.kind === "sms" || a.kind === "email") {
      out.push({ id: `act-${a.id}`, at: a.at, kind: "call", icon: a.kind === "call" ? "phone" : a.kind === "sms" ? "sms" : "mail", title: `job3.h.${a.kind}`, detail: a.body });
    } else if (a.kind === "status" || a.kind === "assigned" || a.kind === "edited") {
      out.push({ id: `act-${a.id}`, at: a.at, kind: "action", icon: a.kind === "assigned" ? "userCheck" : "history", title: `job3.h.${a.kind}`, detail: a.body });
    }
  }
  return out.filter((x) => !!x.at).sort((a, b) => b.at.localeCompare(a.at));
}

export const filterJobHistory = (items: JobHistoryItem[], f: JobHistoryFilter) => (f === "all" ? items : items.filter((x) => x.kind === f));

/** the next visit of the job that is not finished yet (actions of the job go by it, 13 §3.4 п. 2) */
export function nextOpenVisit(db: Pick<DB, "visits">, jobId: string): Visit | undefined {
  return db.visits
    .filter((v) => v.jobId === jobId && v.step !== "paid" && v.step !== "done")
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}


/** «В пути» SMS to the client: always in the CLIENT's language (rule 7), never the app's; `at` = the arrival time text */
export function enRouteSms(db: DB, customerId: string | undefined, at: string): string {
  const tc = tFor(docLanguageFor(db, { customerId }));
  const c = db.customers.find((x) => x.id === customerId);
  return tc("job3.etaSms", { name: (c?.name ?? "").split(" ")[0] ?? "", company: db.company?.name ?? "", time: at });
}

/** «Мастер опаздывает» SMS to the client (#3519, review of #3566): the technician is a little late — no arrival time (none is known
 *  yet); in the CLIENT's language (rule 7), as `enRouteSms` */
export function lateSms(db: DB, customerId: string | undefined): string {
  const tc = tFor(docLanguageFor(db, { customerId }));
  const c = db.customers.find((x) => x.id === customerId);
  return tc("rw3519.lateSms", { name: (c?.name ?? "").split(" ")[0] ?? "", company: db.company?.name ?? "" });
}

/**
 * #4140 (crm- and design-review of the plan; lead of shift 33): «＋ → Добавить фото» on a job — where it goes.
 *  - the next open visit is on site or at work AND the one looking is on it — the camera at once, the shot into that visit, «до» or
 *    «после» by `photoStageOf` (the one rule of the visit's own sheet and the store) — 2 taps instead of 4;
 *  - another's visit (the office) or a visit not yet started — the visit opens, as before (the office never fills a technician's
 *    «после» minimum by one tap; before the work there are no photos yet);
 *  - no open visit — the job's «Фото».
 * Pure: the visit and who is looking in, the way out.
 */
export type JobPhotoTarget = { to: "camera"; visitId: string; kind: Photo["kind"] } | { to: "visit"; visitId: string } | { to: "photos" };

export function jobPhotoTarget(next: Visit | undefined, me: string | null | undefined): JobPhotoTarget {
  if (!next) return { to: "photos" };
  if ((next.step === "on_site" || next.step === "working") && onVisit(next, me)) return { to: "camera", visitId: next.id, kind: photoStageOf(next) };
  return { to: "visit", visitId: next.id };
}
