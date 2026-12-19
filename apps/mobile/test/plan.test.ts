/**
 * unit:plan — #4722 (#3371 PR-D2): company_plans row → Company.plan; a broken saved copy is «no plan» (the company writes);
 * a read while changes wait for the plan keeps the phone's copy; the tariff card. Test data.
 */
import { describe, expect, it } from "vitest";
import { keepWhilePlanParked, planFromRow, planOf, withKnownPlan } from "../src/data/plan";
import { normalizeDB } from "../src/data/normalize";
import { tariffRejected, withoutTariffCard, withTariffCount } from "../src/data/outboxRejected";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";

const who = { userId: "u1", companyId: "c1" };

describe("unit:plan — #4722", () => {
  it("a row → CompanyPlan; an unknown status or no row → undefined (the company writes)", () => {
    expect(planFromRow({ status: "read_only", read_only_since: "2026-12-01T00:00:00Z", trial_ends_at: null, paid_until: null, grace_until: null, source: "web", row_version: 3 }))
      .toEqual({ status: "read_only", readOnlySince: "2026-12-01T00:00:00Z", trialEndsAt: null, paidUntil: null, graceUntil: null, source: "web", rowVersion: 3 });
    expect(planFromRow({ status: "frozen" })).toBeUndefined();
    expect(planFromRow(undefined)).toBeUndefined();
    expect(planFromRow({ status: "active", paid_until: "not a date", source: "paypal" })).toMatchObject({ paidUntil: null, source: null });
  });
  it("the saved copy: a broken plan is dropped by normalize, a good one kept", () => {
    expect(planOf({ status: "trialing", trialEndsAt: "2026-12-20T00:00:00Z" })).toMatchObject({ status: "trialing", trialEndsAt: "2026-12-20T00:00:00Z" });
    expect(planOf("read_only")).toBeUndefined();
    const seed = makeSeed();
    const broken = { ...seed, company: { ...seed.company!, plan: { status: 42 } } } as unknown as DB;
    expect(normalizeDB(broken, "cloud").company).not.toHaveProperty("plan");
    const good = { ...seed, company: { ...seed.company!, plan: { status: "past_due", graceUntil: "2026-12-25T00:00:00Z", rowVersion: 2 } } } as unknown as DB;
    expect(normalizeDB(good, "cloud").company?.plan).toMatchObject({ status: "past_due", rowVersion: 2 });
  });
  it("a read while changes wait: the phone's copy, the read's plan and new leads", () => {
    const cur = makeSeed();
    const mine = { ...cur, customers: cur.customers.map((c, i) => (i ? c : { ...c, name: "Mine (test)" })) };
    const next = { ...cur, company: { ...cur.company!, plan: { status: "read_only" as const, rowVersion: 5 } }, leads: [...cur.leads, { ...cur.leads[0]!, id: "site-lead-test" }], customers: [] };
    const out = keepWhilePlanParked(next, mine);
    expect(out.customers[0]!.name).toBe("Mine (test)");
    expect(out.company?.plan).toEqual({ status: "read_only", rowVersion: 5 });
    expect(out.leads.map((l) => l.id)).toContain("site-lead-test");
    expect(out.leads.length).toBe(cur.leads.length + 1);
    // the read has no plan row (the server: no row = it writes): none kept (a failed read — withKnownPlan, #4725)
    const withPlan = { ...mine, company: { ...mine.company!, plan: { status: "read_only" as const } } };
    expect(keepWhilePlanParked(cur, withPlan).company).not.toHaveProperty("plan");
  });
  it("a read while changes wait: money and the team are the server's, a record only on the phone stays (review Б3)", () => {
    const cur = makeSeed();
    const paidOnSite = { ...cur.invoices[0]!, paidCents: cur.invoices[0]!.totalCents };
    const mineOnly = { ...cur.invoices[0]!, id: "inv-made-offline-test" };
    const phone = { ...cur, invoices: [...cur.invoices, mineOnly], payments: [] };
    const server = { ...cur, invoices: [paidOnSite, ...cur.invoices.slice(1)], payments: [{ ...(cur.payments[0] ?? { id: "p", invoiceId: paidOnSite.id }), id: "pay-from-p-test" }] as DB["payments"],
      members: [...cur.members, { ...cur.members[0]!, id: "member-new-test" }] };
    const out = keepWhilePlanParked(server as DB, phone as DB);
    expect(out.invoices.find((i) => i.id === paidOnSite.id)).toEqual(paidOnSite);
    expect(out.invoices.some((i) => i.id === "inv-made-offline-test")).toBe(true);
    expect(out.payments.map((x) => x.id)).toContain("pay-from-p-test");
    expect(out.members.some((m) => m.id === "member-new-test")).toBe(true);
  });
  it("the tariff card: one per person, its count follows, it goes", () => {
    const a = tariffRejected([], 2, "tariff", Date.parse("2026-12-19T00:00:00Z"), who);
    expect(a).toEqual([expect.objectContaining({ id: "tariff.u1.c1", count: 2, reason: "tariff", labelKey: "plan.rej.title", what: "module" })]);
    expect(tariffRejected(a, 3, "tariff", Date.parse("2026-12-19T00:01:00Z"), who)).toHaveLength(1);
    expect(withTariffCount(a, 2, who)).toBe(a);
    expect(withTariffCount(a, 4, who)[0]!.count).toBe(4);
    expect(withoutTariffCard(a, who)).toEqual([]);
    expect(withoutTariffCard(a, { userId: "u2", companyId: "c1" })).toBe(a);
  });

  it("#4725: withKnownPlan — a failed plan read keeps the phone's plan, the mark goes; normalize never keeps the mark", () => {
    const cur = makeSeed();
    const mine = { ...cur, company: { ...cur.company!, plan: { status: "read_only" as const, rowVersion: 2 } } };
    const unread = { ...cur, company: { ...cur.company!, planUnread: true as const } };
    const out = withKnownPlan(unread, mine);
    expect(out.company?.plan).toEqual({ status: "read_only", rowVersion: 2 });
    expect(out.company).not.toHaveProperty("planUnread");
    expect(withKnownPlan(cur, mine)).toBe(cur);
    // another company's plan is never taken (security-check of #4725 Ж2)
    const other = { ...mine, company: { ...mine.company!, id: "another-company-test" } };
    const outOther = withKnownPlan(unread, other);
    expect(outOther.company).not.toHaveProperty("plan");
    expect(outOther.company).not.toHaveProperty("planUnread");
    expect(normalizeDB(unread, "cloud").company).not.toHaveProperty("planUnread");
  });
});

