/**
 * e2e 53583 (#5358, #3557) — the slider under a real finger (CDP touches), on the showcase «Выбор»: a finger that goes up from it scrolls the page and
 * leaves the value; a tap takes the knob there, held for a while too; a sideways pull moves it to the end.
 */
const path = require("node:path");
const { helpers } = require("../h.cjs");

exports.run = async (h, { browser, BASE, layout, installClock }) => {
  const ctx = await browser.newContext({ viewport: { width: layout.width, height: 620 }, hasTouch: true, isMobile: true, locale: "en-US", reducedMotion: "reduce" });
  await installClock(ctx);
  await ctx.addInitScript((theme) => {
    localStorage.setItem("octo.lang.v1", JSON.stringify("ru"));
    localStorage.setItem("octo.role.v1", JSON.stringify("director"));
    localStorage.setItem("octo.theme.v1", JSON.stringify(theme));
    localStorage.setItem("octo.devMode.v1", JSON.stringify(true));
  }, layout.theme);
  const p = await ctx.newPage();
  const t = helpers(p, BASE, path.join(__dirname, "..", "out"), `53583-slider-touch-${layout.width}-${layout.theme}`);
  try {
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const frames = (n) => p.evaluate((k) => new Promise((r) => { const f = () => (k-- ? requestAnimationFrame(f) : r()); f(); }), n);
    const pull = async (x, y, dx, dy) => {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 12; i++) { await touch("touchMove", x + (dx * i) / 12, y + (dy * i) / 12); await frames(1); }
      await touch("touchEnd");
      await frames(3);
    };
    await t.go("/settings/design-system/choice");
    const s = p.getByTestId("showcase-slider").locator("visible=true").first();
    await s.waitFor({ timeout: 8000 });
    await s.evaluate((e) => e.scrollIntoView({ block: "center" }));
    const said = async () => Number(await s.getAttribute("aria-valuenow"));
    const until = async (ok, what) => { let v; for (let i = 0; i < 60 && !(v = await ok()); i++) await frames(3); t.expect(!!v, `${what}: ${await said()}`); };
    const box = () => s.boundingBox();
    const was = await said();
    const b = await box();
    await pull(b.x + b.width * 0.8, b.y + b.height / 2, 0, -160);
    await until(async () => (await box()).y < b.y - 60, "a finger up from the slider scrolls the page");
    t.expect((await said()) === was, `and the value stands: ${was} → ${await said()}`);

    await s.evaluate((e) => e.scrollIntoView({ block: "center" }));
    // the page still glides after the finger let go
    let at = null;
    await until(async () => { const n = (await box()).y, ok = n === at; at = n; return ok; }, "the page has stopped");
    const c = await box(), y = c.y + c.height / 2;
    await touch("touchStart", c.x + c.width * 0.8, y);
    await touch("touchEnd");
    await until(async () => Math.abs((await said()) - 82) <= 4, "a tap takes the knob there");
    await touch("touchStart", c.x + c.width * 0.3, y);
    await p.waitForFunction((till) => performance.now() > till, await p.evaluate(() => performance.now() + 800), { timeout: 4000 });
    await touch("touchEnd");
    await until(async () => Math.abs((await said()) - 28) <= 4, "a finger that rested there too");
    await pull(c.x + c.width * 0.3, y, c.width * 0.7, 0);
    await until(async () => (await said()) === 100, "a sideways pull goes with the finger to the end");
    t.expect(Math.abs((await box()).y - c.y) < 1, `and the page stands: ${c.y} → ${(await box()).y}`);
    await t.shot("slider");
  } finally {
    await ctx.close();
  }
};
