/**
 * e2e 312 — the empty states in the showcase (DS §13, Н-65), every view, by testID: all five are there with their words;
 * «Сбросить фильтр», «Найдено во «Все» · 3 → Показать» and the way back from «not found» each answer; «Страницы нет» leads home.
 * The state banner (DS Б9, #957): warn — icon, words, its one action answers; info — «Скрыть» hides it, «Показать снова» brings it back.
 * The compact banner (§15.3, #4028): one line 44 with the hint unseen; the warn is put away by «Оставить так» (on the phone in «⋯»,
 * from 820 a word; on the phone the line
 * itself is the action), never by «✕»; the toast «Вернуть» brings it back.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const last = async () => (await vis("showcase-state-pressed").innerText()).replace(/\s+/g, " ");
  await h.go("/settings/design-system/notices");
  await vis("showcase-states").waitFor({ timeout: 8000 });
  for (const [id, re] of [
    ["showcase-state-none", null],
    ["showcase-state-filter", null],
    ["showcase-state-search", null],
    ["showcase-state-notfound", null],
    ["showcase-state-page", null],
  ]) await vis(id).waitFor({ timeout: 3000 });
  const text = (await vis("showcase-states").innerText()).replace(/\s+/g, " ");
  for (const w of ["Смет пока нет", "В этом отборе пусто", "Ничего не нашлось по «Roof»", "Смета не найдена", "Страницы нет"]) h.expect(text.includes(w), `says: ${w}`);
  await vis("showcase-state-filter-reset").getByRole("button").click();
  h.expect(/Сбросить фильтр/.test(await last()), `reset answers: ${await last()}`);
  await vis("showcase-state-search-all").getByRole("button").click();
  h.expect(/Найдено во «Все» · 3/.test(await last()), `show-in-all answers: ${await last()}`);
  await vis("showcase-state-notfound-back").getByRole("button").click();
  h.expect(/К списку смет/.test(await last()), `way back answers: ${await last()}`);
  // the state banner (Б9): warn with one action; info closes with «✕» (only info may)
  await vis("showcase-banner-warn-icon").waitFor({ timeout: 3000 });
  h.expect(/Модуль не подключён — только просмотр/.test(await vis("showcase-banner-warn").innerText()), "the warn banner says its state");
  h.expect((await p.getByTestId("showcase-banner-warn-close").count()) === 0, "a warn banner has no «✕»");
  await vis("showcase-banner-info-close").waitFor({ timeout: 3000 });
  // #5562 (Б9): the words under the text across the whole card — one full width, two equal halves, the decision left
  const frame = async (id) => (await vis(id).boundingBox());
  const card = await frame("showcase-banner-warn");
  const one = await frame("showcase-banner-warn-action");
  h.expect(card.width - one.width <= 28, `one word takes the card's width (${one.width} of ${card.width})`);
  const left = await frame("showcase-banner-pair-dismiss");
  const right = await frame("showcase-banner-pair-action");
  h.expect(Math.abs(left.width - right.width) <= 1 && Math.abs(left.y - right.y) <= 1 && left.x < right.x, `two equal words in a row, the decision left (${left.x}+${left.width}, ${right.x}+${right.width})`);
  await vis("showcase-banner-warn-action").getByRole("button", { name: "Подключить" }).click();
  h.expect((await last()).trim() === "Нажато: Подключить", `the banner's action answers: ${await last()}`);
  await vis("showcase-banner-info-close").getByRole("button", { name: "Скрыть" }).click();
  await vis("showcase-banner-closed").waitFor({ timeout: 3000 });
  await vis("showcase-banner-closed").getByRole("button", { name: "Показать снова" }).click();
  await vis("showcase-banner-info").waitFor({ timeout: 3000 });
  // the compact banner (§15.3, #4028): one line 44, «Оставить так» puts the warn away — in «⋯» on the phone, a word from 820
  const compact = vis("showcase-banner-compact");
  await compact.waitFor({ timeout: 3000 });
  const box = await compact.boundingBox();
  h.expect(box && box.height <= 46, `the compact banner is one line 44: ${box && box.height}`);
  h.expect(/Нет фото до начала работ/.test(await compact.innerText()), "the compact banner says its state");
  h.expect((await p.getByTestId("showcase-banner-compact-close").count()) === 0, "a compact warn has no «✕»");
  const phone = (await p.getByTestId("showcase-banner-compact-more").locator("visible=true").count()) > 0;
  if (phone) {
    // the phone: the title keeps the line (no word next to it), a press on the line is the action, «⋯» holds both words
    h.expect(/Нет фото до начала работ/.test(await compact.innerText()) && !/Добавить/.test(await compact.innerText()), "the title is whole, no word next to it");
    await compact.click({ position: { x: 60, y: 20 } });
    h.expect((await last()).trim() === "Нажато: Добавить", `a press on the line is the action: ${await last()}`);
    await vis("showcase-banner-compact-more").getByRole("button").click();
    await vis("showcase-banner-compact-action").waitFor({ timeout: 3000 });
    await vis("showcase-banner-compact-dismiss").click();
  } else {
    await vis("showcase-banner-compact-action").getByRole("button", { name: "Добавить" }).click();
    h.expect((await last()).trim() === "Нажато: Добавить", `the compact action answers: ${await last()}`);
    await vis("showcase-banner-compact-dismiss").getByRole("button", { name: "Оставить так" }).click();
  }
  await vis("showcase-banner-dismissed").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("showcase-banner-compact").locator("visible=true").count()) === 0, "put away by the decision");
  // rule 5: the decision is taken back by the toast «Вернуть»
  h.expect(await require("../estimateLine.cjs").undo(h), "the toast «Вернуть» answers (after toastArmMs)");
  await compact.waitFor({ timeout: 3000 });
  await h.shot("banners");
  await vis("showcase-state-page-home").getByRole("button").click();
  await p.waitForURL((u) => /\/today/.test(u.pathname), { timeout: 8000 });
};
