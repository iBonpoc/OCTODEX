/**
 * Client documents in the CLIENT's language (CLAUDE.md rule 7; docs/specs/07-estimates.md §2.1, wave E1).
 * The app language is not an input of a document function at all — passing the app's translator is a type error —
 * so for every app language × client language the document depends only on the client language.
 * Also: one header for estimate / invoice / receipt, no costs, own text goes as typed, two signatures, file name.
 */
import { inkPaths } from "../src/features/signatureInk";
import { component, print } from "@octo/design-tokens";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import { canSignOnline, estimateFileName, estimateHtml } from "../src/features/estimatePdf";
import { docDay, esc, invoiceHtml, invoiceMessage, receiptHtml, receiptMessage } from "../src/features/docPdf";
import { estimateMessage } from "../src/features/sendEstimate";
import { portalFromEstimate } from "../src/cloud/portal";
import { translate, DOC_LANGS, type DocLang, type Lang } from "../src/i18n/translate";
import { makeSeed } from "../src/data/seed";
import { DEFAULT_SETTINGS, shownQty } from "../src/features/estimateDoc";
import type { DB, Estimate, EstimateDoc } from "../src/data/types";

const APP_LANGS: Lang[] = ["ru", "en", "es"];
const doc: EstimateDoc = {
  options: [
    {
      id: "o1",
      name: "Good",
      recommended: true,
      lines: [
        { id: "l1", group: "labor", name: "Ремонт крыльца по-русски", quantity: "2", unit: "hr", unitPriceCents: 12000, costCents: 4000 },
        { id: "l2", group: "material", name: "Board", quantity: "3", unit: "ea", unitPriceCents: 1550, costCents: 900 },
      ],
    },
  ],
  settings: { ...DEFAULT_SETTINGS, tax: { ...DEFAULT_SETTINGS.tax, rateBps: 0 }, deposit: { kind: "none" } },
  note: "Nota escrita a mano",
} as unknown as EstimateDoc;

function dbWith(lang?: DocLang): { db: DB; e: Estimate } {
  const db = makeSeed();
  const c = db.customers[0]!;
  db.customers = db.customers.map((x) =>
    x.id === c.id ? { ...x, name: "Rosa Diaz", people: [{ id: "m", name: "Rosa Diaz", role: "main", phones: [], emails: [], language: lang }] } : x,
  );
  db.company = db.company ? { ...db.company, docLanguage: "en" } : db.company;
  const e: Estimate = { id: "eX", customerId: c.id, propertyId: db.properties.find((p) => p.customerId === c.id)?.id ?? db.properties[0]!.id, title: "Porch", totalCents: 28650, status: "sent", sentAt: "2026-11-05T17:00:00Z", number: "EST-0042", doc };
  db.estimates = [...db.estimates, e];
  return { db, e };
}
/** words that only one language has (from the dictionaries themselves) */
const word = (lang: DocLang, key: Parameters<typeof translate>[1]) => translate(lang, key);

describe("estimate PDF: in the client's language for every app language", () => {
  for (const app of APP_LANGS)
    for (const client of DOC_LANGS)
      it(`app ${app} × client ${client}`, () => {
        const { db, e } = dbWith(client);
        const p = portalFromEstimate(db, e, "Acme");
        expect(p.lang).toBe(client);
        const html = estimateHtml(p, { lang: p.lang });
        expect(html).toContain(`lang="${client}"`);
        expect(html).toContain(word(client, "est.pdf.customer"));
        expect(html).toContain(word(client, "doc.totals"));
        for (const other of DOC_LANGS.filter((l) => l !== client && word(l, "doc.totals") !== word(client, "doc.totals")))
          expect(html, `no ${other} words`).not.toContain(`>${word(other, "doc.totals")}<`);
      });

  it("the app's translator cannot be passed: the type only takes the client's language", () => {
    const { db, e } = dbWith("en");
    const p = portalFromEstimate(db, e, "Acme");
    // type-level checks only (never called): tsc fails the build if these become allowed
    const never = () => {
      // @ts-expect-error — a document never takes the app's `t` (rule 7)
      estimateHtml(p, { t: (k: string) => k, lang: "en" });
      // @ts-expect-error — and never runs without the client's language
      estimateHtml(p, {});
    };
    expect(typeof never).toBe("function");
  });

  it("debt 1: the quantity shown is the one counted (numeric(14,4), half away from zero), in every client language", () => {
    expect([shownQty("1.23455"), shownQty("2.50"), shownQty(3), shownQty("0.00005"), shownQty("x")]).toEqual(["1.2346", "2.5", "3", "0.0001", "x"]);
    for (const lang of DOC_LANGS) {
      const { db, e } = dbWith(lang);
      const odd = { ...doc, options: [{ ...doc.options[0]!, lines: [{ ...doc.options[0]!.lines[0]!, quantity: "1.23455", unitPriceCents: 10000 }] }] } as EstimateDoc;
      const p = portalFromEstimate(db, { ...e, doc: odd }, "Acme");
      const html = estimateHtml(p, { lang: p.lang });
      expect(html).toContain(">1.2346 hr<");
      expect(html).not.toContain("1.23455");
      expect(html).toContain("$123.46");
    }
  });

  it("text the contractor typed goes as typed, in any client language", () => {
    for (const client of DOC_LANGS) {
      const { db, e } = dbWith(client);
      const html = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: client });
      expect(html).toContain("Ремонт крыльца по-русски");
      expect(html).toContain("Nota escrita a mano");
    }
  });

  it("no costs ever reach the client document", () => {
    const { db, e } = dbWith("en");
    const html = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(html).not.toContain("$40.00"); // costCents 4000
    expect(html).not.toContain("$9.00"); // costCents 900
    expect(html).not.toMatch(/cost/i);
  });

  it("US money and US numeric dates in every language", () => {
    for (const client of DOC_LANGS) {
      const { db, e } = dbWith(client);
      const html = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: client });
      expect(html).toContain("$240.00"); // 2 × $120.00
      expect(html).toContain(docDay("2026-11-05T17:00:00Z"));
    }
    expect(docDay("2026-11-05T17:00:00Z")).toBe("11/05/2026");
  });

  it("two signatures: the client's and the company's (empty until an employee signs, wave E2)", () => {
    const { db, e } = dbWith("es");
    const p = portalFromEstimate(db, e, "Acme");
    const html = estimateHtml(p, { lang: "es" });
    // #4852 PR3: the client's line and the company's line, each with its own date line to fill in by hand
    expect(html).toContain(translate("es", "doc.clientSig", { name: p.customer.name }));
    expect(html).toContain(translate("es", "doc.forCompany", { company: p.company.name }));
    expect((html.match(/<div class="sig">/g) ?? []).length).toBe(2);
    expect(html.split(`<div class="s">${word("es", "portal.date")}</div>`).length - 1).toBe(2);
  });

  it("signed by the client: the signature record names the signer and the time", () => {
    const { db, e } = dbWith("en");
    const signed = { ...e, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L10 10", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const html = estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en" });
    expect(html).toContain(word("en", "est.pdf.record"));
    expect(html).toContain("Rosa Diaz");
    expect(html).toContain("11/05/2026");
    expect(html).toContain("<path d=\"M0 0 L10 10\"");
  });

  it("a signature drawn on a wide field (1280: ~700 px) fits the PDF box 0 0 400 160 whole, scaled evenly (founder 07.11)", () => {
    const { db, e } = dbWith("en");
    // an old signature saved in the pixels of a 700-px field: before the fix the right part fell outside the PDF box
    const wide = "M20.0 80.0 L350.0 40.0 L690.0 120.0 ";
    const signed = { ...e, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: wide, at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const html = estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en" });
    const svg = html.match(/<svg viewBox="0 0 400 160"[^>]*>(.*?)<\/svg>/)![1]!;
    const ds = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]!);
    const nums = ds.join(" ").match(/-?\d+(\.\d+)?/g)!.map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.max(...xs)).toBeLessThanOrEqual(400);
    expect(Math.max(...ys)).toBeLessThanOrEqual(160);
    // the stored points are only scaled, evenly (one factor for both axes); the PDF draws them with the field's ink (#2215, founder
    // 02.12: «подпись в пдф должна выглядеть так же, рисуется рукой») — exactly the paths `inkPaths` gives the scaled path
    const k = 400 / 690;
    const scaled = wide.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round(Number(n) * k * 100) / 100));
    expect(ds).toEqual(inkPaths(scaled, component.signStroke).map((p) => p.d));
  });

  it("signed on site: the record says on whose device (security-check 05.11)", () => {
    const { db, e } = dbWith("en");
    const me = db.members.find((m) => m.id === db.me)!;
    const signed = { ...e, status: "awaiting_countersign" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L1 1", at: "2026-11-05T21:05:00Z", channel: "on_site" as const, totalCents: 28650, depositCents: 0, deviceUserId: me.id } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const html = estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en" });
    expect(html).toContain(translate("en", "est.pdf.onSiteDevice", { name: me.name }).replace("'", "&#39;"));
  });

  it("E2b-2: signed by both — the company's signature in the employee's own name, title, «for company», HIS, and in the record", () => {
    const { db, e } = dbWith("es");
    const signed: Estimate = {
      ...e, status: "approved",
      approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L1 1", at: "2026-11-05T21:05:00Z", channel: "portal", totalCents: 28650, depositCents: 0 },
      countersign: { userId: db.me, signerName: "Sam Lee", signerTitle: "Project manager", his: "HIS-77", signature: "M2 2 L9 9", at: "2026-11-06T16:00:00Z", method: "saved" },
    };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const html = estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "es" });
    expect(html).toContain("Sam Lee, Project manager");
    expect(html).toContain(translate("es", "doc.forCompany", { company: portalFromEstimate(db, signed, "Acme").company.name }));
    expect(html).toContain(translate("es", "est.pdf.his", { n: "HIS-77" }));
    expect(html).toContain("<path d=\"M2 2 L9 9\"");
    expect(html.split(`>${word("es", "portal.date")}:<`).length - 1).toBe(0);
    expect(html).toContain(`${word("es", "est.pdf.contractor")}: Sam Lee`);
  });

  it("E2b-2: «Valid until» while unsigned (a calendar day, not shifted), gone once the client signed; the client's phone and email", () => {
    const { db, e } = dbWith("en");
    db.customers = db.customers.map((c) => (c.id === e.customerId ? { ...c, phone: "(916) 555-0101", email: "rosa@example.com" } : c));
    const open = { ...e, validUntil: "2026-11-12" };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? open : x));
    const html = estimateHtml(portalFromEstimate(db, open, "Acme"), { lang: "en" });
    expect(html).toContain("Valid until <b>11/12/2026</b>");
    // #4852 PR3: the client — phone and email are links
    expect(html).toContain(`<a href="tel:+19165550101">(916) 555-0101</a>`);
    expect(html).toContain(`<a href="mailto:rosa@example.com">rosa@<wbr>example.com</a>`);
    const signed = { ...open, status: "awaiting_countersign" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    expect(estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en" })).not.toContain("Valid until");
  });

  it("E2b-2: dates and times on the company's clock (its time zone), whatever the device's", () => {
    expect(docDay("2026-11-06T03:30:00Z", "America/Los_Angeles")).toBe("11/05/2026");
    expect(docDay("2026-11-06T03:30:00Z", "America/New_York")).toBe("11/05/2026");
    expect(docDay("2026-11-06T06:30:00Z", "America/New_York")).toBe("11/06/2026");
    expect(docDay("2026-11-12")).toBe("11/12/2026");
    expect(docDay("2026-11-12", "Pacific/Kiritimati")).toBe("11/12/2026");
    expect(() => docDay("2026-11-06T03:30:00Z", "Not/AZone")).not.toThrow();
    const { db, e } = dbWith("en");
    db.company = { ...db.company!, timezone: "America/Los_Angeles" };
    const signed = { ...e, status: "awaiting_countersign" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0", at: "2026-11-06T03:30:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    expect(estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en" })).toContain("11/05/2026 7:30 PM");
  });

  it("unit prices can be hidden (company setting)", () => {
    const { db, e } = dbWith("en");
    const p = portalFromEstimate(db, e, "Acme");
    expect(estimateHtml(p, { lang: "en" })).toContain("$120.00");
    const hidden = estimateHtml(p, { lang: "en", showUnitPrices: false });
    expect(hidden).not.toContain("$120.00");
    expect(hidden).toContain("$240.00");
  });

  it("#4852 PR3 (DS §19.2б): one look — the old print styles no longer change the paper; the content is all there", () => {
    const { db, e } = dbWith("en");
    const p = portalFromEstimate(db, e, "Acme");
    const [a, b, c] = (["classic", "modern", "compact"] as const).map((style) => estimateHtml(p, { lang: "en", style }));
    expect(new Set([a, b, c]).size).toBe(1);
    for (const h of [a, b, c]) expect(h).toContain("Ремонт крыльца по-русски");
  });

  it("a brand colour that is not a plain hex colour never reaches the CSS", () => {
    const { db, e } = dbWith("en");
    const p = portalFromEstimate(db, e, "Acme");
    const html = estimateHtml({ ...p, company: { ...p.company, color: "red;}</style><script>x()</script>" } }, { lang: "en", style: "modern" });
    expect(html).not.toContain("<script>");
  });

  it("file name: number and the client's last name", () => {
    expect(estimateFileName({ number: "EST-0012", customer: { name: "John  Smith" } })).toBe("EST-0012 Smith");
    expect(estimateFileName({ number: undefined, customer: { name: "" } })).toBe("Estimate");
    expect(estimateFileName({ number: "EST/1", customer: { name: "A:B" } })).toBe("EST1 AB");
  });
});

describe("estimate PDF: sections for the client (РС-7b, §5)", () => {
  const sectioned = (title: string): EstimateDoc => ({
    ...doc,
    options: [
      {
        id: "o1", name: "Good", recommended: true,
        sections: [{ id: "R", title }, { id: "RM", kind: "material", parentId: "R" }],
        lines: [
          { id: "l1", group: "labor", name: "Install", quantity: "2", unit: "hr", unitPriceCents: 12000, sectionId: "R" },
          { id: "l2", group: "material", name: "Board", quantity: "3", unit: "ea", unitPriceCents: 1550, sectionId: "RM" },
          { id: "l3", group: "material", name: "Guards", quantity: "1", unit: "ea", unitPriceCents: 4000, sectionId: "RM", optional: true },
          { id: "l4", group: "service", name: "Haul away", quantity: "1", unit: "ea", unitPriceCents: 5000 },
        ],
      },
    ],
  }) as unknown as EstimateDoc;
  const htmlOf = (d: EstimateDoc, lang: DocLang = "en") => {
    const { db, e } = dbWith(lang);
    const e2: Estimate = { ...e, doc: d };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    return estimateHtml(portalFromEstimate(db, e2, "Acme"), { lang });
  };
  it("a section, its subsection (named from the dictionary), the subtotal and «Other items»", () => {
    const h = htmlOf(sectioned("Roof"));
    expect(h).toContain(">Roof<");
    expect(h).toContain(">Materials<");
    expect(h).toContain("Roof subtotal");
    expect(h).toContain(">Other items<");
    // $240.00 + $46.50 = $286.50 in Roof (the add-on is not in it); the haul away $50.00 is «Other items»
    expect(h).toContain("$286.50");
  });
  // the founder-side decision 12.11: the add-ons of the PDF
  const portal = (d: EstimateDoc, over: Partial<Estimate> = {}) => {
    const { db, e } = dbWith("en");
    const e2: Estimate = { ...e, doc: d, ...over };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    return portalFromEstimate(db, e2, "Acme");
  };
  it("PDF of an unsigned estimate (the company's own): every add-on is there, «— optional, not included + $40.00», and none is in the total", () => {
    const h = estimateHtml(portal(sectioned("Roof")), { lang: "en" });
    expect(h).toContain(`Guards <span class="s">· optional, not included</span>`);
    expect(h).toContain(`<tr class="out d1">`); // #4354: grey and still indented in its section
    expect(h).toContain(">+ $40.00<");
    expect(h).toContain("$286.50"); // Roof's subtotal without the add-on
    expect(h).toContain("$336.50"); // the total: $286.50 + $50.00 — no add-on
    expect(h).not.toContain("$376.50");
  });
  it("#4354: an add-on not taken inside a section keeps the section's indent — both marks, «opt» and «d1»", () => {
    const h = estimateHtml(portal(sectioned("Roof")), { lang: "en" });
    const guards = h.match(/<tr class="([^"]*)"><td>Guards <span class="s">· optional, not included/);
    expect(guards?.[1].split(" ").sort()).toEqual(["d1", "out"]);
    // a line of the section that is not an add-on keeps only the indent
    expect(h).toMatch(/<tr class="d1"><td>Board</);
  });
  it("#4354: the optional line is not in Total — the Total row says the sum without it", () => {
    const h = estimateHtml(portal(sectioned("Roof")), { lang: "en" });
    const total = h.match(/<dt class="g">Total<\/dt><dd class="g">([^<]+)</);
    expect(total?.[1]).toBe("$336.50");
  });
  it("ревью PR3: подпись подытога раздела переносится (не nowrap), число — справа", () => {
    const h = estimateHtml(portal(sectioned("Roof")), { lang: "en" });
    expect(h).toMatch(/<tr class="tot"><td colspan="3">Roof subtotal<\/td><td class="n">\$286\.50<\/td><\/tr>/);
  });
  it("PDF of the client's page repeats their choice: the chosen add-on is in the lines and the total, like on the page", () => {
    const h = estimateHtml(portal(sectioned("Roof")), { lang: "en", choice: { optionId: "o1", addonIds: ["l3"] } });
    expect(h).toContain("Guards");
    expect(h).not.toContain(">+ $40.00<");
    expect(h).toContain("$326.50"); // Roof now: $286.50 + $40.00
    expect(h).toContain("$376.50"); // the total
    // another choice (none): the add-on is an offer again
    const none = estimateHtml(portal(sectioned("Roof")), { lang: "en", choice: { optionId: "o1", addonIds: [] } });
    expect(none).toContain(">+ $40.00<");
    expect(none).toContain("$336.50");
  });
  it("PDF of a signed estimate: only the signed choice — the chosen add-on in, the others not shown", () => {
    const d = sectioned("Roof");
    const approval = { optionId: "o1", addonIds: [] as string[], signerName: "Ann", signature: "M0 0", at: "2026-11-06T10:00:00Z", channel: "portal" as const, totalCents: 33650, depositCents: 0 };
    const unchosen = estimateHtml(portal(d, { status: "approved", approval } as Partial<Estimate>), { lang: "en" });
    expect(unchosen).not.toContain("Guards");
    expect(unchosen).toContain("$336.50");
    const chosen = estimateHtml(portal(d, { status: "approved", approval: { ...approval, addonIds: ["l3"], totalCents: 37650 } } as Partial<Estimate>), { lang: "en" });
    expect(chosen).toContain("Guards");
    expect(chosen).toContain("$376.50");
  });
  it("the client's language: the dictionary's words follow it, the typed title stays as typed", () => {
    const h = htmlOf(sectioned("Roof"), "es");
    expect(h).toContain(">Materiales<");
    expect(h).toContain(">Otros conceptos<");
    expect(h).toContain(">Roof<");
    expect(h).toContain("Subtotal: Roof");
  });
  it("a section's title is escaped: markup in it never reaches the page as markup (stored XSS)", () => {
    const bad = `<img src=x onerror=alert(1)>"&'`;
    const h = htmlOf(sectioned(bad));
    expect(h).not.toContain("<img src=x");
    expect(h).not.toMatch(/<img[^>]*onerror/i);
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
    // the same in the subtotal line, which repeats the title
    expect(h.split("&lt;img src=x onerror=alert(1)&gt;").length - 1).toBeGreaterThanOrEqual(2);
  });
  it("with no sections nothing changes: the lines by kind", () => {
    const h = estimateHtml(portalFromEstimate(dbWith("en").db, dbWith("en").e, "Acme"), { lang: "en" });
    expect(h).toContain(">Labor<");
    expect(h).not.toContain("subtotal");
  });
});

describe("estimate PDF: the tax line of the editor (РС-7a, Р6)", () => {
  it("«Sales tax 8.875%» on the whole amount after the discount, once; the total agrees", () => {
    const { db, e } = dbWith("en");
    // $240.00 + $46.50 = $286.50; discount 10 % = $28.65 → $257.85; tax 8.875 % = $22.88 (22.8827…) → total $280.73
    const taxed: EstimateDoc = { ...doc, settings: { ...doc.settings, discount: { kind: "pct", value: "0.1" } as never, tax: { enabled: true, rateBps: 888, ratePpm: 88750, groups: { service: true, labor: true, material: true } } } };
    const e2: Estimate = { ...e, doc: taxed };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    const html = estimateHtml(portalFromEstimate(db, e2, "Acme"), { lang: "en" });
    expect(html).toMatch(/Sales tax 8\.875%/);
    expect(html).toContain("$22.88");
    expect(html).toContain("$280.73");
  });
  it("the tax off: no tax line", () => {
    const { db, e } = dbWith("en");
    const html = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(html).not.toMatch(/Sales tax/);
  });
});

describe("invoice and receipt: the same header, in the client's language", () => {
  for (const client of DOC_LANGS)
    it(`client ${client}`, () => {
      const db = makeSeed();
      const inv = db.invoices[0]!;
      const company = portalFromEstimate(db, { ...dbWith().e, customerId: inv.customerId }, "Acme").company;
      const ih = invoiceHtml(db, inv, company, { lang: client });
      expect(ih).toContain(`lang="${client}"`);
      expect(ih).toContain(word(client, "inv.title"));
      expect(ih).toContain('<header class="top">');
      const pay = db.payments[0];
      if (pay) {
        const rh = receiptHtml(db, pay, company, { lang: client });
        expect(rh).toContain(word(client, "rcpt.title"));
        expect(rh).toContain('<header class="top">');
      }
    });
});

describe("SMS and email text: in the client's language", () => {
  it.each(DOC_LANGS)("client %s", (client) => {
    const m = estimateMessage(client, { company: "Acme", name: "Rosa", totalCents: 28650, number: "EST-0042", link: "https://x/p/t", options: 2 });
    expect(m.text).toBe(translate(client, "ue.sendText", { company: "Acme", name: "Rosa", total: "$286.50", link: "https://x/p/t" }));
    expect(m.subject).toBe(translate(client, "ue.sendSubject", { number: "EST-0042", company: "Acme" }));
  });
  it.each(DOC_LANGS)("client %s, one option: nothing to choose (#5146)", (client) => {
    const m = estimateMessage(client, { company: "Acme", name: "Rosa", totalCents: 28650, link: "https://x/p/t", options: 1 });
    expect(m.text).toBe(translate(client, "est5146.sendTextOne", { company: "Acme", name: "Rosa", total: "$286.50", link: "https://x/p/t" }));
    expect(m.text).not.toMatch(/choose an option|выберите вариант|elija una opción/);
    expect(m.text).toContain("https://x/p/t");
  });
});

describe("invoice and receipt SMS / email: in the client's language for every app language", () => {
  for (const app of APP_LANGS)
    for (const client of DOC_LANGS)
      it(`app ${app} × client ${client}`, () => {
        const db = makeSeed();
        const inv = db.invoices[0]!;
        const company = portalFromEstimate(db, { ...dbWith().e, customerId: inv.customerId }, "Acme").company;
        const im = invoiceMessage(db, inv, company, client);
        expect(im.subject).toBe(`${translate(client, "inv.title")} ${inv.number ?? ""}`.trim());
        expect(im.text).toContain(company.name);
        expect(im.text.startsWith(translate(client, "inv.sendText", { company: company.name, number: inv.number ?? "", amount: "", date: "", how: "" }).slice(0, 6))).toBe(true);
        const pay = db.payments[0];
        if (pay) {
          const rm = receiptMessage(pay, company, client);
          expect(rm.subject).toBe(`${translate(client, "rcpt.title")} ${pay.receiptNumber ?? ""}`.trim());
          expect(rm.text).toBe(translate(client, "rcpt.sendText", { company: company.name, amount: rm.text.match(/\$[\d,.]+/)![0], number: pay.receiptNumber ?? "", date: docDay(pay.at) }));
        }
      });
});

describe("invoice of a cancelled job (wave 3a, findJob)", () => {
  it("keeps the address and the contract line: the job lives in cancelledJobs, not in jobs", () => {
    const db = makeSeed();
    const inv = db.invoices.find((i) => i.kind !== "deposit" && db.jobs.some((j) => j.id === i.jobId))!;
    const job = db.jobs.find((j) => j.id === inv.jobId)!;
    const prop = db.properties.find((p) => p.id === job.propertyId)!;
    const d = { ...db, jobs: db.jobs.filter((j) => j.id !== job.id), cancelledJobs: [job] };
    const company = portalFromEstimate(d, { ...dbWith().e, customerId: inv.customerId }, "Acme").company;
    const ih = invoiceHtml(d, inv, company, { lang: "en" });
    expect(ih).toContain(esc(prop.address));
    expect(ih).toContain(esc(job.title));
  });
});

describe("#1219: a rate with three decimals on the client's document", () => {
  it("8.875 % shows as «8.875%», the tax is $88.75 on $1000.00 (8.88 % would be $88.80)", () => {
    const { db, e } = dbWith("en");
    const ny = {
      ...doc,
      options: [{ id: "o1", name: "Good", recommended: true, lines: [{ id: "l1", group: "labor", name: "Install", quantity: "1", unit: "ea", unitPriceCents: 100000 }] }],
      settings: { ...doc.settings, tax: { enabled: true, rateBps: 888, ratePpm: 88750, groups: { service: true, labor: true, material: true } } },
    } as unknown as EstimateDoc;
    const p = portalFromEstimate({ ...db, estimates: db.estimates.map((x) => (x.id === e.id ? { ...x, doc: ny } : x)) }, { ...e, doc: ny }, "Acme");
    const html = estimateHtml(p, { lang: p.lang });
    expect(html).toContain("8.875%");
    expect(html).toContain("$88.75");
    expect(html).not.toContain("8.88%");
  });
});

describe("#4319 PR-3: the estimate on the document blocks", () => {
  const taxed = (groups: { service: boolean; labor: boolean; material: boolean }) => {
    const { db, e } = dbWith("en");
    const d = {
      ...doc,
      options: [
        {
          id: "o1", name: "Good", recommended: true,
          lines: [
            { id: "l1", group: "labor", name: "Install", quantity: "1", unit: "ea", unitPriceCents: 60000 },
            { id: "l2", group: "material", name: "Bracket", quantity: "12", unit: "ea", unitPriceCents: 1213 },
            { id: "l3", group: "material", name: "Bulb", quantity: "1", unit: "ea", unitPriceCents: 728 },
          ],
        },
      ],
      settings: { ...doc.settings, tax: { enabled: true, rateBps: 950, ratePpm: 95000, groups } },
    } as unknown as EstimateDoc;
    const e2 = { ...e, doc: d };
    return estimateHtml(portalFromEstimate({ ...db, estimates: db.estimates.map((x) => (x.id === e.id ? e2 : x)) }, e2, "Acme"), { lang: "en" });
  };
  it("a tax on materials only names them and its base — «Sales tax 9.5% on materials ($152.84)»", () => {
    // 12 × $12.13 + $7.28 = $152.84; 9.5 % of it = $14.52
    const h = taxed({ service: false, labor: false, material: true });
    expect(h).toContain(">Sales tax 9.5% on materials ($152.84)<");
    expect(h).toContain("$14.52");
  });
  it("two groups — «on labor and materials»; every group — the plain «Sales tax 9.5%»", () => {
    expect(taxed({ service: false, labor: true, material: true })).toContain(">Sales tax 9.5% on labor and materials ($752.84)<");
    const all = taxed({ service: true, labor: true, material: true });
    expect(all).toContain(">Sales tax 9.5%<");
    expect(all).not.toContain("% on ");
  });
  it("cards «Client / Service address / Job», the table head «Item», no «Right to cancel» (#3358) in any language", () => {
    for (const lang of DOC_LANGS) {
      const { db, e } = dbWith(lang);
      const h = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang });
      // #4852 PR3: «Prepared for» and «Job» — two titled columns
      expect(h).toContain(`<section class="block two"><div><h2>${esc(word(lang, "doc.preparedFor"))}</h2>`);
      expect(h).toContain(`<h2>${esc(word(lang, "doc.job"))}</h2>`);
      expect(h).toContain(`>${esc(word(lang, "est.pdf.item"))}<`);
      expect(h).not.toContain(({ en: "Right to cancel", es: "Derecho a cancelar", ru: "Право отказа" } as const)[lang as "en" | "es" | "ru"]);
      expect(h).not.toContain(`class="notice"`);
      expect(h).toContain(`<div class="sigs">`);
    }
  });
  it("a contract in every style: no font size below 10 pt", () => {
    const { db, e } = dbWith("en");
    for (const style of ["classic", "modern", "compact"] as const) {
      const h = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en", style });
      const sizes = [...h.matchAll(/font-size:\s*([\d.]+)pt/g)].map((m) => Number(m[1]));
      expect(sizes.length).toBeGreaterThan(0);
      expect(Math.min(...sizes), style).toBeGreaterThanOrEqual(10);
    }
  });
  it("the deposit says when it is due", () => {
    const { db, e } = dbWith("en");
    const d = { ...doc, settings: { ...doc.settings, deposit: { kind: "pct", bps: 1000 } } } as unknown as EstimateDoc;
    const e2 = { ...e, doc: d };
    const h = estimateHtml(portalFromEstimate({ ...db, estimates: db.estimates.map((x) => (x.id === e.id ? e2 : x)) }, e2, "Acme"), { lang: "en" });
    // v7: the deposit and when it is due — in the key block
    expect(h).toContain("Deposit due on signing <b>$28.65</b>");
  });
  it("#4354: the deposit is a sum of its own under Total — 10% of Total, and Total does not grow by it", () => {
    const { db, e } = dbWith("en");
    const d = { ...doc, settings: { ...doc.settings, deposit: { kind: "pct", bps: 1000 } } } as unknown as EstimateDoc;
    const e2 = { ...e, doc: d };
    const h = estimateHtml(portalFromEstimate({ ...db, estimates: db.estimates.map((x) => (x.id === e.id ? e2 : x)) }, e2, "Acme"), { lang: "en" });
    const cents = (s: string) => Math.round(Number(s.replace(/[$,]/g, "")) * 100);
    const total = cents(h.match(/<dt class="g">Total<\/dt><dd class="g">([^<]+)</)![1]);
    const dep = cents(h.match(/Deposit due on signing <b>([^<]+)</)![1]);
    expect(dep).toBe(Math.round(total / 10));
    // the same estimate without a deposit has the same Total: the deposit is a part of it, not added to it
    const plain = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(cents(plain.match(/<dt class="g">Total<\/dt><dd class="g">([^<]+)</)![1])).toBe(total);
    // v7: the deposit is in the key block only — no row of its own in the totals
    expect(h).not.toContain("<dt>Deposit due on signing");
  });
  it("#4354: the shared paper style — a heading never stays alone at a page's foot; the signature line is one height, signed or not", () => {
    const { db, e } = dbWith("en");
    const blank = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(blank).toMatch(/h2 \{[^}]*break-after: avoid;[^}]*page-break-after: avoid;/);
    const lineCss = (h: string) => h.match(/\.sig \.ln \{[^}]*\}/)?.[0];
    expect(lineCss(blank)).toMatch(new RegExp(`height: ${print.doc.sigLineMm}mm`));
    const signed = { ...e, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L10 10", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    const h2 = estimateHtml(portalFromEstimate({ ...db, estimates: db.estimates.map((x) => (x.id === e.id ? signed : x)) }, signed, "Acme"), { lang: "en" });
    expect(lineCss(h2)).toBe(lineCss(blank));
  });
});

describe("#4852 PR3 (DS §19.2б): the estimate, v7", () => {
  const SIGN = "https://example.test/p/E8R1Q";
  const withDeposit = () => {
    const { db, e } = dbWith("en");
    const d = { ...doc, settings: { ...doc.settings, deposit: { kind: "pct", bps: 1000 } } } as unknown as EstimateDoc;
    const e2 = { ...e, doc: d, validUntil: "2027-01-18" };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    return { db, e: e2 };
  };
  it("the key block: the total, «Valid until» and the deposit on one line, «Review and sign online: …» a text link — no button", () => {
    const { db, e } = withDeposit();
    const h = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en", signUrl: SIGN });
    const key = h.slice(h.indexOf(`<section class="key">`), h.indexOf("</section>", h.indexOf(`<section class="key">`)));
    expect(key).toContain("Estimate total");
    expect(key).toContain(`<div class="fig">$286.50</div>`);
    expect(key).toContain(`<div class="due">Valid until <b>01/18/2027</b> &nbsp;·&nbsp; Deposit due on signing <b>$28.65</b></div>`);
    expect(key).toContain(`<div class="go">Review and sign online: <a href="${SIGN}">example.test/p/E8R1Q</a> &nbsp;·&nbsp; or sign on the last page</div>`);
    expect(h).not.toMatch(/<button|role="button"/);
    // no link given (a draft) — no line
    expect(estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" })).not.toContain("Review and sign online");
  });
  it("signed: «Signed {date} by {name}» with the mark, no link and no «Valid until»; the record and the signatures stay together at the end", () => {
    const { db, e } = withDeposit();
    const signed = { ...e, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L10 10", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 2865 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const h = estimateHtml(portalFromEstimate(db, signed, "Acme"), { lang: "en", signUrl: SIGN });
    expect(h).toContain(`<div class="state ok">`);
    expect(h).toContain("Signed 11/05/2026 by Rosa Diaz");
    expect(h).not.toContain("Review and sign online");
    expect(h).not.toContain("Valid until");
    const end = h.indexOf(`<div class="end">`);
    expect(end).toBeGreaterThan(0);
    expect(h.indexOf(`<div class="sigs">`)).toBeGreaterThan(end);
    expect(h.indexOf("<h2>Signature record</h2>")).toBeGreaterThan(h.indexOf(`<div class="sigs">`));
  });
  it("an estimate is a contract (#1324): the small text 10 pt, not the invoice's 9; «By signing below, you accept this estimate for $X.»", () => {
    const { db, e } = dbWith("en");
    const h = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(h).toMatch(/\.s \{ font-size: 10pt;/);
    expect(h).toContain("By signing below, you accept this estimate for <b>$286.50</b>.");
  });
  it("several options, none chosen: «N options to choose from» and the range of their totals; each option its own block", () => {
    const { db, e } = dbWith("en");
    const two = { ...doc, options: [doc.options[0]!, { ...doc.options[0]!, id: "o2", name: "Better", recommended: false, lines: [{ ...doc.options[0]!.lines[0]!, id: "x1", quantity: "4" }] }] } as unknown as EstimateDoc;
    const e2 = { ...e, doc: two };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    const h = estimateHtml(portalFromEstimate(db, e2, "Acme"), { lang: "en" });
    expect(h).toContain("2 options to choose from");
    expect(h).toContain(`<div class="fig">$286.50 – $480.00</div>`);
    expect(h).toContain("<h2>Good · Recommended</h2>");
    expect(h).toContain("<h2>Better</h2>");
  });
  it("ревью PR3: «Totals» своим блоком; Subtotal — только когда между ним и Total есть скидка или налог", () => {
    const { db, e } = dbWith("en");
    const h = estimateHtml(portalFromEstimate(db, e, "Acme"), { lang: "en" });
    expect(h).toContain(`<section class="block"><div class="sums"><div><h2>Totals</h2></div>`);
    expect(h).not.toContain("<dt>Subtotal</dt>");
    const taxed = { ...doc, settings: { ...doc.settings, tax: { enabled: true, rateBps: 950, ratePpm: 95000, groups: { service: true, labor: true, material: true } } } } as unknown as EstimateDoc;
    const e2 = { ...e, doc: taxed };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    expect(estimateHtml(portalFromEstimate(db, e2, "Acme"), { lang: "en" })).toContain("<dt>Subtotal</dt>");
  });
  it("ревью PR3: несколько вариантов — на бумаге клиент отмечает вариант: строка на каждый с суммой и квадратом", () => {
    const { db, e } = dbWith("en");
    const two = { ...doc, options: [doc.options[0]!, { ...doc.options[0]!, id: "o2", name: "Better", recommended: false, lines: [{ ...doc.options[0]!.lines[0]!, id: "x1", quantity: "4" }] }] } as unknown as EstimateDoc;
    const e2 = { ...e, doc: two };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? e2 : x));
    const h = estimateHtml(portalFromEstimate(db, e2, "Acme"), { lang: "en" });
    expect(h).toContain("Tick the option you accept and sign below:");
    expect(h).toContain(`<div class="pick"><span class="box"></span>Good — <b>$286.50</b></div>`);
    expect(h).toContain(`<div class="pick"><span class="box"></span>Better — <b>$480.00</b></div>`);
    expect(h).not.toContain("or sign on the last page");
  });
  it("ревью PR3: компания подписала без рисунка — её имя в строке подписи; «For {company}» с большой буквы", () => {
    const { db, e } = dbWith("en");
    const signed = { ...e, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L10 10", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 0 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const p = { ...portalFromEstimate(db, signed, "Acme"), countersign: { signerName: "Sam Lee", signedAt: "2026-11-06T18:00:00Z" } };
    const h = estimateHtml(p, { lang: "en" });
    expect(h).toContain(`<div class="ln"><span class="b">Sam Lee</span></div>`);
    expect(h).toContain(`For ${p.company.name}`);
  });
  it("ревью PR3: задаток — одно число движка; внесён — значок и слово «Deposit paid»", () => {
    const { db, e } = dbWith("en");
    const d = { ...doc, settings: { ...doc.settings, deposit: { kind: "pct", bps: 1000 } } } as unknown as EstimateDoc;
    const signed = { ...e, doc: d, status: "approved" as const, approval: { optionId: "o1", addonIds: [], signerName: "Rosa Diaz", signature: "M0 0 L10 10", at: "2026-11-05T21:05:00Z", channel: "portal" as const, totalCents: 28650, depositCents: 99999 } };
    db.estimates = db.estimates.map((x) => (x.id === e.id ? signed : x));
    const p = portalFromEstimate(db, signed, "Acme");
    const h = estimateHtml({ ...p, depositPaid: false }, { lang: "en" });
    expect(h).toContain("Deposit due on signing <b>$28.65</b>");
    expect(h).not.toContain("$999.99");
    expect(estimateHtml({ ...p, depositPaid: true }, { lang: "en" })).toMatch(/<div class="state ok">[^<]*<svg[\s\S]*?<\/svg>Deposit paid<\/div>/);
  });
  it("ревью PR3: «Review and sign online» — только отправленной или просмотренной и не просроченной", () => {
    expect(canSignOnline({ status: "sent" }, "2026-12-20")).toBe(true);
    expect(canSignOnline({ status: "viewed", validUntil: "2026-12-20" }, "2026-12-20")).toBe(true);
    expect(canSignOnline({ status: "viewed", validUntil: "2026-12-19" }, "2026-12-20")).toBe(false);
    for (const status of ["draft", "declined", "expired", "approved", "awaiting_countersign"]) expect(canSignOnline({ status }, "2026-12-20")).toBe(false);
  });
});
