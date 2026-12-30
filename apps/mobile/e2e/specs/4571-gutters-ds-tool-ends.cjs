/**
 * e2e 4571 — #487 (founder 09.11: «инструментом „Водосток“ нажимаешь на уже стоящий элемент — угол, заглушку, водосток — ставится новый
 * водосток. Должно выбираться то, на что нажал»). With «Водосток»: a tap on a corner or on a gutter's free end (its cap) puts NO downspout
 * there (it picks what stands, the common rule of #1563); a tap on the gutter's own length still puts one (founder 15.11: «как сейчас —
 * оставить»). Every view. Finds things by testID and the stored drawing; waits on what it checks.
 */
const { skipLength, sheetGone, pastDoubleTap, enableGutters, DS_MARK, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const dsCount = async () => (await els()).filter((e) => e.kind === "downspout").length;
  const runCount = async () => (await els()).filter((e) => e.kind !== "downspout").length;
  const stroke = async (a, z) => {
    await pickTool(p, "line");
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
  const y = b.y + b.height * 0.35;
  const A = [b.x + b.width * 0.15, y], B = [b.x + b.width * 0.6, y], C = [b.x + b.width * 0.6, y + b.height * 0.25];
  // an L: two gutters with a corner at B; A — a free end with its cap
  await stroke(A, B);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind !== "downspout"), KEY, { timeout: 8000 });
  await stroke(B, C);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind !== "downspout").length >= 2, KEY, { timeout: 8000 });
  const runs = await runCount();

  await pickTool(p, "ds");
  // the corner: no downspout put on it
  await pastDoubleTap(p);
  await p.mouse.click(B[0], B[1]);
  await pastDoubleTap(p);
  h.expect((await dsCount()) === 0, "«Водосток» on a corner: no new downspout (it picks the corner)");
  h.expect((await tid("attr-panel").count()) === 0 || h.layout.width > 390, "…one tap: no menu on the phone (two open it)");
  // the free end (its cap): no downspout put on it
  await pastDoubleTap(p);
  await p.mouse.click(A[0], A[1]);
  await pastDoubleTap(p);
  h.expect((await dsCount()) === 0, "«Водосток» on a gutter's free end: no new downspout (it picks the end)");
  h.expect((await runCount()) === runs, "the drawing is the same — nothing moved, nothing added");
  // (#5535: one tap on a free end opens its window — closed, the next tap is the drawing's)
  await tid("end-sheet").waitFor({ timeout: 5000 });
  await p.getByRole("button", { name: "Закрыть" }).last().click({ position: { x: 10, y: 10 } });
  await sheetGone(p);
  // the gutter's own length: a downspout is put, as before
  await pastDoubleTap(p);
  await p.mouse.click(A[0] + (B[0] - A[0]) * 0.5, y);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "downspout"), KEY, { timeout: 8000 });
  await p.getByTestId("draw-svg").first().locator(DS_MARK).first().waitFor({ timeout: 5000 });
  h.expect((await dsCount()) === 1, "«Водосток» on the gutter's length: one downspout, as before");
  await h.shot("ds-tool-ends");
};
