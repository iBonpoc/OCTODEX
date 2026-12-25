/**
 * #5432 prototype: deleting into «Корзина» (spec 38 §4). Pure: why a record cannot be deleted, moving it there and back.
 * Demo only — the server part (deleted_at, functions by kind) is not called here.
 */
import type { DB, ID, TrashEntry } from "@/data/types";

/** how long a deleted record can be brought back (spec 38 §0 п.2) */
export const TRASH_DAYS = 30;

export type TrashKind = TrashEntry["kind"];
export type TrashRef = { kind: TrashKind; id: ID };
export type TrashBlock = "signed" | "sentOnce" | "hasEstimate" | "booked" | "hasDocs";

/** null — may be deleted; else the reason (spec 38 §4.3, the same codes) */
export function trashBlock(db: DB, ref: TrashRef): TrashBlock | null {
  if (ref.kind === "estimate") {
    const e = db.estimates.find((x) => x.id === ref.id);
    if (!e) return null;
    if (e.status === "approved" || e.status === "awaiting_countersign") return "signed";
    return e.status !== "draft" || e.sentAt ? "sentOnce" : null;
  }
  if (ref.kind === "customer") {
    const has = (list: { customerId?: ID }[]) => list.some((x) => x.customerId === ref.id);
    return has(db.leads) || has(db.estimates) || has(db.jobs) || has(db.invoices) || has(db.payments) ? "hasDocs" : null;
  }
  if (db.estimates.some((e) => e.leadId === ref.id)) return "hasEstimate";
  const booked = db.leads.find((l) => l.id === ref.id)?.status === "booked";
  return booked || db.visits.some((v) => v.kind === "inspection" && v.leadId === ref.id) ? "booked" : null;
}

export function moveToTrash(db: DB, refs: TrashRef[], at: string): DB {
  const gone = refs.filter((r) => !trashBlock(db, r));
  const entries: TrashEntry[] = gone.flatMap((r): TrashEntry[] => {
    const base = { id: `trash-${r.id}`, at, byId: db.me };
    if (r.kind === "estimate") {
      const record = db.estimates.find((x) => x.id === r.id);
      return record ? [{ ...base, kind: "estimate", record }] : [];
    }
    if (r.kind === "customer") {
      const c = db.customers.find((x) => x.id === r.id);
      return c ? [{ ...base, kind: "customer", record: c, properties: db.properties.filter((x) => x.customerId === r.id) }] : [];
    }
    const record = db.leads.find((x) => x.id === r.id);
    return record ? [{ ...base, kind: "lead", record }] : [];
  });
  const has = (kind: TrashKind, id: ID) => entries.some((x) => x.kind === kind && x.record.id === id);
  return { ...db, customers: db.customers.filter((x) => !has("customer", x.id)), properties: db.properties.filter((x) => !has("customer", x.customerId)), estimates: db.estimates.filter((x) => !has("estimate", x.id)), leads: db.leads.filter((x) => !has("lead", x.id)), trash: [...entries, ...(db.trash ?? [])] };
}

export function restoreFromTrash(db: DB, entryId: ID): DB {
  const t = db.trash?.find((x) => x.id === entryId);
  if (!t) return db;
  const trash = (db.trash ?? []).filter((x) => x.id !== entryId);
  if (t.kind === "customer") return { ...db, trash, customers: [...db.customers, t.record], properties: [...db.properties, ...t.properties] };
  return t.kind === "estimate" ? { ...db, trash, estimates: [...db.estimates, t.record] } : { ...db, trash, leads: [...db.leads, t.record] };
}

/** whole days left to bring it back; 0 — not shown any more */
export const trashDaysLeft = (at: string, now: number): number => Math.max(0, TRASH_DAYS - Math.floor((now - Date.parse(at)) / 86_400_000));
