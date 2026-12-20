/** unit:portalJobTotal — #4918 PR В: the client's page /p/ builds «What the job total is made of» from the raw facts of the job
 *  (the server's `job_total` or the demo's) with the same model as the PDF and the card — the same rows, sums and words. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { fromServer, jobTotalFrom, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { changeOrderJobTotal } from "../src/features/changeOrder/jobTotal";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { makeSeed } from "../src/data/seed";
import { tFor } from "../src/i18n/translate";
import type { ChangeOrder, DB } from "../src/data/types";

const en = tFor("en");

function world() {
  const db = makeSeed() as DB;
  db.jobs = db.jobs.map((j) => (j.id === "j4" ? { ...j, status: "scheduled" as const } : j));
  const first = db.changeOrders!.find((c) => c.id === "co-demo-1")!;
  const sent: ChangeOrder = { id: "co2", jobId: "j4", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Trim", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, status: "sent" };
  db.changeOrders = [first, sent];
  return { db, first, sent };
}

/** the server's JSON of the raw facts (snake case), as the migration gives it */
function serverJson(raw: NonNullable<ReturnType<typeof localChangeOrderPortal>>["jobTotal"]) {
  return {
    this_seq: raw!.thisSeq ?? null,
    contract_total_cents: raw!.contractTotalCents,
    change_orders: raw!.changeOrders.map((c) => ({ seq: c.seq ?? null, number: c.number ?? null, cents: c.cents, approved_at: c.approvedAt ?? null })),
    invoices: raw!.invoices.map((i) => ({ number: i.number ?? null, kind: i.kind, total_cents: i.totalCents, paid_cents: i.paidCents, credited_cents: i.creditedCents, pending_cents: i.pendingCents, due_date: i.dueDate ?? null, paid_at: i.paidAt ?? null, sent: i.sent })),
    credit_notes_cents: raw!.creditNotesCents,
    billed_invoice_number: raw!.billedInvoiceNumber ?? null,
  };
}

describe("unit:portalJobTotal", () => {
  it("the demo's page: the same rows, sums, payments and «how» as the PDF's model on the whole data (sent and approved)", () => {
    const { db, first, sent } = world();
    for (const co of [sent, first]) {
      const page = localChangeOrderPortal(db, `demo-${co.id}`, "Acme", true)!;
      const mine = portalJobTotal(page, en)!;
      const pdf = changeOrderJobTotal(db, co, en)!;
      expect(mine.rows.map((r) => [r.kind, r.label, r.cents])).toEqual(pdf.rows.map((r) => [r.kind, r.label, r.cents]));
      expect(mine.pay).toEqual(pdf.pay);
      expect(mine.way).toEqual(pdf.way);
      expect(mine.pending).toBe(pdf.pending);
    }
  });
  it("the cloud's page: the server's job_total read back gives the same block as the demo's", () => {
    const { db, sent } = world();
    db.invoices = [
      ...db.invoices.filter((i) => i.jobId !== "j4"),
      { id: "f", customerId: "c4", jobId: "j4", kind: "final", number: "INV-0010", totalCents: 96000, paidCents: 20000, creditedCents: 5000, dueDate: "2099-01-01", sentAt: "2026-12-01T00:00:00Z" } as DB["invoices"][number],
    ];
    db.pendingPayments = [{ id: "pp", invoiceId: "f", amountCents: 10000 } as NonNullable<DB["pendingPayments"]>[number]];
    const local = localChangeOrderPortal(db, "demo-co2", "Acme", true)!;
    const cloud = fromServer({ status: "sent", number: "CO-0002", seq: 2, amount_cents: 9000, tax_cents: 0, lines: [], doc_language: "en", company: { name: "Acme" }, job_total: serverJson(local.jobTotal) })!;
    expect(cloud.jobTotal).toEqual(local.jobTotal);
    const a = portalJobTotal(local, en)!;
    const b = portalJobTotal({ ...cloud, estimateNumber: local.estimateNumber }, en)!;
    expect(b.rows.map((r) => [r.label, r.cents])).toEqual(a.rows.map((r) => [r.label, r.cents]));
    expect(b.pay).toEqual({ paidCents: 15000, leftCents: 105000 - 15000, creditDueCents: 0 });
    // and the PDF's model on the whole data says the same — rows, payments, how (code review)
    const pdf = changeOrderJobTotal(db, sent, en)!;
    expect(b.rows.map((r) => [r.kind, r.label, r.cents])).toEqual(pdf.rows.map((r) => [r.kind, r.label, r.cents]));
    expect(b.pay).toEqual(pdf.pay);
    expect(b.way).toEqual(pdf.way);
    expect(b.way).toMatchObject({ kind: "new", pending: true });
  });
  it("an approved one with a later one approved after it: its own total as of its approval, no payments of today (as the PDF)", () => {
    const { db, first, sent } = world();
    db.changeOrders = [first, { ...sent, status: "approved", approvedAt: "2026-12-10T00:00:00Z", approvalMethod: "manual" }];
    db.jobs = db.jobs.map((j) => (j.id === "j4" ? { ...j, amountCents: j.amountCents + 9000 } : j));
    const v = portalJobTotal(localChangeOrderPortal(db, "demo-co-demo-1", "Acme", true)!, en)!;
    expect(v.pay).toBeUndefined();
    expect(v.rows.map((r) => [r.kind, r.cents])).toEqual(changeOrderJobTotal(db, first, en)!.rows.map((r) => [r.kind, r.cents]));
  });
  it("approved with its own invoice and credit memo: «a separate invoice INV-…» / «as credit (CN-…)» by the server's numbers", () => {
    const { db, first } = world();
    const page = localChangeOrderPortal(db, "demo-co-demo-1", "Acme", true)!;
    const billed = { ...page, jobTotal: { ...page.jobTotal!, billedInvoiceNumber: "INV-0200" } };
    expect(portalJobTotal(billed, en)!.way).toMatchObject({ kind: "new", number: "INV-0200", pending: false });
    const credited = { ...page, creditNote: { number: "CN-0007", amountCents: 500, refundedCents: 0, appliedCents: 0, remainingCents: 500, autoCredit: false, appliedTo: [] } };
    expect(portalJobTotal(credited, en)!.way).toMatchObject({ kind: "credit", number: "CN-0007" });
    expect(first.status).toBe("approved");
  });
  it("junk or an older server: no block; revoked / declined: none", () => {
    expect(jobTotalFrom(undefined)).toEqual({});
    expect(jobTotalFrom({ contract_total_cents: "12" })).toEqual({});
    expect(jobTotalFrom({ contract_total_cents: 1.5 })).toEqual({});
    expect(jobTotalFrom({ contract_total_cents: 1e20 })).toEqual({});
    // an invoice with a fraction of a cent is dropped whole (the engine would throw on the client's page)
    expect(jobTotalFrom({ contract_total_cents: 100, invoices: [{ total_cents: 100, paid_cents: 1.5 }, { total_cents: 50, paid_cents: 0 }] }).jobTotal!.invoices.map((i) => i.totalCents)).toEqual([50]);
    // junk inside a list is dropped, not read as $0 lines
    expect(jobTotalFrom({ contract_total_cents: 100, change_orders: [{ seq: 1, cents: "9" }, null], invoices: [{ total_cents: 2.5 }] }).jobTotal).toMatchObject({ changeOrders: [], invoices: [] });
    const { db } = world();
    const page = localChangeOrderPortal(db, "demo-co2", "Acme", true)!;
    expect(portalJobTotal({ ...page, status: "declined" }, en)).toBeNull();
    expect(portalJobTotal({ ...page, jobTotal: undefined }, en)).toBeNull();
  });
});
