/**
 * e2e 5060 (#5051, the fields) — a text that is not a number never changes the number that is kept, and the main button leads to the field
 * (#5051), every view, by testID, key by key as a person types:
 * - the price of the open line: «12.345» over $200 — the draft keeps $200, also after the page is loaded again (it kept $12.34);
 * - an order to a supplier: the tax rate «150» over 10.25 % — the field, «Сохранить» stops with the words under the row, a double press
 *   too; «8,875» is 8.875 %;
 * - a lead's cost and budget: the button stays on, the press puts the cursor in the field, nothing is saved; a right sum is saved;
 * - the quick price sheet: the same, and the cost that stood there stays.
 */
const { enableGutters } = require("../gutters.cjs");
const { objOpenHead } = require("../objectScreen.cjs");
const { sheetGone } = require("../sheet.cjs");
const DB = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const field = (id) => p.locator(`input[data-testid="${id}"], [data-testid="${id}"] input`).locator("visible=true").first();
  const typeOver = async (id, text) => {
    await field(id).click();
    await field(id).press("ControlOrMeta+a");
    await field(id).pressSequentially(text, { delay: 30 });
  };
  const focusIn = (id) => p.waitForFunction((f) => !!document.activeElement?.closest(`[data-testid="${f}"]`), id, { timeout: 4000 });
  const db = async () => (await h.db()) ?? {};
  const dbHas = (find, arg) => p.waitForFunction(([k, src, a]) => new Function("db", "a", `return (${src})(db, a)`)((JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, a), [DB, find.toString(), arg], { timeout: 6000 });
  const drafts = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts")).map((k) => localStorage.getItem(k)).join(" "));

  // the price of the open line, the draft and a reload
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Roof work", 200);
  const row = await tid(/^est-line-/).getAttribute("data-testid");
  const id = row.replace("est-line-", "");
  await tid(row).click();
  await tid(`est-price-${id}`).waitFor({ timeout: 3000 });
  await typeOver(`est-price-${id}`, "12.345");
  await tid(`est-price-${id}-error`).waitFor({ timeout: 3000 });
  await p.waitForFunction(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts")).some((k) => /"unitPriceCents":20000/.test(localStorage.getItem(k))), null, { timeout: 5000 });
  h.expect(!/"unitPriceCents":123/.test(await drafts()), "«12.345»: the draft has no $12.34");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid(`est-line-${id}`).waitFor({ timeout: 8000 });
  h.expect(/\$200(\.00)?/.test(await tid(`est-line-${id}`).innerText()), "loaded again: the line is still $200");

  // the order to a supplier: its rate on the field itself
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  raw.db.purchaseOrders = [...(raw.db.purchaseOrders ?? []), { id: "po-5051", number: "PO-5051", supplierId: "sup-hd", supplierName: "Home Depot", jobId: "j1", status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, taxRatePpm: 102500, createdAt: new Date().toISOString(), lines: [{ id: "t1", position: 0, catalogItemId: "cat-led", name: "Gutter hanger", qty: "12", unit: "ea", receivedQty: "0", checkPack: false, costCents: 1715 }] }];
  await h.seed(DB, raw);
  await h.go("/purchase-order/po-5051");
  await tid("po-tax-rate").waitFor({ timeout: 8000 });
  await field("po-qty-0").fill("10"); // an edit: «Сохранить» is there
  await typeOver("po-tax-rate", "150");
  await tid("po-tax-bad").getByText("Осталось 10.25 %. Не больше 100 %", { exact: true }).waitFor({ timeout: 3000 });
  h.expect(/\$17\.58/.test(await tid("po-tax").innerText()), "«150» key by key: the tax of $171.50 is still at 10.25 % — $17.58, not 15 %");
  for (const btn of ["po-save", "po-send"]) {
    // a double press first: the buttons stand in the page, the words of the stop may move them — whatever the second one meets, nothing goes
    for (const times of [2, 1]) {
      await typeOver("po-tax-rate", "150");
      await tid(btn).scrollIntoViewIfNeeded();
      const b = await tid(btn).boundingBox();
      for (let i = 0; i < times; i++) await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { delay: 60 });
      await tid("po-tax-bad-stop").waitFor({ timeout: 3000 });
    }
    await focusIn("po-tax-rate");
    await tid("po-tax-bad-stop").getByText(btn === "po-save" ? "Не сохранено — проверьте налог" : "Не отправлено — проверьте налог", { exact: true }).waitFor({ timeout: 3000 });
    h.expect((await field("po-tax-rate").inputValue()) === "10.25", `${btn}: the field shows the rate that is kept`);
    const o = (await db()).purchaseOrders.find((x) => x.id === "po-5051");
    h.expect(o.status === "draft" && o.lines[0].qty === "12" && o.taxRatePpm === 102500, `${btn}: nothing is saved or sent (${o.status}, ${o.lines[0].qty})`);
  }
  await h.shot("po-stopped");
  await typeOver("po-tax-rate", "8,875");
  await tid("po-save").getByRole("button").click();
  await dbHas((d) => (d.purchaseOrders ?? []).some((o) => o.id === "po-5051" && o.taxRatePpm === 88750 && o.lines[0].qty === "10"));

  // the lead: its cost, then its budget
  const saveBtn = () => h.sheet().getByRole("button", { name: "Сохранить", exact: true }).locator("visible=true").first();
  const lead = async () => (await db()).leads.find((l) => l.id === "l3");
  await h.go("/lead/l3");
  for (const [open, id2, get] of [["lead-cost-row", "lead-cost-field", (l) => l.costCents], ["lead-request-row", "lead-budget-field", (l) => l.budgetCents]]) {
    // the cost is in the header's «⌄»
    if (open === "lead-cost-row") await objOpenHead(p, "lead-header");
    await tid(open).click();
    await field(id2).waitFor({ timeout: 5000 });
    const was = get(await lead());
    await typeOver(id2, "12.345");
    await tid(`${id2}-error`).waitFor({ timeout: 3000 });
    h.expect(await saveBtn().isEnabled(), `${id2}: «Сохранить» stays on`);
    await saveBtn().click();
    await focusIn(id2);
    await h.shot(id2);
    h.expect((await field(id2).inputValue()) === "12.345" && get(await lead()) === was, `${id2}: the press leads to the field, nothing is saved`);
    await typeOver(id2, "45,50");
    await saveBtn().click();
    await sheetGone(p);
    await dbHas((d, k) => (d.leads ?? []).some((l) => l.id === "l3" && l[k] === 4550), id2 === "lead-cost-field" ? "costCents" : "budgetCents");
  }

  // the quick price sheet
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await dbHas((d) => !!d.company?.modules?.gutters?.enabled);
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  await tid("gpr-missing-n-action").getByRole("button").click();
  await dbHas((d) => (d.catalog ?? []).some((c) => c.kind === "material" && c.attributes?.part === "gutter" && c.costCents > 0));
  await h.go("/module/gutters/prices");
  const card = p.locator("[data-testid^=gpr-found-], [data-testid^=gpr-test-]").locator("visible=true").first();
  await card.waitFor({ timeout: 8000 });
  await card.click();
  await tid("qp-sheet").waitFor({ timeout: 5000 });
  const before = JSON.stringify((await db()).catalog);
  const qp = (await p.getByTestId("qp-cost").count()) ? "qp-cost" : "qp-price";
  await typeOver(qp, "12.345");
  await tid("qp-save").getByRole("button").click();
  await focusIn(qp);
  h.expect((await field(qp).inputValue()) === "12.345" && JSON.stringify((await db()).catalog) === before, "the quick price: the press leads to the field, no price is saved");
  if (qp === "qp-cost") {
    await typeOver("qp-cost", "2.40");
    await typeOver("qp-markup", "12,5");
    await tid("qp-save").getByRole("button").click();
    await sheetGone(p);
    await dbHas((d) => (d.catalog ?? []).some((c) => c.costCents === 240 && c.markupBps === 1250));
  }
};
