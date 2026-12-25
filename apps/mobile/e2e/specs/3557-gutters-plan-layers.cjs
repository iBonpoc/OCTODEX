/**
 * e2e 3557 — the photo under the drawing: seen or hidden, how strong, taken off (#3557, DS §19а; spec 83 §5.4, §8 №2). Every view.
 * - a measurement with an underlay (put into the phone's data with its photo): the photo is on the canvas (`draw-plan`, a perspective matrix,
 *   the pale default of a sheet put before); a measurement with none — no «Показать фото», no «Прозрачность фото»;
 * - «⋯» → «Слои…» → «Показать фото» off: the layer is gone, the underlay stays; on: it is back;
 * - «⋯» → «Прозрачность фото»: 0–100 % over the canvas, which stays seen; the layer follows, the measurement keeps the value on the lift;
 * - «⋯» → «Убрать фото»: the underlay AND its photo go in one step; «Вернуть» puts both back.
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

  // no photo: no row of it
  await openLayers();
  h.expect((await p.getByTestId("draw-plan-show").count()) === 0, "no photo — nothing to show");
  await h.shot("before");
  await closeLayers();

  // an underlay with its photo, put into the phone's data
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
  await tid("draw-plan-show").waitFor({ timeout: 4000 });
  await h.shot("layers");
  // «Показать фото» off / on
  await tid("draw-plan-show").getByRole("switch").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 0, "С2: «Показать фото» off — the layer is gone");
  h.expect(!!(await row(mid))?.underlay, "С2: the underlay stays in the measurement");
  await tid("draw-plan-show").getByRole("switch").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С2: on — it is back");

  await closeLayers();

  // the transparency: the slider over the canvas; the value is the measurement's
  const menu = async (name) => { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name, exact: true }).click(); };
  await menu("Прозрачность фото");
  await tid("draw-photo-dim").waitFor({ timeout: 5000 });
  const said = async () => Number((await tid("draw-photo-dim-value").innerText()).replace(/\D/g, ""));
  h.expect([85, 75].includes(await said()), "С3: it opens on the value there is: " + (await said()));
  const drag = async (to) => {
    const s = await tid("draw-photo-dim-slider").boundingBox();
    const at = Math.min(s.x + s.width - 8, Math.max(s.x + 8, s.x + (s.width * (await said())) / 100)), sy = s.y + s.height / 2;
    await p.mouse.move(at, sy);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(at + ((s.x + s.width * to - at) * i) / 10, sy);
    await p.mouse.up();
  };
  await drag(1.2);
  await waitFor(async () => (await said()) === 100 && Number((await style()).o) < 0.01 && (await row(mid)).underlay.opacity === 0, "С3: to the end — 100 %: the photo is not seen, kept as 0");
  await drag(-0.2);
  await waitFor(async () => (await said()) === 0 && Number((await style()).o) > 0.99 && (await row(mid)).underlay.opacity === 1, "С3: the other end — 0 %: the photo as it is");
  await h.shot("dim-0");
  await drag(0.3);
  await waitFor(async () => { const o = (await row(mid)).underlay.opacity; return Math.abs(o - 0.7) < 0.06 && Math.abs(Number((await style()).o) - o) < 0.01 && Math.abs(await said() - (1 - o) * 100) < 1; }, "С3: a part — the layer, the word and the measurement say the same");
  h.expect((await row(mid)).underlay.photoId === PLAN, "С3: the rest of the underlay is as it was");
  await tid("draw-photo-dim-close").getByRole("button").click();
  await waitFor(async () => (await p.getByTestId("draw-photo-dim").count()) === 0, "С3: closed");

  // «Убрать фото»: the underlay and its photo together; «Вернуть» both back
  await menu("Убрать фото");
  await waitFor(async () => !(await row(mid))?.underlay && !(await planFile()), "С4: the underlay and its photo are gone together");
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 0, "С4: no photo on the canvas");
  await h.shot("removed");
  await pressUndo(p, "Фото убрано");
  await waitFor(async () => !!(await row(mid))?.underlay && !!(await planFile()), "С4: «Вернуть» — both are back");
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С4: the photo is on the canvas again");

  // an underlay over 4 KB (keys of a newer version kept as they came): the value is NOT saved and it is said why; the photo can be taken off
  const raw3 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw3.db.moduleData.gutters.measurements.find((x) => x.id === mid).underlay.more = "x".repeat(5000);
  await h.seed(KEY, raw3);
  await h.go(`/module/gutters/draw?m=${mid}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await menu("Прозрачность фото");
  const before = (await row(mid)).underlay.opacity;
  await drag(0.9);
  await p.getByText("Фото слишком большое", { exact: false }).locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await row(mid)).underlay.opacity === before, "С5: the value is not saved");
  await waitFor(async () => Math.abs((await said()) - (1 - before) * 100) < 1, "С5: and the slider is back at the kept one");
  await h.shot("toobig");
  await menu("Убрать фото");
  await waitFor(async () => !(await row(mid))?.underlay, "С5: the photo can be taken off");
};
