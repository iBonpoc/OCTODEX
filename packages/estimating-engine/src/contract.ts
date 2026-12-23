import { dec, roundCents } from "./decimal.js";

/**
 * Contract statement (docs/13 §5): the signed estimate is the contract; invoices bill parts of it
 * (deposit → progress → final balance); each invoice takes any number of partial payments.
 */
export interface InvoiceLike {
  totalCents: number;
  paidCents: number;
  void?: boolean;
}

export interface ContractStatement {
  contract: number;
  /** Σ non-void invoice totals */
  invoiced: number;
  /** Σ payments on those invoices */
  paid: number;
  /** contract − invoiced (what is still to bill; ≥ 0) */
  toInvoice: number;
  /** invoiced − paid (what clients owe on issued invoices; ≥ 0) */
  due: number;
  /** contract − paid */
  remaining: number;
}

/** `creditNotesCents` (#3867, spec 82 §15): Σ the job's credit notes — they bill the job back, so what is left to bill is
 *  counted net of them (the server's app.job_contract_billed the same). */
export function contractStatement(contractCents: number, invoices: InvoiceLike[], creditNotesCents = 0): ContractStatement {
  const live = invoices.filter((i) => !i.void);
  const invoiced = live.reduce((s, i) => s + i.totalCents, 0);
  const billedNet = invoiced - Math.max(0, creditNotesCents);
  const paid = live.reduce((s, i) => s + Math.min(i.paidCents, i.totalCents), 0);
  return {
    contract: contractCents,
    invoiced,
    paid,
    toInvoice: Math.max(0, contractCents - billedNet),
    due: Math.max(0, invoiced - paid),
    remaining: Math.max(0, contractCents - paid),
  };
}

/** Progress invoice as a share of the contract (basis points), never more than what is left to bill. */
export function progressAmount(contractCents: number, alreadyInvoiced: number, bps: number): number {
  const want = roundCents(dec(contractCents).mul(bps).div(10000));
  return Math.max(0, Math.min(want, contractCents - alreadyInvoiced));
}

/**
 * #5065: a progress invoice typed as a share of the contract, against what is left to bill. A share above the rest is `above` — an error
 * on the screen, never a quiet cut to the rest (80 % of $3,000 with $1,500 billed went out as $1,500). Each invoice's share is rounded to
 * a cent, so shares that make 100 % may pass the rest by up to half a cent each (50 % + 50 % of $100.01): that is the rest itself.
 * `billsBefore` — how many invoices of the contract are out already.
 */
export function progressShare(contractCents: number, toInvoiceCents: number, bps: number, billsBefore: number): { cents: number; above: boolean } {
  const want = roundCents(dec(contractCents).mul(bps).div(10000));
  const rest = Math.max(0, toInvoiceCents);
  const above = (want - rest) * 2 > billsBefore + 1;
  return { cents: above ? 0 : Math.max(0, Math.min(want, rest)), above };
}

/** What is still owed on one invoice: total − paid, never below 0 (an overpayment owes nothing; PRD 18). The one rule for
 *  the invoice card, the reminder text and the invoice PDF (#1550, rule 8). */
export const invoiceOwes = (invoice: Pick<InvoiceLike, "totalCents" | "paidCents">): number => Math.max(0, invoice.totalCents - invoice.paidCents);

/** What a list of invoices still owes together (a job's, a client's): the sum of invoiceOwes, so an overpaid invoice never
 *  takes from another one. The one rule for the job screen, the client's balance and the page of the client (#1898, rule 8). */
export const invoicesOwe = (invoices: readonly Pick<InvoiceLike, "totalCents" | "paidCents">[]): number =>
  invoices.reduce((s, i) => s + invoiceOwes(i), 0);

/** A payment can't exceed the invoice balance; returns the accepted amount (0 if nothing is due). */
export const acceptPayment = (invoice: InvoiceLike, amountCents: number): number =>
  Math.max(0, Math.min(amountCents, invoice.totalCents - invoice.paidCents));

/**
 * Client money on the client card (docs/specs/04 §2): "owes" = unpaid part of the client's live invoices;
 * "paid total" = all payments (net of refunds) over the client's lifetime; "invoiced" = all live invoices ever issued.
 * Integer cents, never negative.
 */
export function clientMoney(
  invoices: InvoiceLike[],
  paymentsNetCents: number[],
): { owesCents: number; paidTotalCents: number; invoicedCents: number } {
  const live = invoices.filter((i) => !i.void);
  const owesCents = live.reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0);
  const invoicedCents = live.reduce((s, i) => s + i.totalCents, 0);
  const paidTotalCents = Math.max(0, paymentsNetCents.reduce((s, p) => s + p, 0));
  return { owesCents, paidTotalCents, invoicedCents };
}

/**
 * What a payment on a visit takes (#757, audit B-02 / B-05 / A-17) — the same rule as the server's
 * public.record_visit_payment (migration 20261111060000, tests T180–T181): the job's live final invoice with a balance takes
 * the payment for its balance; with no final invoice, a new final one bills what is not yet billed (contract − every live
 * invoice of the job, a deposit included — billed, paid or not). Nothing left — 0.
 * `expectedCents` — the money in the tech's hand (what the phone showed): less than due → a partial payment of it; more
 * than due (or nothing due) → `overCents` > 0: the server refuses (never another amount silently, review #857 О1) and the
 * tech is told to hand the payment to the office.
 * #3131 (spec 82 §5, S12d): the final paid in full — the oldest unpaid invoice of the job's approved change orders
 * (`changeOrder: true`; `invoices` in the order they were made) takes the payment: `into = "co"`, `index` — its place in
 * `invoices`. The server the same (record_visit_payment, migration 20261117840000, db test T505).
 */
export function visitPayment(
  contractCents: number,
  invoices: (InvoiceLike & { kind?: string; changeOrder?: boolean })[],
  expectedCents?: number,
  creditNotesCents = 0,
): { amountCents: number; into: "final" | "new" | "co" | "none"; overCents: number; index?: number } {
  const live = invoices.filter((i) => !i.void);
  const fin = live.find((i) => i.kind === "final");
  let due = fin ? Math.max(0, fin.totalCents - fin.paidCents) : contractStatement(contractCents, live, creditNotesCents).toInvoice;
  let into: "final" | "new" | "co" | "none" = due > 0 ? (fin ? "final" : "new") : "none";
  let index: number | undefined;
  if (fin && due === 0) {
    const at = invoices.findIndex((i) => i !== fin && !i.void && i.changeOrder === true && i.totalCents - i.paidCents > 0);
    if (at >= 0) {
      index = at;
      due = invoices[at]!.totalCents - invoices[at]!.paidCents;
      into = "co";
    }
  }
  const at = index == null ? {} : { index };
  if (expectedCents == null || expectedCents <= 0) return { amountCents: due, into, overCents: 0, ...at };
  if (expectedCents <= due) return { amountCents: expectedCents, into, overCents: 0, ...at };
  return { amountCents: 0, into, overCents: expectedCents - due, ...at };
}

/**
 * #865 (X-03): may an invoice of `amountCents` be issued on this contract — Σ live invoices (void ones do not count) plus
 * it never more than the contract. The server refuses the same from В1-4б (hint invoice_over_contract, with voiding #1107).
 */
export function canIssue(contractCents: number, invoices: InvoiceLike[], amountCents: number, creditNotesCents = 0): boolean {
  if (!(amountCents > 0)) return false;
  // #3867: the job's credit notes bill it back (app.invoice_tax_split the same)
  const invoiced = invoices.filter((i) => !i.void).reduce((s, i) => s + i.totalCents, 0) - Math.max(0, creditNotesCents);
  return invoiced + amountCents <= contractCents;
}

/**
 * #865 (X-01, X-02): the tax inside an invoice of a contract. The contract total already holds the tax; an invoice keeps
 * its total and splits it into subtotal + tax: tax = round half up (amount × contract tax / contract). The invoice that
 * bills the rest of the contract takes what is left of the tax, so the invoices' tax adds up to the contract's.
 * Never below 0, never above the invoice or the tax still left. A contract with an invoice issued before the split (no tax
 * though its share is not 0): every invoice takes its own share, the last one too (no rest gathered into it). The server
 * counts the same (app.invoice_tax_split, migration 20261112060000); tests: engine contract.test.ts, db T196.
 * #3851: «before the split» is told by the estimate itself (`base`: the contract and its tax without the approved change
 * orders, server jobs.co_total_cents / co_tax_cents). An estimate without tax had invoices of tax 0 rightly: when the tax
 * comes with a change order, the invoice that bills the rest takes it all (the change order's own tax), not a share.
 * Without `base` — the contract itself (no change orders).
 * #5074: `credited` — Σ the job's credit notes and their tax: they bill the job back, so «the rest» and the tax left are
 * counted net of them, as the server.
 */
export function invoiceTaxShare(
  contractCents: number,
  contractTaxCents: number,
  invoices: (InvoiceLike & { taxCents?: number })[],
  amountCents: number,
  base?: { contractCents: number; taxCents: number },
  credited: { cents: number; taxCents: number } = { cents: 0, taxCents: 0 },
): number {
  if (!(contractCents > 0) || !(contractTaxCents > 0) || !(amountCents > 0)) return 0;
  const live = invoices.filter((i) => !i.void);
  const invoiced = live.reduce((s, i) => s + i.totalCents, 0) - Math.max(0, credited.cents);
  const left = Math.max(0, contractTaxCents - live.reduce((s, i) => s + (i.taxCents ?? 0), 0) + Math.max(0, credited.taxCents));
  const prop = (cents: number) => roundCents(dec(cents).mul(contractTaxCents).div(contractCents));
  // an invoice issued before the split (#865) has no tax although its share is not 0: the rest of the tax is not this
  // invoice's — the one that bills the rest counts its own share only (director's decision 12.11, З4)
  const baseCents = base ? base.contractCents : contractCents;
  const baseTax = base ? base.taxCents : contractTaxCents;
  const propBase = (cents: number) => (baseCents > 0 && baseTax > 0 ? roundCents(dec(cents).mul(baseTax).div(baseCents)) : 0);
  const before = live.some((i) => !((i.taxCents ?? 0) > 0) && propBase(i.totalCents) > 0);
  const share = invoiced + amountCents >= contractCents && !before ? left : prop(amountCents);
  return Math.max(0, Math.min(share, left, amountCents));
}

/** what the live (not void) invoices already bill; the lines of a job never go below it — the database refuses the same (t19_job_total_floor, db T69) */
export const invoicedCents = (invoices: Pick<InvoiceLike, "totalCents" | "void">[]): number =>
  invoices.filter((i) => !i.void).reduce((s, i) => s + i.totalCents, 0);

/** true when a new total of the job's lines would be below what is already invoiced net of the job's credit notes (#5074) — the
 *  change is refused */
export function jobLinesBelowInvoiced(newTotalCents: number, invoices: Pick<InvoiceLike, "totalCents" | "void">[], creditNotesCents = 0): boolean {
  return newTotalCents < invoicedCents(invoices) - Math.max(0, creditNotesCents);
}
