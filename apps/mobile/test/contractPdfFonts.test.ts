/**
 * unit:contractPdfFonts — #1324 (docs/specs/41): an estimate's PDF is a CA home-improvement contract — no text below
 * print.contract.minPt (10 pt), section headings at least headingPt (10 pt) bold; no right to cancel on the paper (#3358,
 * founder 02.12 — the contractor writes their own terms). The invoice, the receipt and
 * the purchase order keep their style's sizes. Test data.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { print, tokens, type PrintStyleName } from "@octo/design-tokens";
import { invoiceHtml, receiptHtml } from "../src/features/docPdf";
import { estimateHtml } from "../src/features/estimatePdf";
import { poHtml } from "../src/features/poPdf";
import { companyForPortal, fromRaw } from "../src/cloud/portal";
import { DEFAULT_SETTINGS } from "../src/features/estimateDoc";
import { makeSeed } from "../src/data/seed";
import type { EstimateDoc, PurchaseOrder } from "../src/data/types";
import { DOC_LANGS, tFor } from "../src/i18n/translate";

const STYLES: PrintStyleName[] = ["classic", "modern", "compact"];
/** every CSS rule of the page that sets a size in pt: [selector, pt] */
const ptRules = (html: string): [string, number][] =>
  [...(html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "").matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .flatMap(([, sel, body]) => [...body!.matchAll(/font-size:\s*([\d.]+)pt/g)].map((m) => [sel!.trim(), Number(m[1])] as [string, number]));

const doc = { options: [{ id: "o1", name: "Only", lines: [{ id: "l1", name: "Work", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 40000 }] }], settings: DEFAULT_SETTINGS } as unknown as EstimateDoc;
const estimate = (lang: string, signed: boolean) =>
  fromRaw({
    status: signed ? "approved" : "sent",
    doc,
    company: { name: "Co (test)" },
    doc_language: lang,
    approval: signed ? { option_id: "o1", signer_name: "Ana (test)", signed_at: "2026-11-13T12:00:00Z", selection: { addon_ids: [] } } : null,
  });

describe("unit:contractPdfFonts — the tokens (#1324)", () => {
  it("the contract floor is 10 / 10 / 12 pt, and the showcase lists it (tokens.print → «Печать»)", () => {
    expect(print.contract).toEqual({ minPt: 10, headingPt: 10, noticePt: 12 });
    expect((tokens as unknown as { print: typeof print }).print.contract).toEqual(print.contract);
  });
});

describe("unit:contractPdfFonts — the estimate's PDF is a contract (#1324)", () => {
  for (const style of STYLES)
    for (const lang of DOC_LANGS)
      for (const signed of [false, true])
        it(`${style} · ${lang} · ${signed ? "signed" : "unsigned"}: every pt size ≥ 10 (but the title h1, larger); no right to cancel (#3358), the signatures never split`, () => {
          const html = estimateHtml(estimate(lang, signed), { lang: lang as "en", style });
          const small = ptRules(html).filter(([sel, pt]) => sel !== "h1" && pt < print.contract.minPt);
          expect(small, `${style} ${lang}`).toEqual([]);
          // #4852 PR3 (DS §19.2б): the block headings 12 pt semibold — at least the contract's heading size, bold (600 — Inter's
          // embedded bold face; the document carries 400 and 600 only)
          expect(ptRules(html).find(([sel]) => sel === ".block h2")?.[1]).toBeGreaterThanOrEqual(print.contract.headingPt);
          expect(html).toMatch(/h1, h2 \{ margin: 0; font-weight: 600; \}/);
          // #3358 (founder 02.12: «про законы Калифорнии, отказы 3 дня… мы ничего не пишем»): no right to cancel on the paper
          expect(html).not.toContain('class="notice"');
          for (const l of ["en", "es", "ru"] as const) expect(html).not.toContain(({ en: "Right to cancel", es: "Derecho a cancelar", ru: "Право отказа" } as const)[l]);
          // the signatures — one block never split across pages; signed: «approved» stands before them
          expect(html).toMatch(/\.sigs \{[^}]*break-inside: avoid/);
          // the end never splits: notes, terms, the signatures and the record together
          expect(html).toMatch(/\.end \{[^}]*break-inside: avoid/);
          if (signed) expect(html.indexOf('<div class="state ok">')).toBeLessThan(html.indexOf('<div class="sigs">'));
        });
});

describe("unit:contractPdfFonts — other documents keep their style (#1324)", () => {
  const d = makeSeed();
  const company = companyForPortal(d, "Co (test)");
  const po: PurchaseOrder = {
    id: "o1", number: "PO-0042", supplierId: "sup-hd", jobId: "j1", status: "sent", revision: 1, fulfillment: "pickup", printPrices: false,
    createdAt: "2026-11-08T12:00:00Z", sentAt: "2026-11-08T12:00:00Z", supplierName: "Home Depot",
    lines: [{ id: "l1", position: 0, name: "Hanger (test)", qty: "2", unit: "box", receivedQty: "0", checkPack: false }],
  };
  for (const style of STYLES)
    it(`${style}: the purchase order — the style's own sizes, no contract notice (v7 in #4852 PR4)`, () => {
      const docs = [poHtml(d, po, company, { lang: "en", style })];
      for (const html of docs) {
        expect(ptRules(html).find(([sel]) => sel === "body")?.[1]).toBe(print.styles[style].fontPt.body);
        expect(ptRules(html).find(([sel]) => sel === ".mut")?.[1]).toBe(print.styles[style].fontPt.small);
        expect(html).not.toContain(".notice {");
        expect(html).not.toContain("h2 { font-weight: 700; }");
      }
    });
});

describe("unit:contractPdfFonts — the invoice and the receipt on the one v7 scale (#4852 PR2, DS §19.2б п.1)", () => {
  const d = makeSeed();
  const company = companyForPortal(d, "Co (test)");
  it("every style gives the same sizes: body 10.5, small 9, title 22, heading 12 — the style is gone, no contract notice", () => {
    for (const style of STYLES) {
      const docs = [invoiceHtml(d, d.invoices[0]!, company, { lang: "en", style }), ...(d.payments[0] ? [receiptHtml(d, d.payments[0], company, { lang: "en", style })] : [])];
      for (const html of docs) {
        expect(ptRules(html).find(([sel]) => sel === "body")?.[1]).toBe(print.doc.fontPt.body);
        expect(ptRules(html).find(([sel]) => sel === ".s")?.[1]).toBe(print.doc.fontPt.small);
        expect(ptRules(html).find(([sel]) => sel === ".doc h1")?.[1]).toBe(print.doc.fontPt.title);
        expect(ptRules(html).find(([sel]) => sel === ".block h2")?.[1]).toBe(print.doc.fontPt.heading);
        expect(html).not.toContain(".notice {");
      }
    }
  });
});
