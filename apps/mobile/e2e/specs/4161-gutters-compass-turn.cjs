/**
 * e2e 4161 — the compass turns the drawing round (#4161, founder 10.12: «кнопка, которая выравнивает север, юг, запад, восток… я на неё
 * нажимал, и оно постоянно чертеж крутило по кругу»; spec 33-gutters-windows «Компас крутит чертёж» С4). Every view.
 * - the compass stands as soon as there is a line, north on top;
 * - each press — the next side counter-clockwise: the toast and the button's name say «восток», «юг», «запад», then «север» again;
 * - after each press the whole drawing is on the canvas (its marks inside the canvas, under the header);
 * - the turn is the view's only: the stored drawing is the same.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  const runs = () => p.evaluate((k) => JSON.stringify(((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").map((e) => e.geom || e.attrs)), KEY);
  const label = async () => (await tid("draw-north").getByRole("button").getAttribute("aria-label")) || "";

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-north").count()) === 0, "an empty canvas: nothing to turn, no compass");
  const b = await p.getByTestId("draw-surface").boundingBox();
  // an L: a long gutter across the top, a short one down
  const A = [b.x + b.width * 0.12, b.y + b.height * 0.3], B = [b.x + b.width * 0.85, b.y + b.height * 0.3], C = [b.x + b.width * 0.85, b.y + b.height * 0.5];
  await stroke(A, B);
  await stroke(B, C);
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.75);
  await tid("draw-north").waitFor({ timeout: 5000 });
  h.expect(/север/.test(await label()), `a line drawn: the compass stands, north on top («${await label()}»)`);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").length === 2, KEY, { timeout: 8000 });
  const stored = await runs();

  for (const side of ["восток", "юг", "запад", "север"]) {
    await tid("draw-north").getByRole("button").click();
    await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0 && (e.textContent || "").includes(`Сверху: ${w}`)), side, { timeout: 5000 })
      .catch(() => h.expect(false, `the toast says «Сверху: ${side}»`));
    await p.waitForFunction((w) => { const e = [...document.querySelectorAll('[data-testid="draw-north"] [role="button"]')].find((x) => x.getClientRects().length > 0); return !!e && (e.getAttribute("aria-label") || "").includes(w); }, side, { timeout: 5000 })
      .catch(async () => h.expect(false, `the button's name says ${side} on top («${await label()}»)`));
    // the turn has come (motion.durBase), then every mark of the drawing is on the canvas, under the header
    await p.waitForTimeout(600);
    const out = await p.evaluate(() => {
      // the canvas itself (not its turned layer `draw-surface`: a turned box is bigger than the screen)
      const box = [...document.querySelectorAll('[data-testid="draw-canvas"]')].find((e) => e.getClientRects().length > 0).getBoundingClientRect();
      const head = [...document.querySelectorAll('[data-testid="draw-back"]')].find((e) => e.getClientRects().length > 0)?.getBoundingClientRect();
      const top = head ? head.bottom : box.top;
      return [...document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"], [data-testid="draw-svg"] [id^="cap-"]')]
        .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
        .filter((r) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < top - 1 || r.bottom > box.bottom + 1).length;
    });
    h.expect(out === 0, `${side} on top: the whole drawing is on the canvas (${out} marks out)`);
    await h.shot(`top-${side === "восток" ? "e" : side === "юг" ? "s" : side === "запад" ? "w" : "n"}`);
  }
  h.expect((await runs()) === stored, "the turn is the view's only: the stored gutters are the same");
};
