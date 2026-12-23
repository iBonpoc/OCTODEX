/**
 * #1193 п.1: which invoices of a job are the contract's — its own module, so the job's lines (jobLines.ts) and the
 * contract's invoices (contractInvoice.ts) read the same rule without importing each other.
 */
import { changeOrderFloorCents, contractStatement, sumCents } from "@octo/estimating-engine";
import type { DB, ID, Invoice, Job } from "@/data/types";
import type { DictKey } from "@/i18n";
import { creditLeft } from "@/features/payments/creditNote";

/** #1193 п.1: an invoice of the contract — deposit, progress or final (no kind: an older final); a standalone or
 *  recurring one is extra work outside the contract (the director 12.11) — the server's app.job_contract_billed the same */
export const isContractKind = (kind: string | undefined): boolean => kind === undefined || kind === "deposit" || kind === "progress" || kind === "final";

/** what counts against the contract: its sent deposit / progress / final invoices (a standalone one is outside it) */
export const contractInvoices = (d: Pick<DB, "invoices">, jobId: ID): Invoice[] => d.invoices.filter((i) => i.jobId === jobId && isContractKind(i.kind));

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
export type JobMoneyDb = Pick<DB, "invoices"> & Pick<Partial<DB>, "creditNotes" | "pendingPayments" | "changeOrders">;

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
    if (noted.has(c.id) || c.billedInvoiceId) break;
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

/**
 * The credit's word on the office's screens — where the client's overpayment has gone (founder, 23.12: «кредит» in Russian reads as a loan):
 * given back, kept for him, put on another job, or a part of each; an overpayment of another job that paid here. Said from the job's
 * credit notes, never guessed: «возвращена» only when all of it went back. `row` — the full words where the line is wide.
 * English and Spanish say «Credit issued / applied» for all of them.
 */
export function creditWordOf(d: JobMoneyDb, job: Pick<Job, "id" | "amountCents">, row = false): DictKey {
  const missing = missingCredit(d, job);
  const m = jobMoney(d, job, missing);
  if (m.credit > 0) return row ? "c5093.appliedRow" : "c5093.applied";
  const gone = -m.credit;
  const notes = (d.creditNotes ?? []).filter((n) => n.jobId === job.id);
  const refunded = sumCents(notes.map((n) => n.refundedCents));
  const kept = sumCents([m.coming, ...notes.map(creditLeft)]);
  if (refunded === gone) return "c5093.refunded";
  if (kept === gone) return "c5093.kept";
  if (refunded === 0 && kept === 0) return row ? "c5093.movedRow" : "c5093.moved";
  return "c5093.issued";
}
/** the credit's word to the client (/p/, the PDF): the page is not told where earlier overpayments went, so it is «Ваша переплата»; `asked` — an
 *  approval not given yet would issue it: «Переплата, если согласуете», «…если согласуют» to the office */
export const creditWord = (cents: number, asked?: "client" | "office"): DictKey => (cents > 0 ? "c5093.appliedRow" : asked ? `c5093.if.${asked}` : "c5093.yours");
/** its sum with the sign of what it does to the rest: «+$500» — more is left to collect, «−$500» — less */
export const creditText = (cents: number, money: (c: number) => string): string => `${cents < 0 ? "+" : "−"}${money(Math.abs(cents))}`;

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
