/**
 * e2e 4959 — a press on «Итого» while the page is still scrolling (the total folding into one line, #2363 q72, #5146 А3) opens it at once
 * and it STAYS open: before, the rest of the same scroll folded it again right under the finger (the press looked lost, #4959).
 * The scroll is a smooth one, still running when the folded total is pressed. A NEW scroll after it folds the card as before.
 * The bar folds only where it is pinned (390); 820 / 1280 have nothing to fold.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const shown = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await shown("est-add-new").first().waitFor({ timeout: 8000 });
  for (let i = 0; i < 8; i++) await line.addCustom(h, `Line ${i}`, 100);
  // the page's scroller: the tallest one that scrolls. Its offset is set by `scrollTop` — react-native-web puts its own
  // `scrollTo` on the node, not the browser's
  const top = (y) =>
    p.evaluate((y) => {
      const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      const sc = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      window.__sc4959 = sc;
      sc.scrollTop = y === "mid" ? Math.round((sc.scrollHeight - sc.clientHeight) * 0.8) : y;
    }, y);
  const still = () =>
    p.waitForFunction(() => {
      const y = window.__sc4959.scrollTop;
      const same = window.__y4959 === y;
      window.__y4959 = y;
      return same;
    }, null, { polling: 200, timeout: 8000 });
  await top(0);
  await still();
  if (h.layout.width !== 390) {
    await top("mid");
    await still();
    h.expect((await shown("ue-save-total-folded").count()) === 0, "from 820 the total does not fold");
    return;
  }
  h.expect((await shown("ue-save-total-folded").count()) === 0, "at the top «Итого» is open");
  // the scroll of a flick: a few points every frame, still running when the folded total is pressed (the page drives it)
  const target = await p.evaluate(() => {
    const sc = window.__sc4959;
    const to = Math.round((sc.scrollHeight - sc.clientHeight) * 0.8);
    const step = () => {
      sc.scrollTop = Math.min(to, sc.scrollTop + 4);
      if (sc.scrollTop < to - 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return to;
  });
  const folded = shown("ue-save-total-folded").first();
  await folded.waitFor({ timeout: 5000 });
  const r = await folded.boundingBox();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  const at = await p.evaluate(() => window.__sc4959.scrollTop);
  h.expect(at < target - 100, `the page is still scrolling at the press (${at} of ${target})`);
  await p.waitForFunction((to) => window.__sc4959.scrollTop >= to - 1, target, { timeout: 8000 });
  await still();
  h.expect((await shown("ue-save-total-folded").count()) === 0 && (await shown("ue-save").count()) === 1, "one press: «Итого · Готово» is open and stays open");
  await h.shot("open");
  // a NEW scroll folds it again, as before — new: the page has stood longer than `totalFold.quiet` (400 ms)
  await p.waitForFunction((till) => Date.now() > till, await p.evaluate(() => Date.now() + 600), { timeout: 3000 });
  await top(target - 200);
  await still();
  await top(target - 100);
  await p.getByTestId("ue-save-total-folded").waitFor({ timeout: 3000 });
  h.expect(true, "a new scroll down folds «Итого» again");
};
