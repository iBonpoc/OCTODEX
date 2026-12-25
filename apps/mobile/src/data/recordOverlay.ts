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
 * A held sum holds all its parts (`PARTS`, shift 66): an invoice — all its payments, a job — all its lines; another person's new
 * part waits with my op (the paid amount equals the payments, rule 8). A record of an op of mine refused / dropped / taken back
 * in this run is the read's (`dropped`): the phone's copy may carry the refused change.
 * The last op of mine about a record (the queue's order) decides: a removal — out of the read; any other — the phone's copy (made
 * on the phone and not on the server yet — added); not on the phone at all — as read (a phone that has not read the company yet must
 * not lose it). What goes to the server does not change. Refused / dropped / taken back — the op leaves the queue and its records
 * are the server's at the next read (the «не сохранено» card compares with the server's copy, `clientConflict`).
 * The cost (accepted, director of shift 65): while my change of a record waits, another person's change of THAT record is not
 * seen; the read after my change goes shows both. Also (review of #5001 №7): an op the server applied but whose answer was lost
 * (a timeout, then «stuck») — what the server filled in (a receipt's number, a row version) is not seen until it goes again. Not here: the module data (#812), the photos (#4982) — own layers; a change of
 * role (`fresh`) and the company plan parked (`keepWhilePlanParked`, #4722) — store.tsx lays nothing over.
 */
import { sumCents } from "@octo/estimating-engine";
import type { DB, Invoice } from "./types";
import type { OwnedItem, Owner, Touched } from "./outboxOwner";
import { mineOf } from "./outboxOwner";
import { relinkHiddenSums } from "@/features/visitDue";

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

/**
 * #5001 (review of shift 66 №5): the run's record of my ops (store.tsx `runTouched`) when `replaced` is folded into the new item `oid`:
 * the folded item holds the records of BOTH (`folded` — outboxCoalesce.coalesced(...).touched; unknown — none kept), the replaced one is
 * no op of its own any more. So the folded op refused — every record of both goes to the read (not only the newer one's).
 */
export function foldRun(run: Map<string, Touched>, replacedId: string, oid: string, folded: Touched | undefined): void {
  run.delete(replacedId);
  if (folded) run.set(oid, folded);
  else run.delete(oid);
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
 * Except a code of mine still waiting (`property.gate`, review of #4998 by shift 66 п.2): the one I typed stays until it goes.
 */
const READ_ONLY: { [list: string]: readonly string[] } = { properties: ["gateCode"] };
function withReadOnly(list: string, mine: unknown, read: unknown, own: ReadonlySet<string>): unknown {
  const fields = READ_ONLY[list];
  if (!fields || !mine || typeof mine !== "object") return mine;
  const id = idOf(mine);
  if (id && own.has(id)) return mine;
  const out: Record<string, unknown> = { ...(mine as Record<string, unknown>) };
  for (const f of fields) {
    const v = read && typeof read === "object" ? (read as Record<string, unknown>)[f] : undefined;
    if (v === undefined) delete out[f];
    else out[f] = v;
  }
  const same = fields.every((f) => out[f] === (mine as Record<string, unknown>)[f]) && Object.keys(out).length === Object.keys(mine as object).length;
  return same ? mine : out;
}
/** the properties whose gate code I typed and it still waits */
const ownGates = (mine: readonly OwnedItem[]) =>
  new Set(mine.flatMap((it) => (it.op.k === "property.gate" && typeof it.op.id === "string" ? [it.op.id.toLowerCase()] : [])));

/**
 * #4998 review by shift 66 п.1: the company plan parked (`keepWhilePlanParked` keeps the phone's copy whole) — the gate codes are
 * still the read's (but my own waiting one).
 */
export function readGateCodes(kept: DB, read: DB, outbox: readonly OwnedItem[], who: Owner | null): DB {
  const own = ownGates(mineOf(outbox, who));
  const byId = new Map<string, unknown>();
  for (const r of read.properties ?? []) { const id = idOf(r); if (id) byId.set(id, r); }
  let changed = false;
  const properties = (kept.properties ?? []).map((r) => {
    const laid = withReadOnly("properties", r, byId.get(idOf(r) ?? ""), own) as typeof r;
    if (laid !== r) changed = true;
    return laid;
  });
  return changed ? { ...kept, properties } : kept;
}

/**
 * A sum and what it is made of (#5001, the director of shift 66: «держать все оплаты счёта и все строки работы вместе»): while
 * the sum is held as the phone has it, so are ALL its parts — the phone's ones shown, another person's new one hidden until my
 * op goes — so the invoice's paid amount always equals its payments, the job's sum its lines (rule 8).
 */
/** #5161: the phone's invoice with its own money and the server's number and credits; together never above the total (a payment may take a
 *  credit's place, the server settles it when it comes) */
function withServerCredit(mine: Invoice, read: Invoice): Invoice {
  const { creditHereCents: _h, creditedCents, ...i } = mine;
  const money = sumCents([i.paidCents, -(creditedCents ?? 0)]);
  const credit = Math.max(0, Math.min(read.creditedCents ?? 0, sumCents([i.totalCents, -money])));
  const paidCents = sumCents([money, credit]);
  // paid in full here only by a credit the server did not take: no day of payment
  return { ...i, number: read.number, paidCents, ...(credit > 0 ? { creditedCents: credit } : {}), ...(paidCents < i.totalCents ? { paidAt: undefined } : {}) };
}
/** the lists of money (a sum and its parts): an op that touched one is never released by a dropped one */
const MONEY_LISTS = new Set(["invoices", "payments", "creditApplications", "creditNotes", "jobs", "jobLines", "changeOrders"]);
const PARTS: readonly { sum: string; parts: string; fk: string }[] = [
  { sum: "invoices", parts: "payments", fk: "invoiceId" },
  // second review №4: a credit applied to the invoice is part of what it owes too
  { sum: "invoices", parts: "creditApplications", fk: "invoiceId" },
  // review of shift 66 №1: a credit note's «applied» is its applications
  { sum: "creditNotes", parts: "creditApplications", fk: "creditNoteId" },
  { sum: "jobs", parts: "jobLines", fk: "jobId" },
  // the job's sum counts its approved change orders (jobLines.ts recount: approvedChangeOrdersCents)
  { sum: "jobs", parts: "changeOrders", fk: "jobId" },
];

/**
 * `dropped` — the records of my ops gone from the queue unsent since the last read laid over (refused, dropped, taken back;
 * store.tsx, once — the read after it makes the phone's copy clean): the phone's copy of them may carry the refused change —
 * the read's. But a record an op of mine STILL WAITING touched stays the phone's (review of shift 66 №4: a waiting payment
 * released with a refused one of the same invoice would vanish — and be taken again): the waiting win.
 * `sent` — the records of my ops sent while this read was on its way (store.tsx `sentSince`): the read was taken before they
 * arrived — held as the phone has them, as a waiting op's (review of shift 66 №2).
 */
export function keepQueuedRecords(next: DB, prev: DB, outbox: readonly OwnedItem[], who: Owner | null, dropped: readonly Touched[] = [], sent: readonly Touched[] = []): DB {
  const mine = mineOf(outbox, who).filter((it) => !OWN_LAYER.has(it.op.k) && !NO_RECORD.has(it.op.k));
  // an item of mine whose records are not known (an older build queued it): its traces are in the phone's rows — nothing is laid
  // over while it waits (as before #4984)
  if (mine.some((it) => !it.touched)) return next;
  const own = ownGates(mine);
  const key = (list: string, id: string) => `${list}\u0000${id.toLowerCase()}`;
  const keysOf = (t: Touched) => Object.entries(t).flatMap(([list, acts]) => Object.keys(acts).map((id) => key(list, id)));
  // money: an op that touched a sum or one of its parts is never released (review of shift 66 №4 — a waiting payment released with a
  // refused one of the same invoice would vanish, and be taken again); nor one sent while the read was on its way
  const pinned = (t: Touched) => Object.keys(t).some((list) => MONEY_LISTS.has(list));
  // the records the read decides: those of the dropped ops, and of every other waiting op sharing one with them (to a fixed point)
  const theirs = new Set(dropped.flatMap(keysOf));
  let free = mine.map((it) => it.touched!).filter((t) => !pinned(t));
  const kept = [...mine.map((it) => it.touched!).filter(pinned), ...sent];
  for (const t of kept) for (const k of keysOf(t)) theirs.delete(k); // what a pinned / sent op holds stays the phone's
  for (let grew = theirs.size > 0; grew; ) {
    grew = false;
    const still: Touched[] = [];
    for (const t of free) {
      const ks = keysOf(t);
      if (ks.some((x) => theirs.has(x))) { for (const x of ks) theirs.add(x); grew = true; }
      else still.push(t);
    }
    free = still;
  }
  const last = new Map<string, Map<string, "keep" | "gone">>();
  for (const t of [...kept, ...free])
    for (const [list, acts] of Object.entries(t)) {
      const m = last.get(list) ?? new Map<string, "keep" | "gone">();
      for (const [id, act] of Object.entries(acts)) m.set(id.toLowerCase(), act);
      last.set(list, m);
    }
  if (!last.size) return next;
  const n = next as unknown as Rec;
  const p = prev as unknown as Rec;
  // #5161 part 4: an invoice issued here (no number) that the read has already: held for what still waits (its payment), but the credits on it
  // are the server's now — the notes of this read are less by them, the phone's own count over that would take the same money twice
  const answered = new Map<string, Invoice>();
  const heldInvoices = last.get("invoices");
  if (heldInvoices && Array.isArray(p.invoices)) {
    const read = new Map((next.invoices ?? []).map((i) => [i.id.toLowerCase(), i]));
    for (const i of prev.invoices) {
      const id = i.id.toLowerCase();
      const there = read.get(id);
      if (heldInvoices.get(id) === "keep" && !i.number && there?.number) answered.set(id, there);
    }
  }
  // a held sum: all its parts with it (the phone's — kept; one only in the read — hidden while my op waits)
  for (const { sum, parts, fk } of PARTS) {
    const held = last.get(sum);
    const phoneSums = p[sum];
    if (!held || !Array.isArray(phoneSums)) continue;
    const sums = new Set<string>();
    for (const r of phoneSums) { const id = idOf(r); if (id && held.get(id) === "keep") sums.add(id); }
    if (sum === "invoices" && parts === "creditApplications") for (const id of answered.keys()) sums.delete(id);
    if (!sums.size) continue;
    const fkOf = (r: unknown) => { const v = r && typeof r === "object" ? (r as Rec)[fk] : undefined; return typeof v === "string" ? v.toLowerCase() : undefined; };
    const m = last.get(parts) ?? new Map<string, "keep" | "gone">();
    const phoneParts = new Set<string>();
    for (const r of Array.isArray(p[parts]) ? (p[parts] as unknown[]) : []) {
      const id = idOf(r); const f = fkOf(r);
      if (id && f && sums.has(f)) { phoneParts.add(id); if (!m.has(id)) m.set(id, "keep"); }
    }
    for (const r of Array.isArray(n[parts]) ? (n[parts] as unknown[]) : []) {
      const id = idOf(r); const f = fkOf(r);
      if (id && f && sums.has(f) && !phoneParts.has(id) && !m.has(id)) m.set(id, "gone");
    }
    if (m.size) last.set(parts, m);
  }
  let out: DB | null = null;
  for (const [list, acts] of last) {
    const read = n[list];
    const phoneList = p[list];
    if (!acts.size || !Array.isArray(read) || !Array.isArray(phoneList)) continue;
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
      const there = list === "invoices" ? answered.get(id) : undefined;
      const laid = there ? withServerCredit(mine as Invoice, there) : withReadOnly(list, mine, r, own);
      if (laid !== r) changed = true;
      kept.push(laid);
    }
    // made on the phone, not on the server yet
    for (const [id, r] of phone) if (!inRead.has(id) && acts.get(id) !== "gone") { kept.push(withReadOnly(list, r, undefined, own)); changed = true; }
    if (changed) out = { ...(out ?? next), [list]: kept } as DB;
  }
  // #5146: a technician's job without its sum — counted again with the invoices that stand now
  return out ? relinkHiddenSums(out, next) : next;
}
