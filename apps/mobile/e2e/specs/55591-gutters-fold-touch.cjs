/**
 * e2e 55591 (#5559, CRM review) — the phone's browser, REAL touches (a context with `hasTouch`): with a row of the toolbar folded out a tap past it only puts it away.
 * The browser makes a click of the tap after `touchend`, at the finger's point: the row is gone by then, and the button there («Готово», «‹», the compass, 3D, the sums, «Проверить»)
 * was pressed. Every view: a tap on each of them with the row out presses none; the next tap, the row being away, does.
 * The first tool put on over a drawing — «Нажмите ещё раз — виды», once.
 * Finds things by testID; waits on what it checks.
 */
const path = require("node:path");
const { helpers } = require("../h.cjs");
const { settle } = require("../settle.cjs");
const { enableGutters, pastDoubleTap, winClose } = require("../gutters.cjs");
const { escOnPage, sheetGone, pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5", M = "e2e55591";

exports.run = async (h0, env) => {
  const { browser, BASE, layout, installClock } = env;
  const ctx = await browser.newContext({ viewport: { width: layout.width, height: layout.width === 390 ? 844 : 900 }, hasTouch: true, locale: "en-US", reducedMotion: "reduce" });
  await installClock(ctx);
  await ctx.addInitScript((theme) => {
    if (localStorage.getItem("octo.lang.v1")) return;
    localStorage.setItem("octo.lang.v1", JSON.stringify("ru"));
    localStorage.setItem("octo.role.v1", JSON.stringify("director"));
    localStorage.setItem("octo.theme.v1", JSON.stringify(theme));
  }, layout.theme);
  const p = await ctx.newPage();
  const h = helpers(p, BASE, path.join(__dirname, "..", "out"), `55591-gutters-fold-touch-${layout.width}-${layout.theme}`);
  try {
    const tid = (id) => p.getByTestId(id).locator("visible=true").first();
    const mid = async (id) => { const b = await tid(id).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await h.go("/company/modules/gutters");
    await enableGutters(p);
    await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
    const pts = [[0, 0], [36, 0], [36, 30], [0, 30]];
    g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    g.elements = [...g.elements, ...pts.slice(0, 3).map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[i + 1].map((x) => x * 12) }, attrs: { story: 1 }, confidence: "drawn" })),
      ...[[0, 14], [2, 14]].map(([w, at], i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${w}`, atIn: at * 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" }))];
    st.db.moduleData.gutters = g;
    await h.seed(KEY, st);
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await tid("draw-north").waitFor({ timeout: 8000 });
    await settle(p);
    await p.touchscreen.tap(...(await mid("draw-tool-line")));
    await p.waitForFunction(() => !!document.querySelector('[data-testid="draw-tool-line"] [aria-pressed="true"]'), null, { timeout: 4000 });
    // the first tool put on over a drawing: the plate tells how to come to the kinds — once for the company on this phone
    await tid("plate-say").waitFor({ timeout: 4000 });
    h.expect((await tid("plate-say").innerText()).trim() === "Нажмите ещё раз — виды", `the first time the plate says how (${await tid("plate-say").innerText()})`);
    await p.getByTestId("plate-say").waitFor({ state: "detached", timeout: 6000 });
    await p.touchscreen.tap(...(await mid("draw-tool-ds")));
    await p.waitForFunction(() => !!document.querySelector('[data-testid="draw-tool-ds"] [aria-pressed="true"]'), null, { timeout: 4000 });
    await settle(p);
    h.expect((await p.getByTestId("plate-say").count()) === 0, "the second time — no words");
    await pastDoubleTap(p);
    await p.touchscreen.tap(...(await mid("draw-tool-line")));
    await pastDoubleTap(p);
    // every click of the page that lands on something with a testID
    await p.evaluate(() => { globalThis.__hits = []; document.addEventListener("click", (e) => { const ids = []; for (let x = e.target; x; x = x.parentElement) if (x.dataset?.testid) ids.push(x.dataset.testid); globalThis.__hits.push(ids.join(" < ")); }, true); });
    const url = p.url();
    for (const row of ["draw-tool-line", "draw-story"]) for (const target of ["draw-done", "draw-back", "draw-north", "draw-3d-toggle", "draw-summary", "draw-checks"]) {
      const at = await mid(target);
      await pastDoubleTap(p);
      await p.touchscreen.tap(...(await mid(row)));
      await tid("fold-head").waitFor({ timeout: 4000 });
      await pastDoubleTap(p);
      await p.evaluate(() => { globalThis.__hits.length = 0; });
      await p.touchscreen.tap(...at);
      await p.getByTestId("toolbar-fold").waitFor({ state: "detached", timeout: 4000 });
      await pastDoubleTap(p); // a late click of the browser would be here by now
      const hits = await p.evaluate(() => globalThis.__hits.filter((x) => !/toolbar-scrim/.test(x)));
      h.expect(!hits.some((x) => x.includes(target)) && p.url() === url && (await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, `${row} folded out, a tap on «${target}» only puts it away (${JSON.stringify(hits)})`);
    }
    const bad = [];
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
    // a slow second press: down in time, up after the time is over — still the head's, in the middle of the pressed cell and at its far edge
    for (const [kind, edge] of [["touch", false], ["touch", true], ["mouse", false]]) {
      if (p.url() !== url) break;
      const at = await mid("draw-tool-line");
      await pastDoubleTap(p);
      await p.touchscreen.tap(...at);
      const spot = await p.waitForFunction((far) => { const q = (id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); const a = q("fold-again"), b = q("fold-head"); if (!a || !b) return null; if (!far) return [b.x + b.width / 2, b.y + b.height / 2]; const wide = a.width > a.height; return [wide ? a.x + 3 : a.x + a.width / 2, wide ? a.y + a.height / 2 : a.y + 3]; }, edge, { timeout: 4000 }).then((x) => x.jsonValue());
      if (kind === "touch") await touch("touchStart", spot); else { await p.mouse.move(...spot); await p.mouse.down(); }
      await p.waitForFunction((till) => performance.now() > till, await p.evaluate(() => performance.now() + 420), { timeout: 4000 });
      if (kind === "touch") await touch("touchEnd"); else await p.mouse.up();
      const opened = await tid("draw-new-defaults").waitFor({ timeout: 2500 }).then(() => true, () => false);
      if (!opened) { bad.push(`a slow second press (${kind}${edge ? ", the edge" : ""}) does not open the window`); await escOnPage(p); await p.getByTestId("toolbar-fold").waitFor({ state: "detached", timeout: 4000 }); } else { await winClose(p); await sheetGone(p); }
    }
    // the row put away by Esc under a resting finger: the scrim has left the page, its touch still ends — on no button
    for (const target of ["draw-checks", "draw-done", "draw-back"]) {
      const at = await mid(target);
      await pastDoubleTap(p);
      await p.touchscreen.tap(...(await mid("draw-tool-line")));
      await tid("fold-head").waitFor({ timeout: 4000 });
      await pastDoubleTap(p);
      await p.evaluate(() => { globalThis.__hits.length = 0; });
      await touch("touchStart", at);
      await escOnPage(p);
      await p.getByTestId("toolbar-fold").waitFor({ state: "detached", timeout: 4000 });
      await touch("touchEnd");
      await pastDoubleTap(p);
      const hits = await p.evaluate(() => globalThis.__hits);
      if (hits.length || p.url() !== url) bad.push(`Esc under the finger on «${target}»: ${JSON.stringify(hits)}`);
      if (p.url() !== url) break;
      if (await p.locator('[aria-modal="true"]').locator("visible=true").count()) await pressEscUntilClosed(p);
    }
    h.expect(!bad.length, bad.join(" | "));
    await pastDoubleTap(p);
    // the row away — the same tap does its work again
    await p.touchscreen.tap(...(await mid("draw-checks")));
    await p.locator('[aria-modal="true"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  } finally {
    await ctx.close();
  }
};
