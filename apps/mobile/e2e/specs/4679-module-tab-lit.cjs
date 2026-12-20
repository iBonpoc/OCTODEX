/**
 * e2e 4679 — a card opened from the module's tab keeps that tab lit (#4679, «Мост №4» iPhone 18.12: a measurement opened from «Gutters»
 * lit «Главная»; by the source, audit 12 §1, DS «Нижняя панель»). The phone's bar only (820/1280 have the side menu, no bar).
 * С1. ДАНО модуль включён, телефон (390). КОГДА вкладка «Gutters» → замер из списка. ТОГДА горит «Gutters», «Главная» — нет.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  if (h.layout.width > 390) return; // no bottom bar from 820
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const lit = (id) => p.evaluate((x) => document.querySelector(`[data-testid="tab-bar"] [data-testid="${x}"]`)?.getAttribute("aria-selected") === "true", id);
  const waitLit = async (id, on, what) => {
    const t0 = Date.now();
    while ((await lit(id)) !== on && Date.now() - t0 < 5000) await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true))));
    h.expect((await lit(id)) === on, what);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  // one measurement in the list (the demo has none): a draft with one gutter
  const KEY = "octo.db.v5";
  const M = "e2e4679";
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" }];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go("/today");
  await tid("tab-module-gutters-list").click();
  await p.waitForURL(/\/module\/gutters\/list/, { timeout: 8000 });
  const row = p.locator('[data-testid^="measurement-"]').locator("visible=true").first();
  await row.waitFor({ timeout: 8000 });
  await row.click();
  await p.waitForURL((u) => /\/module\/gutters\//.test(u.pathname) && !/\/list/.test(u.pathname), { timeout: 8000 });
  await tid("tab-bar").waitFor({ timeout: 8000 });
  await waitLit("tab-module-gutters-list", true, "С1: the measurement opened from «Gutters» lights «Gutters»");
  h.expect(!(await lit("tab-home")), "С1: «Главная» is not lit");
  await h.shot("from-tab");
};
