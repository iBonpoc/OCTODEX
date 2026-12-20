import { describe, expect, it } from "vitest";
import type { DB } from "../src/data/types";
import type { OwnedItem, Touched } from "../src/data/outboxOwner";
import { foldRun, keepQueuedRecords, mergeTouched, readGateCodes, touchedBy } from "../src/data/recordOverlay";
import { coalesced } from "../src/data/outboxCoalesce";

/** #4984 + #5001 (К1): the core records my waiting ops changed are shown as the phone has them over a read — all of an op's together. */
const me = { userId: "u1", companyId: "c1" };
const other = { userId: "u2", companyId: "c1" };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const q = (id: string, op: object, touched: Touched | undefined, owner: typeof me | null = me): OwnedItem =>
  ({ id, op, at: "2026-12-20T00:00:00Z", tries: 3, stuck: true, ...(owner ? { owner } : {}), ...(touched ? { touched } : {}) }) as unknown as OwnedItem;
const row = (n: number, v: string) => ({ id: U(n), v });
const db = (lists: Record<string, object[]>) => ({ customers: [], leads: [], activities: [], calendarEvents: [], tasks: [], notes: [], properties: [], jobs: [], jobLines: [], visits: [], estimates: [], invoices: [], payments: [], catalog: [], company: { name: "Co" }, ...lists }) as unknown as DB;
const vs = (d: DB, list: string) => ((d as unknown as Record<string, { v: string }[]>)[list] ?? []).map((x) => x.v);
const k = (...ns: number[]) => Object.fromEntries(ns.map((n) => [U(n), "keep" as const]));
const g = (...ns: number[]) => Object.fromEntries(ns.map((n) => [U(n), "gone" as const]));

describe("touchedBy: the records a mutation changed, by reference", () => {
  it("a changed and a new record — keep; a removed one — gone; the same object — not touched; the same list — not looked at", () => {
    const a = row(1, "a"), b = row(2, "b"), c = row(3, "c");
    const prev = db({ customers: [a, b, c], tasks: [row(9, "t")] });
    const next = { ...prev, customers: [a, { ...b, v: "b2" }, row(4, "new")] } as unknown as DB;
    expect(touchedBy(prev, next)).toEqual({ customers: { ...k(2, 4), ...g(3) } });
  });
  it("a copy equal by fields is still a change (by reference only — the director's condition 1); nothing changed — {}", () => {
    const a = row(1, "a");
    const prev = db({ customers: [a] });
    expect(touchedBy(prev, { ...prev, customers: [{ ...a }] } as unknown as DB)).toEqual({ customers: k(1) });
    expect(touchedBy(prev, prev)).toEqual({});
    expect(touchedBy(prev, { ...prev, customers: [a] } as unknown as DB)).toEqual({});
  });
  it("the person's own settings (prefs) and rows without an id are not looked at; ids in lower case", () => {
    const prev = db({ customers: [] });
    const next = { ...prev, prefs: { a: 1 }, customers: [{ id: "ABC" }, { name: "no id" }] } as unknown as DB;
    expect(touchedBy(prev, next)).toEqual({ customers: { abc: "keep" } });
  });
  it("review №1: the company (or a module's data) changed with records — unknown (company.materialMarkup: the markup and the catalog's prices)", () => {
    const prev = db({ catalog: [row(1, "$1.30")] });
    expect(touchedBy(prev, { ...prev, company: { name: "Co", materialMarkupBps: 4000 }, catalog: [row(1, "$1.40")] } as unknown as DB)).toBeUndefined();
    expect(touchedBy(prev, { ...prev, moduleData: { x: 1 } } as unknown as DB)).toBeUndefined();
  });
});

describe("a read from the server under my queued ops (their touched records)", () => {
  it("one record: the phone's row over the read; the others as read", () => {
    const phone = db({ customers: [row(1, "phone"), row(99, "other, phone")] });
    const read = db({ customers: [row(1, "server, before"), row(99, "other, server newer")] });
    expect(vs(keepQueuedRecords(read, phone, [q("a", { k: "customer.update", id: U(1) }, { customers: k(1) })], me), "customers")).toEqual(["phone", "other, server newer"]);
  });
  it("#5001 money: a stuck payment keeps its invoice paid — the payment and the invoice together", () => {
    const phone = db({ invoices: [row(8, "paid")], payments: [row(9, "$100")] });
    const read = db({ invoices: [row(8, "unpaid")], payments: [] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "payment.record", id: U(9), invoiceId: U(8) }, { invoices: k(8), payments: k(9) })], me);
    expect(vs(out, "invoices")).toEqual(["paid"]);
    expect(vs(out, "payments")).toEqual(["$100"]);
  });
  it("#5001 merge: the dropped client does not come back, its records stay with the kept one", () => {
    const phone = db({ customers: [row(1, "kept")], estimates: [row(20, "of kept")], jobs: [row(21, "of kept")] });
    const read = db({ customers: [row(1, "kept"), row(10, "dropped")], estimates: [row(20, "of dropped")], jobs: [row(21, "of dropped"), row(22, "someone's")] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "customer.merge", keepId: U(1), dropId: U(10) }, { customers: { ...k(1), ...g(10) }, estimates: k(20), jobs: k(21) })], me);
    expect(vs(out, "customers")).toEqual(["kept"]);
    expect(vs(out, "estimates")).toEqual(["of kept"]);
    expect(vs(out, "jobs")).toEqual(["of kept", "someone's"]);
  });
  it("#5001 an op that makes several records (lead.convert): the client, the address, the job and the lead together", () => {
    const phone = db({ leads: [row(2, "won")], customers: [row(11, "new client")], properties: [row(12, "new address")], jobs: [row(13, "new job")] });
    const read = db({ leads: [row(2, "new")] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "lead.convert", leadId: U(2) }, { leads: k(2), customers: k(11), properties: k(12), jobs: k(13) })], me);
    expect([vs(out, "leads"), vs(out, "customers"), vs(out, "properties"), vs(out, "jobs")]).toEqual([["won"], ["new client"], ["new address"], ["new job"]]);
  });
  it("#5001 a job line: the line and the job's sum together (recount)", () => {
    const phone = db({ jobLines: [row(30, "$50")], jobs: [row(13, "sum $50")] });
    const read = db({ jobLines: [], jobs: [row(13, "sum $0")] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "jobLine.save", line: { id: U(30), jobId: U(13) }, isNew: true }, { jobLines: k(30), jobs: k(13) })], me);
    expect([vs(out, "jobLines"), vs(out, "jobs")]).toEqual([["$50"], ["sum $50"]]);
  });
  it("the last op of mine about a record decides: made then removed — not shown; removed then made again — the phone's", () => {
    const read = db({ tasks: [row(5, "server")] });
    expect(vs(keepQueuedRecords(read, db({ tasks: [] }), [q("a", {}, { tasks: k(5) }), q("b", {}, { tasks: g(5) })], me), "tasks")).toEqual([]);
    expect(vs(keepQueuedRecords(read, db({ tasks: [row(5, "phone")] }), [q("a", {}, { tasks: g(5) }), q("b", {}, { tasks: k(5) })], me), "tasks")).toEqual(["phone"]);
  });
  it("made on the phone, not on the server yet: added; a phone that has not read the company yet: the read row stays", () => {
    expect(vs(keepQueuedRecords(db({ tasks: [] }), db({ tasks: [row(5, "new")] }), [q("a", { k: "task.save" }, { tasks: k(5) })], me), "tasks")).toEqual(["new"]);
    expect(vs(keepQueuedRecords(db({ customers: [row(1, "server")] }), db({}), [q("a", { k: "customer.update" }, { customers: k(1) })], me), "customers")).toEqual(["server"]);
  });
  it("only mine (an older op with no owner is mine); none waiting — the read itself", () => {
    const phone = db({ customers: [row(1, "phone")] });
    const read = db({ customers: [row(1, "server")] });
    expect(keepQueuedRecords(read, phone, [q("a", { k: "customer.update" }, { customers: k(1) }, other)], me)).toBe(read);
    expect(vs(keepQueuedRecords(read, phone, [q("a", { k: "customer.update" }, { customers: k(1) }, null)], me), "customers")).toEqual(["phone"]);
    expect(keepQueuedRecords(read, phone, [], me)).toBe(read);
  });
  it("condition 2: an item of mine without touched (an older build) — nothing is laid over while it waits", () => {
    const read = db({ customers: [row(1, "server")] });
    const out = keepQueuedRecords(read, db({ customers: [row(1, "phone")] }), [q("a", { k: "customer.update" }, { customers: k(1) }), q("b", { k: "payment.record" }, undefined)], me);
    expect(out).toBe(read);
  });
  it("a module's, a photo's op and me.location (own layer / no record, no touched) do not stop it", () => {
    const read = db({ customers: [row(1, "server")] });
    const ops = [q("a", { k: "customer.update" }, { customers: k(1) }), q("b", { k: "module.op", module: "gutters", kind: "element.save", payload: {} }, undefined), q("c", { k: "file.add" }, undefined), q("d", { k: "me.location", on: true }, undefined)];
    expect(vs(keepQueuedRecords(read, db({ customers: [row(1, "phone")] }), ops, me), "customers")).toEqual(["phone"]);
  });
  it("condition 5: the op refused or taken back leaves the queue — the next read is the server's", () => {
    const read = db({ customers: [row(1, "server")] });
    expect(keepQueuedRecords(read, db({ customers: [row(1, "phone")] }), [], me)).toBe(read);
  });
  describe("review of #4998: a property's gate code is the read's (property_secrets under RLS), never the phone's copy", () => {
    const op = { k: "property.update", id: U(7), city: "x" };
    const props = (d: DB) => (d as unknown as { properties: object[] }).properties;
    it("after a restart (the phone's copy has none — memory only): the tech still sees the read's", () => {
      expect(props(keepQueuedRecords(db({ properties: [{ id: U(7), v: "server", gateCode: "1234" }] }), db({ properties: [{ id: U(7), v: "phone" }] }), [q("a", op, { properties: k(7) })], me))).toEqual([{ id: U(7), v: "phone", gateCode: "1234" }]);
    });
    it("yesterday's copy holds a code the read no longer gives (out of can_see_gate_code's window): not shown", () => {
      expect(props(keepQueuedRecords(db({ properties: [{ id: U(7), v: "server" }] }), db({ properties: [{ id: U(7), v: "phone", gateCode: "1234" }] }), [q("a", op, { properties: k(7) })], me))).toEqual([{ id: U(7), v: "phone" }]);
    });
    it("made on the phone, not on the server yet: no code until the read gives one", () => {
      expect(props(keepQueuedRecords(db({ properties: [] }), db({ properties: [{ id: U(7), v: "new", gateCode: "1" }] }), [q("a", { k: "property.save", property: { id: U(7) } }, { properties: k(7) })], me))).toEqual([{ id: U(7), v: "new" }]);
    });
    it("shift 66 п.2: the code I typed still waits (property.gate) — mine stays, also on a new address", () => {
      const gate = q("b", { k: "property.gate", id: U(7), code: "9999" }, { properties: k(7) });
      expect(props(keepQueuedRecords(db({ properties: [] }), db({ properties: [{ id: U(7), v: "new", gateCode: "9999" }] }), [q("a", { k: "property.save", property: { id: U(7) } }, { properties: k(7) }), gate], me))).toEqual([{ id: U(7), v: "new", gateCode: "9999" }]);
    });
    it("shift 66 п.1: the plan parked (the phone's copy whole) — the codes are the read's, my waiting one mine", () => {
      const kept = db({ properties: [{ id: U(7), v: "phone", gateCode: "old" }, { id: U(8), v: "phone", gateCode: "typed" }, { id: U(9), v: "phone" }] });
      const read = db({ properties: [{ id: U(7), v: "server" }, { id: U(8), v: "server", gateCode: "server" }, { id: U(9), v: "server", gateCode: "4321" }] });
      expect(props(readGateCodes(kept, read, [q("a", { k: "property.gate", id: U(8), code: "typed" }, { properties: k(8) })], me))).toEqual([{ id: U(7), v: "phone" }, { id: U(8), v: "phone", gateCode: "typed" }, { id: U(9), v: "phone", gateCode: "4321" }]);
    });
  });
  it("shift 66 (Б): a held job holds ALL its lines — another person's new line waits with it; another job's line is the read's", () => {
    const phone = db({ jobs: [row(13, "sum $50")], jobLines: [{ id: U(30), jobId: U(13), v: "mine" }] });
    const read = db({ jobs: [row(13, "sum $70")], jobLines: [{ id: U(31), jobId: U(13), v: "theirs" }, { id: U(32), jobId: U(14), v: "other job" }] });
    const out = keepQueuedRecords(read, phone, [q("a", { k: "jobLine.save" }, { jobLines: k(30), jobs: k(13) })], me);
    expect([vs(out, "jobs"), vs(out, "jobLines")]).toEqual([["sum $50"], ["other job", "mine"]]);
  });
  it("shift 66 (Б): a cold phone (the sum not on it) hides nothing", () => {
    const read = db({ invoices: [row(8, "server")], payments: [{ id: U(9), invoiceId: U(8), v: "theirs" }] });
    expect(keepQueuedRecords(read, db({}), [q("a", { k: "payment.record" }, { invoices: k(8) })], me)).toBe(read);
  });
  describe("review of #4998 п.2 + second review №2: records of my dropped ops (refused / taken back) since the last read", () => {
    it("a waiting op sharing a record with them is not laid over at all; an unrelated one still is", () => {
      const phone = db({ customers: [row(1, "refused edit"), row(2, "phone")], tasks: [row(5, "phone")] });
      const read = db({ customers: [row(1, "server"), row(2, "server")], tasks: [row(5, "server")] });
      const out = keepQueuedRecords(read, phone, [q("a", { k: "customer.tags" }, { customers: k(1, 2) }), q("b", { k: "task.save" }, { tasks: k(5) })], me, [{ customers: k(1) }]);
      expect([vs(out, "customers"), vs(out, "tasks")]).toEqual([["server", "server"], ["phone"]]);
    });
    it("shift 66 №4 (money): P1 refused, P2 of the same invoice still waiting — P2 is never released: the invoice and all its payments the phone's (paid = payments; no payment vanishes to be taken again)", () => {
      const phone = db({ invoices: [row(8, "paid P1+P2")], payments: [{ id: U(7), invoiceId: U(8), v: "P1" }, { id: U(9), invoiceId: U(8), v: "P2" }] });
      const read = db({ invoices: [row(8, "unpaid")], payments: [] });
      const out = keepQueuedRecords(read, phone, [q("b", { k: "payment.record" }, { invoices: k(8), payments: k(9) })], me, [{ invoices: k(8), payments: k(7) }]);
      expect([vs(out, "invoices"), vs(out, "payments")]).toEqual([["paid P1+P2"], ["P1", "P2"]]);
    });
    it("in turn: an op sharing a record with a released one is released too (not money)", () => {
      const phone = db({ customers: [row(1, "p")], notes: [row(13, "p")] });
      const read = db({ customers: [row(1, "s")], notes: [row(13, "s")] });
      const ops = [q("a", {}, { customers: k(1), notes: k(13) }), q("b", {}, { notes: k(13) })];
      expect(keepQueuedRecords(read, phone, [ops[1]!, ops[0]!], me, [{ customers: k(1) }])).toBe(read);
    });
    it("a money op shares the dropped record: it stays, and the non-money one sharing only with it is not released", () => {
      const phone = db({ customers: [row(1, "p")], invoices: [row(8, "p")] });
      const read = db({ customers: [row(1, "s")], invoices: [row(8, "s")] });
      const out = keepQueuedRecords(read, phone, [q("a", {}, { customers: k(1), invoices: k(8) })], me, [{ customers: k(1) }]);
      expect([vs(out, "customers"), vs(out, "invoices")]).toEqual([["p"], ["p"]]);
    });
  });
  it("shift 66 №2: my op sent while the read was on its way (the read was taken before it arrived) — its records held as the phone has them", () => {
    const phone = db({ invoices: [row(8, "paid")], payments: [{ id: U(9), invoiceId: U(8), v: "mine" }] });
    const read = db({ invoices: [row(8, "unpaid")], payments: [] });
    const out = keepQueuedRecords(read, phone, [], me, [], [{ invoices: k(8), payments: k(9) }]);
    expect([vs(out, "invoices"), vs(out, "payments")]).toEqual([["paid"], ["mine"]]);
  });
  it("shift 66 №1: a held credit note holds all its applications", () => {
    const phone = db({ creditNotes: [row(70, "applied $10")], creditApplications: [{ id: U(71), creditNoteId: U(70), invoiceId: U(99), v: "mine" }] });
    const read = db({ creditNotes: [row(70, "applied $0")], creditApplications: [{ id: U(72), creditNoteId: U(70), invoiceId: U(98), v: "theirs" }] });
    const out = keepQueuedRecords(read, phone, [q("a", {}, { creditNotes: k(70), creditApplications: k(71) })], me);
    expect([vs(out, "creditNotes"), vs(out, "creditApplications")]).toEqual([["applied $10"], ["mine"]]);
  });
  it("second review №4: a held invoice holds its credits too; a held job its change orders", () => {
    const phone = db({ invoices: [row(8, "mine")], creditApplications: [], jobs: [row(13, "mine")], changeOrders: [] });
    const read = db({ invoices: [row(8, "s")], creditApplications: [{ id: U(60), invoiceId: U(8), v: "their credit" }], jobs: [row(13, "s")], changeOrders: [{ id: U(61), jobId: U(13), v: "their CO" }] });
    const out = keepQueuedRecords(read, phone, [q("a", {}, { invoices: k(8), jobs: k(13) })], me);
    expect([vs(out, "creditApplications"), vs(out, "changeOrders")]).toEqual([[], []]);
  });
  it("laid over a copy already laid over (the phone's copy as the next read) — the same", () => {
    const phone = db({ customers: [row(1, "phone")], tasks: [row(5, "new")] });
    const qs = [q("a", {}, { customers: k(1) }), q("b", {}, { tasks: k(5) })];
    const once = keepQueuedRecords(db({ customers: [row(1, "server")] }), phone, qs, me);
    expect(keepQueuedRecords(once, phone, qs, me)).toEqual(once);
  });
});

describe("condition 3: folded items hold the records of both", () => {
  it("mergeTouched: union, the newer's word last; one unknown — unknown", () => {
    expect(mergeTouched({ tasks: k(5), notes: k(6) }, { tasks: g(5) })).toEqual({ tasks: g(5), notes: k(6) });
    expect(mergeTouched(undefined, { tasks: k(5) })).toBeUndefined();
  });
  it("coalesced carries the union", () => {
    const op = (n: number) => ({ k: "catalog.groupPrice", itemId: U(n), group: "g", priceCents: 1, placeholder: false });
    const out = coalesced(q("a", op(1), { catalog: k(1) }), q("b", op(2), { catalog: k(2) }));
    expect(out.touched).toEqual({ catalog: k(1, 2) });
    expect(coalesced(q("a", op(1), undefined), q("b", op(2), { catalog: k(2) })).touched).toBeUndefined();
  });
});

describe("shift 66 №5: A folded into B, B refused — the records of A go to the read too", () => {
  it("the run's record of the folded op holds the union; refused (dropped) — every record of both is the read's", () => {
    const run = new Map<string, Touched>([["A", { catalog: k(1) }]]);
    const tB: Touched = { catalog: k(2) };
    run.set("B", tB); // as mutate writes the new item first
    const folded = coalesced(q("A", { k: "catalog.groupPrice" }, { catalog: k(1) }), q("B", { k: "catalog.groupPrice" }, tB));
    foldRun(run, "A", "B", folded.touched);
    expect([...run]).toEqual([["B", { catalog: k(1, 2) }]]);
    // B refused: it left the queue; the next read takes its records from the run (store.tsx takeDropped)
    const phone = db({ catalog: [row(1, "A's price"), row(2, "B's price")] });
    const read = db({ catalog: [row(1, "server"), row(2, "server")] });
    expect(vs(keepQueuedRecords(read, phone, [], me, [...run.values()]), "catalog")).toEqual(["server", "server"]);
    // folded into an unknown one — nothing kept for it
    foldRun(run, "B", "C", undefined);
    expect(run.size).toBe(0);
  });
});
