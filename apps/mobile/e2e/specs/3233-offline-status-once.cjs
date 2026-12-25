/**
 * #3233 (found by the leader checking the outside UX audits, founder 01.12: «исправляй»): the test mode «без сети».
 * - #5362: the one sync line says it on every screen — over the tabs on a phone, in the side menu on 820/1280; no cloud icon in
 *   «Главная»'s header and no chips; a tap opens the sheet.
 * The switch resets on a page load: the spec moves inside the app (history), never by address.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const inApp = async (path) => {
    await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await p.waitForFunction((to) => location.pathname === to, path, { timeout: 5000 });
  };
  await h.seed("octo.role.v1", "director");
  await h.go("/settings");
  const sw = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
  await sw.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "true" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });

  for (const path of ["/today", "/more"]) {
    await inApp(path);
    await vis("queue-line").first().waitFor({ timeout: 5000 });
    h.expect((await vis("queue-line").count()) === 1, `${path}: the network is said once (${await vis("queue-line").count()})`);
    h.expect(/Нет сети/.test((await vis("queue-line").getAttribute("aria-label")) || ""), `${path}: the line says it in words`);
    h.expect((await vis("home-sync").count()) === 0 && (await vis("sync-badge").count()) === 0, `${path}: no cloud icon, no chip`);
    const r = await vis("queue-line").first().boundingBox();
    h.expect(!!r && r.x >= 0 && r.x + r.width <= w + 1, `${path}: the line stays on the screen of ${w}`);
  }
  await h.shot("more-offline");
  await vis("queue-line").first().click();
  await h.sheet().getByText("Нет сети", { exact: true }).first().waitFor({ timeout: 5000 });
  await h.shot("sheet-offline");
};
