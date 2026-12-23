/** unit:creditNoteWay5144 — #5144, #5139 (spec 82 §15.9а): a refund by a credit note says whether it has come («Возвращено») or is on its
 *  way, everywhere the same; what is left of the earlier change orders' notes is said beside this one's */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { fromServer } from "../src/cloud/changeOrderPortal";
import { companyForPortal } from "../src/cloud/portal";
import { withRefundsOnWay } from "../src/cloud/repo";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditNote, DB, Invoice } from "../src/data/types";
import { owedByJob } from "../src/features/client/nextStep";
import { changeOrderJobTotal, creditThen, earlierDueKey } from "../src/features/changeOrder/jobTotal";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { changeOrderHtml, creditNoteHtml, creditNoteMessage } from "../src/features/docPdf";
import { refundLines } from "../src/features/payments/creditNote";
import { tFor } from "../src/i18n/translate";

const note = (x: Partial<CreditNote> = {}): CreditNote => ({ id: "n1", number: "CN-0001", customerId: "c", jobId: "j", changeOrderId: "c1", amountCents: 20_000, taxCents: 0, refundedCents: 15_000, appliedCents: 0, autoCredit: false, status: "open", createdAt: "2026-12-01T18:00:00Z", ...x });

describe("unit:creditNoteWay5144 — a refund by a credit note", () => {
  it("done, on its way, both; not known (an older server) — the neutral «Возврат»; none — nothing", () => {
    expect(refundLines(note({ refundPendingCents: 0 }))).toEqual([{ word: "mny.refund.refundedLabel", cents: 15_000 }]);
    expect(refundLines(note({ refundPendingCents: 15_000 }))).toEqual([{ word: "mny.refund.inTransit", cents: 15_000 }]);
    expect(refundLines(note({ refundPendingCents: 12_000 }))).toEqual([{ word: "mny.refund.refundedLabel", cents: 3_000 }, { word: "mny.refund.inTransit", cents: 12_000 }]);
    expect(refundLines(note())).toEqual([{ word: "cn.doc.refunded", cents: 15_000 }]);
    expect(refundLines(note({ refundedCents: 0, refundPendingCents: 0 }))).toEqual([]);
    // more on its way than refunded (a broken answer): never a negative line
    expect(refundLines(note({ refundPendingCents: 99_000 }))).toEqual([{ word: "mny.refund.inTransit", cents: 15_000 }]);
  });
  it("the server's column is laid over the notes; an older server gives none — not known", () => {
    expect(withRefundsOnWay([note(), note({ id: "n2" })], [{ id: "n1", refund_pending_cents: 12_000 }]).map((n) => n.refundPendingCents)).toEqual([12_000, undefined]);
    expect(withRefundsOnWay([note()], [])[0]).not.toHaveProperty("refundPendingCents");
  });
  it("the document and the message say it in the client's language; the sums add up as before", () => {
    const db = makeSeed();
    const co = companyForPortal(db, "Acme");
    const n = note({ refundPendingCents: 12_000 });
    for (const [lang, done, way] of [["ru", "Возвращено", "Возврат в пути"], ["en", "Refunded", "Refund on its way"], ["es", "Reembolsado", "Reembolso en camino"]] as const) {
      const text = creditNoteHtml(db, n, co, { lang }).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "|");
      expect(text).toMatch(new RegExp(`${done}\\|+\\$30\\.00`));
      expect(text).toMatch(new RegExp(`${way}\\|+\\$120\\.00`));
      const sms = creditNoteMessage(n, co, lang).text;
      expect(sms).toContain(`${done} $30.00`);
      // one sentence: the second part goes on in lower case
      expect(sms).toContain(`, ${way[0]!.toLowerCase()}${way.slice(1)} $120.00`);
    }
    expect(creditNoteMessage(note({ refundedCents: 0, refundPendingCents: 0 }), co, "ru").text).toContain("Возврат $0.00");
  });
  it("the client's page: the server's sum; junk or an older server — not known", () => {
    const page = (x: object) => fromServer({ status: "approved", lines: [], amount_cents: -20_000, tax_cents: 0, credit_note: { number: "CN-0001", amount_cents: 20_000, refunded_cents: 15_000, applied_cents: 0, remaining_cents: 5_000, ...x } })?.creditNote;
    expect(page({ refund_pending_cents: 12_000 })?.refundPendingCents).toBe(12_000);
    for (const bad of [undefined, null, "12000", 1.5, -1]) expect(page({ refund_pending_cents: bad })?.refundPendingCents).toBeUndefined();
  });
});

describe("unit:creditNoteWay5144 — what is left of the earlier notes (#5139)", () => {
  /** $1,000 paid in full; №1 −$300 → a note, $150 of it left; №2 −$100 → its own note of $100 */
  function world(status: "approved" | "sent" = "approved"): { db: DB; co: ChangeOrder } {
    const db = makeSeed();
    const job = db.jobs.find((j) => j.estimateId && j.customerId)!;
    const base = { jobId: job.id, lines: [], taxCents: 0 };
    const c1 = { ...base, id: "c1", seq: 1, number: "CO-0001", amountCents: -30_000, status: "approved", approvalMethod: "manual", approvedAt: "2026-12-01T18:00:00Z" } as ChangeOrder;
    const co = { ...base, id: "c2", seq: 2, number: "CO-0002", amountCents: -10_000, status, ...(status === "approved" ? { approvalMethod: "manual", approvedAt: "2026-12-02T18:00:00Z" } : {}) } as ChangeOrder;
    job.amountCents = status === "approved" ? 60_000 : 70_000;
    db.changeOrders = [c1, co];
    db.invoices = [{ id: "f", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0001", totalCents: 100_000, paidCents: 100_000, dueDate: "2026-11-20", sentAt: "2026-11-01T18:00:00Z", paidAt: "2026-11-02T18:00:00Z" } as Invoice];
    db.creditNotes = [note({ jobId: job.id, amountCents: 30_000, refundedCents: 15_000 }), ...(status === "approved" ? [note({ id: "n2", number: "CN-0002", jobId: job.id, changeOrderId: "c2", amountCents: 10_000, refundedCents: 0 })] : [])];
    db.creditApplications = [];
    return { db, co };
  }
  const t = tFor("ru");
  it("approved and waiting: $150.00 of №1 is said apart from №2's own $100.00", () => {
    for (const s of ["approved", "sent"] as const) {
      const { db, co } = world(s);
      expect(changeOrderJobTotal(db, co, t)!.pay).toMatchObject({ creditDueCents: 10_000, earlierDueCents: 15_000 });
    }
  });
  it("all of the earlier note is used — no such sum", () => {
    const { db, co } = world();
    db.creditNotes![0]!.refundedCents = 30_000;
    expect(changeOrderJobTotal(db, co, t)!.pay!.earlierDueCents).toBe(0);
    expect(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "ru" })).not.toContain("По прежним доп. работам");
  });
  it("a minus approved offline before this one: its note is on the way — the same sum as after the sync", () => {
    const { db, co } = world();
    db.creditNotes = [];
    expect(changeOrderJobTotal(db, co, t)!.pay).toMatchObject({ creditDueCents: 10_000, earlierDueCents: 30_000 });
  });
  it("«в следующий счёт» chosen for every earlier note — that is said, not «owed»; one still waits — owed", () => {
    const { db, co } = world();
    db.creditNotes![0]!.autoCredit = true;
    db.jobs.find((j) => j.id === co.jobId)!.amountCents = 60_000;
    const v = changeOrderJobTotal(db, co, t)!;
    expect(v.pay).toMatchObject({ earlierDueCents: 15_000, earlierNext: true });
    expect([earlierDueKey(v.pay!, "client"), earlierDueKey(v.pay!, "office")]).toEqual(["c5093.earlierNext.client", "c5093.earlierNext.office"]);
    expect(changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "ru" })).toContain("По прежним доп. работам будет зачтено в следующий счёт $150.00");
    db.creditNotes = [...db.creditNotes!, note({ id: "n0", jobId: co.jobId, changeOrderId: "c0", refundedCents: 0, amountCents: 1_000 })];
    expect(changeOrderJobTotal(db, co, t)!.pay).toMatchObject({ earlierDueCents: 16_000, earlierNext: false });
  });
  it("its own + the earlier ones = what the job says the client is owed", () => {
    const { db, co } = world();
    const pay = changeOrderJobTotal(db, co, t)!.pay!;
    expect(pay.creditDueCents + pay.earlierDueCents).toBe(owedByJob(db, db.jobs.find((j) => j.id === co.jobId)!).cents);
  });
  it("its own note is used up, the earlier one waits, something is left to pay — what becomes of the credit is still said", () => {
    const base = { paidCents: 0, creditCents: 0, leftCents: 20_000, creditDueCents: 0, earlierCredit: true, earlierDueCents: 15_000, earlierNext: false, next: false };
    const v = (x: object) => ({ rows: [], pending: false, way: null, pay: { ...base, ...x } });
    expect(creditThen(v({}))).toBe(true);
    expect(creditThen(v({ earlierNext: true }))).toBe(false);
    expect(creditThen(v({ leftCents: 0 }))).toBe(false);
  });
  it("the PDF says it in the client's language", () => {
    const { db, co } = world();
    const c = companyForPortal(db, "Acme");
    expect(changeOrderHtml(db, co, c, { lang: "ru" })).toContain("По прежним доп. работам вам причитается $150.00");
    expect(changeOrderHtml(db, co, c, { lang: "en" })).toContain("Credit due to you for earlier extra work $150.00");
    expect(changeOrderHtml(db, co, c, { lang: "es" })).toContain("Crédito a su favor por trabajos adicionales anteriores $150.00");
  });
  it("the client's page: the server's sum; an older server — no line (never the whole note as if it were owed)", () => {
    const raw = (x: object) => fromServer({
      status: "approved", number: "CO-0002", lines: [], amount_cents: -10_000, tax_cents: 0, approved_at: "2026-12-02T18:00:00Z",
      credit_note: { number: "CN-0002", amount_cents: 10_000, refunded_cents: 0, applied_cents: 0, remaining_cents: 10_000 },
      job_total: { this_seq: 2, contract_total_cents: 60_000, credit_notes_cents: 30_000,
        change_orders: [{ seq: 1, number: "CO-0001", cents: -30_000, approved_at: "2026-12-01T18:00:00Z" }, { seq: 2, number: "CO-0002", cents: -10_000, approved_at: "2026-12-02T18:00:00Z" }],
        invoices: [{ number: "INV-0001", kind: "final", total_cents: 100_000, paid_cents: 100_000, credited_cents: 0, pending_cents: 0, sent: true, paid_at: "2026-11-02T18:00:00Z" }], ...x },
    })!;
    const pay = (x: object) => portalJobTotal(raw(x), t)!.pay!;
    expect(pay({ credit_notes_left_cents: 15_000 })).toMatchObject({ creditDueCents: 10_000, earlierDueCents: 15_000, creditCents: -40_000, leftCents: 0 });
    expect(pay({ credit_notes_left_cents: 15_000, credit_notes_left_next: true })).toMatchObject({ earlierDueCents: 15_000, earlierNext: true });
    expect(pay({}).earlierDueCents).toBe(0);
    expect(pay({ credit_notes_left_cents: "junk" }).earlierDueCents).toBe(0);
    expect(pay({ credit_notes_left_cents: 99_000 }).earlierDueCents).toBe(30_000);
  });
});
