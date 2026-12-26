/**
 * Founder 07.11 (phone): «на поле росписи страница скроллится вместе с пальцем — подписать нельзя».
 * A finger drawn over the signature field draws the signature and does NOT move the page, every view.
 * Web: the field must not hand the touch to the browser's scroll (touch-action: none); native (iOS): the screen's
 * ScrollView is locked while drawing (ScrollLock) — that part is checked by hand on the phone (PR text).
 */
exports.run = async (h) => {
  const p = h.page;
  // the client's page /p/: the estimate is long, the field sits low — the page can scroll
  await h.go("/p/demo0handyman0estimate0000000001");
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  await p.getByPlaceholder(/Ваше имя|Your name/).last().fill("Linda Alvarez");
  const pad = p.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).last();
  await pad.scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  // the scroll container of the screen (RN-web ScrollView) or the window: its distance from the END of the page. The page may be at its
  // very end here (a short sign block, #3358) — it then follows a few pixels of new content (the «clear» button appears under the
  // stroke: 983 → 987 of 1883 → 1887), which is not the finger moving it; the distance from the end does not change by that. Not at the end
  // (#5146: the field comes after the consent) the same new pixels change the distance from the end and leave the top as it was. A page
  // moved by the finger changes BOTH
  const scrollTop = () => p.evaluate(() => {
    const els = [...document.querySelectorAll("div")].filter((e) => e.scrollHeight > e.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
    const main = els.sort((x, y) => y.scrollHeight - x.scrollHeight)[0];
    const doc = document.scrollingElement;
    const el = main ?? doc;
    return el ? { top: Math.round(el.scrollTop), end: Math.round(el.scrollHeight - el.clientHeight - el.scrollTop) } : { top: 0, end: 0 };
  });
  const ta = await pad.evaluate((e) => getComputedStyle(e).touchAction);
  h.expect(ta === "none", `the field keeps the touch for drawing (touch-action: ${ta})`);
  const before = await scrollTop();
  const bb = await pad.boundingBox();
  // a real finger: touch events through CDP (Playwright's touchscreen only taps)
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  // the finger goes DOWN the screen: a browser pan would move the page UP — there is always room for it (the page may sit at its very end)
  const x0 = bb.x + 30, y0 = bb.y + 20;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(x0, y0) });
  for (let i = 1; i <= 20; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x0 + i * 10, y0 + i * 5) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await p.waitForTimeout(400);
  const after = await scrollTop();
  h.expect(Math.min(Math.abs(after.top - before.top), Math.abs(after.end - before.end)) <= 1, `the page did not move under the finger (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
  const approve = p.getByRole("button", { name: /Одобрить и подписать|Approve and sign/ }).last();
  h.expect(await approve.isEnabled(), "the stroke is drawn — «Одобрить и подписать» is on");
  await h.shot("signed-by-finger");
};
