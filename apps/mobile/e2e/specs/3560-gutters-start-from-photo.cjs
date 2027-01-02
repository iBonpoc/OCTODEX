/**
 * e2e 3560 — a new drawing begins with a picture of the roof (#3557, founder 24.12, 25.12: «просто… загрузить картинку»; DS §19а «Снимок сразу на
 * холсте»). Every view. One way: the crop, two points, the length — then the house (a mouse draws the line in one go here; fingers — 3563).
 * - an empty canvas: «Обвести по фото» stands beside «Как рисовать», clear of the header and the toolbar (also a phone on its side); 6″ is picked for new;
 * - no network: a picture picked and cropped → it is under the SAME canvas, no step between; one hint, nothing else on the canvas; «⋯ → Убрать фото» → «Вернуть»; a reload keeps it;
 * - the first line → «Линейка: какая длина этой линии?»; «Отмена» → nothing is left; again, 60′ → the ruler with its length, no gutter, no downspout, no estimate, nothing moved;
 * - the walls traced → each has its feet at once, no «≈» (#5707), no window; the review and the estimate count the walls alone;
 * - the ruler pressed: 30′ → every wall is half; «Вернуть» → as it was; a reload keeps it.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { pickTool, enableGutters, pressUndo, sheetGone, openView, photoPlate } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, db, g, els, runs, len, waitFor, newCanvas, choose, pickShot, where, stands, stroke, trace, win, stillWin, winGone, enter, labels, lens: said, label, pressRuler, menu, layers } = photoKit(h);
  const clear = (a, b) => !a || !b || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  const startClear = async () => {
    const box = await tid("draw-plan-start").getByRole("button").boundingBox();
    const over = [];
    for (const id of ["draw-back", "draw-who", "draw-toolbar"]) if (!clear(box, await tid(id).boundingBox())) over.push(id);
    return over.length ? over.join(", ") : "";
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await newCanvas();
  h.expect((await tid("draw-plan-start").innerText()).trim() === "Обвести по фото", "the button says the word of «⋯»");
  h.expect((await startClear()) === "", "the button is clear of the header and the toolbar: " + (await startClear()));
  await h.shot("1-empty");
  if (h.layout.width === 390) {
    await p.setViewportSize({ width: 667, height: 375 });
    await waitFor(async () => Math.round((await tid("draw-surface").boundingBox())?.width ?? 0) === 667 && (await startClear()) === "", "a phone on its side: the button is clear of the header and the toolbar");
    await h.shot("1-empty-side");
    await p.setViewportSize({ width: 390, height: 844 });
    await waitFor(async () => Math.round((await tid("draw-surface").boundingBox())?.width ?? 0) === 390, "upright again");
  }

  // no step between, with no network
  await p.context().setOffline(true);
  await pickShot();
  h.expect((await p.getByTestId("draw-surface").count()) === 1, "one canvas, not a second one over the first");
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid);
  h.expect((await els()).length === 0, "no gutter of its own");
  await waitFor(async () => (await row())?.newDefaults?.run?.size === "6", "the size picked before is the measurement's");
  h.expect((await tid("draw-empty").count()) === 0 && (await p.getByTestId("draw-ruler").count()) === 0 && (await p.getByTestId("draw-aim-a").count()) === 0, "nothing lies over the photo: no help, no line of its own");
  h.expect((await tid("draw-hint").innerText()).trim().split(/\n+/).join("|") === "Двигайте фото: первый конец — под прицел|Отметьте два конца того, что знаете по длине: стена, край крыши, ворота гаража. Можно и шкалу карты.", "the one thing to do is said");
  for (const id of ["draw-toolbar", "draw-done", "draw-estimate-make", "draw-to-lead", "draw-float", "draw-panel"]) h.expect((await tid(id).count()) === 0, `while the photo waits for its ruler there is no ${id}`);
  h.expect((await tid("draw-back").count()) === 1 && (await tid("draw-who").count()) === 1, "back and «⋯» are");
  await h.shot("2-picture");
  await p.context().setOffline(false);

  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "after a reload the picture is there");
  h.expect((await els()).length === 0 && (await row())?.underlay?.scale === null, "after a reload: the measurement and its picture, no line, no scale");
  h.expect((await tid("draw-ask").count()) === 0, "after a reload nothing is asked anew");

  await photoPlate(p, "Убрать");
  await waitFor(async () => !(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 0, "«Убрать»: the photo is gone");
  await tid("draw-plan-start").waitFor({ timeout: 5000 });
  await pressUndo(p, "Фото убрано");
  await waitFor(async () => !!(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 1, "«Вернуть»: the picture is back");
  await sheetGone(p);
  await stands();

  // the ruler: drew, entered, «Готово»
  await trace([50, 90], [190, 90]);
  await win();
  h.expect((await tid("quick-length").innerText()).includes("Линейка: какая длина этой линии?"), "the line is asked its length");
  h.expect((await tid("quick-length-bad").count()) === 0 && (await tid("quick-length-note").innerText()).trim() === "Нужен вид строго сверху. Длины будут примерные: проверьте одну стену на месте", "one note under the fields");
  h.expect((await tid("quick-length-apply").innerText()).trim() === "Готово" && (await tid("quick-length-cancel").innerText()).trim() === "Отмена", "«Готово» and «Отмена»");
  h.expect((await p.getByTestId("draw-ruler").count()) === 1, "the line is seen while the window is open");
  h.expect((await tid("draw-hint").count()) === 0, "the step's line is gone: the points are put");
  await stillWin();
  h.expect(await tid("quick-length-ft").locator("input").evaluate((e) => e === document.activeElement), "the number can be typed at once");
  await h.shot("3-ask");
  await tid("quick-length-in").locator("input").focus();
  await tid("quick-length-apply").click();
  await tid("quick-length-need").waitFor({ timeout: 5000 });
  h.expect((await tid("quick-length-need").innerText()).trim() === "Введите длину" && (await tid("quick-length-ft").locator("input").evaluate((e) => e === document.activeElement)), "«Готово» with no number: what is missing, and the field");
  await tid("quick-length-cancel").click();
  await winGone();
  await waitFor(async () => (await p.getByTestId("draw-ruler").count()) === 0 && (await els()).length === 0 && (await row())?.underlay?.scale === null, "«Отмена»: nothing is left");
  await stands();
  // a line too short: its end is moved to the corner of the roof in the window
  await trace([50, 90], [150, 90]);
  await win();
  await stillWin();
  const ends = async () => [await tid("plan-ruler-end-a").boundingBox(), await tid("plan-ruler-end-b").boundingBox()].map((q) => [q.x + q.width / 2, q.y + q.height / 2]);
  const goal = await where(190, 90);
  const [, e0] = await ends();
  await p.mouse.move(...e0);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(e0[0] + ((goal[0] - e0[0]) * i) / 6, e0[1] + ((goal[1] - e0[1]) * i) / 6);
  await p.mouse.up();
  await waitFor(async () => { const [, e] = await ends(); return Math.hypot(e[0] - goal[0], e[1] - goal[1]) < 3; }, "the end stands at the corner");
  await waitFor(() => tid("quick-length-ft").locator("input").evaluate((e) => e === document.activeElement), "and the number is asked again");
  await h.shot("4-end-moved");
  // a slip: 1′ for the whole roof — asked once more in the same window; the number mended — taken at once
  await tid("quick-length-ft").locator("input").fill("1");
  h.expect((await tid("quick-length-doubt").count()) === 0, "nothing is said while the number is typed");
  await tid("quick-length-apply").click();
  await tid("quick-length-doubt").waitFor({ timeout: 5000 });
  h.expect(/^Линейка 1′: фото шириной 1′ \d+″\. Верно\?\s*Исправить$/.test((await tid("quick-length-doubt").innerText()).trim().replace(/\u00a0/g, " ")), "what the photo would be: " + (await tid("quick-length-doubt").innerText()));
  h.expect((await row())?.underlay?.scale === null, "not taken yet");
  await h.shot("4c-doubt");
  await enter("60");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 720, "the picture has its scale");
  await waitFor(async () => /Линейка 60′/.test(await labels()), "the ruler says its length");
  await stands();
  // its points were put by moving the photo (#5523): the whole of it is in sight again, over the tools
  const [c0, c1] = [await where(0, 0), await where(240, 520)], scr = await p.getByTestId("draw-surface").boundingBox(), tools = await tid("draw-toolbar").boundingBox();
  h.expect(c0[0] >= scr.x && c0[1] >= scr.y && c1[0] <= scr.x + scr.width && c1[1] <= tools.y, `the whole photo is in sight: ${[c0, c1]} over ${tools.y}`);
  h.expect((await els()).length === 0, "the ruler is no gutter, no downspout");
  h.expect((await tid("draw-estimate-make").count()) === 0 && (await tid("draw-toolbar").count()) === 1, "no estimate of a ruler; the tools are back");
  h.expect((await tid("draw-hint").innerText()).trim() === "Ведите по краю крыши, где будет gutter", "what is next is said");
  await h.shot("4b-ruler");

  // the house: a length at once, no window between
  const RATIO = 110 / 140;
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const both = async () => (await runs()).map(len);
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs()).length === 1, "a wall is a gutter");
  await trace([190, 200], [50, 200]);
  await waitFor(async () => (await runs()).length === 2, "one more");
  h.expect((await tid("quick-length").count()) === 0, "no window between");
  h.expect(near((await both())[0], 720 * RATIO, 20) && near((await both())[1], 720, 20), "their lengths by the picture: " + (await both()));
  h.expect((await runs()).every((e) => e.attrs.size === "6" && e.confidence === "drawn"), "of the size picked before, not taped");
  h.expect((await said()).length === 2 && !/≈/.test(await labels()) && /Линейка 60′/.test(await labels()), "both are said, no «≈» (#5707), the ruler keeps its own: " + (await labels()));
  await h.shot("5-two-walls");
  const lens = await both();

  await stands();
  await pressRuler();
  h.expect((await tid("quick-length-ft").locator("input").inputValue()) === "60", "the window opens on the length it has");
  await stillWin();
  await h.shot("6-again");
  await enter("30");
  await waitFor(async () => { const v = await both(); return near(v[0], lens[0] / 2, 1.5) && near(v[1], lens[1] / 2, 1.5); }, "every wall is half");
  h.expect((await runs()).length === 2, "no wall more");
  await h.shot("7-corrected");
  await pressUndo(p, "Линейка — 30′");
  await waitFor(async () => (await both()).join() === lens.join() && (await row())?.underlay?.scale?.lengthIn === 720, "«Вернуть»: 60′, the walls exactly as they were");
  await sheetGone(p);
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1 && (await both()).join() === lens.join() && /Линейка 60′/.test(await labels()), "a reload keeps the ruler, the walls and the picture");

  // the wall the ruler was drawn along: a gutter over it, both say their length, and the ruler's label still opens the ruler
  await stands();
  await pickTool(p, "line"); // opened again — for looking (#5521)
  await trace([50, 200], [50, 90]);
  await waitFor(async () => (await runs()).length === 3, "the left wall");
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs()).length === 4, "the wall under the ruler");
  h.expect((await said()).length === 4 && !/≈/.test(await labels()) && /Линейка 60′/.test(await labels()), "all five lengths are said: " + (await labels()));
  await stands();
  const boxes = await p.getByTestId("draw-surface").evaluate((el) => [...el.querySelectorAll('[id^="lbl-"]')].map((g) => { const b = g.querySelector("rect").getBoundingClientRect(); return { id: g.id, x: b.x, y: b.y, r: b.right, b: b.bottom }; }));
  const rl = boxes.find((q) => q.id === "lbl-ruler");
  h.expect(!!rl && boxes.every((q) => q === rl || q.r <= rl.x || q.x >= rl.r || q.b <= rl.y || q.y >= rl.b), "the ruler's words lie on no other: " + JSON.stringify(boxes));
  const walls = await Promise.all([[50, 90], [190, 90], [190, 200], [50, 200]].map((q) => where(...q)));
  h.expect(walls.every((q, i) => { const n = walls[(i + 1) % 4], [x0, x1, y0, y1] = [Math.min(q[0], n[0]), Math.max(q[0], n[0]), Math.min(q[1], n[1]), Math.max(q[1], n[1])]; return x1 <= rl.x || x0 >= rl.r || y1 <= rl.y || y0 >= rl.b; }), "nor on a wall or a corner: " + JSON.stringify([rl, walls]));
  await h.shot("8-whole-house");
  await pressRuler();
  h.expect((await tid("quick-length").innerText()).includes("Линейка: какая длина этой линии?") && (await tid("quick-length-ft").locator("input").inputValue()) === "60", "the label of the ruler opens the ruler, not the gutter under it");
  await tid("quick-length-cancel").click();
  await winGone();

  await openView(p);
  h.expect((await runs()).length === 4, "the review stands on the four walls");
  h.expect((await tid("view-by-photo").innerText()).trim() === "Длины по фото, примерно", "the review says it once, calmly");
  await h.shot("9-review");
};
