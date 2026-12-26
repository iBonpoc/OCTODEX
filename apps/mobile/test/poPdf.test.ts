/**
 * unit:poPdf — spec 37 §6: the purchase order PDF is in English whatever the app's language, never prints the
 * client's name, prints prices only when asked and every line has its cost (engine sums), shows pickup or the address.
 */
import { print } from "@octo/design-tokens";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed } from "../src/data/seed";
import type { DB, PurchaseOrder } from "../src/data/types";
import { poHtml } from "../src/features/poPdf";
import { companyForPortal } from "../src/cloud/portal";

const db = (): DB => makeSeed();
const order = (over: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: "o1", number: "PO-0042", supplierId: "sup-hd", jobId: "j1", status: "sent", revision: 1, fulfillment: "delivery", deliverTo: "12 Oak St, Pasadena",
  printPrices: false, createdAt: "2026-11-08T12:00:00Z", sentAt: "2026-11-08T12:00:00Z", supplierName: "Home Depot",
  lines: [
    { id: "l1", position: 0, name: "Hanger (test)", supplierSku: "H-50", qty: "2", unit: "box", receivedQty: "0", checkPack: false, costCents: 1850 },
    { id: "l2", position: 1, name: "Screw (test)", qty: "1.5", unit: "lb", receivedQty: "0", checkPack: true, costCents: 333 },
  ],
  ...over,
});

describe("unit:poPdf", () => {
  it("English, the number, the job's number, the address; never the client's name; no prices for who does not see costs (prices: false)", () => {
    const d = db();
    const html = poHtml(d, order(), companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    expect(html).toContain("Purchase order PO-0042");
    expect(html).toContain("JOB-0001");
    expect(html).toContain("12 Oak St, Pasadena");
    expect(html).toContain("H-50");
    const client = d.customers.find((c) => c.id === "c1")!.name;
    expect(html).not.toContain(client);
    expect(html).not.toContain("$");
  });
  it("#4985: prices always (from who sees costs): $18.50 × 2 + $3.33 × 1.5 = $42.00, tax 10.25 % once = $4.31, total $46.31 (engine)", () => {
    const d = db();
    const html = poHtml(d, order(), companyForPortal(d, "Test Co"), { lang: "en", prices: true });
    expect(html).toContain("$18.50");
    // #4985 (founder 20.12, #4912): Subtotal · Tax 10.25% (the order's rate, 10.25 % by default) · Total — the engine, tax once
    expect(html).toContain("<dt>Subtotal</dt><dd>$42.00</dd>");
    expect(html).toContain("<dt>Tax 10.25%</dt><dd>$4.31</dd>");
    expect(html).toContain(`<dt class="g">Total</dt><dd class="g">$46.31</dd>`);
    expect(html).not.toContain("unpriced");
    // the order's own rate (9.125 %) and 0 %
    expect(poHtml(d, order({ taxRatePpm: 91250 }), companyForPortal(d, "Test Co"), { lang: "en", prices: true })).toContain("<dt>Tax 9.125%</dt><dd>$3.83</dd>");
    expect(poHtml(d, order({ taxRatePpm: 0 }), companyForPortal(d, "Test Co"), { lang: "en", prices: true })).toContain(`<dd class="g">$42.00</dd>`);
  });
  it("#4985: a line without its cost — «—» in its cells, «Total excludes unpriced items: N», the sums of the priced lines", () => {
    const d = db();
    const o = order();
    o.lines[1] = { ...o.lines[1]!, costCents: undefined };
    const html = poHtml(d, o, companyForPortal(d, "Test Co"), { lang: "en", prices: true });
    // #4985: the priced line keeps its price, the other says «—» and «Total excludes unpriced items: 1»; $37.00 + 10.25 % = $3.79 → $40.79
    expect(html).toContain("$18.50");
    expect(html).toContain(`<td class="n">—</td><td class="n">—</td>`);
    expect(html).toContain("Total excludes unpriced items: 1");
    expect(html).toContain("$3.79");
    expect(html).toContain("$40.79");
  });
  it("pickup: «Will call», no address", () => {
    const d = db();
    const html = poHtml(d, order({ fulfillment: "pickup" }), companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    expect(html).toContain("Will call (pickup)");
    expect(html).not.toContain("12 Oak St");
  });
  it("#4319 PR-5: на блоках — карточки, таблица, итог; деньги те же, что до перехода; текст экранируется", () => {
    const d = db();
    const o = order({ printPrices: true, revision: 2, note: "Call <first>" });
    o.lines[0] = { ...o.lines[0]!, note: "galvanized" };
    const html = poHtml(d, o, companyForPortal(d, "Test Co"), { lang: "en", prices: true });
    const sums = (html.replace(/<style[\s\S]*?<\/style>/g, "").match(/\$[\d,]+\.\d\d/g) ?? []).sort();
    expect(sums).toEqual(["$18.50", "$3.33", "$37.00", "$4.31", "$42.00", "$46.31", "$5.00"]); // #4985: + tax 10.25 % and the total
    // #4852 PR4: v7 work family — two titled columns, the items table, the total
    expect(html).toContain(`<section class="block two"><div><h2>Vendor</h2>`);
    expect(html).toContain(`class="sums"`);
    expect(html).toContain("Revision 2");
    expect(html).toContain(`Hanger (test)<div class="d">galvanized</div>`);
    expect(html).toContain("<b>2</b> box");
    expect(html).toContain("Call &lt;first&gt;");
    expect(html).not.toContain("<first>");
  });
  it("самовывоз: карточка «Will call» с названием нашей компании, адреса доставки нет", () => {
    const d = db();
    const html = poHtml(d, order({ fulfillment: "pickup" }), companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    expect(html).toContain(`<h2>Will call (pickup)</h2>`);
    expect(html).toContain("Will call (pickup)");
    expect(html).not.toContain("Deliver to");
  });
  it("самовывоз без названия компании и доставка без адреса: карточка не пропадает", () => {
    const d = db();
    const co = { ...companyForPortal(d, "Test Co"), name: "" };
    expect(poHtml(d, order({ fulfillment: "pickup" }), co, { lang: "en", prices: false })).toContain("Will call (pickup)");
    expect(poHtml(d, order({ deliverTo: undefined }), companyForPortal(d, "Test Co"), { lang: "en", prices: false })).toContain("Deliver to");
  });
});

describe("#4852 PR4 (DS §19.2б): the purchase order, v7 — the work family", () => {
  it("black on white: with the company's brand colour and prices, no colour but ink, the light-grey key block, white", () => {
    const d = db();
    const html = poHtml(d, order({ printPrices: true, neededOn: "2026-12-22" }), { ...companyForPortal(d, "Test Co"), color: "#1F4E79" }, { lang: "en", prices: true });
    const colours = new Set(html.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b|rgba?\([^)]*\)/g) ?? []);
    for (const c of colours) expect([print.doc.work.ink, print.doc.work.tint, print.doc.work.fill, print.paper], c).toContain(c.toUpperCase());
  });
  it("the key block «Deliver by» / «Pick up by» with the weekday; no date needed — the day it was ordered", () => {
    const d = db();
    const co = companyForPortal(d, "Test Co");
    expect(poHtml(d, order({ neededOn: "2026-12-22" }), co, { lang: "en", prices: false })).toMatch(/Deliver by<\/div><div class="fig">Tue, 12\/22\/2026</);
    expect(poHtml(d, order({ neededOn: "2026-12-22", fulfillment: "pickup" }), co, { lang: "en", prices: false })).toContain("Pick up by");
    expect(poHtml(d, order(), co, { lang: "en", prices: false })).toMatch(/Ordered<\/div><div class="fig">11\/08\/2026</);
  });
  it("one grid: Qty «2 box» first and right, Item, SKU, a box to tick «Received»; «Received» lines at the end; nothing of our own gaps (#5318)", () => {
    const d = db();
    const o = order();
    o.lines[0] = { ...o.lines[0]!, checkPack: true, note: "color code not set" };
    const html = poHtml(d, o, companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    expect(html).toContain(`<thead><tr><th class="n">Qty</th><th>Item</th><th>SKU</th><th>Received</th></tr></thead>`);
    expect(html).toContain(`<tr><td class="n"><b>2</b> box</td><td>Hanger (test)</td><td>H-50</td><td><span class="box"></span></td></tr>`);
    expect(html).not.toContain("Confirm pack size");
    expect(html).not.toContain("code not set");
    expect(html).toContain("Received by, print name and sign");
    expect(html).toContain("Short, damaged or wrong items");
    expect(html).not.toMatch(/<button|role="button"/);
  });
});

describe("#4852 PR4 review: the purchase order's grid", () => {
  it("one grid: Qty + Item end where the right half starts (A4 less the margins, split by the gap) — SKU on the line of «Job · Deliver to»", () => {
    const d = db();
    const html = poHtml(d, order(), companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    const half = (print.page.wMm - 2 * print.doc.page.sideMm + print.doc.colGapMm) / 2;
    expect(html).toContain(`table.po col.it { width: ${half - print.doc.colMm.qty}mm; }`);
    expect(html).toContain(`<colgroup><col class="q"><col class="it"><col class="sku"><col class="rc"></colgroup>`);
  });
  it("with prices: Price and Amount are number columns as Qty, the Received box stays last", () => {
    const d = db();
    const html = poHtml(d, order({ printPrices: true }), companyForPortal(d, "Test Co"), { lang: "en", prices: true });
    expect(html).toContain(`<thead><tr><th class="n">Qty</th><th>Item</th><th>SKU</th><th class="n">Price</th><th class="n">Amount</th><th>Received</th></tr></thead>`);
    expect(html).toContain(`<td class="n">$18.50</td><td class="n">$37.00</td><td><span class="box"></span></td>`);
  });
  it("an empty supplier name falls back to the supplier's own, never an empty «Vendor»", () => {
    const d = db();
    const sup = (d.suppliers ?? []).find((x) => x.id === "sup-hd");
    const html = poHtml(d, order({ supplierName: "" }), companyForPortal(d, "Test Co"), { lang: "en", prices: false });
    expect(html).toContain(`<h2>Vendor</h2>${sup?.name ?? "—"}`);
  });
});
