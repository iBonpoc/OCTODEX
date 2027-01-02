/**
 * e2e 5146 п.11 (founder 23.12: «нужно ли 2 раза на него нажать»; also п.3, «не могу нажать на поле»), every view, by testID:
 * a press on the unit sign or the frame's padding of a numeric field puts the cursor in it — «%» of the discount, the tax and the
 * deposit (right), «$» of a fixed discount and of the line's price (left).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const blur = () => p.evaluate(() => document.activeElement?.blur());
  const pressEdges = async (f, what) => {
    for (const side of ["left", "right"]) {
      await blur();
      await require("../estimateLine.cjs").toMiddle(h, f); // not under the pinned bar: a press at a point goes to what lies on top
      const box = await f.boundingBox();
      await p.mouse.click(box.x + (side === "left" ? 5 : box.width - 5), box.y + box.height / 2);
      h.expect(await f.evaluate((el) => el.contains(document.activeElement)), `${what} — a press at the field's ${side} edge puts the cursor in it`);
    }
    await blur();
  };

  const totals = require("../estimateTotals.cjs");
  await totals.companyCharges(h, 102500); // #5154: the tax row is there while the company charges
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await require("../estimateLine.cjs").press(h, "new");
  await p.locator('[data-testid^="est-name-"] textarea:visible').first().fill("Gutter");
  const price = p.locator('[data-testid^="est-price-"]:visible').first();
  await price.locator("input").fill("100");
  await price.locator("input").press("Tab");
  // the frame: the input's parent (the field's testID also holds its caption)
  await pressEdges(price.locator("input").locator(".."), "«$» price of the line");

  for (const row of ["discount", "tax", "deposit"]) {
    await totals.mode(h, `est-${row}-row`, "pct");
    const f = tid(row === "tax" ? "est-tax-rate" : `est-${row}-pct`);
    await f.locator("input").fill("10");
    await f.locator("input").press("Enter");
    await pressEdges(f, `«%» ${row}`);
  }
  await tid("est-discount-row-mode-fixed").click();
  const fixed = tid("est-discount-fixed");
  await fixed.locator("input").fill("5");
  await fixed.locator("input").press("Enter");
  await pressEdges(fixed, "«$» discount");
};
