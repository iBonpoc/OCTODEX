/**
 * e2e 4239 — #4238: the hint «Зажмите конец или угол…» (hint "move", #818) is always seen. It used to come up while the length window
 * of the first gutter was still open (under it on a phone) and the window's «Применить» with a typed length took it away with its commit —
 * on a fast device the person never saw it. Now it comes once the length window is closed, whatever was typed there.
 * - a gutter drawn: while its length window is open, no hint under it;
 * - a length typed and «Применить» → the window gone, the hint is there;
 * - the first thing done after that takes it away (П20.8), and it never comes back in this opening of the canvas.
 * Finds things by testID; waits on what it checks.
 */
const { skipAsk, enableGutters, sheetGone } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const hintShown = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-hint"]')].filter((e) => e.getClientRects().length > 0).map((e) => e.innerText).join(" | "));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.3;
  await stroke([b.x + b.width * 0.15, y], [b.x + b.width * 0.45, y]);
  await tid("quick-length").waitFor({ timeout: 5000 });
  // the window is open: the hint does not stand under it
  h.expect((await hintShown()) === "", `no hint while the length window is open (${await hintShown()})`);
  // a length typed, «Применить»: the length is the typed one (a commit) — and the hint comes after the window
  const ft = tid("quick-length-ft").locator("input");
  await ft.fill("12");
  await tid("quick-length-apply").getByRole("button").click();
  await tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  await sheetGone(p);
  await skipAsk(p, b.x + b.width * 0.15, y + 150); // one word at a time: the question first (#5149)
  await tid("draw-surface").click({ position: { x: b.width * 0.3, y: y - b.y } });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length > 0 && /Зажмите конец или угол/.test(e.innerText)), null, { timeout: 5000 });
  h.expect(/Зажмите конец или угол/.test(await hintShown()), `the hint «Зажмите конец…» is seen after the window (${await hintShown()})`);
  await h.shot("hint-after-length");
  // the first thing done takes it away: «Назад»
  await tid("draw-undo").getByRole("button").first().click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  h.expect((await hintShown()) === "", `the hint goes with the first thing done (${await hintShown()})`);
};
