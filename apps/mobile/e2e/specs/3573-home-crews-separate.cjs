/**
 * #3573 (audit #3565; rule 12, #3017; DS §5.5): «Сегодня у бригад» on «Главная» — a visit is a record, each in its own frame
 * (`ListGroup separate`, the gap `rhythm.cardGap`), as on the Plan. Before: the rows of one card with hairlines between them,
 * touching. The Plan's «Неделя» on the phone too (its days were one frame each). By testID: every `crew-row` sits in a frame of its own — the next row starts below a gap, not right under the last.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const rows = p.getByTestId("today-crews").locator("visible=true").first().getByTestId("crew-row");
  await rows.first().waitFor({ timeout: 8000 });
  const n = await rows.count();
  h.expect(n >= 2, `the demo day has two visits or more on «Главная» (${n})`);
  const boxes = [];
  for (let i = 0; i < n; i++) boxes.push(await rows.nth(i).boundingBox());
  for (let i = 1; i < n; i++) {
    const gap = boxes[i].y - (boxes[i - 1].y + boxes[i - 1].height);
    h.expect(gap >= 4, `visit ${i + 1} stands in its own frame: a gap of ${gap.toFixed(1)} px after visit ${i} (one card: ~0–1 px)`);
  }
  await h.shot("crews");

  // the Plan's «Неделя» on the phone (design-reviewer of #3573: its days were one frame each) — the visits of a day stand apart
  if (h.layout.width === 390) {
    await h.go("/plan");
    await p.getByTestId("plan").locator("visible=true").first().waitFor({ timeout: 8000 });
    await p.getByRole("tab", { name: "Неделя" }).locator("visible=true").first().click();
    const week = p.getByTestId("plan-week-list").locator("visible=true").first();
    await week.waitFor({ timeout: 8000 });
    const wr = week.locator('[data-testid^="plan-row-"]');
    await wr.first().waitFor({ timeout: 8000 });
    const wb = [];
    for (let i = 0; i < (await wr.count()); i++) wb.push(await wr.nth(i).boundingBox());
    h.expect(wb.length >= 2, `the week lists two visits or more (${wb.length})`);
    for (let i = 1; i < wb.length; i++) {
      const gap = wb[i].y - (wb[i - 1].y + wb[i - 1].height);
      h.expect(gap >= 4, `week: visit ${i + 1} in its own frame — a gap of ${gap.toFixed(1)} px (one card: ~0–1 px)`);
    }
    await h.shot("week");
  }
};
