/**
 * #3233 (found by the leader checking the outside UX audits, founder 01.12: «исправляй»): the test mode «без сети».
 * - «Главная»: the header says the network by its own icon (`home-sync`); the second chip «Без сети · в очереди» went off the right edge
 *   of 390 — it is gone, nothing sticks out of the screen;
 * - «Ещё»: the connection is said once, in the profile card (was a chip under the title as well).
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

  // «Главная»: the network icon in the header, no second chip, nothing past the right edge
  await inApp("/today");
  await vis("home-sync").first().waitFor({ timeout: 5000 });
  h.expect((await vis("home-sync").first().getAttribute("aria-label") || "").length > 0, "the header's network icon says what it is");
  h.expect((await vis("sync-badge").count()) === 0, `no second «Без сети» chip on «Главная» (${await vis("sync-badge").count()})`);
  // the header's row of icons (the visible `home-sync`'s row): nothing in it ends past the screen's right edge
  const past = await p.evaluate((vw) => {
    const icon = [...document.querySelectorAll('[data-testid="home-sync"]')].find((e) => e.getBoundingClientRect().width > 0);
    let row = icon?.parentElement;
    while (row && row.getBoundingClientRect().width < vw / 2) row = row.parentElement;
    if (!row) return ["no header row"];
    return [...row.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1; }).map((e) => e.getAttribute("data-testid") || e.textContent?.slice(0, 20) || e.tagName).slice(0, 5);
  }, w);
  h.expect(past.length === 0, `nothing in the header's row goes past the right edge of ${w} (${past.join(", ")})`);
  await h.shot("today-offline");

  // «Ещё»: one status, in the profile card
  await inApp("/more");
  await vis("more-screen").first().waitFor({ timeout: 5000 });
  const badges = await vis("sync-badge").count();
  const inCard = await p.locator('[data-testid="more-sync"]:visible [data-testid="sync-badge"]').count();
  h.expect(badges === 1 && inCard === 1, `«Ещё»: the connection once, in the profile card (${badges} on the screen, ${inCard} in the card)`);
  await h.shot("more-offline");
};
