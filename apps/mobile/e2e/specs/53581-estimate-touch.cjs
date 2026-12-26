/**
 * e2e 53581 (#5358) — the phone's browser, REAL touches (CDP `Input.dispatchTouchEvent`, a context with `hasTouch`): a mouse and a wheel
 * never saw these (founder 25.12: «смета не листается», «„Открыть смету“ не нажимается»).
 * - «Открыть смету» works after «Сделать» / «Обновить смету» → «назад» (the measurement's screen stays under the pushed editor);
 * - a finger scrolls the estimate from a line, from a section's name and from between them;
 * - #5381 (founder 25.12): also a finger held 700 ms and then moved slowly — on a line or a section's name nothing is lifted, the page
 *   scrolls; a hold let go in place on a folded line opens its menu;
 * - #5381: the release of a hold is not a tap — no `click` of the browser lands in the menu that has just opened (it pressed
 *   «Удалить»), and the menu of an open line's head, opened under the held finger, stays when the finger goes;
 * - only the «≡» carries: at once by a move, no hold, and the page does not scroll under it.
 */
const path = require("node:path");
const { helpers } = require("../h.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");

const DB_KEY = "octo.db.v5";
exports.moduleDemo = "on";

exports.run = async (h, env) => {
  const { browser, BASE, layout, installClock } = env;
  // a low window: the demo estimate must be longer than the screen at every width
  const ctx = await browser.newContext({ viewport: { width: layout.width, height: 620 }, hasTouch: true, isMobile: true, locale: "en-US", reducedMotion: "reduce" });
  await installClock(ctx);
  await ctx.addInitScript((theme) => {
    localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
    if (localStorage.getItem("octo.lang.v1")) return;
    localStorage.setItem("octo.lang.v1", JSON.stringify("ru"));
    localStorage.setItem("octo.role.v1", JSON.stringify("director"));
    localStorage.setItem("octo.theme.v1", JSON.stringify(theme));
    localStorage.setItem("octo.devMode.v1", JSON.stringify(true));
    localStorage.setItem("octo.hints.v1", JSON.stringify(["estimate-builder"]));
  }, layout.theme);
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const t = helpers(p, BASE, path.join(__dirname, "..", "out"), `53581-estimate-touch-${layout.width}-${layout.theme}`);
  try {
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const frames = (n) => p.evaluate((k) => new Promise((r) => { const f = () => (k-- ? requestAnimationFrame(f) : r()); f(); }), n);
    /** the finger rests longer than a long press (`longPressMs` 500): the page's own clock says when */
    const held = async () => {
      await frames(3); // the page has taken the touch first: a busy machine hands it over late and the hold reads short
      await p.waitForFunction((till) => performance.now() > till, await p.evaluate(() => performance.now() + 700), { timeout: 4000 });
    };
    /** a finger from (x, y) by dy */
    const swipe = async (x, y, dy) => {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 12; i++) {
        await touch("touchMove", x, y + (dy * i) / 12);
        await frames(1);
      }
      await touch("touchEnd");
    };
    const vis = (id) => p.getByTestId(id).locator("visible=true").first();
    const tap = async (id) => {
      await vis(id).waitFor({ timeout: 8000 });
      await vis(id).tap();
    };
    const inEditor = () => p.waitForURL(/\/estimate\//, { timeout: 8000 });

    // «Сделать смету» → «назад» → «Открыть смету»
    await t.go("/module/gutters/view?m=gm-demo-1");
    await tap("view-action-make");
    await inEditor();
    await p.goBack();
    await tap("view-action-open");
    await inEditor().catch(() => { throw new Error("«Открыть смету» does not answer after «Сделать смету» → «назад»"); });

    // the drawing changes → «Обновить смету» → «назад» → «Открыть смету»
    await p.goto(BASE + "/favicon.ico");
    const stored = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    stored.db.moduleData.gutters.measurements.find((m) => m.id === "gm-demo-1").status = "draft";
    await t.seed(DB_KEY, stored);
    await t.go("/module/gutters/view?m=gm-demo-1");
    await tap("view-action-update");
    await inEditor();
    await p.goBack();
    await tap("view-action-open");
    await inEditor().catch(() => { throw new Error("«Открыть смету» does not answer after «Обновить смету» → «назад»"); });

    // — the estimate under a finger —
    const rows = p.locator('[data-testid^="sort-row-"]').locator("visible=true");
    await rows.first().waitFor({ timeout: 8000 });
    // the update's toast lies over the rows: the fingers below go to the rows themselves
    await p.getByTestId("toast-text").first().waitFor({ state: "detached", timeout: 15000 });
    /** the page's scroller (the one the rows stand in) */
    const scroller = `(() => { let e = [...document.querySelectorAll('[data-testid^="sort-row-"]')].find((n) => n.offsetParent); while (e && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 20)) e = e.parentElement; return e; })()`;
    t.expect(await p.evaluate(`!!${scroller}`), "the estimate is longer than the screen");
    const top = () => p.evaluate(`Math.round(${scroller}.scrollTop)`);
    /** the page stands: the same place 8 frames in a row (a fling is over) */
    const still = () => p.evaluate(`new Promise((done) => { const sc = ${scroller}; let was = -1, n = 0; const f = () => { n = sc.scrollTop === was ? n + 1 : 0; was = sc.scrollTop; n >= 8 ? done(Math.round(was)) : requestAnimationFrame(f); }; f(); })`);
    /** the row of the kind put at `at` px of the window; where to press: its middle, or the space between it and the row above */
    const place = async (prefix, between) => {
      let hit = "";
      // a landing row or a settling page moves it: put and read again until the point really lies on it
      for (let i = 0; i < 6; i++) {
        await p.waitForFunction(() => !document.querySelector('[data-testid^="sort-flash-"]'), null, { timeout: 4000 });
        await p.evaluate(([sel, pre]) => {
          const sc = eval(sel);
          const row = [...document.querySelectorAll(`[data-testid^="sort-row-${pre}:"]`)].find((n) => n.offsetParent);
          sc.scrollTop += row.getBoundingClientRect().top - 200;
        }, [scroller, prefix]);
        await still();
        const b = await p.locator(`[data-testid^="sort-row-${prefix}:"]`).locator("visible=true").first().boundingBox();
        const at = { x: b.x + Math.min(120, b.width / 3), y: between ? b.y - 3 : b.y + Math.min(40, b.height / 2) };
        // the finger lands where meant — not on a bar lying over the list
        hit = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid^="sort-row-"]')?.getAttribute("data-testid") ?? "", [at.x, at.y]);
        if (between || hit.startsWith(`sort-row-${prefix}:`)) return at;
        await frames(30);
      }
      throw new Error(`no free «${prefix}» row under the finger (${hit})`);
    };
    for (const [prefix, between, what] of [["l", false, "a line"], ["s", false, "a section's name"], ["l", true, "between the rows"]]) {
      const at = await place(prefix, between);
      const a = await top();
      // the page may stand at its end: the finger goes the way there is room
      const up = await p.evaluate(`${scroller}.scrollTop < ${scroller}.scrollHeight - ${scroller}.clientHeight - 60`);
      await swipe(at.x, at.y, up ? -160 : 160);
      const b = await still();
      t.expect(Math.abs(b - a) > 40, `a finger on ${what} scrolls the estimate (${a} → ${b})`);
    }
    await t.shot("scrolled");

    // #5381: held on the body, then moved slowly — the page scrolls, nothing is lifted, no menu jumps up
    for (const [prefix, what] of [["l", "a line"], ["s", "a section's name"]]) {
      const at = await place(prefix, false);
      const a = await top();
      const up = await p.evaluate(`${scroller}.scrollTop < ${scroller}.scrollHeight - ${scroller}.clientHeight - 60`);
      await touch("touchStart", at.x, at.y);
      await held();
      t.expect((await p.getByTestId("sort-folded").count()) === 0, `a finger held on ${what} lifts nothing`);
      for (let i = 1; i <= 32; i++) {
        await touch("touchMove", at.x, at.y + ((up ? -160 : 160) * i) / 32);
        await frames(3);
      }
      await touch("touchEnd");
      const b = await still();
      t.expect(Math.abs(b - a) > 40, `a finger held on ${what} and moved slowly scrolls the estimate (${a} → ${b})`);
      t.expect((await p.getByRole("menuitem").count()) === 0, `no menu after a scroll from ${what}`);
    }

    // a hold on a folded line, let go in place — its menu, and nothing is pressed by that release
    // (the browser's tap comes after `touchend`: whether it beats the menu is a race, so the tap itself is what is counted)
    const lines = () => p.locator('[data-testid^="sort-row-l:"]').count();
    const release = async () => {
      await p.evaluate(() => {
        window.__clicks = 0;
        if (!window.__counting) window.addEventListener("click", () => window.__clicks++, true);
        window.__counting = true;
      });
      await touch("touchEnd");
      await p.getByRole("menuitem").first().waitFor({ timeout: 4000 });
      await frames(10);
      return p.evaluate(() => window.__clicks);
    };
    const line = await place("l", false);
    const count = await lines();
    await touch("touchStart", line.x, line.y);
    await held();
    t.expect((await p.getByRole("menuitem").count()) === 0, "no menu while the finger is still down");
    const taps = await release();
    t.expect(taps === 0, `the release of a hold is not a tap (${taps} click)`);
    t.expect((await lines()) === count, "a hold on a line deletes nothing");
    await t.shot("menu");
    await pressEscUntilClosed(p, p.getByRole("menuitem").first());

    // the open line's head: the menu comes under the held finger and stays when the finger goes
    const folded = await place("l", false);
    await touch("touchStart", folded.x, folded.y);
    await touch("touchEnd");
    const head = p.locator('[data-testid^="est-collapse-"]').locator("visible=true").first();
    await head.waitFor({ timeout: 4000 });
    await frames(30);
    const box = await head.boundingBox();
    await touch("touchStart", box.x + 60, box.y + box.height / 2);
    await held();
    await p.getByRole("menuitem").first().waitFor({ timeout: 4000 });
    const headTaps = await release();
    t.expect(headTaps === 0 && (await p.getByRole("menuitem").count()) > 0, `the menu of an open line stays after the release (${headTaps} click)`);
    await pressEscUntilClosed(p, p.getByRole("menuitem").first());
    await head.tap();
    await head.waitFor({ state: "detached", timeout: 4000 });

    // the «≡» — moved at once, no hold: the line is carried to another place, the finger stays the app's
    const order = () => p.locator('[data-testid^="sort-row-l:"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    await place("l", false);
    const before = await order();
    const all = () => p.locator('[data-testid^="sort-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")).join());
    const wasAll = await all();
    const grip = await p.getByTestId(before[0].replace("sort-row-", "sort-handle-")).boundingBox();
    await p.evaluate(() => {
      window.__cancels = 0;
      window.addEventListener("pointercancel", () => window.__cancels++, true);
    });
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await touch("touchStart", x, y);
    await touch("touchMove", x, y + 8);
    await frames(1);
    await touch("touchMove", x, y + 16);
    await p.getByTestId("sort-folded").first().waitFor({ state: "attached", timeout: 4000 });
    // where the neighbour stands once the list has folded
    const to = await p.getByTestId(before[1]).boundingBox();
    // past the neighbour's middle, clear of the edge where the page starts to run
    const dy = to.y + to.height / 2 + 12 - y;
    for (let i = 1; i <= 16; i++) {
      await touch("touchMove", x, y + 16 + ((dy - 16) * i) / 16);
      await frames(2);
    }
    await p.getByTestId("sort-bar").first().waitFor({ timeout: 3000 });
    await touch("touchEnd");
    await p.waitForFunction((was) => [...document.querySelectorAll('[data-testid^="sort-row-"]')].map((e) => e.getAttribute("data-testid")).join() !== was, wasAll, { timeout: 4000 }).catch(async () => { throw new Error(`the line carried by its «≡» did not move (pointercancel ${await p.evaluate(() => window.__cancels)})`); });
    t.expect((await p.evaluate(() => window.__cancels)) === 0, "the browser did not take the finger from the «≡» (the page did not scroll under it)");
    await t.shot("moved");

    // let go — the page scrolls by a finger again (nothing stays held)
    const after = await place("l", false);
    const a = await top();
    await swipe(after.x, after.y, a > 100 ? 160 : -160);
    t.expect(Math.abs((await still()) - a) > 40, "after the drop a finger scrolls again");
    // the object's header (the showcase's): a finger up scrolls the page (it was dead under the header), a pull down still opens it
    const HEAD = "showcase-object-header";
    const headAt = async () => {
      await t.go("/settings/design-system/parts");
      await vis(HEAD).waitFor({ timeout: 8000 });
      await p.getByTestId(HEAD).first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await frames(20);
      const b = await vis(HEAD).boundingBox();
      return { x: b.x + b.width / 3, y: b.y + 20 };
    };
    const headTop = () => vis(HEAD).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const shut = () => vis(`${HEAD}-panel`).evaluate((e) => getComputedStyle(e.parentElement).height === "0px").catch(() => p.getByTestId(`${HEAD}-panel`).first().evaluate((e) => getComputedStyle(e.parentElement).height === "0px"));
    let at = await headAt();
    const y0 = await headTop();
    await swipe(at.x, at.y, -200);
    await p.waitForFunction(([id, y]) => y - [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent).getBoundingClientRect().top > 40, [HEAD, y0], { timeout: 4000 }).catch(() => { throw new Error("a finger up on the header does not scroll the page"); });
    at = await headAt();
    t.expect(await shut(), "the header is shut");
    const y1 = await headTop();
    await swipe(at.x, at.y, 120);
    await p.waitForFunction((id) => getComputedStyle(document.querySelector(`[data-testid="${id}-panel"]`).parentElement).height !== "0px", HEAD, { timeout: 3000 }).catch(() => { throw new Error("a pull down on the header does not open it"); });
    t.expect(Math.abs((await headTop()) - y1) < 8, "the pull was the header's, not the page's");

    t.expect(!errors.length, errors.join("\n"));
  } catch (e) {
    await t.shot("fail").catch(() => {});
    throw e;
  } finally {
    await ctx.close();
  }
};
