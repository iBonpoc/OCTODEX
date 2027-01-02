/**
 * e2e 4416 — the totals' choice «%» «$» and the tax's switch answer a press anywhere on them (founder 15.12: «один сплошной хит бокс, а
 * не только сама точка»; DS §8.7а), every view, by testID:
 * - #5571: two squares 44 × 44 side by side (the totals row stays one line — 820 column 320), no «Выкл.»;
 * - a press at a square's corner picks it: every point of a square is its own (no dead place);
 * - the discount: a press on the chosen one changes nothing (code review of #2454);
 * - the tax (on or off) is a switch (crm-review of #4416): its box is as high as a field and a press anywhere flips it — at the edge too.
 * The presses go by the mouse at points of the box (not `click()` on a zone's centre): what is tested is the dead places.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const totals = require("../estimateTotals.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const checked = async (row, k) => (await tid(`${row}-mode-${k}`).getAttribute("aria-checked")) === "true";
  const waitChecked = (row, k) =>
    p.waitForFunction(([r, m]) => [...document.querySelectorAll(`[data-testid="${r}-mode-${m}"]`)].some((e) => e.offsetParent !== null && e.getAttribute("aria-checked") === "true"), [row, k], { timeout: 3000 });
  const box = (id) => tid(id).boundingBox();
  // a press at a point of the box (fractions of its width and height): the mouse, as a finger lands there
  const pressAt = async (id, fx, fy) => {
    // to the middle of the window: «scroll into view» may leave it under the pinned bar «Итого · Готово» (the press would land there)
    await line.toMiddle(h, tid(id));
    const b = await box(id);
    await p.mouse.click(b.x + Math.min(b.width - 1, Math.max(1, b.width * fx)), b.y + Math.min(b.height - 1, Math.max(1, b.height * fy)));
  };

  await totals.companyCharges(h, 102500);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addCustom(h, "Gutter clean", 100);
  await totals.mode(h, "est-tax-row", "off"); // #5154: the company charges — the estimate starts with its tax; this spec starts without it

  // the discount: two squares, «%» shown chosen while the field is empty
  const d = "est-discount-row";
  await tid(`${d}-mode`).scrollIntoViewIfNeeded();
  for (const k of ["pct", "fixed"]) {
    const b = await box(`${d}-mode-${k}`);
    h.expect(Math.round(b.height) === 44 && Math.round(b.width) === 44, `«${k}» is a square 44 (${Math.round(b.width)} × ${Math.round(b.height)})`);
  }
  const b = await box(`${d}-mode`);
  h.expect(Math.round(b.width) === 92, `the two and the gap (${Math.round(b.width)}: the totals row stays one line)`);
  h.expect(await checked(d, "pct"), "«%» is chosen at first");
  // the top-left corner of «$» — «$»
  await pressAt(`${d}-mode-fixed`, 0.04, 0.04);
  await waitChecked(d, "fixed");
  h.expect(true, "a press at the top-left corner of «$» picks it");
  // the bottom-right corner of «%» — «%»
  await pressAt(`${d}-mode-pct`, 0.96, 0.96);
  await waitChecked(d, "pct");
  h.expect(true, "a press at the bottom-right corner of «%» picks it");
  // a press on the chosen one changes nothing
  await pressAt(`${d}-mode-pct`, 0.9, 0.1);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  h.expect(await checked(d, "pct"), "a press on the chosen «%» changes nothing");
  await h.shot("discount");

  // the tax: on or off — a switch (a press anywhere on its box flips it, above and under the track too)
  const t = "est-tax-row";
  const sw = totals.taxSwitch(p);
  const read = () => sw.getAttribute("aria-checked");
  const turns = (v) => p.waitForFunction((x) => [...document.querySelectorAll('[data-testid="est-tax-row-mode"]')].some((e) => e.offsetParent !== null && e.getAttribute("aria-checked") === x), v, { timeout: 3000 });
  h.expect((await read()) === "false", "the tax's toggle is a switch, read off");
  const tall = p.viewportSize().width < 600 ? 44 : 40; // the height of a field there (DS §9 А5); its zone is 44 on every view
  const swBox = await box(`${t}-mode`);
  h.expect(Math.round(swBox.height) === tall, `the switch's box is ${tall} high (${Math.round(swBox.height)})`);
  // the top edge, above the track — it turns ON
  await pressAt(`${t}-mode`, 0.95, 0.04);
  await turns("true");
  h.expect((await read()) === "true", "a press above the track turns the tax on — the switch reads on");
  await h.shot("tax-on");
  // the bottom edge — off again
  await pressAt(`${t}-mode`, 0.05, 0.96);
  await turns("false");
  h.expect(true, "a press anywhere turns it off again");
  await h.shot("tax");
};
