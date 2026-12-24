/**
 * #5146: the prices a technician's phone got before the server stopped giving them do not stay in its copy of the company. The full read
 * replaces the copy; until it lands (no network, the first start of a new version, an office person made a technician) the copy itself
 * is cleaned — once, by the mark the read of a technician leaves (`DB.techPrices`). Marked as the server's readers mark the records: a
 * price that is gone is «not known», never $0. What stays: his own estimates, what the client signs on his phone now, the deposit,
 * the sum to take on a visit and the price list (its prices are what he prices his own estimate with). Only the copy: the queue of what
 * is not sent yet is another record and is not read or written here. Pure.
 */
import { DEFAULT_TAX } from "@octo/estimating-engine";
import { coSignedVia } from "@/data/changeOrders";
import { canCountersign } from "@/features/estimateSign";
import type { Activity, ChangeOrder, DB, Estimate, EstimateDoc, EstimateTemplate, JobLineItem } from "./types";

/** what the server hides now: 1 — job lines, the journal, change orders, estimates, templates. Raised with the next kind of records */
export const TECH_PRICES = 1;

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

function docOf(doc: EstimateDoc, template: boolean): EstimateDoc {
  return {
    ...doc,
    options: doc.options.map((o) => ({
      ...o,
      lines: o.lines.map(({ unitCostCents: _c, catalogItemId, source, ...l }) => {
        const { priceCents: _p, testPrice: _t, noPrice: _n, ...src } = source ?? { module: "", key: "" };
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
    ...(approval ? { approval: (({ taxCents: _t, ...a }) => ({ ...a, totalCents: 0 }))(approval) } : {}),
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
  return {
    ...c, taxCents: 0, priceHidden: true,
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

/** the phone's copy of the company for this role: a technician's without the prices the server does not give him; anyone else's — as it is */
export function withoutTechPrices(d: DB, role: string | null | undefined): DB {
  if (role !== "tech" || (d.techPrices ?? 0) >= TECH_PRICES) return d;
  const jobs = (list: DB["jobs"]) => list.map(({ contractTaxCents: _t, ...j }) => j);
  return {
    ...d,
    techPrices: TECH_PRICES,
    estimates: d.estimates.map((e) => estimate(e, d)),
    ...(d.estimateTemplates ? { estimateTemplates: d.estimateTemplates.map(template) } : {}),
    ...(d.changeOrders ? { changeOrders: d.changeOrders.map((c) => changeOrder(c, d)) } : {}),
    ...(d.jobLines ? { jobLines: d.jobLines.map((l) => jobLine(l, d)) } : {}),
    activities: d.activities.map(activity),
    // the bell of an office person made a technician
    notices: d.notices.map(({ totalCents: _t, depositCents: _d, ...n }) => n),
    jobs: jobs(d.jobs),
    ...(d.cancelledJobs ? { cancelledJobs: jobs(d.cancelledJobs) } : {}),
  };
}
