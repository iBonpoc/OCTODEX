/** unit:clientPayWords — T-08 (#885): nothing the client reads (the /p/ page, its payment panels, the PDF) says «test mode»
 *  or names Stripe: Stripe is off in 1.0, and the office's kitchen is not the client's business. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {}, Image: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { invoiceHtml, receiptHtml } from "../src/features/docPdf";
import { companyForPortal } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { DB, Invoice } from "../src/data/types";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const KITCHEN = /stripe|тестов|test (mode|payment)|de prueba/i;
/** every file that draws what the client sees and pays with */
const CLIENT_FILES = ["app/p/[token].tsx", "features/StripeCheckout.tsx", "features/SimulatedCheckout.tsx"];

describe("unit:clientPayWords", () => {
  it("the words of the client's page and its payment panels, en/es/ru", () => {
    const keys = new Set(CLIENT_FILES.flatMap((f) =>
      [...readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").matchAll(/\bt\("([\w.]+)"/g)].map((m) => m[1]!)));
    expect(keys.size).toBeGreaterThan(20);
    const bad = Object.entries({ en, es, ru }).flatMap(([lang, dict]) =>
      [...keys].filter((k) => KITCHEN.test((dict as Record<string, string>)[k] ?? "")).map((k) => `${lang} ${k}`));
    expect(bad).toEqual([]);
  });

  it("the invoice and the receipt PDF of a payment by the demo card say it is a demo, in the document's language", () => {
    const db = makeSeed();
    const job = db.jobs.find((j) => j.customerId)!;
    const inv: Invoice = { id: "i1", customerId: job.customerId!, jobId: job.id, kind: "final", number: "INV-0001", totalCents: 10_000, paidCents: 10_000, dueDate: "2026-12-15", sentAt: "2026-12-01T18:00:00.000Z" };
    db.invoices = [inv];
    db.payments = [{ id: "p1", invoiceId: "i1", customerId: job.customerId!, amountCents: 10_000, method: "card", reference: "stripe-simulated", at: "2026-12-05T18:00:00.000Z", receiptNumber: "RCP-0001" } as DB["payments"][number]];
    for (const lang of ["en", "es", "ru"] as const) {
      const co = companyForPortal(db, "Acme");
      for (const html of [invoiceHtml(db, inv, co, { lang, now: Date.parse("2026-12-10T20:00:00Z") }), receiptHtml(db, db.payments[0]!, co, { lang })]) {
        const text = html.replace(/<style[\s\S]*?<\/style>/g, "");
        expect(text).not.toMatch(KITCHEN);
        // the only mark of a demo on the paper: without it the receipt reads as a real one
        const d = { en, es, ru }[lang];
        expect(text).toContain(`${d["pay.card"]} · ${d["portal.demoPay"]}`);
      }
    }
  });
});
