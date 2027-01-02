/**
 * #5461 (founder 26.12: «чтобы все поменялось на всех… чтоб я ничего не переделывал»): a DRAFT whose lines an older parts rule — or the same one with
 * other settings — counted is counted again by itself, the very way of «Обновить смету» (`estimateFromDrawing` → `docWithLines`): hand prices
 * and quantities, own and deleted lines stay. A sent or a signed estimate is never touched. Only where the drawing is as estimated (`ready`):
 * a drawing changed since keeps its own word «Замер изменился» — somebody may be drawing it. An empty drawing, or one not on this phone, erases nothing.
 */
import { lineTotal } from "@octo/estimating-engine";
import type { CostHistoryEntry, DB, Estimate, EstimateDoc } from "@/data/types";
import { mainOption, optionTotals, summarize, unsummed } from "@/features/estimateDoc";
import { hiddenAtZero } from "@/features/estimateRows";
import { isForeign } from "@/features/foreignDeal";
import { NO_UNDO } from "@/data/undo";
import { NOT_READ, type KnownCosts, type Recounted } from "../registry";
import { partOfKey } from "./colourLines";
import { gutterData } from "./data";
import { colourMarks, KEY, KEYS_MAX, keysIn, keysOf, sectionOf, writtenMarks, type ModuleSection } from "./deletedLines";
import { putExpense, costOfList, isHeld, isRemovalKey, linesOfAll, type LineSource, type ModuleLine } from "./estimate";
import { engineStaleMeasurements, estimateOfMeasurement, measurementsOfEstimate, ordered, pricesNowOf, repricedDoc } from "./estimateLink";
import { bandKeyOf } from "./prices";
import { counts, isByFoot, isOf, isServiceKey, ownService, rememberServices, REMOVAL, SERVICES, type Service } from "./removalLine";
import { estimatePages } from "./view/clientPage";
import { estimateFromDrawing, partsOfElements, type EstimateStore } from "./view/estimateInput";

/** not a draft, another person's deal, or it came without its prices (they would be written over with none) */
const notOurs = (e: Estimate) => e.status !== "draft" || !e.doc || isForeign(e) || !!e.pricesHidden;
/** the measurements of this draft to count again now */
export const toRecount = (db: DB, e: Estimate) =>
  notOurs(e) ? [] : engineStaleMeasurements(db, e).filter((m) => m.status === "ready");

/** what the document says, not when it was counted: the same — nothing to write (a line kept as it was with its old version never writes twice) */
const said = (doc: DB["estimates"][number]["doc"]) => JSON.stringify(ordered(doc), (k, v) => (k === "at" || k === "revisionId" ? undefined : v));

const isOurs = (l: ModuleLine): l is Ours => l.source?.module === KEY && typeof l.source.key === "string";
type Ours = ModuleLine & { source: LineSource };

/** the line of now with the price, the cost and the item it had — the whole of it, never a half (a new price beside an old cost makes the profit lie) */
function asPriced(l: Ours, b: Ours): ModuleLine {
  const { noPrice: _n, testPrice: _t, variant: _v, open: _o, listed: _c, free: _f, ...src } = l.source;
  const { noPrice, testPrice, variant, open, listed, free, priceCents } = b.source;
  const out: ModuleLine = { ...l, unitPriceCents: b.unitPriceCents, source: { ...src, priceCents, ...(noPrice ? { noPrice } : {}), ...(free ? { free } : {}), ...(testPrice ? { testPrice } : {}), ...(variant ? { variant: _v ?? variant } : {}), ...(open?.length ? { open } : {}), ...(listed ? { listed } : {}), ...putExpense(b) } };
  delete out.unitCostCents;
  delete out.catalogItemId;
  return { ...out, ...(b.unitCostCents !== undefined ? { unitCostCents: b.unitCostCents } : {}), ...(b.catalogItemId ? { catalogItemId: b.catalogItemId } : {}) };
}

/**
 * A line with a price is not replaced by one without (the second review А): the sum would fall in silence. The old lines stay as they were, with the
 * version that wrote them, the new one waits until the price list has its price — then the next arrival writes it.
 * The old system off (#5457) is one service of the whole option, whatever measurements it is of (removalLine.ts): it takes in the works by the foot and a
 * person's ordinary line of it. The debris haul-away is the same: a line of each measurement became one. With no price for the
 * service none of that is done, and the option keeps what it had.
 * Of the other parts it is not known which new line stands for which old one (#5700: another size, and its cap has no price — the gutter was billed in
 * both): the measurement waits whole — its lines as they were, none of the new ones, and the section remembers what it did. A price of now still comes.
 */
function keepReplaced(o0: Option, o1: Option, catalog: DB["catalog"], counted: Counted): Option {
  const old = o0.lines as ModuleLine[], next = o1.lines as ModuleLine[];
  const before = new Map(old.map((l) => [l.id, l])), after = new Set(next.map((l) => l.id));
  const billed = (l: ModuleLine) => l.unitPriceCents > 0 && Number(l.quantity) > 0;
  const bare = (l: ModuleLine) => l.unitPriceCents <= 0;
  const off = (l: ModuleLine) => isByFoot(l) || (isOurs(l) && isServiceKey(l.source.key));
  // #5624: a line whose part is there in another colour is in that line, and a part that had a line in another colour is no new one
  const partAt = (l: Ours) => { const p = partOfKey(l.source.key); return p === undefined ? undefined : `${l.source.measurementId}|${p}`; };
  const here = (ls: readonly ModuleLine[]) => new Set(ls.filter(isOurs).filter((l) => !l.source.gone).map(partAt));
  const partsWere = here(old), partsAre = here(next), only = (ps: ReadonlySet<string | undefined>) => (l: Ours) => partAt(l) === undefined || !ps.has(partAt(l));
  const went = old.filter(isOurs).filter((l) => !l.source.gone && !after.has(l.id)).filter(only(partsAre));
  const came = next.filter(isOurs).filter((l) => !before.has(l.id)).filter(only(partsWere));
  const back = new Set<ModuleLine>(), drop = new Set<ModuleLine>();
  const putBack: Service[] = [], waits = new Set<string | undefined>();
  for (const v of SERVICES) {
    const ours = next.filter((l) => isOf(v, l) && !l.source?.gone);
    const service = ours.find(counts) ?? ours[0] ?? (ownService(v, o1.lines, catalog)?.line as ModuleLine | undefined);
    const was = service && before.get(service.id), taken = went.filter((l) => isOf(v, l) || (v === REMOVAL && isByFoot(l)));
    // Two removals of the old system, or works by the foot beside the person's own line of it, were billed together: by itself the sum does not fall — all
    // of them wait as they were, and a press leaves one
    const beside = !!service && taken.some((l) => (isRemovalKey(l.source.key) || (isByFoot(l) && !isOurs(service))) && billed(l));
    if (!service || !(bare(service) || beside) || !taken.some(billed)) continue;
    putBack.push(v);
    if (beside) old.filter((l) => isOf(v, l)).forEach((l) => back.add(l));
    taken.forEach((l) => back.add(l));
    if (was) back.add(was);
    else drop.add(service);
  }
  for (const id of new Set(came.map((l) => l.source.measurementId))) {
    const of = (l: Ours) => l.source.measurementId === id && !off(l);
    const lost = went.filter((l) => of(l) && billed(l)), none = came.filter((l) => of(l) && bare(l) && !hiddenAtZero(l)); // (#5571: one hidden at $0 is meant so, it has no price to wait for)
    if (!lost.length || !none.length) continue;
    // another colour alone moves no feet and brings no line with a price (#5624): the gutter goes on, only the priced line of before waits
    if (!came.some((l) => of(l) && !bare(l)) && !moved(old.filter(isOurs).filter(of), next.filter(isOurs).filter(of))) {
      lost.forEach((l) => back.add(l));
      none.forEach((l) => drop.add(l));
      continue;
    }
    waits.add(id);
    old.filter(isOurs).filter(of).forEach((l) => back.add(l));
    next.filter(isOurs).filter((l) => of(l) && !before.has(l.id)).forEach((l) => drop.add(l));
  }
  // a work that is a line only with a price of its own (`pricedWork`) and has none in the list now: the drawing and the rules still count it — it stays.
  // (Not one whose part another line has now: two lines of one part became one.) A part they count no more goes, as ever
  const has = new Set(next.filter(isOurs).filter((l) => !l.source.gone).map((l) => `${l.source.measurementId}|${l.source.key}`));
  for (const l of went) if (!off(l) && billed(l) && !has.has(`${l.source.measurementId}|${l.source.key}`) && counted(l.source.measurementId ?? "").has(l.source.key)) back.add(l);
  if (!back.size) return o1;
  const backIds = new Set([...back].map((l) => l.id));
  const lines = next.filter((l) => !drop.has(l) && !backIds.has(l.id));
  // each in its place: after the line it stood after
  old.forEach((b, i) => {
    if (!backIds.has(b.id)) return;
    let at = -1;
    for (let j = i - 1; j >= 0 && at < 0; j--) at = lines.findIndex((l) => l.id === old[j]!.id);
    const now = isOurs(b) && !off(b) && waits.has(b.source.measurementId) ? next.find((l) => l.id === b.id) : undefined;
    lines.splice(at + 1, 0, now && isOurs(now) && isOurs(b) && !isHeld(b) && now.source.key === b.source.key && now.unitPriceCents > 0 ? asPriced(b, now) : b);
  });
  let out = { ...o1, lines: lines as Option["lines"] };
  // the section's memory of what the module wrote is of these lines: a key there with no line is a part a person deleted
  const kept = (l: ModuleLine, id: string) => isOurs(l) && l.source.measurementId === id;
  for (const id of new Set([...back, ...drop].flatMap((l) => (l.source?.measurementId ? [l.source.measurementId] : [])))) {
    const x = sectionOf(out, id);
    if (!x) continue;
    if (waits.has(id)) {
      const mine = asRemembered(x, (o0.sections as ModuleSection[] | undefined)?.find((s) => s.id === x.id), lines, id);
      out = { ...out, sections: (out.sections as ModuleSection[]).map((s) => (s === x ? mine : s)) };
      continue;
    }
    const gone = new Set([...drop].filter((l) => kept(l, id)).map((l) => l.source!.key));
    const had = [...back].filter((l) => kept(l, id)).map((l) => l.source!.key);
    const mine = { ...x, keys: [...new Set([...keysOf(x).filter((k) => !gone.has(k)), ...had])].slice(0, KEYS_MAX), ...("w" in x ? { w: writtenMarks(lines, id) } : {}), ...("cw" in x ? { cw: colourMarks(lines, id) } : {}) };
    out = { ...out, sections: (out.sections as ModuleSection[]).map((s) => (s === x ? mine : s)) };
  }
  // the service was written and put back: no section remembers it as deleted
  if (putBack.length) out = rememberServices(out, undefined, putBack);
  return out;
}
/** #5700: a part (in any colour) that is there before and after has another quantity: it may have gone into another line, or come out of one — the
 *  measurement waits then, a colour too (the sum is right either way) */
function moved(old: readonly Ours[], next: readonly Ours[]): boolean {
  const sums = (ls: readonly Ours[]) => {
    const m = new Map<string, number>();
    for (const l of ls) if (!l.source.gone) { const k = partOfKey(l.source.key) ?? l.source.key; m.set(k, (m.get(k) ?? 0) + Number(l.source.qty)); }
    return m;
  };
  const a = sums(old), b = sums(next);
  return [...a].some(([k, q]) => b.has(k) && Math.abs(b.get(k)! - q) > 1e-6);
}
type Marked = ModuleSection & { w?: unknown };
/** #5700: the section of a measurement that waits: its memory of before; what is of the services (they do not wait with it) is of now */
function asRemembered(x: ModuleSection, was: ModuleSection | undefined, lines: readonly ModuleLine[], id: string): ModuleSection {
  const { keys: _k, pins: _p, hq: _h, colours: _c, w: _w, cw: _cw, rules: _r, ...now } = x as Marked;
  // it remembered no parts (an older build): they are the lines it has — one deleted from now on does not come back
  const had = [...keysIn(lines, id)];
  if (!was) return { ...now, keys: had };
  const services = lines.filter((l) => isOurs(l) && isServiceKey(l.source.key));
  const { keys, pins, hq, colours, w, cw, rules } = was as Marked;
  const all = (a: unknown, b: readonly string[]) => (Array.isArray(a) ? [...new Set([...(a as string[]), ...b])].slice(0, KEYS_MAX) : a);
  const mine = { keys: keys === undefined ? had : [...new Set([...keysOf(was).filter((k) => !isServiceKey(k)), ...keysOf(x).filter((k) => isServiceKey(k))])], pins, hq, colours, w: all(w, writtenMarks(services, id)), cw: all(cw, colourMarks(services, id)), rules };
  return { ...now, ...Object.fromEntries(Object.entries(mine).filter(([, v]) => v !== undefined)) };
}
type Option = EstimateDoc["options"][number];
/** the keys of every part the measurement's drawing gives by the rules of now, whatever the price list has */
type Counted = (measurementId: string) => ReadonlySet<string>;

/**
 * What a recount by itself never takes from a line (a press may): a price above zero never turns into «нет цены» or $0 (the item left the price list,
 * or has no price there now), nor is a priced line replaced by one without (`keepReplaced`); a line whose cost nobody can judge yet (`unknown`: no mark,
 * the item's history was not read) keeps the price and the cost both. The estimate's notes say it, a press decides. By the line's id: an update never changes it.
 */
export function keepPrices(before: EstimateDoc, after: EstimateDoc, unknown: ReadonlySet<string> = new Set(), catalog: DB["catalog"] = [], counted: Counted = () => new Set()): EstimateDoc {
  const was = new Map((before.options.flatMap((o) => o.lines) as ModuleLine[]).map((l) => [l.id, l]));
  return { ...after, options: after.options.map((o1) => {
    const o0 = before.options.find((x) => x.id === o1.id);
    const o = o0 ? keepReplaced(o0, o1, catalog, counted) : o1;
    return { ...o, lines: (o.lines as ModuleLine[]).map((l) => {
      // (#5624: a part of a line, in another colour: the price is that line's)
      const b = was.get(l.id) ?? (o0 && isOurs(l) && !isHeld(l) && l.unitPriceCents <= 0 && partOfKey(l.source.key) !== undefined
        ? (o0.lines as ModuleLine[]).find((x) => isOurs(x) && !x.source.gone && x.unitPriceCents > 0 && x.source.measurementId === l.source.measurementId && partOfKey(x.source.key) === partOfKey(l.source.key)) : undefined);
      if (!b || b === l || !isOurs(b) || !isOurs(l)) return l;
      // #5457: the price and the cost of version 18 are in the line already
      if (isHeld(l)) return l;
      return unknown.has(l.id) || (b.unitPriceCents > 0 && l.unitPriceCents <= 0) ? asPriced(l, b) : l;
    }) as typeof o.lines };
  }) };
}

/** the draft's lines whose cost is neither marked as the list's nor found in what is known of the item: the list's of before, or a person's — not known */
function unjudged(db: DB, e: Estimate): Ours[] {
  if (notOurs(e) || !e.doc) return [];
  const ms = measurementsOfEstimate(db.moduleData?.[KEY], e).filter((m) => m.status === "ready" && estimateOfMeasurement(db, m.id)?.id === e.id);
  return (e.doc.options.flatMap((o) => o.lines) as ModuleLine[]).filter(isOurs).filter((l) => {
    if (l.source.gone || isHeld(l) || !l.catalogItemId || !ms.some((m) => m.id === l.source.measurementId)) return false;
    const now = pricesNowOf(db, l.source.measurementId!), n = now.get(l.source.key) ?? [...now.values()].find((x) => bandKeyOf(x.source.key) === l.source.key);
    return !costOfList(l, n ?? { ...l, unitCostCents: undefined }, db.catalog, db.costHistory);
  });
}
/** the items whose cost history a recount has to know first (К1 second review В): asked of the server, then `recountDraft` with what was read */
export const recountAsks = (db: DB): string[] => [...new Set(db.estimates.flatMap((e) => unjudged(db, e)).map((l) => l.catalogItemId!))];

function countedOf(db: DB): Counted {
  const memo = new Map<string, ReadonlySet<string>>();
  return (id) => {
    const g = gutterData(db), m = g.measurements.find((x) => x.id === id);
    const keys = memo.get(id) ?? new Set(!m ? [] : linesOfAll(partsOfElements(db, g.elements.filter((x) => x.measurementId === id), m), [], () => "", () => "").map((l) => l.source!.key));
    memo.set(id, keys);
    return keys;
  };
}

/** every sum the client sees, before and after: the main option's total, the others', the lines he may add (one chosen already is in its option's total) */
function sumsMoved(a: EstimateDoc, b: EstimateDoc): Pick<Recounted, "cents" | "others"> {
  const main = mainOption(a).id;
  const others: NonNullable<Recounted["others"]> = [];
  a.options.forEach((o, i) => {
    const o1 = b.options.find((x) => x.id === o.id);
    if (!o1 || o.id === main) return;
    const was = optionTotals(a, o).total, now = optionTotals(b, o1).total;
    if (was !== now) others.push({ kind: "option", name: o.name.trim() || `#${i + 1}`, was, now });
  });
  for (const o of a.options) for (const l of o.lines) {
    const l1 = l.optional && !l.selected ? b.options.find((x) => x.id === o.id)?.lines.find((x) => x.id === l.id) : undefined;
    if (l1 && lineTotal(l) !== lineTotal(l1)) others.push({ kind: "addon", name: l1.name.trim() || "—", was: lineTotal(l), now: lineTotal(l1) });
  }
  return { cents: { was: summarize(a).totalCents, now: summarize(b).totalCents }, ...(others.length ? { others } : {}) };
}

/**
 * By itself nothing is taken on trust (a press may): a cost of a work by the foot, or of a service's line (one of two is to go), nobody can judge yet — its item's history was not read — waits as a
 * typed one does, and one that a read history of a live item does not have is typed. Said as a row with no sum: «the history is known, and not this».
 */
const heldBack = (db: DB, e: Estimate, known: KnownCosts): CostHistoryEntry[] => unjudged(db, e)
  .filter((l) => (isByFoot(l) || isServiceKey(l.source.key)) && (!known.read(l.catalogItemId!) || db.catalog.some((c) => c.id === l.catalogItemId)))
  .map((l) => ({ id: `held:${l.id}`, itemId: l.catalogItemId!, source: "manual", at: "" }));

/** #5555: the client's page as the store will save it — else it would differ from the saved one every time, and the draft be written for nothing */
const withPages = (db: DB, e: Estimate, doc: EstimateDoc): EstimateDoc => estimatePages(db, { id: e.id, customerId: e.customerId, propertyId: e.propertyId, doc });

export function recountDraft(store: EstimateStore, skip: (estimateId: string) => boolean, known: KnownCosts = NOT_READ): Recounted[] {
  const out: Recounted[] = [];
  let db = known.rows.length ? { ...store.db, costHistory: [...known.rows, ...(store.db.costHistory ?? [])] } : store.db;
  const history = db.costHistory ?? [];
  for (const { id } of store.db.estimates) {
    const e = db.estimates.find((x) => x.id === id);
    if (!e || skip(id) || notOurs(e)) continue;
    const ms = toRecount(db, e);
    const unknown = new Set(unjudged(db, e).filter((l) => !known.read(l.catalogItemId!)).map((l) => l.id));
    db = { ...db, costHistory: [...history, ...heldBack(db, e, known)] };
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
    const doc = repricedDoc(db, counted, true);
    if (doc) step.saveEstimate({ id, customerId: e.customerId, propertyId: e.propertyId, title: counted.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
    const made = last as Parameters<EstimateStore["saveEstimate"]>[0] | null;
    if (!made) continue;
    const saved = { ...made, doc: withPages(db, e, keepPrices(e.doc!, made.doc, unknown, db.catalog, countedOf(db))) };
    if (said(saved.doc) === said(e.doc)) continue;
    // switched off meanwhile: nothing is written
    if (ops.some(([key, c]) => store.moduleOp(key, c) == null)) continue;
    store.saveEstimate({ ...saved, auto: true });
    const after = { ...e, doc: saved.doc };
    out.push({ estimateId: id, ...(unsummed(e) || unsummed(after) ? {} : sumsMoved(e.doc!, saved.doc)) });
  }
  return out;
}
