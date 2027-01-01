/**
 * #5146 (founder 23.12): the bottom of every estimate line — the profit and its share of the price (#5516). The words, the supplier's tax in a cost from the
 * catalog, who sees them; the client's documents know none of it.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));

import type { CustomLine } from "@octo/estimating-engine";
import { portalFromEstimate } from "../src/cloud/portal";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import { bottomFacts, profitFacts, profitWords } from "../src/features/estimate/lineProfitWords";
import { docMoney, rowQtyLine, rowSum } from "../src/features/estimate/rowLine";
import { DEFAULT_SETTINGS, linesFromCatalog, noPriceMark } from "../src/features/estimateDoc";
import { estimateHtml } from "../src/features/estimatePdf";
import { rowFigures } from "../src/features/estimateRows";
import { translate, type Lang } from "../src/i18n/translate";

const line = (x: Partial<CustomLine> = {}): CustomLine => ({ id: "l1", group: "material", name: "Guard", quantity: "1", unit: "ea", unitPriceCents: 13000, unitCostCents: 10000, ...x });
const said = (l: CustomLine, lang: Lang = "ru") => profitFacts(rowFigures(l, true), (k, p) => translate(lang, k, p), docMoney);

describe("unit:lineProfit — the words under a line", () => {
  it("$100 → $130: «Прибыль $30.00 (23%)» in the three languages — no «наценка», no «маржа» (#5516, founder 30.12)", () => {
    expect(said(line())).toEqual({ facts: ["Прибыль $30.00 (23%)"], loss: false });
    expect(said(line(), "en")?.facts).toEqual(["Profit $30.00 (23%)"]);
    expect(said(line(), "es")?.facts).toEqual(["Ganancia $30.00 (23%)"]);
  });
  it("below the cost: «Убыток», the sum and the percent with their minus", () => {
    expect(said(line({ quantity: "2", unitPriceCents: 8000, unitCostCents: 9500 }))).toEqual({ facts: ["Убыток −$30.00 (−19%)"], loss: true });
  });
  it("a cost of $0 on purpose: all of it is the profit", () => expect(said(line({ unitCostCents: 0 }))?.facts).toEqual(["Прибыль $130.00 (100%)"]));
  it("nothing to count — no words", () => {
    expect(said(line({ unitPriceCents: 0 }))).toBeNull();
    expect(said(line({ unitCostCents: undefined }))).toBeNull();
  });
  it("who does not see costs gets no figures at all", () => expect(rowFigures(line(), false)).toMatchObject({ profit: null, markupPct: null, marginPct: null, pct: null }));
  it("the cost of a catalog item is WITH the supplier's tax: $90.70 and 10.25% → $100.00, + 30% → $130.00, the owner's example", () => {
    const l = linesFromCatalog({ id: "c1", kind: "material", name: "Guard", unit: "ea", costCents: 9070, vendorTaxBps: 1025, markupBps: 3000 } as unknown as CatalogItem, [])[0]!;
    expect([l.unitCostCents, l.unitPriceCents]).toEqual([10000, 13000]);
    expect(said(l)?.facts).toEqual(["Прибыль $30.00 (23%)"]);
  });
  it("the share is rounded once, from the cents; less than half a percent — «<1%», never «0%»", () => {
    // 1 of 3000 cents left is 0.03 %; 14.45 % is 14 (through one decimal it would be 14.5 → 15)
    expect(said(line({ unitPriceCents: 3000, unitCostCents: 2999 }))?.facts).toEqual(["Прибыль $0.01 (<1%)"]);
    expect(said(line({ unitPriceCents: 10000, unitCostCents: 8555 }))?.facts).toEqual(["Прибыль $14.45 (14%)"]);
    expect(said(line({ unitPriceCents: 13000, unitCostCents: 13000 }))?.facts).toEqual(["Прибыль $0.00 (0%)"]);
  });
  it("the card's words: whole sums as the screen gives them; the server's share alone; a loss", () => {
    const w = (cents: number | null, pct: string | null, loss?: true) => profitWords({ kind: "profit", cents, pct, loss }, (k, p) => translate("ru", k, p), docMoney);
    expect([w(88600, "48"), w(-11400, "-6"), w(null, "48"), w(null, "-6", true), w(null, "<1", true), w(null, "<1"), w(-6000, null)]).toEqual(["Прибыль $886.00 (48%)", "Убыток −$114.00 (−6%)", "Прибыль 48%", "Убыток −6%", "Убыток <1%", "Прибыль <1%", "Убыток −$60.00"]);
  });
  it("no price: «—» and the quantity alone, never «$0.00» as if it were free", () => {
    expect(rowSum(0, true)).toBe("—");
    expect(rowQtyLine({ quantity: "24", unit: "ea", unitPriceCents: 0 }, true)).toBe("24 ea");
    expect(rowSum(0)).toBe("$0.00");
  });
});

describe("bottomFacts — one text for the eye and the screen reader (code review of #5169)", () => {
  const all = (l: CustomLine, o: { costsVisible: boolean; clientScreen?: boolean }) => bottomFacts(l, o, (k, p) => translate("ru", k, p ?? {}))?.facts ?? null;
  const own = { costsVisible: true };
  it("the profit, or what is missing", () => {
    expect(all(line(), own)).toEqual(["Прибыль $30.00 (23%)"]);
    expect(all(line({ unitPriceCents: 0, unitCostCents: undefined, source: noPriceMark() }), own)).toEqual(["Нет цены", "Нет себестоимости"]);
  });
  it("no costs, or «Как увидит клиент»: not a word of the profit or the cost", () => {
    for (const o of [{ costsVisible: false }, { costsVisible: true, clientScreen: true }]) {
      expect(all(line(), o)).toBeNull();
      expect(all(line({ unitCostCents: undefined }), o)).toBeNull();
      expect(all(line({ unitPriceCents: 0, unitCostCents: undefined, source: noPriceMark() }), o)).toEqual(["Нет цены"]);
    }
  });
});

describe("the client never gets a cost, a profit, a markup or a margin (#5146)", () => {
  for (const lang of ["ru", "en", "es"] as const)
    it(`/p/ and the PDF, ${lang}`, () => {
      const db = makeSeed();
      const c = db.customers[0]!;
      db.customers = db.customers.map((x) => (x.id === c.id ? { ...x, people: [{ id: "m", name: "Rosa", role: "main", phones: [], emails: [], language: lang }] } : x));
      // numbers of their own: a cost of $77.31, a profit of $52.69, a markup of 68.2%, a margin of 40.5%
      const doc = { options: [{ id: "o1", name: "A", recommended: true, lines: [line({ unitCostCents: 7731 })] }], settings: { ...DEFAULT_SETTINGS, deposit: { kind: "none" } } } as unknown as EstimateDoc;
      expect(rowFigures(doc.options[0]!.lines[0]!, true)).toMatchObject({ profit: 5269, markupPct: "68.2", marginPct: "40.5" });
      const e: Estimate = { id: "eX", customerId: c.id, propertyId: db.properties[0]!.id, title: "Porch", totalCents: 13000, status: "sent", sentAt: "2026-12-05T17:00:00Z", number: "EST-0042", doc };
      db.estimates = [...db.estimates, e];
      const p = portalFromEstimate(db, e, "Acme");
      const page = JSON.stringify(p), html = estimateHtml(p, { lang: p.lang });
      expect(html).toContain("$130.00");
      // the text the client reads (the styles of the page have a «margin» of their own)
      const read = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
      for (const out of [page, read]) {
        expect(out).not.toMatch(/7731|77\.31|5269|52\.69|68\.2|40\.5|unitCost|profit|markup/i);
        for (const k of ["est5146.pf.profit", "est5146.pf.loss"] as const) expect(out).not.toContain(translate(lang, k, { v: "", p: "" }).replace("%", "").trim());
        // «Только для вас» of the totals (#5146 А1): not its name, its cost, its «По разделам»
        for (const k of ["est.tot.own", "est.tot.cost", "est5146.own.bySection", "est5146.own.missing", "est5146.own.how", "est5516.revenue", "est5516.noCost"] as const) expect(out).not.toContain(translate(lang, k, { n: "" }).trim());
      }
    });
});
