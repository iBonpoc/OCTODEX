/**
 * e2e 4661 — the flat ground and cards without a shadow (founder 18.12, «Дизайн-аудит GoRix»; DS §3 `ground`, §6.1 «Слои»). Every view.
 * - the screen's ground is flat: no gradient anywhere on the showcase's «Детали экранов» (the `Background` draws `bg`);
 * - a block (`Card`) — `radius.card` 16 (#4694; was 22), no shadow; a list's record (`ListGroup separate` → `Card record`) — `radius.inner` 12 (was 14),
 *   no shadow, two records `rhythm.cardGap` 8 apart.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the first descendant with a background — the card itself (a testID wraps it)
  const card = (el) => {
    const box = [el, ...el.querySelectorAll("div")].find((d) => {
      const bg = getComputedStyle(d).backgroundColor;
      return bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    });
    if (!box) return null;
    const st = getComputedStyle(box);
    return { radius: st.borderTopLeftRadius, shadow: st.boxShadow, top: box.getBoundingClientRect().top, bottom: box.getBoundingClientRect().bottom };
  };

  await h.go("/settings/design-system/parts");
  await tid("showcase-vis-records").waitFor({ timeout: 8000 });
  await tid("showcase-vis-block").waitFor({ timeout: 8000 });

  // the ground: no SVG gradient for the screen, no CSS gradient on any box
  const grad = await p.evaluate(() => ({
    svg: document.querySelectorAll("linearGradient").length,
    css: [...document.querySelectorAll("div")].filter((d) => /gradient/.test(getComputedStyle(d).backgroundImage) && d.getBoundingClientRect().height > window.innerHeight / 2).length,
  }));
  h.expect(grad.css === 0, `no screen-high gradient box (${JSON.stringify(grad)})`);
  const screenGrad = await p.evaluate(() => [...document.querySelectorAll("svg")].filter((s) => s.querySelector("linearGradient") && s.getBoundingClientRect().height > window.innerHeight / 2).length);
  h.expect(screenGrad === 0, `the screen's ground is not an SVG gradient (${screenGrad})`);

  const block = await tid("showcase-vis-block").evaluate(card);
  h.expect(block && block.radius === "16px", `a block is radius 16 (${JSON.stringify(block)})`);
  h.expect(block && (block.shadow === "none" || !block.shadow), `a block has no shadow (${JSON.stringify(block)})`);

  const recs = await tid("showcase-vis-records").evaluate((g, src) => {
    const card = new Function(`return (${src})`)();
    const rows = [...g.querySelectorAll("div")].filter((d) => getComputedStyle(d).borderTopLeftRadius === "12px" && getComputedStyle(d).backgroundColor !== "rgba(0, 0, 0, 0)");
    return rows.map((r) => card(r));
  }, card.toString());
  h.expect(recs.length >= 2, `two records of radius 12 (${JSON.stringify(recs)})`);
  h.expect(recs.every((r) => r.shadow === "none" || !r.shadow), `records have no shadow (${JSON.stringify(recs)})`);
  if (recs.length >= 2) {
    const gap = Math.round(recs[1].top - recs[0].bottom);
    h.expect(gap === 8, `records stand 8 apart (${gap})`);
  }
  await h.shot("flat-ground-records");
};
