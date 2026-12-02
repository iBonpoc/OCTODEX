/**
 * «Доп. работы» on the phone (spec 82, #3131): the tax a change order of a job takes, its amount, the checks the server makes
 * and the queue ops — the same rules as the server (app.change_order_tax, app.change_order_count, change_order_save /
 * change_order_approve in migration 20261117840000; the engine's changeOrderTotals), so the save the queue sends carries the
 * amount the server counts (p_expected_cents), an op the server is sure to refuse is never queued, and no version is guessed.
 * Pure: test/changeOrders.test.ts.
 */
import { changeOrderTotals, type TaxContext } from "@octo/estimating-engine";
import type { ChangeOrder, ChangeOrderLine, DB, ID, Invoice } from "./types";

const OFF: TaxContext = { mode: "added_on_top", enabled: false, rateBps: 0 };
/** the server's rate rule (app.version_tax_ppm): the ppm when it is set, else the basis points × 100 */
const rateOf = (ppm: number | undefined, bps: number | undefined): TaxContext => {
  const p = ppm ?? (bps ?? 0) * 100;
  return { mode: "added_on_top", enabled: true, rateBps: Math.round(p / 100), ratePpm: p };
};

/**
 * the tax of a job's change order: the signed estimate's rate (a job of an estimate) or the job's own; an exempt client — none.
 * The phone keeps the estimate's current version: after a reopen with another rate the server's signed one may differ — the
 * save is then refused change_order_total_mismatch (a card), never a wrong amount kept.
 */
export function changeOrderTax(d: Pick<DB, "jobs" | "estimates" | "customers">, jobId: ID): TaxContext {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return OFF;
  if (job.customerId && d.customers.find((c) => c.id === job.customerId)?.taxExempt) return OFF;
  if (job.estimateId) {
    const t = d.estimates.find((e) => e.id === job.estimateId)?.doc?.settings?.tax;
    return t?.enabled ? rateOf(t.ratePpm, t.rateBps) : OFF;
  }
  return job.taxEnabled ? rateOf(job.taxRatePpm, job.taxRateBps) : OFF;
}

/** a change order's amount and tax, as the server counts them (half away from zero; optional lines only when selected) */
export function changeOrderCount(lines: readonly ChangeOrderLine[], tax: TaxContext): { amountCents: number; taxCents: number } {
  const t = changeOrderTotals(
    lines.map((l) => ({
      name: l.name,
      quantity: l.quantity.trim(),
      unitPriceCents: l.unitPriceCents,
      taxable: !!l.taxable,
      ...(l.isOptional ? { isOptional: true, selected: !!l.selected } : {}),
    })),
    tax,
  );
  return { amountCents: t.total, taxCents: t.tax };
}

const QTY = /^-?\d{1,10}(\.\d{1,4})?$/;
/** the server's document check (app.change_order_count → change_order_bad_doc): 1–200 lines, ids unique, a name ≤ 500,
 *  a quantity of ≤ 4 decimals below 1e10, a whole price below 1e15, quantity × price below 1e15, no price on a hidden line */
export function changeOrderLinesOk(lines: readonly ChangeOrderLine[]): boolean {
  if (lines.length < 1 || lines.length > 200) return false;
  const ids = new Set<string>();
  for (const l of lines) {
    if (!l.id || l.id.length > 64 || ids.has(l.id)) return false;
    ids.add(l.id);
    if (typeof l.name !== "string" || l.name.length > 500) return false;
    const q = l.quantity.trim();
    if (!QTY.test(q)) return false;
    if (!Number.isInteger(l.unitPriceCents) || Math.abs(l.unitPriceCents) >= 1e15) return false;
    if (Math.abs(Number(q) * l.unitPriceCents) >= 1e15) return false;
    if (l.clientVisible === false && l.unitPriceCents !== 0) return false;
  }
  return true;
}

/** what the server compares to decide a save writes (doc without costs, the reason, the amount): equal → no new row_version */
const contentOf = (lines: readonly ChangeOrderLine[], reason: string | undefined, amountCents: number) =>
  JSON.stringify([lines.map(({ unitCostCents: _c, ...l }) => ({ ...l, quantity: l.quantity.trim() })), reason ?? null, amountCents]);
const costsOf = (lines: readonly ChangeOrderLine[]) => JSON.stringify(lines.map((l) => [l.id, l.unitCostCents ?? null]));

export type ChangeOrderSaveRefusal = "bad_doc" | "locked" | "not_found";

/**
 * a save of a draft: the change order as the phone keeps it and the op to queue (null — nothing changed, nothing to send).
 * The row_version (spec 82 §4.4): the server's last answer, kept on the phone; none while this phone's own save of it still
 * waits (`ownSaveWaits`) — the server lets the one who saved last go on. A save that changes what the server compares gets a
 * new version there (+1, as the server's t10); a costs-only save does not (the server does not write the row).
 */
export function changeOrderSave(
  cur: ChangeOrder | undefined,
  input: { id: ID; jobId: ID; lines: ChangeOrderLine[]; reason?: string },
  tax: TaxContext,
  ownSaveWaits: boolean,
): { ok: false; reason: ChangeOrderSaveRefusal } | { ok: true; next: ChangeOrder; op: CoSaveOp | null } {
  if (cur && cur.jobId !== input.jobId) return { ok: false, reason: "not_found" };
  if (cur && cur.status !== "draft") return { ok: false, reason: "locked" };
  if (!changeOrderLinesOk(input.lines)) return { ok: false, reason: "bad_doc" };
  const why = input.reason?.trim() || undefined;
  const { amountCents, taxCents } = changeOrderCount(input.lines, tax);
  const changed = !cur || contentOf(cur.lines, cur.reason, cur.amountCents) !== contentOf(input.lines, why, amountCents);
  const costs = !!cur && costsOf(cur.lines) !== costsOf(input.lines);
  const base: ChangeOrder = cur ?? { id: input.id, jobId: input.jobId, lines: [], amountCents: 0, taxCents: 0, status: "draft", local: true };
  const next: ChangeOrder = { ...base, lines: input.lines, amountCents, taxCents };
  if (why) next.reason = why;
  else delete next.reason;
  if (!changed && !costs) return { ok: true, next, op: null };
  const version = cur && !cur.local && cur.rowVersion !== undefined && !ownSaveWaits ? cur.rowVersion : undefined;
  if (changed && cur?.rowVersion !== undefined) next.rowVersion = cur.rowVersion + 1;
  return {
    ok: true,
    next,
    op: { k: "co.save", id: input.id, jobId: input.jobId, lines: input.lines, ...(why ? { reason: why } : {}), expectedCents: amountCents, ...(version !== undefined ? { rowVersion: version } : {}) },
  };
}
export type CoSaveOp = { k: "co.save"; id: string; jobId: string; lines: ChangeOrderLine[]; reason?: string; expectedCents: number; rowVersion?: number };
export type CoApproveOp = { k: "co.approve"; id: string; jobId: string; method: "manual" | "on_site"; svg?: string; consent?: boolean; expectedCents: number; rowVersion?: number };

export type ChangeOrderApproveRefusal = "not_found" | "locked" | "signature_required" | "job_closed" | "below_billed";
/** the checks of change_order_approve that the phone can make before queuing, and the op (the amount the client saw) */
export function changeOrderApproveOp(
  co: ChangeOrder | undefined,
  method: "manual" | "on_site",
  svg: string | undefined,
  ownSaveWaits: boolean,
): { ok: false; reason: ChangeOrderApproveRefusal } | { ok: true; op: CoApproveOp | null; signatureOnly?: true } {
  if (!co) return { ok: false, reason: "not_found" };
  if (method === "on_site" && !svg?.trim()) return { ok: false, reason: "signature_required" };
  if (co.status === "approved") {
    // the client signs after the office's «Клиент согласился» (#3718): the same call, on_site — the server keeps the signature
    // as a second approval row; nothing about the money changes. Signed on site already, or another «yes» — a replay, nothing sent
    if (method !== "on_site" || co.approvalMethod === "on_site") return { ok: true, op: null };
    return { ok: true, signatureOnly: true, op: { k: "co.approve", id: co.id, jobId: co.jobId, method, svg, consent: true, expectedCents: co.amountCents } };
  }
  if (co.status !== "draft" && co.status !== "sent") return { ok: false, reason: "locked" };
  const version = !co.local && co.rowVersion !== undefined && !ownSaveWaits ? co.rowVersion : undefined;
  return {
    ok: true,
    op: { k: "co.approve", id: co.id, jobId: co.jobId, method, ...(method === "on_site" ? { svg, consent: true } : {}), expectedCents: co.amountCents, ...(version !== undefined ? { rowVersion: version } : {}) },
  };
}

/** Σ of a job's approved change orders — the part of the job's sum its lines never wipe (server t18: lines + co_total_cents) */
export const approvedChangeOrdersCents = (cos: readonly ChangeOrder[] | undefined, jobId: ID): number =>
  (cos ?? []).filter((c) => c.jobId === jobId && c.status === "approved").reduce((s, c) => s + c.amountCents, 0);

/** the job's invoices as visitPayment reads them: the invoice an approved change order made is marked changeOrder */
export function withChangeOrderMarks<T extends Pick<Invoice, "id">>(invoices: readonly T[], cos: readonly ChangeOrder[] | undefined): (T & { changeOrder?: boolean })[] {
  const billed = new Set((cos ?? []).filter((c) => c.status === "approved" && c.billedInvoiceId).map((c) => c.billedInvoiceId!));
  return invoices.map((i) => (billed.has(i.id) ? { ...i, changeOrder: true } : i));
}
