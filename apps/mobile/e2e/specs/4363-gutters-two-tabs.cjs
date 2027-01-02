/**
 * e2e 4363 (К1, 13.12): the web app open in two tabs. Tab A has the canvas open; tab B (the same site, the same storage)
 * draws a measurement; then A draws its own. Before: A wrote its whole copy of the demo record and B's measurement was
 * gone without a word. Now both measurements are on the device, and a reload of B shows both. Finds things by testID; waits
 * on what it checks (the stored record).
 */
const { canvasAt, skipLength, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.moduleDemo = "on";

exports.run = async (h) => {
  const a = h.page;
  const ids = (p) => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).map((m) => m.id), KEY);
  const drawOne = async (p) => {
    const surface = p.getByTestId("draw-surface").locator("visible=true");
    await surface.waitFor({ timeout: 10000 });
    const b = await surface.boundingBox();
    const y = b.y + b.height * 0.35;
    const [x0, x1] = [b.x + b.width * 0.2, b.x + b.width * 0.7];
    await pickTool(p, "line");
    await canvasAt(p, x0, y); // the screen before this one may still be over the canvas on a loaded machine
    await p.mouse.move(x0, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y);
    await p.mouse.up();
    await skipLength(p);
  };
  /** the measurement this tab draws is on the device (its address names it after the first save) */
  const savedHere = async (p) => {
    await p.waitForURL(/[?&]m=/, { timeout: 10000 });
    const m = new URL(p.url()).searchParams.get("m");
    await p.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).some((x) => x.id === id), [KEY, m], { timeout: 10000 });
    return m;
  };

  await h.go("/module/gutters/draw");
  await a.getByTestId("draw-surface").locator("visible=true").waitFor({ timeout: 10000 });
  const before = await ids(a);

  // tab B: the same site, opened while A is on its canvas
  const b = await a.context().newPage();
  await b.setViewportSize(a.viewportSize());
  await b.goto(new URL("/module/gutters/draw", a.url()).href);
  await drawOne(b);
  const mb = await savedHere(b);

  // tab A (its copy of the record is from before B drew) draws and saves its own
  await a.bringToFront();
  await drawOne(a);
  const ma = await savedHere(a);
  // the record is written 250 ms after the change: wait for A's own measurement on the device, then look for B's
  await a.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).some((x) => x.id === id), [KEY, ma], { timeout: 10000 });
  const after = await ids(a);
  h.expect(after.includes(mb), `B's measurement stays on the device after A's save (#4363): ${JSON.stringify({ before, after, mb, ma })}`);
  h.expect(after.includes(ma) && before.every((id) => after.includes(id)), "A's measurement and the demo's are there too");

  await b.reload();
  await b.getByTestId("draw-surface").locator("visible=true").waitFor({ timeout: 10000 });
  const fresh = await ids(b);
  h.expect(fresh.includes(mb) && fresh.includes(ma), "a reload of B shows both measurements");
  await b.close();
};
