/**
 * #5318 PR 90-2 (docs/specs/90 §3.10): a colour not chosen keeps the order closed — one rule for «+ Заказ» on the job and «Сделать
 * заказы» in the list: no order with a colourless line; the main step is «Выбрать цвет (N)», to the first such row. A draft made
 * before the item had colours says it under the line and is not sent.
 */
const { objSection } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const orders = async () => (await read()).db.purchaseOrders.filter((o) => o.jobId === "j2");
  const colors = async (on) => {
    const box = await read();
    box.db.jobs.find((j) => j.id === "j2").estimateId = "e6";
    box.db.catalog = box.db.catalog.map((c) => (c.id === "cat-bracket" ? { ...c, variants: on ? { color: { white: {}, brown: {} } } : undefined } : c));
    await h.seed("octo.db.v5", box);
  };
  const plus = async () => {
    await h.go("/job/j2");
    await objSection(p, "job-screen", "money");
    await tid("job-orders-make").locator('[role="button"]').first().click();
    await tid("job-materials").waitFor({ timeout: 6000 });
  };

  await h.go("/today");
  await p.waitForFunction(() => !!localStorage.getItem("octo.db.v5"), null, { timeout: 8000 });
  await colors(true);
  await plus();
  await tid("mat-pick-color").waitFor({ timeout: 5000 });
  h.expect(!(await orders()).length, "«+ Заказ» makes no order while a colour is not chosen");
  h.expect(!(await p.getByTestId("mat-make").count()), "no «Сделать заказы» either");
  h.expect(/Выбрать цвет \(1\)/.test(await tid("mat-pick-color").innerText()), "the main step is the colour");
  await h.shot("color-list");
  await tid("mat-pick-color").click();
  await tid("mat-no-color").waitFor({ timeout: 5000 });
  await settle(p, { quietMs: 400 });
  await h.shot("color-window");
  await pressEscUntilClosed(p, h.sheet());

  // a draft made before the item had colours: said under its line, not sent
  await colors(false);
  await plus();
  await tid("mat-make").click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders.some((o) => o.jobId === "j2"), null, { timeout: 5000 });
  const [o] = await orders();
  await colors(true);
  await h.go(`/purchase-order/${o.id}`);
  await tid("po-line-0").waitFor({ timeout: 5000 });
  const at = o.lines.slice().sort((a, b) => a.position - b.position).findIndex((l) => l.catalogItemId === "cat-bracket");
  await tid(`po-line-${at}-color`).waitFor({ timeout: 5000 });
  await tid(`po-line-${at}-color`).scrollIntoViewIfNeeded();
  await settle(p, { quietMs: 400 });
  await h.shot("color-draft");
  h.expect(/Открыть смету/.test(await tid(`po-line-${at}-color`).innerText()), "the need has no colour: chosen in the estimate, not on the line");
  await tid("po-send").locator('[role="button"]').first().click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => /Без цвета/.test(e.innerText)), null, { timeout: 5000 });
  h.expect((await orders())[0].status === "draft", "not sent with a colour not chosen");

  // an earlier order that does not say how much is in it: not «Всё уже заказано» — said, with «Ответить» (rule 33)
  const box = await read();
  box.db.catalog = box.db.catalog.map((c) => (c.id === "cat-bracket" ? { ...c, variants: undefined } : c));
  box.db.purchaseOrders = box.db.purchaseOrders.filter((x) => x.jobId !== "j2").concat([{
    id: "po-earlier", jobId: "j2", supplierId: "sup-hd", status: "sent", revision: 1, fulfillment: "delivery", printPrices: false, taxRatePpm: 102500,
    createdAt: new Date().toISOString(), sentAt: new Date().toISOString(),
    lines: [{ id: "pol-earlier", position: 0, catalogItemId: "cat-bracket", name: "Railing bracket", qty: "1", unit: "box", receivedQty: "0", checkPack: true }],
  }]);
  await h.seed("octo.db.v5", box);
  await plus();
  await tid("mat-waits").waitFor({ timeout: 5000 });
  h.expect(!(await p.getByTestId("mat-all-ordered").count()), "not said as «all ordered»");
  await tid("mat-waits-action").click();
  await tid("mat-earlier").waitFor({ timeout: 5000 });
  await settle(p, { quietMs: 400 });
  await h.shot("waits");
};
