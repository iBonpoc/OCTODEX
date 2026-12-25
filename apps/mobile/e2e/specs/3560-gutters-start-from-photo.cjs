/**
 * e2e 3560 — a new drawing begins with a picture of the roof (#3557, founder 24.12, 25.12: «просто… загрузить картинку»; DS §19а «Снимок сразу на
 * холсте»). Every view. One way: drew a line, entered its length, «Готово» — then the house.
 * - an empty canvas: «Обвести по фото» stands beside «Как рисовать», clear of the header and the toolbar (also a phone on its side); 6″ is picked for new;
 * - no network: a picture picked → it is under the SAME canvas, no step between; one hint, one button at the bottom — «Убрать картинку» → «Вернуть»; a reload keeps it;
 * - the first line → «Какая длина этой линии?»; «Отмена» → nothing is left; again, 60′ → the ruler with its length, no gutter, no downspout, no estimate, nothing moved;
 * - the walls traced → each has its feet at once, «≈», no window; the review and the estimate count the walls alone;
 * - the ruler pressed: 30′ → every wall is half; «Вернуть» → as it was; a reload keeps it.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters, pressUndo, sheetGone, canvasAt, openView, setPick } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const { roofPng } = require("../roofPng.cjs");
const KEY = "octo.db.v5";
const SHOT = { name: "roof.png", mimeType: "image/png", buffer: roofPng() }; // the house: (50, 90)–(190, 200)

exports.askNew = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const g = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  const els = async () => (await g()).elements.filter((e) => !e.deletedAt);
  const runs = async (mid) => (await els()).filter((e) => e.kind === "run" && (!mid || e.measurementId === mid));
  const len = (e) => e.geom.lengthIn ?? Math.hypot(e.geom.b[0] - e.geom.a[0], e.geom.b[1] - e.geom.a[1]);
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
  /** a point of the picture (its own pixels, 240×520) on the screen */
  const where = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, box = el.parentElement.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44;
    return [box.x + (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w, box.y + (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w];
  }, [(x / 240) * 1000, (y / 520) * 1000]);
  const stands = async (what = "the view stands") => { let was = null; await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === was; was = w; return ok; }, what); };
  const stroke = async (s, e) => {
    await canvasAt(p, ...s);
    await p.mouse.move(...s);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(s[0] + ((e[0] - s[0]) * i) / 12, s[1] + ((e[1] - s[1]) * i) / 12);
    await p.mouse.up();
  };
  const trace = async (a, b) => stroke(await where(...a), await where(...b));
  const win = () => tid("quick-length").waitFor({ timeout: 8000 });
  /** the window has come in (its fade over) */
  const stillWin = () => p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="quick-length"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  const winGone = () => tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  const enter = async (ft) => { await win(); await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await winGone(); };
  const labels = () => p.getByTestId("draw-surface").evaluate((el) => el.textContent || "");
  /** the middle of a label of the canvas */
  const label = (re) => p.getByTestId("draw-surface").evaluate((el, src) => { const n = [...el.querySelectorAll("text")].filter((x) => new RegExp(src).test(x.textContent || "")).pop(); const b = n && n.getBoundingClientRect(); return b ? [b.x + b.width / 2, b.y + b.height / 2] : null; }, re.source);
  const pressRuler = async () => { const at = await label(/Линейка/); h.expect(!!at, "the ruler says its length"); await p.mouse.click(...at); await win(); };
  const layers = async () => { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name: "Обвести по фото", exact: true }).click(); await tid("draw-plan-remove").waitFor({ timeout: 5000 }); };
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
  h.expect((await tid("plan-photo").count()) === 0 && (await tid("plan-scale-sheet").count()) === 0, "no «Выпрямить лист», no «Масштаб» on the way");
  h.expect((await p.getByTestId("draw-surface").count()) === 1, "one canvas, not a second one over the first");
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid);
  h.expect((await els()).length === 0, "no gutter of its own");
  await waitFor(async () => (await row())?.newDefaults?.run?.size === "6", "the size picked before is the measurement's");
  h.expect((await tid("draw-empty").count()) === 0, "nothing lies over the plan");
  h.expect((await tid("draw-hint").innerText()).trim() === "Проведите линию по тому, длину чего знаете", "the one thing to do is said");
  h.expect((await tid("draw-toolbar").count()) === 0 && (await tid("draw-plan-off").count()) === 1, "one button at the bottom");
  h.expect((await tid("draw-panel-empty").count()) === 0, "820/1280: no steps about tools that are not here yet");
  await h.shot("2-picture");
  await p.context().setOffline(false);

  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "after a reload the picture is there");
  h.expect((await els()).length === 0 && (await row())?.underlay?.scale === null, "after a reload: the measurement and its picture, no line, no scale");
  h.expect((await tid("draw-ask").count()) === 0, "after a reload nothing is asked anew");

  await tid("draw-plan-off").getByRole("button").click();
  await waitFor(async () => !(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 0, "«Убрать картинку»: gone");
  await tid("draw-plan-start").waitFor({ timeout: 5000 });
  await pressUndo(p, "Картинка убрана");
  await waitFor(async () => !!(await row())?.underlay && (await p.getByTestId("draw-plan").count()) === 1, "«Вернуть»: the picture is back");
  await sheetGone(p);
  await stands();

  // the ruler: drew, entered, «Готово»
  await trace([50, 90], [190, 90]);
  await win();
  h.expect((await tid("quick-length").innerText()).includes("Какая длина этой линии?"), "the line is asked its length");
  h.expect(await tid("quick-length-apply").getByRole("button").first().isDisabled(), "nothing typed: nothing to apply");
  h.expect((await tid("quick-length-bad").count()) === 0 && (await tid("quick-length-note").innerText()).trim() === "Нужен вид строго сверху. Проверьте длины на месте", "one note under the fields");
  h.expect((await tid("quick-length-apply").innerText()).trim() === "Готово" && (await tid("quick-length-cancel").innerText()).trim() === "Отмена", "«Готово» and «Отмена»");
  h.expect((await p.getByTestId("draw-ruler").count()) === 1, "the line is seen while the window is open");
  await stillWin();
  await h.shot("3-ask");
  await tid("quick-length-cancel").click();
  await winGone();
  await waitFor(async () => (await p.getByTestId("draw-ruler").count()) === 0 && (await els()).length === 0 && (await row())?.underlay?.scale === null, "«Отмена»: nothing is left");
  await stands();
  const before = await where(190, 200);
  await trace([50, 90], [190, 90]);
  await enter("60");
  await waitFor(async () => (await row())?.underlay?.scale?.lengthIn === 720, "the picture has its scale");
  await waitFor(async () => /Линейка 60′/.test(await labels()), "the ruler says its length");
  await stands();
  const after = await where(190, 200);
  h.expect(Math.hypot(after[0] - before[0], after[1] - before[1]) <= 2, `nothing moved on the screen: ${before} → ${after}`);
  h.expect((await els()).length === 0, "the ruler is no gutter, no downspout");
  h.expect((await tid("draw-estimate-make").count()) === 0 && (await tid("draw-toolbar").count()) === 1, "no estimate of a ruler; the tools are back");
  h.expect((await tid("draw-hint").innerText()).trim() === "Теперь обведите дом", "what is next is said");
  await h.shot("4-ruler");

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
  h.expect(((await labels()).match(/≈/g) || []).length === 2 && /Линейка 60′/.test(await labels()), "«≈» on both, the ruler keeps its own: " + (await labels()));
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
  await trace([50, 200], [50, 90]);
  await waitFor(async () => (await runs()).length === 3, "the left wall");
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs()).length === 4, "the wall under the ruler");
  h.expect(((await labels()).match(/≈/g) || []).length === 4 && /Линейка 60′/.test(await labels()), "all five lengths are said: " + (await labels()));
  await stands();
  await h.shot("8-whole-house");
  await pressRuler();
  h.expect((await tid("quick-length").innerText()).includes("Какая длина этой линии?") && (await tid("quick-length-ft").locator("input").inputValue()) === "60", "the label of the ruler opens the ruler, not the gutter under it");
  await tid("quick-length-cancel").click();
  await winGone();

  await openView(p);
  h.expect((await runs()).length === 4, "the review stands on the four walls");
  h.expect((await tid("view-by-photo").innerText()).trim() === "Длины по фото, примерно", "the review says it once, calmly");
  await h.shot("9-review");
};
