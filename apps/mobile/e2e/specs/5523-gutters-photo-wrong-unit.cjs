/**
 * e2e 5523 — «10 m» of a map's scale bar entered as 10 ft (#5515, founder 26.12: «снимок этот приблизился… она прыгала. Нельзя было крутить ее», «Фут я
 * меньше 3 рисовать не могу»; DS §19а). Fingers, every view.
 * С1. ДАНО снимок со шкалой, вписано 10 футов, обведён короткий gutter КОГДА двумя пальцами двигают, сводят, разводят и крутят ТОГДА снимок идёт за
 *     пальцами: ни рывка, ни приближения самого по себе; его видно и меньше, чем было.
 * С2. ДАНО тот же снимок, как лёг КОГДА ведут самую короткую линию ТОГДА выходит 1 ft, а не 3; от его конца вбок — ещё 1 ft; приблизили — тоже 1 ft.
 * С3. ДАНО gutters обведены при «Линейка 10′» КОГДА нажали линейку, выбрали метры и вписали 10 ТОГДА длины выросли в 3,28 раза, снимок и линии на месте,
 *     снимок так же двигается.
 * С4. ДАНО на шкале футы и метры сразу КОГДА вписали 10 и «Футы» ТОГДА окно спрашивает, есть ли на шкале 50 ft, и кнопкой «Это метры» исправляет; верное
 *     число принимается вторым нажатием; число только выбранной единицы и точки, уведённые от засечек, — без вопроса; клавиатура шкалу не закрывает (390).
 * The picture is drawn (roofPng). By testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { roofPng } = require("../roofPng.cjs");

exports.askNew = true;

const ONE = [20, 50, 490], TEN = [100, 200, 490, 134], FIVE = [100, 200, 490, 118]; // of the picture's 240 × 520: one unit; 50 ft and 10 m; 20 ft and 5 m
const map = (bar) => ({ name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, bar) });

exports.run = async (h) => {
  const { p, tid, g, runs, len, waitFor, newCanvas, choose, crop, stands, finger, win, winGone, labels, pressRuler } = photoKit(h);
  const cdp = await p.context().newCDPSession(p);
  const mid = () => new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid());
  const mine = async () => (await runs(mid())).map((e) => Math.round(len(e)));
  const said = async (l) => (await l.innerText()).replace(/\u00a0/g, " ");
  /** a point of the picture on the screen, the canvas turned or not (`where` of the kit reads an unturned one) */
  const spot = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, m = new DOMMatrix(getComputedStyle(el).transform), box = el.parentElement, r = box.getBoundingClientRect();
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44, X = (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w - box.offsetWidth / 2, Y = (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w - box.offsetHeight / 2;
    let th = 0;
    for (let e = box; e; e = e.parentElement) { const t = getComputedStyle(e).transform; if (t !== "none") { const n = new DOMMatrix(t); th += Math.atan2(n.b, n.a); } }
    return [r.x + r.width / 2 + X * Math.cos(th) - Y * Math.sin(th), r.y + r.height / 2 + X * Math.sin(th) + Y * Math.cos(th)];
  }, [(x / 240) * 1000, (y / 520) * 1000]);
  /** how big the picture is on the screen, and its turn */
  const lies = async () => { const [a, b] = [await spot(50, 90), await spot(190, 90)]; return { w: Math.hypot(b[0] - a[0], b[1] - a[1]), deg: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, at: a }; };
  /** two fingers by `way` (0..1 → the shift, half of their distance, their turn); the biggest step of the picture's size between two frames */
  const two = async (way, n = 14) => {
    const b = await p.getByTestId("draw-surface").boundingBox(), m = [b.x + b.width / 2, b.y + b.height * 0.42];
    const at = (t) => { const { dx = 0, dy = 0, r = 60, th = 0 } = way(t); return [1, -1].map((s, i) => ({ x: m[0] + dx + s * r * Math.cos(th), y: m[1] + dy + s * r * Math.sin(th), id: i + 1 })); };
    const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const from = await lies();
    let was = from.w, jump = 1;
    const look = async () => { const { w } = await lies(); jump = Math.max(jump, w / was, was / w); was = w; };
    await send("touchStart", at(0).slice(0, 1));
    await send("touchStart", at(0));
    for (let i = 1; i <= n; i++) { await send("touchMove", at(i / n)); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await look(); }
    await send("touchEnd", at(1).slice(0, 1));
    await send("touchEnd", []);
    let last = null;
    await waitFor(async () => { const now = JSON.stringify(await lies()), ok = now === last; last = now; return ok; }, "the picture stands");
    await look();
    return { from, to: await lies(), jump };
  };
  const smooth = (x, what) => h.expect(x.jump < 1.2, `${what}: no jump, the biggest step ×${x.jump.toFixed(2)} (${x.from.w.toFixed(0)} → ${x.to.w.toFixed(0)} px)`);
  const fingers = async (what) => {
    const pan = await two((t) => ({ dx: 50 * t, dy: 40 * t }));
    smooth(pan, `${what}, moved`);
    h.expect(Math.abs(pan.to.w - pan.from.w) < 1 && pan.to.at[0] - pan.from.at[0] > 20 && pan.to.at[1] - pan.from.at[1] > 15, `${what}: it goes with the fingers and keeps its size: ${JSON.stringify(pan)}`);
    const out = await two((t) => ({ r: 110 - 55 * t }));
    smooth(out, `${what}, made smaller`);
    h.expect(out.to.w < out.from.w * 0.8, `${what}: it is smaller: ${out.from.w} → ${out.to.w}`);
    const near = await two((t) => ({ r: 55 + 55 * t }));
    smooth(near, `${what}, brought near`);
    h.expect(near.to.w > near.from.w * 1.2, `${what}: it is nearer: ${near.from.w} → ${near.to.w}`);
    // (a hand turns and squeezes at once)
    const turn = await two((t) => ({ r: 80 - 12 * t, th: 0.9 * t }), 18);
    smooth(turn, `${what}, turned`);
    h.expect(turn.to.deg - turn.from.deg > 25, `${what}: it turns: ${turn.from.deg}° → ${turn.to.deg}°`);
    await two((t) => ({ r: 70, th: 0.9 - 0.9 * t }), 18);
    await waitFor(async () => Math.abs((await lies()).deg) < 2, `${what}: and back: ${(await lies()).deg}°`);
  };
  /** a short pull of a finger, `px` of the screen, from a point of the picture */
  const pull = async (x, y, px, down = 0) => { const n = (await mine()).length, a = await spot(x, y); await finger(a, [a[0] + px, a[1] + down], undefined, 350); await waitFor(async () => (await mine()).length === n + 1, `a pull of ${px} px draws`); return (await mine())[n]; };
  const barNumber = async (bar, unit, n) => {
    await h.go("/module/gutters/draw");
    await newCanvas();
    await choose(() => tid("draw-plan-start").getByRole("button").click(), map(bar));
    await crop();
    await tid("plan-ruler-check-yes").waitFor({ timeout: 8000 });
    await tid("plan-ruler-check-yes").click();
    await tid("bar-number").waitFor({ timeout: 8000 });
    await tid(`bar-number-unit-${unit}`).click();
    await tid("bar-number-field").locator("input").fill(n);
  };
  const done = () => tid("bar-number-apply").getByRole("button").click();
  const barGone = () => tid("bar-number").waitFor({ state: "detached", timeout: 5000 });
  const scale = async () => (await row())?.underlay?.scale?.lengthIn ?? 0;

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // С2, then С1: 10 ft for 10 m, the photo as it lay
  await barNumber(ONE, "ft", "10");
  await done();
  await barGone();
  await waitFor(async () => (await scale()) === 120 && /Линейка 10′/.test(await labels()), "10 feet, as entered: one unit on the bar is not read, nothing is asked");
  await stands();
  const least = await pull(70, 130, 13);
  h.expect(least >= 12 && least <= 20, `the shortest line at the scale the photo lay at is 1 ft: ${least}″`);
  // from its end to the side: its far end, a few px away, does not hold the line
  const side = await pull(70 + (least / 560) * 140, 130, 0, 13);
  h.expect(side >= 12 && side <= 20, `from the end of a gutter of 1 ft another of 1 ft: ${side}″`);
  await h.shot("1-one-foot");
  await fingers("a short gutter on it");
  await h.shot("2-after-fingers");
  await two((t) => ({ r: 30 + 100 * t }));
  await two((t) => ({ r: 30 + 100 * t }));
  const px = 12 * ((await lies()).w / 560); // 140 of the picture's points are 46′ 8″ by this ruler
  h.expect(px > 13, `brought near a foot is longer than the finger's slop: ${px} px`);
  const box = await p.getByTestId("draw-surface").boundingBox();
  // a point of the photo in the middle of the screen
  const o = await spot(0, 0), ex = await spot(100, 0), u = (ex[0] - o[0]) / 100;
  const close = await pull((box.x + box.width * 0.4 - o[0]) / u, (box.y + box.height * 0.5 - o[1]) / u, px);
  h.expect(close >= 12 && close <= 14, `and there a foot is a foot: ${close}″`);

  // С3: the ruler pressed — metres
  await tid("draw-fit").getByRole("button").click();
  await stands();
  const [was, before] = [await mine(), await lies()];
  await pressRuler();
  await tid("quick-length-unit").click();
  const metres = p.getByRole("menuitem", { name: "м", exact: true });
  await metres.click();
  await metres.waitFor({ state: "hidden", timeout: 5000 });
  await tid("quick-length-m").locator("input").fill("10");
  for (const k of ["cm", "mm"]) if (await tid(`quick-length-${k}`).count()) await tid(`quick-length-${k}`).locator("input").fill("");
  await tid("quick-length-apply").click();
  await winGone();
  await waitFor(async () => Math.abs((await scale()) - 10000 / 25.4) < 0.1 && /Линейка 10 м/.test((await labels()).replace(/\u00a0/g, " ")), "10 metres now: " + (await labels()));
  const now = await mine();
  h.expect(now.length === was.length && now.every((n, i) => Math.abs(n / was[i] - 3.28) < 0.2), `the gutters are recounted: ${was} → ${now}`);
  await stands();
  const after = await lies();
  h.expect(Math.abs(after.w - before.w) < 2 && Math.hypot(after.at[0] - before.at[0], after.at[1] - before.at[1]) < 3, `the photo has not moved: ${JSON.stringify([before, after])}`);
  await fingers("in metres");
  await h.shot("3-metres");

  // С4: 50 ft and 10 m on one line
  const note = () => tid("bar-number-doubt");
  await barNumber(TEN, "ft", "10");
  await done();
  await note().waitFor({ timeout: 5000 });
  h.expect((await said(note())).includes("На шкале есть 50 ft? Тогда 10 — это метры") && (await said(note())).includes("Это метры") && (await scale()) === 0, "what the bar would say is asked: " + (await said(note())));
  h.expect((await tid("bar-number-how").count()) === 0 && (await said(tid("bar-number-apply"))).trim() === "Всё равно футы", "one question on the window, two answers");
  if (h.layout.width === 390) {
    // the keyboard of a phone's browser: the visual viewport is less than the window
    const keys = (px) => p.evaluate((k) => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => window.innerHeight - k }); vv.dispatchEvent(new Event("resize")); }, px);
    const see = async () => { const w = await tid("bar-number").boundingBox(), q = await Promise.all(["a", "b"].map((e) => tid(`plan-ruler-end-${e}`).boundingBox())); return { window: w.y + w.height, bar: q.map((z) => z.y + z.height / 2) }; };
    await keys(336);
    await waitFor(async () => { const o = await see(); return o.bar.every((y) => y > o.window + 20 && y < 844 - 336 - 20); }, "the bar is between the window and the keyboard: " + JSON.stringify(await see()));
    await h.shot("5-keyboard");
    await keys(0);
    await waitFor(async () => (await see()).bar.every((y) => y > 844 - 336), "the keyboard gone: the bar low again");
  }
  await h.shot("4-whose-number");
  await tid("bar-number-fix").click();
  await waitFor(async () => (await tid("bar-number-unit-m").getAttribute("aria-checked")) === "true" && (await note().count()) === 0, "«Метры»: picked, nothing more is asked");
  await done();
  await barGone();
  await waitFor(async () => Math.abs((await scale()) - 10000 / 25.4) < 0.1, "10 metres");
  await stands();
  await fingers("nothing drawn yet");
  // as the map says, at once: metres, the second press takes them
  await barNumber(TEN, "m", "10");
  await done();
  await note().waitFor({ timeout: 5000 });
  h.expect((await said(note())).includes("На шкале есть 2 m? Тогда 10 — это футы") && (await said(tid("bar-number-apply"))).trim() === "Всё равно метры", "asked once: " + (await said(note())));
  await done();
  await barGone();
  await waitFor(async () => Math.abs((await scale()) - 10000 / 25.4) < 0.1, "10 metres by the second press");
  // 20 ft and 5 m: 20 is the feet's own
  await barNumber(FIVE, "ft", "5");
  await done();
  await note().waitFor({ timeout: 5000 });
  h.expect((await said(note())).includes("На шкале есть 20 ft? Тогда 5 — это метры"), "asked: " + (await said(note())));
  await tid("bar-number-field").locator("input").fill("20");
  await waitFor(async () => (await note().count()) === 0 && (await tid("bar-number-how").count()) === 1, "another number: the question is gone");
  await done();
  await barGone();
  await waitFor(async () => (await scale()) === 240, "20 feet: not a word");
  // the points taken to something else: the bar says nothing of it
  await barNumber(TEN, "ft", "10");
  const z = await tid("plan-ruler-end-b").boundingBox(), e = [z.x + z.width / 2, z.y + z.height / 2];
  await finger(e, [e[0] - 60, e[1]]);
  await waitFor(async () => { const q = await tid("plan-ruler-end-b").boundingBox(); return Math.abs(q.x + q.width / 2 - e[0] + 60) < 4; }, "the end is moved");
  await done();
  await barGone();
  await waitFor(async () => (await scale()) === 120, "10 feet of something else: not a word");
};
