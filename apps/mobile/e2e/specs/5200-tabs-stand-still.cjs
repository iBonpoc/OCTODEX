/**
 * e2e 5200 — the tabs of a card stand still. Every view. On a phone a client's sections share the screen's width. Where the words of
 * the last tab ended half a pixel off, the row looked a pixel longer than the screen: room was added after it, the tabs shrank, the
 * room was not needed, they grew — some sixty times a second, and no tab could be pressed. Here the last word is made wider by parts of
 * a pixel (as another phone's font draws it), and at every part the tabs stay in place and fill the row.
 */
exports.run = async (h) => {
  const p = h.page;
  const phone = p.viewportSize().width < 600;
  await h.go("/client/c3");
  await p.getByTestId("client-screen-sections-work").locator("visible=true").first().waitFor({ timeout: 8000 });
  const moved = await p.evaluate(async (parts) => {
    const tabs = [...document.querySelectorAll('[data-testid="client-screen-sections"] [role="tab"]')];
    const last = tabs[tabs.length - 1].firstElementChild;
    const own = parseFloat(getComputedStyle(last).paddingLeft);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const bad = [];
    for (let k = 0; k < parts; k++) {
      last.style.paddingLeft = `${own + k / 32}px`;
      for (let i = 0; i < 6; i++) await frame();
      const seen = new Set();
      for (let i = 0; i < 6; i++) {
        await frame();
        seen.add(tabs.map((t) => { const b = t.getBoundingClientRect(); return `${b.left.toFixed(1)}+${b.width.toFixed(1)}`; }).join(" "));
      }
      if (seen.size > 1) bad.push(`+${k}/32: ${[...seen].slice(0, 2).join(" | ")}`);
    }
    return bad;
  }, phone ? 64 : 8);
  h.expect(moved.length === 0, `the tabs stand still (moved at ${moved.join("; ")})`);
  if (phone) {
    const end = await p.evaluate(() => { const t = [...document.querySelectorAll('[data-testid="client-screen-sections"] [role="tab"]')]; return innerWidth - t[t.length - 1].getBoundingClientRect().right; });
    h.expect(Math.abs(end - 16) < 2, `the tabs share the whole row (${end.toFixed(1)} left at its end)`);
  }
  await p.getByTestId("client-screen-sections-work").locator("visible=true").first().click();
  await p.getByTestId("client-work").locator("visible=true").first().waitFor({ timeout: 4000 });
};
