/**
 * e2e 4819 — #4819 (code-review #4776): a way to «Просмотр замера» with no downspout yet, and on a phone on its side. Every view.
 * - gutters drawn, no downspout: the plate has TWO zones — the figures («86′ ›», open the review by `done()`) and the «＋ downspout» cell (puts the
 *   downspout tool on); neither takes the other's press;
 * - the phone on its side (932 × 430): the plate is there too — the figures open the review.
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e4819";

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
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" },
    // a finding of the drawing (since #4790 no price item is one): two ends that nearly meet — «Концы почти сходятся» (as e2e 4776)
    { id: `${M}-r2`, measurementId: M, kind: "run", geom: { a: [366, 8], b: [366, 200] }, attrs: { story: 1 }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  const open = async () => {
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await tid("draw-summary").waitFor({ timeout: 8000 });
  };
  await open();
  await tid("draw-next-press").waitFor({ timeout: 3000 });
  h.expect(/^gutter \d+′/.test((await tid("draw-summary").innerText()).trim()), "no downspout: the plate says the gutters' feet");
  // the reader hears what each zone does: the figures — the review, the «＋» — the tool
  h.expect(/просмотр/i.test((await tid("draw-summary").getAttribute("aria-label")) || ""), "the figures say «открыть просмотр замера»");
  h.expect((await tid("draw-next-press").getAttribute("aria-label")) === "Поставить downspout", "the «＋» cell says «Поставить downspout»");
  await h.shot("plate");
  // #4819 (design-review): no downspout on the drawing — «нет downspout» is not a finding at all (`drawingChecks` withholds it, canvas/checks.ts): the «＋» zone is the
  // decision next to it (rule 33), and «Проверить N» is only what else there is (here «Концы почти сходятся»; #4790: no price item)
  const nPlate = (await tid("draw-checks").count()) ? Number(((await tid("draw-checks").innerText()).match(/(\d+)/) || [])[1]) : 0;
  h.expect(nPlate > 0, "the seeded measurement has a finding on the plate («Проверить N»), so the «no downspout» check below really runs");
  await tid("draw-checks").click();
  {
    await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
    h.expect((await p.locator('[data-testid^="draw-check-no_ds:"]').count()) === 0, "no «нет downspout» row while there is no downspout on the drawing");
    const rows = await p.locator('[data-testid^="draw-check-"]').locator("visible=true").evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")).filter((id) => /^draw-check-[a-z_]+:/.test(id)));
    h.expect(rows.length === nPlate && rows.some((id) => id.startsWith("draw-check-near_corner:")), `the plate's N does not count it (N = ${nPlate}, rows ${rows.join(", ")})`);
    await pressEscUntilClosed(p, tid("draw-checks-sheet"));
  }

  // the «＋ downspout» cell: the tool goes on, the review does not open
  await tid("draw-next-press").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-tool-ds"] [aria-pressed], [data-testid="draw-tool-ds"][aria-pressed]')].some((e) => e.getAttribute("aria-pressed") === "true"), null, { timeout: 5000 })
    .catch(() => h.expect(false, "«＋ downspout» puts the downspout tool on"));
  h.expect((await tid("view-screen").count()) === 0, "the cell does not open the review");

  // the figures: the review opens (a downspout is not needed)
  await open();
  await tid("draw-summary").click();
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  h.expect(/from=draw/.test(p.url()), "the figures open the review as from the canvas (done())");

  // the phone on its side: the plate is there, the figures open the review
  await open();
  await p.setViewportSize({ width: 932, height: 430 });
  await tid("draw-summary").waitFor({ timeout: 8000 });
  await h.shot("lying");
  await tid("draw-summary").click();
  await tid("view-screen").first().waitFor({ timeout: 8000 });
};
