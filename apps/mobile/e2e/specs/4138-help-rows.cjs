/**
 * e2e 4138 — rows of «?» one under another: the 44 zones of neighbouring «?» do not overlap (DS Б7, rule 3). Every view.
 * The showcase «Окна» → «Подсказка „?“» has three rows with a «?» each; they were 30 apart and each «?»'s 44 zone reached 14 px
 * into the next row's. Now a row is at least 44 (`component.button.hit`) and the rows stand edge to edge.
 * - each «?» stays 18, its zone 44 × 44;
 * - the zones of neighbouring «?» do not intersect; the step between rows is at least 44;
 * - a tap at the bottom edge of the first «?»'s zone is still the first «?», not the second.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/settings/design-system/windows");
  const ids = ["showcase-help-setting", "showcase-help-object", "showcase-help-long"];
  await tid(ids[0]).first().waitFor({ timeout: 8000 });
  await tid("showcase-help").first().scrollIntoViewIfNeeded();
  const boxes = [];
  for (const id of ids) {
    const mark = tid(id).first();
    const hb = await mark.boundingBox();
    const zone = await mark.getByTestId("press-hit-zone").boundingBox();
    h.expect(hb && Math.round(hb.width) === 18 && Math.round(hb.height) === 18, `${id}: the «?» stays 18 (${hb && `${Math.round(hb.width)}×${Math.round(hb.height)}`})`);
    h.expect(zone && Math.round(zone.height) === 44, `${id}: its zone is 44 high (${zone && Math.round(zone.height)})`);
    boxes.push({ id, hb, zone });
  }
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1], b = boxes[i];
    const step = b.hb.y - a.hb.y;
    h.expect(step >= 44 - 0.5, `${a.id} → ${b.id}: the step is at least 44 (${step.toFixed(1)})`);
    const overlap = a.zone.y + a.zone.height - b.zone.y;
    h.expect(overlap <= 0.5, `${a.id} and ${b.id}: the zones do not overlap (${overlap.toFixed(1)} px)`);
  }
  // the lowest point of the first zone belongs to the first «?»
  const a = boxes[0];
  const x = a.hb.x + a.hb.width / 2, y = a.zone.y + a.zone.height - 1;
  const owner = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid^="showcase-help-"]')?.getAttribute("data-testid") ?? null, [x, y]);
  h.expect(owner === ids[0], `the bottom edge of the first zone is the first «?» (${owner})`);
};
