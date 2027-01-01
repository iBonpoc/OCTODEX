/**
 * e2e 3564 — a map's scale bar on the photo is found by the program (#3557, founder 25.12; DS §19а «Шкала карты на снимке»). Every view.
 * - a photo with a bar: its two ends are shown by themselves (#5523), «Да» — its window opens, the two points stand on the bar's ends, clear of the screen's edges; the unit is not guessed — «Готово»
 *   waits for the unit and the number, no scale till then; 9 metres are 9 metres, not 9 feet;
 * - feet and metres on one line (Google Maps on a phone): «Метры» puts the point on the metres' own tick, «Футы» — back; a point moved by hand stays;
 * - a strip of light and dark pieces (Apple Maps): the last number is asked, at the right end;
 * - an end moves as always; «Отмена»: the ends again; «Вручную»: the points by hand, the window does not come again by itself — not after leaving the measurement and coming back either;
 * - a person who began first (a point put, «⋯» opened) is not interrupted, neither now nor after «Отмена»; another photo put meanwhile — only its own bar;
 * - a photo with no bar, and one that cannot be read: the ordinary two points, not a word of an error.
 * The picture is drawn (roofPng), no real screenshot. The search is held by the test (`hold`) where its end matters. By testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters, photoPlate } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { roofPng } = require("../roofPng.cjs");

exports.askNew = true;

const BAR = [20, 100, 490], BAR2 = [130, 220, 480], TWO = [100, 200, 490, 118], STRIP = [90, 150, 30, "strip"]; // of the picture's 240 × 520
const HINT = "Двигайте фото: первый конец — под прицел|Отметьте два конца того, что знаете по длине: стена, край крыши, ворота гаража. Можно и шкалу карты.";
const map = (bar) => ({ name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, bar) });

exports.run = async (h) => {
  const { p, tid, g, runs, len, waitFor, newCanvas, choose, crop, pickShot, where, stands, trace, win, stillWin, winGone, enter, labels, menu } = photoKit(h);
  const row = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"));
  const hint = async () => (await tid("draw-hint").innerText()).trim().split(/\n+/).join("|");
  const ends = async () => Promise.all(["a", "b"].map(async (k) => { const q = await tid(`plan-ruler-end-${k}`).boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2]; }));
  const far = (q, w) => Math.hypot(q[0] - w[0], q[1] - w[1]);
  /** how far an end may be off: two of the picture's own points, on the screen */
  const onBar = async (bar = BAR) => { const [a, b] = await ends(), A = await where(bar[0], bar[2]), B = await where(bar[1], bar[2]), t = (far(A, B) / (bar[1] - bar[0])) * 2; return far(a, A) <= t && far(b, B) <= t; };
  const open = async () => { await h.go("/module/gutters/draw"); await newCanvas(); };
  const pickMap = async (bar = BAR) => { await choose(() => tid("draw-plan-start").getByRole("button").click(), map(bar)); await crop(); await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the photo is on the canvas"); };
  /** #5523 (вопрос 50): both ends are looked at first — «Да», then the number */
  const barWin = async () => {
    await tid("plan-ruler-check").waitFor({ timeout: 8000 });
    h.expect((await tid("bar-number").count()) === 0, "no number is asked before the ends are looked at");
    await tid("plan-ruler-check-yes").click();
    await tid("bar-number").waitFor({ timeout: 8000 });
    await p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="bar-number"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  };
  const barGone = () => tid("bar-number").waitFor({ state: "detached", timeout: 5000 });
  const number = () => tid("bar-number-field").locator("input");
  const done = () => tid("bar-number-apply").getByRole("button");
  /** the search reads the photo only when `release` says so. The crop reads by the same way: it has the picked PNG, the search — the JPEG that is kept */
  const hold = () => p.evaluate(() => {
    const own = (window.__own ??= window.createImageBitmap.bind(window));
    let go;
    const gate = new Promise((r) => { go = r; });
    window.__go = go;
    window.createImageBitmap = async (...a) => { if (a[0].type !== "image/jpeg") return own(...a); await gate; return own(...a); };
  });
  const release = () => p.evaluate(() => window.__go());
  /** the search has had all the time it needs, several times over: the window did not come */
  const notCome = async (what) => {
    for (let i = 0; i < 20; i++) { await settle(p, { quietMs: 100, maxMs: 150 }); h.expect((await tid("bar-number").count()) + (await tid("plan-ruler-check").count()) === 0, what); }
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // [found]
  await open();
  await pickMap();
  await barWin();
  await waitFor(onBar, "the points stand on the ends of the bar");
  const [n0, n1] = await ends(), S = await p.getByTestId("draw-surface").boundingBox();
  h.expect(far(n0, n1) > Math.min(S.width - 140, 200), `the bar is brought near, its number is read between the points: ${far(n0, n1)} px`);
  h.expect(n0[0] - S.x >= 40 && S.x + S.width - n1[0] >= 40 && S.y + S.height - n0[1] >= 60, `the points are clear of the edges: ${[n0, n1]} in ${JSON.stringify(S)}`);
  const said = (await tid("bar-number").innerText()).replace(/\u00a0/g, " ");
  h.expect(said.includes("Какое число у шкалы на карте?") && said.includes("Посмотрите, что стоит после числа: ft (фт.) или m (м). Точки должны быть на концах шкалы.") && said.includes("Длины будут примерные: проверьте одну стену на месте"), "what is asked: " + said);
  const above = await tid("bar-number-how").boundingBox(), field = await tid("bar-number-field").boundingBox();
  h.expect(above.y + above.height <= field.y, "what to look at is said before the field");
  const chosen = () => p.evaluate(() => [...document.querySelectorAll('[data-testid^="bar-number-unit-"]')].filter((e) => e.getAttribute("aria-checked") === "true").length);
  h.expect((await chosen()) === 0 && (await number().inputValue()) === "" && (await done().isDisabled()), "neither the unit nor the number is guessed, «Готово» waits");
  // between two aims — a line of their own red, from ring to ring (founder 26.12)
  const reds = () => p.getByTestId("draw-ruler").locator("path").evaluateAll((all) => all.filter((e) => e.getAttribute("stroke") === "#FF0000").map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
  h.expect((await reds()).length === 1, "the number is asked: the red line stands between the aims"); // `red` of RulerLine
  const [red] = await reds();
  h.expect(!!red && red[0] - n0[0] >= 9 && n1[0] - red[1] >= 9 && red[1] - red[0] > (n1[0] - n0[0]) / 2, `the red line leaves the points open: ${red} between ${[n0, n1]}`);
  await h.shot("1-found");
  await number().fill("9");
  h.expect((await done().isDisabled()) && (await row()).underlay.scale === null, "a number with no unit is no scale");
  await number().press("Enter");
  h.expect((await tid("bar-number").count()) === 1 && (await row()).underlay.scale === null, "nor by the return key");
  await tid("bar-number-unit-m").click();
  await waitFor(async () => (await chosen()) === 1 && !(await done().isDisabled()), "the unit and the number: «Готово»");
  await h.shot("1b-metres");
  await done().click();
  await barGone();
  await waitFor(async () => Math.abs(((await row())?.underlay?.scale?.lengthIn ?? 0) - 9000 / 25.4) < 0.1, "9 metres are 29′ 6″, not 9′: " + JSON.stringify((await row())?.underlay?.scale));
  h.expect((await reds()).length === 0, "no aims — the ruler is not red");
  await waitFor(async () => /Линейка 9 м/.test((await labels()).replace(/\u00a0/g, " ")), "the ruler says it as the map does: " + (await labels()));
  await stands();
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs()).length === 1, "a wall");
  const want = (140 / 80) * (9000 / 25.4), got = len((await runs())[0]);
  h.expect(Math.abs(got - want) / want < 0.05, `the wall by the bar's scale: ${got} of ${want}`);
  await h.shot("2-scaled");

  // [feet, an end moved]
  await open();
  await pickMap();
  await barWin();
  const [, e0] = await ends();
  await p.mouse.move(...e0);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(e0[0] - 10 * i, e0[1]);
  await p.mouse.up();
  await waitFor(async () => { const [, e] = await ends(); return Math.abs(e0[0] - 60 - e[0]) < 3; }, "an end moves");
  await tid("bar-number-unit-ft").click();
  await number().fill("30");
  await done().click();
  await barGone();
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 360 && /Линейка 30′/.test(await labels()), "30 feet");

  // [feet and metres on one line]
  await open();
  await pickMap(TWO);
  await barWin();
  await waitFor(() => onBar(TWO), "the points are on the whole line");
  await tid("bar-number-unit-m").click();
  await waitFor(() => onBar([TWO[3], TWO[1], TWO[2]]), "metres: the point goes to their tick");
  await h.shot("2b-two-metres");
  await tid("bar-number-unit-ft").click();
  await waitFor(() => onBar(TWO), "feet: back to the whole line");
  await tid("bar-number-unit-m").click();
  await waitFor(() => onBar([TWO[3], TWO[1], TWO[2]]), "metres again");
  await number().fill("5");
  await done().click();
  await barGone();
  await waitFor(async () => Math.abs(((await row())?.underlay?.scale?.lengthIn ?? 0) - 5000 / 25.4) < 0.1, "5 metres");
  await stands();
  const mid5 = (await row()).id;
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs(mid5)).length === 1, "a wall");
  const want5 = (140 / 82) * (5000 / 25.4), got5 = len((await runs(mid5))[0]);
  h.expect(Math.abs(got5 - want5) / want5 < 0.05, `the wall by the metres' part: ${got5} of ${want5}`);
  await open();
  await pickMap(TWO);
  await barWin();
  // the right end put right by hand, the left one only touched: the left one still belongs to the unit (review of #5468: a scale 18 % off, in silence)
  const pull = async (k, dx) => {
    const q = (await ends())[k];
    await p.mouse.move(...q);
    await p.mouse.down();
    for (let i = 1; i <= 4 && dx; i++) await p.mouse.move(q[0] + (dx * i) / 4, q[1]);
    await p.mouse.up();
    await waitFor(async () => Math.abs((await ends())[k][0] - q[0] - dx) < 2, "the end is where it was put");
  };
  const leftOn = (x, what) => waitFor(async () => { const [a] = await ends(), at = await where(x, TWO[2]), t = far(at, await where(x + 2, TWO[2])); return far(a, at) <= t; }, what);
  await pull(1, -12);
  await tid("bar-number-unit-m").click();
  await leftOn(TWO[3], "the right end moved, then metres: the left one is on the metres' tick");
  await pull(1, 8);
  await tid("bar-number-unit-ft").click();
  await leftOn(TWO[0], "metres, the right end moved, then feet: the left one is on the feet's tick");
  await pull(0, 0);
  await tid("bar-number-unit-m").click();
  await leftOn(TWO[3], "a touch of the left end moves nothing: it follows the unit");
  await tid("bar-number-unit-ft").click();
  await leftOn(TWO[0], "and back");
  // the left end put right by a few px is still on its tick: it goes with the unit, the correction with it
  const [T0, T1] = [(await where(TWO[0], TWO[2]))[0], (await where(TWO[3], TWO[2]))[0]], [t0] = await ends();
  await pull(0, 10);
  await tid("bar-number-unit-m").click();
  await waitFor(async () => Math.abs((await ends())[0][0] - (t0[0] + 10 + T1 - T0)) < 3, "put right on the feet's tick, then metres: on the metres' tick, as much to the side");
  await tid("bar-number-unit-ft").click();
  await waitFor(async () => Math.abs((await ends())[0][0] - t0[0] - 10) < 3, "and back with it");
  // farther than half the way between the ticks — put there by hand
  await pull(0, -10 - 0.7 * (T1 - T0));
  const [t1] = await ends();
  await tid("bar-number-unit-m").click();
  await waitFor(async () => (await chosen()) === 1, "metres");
  h.expect(Math.abs((await ends())[0][0] - t1[0]) < 2, "a point put elsewhere by hand stays where it is");
  await tid("bar-number-cancel").getByRole("button").click();
  await barGone();

  // [a strip of pieces]
  await open();
  await pickMap(STRIP);
  await barWin();
  await waitFor(() => onBar(STRIP), "the points are on the ends of the strip");
  h.expect((await tid("bar-number-how").innerText()).includes("Впишите последнее число, у правого конца шкалы"), "which number: " + (await tid("bar-number-how").innerText()));
  const under = (await tid("plan-ruler-window").boundingBox());
  h.expect((await ends())[0][1] - (under.y + under.height) >= 60, `the numbers over the strip are in sight under the window: ${(await ends())[0][1]} of ${JSON.stringify(under)}`);
  await h.shot("2c-strip");
  await tid("bar-number-unit-m").click();
  await number().fill("15");
  await done().click();
  await barGone();
  await waitFor(async () => Math.abs(((await row())?.underlay?.scale?.lengthIn ?? 0) - 15000 / 25.4) < 0.1, "15 metres");

  // [«Отмена»: the ends again, as they were; «Вручную»: not again by itself — here, or after leaving and coming back]
  await open();
  await pickMap();
  await barWin();
  await tid("bar-number-cancel").getByRole("button").click();
  await barGone();
  await tid("plan-ruler-check-self").waitFor({ timeout: 5000 });
  await tid("plan-ruler-check-self").click();
  await tid("draw-hint").waitFor({ timeout: 5000 });
  h.expect((await hint()) === HINT && (await p.getByTestId("draw-ruler").count()) === 0 && (await row()).underlay.scale === null, "the points by hand: " + (await hint()));
  const own = new URL(p.url()), here = own.searchParams.get("m");
  await tid("draw-back").getByRole("button").click();
  await p.getByTestId("draw-surface").waitFor({ state: "detached", timeout: 8000 });
  // within the app: a reload would forget what was offered
  await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, own.pathname + own.search);
  await p.getByTestId("draw-plan").waitFor({ timeout: 8000 });
  await tid("draw-hint").waitFor({ timeout: 8000 });
  h.expect((await row())?.id === here && !(await row()).underlay.scale, "the same measurement again");
  await notCome("back on the measurement: the window does not come again");
  await stands();
  await trace([50, 90], [190, 90]);
  await win();
  h.expect((await reds()).length === 1, "between the points put by hand too");
  await stillWin();
  await h.shot("4-by-hand");
  h.expect((await tid("bar-number").count()) === 0 && (await tid("quick-length-note").innerText()).trim() === "Нужен вид строго сверху. Длины будут примерные (≈): проверьте одну стену на месте", "a line by hand: its own window, as before");
  await enter("40");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 480, "the scale is by the wall");

  // [a person first]
  await open();
  await choose(() => tid("draw-plan-start").getByRole("button").click(), map(BAR));
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  await hold();
  await crop();
  await stands();
  await trace([50, 90], [190, 90]);
  await win();
  await stillWin();
  await tid("quick-length-cancel").click();
  await winGone();
  await release();
  await notCome("a line was begun by hand before the search ended: nothing comes after «Отмена»");
  h.expect((await hint()) === "Теперь второй конец — под прицел", "«Отмена» leaves the first point: " + (await hint()));
  await tid("draw-point-back").click();
  await waitFor(async () => (await hint()) === HINT, "the step is as it was");

  await open();
  await choose(() => tid("draw-plan-start").getByRole("button").click(), map(BAR));
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  await hold();
  await crop();
  await stands();
  await tid("draw-who").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Фото под чертежом", exact: true }).waitFor({ timeout: 5000 });
  await release();
  await notCome("nothing comes over the open «⋯»");
  await pressEscUntilClosed(p);
  await notCome("nor when it is closed");

  // [another photo meanwhile: only its own bar]
  await open();
  await choose(() => tid("draw-plan-start").getByRole("button").click(), map(BAR));
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  await hold();
  await crop();
  await stands();
  const was = (await row()).underlay.photoId;
  await choose(() => photoPlate(p, "Заменить"), map(BAR2));
  await crop();
  await waitFor(async () => (await row())?.underlay?.photoId !== was, "the other photo");
  await release();
  await barWin();
  await waitFor(() => onBar(BAR2), "the points are on the bar of the photo that lies there");
  await tid("bar-number-cancel").getByRole("button").click();
  await barGone();
  await tid("plan-ruler-check-self").click();
  await notCome("the photo before it says nothing");

  // [none on the photo; a photo that cannot be read]
  await open();
  await pickShot();
  await stands();
  await notCome("nothing found: no window");
  h.expect((await hint()) === HINT, "the ordinary step: " + (await hint()));
  await h.shot("3-none");
  await trace([50, 90], [190, 90]);
  await enter("40");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 480, "one wall is enough");

  await open();
  await choose(() => tid("draw-plan-start").getByRole("button").click(), map(BAR));
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  await p.evaluate(() => { const own = window.createImageBitmap.bind(window); window.createImageBitmap = async (...a) => { if (a[0].type !== "image/jpeg") return own(...a); window.__read = -1; throw new Error("e2e: not read"); }; });
  await crop();
  await waitFor(() => p.evaluate(() => window.__read === -1), "the photo was tried");
  await stands();
  await notCome("not read: no window");
  h.expect((await hint()) === HINT, "not read: the ordinary step, no error: " + (await hint()));
};
