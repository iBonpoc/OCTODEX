/** unit:changeOrderPortal — the client's page of a change order (#3131 В3б-2b): the server's answer, the demo's page, no cost ever. */
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: vi.fn() } }));
import { DEMO_CO_PREFIX, fromServer, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { changeOrderPortalFail } from "../src/features/changeOrder/changeOrderPortalFail";
import type { DB } from "../src/data/types";

const db = (over: { coStatus?: string; cancelled?: boolean; lang?: string; how?: string; signedVia?: string } = {}) =>
  ({
    company: { name: "Acme Gutters", phone: "(555) 010-0000" },
    jobs: [{ id: "j", title: "Gutters, 12 Oak St", customerId: "c", estimateId: "e", status: "scheduled", ...(over.cancelled ? { cancelledAt: "2026-12-01T00:00:00Z" } : {}) }],
    estimates: [{ id: "e", number: "EST-0012" }],
    customers: [{ id: "c", name: "Linda", people: [{ id: "p", name: "Linda", primary: true, language: over.lang ?? "es" }] }],
    leads: [],
    changeOrders: [
      {
        id: "co1", jobId: "j", seq: 2, number: "CO-0002", reason: "Rotten fascia",
        lines: [{ id: "l", name: "Fascia board", quantity: "3", unitPriceCents: 4500, unitCostCents: 2000, taxable: true }],
        amountCents: 13500, taxCents: 0, status: over.coStatus ?? "sent", ...(over.how ? { approvalMethod: over.how } : {}), ...(over.signedVia ? { signed: true, signedVia: over.signedVia } : {}),
      },
    ],
  }) as unknown as DB;

describe("unit:changeOrderPortal", () => {
  it("демо: ссылка demo-<id> открывает доп. работы — строки, итог, смета, работа, язык клиента; себестоимости нет", () => {
    const p = localChangeOrderPortal(db(), `${DEMO_CO_PREFIX}co1`, "X", true)!;
    expect(p).toMatchObject({ source: "local", id: "co1", status: "sent", number: "CO-0002", seq: 2, reason: "Rotten fascia", amountCents: 13500, estimateNumber: "EST-0012", jobTitle: "Gutters, 12 Oak St", lang: "es", company: { name: "Acme Gutters" } });
    expect(p.lines).toEqual([{ id: "l", name: "Fascia board", quantity: "3", unitPriceCents: 4500 }]);
    expect(JSON.stringify(p)).not.toMatch(/Cost|2000/);
  });
  it("демо: черновик (ссылки ещё нет) и отменённая работа — ссылка не действует; чужой токен и облако — не страница телефона", () => {
    expect(localChangeOrderPortal(db({ coStatus: "draft" }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ status: "revoked", lines: [], amountCents: 0 });
    expect(localChangeOrderPortal(db({ cancelled: true }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ status: "revoked", lines: [] });
    expect(localChangeOrderPortal(db(), `${DEMO_CO_PREFIX}nope`, "X", true)).toBeNull();
    expect(localChangeOrderPortal(db(), "co1", "X", true)).toBeNull();
    // a company in the cloud: never the phone's page — the server answers by its own link (security-check S1)
    expect(localChangeOrderPortal(db(), `${DEMO_CO_PREFIX}co1`, "X", false)).toBeNull();
  });
  it("ответ сервера → страница; неизвестный статус читается как недействующая ссылка; пустой ответ — не доп. работы", () => {
    const p = fromServer({
      status: "approved", number: "CO-0002", lines: [{ id: "l", name: "Fascia board", quantity: 3, unit: "ea", unitPriceCents: 4500 }],
      amount_cents: 13500, tax_cents: 0, estimate_number: "EST-0012", job_title: "Gutters", doc_language: "ru", approved_at: "2026-12-02T20:00:00Z",
      company: { name: "Acme", phone: "555" },
    })!;
    expect(p).toMatchObject({ source: "cloud", status: "approved", lang: "ru", amountCents: 13500, approvedAt: "2026-12-02T20:00:00Z", company: { name: "Acme", phone: "555" } });
    expect(p.lines[0]).toEqual({ id: "l", name: "Fascia board", description: undefined, quantity: "3", unit: "ea", unitPriceCents: 4500 });
    expect(fromServer({ status: "whatever" })!.status).toBe("revoked");
    expect(fromServer({ status: "closed", doc_language: "xx" })).toMatchObject({ status: "closed", lang: "en", lines: [] });
    expect(fromServer(null)).toBeNull();
  });
  it("одобрено: устно — «согласовано», подписи нет (клиент может подписать); на месте или по ссылке — подписано (#3797)", () => {
    expect(localChangeOrderPortal(db({ coStatus: "approved", how: "manual" }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ status: "approved", approvalMethod: "verbal", signed: false });
    expect(localChangeOrderPortal(db({ coStatus: "approved", how: "on_site" }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ approvalMethod: "on_site", signed: true });
    expect(localChangeOrderPortal(db({ coStatus: "approved", how: "portal" }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ approvalMethod: "portal", signed: true });
    // #3828: «yes» by the client's word, then signed (on the demo's page) — still «verbal», signed: as the server's T583b
    expect(localChangeOrderPortal(db({ coStatus: "approved", how: "manual", signedVia: "portal" }), `${DEMO_CO_PREFIX}co1`, "X", true)).toMatchObject({ approvalMethod: "verbal", signed: true });
    expect(fromServer({ status: "approved", approval_method: "verbal", signed: false })).toMatchObject({ approvalMethod: "verbal", signed: false });
    // the server's own word (#3802): «manual»
    expect(fromServer({ status: "approved", approval_method: "manual", signed: false })).toMatchObject({ approvalMethod: "verbal", signed: false });
    // an older server (no keys): neither said — the page says a neutral «agreed», never «signed»
    expect(fromServer({ status: "approved" })).toMatchObject({ approvalMethod: undefined, signed: undefined });
    expect(fromServer({ status: "approved", approval_method: "bogus", signed: "yes" })).toMatchObject({ approvalMethod: undefined, signed: undefined });
  });
  it("отказы сервера — словами клиента: сотрудник по ссылке, ссылка/работа закрыта, сумма изменилась, нет сети, прочее", () => {
    const t = (k: string) => k;
    expect(changeOrderPortalFail(t as never, new Error("change order: the client signs on the link"))).toBe("portalPreview.sign");
    expect(changeOrderPortalFail(t as never, new Error("change order: the link is not valid"))).toBe("est.portal.invalid");
    expect(changeOrderPortalFail(t as never, new Error("change order: the job is closed"))).toBe("est.portal.invalid");
    expect(changeOrderPortalFail(t as never, new Error("change order: it is approved"))).toBe("est.portal.invalid");
    expect(changeOrderPortalFail(t as never, new Error("change order: the client saw another amount"))).toBe("chg.p.changed");
    expect(changeOrderPortalFail(t as never, new Error("change order: changed meanwhile"))).toBe("chg.p.changed");
    expect(changeOrderPortalFail(t as never, new TypeError("Failed to fetch"))).toBe("portal.offline");
    expect(changeOrderPortalFail(t as never, new Error("boom"))).toBe("portal.failed");
  });
  it("#3820. демо: название, единица и причина — очищены, как на странице сервера (#3810); единица строки — на странице", () => {
    const d = db();
    (d.changeOrders![0] as unknown as { reason: string }).reason = "Rotten\u202Efascia";
    (d.changeOrders![0].lines[0] as unknown as { name: string; unit: string }).name = "Fascia\u200Bboard";
    (d.changeOrders![0].lines[0] as unknown as { unit: string }).unit = "ft\u202E";
    const p = localChangeOrderPortal(d, `${DEMO_CO_PREFIX}co1`, "X", true)!;
    expect(JSON.stringify(p)).not.toMatch(/\\u202e|\\u200b|[\u202e\u200b]/i);
    expect(p.reason).toBe("Rotten fascia");
    expect(p.lines[0]).toMatchObject({ name: "Fascia board", unit: "ft" });
  });
});

describe("unit:changeOrderPortal — #3866 the new invoice on the page", () => {
  const tok = "a".repeat(32);
  it("сервер: счёт доп. работ — название, сумма, срок, ссылка на оплату; мусорный токен и мусорный счёт не берутся", () => {
    const base = { status: "approved", lines: [], amount_cents: 45000, tax_cents: 0, doc_language: "en", company: { name: "Acme" } };
    expect(fromServer({ ...base, invoice: { title: "Extra work #1 to estimate EST-0012", total_cents: 45000, due_date: "2026-12-24", paid: false, pay_token: tok } })!.invoice)
      .toEqual({ title: "Extra work #1 to estimate EST-0012", totalCents: 45000, dueDate: "2026-12-24", paid: false, payToken: tok });
    expect(fromServer({ ...base, invoice: { title: "X", total_cents: 100, paid: false, pay_token: "../evil" } })!.invoice).toEqual({ title: "X", totalCents: 100, paid: false });
    expect(fromServer({ ...base, invoice: { total_cents: 100 } })!.invoice).toBeUndefined();
    expect(fromServer({ ...base, invoice: null })!.invoice).toBeUndefined();
  });
  it("демо: одобренные доп. работы со своим счётом — счёт и ссылка сметы; оплаченный — без ссылки; рост итогового — не «свой» счёт", () => {
    const d = (paid: number, kind = "progress") => {
      const x = db({ coStatus: "approved", how: "manual" }) as unknown as Record<string, unknown>;
      (x.estimates as Record<string, unknown>[])[0]!.token = tok;
      (x.changeOrders as Record<string, unknown>[])[0]!.billedInvoiceId = "i9";
      x.invoices = [{ id: "i9", jobId: "j", kind, title: "Trabajo adicional n.º 2 del presupuesto EST-0012", totalCents: 13500, paidCents: paid, dueDate: "2026-12-24" }];
      return x as unknown as DB;
    };
    expect(localChangeOrderPortal(d(0), `${DEMO_CO_PREFIX}co1`, "Acme", true)!.invoice).toEqual({ title: "Trabajo adicional n.º 2 del presupuesto EST-0012", totalCents: 13500, dueDate: "2026-12-24", paid: false, payToken: tok });
    const paid = localChangeOrderPortal(d(13500), `${DEMO_CO_PREFIX}co1`, "Acme", true)!.invoice!;
    expect(paid.paid).toBe(true);
    expect(paid).not.toHaveProperty("payToken");
    expect(localChangeOrderPortal(d(0, "final"), `${DEMO_CO_PREFIX}co1`, "Acme", true)!.invoice).toBeUndefined();
  });
});
