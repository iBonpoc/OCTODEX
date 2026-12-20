/**
 * e2e 5351 — #535 (founder 20.12: «эти аутлеты нужно делать на выбор»; spec 33-gutters-parts П18.16 С2, С3). Every view.
 * С2 ДАНО водосток 2×3 КОГДА в его окне (Ещё → Outlet) выбран «Round 2⅜″» ТОГДА он записан в замер, а «Цены и прайс» после «Создать позиции
 *    сразу» показывает «Outlet 2⅜″ Round» по стартовой цене $1.89 (прайс основателя, #4178).
 * С3 ДАНО тот же водосток КОГДА открыт выбор Outlet ТОГДА прямоугольного 2×3 нет среди круглых — «Как у downspout · 2×3» первым; квадратного у
 *    круглой трубы нет — модульный test/gutterOutletChoice.test.ts.
 * The measurement is put in before the app loads (h.seed). Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters, openDsMenu, openAttrMore, pickAttr, winSave } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e535";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const ds = () => p.evaluate(([k, m]) => (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements) || []).find((e) => e.measurementId === m && e.kind === "downspout"), [KEY, M]);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" },
    { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: `${M}-r1`, atIn: 180 }, attrs: { shape: "rect", size: "2x3" }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openDsMenu(p);
  await openAttrMore(p);
  await tid("attr-outlet").waitFor({ timeout: 5000 });
  // С3: the pipe's own first, the round ones after it
  await p.getByTestId("attr-outlet-button").locator("visible=true").first().click();
  await p.locator('[data-testid$="round:2-3/8"]').locator("visible=true").first().waitFor({ timeout: 5000 }); // the menu is open (820/1280: a menu at the field)
  const keys = await p.locator('[data-testid*="round:2-3/"]').locator("visible=true").evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")).filter((id) => /round:/.test(id)));
  h.expect(keys.some((k) => /round:2-3\/8$/.test(k)) && keys.some((k) => /round:2-3\/4$/.test(k)), `С3: Round 2⅜″ and 2¾″ are offered (${keys.join(", ")})`);
  h.expect(/Как у downspout · 2×3/.test(await tid("attr-outlet").innerText()), "С3: the pipe's own outlet is the one shown at first");
  await pressEscUntilClosed(p, p.locator('[data-testid$="round:2-3/8"]').locator("visible=true").first());
  await h.shot("outlet-field");

  // С2: Round 2⅜″ — written into the measurement
  await pickAttr(p, "attr-outlet", "round:2-3/8");
  await winSave(p);
  await p.waitForFunction(([k, m]) => { const d = (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements) || []).find((e) => e.measurementId === m && e.kind === "downspout"); return d?.attrs?.outlet?.shape === "round" && d.attrs.outlet.size === "2-3/8"; }, [KEY, M], { timeout: 8000 })
    .catch(async () => h.expect(false, `С2: the outlet is written (${JSON.stringify((await ds())?.attrs)})`));

  // С2: the price list has the round outlet of the drawing; made from the list — the founder's $1.89
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  if (await p.getByTestId("gpr-missing-n").locator("visible=true").count()) await tid("gpr-missing-n-action").getByRole("button").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.part === "outlet" && x.attributes?.shape === "round" && x.attributes?.size === "2-3/8"), KEY, { timeout: 8000 });
  const it = await p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).find((x) => x.attributes?.part === "outlet" && x.attributes?.shape === "round" && x.attributes?.size === "2-3/8"), KEY);
  h.expect(it.costCents === 189 && !it.placeholder, `С2: Outlet 2⅜″ Round made at the founder's $1.89 (${it.costCents}, sample ${!!it.placeholder})`);
  h.expect(/2⅜″/.test(it.name), `С2: its name says 2⅜″ (${it.name})`);
  await h.shot("prices");
};
