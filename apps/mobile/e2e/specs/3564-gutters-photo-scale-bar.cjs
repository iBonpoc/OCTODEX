/**
 * e2e 3564 — a map's scale bar on the photo is found by the program (#3557, founder 25.12; DS §19а «Шкала карты на снимке»). Every view.
 * - a photo with a bar: the window opens by itself, the two points stand on the bar's ends, the note says so; no number, no scale till «Готово»;
 * - an end moves as always; the number → the scale is by the bar;
 * - «Отмена»: the points by hand, the window does not come again by itself;
 * - a photo with none: the ordinary two points, one plain hint, not a word of an error; the wall by hand as before.
 * The picture is drawn (roofPng), no real screenshot. Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { roofPng } = require("../roofPng.cjs");

exports.askNew = true;

const BAR = [20, 100, 490]; // of the picture's 240 × 520
const HINT = "Поставьте первую точку|Поставьте две точки на стене, длину которой знаете, и впишите эту длину. Хватит одной стены. Можно и по шкале карты.";
const FOUND = "Нашли шкалу на снимке. Проверьте точки и впишите число с неё. Длины будут примерные (≈): проверьте одну стену на месте";

exports.run = async (h) => {
  const { p, tid, g, runs, len, waitFor, newCanvas, choose, crop, pickShot, where, stands, trace, win, stillWin, winGone, enter, labels } = photoKit(h);
  const row = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"));
  const hint = async () => (await tid("draw-hint").innerText()).trim().split(/\n+/).join("|");
  const ends = async () => Promise.all(["a", "b"].map(async (k) => { const q = await tid(`plan-ruler-end-${k}`).boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2]; }));
  const far = (q, w) => Math.hypot(q[0] - w[0], q[1] - w[1]);
  /** how far an end may be off: two of the picture's own points, on the screen */
  const onBar = async () => { const [a, b] = await ends(), A = await where(BAR[0], BAR[2]), B = await where(BAR[1], BAR[2]), t = (far(A, B) / 80) * 2; return far(a, A) <= t && far(b, B) <= t; };
  const withBar = { name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, BAR) };
  const pickMap = async () => { await choose(() => tid("draw-plan-start").getByRole("button").click(), withBar); await crop(); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // found
  await h.go("/module/gutters/draw");
  await newCanvas();
  await pickMap();
  await win();
  await stillWin();
  await waitFor(onBar, "the points stand on the ends of the bar");
  const [n0, n1] = await ends(), S = await p.getByTestId("draw-surface").boundingBox();
  h.expect(far(n0, n1) > Math.min(S.width - 100, 200), `the bar is brought near, its number is read between the points: ${far(n0, n1)} px`);
  h.expect((await tid("quick-length-note").innerText()).trim() === FOUND, "what was found and what to do: " + (await tid("quick-length-note").innerText()));
  h.expect((await tid("quick-length-ft").locator("input").inputValue()) === "" && (await row()).underlay.scale === null, "the number is not guessed, there is no scale yet");
  await h.shot("1-found");
  await tid("quick-length-apply").click();
  await tid("quick-length-need").waitFor({ timeout: 5000 });
  h.expect((await row()).underlay.scale === null, "«Готово» with no number: still no scale");

  // an end off and back: the points are the person's
  const [, e0] = await ends();
  await p.mouse.move(...e0);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(e0[0] - 10 * i, e0[1]);
  await p.mouse.up();
  await waitFor(async () => { const [, e] = await ends(); return Math.abs(e0[0] - 60 - e[0]) < 3; }, "an end moves");
  for (let i = 1; i <= 6; i++) { await tid("plan-ruler-end-b").focus(); await p.keyboard.press("Shift+ArrowRight"); }
  const [a1, b1] = await ends();
  const A = await where(BAR[0], BAR[2]), B = await where(BAR[1], BAR[2]);
  const part = (b1[0] - a1[0]) / (B[0] - A[0]); // the arrows go by their own step: where the end is now, of the whole bar
  await enter("30");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 360, "the scale is by the bar");
  await waitFor(async () => /Линейка 30′/.test(await labels()), "the ruler says its length");
  await stands();
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs()).length === 1, "a wall");
  const want = ((140 / 80) * 360) / part, got = len((await runs())[0]);
  h.expect(Math.abs(got - want) / want < 0.05, `the wall by the bar's scale: ${got} of ${want}`);
  await h.shot("2-scaled");

  // «Отмена»: by hand, and not again by itself
  await h.go("/module/gutters/draw");
  await newCanvas();
  await pickMap();
  await win();
  await stillWin();
  await tid("quick-length-cancel").click();
  await winGone();
  await tid("draw-hint").waitFor({ timeout: 5000 });
  h.expect((await hint()) === HINT && (await p.getByTestId("draw-ruler").count()) === 0 && (await row()).underlay.scale === null, "the points by hand: " + (await hint()));
  await stands();
  await trace([50, 90], [190, 90]);
  await win();
  h.expect((await tid("quick-length-note").innerText()).trim() === "Нужен вид строго сверху. Длины будут примерные (≈): проверьте одну стену на месте", "a line by hand: its own note");
  await enter("40");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 480, "the scale is by the wall");

  // none on the photo
  await h.go("/module/gutters/draw");
  await newCanvas();
  await pickShot();
  await stands();
  await tid("draw-hint").waitFor({ timeout: 5000 });
  h.expect((await hint()) === HINT && (await tid("quick-length").count()) === 0, "nothing found: the ordinary step: " + (await hint()));
  await h.shot("3-none");
  await trace([50, 90], [190, 90]);
  await enter("40");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 480, "one wall is enough");
};
