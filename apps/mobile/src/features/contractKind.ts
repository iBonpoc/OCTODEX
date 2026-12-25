/**
 * #1193 п.1: which invoices of a job are the contract's — its own module, so the job's lines (jobLines.ts) and the
 * contract's invoices (contractInvoice.ts) read the same rule without importing each other.
 */
import { changeOrderFloorCents, contractStatement, creditNoteRemaining, nextInvoiceDeduct, sumCents } from "@octo/estimating-engine";
import type { CreditApplication, CreditNote, DB, ID, Invoice, Job } from "@/data/types";
import type { DictKey } from "@/i18n";

/** #1193 п.1: an invoice of the contract — deposit, progress or final (no kind: an older final); a standalone or
 *  recurring one is extra work outside the contract (the director 12.11) — the server's app.job_contract_billed the same */
export const isContractKind = (kind: string | undefined): boolean => kind === undefined || kind === "deposit" || kind === "progress" || kind === "final";

/** what counts against the contract: its sent deposit / progress / final invoices (a standalone one is outside it) */
export const contractInvoices = (d: Pick<DB, "invoices">, jobId: ID): Invoice[] => d.invoices.filter((i) => i.jobId === jobId && isContractKind(i.kind));

/** #5305: the contract has an invoice already (a void one does not count) — what is left is «the rest»; before the first one it is
 *  simply «Create invoice» */
export const contractStarted = (d: Pick<DB, "invoices">, jobId: ID): boolean => contractInvoices(d, jobId).some((i) => i.status !== "void");

/**
 * #2061 (rule А, the lead 18.11): what is still not invoiced on the contract — the price minus its own deposit /
 * progress / final invoices, as the server's app.job_contract_billed. One answer for the job screen's «Выставить
 * остаток», the invoice PDF and «Требует внимания»; a standalone or recurring invoice never lowers it.
 */
export function contractToInvoiceCents(d: Pick<DB, "invoices"> & Pick<Partial<DB>, "creditNotes">, job: Pick<Job, "id" | "amountCents">): number {
  if (!Number.isFinite(job.amountCents) || !(job.amountCents > 0)) return 0;
  return contractStatement(job.amountCents, contractInvoices(d, job.id), jobCreditCents(d, job.id)).toInvoice;
}

/** #3867 (spec 82 §15, review К1 п.2): Σ the job's credit notes — they bill the job back (the server's app.job_contract_billed),
 *  so «осталось выставить», a new invoice's limit and a visit's payment count net of them */
export const jobCreditCents = (d: Pick<Partial<DB>, "creditNotes">, jobId: ID): number =>
  sumCents((d.creditNotes ?? []).filter((n) => n.jobId === jobId).map((n) => n.amountCents));

export interface JobMoney {
  /** the job's sum (the approved change orders and their minuses are in it) */
  contract: number;
  /** money the client paid on the contract's invoices — a credit applied to them is not money (#3867) */
  paid: number;
  /** #5093: the credit as the figures show it: < 0 — the job's own credit notes not applied back to its invoices (the money left the job:
   *  it waits for the choice, was refunded or paid another job); > 0 — a credit of another job that paid here; 0 — no line */
  credit: number;
  /** left to collect = contract − paid − credit, always */
  remaining: number;
  /** a minus approved offline: what the client is owed by the credit notes the server has not sent yet (0 — none). They are in `credit`
   *  already, so the figures are the same before and after the notes come */
  coming: number;
}

/** what the job's money is read from; `pendingPayments` and `changeOrders` — for the credit note that has not come yet */
export type JobMoneyDb = Pick<DB, "invoices"> & Pick<Partial<DB>, "creditNotes" | "creditApplications" | "pendingPayments" | "changeOrders" | "voidInvoices">;

/** credit notes on their way from the server: their sum and what of it pays the job's unpaid deposit / progress invoices at once */
export interface MissingCredit {
  noteCents: number;
  appliedCents: number;
}
/** the whole of it: `of` — each change order's own part, `earlier` — the parts before it; `invoiceCents` — the invoices of the pluses, on
 *  their way too */
export interface MissingNotes extends MissingCredit {
  of: Record<ID, MissingCredit & { earlierCents: number }>;
  invoiceCents: number;
}

/**
 * #5093: the credit notes the server will make of the minuses approved offline. An approval leaves the job's sum at or above «the floor −
 * the credit notes» (the engine's changeOrderFloorCents: the invoices, of the final only what is paid or on its way); a sum below it is
 * the notes not here yet. No approved minus without its note — nothing is on its way.
 * The approvals the server has not answered are gone through in their order: a minus takes the sum down to a note, a plus after a final
 * paid in full makes its own invoice (Ф5), which the next minus' note may pay. Such a plus is known by having no `billedInvoiceId`; with
 * a final paid in part, on its way or overdue the phone cannot tell it from one the server answered — then the plus only lowers the note,
 * and until the sync the rest is told low by that plus at most.
 */
export function missingCredit(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">): MissingNotes {
  const out: MissingNotes = { noteCents: 0, appliedCents: 0, of: {}, invoiceCents: 0 };
  const noted = new Set((d.creditNotes ?? []).map((n) => n.changeOrderId));
  const cos = (d.changeOrders ?? []).filter((c) => c.jobId === job.id && c.status === "approved").sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || (a.seq ?? Infinity) - (b.seq ?? Infinity));
  if (!cos.some((c) => c.amountCents < 0 && !noted.has(c.id))) return out;
  const own = contractInvoices(d, job.id)
    .filter((i) => i.status !== "void")
    .map((i) => ({ ...i, kind: i.kind ?? "final", pendingCents: sumCents((d.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)) }));
  // the tail the server has not answered: after the last one with its note or its invoice; pluses only after the final was paid in full
  const paidAt = own.find((i) => i.kind === "final")?.paidAt;
  const tail: typeof cos = [];
  for (const c of [...cos].reverse()) {
    // #5146: a hidden sum came from the server — its answer is in the job's sum already
    if (noted.has(c.id) || c.billedInvoiceId || c.amountHidden) break;
    if (c.amountCents > 0 && !(paidAt && c.approvedAt && Date.parse(paidAt) < Date.parse(c.approvedAt))) break;
    tail.unshift(c);
  }
  let sum = sumCents([job.amountCents, ...tail.map((c) => -c.amountCents)]);
  let owed = sumCents(own.filter((i) => i.kind !== "final").map((i) => Math.max(0, sumCents([i.totalCents, -i.paidCents, -i.pendingCents]))));
  const floor = sumCents([changeOrderFloorCents(own), -jobCreditCents(d, job.id)]);
  const take = (): MissingCredit => {
    const noteCents = Math.max(0, sumCents([floor, out.invoiceCents, -out.noteCents, -sum]));
    const appliedCents = Math.min(noteCents, owed);
    owed -= appliedCents;
    out.noteCents += noteCents;
    out.appliedCents += appliedCents;
    return { noteCents, appliedCents };
  };
  take(); // what is before the tail
  for (const c of tail) {
    const earlierCents = out.noteCents;
    sum += c.amountCents;
    if (c.amountCents > 0) {
      out.invoiceCents += c.amountCents;
      owed += c.amountCents;
    }
    out.of[c.id] = { ...(c.amountCents < 0 ? take() : { noteCents: 0, appliedCents: 0 }), earlierCents };
  }
  return out;
}

/**
 * #5093 (spec 82 §15.9а): «сумма · оплачено · кредит · остаток» of a job — the ONE rule of the job's head, the client card, the
 * statement and the change order (its card, its PDF, /p/). Left = the sum − what its invoices took (money and credit) + its credit
 * notes (the sum is already lower by them, #5074). Only the contract's own live invoices count: a credit applied to a standalone one
 * is outside the job's sum. `extra` — the credit notes not in `d`: by default the ones on their way (`missingCredit`); a waiting change
 * order gives what its approval would make.
 */
export function jobMoney(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">, extra: MissingCredit = missingCredit(d, job)): JobMoney {
  const own = contractInvoices(d, job.id).filter((i) => i.status !== "void");
  const taken = contractStatement(job.amountCents, own).paid;
  const applied = sumCents(own.map((i) => Math.min(i.creditedCents ?? 0, i.paidCents, i.totalCents)));
  const paid = sumCents([taken, -applied]);
  const remaining = Math.max(0, sumCents([job.amountCents, -taken, -extra.appliedCents, jobCreditCents(d, job.id), extra.noteCents]));
  return { contract: job.amountCents, paid, credit: sumCents([job.amountCents, -paid, -remaining]), remaining, coming: sumCents([extra.noteCents, -extra.appliedCents]) };
}

/** what `creditsAhead` reads */
export type CreditsDb = Pick<DB, "invoices"> & Pick<Partial<DB>, "creditNotes" | "creditApplications" | "voidInvoices" | "payments">;

/**
 * #5406 (spec 82 §15.9а): the money received on the job that its notes may still pay with outside its own bill, and the most a payment of
 * that bill may give back — the server's app.job_credit_money. Its deposit, stages and final: what their payments still bring (not one in
 * dispute, not what is on its way back) + the credits that paid them − what the job's notes have paid. A note put on the job's own bill is
 * in both and says nothing, so the rows of the credits are not needed. `payments` absent — not known: no limit, the server decides.
 */
export const jobCreditMoney = (d: JobMoneyIn, jobId: ID | null): number => Math.max(0, jobCreditBalance(d, jobId));
type JobMoneyIn = Pick<DB, "invoices"> & Pick<Partial<DB>, "payments" | "creditNotes">;
/** the same not cut at 0 (app.job_credit_balance): below it when the bank took back what a note had already paid with */
export function jobCreditBalance(d: JobMoneyIn, jobId: ID | null): number {
  if (!d.payments) return Number.MAX_SAFE_INTEGER;
  const own = d.invoices.filter((i) => i.jobId === jobId && isContractKind(i.kind) && i.status !== "void");
  const ids = new Set(own.map((i) => i.id));
  return sumCents([
    ...d.payments.filter((p) => ids.has(p.invoiceId) && !p.disputed).map((p) => Math.max(0, p.amountCents - (p.refundPendingCents ?? 0))),
    ...own.map((i) => i.creditedCents ?? 0),
    ...(d.creditNotes ?? []).filter((n) => n.jobId === jobId).map((n) => -n.appliedCents),
  ]);
}

/**
 * #5161 part 4: the client's credit notes as they will be once the server has answered what waits on this phone. In the cloud the phone never
 * changes a note, so a note is read less what the invoices issued here take of it, plus what the ones voided here give back — else a second
 * invoice of the same day would take the same money again. In the demo the notes move at once: nothing changes here.
 */
export function creditsAhead(d: CreditsDb): { creditNotes: CreditNote[]; creditApplications: CreditApplication[] } {
  let creditNotes = d.creditNotes ?? [];
  let creditApplications = d.creditApplications ?? [];
  if (!creditNotes.length) return { creditNotes, creditApplications };
  const move = (id: ID, cents: number) => {
    creditNotes = creditNotes.map((n) => {
      if (n.id !== id) return n;
      const next = { ...n, appliedCents: Math.max(0, sumCents([n.appliedCents, cents])) };
      return { ...next, status: creditNoteRemaining(next).status };
    });
  };
  const dead = new Set((d.voidInvoices ?? []).map((i) => i.id));
  const back = creditApplications.filter((a) => dead.has(a.invoiceId));
  if (back.length) creditApplications = creditApplications.filter((a) => !dead.has(a.invoiceId));
  for (const a of back) move(a.creditNoteId, -a.amountCents);
  const waiting = d.invoices.filter((i) => (i.creditHereCents ?? 0) > 0).sort((a, b) => (a.sentAt ?? "").localeCompare(b.sentAt ?? ""));
  // #5406: within the jobs' money at that moment — what the invoices after this one take is not theirs yet
  const later = new Map(waiting.map((i) => [i.id, i.creditHereCents!]));
  for (const i of waiting) {
    const invoices = d.invoices.map((x) => (later.has(x.id) ? { ...x, creditedCents: sumCents([x.creditedCents ?? 0, -later.get(x.id)!]) } : x));
    const now = creditNotes;
    later.delete(i.id);
    const limit = { separate: !isContractKind(i.kind), moneyOf: (job: ID | null) => jobCreditMoney({ invoices, payments: d.payments, creditNotes: now }, job) };
    for (const x of nextInvoiceDeduct(creditNotes.filter((n) => n.customerId === i.customerId), i.jobId, i.creditHereCents!, limit)) {
      move(x.id, x.cents);
      creditApplications = [...creditApplications, { id: `ahead-${i.id}-${x.id}`, creditNoteId: x.id, invoiceId: i.id, amountCents: x.cents, createdAt: i.sentAt ?? "" }];
    }
  }
  return { creditNotes, creditApplications };
}

/** what became of the job's credit (`moneyBack`): given back to the client (done or on its way), put on an invoice outside the job's sum, come from
 *  another job's note, still to give back; `next` — for all of the last the office chose «в следующий счёт» */
export type MoneyBack = { returnedCents: number; /** #5161: of `returnedCents` — sent by Stripe; absent — not known for some note */ sentCents?: number; outCents: number; inCents: number; openCents: number; next: boolean };

/**
 * #5161: the job's credit by what became of it: the sum − paid + returned + out − in = left to pay − left to give back. A note put on this job's own
 * invoice is on both sides and says nothing. null — the caller keeps the one neutral line (`creditWord`), never a guessed word: the notes do not
 * explain the figures (money above the sum with no note yet, a client page that knows only their total), or credits went both ways and the rows
 * that say which (`creditApplications`) are not here.
 */
export function moneyBack(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">, extra: MissingCredit = missingCredit(d, job)): MoneyBack | null {
  const ahead = creditsAhead(d);
  const notes = ahead.creditNotes.filter((n) => n.jobId === job.id);
  const own = contractInvoices(d, job.id).filter((i) => i.status !== "void");
  const onOwn = sumCents(own.map((i) => Math.min(i.creditedCents ?? 0, i.paidCents, i.totalCents)));
  const applied = sumCents(notes.map((n) => n.appliedCents));
  const noteIds = new Set(notes.map((n) => n.id));
  const ownIds = new Set(own.map((i) => i.id));
  const apps = ahead.creditApplications.filter((a) => noteIds.has(a.creditNoteId));
  const known = sumCents(apps.map((a) => a.amountCents)) === applied;
  if (!known && applied > 0 && onOwn > 0) return null;
  const outCents = known ? sumCents(apps.filter((a) => !ownIds.has(a.invoiceId)).map((a) => a.amountCents)) : applied;
  const inCents = sumCents([onOwn, -applied, outCents]);
  const returnedCents = sumCents(notes.map((n) => n.refundedCents));
  const coming = sumCents([extra.noteCents, -extra.appliedCents]);
  const open = notes.map((n) => ({ n, left: sumCents([n.amountCents, -n.refundedCents, -n.appliedCents]) })).filter((x) => x.left > 0);
  const openCents = sumCents([coming, ...open.map((x) => x.left)]);
  if (inCents < 0 || sumCents([returnedCents, outCents, -inCents, openCents]) !== -jobMoney(d, job, extra).credit) return null;
  const sent = sentOf(notes);
  return { returnedCents, ...(sent === undefined ? {} : { sentCents: sent }), outCents, inCents, openCents, next: coming === 0 && open.length > 0 && open.every((x) => x.n.autoCredit) };
}

/** #5161: Σ of the refunds sent by Stripe — only when it is known for every note that has a refund */
const sentOf = (notes: readonly Pick<CreditNote, "refundedCents" | "refundSentCents">[]): number | undefined =>
  notes.every((n) => n.refundedCents === 0 || n.refundSentCents !== undefined) ? sumCents(notes.map((n) => Math.min(n.refundSentCents ?? 0, n.refundedCents))) : undefined;

/** #5161: one note's money as `moneyBack` says the job's — for its card, its document, its message */
export function noteBack(n: Pick<CreditNote, "amountCents" | "refundedCents" | "appliedCents" | "autoCredit" | "refundSentCents">): MoneyBack {
  const sent = sentOf([n]);
  const openCents = Math.max(0, sumCents([n.amountCents, -n.refundedCents, -n.appliedCents]));
  return { returnedCents: n.refundedCents, ...(sent === undefined ? {} : { sentCents: sent }), outCents: 0, inCents: 0, openCents, next: n.autoCredit };
}

/** the lines of what is already done with the credit, in the reader's words; what is still to give back is the caller's last line */
export function backRows(b: MoneyBack, reader: "client" | "office"): { word: DictKey; cents: number }[] {
  const rows: { word: DictKey; cents: number }[] = [
    // #5161: known what went by Stripe — «отдали» and «отправили» apart (Stripe never tells the money arrived); else one line
    ...(b.sentCents === undefined
      ? [{ word: `c5161.back.${reader}` as const, cents: b.returnedCents }]
      : [{ word: `c5161.gave.${reader}` as const, cents: sumCents([b.returnedCents, -b.sentCents]) }, { word: `c5161.sent.${reader}` as const, cents: b.sentCents }]),
    { word: "c5161.movedOut", cents: b.outCents },
    { word: "c5161.movedIn", cents: b.inCents },
  ];
  return rows.filter((x) => x.cents > 0);
}

/**
 * The credit's word: one in Russian, whatever became of the money — «Переплата клиента», to the client «Ваша переплата» (founder, 23.12:
 * «кредит» reads as a loan). The figures know only a balance; whether it waits, went back or was put on an invoice is said by the credit
 * note's own card, from its status. English and Spanish: «Credit issued» left this job, «Credit applied» came from another. `asked` — an
 * approval not given yet would issue it: «Переплата, если согласуете» to the client, «…если согласуют» to the office.
 */
export const creditWord = (cents: number, reader: "client" | "office", asked = false): DictKey =>
  asked ? `c5093.if.${reader}` : reader === "client" ? (cents > 0 ? "c5093.yoursApplied" : "c5093.yours") : cents > 0 ? "c5093.applied" : "c5093.issued";
/** its sum with the sign of what it does to the rest: «+$500» — more is left to collect, «−$500» — less */
export const creditText = (cents: number, money: (c: number) => string): string => `${cents < 0 ? "+" : "−"}${money(Math.abs(cents))}`;

/**
 * #5140, #5161: what stands between the job's sum and a final invoice — one rule of the invoice's screen and its PDF: the job's sum −
 * `prior` + `creditCents` = the invoice.
 * - `prior` — the contract's invoices sent before it, and the ones change orders made for themselves (Ф4/Ф5) whenever sent: the change
 *   order is in the job's sum, its money is on that invoice, not on this one;
 * - the credit — the notes bill the job back, so that much was billed again; the ones on their way (`missingCredit`) too. Never more than
 *   what the rows lack: a note may answer an invoice that is not among them.
 * `adds` — the rows do give the invoice: a plus approved offline has no invoice of its own yet, a role that does not read the notes (the
 * tech) lacks the credit; the screen then keeps the parts alone. Another kind of invoice is not «the rest of the job» — nothing.
 */
export function finalLess(d: JobMoneyDb, inv: Invoice, job: Pick<Job, "id" | "amountCents">): { prior: Invoice[]; creditCents: number; adds: boolean; word: DictKey } {
  if (inv.kind !== "final" && inv.kind !== undefined) return { prior: [], creditCents: 0, adds: false, word: "c5161.takenAfter" };
  const own = new Set((d.changeOrders ?? []).filter((c) => c.jobId === job.id && c.status === "approved" && c.billedInvoiceId).map((c) => c.billedInvoiceId));
  const prior = contractInvoices(d, job.id).filter((i) => i.id !== inv.id && ((i.sentAt ?? "") <= (inv.sentAt ?? "~") || own.has(i.id)));
  const creditCents = billedAgainCents(job.amountCents, [...prior, inv], sumCents([jobCreditCents(d, job.id), missingCredit(d, job).noteCents]));
  // #5161: the reductions made before this invoice came off the invoices before it; one made after it is out may have lowered this very invoice
  const before = (d.creditNotes ?? []).filter((n) => n.jobId === job.id).every((n) => !!inv.sentAt && n.createdAt < inv.sentAt) && missingCredit(d, job).noteCents === 0;
  const word: DictKey = prior.length > 0 && before ? "c5161.takenOff" : "c5161.takenAfter";
  return { prior, creditCents, adds: sumCents([job.amountCents, creditCents, ...prior.map((i) => -i.totalCents)]) === inv.totalCents, word };
}

/** #5161: how much of the credit notes the invoices billed again — by it Σ the contract's invoices is above the job's sum. The client's page
 *  (/p/) says it under the job's sum: the sum + the credit = what was invoiced. Never more than the notes; a standalone invoice is outside */
export function billedAgainCents(jobCents: number, invoices: readonly { kind?: string; totalCents: number }[], creditCents: number): number {
  const over = sumCents([-jobCents, ...invoices.filter((i) => isContractKind(i.kind)).map((i) => i.totalCents)]);
  return Math.max(0, Math.min(creditCents, over));
}

/** #5161: the total under the credit on /p/ — the job's sum + the credit, only when it is exactly the invoices listed below it (a standalone
 *  one among them would make another sum); null — no total */
export function invoicedInTotal(jobCents: number, invoices: readonly { kind?: string; totalCents: number }[], creditCents: number): number | null {
  const credit = billedAgainCents(jobCents, invoices, creditCents);
  const total = sumCents(invoices.map((i) => i.totalCents));
  return credit > 0 && sumCents([jobCents, credit]) === total ? total : null;
}

/** #5161: the credit in a short summary (the job's head, the estimate, the client card) — by what became of it; what is still to give back the
 *  summary says itself («Осталось вернуть»). Not known — the neutral line */
export function creditAside(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">, creditCents: number, t: (k: DictKey) => string, money: (c: number) => string): string[] {
  const back = moneyBack(d, job);
  if (back) return backRows(back, "office").map((x) => `${t(x.word)} ${money(x.cents)}`);
  return creditCents ? [`${t(creditWord(creditCents, "office"))} ${creditText(creditCents, money)}`] : [];
}

/** #5074: Σ the tax of the job's credit notes — a new invoice's tax counts what is left net of it (the server's app.invoice_tax_split) */
export const jobCreditTaxCents = (d: Pick<Partial<DB>, "creditNotes">, jobId: ID): number =>
  sumCents((d.creditNotes ?? []).filter((n) => n.jobId === jobId).map((n) => n.taxCents));

/**
 * review of #2061: what kind the rest of the contract is issued as — a final, unless the job already has a live one
 * (the server keeps one final per job: invoices_one_deposit_final_idx, and refuses a second) → then a progress invoice,
 * as the job's «Договор» block offers «Счёт за этап» once a final exists. An older final with no kind counts as a final.
 */
export function restInvoiceKind(d: Pick<DB, "invoices">, jobId: ID): "final" | "progress" {
  return contractInvoices(d, jobId).some((i) => i.kind === "final" || i.kind === undefined) ? "progress" : "final";
}
