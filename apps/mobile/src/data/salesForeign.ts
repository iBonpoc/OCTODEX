/**
 * #4986 (founder 20.12, #2116/#2121): a salesman sees other people's estimates and jobs without money and does not change,
 * send or sign them. The server gives such records through public.sales_foreign_* (repo.ts marks them `moneyHidden`) and
 * refuses every change of them — a refused or «0 rows» write would be lost from the queue without a word. So the phone does
 * not make the change at all: an action on a foreign deal is not applied and not queued. Pure.
 */
import type { Op } from "@/cloud/ops";
import type { DB } from "./types";
import { jobPricesHidden } from "@/features/jobLines";

type Loose = { k: string } & Record<string, unknown>;

/** the change touches a record that came without money (another person's deal of this salesman) */
export function opOnForeignDeal(db: DB, op: Op): boolean {
  const o = op as unknown as Loose;
  const est = (id: unknown) => typeof id === "string" && db.estimates.some((e) => e.id === id && e.moneyHidden);
  const job = (id: unknown) => typeof id === "string" && db.jobs.some((j) => j.id === id && j.moneyHidden);
  const lineJob = (id: unknown) => (db.jobLines ?? []).find((l) => l.id === id)?.jobId;
  const valueOf = (id: unknown) => (db.customFieldValues ?? []).find((v) => v.id === id)?.entityId;
  const visitJob = (id: unknown) => db.visits.find((v) => v.id === id)?.jobId;
  const invoiceJob = (id: unknown) => db.invoices.find((i) => i.id === id)?.jobId;
  const k = o.k;
  // #5146: the lines of the job came without prices (a technician): neither they nor the job's tax change here
  const noPrices = (id: unknown) => typeof id === "string" && jobPricesHidden(db, id);
  if (k === "jobLine.save" && noPrices((o.line as { jobId?: unknown } | undefined)?.jobId)) return true;
  if ((k === "jobLine.remove" || k === "jobLine.restore") && noPrices(lineJob(o.id))) return true;
  if (k === "job.update" && (o.taxEnabled !== undefined || o.taxRateBps !== undefined) && noPrices(o.id)) return true;
  // the move takes the lead's drafts along: another person's deal among them — not his to move
  if (k === "lead.move") return db.estimates.some((e) => e.leadId === o.leadId && e.moneyHidden);
  if (k.startsWith("estimate.")) return est(o.id) || est(o.estimateId);
  if (k.startsWith("job.") || k.startsWith("co.") || k.startsWith("invoice.") || k === "visit.pay" || k === "expense.add") {
    return (k.startsWith("job.") && job(o.id)) || job(o.jobId) || (k.startsWith("invoice.") && (job(invoiceJob(o.id)) || job(invoiceJob(o.invoiceId))));
  }
  // #2009: an own expense is not moved onto another person's job (its form does not offer one)
  if (k === "expense.update") return job((o.set as { jobId?: unknown } | undefined)?.jobId);
  if (k === "payment.record") return job(invoiceJob(o.invoiceId));
  if (k === "jobLine.save") return job((o.line as { jobId?: unknown } | undefined)?.jobId);
  if (k === "jobLine.remove" || k === "jobLine.restore") return job(lineJob(o.id));
  if (k === "customFieldValue.save") return job((o.value as { entityId?: unknown } | undefined)?.entityId);
  if (k === "customFieldValue.remove") return job(valueOf(o.id));
  if (k === "visit.sign") return job(visitJob(o.visitId));
  return false;
}
