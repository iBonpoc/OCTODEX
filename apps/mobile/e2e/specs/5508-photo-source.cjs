/**
 * e2e 5508 (#5473, DS А12) — a photo: the camera or the gallery.
 * A computer's or an iPhone's browser shows no sheet (it offers both itself); an Android phone's browser shows the phone's one.
 * - a computer: a press opens the picker at once — no `capture`, several files; a batch has one toast, its «Вернуть» takes all;
 * - one broken picture does not stop the rest; a gallery that gives nothing back — «Выбрать по одному»;
 * - an Android phone: two rows; «Снять фото» — the camera (`capture`, one file); «Выбрать из галереи» — several;
 * - a checklist item with 20 photos says it is full and opens nothing.
 * Finds things by testID; waits on what it checks.
 */
const { sheetGone, pressUndo } = require("../gutters.cjs");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmW2wAAAABJRU5ErkJggg==", "base64");
const file = (name) => ({ name, mimeType: "image/png", buffer: PNG });

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const thumbs = () => tid("client-files-loose").locator('[data-testid^="photo-thumb-"]').count();
  // the browser of an Android phone from here on (read at each press)
  const android = () => p.evaluate(() => Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile Safari/537.36" }));
  const loose = (n) => p.waitForFunction((n) => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === n, n, { timeout: 8000 });
  const attrs = (ch) => ch.element().evaluate((el) => ({ capture: el.getAttribute("capture"), multiple: el.multiple }));
  const chooser = async (press) => (await Promise.all([p.waitForEvent("filechooser"), press()]))[0];

  // the showcase shows the same sheet («Окна»); the picture of it is taken with nothing over it
  await h.go("/settings/design-system/windows");
  await android();
  await tid("showcase-photo-source").getByRole("button").click();
  await tid("photo-source").waitFor({ timeout: 5000 });
  // the slide-in is over: the last row has stood still for a few frames
  await p.waitForFunction(() => { const y = document.querySelector('[data-testid="photo-source-library"]').getBoundingClientRect().y; const w = (window.__y = window.__y?.y === y ? { y, n: window.__y.n + 1 } : { y, n: 0 }); return w.n >= 10; }, null, { timeout: 5000 });
  await h.shot("sheet");
  await tid("photo-source-camera").click();
  await sheetGone(p);

  // the web as it is: the picker at once
  await h.go("/client/files/c1");
  const web = await chooser(() => tid("client-files-add").click());
  const a = await attrs(web);
  h.expect(a.capture === null && a.multiple, "the web: no capture, several files");
  await web.setFiles([file("one.png"), file("two.png")]);
  await tid("client-files-loose").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 2, null, { timeout: 8000 });
  h.expect((await thumbs()) === 2, "two photos from one pick");
  // a batch — one toast for all of it, and its «Вернуть» takes the whole batch back
  await h.expectText(/Добавлено фото: 2/, "one toast says how many");
  h.expect((await p.getByText("Вернуть", { exact: true }).locator("visible=true").count()) === 1, "one «Вернуть» for the batch");
  await pressUndo(p);
  await tid("client-files-loose").waitFor({ state: "detached", timeout: 8000 });
  const again = await chooser(() => tid("client-files-add").click());
  await again.setFiles([file("one.png"), file("two.png")]);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 2, null, { timeout: 8000 });

  // the phone's sheet
  // one broken picture: the rest are added, the toast says what did not come
  const mix = await chooser(() => tid("client-files-add").click());
  await mix.setFiles([file("ok.png"), { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a picture") }, file("ok2.png")]);
  await h.expectText(/Добавлено фото: 2 из 3 · не прочиталось: 1/, "two of three, and what did not come");
  await loose(4);
  // the gallery hands over nothing (here: a file it cannot read at all) — said, with «Выбрать по одному»
  const none = await chooser(() => tid("client-files-add").click());
  await none.setFiles([file("ok.png"), { name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
  await tid("photo-failed").waitFor({ timeout: 5000 });
  const one = await chooser(() => tid("photo-failed-one").click());
  h.expect(!(await attrs(one)).multiple, "one by one");
  await one.setFiles([file("alone.png")]);
  await sheetGone(p);
  await loose(5);

  await android();
  await tid("client-files-add").click();
  await tid("photo-source").waitFor({ timeout: 5000 });
  h.expect(/Снять фото/.test(await tid("photo-source-camera").innerText()), "«Снять фото»");
  h.expect(/Выбрать из галереи/.test(await tid("photo-source-library").innerText()), "«Выбрать из галереи»");
  const cam = await chooser(() => tid("photo-source-camera").click());
  const c = await attrs(cam);
  h.expect(c.capture !== null && !c.multiple, "«Снять фото»: the camera, one shot");
  await cam.setFiles([file("shot.png")]);
  await sheetGone(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 6, null, { timeout: 8000 });

  await tid("client-files-add").click();
  await tid("photo-source").waitFor({ timeout: 5000 });
  const lib = await chooser(() => tid("photo-source-library").click());
  const l = await attrs(lib);
  h.expect(l.capture === null && l.multiple, "«Выбрать из галереи»: several, no capture");
  await lib.setFiles([file("three.png"), file("four.png")]);
  await sheetGone(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 8, null, { timeout: 8000 });
  h.expect((await thumbs()) === 8, "every picked photo is added");

  // a checklist item with 20 photos: said at once, nothing opens
  const visit = await p.evaluate(() => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    const v = s.db.visits.find((x) => x.jobId && x.step === "scheduled");
    const ids = Array.from({ length: 20 }, (_, i) => `e5508-${i}`);
    Object.assign(v, { step: "working", techId: s.db.me, assigneeIds: [s.db.me], photos: ids.map((id) => ({ id, kind: "during" })), checklist: [{ id: "e5508-item", label: "Photo of the area", done: true, kind: "photo", photoIds: ids }] });
    localStorage.setItem(k, JSON.stringify(s));
    localStorage.setItem("octo.role.v1", JSON.stringify("tech"));
    return v.id;
  });
  await h.go(`/visit/${visit}`);
  const add = tid("chk-item-e5508-item").getByRole("button", { name: "Добавить фото" });
  await add.scrollIntoViewIfNeeded();
  let opened = 0;
  p.on("filechooser", () => opened++);
  await add.click();
  await h.expectText(/В пункте уже 20 фото — это предел/, "the limit is said");
  h.expect(opened === 0, "no picker on a full item");
};
