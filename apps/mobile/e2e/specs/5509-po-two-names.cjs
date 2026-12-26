/**
 * e2e 5487 (review) — two lines of an order read the same, the thickness tells them apart. Every view; by testID.
 * - С1: sent — the word is recorded with the order: the item corrected or removed in the price list afterwards, the order reads as it went;
 * - С2: «Отметить получение» — each line says its word, and the warning about more than ordered names it.
 */
const { chooseWay, step } = require("../poSend.cjs");
const KEY = "octo.db.v5";
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const press = (id) => tid(id).locator('[role="button"]').first().click();
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  const paint = { part: "end_cap", profile: "k", size: "5", color: "white", finish: "painted", material: "aluminum" };
  const name = "End Cap · 5″ · K-Style · Aluminum";
  const cap = (id, gauge) => ({ id, kind: "material", name, unit: "ea", priceCents: 500, costCents: 100, attributes: { ...paint, gauge } });
  const line = (i, item) => ({ id: `t${i}`, position: i, catalogItemId: item, name, unit: "ea", qty: "1", receivedQty: "0", checkPack: false, costCents: 100 });

  await h.go("/today");
  const box = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  box.db.catalog = [...box.db.catalog, cap("e2e-cap32", ".032"), cap("e2e-cap27", ".027")];
  box.db.purchaseOrders = [...(box.db.purchaseOrders ?? []), { id: "po-two", supplierId: "sup-hd", jobId: "j2", status: "draft", revision: 0, rowVersion: 2, fulfillment: "pickup", printPrices: false, taxRatePpm: 102500, createdAt: new Date().toISOString(), lines: [line(0, "e2e-cap32"), line(1, "e2e-cap27")] }];
  await h.seed(KEY, box);

  // С1
  await h.go("/purchase-order/po-two");
  await tid("po-line-0").waitFor({ timeout: 8000 });
  h.expect((await text("po-line-0")).includes(".032") && (await text("po-line-1")).includes(".027"), "С1: the draft says the two apart");
  await press("po-send");
  await step(p, "pick");
  await chooseWay(p, "phone");
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.purchaseOrders.find((o) => o.id === "po-two").status === "sent", KEY, { timeout: 6000 });
  const sent = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  sent.db.catalog = sent.db.catalog.filter((c) => c.id !== "e2e-cap27").map((c) => (c.id === "e2e-cap32" ? { ...c, attributes: { ...c.attributes, gauge: ".040" } } : c));
  await h.seed(KEY, sent);
  await h.go("/purchase-order/po-two");
  await tid("po-line-0").waitFor({ timeout: 8000 });
  h.expect((await text("po-line-0")).includes(".032") && !(await text("po-line-0")).includes(".040"), `С1: a corrected thickness does not rewrite the sent order (${await text("po-line-0")})`);
  h.expect((await text("po-line-1")).includes(".027"), `С1: a removed item — the line still says its word (${await text("po-line-1")})`);
  await h.shot("sent");

  // С2
  await press("po-receive");
  await tid("po-recv-1").waitFor({ timeout: 6000 });
  h.expect((await text("po-recv-0")).includes(".032") && !(await text("po-recv-0")).includes(".027"), `С2: the first line of the receiving (${await text("po-recv-0")})`);
  h.expect((await text("po-recv-1")).includes(".027") && !(await text("po-recv-1")).includes(".032"), `С2: the second (${await text("po-recv-1")})`);
  await h.shot("receiving");
  await tid("po-recv-1").locator("input").first().fill("3");
  await press("po-recv-save");
  await tid("po-recv-over-ok").waitFor({ timeout: 6000 });
  const over = (await p.getByTestId("po-recv-over").first().innerText().catch(async () => p.locator("body").innerText())).replace(/\u00a0/g, " ");
  h.expect(over.includes(`${name} · 0.027″`), `С2: the warning names the line with its word (${over.slice(-400)})`);
  await press("po-recv-over-back").catch(() => tid("po-recv-over-back").click());
};
