/**
 * e2e 4068 — #1989 (spec 33 П41): on the phone the window of the picked gutter covered it. A gutter low on the canvas; its window opens —
 * the canvas moves up and the gutter stands above the window's top (its size is the same); the window closes — the canvas goes back
 * (design-review #1989). Wider (820/1280) the properties are in the side panel: picking the gutter moves nothing. Every view.
 * Scenarios of spec 33 П41: С1 (the window opens — the gutter above it), С2 (closed — back), С3 (820/1280 — nothing moves).
 * Finds things by testID; waits on what it checks (no fixed sleeps).
 */
const { skipLength, canvasAt, enableGutters, openProps, winClose } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const line = async () => (await svg().locator("line:not([id^=halo])").evaluateAll((ls) => ls.map((l) => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })))[0] ?? null;
  const until = async (ok, what) => {
    for (let i = 0; i < 200; i++) {
      if (await ok()) return h.expect(true, what);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    h.expect(false, what);
  };
  /** the gutter on the screen once it has stood still 3 reads in a row */
  const still = async (what) => {
    let last = null, same = 0, v = null;
    await until(async () => {
      v = await line();
      same = v && last && Math.abs(v.y - last.y) < 0.5 && Math.abs(v.w - last.w) < 0.5 ? same + 1 : 0;
      last = v;
      return same >= 2;
    }, what);
    return v;
  };
  const top = async (id) => (await tid(id).boundingBox())?.y ?? 0;

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // one gutter low on the canvas, above the toolbar
  const b = await p.getByTestId("draw-surface").boundingBox();
  const tb = await tid("draw-toolbar").boundingBox();
  const y = Math.min(b.y + b.height * 0.8, tb.y - 40);
  await canvasAt(p, b.x + b.width * 0.25, y);
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  const l0 = await still("the gutter is drawn and stands still");

  if (!wide) {
    await openProps(p);
    await tid("attr-panel").waitFor({ timeout: 5000 });
    const winTop = async () => top("sheet-panel"); // the window itself — not its body (that is under the window's own title)
    let t0 = -1;
    await until(async () => { const t = await winTop(); const ok = Math.abs(t - t0) < 0.5; t0 = t; return ok; }, "the window has come up");
    h.expect(l0.y > t0, `the check is real: before, the gutter (y ${Math.round(l0.y)}) was under the window's top (${Math.round(t0)})`);
    const l1 = await still("the canvas has moved");
    h.expect(l1.y < t0, `the window open: the gutter (y ${Math.round(l1.y)}) stands above the window's top (${Math.round(t0)})`);
    h.expect(Math.abs(l1.w - l0.w) < 1, `the size stays (${Math.round(l0.w)} → ${Math.round(l1.w)} px)`);
    h.expect(l1.y > b.y, "the gutter is still on the canvas");
    await winClose(p);
    await until(async () => (await tid("attr-panel").count()) === 0, "the window is closed");
    const l2 = await still("after the window");
    h.expect(Math.abs(l2.y - l0.y) < 1, `the window closed: the canvas went back, the gutter where it was (${Math.round(l0.y)} → ${Math.round(l1.y)} → ${Math.round(l2.y)})`);
  } else {
    // wider: picking it shows the side panel; the canvas does not move
    await p.mouse.click(l0.x + l0.w * 0.6, l0.y);
    await tid("attr-panel").waitFor({ timeout: 5000 });
    const l1 = await still("picked");
    h.expect(Math.abs(l1.y - l0.y) < 1, `820/1280: the canvas does not move (${Math.round(l0.y)} → ${Math.round(l1.y)})`);
  }
};
