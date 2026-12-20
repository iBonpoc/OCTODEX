import { describe, expect, it } from "vitest";
import type { DB } from "../src/data/types";
import type { OwnedItem } from "../src/data/outboxOwner";
import { keepQueuedRecords } from "../src/data/recordOverlay";

/** #4984 (К1): a core record whose change of mine still waits is shown as the phone has it over a read from the server. */
const me = { userId: "u1", companyId: "c1" };
const other = { userId: "u2", companyId: "c1" };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const q = (id: string, op: object, owner: typeof me | null = me): OwnedItem => ({ id, op, at: "2026-12-20T00:00:00Z", tries: 3, stuck: true, ...(owner ? { owner } : {}) }) as unknown as OwnedItem;
const cust = (n: number, name: string) => ({ id: U(n), name });
const ev = (n: number, title: string) => ({ id: U(n), title });
const db = (customers: object[], calendarEvents: object[], extra: object = {}) => ({ customers, calendarEvents, company: { name: "Co" }, ...extra }) as unknown as DB;
const names = (d: DB) => d.customers.map((c) => (c as unknown as { name: string }).name);
const evIds = (d: DB) => (d.calendarEvents ?? []).map((e) => e.id);

describe("a read from the server under my queued core changes", () => {
  it("a stuck edit of a client: the phone's version, the others as read", () => {
    const phone = db([cust(1, "Ann (phone)"), cust(2, "Bob")], []);
    const read = db([cust(1, "Ann (server, before)"), cust(2, "Bob (server, newer)")], []);
    const out = keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1), name: "Ann (phone)" })], me);
    expect(names(out)).toEqual(["Ann (phone)", "Bob (server, newer)"]);
  });
  it("a stuck removal: the record does not come back; a record made on the phone and not on the server yet: there", () => {
    const phone = db([], [ev(5, "new")]);
    const read = db([], [ev(4, "removed on the phone")]);
    const out = keepQueuedRecords(read, phone, [q("a", { k: "calendarEvent.remove", id: U(4) }), q("b", { k: "calendarEvent.save", event: ev(5, "new"), isNew: true })], me);
    expect(evIds(out)).toEqual([U(5)]);
  });
  it("a reference does not freeze the record it names (an op about one record that refers to a client)", () => {
    const phone = db([cust(1, "Ann (phone)")], []);
    const read = db([cust(1, "Ann (server, newer)")], []);
    const out = keepQueuedRecords(read, phone, [q("a", { k: "note.add", id: U(9), customerId: U(1), text: "hi" })], me);
    expect(names(out)).toEqual(["Ann (server, newer)"]);
  });
  it("only mine (an older op with no owner is mine); module ops and settings — not here; none — the read itself", () => {
    const phone = db([cust(1, "Ann (phone)")], []);
    const read = db([cust(1, "Ann (server)")], []);
    expect(keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }, other)], me)).toBe(read);
    expect(names(keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }, null)], me))).toEqual(["Ann (phone)"]);
    expect(keepQueuedRecords(read, phone, [q("a", { k: "module.op", module: "gutters", kind: "element.save", payload: { e: { id: U(1) } } })], me)).toBe(read);
    expect(keepQueuedRecords(read, phone, [], me)).toBe(read);
  });
  it("files are the photos' (#4982), the company is one row — neither is touched", () => {
    const phone = db([], [], { files: [{ id: U(3), kind: "photo" }] });
    const read = db([], [], { files: [] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "file.add", id: U(3), customerId: U(1) })], me);
    expect((out as unknown as { files: unknown[] }).files).toEqual([]);
    expect(out.company).toBe(read.company);
  });
  it("a phone that has not read the company yet (its copy lacks the record): the read row stays — never dropped by absence", () => {
    const phone = db([], []);
    const read = db([cust(1, "Ann (server)")], [ev(4, "on the server")]);
    const out = keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }), q("b", { k: "calendarEvent.save", event: ev(4, "x"), isNew: false })], me);
    expect(names(out)).toEqual(["Ann (server)"]);
    expect(evIds(out)).toEqual([U(4)]);
  });
  it("review: a voided invoice (moved to voidInvoices on the phone) is not in both lists", () => {
    const inv = { id: U(30), totalCents: 100 };
    const phone = db([], [], { invoices: [], voidInvoices: [{ ...inv, reason: "x" }] });
    const read = db([], [], { invoices: [inv], voidInvoices: [] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "invoice.void", id: U(30), jobId: U(31), reason: "x", totalCents: 100 })], me) as unknown as { invoices: { id: string }[]; voidInvoices: { id: string }[] };
    expect(out.invoices.map((x) => x.id)).toEqual([]);
    expect(out.voidInvoices.map((x) => x.id)).toEqual([U(30)]);
  });
  it("review: a note removed by note.update deleted, the dropped client of a merge — not back", () => {
    const phone = db([cust(1, "Keep")], [], { notes: [] });
    const read = db([cust(1, "Keep"), cust(2, "Dropped")], [], { notes: [{ id: U(40), body: "removed" }] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "note.update", id: U(40), deleted: true }), q("b", { k: "customer.merge", keepId: U(1), dropId: U(2) })], me) as unknown as DB & { notes: unknown[] };
    expect(out.notes).toEqual([]);
    expect(names(out)).toEqual(["Keep"]);
  });
  it("review: an op that names its record by <kind>Id (lead.close → leadId) is laid over; a line takes its job with it", () => {
    const phone = db([], [], { leads: [{ id: U(50), status: "lost" }], jobs: [{ id: U(60), amountCents: 300 }], jobLines: [{ id: U(61), jobId: U(60), totalCents: 300 }] });
    const read = db([], [], { leads: [{ id: U(50), status: "new" }], jobs: [{ id: U(60), amountCents: 0 }], jobLines: [] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "lead.close", leadId: U(50), reason: "x" }), q("b", { k: "jobLine.save", line: { id: U(61), jobId: U(60) }, isNew: true })], me) as unknown as { leads: { status: string }[]; jobs: { amountCents: number }[]; jobLines: unknown[] };
    expect(out.leads[0]!.status).toBe("lost");
    expect(out.jobs[0]!.amountCents).toBe(300);
    expect(out.jobLines).toHaveLength(1);
  });
  it("laid twice — the same", () => {
    const phone = db([cust(1, "Ann (phone)")], [ev(5, "new")]);
    const qs = [q("a", { k: "customer.update", id: U(1) }), q("b", { k: "calendarEvent.save", event: ev(5, "new"), isNew: true })];
    const once = keepQueuedRecords(db([cust(1, "x")], []), phone, qs, me);
    expect(keepQueuedRecords(once, phone, qs, me)).toEqual(once);
  });
});
