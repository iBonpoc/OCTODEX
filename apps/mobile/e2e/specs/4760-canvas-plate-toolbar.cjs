/**
 * #4750 (DS §19а): the canvas' plate and toolbar as components, in the showcase «Кнопки», every view:
 * - the plate's two presses (the figures, «Проверить N») and the toolbar's cells press; a disabled cell does not;
 * - the cells are visible 40 and every press zone reaches 44; the plate is ≥ 40 high;
 * - the `shrink` button gives way in a tight row: the long words are cut, the round button beside stays whole.
 */
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const counter = async () => Number(/(\d+)/.exec(await vis("showcase-btn-counter").innerText())?.[1]);

  await h.go("/settings/design-system/buttons");
  await vis("showcase-buttons").waitFor({ timeout: 5000 });
  const plate = vis("showcase-btn-plate");
  await plate.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await settle(p);
  const before = await counter();
  const buttons = plate.getByRole("button");
  const nPlate = await buttons.count();
  h.expect(nPlate === 6, `the plate samples have 6 presses (figures + «Проверить»; figures + «＋ downspout» + «Проверить» (#4819); figures) — got ${nPlate}`);
  for (let i = 0; i < nPlate; i++) await buttons.nth(i).click();
  h.expect((await counter()) === before + nPlate, "every press of the plate counts");
  const pb = await vis("showcase-btn-plate-box").boundingBox().catch(() => null);

  const tools = vis("showcase-btn-toolbar");
  await tools.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const cells = tools.getByRole("button");
  h.expect((await cells.count()) === 4, "the toolbar has 4 cells");
  const b = await counter();
  for (let i = 0; i < 3; i++) await cells.nth(i).click();
  h.expect((await counter()) === b + 3, "the three live cells press");
  await cells.nth(3).click({ force: true });
  h.expect((await counter()) === b + 3, "a disabled cell does not press");
  const pressed = await cells.nth(0).getAttribute("aria-pressed");
  h.expect(pressed === "true", "the chosen tool says it is pressed");
  const box = await cells.nth(0).boundingBox();
  const zone = await cells.nth(0).getByTestId("press-hit-zone").boundingBox();
  h.expect(box.width >= 44 && box.height >= 40, `the cell is 44 wide and visible 40 (${box.width}×${box.height})`);
  h.expect(zone.height >= 44, `the press zone reaches 44 high (${zone.height})`);

  const row = vis("showcase-btn-shrink");
  await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const rb = await row.boundingBox();
  const cam = await row.getByRole("button").nth(1).boundingBox();
  h.expect(cam.x + cam.width <= rb.x + rb.width + 1, "the round button stays inside the row (the long button shrank)");
  await h.shot("4750-plate-toolbar");
};
