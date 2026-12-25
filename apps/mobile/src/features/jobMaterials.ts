/**
 * The materials of a job (docs/specs/90 §3.1, §3.9, #5318): for each — how much is needed, our own, ordered already, still to order. The
 * need is counted (the estimate and the module), the decision is kept (jobMaterialRecord), the arithmetic is the engine's (orderNeed). Pure.
 */
import { orderNeed, type OrderNeed } from "@octo/estimating-engine";
import type { CatalogItem, DB, ID, JobMaterial } from "@/data/types";
import { resolveMerged } from "./catalogMatch";
import { decisionsOf, jobMaterialId, needKey, normVariant, QTY_MAX, qtyFits, variantFits, type Decision, type Variant } from "./jobMaterialRecord";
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
  /** the open drafts with this material, or with its item and no variant named (not counted in `ordered`: a draft is not bought yet) */
  draftIds: ID[];
  /** orders whose line does not say how much it is of (no variant, or no pack: «check the pack», or made before they were kept): «check the
   *  earlier order» — never subtracted silently */
  checkOrderIds: ID[];
}

/** a line of an order → its need's key; no key — it cannot be told (an item with variants, none in the line) */
function lineKey(db: Pick<DB, "catalog">, l: { catalogItemId?: ID; variant?: Variant }): { itemId: ID; key?: string } | undefined {
  const found = db.catalog.find((c) => c.id === l.catalogItemId);
  if (!found) return undefined;
  const r = resolveMerged(db.catalog, found);
  const v = normVariant(l.variant) ?? r.variant;
  if (!v && Object.keys(r.item.variants ?? {}).length) return { itemId: r.item.id };
  return { itemId: r.item.id, key: needKey(r.item.id, v) };
}

/** the job's materials with what is decided and what is ordered (of a cancelled order — only what came) */
export function jobMaterialRows(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[]): JobMaterialRow[] {
  const decisions = decisionsOf(db, jobId);
  const orders = ordersOfJob(db, jobId);
  const needs = needsOfJob(db, jobId, moduleLines);
  // «colour not set» in the need as in the line: the same material, and no question for the item's other colours
  const unset = new Set(needs.filter((n) => !n.variant).map((n) => n.item.id));
  return needs.flatMap((n) => {
    const key = needKey(n.item.id, n.variant);
    const decision = decisions.get(key);
    const ordered: { qty: string; packSize?: string }[] = [];
    const draftIds = new Set<ID>();
    const checkOrderIds = new Set<ID>();
    for (const o of orders) for (const l of o.lines) {
      const found = lineKey(db, l);
      if (!found || found.itemId !== n.item.id) continue;
      const lKey = found.key ?? (unset.has(found.itemId) ? needKey(found.itemId) : undefined);
      if (lKey !== undefined && lKey !== key) continue;
      const qty = o.status === "cancelled" ? l.receivedQty : l.qty;
      if (o.status === "draft") draftIds.add(o.id);
      else if (Number(qty) === 0) continue;
      else if (lKey === undefined || l.packSize === undefined) checkOrderIds.add(o.id);
      else ordered.push({ qty, packSize: l.packSize });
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

/** why a decision is not kept: the job does not need this material; not a quantity the server takes, or more than needed */
export type DecideRefusal = "not_needed" | "bad_quantity";
/** `save` — none when the decision is taken back; `gone` — the records taken out; neither — nothing was decided and nothing is */
export type Decided = { ok: true; save?: JobMaterial; gone: JobMaterial[] } | { ok: false; reason: DecideRefusal };

/**
 * The record of a decision about a material of the job, and the older ones it takes the place of (kept under an item merged since).
 * No own and «order it» is no decision: its records are taken out (§4.1), so nothing says «decided before» for ever.
 */
export function decide(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], what: { catalogItemId: ID; variant?: Variant }, d: { ownQty?: string; skipped?: boolean }): Decided {
  const key = needKey(what.catalogItemId, normVariant(what.variant));
  const row = jobMaterialRows(db, jobId, moduleLines).find((r) => r.key === key);
  if (!row || (row.variant && !variantFits(row.variant))) return { ok: false, reason: "not_needed" };
  // «do not order» keeps no quantity: back in the order it is needed whole again (С3)
  const ownQty = d.skipped ? "0" : String(d.ownQty ?? "0").trim();
  if (!qtyFits(ownQty) || Number(ownQty) > Number(row.need) || Number(row.need) > QTY_MAX) return { ok: false, reason: "bad_quantity" };
  const from = row.decision?.from ?? [];
  if (!d.skipped && Number(ownQty) === 0) return { ok: true, gone: from };
  const save: JobMaterial = {
    id: jobMaterialId(jobId, row.item.id, row.variant), jobId, catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}),
    ownQty, skipped: !!d.skipped, needSeen: row.need,
  };
  return { ok: true, save, gone: from.filter((m) => m.id !== save.id) };
}
