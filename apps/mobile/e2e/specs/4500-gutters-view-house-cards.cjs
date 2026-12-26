/**
 * e2e #4500 — «Что на доме» on the measurement's view (founder 16.12: «такими же карточками должно быть в замере»; DS §8.3а): each kind
 * its own card; a tap opens it in place — each piece of it («Gutter 1 · 20′»); another card opened closes the first.
 * Every view. The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, showSection } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4500";
const run = (n, a, b, size) => ({ id: `${M}-r${n}`, measurementId: M, kind: "run", geom: { a, b }, attrs: { size }, confidence: "drawn" });
const ds = (n, attrs = {}) => ({ id: `${M}-d${n}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-r${n}`, atIn: 12 }, attrs, confidence: "drawn" });

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const text = async (id) => (await tid(id).first().innerText()).replace(/\u00a0/g, " ").replace(/\s+/g, " ");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  // two 5″ gutters at an outside corner and a 6″ one apart; a downspout with an Extension 4′
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    run(1, [0, 0], [240, 0], "5"),
    run(2, [240, 0], [240, 120], "5"),
    run(3, [1000, 0], [1360, 0], "6"),
    ds(1, { bottom: { kind: "extension", lengthIn: 48 } }),
    ds(3),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  await showSection(p, "view-house");
  await tid("view-house").first().waitFor({ timeout: 8000 });

  // a card each kind: 5″, 6″, the downspouts, the corners — shut, with how many and the length
  for (const id of ["view-house-gutter-0", "view-house-gutter-1", "view-house-ds-0", "view-house-corners"]) await tid(id).first().waitFor({ timeout: 5000 });
  h.expect(/Gutter · 5″ · K-Style/.test(await text("view-house-gutter-0")) && /2 участка/.test(await text("view-house-gutter-0")), `the 5″ card (${await text("view-house-gutter-0")})`);
  h.expect((await p.getByTestId("view-house-gutter-0-0").locator("visible=true").count()) === 0, "shut at first: no pieces seen");
  // #4925 (founder 20.12: «углы внутренние, наружные»): the corners by kind at once, the count on the right, nothing to open
  const corners = (await text("view-house-corners")).replace(/\u00a0/g, " ");
  h.expect(/Наружные 1/.test(corners) && /1 шт/.test(corners), `the corners by kind, shut (${corners})`);
  h.expect((await tid("view-house-corners").first().getByRole("button").count()) === 0, "the corners row does not open");
  // #4925 (founder #5014, DS Б7): the found measurement has its «?» — where I am · what for · what to do, and «Где настроить» to the module's prices
  const help = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
  await help.waitFor({ timeout: 8000 });
  await help.click();
  for (const part of [/Это замер: что нарисовано на доме/]) await h.sheet().getByText(part).first().waitFor({ timeout: 5000 });
  await h.sheet().getByText("Где настроить: цены и прайс", { exact: true }).click();
  await p.waitForURL((u) => u.pathname === "/module/gutters/prices", { timeout: 8000 });
  h.expect(new URL(p.url()).pathname === "/module/gutters/prices", `the «?» leads to the prices (${p.url()})`);
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  await showSection(p, "view-house");
  await tid("view-house").first().waitFor({ timeout: 8000 });
  // #4925 (review, DS §8.14): «Чертёж ⌄» stands above «Что на доме»
  const fold = await tid("view-drawing-fold").first().boundingBox();
  const house = await tid("view-house").first().boundingBox();
  h.expect(!!fold && !!house && fold.y < house.y, "the drawing's fold is above «Что на доме»");
  await tid("view-house").first().scrollIntoViewIfNeeded();
  await h.shot("shut");

  // a tap opens it in place: each gutter of the kind
  await tid("view-house-gutter-0").first().click();
  await tid("view-house-gutter-0-0").first().waitFor({ timeout: 5000 });
  h.expect(/Gutter 1/.test(await text("view-house-gutter-0-0")) && /Gutter 2/.test(await text("view-house-gutter-0-1")), "the pieces: Gutter 1, Gutter 2");
  await tid("view-house-gutter-0-1").first().scrollIntoViewIfNeeded();
  await h.shot("open");

  // another card opened — the first one shuts (one at a time)
  await tid("view-house-ds-0").first().click();
  await tid("view-house-ds-0-0").first().waitFor({ timeout: 5000 });
  h.expect(/Extension 4′/.test(await text("view-house-ds-0-0")), `the downspout's bottom (${await text("view-house-ds-0-0")})`);
  await p.getByTestId("view-house-gutter-0-0").locator("visible=true").waitFor({ state: "detached", timeout: 5000 });
};
