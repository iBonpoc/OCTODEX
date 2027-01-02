/**
 * e2e 3561 — the ruler of a picture: the ways round the straight one (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»). Every view.
 * - a wall's length entered by hand changes that wall alone and stays when the ruler is corrected; the corner still meets;
 * - the corner of a wall read off the photo: «Раскрой» says it in one line, no «≈» (#5707); from 820 «Длина верна» in the column — measured (review of #5363);
 * - the ruler's ends too near each other: said in the window, «Готово» loses neither the number nor the points;
 * - ready lines first, the picture after: the same ruler, the lines stay exactly as they are; «Слои» only hide the photo;
 * - a wall's window: «Применить» with the number as it is — measured; «Другое фото» over traced walls asks what of them, «Вернуть» brings all back;
 * - a photo that is not on this phone yet: said, no line is taken;
 * - «Другое фото»: the new picture asks its ruler at once, no screens between, the lines stay; «Вернуть» → the picture before and its ruler;
 * - 3D (#5149): over a photo that waits for its ruler there is none, and after the ruler the plan stays; a wall read off the photo says its number there too;
 * - a phone with its keyboard up: the line asked about is in sight between the window and the keyboard.
 */
const { doubleTap, enableGutters, heldFor, pressUndo, sheetGone, skipLength, toggle3, photoPlate } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, db, g, els, runs, len, waitFor, newCanvas, choose, crop, pickShot, otherPhoto, where, stands, stroke, trace, bring, win, stillWin, winGone, enter, labels, lenAt, pressRuler, menu, layers } = photoKit(h);
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const named = async () => { await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement"); return new URL(p.url()).searchParams.get("m"); };
  const row = async (mid) => (await g()).measurements.find((m) => m.id === mid);
  const open = async () => { await h.go("/module/gutters/draw"); await newCanvas(); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // a wall by hand
  await open();
  await pickShot();
  await stands();
  await trace([60, 440], [180, 440]);
  await enter("51");
  const one = await named();
  await stands();
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs(one)).length === 1, "the top wall");
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs(one)).length === 2, "the right wall");
  const top = async () => (await runs(one))[0], right = async () => (await runs(one))[1];
  const was = len(await top());
  const n = await lenAt((await right()).id);
  await p.mouse.click(...n);
  const field = async () => { if (h.layout.width === 390) { await win(); await tid("quick-length-in").locator("input").fill("0"); return enter("50"); } const f = tid("attr-length-ft").locator("input"); await f.waitFor({ timeout: 8000 }); await f.fill("50"); await tid("attr-length-in").locator("input").fill("0"); };
  await field();
  await waitFor(async () => (await right()).geom.lengthIn === 600, "the right wall is 50′ by hand");
  h.expect(len(await top()) === was, "the other wall is as it was");
  await waitFor(async () => !(await right()).geom.byPhoto && !!(await top()).geom.byPhoto && !/≈/.test(await labels()), "by hand, the other by the photo, no «≈» on either (#5707): " + (await labels()));
  await sheetGone(p);
  // the house in 3D: the wall by the photo says its number, no «≈» (#5707) — in its word and in the sum
  await stands();
  const press3 = () => toggle3(p);
  await press3();
  await tid("draw-3d-surface").waitFor({ timeout: 8000 });
  h.expect(/\d+′/.test(await tid("draw-3d-legend").innerText()) && !/≈/.test(await tid("draw-3d-legend").innerText()), "the plate of the 3D: " + (await tid("draw-3d-legend").innerText()));
  const wall3 = await p.evaluate((id) => { const b = document.querySelector(`[id="three-gutter:${id}"]`).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, (await top()).id);
  await p.mouse.click(...wall3);
  await waitFor(async () => /№.1 · \d+′/.test(await p.evaluate(() => document.getElementById("three-word")?.textContent ?? "")), "the wall in 3D: " + (await p.evaluate(() => document.getElementById("three-word")?.textContent ?? "")));
  await h.shot("0-3d");
  // «Прозрачность фото» from there: the photo lies on the plan
  await photoPlate(p);
  await tid("draw-photo-dim").waitFor({ timeout: 5000 });
  h.expect((await tid("draw-3d-surface").count()) === 0, "the plan is back for it");
  await press3();
  await tid("draw-3d-surface").waitFor({ timeout: 8000 });
  await press3();
  await stands();
  h.expect((await tid("draw-photo-dim").count()) === 0, "its plate does not wait under the 3D");
  await pressRuler();
  await enter("102");
  await waitFor(async () => near(len(await top()), was * 2, 2), "the ruler twice longer: the top wall follows");
  const [a, b] = [await top(), await right()];
  h.expect(b.geom.lengthIn === 600, "the wall by hand keeps its length");
  h.expect(a.geom.b.join() === b.geom.a.join(), "the corner meets");
  await sheetGone(p);

  // the corner of the two: the piece read off the photo is not cut by as if measured
  await stands();
  await doubleTap(p, ...(await where(190, 90)));
  await tid("corner-cut").waitFor({ timeout: 5000 });
  const cuts = (await tid("corner-cut").innerText()).replace(/\u00a0/g, " ");
  h.expect(!/≈/.test(cuts) && cuts.includes("Длины сняты по фото, приблизительно"), "one line says the piece is by the photo, no «≈»: " + cuts);
  await h.shot("0-corner");
  await pressEscUntilClosed(p);
  await sheetGone(p);

  // the other wall let go as it is: «Применить» — measured
  if (h.layout.width === 390) {
    await stands();
    await p.mouse.click(...(await lenAt((await top()).id)));
    await win();
    h.expect((await tid("quick-length-note").innerText()).trim() === "Длина по фото. Верно — нажмите «Применить»", "the window says whose length it is");
    await stillWin();
    await h.shot("0-wall");
    const l0 = Math.round(len(await top()));
    await tid("quick-length-apply").click();
    await winGone();
    await waitFor(async () => (await top()).geom.lengthIn === l0 && !(await top()).geom.byPhoto, "measured: the same length: " + (await labels()));
    await sheetGone(p);
  } else {
    await stands();
    await p.mouse.click(...(await lenAt((await top()).id)));
    await tid("attr-length-sure").waitFor({ timeout: 5000 });
    await h.shot("0-wall");
    const l0 = Math.round(len(await top()));
    await tid("attr-length-sure").getByRole("button").click();
    await waitFor(async () => (await top()).geom.lengthIn === l0 && !(await top()).geom.byPhoto, "«Длина верна»: the same length, measured: " + (await labels()));
    h.expect((await tid("attr-length-sure").count()) === 0, "nothing more to say of it");
    await sheetGone(p);
  }

  // «Другое фото» over traced walls: one question; «Убрать стены» → «Вернуть» — the walls, the picture and its ruler
  const walls0 = JSON.stringify((await runs(one)).map((e) => [e.id, e.geom.a, e.geom.b]).sort());
  const ph0 = (await row(one)).underlay.photoId;
  await stands();
  await otherPhoto();
  await tid("plan-walls-ask").waitFor({ timeout: 5000 });
  h.expect((await tid("plan-walls-ask").innerText()).includes("Стены обведены по прежнему фото") && (await runs(one)).length === 2 && (await row(one)).underlay.photoId === ph0, "asked before anything changes");
  await h.shot("0-walls-ask");
  await tid("plan-walls-drop").getByRole("button").click();
  await waitFor(async () => (await runs(one)).length === 0 && (await row(one))?.underlay?.photoId !== ph0 && (await row(one)).underlay.scale === null, "the walls went with the picture");
  await pressUndo(p, "Фото заменено");
  await waitFor(async () => JSON.stringify((await runs(one)).map((e) => [e.id, e.geom.a, e.geom.b]).sort()) === walls0 && (await row(one)).underlay.photoId === ph0 && /Линейка 102′/.test(await labels()), "«Вернуть»: the walls, the picture, the ruler");
  await sheetGone(p);
  await stands();
  await otherPhoto();
  await tid("plan-walls-ask").waitFor({ timeout: 5000 });
  await tid("plan-walls-keep").getByRole("button").click();
  await waitFor(async () => (await row(one))?.underlay?.photoId !== ph0, "«Оставить»: the new picture");
  h.expect(JSON.stringify((await runs(one)).map((e) => [e.id, e.geom.a, e.geom.b]).sort()) === walls0, "the walls stay as they are");
  await sheetGone(p);

  // the photo is not on this phone yet (taken on another one): said, and no line is taken
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const f0 = raw.db.files.find((x) => x.id === raw.db.moduleData.gutters.measurements.find((m) => m.id === one).underlay.photoId);
  f0.uri = "blob:gone";
  await h.seed(KEY, raw);
  await h.go(`/module/gutters/draw?m=${one}`);
  await tid("draw-hint").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-hint").innerText()).trim() === "Фото ещё загружается", "the photo is on its way: " + (await tid("draw-hint").innerText()));
  const sb = await p.getByTestId("draw-surface").boundingBox();
  await stroke([sb.x + sb.width * 0.3, sb.y + sb.height * 0.5], [sb.x + sb.width * 0.7, sb.y + sb.height * 0.5]);
  h.expect((await tid("quick-length").count()) === 0 && (await p.getByTestId("draw-ruler").count()) === 0 && (await runs(one)).length === 2, "no line is taken over a photo not seen");
  await h.shot("0-loading");

  // ready lines, then the picture
  await open();
  const box = await p.getByTestId("draw-surface").boundingBox();
  const Y = box.y + box.height * 0.42;
  await stroke([box.x + box.width * 0.15, Y], [box.x + box.width * 0.5, Y]);
  await skipLength(p);
  await waitFor(async () => (await runs()).length === 3, "a line with no picture");
  const two = await named();
  const line = JSON.stringify((await runs(two)).map((e) => e.geom));
  await tid("draw-who").getByRole("button").click();
  await choose(() => p.getByRole("menuitem", { name: "Обвести по фото", exact: true }).click());
  await crop();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is under the line at once");
  h.expect((await tid("plan-photo").count()) === 0 && (await tid("draw-toolbar").count()) === 0, "no step between: the same ruler is asked");
  const menu3 = async () => { await tid("draw-who").getByRole("button").click(); await tid("draw-who-help").waitFor({ timeout: 4000 }); const n = await tid("draw-who-3d").count(); await pressEscUntilClosed(p); return n; };
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the photo lies on the plan");
  h.expect((await menu3()) === 0, "no «Показать в 3D» in «⋯» while the photo waits for its ruler");
  await stands();
  await h.shot("1-under-lines");
  await trace([60, 440], [180, 440]);
  await enter("40");
  await waitFor(async () => (await row(two))?.underlay?.scale?.lengthIn === 480, "its ruler");
  await stands();
  const corners = [await where(0, 0), await where(240, 520)], box2 = await p.getByTestId("draw-surface").boundingBox();
  h.expect(corners.every(([x, y]) => x >= box2.x && x <= box2.x + box2.width && y >= box2.y && y <= box2.y + box2.height), "the picture is whole on the screen: " + corners);
  h.expect(JSON.stringify((await runs(two)).map((e) => e.geom)) === line, "the line is exactly as it was");
  await waitFor(async () => /Линейка 40′/.test(await labels()), "the ruler says its length");
  await h.shot("2-lines-ruler");
  await layers();
  await h.shot("3-layers");

  // «Другое фото», pressed in 3D
  const id0 = (await row(two)).underlay.photoId;
  h.expect((await tid("draw-plan-other").count()) === 0, "«Другое фото» is not in «Слои»: one place");
  await pressEscUntilClosed(p);
  await sheetGone(p);
  await press3();
  await tid("draw-3d-surface").waitFor({ timeout: 8000 });
  await otherPhoto();
  await waitFor(async () => (await tid("draw-3d-surface").count()) === 0 && (await tid("draw-3d-toggle").count()) === 0, "the ruler is put on the plan");
  await waitFor(async () => { const u = (await row(two))?.underlay; return !!u && u.photoId !== id0 && u.scale === null; }, "the new picture, its ruler to be drawn");
  h.expect(JSON.stringify((await runs(two)).map((e) => e.geom)) === line, "the line stays");
  await pressUndo(p, "Фото заменено");
  await waitFor(async () => (await row(two))?.underlay?.photoId === id0 && /Линейка 40′/.test(await labels()), "«Вернуть»: the picture before and its ruler");
  h.expect((await tid("draw-3d-surface").count()) === 0 && (await menu3()) === 1, "the plan stays, «Показать в 3D» is back in «⋯»");
  await sheetGone(p);

  // the ruler's points too near each other on the photo (a deep zoom, past a finger's width on the screen): said in the window, nothing is lost; an end moved off — taken
  await open();
  await pickShot();
  await stands();
  await bring(120, 440);
  const Z = await where(120, 440);
  await p.mouse.move(...Z);
  await p.keyboard.down("Control");
  // the least line is a quarter inch of the sheet, a 72nd of this photo's width: more than the 50 px between the two points, less than the 140 after the pull
  const least = async () => Math.hypot(...(await Promise.all([where(0, 440), where(240, 440)])).reduce(([x, y], [u, v]) => [u - x, v - y])) / 72;
  await waitFor(async () => { if ((await least()) > 60) return true; await p.mouse.wheel(0, -60); return false; }, "zoomed in");
  await p.keyboard.up("Control");
  h.expect((await least()) < 120, "not farther than needed: " + (await least()));
  await stands();
  await tid("draw-point").click();
  await tid("draw-aim-a").waitFor({ timeout: 5000 });
  await heldFor(p, 900); // (a touch right after a zoom is the fingers lifting, MULTI_TAP_MS)
  await p.mouse.click(Z[0] + 50, Z[1]); // that place comes under the aim
  await stands();
  await tid("draw-point").click();
  await win();
  await stillWin();
  await tid("quick-length-stop").waitFor({ timeout: 5000 });
  await tid("quick-length-ft").locator("input").fill("40");
  await tid("quick-length-apply").click();
  h.expect((await tid("quick-length-stop").innerText()).includes("Точки слишком близко") && (await tid("quick-length-ft").locator("input").inputValue()) === "40" && (await p.getByTestId("draw-ruler").count()) === 1, "said; the number and the points stay");
  await h.shot("4-too-close");
  const eb = await tid("plan-ruler-end-b").boundingBox();
  await p.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(eb.x + eb.width / 2 + i * 10, eb.y + eb.height / 2);
  await p.mouse.up();
  await waitFor(async () => (await tid("quick-length-stop").count()) === 0, "an end moved off: nothing to say");
  await tid("quick-length-apply").click();
  if (await tid("quick-length-doubt").count()) await tid("quick-length-apply").click();
  await winGone();
  await waitFor(async () => (await g()).measurements.some((m) => m.underlay?.scale?.lengthIn === 480 && m.id !== two), "the length is taken");
  await sheetGone(p);

  // the line asked about is in sight, with the keyboard up too (a phone's browser: the visual viewport is less than the window)
  if (h.layout.width === 390) {
    await open();
    await pickShot();
    await stands();
    await trace([60, 440], [180, 440]); // low on the picture
    await win();
    const seen = async () => p.getByTestId("draw-ruler").evaluate((el) => { const r = el.querySelector("path").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
    const inSight = async (floor) => { const l = await seen(), w = await tid("quick-length").boundingBox(); return !!w && l.top >= w.y + w.height && l.bottom <= floor && l.left >= 0 && l.right <= 390; };
    await waitFor(() => inSight(844), "the line is under the window, whole: " + JSON.stringify([await seen(), await tid("quick-length").boundingBox()]));
    await h.shot("4-in-sight");
    await p.evaluate(() => {
      const vv = window.visualViewport;
      Object.defineProperty(vv, "height", { configurable: true, get: () => window.innerHeight - 336 });
      vv.dispatchEvent(new Event("resize"));
    });
    await waitFor(() => inSight(844 - 336), "over the keyboard too: " + JSON.stringify([await seen(), await tid("quick-length").boundingBox()]));
    await h.shot("5-in-sight-keyboard");
  }
};
