/**
 * e2e 298 — #1272 (founder 12.11: «не чувствую момента, когда можно тянуть»): a finger held still on a gutter's end for the long-press
 * time picks it up AT ONCE — the gutter becomes the picked one (its ring) before any move — and letting go without a move changes
 * nothing in the drawing. A quick drag from the same end with «Желоб» is still drawing. Every view. (The tick itself is a phone's:
 * the logic of what is picked is test/gutterLift.test.ts.)
 */
const { skipLength, enableGutters, pickTool, unpick } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  // the WHOLE element (geom and attrs: the side L/R, the length, the colour…), not only the ends
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => ({ id: e.id, geom: e.geom, attrs: e.attrs })), KEY);
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const center = (sel) => svg().locator(sel).evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const ay = b.y + b.height * 0.24, by = b.y + b.height * 0.6;
  await stroke([b.x + b.width * 0.1, ay], [b.x + b.width * 0.4, ay]); // A
  await stroke([b.x + b.width * 0.1, by], [b.x + b.width * 0.4, by]); // B — now B is the picked one
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 2, KEY, { timeout: 8000 });
  const before = await runs();
  // the picked gutter has a halo under it (id halo-<run>)
  const selected = () => svg().locator("[id^=halo]").evaluateAll((ls) => ls.map((l) => l.id).join(","));
  const aEnd = (await center('[id^="cap:"]')).filter((c) => Math.abs(c[1] - ay) < 8).sort((u, v) => v[0] - u[0])[0];

  // held on A's right end — A is not the picked one yet; after the hold it is, with the finger still down and not moved
  const pickedBefore = await selected();
  await p.mouse.move(aEnd[0], aEnd[1]);
  await p.mouse.down();
  const t0 = await p.evaluate(() => performance.now());
  await p.waitForFunction((t) => performance.now() - t > 650, t0);
  await p.waitForFunction((prev) => { const now = [...document.querySelectorAll('[data-testid="draw-svg"] [id^=halo]')].map((l) => l.id).join(","); return now !== prev; }, pickedBefore, { timeout: 5000 });
  h.expect((await selected()) !== pickedBefore, "held on A's end: B is not the picked one any more, before any move");
  // the point itself is lifted (bigger, with its ring) and the free ends it can stick to are marked — before any move
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lift-cap:"]').length === 1, null, { timeout: 5000 });
  h.expect((await svg().locator('[id^="target-cap:"]').count()) === 2, "B's two free ends are marked as the places it can stick to");
  await p.mouse.up();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lift-"]').length === 0, null, { timeout: 5000 });
  h.expect((await svg().locator('[id^="target-"]').count()) === 0, "let go: the marks are gone");
  // …and the release of the hold is not a tap: the page goes quiet (a flip of the cap's side would have been written by now), and both
  // gutters are the same WHOLE element as before (geom and attrs, the side L/R included)
  await settle(p, { quietMs: 500, maxMs: 4000 });
  const mid = await runs();
  for (const r of before) h.expect(JSON.stringify(mid.find((x) => x.id === r.id)) === JSON.stringify(r), `gutter ${r.id.slice(0, 4)}: the release of the hold changed nothing (geom and attrs)`);

  // a quick drag from the same end with «Желоб» is still drawing: a new gutter from it
  await pickTool(p, "line");
  await unpick(p); // (#5546: an end picked by itself makes the gutter longer)
  await stroke(aEnd, [aEnd[0], aEnd[1] + 60]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 3, KEY, { timeout: 8000 });
};
