/**
 * e2e 3379 — the design showcase only for developers (founder 02.12.2026, #2546: «Витрина дизайн-системы. Показывать владельцам
 * компании. Нет, не показывать, только разработчикам.»), every view, by testID:
 * ДАНО the developer mode is off (a TestFlight / App Store build, the main site);
 * - Настройки: no «Дизайн-система» row; the direct address /settings/design-system (and a section) — «Страницы нет», not a crash;
 * КОГДА the build number in «О приложении» is tapped 7 times — ТОГДА the toast «Режим разработчика включён · Вернуть», the row is
 *   there and opens the showcase; «Вернуть» switches the mode back off (the row goes away); the mode stays after a reload.
 */
exports.init = { devMode: false };

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();
  const tap7 = async () => {
    const b = vis("about-build");
    await b.scrollIntoViewIfNeeded();
    for (let i = 0; i < 7; i++) await b.click();
  };

  // off: no row, the address is «Страницы нет»
  await h.go("/settings");
  await vis("about-build").waitFor({ timeout: 5000 });
  h.expect((await visCount("settings-design-system")) === 0, "no «Дизайн-система» row without the developer mode");
  for (const addr of ["/settings/design-system", "/settings/design-system/buttons"]) {
    await h.go(addr);
    await vis("page-not-found").waitFor({ timeout: 5000 });
    h.expect((await visCount("showcase-sections")) + (await visCount("showcase-screen-buttons")) === 0, `${addr}: no showcase without the mode`);
  }

  // 6 taps — nothing yet
  await h.go("/settings");
  await vis("about-build").waitFor({ timeout: 5000 });
  const b = vis("about-build");
  await b.scrollIntoViewIfNeeded();
  for (let i = 0; i < 6; i++) await b.click();
  h.expect((await visCount("settings-design-system")) === 0, "six taps do not switch the mode");

  // 7 taps (from the start) — on, the toast with «Вернуть»
  await h.go("/settings");
  await vis("about-build").waitFor({ timeout: 5000 });
  await tap7();
  await vis("toast-text").waitFor({ timeout: 3000 });
  h.expect(/Режим разработчика включён/.test(await vis("toast-text").innerText()), "the toast says the mode is on");
  await vis("settings-design-system").waitFor({ timeout: 3000 });
  await h.shot(1);

  // «Вернуть» — off again
  // CHECKS §9 №64: «Вернуть» takes a tap only once the toast is armed (aria-busy false)
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().click();
  await p.getByTestId("settings-design-system").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await visCount("settings-design-system")) === 0, "«Вернуть» switches the mode back off");

  // on again, it stays after a reload and the row opens the showcase
  await tap7();
  await vis("settings-design-system").waitFor({ timeout: 3000 });
  await h.go("/settings");
  await vis("settings-design-system").waitFor({ timeout: 5000 });
  await vis("settings-design-system").getByText("Дизайн-система", { exact: true }).click();
  await vis("showcase-sections").waitFor({ timeout: 5000 });
  h.expect(new URL(p.url()).pathname === "/settings/design-system", `the row opens the showcase (${p.url()})`);
};
