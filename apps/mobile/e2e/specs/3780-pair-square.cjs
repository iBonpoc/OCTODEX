/**
 * #3780 (design-review 02.12, DS §7.4): a pair of buttons with a round square («✎», «☎») — the square ends a row, never a line of its
 * own. In a row: second · main · square; in the column (a narrow screen, long words): the main on top, then the second with the
 * square at its end. The showcase's pair («Завершить» · «Фото» · ✎, Настройки → Дизайн-система → «Части»), every view.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/settings/design-system/parts");
  const pair = p.getByTestId("showcase-vis-pair2").locator("visible=true").first();
  await pair.waitFor({ timeout: 8000 });
  await pair.scrollIntoViewIfNeeded();
  const box = async (id) => p.getByTestId(id).locator("visible=true").first().boundingBox();
  const main = await box("showcase-vis-pair2-main"), second = await box("showcase-vis-pair2-second"), sq = await box("showcase-vis-pair2-icon");
  h.expect(main && second && sq, "the pair's main, second and square are drawn");
  const mid = (b) => b.y + b.height / 2;
  const column = main.y + main.height <= second.y + 1;
  const rowOf = column ? second : main;
  h.expect(Math.abs(mid(sq) - mid(rowOf)) <= 4, `the square stands in the ${column ? "second's" : "pair's"} row (square ${mid(sq).toFixed(0)}, row ${mid(rowOf).toFixed(0)})`);
  // in the row it follows both buttons; in the column it follows the second (the main above takes the whole width)
  const before = column ? second.x + second.width : Math.max(main.x + main.width, second.x + second.width);
  h.expect(sq.x >= before - 1, `the square is at the row's end (${sq.x.toFixed(0)} after ${before.toFixed(0)})`);
  await h.shot("pair");
};
