/**
 * e2e 3561 — the ruler of a picture: the ways round the straight one (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»). Every view.
 * - a wall's length entered by hand changes that wall alone and stays when the ruler is corrected; the corner still meets;
 * - ready lines first, the picture after: the same ruler, the lines stay exactly as they are; «⋯» has no «Изменить углы и масштаб»;
 * - a wall's window: «Применить» with the number as it is — measured, no «≈»; «Другое фото» over traced walls asks what of them, «Вернуть» brings all back;
 * - a photo that is not on this phone yet: said, no line is taken;
 * - «Другое фото»: the new picture asks its ruler at once, no screens between, the lines stay; «Вернуть» → the picture before and its ruler;
 * - a phone with its keyboard up: the line asked about is in sight between the window and the keyboard.
 */
const { enableGutters, pressUndo, sheetGone, skipLength } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, db, g, els, runs, len, waitFor, newCanvas, choose, pickShot, where, stands, stroke, trace, win, stillWin, winGone, enter, labels, label, pressRuler, menu, layers } = photoKit(h);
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
  const n = await label(/≈.*4\d′/); // ≈ 46′
  await p.mouse.click(...n);
  const field = async () => { if (h.layout.width === 390) { await win(); await tid("quick-length-in").locator("input").fill("0"); return enter("50"); } const f = tid("attr-length-ft").locator("input"); await f.waitFor({ timeout: 8000 }); await f.fill("50"); await tid("attr-length-in").locator("input").fill("0"); };
  await field();
  await waitFor(async () => (await right()).geom.lengthIn === 600, "the right wall is 50′ by hand");
  h.expect(len(await top()) === was, "the other wall is as it was");
  await waitFor(async () => ((await labels()).match(/≈/g) || []).length === 1, "«≈» on the other only: " + (await labels()));
  if (h.layout.width !== 390) await tid("attrs-close").click().catch(() => {});
  await sheetGone(p);
  await stands();
  await pressRuler();
  await enter("102");
  await waitFor(async () => near(len(await top()), was * 2, 2), "the ruler twice longer: the top wall follows");
  const [a, b] = [await top(), await right()];
  h.expect(b.geom.lengthIn === 600, "the wall by hand keeps its length");
  h.expect(a.geom.b.join() === b.geom.a.join(), "the corner meets");
  await sheetGone(p);

  // the other wall let go as it is: «Применить» — measured, «≈» goes
  if (h.layout.width === 390) {
    await stands();
    await p.mouse.click(...(await label(/≈/)));
    await win();
    h.expect((await tid("quick-length-note").innerText()).trim() === "Длина по фото. Верно — нажмите «Применить»", "the window says whose length it is");
    await stillWin();
    await h.shot("0-wall");
    const l0 = Math.round(len(await top()));
    await tid("quick-length-apply").click();
    await winGone();
    await waitFor(async () => (await top()).geom.lengthIn === l0 && !/≈/.test(await labels()), "measured: the same length, no «≈»: " + (await labels()));
    await sheetGone(p);
  }

  // «Другое фото» over traced walls: one question; «Убрать стены» → «Вернуть» — the walls, the picture and its ruler
  const walls0 = JSON.stringify((await runs(one)).map((e) => [e.id, e.geom.a, e.geom.b]).sort());
  const ph0 = (await row(one)).underlay.photoId;
  await stands();
  await choose(() => menu("Другое фото"));
  await tid("plan-walls-ask").waitFor({ timeout: 5000 });
  h.expect((await tid("plan-walls-ask").innerText()).includes("Стены обведены по прежнему фото") && (await runs(one)).length === 2 && (await row(one)).underlay.photoId === ph0, "asked before anything changes");
  await h.shot("0-walls-ask");
  await tid("plan-walls-drop").getByRole("button").click();
  await waitFor(async () => (await runs(one)).length === 0 && (await row(one))?.underlay?.photoId !== ph0 && (await row(one)).underlay.scale === null, "the walls went with the picture");
  await pressUndo(p, "Фото заменено");
  await waitFor(async () => JSON.stringify((await runs(one)).map((e) => [e.id, e.geom.a, e.geom.b]).sort()) === walls0 && (await row(one)).underlay.photoId === ph0 && /Линейка 102′/.test(await labels()), "«Вернуть»: the walls, the picture, the ruler");
  await sheetGone(p);
  await stands();
  await choose(() => menu("Другое фото"));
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
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is under the line at once");
  h.expect((await tid("plan-photo").count()) === 0 && (await tid("draw-toolbar").count()) === 0, "no step between: the same ruler is asked");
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
  h.expect((await tid("draw-plan-edit").count()) === 0, "no «Изменить углы и масштаб» here: the ruler is pressed");
  await h.shot("3-layers");

  // «Другое фото»
  const id0 = (await row(two)).underlay.photoId;
  h.expect((await tid("draw-plan-other").count()) === 0, "«Другое фото» is not in «Слои»: one place");
  await p.keyboard.press("Escape");
  await sheetGone(p);
  await choose(() => menu("Другое фото"));
  await waitFor(async () => { const u = (await row(two))?.underlay; return !!u && u.photoId !== id0 && u.scale === null; }, "the new picture, its ruler to be drawn");
  h.expect(JSON.stringify((await runs(two)).map((e) => e.geom)) === line, "the line stays");
  await pressUndo(p, "Фото заменено");
  await waitFor(async () => (await row(two))?.underlay?.photoId === id0 && /Линейка 40′/.test(await labels()), "«Вернуть»: the picture before and its ruler");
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
