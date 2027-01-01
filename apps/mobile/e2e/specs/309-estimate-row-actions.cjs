/**
 * e2e 309 — the actions of a FOLDED estimate row on the web: «⋯» next to the row (the web has no swipe), the same list the swipe
 * and the screen reader use (РС-7c2, DS Б13, спека Р2), every view; by testID:
 * - «⋯» is on a folded row and there are no swipe buttons on the web;
 * - «Скрыть» — of a line with a price too (#5571): the row carries «Скрыто от клиента», its sum stays; «Показать» brings it back; at $0 the same;
 * - «Дублировать» adds a copy; «Удалить» removes the row WITHOUT a question and the toast takes it back.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => p.locator(sel).count();
  const rows = () => p.locator('[data-testid^="est-line-"]').locator("visible=true").count();
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);

  await line.addCustom(h, "Courtesy check (тестовые)", 25);
  const id = (await vis('[data-testid^="est-line-"]').first().getAttribute("data-testid")).replace("est-line-", "");
  await tid(`est-line-${id}`).waitFor({ timeout: 3000 });
  h.expect((await count('[data-testid^="est-swipe-"]')) === 0, "the web has no swipe buttons");

  // a priced line hides at once, its sum stays; «Показать» brings it back
  await line.menu(h, id);
  await tid(`est-act-hide-${id}`).click();
  await tid(`est-hidden-${id}`).waitFor({ timeout: 3000 });
  h.expect(/\$25\.00/.test(await tid(`est-sum-${id}`).innerText()), "a priced hidden line keeps its sum");
  await line.menu(h, id);
  await tid(`est-act-show-${id}`).click();
  await p.waitForFunction((i) => document.querySelectorAll(`[data-testid="est-hidden-${i}"]`).length === 0, id, { timeout: 3000 });

  // at $0 it hides and shows again
  await tid(`est-line-${id}`).click();
  await vis(`[data-testid="est-price-${id}"] input`).first().fill("0");
  await line.fold(h);
  await line.menu(h, id);
  await tid(`est-act-hide-${id}`).click();
  await tid(`est-hidden-${id}`).waitFor({ timeout: 3000 });
  await line.menu(h, id);
  h.expect((await count(`[data-testid="est-act-hide-${id}"]`)) === 0, "a hidden line offers «Показать», not «Скрыть»");
  await tid(`est-act-show-${id}`).click();
  await p.waitForFunction((i) => document.querySelectorAll(`[data-testid="est-hidden-${i}"]`).length === 0, id, { timeout: 3000 });

  // «Дублировать», then «Удалить» with no question and «Отменить»
  const n0 = await rows();
  await line.menu(h, id);
  await tid(`est-act-duplicate-${id}`).click();
  await p.waitForFunction((n) => document.querySelectorAll('[data-testid^="est-line-"]').length >= n + 1, n0, { timeout: 3000 });
  const n1 = await rows();
  await line.menu(h, id);
  await tid(`est-act-delete-${id}`).click();
  await p.waitForFunction((n) => document.querySelectorAll('[data-testid^="est-line-"]').length === n - 1, n1, { timeout: 3000 });
  h.expect(await line.undo(h), "«Отменить»: the deleted row is back");
  h.expect((await rows()) === n1, "the row is back after «Отменить»");
};
