/** unit:changeOrderCreditNotePdf — #4319 PR-6: the change order and the credit note on the document's blocks; layout only — every sum is the same as before. */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { changeOrderHtml, creditNoteHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrder, CreditNote, DB } from "../src/data/types";

/** every money amount printed in the paper (the stylesheet left out), sorted */
const sums = (html: string) => (html.replace(/<style[\s\S]*?<\/style>/g, "").match(/[−+-]?\$[\d,]+\.\d\d/g) ?? []).sort();

function world(): { db: DB; co: ChangeOrder; cn: CreditNote } {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.customerId)!;
  db.customers = db.customers.map((x) => (x.id === job.customerId ? { ...x, name: "Rosa <Diaz> & Sons" } : x));
  const co: ChangeOrder = {
    id: "co1", jobId: job.id, seq: 2, number: "CO-0002",
    lines: [
      { id: "a", name: "Outlet install", quantity: "5", unitPriceCents: 9000, taxable: true },
      { id: "b", name: "Hidden labor", quantity: "1", unitPriceCents: 0, clientVisible: false },
      { id: "c", name: "Dimmer (not chosen)", quantity: "1", unitPriceCents: 4000, isOptional: true, selected: false },
    ],
    amountCents: 47250, taxCents: 2250, status: "approved", approvalMethod: "manual", approvedAt: "2026-12-02T20:00:00Z", reason: "Client asked for <more> outlets",
  };
  db.changeOrders = [co];
  const inv = { id: "i1", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0009", totalCents: 50_000, paidCents: 0, dueDate: "2026-12-30" } as DB["invoices"][number];
  db.invoices = [inv];
  const cn: CreditNote = {
    id: "cn1", number: "CN-0001", customerId: job.customerId!, jobId: job.id, changeOrderId: "co1", amountCents: 20000, taxCents: 1600,
    refundedCents: 5000, appliedCents: 3000, autoCredit: false, status: "open", createdAt: "2026-12-09T18:00:00Z",
  };
  db.creditNotes = [cn];
  db.creditApplications = [{ id: "a1", creditNoteId: "cn1", invoiceId: "i1", amountCents: 3000, createdAt: "2026-12-09T19:00:00Z" }];
  return { db, co, cn };
}

const CO_SUMS = ["$22.50", "$450.00", "$450.00", "$472.50", "$90.00"];
const CN_SUMS = ["$120.00", "$16.00", "$30.00", "$50.00", "−$200.00"];

describe("unit:changeOrderCreditNotePdf", () => {
  it("деньги: суммы доп. работ и кредит-ноты те же, что до перехода на блоки (en/ru/es)", () => {
    const { db, co, cn } = world();
    const c = companyForPortal(db, "Acme");
    for (const lang of ["en", "ru", "es"] as const) {
      expect(sums(changeOrderHtml(db, co, c, { lang }))).toEqual(CO_SUMS);
      expect(sums(creditNoteHtml(db, cn, c, { lang }))).toEqual(CN_SUMS);
    }
  });
  it("доп. работы на блоках: карточки, итоги — docTotals; видимые позиции, причина и «согласовано» на месте, текст экранируется", () => {
    const { db, co } = world();
    const h = changeOrderHtml(db, co, companyForPortal(db, "Acme"), { lang: "en" });
    expect(h).toContain(`class="cards"`);
    expect(h).toContain(`class="sums"`);
    expect(h).toContain("Outlet install");
    expect(h).not.toContain("Hidden labor");
    expect(h).not.toContain("Dimmer");
    expect(h).toContain("Client asked for &lt;more&gt; outlets");
    expect(h).toContain("Rosa &lt;Diaz&gt; &amp; Sons");
    expect(h).toContain(`class="ok"`);
  });
  it("кредит-нота на блоках: карточки, итоги — docTotals; возвращено, зачтено в счёт, остаток — на месте", () => {
    const { db, cn } = world();
    const c = companyForPortal(db, "Acme");
    const h = creditNoteHtml(db, cn, c, { lang: "en" });
    expect(h).toContain(`class="cards"`);
    expect(h).toContain(`class="sums"`);
    expect(h).toContain("INV-0009");
    expect(h).toContain("Refunded");
    expect(h).toContain("Rosa &lt;Diaz&gt; &amp; Sons");
    expect(creditNoteHtml(db, { ...cn, autoCredit: true }, c, { lang: "en" })).toContain("Will be applied to your next invoice");
  });
  it("язык клиента и многострочная причина: по-русски — «Подытог», «Налог»; перенос строки — <br>", () => {
    const { db, co } = world();
    const c = companyForPortal(db, "Acme");
    const ru = changeOrderHtml(db, { ...co, reason: "first\nsecond" }, c, { lang: "ru" });
    expect(ru).toContain("Подытог");
    expect(ru).toContain("Налог");
    expect(ru).toContain("first<br>second");
    expect(ru).toContain("Согласовано");
  });
});
