/**
 * e2e 454 — «Обновить» (#1912, DS §15.3а), every view. The web (#3227): an open tab reads the site's `/version.json`; when the site serves another
 * build, one row shows above the whole app (#5358) — «Доступна новая версия · Обновить» — and «Обновить» reloads the page; after the reload the tab
 * runs that build, so the strip does not come back. Settings → «О приложении» has the «Проверить обновление» row on the web too (a press looks
 * now). The showcase strip («Уведомления», `showcase-update-bar`) stays the demo. (Reload order, unsaved sheets and the queue are unit-tested:
 * test/updateRules.test.ts; the native part is checked on the iPhone — rule 27.)
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  // the site's file: first the build the tab was opened with, then a newer one published while the tab stays open
  const OLD = { build: 0, builtAt: "" };
  const NEW = { build: 3227, builtAt: "2026-12-01T18:00:00.000Z" };
  let served = OLD;
  await p.route("**/version.json*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(served) }));

  await h.go("/settings");
  await vis("settings-about").waitFor({ timeout: 8000 });
  await vis("update-row").getByText("Установлена последняя версия").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("update-bar").count()) === 0, "the same build on the site: no strip");

  served = NEW;
  await vis("update-row").click();
  const bar = vis("update-bar");
  await bar.waitFor({ timeout: 8000 });
  const text = (await bar.innerText()).replace(/\s+/g, " ");
  h.expect(/Доступна новая версия/.test(text), `the strip says: ${text}`);
  await vis("update-row").getByText("Доступна новая версия — нажмите, чтобы обновить").waitFor({ timeout: 8000 });
  await h.shot("update-bar-web");
  // #5358: one row above the whole app, outside every scroll — once, at the top, still there after the page is scrolled; the screen
  // starts under it (nothing covered)
  const top = async () => (await bar.boundingBox()).y;
  h.expect((await p.getByTestId("update-bar").count()) === 1, "one strip for the app");
  h.expect((await top()) === 0, `the strip is the first row: y ${await top()}`);
  h.expect((await bar.boundingBox()).height <= 52, "one low row");
  h.expect((await bar.boundingBox()).width === p.viewportSize().width, "edge to edge");
  const under = await bar.evaluate((el) => {
    const end = el.getBoundingClientRect().bottom;
    return [...document.querySelectorAll('[data-testid="settings-about"]')].filter((x) => x.offsetParent).every((x) => x.getBoundingClientRect().top >= end);
  });
  h.expect(under, "the screen starts under the strip");
  await p.getByTestId("update-row").locator("visible=true").first().scrollIntoViewIfNeeded();
  await p.mouse.move(p.viewportSize().width / 2, p.viewportSize().height / 2);
  await p.mouse.wheel(0, 2000);
  h.expect((await top()) === 0, "scrolled: the strip stays at the top");
  // a new load takes the site's first answer as its own build (a local build has no number): open the page on the old one, then
  // publish the newer and let the tab look (`pageshow` of a restored tab looks at once)
  const openThenPublish = async (path) => {
    served = OLD;
    const first = p.waitForResponse("**/version.json*");
    await h.go(path);
    await (await first).finished();
    served = NEW;
    const second = p.waitForResponse("**/version.json*");
    await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await (await second).finished();
  };
  // a client's page says nothing of the app's own state
  await openThenPublish("/p/nothing");
  h.expect((await p.getByTestId("update-bar").count()) === 0, "no strip on a client's page");
  // a sheet (the showcase one): the strip waits, and comes back after
  await openThenPublish("/settings/design-system/windows");
  await vis("update-bar").waitFor({ timeout: 8000 });
  await vis("showcase-sheet-fit").getByRole("button", { name: "Шторка по содержимому" }).click();
  await p.getByTestId("update-bar").waitFor({ state: "detached", timeout: 4000 });
  await pressEscUntilClosed(p, h.sheet());
  await vis("update-bar").waitFor({ timeout: 4000 });
  await openThenPublish("/settings");
  await vis("update-bar").waitFor({ timeout: 8000 });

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
  h.expect(/сохранятся/.test(demo), `the strip says nothing is lost: ${demo}`);
  await vis("showcase-update-bar-action").getByRole("button", { name: "Обновить" }).click();
  const last = (await vis("showcase-state-pressed").innerText()).replace(/\s+/g, " ").trim();
  h.expect(last === "Нажато: Обновить", `the action answers: ${last}`);
  await h.shot("update-bar");
};
