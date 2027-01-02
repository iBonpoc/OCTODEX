/**
 * e2e 4221 — «Воды больше — поставьте downspout» (#4221, founder 12.12: «давай подсказку только»; spec 79 §5.8).
 * The drawing (put in before the app loads): Gutter № 1 on the 2nd storey (30 ft) with its pipe and Outlet O1 at 20 ft over Gutter № 2
 * (1st storey, 40 ft, one downspout). The outlet brings 15 ft of water (30 ft ÷ two drains): 40 + 15 ft wants two downspouts.
 * - С42 «Проверка чертежа»: «Воды больше — поставьте downspout» · «Gutter № 2 · downspout 1 из 2»; the drawing is not changed by itself
 *   (still one downspout on Gutter № 2 in the store — the estimate as it was);
 * - a press on the row: the sheet closes, Gutter № 2 is picked, under it the row «Поставить downspout» of its window;
 * - С46 the chip: a second downspout on Gutter № 2 in the store, the hint gone («Проверить» one less), no chip.
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4221";
const [R1, R2] = [`${M}-r1`, `${M}-r2`];
const HINT = `ds_load:${R2}:2`;
const onR2 = ([k, r2]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "downspout" && e.geom?.runId === r2).length;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const el = (id, kind, geom, attrs = {}) => ({ id, measurementId: M, kind, geom, attrs, confidence: "drawn" });
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    el(R1, "run", { a: [0, 0], b: [360, 0] }, { story: 2 }),
    el(R2, "run", { a: [0, 120], b: [480, 120] }, { story: 1 }),
    el(`${M}-d1`, "downspout", { runId: R1, atIn: 0 }),
    el(`${M}-o1`, "downspout", { runId: R1, atIn: 240 }, { outletOnly: true }),
    el(`${M}-d2`, "downspout", { runId: R2, atIn: 0 }),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить \d+/ }).waitFor({ timeout: 8000 });
  // the demo price list is empty — «Проверить» has no price item (#4790): the difference is what counts
  const before = Number(((await tid("draw-checks").first().innerText()).match(/Проверить (\d+)/) || [])[1]);
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  const said = (await row.innerText()).replace(/ /g, " ");
  h.expect(/Воды больше — поставьте downspout/.test(said), `the finding (${said})`);
  h.expect(/Gutter № 2 · downspout 1 из 2/.test(said), `the gutter and its downspouts against the water's (${said})`);
  h.expect((await p.evaluate(onR2, [KEY, R2])) === 1, "a hint only: Gutter № 2 still has one downspout (the estimate is not changed by itself)");
  await h.shot("sheet");

  // the press: the sheet closes, Gutter № 2 picked, its window with the row (#5546)
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  const chip = tid("attr-ds-load");
  await chip.waitFor({ timeout: 8000 });
  h.expect(/Поставить downspout/.test(await chip.innerText()), "the row «Поставить downspout» of its window");
  await h.shot("chip");

  await chip.click();
  await p.waitForFunction(([k, r2]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "downspout" && e.geom?.runId === r2).length === 2, [KEY, R2], { timeout: 8000 });
  await p.getByTestId("attr-ds-load").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  const left = before - 1;
  if (left > 0) await tid("draw-checks").filter({ hasText: new RegExp(`Проверить ${left}(\\D|$)`) }).waitFor({ timeout: 8000 });
  else await p.getByTestId("draw-checks").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  h.expect(true, "a second downspout on Gutter № 2, «Проверить» one less, the row gone");
  await h.shot("put");
};
