/**
 * #4918 PR В (CA B&P §7159): «What the job total is made of» on the client's page of a change order (/p/) — the page's raw facts
 * of the job (`PortalJobTotalRaw`: the server's `job_total` of portal_change_order, or the demo's) laid out as the slice of the
 * data the one model reads, then the same `changeOrderJobTotal` as the PDF and the card, in the client's words. The server
 * gives no ids: change orders are told by their seq, invoices by their place. Pure: test/portalJobTotal.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import type { ChangeOrderPortalData } from "@/cloud/changeOrderPortal";
import type { ChangeOrder, DB } from "@/data/types";
import type { DictKey } from "@/i18n";
import { changeOrderJobTotal, type JobTotalView } from "./jobTotal";

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;

const JOB = "portal-job";
const EST = "portal-estimate";
const THIS = "portal-this";
const coId = (seq: number | undefined, k: number) => (seq === undefined ? `portal-co-${k}` : `portal-co-s${seq}`);

export function portalJobTotal(d: ChangeOrderPortalData, t: Tr): JobTotalView | null {
  const raw = d.jobTotal;
  if (!raw || (d.status !== "sent" && d.status !== "approved")) return null;
  const seq = raw.thisSeq ?? d.seq;
  const approved = raw.changeOrders.map(
    (c, k): ChangeOrder => ({ id: c.seq !== undefined && c.seq === seq ? THIS : coId(c.seq, k), jobId: JOB, seq: c.seq, number: c.number, lines: [], amountCents: c.cents, taxCents: 0, status: "approved",
      // the page is the server's: nothing is on its way, a plus has its invoice (the credit note that has not come yet is the phone's, #5093)
      billedInvoiceId: "portal-billed", ...(c.approvedAt ? { approvedAt: c.approvedAt } : {}) }),
  );
  const mine = approved.find((c) => c.id === THIS);
  // the app loads live invoices only (sent; a draft is not loaded — DB.invoices): the PDF and the card never see a draft, nor does
  // the page, so the three say the same
  const invoices = raw.invoices.filter((i) => i.sent).map((i, k) => ({ id: `portal-inv-${k}`, ...i }));
  // its own invoice (Ф4/Ф5): told by its number; one the list does not hold still says «a separate invoice»
  const billedId = raw.billedInvoiceNumber ? (invoices.find((i) => i.number === raw.billedInvoiceNumber)?.id ?? "portal-billed") : undefined;
  // a plus after the final was paid in full made its own invoice (Ф5) even when the server names no number: on this page nothing is on its way
  const okAt = mine?.approvedAt ?? d.approvedAt;
  const fin = invoices.find((i) => i.kind === "final");
  const ownInvoice = billedId ?? (d.status === "approved" && d.amountCents > 0 && okAt && fin?.paidAt && Date.parse(fin.paidAt) < Date.parse(okAt) ? "portal-billed" : undefined);
  const co: ChangeOrder = {
    id: THIS,
    jobId: JOB,
    lines: [],
    seq,
    number: mine?.number ?? d.number,
    amountCents: d.amountCents,
    taxCents: d.taxCents,
    status: d.status,
    ...(d.status === "approved" && (mine?.approvedAt ?? d.approvedAt) ? { approvedAt: mine?.approvedAt ?? d.approvedAt } : {}),
    ...(ownInvoice ? { billedInvoiceId: ownInvoice } : {}),
  };
  const credit = [
    // the earlier credit notes of the job — one sum is all the approval rule reads of them
    ...(raw.creditNotesCents ? [{ id: "portal-cn-prior", jobId: JOB, changeOrderId: "portal-prior", number: "", amountCents: raw.creditNotesCents,
      // #5139: what is left of them by the server; not known — nothing is said of it
      usedCents: raw.creditNotesCents - Math.min(raw.creditNotesCents, raw.creditNotesLeftCents ?? 0), autoCredit: raw.creditNotesLeftNext === true }] : []),
    // this change order's own (the page's `creditNote`); #5093: what is left of it is the server's `remaining_cents`
    ...(d.status === "approved" && d.creditNote ? [{ id: "portal-cn-own", jobId: JOB, changeOrderId: THIS, number: d.creditNote.number, amountCents: d.creditNote.amountCents, usedCents: d.creditNote.amountCents - d.creditNote.remainingCents, refundedCents: d.creditNote.refundedCents, autoCredit: d.creditNote.autoCredit }] : []),
  ];
  const db = {
    jobs: [{ id: JOB, title: "", status: "scheduled", amountCents: raw.contractTotalCents, ...(d.estimateNumber ? { estimateId: EST } : {}) }],
    estimates: d.estimateNumber ? [{ id: EST, number: d.estimateNumber }] : [],
    changeOrders: mine ? approved.map((c) => (c.id === THIS ? co : c)) : [...approved, co],
    invoices: invoices.map((i) => ({
      id: i.id,
      jobId: JOB,
      customerId: "",
      ...(i.number ? { number: i.number } : {}),
      kind: i.kind,
      totalCents: i.totalCents,
      paidCents: i.paidCents,
      creditedCents: i.creditedCents,
      ...(i.dueDate ? { dueDate: i.dueDate } : {}),
      ...(i.paidAt ? { paidAt: i.paidAt } : {}),
    })),
    // refunded or credited — the model reads only what is left
    creditNotes: credit.map(({ usedCents, refundedCents = 0, ...n }) => ({ ...n, customerId: "", taxCents: 0, refundedCents, appliedCents: usedCents - refundedCents, status: "open", createdAt: "" })),
    // more credit on the job's invoices than its own note gave: of the earlier notes or of another job — the page cannot tell, so it does
    // not say what became of the rest
    creditApplications: sumCents(invoices.map((i) => i.creditedCents)) > (d.status === "approved" ? (d.creditNote?.appliedCents ?? 0) : 0)
      ? invoices.filter((i) => i.creditedCents > 0).map((i) => ({ id: `portal-ca-${i.id}`, creditNoteId: "portal-other", invoiceId: i.id, amountCents: i.creditedCents, createdAt: "" })) : [],
    pendingPayments: invoices.filter((i) => i.pendingCents > 0).map((i) => ({ id: `portal-pp-${i.id}`, invoiceId: i.id, amountCents: i.pendingCents })),
  } as unknown as DB;
  const v = changeOrderJobTotal(db, co, t, "client", raw.companyToday);
  // the server gives one sum of the earlier notes, not whether it was refunded or applied: the word names both
  if (v?.pay && v.pay.goneCents > 0) {
    // an older server: what is left of them is not known — nothing is said (they may all still wait)
    if (raw.creditNotesCents > 0 && raw.creditNotesLeftCents === undefined) v.pay.goneCents = 0;
    if (v.pay.goneCents === 0 || raw.creditNotesCents > (raw.creditNotesLeftCents ?? 0)) v.pay.gone = "any";
  }
  // its own invoice not on the list: the number the server named
  if (v?.way && v.way.kind === "new" && !v.way.pending && !v.way.number && raw.billedInvoiceNumber) return { ...v, way: { ...v.way, number: raw.billedInvoiceNumber } };
  return v;
}
