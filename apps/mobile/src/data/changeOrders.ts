/**
 * «Доп. работы» on the phone (spec 82, #3131): the tax a change order of a job takes and its amount — the same rules as the
 * server (app.change_order_tax, app.change_order_count; the engine's changeOrderTotals), so the save the queue sends carries
 * the amount the server counts (p_expected_cents) and the screen shows it before the server answers. Pure: test/changeOrders.test.ts.
 */
import { changeOrderTotals, type TaxContext } from "@octo/estimating-engine";
import type { ChangeOrder, ChangeOrderLine, DB, ID, Invoice } from "./types";

/** the tax of a job's change order: the signed estimate's rate (a job of an estimate) or the job's own; an exempt client — none */
export function changeOrderTax(d: Pick<DB, "jobs" | "estimates" | "customers">, jobId: ID): TaxContext {
  const off: TaxContext = { mode: "added_on_top", enabled: false, rateBps: 0 };
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return off;
  if (job.customerId && d.customers.find((c) => c.id === job.customerId)?.taxExempt) return off;
  if (job.estimateId) {
    const t = d.estimates.find((e) => e.id === job.estimateId)?.doc?.settings?.tax;
    if (!t?.enabled) return off;
    return { mode: "added_on_top", enabled: true, rateBps: t.rateBps ?? 0, ...(t.ratePpm !== undefined ? { ratePpm: t.ratePpm } : {}) };
  }
  if (!job.taxEnabled) return off;
  return { mode: "added_on_top", enabled: true, rateBps: job.taxRateBps ?? 0, ...(job.taxRatePpm !== undefined ? { ratePpm: job.taxRatePpm } : {}) };
}

/** a change order's amount and tax, as the server counts them (half away from zero; optional lines only when selected) */
export function changeOrderCount(lines: readonly ChangeOrderLine[], tax: TaxContext): { amountCents: number; taxCents: number } {
  const t = changeOrderTotals(
    lines.map((l) => ({
      name: l.name,
      quantity: Number(l.quantity),
      unitPriceCents: l.unitPriceCents,
      taxable: !!l.taxable,
      ...(l.isOptional ? { isOptional: true, selected: !!l.selected } : {}),
    })),
    tax,
  );
  return { amountCents: t.total, taxCents: t.tax };
}

/** the job's invoices as visitPayment reads them: the invoice an approved change order made is marked changeOrder */
export function withChangeOrderMarks(invoices: readonly Invoice[], cos: readonly ChangeOrder[] | undefined): (Invoice & { changeOrder?: boolean })[] {
  const billed = new Set((cos ?? []).filter((c) => c.status === "approved" && c.billedInvoiceId).map((c) => c.billedInvoiceId!));
  return invoices.map((i) => (billed.has(i.id) ? { ...i, changeOrder: true } : i));
}
