/**
 * e2e 5311 (#5113) — under the sections strip of a card (client, job) the first block stands one common step away
 * (`rhythm.blockGap` 12), not the sum of the strip's and the list's own insets (16).
 */
exports.run = async (h) => {
  const p = h.page;
  for (const url of ["/client/c1", "/job/j1"]) {
    await h.go(url);
    const strip = p.locator('[data-testid$="-sections"]:visible').first();
    await strip.waitFor({ timeout: 8000 });
    const title = p.getByText("Впереди", { exact: true }).locator("visible=true").first();
    await title.waitFor({ timeout: 8000 });
    const s = await strip.boundingBox();
    // the title's own row (its line is the block's edge)
    const t = await title.boundingBox();
    const gap = t.y - (s.y + s.height);
    h.expect(gap >= 11 && gap <= 13, `${url}: one common step under the strip (${gap})`);
  }
  await h.shot("tabs-gap");
};
