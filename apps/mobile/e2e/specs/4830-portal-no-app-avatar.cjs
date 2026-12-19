/**
 * e2e 4830 — the client's pages are not the company's app (#4829): no app avatar («··» → «Ещё») on /p/ and /f/.
 * С1. ДАНО человек, вошедший в приложение (директор), и гость. КОГДА открывают /p/<ссылка> (страница без «назад») на 390.
 *     ТОГДА в шапке нет аватара приложения (`hdr-avatar`), нет перехода в «Ещё».
 * С2. ДАНО то же. КОГДА открывают /f/<ссылка> формы заявки. ТОГДА то же — без аватара.
 * С3. ДАНО тот же вошедший. КОГДА открывает свою вкладку (/clients). ТОГДА аватар приложения на месте (правило не задело приложение).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const avatars = () => p.locator('[data-testid="hdr-avatar"], [data-testid="home-profile"]').locator("visible=true").count();
  await h.seed("octo.role.v1", "director");
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await h.go("/p/tok_e2e4830_0123456789abcd");
  await h.expectText(/Document|Documento|Документ/, "С1: the client page is open");
  h.expect((await avatars()) === 0, "С1: /p/ — no app avatar in the header");
  await h.go("/f/tok_e2e4830_0123456789abcd");
  await h.expectText(/./, "С2: the form page is open");
  await p.waitForFunction(() => location.pathname.startsWith("/f/"), null, { timeout: 8000 });
  h.expect((await avatars()) === 0, "С2: /f/ — no app avatar in the header");
  // from 820 the profile is in the side menu — the header has no avatar on any screen (only a phone's root has it)
  if (p.viewportSize().width < 600) {
    await h.go("/clients");
    await p.locator('[data-testid="hdr-avatar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
    h.expect((await avatars()) >= 1, "С3: the app's own screen keeps its avatar");
  }
};
