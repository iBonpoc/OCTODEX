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
  return billing(invoices).reduce((s, i) => s + (i.kind === "final" ? Math.min(i.paidCents, i.totalCents) : i.totalCents), 0);
}

export type ChangeOrderApproval =
  | { ok: false; reason: "change_order_below_billed"; floorCents: number }
  | {
      ok: true;
      contractCents: number;
      /** what happens to the bills: the unpaid final takes the new rest; a final paid in full — a new invoice for the
       *  rest (progress); no final — nothing (the next invoice bills the new contract) */
      bill: { kind: "final"; totalCents: number } | { kind: "new"; totalCents: number } | { kind: "none" };
    };

/**
 * May a change order of `amountCents` be approved on a contract of `contractCents` (already holding the approved ones),
 * and what becomes of the job's invoices (spec 82 §4.3, S11c). The final changes BY the change order (the client sees
 * «изменён: ±$X»), never by the rest of the contract not billed yet:
 *  - an unpaid (or partly paid) final: + the change order; a negative one takes from the final first (never below what is
 *    paid on it), the rest from what is not billed yet;
 *  - a final paid in full is never changed: a positive change order is billed by a new invoice of its amount; a negative
 *    one takes from what is not billed yet;
 *  - a draft final (not sent yet, the client has not seen it) takes the change order the same way — never «paid in full»,
 *    never a new invoice (the server's change_order_approve does the same; review of PR-2a п.2);
 *  - no final: nothing changes (the next invoice bills the new contract).
 * Below the floor (changeOrderFloorCents) — refused; a draft invoice holds no floor (it is not billed yet).
 */
export function approveChangeOrder(contractCents: number, invoices: readonly JobInvoiceLike[], amountCents: number): ChangeOrderApproval {
  if (!Number.isInteger(contractCents) || !Number.isInteger(amountCents)) throw new RangeError("change order: whole cents only");
  const next = contractCents + amountCents;
  const floorCents = changeOrderFloorCents(invoices);
  if (next < floorCents) return { ok: false, reason: "change_order_below_billed", floorCents };
  // the final the change order goes into: a live one, sent or draft (a draft is not billed, but it is the bill to be sent)
  const fin = invoices.find((i) => !i.void && i.kind === "final");
  if (!fin || amountCents === 0) return { ok: true, contractCents: next, bill: { kind: "none" } };
  const paid = Math.min(fin.paidCents, fin.totalCents);
  if (!fin.draft && paid >= fin.totalCents) {
    return { ok: true, contractCents: next, bill: amountCents > 0 ? { kind: "new", totalCents: amountCents } : { kind: "none" } };
  }
  const finTotal = amountCents > 0 ? fin.totalCents + amountCents : Math.max(paid, fin.totalCents + amountCents);
  return { ok: true, contractCents: next, bill: { kind: "final", totalCents: finTotal } };
}
