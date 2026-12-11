/**
 * e2e 4197 — an outlet only (#4160) with no gutter under it (spec 79 §5.7, С25, С24): its water goes nowhere.
 * - «Проверка чертежа»: «Под outlet нет gutter — воде некуда уйти» · «Outlet № 1 · Gutter № 1», with «Всё верно»;
 * - a press: the sheet closes, the outlet is picked; its window says the same words under «Поставить downspout» (not «в нижний gutter»);
 * - «Всё верно»: the hint goes, kept on the outlet in the store;
 * - a gutter drawn under it on the storey below (put in the store): no hint, the window says the water goes into the lower gutter.
 * Every view. The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, openDsMenu, dsMore } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e4197";
const R1 = `${M}-r1`;
const R2 = `${M}-r2`;
const O1 = `${M}-o1`;
const HINT = `outlet_nowhere:${O1}:${R1}`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const wide = (p.viewportSize()?.width ?? 0) > 390;
  const seed = async (withLower) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    st.db.moduleData = st.db.moduleData || {};
    const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
    g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    // the upper gutter (2nd storey) 30 ft, its only way out an outlet with no downspout; below it — nothing, or a 1st-storey gutter 2 ft out
    g.elements = [
      ...(g.elements || []).filter((e) => e.measurementId !== M),
      { id: R1, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 2 }, confidence: "drawn" },
      { id: O1, measurementId: M, kind: "downspout", geom: { runId: R1, atIn: 120 }, attrs: { outletOnly: true }, confidence: "drawn" },
      ...(withLower ? [
        { id: R2, measurementId: M, kind: "run", geom: { a: [0, 24], b: [360, 24] }, attrs: { story: 1 }, confidence: "drawn" },
        { id: `${M}-d2`, measurementId: M, kind: "downspout", geom: { runId: R2, atIn: 340 }, attrs: {}, confidence: "drawn" },
      ] : []),
    ];
    st.db.moduleData.gutters = g;
    await h.seed(KEY, st);
  };
  /** the outlet's window (its mark on the canvas) */
  const openOutlet = async () => {
    // the outlet's own mark (`mark-<id>`, SvgPainter) — the lower gutter's downspout has one too
    const r = await p.getByTestId("draw-svg").first().locator(`[id="mark-${O1}"]`).boundingBox();
    await openDsMenu(p, [r.x + r.width / 2, r.y + r.height / 2]);
    if (await tid("attr-ds-more").count()) await dsMore(p);
    await tid("attr-outlet-pipe").first().waitFor({ timeout: 8000 });
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  await seed(false);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить: \d+/ }).waitFor({ timeout: 8000 });

  // С25: the finding, the outlet by its own number and its gutter, «Всё верно» there
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  const said = (await row.innerText()).replace(/ /g, " ");
  h.expect(/Под outlet нет gutter — воде некуда уйти/.test(said), `С25: the finding (${said})`);
  h.expect(/Outlet № 1 · Gutter № 1/.test(said), `С25: the outlet and its gutter (${said})`);
  h.expect((await tid(`draw-check-ok-${HINT}`).count()) === 1, "С25: «Всё верно» on it");
  await h.shot("sheet");

  // a press: the sheet goes, the outlet is picked; its window says where the water goes — nowhere
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  // the outlet is picked (the chip below says it); on the phone no window opens by itself (wider, the side column is the picked part's)
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-summary"]')].some((e) => e.getClientRects().length > 0 && /Outlet\s№\s1/.test((e.textContent || "").replace(/\u00a0/g, " "))), null, { timeout: 8000 });
  if (!wide) h.expect((await tid("attr-outlet-pipe").count()) === 0, "С25: the press picks the outlet, opens no window");
  await openOutlet();
  const cap = (await tid("attr-outlet-pipe").first().innerText()).replace(/ /g, " ");
  h.expect(/Под outlet нет gutter — воде некуда уйти/.test(cap) && !/в нижний gutter/.test(cap), `С25: the window says it (${cap})`);
  await h.shot("window");
  if (!wide) await pressEscUntilClosed(p);

  // «Всё верно»: the hint goes and is kept on the outlet
  await tid("draw-checks").click();
  await tid(`draw-check-ok-${HINT}`).first().click();
  await p.waitForFunction(([k, id, key]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === id && (e.attrs?.checkOk || []).includes(key)),
    [KEY, O1, HINT], { timeout: 8000 });

  // С24: a 1st-storey gutter under it — no hint; the window: the water goes into the lower gutter
  await seed(true);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-svg").locator('[id^="mark-"]').first().waitFor({ timeout: 8000 });
  // the counter also counts the estimate's lines with no price (the group «Смета») — when it is there, the sheet has no outlet hint
  await tid("draw-svg").locator(`[id="mark-${O1}"]`).waitFor({ timeout: 8000 });
  if (await tid("draw-checks").count()) {
    await tid("draw-checks").click();
    await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
    const sheet = await tid("draw-checks-sheet").innerText();
    h.expect((await p.getByTestId(`draw-check-${HINT}`).count()) === 0 && !/Под outlet нет gutter/.test(sheet), `С24: no «Под outlet нет gutter» (${sheet})`);
    await pressEscUntilClosed(p);
  }
  await openOutlet();
  const cap2 = (await tid("attr-outlet-pipe").first().innerText()).replace(/ /g, " ");
  h.expect(/в нижний gutter/.test(cap2), `С24: the window says the lower gutter (${cap2})`);
  await h.shot("lower");
};
