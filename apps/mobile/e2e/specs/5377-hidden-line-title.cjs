/**
 * e2e 5377 — a line hidden from the client never names the estimate the client reads (/p/, PDF, job, invoice), every view.
 * С1 ДАНО новая смета без названия, позиции «Gutter cleaning» ($150) и «Secret 5377» ($0), сохранена — названа по обеим;
 *    КОГДА вторую скрывают от клиента («⋯») и нажимают «Готово»;
 *    ТОГДА в названии сохранённой сметы её нет.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const named = (text) => p.waitForFunction((t) => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.some((e) => e.title === t), text, { timeout: 8000 });
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Gutter cleaning", 150);
  await line.addCustom(h, "Secret 5377", 0);
  await tid("ue-save").click();
  await named("Gutter cleaning, Secret 5377");
  const est = (await h.db()).estimates.find((e) => e.title === "Gutter cleaning, Secret 5377");
  const id = est.doc.options[0].lines[1].id;

  await h.go(`/estimate/new?id=${est.id}`);
  await tid(`est-line-${id}`).click();
  await vis(`[data-testid="est-collapse-${id}"]`).first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await line.menu(h, id);
  await tid(`est-act-hide-${id}`).click();
  await line.fold(h);
  await tid("ue-save").click();
  await named("Gutter cleaning");
  await h.shot("saved");
};
