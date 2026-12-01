const { planMasterChosen } = require("../planFilters.cjs");
/**
 * #3236 (two outside UX audits, founder 01.12: «исправляй»; DS §9 А11, Б1): the filters sheet of every FilterBar —
 * the pinned «Показать N» at the bottom (was «Готово» in the body, on the left); «Сбросить» — the header's tertiary word on the left,
 * always in its place, dim with nothing on (was a body button that came only with something on). Shown on «План», every view.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (loc) => loc.locator("visible=true");
  const sheet = () => h.sheet();
  await h.seed("octo.planWho.v1", "all");
  await h.go("/plan");
  await vis(p.getByTestId("plan")).first().waitFor();
  const got = vis(p.getByRole("button", { name: "Понятно", exact: true }));
  // optional: the first-visit hint of the screen shows once per device — close it only when it is there (#800)
  if (await got.count()) { await got.first().click(); await got.first().waitFor({ state: "hidden", timeout: 3000 }); }

  const open = async () => {
    const icon = vis(p.getByTestId("plan-filters"));
    if (await icon.count()) await icon.first().click();
    else await vis(p.getByTestId("filter-group-people")).first().click();
    await sheet().getByTestId("filter-done").waitFor({ timeout: 5000 });
  };
  const done = () => sheet().getByTestId("filter-done").getByRole("button");
  const reset = () => sheet().getByTestId("filter-reset").getByRole("button");
  const shownN = async () => Number(((await done().innerText()).match(/^Показать (\d+)$/) ?? [])[1] ?? NaN);

  await open();
  h.expect(/^Показать \d+$/.test((await done().innerText()).trim()), `the pinned button says «Показать N» (${await done().innerText()})`);
  const all = await shownN();
  // the pinned bar is below the rows: the button is the sheet's last thing, under the last option
  const rows = sheet().getByRole("radio");
  const lastRow = await rows.last().boundingBox();
  const btn = await done().boundingBox();
  h.expect(!!lastRow && !!btn && btn.y >= lastRow.y + lastRow.height, "«Показать N» stands under the options (the pinned bar)");
  h.expect((await reset().count()) === 1, "«Сбросить» is in the header with nothing on");
  h.expect((await reset().getAttribute("aria-disabled")) === "true", "… dim: nothing to reset");
  const title = await sheet().getByTestId("sheet-title").boundingBox();
  const rb = await reset().boundingBox();
  h.expect(!!title && !!rb && rb.x < title.x, "«Сбросить» is on the left of the title");
  h.expect((await sheet().getByText("Готово", { exact: true }).count()) === 0, "no «Готово» in the body");
  await h.shot("plan-filters-nothing-on");

  // a person on: «Сбросить» comes alive, the number follows what the Plan shows
  await rows.first().click();
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('[aria-modal="true"] [data-testid="filter-reset"] [role="button"]')].pop();
    return b && b.getAttribute("aria-disabled") !== "true";
  }, null, { timeout: 5000 });
  const one = await shownN();
  h.expect(Number.isFinite(one) && one <= all, `«Показать N» follows the filter (${all} → ${one})`);
  await h.shot("plan-filters-one-on");
  await reset().click();
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('[aria-modal="true"] [data-testid="filter-reset"] [role="button"]')].pop();
    return b && b.getAttribute("aria-disabled") === "true";
  }, null, { timeout: 5000 });
  h.expect((await shownN()) === all, `«Сбросить» brings everyone back (${await shownN()} = ${all}), the sheet stays open`);

  // pick again, «Показать N» applies and closes
  await rows.first().click();
  await done().click();
  await p.waitForFunction(() => !document.querySelector('[aria-modal="true"] [data-testid="filter-done"]'), null, { timeout: 5000 });
  h.expect((await planMasterChosen(p)) !== null, "the sheet is closed, the chosen person stays as a chip");
};
