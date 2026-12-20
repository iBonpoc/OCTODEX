/**
 * e2e 4874 — «Нет downspout — воде некуда уйти»: the fix next to the finding (#4874, rule 33; DS §13.2). Every view.
 * The drawing (put in before the app loads): Gutter № 1 (30 ft) with a downspout, Gutter № 2 apart (40 ft) with none.
 * - «Проверка чертежа»: the row «Нет downspout» of Gutter № 2; the drawing is not changed by itself;
 * - a press on the row: the sheet closes, Gutter № 2 is picked, under it «Поставить downspout» (the same plate as «Воды больше», #4221);
 * - the plate: Gutter № 2 gets its downspouts by the company's rule (one «Назад»), the finding gone, no plate.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4874";
const [R1, R2] = [`${M}-r1`, `${M}-r2`];
const HINT = `no_ds:${R2}`;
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
    el(R1, "run", { a: [0, 0], b: [360, 0] }, { story: 1 }),
    el(R2, "run", { a: [0, 240], b: [480, 240] }, { story: 1 }),
    el(`${M}-d1`, "downspout", { runId: R1, atIn: 0 }),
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
  const said = (await row.innerText()).replace(/ /g, " ");
  h.expect(/Нет downspout/.test(said), `the finding (${said})`);
  h.expect((await p.evaluate(onR2, [KEY, R2])) === 0, "a finding only: Gutter № 2 still has no downspout");
  h.expect(/покажем место и поставим downspout/.test(said), `the row says its press leads to the fix (${said})`);
  await h.shot("sheet");

  // the press: the sheet closes, Gutter № 2 picked, the chip under it
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  const chip = tid("draw-ds-load");
  await chip.waitFor({ timeout: 8000 });
  h.expect(/Поставить downspout/.test(await chip.innerText()), "the chip «Поставить downspout»");
  await h.shot("chip");

  await chip.click();
  await p.waitForFunction(([k, r2]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "downspout" && e.geom?.runId === r2).length >= 1, [KEY, R2], { timeout: 8000 });
  await p.getByTestId("draw-ds-load").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  // rule 5: «Вернуть» on the toast takes them off again (the leader of shift 63)
  h.expect(/Поставлено downspout: \d+/.test(await tid("toast-text").first().innerText()), "the toast says what was put");
  const left = before - 1;
  if (left > 0) await tid("draw-checks").filter({ hasText: new RegExp(`Проверить ${left}(\\D|$)`) }).waitFor({ timeout: 8000 });
  else await p.getByTestId("draw-checks").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  h.expect(true, "Gutter № 2 has its downspout, «Проверить» one less, the plate gone");
  await h.shot("put");
  await tid("toast").getByRole("button", { name: "Вернуть" }).first().click();
  await p.waitForFunction(([k, r2]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout" && e.geom?.runId === r2).length === 0, [KEY, R2], { timeout: 8000 });
  h.expect(true, "«Вернуть»: Gutter № 2 has no downspout again");
};
