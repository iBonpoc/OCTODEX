/**
 * e2e 3895 — #3830 п.10 (design-reviewer + crm-reviewer 09.12): on the canvas a toast stands where the summary chips stand — the chips
 * step aside (unseen, untouchable, their place kept), the drawing does not move, and the toast lies over neither the drawing's free space
 * above the chips nor the toolbar. When it goes the chips are back. A toolbar at a side (phone on its side) keeps the old lane — this spec
 * runs the bottom toolbar of every width. Finds things by testID; waits on what it checks.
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
  const opacityOf = (id) => p.getByTestId(id).first().evaluate((e) => Number(getComputedStyle(e).opacity));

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
  // the toolbar at the bottom here (the chips under a toast only then); a side toolbar is not this spec's
  const tb0 = await box("draw-toolbar");
  const chipsDrawn = await box("draw-chips-block");
  h.expect(chipsDrawn.y + chipsDrawn.height <= tb0.y + 1, "the chips stand over the toolbar (a bottom toolbar)");
  const caps0 = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}`; }).join(" "));

  // a toast: «Удалить End Cap» from the end's window
  await pastDoubleTap(p);
  const at = await centre(svg().locator('[id^="cap:"]').first());
  await canvasAt(p, at[0], at[1]);
  // a double tap that is SEEN (CHECKS §9 №27, №166): on a loaded machine two clicks can be handled further apart than `doubleTapMs` — two single taps
  const endOpen = { fn: () => [...document.querySelectorAll('[data-testid="end-sheet"]')].some((e) => e.getClientRects().length > 0), arg: null };
  await doubleTapUntil(p, at[0], at[1], endOpen, "the end's window opens on two taps");
  await tid("end-sheet").waitFor({ timeout: 5000 });
  // the chips «before» the toast are measured here, not right after the line is drawn (CHECKS §9 №165): the bubble «Зажмите конец или угол…»
  // (`hint` "move", once per opening, when a gutter is first picked — since #4238 once the length window is closed) stands in the chips' block
  // until a tap; the first tap of the double tap has cleared it now, and the end picked is what stays picked under the toast
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 3000 })
    .catch(() => h.expect(false, "the bubble «Зажмите конец…» is gone after a tap on the canvas"));
  const chips0 = await box("draw-chips-block");
  await tid("end-cap-off").click();
  await sheetGone(p);
  await tid("toast").waitFor({ timeout: 5000 });
  // the chips step aside at once, no animation; their place stays (the drawing's fit does not move)
  await p.waitForFunction(() => { const e = document.querySelector('[data-testid="draw-chips-block"]'); return !!e && Number(getComputedStyle(e).opacity) === 0; }, null, { timeout: 3000 });
  h.expect((await opacityOf("draw-chips-block")) === 0, "the chips are not seen under a toast");
  const chips1 = await box("draw-chips-block");
  h.expect(Math.abs(chips1.y - chips0.y) <= 1 && Math.abs(chips1.height - chips0.height) <= 1, `the chips keep their place (${chips0.y}/${chips0.height} → ${chips1.y}/${chips1.height})`);
  // the toast lands in the chips' row: over the toolbar, not above the chips' top (the drawing above stays free)
  await p.waitForFunction(([top]) => { const t = [...document.querySelectorAll('[data-testid="toast"]')].find((e) => e.getClientRects().length > 0); if (!t) return false; const r = t.getBoundingClientRect(); return r.top >= top - 1; }, [chips0.y - 24], { timeout: 3000 }); // #4750: the chips are ONE plate row now (shorter than the toast): the toast may stand up to 24 (space[6]) above its top — the toast is taller than the one plate row by its own padding
  const toast = await tid("toast").first().boundingBox();
  const tb1 = await box("draw-toolbar");
  h.expect(toast.y >= chips0.y - 24, `the toast stands in the chips' row, not over the drawing (toast top ${Math.round(toast.y)}, chips top ${Math.round(chips0.y)})`);
  h.expect(toast.y + toast.height <= tb1.y + 1, `the toast does not lie on the toolbar (toast bottom ${Math.round(toast.y + toast.height)}, toolbar ${Math.round(tb1.y)})`);
  const capsNow = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)}`; }));
  h.expect(capsNow.every((c) => caps0.includes(c)), `the drawing did not move under the toast (${caps0} → ${capsNow.join(" ")})`);
  await h.shot("toast-in-chips-row");

  // «Вернуть» puts the cap back; the toast goes and the chips are back, seen and pressable
  await p.waitForFunction(() => { const u = document.querySelector('[data-testid="toast-undo"]'); return !!u && u.getAttribute("aria-busy") !== "true"; }, null, { timeout: 3000 });
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().first().click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 10000 });
  await p.waitForFunction(() => { const e = document.querySelector('[data-testid="draw-chips-block"]'); return !!e && Number(getComputedStyle(e).opacity) === 1; }, null, { timeout: 3000 });
  h.expect((await opacityOf("draw-chips-block")) === 1, "the toast gone: the chips are back");
};
