/**
 * What the drafts of a job are to become (docs/specs/90 §3.1, §3.9, #5318 PR 90-3): the job's needs − our own − ordered already, against the
 * lines the drafts have. A line as the app counted it follows the need; one a person changed or added is his — it is never touched, only
 * said that the number is another now. A sent order is never changed: what is missing goes into a draft. Two drafts of one material (two
 * phones without a network, an older app) become one. The same on every phone: nothing here depends on who asks, nor on a time (two phones
 * see an order's time differently until it is read back) — drafts go by their id. Pure.
 */
import { apartWords, isItemName, lineTitle, noteOfItem } from "./itemName";
import { tFor } from "@/i18n/translate";
import { sumQty } from "@octo/estimating-engine";
import type { DB, ID, PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { jobMaterialRows, lineKey, supplierOf, unsetItems, type JobMaterialRow } from "./jobMaterials";
import { keptDraft } from "./jobPurchaseOpen";
import { keyVariant, needKey, variantFits } from "./jobMaterialRecord";
import { draftsForJob, lineIsCounted, needsOfJob, ordersOfJob, unreadableNeeds, variantAsk, type DraftGroup, type ModulePurchaseLine, type OrderWords, type VariantAsk } from "./purchaseOrders";

/** a line of a draft the app does not change by itself: what it says and what the job needs now (packs "0" — none) */
export interface DraftBehind {
  orderId: ID;
  lineId: ID;
  key: string;
  name: string;
  qty: string;
  /** …packs of `unit` */
  now: string;
  unit: string;
}
/** a sent line of a material the job does not need any more (its colour changed): «cancel it with the supplier» */
export interface OrderedExtra {
  orderId: ID;
  lineId: ID;
  number?: string;
  name: string;
  qty: string;
  unit: string;
}
/** a draft's line of an item with colours that names none: it is not counted for any of them — «choose the colour or take it out» */
export interface DraftNoVariant extends VariantAsk {
  orderId: ID;
  lineId: ID;
  catalogItemId: ID;
  name: string;
  qty: string;
  unit: string;
}
/** a line in a draft for one supplier while its item is another's in the price list, and it cannot be told whether the item moved or a person
 *  chose the order's supplier: left where it is; «move» — settleDraftLine */
export interface DraftElsewhere {
  orderId: ID;
  lineId: ID;
  name: string;
  /** the item's supplier now */
  supplierId?: ID;
}
/** a draft as it is to be; `removed` — its lines taken out; `after` — what the other draft must hold before this one is cancelled */
export interface DraftChange {
  order: PurchaseOrder;
  removed: ID[];
  after?: { orderId: ID; note?: string; neededOn?: string };
}
export interface JobOrderPlan {
  rows: JobMaterialRow[];
  /** the drafts as they are to be, only the ones that change, the cancelled last */
  change: DraftChange[];
  /** new drafts, a supplier each */
  make: DraftGroup[];
  /** the open drafts these materials are in (after the change) */
  open: ID[];
  behind: DraftBehind[];
  /** lines taken out because the job does not need the material any more */
  gone: string[];
  extra: OrderedExtra[];
  noVariant: DraftNoVariant[];
  elsewhere: DraftElsewhere[];
  /** a second draft of one supplier with nothing in it but its own note, date or delivery, and the other one says something else: not cancelled */
  spare: { orderId: ID; other: ID }[];
  /** materials of the job whose quantity cannot be read: their lines stay as they are */
  unreadable: string[];
}

/** `chosen` — the supplier is the one a person chose for the job's order, not the price list's (supplierOf): no reason to move a line */
type Target = { line: DraftGroup["lines"][number]; supplierId?: ID; chosen?: true };
type Held = { order: PurchaseOrder; line: PurchaseOrderLine; kind: "counted" | "changed" | "added" };

/** what the job needs can be told: its estimate is on the phone and an option of it is chosen (else «no needs» is not «nothing needed») */
export function needsKnown(db: DB, jobId: ID): boolean {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return false;
  if (!job.estimateId) return true;
  const est = db.estimates.find((e) => e.id === job.estimateId);
  return !!est && (!est.doc || est.doc.options.length === 1 || est.doc.options.some((o) => o.id === est.approval?.optionId));
}

/** #5457: two materials of one name in the list of a job say what tells them apart */
function toldApart(rows: JobMaterialRow[]): JobMaterialRow[] {
  const words = apartWords(rows.map((r) => ({ key: r.key, name: r.variant ? `${r.item.name} · ${r.variant.value}` : r.item.name, item: r.item })), tFor("en"));
  return words.size ? rows.map((r) => (words.has(r.key) ? { ...r, apart: words.get(r.key)! } : r)) : rows;
}

/** the line of a draft → its need's key. A line made before the variant was kept says it in its name, as draftsForJob writes it */
function draftKey(db: DB, l: PurchaseOrderLine, needs: ReturnType<typeof needsOfJob>, unset: ReadonlySet<ID>): { itemId: ID; packSize: string | null; key?: string } | undefined {
  const found = lineKey(db, l);
  if (!found) return undefined;
  const { item } = found;
  const named = found.key ? undefined : needs.find((n) => n.item.id === item.id && n.variant && isItemName(item, l.name, ` · ${n.variant.value}`));
  const key = found.key ?? (named ? needKey(item.id, named.variant) : unset.has(item.id) ? needKey(item.id) : undefined);
  const v = found.key ? needs.find((n) => needKey(n.item.id, n.variant) === key)?.variant : named?.variant;
  return { itemId: item.id, packSize: (v && item.variants?.[v.attr]?.[v.value]?.packSize) ?? item.packSize ?? null, ...(key ? { key } : {}) };
}

/** #5457: the name and the note are the same — also when they differ only in which of the module's names of the item they say: a draft written
 *  before a renaming is not rewritten for it (and an older build would write its own words back) */
const sameWords = (db: DB, a: PurchaseOrderLine, b: PurchaseOrderLine): boolean => {
  if (a.name === b.name && a.note === b.note) return true;
  const item = db.catalog.find((c) => c.id === b.catalogItemId);
  if (!item) return false;
  const suffix = b.variant ? ` · ${b.variant.value}` : "";
  return (a.name === b.name || (isItemName(item, a.name, suffix) && isItemName(item, b.name, suffix))) && noteOfItem(item, a.note) === noteOfItem(item, b.note);
};

const sameNum = (a: string | undefined, b: string | undefined) => (a === undefined || b === undefined ? a === b : Number(a) === Number(b));
/** `b` — the line counted now. A variant the server does not take (poLineToRow leaves it out) is never a difference: it would be written for ever */
const same = (db: DB, a: PurchaseOrderLine, b: PurchaseOrderLine) =>
  (["catalogItemId", "unit", "checkPack", "supplierSku"] as const).every((k) => a[k] === b[k]) && sameWords(db, a, b) &&
  (b.costCents === undefined || a.costCents === b.costCents) && sameNum(a.qty, b.qty) && sameNum(a.bomQty, b.bomQty) && sameNum(a.packSize, b.packSize) &&
  (!a.itemUnit || !b.itemUnit || a.itemUnit.trim().toLowerCase() === b.itemUnit.trim().toLowerCase()) &&
  (!b.variant || !variantFits(b.variant) || (a.variant?.attr === b.variant.attr && a.variant.value === b.variant.value));

const samePack = (a: Pick<PurchaseOrderLine, "packSize" | "unit">, b: Pick<PurchaseOrderLine, "packSize" | "unit">) => a.unit === b.unit && Number(a.packSize ?? "1") === Number(b.packSize ?? "1");
/** the line as it is counted now, in the place of the old one. The price of the same pack stays (a person may have typed it): another
 *  quantity is not another price. Another pack with no price to be told here (no right to see them, the item has none) — another line: the
 *  server's price of the old pack would stay with this one. It reads «no price» until someone who sees prices counts it */
const recounted = (l: PurchaseOrderLine, t: Target, newId: () => ID): PurchaseOrderLine => {
  const pack = samePack(l, t.line);
  const costCents = pack ? l.costCents ?? t.line.costCents : t.line.costCents;
  // the item has no pack size any more: a save never clears the one the server keeps — another line too
  const other = (!pack && costCents === undefined) || (l.packSize !== undefined && t.line.packSize === undefined);
  return { ...t.line, id: other ? newId() : l.id, position: l.position, receivedQty: l.receivedQty, ...(costCents !== undefined ? { costCents } : {}) };
};

export interface PlanOptions {
  withCosts: boolean;
  words?: OrderWords;
  newId: () => ID;
  /** new drafts only for lines that move to another supplier, none for what is in no draft yet */
  noNew?: boolean;
  /** a line of `elsewhere` a person said to move */
  move?: ID;
}

export function planJobOrders(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], o: PlanOptions): JobOrderPlan {
  const needs = needsOfJob(db, jobId, moduleLines);
  const unset = unsetItems(needs);
  const rows = toldApart(jobMaterialRows(db, jobId, moduleLines));
  const targets = targetsOf(db, jobId, moduleLines, rows, o);
  // needs with a quantity that is not one: nothing is known about them, their lines stay
  const unreadable = unreadableNeeds(db, jobId, moduleLines);
  // #5533: a draft of before the job was completed is left as it is, and nothing is put into it
  const all = ordersOfJob(db, jobId).filter((x) => x.status === "draft").sort((a, b) => (a.id < b.id ? -1 : 1));
  const drafts = all.filter((x) => !keptDraft(db, x));
  const lines = new Map<ID, PurchaseOrderLine[]>(drafts.map((d) => [d.id, [...d.lines].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))]));
  const held = new Map<string, Held[]>();
  const noVariant: DraftNoVariant[] = [];
  const elsewhere: DraftElsewhere[] = [];
  for (const order of drafts) for (const line of lines.get(order.id)!) {
    const k = draftKey(db, line, needs, unset);
    if (!k) continue;
    if (!k.key) {
      const ask = variantAsk(db.catalog.find((c) => c.id === k.itemId)!);
      if (ask) noVariant.push({ orderId: order.id, lineId: line.id, catalogItemId: k.itemId, name: lineTitle(order, line, db.catalog), qty: line.qty, unit: line.unit, ...ask });
      continue;
    }
    held.set(k.key, [...(held.get(k.key) ?? []), { order, line, kind: line.bomQty === undefined ? "added" : lineIsCounted(line, k.packSize) ? "counted" : "changed" }]);
  }
  const gone: string[] = [];
  const behind: DraftBehind[] = [];
  const removed = new Map<ID, ID[]>();
  const drop = (h: Held) => {
    lines.set(h.order.id, lines.get(h.order.id)!.filter((l) => l.id !== h.line.id));
    removed.set(h.order.id, [...(removed.get(h.order.id) ?? []), h.line.id]);
  };
  const tell = (h: Held, key: string, t?: Target) => behind.push({ orderId: h.order.id, lineId: h.line.id, key, name: lineTitle(h.order, h.line, db.catalog), qty: h.line.qty, now: t?.line.qty ?? "0", unit: t?.line.unit ?? h.line.unit });
  const rowOf = new Map(rows.map((r) => [r.key, r]));
  const make = new Map<string, DraftGroup>();
  /** into the supplier's draft, else a new one */
  const put = (supplierId: ID | undefined, line: Target["line"], create = true) => {
    const to = drafts.find((d) => (d.supplierId ?? "") === (supplierId ?? ""));
    if (to) {
      const ls = lines.get(to.id)!;
      lines.set(to.id, [...ls, { ...line, id: o.newId(), position: Math.max(-1, ...ls.map((l) => l.position)) + 1 }]);
    } else if (create) {
      const g = make.get(supplierId ?? "") ?? { ...(supplierId ? { supplierId } : {}), lines: [] };
      g.lines.push(line);
      make.set(supplierId ?? "", g);
    }
  };
  /** the material is another supplier's now: its line goes to his draft, with his code and price; a person's number goes with it. That the
   *  item moved is told by its code: the same code (or none) — maybe a person chose this order's supplier, then it is only said */
  const moved = (h: Held, t: Target): boolean => {
    if (t.chosen || (h.order.supplierId ?? "") === (t.supplierId ?? "")) return false;
    const his = h.kind === "changed";
    if ((o.move !== h.line.id && (h.line.supplierSku ?? "") === (t.line.supplierSku ?? "")) || (his && !samePack(h.line, t.line))) {
      elsewhere.push({ orderId: h.order.id, lineId: h.line.id, name: lineTitle(h.order, h.line, db.catalog), ...(t.supplierId ? { supplierId: t.supplierId } : {}) });
      return false;
    }
    drop(h);
    put(t.supplierId, his ? { ...t.line, qty: h.line.qty, bomQty: h.line.bomQty! } : t.line);
    return true;
  };

  // the lines there are
  for (const [key, all] of held) {
    const row = rowOf.get(key);
    // an earlier order is not answered about, or the need cannot be read: what is in the draft stays
    if (row ? !row.ready : unreadable.has(key)) continue;
    const t = targets.get(key);
    // a person's number stays also when nothing is to be ordered («do not order», all of it is our own): it is said — «0 now»
    const changed = all.filter((h) => h.kind === "changed");
    const counted = all.filter((h) => h.kind === "counted");
    // a person's number stands for the material; else the first counted line does. The other counted ones are the same need twice
    const keep = changed.length ? undefined : counted[0];
    for (const h of counted) if (h !== keep) drop(h);
    if (keep && !t) {
      drop(keep);
      if (!row) gone.push(lineTitle(keep.order, keep.line, db.catalog));
    } else if (keep && t && !moved(keep, t)) {
      const next = recounted(keep.line, t, o.newId);
      if (same(db, keep.line, next)) continue;
      const at = lines.get(keep.order.id)!.map((l) => (l.id === keep.line.id ? next : l));
      if (next.id !== keep.line.id) drop(keep);
      lines.set(keep.order.id, at);
    }
    changed.forEach((h, i) => {
      if (i > 0) tell(h, key);
      else if (t && moved(h, t)) return;
      else if (Number(h.line.bomQty) !== Number(t?.line.bomQty ?? "0")) tell(h, key, t);
    });
    const added = all.filter((h) => h.kind === "added");
    // …and what he added himself (a material the job does not need at all is his business)
    if ((t || row) && added.length && !changed.length && !counted.length && added.reduce((a, h) => a + Number(h.line.qty), 0) !== Number(t?.line.qty ?? "0")) tell(added[0]!, key, t);
  }
  // what is in no draft
  for (const [key, t] of targets) if (!held.has(key)) put(t.supplierId, t.line, !o.noNew);
  // a second draft of one supplier with nothing in it: cancelled when this emptied it, after what it says is in the other one; both say
  // something — it stays, and that is said. The only draft of a supplier stays (empty: it cannot be sent) for what comes next
  const head = new Map<ID, Partial<PurchaseOrder>>();
  const after = new Map<ID, NonNullable<DraftChange["after"]>>();
  const spare: JobOrderPlan["spare"] = [];
  const clash = (a?: string, b?: string) => !!a && !!b && a !== b;
  for (const d of drafts) {
    if (lines.get(d.id)!.length) continue;
    const other = drafts.find((x) => x.id !== d.id && (x.supplierId ?? "") === (d.supplierId ?? "") && lines.get(x.id)!.length);
    if (!other) continue;
    const to = { ...other, ...head.get(other.id) };
    if (clash(d.note, to.note) || clash(d.neededOn, to.neededOn) || d.fulfillment !== to.fulfillment || clash(d.deliverTo, to.deliverTo)) {
      spare.push({ orderId: d.id, other: other.id });
      continue;
    }
    if (!removed.has(d.id)) continue;
    const says = { ...(d.note ? { note: d.note } : {}), ...(d.neededOn ? { neededOn: d.neededOn } : {}) };
    if ((d.note && !to.note) || (d.neededOn && !to.neededOn)) head.set(other.id, { ...head.get(other.id), ...says });
    head.set(d.id, { status: "cancelled" });
    if (Object.keys(says).length) after.set(d.id, { orderId: other.id, ...says });
  }
  const change = drafts.flatMap((d): DraftChange[] => {
    const next = lines.get(d.id)!;
    const out = removed.get(d.id) ?? [];
    const h = head.get(d.id);
    if (!h && !out.length && next.length === d.lines.length && next.every((l) => d.lines.includes(l))) return [];
    const a = after.get(d.id);
    return [{ order: { ...d, ...h, lines: next }, removed: out, ...(a ? { after: a } : {}) }];
  }).sort((a, b) => Number(a.order.status === "cancelled") - Number(b.order.status === "cancelled"));
  const cancelled = new Set(change.filter((c) => c.order.status === "cancelled").map((c) => c.order.id));
  const extra = ordersOfJob(db, jobId).filter((x) => x.status !== "draft" && x.status !== "cancelled").flatMap((x) => x.lines.flatMap((l): OrderedExtra[] => {
    // only what the app counted for this job: what a person added himself was never a need of it
    const k = l.bomQty !== undefined ? draftKey(db, l, needs, unset)?.key : undefined;
    if (!k || rowOf.has(k) || unreadable.has(k)) return [];
    return [{ orderId: x.id, lineId: l.id, ...(x.number ? { number: x.number } : {}), name: lineTitle(x, l, db.catalog), qty: l.qty, unit: l.unit }];
  }));
  return {
    rows, change, make: [...make.values()], behind, gone, extra, noVariant, elsewhere, spare, unreadable: [...unreadable.values()],
    open: [...drafts.filter((d) => !cancelled.has(d.id) && lines.get(d.id)!.length), ...all.filter((d) => !lines.has(d.id) && d.lines.length)].map((d) => d.id),
  };
}

/** the line of each material to order now, by its key; nothing for one whose earlier order is not answered about */
function targetsOf(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], rows: JobMaterialRow[], o: PlanOptions): Map<string, Target> {
  const toOrder = new Map(rows.filter((r) => r.ready && Number(r.order) > 0).map((r) => [r.key, r.order]));
  return new Map(draftsForJob(db, jobId, moduleLines, o.withCosts, o.words, toOrder)
    .flatMap((g) => g.lines.map((line) => {
      const by = g.supplierId ? { id: g.supplierId } : supplierOf(db, jobId, db.catalog.find((c) => c.id === line.catalogItemId)!, line.variant);
      return [needKey(line.catalogItemId!, line.variant), { line, ...(by.id ? { supplierId: by.id } : {}), ...("chosen" in by ? { chosen: true as const } : {}) }] as const;
    })));
}

/** a line the app does not change by itself (DraftBehind), as the person said: «update» — the number the job needs now (none — the line
 *  goes); «keep» — his number stays, and is not asked about until the need changes again. null — nothing of the kind there */
export function settledLine(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], o: PlanOptions, orderId: ID, lineId: ID, how: "update" | "keep"): DraftChange | null {
  const order = (db.purchaseOrders ?? []).find((x) => x.id === orderId);
  const line = order?.lines.find((l) => l.id === lineId);
  const plan = planJobOrders(db, jobId, moduleLines, o);
  const b = plan.behind.find((x) => x.orderId === orderId && x.lineId === lineId);
  if (!order || !line || !b) return null;
  const t = b.now === "0" ? undefined : targetsOf(db, jobId, moduleLines, plan.rows, o).get(b.key);
  if (how === "update" && !t) return { order: { ...order, lines: order.lines.filter((l) => l.id !== lineId) }, removed: [lineId] };
  const next = how === "update" ? recounted(line, t!, o.newId) : { ...line, bomQty: t?.line.bomQty ?? "0" };
  return { order: { ...order, lines: order.lines.map((l) => (l.id === lineId ? next : l)) }, removed: next.id === lineId ? [] : [lineId] };
}

/** the materials a person took out of a draft («basket» = «do not order», §3.1): their lines are gone from every draft of the job, the job
 *  needs them and they are not refused yet. `db` — before the save. `blocked` — the need cannot be counted whole now (the store's draftsRefused): a
 *  line the app counted then says by itself how much is refused (`units`, refuseUnits) — else the next count would bring it back */
export function droppedNeeds(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], prev: PurchaseOrder, next: PurchaseOrder, blocked = false): { catalogItemId: ID; variant?: { attr: string; value: string }; units?: string }[] {
  const needs = needsOfJob(db, jobId, moduleLines);
  const unset = unsetItems(needs);
  // #5533: a draft of before the job was completed: what is taken out of it says nothing of what was agreed since, nor does what is in it
  if (keptDraft(db, prev)) return [];
  const keys = (ls: readonly PurchaseOrderLine[]) => new Set(ls.flatMap((l) => draftKey(db, l, needs, unset)?.key ?? []));
  const left = keys([...next.lines, ...ordersOfJob(db, jobId).filter((x) => x.status === "draft" && x.id !== next.id && !keptDraft(db, x)).flatMap((x) => x.lines)]);
  const taken = prev.lines.filter((l) => !next.lines.some((x) => x.id === l.id));
  const out = keys(taken);
  const told = new Map<string, { catalogItemId: ID; variant?: { attr: string; value: string }; units: string }>();
  if (blocked) for (const l of taken) {
    const f = l.bomQty !== undefined && Number(l.bomQty) > 0 ? lineKey(db, l) : undefined;
    if (!f?.key || left.has(f.key)) continue;
    const variant = keyVariant(f.key);
    told.set(f.key, { catalogItemId: f.item.id, ...(variant ? { variant } : {}), units: sumQty([told.get(f.key)?.units ?? "0", l.bomQty!]) });
  }
  return [...told.values(), ...jobMaterialRows(db, jobId, moduleLines).filter((r) => !told.has(r.key) && out.has(r.key) && !left.has(r.key) && !r.skipped && (!r.ready || Number(r.order) > 0))
    .map((r) => ({ catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }))];
}

/** what the app changed in a draft, for the queue (ops.ts PoAuto): the lines changed or new, and every line it changed or took out as it was */
export const draftChangeOf = (jobId: ID, prev: PurchaseOrder, next: PurchaseOrder, after?: DraftChange["after"]) => ({
  jobId, lines: next.lines.filter((l) => !prev.lines.includes(l)).map((l) => l.id), seen: prev.lines.filter((l) => !next.lines.includes(l)), ...(after ? { after } : {}),
});
