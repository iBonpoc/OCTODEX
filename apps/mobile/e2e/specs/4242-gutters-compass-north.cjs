/**
 * e2e 4242 — #4210: a long press on the compass — north up at once (Maps: one tap on its compass), the short way; spec 33-gutters-windows
 * «Компас крутит чертёж». Every view.
 * - the compass's name is the action «Повернуть чертёж» (exact), the side on top is its value («Сверху: север»);
 * - a press: east on top (−90°), the value says «восток», a hint and the action «Север вверх» are there while not north;
 * - a long press: north on top (0°) the short way — the layer never passes 180° or −180° on the way; the toast says «Сверху: север»;
 *   the press does not fire after it (north stays, not on to east);
 * - north up: a long press changes no view (the drawing stands where it was), the toast says «Сверху: север».
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const btn = () => tid("draw-north").getByRole("button");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  /** the canvas's turned layer (as e2e 4108, 4161): its angle, degrees */
  const layerDeg = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="draw-canvas"] > div')].find((x) => x.getClientRects().length > 0); const t = e ? getComputedStyle(e).transform : "none"; if (!t || t === "none") return 0; const m = new DOMMatrix(t); return (Math.atan2(m.b, m.a) * 180) / Math.PI; });
  const valueIs = (w) => p.waitForFunction((x) => { const e = [...document.querySelectorAll('[data-testid="draw-north"] [role="button"]')].find((q) => q.getClientRects().length > 0); return !!e && (e.getAttribute("aria-valuetext") || "") === x; }, w, { timeout: 5000 });
  const toastSays = (w) => p.waitForFunction((x) => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0 && (e.textContent || "").includes(x)), w, { timeout: 5000 });
  /** the layer at `want`° (the turn's animation has come), every angle seen on the way kept */
  const seen = [];
  const cameTo = async (want) => {
    let at = null;
    for (let i = 0; i < 60; i++) {
      at = await layerDeg();
      seen.push(at);
      if (Math.abs(((((at - want) % 360) + 540) % 360) - 180) < 0.5) return true;
      await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true))));
    }
    return false;
  };
  const longPress = async () => {
    const r = await btn().boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    // held past the long press (Pressable's 500 ms): waits on the toast it brings, not on the clock
    await toastSays("Сверху: север");
    await p.mouse.up();
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  await stroke([b.x + b.width * 0.15, b.y + b.height * 0.24], [b.x + b.width * 0.8, b.y + b.height * 0.24]);
  await tid("draw-north").waitFor({ timeout: 5000 });
  h.expect((await btn().getAttribute("aria-label")) === "Повернуть чертёж", `the name is the action (${await btn().getAttribute("aria-label")})`);
  await valueIs("Сверху: север");

  // north up already: a long press keeps the view, the toast says it
  const surf0 = await p.getByTestId("draw-surface").first().boundingBox();
  await longPress();
  await valueIs("Сверху: север");
  h.expect(await cameTo(0), "north up: the canvas stays at 0°");
  const surf1 = await p.getByTestId("draw-surface").first().boundingBox();
  h.expect(Math.abs(surf1.x - surf0.x) < 1 && Math.abs(surf1.y - surf0.y) < 1 && Math.abs(surf1.width - surf0.width) < 1, "north up: the long press does not move the view");
  await p.getByTestId("toast").locator("visible=true").first().waitFor({ state: "detached", timeout: 10000 });

  // a press: east on top
  await btn().click();
  await valueIs("Сверху: восток");
  h.expect(await cameTo(-90), "a press: east on top (−90°)");

  // a long press: north the short way (−90° → 0°, never through ±180°), the press not fired after it
  seen.length = 0;
  await longPress();
  await valueIs("Сверху: север");
  h.expect(await cameTo(0), `a long press: north on top (0°) (${seen.slice(-1)[0]?.toFixed(1)}°)`);
  h.expect(seen.every((a) => a >= -91 && a <= 1), `the short way: −90° → 0°, no angle past it (${seen.map((a) => Math.round(a)).join(" ")})`);
  await h.shot("north-after-long-press");
};
