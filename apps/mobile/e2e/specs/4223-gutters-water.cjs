/**
 * e2e 4223 — an outlet with nowhere for its water (#4197 PR-2a, spec 79 §5.7, С25, С27).
 * The drawing (put in before the app loads): Gutter № 1 on the 2nd storey with its pipe and Outlet № 1 over Gutter № 2 (1st storey) —
 * the water falls into Gutter № 2, no hint; Gutter № 3 on the 1st storey with its pipe and Outlet № 2 — nothing under it.
 * - «Проверка чертежа»: «Под outlet нет gutter — воде некуда уйти» · «Outlet № 2 · Gutter № 3», only for Outlet № 2;
 * - a press: the sheet closes, Outlet № 2 is picked and its window says «Ниже нет gutter — воде некуда уйти» (not «вода уходит в нижний
 *   gutter»);
 * - «Оставить так»: the hint leaves the list («Проверить» one less), the key is kept on the outlet in the store.
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters, winClose } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e4223";
const [R1, R2, R3] = [`${M}-r1`, `${M}-r2`, `${M}-r3`];
const [O1, O2] = [`${M}-o1`, `${M}-o2`];
const HINT = `outlet_nowhere:${O2}:${R3}`;

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const count = async () => Number(((await tid("draw-checks").first().innerText()).match(/Проверить (\d+)/) || [])[1]);
  const openChecks = async () => {
    await tid("draw-checks").filter({ hasText: /Проверить \d+/ }).waitFor({ timeout: 8000 });
    await tid("draw-checks").click();
    await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  };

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
    el(R3, "run", { a: [0, 360], b: [360, 360] }, { story: 1 }),
    el(`${M}-d1`, "downspout", { runId: R1, atIn: 0 }),
    el(O1, "downspout", { runId: R1, atIn: 240 }, { outletOnly: true }),
    el(`${M}-d2`, "downspout", { runId: R2, atIn: 0 }),
    el(`${M}-d3`, "downspout", { runId: R3, atIn: 0 }),
    el(O2, "downspout", { runId: R3, atIn: 240 }, { outletOnly: true }),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openChecks();
  const before = await count();
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  const said = (await row.innerText()).replace(/ /g, " ");
  h.expect(/Под outlet нет gutter — воде некуда уйти/.test(said), `С25: the finding (${said})`);
  h.expect(/Outlet № 2 · Gutter № 3/.test(said), `С25: the outlet and its gutter (${said})`);
  h.expect((await p.locator(`[data-testid^="draw-check-outlet_nowhere:${O1}:"]`).count()) === 0, "С25: the outlet over Gutter № 2 has no hint");
  await h.shot("sheet");

  // the press: the outlet picked, its window says there is no gutter below
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("attr-outlet-nowhere").waitFor({ timeout: 8000 });
  h.expect(/Ниже нет gutter — воде некуда уйти/.test((await tid("attr-outlet-nowhere").innerText()).replace(/ /g, " ")), "С25: the outlet's window says the water has nowhere to go");
  h.expect((await tid("attr-outlet-hint").count()) === 0, "С25: not «вода уходит в нижний gutter»");
  await h.shot("window");
  await winClose(p);
  if (!wide) await p.getByTestId("attr-outlet-nowhere").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });

  // С27: «Оставить так» — kept on the outlet itself
  await openChecks();
  await tid(`draw-check-ok-${HINT}`).click();
  await p.waitForFunction(([k, id, key]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === id && (e.attrs?.checkOk || []).includes(key)), [KEY, O2, HINT], { timeout: 8000 })
    .catch(() => h.expect(false, "С27: the key is kept on the outlet in the store"));
  await tid("draw-checks-kept").filter({ hasText: /Оставлено так/ }).waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p);
  if (before > 1) await tid("draw-checks").filter({ hasText: `Проверить ${before - 1}` }).waitFor({ timeout: 8000 });
  else await tid("draw-checks").waitFor({ state: "detached", timeout: 8000 });
};
