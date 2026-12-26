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
import { NOT_READ, type KnownCosts, type Recounted } from "../registry";
import { gutterData } from "./data";
import { KEY, KEYS_MAX, keysOf, sectionOf, writtenMarks, type ModuleSection } from "./deletedLines";
import { costOfList, type LineSource, type ModuleLine } from "./estimate";
import { engineStaleMeasurements, estimateOfMeasurement, measurementsOfEstimate, ordered, pricesNowOf, repricedDoc } from "./estimateLink";
import { bandKeyOf } from "./prices";
import { isByFoot, isRemoval, ownRemoval, rememberRemoval } from "./removalLine";
import { estimateFromDrawing, type EstimateStore } from "./view/estimateInput";

/** the measurements of this draft to count again now */
export const toRecount = (db: DB, e: Estimate) =>
  e.status !== "draft" || !e.doc || isForeign(e) ? [] : engineStaleMeasurements(db, e).filter((m) => m.status === "ready");

/** what the document says, not when it was counted: the same — nothing to write (a line kept as it was with its old version never writes twice) */
const said = (doc: DB["estimates"][number]["doc"]) => JSON.stringify(ordered(doc), (k, v) => (k === "at" || k === "revisionId" ? undefined : v));

const isOurs = (l: ModuleLine): l is Ours => l.source?.module === KEY && typeof l.source.key === "string";
type Ours = ModuleLine & { source: LineSource };
/** the line of now with the price, the cost and the item it had — the whole of it, never a half (a new price beside an old cost makes the profit lie) */
function asPriced(l: Ours, b: Ours): ModuleLine {
  const { noPrice: _n, testPrice: _t, variant: _v, open: _o, listed: _c, ...src } = l.source;
  const { noPrice, testPrice, variant, open, listed, priceCents } = b.source;
  const out: ModuleLine = { ...l, unitPriceCents: b.unitPriceCents, source: { ...src, priceCents, ...(noPrice ? { noPrice } : {}), ...(testPrice ? { testPrice } : {}), ...(variant ? { variant } : {}), ...(open?.length ? { open } : {}), ...(listed ? { listed } : {}) } };
  delete out.unitCostCents;
  delete out.catalogItemId;
  return { ...out, ...(b.unitCostCents !== undefined ? { unitCostCents: b.unitCostCents } : {}), ...(b.catalogItemId ? { catalogItemId: b.catalogItemId } : {}) };
}

/**
 * A line with a price is not replaced by one without (the second review А): the sum would fall in silence. The old lines stay as they were, with the
 * version that wrote them, the new one waits until the price list has its price — then the next arrival writes it.
 * The old system off (#5457) is one service of the whole option, whatever measurements it is of (removalLine.ts): it takes in the works by the foot, a
 * person's ordinary line of it, another storey's price. With no price for its storey none of that is done, and the option keeps what it had.
 * Of the other parts it is not known which new line stands for which old one: a measurement's all wait together.
 */
function keepReplaced(o0: Option, o1: Option, catalog: DB["catalog"]): Option {
  const old = o0.lines as ModuleLine[], next = o1.lines as ModuleLine[];
  const before = new Map(old.map((l) => [l.id, l])), after = new Set(next.map((l) => l.id));
  const billed = (l: ModuleLine) => l.unitPriceCents > 0 && Number(l.quantity) > 0;
  const bare = (l: ModuleLine) => l.unitPriceCents <= 0;
  const off = (l: ModuleLine) => isByFoot(l) || isRemoval(l);
  const went = old.filter(isOurs).filter((l) => !l.source.gone && !after.has(l.id));
  const came = next.filter(isOurs).filter((l) => !before.has(l.id));
  const back = new Set<ModuleLine>(), drop = new Set<ModuleLine>();
  const service = next.find((l) => isRemoval(l) && !l.source?.gone) ?? (ownRemoval(o1.lines, catalog)?.line as ModuleLine | undefined);
  const was = service && before.get(service.id), taken = went.filter(off);
  // (a line of the module that only moved to a storey with no price keeps its price by itself — `asPriced`)
  if (service && bare(service) && (taken.some(billed) || (!!was && !was.source && billed(was)))) {
    taken.forEach((l) => back.add(l));
    if (was) back.add(was);
    else drop.add(service);
  }
  for (const id of new Set(came.map((l) => l.source.measurementId))) {
    const of = (l: Ours) => l.source.measurementId === id && !off(l);
    const lost = went.filter((l) => of(l) && billed(l)), none = came.filter((l) => of(l) && bare(l));
    if (!lost.length || !none.length) continue;
    lost.forEach((l) => back.add(l));
    none.forEach((l) => drop.add(l));
  }
  if (!back.size) return o1;
  const backIds = new Set([...back].map((l) => l.id));
  const lines = next.filter((l) => !drop.has(l) && !backIds.has(l.id));
  // each in its place: after the line it stood after
  old.forEach((b, i) => {
    if (!backIds.has(b.id)) return;
    let at = -1;
    for (let j = i - 1; j >= 0 && at < 0; j--) at = lines.findIndex((l) => l.id === old[j]!.id);
    lines.splice(at + 1, 0, b);
  });
  let out = { ...o1, lines: lines as Option["lines"] };
  // the section's memory of what the module wrote is of these lines: a key there with no line is a part a person deleted
  const kept = (l: ModuleLine, id: string) => isOurs(l) && l.source.measurementId === id;
  for (const id of new Set([...back, ...drop].flatMap((l) => (l.source?.measurementId ? [l.source.measurementId] : [])))) {
    const x = sectionOf(out, id);
    if (!x) continue;
    const gone = new Set([...drop].filter((l) => kept(l, id)).map((l) => l.source!.key));
    const had = [...back].filter((l) => kept(l, id)).map((l) => l.source!.key);
    const mine = { ...x, keys: [...new Set([...keysOf(x).filter((k) => !gone.has(k)), ...had])].slice(0, KEYS_MAX), ...("w" in x ? { w: writtenMarks(lines, id) } : {}) };
    out = { ...out, sections: (out.sections as ModuleSection[]).map((s) => (s === x ? mine : s)) };
  }
  // the service was written and put back: no section remembers it as deleted
  if (service && (drop.has(service) || (was && back.has(was)))) out = rememberRemoval(out);
  return out;
}
type Option = EstimateDoc["options"][number];

/**
 * What a recount by itself never takes from a line (a press may): a price above zero never turns into «нет цены» or $0 (the item left the price list,
 * or has no price there now), nor is a priced line replaced by one without (`keepReplaced`); a line whose cost nobody can judge yet (`unknown`: no mark,
 * the item's history was not read) keeps the price and the cost both. The estimate's notes say it, a press decides. By the line's id: an update never changes it.
 */
export function keepPrices(before: EstimateDoc, after: EstimateDoc, unknown: ReadonlySet<string> = new Set(), catalog: DB["catalog"] = []): EstimateDoc {
  const was = new Map((before.options.flatMap((o) => o.lines) as ModuleLine[]).map((l) => [l.id, l]));
  return { ...after, options: after.options.map((o1) => {
    const o0 = before.options.find((x) => x.id === o1.id);
    const o = o0 ? keepReplaced(o0, o1, catalog) : o1;
    return { ...o, lines: (o.lines as ModuleLine[]).map((l) => {
      const b = was.get(l.id);
      if (!b || b === l || !isOurs(b) || !isOurs(l)) return l;
      return unknown.has(l.id) || (b.unitPriceCents > 0 && l.unitPriceCents <= 0) ? asPriced(l, b) : l;
    }) as typeof o.lines };
  }) };
}

/** the draft's lines whose cost is neither marked as the list's nor found in what is known of the item: the list's of before, or a person's — not known */
function unjudged(db: DB, e: Estimate): Ours[] {
  if (e.status !== "draft" || !e.doc || isForeign(e)) return [];
  const ms = measurementsOfEstimate(db.moduleData?.[KEY], e).filter((m) => m.status === "ready" && estimateOfMeasurement(db, m.id)?.id === e.id);
  return (e.doc.options.flatMap((o) => o.lines) as ModuleLine[]).filter(isOurs).filter((l) => {
    if (l.source.gone || !l.catalogItemId || !ms.some((m) => m.id === l.source.measurementId)) return false;
    const now = pricesNowOf(db, l.source.measurementId!), n = now.get(l.source.key) ?? [...now.values()].find((x) => bandKeyOf(x.source.key) === l.source.key);
    return !costOfList(l, n ?? { ...l, unitCostCents: undefined }, db.catalog, db.costHistory);
  });
}
/** the items whose cost history a recount has to know first (К1 second review В): asked of the server, then `recountDraft` with what was read */
export const recountAsks = (db: DB): string[] => [...new Set(db.estimates.flatMap((e) => unjudged(db, e)).map((l) => l.catalogItemId!))];

export function recountDraft(store: EstimateStore, skip: (estimateId: string) => boolean, known: KnownCosts = NOT_READ): Recounted[] {
  const out: Recounted[] = [];
  let db = known.rows.length ? { ...store.db, costHistory: [...known.rows, ...(store.db.costHistory ?? [])] } : store.db;
  for (const { id } of store.db.estimates) {
    const e = db.estimates.find((x) => x.id === id);
    if (!e || skip(id)) continue;
    const ms = toRecount(db, e);
    const unknown = new Set(unjudged(db, e).filter((l) => !known.read(l.catalogItemId!)).map((l) => l.id));
    // several measurements in one estimate: each is counted over the one before, the estimate is saved once
    let last: Parameters<EstimateStore["saveEstimate"]>[0] | null = null;
    // the revisions wait for the save: nothing to save — nothing goes to the queue (the second review Б)
    const ops: Parameters<EstimateStore["moduleOp"]>[] = [];
    const step: EstimateStore = {
      ...store,
      get db() { return db; },
      moduleOp: (key, c) => {
        ops.push([key, c]);
        db = c.apply(db);
        return NO_UNDO;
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
    const doc = e.status === "draft" && !isForeign(e) ? repricedDoc(db, counted, true) : null;
    if (doc) step.saveEstimate({ id, customerId: e.customerId, propertyId: e.propertyId, title: counted.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
    const made = last as Parameters<EstimateStore["saveEstimate"]>[0] | null;
    if (!made) continue;
    const saved = { ...made, doc: keepPrices(e.doc!, made.doc, unknown, db.catalog) };
    if (said(saved.doc) === said(e.doc)) continue;
    // switched off meanwhile: nothing is written
    if (ops.some(([key, c]) => store.moduleOp(key, c) == null)) continue;
    store.saveEstimate({ ...saved, auto: true });
    const after = { ...e, doc: saved.doc };
    out.push({ estimateId: id, ...(unsummed(e) || unsummed(after) ? {} : { cents: { was: summarize(e.doc!).totalCents, now: summarize(saved.doc).totalCents } }) });
  }
  return out;
}
