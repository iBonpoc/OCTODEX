const { visitStep, visitCameraAdd } = require("../visitScreen.cjs");
/**
 * e2e 186 — фото выезда на вебе после перезагрузки («Лиды и клиенты» №13, долг 4; как в модуле, e2e 149 / #384).
 * The web file picker gives a `blob:` of the open page; after a reload it is dead. #1523 (G-photo-path Ф-4, Э5): its file is
 * kept in IndexedDB, so after a reload the photo is shown again — at a new address of this page, never the dead one (no
 * empty preview, no ERR_FILE_NOT_FOUND); the data still holds the old address (the ops' format does not change).
 * Every view. Waits on what it checks.
 */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

exports.run = async (h) => {
  const p = h.page;
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  await h.go("/today");
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  const db = await h.db();
  const v0 = db.visits.find((v) => v.techId === db.me && v.step === "scheduled" && !v.photos.length);
  h.expect(!!v0, "a visit of mine without photos");
  await h.go(`/visit/${v0.id}`);
  // v2: the visit's main step is a button of the work card, by its testID
  await visitStep(p, "en-route");
  await visitStep(p, "on-site"); // the photos are on the work step
  const add = p.getByRole("button", { name: "Добавить фото" }).locator("visible=true").first();
  await add.waitFor({ timeout: 8000 });
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), add.click()]);
  await chooser.setFiles({ name: "before.png", mimeType: "image/png", buffer: PNG });
  const photo = async () => (await h.db()).visits.find((v) => v.id === v0.id)?.photos?.[0];
  await waitFor(async () => (await photo())?.uri?.startsWith("blob:"), "the photo is saved with this page's blob:");
  // this page's photo loads
  await waitFor(async () => (await p.locator('img[src^="blob:"]').count()) > 0, "this page's photo is shown");
  // «Создать» → «Фото» picks one too: it is this page's as well and is shown at once (Fab registers it)
  // v2: «＋» of the header → «Фото» opens the step's photos in a sheet
  const [ch2] = await visitCameraAdd(p);
  await ch2.setFiles({ name: "before2.png", mimeType: "image/png", buffer: PNG });
  await waitFor(async () => ((await h.db()).visits.find((v) => v.id === v0.id)?.photos?.length ?? 0) === 2, "the «＋» photo is saved");
  await waitFor(async () => (await p.locator('img[src^="blob:"]').count()) >= 2, "the «＋» photo is shown at once");

  // record every image the page asks for, then reload
  await p.addInitScript(() => {
    const seen = (window.__imgSrc = []);
    const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    Object.defineProperty(HTMLImageElement.prototype, "src", { ...d, set(v) { seen.push(String(v)); d.set.call(this, v); } });
  });
  await p.reload();
  const tile = p.locator('[data-testid^="photo-thumb-"]').locator("visible=true").first();
  await tile.waitFor({ timeout: 8000 });
  const kept = await photo();
  h.expect(!!kept && kept.uri.startsWith("blob:"), "after a reload: the photo is still in the data, at its old address");
  // #1523: the tile shows the picture again, read from IndexedDB at a new address of this page, and it really loads
  await waitFor(async () => (await tile.locator("img").count()) > 0, "after a reload: the tile shows the photo (#1523)");
  await waitFor(
    async () => tile.locator("img").first().evaluate((i) => i.complete && i.naturalWidth > 0),
    "after a reload: the photo is loaded, not an empty preview",
  );
  const src = await tile.locator("img").first().getAttribute("src");
  h.expect(!!src && src.startsWith("blob:") && src !== kept.uri, `after a reload: a new address of this page (${src})`);
  h.expect((await p.evaluate((dead) => (window.__imgSrc || []).filter((u) => u === dead).length, kept.uri)) === 0, "after a reload: the dead blob: is never loaded");
  await h.shot("after-reload");
  // the viewer too: the picture; deleting still works
  await tile.click();
  await waitFor(async () => (await h.sheet().locator('img[src^="blob:"]').count()) > 0, "the viewer shows the photo");
  await h.sheet().getByRole("button", { name: "Удалить фото" }).click();
  await waitFor(async () => ((await h.db()).visits.find((v) => v.id === v0.id)?.photos?.length ?? 0) === 1, "a revived photo can still be deleted");
};
