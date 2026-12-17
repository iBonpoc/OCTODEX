/**
 * #4601 (#795 PR-2 tail): «Сохранить мои» on the card «Клиента изменили на другом телефоне». The server refused a client's edit
 * (customer.update with `was`, customer.people with `base`: 40001 row_version_conflict) because another phone changed the same
 * fields or people first. The edit is kept on the card (RejectedOp.clientEdit), the card shows what the other phone changed
 * (clientConflict) and «Сохранить мои» queues the same edit again against what the server has now (resaveClientOp) — knowingly
 * over the other phone's change.
 *
 * «What the server has now» is the phone's copy of the client: a refused op makes the outbox reload the truth from the server
 * (store.tsx sendRound → refresh), so after that reload the client here IS the server's. Until it comes, the client still shows
 * the refused edit itself (the store applied it at once): a field that holds MY value, a people list equal to MINE, is no
 * change of the other phone — clientConflict then says null and there is no «Сохранить мои» yet (a save then would be
 * checked against the phone's own edit and refused again — a loop; code-review №1). The same when the other phone set the
 * very value I meant: nothing to save over.
 * Only the client (#4601); a lead's people — not taken (the director, 17.12.2026). Pure: test/rejectedClientEdit.test.ts.
 */
import type { CustomerWas, Op } from "@/cloud/ops";
import { applyCustomerPatch, customerWasOf, type CustomerPatch } from "./customerPatch";
import { peopleBaseOf } from "./people";
import type { Customer, DB, ID, Person } from "./types";

/** the refused edit as the op sent it: the fields with what they held when the editor opened, or the people list with its base */
export type RejectedClientEdit =
  | { k: "fields"; patch: CustomerPatch; was: CustomerWas }
  | { k: "people"; people: Person[]; base: Person[] };

/** the edit of a refused client op worth keeping: only a checked one (`was` / `base`) can be refused as «changed meanwhile» */
export function clientEditOf(op: Op): RejectedClientEdit | undefined {
  if (op.k === "customer.update") {
    const { k: _k, id: _id, was, ...patch } = op;
    return was ? { k: "fields", patch, was } : undefined;
  }
  if (op.k === "customer.people") return op.base ? { k: "people", people: op.people, base: op.base } : undefined;
  return undefined;
}

export type ClientField = keyof CustomerWas;
/** one field the other phone changed: what the editor opened with, what the server has now, what this phone meant */
export interface ClientFieldChange {
  field: ClientField;
  was: CustomerWas[ClientField];
  theirs: CustomerWas[ClientField];
  mine: CustomerWas[ClientField];
}
/** the people the other phone added, removed or changed (by name, as the server has them now; a removed one — as it was) */
export interface ClientPeopleChange {
  added: string[];
  removed: string[];
  changed: string[];
}
export type ClientConflict = { k: "fields"; changes: ClientFieldChange[] } | { k: "people"; changes: ClientPeopleChange };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** what MY edit means for a field, in the shape the client holds it (customerWasOf of the client with my patch applied) */
const mineOf = (edit: Extract<RejectedClientEdit, { k: "fields" }>, field: ClientField) =>
  customerWasOf(applyCustomerPatch({ id: "", name: "" } as Customer, edit.patch), edit.patch)[field];

/** a person as a whole; the order of its phones / emails is no change (the server may read them back in another order) */
const sorted = (xs: readonly unknown[]) => xs.map((x) => JSON.stringify(x)).sort();
const personKey = (p: Person) => JSON.stringify({ name: p.name, role: p.role, phones: sorted(p.phones), emails: sorted(p.emails), language: p.language ?? null });
const sameList = (a: readonly Person[], b: readonly Person[]) => same(a.map((p) => p.id), b.map((p) => p.id)) && a.every((p, i) => personKey(p) === personKey(b[i]!));

/**
 * What the other phone changed, as the server has it now. null — nothing to show: the client is gone (deleted or merged
 * meanwhile), or the phone has not reloaded the server's copy yet (no difference from what the edit was made from).
 */
export function clientConflict(db: Pick<DB, "customers">, customerId: ID, edit: RejectedClientEdit): ClientConflict | null {
  const c = db.customers.find((x) => x.id === customerId);
  if (!c) return null;
  if (edit.k === "fields") {
    const now = customerWasOf(c, edit.patch);
    const changes: ClientFieldChange[] = [];
    for (const field of Object.keys(edit.was) as ClientField[]) {
      // unchanged since the opening, or already what I meant (the refused edit still shown, or they set the same): no conflict
      if (same(now[field], edit.was[field]) || same(now[field], mineOf(edit, field))) continue;
      changes.push({ field, was: edit.was[field], theirs: now[field], mine: mineOf(edit, field) });
    }
    return changes.length ? { k: "fields", changes } : null;
  }
  const now = c.people ?? [];
  // the refused list itself still shown (the server's copy not here yet), or they saved the same list: nothing to save over
  if (sameList(now, edit.people)) return null;
  const baseById = new Map(edit.base.map((p) => [p.id, p]));
  const nowIds = new Set(now.map((p) => p.id));
  const added = now.filter((p) => !baseById.has(p.id)).map((p) => p.name);
  const removed = edit.base.filter((p) => !nowIds.has(p.id)).map((p) => p.name);
  const changed = now.filter((p) => baseById.has(p.id) && personKey(baseById.get(p.id)!) !== personKey(p)).map((p) => p.name);
  // the order alone (another phone made someone else the main person) is a change of the list too
  const reordered = !added.length && !removed.length && !changed.length && !same(now.map((p) => p.id), edit.base.map((p) => p.id));
  if (!added.length && !removed.length && !changed.length && !reordered) return null;
  return { k: "people", changes: { added, removed, changed: reordered && now[0] ? [now[0].name] : changed } };
}

/**
 * «Сохранить мои»: the same edit, checked against what the server has now — the op to queue. null when there is nothing to
 * save over (clientConflict is null: the client is gone or the server's copy has not come yet) or the people the server has
 * are no base (peopleBaseOf: an id the server never gave) — never an unchecked write.
 */
export function resaveClientOp(db: Pick<DB, "customers">, customerId: ID, edit: RejectedClientEdit): Op | null {
  if (!clientConflict(db, customerId, edit)) return null;
  const c = db.customers.find((x) => x.id === customerId)!;
  if (edit.k === "fields") return { k: "customer.update", id: customerId, ...edit.patch, was: customerWasOf(c, edit.patch) };
  const base = peopleBaseOf(c.people);
  return base ? { k: "customer.people", id: customerId, people: edit.people, base } : null;
}
