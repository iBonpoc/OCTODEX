/**
 * #4601: «Сохранить мои» on the card «Клиента изменили на другом телефоне» — the refused edit is kept on the card, the card
 * knows what the other phone changed, and the same edit goes again against what the server has now (src/data/rejectedClientEdit).
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { applyCustomerPatch, customerWasOf } from "../src/data/customerPatch";
import { rejectedOf } from "../src/data/outboxRejected";
import { clientConflict, clientEditOf, resaveClientOp, type RejectedClientEdit } from "../src/data/rejectedClientEdit";
import type { Customer, Person } from "../src/data/types";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const person = (n: number, name: string, extra: Partial<Person> = {}): Person => ({ id: U(n), name, role: n === 1 ? "main" : "other", phones: [], emails: [], ...extra });
const client = (over: Partial<Customer> = {}): Customer => ({ id: "c-1", name: "Ann Lee", firstName: "Ann", lastName: "Lee", ...over }) as Customer;
const db = (c?: Customer) => ({ customers: c ? [c] : [] });
const at = Date.parse("2026-12-17T12:00:00Z");
const who = { userId: "u-1", companyId: "co-1" };

describe("#4601 the refused client edit on the card", () => {
  it("a refused checked edit (fields / people) is kept on the card; an unchecked one (older build) has nothing to keep", () => {
    const fields: Op = { k: "customer.update", id: "c-1", firstName: "Bea", phone: "555", was: { firstName: "Ann" } };
    const card = rejectedOf({ id: "q1", op: fields, at: "", tries: 0 }, "x", at, who, "row_version_conflict");
    expect(card?.clientEdit).toEqual({ k: "fields", patch: { firstName: "Bea", phone: "555" }, was: { firstName: "Ann" } });
    const people: Op = { k: "customer.people", id: "c-1", people: [person(1, "Ann")], base: [person(1, "Ann"), person(2, "Bob")] };
    expect(rejectedOf({ id: "q2", op: people, at: "", tries: 0 }, "x", at, who, "row_version_conflict")?.clientEdit).toEqual({ k: "people", people: [person(1, "Ann")], base: [person(1, "Ann"), person(2, "Bob")] });
    expect(clientEditOf({ k: "customer.update", id: "c-1", firstName: "Bea" })).toBeUndefined();
    expect(clientEditOf({ k: "customer.people", id: "c-1", people: [] })).toBeUndefined();
    expect(clientEditOf({ k: "lead.people", id: "l-1", people: [], base: [] })).toBeUndefined();
  });
});

describe("#4601 what the other phone changed", () => {
  const edit: RejectedClientEdit = { k: "fields", patch: { firstName: "Bea", lastName: "Lee" }, was: customerWasOf(client(), { firstName: "Bea", lastName: "Lee" }) };
  it("fields: only the ones the server has otherwise now — what it was, theirs, mine", () => {
    expect(clientConflict(db(client({ firstName: "Cat" })), "c-1", edit)).toEqual({ k: "fields", changes: [{ field: "firstName", was: "Ann", theirs: "Cat", mine: "Bea" }] });
  });
  it("the server's copy not here yet (the client still shows the refused edit or the opening) — null, no «Сохранить мои»", () => {
    expect(clientConflict(db(client()), "c-1", edit)).toBeNull();
    expect(resaveClientOp(db(client()), "c-1", edit)).toBeNull();
  });
  it("the refused edit still applied on the phone (the store applies it at once; the server's copy not here yet) — null, no loop of refusals", () => {
    const shown = applyCustomerPatch(client(), edit.k === "fields" ? edit.patch : {});
    expect(clientConflict(db(shown), "c-1", edit)).toBeNull();
    expect(resaveClientOp(db(shown), "c-1", edit)).toBeNull();
    const pe: RejectedClientEdit = { k: "people", people: [person(1, "Ann")], base: [person(1, "Ann"), person(2, "Bob")] };
    expect(clientConflict(db(client({ people: [person(1, "Ann")] })), "c-1", pe)).toBeNull();
    expect(resaveClientOp(db(client({ people: [person(1, "Ann")] })), "c-1", pe)).toBeNull();
  });
  it("the other phone set the very value I meant — nothing to save over; only a field they set otherwise is named", () => {
    const two: RejectedClientEdit = { k: "fields", patch: { firstName: "Bea", lastName: "Lim" }, was: { firstName: "Ann", lastName: "Lee" } };
    expect(clientConflict(db(client({ firstName: "Bea" })), "c-1", two)).toBeNull();
    expect(clientConflict(db(client({ firstName: "Bea", lastName: "Kay" })), "c-1", two)).toEqual({ k: "fields", changes: [{ field: "lastName", was: "Lee", theirs: "Kay", mine: "Lim" }] });
  });
  it("the server reads phones back in another order — no change", () => {
    const ph = [{ number: "1", label: "mobile", primary: true }, { number: "2", label: "home", primary: false }] as Person["phones"];
    const pe: RejectedClientEdit = { k: "people", people: [person(1, "Ann")], base: [person(1, "Ann", { phones: ph }), person(2, "Bob")] };
    expect(clientConflict(db(client({ people: [person(1, "Ann", { phones: [ph[1]!, ph[0]!] }), person(2, "Bob")] })), "c-1", pe)).toBeNull();
  });
  it("the client gone meanwhile (deleted, merged) — null", () => {
    expect(clientConflict(db(), "c-1", edit)).toBeNull();
    expect(resaveClientOp(db(), "c-1", edit)).toBeNull();
  });
  it("people: added, removed, changed by name; the order alone names the new main person", () => {
    const base = [person(1, "Ann"), person(2, "Bob")];
    const pe: RejectedClientEdit = { k: "people", people: [person(1, "Ann")], base };
    const now = [person(1, "Ann", { phones: [{ number: "555", label: "mobile", primary: true }] } as Partial<Person>), person(3, "Cy")];
    expect(clientConflict(db(client({ people: now })), "c-1", pe)).toEqual({ k: "people", changes: { added: ["Cy"], removed: ["Bob"], changed: ["Ann"] } });
    expect(clientConflict(db(client({ people: [person(2, "Bob"), person(1, "Ann")] })), "c-1", pe)).toEqual({ k: "people", changes: { added: [], removed: [], changed: ["Bob"] } });
    expect(clientConflict(db(client({ people: base })), "c-1", pe)).toBeNull();
  });
});

describe("#4601 «Сохранить мои»: the same edit against what the server has now", () => {
  it("fields: the same patch, `was` = the server's values now — the server's check passes, over the other phone's change", () => {
    const edit: RejectedClientEdit = { k: "fields", patch: { firstName: "Bea", phone: "555" }, was: { firstName: "Ann" } };
    expect(resaveClientOp(db(client({ firstName: "Cat" })), "c-1", edit)).toEqual({ k: "customer.update", id: "c-1", firstName: "Bea", phone: "555", was: { firstName: "Cat" } });
  });
  it("people: my list, `base` = the server's list now; a list with an id the server never gave — null, never unchecked", () => {
    const pe: RejectedClientEdit = { k: "people", people: [person(1, "Ann")], base: [person(1, "Ann"), person(2, "Bob")] };
    const now = [person(1, "Ann"), person(3, "Cy")];
    expect(resaveClientOp(db(client({ people: now })), "c-1", pe)).toEqual({ k: "customer.people", id: "c-1", people: [person(1, "Ann")], base: now });
    expect(resaveClientOp(db(client({ people: [person(1, "Ann"), { ...person(3, "Cy"), id: "c-1-main" }] })), "c-1", pe)).toBeNull();
  });
});
