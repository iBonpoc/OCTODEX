/**
 * e2e 454 — «Обновить» (#1912, DS §15.3а), every view. The web (#3227): an open tab reads the site's `/version.json`; when the site serves another
 * build, one row shows above the whole app (#5358) — «Новая версия · Обновить» — and «Обновить» reloads the page; after the reload the tab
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
  h.expect(/Новая версия/.test(text), `the strip says: ${text}`);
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
  // nothing comes: longer than the strip's quiet wait, by frames
  h.expectStaysNone = async (loc) => {
    await p.evaluate(() => new Promise((done) => { const end = performance.now() + 1500; const f = () => (performance.now() > end ? done() : requestAnimationFrame(f)); f(); }));
    h.expect((await loc.count()) === 0, "no strip here");
  };
  // a client's page says nothing of the app's own state
  await openThenPublish("/p/nothing");
  await h.expectStaysNone(p.getByTestId("update-bar"));
  // the drawing shown to a client
  await openThenPublish("/module/gutters/view?m=gm-demo-1");
  await h.expectStaysNone(p.getByTestId("update-bar"));
  // a sheet (the showcase one): a strip already there stays under it, nothing on the screen moves
  await openThenPublish("/settings/design-system/windows");
  await vis("update-bar").waitFor({ timeout: 8000 });
  const opener = vis("showcase-sheet-fit");
  const y0 = (await opener.boundingBox()).y;
  await opener.getByRole("button", { name: "Шторка по содержимому" }).click();
  await h.sheet().waitFor({ timeout: 4000 });
  h.expect((await p.getByTestId("update-bar").count()) === 1, "under a sheet the strip stays");
  h.expect((await opener.boundingBox()).y === y0, "the screen under the scrim does not jump");
  await pressEscUntilClosed(p, h.sheet());
  // a narrow phone: the title is never cut
  const size = p.viewportSize();
  if (size.width < 400) {
    for (const width of [375, 320]) {
      await p.setViewportSize({ width, height: size.height });
      const title = vis("update-bar").getByText("Новая версия", { exact: true });
      h.expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1), `the title is whole at ${width}`);
    }
    await p.setViewportSize(size);
  }

  // typed and not saved (#5358): «Обновить» asks our own question — never the browser's — and «Продолжить правку» keeps the data
  // (the test's own next `goto` over a typed form does raise the browser's — that one is accepted and not counted)
  let dialogs = 0;
  let pressing = false;
  p.on("dialog", (d) => (pressing ? ((dialogs += 1), d.dismiss()) : d.accept()).catch(() => {}));
  const press = async () => {
    pressing = true;
    await vis("update-bar").getByRole("button", { name: "Обновить" }).click();
  };
  for (const [path, field, typed] of [
    ["/client/edit", "Имя", "Тестовое имя"],
    ["/expense/new", "Сумма, $", "125"],
  ]) {
    pressing = false;
    await openThenPublish(path);
    await vis("update-bar").waitFor({ timeout: 8000 });
    const input = p.getByRole("textbox", { name: field }).locator("visible=true").first();
    await input.fill(typed);
    await p.evaluate(() => (window.__kept = true));
    await press();
    await h.sheet().getByText("Продолжить правку").click();
    await vis("update-bar").getByRole("button", { name: "Обновить" }).waitFor({ timeout: 4000 });
    h.expect((await input.inputValue()) === typed, `${path}: the typed value is kept`);
    h.expect((await p.evaluate(() => window.__kept === true)) === true, `${path}: no reload`);
  }
  // no network: nothing reloads (a reload would leave the browser's error page), and it is said
  await p.route("**/version.json*", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "" }));
  await press();
  await p.getByText("Нет сети, обновим позже").first().waitFor({ timeout: 8000 });
  // no question stands on the screen (the one of the step before may still be fading out)
  await p.getByText("Не сохранять").locator("visible=true").first().waitFor({ state: "hidden", timeout: 4000 });
  h.expect((await p.evaluate(() => window.__kept === true)) === true, "offline: no reload");
  await vis("update-bar").getByRole("button", { name: "Обновить" }).waitFor({ timeout: 4000 });
  await p.unroute("**/version.json*");
  await p.route("**/version.json*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(served) }));
  // the network is back: «Не сохранять» reloads, without the browser's question
  await Promise.all([
    p.waitForEvent("load", { timeout: 15000 }),
    press().then(() => h.sheet().getByText("Не сохранять").click()),
  ]);
  h.expect(dialogs === 0, `the browser asked ${dialogs} times`);
  // a job's note typed on «История», «Обзор» open: the question still comes (it stands outside the sections)
  pressing = false;
  const jobId = (await h.db()).jobs.find((j) => j.status !== "done" && j.status !== "cancelled").id;
  await openThenPublish(`/job/${jobId}?tab=history`);
  await vis("update-bar").waitFor({ timeout: 8000 });
  await p.getByPlaceholder("Собака во дворе, где парковаться…").locator("visible=true").first().fill("заметка не отправлена");
  await p.evaluate(() => (window.__kept = true));
  await vis("job-section-history").waitFor();
  await p.getByRole("tab", { name: /Обзор/ }).locator("visible=true").first().click();
  await vis("job-section-overview").waitFor({ timeout: 8000 });
  await press();
  await h.sheet().getByText("Продолжить правку").click();
  await vis("update-bar").getByRole("button", { name: "Обновить" }).waitFor({ timeout: 4000 });
  h.expect((await p.evaluate(() => window.__kept === true)) === true, "job note: no reload");

  pressing = false;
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
  h.expect(/Новая версия/.test(demo), `the showcase strip says: ${demo}`);
  h.expect(/сохранятся/.test(demo), `the strip says nothing is lost: ${demo}`);
  await vis("showcase-update-bar-action").getByRole("button", { name: "Обновить" }).click();
  const last = (await vis("showcase-state-pressed").innerText()).replace(/\s+/g, " ").trim();
  h.expect(last === "Нажато: Обновить", `the action answers: ${last}`);
  await h.shot("update-bar");
};
