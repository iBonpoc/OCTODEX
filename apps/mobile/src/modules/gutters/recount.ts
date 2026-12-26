/**
 * #5461 (founder 26.12: «чтобы все поменялось на всех… чтоб я ничего не переделывал»): a DRAFT whose lines an older parts rule — or the same one with
 * other settings — counted is counted again by itself, the very way of «Обновить смету» (`estimateFromDrawing` → `docWithLines`): hand prices
 * and quantities, own and deleted lines stay. A sent or a signed estimate is never touched. Only where the drawing is as estimated (`ready`):
 * a drawing changed since keeps its own word «Замер изменился» — somebody may be drawing it. An empty drawing, or one not on this phone, erases nothing.
 */
import type { DB, Estimate, EstimateDoc } from "@/data/types";
import { summarize, unsummed } from "@/features/estimateDoc";
import { isForeign } from "@/features/foreignDeal";
import { NO_UNDO } from "@/data/undo";
import type { Recounted } from "../registry";
import { gutterData } from "./data";
import type { ModuleLine } from "./estimate";
import { engineStaleMeasurements, ordered, repricedDoc } from "./estimateLink";
import { estimateFromDrawing, type EstimateStore } from "./view/estimateInput";

/** the measurements of this draft to count again now */
export const toRecount = (db: DB, e: Estimate) =>
  e.status !== "draft" || !e.doc || isForeign(e) ? [] : engineStaleMeasurements(db, e).filter((m) => m.status === "ready");

/** what the document says, not when it was counted: the same — nothing to write (a line kept as it was with its old version never writes twice) */
const said = (doc: DB["estimates"][number]["doc"]) => JSON.stringify(ordered(doc), (k, v) => (k === "at" || k === "revisionId" ? undefined : v));

/**
 * A price above zero never turns into «нет цены» or $0 by itself (the item left the price list, or has no price there now): the line keeps its price,
 * its cost and its item — the estimate's note «Цены в прайсе изменились» says it, a press decides. By the line's id: an update never changes it.
 */
export function keepPrices(before: EstimateDoc, after: EstimateDoc): EstimateDoc {
  const was = new Map((before.options.flatMap((o) => o.lines) as ModuleLine[]).map((l) => [l.id, l]));
  return { ...after, options: after.options.map((o) => ({ ...o, lines: (o.lines as ModuleLine[]).map((l) => {
    const b = was.get(l.id);
    if (!b?.source || !l.source || b.unitPriceCents <= 0 || l.unitPriceCents > 0) return l;
    const { noPrice: _n, testPrice: _t, variant: _v, open: _o, listed: _c, ...src } = l.source;
    const { testPrice, variant, open, listed, priceCents } = b.source;
    const out: ModuleLine = { ...l, unitPriceCents: b.unitPriceCents, source: { ...src, priceCents, ...(testPrice ? { testPrice } : {}), ...(variant ? { variant } : {}), ...(open?.length ? { open } : {}), ...(listed ? { listed } : {}) } };
    delete out.unitCostCents;
    delete out.catalogItemId;
    return { ...out, ...(b.unitCostCents !== undefined ? { unitCostCents: b.unitCostCents } : {}), ...(b.catalogItemId ? { catalogItemId: b.catalogItemId } : {}) };
  }) as typeof o.lines })) };
}

export function recountDraft(store: EstimateStore, skip: (estimateId: string) => boolean): Recounted[] {
  const out: Recounted[] = [];
  let db = store.db;
  for (const { id } of store.db.estimates) {
    const e = db.estimates.find((x) => x.id === id);
    if (!e || skip(id)) continue;
    const ms = toRecount(db, e);
    // several measurements in one estimate: each is counted over the one before, the estimate is saved once
    let last: Parameters<EstimateStore["saveEstimate"]>[0] | null = null;
    const step: EstimateStore = {
      ...store,
      get db() { return db; },
      moduleOp: (key, c) => {
        const r = store.moduleOp(key, c);
        if (r != null) db = c.apply(db);
        return r;
      },
      saveEstimate: (x) => {
        last = x;
        db = { ...db, estimates: db.estimates.map((y) => (y.id === x.id ? { ...y, title: x.title, doc: x.doc } : y)) };
        return NO_UNDO;
      },
    };
    for (const m of ms) estimateFromDrawing(step, m, gutterData(db).elements.filter((x) => x.measurementId === m.id), undefined, undefined, true);
    // the price list changed (a cost, the supplier's tax, a markup): the prices of now, the very way of «Обновить цены» (#537) — a hand price stays
    const counted = db.estimates.find((x) => x.id === id)!;
    const doc = e.status === "draft" && !isForeign(e) ? repricedDoc(db, counted) : null;
    if (doc) step.saveEstimate({ id, customerId: e.customerId, propertyId: e.propertyId, title: counted.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
    const made = last as Parameters<EstimateStore["saveEstimate"]>[0] | null;
    if (!made) continue;
    const saved = { ...made, doc: keepPrices(e.doc!, made.doc) };
    if (said(saved.doc) === said(e.doc)) continue;
    store.saveEstimate({ ...saved, auto: true });
    const after = { ...e, doc: saved.doc };
    out.push({ estimateId: id, ...(unsummed(e) || unsummed(after) ? {} : { cents: { was: summarize(e.doc!).totalCents, now: summarize(saved.doc).totalCents } }) });
  }
  return out;
}
