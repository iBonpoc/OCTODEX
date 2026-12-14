/**
 * e2e 3615 — the demo opens with Gutters on and one example measurement (#3615 from #3583; founder: the site showed an empty canvas
 * because the module was off). Every view. The demo as the site shows it (`moduleDemo = "on"`):
 * - «Компания → Модули»: «Без срока», no «Подключить» to press;
 * - «Замеры»: the example at the first demo client's house (1420 Oak Grove Ave); its card shows «Что на доме» and the drawing — folded to one
 *   line since #4331, opened by a press.
 * Finds things by testID; waits on what it checks.
 */
const { openDrawing } = require("../gutters.cjs");

exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 8000 });
  h.expect((await tid("module-gutters-enable").count()) === 0, "on already: no «Подключить» to press");
  await h.shot("modules-on");

  await h.go("/module/gutters/list");
  const row = tid("measurement-gm-demo-1");
  await row.waitFor({ timeout: 8000 });
  h.expect(/1420 Oak Grove Ave/.test(await row.innerText()), `the example at the demo client's house (${await row.innerText()})`);
  await h.shot("list-example");

  await h.go("/module/gutters/view?m=gm-demo-1");
  await tid("view-house-gutter-0").waitFor({ timeout: 8000 });
  await openDrawing(p);
  const runs = await p.getByTestId("view-drawing").locator("visible=true").first().locator("line, path, polyline").count();
  h.expect(runs > 0, `its card shows the drawing (${runs} strokes)`);
  await h.shot("card-example");
};
