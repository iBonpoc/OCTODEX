/**
 * e2e 2136 — «Защита и демонтаж» в настройках модуля Gutters (docs/specs/73-gutters-guards-removal.md §4.4, PR-B). Every view.
 * - director, the trial on: «Компания → Модули → Gutters → Настройки» → the section «Защита и демонтаж»;
 * - «Сетка для новых gutter» → Hinged: saved (`use.guardNew`), the field says it;
 * - «Работа для новых gutter» → «Замена»: saved (`use.workNew`);
 * - «Вывоз мусора отдельной строкой» off: saved (`use.haulLine: false`);
 * - the kind Brush (a row «›») opens its window: «Винтов на кусок» + → 1, «Предлагать на gutter» off → `use.guardOff` has it,
 *   the row says «Не предлагаем»; the window closes;
 * - «Hinged» off while it is the guard of new gutters → said under the switch, the new gutter's guard goes back to «Нет» (only offered kinds).
 * Finds things by testID and the store; waits on what it checks.
 */
const { sheetGone } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const use = () => p.evaluate((k) => ((((JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}).company?.modules?.gutters?.settings || {}).use || {}), KEY);
  const pick = async (field, key) => {
    await tid(`${field}-button`).click();
    await tid(`${field}-${key}`).click();
  };

  await h.go("/today");
  await setRole(h, "director");
  await h.go("/company/modules");
  await tid("module-gutters-enable").getByRole("button").click();
  await h.go("/module/gutters/settings");
  await tid("gset-guards").waitFor({ timeout: 5000 });
  await tid("gset-guards").scrollIntoViewIfNeeded();
  await h.shot("guards");

  // the defaults of a new gutter
  await pick("gset-guards-new", "hinged");
  await waitFor(async () => (await use()).guardNew === "hinged", "«Сетка для новых» Hinged is saved");
  await waitFor(async () => /Hinged/.test(await tid("gset-guards-new").innerText()), "the field says Hinged");
  await pick("gset-guards-work", "replace");
  await waitFor(async () => (await use()).workNew === "replace", "«Работа для новых» Замена is saved");
  await tid("gset-guards-haul").getByRole("switch").click();
  await waitFor(async () => (await use()).haulLine === false, "the haul line off is saved");

  // a kind's window: screws and «offered»
  await tid("gset-guard-brush").click();
  await tid("gset-guard-sheet").waitFor({ timeout: 5000 });
  await h.shot("brush");
  await tid("gset-guard-screws").getByRole("button").last().click();
  await waitFor(async () => ((await use()).guardScrews || {}).brush === 1, "brush: 1 screw a piece is saved");
  await tid("gset-guard-on").getByRole("switch").click();
  await waitFor(async () => ((await use()).guardOff || []).includes("brush"), "brush is not offered any more");
  await p.keyboard.press("Escape");
  await sheetGone(p);
  await waitFor(async () => (await tid("gset-guard-brush").count()) > 0 && /\S/.test(await tid("gset-guard-brush").innerText()), "the row is back in view");
  h.expect((await tid("gset-guard-sheet").count()) === 0, "the window is closed");

  // the guard of new gutters must be an offered kind: Hinged off → «Нет»
  await tid("gset-guard-hinged").click();
  await tid("gset-guard-sheet").waitFor({ timeout: 5000 });
  await tid("gset-guard-on").getByRole("switch").click();
  await waitFor(async () => ((await use()).guardOff || []).includes("hinged"), "hinged is not offered any more");
  // said, not silent (crm review №1): the guard of new gutters is «None» from now on
  await tid("gset-guard-on-warn").waitFor({ timeout: 5000 });
  await h.shot("default-off");
  await p.keyboard.press("Escape");
  await sheetGone(p);
  await waitFor(async () => !/Hinged/.test(await tid("gset-guards-new").innerText()), "the new gutter's guard is «Нет» again");
};
