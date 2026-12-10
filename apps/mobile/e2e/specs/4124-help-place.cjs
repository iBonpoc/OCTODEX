/**
 * e2e 4124 — «?» by its place (DS Б7 «место → размер»; design- and crm-reviewer 10.12): in a row of the header's round buttons
 * (the Gutters canvas: «‹» · «?» · «⋯») it is the round button 40 like its neighbours; by words (a row, a card, a large title)
 * the mark 18. The touch zone is 44 in both. Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const side = async (id) => { const b = await tid(id).boundingBox(); return b ? [Math.round(b.width), Math.round(b.height)] : null; };
  // the showcase: the mark by words stays 18, the header place is 40
  await h.go("/settings/design-system/windows");
  await tid("showcase-help-header").waitFor({ timeout: 8000 });
  const mark = await side("showcase-help-setting");
  h.expect(mark && mark[0] === 18 && mark[1] === 18, `by words: «?» 18 (${mark})`);
  const head = await side("showcase-help-header");
  h.expect(head && head[0] >= 40 && head[1] >= 40 && head[0] <= 44, `the header place: «?» 40 (${head})`);
  // the Gutters canvas: «?» is as big as «⋯» beside it
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-help").waitFor({ timeout: 8000 });
  const q = await side("draw-help");
  const back = await side("draw-back");
  h.expect(q && back && q[1] === back[1], `the canvas: «?» is the height of «‹» (${q} / ${back})`);
  await h.shot("canvas");
  await tid("draw-help").click();
  await p.locator('[aria-modal="true"]').last().waitFor({ timeout: 5000 });
};
