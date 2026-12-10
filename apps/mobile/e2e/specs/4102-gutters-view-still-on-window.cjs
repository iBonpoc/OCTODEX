/**
 * e2e 4102 — #4094 (founder, #4092; spec 33 П41): the window of a line never moves the drawing. «Чертёж не должен смещаться, когда
 * открывается окно… появилось окно, потом оно закрылось, и я глазами остался там же, где я и был». #4068 moved the canvas up so the
 * picked gutter stood above the window — gone. A gutter low on the canvas (where the window comes up on the phone); its window opens —
 * the gutter stays where it was, the same size; the window closes — still there. Wider (820/1280) the properties are in the side panel:
 * picking the gutter moves nothing either. Every view.
 * Scenarios of spec 33 П41: С1 (the window opens — the drawing stays), С2 (closed — the same place as before it opened), С3 (820/1280).
 * Finds things by testID; waits on what it checks (no fixed sleeps).
 */
const { skipLength, canvasAt, enableGutters, openProps, winClose } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const line = async () => (await svg().locator("line:not([id^=halo])").evaluateAll((ls) => ls.map((l) => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })))[0] ?? null;
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const until = async (ok, what) => {
    for (let i = 0; i < 200; i++) {
      if (await ok()) return h.expect(true, what);
      await frame();
    }
    h.expect(false, what);
  };
  /** the gutter on the screen once it has stood still 3 reads in a row */
  const still = async (what) => {
    let last = null, same = 0, v = null;
    await until(async () => {
      v = await line();
      same = v && last && Math.abs(v.y - last.y) < 0.5 && Math.abs(v.x - last.x) < 0.5 && Math.abs(v.w - last.w) < 0.5 ? same + 1 : 0;
      last = v;
      return same >= 2;
    }, what);
    return v;
  };
  /** the same place and size on the screen (1 px) */
  const same = (a, b, what) => h.expect(Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1, `${what}: x ${Math.round(a.x)} → ${Math.round(b.x)}, y ${Math.round(a.y)} → ${Math.round(b.y)}, w ${Math.round(a.w)} → ${Math.round(b.w)}`);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // one gutter low on the canvas, above the toolbar — where the phone's window comes up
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
    let t0 = -1;
    await until(async () => { const t = (await tid("sheet-panel").boundingBox())?.y ?? 0; const ok = Math.abs(t - t0) < 0.5; t0 = t; return ok; }, "the window has come up");
    h.expect(l0.y > t0, `the check is real: the gutter (y ${Math.round(l0.y)}) is under the window's top (${Math.round(t0)}) — #4068 would move it`);
    // a few frames more: a shift would come with the window's layout
    for (let i = 0; i < 10; i++) await frame();
    const l1 = await still("the window is open");
    same(l0, l1, "С1 the window open: the drawing has not moved");
    await winClose(p);
    await until(async () => (await tid("attr-panel").count()) === 0, "the window is closed");
    for (let i = 0; i < 10; i++) await frame();
    const l2 = await still("after the window");
    same(l0, l2, "С2 the window closed: the eye is where it was");
  } else {
    // wider: picking it shows the side panel; the canvas does not move
    await p.mouse.click(l0.x + l0.w * 0.6, l0.y);
    await tid("attr-panel").waitFor({ timeout: 5000 });
    for (let i = 0; i < 10; i++) await frame();
    const l1 = await still("picked");
    same(l0, l1, "С3 820/1280: the side panel — the drawing has not moved");
  }
};
