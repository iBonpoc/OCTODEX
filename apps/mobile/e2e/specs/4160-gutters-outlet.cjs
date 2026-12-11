/**
 * e2e 4160 — an outlet without a downspout (#4160, founder 10.12: «как мне удалить даунспот, а аутлет оставить?… 2 гаттерса один над
 * другим. Я делаю просто аутлет, и через аутлет вода перетекает в нижний гаттерс»; spec 33-gutters-windows «Outlet без downspout» С11).
 * Every view.
 * - С11а: the downspout's window has «Убрать downspout, оставить outlet»; pressed — the window closes, the downspout is an outlet only
 *   in the store (and no more automatic), the canvas says «O1» beside the small mark and no «D1»;
 * - С11б: the toast «Вернуть» puts the downspout back as it was;
 * - С11в: the outlet's window — «Outlet № 1», under it «Gutter № 1 · K-Style 5″ · без downspout», no elbows, bottom or storey;
 *   «Поставить downspout» — a downspout again («D1» on the canvas).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, openDsMenu, dsMore, pressUndo, sheetGone } = require("../gutters.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true; // the gutter gets its downspout by itself (automatic — the action takes that away)

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  const dsStored = (src, what) => p.waitForFunction(([k, src]) => {
    const els = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout");
    return els.length === 1 && new Function("a", `return ${src}`)(els[0].attrs || {});
  }, [KEY, src], { timeout: 8000 }).catch(() => h.expect(false, what));
  const svgTexts = () => p.getByTestId("draw-svg").first().locator("text").evaluateAll((ts) => ts.map((t) => (t.textContent || "").trim()));
  const canvasSays = (re, not, what) => p.waitForFunction(([src, nsrc]) => {
    const ts = [...document.querySelectorAll('[data-testid="draw-svg"] text')].map((t) => (t.textContent || "").trim());
    return ts.some((s) => new RegExp(src).test(s)) && !ts.some((s) => new RegExp(nsrc).test(s));
  }, [re, not], { timeout: 5000 }).catch(async () => h.expect(false, `${what} (${JSON.stringify(await svgTexts())})`));
  const textIs = (id, src, what) => p.waitForFunction(([id, src]) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(src).test((e.textContent || "").trim())), [id, src], { timeout: 5000 })
    .catch(async () => h.expect(false, `${what} («${await tid(id).first().innerText().catch(() => "?")}»)`));
  const openWindow = async () => {
    await openDsMenu(p);
    if (await tid("attr-ds-more").count()) await dsMore(p);
  };
  const press = async (id) => {
    await tid(id).first().waitFor({ timeout: 5000 });
    await tid(id).first().click();
    if (!wide) await sheetGone(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  await stroke([b.x + b.width * 0.12, b.y + b.height * 0.25], [b.x + b.width * 0.85, b.y + b.height * 0.25]);
  await dsStored("!a.outletOnly", "a downspout stands on the gutter");
  await canvasSays("^D1$", "^O1$", "the canvas says «D1»");

  // С11а: «Убрать downspout, оставить outlet»
  await openWindow();
  await tid("attr-outlet-make").first().waitFor({ timeout: 5000 });
  await h.shot("ds-window");
  await press("attr-outlet-make");
  await dsStored("a.outletOnly === true && !a.auto", "С11а: the downspout is an outlet only in the store, no more automatic");
  await canvasSays("^O1$", "^D1$", "С11а: the canvas says «O1» beside the small mark, no «D1»");
  await h.shot("canvas-outlet");

  // С11б: «Вернуть»
  await pressUndo(p);
  await dsStored("!a.outletOnly", "С11б: «Вернуть» puts the downspout back");
  await canvasSays("^D1$", "^O1$", "С11б: «D1» again");

  // С11в: the outlet's window and «Поставить downspout»
  await openWindow();
  await press("attr-outlet-make");
  await dsStored("a.outletOnly === true", "С11в: an outlet only again");
  await openWindow();
  await textIs(wide ? "attr-title" : "sheet-title", "^Outlet №\\s1$", "С11в: the window is titled «Outlet № 1»");
  await textIs("attr-ds-on", "^Gutter №\\s1 · K-Style 5″ · без downspout$", "С11в: under the title — «Gutter № 1 · K-Style 5″ · без downspout»");
  for (const id of ["attr-bottom", "attr-ds-story", "attr-also-new"]) h.expect((await tid(id).count()) === 0, `С11в: the outlet's window has no «${id}»`);
  await h.shot("outlet-window");
  await press("attr-outlet-unmake");
  await dsStored("!a.outletOnly", "С11в: «Поставить downspout» — a downspout again");
  await canvasSays("^D1$", "^O1$", "С11в: «D1» on the canvas again");
};
