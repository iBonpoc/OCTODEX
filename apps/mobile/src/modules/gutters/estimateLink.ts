/**
 * A measurement and its estimate (docs/specs/33-gutters-estimate.md П23.8, M8b; stub S5g). Pure but `makeEstimate`, which
 * writes through the core's store (ModuleEstimateStore) and the module's own changes (module.op).
 *
 * The estimate of a measurement is the newest of the company's estimates with lines of it (`source.measurementId`).
 * A signed one (the client signed, or both) is never changed: «Открыть смету» — more work is a change order (S8c, stage 4).
 * A declined one is closed: «Смета» makes a new one.
 * The button: no lines of it anywhere → «Смета»; the measurement changed since (status draft) → «Обновить смета»;
 * nothing changed (ready) → «Открыть смету». No lead and no property → «Сделать заявкой» first (an estimate needs a client).
 */
import { computeGutterParts, dec, ENGINE_VERSION, GUTTER_PARTS_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { DocAttachPage } from "@/features/docPages";
import { priceMoved, type ItemMoney } from "@/features/estimate/fromCatalogNow";
import { pagesProblem } from "@/features/docPages";
import type { DB, Estimate, EstimateDoc, Lead } from "@/data/types";
import { trashedEstimateIds } from "@/features/trash";
import { estimateTitle, exemptDoc, namesHidden, newDoc, noPriceMark, ownMark, titleToSave, uid } from "@/features/estimateDoc";
import { companyTax } from "@/features/estimateTax";
import { SECTIONS_MAX, SECTION_TITLE_MAX } from "@octo/estimating-engine";
import { moduleActive, type ModuleEstimateStore } from "../registry";
import { servesTrade, tradeKeyOf } from "../placeTrade";
import { leadEstimatePropertyId } from "@/features/access";
import { docLanguageFor } from "@/data/people";
import type { DocLang } from "@/i18n/translate";
import { asGutterData, gutterData, type GutterData, K, KEY, measurementsFor, ownFields, putMeasurement, putRevision, removeMeasurement, undoAll, withGutterData } from "./data";
import { knownUnitCost, madeUpCost } from "./prices";
import { colourMarks, countsIn, deletedKeys, deletedOf, withLots, isDeleted, KEYS_MAX, keysIn, ofMeasurement, PINS_MAX, pinsIn, sectionIdOf, sectionOf, sourceOf, writtenMarks, type ModuleSection } from "./deletedLines";
import { isOf as isServiceOf, isServiceKey, leaveServices, ownStandsFor, planServices, rememberServices, REMOVAL, serviceName, servicesBehind, type ServicesPlan, type ServiceSay, withoutStorey } from "./removalLine";
import { costOfList, heldByOwn, isHeld, isPut, linesFromParts, linesOfAll, markCosted, resyncAll, keptFree, waitedForChoice, type AutoNamed, type DrawingCount, type HandQty, type Pin, type Recounted, type LineDescribe, type LineSource, type ModuleLine } from "./estimate";
import type { ElementRow, MeasurementRow } from "./canvas/model";
import { drawingOf, drawnNow, rowsNow } from "./canvas/readDrawing";
import { countOfDrawing } from "./drawingCount";
import { toMeasurement } from "./geometry";
import { readRules, toRulesOverride } from "./settings";
import { appendixIdOf } from "./docAppendix";
import { lastWritten } from "./estimateVersion";
import { uuidV5 } from "./uuid5";
import type { CatalogItem, CostHistoryEntry } from "@/data/types";
import { type GuardedUndo, NO_UNDO } from "@/data/undo";
export { countsIn, deletedKeys, ofMeasurement, sectionIdOf } from "./deletedLines";

const SIGNED = new Set<Estimate["status"]>(["awaiting_countersign", "approved"]);

const hasLinesOf = (e: Estimate, measurementId: string) => !!e.doc?.options?.some((o) => o.lines.some((l) => countsIn(l, measurementId)));

/** every estimate with this measurement's lines, whatever its status */
export const estimatesOf = (db: Pick<DB, "estimates">, measurementId: string): Estimate[] => db.estimates.filter((e) => hasLinesOf(e, measurementId));

/** the measurement's estimate: the newest open one with its lines, else the newest signed one; a declined one never */
/** a signed estimate (awaiting countersign or approved) stands on this measurement — it can not be deleted (П24 Б6) */
export const signedOn = (db: Pick<DB, "estimates">, measurementId: string) => db.estimates.some((e) => SIGNED.has(e.status) && hasLinesOf(e, measurementId));

/**
 * #5509 (the founder 26.12: «делается второй замер, делается отдельная смета сразу… Не вместе»): the estimate holds gutters of ANOTHER measurement:
 * its lines, its part of the one removal / haul (`source.removal`), or the lines left in the module's section by a measurement that was deleted
 * (`detachDoc` takes their mark off, not their feet). Any option counts. A section with no line left in it holds nothing.
 */
const holdsAnother = (e: Pick<Estimate, "doc">, measurementId: string): boolean =>
  !!e.doc?.options?.some((o) => {
    const sections = new Set((o.sections ?? []).filter((x) => x.module === KEY && x.id !== sectionIdOf(measurementId)).map((x) => x.id));
    return o.lines.some((l) => {
      const s = sourceOf(l);
      if (s?.module === KEY) return (!!s.measurementId && s.measurementId !== measurementId) || Object.keys(s.removal ?? {}).some((id) => id !== measurementId);
      return !!l.sectionId && sections.has(l.sectionId);
    });
  });

/**
 * #2990 (founder 27.11: «привязал чертёж к лиду… что должно произойти? непонятно»): the estimates the measurement's lead (or its client's
 * address) already has WITHOUT a measurement in them — the card says so («У … уже есть смета EST-0006 · Отправлена»), not «Без сметы».
 * #5509: one with another measurement's lines is that measurement's — nothing to say about it here. Declined ones are left out; the newest
 * number first (the one shown is [0]). #5511: a measurement that has its address — only that address's estimates: a lead of a client with several
 * houses has a draft for one, and the drawing of another never goes into it. One without an address — its lead's.
 * Two leads at one address: a measurement of one never goes into the other's estimate (one with no lead — it may).
 */
export function otherEstimates(db: Pick<DB, "estimates">, m: Pick<MeasurementRow, "id" | "leadId" | "propertyId">): Estimate[] {
  if (!m.leadId && !m.propertyId) return [];
  return db.estimates
    .filter((e) => e.status !== "declined" && !hasLinesOf(e, m.id) && !holdsAnother(e, m.id) && !(m.leadId && e.leadId && e.leadId !== m.leadId) && (m.propertyId ? e.propertyId === m.propertyId || (!e.propertyId && !!m.leadId && e.leadId === m.leadId) : e.leadId === m.leadId))
    .sort((a, b) => (b.number ?? "").localeCompare(a.number ?? "", "en", { numeric: true }));
}

/**
 * Which estimate a measurement's lines go to (#3027, #3047 А, #3048 А; spec 70 §4.2; #5509 — each measurement its own estimate, never asked).
 * 1) the estimate with its lines (`own`) — one that holds several measurements since before #5509 stays so and is updated as before; 2) else the
 * lead's / the address's open DRAFT with no other measurement in it (begun by hand); 3) else such a sent one without an answer (it becomes
 * «Изменена после отправки» — «Отправить изменения», #2637); 4) else a new one. A signed or a declined one is never joined (a signed one gets
 * «Доп. смета», #2728).
 */
export type EstimateTarget = { kind: "own"; estimate: Estimate } | { kind: "join"; estimate: Estimate } | { kind: "new" };
export function estimateTarget(db: Pick<DB, "estimates">, m: Pick<MeasurementRow, "id" | "leadId" | "propertyId">): EstimateTarget {
  const own = estimateOfMeasurement(db, m.id);
  if (own) return { kind: "own", estimate: own };
  const open = otherEstimates(db, m).filter((e) => !SIGNED.has(e.status));
  const pick = open.find((e) => e.status === "draft") ?? open.find((e) => e.status === "sent");
  return pick ? { kind: "join", estimate: pick } : { kind: "new" };
}

/** #4841: the lead that gets its client with this estimate (a new one, for a lead without a client): the screen asks «Тот же клиент / Новый
 *  клиент» first. Null — nothing to ask: an estimate that is there has its client already */
export function leadToAsk(db: Pick<DB, "estimates" | "leads">, m: Pick<MeasurementRow, "id" | "leadId" | "propertyId">): string | null {
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  return lead && !lead.customerId && estimateTarget(db, m).kind === "new" ? lead.id : null;
}

/**
 * #3027 (spec 70 §4.1 А): does the estimate step run BY ITSELF now («Готово» on the canvas, a draft just linked)? Yes for a new
 * estimate, for joining an open one (a sent one too — #3048 А) and for a draft of its own the drawing changed after. A sent or a
 * signed one of its own is never changed by itself: the card's step asks («Перенести изменения» → «Отправить изменения»; «Доп. смета»).
 */
export function autoEstimate(db: Pick<DB, "estimates"> & Partial<Pick<DB, "moduleData" | "company" | "catalog">>, m: Pick<MeasurementRow, "id" | "status" | "leadId" | "propertyId"> | null, hasElements: boolean): boolean {
  const a = estimateAction(db, m, hasElements);
  if (a.kind === "make") return true;
  if (a.kind !== "update") return false;
  return db.estimates.find((e) => e.id === a.estimateId)?.status === "draft";
}

/** the option with the measurement's section (put first once, when its lines first come) and its lines without a section put in it */
function withSection<O extends EstimateDoc["options"][number]>(o: O, measurementId: string, title: string): O {
  if (!o.lines.some((l) => ofMeasurement(l, measurementId))) return o;
  const secs = Array.isArray(o.sections) ? o.sections : [];
  // a saved new version of a sent estimate gives every section a new id (reIdDoc, the lines follow): the measurement's section is the one
  // its lines already stand in — never a second one
  const held = o.lines.find((l) => ofMeasurement(l, measurementId) && !!l.sectionId && secs.some((x) => x?.id === l.sectionId && x.module === KEY))?.sectionId;
  const id = held ?? sectionIdOf(measurementId);
  const has = secs.some((x) => x?.id === id);
  if (!has && secs.length >= SECTIONS_MAX) return o;
  const sections = has ? secs : [{ id, title: title.slice(0, SECTION_TITLE_MAX), kind: "module" as const, module: KEY }, ...secs];
  return { ...o, sections, lines: o.lines.map((l) => (ofMeasurement(l, measurementId) && !l.sectionId ? { ...l, sectionId: id } : l)) };
}

export function estimateOfMeasurement(db: Pick<DB, "estimates">, measurementId: string): Estimate | undefined {
  const mine = db.estimates.filter((e) => e.status !== "declined" && hasLinesOf(e, measurementId));
  const open = mine.filter((e) => !SIGNED.has(e.status));
  return lastWritten(open.length ? open : mine, measurementId);
}

/**
 * #4435 (DS §12.2а): the measurements this estimate has lines of — the drawings «Чертёж» of the estimate's row opens. Only those
 * still on the phone (a deleted one is gone: no cell, п.3); the newest first (the menu's first row, п.4).
 */
export function measurementsOfEstimate(data: unknown, e: Pick<Estimate, "doc">): MeasurementRow[] {
  const g = gutterData({ moduleData: { [KEY]: data } });
  const ids = new Set(measurementIdsOf(e));
  return g.measurements.filter((m) => ids.has(m.id)).sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

/** the ids of the measurements the estimate has lines of (`ModuleDef.estimateThings`); those only its one removal counts — too */
export const measurementIdsOf = (e: Pick<Estimate, "doc">): string[] => [
  ...new Set((e.doc?.options ?? []).flatMap((o) => o.lines.map((l) => sourceOf(l)).filter((s) => s?.module === KEY && typeof s.measurementId === "string").flatMap((s) => [s!.measurementId!, ...Object.keys(s!.removal ?? {})]))),
];

/**
 * #5509: whose drawings a JOB is made by — the measurements of ITS estimate (of the option the client signed), never the newest of the address:
 * two measurements of one house are two estimates and two jobs. `null` — the estimate says nothing of it (none, or no line of a measurement).
 * A measurement that is not on this phone is left out: nothing is offered rather than another one's drawing.
 */
export function measurementsOfJob(data: unknown, e: (Pick<Estimate, "doc"> & Partial<Pick<Estimate, "approval">>) | undefined): MeasurementRow[] | null {
  if (!e?.doc) return null;
  const signed = e.doc.options.filter((o) => o.id === e.approval?.optionId);
  const of = { doc: signed.length ? { ...e.doc, options: signed } : e.doc };
  return measurementIdsOf(of).length ? measurementsOfEstimate(data, of) : null;
}

/**
 * C5b (spec 33 П23.11): the measurements this estimate was made of that changed after it — the measurement is a draft
 * again (a real edit of the drawing, П23.8а №7) and this estimate is still its estimate (a newer one took over → not this
 * one's business). Only something drawn: an emptied drawing makes no lines.
 */
export function staleMeasurements(db: Pick<DB, "estimates" | "moduleData">, e: Estimate): MeasurementRow[] {
  const g = gutterData(db);
  return g.measurements.filter(
    (m) => (m.status === "draft" || answeredSince(db, e, m.id)) && hasLinesOf(e, m.id) && g.elements.some((x) => x.measurementId === m.id && x.kind === "run") && estimateOfMeasurement(db, m.id)?.id === e.id,
  );
}

/**
 * #5314 (fifth review №4): the estimate still has lines that wait for a choice, and the drawing waits for none — the answer came another way
 * (a conflict of versions took the measurement's «ready» from the server with the answered drawing). The estimate is behind its drawing
 * whatever the measurement's status says: «Обновить». A signed estimate is never changed (its order is counted from the drawing itself).
 */
export function answeredSince(db: Partial<Pick<DB, "moduleData">>, e: Pick<Estimate, "doc" | "status"> | undefined, measurementId: string): boolean {
  if (!e || SIGNED.has(e.status) || !("moduleData" in db)) return false;
  const waits = (e.doc?.options ?? []).some((o) => o.lines.some((l) => ofMeasurement(l, measurementId) && !sourceOf(l)?.gone && waitedForChoice(l)));
  if (!waits) return false;
  const d = countOfDrawing(drawingOf(gutterData(db), measurementId), undefined);
  return d.runs.length > 0 && d.open.length === 0;
}

/** `was` is an older parts rule than `now` (GUTTER_PARTS_VERSION, not the core's ENGINE_VERSION: a core change must not mark every estimate) (dotted numbers: 0.1.3 < 0.1.10 < 0.2.0); none or unreadable — not older (an old line has no version: nobody knows, nothing is said) */
export function engineOlder(was: unknown, now: string = GUTTER_PARTS_VERSION): boolean {
  if (typeof was !== "string" || !/^\d+(\.\d+)*$/.test(was)) return false;
  const a = was.split(".").map(Number), b = now.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

const sum = (a: string, b: string) => {
  try {
    return dec(a).add(dec(b)).toString();
  } catch {
    return a;
  }
};

/** what the module wrote, key → quantity (П23.1 `source`), of one option's lines of this measurement; lines kept by hand («gone») are not the module's */
function writtenQty(lines: readonly { source?: unknown }[], measurementId: string): Map<string, string> {
  const out = new Map<string, string>();
  const plain = new Set<string>();
  for (const l of lines) {
    const s = sourceOf(l);
    // #5457: the option's one removal is of every measurement that takes something off
    if (s && !s.gone && typeof s.key === "string" && !ofMeasurement(l, measurementId) && countsIn(l, measurementId)) {
      out.set(s.key, String(s.qty));
      // (its own one a person switched off is not a second)
      plain.add(s.key);
    }
    if (!ofMeasurement(l, measurementId) || !s || s.gone || typeof s.key !== "string") continue;
    // #5314: a part may stand in several lines (the gutters of a line that waited, the rest of the part): together they are what was written;
    // a second line of the same is a person's copy, never counted
    const held = Array.isArray(s.els) && s.els.length > 0;
    if (!held && plain.has(s.key)) continue;
    if (!held) plain.add(s.key);
    const was = out.get(s.key);
    out.set(s.key, was === undefined ? String(s.qty) : sum(was, String(s.qty)));
  }
  return out;
}

/**
 * The measurement's lines as «Обновить» would write them now, key → quantity (#1776): its drawing, the company's rules,
 * the same `linesFromParts` («как будет»; prices are not part of it — a price change is not the engine's).
 */
export function linesNowOf(db: Partial<Pick<DB, "moduleData" | "company" | "catalog">>, measurementId: string): Map<string, string> {
  const g = gutterData(db);
  const all = g.elements;
  const settings = db.company?.modules?.gutters?.settings;
  // the list of measurements asks this for every old draft on every render: one count per drawing and settings (review of #1776)
  let memo = nowMemo.get(all);
  if (!memo || memo.settings !== settings || memo.catalog !== db.catalog || memo.ms !== g.measurements) nowMemo.set(all, (memo = { settings, catalog: db.catalog, ms: g.measurements, byM: new Map() }));
  const hit = memo.byM.get(measurementId);
  if (hit) return hit;
  const d = drawingOf(g, measurementId);
  // #5470: a work that is a line only with a price of its own needs the price list; not at hand — every part is counted
  const count = db.catalog ? linesFromParts : linesOfAll;
  const out = d.runs.length
    ? writtenQty(count(computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), toRulesOverride(settings)).parts, db.catalog ?? [], () => "", () => "", undefined, measurementId), measurementId)
    : new Map<string, string>();
  memo.byM.set(measurementId, out);
  return out;
}
const nowMemo = new WeakMap<readonly ElementRow[], { settings: unknown; catalog: unknown; ms: unknown; byM: Map<string, Map<string, string>> }>();

/**
 * #537 (founder 18.12, answer А: «Обновить цены. Да, надо делать»): the price list changed, the drawing did not — a DRAFT estimate of
 * the measurement keeps the old prices until someone presses «Обновить цены». What the module would write now for each part of the
 * measurement, key → the line (its price, cost, item and the «нет цены» / sample marks): its drawing, the company's rules, the price
 * list of now. An emptied drawing — none.
 */
export function pricesNowOf(db: Partial<Pick<DB, "moduleData" | "company" | "catalog">>, measurementId: string): Map<string, ModuleLine & { source: LineSource }> {
  const g = gutterData(db);
  const all = g.elements;
  const settings = db.company?.modules?.gutters?.settings;
  const catalog = db.catalog ?? [];
  // the estimate's screen asks this on every render (three places): one count per drawing, rules and price list (code review #537 №4)
  let memo = pricesMemo.get(all);
  if (!memo || memo.settings !== settings || memo.catalog !== catalog || memo.ms !== g.measurements) pricesMemo.set(all, (memo = { settings, catalog, ms: g.measurements, byM: new Map() }));
  const hit = memo.byM.get(measurementId);
  if (hit) return hit;
  const d = drawingOf(g, measurementId);
  let out = new Map<string, ModuleLine & { source: LineSource }>();
  if (d.runs.length) {
    const parts = computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), toRulesOverride(settings)).parts;
    const lines = linesFromParts(parts, catalog, () => "", () => "", undefined, measurementId);
    out = new Map(lines.filter((l): l is ModuleLine & { source: LineSource } => !!l.source && typeof l.source.key === "string").map((l) => [l.source.key, l]));
  }
  memo.byM.set(measurementId, out);
  return out;
}
const pricesMemo = new WeakMap<readonly ElementRow[], { settings: unknown; ms: unknown; catalog: readonly CatalogItem[]; byM: Map<string, Map<string, ModuleLine & { source: LineSource }>> }>();

/** a line of the module the price list would price otherwise now: the module's own price (nobody typed one), a part still in the
 *  measurement (not «gone»), a price now that is another */
function repricedLine(l: EstimateDoc["options"][number]["lines"][number], now: Map<string, ModuleLine & { source: LineSource }>, catalog: readonly CatalogItem[] = [], history: readonly CostHistoryEntry[] = [], /** #5461: a cost alone that moved is a change too (the price typed in the list by hand) — the recount by itself; "open" — the estimate is open, its item has just changed (#5569) */ costToo: boolean | "open" = false): EstimateDoc["options"][number]["lines"][number] | null {
  const s = sourceOf(l);
  if (!s || s.module !== KEY || s.gone || typeof s.key !== "string") return null;
  // #5590: an expense in the place of a line that waited for a choice waits for nothing
  if (isPut(l) && s.open) return { ...l, source: (({ open: _o, ...x }) => x)(s as LineSource) } as typeof l;
  if (isHeld(l)) return null;
  const n = now.get(s.key);
  if (!n) return null;
  // #5314: what the price waits for is the list's too (a colour priced apart yesterday, one price for every colour today): the mark and the
  // price always say the same — an open line has no price of the list, a priced one waits for nothing
  const { noPrice: _np, testPrice: _tp, variant: _v, free: _f, open: was, ...src } = s as LineSource;
  const waits = n.source.open?.length ? { open: n.source.open } : {};
  const moved = (was ?? []).join() !== (n.source.open ?? []).join();
  // a price typed by hand stays; only what it waits for is said anew
  const costMoved = () => costToo && n.unitCostCents !== undefined && n.unitCostCents !== l.unitCostCents && costOfList(l as unknown as ModuleLine, n, catalog, history);
  if (l.unitPriceCents !== s.priceCents || (s as LineSource).by?.p === l.unitPriceCents) {
    // #5569: …and a cost it has none of (of the same item: the line keeps its item with its price). One of the list's follows the list only while the
    // person is in the estimate: the recount by itself leaves a line of a hand price as it was saved
    const cost = n.catalogItemId === l.catalogItemId && (costToo === "open" || l.unitCostCents === undefined) && costMoved();
    if (!moved && !cost) return null;
    const kept = { ...l, ...(moved ? { source: { ...(({ open: _o, ...x }) => x)(s as LineSource), ...waits } } : {}), ...(cost ? { unitCostCents: n.unitCostCents } : {}) } as typeof l;
    if (cost) markCosted(kept as unknown as ModuleLine, true);
    return kept;
  }
  if (n.unitPriceCents === l.unitPriceCents && !moved && !costMoved()) return null;
  // the item's colour goes with its item (code review #537 №1: a per-colour item merged into one — the supplier order reads `variant`)
  const out = {
    ...l,
    unitPriceCents: n.unitPriceCents,
    source: { ...src, ...waits, priceCents: n.source.priceCents, ...(n.source.variant ? { variant: n.source.variant } : {}), ...(n.source.noPrice ? { noPrice: true as const } : {}), ...(n.source.testPrice ? { testPrice: true as const } : {}) },
  } as typeof l;
  // the cost the list gives now; none given (who does not see costs gets the list without them — review №3) — the line keeps its own; so it does
  // one a person typed (#5461)
  if (n.unitCostCents !== undefined && costOfList(l as unknown as ModuleLine, n, catalog, history)) {
    out.unitCostCents = n.unitCostCents;
    markCosted(out as unknown as ModuleLine, true);
  }
  if (n.catalogItemId) out.catalogItemId = n.catalogItemId;
  else delete out.catalogItemId;
  // #5571: hidden at $0 — stays so, with nothing to say when only the price is another. Its item changed by the person who has the estimate open: the line
  // takes the price, and the screen says it is shown
  const free = costToo === "open" ? out : keptFree(out);
  return free !== out && JSON.stringify(ordered(free)) === JSON.stringify(ordered(l)) ? null : free;
}

/**
 * #5569: the line's item changed while its estimate is open (`was` — before): the price and the cost of the list of now, the way of the recount (`repricedLine`).
 * A price never turns into none by itself (as `keepPrices`). Where the item's price is as it was (the person only looked) or the list prices the line no more — the part is gone from the measurement, held at the
 * price of version 18, of another item now — the cost alone, of the line's own item in its own unit.
 */
export function catalogLine(db: DB, l: CustomLine, was: ItemMoney): CustomLine | null {
  const s = sourceOf(l), it = (db.catalog ?? []).find((c) => c.id === l.catalogItemId);
  if (!s || s.module !== KEY || typeof s.key !== "string" || !it) return null;
  const history: CostHistoryEntry[] = [{ id: "was", itemId: was.id, costCents: was.costCents, vendorTaxBps: was.vendorTaxBps ?? 0, source: "was", at: "" }, ...(db.costHistory ?? [])];
  const priced = !s.gone && !isHeld(l) && typeof s.measurementId === "string" ? pricesNowOf(db, s.measurementId) : undefined;
  const now = priced?.get(s.key), n = now?.catalogItemId === it.id ? now : undefined;
  if (n && priceMoved(was, it) && !(l.unitPriceCents > 0 && n.unitPriceCents <= 0)) return repricedLine(l, priced!, db.catalog, history, "open");
  // a material that is another part than the line (a strap of the coil on its band) costs otherwise
  const other = it.kind === "material" && !!it.attributes?.part && !s.key.split("|").includes(`part=${it.attributes.part}`);
  const cost = n ? n.unitCostCents : l.unit === it.unit && !other ? knownUnitCost(it) : undefined;
  if (cost === undefined || cost === l.unitCostCents || !costOfList(l as unknown as ModuleLine, { ...(l as unknown as ModuleLine), unitCostCents: cost }, db.catalog, history)) return null;
  const out = { ...l, unitCostCents: cost } as CustomLine;
  markCosted(out as unknown as ModuleLine, true);
  return out;
}

/** the measurements of a draft whose drawing is as estimated (a changed one says «Замер изменился» — its «Обновить» takes the new
 *  prices too; an older engine says its own word), with the price lists of now */
function priceable(db: Pick<DB, "estimates" | "moduleData"> & Partial<Pick<DB, "company" | "catalog">>, e: Estimate) {
  if (e.status !== "draft" || !e.doc) return [];
  return measurementsOfEstimate(db.moduleData?.[KEY], e)
    .filter((m) => m.status === "ready" && estimateOfMeasurement(db, m.id)?.id === e.id && !engineChangedFor(e, m.id, GUTTER_PARTS_VERSION, db))
    .map((m) => ({ id: m.id, now: pricesNowOf(db, m.id) }));
}

/** #537: how many lines of a DRAFT the price list prices otherwise now (0 — nothing to say) */
export function stalePriceCount(db: Pick<DB, "estimates" | "moduleData"> & Partial<Pick<DB, "company" | "catalog">>, e: Estimate): number {
  const ms = priceable(db, e);
  if (!ms.length) return 0;
  return (e.doc?.options ?? []).reduce((n, o) => n + o.lines.filter((l) => ms.some((m) => ofMeasurement(l, m.id) && repricedLine(l, m.now))).length, 0);
}

/** #537: the draft's document with the price list's prices of now on the module's lines nobody priced by hand; quantities, names,
 *  hand prices, own lines, deleted lines (#536) and the lines of a changed drawing stay as they are */
export function repricedDoc(db: Pick<DB, "estimates" | "moduleData"> & Partial<Pick<DB, "company" | "catalog" | "costHistory">>, e: Estimate, costToo = false): EstimateDoc | null {
  const ms = priceable(db, e);
  if (!ms.length || !e.doc) return null;
  let changed = false;
  const options = e.doc.options.map((o) => ({
    ...o,
    lines: o.lines.map((l) => {
      const m = ms.find((x) => ofMeasurement(l, x.id));
      const r = m ? repricedLine(l, m.now, db.catalog ?? [], db.costHistory ?? [], costToo) : null;
      if (!r) return l;
      changed = true;
      // #5146: the price moved, the item is still a sample — an older build's made-up cost does not stay beside the new price
      if (madeUpCost(db.catalog ?? [], r)) delete r.unitCostCents;
      return r;
    }),
  }));
  return changed ? { ...e.doc, options } : null;
}

/** #537: «Обновить цены» of the estimate's note — read at the press (the store of now, not the render's): the draft repriced and saved,
 *  its «Вернуть»; nothing to change (repriced meanwhile, sent meanwhile) — said, nothing written */
export const repriceRun = (estimateId: string) => (store: ModuleEstimateStore & { role?: string }): { saidKey: "mod.gutters.est.pricesDone"; undo: GuardedUndo } | { refusedKey: "mod.gutters.est.pricesNone" | "mod.gutters.est.pricesTech" } => {
  // the tech sets no prices (EstimateCard «нет цены»: the office's; code review #537 №3) — nothing written
  if (store.role === "tech") return { refusedKey: "mod.gutters.est.pricesTech" };
  const e = store.db.estimates.find((x) => x.id === estimateId);
  const doc = e ? repricedDoc(store.db, e) : null;
  if (!e || !doc) return { refusedKey: "mod.gutters.est.pricesNone" };
  const undo = store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
  return { saidKey: "mod.gutters.est.pricesDone", undo };
};

const sameQty = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([k, q]) => b.has(k) && Number(b.get(k)) === Number(q));

/** the value with every object's keys in one order: the server's jsonb gives them back in its own */
export const ordered = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(ordered) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, ordered(x)])) : v;
/**
 * #5461: what the parts are counted by — the version of the parts rule and the company's settings that change the count (`toRulesOverride`, the
 * corner's method), as a short mark. The measurement's section of the estimate keeps the mark its lines were written with: another one
 * now is a changed setting. Colours, stars, the format of lengths and prices are not in it.
 */
export function rulesMark(settings: unknown, version: string = GUTTER_PARTS_VERSION): string {
  const t = JSON.stringify(ordered({ corner: readRules(settings).corner, rules: toRulesOverride(settings) }));
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return `${version}|${(h >>> 0).toString(36)}`;
}
/** the document with the mark of now in every option that has the measurement's lines (no section of it — nothing to keep it in) */
export function withRulesMark(doc: EstimateDoc, measurementId: string, mark: string): EstimateDoc {
  return {
    ...doc,
    options: doc.options.map((o) => {
      const x = o.lines.some((l) => ofMeasurement(l, measurementId)) ? sectionOf(o, measurementId) : undefined;
      return x && Array.isArray(o.sections) ? { ...o, sections: (o.sections as ModuleSection[]).map((s) => (s === x ? { ...s, rules: mark } : s)) } : o;
    }),
  };
}
/** the option's lines of this measurement were written by an older parts rule, or (#5461) by the same one with other settings. The mark of now —
 *  neither, whatever a line kept by hand says; lines of a NEWER rule than this build's are never this build's to count again */
function writtenOtherwise(o: EstimateDoc["options"][number], measurementId: string, now: string, mark: string | undefined): boolean {
  const mine = o.lines.filter((l) => ofMeasurement(l, measurementId));
  if (!mine.length) return false;
  const had = sectionOf(o, measurementId)?.rules;
  // the lines first: an older app on another phone writes its own over ours and carries the mark along as it was
  if (mine.some((l) => engineOlder(sourceOf(l)?.engineVersion, now))) return true;
  return !!mark && had !== mark && typeof had === "string" && had.split("|")[0] === now && mine.some((l) => sourceOf(l)?.engineVersion === now);
}

/**
 * #5470 (review): «Gutter fabrication on site» is a line only with a price of the company's own (`pricedWork`) — a price typed after the draft was made
 * gives it a line «Обновить» would write, though the engine is the same. A line the person deleted is not asked for again (no memory of the section —
 * not known, nothing said).
 */
function workPricedSince(e: Estimate, measurementId: string, db?: Partial<Pick<DB, "moduleData" | "company" | "catalog">>): boolean {
  if (!db?.catalog || !("moduleData" in db)) return false;
  const opts = (e.doc?.options ?? []).filter((o) => o.lines.some((l) => ofMeasurement(l, measurementId)) && sectionOf(o, measurementId));
  if (!opts.length) return false;
  const key = [...linesNowOf(db, measurementId).keys()].find((k) => k.split("|").includes("work=fabricate"));
  const line = key ? pricesNowOf(db, measurementId).get(key) : undefined;
  // the person put the work in from the price list themselves: «Обновить» writes no second one, so it is not asked for
  return !!key && opts.some((o) => !(line && heldByOwn(o.lines as ModuleLine[], db.catalog!)(line)) && !keysIn(o.lines, measurementId).has(key) && !isDeleted(deletedOf(o, measurementId).keys, key));
}

/** #5457: the count is the same, but the option's lines of the one removal and the one haul are not as «Обновить» would leave them (`servicesBehind`) */
function servicesSince(e: Estimate, measurementId: string, db?: Partial<Pick<DB, "moduleData" | "company" | "catalog" | "costHistory">>): boolean {
  if (!db?.catalog || !("moduleData" in db)) return false;
  const opts = (e.doc?.options ?? []).filter((o) => o.lines.some((l) => ofMeasurement(l, measurementId)));
  return !!opts.length && opts.some((o) => servicesBehind(o, measurementId, linesNowOf(db, measurementId).keys(), db.catalog!, db.costHistory));
}

/**
 * «Расчёт изменился — обновите» (#1165): the measurement's lines in this estimate were computed by an older engine AND
 * «Обновить» would change them now (#1776, director №13 16.11: a rule that changes nothing here says nothing — a corrugated
 * downspout, a round one, elbows set by hand). Only a DRAFT is told: a sent estimate stays as it went to the client, a
 * signed one is never changed. An emptied drawing says nothing («Обновить» makes no lines of it, as `staleMeasurements`).
 * Without the module's data (`db` without `moduleData`) the drawing can not be read: an older engine alone says it (a draft).
 * #5461: the same when the owner changed a setting the count depends on; a part a person deleted is not a change (it never comes back).
 */
export function engineChangedFor(e: Estimate | undefined, measurementId: string, now: string = GUTTER_PARTS_VERSION, db?: Partial<Pick<DB, "moduleData" | "company" | "catalog" | "costHistory">>): boolean {
  if (!e || e.status !== "draft") return false;
  const mark = db && "moduleData" in db ? rulesMark(db.company?.modules?.gutters?.settings, now) : undefined;
  const opts = (e.doc?.options ?? []).filter((o) => writtenOtherwise(o, measurementId, now, mark));
  if (!opts.length) return workPricedSince(e, measurementId, db) || servicesSince(e, measurementId, db);
  if (!db || !("moduleData" in db)) return true;
  if (!gutterData(db).elements.some((x) => x.measurementId === measurementId && x.kind === "run")) return false;
  const willBe = linesNowOf(db, measurementId);
  // the parts a person deleted (#5461), a service their own line stands for (#5457): «Обновить» writes none
  const but = (o: (typeof opts)[number]) => { const gone = deletedKeys(o, measurementId); return new Map([...willBe].filter(([k]) => !isDeleted(gone, k) && !ownStandsFor(o, k, db.catalog ?? []))); };
  return servicesSince(e, measurementId, db) || opts.some((o) => !sameQty(writtenQty(o.lines, measurementId), but(o)));
}

/**
 * #1165: the measurements of this estimate whose lines «Обновить» would change because the engine's rule changed since
 * (`engineChangedFor`) — the estimate is still theirs (no newer one took over). A hint «расчёт изменился — обновите», on a
 * draft only.
 */
export function engineStaleMeasurements(db: Pick<DB, "estimates" | "moduleData"> & Partial<Pick<DB, "company" | "catalog" | "costHistory">>, e: Estimate, now: string = GUTTER_PARTS_VERSION): MeasurementRow[] {
  return gutterData(db).measurements.filter((m) => hasLinesOf(e, m.id) && estimateOfMeasurement(db, m.id)?.id === e.id && engineChangedFor(e, m.id, now, db));
}

/** the client's language for the lines of a measurement's estimate (rule 7): the lead's, else the property's client's */
export function clientLangOf(db: DB, m: Pick<MeasurementRow, "leadId" | "propertyId">): DocLang {
  const prop = m.propertyId ? db.properties.find((p) => p.id === m.propertyId) : undefined;
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  return docLanguageFor(db, { ...(lead ? { leadId: lead.id } : {}), ...(prop ? { customerId: prop.customerId } : {}) });
}

export type EstimateAction =
  | { kind: "none" }
  | { kind: "needLead" }
  | { kind: "make" }
  | { kind: "update"; estimateId: string }
  | { kind: "open"; estimateId: string; signed?: true };

/**
 * #5314: a choice made from the estimate («Выбрать») counts a DRAFT again at once. A sent one is what the client has in hand: it is never turned
 * into a draft by itself — its own way («Замер изменился» → «Обновить», asked) makes the new version; a signed one is never changed.
 */
export function recountsNow(db: Pick<DB, "estimates">, measurementId: string): boolean {
  return estimateOfMeasurement(db, measurementId)?.status === "draft";
}

/** what the estimate button does for a measurement now */
export function estimateAction(db: Pick<DB, "estimates"> & Partial<Pick<DB, "moduleData" | "company" | "catalog">>, m: Pick<MeasurementRow, "id" | "status" | "leadId" | "propertyId"> | null, hasElements: boolean): EstimateAction {
  if (!m || !hasElements) return { kind: "none" };
  const e = estimateOfMeasurement(db, m.id);
  if (e && SIGNED.has(e.status)) return { kind: "open", estimateId: e.id, signed: true };
  // an estimate the engine computed in an older version is updated too, though the drawing is as it was (#1165)
  if (e) return m.status === "ready" && !engineChangedFor(e, m.id, GUTTER_PARTS_VERSION, db) && !answeredSince(db, e, m.id) ? { kind: "open", estimateId: e.id } : { kind: "update", estimateId: e.id };
  if (!m.leadId && !m.propertyId) return { kind: "needLead" };
  return { kind: "make" };
}

/**
 * The document with the measurement's new lines: a new one (one option) when there is none; else every option with
 * lines of this measurement gets «Обновить» (resyncLines: hand changes and own lines stay); an option without them is
 * left alone. Lines of another measurement in the same option are never touched and never hold back this one's
 * (review M8b №5). A line someone deleted does not come back (#536, spec П23.8б); all the measurement's lines deleted
 * from the estimate — as before #536 (the first option gets them again).
 */
export function docWithLines(prev: EstimateDoc | undefined, next: readonly ModuleLine[], measurementId: string, fresh: () => EstimateDoc, catalog: readonly CatalogItem[] = [], section?: string, onRecounted?: (r: Recounted[]) => void, drawing?: DrawingCount, say?: ServiceSay, history: readonly CostHistoryEntry[] = []): EstimateDoc {
  const sec = (d: EstimateDoc): EstimateDoc => ({ ...d, options: d.options.map((o) => {
    const x = withKeys(section ? withSection(o, measurementId, section) : o, measurementId, memo.get(o.id), drawing?.colours);
    const plan = plans.get(o.id);
    return plan ? rememberServices(x, { id: measurementId, plan }) : x;
  }) });
  const plans = new Map<string, Pick<ServicesPlan<EstimateDoc["options"][number]>, "said">>();
  const memo = new Map<string, Memo>();
  const other = (l: ModuleLine) => sourceOf(l)?.module === KEY && !ofMeasurement(l, measurementId);
  const sync = <O extends EstimateDoc["options"][number]>(o0: O): O => {
    // #5457: one removal of the old system and one haul for the option, whatever measurements it has
    const removal = planServices(withLots(o0, measurementId), measurementId, next, catalog, say, history);
    plans.set(o0.id, removal);
    const o = removal.option;
    const gone = deletedOf(o, measurementId, o0);
    for (const k of gone.keys) if (isServiceKey(k) && ![...removal.said].some(([v, x]) => x.deleted && k.split("|").includes(`work=${v.work}`))) gone.keys.delete(k);
    const r = resyncAll(o.lines as ModuleLine[], removal.next, (l) => other(l) || removal.other(l), catalog, gone, drawing, history);
    memo.set(o.id, { keys: new Set([...gone.keys, ...r.dropped]), gone: r.gone, hq: r.hq });
    if (r.recounted.length) onRecounted?.(r.recounted);
    return removal.after({ ...o, lines: r.lines as typeof o.lines });
  };
  if (!prev) {
    const d = fresh();
    return sec({ ...d, options: d.options.map((o, i) => (i === 0 ? sync(o) : o)) });
  }
  const touched = prev.options.some((o) => o.lines.some((l) => countsIn(l, measurementId)));
  return sec({
    ...prev,
    options: prev.options.map((o, i) => {
      const mine = o.lines.some((l) => countsIn(l, measurementId));
      // no option has lines of it (they were all removed by hand): the first option gets them again
      if (!mine && (touched || i > 0)) return o;
      return sync(o);
    }),
  });
}
interface Memo { keys: Set<string>; gone: Pin[]; hq: HandQty[] }

/** the module's section of the measurement remembers what the module wrote now and what a person deleted (#536; #5314 — of the lines that
 *  waited for a choice too, with their hand quantities) */
function withKeys<O extends EstimateDoc["options"][number]>(o: O, measurementId: string, m: Memo | undefined, /** of the drawing now (#5624) */ now?: DrawingCount["colours"]): O {
  // an option «Обновить» did not look at keeps what it remembers
  const x = m ? sectionOf(o, measurementId) : undefined;
  if (!m || !x || !Array.isArray(o.sections)) return o;
  const keys = [...new Set([...keysIn(o.lines, measurementId, true), ...m.keys])].slice(0, KEYS_MAX);
  const pins = [...pinsIn(o.lines, measurementId), ...m.gone].slice(0, PINS_MAX);
  const hq = m.hq.slice(0, PINS_MAX);
  return { ...o, sections: (o.sections as ModuleSection[]).map((s) => {
    if (s !== x) return s;
    const { pins: _p, hq: _h, w: _w, colours: _c, cw: _m, ...rest } = s as ModuleSection & { openQty?: unknown; w?: unknown };
    delete rest.openQty;
    // the marks only beside the memory they guard (an estimate with nothing that waited keeps none)
    const colours = now && Object.keys(now).length ? { colours: now, cw: colourMarks(o.lines, measurementId) } : {};
    return { ...rest, keys, ...colours, ...(pins.length ? { pins, w: writtenMarks(o.lines, measurementId) } : {}), ...(hq.length ? { hq } : {}) };
  }) };
}

/** the measurement's drawing as the estimate's attached page (spec 33 П24.7, S6g; #705): this measurement's page is
 *  put in (or replaced), other pages stay; a page the server would refuse is left out — the estimate itself goes */
export const pageIdOf = (measurementId: string) => `${KEY}:${measurementId}`;
export function withMeasurementPage(doc: EstimateDoc, measurementId: string, page: DocAttachPage | undefined): EstimateDoc {
  return withPageId(doc, pageIdOf(measurementId), page);
}
/** #4338: the same for any page of the module by its id — the «Materials» appendix (docAppendix.ts) is one; none — the page is taken out */
export function withPageId(doc: EstimateDoc, id: string, page: DocAttachPage | undefined): EstimateDoc {
  const pages = Array.isArray(doc.pages) ? doc.pages : [], others = pages.filter((p) => p?.id !== id);
  // in its place: counted again, the pages keep their order (#5457: a recount by itself wrote the draft once more for nothing)
  const at = pages.findIndex((p) => p?.id === id);
  const next = page ? (at < 0 ? [...others, { ...page, id }] : pages.flatMap((p, i) => (i === at ? [{ ...page, id }] : p?.id === id ? [] : [p]))) : others;
  if (page && pagesProblem(next) !== null) return others.length ? { ...doc, pages: others } : withoutPages(doc);
  return next.length ? { ...doc, pages: next } : withoutPages(doc);
}
const withoutPages = (doc: EstimateDoc): EstimateDoc => {
  const { pages: _p, ...rest } = doc;
  return rest;
};

/** what «Смета» / «Обновить смету» needs from the canvas */
export interface MakeInput {
  m: MeasurementRow;
  elements: readonly ElementRow[];
  parts: readonly PartQty[];
  catalog: readonly CatalogItem[];
  /** a part's name in the CLIENT's language (rule 7) — for a part with no item in the price list */
  name: (p: PartQty) => string;
  /** #4495: a line's description in the CLIENT's language (the end caps' sides, the downspout's sticks); none — the lines have none */
  describe?: LineDescribe;
  /** #4468 (rule 7): the item's name is the one the module gave it (in any language) — the line takes `name` (the client's), not the item's */
  autoNamed?: AutoNamed;
  /** the estimate's title when it has no lines to name it */
  fallbackTitle: string;
  /** #4374: the title of a NEW estimate — «Gutters — address» (the job's address, else its name); none — named by its lines. An existing estimate keeps its own */
  title?: string;
  /** the clock (tests) */
  now?: () => string;
  /** #3027: the title of the measurement's section in the estimate, in the CLIENT's language («Gutters · по замеру 11/26») */
  section?: string;
  /** the drawing as the client sees it (the sheet, #739) — in the CLIENT's language, no prices; none — the estimate's
   *  page of this measurement is left as it is */
  page?: DocAttachPage;
  /** #4338: the «Materials» appendix of this measurement (docAppendix.ts) in the CLIENT's language — a page: put in (or replaced); `null`:
   *  the setting is off or there is nothing to say — an older one is taken out; none — left as it is */
  appendix?: DocAttachPage | null;
  /** who presses (review K1 #3186 №1): a tech changes only his own draft (the server's app.can_edit_estimate); none — the office */
  who?: { role: import("@/data/types").Role; me?: string };
  /** #5461: the draft is counted again by itself: a measurement that is ready stays as it is — nothing of it is written (another phone may be
   *  drawing it at this very moment) */
  byItself?: true;
  /** #4841: «Тот же клиент» / «Новый клиент» — asked by the screen before (`leadToAsk`) */
  answer?: import("@/features/leads").LeadClientAnswer;
}

export type MakeResult =
  | { ok: true; estimateId: string; undo: GuardedUndo; updated: boolean; /** #3027: put into the lead's / the address's open estimate */ joined?: true; /** #5314: hand quantities that gave way to the drawing's */ recounted?: Recounted[] }
  /** off: the module is not active (О2); signed: never changed; noClient: no lead or property this person can make an estimate for */
  | { ok: false; reason: "off" | "signed" | "noClient" | "notHere" };

/** the namespace of the estimate ids made from a measurement (spec 70 §5, §8) — fixed, never change it */
const ESTIMATE_NS = "3b8e6f2a-9c41-5d07-8e3a-2f6b0c9d4a17";

/**
 * The id of a NEW estimate made from this measurement (spec 70 §5 «Две сметы — два телефона, двойное „Готово“»): not random —
 * from the company, the measurement and how many estimates already carry its lines (a declined one makes the next a new id).
 * Two phones that both press «Готово» offline make the same id: the server keeps one estimate (its insert leaves an existing
 * row as it is, cloud/ops saveEstimate), the second save is a new version of it — never a second estimate for the job.
 * #5509: never the id of an estimate that is here: one made of this measurement and left by its lines (a person deleted them, another
 * measurement or his own lines stay in it) keeps its id — the next free one is taken, the same on both phones. #5513: nor of one in «Корзина» — the
 * server keeps its row: a save under that id goes nowhere, and «Вернуть» would bring the old one in the new one's place.
 */
export function newEstimateId(db: Pick<DB, "company" | "estimates" | "trash" | "trashedEstimates">, measurementId: string): string {
  const made = db.estimates.filter((e) => e.doc?.options?.some((o) => o.lines.some((l) => ofMeasurement(l, measurementId)))).length;
  const taken = new Set([...db.estimates.map((e) => e.id), ...trashedEstimateIds(db)]);
  for (let n = made; ; n++) {
    const id = uuidV5(ESTIMATE_NS, `${db.company?.id ?? ""}:gutters:estimate:${measurementId}:${n}`);
    if (!taken.has(id)) return id;
  }
}

/**
 * #5509: a second estimate of the same address is not a twin of the first: «Gutters (2) — 12 Oak St» (before the address: a
 * phone's row cuts the end). The number tells them apart too, but it
 * comes from the server — offline both rows would say the same. A declined one's title is free again.
 */
function freeTitle(db: Pick<DB, "estimates">, title: string, at: { customerId: string; propertyId: string }): string {
  const taken = new Set(db.estimates.filter((e) => e.status !== "declined" && e.customerId === at.customerId && e.propertyId === at.propertyId).map((e) => e.title));
  if (!taken.has(title)) return title;
  const cut = title.includes(" — ") ? title.indexOf(" — ") : title.length;
  const nth = (n: number) => `${title.slice(0, cut)} (${n})${title.slice(cut)}`;
  let n = 2;
  while (taken.has(nth(n))) n++;
  return nth(n);
}

/**
 * «Смета» / «Обновить смету»: a revision of the measurement (the server numbers it, T98), the measurement is ready, and
 * the estimate saved through the core (offline: all of it waits in the queue, in this order). Nothing is written —
 * not even the lead's client — when the module is off, the estimate is signed or there is no client to make it for.
 */
export function makeEstimate(store: ModuleEstimateStore, x: MakeInput): MakeResult {
  const db = store.db;
  // the module first: a lead's client is made only for an estimate that will be (review M8b №1, rule 5)
  if (!moduleActive(db.company, KEY)) return { ok: false, reason: "off" };
  // #3027, #5509: its own estimate, else the lead's / the address's open one with no other measurement (a section «Gutters» in it), else a new one
  const to = estimateTarget(db, x.m);
  const e = to.kind === "new" ? undefined : to.estimate;
  if (e && SIGNED.has(e.status)) return { ok: false, reason: "signed" };
  // review K1 #3186 №1: an estimate that is already there is changed only by who may change it — the server's
  // app.can_edit_estimate: the office, or a tech on his own draft. Anything else is refused before a thing is written
  // (no revision, no «ready», no toast) — the server would refuse it and the phone would keep what the base does not.
  if (e && x.who?.role === "tech" && !(e.status === "draft" && !!e.createdBy && e.createdBy === x.who.me)) return { ok: false, reason: "notHere" };
  // #5509: a new estimate never goes over one that is there — asked before a thing is written
  const estimateId = e?.id ?? newEstimateId(db, x.m.id);
  if (!e && db.estimates.some((q) => q.id === estimateId)) return { ok: false, reason: "notHere" };
  // #1138 (review of #1169 Б1): a NEW estimate only where the person may make one (a tech: a property he works at, the
  // server's estimates_insert) — asked before anything is written: no revision, no «ready», no client from the lead, no
  // false «Смета составлена». The property it would be at: the lead's (or its client's), else the measurement's own.
  if (!e && store.mayMakeEstimateAt) {
    const lead = x.m.leadId ? db.leads.find((l) => l.id === x.m.leadId) : undefined;
    // #4684: the measurement's own property of the lead's client first (the house it was drawn at)
    const own = lead?.customerId && x.m.propertyId && db.properties.some((p) => p.id === x.m.propertyId && p.customerId === lead.customerId) ? x.m.propertyId : undefined;
    const at = own ?? (lead ? leadEstimatePropertyId(db, lead) : x.m.propertyId ?? undefined);
    if (!store.mayMakeEstimateAt(at)) return { ok: false, reason: "notHere" };
  }
  // the client and the property: the estimate's own, else the lead's (made from it when it has none, S3), else the
  // property's — also when the lead is not seen here (a tech on his visit's property; review M8b №6)
  let target: { customerId: string; propertyId: string; undo: () => void; leadId?: string } | null = null;
  if (e) target = { customerId: e.customerId, propertyId: e.propertyId, undo: NO_UNDO, ...(e.leadId ? { leadId: e.leadId } : {}) };
  if (!target && x.m.leadId && db.leads.some((l) => l.id === x.m.leadId)) {
    const t = store.leadEstimateTarget(x.m.leadId, undefined, x.answer);
    // #4841: the client the person chose cannot be used any more — stop, never the client of the measurement's address instead
    if (!t && x.answer) return { ok: false, reason: "noClient" };
    // #4684 («Мост №4», iPhone 18.12: the route of the estimate led to the client's address, the measurement was at another): the
    // core gives the lead's property, else the client's FIRST one; a measurement drawn at another property of that client puts its
    // estimate there. A property of another client is never taken
    const here = t && x.m.propertyId ? db.properties.find((p) => p.id === x.m.propertyId && p.customerId === t.customerId) : undefined;
    if (t) target = { ...t, ...(here ? { propertyId: here.id } : {}), leadId: x.m.leadId };
  }
  if (!target && x.m.propertyId) {
    const p = db.properties.find((q) => q.id === x.m.propertyId);
    // #5509: made from the address, yet surely the business of its one lead in work — sent and signed, the estimate moves that lead
    // (a tech's phone has only the leads given to him: «the one» there may be one of several — not tied)
    const lead = p && x.who?.role !== "tech" && leadOfAddress(db, gutterData(db).measurements.find((q) => q.id === x.m.id) ?? x.m);
    if (p) target = { customerId: p.customerId, propertyId: p.id, undo: NO_UNDO, ...(lead && lead.customerId === p.customerId ? { leadId: lead.id } : {}) };
  }
  if (!target) return { ok: false, reason: "noClient" };

  const revisionId = uid();
  // the snapshot is of what was counted (`x.parts`): a row another phone's ruler has not reached yet is kept at the length of now (#3557)
  const drawn = [...rowsNow(x.m, x.elements)];
  const rev = store.moduleOp(KEY, {
    kind: K.rAdd,
    payload: { r: { id: revisionId, measurementId: x.m.id, elements: drawn, parts: x.parts, engineVersion: ENGINE_VERSION } },
    apply: (d) => withGutterData(d, putRevision({ id: revisionId, measurementId: x.m.id, elements: drawn, parts: [...x.parts] })),
    made: [revisionId],
  });
  if (rev == null) {
    target.undo();
    return { ok: false, reason: "off" };
  }
  const was = gutterData(db).measurements.find((q) => q.id === x.m.id) ?? x.m;
  // always: the screen's last save may have just made it a draft, and the store this function sees can be a render old
  const row = { ...ownFields(was), status: "ready" as const };
  const undoReady = x.byItself && was.status === "ready" ? NO_UNDO : store.moduleOp(KEY, { kind: K.mSave, payload: { m: row }, apply: (d) => withGutterData(d, putMeasurement({ ...was, status: "ready" })), coalesceKey: was.id, made: [was.id] });

  const lines = linesFromParts(x.parts, x.catalog, x.name, uid, revisionId, x.m.id, (x.now ?? (() => new Date().toISOString()))(), GUTTER_PARTS_VERSION, x.describe, x.autoNamed);
  const recounted: Recounted[] = [];
  // #5154: a NEW estimate takes the company's sales tax (a tax-exempt client — none); one already saved without a document (an old
  // quick estimate) comes here too and gets no tax it did not have
  const taxFree = db.customers.find((c) => c.id === target?.customerId)?.taxExempt;
  const fresh = () => exemptDoc(newDoc(db.company?.estimate?.depositBps, e ? undefined : companyTax(db.company)), taxFree);
  const withLines = docWithLines(e?.doc, lines, x.m.id, fresh, x.catalog, x.section, (r) => void recounted.push(...r), countOfDrawing(drawnNow(x.m, x.elements), db.company?.modules?.gutters?.settings), {
    name: (v) => serviceName(v, x.catalog, x.name, x.autoNamed),
  }, db.costHistory);
  // the drawing of this revision goes with the estimate (S6g): the client sees on /p/ and in the PDF what it was counted from
  const withDrawing = x.page ? withMeasurementPage(withLines, x.m.id, x.page) : withLines;
  const doc = withRulesMark(x.appendix === undefined ? withDrawing : withPageId(withDrawing, appendixIdOf(x.m.id), x.appendix ?? undefined), x.m.id, rulesMark(db.company?.modules?.gutters?.settings));
  const t = target;
  const undoSave = store.saveEstimate({
    id: estimateId,
    customerId: t.customerId,
    propertyId: t.propertyId,
    // #4495: an estimate named by its lines before (the title `estimateTitle` made of them, no one typed it) takes the module's title
    title: e?.title && !(x.title && e.doc && (e.title === estimateTitle(e.doc, x.fallbackTitle) || namesHidden(e.title, doc, e.doc))) ? titleToSave(e.title, doc, x.fallbackTitle, e.doc) : e ? (x.title ?? estimateTitle(doc, x.fallbackTitle)) : freeTitle(db, x.title ?? estimateTitle(doc, x.fallbackTitle), t),
    doc,
    ...(t.leadId ? { leadId: t.leadId } : {}),
  });
  return {
    ok: true,
    estimateId,
    updated: to.kind === "own",
    ...(to.kind === "join" ? { joined: true as const } : {}),
    ...(recounted.length ? { recounted } : {}),
    // the estimate, the measurement a draft again («Смета» stays in reach; the revision itself is history, it stays) and
    // the lead's new client: all of them go back or none (DS §15.2)
    undo: undoAll(store, [t.undo, undoReady, undoSave]),
  };
}

/* ---------- «Удалить замер» with an estimate on it (#2013) ---------- */

/** the open estimates with this measurement's lines: drafts (their lines are let go of the measurement) and sent ones (left as they are) */
export function estimatesOn(db: Pick<DB, "estimates">, measurementId: string): { drafts: Estimate[]; sent: Estimate[] } {
  const mine = db.estimates.filter((e) => !SIGNED.has(e.status) && e.status !== "declined" && hasLinesOf(e, measurementId));
  return { drafts: mine.filter((e) => e.status === "draft"), sent: mine.filter((e) => e.status === "sent") };
}

/**
 * The estimate's lines of this measurement become ordinary lines (#2013, director's option Б): the same name, quantity, price, cost —
 * only the module's mark goes («нет цены» stays, as the core's own; no «Из замера», no «Обновить из замера» to a measurement that is gone). The drawing's page in the
 * document is a picture of what was counted (withMeasurementPage): it stays. The same document back when nothing is of it.
 */
export function detachDoc(doc: EstimateDoc, measurementId: string, catalog: readonly CatalogItem[] = []): EstimateDoc {
  let changed = false;
  const options = doc.options.map((o0) => {
    // #5457: the one removal of the old system and the one haul stay with the other measurements of the option
    const o = leaveServices(o0, measurementId, catalog);
    if (o !== o0) changed = true;
    return { ...o, lines: o.lines.map((l) => {
      if (!ofMeasurement(l, measurementId)) return l;
      changed = true;
      const { source, ...rest0 } = l as typeof l & { source?: Partial<LineSource> };
      const rest = isServiceOf(REMOVAL, l) ? { ...rest0, name: withoutStorey(rest0.name) } : rest0;
      // #5314: a line nobody has priced stays «нет цены» (the core's own mark, no module): the client never gets it as $0
      const mark = source?.free ? ownMark(l) : l.unitPriceCents === 0 && (source?.noPrice || source?.open?.length) ? noPriceMark() : undefined;
      return (mark ? { ...rest, source: mark } : rest) as typeof l;
    }) };
  });
  return changed ? { ...doc, options } : doc;
}

/** who deletes: a tech edits only the estimates he made (the server's can_edit_estimate: created_by = auth.uid()) */
export interface Deleter { role: string; me?: string | null }
const mayEdit = (e: Estimate, w: Deleter) => w.role !== "tech" || (!!w.me && e.createdBy === w.me);

/**
 * What stops «Удалить замер» (#2013): a signed estimate on it (never deleted — the server refuses too), or a draft estimate on it this
 * person may not change (a tech and the office's draft: its lines could not be let go — the server would refuse the estimate's save
 * and keep the removal). Null — it may go.
 */
export function deleteBlock(db: Pick<DB, "estimates">, measurementId: string, w: Deleter): "signed" | "notYours" | null {
  if (signedOn(db, measurementId)) return "signed";
  return estimatesOn(db, measurementId).drafts.some((e) => !mayEdit(e, w)) ? "notYours" : null;
}

/**
 * «Удалить замер» (#2013): the measurement goes (soft, removeMeasurement) FIRST — not removed (the module is off meanwhile), nothing else
 * is written; then its draft estimates keep their lines as ordinary ones (one save each, through the core's save — money through the
 * engine, the queue); a sent estimate is not touched (its status and the client's copy stay — the director, 17.11). One «Отменить» takes
 * all of it back, offline too. Null — nothing done (blocked: deleteBlock, or nothing to delete).
 */
export function removeMeasurementDetached(store: ModuleEstimateStore & { role?: string }, measurementId: string, w: Deleter = { role: store.role ?? "owner", me: store.db.me }): GuardedUndo | null {
  if (deleteBlock(store.db, measurementId, w)) return null;
  const { drafts } = estimatesOn(store.db, measurementId);
  const del = removeMeasurement(store, measurementId);
  if (!del) return null;
  const saves = drafts.map((e) =>
    store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: detachDoc(e.doc!, measurementId, store.db.catalog), ...(e.leadId ? { leadId: e.leadId } : {}) }),
  );
  return undoAll(store, [del, ...saves]);
}

type StepDB = Pick<DB, "estimates"> & Partial<Pick<DB, "moduleData" | "company" | "catalog" | "leads" | "serviceCategories">>;

/** a lead still being sold: neither won, lost nor declined */
const inWork = (l: { status: string }) => !["won", "lost", "declined"].includes(l.status);

/** #5509: the one lead in work a measurement made from the address (no lead in it) is surely the business of — the rules of `addressMeasurement` */
function leadOfAddress(db: StepDB, m: MeasurementRow): Lead | undefined {
  const at = m.leadId || !m.propertyId ? [] : (db.leads ?? []).filter((l) => l.propertyId === m.propertyId && inWork(l));
  const lead = at.length === 1 ? at[0] : undefined;
  return lead && servesLead(db, lead) && cameBefore(lead, m) ? lead : undefined;
}
const servesLead = (db: StepDB, lead: Lead) => servesTrade([KEY], tradeKeyOf({ serviceCategories: db.serviceCategories ?? [] }, lead.serviceCategoryId));
const cameBefore = (lead: Lead, m: MeasurementRow) => Date.parse(m.updatedAt ?? "") >= Date.parse(lead.receivedAt);

/**
 * #5509: the newest measurement of the lead's ADDRESS (made from the client's card — no lead in it) that is this lead's business. Seen on the
 * lead is every measurement of the house; a step is given only when it is surely this lead's:
 *  - the lead is in work and the only such one at the address (two — nobody knows whose: the measurement's own card makes the estimate);
 *  - it is a gutters lead, or one of an unknown direction (a roofing lead gets no step of this module, #3405);
 *  - the measurement was touched after the lead came (an old one of the house does not stand over «Ответить» of a new lead);
 *  - no estimate of it, or the open one its lines would join, is another lead's; none is signed.
 */
function addressMeasurement(g: GutterData, leadId: string, db: StepDB): MeasurementRow | undefined {
  const lead = db.leads?.find((l) => l.id === leadId);
  if (!lead?.propertyId) return undefined;
  const mine = (e: Estimate) => !e.leadId || e.leadId === leadId;
  return measurementsFor(g, { propertyId: lead.propertyId }).find((m) => {
    if (leadOfAddress(db, m)?.id !== leadId || signedOn(db, m.id) || !estimatesOf(db, m.id).every(mine)) return false;
    const to = estimateTarget(db, m);
    return to.kind === "new" || mine(to.estimate);
  });
}

/**
 * #4472 (#4461, DS §12.2а п.1): the lead's step from its newest drawing — «Сделать смету» / «Обновить смету» (`ModuleDef.leadStep`, #4471).
 * The card of the measurement opens with estimate=1 and asks (a press writes). Nothing drawn, in step with the drawing, signed — no step:
 * the core's own («Отправить смету») stands. #5509: the lead's own newest measurement and its address's (`addressMeasurement`) — the newer of
 * those that need a step, so neither hides the other's. Every measurement of the lead is asked, the newest first: each has its own estimate, an
 * older one without it is not silent. `view` — the card's route. Pure.
 */
export function gutterLeadStep(view: string, lead: { id: string }, db: StepDB, data: unknown): import("../registry").ModuleLeadStep | null {
  const g = asGutterData(data);
  const steps = [...measurementsFor(g, { leadId: lead.id }), addressMeasurement(g, lead.id, db)]
    .filter((m): m is MeasurementRow => !!m)
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  for (const m of steps) {
    const s = stepOf(view, g, m, db);
    if (s) return s;
  }
  return null;
}

function stepOf(view: string, g: GutterData, m: MeasurementRow, db: StepDB): import("../registry").ModuleLeadStep | null {
  const a = estimateAction(db, m, g.elements.some((e) => e.measurementId === m.id && e.kind === "run"));
  if (a.kind !== "make" && a.kind !== "update") return null;
  return {
    kind: a.kind,
    labelKey: a.kind === "make" ? "mod.gutters.est.make" : "mod.gutters.est.update",
    icon: a.kind === "make" ? "estimate" : "refresh",
    href: `${view}?m=${encodeURIComponent(m.id)}&estimate=1`,
    // #4493: why — no estimate yet / the drawing changed after it / the parts' rule changed after it (the drawing as it was)
    // #5381: an update says at once that what the person changed by hand stays (`resyncLines`)
    reasonKey: a.kind === "make" ? "mod.gutters.est.whyMake" : m.status === "ready" ? "mod.gutters.est.engineKeeps" : "mod.gutters.est.staleKeeps",
  };
}
