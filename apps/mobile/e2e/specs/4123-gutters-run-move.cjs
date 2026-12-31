/**
 * e2e 4123 — #4099 (founder 10.12: «А что происходит, когда долго нажимаешь на Gathers? У нас нет ничего. Может быть, его можно
 * приподнять и перетащить в таком случае?»; spec 33 П35, variant А of the lead). Every view.
 * - С1 a corner of two gutters; a long press on the middle of the first and a move: the gutter moves WHOLE — its length and direction
 *   stay, both ends moved by the same step; the neighbour's near end follows it, the neighbour's far end stays;
 * - С2 without the hold (#5546): nobody picked it — the drawing goes, nothing is drawn or moved; picked by a tap — it moves at once.
 * Finds things by testID / stored elements; waits on what it checks (no pauses).
 */
const { skipLength, enableGutters, canvasAt, pickTool, unpick, pastDoubleTap } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => ({ id: e.id, a: e.geom.a, b: e.geom.b })), KEY);
  const waitRuns = (n) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === want, [KEY, n], { timeout: 8000 });
  const stroke = async (a, b2) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b2[0] - a[0]) * i) / 12, a[1] + ((b2[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const hold = async () => {
    const t0 = await p.evaluate(() => performance.now());
    await p.waitForFunction((t) => performance.now() - t > 650, t0); // held: a long press (500 ms) takes it
  };
  const stored = async (ok, what) => {
    let last = null;
    for (let i = 0; i < 100; i++) {
      last = await runs();
      if (ok(last)) return h.expect(true, what);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    h.expect(false, `${what} (${JSON.stringify(last)})`);
  };
  const same = (q, o) => Math.hypot(q[0] - o[0], q[1] - o[1]) < 1.5;
  const vec = (r) => [r.b[0] - r.a[0], r.b[1] - r.a[1]];

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // a corner: A from the left to the middle, then B on from its end down
  const left = [b.x + b.width * 0.15, b.y + b.height * 0.35];
  const mid = [b.x + b.width * 0.55, left[1]];
  await canvasAt(p, left[0], left[1]);
  await stroke(left, mid);
  await waitRuns(1);
  await stroke(mid, [mid[0], mid[1] + b.height * 0.25]);
  await waitRuns(2);
  const r0 = await runs();
  const [A0, B0] = r0;
  const joinedB = same(B0.a, A0.b) ? 0 : same(B0.b, A0.b) ? 1 : -1;
  h.expect(joinedB >= 0, `the check is real: a corner of two (${JSON.stringify(r0)})`);
  const farB0 = joinedB === 0 ? B0.b : B0.a;

  // С1: a long press on the middle of A and a move down-left — A moves whole, B's near end follows, its far end stays
  const am = [(left[0] + mid[0]) / 2, left[1]];
  await canvasAt(p, am[0], am[1]);
  await p.mouse.move(am[0], am[1]);
  await p.mouse.down();
  await hold();
  await p.mouse.move(am[0] - 20, am[1] - 30, { steps: 10 });
  await p.mouse.up();
  await stored((rs) => { const A = rs.find((r) => r.id === A0.id); return !!A && !same(A.a, A0.a); }, "С1 the gutter moved");
  const r1 = await runs();
  const A1 = r1.find((r) => r.id === A0.id), B1 = r1.find((r) => r.id === B0.id);
  const d0 = [A1.a[0] - A0.a[0], A1.a[1] - A0.a[1]], d1 = [A1.b[0] - A0.b[0], A1.b[1] - A0.b[1]];
  h.expect(same(d0, d1), `С1 whole: both ends by the same step (${JSON.stringify(d0)} / ${JSON.stringify(d1)})`);
  h.expect(same(vec(A1), vec(A0)), `С1 the same length and direction (${JSON.stringify(vec(A0))} → ${JSON.stringify(vec(A1))})`);
  h.expect(same(joinedB === 0 ? B1.a : B1.b, A1.b), `С1 the neighbour's near end followed (${JSON.stringify(B1)})`);
  h.expect(same(joinedB === 0 ? B1.b : B1.a, farB0), `С1 the neighbour's far end stayed (${JSON.stringify(farB0)})`);
  await h.shot("moved");

  // С2: without the hold — not picked: the drawing goes, A stays on its place and nothing is drawn; picked — A goes at once
  const lineAt = () => p.locator(`[data-testid="draw-svg"]:visible [id="run-${A0.id}"]`).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const drag = async (dx, dy) => { const [x, y] = await lineAt(); await canvasAt(p, x, y); await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10); await p.mouse.up(); await settle(p); };
  await unpick(p);
  await settle(p);
  const p0 = await lineAt(), r2 = await runs();
  await drag(0, 60);
  h.expect((await lineAt())[1] - p0[1] > 25, `С2 not picked: the drawing goes (${p0} → ${await lineAt()})`);
  h.expect(JSON.stringify(await runs()) === JSON.stringify(r2), "С2 …nothing drawn, A where it was");
  await p.mouse.click(...(await lineAt()));
  await p.locator(`[data-testid="draw-svg"]:visible [id="halo-${A0.id}"]`).first().waitFor({ state: "attached", timeout: 4000 });
  await pastDoubleTap(p);
  await drag(0, -40);
  await stored((rs) => { const A = rs.find((r) => r.id === A0.id); return rs.length === 2 && !!A && !same(A.a, A1.a) && same(vec(A), vec(A0)); }, "С2 picked: A goes with the finger at once, whole");
};
