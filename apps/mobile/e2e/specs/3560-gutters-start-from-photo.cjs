/**
 * e2e 3560 — a new drawing begins with a picture of the roof: it lies on the canvas at once, its scale is the length of the first side traced
 * (#3557, founder 24.12, 25.12; DS §19а «Снимок сразу на холсте»). Every view.
 * - an empty canvas: «Чертёж по фото» stands beside «Как рисовать», clear of the header and the toolbar (also a phone on its side); 6″ is picked for new;
 * - no network: a picture picked → it is under the SAME canvas, no step between; what to do is said; no line, no scale; a reload keeps it; «Убрать план» → «Вернуть»;
 * - the first wall traced → «Какая длина этой стороны?»; «Позже» → the wall says «длина?», no feet anywhere; the second wall is not asked; the list and the
 *   review say there is no length, no estimate; the review's button leads back;
 * - a press on the first wall asks again: 60′ → it is exactly 60′, the other 47′ by the picture, nothing moved on the screen;
 * - entered wrong (30′) on the same wall → both follow; «Вернуть» → 60′ and 47′; a reload keeps it; the review counts the two walls only.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters, pressUndo, sheetGone, canvasAt, openView, setPick } = require("../gutters.cjs");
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
    await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is on the canvas at once");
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

  // no step between, with no network
  await p.context().setOffline(true);
  await pickShot();
  h.expect((await tid("plan-photo").count()) === 0 && (await tid("plan-scale-sheet").count()) === 0, "no «Выпрямить лист», no «Масштаб» on the way");
  h.expect((await p.getByTestId("draw-surface").count()) === 1, "one canvas, not a second one over the first");
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid);
  h.expect((await els()).length === 0, "no gutter of its own");
  await waitFor(async () => (await row())?.newDefaults?.run?.size === "6", "the size picked before is the measurement's");
  h.expect((await tid("draw-empty").count()) === 0, "nothing lies over the plan");
  h.expect((await tid("draw-hint").innerText()).trim() === "Обведите первую сторону — спросим её длину", "what to do is said");
  await h.shot("2-picture");
  await p.context().setOffline(false);

  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "after a reload the plan is there");
  h.expect((await els()).length === 0 && (await row())?.underlay?.scale === null, "after a reload: the measurement and its plan, no line, no scale");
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
    return Math.hypot(e[0] - s[0], e[1] - s[1]);
  };
  const runs = async () => (await els()).filter((e) => e.kind === "run");
  const len = (e) => Math.hypot(e.geom.b[0] - e.geom.a[0], e.geom.b[1] - e.geom.a[1]);
  /** the window has come in (its fade over) */
  const stillWin = () => p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="quick-length"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  const labels = () => p.getByTestId("draw-surface").evaluate((el) => (el.textContent || ""));
  await trace([50, 90], [190, 90]);
  await tid("quick-length").waitFor({ timeout: 8000 });
  h.expect((await tid("quick-length").innerText()).includes("Какая длина этой стороны?"), "the first wall is asked its length");
  h.expect(await tid("quick-length-apply").getByRole("button").first().isDisabled(), "nothing typed: nothing to apply");
  h.expect((await tid("quick-length-bad").count()) === 0 && (await tid("quick-length-note").count()) === 1, "empty fields are no mistake: the note says what the length is for");
  await stillWin();
  await h.shot("3-ask");
  await tid("quick-length-cancel").click();
  await tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  await waitFor(async () => (await runs()).length === 1, "«Позже»: the wall stays");
  await waitFor(async () => (await labels()).includes("длина?"), "the wall says the word, no feet");
  await h.shot("4-later");
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs()).length === 2, "two walls — two gutters, not one more");
  h.expect((await tid("quick-length").count()) === 0, "the second wall is not asked");
  h.expect(!/\d′/.test(await labels()), "no feet on the canvas: " + (await labels()));
  h.expect((await els()).every((e) => e.kind === "run"), "no downspout by itself while there is no length");
  h.expect((await runs()).every((e) => e.geom.noScale === true && e.attrs.size === "6"), "both wait for the length, both of the size picked before");
  h.expect((await tid("draw-estimate-make").count()) === 0, "no estimate of a drawing with no length");
  await h.shot("5-two-walls");

  await h.go(`/module/gutters/view?m=${mid}`);
  await tid("view-no-length").waitFor({ timeout: 8000 });
  await h.shot("6-review-no-length");
  await tid("view-no-length").getByRole("button", { name: "Ввести длину" }).click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "back on the canvas");
  await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === still; still = w; return ok; }, "the view stands again");

  const press = async (a, b) => { const [s, e] = [await where(...a), await where(...b)]; const at = [s[0] + (e[0] - s[0]) * 0.3, s[1] + (e[1] - s[1]) * 0.3]; await canvasAt(p, ...at); await p.mouse.click(...at); await tid("quick-length").waitFor({ timeout: 8000 }); };
  const enter = async (ft) => { await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await tid("quick-length").waitFor({ state: "detached", timeout: 5000 }); };
  const both = async () => { const [a, b] = await runs(); return [len(a), len(b)]; };
  const RATIO = 110 / 140;
  await press([50, 90], [190, 90]);
  const before = await where(190, 200);
  await enter("60");
  await waitFor(async () => (await both())[0] === 720, "the wall is exactly 60′");
  h.expect(Math.abs((await both())[1] - 720 * RATIO) <= 20, `the other by the picture: ${(await both())[1]}″`);
  const after = await where(190, 200);
  h.expect(Math.hypot(after[0] - before[0], after[1] - before[1]) <= 2, `nothing moved on the screen: ${before} → ${after}`);
  h.expect(!(await runs()).some((e) => e.geom.noScale) && !!(await row())?.underlay?.scale, "the plan has its scale");
  await waitFor(async () => /60′/.test(await labels()) && !(await labels()).includes("длина?"), "the walls say their feet");
  await h.shot("7-length");
  await sheetGone(p);

  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1 && (await both())[0] === 720, "a reload keeps the length and the plan");
  await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === still; still = w; return ok; }, "the view stands after the reload");

  // entered wrong: the same wall, the same window
  const { x, y } = await p.getByTestId("draw-surface").evaluate((el) => { const t = [...el.querySelectorAll("text, div, span")].filter((n) => /60′/.test(n.textContent || "") && !n.children.length).pop().getBoundingClientRect(); return { x: t.x + t.width / 2, y: t.y + t.height / 2 }; });
  await p.mouse.click(x, y);
  await tid("quick-length").waitFor({ timeout: 8000 });
  h.expect((await tid("quick-length-ft").locator("input").inputValue()) === "60", "the window opens on the length it has");
  await stillWin();
  await h.shot("8-again");
  await enter("30");
  await waitFor(async () => { const [a, b] = await both(); return a === 360 && Math.abs(b - 360 * RATIO) <= 12; }, "both follow the corrected length");
  await pressUndo(p, "Длина стороны");
  await waitFor(async () => { const [a, b] = await both(); return a === 720 && Math.abs(b - 720 * RATIO) <= 20; }, "«Вернуть»: 60′ and the other as it was");
  await sheetGone(p);

  await openView(p);
  h.expect((await runs()).length === 2 && (await tid("view-no-length").count()) === 0, "the review stands on these two");
  await h.shot("9-review");
};
