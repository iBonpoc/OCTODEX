/**
 * e2e 315 — what a chosen item LOOKS like (DS «Выделение выбранного», «Заливка», #1306), every view, by role and testID, not only
 * `selected`: the chosen filter chip has a fill and a shadow, the unchosen has none; neither is the main action's yellow; the picked
 * day of the Plan's strip (DS: pills, no week strip) is the one with the accent edge.
 */
const rgb = (s) => (s.match(/\d+(\.\d+)?/g) || []).map(Number);
const clear = (s) => { const v = rgb(s); return v.length < 3 || (v.length === 4 && v[3] === 0); };
exports.run = async (h) => {
  const p = h.page;
  // (DS #2350: the estimates list has the ListScreen chips «Все 7», not the filter bar; the catalog keeps the filter bar)
  await h.go("/catalog");
  const bar = p.getByTestId("filter-bar").locator("visible=true").first();
  await bar.waitFor({ timeout: 8000 });
  // the Pressable is the outer node; the chip's own style is on the node inside it: the first with a fill, else the outer one
  const look = (sel) => bar.locator(`[role="radio"][aria-checked="${sel}"]`).first().evaluate((el) => {
    // the number's circle inside a chip (#5644, 18 high) has its own `surf3` — it is not the chip's fill
    const nodes = [el, ...[...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().height > 20)].map((n) => getComputedStyle(n));
    const framed = nodes.find((st) => parseFloat(st.borderTopWidth) >= 2);
    return { frame: framed ? framed.borderTopColor : "none", bg: nodes.map((st) => st.backgroundColor).find((x) => !/rgba\(0, 0, 0, 0\)|transparent/.test(x)) ?? "none" };
  });
  const on = await look(true);
  const off = await look(false);
  // «Выбранное» (#4890, «Е»): a 2 `acc` frame, the background unchanged (no fill, no shadow); the unchosen has no frame
  h.expect(on.frame === "rgb(226, 193, 94)", `the chosen chip has the yellow frame (${on.frame})`);
  h.expect(on.bg === "none", `the chosen chip has no fill (${on.bg})`);
  h.expect(off.frame === "none", `the unchosen chip has no 2-wide frame (${off.frame})`);
  // the Plan's day strip (DS #2350: CalendarScreen — the week strip with the check is gone; BUILD-SPEC §1 DayStrip): the picked pill is
  // «Заливка» (tint) with the accent edge — exactly one; a press on another day moves it there
  await h.go("/plan");
  const pills = p.locator('[data-testid^="plan-strip-"]').locator("visible=true");
  await pills.first().waitFor({ timeout: 8000 });
  const edged = () => p.locator('[data-testid^="plan-strip-"]').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0).filter((e) => [e, ...e.querySelectorAll("*")].map((n) => getComputedStyle(n)).some((st) => parseFloat(st.borderTopWidth) > 0 && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.borderTopColor))).map((e) => e.getAttribute("data-testid")));
  const picked = await edged();
  h.expect(picked.length === 1, `one picked day carries the edge (${picked.join(" ")})`);
  const other = (await pills.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).find((x) => x !== picked[0]);
  await p.getByTestId(other).locator("visible=true").first().click();
    await p.waitForFunction((id) => { const e = document.querySelector(`[data-testid="${id}"]`); return !!e && [e, ...e.querySelectorAll("*")].map((n) => getComputedStyle(n)).some((st) => parseFloat(st.borderTopWidth) > 0 && !/rgba\(0, 0, 0, 0\)|transparent/.test(st.borderTopColor)); }, other, { timeout: 3000 });
  h.expect((await edged()).join(" ") === other, "the pick moved: one picked day, the pressed one");
  await h.shot("fill");
};
