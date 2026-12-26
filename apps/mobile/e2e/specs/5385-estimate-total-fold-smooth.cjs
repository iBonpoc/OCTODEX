/**
 * e2e 5385 — #5381 (orchestrator 25.12; was #5146 А3, the folding total): the estimate's bottom bar is ALWAYS one size — a compact
 * line «Итого · сумма · ＋ Добавить» over the buttons; scrolling neither shrinks a big sum nor shows a floating «＋». On 375 in
 * Spanish with a tax the sum stays on the line of its words (they give way). From 820 there is no pinned bar and no «＋ Добавить»: the four ways
 * to add stand under the lines.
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
  if (h.layout.width >= 600) {
    h.expect((await shown("est-bar-total").count()) === 0 && (await shown("est-add").count()) === 0, "from 820 there is no pinned bar");
    h.expect((await shown("est-add-new").count()) === 1 && (await shown("est-from-template").count()) === 1, "the four stand under the lines");
    return;
  }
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

  // 375, Spanish, a tax: one line — the words give way, the sum is whole
  await p.setViewportSize({ width: 375, height: 812 });
  await h.go("/estimate/e4");
  const db = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  db.db.estimates.find((x) => x.id === "e4").doc.settings.tax = { enabled: true, rateBps: 950, groups: { service: false, labor: false, material: true } };
  await h.seed("octo.db.v5", db);
  await h.seed("octo.lang.v1", "es");
  await h.go("/estimate/new?id=e4");
  await shown("est-bar-total-sum").first().waitFor({ timeout: 8000 });
  await settle(p);
  const [caption, sum, add] = [await box("est-bar-total-caption"), await box("est-bar-total-sum"), await box("est-add")];
  h.expect(sum.y < caption.y + caption.height && sum.x >= caption.x + caption.width - 1, `the sum on the line of its words (${Math.round(caption.y)}/${Math.round(sum.y)})`);
  h.expect(sum.x + sum.width <= add.x + 1, "the sum is clear of «＋ Добавить»");
  const cut = await shown("est-bar-total-sum").first().evaluate((el) => [el, ...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== "visible"));
  h.expect(!cut, "the sum is not cut");
  await h.shot("375-es");
};
