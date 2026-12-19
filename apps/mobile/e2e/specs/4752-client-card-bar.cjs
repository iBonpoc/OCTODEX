/**
 * e2e 4752 — the client card's bottom bar on a phone (#4692, SPEC «Вёрстка шаблона»).
 * С1. ДАНО клиент c1, директор. КОГДА телефон (390). ТОГДА внизу панель `client-bar`: Call · Text · Route
 *     (`client-contact-call/sms/map`) и главная кнопка шага; строки клиента (`client-contact`) нет; панели вкладок приложения нет.
 * С2. ДАНО то же. КОГДА 820 / 1280. ТОГДА панели нет; строка клиента на месте; шаг — в «Сейчас».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  await h.go("/client/c1");
  await tid("client-screen").waitFor({ timeout: 8000 });
  if (w < 820) {
    await tid("client-bar").waitFor({ timeout: 5000 });
    for (const id of ["client-contact-call", "client-contact-sms", "client-contact-map"]) h.expect((await vis(id).count()) === 1, `С1: «${id}» is a button of the bar, once`);
    h.expect((await vis("client-contact").count()) === 0, "С1: no client's row on a phone — the bar holds Call · Text · Route");
    h.expect((await vis("tab-bar").count()) === 0, "С1: the app's tab bar is hidden on the card");
    const bar = await tid("client-bar").boundingBox();
    const main = await p.locator('[data-testid^="client-next-"], [data-testid="client-make-estimate"]').locator("visible=true").first().boundingBox();
    h.expect(main.y >= bar.y - 1, `С1: the one step is the bar's yellow button (${main.y} / ${bar.y})`);
    await h.shot("bar");
  } else {
    h.expect((await vis("client-bar").count()) === 0, "С2: no bottom bar from 820");
    await tid("client-contact").waitFor({ timeout: 5000 });
  }
};
