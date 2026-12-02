/**
 * e2e 3578 — the side menu on 820 / 1280 shows that it scrolls (DS §5.3 п.7 «видно, что листается», the rule of Б1; audit #3565, #3578):
 * ДАНО a window 900 tall where the menu does not fit; КОГДА the screen opens — ТОГДА its bottom edge fades (more below);
 * КОГДА it is scrolled to the end — ТОГДА the top edge fades and the bottom one does not. 390 has no side menu (the bottom tabs).
 * By testID (rule 19); the fade is read from `data-fade` of the scroll node (`useScrollFade`).
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  if (h.layout.width < 820) {
    h.expect((await p.getByTestId("side-nav").count()) === 0, "390: no side menu");
    return;
  }
  const scroll = p.getByTestId("side-scroll").locator("visible=true").first();
  await scroll.waitFor({ timeout: 8000 });
  const fadeOf = () => scroll.evaluate((el) => (el.dataset.fade !== undefined ? el.dataset.fade : el.querySelector("[data-fade]")?.dataset.fade || ""));
  const fits = await scroll.evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
  if (fits) {
    h.expect(/none|^$/.test(await fadeOf()), "the menu fits: no fade");
    return;
  }
  const node = await scroll.elementHandle();
  await p.waitForFunction((el) => /bottom/.test(el.dataset.fade || ""), node, { timeout: 4000 });
  h.expect(!/top/.test(await fadeOf()), "at the start: only the bottom edge fades");
  await scroll.hover();
  await p.mouse.wheel(0, 4000);
  await p.waitForFunction((el) => { const f = el.dataset.fade || ""; return /top/.test(f) && !/bottom/.test(f); }, node, { timeout: 4000 });
  await h.shot("side-nav-fade-end");
};
