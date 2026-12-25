/**
 * Words and places of a job's materials for the screens (docs/specs/90 §3.1, #5318 PR 90-2): the name of a row, its supplier, whether
 * the drafts of the job can be counted now. Pure; the numbers are jobMaterials / jobOrderPlan.
 */
import { orderNeed } from "@octo/estimating-engine";
import type { DB, ID, Job, PurchaseOrderLine } from "@/data/types";
import { modulePurchaseKnown } from "@/modules/registry";
import { lineKey, type JobMaterialRow } from "./jobMaterials";
import { needPackSize, variantAsk } from "./purchaseOrders";
import { needsKnown } from "./jobOrderPlan";

/** why the drafts of the job are left as they are now (the store says the same: DraftsRefusal) */
export type MaterialsBlock = "job_closed" | "need_unknown";
export function materialsBlock(db: DB, job: Job, cloud: boolean): MaterialsBlock | null {
  if (job.status === "done") return "job_closed";
  return needsKnown(db, job.id) && modulePurchaseKnown(db, job.id, cloud) ? null : "need_unknown";
}

/** as the order's line is named (draftsForJob) */
export const rowName = (r: Pick<JobMaterialRow, "item" | "variant">) => (r.variant ? `${r.item.name} · ${r.variant.value}` : r.item.name);
export const rowSupplierId = (r: Pick<JobMaterialRow, "item" | "variant">): ID | undefined =>
  (r.variant && r.item.variants?.[r.variant.attr]?.[r.variant.value]?.supplierId) || r.item.supplierId || undefined;
/** an item with colours whose need names none */
export const rowNoColor = (r: Pick<JobMaterialRow, "item" | "variant">) => !r.variant && !!variantAsk(r.item);

export type RowChoice = "order" | "own" | "skip";
export const rowChoice = (r: Pick<JobMaterialRow, "skipped" | "decision">): RowChoice => (r.skipped ? "skip" : Number(r.decision?.ownQty ?? "0") > 0 ? "own" : "order");

/** «Заказать» as it will be after the choice, in the item's unit */
export function orderAfter(r: JobMaterialRow, choice: RowChoice, own: string): string {
  const mine = choice === "own" && /^\d+(\.\d+)?$/.test(own) ? own : "0";
  return orderNeed({ need: r.need, own: mine, skipped: choice === "skip", ordered: [{ qty: r.ordered, packSize: "1" }], packSize: needPackSize({ item: r.item, ...(r.variant ? { variant: r.variant } : {}), qty: r.need }) }).order;
}

/** the material of the job a line of an order is of */
export function rowOfLine(db: Pick<DB, "catalog">, rows: readonly JobMaterialRow[], line: PurchaseOrderLine): JobMaterialRow | undefined {
  const found = lineKey(db, line);
  if (!found) return undefined;
  const byName = rows.find((r) => r.item.id === found.item.id && line.name === rowName(r));
  return rows.find((r) => r.key === found.key) ?? byName ?? (found.key ? undefined : rows.find((r) => r.key === found.item.id));
}
