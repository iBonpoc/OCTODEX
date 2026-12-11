/**
 * e2e 4235 — «Соединить углом» (#4212, spec 79 §5.1, С36, С41). The drawing (put in before the app loads): Gutter № 1 along the top and
 * Gutter № 2 down the right, drawn short of their corner (6″ and 8″ off) — «Концы почти сходятся».
 * - «Проверка чертежа»: the row; its press closes the sheet and picks the gutter — under it the chip «Соединить углом с № 2»;
 * - the press: both ends meet at the corner in the store (Gutter № 1 ends at [240, 0], Gutter № 2 starts there), the hint is gone, the
 *   toast «Соединено углом» with «Вернуть»;
 * - «Вернуть»: the whole drawing as it was (both ends back).
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4235";
const [R1, R2] = [`${M}-r1`, `${M}-r2`];
const HINT = `near_corner:${R1}:${R2}`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stored = (test, what) =>
    p.waitForFunction(([k, r1, r2, src]) => {
      const es = (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || [];
      const a = es.find((e) => e.id === r1), b = es.find((e) => e.id === r2);
      return !!a && !!b && new Function("a", "b", `return ${src}`)(a.geom, b.geom);
    }, [KEY, R1, R2, test], { timeout: 8000 }).catch(() => h.expect(false, what));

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
    el(R1, "run", { a: [0, 0], b: [234, 0] }, { story: 1 }),
    el(R2, "run", { a: [240, 8], b: [240, 200] }, { story: 1 }),
    el(`${M}-d1`, "downspout", { runId: R1, atIn: 0 }),
    el(`${M}-d2`, "downspout", { runId: R2, atIn: 190 }),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить: \d+/ }).waitFor({ timeout: 8000 });
  const count = async () => Number(((await tid("draw-checks").first().innerText()).match(/Проверить: (\d+)/) || [])[1]);
  const before = await count();
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  h.expect(/Концы почти сходятся/.test(await row.innerText()), "С41: the row «Концы почти сходятся»");

  // the press: the place is shown, the gutter picked — the chip under it
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("draw-join").waitFor({ timeout: 8000 });
  h.expect(/^Соединить углом с №\s2$/.test((await tid("draw-join").innerText()).trim()), "С41: the chip «Соединить углом с № 2» (the other gutter's number)");
  await h.shot("chip");

  // С36: both ends meet at the corner; the hint is gone; «Соединено углом» with «Вернуть»
  await tid("draw-join").click();
  await stored("a.b[0] === 240 && a.b[1] === 0 && b.a[0] === 240 && b.a[1] === 0", "С36: both ends at the corner [240, 0] in the store");
  await tid("toast").filter({ hasText: "Соединено углом" }).waitFor({ timeout: 5000 }).catch(() => h.expect(false, "С41: the toast «Соединено углом»"));
  await tid("draw-join").waitFor({ state: "detached", timeout: 5000 }).catch(() => h.expect(false, "С36: no chip once joined"));
  // the finding is gone: «Проверить» one less (the demo's prices have no gutter items — «нет цены» stays)
  if (before > 1) await tid("draw-checks").filter({ hasText: `Проверить: ${before - 1}` }).waitFor({ timeout: 8000 }).catch(() => h.expect(false, "С36: the hint is gone («Проверить» one less)"));
  else await p.getByTestId("draw-checks").locator("visible=true").waitFor({ state: "detached", timeout: 8000 }).catch(() => h.expect(false, "С36: the hint is gone"));
  await h.shot("joined");

  // С41: «Вернуть» — the whole drawing as it was
  await tid("toast-undo").click();
  await stored("a.b[0] === 234 && a.b[1] === 0 && b.a[0] === 240 && b.a[1] === 8", "С41 «Вернуть»: both ends back where they were");
};
