/**
 * e2e 55235 — the photo's ruler changed while a line is led by the aim (#5523, the reviews of #5619; spec 91 С10). Every view:
 * - a point alone has no place any more: it is taken off, not left beside its corner;
 * - a line goes on from its gutter's end; the downspout of before stays seen, the second one is said when the line is over — a pipe never comes in silence;
 * - «Назад» over the new scale: the line is led on at every step.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pressUndo, sheetGone } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { aimKit } = require("../aim.cjs");
exports.aim = true;
exports.autoDs = true;
exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, newCanvas, pickShot, where, label, stands, trace, enter } = photoKit(h);
  const { sight, move, press } = aimKit(h);
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  /** a point of the picture under the aim: the photo is moved, a little at a time */
  const bring = async (x, y) => {
    for (let i = 0; i < 8; i++) {
      const s = await sight(), w = await where(x, y), d = [s[0] - w[0], s[1] - w[1]], lim = (v) => Math.max(-110, Math.min(110, v));
      if (Math.hypot(...d) < 2.5) return;
      // (a pull this short is a tap: the photo goes aside first, then all the way back)
      if (Math.hypot(...d) < 20) { if (i > 3) return; await move(d[0] + 40, d[1] + 40); continue; }
      await move(lim(d[0]), lim(d[1]));
    }
  };
  // the photo's ruler changed while a line is led: a point alone is taken off; a line goes on, and its second downspout is still said at its end
  const ruler = async (ft) => { const q = await label(/Линейка/); h.expect(!!q, "the ruler's label is in sight"); await p.mouse.click(...q); await enter(ft); await sheetGone(p); await settle(p); };
  const another = async () => { await h.go("/module/gutters/draw"); await newCanvas(); await pickShot(); await stands(); await trace([60, 440], [180, 440]); await enter("40"); await sheetGone(p); await stands(); await tid("draw-aim").waitFor({ timeout: 5000 }); };
  await another();
  await bring(50, 90);
  await press("Поставить точку");
  await bring(120, 140);
  await ruler("80");
  h.expect(!(await tid("draw-aim-last").count()), "another scale: the lone point does not stay off its corner");
  await another();
  await bring(50, 90);
  await press("Поставить точку");
  await bring(120, 90);
  await press("Поставить точку");
  await tid("draw-line-end").click();
  await settle(p);
  const onSheet = () => p.locator('[data-testid="draw-svg"]:visible [id^="mark-"]').count();
  await bring(190, 300);
  await bring(120, 90);
  await press("Продолжить линию");
  await bring(120, 200);
  await press("Поставить точку");
  h.expect((await onSheet()) === 1, "the line led on: its old downspout is seen, the second is not yet");
  await ruler("41");
  h.expect((await onSheet()) === 1 && (await tid("draw-line-end").count()) === 1, "another scale: the same is seen, the line goes on");
  // …and brought back, and changed once more: a typing mistake put right
  await pressUndo(p, "Линейка");
  await settle(p);
  h.expect((await onSheet()) === 1 && (await tid("draw-line-end").count()) === 1, "the ruler brought back: the second downspout is still not seen");
  await ruler("42");
  h.expect((await onSheet()) === 1, "the ruler changed once more: the same");
  await tid("draw-line-end").click();
  await tid("toast").filter({ hasText: /Downspout стало 2/ }).first().waitFor({ timeout: 4000 }).catch(() => { throw new Error("the second downspout came in silence after another ruler"); });
  await settle(p);
  h.expect((await onSheet()) === 2, "…and it is on the sheet");
  await tid("draw-undo").getByRole("button").click();
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1, "«Назад»: the line is led");
  await tid("draw-undo").getByRole("button").click();
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1, "«Назад» over the other scale: still led, from the corner before");
};
