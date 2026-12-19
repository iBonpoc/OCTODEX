/**
 * #3371 PR-D1 (spec 44 §7.0 п.5, spec 62 §5.5): the server refused a change because the company plan is not paid
 * (PT402, hint «tariff», #4675). The change is not erased and not a refusal: every waiting change of the person in this
 * company is parked until a read shows the company writes again (another plan row), then they go in their order.
 * Pure: src/data/outboxParked.ts, src/data/outboxRetry.ts.
 */
import { describe, expect, it } from "vitest";
import { parkedCount, parkedModules, parkTariffOps, planRowSig, sendableOf, tariffExemptOp, tariffParked, tariffParkedCount, unparkTariff, unparkUsable } from "../src/data/outboxParked";
import { classify, isTariff } from "../src/data/outboxRetry";
import type { OwnedItem } from "../src/data/outboxOwner";
import type { Op } from "../src/cloud/ops";

const ME = { userId: "u1", companyId: "c1" };
const OTHER = { userId: "u2", companyId: "c1" };
const note = (k: string) => ({ k: "note.add", id: k }) as unknown as Op;
const mop = (k: string) => ({ k: "module.op", module: "gutters", kind: "element.save", payload: { k } }) as Op;
const item = (id: string, op: Op, owner: typeof ME | null = ME, extra: Partial<OwnedItem> = {}): OwnedItem =>
  ({ id, op, at: "2026-12-19T12:00:00Z", tries: 0, ...(owner ? { owner } : {}), ...extra }) as OwnedItem;
const READ_ONLY = { status: "read_only" as const, readOnlySince: "2026-12-19T00:00:00Z", rowVersion: 3 };
const PAID = { status: "active" as const, readOnlySince: null, rowVersion: 4 };

describe("unit:outboxTariff — #3371 PR-D1", () => {
  it("the server's tariff refusal is told apart: hint «tariff» (PT402, HTTP 402) — not a plain refusal", () => {
    const e = { code: "PT402", status: 402, hint: "tariff", message: "the company plan is not paid" };
    expect(isTariff(e)).toBe(true);
    expect(isTariff({ code: "42501", status: 403 })).toBe(false);
    expect(isTariff({ code: "PT402", status: 402 })).toBe(false); // the hint decides, not the code alone
    // before the store parks it (D2) it is «try later», never a refusal that drops the change (rule 6; review Ж2)
    expect(classify(e)).toBe("transient");
  });

  it("park: every waiting change of mine in the company — the core and a module's — tries and marks cleared; nothing removed; another person's stay", () => {
    const q = [
      item("a", note("n1"), ME, { tries: 2, fails: 1, failSince: "x", stuck: true, error: "e" } as Partial<OwnedItem>),
      item("m", mop("e1")),
      item("o", note("n2"), OTHER),
      item("l", note("n3"), null), // an older version's op without owner — mine
    ];
    const { items, parked } = parkTariffOps(q, ME, planRowSig(READ_ONLY));
    expect(items.map((x) => x.id)).toEqual(["a", "m", "o", "l"]);
    expect(parked.map((x) => x.id)).toEqual(["a", "m", "l"]);
    expect(items[0]).toEqual({ id: "a", op: note("n1"), at: "2026-12-19T12:00:00Z", tries: 0, owner: ME, parked: true, parkedFor: `tariff|${planRowSig(READ_ONLY)}` });
    expect(items[2]).toBe(q[2]);
    expect(tariffParked(items, ME)).toBe(true);
    expect(tariffParkedCount(items, ME)).toBe(3);
    expect(parkTariffOps(q, null, "x").parked).toEqual([]);
  });

  it("the sending holds back every change of mine while the company is parked — a later one too; another person's are not mine to judge", () => {
    const { items } = parkTariffOps([item("a", note("n1"))], ME, planRowSig(READ_ONLY));
    const q = [...items, item("later", note("n9")), item("o", note("n2"), OTHER)];
    expect(sendableOf(q, ME).map((x) => x.id)).toEqual(["o"]);
    expect(tariffParkedCount(q, ME)).toBe(2);
  });

  it("unpark: only a read where the company writes again AND its plan row changed lets them go, in their order", () => {
    const { items } = parkTariffOps([item("a", note("n1")), item("b", note("n2")), item("o", note("n3"), OTHER)], ME, planRowSig(READ_ONLY));
    // the same row (the phone's clock alone) — nothing goes
    expect(unparkTariff(items, ME, true, planRowSig(READ_ONLY)).items).toBe(items);
    // a new row, still not writing — nothing goes
    expect(unparkTariff(items, ME, false, planRowSig({ ...READ_ONLY, rowVersion: 9 })).items).toBe(items);
    const back = unparkTariff(items, ME, true, planRowSig(PAID));
    expect(back.released).toBe(2);
    expect(back.items.map((x) => [x.id, !!x.parked])).toEqual([["a", false], ["b", false], ["o", false]]);
    expect(back.items[0]).toEqual({ id: "a", op: note("n1"), at: "2026-12-19T12:00:00Z", tries: 0, owner: ME });
    expect(sendableOf(back.items, ME).map((x) => x.id)).toEqual(["a", "b", "o"]);
  });

  it("a module's own parking stays apart: a tariff unpark does not let a module-parked change go", () => {
    const q = [item("m", mop("e1"), ME, { parked: true, parkedFor: "1|||0|2" }), item("a", note("n1"))];
    const { items } = parkTariffOps(q, ME, planRowSig(READ_ONLY));
    expect(items[0]).toBe(q[0]); // already parked for its module — left as it is
    const back = unparkTariff(items, ME, true, planRowSig(PAID));
    expect(back.items[0]).toBe(q[0]);
    expect(back.items[1].parked).toBeUndefined();
  });
});

import { leadsWaitingPlan } from "../src/data/selectors";

describe("unit:leadsWaitingPlan — #3371 PR-D1, the founder 18.12 (#4644)", () => {
  const lead = (receivedAt: string, status = "new", createdBy?: string) => ({ receivedAt, status, createdBy }) as never;
  it("counts the site's new leads received since the company stopped writing; a person's lead, an older one, a handled one — not", () => {
    const leads = [
      lead("2026-12-19T01:00:00Z"),
      lead("2026-12-19T02:00:00Z"),
      lead("2026-12-18T23:00:00Z"), // before
      lead("2026-12-19T03:00:00Z", "replied"), // handled
      lead("2026-12-19T04:00:00Z", "new", "u1"), // typed by a person
    ];
    expect(leadsWaitingPlan(leads, { status: "read_only", readOnlySince: "2026-12-19T00:00:00Z" })).toBe(2);
  });
  it("a plan that writes, or none read — 0", () => {
    const leads = [lead("2026-12-19T01:00:00Z")];
    expect(leadsWaitingPlan(leads, undefined)).toBe(0);
    expect(leadsWaitingPlan(leads, { status: "active" })).toBe(0);
    expect(leadsWaitingPlan(leads, { status: "read_only", readOnlySince: null })).toBe(0);
  });
});

const pay = (id: string) => ({ k: "payment.record", id, invoiceId: "i1", customerId: "c", amountCents: 100, method: "cash" }) as unknown as Op;
const vpay = (id: string) => ({ k: "visit.pay", visitId: "v1", jobId: "j", customerId: "c", invoiceId: "i1", paymentId: id, amountCents: 100, method: "cash" }) as unknown as Op;

describe("unit:outboxTariff — review of #4705 (Б1, Б2)", () => {
  it("Б1: a change parked for the plan is not a module's — the module's unpark does not let it go, the module card does not count it", () => {
    const { items } = parkTariffOps([item("m", mop("e1")), item("a", note("n1"))], ME, planRowSig(READ_ONLY));
    expect(parkedModules(items, ME)).toEqual(new Set());
    expect(parkedCount(items, ME, "gutters")).toBe(0);
    const back = unparkUsable(items, ME, () => true, () => "another-row");
    expect(back.items).toBe(items);
    expect(back.modules).toEqual([]);
  });

  it("Б2: what the server takes in an unpaid company (S93а) is not parked and goes on: cash on an existing invoice, the visit's payment, revoking a link", () => {
    expect(["payment.record", "invoice.pay", "visit.pay", "estimate.revoke", "co.revoke"].every((k) => tariffExemptOp({ k } as Op))).toBe(true);
    expect(tariffExemptOp(note("x"))).toBe(false);
    const q = [item("a", note("n1")), item("p", pay("p1")), item("v", vpay("p2")), item("b", note("n2"))];
    const { items, parked } = parkTariffOps(q, ME, planRowSig(READ_ONLY), "a");
    expect(parked.map((x) => x.id)).toEqual(["a", "b"]);
    expect(items[1]).toBe(q[1]);
    expect(items[2]).toBe(q[2]);
    expect(sendableOf(items, ME).map((x) => x.id)).toEqual(["p", "v"]);
    expect(tariffParkedCount(items, ME)).toBe(2);
  });

  it("Б2: an allowed kind the server still refused for the plan (the office's visit payment) is parked itself — it is the refused one", () => {
    const q = [item("v", vpay("p2")), item("p", pay("p1"))];
    const { parked } = parkTariffOps(q, ME, planRowSig(READ_ONLY), "v");
    expect(parked.map((x) => x.id)).toEqual(["v"]);
  });
});

import { planReadOnlyFrom, planWrites } from "../src/data/selectors";

describe("unit:planWrites — the same rule as app.company_write_state (review Ж1)", () => {
  const NOW = Date.parse("2026-12-19T12:00:00Z");
  it("writes: a running trial, a paid period, the manual plan, past_due in its grace; not: an ended trial, period or grace, read_only", () => {
    expect(planWrites(undefined, NOW)).toBe(true);
    expect(planWrites({ status: "trialing", trialEndsAt: "2026-12-20T00:00:00Z" }, NOW)).toBe(true);
    expect(planWrites({ status: "trialing", trialEndsAt: "2026-12-19T00:00:00Z" }, NOW)).toBe(false);
    expect(planWrites({ status: "active", source: "manual", paidUntil: null }, NOW)).toBe(true);
    expect(planWrites({ status: "active", source: "apple", paidUntil: "2026-12-18T00:00:00Z" }, NOW)).toBe(false);
    expect(planWrites({ status: "past_due", graceUntil: "2026-12-25T00:00:00Z" }, NOW)).toBe(true);
    expect(planWrites({ status: "past_due", graceUntil: "2026-12-18T00:00:00Z" }, NOW)).toBe(false);
    expect(planWrites({ status: "read_only", readOnlySince: "2026-12-18T00:00:00Z" }, NOW)).toBe(false);
  });
  it("stopped writing at: read_only_since, or the end of the trial / period / grace not yet moved by the server", () => {
    expect(planReadOnlyFrom({ status: "read_only", readOnlySince: "2026-12-18T00:00:00Z" }, NOW)).toBe("2026-12-18T00:00:00Z");
    expect(planReadOnlyFrom({ status: "trialing", trialEndsAt: "2026-12-19T00:00:00Z" }, NOW)).toBe("2026-12-19T00:00:00Z");
    expect(planReadOnlyFrom({ status: "active", source: "manual" }, NOW)).toBeNull();
  });
  it("the waiting leads count from that moment for an ended trial too", () => {
    const leads = [{ receivedAt: "2026-12-19T01:00:00Z", status: "new" }, { receivedAt: "2026-12-18T23:00:00Z", status: "new" }] as never;
    expect(leadsWaitingPlan(leads, { status: "trialing", trialEndsAt: "2026-12-19T00:00:00Z" }, NOW)).toBe(1);
  });

});

describe("unit:outboxTariff — review of #4722", () => {
  it("review of #4722 Б1: a payment on an invoice a waiting change makes waits with it — parked and not sent; on another invoice it goes", () => {
    const issue = { k: "invoice.issue", id: "aaaaaaaa-0000-4000-8000-000000000001", jobId: "aaaaaaaa-0000-4000-8000-0000000000j1", customerId: "aaaaaaaa-0000-4000-8000-0000000000c1", kind: "final", title: "t", totalCents: 100 } as Op;
    const payNew = { k: "payment.record", id: "aaaaaaaa-0000-4000-8000-0000000000p1", invoiceId: "aaaaaaaa-0000-4000-8000-000000000001", customerId: "aaaaaaaa-0000-4000-8000-0000000000c1", amountCents: 100, method: "cash" } as Op;
    const payOld = { k: "payment.record", id: "aaaaaaaa-0000-4000-8000-0000000000p2", invoiceId: "aaaaaaaa-0000-4000-8000-0000000000o1", customerId: "aaaaaaaa-0000-4000-8000-0000000000c1", amountCents: 100, method: "cash" } as Op;
    const q = [item("i", issue), item("p", payNew), item("q", payOld)];
    const { items } = parkTariffOps(q, ME, planRowSig(READ_ONLY), "i");
    expect(items.map((x) => [x.id, !!x.parked])).toEqual([["i", true], ["p", true], ["q", false]]);
    expect(sendableOf(items, ME).map((x) => x.id)).toEqual(["q"]);
    // a payment on it made after the refusal waits too, and counts
    const later = [...items, item("r", { ...payNew, id: "aaaaaaaa-0000-4000-8000-0000000000p3" } as Op)];
    expect(sendableOf(later, ME).map((x) => x.id)).toEqual(["q"]);
    expect(tariffParkedCount(later, ME)).toBe(3);
  });

  it("review of #4722 Б2: a renewal that moves only the term (the row's version the same) lets them go", () => {
    const lapsed = { status: "active" as const, paidUntil: "2026-12-01T00:00:00Z", rowVersion: 7 };
    const renewed = { ...lapsed, paidUntil: "2027-01-19T00:00:00Z" };
    const { items } = parkTariffOps([item("a", note("n1"))], ME, planRowSig(lapsed));
    expect(unparkTariff(items, ME, true, planRowSig(renewed)).released).toBe(1);
  });

  it("#4725: the same row read as writing lets go only as a probe", () => {
    const paid = { status: "active" as const, paidUntil: "2099-01-01T00:00:00Z", rowVersion: 7 };
    const { items } = parkTariffOps([item("a", note("n1"))], ME, planRowSig(paid));
    expect(unparkTariff(items, ME, true, planRowSig(paid)).released).toBe(0);
    expect(unparkTariff(items, ME, true, planRowSig(paid), true).released).toBe(1);
    // a probe never lets go while the read says the company does not write
    expect(unparkTariff(items, ME, false, planRowSig(paid), true).released).toBe(0);
  });
});

