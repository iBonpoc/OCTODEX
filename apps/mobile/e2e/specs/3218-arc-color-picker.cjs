/**
 * e2e 3218 — the arc colour picker (DS §9б.6а, sample S20, #3218, #3479) in the showcase (Настройки → Дизайн-система → «Селекторы»):
 * ДАНО the palette of 9 with «Musket Brown» in the centre; КОГДА a side card is tapped, the row is dragged, a colour is picked in
 * «Все цвета»; ТОГДА the centre colour (and the screen reader's «Цвет: …, N из 9») follows each time. By testID (rule 19).
 * The finger itself (inertia, rubber band) — unit tests `arcPickerRule.test.ts` and the iPhone check (rule 27).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const label = async () => (await vis("showcase-arc-row").getAttribute("aria-label")) || "";
  const chosen = async () => vis("showcase-arc-value").innerText();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-arc-picker").waitFor({ timeout: 8000 });
  await vis("showcase-arc-row").scrollIntoViewIfNeeded();
  h.expect(/Musket Brown/.test(await chosen()), "starts on Musket Brown");
  h.expect(/Цвет: Musket Brown, 4 из 9/.test(await label()), `the reader hears the colour and its place (${await label()})`);
  // every card has its name under the sample (rule 2, 3rd exception)
  h.expect(/Royal Brown/.test(await vis("showcase-arc-card-royal").innerText()), "the side card shows its name");

  // a tap on the side card brings it to the centre
  await vis("showcase-arc-card-royal").click();
  await p.waitForFunction(() => /Royal Brown, 5 из 9/.test(document.querySelector('[data-testid="showcase-arc-row"]')?.getAttribute("aria-label") || ""), null, { timeout: 4000 });
  h.expect(/Royal Brown/.test(await chosen()), "tap: Royal Brown chosen");

  // a slow drag to the left by about two cards moves the row forward
  const box = await vis("showcase-arc-row").boundingBox();
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width / 2 + 120;
  await p.mouse.move(x0, y);
  await p.mouse.down();
  await p.mouse.move(x0 - 320, y, { steps: 24 });
  await p.mouse.up();
  await p.waitForFunction(() => !/Royal Brown/.test(document.querySelector('[data-testid="showcase-arc-row"]')?.getAttribute("aria-label") || ""), null, { timeout: 4000 });
  const after = await label();
  const n = Number((after.match(/, (\d+) из 9/) || [])[1]);
  h.expect(n >= 6 && n <= 8, `drag left: a later colour in the centre (${after})`);

  // «Все цвета» — the list with samples; a pick sets the centre
  await vis("showcase-arc-all").click();
  const sheet = h.sheet();
  await sheet.waitFor({ timeout: 4000 });
  await sheet.getByText("Almond", { exact: true }).first().click();
  await p.waitForFunction(() => /Almond, 2 из 9/.test(document.querySelector('[data-testid="showcase-arc-row"]')?.getAttribute("aria-label") || ""), null, { timeout: 4000 });
  h.expect(/Almond/.test(await chosen()), "picked in the list: Almond in the centre");
};
