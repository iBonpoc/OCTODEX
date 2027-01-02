/**
 * e2e 3563 — «Обвести по фото» with fingers, from the crop to the first wall, and a photo that does not go through (#3557, founder 25.12). Every view.
 * - the crop: the frame is round the whole photo at once; a side pulled — only that part is kept, straight and not stretched; «Отмена» leaves nothing;
 * - the points (#5523): a finger moves the photo under the aim that stands, two zoom — none of them puts a point, no loupe; the button puts both → the length;
 * - «9 м» is entered in metres: the ruler says so, the walls after it are in feet;
 * - «Готово» pressed and Esc («Назад») while the photo is being cut: the crop stays till the photo is on the canvas (review of #5363 №5);
 * - a wall under a finger: the loupe shows its end (#5546; e2e 5546); how a part is moved is said over the photo too, once; «⋯ → Убрать фото» → «Обвести по фото» is in sight again at once;
 * - a frame of 12 MP on a slow network goes through and is kept small; a file that does not open, a photo that could not be made ready and one the
 *   cloud refused say so with the way out.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { pickTool, enableGutters, sheetGone, photoPlate } = require("../gutters.cjs");
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { p, tid, g, els, runs, len, waitFor, newCanvas, choose, crop, pickShot, where, stands, finger, bring, win, stillWin, winGone, labels, menu } = photoKit(h);
  const mid = () => new URL(p.url()).searchParams.get("m");
  const row = async () => (await g()).measurements.find((m) => m.id === mid());
  const hint = async () => (await tid("draw-hint").innerText()).trim().split(/\n+/)[0];
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const start = () => tid("draw-plan-start").getByRole("button").click();
  const kept = () => p.getByTestId("draw-plan").locator("img").first().evaluate((i) => [i.naturalWidth, i.naturalHeight]);
  const strong = () => p.getByTestId("draw-plan").locator("img").first().evaluate((i) => Number(getComputedStyle(i.parentElement.parentElement).opacity));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await newCanvas();

  // the crop
  await choose(start);
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  const [f0, ph0] = [await tid("photo-crop-frame").boundingBox(), await tid("photo-crop-photo").boundingBox()];
  h.expect(near(f0.width, ph0.width, 1) && near(f0.height, ph0.height, 1) && near(ph0.width / ph0.height, 240 / 520, 0.01), "the frame is round the whole photo, not stretched");
  await h.shot("1-crop");
  await tid("photo-crop-cancel").getByRole("button").click();
  await tid("photo-crop").waitFor({ state: "detached", timeout: 5000 });
  h.expect((await els()).length === 0 && (await p.getByTestId("draw-plan").count()) === 0 && (await tid("draw-plan-start").count()) === 1, "«Отмена»: nothing is left, the button is there");
  await choose(start);
  const left = await crop({ b: [0, -ph0.height * 0.25] });
  h.expect(near(left.h, 520 * 0.75, 8) && near(left.y, 0, 1) && near(left.w, 240, 1), "the lower quarter is cut: " + JSON.stringify(left));
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the photo is on the canvas");
  await waitFor(async () => (await kept())[0] > 0, "it is drawn");
  const [kw, kh] = await kept();
  h.expect(near(kw / kh, left.w / left.h, 0.02), `only that part is kept: ${kw}×${kh}`);
  await stands();

  // two points, by the aim that stands (#5523, вопрос 50)
  h.expect((await hint()) === "Двигайте фото: первый конец — под прицел" && (await p.getByTestId("draw-ruler").count()) === 0 && (await p.getByTestId("draw-aim-a").count()) === 0, "asked for the first point; no line before it");
  h.expect((await strong()) === 1, "the photo is as it is while the points are put");
  await h.shot("2-first");
  /** the aim (founder 25.12.2026: bright red, a dot right on the point): red ring, cross and dot, the dot in the middle of `inside`'s mark; where it is */
  const aim = async (inside) => {
    const { colors, at } = await inside.evaluate((el) => {
      const svg = [...(el.tagName === "svg" ? [el] : el.querySelectorAll("svg"))].filter((s) => s.querySelectorAll("circle").length).pop(), red = "rgb(255, 0, 0)";
      const all = [...svg.querySelectorAll("circle, path")], dot = all.filter((e) => e.tagName === "circle" && getComputedStyle(e).fill === red).pop(), b = dot?.getBoundingClientRect();
      return { colors: [all.filter((e) => getComputedStyle(e).stroke === red).map((e) => e.tagName).sort().join(), !!dot], at: b && [b.x + b.width / 2, b.y + b.height / 2, b.width] };
    });
    h.expect(colors.join() === "circle,path,true", "a red ring, a red cross and a red dot: " + JSON.stringify(colors));
    return at;
  };
  // the last step of the finger is drawn a frame after it is sent: the mark is read once it has come to it (one step back is 1.86 px, more than the 1.5)
  const onPoint = async (mark, q0, what) => { let at, q; await waitFor(async () => { q = typeof q0 === "function" ? await q0() : q0; at = await aim(mark); return Math.hypot(at[0] - q[0], at[1] - q[1]) < 1.5; }, `${what}: the dot is right on the point`); };
  const sight = tid("draw-ruler-aim").getByTestId("draw-sight");
  const eye = async () => { const b = await sight.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // two fingers: a zoom about the aim, no point; one finger: the photo goes with it, no point and no loupe
  const cdp = await p.context().newCDPSession(p);
  const A = await where(50, 90), E0 = await eye();
  const two = (type, d) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: d === null ? [] : [{ x: A[0] - d, y: A[1] + 60, id: 1 }, { x: A[0] + 40 + d, y: A[1] + 60, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: A[0] - 4, y: A[1] + 60, id: 1 }] });
  await two("touchStart", 4);
  await two("touchMove", 6);
  await two("touchMove", 4);
  await two("touchEnd", null);
  await stands();
  const w0 = await where(50, 90);
  await finger([E0[0] + 60, E0[1] + 120], [E0[0] + 20, E0[1] + 170], async () => h.expect((await p.getByTestId("draw-loupe").count()) === 0, "nothing is under the finger: no loupe"));
  await stands();
  const w1 = await where(50, 90);
  h.expect(near(w1[0] - w0[0], -40, 3) && near(w1[1] - w0[1], 50, 3), `the photo goes by the finger's way: ${[w0, w1]}`);
  h.expect((await p.getByTestId("draw-aim-a").count()) === 0 && (await hint()) === "Двигайте фото: первый конец — под прицел", "fingers put no point");
  await bring(50, 90);
  await onPoint(sight, eye, "the aim");
  await tid("draw-point").click();
  await waitFor(async () => (await hint()) === "Теперь второй конец — под прицел", "the second is asked");
  h.expect((await tid("quick-length").count()) === 0, "no window yet");
  await bring(190, 90);
  await h.shot("4-second");
  await tid("draw-point").click();
  await win();
  await stillWin();
  h.expect((await p.getByTestId("draw-hint").count()) === 0, "the steps are over");
  // the length is asked: each end is the same aim, a finger has its 44
  for (const [end, q] of [["a", await where(50, 90)], ["b", await where(190, 90)]]) {
    const z = await tid(`plan-ruler-end-${end}`).boundingBox();
    h.expect(z.width >= 44 && z.height >= 44, `the end ${end} is taken by a finger: ${z.width}×${z.height}`);
    await onPoint(tid(`plan-ruler-end-${end}`), q, `the end ${end}`);
  }

  // an end under a finger: the loupe beside it, whole on the screen, its sight on the point; gone at the lift
  const endB = async () => { const z = await tid("plan-ruler-end-b").boundingBox(); return [z.x + z.width / 2, z.y + z.height / 2]; };
  const b0 = await endB(), S = await p.getByTestId("draw-surface").boundingBox();
  await finger(b0, [b0[0] - 30, b0[1]], async () => {
    await tid("draw-loupe").waitFor({ timeout: 5000 });
    const b = await tid("draw-loupe").boundingBox(), r = b.width / 2, x = b.x + r, y = b.y + r;
    h.expect(Math.hypot(x - b0[0] + 30, y - b0[1]) > r + 20 && b.x >= S.x - 1 && b.x + b.width <= S.x + S.width + 1 && b.y >= S.y - 1, `the loupe is beside the finger, whole on the screen: ${[x, y, r]} of ${b0}`);
    await h.shot("3-end-loupe");
  });
  await waitFor(async () => (await p.getByTestId("draw-loupe").count()) === 0 && Math.abs((await endB())[0] - b0[0] + 30) < 3, "let go: the loupe is gone, the end is there");
  await finger(await endB(), b0);
  await waitFor(async () => Math.abs((await endB())[0] - b0[0]) < 3, "and back");

  // «9 м»
  await tid("quick-length-unit").click();
  const metres = p.getByRole("menuitem", { name: "м", exact: true });
  await metres.click();
  await metres.waitFor({ state: "hidden", timeout: 5000 });
  await tid("quick-length-m").locator("input").fill("9");
  await h.shot("5-metres");
  await tid("quick-length-apply").click();
  await winGone();
  const NINE = 900 / 2.54;
  await waitFor(async () => near((await row())?.underlay?.scale?.lengthIn ?? 0, NINE, 0.05), "9 m are 29′ 6 5/16″");
  await waitFor(async () => /Линейка 9 м/.test((await labels()).replace(/\u00a0/g, " ")), "said as entered: " + (await labels()));
  h.expect((await strong()) >= 0.8, "the photo stays well seen under the drawing: " + (await strong()));
  h.expect((await p.getByTestId("draw-empty").count()) === 0, "no «Как рисовать» over a photo");
  await stands();
  const [C, D] = [await where(190, 90), await where(190, 200)];
  await finger(C, D, async () => { await tid("draw-ghost-len").waitFor({ timeout: 5000 }); h.expect((await tid("draw-loupe").count()) === 1, "a wall under a finger: the loupe is at its end (e2e 5546)"); await h.shot("6-wall"); }, 350);
  await waitFor(async () => (await runs()).length === 1, "a wall");
  h.expect(near(len((await runs())[0]), (NINE * 110) / 140, 12) && /2\d′/.test(await labels()), "in that scale, in feet: " + (await labels()));
  h.expect(/Тяните — сдвинуть. Два касания — меню/.test(await hint()), "how it is moved is said over the photo too");
  // «Прозрачность фото» covers neither the photo's bottom nor the ruler, stands in the place of the picked one's plate, and leaves the view as it was
  const box = (l) => l.first().evaluate((e) => { const b = e.getBoundingClientRect(); return { y: b.y, height: b.height }; });
  const line = () => box(tid("draw-ruler").locator("path"));
  let was = await line();
  await tid("draw-who").getByRole("button").click();
  await tid("draw-who-plan-dim").click();
  await tid("draw-photo-dim").waitFor({ timeout: 5000 });
  const over = async () => { const [d, r, b] = [await tid("draw-photo-dim").boundingBox(), await line(), await box(p.getByTestId("draw-plan").locator("img"))]; return { panel: Math.round(d.y), ruler: Math.round(r.y + r.height), photo: Math.round(b.y + b.height) }; };
  const roomFor = async () => { const d = await tid("draw-photo-dim").boundingBox(), sm = await tid("draw-summary").boundingBox(), ph = await box(p.getByTestId("draw-plan").locator("img")); return ph.height <= d.y - sm.y - sm.height; };
  const openDim = async () => { await tid("draw-who").getByRole("button").click(); await tid("draw-who-plan-dim").click(); await tid("draw-photo-dim").waitFor({ timeout: 5000 }); };
  if (h.layout.width < 820) {
    // a photo taller than the room over the window (#5523: «Заменить» and «Убрать» are in it) — its ruler is what stays in sight
    h.expect(!(await roomFor()), "the check is real: this photo is taller than the room");
    await waitFor(async () => (await over()).ruler < (await over()).panel, "a tall photo: the ruler is over the panel: " + JSON.stringify(await over()));
    await tid("draw-photo-dim-close").getByRole("button").click();
    await waitFor(async () => { const n = await line(); return n && Math.abs(n.y - was.y) < 1.5; }, "closed: the view as it was");
    // the same photo small enough for the room: all of it is over the panel
    await p.mouse.move(h.layout.width / 2, 300);
    await p.keyboard.down("Control"); await p.mouse.wheel(0, 90); await p.keyboard.up("Control");
    await stands();
    was = await line();
    await openDim();
    h.expect(await roomFor(), "the check is real: now it fits");
    await waitFor(async () => { const o = await over(); return o.ruler < o.panel && o.photo <= o.panel + 1; }, "the panel is under the photo and its ruler: " + JSON.stringify(await over()));
  }
  h.expect((await tid("draw-actions").count()) === 0, "in the place of the row of the picked one, not over it");
  await h.shot("6b-dim");
  await tid("draw-photo-dim-close").getByRole("button").click();
  await waitFor(async () => { const n = await line(); return n && Math.abs(n.y - was.y) < 1.5; }, "closed: the view as it was");
  const m1 = mid();
  await h.go(`/module/gutters/draw?m=${m1}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await waitFor(async () => /Линейка 9 м/.test((await labels()).replace(/\u00a0/g, " ")), "opened again: still as entered");

  // a mouse covers nothing: no loupe
  await stands();
  await pickTool(p, "line"); // opened again — for looking (#5521)
  const [E, F] = [await where(190, 200), await where(50, 200)];
  await p.mouse.move(...E);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(E[0] + ((F[0] - E[0]) * i) / 10, E[1] + ((F[1] - E[1]) * i) / 10);
  h.expect((await p.getByTestId("draw-loupe").count()) === 0, "a mouse has no loupe");
  await p.mouse.up();
  await waitFor(async () => (await runs()).length === 2, "one more wall");

  // off and on again
  await h.go("/module/gutters/draw");
  await newCanvas();
  await p.evaluate(() => { const to = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { to.call(this, (b) => { globalThis.__cut = () => cb(b); }, ...a); }; globalThis.__cutFast = () => { HTMLCanvasElement.prototype.toBlob = to; globalThis.__cut(); }; });
  await choose(start);
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  await tid("photo-crop-done").getByRole("button").click();
  await p.waitForFunction(() => !!globalThis.__cut, null, { timeout: 8000 });
  const closed = await waited(pressEscUntilClosed(p, tid("photo-crop"), { tries: 2, timeout: 1000 }));
  h.expect(!closed && (await tid("photo-crop-frame").count()) === 1 && (await p.getByTestId("draw-plan").count()) === 0, "Esc while the photo is being cut does not close it");
  await p.evaluate(() => globalThis.__cutFast());
  await tid("photo-crop").waitFor({ state: "detached", timeout: 8000 });
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "then the photo is on the canvas");
  await stands();
  await photoPlate(p, "Убрать");
  await tid("draw-plan-start").waitFor({ timeout: 5000 });
  h.expect((await tid("draw-plan-start").innerText()).trim() === "Обвести по фото", "taken off: the button is in sight at once");
  await sheetGone(p);

  // 12 MP, a slow network: made small at once, on the canvas from this device — nothing is waited for
  const big = Buffer.from(await p.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 4032; c.height = 3024;
    const x = c.getContext("2d");
    for (let i = 0; i < 1200; i++) { x.fillStyle = `hsl(${(i * 47) % 360} 40% ${30 + (i % 40)}%)`; x.fillRect((i * 331) % 4032, (i * 197) % 3024, 260, 180); }
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.95));
    const u = new Uint8Array(await b.arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  }), "base64");
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 2000, downloadThroughput: 6000, uploadThroughput: 6000 });
  await choose(start, { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: big });
  await crop();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1 && (await kept())[0] === 2048, "12 MP: on the canvas, 2048 px wide");
  h.expect((await hint()) === "Двигайте фото: первый конец — под прицел", "and ready for its points");
  await h.shot("7-big");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // the cloud refused it: said on the canvas, sent again
  await waitFor(() => !!mid(), "the address names the measurement");
  const m0 = mid();
  await waitFor(async () => !!(await row())?.underlay, "it is kept");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const pid = raw.db.moduleData.gutters.measurements.find((m) => m.id === m0).underlay.photoId;
  raw.db.files = raw.db.files.map((f) => (f.id === pid ? { ...f, upload: { failed: "refused", at: new Date().toISOString() } } : f));
  await h.seed(KEY, raw);
  await h.go(`/module/gutters/draw?m=${m0}`);
  await tid("draw-plan-upload").waitFor({ timeout: 8000 });
  await h.shot("8-refused");
  await tid("draw-plan-upload-retry").click();
  await waitFor(async () => (await p.getByTestId("draw-plan-upload").count()) === 0, "«Повторить»: it is being sent");
  await sheetGone(p);

  // a file that is no picture; a photo that could not be made ready
  await h.go("/module/gutters/draw");
  await newCanvas();
  await choose(start, { name: "IMG_0002.heic", mimeType: "image/heic", buffer: Buffer.from("not a picture") });
  await tid("photo-crop-fail").waitFor({ timeout: 8000 });
  h.expect((await tid("photo-crop-fail").innerText()).includes("Фото не открылось"), "said on the same screen: " + (await tid("photo-crop-fail").innerText()));
  await h.shot("9-not-opened");
  await p.evaluate(() => { globalThis.__e2ePhotoDecodeFail = true; });
  await choose(() => tid("photo-crop-again").click());
  await tid("photo-crop-frame").waitFor({ timeout: 8000 });
  h.expect((await tid("photo-crop-fail").count()) === 0, "another one: the word is gone");
  await tid("photo-crop-done").getByRole("button").click();
  await tid("photo-crop-fail").waitFor({ timeout: 15000 });
  h.expect((await tid("photo-crop-fail").innerText()).includes("Фото не обрезалось"), "it could not be made ready");
  await h.shot("10-not-made");
  await p.evaluate(() => { globalThis.__e2ePhotoDecodeFail = false; });
  await tid("photo-crop-again").click();
  await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "«Повторить»: it is on the canvas");
};
