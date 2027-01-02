/**
 * e2e 5562 — «шапка списков» (#5562, docs/audit/look-5562): one header on every list and every inner screen. Every view.
 * - the search (and «Фильтры») of a list are icons of the header on 390 / 820, FilterBar's own row on 1280; ≤ 3 on the right;
 * - the lane: «Все» first on «Работы», «Все N» without «·», no lane of one button;
 * - the «Фильтры» window: the chosen row has a frame and «✓», «Готово» across the width;
 * - a creation form closes by «✕» (phone), «Расход по чеку» asks about unsaved input, not after a save;
 * - «‹» always says where it goes; «Демо» not beside it; a section's number is a square, never «· N»;
 * - the measurement's address has «Маршрут» beside it.
 * Finds things by testID; waits on what it checks.
 */
const { settle } = require("../settle.cjs");

exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const has = async (id) => (await tid(id).count()) > 0;
  const soon = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 10 && !v; i++) { await settle(p, { quietMs: 150, maxMs: 1500 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const box = async (loc) => loc.first().boundingBox();

  /* 1. the search of every list */
  const LISTS = [
    ["/jobs", "jobs-search"],
    ["/catalog", "catalog-search"],
    ["/money?tab=expenses", "expenses-search"],
    ["/purchase-orders", "po-search"],
    ["/purchase-orders?view=suppliers", "sup-search"],
    ["/calls", "calls-search"],
  ];
  for (const [path, id] of LISTS) {
    await h.go(path);
    if (w === 1280) {
      await soon(() => has("filter-search-toggle"), `${path} @1280: the search stays in FilterBar's row`);
      h.expect(!(await has(id)), `${path} @1280: no search icon in the header`);
      continue;
    }
    await soon(() => has(id), `${path}: the search is an icon of the header`);
    h.expect(!(await has("filter-search-toggle")) && !(await has("filter-button")), `${path}: no magnifier or «Фильтры» in the row under the title`);
    const icons = await p.getByTestId("screen-head").locator("visible=true").first().getByRole("button").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().x > window.innerWidth / 2).length);
    h.expect(icons <= 3, `${path}: at most three buttons on the right of the header, got ${icons}`);
    await tid(id).first().click();
    await soon(() => has("filter-search-field"), `${path}: a tap opens the field`);
  }

  /* 2. the lane */
  await h.go("/jobs");
  await soon(() => has("filter-lane-all"), "«Работы»: the lane");
  const lane = await p.getByTestId(/^filter-lane-/).locator("visible=true").evaluateAll((els) => els.map((e) => [e.dataset.testid, e.innerText.trim()]));
  h.expect(lane[0][0] === "filter-lane-all", `«Все» is first: ${lane.map((x) => x[0]).join()}`);
  h.expect(lane.every((x) => !x[1].includes("·")) && /^Все\s+\d+$/.test(lane[0][1]), `«Все N» without «·»: ${lane.map((x) => x[1]).join(" | ")}`);
  await h.go("/purchase-orders");
  await soon(async () => (await has("po-new")), "«Закупки»");
  const n = await p.getByTestId(/^filter-lane-/).locator("visible=true").count();
  h.expect(n !== 1, "no lane of one button");

  /* 3. the «Фильтры» window */
  await h.go("/jobs");
  if (w === 1280) await tid("filter-group-people").first().click();
  else {
    await soon(() => has("jobs-filters"), "«Фильтры» is an icon of the header");
    await tid("jobs-filters").first().click();
  }
  const sheet = () => h.sheet();
  await sheet().getByRole("checkbox").first().waitFor({ timeout: 5000 });
  await sheet().getByRole("checkbox").first().click();
  await soon(async () => (await sheet().getByRole("checkbox").first().getByTestId("selected-check").count()) === 1, "the chosen row has «✓»");
  h.expect((await sheet().getByRole("checkbox").nth(1).getByTestId("selected-check").count()) === 0, "the other rows have none");
  // a pair at the window's foot: «Сбросить» left of «Готово», both 44
  const done = await box(tid("filter-done"));
  const reset = await box(tid("filter-reset"));
  const row = await box(sheet().getByRole("checkbox"));
  h.expect(done && reset && Math.abs(reset.y - done.y) <= 1 && reset.x < done.x && Math.abs(reset.width - done.width) <= 2, `«Сбросить», «Готово» — a pair: ${JSON.stringify([reset, done])}`);
  h.expect(Math.round(done.height) === 44 && Math.round(reset.height) === 44, `both 44: ${done.height}, ${reset.height}`);
  await tid("filter-reset").first().click();
  await soon(async () => !(await has("filter-reset")), "nothing chosen: no «Сбросить»");
  const alone = await box(tid("filter-done"));
  h.expect(Math.abs(alone.width - row.width) <= 2 && Math.round(alone.height) === 44, `«Готово» alone is as wide as the window's rows: ${alone.width} vs ${row.width}`);
  await sheet().getByRole("checkbox").first().click();
  await soon(() => has("filter-reset"), "«Сбросить» is back");
  await tid("filter-done").first().click();
  if (w !== 1280) await soon(async () => (await tid("jobs-filters-badge").innerText().catch(() => "")) === "1", "the number of the chosen on the icon");

  /* 4. «✕» of the creation forms; the question of «Расход по чеку» */
  if (w === 390) {
    for (const path of ["/job/new", "/expense/new", "/suppliers/new", "/purchase-order/new", "/company/checklist/new"]) {
      await h.go(path);
      await soon(async () => (await has("hdr-close")) && !(await has("hdr-back")), `${path}: «✕», not «‹»`);
    }
  }
  // «‹» / «✕» on the phone, the pinned «‹» from 820 — one press of the header's own way out
  const out = async () => {
    if (w === 390) await tid("hdr-close").first().click();
    else await p.getByRole("button", { name: /^Назад/ }).locator("visible=true").first().click();
  };
  await h.go("/money?tab=expenses");
  await tid("expense-new").first().click();
  await soon(() => has("expense-save"), "the form");
  await p.getByLabel("Сумма").locator("visible=true").first().fill("12.50");
  await out();
  await soon(() => has("unsaved-ask"), "a typed sum: «назад» asks first");
  await tid("unsaved-keep").click();
  await soon(async () => !(await has("unsaved-ask")) && (await has("expense-save")), "«Продолжить правку» stays");
  await tid("expense-save").click();
  await soon(async () => /\/money/.test(p.url()) && !(await has("expense-save")), "saved and left");
  h.expect(!(await has("unsaved-ask")), "no question after a save");

  /* 5. «‹ откуда» and «Демо» */
  if (w === 390) {
    const word = async (path) => {
      await h.go(path);
      await soon(() => has("hdr-back"), `${path}: «‹»`);
      await soon(async () => (await tid("hdr-parent").first().innerText().catch(() => "")).trim().length > 0, `${path}: «‹» says where it goes`);
      h.expect(!(await has("demo-badge")) && !(await has("demo-dot")), `${path}: no «Демо» beside «‹ Откуда»`);
    };
    for (const path of ["/module/gutters/view?m=gm-demo-1", "/module/gutters/prices", "/module/gutters/settings", "/change-order/none", "/credit-note/none"]) await word(path);
    await h.go("/today");
    await soon(() => has("demo-badge"), "a root keeps «Демо» under the avatar");
  }

  /* 6. the measurement's address */
  await h.go("/module/gutters/view?m=gm-demo-1");
  await soon(() => has("view-head-address"), "the address");
  h.expect(!(await tid("view-head-address").innerText()).includes("›"), "the address without «›»");
  h.expect(/^Маршрут: /.test(await tid("view-head-route").getByRole("button").first().getAttribute("aria-label").catch(() => "") || (await tid("view-head-route").first().getAttribute("aria-label")) || ""), "«Маршрут: адрес» beside it");

  /* 7. a section's number */
  for (const [path, id] of [["/estimates", "est-list"], ["/leads", "leads"]]) {
    await h.go(path);
    await soon(() => has(`${id}-group-action`), `${path}: «Нужно действие»`);
    await soon(() => has(`${id}-group-action-count`), `${path}: the number is a square beside the title`);
    h.expect(!/Нужно действие ·/.test(await tid(`${id}-group-action`).innerText()), `${path}: no «· N»`);
  }
};
