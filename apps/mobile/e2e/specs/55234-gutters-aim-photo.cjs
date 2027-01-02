/**
 * e2e 55234 — tracing a house on a photo with the aim (#5523, founder's «ок делай» on вопрос 86; spec 91 С8, С9, С14, С15). Every view:
 * - the photo moves, the aim stands; the walls stand where the roof's corners are; a length is said as it is, no «≈» (#5707), no whole feet of its own accord;
 * - С14: the length under the aim is pressed — the side is put and its length typed; the line goes on from its end, which comes under the aim; «Отменить» takes the side back;
 * - С15: another storey while a line is led — the line is over and it is said, «Вернуть» leads it on;
 * - a downspout by the aim: on the gutter under it; where one stands — «Уже стоит»;
 * - another line comes to a free end — «Соединить»; reloaded in the middle of a line, its sides are there.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pressUndo, pickStory, sheetGone } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { aimKit } = require("../aim.cjs");
exports.aim = true;
exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, runs, els, len, waitFor, newCanvas, pickShot, where, stands, trace, win, winGone, enter } = photoKit(h);
  const { sight, move, word, len: said, press, said: hint, mid } = aimKit(h);
  await p.emulateMedia({ reducedMotion: "no-preference" }); // the sheet goes to a magnet by itself: with its motion here, without it in 55233
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await newCanvas();
  await pickShot();
  await stands();
  h.expect(!(await tid("draw-aim").count()), "the photo waits for its ruler: no aim yet");
  await trace([60, 440], [180, 440]);
  await enter("51");
  await sheetGone(p);
  await stands();
  await tid("draw-aim").waitFor({ timeout: 5000 });
  await hint(/Двигайте фото: угол дома — под прицел/);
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
  await bring(50, 90);
  await press("Поставить точку");
  await hint(/Двигайте фото к следующему углу/);
  await bring(190, 90);
  h.expect(/^\d+′/.test(await said()), `a length read off the photo, no «≈» (${await said()})`);
  await press("Поставить точку");
  await waitFor(async () => (await runs()).length === 1, "the top wall");
  const top = len((await runs())[0]) / 12;
  h.expect(top > 55 && top < 64, `the wall is as long as on the photo (${top.toFixed(1)} ft of 59.5)`);
  await h.shot("first-wall");

  // С14: typed at once
  await bring(190, 200);
  await tid("draw-aim-len").first().click();
  await win();
  await waitFor(async () => (await runs()).length === 2, "С14 the length pressed: the side is put");
  await tid("quick-length-cancel").click();
  await winGone();
  await waitFor(async () => (await runs()).length === 1, "С14 «Отменить»: the side is taken back");
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1, "…and the line goes on from the corner before it");
  await bring(190, 200);
  await tid("draw-aim-len").first().click();
  await enter("50");
  await waitFor(async () => (await runs()).some((r) => r.geom.lengthIn === 600), "С14 the side is 50′");
  await settle(p);
  const s = await sight(), last = mid(await tid("draw-aim-last").first().boundingBox());
  h.expect(Math.hypot(s[0] - last[0], s[1] - last[1]) < 2, "С14 the end of the typed side comes under the aim");

  // С15: another storey
  await pickStory(p, 2);
  await settle(p);
  h.expect(!(await tid("draw-line-end").count()), "С15 another storey: the line is over");
  await pressUndo(p, "Линия 1 этажа закончена");
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1 && /Эт 1/.test(await tid("draw-story").innerText()), "С15 «Вернуть»: it is led on, on its storey");
  await tid("draw-line-end").click();
  await settle(p);

  // a downspout by the aim
  await tid("draw-tool-ds").getByRole("button").click();
  await settle(p);
  await bring(110, 90);
  await press("Поставить downspout");
  await waitFor(async () => (await els()).filter((e) => e.kind === "downspout").length === 1, "the downspout is put under the aim");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-point"]')].some((e) => e.getClientRects().length && e.textContent.trim() === "Уже стоит"), null, { timeout: 4000 });
  await h.shot("downspout");
  h.expect(!(await p.locator('[aria-modal="true"]').locator("visible=true").count()), "no window over the work");

  // another line comes to the free end of the first
  await tid("draw-tool-aim").getByRole("button").click();
  await settle(p);
  await bring(60, 260);
  await press("Новая линия");
  await bring(50, 90);
  await press("Соединить");
  await waitFor(async () => (await runs()).length === 3, "joined: three gutters");
  h.expect(!(await tid("draw-line-end").count()) && (await word()) !== "Соединить", "joined — the line is over");
  const R = await runs(), all = R.flatMap((r) => [r.geom.a, r.geom.b]).map((q) => q.map(Math.round).join());
  h.expect(all.filter((q) => all.filter((x) => x === q).length === 2).length === 4, `its end is exactly the other's (${all.join(" ")})`);

  // reloaded with a line led
  await bring(120, 300);
  await press("Новая линия");
  await bring(200, 300);
  await press("Поставить точку");
  await waitFor(async () => (await runs()).length === 4, "one side more");
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 12000 });
  await settle(p);
  h.expect((await runs()).length === 4 && !(await tid("draw-aim").count()), "reloaded: every side is there, the drawing opens for looking");
};
