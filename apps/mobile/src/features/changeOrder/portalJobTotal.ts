/**
 * #4918 PR В (CA B&P §7159): «What the job total is made of» on the client's page of a change order (/p/) — the page's raw facts
 * of the job (`PortalJobTotalRaw`: the server's `job_total` of portal_change_order, or the demo's) laid out as the slice of the
 * data the one model reads, then the same `changeOrderJobTotal` as the PDF and the card, in the client's words. The server
 * gives no ids: change orders are told by their seq, invoices by their place. Pure: test/portalJobTotal.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import { signedPaper, type ChangeOrderPortalData } from "@/cloud/changeOrderPortal";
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
  // (#5190: one voided since has no number — the server still says it was separate)
  const billedId = raw.billedInvoiceNumber ? (invoices.find((i) => i.number === raw.billedInvoiceNumber)?.id ?? "portal-billed") : raw.billedSeparately ? "portal-billed" : undefined;
  // a plus the server says is not separate went to the final — the one that stands now, whatever became of the first
  // a plus after the final was paid in full made its own invoice (Ф5) even when the server names no number: on this page nothing is on its way
  const okAt = mine?.approvedAt ?? d.approvedAt;
  const fin = invoices.find((i) => i.kind === "final");
  const ownInvoice = billedId ?? (raw.billedSeparately === false && d.status === "approved" && d.amountCents > 0 ? fin?.id : undefined) ?? (d.status === "approved" && d.amountCents > 0 && okAt && fin?.paidAt && Date.parse(fin.paidAt) < Date.parse(okAt) ? "portal-billed" : undefined);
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
  // #5161: what became of the notes — the earlier ones by their sums (when the server gives them), this one by its own
  const was = raw.creditNotesWas;
  const own = d.status === "approved" ? d.creditNote : undefined;
  const credit = [
    // the earlier credit notes of the job — one sum is all the approval rule reads of them
    ...(raw.creditNotesCents
      ? [{ id: "portal-cn-prior", jobId: JOB, changeOrderId: "portal-prior", number: "", amountCents: raw.creditNotesCents, refundedCents: was?.refundedCents ?? 0, refundSentCents: was ? was.sentCents : undefined, appliedCents: was?.appliedCents ?? 0, outCents: was?.appliedOutCents, autoCredit: was?.leftNext ?? false, payBack: was?.leftPayBack }]
      : []),
    // this change order's own (the page's `creditNote`); #5093: what is left of it is the server's `remaining_cents`
    ...(own ? [{ id: "portal-cn-own", jobId: JOB, changeOrderId: THIS, number: own.number, amountCents: own.amountCents, refundedCents: own.refundedCents, refundSentCents: own.refundSentCents, appliedCents: own.amountCents - own.remainingCents - own.refundedCents, outCents: own.appliedOutCents, autoCredit: own.autoCredit, payBack: own.payBack }] : []),
  ];
  // where each note's credit went: to an invoice outside the job's sum, or to one of its own (the model asks only that)
  const creditApplications = credit.flatMap((n) =>
    n.outCents === undefined
      ? []
      : [
          { id: `${n.id}-out`, creditNoteId: n.id, invoiceId: "portal-outside", amountCents: n.outCents, createdAt: "" },
          { id: `${n.id}-in`, creditNoteId: n.id, invoiceId: invoices[0]?.id ?? "portal-outside", amountCents: sumCents([n.appliedCents, -n.outCents]), createdAt: "" },
        ].filter((a) => a.amountCents > 0),
  );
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
    creditNotes: credit.map(({ outCents: _out, ...n }) => ({ ...n, customerId: "", taxCents: 0, status: "open", createdAt: "" })),
    creditApplications,
    pendingPayments: invoices.filter((i) => i.pendingCents > 0).map((i) => ({ id: `portal-pp-${i.id}`, invoiceId: i.id, amountCents: i.pendingCents })),
  } as unknown as DB;
  const v = changeOrderJobTotal(db, co, t, "client", raw.companyToday);
  // #5161: a server that gives only the total of the earlier notes — what became of them is not known here, so nothing is said of it
  if (v?.pay && raw.creditNotesCents && !was) delete v.pay.back;
  // its own invoice not on the list: the number the server named
  if (v?.way && v.way.kind === "new" && !v.way.pending && !v.way.number && raw.billedInvoiceNumber) return { ...v, way: { ...v.way, number: raw.billedInvoiceNumber } };
  return v;
}

/**
 * #5330: the same for the signed PDF — the job's price as it was signed. The payments are today's and stand only beside today's price:
 * a change order approved since under a smaller number moves the price of today, so «left to pay» would be counted from another sum —
 * then the price kept, and no payments. How the difference is paid is today's too: counted from the old price beside today's invoices it
 * would promise a refund nobody owes. No kept price — as the page.
 */
export function signedJobTotal(d: ChangeOrderPortalData, t: Tr): JobTotalView | null {
  const paper = signedPaper(d);
  const now = portalJobTotal(paper, t);
  const price = d.signedCopy?.paper?.price;
  if (!price || !d.jobTotal) return now;
  const then = portalJobTotal({ ...paper, jobTotal: { ...d.jobTotal, ...price } }, t);
  if (!then || JSON.stringify(then.rows) === JSON.stringify(now?.rows)) return now;
  const { pay: _pay, ...rest } = then;
  return { ...rest, way: now?.way ?? null };
}
