/**
 * e2e 4160 — an outlet without a downspout (#4160, founder 10.12: «как мне удалить даунспот, а аутлет оставить?… 2 гаттерса один над
 * другим. Я делаю просто аутлет, и через аутлет вода перетекает в нижний гаттерс»; spec 33-gutters-windows «Outlet без downspout» С11).
 * Every view.
 * - С11а: the downspout's window has «Убрать downspout, оставить outlet»; pressed — the window closes, the downspout is an outlet only
 *   in the store (and no more automatic), the canvas says «O1» beside the small mark and no «D1»;
 * - С11б: the toast «Вернуть» puts the downspout back as it was;
 * - С11в: the outlet's window — «Outlet O1», under it «Gutter № 1 · K-Style 5″ · без downspout», no elbows, bottom or storey;
 *   the picked outlet's chip «Outlet O1 · <size>»; «Поставить downspout» — a downspout again («D1» on the canvas).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, openDsMenu, dsMore, pressUndo } = require("../gutters.cjs");
const { sheetGone, waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true; // the gutter gets its downspout by itself (automatic — the action takes that away)

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  // the downspouts in the store: `src` is a test of the list `ds` (their attrs; the store's order — which gutter is said by the window)
  const dsStored = (src, what) => p.waitForFunction(([k, src]) => {
    const ds = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").map((e) => e.attrs || {});
    return ds.length === 2 && new Function("ds", `return ${src}`)(ds);
  }, [KEY, src], { timeout: 8000 }).catch(() => h.expect(false, what));
  const svgTexts = () => p.getByTestId("draw-svg").first().locator("text").evaluateAll((ts) => ts.map((t) => (t.textContent || "").trim()));
  /** the canvas's words: every one of `has` is there, none of `not` */
  const canvasSays = (has, not, what) => p.waitForFunction(([has, not]) => {
    const ts = [...document.querySelectorAll('[data-testid="draw-svg"] text')].map((t) => (t.textContent || "").trim());
    const says = (w) => ts.some((x) => x === w || x.startsWith(`${w} · `)); // («D1 · 10′» in the mark, #5149)
    return has.every(says) && !not.some(says);
  }, [has, not], { timeout: 5000 }).catch(async () => h.expect(false, `${what} (${JSON.stringify(await svgTexts())})`));
  const textIs = (id, src, what) => p.waitForFunction(([id, src]) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(src).test((e.textContent || "").trim())), [id, src], { timeout: 5000 })
    .catch(async () => h.expect(false, `${what} («${await tid(id).first().innerText().catch(() => "?")}»)`));
  let y1 = 0;
  /** the window of the mark on gutter № 1 (the upper one) */
  const openWindow = async () => {
    const marks = await p.getByTestId("draw-svg").first().locator('[id^="mark-"]').evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    const near = marks.sort((u, v) => Math.abs(u[1] - y1) - Math.abs(v[1] - y1))[0];
    await openDsMenu(p, near);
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
  // two gutters one over the other (the founder's case): the upper one's downspout becomes the outlet, the lower one keeps its own
  y1 = b.y + b.height * 0.25;
  await stroke([b.x + b.width * 0.12, y1], [b.x + b.width * 0.85, y1]);
  await stroke([b.x + b.width * 0.12, b.y + b.height * 0.45], [b.x + b.width * 0.85, b.y + b.height * 0.45]);
  await dsStored("ds.every((a) => !a.outletOnly)", "a downspout stands on each gutter");
  await canvasSays(["D1", "D2"], ["O1"], "the canvas says «D1», «D2»");

  // С11а: «Убрать downspout, оставить outlet»
  await openWindow();
  await tid("attr-outlet-make").first().waitFor({ timeout: 5000 });
  await h.shot("ds-window");
  await press("attr-outlet-make");
  await dsStored("ds.filter((a) => a.outletOnly === true && !a.auto).length === 1 && ds.filter((a) => !a.outletOnly).length === 1", "С11а: one downspout is an outlet only in the store, no more automatic; the other one stays");
  await canvasSays(["O1", "D1"], ["D2"], "С11а: «O1» beside the small mark; the lower gutter's downspout is «D1» now (D counts the pipes)");
  await h.shot("canvas-outlet");
  // design-review: the small mark not picked, beside a downspout's mark — a tap on the empty place
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.68);
  h.expect(await waited(p.waitForFunction(() => !document.querySelector('[data-testid="draw-svg"] [id^="halo-"], [data-testid="draw-svg"] [id^="handle-"]'), null, { timeout: 5000 })), "a tap on the empty place takes the pick off");
  await h.shot("canvas-idle");

  // С11б: «Вернуть»
  await pressUndo(p);
  await dsStored("ds.every((a) => !a.outletOnly)", "С11б: «Вернуть» puts the downspout back");
  await canvasSays(["D1", "D2"], ["O1"], "С11б: «D1», «D2» again");

  // С11в: the outlet's window and «Поставить downspout»
  await openWindow();
  await press("attr-outlet-make");
  await dsStored("ds.filter((a) => a.outletOnly === true).length === 1", "С11в: an outlet only again");
  // the picked outlet as a screen reader hears it: «Outlet O1 · 2×3» — the toast stands in its place for 5 s, then the chip comes back
  h.expect(await waited(p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 9000 })), "the toast leaves after its 5 s");
  await textIs("draw-selected", "Outlet O1 · \\d", "С11в: the picked outlet is named «Outlet O1 · <size>»");
  await h.shot("outlet-chip");
  await openWindow();
  await textIs(wide ? "attr-title" : "sheet-title", "^Outlet O1$", "С11в: the window is titled «Outlet O1»");
  await textIs("attr-ds-on", "^Gutter №\\s1 · K-Style 5″ · без downspout$", "С11в: under the title — «Gutter № 1 · K-Style 5″ · без downspout»");
  for (const id of ["attr-bottom", "attr-ds-story", "attr-also-new"]) h.expect((await tid(id).count()) === 0, `С11в: the outlet's window has no «${id}»`);
  // #3995 (DS §7.5): the words under «Поставить downspout» are the row's own hint — on the words' edge, not under the icon
  {
    const row = await tid("attr-outlet-unmake").boundingBox();
    const hint = tid("attr-outlet-hint").or(tid("attr-outlet-nowhere")).first();
    await hint.waitFor({ timeout: 5000 });
    const hb = await hint.boundingBox();
    const word = await tid("attr-outlet-unmake").getByText("Поставить downspout").boundingBox();
    h.expect(Math.abs(hb.x - word.x) <= 2 && hb.x > row.x + 4, `#3995: the hint on the words' edge (${Math.round(hb.x)} vs ${Math.round(word.x)}, row ${Math.round(row.x)})`);
    h.expect(hb.y >= word.y + word.height - 1 && hb.y + hb.height <= row.y + row.height + 1, "#3995: under the words, inside the row");
  }
  await h.shot("outlet-window");
  await press("attr-outlet-unmake");
  await dsStored("ds.every((a) => !a.outletOnly)", "С11в: «Поставить downspout» — a downspout again");
  await canvasSays(["D1", "D2"], ["O1"], "С11в: «D1», «D2» on the canvas again");
};
