/**
 * Purchase orders (docs/specs/37, SUP2): what a job needs to buy, grouped by supplier, in packs of the purchase unit;
 * the moves of an order; who may do what. Pure (no React). Quantities only through the engine (purchasePacks, sumQty).
 */
import { lineTitle, noteWith, splitNote } from "./itemName";
import type { OrderEdit, OrderUndone } from "@/data/outboxRejected";
import { dec, orderCostCents, orderNeed, packCostCents, packsToUnits, ppmToPctText, purchasePacks, sumQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, ID, PoStatus, PurchaseOrder, PurchaseOrderLine, Role } from "@/data/types";
import { resolveMerged } from "./catalogMatch";
import { decisionsOf, needKey, normVariant } from "./jobMaterialRecord";
import { approvedChanges, withChange, type Dec, type NeedTwo } from "./jobNeedChanges";
import { poTaxPpm } from "./purchaseOrderRows";

/** a line a trade module adds to the order of a job (registry slot S11g, spec 37 §3) */
export interface ModulePurchaseLine {
  catalogItemId: ID;
  /** in the item's own unit; with `packed` — already in packs of the purchase unit */
  qty: string;
  packed?: boolean;
  /** #5483: what the supplier sells it as, its variant's word in it («Coil 11 7/8″ · Aluminum · 0.027″ · White»); none — the item's name */
  name?: string;
  /** what the supplier reads about the whole of `qty` (the runs, the waste, how many pieces): written only when all of it is ordered */
  note?: string;
  /** …and what of it is true for any quantity («Coil 5″ K-Style») */
  noteAny?: string;
  /** #5318: how much more of it the module counts now than when the estimate was signed (the drawing changed), less than nothing — less; none —
   *  the module cannot tell */
  grown?: string;
  /** …and how much of it was to be bought when it was signed (its corners and waste too), when the module knows */
  signed?: string;
  /** #5318: `qty` is only that difference (may be less than nothing): the core's own lines of the item stay, it goes on top of them (`grown` — the same
   *  as the module counted it, before rounding) */
  adds?: true;
  /** #5457: the item is sold in whole units: what an approved change makes of the need is rounded up */
  whole?: true;
  /** #5318: the module does not know the signed drawing: `grown` may come from a setting changed since. Both numbers are shown, a person says which */
  unsure?: true;
  /** #2227: the item's variant (a module's colour): summed by item + variant, the variant's sku */
  variant?: { attr: string; value: string };
}

/** #2227: the words of the order the core cannot know (the supplier's language — en, rule 7): the caller gives them */
export interface OrderWords {
  /** «<property> not set» — a line of an item with variants that names none */
  variantNotSet: (attr: string) => string;
  /** «<property> code not set» — the variant has no supplier code: no code is put in its place (spec 33-price-key §11.4) */
  variantSkuNotSet: (attr: string) => string;
  /** the property's word («color») for the line's name */
  attrWord?: (attr: string) => string;
}
const PLAIN_WORDS: OrderWords = { variantNotSet: (a) => `${a} not set`, variantSkuNotSet: (a) => `${a} code not set` };

/** what a job needs, before packs: item (+ variant) → quantity in its own unit (and a module's note / packs) */
export interface Need {
  item: CatalogItem;
  variant?: { attr: string; value: string };
  qty: string;
  packed?: string;
  /** #5483: the supplier's name of it, when a module gives one */
  name?: string;
  note?: string;
  noteAny?: string;
  /** #5318: what was signed (the approved changes too) and the drawing say two numbers; nobody said which — the larger one is `qty` */
  two?: NeedTwo;
}

/** owner, admin, office: make, edit, send, cancel (sales — no: spec 36 В3) */
export const canEditOrders = (role: Role) => role === "director" || role === "dispatcher";
/** the tech of the job and the office mark what came (public.po_receive) */
export const canReceive = (role: Role) => role !== "sales";

/**
 * The materials of a job: the approved option of its estimate (the recommended one when there is one option), else its job
 * lines. Summed by item + variant (#2227: one item for every value — two values of one item are two lines).
 * A line of a merged item (attributes.mergedInto) counts as the item it went into, with the variant of its own value.
 */
export function jobMaterialNeeds(db: DB, jobId: ID): { catalogItemId: ID; variant?: { attr: string; value: string }; qty: string }[] {
  return materialLines(db, jobId).flatMap(({ item, variant, qs }) => {
    try {
      return [{ catalogItemId: item.id, ...(variant ? { variant } : {}), qty: sumQty(qs) }];
    } catch {
      return [];
    }
  });
}
/** …by item + variant, the quantities as they are written */
function materialLines(db: DB, jobId: ID): { item: CatalogItem; variant?: { attr: string; value: string }; qs: string[] }[] {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return [];
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const raw: { catalogItemId?: ID; variant?: { attr: string; value: string }; qty: string }[] = [];
  if (est?.doc) {
    const opt = est.doc.options.find((o) => o.id === est.approval?.optionId) ?? (est.doc.options.length === 1 ? est.doc.options[0] : undefined);
    for (const l of opt?.lines ?? []) {
      if (l.group !== "material") continue;
      if (l.optional && !(est.approval?.addonIds ?? []).includes(l.id)) continue;
      raw.push({ catalogItemId: l.catalogItemId, variant: normVariant(l.source?.variant), qty: String(l.quantity) });
    }
  } else {
    for (const l of (db.jobLines ?? []).filter((x) => x.jobId === jobId)) raw.push({ catalogItemId: l.catalogItemId, qty: l.quantity });
  }
  // only items of the price list that are materials; summed per item + variant (engine decimal)
  const by = new Map<string, { item: CatalogItem; variant?: { attr: string; value: string }; qs: string[] }>();
  for (const r of raw) {
    const found = r.catalogItemId ? db.catalog.find((c) => c.id === r.catalogItemId) : undefined;
    if (!found) continue;
    const m = resolveMerged(db.catalog, found);
    // the kind of the item it counts as (review #2241: the merged one's target)
    if (m.item.kind !== "material") continue;
    const variant = r.variant ?? m.variant;
    const k = needKey(m.item.id, variant);
    const had = by.get(k);
    by.set(k, { item: m.item, ...(variant ? { variant } : {}), qs: [...(had?.qs ?? []), r.qty] });
  }
  return [...by.values()];
}

/** #5318: the needs whose quantity cannot be read (empty, not a number, less than nothing), key → the material's name: «not known», never «not needed» */
export function unreadableNeeds(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[]): Map<string, string> {
  const known = new Set<string>();
  const out = new Map<string, string>();
  const needs = needsOfJob(db, jobId, moduleLines);
  const nameOf = (item: CatalogItem, v?: { value: string }) => (v ? `${item.name} · ${v.value}` : item.name);
  for (const n of needs) {
    const key = needKey(n.item.id, n.variant);
    try {
      if (Number(needUnits(n)) >= 0) {
        known.add(key);
        continue;
      }
    } catch {
      // told below
    }
    out.set(key, nameOf(n.item, n.variant));
  }
  // not among the needs at all: the core's sum or a module's line that is not a number (a module's line of the whole item stands for it)
  for (const m of materialLines(db, jobId)) {
    const key = needKey(m.item.id, m.variant);
    if (!known.has(key) && !needs.some((n) => n.item.id === m.item.id && !n.variant)) out.set(key, nameOf(m.item, m.variant));
  }
  for (const m of moduleLines) {
    const found = db.catalog.find((c) => c.id === m.catalogItemId);
    if (!found || m.adds || /^\d+(\.\d+)?$/.test(String(m.qty).trim())) continue;
    const r = resolveMerged(db.catalog, found);
    const v = normVariant(m.variant) ?? r.variant;
    const key = needKey(r.item.id, v);
    if (!known.has(key)) out.set(key, nameOf(r.item, v));
  }
  const { changes, unclear } = approvedChanges(db, jobId);
  for (const [key, name] of unclear) out.set(key, name);
  // less of an item with several variants, and the change order names none: it cannot be taken from any of them
  for (const c of changes) if (!c.variant && c.qty.lt(0) && needs.filter((n) => n.item.id === c.item.id && n.variant).length > 1) out.set(c.item.id, c.item.name);
  return out;
}

/** a draft order per supplier («none» — items without a supplier: pick one in the order) */
export interface DraftGroup {
  supplierId?: ID;
  lines: Omit<PurchaseOrderLine, "id" | "position">[];
}

/**
 * What a job needs, before our own and packs (spec 37 §3): the core's material needs, a module's lines replacing the core's for the
 * same item (the module knows better) or going on top of them (`adds`), then the approved change orders (jobNeedChanges); by name, then variant.
 */
export function needsOfJob(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[]): Need[] {
  const needs = new Map<string, Need>();
  for (const n of jobMaterialNeeds(db, jobId)) {
    const item = db.catalog.find((c) => c.id === n.catalogItemId)!;
    needs.set(needKey(item.id, n.variant), { item, ...(n.variant ? { variant: n.variant } : {}), qty: n.qty });
  }
  // a module's lines replace the core's for an item + variant; several lines of the module for one are summed (review SUP2-а №4)
  const fromModule = new Set<string>();
  /** how much each need grew since the signing; undefined — the module does not say */
  const grown = new Map<string, Dec | undefined>();
  const unsure = new Set<string>();
  const signed = new Map<string, Dec | undefined>();
  const whole = new Set<string>();
  for (const m of moduleLines) {
    if (m.adds) continue;
    const found = db.catalog.find((c) => c.id === m.catalogItemId);
    // a module's bad quantity never replaces the core's line
    if (!found || !/^\d+(\.\d+)?$/.test(String(m.qty).trim())) continue;
    const r = resolveMerged(db.catalog, found);
    const variant = normVariant(m.variant) ?? r.variant;
    const k = needKey(r.item.id, variant);
    // review #2241: a module's line naming no variant stands for the whole item, as before variants — the core's lines of that
    // item with a variant go too (else the item is ordered twice)
    if (!variant) for (const key of [...needs.keys()]) if (key.startsWith(`${r.item.id}|`) && !fromModule.has(key)) needs.delete(key);
    const had = fromModule.has(k) ? needs.get(k) : undefined;
    try {
      const qty = had ? sumQty([had.packed ?? had.qty, m.qty]) : sumQty([m.qty]);
      const note = [had?.note, m.note].filter(Boolean).join(", ");
      const noteAny = [had?.noteAny, had?.noteAny === m.noteAny ? "" : m.noteAny].filter(Boolean).join(", ");
      const was = had ? grown.get(k) : dec(0);
      grown.set(k, was && m.grown !== undefined ? was.plus(dec(m.grown)) : undefined);
      if (m.unsure) unsure.add(k);
      if (m.whole) whole.add(k);
      const then = had ? signed.get(k) : dec(0);
      signed.set(k, then && m.signed !== undefined ? then.plus(dec(m.signed)) : undefined);
      needs.set(k, { item: r.item, ...(variant ? { variant } : {}), qty, ...(m.packed ? { packed: qty } : {}), ...(had?.name ?? m.name ? { name: had?.name ?? m.name } : {}), ...(note ? { note } : {}), ...(noteAny ? { noteAny } : {}) });
      fromModule.add(k);
    } catch {
      // a bad quantity of a module: the line is left out, the rest of the order is made
    }
  }
  // a quantity of the estimate that cannot be read is «not known» (unreadableNeeds): nothing on top of it makes it known
  const known = (k: string) => {
    const n = needs.get(k);
    return n ? Number(n.qty) >= 0 : !core.some((l) => needKey(l.item.id, l.variant) === k);
  };
  const core = materialLines(db, jobId);
  const adds = new Map<string, { item: CatalogItem; variant?: { attr: string; value: string }; qty: Dec; grew: Dec }>();
  for (const m of moduleLines) {
    const found = m.adds ? db.catalog.find((c) => c.id === m.catalogItemId) : undefined;
    if (!found || !/^-?\d+(\.\d+)?$/.test(String(m.qty).trim())) continue;
    const r = resolveMerged(db.catalog, found);
    const variant = normVariant(m.variant) ?? r.variant;
    const k = needKey(r.item.id, variant);
    if (r.item.kind !== "material" || fromModule.has(k) || !known(k)) continue;
    // the whole difference first, then «not less than nothing»: two drawings of one item may go opposite ways
    adds.set(k, { item: r.item, ...(variant ? { variant } : {}), qty: (adds.get(k)?.qty ?? dec(0)).plus(dec(m.qty)), grew: (adds.get(k)?.grew ?? dec(0)).plus(dec(m.grown ?? m.qty)) });
    if (m.unsure) unsure.add(k);
    if (m.whole) whole.add(k);
  }
  for (const [k, { qty, grew, ...of }] of adds) {
    const all = dec(needs.get(k)?.qty ?? 0).plus(qty);
    grown.set(k, grew);
    needs.set(k, { ...of, qty: all.lt(0) ? "0" : all.toString() });
  }
  addChanges(db, jobId, needs, { grown, unsure, signed, whole }, known);
  return [...needs.values()].sort((a, b) => a.item.name.localeCompare(b.item.name) || (a.variant?.value ?? "").localeCompare(b.variant?.value ?? ""));
}
/** #5318: the approved change orders go into the needs: added, drawn already, or two numbers to choose from (jobNeedChanges). `unsure` — a
 *  difference nobody can explain: two numbers without a change order as well */
function addChanges(db: DB, jobId: ID, needs: Map<string, Need>, said: { grown: ReadonlyMap<string, Dec | undefined>; unsure: ReadonlySet<string>; signed: ReadonlyMap<string, Dec | undefined>; whole: ReadonlySet<string> }, known: (k: string) => boolean): void {
  const { grown, unsure, signed, whole } = said;
  const by = new Map<string, { item: CatalogItem; variant?: { attr: string; value: string }; qty: Dec }>();
  for (const c of approvedChanges(db, jobId).changes) {
    // a change order names no colour: the job has one colour of the item — that one
    const own = c.variant ? [] : [...needs.values()].filter((n) => n.item.id === c.item.id);
    const variant = c.variant ?? (own.length === 1 ? own[0]!.variant : undefined);
    const k = needKey(c.item.id, variant);
    by.set(k, { item: c.item, ...(variant ? { variant } : {}), qty: (by.get(k)?.qty ?? dec(0)).plus(c.qty) });
  }
  for (const k of unsure) if (!by.has(k) && needs.has(k)) by.set(k, { ...needs.get(k)!, qty: dec(0) });
  if (!by.size) return;
  const decisions = decisionsOf(db, jobId);
  const grew = (k: string) => (grown.has(k) ? grown.get(k) : dec(0));
  for (const [k, c] of by) {
    const had = needs.get(k);
    if (!known(k) || (c.qty.isZero() && !unsure.has(k))) continue;
    // several variants and the change names none: drawn already — in any of them
    const variants = had ? [] : [...needs].filter(([, n]) => n.item.id === c.item.id).map(([key]) => key);
    const g = variants.length ? variants.map(grew).reduce((a, x) => (a && x ? a.plus(x) : undefined)) : grew(k);
    const counted = had ? needUnits(had) : "0";
    const { qty, two } = withChange(dec(counted), g, c.qty, signed.get(k), [k, ...variants].some((x) => whole.has(x)));
    const p = decisions.get(k)?.pick;
    const chosen = two && p && Number(p.order) === Number(two.order) && Number(p.measured) === Number(two.measured) ? p.by : undefined;
    const now = two && chosen ? two[chosen] : qty;
    const same = Number(now) === Number(counted);
    if (same && !two) continue;
    const { packed: _p, note, ...rest } = had ?? { item: c.item, ...(c.variant ? { variant: c.variant } : {}), qty: "0", packed: undefined, note: undefined };
    // the runs and the pieces are the drawing's: true for its number only
    const says = same ? note : had?.noteAny;
    needs.set(k, { ...rest, qty: now, ...(says ? { note: says } : {}), ...(two ? { two: { ...two, ...(chosen ? { by: chosen } : {}) } } : {}) });
  }
}
/** the variant's own data in the price list */
const variantDataOf = (n: Need) => n.variant && n.item.variants?.[n.variant.attr]?.[n.variant.value];
/** the item's unit in one purchase unit: the variant's, else the item's */
export const needPackSize = (n: Need): string | null => variantDataOf(n)?.packSize ?? n.item.packSize ?? null;
const word = (u?: string) => (u ?? "").trim().toLowerCase();
/** how much is in one pack of what is bought: the pack size; bought in the item's own unit — 1; another unit («roll») of no known size — none */
const packKnown = (packSize: string | null | undefined, purchaseUnit: string | undefined, unit: string): string | undefined =>
  Number(packSize) > 0 ? packSize! : !word(purchaseUnit) || word(purchaseUnit) === word(unit) ? "1" : undefined;
/**
 * #5318: how much of the item was in one pack of this line; undefined — the line does not say it («check the earlier order»): the item is
 * counted in another unit now than when it was ordered, or its pack is not known. A line made before the pack was kept: «check the pack» in
 * the item's own unit is one of it. Made before the unit was kept — only what is seen: one of a unit neither the item nor its packs have now.
 */
export function linePack(l: Pick<PurchaseOrderLine, "packSize" | "checkPack" | "unit" | "itemUnit">, item: CatalogItem): string | undefined {
  if (l.itemUnit && word(l.itemUnit) !== word(item.unit)) return undefined;
  if (l.packSize === undefined) return l.checkPack && word(l.unit) === word(item.unit) ? "1" : undefined;
  if (l.itemUnit || Number(l.packSize) !== 1) return l.packSize;
  const units = [item.unit, item.purchaseUnit, ...Object.values(item.variants ?? {}).flatMap((vs) => Object.values(vs).map((v) => v.purchaseUnit))];
  return units.some((u) => word(u) === word(l.unit)) ? l.packSize : undefined;
}
/** «choose the colour»: the item's property and its values */
export interface VariantAsk {
  attr: string;
  values: string[];
}
export function variantAsk(item: CatalogItem): VariantAsk | undefined {
  const [attr, vs] = Object.entries(item.variants ?? {})[0] ?? [];
  return attr && vs && Object.keys(vs).length ? { attr, values: Object.keys(vs) } : undefined;
}
/** a line a person adds to an order by hand («Add an item»): the item's only variant is written at once; several — `ask`: which one is his to
 *  say (then again with `variant`) */
export function lineOfItem(item: CatalogItem, withCosts: boolean, variant?: { attr: string; value: string }): { line: Omit<PurchaseOrderLine, "id" | "position">; ask?: VariantAsk } {
  const ask = variantAsk(item);
  const v = variant ?? (ask?.values.length === 1 ? { attr: ask.attr, value: ask.values[0]! } : undefined);
  const vd = v && item.variants?.[v.attr]?.[v.value];
  const packSize = vd?.packSize ?? item.packSize ?? null;
  const purchaseUnit = vd?.purchaseUnit ?? item.purchaseUnit;
  const pack = packKnown(packSize, purchaseUnit, item.unit);
  const sku = v ? vd?.sku : ask ? undefined : item.supplierSku;
  const cost = withCosts && item.costCents !== undefined ? packCostCents(item.costCents, packSize) : undefined;
  return {
    line: {
      catalogItemId: item.id, name: v ? `${item.name} · ${v.value}` : item.name, qty: "1", unit: purchaseUnit?.trim() || item.unit, receivedQty: "0",
      checkPack: !(Number(packSize) > 0), itemUnit: item.unit, ...(pack ? { packSize: pack } : {}), ...(v ? { variant: v } : {}), ...(sku ? { supplierSku: sku } : {}),
      ...(cost !== undefined ? { costCents: cost } : {}),
    },
    ...(ask && !v ? { ask } : {}),
  };
}
/** the need in the item's own unit; a module's packs — whole packs × the pack size (none: a pack is the unit) */
export const needUnits = (n: Need): string =>
  n.packed === undefined ? sumQty([n.qty]) : Number(n.packed) < 0.001 ? "0" : packsToUnits(purchasePacks(n.packed, "1").packs, needPackSize(n));

/** what the supplier reads in the line: the module's words about the whole need — only when all of it is in this line; then what is not set */
function lineNote(n: Need, whole: boolean, words: OrderWords): string {
  const vAttr = Object.keys(n.item.variants ?? {})[0];
  return [
    whole ? n.note : n.noteAny,
    vAttr && !n.variant ? words.variantNotSet(words.attrWord?.(vAttr) ?? vAttr) : undefined,
    n.variant && !variantDataOf(n)?.sku ? words.variantSkuNotSet(words.attrWord?.(n.variant.attr) ?? n.variant.attr) : undefined,
  ].filter(Boolean).join(", ");
}
/** #5318: the lines a person made smaller than the app counted: the runs and the pieces of the whole need are not true for them. A line's note
 *  is the app's own (no field edits it). The same array when nothing changes */
export function honestNotes(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], lines: PurchaseOrderLine[], words: OrderWords = PLAIN_WORDS): PurchaseOrderLine[] {
  const needs = new Map(needsOfJob(db, jobId, moduleLines).filter((n) => n.note && n.note !== n.noteAny).map((n) => [needKey(n.item.id, n.variant), n]));
  let changed = false;
  const out = lines.map((l) => {
    const found = l.note && l.bomQty !== undefined ? db.catalog.find((c) => c.id === l.catalogItemId) : undefined;
    const r = found && resolveMerged(db.catalog, found);
    const n = r && needs.get(needKey(r.item.id, normVariant(l.variant) ?? r.variant));
    if (!n || !(Number(l.qty) >= 0) || Number(packsToUnits(l.qty, l.packSize ?? needPackSize(n))) >= Number(l.bomQty)) return l;
    const had = splitNote(l.note);
    const base = lineNote(n, false, words);
    if (base === had.base) return l;
    const note = noteWith(base, had.word);
    changed = true;
    const { note: _n, ...rest } = l;
    return { ...rest, ...(note ? { note } : {}) };
  });
  return changed ? out : lines;
}

/**
 * The drafts of a job (spec 37 §3): the core's material needs, a module's lines replacing the core's for the same item
 * (the module knows better), packs of the purchase unit, grouped by the item's supplier. `withCosts` — the expected
 * cost a pack (cost × pack size, without tax) for who sees costs.
 * #2227: a line of an item with variants — the variant's supplier, purchase unit and pack (else the item's) and ONLY the
 * variant's code: none — «code not set», never the item's or another colour's (spec 33-price-key §11.4, audit 19.11 №2);
 * a line naming no variant of such an item — «not set», no code.
 * #5318 (spec 90): our own is taken off, a material «not to order» is left out. No decision about it — the line is exactly as before.
 * `toOrder` (jobOrderPlan) — how much of each material is to be ordered, by the need's key, in the item's unit; not in it — no line.
 */
export function draftsForJob(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], withCosts: boolean, words: OrderWords = PLAIN_WORDS, toOrder?: ReadonlyMap<string, string>): DraftGroup[] {
  const decisions = decisionsOf(db, jobId);
  const groups = new Map<string, DraftGroup>();
  for (const n of needsOfJob(db, jobId, moduleLines)) {
    const nKey = needKey(n.item.id, n.variant);
    const decision = decisions.get(nKey);
    if (toOrder ? !toOrder.has(nKey) : decision?.skipped) continue;
    const attrs = n.item.variants ? Object.keys(n.item.variants) : [];
    const vAttr = attrs[0];
    const vd = variantDataOf(n);
    const packSize = needPackSize(n);
    let p: { packs: string; checkPack: boolean };
    let units: string;
    try {
      // a module's packs are whole packs too (director's check of #461 №7): rounded up, at least 0.001 (needUnits)
      units = toOrder?.get(nKey) ?? orderNeed({ need: needUnits(n), own: decision?.ownQty ?? "0", packSize }).order;
      const left = purchasePacks(units, packSize);
      p = { packs: left.packs, checkPack: n.packed === undefined && left.checkPack };
    } catch {
      // a bad quantity (negative, empty) of one line does not stop the whole order (review SUP2-а №6)
      continue;
    }
    if (p.packs === "0") continue;
    const purchaseUnit = vd?.purchaseUnit ?? n.item.purchaseUnit;
    const pack = packKnown(packSize, purchaseUnit, n.item.unit);
    const supplierId = vd?.supplierId ?? n.item.supplierId;
    const key = supplierId || "";
    const g = groups.get(key) ?? { ...(key ? { supplierId: key } : {}), lines: [] };
    const cost = withCosts && n.item.costCents !== undefined ? packCostCents(n.item.costCents, packSize) : undefined;
    // the item's own code only for an item without variants; a variant's code only its own (never another colour's)
    // review #2241 №2: a line with a variant takes ONLY the variant's code, also on an item that has no variants at all
    const sku = n.variant ? vd?.sku : vAttr ? undefined : n.item.supplierSku;
    // our own, or a part ordered already: this line is not the whole of it
    const note = lineNote(n, Number(units) >= Number(needUnits(n)), words);
    g.lines.push({
      catalogItemId: n.item.id,
      name: n.name ?? (n.variant ? `${n.item.name} · ${n.variant.value}` : n.item.name),
      qty: p.packs, unit: purchaseUnit?.trim() || n.item.unit,
      receivedQty: "0", checkPack: p.checkPack,
      // #5318: the variant, the pack and the item's unit as they are now — what was ordered stays known when the price list changes. A
      // «roll» of no known size — none is written (never a made up 1): sent, the line then reads «check the earlier order»
      itemUnit: n.item.unit,
      ...(n.variant ? { variant: n.variant } : {}),
      ...(pack ? { packSize: pack } : {}),
      // what the packs were counted from: a line whose packs are not these any more was changed by a person (lineIsCounted)
      bomQty: units,
      ...(sku ? { supplierSku: sku } : {}),
      ...(note ? { note } : {}),
      ...(cost !== undefined ? { costCents: cost } : {}),
    });
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** the line is as the app counted it: its packs are the ones its own quantity (bomQty) makes. Changed by hand, or added by hand — false.
 *  `packSize` — the item's now, for a line made before the pack was kept in it; one with the item's unit and no pack was counted without one */
export function lineIsCounted(l: Pick<PurchaseOrderLine, "qty" | "bomQty" | "packSize" | "itemUnit">, packSize: string | null): boolean {
  if (l.bomQty === undefined) return false;
  try {
    return Number(purchasePacks(l.bomQty, l.packSize ?? (l.itemUnit ? null : packSize)).packs) === Number(l.qty);
  } catch {
    return false;
  }
}

/** the expected cost of one pack without tax: the item's cost × its pack size, whole cents (round half up) */
export function packCost(it: Pick<CatalogItem, "costCents" | "packSize">): number | undefined {
  return it.costCents === undefined ? undefined : packCostCents(it.costCents, it.packSize ?? null);
}

/** #4900: the lines with no cost — the order's prices are not printed while there is one (poPdf: never half the prices) */
export const linesWithoutCost = <L extends Pick<PurchaseOrderLine, "costCents">>(lines: L[]): L[] => lines.filter((l) => l.costCents === undefined);

/** #4900: a line with no cost takes its catalog item's pack cost once the item has one (the office set it from «Указать цену»);
 *  a cost the line already has is never touched; the same array when nothing changes (no write, no «Сохранить») */
export function fillCostsFromCatalog<L extends Pick<PurchaseOrderLine, "costCents" | "catalogItemId">>(lines: L[], catalog: Pick<CatalogItem, "id" | "costCents" | "packSize">[]): L[] {
  let changed = false;
  const out = lines.map((l) => {
    if (l.costCents !== undefined || !l.catalogItemId) return l;
    const it = catalog.find((c) => c.id === l.catalogItemId);
    const cost = it ? packCost(it) : undefined;
    if (cost === undefined) return l;
    changed = true;
    return { ...l, costCents: cost };
  });
  return changed ? out : lines;
}

/** #5318: a refused save or sending of an order (outboxRejected orderEdit): what the form had that the order does not. No prices */
export function orderRejectedLines(now: PurchaseOrder | undefined, edit: OrderEdit, suppliers: DB["suppliers"], t: OrderRejectedSay, day: (iso: string) => string, catalog: DB["catalog"] = []): string[] {
  // #5457: two lines of one name are told apart: by the word the order went with, else by the price list
  const mine = { status: "draft" as const, lines: edit.lines };
  /** a field of the form that is another one in the order; "" — he took it out; with no order here only what was filled in is said */
  const other = (k: "note" | "neededOn" | "supplierId" | "deliverTo" | "fulfillment") => edit[k] !== undefined && edit[k] !== (now?.[k] ?? "");
  const supplier = (suppliers ?? []).find((x) => x.id === edit.supplierId)?.name ?? (edit.supplierId ? "…" : t("po.noSupplier", {}));
  return [
    ...edit.lines.filter((l) => !now?.lines.some((x) => x.id === l.id && x.name === l.name && x.unit === l.unit && Number(x.qty) === Number(l.qty))).map((l) => t("po.rej.line", { name: lineTitle(mine, l, catalog), qty: l.qty, unit: l.unit })),
    ...(now?.lines ?? []).filter((x) => !edit.lines.some((l) => l.id === x.id)).map((x) => t("po.rej.lineOut", { name: lineTitle(now!, x, catalog) })),
    ...(other("supplierId") ? [t("po.rej.supplier", { v: supplier })] : []),
    ...(edit.fulfillment && other("fulfillment") ? [t("po.rej.fulfillment", { v: t(`po.fulfillment.${edit.fulfillment}`, {}) })] : []),
    ...(other("deliverTo") ? [t("po.rej.deliverTo", { v: edit.deliverTo || "—" })] : []),
    ...(other("neededOn") ? [t("po.rej.date", { v: edit.neededOn ? day(edit.neededOn) : "—" })] : []),
    ...(other("note") ? [t("po.rej.note", { v: edit.note || "—" })] : []),
    ...(edit.taxRatePpm !== undefined && now && edit.taxRatePpm !== poTaxPpm(now) ? [t("po.rej.tax", { v: ppmToPctText(edit.taxRatePpm) })] : []),
  ];
}
/** #5318: …and what he did after that and is not done: the cancel, the material that came — until the order says it is */
export function orderUndoneLines(now: PurchaseOrder | undefined, undone: OrderUndone, t: OrderRejectedSay, catalog: DB["catalog"] = []): string[] {
  const left = (undone.received ?? []).filter((l) => !now || Number(now.lines.find((x) => x.id === l.id)?.receivedQty ?? 0) !== Number(l.qty));
  return [
    ...(undone.cancel && now?.status !== "cancelled" ? [t("po.rej.undoneCancel", {})] : []),
    ...(left.length ? [t("po.rej.undoneReceive", {}), ...left.map((l) => t("po.rej.line", { name: now ? lineTitle(now, { id: l.id, name: l.name }, catalog) : l.name, qty: l.qty, unit: l.unit }))] : []),
  ];
}
type OrderRejectedSay = (k: "po.rej.undoneCancel" | "po.rej.undoneReceive" | "po.rej.line" | "po.rej.lineOut" | "po.rej.note" | "po.rej.date" | "po.rej.supplier" | "po.rej.fulfillment" | "po.rej.deliverTo" | "po.rej.tax" | "po.noSupplier" | "po.fulfillment.delivery" | "po.fulfillment.pickup", p: Record<string, string>) => string;

/** the moves the office may make by hand (po_receive makes the receiving ones) */
export const PO_MOVES: Record<PoStatus, PoStatus[]> = {
  draft: ["sent", "cancelled"],
  sent: ["partially_received", "received", "cancelled"],
  partially_received: ["received", "cancelled"],
  received: ["partially_received"],
  cancelled: [],
};
export const canMove = (from: PoStatus, to: PoStatus) => PO_MOVES[from].includes(to);
/** #5411: the order as it was before its first sending (as public.po_unsend): a draft, no day, no version, no supplier's snapshot; the number stays */
export function withoutSending(o: PurchaseOrder): PurchaseOrder {
  const { sentAt: _at, supplierName: _n, supplierPhone: _p, supplierEmail: _e, supplierAddress: _a, ...rest } = o;
  return { ...rest, status: "draft", revision: 0 };
}
/** lines can change: a draft, or a sent order (a new revision when sent again) */
export const linesEditable = (o: Pick<PurchaseOrder, "status">) => o.status === "draft" || o.status === "sent";

/**
 * The status after marking what came (as public.po_receive): every line has its qty → received; something came →
 * partially_received; nothing → sent.
 */
export function statusAfterReceive(o: Pick<PurchaseOrder, "status" | "lines">): PoStatus {
  const ls = o.lines;
  if (ls.length && ls.every((l) => Number(l.receivedQty) >= Number(l.qty))) return "received";
  if (ls.some((l) => Number(l.receivedQty) > 0)) return "partially_received";
  // every tick taken back (the undo of a marking): sent again — as public.po_receive
  return o.status === "draft" || o.status === "cancelled" ? o.status : "sent";
}

/** the orders of a job, newest first */
export function ordersOfJob(db: DB, jobId: ID): PurchaseOrder[] {
  return (db.purchaseOrders ?? []).filter((o) => o.jobId === jobId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** the expected total of an order without tax (who sees costs): Σ qty × cost a pack, whole cents */
export function orderTotalCents(o: Pick<PurchaseOrder, "lines">): number | undefined {
  if (!o.lines.length || o.lines.some((l) => l.costCents === undefined)) return undefined;
  return orderCostCents(o.lines.map((l) => ({ qty: l.qty, costCents: l.costCents ?? 0 })));
}

/** "2026-11-12" → "11/12/2026" (the date field shows US dates) */
export const usDate = (iso?: string) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "");
/** "11/12/2026" → "2026-11-12"; not a real date → undefined */
export function isoDate(us: string): string | undefined {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(us.trim());
  if (!m) return undefined;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? undefined : iso;
}

/** «Получено: 1 из 2» — lines that have all their quantity */
export const receivedCount = (o: Pick<PurchaseOrder, "lines">) => o.lines.filter((l) => Number(l.receivedQty) >= Number(l.qty)).length;

/** which PO statuses show the «draft» glyph (dashed ring), not «cancelled» (DS §3.3) */
export const PO_DRAFT: Record<PoStatus, boolean> = { draft: true, sent: false, partially_received: false, received: false, cancelled: false };

/** the status chip: draft / cancelled — neutral, sent — info, partially — warn, received — ok (colour only with the word) */
export const PO_TONE: Record<PoStatus, "neutral" | "info" | "warn" | "ok"> = {
  draft: "neutral", sent: "info", partially_received: "warn", received: "ok", cancelled: "neutral",
};

/** a draft of a job with nothing in it and nothing said on it — what is left when its last line went elsewhere: not listed (a line put back
 *  brings it back). One with a note or a date stays */
export const isEmptyDraft = (o: Pick<PurchaseOrder, "status" | "lines" | "jobId" | "note" | "neededOn">): boolean =>
  o.status === "draft" && !o.lines.length && !!o.jobId && !o.note && !o.neededOn;

/** a line's note as the supplier and the screen read it: «… code not set» is our own gap, not his (the colour is in the name, in words) */
export const shownNote = (note: string | undefined): string => splitNote(note).base.replace(/(^|, )[^,·]*? code not set(?=, |$)/g, "").replace(/^, /, "");

/** a line bought in another unit than the item is counted in, with no pack size: how many packs it takes is not known */
export const packUnknown = (l: Pick<PurchaseOrderLine, "checkPack" | "unit" | "itemUnit">): boolean => l.checkPack && !!l.itemUnit && word(l.unit) !== word(l.itemUnit);

/** what is left to come of a line; more came than ordered — "0" */
export const lineLeft = (l: Pick<PurchaseOrderLine, "qty" | "receivedQty">): string => orderNeed({ need: l.qty, own: l.receivedQty }).order;
