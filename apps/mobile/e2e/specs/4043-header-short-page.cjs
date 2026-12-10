/**
 * e2e 4043 — a page that scrolls less than the header's fold (#4015 PR 2; DS §12.12): the estimate e5 scrolled 83 < 112 and the header
 * stayed half folded (the settle went to 112, the page stopped at 83). Now the page gets room at its bottom up to the fold (as iOS large
 * titles): it scrolls at least 112, and a let-go between the ends leaves the header open (0) or folded (112) — never between.
 * 390 is checked; 820/1280 only open the page. The wheel, as a person scrolls on the web.
 */
exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width === 390;
  const top = () => p.evaluate(() => Math.max(0, ...[...document.querySelectorAll("div")].filter((d) => d.offsetParent).map((d) => d.scrollTop)));
  const max = () =>
    p.evaluate(() => Math.max(0, ...[...document.querySelectorAll("div")].filter((d) => d.offsetParent && /auto|scroll/.test(getComputedStyle(d).overflowY)).map((d) => d.scrollHeight - d.clientHeight)));
  // the settle after a pause (header.pauseMs 120) and its run (durBase 220): wait until the page stands at an end, then read it
  const atEnd = (want) =>
    p
      .waitForFunction((w) => Math.abs(Math.max(0, ...[...document.querySelectorAll("div")].filter((d) => d.offsetParent).map((d) => d.scrollTop)) - w) < 1.5, want, { timeout: 3000 })
      .then(() => true, () => false);
  await h.go("/estimate/e5");
  await p.getByTestId("screen-head").locator("visible=true").first().waitFor({ timeout: 8000 });
  const m = await max();
  // 820/1280: the folding of the phone's header is not the question here (the page opens, nothing jumps)
  if (!phone) return;
  h.expect(m >= 111.5, `the page scrolls at least the fold 112 (was 83 — the header could only half fold): ${m}`);
  const b = await p.getByTestId("screen-head").locator("visible=true").first().boundingBox();
  await p.mouse.move(b.x + b.width / 2, 500);
  // past the half (56): the header folds whole
  await p.mouse.wheel(0, 70);
  h.expect(await atEnd(112), `let go past the half — folded at 112, not between: ${await top()}`);
  await h.shot("folded");
  // back up before the half: the header opens whole
  await p.mouse.wheel(0, -80);
  h.expect(await atEnd(0), `let go before the half — open at 0, not between: ${await top()}`);
};
