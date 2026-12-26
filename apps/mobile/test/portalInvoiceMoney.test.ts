/** unit:portalInvoiceMoney — #5205: what came of each invoice on the client's page: the server's answer (T809), an older server, the demo. */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { fromRaw, invoiceMoneyFromRaw, localPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";

const old = { id: "i1", number: "INV-1", kind: "final", total: 100000, paid: 100000, due_date: "2026-12-20" };
const full = {
  ...old, sent_at: "2026-12-01T10:00:00Z", closed_at: "2026-12-09T10:00:00Z", credited: 20000,
  payments: [
    { at: "2026-12-05T10:00:00Z", method: "check", method_label: null, receipt_number: "RCT-1", cents: 30000, refunded: 0, refunded_note: 0, refund_on_way: 0, refunds: [], demo: false },
    { at: "2026-12-09T10:00:00Z", method: "other", method_label: " Binance ", receipt_number: null, cents: 40000, refunded: 10000, refunded_note: 10000, refund_on_way: 4000, refunds: [{ at: "2026-12-10T10:00:00Z", cents: 4000, on_way: true }], demo: true },
  ],
  credits: [{ at: "2026-12-07T10:00:00Z", cents: 20000 }],
};
const page = (invoices: object[], more = {}) => fromRaw({ status: "approved", invoices, ...more } as never);

describe("unit:portalInvoiceMoney — #5205", () => {
  it("the server's answer: every sum kept, the parts add up to «paid»", () => {
    const p = page([full], { company_today: "2026-12-25" });
    expect(p.companyToday).toBe("2026-12-25");
    const m = p.invoices[0]!.money!;
    expect(m).toEqual({
      sentAt: full.sent_at, closedAt: full.closed_at, creditedCents: 20000, refundedNoteCents: 10000,
      payments: [
        { at: "2026-12-05T10:00:00Z", method: "check", methodLabel: undefined, receiptNumber: "RCT-1", amountCents: 30000, refundedCents: 0, refundOnWayCents: 0, refunds: [], demo: false },
        { at: "2026-12-09T10:00:00Z", method: "other", methodLabel: "Binance", receiptNumber: undefined, amountCents: 40000, refundedCents: 10000, refundOnWayCents: 4000, refunds: [{ at: "2026-12-10T10:00:00Z", cents: 4000, onWay: true }], demo: true },
      ],
      credits: [{ at: "2026-12-07T10:00:00Z", amountCents: 20000 }],
    });
    expect(m.payments.reduce((s, x) => s + x.amountCents, 0) + m.refundedNoteCents + m.creditedCents).toBe(p.invoices[0]!.paidCents);
  });
  it("an older server, or not signed: no new keys — the invoice as before, without «money»", () => {
    const p = page([old]);
    expect(p.invoices[0]).toMatchObject({ id: "i1", totalCents: 100000, paidCents: 100000, pendingCents: 0 });
    expect(p.invoices[0]!.money).toBeUndefined();
    expect(p.companyToday).toBeUndefined();
  });
  it("a row that cannot be read: none of it, never a paper with a sum left out; the page stands", () => {
    for (const bad of [{ payments: [null] }, { payments: [{ ...full.payments[0], cents: "300" }] }, { payments: [{ ...full.payments[0], at: "?" }] }, { payments: [{ ...full.payments[0], cents: 10.5 }] }, { credits: "x" }, { credited: -1 }])
      expect(invoiceMoneyFromRaw({ ...full, ...bad })).toBeUndefined();
    // the refunds' days: a bad list or an older server — none, the sums stand
    for (const refunds of [undefined, [{ at: "?", cents: 1, on_way: false }], [null]]) expect(invoiceMoneyFromRaw({ ...full, payments: [{ ...full.payments[1], refunds }] })!.payments[0]).toMatchObject({ refundedCents: 10000, refunds: [] });
    // a day that is not one is no day — the sums stay
    expect(invoiceMoneyFromRaw({ ...full, closed_at: "?", sent_at: 5 as never })).toMatchObject({ closedAt: undefined, sentAt: undefined, creditedCents: 20000 });
    expect(page([full], { company_today: "today" }).companyToday).toBeUndefined();
    expect(page([{ ...full, payments: [null] }]).invoices[0]!.paidCents).toBe(100000);
  });
  it("this device: the same shape; only once signed and of the estimate's own client; nothing of the office", () => {
    const seed = makeSeed();
    const est = seed.estimates.find((e) => seed.jobs.some((j) => j.estimateId === e.id && seed.invoices.some((i) => i.jobId === j.id)))!;
    const job = seed.jobs.find((j) => j.estimateId === est.id)!;
    const inv = seed.invoices.find((i) => i.jobId === job.id)!;
    const db = (over: { status?: string; customerId?: string; paidCents?: number } = {}): DB => ({
      ...seed,
      estimates: seed.estimates.map((e) => (e.id === est.id ? { ...e, token: "tok_5205", validUntil: undefined, linkRevokedAt: undefined, status: (over.status ?? "approved") as never } : e)),
      invoices: seed.invoices.map((i) => (i.id === inv.id ? { ...i, paidAt: undefined, sentAt: "2026-12-01T10:00:00Z", customerId: over.customerId ?? est.customerId, totalCents: 100000, paidCents: over.paidCents ?? 100000, creditedCents: 20000 } : i)),
      payments: [{ id: "pay-1", invoiceId: inv.id, customerId: est.customerId, amountCents: 70000, refundedCents: 10000, method: "check", at: "2026-12-05T10:00:00Z", receiptNumber: "RCT-1", reference: "CHECK-7781", feeCents: 77, receivedBy: "m1" }],
      creditApplications: [{ id: "ca", creditNoteId: "cn", invoiceId: inv.id, amountCents: 20000, createdAt: "2026-12-07T10:00:00Z" }],
    });
    const of = (d: DB) => localPortal(d, "tok_5205", "Co", true)!.invoices.find((i) => i.id === inv.id)!;
    expect(of(db()).money).toMatchObject({ sentAt: "2026-12-01T10:00:00Z", closedAt: "2026-12-07T10:00:00Z", creditedCents: 20000, refundedNoteCents: 10000, payments: [{ amountCents: 70000, refundedCents: 10000, receiptNumber: "RCT-1" }], credits: [{ amountCents: 20000 }] });
    expect(JSON.stringify(of(db()))).not.toMatch(/CHECK-7781|pay-1|"m1"|feeCents/);
    // not closed; marked paid by hand (more than the records give): no day
    expect(of(db({ paidCents: 90000 })).money!.closedAt).toBeUndefined();
    expect(of({ ...db(), payments: [] }).money!.closedAt).toBeUndefined();
    // …but the day the server gave stands, though its payment (given back in full through a credit note) is not on the phone
    const known = db();
    expect(of({ ...known, payments: [], invoices: known.invoices.map((i) => ({ ...i, paidAt: "2026-12-05T10:00:00Z" })) }).money!.closedAt).toBe("2026-12-05T10:00:00Z");
    expect(localPortal(db(), "tok_5205", "Co", true)!.companyToday).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(of(db({ status: "sent" })).money).toBeUndefined();
    expect(of(db({ customerId: "someone" })).money).toBeUndefined();
  });
});
