/**
 * e2e 4058 — the canvas with a mouse and a trackpad on the web (#4058; lead 10.12.2026, variant «б», as Figma). Every view (the runner is a mouse).
 * Ctrl + the wheel (a trackpad pinch comes as the same) — zoom about the cursor; the wheel (two fingers on a trackpad) — the drawing moves;
 * the middle button, and Space + the left one, drag the drawing and draw nothing. Before: the wheel changed nothing (only «⋯ → Весь рисунок»).
 * Scenarios of spec 33 П40: С1 (Ctrl + the wheel), С2 (the wheel), С3 (the middle button), С4 (Space + the left button).
 * Finds things by testID; waits on what it checks (no fixed sleeps).
 */
const { skipLength, canvasAt, fitAll, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const lines = () => svg().locator("line:not([id^=halo])");
  /** the first gutter's box on the screen */
  const box = async () => (await lines().evaluateAll((ls) => ls.map((l) => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; })))[0] ?? { x: 0, y: 0, w: 0 };
  const until = async (ok, what) => {
    for (let i = 0; i < 200; i++) {
      if (await ok()) return h.expect(true, what);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    h.expect(false, what);
  };
  /** waits until the gutter's box reads the same 3 times in a row (the wheel's quiet moment passed, the view committed and redrawn) */
  const still = async (what) => {
    let last = null, same = 0, v = null;
    await until(async () => {
      v = await box();
      same = last && Math.abs(v.x - last.x) < 0.5 && Math.abs(v.y - last.y) < 0.5 && Math.abs(v.w - last.w) < 0.5 ? same + 1 : 0;
      last = v;
      return same >= 2;
    }, what);
    return v;
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // one horizontal gutter, the whole drawing on the screen
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await canvasAt(p, b.x + b.width * 0.3, y);
  await p.mouse.move(b.x + b.width * 0.3, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.3 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await fitAll(p);
  await until(async () => (await box()).w > 0, "the gutter is drawn");
  const n = await lines().count();
  const b0 = await still("the drawing stands still after «fit»");

  // Ctrl + the wheel out, the cursor in the middle of the canvas: the drawing gets smaller, about the cursor
  const mid = [b.x + b.width / 2, b.y + b.height / 2];
  await p.mouse.move(mid[0], mid[1]);
  await p.keyboard.down("Control");
  for (let i = 0; i < 3; i++) await p.mouse.wheel(0, 60);
  await p.keyboard.up("Control");
  const b1 = await still("Ctrl + the wheel: the drawing settles");
  h.expect(b1.w < b0.w * 0.8, `Ctrl + the wheel: the drawing got smaller (${Math.round(b0.w)} → ${Math.round(b1.w)} px)`);
  const c0 = b0.x + b0.w / 2, c1 = b1.x + b1.w / 2;
  h.expect(Math.abs((c1 - mid[0]) - (c0 - mid[0]) * (b1.w / b0.w)) < 3, `the point under the cursor stays: the gutter's middle ${Math.round(c0)} → ${Math.round(c1)} px about ${Math.round(mid[0])}`);

  // the wheel without Ctrl (two fingers on a trackpad): the drawing moves, its size stays
  await p.mouse.wheel(40, 30);
  const b2 = await still("the wheel: the drawing settles");
  h.expect(Math.abs(b2.w - b1.w) < 1, `the wheel: the size stays (${Math.round(b1.w)} → ${Math.round(b2.w)} px)`);
  h.expect(Math.abs(b2.x - (b1.x - 40)) < 2 && Math.abs(b2.y - (b1.y - 30)) < 2, `the wheel: the drawing went left 40 and up 30 (${Math.round(b1.x)},${Math.round(b1.y)} → ${Math.round(b2.x)},${Math.round(b2.y)})`);

  // the middle button drags the drawing; nothing is drawn
  const at = [b.x + b.width * 0.5, b.y + b.height * 0.75];
  await p.mouse.move(at[0], at[1]);
  await p.mouse.down({ button: "middle" });
  for (let i = 1; i <= 5; i++) await p.mouse.move(at[0] + 10 * i, at[1] - 6 * i);
  await p.mouse.up({ button: "middle" });
  const b3 = await still("the middle button: the drawing settles");
  h.expect(Math.abs(b3.x - (b2.x + 50)) < 2 && Math.abs(b3.y - (b2.y - 30)) < 2, `the middle button: the drawing followed the mouse (${Math.round(b2.x)},${Math.round(b2.y)} → ${Math.round(b3.x)},${Math.round(b3.y)})`);
  h.expect((await lines().count()) === n, "the middle button drew nothing");

  // Space + the left button drags the drawing; nothing is drawn
  await p.mouse.move(at[0], at[1]);
  await p.keyboard.down("Space");
  await p.mouse.down();
  for (let i = 1; i <= 5; i++) await p.mouse.move(at[0] - 8 * i, at[1] + 4 * i);
  await p.mouse.up();
  await p.keyboard.up("Space");
  const b4 = await still("Space + the left button: the drawing settles");
  h.expect(Math.abs(b4.x - (b3.x - 40)) < 2 && Math.abs(b4.y - (b3.y + 20)) < 2, `Space + the left button: the drawing followed the mouse (${Math.round(b3.x)},${Math.round(b3.y)} → ${Math.round(b4.x)},${Math.round(b4.y)})`);
  h.expect((await lines().count()) === n, "Space + the left button drew nothing");

  // Space let go: the left button draws again
  const y2 = b.y + b.height * 0.7;
  await canvasAt(p, b.x + b.width * 0.3, y2);
  await p.mouse.move(b.x + b.width * 0.3, y2);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.3 + (0.3 * i) / 12), y2);
  await p.mouse.up();
  await skipLength(p);
  await until(async () => (await lines().count()) > n, "Space let go: the left button draws a gutter again");
};
