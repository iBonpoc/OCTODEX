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
