/**
 * What the drafts of a job are to become (docs/specs/90 §3.1, §3.9, #5318 PR 90-3): the job's needs − our own − ordered already, against the
 * lines the drafts have. A line as the app counted it follows the need; one a person changed or added is his — it is never touched, only
 * said that the number is another now. A sent order is never changed: what is missing goes into a draft. Two drafts of one material (two
 * phones without a network, an older app) become one. The same on every phone: nothing here depends on who asks. Pure.
 */
import type { DB, ID, PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { jobMaterialRows, lineKey, unsetItems, type JobMaterialRow } from "./jobMaterials";
import { needKey, variantFits } from "./jobMaterialRecord";
import { draftsForJob, lineIsCounted, needsOfJob, needUnits, ordersOfJob, type DraftGroup, type ModulePurchaseLine, type OrderWords } from "./purchaseOrders";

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
export interface JobOrderPlan {
  rows: JobMaterialRow[];
  /** the drafts as they are to be, only the ones that change; `removed` — their lines taken out */
  change: { order: PurchaseOrder; removed: ID[] }[];
  /** new drafts, a supplier each */
  make: DraftGroup[];
  /** the open drafts these materials are in (after the change), the oldest first */
  open: ID[];
  behind: DraftBehind[];
  /** lines taken out because the job does not need the material any more */
  gone: string[];
  extra: OrderedExtra[];
}

type Target = { line: DraftGroup["lines"][number]; supplierId?: ID };
type Held = { order: PurchaseOrder; line: PurchaseOrderLine; kind: "counted" | "changed" | "added" };

/** what the job needs can be told: its estimate is on the phone and an option of it is chosen (else «no needs» is not «nothing needed») */
export function needsKnown(db: DB, jobId: ID): boolean {
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job) return false;
  if (!job.estimateId) return true;
  const est = db.estimates.find((e) => e.id === job.estimateId);
  return !!est && (!est.doc || est.doc.options.length === 1 || est.doc.options.some((o) => o.id === est.approval?.optionId));
}

/** the line of a draft → its need's key. A line made before the variant was kept says it in its name, as draftsForJob writes it */
function draftKey(db: DB, l: PurchaseOrderLine, needs: ReturnType<typeof needsOfJob>, unset: ReadonlySet<ID>): { itemId: ID; packSize: string | null; key?: string } | undefined {
  const found = lineKey(db, l);
  if (!found) return undefined;
  const { item } = found;
  const named = found.key ? undefined : needs.find((n) => n.item.id === item.id && n.variant && l.name === `${item.name} · ${n.variant.value}`);
  const key = found.key ?? (named ? needKey(item.id, named.variant) : unset.has(item.id) ? needKey(item.id) : undefined);
  const v = found.key ? needs.find((n) => needKey(n.item.id, n.variant) === key)?.variant : named?.variant;
  return { itemId: item.id, packSize: (v && item.variants?.[v.attr]?.[v.value]?.packSize) ?? item.packSize ?? null, ...(key ? { key } : {}) };
}

const sameNum = (a: string | undefined, b: string | undefined) => (a === undefined || b === undefined ? a === b : Number(a) === Number(b));
/** `b` — the line counted now. A variant the server does not take (poLineToRow leaves it out) is never a difference: it would be written for ever */
const same = (a: PurchaseOrderLine, b: PurchaseOrderLine) =>
  (["catalogItemId", "name", "unit", "checkPack", "note", "supplierSku"] as const).every((k) => a[k] === b[k]) &&
  sameNum(a.qty, b.qty) && sameNum(a.bomQty, b.bomQty) && sameNum(a.packSize, b.packSize) &&
  (!b.variant || !variantFits(b.variant) || (a.variant?.attr === b.variant.attr && a.variant.value === b.variant.value));

/** the line as it is counted now, in the place of the old one; its cost stays when it is not counted here (who does not see costs) */
const recounted = (l: PurchaseOrderLine, t: Target): PurchaseOrderLine =>
  ({ ...(l.costCents !== undefined ? { costCents: l.costCents } : {}), ...t.line, id: l.id, position: l.position, receivedQty: l.receivedQty });

export interface PlanOptions {
  withCosts: boolean;
  words?: OrderWords;
  newId: () => ID;
}

export function planJobOrders(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], o: PlanOptions): JobOrderPlan {
  const needs = needsOfJob(db, jobId, moduleLines);
  const unset = unsetItems(needs);
  const rows = jobMaterialRows(db, jobId, moduleLines);
  const targets = targetsOf(db, jobId, moduleLines, rows, o);
  // needs with a quantity that is not one: nothing is known about them, their lines stay
  const broken = new Set(needs.filter((n) => { try { needUnits(n); return false; } catch { return true; } }).map((n) => needKey(n.item.id, n.variant)));
  const drafts = ordersOfJob(db, jobId).filter((x) => x.status === "draft")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
  const lines = new Map<ID, PurchaseOrderLine[]>(drafts.map((d) => [d.id, [...d.lines].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))]));
  const held = new Map<string, Held[]>();
  const unclear = new Set<ID>();
  for (const order of drafts) for (const line of lines.get(order.id)!) {
    const k = draftKey(db, line, needs, unset);
    if (!k) continue;
    if (!k.key) { unclear.add(k.itemId); continue; }
    held.set(k.key, [...(held.get(k.key) ?? []), { order, line, kind: line.bomQty === undefined ? "added" : lineIsCounted(line, k.packSize) ? "counted" : "changed" }]);
  }
  const gone: string[] = [];
  const behind: DraftBehind[] = [];
  const removed = new Map<ID, ID[]>();
  const drop = (h: Held) => {
    lines.set(h.order.id, lines.get(h.order.id)!.filter((l) => l.id !== h.line.id));
    removed.set(h.order.id, [...(removed.get(h.order.id) ?? []), h.line.id]);
  };
  const tell = (h: Held, key: string, t?: Target) => behind.push({ orderId: h.order.id, lineId: h.line.id, key, name: h.line.name, qty: h.line.qty, now: t?.line.qty ?? "0", unit: t?.line.unit ?? h.line.unit });
  const rowOf = new Map(rows.map((r) => [r.key, r]));

  // the lines there are
  for (const [key, all] of held) {
    const row = rowOf.get(key);
    // an earlier order is not answered about, or the need cannot be read: what is in the draft stays
    if (row ? !row.ready : broken.has(key)) continue;
    const t = targets.get(key);
    // «do not order» said about it — his own number goes too; what he adds by hand after that stays
    const changed = all.filter((h) => h.kind === "changed" && !(row?.skipped && (drop(h), true)));
    const counted = all.filter((h) => h.kind === "counted");
    // a person's number stands for the material; else the first counted line does. The other counted ones are the same need twice
    const keep = changed.length ? undefined : counted[0];
    for (const h of counted) if (h !== keep) drop(h);
    if (keep && !t) {
      drop(keep);
      if (!row) gone.push(keep.line.name);
    } else if (keep && t) {
      const next = recounted(keep.line, t);
      if (same(keep.line, next)) continue;
      // the item has no pack size any more: a save never clears the one the server keeps, so another line takes the place
      if (keep.line.packSize !== undefined && next.packSize === undefined) {
        const at = lines.get(keep.order.id)!.map((l) => (l.id === keep.line.id ? { ...next, id: o.newId() } : l));
        drop(keep);
        lines.set(keep.order.id, at);
      } else lines.set(keep.order.id, lines.get(keep.order.id)!.map((l) => (l.id === keep.line.id ? next : l)));
    }
    changed.forEach((h, i) => {
      if (i > 0) tell(h, key);
      else if (Number(h.line.bomQty) !== Number(t?.line.bomQty ?? "0")) tell(h, key, t);
    });
    const added = all.filter((h) => h.kind === "added");
    if (t && added.length && !changed.length && !counted.length && added.reduce((a, h) => a + Number(h.line.qty), 0) !== Number(t.line.qty)) tell(added[0]!, key, t);
  }
  // what is in no draft: into the supplier's oldest one, else a new one
  const make = new Map<string, DraftGroup>();
  for (const [key, t] of targets) {
    if (held.has(key) || unclear.has(rowOf.get(key)!.item.id)) continue;
    const to = drafts.find((d) => (d.supplierId ?? "") === (t.supplierId ?? ""));
    if (to) lines.set(to.id, [...lines.get(to.id)!, { ...t.line, id: o.newId(), position: 0 }]);
    else {
      const g = make.get(t.supplierId ?? "") ?? { ...(t.supplierId ? { supplierId: t.supplierId } : {}), lines: [] };
      g.lines.push(t.line);
      make.set(t.supplierId ?? "", g);
    }
  }
  const change = drafts.flatMap((d) => {
    const next = lines.get(d.id)!;
    const out = removed.get(d.id) ?? [];
    if (!out.length && next.length === d.lines.length && next.every((l) => d.lines.includes(l))) return [];
    // the second draft of one supplier with nothing left in it goes; the only one stays (empty: it cannot be sent) for what comes next
    const spare = !next.length && drafts.some((x) => x.id !== d.id && (x.supplierId ?? "") === (d.supplierId ?? "") && lines.get(x.id)!.length);
    return [{ order: { ...d, ...(spare ? { status: "cancelled" as const } : {}), lines: next.map((l, position) => (l.position === position ? l : { ...l, position })) }, removed: out }];
  });
  const cancelled = new Set(change.filter((c) => c.order.status === "cancelled").map((c) => c.order.id));
  const extra = ordersOfJob(db, jobId).filter((x) => x.status !== "draft" && x.status !== "cancelled").flatMap((x) => x.lines.flatMap((l): OrderedExtra[] => {
    // only what the app counted for this job: what a person added himself was never a need of it
    const k = l.bomQty !== undefined ? draftKey(db, l, needs, unset)?.key : undefined;
    if (!k || rowOf.has(k) || broken.has(k)) return [];
    return [{ orderId: x.id, lineId: l.id, ...(x.number ? { number: x.number } : {}), name: l.name, qty: l.qty, unit: l.unit }];
  }));
  return {
    rows, change, make: [...make.values()], behind, gone, extra,
    open: drafts.filter((d) => !cancelled.has(d.id) && lines.get(d.id)!.length).map((d) => d.id),
  };
}

/** the line of each material to order now, by its key; nothing for one whose earlier order is not answered about */
function targetsOf(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], rows: JobMaterialRow[], o: PlanOptions): Map<string, Target> {
  const toOrder = new Map(rows.filter((r) => r.ready && Number(r.order) > 0).map((r) => [r.key, r.order]));
  return new Map(draftsForJob(db, jobId, moduleLines, o.withCosts, o.words, toOrder)
    .flatMap((g) => g.lines.map((line) => [needKey(line.catalogItemId!, line.variant), { line, ...(g.supplierId ? { supplierId: g.supplierId } : {}) }] as const)));
}

/** a line the app does not change by itself (DraftBehind), as the person said: «update» — the number the job needs now (none — the line
 *  goes); «keep» — his number stays, and is not asked about until the need changes again. null — nothing of the kind there */
export function settledLine(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], o: PlanOptions, orderId: ID, lineId: ID, how: "update" | "keep"): { order: PurchaseOrder; removed: ID[] } | null {
  const order = (db.purchaseOrders ?? []).find((x) => x.id === orderId);
  const line = order?.lines.find((l) => l.id === lineId);
  const plan = planJobOrders(db, jobId, moduleLines, o);
  const b = plan.behind.find((x) => x.orderId === orderId && x.lineId === lineId);
  if (!order || !line || !b) return null;
  const t = b.now === "0" ? undefined : targetsOf(db, jobId, moduleLines, plan.rows, o).get(b.key);
  if (how === "update" && !t) return { order: { ...order, lines: order.lines.filter((l) => l.id !== lineId).map((l, position) => ({ ...l, position })) }, removed: [lineId] };
  const next = how === "update" ? recounted(line, t!) : { ...line, bomQty: t?.line.bomQty ?? "0" };
  return { order: { ...order, lines: order.lines.map((l) => (l.id === lineId ? next : l)) }, removed: [] };
}

/** the materials a person took out of a draft («basket» = «do not order», §3.1): their lines are gone from every draft of the job, the job
 *  needs them and they are not refused yet. `db` — before the save */
export function droppedNeeds(db: DB, jobId: ID, moduleLines: ModulePurchaseLine[], prev: PurchaseOrder, next: PurchaseOrder): { catalogItemId: ID; variant?: { attr: string; value: string } }[] {
  const needs = needsOfJob(db, jobId, moduleLines);
  const unset = unsetItems(needs);
  const keys = (ls: readonly PurchaseOrderLine[]) => new Set(ls.flatMap((l) => draftKey(db, l, needs, unset)?.key ?? []));
  const left = keys([...next.lines, ...ordersOfJob(db, jobId).filter((x) => x.status === "draft" && x.id !== next.id).flatMap((x) => x.lines)]);
  const out = keys(prev.lines.filter((l) => !next.lines.some((x) => x.id === l.id)));
  return jobMaterialRows(db, jobId, moduleLines).filter((r) => out.has(r.key) && !left.has(r.key) && !r.skipped && (!r.ready || Number(r.order) > 0))
    .map((r) => ({ catalogItemId: r.item.id, ...(r.variant ? { variant: r.variant } : {}) }));
}
