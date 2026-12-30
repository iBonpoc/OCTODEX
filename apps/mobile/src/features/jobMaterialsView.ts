/**
 * Words and places of a job's materials for the screens (docs/specs/90 §3.1, #5318 PR 90-2): the name of a row, its supplier, whether
 * the drafts of the job can be counted now. Pure; the numbers are jobMaterials / jobOrderPlan.
 */
import { isItemName } from "./itemName";
import { dec, orderNeed, packsToUnits, sumQty } from "@octo/estimating-engine";
import type { DB, ID, Job, PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { modulePurchaseHold, modulePurchaseKnown } from "@/modules/registry";
import { lineKey, supplierOf, type JobMaterialRow } from "./jobMaterials";
import { linePack, needPackSize, variantAsk } from "./purchaseOrders";
import { needsKnown } from "./jobOrderPlan";
import { purchaseClosed } from "./jobPurchaseOpen";

/** why the drafts of the job are left as they are now (the store says the same: DraftsRefusal) */
export type MaterialsBlock = "job_closed" | "need_unknown" | "not_chosen";
export function materialsBlock(db: DB, job: Job, cloud: boolean): MaterialsBlock | null {
  if (purchaseClosed(db, job)) return "job_closed";
  if (!needsKnown(db, job.id) || !modulePurchaseKnown(db, job.id, cloud)) return "need_unknown";
  return modulePurchaseHold(db, job.id) ? "not_chosen" : null;
}

/**
 * #5314 (spec 90 §3.10): a draft that is not to be sent: a choice is open in the drawing of its job, so it is short of what is not chosen. An order
 * sent already (it is only repeated), one of no line counted for the job (a person wrote it) and a finished job's — as they are.
 */
export const orderHold = (db: DB, o: Pick<PurchaseOrder, "jobId" | "status" | "lines">) =>
  o.jobId && o.status === "draft" && o.lines.some((l) => l.bomQty !== undefined) && !purchaseClosed(db, db.jobs.find((j) => j.id === o.jobId)) ? modulePurchaseHold(db, o.jobId) : null;

/** as the order's line is named (draftsForJob) */
export const rowName = (r: Pick<JobMaterialRow, "item" | "variant" | "apart">) => [r.item.name, r.variant?.value, r.apart].filter(Boolean).join(" · ");
/** an item with colours whose need names none */
export const rowNoColor = (r: Pick<JobMaterialRow, "item" | "variant">) => !r.variant && !!variantAsk(r.item);

export type RowChoice = "order" | "own" | "skip";
export const rowChoice = (r: Pick<JobMaterialRow, "skipped" | "dropped" | "decision">): RowChoice => (r.skipped || Number(r.dropped) > 0 ? "skip" : Number(r.decision?.ownQty ?? "0") > 0 ? "own" : "order");

/** «Заказать» as it will be after the choice, in the item's unit */
export function orderAfter(r: JobMaterialRow, choice: RowChoice, own: string): string {
  const mine = choice === "own" && /^\d+(\.\d+)?$/.test(own) ? own : "0";
  return orderNeed({ need: r.settled ? dec(r.need).minus(r.settled) : r.need, own: mine, skipped: choice === "skip", ordered: [{ qty: r.ordered, packSize: "1" }], packSize: needPackSize({ item: r.item, ...(r.variant ? { variant: r.variant } : {}), qty: r.need }) }).order;
}

/**
 * The window of a material (#5318). «Do not order» was about what was to order then; more is needed now — that is to be ordered, so the window
 * opens on «Order» with that number, and «do not order» can be said again. `touched` — a person picked something in it.
 */
export const openChoice = (r: Pick<JobMaterialRow, "skipped" | "dropped" | "decision" | "order">): RowChoice => {
  const c = rowChoice(r);
  return c === "skip" && Number(r.order) > 0 ? (Number(r.decision?.ownQty ?? "0") > 0 ? "own" : "order") : c;
};
export function materialForm(r: JobMaterialRow, choice: RowChoice, own: string, touched: boolean): { dirty: boolean; order: string } {
  const was = openChoice(r), wasOwn = Number(r.decision?.ownQty ?? "0") > 0 ? r.decision!.ownQty : "";
  const again = touched && was !== rowChoice(r);
  const dirty = choice !== was || (choice === "own" && own !== wasOwn) || again;
  return { dirty, order: dirty ? orderAfter(r, choice, own) : r.order };
}

/** the material of the job a line of an order is of */
export function rowOfLine(db: Pick<DB, "catalog">, rows: readonly JobMaterialRow[], line: PurchaseOrderLine): JobMaterialRow | undefined {
  const found = lineKey(db, line);
  if (!found) return undefined;
  const byName = rows.find((r) => r.item.id === found.item.id && isItemName(r.item, line.name, r.variant ? ` · ${r.variant.value}` : ""));
  return rows.find((r) => r.key === found.key) ?? byName ?? (found.key ? undefined : rows.find((r) => r.key === found.item.id));
}

/** the supplier a material is listed under: the one its order goes to (one rule for the list and the drafts) */
export const rowSupplier = (db: DB, jobId: ID, r: Pick<JobMaterialRow, "item" | "variant">): ID | undefined => supplierOf(db, jobId, r.item, r.variant).id;

/** «Заказано 58, нужно 48, своё 40: лишних 50» — «нужно» is always all the job needs, our own is said beside it */
export function overWords(r: Pick<JobMaterialRow, "need" | "own" | "ordered" | "over" | "item">): { key: "stock90.over" | "stock90.overOwn"; vars: Record<string, string> } {
  const q = (n: string) => `${n} ${r.item.unit}`;
  const mine = Number(r.own) > 0;
  return { key: mine ? "stock90.overOwn" : "stock90.over", vars: { ordered: q(r.ordered), need: q(r.need), over: q(r.over), ...(mine ? { own: q(r.own) } : {}) } };
}

/** more is ordered than the job takes (the engine's `over`: what rounding up to whole packs added does not count) */
export const rowOver = (r: Pick<JobMaterialRow, "over" | "ready">): string | undefined => (r.ready && Number(r.over) > 0 ? r.over : undefined);

/** how much of an ordered material came, in the item's unit; nothing came — null */
export function rowReceived(db: Pick<DB, "purchaseOrders">, r: JobMaterialRow): { got: string; of: string; all: boolean } | null {
  const lines = r.inOrders.flatMap((x) => {
    const l = db.purchaseOrders?.find((o) => o.id === x.orderId)?.lines.find((y) => y.id === x.lineId);
    const pack = l ? linePack(l, r.item) : undefined;
    return l && pack ? [{ l, pack, qty: x.qty }] : [];
  });
  if (!lines.some((x) => Number(x.l.receivedQty) > 0)) return null;
  return {
    got: sumQty(lines.map((x) => packsToUnits(x.l.receivedQty, x.pack))),
    of: sumQty(lines.map((x) => x.qty)),
    all: lines.every((x) => Number(x.l.receivedQty) >= Number(x.l.qty)),
  };
}
