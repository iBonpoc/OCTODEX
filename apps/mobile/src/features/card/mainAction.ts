/**
 * Card template logic (#4692; docs/design/2026-12-18-cards/SPEC.md «Main button by status»). Pure functions, no view:
 * the card screens compute the facts from the store (rights included: canPlan, canCountersign, seeCosts, «on the visit»)
 * and render what these return. Unit-tested in test/cardMainAction.test.ts.
 *
 *   leadMain … clientMain — the one yellow button of the bottom bar (null = no main button; the hint says why when it matters)
 *   cardHint    — the one-line hint above the bar: why the main button is what it is. It never repeats the status line
 *                 under the title («opened 2× · 3 days ago», «12 days late», the visit time live there)
 *   moneyView   — which sums this person sees: a tech collects payment (the job's / invoice's balance, «Collect $X»), but never
 *                 sees profit or the client's totals (founder 18.12: «Да, мастер может принимать оплату.»)
 *   statusMenu  — every status, nothing removed for the office; a role that can never set one does not see it (DS §12.2а п.5);
 *                 not now — the item stays with the reason and the step that fixes it (rule 33); Lost / Declined / Do not
 *                 service ask a reason; a manual change gives the store's `undo` on the «Вернуть» toast (`motion.toastUndoMs`)
 *   routeAction — Route: one address — go; several (client, lead) — ask which; none — «Add address»
 *   pickMainLabel — «Remind Maria» when it fits the button, else «Remind» (both strings come from i18n, never glued here)
 *
 * Statuses — only the real ones (docs/15-story-map.md §5, data/types.ts). A cancelled job is not a status of the app
 * (`db.cancelledJobs`): its screen does not ask here.
 */
import { motion, type StatusName } from "@octo/design-tokens";
import type { CustomerStatus, EstimateStatus, JobStatus, LeadStatus, Role, VisitStep } from "@/data/types";
import { CUSTOMER_STATUSES, ESTIMATE_STATUSES, JOB_STATUSES, LEAD_STATUSES } from "@/data/types";
import { canBill } from "@/features/billRights";
import { canPlan } from "@/features/schedule";
import { buttonNeed } from "@/ui/pairLayout";

export type CardKind = "lead" | "estimate" | "job" | "invoice" | "client";

/** What the main button does. `name` — the contact's first name for «Remind <name>»; `cents` — the sum for «Collect $X». */
export type MainAction =
  | { key: "book_visit" }
  | { key: "on_my_way" }
  | { key: "start_measurement" }
  | { key: "create_estimate" }
  | { key: "send" }
  | { key: "remind"; name?: string }
  | { key: "schedule_job" }
  | { key: "open_job" }
  | { key: "sign" }
  | { key: "collect"; cents: number }
  | { key: "revise" }
  | { key: "schedule" }
  | { key: "reschedule" }
  | { key: "arrived" }
  | { key: "start" }
  | { key: "finish_visit" }
  | { key: "mark_done" }
  | { key: "create_invoice" }
  | { key: "new_estimate" }
  | { key: "restore" };
export type MainKey = MainAction["key"];

const isTech = (role: Role) => role === "tech";
/** office work — plan, remind: director and dispatcher (schedule §8.1, S20) */
const isOffice = (role: Role) => canPlan([role]);

/** Today's visit as the card sees it: its step, whether this person is on it, and its problem for the office. */
export interface VisitToday {
  step: VisitStep;
  /** this person is assigned to the visit */
  onVisit: boolean;
  /** late / missed (visitStatus.visitProblem): the office gets «Reschedule» (visitStatus.startStepOf) */
  problem?: "late" | "missed" | null;
}
/** the step of today's visit for this person; undefined — not his step (the office off the visit with no problem) */
function visitStep(v: VisitToday | undefined, role: Role, payableCents: number): MainAction | undefined {
  if (!v) return undefined;
  if (isOffice(role) && (v.problem === "missed" || (v.problem === "late" && !v.onVisit))) return { key: "reschedule" };
  if (!v.onVisit) return undefined;
  switch (v.step) {
    case "scheduled":
      return { key: "on_my_way" };
    case "en_route":
      return { key: "arrived" };
    case "on_site":
      return { key: "start" };
    case "working":
    case "paid":
      return { key: "finish_visit" };
    case "signed":
      return payableCents > 0 ? { key: "collect", cents: payableCents } : { key: "finish_visit" };
    default:
      return undefined;
  }
}

/* ---------- lead ---------- */
export interface LeadFacts {
  status: LeadStatus;
  role: Role;
  firstName?: string;
  /** today's estimate visit of the lead */
  visitToday?: VisitToday;
  /** a draft estimate worth sending (> $0, leads.hasEstimateWork) */
  draftToSend?: boolean;
  /** the client has a phone or an email: «Remind» leads somewhere */
  reachable?: boolean;
  /** won: the job already has a visit */
  jobScheduled?: boolean;
}
/**
 * new / replied → Book visit (SPEC, founder 18.12); booked → Create estimate (Send when a draft is ready; a module's step from
 * its thing is the same «Create estimate»); on the visit day, for the one on it: On my way → Start measurement → Create estimate;
 * estimate_sent → Remind <name> (office, reachable client); won → Schedule job (office) / Open job once scheduled;
 * lost / declined → none (back — the status menu).
 */
export function leadMain(f: LeadFacts): MainAction | null {
  switch (f.status) {
    case "new":
    case "replied":
      return { key: "book_visit" };
    case "booked": {
      if (f.draftToSend) return { key: "send" };
      const v = f.visitToday;
      if (v?.onVisit && v.step === "scheduled") return { key: "on_my_way" };
      if (v?.onVisit && v.step === "en_route") return { key: "start_measurement" };
      return { key: "create_estimate" };
    }
    case "estimate_sent":
      return isOffice(f.role) && f.reachable !== false ? { key: "remind", name: f.firstName } : null;
    case "won":
      if (f.jobScheduled) return { key: "open_job" };
      return isOffice(f.role) ? { key: "schedule_job" } : null;
    default:
      return null;
  }
}

/* ---------- estimate ---------- */
export interface EstimateFacts {
  status: EstimateStatus;
  role: Role;
  firstName?: string;
  depositCents?: number;
  depositPaid?: boolean;
  /** may send / revise this estimate (access.canMakeEstimateAt) */
  canSend: boolean;
  /** may sign for the company (estimateSign.canCountersign) */
  canCountersign: boolean;
  reachable?: boolean;
  /** approved: its job already has a visit */
  jobScheduled?: boolean;
}
/**
 * draft → Send; sent → Remind (office); awaiting_countersign → Sign (who may sign for the company); approved → Collect the
 * required unpaid deposit (anyone — a tech takes payment) else Schedule job (office) / Open job; declined → Revise.
 */
export function estimateMain(f: EstimateFacts): MainAction | null {
  switch (f.status) {
    case "draft":
      return f.canSend ? { key: "send" } : null;
    case "sent":
      return isOffice(f.role) && f.reachable !== false ? { key: "remind", name: f.firstName } : null;
    case "awaiting_countersign":
      return f.canCountersign ? { key: "sign" } : null;
    case "approved":
      if ((f.depositCents ?? 0) > 0 && !f.depositPaid) return { key: "collect", cents: f.depositCents! };
      if (f.jobScheduled) return { key: "open_job" };
      return isOffice(f.role) ? { key: "schedule_job" } : null;
    case "declined":
      return f.canSend ? { key: "revise" } : null;
    default:
      return null;
  }
}

/* ---------- job ---------- */
export interface JobFacts {
  status: JobStatus;
  role: Role;
  visitToday?: VisitToday;
  /** what can be taken now on its invoices (balance less a payment on the way — InvoiceCard); 0 — nothing */
  payableCents: number;
  /** part of the contract not invoiced yet (no invoice, or the deposit paid and the rest not billed) */
  unbilled: boolean;
}
/**
 * unscheduled → Schedule (office); today's visit, for the one on it → On my way → Arrived → Start → Finish visit (after the
 * signature: Collect $X); the office — Reschedule when late (off the visit) or missed; in_progress → Mark done (office:
 * `complete_job`); done → Collect $X when there is a balance, else Create invoice when something is not billed (office).
 * A scheduled job with no visit today has no main button (Call · Text · Route stay).
 */
export function jobMain(f: JobFacts): MainAction | null {
  if (f.status === "unscheduled") return isOffice(f.role) ? { key: "schedule" } : null;
  if (f.status === "done") {
    if (f.payableCents > 0) return { key: "collect", cents: f.payableCents };
    return f.unbilled && canBill(f.role) ? { key: "create_invoice" } : null;
  }
  const step = visitStep(f.visitToday, f.role, f.payableCents);
  if (step) return step;
  if (f.status === "in_progress" && canBill(f.role)) return { key: "mark_done" };
  return null;
}

/* ---------- invoice ---------- */
export interface InvoiceFacts {
  void: boolean;
  /** what can be taken now (balance less a payment on the way) */
  payableCents: number;
  overdue: boolean;
  role: Role;
  firstName?: string;
  reachable?: boolean;
}
/**
 * void → none; nothing to take → none (Send receipt stays in «⋯»); overdue → Remind <name> (office, reachable client);
 * else Collect $X. A tech on site collects even an overdue invoice — reminding is the office's job.
 */
export function invoiceMain(f: InvoiceFacts): MainAction | null {
  if (f.void || f.payableCents <= 0) return null;
  if (f.overdue && isOffice(f.role) && f.reachable !== false) return { key: "remind", name: f.firstName };
  return { key: "collect", cents: f.payableCents };
}

/* ---------- client ---------- */
export interface ClientFacts {
  role: Role;
  status: CustomerStatus;
  /** a visit of this client starts within the next 2 h and this person is on it */
  visitSoonOnIt: boolean;
  debtCents: number;
  /** the person may make an estimate here (access.canMakeEstimateAt) */
  canEstimate: boolean;
}
/**
 * archived → Restore (office); do_not_service → none (no new work — the hint says why); visit in the next 2 h, on it →
 * On my way; debt → Collect $X (never for a tech: the client's debt is not his); else New estimate.
 */
export function clientMain(f: ClientFacts): MainAction | null {
  if (f.status === "archived") return isOffice(f.role) ? { key: "restore" } : null;
  if (f.status === "do_not_service") return null;
  if (f.visitSoonOnIt) return { key: "on_my_way" };
  if (f.debtCents > 0 && !isTech(f.role)) return { key: "collect", cents: f.debtCents };
  return f.canEstimate ? { key: "new_estimate" } : null;
}

/* ---------- label ---------- */
/**
 * «Remind Maria» (an i18n key with {name}) when it fits the main button in one line, else «Remind» (the key without a name).
 * `width` — the button's measured width (the rest of the bar); the label's need — ui/pairLayout.buttonNeed, as ButtonPair.
 */
export function pickMainLabel(withName: string | undefined, plain: string, width: number): string {
  if (!withName || width <= 0) return plain;
  return buttonNeed(withName, false) <= width ? withName : plain;
}

/* ---------- hint above the bar ---------- */
export type CardHint =
  | { key: "lead_waiting"; minutes: number; decideMin: number; tone: StatusName }
  | { key: "estimate_no_reply"; days: number; validUntil?: string; tone: StatusName }
  | { key: "estimate_wait_office"; tone: StatusName }
  | { key: "invoice_due"; dueAt: string; lastReminderDays?: number; tone: StatusName }
  | { key: "leave_by"; at: string; driveMin: number; tone: StatusName }
  | { key: "client_overdue"; invoices: number; days: number; tone: StatusName }
  | { key: "client_no_service"; tone: StatusName };
export interface HintFacts {
  kind: CardKind;
  /** lead: minutes waiting for the first reply (leads.waitingMinutes), null once replied; decideMin — the company's setting */
  waitingMin?: number | null;
  decideMin?: number;
  /** estimate sent, no answer: days since sent, valid until (ISO date) */
  noReplyDays?: number;
  validUntil?: string;
  /** estimate awaiting the company's signature and this person may not sign */
  waitOfficeSign?: boolean;
  /** invoice with a balance: due date (ISO), days since the last reminder; overdue */
  dueAt?: string;
  lastReminderDays?: number;
  overdue?: boolean;
  /** job / client: today's visit of this person — when to leave and the drive */
  leaveAt?: string;
  driveMin?: number;
  /** client (office): overdue invoices and the oldest one's days */
  overdueInvoices?: number;
  overdueDays?: number;
  /** client: do not service */
  noService?: boolean;
}
/** One short line over the bar — why the main button is what it is (screens-1/2). Null when nothing is worth saying. */
export function cardHint(f: HintFacts): CardHint | null {
  const leave = (): CardHint | null => (f.leaveAt && f.driveMin != null ? { key: "leave_by", at: f.leaveAt, driveMin: f.driveMin, tone: "info" } : null);
  switch (f.kind) {
    case "lead":
      if (f.waitingMin == null || f.decideMin == null) return null;
      return { key: "lead_waiting", minutes: f.waitingMin, decideMin: f.decideMin, tone: f.waitingMin >= f.decideMin ? "bad" : "warn" };
    case "estimate":
      if (f.waitOfficeSign) return { key: "estimate_wait_office", tone: "info" };
      if (f.noReplyDays == null) return null;
      return { key: "estimate_no_reply", days: Math.max(0, f.noReplyDays), validUntil: f.validUntil, tone: "warn" };
    case "invoice":
      if (!f.dueAt) return null;
      return { key: "invoice_due", dueAt: f.dueAt, lastReminderDays: f.lastReminderDays, tone: f.overdue ? "bad" : "info" };
    case "job":
      return leave();
    case "client":
      if (f.noService) return { key: "client_no_service", tone: "bad" };
      if ((f.overdueInvoices ?? 0) > 0) return { key: "client_overdue", invoices: f.overdueInvoices!, days: f.overdueDays ?? 0, tone: "bad" };
      return leave();
  }
}

/* ---------- money a person sees ---------- */
export interface MoneyView {
  /** the job's / invoice's balance and «Collect $X» — a tech too (he takes payment on site) */
  collect: boolean;
  /** profit, margin, costs — only with access.seeCosts (the server's answer, the owner's «Мастер» view, sales with view_costs) */
  profit: boolean;
  /** client totals: lifetime, all jobs, the debt on the client card */
  clientTotals: boolean;
}
export function moneyView(role: Role, seeCosts: boolean): MoneyView {
  return { collect: true, profit: !isTech(role) && seeCosts, clientTotals: !isTech(role) };
}

/* ---------- status menu ---------- */
/** how long «Вернуть» stays after a manual status change (rule 5) */
export const UNDO_MS = motion.toastUndoMs;
export interface StatusItem {
  status: string;
  current: boolean;
  /** Lost / Declined / Do not service: a reason first */
  needsReason: boolean;
  /** not now: what is wrong and the step that fixes it (rule 33) — archive with a balance → collect first */
  blocked?: { why: "client_owes"; cents: number; fix: "collect" };
  /** a status that is an event (booked, sent, scheduled): the item opens that action, not a bare change (rule 6: «sent» means sent) */
  via?: "book" | "send" | "schedule";
}
export type MenuKind = "lead" | "estimate" | "job" | "client";
const STATUSES: { [K in MenuKind]: readonly string[] } = {
  lead: LEAD_STATUSES,
  estimate: ESTIMATE_STATUSES,
  job: JOB_STATUSES,
  client: CUSTOMER_STATUSES,
};
const REASON: { [K in MenuKind]: readonly string[] } = { lead: ["lost", "declined"], estimate: ["declined"], job: [], client: ["do_not_service"] };
const VIA: { [K in MenuKind]: Partial<Record<string, StatusItem["via"]>> } = {
  lead: { booked: "book", estimate_sent: "send" },
  estimate: { sent: "send" },
  job: { scheduled: "schedule" },
  client: {},
};
/** a role that can never set it by hand: the job's status and the client's are the office's (a tech walks the visit steps) */
function roleNever(kind: MenuKind, role: Role): boolean {
  if (kind === "job") return !isOffice(role);
  if (kind === "client") return isTech(role);
  return false;
}

/**
 * The status menu under the title. The invoice has none — its status follows the balance and its badge has no «⌄»
 * («Void» stays in «⋯», story-map §5). Whether the badge opens a menu at all — `hasStatusMenu`.
 */
export function statusMenu(kind: MenuKind, current: string, opts: { role: Role; debtCents?: number }): StatusItem[] {
  const never = roleNever(kind, opts.role);
  return STATUSES[kind]
    .filter((s) => s === current || !never)
    .map((s) => {
      const item: StatusItem = { status: s, current: s === current, needsReason: REASON[kind].includes(s) };
      const via = VIA[kind][s];
      if (via && s !== current) item.via = via;
      if (kind === "client" && s === "archived" && s !== current && (opts.debtCents ?? 0) > 0) {
        item.blocked = { why: "client_owes", cents: opts.debtCents!, fix: "collect" };
      }
      return item;
    });
}
/** the badge opens a menu (has «⌄») only when there is something to choose */
export function hasStatusMenu(kind: CardKind, current: string, role: Role): boolean {
  if (kind === "invoice") return false;
  return statusMenu(kind, current, { role }).length > 1;
}

/* ---------- Route ---------- */
export type RouteAction = { kind: "add_address" } | { kind: "go"; addressId: string } | { kind: "pick"; addressIds: string[] };
/**
 * Route: none — «Add address» (the button looks as usual and says so, not greyed); one — go; several — ask which.
 * Estimate, job and invoice pass their one property; client and lead — all their addresses.
 */
export function routeAction(addressIds: readonly string[]): RouteAction {
  const ids = [...new Set(addressIds.filter(Boolean))];
  if (ids.length === 0) return { kind: "add_address" };
  if (ids.length === 1) return { kind: "go", addressId: ids[0] };
  return { kind: "pick", addressIds: ids };
}
