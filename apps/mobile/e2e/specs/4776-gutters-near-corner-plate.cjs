/**
 * e2e 4776 — #4750 PR 3 (code-review): the checks' row of «Концы почти сходятся» (its press picks the gutter) and the plate's way to the review. Every view.
 * - «Концы почти сходятся»: the row's press (rule 34) closes the sheet and picks the GUTTER whose end it is (the plate says «Gutter № 1 …»,
 *   never «End cap»); «Оставить так» is the row's word, as in its neighbours;
 * - the plate's figures open the review by `done()` (the drawing is written first, `from=draw`): a stroke and an IMMEDIATE press on the plate —
 *   the new run is in the phone's data; «Править чертёж» comes back to the SAME canvas (one canvas, not a second one over it).
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, skipLength, canvasAt, editDrawing, unpick, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4776";
const [R1, R2] = [`${M}-r1`, `${M}-r2`];
const HINT = `near_corner:${R1}:${R2}`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const runsInStore = () => p.evaluate(([k, m]) => (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements) || []).filter((e) => e.measurementId === m && e.kind === "run").length, [KEY, M]);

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
  await tid("draw-checks").waitFor({ timeout: 8000 });
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  h.expect(/Концы почти сходятся/.test(await row.innerText()), "the row «Концы почти сходятся»");
  h.expect((await tid(`draw-check-pick-${HINT}`).count()) === 0, "no second button «Выбрать конец»: the row's press shows the place (rule 34)");
  h.expect((await tid(`draw-check-ok-${HINT}`).filter({ hasText: "Оставить так" }).count()) === 1, "«Оставить так» — the row's word, as in its neighbours");
  await h.shot("row");
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("draw-selected").waitFor({ timeout: 5000 });
  const said = (await tid("draw-selected").innerText()).trim();
  h.expect(/^Gutter/.test(said) && !/End cap/i.test(said), `a gutter is picked, not an end cap («${said}»)`);
  await h.shot("picked");

  // a stroke, and an IMMEDIATE press on the plate: the new run is written before the review opens
  const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
  const y = b.y + b.height * 0.72;
  await pickTool(p, "line"); // a ready drawing opens for looking (#5521)
  await canvasAt(p, b.x + b.width * 0.2, y);
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.3 * i) / 10), y);
  await p.mouse.up();
  await skipLength(p);
  // the new run is on the canvas (picked: «Gutter № 3 …») — then the press goes at once, before the 1 s write of the drawing is due
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.getClientRects().length > 0 && /№\s3/.test(e.textContent || "")), null, { timeout: 8000 });
  await unpick(p); // #4793: the picked gutter's plate opens its window; with nothing picked the figures open the review
  await tid("draw-summary").first().click();
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  h.expect(/from=draw/.test(p.url()), "the review opens as from the canvas (from=draw)");
  // the write is DONE BEFORE the review opens (`done()` flushes): the phone's copy follows within its 250 ms — read at once, well inside the
  // drawing's own 1 s timer (SAVE_AFTER_MS), so without the flush this is red
  await p.waitForFunction(([k, m]) => (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements) || []).filter((e) => e.measurementId === m && e.kind === "run").length === 3, [KEY, M], { timeout: 700 })
    .catch(async () => h.expect(false, `the stroke is in the phone's data as the review opens (${await runsInStore()} runs)`));
  await h.shot("view");

  // «Править чертёж» → the SAME canvas (one canvas under the header, not a second over it)
  await editDrawing(p);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("draw-surface").locator("visible=true").count()) === 1, "one canvas, not a second one over the first");
  h.expect(new URL(p.url()).searchParams.get("m") === M, "the same measurement");
};
