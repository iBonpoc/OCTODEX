/**
 * «Удалить» and «Корзина» (#5432, docs/specs/38-deletion.md §4, DS §12.2а, Б13 п.2). Pure: who may delete, why a record cannot be
 * deleted, moving it into «Корзина» and back on the phone. The server decides (`public.trash_items`, `trash_restore`): these are its rules
 * (`app.trash_reason`), asked on what the phone knows — a refusal comes back as a card (data/outboxRejected.ts).
 */
import { moduleMeasured } from "@/modules/registry";
import { meIsSub } from "@/nav/sections";
import { shortAddress } from "@/features/shortAddress";
import type { CatalogItem, Customer, DB, Estimate, Expense, ID, Lead, Property, Role, Task, TrashEntry, TrashKind } from "@/data/types";

/** how long a deleted record can be brought back (spec 38 §0 п.2; the server's `app.trash_days`) */
export const TRASH_DAYS = 30;

export type TrashBlock = "signed" | "sentOnce" | "hasEstimate" | "booked" | "wasBooked" | "measured" | "hasDocs";

/** null — may be deleted; else the reason (spec 38 §4.3) */
export function trashBlock(db: DB, kind: TrashKind, id: ID): TrashBlock | null {
  if (kind === "estimate") {
    const e = db.estimates.find((x) => x.id === id);
    if (!e) return null;
    if (e.status === "approved" || e.status === "awaiting_countersign") return "signed";
    // sent once and changed since is a draft again — the client has seen it
    return e.status !== "draft" || e.sentAt ? "sentOnce" : null;
  }
  if (kind === "customer") {
    const has = (list: readonly { customerId?: ID }[] | undefined) => !!list?.some((x) => x.customerId === id);
    const places = new Set(db.properties.filter((p) => p.customerId === id).map((p) => p.id));
    const visited = [...db.visits, ...(db.cancelledVisits ?? [])].some((v) => !!v.propertyId && places.has(v.propertyId));
    return has(db.leads) || has(db.estimates) || has(db.jobs) || has(db.cancelledJobs) || has(db.invoices) || has(db.payments) || visited || moduleMeasured(db, { propertyIds: [...places] }) ? "hasDocs" : null;
  }
  if (kind === "lead") {
    if (db.estimates.some((e) => e.leadId === id)) return "hasEstimate";
    if (db.visits.some((v) => v.leadId === id) || db.leads.find((l) => l.id === id)?.status === "booked") return "booked";
    // a cancelled visit is a document too: the lead is only closed
    if (db.cancelledVisits?.some((v) => v.leadId === id)) return "wasBooked";
    return moduleMeasured(db, { leadId: id }) ? "measured" : null;
  }
  return null;
}

/** who added it, as the phone knows (a task and a client of an older build — not known: only the office deletes them) */
function authorOf(db: DB, kind: TrashKind, id: ID): ID | undefined {
  if (kind === "estimate") return db.estimates.find((x) => x.id === id)?.createdBy;
  if (kind === "lead") return db.leads.find((x) => x.id === id)?.createdBy;
  if (kind === "customer") return db.customers.find((x) => x.id === id)?.createdBy;
  if (kind === "task") return db.tasks.find((x) => x.id === id)?.createdBy;
  if (kind === "expense") return db.expenses.find((x) => x.id === id)?.memberId;
  return undefined;
}

/** the owner, the admin, the office — any record; the others — only what they added (founder 11.11; `app.trash_own_ok`). No — no «Удалить» at all */
export function canTrash(db: DB, role: Role, kind: TrashKind, id: ID): boolean {
  if (role === "director" || role === "dispatcher") return true;
  const by = authorOf(db, kind, id);
  if (!by || by !== db.me || kind === "catalog_item") return false;
  if (role === "sales") return true;
  if (kind === "customer") return false;
  if (!meIsSub(db)) return true;
  return kind === "task" && db.tasks.find((x) => x.id === id)?.subjectType !== "lead";
}

const sameTask = (kind: TrashKind, id: ID, places: ReadonlySet<ID>) => (k: Task) =>
  (k.subjectType === kind && k.subjectId === id) || (kind === "customer" && k.subjectType === "property" && places.has(k.subjectId));

/** into «Корзина»: what goes is kept whole in its entry; what cannot be deleted stays. The tasks of the record go with it, as on the server */
export function moveToTrash(db: DB, kind: TrashKind, ids: readonly ID[], at: string, role: Role): DB {
  let out = db;
  for (const id of ids) {
    if (trashBlock(out, kind, id)) continue;
    const entry = entryOf(out, kind, id, at, role);
    if (!entry) continue;
    const gone = new Set(Object.values(entry.kept!).flatMap((list) => (list as { id: ID }[]).map((x) => x.id)));
    const next: DB = { ...out, trash: [entry, ...(out.trash ?? []).filter((x) => x.id !== entry.id)] };
    for (const key of Object.keys(entry.kept!) as (keyof NonNullable<TrashEntry["kept"]>)[]) (next as unknown as Record<string, unknown>)[key] = (out[key] as { id: ID }[]).filter((x) => !gone.has(x.id));
    out = next;
  }
  return out;
}

const placeOf = (p?: Pick<Property, "address" | "city">) => (p ? shortAddress(p.address, p.city) : undefined);
export const trashId = (id: ID): ID => `trash-${id}`;

function entryOf(db: DB, kind: TrashKind, id: ID, at: string, role: Role): TrashEntry | null {
  const places = kind === "customer" ? db.properties.filter((p) => p.customerId === id) : [];
  // another person's task is not a technician's to remove: it stays (the server's app.trash_note_row)
  const mine = (k: Task) => role !== "tech" || k.createdBy === db.me;
  const tasks = kind === "customer" || kind === "lead" || kind === "estimate" ? db.tasks.filter((k) => sameTask(kind, id, new Set(places.map((p) => p.id)))(k) && mine(k)) : [];
  const base = { id: trashId(id), kind, objectId: id, at, byId: db.me };
  const withTasks = tasks.length ? { tasks } : {};
  const clean = (x: TrashEntry): TrashEntry => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== "")) as unknown as TrashEntry;
  switch (kind) {
    case "estimate": {
      const e = db.estimates.find((x) => x.id === id);
      return e ? clean({ ...base, label: e.title || e.number || "", place: placeOf(db.properties.find((p) => p.id === e.propertyId)), customerId: e.customerId, leadId: e.leadId, kept: { estimates: [e], ...withTasks } }) : null;
    }
    case "lead": {
      const l = db.leads.find((x) => x.id === id);
      return l ? clean({ ...base, label: l.name, place: placeOf(l.address ? { address: l.address, city: l.city } : undefined) ?? l.city, customerId: l.customerId, kept: { leads: [l], ...withTasks } }) : null;
    }
    case "customer": {
      const c = db.customers.find((x) => x.id === id);
      return c ? clean({ ...base, label: c.name, place: placeOf(places[0]), kept: { customers: [c], ...(places.length ? { properties: places } : {}), ...withTasks } }) : null;
    }
    case "task": {
      const k = db.tasks.find((x) => x.id === id);
      return k ? clean({ ...base, label: k.title, ...(k.subjectType === "lead" ? { leadId: k.subjectId } : k.subjectType === "customer" ? { customerId: k.subjectId } : {}), kept: { tasks: [k] } }) : null;
    }
    case "expense": {
      const x = db.expenses.find((y) => y.id === id);
      return x ? clean({ ...base, label: x.vendor, amountCents: x.amountCents, kept: { expenses: [x] } }) : null;
    }
    case "catalog_item": {
      const it = db.catalog.find((x) => x.id === id);
      return it ? clean({ ...base, label: it.name, kept: { catalog: [it] } }) : null;
    }
  }
}

/** what it stands on is in «Корзина» too: that one first (the server's parentDeleted) */
export function trashParent(db: Pick<DB, "trash" | "leads" | "customers">, x: TrashEntry): "lead" | "customer" | null {
  const there = (id?: ID) => !!id && !!db.trash?.some((y) => y.objectId === id);
  if (there(x.customerId) || (x.parent === "customer" && !db.customers.some((c) => c.id === x.customerId))) return "customer";
  if (there(x.leadId) || (x.parent === "lead" && !db.leads.some((l) => l.id === x.leadId))) return "lead";
  return null;
}

/** back in its place; an entry read from the server has no record here — it only leaves «Корзина», the record comes with the next read */
export function restoreFromTrash(db: DB, objectId: ID): DB {
  const x = db.trash?.find((y) => y.objectId === objectId);
  if (!x || trashParent(db, x)) return db;
  const out: DB = { ...db, trash: db.trash!.filter((y) => y !== x) };
  const k = x.kept;
  if (!k) return out;
  const add = <T extends { id: ID }>(list: readonly T[] | undefined, back: readonly T[] | undefined, first?: boolean): T[] => {
    const here = list ?? [];
    const more = (back ?? []).filter((r) => !here.some((y) => y.id === r.id));
    return first ? [...more, ...here] : [...here, ...more];
  };
  if (k.estimates) out.estimates = add<Estimate>(db.estimates, k.estimates);
  if (k.leads) out.leads = add<Lead>(db.leads, k.leads, true);
  if (k.customers) out.customers = add<Customer>(db.customers, k.customers);
  if (k.properties) out.properties = add<Property>(db.properties, k.properties);
  if (k.tasks) out.tasks = add<Task>(db.tasks, k.tasks);
  if (k.expenses) out.expenses = add<Expense>(db.expenses, k.expenses, true);
  if (k.catalog) out.catalog = add<CatalogItem>(db.catalog, k.catalog);
  return out;
}

/** whole days left to bring it back; 0 — not shown any more */
export const trashDaysLeft = (at: string, now: number): number => Math.max(0, TRASH_DAYS - Math.floor(Math.max(0, now - Date.parse(at)) / 86_400_000));

/** what this person sees in «Корзина», the newest first: the owner and the office — all, the others — what they deleted; not older than 30 days */
export const trashShown = (db: Pick<DB, "trash" | "me">, role: Role, now: number): TrashEntry[] =>
  (db.trash ?? []).filter((x) => trashDaysLeft(x.at, now) > 0 && (role === "director" || role === "dispatcher" || x.byId === db.me)).sort((a, b) => b.at.localeCompare(a.at));

/** #5513: the ids of estimates that are in «Корзина», as long as the server keeps them: a new estimate never takes one */
export const trashedEstimateIds = (db: Pick<DB, "trash" | "trashedEstimates">): ID[] => [...(db.trashedEstimates ?? []), ...(db.trash ?? []).filter((x) => x.kind === "estimate").map((x) => x.objectId)];

/** after a read: «Корзина» of the server with the records this phone still has for its lines — «Вернуть» puts them back at once, also without the
 *  network; the read has none (it failed, an older server) — what the phone had */
export function trashAfterRead(next: Pick<DB, "trash" | "trashedEstimates">, prev: Pick<DB, "trash" | "trashedEstimates">): Pick<DB, "trash" | "trashedEstimates"> {
  if (!next.trash) return { ...(prev.trash ? { trash: prev.trash } : {}), ...(prev.trashedEstimates ? { trashedEstimates: prev.trashedEstimates } : {}) };
  const had = new Map((prev.trash ?? []).filter((x) => x.kept).map((x) => [x.objectId, x.kept!]));
  return { trash: next.trash.map((x) => (had.has(x.objectId) ? { ...x, kept: had.get(x.objectId)! } : x)), trashedEstimates: next.trashedEstimates ?? [] };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const KINDS: readonly string[] = ["estimate", "lead", "customer", "task", "expense", "catalog_item"] satisfies TrashKind[];
/** the answer of `public.trash_state` → what the store keeps */
export function trashFromServer(data: unknown): Pick<DB, "trash" | "trashedEstimates"> {
  const x = (data ?? {}) as { items?: unknown; estimate_ids?: unknown };
  const items = (Array.isArray(x.items) ? x.items : []) as Row[];
  return {
    trashedEstimates: (Array.isArray(x.estimate_ids) ? x.estimate_ids : []).filter((v): v is string => typeof v === "string"),
    trash: items.filter((r) => typeof r.kind === "string" && KINDS.includes(r.kind) && typeof r.object_id === "string" && typeof r.deleted_at === "string").map((r) => {
      const kind = r.kind as TrashKind;
      const customerId = kind === "task" && r.subject_type === "customer" ? str(r.subject_id) : str(r.customer_id);
      const leadId = kind === "task" && r.subject_type === "lead" ? str(r.subject_id) : str(r.lead_id);
      const label = (kind === "estimate" ? str(r.title) ?? str(r.number) : kind === "expense" ? str(r.vendor) : undefined) ?? str(r.label) ?? "";
      const place = shortAddress(str(r.address), str(r.city));
      const byName = str(r.deleted_by_name);
      return {
        id: trashId(r.object_id as string), kind, objectId: r.object_id as string, label, at: r.deleted_at as string, byId: str(r.deleted_by) ?? "",
        ...(place ? { place } : {}), ...(byName ? { byName } : {}), ...(customerId ? { customerId } : {}), ...(leadId ? { leadId } : {}),
        ...(typeof r.amount_cents === "number" ? { amountCents: r.amount_cents } : {}), ...(r.parent === "lead" || r.parent === "customer" ? { parent: r.parent } : {}),
      };
    }),
  };
}
