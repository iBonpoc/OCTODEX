/**
 * The materials of a job (docs/specs/90 §3.1, §3.9, #5318): for each — how much is needed, our own, ordered already, still to order. The
 * need is counted (the estimate and the module), the decision is kept (jobMaterialRecord), the arithmetic is the engine's (orderNeed). Pure.
 */
import { dec, orderNeed, packsToUnits, sumQty, type OrderNeed } from "@octo/estimating-engine";
import type { CatalogItem, DB, ID, JobMaterial } from "@/data/types";
import { resolveMerged } from "./catalogMatch";
import type { NeedBy, NeedTwo } from "./jobNeedChanges";
import { answerBasis, BASIS_MAX, decisionsOf, jobMaterialId, needKey, normVariant, QTY_MAX, qtyFits, variantFits, type Decision, type MaterialPart, type Variant } from "./jobMaterialRecord";
import { beforeDone, lateMaterials } from "./jobPurchaseOpen";
import { linePack, needPackSize, needsOfJob, needUnits, ordersOfJob, type ModulePurchaseLine, type Need } from "./purchaseOrders";

export interface JobMaterialRow extends OrderNeed {
  key: string;
  item: CatalogItem;
  variant?: Variant;
  /** #5457: what tells it from another material of the same name in the job's list (jobOrderPlan) */
  apart?: string;
  /** in the item's own unit, as every quantity here but `packs` */
  need: string;
  skipped: boolean;
  /** #5318: what was signed (with the approved changes) and the drawing do not agree: how much by each. No `by` — nobody said which (answerNeed): `need` is the
   *  larger one and the screen asks */
  two?: NeedTwo;
  /** #5533: a completed job — so much of the need was not ordered when it was completed: not to be ordered any more (a draft of then stands by itself) */
  settled?: string;
  /** what a person decided; none — the whole need is ordered */
  decision?: Decision;
  /** the open drafts with this material, or with its item and no variant named (not counted in `ordered`: a draft is not bought yet) */
  draftIds: ID[];
  /** orders whose line does not say how much it is of (no variant, a pack of no known size, made in a unit the item no longer has): «check the
   *  earlier order» — never subtracted silently */
  checkOrderIds: ID[];
  /** …and those lines */
  checkLineIds: ID[];
  /** …and how much is in each: an answer (JobMaterial.ordered) holds for exactly this */
  checkBasis: string;
  /** false — there is an earlier order nobody has answered about: `order` and `packs` are not to be offered as the number */
  ready: boolean;
  /** «in order PO-…»: the lines `ordered` is made of (an answered earlier order is not here: its number is `checkOrderIds`) */
  inOrders: InOrder[];
}
export interface InOrder {
  orderId: ID;
  lineId: ID;
  number?: string;
  /** in the item's own unit */
  qty: string;
}

/** a line of an order → its need's key; no key — it cannot be told (an item with variants, none in the line) */
export function lineKey(db: Pick<DB, "catalog">, l: { catalogItemId?: ID; variant?: Variant }): { item: CatalogItem; key?: string } | undefined {
  const found = db.catalog.find((c) => c.id === l.catalogItemId);
  if (!found) return undefined;
  const r = resolveMerged(db.catalog, found);
  const v = normVariant(l.variant) ?? r.variant;
  if (!v && Object.keys(r.item.variants ?? {}).length) return { item: r.item };
  return { item: r.item, key: needKey(r.item.id, v) };
}

/** items a need of the job names no variant of: «colour not set» in the need as in the line is the same material */
export const unsetItems = (needs: readonly Need[]): ReadonlySet<ID> => new Set(needs.filter((n) => !n.variant).map((n) => n.item.id));

/**
 * The supplier a material of the job is bought from: the price list's; none there — the one chosen for the order it is in (a draft, then the
 * newest sent one); in none — the one chosen for the job's other materials without a supplier, when it is one (#5318: what is ordered after that
 * goes to the same supplier, not into a draft without one). `chosen` — not the price list's.
 */
export function supplierOf(db: DB, jobId: ID, item: CatalogItem, variant?: Variant): { id?: ID; chosen?: true } {
  const listed = (it: CatalogItem, v?: Variant) => (v && it.variants?.[v.attr]?.[v.value]?.supplierId) || it.supplierId || undefined;
  const own = listed(item, variant);
  if (own) return { id: own };
  const orders = ordersOfJob(db, jobId).filter((o) => o.supplierId && o.status !== "cancelled").sort((a, b) => Number(b.status === "draft") - Number(a.status === "draft"));
  const key = needKey(item.id, variant);
  const at = orders.find((o) => o.lines.some((l) => { const f = lineKey(db, l); return f && (f.key ?? f.item.id) === key; }))?.supplierId;
  if (at) return { id: at, chosen: true };
  const free = orders.filter((o) => !o.lines.length || o.lines.some((l) => { const f = lineKey(db, l); return f && !listed(f.item, normVariant(l.variant)); }));
  const ids = new Set(free.map((o) => o.supplierId!));
  return ids.size === 1 ? { id: [...ids][0]!, chosen: true } : {};
}

/** the job's materials with what is decided and what is ordered (of a cancelled order — only what came) */
export function jobMaterialRows(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[]): JobMaterialRow[] {
  const decisions = decisionsOf(db, jobId);
  const orders = ordersOfJob(db, jobId);
  const needs = needsOfJob(db, jobId, moduleLines);
  const unset = unsetItems(needs);
  // #5533: a completed job is bought for only by what the client agreed to since
  const job = db.jobs.find((j) => j.id === jobId);
  const late = job ? lateMaterials(db, job) : [];
  const lateOf = (n: Need) => {
    const own = needs.filter((x) => x.item.id === n.item.id);
    // (a change that names no colour — the job's one colour of the item, as the need itself: purchaseOrders addChanges)
    return late.filter((x) => x.itemId === n.item.id && (x.variant || own.length > 1 ? needKey(x.itemId, x.variant) === needKey(n.item.id, n.variant) : true)).reduce((a, x) => a.plus(x.qty), dec(0));
  };
  return needs.flatMap((n) => {
    const key = needKey(n.item.id, n.variant);
    const decision = decisions.get(key);
    const ordered: { qty: string; packSize: string }[] = [];
    const inOrders: InOrder[] = [];
    const draftIds = new Set<ID>();
    const checkOrderIds = new Set<ID>();
    const check: { id: ID; qty: string }[] = [];
    /** in the orders of before the job was completed. A draft of then is not touched any more and counts for nothing here: sent later, it is an order */
    let earlier = dec(0);
    try {
      for (const o of orders) for (const l of o.lines) {
        const found = lineKey(db, l);
        if (!found || found.item.id !== n.item.id) continue;
        // …and no question for the item's other colours
        const lKey = found.key ?? (unset.has(found.item.id) ? needKey(found.item.id) : undefined);
        if (lKey !== undefined && lKey !== key) continue;
        // more than ordered came: it is here for this job, whatever the order says
        const qty = o.status === "cancelled" || Number(l.receivedQty) > Number(l.qty) ? l.receivedQty : l.qty;
        if (late.length && lKey !== undefined && o.status !== "draft" && beforeDone(job!, o)) {
          const pack = linePack(l, found.item);
          if (pack !== undefined) earlier = earlier.plus(packsToUnits(qty, pack));
        }
        if (o.status === "draft") draftIds.add(o.id);
        else if (Number(qty) === 0) continue;
        else {
          const packSize = lKey === undefined ? undefined : linePack(l, found.item);
          if (packSize === undefined) {
            checkOrderIds.add(o.id);
            check.push({ id: l.id, qty });
          } else {
            ordered.push({ qty, packSize });
            inOrders.push({ orderId: o.id, lineId: l.id, ...(o.number ? { number: o.number } : {}), qty: packsToUnits(qty, packSize) });
          }
        }
      }
      const need = needUnits(n);
      // «0 by the drawing» was chosen: the material stays in the list, the other number can be taken back
      if (Number(need) === 0 && !n.two) return [];
      // the answer holds for exactly what it was given about: another unclear line, one gone, another quantity in one — asked again
      const said = decision?.ordered;
      const checkBasis = answerBasis(check);
      const answered = !!said && said.basis === checkBasis;
      const ready = !check.length || answered;
      // one lump: nobody knows its packs, so it is «too much» only when all of it is
      if (check.length && answered && Number(said.qty) > 0) {
        ordered.push({ qty: "1", packSize: said.qty });
        earlier = earlier.plus(said.qty);
      }
      // #5533: what the job needed before it was completed and nobody ordered is not to be ordered any more; our own and «do not order» said before that
      // were about it, said since — about the difference
      const noLess = (q: ReturnType<typeof dec>) => (q.gt(0) ? q : dec(0));
      const lateQty = late.length ? lateOf(n) : dec(0);
      const settled = late.length ? noLess(dec(need).minus(lateQty).minus(earlier)) : dec(0);
      const then = !!decision && dec(decision.needSeen).lte(dec(need).minus(lateQty));
      const ownThen = then ? decision!.ownQty : "0";
      const skipped = !!decision?.skipped && !(then && lateQty.gt(0));
      const off = late.length ? noLess(settled.minus(ownThen)) : settled;
      return [{
        key, item: n.item, ...(n.variant ? { variant: n.variant } : {}), need, skipped, ...(n.two ? { two: n.two } : {}), ...(decision ? { decision } : {}),
        ...(settled.gt(0) ? { settled: settled.toString() } : {}),
        ...orderNeed({ need: dec(need).minus(off), own: decision?.ownQty ?? "0", skipped, skip: noLess(dec(decision?.skipQty ?? "0").minus(off)), ordered, packSize: needPackSize(n) }),
        ready, inOrders, draftIds: [...draftIds], checkOrderIds: [...checkOrderIds], checkLineIds: check.map((l) => l.id), checkBasis,
      }];
    } catch {
      // a bad quantity of one line: the rest of the list stands (as draftsForJob)
      return [];
    }
  });
}

/** why a decision is not kept: the job does not need this material; not a quantity the server takes, or more than needed; the answer is about more
 *  earlier lines than one record holds */
export type DecideRefusal = "not_needed" | "bad_quantity" | "too_many";
/** `part` — what of the record was changed (the server's other columns stay); `save` — none when the decision is taken back; `gone` — the records taken out; neither — nothing was decided and nothing is */
export type Decided = { ok: true; save?: JobMaterial; gone: JobMaterial[]; part?: MaterialPart } | { ok: false; reason: DecideRefusal };

/** one record of this very key (or none yet): only the changed part of it goes; several of merged items become one — whole */
const ofPart = (from: readonly JobMaterial[], id: string, part: MaterialPart): { part?: MaterialPart } => (from.every((m) => m.id === id) ? { part } : {});

/**
 * The record of a decision about a material of the job, and the older ones it takes the place of (kept under an item merged since).
 * No own and «order it» is no decision: its records are taken out (§4.1), so nothing says «decided before» for ever.
 */
export function decide(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], what: { catalogItemId: ID; variant?: Variant }, d: { ownQty?: string; skipped?: boolean }): Decided {
  const key = needKey(what.catalogItemId, normVariant(what.variant));
  const row = jobMaterialRows(db, jobId, moduleLines).find((r) => r.key === key);
  if (!row || (row.variant && !variantFits(row.variant))) return { ok: false, reason: "not_needed" };
  // some is ordered already: «do not order» is about what was still to order — the rest of the decision stays (#5318)
  const rest = d.skipped && row.ready && Number(row.ordered) > 0 && !row.skipped ? sumQty([row.order, row.dropped, row.settled ?? "0"]) : "0";
  const part = Number(rest) > Number(row.settled ?? "0");
  // else it keeps no quantity: back in the order it is needed whole again (С3)
  const ownQty = part ? row.decision?.ownQty ?? "0" : d.skipped ? "0" : String(d.ownQty ?? "0").trim();
  if (!qtyFits(ownQty) || (!part && Number(ownQty) > Number(row.need)) || Number(row.need) > QTY_MAX) return { ok: false, reason: "bad_quantity" };
  const from = row.decision?.from ?? [];
  // …unless it holds an answer (the earlier orders, which number of the need): that is said once
  const { ordered, pick } = row.decision ?? {};
  if (!d.skipped && Number(ownQty) === 0 && !ordered && !pick) return { ok: true, gone: from, ...ofPart(from, jobMaterialId(jobId, row.item.id, row.variant), "own") };
  const save: JobMaterial = {
    id: jobMaterialId(jobId, row.item.id, row.variant), jobId, catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}),
    ownQty, skipped: !!d.skipped && !part, ...(part ? { skipQty: rest } : {}), needSeen: row.need, ...(ordered ? { ordered } : {}), ...(pick ? { pick } : {}),
  };
  return { ok: true, save, gone: from.filter((m) => m.id !== save.id), ...ofPart(from, save.id, "own") };
}

/**
 * «Do not order» of a line taken out of a draft while the need cannot be counted whole (a colour is not chosen, the estimate or a module's data is not
 * here): the material may be missing from the rows, or be less there than it will be, so the line itself says how much is refused — `units` (its
 * bomQty). Nothing of it went to a supplier — the whole material; some did — these units on top of what was refused before.
 */
export function refuseUnits(db: DB, jobId: ID, what: { catalogItemId: ID; variant?: Variant }, units: string): Decided {
  const variant = normVariant(what.variant), key = needKey(what.catalogItemId, variant);
  if (!qtyFits(units) || (variant && !variantFits(variant))) return { ok: false, reason: "bad_quantity" };
  const had = decisionsOf(db, jobId).get(key);
  if (had?.skipped) return { ok: true, gone: [] };
  const went = ordersOfJob(db, jobId).some((o) => o.status !== "draft" && o.lines.some((l) => lineKey(db, l)?.key === key && Number(o.status === "cancelled" ? l.receivedQty : l.qty) > 0));
  const save: JobMaterial = {
    id: jobMaterialId(jobId, what.catalogItemId, variant), jobId, catalogItemId: what.catalogItemId, ...(variant ? { variant } : {}),
    ownQty: went ? had?.ownQty ?? "0" : "0", skipped: !went, ...(went ? { skipQty: sumQty([had?.skipQty ?? "0", units]) } : {}), needSeen: had?.needSeen ?? units,
    ...(had?.ordered ? { ordered: had.ordered } : {}), ...(had?.pick ? { pick: had.pick } : {}),
  };
  const from = had?.from ?? [];
  return { ok: true, save, gone: from.filter((m) => m.id !== save.id), ...ofPart(from, save.id, "own") };
}

/** the answer about the earlier orders of a material (row.checkLineIds): `qty` of it is in them, "0" — do not count them. The rest of the
 *  decision stays. "not_needed" — also when there is nothing to answer about */
export function answerEarlier(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], what: { catalogItemId: ID; variant?: Variant }, qty: string): Decided {
  const key = needKey(what.catalogItemId, normVariant(what.variant));
  const row = jobMaterialRows(db, jobId, moduleLines).find((r) => r.key === key);
  if (!row || !row.checkLineIds.length || (row.variant && !variantFits(row.variant))) return { ok: false, reason: "not_needed" };
  if (!qtyFits(qty.trim()) || Number(row.need) > QTY_MAX) return { ok: false, reason: "bad_quantity" };
  if (row.checkBasis.length > BASIS_MAX) return { ok: false, reason: "too_many" };
  const save: JobMaterial = {
    id: jobMaterialId(jobId, row.item.id, row.variant), jobId, catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}),
    ownQty: row.decision?.ownQty ?? "0", skipped: row.skipped, ...(row.decision?.skipQty ? { skipQty: row.decision.skipQty } : {}), needSeen: row.decision?.needSeen ?? row.need, ordered: { qty: qty.trim(), basis: row.checkBasis },
    ...(row.decision?.pick ? { pick: row.decision.pick } : {}),
  };
  return { ok: true, save, gone: (row.decision?.from ?? []).filter((m) => m.id !== save.id), ...ofPart(row.decision?.from ?? [], save.id, "ordered") };
}

/** #5318: which of the two numbers of a material counts (row.two): what the client signed, or what the drawing says. The rest of the decision
 *  stays. "not_needed" — also when there is nothing to choose */
export function answerNeed(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], what: { catalogItemId: ID; variant?: Variant }, by: NeedBy): Decided {
  const key = needKey(what.catalogItemId, normVariant(what.variant));
  const row = jobMaterialRows(db, jobId, moduleLines).find((r) => r.key === key);
  if (!row?.two || (row.variant && !variantFits(row.variant))) return { ok: false, reason: "not_needed" };
  const { order, measured } = row.two;
  if (Math.max(Number(order), Number(measured)) > QTY_MAX) return { ok: false, reason: "bad_quantity" };
  const save: JobMaterial = {
    id: jobMaterialId(jobId, row.item.id, row.variant), jobId, catalogItemId: row.item.id, ...(row.variant ? { variant: row.variant } : {}),
    ownQty: row.decision?.ownQty ?? "0", skipped: row.skipped, ...(row.decision?.skipQty ? { skipQty: row.decision.skipQty } : {}), needSeen: row.two[by], ...(row.decision?.ordered ? { ordered: row.decision.ordered } : {}),
    pick: { order, measured, by },
  };
  return { ok: true, save, gone: (row.decision?.from ?? []).filter((m) => m.id !== save.id), ...ofPart(row.decision?.from ?? [], save.id, "pick") };
}
