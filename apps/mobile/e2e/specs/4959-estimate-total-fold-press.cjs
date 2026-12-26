/**
 * e2e 4959 — a press on the bar's own control while the page is still scrolling acts at once and stays (#4959: the press looked lost).
 * Since #5381 nothing in the bar folds; the control is «＋ Добавить» (a phone): its menu opens during a smooth scroll and is still there after it.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const shown = (id) => p.getByTestId(id).locator("visible=true");
  if (h.layout.width >= 600) return; // from 820 there is no pinned bar
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  for (let i = 0; i < 8; i++) await line.addCustom(h, `Line ${i}`, 100);
  await shown("est-add").first().waitFor({ timeout: 3000 });
  await p.evaluate(() => {
    const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    const sc = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    sc.scrollTop = sc.scrollHeight;
    let y = sc.scrollTop;
    let n = 0;
    const step = () => {
      sc.scrollTop = y -= 6;
      if (++n < 40) requestAnimationFrame(step);
    };
    step();
  });
  await shown("est-add").first().click();
  await shown("est-add-menu-new").first().waitFor({ timeout: 3000 });
  await require("../settle.cjs").settle(p, { quietMs: 500 });
  h.expect((await shown("est-add-menu-new").count()) === 1, "one press: the menu is open and stays open");
};
