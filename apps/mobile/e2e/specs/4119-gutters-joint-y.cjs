/**
 * e2e 4119 — #4096 (founder #4092: «я соединил 3 желоба… у меня получился такой как бы Y… я не могу двигать угол… разъединить эти
 * гаттерсы я не могу»; spec 33 П35, variant А of the lead). Every view.
 * - С1 a Y — three gutters meet at one point; a long press on the joint and a move: the joint moves WHOLE — the three ends meet at the new
 *   point, each far end stays; no «не двигается»;
 * - С2 a double tap on the joint opens its window: under «Отсоединить gutter» a row «Gutter N · its length» for each gutter at it (no
 *   «Разъединить» of one pair); pressed — that gutter's end leaves
 *   the joint (the two others stay a corner), the toast «Вернуть» puts it back.
 * Finds things by testID / id / stored elements; waits on what it checks (no pauses).
 */
const { skipLength, enableGutters, canvasAt, doubleTap, pressUndo, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => ({ id: e.id, a: e.geom.a, b: e.geom.b })), KEY);
  const waitRuns = (n) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === want, [KEY, n], { timeout: 8000 });
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const center = (sel) => svg().locator(sel).evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const hold = async () => {
    const t0 = await p.evaluate(() => performance.now());
    await p.waitForFunction((t) => performance.now() - t > 650, t0); // held: a long press (500 ms) takes it
  };
  /** the points where three ends or more meet (plan inches) */
  const joints = (rs) => {
    const pts = rs.flatMap((r) => [r.a, r.b]);
    return pts.filter((q, i) => pts.findIndex((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 1.5) === i && pts.filter((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 1.5).length >= 3);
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

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // a Y: A from the left to the middle, then B on from its end down, then C from the joint up-right
  const mid = [b.x + b.width * 0.5, b.y + b.height * 0.4];
  await canvasAt(p, b.x + b.width * 0.15, mid[1]);
  await stroke([b.x + b.width * 0.15, mid[1]], mid);
  await waitRuns(1);
  await stroke(mid, [mid[0], mid[1] + b.height * 0.25]);
  await waitRuns(2);
  const joint = (await center('[id^="c:"]'))[0];
  await stroke(joint, [joint[0] + b.width * 0.25, joint[1] - b.height * 0.15]);
  await waitRuns(3);
  const y0 = await runs();
  const j0 = joints(y0);
  h.expect(j0.length === 1, `the check is real: a Y, three ends meet (${JSON.stringify(y0)})`);
  const far0 = y0.map((r) => [r.a, r.b].filter((q) => Math.hypot(q[0] - j0[0][0], q[1] - j0[0][1]) >= 1.5)[0]);

  // С1: a long press on the joint and a move — it moves whole
  await canvasAt(p, joint[0], joint[1]);
  await p.mouse.move(joint[0], joint[1]);
  await p.mouse.down();
  await hold();
  await p.mouse.move(joint[0] - 30, joint[1] + 25, { steps: 10 });
  await p.mouse.up();
  await stored((rs) => joints(rs).length === 1 && Math.hypot(joints(rs)[0][0] - j0[0][0], joints(rs)[0][1] - j0[0][1]) > 5, "С1 the joint moved whole: three ends meet at a new point");
  const y1 = await runs();
  const j1 = joints(y1)[0];
  const far1 = y1.map((r) => [r.a, r.b].filter((q) => Math.hypot(q[0] - j1[0], q[1] - j1[1]) >= 1.5)[0]);
  h.expect(JSON.stringify(far1) === JSON.stringify(far0), `С1 every far end stayed (${JSON.stringify(far0)} → ${JSON.stringify(far1)})`);
  h.expect((await tid("toast-text").filter({ hasText: /не двигается/ }).count()) === 0, "С1 no «Стык из трёх концов не двигается»");
  await h.shot("moved");

  // С2: the joint's window — «Отсоединить Gutter N» for each gutter at it
  const jc = (await center('[id^="c:"]'))[0];
  await canvasAt(p, jc[0], jc[1]);
  await doubleTap(p, jc[0], jc[1]);
  await tid("corner-sheet").waitFor({ timeout: 5000 });
  await tid("corner-joint").waitFor({ timeout: 3000 });
  const rows = await tid("corner-joint").getByRole("button").allInnerTexts();
  h.expect(rows.length === 3 && rows.every((x) => /^Gutter \d · \d+′/.test(x.trim())), `С2 a row for each gutter, known by its length (${JSON.stringify(rows)})`);
  h.expect((await tid("corner-split").count()) === 0, "С2 a joint of three: no «Разъединить» of one pair beside the rows (design review)");
  await h.shot("joint-window");
  const off = y1[2].id;
  await tid(`corner-detach-${off}`).getByRole("button").click();
  await tid("corner-sheet").waitFor({ state: "detached", timeout: 5000 });
  await stored((rs) => joints(rs).length === 0, "С2 detached: no joint of three any more");
  const y2 = await runs();
  const atJ = (r) => [r.a, r.b].some((q) => Math.hypot(q[0] - j1[0], q[1] - j1[1]) < 1.5);
  h.expect(y2.filter(atJ).length === 2 && !atJ(y2.find((r) => r.id === off)), `С2 the two others stay joined, the detached one left (${JSON.stringify(y2)})`);
  await tid("toast-text").filter({ hasText: /отсоединён/ }).first().waitFor({ timeout: 5000 });
  // «Вернуть» puts it back: the Y again
  await pressUndo(p, /отсоединён/);
  await stored((rs) => joints(rs).length === 1, "С2 «Вернуть»: the Y again");
};
