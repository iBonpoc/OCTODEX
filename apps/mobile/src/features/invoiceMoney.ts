/** #5205: what came of an invoice — one shape for the client's page (the server's answer, cloud/portal.ts), the demo and the paper (docPdf.ts). Pure. */
import { sumCents } from "@octo/estimating-engine";
import type { DB, Invoice, PaymentMethod } from "@/data/types";
import { paidAtIn } from "@/features/invoicePaidAt";

/**
 * #5205: what came of an invoice, for the client (app.client_invoice_money): paidCents = Σ payments' amountCents + refundedNoteCents +
 * creditedCents (+ what was marked paid by hand). None — an older server, not signed, another client's: no invoice PDF is offered then.
 */
export interface InvoiceMoney {
  sentAt?: string;
  /** the day the last cent closed it; none — it is not closed, or not known */
  closedAt?: string;
  /** of paidCents — a refund credited: nobody paid it as money */
  creditedCents: number;
  /** given back through a credit note: the invoice stays closed by it, though the payment's row is net */
  refundedNoteCents: number;
  /** the money that came, the oldest first; amountCents — net of refundedCents (0 — all of it given back) */
  payments: { at: string; method: PaymentMethod; methodLabel?: string; receiptNumber?: string; amountCents: number; refundedCents: number;
    /** of refundedCents — Stripe took it, the bank has not settled it yet (may overlap refundedNoteCents: never add the two) */ refundOnWayCents: number;
    /** the simulated card of a demo company: no money moved (#885) */ demo: boolean }[];
  credits: { at: string; amountCents: number }[];
}

type MoneyDb = Pick<DB, "payments"> & Pick<Partial<DB>, "creditApplications" | "creditNotes" | "creditRefunds">;
/** #5205: the same of what this device holds (the demo's page, «open as client»). A payment given back in full is not on the phone
 *  (cloud/repo.ts paymentsFromRows): no row of it here, the server's page has one */
export function invoiceMoneyLocal(db: MoneyDb, inv: Invoice): InvoiceMoney {
  const pays = db.payments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.at.localeCompare(b.at));
  const credited = inv.creditedCents ?? 0;
  const beyond = inv.paidCents - credited - sumCents(pays.map((p) => p.amountCents));
  // which payment a note's refund came from the phone does not know: what the job's notes gave back, never more than «paid» has without a record
  const notes = new Set((db.creditNotes ?? []).filter((x) => x.jobId === inv.jobId).map((x) => x.id));
  const byNote = Math.max(0, Math.min(beyond, sumCents((db.creditRefunds ?? []).filter((r) => notes.has(r.creditNoteId)).map((r) => r.amountCents))));
  return {
    sentAt: inv.sentAt,
    closedAt: inv.totalCents > 0 && inv.paidCents >= inv.totalCents ? (inv.paidAt ?? (beyond <= byNote ? paidAtIn(db, inv) : undefined)) : undefined,
    creditedCents: credited,
    refundedNoteCents: byNote,
    payments: pays.map((p) => ({ at: p.at, method: p.method, methodLabel: p.methodLabel, receiptNumber: p.receiptNumber, amountCents: p.amountCents, refundedCents: p.refundedCents ?? 0, refundOnWayCents: 0, demo: p.reference === "stripe-simulated" })),
    credits: (db.creditApplications ?? []).filter((a) => a.invoiceId === inv.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((a) => ({ at: a.createdAt, amountCents: a.amountCents })),
  };
}
