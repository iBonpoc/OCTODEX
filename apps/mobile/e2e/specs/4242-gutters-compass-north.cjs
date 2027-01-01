/**
 * e2e 4242 — #4210, #5523: the compass brings north up at once (as in Maps), the short way. Every view.
 * - it comes with the turn: its name is the action «Север вверх», the side on top is its value («Сверху: восток»);
 * - a press: north on top (0°) the short way — the layer never passes ±180° on the way; the compass is gone.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, turnView } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const btn = () => tid("draw-north").getByRole("button");
  /** the canvas's turned layer (as e2e 4108, 4161): its angle, degrees */
  const layerDeg = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="draw-canvas"] > div')].find((x) => x.getClientRects().length > 0); const t = e ? getComputedStyle(e).transform : "none"; if (!t || t === "none") return 0; const m = new DOMMatrix(t); return (Math.atan2(m.b, m.a) * 180) / Math.PI; });
  /** the layer at `want`° (the turn's animation has come), every angle seen on the way kept */
  const seen = [];
  const cameTo = async (want) => {
    for (let i = 0; i < 60; i++) {
      const at = await layerDeg();
      seen.push(at);
      if (Math.abs(((((at - want) % 360) + 540) % 360) - 180) < 0.5) return true;
      await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true))));
    }
    return false;
  };
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.24;
  await p.mouse.move(b.x + b.width * 0.15, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.15 + (0.65 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);

  await turnView(p);
  await tid("draw-north").waitFor({ timeout: 5000 });
  h.expect(await cameTo(-90), "turned: east on top (−90°)");
  h.expect((await btn().getAttribute("aria-label")) === "Север вверх", `the name is the action (${await btn().getAttribute("aria-label")})`);
  h.expect((await btn().getAttribute("aria-valuetext")) === "Сверху: восток", `the value is the side on top (${await btn().getAttribute("aria-valuetext")})`);

  seen.length = 0;
  await btn().click();
  h.expect(await cameTo(0), `a press: north on top (0°) (${seen.slice(-1)[0]?.toFixed(1)}°)`);
  h.expect(seen.every((a) => a >= -91 && a <= 1), `the short way: −90° → 0°, no angle past it (${seen.map((a) => Math.round(a)).join(" ")})`);
  await p.getByTestId("draw-north").waitFor({ state: "detached", timeout: 5000 });
  h.expect(true, "north up: the compass is gone");
  await h.shot("north");
};
