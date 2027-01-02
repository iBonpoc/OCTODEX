/**
 * e2e 5172 — «Деньги» («Счета», «Сметы») and «Замеры» keep the search and the place in the list when the person goes to another tab
 * and comes back. They are screens of the root Stack: a tab press takes them off (nav/sectionJump.ts). The phone presses the bottom
 * bar, 820/1280 the side menu.
 * - search typed, list scrolled → «Клиенты» → back by the tab: the same words, the same place;
 * - opened another way (the «Главная» row «Должны»): clean — no words, at the top.
 */
const { settle } = require("../settle.cjs");
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width >= 820;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const nav = (tab, side) => vis(wide ? `side-${side}` : `tab-${tab}`);
  const field = () => p.locator("input:visible").first();
  const top = () =>
    p.evaluate(() => {
      const els = [...document.querySelectorAll("div")].filter((e) => e.getClientRects().length && e.scrollHeight > e.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
      return Math.round(Math.max(window.scrollY, ...els.map((e) => e.scrollTop)));
    });
  const scrollDown = async () => {
    // the longest list: at 1280 the side menu and the panel may scroll too
    await p.evaluate(() => {
      const els = [...document.querySelectorAll("div")].filter((e) => e.getClientRects().length && e.scrollHeight > e.clientHeight + 500 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
      for (const e of els) e.scrollTop = 400;
    });
    await p.waitForFunction(() => [...document.querySelectorAll("div")].some((e) => e.getClientRects().length && e.scrollTop > 350), null, { timeout: 3000 });
  };
  // a sign, not a pause: poll until true (5 s)
  const waitFor = async (ok, what) => {
    const end = Date.now() + 5000;
    let v = await ok();
    while (!v && Date.now() < end) v = await ok();
    h.expect(!!v, what);
  };

  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const inv = raw.db.invoices.find((i) => i.status !== "void" && i.paidCents < i.totalCents) || raw.db.invoices[0];
  const est = raw.db.estimates[0];
  const meas = raw.db.moduleData.gutters.measurements[0];
  for (let i = 0; i < 30; i++) {
    raw.db.invoices.push({ ...inv, id: `inv-e2e-5172-${i}`, number: `INV-5172-${i}`, title: "E2E keep" });
    raw.db.estimates.push({ ...est, id: `est-e2e-5172-${i}`, number: `EST-5172-${i}`, title: "E2E keep" });
    raw.db.moduleData.gutters.measurements.push({ ...meas, id: `gm-e2e-5172-${i}` });
  }
  await h.seed("octo.db.v5", raw);

  // [address, tab id, side id, the list's search button, the words]
  const places = [
    ["/invoice", "finance", "invoices", "invoice-list-search", "E2E keep"],
    ["/module/gutters/list", "module-gutters-list", "module-gutters-list", "measurements-search", "Oak"],
  ];
  for (const [url, tab, side, search, words] of places) {
    await h.go("/clients");
    await nav(tab, side).click();
    await p.waitForURL((u) => u.pathname === url, { timeout: 5000 });
    // 1280 «Замеры»: FilterBar's own row has its own search button
    const toggle = p.locator(`[data-testid="${search}"], [data-testid="filter-search-toggle"]`).locator("visible=true");
    if (await toggle.count()) await toggle.first().click();
    await field().fill(words);
    await field().blur();
    await settle(p); // the found rows are on the page: the list gets shorter under a scroll made before
    await scrollDown();
    const before = await top();

    await nav("clients", "clients").click();
    await p.waitForURL((u) => u.pathname === "/clients", { timeout: 5000 });
    await nav(tab, side).click();
    await p.waitForURL((u) => u.pathname === url, { timeout: 5000 });
    // 1280 «Замеры»: FilterBar folds a kept search into its framed button, the words in its name
    const folded = p.locator('[data-testid="filter-search-toggle"]').locator("visible=true");
    await waitFor(async () => ((await folded.count()) ? ((await folded.first().getAttribute("aria-label")) || "").includes(words) : (await field().count()) > 0 && (await field().inputValue()) === words), `${url}: the search is kept`);
    await waitFor(async () => Math.abs((await top()) - before) <= 40, `${url}: the place is kept (${before} → ${await top()})`);
    // a kept search stays a field while it is erased to type another word
    if (!(await folded.count())) {
      await field().fill("");
      await field().blur();
      h.expect((await field().count()) > 0 && (await field().inputValue()) === "", `${url}: the erased field stays`);
    }
  }

  // opened another way — clean
  await h.go("/clients");
  await nav("finance", "invoices").click();
  await p.waitForURL((u) => u.pathname === "/invoice", { timeout: 5000 });
  if (await p.getByTestId("invoice-list-search").locator("visible=true").count()) await vis("invoice-list-search").click();
  await field().fill("E2E keep");
  await field().blur();
  await nav("home", "home").click();
  await vis("money-owed").click();
  await p.waitForURL((u) => u.pathname === "/invoice", { timeout: 5000 });
  await vis("invoice-list-groups").waitFor({ timeout: 5000 });
  const inputs = p.locator("input:visible");
  h.expect((await inputs.count()) === 0 || (await inputs.first().inputValue()) === "", "from «Главная»: no old search");
};
