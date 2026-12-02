/**
 * e2e 3583 — #3583 п.1 (audit #3565; the leader's choice Б): on the demo site the Gutters module is off until «Подключить». Every view.
 * - the canvas: the shared Banner «Рисунок не сохраняется · Модуль не подключён… · Подключить» (not a box of its own); «Подключить»
 *   opens «Компания → Модули»;
 * - a measurement's review with the module off: «Модуль не подключён · Подключить» over «Замер не найден» — not «not found» alone.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/module/gutters/draw");
  const off = tid("draw-not-saved").first();
  await off.waitFor({ timeout: 8000 });
  h.expect(/Модуль не подключён — рисунок не сохранится/.test(await off.innerText()), "the canvas says the module is off");
  await h.shot("draw");
  await tid("draw-not-saved").getByRole("button", { name: "Подключить" }).first().click();
  await p.waitForURL(/\/company\/modules/, { timeout: 8000 });

  await h.go("/module/gutters/view?m=e2e3583-none");
  await tid("view-locked").waitFor({ timeout: 8000 });
  h.expect((await tid("view-not-found").count()) === 1, "«Замер не найден» stays under the banner");
  await h.shot("view");
  await tid("view-locked-action").getByRole("button").click();
  await p.waitForURL(/\/company\/modules/, { timeout: 8000 });
};
