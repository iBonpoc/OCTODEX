/**
 * e2e 4030 — #4030 (founder 09.12: «чтобы цифры не исчезали, когда я… переключаюсь»): a unit picked in the length window — the tape is
 * the same tape (not made anew), its numbers are there at once, never an empty frame; #4033: a drag ends with the fields at the tape's
 * value (the window gets it at the end, not at every mark). Every view. Finds things by testID; waits on what it checks.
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

  // #4033: a slow drag of 3″ (48 marks): the fields end at the tape's value
  const tb = await tape.boundingBox();
  const cx = tb.x + tb.width * 0.8, cy = tb.y + tb.height / 2;
  const before = Number(await tid("quick-length-in").locator("input").inputValue());
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  for (let i = 1; i <= 96; i++) await p.mouse.move(cx - i * 8, cy);
  await p.mouse.up();
  await p.waitForFunction((want) => Number(document.querySelector('[data-testid="quick-length-in"] input')?.value) === want, before + 3, { timeout: 3000 });
  const after = Number(await tid("quick-length-in").locator("input").inputValue());
  h.expect(after === before + 3, `a 3″ drag: the inches field ends 3″ longer (${before} → ${after})`);
  const dv = await tape.getAttribute("data-value");
  h.expect(new RegExp(`^${after}`).test(dv || ""), `the tape says the same length (${dv})`);
};
