/** A money change the server refused stays visible (docs/specs/23 §3): what is kept, where it opens, «Требует внимания». */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { dropSettingsOps, freshRejected, keepRejected, madeOver, REJECTED_KEEP_MS, REJECTED_KEY, rejectedMine, rejectedOf, rejectedOthers, settingsRejected, type RejectedOp } from "../src/data/outboxRejected";
import { wipedOnDelete } from "../src/data/outboxOwner";
import type { DB } from "../src/data/types";
import { MONEY_KINDS } from "../src/data/syncLink";
import type { OwnedItem } from "../src/data/outboxOwner";
import { attentionHref, buildAttention, rejectedHint } from "../src/features/attention";
import { coalesceAt, coalesced } from "../src/data/outboxCoalesce";
import { rebaseEstimateSaves } from "../src/data/estimateBase";
import { cardsWaiting, heldBack } from "../src/data/refusedHandover";
import { ownCard, refusedSaves } from "../src/features/estimate/autosave";
import { isDeviceKey } from "../src/features/deleteAccount";
import { makeSeed } from "../src/data/seed";

const me = { userId: "u1", companyId: "c1" };
const item = (op: Op, extra: Partial<OwnedItem> = {}): OwnedItem => ({ id: "q1", op, at: "2026-11-07T10:00:00.000Z", tries: 4, owner: me, ...extra });
const NOW = Date.parse("2026-11-07T12:00:00Z");

describe("unit:outboxRejected — what is kept of a refused money change", () => {
  it("the deposit: the estimate, its amount, the server's words, whose", () => {
    const op = { k: "estimate.deposit", id: "e1", jobId: "j1", invoiceId: "i1", paymentId: "p1", method: "cash", customerId: "c", propertyId: "p", title: "T", totalCents: 100000, depositCents: 10000 } as Op;
    expect(rejectedOf(item(op), "P0001: deposit not recorded", NOW, me)).toEqual({
      id: "q1", owner: me, kind: "estimate.deposit", what: "deposit", href: "/estimate/e1", amountCents: 10000, error: "P0001: deposit not recorded", at: new Date(NOW).toISOString(),
    });
  });
  it("an invoice opens its job (the invoice was never written); a payment its invoice; a visit's payment the visit; an expense its job", () => {
    const of = (op: object) => rejectedOf(item(op as Op), "no", NOW, me)!;
    expect(of({ k: "invoice.issue", id: "i1", jobId: "j1", customerId: "c", kind: "final", title: "F", totalCents: 500 })).toMatchObject({ what: "invoice", href: "/job/j1", amountCents: 500 });
    expect(of({ k: "invoice.pay", invoiceId: "i1", paymentId: "p", customerId: "c", amountCents: 300, method: "cash" })).toMatchObject({ what: "payment", href: "/invoice/i1", amountCents: 300 });
    expect(of({ k: "payment.record", id: "p", invoiceId: "i2", customerId: "c", amountCents: 200, method: "check" })).toMatchObject({ what: "payment", href: "/invoice/i2" });
    expect(of({ k: "visit.pay", visitId: "v1", jobId: "j", customerId: "c", invoiceId: "i", paymentId: "p", amountCents: 100, method: "card" })).toMatchObject({ what: "payment", href: "/visit/v1", labelKey: "visit.rej.moneyInHand" });
    // #5303: a technician's payment from the invoice's card — the same words as the visit's; the office's has none
    const rec = { k: "payment.record", id: "p", invoiceId: "i2", customerId: "c", amountCents: 200, method: "check" };
    expect(of({ ...rec, visitId: "v1" })).toMatchObject({ href: "/invoice/i2", labelKey: "visit.rej.moneyInHand" });
    expect(of(rec)).not.toHaveProperty("labelKey");
    expect(of({ k: "expense.add", id: "x", jobId: "j9", vendor: "HD", category: "materials", amountCents: 50 })).toMatchObject({ what: "expense", href: "/job/j9" });
    expect(of({ k: "expense.add", id: "x", jobId: null, vendor: "HD", category: "materials", amountCents: 50 })).toMatchObject({ href: "/settings/profile" });
  });
  it("the client's approval / the company's countersign that makes the deposit invoice is money: its estimate (review #259 круг 3)", () => {
    const of = (op: object) => rejectedOf(item(op as Op), "no", NOW, me);
    const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    expect(of({ k: "estimate.approve", id: U(2), token: "t", optionId: U(3), addonIds: [], signer: "S", svg: "", channel: "on_site", jobId: U(4), invoiceId: U(5) })).toMatchObject({ what: "deposit", href: `/estimate/${U(2)}` });
    expect(of({ k: "estimate.countersign", id: U(6), jobId: U(7), invoiceId: U(8) })).toMatchObject({ what: "deposit", href: `/estimate/${U(6)}` });
    // without an invoice it makes no money: no deposit card — but the company's signature is not lost silently (#787)
    expect(of({ k: "estimate.countersign", id: "e3", svg: "x" })).toMatchObject({ what: "change", href: "/estimate/e3" });
  });
  it("#787: not money — still a card «не сохранено» that opens the record it was about (never dropped silently)", () => {
    expect(MONEY_KINDS.has("customer.update")).toBe(false);
    expect(rejectedOf(item({ k: "customer.update", id: "c1", name: "A" } as Op), "no", NOW, me)).toEqual({
      id: "chg-u1-c1-client-c1", owner: me, kind: "customer.update", what: "change", href: "/client/c1", error: "no", at: new Date(NOW).toISOString(),
    });
    const of = (op: object) => rejectedOf(item(op as Op), "no", NOW, me);
    expect(of({ k: "lead.update", id: "l1", cols: {} })).toMatchObject({ what: "change", href: "/lead/l1" });
    expect(of({ k: "lead.close", leadId: "l2", status: "lost", reason: "x", activityId: "a", from: "new" })).toMatchObject({ href: "/lead/l2" });
    expect(of({ k: "job.update", id: "j1" })).toMatchObject({ href: "/job/j1" });
    expect(of({ k: "visit.reschedule", visitId: "v1", start: "s", durationMin: 60 })).toMatchObject({ href: "/visit/v1" });
    expect(of({ k: "note.add", id: "n", subjectType: "customer", subjectId: "c7", body: "b", visibility: "team" })).toMatchObject({ href: "/client/c7" });
    expect(of({ k: "task.save", task: { id: "t", subjectType: "job", subjectId: "j7", title: "x" } })).toMatchObject({ href: "/job/j7" });
    expect(of({ k: "property.save", property: { id: "p1" } })).toMatchObject({ href: "/property/p1" });
    expect(of({ k: "company.save", company: {}, einChanged: false })).toMatchObject({ href: "/company" });
    // a record we cannot open: «Профиль и аккаунт», where the cards live
    expect(of({ k: "me.name", name: "N" })).toMatchObject({ what: "change", href: "/settings/profile" });
  });
  it("#5387: a card per record: a new one under another's page has its own; changes of one record share theirs", () => {
    const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const id = (op: object) => rejectedOf(item(op as Op), "no", NOW, me)!.id;
    const job = (n: number) => ({ k: "job.create", id: U(n), customerId: U(1), propertyId: U(2), title: "T", description: null, jobTypeId: null, serviceCategoryId: null });
    const note = (n: number) => ({ k: "note.add", id: U(n), subjectType: "lead", subjectId: U(1), body: "b", visibility: "team" });
    const all = [job(3), job(4), note(5), note(6), { k: "customer.update", id: U(1), name: "A" }, { k: "member.update", id: U(7), title: "x" }, { k: "member.update", id: U(8), title: "x" }, { k: "note.update", id: U(9), body: "x" }].map(id);
    expect(new Set(all).size).toBe(all.length);
    const check = (n: number) => id({ k: "chk.item.set", visitId: U(1), itemIds: [U(n)], done: true, at: "x" });
    expect(check(2)).toBe(check(3));
  });
  it("#787: the device's own quiet writes (nothing the person typed) — no card", () => {
    const of = (op: object) => rejectedOf(item(op as Op), "no", NOW, me);
    expect(of({ k: "me.location", on: true })).toBeNull();
    expect(of({ k: "notice.read", ids: ["a"] })).toBeNull();
    expect(of({ k: "attention.snooze", itemId: "a", until: null })).toBeNull();
    expect(of({ k: "visit.notified", visitId: "v" })).toBeNull();
    expect(of({ k: "me.pushKind", kind: "leads", enabled: true })).toBeNull();
    expect(of({ k: "lead.touch", activityId: "a", leadId: "l", kind: "call", at: "x" })).toBeNull();
    // the call's outcome the person wrote is not quiet (review №4)
    expect(of({ k: "lead.touch", activityId: "a", leadId: "l", kind: "call", at: "x", outcome: "answered" })).toMatchObject({ what: "change", href: "/lead/l" });
  });
  it("#787: one card per record and person — twenty refused marks of one visit are one card, not twenty (review №1)", () => {
    const a = rejectedOf(item({ k: "chk.item.set", visitId: "v1", itemIds: ["x"], done: true } as Op, { id: "q1" }), "no", NOW, me)!;
    const b = rejectedOf(item({ k: "visit.step", visitId: "v1", to: "done" } as Op, { id: "q2" }), "no", NOW, me)!;
    const c = rejectedOf(item({ k: "visit.step", visitId: "v2", to: "done" } as Op, { id: "q3" }), "no", NOW, me)!;
    expect(a.id).toBe(b.id);
    expect(c.id).not.toBe(a.id);
    // the store keeps one per id (store.tsx: «filter id, then add»)
    const list = [a, b, c].reduce<RejectedOp[]>((acc, r) => [...acc.filter((x) => x.id !== r.id), r], []);
    expect(list.map((r) => r.href)).toEqual(["/visit/v1", "/visit/v2"]);
    // another person's card for the same record is theirs
    expect(rejectedOf(item({ k: "visit.step", visitId: "v1", to: "done" } as Op, { owner: { userId: "u2", companyId: "c1" } }), "no", NOW, me)!.id).not.toBe(a.id);
  });
  it("#787: «Открыть» goes where it is fixed — a record never made on the server opens the place it was made from (review №2, №3)", () => {
    const of = (op: object) => rejectedOf(item(op as Op), "no", NOW, me)!.href;
    expect(of({ k: "lead.convert", leadId: "l3", customerId: "c" })).toBe("/lead/l3");
    expect(of({ k: "lead.book", leadId: "l4", customerId: "c" })).toBe("/lead/l4");
    expect(of({ k: "lead.add", id: "l5", name: "n" })).toBe("/leads");
    expect(of({ k: "job.create", id: "j", customerId: "c9" })).toBe("/client/c9");
    expect(of({ k: "estimate.add", id: "e", customerId: "c8" })).toBe("/client/c8");
    expect(of({ k: "property.save", property: { id: "p2", customerId: "c6" }, isNew: true })).toBe("/client/c6");
    expect(of({ k: "est.template.save", template: { id: "t" } })).toBe("/estimate/templates");
    expect(of({ k: "chk.template.save", template: { id: "t2" } })).toBe("/company/checklist/t2");
    expect(of({ k: "company.visitSettings", settings: {} })).toBe("/company/schedule");
  });
  it("only the signed-in person's, in this company; an old one without an owner counts as theirs", () => {
    const list = [{ id: "a", owner: me }, { id: "b", owner: { userId: "u2", companyId: "c1" } }, { id: "c", owner: { userId: "u1", companyId: "c2" } }, { id: "d" }] as RejectedOp[];
    expect(rejectedMine(list, me).map((r) => r.id)).toEqual(["a", "d"]);
    expect(rejectedMine(list, null)).toEqual([]);
  });
  it("company data: a device key — but the account deletion filters it by owner, like the outbox (review #263 №2)", () => {
    expect(isDeviceKey(REJECTED_KEY)).toBe(true);
    expect(wipedOnDelete(REJECTED_KEY)).toBe(false);
    const list = [{ id: "a", owner: me }, { id: "b", owner: { userId: "u2", companyId: "c1" } }, { id: "c" }] as RejectedOp[];
    expect(rejectedOthers(list, "u1").map((r) => r.id)).toEqual(["b"]);
  });
  it("whose: the op's owner, else the person signed in when it was refused (review #263 №6)", () => {
    const op = { k: "expense.add", id: "x", jobId: null, vendor: "HD", category: "materials", amountCents: 50 } as Op;
    expect(rejectedOf(item(op, { owner: undefined }), "no", NOW, me)?.owner).toEqual(me);
    expect(rejectedOf(item(op), "no", NOW, { userId: "u9", companyId: "c9" })?.owner).toEqual(me);
  });
  it("older than 30 days: gone by itself (review #263 №10)", () => {
    const at = (ms: number) => new Date(NOW - ms).toISOString();
    const list = [{ id: "new", owner: me, at: at(REJECTED_KEEP_MS - 60_000) }, { id: "old", owner: me, at: at(REJECTED_KEEP_MS + 60_000) }] as RejectedOp[];
    expect(freshRejected(list, NOW).map((r) => r.id)).toEqual(["new"]);
    expect(rejectedMine(list, me, NOW).map((r) => r.id)).toEqual(["new"]);
  });
});

describe("unit:outboxRejected — «Требует внимания»", () => {
  const r: RejectedOp = { id: "q1", owner: me, kind: "estimate.deposit", what: "deposit", href: "/estimate/e1", amountCents: 10000, error: "no", at: "2026-11-07T12:00:00.000Z" };
  it("first, bad, with the amount, and it opens the record it was about", () => {
    const items = buildAttention(makeSeed(), "director", Date.now(), { rejected: [r] });
    const it0 = [...items].sort((a, b) => b.score - a.score)[0]!;
    expect(it0).toMatchObject({ kind: "rejected", status: "bad", label: "att.rejected.deposit", chip: "att.rejectedChip", amountCents: 10000 });
    expect(attentionHref(it0)).toBe("/estimate/e1");
  });
  it("always first: above a lead that waits for hours (1000 + minutes, review #263 №1)", () => {
    const d = makeSeed();
    const l = d.leads[0]!;
    const waiting: DB = { ...d, leads: [{ ...l, status: "new", receivedAt: new Date(Date.now() - 10 * 3600_000).toISOString(), lastActivityAt: undefined }, ...d.leads.slice(1)] };
    const items = buildAttention(waiting, "director", Date.now(), { rejected: [r] });
    expect(items.some((x) => x.kind === "lead" && x.score > 1500)).toBe(true); // the case of the review
    expect([...items].sort((a, b) => b.score - a.score)[0]!.kind).toBe("rejected");
  });
  it("without the list: as before", () => {
    const d = makeSeed();
    expect(buildAttention(d, "director", 0)).toEqual(buildAttention(d, "director", 0, {}));
    expect(buildAttention(d, "director", 0).some((x) => x.kind === "rejected")).toBe(false);
  });
});

describe("unit:outboxRejected — a module's settings changed by someone else first (review #374)", () => {
  const other = { userId: "u2", companyId: "c1" };
  const set = (id: string, module: string, owner = me, base = 3): OwnedItem => ({ id, op: { k: "module.saveSettings", module, settings: {}, baseRowVersion: base } as Op, at: "2026-11-07T10:00:00.000Z", tries: 0, owner });
  const modOp = (id: string): OwnedItem => ({ id, op: { k: "module.op", module: "gutters", kind: "element.save", payload: {} } as Op, at: "2026-11-07T10:00:00.000Z", tries: 0, owner: me });
  it("dropSettingsOps: my settings writes of this module go; its module.op, another module's settings, another person's stay", () => {
    const items = [set("s1", "gutters"), modOp("m1"), set("s2", "gutters", me, 4), set("r1", "roofing"), set("o1", "gutters", other)];
    const { kept, gone } = dropSettingsOps(items, "gutters", me);
    expect(gone.map((x) => x.id)).toEqual(["s1", "s2"]);
    expect(kept.map((x) => x.id)).toEqual(["m1", "r1", "o1"]);
  });
  it("settingsRejected: one card per module and person, the count adds up; two people's cards never merge", () => {
    let list = settingsRejected([], "gutters", 2, "conflict", NOW, me);
    list = settingsRejected(list, "gutters", 1, "conflict", NOW + 1000, me);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "module.saveSettings", what: "module", module: "gutters", count: 3, labelKey: "mod.settingsConflict", owner: me, href: "/company/modules" });
    list = settingsRejected(list, "gutters", 1, "conflict", NOW, other);
    expect(list).toHaveLength(2);
    expect(list.find((x) => x.owner?.userId === "u2")?.count).toBe(1);
    // a card «trial over» of the same module is another card
    expect(new Set(list.map((x) => x.id)).size).toBe(2);
  });
  it("the hint says «read again, make it again», not «the module is off» (review #374 №3)", () => {
    const [card] = settingsRejected([], "gutters", 1, "conflict", NOW, me);
    expect(rejectedHint(card!, "director")).toBe("sync.rejected.settingsHint");
    expect(rejectedHint({ what: "module", href: "/company/modules", kind: "module.op" }, "director")).toBe("sync.rejected.moduleHint");
  });
});

/**
 * #5618. С1. ДАНО карточка с правками, которых больше нигде нет КОГДА отказ других правок той же сметы ТОГДА обе на месте.
 * С2. ДАНО две записи в очереди подряд КОГДА обе отклонены ТОГДА карточка одна, с последней.
 * С3. ДАНО те же правки отклонены ещё раз ТОГДА второй карточки нет.
 * С4. ДАНО клиент или лид в Корзине ТОГДА то же самое.
 */
describe("unit:outboxRejected — a refused save of an estimate never takes off the edits of another one (#5618)", () => {
  const EST = "11111111-1111-4111-8111-111111111111", CU = "22222222-2222-4222-8222-222222222222";
  const save = (id: string, qty: string, sec: number, extra: object = {}): OwnedItem =>
    item({ k: "estimate.save", id: EST, versionId: `v-${id}`, base: { versionId: "v", rowVersion: 1 }, customerId: CU, propertyId: "p", title: "T", costs: {}, doc: { options: [{ id: "o", name: "Good", lines: [{ id: "l", quantity: qty }] }], settings: {}, savedAt: `2026-11-07T10:00:${String(sec).padStart(2, "0")}.000Z` }, ...extra } as unknown as Op, { id });
  const trash = [`customer_in_trash: ${CU}`, "customer_in_trash"] as const;
  const gone = ["refused", "property_deleted"] as const;
  const qty = (r: RejectedOp) => ((r.estimateEdit ?? (r.again!.op as unknown as { doc: unknown })) as { doc: { options: { lines: { quantity: string }[] }[] } }).doc.options[0]!.lines[0]!.quantity;
  const refuse = (list: RejectedOp[], it0: OwnedItem, [error, hint]: readonly [string, string], n = 0) => keepRejected(list, rejectedOf(it0, error, NOW + n, me, hint)!, NOW + n);
  for (const [name, no] of [["the address is deleted", gone], ["С4 the client is in «Корзина»", trash], ["another client there", ["x", "estimate_client_changed"]], ["an unknown reason", ["x", "bad_value"]], ["another phone was first", ["x", "row_version_conflict"]], ["signed meanwhile", ["x", "estimate_signed_meanwhile"]]] as const) {
    it(`С1 ${name}: other edits are refused later — both cards stay, each opens from its estimate`, () => {
      const list = refuse(refuse([], save("q1", "77", 1), no), save("q2", "84", 30), no, 1);
      expect(list.map(qty)).toEqual(["77", "84"]);
      expect(refusedSaves(list, EST)).toHaveLength(2);
      expect(new Set(list.map((r) => r.id)).size).toBe(2);
    });
    it(`С3 ${name}: the same edits refused again, the same save refused again — one card`, () => {
      const list = refuse(refuse(refuse([], save("q1", "77", 1), no), save("q2", "77", 30), no, 1), save("q2", "77", 30), no, 2);
      expect(list.map(qty)).toEqual(["77"]);
      expect(list[0]!.at).toBe(new Date(NOW + 2).toISOString());
    });
    it(`С2 ${name}: the later save waited in the queue — made over the refused one: one card, the last edits; also when one more was folded into it`, () => {
      const first = refuse([], save("q1", "77", 1), no);
      const [next] = madeOver([save("q2", "84", 2)], save("q1", "77", 1), [first[0]!.id], me);
      const second = refuse(first, next!, no, 1);
      expect(second.map(qty)).toEqual(["84"]);
      expect(refuse(first, coalesced(next!, save("q3", "90", 3)), no, 1).map(qty)).toEqual(["90"]);
      // …and a third one over both: also when the card of the first is still there
      const [third] = madeOver([save("q4", "91", 4)], next!, [second[0]!.id], me);
      expect(refuse([...first, ...second], third!, no, 2).map(qty)).toEqual(["91"]);
    });
  }
  it("С1 only what was surely made over it is marked: not an earlier save, another estimate's, another person's, one behind a change of the client", () => {
    const at = (x: OwnedItem) => madeOver([x], save("q1", "77", 5), ["card"], me)[0]!.over;
    expect(at(save("q2", "84", 6))).toEqual(["card"]);
    expect(at(save("q2", "84", 4))).toBeUndefined();
    expect(at(save("q2", "84", 6, { id: CU }))).toBeUndefined();
    expect(at({ ...save("q2", "84", 6), owner: { userId: "u2", companyId: "c1" } })).toBeUndefined();
    expect(madeOver([save("q2", "84", 6)], save("q1", "77", 5, { clientFrom: { customerId: "other", propertyId: "p" } }), ["card"], me)[0]!.over).toBeUndefined();
  });
  it("С1 a save sent again from a card was not on the screen: what is typed after it is not made over it, never folded into it, and meets it as another phone's", () => {
    const again = { ...save("q1", "77", 1), resent: "card-1", marksTried: true as const };
    const typed = { ...save("q2", "84", 30), marksTried: true as const };
    for (const no of [gone, ["x", "row_version_conflict"]] as const) {
      const first = refuse([], again, no);
      const [next] = madeOver([typed], again, first.map((r) => r.id), me);
      expect(refuse(first, next!, no, 1).map(qty)).toEqual(["77", "84"]);
    }
    expect(coalesceAt([again], typed.op, me, null)).toBe(-1);
    expect(coalesceAt([{ ...again, resent: undefined }], typed.op, me, null)).toBe(0);
    const now = { versionId: "v", rowVersion: 2 }, from = { versionId: "v", rowVersion: 1 };
    const base = (x: OwnedItem) => (x.op as { base?: object }).base;
    expect(rebaseEstimateSaves([typed], me, EST, now, from, again).map(base)).toEqual([from]);
    expect(rebaseEstimateSaves([typed], me, EST, now, from, save("q0", "1", 0)).map(base)).toEqual([now]);
    // the changes of one card follow one another
    expect(rebaseEstimateSaves([{ ...typed, resent: "card-1" }, { ...typed, resent: "card-2" }], me, EST, now, from, again).map(base)).toEqual([now, from]);
  });
  it("С1 the last of a chain of saves for a client chosen here: a save left behind it is not made over it", () => {
    const toV = save("q1", "70", 1, { clientFrom: { customerId: "other", propertyId: "p" } });
    const card = save("q2", "77", 2);
    expect(madeOver([save("q3", "84", 3)], card, ["card"], me, [toV, card])[0]!.over).toBeUndefined();
  });
  it("С2 a full device: held back and made again after a restart, the card still takes the place of what it was made over", () => {
    const first = refuse([], save("q1", "77", 1), gone);
    const [next] = madeOver([save("q2", "84", 2)], save("q1", "77", 1), [first[0]!.id], me);
    const held = { ...(JSON.parse(JSON.stringify(heldBack(next!, []))) as OwnedItem), id: "after-restart", at: new Date(NOW).toISOString() };
    const [card] = cardsWaiting([held]);
    expect(keepRejected(first, card!, NOW + 1).map(qty)).toEqual(["84"]);
  });
  it("С1 the open editor closes only the card of a save it made itself", () => {
    const [mine] = refuse([], save("q1", "84", 30), gone), [other] = refuse([], save("q2", "77", 1), trash);
    const marks = new Set(["2026-11-07T10:00:30.000Z"]);
    expect([ownCard(mine!, marks), ownCard(other!, marks), ownCard({}, marks)]).toEqual([true, false, false]);
  });
  it("С1 another person's card, a card with a deposit made after the save: never taken off; a card of an older build stays", () => {
    const list = refuse([], save("q1", "77", 1), trash);
    const paid = [{ ...list[0]!, again: { ...list[0]!.again!, rest: [{ k: "estimate.deposit" } as Op] } }];
    expect(refuse(paid, save("q2", "77", 30), trash, 1)).toHaveLength(2);
    const theirs = refuse([], { ...save("q1", "77", 1), owner: { userId: "u2", companyId: "c1" } }, gone);
    expect(refuse(theirs, { ...save("q2", "84", 2), over: [theirs[0]!.id] }, gone, 1)).toHaveLength(2);
    const old = [{ ...refuse([], save("q1", "77", 1), gone)[0]!, id: `est-u1-${EST}` }];
    expect(refuse(old, save("q2", "84", 30), gone, 1).map(qty)).toEqual(["77", "84"]);
    expect(refusedSaves(old, EST)).toHaveLength(1);
  });
});
