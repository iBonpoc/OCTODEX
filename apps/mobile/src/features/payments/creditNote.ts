/**
 * The credit note — «Кредит-нота» (spec 82 §15, #3867): the pure part of the office's choice — what is left, how much may go
 * back by a payment of the job or be credited to an invoice, who may, and our words for the server's refusals. The server
 * decides (public.credit_note_refund / credit_note_apply / credit_note_auto, migration 20261118020000; online only, never
 * queued); the demo's own notes follow the same rules here (the engine's creditRefundLimit / creditApplyLimit).
 */
import { paidAtIn } from "@/features/invoicePaidAt";
import { creditApplyLimit, creditNoteRemaining, creditRefundLimit, invoiceOwes, nextInvoiceDeduct, sumCents } from "@octo/estimating-engine";
import type { CreditApplication, CreditNote, CreditRefund, DB, Invoice, Job, Payment, PaymentMethod } from "@/data/types";
import type { DictKey } from "@/i18n";
import { backRows, creditsAhead, isContractKind, jobCreditBalance, jobCreditMoney, noteBack, type CreditsDb } from "@/features/contractKind";
import { jobSum, mayRefund, refundable, viaStripe } from "./refund";

export type CreditNoteError =
  | "credit_note_closed" | "credit_note_above_remaining" | "credit_note_other_client" | "credit_note_other_job"
  | "credit_note_invoice_not_open" | "refund_above_available" | "refund_through_stripe" | "not_allowed" | "company_closed"
  | "retry_later" | "offline" | "failed"
  /** #5161 (migration 20261226310000): outside the job's own bill — never more than the money received on the job; some of it is still on
   *  its way; what the job's notes paid elsewhere cannot be given back */
  | "credit_note_above_job_money" | "credit_note_money_on_way" | "refund_credited_elsewhere"
  /** review К1 п.4: a refund's own refusals on the way (the payment's dispute, Stripe's no, another refund on its way) and a
   *  key already used by another refund (the next try is a new key) */
  | "refund_disputed" | "refund_not_refundable" | "refund_in_progress" | "stripe_refused" | "not_configured" | "live_refused" | "key_used";
const KNOWN: CreditNoteError[] = [
  // first: the server says them with the older word in brackets — «credit_note_money_on_way (credit_note_above_remaining)»
  "credit_note_above_job_money", "credit_note_money_on_way", "refund_credited_elsewhere",
  "credit_note_closed", "credit_note_above_remaining", "credit_note_other_client", "credit_note_other_job",
  "credit_note_invoice_not_open", "refund_above_available", "refund_through_stripe",
  "refund_disputed", "refund_not_refundable", "refund_in_progress", "stripe_refused", "not_configured", "live_refused",
  "retry_later", "not_allowed", "company_closed", "offline",
];
/** the server's word → ours (cn.err.*); anything else — «failed» */
export const creditNoteError = (word: unknown): CreditNoteError =>
  typeof word === "string" ? (/key used/.test(word) ? "key_used" : (KNOWN.find((k) => word.includes(k)) ?? "failed")) : "failed";
/** a final «no»: nothing was refunded or credited under this key — the next try is a new key; anything else may have been
 *  kept: the same key again (never twice) */
export const CREDIT_FINAL: CreditNoteError[] = [
  "credit_note_above_job_money", "credit_note_money_on_way", "refund_credited_elsewhere",
  "credit_note_closed", "credit_note_above_remaining", "credit_note_other_client", "credit_note_other_job",
  "credit_note_invoice_not_open", "refund_above_available", "refund_through_stripe", "refund_disputed", "refund_not_refundable",
  "stripe_refused", "not_configured", "live_refused", "not_allowed", "company_closed", "key_used", "offline",
];

/** «Зачесть» — owner, admin, office (spec 82 §15.4; the demo's director and dispatcher); «Вернуть» — as every refund */
export const mayCredit = (serverRole: string | null | undefined, mode: "cloud" | "demo", appRole?: string): boolean =>
  mode === "demo" ? appRole === "director" || appRole === "dispatcher" : serverRole === "owner" || serverRole === "admin" || serverRole === "office";
export const mayRefundCredit = mayRefund;

/** what is left of a credit note to refund or credit */
export const creditLeft = (n: Pick<CreditNote, "amountCents" | "refundedCents" | "appliedCents">): number => creditNoteRemaining(n).remainingCents;

/** #5161: the note's status in words; `failed` — a refund by it did not go through (`creditState` reads that) */
export function creditChip(n: Pick<CreditNote, "status" | "autoCredit" | "payBack" | "refundedCents" | "appliedCents">, failed = false): { name: "ok" | "bad" | "info" | "warn"; label: DictKey } {
  if (n.status !== "open") return { name: "ok", label: n.refundedCents === 0 && n.appliedCents > 0 ? "c5161.st.applied" : "cn.st.closed" };
  if (failed) return { name: "bad", label: "cn.st.failedHead" };
  if (n.autoCredit) return { name: "info", label: "c5161.st.next" };
  return { name: "warn", label: n.payBack ? "c5161.st.payBack" : "cn.st.waiting" };
}

type Moved = { notices?: readonly { kind: string; creditNoteId?: string; at: string }[]; creditRefunds?: readonly CreditRefund[]; creditApplications?: readonly CreditApplication[] };

/** #5161: the status of a note — one helper of its card, the job, the client card and «Требует внимания». A refund that did not go
 *  through counts until the office answers it: another refund after the notice, or «to the next invoice» (a failure takes that choice off,
 *  so a standing one was made after it) */
export function creditState(db: Moved, n: CreditNote): ReturnType<typeof creditChip> & { failed: boolean } {
  const told = (db.notices ?? []).filter((x) => x.kind === "credit_note.refund_failed" && x.creditNoteId === n.id).map((x) => Date.parse(x.at));
  const failed = n.status === "open" && !n.autoCredit && told.length > 0 && !(db.creditRefunds ?? []).some((r) => r.creditNoteId === n.id && Date.parse(r.at) > Math.max(...told));
  return { ...creditChip(n, failed), failed };
}

/** #5161: the note's last move — its birth, a refund or a credit: «N дн. без движения» counts from it */
export function creditLastMove(db: Moved, n: Pick<CreditNote, "id" | "createdAt">): string {
  return [
    ...(db.creditRefunds ?? []).filter((r) => r.creditNoteId === n.id).map((r) => r.at),
    ...(db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id).map((a) => a.createdAt),
  ].reduce((m, at) => (Date.parse(at) > Date.parse(m) ? at : m), n.createdAt);
}
/** whole days since the last move */
export const creditIdleDays = (db: Moved, n: Pick<CreditNote, "id" | "createdAt">, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(creditLastMove(db, n))) / 86_400_000));

/**
 * What an open note offers. `main` — the main step: «Зачесть в INV-…» when the client has an open invoice, else «Вернуть», else «в
 * следующий счёт». #5161, «вернём деньгами»: the main step is only the refund; no right or no payment to refund by — no button, `why`
 * says it; the credit is then in «⋯» (`menu`: the invoice's number or «next»). `chooses` — there is anything to choose at all
 */
export function creditChoiceOf(
  db: Parameters<typeof creditRefundSources>[0] & Parameters<typeof creditApplyTargets>[0],
  n: CreditNote | undefined,
  who: { canCredit: boolean; canRefund: boolean },
): { chooses: boolean; main: string | null; why?: DictKey; menu?: string } {
  if (!n || n.status !== "open" || !(creditLeft(n) > 0)) return { chooses: false, main: null };
  const targets = who.canCredit ? creditApplyTargets(db, n) : [];
  const credit = who.canCredit && (targets.length > 0 || !n.autoCredit);
  const refund = who.canRefund && creditRefundSources(db, n).length > 0;
  const chooses = credit || refund;
  const invoice = targets[0]?.invoice.number;
  if (n.payBack)
    return { chooses, main: refund ? "refund" : null, ...(refund ? {} : { why: !who.canRefund ? "cn.refundWho" : creditRefundBlocked(db, n) ? "c5406.noRefund" : disputedWhy(db, n) ?? "c5161.noSource" }), ...(credit ? { menu: invoice ?? "next" } : {}) };
  return { chooses, main: invoice ? invoice : refund ? "refund" : credit ? "next" : null };
}

/** #5161: the lines of the note's card: each refund and each credit; rows that are not here or do not give the note's sums — the note's
 *  own sums (the same words as everywhere, `backRows`). Together with what is left they are the note's amount */
export function noteMoves(
  db: { creditRefunds?: CreditRefund[]; creditApplications?: CreditApplication[] },
  n: CreditNote,
): {
  refunds: ({ kind: "refund" } & CreditRefund | { kind: "sum"; word: DictKey; amountCents: number })[];
  applied: (Partial<CreditApplication> & { amountCents: number })[];
} {
  const rows = (db.creditRefunds ?? []).filter((r) => r.creditNoteId === n.id).sort((a, b) => a.at.localeCompare(b.at));
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  return {
    refunds: sumCents(rows.map((r) => r.amountCents)) === n.refundedCents
      ? rows.map((r) => ({ kind: "refund" as const, ...r }))
      : backRows(noteBack(n), "office").map((x) => ({ kind: "sum" as const, word: x.word, amountCents: x.cents })),
    applied: sumCents(apps.map((a) => a.amountCents)) === n.appliedCents ? apps : n.appliedCents > 0 ? [{ amountCents: n.appliedCents }] : [],
  };
}

const HANDED: Partial<Record<PaymentMethod, DictKey>> = { cash: "c5161.row.cash", check: "c5161.row.check", zelle: "c5161.row.zelle", card: "c5161.row.card", ach: "c5161.row.ach" };
/** #5161: a refund's row in words: «Отдали наличными» / «Отправили на карту» */
export function refundRowTitle(r: Pick<CreditRefund, "method" | "sent">, wayName: string, t: (k: DictKey, p?: Record<string, string>) => string): string {
  if (r.sent) return t(r.method === "ach" ? "c5161.row.sentAch" : "c5161.row.sentCard");
  const k = HANDED[r.method];
  return k ? t(k) : t("c5161.row.other", { way: wayName });
}

/** #5161: «give it back as money» in the demo — the server's rules (credit_note_pay_back) */
export function setPayBack(
  notes: CreditNote[],
  creditNoteId: string,
  on: boolean,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
): { ok: true; creditNotes: CreditNote[] } | { ok: false; error: CreditNoteError } {
  const n = notes.find((x) => x.id === creditNoteId);
  if (who.mode !== "demo" || !mayCredit(who.serverRole, who.mode, who.appRole) || !n) return { ok: false, error: "not_allowed" };
  if (on && n.status !== "open") return { ok: false, error: "credit_note_closed" };
  return { ok: true, creditNotes: notes.map((x) => (x.id === n.id ? { ...x, payBack: on, autoCredit: x.autoCredit && !on } : x)) };
}

/** #5406: the money of the note's job as it will be once what waits here has gone (`jobCreditMoney`) */
const noteMoney = (db: CreditsDb, n: Pick<CreditNote, "jobId">): number => jobCreditMoney({ ...db, creditNotes: creditsAhead(db).creditNotes }, n.jobId);
/** does the invoice stand outside the bill of the note's job (the server's app.credit_goes_out) */
const goesOut = (n: Pick<CreditNote, "jobId">, i: Pick<Invoice, "jobId" | "kind">): boolean => i.jobId !== n.jobId || !isContractKind(i.kind);
/** `max` within the job's money; `byJobMoney` — that is what made it smaller, the sheet says so */
const within = (max: number, money: number): { maxCents: number; byJobMoney?: true } => (money < max ? { maxCents: money, byJobMoney: true } : { maxCents: max });

/** the payments of the credit note's job a refund may go back by (its invoices'), with the most each may give back */
export const creditRefundSources = (db: RefundDb, n: CreditNote): RefundSource[] => refundLimits(db, n).filter((x) => x.maxCents > 0);

/** #5406: the job is overpaid and has a payment to refund by, but its money has already paid another invoice — said so, not «no payment» */
export const creditRefundBlocked = (db: RefundDb, n: CreditNote): boolean => {
  const all = refundLimits(db, n);
  return all.length > 0 && all.every((x) => x.maxCents <= 0);
};

/** #5406: there is a payment, but it is in dispute or the bank took it back — said so */
const disputedWhy = (db: RefundDb, n: CreditNote): DictKey | undefined => {
  const own = new Set(db.invoices.filter((i) => i.jobId === n.jobId).map((i) => i.id));
  const p = db.payments.filter((x) => own.has(x.invoiceId) && x.disputed);
  return !p.length ? undefined : p.some((x) => x.disputed === "open") ? "cn.err.refund_disputed" : "c5406.lost";
};

type RefundSource = { payment: Payment; maxCents: number; byJobMoney?: true };
type RefundDb = CreditsDb & { payments: Payment[]; jobs?: { id: string; amountCents: number }[]; cancelledJobs?: { id: string; amountCents: number }[] };
/** the same with the payments only the job's money holds — 0 */
function refundLimits(
  db: RefundDb,
  n: CreditNote,
): RefundSource[] {
  const jobInvoices = new Map(db.invoices.filter((i) => i.jobId === n.jobId).map((i) => [i.id, i]));
  const pays = db.payments.filter((p) => p.invoiceId !== null && jobInvoices.has(p.invoiceId));
  // what the job received net above its sum now (the server's credit_refund_check: never more than the overpayment)
  const sum = jobSum(db, n.jobId);
  const received = sumCents(pays.map((p) => p.amountCents));
  const jobNet = sum === undefined ? received : Math.max(0, received - sum);
  const money = noteMoney(db, n);
  return pays
    .filter((p) => !p.disputed)
    .map((payment) => ({ payment, max: creditRefundLimit(creditLeft(n), refundable(payment), jobNet) }))
    .filter((x) => x.max > 0)
    .map(({ payment, max }) => ({ payment, ...(isContractKind(jobInvoices.get(payment.invoiceId)!.kind) ? within(max, money) : { maxCents: max }) }));
}

type ApplyDb = CreditsDb & { pendingPayments?: { invoiceId: string | null; amountCents: number }[] };
/** the client's owing invoices with what each may take; one the job has no money for — 0 */
function applyLimits(db: ApplyDb, n: CreditNote): { invoice: Invoice; maxCents: number; byJobMoney?: true }[] {
  // review К1 п.4: a payment on its way already covers its part (the server's credit_note_apply the same)
  const pending = (id: string) => sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === id).map((p) => p.amountCents));
  const money = noteMoney(db, n);
  return db.invoices
    .filter((i) => i.customerId === n.customerId && i.status !== "void")
    .map((invoice) => ({ invoice, max: creditApplyLimit(creditLeft(n), Math.max(0, invoiceOwes(invoice) - pending(invoice.id))) }))
    .filter((x) => x.max > 0)
    .map(({ invoice, max }) => ({ invoice, ...(goesOut(n, invoice) ? within(max, money) : { maxCents: max }) }));
}

/** the client's invoices a credit may pay: sent, of the same client, owing — with the most each may take */
export const creditApplyTargets = (db: ApplyDb, n: CreditNote): { invoice: Invoice; maxCents: number; byJobMoney?: true }[] => applyLimits(db, n).filter((x) => x.maxCents > 0);

/** #5406: the client owes on another invoice, and the job has no money left to credit to it — why it is not in the list; «onWay» — a payment
 *  of the job still on its way will bring some (the server's credit_note_money_on_way) */
export function creditApplyBlocked(db: ApplyDb, n: CreditNote): "none" | "onWay" | null {
  if (!applyLimits(db, n).some((x) => x.maxCents <= 0)) return null;
  const own = new Set(db.invoices.filter((i) => i.jobId === n.jobId && isContractKind(i.kind)).map((i) => i.id));
  const coming = sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId && own.has(p.invoiceId)).map((p) => p.amountCents));
  return coming > 0 && sumCents([jobCreditBalance({ ...db, creditNotes: creditsAhead(db).creditNotes }, n.jobId), coming]) > 0 ? "onWay" : "none";
}

const sync = (n: CreditNote, refunded: number, applied: number): CreditNote => {
  const next = { ...n, refundedCents: refunded, appliedCents: applied };
  return { ...next, status: creditNoteRemaining(next).status };
};

/** The demo's «Вернуть» by a credit note — the server's rules: the payment's money goes back, the invoice stays paid. */
export function applyCreditRefund(
  db: { payments: Payment[]; invoices: Invoice[]; creditNotes?: CreditNote[]; creditRefunds?: CreditRefund[] },
  creditNoteId: string,
  paymentId: string,
  amountCents: number,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
  rec: { id: string; at: string; by?: string } = { id: `cr-${creditNoteId}-${(db.creditRefunds ?? []).length + 1}`, at: new Date().toISOString() },
): { ok: true; payments: Payment[]; creditNotes: CreditNote[]; creditRefunds: CreditRefund[] } | { ok: false; error: CreditNoteError } {
  if (who.mode !== "demo" || !mayRefund(who.serverRole, who.mode, who.appRole)) return { ok: false, error: "not_allowed" };
  const n = (db.creditNotes ?? []).find((x) => x.id === creditNoteId);
  if (!n) return { ok: false, error: "not_allowed" };
  if (n.status !== "open") return { ok: false, error: "credit_note_closed" };
  const src = creditRefundSources(db, n).find((x) => x.payment.id === paymentId);
  if (!db.payments.some((p) => p.id === paymentId)) return { ok: false, error: "credit_note_other_job" };
  if (!src) {
    const p = db.payments.find((x) => x.id === paymentId)!;
    const sameJob = db.invoices.some((i) => i.id === p.invoiceId && i.jobId === n.jobId);
    return { ok: false, error: !sameJob ? "credit_note_other_job" : creditRefundBlocked(db, n) ? "refund_credited_elsewhere" : "refund_above_available" };
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return { ok: false, error: "credit_note_above_remaining" };
  if (amountCents > creditLeft(n)) return { ok: false, error: "credit_note_above_remaining" };
  if (amountCents > src.maxCents) return { ok: false, error: src.byJobMoney ? "refund_credited_elsewhere" : "refund_above_available" };
  const p = src.payment;
  const net = sumCents([p.amountCents, -amountCents]);
  const payments = net > 0
    ? db.payments.map((x) => (x.id === p.id ? { ...x, amountCents: net, refundedCents: sumCents([x.refundedCents ?? 0, amountCents]) } : x))
    : db.payments.filter((x) => x.id !== p.id);
  const sent = viaStripe(p);
  // #5161: what was sent — known only if it was known before (an older note with a refund stays «not known»)
  const before = n.refundSentCents ?? (n.refundedCents === 0 ? 0 : undefined);
  const refunded = (x: CreditNote): CreditNote => ({
    ...sync(x, sumCents([x.refundedCents, amountCents]), x.appliedCents),
    ...(before === undefined ? {} : { refundSentCents: sumCents([before, sent ? amountCents : 0]) }),
  });
  return {
    ok: true,
    payments,
    creditNotes: (db.creditNotes ?? []).map((x) => (x.id === n.id ? refunded(x) : x)),
    creditRefunds: [
      ...(db.creditRefunds ?? []),
      { id: rec.id, creditNoteId: n.id, amountCents, method: p.method, ...(p.methodLabel ? { methodLabel: p.methodLabel } : {}), sent, at: rec.at, ...(rec.by ? { createdBy: rec.by } : {}) },
    ],
  };
}

/** The demo's «Зачесть»: a sent invoice of the same client takes the credit (it pays like a payment), in parts. */
export function applyCreditToInvoice(
  db: { invoices: Invoice[]; payments?: Payment[]; creditNotes?: CreditNote[]; creditApplications?: CreditApplication[] },
  creditNoteId: string,
  invoiceId: string,
  amountCents: number,
  who: { mode: "cloud" | "demo"; serverRole?: string | null; appRole?: string },
  id: string,
  at: string,
): { ok: true; invoices: Invoice[]; creditNotes: CreditNote[]; creditApplications: CreditApplication[] } | { ok: false; error: CreditNoteError } {
  if (who.mode !== "demo" || !mayCredit(who.serverRole, who.mode, who.appRole)) return { ok: false, error: "not_allowed" };
  const n = (db.creditNotes ?? []).find((x) => x.id === creditNoteId);
  const inv = db.invoices.find((i) => i.id === invoiceId);
  if (!n) return { ok: false, error: "not_allowed" };
  if (!inv || inv.customerId !== n.customerId) return { ok: false, error: "credit_note_other_client" };
  if (inv.status === "void") return { ok: false, error: "credit_note_invoice_not_open" };
  if (n.status !== "open") return { ok: false, error: "credit_note_closed" };
  const max = creditApplyLimit(creditLeft(n), invoiceOwes(inv));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > max) return { ok: false, error: "credit_note_above_remaining" };
  if (goesOut(n, inv) && amountCents > noteMoney(db, n)) return { ok: false, error: "credit_note_above_job_money" };
  return { ok: true, ...putCredit(db, n, inv, amountCents, id, at) };
}

type CreditDb = { invoices: Invoice[]; payments?: Payment[]; creditNotes?: CreditNote[]; creditApplications?: CreditApplication[] };

/** the credit itself, checked by the caller: a row of it, the note less by it, the invoice paid by it */
function putCredit(db: CreditDb, n: CreditNote, inv: Invoice, amountCents: number, id: string, at: string): { invoices: Invoice[]; creditNotes: CreditNote[]; creditApplications: CreditApplication[] } {
  const creditApplications = [...(db.creditApplications ?? []), { id, creditNoteId: n.id, invoiceId: inv.id, amountCents, createdAt: at }];
  const next = { ...inv, paidCents: sumCents([inv.paidCents, amountCents]), creditedCents: sumCents([inv.creditedCents ?? 0, amountCents]) };
  return {
    invoices: db.invoices.map((i) => (i.id === inv.id ? { ...next, paidAt: paidAtIn({ payments: db.payments ?? [], creditApplications }, next) } : i)),
    creditNotes: (db.creditNotes ?? []).map((x) => (x.id === n.id ? sync(x, x.refundedCents, sumCents([x.appliedCents, amountCents])) : x)),
    creditApplications,
  };
}

/** #5161 part 4: what an invoice of `amountCents` on this job takes by itself when it is issued (spec 82 §15.9а; the engine's nextInvoiceDeduct) —
 *  what the office sees before it, the demo does and the visit counts by */
export function nextInvoiceCredit(
  db: CreditsDb,
  of: { customerId: string; jobId: string; kind?: Invoice["kind"] },
  amountCents: number,
): { parts: { creditNoteId: string; amountCents: number }[]; cents: number } {
  const { creditNotes } = creditsAhead(db);
  // #5406: outside the bill of its own job a note pays within the money received on it, as the server's t44
  const limit = { separate: !isContractKind(of.kind), moneyOf: (jobId: string | null) => jobCreditMoney({ ...db, creditNotes }, jobId) };
  const parts = nextInvoiceDeduct(creditNotes.filter((n) => n.customerId === of.customerId), of.jobId, amountCents, limit).map((x) => ({ creditNoteId: x.id, amountCents: x.cents }));
  return { parts, cents: sumCents(parts.map((p) => p.amountCents)) };
}

/** the invoice just issued takes its credit. The demo — the notes and the rows with it (the rule, not a person's act: no role asked); the
 *  cloud — only the invoice shows what will be due: its notes and rows come from the server */
export function withNextCredit<T extends CreditDb & CreditsDb>(db: T, invoiceId: string, demo: boolean, newId: () => string, at: string): T {
  const inv = db.invoices.find((i) => i.id === invoiceId);
  if (!inv) return db;
  const plan = nextInvoiceCredit(db, inv, invoiceOwes(inv));
  if (plan.cents <= 0) return db;
  if (!demo) {
    const next = { ...inv, paidCents: sumCents([inv.paidCents, plan.cents]), creditedCents: sumCents([inv.creditedCents ?? 0, plan.cents]), creditHereCents: plan.cents };
    return { ...db, invoices: db.invoices.map((i) => (i.id === inv.id ? next : i)) };
  }
  let cur = db;
  for (const p of plan.parts) cur = { ...cur, ...putCredit(cur, cur.creditNotes!.find((n) => n.id === p.creditNoteId)!, cur.invoices.find((i) => i.id === inv.id)!, p.amountCents, newId(), at) };
  return cur;
}

/** the demo's void: the invoice's credits go back to their notes — open again, the office's choices as they were (the server's t43) */
export function withCreditsBack<T extends CreditDb>(db: T, invoiceId: string): T {
  const gone = (db.creditApplications ?? []).filter((a) => a.invoiceId === invoiceId);
  if (!gone.length) return db;
  const back = (n: CreditNote) => sumCents(gone.filter((a) => a.creditNoteId === n.id).map((a) => a.amountCents));
  return {
    ...db,
    creditNotes: (db.creditNotes ?? []).map((n) => (back(n) > 0 ? sync(n, n.refundedCents, sumCents([n.appliedCents, -back(n)])) : n)),
    creditApplications: (db.creditApplications ?? []).filter((a) => a.invoiceId !== invoiceId),
  };
}

/** the client of a job: its own, else its property's */
export const jobClient = (db: Pick<Partial<DB>, "properties">, job: Pick<Job, "customerId" | "propertyId"> | undefined): string | undefined =>
  job?.customerId ?? db.properties?.find((p) => p.id === job?.propertyId)?.customerId;

/** what a new invoice of this job takes off itself (0 — nothing, or no such client) */
export const nextCreditOf = (db: CreditsDb & Pick<DB, "jobs" | "properties">, jobId: string, amountCents: number): number => {
  const customerId = jobClient(db, db.jobs.find((j) => j.id === jobId));
  return customerId && amountCents > 0 ? nextInvoiceCredit(db, { customerId, jobId }, amountCents).cents : 0;
};

/** what is left of the notes an invoice of this job would take, whatever its sum */
export const nextCreditLeft = (db: CreditsDb, of: { customerId: string; jobId: string }): number => nextInvoiceCredit(db, of, Number.MAX_SAFE_INTEGER).cents;

/** #5161 part 4: an invoice the server has not answered (no number yet): the refund it takes off may be one this phone does not know (a minus
 *  agreed on another phone, or here with no network) — the client is told no sum till the server's word. `credit` — a refund is known to come
 *  off it, the text says so; `plain` — not known, nothing is said of one. null — sure (the demo has no server) */
export type DueNotSure = "credit" | "plain" | null;
export const dueNotSure = (db: CreditsDb, inv: Invoice, mode: "cloud" | "demo"): DueNotSure =>
  mode === "demo" || inv.number ? null : (inv.creditHereCents ?? 0) > 0 || nextInvoiceCredit(db, inv, invoiceOwes(inv)).cents > 0 ? "credit" : "plain";
