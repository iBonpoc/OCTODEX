/**
 * e2e 454 — «Обновить» (#1912, DS §15.3а), every view. The web (#3227): an open tab reads the site's `/version.json`; when the site serves another
 * build, the same strip shows under the header — «Доступна новая версия · Обновить» — and «Обновить» reloads the page; after the reload the tab
 * runs that build, so the strip does not come back. Settings → «О приложении» has the «Проверить обновление» row on the web too (a press looks
 * now). The showcase strip («Уведомления», `showcase-update-bar`) stays the demo. (Reload order, unsaved sheets and the queue are unit-tested:
 * test/updateRules.test.ts; the native part is checked on the iPhone — rule 27.)
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  // the site's file: first the build the tab was opened with, then a newer one published while the tab stays open
  let served = { build: 0, builtAt: "" };
  await p.route("**/version.json*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(served) }));

  await h.go("/settings");
  await vis("settings-about").waitFor({ timeout: 8000 });
  await vis("update-row").getByText("Установлена последняя версия").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("update-bar").count()) === 0, "the same build on the site: no strip");

  served = { build: 3227, builtAt: "2026-12-01T18:00:00.000Z" };
  await vis("update-row").click();
  const bar = vis("update-bar");
  await bar.waitFor({ timeout: 8000 });
  const text = (await bar.innerText()).replace(/\s+/g, " ");
  h.expect(/Доступна новая версия/.test(text), `the strip says: ${text}`);
  await vis("update-row").getByText("Доступна новая версия — нажмите, чтобы обновить").waitFor({ timeout: 8000 });
  await h.shot("update-bar-web");

  // «Обновить» reloads the page: the mark left on the old page is gone, the tab now runs the served build — no strip again
  await p.evaluate(() => (window.__beforeUpdate = true));
  await Promise.all([p.waitForEvent("load", { timeout: 15000 }), bar.getByRole("button", { name: "Обновить" }).click()]);
  await vis("settings-about").waitFor({ timeout: 15000 });
  h.expect((await p.evaluate(() => window.__beforeUpdate === true)) === false, "«Обновить» reloaded the page");
  await vis("update-row").getByText("Установлена последняя версия").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("update-bar").count()) === 0, "after the reload the strip is gone");

  await h.go("/settings/design-system/notices");
  await vis("showcase-update-bar").waitFor({ timeout: 8000 });
  const demo = (await vis("showcase-update-bar").innerText()).replace(/\s+/g, " ");
  h.expect(/Доступна новая версия/.test(demo), `the showcase strip says: ${demo}`);
  h.expect(/перезапустится/.test(demo) && /сохранятся/.test(demo), `the strip says nothing is lost: ${demo}`);
  await vis("showcase-update-bar-action").getByRole("button", { name: "Обновить" }).click();
  const last = (await vis("showcase-state-pressed").innerText()).replace(/\s+/g, " ").trim();
  h.expect(last === "Нажато: Обновить", `the action answers: ${last}`);
  await h.shot("update-bar");
};
