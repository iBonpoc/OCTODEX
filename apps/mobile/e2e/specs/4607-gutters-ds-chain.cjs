/**
 * e2e 4607 — #495 а PR-2 (founder 09.11 «вид — … цепь»; 17.12 #4583 «А»): a rain chain in a downspout's place. Every view.
 * Spec 33 П49:
 * - С3: «Сменить вид ›» offers the fifth tile «Rain Chain»; picked — the window keeps only the storey and the length (with the words
 *   why), no elbows, offsets, bottom or top; saved — the store has `chain: true` and the pipe it was under it;
 * - С4: the review «Что на доме» has a «Rain Chain» card (1 шт, 10′ — one storey), no downspout card;
 * - С6: back to a pipe — the store loses `chain`, the size is the one it had.
 * Долги #4607: the chain's window is «Rain Chain № 1»; the second row of the kind's tiles has its words «Вместо downspout»; the kind page of
 * a chain says the pipe comes back with its size; «Убрать цепь, оставить outlet» on a chain (no chain left, «Вернуть» brings it
 * back); an outlet only picked as a chain is a chain, no more an outlet.
 * Finds things by testID and the stored drawing; waits on what it checks.
 */
const { skipLength, winSave, enableGutters, dsMore, kindFor, pickDsKind, openView, backToCanvas, openDsMenu, pressUndo } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const seen = async (id) => (await tid(id).count()) > 0;
  const ds = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => !e.deletedAt && e.kind === "downspout") || null, KEY);
  const wide = h.layout.width > 390;
  const textIs = (id, src, what) => p.waitForFunction(([id, src]) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(src).test((e.textContent || "").trim())), [id, src], { timeout: 5000 })
    .catch(async () => h.expect(false, `${what} («${await tid(id).first().innerText().catch(() => "?")}»)`));
  /** the store's downspout by a test of its attrs */
  const dsIs = (src, what) => p.waitForFunction(([k, src]) => {
    const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((x) => !x.deletedAt && x.kind === "downspout");
    return !!e && new Function("a", `return ${src}`)(e.attrs || {});
  }, [KEY, src], { timeout: 8000 }).catch(() => h.expect(false, what));
  const dsChain = (on) => p.waitForFunction(([k, v]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "downspout" && !!(e.attrs && e.attrs.chain) === v), [KEY, on], { timeout: 8000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  const a = [b.x + b.width * 0.15, y], z = [b.x + b.width * 0.6, y];
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "run"), KEY, { timeout: 8000 });

  // a downspout on the gutter, then its kind → «Rain Chain»
  await tid("draw-tool-ds").getByRole("button").click();
  await p.mouse.click(a[0] + (z[0] - a[0]) * 0.5, y);
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await dsChain(false);
  const size0 = (await ds()).attrs.size;
  await dsMore(p);
  await kindFor(p, "attr-ds-kind");
  h.expect((await tid("attr-ds-kind").getByRole("radio").count()) === 5, "С3: «Вид downspout» has five tiles — the fifth «Rain Chain»");
  // долги #4607: the second row has its words; a pipe's kind page keeps its own hint
  await textIs("attr-ds-kind-more-label", "^Вместо downspout$", "the second row of the tiles says «Вместо downspout»");
  {
    const lab = await tid("attr-ds-kind-more-label").first().boundingBox(), tile = await tid("attr-ds-kind-chain").first().boundingBox();
    h.expect(lab && tile && lab.y + lab.height <= tile.y + 1 && Math.abs(lab.x - tile.x) <= 1, "«Вместо downspout» stands over «Rain Chain», on its left edge");
  }
  await textIs("attr-ds-kind-hint", "Другой вид берёт свой обычный размер", "a pipe's kind page keeps its hint");
  await h.shot("chain-kind");
  await pickDsKind(p, "chain");
  // С3: the chain's window — the words why, the storey and the length; no pipe's fields
  await tid("attr-chain-hint").first().waitFor({ timeout: 5000 });
  await textIs(wide ? "attr-title" : "sheet-title", "^Rain Chain №\\s1$", "долги #4607: the chain's window is «Rain Chain № 1»");
  for (const id of ["attr-ds-story", "attr-ds-length", "attr-ds-kind-open"]) h.expect(await seen(id), `С3: the chain's window has ${id}`);
  for (const id of ["attr-elbow-qty", "attr-bottom", "attr-head", "attr-ds-size", "attr-also-new"]) h.expect(!(await seen(id)), `С3: no ${id} on a chain`);
  const lenLabel = (await tid("attr-ds-length").first().innerText()).trim();
  h.expect(/^Длина/.test(lenLabel), `С3: the chain's field is «Длина», not «Своя высота» (${lenLabel})`);
  await h.shot("chain-window");
  await winSave(p);
  await dsChain(true);
  const saved = (await ds()).attrs;
  h.expect(saved.chain === true && saved.size === size0, `С3: the store has the chain and the pipe under it (${JSON.stringify(saved)})`);

  // С4: the review — a «Rain Chain» card, one storey 10′; no downspout card
  await tid("draw-done").waitFor({ timeout: 8000 });
  await openView(p);
  await tid("view-house").waitFor({ timeout: 5000 });
  const card = (await tid("view-house-chains").innerText()).replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  h.expect(/Rain Chain/.test(card) && /1 шт/.test(card) && /10′/.test(card), `С4: «Rain Chain · 1 шт · 10′» on the review (${card})`);
  h.expect((await p.getByTestId("view-house-ds-0").count()) === 0, "С4: no downspout card for a chain");
  await h.shot("chain-review");

  // С6: back to a pipe — the size it had
  await backToCanvas(p);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  // its window: two taps on its mark (the chain's own capsule)
  const mark = p.locator(`#mark-${(await ds()).id}`).first();
  await mark.waitFor({ timeout: 5000 });
  const mb = await mark.boundingBox();
  h.expect(mb.height > mb.width, `the chain's mark is an upright capsule (${Math.round(mb.width)}×${Math.round(mb.height)})`);
  await openDsMenu(p, [mb.x + mb.width / 2, mb.y + mb.height / 2]);
  await tid("attr-chain-hint").first().waitFor({ timeout: 8000 });
  await kindFor(p, "attr-ds-kind");
  await textIs("attr-ds-kind-hint", "Прежний downspout вернётся со своим размером", "долги #4607: a chain's kind page — the pipe comes back with its size");
  await h.shot("chain-kind-page");
  await pickDsKind(p, "rectPlain");
  await tid("attr-elbow-qty").first().waitFor({ timeout: 5000 });
  await winSave(p);
  await dsChain(false);
  h.expect((await ds()).attrs.size === size0, "С6: back to a pipe — the size it had");

  // долги #4607: a chain again, then «Убрать downspout, оставить outlet» on it
  const markAt = async () => { const m = p.locator(`#mark-${(await ds()).id}`).first(); await m.waitFor({ timeout: 5000 }); const r = await m.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await openDsMenu(p, await markAt());
  await pickDsKind(p, "chain");
  await winSave(p);
  await dsChain(true);
  await openDsMenu(p, await markAt());
  await tid("attr-outlet-make").first().waitFor({ timeout: 5000 });
  await h.shot("chain-outlet-action");
  await textIs("attr-outlet-make", "^Убрать цепь, оставить outlet$", "the chain's action says the chain goes away");
  await tid("attr-outlet-make").first().click();
  if (!wide) await sheetGone(p);
  await dsIs("a.outletOnly === true && !a.chain && a.size === " + JSON.stringify(size0), "a chain left as an outlet: an outlet only, no chain, the pipe's size kept");
  await pressUndo(p, "Цепь убрана, outlet остался");
  await dsIs("a.chain === true && !a.outletOnly", "«Вернуть» brings the chain back");

  // an outlet only picked as a chain (С3: the tiles' patch drops `outletOnly`)
  await openDsMenu(p, await markAt());
  await tid("attr-outlet-make").first().click();
  if (!wide) await sheetGone(p);
  await dsIs("a.outletOnly === true && !a.chain", "an outlet only again");
  await openDsMenu(p, await markAt());
  await textIs(wide ? "attr-title" : "sheet-title", "^Outlet №\\s1$", "the outlet's window");
  await kindFor(p, "attr-ds-kind");
  await pickDsKind(p, "chain");
  await tid("attr-chain-hint").first().waitFor({ timeout: 5000 });
  await winSave(p);
  await dsIs("a.chain === true && !a.outletOnly", "an outlet picked as a chain is a chain, no more an outlet");
};
