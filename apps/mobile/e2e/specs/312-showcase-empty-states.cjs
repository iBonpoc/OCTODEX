/**
 * e2e 312 — the empty states in the showcase (DS §13, Н-65), every view, by testID: all five are there with their words;
 * «Сбросить фильтр», «Найдено во «Все» · 3 → Показать» and the way back from «not found» each answer; «Страницы нет» leads home.
 * The state banner (DS Б9, #957): warn — icon, words, its one action answers; info — «Скрыть» hides it, «Показать снова» brings it back.
 * #5562 (founder 31.12, Б9): two kinds — the full banner (the words under the text, both on a plate, the decision left) and the row
 * ~56 (one button at the right, 8 from the frame; a decision there — a «✕» without a plate); corners 12, the mark 20, no «⋯», no «›»;
 * a bigger text — the button goes under the words.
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
  // #5562: both words of a pair on a plate; corners 12; the mark 20; the «✕» has no plate and a zone of 44
  const plain = "rgba(0, 0, 0, 0)";
  // the plate is drawn by an inner box of the button
  const plate = (id) => vis(id).getByRole("button").evaluate((el, none) => [el, ...el.querySelectorAll("*")].map((n) => getComputedStyle(n).backgroundColor).find((x) => x !== none) ?? none, plain);
  h.expect((await plate("showcase-banner-pair-dismiss")) !== plain && (await plate("showcase-banner-pair-action")) !== plain, "both words stand on a plate");
  h.expect((await vis("showcase-banner-warn").evaluate((el) => getComputedStyle(el).borderTopLeftRadius)) === "12px", "corners 12 inside a card too");
  h.expect(Math.abs((await frame("showcase-banner-warn-icon")).width - 20) <= 0.5, "the mark is 20");
  h.expect((await plate("showcase-banner-info-close")) === plain, "the «✕» has no plate");
  h.expect(Math.abs((await frame("showcase-banner-info-close")).width - 44) <= 1, "the «✕» zone is 44");
  // the row: one button at the right, 8 from the frame (+ the hairline), no «⋯», no «›»
  const rowGeom = async (id) => {
    const row = await frame(id);
    const btn = await frame(`${id}-action`);
    h.expect(row.height >= 52 && row.height <= 64, `${id}: a row ~56 (${row.height})`);
    h.expect(btn.y >= row.y && btn.y + btn.height <= row.y + row.height + 0.5, `${id}: the button in the row`);
    return { row, btn };
  };
  const beside = await rowGeom("showcase-banner-word-beside");
  h.expect(Math.abs(beside.row.x + beside.row.width - (beside.btn.x + beside.btn.width) - 9) <= 1.5, `8 from the frame (${beside.row.x + beside.row.width - beside.btn.x - beside.btn.width})`);
  await rowGeom("showcase-banner-lines");
  // two troubles — two lines, whole, «Исправить» at the right
  const y = async (w) => (await vis("showcase-banner-lines").getByText(w, { exact: true }).boundingBox()).y;
  h.expect((await y("Нет цены: 1")) < (await y("Нет себестоимости: 2")), "two facts, two lines");
  await vis("showcase-banner-lines-action").getByRole("button").click();
  h.expect(/Нажато/.test(await last()), `the row's button answers: ${await last()}`);
  h.expect((await p.locator('[data-testid^="showcase-banner-"][data-testid$="-more"], [data-testid^="showcase-banner-"][data-testid$="-chevron"]').count()) === 0, "no «⋯», no «›»");
  // the row with a decision: «Добавить» and a «✕» that is «Оставить так»
  const compact = vis("showcase-banner-compact");
  await compact.waitFor({ timeout: 3000 });
  await rowGeom("showcase-banner-compact");
  h.expect(/Нет фото до начала работ/.test(await compact.innerText()), "the row says its state");
  await vis("showcase-banner-compact-action").getByRole("button", { name: "Добавить" }).click();
  h.expect((await last()).trim() === "Нажато: Добавить", `the row's action answers: ${await last()}`);
  h.expect((await plate("showcase-banner-compact-dismiss")) === plain, "the decision's «✕» has no plate");
  await vis("showcase-banner-compact-dismiss").getByRole("button", { name: "Оставить так" }).click();
  await vis("showcase-banner-dismissed").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("showcase-banner-compact").locator("visible=true").count()) === 0, "put away by the decision");
  // rule 5: the decision is taken back by the toast «Вернуть»
  h.expect(await require("../estimateLine.cjs").undo(h), "the toast «Вернуть» answers (after toastArmMs)");
  await compact.waitFor({ timeout: 3000 });
  await h.shot("banners");
  // a bigger text: the row's button goes under the words, the pair — a column
  await require("../fontScale.cjs").useFontScale(p, 1.35);
  await h.go("/settings/design-system/notices");
  await vis("showcase-banner-word-beside").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => {
    const el = (id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
    const row = el("showcase-banner-word-beside"), btn = el("showcase-banner-word-beside-action");
    const a = el("showcase-banner-pair-action"), d = el("showcase-banner-pair-dismiss");
    return !!row && !!btn && btn.width > row.width - 30 && !!a && !!d && d.y >= a.y + a.height;
  }, null, { timeout: 5000 });
  // #5562: the button under the words has equal sides — with or without «✕» in the row above
  for (const id of ["showcase-banner-word-beside", "showcase-banner-pair"]) {
    const row = await vis(id).boundingBox();
    const first = await vis(id === "showcase-banner-pair" ? `${id}-dismiss` : `${id}-action`).boundingBox();
    const last = await vis(`${id}-action`).boundingBox();
    const left = Math.min(first.x, last.x) - row.x;
    const right = row.x + row.width - Math.max(first.x + first.width, last.x + last.width);
    h.expect(Math.abs(left - right) <= 1, `${id}: the sides of the button under are equal (${left} / ${right})`);
  }
  await h.shot("banners-big");
  await vis("showcase-state-page-home").getByRole("button").click();
  await p.waitForURL((u) => /\/today/.test(u.pathname), { timeout: 8000 });
};
