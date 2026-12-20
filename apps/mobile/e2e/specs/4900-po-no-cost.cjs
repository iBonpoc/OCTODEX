/**
 * e2e 4900 — rule 33 (DS §13.2): «Печатать цены» in a purchase order with a line that has no price says that no price will print and
 * gives the way out, exactly where it is fixed.
 * С1. ДАНО черновик заказа, «печатать цены» включено, у «Railing bracket» нет цены ни в заказе, ни в каталоге. ТОГДА под переключателем —
 *     «Без цены: 1 — цены не напечатаются» и «Указать цену», у строки — «Без цены». КОГДА «Указать цену» → цена $5.00 в карточке каталога → «Сохранить».
 *     ТОГДА назад в заказе подсказки нет, у строки цена из каталога, «Сохранить» записывает её в заказ (costCents 500).
 * С2. ДАНО у строки нет цены, а позиции в каталоге больше нет. ТОГДА «Удалить строку» убирает строку; «Вернуть» — строка на месте.
 * С3. ДАНО «печатать цены» выключено (у «Railing bracket» цена в каталоге уже есть — её поставил С1). ТОГДА подсказки нет, переключатель
 *     подписан словами; включили — подсказка с «Взять цену из каталога»; нажали — цена в строке, «Сохранить» её записывает.
 * Finds things by testID; waits on what it checks.
 */
const { undo } = require("../estimateLine.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const tap = (id) => tid(id).locator('[role="button"]').first().click();
  // the store writes a moment later: wait on the saved line's cost itself
  const costIn = async (poId, lineId, cents) => {
    await p.waitForFunction(([a, b, c]) => {
      const db = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
      return db?.purchaseOrders?.find((o) => o.id === a)?.lines.find((l) => l.id === b)?.costCents === c;
    }, [poId, lineId, cents], { timeout: 6000 });
    return h.db();
  };
  await h.go("/today");
  await p.evaluate(() => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    s.db.catalog = s.db.catalog.map((c) => (c.id === "cat-bracket" ? { ...c, costCents: undefined } : c));
    const line = (id, pos, cat, name, cost) => ({ id, position: pos, catalogItemId: cat, name, qty: "2", unit: "ea", receivedQty: "0", checkPack: false, ...(cost !== undefined ? { costCents: cost } : {}) });
    const po = (id, printPrices, lines) => ({ id, number: id.toUpperCase(), supplierId: "sup-hd", supplierName: "Home Depot", jobId: "j1", status: "draft", revision: 0, fulfillment: "pickup", printPrices, createdAt: new Date().toISOString(), lines });
    s.db.purchaseOrders = [
      ...(s.db.purchaseOrders ?? []),
      po("po-e1", true, [line("l1", 0, "cat-bracket", "Railing bracket"), line("l2", 1, "cat-led", "LED bulb A19", 600)]),
      po("po-e2", true, [line("l3", 0, "cat-gone", "Old item", undefined), line("l4", 1, "cat-led", "LED bulb A19", 600)]),
      po("po-e3", false, [line("l5", 0, "cat-bracket", "Railing bracket")]),
    ];
    localStorage.setItem(k, JSON.stringify(s));
  });

  // С1
  await h.go("/purchase-order/po-e1");
  await tid("po-no-cost").waitFor({ timeout: 8000 });
  h.expect(/: 1 — цены не напечатаются/.test(await tid("po-no-cost").innerText()), "С1: the note says one line has no price and prices won't print");
  await tid("po-line-0-no-cost").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("po-line-1-no-cost").locator("visible=true").count()) === 0, "С1: only the line without a price is marked");
  await h.shot("no-cost");
  await tap("po-no-cost-action");
  await p.waitForURL(/\/catalog\/cat-bracket/, { timeout: 5000 });
  await tid("catalog-cost").locator("input").first().fill("5");
  await tap("catalog-save");
  await p.waitForURL(/\/purchase-order\/po-e1/, { timeout: 5000 });
  await p.getByTestId("po-no-cost").locator("visible=true").first().waitFor({ state: "detached", timeout: 5000 });
  h.expect((await p.getByTestId("po-no-cost").locator("visible=true").count()) === 0, "С1: back in the order the note is gone");
  h.expect(/\$5\.00/.test(await tid("po-line-0").innerText()), "С1: the line shows the catalog's price");
  await tap("po-save");
  const db = await costIn("po-e1", "l1", 500);
  h.expect(db.purchaseOrders.find((o) => o.id === "po-e1").lines.find((l) => l.id === "l1").costCents === 500, "С1: «Сохранить» keeps the price in the order");

  // С2
  await h.go("/purchase-order/po-e2");
  await tid("po-no-cost").waitFor({ timeout: 8000 });
  h.expect(/Удалить строку/.test(await tid("po-no-cost-action").innerText()), "С2: the item is gone from the catalog — «Удалить строку»");
  await tap("po-no-cost-action");
  await p.getByTestId("po-line-1").locator("visible=true").first().waitFor({ state: "detached", timeout: 5000 });
  h.expect(!/Old item/.test(await tid("po-line-0").innerText()), "С2: the line without a price is removed");
  h.expect(await undo(h), "С2: the toast's «Вернуть» is pressed");
  await tid("po-line-1").waitFor({ timeout: 5000 });
  h.expect(/Old item/.test(await tid("po-line-0").innerText()), "С2: «Вернуть» puts the line back in its place");

  // С3
  await h.go("/purchase-order/po-e3");
  await tid("po-line-0").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("po-no-cost").locator("visible=true").count()) === 0, "С3: printing prices is off — no note");
  h.expect(/Печатать цены/.test(await tid("po-print-prices").innerText()), "С3: the switch says what it does");
  await tid("po-print-prices").click();
  await tid("po-no-cost").waitFor({ timeout: 5000 });
  h.expect(/Взять цену из каталога/.test(await tid("po-no-cost-action").innerText()), "С3: the catalog has the price — «Взять цену из каталога»");
  await tap("po-no-cost-action");
  await p.getByTestId("po-no-cost").locator("visible=true").first().waitFor({ state: "detached", timeout: 5000 });
  h.expect(/\$5\.00/.test(await tid("po-line-0").innerText()), "С3: the line takes the catalog's price");
  await tap("po-save");
  const db3 = await costIn("po-e3", "l5", 500);
  h.expect(db3.purchaseOrders.find((o) => o.id === "po-e3").lines[0].costCents === 500 && db3.purchaseOrders.find((o) => o.id === "po-e3").printPrices === true, "С3: «Сохранить» keeps the price and «печатать цены»");
};
