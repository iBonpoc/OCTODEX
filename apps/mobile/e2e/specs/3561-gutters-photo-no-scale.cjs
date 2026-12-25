/**
 * e2e 3561 — a picture on the canvas with no scale yet: the ways round the straight one (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»). Every view.
 * - two walls traced, no length: the list says «Длина не задана», the word stays after «Убрать план» (nothing passes for a length) and «Вернуть»;
 * - «Изменить углы и масштаб» stays, by itself: its two points and 60′ → the lines traced before keep their place on the picture and have their feet;
 * - the length of the first side taken back by «Вернуть» → «длина?» again on both, no estimate; entered again — as it should be; «Назад» keeps the scale;
 * - the first side deleted and traced anew before any length → asked again.
 */
const { enableGutters, pressUndo, sheetGone, canvasAt, setPick } = require("../gutters.cjs");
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
  const where = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, box = el.parentElement.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44;
    return [box.x + (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w, box.y + (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w];
  }, [(x / 240) * 1000, (y / 520) * 1000]);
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
  const labels = () => p.getByTestId("draw-surface").evaluate((el) => el.textContent || "");
  const stands = async () => { let was = null; await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === was; was = w; return ok; }, "the view stands"); };
  const later = async () => { await tid("quick-length").waitFor({ timeout: 8000 }); await tid("quick-length-cancel").click(); await tid("quick-length").waitFor({ state: "detached", timeout: 5000 }); };
  const layers = async () => { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name: "Чертёж по фото", exact: true }).click(); await tid("draw-plan-remove").waitFor({ timeout: 5000 }); };
  const enter = async (ft) => { await tid("quick-length").waitFor({ timeout: 8000 }); await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await tid("quick-length").waitFor({ state: "detached", timeout: 5000 }); };
  const RATIO = 110 / 140;
  const begin = async () => {
    await h.go("/module/gutters/draw");
    await newCanvas();
    await pickShot();
    await stands();
    await trace([50, 90], [190, 90]);
    await later();
    await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement");
    return new URL(p.url()).searchParams.get("m");
  };
  const mine = async (mid) => (await runs()).filter((e) => e.measurementId === mid);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  const one = await begin();
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await mine(one)).length === 2, "two walls");
  await layers();
  await tid("draw-plan-remove").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 0, "the plan is off");
  await waitFor(async () => (await labels()).includes("длина?") && !/\d′/.test(await labels()), "no plan — still no length");
  await pressUndo(p, "План убран");
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the plan is back");
  await sheetGone(p);

  // the length by «Изменить углы и масштаб»
  await layers();
  await tid("draw-plan-edit").getByRole("button").first().click();
  await tid("plan-next").waitFor({ timeout: 8000 });
  await tid("plan-next").click();
  await tid("plan-point-0").waitFor({ timeout: 8000 });
  const sb = await tid("plan-scale-sheet").boundingBox();
  for (const [i, x, y] of [[0, 50, 90], [1, 190, 90]]) {
    const b = await tid(`plan-point-${i}`).boundingBox(), c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const to = { x: sb.x + 22 + (x / 240) * (sb.width - 44), y: sb.y + 22 + (y / 520) * (sb.height - 44) };
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    for (let k = 1; k <= 10; k++) await p.mouse.move(c.x + ((to.x - c.x) * k) / 10, c.y + ((to.y - c.y) * k) / 10);
    await p.mouse.up();
    await waitFor(async () => { const n = await tid(`plan-point-${i}`).boundingBox(); return Math.abs(n.x + n.width / 2 - to.x) <= 2 && Math.abs(n.y + n.height / 2 - to.y) <= 2; }, `point ${i} is put`);
  }
  await tid("plan-scale-next").click();
  await enter("60");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => { const r = await mine(one); return r.length === 2 && !r.some((e) => e.geom.noScale) && Math.abs(len(r[0]) - 720) <= 25 && Math.abs(len(r[1]) - 720 * RATIO) <= 25; }, "the lines have their feet by the two points: " + (await mine(one)).map(len));
  await stands();
  const s = await where(50, 90), e = await where(190, 90);
  const at = await p.getByTestId("draw-surface").evaluate((el) => (el.textContent || "").includes("длина?"));
  h.expect(!at && Math.abs(s[1] - e[1]) <= 1, "the word is gone");
  await h.shot("1-two-points");

  // the length of a side, taken back
  const two = await begin();
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await mine(two)).length === 2, "two walls again");
  await tid("draw-side-ask").click();
  await enter("47");
  await waitFor(async () => len((await mine(two))[1]) === 564, "asked from below: the picked side is exactly 47′");
  await pressUndo(p, "Длина стороны");
  await waitFor(async () => (await mine(two)).every((x) => x.geom.noScale === true) && (await labels()).includes("длина?"), "«Вернуть»: no length again");
  h.expect((await tid("draw-estimate-make").count()) === 0, "no estimate again");
  await sheetGone(p);
  await h.go("/module/gutters/list");
  await tid(`measurement-${two}`).waitFor({ timeout: 8000 });
  h.expect((await tid(`measurement-${two}`).innerText()).includes("Длина не задана"), "the list says there is no length");
  await h.shot("2-list");

  // the first side deleted before any length: the new first one is asked
  const three = await begin();
  await tid("draw-delete").click();
  await waitFor(async () => (await mine(three)).length === 0, "the side is deleted");
  await stands();
  await trace([50, 90], [190, 90]);
  await enter("60");
  await waitFor(async () => { const r = await mine(three); return r.length === 1 && len(r[0]) === 720; }, "asked again: 60′");
};
