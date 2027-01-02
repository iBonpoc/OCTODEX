/**
 * e2e 152 — цены модуля Gutters в прайсе компании (docs/specs/33-gutters-settings.md П22.10 M7d; S0b). Every view.
 * - director, the trial on: «Компания → Модули → Gutters → Цены и прайс» → the page; every labor line and part «not in the
 *   price list»; the module's page has its way here (the settings' root has no «Прайс» row, #4463);
 * - «Привязать»: an own labor item without properties gets the properties of «install, story 4» — found, its price;
 * - «Создать позицию» on one row: one item, its data marked placeholder (no mark shown, #1873);
 * - «Создать позиции сразу»: all the missing ones, each a TEST price (placeholder), «Отменить» takes them back; again → made;
 *   a second press is not offered, the catalog has no duplicates (one item per id and per properties);
 * - the $ on «Просмотр замера» (#700): with every item at a real price — the sum in whole dollars (#4331: a sum only when all are priced),
 *   no «тестовые цены», and the $ follows the install price;
 * - the office and sales change prices; a tech reads only; the trial over: read only.
 * Finds things by testID and the store; waits on what it checks.
 */
const { skipLength, viewTotal, pressUndo, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, KEY);
  const mod = async () => ((await db()).company?.modules?.gutters) || {};
  const catalog = async () => (await db()).catalog || [];
  const gutterItems = async () => (await catalog()).filter((x) => x.attributes && Object.keys(x.attributes).length);
  const editDb = (fn) => p.evaluate(([k, src]) => {
    const s = JSON.parse(localStorage.getItem(k));
    // eslint-disable-next-line no-new-func
    s.db = new Function("db", `return (${src})(db)`)(s.db);
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, fn.toString()]);
  // the total is on «Просмотр замера» (#700): «Готово», read it, back to the canvas; #4331: null — no sum (a line without a price)
  const money = async () => (await viewTotal(p)).total;
  // a card's testID says its state: gpr-miss-<part> (not in the list), gpr-test-<part> (a test price), gpr-found-<part>
  const card = (state, key) => tid(`gpr-${state}-${key}`);
  const missingCards = () => p.locator("[data-testid^=gpr-miss-]").locator("visible=true").count();

  await h.go("/today");
  await setRole(h, "director");
  // an own labor item without properties, to bind
  await editDb((d) => ({ ...d, catalog: [...d.catalog, { id: "own-install-4", kind: "labor", name: "Мой монтаж, 4 этаж", unit: "ft", priceCents: 700 }] }));
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await mod()).enabled, "on");
  await tid("module-gutters-prices").click();
  await p.waitForURL(/\/module\/gutters\/prices$/, { timeout: 5000 });
  await tid("gpr-screen").waitFor({ timeout: 5000 });
  h.expect((await tid("gpr-ro").count()) === 0 && (await tid("gpr-locked").count()) === 0, "the director in the trial changes them");
  await card("miss", "labor.install.story1").waitFor({ timeout: 5000 });
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });
  const n0 = await missingCards();
  h.expect(n0 >= 15, `labor and parts are all missing (${n0})`);
  await h.shot("missing");

  // bind: install, story 4 → the own item
  await card("miss", "labor.install.story4").click();
  await tid("gpr-bind").waitFor({ timeout: 5000 });
  await tid("gpr-bind-own-install-4").click();
  await waitFor(async () => {
    const it = (await catalog()).find((x) => x.id === "own-install-4");
    return it && it.attributes && it.attributes.work === "install" && it.attributes.story === "4";
  }, "the own item has the part's properties");
  await card("found", "labor.install.story4").waitFor({ timeout: 5000 });
  h.expect(/\$7(\.00)? \/ ft/.test(await card("found", "labor.install.story4").innerText()), "story 4: found, its own $7.00 / ft");

  // one row: a test item
  await card("miss", "labor.tile").click();
  await tid("gpr-bind-make").getByRole("button").click();
  // #2155: its «Цена» opens at once — «Сохранить» untouched keeps the sample price (rule 9)
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  await tid("qp-save").getByRole("button").click();
  await sheetGone(p);
  await waitFor(async () => (await gutterItems()).filter((x) => x.attributes.work === "tile" && x.placeholder === true).length === 1, "tile: one test item");
  await card("test", "labor.tile").waitFor({ timeout: 5000 });

  // all at once: test prices, «Отменить», again
  const before = (await gutterItems()).length;
  // a double press: the second makes nothing and keeps the first one's «Отменить» (rule 5)
  await tid("gpr-missing-n-action").getByRole("button").dblclick();
  await waitFor(async () => (await gutterItems()).length > before + 10, "all the missing items made");
  const made = (await gutterItems()).filter((x) => x.id !== "own-install-4");
  h.expect(made.every((x) => Number.isInteger(x.priceCents) && x.priceCents >= 0), "every made item has a price in whole cents (rule 8)");
  // #4178: the founder's list is the starting cost — those items are not samples (the default gutter 435¢ ÷ 2.6 ↑ = $1.68/ft, markup 0);
  // the rest stay samples (rule 9)
  const gut = made.find((x) => x.attributes && x.attributes.part === "gutter" && x.attributes.size === "5" && x.attributes.gauge === ".027");
  h.expect(gut && gut.placeholder === false && gut.costCents === 168 && gut.markupFromCompany === true && gut.markupBps === 1500 && gut.vendorTaxBps === 1025 && gut.priceCents === 213, `#4178 + #4376 + #5482: the default gutter at the founder's cost, the price with the tax 10.25 % and the company's 15 % (${gut && [gut.costCents, gut.priceCents, gut.markupBps, gut.placeholder]})`);
  h.expect(made.every((x) => x.placeholder === true || (x.placeholder === false && x.costCents > 0)), "every made item is a sample or the founder's cost");
  await pressUndo(p);
  await waitFor(async () => (await gutterItems()).length === before, "«Отменить»: the made items are gone");
  await tid("gpr-missing-n-action").getByRole("button").click();
  await waitFor(async () => (await gutterItems()).length > before + 10, "made again");
  await waitFor(async () => (await tid("gpr-missing-n-action").count()) === 0 && (await tid("gpr-samples").count()) === 1, "nothing left to make: no second press; #4364 the sample prices to set");
  h.expect((await missingCards()) === 0, "no row is missing");
  const all = await gutterItems();
  const sig = all.map((x) => `${x.unit}|${JSON.stringify(Object.entries(x.attributes).sort())}`);
  h.expect(new Set(all.map((x) => x.id)).size === all.length && new Set(sig).size === sig.length, "no duplicates: one item per id and per properties");
  await h.shot("made");

  // the module's page leads here (#4463, founder 16.12: the price list opens from the module's page, the settings' root has no «Прайс» row)
  await h.go("/company/modules/gutters");
  await tid("module-gutters-prices").click();
  await p.waitForURL(/\/module\/gutters\/prices$/, { timeout: 5000 });
  await h.go("/module/gutters/settings");
  await tid("gset-screen").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("gset-prices").count()) === 0, "the settings' root has no «Прайс» row");

  // the $ under the drawing: every item at a real price → no «тестовые цены»; the $ follows the install price
  await h.go("/today");
  await editDb((d) => ({ ...d, catalog: d.catalog.map((x) => (x.attributes && Object.keys(x.attributes).length ? { ...x, placeholder: false, priceCents: x.priceCents || 100, costCents: x.costCents === undefined ? undefined : x.costCents || 100 } : x)) }));
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.24;
  await p.mouse.move(b.x + b.width * 0.1, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.1 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await waitFor(async () => (await p.getByTestId("draw-svg").first().locator("line:not([id^=halo])").count()) === 1, "one run");
  const v0 = await viewTotal(p);
  h.expect(v0.total !== null && v0.total > 0, `every item priced: the whole-dollar sum on the review (#4331) (${v0.total})`);
  h.expect(!v0.test, "every part from the price list at a real price: no sample-price mark");
  const m0 = v0.total;
  // the same measurement again (?m=…): «Править чертёж» goes back in history, and the address changes after the screen
  // does — wait for the canvas's own address, not the review's (1280 dark on GitHub took the review's: no canvas, #727)
  await p.waitForURL(/\/module\/gutters\/draw\?(.*&)?m=/, { timeout: 8000 });
  const drawUrl = new URL(p.url()).pathname + new URL(p.url()).search;
  h.expect(!drawUrl.includes("/view"), `the canvas's address: ${drawUrl}`);
  // the measurement and its run are in the phone's store before the page is left (was: a fixed 1.3 s)
  const mid = new URL(p.url()).searchParams.get("m");
  const saved = async () => {
    const g = (await db()).moduleData?.gutters ?? { measurements: [], elements: [] };
    return g.measurements.some((x) => x.id === mid) && g.elements.some((e) => e.measurementId === mid && e.kind === "run");
  };
  await waitFor(saved, "the drawing is saved on the phone before it is opened again");
  await h.go("/today");
  await editDb((d) => ({ ...d, catalog: d.catalog.map((x) => (x.attributes && x.attributes.work === "install" && x.attributes.story === "1" ? { ...x, priceCents: x.priceCents + 1000 } : x)) }));
  await h.go(drawUrl);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await money()) > m0, `the $ follows the install price (${m0} → ${await money()})`);
  await h.shot("drawing");

  // the office and sales write the price list (app.is_staff, the core's /catalog); a tech has no way in and reads only
  for (const role of ["dispatcher", "sales"]) {
    await h.go("/today");
    await setRole(h, role);
    await h.go("/module/gutters/prices");
    await tid("gpr-screen").waitFor({ timeout: 5000 });
    h.expect((await tid("gpr-ro").count()) === 0, `${role} changes prices`);
  }
  await h.go("/today");
  await setRole(h, "tech");
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 5000 });
  await tid("gpr-ro").waitFor({ timeout: 5000 });
  h.expect((await tid("gpr-missing-n-action").count()) === 0, "a tech makes nothing");
  // the trial over: read only
  await h.go("/today");
  await setRole(h, "director");
  await editDb((d) => ({ ...d, company: { ...d.company, modules: { ...d.company.modules, gutters: { ...d.company.modules.gutters, trialEndsAt: "2020-01-01T00:00:00.000Z", unlimited: false } } } }));
  await h.go("/module/gutters/prices");
  await tid("gpr-locked").waitFor({ timeout: 5000 });
  h.expect((await tid("gpr-missing-n-action").count()) === 0, "the trial over: nothing to press");
  await h.shot("locked");
};
