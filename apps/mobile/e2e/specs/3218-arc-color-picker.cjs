/**
 * e2e 3218 — the arc colour picker (DS §9б.6а, sample S20, #3218, #3479, #3555) in the showcase (Настройки → Дизайн-система → «Селекторы»):
 * ДАНО the palette of 11 on the arc with «Musket Brown» chosen; КОГДА a side card is tapped and the row is dragged — ТОГДА only the centre
 * moves (looking), the chosen colour stays; КОГДА «Выбрать «…»» — ТОГДА that colour is chosen (check in the corner); КОГДА «Без покраски» is
 * picked in «Все цвета» — ТОГДА no card is checked and the line above says it; ← → on the web move the centre; КОГДА the centre card is
 * tapped — ТОГДА its full-screen sample (DS Б11) says the name and «Образец цвета», «Выбрать этот цвет» chooses and closes, «Закрыть»
 * closes. By testID (rule 19).
 * The finger itself (inertia, rubber band, ticks) — unit tests `arcPickerRule.test.ts` and the iPhone check (rule 27).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const valueText = async () => (await vis("showcase-arc-row").getAttribute("aria-valuetext")) || "";
  const centreIs = (re) => p.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-testid="showcase-arc-row"]')?.getAttribute("aria-valuetext") || ""), re.source, { timeout: 4000 });
  const chosen = async () => vis("showcase-arc-value").innerText();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-arc-picker").waitFor({ timeout: 8000 });
  await vis("showcase-arc-row").scrollIntoViewIfNeeded();
  h.expect(/Musket Brown, 4 из 11/.test(await valueText()), `the reader hears the colour and its place (${await valueText()})`);
  h.expect((await p.getByTestId("showcase-arc-card-musket-check").count()) === 1, "the chosen card has the check");
  h.expect(/Royal Brown/.test(await vis("showcase-arc-card-royal").innerText()), "every card shows its name");
  h.expect((await p.getByTestId("showcase-arc-card-none").count()) === 0, "«Unpainted» is not on the arc (list only)");

  // a tap on the side card brings it to the centre — looking only, the chosen colour stays
  await vis("showcase-arc-card-royal").click();
  await centreIs(/Royal Brown, 5 из 11/);
  h.expect(/Musket Brown/.test(await chosen()), "tap: still Musket Brown chosen"); // i18n-old: ok (a colour name of the showcase, not the removed settings label)

  // a slow drag to the left moves the row forward
  const box = await vis("showcase-arc-row").boundingBox();
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width / 2 + 100;
  await p.mouse.move(x0, y);
  await p.mouse.down();
  await p.mouse.move(x0 - 300, y, { steps: 24 });
  await p.mouse.up();
  await p.waitForFunction(() => !/Royal Brown/.test(document.querySelector('[data-testid="showcase-arc-row"]')?.getAttribute("aria-valuetext") || ""), null, { timeout: 4000 });
  const after = await valueText();
  const n = Number((after.match(/, (\d+) из 11/) || [])[1]);
  h.expect(n >= 6 && n <= 8, `drag left: a later colour in the centre (${after})`);
  h.expect(/Musket Brown/.test(await chosen()), "drag: still Musket Brown chosen"); // i18n-old: ok (a colour name of the showcase)

  // «Выбрать «…»» chooses the centre
  const name = after.split(",")[0];
  await vis("showcase-arc-choose").click();
  await p.waitForFunction((nm) => (document.querySelector('[data-testid="showcase-arc-value"]')?.textContent || "").includes(nm), name, { timeout: 4000 });
  h.expect((await p.getByTestId(/showcase-arc-card-.*-check/).count()) === 1, "one card checked after «Выбрать»");

  // a tap on the centre card opens its full-screen sample (DS Б11): the fill, the strip with the name, «Закрыть»
  const centreKey = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="showcase-arc-card-"]')].map((e) => e.getAttribute("data-testid")).filter((x) => !/-check$/.test(x)));
  h.expect(centreKey.length > 0, "cards are drawn");
  await vis("showcase-arc-row").focus();
  await p.keyboard.press("ArrowLeft");
  await centreIs(new RegExp(`, ${n - 1} из 11`));
  const centreName = (await valueText()).split(",")[0];
  const centreCard = p.locator('[data-testid^="showcase-arc-card-"]').filter({ hasText: centreName }).locator("visible=true").first();
  await centreCard.click();
  await vis("showcase-arc-sample-strip").waitFor({ timeout: 4000 });
  h.expect((await vis("showcase-arc-sample-strip").innerText()).includes(centreName), "the full-screen sample says the colour's name");
  h.expect(/Образец цвета/.test(await vis("showcase-arc-sample-strip").innerText()), "it says it is a colour sample");
  await h.shot("arc-sample-full");
  // «Выбрать этот цвет» there chooses it and closes
  await vis("showcase-arc-sample-choose").click();
  await p.waitForFunction((nm) => (document.querySelector('[data-testid="showcase-arc-value"]')?.textContent || "").includes(nm), centreName, { timeout: 4000 });
  await p.getByTestId("showcase-arc-sample-strip").waitFor({ state: "detached", timeout: 4000 });
  // and «Закрыть» closes without a change
  await centreCard.click();
  await vis("showcase-arc-sample-close").click();
  await p.getByTestId("showcase-arc-sample-strip").waitFor({ state: "detached", timeout: 4000 });

  // web keys: ← moves the centre back by one
  await vis("showcase-arc-row").focus();
  await p.keyboard.press("ArrowLeft");
  await centreIs(new RegExp(`, ${n - 2} из 11`));

  // «Все цвета» → «Unpainted»: chosen, but not on the arc — no card checked, the line says it
  await vis("showcase-arc-all").click();
  const sheet = h.sheet();
  await sheet.waitFor({ timeout: 4000 });
  await sheet.getByText("Unpainted", { exact: true }).first().click();
  await p.waitForFunction(() => /Unpainted/.test(document.querySelector('[data-testid="showcase-arc-state"]')?.textContent || ""), null, { timeout: 4000 });
  h.expect((await p.getByTestId(/showcase-arc-card-.*-check/).count()) === 0, "no card checked when the choice is off the arc");
};
