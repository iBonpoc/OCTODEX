/**
 * e2e 4794 — the frame shown while the toolbar is carried is the toolbar's OWN rectangle where it will stand (founder 19.12, #4794: «она врёт —
 * показывает сильно большое место, хотя панель в два раза меньше»). Every view. For the bottom, the left and the right edge: hold the grip over
 * the edge, read the frame; let go, read the plate — the same rectangle (a pixel or two for the border), the frame no bigger than the plate.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters, takeToolbar, skipLength } = require("../gutters.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const vp = p.viewportSize();
  const near = (a, b) => Math.abs(a - b) <= 3;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-toolbar").waitFor({ timeout: 8000 });
  // a gutter on the canvas: the figures stand in the header then (#5523) — the frame at the top must not count them
  const b0 = await p.getByTestId("draw-surface").boundingBox();
  await p.mouse.move(b0.x + b0.width * 0.25, b0.y + b0.height * 0.45);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(b0.x + b0.width * (0.25 + 0.04 * i), b0.y + b0.height * 0.45);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-summary").waitFor({ timeout: 5000 });
  // the plate's size at rest: the frame of the carried one must not be bigger than the cells it has
  for (const [place, to] of [["right", [vp.width - 8, vp.height / 2]], ["left", [8, vp.height / 2]], ["bottom", [vp.width / 2, vp.height - 8]], ["top", [vp.width / 2, 6]], ["top", [vp.width / 2, 6]]]) {
    const a = await takeToolbar(p);
    for (let i = 1; i <= 15; i++) await p.mouse.move(a[0] + ((to[0] - a[0]) * i) / 15, a[1] + ((to[1] - a[1]) * i) / 15);
    await p.getByTestId(`draw-drop-${place}`).waitFor({ state: "visible", timeout: 5000 }); // the frame of that edge shows while carried
    const frame = await p.getByTestId(`draw-drop-${place}`).boundingBox();
    await h.shot(`frame-${place}`);
    // the word of the grip does not lie over the frame (design-review: it covered the bottom frame)
    const hint = await tid("draw-grip-hint").boundingBox();
    h.expect(hint.y + hint.height <= frame.y || hint.y >= frame.y + frame.height || hint.x + hint.width <= frame.x || hint.x >= frame.x + frame.width, `${place}: the hint is clear of the frame`);
    await p.mouse.up();
    // the plate where it stands now
    const lying = place === "bottom" || place === "top"; // a row; at a side — a column
    await p.waitForFunction((row) => { const e = [...document.querySelectorAll('[data-testid="draw-toolbar"]')].find((x) => x.getClientRects().length > 0); if (!e) return false; const r = e.getBoundingClientRect(); return row ? r.width > r.height : r.height > r.width; }, lying, { timeout: 6000 }); // the plate stands at the edge
    const plate = await tid("draw-toolbar").boundingBox();
    h.expect(frame.width <= plate.width + 3 && frame.height <= plate.height + 3, `${place}: the frame is no bigger than the plate (${Math.round(frame.width)}×${Math.round(frame.height)} vs ${Math.round(plate.width)}×${Math.round(plate.height)})`);
    h.expect(near(frame.x, plate.x) && near(frame.y, plate.y) && near(frame.width, plate.width) && near(frame.height, plate.height), `${place}: the frame IS the plate's rectangle (${JSON.stringify(frame)} vs ${JSON.stringify(plate)})`);
  }
};
