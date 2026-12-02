/** unit:changeOrderPortal — the client's page of a change order (#3131 В3б-2b): the server's answer, the demo's page, no cost ever. */
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: vi.fn() } }));
import { DEMO_CO_PREFIX, fromServer, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import type { DB } from "../src/data/types";

const db = (over: { coStatus?: string; cancelled?: boolean; lang?: string } = {}) =>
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
        amountCents: 13500, taxCents: 0, status: over.coStatus ?? "sent",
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
});
