/**
 * e2e 502 — #1919 (founder 16.11: «настройки модуля спрятаны очень далеко… открываешь Gutters, там сверху»): the Gutters tab's header has
 * «⋯» last (DS §12.2) with «Настройки Gutters» and «Цены и прайс» — the same places and roles as «Компания → Модули»; the settings' root
 * (#4463) puts what changes often first (the new gutter, downspout, hangers), then the work (measure, estimate), the rare last;
 * a tech has no «⋯». Every view. By testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const openMore = async () => {
    await tid("measurements-more").waitFor({ timeout: 8000 });
    await tid("measurements-more").getByRole("button").click();
    await p.getByRole("menu").locator("visible=true").first().waitFor({ timeout: 5000 });
  };
  const pick = async (re) => p.getByRole("menu").locator("visible=true").first().getByRole("menuitem").filter({ hasText: re }).first().click();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // the tab: «＋» then «⋯» on the right, «⋯» last
  await h.go("/module/gutters/list");
  await tid("measurements-more").waitFor({ timeout: 8000 });
  const add = await tid("measurements-new").boundingBox();
  const more = await tid("measurements-more").boundingBox();
  h.expect(add && more && more.x > add.x, `«⋯» after «＋» (${add && Math.round(add.x)} → ${more && Math.round(more.x)})`);
  await h.shot("tab");

  // «⋯» → «Настройки Gutters»
  await openMore();
  await h.shot("menu");
  await pick(/Настройки/);
  await p.waitForURL((u) => u.pathname.endsWith("/module/gutters/settings"), { timeout: 8000 });
  await tid("gset-screen").waitFor({ timeout: 8000 });
  // #4463: what changes often first (the new gutter and downspout, the hangers), the work, the rare last; the price list is not here
  const y = async (id) => (await tid(id).boundingBox()).y;
  const order = [];
  for (const part of ["gutter", "downspout", "hangers", "measure", "estimate", "more"]) order.push(await y(`gset-row-${part}`));
  h.expect(order.every((v, i) => i === 0 || v > order[i - 1]), `the order: gutter, downspout, hangers, measure, estimate, more (${order.map(Math.round).join(", ")})`);
  h.expect((await p.getByTestId("gset-prices").count()) === 0, "no «Прайс» row on the settings (the module's page and «⋯» open it)");
  await h.shot("settings");

  // «⋯» → «Цены и прайс»
  await h.go("/module/gutters/list");
  await openMore();
  await pick(/Цены/);
  await p.waitForURL((u) => u.pathname.endsWith("/module/gutters/prices"), { timeout: 8000 });

  // a tech: neither the settings nor the prices — no «⋯»
  await h.seed("octo.role.v1", "tech");
  await h.go("/module/gutters/list");
  await tid("measurements-new").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("measurements-more").count()) === 0, "a tech: no «⋯»");
  await h.seed("octo.role.v1", "director");
};
