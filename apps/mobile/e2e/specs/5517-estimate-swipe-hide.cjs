/**
 * e2e 5517 (#5146, founder 26.12: «провести пальцем слева направо… позиция скрылась») — the row swipe in the browser under a finger,
 * REAL touches (CDP `Input.dispatchTouchEvent`, a context with `hasTouch`):
 * - a full swipe right hides a $0 line with a cost at once, «Только для вас» counts its cost the same, «Вернуть» brings it back;
 * - a short one only opens «Скрыть»; a priced line is not hidden by a full swipe (the pale button says why);
 * - left — «Заменить», «Удалить»; the row does not open by the gesture; a finger still scrolls the page from a row;
 * - the list of leads swipes too; with a mouse (1280) there is no swipe.
 */
const path = require("node:path");
const { helpers } = require("../h.cjs");
const line = require("../estimateLine.cjs");

exports.run = async (h, env) => {
  const { browser, BASE, layout, installClock } = env;
  const open = async (opts) => {
    const ctx = await browser.newContext({ locale: "en-US", reducedMotion: "reduce", ...opts });
    await installClock(ctx);
    await ctx.addInitScript((theme) => {
      if (localStorage.getItem("octo.lang.v1")) return;
      localStorage.setItem("octo.lang.v1", JSON.stringify("ru"));
      localStorage.setItem("octo.role.v1", JSON.stringify("director"));
      localStorage.setItem("octo.theme.v1", JSON.stringify(theme));
      localStorage.setItem("octo.hints.v1", JSON.stringify(["estimate-builder"]));
    }, layout.theme);
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const t = helpers(p, BASE, path.join(__dirname, "..", "out"), `5517-estimate-swipe-hide-${layout.width}-${layout.theme}`);
    return { ctx, p, t, errors };
  };
  const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();
  const count = (p, sel) => p.locator(sel).locator("visible=true").count();
  /** three lines: a salary with a cost and no price, a priced one, ads with a cost and no price */
  const build = async (t, p) => {
    await t.go("/estimate/new?customerId=c2&propertyId=p2");
    await line.ready(t);
    const ids = [];
    for (const [name, price, cost] of [["Salary (test)", "0", "800"], ["Gutter work (test)", "1800", "700"], ["Ads (test)", "0", "250"]]) {
      await line.press(t, "new");
      await p.locator('[data-testid^="est-name-"]').locator("visible=true").first().locator("textarea").fill(name);
      const id = (await p.locator('[data-testid^="est-collapse-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-collapse-", "");
      await p.locator(`[data-testid="est-price-${id}"] input`).locator("visible=true").first().fill(price);
      await p.locator(`[data-testid="est-cost-${id}"] input`).locator("visible=true").first().fill(cost);
      await line.fold(t);
      ids.push(id);
    }
    return ids;
  };

  const { ctx, p, t, errors } = await open({ viewport: { width: layout.width, height: 620 }, hasTouch: true, isMobile: true });
  try {
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const frames = (n) => p.evaluate((k) => new Promise((r) => { const f = () => (k-- ? requestAnimationFrame(f) : r()); f(); }), n);
    const drag = async (x, y, dx, dy) => {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 16; i++) {
        await touch("touchMove", x + (dx * i) / 16, y + (dy * i) / 16);
        await frames(2);
      }
      // the finger rests before it lifts: else Chrome keeps the fling and swallows the next tap (it only stops the fling)
      await frames(12);
      await touch("touchMove", x + dx, y + dy);
      await frames(2);
      await touch("touchEnd");
    };
    /** wait until a thing stands still (no scroll of ours: `scrollIntoView` on an opened row would scroll its clipped box sideways) */
    const rest = (loc) => loc.evaluate((e) => new Promise((done) => { let last = "", same = 0; const f = () => { const r = e.getBoundingClientRect(); const now = `${r.x},${r.y}`; same = now === last ? same + 1 : 0; last = now; same >= 5 ? done() : requestAnimationFrame(f); }; f(); }));
    /** the box of a closed row, put in the middle of the window */
    const stand = async (loc) => {
      await loc.waitFor({ timeout: 8000 });
      await loc.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await rest(loc);
      return loc.boundingBox();
    };
    /** a swipe along a row: `part` of its width, or `px`; > 0 to the right */
    const swipeRow = async (testId, { part, px }) => {
      const b = await stand(vis(p, testId));
      const dx = px ?? b.width * part;
      // (leftward — from left of «≡», which is taken by its own drag)
      await drag(dx > 0 ? b.x + 40 : b.x + b.width - 100, b.y + b.height / 2, dx, 0);
    };
    const folded = async (what) => t.expect((await count(p, '[data-testid^="est-collapse-"]')) === 0, `${what}: the row did not open`);
    const undo = async () => {
      const btn = p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first();
      await btn.tap();
      await btn.waitFor({ state: "detached", timeout: 5000 });
    };
    const ownCost = async () => {
      if (!(await count(p, '[data-testid="est-tot-cost"]'))) await vis(p, "est-own").click();
      return (await vis(p, "est-tot-cost").innerText()).replace(/\s+/g, " ");
    };
    const [salary, work] = await build(t, p);
    const hidden = (id) => count(p, `[data-testid="est-hidden-${id}"]`);

    // a short swipe right — only the button
    await swipeRow(`est-line-${salary}`, { px: 80 });
    const btn = vis(p, `est-swipe-hide-${salary}`);
    await btn.waitFor({ timeout: 4000 });
    await folded("a short swipe");
    t.expect((await hidden(salary)) === 0, "a short swipe hides nothing");
    await t.shot("half-open");
    await rest(vis(p, `est-line-${salary}`)); // the row has come to rest: a tap during the spring is not taken
    await btn.tap();
    await vis(p, `est-hidden-${salary}`).waitFor({ timeout: 4000 });
    await folded("«Скрыть»");
    await undo();
    await vis(p, `est-hidden-${salary}`).waitFor({ state: "detached", timeout: 4000 });

    // a full swipe right — hidden at once, «Вернуть» brings it back
    const costBefore = await ownCost();
    await swipeRow(`est-line-${salary}`, { part: 0.8 });
    await vis(p, `est-hidden-${salary}`).waitFor({ timeout: 4000 }).catch(() => { throw new Error("a full swipe right did not hide the $0 line"); });
    await t.shot("hidden-toast");
    await undo();
    await vis(p, `est-hidden-${salary}`).waitFor({ state: "detached", timeout: 4000 });
    await folded("a full swipe");

    // hidden again: «Только для вас» counts its cost the same (founder 26.12: a cost is taken off at once, hidden or not);
    // one more full swipe shows it
    await swipeRow(`est-line-${salary}`, { part: 0.8 });
    await vis(p, `est-hidden-${salary}`).waitFor({ timeout: 4000 });
    const costAfter = await ownCost();
    t.expect(/\$1,750\.00/.test(costBefore) && /\$1,750\.00/.test(costAfter), `the line's cost is counted, shown or hidden: ${costBefore} → ${costAfter}`);
    await swipeRow(`est-line-${salary}`, { part: 0.8 });
    await vis(p, `est-hidden-${salary}`).waitFor({ state: "detached", timeout: 4000 }).catch(() => { throw new Error("a full swipe right did not show the hidden line"); });
    await folded("a full swipe of a hidden line");

    // a priced line: a full swipe only opens the pale button, its press says why
    await swipeRow(`est-line-${work}`, { part: 0.8 });
    await vis(p, `est-swipe-hide-${work}`).waitFor({ timeout: 4000 });
    t.expect((await hidden(work)) === 0, "a priced line is not hidden by a full swipe");
    await folded("a full swipe of a priced line");
    await rest(vis(p, `est-line-${work}`));
    await vis(p, `est-swipe-hide-${work}`).tap();
    await vis(p, "toast-refusal").waitFor({ timeout: 10000 });
    t.expect((await hidden(work)) === 0, "still shown");

    // left — «Заменить», «Удалить» (the trash at the outer edge)
    await swipeRow(`est-line-${work}`, { part: -0.5 });
    const rep = vis(p, `est-swipe-replace-${work}`);
    const del = vis(p, `est-swipe-delete-${work}`);
    await del.waitFor({ timeout: 4000 });
    await folded("a swipe left");
    t.expect((await rep.boundingBox()).x < (await del.boundingBox()).x, "«Заменить», then «Удалить» at the edge");
    // «≡» of the list lies over the right end: it steps aside while the buttons are out
    await p.waitForFunction((id) => getComputedStyle(document.querySelector(`[data-testid="sort-handle-l:${id}"]`)).opacity === "0", work, { timeout: 4000 });
    await t.shot("left");
    await rest(vis(p, `est-line-${work}`));
    await del.tap();
    await p.getByTestId(`est-line-${work}`).first().waitFor({ state: "detached", timeout: 4000 });
    await undo();
    await vis(p, `est-line-${work}`).waitFor({ timeout: 4000 });

    // a finger up over a row scrolls the page (after all the re-draws above), and opens nothing
    const b = await stand(vis(p, `est-line-${work}`));
    const top = () => vis(p, `est-line-${work}`).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const y0 = await top();
    await drag(b.x + 80, b.y + b.height / 2, 0, -150);
    await p.waitForFunction(([id, y]) => Math.abs(document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect().top - y) > 40, [`est-line-${work}`, y0], { timeout: 4000 }).catch(() => { throw new Error("a finger on a row does not scroll the page"); });
    await folded("a scroll");

    // a list: the leads swipe too, and the swipe does not open the lead
    await t.go("/leads");
    const row = p.locator('[data-testid^="lead-row-"][data-testid$="-swipe"]').locator("visible=true").first();
    const id = (await row.getAttribute("data-testid")).replace(/^lead-row-|-swipe$/g, "");
    await swipeRow(`lead-row-${id}-swipe`, { part: -0.4 });
    await vis(p, `lead-row-${id}-swipe-archive`).waitFor({ timeout: 4000 });
    t.expect(new URL(p.url()).pathname === "/leads", `the swipe did not open the lead (${p.url()})`);
    await t.shot("lead");

    t.expect(!errors.length, errors.join("\n"));
  } catch (e) {
    await t.shot("fail").catch(() => {});
    throw e;
  } finally {
    await ctx.close();
  }

  // with a mouse — no swipe: the row is drawn as it is
  const m = await open({ viewport: { width: 1280, height: 800 } });
  try {
    const [salary] = await build(m.t, m.p);
    const row = vis(m.p, `est-line-${salary}`);
    await row.scrollIntoViewIfNeeded();
    const b = await row.boundingBox();
    await m.p.mouse.move(b.x + 40, b.y + b.height / 2);
    await m.p.mouse.down();
    await m.p.mouse.move(b.x + b.width * 0.85, b.y + b.height / 2, { steps: 12 });
    await m.p.mouse.up();
    m.t.expect((await m.p.locator('[data-testid^="est-swipe-"]').count()) === 0, "a mouse has no swipe buttons");
    m.t.expect((await count(m.p, `[data-testid="est-hidden-${salary}"]`)) === 0, "a mouse drag hides nothing");
    m.t.expect(!m.errors.length, m.errors.join("\n"));
  } catch (e) {
    await m.t.shot("fail").catch(() => {});
    throw e;
  } finally {
    await m.ctx.close();
  }
};
