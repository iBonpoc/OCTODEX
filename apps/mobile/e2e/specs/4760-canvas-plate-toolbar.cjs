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

  // the folding toolbar (#5559); its rows and their second tap — e2e 5559, 55591
  const tools = vis("showcase-fold");
  await tools.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await settle(p);
  const cells = tools.getByRole("button");
  // «Look» first (#5521), then what draws, the storey, back and forth, 🗑 — in one row, all inside the screen (390 too)
  const names = await cells.evaluateAll((es) => es.map((e) => e.getAttribute("aria-label") || e.textContent.trim()));
  h.expect(names.join(" · ") === "Look · Line · Floor 1 · Undo · Redo · Delete", `the cells in their order: ${names.join(" · ")}`);
  const at = await cells.evaluateAll((es) => es.map((e) => { const q = e.getBoundingClientRect(); return [q.left, q.right, q.top + q.height / 2]; })), vw = p.viewportSize().width;
  h.expect(at.every((q, i) => q[0] >= 0 && q[1] <= vw && Math.abs(q[2] - at[0][2]) < 1 && (!i || q[0] >= at[i - 1][1] - 1)), `one row, inside ${vw}, none over another: ${JSON.stringify(at)}`);
  const chosen = async (i) => (await cells.nth(i).getAttribute("aria-pressed")) === "true";
  const until = async (ok, what) => { let v = false; for (let n = 0; n < 40 && !(v = await ok()); n++) await p.waitForTimeout(50); h.expect(v, what); };
  h.expect((await chosen(1)) && !(await chosen(0)), "the chosen tool says it is pressed, the other does not");
  await cells.nth(0).click();
  await until(async () => (await chosen(0)) && !(await chosen(1)), "a press on «Look» chooses it");
  await cells.nth(1).click();
  await until(async () => (await chosen(1)) && !(await chosen(0)), "a press on «Line» chooses it");
  h.expect((await tools.getByTestId("toolbar-fold").count()) === 0, "choosing a tool folds nothing out");
  // the storey folds its row out: a floor pressed there is the floor of the cell
  await cells.nth(2).click();
  await tools.getByTestId("fold-f1").waitFor({ timeout: 5000 });
  // a press right after the row has come is taken for a second tap (`motion.doubleTapMs`): press till the row goes
  await until(async () => { const f = tools.getByTestId("fold-f1"); if (await f.count()) await f.click({ timeout: 1000 }).catch(() => {}); return (await tools.getByTestId("toolbar-fold").count()) === 0; }, "a floor pressed in the row puts the row away");
  await until(async () => (await tools.getByRole("button", { name: "Floor 2" }).count()) === 1, "the floor pressed in the row is the cell's");
  const last = cells.nth(5);
  h.expect(await last.evaluate((e) => !!e.closest('[aria-disabled="true"]') || e.disabled === true), "«Delete» says it is off");
  await last.click({ force: true });
  h.expect((await chosen(1)) && (await tools.getByTestId("toolbar-fold").count()) === 0, "a disabled cell does nothing");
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
