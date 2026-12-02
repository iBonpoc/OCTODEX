/**
 * #3231 (two outside UX audits, founder 01.12: «исправляй»):
 * - «Новый расход» opens with no store picked (was «Home Depot»): saved without one, it has no store, and the list names it by its kind;
 * - the stores offered are the company's suppliers and its past stores — no names built into the app;
 * - «Расходы»: the month's line says its sum with «−», as the days and the rows do.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/expense/new");
  await vis("expense-save").first().waitFor({ timeout: 8000 });

  // the stores: shown, none chosen
  const vendor = vis("expense-vendor").first();
  await vendor.waitFor({ timeout: 5000 });
  // the field with a menu (SelectField): its button says what is chosen, «Выберите» when nothing is; a short list — a segment
  // of radios, none of them on
  const button = vendor.getByTestId("expense-vendor-button");
  if (await button.count()) {
    const said = (await button.getAttribute("aria-label")) ?? "";
    h.expect(/, Выберите$/.test(said), `no store picked for the person («${said}»)`);
  } else {
    const radios = vendor.getByRole("radio");
    h.expect((await radios.count()) > 0, "the stores are radios of a segment");
    h.expect((await vendor.locator('[role="radio"][aria-checked="true"]').count()) === 0, "no store picked for the person");
  }
  h.expect(!/Lowe's|ABC Supply|Chevron/.test(await vendor.innerText()), `no built-in store names (${(await vendor.innerText()).replace(/\s+/g, " ")})`);
  await h.shot("expense-new");

  // saved without a store: no store, named by its kind in the list
  await vis("field-amount").locator("input").first().fill("12.34");
  await vis("expense-save").first().click();
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.expenses ?? []).some((y) => y.amountCents === 1234), null, { timeout: 8000 });
  const db = await h.db();
  const x = db.expenses.find((y) => y.amountCents === 1234);
  h.expect(x.vendor === "", `saved without a store (${JSON.stringify(x.vendor)})`);

  await h.go("/money");
  const row = vis(`expense-row-${x.id}`).first();
  await row.waitFor({ timeout: 8000 });
  h.expect(/^Материалы/.test((await row.innerText()).trim()), `the row is named by its kind (${(await row.innerText()).replace(/\s+/g, " ")})`);

  // the month's line: «Декабрь · −$…»
  const list = vis("expenses-list").first();
  const text = await list.innerText();
  const months = text.split("\n").map((s) => s.trim()).filter((s) => /^[А-ЯЁ][а-яё]+\s\d{4}\s·\s/.test(s));
  h.expect(months.length > 0, `a month's line is there (${months.join(" | ")})`);
  h.expect(months.every((m) => /·\s−\$/.test(m)), `the month's sum has its minus (${months.join(" | ")})`);
  await h.shot("expenses-month-minus");
};
