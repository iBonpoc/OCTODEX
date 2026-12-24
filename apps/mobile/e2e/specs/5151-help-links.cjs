/**
 * e2e 5151 (п.3, DS Б7, rule 33) — the «?» of the screens gives the way «Где настроить» / «Связано», every view.
 * Director: each screen's «?» has its way and it leads there. A technician gets no way to the company's settings.
 * «Компания → Онлайн-оплата» has no «?» in the demo (it works in the cloud account) — its link is held by test/helpRegistry.test.ts.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const openHelp = async () => {
    const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
    await q.waitFor({ timeout: 8000 });
    await q.click();
  };
  const leads = async (path, way, to) => {
    await h.go(path);
    await openHelp();
    await h.sheet().getByText(way, { exact: true }).click();
    await p.waitForURL((u) => u.pathname === to, { timeout: 8000 });
    h.expect(new URL(p.url()).pathname === to, `${path}: «${way}» leads to ${to} (${p.url()})`);
  };

  const cases = [
    ["/jobs", "Открыть «Календарь»", "/plan"],
    ["/team", "Открыть «Календарь»", "/plan"],
    ["/money", "Открыть «Счета»", "/invoice"],
    ["/catalog", "Открыть наценку на материалы", "/company/documents"],
    ["/purchase-orders", "Открыть «Работы»", "/jobs"],
    ["/suppliers", "Открыть «Каталог»", "/catalog"],
    ["/reports", "Открыть «Счета»", "/invoice"],
    ["/company", "Открыть «Название и реквизиты»", "/company/profile"],
    ["/triage", "Открыть «Календарь»", "/plan"],
    ["/messages", "Открыть «Звонки»", "/messages"],
    ["/calls", "Открыть переписку", "/messages"],
  ];
  for (const [path, way, to] of cases) await leads(path, way, to);
  // both views live on /messages: the «?» of one opens the other
  await leads("/messages", "Открыть «Звонки»", "/messages");
  await p.getByTestId("calllog-list").locator("visible=true").first().waitFor({ timeout: 8000 });
  // the link keeps «‹ Ещё» on the phone (§3)
  if (h.layout.width < 820) h.expect((await p.getByTestId("back-more").locator("visible=true").count()) === 1, "«‹ Ещё» after the «?» link");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.getByTestId("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await leads("/module/gutters/list", "Открыть настройки Gutters", "/module/gutters/settings");
  await leads("/module/gutters/settings", "Открыть «Цены и прайс»", "/module/gutters/prices");
  await leads("/module/gutters/prices", "Открыть «Каталог»", "/catalog");

  // a technician: the catalog's «?» is words only — the company's settings are not his
  await h.seed("octo.role.v1", "tech");
  await h.go("/catalog");
  await openHelp();
  await h.sheet().getByText(/Услуги, работа, материалы и комплекты/).waitFor({ timeout: 5000 });
  h.expect((await h.sheet().getByText("Открыть наценку на материалы", { exact: true }).count()) === 0, "tech: no way to the company's settings from the catalog");
  await h.shot("help-links");
};
