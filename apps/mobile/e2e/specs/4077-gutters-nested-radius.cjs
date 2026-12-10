/**
 * e2e 4077 — #4045 PR В (DS §6.1а, founder 10.12.2026 #4044): nested corners in Gutters. The radius of a nested surface = the outer's
 * radius − the gap between their edges (24 − 16 = 8 in the input window and the sheet; 22 − 16 = 6 in a card).
 * - the length window of a new gutter (on the phone `InputWindow`, from 820 the `Sheet`): the feet field and the tape round by 8
 *   (they were 12 — `radius.field`);
 * - «Вид» of the measurement: the band of a subgroup of parts in its card rounds by 6 (was 12).
 * Every view. Finds things by testID; waits on what it checks.
 */
const { canvasAt, enableGutters, openView, pressWhenStill, skipLength } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the radius of the element itself, or of the nearest element under it that draws a corner (a field's frame) */
  const cornerOf = (loc) =>
    loc.first().evaluate((el) => {
      const r = (e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0;
      if (r(el)) return r(el);
      for (const e of el.querySelectorAll("*")) if (r(e)) return r(e);
      return 0;
    });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4, x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.7;
  await canvasAt(p, x0, y);
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 10, y);
  await p.mouse.up();

  // the length window: the field and the tape — 8
  await tid("quick-length").waitFor({ timeout: 5000 });
  await tid("quick-length-tape").waitFor({ timeout: 5000 });
  const field = await cornerOf(tid("quick-length-ft").locator("input").locator(".."));
  h.expect(field === 8, `the feet field in the window rounds by 8 (${field})`);
  const tape = await cornerOf(tid("quick-length-tape"));
  h.expect(tape === 8, `the tape in the window rounds by 8 (${tape})`);
  await h.shot("window");
  await skipLength(p);

  // «Вид»: the band of the group «Gutter» in its card — 6
  await tid("draw-done").waitFor({ timeout: 8000 });
  await openView(p);
  await pressWhenStill(tid("view-details").getByRole("button"));
  await tid("view-parts-gutter").waitFor({ timeout: 5000 });
  const band = await tid("view-parts-gutter").first().evaluate((el) => parseFloat(getComputedStyle(el.firstElementChild).borderTopLeftRadius) || 0);
  h.expect(band === 6, `the band of a subgroup in the card rounds by 6 (${band})`);
  await tid("view-parts-gutter").first().scrollIntoViewIfNeeded();
  await h.shot("view");
};
