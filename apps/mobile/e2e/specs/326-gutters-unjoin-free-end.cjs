/**
 * e2e 326 — #1282 (founder 12.11: «нажал "разъединить", заглушка не двигается, прилипла к углу»): three gutters meet in a
 * point; an end taken off the joint is set back along its gutter, so it can be taken and pulled; the toast «Вернуть» puts
 * everything back (the points, the marks). Every view. Finds things by testID / id; waits on what it checks (no pauses).
 * Since #4096 (spec 33 П35, правка 10.12) a joint of three has no «Разъединить» of one pair: its window has «Отсоединить
 * gutter» — a row per gutter (`corner-detach-<id>`), one end off the joint per press (the spec followed it: fix of #4096).
 */
const { doubleTap, skipLength, canvasAt, enableGutters, pickTool } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const rows = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => ({ id: e.id, a: e.geom.a, b: e.geom.b, open: !!e.attrs.openEnds })).sort((u, v) => (u.id < v.id ? -1 : 1)), KEY);
  const stroke = async (a, b, hold = 0) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    if (hold) { const t0 = await p.evaluate(() => performance.now()); await p.waitForFunction(([t, ms]) => performance.now() - t > ms, [t0, hold]); }
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const waitRuns = (n) => p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === n, [KEY, n], { timeout: 8000 });
  /** a wait in the page that says WHERE it stuck and what the rows were */
  const W = async (label, ...a) => { try { await p.waitForFunction(...a); } catch (e) { throw new Error(`stuck at ${label}: ${JSON.stringify(await rows())}`); } };
  const same = (u, v) => Math.abs(u[0] - v[0]) < 1.5 && Math.abs(u[1] - v[1]) < 1.5;

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.45;
  await pickTool(p, "line");
  await stroke([b.x + b.width * 0.1, y], [b.x + b.width * 0.4, y]);
  await waitRuns(1);
  const caps = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const right = caps.sort((a, c) => c[0] - a[0])[0];
  await stroke(right, [right[0], right[1] + 90]); // down: a corner
  await waitRuns(2);
  await stroke(right, [right[0], right[1] - 90]); // up from the same point: a third end at the joint
  await waitRuns(3);
  const before = await rows();
  await h.shot("three");

  /** the joint's window → «Отсоединить gutter» → the row of the gutter `id`; waits for its mark (#4096: one end off per press) */
  let jScreen = null; // where the joint is on the screen (it never moves in this spec)
  const detach = async (id) => {
    const k = await svg().locator('[id^="c:"]').first().boundingBox();
    jScreen = [k.x + k.width / 2, k.y + k.height / 2];
    await canvasAt(p, k.x + k.width / 2, k.y + k.height / 2);
    await doubleTap(p, k.x + k.width / 2, k.y + k.height / 2);
    await tid("corner-sheet").waitFor({ timeout: 5000 });
    await tid("corner-joint").waitFor({ timeout: 3000 });
    await tid(`corner-detach-${id}`).getByRole("button").click();
    await tid("corner-sheet").waitFor({ state: "detached", timeout: 5000 });
    await sheetGone(p);
    await p.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === id && !e.deletedAt && e.attrs.openEnds), [KEY, id], { timeout: 5000 });
  };
  const off = before[0].id; // the first gutter drawn: its right end is at the joint
  await detach(off);
  const after = await rows();
  // the freed end is off the joint: only the detached gutter moved, its end set back and marked; the other two stay a corner
  const moved = after.filter((r, i) => !same(r.a, before[i].a) || !same(r.b, before[i].b));
  h.expect(moved.length === 1 && moved[0].id === off && moved[0].open, `the detached end was set back (${moved.length} moved)`);
  const joint = before.flatMap((r) => [r.a, r.b]).find((q, i, all) => all.filter((o) => same(o, q)).length === 3);
  const freed = moved.flatMap((r) => [r.a, r.b]).filter((q) => !before.some((o) => same(o.a, q) || same(o.b, q)));
  h.expect(freed.length === 1 && !same(freed[0], joint), "the freed end is not at the joint any more");
  h.expect(after.flatMap((r) => [r.a, r.b]).filter((q) => same(q, joint)).length === 2, "the two others stay joined");
  await h.shot("split");

  // «Вернуть» in the toast puts the points and the marks back
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").last().click();
  await W("undo restores the points", ([k, b0]) => { const g = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt); return g.length === 3 && g.every((e) => !e.attrs.openEnds) && g.every((e) => { const o = b0.find((x) => x.id === e.id); const sm = (u, v) => Math.abs(u[0] - v[0]) < 1.5 && Math.abs(u[1] - v[1]) < 1.5; return o && sm(o.a, e.geom.a) && sm(o.b, e.geom.b); }); }, [KEY, before], { timeout: 8000 });
  h.expect((await rows()).every((r) => !r.open), "«Вернуть»: the mark is gone, the joint of three is back");

  // the founder's complaint: «не могу двигать». Detach again; take the freed cap and pull it; then bring it back onto the joint
  await detach(off);
  const cur = await rows();
  const xi = cur.findIndex((r) => r.id === off);
  const x = { id: off, end: same(cur[xi].a, before[xi].a) ? 1 : 0 };
  const capAt = (id, end) => svg().locator(`[id="cap:${id}:${end}"]`).evaluate((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  // 1) pull the freed cap along its own gutter (towards the far end): the mark goes, the end moves
  await pickTool(p, "ds");
  const xAt = await capAt(x.id, x.end), xFar = await capAt(x.id, 1 - x.end);
  const dx = xFar[0] - xAt[0], dy = xFar[1] - xAt[1], dl = Math.hypot(dx, dy);
  await stroke(xAt, [xAt[0] + (dx / dl) * 30, xAt[1] + (dy / dl) * 30], 650); // held first (#5521)
  await W("x pulled: mark gone", ([k, id]) => { const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((q) => q.id === id); return !!e && !e.deletedAt && !e.attrs.openEnds; }, [KEY, x.id], { timeout: 8000 });
  h.expect((await rows()).find((r) => r.id === x.id).open === false, "the pulled cap lost its «split» mark: the end is its own again");
  // 2) back onto the joint (a corner of two now): a joint of three ends is not made by a pull — it stays where it was, the toast says why
  const jAt = jScreen; // the joint (a corner of two now) — the point taken from its mark before
  const xNow = await capAt(x.id, x.end);
  await stroke(xNow, jAt, 650);
  await tid("toast-text").filter({ hasText: /Стык из трёх концов не делаем/ }).first().waitFor({ timeout: 5000 });
  // the end follows the finger until the point where it is refused (the last frame stays, as with every refusal): it is NOT at the joint,
  // and the joint keeps its two ends
  const ends = (await rows()).flatMap((r) => [r.a, r.b]);
  h.expect(ends.filter((q) => same(q, joint)).length === 2, `a joint of two ends takes no third (${ends.filter((q) => same(q, joint)).length} ends at the joint)`);
};
