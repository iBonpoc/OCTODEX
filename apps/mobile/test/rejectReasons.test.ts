/**
 * A refusal we can explain (Н1, spec 33 П23.9): the server's hint is a code from our list (REJECT_REASONS) → our own
 * words in RU/EN/ES; the server's text is never shown (review #259). The lock check of a version (migration
 * 20261108190000, T107) refuses a send with hint estimate_lines_mismatch.
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { isOrderSaveRefused, keepRejected, REJECT_REASONS, rejectReasonOf, rejectedOf, type RejectedOp } from "../src/data/outboxRejected";
import type { OwnedItem } from "../src/data/outboxOwner";
import { buildAttention, rejectedHint, rejectedLabel } from "../src/features/attention";
import { makeSeed } from "../src/data/seed";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const me = { userId: "u1", companyId: "c1" };
const send = { id: "q1", op: { k: "estimate.send", id: "e1", token: "t" } as Op, at: "2026-11-08T10:00:00.000Z", tries: 4, owner: me } as OwnedItem;
const NOW = Date.parse("2026-11-08T12:00:00Z");
const SERVER_TEXT = "estimate lines do not match its document (option o1, line l1, lines): save the estimate again";

describe("unit:rejectReasons — a refusal we can explain", () => {
  it("code → key: every known code has its words in RU, EN and ES", () => {
    expect(REJECT_REASONS).toEqual({
      estimate_lines_mismatch: "sync.stuck.reason.estimateLines",
      estimate_hidden_choice: "sync.stuck.reason.hiddenChoice", // #5571: the same hint, the server's text says «bundled and optional»
      estimate_not_saved: "est.rej.notSaved.why", // #5152: our own name, the server never sends it
      // #1147: the client signed on the phone another total than the server's (migration 20261112030000, db T195)
      estimate_total_mismatch: "sync.stuck.reason.estimateTotalChanged",
      estimate_version_changed: "c5381.rejVersion", // #5381
      // #2474: the client signed while the phone's edit waited (cloud/ops.ts saveEstimate — the phone's own refusal)
      estimate_signed_meanwhile: "est.rej.signedMeanwhileWhy",
      // #795: another phone saved or sent it first
      estimate_changed_meanwhile: "est.rej.changedMeanwhileWhy",
      // #795 PR-2: another phone changed the client's fields / people or the lead's people first
      client_changed_meanwhile: "client.rej.changedMeanwhileWhy",
      lead_changed_meanwhile: "client.rej.changedMeanwhileLeadWhy",
      // #795 PR-3: another phone changed the job first
      job_changed_meanwhile: "job.rej.changedMeanwhileWhy",
      expense_changed_meanwhile: "exp.rej.changedMeanwhileWhy",
      expense_not_allowed: "exp.rej.notAllowedWhy",
      invoice_over_contract: "inv.rej.overContract",
      invoice_has_payments: "inv.void.rej.paid",
      invoice_paid_by_credit: "inv.void.rej.credit", // #5161: our own name, told by the server's message
      invoice_void_forbidden: "inv.void.rej.role",
      invoice_void: "inv.void.rej.payment",
      // step 17 C3: the merge of two clients (migration 20261109120000, db T134)
      merge_payment_in_flight: "clientDup.rej.inFlight",
      merge_already_merged: "clientDup.rej.merged",
      customer_merged: "clientDup.rej.cardMerged",
      client_owes: "clients.rej.owes",
      // #5243: another client's estimate by now (migration 20261226160000, db T790)
      estimate_client_changed: "est.rej.clientChanged.why",
      // #4841: the lead goes to another client (migration 20261226150000, db T789)
      lead_client_changed: "leadMove.rej.changed", lead_client_made_here: "leadMove.rej.madeHere", lead_is_won: "leadMove.rej.won", lead_estimate_sent: "leadMove.rej.sent",
      lead_has_job: "leadMove.rej.job", lead_visit_started: "leadMove.rej.visit", lead_visit_office: "leadMove.rej.visitOffice", lead_estimate_other_client: "leadMove.rej.otherClient",
      lead_estimate_not_yours: "leadMove.rej.notYours", lead_unlink_has_work: "leadMove.rej.unlinkWork", lead_unlink_trash: "leadMove.rej.unlinkTrash",
      lead_client_no_service: "leadMove.rej.noService",
      // #5432: made for a client or a lead that is in «Корзина» (migration 20261226540000, db T822)
      customer_in_trash: "c5432.rej.inTrash.customer", lead_in_trash: "c5432.rej.inTrash.lead",
      // #3639: a tech's write on a property deleted meanwhile (migration 20261117820000, db T493)
      property_deleted: "sync.rej.propertyDeleted",
      // «Доп. работы» (spec 82, #3131; migrations 20261117840000, 20261117860000)
      change_order_conflict: "co.rej.conflict",
      change_order_total_mismatch: "co.rej.totalMismatch",
      change_order_below_billed: "co.rej.belowBilled",
      change_order_locked: "co.rej.locked",
      change_order_job_closed: "co.rej.jobClosed",
      change_order_signature_required: "co.rej.signatureRequired",
      change_order_bad_doc: "co.rej.badDoc",
      // #3371 PR-D1: the company plan is not paid (migration 20261118170000, db T770)
      tariff: "plan.rej.notPaid",
      // spec 37: purchase orders (migration 20261110090000, db T156, T157)
      po_receiving: "po.rej.receiving",
      po_cancelled: "po.rej.cancelled", po_sent: "po.rej.sent", po_sent_twice: "po.rej.sentTwice",
      po_stale: "po.rej.stale",
      // #5411: the sending taken back (migration 20261226490000, db T818)
      po_unsent: "po.rej.unsent", po_unsend_stale: "po.rej.unsendStale",
      po_received_office: "po.rej.officeOnly",
      po_not_open: "po.rej.notOpen",
      // #2015: the cancel of a job the server refused (migration 20261117570000, db T383–T390)
      job_paid: "job.cancel.rej.paid",
      job_invoice_open: "job.cancel.rej.invoiceOpen",
      job_visit_on_site: "job.cancel.rej.onSite",
      job_done: "job.cancel.rej.done",
      // #1913: a price group has at most 200 items (migration 20261117210000, db T362)
      price_group_full: "price.group.rejFull",
      // #5432: «Удалить» and «Вернуть» (public.trash_items / trash_restore, db T822)
      trash_noRight: "c5432.rej.noRight", trash_notYours: "c5432.rej.noRight", trash_signed: "c5432.why.signed", trash_sentOnce: "c5432.why.sent",
      trash_hasDocs: "c5432.rej.hasDocs", trash_expired: "c5432.rej.expired", trash_parentDeleted: "c5432.rej.parent",
      trash_doNotService: "c5432.rej.doNotService", trash_refused: "c5432.rej.again",
    });
    for (const key of Object.values(REJECT_REASONS))
      for (const dict of [ru, en, es] as Record<string, string>[]) expect(dict[key], key).toMatch(/\S/);
    expect((ru as Record<string, string>)["sync.stuck.reason.estimateLines"]).toContain("сохраните");
    expect((en as Record<string, string>)["att.rejected.estimate"]).toBe("Estimate not sent");
  });
  it("only codes of the list; the server's text, an unknown hint or none — no reason", () => {
    expect(rejectReasonOf("estimate_lines_mismatch")).toBe("estimate_lines_mismatch");
    expect(rejectReasonOf(SERVER_TEXT)).toBeUndefined();
    expect(rejectReasonOf("toString")).toBeUndefined();
    expect(rejectReasonOf(undefined)).toBeUndefined();
    expect(rejectReasonOf(42)).toBeUndefined();
  });
  it("a refused send with the code: a card that opens the estimate and says why in our words", () => {
    const r = rejectedOf(send, SERVER_TEXT, NOW, me, "estimate_lines_mismatch")!;
    expect(r).toMatchObject({ what: "estimate", href: "/estimate/e1", reason: "estimate_lines_mismatch", kind: "estimate.send" });
    expect(rejectedLabel(r)).toBe("att.rejected.estimate");
    expect(rejectedHint(r, "director")).toBe("sync.stuck.reason.estimateLines");
    const att = buildAttention(makeSeed(), "director", NOW, { rejected: [r] }).find((x) => x.kind === "rejected")!;
    expect(att).toMatchObject({ label: "att.rejected.estimate", hint: "sync.stuck.reason.estimateLines", href: "/estimate/e1" });
  });
  it("#3162: «Неактивный» refused because the client owes — a card on the client, our words; without the code — not kept (as before)", () => {
    const st = { id: "o-st", op: { k: "customer.status", id: "c2", status: "archived" } } as never;
    const r = rejectedOf(st, SERVER_TEXT, NOW, me, "client_owes")!;
    expect(r).toMatchObject({ what: "client", href: "/client/c2", reason: "client_owes", kind: "customer.status" });
    expect(rejectedLabel(r)).toBe("att.rejected.client");
    expect(rejectedHint(r, "director")).toBe("clients.rej.owes");
    const att = buildAttention(makeSeed(), "director", NOW, { rejected: [r] }).find((x) => x.kind === "rejected")!;
    expect(att).toMatchObject({ label: "att.rejected.client", hint: "clients.rej.owes", href: "/client/c2" });
    // #787: without the code — the general card «не сохранено» on the client, never dropped silently
    expect(rejectedOf(st, SERVER_TEXT, NOW, me, undefined)).toMatchObject({ what: "change", href: "/client/c2" });
  });
  it("a quick estimate signed on site sends first: its refusal is the same card", () => {
    const sign = { ...send, op: { k: "estimate.sign", id: "e2", signer: "Ann", svg: "M0 0" } as unknown as Op };
    const r = rejectedOf(sign, SERVER_TEXT, NOW, me, "estimate_lines_mismatch")!;
    expect(r).toMatchObject({ what: "estimate", href: "/estimate/e2", kind: "estimate.sign" });
    // review #415 №4: the card says the client's signature was not kept and must be taken again
    expect(rejectedHint(r, "director")).toBe("sync.stuck.reason.estimateLinesSigned");
    for (const [dict, word] of [[ru, "подпись клиента"], [en, "client's signature"], [es, "firma del cliente"]] as [Record<string, string>, string][])
      expect(dict["sync.stuck.reason.estimateLinesSigned"]).toContain(word);
  });
  it("review #415 №3: the client's approval sends first too — the same card, the signature words", () => {
    const approve = { ...send, op: { k: "estimate.approve", id: "e3", token: "t", optionId: "o", addonIds: [], signer: "Ann", svg: "M0 0", channel: "on_site" } as unknown as Op };
    const r = rejectedOf(approve, SERVER_TEXT, NOW, me, "estimate_lines_mismatch")!;
    expect(r).toMatchObject({ what: "estimate", href: "/estimate/e3", kind: "estimate.approve", reason: "estimate_lines_mismatch" });
    expect(rejectedHint(r, "director")).toBe("sync.stuck.reason.estimateLinesSigned");
  });
  it("#787: a refused send without a known code — the general card on its estimate, no reason (never dropped silently)", () => {
    expect(rejectedOf(send, SERVER_TEXT, NOW, me)).toMatchObject({ what: "change", href: "/estimate/e1" });
    expect(rejectedOf(send, SERVER_TEXT, NOW, me, "something_else")).not.toHaveProperty("reason");
  });
  it("#3639: a tech's late estimate or measurement on a property deleted meanwhile — a card, never dropped silently", () => {
    const add = { id: "q2", op: { k: "estimate.add", id: "e2" } as unknown as Op, at: "2026-11-08T10:00:00.000Z", tries: 4, owner: me } as OwnedItem;
    const mod = { id: "q3", op: { k: "module.op", module: "gutters", kind: "measurement.save", payload: {} } as Op, at: "2026-11-08T10:00:00.000Z", tries: 4, owner: me } as OwnedItem;
    expect(rejectedOf(add, "property_deleted: the property was deleted", NOW, me, "property_deleted")).toMatchObject({ what: "estimate", href: "/estimate/e2", labelKey: "sync.rej.propertyDeletedTitle", reason: "property_deleted" });
    expect(rejectedOf(mod, "property_deleted: the property was deleted", NOW, me, "property_deleted")).toMatchObject({ what: "module", href: "/module/gutters/draw", labelKey: "sync.rej.propertyDeletedTitle", reason: "property_deleted" });
    // #787: without the hint — the general card «не сохранено», never dropped silently
    expect(rejectedOf(add, "x", NOW, me)).toMatchObject({ what: "change" });
  });
  it("С9: made for a client or a lead in «Корзина» — a card of the estimate, the change kept whole for «Вернуть клиента»", () => {
    const P = "c5432000-0000-4000-8000-000000000001";
    const item = (id: string, op: object) => ({ id, op, at: "2026-11-08T10:00:00.000Z", tries: 1, owner: me }) as unknown as OwnedItem;
    const save = { k: "estimate.save", id: "e1", title: "New roof" };
    const r = rejectedOf(item("q1", save), `customer_in_trash: ${P}`, NOW, me, "customer_in_trash")!;
    expect(r).toMatchObject({ what: "change", href: "/settings/trash", labelKey: "c5432.rej.lost.estimate", reason: "customer_in_trash", again: { parent: { kind: "customer", id: P }, op: save } });
    expect(rejectedOf(item("q0", { k: "estimate.add", id: "e1" }), `customer_in_trash: ${P}`, NOW, me, "customer_in_trash")!.id).toBe("trash-u1-est-e1");
    // #5618: each refused save has its own: what another one held is never taken off by the id alone
    expect(r.id).toBe("trash-u1-est-e1~q1");
    const task = { k: "task.save", task: { id: "t1", subjectType: "lead", subjectId: P } };
    expect(rejectedOf(item("q2", task), `lead_in_trash: ${P}`, NOW, me, "lead_in_trash")).toMatchObject({ labelKey: "c5432.rej.lost.task", again: { parent: { kind: "lead", id: P } } });
    expect(rejectedOf(item("q3", { k: "lead.add", id: "l1", name: "Ann" }), `customer_in_trash: ${P}`, NOW, me, "customer_in_trash")).toMatchObject({ form: { k: "lead.new", lead: { name: "Ann" } }, again: {} });
    expect(rejectedHint(r, "director")).toBe("c5432.rej.inTrash.customer");
    // no button to bring him back — the words never speak of one
    expect(rejectedHint(r, "tech", false)).toBe("c5432.rej.inTrash.customerOffice");
  });
  it("#3131: a refused «Доп. работы» op is money — a card on its job, with the reason when known, never dropped", () => {
    const save = { id: "q4", op: { k: "co.save", id: "co1", jobId: "j1", lines: [], expectedCents: 100 } as Op, at: "2026-11-08T10:00:00.000Z", tries: 1, owner: me } as OwnedItem;
    const approve = { id: "q5", op: { k: "co.approve", id: "co1", jobId: "j1", method: "manual", expectedCents: 100 } as Op, at: "2026-11-08T10:00:00.000Z", tries: 1, owner: me } as OwnedItem;
    expect(rejectedOf(approve, "x", NOW, me, "change_order_conflict")).toMatchObject({ what: "job", href: "/job/j1", labelKey: "co.rej.approveTitle", reason: "change_order_conflict" });
    // a delete of a change order the server never had (42501, no reason): it is gone already — no card
    const del = { id: "q6", op: { k: "co.delete", id: "co1", jobId: "j1" } as Op, at: "2026-11-08T10:00:00.000Z", tries: 1, owner: me } as OwnedItem;
    expect(rejectedOf(del, "x", NOW, me)).toBeNull();
    expect(rejectedOf(del, "x", NOW, me, "change_order_locked")).toMatchObject({ labelKey: "co.rej.deleteTitle", reason: "change_order_locked" });
    expect(rejectedOf(save, "x", NOW, me, "change_order_total_mismatch")).toMatchObject({ what: "job", href: "/job/j1", reason: "change_order_total_mismatch" });
    // an unknown refusal: still a card (money), no reason
    expect(rejectedOf(save, "x", NOW, me)).toMatchObject({ what: "job", href: "/job/j1", labelKey: "co.rej.title" });
    expect(rejectedOf(save, "x", NOW, me)?.reason).toBeUndefined();
  });
  it("#3131 В2: a refused send, revoke or decline of «Доп. работы» — a card on the job that says which, with the reason", () => {
    const item = (op: object) => ({ id: "q7", op: op as Op, at: "2026-11-08T10:00:00.000Z", tries: 1, owner: me }) as OwnedItem;
    expect(rejectedOf(item({ k: "co.send", id: "co1", jobId: "j1" }), "x", NOW, me, "change_order_job_closed"))
      .toMatchObject({ what: "job", href: "/job/j1", labelKey: "co.rej.sendTitle", reason: "change_order_job_closed" });
    expect(rejectedOf(item({ k: "co.revoke", id: "co1", jobId: "j1" }), "x", NOW, me)).toMatchObject({ what: "job", href: "/job/j1", labelKey: "co.rej.revokeTitle" });
    expect(rejectedOf(item({ k: "co.decline", id: "co1", jobId: "j1", reason: "no" }), "x", NOW, me, "change_order_locked"))
      .toMatchObject({ labelKey: "co.rej.declineTitle", reason: "change_order_locked" });
    for (const key of ["co.rej.sendTitle", "co.rej.revokeTitle", "co.rej.declineTitle"])
      for (const dict of [ru, en, es] as Record<string, string>[]) expect(dict[key], key).toMatch(/\S/);
  });
  it("#5411: «Вернуть» refused: its card stays beside the earlier one with what was typed", () => {
    const typed = { id: "po-a", kind: "po.save", what: "change", href: "/purchase-order/po1", reason: "po_unsent", error: "", at: new Date(NOW).toISOString(), orderEdit: { note: "Gate", lines: [] } } as unknown as RejectedOp;
    const back = { ...typed, id: "po-b", kind: "po.unsend", reason: "po_unsend_stale", orderEdit: undefined } as RejectedOp;
    expect(keepRejected([typed], back, NOW).map((x) => x.id)).toEqual(["po-a", "po-b"]);
  });
  it("#5318: the order was sent from another phone first: a card of the sending, with what this one had, and no prices; no words of the server", () => {
    const order = { id: "po1", status: "sent", revision: 1, fulfillment: "pickup", printPrices: false, createdAt: "t", note: "Gate", lines: [{ id: "l", position: 0, name: "Box", qty: "7", unit: "ea", receivedQty: "0", checkPack: false, costCents: 77 }] };
    const op = { k: "po.save", order, removedLineIds: [], send: true } as unknown as Op;
    expect(isOrderSaveRefused(op, "po_sent_twice")).toBe(true);
    // being received there: the same every time too, and what he did after it does not go alone
    expect(isOrderSaveRefused(op, "po_receiving")).toBe(true);
    expect(isOrderSaveRefused(op, "po_not_open")).toBe(false);
    const r = rejectedOf({ ...send, op } as OwnedItem, SERVER_TEXT, NOW, me, "po_sent_twice")!;
    expect(r).toMatchObject({ href: "/purchase-order/po1", labelKey: "po.rej.sendTitle", reason: "po_sent_twice", orderEdit: { note: "Gate", fulfillment: "pickup", lines: [{ name: "Box", qty: "7" }] } });
    expect(JSON.stringify(r)).not.toMatch(/77|cost/);
    expect(rejectedHint(r, "director")).toBe("po.rej.sentTwice");
  });
});
