/**
 * e2e 5149 (10 ft of downspout a storey, the founder 23.12: «В смете считай 10 фит даунспота на этаж»). Every view.
 * A house 40 × 30 of one storey with 4 downspouts bent on site: the plate says 40′ (it was 50); the window — «В смету и заказ: 10 ft», a typed
 * 14 ft — 20; the review — 40′ on the right, the length with the bends in each row.
 */
const { enableGutters, showSection } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e5149ft";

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
  g.measurements = [...(g.measurements || []), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const c = [[0, 0], [480, 0], [480, 360], [0, 360]];
  g.elements = [
    ...(g.elements || []),
    ...c.map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a, b: c[(i + 1) % 4] }, attrs: { story: 1 }, confidence: "drawn" })),
    ...c.map((_, i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${i}`, atIn: 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" })),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const says = async (id, re, what) => {
    const ok = await p.waitForFunction(([i, s]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.getClientRects().length && new RegExp(s).test((e.textContent || "").replace(/\u00a0/g, " "))), [id, re], { timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, `${what} (${JSON.stringify(await tid(id).allInnerTexts())})`);
  };

  // the review: what is ordered on the right, each one's length with the bends in its row
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  await showSection(p, "view-house");
  await tid("view-house-ds-0").first().waitFor({ timeout: 8000 });
  await says("view-house-ds-0", "[^\\d]40′", "the review: 40′");
  await tid("view-house-ds-0").first().click();
  await says("view-house-ds-0-0", "10′ · длина 11′ 6″", "each one: 10′ to order, its length beside");
  await tid("view-house-ds-0").first().scrollIntoViewIfNeeded();
  await h.shot("review");

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await says("draw-summary", "140′.*40′", "the plate: 40′ of downspout");

  const mark = await p.getByTestId("draw-svg").first().locator(`[id="mark-${M}-d0"]`).first().boundingBox();
  await p.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
  if (!(await tid("attr-panel").count())) { await tid("draw-selected").waitFor({ timeout: 5000 }); if (!(await tid("attr-panel").count())) await tid("draw-selected").click(); }
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await says("attr-ds-order", "В смету и заказ: 10 ft", "the window: 10 ft to order");
  await tid("attr-ds-order").first().scrollIntoViewIfNeeded();
  await h.shot("window");
  await tid("attr-ds-length").first().locator("input").fill("14");
  await says("attr-ds-order", "В смету и заказ: 20 ft", "a typed 14 ft: 20 to order");
  await h.shot("window-own");
};
