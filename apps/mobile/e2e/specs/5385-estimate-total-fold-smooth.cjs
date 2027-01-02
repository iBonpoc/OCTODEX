/**
 * e2e 5385 — #5381 (orchestrator 25.12; was #5146 А3, the folding total): the estimate's bottom bar is ALWAYS one size — a compact
 * line «Итого · сумма · ＋ Добавить» over the buttons; scrolling neither shrinks a big sum nor shows a floating «＋». On 375 in
 * Spanish with a tax the sum stands whole under its words (they give way; #5571: «Итого» over the sum, «＋» before them). #5571: the same pinned bar and «＋» on every width; under the
 * lines only «＋ Позиция · Каталог».
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const { settle } = require("../settle.cjs");
  const shown = (id) => p.getByTestId(id).locator("visible=true");
  const box = async (id) => shown(id).first().boundingBox();
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  for (let i = 0; i < 7; i++) await line.addCustom(h, `Line ${i}`, 100);
  h.expect((await shown("est-bar-total").count()) === 1 && (await shown("est-add").count()) === 1, "one pinned bar with «＋»");
  h.expect((await shown("est-add-new").count()) === 1 && (await shown("est-from-template").count()) === 0, "under the lines: «＋ Позиция · Каталог», «Шаблон» only in «＋»");
  await shown("est-add").first().waitFor({ timeout: 3000 });
  const scrollTo = (share) =>
    p.evaluate((share) => {
      const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      const sc = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      sc.scrollTop = Math.round((sc.scrollHeight - sc.clientHeight) * share);
    }, share);
  const sizes = [];
  for (const share of [0, 0.5, 0.2, 0.8, 1]) {
    await scrollTo(share);
    await settle(p, { quietMs: 400 });
    const [bar, sum, add] = [await box("ue-save-bar"), await box("est-bar-total-sum"), await box("est-add")];
    sizes.push([bar.y, bar.height, sum.y, sum.height, add.y].map(Math.round).join("/"));
  }
  h.expect(new Set(sizes).size === 1, `the bar, the sum and «＋ Добавить» never move or change size: ${sizes.join(" | ")}`);
  h.expect((await p.getByTestId("ue-save-total-folded").count()) === 0 && (await p.getByTestId("est-fold-add").count()) === 0, "no folded total, no floating «＋»");

  // 375, Spanish, a tax: «Итого» over the sum — the words give way, the sum is whole
  await p.setViewportSize({ width: 375, height: 812 });
  await h.go("/estimate/e4");
  const db = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  db.db.estimates.find((x) => x.id === "e4").doc.settings.tax = { enabled: true, rateBps: 950, groups: { service: false, labor: false, material: true } };
  await h.seed("octo.db.v5", db);
  await h.seed("octo.lang.v1", "es");
  await line.open(h, "e4");
  await shown("est-bar-total-sum").first().waitFor({ timeout: 8000 });
  await settle(p);
  const [caption, sum, add] = [await box("est-bar-total-caption"), await box("est-bar-total-sum"), await box("est-add")];
  h.expect(sum.y >= caption.y + caption.height - 1 && Math.abs(sum.x - caption.x) < 1, `the sum under its words (${Math.round(caption.y)}/${Math.round(sum.y)})`);
  const send = await box("est-bar-send");
  h.expect(add.x + add.width <= sum.x + 1 && (sum.x + sum.width <= send.x + 1 || sum.y + sum.height <= send.y + 1), "the sum is clear of «＋» and of the button (beside it or over its row)");
  const cut = await shown("est-bar-total-sum").first().evaluate((el) => [el, ...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== "visible"));
  h.expect(!cut, "the sum is not cut");
  await h.shot("375-es");
};
