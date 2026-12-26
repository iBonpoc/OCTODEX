/**
 * The money of a job for the office (#5475, #5474): the price without the client's tax, what it costs by the signed estimate and the
 * approved change orders, what was written down as expenses — and the profit. The sums are the engine's (`jobProfitOf`); here is only which
 * record is what. The estimate and its job say the same profit to the cent when every cost is known and nothing was spent above it.
 * A screen asks `canSeeProfit` and `seeCosts` first. Pure: test/jobProfit5475.test.ts.
 */
import { costPlan, jobProfitOf, lineTotal, type CostPlan, type JobProfit, type JobSpent, type LineGroup, type PlanLine } from "@octo/estimating-engine";
import type { ChangeOrderLine, DB, Expense, ExpenseCategory, ID, Job } from "@/data/types";
import { coNameOf } from "@/data/changeOrders";
import { contractTaxParts } from "@/features/contractInvoice";
import { mainOption } from "@/features/estimateDoc";
import { madeUpCostOf } from "@/modules/registry";

type D = Pick<DB, "jobs" | "estimates" | "jobLines" | "invoices" | "expenses" | "catalog"> & Pick<Partial<DB>, "changeOrders" | "creditNotes">;

/** what of the estimate an expense may be the same money as; fuel and tools — nothing of it */
const SPENT_AS: Record<ExpenseCategory, keyof JobSpent> = { materials: "material", dump: "service", other: "service", fuel: "extra", tools: "extra" };

export function spentOf(expenses: readonly Pick<Expense, "category" | "amountCents">[]): JobSpent {
  const out: JobSpent = { material: 0, service: 0, extra: 0 };
  for (const e of expenses) out[SPENT_AS[e.category] ?? "service"] += e.amountCents;
  return out;
}

/** a line of the job with the price-list item it is of: what a later «Убрать из работ» may take off */
type WorkLine = PlanLine & { itemId?: ID; unit?: string };

/** the lines the client signed: his option with the add-ons he took; null — the job has no estimate with lines */
function signedLines(d: D, job: Job): WorkLine[] | null {
  const e = job.estimateId ? d.estimates.find((x) => x.id === job.estimateId) : undefined;
  if (!e?.doc?.options.length) return null;
  const a = e.approval;
  const signed = a ? e.doc.options.find((o) => o.id === a.optionId) : mainOption(e.doc);
  return (signed ?? mainOption(e.doc)).lines.map((l) => ({
    id: l.id,
    name: l.name,
    group: l.group,
    quantity: l.quantity,
    unitPriceCents: l.unitPriceCents,
    unit: l.unit,
    ...(l.catalogItemId ? { itemId: l.catalogItemId } : {}),
    // the signed option is not in this document: what its lines cost is not known
    ...(signed && l.unitCostCents !== undefined ? { unitCostCents: l.unitCostCents } : {}),
    ...(l.optional ? { optional: true, selected: a ? a.addonIds.includes(l.id) : !!l.selected } : {}),
    // rule 9: a cost a module made up is not what we pay (a sample selling price says nothing of a cost a person typed)
    ...(l.unitCostCents !== undefined && madeUpCostOf(d.catalog, l) ? { sample: true } : {}),
  }));
}

const nameKey = (x: string) => coNameOf(x).toLowerCase();

/** the kind of cost of a change order's line: its own; else of the price list — by its item, or (old data) the one kind its name has there */
function changeGroup(d: D, l: ChangeOrderLine): LineGroup | undefined {
  if (l.group) return l.group;
  const group = (k: string): LineGroup => (k === "material" || k === "labor" ? k : "service");
  const own = l.item && d.catalog.find((c) => c.id === l.item!.id);
  if (own) return group(own.kind);
  const kinds = new Set(d.catalog.filter((c) => nameKey(c.name) === nameKey(l.name)).map((c) => group(c.kind)));
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

/** a quantity in ten-thousandths (at most 4 decimals), so that taking one off another is exact; not a number — null */
const units = (q: PlanLine["quantity"]): number | null => {
  const n = Math.round(Number(q) * 10000);
  return String(q).trim() !== "" && Number.isFinite(n) ? n : null;
};

/**
 * «Убрать из работ» (#5475): the sheet writes a name, a quantity and a minus price — which line of the job it is has to be found. The same
 * price-list item in the same unit; else the same name, when the price tells how much of the line goes: the same price of a unit — that
 * quantity; the same sum — the whole line. Not one answer (no such line, more than there is, lines of different costs, another sum: it may
 * be a discount; no price at all — only the very quantity of the one line of that name) — false: what goes with it is not known. The line loses the quantity, so its own cost goes, known or not.
 */
function takeOff(work: WorkLine[], l: ChangeOrderLine): boolean {
  const q = units(l.quantity);
  if (!q || q < 0) return false;
  const left = (x: WorkLine) => units(x.quantity) ?? 0;
  const price = Math.abs(l.unitPriceCents);
  const there = work.filter((x) => (!x.optional || x.selected) && x.unitPriceCents >= 0 && left(x) > 0);
  const byItem = l.item ? there.filter((x) => x.itemId === l.item!.id && x.unit === l.item!.unit) : [];
  const named = byItem.length ? byItem : there.filter((x) => nameKey(x.name) === nameKey(l.name));
  const rated = byItem.length ? byItem : named.filter((x) => x.unitPriceCents === price && (!l.unit || !x.unit || l.unit === x.unit));
  if (!byItem.length && price === 0) {
    if (named.length !== 1 || left(named[0]!) !== q) return false;
    named[0]!.quantity = "0";
    return true;
  }
  const costs = new Set(rated.map((x) => `${x.group} ${x.sample ? "" : x.unitCostCents}`));
  if (costs.size === 1 && rated.reduce((s, x) => s + left(x), 0) >= q) {
    let rest = q;
    for (const x of rated) {
      const part = Math.min(rest, left(x));
      x.quantity = String((left(x) - part) / 10000);
      rest -= part;
    }
    return true;
  }
  const whole = byItem.length ? [] : named.filter((x) => lineTotal(x) === lineTotal({ ...l, unitPriceCents: price }));
  if (whole.length !== 1 || named.length !== 1) return false;
  whole[0]!.quantity = "0";
  return true;
}

/** the job's lines after its approved change orders; null — nothing was agreed line by line */
function workLines(d: D, job: Job): PlanLine[] | null {
  const signed = signedLines(d, job);
  const changes = (d.changeOrders ?? []).filter((c) => c.jobId === job.id && c.status === "approved").flatMap((c) => c.lines);
  if (!signed && !changes.length) return null;
  const work = signed ?? [];
  const minus = (l: ChangeOrderLine) => !!l.out || !!l.item?.out || l.unitPriceCents < 0;
  for (const l of changes.filter((x) => !minus(x)))
    work.push({
      id: l.id,
      name: l.name,
      group: changeGroup(d, l) ?? "service",
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      ...(l.item ? { itemId: l.item.id, unit: l.item.unit } : l.unit ? { unit: l.unit } : {}),
      ...(l.unitCostCents !== undefined ? { unitCostCents: l.unitCostCents } : {}),
      ...(l.isOptional ? { optional: true, selected: !!l.selected } : {}),
    });
  const lost = changes.filter((l) => minus(l) && (!l.isOptional || l.selected) && !takeOff(work, l));
  // no estimate: what was taken off was never counted, and the job's own cost is not known anyway (jobPlan `open`)
  if (!signed) return work;
  return [...work, ...lost.map((l): PlanLine => ({ id: l.id, name: l.name, group: "service", quantity: l.quantity, unitPriceCents: l.unitPriceCents, removed: true }))];
}

/** the costs a job starts with; null — they are only what is written down */
export function jobPlan(d: D, job: Job): CostPlan | null {
  const lines = workLines(d, job);
  return lines && { ...costPlan(lines), ...(signedLines(d, job) ? {} : { open: true as const }) };
}

/** the engine's figures and what the card says of them */
export interface JobMoney extends JobProfit {
  /** the job has an estimate with lines; false — the costs are of its change orders and the receipts only */
  estimated: boolean;
  /** the job has an estimate, but an old quick one: no lines in it, or lines that never had a cost */
  quick?: "noLines" | "noCosts";
  /** fuel or tools are among the expenses */
  extras: boolean;
}

/** null — the job or its price did not come to this phone (never a guess) */
export function jobProfit(d: D, jobId: ID): JobMoney | null {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return null;
  const tax = contractTaxParts(d, job);
  if (!tax) return null;
  const lines = signedLines(d, job);
  const e = !lines && job.estimateId ? d.estimates.find((x) => x.id === job.estimateId) : undefined;
  const mine = (d.expenses ?? []).filter((e) => e.jobId === jobId);
  return {
    ...jobProfitOf(job.amountCents - tax.tax, jobPlan(d, job), spentOf(mine)),
    estimated: !!lines,
    ...(e ? { quick: e.lines?.length ? ("noCosts" as const) : ("noLines" as const) } : {}),
    extras: mine.some((e) => SPENT_AS[e.category] === "extra" && e.amountCents !== 0),
  };
}
