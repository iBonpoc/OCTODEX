/**
 * e2e 56340 — the number beside a map's scale bar is read by the program (#5634, founder 01.01.2027: «если приложение распознало… оно пишет… и я нажимаю чисто
 * окей. Если не распознало, то поле пустое»; DS §19а «Шкала карты на снимке»). Every view.
 * - read: after «Да» the unit and the number stand in the window, no keyboard; no scale till «Готово»; one press — and the wall is as long as the bar says;
 * - feet and metres on one line: the company's feet stand there, «Метры» puts the metres' own number and point; a number put in by hand is not written over;
 * - a digit not seen: the empty window of before, not a word about it.
 * The map is drawn (roofPng + barText), no real screenshot. By testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { roofPng } = require("../roofPng.cjs");

exports.askNew = true;

const BAR = [60, 140, 490], TWO = [100, 200, 490, 118];
const map = (bar, texts) => ({ name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, bar, texts) });

exports.run = async (h) => {
  const { p, tid, g, runs, len, waitFor, newCanvas, choose, crop, where, stands, trace, labels } = photoKit(h);
  const row = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"));
  const number = () => tid("bar-number-field").locator("input");
  const done = () => tid("bar-number-apply").getByRole("button");
  const unit = () => p.evaluate(() => document.querySelector('[data-testid^="bar-number-unit-"][aria-checked="true"]')?.getAttribute("data-testid")?.slice(-2).replace("-", "") ?? null);
  const open = async (bar, texts) => {
    await h.go("/module/gutters/draw");
    await newCanvas();
    await choose(() => tid("draw-plan-start").getByRole("button").click(), map(bar, texts));
    await crop();
    await tid("plan-ruler-check").waitFor({ timeout: 15000 });
    await tid("plan-ruler-check-yes").click();
    await tid("bar-number").waitFor({ timeout: 8000 });
    await p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="bar-number"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  };
  const S = () => p.getByTestId("draw-surface").boundingBox();
  /** a place of the picture is on the screen, whole `px` clear of its edges */
  const inSight = async (x, y, px = 4) => { const [a, b] = await where(x, y), s = await S(); return a >= s.x + px && a <= s.x + s.width - px && b >= s.y + px && b <= s.y + s.height - px; };
  const leftAt = async (x, y) => { const q = await tid("plan-ruler-end-a").boundingBox(), w = await where(x, y), w2 = await where(x + 2, y); return Math.hypot(q.x + q.width / 2 - w[0], q.y + q.height / 2 - w[1]) <= Math.hypot(w2[0] - w[0], w2[1] - w[1]); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // [read]
  await open(BAR, [{ text: "20 ft", x: 31, y: 483 }]);
  h.expect((await number().inputValue()) === "20" && (await unit()) === "ft" && !(await done().isDisabled()), `read: ${await number().inputValue()} ${await unit()}`);
  h.expect(await p.evaluate(() => document.activeElement?.tagName !== "INPUT"), "nothing to write: no keyboard");
  const how = () => tid("bar-number-how").innerText();
  h.expect((await how()).startsWith("Сверьте с числом у шкалы на карте."), "asked to check it: " + (await how()));
  h.expect((await row()).underlay.scale === null, "no scale without «Готово»");
  const edge = async () => (await where(31, 490))[0] - (await p.getByTestId("draw-surface").boundingBox()).x;
  await waitFor(async () => (await edge()) >= 8, `the number before the bar is seen whole: ${await edge()} px from the side`);
  await h.shot("1-read");
  await done().click();
  await tid("bar-number").waitFor({ state: "detached", timeout: 5000 });
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 240 && /Линейка 20′/.test(await labels()), "one press — 20 feet: " + JSON.stringify((await row())?.underlay?.scale));
  await stands();
  const id = (await row()).id;
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs(id)).length === 1, "a wall");
  const want = (140 / 80) * 240, got = len((await runs(id))[0]);
  h.expect(Math.abs(got - want) / want < 0.05, `the wall by the bar: ${got} of ${want}`);

  // [feet and metres]
  const both = [{ text: "20 ft", x: 169, y: 474 }, { text: "5 m", x: 174, y: 497 }];
  await open(TWO, both);
  h.expect((await number().inputValue()) === "20" && (await unit()) === "ft", `the company's feet: ${await number().inputValue()} ${await unit()}`);
  await waitFor(() => leftAt(TWO[0], TWO[2]), "the point is on the feet's tick");
  await tid("bar-number-unit-m").click();
  await waitFor(async () => (await number().inputValue()) === "5" && (await leftAt(TWO[3], TWO[2])), "metres: their own number, their own tick");
  await waitFor(async () => (await inSight(174, 506)) && (await inSight(185, 474)), "both numbers are seen whole, the metres under the line too");
  await h.shot("2-metres");
  await done().click();
  await tid("bar-number").waitFor({ state: "detached", timeout: 5000 });
  await waitFor(async () => Math.abs(((await row())?.underlay?.scale?.lengthIn ?? 0) - 5000 / 25.4) < 0.1, "read with its unit: one press, no question about the other one");
  await open(TWO, both);
  await tid("bar-number-unit-m").click();
  await number().fill("7");
  await tid("bar-number-unit-ft").click();
  await waitFor(async () => (await unit()) === "ft", "feet again");
  h.expect((await number().inputValue()) === "7", "what the person wrote is not written over");

  // [a digit not seen]
  await open(BAR, [{ text: "0 ft", x: 39, y: 483 }]);
  h.expect((await number().inputValue()) === "" && (await unit()) === null && (await done().isDisabled()), "not sure: the empty window of before");
  h.expect((await how()).startsWith("Посмотрите, что стоит после числа"), "nothing read: what to look at, as before");
  await waitFor(() => inSight(39, 490), "the number to be written off the map is in sight");
  await h.shot("3-empty");
};
