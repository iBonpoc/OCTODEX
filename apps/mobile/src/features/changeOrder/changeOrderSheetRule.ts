/**
 * The rules of the «Доп. работы» sheet (#3131 В3а, spec 82 §7, spec 75 §5): who may write a job's change order, the lines it
 * starts with from a catalog item, what the main step reads and when it is ready. Pure: test/changeOrderSheet.test.ts.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { ChangeOrder, ChangeOrderLine, ChangeOrderStatus, DB, ID, Role } from "@/data/types";
import type { DictKey } from "@/i18n";
import type { StatusName } from "@octo/design-tokens";
import { techVisitCounts } from "@/features/comms/comms";

export type ChangeOrderWay = "manual" | "on_site";

/**
 * who writes a job's change order — the server's own rule (change_order_save; app.change_order_sales_job,
 * app.change_order_tech_job): the director and the office — always; sales — a job of their deal (its estimate is theirs, or
 * the lead of it is assigned to them: app.sales_deal_estimate); the tech — on a visit of this job of theirs that still counts
 * (not cancelled or a no-show, within their 14 days: techVisitCounts). A done or cancelled job takes none (job_closed).
 * The phone never lets through what the server will refuse (an offline yes would grow the job's sum, then bounce).
 */
export function canWriteChangeOrder(d: Pick<DB, "jobs" | "visits" | "me" | "estimates" | "leads">, role: Role, jobId: ID, now = Date.now()): boolean {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job || job.status === "done" || job.cancelledAt) return false;
  if (role === "director" || role === "dispatcher") return true;
  if (role === "sales") {
    const e = job.estimateId ? d.estimates.find((x) => x.id === job.estimateId) : undefined;
    if (!e) return false;
    return e.createdBy === d.me || (!!e.leadId && d.leads.some((l) => l.id === e.leadId && l.assigneeId === d.me));
  }
  return d.visits.some((v) => v.jobId === jobId && techVisitCounts(d, v, now));
}

/** who sees the sums in the sheet: the office and sales (they price what they sell — spec 82 §7 «по праву на сметы»); not the tech */
export const sheetShowsMoney = (role: Role): boolean => role !== "tech";

/** an estimate line of the sheet → the change order's line as the server keeps it (the unit and the group stay on the phone) */
export const toChangeOrderLine = (l: CustomLine, costsVisible: boolean): ChangeOrderLine => ({
  id: l.id,
  name: l.name.trim(),
  quantity: String(l.quantity).trim(),
  unitPriceCents: l.unitPriceCents,
  taxable: true,
  ...(l.optional ? { isOptional: true, selected: !!l.selected } : {}),
  ...(costsVisible && l.unitCostCents !== undefined ? { unitCostCents: l.unitCostCents } : {}),
});

/** the sheet may add: at least one line, each with a name and a quantity above zero */
export function sheetReady(lines: readonly CustomLine[]): boolean {
  if (!lines.length) return false;
  return lines.every((l) => l.name.trim().length > 0 && /^\d*\.?\d+$/.test(String(l.quantity).trim()) && Number(l.quantity) > 0);
}

/** «Добавить · +$450.00» for who sees the sums, «Добавить» for the tech (spec 82 §7: the tech does not see the sums) */
export function addLabel(word: string, cents: number, showMoney: boolean, money: (c: number) => string): string {
  // no sum to tell yet (no line) — the word alone, never «+$0.00»
  if (!showMoney || cents === 0) return word;
  return `${word} · ${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
}

/** the job's change orders as the job shows them: by their number (a draft not yet numbered — last, by its id) */
export function changeOrdersOf(d: Pick<DB, "changeOrders">, jobId: ID): ChangeOrder[] {
  return (d.changeOrders ?? []).filter((c) => c.jobId === jobId).sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.id.localeCompare(b.id));
}

/** «Смета + доп. работы» instead of «Смета» (spec 82 §7): once at least one change order of the job is approved */
export const hasApprovedChangeOrder = (d: Pick<DB, "changeOrders">, jobId: ID): boolean => (d.changeOrders ?? []).some((c) => c.jobId === jobId && c.status === "approved");

/** the status of a change order — icon and word (rule 2); its own words: «Доп. работы» is plural («Одобрены», design review) */
export const CHANGE_ORDER_VIEW: Record<ChangeOrderStatus, { s: StatusName; l: DictKey; d?: true }> = {
  draft: { s: "neutral", l: "chg.st.draft", d: true },
  sent: { s: "info", l: "chg.st.sent" },
  approved: { s: "ok", l: "chg.st.approved" },
  declined: { s: "bad", l: "chg.st.declined" },
};
