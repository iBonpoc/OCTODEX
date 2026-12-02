/**
 * «Один документ — две части» (spec 82 §5, spec 75 §5): the contract of a job as its parts — the main work (the signed estimate,
 * never changed) and each approved change order — for the job's statement, the invoice PDF and /p/. The job's sum
 * (`Job.amountCents`, the server's contract_total_cents) already holds the approved change orders: the main part is what is
 * left of it, so the parts always add up to the job's sum (money through the engine, rule 8). Pure: test/contractParts.test.ts.
 */
import { sumCents } from "@octo/estimating-engine";
import type { ChangeOrder, DB, ID } from "@/data/types";

export type ContractPart =
  | { kind: "base"; estimateNumber?: string; cents: number }
  | { kind: "co"; id: ID; seq?: number; number?: string; method?: ChangeOrder["approvalMethod"]; approvedAt?: string; cents: number };

export function contractParts(d: Pick<DB, "jobs" | "estimates" | "changeOrders">, jobId: ID): ContractPart[] {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return [];
  const cos = (d.changeOrders ?? [])
    .filter((c) => c.jobId === jobId && c.status === "approved")
    .sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || a.id.localeCompare(b.id));
  const est = job.estimateId ? d.estimates.find((e) => e.id === job.estimateId) : undefined;
  const base: ContractPart = { kind: "base", ...(est?.number ? { estimateNumber: est.number } : {}), cents: sumCents([job.amountCents, -sumCents(cos.map((c) => c.amountCents))]) };
  return [base, ...cos.map((c): ContractPart => ({ kind: "co", id: c.id, seq: c.seq, number: c.number, method: c.approvalMethod, approvedAt: c.approvedAt, cents: c.amountCents }))];
}

/** a job with no approved change order is one part: the statement and the PDF stay as they were */
export const hasChangeOrderParts = (parts: readonly ContractPart[]) => parts.some((p) => p.kind === "co");
