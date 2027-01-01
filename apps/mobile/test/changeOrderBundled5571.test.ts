/**
 * unit:changeOrderBundled5571 (#5571 PR 3): a change order made of a signed drawing — a line of the estimate kept from the client is kept from him here too: «Other materials» with
 * the sum on his page, on the paper and on the phone he signs on. The same examples go to the server (core_rls.sql T834). Every such name has SECRET in it. Test prices.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { lineTotal, sumCents } from "@octo/estimating-engine";
import { DEMO_CO_PREFIX, fromServer, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { changeOrderFromRow } from "../src/cloud/repo";
import { changeOrderCount, coClientLines, coShownLines } from "../src/data/changeOrders";
import type { ChangeOrder, ChangeOrderLine } from "../src/data/types";
import { changeOrderHtml } from "../src/features/docPdf";
import { tFor } from "../src/i18n/translate";
import fixture from "./fixtures/coClientLines.json";
import { make, NINE, run, world } from "./support/signedHouse";

const t = tFor("en");
const co = (lines: ChangeOrderLine[], over: Partial<ChangeOrder> = {}): ChangeOrder => ({ id: "co", jobId: "J", seq: 1, number: "CO-0001", status: "sent", lines, ...changeOrderCount(lines, { mode: "added_on_top", enabled: false, rateBps: 0 }), ...over }) as ChangeOrder;
const LINES: ChangeOrderLine[] = [
  { id: "s", name: "SECRET screws", quantity: "3", unit: "box", unitPriceCents: 1167, taxable: true, bundled: "material" },
  { id: "g", name: "Gutter", quantity: "2", unit: "ft", unitPriceCents: 2500, taxable: true },
];

describe("unit:changeOrderBundled5571", () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))("%s — as the server", (_, c) => {
    const got = coClientLines({ lines: c.lines as ChangeOrderLine[] }, t);
    expect(got).toEqual(c.client);
    expect(JSON.stringify(got)).not.toMatch(/SECRET/);
    expect(sumCents(got.map((l) => lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents })))).toBe(c.subtotal);
    expect(changeOrderCount(coShownLines({ lines: c.lines as ChangeOrderLine[] }), { mode: "added_on_top", enabled: false, rateBps: 0 }).amountCents).toBe(c.subtotal);
  });
  it("the client's page and the PDF, in his language; the office reads the name", () => {
    const db = { ...world(), changeOrders: [co(LINES)] };
    const p = localChangeOrderPortal(db, `${DEMO_CO_PREFIX}co`, "Acme", true)!;
    expect(p.lines.map((l) => [l.name, l.unitPriceCents, l.rest])).toEqual([["Gutter", 2500, undefined], ["Other materials", 3501, "material"]]);
    for (const [lang, word] of [["en", "Other materials"], ["es", "Otros materiales"], ["ru", "Прочие материалы"]] as const) {
      const html = changeOrderHtml(db, db.changeOrders[0]!, { name: "Acme", contacts: [], licenses: [] } as never, { lang } as never);
      expect(html).toContain(word);
      expect(html).not.toMatch(/SECRET|3 box|\$11\.67/);
    }
    expect(coShownLines(db.changeOrders[0]!)[0]!.name).toBe("SECRET screws");
  });
  it("the server's page: its English word is said in the client's language", () => {
    const d = fromServer({ status: "sent", lines: fixture.cases[1]!.client, amount_cents: 12269, tax_cents: 0, doc_language: "es", company: { name: "Acme" } })!;
    expect(d.lines.map((l) => l.name)).toEqual(["Gutter", "Otros materiales", "Otra mano de obra"]);
  });
  it("the mark comes back from the server; a technician without prices signs on the word too", () => {
    const back = changeOrderFromRow({ id: "co", job_id: "J", status: "draft", amount_cents: 8501, tax_cents: 0, doc: { lines: LINES } });
    expect(back.lines).toEqual(LINES);
    expect(coClientLines({ lines: LINES.map((l) => ({ ...l, unitPriceCents: 0 })), priceHidden: true }, t).map((l) => l.name)).toEqual(["Gutter", "Other materials"]);
  });
  it("of a signed drawing: the line of the estimate is kept from the client — so is the change of it, the sum is the same", () => {
    const shown = make(NINE), secret = shown.map((l) => (l.group === "material" && l.unitPriceCents ? { ...l, name: `SECRET ${l.name}`, bundled: true as const } : l));
    const a = run(world()), b = run(world({ lines: secret }));
    expect([b.amountCents, b.taxCents]).toEqual([a.amountCents, a.taxCents]);
    const kept = b.lines.filter((l) => l.bundled);
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.every((l) => l.name.startsWith("SECRET") && l.bundled === "material")).toBe(true);
    const said = coClientLines({ lines: b.lines }, t);
    expect(JSON.stringify(said)).not.toMatch(/SECRET/);
    expect(sumCents(said.map((l) => lineTotal({ name: "", quantity: l.quantity, unitPriceCents: l.unitPriceCents })))).toBe(a.amountCents);
    expect(a.lines.some((l) => l.bundled)).toBe(false);
  });
});
