/**
 * #4918 PR В (CA B&P §7159): «What the job total is made of» on the client's page of a change order (/p/) — the page's raw facts
 * of the job (`PortalJobTotalRaw`: the server's `job_total`, or the demo's) laid out as the slice of the data the one model reads,
 * then the same `changeOrderJobTotal` as the PDF and the card, in the client's words. Pure: test/portalJobTotal.test.ts.
 */
import type { ChangeOrderPortalData } from "@/cloud/changeOrderPortal";
import type { ChangeOrder, DB } from "@/data/types";
import type { DictKey } from "@/i18n";
import { changeOrderJobTotal, type JobTotalView } from "./jobTotal";

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;

const JOB = "portal-job";
const EST = "portal-estimate";

export function portalJobTotal(d: ChangeOrderPortalData, t: Tr): JobTotalView | null {
  const raw = d.jobTotal;
  if (!raw || (d.status !== "sent" && d.status !== "approved")) return null;
  const approved = raw.changeOrders.map(
    (c): ChangeOrder => ({ id: c.id, jobId: JOB, seq: c.seq, number: c.number, lines: [], amountCents: c.amountCents, taxCents: 0, status: "approved", ...(c.approvedAt ? { approvedAt: c.approvedAt } : {}) }),
  );
  const mine = approved.find((c) => c.id === raw.changeOrderId);
  const co: ChangeOrder = {
    ...(mine ?? { id: raw.changeOrderId, jobId: JOB, lines: [] }),
    seq: mine?.seq ?? d.seq,
    number: mine?.number ?? d.number,
    amountCents: d.amountCents,
    taxCents: d.taxCents,
    status: d.status,
    ...(d.status === "approved" && (mine?.approvedAt ?? d.approvedAt) ? { approvedAt: mine?.approvedAt ?? d.approvedAt } : {}),
    ...(raw.billedInvoiceId ? { billedInvoiceId: raw.billedInvoiceId } : {}),
  };
  const db = {
    jobs: [{ id: JOB, title: "", status: raw.jobDone ? "done" : "scheduled", amountCents: raw.contractTotalCents, ...(d.estimateNumber ? { estimateId: EST } : {}) }],
    estimates: d.estimateNumber ? [{ id: EST, number: d.estimateNumber }] : [],
    changeOrders: mine ? approved.map((c) => (c.id === co.id ? co : c)) : [...approved, co],
    invoices: raw.invoices.map((i) => ({
      id: i.id,
      jobId: JOB,
      customerId: "",
      number: i.number,
      kind: i.kind,
      totalCents: i.totalCents,
      paidCents: i.paidCents,
      creditedCents: i.creditedCents,
      ...(i.dueDate ? { dueDate: i.dueDate } : {}),
      ...(i.sentAt ? { sentAt: i.sentAt } : {}),
      ...(i.paidAt ? { paidAt: i.paidAt } : {}),
    })),
    creditNotes: raw.creditNotes.map((n, k) => ({ id: `portal-cn-${k}`, jobId: JOB, customerId: "", changeOrderId: n.changeOrderId, number: n.number, amountCents: n.amountCents, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: "" })),
    pendingPayments: raw.invoices.filter((i) => i.pendingCents > 0).map((i) => ({ id: `portal-pp-${i.id}`, invoiceId: i.id, amountCents: i.pendingCents })),
  } as unknown as DB;
  return changeOrderJobTotal(db, co, t, "client");
}
