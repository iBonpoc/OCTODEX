/**
 * e2e 3562 — lengths read off a photo go to the client as what they are (#3557, crm-review 25.12). Every view.
 * - a lead → the drawing from a photo → the estimate: its page says it in one line in the CLIENT's language (en), under the lengths (#5555: no «≈» at each wall);
 * - «Отправить»: one line «Длины по фото, примерно» with «Проверить длины» — the ways to send stand under it, nothing is held;
 * - sent: the client's page `/p/` shows the same sheet; the wall measured afterwards does not change what is sent;
 * - «Проверить длины» opens the drawing.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { enableGutters, freeLead, autoEstimateOf, openView } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");
const TOKEN = "e2e3562photolength00000000000001";
const NOTE = "Lengths measured from a photo, approximate";

exports.run = async (h) => {
  const { p, tid, db, runs, waitFor, pickShot, stands, trace, enter } = photoKit(h, exports.shot);
  const estimate = async (id) => ((await db())?.estimates ?? []).find((e) => e.id === id);
  const words = async (id, mid) => (((await estimate(id))?.doc?.pages ?? []).find((pg) => pg.id === `gutters:${mid}`)?.photo?.notes ?? []);
  const lengths = async (id, mid) => JSON.stringify(((await estimate(id))?.doc?.pages ?? []).find((pg) => pg.id === `gutters:${mid}`)?.photo ?? null);

  await h.go("/today");
  const lead = freeLead(await db());
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-plan-start").waitFor({ timeout: 8000 });
  await pickShot();
  await stands();
  await trace([50, 90], [190, 90]);
  await enter("60");
  await stands();
  await trace([190, 90], [190, 200]);
  await waitFor(async () => (await runs()).filter((r) => r.geom.byPhoto).length === 1, "a wall off the photo");
  await stands();
  await trace([190, 200], [50, 200]);
  await waitFor(async () => (await runs()).filter((r) => r.geom.byPhoto).length === 2, "one more");
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid);
  await waitFor(async () => (await words(eid, mid)).includes(NOTE + "."), "the estimate's sheet says it in the client's language");
  const sheet = await lengths(eid, mid);
  h.expect(sheet.split(NOTE).length === 2, "the line once: " + sheet);

  // every line with a price: the check of prices is not what is looked at here
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.estimates = raw.db.estimates.map((e) => (e.id !== eid ? e : { ...e, doc: { ...e.doc, options: e.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, unitPriceCents: l.unitPriceCents || 100, source: l.source ? { ...l.source, noPrice: false, testPrice: false } : l.source })) })) } }));
  await h.seed(KEY, raw);
  await h.go(`/estimate/${eid}`);
  await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
  const note = tid("send-note-by-photo");
  await note.waitFor({ timeout: 8000 });
  h.expect((await note.innerText()).includes("Длины по фото, примерно") && (await note.innerText()).includes("Проверить длины"), "the send says it, with the way out");
  h.expect((await tid("send-check").count()) === 0 && (await tid("send-preview").count()) === 1, "and holds nothing: the ways to send are there");
  await h.shot("1-send");
  await tid("send-note-by-photo-go").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect(new URL(p.url()).searchParams.get("m") === mid, "«Проверить длины» opens the drawing");

  // sent: what the client has stays as it went
  const r2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  r2.db.estimates = r2.db.estimates.map((e) => (e.id === eid ? { ...e, token: TOKEN, status: "sent", sentAt: e.sentAt || new Date().toISOString() } : e));
  r2.db.moduleData.gutters.elements = r2.db.moduleData.gutters.elements.map((e) => { if (e.kind !== "run" || e.measurementId !== mid) return e; const { byPhoto: _b, ...g } = e.geom; return { ...e, geom: { ...g, lengthIn: Math.round(Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1])) } }; });
  await h.seed(KEY, r2);
  await h.go(`/p/${TOKEN}`);
  const page = tid(`doc-page-gutters:${mid}`);
  await page.waitFor({ timeout: 8000 });
  await tid(`doc-page-gutters:${mid}-toggle`).click();
  const body = tid(`doc-page-gutters:${mid}-toggle-body`);
  await body.waitFor({ timeout: 5000 });
  const seen = await body.evaluate((e) => e.textContent || "");
  h.expect(seen.split(NOTE).length === 2, "the client reads it: " + seen);
  await page.scrollIntoViewIfNeeded();
  await h.shot("2-client");
  h.expect((await lengths(eid, mid)) === sheet, "a wall measured later does not change what is sent");
};
