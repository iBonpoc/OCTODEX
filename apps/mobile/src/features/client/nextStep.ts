/**
 * The client card's one main button — «the next step» along the chain (redesign 20.11.2026, 06-decision.md п.3):
 * no estimate → «Новая смета»; a draft → «Отправить»; approved with something left to bill → «Выставить счёт»;
 * an invoice not paid → «Взять оплату». The further a step is along the chain, the sooner it is offered (money first).
 * Pure: it only reads the client's records and leads to the actions that already exist (the send sheet of the estimate,
 * the job's contract statement, the invoice's «Принять оплату»); no business rule is changed here.
 * Tested in test/clientNextStep.test.ts.
 */
import type { DictKey } from "@/i18n";
import { invoiceTitle } from "@/features/invoiceTitle";
import { contractStatement, D, dec, sumCents } from "@octo/estimating-engine";
import type { CreditNote, DB, Estimate, Invoice, Job, Role } from "@/data/types";
import { canBill } from "@/features/billRights";
import { isAssigned, isOpenVisit } from "@/features/schedule";
import { draftWentOut, sentOnceAt } from "@/features/estimateStatus";
import { leadDraftOf } from "@/features/leads";
import { backRows, contractInvoices, contractStarted, contractToInvoiceCents, creditsAhead, jobMoney, missingCredit, restInvoiceKind, type JobMoney, type JobMoneyDb, type MoneyBack } from "@/features/contractKind";
import { invoiceBalance } from "@/features/invoiceStatus";
import { paymentRight } from "@/features/moneyLists";
import { creditLeft } from "@/features/payments/creditNote";

export type NextStep =
  | { kind: "pay"; invoice: Invoice; owesCents: number; href: string }
  | { kind: "bill"; estimate: Estimate; job: Job; toInvoiceCents: number; /** #5305: `contractStarted` */ invoiced: boolean; href: string }
  | { kind: "send"; estimate: Estimate; href: string }
  | { kind: "estimate"; href: string };

export interface NextStepInput {
  estimates: Estimate[];
  jobs: Job[];
  /** the client's invoices the role sees (the tech — none) */
  invoices: Invoice[];
  /** #5074: the credit notes bill a job back — what is left to bill counts them (the jobs' own are picked by the rule) */
  creditNotes: CreditNote[] | undefined;
  role: Role;
  /** #5303: the technician has a visit he may take this invoice's payment on (visitDue.ts techPayVisit) */
  onVisit?: (i: Invoice) => boolean;
  /** «Новая смета» of this client's «＋» (role, «do not service»): its address, or none */
  newEstimateHref?: string;
  /** #4846: whose draft this role may send (sales — only the estimate of their own deal); none given — every one */
  maySend?: (e: Estimate) => boolean;
}

const live = (i: Invoice) => i.status !== "void";

/**
 * #2486: the job's contract statement by the ONE rule of features/contractKind.ts (#2061, rule А) — only the contract's own
 * invoices (deposit / progress / final, an older final with no kind) are «выставлено» and «оплачено» of the contract; a
 * standalone or recurring invoice is extra work and never lowers what is left. `toInvoice` is `contractToInvoiceCents`
 * itself and `restKind` is `restInvoiceKind` — the same answers as the job screen's «Счёт на остаток». One function for the
 * client card (the next step, «Ещё выставить») and the «Договор» block (ContractStatement). #5074: `creditNotes` is asked of every
 * caller (the job's own are picked here): without them the rest is told too low. `more` (the db) — for who shows the money, not only
 * what is left to bill: a minus approved offline whose credit note is on its way (#5093).
 */
export function jobStatement(job: Pick<Job, "id" | "amountCents">, invoices: Invoice[], creditNotes: CreditNote[] | undefined, more: Pick<JobMoneyDb, "pendingPayments" | "changeOrders"> = {}) {
  const d = { invoices: invoices.filter(live), creditNotes };
  const st = contractStatement(job.amountCents, contractInvoices(d, job.id));
  const toInvoice = contractToInvoiceCents(d, job);
  // «Оплачено» (money only), «Кредит» and «Осталось получить» — by the one rule (#5093, #5074)
  const { paid, credit, remaining } = jobMoney({ ...d, pendingPayments: more.pendingPayments, changeOrders: more.changeOrders }, job);
  return { ...st, paid, credit, toInvoice, remaining, restKind: restInvoiceKind(d, job.id) };
}
/** the newest first: what the person touched last is what he is on */
const newest = (a: Estimate, b: Estimate) => (b.savedAt ?? b.sentAt ?? "").localeCompare(a.savedAt ?? a.sentAt ?? "");

export function clientNextStep({ estimates, jobs, invoices, creditNotes, role, onVisit, newEstimateHref, maySend }: NextStepInput): NextStep | null {
  // 1) money waits: the invoice due first (the overdue ones are the earliest) that this role can take a payment of
  const unpaid = unpaidInvoices(invoices).filter((x) => paymentRight(role, x.invoice, { fromEstimate: !!jobs.find((j) => j.id === x.invoice.jobId)?.estimateId, onVisit: onVisit?.(x.invoice) }) !== "none");
  if (unpaid[0]) return { kind: "pay", ...unpaid[0], href: `/invoice/${unpaid[0].invoice.id}` };

  // 2) a signed contract with something left to bill: the job's statement has «Выставить остаток» (ContractStatement)
  if (canBill(role)) {
    for (const estimate of estimates.filter((e) => e.status === "approved").sort(newest)) {
      const job = jobs.find((j) => j.estimateId === estimate.id && !j.cancelledAt);
      if (!job || job.amountCents <= 0) continue;
      const toInvoiceCents = jobStatement(job, invoices, creditNotes).toInvoice;
      if (toInvoiceCents > 0) return { kind: "bill", estimate, job, toInvoiceCents, invoiced: contractStarted({ invoices }, job.id), href: `/job/${job.id}?tab=money` };
    }
  }

  // 3) a draft to send: the estimate opens with its send sheet (`?send=1`, the estimate's own screen)
  // #5632: the lead's rule — while an estimate of a lead waits for an answer, its new one goes; an older or empty draft
  // never sent is a forgotten one (then «Remind», as on the lead's card)
  const waiting = new Set(estimates.filter((e) => e.leadId && (e.status === "sent" || draftWentOut(e))).map((e) => e.leadId!));
  const fresh = [...waiting].map((id) => leadDraftOf({ estimates }, { id }, maySend)).filter((r) => r.other).map((r) => r.draft!).sort(newest)[0];
  const draft = fresh ?? estimates.filter((e) => e.status === "draft" && (!maySend || maySend(e)) && (!!sentOnceAt(e) || !e.leadId || !waiting.has(e.leadId))).sort(newest)[0];
  if (draft) return { kind: "send", estimate: draft, href: `/estimate/${draft.id}?send=1` };

  // 4) nothing to move: a new estimate (when this role may make one for this client)
  return newEstimateHref ? { kind: "estimate", href: newEstimateHref } : null;
}

/**
 * «Сейчас» — the client's current business: the document of the next step, else an estimate waiting for the client's answer;
 * and the jobs not done yet. What is shown here is left out of the history below it.
 */
export function clientCurrent(step: NextStep | null, estimates: Estimate[], jobs: Job[]): { doc?: { type: "estimate"; e: Estimate } | { type: "invoice"; i: Invoice }; jobs: Job[] } {
  const waiting = estimates.filter((e) => e.status === "sent" || e.status === "awaiting_countersign").sort(newest)[0];
  const doc =
    step?.kind === "pay"
      ? ({ type: "invoice", i: step.invoice } as const)
      : step?.kind === "bill" || step?.kind === "send"
        ? ({ type: "estimate", e: step.estimate } as const)
        : waiting
          ? ({ type: "estimate", e: waiting } as const)
          : undefined;
  return { doc, jobs: jobs.filter((j) => j.status !== "done" && !j.cancelledAt) };
}

/* ---------- DS §12.11 (client-card.html, BUILD-SPEC §2.4): the five sections, «Сейчас», the tiles, the main step ---------- */

/**
 * The client's sections (#5105, founder 23.12: one template for the six cards): Обзор · Работы · Сметы · Счета · История — five, one
 * strip. «Выезды» are inside «Работы» (and the nearest in «Обзор»), «Объекты» are «Адреса» of «Обзор», «Журнал» is «История».
 */
export type ClientSectionKey = "overview" | "work" | "estimates" | "money" | "files" | "log";

/**
 * The sections a role sees: the tech — Обзор · Выезды · История (no money, no estimates, canSeeClientMoney); the office and sales —
 * Обзор · Работы · Сметы · (Счета, once there is money: an invoice, a payment, an advance or something left to bill) · История.
 */
export function clientSectionKeys(role: Role, hasMoney: boolean): ClientSectionKey[] {
  if (role === "tech") return ["overview", "work", "files", "log"];
  return ["overview", "work", "estimates", ...(hasMoney ? (["money"] as const) : []), "files", "log"];
}

/** An address of before (`?tab=` / `?s=` of the 11 and of the 7 sections) opens the section that holds it now. */
export function clientSectionOf(v: unknown): ClientSectionKey {
  switch (v) {
    case "work":
    case "jobs":
    case "leads":
    case "visits":
      return "work";
    case "estimates":
      return "estimates";
    case "money":
    case "invoices":
    case "billing":
      return "money";
    case "files":
      return "files";
    case "log":
    case "history":
    case "notes":
    case "tasks":
    case "files":
      return "log";
    // «places», «properties» — «Адреса» of the overview
    default:
      return "overview";
  }
}

/**
 * «Тройка цифр» of the job's head and the «Сейчас» card (DS §12.12 «Клиент»: «Смета $3,420 · Оплачено $342 · Остаток $3,078»), with
 * the credit when there is one: the same rule as the statement (`jobMoney`, #5093). A job without a sum — none. The db is asked
 * whole: without the credit notes or the payments on their way what is left is told too low.
 */
export function jobFigures(job: Job, d: Pick<DB, "invoices" | "creditNotes" | "pendingPayments" | "changeOrders">): JobMoney | null {
  return job.amountCents > 0 ? jobMoney(d, job) : null;
}

/**
 * #5093: what the client is owed by the job's credit notes — the open ones and those on their way (a minus approved offline). `next` — the
 * office chose «в следующий счёт» for all of them: nothing to decide any more. One answer for the job's head, its statement, the client card.
 */
export function owedByJob(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">): { cents: number; word: DictKey } {
  const { noteCents, appliedCents } = missingCredit(d, job);
  const coming = sumCents([noteCents, -appliedCents]);
  const open = creditsAhead(d).creditNotes.filter((n) => n.jobId === job.id && n.status === "open");
  return { cents: sumCents([coming, ...open.map(creditLeft)]), word: coming === 0 && open.length > 0 && open.every((n) => n.autoCredit) ? "c5093.next" : "cn.owedToClient" };
}

/**
 * The figures as an overview shows them — whole dollars (#3029), adding up (#3631): each rounded half up by the engine (rule 8),
 * «Остаток» the difference of the shown sums, so «$201 · $101 · $100», never «$201 · $101 · $101». Less than a dollar left keeps its
 * own cents (never «$0» while something is owed). With a credit (#5093) the rounding of three sums may eat the rest or the credit
 * itself: then `exact` — all four to the cent. `back` (#5161) — the credit is shown by what became of it: its parts must add up in whole
 * dollars too («$151 · $250» of $400 would not), else the cents. Only the showing: the statement itself stays in exact cents.
 */
export function wholeFigures(f: { contract: number; paid: number; remaining: number; credit?: number }, back?: MoneyBack | null): { contract: number; paid: number; credit: number; remaining: number; exact: boolean } {
  const round = (c: number) => dec(c).div(100).toDecimalPlaces(0, D.ROUND_HALF_UP).mul(100).toNumber();
  const credit = f.credit ?? 0;
  // #5161: «отдали» and «отправили» are two lines — each rounded by itself
  const given = back ? (back.sentCents === undefined ? round(back.returnedCents) : sumCents([round(sumCents([back.returnedCents, -back.sentCents])), round(back.sentCents)])) : 0;
  const parts = back ? sumCents([given, round(back.outCents), -round(back.inCents), round(back.openCents)]) : -round(credit);
  const cents = { contract: f.contract, paid: f.paid, credit, remaining: f.remaining, exact: true };
  // #5161: a part that is there and would read «$0» — all to the cent
  if (back && [...backRows(back, "office").map((x) => x.cents), back.openCents].some((c) => c > 0 && round(c) === 0)) return cents;
  if (credit !== 0) {
    const w = { contract: round(f.contract), paid: round(f.paid), credit: round(credit) };
    const remaining = sumCents([w.contract, -w.paid, -w.credit]);
    const kept = w.credit !== 0 && parts === -w.credit && (w.paid === 0) === (f.paid === 0) && (f.remaining === 0 ? remaining === 0 : f.remaining >= 100 && remaining > 0);
    return kept ? { ...w, remaining, exact: false } : cents;
  }
  if (parts !== 0) return cents;
  const whole = (c: number) => (Math.abs(c) < 100 ? c : round(c));
  const contract = whole(f.contract);
  const paid = whole(f.paid);
  return { contract, paid, credit: 0, remaining: f.remaining < 100 ? f.remaining : Math.max(0, contract - paid), exact: false };
}

/**
 * «Ещё выставить» (client-card.html «Что надо решить» п.3): of every live job made from an approved estimate — what its contract
 * statement still has to bill. Computed by the one rule (`jobStatement` → `contractToInvoiceCents`), nothing new in the model.
 */
export function clientToBill(estimates: Estimate[], jobs: Job[], invoices: Invoice[], creditNotes: CreditNote[] | undefined): number {
  let cents = 0;
  for (const e of estimates.filter((x) => x.status === "approved")) {
    const job = jobs.find((j) => j.estimateId === e.id && !j.cancelledAt);
    if (!job || job.amountCents <= 0) continue;
    cents += jobStatement(job, invoices, creditNotes).toInvoice;
  }
  return cents;
}

/** a visit of the client as «Сейчас» reads it */
export interface NowVisit {
  id: string;
  jobId?: string;
  start: string;
  durationMin: number;
  step: string;
  closed?: boolean;
  techId: string | null;
  customerNotifiedAt?: string;
}

/**
 * «Сейчас» — the one line in a frame (client-card.html (а), §6): what is with the client this minute. The order: a job going on
 * (a visit on site / working) → an overdue invoice → a job scheduled (its next visit) → an estimate waiting for the client →
 * an invoice not paid yet (#3400: a debt is never «all calm») → a draft → a new lead → nothing. Archive and «do not service» have their own plate instead.
 */
export type ClientNow =
  | { kind: "working"; job: Job; visit: NowVisit }
  | { kind: "overdue"; invoice: Invoice; owesCents: number }
  | { kind: "scheduled"; job: Job; visit: NowVisit }
  | { kind: "waiting"; estimate: Estimate }
  | { kind: "unpaid"; invoice: Invoice; owesCents: number }
  | { kind: "draft"; estimate: Estimate }
  | { kind: "lead"; lead: { id: string; service?: string; message?: string; serviceItemId?: string; receivedAt: string; source?: string } }
  | null;

export interface ClientNowInput {
  jobs: Job[];
  /** the client's visits the role sees, any order */
  visits: NowVisit[];
  invoices: Invoice[];
  estimates: Estimate[];
  leads: { id: string; status: string; service?: string; message?: string; serviceItemId?: string; receivedAt: string; sourceId?: string }[];
  /** today's company day for «overdue» (YYYY-MM-DD) */
  today: string;
}

/** #5105: where «Маршрут» leads — one address: that one; several: the nearest visit's one, else «ask» */
export function routeTargetOf<T extends { id: string }>(properties: T[], visitPropertyId: string | undefined): T | "ask" | undefined {
  if (properties.length < 2) return properties[0];
  return properties.find((p) => p.id === visitPropertyId) ?? "ask";
}

/** #5105: the one job every unpaid invoice is of — «К оплате» names it and opens it; several jobs or none — no name */
export function dueJobOf(invoices: { jobId?: string }[]): string | undefined {
  const first = invoices[0]?.jobId;
  return first && invoices.every((i) => i.jobId === first) ? first : undefined;
}

/** the invoices still owed (void left out), the earliest due first (so the overdue ones), one with no due date last; the balance is
 *  the engine's (`invoiceBalance`, rule 8) */
export function unpaidInvoices(invoices: Invoice[]): { invoice: Invoice; owesCents: number }[] {
  return invoices
    .filter(live)
    .map((invoice) => ({ invoice, owesCents: invoiceBalance(invoice).owesCents }))
    .filter((x) => x.owesCents > 0)
    .sort((a, b) => (a.invoice.dueDate || "9999").localeCompare(b.invoice.dueDate || "9999"));
}

/**
 * The «Долг» group of «Обзор» (#3400): the unpaid invoices but the one the «Сейчас» card already holds (`heldId`), and the total of
 * ALL the unpaid ones (the engine's sum). Nothing besides the card's — null. `foreign` — a deal whose sums this person does not see:
 * its row and the total say «—».
 */
export function clientDebt(invoices: Invoice[], heldId: string | undefined, foreign: (i: Invoice) => boolean) {
  const unpaid = unpaidInvoices(invoices);
  const rows = unpaid.filter((x) => x.invoice.id !== heldId).map((x) => ({ ...x, hidden: foreign(x.invoice) }));
  if (!rows.length) return null;
  return { rows, totalCents: sumCents(unpaid.map((x) => x.owesCents)), totalHidden: unpaid.some((x) => foreign(x.invoice)) };
}

const openStep = (v: NowVisit) => !v.closed && v.step !== "paid" && v.step !== "done";

export function clientNowOf({ jobs, visits, invoices, estimates, leads, today }: ClientNowInput): ClientNow {
  const live = jobs.filter((j) => !j.cancelledAt && j.status !== "done");
  const jobOf = (v: NowVisit) => live.find((j) => j.id === v.jobId);
  const going = visits.filter((v) => openStep(v) && ["en_route", "on_site", "working"].includes(v.step) && jobOf(v)).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (going) return { kind: "working", job: jobOf(going)!, visit: going };
  const unpaid = unpaidInvoices(invoices);
  const overdue = unpaid.find((x) => !!x.invoice.dueDate && x.invoice.dueDate < today);
  if (overdue) return { kind: "overdue", ...overdue };
  const next = visits.filter((v) => openStep(v) && v.step === "scheduled" && jobOf(v) && v.start.slice(0, 10) >= today).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (next) return { kind: "scheduled", job: jobOf(next)!, visit: next };
  const waiting = estimates.filter((e) => e.status === "sent" || e.status === "awaiting_countersign").sort(newest)[0];
  if (waiting) return { kind: "waiting", estimate: waiting };
  if (unpaid[0]) return { kind: "unpaid", ...unpaid[0] };
  const draft = estimates.filter((e) => e.status === "draft").sort(newest)[0];
  if (draft) return { kind: "draft", estimate: draft };
  const lead = leads.filter((l) => l.status === "new" || l.status === "replied" || l.status === "booked").sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
  if (lead) return { kind: "lead", lead: { id: lead.id, service: lead.service, message: lead.message || undefined, serviceItemId: lead.serviceItemId, receivedAt: lead.receivedAt, source: lead.sourceId } };
  return null;
}

/**
 * #5570 (founder 31.12: «в сметах у меня почему-то 2 сметы, а в обзоре 1»): the estimates of «Обзор» — not answered yet and the drafts, two of them: the newest
 * that waits for an answer (never pushed out by newer drafts) and the newest of the others, the newest first; `all` — how many the «Сметы» section lists, when that is more than stands here (the answered ones are there too, so the two numbers are one).
 */
export function clientOpenEstimates(estimates: Estimate[]): { rows: Estimate[]; all?: number } {
  const waits = (e: Estimate) => e.status === "sent" || e.status === "awaiting_countersign";
  const open = estimates.filter((e) => e.status === "draft" || waits(e)).sort(newest);
  const first = open.find(waits) ?? open[0];
  const rows = open.filter((e) => e === first || e === open.find((x) => x !== first));
  return { rows, ...(rows.length && estimates.length > rows.length ? { all: estimates.length } : {}) };
}

/** what the client is as a whole: the tiles and the plate follow it (client-card.html §6) */
export type ClientState = "new" | "active" | "owes" | "archived" | "noService";

export function clientStateOf(status: "prospect" | "active" | "archived" | "do_not_service", o: { owesCents: number; jobs: number; paidCents: number; toBillCents: number }): ClientState {
  if (status === "archived") return "archived";
  if (status === "do_not_service") return "noService";
  if (o.owesCents > 0) return "owes";
  if (o.jobs === 0 && o.paidCents === 0 && o.toBillCents === 0) return "new";
  return "active";
}

/** one tile of the 2×2 grid */
export type ClientTile = "debt" | "paid" | "toBill" | "nextVisit" | "contact" | "reminded" | "lastJob" | "approved" | "source" | "gate" | "onSite" | "tomorrow";

/**
 * The four tiles by role and state (client-card.html §6–§7, BUILD-SPEC §2.4): the office — Долг · Ещё выставить (or Оплачено всего
 * when nothing is left to bill) · Следующий выезд · Последний контакт («Напоминали» when the client owes); sales — Оплачено ·
 * Одобрено · Откуда · Контакт; the tech — Код · На месте · Завтра (the access note is the row under the tiles: a sentence does not
 * fit a 30 figure); archive — Оплачено · Последняя работа; a new client —
 * none (zeros say nothing).
 */
export function clientTileKeys(role: Role, state: ClientState, toBillCents: number): ClientTile[] {
  if (role === "tech") return ["gate", "onSite", "tomorrow"];
  if (state === "new") return [];
  if (state === "archived" || state === "noService") return ["paid", "lastJob"];
  if (role === "sales") return ["paid", "approved", "source", "contact"];
  return ["debt", toBillCents > 0 ? "toBill" : "paid", "nextVisit", state === "owes" ? "reminded" : "contact"];
}

/**
 * The one main step of the client (client-card.html §6–§7, BUILD-SPEC §2.4 table): the chain of `clientNextStep` plus the steps
 * the card adds — archive: «Вернуть в активные» (outlined, not a selling step); «do not service»: none (the plate says why);
 * the tech: «В путь» to his visit (prototype); a job scheduled whose time the client was not told: «Сообщить время» (prototype,
 * the SMS sheet), an estimate waiting for the client's answer: «Напомнить про смету» (its screen) — only when the chain itself
 * has nothing but «Новая смета».
 */
export type ClientMainStep = NextStep | { kind: "restore" } | { kind: "trip"; visitId: string; /** «Выезжаю» (today, not started) or «Открыть выезд» (tomorrow / already on the way) */ go: boolean } | { kind: "tellTime"; visit: NowVisit; job: Job } | { kind: "remind"; estimate: Estimate };

export function clientMainStep(o: { role: Role; state: ClientState; step: NextStep | null; now: ClientNow; techVisitId?: string; techVisitGo?: boolean; /** #5305: this person's visit of today on the job to bill, not done — it stands first, as on the job's card */ billTrip?: { visitId: string; go: boolean } }): ClientMainStep | null {
  if (o.state === "archived") return o.role === "tech" ? null : { kind: "restore" };
  if (o.state === "noService") return null;
  if (o.role === "tech") return o.techVisitId ? { kind: "trip", visitId: o.techVisitId, go: o.techVisitGo ?? true } : null;
  if (o.step?.kind === "bill" && o.billTrip) return { kind: "trip", ...o.billTrip };
  if (o.step && o.step.kind !== "estimate") return o.step;
  if (o.now?.kind === "scheduled" && !o.now.visit.customerNotifiedAt && o.role !== "sales") return { kind: "tellTime", visit: o.now.visit, job: o.now.job };
  // an estimate is with the client and nothing else moves: remind him (BUILD-SPEC §2.4 «смета ждёт → Напомнить про смету»)
  if (o.now?.kind === "waiting") return { kind: "remind", estimate: o.now.estimate };
  return o.step;
}

/**
 * «Работа · 3 из 5 · 62 %» (DS §12.12 макеты 3–4, #2350 — progress in words, no bar): the items of the job's visits' checklists
 * ticked of all of them; a job with no checklist counts its visits closed of all. Nothing to count — null.
 */
export function workProgress(visits: { checklist: { done?: boolean }[]; step: string; closed?: boolean }[]): { done: number; total: number; pct: number } | null {
  const items = visits.flatMap((v) => v.checklist);
  const [done, total] = items.length
    ? [items.filter((i) => i.done).length, items.length]
    : [visits.filter((v) => v.closed || v.step === "paid" || v.step === "done").length, visits.length];
  if (!total) return null;
  return { done, total, pct: Math.round((done / total) * 100) };
}

/**
 * «Смета ✓ · задаток ✓ · работа» (макет 3): the job's way so far — the estimate approved, the deposit paid (only when the job has a
 * deposit invoice or the estimate asks one), the work done. The words are the screen's (i18n); this says which links are passed.
 */
export function jobChain(job: Job, estimate: Estimate | undefined, invoices: Invoice[]): { key: "estimate" | "deposit" | "work"; done: boolean }[] {
  const mine = invoices.filter((i) => live(i) && i.jobId === job.id);
  const deposits = mine.filter((i) => i.kind === "deposit");
  const out: { key: "estimate" | "deposit" | "work"; done: boolean }[] = [];
  if (estimate) out.push({ key: "estimate", done: estimate.status === "approved" });
  if (deposits.length || (estimate?.depositCents ?? 0) > 0) out.push({ key: "deposit", done: deposits.length > 0 && deposits.every((i) => i.paidCents >= i.totalCents) });
  out.push({ key: "work", done: job.status === "done" });
  return out;
}

/** «Выезжаю» on the client card only for a visit of TODAY not started; tomorrow's, or one already on the way, is «Открыть выезд» (#4863 crm Б1) */
export const tripGo = (v: { step: string }, dayOffset: number): boolean => dayOffset === 0 && v.step === "scheduled";

/** #5305 №4: the billed job's visit of today, this person on it, not done — the job's card says «Выезжаю» then; `daysAhead` — the visit's day from today */
export function billTripOf<V extends { id: string; jobId?: string; start: string; step: string; closed?: boolean; techId: string | null; assigneeIds?: string[] }>(visits: V[], step: NextStep | null, me: string | null | undefined, daysAhead: (v: V) => number): { visitId: string; go: boolean } | undefined {
  if (step?.kind !== "bill") return undefined;
  const v = visits.find((x) => x.jobId === step.job.id && isAssigned(x, me) && isOpenVisit(x as never) && daysAhead(x) === 0);
  return v ? { visitId: v.id, go: tripGo(v, 0) } : undefined;
}

/** the debt hint over the bar (#4863 design): the news is the sign («Просрочен N дн») in its tone, the last reminder the quiet rest */
export function payHintOf(sign: { key: string; params?: Record<string, string | number>; tone: string } | undefined, reminderDaysAgo: number | undefined) {
  const days = reminderDaysAgo != null ? { reminderDaysAgo: Math.max(0, reminderDaysAgo) } : {};
  // #2876 (from #5053): not overdue yet and already reminded — the reminder is still said, or the client is reminded twice
  if (!sign) return reminderDaysAgo != null ? { sign: undefined, ...days, tone: "info" as const } : undefined;
  return { sign, ...days, tone: sign.tone as "warn" | "bad" };
}

/** «напоминали N дн назад» (#5053): the days from the last reminder's company day to today; 0 and 1 are words */
export function remindedWords(daysAgo: number) {
  if (daysAgo <= 0) return { key: "c5053.remindedToday" as const };
  if (daysAgo === 1) return { key: "c5053.remindedOne" as const };
  return { key: "card.hint.lastReminder" as const, params: { n: daysAgo } };
}

/** the line under a row of «Долг» (#5053): the invoice's name and its job; the plain «Остаток по работе» says nothing next to the
 *  job's name and cut it off on a phone */
export function debtSubtitle(inv: Pick<Invoice, "kind" | "title">, jobTitle: string | undefined, t: (k: DictKey) => string): string {
  const name = inv.title ? invoiceTitle(inv, t) : undefined;
  const plain = inv.kind !== "deposit" && inv.kind !== "progress" && name === t("inv.kind.final");
  return [plain && jobTitle ? undefined : name, jobTitle].filter(Boolean).join(" · ");
}
