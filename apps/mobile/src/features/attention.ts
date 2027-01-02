import { conflictLabel } from "./estimateConflict";
import type { Mode } from "@/data/store";
import { estimateCents } from "./estimate/sumText";
import { estimateWaitOf } from "./estimateRemind";
import { changedAfterSend, draftWentOut } from "./estimateStatus";
import { estimateSigns } from "./listSigns";
import { timing, type StatusName } from "@octo/design-tokens";
import { mayCopyRejected, seeCosts } from "./access";
import { contractStatement, invoiceOwes } from "@octo/estimating-engine";
import { daysOverdue, daysSince, isOverdue, minutesSince, visitContext } from "@/data/selectors";
import type { CancelledVisit, DB, ID, Role, Task } from "@/data/types";
import { canSeeLead, isBackFromSnooze, leadTurn } from "./leads";
import { leadDocWhy, leadNow } from "./lead/leadNow";
import { leadSettingsOf } from "./leadSettings";
import { canCountersign } from "./estimateSign";
import { canPlan, inspectionsNoEstimate, liveAssignees, dayDiffIn, isOpenVisit, lateToday, unassignedSoon, visitWho } from "./schedule";
import { businessHoursOf, companyTz, scheduleSettingsOf } from "./scheduleSettings";
import { dayKeyIn } from "./zone";
import { isSnoozed } from "@/features/attentionSnooze";
import { colleagueOpen, pendingOpen } from "@/features/comms/openAsk";
import { pendingDocOpen } from "@/features/comms/docAsk";
import type { DocOpen } from "@/data/types";
import { sourceName } from "@/features/leads";
import { jobAwaitingClose } from "@/features/jobDone";
import { jobOfEstimate } from "@/data/jobs";
import { isContractKind, jobCreditCents } from "@/features/contractKind";
import { creditLastMove, creditLeft, creditState } from "@/features/payments/creditNote";
import { goneId } from "./team";
import { foreignJob } from "./foreignDeal";
import type { DictKey } from "@/i18n";
import { copyMoves, rejectReasonKey, REJECTED_KEEP_MS, type RejectedOp } from "@/data/outboxRejected";
import { canOpen } from "@/nav/roles";
import { canReview, missedCount, visitMissed, visitSettings } from "./checklist";
import { failedPhotos } from "@/data/photoUpload";
import { moneyText, tFor } from "@/i18n/translate";
import { listNames } from "@/features/itemName";
import { mergedInto, usableItems } from "@/features/catalogMatch";
import { resendChain } from "./trash";

/** #3867: a credit note left this many days without a move comes up again (spec 82 §15.7) */
export const CREDIT_STALE_DAYS = 30;

/** #1431: photos the cloud did not take are only on one phone — just under a lead waiting for a reply, above the rest */
export const PHOTO_FAILED_SCORE = 990;

export type AttentionKind = "lead" | /* #5646: a window was opened for a lead and not confirmed */ "leadAsk" | "docAsk" | "overdue" | "unassigned" | "estimate" | "late" | "schedule" | "leadIdle" | "leadNoStep" | "leadBack"
  /* E2b-2 (docs/specs/07 «E2b — экраны подписи» §3, §7, §8) */
  | "estimateSign" | "estimateExpired" | "estimateDeclined"
  /* #5381: a sent estimate changed and not sent again for a day: the client's page says «being updated», he cannot sign */
  | "estimateUnsent"
  /* #4989 п.3 (founder 20.12): an estimate asking a deposit, sent (signed on the spot — signed), the deposit unpaid by the end of that day */
  | "deposit"
  /* wave 3c (S10, S15): the last visit is over — is the job done? (docs/specs/17-job.md §4) */
  | "jobDone"
  /* #2048: the job is done and part of its contract is not invoiced — the money must not be lost (S11 job → invoice) */
  | "jobNotInvoiced"
  /* docs/specs/22 §2 (S22c): the person on a lead / a task is not at work any more — the office hands it over */
  | "leadOrphan" | "taskOrphan"
  /* docs/specs/23 §3 («Лиды и клиенты»): a money change the server refused — not written, the phone showed it */
  | "rejected"
  /* docs/specs/03 §5.2, §13 (S15): the inspection has passed N working days ago and there is no estimate yet */
  | "inspectionNoEstimate"
  /* docs/specs/08 §8 (CH2b): a finished visit left required items or photos undone — until «Просмотрено» or done */
  | "visitMissed"
  /* #1431: the cloud did not take photos of a visit — they are only on the phone that made them */
  | "photoFailed"
  /* #1807 (spec 53 §5.3б п.4): a price someone sent for a material counted from its cost — the server kept the one from
     the cost (an old build, sales without our costs) */
  | "priceRecalc"
  /* #2066: the client was not home — the office plans the visit again (until a new visit, or the job / lead is closed) */
  | "visitNoShow"
  /* #3867 (spec 82 §15.7): a credit note waits for the office's choice — refund or credit (30 days — up again; a failed refund) */
  | "creditNote";
export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  refId: ID;
  status: StatusName;
  label: DictKey;
  params: Record<string, string | number>;
  /** short word for the status chip */
  chip: DictKey;
  name: string;
  amountCents?: number;
  /** higher = more urgent */
  score: number;
  /** taskOrphan: what refId is (the task's subject) */
  subject?: Task["subjectType"];
  /** where it opens, when it is not the record of `refId` by its kind (a refused change: the record it was about) */
  href?: string;
  /** the explanation under a reason with no client or lead (a refused change); absent — the kind's own */
  hint?: DictKey;
  /** a refused change that keeps the person's edits: until when the phone keeps them (outboxRejected REJECTED_KEEP_MS), epoch ms */
  hintUntil?: number;
}

/** Where an attention item opens: its own record, never a general list. */
export function attentionHref(it: AttentionItem): string {
  switch (it.kind) {
    case "schedule": return `/job/schedule?jobId=${it.refId}`;
    case "jobDone":
    case "jobNotInvoiced": return `/job/${it.refId}`;
    case "creditNote": return `/credit-note/${it.refId}`;
    case "rejected":
    case "inspectionNoEstimate": return it.href ?? `/lead/${it.refId}`;
    case "taskOrphan": return `${SUBJECT_PATH[it.subject ?? "lead"]}/${it.refId}`;
    case "overdue": return `/invoice/${it.refId}`;
    case "docAsk": return it.href!;
    case "deposit": return it.href ?? `/estimate/${it.refId}`;
    case "estimate":
    case "estimateSign":
    case "estimateExpired":
    case "estimateUnsent":
    case "estimateDeclined": return `/estimate/${it.refId}`;
    case "unassigned":
    case "late":
    case "visitMissed":
    case "photoFailed": return `/visit/${it.refId}`;
    case "priceRecalc": return `/catalog/${it.refId}`;
    case "visitNoShow": return it.href ?? `/job/schedule?jobId=${it.refId}`;
    default: return `/lead/${it.refId}`;
  }
}

/** the screen of a task's subject (the same paths as tasks.ts taskSubject) */
const SUBJECT_PATH: Record<Task["subjectType"], string> = { lead: "/lead", customer: "/client", property: "/property", job: "/job", estimate: "/estimate" };

/** the words of a refused change: a module's own text (ModuleDef.rejectedKey), else the kind's */
export const rejectedLabel = (r: Pick<RejectedOp, "what" | "labelKey">): DictKey => (r.labelKey ?? `att.rejected.${r.what}`) as DictKey;

/** what to do about a refused change: «Открыть» → «Подключить» for who may open where it leads, else «ask the owner» */
export const rejectedHint = (r: Pick<RejectedOp, "what" | "href"> & { kind?: RejectedOp["kind"]; labelKey?: string; reason?: RejectedOp["reason"]; estimateEdit?: RejectedOp["estimateEdit"] }, role: Role, mayCopy = true): DictKey =>
  // #2657: the edits are kept right here — copy or reset them (not «open the estimate»: its edits are not there); who may not make the
  // copy (a tech where he is not assigned, #2674 Б2′) is told the office does
  r.reason === "estimate_signed_meanwhile" && r.estimateEdit ? (mayCopy ? "est.rej.choice.why" : "est.rej.choice.whyOffice") :
  // #795: another phone saved or sent it first — the edits kept here the same way
  r.reason === "estimate_changed_meanwhile" && r.estimateEdit ? (mayCopy ? "c5526.why" : "est.rej.changed.whyOffice") :
  // #5152: the estimate is not on the server, all of it is kept here; no client or address to put it to — how to get one
  // #5245: …or it has another client there
  copyMoves(r) && r.estimateEdit ? (mayCopy && r.reason === "estimate_client_changed" ? "est.rej.clientChanged.why" : mayCopy ? (r.labelKey === "est.rej.editsNotSaved" ? "est.rej.editsNotSaved.why" : "est.rej.notSaved.why") : role === "tech" ? "est.rej.notSaved.whyOffice" : "est.rej.notSaved.whyPlace") :
  // #5432: not in this person's «Корзина» — no button to bring him back, the office does
  !mayCopy && r.reason === "customer_in_trash" ? "c5432.rej.inTrash.customerOffice" : !mayCopy && r.reason === "lead_in_trash" ? "c5432.rej.inTrash.leadOffice" :
  // a refusal we can explain: its own words (outboxRejected REJECT_REASONS)
  r.reason ? rejectReasonKey(r.reason, r.kind) :
  // settings changed by someone else first: not «the module is off» — read again, make the change again (review #374 №3)
  r.kind === "module.saveSettings" ? "sync.rejected.settingsHint" : r.what !== "module" ? "sync.rejected.hint" : canOpen(role, r.href) ? "sync.rejected.moduleHint" : "sync.rejected.moduleHintAsk";
/** «Открыть» on a refused change: only where this role may go (a module's card for a tech: nowhere — review M5a №3) */
export const rejectedOpens = (r: Pick<RejectedOp, "href">, role: Role) => canOpen(role, r.href);
/** the day the phone stops keeping a refused change (30 days after it was refused); null — the time is unreadable (such a record stays) */
export const rejectedKeepUntil = (at: string): number | null => {
  const t = Date.parse(at);
  return Number.isNaN(t) ? null : t + REJECTED_KEEP_MS;
};

/** #2066 «Клиента нет дома» to plan again: the latest no-show of each job / lead, while nothing happened after it (no
 *  visit of the same job / lead later than it — open, done or cancelled: once a new visit is booked the no-show is
 *  answered) and the job / lead is still open (a job waiting for a date or in progress; a lead in contact). One card
 *  per job / lead — it stands for its «Запланировать» / «нет шага» card. */
export function noShowsToPlan(db: Pick<DB, "visits" | "cancelledVisits" | "jobs" | "leads">): CancelledVisit[] {
  const latest = new Map<string, CancelledVisit>();
  for (const v of db.cancelledVisits ?? []) {
    if (v.cancelReason !== "no_show") continue;
    const key = v.jobId ? `j:${v.jobId}` : v.leadId ? `l:${v.leadId}` : null;
    if (!key) continue;
    const had = latest.get(key);
    if (!had || had.cancelledAt < v.cancelledAt) latest.set(key, v);
  }
  const same = (a: Pick<CancelledVisit, "jobId" | "leadId">, b: Pick<CancelledVisit, "jobId" | "leadId">) => (a.jobId ? a.jobId === b.jobId : !!a.leadId && !b.jobId && a.leadId === b.leadId);
  const later = (v: CancelledVisit) => [...db.visits, ...(db.cancelledVisits ?? [])].some((o) => o.id !== v.id && same(v, o) && o.start > v.start);
  return [...latest.values()].filter((v) => {
    if (later(v)) return false;
    if (v.jobId) {
      const j = db.jobs.find((x) => x.id === v.jobId);
      return !!j && (j.status === "unscheduled" || j.status === "in_progress") && !db.visits.some((o) => o.jobId === j.id && isOpenVisit(o));
    }
    const l = db.leads.find((x) => x.id === v.leadId);
    return !!l && l.status === "replied" && !l.archivedAt && !db.visits.some((o) => o.leadId === l.id && isOpenVisit(o));
  });
}

/**
 * #5124 (orchestrator 23.12, from the CRM review): the order of «Требует действия» — the Home's card and «Все» are one list.
 * 0 money the server refused → 1 the client waits for our reply → 2 today's visit late or without a tech → 3 deposit and overdue
 * → 4 estimates → 5 the rest; inside a tier — `score`.
 */
export function attentionTier(it: Pick<AttentionItem, "kind" | "label"> & { chip?: string }): number {
  // #5646: an opening of a lead that still waits for a reply stands where «Ответить» stood
  if (it.kind === "leadAsk") return it.chip === "inbox.waiting" ? 1 : 5;
  if (it.kind === "docAsk") return 3;
  switch (it.kind) {
    case "rejected": return 0;
    case "lead": return 1;
    case "late": return 2;
    case "unassigned": return it.label === "att.unassigned" ? 2 : 5;
    case "deposit":
    case "overdue": return 3;
    case "estimate":
    case "estimateSign":
    case "estimateExpired":
    case "estimateUnsent":
    case "estimateDeclined": return 4;
    default: return 5;
  }
}
export const byUrgency = (a: AttentionItem, b: AttentionItem): number => attentionTier(a) - attentionTier(b) || b.score - a.score;

/** #5505: «Разобрать» opened from a card of the Home stands on that reason; no such reason any more — the queue as it is */
export function pinFirst(items: AttentionItem[], id: string | undefined): AttentionItem[] {
  const at = id ? items.findIndex((x) => x.id === id) : -1;
  return at > 0 ? [items[at]!, ...items.slice(0, at), ...items.slice(at + 1)] : items;
}

/** "Требует внимания" / triage queue: everything that needs a human decision now, most urgent first. */
/** #5381: how long a changed estimate may wait for its send before it is a reason */
const UNSENT_AFTER_MS = 24 * 3600_000;
/** #5646: «Позже» does not outlast the client coming back — a call or a message after it was pressed */
function clientCameBack(db: DB, x: AttentionItem): boolean {
  if (x.kind !== "lead" && x.kind !== "leadAsk") return false;
  const at = db.attentionSnoozes?.find((s) => s.itemId === x.id)?.at;
  const back = db.leads.find((l) => l.id === x.refId)?.lastInboundAt;
  return !!at && !!back && back > at;
}

/** a refused money change is always first: above every other score (a lead waiting N minutes is 1000 + N, review #263 №1) */
export const REJECTED_SCORE = Number.MAX_SAFE_INTEGER;
export function buildAttention(db: DB, role: Role = "director", now: number = Date.now(), extra: { rejected?: readonly RejectedOp[]; mode?: Mode } = {}): AttentionItem[] {
  const out: AttentionItem[] = [];
  /** leads whose estimate has its own «без ответа» card (#2802: one card for the pair lead + estimate) */
  const pairedLeads = new Set<string>();
  /** #5632: leads whose step is not «remind» about what went out (a new estimate to send): the card of that step, never the old estimate's */
  const insteadOfRemind = new Map<string, AttentionItem>();
  // a money change the server refused (the store's list — the signed-in person's own): first, the phone showed it as done
  for (const r of extra.rejected ?? []) {
    // #5505: who changed the estimate, as far as it is known
    const said = conflictLabel(db, r);
    out.push({
      // the right to copy is the role's alone (access.canCopyRejectedEstimate looks at the role and his visits, never at the mode), so «cloud» here
      // gives the same answer as the window's `store.mode` (#2674 Ж2)
      id: `rej-${r.id}`, kind: "rejected", refId: r.id, name: "", label: said?.key ?? rejectedLabel(r), params: r.what === "module" ? { count: r.count ?? 0 } : { ...said?.params }, chip: "att.rejectedChip",
      status: "bad", amountCents: r.amountCents, score: REJECTED_SCORE, href: r.href, ...(r.what === "module" || r.reason ? { hint: rejectedHint(r, role, r.again ? !!resendChain(db, role, r.again.parent, now) : r.estimateEdit ? mayCopyRejected(db, { role, mode: "cloud", me: db.me }, r, now) : true) } : {}),
      ...(r.estimateEdit && rejectedKeepUntil(r.at) != null ? { hintUntil: rejectedKeepUntil(r.at)! } : {}),
    });
  }
  // Leads by "whose turn" (docs/14-leads-spec.md §3.2, §7.4): reply · remind · lost or wait? · no step · back from snooze.
  const st = leadSettingsOf(db.company);
  // the client signed the estimate: the company owes the next step, «remind the client» would be wrong (E2b-2)
  const clientSignedLead = new Set(db.estimates.filter((e) => e.status === "awaiting_countersign" && e.leadId).map((e) => e.leadId!));
  // the office hands over what a person who is not at work any more had (docs/specs/22 §2): sales works leads too
  const office3 = role === "director" || role === "dispatcher" || role === "sales";
  // «Осмотр прошёл — сметы нет» (docs/specs/03 §13): the office and sales (they make estimates); a tech does not see it.
  // A lead gets it only when it has no other card (one card per lead).
  const noEst = office3
    ? inspectionsNoEstimate(db, now, st.inspectionNoEstimateDays, businessHoursOf(db.company), companyTz(db.company))
    : [];
  const noEstLead = new Map(noEst.filter((x) => x.lead).map((x) => [x.lead!.id, x]));
  // #2066 «Клиента не было дома»: the people who plan (director, dispatcher); the card stands for the job's / lead's own
  const noShows = canPlan([role]) ? noShowsToPlan(db) : [];
  const noShowJob = new Set(noShows.filter((v) => v.jobId).map((v) => v.jobId!));
  const noShowLead = new Map(noShows.filter((v) => !v.jobId && v.leadId).map((v) => [v.leadId!, v]));
  const noShowCard = (v: CancelledVisit, name: string, amountCents?: number): AttentionItem => ({
    id: `noshow-${v.id}`, kind: "visitNoShow", refId: (v.jobId ?? v.leadId)!, name, label: "noShow.att", params: { name, note: v.cancelText ?? "" },
    chip: "noShow.chip", status: "warn", amountCents, score: 940,
    href: v.jobId ? `/job/schedule?jobId=${v.jobId}` : `/lead/${v.leadId}`,
  });
  // a job's card here; a lead's — in the lead loop, as the lead's one card
  for (const v of noShows) {
    if (!v.jobId) continue;
    const job = db.jobs.find((j) => j.id === v.jobId)!;
    const p = db.properties.find((x) => x.id === job.propertyId);
    out.push(noShowCard(v, db.customers.find((c) => c.id === p?.customerId)?.name ?? "", foreignJob(db, job.id) ? undefined : job.amountCents));
  }
  for (const l of db.leads) {
    if (!canSeeLead(role, db.me, l)) continue;
    const turn = leadTurn(db, l, st, now);
    const before = out.length;
    // #5646: a question hangs — «Отправили?» is the lead's one card, whatever else would stand there
    const asked = turn.kind !== "done" && turn.kind !== "snoozed" && !l.archivedAt ? pendingOpen(db, l, db.me) ?? colleagueOpen(db, l, db.me) : undefined;
    if (asked) {
      const m = turn.kind === "reply" ? turn.minutes : 0;
      // a colleague's opening says whose it is — never «Отправили?» to one who did not send
      const mine = asked.memberId === db.me;
      const peer = db.members.find((x) => x.id === asked.memberId)?.name.split(" ")[0] ?? "—";
      out.push({
        id: `lead-${l.id}`, kind: "leadAsk", refId: l.id, name: l.name, label: mine ? `c5646.ask.${asked.channel}` : `c5646.peer.${asked.channel}`, params: { m, name: mine ? l.name : peer, d: 0, source: sourceName(db, l.sourceId) },
        chip: turn.kind === "reply" ? "inbox.waiting" : "c5646.chip", status: turn.kind === "reply" ? turn.status : "warn", score: turn.kind === "reply" ? 1000 + m : 660,
      });
      continue;
    }
    // open, not snoozed (leadTurn: done / snoozed), not archived; one card per lead
    if (office3 && goneId(db, l.assigneeId) && turn.kind !== "done" && turn.kind !== "snoozed" && !l.archivedAt) {
      if (turn.kind === "reply") {
        // a new lead: anyone in the office may answer — «Ответить» stays, the words say nobody owns it
        const m = turn.minutes;
        out.push({ id: `lead-${l.id}`, kind: "lead", refId: l.id, name: l.name, label: "fr7.leadReplyOrphan", params: { m, name: l.name, d: 0 }, chip: "inbox.waiting", status: turn.status, score: 1000 + m });
      } else {
        out.push({ id: `orph-${l.id}`, kind: "leadOrphan", refId: l.id, name: l.name, label: "fr7.leadOrphan", params: { name: l.name }, chip: "fr7.noOwnerChip", status: "warn", score: 870 });
      }
      continue;
    }
    // #2066: the no-show card is this lead's one card (a new message from the client comes instead; snoozed — none)
    const ns = noShowLead.get(l.id);
    if (ns && turn.kind !== "reply") {
      if (turn.kind !== "snoozed" && turn.kind !== "done") out.push(noShowCard(ns, l.name));
      continue;
    }
    if (isBackFromSnooze(l, now) && turn.kind !== "reply") {
      out.push({ id: `back-${l.id}`, kind: "leadBack", refId: l.id, name: l.name, label: "att.leadBack", params: { name: l.name }, chip: "lead.backChip", status: "info", score: 630 });
    } else if (turn.kind === "reply") {
      const m = turn.minutes;
      out.push({
        id: `lead-${l.id}`, kind: "lead", refId: l.id, name: l.name, label: "att.lead", params: { m, name: l.name, d: 0 }, chip: "inbox.waiting",
        status: turn.status, score: 1000 + m,
      });
    } else if (turn.kind === "wait" && turn.action !== "none" && !clientSignedLead.has(l.id)) {
      const lost = turn.action === "lostOrWait";
      // #5632: the words of the card's own bar — the same step about the same estimate
      const x = leadNow(db, l, turn, { role, mode: extra.mode ?? "demo", me: db.me }, now);
      const why = leadDocWhy(x, turn);
      const todo = !lost && x.step === "module" ? x.modStep?.reasonKey : undefined;
      const todoChip = x.modStep?.kind === "update" ? "c5632.chip.update" : "c5632.chip.estimate";
      const item: AttentionItem = {
        id: `idle-${l.id}`, kind: "leadIdle", refId: l.id, name: l.name,
        label: lost ? "att.leadLostOrWait" : (todo ?? why?.att ?? "att.leadRemind"), params: { d: turn.days, name: l.name, ...(lost || todo ? {} : why?.params) },
        chip: lost ? "att.noReplyDays" : todo ? todoChip : (why?.chip ?? "att.noReplyDays"), status: turn.status, score: (lost ? 640 : 620) + turn.days,
      };
      if (!lost && (x.step === "send" || todo)) insteadOfRemind.set(l.id, item);
      out.push(item);
    } else if (turn.kind === "wait" && !clientSignedLead.has(l.id)) {
      // not due yet, but the old estimate may have its own card: it must not say «remind» over a new one
      const x = leadNow(db, l, turn, { role, mode: extra.mode ?? "demo", me: db.me }, now);
      const why = x.step === "send" ? leadDocWhy(x, turn) : undefined;
      const todo = x.step === "module" ? x.modStep?.reasonKey : undefined;
      const label = why?.att ?? todo;
      if (label) insteadOfRemind.set(l.id, { id: `idle-${l.id}`, kind: "leadIdle", refId: l.id, name: l.name, label, params: { d: turn.days, name: l.name, ...why?.params }, chip: why?.chip ?? (x.modStep?.kind === "update" ? "c5632.chip.update" : "c5632.chip.estimate"), status: "warn", score: 620 + turn.days });
    } else if (turn.kind === "noStep") {
      out.push({ id: `nostep-${l.id}`, kind: "leadNoStep", refId: l.id, name: l.name, label: "att.leadNoStep", params: { name: l.name }, chip: "lead.noNextStepShort", status: "warn", score: 610 });
    }
    if (out.length === before && noEstLead.has(l.id)) {
      out.push({ id: `noest-${l.id}`, kind: "inspectionNoEstimate", refId: l.id, name: l.name, label: "visitP2.att.noEstimate", params: { name: l.name }, chip: "visitP2.att.noEstimateChip", status: "warn", score: 680 });
    }
  }
  for (const x of noEst) {
    if (x.lead || !x.customerId) continue;
    const c = db.customers.find((y) => y.id === x.customerId);
    if (!c) continue;
    out.push({
      id: `noest-v-${x.v.id}`, kind: "inspectionNoEstimate", refId: c.id, name: c.name, label: "visitP2.att.noEstimate", params: { name: c.name },
      chip: "visitP2.att.noEstimateChip", status: "warn", score: 680, href: `/client/${c.id}`,
    });
  }
  // Visits (docs/specs/03 П3c): only the people who plan (director, dispatcher) — a tech or sales has nothing to do here.
  // «Не назначено» today and tomorrow; «Опаздывает» by one rule (schedule.ts lateKind), «on the way» does not clear it.
  // «today» and «tomorrow» are the company's calendar days, not the phone's (П4a); the threshold is the company's
  const tz = companyTz(db.company);
  const sch = scheduleSettingsOf(db.company);
  if (canPlan([role])) {
    // «Не назначено» today and tomorrow — the same rule as the block on top of the Plan (schedule.ts unassignedSoon)
    for (const { v, dd } of unassignedSoon(db, now, tz)) {
      const today = dd === 0;
      const { client } = visitWho(db, v);
      out.push({
        id: `un-${v.id}`, kind: "unassigned", refId: v.id, name: client, label: today ? "att.unassigned" : "late.unassignedTomorrow", params: { name: client },
        chip: today ? "st.unassigned" : "late.unassignedTomorrowChip", status: "warn", score: today ? 900 : 880,
      });
    }
    for (const v of db.visits) {
      if (!isOpenVisit(v) || !liveAssignees(v, db.members).length) continue;
      const dd = dayDiffIn(v.start, now, tz);
      // yesterday too: a visit of 11:50 PM is still running late after the company's midnight (lateToday decides)
      if (dd !== 0 && dd !== 1 && dd !== -1) continue;
      const { client, tech } = visitWho(db, v);
      const late = lateToday(v, db.members, now, sch, tz);
      if (late)
        out.push({ id: `late-${v.id}`, kind: "late", refId: v.id, name: tech, label: "att.late", params: { name: `${tech} → ${client}` }, chip: late === "en_route" ? "late.enRoute" : "late.notLeft", status: "warn", score: 850 });
    }
  }
  // «Не сделано» (docs/specs/08 §8, В4): one card per finished visit with required items or photos left undone — warn,
  // not red; until the office presses «Просмотрено» or the tech finishes them. Visits before the company turned
  // checklists on (checklistSince) are left alone. The office only (the same who may press «Просмотрено»).
  // an old server (no checklist migration): no checklistSince, no «Просмотрено» — no cards at all, not a flood of old visits
  if (canReview(role) && !db.checklistLegacy) {
    const vs = visitSettings(db);
    for (const v of db.visits) {
      if (v.checklistReviewedAt) continue;
      const n = missedCount(visitMissed(v, vs, db.checklistTemplates ?? [], db.company?.checklistSince));
      if (!n) continue;
      const { client } = visitWho(db, v);
      const date = new Date(v.start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz });
      out.push({ id: `miss-${v.id}`, kind: "visitMissed", refId: v.id, name: client, label: "chk2b.att.missed", params: { name: client, date, n }, chip: "chk2b.att.chip", status: "warn", score: 620 });
    }
  }
  for (const j of db.jobs) {
    if (j.status !== "unscheduled" || db.visits.some((v) => v.jobId === j.id) || noShowJob.has(j.id)) continue;
    const p = db.properties.find((x) => x.id === j.propertyId);
    const c = db.customers.find((x) => x.id === p?.customerId);
    out.push({ id: `sch-${j.id}`, kind: "schedule", refId: j.id, name: c?.name ?? "", label: "att.toSchedule", params: { name: c?.name ?? "" }, chip: "st.toSchedule", status: "warn", amountCents: j.amountCents, score: 950 });
  }
  // «Работа выполнена?» — to the office only (owner, admin, office); the technician is never asked (13 §3.4.1)
  if (role === "director" || role === "dispatcher") {
    for (const j of db.jobs) {
      if (!jobAwaitingClose(db, j)) continue;
      const c = db.customers.find((x) => x.id === (j.customerId ?? db.properties.find((p) => p.id === j.propertyId)?.customerId));
      out.push({ id: `done-${j.id}`, kind: "jobDone", refId: j.id, name: c?.name ?? "", label: "job3.att.done", params: { name: c?.name ?? "", title: j.title }, chip: "job3.att.doneChip", status: "info", amountCents: j.amountCents, score: 900 });
    }
    // #2048: done, and part of the job's price is still not on any invoice (the engine's contract statement: price −
    // invoiced). #2061 (rule А, the lead 18.11): the contract's own invoices only — deposit / progress / final, as the
    // server's app.job_contract_billed; a standalone or recurring one is extra work and does not cover the contract.
    // It goes away when contract invoices cover the price. A visit closed with no payment (#2018) lands here too.
    const done = db.jobs.filter((j) => j.status === "done" && Number.isFinite(j.amountCents) && j.amountCents > 0);
    if (done.length) {
      const byJob = new Map<ID, typeof db.invoices>();
      for (const i of db.invoices) if (i.jobId && isContractKind(i.kind)) byJob.set(i.jobId, [...(byJob.get(i.jobId) ?? []), i]);
      for (const j of done) {
        const left = contractStatement(j.amountCents, byJob.get(j.id) ?? [], jobCreditCents(db, j.id)).toInvoice;
        if (!(left > 0)) continue;
        const c = db.customers.find((x) => x.id === (j.customerId ?? db.properties.find((p) => p.id === j.propertyId)?.customerId));
        out.push({ id: `noinv-${j.id}`, kind: "jobNotInvoiced", refId: j.id, name: c?.name ?? "", label: "att.notInvoiced", params: { name: c?.name ?? "", title: j.title }, chip: "att.notInvoicedChip", status: "warn", amountCents: left, score: 820 });
      }
    }
  }
  // a task of a person who is not at work: its own card, it opens the task's subject (never the general list)
  if (office3) {
    for (const x of db.tasks) {
      if (x.doneAt || !goneId(db, x.assigneeId)) continue;
      const late = !!x.dueAt && Date.parse(x.dueAt) < now;
      out.push({
        id: `torph-${x.id}`, kind: "taskOrphan", refId: x.subjectId, subject: x.subjectType, name: x.title, label: "fr7.taskOrphan", params: { name: x.title },
        chip: "fr7.noAssigneeChip", status: "warn", score: late ? 865 : 860,
      });
    }
  }
  // «valid until» is a calendar day of the company (the server decides by it too)
  const today = dayKeyIn(now, tz);
  // #4989 п.3 (founder 20.12: «отправил estimate с просьбой депозита — на следующий день должно гореть красным, что мне нужно с ним
  // связаться»): one red line per estimate, from the next day of the company, for those who see the invoices (office3).
  // Sent, unsigned — from the send (`lastSentAt` after an edit, as «Без ответа»). Signed (review of #5010 by shift 66): the signing
  // (estimateSign / execute_estimate) makes the job and its deposit invoice at once — the line is by that invoice (unpaid, counted
  // from the signing: the client has that day to pay), it opens the invoice, and the invoice's own «просрочен» goes (one line, not two)
  const deposits = new Map<string, AttentionItem>();
  const depositInvoices = new Set<string>();
  for (const e of office3 ? db.estimates : []) {
    if (e.moneyHidden || (e.status !== "sent" && e.status !== "approved") || !((e.depositCents ?? 0) > 0)) continue; // #4986: not his deal
    // a cancelled job counts too (review of 11075ca): its money stays in it, never a line back on the estimate
    const job = jobOfEstimate(db, e.id);
    const inv = e.status === "approved" && job ? db.invoices.find((i) => i.jobId === job.id && i.kind === "deposit") : undefined;
    // a job without a deposit invoice (paid or billed another way), a sent estimate with a job — the money lives in the job
    if (job ? !inv || inv.paidCents >= inv.totalCents : !!e.depositPaidAt) continue;
    const sent = e.sentAt ?? e.lastSentAt;
    const from = e.status === "approved" ? (e.approvedAt ?? sent) : sent;
    if (!from || dayKeyIn(from, tz) >= today) continue;
    if (e.status === "sent" && e.validUntil && e.validUntil < today && !e.linkRevokedAt) continue; // «Истекла» says it
    const who = db.customers.find((x) => x.id === e.customerId)?.name ?? "";
    if (inv) depositInvoices.add(inv.id);
    deposits.set(e.id, {
      id: `dep-${e.id}`, kind: "deposit", refId: e.id, name: who, label: e.status === "sent" ? "att.depositSent" : "att.deposit", params: { name: who },
      chip: "att.depositChip", status: "bad", amountCents: inv ? invoiceOwes(inv) : e.depositCents, score: inv && isOverdue(inv.dueDate, now, tz) ? Math.max(810, 800 + daysOverdue(inv.dueDate, now, tz)) : 810, ...(inv ? { href: `/invoice/${inv.id}` } : {}),
    });
  }
  // overdue invoices: those with «Счета» (owner, admin, office, sales — as RLS invoices_select); never the technician,
  // not even for his own jobs: he does not chase the client's money (15-flows §4 q.3 — by default no)
  for (const i of office3 ? db.invoices : []) {
    if (i.paidCents >= i.totalCents || depositInvoices.has(i.id)) continue;
    if (!isOverdue(i.dueDate, now, tz)) continue;
    const d = daysOverdue(i.dueDate, now, tz);
    const c = db.customers.find((x) => x.id === i.customerId);
    out.push({ id: `inv-${i.id}`, kind: "overdue", refId: i.id, name: c?.name ?? "", label: "att.overdue", params: { name: c?.name ?? "" }, chip: "st.overdue", status: "bad", amountCents: invoiceOwes(i), score: 800 + d });
  }
  const office = role === "director" || role === "dispatcher";
  for (const e of db.estimates) {
    // #4986 PR-3: another person's deal of a salesman — not his to remind, sign or collect (the author and the office have it)
    if (e.moneyHidden) continue;
    const c0 = db.customers.find((x) => x.id === e.customerId);
    const who = c0?.name ?? "";
    // the client signed → «sign the contract», only for those who may sign for the company
    if (e.status === "awaiting_countersign") {
      if (canCountersign(db, db.me))
        out.push({ id: `sign-${e.id}`, kind: "estimateSign", refId: e.id, name: who, label: "att.awaitingSign", params: { name: who }, chip: "att.awaitingSignChip", status: "warn", amountCents: e.pricesHidden ? undefined : e.approval?.totalCents ?? estimateCents(e), score: 960 });
      continue;
    }
    // declined by the company after the client signed: change it or close the lead (the lead itself does not change)
    if (e.status === "declined" && e.declinedText) {
      const lead = e.leadId ? db.leads.find((l) => l.id === e.leadId) : undefined;
      if (office && lead && !["won", "lost", "declined"].includes(lead.status) && !lead.archivedAt)
        out.push({ id: `decl-${e.id}`, kind: "estimateDeclined", refId: e.id, name: who, label: "att.declined", params: { name: who, text: e.declinedText }, chip: "att.declinedChip", status: "warn", amountCents: estimateCents(e), score: 640 });
      continue;
    }
    // #5381: from the edit. Only taken back to change («Не подписывать — изменить») — nothing yet: the moment it was taken back is not kept
    if (draftWentOut(e)) {
      const lead = e.leadId ? db.leads.find((l) => l.id === e.leadId) : undefined;
      const since = changedAfterSend(e) ? Date.parse((e.doc?.savedAt ?? e.savedAt)!) : now;
      // #5632: a new estimate after it — that one is the step (the lead's button), not this one's changes
      const newer = e.leadId ? insteadOfRemind.get(e.leadId) : undefined;
      if (newer?.label === "c5632.att.sendNew") {
        if (!out.includes(newer)) out.push(newer);
        continue;
      }
      if (office3 && now - since >= UNSENT_AFTER_MS && !(lead && (["won", "lost", "declined"].includes(lead.status) || lead.archivedAt))) {
        if (e.leadId) pairedLeads.add(e.leadId);
        out.push({ id: `uns-${e.id}`, kind: "estimateUnsent", refId: e.id, name: who, label: "c5381.att", params: { name: who }, chip: "c5381.attChip", status: "warn", amountCents: e.pricesHidden ? undefined : estimateCents(e), score: 690 });
      }
      continue;
    }
    // past «valid until», still unsigned: director and office; replaces «no reply N days» (no duplicate)
    if (e.status === "sent" && e.validUntil && e.validUntil < today && !e.linkRevokedAt) {
      if (office)
        out.push({ id: `exp-${e.id}`, kind: "estimateExpired", refId: e.id, name: who, label: "att.expired", params: { name: who }, chip: "att.expiredChip", status: "neutral", amountCents: estimateCents(e), score: 500 });
      continue;
    }
    const depLine = deposits.get(e.id);
    if (depLine) {
      if (e.leadId) pairedLeads.add(e.leadId);
      out.push(depLine);
      continue;
    }
    // review of #5010: after an edit of a sent estimate (a draft again — not here) and its new send, the moment is `lastSentAt`
    const sentAt = e.sentAt ?? e.lastSentAt;
    if (!office3 || e.status !== "sent" || !sentAt) continue;
    // #2802 (спека 68 В8, С8/С9): the company's own days (`remindDays` warn, `lostOrWaitDays` bad) — as the estimate's «Напомнить»
    // and the sign in the lists (listSigns.estimateSigns), counted from the last reminder of THIS estimate, else from the send
    const sign = estimateSigns({ ...e, sentAt }, now, estimateWaitOf(db, { id: e.id, sentAt }, st))[0];
    if (!sign) continue;
    const instead = e.leadId ? insteadOfRemind.get(e.leadId) : undefined;
    if (instead) {
      if (!out.includes(instead)) out.push(instead);
      continue;
    }
    const d = sign.params?.d ?? 0;
    const c = db.customers.find((x) => x.id === e.customerId);
    // one card for the pair lead + estimate: the estimate's (it has the sum and «Напомнить»); the lead's «напомнить» goes
    if (e.leadId) pairedLeads.add(e.leadId);
    out.push({ id: `est-${e.id}`, kind: "estimate", refId: e.id, name: c?.name ?? "", // #5632: a lead's estimate is named with the day it went, as on the lead's bar
      ...(e.leadId ? { label: "c5632.att.remind" as const, params: { d, name: c?.name ?? "", n: e.number || e.title, sentAt } } : { label: "att.estimate" as const, params: { d, name: c?.name ?? "" } }), chip: "att.noReplyDays", status: sign.tone, amountCents: estimateCents(e), score: 700 + d });
  }
  // #3867 (spec 82 §15.7): an open credit note — «Кредит-нота CN-… $X — вернуть или зачесть?» (the office); 30 days without a
  // move — up again («кредит лежит 30 дней — вернуть?»); a refund by it that did not go through — its own words, first
  if (office) {
    for (const n of db.creditNotes ?? []) {
      if (n.status !== "open") continue;
      const left = creditLeft(n);
      if (!(left > 0)) continue;
      const c = db.customers.find((x) => x.id === n.customerId);
      const who = c?.name ?? "";
      // days without a move: from its last refund or credit, else from its birth (code review К1 Ж1, #5161)
      const days = daysSince(creditLastMove(db, n));
      const state = creditState(db, n);
      // «в следующий счёт» waits by itself — until it has waited 30 days with no invoice to take it (never a forever credit)
      if (n.autoCredit && days < CREDIT_STALE_DAYS && !state.failed) continue;
      const params = { name: who, number: n.number, amount: moneyText(left), d: days };
      const item = { id: `cn-${n.id}`, kind: "creditNote" as const, refId: n.id, name: who, params, chip: state.label, status: state.name, amountCents: left };
      // #5161: «вернём деньгами» — the step is the refund, not the choice
      const stale = days >= CREDIT_STALE_DAYS;
      if (state.failed) out.push({ ...item, label: "cn.att.failed", score: 850 });
      else if (n.payBack) out.push({ ...item, label: "c5161.att.payBack", score: stale ? 780 + Math.min(days, 99) : 740 });
      else if (stale) out.push({ ...item, label: "cn.att.stale", score: 780 + Math.min(days, 99) });
      else out.push({ ...item, label: "cn.att.open", score: 740 });
    }
  }
  // #1431: one reason per visit whose photos the cloud did not take (they are only on the phone that made them)
  const failedBy = new Map<string, number>();
  for (const f of failedPhotos(db)) failedBy.set(f.visitId, (failedBy.get(f.visitId) ?? 0) + 1);
  for (const [visitId, n] of failedBy) {
    const v = db.visits.find((x) => x.id === visitId);
    const name = v ? visitContext(db, v).customer?.name ?? "" : "";
    // which visit (a client may have several): its date, as «Не сделано» says it
    const date = v ? new Date(v.start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz }) : "";
    out.push({ id: `photo-${visitId}`, kind: "photoFailed", refId: visitId, name, label: "photoUp.att", params: { n, name, date }, chip: "photoUp.chip", status: "bad", score: PHOTO_FAILED_SCORE });
  }
  out.push(...priceRecalcItems(db, role, now, extra.mode));
  // #2097: a reason the office put off («Позже») is not shown — nor counted — until its day; then it is back by itself
  // #4312: the lead's «напомнить» goes whenever its estimate has the card — in any order the items were built
  // #4986 PR-3: a job of another person's deal of a salesman keeps its card (a visit, the plan) — without a sum (it is not real there)
  const shown = out.map((x) => (x.amountCents !== undefined && JOB_KINDS.has(x.kind) && foreignJob(db, x.refId) ? { ...x, amountCents: undefined } : x));
  // #5646 §7: a reminder of an invoice or a sent estimate whose window was only opened — the document's one card, also where
  // nothing else would stand yet (not overdue, sent today)
  const docAsks = new Map<string, DocOpen>();
  for (const o of db.docOpens ?? []) {
    if (o.memberId !== db.me) continue;
    const asked = pendingDocOpen(db, o.docType, o.docId, db.me);
    if (asked) docAsks.set(o.docId, asked);
  }
  if (docAsks.size) {
    for (let i = shown.length - 1; i >= 0; i--) if (docAsks.has(shown[i]!.refId)) shown.splice(i, 1);
    for (const [id, o] of docAsks) {
      const doc = o.docType === "invoice" ? db.invoices.find((x) => x.id === id)! : db.estimates.find((x) => x.id === id)!;
      const name = db.customers.find((c) => c.id === doc.customerId)?.name ?? "";
      shown.push({
        id: `${o.docType === "invoice" ? "inv" : "est"}-${id}`, kind: "docAsk", refId: id, name, label: `c5646.ask.${o.channel}`, params: { name, source: "" },
        chip: "c5646.chip", status: "warn", score: 810, href: `/${o.docType}/${id}`,
      });
    }
  }
  // #5646 §3: while the question hangs it is the lead's one card — its estimates' cards wait (today's late visit stays)
  const askedLeads = new Set(shown.filter((x) => x.kind === "leadAsk").map((x) => x.refId));
  const askedEstimates = new Set(db.estimates.filter((e) => e.leadId && askedLeads.has(e.leadId)).map((e) => e.id));
  return shown.filter((x) => !(x.kind !== "leadAsk" && x.kind !== "late" && (askedEstimates.has(x.refId) || askedLeads.has(x.refId)))).filter((x) => !(x.kind === "leadIdle" && pairedLeads.has(x.refId)) && (!isSnoozed(db, x.id, now) || clientCameBack(db, x))).sort(byUrgency);
}

/** the kinds whose refId is a job */
const JOB_KINDS: ReadonlySet<AttentionKind> = new Set(["schedule", "jobDone", "jobNotInvoiced"]);

/** #1807: below an estimate without a reply (700 +) and an inspection without an estimate (680): a price, not a client */
export const PRICE_RECALC_SCORE = 650;
/** how long a replaced price may stay a reason (the item's own history keeps it) */
export const PRICE_RECALC_DAYS = 7;
/**
 * #1807 (spec 53 §5.3б п.4): one reason per material whose sent price the server replaced with the one from its cost, the
 * last of the past 7 days. Only who sees our costs (the rows come only to them — catalog_price_recalc's RLS — and not to a
 * tech in any case). The words: who sent what, what stayed and why.
 * #5505 (founder 29.12: «я открываю, смотрю, и оно не исчезает»): only while there is something to decide — the two prices
 * differ by more than a cent (a rounding is nothing) and the item still has the price the server kept (any later change of
 * the price answers it). «Понятно» puts the card away for good (attentionSnooze ACKED_UNTIL); its id is the record's, so a
 * newer note of the same item is a new card. Two items of one name are told apart as the price list tells them (in English,
 * rule 7: part names). An item another took over (mergedInto) is not in the price list — no card.
 */
/** `mode`: the store's (the screens pass it); a pure caller without one — the demo's rule */
export function priceRecalcItems(db: Pick<DB, "priceRecalc" | "catalog" | "members" | "costsVisible">, role: Role, now: number, mode: Mode = "demo"): AttentionItem[] {
  // a cache that is not a list (an old or broken one) is no reason
  // #1837: who sees our costs (features/access.ts) — the tech view never
  if (!seeCosts(db, role, mode) || !Array.isArray(db.priceRecalc) || !db.priceRecalc.length) return [];
  const since = now - PRICE_RECALC_DAYS * 864e5;
  const last = new Map<ID, NonNullable<DB["priceRecalc"]>[number]>();
  for (const r of db.priceRecalc) {
    if (!(Date.parse(r.at) >= since)) continue;
    const had = last.get(r.itemId);
    if (!had || Date.parse(r.at) > Date.parse(had.at)) last.set(r.itemId, r);
  }
  const out: AttentionItem[] = [];
  // counted only when there is a card to name: the whole price list is read for it
  let nameOf: ReturnType<typeof listNames> | undefined;
  for (const r of last.values()) {
    const item = db.catalog.find((c) => c.id === r.itemId);
    if (!item || mergedInto(item) || item.priceCents !== r.serverCents || Math.abs(r.sentCents - r.serverCents) <= 1) continue;
    const name = (nameOf ??= listNames(usableItems(db.catalog), tFor("en")))(item);
    const who = (r.by && db.members.find((m) => m.id === r.by)?.name) || "";
    out.push({
      id: `recalc-${r.id}`, kind: "priceRecalc", refId: r.itemId, name,
      // the short line of the Home and of «Все» (whole on 390); why — on the card of «Разобрать» (triage.tsx)
      label: "price.recalc.att",
      params: { name, who, sent: moneyText(r.sentCents), kept: moneyText(r.serverCents) },
      chip: "price.recalc.chip", status: "info", score: PRICE_RECALC_SCORE,
    });
  }
  return out;
}

