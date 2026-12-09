/**
 * Chips of a choice never wrap (DS А2, #1095), every view:
 * - the showcase (#3571, DS А1 / А2 / А1в): a view of three — a segment, all three tabs on one line; a value of six — a field with a menu, no chips;
 * - «Новый расход»: «Где купили», «Категория», «К какой работе» are fields with a menu (five options and more);
 *   a pick sets the value on the row.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/selectors");
  await vis("showcase-selectors").waitFor({ timeout: 5000 });
  const few = vis("showcase-choice-few");
  const tabs = few.getByRole("tab");
  h.expect((await tabs.count()) === 3, "a view of three: three segments");
  const ys = await tabs.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  h.expect(ys.every((y) => y === ys[0]), `the segment is one line (${ys.join(",")})`);
  h.expect((await p.getByTestId("showcase-selectors").locator("visible=true").first().getByRole("radio").count()) === 0, "no chips choose a value anywhere in «Селекторы»");
  h.expect((await vis("showcase-choice-many").getByRole("button").count()) === 1, "six options: one field");

  // under <ReadOnly> a field does not open (#1095 review: the settings only the director changes)
  const ro = vis("showcase-select-readonly");
  await ro.getByRole("button").first().click({ force: true }).catch(() => {});
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "a read-only field does not open its menu");

  await h.go("/expense/new");
  for (const id of ["expense-vendor", "expense-category", "expense-job"]) {
    h.expect((await vis(`${id}-button`).count()) === 1, `${id} is a field`);
  }
  h.expect((await p.getByRole("radio").locator("visible=true").count()) === 0, "no chips on «Новый расход»");
  await vis("expense-category-button").click();
  await p.getByTestId("expense-category-fuel").locator("visible=true").last().click();
  await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  await p.waitForFunction(() => /Бензин/.test(document.querySelector('[data-testid="expense-category-button"]')?.getAttribute("aria-label") ?? ""), null, { timeout: 3000 });
};
