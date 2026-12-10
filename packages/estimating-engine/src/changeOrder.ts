import { computeOption, type Line, type OptionTotals, type TaxContext } from "./estimate.js";

/**
 * Change orders — «Доп. работы» (spec 82, #3131). A change order adds to (or, < 0, takes from) the contract of a job; the
 * signed estimate never changes. Integer cents, the same rules as an estimate's option (rule 8). The server keeps the same
 * rules in change_order_approve (spec 82 §4.3) — the db tests mirror these examples.
 */

export type ChangeOrderStatus = "draft" | "sent" | "approved" | "declined";

export interface ChangeOrderLike {
  status: ChangeOrderStatus;
  /** the change order's total with its tax (may be < 0) */
  amountCents: number;
  /** its tax (may be < 0) */
  taxCents: number;
}

/** an invoice of a job as the change-order rules see it */
export interface JobInvoiceLike {
  kind?: string;
  totalCents: number;
  paidCents: number;
  void?: boolean;
  /** a draft is not billed yet (the floor counts sent invoices only, as app.invoice_tax_split) */
  draft?: boolean;
  /** a payment on its way (ACH, a card — payments.status = pending): the client is paying it (spec 82 §14.3 Ф4) */
  processing?: boolean;
  /** its due date is past (the company's day; spec 82 §14.3 Ф4, С21) */
  overdue?: boolean;
  /** #3867: the sum of its payments on their way — a final holds them (its floor and its shrink: the server's
   *  change_order_approve_as); a deposit / progress invoice is never credited past them (step 3а) */
  pendingCents?: number;
}

/** the kinds that bill the contract (a standalone invoice is outside it, decision 12.11) */
export const CONTRACT_KINDS: readonly string[] = ["deposit", "progress", "final"];

/** A change order's totals: its lines by the estimate's rules (no discount — a change order is priced as it is). */
export function changeOrderTotals(lines: Line[], tax: TaxContext): OptionTotals {
  return computeOption(lines, tax, null);
}

const approved = (cos: readonly ChangeOrderLike[]) => cos.filter((c) => c.status === "approved");

/** The job's contract: the base (the signed estimate, or the job's lines) + every approved change order. */
export function jobContractCents(baseCents: number, cos: readonly ChangeOrderLike[]): number {
  return approved(cos).reduce((s, c) => s + c.amountCents, baseCents);
}

/** The tax inside the job's contract: the base's tax + the tax of every approved change order. */
export function jobContractTaxCents(baseTaxCents: number, cos: readonly ChangeOrderLike[]): number {
  return approved(cos).reduce((s, c) => s + c.taxCents, baseTaxCents);
}

const billing = (invoices: readonly JobInvoiceLike[]) =>
  invoices.filter((i) => !i.void && !i.draft && CONTRACT_KINDS.includes(i.kind ?? ""));

/**
 * The lowest the contract may go (spec 82 §2.2 п.5): every sent, live contract invoice but the final + what is paid on the
 * final. A final not paid shrinks with a negative change order — never below its own payments; a standalone invoice
 * does not hold the floor.
 */
export function changeOrderFloorCents(invoices: readonly JobInvoiceLike[]): number {
  return billing(invoices).reduce((s, i) => s + (i.kind === "final" ? Math.min(i.paidCents + Math.max(0, i.pendingCents ?? 0), i.totalCents) : i.totalCents), 0);
}

export type ChangeOrderApproval =
  | { ok: false; reason: "change_order_below_billed"; floorCents: number }
  | {
      ok: true;
      contractCents: number;
      /** what happens to the bills (spec 82 §14.3): the final grows only when the client has paid nothing on it and it is
       *  not overdue (Ф3, Ф6); a final paid in part, with a payment on its way, overdue (Ф4) or paid in full (Ф5) — a new
       *  invoice of the change order's amount; no final — nothing (the next invoice bills the new contract; Ф1, Ф2) */
      bill: ChangeOrderBill;
    };

/**
 * May a change order of `amountCents` be approved on a contract of `contractCents` (already holding the approved ones),
 * and what becomes of the job's invoices (spec 82 §14.3, S11c; the server's change_order_approve keeps the same rule):
 *  - Ф3: a sent final not paid at all, no payment on its way, not overdue: + the change order (the same invoice);
 *  - Ф6: a draft final (the client has not seen it) takes the change order the same way;
 *  - Ф4: a final paid in part, with a payment on its way, or overdue — a positive change order never goes into it: a new
 *    invoice of its amount; a negative one takes from the final (never below what is paid on it), the rest from what is not
 *    billed yet;
 *  - Ф5: a final paid in full is never changed: a positive one — a new invoice; a negative one — from what is not billed;
 *  - Ф1, Ф2: no final — nothing changes (the next invoice bills the new contract).
 * Below the floor (changeOrderFloorCents) — refused; a draft invoice holds no floor (it is not billed yet).
 */
export function approveChangeOrder(contractCents: number, invoices: readonly JobInvoiceLike[], amountCents: number): ChangeOrderApproval {
  if (!Number.isInteger(contractCents) || !Number.isInteger(amountCents)) throw new RangeError("change order: whole cents only");
  const next = contractCents + amountCents;
  const floorCents = changeOrderFloorCents(invoices);
  if (next < floorCents) return { ok: false, reason: "change_order_below_billed", floorCents };
  return { ok: true, contractCents: next, bill: changeOrderBill(invoices, amountCents) };
}

/** What becomes of the job's final (spec 82 §14.3 Ф1–Ф6) — the one rule of approveChangeOrder and approveChangeOrderCredit. */
function changeOrderBill(invoices: readonly JobInvoiceLike[], amountCents: number): ChangeOrderBill {
  // the final the change order goes into: a live one, sent or draft (a draft is not billed, but it is the bill to be sent)
  const fin = invoices.find((i) => !i.void && i.kind === "final");
  if (!fin || amountCents === 0) return { kind: "none" };
  const paid = Math.min(fin.paidCents, fin.totalCents);
  const paidInFull = !fin.draft && paid >= fin.totalCents;
  if (amountCents > 0) {
    // Ф4, Ф5: the client is paying it (in part, on its way) or it is late — never grown; a new invoice of the change order
    const touched = !fin.draft && (paidInFull || paid > 0 || fin.processing === true || fin.overdue === true);
    if (touched) return { kind: "new", totalCents: amountCents };
    return { kind: "final", totalCents: fin.totalCents + amountCents };
  }
  if (paidInFull) return { kind: "none" };
  // never below what is paid and on its way (#3867: the rest is the credit note — the server the same)
  const held = Math.min(fin.totalCents, paid + Math.max(0, fin.pendingCents ?? 0));
  return { kind: "final", totalCents: Math.max(held, fin.totalCents + amountCents) };
}

export type ChangeOrderBill = { kind: "final"; totalCents: number } | { kind: "new"; totalCents: number } | { kind: "none" };

export type ChangeOrderCreditApproval =
  | { ok: false; reason: "change_order_below_billed"; floorCents: number }
  | {
      ok: true;
      contractCents: number;
      bill: ChangeOrderBill;
      /** step (3) of spec 82 §15.5: what the minus takes beyond (1) what is not billed and (2) the unpaid part of the final —
       *  a credit note of this amount (0 — none) */
      creditCents: number;
      /** step (3а): the credit note pays the job's sent, unpaid deposit / progress invoices at once, the oldest first
       *  (`index` — the invoice's place in `invoices`, given in the order they were made) */
      autoApplied: { index: number; cents: number }[];
    };

/**
 * A change order with the credit note (spec 82 §15.5, §15.6; #3867, decision #3855) — the server's
 * app.change_order_approve_as of migration 20261118020000 keeps the same rule (db tests T602–T616):
 *  (1) what is not billed yet and (2) the unpaid part of the final (approveChangeOrder's Ф3/Ф4) take the minus first;
 *  (3) the rest R — a credit note; (3а) it pays the job's sent, unpaid deposit / progress invoices at once (the oldest
 *  first; what a payment on its way already covers is not taken — `pendingCents`); what is left waits for the office's
 *  choice: refund or credit. Paid invoices never change. `priorCreditCents` — Σ the job's earlier credit notes (the
 *  contract is already below what is billed by them: only the new minus is credited). Never refused but for a minus larger than the whole job (the
 *  contract below 0 — change_order_below_billed, the old code kept: rule 16).
 */
export function approveChangeOrderCredit(
  contractCents: number,
  invoices: readonly (JobInvoiceLike & { pendingCents?: number })[],
  amountCents: number,
  priorCreditCents = 0,
): ChangeOrderCreditApproval {
  if (!Number.isInteger(contractCents) || !Number.isInteger(amountCents) || !Number.isInteger(priorCreditCents)) {
    throw new RangeError("change order: whole cents only");
  }
  const next = contractCents + amountCents;
  const floorCents = changeOrderFloorCents(invoices);
  if (next < 0) return { ok: false, reason: "change_order_below_billed", floorCents };
  // the job's earlier credit notes already took the contract below what is billed by their sum
  const creditCents = Math.max(0, floorCents - Math.max(0, priorCreditCents) - next);
  const autoApplied: { index: number; cents: number }[] = [];
  let left = creditCents;
  invoices.forEach((i, index) => {
    if (left <= 0 || i.void || i.draft || i.kind === "final" || !CONTRACT_KINDS.includes(i.kind ?? "")) return;
    const owes = Math.max(0, i.totalCents - i.paidCents - Math.max(0, i.pendingCents ?? 0));
    const cents = Math.min(left, owes);
    if (cents > 0) {
      autoApplied.push({ index, cents });
      left -= cents;
    }
  });
  return { ok: true, contractCents: next, bill: changeOrderBill(invoices, amountCents), creditCents, autoApplied };
}

/**
 * The due date of a change order's new invoice (spec 82 §14.3 Ф4, Ф5, С17): the day it was approved (the company's day,
 * YYYY-MM-DD) + the company's «Срок оплаты счетов» in days (0 — «при получении»). Calendar days, no time zone inside.
 */
export function changeOrderInvoiceDue(approvedDay: string, termsDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(approvedDay)) throw new RangeError("change order: a day is YYYY-MM-DD");
  const days = Number.isInteger(termsDays) && termsDays > 0 ? termsDays : 0;
  const [y, m, d] = approvedDay.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}
