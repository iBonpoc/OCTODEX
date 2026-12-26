/**
 * #5146: the prices a technician's phone got before the server stopped giving them do not stay in its copy of the company. The full read
 * replaces the copy; until it lands (no network, the first start of a new version, an office person made a technician) the copy itself
 * is cleaned — once, by the mark the read of a technician leaves (`DB.techPrices`). Marked as the server's readers mark the records: a
 * price that is gone is «not known», never $0. What stays: his own estimates, what the client signs on his phone now, the deposit,
 * the sum to take on a visit and the price list (its prices are what he prices his own estimate with). Only the copy: the queue of what
 * is not sent yet is another record and is not read or written here. Pure.
 */
import { contractStatement, DEFAULT_TAX, sumCents } from "@octo/estimating-engine";
import { coSignedVia } from "@/data/changeOrders";
import { contractInvoices, jobCreditCents } from "@/features/contractKind";
import { canCountersign } from "@/features/estimateSign";
import { invoiceState } from "@/features/invoiceStatus";
import { jobClient, nextCreditLeft } from "@/features/payments/creditNote";
import { visitDueParts, withHiddenSums, type VisitDueRow } from "@/features/visitDue";
import type { Activity, ChangeOrder, DB, Estimate, EstimateDoc, EstimateTemplate, Invoice, Job, JobLineItem } from "./types";

/** what the server hides now: 1 — job lines, the journal, change orders, estimates, templates; 2 — the job's sum and the invoices */
export const TECH_PRICES = 2;

/** app.meta_has_money: the keys of a journal entry's `meta` that carry a sum */
const MONEY_KEY = [
  /(cents|total|amount|price|cost|balance|deposit|discount|margin|markup|payment|refund|wage|hourly|dollar|commission)/i,
  /(^|_)(tax|paid|owed?|bps|ppm|rate|fees?|credit|sum|tips?|vat|usd)(_|$)/i,
  /(Tax|Paid|Owe|Bps|Ppm|Rate|Fee|Credit|Sum|Tip|Vat|Usd)/,
];
const withoutMoney = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(withoutMoney)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !MONEY_KEY.some((r) => r.test(k))).map(([k, x]) => [k, withoutMoney(x)]))
      : v;

/** what the server leaves of a line's mark (app.estimate_doc_no_prices): anything else may carry a price — the one kept, the line it was, a hand one */
const SOURCE_KEYS = new Set(["module", "key", "measurementId", "revisionId", "at", "engineVersion", "variant", "section", "qty", "unit", "gone", "keepName"]);

function docOf(doc: EstimateDoc, template: boolean): EstimateDoc {
  return {
    ...doc,
    options: doc.options.map((o) => ({
      ...o,
      lines: o.lines.map(({ unitCostCents: _c, catalogItemId, source, ...l }) => {
        const src = Object.fromEntries(Object.entries(source ?? {}).filter(([k]) => SOURCE_KEYS.has(k))) as unknown as NonNullable<typeof source>;
        return { ...l, unitPriceCents: 0, ...(template && catalogItemId ? { catalogItemId } : {}), ...(source && !template ? { source: src } : {}) };
      }),
    })),
    settings: template ? doc.settings : { discount: null, tax: doc.settings?.tax ?? DEFAULT_TAX, deposit: { kind: "none" } },
  };
}

function estimate(e: Estimate, d: DB): Estimate {
  if (e.pricesHidden || e.createdBy === d.me) return e;
  // the client reads what they sign, without the network too (#3744)
  // — the prices, never our costs (an office person made a technician)
  if (((e.status === "sent" && !e.linkRevokedAt) || e.status === "awaiting_countersign") && canCountersign(d, d.me)) {
    const { marginPct: _g, ...own } = e;
    return own.doc && Array.isArray(own.doc.options)
      ? { ...own, doc: { ...own.doc, options: own.doc.options.map((o) => ({ ...o, lines: o.lines.map(({ unitCostCents: _u, ...l }) => l) })) } }
      : own;
  }
  const { depositCents, marginPct: _m, approval, ...rest } = e;
  return {
    ...rest,
    pricesHidden: true,
    totalCents: 0,
    // signed by both: the deposit is his to take
    ...(e.status === "approved" && depositCents !== undefined ? { depositCents } : {}),
    ...(approval ? { approval: (({ taxCents: _t, signedHead: _h, ...a }) => ({ ...a, totalCents: 0 }))(approval) } : {}),
    ...(e.lines ? { lines: e.lines.map((l) => ({ ...l, totalCents: 0 })) } : {}),
    ...(e.doc && Array.isArray(e.doc.options) ? { doc: docOf(e.doc, false) } : {}),
  };
}

function template(t: EstimateTemplate): EstimateTemplate {
  if (t.hiddenPrices || !Array.isArray(t.doc?.options)) return t;
  const { costs: _c, ...rest } = t;
  const hidden = t.doc.options.flatMap((o) => o.lines).filter((l) => l.unitPriceCents !== 0).map((l) => l.id);
  return { ...rest, doc: docOf(t.doc, true), ...(hidden.length ? { hiddenPrices: hidden } : {}) };
}

function changeOrder(c: ChangeOrder, d: DB): ChangeOrder {
  // one made here and not read back yet is his own (its save is in the queue)
  if (c.priceHidden || c.local) return c;
  const job = d.jobs.find((j) => j.id === c.jobId);
  const toSign = !!job && ((c.status === "draft" || c.status === "sent") ? !job.closed : c.status === "approved" && c.approvalMethod === "manual" && !coSignedVia(c));
  const { signedHead: _h, ...rest } = c;   // the PDF is not his (#5384)
  return {
    ...rest, taxCents: 0, priceHidden: true,
    lines: c.lines.map(({ unitCostCents: _c, ...l }) => ({ ...l, unitPriceCents: 0 })),
    ...(toSign ? {} : { amountCents: 0, amountHidden: true as const }),
  };
}

function jobLine(l: JobLineItem, d: DB): JobLineItem {
  if (l.priceHidden) return l;
  const { catalogItemId, ...rest } = l;
  const item = catalogItemId ? d.catalog.find((c) => c.id === catalogItemId) : undefined;
  return { ...rest, unitPriceCents: 0, totalCents: 0, taxable: false, priceHidden: true, unit: item?.unit, ...(item?.kind === "material" ? { material: true as const } : {}) };
}

const activity = (a: Activity): Activity => (a.meta ? { ...a, meta: withoutMoney(a.meta) as Activity["meta"] } : a);

/** the job's sum and the invoices' → what is still to take, by the rule the visit counts by (visitDue.ts), as the server's visit_dues gives it */
function withoutSums(d: DB): DB {
  const rows: VisitDueRow[] = [];
  for (const j of [...d.jobs, ...(d.cancelledJobs ?? [])]) {
    const own = d.invoices.filter((i) => i.jobId === j.id);
    for (const p of visitDueParts({ ...d, jobs: [j] }, { jobId: j.id })) rows.push({ job_id: j.id, invoice_id: p.invoice?.id ?? null, amount_cents: p.amountCents });
    // billed above its sum, or a refund larger than what is not billed (as visit_dues): an extra signed later covers that first
    const client = jobClient(d, j);
    const refund = client ? nextCreditLeft(d, { customerId: client, jobId: j.id }) : 0;
    const over = sumCents([contractStatement(j.amountCents, contractInvoices(d, j.id)).invoiced, -(j.billedBackCents ?? 0), -jobCreditCents(d, j.id), -j.amountCents, j.overbilledCents ?? 0, refund]);
    if (over > 0 && !own.some((i) => i.kind === "final")) rows.push({ job_id: j.id, invoice_id: null, amount_cents: -over });
  }
  const job = ({ billedBackCents: _b, contractTaxCents: _t, ...j }: Job): Job => ({ ...j, amountCents: 0, amountHidden: true });
  const invoice = ({ creditedCents: _c, creditHereCents: _h, subtotalCents: _s, taxCents: _t, taxMode: _m, paidAt: _p, voidReason: _v, ...i }: Invoice): Invoice => ({
    ...i, totalCents: 0, paidCents: 0, amountHidden: true, ...((d.pendingPayments ?? []).some((p) => p.invoiceId === i.id) ? { onItsWay: true as const } : {}), payState: invoiceState({ totalCents: i.totalCents, paidCents: i.paidCents }),
  });
  const hidden: DB = {
    ...d, jobs: d.jobs.map(job), ...(d.cancelledJobs ? { cancelledJobs: d.cancelledJobs.map(job) } : {}),
    invoices: d.invoices.map(invoice), ...(d.voidInvoices ? { voidInvoices: d.voidInvoices.map(invoice) } : {}),
    // what is taken is counted already: his own rows and the ones the read made for the difference (withVisitDues)
    ...(d.pendingPayments ? { pendingPayments: [] } : {}),
    // a technician reads no credit note; what they take is in the rows already — never a second time
    ...(d.creditNotes ? { creditNotes: [] } : {}), ...(d.creditApplications ? { creditApplications: [] } : {}), ...(d.creditRefunds ? { creditRefunds: [] } : {}),
  };
  return withHiddenSums(hidden, rows);
}

/** an office person whose phone still holds a technician's copy: the jobs' sums did not come — shown and counted as another person's deal
 *  («—», in no total; nothing is changed on it) until the first read brings them. Not written to the device */
function untilRead(d: DB): DB {
  if (!d.jobs.some((j) => j.amountHidden)) return d;
  const job = (j: Job): Job => (j.amountHidden ? { ...j, moneyHidden: true } : j);
  return { ...d, jobs: d.jobs.map(job), ...(d.cancelledJobs ? { cancelledJobs: d.cancelledJobs.map(job) } : {}) };
}

/** the phone's copy of the company for this role: a technician's without the prices and sums the server does not give him */
export function withoutTechPrices(d: DB, role: string | null | undefined): DB {
  if (role !== "tech") return role && d.techPrices ? untilRead(d) : d;
  const v = d.techPrices ?? 0;
  if (v >= TECH_PRICES) return d;
  // the sums first: what is to take is counted from the whole records
  const s = v < 2 ? withoutSums(d) : d;
  return { ...(v < 1 ? withoutPrices(s) : s), techPrices: TECH_PRICES };
}

function withoutPrices(d: DB): DB {
  return {
    ...d,
    estimates: d.estimates.map((e) => estimate(e, d)),
    ...(d.estimateTemplates ? { estimateTemplates: d.estimateTemplates.map(template) } : {}),
    ...(d.changeOrders ? { changeOrders: d.changeOrders.map((c) => changeOrder(c, d)) } : {}),
    ...(d.jobLines ? { jobLines: d.jobLines.map((l) => jobLine(l, d)) } : {}),
    activities: d.activities.map(activity),
    // the bell of an office person made a technician
    notices: d.notices.map(({ totalCents: _t, depositCents: _d, ...n }) => n),
  };
}
