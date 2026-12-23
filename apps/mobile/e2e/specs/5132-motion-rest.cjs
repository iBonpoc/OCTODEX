/**
 * e2e 5132 (the rest of the motion audit), every view:
 * - the tape is not drawn again while the finger moves between two marks: the strip is moved, its shapes are untouched (DS §1.4 п.6);
 *   animations on — a tap on a division glides there over several frames;
 * - reduced motion keeps the dissolve (DS §14.5): the drawer of the menu and the menu of a choice come in over several frames,
 *   and the drawer does not travel.
 */
const { enableGutters } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  /** a gutter drawn on the canvas: the length window with its tape */
  const openTape = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * 0.3;
    await p.mouse.move(b.x + b.width * 0.08, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.08 + (0.32 * i) / 12), y);
    await p.mouse.up();
    await tid("quick-length-tape").waitFor({ timeout: 5000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="quick-length-tape"] svg text').length > 0, null, { timeout: 5000 });
    await settle(p);
  };
  // animations on: read by the app as it loads, so set before the page is opened
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await openTape();
  const tape = tid("quick-length-tape");

  /* the finger moves inside one mark */
  const tick = Number(await tape.getAttribute("data-tick"));
  const tb = await tape.boundingBox();
  const cx = tb.x + tb.width * 0.7, cy = tb.y + tb.height / 2;
  const first = () => tape.evaluate((el) => el.querySelector("svg text").getBoundingClientRect().left);
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  // one mark out: the tape holds a mark under the centre; from there — a few px to the side of it
  await p.mouse.move(cx - tick, cy, { steps: 4 });
  await settle(p);
  const at = await first();
  await tape.evaluate((el) => {
    window.__drawn = 0;
    window.__watch = new MutationObserver((m) => (window.__drawn += m.length));
    for (const s of el.querySelectorAll("svg")) window.__watch.observe(s, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const by = Math.floor(tick / 3);
  for (let i = 1; i <= by; i++) await p.mouse.move(cx - tick - i, cy);
  await p.waitForFunction(([x, d]) => Math.abs(x - document.querySelector('[data-testid="quick-length-tape"] svg text').getBoundingClientRect().left - d) < 1, [at, by], { timeout: 3000 });
  const drawn = await p.evaluate(() => (window.__watch.disconnect(), window.__drawn));
  h.expect(drawn === 0, `the finger moved ${by} px inside one mark: the strip moved, nothing was drawn again (${drawn} changes)`);
  await p.mouse.up();
  await settle(p);

  /* a tap on a division — the strip glides to it */
  const before = await tape.getAttribute("data-value");
  await tape.evaluate((el) => {
    const w = (window.__glide = { x: [], stop: false });
    const t = () => {
      const l = el.querySelector("svg line");
      if (l) w.x.push(Math.round(l.getBoundingClientRect().left * 10) / 10);
      if (!w.stop) requestAnimationFrame(t);
    };
    requestAnimationFrame(t);
  });
  const tbox = await tape.boundingBox();
  await p.mouse.click(tbox.x + tbox.width / 2 + 4 * tick, tbox.y + tbox.height / 2);
  await p.waitForFunction((v) => document.querySelector('[data-testid="quick-length-tape"]').getAttribute("data-value") !== v, before, { timeout: 4000 });
  await p.waitForFunction(() => {
    const x = window.__glide.x.slice(-5);
    return x.length === 5 && x.every((v) => v === x[0]) && x[0] !== window.__glide.x[0];
  }, null, { timeout: 5000 });
  const xs = await p.evaluate(() => ((window.__glide.stop = true), window.__glide.x));
  h.expect(new Set(xs).size >= 3, `the tap glides over several frames (${[...new Set(xs)].slice(0, 8)})`);

  /* reduced motion: the dissolves run, nothing travels */
  await p.emulateMedia({ reducedMotion: "reduce" });
  await openTape();
  const watch = (testID) =>
    p.evaluate((id) => {
      const w = (window.__in = { f: [], stop: false });
      const t = () => {
        const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].pop();
        if (el) {
          let o = 1;
          for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          w.f.push({ o, x: Math.round(el.getBoundingClientRect().left) });
        }
        if (!w.stop) requestAnimationFrame(t);
      };
      requestAnimationFrame(t);
    }, testID);
  const came = async (what) => {
    await p.waitForFunction(() => {
      const f = window.__in.f.slice(-5);
      return f.length === 5 && f.every((x) => x.o === 1);
    }, null, { timeout: 5000 });
    const f = await p.evaluate(() => ((window.__in.stop = true), window.__in.f));
    h.expect(f.some((x) => x.o > 0 && x.o < 1), `reduced motion: ${what} dissolves in (${f.slice(0, 8).map((x) => x.o.toFixed(2))})`);
    return f;
  };
  // the menu of the unit's choice, over the length window
  await watch("menu-items");
  await tid("quick-length-unit").click();
  await came("the menu of a choice");

  // 820: the side menu opened over the screen is a drawer (a phone's menu is a page, 1280's opens in place)
  if (h.layout.width !== 820) return;
  await h.go("/clients");
  await watch("menu-drawer");
  await p.getByTestId("side-toggle").click();
  const f = await came("the drawer");
  h.expect(new Set(f.filter((x) => x.o > 0).map((x) => x.x)).size === 1, `reduced motion: the drawer does not travel (${[...new Set(f.map((x) => x.x))]})`);
};
