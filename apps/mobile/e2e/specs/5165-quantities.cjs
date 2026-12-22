/**
 * e2e 5165 (#5065, the quantities) — a quantity that is not one never goes out with the number it was typed over (#5065), every view, by testID,
 * key by key:
 * - an order to a supplier: «12x» over 5 — «Отправить» and «Сохранить» stop with the cursor in the field (12 went to the supplier); a
 *   double press too; zero and empty as well; a removed line holds nothing; the decimal comma is read («1,5»);
 * - «Отметить получение»: the same, «Всё получено» puts the fields right;
 * - a kit of the catalog: the same at «Сохранить»;
 * - «Доп. работы»: the tech's quantity and the office's price — nothing is added; a step to the catalog waits for the field too; a right
 *   one by two presses at once is ONE change order.
 */
const { sheetGone } = require("../sheet.cjs");
const { numberFields, PAUSES } = require("../numberFields.cjs");
const LINE = { unit: "ea", receivedQty: "0", checkPack: false, costCents: 1000 };
exports.run = async (h) => {
  const p = h.page;
  const { tid, field, typeOver, press, twice, both, after, focusIn, db, dbHas, seedDb } = numberFields(h);
  const order = async () => (await db()).purchaseOrders.find((o) => o.id === "po-5065");

  await h.go("/today");
  await seedDb((d) => {
    d.purchaseOrders = [...(d.purchaseOrders ?? []), {
      id: "po-5065", number: "PO-5065", supplierId: "sup-hd", supplierName: "Home Depot", jobId: "j1", status: "draft", revision: 0, fulfillment: "pickup", printPrices: false, taxRatePpm: 102500, createdAt: new Date().toISOString(),
      lines: [{ ...LINE, id: "q1", position: 0, name: "Gutter hanger (test)", qty: "5" }, { ...LINE, id: "q2", position: 1, name: "Sealant (test)", qty: "3" }],
    }];
    d.catalog = [...d.catalog, { id: "kit-5065", kind: "kit", name: "Kit 5065 (test)", unit: "ea", priceCents: 0, components: [{ itemId: "cat-railing", qty: "2" }] }];
  });
  await h.go("/purchase-order/po-5065");
  await tid("po-qty-0").waitFor({ timeout: 8000 });
  const asItWas = async (what) => {
    const o = await order();
    h.expect(o.status === "draft" && o.lines.map((l) => l.qty).join() === "5,3" && !(await p.getByTestId("doc-view").count()), `${what}: nothing is saved or sent (${o.status}, ${o.lines.map((l) => l.qty)})`);
  };
  await typeOver("po-qty-0", "12x");
  await press("po-send");
  await focusIn("po-qty-0", "(«Отправить»)");
  await asItWas("«12x», «Отправить»");
  await tid("po-qty-0-bad").getByText("Впишите количество больше нуля", { exact: true }).waitFor({ timeout: 3000 });
  await h.shot("order");
  for (const text of ["0", ""]) {
    await typeOver("po-qty-0", text);
    await press("po-save");
    await focusIn("po-qty-0", `(«${text}», «Сохранить»)`);
    await asItWas(`«${text}», «Сохранить»`);
  }
  for (const btn of ["po-send", "po-save"])
    for (const pause of PAUSES) {
      await typeOver("po-qty-0", "12x");
      await twice(btn, pause);
      // the buttons stand in the page, and the stop scrolls them: whatever the second press meets, nothing goes
      await after(400);
      await asItWas(`${btn}, a double press, ${pause} ms`);
    }
  // the lines stand over the tax: the first of the two
  await typeOver("po-tax-rate", "150");
  await press("po-send");
  await focusIn("po-qty-0", "(a quantity and the tax)");
  await typeOver("po-tax-rate", "10.25");
  // the line removed — its text holds nothing; the comma of the other one
  await tid("po-line-0").getByRole("button").last().click();
  await p.getByTestId("po-qty-0-bad").waitFor({ state: "detached", timeout: 3000 });
  await typeOver("po-qty-0", "1,5");
  // «Позиция удалена» lies over the buttons for a while
  await p.getByTestId("toast").locator("visible=true").first().waitFor({ state: "detached", timeout: 12000 });
  await press("po-save");
  await dbHas((d) => d.purchaseOrders.some((o) => o.id === "po-5065" && o.lines.length === 1 && o.lines[0].qty === "1.5"));

  // the receipt
  await h.go("/today");
  await seedDb((d) => {
    d.purchaseOrders = d.purchaseOrders.map((o) => (o.id === "po-5065" ? { ...o, status: "sent", revision: 1, sentAt: new Date().toISOString(), lines: [{ ...LINE, id: "q1", position: 0, name: "Gutter hanger (test)", qty: "50" }] } : o));
  });
  await h.go("/purchase-order/po-5065");
  await tid("po-receive").getByRole("button").first().click();
  await field("po-recv-0").waitFor({ timeout: 4000 });
  await typeOver("po-recv-0", "12x");
  await press("po-recv-save");
  await focusIn("po-recv-0", "(the receipt)");
  await tid("po-recv-0-bad").getByText("Введите количество, например 2.5", { exact: true }).waitFor({ timeout: 3000 });
  h.expect((await order()).lines[0].receivedQty === "0", "nothing is received by that press");
  await h.shot("receive");
  await tid("po-recv-all").getByRole("button").first().click();
  await p.getByTestId("po-recv-0-bad").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await field("po-recv-0").inputValue()) === "50", "«Всё получено» puts the quantity");
  await typeOver("po-recv-0", "20");
  await press("po-recv-save");
  await sheetGone(p);
  await dbHas((d) => d.purchaseOrders.some((o) => o.id === "po-5065" && o.lines[0].receivedQty === "20"));

  // the kit
  await h.go("/catalog/kit-5065");
  await tid("catalog-name").waitFor({ timeout: 8000 });
  const part = p.locator('input[inputmode="decimal"]').locator("visible=true").first();
  await typeOver(part, "12x");
  await press("catalog-save");
  await focusIn(part, "(the kit)");
  h.expect((await db()).catalog.find((x) => x.id === "kit-5065").components[0].qty === "2" && /kit-5065/.test(p.url()), "the kit is not saved");
  await tid("catalog-part-qty-0-bad").waitFor({ timeout: 3000 });
  await h.shot("kit");
  await typeOver(part, "3");
  await press("catalog-save");
  await dbHas((d) => d.catalog.some((x) => x.id === "kit-5065" && x.components[0].qty === "3"));

  // «Доп. работы»: the office's price, then the tech's quantity
  const changes = async () => ((await db()).changeOrders ?? []).length;
  const openSheet = async () => {
    await h.go("/job/j1");
    await tid("job-screen-create").waitFor({ timeout: 8000 });
    await tid("job-screen-create").getByRole("button").first().click();
    await tid("job-create-changeOrder").click();
    await tid("chg-from-catalog").waitFor({ timeout: 4000 });
  };
  const addFromCatalog = async () => {
    await tid("chg-from-catalog").click();
    await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
    await tid("chg-lines").waitFor({ timeout: 4000 });
  };
  const n0 = await changes();
  await openSheet();
  await addFromCatalog();
  const row = await p.locator('[data-testid^="est-line-"]').locator("visible=true").first().getAttribute("data-testid");
  const id = row.replace("est-line-", "");
  await tid(row).click();
  await field(`est-price-${id}`).waitFor({ timeout: 3000 });
  await typeOver(`est-price-${id}`, "12x");
  await press("chg-add");
  await focusIn(`est-price-${id}`, "(the office's price)");
  await tid(`est-collapse-${id}`).click();
  await focusIn(`est-price-${id}`, "(the fold of the line)");
  h.expect((await changes()) === n0, "the office: nothing is added on the old price");

  await h.seed("octo.role.v1", "tech");
  await openSheet();
  await addFromCatalog();
  const qty = tid("chg-lines").locator("input").first();
  await typeOver(qty, "12x");
  for (const pause of PAUSES) {
    await twice("chg-add", pause);
    await focusIn(qty, `(the tech, a double press, ${pause} ms)`);
    h.expect((await changes()) === n0, `the tech: nothing is added (${pause} ms)`);
  }
  await h.shot("tech");
  await tid("chg-from-catalog").click();
  await focusIn(qty, "(a step to the catalog)");
  await typeOver(qty, "4");
  await both("chg-add");
  await sheetGone(p);
  await dbHas((d, n) => (d.changeOrders ?? []).length === n + 1 && d.changeOrders.some((c) => c.jobId === "j1" && c.lines[0].quantity === "4"), n0);
  await after(500);
  h.expect((await changes()) === n0 + 1, `two presses at once: ONE change order (${(await changes()) - n0})`);
};
