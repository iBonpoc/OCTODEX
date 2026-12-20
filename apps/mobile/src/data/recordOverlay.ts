/**
 * #4984 (G-13 for the core's records, К1): a read from the server must not hide a change of mine to a core record that still waits
 * in the queue (a «stuck» op does not hold the read, docs/specs/23 §3) — the edit of a client, a lead, an event, a task, a note
 * vanished from the screen until it went, and a stuck removal brought the record back.
 *
 * ONLY the ops of the table below — each changes ONE record of one list (and, for a lead's step, its own activity) and no money —
 * and ONLY while every core op of mine in the queue is one of them (any other waiting: nothing is laid over).
 * Every other op is as before (not laid over): money (a payment and its invoice, a deposit, a visit's payment), a merge of clients,
 * ops that make several records at once (a lead converted / booked / linked, a client created, a job scheduled, an estimate
 * approved), lines and change orders with the job's sum, the catalog (its price the server recounts) — #5001 (PR 2): laid over
 * half, they would show a state that never was (review of #4998).
 *
 * The last op of mine about a record (the queue's order) decides: a removal — out of the read; any other — the phone's copy (made
 * on the phone and not on the server yet — added); not on the phone at all — as read (a phone that has not read the company yet must
 * not lose it). What goes to the server does not change.
 * The cost (accepted, director of shift 65): while my change of a record waits, another person's change of THAT record is not
 * seen; the read after my change goes shows both. Not here: the module data (#812), the photos (#4982), a change of role (`fresh`),
 * the company plan parked (`keepWhilePlanParked` keeps the phone's copy already, #4722).
 */
import type { Op } from "@/cloud/ops";
import type { DB } from "./types";
import type { OwnedItem, Owner } from "./outboxOwner";
import { mineOf } from "./outboxOwner";

type List = "customers" | "leads" | "activities" | "calendarEvents" | "tasks" | "notes" | "properties";
type Act = "keep" | "gone";
type Touch = [List, string | undefined, Act];
type By<K extends Op["k"]> = (o: Extract<Op, { k: K }>) => Touch[];

/** op → the records it changes (one list each); an op not here is not laid over */
const TABLE: { [K in Op["k"]]?: By<K> } = {
  "customer.update": (o) => [["customers", o.id, "keep"]],
  "customer.tags": (o) => [["customers", o.id, "keep"]],
  "lead.add": (o) => [["leads", o.id, "keep"]],
  "lead.update": (o) => [["leads", o.id, "keep"]],
  "lead.close": (o) => [["leads", o.leadId, "keep"], ["activities", o.activityId, "keep"]],
  "lead.reopen": (o) => [["leads", o.leadId, "keep"], ["activities", o.activityId, "keep"]],
  "lead.assign": (o) => [["leads", o.leadId, "keep"], ["activities", o.activityId, "keep"]],
  "calendarEvent.save": (o) => [["calendarEvents", o.event?.id, "keep"]],
  "calendarEvent.remove": (o) => [["calendarEvents", o.id, "gone"]],
  "task.save": (o) => [["tasks", o.task?.id, "keep"]],
  "note.add": (o) => [["notes", o.id, "keep"]],
  "note.update": (o) => [["notes", o.id, o.deleted ? "gone" : "keep"]],
  "property.update": (o) => [["properties", o.id, "keep"]],
  "property.save": (o) => [["properties", o.property?.id, "keep"]],
};

/** the ops laid over (for the test: every other kind is not) */
export const LAID_OVER: ReadonlySet<string> = new Set(Object.keys(TABLE));

type Row = { id?: unknown };
const idOf = (r: unknown) => (r && typeof r === "object" && typeof (r as Row).id === "string" ? ((r as Row).id as string).toLowerCase() : undefined);

/** ops laid over by their own layer (#812 the modules, #4982 the photos) — they do not stop this one */
const OWN_LAYER = new Set(["module.op", "photo.add", "photo.remove", "photo.retry", "photo.stage", "file.add", "file.send"]);

/**
 * Fields only the read may say, never the phone's copy (review of #4998 by shift 65): a property's gate code comes from
 * property_secrets under RLS (`can_see_gate_code`, the visit's window) and lives in memory only (store.tsx `splitGateCodes`) —
 * after a restart the phone's copy has none (a tech would lose it), and a copy from yesterday would show it outside the window.
 */
const READ_ONLY: { [list: string]: readonly string[] } = { properties: ["gateCode"] };
function withReadOnly(list: string, mine: unknown, read: unknown): unknown {
  const fields = READ_ONLY[list];
  if (!fields || !mine || typeof mine !== "object") return mine;
  const out: Record<string, unknown> = { ...(mine as Record<string, unknown>) };
  for (const f of fields) {
    const v = read && typeof read === "object" ? (read as Record<string, unknown>)[f] : undefined;
    if (v === undefined) delete out[f];
    else out[f] = v;
  }
  const same = fields.every((f) => out[f] === (mine as Record<string, unknown>)[f]) && Object.keys(out).length === Object.keys(mine as object).length;
  return same ? mine : out;
}

export function keepQueuedRecords(next: DB, prev: DB, outbox: readonly OwnedItem[], who: Owner | null): DB {
  const mine = mineOf(outbox, who);
  // second review of #4998: the phone's row carries every change of mine to it — also one of an op NOT in the table (a lead
  // converted, a client merged or created, a job made): laid over, it would point at records the read has not. While any such op of
  // mine waits, nothing is laid over (as before #4984); #5001 lays those over whole
  if (mine.some((it) => !TABLE[it.op.k] && !OWN_LAYER.has(it.op.k))) return next;
  const last = new Map<List, Map<string, Act>>();
  for (const it of mine) {
    const by = TABLE[it.op.k] as By<Op["k"]> | undefined;
    if (!by) continue;
    for (const [list, id, act] of by(it.op as never)) {
      if (typeof id !== "string" || !id) continue;
      const m = last.get(list) ?? new Map<string, Act>();
      m.set(id.toLowerCase(), act);
      last.set(list, m);
    }
  }
  if (!last.size) return next;
  let out: DB | null = null;
  const n = next as unknown as Record<List, unknown[] | undefined>;
  const p = prev as unknown as Record<List, unknown[] | undefined>;
  for (const [list, acts] of last) {
    const read = n[list];
    const phoneList = p[list];
    if (!Array.isArray(read) || !Array.isArray(phoneList)) continue;
    const phone = new Map<string, unknown>();
    for (const r of phoneList) { const id = idOf(r); if (id && acts.has(id)) phone.set(id, r); }
    const inRead = new Set<string>();
    let changed = false;
    const kept: unknown[] = [];
    for (const r of read) {
      const id = idOf(r);
      if (!id || !acts.has(id)) { kept.push(r); continue; }
      inRead.add(id);
      if (acts.get(id) === "gone") { changed = true; continue; } // the removal still waits: not back with the read
      const mine = phone.get(id);
      if (mine === undefined) { kept.push(r); continue; } // not on the phone at all (it has not read the company yet): as read
      const laid = withReadOnly(list, mine, r);
      if (laid !== r) changed = true;
      kept.push(laid);
    }
    // made on the phone, not on the server yet
    for (const [id, r] of phone) if (!inRead.has(id) && acts.get(id) !== "gone") { kept.push(withReadOnly(list, r, undefined)); changed = true; }
    if (changed) out = { ...(out ?? next), [list]: kept } as DB;
  }
  return out ?? next;
}
