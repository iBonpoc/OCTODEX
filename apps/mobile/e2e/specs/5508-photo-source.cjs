/**
 * e2e 5508 (#5473, DS А12) — a photo: the camera or the gallery.
 * The web itself shows no sheet (the browser offers both); `__e2ePhotoSource` shows the phone's sheet in the web build.
 * - the web: a press on the tile opens the picker at once — no `capture`, several files;
 * - several files at once: each becomes a photo; one broken does not stop the rest;
 * - the phone's sheet: two rows; «Снять фото» — the camera (`capture`, one file); «Выбрать из галереи» — several.
 * Finds things by testID; waits on what it checks.
 */
const { sheetGone } = require("../gutters.cjs");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmW2wAAAABJRU5ErkJggg==", "base64");
const file = (name) => ({ name, mimeType: "image/png", buffer: PNG });

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const thumbs = () => tid("client-files-loose").locator('[data-testid^="photo-thumb-"]').count();
  const attrs = (ch) => ch.element().evaluate((el) => ({ capture: el.getAttribute("capture"), multiple: el.multiple }));
  const chooser = async (press) => (await Promise.all([p.waitForEvent("filechooser"), press()]))[0];

  // the showcase shows the same sheet («Окна»); the picture of it is taken with nothing over it
  await h.go("/settings/design-system/windows");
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

  // the phone's sheet
  await p.evaluate(() => (globalThis.__e2ePhotoSource = "phone"));
  await tid("client-files-add").click();
  await tid("photo-source").waitFor({ timeout: 5000 });
  h.expect(/Снять фото/.test(await tid("photo-source-camera").innerText()), "«Снять фото»");
  h.expect(/Выбрать из галереи/.test(await tid("photo-source-library").innerText()), "«Выбрать из галереи»");
  const cam = await chooser(() => tid("photo-source-camera").click());
  const c = await attrs(cam);
  h.expect(c.capture !== null && !c.multiple, "«Снять фото»: the camera, one shot");
  await cam.setFiles([file("shot.png")]);
  await sheetGone(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 3, null, { timeout: 8000 });

  await tid("client-files-add").click();
  await tid("photo-source").waitFor({ timeout: 5000 });
  const lib = await chooser(() => tid("photo-source-library").click());
  const l = await attrs(lib);
  h.expect(l.capture === null && l.multiple, "«Выбрать из галереи»: several, no capture");
  await lib.setFiles([file("three.png"), file("four.png")]);
  await sheetGone(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="client-files-loose"] [data-testid^="photo-thumb-"]').length === 5, null, { timeout: 8000 });
  h.expect((await thumbs()) === 5, "every picked photo is added");
};
