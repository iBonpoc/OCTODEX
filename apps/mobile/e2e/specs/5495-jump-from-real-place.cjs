/**
 * e2e #5495: a jump of the page (`scrollToNode`: a new option's card, a problem's line, a missing field) is counted from where the
 * page IS. It was counted from the last scroll event: an event still on its way (a loaded machine, a finger a moment ago) and the
 * jump threw the page elsewhere. Here the events are held back altogether — the page moves, the app has not heard — and
 * «Добавить вариант» must still bring the options card under the header.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const vis = (sel) => p.locator(sel).locator("visible=true");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await line.ready(h);
  for (let i = 0; i < 8; i++) await line.addCustom(h, `Line ${i}`, 10);
  // the app has heard the page is down (eight lines were added at its end); the page goes to its top — and this it does not hear
  await vis('[data-testid^="est-line-"]').first().evaluate(async (el) => {
    addEventListener("scroll", (e) => e.stopImmediatePropagation(), true);
    let e = el;
    while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
    e.scrollTop = 0;
  });
  await line.addOption(h);
  const card = vis('[data-testid="est-variants"]').first();
  await card.waitFor({ timeout: 3000 });
  // the jump is made a frame and two measures later: waited for by the page having moved from its top
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-line-"]')].some((el) => {
    let e = el.offsetParent && el;
    while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
    return e && e.scrollTop > 0;
  }), null, { timeout: 4000 });
  const top = await card.evaluate((e) => Math.round(e.getBoundingClientRect().top));
  h.expect(top > 0 && top < 422, `the new option's card stands under the header (top ${top})`);
};
