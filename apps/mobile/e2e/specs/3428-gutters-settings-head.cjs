/**
 * e2e 3428 — the header of a Gutters settings page stays at the top while the page scrolls (#4463: the root is six rows now — the
 * longest page, «Дополнительно», is the one that scrolls) (#3428: on the web at 390 it was gone after a
 * scroll — the «‹» hung on a card's edge under a cut band). Scrolled to the bottom of the page: the title «Настройки Gutters» is seen in
 * the top band (its centre is the title itself, nothing over it), the «‹» beside it. Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/settings-more");
  await tid("gset-page-more").waitFor({ timeout: 8000 });
  const TITLE = "Дополнительно";

  // the header's title, where it is seen on the screen now, and whether it is the thing at its own centre (not covered)
  const title = () =>
    p.evaluate((name) => {
      const els = [...document.querySelectorAll("body *")].filter((e) => e.childElementCount === 0 && (e.textContent || "").trim() === name && e.getClientRects().length);
      const seen = els
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.bottom > 0 && r.top < 80 && r.width > 0)
        .map(({ e, r }) => {
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), free: !!at && (at === e || e.contains(at) || at.contains(e)) };
        });
      return seen.find((x) => x.free) || seen[0] || null;
    }, TITLE);
  const before = await title();
  h.expect(!!before && before.free, `the title at the top before scrolling (${JSON.stringify(before)})`);

  // to the bottom of the page: its last part in sight
  await tid("gset-use-anchor").scrollIntoViewIfNeeded();
  await p.waitForFunction(() => {
    const e = [...document.querySelectorAll('[data-testid="gset-use-anchor"]')].find((x) => x.getClientRects().length);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  }, null, { timeout: 5000 });
  let after = null;
  for (let i = 0; i < 30 && !(after && after.free && after.top >= 0 && after.bottom <= 80); i++) {
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    after = await title();
  }
  h.expect(!!after && after.free && after.top >= 0 && after.bottom <= 80, `#3428: after scrolling to the bottom the title «${TITLE}» is seen at the top, nothing over it (${JSON.stringify(after)})`);
  h.expect((await p.getByTestId("screen-back").or(p.getByRole("button", { name: /^Назад/ })).locator("visible=true").count()) > 0, "the «‹» is there");
  await h.shot("scrolled");
};
