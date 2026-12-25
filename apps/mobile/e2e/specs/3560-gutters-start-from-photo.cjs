/**
 * e2e 3560 — a new drawing begins with a picture of the roof, no needless gutter first (#3557, founder 24.12). Every view.
 * - an empty canvas: «Чертёж по фото» stands beside «Как рисовать», clear of the header and the toolbar (also a phone on its side); a picture picked
 *   and left makes no draft, and a reload of the step comes back to a new canvas;
 * - the size picked for new gutters before (6″), no network: picture → «Далее» → two points and 60′ → the SAME canvas with the plan under it, no line, no
 *   «Как рисовать» over the plan; the measurement has its plan and «для новых», no element; a reload keeps it all;
 * - «Убрать план» → «Вернуть»;
 * - two walls traced → exactly two gutters, 6″; the wall of the scale is 60′ within what a finger's pixel is worth, the other has its length (47′);
 *   the review counts only them; «‹» leaves the canvas (no second one under it).
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, enableGutters, pressUndo, sheetGone, canvasAt, openView, setPick } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const { planPng } = require("../planPng.cjs");
const KEY = "octo.db.v5";
const SHOT = { name: "roof.png", mimeType: "image/png", buffer: planPng(240, 520) }; // the house: (50, 90)–(190, 200)

exports.askNew = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const g = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  const els = async () => (await g()).elements.filter((e) => !e.deletedAt);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const newCanvas = async () => {
    await tid("draw-ask").waitFor({ timeout: 8000 });
    await setPick(p, "draw-ask-size-pick", "6");
    await tid("draw-ask-start").getByRole("button").click();
    await sheetGone(p);
    await tid("draw-plan-start").waitFor({ timeout: 8000 });
  };
  const pickShot = async () => {
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), tid("draw-plan-start").getByRole("button").click()]);
    await chooser.setFiles(SHOT);
    await tid("plan-photo").waitFor({ timeout: 10000 });
  };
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
  h.expect((await tid("draw-plan-start").innerText()).trim() === "Чертёж по фото", "the button says the word of «⋯»");
  h.expect((await startClear()) === "", "the button is clear of the header and the toolbar: " + (await startClear()));
  await h.shot("1-empty");
  if (h.layout.width === 390) {
    await p.setViewportSize({ width: 667, height: 375 });
    await waitFor(async () => Math.round((await tid("draw-surface").boundingBox())?.width ?? 0) === 667 && (await startClear()) === "", "a phone on its side: the button is clear of the header and the toolbar");
    await h.shot("1-empty-side");
    await p.setViewportSize({ width: 390, height: 844 });
    await waitFor(async () => Math.round((await tid("draw-surface").boundingBox())?.width ?? 0) === 390, "upright again");
  }

  // a picture picked and left: no draft
  await pickShot();
  await p.goBack();
  await tid("draw-plan-start").waitFor({ timeout: 8000 });
  h.expect((await g()).measurements.length === 0, "left before «Далее»: no empty measurement");
  await pickShot();
  await p.reload();
  await newCanvas(); // the step lost its picture: a new canvas, asked anew
  h.expect((await g()).measurements.length === 0, "a reload of the step: no empty measurement");

  // the whole way with no network
  await p.context().setOffline(true);
  await pickShot();
  await h.shot("2-picture");
  await tid("plan-next").click();
  await tid("plan-point-0").waitFor({ timeout: 8000 });
  const sb = await tid("plan-scale-sheet").boundingBox();
  const centre = async (id) => { const b = await tid(id).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const put = async (i, x, y) => {
    const c = await centre(`plan-point-${i}`);
    const to = { x: sb.x + 22 + (x / 240) * (sb.width - 44), y: sb.y + 22 + (y / 520) * (sb.height - 44) };
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    for (let k = 1; k <= 10; k++) await p.mouse.move(c.x + ((to.x - c.x) * k) / 10, c.y + ((to.y - c.y) * k) / 10);
    await p.mouse.up();
    await waitFor(async () => { const n = await centre(`plan-point-${i}`); return Math.abs(n.x - to.x) <= 2 && Math.abs(n.y - to.y) <= 2; }, `point ${i} stands at (${x}, ${y})`);
  };
  await put(0, 50, 90);
  await put(1, 190, 90);
  await h.shot("3-scale");
  await tid("plan-scale-next").click();
  await tid("quick-length").waitFor({ timeout: 5000 });
  await tid("quick-length-ft").locator("input").fill("60");
  await tid("quick-length-apply").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the plan is under the drawing");
  h.expect((await p.getByTestId("draw-surface").count()) === 1, "one canvas, not a second one over the first");
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid);
  h.expect((await els()).length === 0, "no gutter of its own");
  await waitFor(async () => (await row())?.newDefaults?.run?.size === "6", "the size picked before is the measurement's");
  h.expect((await tid("draw-empty").count()) === 0, "nothing lies over the plan");
  await h.shot("4-plan");
  await p.context().setOffline(false);

  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "after a reload the plan is there");
  h.expect((await els()).length === 0 && !!(await row())?.underlay?.scale, "after a reload: the measurement, its plan and scale, no line");
  h.expect((await tid("draw-ask").count()) === 0, "after a reload nothing is asked anew");

  await tid("draw-who").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Чертёж по фото", exact: true }).click();
  await tid("draw-plan-remove").waitFor({ timeout: 5000 });
  await tid("draw-plan-remove").click();
  await waitFor(async () => !(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 0, "«Убрать план»: gone");
  await tid("draw-plan-start").waitFor({ timeout: 5000 });
  await pressUndo(p, "План убран");
  await waitFor(async () => !!(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 1, "«Вернуть»: the plan is back");
  await sheetGone(p);

  // two walls traced: the top (60′ by the scale) and the right one (110/140 of it)
  const where = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, box = el.parentElement.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44;
    return [box.x + (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w, box.y + (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w];
  }, [(x / 240) * 1000, (y / 520) * 1000]);
  let still = null;
  await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === still; still = w; return ok; }, "the view stands");
  const trace = async (a, b) => {
    const [s, e] = [await where(...a), await where(...b)];
    await canvasAt(p, ...s);
    await p.mouse.move(...s);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(s[0] + ((e[0] - s[0]) * i) / 12, s[1] + ((e[1] - s[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
    return Math.hypot(e[0] - s[0], e[1] - s[1]);
  };
  const runs = async () => (await els()).filter((e) => e.kind === "run");
  const px = await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs()).length === 1, "the first wall is a gutter");
  await h.shot("5-one-wall");
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs()).length === 2, "two walls — two gutters, not one more");
  const len = (e) => Math.hypot(e.geom.b[0] - e.geom.a[0], e.geom.b[1] - e.geom.a[1]);
  const [top, side] = await runs();
  const inPx = 720 / px; // what a pixel of the screen is worth
  h.expect(Math.abs(len(top) - 720) <= 2 * inPx + 1, `the wall of the scale is 60′: ${len(top)}″ (a pixel is ${inPx.toFixed(1)}″)`);
  h.expect(Math.abs(len(side) - (720 * 110) / 140) <= 3 * inPx + 1, `the other wall — by the same scale: ${len(side)}″`);
  h.expect([top, side].every((e) => e.attrs.size === "6"), "both are of the size picked before");
  await h.shot("6-two-walls");

  await openView(p);
  h.expect((await runs()).length === 2 && (await els()).every((e) => e.kind !== "run" || [top.id, side.id].includes(e.id)), "the review stands on these two");
  await h.shot("7-review");
  await h.go(`/module/gutters/draw?m=${mid}`);
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "opened again: the plan is under it");
};
