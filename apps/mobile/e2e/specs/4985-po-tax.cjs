/**
 * e2e 4985 — #4985 PR-3 (founder 20.12, #4912): a purchase order always shows its prices (for who sees costs), the sum before tax, the tax
 * at the order's rate (10.25 % by default, the field changes it while the order is edited) and the total — the engine (poTotals).
 * С1. ДАНО черновик: 12 ea × $17.15 = $205.80. ТОГДА «Налог 10.25 %» $21.09, «Итого с налогом» $226.89 (TX21).
 * С2. КОГДА ставка 9.125 → ТОГДА налог $18.78, итог $224.58; «Сохранить» — у заказа 91250 ppm.
 * С3. ДАНО заказ принят (received) — ТОГДА ставка только показана (поля нет), суммы те же.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await p.evaluate(() => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    const line = { id: "t1", position: 0, catalogItemId: "cat-led", name: "Gutter hanger", qty: "12", unit: "ea", receivedQty: "0", checkPack: false, costCents: 1715 };
    const po = (id, status) => ({ id, number: id.toUpperCase(), supplierId: "sup-hd", supplierName: "Home Depot", jobId: "j1", status, revision: status === "draft" ? 0 : 1, fulfillment: "pickup", printPrices: false, taxRatePpm: 102500, createdAt: new Date().toISOString(), ...(status === "draft" ? {} : { sentAt: new Date().toISOString() }), lines: [{ ...line, ...(status === "received" ? { receivedQty: "12" } : {}) }] });
    s.db.purchaseOrders = [...(s.db.purchaseOrders ?? []), po("po-t1", "draft"), po("po-t2", "received")];
    localStorage.setItem(k, JSON.stringify(s));
  });

  // С1
  await h.go("/purchase-order/po-t1");
  await tid("po-sums").waitFor({ timeout: 8000 });
  const sums = async () => (await tid("po-sums").innerText()).replace(/\s+/g, " ");
  h.expect(/\$205\.80/.test(await sums()), `С1: the sum before tax $205.80 (${await sums()})`);
  h.expect(/Налог/.test(await sums()) && /\$21\.09/.test(await tid("po-tax").innerText()), "С1: the tax at 10.25 % (the field) — $21.09");
  h.expect((await tid("po-tax-rate").locator("input").first().inputValue()) === "10.25", "С1: the rate field says 10.25");
  h.expect(/\$226\.89/.test(await tid("po-total").innerText()), "С1: the total with tax $226.89");
  h.expect((await p.getByTestId("po-print-prices").count()) === 0, "С1: no «Печатать цены» switch");
  await h.shot("tax");

  // С2
  const field = tid("po-tax-rate").locator("input").first();
  await field.fill("9.125");
  await p.waitForFunction(() => /\$18\.78/.test([...document.querySelectorAll('[data-testid="po-tax"]')].find((e) => e.offsetParent !== null)?.textContent || ""), null, { timeout: 5000 });
  h.expect(/\$224\.58/.test(await tid("po-total").innerText()), "С2: 9.125 % — the total $224.58");
  await tid("po-save").locator('[role="button"]').first().click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.purchaseOrders?.find((o) => o.id === "po-t1")?.taxRatePpm === 91250, null, { timeout: 6000 });
  h.expect(true, "С2: «Сохранить» keeps the order's rate 91250 ppm");

  // С3
  await h.go("/purchase-order/po-t2");
  await tid("po-sums").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("po-tax-rate").locator("visible=true").count()) === 0, "С3: a received order — the rate is shown, not changed");
  h.expect(/\$226\.89/.test(await tid("po-total").innerText()), "С3: the same sums");
  h.expect(/Налог 10\.25 %/.test(await sums()), "С3: the rate is said in words");
  await h.shot("received");
};
