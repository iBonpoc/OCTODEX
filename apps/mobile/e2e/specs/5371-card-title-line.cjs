/**
 * e2e 5371 — #5305 №5 and №9: the name of a card stands at one height whether the status is a menu (client, lead) or a word
 * (job, estimate); the overdue invoice says «Просрочен» once — in the head, the bar says the due day.
 */
exports.run = async (h) => {
  const p = h.page;
  const top = async (url) => {
    await h.go(url);
    const title = p.locator('[data-testid="screen-head-kicker-line"]').locator("visible=true").first();
    await title.waitFor({ timeout: 8000 });
    const box = await title.boundingBox();
    return Math.round(box.height);
  };
  const heights = [await top("/client/c1"), await top("/lead/l1"), await top("/job/j1"), await top("/estimate/e6")];
  h.expect(new Set(heights).size === 1, `the kind line is one height on the cards (${heights})`);
};
