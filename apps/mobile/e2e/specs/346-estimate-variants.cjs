/**
 * e2e 346 — «Варианты для клиента» (DS §8.10, spec 2026-11-12 §11.2.6, #1307 part «г»), every view, by testID:
 * - one option: no options card (DS), «Добавить вариант» in the menu of «слои»;
 * - «Вариант — копия»: a second option with the same list; a change in the copy does not reach the first;
 * - each option's total under the segments, live; a press on a total picks that option;
 * - «?» — five steps and «Общее для всех»;
 * - the copy is made from the settled list: an open blank row is not copied (code review);
 * - «Ещё → Рекомендовать»: «★ рекомендуем» under its total; on another option — it moves there;
 * - «Ещё → Переименовать»: another option's name is refused, a new one is on the segment;
 * - at three the copy is pale and says «Не больше трёх вариантов»;
 * - «Ещё → Удалить»: that option goes; «Вернуть» puts it back at its place with its list and total.
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => vis(sel).count();
  const totals = async () => (await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => (e.textContent || "").replace(/\s+/g, " ").trim())));
  const totalIds = async () => (await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", ""))));
  // #5478: one toast — a plain message waits out the 5 s of «Вернуть» before it comes
  const toastSays = (re) => p.waitForFunction((src) => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => new RegExp(src).test(e.textContent || "")), re.source, { timeout: 12000 });

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  // one option (DS #2350): nothing to choose — no options card; «Добавить вариант» is in the menu of «слои»
  h.expect((await count('[data-testid="est-variants"]')) === 0, "one option: no options card");
  h.expect((await count('[data-testid^="est-var-total-"]')) === 0, "one option: no totals under segments");
  await line.addCustom(h, "Gutter clean (тестовые)", 100);
  await h.shot("one");

  // «Добавить вариант» with a blank row open: the row goes, the copy has only the real line
  await require("../estimateLine.cjs").press(h, "new");
  await vis('[data-testid^="est-collapse-"]').first().waitFor({ timeout: 3000 });
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  await tid("est-var-copy").waitFor({ timeout: 3000 });
  await toastSays(/копия/);
  h.expect((await count('[data-testid^="est-line-"]')) === 1, "the copy has the same one line");
  const [good, better] = await totalIds();
  h.expect(!!good && !!better, "a row for each option");
  h.expect((await totals()).every((x) => /\$100\.00\b/.test(x)), `both totals $100.00 (${await totals()})`);
  h.expect(/Позиции · Better/.test(await tid("est-items-head").innerText()), "the copy «Better» is the one edited");

  // a change in the copy: its total changes while typing, the first stays
  await vis('[data-testid^="est-line-"]').first().click();
  await vis('[data-testid^="est-price-"]').first().locator("input").fill("150");
  await p.waitForFunction((id) => /\$150\.00\b/.test(document.querySelector(`[data-testid="est-var-total-${id}"]`)?.textContent || ""), better, { timeout: 3000 });
  h.expect(/\$100\.00\b/.test(await tid(`est-var-total-${good}`).innerText()), "the first option's total stays $100.00");
  await line.fold(h);
  await h.shot("two");

  // a press on a total picks that option: its own list, $100
  await tid(`est-var-total-${good}`).click();
  await p.waitForFunction(() => /Позиции · Good/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });
  const sum = await vis('[data-testid^="est-sum-"]').first().innerText();
  h.expect(/\$100\.00\b/.test(sum), `«Good» keeps $100.00 (${sum})`);
  h.expect((await count('[data-testid^="est-line-"]')) === 1, "«Good» has one line (the blank row did not stay)");

  // «?» — five steps and what is shared
  await tid("est-var-help").click();
  await tid("est-var-help-sheet").waitFor({ timeout: 3000 });
  for (const n of [1, 2, 3, 4, 5]) h.expect((await count(`[data-testid="est-var-step-${n}"]`)) === 1, `«?» step ${n}`);
  h.expect(/скидка, налог/.test(await tid("est-var-common").innerText()), "«Общее для всех»");
  await h.shot("help");
  // «Понятно» closes it
  await tid("est-var-help-sheet").getByRole("button").last().click();
  await sheetGone(p);

  // «Ещё → Рекомендовать «Good»»: «★ рекомендуем» under its total
  await tid(`est-var-more-${good}`).click();
  await tid("est-var-act-recommend").click();
  await sheetGone(p);
  await tid(`est-var-rec-${good}`).waitFor({ timeout: 3000 });
  h.expect((await count(`[data-testid="est-var-rec-${better}"]`)) === 0, "one recommended");
  // on «Better» — the mark moves there
  await tid(`est-var-total-${better}`).click();
  await p.waitForFunction(() => /Позиции · Better/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });
  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-recommend").click();
  await sheetGone(p);
  await tid(`est-var-rec-${better}`).waitFor({ timeout: 3000 });
  h.expect((await count(`[data-testid="est-var-rec-${good}"]`)) === 0, "the mark moved from «Good» to «Better»");

  // «⋯ → Переименовать»: «Good» is taken; «Premium» is on the row
  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-rename").click();
  const nameField = tid("est-var-rename").locator("input");
  await nameField.waitFor({ timeout: 3000 });
  await nameField.fill("good");
  await tid("est-var-rename-done").getByRole("button").click();
  await toastSays(/уже есть/);
  await nameField.fill("Premium");
  await tid("est-var-rename-done").getByRole("button").click();
  await sheetGone(p);
  await p.waitForFunction(() => /Позиции · Premium/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });
  h.expect(/Premium/.test(await tid(`est-var-row-${better}`).innerText()), "the new name is on the row");

  // a third copy (of «Premium», $150); at three «Добавить вариант» is pale and says why
  await tid("est-var-copy").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-var-total-"]').length === 3, null, { timeout: 3000 });
  const ids3 = await totalIds();
  h.expect(ids3.length === 3, "three options");
  const third = ids3.find((x) => x !== good && x !== better);
  h.expect((await count('[data-testid^="est-var-rec-"]')) === 1 && (await count(`[data-testid="est-var-rec-${better}"]`)) === 1, "the copy does not take «recommended»");
  await tid("est-var-copy").getByRole("button").click();
  await toastSays(/Не больше трёх/);
  await h.shot("three");

  // «⋯ → Удалить» on «Premium» (the middle one): it goes, «Good» and the third stay
  await tid(`est-var-total-${better}`).click();
  await p.waitForFunction(() => /Позиции · Premium/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });
  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-delete").click();
  await sheetGone(p);
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-var-total-${id}"]`), better, { timeout: 3000 });
  h.expect(JSON.stringify(await totalIds()) === JSON.stringify([good, third]), "«Premium» went, the others stay");
  // «Вернуть»: back in the middle, with its $150 and the mark, and it is the one edited again
  h.expect(await line.undo(h), "«Вернуть» pressed");
  await tid(`est-var-total-${better}`).waitFor({ timeout: 3000 });
  h.expect(JSON.stringify(await totalIds()) === JSON.stringify([good, better, third]), "back at its place");
  h.expect(/\$150\.00\b/.test(await tid(`est-var-total-${better}`).innerText()), "with its total");
  h.expect((await count(`[data-testid="est-var-rec-${better}"]`)) === 1, "with its mark");
  await p.waitForFunction(() => /Позиции · Premium/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });

  // code review of #5169: the «⋯» of an option that is NOT the chosen one acts on ITS option («Premium» is chosen, the «⋯» is Good's)
  const act = async (id, a) => {
    await tid(`est-var-more-${id}`).click();
    await tid(`est-var-act-${a}`).click();
    await sheetGone(p);
  };
  const chosen = (name) => p.waitForFunction((n) => (document.querySelector('[data-testid="est-items-head"]')?.textContent || "").includes(`Позиции · ${n}`), name, { timeout: 3000 });
  await act(good, "recommend");
  await tid(`est-var-rec-${good}`).waitFor({ timeout: 3000 });
  h.expect((await count('[data-testid^="est-var-rec-"]')) === 1, "«⋯» of «Good» → recommend: «Good» has the mark, only it");
  await tid(`est-var-more-${good}`).click();
  await tid("est-var-act-rename").click();
  await nameField.waitFor({ timeout: 3000 });
  h.expect((await nameField.inputValue()) === "Good", `«⋯» of «Good» → rename: its own name in the field (${await nameField.inputValue()})`);
  await nameField.fill("Basic");
  await tid("est-var-rename-done").getByRole("button").click();
  await sheetGone(p);
  h.expect(/Basic/.test(await tid(`est-var-row-${good}`).innerText()) && /Premium/.test(await tid(`est-var-row-${better}`).innerText()), "the new name is on «Good», «Premium» keeps its own");
  await chosen("Premium");

  // «Вернуть» of an option that was not chosen: at its place, the chosen one stays — and its open line too
  await act(good, "delete");
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-var-total-${id}"]`), good, { timeout: 3000 });
  h.expect(JSON.stringify(await totalIds()) === JSON.stringify([better, third]), "«⋯» of «Good» → delete: «Good» is gone, not the chosen one");
  await chosen("Premium");
  await vis('[data-testid^="est-line-"]').first().click();
  const openLine = await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid");
  await vis('[data-testid^="est-price-"] input').first().fill("170");
  await line.undo(h);
  await tid(`est-var-total-${good}`).waitFor({ timeout: 3000 });
  h.expect(JSON.stringify(await totalIds()) === JSON.stringify([good, better, third]), "back at its place");
  await chosen("Premium");
  h.expect((await count(`[data-testid="${openLine}"]`)) === 1 && /\$170\.00\b/.test(await tid(`est-var-total-${better}`).innerText()), "the open line stays open, its $170 is in «Premium»");
  await line.fold(h);

  // recommended another one before «Вернуть»: one mark only — the server takes one, two would refuse the whole save
  await act(good, "delete");
  await act(better, "recommend");
  await line.undo(h);
  await tid(`est-var-total-${good}`).waitFor({ timeout: 3000 });
  h.expect((await count('[data-testid^="est-var-rec-"]')) === 1 && (await count(`[data-testid="est-var-rec-${better}"]`)) === 1, "one mark, on the one recommended last");
  // its place is taken by a new copy
  await act(good, "delete");
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-var-total-${id}"]`), good, { timeout: 3000 });
  await tid("est-var-copy").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-var-total-"]').length === 3, null, { timeout: 3000 });
  const extra = (await totalIds()).find((x) => x !== better && x !== third);
  // #5478: one toast — the copy's «Вернуть» took the place of the delete's, so the deleted one cannot come back into a full row
  h.expect((await tid("toast").count()) === 1, "one toast: the copy's");
  h.expect((await totalIds()).length === 3 && !(await totalIds()).includes(good), "three stay, nothing in silence");
  await tid(`est-var-total-${better}`).click();
  await chosen("Premium");

  // down to one: the block goes, the toast says what the client sees; who is left — «Premium» with its $170
  await act(extra, "delete");
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-var-total-${id}"]`), extra, { timeout: 3000 });
  await act(third, "delete");
  await toastSays(/клиент увидит обычную смету/);
  h.expect((await count('[data-testid="est-variants"]')) === 0, "one left: no variants block");
  h.expect(/\$170\.00\b/.test(await vis('[data-testid^="est-sum-"]').first().innerText()), "the one left is «Premium» ($170), the chosen one");
};
