/**
 * #4984 (G-13 for the core's records, К1): a read from the server must not hide a change of mine to a core record that still waits
 * in the queue (a «stuck» op does not hold the read, docs/specs/23 §3) — the edit of a client, a lead, an expense, an event, an
 * estimate vanished from the screen until it went (and a stuck removal brought the record back). Here a record of the core an op of
 * mine still in the queue is ABOUT — the op's own `id`, or the `id` of a record it carries whole (`event`, `lead`…); not the ids it
 * refers to (`customerId`, `jobId`…: a note does not freeze its client) — is taken as the phone has it: the last op about it a removal (`….remove` / `….delete`) — taken out of the read; any other —
 * the phone's version (made on the phone and not on the server yet — added); not on the phone at all — as read (a phone that has
 * not read the company yet must not lose it). What goes to the server does not change.
 * The cost (accepted, director of shift 65): while my change of a record waits, another person's change of THAT record is not
 * seen; the read after my change goes shows both. Not here: the module data (#812, `moduleOverlay`), the photos (#4982,
 * `photoOverlay`), the company's and the modules' settings (one row each, their own row version), a change of role (`fresh`).
 */
import type { DB } from "./types";
import type { OwnedItem, Owner } from "./outboxOwner";
import { mineOf } from "./outboxOwner";

/** ops that are not about a core record kept here (they have their own way after a read) */
const NOT_RECORDS = new Set(["module.op", "module.enable", "module.disable", "module.saveSettings"]);
/** ops that take a record away (a cancel keeps it — a cancelled visit stays, with its mark) */
const REMOVALS = /\.(remove|delete)$/;
/** a change of a line changes its owner's sum too (`features/jobLines.ts`): the owner is taken from the phone with it */
const OWNER_OF: Record<string, string> = { jobLine: "jobId", co: "jobId", invoice: "jobId" };

type Row = { id?: unknown };
type Act = "keep" | "gone";
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/**
 * The records an op is about and what it does to them: its own `id`; the `id` of a record it carries whole one level down (`event`,
 * `line`…); `<kind>Id` of its own kind (`lead.close` → `leadId`, `visit.step` → `visitId`, `customer.create` → `customerId`); the
 * owner whose sum a line changes (`jobLine.*`, `co.*` → the job). Never another `…Id` (a note does not freeze its client). A removal:
 * `….remove` / `….delete`, `deleted: true` (a note), the dropped one of a merge.
 */
function actsOf(op: Record<string, unknown>, k: string, prev: DB): [string, Act][] {
  const kind = k.split(".")[0] ?? "";
  if (k === "customer.merge") return [[str(op.keepId), "keep"], [str(op.dropId), "gone"]].filter((x): x is [string, Act] => !!x[0]);
  const gone = REMOVALS.test(k) || op.deleted === true;
  const out: [string, Act][] = [];
  const own = str(op.id) ?? str(op[`${kind}Id`]);
  if (own) out.push([own, gone ? "gone" : "keep"]);
  for (const [key, v] of Object.entries(op)) {
    const id = key !== "id" && v && typeof v === "object" && !Array.isArray(v) ? str((v as Row).id) : undefined;
    if (id) out.push([id, "keep"]);
  }
  const ownerKey = OWNER_OF[kind];
  if (ownerKey) {
    const line = op.line as Record<string, unknown> | undefined;
    const owner = str(op[ownerKey]) ?? str(line?.[ownerKey]) ?? (own ? str(((prev as unknown as Record<string, unknown>).jobLines as Row[] | undefined)?.find((x) => x.id === own)?.[ownerKey as keyof Row]) : undefined);
    if (owner) out.push([owner, "keep"]);
  }
  return out;
}

export function keepQueuedRecords(next: DB, prev: DB, outbox: readonly OwnedItem[], who: Owner | null): DB {
  // the last op of mine about each record (the queue's order): a removal takes it out of the read; any other — the phone's copy
  const last = new Map<string, Act>();
  for (const it of mineOf(outbox, who)) if (!NOT_RECORDS.has(it.op.k)) for (const [id, act] of actsOf(it.op as unknown as Record<string, unknown>, it.op.k, prev)) last.set(id.toLowerCase(), act);
  if (!last.size) return next;
  const ids = new Set(last.keys());
  const removed = (id: string) => last.get(id) === "gone";
  // where each of these records lies on the phone: a record moved to another list there (a voided invoice goes to the list of voided ones) is
  // taken out of the list it left — never in both
  const phoneLists = new Map<string, Set<string>>();
  for (const [key, list] of Object.entries(prev as unknown as Record<string, unknown>))
    if (Array.isArray(list)) for (const r of list) if (r && typeof r === "object" && typeof (r as Row).id === "string" && ids.has(((r as Row).id as string).toLowerCase())) {
      const id = ((r as Row).id as string).toLowerCase();
      phoneLists.set(id, (phoneLists.get(id) ?? new Set()).add(key));
    }
  const mine = (r: unknown) => !!r && typeof r === "object" && typeof (r as Row).id === "string" && ids.has(((r as Row).id as string).toLowerCase());
  let out: DB | null = null;
  const n = next as unknown as Record<string, unknown>;
  const p = prev as unknown as Record<string, unknown>;
  for (const key of Object.keys(n)) {
    const list = n[key];
    const before = p[key];
    // a list of records (rows with an id); the company, the modules' data, the settings — not here
    if (!Array.isArray(list) || !Array.isArray(before) || key === "files") continue;
    const had = new Map<string, unknown>();
    for (const r of before) if (mine(r)) had.set(((r as Row).id as string).toLowerCase(), r);
    const inRead = new Set<string>();
    let changed = false;
    const kept: unknown[] = [];
    for (const r of list) {
      if (!mine(r)) { kept.push(r); continue; }
      const id = ((r as Row).id as string).toLowerCase();
      inRead.add(id);
      if (removed(id)) { changed = true; continue; } // the removal still waits: not back with the read
      const phone = had.get(id);
      if (phone === undefined) {
        // on the phone in another list: it moved there (a voided invoice) — not here
        if (phoneLists.get(id)?.size) { changed = true; continue; }
        // not on the phone at all and not removed (a phone that has not read the company yet): as read — never dropped by absence
        kept.push(r);
        continue;
      }
      if (phone !== r) changed = true;
      kept.push(phone);
    }
    // made on the phone, not on the server yet
    for (const [id, r] of had) if (!inRead.has(id) && !removed(id)) { kept.push(r); changed = true; }
    if (changed) out = { ...(out ?? next), [key]: kept } as DB;
  }
  return out ?? next;
}
