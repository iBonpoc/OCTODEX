/**
 * e2e 4765 — the canvas header on the shared parts (founder 19.12): «Весь рисунок» left «⋯» and is a round button at
 * the bottom right (#5523), shown only while the view is away from the whole drawing; the main button of the header («Готово») is visible ≥ 44 (rule 3).
 * Finds things by testID; waits on what it checks (no fixed sleeps).
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { skipLength, canvasAt, fitAll, enableGutters, turnView } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await canvasAt(p, b.x + b.width * 0.3, y);
  await p.mouse.move(b.x + b.width * 0.3, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.3 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await fitAll(p);
  // the plate and the toolbar take their places after the stroke: the whole drawing then differs a little from the view the stroke left, and
  // the button shows (right: it is the way to the whole) — a press brings the whole drawing, and it goes
  if (await tid("draw-fit").count()) await tid("draw-fit").getByRole("button").click(); // ONE press brings the whole drawing and the button goes
  await p.getByTestId("draw-fit").waitFor({ state: "detached", timeout: 5000 }).catch(() => h.expect(false, "the whole drawing is in view: no «Весь рисунок»"));

  // Ctrl + the wheel: the drawing gets smaller — away from the whole
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.keyboard.down("Control");
  for (let i = 0; i < 3; i++) await p.mouse.wheel(0, 60);
  await p.keyboard.up("Control");
  await tid("draw-fit").waitFor({ timeout: 5000 });
  // #5523: the round buttons of the view are one row at the bottom right; «Весь рисунок» is its last one
  const fb = await tid("draw-fit").boundingBox();
  const turn = await tid("draw-turn").boundingBox().catch(() => null);
  if (h.layout.width >= 744) h.expect(!!turn && Math.abs(turn.y + turn.height / 2 - (fb.y + fb.height / 2)) < 2 && turn.x + turn.width <= fb.x, "«Весь рисунок» stands right of the turn, in one row");
  h.expect(fb.y > h.page.viewportSize().height / 2, "the button is at the bottom, by the thumb");
  // the button stands inside the canvas: left of the right panel (820/1280) and above the toolbar and the plate (no overlap)
  const panel = await p.getByTestId("draw-panel").locator("visible=true").first().boundingBox().catch(() => null);
  if (panel) h.expect(fb.x + fb.width <= panel.x + 1, `the button does not run into the right panel (${Math.round(fb.x + fb.width)} ≤ ${Math.round(panel.x)})`);
  const tb = await tid("draw-toolbar").boundingBox().catch(() => null);
  if (tb) h.expect(fb.y + fb.height <= tb.y || fb.x >= tb.x + tb.width, "the button is clear of the toolbar");
  h.expect(fb.x >= 0 && fb.x + fb.width <= h.layout.width, "the button is on the screen");
  await h.shot("away");
  // the menu has no «Весь рисунок» (it was a double)
  await tid("draw-who").getByRole("button").click();
  const menu = p.getByRole("menu").locator("visible=true").first();
  await menu.waitFor({ timeout: 4000 });
  h.expect(!(await menu.getByRole("menuitem").allInnerTexts()).some((x) => /Весь рисунок/.test(x)), "«⋯» has no «Весь рисунок»");
  await pressEscUntilClosed(p, menu);
  await tid("draw-fit").getByRole("button").click();
  await p.getByTestId("draw-fit").waitFor({ state: "detached", timeout: 5000 });
  h.expect(true, "a press fits the drawing and the button goes");

  // #4776 (code-review): on a TURNED canvas the whole drawing is counted at its turn — a press goes away and the turn stays (it did not
  // go away: the button hung there and reset the turn)
  await turnView(p);
  await tid("draw-north").waitFor({ timeout: 5000 });
  const turnText = async () => (await tid("draw-north").getByRole("button").getAttribute("aria-valuetext")) || "";
  const turned = await turnText();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.keyboard.down("Control");
  for (let i = 0; i < 3; i++) await p.mouse.wheel(0, 60);
  await p.keyboard.up("Control");
  await tid("draw-fit").waitFor({ timeout: 5000 });
  await tid("draw-fit").getByRole("button").click();
  await p.getByTestId("draw-fit").waitFor({ state: "detached", timeout: 5000 });
  h.expect((await turnText()) === turned, `a press on a turned canvas keeps the turn («${turned}»)`);

  // the main button of the header: visible ≥ 44
  const done = await tid("draw-done").or(tid("draw-estimate-make")).first().boundingBox().catch(() => null);
  if (done) h.expect(done.height >= 44, `the header's main button is ≥ 44 (${done.height})`);
  await h.shot("header");
};
