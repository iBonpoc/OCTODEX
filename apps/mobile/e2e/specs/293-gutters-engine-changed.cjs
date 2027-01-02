/**
 * e2e 293 — #1165: an estimate computed by an older engine says «Расчёт изменился — обновите» (docs/specs/33-gutters-estimate.md
 * П23.12). Every view. A lead → «Замер» → a run → «Смета» (the lines carry the engine's version); the version in the lines
 * set to an older one → the estimate has the word, «Просмотр замера» the chip; «Обновить из замера» → the same estimate, the
 * lines carry the current version, the words are gone. #1776 (director №13, 16.11): an older version alone says nothing —
 * only when «Обновить» would change the lines (here the older engine counted one part differently); a sent estimate is not
 * told and not offered it (it stays as it went to the client), a signed one neither.
 * #5461: such a draft is counted again by itself (e2e 5510) — the word is for the one the app does not touch: its edits wait on this phone.
 * #5571: a draft's screen is its editor — «Обновить» is pressed there, the address stays `/estimate/<id>`. And the button of a word that
 * writes in place («Обновить цены») pressed right after a quantity is typed keeps both: the new prices and the typed quantity (the edit was lost before).
 * Finds things by testID; waits on what it checks.
 */
const { estMore, estAct, estHas } = require("../estimateMenu.cjs");
const { freeLead, autoEstimateOf, skipLength, openView, savedOnce, enableGutters } = require("../gutters.cjs");
const line = require("../estimateLine.cjs");
const DB_KEY = "octo.db.v5";
// the module's demo price list: the drawing's lines have prices that can change
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const ofM = (l, mid) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const versions = async (eid, mid) => ((await db()).estimates.find((x) => x.id === eid)?.doc?.options ?? []).flatMap((o) => o.lines).filter((l) => ofM(l, mid)).map((l) => l.source.engineVersion);
  /** the version in the estimate's module lines (and its status) — written through h.seed, a page without the app (CHECKS §9 №12) */
  // `counted`: the older engine counted the first module line one more (what «Обновить» would now change, #1776)
  const setVersion = async (eid, v, status, counted = true) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    const e = st.db.estimates.find((x) => x.id === eid);
    let first = true;
    for (const o of e.doc.options) for (const l of o.lines) if (l.source && l.source.module === "gutters") {
      l.source.engineVersion = v;
      if (counted && first) { l.source.qty = String(Number(l.source.qty) + 1); l.quantity = l.source.qty; first = false; }
    }
    if (status) e.status = status;
    await h.seed(DB_KEY, st);
  };

  await h.go("/today");
  const lead = freeLead(await db()); // #3027: no open estimate of its own — «Готово» makes a new one
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, DB_KEY, { timeout: 8000 });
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
  await savedOnce(p); // saved into the phone (no cloud mark any more, #1274)
  await p.waitForFunction(() => !!new URL(location.href).searchParams.get("m"), null, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  // #3027: «Готово» made the estimate by itself
  const eid = await autoEstimateOf(p, mid);
  await p.waitForFunction(([k, m]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).some((x) => x.id === m && x.status === "ready"), [DB_KEY, mid], { timeout: 8000 });

  // the lines carry the engine's version; nothing is said while it is the current one
  const now = (await versions(eid, mid))[0];
  h.expect(/^\d+(\.\d+)*$/.test(now || ""), "the lines carry the engine's version: " + now);
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "no word while the engine is the same");

  // an older engine that counted the same: nothing to update, nothing said (#1776)
  await setVersion(eid, "0.0.1", undefined, false);
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "an older engine that counted the same lines: no word");

  // an older engine computed them differently; edits of the estimate wait on this phone — not counted again by itself (#5461)
  // (the edits that wait began from the estimate as it is now, `baseSavedAt` — else the editor asks which of the two to keep)
  // #5571: the draft's screen is its editor and saves what waits — the edits are put back before each look that needs them waiting
  const waiting = async () => {
    const edited = (await db()).estimates.find((x) => x.id === eid);
    await h.seed("octo.drafts.v1.demo", [{ ctx: `edit|${eid}`, at: new Date().toISOString(), estimateId: eid, title: "Edited", doc: edited.doc, checkPrice: [], baseSavedAt: edited.doc.savedAt ?? edited.savedAt }]);
  };
  await setVersion(eid, "0.0.1");
  await waiting();
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-engine").waitFor({ timeout: 8000 });
  h.expect((await tid("module-gutters-stale").count()) === 0, "the drawing is as estimated: only the engine's word");
  await h.shot("engine");
  await waiting();
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-engine-changed").waitFor({ timeout: 8000 });
  h.expect((await tid("view-engine-signed").count()) === 0, "an open estimate: the chip is the «обновите» one");
  // the measurements' list: the card says so too
  await h.go("/module/gutters/list");
  await tid(`measurement-${mid}`).waitFor({ timeout: 8000 });
  // #3033: the state is the icon in line 1 of the row, its word the screen reader's label
  h.expect(/Расчёт изменился/.test((await tid(`measurement-${mid}`).getByTestId("row-status-icon").first().getAttribute("aria-label")) || ""), "the card in the list of measurements says so");

  // «Обновить из замера»: the same estimate, the current version, no words
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-engine-update").getByRole("button").click();
  // the press saves the edits that waited (#5571): nothing keeps the draft from being counted again by itself (#5461), or the measurement's question is
  // answered first — one of the two, and the estimate is of the current version
  await p.waitForURL((u) => u.pathname === "/module/gutters/view", { timeout: 8000 });
  await tid("view-estimate-ask-action").getByRole("button").click({ timeout: 3000 }).catch(() => {});
  await p.waitForFunction(([k, id, v]) => { const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.estimates || []).find((x) => x.id === id); const vs = (e?.doc?.options || []).flatMap((o) => o.lines).filter((l) => l.source && l.source.module === "gutters").map((l) => l.source.engineVersion); return vs.length > 0 && vs.every((x) => x === v); }, [DB_KEY, eid, now], { timeout: 8000 });
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "the word is gone after the update");

  // no edits wait any more: an older engine's draft is brought up to now by itself, no word and no press (#5461)
  await h.seed("octo.drafts.v1.demo", []);
  await setVersion(eid, "0.0.1");
  // #5571: a draft's screen is its editor — nothing is counted again under it; the app counts on any other screen
  await h.go("/today");
  await p.waitForFunction(([k, id, v]) => { const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.estimates || []).find((x) => x.id === id); const vs = (e?.doc?.options || []).flatMap((o) => o.lines).filter((l) => l.source && l.source.module === "gutters").map((l) => l.source.engineVersion); return vs.length > 0 && vs.every((x) => x === v); }, [DB_KEY, eid, now], { timeout: 8000 });
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "counted again by itself: no word on the draft");

  // #5571: the price list changes, the draft is open, a quantity is typed and «Обновить цены» pressed at once — both are in the estimate
  await h.seed("octo.drafts.v1.demo", []);
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const doc = st.db.estimates.find((x) => x.id === eid).doc;
  const priced = doc.options[0].lines.filter((l) => ofM(l, mid) && l.catalogItemId && l.unitPriceCents);
  h.expect(priced.length >= 1, "the estimate has a line priced from the price list");
  // the labor line: its price is the item's own (a gutter's price also goes by colour)
  const one = priced.find((l) => l.group === "labor");
  h.expect(!!one, "a labor line from the price list");
  for (const it of st.db.catalog) if (priced.some((l) => l.catalogItemId === it.id)) it.priceCents = (it.priceCents || 0) + 100;
  await h.seed(DB_KEY, st);
  await h.seed("octo.drafts.v1.demo", [{ ctx: `edit|${eid}`, at: new Date().toISOString(), estimateId: eid, title: "Edited again", doc, checkPrice: [], baseSavedAt: doc.savedAt }]);
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-prices-update").waitFor({ timeout: 8000 });
  await tid(`est-line-${one.id}`).first().click();
  const qty = p.locator(`[data-testid="est-qty-${one.id}"] input`).locator("visible=true").first();
  await qty.fill("77");
  await tid("module-gutters-prices-update").getByRole("button").click();
  const both = await p.waitForFunction(([k, id, l, price]) => {
    const now = (JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === id)?.doc?.options?.[0]?.lines ?? []).find((x) => x.id === l);
    return !!now && String(now.quantity) === "77" && now.unitPriceCents > price;
  }, [DB_KEY, eid, one.id, one.unitPriceCents], { timeout: 8000 }).then(() => true, () => false);
  const got = (await db()).estimates.find((x) => x.id === eid).doc.options[0].lines.find((x) => x.id === one.id);
  h.expect(both, `the new price and the typed quantity are both saved (quantity ${got.quantity}, price ${got.unitPriceCents}, was ${one.unitPriceCents})`);
  await tid("module-gutters-prices").first().waitFor({ state: "detached", timeout: 8000 });
  await h.shot("prices-typed");

  // sent: not told, not offered «Обновить» — it stays as it went to the client (#1776)
  await setVersion(eid, "0.0.1", "sent");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-open").waitFor({ timeout: 8000 });
  h.expect((await tid("view-engine-changed").count()) === 0 && (await tid("view-action-update").count()) === 0, "a sent estimate: no «расчёт изменился», no «Обновить»");
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "no engine note on a sent estimate's page");

  // signed: neither (#1776: never changed, nothing to update)
  await setVersion(eid, "0.0.1", "approved");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-signed").waitFor({ timeout: 8000 });
  h.expect((await tid("view-engine-changed").count()) === 0 && (await tid("view-engine-signed").count()) === 0, "a signed estimate: no engine chip");
  h.expect((await tid("view-action-update").count()) === 0, "no «Обновить» for a signed estimate");
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-engine").count()) === 0, "no note with a button on a signed estimate's page");
  await h.shot("signed");
};
