import { describe, expect, it } from "vitest";
import { queueWhat } from "../src/data/queueWhat";
import type { Op } from "../src/cloud/ops";
import { describedRejected, type RejectedOp } from "../src/data/outboxRejected";
import type { DB } from "../src/data/types";

const db = {
  customers: [{ id: "c1", name: "Sarah Mitchell" }],
  leads: [{ id: "l1", name: "John Doe" }],
  jobs: [{ id: "j1", customerId: "c1" }],
  visits: [{ id: "v1", jobId: "j1" }],
  estimates: [],
  invoices: [{ id: "i1", customerId: "c1" }],
  properties: [],
} as unknown as DB;
const what = (op: object) => queueWhat(op as Op, db);

describe("#5362: whom a waiting change is about and its sum", () => {
  it("the name the change carries", () => {
    expect(what({ k: "lead.add", id: "new", name: "Ann Lee" })).toEqual({ of: "Ann Lee" });
  });
  it("through the record it points at: the lead, the client of an invoice, the visit's job", () => {
    expect(what({ k: "lead.reply", leadId: "l1" })).toEqual({ of: "John Doe", href: "/lead/l1" });
    expect(what({ k: "invoice.pay", invoiceId: "i1", amountCents: 12000 })).toEqual({ of: "Sarah Mitchell", amountCents: 12000, href: "/invoice/i1" });
    expect(what({ k: "visit.step", visitId: "v1" })).toEqual({ of: "Sarah Mitchell", href: "/visit/v1" });
  });
  it("nothing found: no name is guessed", () => {
    expect(what({ k: "task.save", task: { id: "t", subjectType: "lead", subjectId: "nope" } })).toEqual({});
  });
  it("a row opens its record only when it is on the device: a new one, a deleted one, a screen of no record", () => {
    expect(what({ k: "lead.add", id: "l1", name: "John Doe" }).href).toBe("/lead/l1");
    expect(what({ k: "lead.add", id: "gone", name: "Ann" }).href).toBeUndefined();
    expect(what({ k: "job.update", id: "gone" }).href).toBeUndefined();
    expect(what({ k: "company.save" }).href).toBeUndefined();
  });
});

describe("#5362: what a refused change's card is about", () => {
  const card = (id: string, kind: string, what = "change") => ({ id, kind, what, href: "/lead/l1", error: "x", at: "2026-12-25T00:00:00Z" }) as unknown as RejectedOp;
  it("takes the name at the moment of the refusal", () => {
    expect(describedRejected([], [card("a", "lead.update")], "Maria Lopez")).toMatchObject([{ of: "Maria Lopez" }]);
  });
  it("several refusals of one record are counted and named; another card is left as it is", () => {
    const other = card("b", "expense.add");
    const one = describedRejected([other], [other, card("a", "lead.update")], "Maria");
    const two = describedRejected(one, [other, card("a", "note.add")]);
    const three = describedRejected(two, [other, card("a", "task.save")]);
    expect(three[0]).toBe(other);
    expect(three[1]).toMatchObject({ of: "Maria", kinds: ["lead.update", "note.add", "task.save"] });
  });
  it("a module's card has its own count", () => {
    const m = card("m", "module.op", "module");
    expect(describedRejected([m], [{ ...m }])[0]!.kinds).toBeUndefined();
  });
});

describe("#5362 review: an expense edit, a note, a job's line — the record's name and sum from this device", () => {
  const full = {
    ...db,
    me: "m1",
    expenses: [{ id: "e1", jobId: "j1", vendor: "ABC Supply", amountCents: 4500, memberId: "m1" }, { id: "e2", jobId: null, vendor: "Home Depot", amountCents: 900, memberId: "other" }],
    notes: [{ id: "n1", subjectType: "lead", subjectId: "l1" }],
    jobLines: [{ id: "ln1", jobId: "j1", totalCents: 25000 }, { id: "ln2", jobId: "j1", totalCents: 0, priceHidden: true }],
  } as unknown as DB;
  const of = (op: object, tech = false) => queueWhat(op as Op, full, tech);
  it("an expense edit", () => {
    expect(of({ k: "expense.update", id: "e1", set: { vendor: "X" }, was: {} })).toMatchObject({ of: "Sarah Mitchell", amountCents: 4500 });
    expect(of({ k: "expense.update", id: "e1", set: { amountCents: 5000 }, was: {} })).toMatchObject({ amountCents: 5000 });
    expect(of({ k: "expense.update", id: "e2", set: {}, was: {} })).toMatchObject({ of: "Home Depot", amountCents: 900 });
  });
  it("a note: whom it is on", () => {
    expect(of({ k: "note.update", id: "n1", body: "x" })).toMatchObject({ of: "John Doe" });
    expect(of({ k: "note.add", id: "n2", subjectType: "lead", subjectId: "l1", body: "x", visibility: "team" })).toMatchObject({ of: "John Doe" });
  });
  it("a job's line: the client and the line's sum", () => {
    expect(of({ k: "jobLine.save", line: { id: "ln1", jobId: "j1" }, isNew: false })).toMatchObject({ of: "Sarah Mitchell", amountCents: 25000 });
    expect(of({ k: "jobLine.remove", id: "ln1" })).toMatchObject({ of: "Sarah Mitchell" });
  });
  it("a technician is not shown sums that are not his", () => {
    expect(of({ k: "expense.update", id: "e1", set: {}, was: {} }, true).amountCents).toBe(4500);
    expect(of({ k: "expense.update", id: "e2", set: {}, was: {} }, true).amountCents).toBeUndefined();
    expect(of({ k: "jobLine.save", line: { id: "ln1", jobId: "j1" }, isNew: false }, true).amountCents).toBeUndefined();
    expect(of({ k: "jobLine.save", line: { id: "ln2", jobId: "j1" }, isNew: false }).amountCents).toBeUndefined();
  });
});
