/**
 * The materials of a job (docs/specs/90 §3.1, §3.9, #5318): for each — how much is needed, our own, ordered already, still to order. The
 * need is counted (the estimate and the module), the decision is kept (jobMaterialRecord), the arithmetic is the engine's (orderNeed). Pure.
 */
import { orderNeed, type OrderNeed } from "@octo/estimating-engine";
import type { CatalogItem, DB, ID, JobMaterial } from "@/data/types";
import { resolveMerged } from "./catalogMatch";
import { decisionsOf, jobMaterialId, needKey, normVariant, qtyFits, variantFits, type Decision, type Variant } from "./jobMaterialRecord";
import { needPackSize, needsOfJob, needUnits, ordersOfJob, type ModulePurchaseLine } from "./purchaseOrders";

export interface JobMaterialRow extends OrderNeed {
  key: string;
  item: CatalogItem;
  variant?: Variant;
  /** in the item's own unit, as every quantity here but `packs` */
  need: string;
  skipped: boolean;
  /** what a person decided; none — the whole need is ordered */
  decision?: Decision;
  /** the open drafts with this material (not counted in `ordered`: a draft is not bought yet) */
  draftIds: ID[];
  /** sent orders whose line does not say how much it is of (made before the variant and the pack were kept): «check the earlier order» — never subtracted silently */
  checkOrderIds: ID[];
}

/** a line of an order → its need's key; undefined — it cannot be told (an item with variants, none in the line) */
function lineKey(db: Pick<DB, "catalog">, l: { catalogItemId?: ID; variant?: Variant }): { itemId: ID; key?: string } | undefined {
  const found = db.catalog.find((c) => c.id === l.catalogItemId);
  if (!found) return undefined;
  const r = resolveMerged(db.catalog, found);
  const v = normVariant(l.variant) ?? r.variant;
  if (!v && Object.keys(r.item.variants ?? {}).length) return { itemId: r.item.id };
  return { itemId: r.item.id, key: needKey(r.item.id, v) };
}

/** the job's materials with what is decided and what is ordered (a cancelled order counts for nothing) */
export function jobMaterialRows(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[]): JobMaterialRow[] {
  const decisions = decisionsOf(db, jobId);
  const orders = ordersOfJob(db, jobId).filter((o) => o.status !== "cancelled");
  return needsOfJob(db, jobId, moduleLines).flatMap((n) => {
    const key = needKey(n.item.id, n.variant);
    const decision = decisions.get(key);
    const ordered: { qty: string; packSize?: string }[] = [];
    const draftIds = new Set<ID>();
    const checkOrderIds = new Set<ID>();
    for (const o of orders) for (const l of o.lines) {
      const k = lineKey(db, l);
      if (!k || k.itemId !== n.item.id || (k.key !== undefined && k.key !== key)) continue;
      if (o.status === "draft") {
        if (k.key) draftIds.add(o.id);
      } else if (k.key === undefined || (l.packSize === undefined && !l.checkPack)) checkOrderIds.add(o.id);
      else ordered.push({ qty: l.qty, ...(l.packSize !== undefined ? { packSize: l.packSize } : {}) });
    }
    try {
      const need = needUnits(n);
      if (Number(need) === 0) return [];
      const skipped = decision?.skipped ?? false;
      return [{
        key, item: n.item, ...(n.variant ? { variant: n.variant } : {}), need, skipped, ...(decision ? { decision } : {}),
        ...orderNeed({ need, own: decision?.ownQty ?? "0", skipped, ordered, packSize: needPackSize(n) }),
        draftIds: [...draftIds], checkOrderIds: [...checkOrderIds],
      }];
    } catch {
      // a bad quantity of one line: the rest of the list stands (as draftsForJob)
      return [];
    }
  });
}

/**
 * The record of a decision about a material of the job, and the older ones it takes the place of (kept under an item merged since).
 * null — nothing to write: the job does not need this material, or the quantity is not one the server takes, or more than needed.
 */
export function decide(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], what: { catalogItemId: ID; variant?: Variant }, d: { ownQty?: string; skipped?: boolean }): { save: JobMaterial; gone: JobMaterial[] } | null {
  const key = needKey(what.catalogItemId, normVariant(what.variant));
  const row = jobMaterialRows(db, jobId, moduleLines).find((r) => r.key === key);
  if (!row || (row.variant && !variantFits(row.variant))) return null;
  // «do not order» keeps no quantity: back in the order it is needed whole again (С3)
  const ownQty = d.skipped ? "0" : String(d.ownQty ?? "0").trim();
  if (!qtyFits(ownQty) || Number(ownQty) > Number(row.need)) return null;
  const save: JobMaterial = {
    id: jobMaterialId(jobId, row.item.id, row.variant), jobId, catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}),
    ownQty, skipped: !!d.skipped, needSeen: row.need,
  };
  return { save, gone: (row.decision?.from ?? []).filter((m) => m.id !== save.id) };
}
