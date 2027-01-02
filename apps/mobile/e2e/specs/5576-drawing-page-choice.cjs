/**
 * e2e 5576 — #5555 PR 5: the client's page with the drawing over the photo of the house is in the estimate by itself, and how it looks is chosen there. Every view, by testID:
 * - a draft made of a house traced over a photo: the row says «На фото дома»; the photo's part with the house is cut into a file of its own — a JPEG of 1600 px at most, nothing of
 *   the original's metadata (the place it was taken at) in it; the document shows it;
 * - the sheet: the picture under the choice is this estimate's own, for what is chosen; «Схема на белом» — no photo; «Без чертежа» — no page; «Вернуть» — as it was;
 * - a line that says less than the drawing: the send is held, the line is named, its button opens it; more by a few feet — nothing is said;
 * - given to another client: no page and no photo of the first house, the send says why; given back — the page is there again;
 * #5571: a draft is its editor — the document is the client's one of «⋯ → Подписать сейчас», the PDF is in «⋯»; «Исправить» of the send opens the
 *   line on the same screen.
 * - sent: the client sees the photo; the row is gone, a drawing changed since changes nothing in what was sent; the photo gone — the drawing on white.
 */
const { KEY, MID, PHOTO, roof, seedHouse, makeEstimate } = require("../drawingPage.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");
const { settle } = require("../settle.cjs");
const line5571 = require("../estimateLine.cjs");
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page, tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const est = async () => (await state()).db.estimates.find((e) => e.id === eid);
  const pageOf = (e) => (e.doc.pages || []).find((x) => x.id === `gutters:${MID}`);
  const until = (f, ...a) => p.waitForFunction(f, [KEY, eid, ...a], { timeout: 10000 });
  const inDoc = (x) => p.getByTestId(`doc-page-gutters:${MID}`).getByTestId(x).locator("visible=true");
  let eid;

  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY, { timeout: 8000 });
  const at = [[600, 500], [1400, 500], [1400, 1100], [600, 1100]];
  await seedHouse(h, { picture: await roof(p, 2000, 1600, at), ft: 100, at, ds: [[0, 0.1], [2, 0.1]] });
  eid = await makeEstimate(h);

  // by itself: over the photo, and the photo's part is a file of its own
  await h.go(`/estimate/${eid}`);
  await tid("est-drawing-page").waitFor({ timeout: 8000 });
  h.expect((await tid("est-drawing-page").innerText()).includes("На фото дома"), "over the photo by itself");
  await until(([k, i]) => { const d = JSON.parse(localStorage.getItem(k)).db, pg = d.estimates.find((e) => e.id === i).doc.pages?.find((x) => x.photo); return !!pg && d.files.some((f) => f.id === pg.photo.file && f.kind === "drawing" && f.uri); });
  const file = pageOf(await est()).photo.file;
  const open = async () => { const b = tid(`doc-page-gutters:${MID}-toggle`); await b.scrollIntoViewIfNeeded(); await b.click(); await inDoc("photo-page-drawing").waitFor({ timeout: 8000 }); };
  await line5571.signNow(h);
  await open();
  await inDoc("photo-page-photo").waitFor({ timeout: 8000 });
  const cut = await inDoc("photo-page-photo").locator("img").evaluate(async (img) => {
    await img.decode();
    const b = img.src.startsWith("data:image/jpeg;base64,") ? atob(img.src.split(",")[1]) : "";
    return { head: [b.charCodeAt(0), b.charCodeAt(1)], place: b.match(/Exif|GPS|34\.1478/)?.[0] ?? "", w: img.naturalWidth, h: img.naturalHeight };
  });
  h.expect(cut.head.join() === "255,216" && cut.place === "" && Math.max(cut.w, cut.h) <= 1600 && cut.w < 2000, `a JPEG of the house alone, no place in it: ${JSON.stringify(cut)}`);
  await h.shot("card");
  // the paper: the same photo under the same drawing
  await require("../sheet.cjs").pressEscUntilClosed(p, p.getByTestId("est-sign-now").locator("visible=true").first());
  await line5571.editorMenu(h, "est-act-pdf");
  await tid("pdf-check-force").getByRole("button").click(); // (sample prices)
  h.expect(/<svg class="pic"[^>]*>\s*<image href="data:image\/jpeg;base64,/.test(await openedDoc(p, "photo")), "the PDF has the photo under the drawing");
  await closeDoc(p);

  // the choice
  const choose = async () => { await tid("est-drawing-page").click(); await tid("est-drawing-page-pick").waitFor({ timeout: 5000 }); };
  const option = (k) => tid(`est-drawing-page-pick-${k}`);
  await choose();
  await tid("photo-page-cut").waitFor({ timeout: 8000 });
  await settle(p);
  await h.shot("choice-photo");
  await option("scheme").click();
  await p.getByTestId("photo-page-cut").waitFor({ state: "detached", timeout: 5000 });
  h.expect(await tid("est-drawing-page-preview").isVisible() && (await p.getByTestId("est-drawing-source").count()) === 0, "on white: the drawing, no photo to ask about");
  await h.shot("choice-white");
  await option("none").click();
  await p.getByTestId("est-drawing-page-preview").waitFor({ state: "detached", timeout: 5000 });
  await tid("est-drawing-page-done").getByRole("button").click();
  await until(([k, i]) => { const d = JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc; return d.drawingPage === "none" && !(d.pages || []).some((x) => x.photo); });
  await tid("toast-undo").click();
  await until(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.pages?.some((x) => x.photo));
  h.expect((await tid("est-drawing-page").innerText()).includes("На фото дома"), "«Вернуть»: as it was");

  // the feet of the gutter's line: less than drawn — held, named, its button leads to it; a few more — nothing
  const feet = async (n) => {
    const st = await state(), e = st.db.estimates.find((x) => x.id === eid), l = e.doc.options[0].lines.find((x) => /part=gutter\b/.test(x.source?.key || ""));
    const was = l.quantity;
    l.quantity = String(n(Number(was)));
    await h.seed(KEY, st);
    return { id: l.id, name: l.name, was };
  };
  const line = await feet((x) => x * 2);
  await h.go(`/estimate/${eid}?send=1`);
  await tid("send-check-page-diff-line").waitFor({ timeout: 8000 });
  h.expect((await tid("send-check").innerText()).replace(/\s/g, " ").includes(`«${line.name.slice(0, 20).replace(/\s/g, " ")}`), "the line is named (its name — cut, when long)");
  await h.shot("held");
  await tid("send-check-page-diff-line").getByRole("button").click();
  await tid(`est-qty-${line.id}`).waitFor({ timeout: 8000 });
  h.expect(new URL(p.url()).pathname === `/estimate/${eid}`, "the line opens on the same screen");
  await h.go("/today");
  await feet((x) => Math.round((x / 2) * 1.03));

  // the draft is another client's now: neither the photo nor the page of the first house, the send is held and says why; his again — the page is back
  const give = async (to) => { const st = await state(), e = st.db.estimates.find((x) => x.id === eid), was = { customerId: e.customerId, propertyId: e.propertyId }, at0 = to ?? st.db.properties.find((x) => x.customerId !== e.customerId); Object.assign(e, { customerId: at0.customerId, propertyId: at0.propertyId ?? at0.id }); await h.seed(KEY, st); return was; };
  const first = await give();
  await h.go(`/estimate/${eid}`);
  await line5571.ready(h);
  // what the opening leaves is said at the end of the spec (it fails today), the rest is looked at first
  const dropped = await until(([k, i]) => !(JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.pages || []).some((x) => x.photo)).then(() => true, () => false);
  const row = await p.getByTestId("est-drawing-page").count();
  await h.go(`/estimate/${eid}?send=1`);
  await tid("send-check-page-house-open").waitFor({ timeout: 8000 });
  await h.shot("other-house");
  await h.go("/today");
  await give(first);
  await h.go(`/estimate/${eid}`);
  await until(([k, i]) => (JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.pages || []).some((x) => x.photo));

  // sent: the client's own page
  await h.go(`/estimate/${eid}?send=1`);
  // (the demo's price list has sample prices: the check is about them alone)
  await tid("send-check-force").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("send-check-page-diff-line").count()) === 0, "a few feet more than drawn: nothing to say about the drawing");
  await tid("send-check-force").getByRole("button").click();
  await tid("send").waitFor({ timeout: 8000 });
  await tid("send-copy").click();
  await until(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).status === "sent");
  const sent = JSON.stringify((await est()).doc.pages);
  await h.go(`/estimate/${eid}`);
  await tid("est-sheet").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("est-drawing-page").count()) === 0, "sent: nothing to choose");
  const st = await state();
  st.db.moduleData.gutters.elements = st.db.moduleData.gutters.elements.filter((e) => e.kind !== "downspout");
  await h.seed(KEY, st);
  const token = (await est()).publicToken ?? (await est()).token;
  await h.go(`/p/${token}`);
  await open();
  await inDoc("photo-page-photo").waitFor({ timeout: 8000 });
  h.expect(JSON.stringify((await est()).doc.pages) === sent, "what was sent stays as it was");
  await h.shot("client");
  const gone = await state();
  gone.db.files = gone.db.files.filter((f) => f.id !== file && f.id !== PHOTO); // (with the whole photo here the copy is made anew)
  await h.seed(KEY, gone);
  await h.go(`/p/${token}`);
  await open();
  h.expect((await inDoc("photo-page-photo").count()) === 0, "no photo here: the drawing stands on white");

  // last: #5571 — a draft is its editor, and the app counts nothing under an open editor: the page of the first house stays in it (and in the
  // client's document of «Подписать сейчас», with that house's address)
  h.expect(dropped && row === 0, `another house: no drawing to show, nothing to choose (the page is dropped: ${dropped}, rows: ${row})`);
};
