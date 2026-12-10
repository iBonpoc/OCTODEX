/**
 * e2e 4081 — #2195 п.6 (design review of #2186): the 4th step of «Как рисовать» («Двумя пальцами — приблизить…» / «Ctrl/⌘ + колесо —
 * приблизить») showed the magnifier `search` — it read as «search». Now its own icon `pinch` (DS §18.1): two filled fingertips and two
 * short arrows out, on the «\» axis — not the magnifier, not «Открыть» (`expand`).
 * - an empty canvas: the zoom step draws the `pinch` picture (its filled dots), not `search`;
 * - the showcase «Значки» has `pinch` among the icons.
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

const PINCH = "M7.5 7.5 4 4M4 7.5V4h3.5M16.5 16.5 20 20M16.5 20H20v-3.5";
const SEARCH = "M4.5 10.5a6 6 0 1 0 12 0a6 6 0 1 0 -12 0ZM15 15l5.5 5.5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const paths = (loc) => loc.first().evaluate((el) => [...el.querySelectorAll("path")].map((x) => x.getAttribute("d") || ""));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-help-zoom").waitFor({ timeout: 8000 });
  const step = await paths(tid("draw-help-zoom"));
  h.expect(step.some((d) => d.startsWith(PINCH)), `the zoom step draws «pinch» (${step.join(" | ").slice(0, 160)})`);
  h.expect(!step.some((d) => d === SEARCH), "…not the magnifier");
  h.expect(step.some((d) => /^M8\.9 10a1\.1/.test(d) && d !== PINCH), "…its fingertips are filled (the dots layer)");
  await h.shot("help");

  await h.go("/settings/design-system/icons");
  await tid("showcase-icon-pinch").waitFor({ timeout: 8000 });
  h.expect((await paths(tid("showcase-icon-pinch"))).some((d) => d.startsWith(PINCH)), "the showcase «Значки» has «pinch»");
};
