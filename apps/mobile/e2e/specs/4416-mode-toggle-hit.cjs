/**
 * e2e 4416 — the totals' toggle «% · Выкл. · $» answers a press anywhere on it (founder 15.12: «один сплошной хит бокс, а не только
 * сама точка»; DS §8.7а), every view, by testID:
 * - the toggle's box is 44 high and no wider than its track (the totals row stays one line — 820 column 320);
 * - a press at the box's top-left corner (above the 30 track) picks «%», at the bottom of the seam between «%» and «Выкл.» — «Выкл.»,
 *   at the right end — «$»: every point of the box picks the position under it (no dead place);
 * - the discount (three positions): a press on the chosen one changes nothing (segments, code review of #2454);
 * - the tax (two positions) is a switch (crm-review of #4416): a press anywhere flips it — even on the chosen half, at the box's edge.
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
  const box = async (row) => {
    const b = await tid(`${row}-mode`).boundingBox();
    return b;
  };
  // a press at a point of the box (fractions of its width and height): the mouse, as a finger lands there
  const pressAt = async (row, fx, fy) => {
    // to the middle of the window: «scroll into view» may leave it under the pinned bar «Итого · Готово» (the press would land there)
    await line.toMiddle(h, tid(`${row}-mode`));
    const b = await box(row);
    await p.mouse.click(b.x + Math.min(b.width - 1, Math.max(1, b.width * fx)), b.y + Math.min(b.height - 1, Math.max(1, b.height * fy)));
  };

  await totals.companyCharges(h, 102500);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Gutter clean", 100);
  await totals.mode(h, "est-tax-row", "off"); // #5154: the company charges — the estimate starts with its tax; this spec starts without it

  // the discount: three positions, off at first
  const d = "est-discount-row";
  await tid(`${d}-mode`).scrollIntoViewIfNeeded();
  const b = await box(d);
  h.expect(Math.round(b.height) === 44, `the toggle's box is 44 high (${Math.round(b.height)})`);
  h.expect(Math.round(b.width) === 90, `no wider than its track (${Math.round(b.width)}: the totals row stays one line)`);
  h.expect(await checked(d, "off"), "the discount starts off");
  // the top-left corner, above the 30 track — «%»
  await pressAt(d, 0.02, 0.04);
  await waitChecked(d, "pct");
  h.expect(true, "a press at the top-left corner (above the track) picks «%»");
  // just right of the seam between «%» and «Выкл.», at the bottom edge — «Выкл.»
  await pressAt(d, 1 / 3 + 0.02, 0.96);
  await waitChecked(d, "off");
  h.expect(true, "a press at the bottom of the seam picks «Выкл.»");
  // the right end — «$»
  await pressAt(d, 0.99, 0.5);
  await waitChecked(d, "fixed");
  h.expect(true, "a press at the right end picks «$»");
  // a press on the chosen one changes nothing
  await pressAt(d, 0.9, 0.1);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  h.expect(await checked(d, "fixed"), "a press on the chosen «$» changes nothing");
  await h.shot("discount");

  // the tax: two positions — a switch (a press anywhere flips it, the chosen half too)
  const t = "est-tax-row";
  h.expect(await checked(t, "off"), "the tax starts off");
  h.expect((await tid(`${t}-mode`).getAttribute("role")) === "switch" && (await tid(`${t}-mode`).getAttribute("aria-checked")) === "false", "the tax's toggle is a switch, read off");
  // the right half («Выкл.», the chosen one) at its top edge, above the track — it turns ON
  await pressAt(t, 0.95, 0.04);
  await waitChecked(t, "pct");
  h.expect((await tid(`${t}-mode`).getAttribute("aria-checked")) === "true", "a press on the chosen half turns the tax on — the switch reads on");
  await h.shot("tax-on");
  // the left half («%», now the chosen one) at its bottom edge — off again
  await pressAt(t, 0.05, 0.96);
  await waitChecked(t, "off");
  h.expect(true, "a press anywhere turns it off again");
  await h.shot("tax");
};
