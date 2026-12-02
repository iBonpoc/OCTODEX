/**
 * The rules of the «Доп. работы» sheet (#3131 В3а, spec 82 §7, spec 75 §5): who may write a job's change order, the lines it
 * starts with from a catalog item, what the main step reads and when it is ready. Pure: test/changeOrderSheet.test.ts.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { ChangeOrder, ChangeOrderLine, DB, ID, Role } from "@/data/types";
import { isAssigned } from "@/features/schedule";

export type ChangeOrderWay = "manual" | "on_site";

/**
 * who writes a job's change order (spec 82 §7): the director and the office — always; sales — as estimates (they write them);
 * the tech — only on a visit of this job assigned to them (and never sees the sums). A done or cancelled job takes none (the server's change_order_save refuses a closed job).
 */
export function canWriteChangeOrder(
  d: Pick<DB, "jobs" | "visits" | "me">,
  role: Role,
  jobId: ID,
): boolean {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job || job.status === "done" || job.cancelledAt) return false;
  if (role === "director" || role === "dispatcher" || role === "sales")
    return true;
  return d.visits.some((v) => v.jobId === jobId && isAssigned(v, d.me));
}

/** an estimate line of the sheet → the change order's line as the server keeps it (the unit and the group stay on the phone) */
export const toChangeOrderLine = (
  l: CustomLine,
  costsVisible: boolean,
): ChangeOrderLine => ({
  id: l.id,
  name: l.name.trim(),
  quantity: String(l.quantity).trim(),
  unitPriceCents: l.unitPriceCents,
  taxable: true,
  ...(l.optional ? { isOptional: true, selected: !!l.selected } : {}),
  ...(costsVisible && l.unitCostCents !== undefined
    ? { unitCostCents: l.unitCostCents }
    : {}),
});

/** the sheet may add: at least one line, each with a name and a quantity above zero */
export function sheetReady(lines: readonly CustomLine[]): boolean {
  if (!lines.length) return false;
  return lines.every(
    (l) =>
      l.name.trim().length > 0 &&
      /^\d*\.?\d+$/.test(String(l.quantity).trim()) &&
      Number(l.quantity) > 0,
  );
}

/** «Добавить · +$450.00» for who sees the sums, «Добавить» for the tech (spec 82 §7: the tech does not see the sums) */
export function addLabel(
  word: string,
  cents: number,
  showMoney: boolean,
  money: (c: number) => string,
): string {
  // no sum to tell yet (no line) — the word alone, never «+$0.00»
  if (!showMoney || cents === 0) return word;
  return `${word} · ${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
}

/** the job's change orders as the job shows them: by their number (a draft not yet numbered — last, by its id) */
export function changeOrdersOf(
  d: Pick<DB, "changeOrders">,
  jobId: ID,
): ChangeOrder[] {
  return (d.changeOrders ?? [])
    .filter((c) => c.jobId === jobId)
    .sort(
      (a, b) =>
        (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.id.localeCompare(b.id),
    );
}

/** «Смета + доп. работы» instead of «Смета» (spec 82 §7): once at least one change order of the job is approved */
export const hasApprovedChangeOrder = (
  d: Pick<DB, "changeOrders">,
  jobId: ID,
): boolean =>
  (d.changeOrders ?? []).some(
    (c) => c.jobId === jobId && c.status === "approved",
  );
