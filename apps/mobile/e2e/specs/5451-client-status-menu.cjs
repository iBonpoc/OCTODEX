/**
 * e2e 5451 — #5381 PR 2: the client's status changes from a menu at its badge (DS §9 А10) instead of `StatusPicker`, every view.
 * ДАНО клиент без долга. КОГДА нажат бейдж. ТОГДА меню-глаголы «Сделать неактивным», «Не обслуживать» — без текущего статуса.
 * КОГДА «Сделать неактивным». ТОГДА сначала объяснение и подтверждение, затем «Неактивный», тост с «Вернуть» возвращает «Активный».
 * КОГДА «Не обслуживать». ТОГДА шторка с причиной.
 */
const { pressUndo } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const status = (id) => p.evaluate((i) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.customers || []).find((c) => c.id === i)?.status ?? "active", id);
  const until = (id, st) => p.waitForFunction(([i, s]) => ((JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.customers || []).find((c) => c.id === i)?.status ?? "active") === s, [id, st], { timeout: 5000 });

  await h.go("/client/c3");
  await tid("client-header-status").click();
  await tid("client-header-status-archived").waitFor({ timeout: 4000 });
  const menu = await tid("menu-items").innerText();
  h.expect(/Сделать неактивным[\s\S]*Не обслуживать/.test(menu) && !/Сделать активным/.test(menu), `verbs, not the statuses (${menu})`);
  h.expect((await p.getByRole("radio").locator("visible=true").count()) === 0, "no picker with radios");
  await h.shot("menu");
  await tid("client-header-status-archived").click();
  // said before it is done
  await h.expectText(/Скрыт из списков, история и документы сохраняются/, "what «неактивный» does");
  h.expect((await status("c3")) === "active", "nothing changes before the answer");
  await tid("client-archive-yes").click();
  await until("c3", "archived");
  h.expect(/Неактивный/.test(await tid("client-header-status").innerText()), "the badge says «Неактивный»");
  await pressUndo(p);
  await until("c3", "active");

  await tid("client-header-status").click();
  await tid("client-header-status-do_not_service").click();
  await p.getByPlaceholder("Почему не обслуживаем").locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await status("c3")) === "active", "nothing changes before the reason");
  await pressEscUntilClosed(p, p.getByPlaceholder("Почему не обслуживаем").locator("visible=true").first());
};
