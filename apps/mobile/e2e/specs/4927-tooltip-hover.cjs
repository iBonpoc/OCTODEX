/**
 * e2e 4927 — the one hover tip (DS Б6, Н-51; #4864), every view: on a tablet / desktop a mouse over a canvas tool shows its word after
 * `tipDelayMs` (500) and it goes at once on leaving; a keyboard focus shows it at once; on a phone (390) the hover shows none.
 */
const { enableGutters } = require("../gutters.cjs");
const { escOnPage } = require("../sheet.cjs");

exports.aim = true; // the canvas as it opens (#5523): the runner's press of the pencil says «Рисовать gutter» by the same plate for 1.5 s

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const phone = (p.viewportSize()?.width ?? 0) < 600;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-tool-line").waitFor({ timeout: 8000 });
  const tip = () => p.getByTestId("tooltip").locator("visible=true").count();
  const box = await tid("draw-tool-line").boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // a phone shows no tip by hover — the rule is a unit test (`tipShows`, test/tooltip.test.ts); an absence cannot be waited for here
  if (phone) return;
  h.expect((await tip()) === 0, "the tip does not show at once under a mouse (the delay)");
  await p.getByTestId("tooltip").first().waitFor({ state: "visible", timeout: 3000 });
  h.expect(/Gutter|Желоб|Canaleta/i.test(await p.getByTestId("tooltip").first().innerText()), "the tip says the tool's word");
  await h.shot("tip");
  await p.mouse.move(2, 2);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="tooltip"]').length === 0, null, { timeout: 2000 });
  h.expect((await tip()) === 0, "the tip goes at once on leaving");
  // a keyboard focus shows it at once (a key press first: `:focus-visible` follows the last input), Esc puts it away
  await p.keyboard.press("Tab");
  await tid("draw-tool-line").getByRole("button").focus();
  await p.getByTestId("tooltip").first().waitFor({ state: "visible", timeout: 2000 });
  h.expect((await tip()) === 1, "a keyboard focus on a tool shows its tip");
  await escOnPage(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="tooltip"]').length === 0, null, { timeout: 2000 });
  h.expect((await tip()) === 0, "Esc puts the tip away");
};
