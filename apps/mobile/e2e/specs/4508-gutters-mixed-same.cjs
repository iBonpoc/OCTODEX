/**
 * e2e #4508 — gutters of two sizes in one measurement (founder 16.12): «Проверить» says it with the kinds and how many, the press
 * opens «Сделать одинаковыми», the picked kind goes to every gutter (the store), «Вернуть» on the toast brings them back, the hint is gone.
 * #4541: a kind with no price in the company's list says «Нет цены» in its row: the company's own kind (5″ K-Style, its items made from
 * «Цены и прайс») does not, the other (6″) does.
 * Every view. The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const { undo } = require("../estimateLine.cjs");
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e4508";
const run = (n, x, size) => ({ id: `${M}-r${n}`, measurementId: M, kind: "run", geom: { a: [x, 0], b: [x + 240, 0] }, attrs: { size }, confidence: "drawn" });
const ds = (n) => ({ id: `${M}-d${n}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-r${n}`, atIn: 12 }, attrs: {}, confidence: "drawn" });
const HINT = "mixed_gutter:k:5|k:6";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const sizes = () => p.evaluate(([k, m]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.measurementId === m && e.kind === "run").map((e) => e.attrs?.size).sort().join(","), [KEY, M]);

  const waitSizes = async (want, what) =>
    h.expect(await waited(p.waitForFunction(([k, m, w]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.measurementId === m && e.kind === "run").map((e) => e.attrs?.size).sort().join(",") === w, [KEY, M, want], { timeout: 8000 })), `${what} (${await sizes()})`);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  // #4541: the items of the company's own kind made (5″ K-Style); the 6″ has none
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  await tid("gpr-missing-n-action").getByRole("button").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).filter((x) => x.attributes && x.attributes.part === "gutter").length > 0, KEY, { timeout: 8000 });
  // #5428: the company has written these prices — a made item is only an example until then
  await h.go("/today");
  const own = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  own.db.catalog = own.db.catalog.map((x) => (x.attributes && x.attributes.part ? { ...x, placeholder: false } : x));
  await h.seed(KEY, own);
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  // two 5″ K-Style gutters and one 6″, apart; a downspout on each (no other hint about water)
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), run(1, 0, "5"), run(2, 1000, "5"), run(3, 2000, "6"), ds(1), ds(2), ds(3)];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить \d+/ }).waitFor({ timeout: 8000 });

  // С2: the finding, the kinds and how many, the main one first
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  const said = (await row.innerText()).replace(/\u00a0/g, " ");
  h.expect(/Gutter разных видов/.test(said), `the finding (${said})`);
  h.expect(/5″ K-Style · 2 шт\., 6″ K-Style · 1 шт\./.test(said), `the kinds, the main one first (${said})`);
  h.expect(/Сделайте одинаковыми, если так не задумано/.test(said), `what to do (rule 33) (${said})`);
  h.expect((await tid(`draw-check-ok-${HINT}`).count()) === 0, "the row leads to the fix; «Оставить так» is in «Сделать одинаковыми»");
  await h.shot("sheet");

  // С5: the press → «Сделать одинаковыми» → 5″ K-Style → every gutter 5″, the hint gone
  await row.click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("draw-same-sheet").waitFor({ timeout: 8000 });
  h.expect(/больше всего/.test(await tid("draw-same-k:5").innerText()), "the main kind first, «больше всего»");
  h.expect((await tid("draw-same-ok").count()) === 1, "«Оставить так» — the second path");
  // #4541: no gutter item in the demo's list — each kind says so before it is picked (the director sees prices)
  h.expect(!/Нет цены/.test(await tid("draw-same-k:5").innerText()), `#4541: 5″ has its price — no «Нет цены» (${await tid("draw-same-k:5").innerText()})`);
  h.expect(/Нет цены/.test(await tid("draw-same-k:6").innerText()), `#4541: 6″ has none — «Нет цены» (${await tid("draw-same-k:6").innerText()})`);
  await h.shot("same");
  await tid("draw-same-k:5").click();
  await p.waitForFunction(([k, m]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.measurementId === m && e.kind === "run").every((e) => e.attrs?.size === "5"), [KEY, M], { timeout: 8000 });
  await tid("toast").filter({ hasText: "Сделано одинаковыми" }).first().waitFor({ timeout: 5000 });
  await h.shot("toast");
  // rule 5: «Вернуть» on the toast brings the 6″ back; then made the same again
  h.expect(await undo(h), "«Вернуть» on the toast");
  await waitSizes("5,5,6", "«Вернуть»: the 6″ gutter is back");
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  await tid(`draw-check-${HINT}`).first().click({ position: { x: 40, y: 12 } });
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("draw-same-k:5").click();
  await waitSizes("5,5,5", "made the same again");
  // #4541: every gutter is the priced 5″ now — nothing may be left to check at all («Проверить» gone); else the hint is not in the sheet
  const gone = await p.getByTestId("draw-checks").locator("visible=true").waitFor({ state: "detached", timeout: 8000 }).then(() => true, () => false);
  if (!gone) {
    await tid("draw-checks").click();
    await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
    h.expect((await p.getByTestId(`draw-check-${HINT}`).count()) === 0, "the hint is gone");
    await h.shot("after");
    await pressEscUntilClosed(p);
    await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  } else await h.shot("after");

  await h.go(`/module/gutters/draw?m=${M}`);
  h.expect((await sizes()) === "5,5,5", "saved as 5″ (the store keeps it after a reload)");
};
