/**
 * The money of a job for the office (#5475, #5474): the price without the client's tax, what it costs by the signed estimate and the
 * approved change orders, what was written down as expenses — and the profit. The sums are the engine's (`jobProfitOf`); here is only which
 * record is what. The estimate and its job say the same profit to the cent when every cost is known and nothing was spent above it.
 * A screen asks `canSeeProfit` and `seeCosts` first. Pure: test/jobProfit5475.test.ts.
 */
import { costPlan, jobProfitOf, type CostPlan, type JobProfit, type JobSpent, type LineGroup, type PlanLine } from "@octo/estimating-engine";
import type { ChangeOrderLine, DB, Expense, ExpenseCategory, ID, Job } from "@/data/types";
import { coNameOf } from "@/data/changeOrders";
import { contractTaxParts } from "@/features/contractInvoice";
import { lineMarks, mainOption } from "@/features/estimateDoc";
import { madeUpCostOf } from "@/modules/registry";

type D = Pick<DB, "jobs" | "estimates" | "jobLines" | "invoices" | "expenses" | "catalog"> & Pick<Partial<DB>, "changeOrders" | "creditNotes">;

/** what of the estimate an expense may be the same money as; fuel and tools — nothing of it */
const SPENT_AS: Record<ExpenseCategory, keyof JobSpent> = { materials: "material", dump: "service", other: "service", fuel: "extra", tools: "extra" };

export function spentOf(expenses: readonly Pick<Expense, "category" | "amountCents">[]): JobSpent {
  const out: JobSpent = { material: 0, service: 0, extra: 0 };
  for (const e of expenses) out[SPENT_AS[e.category] ?? "service"] += e.amountCents;
  return out;
}

/** the lines the client signed: his option with the add-ons he took; null — the job has no estimate with lines */
function signedLines(d: D, job: Job): PlanLine[] | null {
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
    // the signed option is not in this document: what its lines cost is not known
    ...(signed && l.unitCostCents !== undefined ? { unitCostCents: l.unitCostCents } : {}),
    ...(l.optional ? { optional: true, selected: a ? a.addonIds.includes(l.id) : !!l.selected } : {}),
    // rule 9: a material still on a sample price, or a cost a module made up — not what we pay
    ...((l.group === "material" && lineMarks(l).includes("testPrice")) || (l.unitCostCents !== undefined && madeUpCostOf(d.catalog, l)) ? { sample: true } : {}),
  }));
}

/** the price-list item a change order's line is of: written in it, or — a line of an older build and one read from the server — the one kind its name has there */
function changeKind(d: D, l: ChangeOrderLine): { id?: ID; group: LineGroup } | null {
  const group = (k: string): LineGroup => (k === "material" || k === "labor" ? k : "service");
  const own = l.item ? d.catalog.find((c) => c.id === l.item!.id) : undefined;
  if (own) return { id: own.id, group: group(own.kind) };
  const name = coNameOf(l.name).toLowerCase();
  const found = name ? d.catalog.filter((c) => coNameOf(c.name).toLowerCase() === name) : [];
  const kinds = new Set(found.map((c) => group(c.kind)));
  return kinds.size === 1 ? { ...(found.length === 1 ? { id: found[0]!.id } : {}), group: [...kinds][0]! } : null;
}

/** the lines of the approved change orders; one taken out of the job takes its cost with it — its own, else what the estimate says of the same item */
function changedLines(d: D, job: Job): PlanLine[] {
  const e = job.estimateId ? d.estimates.find((x) => x.id === job.estimateId) : undefined;
  const signed = e?.approval ? e.doc?.options.find((o) => o.id === e.approval!.optionId) : undefined;
  return (d.changeOrders ?? [])
    .filter((c) => c.jobId === job.id && c.status === "approved")
    .flatMap((c) =>
      c.lines.map((l): PlanLine => {
        const of = changeKind(d, l);
        const minus = !!l.item?.out || l.unitPriceCents < 0;
        const cost = l.unitCostCents ?? (minus && of?.id ? signed?.lines.find((x) => x.catalogItemId === of.id && (!l.unit || x.unit === l.unit))?.unitCostCents : undefined);
        // a minus of nothing in the price list and with no cost is a discount: it costs nothing
        const removed = minus && (cost !== undefined || !!of || !!l.item);
        return {
          id: l.id,
          name: l.name,
          group: of?.group ?? "service",
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          ...(cost !== undefined ? { unitCostCents: cost } : {}),
          ...(l.isOptional ? { optional: true, selected: !!l.selected } : {}),
          ...(removed ? { removed: true } : {}),
        };
      }),
    );
}

/** the costs a job starts with; null — no estimate: they are only what is written down */
export function jobPlan(d: D, job: Job): CostPlan | null {
  const lines = signedLines(d, job);
  return lines && costPlan([...lines, ...changedLines(d, job)]);
}

/** null — the job or its price did not come to this phone (never a guess) */
export function jobProfit(d: D, jobId: ID): JobProfit | null {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return null;
  const tax = contractTaxParts(d, job);
  if (!tax) return null;
  return jobProfitOf(job.amountCents - tax.tax, jobPlan(d, job), spentOf((d.expenses ?? []).filter((e) => e.jobId === jobId)));
}
