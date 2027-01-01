/**
 * e2e 3895 — #3830 п.10, #5523: on the canvas a toast stands over the toolbar and the row above it; it covers neither of them nor the figures under the client's
 * name, and the drawing does not move for it. «Вернуть» puts back what it tells of. Finds things by testID; waits on what it checks.
 */
const { canvasAt, doubleTapUntil, pastDoubleTap, skipLength, sheetGone, enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const centre = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const box = (id) => p.getByTestId(id).first().boundingBox();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.24;
  await stroke([b.x + b.width * 0.15, y], [b.x + b.width * 0.45, y]);
  await skipLength(p);
  await tid("draw-summary").waitFor({ timeout: 5000 });
  const figures = await box("draw-summary"), tb0 = await box("draw-toolbar");
  h.expect(figures.y + figures.height < b.y + b.height / 2 && figures.y + figures.height <= tb0.y, "the figures stand at the top, under the name");
  const caps0 = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}`; }).join(" "));

  // a toast: «Удалить End Cap» from the end's window
  await pastDoubleTap(p);
  const at = await centre(svg().locator('[id^="cap:"]').first());
  await canvasAt(p, at[0], at[1]);
  // a double tap that is SEEN (CHECKS §9 №27, №166): on a loaded machine two clicks can be handled further apart than `doubleTapMs` — two single taps
  const endOpen = { fn: () => [...document.querySelectorAll('[data-testid="end-sheet"]')].some((e) => e.getClientRects().length > 0), arg: null };
  await doubleTapUntil(p, at[0], at[1], endOpen, "the end's window opens on two taps");
  await tid("end-sheet").waitFor({ timeout: 5000 });
  // the chips «before» the toast are measured here, not right after the line is drawn (CHECKS §9 №165): the bubble «Тяните — сдвинуть…»
  // (`hint` "move", once per opening, when a gutter is first picked — since #4238 once the length window is closed) stands in the chips' block
  // until a tap; the first tap of the double tap has cleared it now, and the end picked is what stays picked under the toast
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 3000 })
    .catch(() => h.expect(false, "the bubble «Тяните — сдвинуть…» is gone after a tap on the canvas"));
  await tid("end-cap-off").click();
  await sheetGone(p);
  await tid("toast").waitFor({ timeout: 5000 });
  const clear = (id) => p.waitForFunction((x) => { const at = (q) => [...document.querySelectorAll(`[data-testid="${q}"]`)].find((e) => e.getClientRects().length > 0)?.getBoundingClientRect(), t = at("toast"), o = at(x); return !!t && (!o || t.bottom <= o.top + 1 || t.top >= o.bottom - 1); }, id, { timeout: 4000 }).then(() => true, () => false);
  for (const id of ["draw-toolbar", "draw-actions", "draw-summary"]) h.expect(await clear(id), `the toast does not lie on «${id}»`);
  const toast = await tid("toast").first().boundingBox();
  h.expect(toast.y > b.y + b.height / 2, `the toast is at the bottom (${Math.round(toast.y)})`);
  const capsNow = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}`; }));
  h.expect(capsNow.every((c) => caps0.includes(c)), `the drawing did not move under the toast (${caps0} → ${capsNow.join(" ")})`);
  await h.shot("toast");

  // «Вернуть» puts the cap back
  await p.waitForFunction(() => { const u = document.querySelector('[data-testid="toast-undo"]'); return !!u && u.getAttribute("aria-busy") !== "true"; }, null, { timeout: 3000 });
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().first().click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 10000 });
  h.expect((await svg().locator('[id^="cap:"]').count()) === capsNow.length + 1, "«Вернуть» put the End Cap back");
};
