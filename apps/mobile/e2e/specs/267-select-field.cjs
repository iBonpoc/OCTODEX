/**
 * SelectField (DS А2, #947), every view — in the showcase (Настройки → Дизайн-система → «Селекторы»):
 * - a row: the label on the left, the value on the right; nothing chosen — «Выберите»;
 * - a tap opens the menu at the row with the choices, the chosen one marked; a pick sets the value and closes it;
 * - Esc closes the menu without a change; an error line stands under the row;
 * - #3635 (DS А2, Б0): six items on a screen 390 high — the whole menu inside it; twelve — the sheet-list, not a menu.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-selectors").waitFor({ timeout: 5000 });
  const chosen = vis("showcase-select-chosen");
  const empty = vis("showcase-select-empty");
  h.expect(/ft/.test(await chosen.innerText()), "the chosen value is on the row");
  h.expect(/Выберите/.test(await empty.innerText()), "nothing chosen: «Выберите»");
  h.expect(/Выберите единицу/.test(await vis("showcase-select-error").innerText()), "the error line is under the row");

  // the web reads the label instead of the button's text: the chosen value is in the name
  h.expect((await chosen.getByRole("button", { name: /Единица.*ft/ }).count()) === 1, "the field's name says the chosen value («Единица, ft»)");
  const rowW = (await chosen.getByRole("button").first().boundingBox()).width;
  await chosen.getByRole("button").first().click();
  const menu = p.getByRole("menu").locator("visible=true").last();
  await menu.waitFor({ timeout: 3000 });
  const menuW = (await menu.boundingBox()).width;
  // DS §9б.4 (#2412): the value menu is as wide as its words — 240…280, never the row's width (was «not narrower than its row», А2)
  h.expect(menuW >= 239 && menuW <= 281 && menuW <= rowW + 1, `the menu is 240…280 wide, not the row's width (${menuW} vs row ${rowW})`);
  const items = menu.getByRole("menuitem");
  h.expect((await items.count()) === 6, `six choices in the menu (${await items.count()})`);
  // the mark is the check icon (react-native-web gives a menu item no aria-selected)
  const CHECK = 'svg path[d^="M5 12.5l4.5 4.5"]';
  h.expect((await menu.getByRole("menuitem", { name: "ft" }).locator(CHECK).count()) === 1, "the chosen one has the check");
  h.expect((await menu.getByRole("menuitem", { name: "m", exact: true }).locator(CHECK).count()) === 0, "the others have none");

  // Esc: closed, nothing changed
  await pressEscUntilClosed(p, menu);
  h.expect(/ft/.test(await chosen.innerText()), "Esc leaves the value as it was");
  await p.waitForFunction(() => { const r = document.querySelector('[data-testid="showcase-select-chosen"]'); return !!r && !!document.activeElement && r.contains(document.activeElement); }, null, { timeout: 3000 });

  // a pick
  await chosen.getByRole("button").first().click();
  const menu2 = p.getByRole("menu").locator("visible=true").last();
  await menu2.waitFor({ timeout: 3000 });
  await menu2.getByRole("menuitem", { name: "m", exact: true }).click();
  await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  await p.waitForFunction(() => /\bm\b/.test(document.querySelector('[data-testid="showcase-select-chosen"]')?.textContent ?? ""), null, { timeout: 3000 });
  h.expect(!/ft/.test(await chosen.innerText()), "the pick replaced the value on the row");

  // the error stands until its own field is chosen; the other fields do not clear it
  const errField = vis("showcase-select-error");
  await empty.getByRole("button").first().click();
  await p.getByRole("menu").locator("visible=true").last().getByRole("menuitem", { name: "in", exact: true }).click();
  await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  h.expect(/Выберите единицу/.test(await errField.innerText()), "choosing in another field does not clear the error");
  await errField.getByRole("button").first().click();
  await p.getByRole("menu").locator("visible=true").last().getByRole("menuitem", { name: "yd", exact: true }).click();
  await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  h.expect(!/Выберите единицу/.test(await errField.innerText()), "choosing in the field itself clears its error");

  // a screen 390 high (a phone on its side), DS А2 / Б0 (#3429, #3635): six items — the whole menu inside the screen;
  // twelve — not a menu but the sheet-list, its last item chosen after a scroll
  const vp = p.viewportSize();
  await p.setViewportSize({ width: vp.width, height: 390 });
  const six = vis("showcase-select-chosen");
  await six.scrollIntoViewIfNeeded();
  await six.getByRole("button").first().click();
  const sm = p.getByRole("menu").locator("visible=true").last();
  await sm.waitFor({ timeout: 3000 });
  const sb = await sm.boundingBox();
  h.expect(sb.y >= 0 && sb.y + sb.height <= 391, `the 6-item menu is inside a 390-high screen (${sb.y}..${sb.y + sb.height})`);
  await pressEscUntilClosed(p, sm);
  const long = vis("showcase-select-long");
  await long.scrollIntoViewIfNeeded();
  h.expect((await vis("showcase-select-long-button").getAttribute("aria-haspopup")) === "dialog", "twelve: the field opens a list, not a menu");
  await long.getByRole("button").first().click();
  await vis("showcase-select-long-picker").waitFor({ timeout: 3000 });
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "twelve: no menu");
  h.expect((await p.getByTestId("showcase-select-long-picker-search").locator("visible=true").count()) === 0, "twelve: no search (it comes from 13)");
  const last = vis("showcase-select-long-picker-a12");
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await p.getByTestId("showcase-select-long-picker").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  await p.waitForFunction(() => /a12/.test(document.querySelector('[data-testid="showcase-select-long"]')?.textContent ?? ""), null, { timeout: 3000 });
  await p.setViewportSize(vp);

};
