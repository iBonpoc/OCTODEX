/**
 * unit:invoicePaidAt — #5190: «Paid in full» is the day of the LAST of what closed the invoice, the money and the credit; and an approved
 * change order that grew the final is never told as «a separate invoice», though the server names that final in `billed_invoice_id`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
const rows: Record<string, Record<string, unknown>[]> = {};
vi.mock("@/cloud/client", () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte", "gt", "or", "neq"]) b[m] = () => b;
    b.then = (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok);
    return b;
  };
  return { supabase: { from: builder, rpc: builder } };
});
import { loadCompanyDB } from "../src/cloud/repo";
import { localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditApplication, DB, Invoice, Payment } from "../src/data/types";
import { invoiceChanges, showsContractParts } from "../src/features/changeOrder/contractParts";
import { changeOrderPayWay } from "../src/features/changeOrder/payWay";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { invoiceHtml } from "../src/features/docPdf";
import { invoicePaidAt } from "../src/features/invoicePaidAt";
import { applyCreditToInvoice } from "../src/features/payments/creditNote";
import { tFor } from "../src/i18n/translate";

const D = (day: number) => `2026-11-${String(day).padStart(2, "0")}T18:00:00.000Z`;
const credit = (amountCents: number, createdAt: string) => ({ amountCents, createdAt });

describe("unit:invoicePaidAt", () => {
  it("the latest of all the money and all the credit, whatever their order; not closed — none", () => {
    const inv = { totalCents: 1000, paidCents: 1000 };
    expect(invoicePaidAt(inv, [D(20), D(10)], [])).toBe(D(20));
    expect(invoicePaidAt({ ...inv, creditedCents: 400 }, [D(10)], [credit(400, D(25))])).toBe(D(25));
    expect(invoicePaidAt({ ...inv, creditedCents: 400 }, [D(28)], [credit(400, D(25))])).toBe(D(28));
    expect(invoicePaidAt({ ...inv, creditedCents: 1000 }, [], [credit(600, D(12)), credit(400, D(11))])).toBe(D(12));
    expect(invoicePaidAt({ ...inv, paidCents: 999 }, [D(20)], [])).toBeUndefined();
    expect(invoicePaidAt(inv, [], [])).toBeUndefined(); // marked paid by hand
    // the same moment written two ways is one moment
    expect(invoicePaidAt({ ...inv, creditedCents: 1 }, ["2026-11-10T18:00:00+00:00"], [credit(1, D(10))])).toBe("2026-11-10T18:00:00+00:00");
  });
  it("who does not see the credit (a tech) is told no day rather than a wrong one", () => {
    expect(invoicePaidAt({ totalCents: 1000, paidCents: 1000, creditedCents: 400 }, [D(10)], [])).toBeUndefined();
  });

  it("the cloud: by time, not by the row's id; a payment given back in full by a note still dates; who sees part of the money — none", async () => {
    const inv = (id: string, paid: number, credited = 0) => ({ id, customer_id: "c", job_id: "j", status: "sent", kind: "final", number: id, total_cents: 1000, paid_cents: paid, credited_cents: credited, sent_at: D(1) });
    const pay = (id: string, invoice_id: string, received_at: string, status = "succeeded", method = "cash") => ({ id, invoice_id, customer_id: "c", method, status, amount_cents: 500, refunded_cents: status === "refunded" ? 500 : 0, received_at });
    Object.assign(rows, {
      memberships: [{ user_id: "u", role: "office", status: "active", users: { full_name: "Olga" } }],
      customers: [{ id: "c", display_name: "Ann", status: "active" }],
      invoices: [inv("i-two", 1000), inv("i-credit", 1000, 500), inv("i-back", 1000, 500), inv("i-hidden", 1000, 500), inv("i-mine", 1000)],
      payments: [
        pay("1", "i-two", D(20), "succeeded", "check"), pay("2", "i-two", D(10)),
        pay("3", "i-credit", D(10)),
        pay("4", "i-back", D(22), "refunded"),
        pay("5", "i-hidden", D(10)),
        pay("6", "i-mine", D(10)), // a tech: the office's other $5.00 is not given to him
      ],
      credit_applications: [
        { id: "a1", credit_note_id: "n", invoice_id: "i-credit", amount_cents: 500, created_at: D(25) },
        { id: "a2", credit_note_id: "n", invoice_id: "i-back", amount_cents: 500, created_at: D(5) },
      ],
    });
    const db = await loadCompanyDB("co-1", "u");
    const of = (id: string) => db.invoices.find((i) => i.id === id)!;
    expect(of("i-two").paidAt).toBe(D(20));
    expect(of("i-two").method).toBe("check");
    expect(of("i-credit").paidAt).toBe(D(25));
    expect(of("i-back").paidAt).toBe(D(22));
    expect(of("i-hidden").paidAt).toBeUndefined();
    expect(of("i-mine").paidAt).toBeUndefined();
    expect(db.creditNotesPartial).toBeUndefined();
    rows.memberships = [{ ...rows.memberships![0]!, role: "tech" }];
    expect((await loadCompanyDB("co-1", "u")).creditNotesPartial).toBe(true);
  });

  it("the demo's credit that closes an invoice dates it", () => {
    const db = { invoices: [{ id: "i", customerId: "c", jobId: "j", totalCents: 1000, paidCents: 500, dueDate: D(1) } as Invoice], payments: [{ id: "p", invoiceId: "i", at: D(10), amountCents: 500 } as Payment],
      creditNotes: [{ id: "n", customerId: "c", jobId: "j", changeOrderId: "x", number: "CN-1", amountCents: 500, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open" as const, createdAt: D(2) }] };
    const go = (cents: number) => { const r = applyCreditToInvoice(db, "n", "i", cents, { mode: "demo", appRole: "dispatcher" }, "a", D(25)); return r.ok ? r.invoices[0]!.paidAt : r.error; };
    expect(go(500)).toBe(D(25));
    expect(go(400)).toBeUndefined();
  });

  const world = (over: Partial<ChangeOrder>, invoices: Partial<Invoice>[], jobCents = 120000) => {
    const db = makeSeed() as DB;
    const co: ChangeOrder = { id: "co2", jobId: "j4", seq: 2, number: "CO-0002", lines: [], amountCents: 20000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: D(25), ...over };
    db.jobs = db.jobs.map((j) => (j.id === "j4" ? { ...j, status: "scheduled" as const, amountCents: jobCents } : j));
    db.changeOrders = [co];
    db.creditNotes = [];
    const full = (i: Partial<Invoice>) => ({ customerId: "c4", jobId: "j4", dueDate: "2099-01-01", sentAt: D(1), paidCents: 0, totalCents: 120000, kind: "final", ...i }) as Invoice;
    db.invoices = invoices.map(full);
    const page = portalJobTotal(localChangeOrderPortal(db, "demo-co2", "Acme", true)!, tFor("en"));
    return { db, co, page };
  };
  it("a plus the final took: «with the final» on the phone and on the page, and the final says its parts and «changed»", () => {
    // the final paid in full since, by its money and a credit; the server names it on the change order
    const { db, co, page } = world({ billedInvoiceId: "f" }, [{ id: "f", number: "INV-0010", paidCents: 120000, paidAt: D(10) }]);
    expect(changeOrderPayWay(db, co, "2026-12-20")).toMatchObject({ kind: "final", number: "INV-0010" });
    expect(page?.way).toMatchObject({ kind: "final", number: "INV-0010" });
    expect(showsContractParts(db, db.invoices[0]!)).toBe(true);
    expect(invoiceChanges(db, db.invoices[0]!).map((c) => c.id)).toEqual(["co2"]);
  });
  it("a plus with an invoice of its own: separate — also when that one is void now and has no number", () => {
    const own = world({ billedInvoiceId: "n" }, [{ id: "f", number: "INV-0010" }, { id: "n", number: "INV-0011", kind: "progress", totalCents: 20000 }]);
    expect(changeOrderPayWay(own.db, own.co, "2026-12-20")).toMatchObject({ kind: "new", number: "INV-0011" });
    expect(own.page?.way).toMatchObject({ kind: "new", number: "INV-0011" });
    expect(showsContractParts(own.db, own.db.invoices[1]!)).toBe(false);
    expect(invoiceChanges(own.db, own.db.invoices[0]!)).toEqual([]);
    // the final it grew, void since and made again; one still a draft (the load says it is the final)
    const again = world({ billedInvoiceId: "old", billedFinal: true }, [{ id: "f", number: "INV-0012", sentAt: D(28), paidCents: 120000, paidAt: D(20) }]);
    expect(changeOrderPayWay(again.db, again.co, "2026-12-20")).toMatchObject({ kind: "final", number: "INV-0012" });
    expect(again.page?.way).toMatchObject({ kind: "final", number: "INV-0012" });
    const draft = world({ billedInvoiceId: "draft", billedFinal: true }, []);
    expect(changeOrderPayWay(draft.db, draft.co, "2026-12-20")).toMatchObject({ kind: "final" });
    expect(draft.page?.way).toMatchObject({ kind: "final" });
    const gone = world({ billedInvoiceId: "n" }, [{ id: "f", number: "INV-0010" }]);
    expect(changeOrderPayWay(gone.db, gone.co, "2026-12-20")).toMatchObject({ kind: "new" });
    expect(gone.page?.way).toMatchObject({ kind: "new" });
  });
  it("a minus: the final changed by what it took, the credit note's part is not its change", () => {
    const note = (amountCents: number) => [{ id: "n", customerId: "c4", jobId: "j4", changeOrderId: "co2", number: "CN-1", amountCents, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open" as const, createdAt: D(25) }];
    const { db } = world({ amountCents: -50000, billedInvoiceId: "f" }, [{ id: "f", number: "INV-0010", totalCents: 100000, paidCents: 100000 }], 70000);
    expect(invoiceChanges({ ...db, creditNotes: note(30000) }, db.invoices[0]!).map((c) => c.cents)).toEqual([-20000]);
    expect(invoiceChanges({ ...db, creditNotes: note(50000) }, db.invoices[0]!)).toEqual([]); // the money on its way held all of it
    expect(invoiceChanges({ ...db, creditNotes: [] }, db.invoices[0]!).map((c) => c.cents)).toEqual([-50000]); // no note: the final took it all
    expect(invoiceChanges({ ...db, creditNotes: [], creditNotesPartial: true }, db.invoices[0]!)).toEqual([]); // a tech cannot know
  });
  it("a minus after money in part, the rest closed by a credit: the credit's day is after it — «with the final», not «the rest of the job»", () => {
    const { db, co } = world({ amountCents: -20000 }, [{ id: "f", number: "INV-0010", totalCents: 100000, paidCents: 100000, creditedCents: 50000, paidAt: invoicePaidAt({ totalCents: 100000, paidCents: 100000, creditedCents: 50000 }, [D(10)], [credit(50000, D(26))]) }], 100000);
    expect(changeOrderPayWay(db, co, "2026-12-20")).toMatchObject({ kind: "final" });
  });

  it("the PDF: the credit's row has its day, the day «paid in full» says; hidden from who prints it — no day", () => {
    const db = makeSeed() as DB;
    const inv = { id: "f", customerId: "c4", jobId: "j4", number: "INV-0010", kind: "final", totalCents: 100000, paidCents: 100000, creditedCents: 50000, dueDate: D(1), sentAt: D(1), paidAt: D(25) } as Invoice;
    db.invoices = [inv];
    db.payments = [{ id: "p", invoiceId: "f", customerId: "c4", amountCents: 50000, method: "cash", at: D(10) } as Payment];
    db.creditApplications = [{ id: "a", creditNoteId: "n", invoiceId: "f", amountCents: 50000, createdAt: D(25) } as CreditApplication];
    const html = (d: DB, i: Invoice) => invoiceHtml(d, i, companyForPortal(d, "Acme"), { lang: "en" }).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(html(db, inv)).toMatch(/Paid in full[^$]*11\/25\/2026/);
    expect(html(db, inv)).toMatch(/11\/25\/2026[^$]*\$500\.00/);
    // a tech with a part of the money: his own payment's day is not told as the invoice's
    const part = { ...inv, creditedCents: 0, paidAt: undefined };
    expect(html({ ...db, creditApplications: [], creditNotesPartial: true }, part)).not.toMatch(/Paid in full[^$]*11\/10\/2026/);
    expect(html({ ...db, creditApplications: [] }, { ...inv, paidAt: undefined })).not.toMatch(/Paid in full[^$]*11\/10\/2026/);
  });
});
