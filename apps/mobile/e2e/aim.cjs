/** #5523: tracing with the aim — the steps the specs 55233 and 55234 share. The aim stands still, the sheet is moved under it */
const { settle } = require("./settle.cjs");

exports.aimKit = (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
  const sight = async () => mid(await p.locator('[data-testid="draw-aim"]:visible [data-testid="draw-sight"]').first().boundingBox());
  /** the sheet by a finger of the mouse, px; then it has come to what the aim is held by */
  const move = async (dx, dy) => {
    const c = await tid("draw-canvas").first().boundingBox(), x = c.x + c.width / 2, y = c.y + c.height * 0.62;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12);
    await p.mouse.up();
    await settle(p);
  };
  const word = async () => (await tid("draw-point").first().innerText()).trim();
  const len = async () => ((await tid("draw-aim-len").count()) ? (await tid("draw-aim-len").first().innerText()).replace(/\s+/g, " ").trim() : "");
  /** the button pressed; the second of two quick presses is not taken, so the screen is waited for */
  const press = async (want) => {
    if (want) await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="draw-point"]')].some((e) => e.getClientRects().length && e.textContent.trim() === w), want, { timeout: 4000 }).catch(async () => { throw new Error(`the button says «${await word()}», not «${want}»`); });
    await tid("draw-point").first().click();
    await settle(p);
  };
  const said = async (re) => p.waitForFunction((s) => [...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length && new RegExp(s).test(e.textContent)), re.source, { timeout: 4000 });
  return { tid, mid, sight, move, word, len, press, said };
};
