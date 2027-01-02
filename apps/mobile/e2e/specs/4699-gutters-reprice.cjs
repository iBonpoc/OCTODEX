/**
 * e2e 4699 — «Обновить цены» у черновика из чертежа (founder 18.12, answer А; spec 33-gutters-estimate П23.8г). Every view.
 * - С5: a draft from a drawing, the price list as it was → no word on prices;
 * - С1: the price list changes (the items of the estimate's lines) → the estimate says «Цены в прайсе изменились», one press of
 *   «Обновить цены» puts the new prices on the module's lines, «Вернуть» puts the old ones back;
 * - С2: a price typed by hand stays;
 * - #5461: a draft takes the new prices by itself — the word and its button are for one whose edits wait on this phone (not touched under the
 *   person's hands); without them the same prices come at the next opening, with no press.
 * #5571: a draft's screen is its editor — the edits that wait began from the estimate as it is (`baseSavedAt`), else it asks which of the two to keep.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, savedOnce, enableGutters, freeLead, openView, autoEstimateOf, pressUndo } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const { waited } = require("../sheet.cjs");
const { estMore } = require("../estimateMenu.cjs");
const DB_KEY = "octo.db.v5";
// the module's demo price list (#4533, the founder's starting costs): the lines of a drawing have prices to change
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const ofM = (l, mid) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const linesOf = async (eid, mid) => (((await db())?.estimates ?? []).find((e) => e.id === eid)?.doc?.options?.[0]?.lines ?? []).filter((l) => ofM(l, mid));

  await h.go("/today");
  const lead = freeLead(await db());
  h.expect(!!lead, "the demo has a lead with no estimate of its own");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");

  // a drawing of the lead and its estimate (a draft)
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid, false);
  await waitFor(async () => (await db())?.moduleData?.gutters?.measurements?.some((m) => m.id === mid && m.status === "ready"), "the measurement is ready");
  const before = await linesOf(eid, mid);
  const priced = before.filter((l) => l.catalogItemId);
  h.expect(priced.length >= 2, `the estimate has lines from the price list (${priced.length})`);
  const hand = priced[0];

  // С5: the price list as it was — no word
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-prices").count()) === 0, "С5: no word while the prices are the list's");

  // С2: one price typed by hand; С1: the price list changes (+$1.00 on every item of the lines)
  // written from a page without the app (h.seed, CHECKS §9 №12): the running app would write its own state over it when left
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const items = priced.map((l) => l.catalogItemId);
  for (const l of st.db.estimates.find((x) => x.id === eid).doc.options[0].lines) if (l.id === hand.id) l.unitPriceCents = 4242;
  for (const it of st.db.catalog) if (items.includes(it.id)) {
    it.priceCents = (it.priceCents || 0) + 100;
    if (typeof it.costCents === "number") it.costCents += 100;
  }
  await h.seed(DB_KEY, st);
  await h.seed("octo.drafts.v1.demo", [{ ctx: `edit|${eid}`, at: new Date().toISOString(), estimateId: eid, title: "Edited", doc: st.db.estimates.find((x) => x.id === eid).doc, checkPrice: [], baseSavedAt: st.db.estimates.find((x) => x.id === eid).doc.savedAt }]);
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-prices").waitFor({ timeout: 8000 });
  h.expect(/Цены в прайсе изменились/.test(await tid("module-gutters-prices").innerText()), "С1: the estimate says the price list changed");
  await h.shot("prices");
  await tid("module-gutters-prices-update").getByRole("button").click();
  const others = priced.slice(1);
  await waitFor(async () => {
    const now = await linesOf(eid, mid);
    return others.every((o) => now.find((l) => l.id === o.id)?.unitPriceCents > o.unitPriceCents);
  }, "С1: the module's lines take the new prices");
  const after = await linesOf(eid, mid);
  h.expect(after.find((l) => l.id === hand.id)?.unitPriceCents === 4242, "С2: the price typed by hand stays");
  for (const o of others) h.expect(String(after.find((l) => l.id === o.id)?.quantity) === String(o.quantity), "С1: quantities stay");
  h.expect(await waited(tid("module-gutters-prices").first().waitFor({ state: "detached", timeout: 8000 })), "С1: no word after the update");

  // «Вернуть» — the old prices back
  await pressUndo(p, "Цены обновлены");
  await waitFor(async () => {
    const now = await linesOf(eid, mid);
    return others.every((o) => now.find((l) => l.id === o.id)?.unitPriceCents === o.unitPriceCents);
  }, "«Вернуть»: the old prices are back");

  // #5461: no edits wait — the new prices by themselves, the hand one stays, no word
  await h.seed("octo.drafts.v1.demo", []);
  await h.go("/today");
  await waitFor(async () => {
    const now = await linesOf(eid, mid);
    return others.every((o) => now.find((l) => l.id === o.id)?.unitPriceCents === after.find((l) => l.id === o.id).unitPriceCents);
  }, "#5461: the draft took the new prices by itself");
  h.expect((await linesOf(eid, mid)).find((l) => l.id === hand.id)?.unitPriceCents === 4242, "#5461: the price typed by hand stays");
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-prices").count()) === 0, "#5461: no word on prices");
};
