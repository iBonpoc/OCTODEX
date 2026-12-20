/**
 * e2e 4794 — the frame shown while the toolbar is carried is the toolbar's OWN rectangle where it will stand (founder 19.12, #4794: «она врёт —
 * показывает сильно большое место, хотя панель в два раза меньше»). Every view. For the bottom, the left and the right edge: hold the grip over
 * the edge, read the frame; let go, read the plate — the same rectangle (a pixel or two for the border), the frame no bigger than the plate.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
    return v;
  };
  const vp = p.viewportSize();
  const near = (a, b) => Math.abs(a - b) <= 3;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-grip").waitFor({ timeout: 8000 });
  // the plate's size at rest: the frame of the carried one must not be bigger than the cells it has
  for (const [place, to] of [["right", [vp.width - 8, vp.height / 2]], ["left", [8, vp.height / 2]], ["bottom", [vp.width / 2, vp.height - 8]], ["top", [vp.width / 2, 6]]]) {
    const g = await tid("draw-grip").boundingBox();
    const a = [g.x + g.width / 2, g.y + g.height / 2];
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 15; i++) await p.mouse.move(a[0] + ((to[0] - a[0]) * i) / 15, a[1] + ((to[1] - a[1]) * i) / 15);
    const frame = await waitFor(async () => (await p.getByTestId(`draw-drop-${place}`).count()) ? p.getByTestId(`draw-drop-${place}`).boundingBox() : null, `the frame of the ${place} edge shows while carried`);
    await h.shot(`frame-${place}`);
    await p.mouse.up();
    // the plate where it stands now
    const plate = await waitFor(async () => {
      const b = await tid("draw-toolbar").boundingBox();
      if (!b) return null;
      return place === "bottom" || place === "top" ? (b.width > b.height ? b : null) : b.height > b.width ? b : null;
    }, `the plate stands at the ${place} edge`);
    h.expect(frame.width <= plate.width + 3 && frame.height <= plate.height + 3, `${place}: the frame is no bigger than the plate (${Math.round(frame.width)}×${Math.round(frame.height)} vs ${Math.round(plate.width)}×${Math.round(plate.height)})`);
    h.expect(near(frame.x, plate.x) && near(frame.y, plate.y) && near(frame.width, plate.width) && near(frame.height, plate.height), `${place}: the frame IS the plate's rectangle (${JSON.stringify(frame)} vs ${JSON.stringify(plate)})`);
    await p.waitForTimeout(200);
  }
};
