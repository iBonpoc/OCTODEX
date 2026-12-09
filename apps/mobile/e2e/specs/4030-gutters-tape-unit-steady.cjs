/**
 * e2e 4030 — #4030 (founder 09.12: «чтобы цифры не исчезали, когда я… переключаюсь»): a unit picked in the length window — the tape is
 * the same tape (not made anew), its numbers are there at once, never an empty frame; #4033: a drag ends with the fields at the tape's
 * value (the window gets it at the end, not at every mark); #1562: the tape stops at the inch's two ends. Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.3;
  await p.mouse.move(b.x + b.width * 0.08, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.08 + (0.32 * i) / 12), y);
  await p.mouse.up();
  const tape = tid("quick-length-tape");
  await tape.waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="quick-length-tape"] svg text').length > 0, null, { timeout: 5000 });

  // the unit: «дюймы» — watch every frame from the press: the tape's numbers never drop to none, the svg is the same node
  await tape.evaluate((el) => {
    const svg = el.querySelector("svg");
    svg.dataset.e2eSame = "1";
    window.__tapeEmpty = 0;
    const look = () => {
      if (!el.isConnected || el.querySelectorAll("svg text").length === 0) window.__tapeEmpty++;
      if (window.__tapeWatch) requestAnimationFrame(look);
    };
    window.__tapeWatch = true;
    requestAnimationFrame(look);
  });
  await tid("quick-length-unit").click();
  const item = p.getByRole("menuitem", { name: "дюймы", exact: true });
  await item.waitFor({ timeout: 3000 });
  await item.click();
  await item.waitFor({ state: "hidden", timeout: 3000 });
  await p.waitForFunction(() => /″/.test(document.querySelector('[data-testid="quick-length-tape"]')?.getAttribute("data-value") || "") && !/′/.test(document.querySelector('[data-testid="quick-length-tape"]')?.getAttribute("data-value") || ""), null, { timeout: 3000 });
  const seen = await p.evaluate(() => { window.__tapeWatch = false; return { empty: window.__tapeEmpty, same: !!document.querySelector('[data-testid="quick-length-tape"] svg[data-e2e-same="1"]') }; });
  h.expect(seen.empty === 0, `the tape's numbers never vanish while the unit changes (${seen.empty} empty frames)`);
  h.expect(seen.same, "the same tape — not made anew for the unit");

  // #4033: a slow drag of 3/4″ (12 marks, the finger moving a few px a step): the fields end at the tape's value
  const frac = tid("quick-length-frac").locator("input");
  const inch = tid("quick-length-in").locator("input");
  await frac.fill("");
  await p.waitForFunction(() => /^\d+″$/.test(document.querySelector('[data-testid="quick-length-tape"]')?.getAttribute("data-value") || ""), null, { timeout: 3000 });
  const before = Number(await inch.inputValue());
  const tick = Number(await tape.getAttribute("data-tick"));
  const drag = async (px) => {
    const tb = await tape.boundingBox();
    // from the side away from where the finger goes: the whole path inside the window
    const cx = tb.x + tb.width * (px > 0 ? 0.9 : 0.1), cy = tb.y + tb.height / 2;
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    const n = Math.ceil(Math.abs(px) / 4);
    for (let i = 1; i <= n; i++) await p.mouse.move(cx - (px * i) / n, cy);
    await p.mouse.up();
  };
  /** the fields at a length (inches, fraction), or the test says where they are */
  const at = (i, f) =>
    p
      .waitForFunction(([i, f]) => Number(document.querySelector('[data-testid="quick-length-in"] input')?.value) === i && document.querySelector('[data-testid="quick-length-frac"] input')?.value === f, [i, f], { timeout: 3000 })
      .catch(async () => { throw new Error(`the fields: ${await inch.inputValue()} ${await frac.inputValue()}, want ${i} ${f}`); });
  await drag(12 * tick);
  await at(before, "3/4");
  h.expect((await frac.inputValue()) === "3/4" && Number(await inch.inputValue()) === before, `a 3/4″ drag: ${before}″ → ${await inch.inputValue()} ${await frac.inputValue()}`);
  h.expect((await tape.getAttribute("data-value")) === `${before} 3/4″`, `the tape says the same length (${await tape.getAttribute("data-value")})`);
  // #1562 (founder 09.12: «упоры в 0 и 1″, без перехода через дюйм»): a drag of 1 1/4″ more stops at the inch's end — 1″ on, not further
  await drag(20 * tick);
  await at(before + 1, "");
  h.expect(Number(await inch.inputValue()) === before + 1 && (await frac.inputValue()) === "", `the tape stops at 1″: ${before}″ → ${await inch.inputValue()} ${await frac.inputValue()}`);
  // and back the other way: past 0 it stops at the inch's start — never into the inch before
  await drag(-20 * tick);
  await at(before, "");
  h.expect(Number(await inch.inputValue()) === before && (await frac.inputValue()) === "", `the tape stops at 0: back to ${before}″ (${await inch.inputValue()} ${await frac.inputValue()})`);
};
