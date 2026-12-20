/**
 * #4984 + #5001 (G-13 for the core's records, К1): a read from the server must not hide a change of mine to a core record that
 * still waits in the queue (a «stuck» op does not hold the read, docs/specs/23 §3) — the edit of a client vanished from the screen
 * until it went, a stuck removal brought the record back, a stuck payment showed the invoice unpaid.
 *
 * WHICH records: the ones the op's own mutation changed on the phone — `touchedBy(prev, next)`, written into the queue item by
 * `mutate` (store.tsx) when the op is queued (`OwnedItem.touched`). So a payment holds its invoice, a merge every record it moved,
 * a lead converted its client, address, job and visit, a job line the job's sum and the other lines `recount` changed — all of
 * them together, never half of them (review of #4998: half of a change shows a state that never was). Stage 0: #5001, comment
 * 7894800813; the director's conditions (shift 65): by reference only, ids only in the queue, an item without `touched` (queued by
 * an older build or outside `mutate`) — nothing is laid over (as before #4984).
 *
 * The last op of mine about a record (the queue's order) decides: a removal — out of the read; any other — the phone's copy (made
 * on the phone and not on the server yet — added); not on the phone at all — as read (a phone that has not read the company yet must
 * not lose it). What goes to the server does not change. Refused / dropped / taken back — the op leaves the queue and its records
 * are the server's at the next read (the «не сохранено» card compares with the server's copy, `clientConflict`).
 * The cost (accepted, director of shift 65): while my change of a record waits, another person's change of THAT record is not
 * seen; the read after my change goes shows both. Also (review of #5001 №7): an op the server applied but whose answer was lost
 * (a timeout, then «stuck») — what the server filled in (a receipt's number, a row version) is not seen until it goes again. Not here: the module data (#812), the photos (#4982) — own layers; a change of
 * role (`fresh`) and the company plan parked (`keepWhilePlanParked`, #4722) — store.tsx lays nothing over.
 */
import type { DB } from "./types";
import type { OwnedItem, Owner, Touched } from "./outboxOwner";
import { mineOf } from "./outboxOwner";

type Rec = Record<string, unknown>;
const idOf = (r: unknown) => (r && typeof r === "object" && typeof (r as Rec).id === "string" ? ((r as Rec).id as string).toLowerCase() : undefined);

/** the person's own settings (not records, not the company's): a change of them does not make a mutation unknown */
const OWN_SETTINGS = new Set(["prefs", "pushPrefs", "location"]);

/**
 * The records a mutation changed: in every list of the store (an array of records with an `id`) that is not the same array, a
 * record that is not the same object — «keep», one gone — «gone». By reference only (the store's mutations copy what they
 * change and keep the rest): O(n) of the changed lists, no deep comparison. Anything else changed (the company, a module's data) —
 * undefined: unknown (the person's own settings excepted).
 */
export function touchedBy(prev: DB, next: DB): Touched | undefined {
  const out: Touched = {};
  const p = prev as unknown as Rec;
  const n = next as unknown as Rec;
  for (const list of new Set([...Object.keys(n), ...Object.keys(p)])) {
    const after = n[list];
    const before = p[list];
    if (after === before) continue;
    // review of #5001 №1: a change of what is not a list of records (the company — its material markup together with the
    // catalog's prices, company.materialMarkup) cannot be held by records: the whole change is unknown — nothing is laid over while
    // the op waits (as before #4984). Only the person's own settings, tied to no record, do not count
    if (!Array.isArray(after) && !Array.isArray(before)) { if (OWN_SETTINGS.has(list)) continue; return undefined; }
    if (!Array.isArray(after)) return undefined;
    const was = new Map<string, unknown>();
    if (Array.isArray(before)) for (const r of before) { const id = idOf(r); if (id) was.set(id, r); }
    const acts: Record<string, "keep" | "gone"> = {};
    const seen = new Set<string>();
    for (const r of after) {
      const id = idOf(r);
      if (!id) continue;
      seen.add(id);
      if (was.get(id) !== r) acts[id] = "keep";
    }
    for (const id of was.keys()) if (!seen.has(id)) acts[id] = "gone";
    if (Object.keys(acts).length) out[list] = acts;
  }
  return out;
}

/** two items folded into one (outboxCoalesce): every record of both, the newer's word last */
export function mergeTouched(older: Touched | undefined, newer: Touched | undefined): Touched | undefined {
  if (!older || !newer) return undefined; // one of them unknown: the whole is unknown (nothing laid over while it waits)
  const out: Touched = {};
  for (const t of [older, newer]) for (const [list, acts] of Object.entries(t)) out[list] = { ...(out[list] ?? {}), ...acts };
  return out;
}

/** ops laid over by their own layer (#812 the modules, #4982 the photos) — they do not stop this one */
const OWN_LAYER = new Set(["module.op", "photo.add", "photo.remove", "photo.retry", "photo.stage", "file.add", "file.send"]);
/** queued outside `mutate` and changing no record of a list (store.tsx setLocationConsent: `location`) — they do not stop it */
const NO_RECORD = new Set(["me.location"]);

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
  const mine = mineOf(outbox, who).filter((it) => !OWN_LAYER.has(it.op.k) && !NO_RECORD.has(it.op.k));
  // an item of mine whose records are not known (an older build queued it): its traces are in the phone's rows — nothing is laid
  // over while it waits (as before #4984)
  if (mine.some((it) => !it.touched)) return next;
  const last = new Map<string, Map<string, "keep" | "gone">>();
  for (const it of mine)
    for (const [list, acts] of Object.entries(it.touched!)) {
      const m = last.get(list) ?? new Map<string, "keep" | "gone">();
      for (const [id, act] of Object.entries(acts)) m.set(id.toLowerCase(), act);
      last.set(list, m);
    }
  if (!last.size) return next;
  let out: DB | null = null;
  const n = next as unknown as Rec;
  const p = prev as unknown as Rec;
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
