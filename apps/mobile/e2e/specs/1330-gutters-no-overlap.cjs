/**
 * e2e 1330 — #1330 (spec 33 П48, С1): a gutter never lies along another one after a gesture (the material would be counted twice).
 * Two gutters on one line with a gap; the left one's free end is taken by a long press and pulled far into the right one → the end stops
 * short of it (the last good frame stays), a toast says why; the drawing has no stretch counted twice. Every view.
 * Finds things by testID / ids and the stored drawing; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => e.geom), KEY);
  const stroke = async (a, z) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, a[1] + ((z[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  // two gutters on one line, a gap between them
  await stroke([b.x + b.width * 0.08, y], [b.x + b.width * 0.35, y]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length >= 1, KEY, { timeout: 8000 });
  await stroke([b.x + b.width * 0.6, y], [b.x + b.width * 0.92, y]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length >= 2, KEY, { timeout: 8000 });
  const before = await runs();
  h.expect(before.length === 2, `two gutters stored (${before.length})`);
  const lEnd0 = Math.max(...before.map((g) => Math.max(g.a[0], g.b[0])).sort((x, z) => x - z).slice(0, 1));
  // nothing picked: a tap on the free air
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.15);
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-svg"] [id^="halo"]'), null, { timeout: 5000 });

  // the left gutter's right end (its cap): a long press, then a pull far into the right gutter
  const svg = () => p.getByTestId("draw-svg").first();
  const caps = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  caps.sort((a, c) => a[0] - c[0]);
  const at = caps[1]; // left gutter: caps[0] its left end, caps[1] its right end
  const to = b.x + b.width * 0.8;
  await p.mouse.move(at[0], at[1]);
  await p.mouse.down();
  const t0 = await p.evaluate(() => performance.now());
  await p.waitForFunction((t) => performance.now() - t > 650, t0); // held: a long press (500 ms) takes it
  for (let i = 1; i <= 10; i++) await p.mouse.move(at[0] + ((to - at[0]) * i) / 10, at[1]);
  // the toast says why while the finger is still down (its words: the toast has no testID of its own)
  await p.getByText(/лёг бы вдоль другого/).first().waitFor({ timeout: 5000 });
  await p.mouse.up();
  await skipLength(p);

  // the stored drawing: two gutters, none along the other (the common stretch would be counted twice)
  const after = await runs();
  h.expect(after.length === 2, `still two gutters (${after.length})`);
  const [L, R] = [...after].sort((g1, g2) => Math.min(g1.a[0], g1.b[0]) - Math.min(g2.a[0], g2.b[0]));
  const lEnd = Math.max(L.a[0], L.b[0]), rStart = Math.min(R.a[0], R.b[0]);
  h.expect(lEnd <= rStart + 2, `the left gutter stops short of the right one (${lEnd} ≤ ${rStart})`);
  h.expect(lEnd > lEnd0 + 12, `…but it was pulled: the last good frame stays, not the start (${lEnd0} → ${lEnd})`);
  await h.shot("no-overlap");
};
