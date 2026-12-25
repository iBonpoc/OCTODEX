/**
 * e2e 3559 — «Слои → Чертёж → Изменить углы и масштаб» → «Масштаб» (#3557, 83-1б-2 C, DS §19а; spec 83 §5.1 п.3, §7 С2, С6). Every view.
 * - a plan with no scale (put into the phone's data with its photo): «Слои → Чертёж» has «Изменить углы и масштаб ›» → «Выпрямить лист» of the plan
 *   as kept (no new photo) → «Далее» → «Масштаб»: the two handles (a touch zone of 44), the hint;
 * - the second point dragged onto the first: «Ввести длину» does not go on — the words and «Раздвинуть точки» beside them (rule 33), the way out works;
 * - «Ввести длину» → the window of the length → 20′ → «Применить»: the plan has its scale (`calibrate`'s number, the length the person's),
 *   the canvas is back with the plan under it.
 * - a screenshot's plan (240×520, taller than any paper) opens as «Скриншот», «Масштаб» shows the whole of it, a point stands on the house above the
 *   3:4 rectangle, and a wall's length on the paper is its length in the picture — the same scale both ways.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, savedOnce, enableGutters } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
const PLAN = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const { planDataUri } = require("../planPng.cjs");
const PNG = planDataUri(240, 320);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const row = async (mid) => ((await db())?.moduleData?.gutters?.measurements ?? []).find((m) => m.id === mid);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const centre = async (id) => { const b = await tid(id).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };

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
  await waitFor(async () => !!(await row(mid)), "the measurement is in the phone's copy");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mrow = raw.db.moduleData.gutters.measurements.find((x) => x.id === mid);
  mrow.underlay = { photoId: PLAN, corners: [[0.035, 0.025], [0.965, 0.025], [0.965, 0.975], [0.035, 0.975]], paper: "letter", landscape: false, scale: null };
  raw.db.files = [...(raw.db.files ?? []), { id: PLAN, kind: "photo", measurementId: mid, uri: PNG, at: new Date().toISOString() }];
  await h.seed(KEY, raw);
  await h.go(`/module/gutters/draw?m=${mid}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // «Слои → Чертёж → Изменить углы и масштаб ›» — the plan's own corners, no new photo
  await tid("draw-who").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Слои…", exact: true }).click();
  await tid("draw-plan-edit").waitFor({ timeout: 5000 });
  await h.shot("layers");
  await tid("draw-plan-edit").click();
  await tid("plan-straighten").waitFor({ timeout: 8000 });
  await tid("plan-corner-tl").waitFor({ timeout: 8000 });
  await tid("plan-next").click();
  await tid("plan-scale").waitFor({ timeout: 8000 });
  h.expect(/\/module\/gutters\/scale/.test(p.url()), "С2: «Масштаб» is its own screen");
  h.expect(((await db())?.files ?? []).filter((f) => f.measurementId === mid && f.kind === "photo").length === 1, "С2: no new photo — the plan's own");
  await tid("plan-point-0").waitFor({ timeout: 8000 });
  for (const i of [0, 1]) {
    const c = await centre(`plan-point-${i}`);
    h.expect(c.w >= 44 && c.h >= 44, `С2: point ${i}'s touch zone is 44`);
  }
  await h.shot("scale");

  // two points on one spot: no scale, the way out beside the words
  const p0 = await centre("plan-point-0");
  const p1 = await centre("plan-point-1");
  await p.mouse.move(p1.x, p1.y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(p1.x + ((p0.x + 3 - p1.x) * i) / 10, p1.y + ((p0.y - p1.y) * i) / 10);
  await p.mouse.up();
  await tid("plan-scale-next").click();
  await tid("plan-close-error").waitFor({ timeout: 5000 });
  h.expect(/слишком близко/.test(await tid("plan-close-error").innerText()), "С2: the words say what is wrong");
  h.expect((await p.getByTestId("quick-length").count()) === 0, "С2: no window of the length over a wrong scale");
  await h.shot("close-error");
  await tid("plan-close-error").getByRole("button").click();
  await waitFor(async () => (await p.getByTestId("plan-close-error").count()) === 0, "С2: «Раздвинуть точки» — the error goes");
  await waitFor(async () => { const a = await centre("plan-point-0"); const z = await centre("plan-point-1"); return Math.hypot(a.x - z.x, a.y - z.y) > 40; }, "С2: the points are apart again");

  // the length: 20′ → the plan has its scale
  await tid("plan-scale-next").click();
  await tid("quick-length").waitFor({ timeout: 5000 });
  await tid("quick-length-ft").locator("input").fill("20");
  await h.shot("length");
  await tid("quick-length-apply").click();
  await waitFor(async () => !!(await row(mid))?.underlay?.scale, "С2: the plan has its scale");
  const sc = (await row(mid)).underlay.scale;
  h.expect(sc.lengthIn === 240 && Array.isArray(sc.a) && Array.isArray(sc.b), "С2: the length is the person's (20′), the points are the sheet's");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "С2: the plan is under the drawing");

  // a screenshot: its 3:4 rectangle is 240×320 in the middle (y 100–420), the house's top (y 90) is above it
  const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const m2 = raw2.db.moduleData.gutters.measurements.find((x) => x.id === mid);
  m2.underlay = { photoId: PLAN, corners: [[0, 100 / 520], [1, 100 / 520], [1, 420 / 520], [0, 420 / 520]], paper: "archC", landscape: false, scale: null };
  raw2.db.files = raw2.db.files.map((f) => (f.id === PLAN ? { ...f, uri: planDataUri(240, 520) } : f));
  await h.seed(KEY, raw2);
  await h.go(`/module/gutters/plan?m=${mid}`);
  await tid("plan-photo").waitFor({ timeout: 8000 });
  h.expect((await tid("plan-kind-shot").getAttribute("aria-checked")) === "true" && (await p.getByTestId("plan-corner-tl").count()) === 0, "a screenshot's plan opens as «Скриншот»");
  await tid("plan-next").click();
  await tid("plan-point-0").waitFor({ timeout: 8000 });
  const sb = await tid("plan-scale-sheet").boundingBox();
  const sw = sb.width - 44, sh = sb.height - 44; // the margin of half a touch zone each side
  h.expect(Math.abs(sw / sh / (240 / 520) - 1) < 0.02, "«Масштаб» shows the whole screenshot in its own proportion");
  const put = async (i, x, y) => {
    const c = await centre(`plan-point-${i}`);
    const to = { x: sb.x + 22 + (x / 240) * sw, y: sb.y + 22 + (y / 520) * sh };
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    for (let k = 1; k <= 10; k++) await p.mouse.move(c.x + ((to.x - c.x) * k) / 10, c.y + ((to.y - c.y) * k) / 10);
    await p.mouse.up();
    await waitFor(async () => { const n = await centre(`plan-point-${i}`); return Math.abs(n.x - to.x) <= 2 && Math.abs(n.y - to.y) <= 2; }, `point ${i} stands at (${x}, ${y}) of the screenshot`);
  };
  await put(0, 50, 90);
  await put(1, 50, 200);
  await h.shot("screenshot-scale");
  await tid("plan-scale-next").click();
  await tid("quick-length").waitFor({ timeout: 5000 });
  await tid("quick-length-ft").locator("input").fill("11");
  await tid("quick-length-apply").click();
  await waitFor(async () => !!(await row(mid))?.underlay?.scale, "the screenshot has its scale");
  const s2 = (await row(mid)).underlay.scale;
  h.expect(s2.a[1] < 0, "a point above the 3:4 rectangle is kept");
  h.expect(Math.abs((s2.b[1] - s2.a[1]) / (110 * (18 / 240)) - 1) < 0.03, "down the picture — the same inches of paper per pixel as across: " + (s2.b[1] - s2.a[1]));
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the screenshot is under the drawing");
  await h.shot("screenshot-canvas");
};
