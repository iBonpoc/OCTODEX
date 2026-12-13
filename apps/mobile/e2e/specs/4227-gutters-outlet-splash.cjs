/**
 * e2e 4227 — «Splash guard на нижнем gutter» in the outlet's window (#4197 PR-2b, spec 79 §5.7, С28, С30).
 * The drawing (put in before the app loads): Gutter № 1 on the 2nd storey with its pipe and Outlet № 1 over Gutter № 2 (1st storey);
 * Gutter № 3 on the 1st storey with Outlet № 2 — nothing under it.
 * - Outlet № 1's window: the switch «Splash guard на нижнем gutter», off; under it «Gutter № 2»; on and «Сохранить» — kept in the store;
 * - Outlet № 2's window: no such row (no gutter below).
 * - #4228: the crew's list — Outlet № 1 says «Splash guard на Gutter № 2», Outlet № 2 does not; since #4331 (founder 13.12) the overview has no
 *   outlets' list — it is checked in the crew's PDF («⋯ → Документы бригады»).
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters, openDsMenu, winSave, winClose, crewPdf } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4227";
const [R1, R2, R3] = [`${M}-r1`, `${M}-r2`, `${M}-r3`];
const [O1, O2] = [`${M}-o1`, `${M}-o2`];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the window of an outlet: two taps on its mark */
  const openOutlet = async (id) => {
    const box = await p.locator(`#mark-${id}`).first().boundingBox();
    await openDsMenu(p, [box.x + box.width / 2, box.y + box.height / 2]);
    await tid("attr-outlet-pipe").first().waitFor({ timeout: 8000 });
  };
  const splashKept = (v) => p.waitForFunction(([k, id, v]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === id && !!e.attrs?.splashGuard === v), [KEY, O1, v], { timeout: 8000 });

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

  // С28: Outlet № 1 over Gutter № 2 — the switch, off, «Gutter № 2» under it
  await openOutlet(O1);
  const sw = tid("attr-outlet-splash").first(); // the row is the switch (ToggleRow: role «switch», aria-checked)
  await sw.waitFor({ timeout: 5000 });
  h.expect(/Splash guard на нижнем gutter/.test(await tid("attr-outlet-splash-row").innerText()), "С28: the row says «Splash guard на нижнем gutter»");
  h.expect(/Gutter № 2/.test((await tid("attr-outlet-splash-on").innerText()).replace(/ /g, " ")), "С28: under it — the gutter below, «Gutter № 2»");
  h.expect((await sw.getAttribute("aria-checked")) !== "true", "С28: off by default");
  await sw.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="attr-outlet-splash"]')].some((e) => e.getClientRects().length > 0 && e.getAttribute("aria-checked") === "true"), null, { timeout: 5000 });
  await h.shot("window");
  await winSave(p);
  await splashKept(true).catch(() => h.expect(false, "С28: «Сохранить» keeps the splash guard on the outlet"));

  // С30: Outlet № 2 has nothing below — no row
  await openOutlet(O2);
  await tid("attr-outlet-nowhere").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-outlet-splash-row").count()) === 0, "С30: no gutter below — no splash guard row");
  await winClose(p);

  // #4228 / #4331: the crew sees it — the outlets' rows of the crew's PDF (the same rule as the estimate)
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid^="view-outlet-"]').count()) === 0 && (await p.getByTestId("view-details").count()) === 0, "#4331 no outlets' list on the overview");
  const { text } = await crewPdf(p);
  // the outlets' numbers follow the drawing's order (a saved window may move one — #4159 «не взято»): each is found by its own gutter
  const lines = text.split("\n").map((x) => x.replace(/\s+/g, " ")).filter((x) => /^O\d+ · Outlet/.test(x));
  const onUpper = lines.filter((x) => /Gutter № 1\b/.test(x)), onThird = lines.filter((x) => /Gutter № 3\b/.test(x));
  h.expect(onUpper.length === 1 && /Splash guard на Gutter № 2/.test(onUpper[0]), `#4228: the outlet on Gutter № 1 says the splash guard on Gutter № 2 (${JSON.stringify(lines)})`);
  h.expect(onThird.length === 1 && !/Splash guard/.test(onThird[0]), `#4228: the outlet on Gutter № 3 (nothing below) has none (${JSON.stringify(lines)})`);
  await h.shot("overview");
};
