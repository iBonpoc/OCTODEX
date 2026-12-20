import { describe, expect, it } from "vitest";
import type { DB } from "../src/data/types";
import type { OwnedItem } from "../src/data/outboxOwner";
import { keepQueuedRecords, LAID_OVER } from "../src/data/recordOverlay";

/** #4984 (К1, PR 1): a core record whose one-record change of mine still waits is shown as the phone has it over a read. */
const me = { userId: "u1", companyId: "c1" };
const other = { userId: "u2", companyId: "c1" };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const q = (id: string, op: object, owner: typeof me | null = me): OwnedItem => ({ id, op, at: "2026-12-20T00:00:00Z", tries: 3, stuck: true, ...(owner ? { owner } : {}) }) as unknown as OwnedItem;
const row = (n: number, v: string) => ({ id: U(n), v });
const db = (lists: Record<string, object[]>) => ({ customers: [], leads: [], activities: [], calendarEvents: [], tasks: [], notes: [], properties: [], invoices: [], payments: [], company: { name: "Co" }, ...lists }) as unknown as DB;
const vs = (d: DB, list: string) => ((d as unknown as Record<string, { v: string }[]>)[list] ?? []).map((x) => x.v);

describe("a read from the server under my queued one-record changes (the table)", () => {
  const cases: [string, object, string, number][] = [
    ["customer.update", { k: "customer.update", id: U(1), name: "x" }, "customers", 1],
    ["customer.tags", { k: "customer.tags", id: U(1), tagIds: [] }, "customers", 1],
    ["lead.add", { k: "lead.add", id: U(2) }, "leads", 2],
    ["lead.update", { k: "lead.update", id: U(2), cols: {} }, "leads", 2],
    ["lead.close", { k: "lead.close", leadId: U(2), activityId: U(3), status: "lost", reason: "x", from: "new" }, "leads", 2],
    ["lead.reopen", { k: "lead.reopen", leadId: U(2), activityId: U(3), from: "lost" }, "leads", 2],
    ["lead.assign", { k: "lead.assign", leadId: U(2), userId: U(9), activityId: U(3) }, "leads", 2],
    ["calendarEvent.save", { k: "calendarEvent.save", event: { id: U(4) }, isNew: false }, "calendarEvents", 4],
    ["task.save", { k: "task.save", task: { id: U(5) } }, "tasks", 5],
    ["note.add", { k: "note.add", id: U(6), subjectType: "customer", subjectId: U(1), body: "", visibility: "team" }, "notes", 6],
    ["note.update", { k: "note.update", id: U(6), body: "x" }, "notes", 6],
    ["property.update", { k: "property.update", id: U(7), city: "x" }, "properties", 7],
    ["property.save", { k: "property.save", property: { id: U(7) } }, "properties", 7],
  ];
  for (const [kind, op, list, n] of cases)
    it(`${kind}: the phone's ${list} row over the read; the others as read`, () => {
      const phone = db({ [list]: [row(n, "phone"), row(99, "other, phone")] });
      const read = db({ [list]: [row(n, "server, before"), row(99, "other, server newer")] });
      expect(vs(keepQueuedRecords(read, phone, [q("a", op)], me), list)).toEqual(["phone", "other, server newer"]);
    });
  it("a lead's step keeps its own activity too (made on the phone, not on the server yet)", () => {
    const phone = db({ leads: [row(2, "lost")], activities: [row(3, "closed")] });
    const read = db({ leads: [row(2, "new")], activities: [] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "lead.close", leadId: U(2), activityId: U(3), status: "lost", reason: "x", from: "new" })], me);
    expect(vs(out, "leads")).toEqual(["lost"]);
    expect(vs(out, "activities")).toEqual(["closed"]);
  });
  it("a stuck removal (calendarEvent.remove, note.update deleted): not back with the read", () => {
    const phone = db({ calendarEvents: [], notes: [] });
    const read = db({ calendarEvents: [row(4, "removed")], notes: [row(6, "removed")] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "calendarEvent.remove", id: U(4) }), q("b", { k: "note.update", id: U(6), deleted: true })], me);
    expect(vs(out, "calendarEvents")).toEqual([]);
    expect(vs(out, "notes")).toEqual([]);
  });
  it("made on the phone, not on the server yet: added; a phone that has not read the company yet: the read row stays", () => {
    expect(vs(keepQueuedRecords(db({ tasks: [] }), db({ tasks: [row(5, "new")] }), [q("a", { k: "task.save", task: { id: U(5) } })], me), "tasks")).toEqual(["new"]);
    expect(vs(keepQueuedRecords(db({ customers: [row(1, "server")] }), db({}), [q("a", { k: "customer.update", id: U(1) })], me), "customers")).toEqual(["server"]);
  });
  it("only mine (an older op with no owner is mine); none waiting — the read itself", () => {
    const phone = db({ customers: [row(1, "phone")] });
    const read = db({ customers: [row(1, "server")] });
    expect(keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }, other)], me)).toBe(read);
    expect(vs(keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }, null)], me), "customers")).toEqual(["phone"]);
    expect(keepQueuedRecords(read, phone, [], me)).toBe(read);
  });
  it("review of #4998: an op not in the table is not laid over — money, a merge, ops that make several records (#5001)", () => {
    const phone = db({ customers: [row(1, "phone")], leads: [row(2, "phone")], invoices: [row(8, "phone")], payments: [row(9, "phone")] });
    const read = db({ customers: [row(1, "server"), row(10, "dropped, server")], leads: [row(2, "server")], invoices: [row(8, "server")], payments: [] });
    const ops = [
      q("a", { k: "payment.record", id: U(9), invoiceId: U(8), amountCents: 100 }),
      q("b", { k: "invoice.pay", invoiceId: U(8), paymentId: U(9) }),
      q("c", { k: "customer.merge", keepId: U(1), dropId: U(10) }),
      q("d", { k: "lead.convert", leadId: U(2), customerId: U(11) }),
      q("e", { k: "customer.create", customerId: U(1) }),
      q("f", { k: "jobLine.save", line: { id: U(12), jobId: U(13) }, isNew: true }),
      q("g", { k: "catalog.save", item: { id: U(14) } }),
      q("h", { k: "module.op", module: "gutters", kind: "element.save", payload: { e: { id: U(1) } } }),
    ];
    expect(keepQueuedRecords(read, phone, ops, me)).toBe(read);
    for (const k of ["payment.record", "invoice.pay", "customer.merge", "lead.convert", "customer.create", "jobLine.save", "catalog.save", "module.op", "estimate.approve", "job.schedule"]) expect(LAID_OVER.has(k)).toBe(false);
  });
  it("second review: an op outside the table waiting too — nothing is laid over (the phone's row carries its traces)", () => {
    const pairs: [object, object, string, number][] = [
      [{ k: "lead.update", id: U(2), cols: {} }, { k: "lead.convert", leadId: U(2), customerId: U(11) }, "leads", 2],
      [{ k: "customer.update", id: U(10), name: "x" }, { k: "customer.merge", keepId: U(1), dropId: U(10) }, "customers", 10],
      [{ k: "customer.update", id: U(11), name: "x" }, { k: "customer.create", customerId: U(11) }, "customers", 11],
      [{ k: "task.save", task: { id: U(5) } }, { k: "job.schedule", jobId: U(13) }, "tasks", 5],
    ];
    for (const [inTable, outside, list, n] of pairs) {
      const read = db({ [list]: [row(n, "server")] });
      const out = keepQueuedRecords(read, db({ [list]: [row(n, "phone")] }), [q("a", inTable), q("b", outside)], me);
      expect(out).toBe(read);
    }
    // a module's or a photo's op waiting does not stop it: they have their own layer
    const read = db({ customers: [row(1, "server")] });
    const out = keepQueuedRecords(read, db({ customers: [row(1, "phone")] }), [q("a", { k: "customer.update", id: U(1) }), q("b", { k: "module.op", module: "gutters", kind: "element.save", payload: {} }), q("c", { k: "file.add", id: U(3), customerId: U(1) })], me);
    expect(vs(out, "customers")).toEqual(["phone"]);
  });
  it("review of #4998: a property's gate code is always the read's — after a restart (none on the phone) and outside the window (none in the read)", () => {
    const op = { k: "property.update", id: U(7), city: "x" };
    // after a restart the phone's copy has no code (memory only): the tech still sees the read's
    const restarted = keepQueuedRecords(db({ properties: [{ id: U(7), v: "server", gateCode: "1234" }] }), db({ properties: [{ id: U(7), v: "phone" }] }), [q("a", op)], me);
    expect((restarted as unknown as { properties: object[] }).properties).toEqual([{ id: U(7), v: "phone", gateCode: "1234" }]);
    // yesterday's copy holds a code the read no longer gives (out of can_see_gate_code's window): not shown
    const outside = keepQueuedRecords(db({ properties: [{ id: U(7), v: "server" }] }), db({ properties: [{ id: U(7), v: "phone", gateCode: "1234" }] }), [q("a", op)], me);
    expect((outside as unknown as { properties: object[] }).properties).toEqual([{ id: U(7), v: "phone" }]);
    // made on the phone, not on the server yet: no code until the read gives one
    const made = keepQueuedRecords(db({ properties: [] }), db({ properties: [{ id: U(7), v: "new", gateCode: "1" }] }), [q("a", { k: "property.save", property: { id: U(7) } })], me);
    expect((made as unknown as { properties: object[] }).properties).toEqual([{ id: U(7), v: "new" }]);
  });
  it("laid over a copy already laid over (the phone's copy as the next read) — the same", () => {
    const phone = db({ customers: [row(1, "phone")], tasks: [row(5, "new")] });
    const qs = [q("a", { k: "customer.update", id: U(1) }), q("b", { k: "task.save", task: { id: U(5) } })];
    const once = keepQueuedRecords(db({ customers: [row(1, "server")] }), phone, qs, me);
    expect(keepQueuedRecords(once, phone, qs, me)).toEqual(once);
  });
});
