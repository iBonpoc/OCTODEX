/**
 * e2e 354 — «Настройки водостоков» и «Цены и прайс»: состояние экрана одним баннером (#1426, дизайн-аудит 14.11; DS Б9, §15.3).
 * Every view.
 * - the module off: settings and prices say it with ONE banner (`Banner` warn) whose one action is «Подключить» — not a two-line chip
 *   with the button apart; «Подключить» leads to «Модули»;
 * - the module on, nothing in the price list: ONE warn banner «Нет в прайсе: N» with «Создать позиции сразу (N)»; the cards say «—»
 *   and never repeat «нет в прайсе» (it was 24 same orange chips);
 * - one row made while others are missing: its card shows its price with «в прайсе» — no «test price» mark (#1873);
 * - made: the banner says «Всё есть в прайсе»; no card and no banner names a «test price» (the founder 16.11: «Нигде нет её»);
 * - a tech (read only): the «read only» banner, and no card marked «test price».
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
// #3615: this spec starts with the module NOT switched on (its «not saved» / «not connected» words), then switches it on
exports.moduleDemo = "off";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const STATES = ["gpr-locked", "gpr-ro", "gpr-missing-n", "gpr-samples", "gpr-all-found"];
  const banners = async () => {
    let n = 0;
    for (const id of STATES) n += await tid(id).count();
    return n;
  };
  const text = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");

  // the module off: settings — one banner with «Подключить»
  await h.go("/module/gutters/settings");
  await tid("gset-locked").waitFor({ timeout: 8000 });
  h.expect(/Модуль не подключён/.test(await tid("gset-locked").innerText()), "the settings say the module is off in the banner");
  await tid("gset-locked-action").getByRole("button", { name: "Подключить" }).waitFor({ timeout: 3000 });
  // #4463: a page behind a root row says it the same way
  await h.go("/module/gutters/settings-estimate");
  await tid("gset-locked").waitFor({ timeout: 8000 });
  await tid("gset-locked-action").getByRole("button", { name: "Подключить" }).waitFor({ timeout: 3000 });
  await h.shot("settings-locked");

  // prices, off: one banner, nothing to make
  await h.go("/module/gutters/prices");
  await tid("gpr-locked").waitFor({ timeout: 8000 });
  h.expect((await banners()) === 1, `one state banner on the prices (${await banners()})`);
  h.expect((await tid("gpr-missing-n-action").count()) === 0, "off: nothing to make");
  // «Подключить» from the banner → «Модули», on
  await tid("gpr-locked-action").getByRole("button", { name: "Подключить" }).click();
  await p.waitForURL(/\/company\/modules/, { timeout: 8000 });
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  // on, nothing in the price list: one warn banner with the number and its action; the cards do not repeat it
  await h.go("/module/gutters/prices");
  await tid("gpr-missing-n").waitFor({ timeout: 8000 });
  h.expect((await banners()) === 1, `one state banner (${await banners()})`);
  // #4364: the company's own prices, said so — «N позиций без цены», not «Нет в прайсе»
  h.expect(/\d+ позици\S* без цены/.test(await tid("gpr-missing-n").innerText()), "the banner says how many have no price");
  // #1498 п.4 (DS Б9): the number once — in the title, not again on the button
  await tid("gpr-missing-n-action").getByRole("button", { name: "Создать позиции", exact: true }).waitFor({ timeout: 3000 });
  const misses = await p.locator('[data-testid^="gpr-miss-"]').locator("visible=true").count();
  h.expect(misses > 10, `the cards are there (${misses})`);
  h.expect(!/нет в прайсе/.test(await text()), "no card repeats «нет в прайсе» (the banner says it once)"); // i18n-old: ok — the old chip must be gone
  // the banner's action is not repeated on every row: one row is made from its card (a tap → the sheet with «Создать позицию»)
  h.expect((await p.locator('[data-testid^="gpr-miss-"]').locator("visible=true").getByRole("button", { name: "Создать позицию" }).count()) === 0, "no «Создать позицию» button on the rows");
  await h.shot("prices-missing");

  // one row made while others are still missing: its card shows the price with «в прайсе», no «test price» mark (#1873)
  const first = p.locator('[data-testid^="gpr-miss-"]').locator("visible=true").first();
  const key = (await first.getAttribute("data-testid")).slice("gpr-miss-".length);
  await first.click();
  await tid("gpr-bind-make").getByRole("button").click();
  await tid(`gpr-test-${key}`).waitFor({ timeout: 8000 });
  h.expect(/в прайсе/.test(await tid(`gpr-test-${key}`).innerText()) && !/тестовая цена/.test(await tid(`gpr-test-${key}`).innerText()), "a made row: «в прайсе», no «test price» mark"); // i18n-old: ok — the old mark must be gone
  // #2155: its «Цена» opens by itself once the first sheet is gone — closed before the next press (it covered «Создать позиции» on a slow machine)
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  await tid("sheet-close").click();
  await sheetGone(p);
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });

  // made: #4364 — the sample prices left to set, one banner again
  await tid("gpr-missing-n-action").getByRole("button").click();
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  h.expect((await banners()) === 1, `one state banner after «Создать» (${await banners()})`);
  h.expect(/цена-образец/.test(await tid("gpr-samples").innerText()), "the banner: the sample prices to set");
  // no card and no banner names a «test price» (#1873)
  h.expect(!/тестов\S* цен/i.test(await text()), "no «test price» anywhere on the screen"); // i18n-old: ok — the old words must be gone
  await h.shot("prices-made");

  // a tech reads the prices: the «read only» banner is the one shown — every test price is marked on its card
  await h.seed("octo.role.v1", "tech");
  await h.go("/module/gutters/prices");
  await tid("gpr-ro").waitFor({ timeout: 8000 });
  const tests = await p.locator('[data-testid^="gpr-test-"]').locator("visible=true").count();
  h.expect(tests > 10 && !/тестов\S* цен/i.test(await text()), `read only: the prices are there (${tests}), none marked «test price»`); // i18n-old: ok
  await h.seed("octo.role.v1", "director");
};
