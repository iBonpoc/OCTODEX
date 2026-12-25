/**
 * e2e 3558 — «Чертёж по фото → Выпрямить лист» (#3557, 83-1б-2 B, DS §19а; spec 83 §5.1 п.2, §7 С1, С7, С8). Every view.
 * - «⋯ → Чертёж по фото»: on the web one source — no sheet, the file is chosen at once → the full-screen step «Выпрямить лист» (the sheet of the phone: camera + photos);
 * - four handles, each a touch zone of 44; a drag moves the handle by the finger's travel (no jump); the arrows move it too (web);
 * - corners out of order → «Далее» does not go on: the words and «Сбросить углы» beside them (rule 33), «Сбросить» puts the corners back;
 * - «Альбомный» (С7) and «Далее»: the photo is a file of the measurement and the measurement has its underlay (corners, paper, how it lies, no scale yet);
 *   «Слои → Чертёж» shows the plan group.
 * - a screenshot (9:19.5): «Скриншот» is chosen by itself — no handles, no paper, nothing stretched; the camera's 3:4 — «Фото листа»; the choice can be changed.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, savedOnce, enableGutters, sheetGone } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

const { planPng } = require("../planPng.cjs");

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

  // the web has one source (no camera): no sheet of one row — the menu item picks the photo at once (DS §19а)
  await tid("draw-who").getByRole("button").click();
  const item = p.getByRole("menuitem", { name: "Чертёж по фото", exact: true });
  await item.waitFor({ timeout: 4000 });
  // a screenshot first: straight already — no handles, no paper to choose, «Далее» stands; back — nothing is kept
  const [shotChooser] = await Promise.all([p.waitForEvent("filechooser"), item.click()]);
  await shotChooser.setFiles({ name: "shot.png", mimeType: "image/png", buffer: planPng(240, 520) });
  await tid("plan-photo").waitFor({ timeout: 10000 });
  h.expect((await tid("plan-kind-shot").getAttribute("aria-checked")) === "true", "a screenshot is offered as «Скриншот»");
  h.expect((await p.getByTestId("plan-corner-tl").count()) === 0 && (await p.getByTestId("plan-paper").count()) === 0 && (await p.getByTestId("plan-landscape").count()) === 0, "«Скриншот»: no handles, no paper");
  h.expect(await tid("plan-next").isVisible(), "«Скриншот»: «Далее» stands");
  await h.shot("screenshot");
  await p.goBack();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect(!(await row(mid))?.underlay, "left before «Далее»: no plan is kept");

  await tid("draw-who").getByRole("button").click();
  await item.waitFor({ timeout: 4000 });
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), item.click()]);
  h.expect((await p.getByTestId("draw-plan-source").count()) === 0, "С1: no sheet of one row on the web");
  await chooser.setFiles({ name: "plan.png", mimeType: "image/png", buffer: planPng(320, 240) });
  await tid("plan-straighten").waitFor({ timeout: 10000 });
  h.expect(/\/module\/gutters\/plan/.test(p.url()), "С1: «Выпрямить лист» is its own screen");
  await tid("plan-corner-tl").waitFor({ timeout: 8000 });
  // nothing of the menu is left over the step, and «Далее» is pinned to the bottom of the screen (phone)
  h.expect((await p.getByTestId("draw-who-done").count()) === 0 && (await p.getByRole("menuitem").locator("visible=true").count()) === 0, "С1: no menu or sheet left over the step");
  if (h.layout.width <= 390) {
    const nb = await tid("plan-next").boundingBox();
    const vh = await p.evaluate(() => innerHeight);
    h.expect(nb.y + nb.height > vh - 80, "С1: «Далее» is pinned to the bottom (" + Math.round(nb.y + nb.height) + " of " + vh + ")");
  }
  await h.shot("straighten");
  // the camera's proportion — «Фото листа»; the person can say otherwise and come back
  h.expect((await tid("plan-kind-sheet").getAttribute("aria-checked")) === "true", "a camera's 4:3 is offered as «Фото листа»");
  await tid("plan-kind-shot").click();
  await waitFor(async () => (await p.getByTestId("plan-corner-tl").count()) === 0, "«Скриншот»: the handles go");
  await tid("plan-kind-sheet").click();
  await tid("plan-corner-tl").waitFor({ timeout: 5000 });

  // four handles of a touch zone of 44; none is outside the photo's frame
  for (const k of ["tl", "tr", "br", "bl"]) {
    const c = await centre(`plan-corner-${k}`);
    h.expect(c.w >= 44 && c.h >= 44, `С1: the ${k} handle's touch zone is 44`);
  }
  // a drag moves the handle by the finger's travel from where it took it: no jump
  const before = await centre("plan-corner-tl");
  await p.mouse.move(before.x + 6, before.y + 5); // taken 6 px off the centre
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(before.x + 6 + (30 * i) / 8, before.y + 5 + (20 * i) / 8);
  await p.mouse.up();
  await waitFor(async () => { const c = await centre("plan-corner-tl"); return Math.abs(c.x - before.x - 30) <= 2 && Math.abs(c.y - before.y - 20) <= 2; }, "С1: the handle moved by (30, 20), not to the finger's centre");
  // the arrows (web): a step to the right
  await tid("plan-corner-tl").focus();
  const k0 = await centre("plan-corner-tl");
  await p.keyboard.press("ArrowRight");
  await waitFor(async () => (await centre("plan-corner-tl")).x > k0.x, "С1: an arrow moves the handle");

  // С8: the top-left corner dragged past the top-right one — the corners are out of order: no sheet, the way out beside the words
  const tr = await centre("plan-corner-tr");
  const tl = await centre("plan-corner-tl");
  await p.mouse.move(tl.x, tl.y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(tl.x + ((tr.x + 40 - tl.x) * i) / 10, tl.y + ((tr.y + 120 - tl.y) * i) / 10);
  await p.mouse.up();
  await tid("plan-next").click();
  await tid("plan-order-error").waitFor({ timeout: 5000 });
  h.expect(/Углы перепутаны/.test(await tid("plan-order-error").innerText()), "С8: the words say what is wrong");
  h.expect(/plan\/?\?|\/plan/.test(p.url()), "С8: no sheet — the step stays");
  await h.shot("order-error");
  await tid("plan-order-error").getByRole("button").click();
  await waitFor(async () => (await p.getByTestId("plan-order-error").count()) === 0, "С8: «Сбросить углы» — the error goes");
  await waitFor(async () => { const c = await centre("plan-corner-tl"); return Math.abs(c.x - before.x) <= 2 && Math.abs(c.y - before.y) <= 2; }, "С8: the corners are back where they began");

  // С7: «Альбомный», then «Далее»: the plan is set on the measurement
  await p.getByTestId("plan-landscape-seg-land").locator("visible=true").click();
  // two presses at once (a double tap): one photo, one underlay — never a second photo of the same plan (code-review of #4734)
  await p.evaluate(() => { const b = document.querySelector('[data-testid="plan-next"]'); b.click(); b.click(); });
  await waitFor(async () => !!(await row(mid))?.underlay, "С1: «Далее» — the measurement has its underlay");
  const u = (await row(mid)).underlay;
  h.expect(u.landscape === true && Array.isArray(u.corners) && u.corners.length === 4 && typeof u.paper === "string" && u.scale === null, "С7: corners, paper, «Альбомный», no scale yet");
  const f = ((await db())?.files ?? []).find((x) => x.id === u.photoId);
  h.expect(!!f && f.measurementId === mid, "С1: the photo is a file of the measurement");
  h.expect(((await db())?.files ?? []).filter((x) => x.measurementId === mid && x.kind === "photo").length === 1, "С1: a double press added one photo, not two");
  // the next step is «Масштаб» (spec 83 §5.1 п.3): its own screen; the plan stays without a scale until it is set (e2e 3559)
  await tid("plan-scale").waitFor({ timeout: 8000 });
  await h.go(`/module/gutters/draw?m=${mid}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-who").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Слои…", exact: true }).click();
  await tid("draw-plan-layers").waitFor({ timeout: 5000 });
  await h.shot("layers");
};
