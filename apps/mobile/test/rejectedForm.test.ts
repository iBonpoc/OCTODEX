/**
 * unit:rejectedForm — #5387 PR 2: the card of a refused lead, client or expense keeps what the person typed, by the fields of the form,
 * with the edits of the same record that waited behind it. What is never kept: a signature, a tax number, a gate code.
 */
import { describe, expect, it } from "vitest";
import type { Op } from "@/cloud/ops";
import { leadCols, leadFields } from "../src/cloud/leadCols";
import { freshRejected, keepRejected, rejectedOf } from "../src/data/outboxRejected";
import { cardsWaiting, hasCard, heldBack, refusedItem, withoutCards, withWaiting } from "../src/data/refusedHandover";
import { dependentsOf } from "../src/data/outboxDeps";
import { withLaterEdits } from "../src/data/rejectedForm";
import type { OwnedItem } from "../src/data/outboxOwner";

const who = { userId: "u1", companyId: "c1" };
const L = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const it_ = (id: string, op: object, owner = who): OwnedItem => ({ id, op: op as Op, at: "2026-12-20T00:00:00Z", tries: 0, owner });
const card = (item: OwnedItem, at = 0) => rejectedOf(item, "no", at, who)!;
const later = (items: OwnedItem[]) => withLaterEdits(items, items[0]!, who);

const leadAdd = { k: "lead.add", id: L(1), name: "Ann", phone: "5555550100", city: "Reno", address: "1 A St", sourceId: L(9), message: "roof", costCents: 900,
  cols: { email: "a@x.co", address_state: "NV", address_zip: "89501", budget_cents: 0, assigned_to: L(8), address_text: "1 A St, Reno" } };
const client = { k: "customer.create", customerId: L(1), contactId: L(2), propertyId: L(3), name: "Ann Lee", phone: "5555550100", email: "a@x.co", sourceId: L(9), address: "1 A St", city: "Reno", language: "es" };
const expense = { k: "expense.add", id: L(1), jobId: L(2), vendor: "Depot", category: "materials", amountCents: 12000, receiptFileId: L(4), receiptUri: "file:///r1.jpg", at: "2026-12-19T00:00:00Z" };

describe("unit:rejectedForm — a lead", () => {
  it("the columns read back are the fields they were made from; cleared — null; no derived line, no unknown column", () => {
    const p = { name: "Ann", phone: "1", address: "1 A St", city: "Reno", state: "NV", zip: "89501", message: "m", budgetCents: 5000, timeframe: "asap" as const, preferredContact: "sms" as const };
    expect(leadFields(leadCols(p))).toEqual(p);
    expect(leadFields(leadCols({ service: undefined, budgetCents: undefined }))).toEqual({ service: null, budgetCents: null });
    expect(leadFields({ address_text: "x", what: 1 })).toEqual({});
    // an older build sends null on every save: «leave the budget», never «cleared» (#4994)
    expect(leadFields({ budget_cents: null, message: "m" })).toEqual({ message: "m" });
  });
  it("С1: a new one — every field typed and its id; not the cost nor the assignee", () => {
    expect(card(it_("a", leadAdd)).form).toEqual({ k: "lead.new", id: L(1), lead: { name: "Ann", phone: "5555550100", city: "Reno", address: "1 A St", sourceId: L(9), message: "roof", email: "a@x.co", state: "NV", zip: "89501" } });
  });
  it("its waiting edits go into the same card, the last value; another lead's and another person's stay", () => {
    const items = [it_("a", leadAdd), it_("b", { k: "lead.update", id: L(1), cols: { message: "gutters", email: null } }), it_("c", { k: "lead.update", id: L(7), cols: { message: "x" } }),
      it_("d", { k: "lead.update", id: L(1), cols: { message: "gutters too" } }), it_("e", { k: "lead.update", id: L(1), cols: { message: "theirs" } }, { userId: "u2", companyId: "c1" })];
    const r = later(items);
    expect(r.gone.map((x) => x.id)).toEqual(["b", "d"]);
    const form = card(r.item).form;
    expect(form).toMatchObject({ k: "lead.new", id: L(1), lead: { message: "gutters too", name: "Ann" } });
    expect(JSON.stringify(form)).not.toContain("a@x.co");
  });
  it("its phones and emails, changed on its card while it waited, are in it too", () => {
    const people = [{ id: L(2), name: "Ann", role: "main", phones: [{ number: "1", label: "mobile" }, { number: "2", label: "work" }], emails: [] }];
    const r = later([it_("a", leadAdd), it_("b", { k: "lead.people", id: L(1), people })]);
    expect(r.gone.map((x) => x.id)).toEqual(["b"]);
    expect(card(r.item).form).toMatchObject({ k: "lead.new", people });
  });
  it("an edit keeps only what the person changed, and what it was; the sheet sends all its fields", () => {
    const op = { k: "lead.update", id: L(1), cols: { address_line1: "1 A St", address_city: "Reno", address_zip: "89502" }, was: { address_line1: "1 A St", address_city: "Reno", address_zip: null } };
    expect(card(it_("a", op)).form).toEqual({ k: "lead.edit", id: L(1), lead: { zip: "89502" }, was: { zip: null } });
    // the next one was made from my own refused value: what it was at first is the server's
    const next = { k: "lead.update", id: L(1), cols: { address_zip: "89503" }, was: { address_zip: "89502" } };
    expect(keepRejected([card(it_("a", op))], card(it_("b", next), 1), 1)[0]!.form).toEqual({ k: "lead.edit", id: L(1), lead: { zip: "89503" }, was: { zip: null } });
    expect(card(it_("c", { ...op, cols: op.was }))).not.toHaveProperty("form");
  });
  it("two refused edits of one lead — one card with both; a refused call on it does not take the typed away", () => {
    const a = card(it_("a", { k: "lead.update", id: L(1), cols: { message: "one", email: "a@x.co" } }));
    const b = card(it_("b", { k: "lead.update", id: L(1), cols: { message: "two" } }), 1);
    const call = card(it_("c", { k: "lead.close", leadId: L(1), status: "lost", reason: "price", activityId: L(5), from: "new" }), 2);
    const list = [b, call].reduce((l, c) => keepRejected(l, c, 2), keepRejected([], a, 0));
    expect(list).toHaveLength(1);
    expect(list[0]!.form).toEqual({ k: "lead.edit", id: L(1), lead: { message: "two", email: "a@x.co" } });
  });
  it("30 days are counted from what was typed: a call refused later does not make it longer, another edit does", () => {
    const day = 24 * 3600_000;
    const call = (at: number) => card(it_("c", { k: "lead.close", leadId: L(1), status: "lost", reason: "price", activityId: L(5), from: "new" }), at);
    const kept = keepRejected([], card(it_("a", { k: "lead.update", id: L(1), cols: { message: "one" } })), 0);
    const called = keepRejected(kept, call(20 * day), 20 * day);
    expect(freshRejected(called, 29 * day)[0]!.form).toBeDefined();
    const late = freshRejected(called, 31 * day);
    expect(late).toHaveLength(1);
    expect(JSON.stringify(late)).not.toContain("one");
    const edited = keepRejected(called, card(it_("b", { k: "lead.update", id: L(1), cols: { message: "two" } }), 25 * day), 25 * day);
    expect(freshRejected(edited, 40 * day)[0]!.form).toMatchObject({ lead: { message: "two" } });
  });
  it("an edit the person typed nothing in (a reminder's date) keeps no form", () => {
    expect(card(it_("a", { k: "lead.update", id: L(1), cols: { ask_again_at: "2027-01-01", assigned_to: L(8) } }))).not.toHaveProperty("form");
  });
});

describe("unit:rejectedForm — a client", () => {
  const people = [{ id: L(2), name: "Ann Lee", role: "main", phones: [{ number: "5555550100", label: "mobile", primary: true }, { number: "5555550101", label: "work" }], emails: [], language: "es" }];
  it("С2: the three changes of the form are one card: the name parts, both phones, the ids", () => {
    const r = later([it_("a", client), it_("b", { k: "customer.update", id: L(1), firstName: "Ann", lastName: "Lee", companyName: "Lee LLC" }), it_("c", { k: "customer.people", id: L(1), people }), it_("d", { k: "customer.people", id: L(7), people })]);
    expect(r.gone.map((x) => x.id)).toEqual(["b", "c"]);
    expect(card(r.item).form).toEqual({ k: "client.new", id: L(1), contactId: L(2), propertyId: L(3), people,
      client: { name: "Ann Lee", phone: "5555550100", email: "a@x.co", sourceId: L(9), address: "1 A St", city: "Reno", language: "es", firstName: "Ann", lastName: "Lee", companyName: "Lee LLC" } });
  });
  it("the tax certificate's number is not kept: not on the card, not in the change held back on a full device", () => {
    const r = later([it_("a", client), it_("b", { k: "customer.update", id: L(1), taxExempt: true, taxExemptNote: "CERT-777", was: { taxExemptNote: "CERT-1" } })]);
    const c = card(r.item);
    expect(c.form).toMatchObject({ client: { taxExempt: true } });
    expect(JSON.stringify([c, heldBack(r.item, [c])])).not.toContain("CERT");
  });
});

describe("unit:rejectedForm — an expense", () => {
  it("С2: the shop, the kind, the job, the sum, its date; corrected while it waited — as it was left", () => {
    const r = later([it_("a", expense), it_("b", { k: "expense.update", id: L(1), set: { amountCents: 1200, jobId: null }, was: {} })]);
    const c = card(r.item);
    expect(c).toMatchObject({ amountCents: 1200, receiptUri: "file:///r1.jpg" });
    expect(c.form).toEqual({ k: "expense.new", id: L(1), expense: { jobId: null, vendor: "Depot", category: "materials", amountCents: 1200, at: "2026-12-19T00:00:00Z" } });
  });
  it("a receipt this phone could not prepare is named too, and said to be the original (it never goes to the cloud as it is)", () => {
    const { receiptUri: _u, ...bare } = expense;
    const c = card(it_("a", { ...bare, receiptRaw: "file:///orig.heic" }));
    expect(c.receiptRaw).toBe("file:///orig.heic");
    expect(c).not.toHaveProperty("receiptUri");
  });
  it("a receipt prepared while the expense waited: its file leaves with it", () => {
    const { receiptUri: _u, ...bare } = expense;
    const r = later([it_("a", { ...bare, receiptRaw: "file:///orig.heic" }), it_("b", { k: "file.send", id: L(4), expenseId: L(1), uri: "file:///made.jpg" })]);
    expect(r.gone.map((x) => x.id)).toEqual(["b"]);
    const c = card(r.item);
    expect(c.receiptUri).toBe("file:///made.jpg");
    expect(c).not.toHaveProperty("receiptRaw");
  });
});

describe("unit:rejectedForm — nothing else is kept", () => {
  it("a signature, a payment, a gate code: no form on their cards", () => {
    for (const op of [
      { k: "visit.sign", visitId: L(1), name: "Ann", svg: "<svg>SECRET" }, { k: "estimate.approve", id: L(1), signature: "SECRET" },
      { k: "property.gate", id: L(1), code: "SECRET" }, { k: "company.save", taxId: "SECRET" }, { k: "payment.record", id: L(1), invoiceId: L(2), customerId: L(3), amountCents: 5, method: "cash" },
    ]) {
      const c = card(it_("a", op));
      expect(c).not.toHaveProperty("form");
      expect(JSON.stringify(c)).not.toContain("SECRET");
    }
  });
  it("a field not named is not kept, whatever the op brings", () => {
    const more = { signature: "SECRET", taxId: "SECRET", gateCode: "SECRET", taxExemptNote: "SECRET" };
    for (const op of [{ ...leadAdd, ...more, cols: { ...leadAdd.cols, ...more } }, { k: "lead.update", id: L(1), cols: { message: "m", ...more } }, { ...client, ...more }, { ...expense, ...more }]) {
      const c = card(it_("a", op));
      expect(c.form).toBeDefined();
      expect(JSON.stringify(c)).not.toContain("SECRET");
    }
  });
  it.each([
    ["a lead", { k: "Lead.update", id: L(1), cols: { email: "a@x.co" } }, { k: "Lead.update", id: L(1), cols: { message: "two" } }, { form: { lead: { email: "a@x.co", message: "two" } } }],
    ["an expense", { k: "Expense.update", id: L(1), set: { vendor: "Depot" }, was: {} }, { k: "Expense.update", id: L(1), set: { amountCents: 5 }, was: {} }, { expenseEdit: { vendor: "Depot", amountCents: 5 } }],
  ])("two edits of one record held back, a restart: one card with both (%s)", (n, a, b, want) => {
    const cards = cardsWaiting([it_(`${n}-1`, a), it_(`${n}-2`, b)]);
    const list = withWaiting([], cards);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject(want);
  });
  it("an older edit held back and a newer one's card behind it, a restart: the newer value stays, and the queue ends empty", () => {
    const newer = card(it_("b", { k: "lead.update", id: L(1), cols: { message: "NEW" } }), Date.now() - 1000);
    let queue = [it_("mixed-old", { k: "Lead.update", id: L(1), cols: { message: "OLD", email: "a@x.co" } }), refusedItem("b", [newer])];
    let list: ReturnType<typeof card>[] = [];
    for (let i = 0; i < 4 && queue.length; i++) {
      list = withWaiting(list, cardsWaiting(queue));
      const there = list;
      queue = withoutCards(queue, (c) => hasCard(there, c));
    }
    expect(queue).toEqual([]);
    expect(list.map((c) => c.form)).toMatchObject([{ lead: { message: "NEW", email: "a@x.co" } }]);
  });
  it("what an edit was before ties it to nothing: taking back the new source it had leaves the later change to another", () => {
    const source = it_("s", { k: "source.save", source: { id: L(20), name: "S1", kind: "other", active: true } });
    const edit = it_("e", { k: "lead.update", id: L(1), cols: { source_id: L(21) }, was: { source_id: L(20) } });
    expect(dependentsOf([source, edit], who, "s")).toEqual([]);
  });
  it("held back on a full device, then made again after a restart: the same typed fields, also over an earlier card of the record", () => {
    const first = card(it_("a", { k: "lead.update", id: L(1), cols: { email: "a@x.co" } }));
    const item = it_("held-after-restart", { k: "Lead.update", id: L(1), cols: { message: "two" } });
    const list = withWaiting([first], cardsWaiting([item]));
    expect(list).toHaveLength(1);
    expect(list[0]!.form).toEqual({ k: "lead.edit", id: L(1), lead: { email: "a@x.co", message: "two" } });
    // and once more: nothing changes
    expect(withWaiting(list, cardsWaiting([item]))).toBe(list);
  });
});
