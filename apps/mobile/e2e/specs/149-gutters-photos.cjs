/**
 * e2e 149 — фото к замеру и элементу (docs/specs/33-gutters-screens.md П21.10 M5d). Every view.
 * - the module off: the canvas offers no photos (founder О2: nothing is saved);
 * - the trial on: a drawn run, once saved → its attributes have «Фото для бригады» (#1989): a photo goes to DB.files with the
 *   measurement and the run; the measurement's own photos (390: «Фото» in the top bar → a sheet; 820/1280: the side
 *   panel when nothing is picked) — with the measurement, without an element;
 * - removing a photo → «Отменить» brings it back; a reload keeps both;
 * - past the trial (founder О2: a draft opens for reading): both photos are shown, no «Добавить фото», no «Удалить».
 * - web: a photo picked before a reload (a dead blob:) is never loaded (CI 08.11); #1523: it is shown again from IndexedDB at a new address.
 * Finds things by testID; waits on what it checks.
 */
const { openProps, skipLength, winSave, enableGutters, pickTool } = require("../gutters.cjs");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// #3615: this spec starts with the module NOT switched on (its «not saved» / «not connected» words), then switches it on
exports.moduleDemo = "off";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  // #3557: a long client's name takes the camera's place in a phone's header — then the photos are a row of «⋯»
  const inMenu = async () => (await tid("draw-photos-open").count()) === 0;
  const openPhotos = async () => {
    if (!(await inMenu())) return tid("draw-photos-open").getByRole("button").click();
    await tid("draw-who").getByRole("button").click();
    await tid("draw-who-photos").click();
  };
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
    await p.waitForTimeout(200);
  };
  const db = () => h.db();
  const photos = async () => ((await db())?.files ?? []).filter((f) => f.kind === "photo" && f.measurementId);
  const gutters = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  /** «Добавить фото» inside a block → the file picker of the browser */
  const addIn = async (block) => {
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), tid(block).getByRole("button", { name: "Добавить фото" }).click()]);
    await chooser.setFiles({ name: "house.png", mimeType: "image/png", buffer: PNG });
  };
  const drawRun = async () => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * 0.42;
    await stroke([b.x + b.width * 0.1, y], [b.x + b.width * 0.5, y]);
  };

  // the module off: no photos on the canvas
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun();
  await tid("draw-not-saved").waitFor({ timeout: 5000 });
  if (!wide) await openProps(p);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  await p.waitForTimeout(1300);
  h.expect((await tid("attr-photos").count()) === 0 && (await tid("draw-photos-open").count()) === 0 && (await tid("draw-photos").count()) === 0,
    "the module off: no photos offered");

  // the trial on, a run saved
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun();
  await waitFor(async () => (await gutters()).elements.length === 1, "the run is saved");
  const { measurements: [m], elements: [run] } = await gutters();

  // the run's photo
  if (!wide) await openProps(p);
  await tid("attr-photos").waitFor({ timeout: 5000 });
  await addIn("attr-photos");
  await waitFor(async () => (await photos()).some((f) => f.measurementId === m.id && f.elementId === run.id), "a photo of the run: measurement and element");
  await waitFor(async () => /Фото для бригады · 1/.test(await tid("attr-photos").innerText()), "the run shows 1 photo");
  await h.shot("element");

  // the measurement's photo
  await winSave(p); // the window's own «Сохранить» (DS §7.3, #2412 PR3): its edits kept
  if (!wide) await openPhotos();
  await tid("draw-photos").waitFor({ timeout: 5000 });
  await addIn("draw-photos");
  await waitFor(async () => (await photos()).some((f) => f.measurementId === m.id && !f.elementId), "a photo of the measurement: no element");
  await waitFor(async () => /Фото замера · 1/.test(await tid("draw-photos").innerText()), "the measurement shows 1 photo");
  await h.shot("measurement");

  // remove → «Отменить»
  const ownId = (await photos()).find((f) => !f.elementId).id;
  await tid("draw-photos").locator('[data-testid^="photo-thumb-"]').first().click();
  await p.getByRole("button", { name: "Удалить фото" }).click();
  await waitFor(async () => !(await photos()).some((f) => f.id === ownId), "removed");
  await p.waitForTimeout(400); // the toast ignores a press in its first 300 ms
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').last().click();
  await waitFor(async () => (await photos()).some((f) => f.id === ownId), "«Отменить» brings it back");

  // a reload keeps both. On the web a picked photo is a blob: of this page — dead after a reload: the screen must not
  // try to load it (an empty preview and «ERR_FILE_NOT_FOUND», CI 08.11 #378/#380). Every image the page asks for is
  // recorded, so the check never depends on whether the browser got round to logging the failure.
  await p.addInitScript(() => {
    const seen = (window.__imgSrc = []);
    const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    Object.defineProperty(HTMLImageElement.prototype, "src", { ...d, set(v) { seen.push(String(v)); d.set.call(this, v); } });
  });
  await p.waitForTimeout(1300);
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => (await photos()).filter((f) => f.measurementId === m.id).length === 2, "after a reload: both photos");
  // #4792 (founder 19.12: «кнопки на чертеже сверху овальные»): the camera is the shared IconButton — a square of its role, not a pill — and the
  // photos' count is its round corner count (the number, neutral)
  if (!wide && !(await inMenu())) {
    await tid("draw-photos-btn-badge").waitFor({ timeout: 5000 });
    h.expect(/^\d+$/.test((await tid("draw-photos-btn-badge").innerText()).trim()), "the camera wears the photos' count on its corner");
    const r = await tid("draw-photos-btn").evaluate((e) => { const b = e.getBoundingClientRect(); return { radius: parseFloat(getComputedStyle(e.firstElementChild || e).borderTopLeftRadius), h: b.height }; });
    h.expect(r.radius < r.h / 2 - 1, `the camera is a square with a rounded corner, not a pill (radius ${r.radius} of ${r.h})`);
    await h.shot("camera-with-photos");
  }
  if (!wide) await openPhotos();
  await waitFor(async () => (await tid("draw-photos").count()) === 1 && /Фото замера · 1/.test(await tid("draw-photos").innerText()), "after a reload: the measurement shows its photo");
  await p.waitForTimeout(500);
  const deadUris = (await photos()).map((f) => f.uri).filter((u) => u && u.startsWith("blob:"));
  h.expect((await p.evaluate((dead) => (window.__imgSrc || []).filter((u) => dead.includes(u)).length, deadUris)) === 0, "after a reload: no dead blob: of the last page is loaded");
  // #1523: the measurement's photo is shown again — read from IndexedDB at a new address of this page
  await waitFor(async () => (await tid("draw-photos").locator('img[src^="blob:"]').count()) > 0, "after a reload: the photo is shown again (#1523)");

  // past the trial: the photos are shown, read only (M5e)
  await p.waitForTimeout(600); // the phone's copy is written with a pause: let it land before editing it
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.company.modules.gutters.trialEndsAt = new Date(Date.now() - 86_400_000).toISOString();
    raw.db.company.modules.gutters.unlimited = false; // #2410: a row with a term (the demo has none of its own)
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await h.go(`/module/gutters/draw?m=${m.id}`);
  await tid("draw-not-saved").waitFor({ timeout: 8000 });
  if (!wide) await openPhotos();
  await tid("draw-photos").waitFor({ timeout: 5000 });
  h.expect(/Фото замера · 1/.test(await tid("draw-photos").innerText()), "past the trial: the measurement's photo is shown");
  h.expect((await tid("draw-photos").getByRole("button", { name: "Добавить фото" }).count()) === 0, "…and nothing can be added");
  await tid("draw-photos").locator('[data-testid^="photo-thumb-"]').first().click();
  await p.waitForTimeout(400);
  h.expect((await p.getByRole("button", { name: "Удалить фото" }).count()) === 0, "…nor removed");
  await h.shot("read-only");
};
