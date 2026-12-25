/**
 * e2e 3557 — «Слои → Чертёж»: the plan under the drawing (#3557, 83-1б-2, DS §19а; spec 83 §5.4, §8 №2). Every view.
 * - a measurement that has an underlay (put into the phone's data with its photo): «⋯» → «Слои» has the group «Чертёж»
 *   (a measurement with none — no group); the plan is on the canvas (`draw-plan`, a perspective matrix, the theme's pale default);
 * - «Показать картинку» off: the layer is gone, the underlay stays; on: it is back;
 * - «Яркость картинки» + : 20 % → the measurement's underlay.opacity 0.2 (its own op), the layer's opacity follows;
 * - «Убрать картинку»: the underlay AND its photo go in one step, the toast «Картинка убрана» with «Вернуть»; «Вернуть» puts both back.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, savedOnce, enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { pressUndo, sheetGone } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
const PLAN = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const { planDataUri } = require("../planPng.cjs");
const PNG = planDataUri(240, 320); // a plan-like photo: the screenshots show a plan, not a flat grey

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const row = async (mid) => ((await db())?.moduleData?.gutters?.measurements ?? []).find((m) => m.id === mid);
  const planFile = async () => ((await db())?.files ?? []).find((f) => f.id === PLAN);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const openLayers = async () => {
    await tid("draw-who").getByRole("button").click();
    const item = p.getByRole("menuitem", { name: "Слои…", exact: true });
    await item.waitFor({ timeout: 4000 });
    await item.click();
    await tid("draw-layers").waitFor({ timeout: 5000 });
  };
  const closeLayers = async () => { await pressEscUntilClosed(p); await sheetGone(p); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.15, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.15 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");

  // no plan: no group
  await openLayers();
  h.expect((await p.getByTestId("draw-plan-layers").count()) === 0, "no underlay — no group «Чертёж»");
  await h.shot("before");
  await closeLayers();

  // an underlay with its photo, put into the phone's data (the screens that make one come in 83-1б-2 B and C)
  await waitFor(async () => !!(await row(mid)), "the measurement is in the phone's copy");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mrow = raw.db.moduleData.gutters.measurements.find((x) => x.id === mid);
  mrow.underlay = { photoId: PLAN, corners: [[0.035, 0.025], [0.965, 0.025], [0.965, 0.975], [0.035, 0.975]], paper: "letter", landscape: false, scale: { a: [1, 1], b: [7, 1], lengthIn: 240 } };
  raw.db.files = [...(raw.db.files ?? []), { id: PLAN, kind: "photo", measurementId: mid, uri: PNG, at: new Date().toISOString() }];
  await h.seed(KEY, raw); // a page without the app: the running app cannot overwrite it on pagehide
  await h.go(`/module/gutters/draw?m=${mid}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С1: the plan is on the canvas");
  const style = () => p.getByTestId("draw-plan").locator("img").first().evaluate((i) => { const s = getComputedStyle(i.parentElement.parentElement); return { m: s.transform, o: s.opacity }; });
  await waitFor(async () => /matrix/.test((await style()).m), "С1: the plan lies through a matrix (not an unplaced photo) ");
  h.expect(Math.abs(Number((await style()).o) - 0.15) < 0.01 || Math.abs(Number((await style()).o) - 0.25) < 0.01, "С1: the pale default of the theme");
  // the plan is where the person looks: the middle of the sheet lies inside the canvas, not off its edge (the view takes the sheet in — #3557)
  const whereNow = () => p.getByTestId("draw-plan").locator("img").first().evaluate((i) => {
    const el = i.parentElement.parentElement;
    const box = el.parentElement.getBoundingClientRect(); // the layer reaches past the canvas by its pad: its own corner is the origin
    const m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * 500 + m.m24 * 500 + m.m44;
    return [box.x + (m.m11 * 500 + m.m21 * 500 + m.m41) / w, box.y + (m.m12 * 500 + m.m22 * 500 + m.m42) / w, innerWidth, innerHeight];
  });
  await waitFor(async () => { const w = await whereNow(); return w[0] > 0 && w[0] < w[2] && w[1] > 0 && w[1] < w[3]; }, "С1: the middle of the plan is on the screen, not beyond its edge (the view takes the sheet in)");
  await h.shot("plan");

  await openLayers();
  await tid("draw-plan-layers").waitFor({ timeout: 4000 });
  await h.shot("layers");
  // «Показать картинку» off / on
  await tid("draw-plan-show").getByRole("switch").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 0, "С2: «Показать картинку» off — the layer is gone");
  h.expect(!!(await row(mid))?.underlay, "С2: the underlay stays in the measurement");
  await tid("draw-plan-show").getByRole("switch").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С2: on — it is back");

  // the brightness: a step of 5 % from the theme's default (15 or 25) — its own op, kept in the measurement
  const plus = tid("draw-plan-opacity").getByRole("button").last();
  await plus.click();
  await waitFor(async () => { const o = (await row(mid))?.underlay?.opacity; return typeof o === "number" && o >= 0.19 && o <= 0.31; }, "С3: «Яркость картинки» + — underlay.opacity is written");
  const o1 = (await row(mid)).underlay.opacity;
  await waitFor(async () => Math.abs(Number((await style()).o) - o1) < 0.01, "С3: the layer's opacity follows");
  h.expect((await row(mid)).underlay.photoId === PLAN, "С3: the rest of the underlay is as it was");

  // «Убрать картинку»: the underlay and its photo together; «Вернуть» both back
  await tid("draw-plan-remove").click();
  await waitFor(async () => !(await row(mid))?.underlay && !(await planFile()), "С4: the underlay and its photo are gone together");
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 0, "С4: no plan on the canvas");
  await h.shot("removed");
  await pressUndo(p, "Картинка убрана");
  await waitFor(async () => !!(await row(mid))?.underlay && !!(await planFile()), "С4: «Вернуть» — both are back");
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С4: the plan is on the canvas again");

  // a plan over 4 KB (keys of a newer version kept as they came): a step of the brightness is NOT saved and says why — the way out is in the banner
  // (rule 33), and the group's own «Убрать картинку» row is not shown beside it; the banner's action removes the plan and the group goes
  await waitFor(async () => !!(await row(mid))?.underlay, "the plan is back for the big one");
  const raw3 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw3.db.moduleData.gutters.measurements.find((x) => x.id === mid).underlay.more = "x".repeat(5000);
  await h.seed(KEY, raw3);
  await h.go(`/module/gutters/draw?m=${mid}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openLayers();
  h.expect((await p.getByTestId("draw-plan-toobig").count()) === 0, "С5: no banner before a step");
  const before = (await row(mid)).underlay.opacity;
  await tid("draw-plan-opacity").getByRole("button").last().click();
  await tid("draw-plan-toobig").waitFor({ timeout: 5000 });
  h.expect((await row(mid)).underlay.opacity === before, "С5: the step is not saved");
  h.expect((await p.getByTestId("draw-plan-remove").count()) === 0, "С5: no second «Убрать картинку» beside the banner's");
  await h.shot("toobig");
  await tid("draw-plan-toobig").getByRole("button").click();
  await waitFor(async () => !(await row(mid))?.underlay, "С5: the banner's action removes the plan");
  await waitFor(async () => (await p.getByTestId("draw-plan-layers").count()) === 0, "С5: the group and the banner are gone");
};
