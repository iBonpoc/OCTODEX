/**
 * e2e 3561 — the ruler of a picture: the ways round the straight one (#3557, founder 25.12; DS §19а «Снимок сразу на холсте»). Every view.
 * - a wall's length entered by hand changes that wall alone and stays when the ruler is corrected; the corner still meets;
 * - ready lines first, the picture after: the same ruler, the lines stay exactly as they are; «⋯» has no «Изменить углы и масштаб»;
 * - «Другое фото»: the new picture asks its ruler at once, no screens between, the lines stay; «Вернуть» → the picture before and its ruler;
 * - a phone with its keyboard up: the line asked about is in sight between the window and the keyboard.
 */
const { enableGutters, pressUndo, sheetGone, canvasAt, setPick, skipLength } = require("../gutters.cjs");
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
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const named = async () => { await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the address names the measurement"); return new URL(p.url()).searchParams.get("m"); };
  const row = async (mid) => (await g()).measurements.find((m) => m.id === mid);
  const open = async () => { await h.go("/module/gutters/draw"); await newCanvas(); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // a wall by hand
  await open();
  await pickShot();
  await stands();
  await trace([60, 440], [180, 440]);
  await enter("51");
  const one = await named();
  await stands();
  await trace([50, 90], [190, 90]);
  await waitFor(async () => (await runs(one)).length === 1, "the top wall");
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs(one)).length === 2, "the right wall");
  const top = async () => (await runs(one))[0], right = async () => (await runs(one))[1];
  const was = len(await top());
  const n = await label(/≈.*4\d′/); // ≈ 46′
  await p.mouse.click(...n);
  const field = async () => { if (h.layout.width === 390) { await win(); await tid("quick-length-in").locator("input").fill("0"); return enter("50"); } const f = tid("attr-length-ft").locator("input"); await f.waitFor({ timeout: 8000 }); await f.fill("50"); await tid("attr-length-in").locator("input").fill("0"); };
  await field();
  await waitFor(async () => (await right()).geom.lengthIn === 600, "the right wall is 50′ by hand");
  h.expect(len(await top()) === was, "the other wall is as it was");
  await waitFor(async () => ((await labels()).match(/≈/g) || []).length === 1, "«≈» on the other only: " + (await labels()));
  if (h.layout.width !== 390) await tid("attrs-close").click().catch(() => {});
  await sheetGone(p);
  await stands();
  await pressRuler();
  await enter("102");
  await waitFor(async () => near(len(await top()), was * 2, 2), "the ruler twice longer: the top wall follows");
  const [a, b] = [await top(), await right()];
  h.expect(b.geom.lengthIn === 600, "the wall by hand keeps its length");
  h.expect(a.geom.b.join() === b.geom.a.join(), "the corner meets");
  await sheetGone(p);

  // ready lines, then the picture
  await open();
  const box = await p.getByTestId("draw-surface").boundingBox();
  const Y = box.y + box.height * 0.42;
  await stroke([box.x + box.width * 0.15, Y], [box.x + box.width * 0.5, Y]);
  await skipLength(p);
  await waitFor(async () => (await runs()).length === 3, "a line with no picture");
  const two = await named();
  const line = JSON.stringify((await runs(two)).map((e) => e.geom));
  await tid("draw-who").getByRole("button").click();
  const [c1] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("menuitem", { name: "Обвести по фото", exact: true }).click()]);
  await c1.setFiles(SHOT);
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is under the line at once");
  h.expect((await tid("plan-photo").count()) === 0 && (await tid("draw-plan-off").count()) === 1, "no step between: the same ruler is asked");
  await stands();
  await h.shot("1-under-lines");
  await trace([60, 440], [180, 440]);
  await enter("40");
  await waitFor(async () => (await row(two))?.underlay?.scale?.lengthIn === 480, "its ruler");
  await stands();
  const corners = [await where(0, 0), await where(240, 520)], box2 = await p.getByTestId("draw-surface").boundingBox();
  h.expect(corners.every(([x, y]) => x >= box2.x && x <= box2.x + box2.width && y >= box2.y && y <= box2.y + box2.height), "the picture is whole on the screen: " + corners);
  h.expect(JSON.stringify((await runs(two)).map((e) => e.geom)) === line, "the line is exactly as it was");
  await waitFor(async () => /Линейка 40′/.test(await labels()), "the ruler says its length");
  await h.shot("2-lines-ruler");
  await layers();
  h.expect((await tid("draw-plan-edit").count()) === 0, "no «Изменить углы и масштаб» here: the ruler is pressed");
  await h.shot("3-layers");

  // «Другое фото»
  const id0 = (await row(two)).underlay.photoId;
  const [c2] = await Promise.all([p.waitForEvent("filechooser"), tid("draw-plan-other").click()]);
  await c2.setFiles({ ...SHOT, name: "other.png" });
  await waitFor(async () => { const u = (await row(two))?.underlay; return !!u && u.photoId !== id0 && u.scale === null; }, "the new picture, its ruler to be drawn");
  h.expect(JSON.stringify((await runs(two)).map((e) => e.geom)) === line, "the line stays");
  await pressUndo(p, "Фото заменено");
  await waitFor(async () => (await row(two))?.underlay?.photoId === id0 && /Линейка 40′/.test(await labels()), "«Вернуть»: the picture before and its ruler");
  await sheetGone(p);

  // the line asked about is in sight, with the keyboard up too (a phone's browser: the visual viewport is less than the window)
  if (h.layout.width === 390) {
    await open();
    await pickShot();
    await stands();
    await trace([60, 440], [180, 440]); // low on the picture
    await win();
    const seen = async () => p.getByTestId("draw-ruler").evaluate((el) => { const r = el.querySelector("path").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
    const inSight = async (floor) => { const l = await seen(), w = await tid("quick-length").boundingBox(); return !!w && l.top >= w.y + w.height && l.bottom <= floor && l.left >= 0 && l.right <= 390; };
    await waitFor(() => inSight(844), "the line is under the window, whole: " + JSON.stringify([await seen(), await tid("quick-length").boundingBox()]));
    await h.shot("4-in-sight");
    await p.evaluate(() => {
      const vv = window.visualViewport;
      Object.defineProperty(vv, "height", { configurable: true, get: () => window.innerHeight - 336 });
      vv.dispatchEvent(new Event("resize"));
    });
    await waitFor(() => inSight(844 - 336), "over the keyboard too: " + JSON.stringify([await seen(), await tid("quick-length").boundingBox()]));
    await h.shot("5-in-sight-keyboard");
  }
};
