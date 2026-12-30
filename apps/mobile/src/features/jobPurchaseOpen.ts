/**
 * #5533: the purchase of a completed job. Its orders do not change any more — but the client may still agree to a change of a completed job (#3860), and the
 * material of it is to be bought: the purchase opens for that difference alone. What was needed before the job was completed is settled — ordered, had, or done
 * without. A closed job takes no changes and stays closed. When the job was completed is not known (an older phone's copy) — closed, as it was. Pure.
 */
import { dec } from "@octo/estimating-engine";
import type { DB, ID, Job, PurchaseOrder } from "@/data/types";
import { needKey, type Variant } from "./jobMaterialRecord";
import { approvedChanges, type Dec } from "./jobNeedChanges";

const at = (iso: string | undefined) => Date.parse(iso ?? "");

/** the materials the client agreed to after the job was completed, more than was taken out since: by item and variant (none — the change names none) */
export function lateMaterials(db: Pick<DB, "catalog" | "changeOrders">, job: Pick<Job, "id" | "status" | "closed" | "completedAt">): { itemId: ID; variant?: Variant; qty: Dec }[] {
  if (job.status !== "done" || job.closed || Number.isNaN(at(job.completedAt))) return [];
  const late = (db.changeOrders ?? []).filter((c) => c.jobId === job.id && c.status === "approved" && at(c.approvedAt) > at(job.completedAt));
  if (!late.length) return [];
  const by = new Map<string, { itemId: ID; variant?: Variant; qty: Dec }>();
  for (const c of approvedChanges({ catalog: db.catalog, changeOrders: late }, job.id).changes) {
    const k = needKey(c.item.id, c.variant);
    by.set(k, { itemId: c.item.id, ...(c.variant ? { variant: c.variant } : {}), qty: (by.get(k)?.qty ?? dec(0)).plus(c.qty) });
  }
  return [...by.values()].filter((x) => x.qty.gt(0));
}

/** the job's orders do not change: it is completed and nothing with material was agreed since */
export const purchaseClosed = (db: Pick<DB, "catalog" | "changeOrders">, job: Pick<Job, "id" | "status" | "closed" | "completedAt"> | undefined): boolean =>
  job?.status === "done" && !lateMaterials(db, job).length;

/** the order (or draft) is of before the job was completed */
export const beforeDone = (job: Pick<Job, "completedAt">, o: { createdAt: string }): boolean => !(at(o.createdAt) > at(job.completedAt));

/** a draft of before the job was completed, the job bought for since: it stays as it was — the difference goes into a new one, never on top of it */
export const keptDraft = (db: Pick<DB, "catalog" | "changeOrders" | "jobs">, o: Pick<PurchaseOrder, "jobId" | "status" | "createdAt">): boolean => {
  const job = o.status === "draft" ? db.jobs.find((j) => j.id === o.jobId) : undefined;
  return !!job && lateMaterials(db, job).length > 0 && beforeDone(job, o);
};

/** when a draft made now for the job is made: after the job was completed, also by a phone whose clock is behind the server's */
export const draftMadeAt = (job: Pick<Job, "status" | "completedAt"> | undefined, now: Date): string =>
  new Date(Math.max(now.getTime(), job?.status === "done" ? (at(job.completedAt) || 0) + 1 : 0)).toISOString();
