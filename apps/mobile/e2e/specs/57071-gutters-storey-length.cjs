/**
 * e2e 57071 — a wall read off a Google Earth picture is as long as its storey says (the founder 02.01.2027: «правка на высоту… когда я меняю этажность… пересчитывается… Не
 * спрашивать»; docs/specs/83 §8.4, С24–С26). Every view.
 * - a phone's screenshot with Google Earth's bar: the wall is a little shorter than by the ruler alone; the 3rd storey — shorter still, the toast says from what to what, the line on the roof
 *   stays; «Вернуть» brings the storey and the length back; a reload says the same;
 * - a length by hand is not touched by the storey;
 * - feet and metres on one line (Google Maps): no height is counted; the scale is the one of the two that gives more.
 */
const { enableGutters, pickTool, pickStory, pressUndo, pastDoubleTap, sheetGone } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const { roofPng } = require("../roofPng.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, g, runs, len, waitFor, newCanvas, choose, crop, stands, trace } = photoKit(h);
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const plan = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"))?.underlay;
  const mine = () => runs(new URL(p.url()).searchParams.get("m"));
  const take = async (bar, unit, n) => {
    await h.go("/module/gutters/draw");
    await newCanvas();
    await choose(() => tid("draw-plan-start").getByRole("button").click(), { name: "map.png", mimeType: "image/png", buffer: roofPng(240, 520, 3, bar) });
    await crop();
    await tid("plan-ruler-check").waitFor({ timeout: 12000 });
    await tid("plan-ruler-check-yes").click();
    await tid("bar-number").waitFor({ timeout: 8000 });
    await tid(`bar-number-unit-${unit}`).click();
    await tid("bar-number-field").locator("input").fill(n);
    await tid("bar-number-apply").getByRole("button").click();
    await tid("bar-number").waitFor({ state: "detached", timeout: 5000 });
    await stands();
    await pickTool(p, "line");
  };
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // Google Earth: 80 points of the picture are 20 m
  await take([20, 100, 490], "m", "20");
  h.expect((await plan()).earth === true && (await plan()).screen === 1, "the picture is known as Google Earth's: " + JSON.stringify(await plan()));
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await mine()).length === 1, "a wall");
  const raw = ((140 / 80) * 20) / 0.0254, H = (((520 / 80) * 20) / 0.0254) / (2 * Math.tan((17.5 * Math.PI) / 180)), by = (n) => raw * (1 - (96 + 108 * (n - 1)) / H);
  const one = len((await mine())[0]);
  h.expect(near(one, by(1), 16) && one < raw - 8, `С24: shorter by the height of the 1st storey (${one}; by the ruler ${raw.toFixed(0)}, ${by(1).toFixed(0)})`);
  const at = async () => (({ a, b }) => JSON.stringify([a, b]))((await mine())[0].geom), stood = await at();
  await sheetGone(p);
  await pastDoubleTap(p);
  await pickStory(p, 3);
  await waitFor(async () => (await mine())[0].attrs.story === 3, "the 3rd storey");
  const three = len((await mine())[0]);
  h.expect(near(three - one, by(3) - by(1), 3), `С25: the 3rd storey — shorter still (${three}; ${by(3).toFixed(0)})`);
  h.expect((await at()) === stood, "С25: the line stays on the roof's edge");
  const toast = (await p.evaluate(() => document.body.innerText)).replace(/\u00a0/g, " ");
  h.expect(/Этаж 3[^\n]*\d+′[^\n]* → \d+′/.test(toast), "С25: the toast says from what to what");
  await h.shot("storey3");
  await pressUndo(p, "Вернуть");
  await waitFor(async () => (await mine())[0].attrs.story === 1 && len((await mine())[0]) === one, "С25: «Вернуть»: the storey and the length");
  const url = p.url().replace(/^https?:\/\/[^/]+/, "");
  await h.go("/settings");
  await h.go(url);
  await stands();
  h.expect(len((await mine())[0]) === one, "a reload: the same length");

  // Google Maps: 200 ft — 100 points of the picture, 50 m — 81: the metres give 1.3 % more
  await take([100, 200, 490, 119], "ft", "200");
  const u = await plan();
  h.expect(u.earth === undefined, "С26: a map, not Google Earth: no height");
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await mine()).length === 1, "a wall on the map");
  const metres = ((140 / 81) * 50) / 0.0254, feet = (140 / 100) * 2400, got = len((await mine())[0]);
  h.expect(near(got, metres, 18) && got > feet + 18, `С26: the scale that gives more (${got}; metres ${metres.toFixed(0)}, feet ${feet.toFixed(0)})`);
};
