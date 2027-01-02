/**
 * e2e 55236 — the photo's ruler by the aim (#5523, founder's «Да» on вопрос 50; spec 91 С16–С20). Every view:
 * - С16: the photo waits — the thin sight stands, the photo is moved under it, the button puts the points; no tools, no window till both stand;
 * - С17: two points in one place are refused in words; «Назад» and a tap on the point take it up again; a tap brings a place under the sight;
 * - С18: the program found a map's scale bar — both its ends are shown large, no number is asked before «Да»; an end pressed is put right by the aim, «Отмена» leaves it;
 * - С19: «Вручную» — the two points by hand, the bar is not offered again;
 * - С20: the photo's lower edge stands clear of the row over the toolbar; the ruler gone under it is not drawn, back in the free part it is.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, photoPlate, sheetGone } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { aimKit } = require("../aim.cjs");
const { roofPng } = require("../roofPng.cjs");
exports.aim = true;
exports.askNew = true;
const BAR = [20, 100, 490]; // of the picture's 240 × 520
const map = { name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, BAR) };

exports.run = async (h) => {
  const { p, tid, g, waitFor, newCanvas, choose, crop, pickShot, where, label, stands, bring, win, enter } = photoKit(h);
  const { press, said, sight, mid } = aimKit(h);
  const row = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"));
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const eye = async () => mid(await p.locator('[data-testid="draw-ruler-aim"]:visible [data-testid="draw-sight"]').first().boundingBox());
  const dot = async (k) => mid(await tid(`draw-aim-${k}`).first().boundingBox());
  const open = async () => { await h.go("/module/gutters/draw"); await newCanvas(); };
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // С16
  await open();
  await pickShot();
  await stands();
  await tid("draw-ruler-aim").waitFor({ timeout: 8000 });
  await said(/первый конец — под прицел/);
  h.expect(!(await tid("draw-toolbar").count()) && !(await tid("draw-point-back").count()), "С16 the photo waits: no tools, one button");
  const low = await where(120, 520), btn = await tid("draw-point").first().boundingBox();
  h.expect(low[1] <= btn.y, `С16 the whole photo is over the button (${Math.round(low[1])} / ${Math.round(btn.y)})`);
  const at = await eye();
  await h.shot("first");
  // off the photo nothing is put
  await bring(-20, 260);
  await press("Поставить точку");
  await said(/Прицел не на фото/);
  h.expect(!(await tid("draw-aim-a").count()), "С17 off the photo no point is put");
  await bring(60, 440);
  h.expect(far(await eye(), at) < 1, "С16 the sight stands still, the photo is moved");
  await press("Поставить точку");
  await said(/второй конец — под прицел/);
  h.expect(far(await dot("a"), at) < 2, "the first point is where the sight is");

  // С17
  await press("Поставить точку");
  await said(/Точки слишком близко/);
  h.expect(!(await tid("quick-length").count()), "С17 no line of no length");
  await tid("draw-point-back").click();
  await tid("draw-aim-a").waitFor({ state: "detached", timeout: 4000 });
  await press("Поставить точку");
  await bring(180, 440);
  h.expect(far(await dot("a"), await where(60, 440)) < 3, "the point stays on its place of the photo");
  await h.shot("second");
  await p.mouse.click(...(await dot("a")));
  await tid("draw-aim-a").waitFor({ state: "detached", timeout: 4000 });
  await waitFor(async () => far(await where(60, 440), await eye()) < 3, "С17 the point tapped is taken up, its place is under the sight");
  await settle(p);
  await press("Поставить точку");
  await p.mouse.click(...(await where(120, 440)));
  await waitFor(async () => far(await where(120, 440), await eye()) < 3, "С17 a place tapped comes under the sight");
  await bring(180, 440);
  await press("Поставить точку");
  await win();
  // «Отмена» of the length: the first point stays, the second is put again
  await tid("quick-length-cancel").click();
  await said(/второй конец — под прицел/);
  await settle(p);
  h.expect(far(await dot("a"), await where(60, 440)) < 3, "«Отмена» of the length leaves the first point");
  await press("Поставить точку");
  await win();
  h.expect((await p.locator('[data-testid="plan-ruler-sight"]:visible').count()) === 2, "the length is asked: a thin sight on each end");
  await h.shot("length");
  await enter("51");
  await sheetGone(p);
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 612, "the ruler is 51′");
  await stands();
  await tid("draw-aim").waitFor({ timeout: 5000 });

  // С20
  await settle(p);
  const foot = await where(120, 520), acts = await tid("draw-aim-row").boundingBox(), ruler = () => p.locator('[data-testid="draw-ruler"]:visible').count();
  h.expect(foot[1] <= acts.y + 1, `С20 the photo's lower edge is over the row (${Math.round(foot[1])} / ${Math.round(acts.y)})`);
  h.expect((await ruler()) === 1 && !!(await label(/Линейка 51′/)), "the ruler is seen, with its length");
  await h.shot("ruler-clear");
  await bring(120, 4);
  h.expect((await where(120, 440))[1] > acts.y, "the ruler is under the row now");
  await waitFor(async () => (await ruler()) === 0 && !(await label(/Линейка/)), "С20 gone under the row it is not drawn");
  await h.shot("ruler-under");
  await bring(120, 300);
  await waitFor(async () => (await ruler()) === 1 && !!(await label(/Линейка 51′/)), "С20 back in the free part it is there");

  // С18
  const pickMap = async () => { await choose(() => tid("draw-plan-start").getByRole("button").click(), map); await crop(); await tid("plan-ruler-check").waitFor({ timeout: 10000 }); await stands(); };
  await open();
  await pickMap();
  h.expect(!(await tid("bar-number").count()) && !(await tid("draw-point").count()), "С18 both ends are looked at before a number is asked");
  const near = async (k, x) => far(await dot(k), await where(x, BAR[2])) <= (far(await where(BAR[0], BAR[2]), await where(BAR[1], BAR[2])) / 80) * 2;
  h.expect((await near("a", BAR[0])) && (await near("b", BAR[1])), "the points stand on the ends of the bar");
  const box = await tid("plan-ruler-check").boundingBox(), da = await dot("a"), db = await dot("b");
  h.expect(da[1] < box.y && db[1] < box.y && da[0] > 8 && db[0] > da[0] + 100, `the bar is in sight over the question (${da.map(Math.round)} ${db.map(Math.round)} / ${Math.round(box.y)})`);
  await h.shot("check");
  await tid("plan-ruler-check-b").click();
  await tid("plan-ruler-check").waitFor({ state: "detached", timeout: 4000 });
  await said(/конец шкалы — под прицел/);
  await settle(p);
  h.expect(far(await where(BAR[1], BAR[2]), await eye()) < 25, "the end pressed is under the sight, near");
  await h.shot("end");
  await bring(85, BAR[2]);
  await tid("draw-point-back").click();
  await tid("plan-ruler-check").waitFor({ timeout: 4000 });
  await stands();
  h.expect(await near("b", BAR[1]), "С18 «Отмена»: the end stays where it was");
  await tid("plan-ruler-check-b").click();
  await settle(p);
  await bring(85, BAR[2]);
  await press("Поставить точку");
  await tid("plan-ruler-check").waitFor({ timeout: 4000 });
  await stands();
  h.expect(await near("b", 85), "С18 the end is where the person put it");
  await tid("plan-ruler-check-b").click();
  await settle(p);
  await bring(BAR[1], BAR[2]);
  await press("Поставить точку");
  await tid("plan-ruler-check-yes").click();
  await tid("bar-number").waitFor({ timeout: 5000 });
  await tid("bar-number-cancel").getByRole("button").click();
  await tid("plan-ruler-check").waitFor({ timeout: 5000 });
  await stands();
  h.expect((await near("a", BAR[0])) && (await near("b", BAR[1])), "С18 «Отмена» of the number: the same ends again");
  await tid("plan-ruler-check-yes").click();
  await tid("bar-number").waitFor({ timeout: 5000 });
  await tid("bar-number-unit-m").click();
  await tid("bar-number-field").locator("input").fill("9");
  await tid("bar-number-apply").getByRole("button").click();
  await waitFor(async () => Math.abs(((await row())?.underlay?.scale?.lengthIn ?? 0) - 9 / 0.0254) < 1, "«Да»: the number is asked, 9 metres are 9 metres");

  // another photo while the ends are looked at, or one is put right: nothing of the first one's bar is left on it (code review of PR 3: a false scale)
  for (const fix of [false, true]) {
    await open();
    await pickMap();
    if (fix) { await tid("plan-ruler-check-b").click(); await settle(p); }
    const was = (await row()).underlay.photoId;
    await choose(() => photoPlate(p, "Заменить"));
    await crop();
    await waitFor(async () => (await row())?.underlay?.photoId !== was, "the other photo");
    await said(/первый конец — под прицел/);
    await settle(p);
    h.expect(!(await tid("plan-ruler-check").count()) && !(await tid("draw-aim-a").count()) && !(await tid("draw-point-back").count()) && (await row()).underlay.scale === null, `С18 the bar went with its photo${fix ? ", an end in hand too" : ""}`);
  }

  // a long ruler down the photo: its lower half under the row — still seen; the pencil alone has no row
  await bring(20, 60);
  await press("Поставить точку");
  await bring(20, 500);
  await press("Поставить точку");
  await enter("80");
  await sheetGone(p);
  await stands();
  await bring(120, 180);
  h.expect((await where(20, 280))[1] > (await where(20, 60))[1] && (await ruler()) === 1, "С20 a part of it is in sight: it is drawn");

  // С19
  await open();
  await pickMap();
  await tid("plan-ruler-check-self").click();
  await tid("plan-ruler-check").waitFor({ state: "detached", timeout: 4000 });
  await said(/первый конец — под прицел/);
  h.expect(!(await tid("draw-aim-a").count()), "С19 by hand: nothing is put yet");
  await bring(BAR[0], BAR[2]);
  await press("Поставить точку");
  await bring(BAR[1], BAR[2]);
  await press("Поставить точку");
  await win();
  h.expect(!(await tid("plan-ruler-check").count()), "С19 its own points go to the length at once");
};
